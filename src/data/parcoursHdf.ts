// ─────────────────────────────────────────────────────────────────────────────
//  Parcours France — types & helpers partagés
//  Source : data/dataset.json — VRAIS parcours d'OpenStreetMap (ODbL), toute la
//  France. Métadonnées en base ; la vraie géométrie GPS est chargée à la demande
//  via /api/parcours/geometry (au clic sur un parcours).
//  © les contributeurs OpenStreetMap.
// ─────────────────────────────────────────────────────────────────────────────

export type SportHdf = "Running" | "Trail" | "Randonnée" | "Vélo (Route)" | "VTT";
export type DiffHdf = "Facile" | "Moyen" | "Difficile";
export type TypeHdf = "Boucle" | "Aller simple" | "Aller-retour";

export interface ParcoursHdf {
  id: number;
  osm_id?: number;
  osm_type?: string;
  nom: string;
  sport: SportHdf;
  difficulte: DiffHdf;
  type_parcours: TypeHdf;
  distance_km: number;
  denivele_positif_m: number;
  denivele_negatif_m: number;
  temps_estime: string;
  calories_kcal: number;
  pente_mean: string;
  altitude_min_m: number;
  altitude_max_m: number;
  lat?: number;
  lng?: number;
  localisation: { departement: string; region: string };
  description: string;
  coordinates?: [number, number][]; // géométrie GPS [lng,lat] si déjà connue
  /** D'où vient le parcours (attribution exigée par sa licence) : « IGN, BD TOPO® (11/2026) »… */
  source?: string;
  licence?: string;
  /** À qui appartient l'itinéraire, quand sa licence exige de le citer (Haute-Loire : l'intercommunalité, accord du 07/12/2026). */
  proprietaire?: string;
  /** Une randonnée courte et plate, PRATICABLE EN COURANT (voir `praticableEnCourant`). */
  courable?: boolean;
}

/**
 * Une randonnée qu'on peut faire en courant, d'après ses MESURES : 2 à 21 km, moins de 20 m de
 * D+ par kilomètre. Cyprien, 28/11/2026 : « quand je vais à Lille il met aucun parcours de
 * running alors qu'il y a de beaux parcours au niveau de la citadelle » — « Autour de la
 * Citadelle » (5,4 km, plat) était une « Randonnée », invisible au filtre Running. Elle reste une
 * randonnée (affichée « praticable en courant »), on ne lui invente pas un balisage de course.
 */
export function praticableEnCourant(p: { sport: string; distance_km: number; denivele_positif_m: number; denivele_negatif_m?: number; nom?: string }): boolean {
  // Une VOIE VERTE est, par définition, réservée aux déplacements non motorisés — piétons compris
  // (code de la route, art. R110-2) : celles de Lille (canal de Roubaix, Deûle) se courent.
  const voieVerte = p.sport === "Vélo (Route)" && /voie verte|coul[ée]e verte/i.test(p.nom ?? "");
  // Un circuit NOMMÉ « VTT » est balisé pour le vélo tout-terrain, même rangé en randonnée par
  // l'IGN : « Vtt N°2 · Lillebonne » s'affichait « praticable en courant » (Cyprien, 28/11/2026).
  // Un circuit mixte (« Randonnée pédestre et VTT ») reste courable : il cite aussi la marche ou la course.
  // Mots entiers : « Barrandon » ne contient pas une randonnée ; « VTT12 », « VTTAE » restent des VTT, « Vttoz » non.
  if (/(?<![\p{L}\d])v\.?t\.?t(\d+|ae)?(?![\p{L}\d])/iu.test(p.nom ?? "")
    && !/(?<![\p{L}\d])(p[ée]destres?|marche|course|running|trail|rando(nn[ée]es?)?)(?![\p{L}\d])/iu.test(p.nom ?? "")) return false;
  // Plat dans LES DEUX SENS : un aller simple qui descend 400 m n'est pas plat (relecture du 28/11/2026).
  return (p.sport === "Randonnée" || voieVerte) && p.distance_km >= 2 && p.distance_km <= 21
    && (p.denivele_positif_m || 0) / p.distance_km < 20 && Math.abs(p.denivele_negatif_m || 0) / p.distance_km < 20;
}

