import { ciblesFcAthlete, plageFc, FOOTINGS_MIN, type PlageFc, type ReferencesFc } from "@/lib/coach/fcCible";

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
 * La fenêtre guidée pour une zone (1 à 5). Récupération et endurance sont CELLES du coach et de la montre
 * (`ciblesFcAthlete`) : l'endurance suit des footings plus faciles que la théorie et écarte ceux courus trop
 * fort ; la récupération reste dessous. En théorie pure, elle passait AU-DESSUS de l'endurance (212/49,
 * footings à 128 : récup 134-144, endurance 123-133).
 * `refsSaison` ne sert qu'à ces deux-là. La FC max de saison est un pic ATTEINT : après deux hivers de footings
 * (170 pour une vraie FC max de 205), elle guidait la « Z5 VO2max » à 159-169 (@HeadCoach, 23/12/2026).
 */
export function cibleGuidee(zone: number, refs: ReferencesFc, footings: readonly number[], refsSaison: ReferencesFc = refs): PlageFc | null {
  const intensite = INTENSITES[Math.min(4, Math.max(0, zone - 1))];
  return intensite === "endurance" || intensite === "recup" ? ciblesFcAthlete(refsSaison, footings)?.[intensite] ?? null : plageFc(intensite, refs);
}

/**
 * Quand il manque des footings pour caler la cible sur eux : combien comptent déjà (`n`), et sous quelle FC moyenne
 * (`sous`). `null` = assez, ou pas de cible. ⚠️ Les deux vont ENSEMBLE à l'écran : « 0 footing » seul mentait à un
 * coureur qui en a vingt, tous courus trop vite.
 */
export function footingsComptes(refs: ReferencesFc, footings: readonly number[]): { n: number; sous: number } | null {
  const sous = ciblesFcAthlete(refs, footings)?.plafondFooting;
  if (sous == null) return null;
  const n = footings.filter((v) => v > 60 && v < sous).length;
  return n < FOOTINGS_MIN ? { n, sous } : null;
}

/** Pourquoi la cible sort de sa zone : la VRAIE cause, jamais « tes footings » par défaut. */
export type EcartCible = "footings" | "saison" | "seuil" | "repos" | "fenetre";

/**
 * La cible guidée sort-elle de la zone affichée, et pourquoi ? `null` = elle tient dedans.
 * Elle suit la réserve cardiaque, le seuil mesuré ou les footings réels, pas la part de FC max : l'écart
 * est voulu (borner la cible ferait accélérer des footings faciles), mais il se dit (Cyprien, 23/12/2026).
 * `refs` : celles de l'échelle affichée (vraie FC max) ; `refsSaison` : celles de la récup et de l'endurance. L'échelle,
 * elle, ne bouge pas avec la saison : Profil, Cours et Enregistrer montrent les mêmes zones.
 */
export function ecartCible(zone: number, refs: ReferencesFc, cible: PlageFc | null, refsSaison: ReferencesFc = refs): EcartCible | null {
  if (!cible || refs.max == null) return null;
  const b = bornesZone(zone, refs.max);
  const dedans = (p: PlageFc) => p.lo >= b.lo && p.hi <= b.hi;
  if (dedans(cible)) return null;
  // Les footings ne font que DESCENDRE la cible : au-dessus de la zone, ce n'est pas eux.
  const sansFootings = cibleGuidee(zone, refs, [], refsSaison);
  if (sansFootings && cible.lo < sansFootings.lo && cible.lo < b.lo) return "footings";
  // La saison aussi ne fait que descendre. Elle est LA cause quand elle pèse au moins autant que tout le reste.
  const sansSaison = cibleGuidee(zone, refs, []);
  if (sansSaison && cible.lo < b.lo && cible.lo < sansSaison.lo && sansSaison.lo - cible.lo >= b.lo - sansSaison.lo) return "saison";
  // Centrée dans la zone, et trop large pour elle même SANS repos ni seuil : c'est la fenêtre de 10 bpm
  // qui déborde, pas une mesure du coureur (190/50 en Z3 : la même cible avec ou sans repos).
  const centre = (cible.lo + cible.hi) / 2;
  const generale = plageFc(INTENSITES[Math.min(4, Math.max(0, zone - 1))], { ...refs, repos: null, seuil: null });
  if (centre >= b.lo && centre <= b.hi && generale && !dedans(generale)) return "fenetre";
  if (zone >= 3 && refs.seuil != null && refs.seuil > 120) return "seuil";
  return refs.repos != null ? "repos" : "fenetre";
}
