export const dynamic = "force-dynamic";
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { estUuid } from "@/lib/social/amisLiens";
import { BLOQUES_MAX, normaliserBloques } from "@/lib/social/confidentialite";
import { journaliserEchec } from "@/lib/journal/echecServeur";

/**
 * COMPTES BLOQUÉS (29/11/2026, Strava : « Comptes bloqués »).
 *
 * GET → mes comptes bloqués (prénom, photo) ; POST { athleteId, bloquer } → bloque ou
 * débloque. Bloquer coupe AUSSI les abonnements dans les deux sens (demandes
 * comprises) : sans ça, l'athlète bloqué continuerait de recevoir mes activités et
 * pourrait m'écrire (la messagerie s'ouvre sur un suivi réciproque).
 *
 * Effet ailleurs (`blocageEntre`, `bloquesPour`) : chacun disparaît pour l'autre
 * (profil, recherche, suggestions, contacts, abonnement, fil).
 */
async function mesReglages(admin: ReturnType<typeof createAdminClient>, moi: string) {
  return admin.from("notifications").select("id, data").eq("user_id", moi).eq("type", "user_settings").maybeSingle();
}

export async function GET() {
  const sb = await createClient();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) return NextResponse.json({ error: "Non authentifié" }, { status: 401 });
  const admin = createAdminClient();
  const { data, error } = await mesReglages(admin, user.id);
  if (error) return NextResponse.json({ error: "Liste momentanément indisponible" }, { status: 503 });
  const ids = normaliserBloques((data?.data as Record<string, unknown> | undefined)?.bloques);
  if (!ids.length) return NextResponse.json({ bloques: [] });
  // Le client ADMIN pour les noms : un compte qui m'a bloqué en retour ou s'est masqué
  // doit rester débloquable par moi, donc lisible ici (prénom et photo seulement).
  const { data: profils, error: eP } = await admin.from("athletes_publics").select("id, full_name, avatar_url").in("id", ids);
  if (eP) return NextResponse.json({ error: "Liste momentanément indisponible" }, { status: 503 });
  const parId = new Map((profils ?? []).map((p) => [String((p as { id: string }).id), p]));
  return NextResponse.json({ bloques: ids.map((id) => parId.get(id) ?? { id, full_name: null, avatar_url: null }) });
}

export async function POST(req: Request) {
  const sb = await createClient();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) return NextResponse.json({ error: "Non authentifié" }, { status: 401 });
  const { athleteId, bloquer } = await req.json().catch(() => ({})) as { athleteId?: unknown; bloquer?: unknown };
  if (!estUuid(athleteId) || typeof bloquer !== "boolean") return NextResponse.json({ error: "Demande invalide" }, { status: 400 });
  const cible = athleteId.toLowerCase();
  if (cible === user.id) return NextResponse.json({ error: "On ne se bloque pas soi-même" }, { status: 400 });

  const admin = createAdminClient();
  // ⚠️ LA LECTURE D'ABORD, ET SON ÉCHEC EST FATAL : partir d'un objet vide écraserait
  // toutes les préférences (même piège que /api/settings).
  const { data: ligne, error: eLecture } = await mesReglages(admin, user.id);
  if (eLecture) return NextResponse.json({ error: "Réessaie dans un instant." }, { status: 503 });
  const reglages = ((ligne?.data as Record<string, unknown>) ?? {});
  const avant = normaliserBloques(reglages.bloques);
  if (bloquer && !avant.includes(cible) && avant.length >= BLOQUES_MAX) {
    return NextResponse.json({ error: `Tu as déjà bloqué ${BLOQUES_MAX} comptes.` }, { status: 400 });
  }
  const apres = bloquer ? [...new Set([...avant, cible])] : avant.filter((x) => x !== cible);
  const merged = { ...reglages, bloques: apres };
  const { error: eEcriture } = ligne?.id
    ? await admin.from("notifications").update({ data: merged }).eq("id", ligne.id)
    : await admin.from("notifications").insert({ user_id: user.id, type: "user_settings", title: "Préférences", body: "", read: true, data: merged });
  if (eEcriture) {
    await journaliserEchec(admin, { source: "bloquer", userId: user.id, message: `Blocage non enregistré (${eEcriture.code ?? "?"}) : ${eEcriture.message}` });
    return NextResponse.json({ error: "Non enregistré, réessaie." }, { status: 500 });
  }

  if (bloquer) {
    const { error: eSuivis } = await admin.from("follows").delete()
      .or(`and(follower_id.eq.${user.id},following_id.eq.${cible}),and(follower_id.eq.${cible},following_id.eq.${user.id})`);
    if (eSuivis) {
      // Le blocage est écrit (il efface déjà l'autre partout) ; les abonnements restants
      // se disent et se journalisent, jamais en silence.
      await journaliserEchec(admin, { source: "bloquer", userId: user.id, message: `Abonnements non retirés au blocage (${eSuivis.code ?? "?"}) : ${eSuivis.message}` });
      return NextResponse.json({ error: "Bloqué, mais les abonnements n'ont pas pu être retirés. Réessaie." }, { status: 500 });
    }
  }
  return NextResponse.json({ ok: true, bloque: bloquer });
}
