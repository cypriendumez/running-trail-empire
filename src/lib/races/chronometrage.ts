/**
 * COURSES REPRISES DE CHRONOMÉTRAGE.COM (société DAG System), accord écrit du 14/12/2026.
 *
 * Accord (preuve hors dépôt, partenariats/accords/) : les courses de Chronométrage.com peuvent
 * apparaître dans le calendrier de Pacevo « avec la mention « Source : Chronométrage.com » et le
 * bouton qui renvoie le coureur vers notre page d'inscription ». Notre demande promettait :
 *   - NOM, DATE, VILLE, DISTANCES seulement ;
 *   - ni prix, ni textes, ni photos (leurs pages en portent : rien de cela ne sort d'ici) ;
 *   - aucun dossard vendu : le bouton « S'inscrire » mène à LEUR page de l'événement ;
 *   - une course corrigée ou retirée sur simple e-mail (`CHRONOMETRAGE_EXCLUES`, dans `chronometrageLien.ts` :
 *     dès l'ajout, la course disparaît de l'affichage par `sansCoursesExclues` / `ligneChronometrageExclue`,
 *     puis la synchro suivante retire ses lignes).
 *
 * Module PUR : du HTML de leurs pages aux lignes de la table `races`. La lecture (PacevoBot,
 * robots.txt) et l'écriture vivent dans `chronometrageSynchro.ts`.
 *
 * LA SOURCE (relevée le 14/12/2026) : le site est une application Next.js qui sert, dans la page
 * elle-même, le JSON `__NEXT_DATA__` de ses événements :
 *   - https://www.chronometrage.com/events → `props.pageProps.initialEvents.pages[0].result`
 *     (les 20 événements les plus proches ; la suite se charge dans le navigateur par une API
 *     à identifiants d'application, que nous N'UTILISONS PAS : elle ne nous a pas été donnée) ;
 *   - https://www.chronometrage.com/events/<slug> → `props.pageProps.initialPoi`, dont les
 *     épreuves (`jetcodes[].title`, ex. « 12KM ») donnent les distances.
 * Pas de robots.txt (404, relu le 14/12/2026), pas de plan du site, pas de flux public.
 *
 * Identifiant en base : `chronometrage:<slug>:<km>` (ex. `chronometrage:traildavenas2027:12`).
 */
import { departementDuCodePostal } from "./departements";
import { typeDe } from "./majFinishers";
import { lienInscription, type LiensDetail } from "./liensCourse";

export {
  PREFIXE_CHRONOMETRAGE, SOURCE_CHRONOMETRAGE, URL_LISTE_CHRONOMETRAGE, CHRONOMETRAGE_EXCLUES, slugValide, estExclue,
  pageEvenement, estSourceChronometrage, slugDeSource, lienChronometrage, lienChronometrageDuLien,
} from "./chronometrageLien";
import { PREFIXE_CHRONOMETRAGE, SOURCE_CHRONOMETRAGE, CHRONOMETRAGE_EXCLUES, slugValide, pageEvenement,
  lienChronometrage, lienChronometrageDuLien } from "./chronometrageLien";

/**
 * La mention « Source : Chronométrage.com » d'une course, ou `null`. Elle est due :
 *   - quand la course vient d'eux (`source_id`) ;
 *   - ET dès que le bouton d'inscription AFFICHÉ (`lienInscription`, qui fait passer
 *     `inscription_url` en premier) mène chez eux : une course d'une autre source que la synchro
 *     a enrichie de leur lien d'inscription (relecture du 14/12/2026 : sans cela, le bouton menait
 *     chez eux et la mention promise n'apparaissait nulle part).
 * Fiche publique et lettre hebdomadaire passent ici ; l'appli (liste et fenêtre de la carte) calcule la
 * même règle dans `components/races/LiensCourse`, avec le module léger `chronometrageLien`.
 */
export function mentionChronometrage(c: (LiensDetail & { source_id?: unknown }) | null | undefined,
  exclues: readonly string[] = CHRONOMETRAGE_EXCLUES): string | null {
  if (!c) return null;
  return lienChronometrage(c.source_id, exclues) ?? lienChronometrageDuLien(lienInscription(c)?.url, exclues);
}

// ─── Lecture des pages ────────────────────────────────────────────────────────────

/** Le JSON `__NEXT_DATA__` d'une page, ou `null` (absent ou illisible : forme changée). */
export function donneesDePage(html: string): Record<string, unknown> | null {
  const m = /<script id="__NEXT_DATA__" type="application\/json"[^>]*>([\s\S]*?)<\/script>/.exec(html);
  if (!m) return null;
  try {
    const d = JSON.parse(m[1]) as unknown;
    return d && typeof d === "object" ? (d as Record<string, unknown>) : null;
  } catch { return null; }
}

