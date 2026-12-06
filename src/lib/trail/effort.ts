/**
 * DURÉE ESTIMÉE ET DIFFICULTÉ D'UN PARCOURS — UNE SEULE RÈGLE, CATALOGUE ET CARTE.
 *
 * ⚠️ Crash-test du 06/12/2026 : le même parcours se contredisait d'un écran à l'autre.
 *   • « 1/2 KV de la Toussuire » : « Facile » dans la liste, « Modérée » sur la carte. La liste
 *     additionnait distance et dénivelé, la carte ne lisait que le D+ (> 300 m).
 *   • « Montignac St.Leon » (VTT) : 4h41 dans la liste, 4h29 sur la carte. Les vitesses
 *     différaient (VTT 6 contre 5 min par 100 m, randonnée 4,8 contre 4,5 km/h) et la carte
 *     oubliait les longues descentes.
 * Les scripts du catalogue (`parcours-importer`, `parcours-denivele-remesurer`) et la Carte
 * (`TrailBuilder`) calculent ici. `tests/trail-effort.test.ts` les y oblige.
 */

/** Les sports du catalogue. */
export type SportEffort = "Running" | "Trail" | "Randonnée" | "Vélo (Route)" | "VTT";

/** Vitesse sur le plat, en km/h. */
export const SPEED: Record<SportEffort, number> = { "Running": 11, "Trail": 8.5, "Randonnée": 4.8, "Vélo (Route)": 19, "VTT": 13 };
/** Minutes ajoutées par 100 m de relief. */
export const CLIMB: Record<SportEffort, number> = { "Running": 6, "Trail": 9, "Randonnée": 10, "Vélo (Route)": 4, "VTT": 6 };

/** L'activité de la Carte → le sport du catalogue (même table que `SPORT_ACTIVITY`, à l'envers). */
export const SPORT_DE_ACTIVITE = {
  course: "Running", trail: "Trail", marche: "Randonnée", velo: "Vélo (Route)", vtt: "VTT",
} as const satisfies Record<string, SportEffort>;

/** Le relief qui coûte en effort et en temps : la plus grande de la montée et de la descente (une
 *  longue descente raide se marche, et se court, lentement). Égales sur une boucle. */
export const reliefQuiCoute = (dp: number, dm: number) => Math.max(dp || 0, dm || 0);

/** Durée estimée en minutes (non arrondie : l'affichage arrondit). */
export function dureeEstimeeMin(sport: SportEffort, km: number, dp: number, dm: number): number {
  if (!(km > 0)) return 0;
  return (km / SPEED[sport]) * 60 + (reliefQuiCoute(dp, dm) / 100) * CLIMB[sport];
}

export type Difficulte = "Facile" | "Moyen" | "Difficile";

/** Pente moyenne en % : tout le relief parcouru (montée ET descente) rapporté à la distance,
 *  c'est-à-dire la moyenne de la pente prise en valeur absolue, mètre après mètre. */
export function penteMoyennePct(km: number, dp: number, dm: number): number {
  return km > 0 ? ((dp || 0) + (dm || 0)) / (km * 10) : 0;
}

/**
 * ⚠️ PLANCHER DE PENTE (décision de Cyprien, 06/12/2026). La somme distance + relief classait
 * « Facile » le « 1/2 KV de la Toussuire » (1,5 km, +499 m, 33 % de pente moyenne) : court, donc
 * léger en km-effort, alors qu'il se monte presque à quatre pattes. Un parcours raide ne descend
 * donc plus sous ces niveaux, quel que soit son km-effort. Seuils choisis par Cyprien, pas une
 * norme. En dessous de 100 m de relief, une rampe courte ne rend pas un parcours difficile.
 */
export const PLANCHER_PENTE = { reliefMinM: 100, moyenPct: 15, difficilePct: 25 } as const;

/** L'effort en « km-effort » : la distance, plus le relief compté en kilomètres ; puis le plancher de pente. */
export function difficulteEffort(sport: SportEffort, km: number, dp: number, dm: number): Difficulte {
  const w = sport === "Trail" || sport === "Randonnée" || sport === "VTT" ? 1.3 : 1;
  const effort = km + (reliefQuiCoute(dp, dm) / 100) * w;
  const parEffort: Difficulte = effort < 12 ? "Facile" : effort < 28 ? "Moyen" : "Difficile";
  if (reliefQuiCoute(dp, dm) < PLANCHER_PENTE.reliefMinM) return parEffort;
  const pente = penteMoyennePct(km, dp, dm);
  if (pente >= PLANCHER_PENTE.difficilePct) return "Difficile";
  if (pente >= PLANCHER_PENTE.moyenPct && parEffort === "Facile") return "Moyen";
  return parEffort;
}

/** La couleur que la Carte enregistre et affiche pour chaque difficulté. */
export const COULEUR_DIFFICULTE: Record<Difficulte, "green" | "blue" | "red"> = { Facile: "green", Moyen: "blue", Difficile: "red" };
