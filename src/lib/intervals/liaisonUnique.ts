// ─────────────────────────────────────────────────────────────────
//  UN COMPTE INTERVALS.ICU NE SERT QU'UN SEUL COMPTE PACEVO (24/12/2026).
//
//  Constaté en production le 24/12/2026 : un second compte Pacevo, créé dans un navigateur
//  déjà connecté à intervals.icu, s'est relié au MÊME compte intervals.icu que le premier.
//  Rien ne l'empêchait ni ne le disait. Conséquences :
//   · chaque compte envoie son plan dans le même calendrier intervals.icu (l'identifiant d'une
//     séance contient le compte Pacevo, `idSeanceCoach`) : deux séances par jour sur la montre ;
//   · les 208 séances de la personne ont été importées une seconde fois, dans le second compte ;
//   · chaque alerte d'intervals.icu relançait la chaîne pour les deux comptes.
//
//  La règle : LE DERNIER RELIÉ L'EMPORTE, comme chez intervals.icu (une nouvelle autorisation y
//  remplace l'ancienne). Les autres comptes Pacevo sont détachés, et ils le SAVENT : une trace
//  `montre_deliee` que leur page Synchro affiche à la place d'un « Non configuré » sans raison.
//
//  ⚠️ ON NE RÉVOQUE PAS le jeton de l'ancien compte : `disconnect-app` coupe l'application pour
//  l'ATHLÈTE, donc aussi l'autorisation qui vient d'être donnée.
//
//  Qui peut détacher ? Seulement une personne capable d'autoriser Pacevo sur ce compte
//  intervals.icu, donc qui en a déjà l'accès : elle ne gagne rien qu'elle n'ait déjà.
// ─────────────────────────────────────────────────────────────────
import type { SupabaseClient } from "@supabase/supabase-js";

/** Le type de la trace laissée au compte détaché (table `notifications`, une ligne par compte). */
export const TYPE_MONTRE_DELIEE = "montre_deliee";

export type Detachement = {
  /** Les comptes Pacevo détachés de ce compte intervals.icu. */
  detaches: string[];
  /** Ce qui n'a pas pu se faire, pour le journal : jamais un identifiant, seulement la cause. */
  echecs: string[];
};

/**
 * Détache de ce compte intervals.icu tous les comptes Pacevo AUTRES que `userId`, et laisse à chacun
 * la trace qui le lui dira. À appeler APRÈS l'écriture réussie du nouveau lien : dans l'autre ordre,
 * un échec d'écriture laisserait l'ancien compte sans montre et le nouveau sans lien.
 *
 * `admin` : le client de service (la RLS interdit à un coureur de lire ou d'écrire le profil d'un autre).
 * Ne lève jamais : chaque erreur de Supabase est LUE et rendue dans `echecs`.
 */
export async function detacherAutresComptes(
  admin: Pick<SupabaseClient, "from">,
  p: { athleteId: string; userId: string; maintenant?: Date },
): Promise<Detachement> {
  const r: Detachement = { detaches: [], echecs: [] };
  // Sans identifiant, `.eq("intervals_athlete_id", "")` ne doit jamais partir : rien à comparer.
  if (!p.athleteId || !p.userId) return r;
  try {
    // Les deux écritures, comme l'alerte d'intervals.icu (`api/webhooks/intervals`) : une ancienne saisie
    // à la main peut porter une majuscule.
    const { data, error } = await admin.from("profiles").select("id, intervals_athlete_id")
      .in("intervals_athlete_id", [...new Set([p.athleteId, p.athleteId.toUpperCase()])]).neq("id", p.userId);
    if (error) { r.echecs.push(`lecture des autres comptes : ${error.code ?? "?"}`); return r; }
    const le = (p.maintenant ?? new Date()).toISOString();
    for (const ligne of (data ?? []) as { id?: unknown; intervals_athlete_id?: unknown }[]) {
      const autre = typeof ligne.id === "string" ? ligne.id : "";
      const lu = typeof ligne.intervals_athlete_id === "string" ? ligne.intervals_athlete_id : "";
      if (!autre || !lu) continue;
      // Le second filtre protège d'une course : si ce compte s'est relié AILLEURS entre la lecture et
      // l'écriture, on ne lui retire pas un lien qui n'est plus le nôtre.
      // `.select("id")` : on ne tient un compte pour détaché que si une ligne a VRAIMENT changé. Sans lui,
      // un update qui ne touche rien (lien déjà parti ailleurs) annoncerait à tort « ta montre est déliée ».
      const { data: change, error: eDetache } = await admin.from("profiles")
        .update({ intervals_athlete_id: null, intervals_api_key: null })
        .eq("id", autre).eq("intervals_athlete_id", lu).select("id");
      if (eDetache) { r.echecs.push(`détachement : ${eDetache.code ?? "?"}`); continue; }
      if (!Array.isArray(change) || change.length === 0) continue;
      r.detaches.push(autre);
      // Une seule trace par compte : l'ancienne part, la nouvelle porte la date du jour.
      const { error: eAncienne } = await admin.from("notifications").delete().eq("user_id", autre).eq("type", TYPE_MONTRE_DELIEE);
      if (eAncienne) r.echecs.push(`ancienne trace : ${eAncienne.code ?? "?"}`);
      const { error: eTrace } = await admin.from("notifications").insert({
        user_id: autre, type: TYPE_MONTRE_DELIEE, title: "Montre déliée : compte intervals.icu relié à un autre compte Pacevo",
        data: { cause: "autre_compte", le },
      });
      if (eTrace) r.echecs.push(`trace au compte détaché : ${eTrace.code ?? "?"}`);
    }
  } catch (e) {
    r.echecs.push(`exception : ${e instanceof Error ? e.name : "inconnue"}`);
  }
  return r;
}

