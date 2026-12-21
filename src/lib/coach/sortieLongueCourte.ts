// ────────────────────────────────────────────────────────────────────────────────
//  LA SORTIE LONGUE D'UN 5 OU D'UN 10 KM (21/12/2026)
//
//  ⚠️ LE PIC DE LA COURSE ÉTAIT UN PLAFOND. Pour un objectif de 15 km ou moins, le pic vaut 12 km (`longRunPeakKm`),
//  et `longRunForWeek` ne dépasse jamais le pic. Cas réel : un coureur à 41 km par semaine, qui venait de courir
//  16 km faciles, recevait 12 km trois semaines de suite, puis 10 après une coupe. Le commentaire de
//  `longRunForWeek` promet pourtant de ne pas descendre sous ce qu'il court déjà.
//
//  Le pic tient donc compte de la plus longue sortie FACILE des 28 derniers jours, sous trois plafonds :
//  35 % du volume de la semaine (la part la plus haute de `longRunShare`, celle d'un marathon : un 5 km
//  n'en a pas plus), 22 km, et 1 h 40 à l'allure où il l'a courue. Il ne descend jamais sous le pic d'avant.
//  Ce n'est pas un plancher : la montée de 2 km par semaine protège toujours qui court 8 km.
//  Convention de prudence de Pacevo (avis du directeur scientifique, 21/12/2026) : aucune source ne fixe
//  35 % pour un 5 km, la valeur suit les règles déjà en place.
// ────────────────────────────────────────────────────────────────────────────────

/** Part du volume de la semaine que la sortie longue d'un objectif court ne dépasse pas. */
export const PART_LONGUE_COURTE = 0.35;
/** Plafond absolu de la sortie longue d'un objectif court, comme le quart de l'habitude (`lrPeak`). */
export const LONGUE_COURTE_MAX_KM = 22;
/** Durée au-delà de laquelle elle n'apporte plus rien pour 5 ou 10 km. */
export const LONGUE_COURTE_MAX_MIN = 100;
/** Fenêtre où l'on cherche la sortie de référence. */
export const REFERENCE_JOURS = 28;

export type SortieReference = { km: number; dureeSec: number; facile: boolean };

/**
 * La plus longue sortie facile, ramenée à 1 h 40 à SA propre allure. `null` si aucune n'est lisible :
 * une sortie sans FC n'est pas « facile », on ne le suppose pas.
 */
export function referenceFacileKm(sorties: readonly SortieReference[]): number | null {
  const km = sorties
    .filter((s) => s.facile && s.km > 0 && s.dureeSec > 0)
    .map((s) => Math.min(s.km, (s.km / s.dureeSec) * LONGUE_COURTE_MAX_MIN * 60));
  return km.length ? Math.max(...km) : null;
}

/** Le pic de la semaine : jamais sous le pic d'avant, jamais au-dessus de la référence ni des plafonds. */
export function picSortieLongueCourte(picActuel: number, referenceKm: number | null, volumeKm: number): number {
  if (referenceKm == null || !(volumeKm > 0)) return picActuel;
  return Math.max(picActuel, Math.min(Math.floor(referenceKm), Math.floor(volumeKm * PART_LONGUE_COURTE), LONGUE_COURTE_MAX_KM));
}
