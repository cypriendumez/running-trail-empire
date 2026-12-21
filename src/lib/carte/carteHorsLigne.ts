import { STYLE_PLAN_URL } from "@/lib/courses/fondsCarte";
import { TILEJSON_PLAN_URL } from "@/lib/carte/stylePlan";

/**
 * GARDER LA CARTE AUTOUR DE SOI, POUR LA VOIR SANS RÉSEAU (21/12/2026).
 *
 * Cyprien, hors connexion : « on voit pas la carte ». Le service worker ne gardait que les
 * morceaux de carte DÉJÀ affichés en ligne : un quartier jamais regardé restait vide. Comme
 * les « cartes hors ligne » de Strava, le coureur peut désormais télécharger, d'un geste, le
 * plan d'OpenFreeMap autour de sa position : le style, ses icônes, ses polices et les tuiles.
 *
 * ⚠️ LES CONDITIONS D'OPENFREEMAP (lues le 21/12/2026, https://openfreemap.org/tos/) autorisent
 * un téléchargement hors ligne À CES CONDITIONS, toutes tenues ici :
 *   · lancé par l'utilisateur (un bouton, jamais en tâche de fond) ;
 *   · au plus 3 000 tuiles et 50 Mo (`MAX_ADRESSES`, `MAX_OCTETS`, vérifiés par le worker, qui garde le cœur d'une zone trop lourde) ;
 *   · au plus 4 demandes à la fois (`EN_PARALLELE`) ;
 *   · une appli web n'a pas d'en-tête à poser : le navigateur envoie le Referer.
 *
 * Les tuiles vectorielles d'OpenFreeMap s'arrêtent au zoom 14 et MapLibre les agrandit au-delà :
 * 8 km autour de soi tiennent en ~200 tuiles : 21 Mo à Lille (mesuré le 21/12/2026), plus de 50 Mo au cœur de Paris.
 *
 * Ce module ne dépend ni de MapLibre ni du DOM : il se teste seul.
 */

export const RAYON_KM = 8;
export const ZOOM_MIN = 5;
/** Le dernier zoom des tuiles d'OpenFreeMap : au-delà, MapLibre agrandit celles du 14. */
export const ZOOM_MAX = 14;
export const MAX_ADRESSES = 3000;
export const MAX_OCTETS = 50 * 1024 * 1024;
export const EN_PARALLELE = 4;
/** Les polices dont le français a besoin : latin de base, latin étendu (œ), ponctuation (’ – …). */
export const PLAGES_GLYPHES = ["0-255", "256-511", "8192-8447"];
const ORIGINE = "https://tiles.openfreemap.org/";

export type Tuile = { z: number; x: number; y: number };

/** Les tuiles (schéma XYZ) qui couvrent un carré de `rayonKm` autour du point, du zoom `zMin` à `zMax`. */
export function tuilesAutour(lat: number, lng: number, rayonKm = RAYON_KM, zMin = ZOOM_MIN, zMax = ZOOM_MAX): Tuile[] {
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 85) return [];
  const dLat = rayonKm / 111.32;
  const dLng = rayonKm / (111.32 * Math.cos((lat * Math.PI) / 180));
  const versX = (lon: number, n: number) => Math.floor(((lon + 180) / 360) * n);
  const versY = (la: number, n: number) => {
    const r = (Math.max(-85, Math.min(85, la)) * Math.PI) / 180;
    return Math.floor(((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * n);
  };
  const tuiles: Tuile[] = [];
  for (let z = zMin; z <= zMax; z++) {
    const n = 2 ** z;
    const borne = (v: number) => Math.max(0, Math.min(n - 1, v));
    const x0 = borne(versX(lng - dLng, n)), x1 = borne(versX(lng + dLng, n));
    const y0 = borne(versY(lat + dLat, n)), y1 = borne(versY(lat - dLat, n));
    for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) tuiles.push({ z, x, y });
  }
  return tuiles;
}

