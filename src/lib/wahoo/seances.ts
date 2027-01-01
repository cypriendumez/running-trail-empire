/**
 * UNE SÉANCE WAHOO → UNE LIGNE `workouts`. Pur : testable sans réseau ni base. Ce qui manque reste vide.
 *
 * Tout vient du RÉSUMÉ de Wahoo. Le fichier FIT, qui contient le tracé GPS, n'est jamais téléchargé : le contrat
 * d'API interdit de garder les positions. Le nom donné par le coureur n'est pas gardé non plus.
 */
import { roleOf, sportOf } from "@/lib/intervals/sport";
import { PREFIXE_WAHOO } from "@/lib/intervals/workoutRow";
import { aujourdhui } from "@/lib/time/fuseau";
import { idWahoo } from "./oauth";

/** Les numéros de sport de la documentation. Inconnu ou ambigu (appareil de salle, multisport) : « other », hors volume de course. */
const TYPES: Record<number, string> = {
  0: "Ride", 1: "Run", 3: "TrackRun", 4: "TrailRun", 5: "Treadmill", 6: "Walk", 7: "Walk", 8: "Walk", 9: "Hike", 10: "Hike",
  11: "Ride", 12: "VirtualRide", 13: "MountainBikeRide", 14: "Ride", 15: "Ride", 16: "Ride", 20: "Elliptical", 21: "VirtualRide", 22: "VirtualRow", 23: "StairStepper",
  25: "Swim", 26: "OpenWaterSwim", 27: "Snowboard", 28: "AlpineSki", 29: "AlpineSki", 30: "NordicSki", 31: "InlineSkate", 32: "IceSkate", 33: "InlineSkate", 34: "Skateboard",
  35: "Sail", 36: "Windsurf", 37: "Canoeing", 38: "Kayaking", 39: "Rowing", 40: "Kitesurf", 41: "StandUpPaddling", 42: "Workout", 44: "StairStepper", 45: "Wheelchair",
  46: "Golf", 49: "VirtualRide", 56: "Walk", 61: "VirtualRide", 64: "EBikeRide", 66: "Yoga", 67: "Run", 68: "VirtualRide", 70: "Handcycle", 71: "VirtualRun",
};
/** Ni un sport ni un effort des jambes : moto, préparation mentale. */
const HORS_SPORT = new Set([17, 69]);
const TITRES: Record<string, string> = { run: "Course à pied", bike: "Vélo", swim: "Natation", hike: "Randonnée", walk: "Marche" };

/** Wahoo écrit ses décimaux en TEXTE (« 24909.71 »). Zéro ou absent : pas de capteur, donc pas de mesure. */
const positif = (v: unknown): number | null => {
  const n = typeof v === "number" ? v : typeof v === "string" && /^\d+(\.\d+)?$/.test(v.trim()) ? Number(v) : NaN;
  return Number.isFinite(n) && n > 0 ? n : null;
};
const arrondi = (n: number | null): number | null => (n == null ? null : Math.round(n));

const fuseauValable = (v: unknown): v is string => {
  if (typeof v !== "string" || !v) return false;
  try { new Intl.DateTimeFormat("fr", { timeZone: v }); return true; } catch { return false; }
};

export type SeanceWahoo = { id?: unknown; starts?: unknown; workout_type_id?: unknown; workout_summary?: Record<string, unknown> | null };

/** Terminée, et du sport ? Wahoo liste aussi les séances PRÉVUES : elles n'ont pas de résumé, et ne sont pas de l'entraînement fait. */
export const aGarder = (s: SeanceWahoo): boolean => !!s.workout_summary && typeof s.workout_summary === "object" && !HORS_SPORT.has(Number(s.workout_type_id));

/** `null` : sans identifiant, sans départ ou sans durée, on n'invente rien. */
export function ligneSeance(s: SeanceWahoo, userId: string, fuseau: string): Record<string, unknown> | null {
  const id = idWahoo(s.id), debut = Date.parse(String(s.starts ?? "")), r = s.workout_summary;
  if (!id || !Number.isFinite(debut) || !r) return null;
  // Le temps en mouvement ; `minutes` est la durée PRÉVUE, jamais utilisée.
  const duree = arrondi(positif(r.duration_active_accum) ?? positif(r.duration_total_accum));
  if (!duree) return null;
  const type = typeof s.workout_type_id === "number" ? TYPES[s.workout_type_id] ?? null : null, sport = sportOf(type);
  const metres = positif(r.distance_accum), km = metres != null ? metres / 1000 : null;
  return {
    user_id: userId,
    title: TITRES[sport] ?? "Séance Wahoo",
    type: roleOf(type),
    sport,
    date: aujourdhui(fuseauValable(r.time_zone) ? r.time_zone : fuseau, new Date(debut)),
    external_id: `${PREFIXE_WAHOO}${id}`,
    debut: new Date(debut).toISOString(),
    duration_seconds: duree,
    distance_km: km,
    avg_hr: arrondi(positif(r.heart_rate_avg)),
    avg_power_watts: arrondi(positif(r.power_avg)),
    avg_pace_min_km: sport === "run" && km ? Math.min(999, Math.round((duree / 60 / km) * 100) / 100) : null,
    elevation_gain_m: arrondi(positif(r.ascent_accum)),
    // Écrit même vide : la colonne vaut 0 par défaut, et la fiche affichait « − 0 m » jamais mesuré.
    elevation_loss_m: null,
    appareil: "Wahoo",
    source: "wahoo",
  };
}
