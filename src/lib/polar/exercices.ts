/**
 * UNE SÉANCE POLAR → UNE LIGNE `workouts`. Pur : testable sans réseau ni base.
 *
 * Ce que Polar donne (documentation AccessLink, `GET /v3/exercises`, relue le 24/12/2026) : heure de
 * départ LOCALE, durée ISO 8601, distance en MÈTRES, FC moyenne et maximale, sport, montre.
 * Ce qu'il ne donne PAS dans cette lecture : dénivelé, cadence, puissance, foulée. Ces colonnes
 * restent vides (« — » à l'écran) : rien n'est déduit ni inventé.
 *
 * ⚠️ `training_load` de Polar n'est PAS la charge (TSS) que Pacevo compare d'une séance à l'autre :
 * autre formule, autre échelle. Il n'est pas écrit dans `tss`.
 * ⚠️ Aucun champ n'est garanti par le schéma de Polar : tout se lit comme « peut manquer ».
 */
import { roleOf, sportOf } from "@/lib/intervals/sport";
import { nomAppareil, PREFIXE_POLAR } from "@/lib/intervals/workoutRow";

export type ExercicePolar = {
  id?: unknown; start_time?: unknown; start_time_utc_offset?: unknown; duration?: unknown; distance?: unknown; device?: unknown;
  heart_rate?: { average?: unknown; maximum?: unknown } | null;
  sport?: unknown; detailed_sport_info?: unknown;
};

/**
 * Les sports de Polar (annexe de la documentation, champ `detailed_sport_info`) vers la nomenclature
 * déjà classée par `sportOf` / `roleOf`. Ce qui n'y figure pas reste « other » : exclu du volume de
 * course, par prudence. La liste des valeurs de `sport` n'est PAS écrite dans la documentation : il
 * ne sert que de repli, avec la même table.
 */
const TYPES: Record<string, string> = {
  RUNNING: "Run", JOGGING: "Run", ROAD_RUNNING: "Run", CROSS_COUNTRY_RUNNING: "Run", ULTRARUNNING_RUNNING: "Run",
  DUATHLON_RUNNING: "Run", TRIATHLON_RUNNING: "Run",
  TRACK_AND_FIELD_RUNNING: "TrackRun", TREADMILL_RUNNING: "Treadmill",
  TRAIL_RUNNING: "TrailRun", OFFROADDUATHLON_RUNNING: "TrailRun", OFFROADTRIATHLON_RUNNING: "TrailRun",
  WALKING: "Walk", NORDIC_WALKING: "Walk", HIKING: "Hike",
  CYCLING: "Ride", ROAD_BIKING: "Ride", INDOOR_CYCLING: "VirtualRide", SPINNING: "VirtualRide", GRAVEL: "GravelRide",
  MOUNTAIN_BIKING: "MountainBikeRide", E_BIKE: "EBikeRide", DUATHLON_CYCLING: "Ride", TRIATHLON_CYCLING: "Ride",
  SWIMMING: "Swim", POOL_SWIMMING: "Swim", OPEN_WATER_SWIMMING: "OpenWaterSwim", TRIATHLON_SWIMMING: "OpenWaterSwim",
  // Hors course : sans eux, une séance de renforcement devenait « other » et le coach ne la voyait pas.
  STRENGTH_TRAINING: "WeightTraining", FUNCTIONAL_TRAINING: "WeightTraining", CIRCUIT_TRAINING: "WeightTraining",
  CORE: "WeightTraining", CROSS_TRAINING: "Crossfit", HIIT: "HighIntensityIntervalTraining",
  YOGA: "Yoga", PILATES: "Pilates", STRETCHING: "Stretching", MOBILITY_STATIC: "Stretching", MOBILITY_DYNAMIC: "Stretching",
  ROWING: "Rowing", INDOOR_ROWING: "VirtualRow", WATERSPORTS_KAYAKING: "Kayaking", WATERSPORTS_CANOEING: "Canoeing",
  "CROSS-COUNTRY_SKIING": "NordicSki", SKIING: "NordicSki",
  XC_SKIING_CLASSIC: "NordicSki", XC_SKIING_FREESTYLE: "NordicSki", DOWNHILL_SKIING: "AlpineSki", BACKCOUNTRY_SKIING: "BackcountrySki",
};

/** Le titre affiché : Polar ne donne aucun nom à une séance. */
const TITRES: Record<string, string> = {
  run: "Course à pied", bike: "Vélo", swim: "Natation", hike: "Randonnée", walk: "Marche",
};

