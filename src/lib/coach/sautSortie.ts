// ─────────────────────────────────────────────────────────────────────────────
//  PAS DE SORTIE BEAUCOUP PLUS LONGUE QUE LES PRÉCÉDENTES (22/12/2026)
//
//  ⚠️ Un coureur qui fait des sorties égales (9 km, six fois par semaine) recevait d'un coup 15 km : la sortie longue se
//  calculait sur le volume de la semaine, sans regarder ce qu'il avait couru en UNE fois (mesuré sur des coureurs simulés).
//  Source : Frandsen et al., Br J Sports Med, 2025 (5 205 coureurs suivis) : une sortie qui dépasse de plus de 10 % la plus
//  longue des 30 derniers jours s'accompagne de plus de blessures ; la hausse de la semaine, elle, ne l'annonçait pas.
//
//  Les 1,5 km sont un choix de Pacevo, pas un chiffre de l'étude : à 5 km, 10 % s'arrondissent à rien et la sortie longue
//  ne grandirait jamais. Au-delà de 15 km, les 10 % l'emportent. Arrondi au kilomètre le plus proche : arrondie vers le bas, la
//  borne bloquait à 13 km par semaine un retour de douleur en deux sorties, suivi à 90 % (rejoué).
// ─────────────────────────────────────────────────────────────────────────────

export const SAUT_JOURS = 30;
export const SAUT_PART = 1.1;
export const SAUT_MIN_KM = 1.5;

/** La plus longue sortie des 30 derniers jours, aujourd'hui compris ; 0 si aucune. `depuis` et `jour` : AAAA-MM-JJ. */
export function plusLongueSortieKm(courses: readonly { date: string; distance_km?: number | null }[], depuis: string, jour: string): number {
  return Math.max(0, ...courses.filter((c) => { const d = String(c.date).slice(0, 10); return d >= depuis && d <= jour; }).map((c) => c.distance_km ?? 0));
}

/** La sortie longue la plus grande à proposer, en km entiers. Sans aucune sortie récente, rien à comparer : aucune borne. */
export function plafondSautKm(plusLongueKm: number): number {
  return plusLongueKm > 0 ? Math.max(4, Math.round(Math.max(plusLongueKm * SAUT_PART, plusLongueKm + SAUT_MIN_KM))) : Infinity;
}
