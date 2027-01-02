/**
 * LA VENTE EST-ELLE OUVERTE ? — LE VERROU UNIQUE (audit vente et consommation du 30/11/2026, B1).
 *
 * ⚠️ AVANT CE MODULE, SEUL LE MÉDIATEUR FERMAIT LE PAIEMENT, ET SEULEMENT CELUI DE STRIPE.
 * Le jour où `MEDIATEUR_NOM`, `MEDIATEUR_SITE` et les clés Stripe auraient été posés avant
 * l'immatriculation, la vente se serait ouverte ; l'achat intégré des stores, lui, ne
 * dépendait que de la présence des clés RevenueCat. Encaisser avant l'immatriculation ou
 * avant le début d'activité déclaré, c'est exercer hors de tout régime déclaré (code du
 * travail, L8221-3) : redressement, factures sans SIREN, compte Stripe bloqué.
 *
 * La vente n'est ouverte que si les QUATRE conditions tiennent :
 *  · un SIREN plausible est PUBLIÉ dans le statut de l'éditeur (`sirenEditeur`) ;
 *  · un médiateur de la consommation est nommé (`mediateurConso`, art. L612-1 et L616-1) ;
 *  · on est au jour du début d'activité déclaré ou après (`DEBUT_ACTIVITE`, jour de Paris) ;
 *  · Cyprien a DÉCIDÉ d'ouvrir (`OUVERTURE_VENTE`) et ce jour est atteint.
 *
 * Qui le lit : `/api/stripe/checkout` (refus serveur avant toute création chez Stripe),
 * `/api/billing/essai` (le bouton de /pricing et des réglages, web ET appli des stores,
 * se règle sur sa réponse), et le webhook RevenueCat (un achat store arrivé vente fermée
 * est journalisé). Un seul endroit décide ; aucun écran ne recalcule.
 *
 * ⚠️ MODULE SERVEUR : il lit des variables non publiques. Un composant client qui
 * l'importerait lirait toujours « fermée » (`tests/bundle.test.ts` le refuse).
 */
import { sirenEditeur } from "@/lib/brand/statutEditeur";
import { mediateurConso } from "@/lib/brand/mediateur";
import { DEBUT_ACTIVITE } from "@/lib/brand/editeur";
import { aujourdhui, FUSEAU_DEFAUT } from "@/lib/time/fuseau";
import { PRIX_AFFICHES, euros } from "@/lib/billing/prix";

/**
 * LE JOUR D'OUVERTURE DÉCIDÉ PAR CYPRIEN (AAAA-MM-JJ, jour de Paris), ou `null` : pas décidé.
 *
 * ⚠️ `null` = FERMÉE. Avant le 22/12/2026, la vente s'ouvrait SEULE le jour du début d'activité
 * (01/01/2027), alors que Cyprien veut vendre plus tard : rien ne l'aurait retenue. Pouvoir
 * vendre n'est pas décider de vendre. Pour ouvrir : écrire la date ici, puis mettre en ligne.
 *
 * À régler AVANT d'écrire une date : facturation de Gemini (une semaine avant), abonnement
 * MapTiler, Google Actualités retiré du site et de la lettre (licences non commerciales).
 */
export const OUVERTURE_VENTE: string | null = null;

/**
 * L'ACHAT DANS L'APPLI DES STORES, OUVERT À PART (01/01/2027). `null` = suit `OUVERTURE_VENTE`.
 *
 * Apple n'approuve une appli à abonnement que si son examinateur peut acheter (en bac à sable,
 * sans argent réel). Avec un seul verrou, il fallait ouvrir la vente sur le SITE, donc à de vrais
 * clients, pour passer l'examen. Ici, une date ouvre l'achat de l'appli SEULEMENT (iPhone ET Android) ; SIREN, médiateur
 * et début d'activité restent exigés.
 *
 * ⚠️ UNE APPLI PUBLIÉE VEND POUR DE VRAI. N'écrire une date qu'avec l'accord de Cyprien, et envoyer
 * l'appli en « Manually release this version » : approuvée, elle attend qu'il la publie.
 */
export const OUVERTURE_VENTE_APPLI: string | null = null;

export type ManqueVente = "siren" | "mediateur" | "debut_activite" | "ouverture";
export type EtatVente = { ouverte: boolean; manques: ManqueVente[]; essaiLocal?: true };

/**
 * LA DÉROGATION D'ESSAI EN LOCAL (14/12/2026) — tester le parcours de paiement AVANT l'ouverture.
 *
 * Le verrou ferme la vente jusqu'à son ouverture : sans dérogation, le parcours complet
 * (abonnement avec la carte 4242, espace client, résiliation, rétractation) ne pouvait
 * être essayé qu'APRÈS l'ouverture, donc sur de vrais clients. Elle n'ouvre que si les
 * TROIS conditions tiennent, chacune fermant une façon de l'oublier en production :
 *  · `VENTE_ESSAI_LOCAL=1` posé exprès (une variable oubliée ne suffit pas : il faut « 1 ») ;
 *  · une clé Stripe de TEST (`sk_test_`, ou restreinte `rk_test_`) : aucun argent réel ne circule ;
 *  · hors de Vercel (`VERCEL` absent) : ni la production ni une préversion ne l'ouvrent,
 *    même si quelqu'un y posait la variable.
 * Les manques restent listés (le journal dit toujours ce qui fermerait la vente réelle).
 */
