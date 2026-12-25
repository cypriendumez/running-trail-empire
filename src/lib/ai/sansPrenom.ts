/**
 * LE CONTEXTE DU COACH, SANS LE PRÉNOM, POUR LES BROUILLONS ADMIN (audit App Store, 17/12/2026).
 *
 * `buildAthleteContext` (coachContext.ts) écrit le profil sous la forme
 * « - <prénom> · <âge> ans · … ». Les routes admin qui rédigent un brouillon par Gemini
 * (`analyze-session`, `generate-plan`) n'ont pas besoin du prénom : il est remplacé par
 * « l'athlète » AVANT l'envoi. Seule la ligne de profil porte le prénom aujourd'hui ;
 * si une autre ligne le portait un jour, `tests/appstore-viprivee.test.ts` le dirait.
 */
export function contexteSansPrenom(texte: string): string {
  return texte.replace(/^- [^·\n]{1,80}( · (?:\d+|\?) ans · )/gm, "- l'athlète$1");
}
