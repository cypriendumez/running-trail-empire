/**
 * LE MODE STRIPE (réel ou test) DE LA CLÉ ET DES ÉVÉNEMENTS REÇUS.
 *
 * ⚠️ NÉ DU 14/12/2026 : l'environnement de test de Stripe envoyait ses événements à
 * https://pacevo.fr/api/stripe/webhook. Le jour où ses signatures passent (même secret posé
 * par erreur, secret de test copié en production), un paiement FICTIF — carte 4242 — donnerait
 * un vrai accès Premium et créerait une recette dans la comptabilité. Un événement dont le mode
 * n'est pas celui de la clé du serveur est donc ignoré, AVANT toute écriture.
 */

export type ModeStripe = "reel" | "test";

/**
 * Le mode d'une clé secrète (`sk_…`) ou restreinte (`rk_…`). `null` si la clé est absente ou
 * d'un format inconnu : on ne devine pas, et l'événement n'est alors pas filtré (le webhook
 * a déjà refusé tout ce qui n'est pas signé avec son secret).
 */
export function modeDeLaCle(cle: string | null | undefined): ModeStripe | null {
  const m = /^(?:sk|rk)_(live|test)_/.exec(String(cle ?? "").trim());
  if (!m) return null;
  return m[1] === "live" ? "reel" : "test";
}

/** Le mode d'un événement, d'après son champ `livemode` (absent ou non booléen : inconnu). */
export function modeDeLEvenement(livemode: unknown): ModeStripe | null {
  return livemode === true ? "reel" : livemode === false ? "test" : null;
}

/**
 * Le mode de l'événement, quand il n'est pas celui du serveur ; `null` sinon.
 * Ne filtre QUE si les deux modes sont connus : une clé illisible ne doit pas couper
 * les vrais paiements.
 */
export function evenementHorsMode(livemode: unknown, cle: string | null | undefined): ModeStripe | null {
  const serveur = modeDeLaCle(cle);
  const evenement = modeDeLEvenement(livemode);
  if (!serveur || !evenement || serveur === evenement) return null;
  return evenement;
}

/** Lit `livemode` dans un corps de webhook NON vérifié, pour le journal seulement. */
export function livemodeDuCorps(corps: string): unknown {
  try {
    return (JSON.parse(corps) as { livemode?: unknown } | null)?.livemode;
  } catch {
    return undefined;
  }
}
