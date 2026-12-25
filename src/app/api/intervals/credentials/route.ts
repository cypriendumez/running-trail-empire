export const dynamic = "force-dynamic";
import { causeStable, journaliserEchec, journaliserEchecUneFois } from "@/lib/journal/echecServeur";
import { NextResponse } from "next/server";
import { identifiantsDe } from "@/lib/intervals/identifiants";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { cleApiCoupee, estJetonOAuth, jetonDe, jourCoupure } from "@/lib/intervals/auth";
import { revoquer } from "@/lib/intervals/oauth";
import { lireNomCompte } from "@/lib/intervals/compte";
import { TYPE_MONTRE_DELIEE, dateDetachement, fenetreNettoyage, retirerDansLeDelai } from "@/lib/intervals/liaisonUnique";
import { retirerSeancesCoachDesJours } from "@/lib/watch/intervals";

// GET — fetch user's saved credentials (masked)
export async function GET() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  // ⚠️ UNE LECTURE EN PANNE N'EST PAS « AUCUN IDENTIFIANT » (17/12/2026) : `hasCredentials:
  // false` disait au coureur relié que sa montre ne l'était pas. Réponse « inconnu » (503,
  // l'onglet Sync affiche « illisible ») et journal. `maybeSingle` : profil absent = non relié.
  const { data: profile, error: eProfil } = await supabase
    .from("profiles")
    .select("intervals_athlete_id, intervals_api_key")
    .eq("id", user.id)
    .maybeSingle();
  if (eProfil) {
    await journaliserEchecUneFois(null, { source: "montre-identifiants", userId: user.id, url: "/api/intervals/credentials", message: `Identifiants de montre illisibles : ${eProfil.code ?? "?"} ${causeStable(eProfil)}` });
    return NextResponse.json({ inconnu: true }, { status: 503, headers: { "Retry-After": "60" } });
  }

  // ⚠️ Un jeton OAuth (« oauth:… ») ne se montre pas, même tronqué : ses quatre premiers
  // caractères seraient toujours « oaut ». L'écran ne montre alors que le compte relié.
  const oauth = estJetonOAuth(profile?.intervals_api_key);
  const ids = identifiantsDe(profile);

  // QUEL compte intervals.icu est relié (24/12/2026) : son nom, lu chez intervals.icu, jamais gardé
  // chez nous. Illisible : `null`, l'écran montre l'identifiant seul. Voir `lib/intervals/compte`.
  const compte = ids ? await lireNomCompte(ids) : null;

  // Montre détachée parce que ce compte intervals.icu a été relié à un AUTRE compte Pacevo
  // (`lib/intervals/liaisonUnique`) : l'écran dit pourquoi, au lieu d'un « Non configuré » muet.
  // Lue seulement quand rien n'est relié. Une lecture ratée ne vaut pas « jamais détachée » : journal.
  let detacheeLe: string | null = null;
  if (!ids) {
    const { data: trace, error: eTrace } = await supabase.from("notifications").select("data")
      .eq("user_id", user.id).eq("type", TYPE_MONTRE_DELIEE).order("created_at", { ascending: false }).limit(1).maybeSingle();
    if (eTrace) await journaliserEchecUneFois(null, { source: "montre-identifiants", userId: user.id, url: "/api/intervals/credentials", message: `Trace de détachement illisible : ${eTrace.code ?? "?"} ${causeStable(eTrace)}` });
    else detacheeLe = dateDetachement(trace);
  }

  return NextResponse.json({
    athleteId: profile?.intervals_athlete_id ?? null,
    mode: oauth ? "oauth" : profile?.intervals_api_key ? "cle" : null,
    apiKeyMasked: profile?.intervals_api_key && !oauth
      // Plus aucun caractère d'une clé héritée ne quitte le serveur (02/12/2026) : Pacevo ne
      // recueille plus de clé, il n'y a plus rien à reconnaître de l'œil.
      ? "●●●●●●●●●●●●"
      : null,
    // Même règle que partout (`identifiantsDe`) : une clé coupée n'est plus un identifiant valide.
    hasCredentials: identifiantsDe(profile) !== null,
    compte,
    detacheeLe,
    // Clé API collée refusée depuis le 31/12/2026 : l'écran dit pourquoi la montre n'est plus reliée.
    coupee: cleApiCoupee(profile?.intervals_api_key, jourCoupure()),
  });
}

