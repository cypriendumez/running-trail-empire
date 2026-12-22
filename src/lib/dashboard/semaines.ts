/**
 * LE VOLUME PAR SEMAINE DE CALENDRIER — partagé par la carte « Volume » et sa page détaillée
 * (04/10/2026). Sorti de `BentoDashboard` pour que la page affiche les mêmes barres.
 */
import { isRun } from "@/lib/intervals/sport";
import { demonstratedWeeklyKm } from "@/lib/running/volume";
import { ageJours } from "./fenetre";

export type SeanceKm = { date: string; sport?: string | null; distance_km?: number | null };

export function computeWeeklyTrend(workouts: readonly SeanceKm[], weeks = 6,
  /** Jour civil de l'athlète (AAAA-MM-JJ) : celui du serveur, pas l'horloge de la machine. */
  aujourdhui?: string): { km: number; isCurrent: boolean }[] {
  return Array.from({ length: weeks }, (_, i) => {
    // i = 0 est la semaine la plus ANCIENNE ; la dernière est celle en cours.
    const recul = weeks - 1 - i;
    const km = workouts
      .filter((w) => {
        if (!isRun(w.sport)) return false;
        const age = ageJours(w.date, aujourdhui);
        if (age == null || age < 0) return false;
        return Math.floor(age / 7) === recul;
      })
      // Une distance aberrante (négative, NaN, infinie) ne pèse rien : « Infinity km » sinon.
      .reduce((s, w) => s + (Number.isFinite(w.distance_km) && (w.distance_km as number) > 0 ? (w.distance_km as number) : 0), 0);
    return { km, isCurrent: i === weeks - 1 };
  });
}

/**
 * Ce que la carte « Volume » reçoit : dix semaines de séances, trois colonnes. Elle compare la semaine en cours à la
 * médiane des huit précédentes (neuf semaines) ; les 40 dernières séances n'y suffisaient pas (22/12/2026).
 */
export function volumePourLaCarte(seances: readonly SeanceKm[], aujourdhui: string): { date: string; sport: string | null; distance_km: number | null }[] {
  return seances
    .filter((s) => { const age = ageJours(s.date, aujourdhui); return age != null && age >= 0 && age < 70; })
    .map((s) => ({ date: s.date, sport: s.sport ?? null, distance_km: s.distance_km ?? null }));
}

/** Le volume démontré (26 semaines) au jour de l'athlète : le même sur la carte et sur sa fiche. */
export function volumeDemontre(seances: readonly SeanceKm[], aujourdhui: string): number | null {
  return demonstratedWeeklyKm(
    seances.filter((w) => isRun(w.sport)).map((w) => ({ date: w.date, distance_km: w.distance_km ?? 0 })),
    Date.parse(`${aujourdhui}T12:00:00Z`));
}
