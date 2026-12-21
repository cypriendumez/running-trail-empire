/**
 * AJOUTER DES PARCOURS AU CATALOGUE, DEPUIS DES SOURCES OUVERTES ET VÉRIFIÉES.
 *
 *   npx tsx scripts/parcours-importer.ts --region 28 [--metropole] [--ign] [--ecrire] [--cache <dossier>]
 *   npx tsx scripts/parcours-importer.ts --ouverts <dossier> [--sources dordogne,ain,…] --traces-catalogue <f.jsonl> --cache <dossier>
 *
 * Cyprien, 27/11/2026 : « trouve en ligne, via de vraies sources fiables, plein de parcours —
 * surtout course à pied, trail, randonnée et vélo ; à Rouen il n'y a quasiment rien ». Les
 * sources retenues (licences relues à la source le 27/11/2026) :
 *  · OpenStreetMap (ODbL) : les relations sportives que la collecte de juin avait manquées —
 *    57 autour de Rouen, 140 en Seine-Maritime ;
 *  · Métropole Rouen Normandie, « Parcours de randonnée » (Licence Ouverte v2.0, 09/2022) ;
 *  · IGN BD TOPO, classe `itineraire_autre` (Licence Ouverte 2.0, édition du 12/11/2026).
 * ÉCARTÉES (conditions qui interdisent la réutilisation) : Visorando, AllTrails, Strava,
 * Komoot, Wikiloc, OpenRunner, FFRandonnée (GR®, PR). Un itinéraire dont le nom commence par
 * « GR » n'est pas repris des sources non OSM.
 *
 * Chaque parcours est MESURÉ comme ceux de la certification de juin (verifier.js) :
 *  · distance sur le tracé ; un tracé troué (> 25 % de morceaux écartés) est refusé ;
 *  · dénivelé et altitudes : IGN RGE ALTI (service d'altimétrie de la Géoplateforme) ;
 *  · communes, département, région : API Géo de l'État (geo.api.gouv.fr) ;
 *  · sport d'après le type réel (règle de `sportDepuisOsm`), durée, calories, difficulté.
 * Rien n'est inventé : une mesure qui manque fait écarter le parcours, elle n'est pas devinée.
 * Les doublons (même parcours dans deux sources) sont écartés par le TRACÉ.
 */
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync, existsSync, mkdirSync, appendFileSync } from "node:fs";
import path from "node:path";
import { geometrieParcours, chainSegmentsMesure } from "../src/lib/parcours/geometrie";
import { estCleabs } from "../src/lib/parcours/geometrieIgn";
import { reparerNom, marqueFfrandonnee } from "../src/lib/parcours/noms";
import { UA_PACEVOBOT } from "../src/lib/races/robot";
import { echantillonner, deniveleMesure, lireAltitudesIgn, lisser, POINTS_MAX, PAS_CIBLE_M } from "../src/lib/trail/altitude";
import { SPEED, CLIMB, reliefQuiCoute, dureeEstimeeMin, difficulteEffort, type SportEffort } from "../src/lib/trail/effort";
// Durée et difficulté : la règle unique de la Carte et du catalogue (src/lib/trail/effort).
export { SPEED, CLIMB, reliefQuiCoute };
import { sportDepuisOsm, raisonDeRetrait, typeSportif } from "./parcours-auditer";
import { arreterSiDepasse, seuil } from "./garde-fous";
import { SOURCES_OUVERTES, citeFfrandonnee, typePr, type Indice, type SourceOuverte } from "./parcours-sources-ouvertes";
import { traceStockee } from "../src/lib/parcours/tracesStockees";
import { estFicheHL } from "../src/lib/parcours/hauteLoire";

export type LL = [number, number];   // [longitude, latitude]
export type Candidat = {
  cle: string;                // identifiant stable de la source
  source: "osm" | "metropole" | "ign" | "ouvert";
  nom: string;
  /** Source ouverte (parcours-sources-ouvertes.ts) : son attribution, sa licence, son indice de sport. */
  attribution?: string; licence?: string; indice?: Indice;
  /** La longueur que la source annonce (km), quand elle la donne : le tracé mesuré doit s'en approcher. */
  longueurSourceKm?: number | null;
  /** La source exige que sa distance soit affichée telle quelle (`SourceOuverte.distanceAnnoncee`). */
  distanceAnnoncee?: boolean;
  /** Haute-Loire (accord du 07/12/2026) : propriétaire cité, version de l'API, empreinte du chemin ; nom gardé tel quel. */
  hauteLoire?: { proprietaire: string; majSource: string; empreinte: string };
  osm?: { id: number; route: string };
  nature?: string;            // IGN : « Itinéraire cyclable », « Itinéraire de randonnée pédestre »…
  segments?: LL[][];          // géométrie fournie par la source (Métropole, IGN)
};

// PacevoBot, comme tout appel sortant de Pacevo (tests/legalite) : un nom qui dit qui nous sommes.
const UA = UA_PACEVOBOT;
const dormir = (ms: number) => new Promise((r) => setTimeout(r, ms));

// ── Mesures ────────────────────────────────────────────────────────────────────────
export function distanceKm(a: LL, b: LL): number {
  const R = 6371, rad = Math.PI / 180;
  const dLa = (b[1] - a[1]) * rad, dLo = (b[0] - a[0]) * rad;
  const s = Math.sin(dLa / 2) ** 2 + Math.cos(a[1] * rad) * Math.cos(b[1] * rad) * Math.sin(dLo / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(s));
}
export const longueurKm = (c: LL[]) => c.reduce((t, p, i) => (i ? t + distanceKm(c[i - 1], p) : 0), 0);

/** Le dénivelé, comme la certification : seuil de 4 m pour ne pas additionner le bruit. */
/**
 * Le dénivelé, ou `null` si l'altitude manque sur plus d'un point sur dix (bord de la couverture
 * RGE ALTI, mer, frontière) : calculé sur ce qui reste, il serait sous-estimé et affiché comme
 * mesuré (relecture du 28/11/2026). « Quand la donnée manque, on le dit. »
 */
export function denivele(elev: (number | null)[], T = 4) {
  const e = elev.filter((z): z is number => z != null);
  if (e.length < 2 || e.length < 0.9 * elev.length) return null;
  let gain = 0, perte = 0, ref = e[0];
  for (const z of e) { const d = z - ref; if (d >= T) { gain += d; ref = z; } else if (d <= -T) { perte += -d; ref = z; } }
  return { dp: Math.round(gain), dm: Math.round(perte), min: Math.round(Math.min(...e)), max: Math.round(Math.max(...e)) };
}

/** La plus forte pente (en %), entre deux points distants d'au moins 40 m (en deçà, le bruit de l'altitude domine). */
export function penteMax(points: LL[], z: (number | null)[]): number {
  let m = 0;
  for (let i = 1; i < points.length; i++) {
    const d = distanceKm(points[i - 1], points[i]) * 1000;
    if (d >= 40 && z[i] != null && z[i - 1] != null) m = Math.max(m, Math.abs((z[i]! - z[i - 1]!) / d) * 100);
  }
  return Math.round(m);
}

/** Des points espacés d'au moins `pasM` mètres, au plus `max` : de quoi afficher et mesurer. */
export function alleger(c: LL[], pasM = 25, max = 300): LL[] {
  if (c.length <= 2) return c;
  const garde: LL[] = [c[0]];
  for (let i = 1; i < c.length - 1; i++) if (distanceKm(garde[garde.length - 1], c[i]) * 1000 >= pasM) garde.push(c[i]);
  garde.push(c[c.length - 1]);
  if (garde.length <= max) return garde;
  const out: LL[] = [];
  for (let i = 0; i < max; i++) out.push(garde[Math.round((i * (garde.length - 1)) / (max - 1))]);
  return out;
}

/** Distance (m) du point `p` au segment [a, b], en plan local (assez juste à quelques kilomètres). */
function auSegmentM(p: LL, a: LL, b: LL): number {
  const k = Math.cos((p[1] * Math.PI) / 180) * 111_320, m = 110_540;
  const ax = (a[0] - p[0]) * k, ay = (a[1] - p[1]) * m, bx = (b[0] - p[0]) * k, by = (b[1] - p[1]) * m;
  const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy;
  const t = l2 > 0 ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / l2)) : 0;
  return Math.hypot(ax + t * dx, ay + t * dy);
}

/**
 * Part des points de `a` situés à moins de `toleranceM` du tracé `b` : un même parcours ≈ 1.
 * ⚠️ Distance au SEGMENT, pas au sommet le plus proche (relecture du 28/11/2026) : contre un tracé
 * de 60 points, un sommet sur 330 m à 20 km de long, la copie d'un parcours ne recouvrait qu'à 35 %
 * et passait pour un nouveau parcours.
 */
