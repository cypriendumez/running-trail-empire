import type { Lang } from "@/lib/i18n/translations";

/**
 * LE COMPTE À REBOURS COURT AVANT UNE COURSE, DANS LA LANGUE DU COUREUR (17/12/2026).
 *
 * « J-2 » est une notation française (« jour J ») : elle s'affichait telle quelle en anglais,
 * en allemand, en espagnol et en portugais (vu sur pacevo.fr le 17/12, tableau de bord en
 * anglais). Chaque langue a la sienne : D-2 (« D-Day »), T-2 (« Tag X »), D-2 (« día D »,
 * « dia D »). Une seule source, pour que la carte d'objectif, l'affûtage, le profil et les
 * fiches disent la même chose.
 */
const LETTRE: Record<Lang, string> = { fr: "J", en: "D", de: "T", es: "D", pt: "D" };

export function compteARebours(jours: number, lang: Lang | string): string {
  const l = (LETTRE as Record<string, string>)[lang] ?? LETTRE.fr;
  // Trait d'union insécable : « J‑2 » ne se coupe jamais en fin de ligne.
  return `${l}‑${jours}`;
}

/**
 * UN POURCENTAGE ÉCRIT SELON LA LANGUE (17/12/2026). La même carte écrivait « 63% » (forme)
 * et « 56 % » (discipline) : l'anglais colle le signe, le français, l'allemand, l'espagnol et
 * le portugais le séparent d'une espace fine insécable.
 */
export function pourcent(valeur: number, lang: Lang | string): string {
  return lang === "en" ? `${valeur}%` : `${valeur} %`;
}
