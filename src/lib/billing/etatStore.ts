/**
 * L'ÉTAT D'UN ABONNEMENT PRIS DANS L'APPLI, tiré d'un événement RevenueCat (04/12/2026).
 *
 * ⚠️ LE DÉFAUT : seul le webhook Stripe écrivait l'état d'abonnement (`etatAbonnement`). Un
 * abonné de l'appli n'avait donc ni date de souscription (pas de bouton « Renoncer au contrat
 * ici »), ni périodicité (pas de rappel avant la reconduction annuelle, art. L215-1). Or
 * Pacevo reste le professionnel face à lui : Apple vend en son nom mais pour notre compte
 * (commissionnaire), et le développeur reste seul responsable de l'app, droit de la
 * consommation compris (contrat développeur d'Apple, Schedule 2, § 1.1, § 1.3 et § 5.4 ;
 * preuve datée dans le dossier des preuves du chantier, sources/PREUVES.md).
 *
 * ⚠️ FONCTION PURE, testée sans base : elle dit l'état APRÈS l'événement, à partir de l'état
 * déjà connu. Elle n'invente rien : une date que l'événement ne donne pas reste celle d'avant,
 * ou `null`.
 */
import type { EtatAbonnement } from "@/lib/billing/etatAbonnement";
import { periodeDuProduit } from "@/lib/billing/stores";

/** Les événements qui disent « l'abonnement court » (`NON_RENEWING_PURCHASE` n'en est pas un :
 *  nous ne vendons pas d'achat sans renouvellement). */
const EN_COURS = new Set(["INITIAL_PURCHASE", "RENEWAL", "PRODUCT_CHANGE", "UNCANCELLATION"]);

/** La boutique qui a encaissé, d'après le champ `store` de RevenueCat. Toute autre valeur
 *  (offre accordée à la main, Stripe…) n'est pas un achat payé dans l'appli. */
export function magasinDe(store: unknown): "apple" | "google" | null {
  if (store === "APP_STORE" || store === "MAC_APP_STORE") return "apple";
  if (store === "PLAY_STORE") return "google";
  return null;
}

/** Un instant RevenueCat (millisecondes) en ISO, ou `null`. */
function instant(ms: unknown): string | null {
  return typeof ms === "number" && ms > 0 ? new Date(ms).toISOString() : null;
}

/**
 * Un remboursement accordé par la boutique : RevenueCat n'a pas d'événement « remboursement »,
 * il envoie une résiliation au motif `CUSTOMER_SUPPORT`, avec une fin déjà passée. Si la fin
 * est encore à venir, ce n'est qu'une résiliation : l'accès court jusque-là.
 *
 * ⚠️ FIN INCONNUE = PAS DE CONCLUSION. Retirer l'accès d'un abonné payant sur une date
 * absente serait pire que le laisser : `remboursementSansFin` le signale à l'éditeur.
 */
export function estRemboursement(ev: Record<string, unknown>, maintenant: Date): boolean {
  if (ev.type !== "CANCELLATION" || ev.cancel_reason !== "CUSTOMER_SUPPORT") return false;
  const fin = typeof ev.expiration_at_ms === "number" ? ev.expiration_at_ms : null;
  // L'instant de l'ÉVÉNEMENT, pas celui du traitement : un renvoi tardif garde son
  // `event_timestamp_ms` (documentation RevenueCat) et ne doit pas changer la conclusion.
  const quand = typeof ev.event_timestamp_ms === "number" ? ev.event_timestamp_ms : maintenant.getTime();
  return fin !== null && fin <= quand;
}

/**
 * Une résiliation qui vise un contrat ANTÉRIEUR à celui en cours (achat d'avant la date de
 * souscription connue) : un événement renvoyé tard, après un réabonnement. Il ne doit rien
 * couper. NB : RevenueCat n'envoie le remboursement que pour la DERNIÈRE période d'un
 * abonnement (« refunds for earlier periods do not trigger it », lue le 04/12/2026).
 */