export function recouvrement(a: LL[], b: LL[], toleranceM = 60): number {
  if (!a.length || !b.length) return 0;
  const ech = alleger(a, 100, 80);
  const proche = ech.filter((p) => b.length === 1
    ? distanceKm(p, b[0]) * 1000 <= toleranceM
    : b.some((q, i) => i > 0 && auSegmentM(p, b[i - 1], q) <= toleranceM)).length;
  return proche / ech.length;
}

/**
 * Un ALLER-RETOUR : le tracé revient à son départ en repassant par son aller (la relation OSM liste
 * deux fois les mêmes chemins). 74 sentiers vers un sommet ou une plage (« Pic de Courmettes »,
 * 3,76 km au catalogue, 7,54 km de tracé) étaient mesurés sur l'aller seul : ils ne sont pas
 * « sans rapport », ils sont remesurés et rangés en « Aller-retour » (28/11/2026).
 */
export function estAllerRetour(c: LL[]): boolean {
  if (c.length < 8 || distanceKm(c[0], c[c.length - 1]) >= 0.3) return false;
  const m = Math.floor(c.length / 2);
  return recouvrement(c.slice(m), c.slice(0, m + 1)) > 0.9;
}

/**
 * Un nom qui cite un GR®, un GRP® ou un PR® (marques de la FFRandonnée) : écarté des sources hors
 * OSM, où qu'il soit dans le nom (« Boucle des Huguenots GR 965 », relecture du 28/11/2026).
 */
// ⚠️ Pas de `\b` : en JavaScript, « è » n'est pas une lettre pour lui (« Les Grès » passait pour un GR).
export const citeUnGr = (nom: string) => marqueFfrandonnee(nom) !== null;

export function sportDuCandidat(c: Candidat, km: number, dp: number): string | null {
  if (c.source === "osm") return sportDepuisOsm(c.osm?.route, km, dp);
  // Une source ouverte DIT sa pratique ; « à pied » : le relief tranche (Trail ou Randonnée).
  if (c.source === "ouvert") return c.indice === "à pied" ? sportDepuisOsm("hiking", km, dp) : c.indice ?? null;
  // La NATURE donnée par la source, d'abord ; le nom seulement à défaut (Métropole), et par mots
  // entiers : « Sentier du développement durable » n'est pas du vélo, ni « Champ de Courses » une
  // course (relecture du 28/11/2026).
  const nature = (c.nature ?? "").toLowerCase();
  const texte = nature || c.nom.toLowerCase();
  if (/\bvtt\b/.test(texte)) return "VTT";                              // « Itinéraire cyclable · Itinéraire VTT »
  if (/cyclable|voie verte|\bv[ée]lo(route)?\b|\bcyclo/.test(texte)) return "Vélo (Route)";
  if (/équestre|equestre|\bchevaux?\b|nautique|cano[ëe]|kayak/.test(texte)) return null;
  if (/parcours sportif|parcours de santé/.test(texte)) return "Running";
  return sportDepuisOsm("hiking", km, dp);
}

export const KCAL: Record<string, number> = { "Running": 65, "Trail": 70, "Randonnée": 55, "Vélo (Route)": 40, "VTT": 50 };
export const fmtDuree = (min: number) => { const h = Math.floor(min / 60), m = Math.round(min % 60); return h ? `${h}h${String(m).padStart(2, "0")}` : `${m} min`; };

export const SOURCES = {
  osm: { licence: "ODbL 1.0", attribution: "© les contributeurs d'OpenStreetMap" },
  metropole: { licence: "Licence Ouverte v2.0", attribution: "Métropole Rouen Normandie, parcours de randonnée (09/2022)" },
  ign: { licence: "Licence Ouverte 2.0", attribution: "IGN, BD TOPO® (11/2026)" },
} as const;

// ── Services (avec cache disque : l'import se reprend où il s'est arrêté) ──────────────
let CACHE = "";
function cache<T>(nom: string): Record<string, T> {
  const f = path.join(CACHE, nom + ".json");
  return existsSync(f) ? JSON.parse(readFileSync(f, "utf8")) : {};
}
function garder(nom: string, v: unknown) { writeFileSync(path.join(CACHE, nom + ".json"), JSON.stringify(v)); }

/**
 * Au plus 3 appels d'altitude à la fois, pour tout le processus : le service de l'IGN refuse les
 * rafales (28/11/2026 : 3 échecs sur 10 appels simultanés), et chaque refus coûtait une mesure.
 */
let enVol = 0;
/** Réglable (`PACEVO_ALTI_SIMULTANES`) : le service tolère moins en journée qu'en pleine nuit. */
const ALTI_SIMULTANES = Math.max(1, Number(process.env.PACEVO_ALTI_SIMULTANES) || 3);
const attente: (() => void)[] = [];
async function jeton<T>(f: () => Promise<T>): Promise<T> {
  if (enVol >= ALTI_SIMULTANES) await new Promise<void>((r) => attente.push(r));
  enVol++;
  try { return await f(); } finally { enVol--; attente.shift()?.(); }
}

export async function altitudes(points: LL[]): Promise<(number | null)[] | null> {
  const out: (number | null)[] = [];
  for (let i = 0; i < points.length; i += POINTS_MAX) {
    const lot = points.slice(i, i + POINTS_MAX).map(([lng, lat]) => ({ lat, lng }));
    let z: (number | null)[] | null = null;
    for (let essai = 0; essai < 4 && !z; essai++) {
      z = await jeton(() => lireAltitudesIgn(lot, { fetch: avecUA, pauseMs: 5000 }));
      if (!z) await dormir(3000 * (essai + 1));
    }
    if (!z) return null;
    out.push(...z);
  }
  return out;
}

/** Les appels de script se présentent (PacevoBot), comme les autres collectes. */
const avecUA = ((u: string, init?: RequestInit) => fetch(u, { ...init, headers: { ...(init?.headers ?? {}), "User-Agent": UA }, signal: init?.signal ?? AbortSignal.timeout(60000) })) as typeof fetch;

/**
 * La mesure du relief d'un tracé, LA MÊME que la carte (`lib/trail/altitude`) : un point tous les
 * 10 m le long du tracé, altitude IGN RGE ALTI, hystérésis de 3 m. `null` = lecture impossible
 * (passager) ; `{ manque: true }` = plus d'un point sur dix hors couverture (définitif).
 */
export async function mesurerRelief(coords: LL[]): Promise<null | { manque: true } | { dp: number; dm: number; min: number; max: number; pente: number }> {
  const ll = pointsDeMesure(coords);
  const z = await altitudes(ll);
  if (!z) return null;
  return reliefDepuisAltitudes(ll, z);
}

/** Les points où lire l'altitude : un tous les 10 m le long du tracé (`echantillonner`). */
export function pointsDeMesure(coords: LL[]): LL[] {
  return echantillonner(coords.map(([lng, lat]) => ({ lat, lng }))).points.map((p) => [p.lng, p.lat] as LL);
}

/** Le relief à partir des altitudes lues aux `pointsDeMesure` (pur : rejoué par les tests). */
export function reliefDepuisAltitudes(ll: LL[], z: (number | null)[]): { manque: true } | { dp: number; dm: number; min: number; max: number; pente: number } {
  const d = deniveleMesure(z);
  if (!d) return { manque: true };
  // La pente sur des écarts d'au moins 40 m (un point sur cinq) : en deçà, le bruit domine.
  const pas = Math.max(1, Math.round(50 / PAS_CIBLE_M));
  const idx = ll.map((_, i) => i).filter((i) => i % pas === 0 || i === ll.length - 1);
  // La pente sur le profil LISSÉ (comme le dénivelé), trous gardés : un point aberrant ne fait plus
  // une pente de 845 % (audit du 28/11/2026).
  const pleins = z.map((v, i) => (v == null ? -1 : i)).filter((i) => i >= 0);
  const lisse = lisser(pleins.map((i) => z[i] as number));
  const zl: (number | null)[] = z.map(() => null); pleins.forEach((i, k) => { zl[i] = lisse[k]; });
  return { dp: d.gain, dm: d.perte, min: d.min, max: d.max, pente: penteMax(idx.map((i) => ll[i]), idx.map((i) => zl[i])) };
}

type Lieu = { commune: string; departement: string; region: string } | null;
/**
 * La commune d'un point. `null` = AUCUNE commune (en mer, hors de France) ; une panne de l'API
 * LÈVE une erreur — elle ne doit pas faire écarter un parcours comme « hors de France ».
 */
async function lieu(p: LL): Promise<Lieu> {
  for (let essai = 0; essai < 3; essai++) {
    try {
      const r = await fetch(`https://geo.api.gouv.fr/communes?lat=${p[1].toFixed(5)}&lon=${p[0].toFixed(5)}&fields=nom,departement,region&format=json`, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(15000) });
      if (r.ok) {
        const j = await r.json() as { nom: string; departement?: { nom: string }; region?: { nom: string } }[];
        const c = j[0];
        return c?.departement && c.region ? { commune: c.nom, departement: c.departement.nom, region: c.region.nom } : null;
      }
    } catch { /* nouvel essai */ }
    await dormir(2000);
  }
  throw new Error("API Géo injoignable");
}