/** Ce que `retirerSeancesCoachDesJours` (`lib/watch/intervals`) reçoit et rend : injecté, pour les tests. */
export type RetirerSeances = (o: { athleteId: string; apiKey: string; userId: string; oldest: string; newest: string }) =>
  Promise<{ ok: boolean; supprimees: number; error?: string; status?: number | null }>;

/**
 * La période dont on retire les séances du coach au calendrier intervals.icu : de la veille (un fuseau
 * en avance sur UTC est déjà « demain ») à 60 jours, bien au-delà des 13 jours qu'un plan envoie.
 */
export function fenetreNettoyage(maintenant: Date = new Date()): { oldest: string; newest: string } {
  const jour = (n: number) => new Date(maintenant.getTime() + n * 86_400_000).toISOString().slice(0, 10);
  return { oldest: jour(-1), newest: jour(60) };
}

/** Le retrait au calendrier attend intervals.icu au plus ce temps-là. */
export const DELAI_RETRAIT_MS = 8_000;

/**
 * Le retrait, BORNÉ et qui ne lève jamais. `retirerSeancesCoachDesJours` n'a pas de délai à lui : sans
 * cette borne, un intervals.icu muet laisserait « délier ma montre » suspendu, identifiants déjà effacés
 * et autorisation jamais rendue. Passé le délai, on rend un échec, que l'appelant écrit au journal.
 */
export async function retirerDansLeDelai(retirer: RetirerSeances, o: Parameters<RetirerSeances>[0], ms: number = DELAI_RETRAIT_MS): ReturnType<RetirerSeances> {
  let minuterie: ReturnType<typeof setTimeout> | undefined;
  const tropLong = new Promise<Awaited<ReturnType<RetirerSeances>>>((resoudre) => {
    minuterie = setTimeout(() => resoudre({ ok: false, supprimees: 0, error: "délai dépassé", status: null }), ms);
  });
  try {
    return await Promise.race([retirer(o), tropLong]);
  } catch (e) {
    return { ok: false, supprimees: 0, error: e instanceof Error ? e.name : "exception", status: null };
  } finally {
    clearTimeout(minuterie);
  }
}

/** Une ligne pour `error_logs` : la cause, jamais un jeton ni l'identifiant d'un autre compte. */
export type LigneJournal = { message: string; meta: Record<string, unknown> };

/**
 * TOUT ce que le retour d'autorisation doit faire une fois le nouveau lien écrit : détacher les autres
 * comptes Pacevo, puis retirer du calendrier intervals.icu les séances qu'ils y avaient envoyées (elles
 * resteraient sur la montre, en double de celles du nouveau compte). Le retrait se fait avec le NOUVEAU
 * jeton : l'ancien n'est plus à nous. Au mieux : sans l'accès au calendrier, ou en panne, la ligne part
 * au journal et le lien reste valable.
 */
export async function faireDeLaPlace(
  admin: Pick<SupabaseClient, "from">,
  p: { athleteId: string; userId: string; apiKey: string; maintenant?: Date; delaiMs?: number },
  retirer: RetirerSeances,
): Promise<{ deplace: boolean; journal: LigneJournal[] }> {
  const journal: LigneJournal[] = [];
  const d = await detacherAutresComptes(admin, p);
  if (d.echecs.length) {
    journal.push({ message: `compte intervals.icu partagé : détachement incomplet (${d.echecs.join(" ; ")})`, meta: { detaches: d.detaches.length, echecs: d.echecs.length } });
  }
  const fenetre = fenetreNettoyage(p.maintenant);
  for (const ancien of d.detaches) {
    const m = await retirerDansLeDelai(retirer, { athleteId: p.athleteId, apiKey: p.apiKey, userId: ancien, ...fenetre }, p.delaiMs);
    if (!m.ok) journal.push({ message: `séances de l'ancien compte restées au calendrier intervals.icu (${m.error ?? "cause inconnue"})`, meta: { status: m.status ?? null, retirees: m.supprimees } });
  }
  return { deplace: d.detaches.length > 0, journal };
}

/**
 * La trace lue pour l'écran : la date du détachement, ou `null`. Une ligne mal formée ne vaut rien
 * (la table est inscriptible par son propriétaire : on ne rend qu'une date vérifiée).
 */
export function dateDetachement(ligne: { data?: unknown } | null | undefined): string | null {
  const d = (ligne?.data ?? null) as { cause?: unknown; le?: unknown } | null;
  if (!d || d.cause !== "autre_compte" || typeof d.le !== "string") return null;
  return Number.isNaN(Date.parse(d.le)) ? null : d.le;
}
