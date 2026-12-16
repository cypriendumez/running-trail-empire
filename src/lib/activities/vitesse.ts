// ─────────────────────────────────────────────────────────────────────────────
//  ALLURE OU VITESSE — ce que la moyenne d'une sortie doit afficher
//
//  Le fil et la fiche d'une séance affichaient une ALLURE pour tous les sports : la
//  sortie vélo de Cyprien du 23/10/2026 (8,97 km en 27 min 59 s) se lisait « 3:07 /km ».
//  Un cycliste compte en km/h (19,2), jamais en minutes au kilomètre. Une seule règle,
//  ici, pour que le fil et la fiche ne puissent pas se contredire.
// ─────────────────────────────────────────────────────────────────────────────
import { asSport, type Sport } from "@/lib/intervals/sport";
import { fmtNombre } from "@/lib/i18n/nombres";
import type { Lang } from "@/lib/i18n/base";

/** Sports dont la moyenne se lit en km/h. Le vélo couvre route, VTT, gravel,
 *  home-trainer et VAE (`lib/intervals/sport`). */
const EN_VITESSE: ReadonlySet<Sport> = new Set<Sport>(["bike"]);

/** La moyenne de ce sport se lit-elle en km/h plutôt qu'en allure ? Lit une valeur de
 *  `workouts.sport` : `null` (ligne antérieure à la migration 015) reste de la course. */
export const seLitEnVitesse = (sport: string | null | undefined): boolean => EN_VITESSE.has(asSport(sport));

/** Vitesse moyenne en km/h, ou `null` si la distance ou la durée manque : une vitesse
 *  inventée sur une mesure absente se lirait comme une vraie. */
export function vitesseKmh(km: number | null | undefined, sec: number | null | undefined): number | null {
  if (typeof km !== "number" || typeof sec !== "number" || !(km > 0) || !(sec > 0)) return null;
  return km / (sec / 3600);
}

/** Vitesse d'une allure (secondes par km) — pour les meilleurs efforts et le découpage
 *  au kilomètre, qui sont calculés en allure sur la trace GPS. */
export const kmhDepuisAllure = (secParKm: number): number | null =>
  Number.isFinite(secParKm) && secParKm > 0 ? 3600 / secParKm : null;

/** « 19,2 » : le chiffre seul, quand l'unité est déjà dans l'en-tête de colonne. */
// Le séparateur décimal suit la langue (16/12/2026) : « 19,2 » en français, « 19.2 » en anglais.
export const chiffreKmh = (kmh: number, lang: Lang | string = "fr"): string => fmtNombre(kmh, lang, 1);

/** « 19,2 km/h ». */
export const fmtKmh = (kmh: number, lang: Lang | string = "fr"): string => `${chiffreKmh(kmh, lang)} km/h`;