/** Overpass répond parfois 200 avec une erreur dans `remark` (mémoire, délai) : ce n'est pas une réponse. */
export const erreurOverpass = (t: { remark?: string }) => !!t.remark && /runtime error|timed out|out of memory|error/i.test(t.remark);

/**
 * Une réponse à un paquet de `demandes` relations est-elle exploitable ? Ni erreur, ni tronquée :
 * moins de la moitié des relations revenues = un miroir surchargé, pas des relations disparues
 * (relecture du 28/11/2026 : la prendre au mot retirait 40 parcours d'un coup).
 */
export const reponseUtilisable = (t: { remark?: string; elements?: unknown[] }, demandes: number) =>
  !erreurOverpass(t) && (t.elements ?? []).length >= Math.ceil(demandes / 2);

async function overpass(q: string): Promise<{ elements?: { id: number; tags?: Record<string, string>; center?: { lat: number; lon: number } }[] }> {
  for (const ep of ["https://maps.mail.ru/osm/tools/overpass/api/interpreter", "https://overpass-api.de/api/interpreter"]) {
    for (let essai = 0; essai < 3; essai++) {
      try {
        const r = await fetch(ep, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded", "User-Agent": UA }, body: "data=" + encodeURIComponent(q), signal: AbortSignal.timeout(200000) });
        if (r.ok) { const t = await r.json(); if (!erreurOverpass(t)) return t; }
      } catch { /* suivant */ }
      await dormir(10000);
    }
  }
  throw new Error("Overpass injoignable");
}

// ── Les sources ─────────────────────────────────────────────────────────────────────
/** Les 13 régions de France métropolitaine (code INSEE). */
export const REGIONS = ["11", "24", "27", "28", "32", "44", "52", "53", "75", "76", "84", "93", "94"];

async function candidatsOsm(region: string, connus: Set<number>): Promise<Candidat[]> {
  const q = `[out:json][timeout:300];area["ref:INSEE"="${region}"]["boundary"="administrative"]["admin_level"="4"]->.a;`
    + `rel(area.a)[type=route][route~"^(hiking|foot|running|bicycle|mtb|fitness_trail)$"]["name"];out tags;`;
  const j = await overpass(q);
  return (j.elements ?? [])
    .filter((e) => !connus.has(e.id) && !raisonDeRetrait(e.tags ?? {}) && !marqueFfrandonnee(e.tags?.name ?? "", e.tags))
    .map((e) => ({ cle: `osm-${e.id}`, source: "osm" as const, nom: e.tags!.name, osm: { id: e.id, route: typeSportif(e.tags) ?? "hiking" } }));
}

const lignes = (g: { type: string; coordinates: unknown }): LL[][] =>
  g.type === "LineString" ? [g.coordinates as LL[]] : g.type === "MultiLineString" ? (g.coordinates as LL[][]) : [];

async function candidatsMetropole(): Promise<Candidat[]> {
  const r = await fetch("https://data.metropole-rouen-normandie.fr/api/explore/v2.1/catalog/datasets/parcours-de-randonnee-metropole-rouen-normandie/exports/geojson", { headers: { "User-Agent": UA } });
  const j = await r.json() as { features: { properties: Record<string, string>; geometry: { type: string; coordinates: unknown } }[] };
  return j.features.filter((f) => !citeUnGr(f.properties.nom_de_la_trace ?? "")).map((f) => ({
    cle: `metropole-${f.properties.identifiant_trace}`, source: "metropole" as const,
    nom: f.properties.nom_de_la_trace, segments: lignes(f.geometry),
  }));
}

/** Normandie entière par défaut (cadre en latitude, longitude). */
/** `cadre` en « lat,lon,lat,lon » ; « france » ou absent : toute la France (26 399 itinéraires). */
async function candidatsIgn(cadre?: string): Promise<Candidat[]> {
  const out: Candidat[] = [];
  const bbox = cadre && cadre !== "france" ? `&BBOX=${cadre},urn:ogc:def:crs:EPSG::4326` : "";
  for (let debut = 0; ; debut += 1000) {
    const url = `https://data.geopf.fr/wfs/ows?SERVICE=WFS&VERSION=2.0.0&REQUEST=GetFeature&TYPENAMES=BDTOPO_V3:itineraire_autre&OUTPUTFORMAT=application/json&COUNT=1000&STARTINDEX=${debut}&SORTBY=cleabs${bbox}`;
    let j: { features: { properties: Record<string, string | null>; geometry: { type: string; coordinates: unknown } }[] } | null = null;
    for (let essai = 0; essai < 4 && !j; essai++) {
      try { const r = await fetch(url, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(180000) }); if (r.ok) j = await r.json(); } catch { /* nouvel essai */ }
      if (!j) await dormir(10000);
    }
    if (!j) throw new Error(`IGN injoignable (page ${debut})`);
    if (debut % 5000 === 0) console.log(`  IGN : page ${debut / 1000 + 1}`);
    for (const f of j.features ?? []) {
      const p = f.properties;
      const nom = p.toponyme && p.toponyme !== "None" ? p.toponyme : "";
      if (citeUnGr(nom)) continue;                                        // FFRandonnée (GR®, PR®)
      if (/équestre/i.test(p.nature ?? "")) continue;
      if (!estCleabs(String(p.cleabs))) { console.log(`  IGN : identifiant inattendu ${p.cleabs}, écarté`); continue; }
      out.push({ cle: `ign-${p.cleabs}`, source: "ign", nom, nature: [p.nature, p.nature_detaillee].filter((x) => x && x !== "None").join(" · "), segments: lignes(f.geometry) });
    }
    if ((j.features ?? []).length < 1000) break;
    await dormir(1000);
  }
  return out;
}

/**
 * Les candidats des sources ouvertes, depuis leur fichier en cache (téléchargé une fois). Écartés
 * d'office : pratique non retenue (équestre, alpinisme…), sans nom, et tout ce qui relève de la
 * FFRandonnée (nom, ou réseau « GR® » de la source).
 */
/**
 * Les candidats d'UNE source ouverte, de ses objets bruts (pur : testé). Dans l'ordre : un objet dont un
 * champ quelconque cite la FFRandonnée ou un comité est écarté AVANT la lecture ; puis pratique non
 * retenue, sans nom, marque GR®/PR® au nom ou au réseau, identifiant en double.
 */
export function lireSource(src: SourceOuverte, tous: { properties: Record<string, unknown>; geometry: unknown }[], opts: { avecPr?: boolean } = {}): { candidats: Candidat[]; ecartes: Record<string, number>; absentsDuVisa: string[] } {
  const ecartes: Record<string, number> = {};
  const non = (k: string, n = 1) => { const c = `${src.cle} · ${k}`; ecartes[c] = (ecartes[c] ?? 0) + n; };
  const sansFfr = tous.filter((o) => !citeFfrandonnee(o.properties ?? {}));
  if (sansFfr.length < tous.length) non("FFRandonnée citée dans l'objet", tous.length - sansFfr.length);
  // Règle stricte par défaut : un objet balisé, labellisé ou typé « PR » n'est pas repris.
  const sansPr = opts.avecPr ? sansFfr : sansFfr.filter((o) => !typePr(o.properties ?? {}));
  if (sansPr.length < sansFfr.length) non("balisage, label ou type « PR »", sansFfr.length - sansPr.length);
  // Le NUMÉRO de véloroute porté par un champ (« numero » : V41, « n_iti »…), même quand le nom ne le dit pas.
  const objets = sansPr.filter((o) => !Object.entries(o.properties ?? {}).some(([k, v]) => /^(numero|num|n_iti|ref|id_velorou|code)$/i.test(k) && typeof v === "string" && /^\s*(VL-)?E?V\s?\d+/i.test(v)));
  if (objets.length < sansPr.length) non("tronçon local d'une véloroute nationale ou européenne", sansPr.length - objets.length);
  const candidats: Candidat[] = [];
  const vues = new Set<string>();
  const lus = src.lire(objets as never[]);
  // Lignes écartées nommément au visa juridique ; celles qu'on ne trouve pas sont rendues (`absentsDuVisa`) : sur le
  // vrai fichier, l'import s'arrête, car un nom changé à la source ferait rentrer la ligne sans bruit.
  const auVisa = new Set(src.ecartesAuVisa ?? []);
  const absentsDuVisa = [...auVisa].filter((n) => !lus.some((c) => c.nom === n));
  for (const c of lus) {
    if (auVisa.has(c.nom)) { non("écartée au visa juridique (ligne d'un tiers ou réserve)"); continue; }
    if (!c.indice) { non("pratique non retenue"); continue; }
    if (!c.nom) { non("sans nom"); continue; }
    if (marqueFfrandonnee(c.nom, { ref: c.reseau ?? "" })) { non("FFRandonnée (GR®)"); continue; }
    if (!opts.avecPr && /^\s*PR(?![\p{L}])/iu.test(c.reseau ?? "")) { non("balisage, label ou type « PR »"); continue; }
    // Deux objets de même identifiant : le second écraserait la mesure du premier.
    if (vues.has(c.id)) { non("identifiant en double"); continue; }
    vues.add(c.id);
    candidats.push({ cle: `ouv-${src.cle}-${c.id}`, source: "ouvert", nom: c.nom, segments: c.segments, attribution: src.attribution, licence: src.licence, indice: c.indice, longueurSourceKm: c.longueurKm ?? null, ...(src.distanceAnnoncee ? { distanceAnnoncee: true } : {}), ...(c.hauteLoire ? { hauteLoire: c.hauteLoire } : {}) });
  }
  return { candidats, ecartes, absentsDuVisa };
}

