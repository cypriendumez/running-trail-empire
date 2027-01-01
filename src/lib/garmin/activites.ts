/**
 * UNE ACTIVITÉ GARMIN → UNE LIGNE `workouts`. Pur : testable sans réseau ni base.
 * Aucun champ n'est supposé présent ; ce qui manque reste vide, rien n'est déduit ni inventé.
 */
import { roleOf, sportOf } from "@/lib/intervals/sport";
import { nomAppareil, PREFIXE_GARMIN } from "@/lib/intervals/workoutRow";

export type ActiviteGarmin = Record<string, unknown>;

/** Les types de Garmin vers la nomenclature déjà classée par `sportOf` / `roleOf`. Inconnu : « other », exclu du volume de course. */
const TYPES: Record<string, string> = {
  RUNNING: "Run", INDOOR_RUNNING: "Treadmill", STREET_RUNNING: "Run", TRACK_RUNNING: "TrackRun", TREADMILL_RUNNING: "Treadmill",
  TRAIL_RUNNING: "TrailRun", ULTRA_RUN: "TrailRun", OBSTACLE_RUN: "Run", VIRTUAL_RUN: "VirtualRun",
  CYCLING: "Ride", BMX: "Ride", CYCLOCROSS: "Ride", ROAD_BIKING: "Ride", TRACK_CYCLING: "Ride", RECUMBENT_CYCLING: "Ride",
  GRAVEL_CYCLING: "GravelRide", INDOOR_CYCLING: "VirtualRide", VIRTUAL_RIDE: "VirtualRide", HANDCYCLING: "Handcycle", INDOOR_HANDCYCLING: "Handcycle",
  MOUNTAIN_BIKING: "MountainBikeRide", DOWNHILL_BIKING: "MountainBikeRide", ENDURO_MTB: "MountainBikeRide",
  E_BIKE_FITNESS: "EBikeRide", E_BIKE_MOUNTAIN: "EMountainBikeRide", E_ENDURO_MTB: "EMountainBikeRide",
  SWIMMING: "Swim", LAP_SWIMMING: "Swim", OPEN_WATER_SWIMMING: "OpenWaterSwim",
  WALKING: "Walk", CASUAL_WALKING: "Walk", SPEED_WALKING: "Walk", HIKING: "Hike", RUCKING: "Hike",
  STRENGTH_TRAINING: "WeightTraining", HIIT: "HighIntensityIntervalTraining", BOULDERING: "RockClimbing", INDOOR_CLIMBING: "RockClimbing",
  ELLIPTICAL: "Elliptical", STAIR_CLIMBING: "StairStepper", INDOOR_ROWING: "VirtualRow",
  YOGA: "Yoga", PILATES: "Pilates", MOBILITY: "Stretching", MEDITATION: "Meditation",
  BACKCOUNTRY_SKIING: "BackcountrySki", CROSS_COUNTRY_SKIING_WS: "NordicSki", SKATE_SKIING_WS: "NordicSki", CROSS_COUNTRY_INDOOR_SKIING: "NordicSki",
  RESORT_SKIING: "AlpineSki", SNOWBOARDING_WS: "Snowboard", BACKCOUNTRY_SNOWBOARDING: "Snowboard", SNOW_SHOE_WS: "Snowshoe", SKATING_WS: "IceSkate",
};
const TITRES: Record<string, string> = { run: "Course à pied", bike: "Vélo", swim: "Natation", hike: "Randonnée", walk: "Marche" };

export const typeDe = (a: ActiviteGarmin): string | null => TYPES[String(a.activityType ?? "").trim().toUpperCase()] ?? null;

const nombre = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
const positif = (v: unknown): number | null => { const n = nombre(v); return n != null && n > 0 ? n : null; };
const arrondi = (n: number | null): number | null => (n == null ? null : Math.round(n));

/** Garmin demande que la source soit citée là où ses données s'affichent : `appareil` porte toujours son nom. */
export function creditGarmin(appareil: unknown): string {
  const nom = nomAppareil(appareil);
  if (!nom || /^unknown$/i.test(nom)) return "Garmin";
  return /garmin/i.test(nom) ? nom : nomAppareil(`Garmin ${nom}`) ?? "Garmin";
}

/**
 * La ligne à écrire, ou `null` : sans identifiant, sans jour ou sans durée, on n'invente rien.
 * Un multisport (triathlon) arrive en UNE activité parente ET ses parties : on ne garde que les parties,
 * sinon la course du triathlon compterait deux fois.
 */
export function ligneActivite(a: ActiviteGarmin, userId: string): Record<string, unknown> | null {
  if (a.isParent === true) return null;
  const id = typeof a.summaryId === "string" && /^[A-Za-z0-9_-]{1,64}$/.test(a.summaryId) ? a.summaryId : null;
  const debut = positif(a.startTimeInSeconds), decalage = nombre(a.startTimeOffsetInSeconds);
  const duree = arrondi(positif(a.durationInSeconds));
  // Sans décalage, le jour LOCAL est inconnu : une sortie de 0 h 30 serait rangée la veille.
  if (!id || debut == null || decalage == null || Math.abs(decalage) > 86_400 || !duree) return null;
  const type = typeDe(a), sport = sportOf(type);
  const metres = positif(a.distanceInMeters), km = metres != null ? metres / 1000 : null;
  return {
    user_id: userId,
    title: TITRES[sport] ?? "Séance Garmin",
    type: roleOf(type),
    sport,
    date: new Date((debut + decalage) * 1000).toISOString().slice(0, 10),
    external_id: `${PREFIXE_GARMIN}${id}`,
    // L'heure de départ dit si deux appareils ont suivi la même sortie (`rangerSeances`).
    debut: new Date(debut * 1000).toISOString(),
    duration_seconds: duree,
    distance_km: km,
    avg_hr: arrondi(positif(a.averageHeartRateInBeatsPerMinute)),
    max_hr: arrondi(positif(a.maxHeartRateInBeatsPerMinute)),
    avg_pace_min_km: sport === "run" && km ? Math.min(999, Math.round((duree / 60 / km) * 100) / 100) : null,
    // Déjà en pas par minute chez Garmin : pas de doublement, contrairement à intervals.icu.
    avg_cadence_spm: sport === "run" ? arrondi(positif(a.averageRunCadenceInStepsPerMinute)) : null,
    // Zéro est une vraie mesure (piste) ; absent reste inconnu.
    elevation_gain_m: arrondi(nombre(a.totalElevationGainInMeters)),
    elevation_loss_m: arrondi(nombre(a.totalElevationLossInMeters)),
    appareil: creditGarmin(a.deviceName),
    source: "garmin",
  };
}
