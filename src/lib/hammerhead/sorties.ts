/**
 * UNE SORTIE HAMMERHEAD → UNE LIGNE `workouts`. Pur : testable sans réseau ni base. Ce qui manque reste vide.
 */
import { roleOf, sportOf } from "@/lib/intervals/sport";
import { PREFIXE_HAMMERHEAD } from "@/lib/intervals/workoutRow";
import { aujourdhui } from "@/lib/time/fuseau";
import type { ResumeFit } from "./fit";

/** Les types de la documentation. Un compteur Karoo n'enregistre que du vélo. */
const TYPES: Record<string, string> = {
  RIDE: "Ride", EBIKE: "EBikeRide", MOUNTAIN_BIKE: "MountainBikeRide", GRAVEL: "GravelRide", EMOUNTAIN_BIKE: "EMountainBikeRide", VELOMOBILE: "Velomobile",
};
const positif = (n: number | null): number | null => (n != null && n > 0 ? n : null);
const arrondi = (n: number | null): number | null => (n == null ? null : Math.round(n));

/** `null` : sans durée, on n'invente rien. Le jour vient de l'heure du compteur, sinon du fuseau du coureur. */
export function ligneSortie(id: string, activityType: unknown, r: ResumeFit, userId: string, fuseau: string): Record<string, unknown> | null {
  const duree = arrondi(positif(r.duree));
  if (!duree) return null;
  // Type inconnu : « other », exclu du volume de course comme le vélo.
  const type = TYPES[String(activityType ?? "").toUpperCase()] ?? null;
  const metres = positif(r.metres);
  return {
    user_id: userId,
    title: "Vélo",
    type: roleOf(type),
    sport: sportOf(type),
    date: r.decalage != null ? new Date((r.debut + r.decalage) * 1000).toISOString().slice(0, 10) : aujourdhui(fuseau, new Date(r.debut * 1000)),
    external_id: `${PREFIXE_HAMMERHEAD}${id}`,
    debut: new Date(r.debut * 1000).toISOString(),
    duration_seconds: duree,
    distance_km: metres != null ? metres / 1000 : null,
    avg_hr: arrondi(positif(r.fcMoy)),
    max_hr: arrondi(positif(r.fcMax)),
    avg_power_watts: arrondi(positif(r.wattsMoy)),
    max_power_watts: arrondi(positif(r.wattsMax)),
    // L'allure au kilomètre n'a pas de sens à vélo.
    avg_pace_min_km: null,
    // Zéro est une vraie mesure (piste) ; absent reste inconnu.
    elevation_gain_m: arrondi(r.montee),
    elevation_loss_m: arrondi(r.descente),
    appareil: "Hammerhead",
    source: "hammerhead",
  };
}