async function candidatsOuverts(dossier: string, seules?: string[]): Promise<{ candidats: Candidat[]; ecartes: Record<string, number> }> {
  mkdirSync(dossier, { recursive: true });
  const candidats: Candidat[] = [];
  const ecartes: Record<string, number> = {};
  if (seules) { const inconnues = seules.filter((c) => !SOURCES_OUVERTES.some((s) => s.cle === c)); if (inconnues.length) throw new Error(`sources inconnues : ${inconnues.join(", ")}`); }
  for (const src of SOURCES_OUVERTES.filter((s) => !seules || seules.includes(s.cle))) {
    // Un fichier qui n'est pas du GeoJSON (archive, GeoPackage…) est gardé tel quel, en OCTETS.
    const f = path.join(dossier, src.charger ? `${src.cle}.brut` : `${src.cle}.json`);
    if (!existsSync(f)) {
      const r = await fetch(src.url, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(180000) });
      if (!r.ok) throw new Error(`${src.cle} : ${r.status}`);
      writeFileSync(f, Buffer.from(await r.arrayBuffer()));
    }
    for (const u of src.complements ?? []) {
      const g = `${f}.${u.split(".").pop()}`;
      if (existsSync(g)) continue;
      const r = await fetch(u, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(180000) });
      if (!r.ok) throw new Error(`${src.cle} : ${r.status} (${u})`);
      writeFileSync(g, Buffer.from(await r.arrayBuffer()));
    }
    const brut = src.charger ? null : (JSON.parse(readFileSync(f, "utf8")) as { count?: unknown; next?: unknown; features?: { properties: Record<string, unknown> }[] });
    const tous = src.charger ? src.charger(f) : brut?.features ?? [];
    const incomplete = pageIncomplete(brut, tous.length);
    if (incomplete) throw new Error(`${src.cle} : ${incomplete}`);
    const { candidats: lus, ecartes: e, absentsDuVisa } = lireSource(src, tous as never[], { avecPr: process.argv.includes("--avec-pr-pdipr") });
    if (absentsDuVisa.length) throw new Error(`${src.cle} : ligne écartée au visa introuvable dans la source : ${absentsDuVisa.join(" ; ")}`);
    candidats.push(...lus);
    for (const [k, v] of Object.entries(e)) ecartes[k] = (ecartes[k] ?? 0) + v;
    console.log(`  ${src.cle} : ${tous.length} objets, ${lus.length} candidats`);
    // Une source gardée qui ne donne plus rien : un filtre trop large (Brest, quatrième visa) ou un fichier changé.
    if (!lus.length) throw new Error(`${src.cle} : 0 candidat — filtre trop large ou fichier changé, à vérifier avant tout import`);
  }
  return { candidats, ecartes };
}

// ── La mesure d'un candidat ──────────────────────────────────────────────────────────
export type Mesure = Record<string, unknown> & { coords: LL[]; distance_km: number };

/**
 * Les tracés OSM, PAR PAQUETS de 40 (`out geom`) : à l'échelle de la France, une relation à la fois
 * prendrait des jours et chargerait l'API d'édition d'OSM, qui n'est pas faite pour ça. Une
 * super-relation (sentier en étapes) n'a pas sa géométrie dans la réponse : on la laisse de côté.
 */
export async function tracesOsmParPaquets(ids: number[], deja: Set<number>, garder: (id: number, segs: LL[][] | "super") => void) {
  const reste = ids.filter((id) => !deja.has(id));
  for (let i = 0; i < reste.length; i += 40) {
    const lot = reste.slice(i, i + 40);
    type R = { elements?: { id: number; members?: { type: string; geometry?: { lat: number; lon: number }[] }[] }[] };
    let j: R | null = null;
    for (let essai = 0; essai < 3 && !j; essai++) {
      const t = await overpass(`[out:json][timeout:240];relation(id:${lot.join(",")});out geom;`).catch(() => null) as R | null;
      if (t && reponseUtilisable(t, lot.length)) j = t; else await dormir(15000);
    }
    if (!j) { console.log(`  tracés OSM : paquet ${i} illisible, repris au prochain passage`); continue; }
    const parId = new Map((j.elements ?? []).map((e) => [e.id, e]));
    for (const id of lot) {
      const e = parId.get(id);
      // Absente d'une réponse complète : rien en cache (« absent » serait définitif), le
      // candidat sera refusé « tracé OSM absent » pour ce passage, et relu au suivant.
      if (!e) continue;
      const segs = (e.members ?? []).filter((m) => m.type === "way" && m.geometry?.length).map((m) => m.geometry!.map((g) => [g.lon, g.lat] as LL));
      garder(id, !segs.length && (e.members ?? []).some((m) => m.type === "relation") ? "super" : segs);
    }
    if (Math.floor(i / 400) !== Math.floor((i + 40) / 400)) console.log(`  tracés OSM : ${Math.min(i + 40, reste.length)}/${reste.length}`);
    await dormir(1500);
  }
}

/** France métropolitaine et Corse (le catalogue et ses tests s'y tiennent). */
export const enMetropole = ([lon, lat]: LL) => lon >= -5.3 && lon <= 9.7 && lat >= 41 && lat <= 51.2;

/**
 * Un refus PASSAGER (service injoignable, réponse tronquée) : jamais mis en cache de reprise, sinon
 * une panne de dix minutes refuserait des centaines de parcours pour toujours (relecture du 28/11/2026).
 */
export const refusPassager = (refus: string) => /injoignable|indisponible|^erreur|illisible|tracé OSM absent|non mesuré/i.test(refus);

/**
 * Des identifiants UNIQUES pour les parcours hors OSM. Le hachage seul (31·h mod 9·10⁸) avait deux
 * collisions réelles sur les 26 187 itinéraires de l'IGN (relecture du 28/11/2026) : un parcours
 * aurait affiché le tracé d'un autre. Les clés sont prises dans l'ordre, et une place prise
 * (catalogue compris) passe à la suivante.
 */
/**
 * La clé du cache de mesure. Pour OSM, l'identifiant de la relation suffit (son tracé est relu à part). Pour une
 * source ouverte, l'identifiant est souvent un RANG dans le fichier (`String(i)`) : une ligne écartée par un visa
 * décale toutes les suivantes, et le cache rendait la mesure d'un AUTRE circuit (29/11/2026 : « VTT la Chourade »,
 * fiche de 6,5 km pour un tracé de 14,8). La clé porte donc l'empreinte du nom et du tracé (pur : testé).
 */
export function cleDeMesure(c: Pick<Candidat, "cle" | "source" | "nom" | "segments">): string {
  if (c.source === "osm") return c.cle;
  return `${c.cle}#${createHash("sha1").update(JSON.stringify([c.nom, c.segments ?? null])).digest("hex").slice(0, 16)}`;
}

export const idHache = (cle: string) => 9_000_000_000 + [...cle].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) % 900_000_000, 7);
export function idsUniques(cles: string[], pris: Iterable<number>): Map<string, number> {
  const occupe = new Set(pris);
  const out = new Map<string, number>();
  for (const cle of [...new Set(cles)].sort()) {
    let id = idHache(cle);
    while (occupe.has(id)) id++;
    occupe.add(id); out.set(cle, id);
  }
  return out;
}

/**
 * Les ajouts fusionnés au catalogue tel qu'il est AU MOMENT D'ÉCRIRE (relu, pas celui du début de
 * l'import, qui dure des heures : un audit appliqué entre-temps aurait été écrasé). Un ajout dont
 * l'identifiant est déjà au catalogue est écarté ; deux identifiants égaux font tout refuser.
 */
export function fusionner<T extends { osm_id: number }>(courant: T[], ajouts: T[]): { catalogue: T[]; ecartes: number } {
  const ids = new Set(courant.map((p) => p.osm_id));
  if (ids.size !== courant.length) throw new Error("le catalogue courant a des identifiants en double");
  const gardes = ajouts.filter((a) => !ids.has(a.osm_id));
  for (const a of gardes) { if (ids.has(a.osm_id)) throw new Error(`identifiant en double dans les ajouts : ${a.osm_id}`); ids.add(a.osm_id); }
  return { catalogue: [...courant, ...gardes], ecartes: ajouts.length - gardes.length };
}

