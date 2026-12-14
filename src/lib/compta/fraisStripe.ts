/**
 * LES FRAIS STRIPE D'UNE FACTURE PAYÉE — lus sur la transaction de solde de son paiement.
 *
 * Extrait du webhook le 14/12/2026 (relecture de la PR 198) pour être TESTÉ avec un faux
 * client Stripe : c'est ici que la compta risque de perdre une information sans le dire.
 *
 *  · En API 2026-11-18, l'événement `invoice.paid` n'a plus `charge` : on relit la facture
 *    avec le client du site, figé en 2024-06-20, qui la rend encore sous l'ancienne forme.
 *  · Ne LÈVE JAMAIS : une panne de Stripe ne doit pas empêcher l'encaissement d'être écrit.
 *    Elle est RENDUE (`erreur`) pour que l'appelant la journalise, et l'écriture comptable
 *    porte alors la note « frais à saisir à la main » (`lib/compta/stripe`).
 */
type FactureLue = { id?: string | null; charge?: string | { id: string } | null; amount_paid?: unknown; paid_out_of_band?: unknown };
type ClientStripe = {
  invoices: { retrieve(id: string): Promise<unknown> };
  charges: { retrieve(id: string, o: { expand: string[] }): Promise<unknown> };
};

const idCharge = (f: FactureLue | null | undefined): string | null =>
  typeof f?.charge === "string" ? f.charge : f?.charge && typeof f.charge === "object" ? f.charge.id : null;

export async function fraisDeFacture(facture: unknown, client: ClientStripe): Promise<{ cents: number | null; erreur: string | null }> {
  try {
    const inv = facture as FactureLue;
    let chargeId = idCharge(inv);
    if (!chargeId && inv?.id) chargeId = idCharge((await client.invoices.retrieve(inv.id)) as FactureLue);
    // Facture à 0 € (essai) : aucun paiement, aucun frais, rien d'anormal. Une facture PAYÉE
    // sans paiement lisible, elle, l'est : on le dit (relecture de la PR 198, 14/12/2026),
    // sinon les frais manquaient de la compta sans que rien ne remonte dans /admin.
    // Une facture marquée « payée hors Stripe » à la main n'a, par nature, aucun paiement à lire :
    // ce n'est pas une anomalie (relecture de la PR 199).
    const paye = typeof inv?.amount_paid === "number" && inv.amount_paid > 0 && inv?.paid_out_of_band !== true;
    if (!chargeId) return { cents: null, erreur: paye ? "facture payée sans paiement lisible" : null };
    const ch = (await client.charges.retrieve(chargeId, { expand: ["balance_transaction"] })) as { balance_transaction?: unknown };
    const bt = ch.balance_transaction as { fee?: unknown } | string | null | undefined;
    if (bt && typeof bt === "object" && typeof bt.fee === "number") return { cents: bt.fee, erreur: null };
    return { cents: null, erreur: "transaction de solde illisible (frais absents)" };
  } catch (e) {
    return { cents: null, erreur: e instanceof Error ? e.message : String(e) };
  }
}
