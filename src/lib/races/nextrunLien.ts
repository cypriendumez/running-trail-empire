/**
 * LES LIENS ET LA LISTE D'EXCLUSION DE NEXTRUN — module LÉGER, sans dépendance : il entre dans le paquet
 * du navigateur (`components/races/LiensCourse`, liste ET fenêtre de la carte), qui calcule la mention
 * « Source : NextRun » sur le lien d'inscription qu'il affiche. Le reste de l'intégration (lecture de
 * leurs pages, lignes `races`) vit dans `nextrun.ts`, côté serveur. Même forme que `chronometrageLien.ts`.
 */
export const PREFIXE_NEXTRUN = "nextrun:";
export const SOURCE_NEXTRUN = "NextRun";
/** Leur site : le lien de la mention quand l'adresse ne nomme pas d'événement. */
export const URL_SITE_NEXTRUN = "https://nextrun.fr/";
/** Le plan de leur site (annoncé par leur robots.txt) : la liste des événements et leur date de modification. */
export const URL_PLAN_NEXTRUN = "https://nextrun.fr/sitemap.xml";

/**
 * COURSES RETIRÉES À LA DEMANDE DE NEXTRUN (ou de l'organisateur) : le `slug` de la page
 * `/events/<slug>`, avec la date de la demande en commentaire. Une ligne ajoutée ici suffit :
 *   - la course n'est plus importée, et elle disparaît TOUT DE SUITE de l'affichage : ses lignes ne sont
 *     plus servies (`sansCoursesNextrunExclues` sur les lectures publiques, `ligneNextrunExclue` sur la
 *     fiche, le détail et la lettre), et un lien vers elle n'est jamais un bouton (`lienVersExclueNextrun`) ;
 *   - la synchro suivante (ou `scripts/nextrun-importer.ts --ecrire`) retire ses lignes `nextrun:<slug>:…`
 *     du catalogue, et le lien d'inscription posé sur une course d'une autre source.
 * Une CORRECTION (nom, date, distance) se fait à la main dans la base : la synchro ne remplace jamais une
 * valeur déjà en base (voir nextrunSynchro).
 */
export const NEXTRUN_EXCLUES: readonly string[] = [
  // (aucune au 18/12/2026)
];

/** Un slug de leur site : minuscules, chiffres et tirets simples (« 10-km-de-guichen »), rien d'autre. */
const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
export const slugNextrunValide = (s: unknown): s is string => typeof s === "string" && s.length > 0 && s.length <= 120 && SLUG.test(s);

export const estExclueNextrun = (slug: string, exclues: readonly string[] = NEXTRUN_EXCLUES) => exclues.includes(slug);

/** La page de l'événement chez eux — c'est aussi leur page d'inscription. */
export const pageEvenementNextrun = (slug: string) => `https://nextrun.fr/events/${slug}`;

export const estSourceNextrun = (sourceId: unknown): boolean =>
  typeof sourceId === "string" && sourceId.startsWith(PREFIXE_NEXTRUN);

/** Le slug d'un `source_id` NextRun (`nextrun:<slug>:<km>`), ou `null` s'il n'en vient pas ou est illisible. */
export function slugDeSourceNextrun(sourceId: unknown): string | null {
  if (!estSourceNextrun(sourceId)) return null;
  const s = String(sourceId);
  const fin = s.lastIndexOf(":");
  if (fin <= PREFIXE_NEXTRUN.length) return null;
  const slug = s.slice(PREFIXE_NEXTRUN.length, fin);
  return slugNextrunValide(slug) ? slug : null;
}

/**
 * Le lien de la mention « Source : NextRun », ou `null` : identifiant étranger, illisible (jamais une
 * adresse glissée dans la donnée), ou course retirée à leur demande.
 */
export function lienNextrun(sourceId: unknown, exclues: readonly string[] = NEXTRUN_EXCLUES): string | null {
  const slug = slugDeSourceNextrun(sourceId);
  if (!slug || estExclueNextrun(slug, exclues)) return null;
  return pageEvenementNextrun(slug);
}