/** Version des règles de mesure : une mesure en cache d'une version antérieure est refaite. */
export const MESURE_V = 5;

async function mesurer(c: Candidat, idSynthetique: number): Promise<{ ok: Mesure } | { refus: string }> {
  let coords: LL[];
  if (c.source === "osm" && !c.segments) {
    try { coords = await geometrieParcours("relation", String(c.osm!.id)); }
    catch (e) { return { refus: `tracé OSM illisible (${(e as Error).message})` }; }
  } else {
    const { coords: chaine, totalKm, perduKm } = chainSegmentsMesure(c.segments ?? []);
    if (totalKm > 0 && perduKm / totalKm > 0.25) return { refus: `tracé troué (${Math.round((perduKm / totalKm) * 100)} % écartés)` };
    coords = chaine;
  }
  if (coords.length < 2) return { refus: "tracé vide" };
  const km = Math.round(longueurKm(coords) * 100) / 100;
  if (!enMetropole(coords[0])) return { refus: "hors de France métropolitaine" };
  if (km < 1) return { refus: `trop court (${km} km)` };
  if (km > 400) return { refus: `trop long (${km} km)` };

  // La commune AVANT le relief (28/11/2026) : un appel léger qui écarte d'emblée un parcours parti
  // de Suisse ou d'Espagne (recensement par tuiles), sans dépenser des centaines d'appels à l'IGN.
  const debut = coords[0], fin = coords[coords.length - 1];
  let lieuDebut: Lieu, lieuFin: Lieu;
  try { [lieuDebut, lieuFin] = [await lieu(debut), await lieu(fin)]; }
  catch { return { refus: "API Géo injoignable (à remesurer)" }; }
  if (!lieuDebut) return { refus: "hors de France (aucune commune au départ)" };

  const relief = await mesurerRelief(coords);
  if (!relief) return { refus: "altitude IGN indisponible" };                 // passager : remesuré
  if ("manque" in relief) return { refus: "altitude IGN incomplète (bord de couverture)" };   // définitif
  const dn = relief;

  const sport = sportDuCandidat(c, km, dn.dp);
  if (!sport) return { refus: `activité non retenue (${c.nature || c.osm?.route})` };
  const boucle = distanceKm(debut, fin) < 0.3;
  const nomBrut = c.nom || `${c.nature?.split(" · ").pop() || "Itinéraire"} · ${lieuDebut.commune}`;
  const nom = reparerNom({ nom: nomBrut, depart: lieuDebut.commune, arrivee: boucle ? lieuDebut.commune : lieuFin?.commune });
  const duree = Math.round(dureeEstimeeMin(sport as SportEffort, km, dn.dp, dn.dm));
  const pente = relief.pente;
  const src = c.source === "ouvert" ? { attribution: c.attribution!, licence: c.licence! } : SOURCES[c.source];
  return { ok: {
    osm_id: c.source === "osm" ? c.osm!.id : idSynthetique,
    osm_type: c.source === "osm" ? "relation" : c.source,
    nom, sport, coords,
    distance_km: km,
    denivele_positif_m: dn.dp, denivele_negatif_m: dn.dm, altitude_min_m: dn.min, altitude_max_m: dn.max,
    type_parcours: boucle ? (estAllerRetour(coords) ? "Aller-retour" : "Boucle") : "Aller simple",
    difficulte: difficulteEffort(sport as SportEffort, km, dn.dp, dn.dm),
    temps_estime: fmtDuree(duree), duree_min: duree,
    calories_kcal: Math.round(km * KCAL[sport] + dn.dp * 0.9),
    pente_max_pct: pente,
    depart: lieuDebut.commune, arrivee: boucle ? lieuDebut.commune : (lieuFin?.commune ?? null),
    departements: [lieuDebut.departement], region: lieuDebut.region, pays: ["France"],
    lat: Math.round(debut[1] * 1e6) / 1e6, lng: Math.round(debut[0] * 1e6) / 1e6,
    confiance_distance: "haute", confiance_denivele: "IGN RGE ALTI", mesure_v: MESURE_V,
    source: src.attribution, licence: src.licence, cle_source: c.cle,
  } };
}

/**
 * Le tracé mesuré fait-il la longueur que la SOURCE annonce (± 15 %, au moins 300 m d'écart permis) ?
 * Un tracé dont des morceaux ne se raccordent pas est raccourci par le chaînage sans être « troué »
 * au sens de la règle des 25 % ; la longueur officielle le trahit (28/11/2026 : 85 boucles de la
 * Dordogne ont des morceaux écartés au chaînage). Sans longueur annoncée, rien à comparer.
 */
export const longueurCoherente = (mesureKm: number, sourceKm: number | null | undefined) =>
  sourceKm == null || !(sourceKm > 0) || Math.abs(mesureKm - sourceKm) <= Math.max(0.15 * sourceKm, 0.3);

/**
 * Une fiche dont la licence interdit toute version modifiée (CC BY-ND 4.0 : Département de la Haute-Loire) :
 * aucun script du catalogue n'en change le chemin, le sens ni la distance (la retirer reste permis).
 * Toute condition de licence propre à une source s'écrit ici ET dans chaque script d'écriture (visa du 03/12/2026).
 */
export const cheminFige = (p: object) => (p as { licence?: unknown }).licence === "CC BY-ND 4.0";

/** La distance de la fiche : celle de la source quand elle l'exige (Haute-Loire), sinon celle mesurée sur le tracé. */
export const distanceAffichee = (mesureKm: number, c: { distanceAnnoncee?: boolean; longueurSourceKm?: number | null }) =>
  // Arrondi au centième sans le piège du binaire (7,385 vaut 7,38499… en flottant) : d'abord au millionième.
  c.distanceAnnoncee && c.longueurSourceKm != null && c.longueurSourceKm > 0 ? Math.round(Math.round(c.longueurSourceKm * 1e6) / 1e4) / 100 : mesureKm;

/**
 * Les champs d'une fiche de la Haute-Loire qui tiennent l'accord du 07/12/2026 (pur : testé) : le nom du Département
 * tel quel, le PROPRIÉTAIRE cité (intercommunalité), la version de l'API et l'empreinte du chemin importé, que la
 * relecture hebdomadaire compare à ce que le Département publie.
 */
export const champsHauteLoire = (c: Pick<Candidat, "nom" | "hauteLoire">) => c.hauteLoire
  ? { nom: c.nom, proprietaire: c.hauteLoire.proprietaire, maj_source: c.hauteLoire.majSource, empreinte_source: c.hauteLoire.empreinte }
  : {};

/**
 * Une réponse d'API paginée (Geotrek : `count`, `next`) lue en entier ? Sinon la raison, et l'import s'arrête :
 * un import tronqué passerait sans bruit (des parcours manqueraient, ou seraient retirés au passage suivant).
 */
export function pageIncomplete(brut: { count?: unknown; next?: unknown } | null, recus: number): string | null {
  if (!brut) return null;
  if (typeof brut.next === "string" && brut.next.trim()) return `page suivante non lue (${brut.next})`;
  if (typeof brut.count === "number" && brut.count !== recus) return `${recus} objets reçus sur ${brut.count} annoncés (page tronquée)`;
  return null;
}

/**
 * Le nom d'un parcours d'une source ouverte, lisible dans une liste (28/11/2026) : tout en majuscules
 * (« LORMES 13 », « VTT BAYE 4 ») remis en casse de phrase, sigles gardés ; un nom générique fait
 * d'un mot et d'un numéro (« Circuit 10 ») suivi de sa commune de départ. `reparerNom` passe avant ;
 * il n'est pas changé ici (il sert à l'audit de tout le catalogue).
 */