export const SPORTS: SportHdf[] = ["Running", "Trail", "Randonnée", "Vélo (Route)", "VTT"];
/** Ce qui se fait à pied : le filtre « À pied », par défaut sur la carte d'une application de course. */
export const SPORTS_A_PIED: SportHdf[] = ["Running", "Trail", "Randonnée"];

/**
 * LE SPORT SOUS LEQUEL UN PARCOURS EST MONTRÉ ET CHARGÉ, selon le filtre actif.
 *
 * ⚠️ (06/12/2026, relecture) Les filtres « À pied » et « Running » gardent les voies vertes
 * praticables en courant (sport « Vélo (Route) », `courable`). Elles s'y affichaient en vélo
 * bleu et se chargeaient avec l'activité et l'allure du vélo. Sous ces filtres, elles sont
 * montrées, décrites et chargées en course. Sous « Tous » ou « Vélo », elles restent du vélo.
 */
export function sportAffiche(p: { sport: SportHdf; courable?: boolean }, filtre: string): SportHdf {
  return (filtre === "pied" || filtre === "Running") && p.courable && !SPORTS_A_PIED.includes(p.sport) ? "Running" : p.sport;
}
export const DIFFICULTES: DiffHdf[] = ["Facile", "Moyen", "Difficile"];
export const TYPES: TypeHdf[] = ["Boucle", "Aller simple", "Aller-retour"];

export const SPORT_META: Record<SportHdf, { label: string; emoji: string; color: string; chip: string }> = {
  "Running":      { label: "Running",   emoji: "🏃", color: "#f97316", chip: "bg-orange-100 text-orange-700" },
  "Trail":        { label: "Trail",     emoji: "🥾", color: "#16a34a", chip: "bg-emerald-100 text-emerald-700" },
  "Randonnée":    { label: "Randonnée", emoji: "🚶", color: "#14b8a6", chip: "bg-teal-100 text-teal-700" },
  "Vélo (Route)": { label: "Vélo",      emoji: "🚴", color: "#0ea5e9", chip: "bg-sky-100 text-sky-700" },
  "VTT":          { label: "VTT",       emoji: "🚵", color: "#d97706", chip: "bg-amber-100 text-amber-700" },
};

export const DIFF_META: Record<DiffHdf, { label: string; color: string }> = {
  "Facile":    { label: "Facile",    color: "#22c55e" },
  "Moyen":     { label: "Moyen",     color: "#3b82f6" },
  "Difficile": { label: "Difficile", color: "#ef4444" },
};

// Discipline du planificateur Trail Builder (clés stables, jamais traduites).
export type TrailActivity = "course" | "marche" | "trail" | "velo" | "vtt";
// Sport (valeur canonique des données) → activité du Trail Builder.
// Co-localisé avec les sports : le mapping ne dépend d'aucun libellé d'affichage,
// donc l'event « te:loadRoute » transporte directement l'activité (pas une chaîne FR à re-décoder).
export const SPORT_ACTIVITY: Record<SportHdf, TrailActivity> = {
  "Running":      "course",
  "Trail":        "trail",
  "Randonnée":    "marche",
  "Vélo (Route)": "velo",
  // VTT : sa propre activité depuis le 27/11/2026 (allure et dénivelé d'un VTT, pas d'un vélo de route).
  "VTT":          "vtt",
};

// ─── Position de repli (déterministe) si un parcours n'a ni lat/lng ni géométrie ─
const FRANCE_CENTER = { lat: 46.6, lng: 2.3 };
export function coordFor(p: { lat?: number; lng?: number }): { lat: number; lng: number } {
  if (typeof p.lat === "number" && typeof p.lng === "number") return { lat: p.lat, lng: p.lng };
  return FRANCE_CENTER;
}

// ─── Facettes (régions + départements présents) pour les filtres pilotés data ───
export interface Facets {
  regions: string[];
  deptsByRegion: Record<string, string[]>;
}
export function computeFacets(all: ParcoursHdf[]): Facets {
  const sets: Record<string, Set<string>> = {};
  for (const p of all) {
    const r = p.localisation?.region, d = p.localisation?.departement;
    if (!r) continue;
    (sets[r] ??= new Set()).add(d);
  }
  const regions = Object.keys(sets).sort((a, b) => a.localeCompare(b, "fr"));
  const deptsByRegion: Record<string, string[]> = {};
  for (const r of regions) {
    deptsByRegion[r] = [...sets[r]].filter((d) => d && d !== "—").sort((a, b) => a.localeCompare(b, "fr"));
  }
  return { regions, deptsByRegion };
}

