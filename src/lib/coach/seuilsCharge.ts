/**
 * QUAND LA CHARGE PEUT COÛTER UNE SÉANCE DURE — une seule source pour le budget de qualité et les écrans.
 * Deux conditions, l'une OU l'autre : ratio ATL ÷ CTL au-dessus de 1,5, fraîcheur (TSB = CTL − ATL) sous −25.
 * Un écran qui n'en lit qu'une rassure à tort : sous 50 de CTL, le ratio se déclenche avant la fraîcheur.
 * (Le feu du jour a ses propres seuils, plus hauts : 1,8 et −30, dans `coachContext.ts`.)
 *
 * La carte « Charge et affûtage » et la page Charge affichaient « Surcharge — récupère » dès −10, avec
 * « deux à trois jours faciles », alors que le coach garde les séances dures jusqu'à −25 et que le cours
 * dit « normal en préparation » (22/12/2026).
 */
/** Sous ce seuil, le budget de qualité peut retirer une séance dure (`qualityBudget.ts`). */
export const TSB_ALLEGE = -25;
/** Au-dessus de ce ratio ATL ÷ CTL, même effet. */
export const RATIO_ALLEGE = 1.5;
export const ratioEleve = (ctl: number, atl: number) => ctl > 0 && atl / ctl > RATIO_ALLEGE;
/** Entre ce seuil et 0 : charge équilibrée. Dessous, jusqu'à `TSB_ALLEGE` : pleine charge, normale en préparation. */
export const TSB_EQUILIBRE = -10;

export type NiveauFraicheur = "frais" | "montee" | "equilibre" | "pleine" | "haute";

export function niveauFraicheur(tsb: number): NiveauFraicheur {
  if (tsb >= 10) return "frais";
  if (tsb >= 0) return "montee";
  if (tsb >= TSB_EQUILIBRE) return "equilibre";
  return tsb >= TSB_ALLEGE ? "pleine" : "haute";
}