export function venteEssaiLocal(env: Record<string, string | undefined> = process.env): boolean {
  return env.VENTE_ESSAI_LOCAL === "1"
    && /^(sk|rk)_test_/.test(env.STRIPE_SECRET_KEY ?? "")
    && !env.VERCEL;
}

const RAISON: Record<ManqueVente, string> = {
  siren: "aucun SIREN plausible publié dans EDITEUR_STATUT",
  mediateur: "aucun médiateur de la consommation (MEDIATEUR_NOM / MEDIATEUR_SITE)",
  debut_activite: `avant le début d'activité déclaré (${DEBUT_ACTIVITE})`,
  ouverture: "Cyprien n'a pas ouvert la vente, ou le jour choisi n'est pas atteint (OUVERTURE_VENTE pour le site, OUVERTURE_VENTE_APPLI pour l'appli seule)",
};

/** L'état de la vente. `env`, `maintenant` et `ouverture` sont injectables pour les tests. */
export function etatVente(
  env: Record<string, string | undefined> = process.env,
  maintenant: Date = new Date(),
  ouverture: string | null = OUVERTURE_VENTE,
): EtatVente {
  const manques: ManqueVente[] = [];
  if (!sirenEditeur(env)) manques.push("siren");
  if (!mediateurConso(env)) manques.push("mediateur");
  const jour = aujourdhui(FUSEAU_DEFAUT, maintenant);
  if (jour < DEBUT_ACTIVITE) manques.push("debut_activite");
  // Une date mal écrite ferme aussi : on n'ouvre que sur un jour lisible et atteint.
  if (!ouverture || !/^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(ouverture) || jour < ouverture) manques.push("ouverture");
  if (manques.length > 0 && venteEssaiLocal(env)) return { ouverte: true, manques, essaiLocal: true };
  return { ouverte: manques.length === 0, manques };
}

/** La vente DANS L'APPLI : ouverte avec celle du site, ou à sa propre date. */
export function etatVenteAppli(
  env: Record<string, string | undefined> = process.env,
  maintenant: Date = new Date(),
  ouvertureAppli: string | null = OUVERTURE_VENTE_APPLI,
  ouverture: string | null = OUVERTURE_VENTE,
): EtatVente {
  const site = etatVente(env, maintenant, ouverture);
  return site.ouverte ? site : etatVente(env, maintenant, ouvertureAppli);
}

/** La raison d'un refus, pour le journal (jamais affichée telle quelle à l'acheteur). */
export const raisonVenteFermee = (e: EtatVente): string => e.manques.map((m) => RAISON[m]).join(" ; ");

/**
 * LA PHRASE POSÉE À CÔTÉ DU BOUTON DE PAIEMENT DE STRIPE : ce qu'on s'engage à payer, et quand.
 *
 * Le bouton final est celui de Stripe (« S'abonner », ou « Démarrer l'essai » avec un essai,
 * qui ne dit pas qu'un paiement suivra) et `submit_type` n'existe pas en mode abonnement.
 * Cette phrase, rendue juste à côté par `custom_text.submit`, dit l'obligation de payer, le
 * montant, le rythme et la date du premier prélèvement (C. conso. L221-14, CJUE C-249/21).
 * Le montant vient de `PRIX_AFFICHES`, égal à `TARIFS` (test), que la route vient de comparer
 * au tarif Stripe.
 *
 * ⚠️ PAS DE DATE, LA DURÉE (relecture du 30/11/2026). Une date calculée à l'ouverture de la
 * session pouvait différer d'un jour de celle de Stripe : l'essai part quand l'acheteur
 * VALIDE (la session reste ouverte jusqu'à 24 h), et minuit à Paris tombe entre les deux.
 * Fixer `trial_end` à la création aurait figé la date, mais Stripe Checkout exige qu'elle soit
 * à plus de 48 h : le dernier jour d'essai, la session serait refusée. « À la fin des N jours
 * d'essai » est exact dans tous les cas, et Stripe affiche lui-même la date sur sa page.
 */
export function messagePaiement(formule: "premium", periode: "mois" | "an", joursEssai: number): string {
  const nom = formule.charAt(0).toUpperCase() + formule.slice(1);
  const prix = `${euros(PRIX_AFFICHES[formule][periode], "fr-FR")} ${periode === "an" ? "par an" : "par mois"}`;
  if (joursEssai > 0) {
    const duree = `${joursEssai} jour${joursEssai > 1 ? "s" : ""} d'essai`;
    return `Commande avec obligation de paiement : abonnement ${nom}, ${prix}. Rien n'est prélevé pendant les ${duree} ; le premier prélèvement aura lieu automatiquement à la fin des ${duree}, puis à chaque échéance, sauf résiliation avant.`;
  }
  return `Commande avec obligation de paiement : abonnement ${nom}, ${prix}, prélevés dès aujourd'hui puis automatiquement à chaque échéance, sauf résiliation.`;
}
