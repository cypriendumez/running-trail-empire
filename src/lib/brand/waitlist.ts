/**
 * L'OFFRE FONDATEUR DE LA LISTE D'ATTENTE — une seule source, facile à changer.
 *
 * ⚠️ RETIRÉE DE LA PAGE LE 21/12/2026 (décision de Cyprien) : plus aucun texte public ne
 * l'annonce. La constante reste parce que la promesse tient pour ceux qui l'ont lue :
 * les inscrits à la liste d'attente AVANT le 21/12/2026 et les 4 premiers clients à qui
 * l'e-mail du 19/11/2026 l'a promise. Le coupon Stripe du lancement doit les couvrir.
 *
 * ⚠️ LA REMISE VIT DANS STRIPE, PAS ICI (décidé le 18/12/2026). La page de paiement accepte les
 * codes promo (`allow_promotion_codes`, route `/api/stripe/checkout`) : la remise fondateur est un
 * CODE PROMO Stripe, comme la remise étudiante, et le webhook la reprend dans l'e-mail de
 * confirmation. À créer par Cyprien dans le tableau de bord Stripe, en mode réel, avant de l'annoncer :
 *   · un coupon de −{remisePct} %, durée « répétée », 12 mois (= la PREMIÈRE année : douze
 *     mensualités, ou la première annuité) ;
 *   · un code promo sur ce coupon, limité à {places} utilisations, « première commande
 *     uniquement », à envoyer à la liste d'attente le jour de l'ouverture.
 * Si ces chiffres changent ici, changer le coupon aussi : le texte affiché et la remise
 * débitée doivent rester les mêmes.
 *
 * ⚠️ RENTABILITÉ. L'offre est volontairement BORNÉE : réservée aux `places` premiers, remise
 * limitée à la PREMIÈRE année (renouvellement au plein tarif ensuite). Même à −30 %, le revenu
 * reste très au-dessus du coût marginal d'un coureur (l'IA coûte quelques centimes). Changer
 * `places` ou `remisePct` ici met à jour le texte partout — ne jamais recopier ces chiffres.
 */
export const OFFRE_FONDATEUR = {
  /** Nombre de places à tarif fondateur (crée la rareté, borne le coût de la remise). */
  places: 100,
  /** Remise, en %, sur la PREMIÈRE année d'abonnement uniquement. */
  remisePct: 30,
} as const;
