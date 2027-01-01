/**
 * LE RÉCAPITULATIF D'UNE ANNÉE (24/12/2026) : tout se calcule À LA LECTURE sur les séances réelles de l'année,
 * avec les règles de la Vitrine (`lib/trophies/compute`) : un chrono n'existe que si une sortie a vraiment
 * couvert la distance, une semaine va du lundi au dimanche, et seule la course à pied compte dans les
 * kilomètres. Ce qui manque n'est pas remplacé : la ligne ne s'affiche pas.
 */
import type { Lang } from "@/lib/i18n/base";
import { bestVolume, chronoRecords, isRunLike, longestStreak, personalRecords, type Trophy, type TrophyWorkout } from "@/lib/trophies/compute";

export type SeanceAnnee = TrophyWorkout & { lieu?: string | null };

export type BilanAnnee = {
  annee: number;
  /** Aucune sortie de course dans l'année : la page le dit au lieu d'aligner des zéros. */
  vide: boolean;
  km: number;
  sorties: number;
  /** Temps de course, en secondes ; `null` si aucune sortie ne porte de durée. */
  secondes: number | null;
  /** Dénivelé positif cumulé ; `null` si aucune sortie n'en porte (montre sans altimètre, tapis). */
  denivele: number | null;
  chronos: Trophy[];
  records: Trophy[];
  meilleureSemaine: Trophy | null;
  serie: Trophy | null;
  /** Le mois le plus couru : indice 0 à 11 et ses kilomètres. */
  moisFort: { mois: number; km: number } | null;
  /** La commune d'où partent le plus de sorties ; `null` si les lieux sont inconnus ou si aucun ne revient deux fois. */
  depart: { nom: string; sorties: number } | null;
  /** Séances des autres sports, comptées à part. */
  autresSeances: number;
};

/** Les bornes d'une année civile, pour la requête. */
export const bornesAnnee = (annee: number) => ({ du: `${annee}-01-01`, au: `${annee}-12-31` });

/** L'année demandée dans l'adresse si elle est plausible, sinon l'année en cours du coureur. */
export function anneeDemandee(brut: unknown, aujourdhui: string): number {
  const courante = Number(aujourdhui.slice(0, 4));
  const n = Number(Array.isArray(brut) ? brut[0] : brut);
  return Number.isInteger(n) && n >= 2000 && n <= courante ? n : courante;
}

export function bilanAnnee(seances: readonly SeanceAnnee[], annee: number, lang: Lang = "fr"): BilanAnnee {
  const prefixe = `${annee}-`;
  const delAnnee = seances.filter((s) => String(s.date).startsWith(prefixe));
  const courses = delAnnee.filter((s) => isRunLike(s) && (s.distance_km ?? 0) > 0);

  const km = courses.reduce((a, s) => a + (s.distance_km ?? 0), 0);
  const durees = courses.filter((s) => (s.duration_seconds ?? 0) > 0);
  const montees = courses.filter((s) => (s.elevation_gain_m ?? 0) > 0);

  const parMois = new Array<number>(12).fill(0);
  for (const s of courses) {
    const m = Number(String(s.date).slice(5, 7)) - 1;
    if (m >= 0 && m < 12) parMois[m] += s.distance_km ?? 0;
  }
  const max = Math.max(...parMois);

  const parLieu = new Map<string, number>();
  for (const s of courses) {
    const nom = String(s.lieu ?? "").trim();
    if (nom) parLieu.set(nom, (parLieu.get(nom) ?? 0) + 1);
  }
  // À égalité, le premier par ordre alphabétique : le résultat ne dépend pas de l'ordre de lecture.
  const lieux = [...parLieu.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));

  return {
    annee,
    vide: courses.length === 0,
    km,
    sorties: courses.length,
    secondes: durees.length ? durees.reduce((a, s) => a + (s.duration_seconds ?? 0), 0) : null,
    denivele: montees.length ? montees.reduce((a, s) => a + (s.elevation_gain_m ?? 0), 0) : null,
    chronos: chronoRecords(courses, lang),
    records: personalRecords(courses, lang),
    meilleureSemaine: bestVolume(courses, lang),
    serie: longestStreak(courses, lang),
    moisFort: max > 0 ? { mois: parMois.indexOf(max), km: max } : null,
    depart: lieux.length && lieux[0][1] >= 2 ? { nom: lieux[0][0], sorties: lieux[0][1] } : null,
    autresSeances: delAnnee.filter((s) => !isRunLike(s)).length,
  };
}