const obj = (x: unknown): Record<string, unknown> | null => (x && typeof x === "object" && !Array.isArray(x) ? (x as Record<string, unknown>) : null);
const txt = (x: unknown): string | null => (typeof x === "string" && x.trim() ? x.replace(/\s+/g, " ").trim() : null);

/** Un événement de leur liste, réduit aux seuls champs utiles (rien d'autre n'est gardé). */
export type EvenementListe = { slug: string; nom: string | null; debut: string | null; actif: boolean };

/** Les événements de la page /events, ou `null` si la page n'a plus la forme attendue. */
export function evenementsDeListe(html: string): EvenementListe[] | null {
  const pages = obj(obj(obj(donneesDePage(html)?.props)?.pageProps)?.initialEvents)?.pages;
  if (!Array.isArray(pages)) return null;
  const out: EvenementListe[] = [];
  for (const p of pages) {
    const res = obj(p)?.result;
    if (!Array.isArray(res)) return null;
    for (const e of res) {
      const o = obj(e);
      if (!o || !slugValide(o.slug)) continue;
      out.push({ slug: o.slug, nom: txt(o.name), debut: txt(o.start_date), actif: o.is_active !== false });
    }
  }
  return out;
}

/** Une épreuve de la fiche : son titre et la date de son départ. Leurs PRIX ne sont jamais lus. */
export type Epreuve = { titre: string; debut: string | null };

/** Un événement de la fiche /events/<slug>, réduit aux faits promis (nom, date, ville, distances). */
export type EvenementFiche = {
  slug: string; nom: string; debut: string; fuseau: string; ville: string | null; codePostal: string | null;
  pays: string | null; categorie: string | null; actif: boolean; epreuves: Epreuve[];
};

/** La fiche d'un événement, ou `null` si la page n'a plus la forme attendue. */
export function evenementDeFiche(html: string): EvenementFiche | null {
  const p = obj(obj(obj(donneesDePage(html)?.props)?.pageProps)?.initialPoi);
  if (!p || !slugValide(p.slug)) return null;
  const nom = txt(p.name), debut = txt(p.start_date);
  if (!nom || !debut) return null;
  const epreuves: Epreuve[] = [];
  for (const j of Array.isArray(p.jetcodes) ? p.jetcodes : []) {
    const o = obj(j);
    const titre = txt(o?.title);
    if (o && titre && (o.type == null || o.type === "eventsubscription")) epreuves.push({ titre, debut: txt(o.event_start_date) });
  }
  return {
    slug: p.slug, nom, debut, fuseau: txt(p.timezone) ?? "Europe/Paris",
    ville: txt(p.city), codePostal: txt(p.postal_code), pays: txt(p.country),
    categorie: txt(obj(p.tourism_category)?.type), actif: p.is_active !== false, epreuves,
  };
}

// ─── Des faits aux lignes `races` ─────────────────────────────────────────────────

/** Ce qui n'est pas une course à pied à préparer : enfants, marche, vélo, relais, canicross… */
export const PAS_UNE_COURSE = /enfant|\bkids?\b|jeune|poussin|benjamin|minime|[ée]veil|\bbaby|\bmini\b|marche|rando|nordique|v[ée]lo|\bvtt\b|cyclo|\bbike|relais|\brelai\b|\bduo\b|[ée]quipe|canicross|natation|\bswim|triathlon|duathlon|b[ée]n[ée]vole|\brepas\b|t-?shirt|\boption|\bdon\b|navette|parking|\blocation|\bpuce/i;

