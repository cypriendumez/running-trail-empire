// ─────────────────────────────────────────────────────────────────────────────
//  LE VERDICT D'UNE SÉRIE NE SE DIT QUE SOUS LA SÉANCE DE CETTE SÉRIE (20/12/2026).
//
//  ⚠️ CAS RÉEL (Cyprien) : sous « ta dernière séance » — 16 km d'endurance à 5'09/km le 20/12, alors que le
//  plan prévoyait 2 km — le coach écrivait « allure tenue du début à la fin de la série : la charge était
//  bien calibrée ». La série était celle du 13/12 (6 répétitions) : `last_quality_exec` est gardé 12 jours,
//  et son verdict était collé sous N'IMPORTE QUELLE dernière sortie. Une sortie continue n'a pas de série,
//  et dire « bien calibrée » d'une sortie huit fois plus longue que prévu est faux.
//
//  La séance de la série est celle que le coach relit pour ses arrêts (`seanceQualite` : la plus chargée du
//  jour de la série). Sans elle (introuvable parmi les séances lues), la date seule tranche.
// ─────────────────────────────────────────────────────────────────────────────

/** La dernière séance affichée est-elle celle de la série relevée ? */
export function estLaSeanceDeLaSerie(
  seance: { date?: unknown } | null | undefined,
  dateSerie: string | null | undefined,
  seanceSerie?: object | null,
): boolean {
  if (!seance || !dateSerie) return false;
  if (seanceSerie) return seance === seanceSerie;
  return String(seance.date ?? "").slice(0, 10) === String(dateSerie).slice(0, 10);
}
