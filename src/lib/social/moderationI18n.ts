/**
 * LE REFUS D'UN TEXTE GROSSIER, dans les cinq langues (03/12/2026), pour les pages : nom et
 * présentation du profil (vérifiés par `/api/moderation`, `lib/social/verifierTexte`) et nom
 * saisi à l'inscription (refusé par `/api/auth/confirmation`). Apple veut un filtre sur TOUT
 * contenu visible des autres (règle 1.2). Ce fichier ne contient aucun mot filtré : il peut
 * partir dans le navigateur.
 */
import type { Lang } from "@/lib/i18n/translations";

export const REFUS_GROSSIERETE: Record<Lang, string> = {
  fr: "Ce texte contient un mot qui n'a pas sa place ici : modifie-le avant d'enregistrer.",
  en: "This text contains a word that doesn't belong here: change it before saving.",
  de: "Dieser Text enthält ein Wort, das hier nichts zu suchen hat: Ändere es vor dem Speichern.",
  es: "Este texto contiene una palabra que no tiene cabida aquí: cámbiala antes de guardar.",
  pt: "Este texto contém uma palavra que não tem lugar aqui: altera-a antes de guardar.",
};

/** La vérification n'a pas pu se faire (réseau, serveur) : rien n'est enregistré, on le dit. */
export const VERIF_IMPOSSIBLE: Record<Lang, string> = {
  fr: "Impossible de vérifier ce texte pour l'instant : rien n'est enregistré, réessaie dans un instant.",
  en: "This text can't be checked right now: nothing was saved, try again in a moment.",
  de: "Dieser Text kann gerade nicht geprüft werden: Nichts wurde gespeichert, versuch es gleich noch einmal.",
  es: "No se puede comprobar este texto ahora mismo: no se ha guardado nada, inténtalo de nuevo en un momento.",
  pt: "Não é possível verificar este texto agora: nada foi guardado, tenta de novo daqui a pouco.",
};
