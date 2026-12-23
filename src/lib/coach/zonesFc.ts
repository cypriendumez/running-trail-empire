import { ciblesFcAthlete, plageFc, type PlageFc, type ReferencesFc } from "@/lib/coach/fcCible";

/**
 * LES CINQ ZONES CARDIAQUES — une seule échelle, en part de la FC max (23/12/2026).
 *
 * Le Profil comptait 50/60/70/80/90 %, les Cours et Enregistrer 60/70/80/87/92 % : pour une FC max de
 * 190, la « Z2 » valait 114–133 d'un côté et 133–152 de l'autre. Tout écran qui affiche les battements
 * d'une zone passe par ici. La CIBLE d'une séance (`plageFc`, `cibleEndurance`) reste plus étroite.
 */
export const ZONES_FC = [
  { z: 1, lo: 0.60, hi: 0.70 },
  { z: 2, lo: 0.70, hi: 0.80 },
  { z: 3, lo: 0.80, hi: 0.87 },
  { z: 4, lo: 0.87, hi: 0.92 },
  { z: 5, lo: 0.92, hi: 1.00 },
] as const;

/** Les battements d'une zone (1 à 5) pour cette FC max. */
export function bornesZone(zone: number, fcMax: number): { lo: number; hi: number } {
  const b = ZONES_FC[Math.min(4, Math.max(0, Math.round(zone) - 1))];
  return { lo: Math.round(fcMax * b.lo), hi: Math.round(fcMax * b.hi) };
}

const INTENSITES = ["recup", "endurance", "tempo", "seuil", "vma"] as const;

/**
 * La fenêtre guidée pour une zone (1 à 5). L'endurance est CELLE du coach et de la montre
 * (`ciblesFcAthlete`) : elle suit des footings plus faciles que la théorie, et écarte ceux courus trop
 * fort. Sans ce tri, dix séances dures importées en « easy » montaient la cible de 15 battements.
 */
export function cibleGuidee(zone: number, refs: ReferencesFc, footings: readonly number[]): PlageFc | null {
  const intensite = INTENSITES[Math.min(4, Math.max(0, zone - 1))];
  return intensite === "endurance" ? ciblesFcAthlete(refs, footings)?.endurance ?? null : plageFc(intensite, refs);
}

/** Pourquoi la cible sort de sa zone : la VRAIE cause, jamais « tes footings » par défaut. */
export type EcartCible = "footings" | "seuil" | "repos" | "fenetre";

/**
 * La cible guidée sort-elle de la zone affichée, et pourquoi ? `null` = elle tient dedans.
 * Elle suit la réserve cardiaque, le seuil mesuré ou les footings réels, pas la part de FC max : l'écart
 * est voulu (borner la cible ferait accélérer des footings faciles), mais il se dit (Cyprien, 23/12/2026).
 */
export function ecartCible(zone: number, refs: ReferencesFc, cible: PlageFc | null): EcartCible | null {
  if (!cible || refs.max == null) return null;
  const b = bornesZone(zone, refs.max);
  if (cible.lo >= b.lo && cible.hi <= b.hi) return null;
  if (zone === 2) {
    const theorique = plageFc("endurance", refs);
    // Les footings ne font que DESCENDRE la cible (`cibleEndurance`) : au-dessus de la zone, ce n'est pas eux.
    if (theorique && cible.lo < theorique.lo && cible.lo < b.lo) return "footings";
  }
  // Centrée dans la zone, et trop large pour elle même SANS repos ni seuil : c'est la fenêtre de 10 bpm
  // qui déborde, pas une mesure du coureur (190/50 en Z3 : la même cible avec ou sans repos).
  const centre = (cible.lo + cible.hi) / 2;
  const generale = plageFc(INTENSITES[Math.min(4, Math.max(0, zone - 1))], { ...refs, repos: null, seuil: null });
  if (centre >= b.lo && centre <= b.hi && generale && (generale.lo < b.lo || generale.hi > b.hi)) return "fenetre";
  if (zone >= 3 && refs.seuil != null && refs.seuil > 120) return "seuil";
  return refs.repos != null ? "repos" : "fenetre";
}
