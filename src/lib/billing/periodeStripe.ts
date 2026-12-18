/**
 * LA FIN DE LA PÉRIODE EN COURS D'UN ABONNEMENT STRIPE — lue au bon endroit selon la version.
 *
 * ⚠️ DÉFAUT CONSTATÉ LE 14/12/2026 (parcours de paiement d'essai). Depuis les versions
 * « basil » de l'API (2025), `current_period_end` n'est plus sur l'abonnement mais sur chaque
 * ligne (`items.data[].current_period_end`). Le client du site est figé en 2024-06-20, mais les
 * WEBHOOKS arrivent dans la version du COMPTE (2026-11-18 pour celui de Pacevo) : le webhook
 * lisait donc toujours `null`. Conséquences : le récapitulatif de résiliation ne donnait pas la
 * date de fin d'accès, et le rappel avant reconduction d'un abonnement ANNUEL (C. conso.
 * L215-1), qui part de cette date, ne serait jamais parti.
 *
 * On lit l'ancien emplacement, puis la première ligne. Renvoie des secondes Unix, ou `null`.
 */
export function finPeriodeStripe(sub: unknown): number | null {
  const s = sub as { current_period_end?: unknown; items?: { data?: Array<{ current_period_end?: unknown }> } } | null;
  const valide = (t: unknown): t is number => typeof t === "number" && t > 0;
  if (valide(s?.current_period_end)) return s.current_period_end;
  const ligne = s?.items?.data?.[0]?.current_period_end;
  return valide(ligne) ? ligne : null;
}

/**
 * L'ABONNEMENT D'UNE FACTURE — même défaut de version (relecture de la PR 198, 14/12/2026).
 *
 * En 2026-11-18, `invoice.subscription` n'existe plus : l'abonnement est sous
 * `parent.subscription_details.subscription`. Le webhook lisait `undefined` sur
 * `invoice.payment_failed` et s'arrêtait sans rien dire : un abonné dont la carte est refusée
 * ne voyait jamais le bandeau « mets à jour ta carte ». On lit les deux emplacements.
 */
export function abonnementDeFacture(inv: unknown): string | null {
  const f = inv as {
    subscription?: unknown;
    parent?: { subscription_details?: { subscription?: unknown } | null } | null;
  } | null;
  const idDe = (v: unknown): string | null =>
    typeof v === "string" && v ? v
    : v && typeof v === "object" && typeof (v as { id?: unknown }).id === "string" ? (v as { id: string }).id
    : null;
  return idDe(f?.subscription) ?? idDe(f?.parent?.subscription_details?.subscription);
}