/** Distance (km) du point au BORD le plus proche de la tuile (0 si le point est dedans). */
export function distanceTuileKm(t: Tuile, lat: number, lng: number): number {
  const n = 2 ** t.z;
  const lon = (x: number) => (x / n) * 360 - 180;
  const la = (y: number) => (Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / n))) * 180) / Math.PI;
  const dLng = Math.max(lon(t.x) - lng, 0, lng - lon(t.x + 1));
  const dLat = Math.max(lat - la(t.y), 0, la(t.y + 1) - lat);
  return Math.hypot(dLat * 111.32, dLng * 111.32 * Math.cos((lat * Math.PI) / 180));
}

/**
 * Le rayon (km, arrondi en dessous) entièrement couvert au zoom 14 quand seules les `gardees` premières
 * adresses ont été gardées : la distance de la première tuile du 14 laissée de côté. Toutes gardées : `RAYON_KM`.
 */
export function rayonGarde(adresses: string[], gardees: number, lat: number, lng: number): number {
  for (const a of adresses.slice(gardees)) {
    const m = a.match(/\/14\/(\d+)\/(\d+)\.pbf$/);
    if (m) return Math.floor(distanceTuileKm({ z: 14, x: Number(m[1]), y: Number(m[2]) }, lat, lng));
  }
  return RAYON_KM;
}

type StyleLu = { sprite?: unknown; glyphs?: unknown; layers?: { layout?: Record<string, unknown> }[] };
type TileJsonLu = { tiles?: unknown };

/** Toutes les listes de polices citées par les calques (`text-font`, littérale ou dans une expression). */
function polices(style: StyleLu): string[] {
  const vues = new Set<string>();
  const fouiller = (v: unknown) => {
    if (!Array.isArray(v)) return;
    if (v.length > 0 && v.every((x) => typeof x === "string") && !/^[a-z-]+$/.test(v[0] as string)) { vues.add((v as string[]).join(",")); return; }
    for (const x of v) fouiller(x);
  };
  for (const l of style.layers ?? []) fouiller(l.layout?.["text-font"]);
  return [...vues];
}

/**
 * Les adresses à garder pour voir le plan autour du point sans réseau, d'OpenFreeMap seulement.
 * `null` si le style ou la description des tuiles ne se lisent pas (rien à garder de sûr).
 */
export function adressesAGarder(style: StyleLu | null, tj: TileJsonLu | null, lat: number, lng: number): string[] | null {
  if (!style || !tj || !Array.isArray(tj.tiles) || typeof tj.tiles[0] !== "string") return null;
  const gabarit = tj.tiles[0] as string;
  if (!gabarit.startsWith(ORIGINE)) return null;
  const adresses = [STYLE_PLAN_URL, TILEJSON_PLAN_URL];
  for (const s of typeof style.sprite === "string" ? [style.sprite] : Array.isArray(style.sprite) ? style.sprite.map((x) => (x as { url?: string })?.url) : []) {
    if (typeof s === "string") for (const suffixe of [".json", ".png", "@2x.json", "@2x.png"]) adresses.push(s + suffixe);
  }
  if (typeof style.glyphs === "string") {
    for (const p of polices(style)) for (const r of PLAGES_GLYPHES) adresses.push(style.glyphs.replace("{fontstack}", encodeURIComponent(p)).replace("{range}", r));
  }
  // Du centre vers le bord : une zone trop lourde (Paris) garde son cœur, pas une bande au hasard.
  const tuiles = tuilesAutour(lat, lng).map((t) => ({ t, d: distanceTuileKm(t, lat, lng) })).sort((a, b) => a.d - b.d || a.t.z - b.t.z);
  for (const { t } of tuiles) adresses.push(gabarit.replace("{z}", String(t.z)).replace("{x}", String(t.x)).replace("{y}", String(t.y)));
  return [...new Set(adresses)].filter((a) => a.startsWith(ORIGINE)).slice(0, MAX_ADRESSES);
}

export type IssueGarde = "ok" | "borne" | "partiel" | "trop" | "sans-worker" | "sans-reseau" | "sans-style";
export type ResultatGarde = { issue: IssueGarde; rayonKm?: number };

/** Sans nouvelle du worker pendant ce temps (worker arrêté, remplacé), le bouton se débloque : « partiel ». */
export const SILENCE_MAX_MS = 60_000;

