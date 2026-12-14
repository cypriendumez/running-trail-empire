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
 *   - la course n'est plus importée, et elle disparaît TOUT DE SUITE de l'affichage : ses lignes ne sont
 *     plus servies (`sansCoursesExclues` sur les lectures publiques, `ligneChronometrageExclue` sur la
 *     fiche, le détail et la lettre), et un lien vers elle n'est jamais un bouton (`lienVersExclue`) ;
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

/**
 * Leur hôte : « chronometrage.com » et TOUT sous-domaine (« www. », « inscription. »…), point final
 * toléré (« chronometrage.com. ») ; jamais « chronometrage.com.evil.fr » ni « evilchronometrage.com ».
 * La MÊME règle que les plateformes d'inscription (`estPlateformeInscription`, lib/races/inscriptionSite) :
 * deux règles différentes donnaient un bouton chez eux sans la mention (relecture du 14/12/2026).
 */
export function estHoteChronometrage(hostname: string): boolean {
  const h = hostname.toLowerCase().replace(/\.$/, "");
  return h === "chronometrage.com" || h.endsWith(".chronometrage.com");
}

/**
 * Le slug d'une adresse de LEUR site, quelle qu'en soit la forme posée par la veille ou à la main :
 * avec ou sans « www. », en http, avec une langue (« /fr/events/x »), une barre finale, une requête ou
 * une ancre (relecture du 14/12/2026 : seule la forme exacte était reconnue, le bouton s'affichait
 * alors sans la mention promise). `undefined` = pas leur site ; `null` = leur site, sans événement lisible.
 */
function lireLeurAdresse(url: unknown): string | null | undefined {
  if (typeof url !== "string") return undefined;
  let u: URL; try { u = new URL(url.trim()); } catch { return undefined; }
  if (u.protocol !== "https:" && u.protocol !== "http:") return undefined;
  if (u.username || u.password || u.port) return undefined;
  if (!estHoteChronometrage(u.hostname)) return undefined;
  // Le slug est le segment qui suit « /events/ » ; la suite du chemin (« …/events/x/inscription ») est ignorée.
  const m = /^(?:\/[a-z]{2}(?:-[a-z]{2})?)?\/events\/([^/]+)(?:\/.*)?$/i.exec(u.pathname);
  const slug = m ? m[1].toLowerCase() : null;
  return slug && slugValide(slug) ? slug : null;
}

export const estAdresseChronometrage = (url: unknown): boolean => lireLeurAdresse(url) !== undefined;

/** L'adresse mène-t-elle à une course RETIRÉE à leur demande ? Alors elle n'est jamais un bouton. */
export function lienVersExclue(url: unknown, exclues: readonly string[] = CHRONOMETRAGE_EXCLUES): boolean {
  const slug = lireLeurAdresse(url);
  return !!slug && estExclue(slug, exclues);
}

/**
 * Le lien de la mention pour une adresse de leur site, ou `null` (autre site, ou course exclue) :
 * la page canonique de l'événement, ou leur page d'accueil si l'adresse ne nomme pas d'événement.
 */
export function lienChronometrageDuLien(url: unknown, exclues: readonly string[] = CHRONOMETRAGE_EXCLUES): string | null {
  const slug = lireLeurAdresse(url);
  if (slug === undefined) return null;
  if (slug === null) return "https://www.chronometrage.com/";
  return estExclue(slug, exclues) ? null : pageEvenement(slug);
}

/** À l'écriture : une adresse d'événement de leur site ramenée à sa forme canonique ; toute autre, inchangée. */
export function normaliserLienChronometrage(url: string): string {
  const slug = lireLeurAdresse(url);
  return slug ? pageEvenement(slug) : url;
}

/** Une ligne `chronometrage:<slug exclu>:…` : elle ne s'affiche plus NULLE PART (liste, fiche, carte, lettre). */
export function ligneChronometrageExclue(r: { source_id?: unknown } | null | undefined,
  exclues: readonly string[] = CHRONOMETRAGE_EXCLUES): boolean {
  const slug = slugDeSource(r?.source_id);
  return !!slug && estExclue(slug, exclues);
}

/**
 * LE FILTRE UNIQUE DES LECTURES PUBLIQUES de `races` : écarte les lignes des courses exclues, dès la
 * demande, sans attendre la synchro (qui les retire ensuite). Sans exclusion, la requête est inchangée.
 * ⚠️ Le catalogue public est mis en cache (`unstable_cache`, lib/races/catalogue, tag « catalogue ») :
 * une exclusion n'y agit qu'à la fin du cache, ou après un `revalidateTag("catalogue")` (fait par la
 * route de la synchro dès qu'elle retire une ligne).
 * `source_id IS NULL` gardé explicitement : `NOT LIKE` sur NULL rendrait NULL, et la ligne disparaîtrait.
 */
export function sansCoursesExclues<Q extends { or(filtres: string): Q }>(q: Q, exclues: readonly string[] = CHRONOMETRAGE_EXCLUES): Q {
  let r = q;
  for (const slug of exclues) {
    if (!slugValide(slug)) continue;
    r = r.or(`source_id.is.null,source_id.not.like."${PREFIXE_CHRONOMETRAGE}${slug}:*"`);
  }
  return r;
}
