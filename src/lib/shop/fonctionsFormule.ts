import { COMPARATEUR_ACTIF } from "./comparateurActif";

/** Le rang du comparateur parmi les fonctions de l'accueil (`landingI18n`, `features.items`). */
export const RANG_COMPARATEUR = 7;

/**
 * CE QUE COMPREND UNE FORMULE, SANS UNE FONCTION ÉTEINTE (22/12/2026, audit App Store, règle 2.3.1).
 *
 * L'accueil retirait « Comparateur de chaussures » ; /pricing et Profil › Abonnement lisaient le
 * même dictionnaire sans le filtre, et vendaient donc une fonction absente. Les trois passent ici.
 */
export function fonctionsVisibles(fonctions: string[], fiches: { title: string }[]): string[] {
  return fonctions.filter((f) => COMPARATEUR_ACTIF || f !== fiches[RANG_COMPARATEUR].title);
}
