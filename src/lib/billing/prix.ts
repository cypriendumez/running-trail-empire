/**
 * LES PRIX QU'UNE VITRINE A LE DROIT D'AFFICHER.
 *
 * Afficher un montant différent de celui qu'on prélève n'est pas un défaut d'affichage,
 * c'est un litige. La source de vérité reste `TARIFS` (`lib/stripe/client.ts`), qui porte
 * les identifiants de prix Stripe — mais ce module tire le SDK et la clé secrète, donc
 * aucun composant client ne peut l'importer.
 *
 * D'où ce module, volontairement SANS dépendance : les vitrines l'importent, et
 * `tests/coach.test.ts` vérifie centime par centime qu'il correspond à `TARIFS`.
 *
 * ⚠️ Il existait auparavant DEUX copies de ces montants, une par vitrine, et une
 * TROISIÈME divergente dans les réglages du profil, qui annonçait « Passer à Pro,
 * 10 € /mois, ou 84 €/an (-30 %) » : trois chiffres dont aucun ne correspondait à ce que
 * Stripe aurait débité, pour un palier « Pro » qui n'existe plus. Une seule copie
 * désormais. Ne pas en refaire une : le test refuse qu'une vitrine cesse d'importer ici.
 */

/** Montants EN CENTIMES, strictement égaux à `TARIFS`. */
export const PRIX_AFFICHES = {
  gratuit: { mois: 0, an: 0 },
  // UNE SEULE FORMULE PAYANTE (Cyprien, 25/12/2026) : Premium à 12,99 €/mois ou 99,90 €/an.
  // Starter (9,99 €) n'est plus vendu : neuf coachs automatiques concurrents sur onze n'ont
  // qu'une formule, et l'écart entre les deux se comprenait mal. À l'année, 8,33 € par mois :
  // quatre mois offerts. C'est ce prix annuel, et non le mensuel, qui fixe les plafonds d'IA
  // (`lib/billing/aiQuota`) ; le calcul complet est figé dans `tests/plafond-support.test.ts`.
  premium: { mois: 1299, an: 9990 },
} as const;

export type CleFormule = keyof typeof PRIX_AFFICHES;
export type Periode = "mois" | "an";

/**
 * LE TARIF ÉTUDIANT : −20 % sur Premium (Cyprien, 30/10/2026).
 *
 * Il passe par un CODE PROMO Stripe saisi au paiement (`allow_promotion_codes` dans
 * `api/stripe/checkout`), remis à la demande après vérification du statut — une adresse
 * e-mail étudiante ou un certificat de scolarité. Pas de code public : il finirait sur
 * un site de bons plans et vaudrait pour tout le monde. Les vitrines affichent CE nombre,
 * jamais un 20 recopié.
 */
export const REMISE_ETUDIANTE_PCT = 20;

/** « 12,99 € » dans la locale de l'athlète. */
export const euros = (centimes: number, lang: string) =>
  (centimes / 100).toLocaleString(lang, { style: "currency", currency: "EUR", minimumFractionDigits: 2 });

/**
 * Prix ramené au mois pour une périodicité donnée — c'est ce qu'on met en gros.
 * En annuel, on divise le total par DOUZE (mois d'accès), pas par dix : l'athlète
 * compare bien « ce que ça me coûte par mois », et c'est là que la remise se voit.
 */
export const parMois = (formule: CleFormule, periode: Periode) =>
  periode === "an"
    ? Math.round(PRIX_AFFICHES[formule].an / 12)
    : PRIX_AFFICHES[formule].mois;

/** Ce que l'athlète économise sur un an, en centimes (0 pour le palier gratuit). */
export const economieAnnuelle = (formule: CleFormule) =>
  PRIX_AFFICHES[formule].mois * 12 - PRIX_AFFICHES[formule].an;

/**
 * Mois offerts sur un an, DÉDUITS des prix réels et arrondis vers le BAS : l'annonce ne peut
 * jamais dépasser l'économie. Premium : 4 (99,90 € au lieu de 155,88 €, soit 55,98 €
 * d'économie, un peu plus de quatre mois).
 *
 * ⚠️ JAMAIS UN POURCENTAGE : 1 − 10/12 vaut 16,67 %, qu'un arrondi à « −17 % » surestimerait
 * sur une promesse commerciale. Des mois entiers, comptés vers le bas, ne mentent pas.
 */
export const moisOfferts = (formule: Exclude<CleFormule, "gratuit">) =>
  Math.floor(economieAnnuelle(formule) / PRIX_AFFICHES[formule].mois);

/** Les mois offerts annoncés par le sélecteur « Annuel ». */
export const MOIS_OFFERTS_MAX = moisOfferts("premium");
