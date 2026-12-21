// ─────────────────────────────────────────────────────────────────────────────
//  LE PASSAGE DE NUIT EN LOTS (21/12/2026)
//  /api/cron/auto-coach traitait les coureurs un par un, dans une fonction coupée à 60 s :
//  avec quelques dizaines d'abonnés, il ne finissait plus, et les derniers de la liste
//  gardaient le plan de la veille sans que rien ne le dise.
//  Désormais : des lots en parallèle, un budget de temps, et la REPRISE se déduit de l'état
//  (aucun curseur en base) : un coureur dont `auto_coach_state.at` date de cette nuit est
//  déjà fait. Les relances de `.github/workflows/coach-nuit.yml` reprennent où la première
//  s'est arrêtée.
// ─────────────────────────────────────────────────────────────────────────────

/** Coureurs traités en même temps : chacun appelle intervals.icu (envoi montre) et parfois Gemini. */
export const LOT_NUIT = 3;
/** Au-delà, on ne commence plus de lot : la fonction est coupée à 60 s (`maxDuration`). */
export const BUDGET_NUIT_MS = 25_000;
/** La coupure de Vercel (`maxDuration` de la route), moins une marge pour répondre et journaliser. */
export const COUPURE_NUIT_MS = 55_000;
/** Identifiants par lecture des passages déjà faits : 150 UUID ≈ 5,5 Ko d'URL, loin des limites. */
export const IDS_PAR_LECTURE = 150;

/** Début de la nuit en cours : 1 h UTC du jour (2 h ou 3 h à Paris), avant le premier passage (3 h 30 UTC). */
export function debutDeNuit(maintenant: Date): string {
  const d = new Date(Date.UTC(maintenant.getUTCFullYear(), maintenant.getUTCMonth(), maintenant.getUTCDate(), 1));
  return d.toISOString();
}

/** Ceux qui restent à faire cette nuit, dans un ordre stable (par identifiant). */
export function aTraiterCetteNuit<T extends { id: unknown }>(comptes: readonly T[], dejaFaits: ReadonlySet<string>): T[] {
  return comptes.filter((c) => !dejaFaits.has(String(c.id))).sort((a, b) => String(a.id).localeCompare(String(b.id)));
}

export function enLots<T>(liste: readonly T[], taille: number): T[][] {
  const n = Math.max(1, taille), lots: T[][] = [];
  for (let i = 0; i < liste.length; i += n) lots.push(liste.slice(i, i + n));
  return lots;
}

/**
 * Un lot ne démarre que si le budget n'est pas épuisé ET qu'il reste deux fois la durée du lot
 * précédent avant la coupure : un passage coupé au milieu laisse un plan purgé et pas encore réécrit.
 */
export function lotPeutDemarrer(maintenant: number, limite: number, debut: number, dureeLotPrecedent: number): boolean {
  if (maintenant > limite) return false;
  return maintenant + 2 * dureeLotPrecedent <= debut + COUPURE_NUIT_MS;
}