export function visaUnAncienContrat(ev: Record<string, unknown>, existant: EtatAbonnement | null): boolean {
  const achat = typeof ev.purchased_at_ms === "number" ? ev.purchased_at_ms : null;
  const debut = existant?.source === "store" && existant.souscritLe ? Date.parse(existant.souscritLe) : null;
  return achat !== null && debut !== null && achat < debut;
}

/** Une résiliation au motif `CUSTOMER_SUPPORT` sans date de fin : remboursement possible,
 *  mais rien ne permet de le dire. L'accès reste ouvert ; l'éditeur vérifie à la main. */
export function remboursementSansFin(ev: Record<string, unknown>): boolean {
  return ev.type === "CANCELLATION" && ev.cancel_reason === "CUSTOMER_SUPPORT" && typeof ev.expiration_at_ms !== "number";
}

/**
 * L'état après l'événement, ou `null` s'il n'y a rien à écrire.
 *
 * `existant` n'est repris que s'il vient déjà du store : l'état d'un ancien abonnement du
 * site garderait sinon SA date de souscription, et rouvrirait un délai de rétractation
 * qui n'a rien à voir avec cet achat.
 */
export function etatStoreApres(
  ev: Record<string, unknown>,
  existant: EtatAbonnement | null,
  maintenant: Date,
): EtatAbonnement | null {
  const type = String(ev.type ?? "");
  const magasin = magasinDe(ev.store);
  const avant = existant?.source === "store" ? existant : null;
  const fin = instant(ev.expiration_at_ms)?.slice(0, 10) ?? null;

  if (EN_COURS.has(type)) {
    if (!magasin) return null;
    const produit = type === "PRODUCT_CHANGE" ? (ev.new_product_id ?? ev.product_id) : ev.product_id;
    // Un NOUVEAU contrat ouvre un nouveau délai de 14 jours : le premier achat, ou un
    // réabonnement après la fin du précédent (RevenueCat l'envoie comme `RENEWAL`).
    const nouveauContrat = type === "INITIAL_PURCHASE" || (type === "RENEWAL" && avant?.statut === "canceled");
    return {
      statut: ev.period_type === "TRIAL" ? "trialing" : "active",
      periodeFin: fin ?? avant?.periodeFin ?? null,
      annuleALaFin: false,
      // Le paiement refusé du site renvoie vers la carte bancaire : sans objet ici.
      echecPaiement: false,
      souscritLe: nouveauContrat ? instant(ev.purchased_at_ms) : avant?.souscritLe ?? null,
      intervalle: periodeDuProduit(produit) ?? avant?.intervalle ?? null,
      source: "store",
      magasin,
    };
  }

  if (!avant) return null;
  if (type === "CANCELLATION") {
    if (visaUnAncienContrat(ev, avant)) return null;
    if (estRemboursement(ev, maintenant)) return { ...avant, statut: "canceled", annuleALaFin: false, periodeFin: fin ?? avant.periodeFin };
    // ⚠️ UN REMBOURSEMENT N'EST PAS UNE RÉSILIATION : « this doesn't mean that a subscription's
    // autorenewal preference has been deactivated » (documentation RevenueCat, motif
    // CUSTOMER_SUPPORT, lue le 04/12/2026). Conclure « résilié » ferait taire le rappel annuel
    // (L215-1) d'un abonnement qui peut encore se reconduire : on n'écrit rien, l'éditeur
    // vérifie (journal de `traiterEvenementStore`).
    if (ev.cancel_reason === "CUSTOMER_SUPPORT") return null;
    return { ...avant, annuleALaFin: true, periodeFin: fin ?? avant.periodeFin };
  }
  if (type === "EXPIRATION") {
    if (visaUnAncienContrat(ev, avant)) return null;
    return { ...avant, statut: "canceled", annuleALaFin: false, periodeFin: fin ?? avant.periodeFin };
  }
  return null;
}
