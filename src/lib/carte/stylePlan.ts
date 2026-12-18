import { STYLE_PLAN_URL } from "@/lib/courses/fondsCarte";

/**
 * LE STYLE DU PLAN, TÉLÉCHARGÉ UNE FOIS ET TÔT (15/12/2026).
 *
 * Cyprien : la Carte « met du temps à afficher la carte ». La carte ne peut naître qu'avec
 * son style, et ce style n'était demandé qu'APRÈS une cascade : le code de la page, puis
 * celui du constructeur, puis celui de la carte (MapLibre, ≈ 1 Mo), puis seulement le
 * style d'OpenFreeMap, puis — une fois la carte créée — la description des tuiles
 * (TileJSON), puis enfin les tuiles. Chaque étage attendait le précédent.
 *
 * Ici, deux choses :
 *   · le style et sa description de tuiles partent ENSEMBLE, dès que la page de la Carte
 *     s'évalue (`prechargerStylePlan`), en même temps que le code de MapLibre au lieu
 *     d'après lui ;
 *   · la description des tuiles est GLISSÉE dans le style (`incorporerTileJson`) : MapLibre
 *     n'a plus à la redemander après sa création — un aller-retour réseau de moins avant
 *     la première tuile.
 *
 * Ce module ne dépend PAS de MapLibre : il doit pouvoir partir avant lui.
 *
 * ⚠️ UN ÉCHEC N'EST PAS MÉMORISÉ : la prochaine carte retentera (et en attendant,
 * `CarteDirect` retombe sur OpenStreetMap). Un succès est gardé 30 minutes seulement :
 * OpenFreeMap publie ses tuiles sous un chemin daté (`/planet/20261214_…/`) qui change
 * chaque semaine — garder une vieille adresse des heures durant finirait sur des 404.
 */

/** La description des tuiles vectorielles que cite le style « Liberty ». */
export const TILEJSON_PLAN_URL = "https://tiles.openfreemap.org/planet";
const DUREE_MEMOIRE_MS = 30 * 60_000;

type Source = { type?: string; url?: string; tiles?: string[]; minzoom?: number; maxzoom?: number; bounds?: number[]; attribution?: string };
export type StyleBrut = { sources: Record<string, Source>; layers: { id: string; type: string }[] } & Record<string, unknown>;
type TileJson = { tiles?: unknown; minzoom?: unknown; maxzoom?: unknown; bounds?: unknown };

/**
 * Remplace, dans le style, la source qui pointe vers `TILEJSON_PLAN_URL` par ses tuiles.
 *
 * ⚠️ TOUT OU RIEN. On n'incorpore que si la description est complète : des adresses de
 * tuiles d'OpenFreeMap ET un `maxzoom` numérique. Sans `maxzoom`, MapLibre prendrait 22 par
 * défaut et demanderait des tuiles au zoom 15 qui n'existent pas (OpenFreeMap s'arrête à
 * 14) : la carte se viderait en zoomant, sans erreur. Dans le doute, le style garde son
 * `url` et MapLibre fait la demande lui-même, comme avant.
 */
export function incorporerTileJson<S extends StyleBrut>(style: S, tj: TileJson | null): S {
  if (!tj) return style;
  const tuiles = Array.isArray(tj.tiles) && tj.tiles.length > 0 && tj.tiles.every((t) => typeof t === "string" && t.startsWith("https://tiles.openfreemap.org/"))
    ? (tj.tiles as string[]) : null;
  const zMin = typeof tj.minzoom === "number" && Number.isFinite(tj.minzoom) ? tj.minzoom : 0;
  const zMax = typeof tj.maxzoom === "number" && Number.isFinite(tj.maxzoom) ? tj.maxzoom : null;
  if (!tuiles || zMax === null) return style;
  const bornes = Array.isArray(tj.bounds) && tj.bounds.length === 4 && tj.bounds.every((b) => typeof b === "number" && Number.isFinite(b))
    ? (tj.bounds as number[]) : undefined;
  let change = false;
  const sources: Record<string, Source> = {};
  for (const [id, s] of Object.entries(style.sources ?? {})) {
    if (s?.type === "vector" && s.url === TILEJSON_PLAN_URL) {
      const { url: _url, ...reste } = s; // eslint-disable-line @typescript-eslint/no-unused-vars
      sources[id] = { ...reste, tiles: tuiles, minzoom: zMin, maxzoom: zMax, ...(bornes ? { bounds: bornes } : {}) };
      change = true;
    } else sources[id] = s;
  }
  return change ? { ...style, sources } : style;
}

async function lireJson(f: typeof fetch, url: string): Promise<unknown | null> {
  try {
    const r = await f(url);
    if (!r.ok) return null;
    return await r.json();
  } catch {
    return null;
  }
}

/** Télécharge le style et sa description de tuiles EN PARALLÈLE. `null` = style indisponible. */
export async function telechargerStylePlan(f: typeof fetch = fetch): Promise<StyleBrut | null> {
  const [style, tj] = await Promise.all([lireJson(f, STYLE_PLAN_URL), lireJson(f, TILEJSON_PLAN_URL)]);
  const s = style as StyleBrut | null;
  if (!s || typeof s !== "object" || !s.sources || !Array.isArray(s.layers)) return null;
  return incorporerTileJson(s, tj as TileJson | null);
}

let memoire: { promesse: Promise<StyleBrut | null>; quand: number } | null = null;

/**
 * Le style brut (non repeint), partagé entre le préchargement et la carte : la carte
 * reprend la demande déjà partie au lieu d'en lancer une seconde. Toujours repeindre une
 * COPIE (`stylePacevo` copie) : l'objet est commun.
 */
export function styleBrutPlan(f: typeof fetch = fetch, maintenant = Date.now()): Promise<StyleBrut | null> {
  if (memoire && maintenant - memoire.quand < DUREE_MEMOIRE_MS) return memoire.promesse;
  const entree = { promesse: telechargerStylePlan(f), quand: maintenant };
  memoire = entree;
  void entree.promesse.then((s) => { if (!s && memoire === entree) memoire = null; });
  return entree.promesse;
}

/** Lance le téléchargement sans attendre (la page de la Carte l'appelle à son évaluation). */
export function prechargerStylePlan(): void {
  if (typeof window === "undefined") return;
  void styleBrutPlan();
}

/** Pour les tests : oublie le style gardé. */
export function oublierStylePlan(): void { memoire = null; }