// POST — l'ancienne porte du collage de clé API, FERMÉE.
//
// ⚠️ Conditions d'API d'intervals.icu en vigueur le 31/12/2026 (clauses 3.1 et 8.2) : une
// application utilisée par plusieurs athlètes « must use OAuth […] rather than collecting or
// sharing personal API keys ». Pacevo ne recueille donc plus aucune clé : la seule façon de
// relier sa montre est « Autoriser Pacevo » (`/api/intervals/oauth/start`). Une clé déjà
// enregistrée continue de servir jusqu'à ce que le coureur autorise Pacevo, qui la remplace.
export async function POST() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  return NextResponse.json(
    { error: "Relie ta montre avec le bouton « Autoriser Pacevo » : intervals.icu n'accepte plus qu'une application recueille des clés API.", code: "oauth_requis" },
    { status: 410 },
  );
}

// DELETE — remove credentials
export async function DELETE() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  // Lus avant l'effacement : il faut le jeton pour le rendre à intervals.icu.
  // Illisible, le jeton serait perdu à l'effacement : Pacevo resterait autorisé chez
  // intervals.icu sans plus personne pour le rendre. On s'arrête avant (audit du 08/11/2026).
  const { data: profile, error: eLecture } = await supabase
    .from("profiles")
    .select("intervals_athlete_id, intervals_api_key")
    .eq("id", user.id)
    .single();
  if (eLecture && eLecture.code !== "PGRST116") return NextResponse.json({ error: "Déconnexion impossible pour le moment : rien n'a été modifié, réessaie dans un instant." }, { status: 503 });

  /**
   * ⚠️ ENREGISTRER VÉRIFIAIT SON ERREUR (plus haut, 500 si elle échoue) ; EFFACER NON.
   *
   * Ce n'est pas une symétrie de style. L'athlète clique « déconnecter ma montre »,
   * lit une confirmation — et sa CLÉ D'API intervals.icu reste en base. Il a demandé
   * le retrait d'un identifiant et on lui a répondu que c'était fait. Une suppression
   * de données personnelles ne peut pas se déclarer réussie sans l'être.
   */
  const { error } = await supabase
    .from("profiles")
    .update({ intervals_athlete_id: null, intervals_api_key: null })
    .eq("id", user.id);
  if (error) return NextResponse.json({ error: "Déconnexion impossible, tes identifiants sont toujours enregistrés" }, { status: 500 });

  // ⚠️ DÉLIER LAISSAIT LES SÉANCES SUR LA MONTRE (24/12/2026). Les séances que le coach avait envoyées
  // restaient dans le calendrier intervals.icu : quelqu'un relié par mégarde au compte d'un autre et qui
  // se déliait y laissait son plan, à côté de celui du vrai propriétaire. Elles partent ici, APRÈS
  // l'effacement réussi (un effacement en échec ne doit rien avoir retiré) et AVANT la révocation
  // (après, le jeton ne vaut plus rien). Au mieux : un retrait raté s'écrit au journal.
  const relie = identifiantsDe(profile);
  if (relie) {
    const m = await retirerDansLeDelai(retirerSeancesCoachDesJours, { athleteId: relie.athleteId, apiKey: relie.apiKey, userId: user.id, ...fenetreNettoyage() });
    if (!m.ok) await journaliserEchec(null, { source: "intervals-oauth", userId: user.id, url: "/api/intervals/credentials", message: `Séances du coach restées au calendrier intervals.icu après la déconnexion de la montre (${m.error ?? "cause inconnue"})`, meta: { status: m.status ?? null, retirees: m.supprimees } });
  }

  // OAuth : on révoque l'autorisation, ce qui coupe aussi les alertes de l'application.
  // ⚠️ APRÈS l'effacement, plus avant (audit du 08/11/2026) : révoqué d'abord, un effacement
  // en échec laissait en base un jeton déjà mort, et toutes les synchros échouaient ensuite.
  // Une révocation refusée laisse Pacevo autorisé chez intervals.icu, jeton déjà effacé : à
  // retirer à la main depuis le compte intervals.icu de l'athlète, donc écrit au journal.
  if (estJetonOAuth(profile?.intervals_api_key) && !(await revoquer(jetonDe(String(profile!.intervals_api_key))))) {
    await journaliserEchec(null, { source: "intervals-oauth", userId: user.id, url: "/api/intervals/credentials", message: "Autorisation intervals.icu non révoquée à la déconnexion de la montre (jeton déjà effacé)" });
  }

  return NextResponse.json({ ok: true });
}
