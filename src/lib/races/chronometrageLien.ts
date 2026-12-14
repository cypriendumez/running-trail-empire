/**
 * LES LIENS ET LA LISTE D'EXCLUSION DE CHRONOMÉTRAGE.COM — module LÉGER, sans dépendance : il entre dans
 * le paquet du navigateur (`components/races/LiensCourse`, liste ET fenêtre de la carte), qui calcule
 * la mention « Source : Chronométrage.com » sur le lien d'inscription qu'il affiche. Le reste de
 * l'intégration (lecture de leurs pages, lignes `races`) vit dans `chronometrage.ts`, côté serveur.
 */
export const PREFIXE_CHRONOMETRAGE = "chronometrage:";
export const SOURCE_CHRONOMETRAGE = "Chronométrage.com";
export const URL_LISTE_CHRONOMETRAGE = "https://www.chronometrage.com/events";

/**
 * COURSES RETIRÉES À LA DEMANDE DE CHRONOMÉTRAGE.COM (ou de l'organisateur) : le `slug` de la page
 * `/events/<slug>`, avec la date de la demande en commentaire. Une ligne ajoutée ici suffit :
 *   - la course n'est plus importée ni sa mention affichée (`lienChronometrage` rend `null`) ;
 *   - la synchro suivante (ou `scripts/chronometrage-importer.ts --ecrire`) retire ses lignes
 *     `chronometrage:<slug>:…` du catalogue, et le lien d'inscription posé sur une course d'une
 *     autre source.
 * Une CORRECTION (nom, date, distance) se fait à la main dans la base, puis la course se corrige
 * aussi chez eux : la synchro ne remplace jamais une valeur déjà en base (voir chronometrageSynchro).
 */
export const CHRONOMETRAGE_EXCLUES: readonly string[] = [
  // (aucune au 14/12/2026)
];

/** Un slug de leur site : minuscules, chiffres et tirets simples (« corridadenoel-2 »), rien d'autre. */
const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
export const slugValide = (s: unknown): s is string => typeof s === "string" && s.length > 0 && s.length <= 120 && SLUG.test(s);

export const estExclue = (slug: string, exclues: readonly string[] = CHRONOMETRAGE_EXCLUES) => exclues.includes(slug);

/** La page de l'événement chez eux — c'est aussi leur page d'inscription. */
export const pageEvenement = (slug: string) => `https://www.chronometrage.com/events/${slug}`;

export const estSourceChronometrage = (sourceId: unknown): boolean =>
  typeof sourceId === "string" && sourceId.startsWith(PREFIXE_CHRONOMETRAGE);

/** Le slug d'un `source_id` Chronométrage.com, ou `null` s'il n'en vient pas ou est illisible. */
export function slugDeSource(sourceId: unknown): string | null {
  if (!estSourceChronometrage(sourceId)) return null;
  const s = String(sourceId);
  const fin = s.lastIndexOf(":");
  if (fin <= PREFIXE_CHRONOMETRAGE.length) return null;
  const slug = s.slice(PREFIXE_CHRONOMETRAGE.length, fin);
  return slugValide(slug) ? slug : null;
}

/**
 * Le lien de la mention « Source : Chronométrage.com », ou `null` : identifiant étranger,
 * illisible (jamais une adresse glissée dans la donnée), ou course retirée à leur demande.
 */
export function lienChronometrage(sourceId: unknown, exclues: readonly string[] = CHRONOMETRAGE_EXCLUES): string | null {
  const slug = slugDeSource(sourceId);
  if (!slug || estExclue(slug, exclues)) return null;
  return pageEvenement(slug);
}

/** Le lien d'événement Chronométrage.com reconnu dans une adresse (exacte, rien autour), ou `null`. */
const LIEN_EVENEMENT = /^https:\/\/www\.chronometrage\.com\/events\/([a-z0-9]+(?:-[a-z0-9]+)*)$/;
export function lienChronometrageDuLien(url: unknown, exclues: readonly string[] = CHRONOMETRAGE_EXCLUES): string | null {
  if (typeof url !== "string") return null;
  const slug = LIEN_EVENEMENT.exec(url.trim())?.[1];
  return slug && slugValide(slug) && !estExclue(slug, exclues) ? pageEvenement(slug) : null;
}