/** La distance d'un titre d'épreuve (« 12KM », « Trail 30 km », « 21,1 km »), ou `null`. */
export function kmDuTitre(titre: string): number | null {
  if (PAS_UNE_COURSE.test(titre)) return null;
  // Boucles et répétitions (« 2 boucles de 5 km », « 3 x 6 km », « Boucle 5 km ») : le premier
  // « N km » n'est PAS la distance de la course. On ne multiplie pas (le nombre de tours d'une
  // backyard n'est pas fixe) : jamais de distance fausse, l'épreuve est écartée (relecture du 14/12).
  // Tours aussi (« 10 km - 2 tours », « 3 tours de 5 km ») et la répétition écrite à l'envers
  // (« 5 km x 3 ») ; « Tour du lac 15 km », sans nombre de tours, reste une course (relecture du 14/12).
  if (/\bboucles?\b|\d\s*[x×]\s*\d|\d\s*(?:km|k)\s*[x×]\s*\d|\d\s*tours?\b|\btours?\s+de\s+\d/i.test(titre)) return null;
  const m = /(\d+(?:[.,]\d+)?)\s*(?:km|k)\b/i.exec(titre);
  if (!m) {
    // Le demi AVANT le marathon : « Demi-marathon », « 1/2 Marathon », « ½ marathon » contiennent
    // « marathon » et rendaient 42,2 km (relecture du 14/12/2026).
    if (/semi[- ]?marathon|demi[- ]?marathon|1\s*\/\s*2\s*marathon|½\s*marathon/i.test(titre)) return 21.1;
    if (/marathon/i.test(titre)) return 42.2;
    return null;
  }
  const km = Number(m[1].replace(",", "."));
  // Sous 4 km : courses d'enfants (même seuil que le catalogue, lib/races/majFinishers `kmDe`).
  return Number.isFinite(km) && km >= 4 && km <= 400 ? Math.round(km * 10) / 10 : null;
}

/** Le jour local (AAAA-MM-JJ) d'un instant ISO dans le fuseau de la course, ou `null`. */
export function jourLocal(iso: string | null, fuseau: string): string | null {
  if (!iso) return null;
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return null;
  try { return new Intl.DateTimeFormat("en-CA", { timeZone: fuseau }).format(new Date(t)); }
  catch { return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris" }).format(new Date(t)); }
}

// ISO alpha-3 ET alpha-2 (« RE », « GP »…) : les deux formes se lisent chez eux selon les fiches.
const PAYS_FRANCE = new Set(["FR", "FRA", "REU", "GLP", "MTQ", "GUF", "MYT", "RE", "GP", "MQ", "GF", "YT"]);

/** Ville écrite en capitales chez eux (« LE BESSAT ») : remise en casse ordinaire. */
export function villePropre(v: string): string {
  if (v !== v.toUpperCase()) return v;
  return v.toLowerCase().replace(/(^|[\s'’-])(\p{L})/gu, (_, a: string, b: string) => a + b.toUpperCase());
}

export type ResultatFiche = { lignes: Record<string, unknown>[]; incomplete: string | null; ecartees: string[] };

/**
 * Les lignes `races` d'un événement (une par distance), SANS coordonnées (ajoutées à l'insertion,
 * d'après la commune, comme pour Sas Depart). Seuls nom, date, ville et distance viennent d'eux ;
 * le type se déduit de leur catégorie et de la distance. Jamais : description, photo, prix, contact,
 * heure, position (la promesse ne les couvrait pas).
 */
export function lignesChronometrage(ev: EvenementFiche, maintenant: string): ResultatFiche {
  const vide = (incomplete: string): ResultatFiche => ({ lignes: [], incomplete, ecartees: [] });
  if (!ev.actif) return vide("événement inactif");
  if (ev.pays && !PAYS_FRANCE.has(ev.pays.toUpperCase())) return vide(`hors de France (${ev.pays})`);
  const dep = departementDuCodePostal(ev.codePostal);
  if (!dep) return vide("sans code postal français");
  if (!ev.ville) return vide("sans ville");
  const ecartees: string[] = [];
  const vues = new Set<number>();
  const lignes: Record<string, unknown>[] = [];
  for (const e of ev.epreuves) {
    const km = kmDuTitre(e.titre);
    if (km == null) { ecartees.push(e.titre); continue; }
    if (vues.has(km)) continue;          // même distance vendue deux fois (licencié / non licencié)
    vues.add(km);
    const date = jourLocal(e.debut ?? ev.debut, ev.fuseau);
    if (!date) { ecartees.push(e.titre); continue; }
    const lien = pageEvenement(ev.slug);
    lignes.push({
      name: ev.nom, type: typeDe(/trail/i.test(ev.categorie ?? "") || /trail/i.test(`${ev.nom} ${e.titre}`) ? "trail" : null, km),
      city: villePropre(ev.ville), department: dep.nom, region: dep.region, date, date_confirmee: true, distance_km: km,
      registration_url: lien, inscription_url: lien,
      source_id: `${PREFIXE_CHRONOMETRAGE}${ev.slug}:${km}`, source_createur: SOURCE_CHRONOMETRAGE,
      source_maj_at: maintenant, source_date_maj: maintenant.slice(0, 10),
    });
  }
  if (!lignes.length) return { lignes, incomplete: ev.epreuves.length ? "aucune distance lisible dans les épreuves" : "aucune épreuve", ecartees };
  return { lignes, incomplete: null, ecartees };
}