export function nomOuvert(nom: string, depart: string | null | undefined): string {
  let s = nom.trim();
  const lettres = s.replace(/[^A-Za-zÀ-ÿ]/g, "");
  if (lettres.length >= 3 && lettres === lettres.toUpperCase()) {
    s = s.toLowerCase().replace(/(^|[\s\-'’(])(\p{L})/gu, (_, a, b) => a + b.toUpperCase())
      .replace(/\b(Vtt|Vae|Gr|Pr|Pnr|Cc|Ca)\b/g, (x) => x.toUpperCase())
      .replace(/(?<=\s)(De|Du|Des|La|Le|Les|Et|Au|Aux|En|Sur|Sous|D|L)(?=[\s'’])/g, (x) => x.toLowerCase());
  }
  if (depart && /^(circuit|boucle|parcours|sentier|balade|promenade|itin[ée]raire|vtt|v[ée]lo)\s*(n°\s*)?\d+[a-z]?$/i.test(s) && !s.includes(depart)) s = `${s} · ${depart}`;
  return s;
}

/**
 * Une ITINÉRANCE que la prudence écarte des ajouts (relecture du 28/11/2026) : les chemins de
 * Compostelle et la Via Francigena sont pour l'essentiel balisés en GR® par la FFRandonnée, et les
 * « Grandes Traversées » (GTJ, GTMC, GTA…) sont des marques d'itinérance ou suivent un GR®, souvent
 * sans le nom ni la référence du GR. Ne s'applique qu'aux parcours AJOUTÉS (le catalogue existant
 * relève d'un audit à part).
 */
export const itinerancePrudente = (nom: string) =>
  /compostel|saint[\s-]*jacques|st[\s.-]*jacques|jacquaire|francigena|podiensis|via\s+(lemovicensis|turonensis|tolosana|gebennensis|arverna)|grandes?\s+travers[ée]es?/iu.test(nom)
  // Le sigle en MAJUSCULES seulement (GTJ, GTMC, Gtm écrit ainsi dans la Nièvre) : « Gtx de la plage » n'en est pas un.
  || /(?<![\p{L}])(GT[A-Z]{1,3}|Gtm|Gtj)(?![\p{L}])/u.test(nom);

/**
 * Les contrôles propres aux AJOUTS (28/11/2026), dans l'ordre : longueur annoncée par la source,
 * itinérance écartée par prudence, arrivée en France, nom sans marque déposée — une étape d'un sentier italien partie de la
 * frontière (« Bivio TOS702-TOS703 – Passo dell'Orso ») n'est pas un parcours d'ici. `null` = gardé.
 */
/**
 * Le nom d'une véloroute nationale ou européenne, OÙ QU'IL SOIT dans le nom (visa de @Trésorier, 29/11/2026) :
 * « Eurovélo 6 », « Liaison EV6-V50 », « Véloscénie », « Vélocéan », « FrancoVéloSuisse », « V81 - … ». Dans un
 * jeu de collectivité, ce n'est que la part de l'itinéraire sur son territoire ; l'itinéraire vient d'OSM.
 */
export const veloroute = (nom: string) =>
  /(?<![\p{L}\d])E?V\s?\d+[a-z]?(?![\p{L}])|euro\s?v[ée]lo|v[ée]lo(sc[ée]nie|c[ée]an|dyss[ée]e|maritime|francette)|francov[ée]losuisse|via\s?rh[ôo]na|loire\s+[àa]\s+v[ée]lo|m[ée]diterran[ée]e\s+[àa]\s+v[ée]lo|canal\s+des\s+deux\s+mers|tour\s+de\s+bourgogne\s+[àa]\s+v[ée]lo/iu.test(nom);

/** Un nom qui ANNONCE une boucle (« Circuit… », « Boucle… », « Tour du… ») : son tracé doit se refermer. */
export const nomDeBoucle = (nom: string) => /^\s*(la |le |petite |grande |moyenne )?(circuit|boucle|tour)(?![\p{L}])/iu.test(nom) && !/aller|liaison|travers[ée]e|vers |jusqu/i.test(nom);

export function refusDAjout(m: { nom?: unknown; distance_km: number; arrivee?: unknown; coords?: unknown }, c: { nom: string; longueurSourceKm?: number | null; source?: string }): string | null {
  // Une boucle NOMMÉE dont le tracé ne se referme pas à 500 m près : un morceau manque, ou ce n'est pas le
  // bon tracé (règle de l'audit de la nuit du 28/11/2026, appliquée dès l'import).
  const t = Array.isArray(m.coords) ? (m.coords as LL[]) : [];
  if (t.length >= 2 && nomDeBoucle(String(m.nom ?? c.nom)) && distanceKm(t[0], t[t.length - 1]) > 0.5) return "boucle nommée dont le tracé ne se referme pas (500 m)";
  // Le tronçon local d'une véloroute nationale ou européenne (« V42_Arzal - Dinan via Rennes », 10,8 km) :
  // nommé comme l'itinéraire entier, il n'en est qu'une part ; l'itinéraire lui-même vient d'OSM.
  if (c.source === "ouvert" && veloroute(c.nom)) return "tronçon local d'une véloroute nationale ou européenne";
  if (!longueurCoherente(m.distance_km, c.longueurSourceKm)) return "longueur différente de celle annoncée par la source (± 15 %)";
  if (itinerancePrudente(String(m.nom ?? "")) || itinerancePrudente(c.nom)) return "itinérance (Compostelle, Via Francigena, Grande Traversée) : GR® ou marque probable";
  if (m.arrivee == null) return "arrivée sans commune (hors de France, en mer ou sur un plan d'eau)";
  // Un nom qui porte une marque déposée (« EV1 – La Vélodyssée® ») : pas la FFRandonnée, mais la même
  // prudence pour une application vendue (relecture du 28/11/2026).
  if (/[®™]/.test(String(m.nom ?? "")) || /[®™]/.test(c.nom)) return "nom portant une marque déposée (®)";
  // Un parcours de pêche (« Parcours mouche Kernansquillec ») n'est pas un parcours à courir ni à pédaler.
  if (/parcours\s+(de\s+)?(p[êe]che|mouche)/iu.test(`${String(m.nom ?? "")} ${c.nom}`)) return "parcours de pêche";
  // Une « Liaison » (« LIAISON Herbignac – Pont d'Arm ») relie deux parcours : ce n'en est pas un (quatrième visa).
  if (/^\s*liaisons?(?![\p{L}])/iu.test(c.nom)) return "liaison entre deux parcours";
  // « 2-Trail », « parcours trail n°1 » : la numérotation d'un réseau de trail balisé, dont l'exploitant n'est pas
  // prouvé (Besançon était un réseau commercial) — écarté par prudence (troisième visa).
  if (c.source === "ouvert" && /(?<![\p{L}])\d+\s*-\s*trail(?![\p{L}])|parcours\s+trail\s+n/iu.test(c.nom)) return "parcours d'un réseau de trail numéroté (exploitant non prouvé)";
  // Rien qui laisse croire à un partenariat (« officiel »), ni un réseau commercial de trail balisé (visa de @Trésorier).
  if (/(?<![\p{L}])officiel(le)?s?(?![\p{L}])|stations?\s+(de\s+)?trail|trail\s+running\s+station|espaces?\s+(trail|running)(?![\p{L}])/iu.test(`${String(m.nom ?? "")} ${c.nom}`)) return "nom laissant croire à un partenariat ou citant un réseau commercial";
  return null;
}

/** Déjà au catalogue ? Même départ (≤ 400 m), même longueur (± 15 %), même famille de sport. */
export function dejaAuCatalogue(m: { lat: number; lng: number; distance_km: number; sport: string }, catalogue: { lat: number; lng: number; distance_km: number; sport: string }[]): boolean {
  const velo = (s: string) => s === "Vélo (Route)" || s === "VTT";
  return catalogue.some((p) => velo(p.sport) === velo(m.sport)
    && Math.abs(p.distance_km - m.distance_km) <= 0.15 * Math.max(p.distance_km, m.distance_km)
    && distanceKm([p.lng, p.lat], [m.lng, m.lat]) <= 0.4);
}

/**
 * Les fiches auxquelles comparer un candidat au départ et à la longueur (pur : testé). Deux itinéraires DISTINCTS du
 * Département de la Haute-Loire partent souvent du même parking avec une longueur proche (114 et 113, 121 et 123) :
 * à la reprise du 21/12/2026, la nouvelle version de l'un passait pour un doublon de l'autre et le parcours aurait
 * disparu. Entre eux, seul le TRACÉ juge (`grille.doublon`) ; la même fiche (même `cle_source`) reste comparée.
 */
export const aComparerAuDepart = <T extends object>(c: Pick<Candidat, "cle" | "hauteLoire">, catalogue: T[]): T[] =>
  c.hauteLoire ? catalogue.filter((p) => !estFicheHL(p) || (p as { cle_source?: unknown }).cle_source === c.cle) : catalogue;


// ── Doublons à l'échelle de la France : une grille, pour ne comparer que les voisins ─────────
const CELLULE = 0.05;   // ≈ 5 km
const cellule = (p: LL) => `${Math.floor(p[0] / CELLULE)}:${Math.floor(p[1] / CELLULE)}`;
type Cadre = [number, number, number, number];   // lon min, lat min, lon max, lat max
const cadreDe = (c: LL[]): Cadre => c.reduce<Cadre>((b, [x, y]) => [Math.min(b[0], x), Math.min(b[1], y), Math.max(b[2], x), Math.max(b[3], y)], [Infinity, Infinity, -Infinity, -Infinity]);
const MARGE = 0.001;   // ≈ 70 à 110 m : au-delà de la tolérance de 60 m
const seCroisent = (a: Cadre, b: Cadre) => a[0] <= b[2] + MARGE && b[0] <= a[2] + MARGE && a[1] <= b[3] + MARGE && b[1] <= a[3] + MARGE;

export class Grille {
  private cases = new Map<string, { id: string; c: LL[]; cadre: Cadre }[]>();
  private ids = new Set<string>();
  contient(id: string) { return this.ids.has(id); }
  ajouter(id: string, c: LL[]) {
    this.ids.add(id);
    const vus = new Set<string>();
    const e = { id, c, cadre: cadreDe(c) };
    for (const p of c) { const k = cellule(p); if (vus.has(k)) continue; vus.add(k); (this.cases.get(k) ?? this.cases.set(k, []).get(k)!).push(e); }
  }
  /** Un tracé déjà présent qui recouvre `c` à 70 % au moins (ou l'inverse : une portion d'un plus long). */
  doublon(c: LL[], exclus?: Set<string>): string | null {
    const vus = new Set<string>(exclus ?? []);
    const cadre = cadreDe(c);
    // Les 9 cases autour de chaque point : une copie décalée de 15 m peut tomber de l'autre côté
    // d'une limite de case (cas du test du 28/11/2026, à la latitude 49,4 tout ronde).
    const voisines = (p: LL) => [-1, 0, 1].flatMap((dx) => [-1, 0, 1].map((dy) => `${Math.floor(p[0] / CELLULE) + dx}:${Math.floor(p[1] / CELLULE) + dy}`));
    for (const p of alleger(c, 500, 30)) {
      for (const v of voisines(p).flatMap((k) => this.cases.get(k) ?? [])) {
        if (vus.has(v.id)) continue; vus.add(v.id);
        // Tri rapide (cadres disjoints : rien en commun) avant la mesure au segment, coûteuse.
        if (!seCroisent(cadre, v.cadre)) continue;
        if (recouvrement(c, v.c) >= 0.7 && recouvrement(v.c, c) >= 0.5) return v.id;
      }
    }
    return null;
  }
}

/**
 * La grille des tracés de TOUT le catalogue tel qu'il est au moment de juger les doublons : ceux d'un
 * fichier préparé (`{ id, c }` par ligne), puis, pour chaque parcours qu'il n'a pas, le tracé gardé
 * (data/traces) ou celui de la fiche. Relecture du 28/11/2026 : deux passes d'import successives
 * acceptaient les mêmes boucles (« Promenade des eaux secrètes – boucle n°10 » dans deux jeux), le
 * fichier préparé ne connaissant pas les ajouts de la première passe.
 */
export function grilleDuCatalogue(catalogue: { osm_id: number; coordinates?: unknown }[], fichier = "", trace: (id: number) => LL[] | null = (id) => traceStockee(id) as LL[] | null): Grille {
  const g = new Grille();
  for (const l of fichier.split("\n")) if (l.trim()) { try { const o = JSON.parse(l); g.ajouter(`cat-${o.id}`, o.c); } catch { /* ligne coupée */ } }
  for (const p of catalogue) {
    if (g.contient(`cat-${p.osm_id}`)) continue;
    const c = Array.isArray(p.coordinates) && p.coordinates.length >= 2 ? (p.coordinates as LL[]) : trace(p.osm_id);
    if (c && c.length >= 2) g.ajouter(`cat-${p.osm_id}`, c);
  }
  return g;
}

if (process.argv[1]?.endsWith("parcours-importer.ts")) {
  const arg = (n: string) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : undefined; };
  CACHE = arg("--cache") ?? "/tmp/pacevo-import";
  mkdirSync(CACHE, { recursive: true });
  const SOURCE_DATA = "data/parcours_certifies.json";
  const catalogue = JSON.parse(readFileSync(SOURCE_DATA, "utf8")) as (Mesure & { osm_id: number; lat: number; lng: number; sport: string })[];
  const connus = new Set(catalogue.map((p) => p.osm_id));
  const parallele = Number(arg("--parallele") ?? 4);

  // Cache en lignes (ajout seulement) : à l'échelle de la France, réécrire un seul gros fichier à
  // chaque mesure prendrait plus de temps que la mesure.
  const lire = <T,>(f: string) => { const m = new Map<string, T>(); if (existsSync(f)) for (const l of readFileSync(f, "utf8").split("\n")) if (l.trim()) { try { const o = JSON.parse(l); m.set(o.k, o.v); } catch { /* ligne coupée */ } } return m; };
  const FM = path.join(CACHE, "mesures.jsonl"), FG = path.join(CACHE, "traces-osm.jsonl");
  const mesures = lire<{ ok?: Mesure; refus?: string }>(FM);
  for (const [k, v] of mesures) if (v.refus && refusPassager(v.refus)) mesures.delete(k);    // à remesurer
  // Une mesure d'avant la règle « altitude trouée = pas de dénivelé » (28/11/2026) est refaite.
  for (const [k, v] of mesures) if (v.ok && v.ok.mesure_v !== MESURE_V) mesures.delete(k);
  const tracesOsm = lire<LL[][] | "super" | "absent">(FG);
  for (const [k, v] of tracesOsm) if (v === "absent") tracesOsm.delete(k);                  // relu
  const debutCatalogue = readFileSync(SOURCE_DATA, "utf8").length;
  const noter = (f: string, k: string, v: unknown) => appendFileSync(f, JSON.stringify({ k, v }) + "\n");

  (async () => {
    // Import DYNAMIQUE : le script de remesure importe déjà ce module (pas de cycle au chargement).
    const { champsDuRelief, sourceAvecRelief } = await import("./parcours-denivele-remesurer");
    const candidats: Candidat[] = [];
    const regions = arg("--regions") === "france" ? REGIONS : (arg("--regions") ?? "").split(",").filter(Boolean);
    for (const r of regions) {
      const cfg = cache<Candidat[]>(`osm-region-${r}`) as unknown as Candidat[];
      const o = Array.isArray(cfg) && cfg.length ? cfg : await candidatsOsm(r, connus);
      garder(`osm-region-${r}`, o);
      console.log(`OSM région ${r} : ${o.length} relations absentes du catalogue`);
      candidats.push(...o.filter((c) => !connus.has(c.osm!.id)));
    }
    if (process.argv.includes("--metropole")) { const m = await candidatsMetropole(); console.log(`Métropole : ${m.length}`); candidats.push(...m); }
    if (arg("--ouverts")) {
      const { candidats: o, ecartes } = await candidatsOuverts(arg("--ouverts")!, arg("--sources")?.split(",").filter(Boolean));
      console.log(`Sources ouvertes : ${o.length} candidats (écartés à la lecture : ${JSON.stringify(ecartes)})`);
      candidats.push(...o);
    }
    if (arg("--ign")) {
      const enCache = cache<Candidat[]>(`ign-${arg("--ign")}`) as unknown as Candidat[];
      const g = Array.isArray(enCache) && enCache.length ? enCache : await candidatsIgn(arg("--ign"));
      if (!(Array.isArray(enCache) && enCache.length)) garder(`ign-${arg("--ign")}`, g);
      console.log(`IGN BD TOPO : ${g.length}`);
      candidats.push(...g);
    }

    // 1. Les tracés OSM, par paquets.
    const osmIds = candidats.filter((c) => c.source === "osm" && !mesures.has(cleDeMesure(c))).map((c) => c.osm!.id);
    await tracesOsmParPaquets(osmIds, new Set([...tracesOsm.keys()].map(Number)), (id, v) => { tracesOsm.set(String(id), v); noter(FG, String(id), v); });

    // 2. Les mesures (altitude IGN, communes), en parallèle.
    const idStable = idHache;   // provisoire : l'identifiant définitif est donné à l'acceptation (idsUniques)
    const aFaire = candidats.filter((c) => !mesures.has(cleDeMesure(c)));
    console.log(`${candidats.length} candidats, ${aFaire.length} à mesurer`);
    let passagers = 0;
    for (let i = 0; i < aFaire.length; i += parallele) {
      const lot = aFaire.slice(i, i + parallele);
      const r = await Promise.all(lot.map(async (c) => {
        if (c.source === "osm") {
          const t = tracesOsm.get(String(c.osm!.id));
          if (t === "super") return { refus: "super-relation (sentier en étapes)" };
          if (!t || t === "absent") return { refus: "tracé OSM absent" };
          c = { ...c, segments: t };
        }
        try { return await mesurer(c, idStable(c.cle)); } catch (e) { return { refus: `erreur (${(e as Error).message})` }; }
      }));
      lot.forEach((c, k) => {
        const v = r[k] as { ok?: Mesure; refus?: string };
        if (v.ok) v.ok.coords = alleger(v.ok.coords as LL[], 25, 200);
        mesures.set(cleDeMesure(c), v);
        if (!(v.refus && refusPassager(v.refus))) noter(FM, cleDeMesure(c), v);
      });
      passagers += r.filter((v) => (v as { refus?: string }).refus && refusPassager((v as { refus: string }).refus)).length;
      if (Math.floor(i / 200) !== Math.floor((i + parallele) / 200)) console.log(`  mesurés : ${Math.min(i + parallele, aFaire.length)}/${aFaire.length} (refus passagers, à refaire : ${passagers})`);
    }

    // 3. Les acceptés : pas déjà au catalogue (tracé contrôlé, sinon départ + longueur), pas
    //    doublon d'une source déjà retenue. Priorité : OSM, Métropole, IGN.
    // Le catalogue d'AUJOURD'HUI (un audit a pu être appliqué pendant l'import).
    const actuel = JSON.parse(readFileSync(SOURCE_DATA, "utf8")) as typeof catalogue;
    const tracesCatalogue = arg("--traces-catalogue");
    const grille = grilleDuCatalogue(actuel, tracesCatalogue && existsSync(tracesCatalogue) ? readFileSync(tracesCatalogue, "utf8") : "");
    const sans = actuel.filter((p) => !grille.contient(`cat-${p.osm_id}`)).length;
    if (sans) console.log(`⚠️ ${sans} parcours du catalogue sans tracé : leurs doublons ne se reconnaissent qu'au départ et à la longueur`);
    const ids = idsUniques(candidats.filter((c) => c.source !== "osm").map((c) => c.cle), actuel.map((p) => p.osm_id));
    const ordre = { osm: 0, metropole: 1, ouvert: 2, ign: 3 } as const;
    const acceptes: Mesure[] = [];
    const refus: Record<string, number> = {};
    // Les refus PAR JEU (attribution de la source ouverte, ou « osm », « ign »…), pour le rapport.
    const refusParJeu: Record<string, Record<string, number>> = {};
    let jeu = "";
    const compter = (k: string) => { refus[k] = (refus[k] ?? 0) + 1; const j = (refusParJeu[jeu] ??= {}); j[k] = (j[k] ?? 0) + 1; };
    for (const c of [...candidats].sort((a, b) => ordre[a.source] - ordre[b.source])) {
      jeu = c.attribution ?? c.source;
      const r = mesures.get(cleDeMesure(c));
      if (!r?.ok) { compter((r?.refus ?? "non mesuré").replace(/\(.*\)/, "").trim()); continue; }
      // Les filtres de source s'appliquent aussi aux candidats d'un cache plus ancien qu'eux.
      if (citeUnGr(c.nom)) { compter("nom citant un GR®/PR® (FFRandonnée)"); continue; }
      if (c.source === "ign" && !estCleabs(c.cle.replace(/^ign-/, ""))) { compter("identifiant IGN inattendu"); continue; }
      const non = refusDAjout(r.ok, c);
      if (non) { compter(non); continue; }
      // L'attribution d'une source ouverte est celle d'AUJOURD'HUI, pas celle mise en cache avec la
      // mesure (une date de mise à jour corrigée après la mesure ne doit pas rester fausse).
      const m = { ...r.ok, ...(c.source !== "osm" ? { osm_id: ids.get(c.cle)! } : {}), ...(c.source === "ouvert" ? { source: c.attribution, licence: c.licence } : {}) } as Mesure & { lat: number; lng: number; sport: string; osm_id: number };
      m.distance_km = distanceAffichee(m.distance_km, c);
      if (dejaAuCatalogue(m, aComparerAuDepart(c, actuel))) { compter("déjà au catalogue (départ et longueur)"); continue; }
      const d = grille.doublon(m.coords as LL[]);
      if (d) { compter(d.startsWith("cat-") ? "déjà au catalogue (même tracé)" : "doublon d'une autre source"); continue; }
      grille.ajouter(c.cle, m.coords as LL[]);
      // Une « boucle » qui repasse par son aller est un aller-retour (règle du 28/11/2026, appliquée
      // aussi aux mesures en cache, plus anciennes qu'elle).
      if (m.type_parcours === "Boucle" && estAllerRetour(m.coords as LL[])) m.type_parcours = "Aller-retour";
      // Les champs qui découlent du relief, par LA règle du catalogue (`champsDuRelief` : difficulté et
      // durée sur la plus grande de la montée et de la descente, version de la mesure), y compris pour
      // une mesure en cache plus ancienne que la règle ; l'attribution OSM dit d'où vient le relief.
      Object.assign(m, champsDuRelief(m, { dp: Number(m.denivele_positif_m), dm: Math.abs(Number(m.denivele_negatif_m)), min: Number(m.altitude_min_m), max: Number(m.altitude_max_m), pente: Number(m.pente_max_pct) }));
      m.source = sourceAvecRelief(m.source as string, m.osm_type as string);
      // Haute-Loire : le nom et le numéro du Département tels quels (condition 2 de l'accord du 07/12/2026).
      if (c.source === "ouvert" && !c.hauteLoire) m.nom = nomOuvert(String(m.nom), m.depart as string | null);
      if (c.hauteLoire) Object.assign(m, champsHauteLoire(c));
      acceptes.push(m);
    }
    const compte = (f: (m: Mesure) => string) => acceptes.reduce<Record<string, number>>((a, m) => { a[f(m)] = (a[f(m)] ?? 0) + 1; return a; }, {});
    const pres = (lat: number, lng: number) => acceptes.filter((m) => distanceKm([lng, lat], [m.lng as number, m.lat as number]) <= 30).length;
    console.log(JSON.stringify({ candidats: candidats.length, acceptes: acceptes.length,
      autourDe: { Rouen: pres(49.443, 1.099), Paris: pres(48.857, 2.352), Lille: pres(50.629, 3.057), Marseille: pres(43.296, 5.37), Lyon: pres(45.764, 4.836), Grenoble: pres(45.188, 5.724), Chamonix: pres(45.924, 6.869) },
      parSource: compte((m) => String(m.osm_type)), parSport: compte((m) => String(m.sport)), parRegion: compte((m) => String(m.region)), refus,
      exemples: acceptes.filter((_, i) => i % Math.max(1, Math.floor(acceptes.length / 20)) === 0).slice(0, 20).map((m) => `${m.nom} · ${m.sport} · ${m.distance_km} km · D+${m.denivele_positif_m} · ${m.depart}`) }, null, 1));

    // Le détail, pour le rapport (scripts/parcours-rapport-import.ts) : ce qui entrerait, et pourquoi le reste non.
    writeFileSync(path.join(CACHE, "rapport-import.json"), JSON.stringify({ acceptes: acceptes.map(({ coords, ...m }) => m), refusParJeu }));

    if (process.argv.includes("--ecrire")) {
      // Le tracé n'est GARDÉ que pour la Métropole (53 parcours). OSM se relit chez OSM, l'IGN chez
      // l'IGN (route /api/parcours/geometry, type « ign ») : 26 000 tracés embarqués pèseraient des
      // dizaines de Mo dans la fonction serveur.
      const ajout = acceptes.map(({ coords, ...m }) => (m.osm_type === "metropole"
        ? { ...m, coordinates: (coords as LL[]).map(([x, y]) => [Math.round(x * 1e5) / 1e5, Math.round(y * 1e5) / 1e5]) }
        : m));
      const relu = readFileSync(SOURCE_DATA, "utf8");
      if (relu.length !== debutCatalogue) console.log("  le catalogue a changé pendant l'import : fusion sur sa version d'aujourd'hui");
      const { catalogue: fusion, ecartes } = fusionner(JSON.parse(relu) as { osm_id: number }[], ajout as unknown as { osm_id: number }[]);
      arreterSiDepasse([{ quoi: "parcours ajoutés", n: fusion.length - actuel.length, max: seuil(process.argv, "--max-ajouts", 30000) }]);
      writeFileSync(SOURCE_DATA, JSON.stringify(fusion));
      // Les tracés COMPLETS des parcours ajoutés (sources ouvertes, et relations OSM telles qu'elles
      // ont été MESURÉES, même chaînage) : à AJOUTER aux tranches gardées par
      // scripts/parcours-traces-ajouter.ts. ⚠️ Pas parcours-traces-extraire.ts : il reconstruit toutes
      // les tranches depuis ses caches et viderait les tracés existants sans eux.
      const parCle = new Map(candidats.map((c) => [c.cle, c]));
      const fo = path.join(CACHE, "traces-ajouts.jsonl");
      writeFileSync(fo, acceptes.flatMap((m) => {
        if (m.osm_type === "ouvert") return [JSON.stringify({ id: m.osm_id, c: chainSegmentsMesure(parCle.get(String(m.cle_source))?.segments ?? []).coords })];
        if (m.osm_type === "relation") { const t = tracesOsm.get(String(m.osm_id)); return Array.isArray(t) ? [JSON.stringify({ id: m.osm_id, c: chainSegmentsMesure(t).coords })] : []; }
        return [];
      }).join("\n") + "\n");
      console.log(`écrit : ${SOURCE_DATA} (+${fusion.length - actuel.length}, ${ecartes} déjà là, total ${fusion.length})\n⚠️ puis « npx tsx scripts/parcours-traces-ajouter.ts ${fo} --ecrire » et « npx tsx scripts/parcours-compacter.ts » : la production lit le .min.json.gz et data/traces`);
    }
  })();
}
