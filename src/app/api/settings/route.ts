export const dynamic = "force-dynamic";
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { journaliserEchec } from "@/lib/journal/echecServeur";
import { choixSansObjectif } from "@/lib/coach/joursBloques";
import { replanifierApresAction } from "@/lib/coach/replanifierApresAction";
import { estVisibiliteActivites, normaliserDetails } from "@/lib/social/confidentialite";

// POST /api/settings — enregistre les préférences (couleur d'avatar, unités, début de semaine…)
// dans une ligne notifications type "user_settings" (jsonb), une par utilisateur.
export async function POST(req: Request) {
  const sb = await createClient();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) return NextResponse.json({ error: "Non authentifié" }, { status: 401 });

  const body = await req.json().catch(() => ({})) as Record<string, unknown>;
  const patch: Record<string, unknown> = {};
  if (typeof body.avatarColor === "string") patch.avatarColor = body.avatarColor.slice(0, 20);
  if (body.unitSystem === "metric" || body.unitSystem === "imperial") patch.unitSystem = body.unitSystem;
  if (body.weekStart === "mon" || body.weekStart === "sun") patch.weekStart = body.weekStart;
  // Ce que le coureur veut sans objectif (lib/coach/joursBloques) ; `null` : il laisse le coach décider.
  if (body.sansObjectif === null || choixSansObjectif(body)) patch.sansObjectif = body.sansObjectif;
  // L'avertissement de réalisme que l'athlète a choisi de ne plus voir : la CLÉ de cet
  // avertissement-là (objectif + contenu), pas un booléen — cf. lib/coach/realismeCle.
  if (typeof body.realismeMasque === "string") patch.realismeMasque = body.realismeMasque.slice(0, 160);
  // Même mécanique pour le bandeau PPS de la page Courses (clé = verdict + date, cf. lib/pps/status).
  if (typeof body.ppsBandeauMasque === "string") patch.ppsBandeauMasque = body.ppsBandeauMasque.slice(0, 80);
  // Les notifications écartées d'une croix : des CLÉS (id de ligne ou `plan:<jour>`),
  // bornées en nombre et en longueur — cf. lib/notifications/panneau.
  if (Array.isArray(body.notifsMasquees)) {
    patch.notifsMasquees = body.notifsMasquees.filter((x): x is string => typeof x === "string").map((x) => x.slice(0, 80)).slice(-50);
  }
  // Le contact d'urgence (onglet Santé › Sécurité) : jusqu'au 22/09/2026 le bouton
  // « Enregistrer » affichait un succès… sans rien écrire nulle part.
  if (typeof body.contactUrgenceNom === "string") patch.contactUrgenceNom = body.contactUrgenceNom.slice(0, 80);
  if (typeof body.contactUrgenceTel === "string") patch.contactUrgenceTel = body.contactUrgenceTel.replace(/[^0-9+ .()-]/g, "").slice(0, 30);
  // Préférences booléennes (notifications + confidentialité). Stockées centralement,
  // lues par les générateurs de notifications / les pages Ligues & Communauté.
  // Qui voit mes activités (profil, comme Strava) : une des trois valeurs, rien d'autre.
  if (estVisibiliteActivites(body.activitesVisibles)) patch.activitesVisibles = body.activitesVisibles;
  // Détails masqués (Strava) : seulement les valeurs connues, jamais du texte libre.
  if (Array.isArray(body.detailsMasques)) patch.detailsMasques = normaliserDetails(body.detailsMasques);
  for (const k of ["weeklyDigest", "recoveryAlerts", "coachTips", "sessionReminders", "leaguePublic", "communityVisible"]) {
    if (typeof body[k] === "boolean") patch[k] = body[k];
  }
  // ── COMPTE PRIVÉ (29/11/2026) ── une colonne du PROFIL (`is_private`, migration 021),
  // pas une préférence : c'est elle que lisent la RLS des commentaires, la route de suivi
  // et le profil public. Écrite seule, et son échec se dit (« la plus sensible »).
  if (typeof body.comptePrive === "boolean") {
    // `.select("id")` : une écriture qui ne touche AUCUNE ligne n'est pas un succès.
    const { data: lignePrive, error: ePriveBrut } = await sb.from("profiles").update({ is_private: body.comptePrive }).eq("id", user.id).select("id");
    const ePrive = ePriveBrut ?? (lignePrive?.length ? null : { message: "aucune ligne modifiée" });
    if (ePrive) {
      await journaliserEchec(createAdminClient(), { source: "reglages", userId: user.id, message: `Compte privé non enregistré : ${ePrive.message}` });
      return NextResponse.json({ error: "Confidentialité non enregistrée" }, { status: 500 });
    }
    // Repasser en PUBLIC accepte les demandes en attente : un compte public n'a pas de
    // file d'attente, et ces athlètes resteraient bloqués sans le savoir.
    if (body.comptePrive === false) {
      const { error: eDemandes } = await createAdminClient().from("follows").update({ status: "accepted" })
        .eq("following_id", user.id).eq("status", "pending");
      // ⚠️ Un échec ici laisserait des demandeurs bloqués sur un compte devenu public :
      // il va dans error_logs ET l'écran le dit (relecture du 29/11/2026).
      if (eDemandes) {
        await journaliserEchec(createAdminClient(), { source: "reglages", userId: user.id, message: `Demandes en attente non acceptées au passage en public : ${eDemandes.message}` });
        return NextResponse.json({ error: "Compte public, mais les demandes en attente n'ont pas été acceptées. Réessaie." }, { status: 500 });
      }
    }
    if (Object.keys(patch).length === 0) return NextResponse.json({ ok: true, comptePrive: body.comptePrive });
  }
  if (Object.keys(patch).length === 0) return NextResponse.json({ error: "Rien à enregistrer" }, { status: 400 });

  const admin = createAdminClient();

  /**
   * ⚠️ LA LECTURE D'ABORD, ET SON ÉCHEC EST FATAL.
   *
   * Son erreur n'était pas lue. Une lecture en échec rend `existing` indéfini, ce que
   * la suite interprétait comme « cet athlète n'a encore aucun réglage » : on partait
   * d'un objet VIDE et on insérait une seconde ligne. Autrement dit, une coupure d'une
   * seconde effaçait tous les réglages déjà enregistrés et n'en gardait que celui qu'on
   * venait d'envoyer — en répondant `ok: true`. On refuse plutôt que d'écraser.
   */
  const { data: existing, error: eLecture } = await admin.from("notifications")
    .select("id, data").eq("user_id", user.id).eq("type", "user_settings").maybeSingle();
  if (eLecture) {
    console.error("[réglages] lecture impossible, écriture refusée :", eLecture.message);
    return NextResponse.json({ error: "Réglages illisibles pour le moment" }, { status: 500 });
  }

  const merged = { ...((existing?.data as object) ?? {}), ...patch };
  // ⚠️ ET L'ÉCRITURE ENSUITE. Elle non plus n'était pas contrôlée : la route renvoyait
  // `ok: true` avec les réglages fusionnés, l'écran les affichait, et ils revenaient à
  // leur ancienne valeur au premier rechargement.
  const { error: eEcriture } = existing?.id
    ? await admin.from("notifications").update({ data: merged }).eq("id", existing.id)
    : await admin.from("notifications").insert({ user_id: user.id, type: "user_settings", title: "Préférences", body: "", read: true, data: merged });
  if (eEcriture) {
    console.error("[réglages] écriture refusée :", eEcriture.message);
    return NextResponse.json({ error: "Réglages non enregistrés" }, { status: 500 });
  }

  // Ce choix-là change les séances : le plan suit tout de suite.
  if ("sansObjectif" in patch) await replanifierApresAction(admin, { userId: user.id, source: "reglages", url: "/api/settings", apres: "un choix sans objectif", notify: false });

  return NextResponse.json({ ok: true, settings: merged });
}