/**
 * L'ÉTAT DU TÉLÉCHARGEMENT VIT ICI, pas dans le bouton (@Maestro, 21/12/2026) : le tiroir qui le porte se démonte
 * quand on le ferme ; rouvert, il retrouve le % en cours, et un second appui rejoint le téléchargement en cours au
 * lieu d'en lancer un deuxième chez OpenFreeMap.
 */
let enCours: Promise<ResultatGarde> | null = null;
let partEnCours: number | null = null;
const abonnes = new Set<(part: number | null) => void>();
const annoncer = (p: number | null) => { partEnCours = p; for (const f of abonnes) f(p); };
export function partDuTelechargement(): number | null { return partEnCours; }
export function suivreTelechargement(f: (part: number | null) => void): () => void { abonnes.add(f); return () => { abonnes.delete(f); }; }

/**
 * Demande au service worker de garder la carte autour du point ; la progression (0 à 1) passe par
 * `suivreTelechargement`. La page lit le style et la description des tuiles (réseau) ; le worker télécharge et range,
 * 4 à la fois. Un appui pendant un téléchargement rejoint celui-ci.
 */
export function garderCarteAutour(lat: number, lng: number, f: typeof fetch = fetch): Promise<ResultatGarde> {
  if (enCours) return enCours;
  annoncer(0);
  enCours = lancer(lat, lng, f).finally(() => { enCours = null; annoncer(null); });
  return enCours;
}

async function lancer(lat: number, lng: number, f: typeof fetch): Promise<ResultatGarde> {
  const sw = typeof navigator !== "undefined" ? navigator.serviceWorker?.controller : null;
  if (!sw) return { issue: "sans-worker" };
  if (typeof navigator !== "undefined" && navigator.onLine === false) return { issue: "sans-reseau" };
  const lire = async (u: string) => { try { const r = await f(u, { cache: "no-store" }); return r.ok ? await r.json() : null; } catch { return null; } };
  const [style, tj] = await Promise.all([lire(STYLE_PLAN_URL), lire(TILEJSON_PLAN_URL)]);
  const adresses = adressesAGarder(style as StyleLu | null, tj as TileJsonLu | null, lat, lng);
  if (!adresses) return { issue: "sans-style" };
  return new Promise<ResultatGarde>((fini) => {
    const canal = new MessageChannel();
    let silence: ReturnType<typeof setTimeout>;
    const veiller = () => { clearTimeout(silence); silence = setTimeout(() => { canal.port1.close(); fini({ issue: "partiel" }); }, SILENCE_MAX_MS); };
    veiller();
    canal.port1.onmessageerror = () => { clearTimeout(silence); fini({ issue: "partiel" }); };
    canal.port1.onmessage = (e) => {
      veiller();
      const m = e.data as { part?: number; issue?: IssueGarde; gardees?: number } | null;
      if (typeof m?.part === "number") annoncer(m.part);
      if (m?.issue) { clearTimeout(silence); fini({ issue: m.issue, rayonKm: typeof m.gardees === "number" ? rayonGarde(adresses, m.gardees, lat, lng) : undefined }); }
    };
    sw.postMessage({ type: "garder-carte", adresses }, [canal.port2]);
  });
}

/**
 * Une carte gardée FINIE existe-t-elle encore ? (Le navigateur peut l'avoir effacée, la déconnexion aussi.) La marque
 * « finie » est écrite en dernier par le worker (public/sw.js, `CARTE_FINIE`) : sans elle, rien n'est servi.
 */
export const MARQUE_CARTE_FINIE = "https://pacevo.fr/__carte-gardee-finie";
export async function carteGardeeExiste(): Promise<boolean> {
  try {
    if (typeof caches === "undefined") return false;
    for (const n of await caches.keys()) {
      if (n.includes("-carte-gardee-") && (await (await caches.open(n)).match(MARQUE_CARTE_FINIE))) return true;
    }
  } catch { /* stockage refusé */ }
  return false;
}

/** Où la page note la date de la dernière carte gardée (jamais la position : elle dirait où l'on habite). */
export const CLE_CARTE_GARDEE = "pacevo_carte_gardee";
