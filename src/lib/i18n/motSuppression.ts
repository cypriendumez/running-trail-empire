import type { Lang } from "@/lib/i18n/base";

/**
 * LE MOT À TAPER POUR SUPPRIMER SON COMPTE, DANS LA LANGUE DU COUREUR (16/12/2026).
 * Il était « SUPPRIMER » partout : un coureur anglais ou allemand devait taper un mot
 * français. Source unique de l'écran (Paramètres › Zone sensible). La page publique
 * /suppression-compte et l'assistant d'aide (`src/data/helpKb.ts`) écrivent le mot en dur :
 * `tests/suppression-compte.test.ts` les tient au même mot que cette table.
 */
export const MOT_SUPPRESSION: Record<Lang, string> = {
  fr: "SUPPRIMER",
  en: "DELETE",
  de: "LÖSCHEN",
  es: "ELIMINAR",
  pt: "ELIMINAR",
};

export function motSuppression(lang: Lang): string {
  return MOT_SUPPRESSION[lang] ?? MOT_SUPPRESSION.fr;
}

/** La saisie confirme-t-elle la suppression ? Espaces et casse ignorés (« delete » passe). */
export function suppressionConfirmee(saisie: string, lang: Lang): boolean {
  // `normalize` : un « Ö » collé en deux caractères (O + tréma) reste un Ö.
  return saisie.normalize("NFC").trim().toLocaleUpperCase("fr") === motSuppression(lang);
}
