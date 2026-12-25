import Stripe from "stripe";
import type { Acces } from "@/lib/billing/access";

/**
 * LES DEUX TARIFS : une formule, Premium, au mois ou à l'année (25/12/2026).
 *
 * ⚠️ « Annuel » n'est PAS une formule, c'est une périodicité. La page en faisait une carte,
 * ce qui obligeait à lui inventer des exclusivités : c'est de là que venaient « Posture Lab »
 * et « Accès API développeur », deux fonctionnalités qui n'existent pas.
 *
 * Starter n'est plus vendu. Le palier `starter` reste dans `lib/billing/access` pour un compte
 * qui le porterait déjà, mais aucun paiement ne peut plus l'acheter.
 *
 * Remise annuelle : QUATRE MOIS OFFERTS (voir `lib/billing/prix`). On affiche des mois
 * offerts, jamais un pourcentage arrondi.
 *
 * ⚠️ UN PRIX STRIPE NE SE MODIFIE PAS : 12,99 € et 99,90 € doivent être CRÉÉS et leurs
 * identifiants posés dans STRIPE_PRICE_PREMIUM_MONTHLY et _YEARLY. Le paiement relit le montant
 * chez Stripe et refuse de débiter un autre prix que celui affiché (`api/stripe/checkout`).
 */
export const TARIFS = {
  premium: {
    acces: "premium" as Extract<Acces, "starter" | "premium">,
    mois:  { centimes: 1299, env: "STRIPE_PRICE_PREMIUM_MONTHLY" },
    an:    { centimes: 9990, env: "STRIPE_PRICE_PREMIUM_YEARLY" },
  },
} as const;

export type Formule = keyof typeof TARIFS;
export type Periode = "mois" | "an";

export const FORMULES = Object.keys(TARIFS) as Formule[];
export const estFormule = (v: unknown): v is Formule => FORMULES.includes(v as Formule);
export const estPeriode = (v: unknown): v is Periode => v === "mois" || v === "an";

/** L'identifiant de tarif Stripe d'une combinaison, ou une chaîne vide s'il manque. */
export const priceIdDe = (f: Formule, p: Periode): string => process.env[TARIFS[f][p].env] ?? "";

/**
 * L'ACCÈS QUE DONNE UN TARIF ACHETÉ.
 *
 * Le webhook écrivait « pro » EN DUR, quelle que soit la formule payée : un athlète qui
 * prenait Essentiel obtenait donc l'IA, et l'écart de prix entre les deux formules ne
 * voulait plus rien dire. On remonte désormais du `price` de l'abonnement vers la
 * formule, et on retombe sur `complet` si le tarif est inconnu — jamais l'inverse :
 * quelqu'un qui a payé ne doit pas se retrouver sans accès parce qu'une variable
 * d'environnement manque.
 */
export function accesDuPrice(priceId: string | null | undefined): Extract<Acces, "starter" | "premium"> {
  const id = String(priceId ?? "");
  if (!id) return "premium";
  for (const f of FORMULES) {
    for (const p of ["mois", "an"] as const) {
      if (priceIdDe(f, p) && priceIdDe(f, p) === id) return TARIFS[f].acces;
    }
  }
  // Les anciens tarifs uniques donnaient tout : ils restent au niveau le plus haut.
  return "premium";
}

/**
 * Le paiement est-il réellement configuré ?
 *
 * Sans cette vérification, un athlète qui clique sur « S'abonner » déclenchait un appel
 * Stripe avec une clé absente : erreur 500 opaque côté serveur, message générique côté
 * écran, aucune indication de la cause. Mieux vaut dire franchement que le paiement
 * n'est pas encore ouvert — ce qui est le cas aujourd'hui, les cinq variables étant vides.
 */
export const stripeConfigured = Boolean(
  process.env.STRIPE_SECRET_KEY
  && FORMULES.every((f) => priceIdDe(f, "mois") && priceIdDe(f, "an")),
);

export const stripe = new Stripe(process.env.STRIPE_SECRET_KEY ?? "sk_not_configured", {
  apiVersion: "2024-06-20",
  typescript: true,
});
