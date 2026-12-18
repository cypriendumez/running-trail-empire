import { getCoursContent } from "@/data/cours";

/**
 * Le score envoyé est-il celui d'un quiz COMPLET réussi ? (16/12/2026) La route croyait le
 * navigateur sur parole : `{ score: 9, total: 10 }` (dix questions au lieu de toutes), ou
 * `{ score: 1e9, total: 1 }` (« 100000000000 % » écrit dans la notification), donnaient le badge.
 */
export function scoreBadgeValide(score: unknown, total: unknown, taille = getCoursContent("fr").quiz.length): boolean {
  if (!Number.isInteger(score) || !Number.isInteger(total)) return false;
  const s = score as number, t = total as number;
  return t === taille && s >= 0 && s <= t && s / t >= 0.9;
}
