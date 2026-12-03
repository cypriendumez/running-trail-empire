/**
 * CE COMPTE PAIE-T-IL DÉJÀ ? (03/12/2026)
 *
 * ⚠️ PAYER DEUX FOIS LE MÊME SERVICE. Le site vend l'abonnement par Stripe, l'appli des stores
 * par l'achat intégré : rien n'empêchait un abonné du site d'acheter de nouveau dans l'appli,
 * ni un abonné de l'appli (ou du site) de repasser par le paiement du site. Apple interdit
 * de faire payer deux fois le même contenu (règle 3.1.2(b)), et l'abonné l'aurait découvert
 * sur son relevé.
 *
 *  · « site » : un abonnement Stripe est en cours (`stripe_subscription_id`, effacé par le
 *    webhook Stripe quand l'abonnement prend fin). Il se gère depuis Profil → Abonnement.
 *  · « autre » : un accès payant sans abonnement Stripe — pris dans l'appli des stores, ou
 *    accordé à la main. Il se gère là où il a été souscrit.
 *  · `null` : palier gratuit, essai compris (l'essai ne change pas `subscription_tier`).
 *
 * Un profil absent donne `null` : chaque appelant DOIT donc refuser un profil illisible avant
 * d'arriver ici (`/api/stripe/checkout` répond 503, `/api/billing/essai` aussi, depuis la
 * relecture du 03/12/2026 qui l'a trouvée muette).
 */
export type AbonnementEnCours = "site" | "autre" | null;

export function abonnementEnCours(
  profil: { subscription_tier?: string | null; stripe_subscription_id?: string | null } | null | undefined,
): AbonnementEnCours {
  if (!profil) return null;
  if (profil.stripe_subscription_id) return "site";
  const palier = profil.subscription_tier ?? "free";
  return palier !== "free" && palier !== "" ? "autre" : null;
}
