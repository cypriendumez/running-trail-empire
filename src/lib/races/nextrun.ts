/**
 * COURSES REPRISES DE NEXTRUN (chronométreur breton, https://nextrun.fr), accord écrit du 17/12/2026.
 *
 * Accord (preuve hors dépôt) : courriel de Maxime Poligné, gérant de NextRun, du 17/12/2026 (« Pas de
 * souci pour nous ! »), en réponse à notre demande du 14/12/2026 (« Vos courses dans Pacevo, avec un
 * lien vers vos pages d'inscription »). Notre demande promettait :
 *   - NOM, DATE, VILLE, DISTANCES seulement ;
 *   - la mention « Source : NextRun » avec un lien vers leur site ; le bouton « S'inscrire » mène à LEUR
 *     page de l'événement (https://nextrun.fr/events/<slug>) : Pacevo ne vend aucun dossard ;
 *   - ni texte, ni photographie, ni tarif (leurs pages portent des prix dans `offers` et des images :
 *     rien de cela ne sort d'ici) ;
 *   - une course retirée sur simple courriel (`NEXTRUN_EXCLUES`, dans `nextrunLien.ts` : dès l'ajout, la
 *     course disparaît de l'affichage, puis la synchro suivante retire ses lignes).
 *
 * Module PUR : du XML et du HTML de leurs pages aux lignes de la table `races`. La lecture (PacevoBot,
 * robots.txt) et l'écriture vivent dans `nextrunSynchro.ts`.
 *
 * LA SOURCE (relevée le 18/12/2026) :
 *   - robots.txt : `User-agent: *` / `Disallow:` (tout permis), `Sitemap: https://nextrun.fr/sitemap.xml` ;
 *   - le plan du site liste ~143 événements `/events/<slug>`, chacun avec son `lastmod` (et leurs pages
 *     d'éditions et de résultats, que nous ne lisons pas) ;
 *   - chaque page `/events/<slug>` porte un `<script type="application/ld+json">` (schema.org) dont le
 *     `@graph` contient un `SportsEvent` : `name`, `startDate`, `eventStatus`, `location.address`, et un
 *     `subEvent` par épreuve (`name`, `startDate`, `eventStatus`, `location`, `description`).
 * La page embarque aussi la réponse de leur API (`/api/events/...`, avec l'adresse électronique de
 * l'organisateur) : nous NE la lisons PAS, elle ne nous a pas été donnée. Seul le JSON-LD est lu.
 *
 * LA DISTANCE (règle retenue le 18/12/2026, sur les 143 pages) : la `description` de chaque épreuve est
 * une phrase générée par leur site à partir de la discipline et de la distance mesurée de l'épreuve :
 * « Trail de 22,7 km à Beignon le 30 mai 2027. », « 10 km à Guichen le 07 février 2027. ». La distance
 * n'est retenue QUE si la phrase a exactement cette forme ET que la discipline est une course à pied
 * (`DISCIPLINES_COURSE`) ; la phrase elle-même n'est jamais gardée. Sinon l'épreuve est écartée (jamais
 * de distance devinée) : « Course festive à Porspoder… » (aucune distance), « Course en boucle de 3 km »
 * (la boucle d'une course de 6 h, pas sa distance), « Randonnée », « VTT », « Swim & Run », « Raid »,
 * « Triathlon M »… Le titre de l'épreuve écarte enfants, marche, relais, duo, équipe (`PAS_UNE_COURSE`,
 * celui de Chronométrage.com), les répétitions (« 2 x 5 Kms ») et les cumuls (« 42K + 34K + 27K ») ; un
 * titre qui annonce une AUTRE distance que la phrase (écart de plus de 15 % et de 1 km) est écarté aussi.
 *
 * Identifiant en base : `nextrun:<slug>:<km>` (ex. `nextrun:10-km-de-guichen:10`).
 */
import { departementDuCodePostal } from "./departements";
import { typeDe } from "./majFinishers";
import { lienInscription, type LiensDetail } from "./liensCourse";
import { PAS_UNE_COURSE, jourLocal, villePropre } from "./chronometrage";

export {
  PREFIXE_NEXTRUN, SOURCE_NEXTRUN, URL_PLAN_NEXTRUN, URL_SITE_NEXTRUN, NEXTRUN_EXCLUES, slugNextrunValide, estExclueNextrun,
  pageEvenementNextrun, estSourceNextrun, slugDeSourceNextrun, lienNextrun, lienNextrunDuLien,
} from "./nextrunLien";
import { PREFIXE_NEXTRUN, SOURCE_NEXTRUN, NEXTRUN_EXCLUES, slugNextrunValide, pageEvenementNextrun,
  lienNextrun, lienNextrunDuLien } from "./nextrunLien";