// ─── Filtres / tri ───────────────────────────────────────────────────────────────
export type SortKey = "recommande" | "proche" | "distance-asc" | "distance-desc" | "denivele-desc" | "denivele-asc" | "alpha";

export interface ParcoursQuery {
  q?: string;
  sport?: string;
  difficulte?: string;
  type?: string;
  region?: string;
  departement?: string;
  distMax?: number;
  sort?: SortKey;
  near?: { lat: number; lng: number };   // tri « proche » : position de l'utilisateur
}

// Distance à vol d'oiseau (km) — pour le tri « Près de moi ».
function haversineKm(aLat: number, aLng: number, bLat: number, bLng: number): number {
  const R = 6371;
  const dLat = ((bLat - aLat) * Math.PI) / 180;
  const dLng = ((bLng - aLng) * Math.PI) / 180;
  const s = Math.sin(dLat / 2) ** 2 + Math.cos((aLat * Math.PI) / 180) * Math.cos((bLat * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(s), Math.sqrt(1 - s));
}

/** Minuscules, sans accents, tirets et apostrophes en espaces : « Villeneuve-d'Ascq » = « villeneuve d ascq ». */
export function normaliserRecherche(s: string): string {
  // « œ » et « æ » ne se décomposent pas : « coeur » doit trouver « Au Cœur de la Flandre ».
  return s.replace(/œ/g, "oe").replace(/Œ/g, "oe").replace(/æ/g, "ae").replace(/Æ/g, "ae").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[-'’_·]/g, " ").replace(/\s+/g, " ").trim();
}

/** Rayon autour d'une ville cherchée par son nom : la ville et sa proche banlieue. */
export const RAYON_VILLE_KM = 15;

// Commune de départ (normalisée) → département → somme des positions des parcours qui en partent.
type Somme = { lat: number; lng: number; n: number; region: string };
const INDEX_COMMUNES = new WeakMap<ParcoursHdf[], Map<string, Map<string, Somme>>>();
// Texte cherché de chaque parcours, normalisé une fois (la barre du haut interroge à chaque frappe).
const TEXTE_CHERCHE = new WeakMap<ParcoursHdf, string>();
function texteCherche(p: ParcoursHdf): string {
  let t = TEXTE_CHERCHE.get(p);
  if (t === undefined) {
    // La commune de départ et d'arrivée (description « Lille → Lille ») compte autant que le nom.
    t = normaliserRecherche(`${p.nom} ${p.localisation.departement} ${p.localisation.region} ${p.description ?? ""}`);
    TEXTE_CHERCHE.set(p, t);
  }
  return t;
}

/**
 * Le centre d'une ville cherchée par son nom : la moyenne des départs des parcours qui partent de
 * cette commune (dans le département qui en compte le plus, pour les homonymes). Cyprien,
 * 28/11/2026 : chercher « Lille » ne trouvait que « Vtt N°2 · Lillebonne », car la recherche ne
 * lisait ni la commune de départ ni les alentours ; « Autour de la Citadelle » part de Lille.
 */
export function centreDeVille(all: ParcoursHdf[], q: string, filtre: { departement?: string; region?: string } = {}): { lat: number; lng: number } | undefined {
  const cle = normaliserRecherche(q);
  if (cle.length < 3) return undefined;
  let index = INDEX_COMMUNES.get(all);
  if (!index) {
    index = new Map();
    for (const p of all) {
      const commune = normaliserRecherche((p.description ?? "").split(" → ")[0] ?? "");
      if (!commune || typeof p.lat !== "number" || typeof p.lng !== "number") continue;
      const parDept = index.get(commune) ?? new Map<string, Somme>();
      const d = parDept.get(p.localisation.departement) ?? { lat: 0, lng: 0, n: 0, region: p.localisation.region };
      d.lat += p.lat; d.lng += p.lng; d.n += 1;
      parDept.set(p.localisation.departement, d);
      index.set(commune, parDept);
    }
    INDEX_COMMUNES.set(all, index);
  }
  const parDept = index.get(cle);
  if (!parDept) return undefined;
  // Homonymes : le département ou la région choisis dans les filtres tranchent (« Bray » au filtre
  // Nord = Bray-Dunes, pas la Saône-et-Loire) ; sinon, le département qui en compte le plus.
  const dep = filtre.departement && filtre.departement !== "all" ? filtre.departement : undefined;
  const reg = filtre.region && filtre.region !== "all" ? filtre.region : undefined;
  const candidats = [...parDept.entries()].filter(([d, v]) => (!dep || d === dep) && (!reg || v.region === reg)).map(([, v]) => v);
  const plusFourni = candidats.sort((a, b) => b.n - a.n)[0];
  if (!plusFourni) return undefined;
  return { lat: plusFourni.lat / plusFourni.n, lng: plusFourni.lng / plusFourni.n };
}

export function filterAndSort(all: ParcoursHdf[], query: ParcoursQuery): ParcoursHdf[] {
  const q = normaliserRecherche(query.q ?? "");
  // Une ville cherchée par son nom : ses parcours ET ceux de sa proche banlieue, les plus proches d'abord.
  const ville = q ? centreDeVille(all, q, { departement: query.departement, region: query.region }) : undefined;
  let list = all.filter((p) => {
    // « Running » : les parcours de course ET les randonnées praticables en courant.
    // « pied » (06/12/2026, Cyprien : « je veux un parcours de running près de chez moi »,
    // la liste de la carte ouvrait sur des pistes cyclables) : tout ce qui se fait à pied,
    // plus les voies vertes praticables en courant. Le vélo et le VTT en sortent.
    if (query.sport === "pied") { if (!SPORTS_A_PIED.includes(p.sport) && !p.courable) return false; }
    else if (query.sport && query.sport !== "all" && p.sport !== query.sport && !(query.sport === "Running" && p.courable)) return false;
    if (query.difficulte && query.difficulte !== "all" && p.difficulte !== query.difficulte) return false;
    if (query.type && query.type !== "all" && p.type_parcours !== query.type) return false;
    if (query.region && query.region !== "all" && p.localisation.region !== query.region) return false;
    if (query.departement && query.departement !== "all" && p.localisation.departement !== query.departement) return false;
    // Une distance maximale absurde (négative, nulle, NaN : crash-test du 28/11/2026) n'est pas un filtre.
    if (typeof query.distMax === "number" && query.distMax > 0 && query.distMax < 100 && p.distance_km > 0 && p.distance_km > query.distMax) return false;
    if (q) {
      const hay = texteCherche(p);
      const autourDeLaVille = ville && typeof p.lat === "number" && typeof p.lng === "number"
        && haversineKm(ville.lat, ville.lng, p.lat, p.lng) <= RAYON_VILLE_KM;
      if (!hay.includes(q) && !autourDeLaVille) return false;
    }
    return true;
  });

  switch (query.sort) {
    case "distance-asc":  list = [...list].sort((a, b) => a.distance_km - b.distance_km); break;
    case "distance-desc": list = [...list].sort((a, b) => b.distance_km - a.distance_km); break;
    case "denivele-desc": list = [...list].sort((a, b) => (b.denivele_positif_m || 0) - (a.denivele_positif_m || 0)); break;
    case "denivele-asc":  list = [...list].sort((a, b) => (a.denivele_positif_m || 0) - (b.denivele_positif_m || 0)); break;
    case "proche": {
      // « Près de moi » : tri par distance à vol d'oiseau depuis la position de l'utilisateur.
      const n = query.near;
      if (n) {
        list = [...list].sort((a, b) => {
          const da = a.lat != null && a.lng != null ? haversineKm(n.lat, n.lng, a.lat, a.lng) : Infinity;
          const db = b.lat != null && b.lng != null ? haversineKm(n.lat, n.lng, b.lat, b.lng) : Infinity;
          return da - db;
        });
      }
      break;
    }
    case "alpha":         list = [...list].sort((a, b) => a.nom.localeCompare(b.nom, "fr")); break;
    default: {
      // recommande : ordre du dataset ; une ville cherchée range ses parcours du plus proche au plus
      // loin (« Lillebonne », trouvée par son nom, passe après Lille et sa banlieue).
      if (ville) {
        const d = (p: ParcoursHdf) => (typeof p.lat === "number" && typeof p.lng === "number" ? haversineKm(ville.lat, ville.lng, p.lat, p.lng) : Infinity);
        list = [...list].sort((a, b) => { const da = d(a), db = d(b); return da === db ? 0 : da - db; });
      }
      break;
    }
  }
  return list;
}
