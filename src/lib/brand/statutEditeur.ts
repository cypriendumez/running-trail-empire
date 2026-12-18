/**
 * LE STATUT JURIDIQUE DE L'ÉDITEUR — un module SERVEUR, délibérément à part.
 *
 * ⚠️ POURQUOI IL N'EST PLUS DANS `editeur.ts`. Il y était, et `EDITEUR.statut` appelait
 * cette fonction AU CHARGEMENT DU MODULE. Or `ProfileSettings.tsx` porte « use client »
 * et importe la fiche d'identité pour y lire l'adresse de contact — et un composant
 * client embarque tout son arbre d'imports. L'appel se retrouvait donc exécuté DANS LE
 * NAVIGATEUR : constaté dans `.next/static/chunks/`, pas supposé.
 *
 * Le navigateur ne reçoit que les variables `NEXT_PUBLIC_*`. Le jour où l'éditeur pose
 * `EDITEUR_STATUT` sur l'hébergement, la page légale aurait affiché le vrai statut au
 * premier rendu (fait côté serveur) puis l'aurait remplacé par « [À COMPLÉTER] » à
 * l'hydratation, avec une erreur React #418 — une mention légale fausse sur un site en
 * vente. Le défaut dormait : tant que la variable est vide, serveur et navigateur
 * rendent le même repère, donc rien ne se voyait.
 *
 * ⚠️ ET IL NE SUFFIT PAS DE DÉPLACER : le motif `env.EDITEUR_STATUT`, avec
 * `env = process.env` en paramètre par défaut, n'écrit JAMAIS `process.env.EDITEUR_STATUT`
 * en toutes lettres. Un garde-fou qui chercherait ce motif littéral ne verrait rien
 * (essayé — il rendait « 0 violation » sur le code fautif). `tests/bundle.test.ts` juge
 * donc les PROPRIÉTÉS lues, pas la forme de l'accès.
 *
 * Ce fichier ne doit être importé que par du code serveur.
 */

/** Le repère affiché tant que l'identité légale n'est pas déclarée. */
export const STATUT_A_COMPLETER = "[À COMPLÉTER / TO BE COMPLETED — statut juridique et n° SIREN/SIRET]";

/**
 * Le statut juridique publié, lu sur l'hébergement.
 *
 * ⚠️ ON NE PUBLIE QU'UNE VALEUR PLAUSIBLE. Une variable posée à « oui », « ok » ou à
 * trois caractères remplirait la page d'un statut qui n'en est pas un, et la mention
 * légale paraîtrait complète tout en étant fausse — pire que le repère visible qu'elle
 * remplace. En dessous de dix caractères, on garde le repère.
 */
export function statutEditeur(env: Record<string, string | undefined> = process.env): string {
  const v = (env.EDITEUR_STATUT ?? "").trim();
  return v.length >= 10 ? v : STATUT_A_COMPLETER;
}

/**
 * LE STATUT DANS LA LANGUE DE LA PAGE (audit du 18/12/2026).
 *
 * `EDITEUR_STATUT` sert les cinq langues avec UNE valeur : l'éditeur l'a écrite en français
 * puis en anglais, séparés par « / ». La page française affichait les deux moitiés, anglais
 * compris. Ici : la moitié française pour le français, l'anglaise pour les autres langues.
 * Une valeur sans « / » (ou le repère à compléter) passe telle quelle. Rien ne change pour la
 * vente : `sirenEditeur` lit toujours la valeur entière.
 */
export function statutEditeurPourLangue(lang: string, env: Record<string, string | undefined> = process.env): string {
  const v = statutEditeur(env);
  if (v === STATUT_A_COMPLETER) return v;
  const moities = v.split(" / ").map((m) => m.trim()).filter(Boolean);
  if (moities.length !== 2) return v;
  return lang === "fr" ? moities[0] : moities[1];
}

/**
 * LE N° SIREN PUBLIÉ DANS LE STATUT — ou `null` tant qu'il n'y en a pas de plausible.
 *
 * ⚠️ IL OUVRE LA VENTE (`lib/billing/vente`, audit du 30/11/2026, B1). Encaisser avant
 * l'immatriculation, c'est exercer hors de tout régime déclaré. Le SIREN se lit DANS
 * `EDITEUR_STATUT`, la phrase même que les mentions légales publient, et nulle part
 * ailleurs : une seconde variable « SIREN » pourrait ouvrir la vente alors que la page
 * légale dit encore « SIREN à venir ». Ici, la vente s'ouvre parce que le numéro EST publié.
 *
 * On ne retient qu'un numéro PLAUSIBLE : ANNONCÉ par « SIREN » ou « SIRET » (« n° » et « : »
 * admis), de neuf chiffres (ou un SIRET de quatorze, dont les neuf premiers sont le SIREN),
 * espaces admis, avec la clé de Luhn que l'Insee applique à tout SIREN. « SIREN à venir », une
 * date, un téléphone ou un code qui passerait la clé de Luhn par hasard n'ouvrent rien.
 */
export function sirenEditeur(env: Record<string, string | undefined> = process.env): string | null {
  const statut = (env.EDITEUR_STATUT ?? "").trim();
  for (const m of statut.matchAll(/\bSIRE[NT]\b\s*(?:n\s*[°o]\.?\s*)?:?\s*(\d(?:[   ]?\d)*)/gi)) {
    const chiffres = m[1].replace(/\D/g, "");
    const siren = chiffres.length === 9 ? chiffres : chiffres.length === 14 ? chiffres.slice(0, 9) : null;
    if (siren && cleLuhnValide(siren)) return siren;
  }
  return null;
}

/** Clé de Luhn : un chiffre sur deux doublé en partant de la droite, la somme finit par 0. */
function cleLuhnValide(chiffres: string): boolean {
  let somme = 0;
  for (let i = 0; i < chiffres.length; i++) {
    let c = Number(chiffres[chiffres.length - 1 - i]);
    if (i % 2 === 1) { c *= 2; if (c > 9) c -= 9; }
    somme += c;
  }
  return somme % 10 === 0;
}