/**
 * Leur hôte : « nextrun.fr » et TOUT sous-domaine (« www. »…), point final toléré ; jamais
 * « nextrun.fr.evil.com » ni « evilnextrun.fr ». La MÊME règle que les plateformes d'inscription
 * (`estPlateformeInscription`, lib/races/inscriptionSite), comme pour Chronométrage.com.
 */
export function estHoteNextrun(hostname: string): boolean {
  const h = hostname.toLowerCase().replace(/\.$/, "");
  return h === "nextrun.fr" || h.endsWith(".nextrun.fr");
}

/**
 * Le slug d'une adresse de LEUR site, quelle qu'en soit la forme (avec ou sans « www. », en http, barre
 * finale, requête, ancre, suite du chemin comme « …/editions/2026/results »). `undefined` = pas leur site ;
 * `null` = leur site, sans événement lisible.
 */
function lireLeurAdresse(url: unknown): string | null | undefined {
  if (typeof url !== "string") return undefined;
  let u: URL; try { u = new URL(url.trim()); } catch { return undefined; }
  if (u.protocol !== "https:" && u.protocol !== "http:") return undefined;
  if (u.username || u.password || u.port) return undefined;
  if (!estHoteNextrun(u.hostname)) return undefined;
  const m = /^\/events\/([^/]+)(?:\/.*)?$/i.exec(u.pathname);
  const slug = m ? m[1].toLowerCase() : null;
  return slug && slugNextrunValide(slug) ? slug : null;
}

export const estAdresseNextrun = (url: unknown): boolean => lireLeurAdresse(url) !== undefined;

/** L'adresse mène-t-elle à une course RETIRÉE à leur demande ? Alors elle n'est jamais un bouton. */
export function lienVersExclueNextrun(url: unknown, exclues: readonly string[] = NEXTRUN_EXCLUES): boolean {
  const slug = lireLeurAdresse(url);
  return !!slug && estExclueNextrun(slug, exclues);
}

/**
 * Le lien de la mention pour une adresse de leur site, ou `null` (autre site, ou course exclue) :
 * la page canonique de l'événement, ou leur page d'accueil si l'adresse ne nomme pas d'événement.
 */
export function lienNextrunDuLien(url: unknown, exclues: readonly string[] = NEXTRUN_EXCLUES): string | null {
  const slug = lireLeurAdresse(url);
  if (slug === undefined) return null;
  if (slug === null) return URL_SITE_NEXTRUN;
  return estExclueNextrun(slug, exclues) ? null : pageEvenementNextrun(slug);
}

/** À l'écriture : une adresse d'événement de leur site ramenée à sa forme canonique ; toute autre, inchangée. */
export function normaliserLienNextrun(url: string): string {
  const slug = lireLeurAdresse(url);
  return slug ? pageEvenementNextrun(slug) : url;
}

/** Une ligne `nextrun:<slug exclu>:…` : elle ne s'affiche plus NULLE PART (liste, fiche, carte, lettre). */
export function ligneNextrunExclue(r: { source_id?: unknown } | null | undefined,
  exclues: readonly string[] = NEXTRUN_EXCLUES): boolean {
  const slug = slugDeSourceNextrun(r?.source_id);
  return !!slug && estExclueNextrun(slug, exclues);
}

/**
 * LE FILTRE DES LECTURES PUBLIQUES de `races` pour NextRun (posé à côté de `sansCoursesExclues`, celui
 * de Chronométrage.com) : écarte les lignes des courses exclues, dès la demande, sans attendre la synchro.
 * Sans exclusion, la requête est inchangée. `source_id IS NULL` gardé explicitement (NOT LIKE sur NULL
 * rendrait NULL, et la ligne disparaîtrait). ⚠️ Catalogue public en cache (tag « catalogue ») : la route
 * de la synchro fait `revalidateTag("catalogue")` dès qu'elle retire une ligne.
 */
export function sansCoursesNextrunExclues<Q extends { or(filtres: string): Q }>(q: Q, exclues: readonly string[] = NEXTRUN_EXCLUES): Q {
  let r = q;
  for (const slug of exclues) {
    if (!slugNextrunValide(slug)) continue;
    r = r.or(`source_id.is.null,source_id.not.like."${PREFIXE_NEXTRUN}${slug}:*"`);
  }
  return r;
}
