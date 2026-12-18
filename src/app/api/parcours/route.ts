export const dynamic = "force-dynamic";
export const runtime = "nodejs";

import { reparerNom } from "@/lib/parcours/noms";
import { NextRequest, NextResponse } from "next/server";
import fs from "fs";
import path from "path";
import { gunzipSync } from "zlib";
import { filterAndSort, computeFacets, praticableEnCourant, type ParcoursHdf, type SortKey, type Facets, type SportHdf, type DiffHdf, type TypeHdf } from "@/data/parcoursHdf";
import { arrondiPosition } from "@/lib/geo/arrondi";
import { HL_LICENCE, estFicheHL, appliquerEtats, type EtatLu } from "@/lib/parcours/hauteLoire";
import { etatsHauteLoire } from "@/lib/parcours/etatHauteLoire";

// VRAIS parcours France (OpenStreetMap / ODbL). Lu une fois puis gardé en mémoire.
let CACHE: ParcoursHdf[] | null = null;
let FACETS: Facets | null = null;
/** Haute-Loire : `cle_source` → identifiant, pour appliquer l'état relu chaque semaine chez le Département. */
let IDS_HL = new Map<string, number>();
/** La liste vue par le coureur pour un état relu donné (recalculée seulement quand l'état change). */
let VUE: { etats: Map<string, EtatLu>; items: ParcoursHdf[] } | null = null;

// Priorité aux parcours CERTIFIÉS par le crawl (~15 000 vérifiés : vraie distance/D+/difficulté/nom) ;
// repli sur la liste brute si le fichier certifié est absent.
const CANDIDATES: { file: string; certified: boolean }[] = [
  // ⚠️ EN PRODUCTION, SEUL LE .gz EXISTE (22/09/2026) : 1,1 Mo au lieu des 36 Mo du
  // dossier `data/` que le traceur embarquait dans la fonction serveur — 7,4 s de
  // démarrage à froid mesurées. Il est produit par `scripts/parcours-compacter.ts` et
  // ne contient que les champs lus par `mapCertified`. Les JSON complets restent pour
  // le développement et les outils, exclus du traçage (next.config.ts).
  { file: "parcours_certifies.min.json.gz", certified: true },
  { file: "parcours_certifies.json", certified: true },
  { file: "dataset_france.json", certified: false },
  { file: "dataset.json", certified: false },
];

// Entrée du fichier certifié → forme ParcoursHdf attendue par l'app (localisation, pente_mean, id…).
type RawCertified = {
  osm_id?: number; osm_type?: string; nom?: string; sport?: string; difficulte?: string; type_parcours?: string;
  distance_km?: number; denivele_positif_m?: number; denivele_negatif_m?: number; temps_estime?: string;
  calories_kcal?: number; pente_max_pct?: number; altitude_min_m?: number; altitude_max_m?: number;
  lat?: number; lng?: number; region?: string; departements?: string[] | string; depart?: string; arrivee?: string;
  /** Tracé embarqué : parcours d'une source NON OSM (IGN, Métropole), qu'on ne peut pas relire chez OSM. */
  coordinates?: [number, number][]; source?: string; licence?: string;
  /** Haute-Loire (accord du 07/12/2026) : propriétaire cité, et de quoi relire les mises à jour du Département. */
  proprietaire?: string; cle_source?: string; maj_source?: string; empreinte_source?: string;
};
function mapCertified(p: RawCertified): ParcoursHdf {
  return {
    id: Number(p.osm_id) || 0,
    osm_id: p.osm_id, osm_type: p.osm_type,
    // Filet : un nom abîmé venu d'OpenStreetMap (« Circuit de à ») est réparé à la lecture,
    // même si une prochaine collecte le réintroduit (lib/parcours/noms).
    // Sauf les itinéraires de la Haute-Loire : leur nom et leur numéro restent ceux du Département (accord du 07/12/2026).
    nom: p.licence === HL_LICENCE ? (p.nom ?? "") : reparerNom({ nom: p.nom ?? "", depart: p.depart, arrivee: p.arrivee }),
    sport: (p.sport ?? "Trail") as SportHdf,
    difficulte: (p.difficulte ?? "Moyen") as DiffHdf,
    type_parcours: (p.type_parcours ?? "Boucle") as TypeHdf,
    distance_km: p.distance_km ?? 0,
    denivele_positif_m: p.denivele_positif_m ?? 0,
    denivele_negatif_m: p.denivele_negatif_m ?? 0,
    temps_estime: p.temps_estime ?? "",
    calories_kcal: p.calories_kcal ?? 0,
    pente_mean: p.pente_max_pct != null ? `${p.pente_max_pct}%` : "",
    altitude_min_m: p.altitude_min_m ?? 0,
    altitude_max_m: p.altitude_max_m ?? 0,
    lat: p.lat, lng: p.lng,
    localisation: { region: p.region ?? "", departement: Array.isArray(p.departements) ? (p.departements[0] ?? "") : (p.departements ?? "") },
    // « None » : le None de Python, sérialisé tel quel par le crawl — pas une arrivée.
    description: [p.depart, p.arrivee].filter((v) => v && v !== "None").join(" → "),
    ...(Array.isArray(p.coordinates) && p.coordinates.length > 1 ? { coordinates: p.coordinates } : {}),
    ...(p.source ? { source: p.source, licence: p.licence } : {}),
    ...(p.proprietaire ? { proprietaire: p.proprietaire } : {}),
    ...(praticableEnCourant({ sport: p.sport ?? "", distance_km: p.distance_km ?? 0, denivele_positif_m: p.denivele_positif_m ?? 0, denivele_negatif_m: p.denivele_negatif_m ?? 0, nom: p.nom }) ? { courable: true } : {}),
  };
}

