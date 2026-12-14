/**
 * UN OBJECTIF PAR COUREUR DANS LES LECTURES DE LISTE (06/12/2026).
 *
 * Les lectures « une ligne » de `race_objective` prennent la plus récente (`order created_at
 * desc, limit 1` : tests/lectures-uniques.test.ts). Les tâches qui parcourent les objectifs de
 * TOUS les coureurs (heure de départ, résultats de course, triage de /admin/coach) lisaient,
 * elles, chaque ligne : un coureur avec deux objectifs y était traité deux fois, ou selon
 * l'objectif périmé. Ici, on garde la même ligne que tout le reste de l'application.
 *
 * Fonction pure : aucun import serveur, testable telle quelle.
 */
export type LigneObjectif = { user_id: string; created_at?: string | null };

/** La ligne la plus récente de chaque coureur (date absente = la plus ancienne), dans l'ordre de première apparition. */
export function plusRecentParCoureur<T extends LigneObjectif>(lignes: readonly T[] | null | undefined): T[] {
  const parCoureur = new Map<string, T>();
  for (const l of lignes ?? []) {
    const deja = parCoureur.get(l.user_id);
    if (!deja || instant(l.created_at) > instant(deja.created_at)) parCoureur.set(l.user_id, l);
  }
  return [...parCoureur.values()];
}

/** L'instant d'une date (comparaison sûre quel que soit le format ou le décalage) ; absente ou illisible = la plus ancienne. */
function instant(d: string | null | undefined): number {
  const t = d ? Date.parse(d) : NaN;
  return Number.isFinite(t) ? t : -Infinity;
}
