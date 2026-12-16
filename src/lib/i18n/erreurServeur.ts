import type { Lang } from "@/lib/i18n/translations";

/**
 * LE MESSAGE D'ERREUR D'UNE ROUTE, TEL QU'ON PEUT LE MONTRER AU COUREUR.
 *
 * ⚠️ CONSTAT DU 16/12/2026 : les routes d'API répondent `{ error: "Objectif non enregistré.
 * Réessaie dans un instant." }`, en français, quelle que soit la langue du coureur, et une
 * trentaine d'écrans faisaient `toast.error(j.error || repli)` : un coureur allemand lisait
 * le français du serveur, alors que l'écran avait un repli traduit sous la main. D'autres
 * routes répondent un CODE (`accord_sante_requis`, `Unauthorized`) qu'aucun coureur ne
 * devrait lire tel quel, même en français.
 *
 * Règle : le texte du serveur ne s'affiche qu'à un coureur francophone, et seulement si
 * c'est une phrase. Sinon, le repli traduit de l'écran. Une route qui veut un message
 * précis dans toutes les langues renvoie un code, que l'écran traduit lui-même (voir
 * `texteRefusPaiement`, `messageRefusMotDePasse`).
 */
export function erreurServeur(erreur: unknown, lang: Lang | string, repli: string): string {
  if (lang !== "fr") return repli;
  if (typeof erreur !== "string") return repli;
  const t = erreur.trim();
  // Un code (`accord_sante_requis`, `Unauthorized`, `trop_de_liens`) n'est pas une phrase.
  if (!t || /^[\w.-]+$/.test(t)) return repli;
  return t;
}