function load(): ParcoursHdf[] {
  if (CACHE) return CACHE;
  for (const c of CANDIDATES) {
    const file = path.join(process.cwd(), "data", c.file);
    try {
      if (fs.existsSync(file)) {
        const raw = JSON.parse(file.endsWith(".gz") ? gunzipSync(fs.readFileSync(file)).toString("utf-8") : fs.readFileSync(file, "utf-8"));
        CACHE = c.certified ? (raw as RawCertified[]).map(mapCertified) : (raw as ParcoursHdf[]);
        IDS_HL = new Map(c.certified ? (raw as RawCertified[]).filter(estFicheHL).map((p) => [p.cle_source!, Number(p.osm_id)]) : []);
        FACETS = computeFacets(CACHE);
        return CACHE;
      }
    } catch {
      /* fichier illisible → on tente le suivant */
    }
  }
  CACHE = [];
  FACETS = { regions: [], deptsByRegion: {} };
  return CACHE;
}

export async function GET(req: NextRequest) {
  const all = load();
  if (all.length === 0) {
    return NextResponse.json(
      { error: "Dataset introuvable. Lancez la collecte (node collecte_france.js).", items: [], total: 0, page: 1, pageSize: 0, totalPages: 0, facets: { regions: [], deptsByRegion: {} } },
      { status: 503 },
    );
  }

  // Accord du Département de la Haute-Loire (07/12/2026) : un itinéraire impraticable, retiré, dépublié ou dont une
  // nouvelle version attend d'être reprise n'est pas proposé ; un nom changé par le Département est repris.
  // État illisible : `null`, la liste s'affiche comme avant (journalisé dans etatsHauteLoire).
  const etats = IDS_HL.size ? await etatsHauteLoire() : null;
  if (etats && VUE?.etats !== etats) VUE = { etats, items: appliquerEtats(all, IDS_HL, etats) };
  const vue = etats && VUE ? VUE.items : all;

  const sp = req.nextUrl.searchParams;
  const distMaxRaw = sp.get("distMax");
  // near=lat,lng → tri « Près de moi » (position approximative, jamais stockée).
  const nearRaw = (sp.get("near") ?? "").split(",").map(Number);
  // Une position impossible (latitude 95, crash-test du 27/11/2026) n'ordonne rien : ignorée.
  const near = nearRaw.length === 2 && isFinite(nearRaw[0]) && isFinite(nearRaw[1]) && Math.abs(nearRaw[0]) <= 90 && Math.abs(nearRaw[1]) <= 180
    ? { lat: arrondiPosition(nearRaw[0]), lng: arrondiPosition(nearRaw[1]) } : undefined;
  const filtered = filterAndSort(vue, {
    q: sp.get("q") ?? undefined,
    sport: sp.get("sport") ?? undefined,
    difficulte: sp.get("difficulte") ?? undefined,
    type: sp.get("type") ?? undefined,
    region: sp.get("region") ?? undefined,
    departement: sp.get("departement") ?? undefined,
    distMax: distMaxRaw ? Number(distMaxRaw) : undefined,
    sort: (sp.get("sort") as SortKey) ?? undefined,
    near,
  });

  const pageSize = Math.min(60, Math.max(1, Number(sp.get("pageSize")) || 12));
  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const page = Math.min(totalPages, Math.max(1, Number(sp.get("page")) || 1));
  const start = (page - 1) * pageSize;
  const items = filtered.slice(start, start + pageSize);

  return NextResponse.json({
    items,
    total: filtered.length,
    page,
    pageSize,
    totalPages,
    facets: FACETS ?? { regions: [], deptsByRegion: {} },
  });
}
