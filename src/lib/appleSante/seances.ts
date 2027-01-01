/**
 * UNE SÉANCE D'APPLE SANTÉ OU DE HEALTH CONNECT → UNE LIGNE `workouts` (01/01/2027). Pur : testable sans iPhone ni base.
 *
 * Le module natif (`AppleSante.swift`, `HealthConnect.kt`) envoie ce que le téléphone contient, rien de plus : une
 * mesure absente reste `null`. La demande vient du téléphone, donc d'un client : tout est revérifié ici.
 */
import { tempsCommun } from "@/lib/enregistrer/dejaMontre";
import { roleOf, sportOf } from "@/lib/intervals/sport";
import { nomAppareil } from "@/lib/intervals/workoutRow";
import { APPLE, type Origine } from "./origines";

export const MAX_SEANCES = 300;
const JOUR_MS = 86_400_000;

const TYPES: Record<string, string> = {
  course: "Run", marche: "Walk", randonnee: "Hike", velo: "Ride", natation: "Swim", renforcement: "WeightTraining",
  hiit: "HighIntensityIntervalTraining", yoga: "Yoga", pilates: "Pilates", etirements: "Stretching",
  rameur: "Rowing", elliptique: "Elliptical", skiFond: "NordicSki", skiAlpin: "AlpineSki",
};
const INTERIEUR: Record<string, string> = { course: "Treadmill", velo: "VirtualRide", rameur: "VirtualRow" };
const TITRES: Record<string, string> = { run: "Course à pied", bike: "Vélo", swim: "Natation", hike: "Randonnée", walk: "Marche" };

export type SeanceSante = { ligne: Record<string, unknown>; id: string; debut: number; secondes: number; km: number | null; deLaMontre: boolean };

const entre = (v: unknown, min: number, max: number): number | null => (typeof v === "number" && Number.isFinite(v) && v >= min && v <= max ? v : null);

/** La séance lisible, ou `null` : sans identifiant, sans jour, sans départ ou sans durée, elle n'est pas rangée. */
export function lireSeance(brut: unknown, userId: string, maintenant: number, origine: Origine = APPLE): SeanceSante | null {
  if (!brut || typeof brut !== "object") return null;
  const s = brut as Record<string, unknown>;
  const id = typeof s.id === "string" && /^[0-9A-Fa-f-]{36}$/.test(s.id) ? s.id.toLowerCase() : null;
  const debut = typeof s.debut === "string" ? Date.parse(s.debut) : NaN;
  const jour = typeof s.jour === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s.jour) ? s.jour : null;
  const secondes = Math.round(entre(s.secondes, 1, 4 * 86_400) ?? 0);
  if (!id || !jour || !secondes || !Number.isFinite(debut) || debut > maintenant || debut < maintenant - 370 * JOUR_MS) return null;
  // Le jour local s'écarte au plus d'un jour du jour universel.
  const ecart = Date.parse(`${jour}T12:00:00Z`) - debut;
  if (!(Math.abs(ecart) <= 1.1 * JOUR_MS)) return null;
  const nom = typeof s.sport === "string" ? s.sport : "";
  const type = (s.interieur === true ? INTERIEUR[nom] : undefined) ?? TYPES[nom] ?? null;
  const sport = sportOf(type);
  const metres = entre(s.metres, 1, 1_000_000), km = metres == null ? null : metres / 1000;
  const moyenne = entre(s.fcMoyenne, 25, 250), maximale = entre(s.fcMax, 25, 250), montee = entre(s.montee, 0, 20_000);
  return {
    id, debut, secondes, km, deLaMontre: typeof s.source === "string" && origine.deLaMontre(s.source),
    ligne: {
      user_id: userId, title: TITRES[sport] ?? "Séance", type: roleOf(type), sport, date: jour,
      external_id: `${origine.prefixe}${id}`, duration_seconds: secondes, distance_km: km,
      avg_hr: moyenne == null ? null : Math.round(moyenne), max_hr: maximale == null ? null : Math.round(maximale),
      avg_pace_min_km: sport === "run" && km ? Math.min(999, Math.round((secondes / 60 / km) * 100) / 100) : null,
      // La colonne vaut 0 PAR DÉFAUT en base : omise, un dénivelé inconnu s'afficherait « 0 m ».
      elevation_gain_m: montee == null ? null : Math.round(montee), elevation_loss_m: null,
      appareil: nomAppareil(s.appareil), debut: new Date(debut).toISOString(), source: origine.source,
    },
  };
}

type Creneau = { debut: number; secondes: number; km: number | null };
export type DejaRangee = Creneau & { externalId: string };

/** La règle commune (`tempsCommun`) : même heure ET même distance, sinon même durée. Une marche de 5 min lancée pendant
 *  une course de 16 km n'est pas cette course. Le sport n'est pas comparé : deux applis classent un trail autrement. */
const memeSortie = (a: Creneau, b: Creneau): boolean => {
  const c = (x: Creneau) => ({ debut: new Date(x.debut).toISOString(), duration_seconds: x.secondes, distance_km: x.km });
  return Number.isFinite(a.debut) && Number.isFinite(b.debut) && (tempsCommun(c(a), c(b)) ?? 0) > 0;
};

/**
 * Santé garde la même sortie autant de fois qu'il y a d'applis qui l'écrivent (la montre, Strava, Garmin Connect…).
 * On garde d'abord celle DÉJÀ rangée, même absente de cette lecture (sinon l'arrivée tardive d'une jumelle la
 * compterait deux fois), puis celle qui a une distance (un « renfo » lancé par erreur n'efface pas 12 km), puis celle de la montre.
 */
export function sansJumelles(seances: SeanceSante[], rangees: DejaRangee[]): SeanceSante[] {
  const connues = new Set(rangees.map((r) => r.externalId)), lues = new Set(seances.map((s) => String(s.ligne.external_id)));
  const prises: Creneau[] = rangees.filter((r) => !lues.has(r.externalId));
  const rang = (s: SeanceSante) => (connues.has(String(s.ligne.external_id)) ? 0 : 4) + (s.ligne.distance_km == null ? 2 : 0) + (s.deLaMontre ? 0 : 1);
  const gardees: SeanceSante[] = [];
  for (const s of [...seances].sort((a, b) => rang(a) - rang(b) || a.debut - b.debut || a.id.localeCompare(b.id))) {
    if (prises.some((g) => memeSortie(g, s))) continue;
    gardees.push(s); prises.push(s);
  }
  return gardees;
}