export function typeDe(ex: ExercicePolar): string | null {
  for (const v of [ex.detailed_sport_info, ex.sport]) {
    if (typeof v === "string" && TYPES[v.trim().toUpperCase()]) return TYPES[v.trim().toUpperCase()];
  }
  return null;
}

/** Une durée ISO 8601 (`PT2H44M`, `PT45M12.5S`) en secondes, ou `null` si elle est illisible. */
export function secondesDe(duree: unknown): number | null {
  if (typeof duree !== "string") return null;
  const m = /^PT(?:(\d+(?:\.\d+)?)H)?(?:(\d+(?:\.\d+)?)M)?(?:(\d+(?:\.\d+)?)S)?$/.exec(duree.trim());
  if (!m || (m[1] === undefined && m[2] === undefined && m[3] === undefined)) return null;
  const s = Number(m[1] ?? 0) * 3600 + Number(m[2] ?? 0) * 60 + Number(m[3] ?? 0);
  return Number.isFinite(s) ? Math.round(s) : null;
}

const positif = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) && v > 0 ? v : null);

/** L'identifiant d'origine en base : préfixé, pour ne jamais croiser celui d'une autre source. */
export const PREFIXE_ID = PREFIXE_POLAR;

/**
 * Le contrat de Polar demande de citer Polar là où ses données s'affichent : l'en-tête d'une séance
 * montre `appareil`, qui porte donc toujours son nom, même quand Polar ne donne pas la montre.
 */
export function creditPolar(device: unknown): string {
  const nom = nomAppareil(device);
  if (!nom) return "Polar";
  return /polar/i.test(nom) ? nom : nomAppareil(`Polar ${nom}`) ?? "Polar";
}

/** Le départ en temps universel : heure locale moins le décalage (minutes). Sans décalage : inconnu. */
export function debutPolar(ex: ExercicePolar): string | null {
  const t = typeof ex.start_time === "string" ? Date.parse(`${ex.start_time}Z`) : NaN, d = ex.start_time_utc_offset;
  return Number.isFinite(t) && typeof d === "number" && Math.abs(d) <= 14 * 60 ? new Date(t - d * 60_000).toISOString() : null;
}

/**
 * La ligne à écrire, ou `null` quand la séance ne peut pas être rangée honnêtement : sans identifiant,
 * sans jour, ou sans durée (la colonne `duration_seconds` exige > 0 : on n'invente pas une seconde).
 */
export function ligneSeance(ex: ExercicePolar | null | undefined, userId: string): Record<string, unknown> | null {
  // Une case vide dans la liste de Polar faisait échouer la lecture entière (essai du 26/12/2026) : elle est écartée, les autres passent.
  if (ex == null || typeof ex !== "object") return null;
  const id = typeof ex.id === "string" && /^[A-Za-z0-9_-]{1,64}$/.test(ex.id) ? ex.id : null;
  const date = typeof ex.start_time === "string" ? /^(\d{4}-\d{2}-\d{2})T/.exec(ex.start_time)?.[1] ?? null : null;
  const duree = secondesDe(ex.duration);
  if (!id || !date || !duree || duree <= 0) return null;
  const type = typeDe(ex);
  const sport = sportOf(type);
  const km = positif(ex.distance) != null ? (positif(ex.distance) as number) / 1000 : null;
  const fcMoy = positif(ex.heart_rate?.average), fcMax = positif(ex.heart_rate?.maximum);
  const appareil = creditPolar(ex.device);
  return {
    user_id: userId,
    title: TITRES[sport] ?? "Séance Polar",
    type: roleOf(type),
    sport,
    date,
    external_id: `${PREFIXE_ID}${id}`,
    duration_seconds: duree,
    distance_km: km,
    avg_hr: fcMoy != null ? Math.round(fcMoy) : null,
    max_hr: fcMax != null ? Math.round(fcMax) : null,
    // L'allure n'a de sens que pour la course, et seulement avec une vraie distance.
    avg_pace_min_km: sport === "run" && km ? Math.min(999, Math.round((duree / 60 / km) * 100) / 100) : null,
    // ⚠️ Polar ne donne pas le dénivelé dans cette lecture, et la colonne vaut 0 PAR DÉFAUT en base :
    // omise, un trail de 800 m de D+ était rangé « 0 m », affiché comme une mesure. `null` = inconnu.
    elevation_gain_m: null,
    elevation_loss_m: null,
    appareil,
    debut: debutPolar(ex),
    source: "polar",
  };
}
