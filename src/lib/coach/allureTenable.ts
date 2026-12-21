// ─────────────────────────────────────────────────────────────────────────────
//  L'ALLURE DES SÉANCES QUAND L'OBJECTIF EST HORS DE PORTÉE (21/12/2026).
//
//  ⚠️ LE COACH SE CONTREDISAIT. Un coureur qui enregistre un 5 km à plus de 100 % de sa VMA lisait
//  « CHRONO TRÈS AMBITIEUX » dans l'encadré de l'objectif, et recevait dans la même semaine 5×1 km à cette
//  allure-là, récupération 1 min 30 : un kilomètre au-dessus de la VMA tient à peine une fois. L'allure
//  visée était recopiée telle quelle, sans être comparée à sa forme.
//
//  L'objectif enregistré ne change jamais. Seules les séances (et le départ de la course) suivent la forme
//  du moment ; elles se rapprochent de l'objectif à mesure que la VMA monte.
// ─────────────────────────────────────────────────────────────────────────────

/** Part de la VMA qu'on tient sur la distance : ~93 % sur 5 km, 90 % sur 10, 85 % sur semi, 80 % sur marathon. */
export function partVmaTenable(distanceKm: number): number {
  return distanceKm > 30 ? 0.80 : distanceKm > 15 ? 0.85 : distanceKm > 6 ? 0.90 : 0.93;
}

/** Au-delà de cette marge, l'objectif est dit « très ambitieux ». */
export const MARGE_AMBITION = 0.06;

/**
 * Les séances visent au plus deux points au-dessus de ce qu'on tient. UN PLAFOND, PAS UNE MARCHE (avis du directeur
 * scientifique, 21/12/2026) : corriger l'allure seulement au-delà de `MARGE_AMBITION` donnait à un objectif à 98 % de la
 * VMA une séance plus dure qu'à un objectif à 106 %, et 0,1 km/h de VMA changeait l'allure de 15 s/km.
 */
export const MARGE_SEANCE = 0.02;

/** La part de VMA que demande le chrono visé, et s'il est hors de portée aujourd'hui. `null` : on ne sait pas. */
export function porteeObjectif(o: { distanceKm?: number | null; targetSeconds?: number | null } | null | undefined, vma: number | null | undefined):
  { part: number; tenable: number; horsDePortee: boolean } | null {
  const km = Number(o?.distanceKm), sec = Number(o?.targetSeconds);
  if (!(km > 0) || !(sec > 0) || !(Number(vma) > 0)) return null;
  const part = km / (sec / 3600) / Number(vma);
  const tenable = partVmaTenable(km);
  return { part, tenable, horsDePortee: part > tenable + MARGE_AMBITION };
}

/**
 * Les secondes au kilomètre à prescrire à la place de l'allure visée, ou `null` quand elle convient
 * (ou quand la VMA est inconnue : on ne corrige pas avec un chiffre qu'on n'a pas).
 */
export function allureRameneeSec(o: Parameters<typeof porteeObjectif>[0], vma: number | null | undefined): number | null {
  const p = porteeObjectif(o, vma);
  if (!p) return null;
  const visee = Math.round(3600 / (Number(vma) * p.part));
  const permise = Math.round(3600 / (Number(vma) * (p.tenable + MARGE_SEANCE)));
  return permise > visee ? permise : null;
}

/**
 * Le DÉPART DE COURSE, distinct de l'allure des séances : des répétitions avec récupération se courent plus vite que la
 * course, et partir à leur allure sur un marathon mène au mur. Jusqu'à deux points au-dessus de la table, un objectif est
 * crédible (VMA souvent estimée, endurance propre à chacun) : il part à SON allure. Au-delà il en dit de moins en moins
 * sur la forme : le départ redescend en pente douce jusqu'à la part tenable, atteinte à `MARGE_AMBITION`. Les bornes et
 * la pente sont une convention de prudence du directeur scientifique (21/12/2026), pas une valeur tirée d'une étude.
 * `null` : l'allure visée convient, ou la VMA est inconnue.
 */
export function allureDepartSec(o: Parameters<typeof porteeObjectif>[0], vma: number | null | undefined): number | null {
  const p = porteeObjectif(o, vma);
  if (!p || p.part <= p.tenable + MARGE_SEANCE) return null;
  const pente = MARGE_SEANCE / (MARGE_AMBITION - MARGE_SEANCE);
  const part = Math.max(p.tenable, p.tenable + MARGE_SEANCE - (p.part - p.tenable - MARGE_SEANCE) * pente);
  const visee = Math.round(3600 / (Number(vma) * p.part)), depart = Math.round(3600 / (Number(vma) * part));
  return depart > visee ? depart : null;
}

/** Part du volume hebdomadaire qu'une séance à allure de course peut occuper. */
export const PART_SEMAINE_ALLURE_COURSE = 0.12;

/**
 * Répétitions à allure de course : la distance totale ne dépasse ni la course, ni 12 % de la semaine
 * (« 4×2 km à l'allure de 5 km » sortait pour 44 km par semaine). `null` : ce format ne tient pas dans la dose.
 */
export function repsAllureCourse(voulues: number, repKm: number, courseKm: number, semaineKm: number): number | null {
  const max = Math.min(courseKm > 0 ? courseKm : Infinity, semaineKm > 0 ? semaineKm * PART_SEMAINE_ALLURE_COURSE : Infinity);
  const n = Math.min(voulues, Math.floor(max / repKm + 1e-9));
  return n >= 2 ? n : null;
}
