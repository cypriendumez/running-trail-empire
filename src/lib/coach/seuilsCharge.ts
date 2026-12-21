/**
 * SEUILS DE FRAÎCHEUR (TSB = CTL − ATL) — une seule source pour le coach et les écrans.
 *
 * La carte « Charge et affûtage » et la page Charge affichaient « Surcharge — récupère » dès −10, avec
 * « deux à trois jours faciles », alors que le coach garde les séances dures jusqu'à −25 et que le cours
 * dit « normal en préparation » (22/12/2026).
 */
/** Sous ce seuil, le budget de qualité peut retirer une séance dure (`qualityBudget.ts`). */
export const TSB_ALLEGE = -25;
/** Entre ce seuil et 0 : charge équilibrée. Dessous, jusqu'à `TSB_ALLEGE` : pleine charge, normale en préparation. */
export const TSB_EQUILIBRE = -10;

export type NiveauFraicheur = "frais" | "montee" | "equilibre" | "pleine" | "haute";

export function niveauFraicheur(tsb: number): NiveauFraicheur {
  if (tsb >= 10) return "frais";
  if (tsb >= 0) return "montee";
  if (tsb >= TSB_EQUILIBRE) return "equilibre";
  return tsb >= TSB_ALLEGE ? "pleine" : "haute";
}