/**
 * La mention « Source : NextRun » d'une course, ou `null`. Elle est due quand la course vient d'eux
 * (`source_id`), ET dès que le bouton d'inscription AFFICHÉ (`lienInscription`) mène chez eux (course
 * d'une autre source enrichie de leur lien). Même règle que `mentionChronometrage`. Fiche publique et
 * lettre passent ici ; l'appli (liste et carte) calcule la même règle dans `components/races/LiensCourse`.
 */
export function mentionNextrun(c: (LiensDetail & { source_id?: unknown }) | null | undefined,
  exclues: readonly string[] = NEXTRUN_EXCLUES): string | null {
  if (!c) return null;
  return lienNextrun(c.source_id, exclues) ?? lienNextrunDuLien(lienInscription(c)?.url, exclues);
}

// ─── Le plan du site ──────────────────────────────────────────────────────────────

/** Un événement du plan : son slug et sa date de modification (AAAA-MM-JJ), rien d'autre. */
export type EvenementPlan = { slug: string; modifie: string | null };

/**
 * Les événements du plan du site (`/events/<slug>` exactement : ni éditions, ni résultats), ou `null`
 * si le document n'est pas un plan de site (forme changée). Hôte accepté : nextrun.fr et www.nextrun.fr.
 */
export function evenementsDuPlan(xml: string): EvenementPlan[] | null {
  if (typeof xml !== "string" || !/<urlset[\s>]/.test(xml)) return null;
  const vus = new Map<string, EvenementPlan>();
  for (const m of xml.matchAll(/<url>([\s\S]*?)<\/url>/g)) {
    const loc = /<loc>\s*([^<\s]+)\s*<\/loc>/.exec(m[1])?.[1];
    const ev = loc ? /^https:\/\/(?:www\.)?nextrun\.fr\/events\/([^/?#]+)\/?$/.exec(loc) : null;
    if (!ev || !slugNextrunValide(ev[1])) continue;
    const lm = /<lastmod>\s*(\d{4}-\d{2}-\d{2})/.exec(m[1])?.[1] ?? null;
    if (!vus.has(ev[1])) vus.set(ev[1], { slug: ev[1], modifie: lm });
  }
  return [...vus.values()];
}

// ─── La page d'un événement ───────────────────────────────────────────────────────

const obj = (x: unknown): Record<string, unknown> | null => (x && typeof x === "object" && !Array.isArray(x) ? (x as Record<string, unknown>) : null);
const txt = (x: unknown): string | null => (typeof x === "string" && x.trim() ? x.replace(/\s+/g, " ").trim() : null);
const liste = (x: unknown): unknown[] => (Array.isArray(x) ? x : x == null ? [] : [x]);
const estType = (o: Record<string, unknown> | null, t: string) => !!o && liste(o["@type"]).includes(t);

/**
 * Disciplines de course à pied, telles que leur site les écrit en tête de la phrase de chaque épreuve
 * (relevé du 18/12/2026 sur les 143 pages ; `""` = phrase sans discipline, « 10 km à Guichen… », celle des
 * épreuves sur route de distance officielle). Toute autre discipline est écartée : Randonnée, Marche
 * nordique, Course en boucle, Course festive, Raid, VTT, Cyclisme sur route, Gravel, Swim & Run,
 * Aquathlon, Triathlon, Vente…
 */
export const DISCIPLINES_COURSE: ReadonlySet<string> = new Set(["", "trail", "ultra-trail", "trail urbain", "course nature",
  "course sur route", "semi-marathon", "marathon"]);
const TRAIL = new Set(["trail", "ultra-trail", "trail urbain", "course nature"]);

/** Des épreuves d'un événement multisport : l'événement entier est écarté (dans le doute, rien). */
const MULTISPORT = /triathlon|aquathlon|duathlon|swim\s*(?:&|and|et|-)?\s*run|run\s*(?:&|and|et|-)\s*bike|bike\s*(?:&|and|et|-)\s*run|\bvtt\b|cyclo|gravel/i;

/**
 * La distance et la discipline d'une épreuve, lues dans la phrase de leur site, ou `null` si la phrase
 * n'a pas EXACTEMENT la forme attendue (« [Discipline de ]N[,N] km à <ville> le <jour> <mois> <année>. »).
 * La phrase n'est pas gardée : seules ces deux valeurs en sortent.
 */
export function distanceDeLaPhrase(phrase: unknown): { km: number; discipline: string } | null {
  if (typeof phrase !== "string") return null;
  const m = /^(?:(\S.*?) de )?(\d{1,3}(?:,\d{1,3})?) km à \S.* le \d{1,2} \p{L}+ \d{4}\.$/u.exec(phrase.trim());
  if (!m) return null;
  const km = Number(m[2].replace(",", "."));
  if (!Number.isFinite(km)) return null;
  return { km, discipline: (m[1] ?? "").toLowerCase() };
}

/** Une épreuve de la page : nom, départ, statut, lieu, et ce que dit la phrase. Ni prix, ni image, ni texte. */
export type Epreuve = {
  nom: string; debut: string | null; annulee: boolean; ville: string | null; codePostal: string | null; pays: string | null;
  km: number | null; discipline: string | null;
};

/** Un événement de la page `/events/<slug>`, réduit aux faits promis (nom, date, ville, distances). */
export type EvenementFiche = {
  slug: string; nom: string; debut: string; statut: string; ville: string | null; codePostal: string | null; pays: string | null;
  epreuves: Epreuve[];
};

const lieu = (x: unknown) => {
  const a = obj(obj(x)?.address);
  return { ville: txt(a?.addressLocality), codePostal: txt(a?.postalCode), pays: txt(a?.addressCountry) };
};
const statutDe = (x: unknown) => (txt(x) ?? "").replace(/^https?:\/\/schema\.org\//, "");

/**
 * L'événement de la page, ou `null` si la page n'a plus la forme attendue (pas de JSON-LD lisible, pas de
 * `SportsEvent` à l'adresse de CET événement, ni nom ni date).
 */
export function evenementDeFiche(html: string, slug: string): EvenementFiche | null {
  if (typeof html !== "string" || !slugNextrunValide(slug)) return null;
  const adresse = pageEvenementNextrun(slug);
  for (const m of html.matchAll(/<script type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g)) {
    let d: unknown;
    try { d = JSON.parse(m[1]); } catch { continue; }
    const noeuds = [d, ...liste(obj(d)?.["@graph"])].map(obj);
    const ev = noeuds.find((n) => estType(n, "SportsEvent") && String(n?.url ?? "").replace(/\/$/, "") === adresse);
    if (!ev) continue;
    const nom = txt(ev.name), debut = txt(ev.startDate);
    if (!nom || !debut) return null;
    const epreuves: Epreuve[] = [];
    for (const s of liste(ev.subEvent)) {
      const o = obj(s);
      const n = txt(o?.name);
      if (!o || !n) continue;
      const d = distanceDeLaPhrase(o.description);
      epreuves.push({ nom: n, debut: txt(o.startDate), annulee: statutDe(o.eventStatus) === "EventCancelled",
        ...lieu(o.location), km: d?.km ?? null, discipline: d?.discipline ?? null });
    }
    return { slug, nom, debut, statut: statutDe(ev.eventStatus), ...lieu(ev.location), epreuves };
  }
  return null;
}

// ─── Des faits aux lignes `races` ─────────────────────────────────────────────────

// ISO alpha-2 et alpha-3, France et outre-mer (même liste que Chronométrage.com).
const PAYS_FRANCE = new Set(["FR", "FRA", "REU", "GLP", "MTQ", "GUF", "MYT", "RE", "GP", "MQ", "GF", "YT"]);

/** Le jour de départ d'une épreuve : une date seule telle quelle, un instant ramené au jour de Paris. */
function jourDe(debut: string | null): string | null {
  if (!debut) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(debut)) return debut;
  return jourLocal(debut, "Europe/Paris");
}

/**
 * La distance d'une épreuve, ou la RAISON pour laquelle elle est écartée. Règle complète en tête de fichier.
 */
export function kmDeLEpreuve(e: Pick<Epreuve, "nom" | "km" | "discipline">): number | string {
  if (PAS_UNE_COURSE.test(e.nom)) return "pas une course à préparer (enfants, marche, relais, équipe…)";
  // Répétitions (« 2 x 5 Kms ») et cumuls de plusieurs épreuves (« 42K + 34K + 27K ») : jamais la distance d'une course.
  if (/\d\s*[x×]\s*\d|\d\s*(?:km?s?|k)\s*[x×]\s*\d|\d\s*(?:km?s?|k)?\s*\+\s*\d/i.test(e.nom)) return "répétition ou cumul d'épreuves";
  if (e.km == null || e.discipline == null) return "aucune distance lisible";
  if (!DISCIPLINES_COURSE.has(e.discipline)) return `discipline écartée (${e.discipline})`;
  // Le titre annonce une autre distance que leur fiche (« 10 km » pour 5 km) : laquelle croire ? Aucune.
  const annonce = /(\d+(?:[.,]\d+)?)\s*(?:kms?|k)\b/i.exec(e.nom);
  if (annonce) {
    const t = Number(annonce[1].replace(",", "."));
    if (Number.isFinite(t) && Math.abs(t - e.km) > Math.max(1, 0.15 * e.km)) return "le titre annonce une autre distance";
  }
  // Sous 4 km : courses d'enfants (même seuil que le catalogue et Chronométrage.com).
  if (e.km < 4 || e.km > 400) return "distance hors des courses préparées (moins de 4 km ou plus de 400 km)";
  return Math.round(e.km * 10) / 10;
}

/** `codesPostaux[i]` : le code postal de `lignes[i]` (pour trouver la commune à l'insertion ; jamais écrit en base). */
export type ResultatFiche = { lignes: Record<string, unknown>[]; codesPostaux: string[]; incomplete: string | null; ecartees: string[] };

/**
 * Les lignes `races` d'un événement (une par distance), SANS coordonnées (ajoutées à l'insertion, d'après
 * la commune). Seuls nom, date, ville et distance viennent d'eux ; le type se déduit de la discipline et
 * de la distance. Jamais : description, photo, prix, contact, heure, position (la promesse ne les couvrait pas).
 */
export function lignesNextrun(ev: EvenementFiche, maintenant: string): ResultatFiche {
  const vide = (incomplete: string): ResultatFiche => ({ lignes: [], codesPostaux: [], incomplete, ecartees: [] });
  if (ev.statut === "EventCancelled") return vide("événement annulé");
  if (ev.statut === "EventPostponed") return vide("événement reporté (date inconnue)");
  if (MULTISPORT.test(ev.nom)) return vide("événement multisport");
  const ecartees: string[] = [];
  const vues = new Set<number>();
  const lignes: Record<string, unknown>[] = [];
  const codesPostaux: string[] = [];
  for (const e of ev.epreuves) {
    if (e.annulee) { ecartees.push(`${e.nom} (annulée)`); continue; }
    const km = kmDeLEpreuve(e);
    if (typeof km === "string") { ecartees.push(`${e.nom} (${km})`); continue; }
    // Le lieu de l'épreuve (sa ville de départ, son code postal), sinon celui de l'événement.
    const l = e.ville && e.codePostal ? e : ev;
    const pays = l.pays ?? ev.pays;
    if (pays && !PAYS_FRANCE.has(pays.toUpperCase())) { ecartees.push(`${e.nom} (hors de France : ${pays})`); continue; }
    const dep = departementDuCodePostal(l.codePostal);
    if (!dep || !l.ville) { ecartees.push(`${e.nom} (sans ville ni code postal français)`); continue; }
    const date = jourDe(e.debut ?? ev.debut);
    if (!date) { ecartees.push(`${e.nom} (sans date lisible)`); continue; }
    if (vues.has(km)) continue;          // même distance deux fois (solo / challenge entreprise)
    vues.add(km);
    const lien = pageEvenementNextrun(ev.slug);
    lignes.push({
      name: ev.nom, type: typeDe(TRAIL.has(e.discipline ?? "") || /trail/i.test(`${ev.nom} ${e.nom}`) ? "trail" : null, km),
      city: villePropre(l.ville), department: dep.nom, region: dep.region, date, date_confirmee: true, distance_km: km,
      registration_url: lien, inscription_url: lien,
      source_id: `${PREFIXE_NEXTRUN}${ev.slug}:${km}`, source_createur: SOURCE_NEXTRUN,
      source_maj_at: maintenant, source_date_maj: maintenant.slice(0, 10),
    });
    codesPostaux.push(String(l.codePostal));
  }
  if (!lignes.length) return { lignes, codesPostaux, incomplete: ev.epreuves.length ? "aucune épreuve de course à pied à distance lisible" : "aucune épreuve", ecartees };
  return { lignes, codesPostaux, incomplete: null, ecartees };
}
