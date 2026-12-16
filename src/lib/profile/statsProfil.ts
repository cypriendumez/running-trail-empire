/**
 * LES COMPTEURS DU PROFIL — kilomètres de l'année et du mois, séances du mois, plus longue
 * sortie, série de jours, répartition par sport, et l'avancement des objectifs chiffrés.
 *
 * Sortis de `app/dashboard/profile/page.tsx` le 16/12/2026 (crash test du profil), pour se
 * tester avec des chaînes. Trois défauts y vivaient :
 *
 *  1. L'ANNÉE ET LE MOIS SE LISAIENT SUR L'HORLOGE DU SERVEUR (UTC, `getFullYear()`), pas sur
 *     le jour du coureur : le 1er janvier entre 0 h et 1 h à Paris, le profil montrait encore
 *     l'année finie, et le 1er de chaque mois le mois passé. C'était la seule page du tableau
 *     de bord à le faire encore ; les autres passent par le cookie `pacevo_tz`.
 *  2. LA SÉRIE (« N jours de suite ») partait du jour UTC, et tombait à ZÉRO chaque matin tant
 *     qu'on n'avait pas encore couru : dix jours d'affilée s'affichaient « rien » à 8 h. Une
 *     série reste vivante jusqu'au soir : elle part d'aujourd'hui s'il y a une séance, sinon
 *     d'hier.
 *  3. LES OBJECTIFS « KM PAR SEMAINE / PAR MOIS » restaient à 0 % À VIE : `user_goals.
 *     current_value` n'est écrit qu'à la création (0), aucune synchro ne le touche. Comme la
 *     jauge d'usure des chaussures autrefois, une jauge qui ne bouge pas a l'air mesurée. Ces
 *     deux-là se CALCULENT sur les séances ; les autres (course, allure, poids) ne se mesurent
 *     pas ainsi et gardent la valeur enregistrée — on n'invente rien.
 */
import { isRun } from "@/lib/intervals/sport";
import { decaleJour } from "@/lib/streak/compute";

export type SeanceProfil = { date?: string | null; distance_km?: number | string | null; type?: string | null; sport?: string | null };

const jourDe = (w: SeanceProfil) => String(w.date ?? "").slice(0, 10);
const kmDe = (w: SeanceProfil) => {
  const k = Number(w.distance_km);
  return Number.isFinite(k) && k > 0 ? k : 0;
};
const somme = (rows: readonly SeanceProfil[]) => rows.reduce((s, w) => s + kmDe(w), 0);

/** Le 1er janvier et le 1er du mois du jour civil `aujourdhui` (AAAA-MM-JJ). */
export function bornesDuJour(aujourdhui: string): { debutAnnee: string; debutMois: string; debutSemaine: string } {
  const d = new Date(`${aujourdhui}T12:00:00Z`);
  const lundi0 = (d.getUTCDay() + 6) % 7; // 0 = lundi
  return {
    debutAnnee: `${aujourdhui.slice(0, 4)}-01-01`,
    debutMois: `${aujourdhui.slice(0, 7)}-01`,
    debutSemaine: decaleJour(aujourdhui, -lundi0),
  };
}

/**
 * Jours consécutifs avec au moins une séance, jusqu'à aujourd'hui — ou jusqu'à hier si
 * aujourd'hui n'a encore rien (la série n'est pas perdue avant la fin du jour).
 * Un jour à venir (séance mal datée) ne compte pas.
 */
export function serieDeJours(dates: Iterable<string>, aujourdhui: string): number {
  const jours = new Set<string>();
  for (const d of dates) { const j = String(d ?? "").slice(0, 10); if (j && j <= aujourdhui) jours.add(j); }
  let jour = jours.has(aujourdhui) ? aujourdhui : decaleJour(aujourdhui, -1);
  let n = 0;
  while (jours.has(jour)) { n++; jour = decaleJour(jour, -1); }
  return n;
}

export type StatsProfil = {
  kmYear: number; kmMonth: number; sessionsMonth: number; longestRun: number; streak: number;
  bySport: { year: Repartition; month: Repartition };
};
type Repartition = { road: number; trail: number; bike: number; hike: number };

/**
 * Les compteurs, sur les séances lues depuis AU MOINS le 1er janvier du coureur. Les compteurs
 * mis en avant sont ceux de la COURSE (trail compris) ; le vélo et la marche ne vont que dans la
 * répartition. Une séance d'une autre année (lue pour la semaine ou la série) n'entre pas dans
 * l'année.
 */
export function statsDuProfil(seances: readonly SeanceProfil[], aujourdhui: string): StatsProfil {
  const { debutAnnee, debutMois } = bornesDuJour(aujourdhui);
  const dansAnnee = seances.filter((w) => { const j = jourDe(w); return j >= debutAnnee && j <= aujourdhui; });
  const dansMois = dansAnnee.filter((w) => jourDe(w) >= debutMois);
  const estTrail = (w: SeanceProfil) => isRun(w.sport) && /trail/i.test(String(w.type ?? ""));
  const repartition = (rows: readonly SeanceProfil[]): Repartition => ({
    road: somme(rows.filter((w) => isRun(w.sport) && !estTrail(w))),
    trail: somme(rows.filter(estTrail)),
    bike: somme(rows.filter((w) => w.sport === "bike")),
    hike: somme(rows.filter((w) => w.sport === "hike" || w.sport === "walk")),
  });
  const coursesAnnee = dansAnnee.filter((w) => isRun(w.sport));
  const coursesMois = dansMois.filter((w) => isRun(w.sport));
  return {
    kmYear: somme(coursesAnnee),
    kmMonth: somme(coursesMois),
    sessionsMonth: coursesMois.length,
    longestRun: coursesAnnee.reduce((m, w) => Math.max(m, kmDe(w)), 0),
    // La série compte toute activité (une sortie vélo un jour de repos de course entretient
    // l'habitude), comme avant ; seul son point de départ a changé.
    streak: serieDeJours(seances.map(jourDe), aujourdhui),
    bySport: { year: repartition(dansAnnee), month: repartition(dansMois) },
  };
}

/** Un compteur à l'écran : arrondi, ou un tiret quand il est inconnu (lecture en panne). */
export const compteur = (n: number | null | undefined): string | number =>
  n == null || !Number.isFinite(n) ? "—" : Math.round(n);

/** Les compteurs quand les séances n'ont pas pu être lues : INCONNUS (un tiret à l'écran), pas zéro. */
export function statsInconnues(): { kmYear: null; kmMonth: null; sessionsMonth: null; longestRun: null; streak: null; bySport: null } {
  return { kmYear: null, kmMonth: null, sessionsMonth: null, longestRun: null, streak: null, bySport: null };
}

/** Le jour le plus ancien à lire pour que `statsDuProfil` et `avancementObjectifs` soient justes. */
export function premierJourALire(aujourdhui: string): string {
  const { debutAnnee, debutSemaine } = bornesDuJour(aujourdhui);
  // La semaine du 1er janvier commence souvent en décembre ; la série, elle, peut déborder sur
  // l'année passée : deux mois de marge suffisent à ne pas la couper au Nouvel An.
  return [debutAnnee, debutSemaine, decaleJour(aujourdhui, -62)].sort()[0];
}

type Objectif = { type?: string | null; current_value?: number | null };

/**
 * L'avancement RÉEL des objectifs de kilométrage (course à pied) : la semaine (lundi →
 * dimanche) et le mois en cours du coureur. Les autres objectifs sont rendus tels quels.
 */
export function avancementObjectifs<G extends Objectif>(objectifs: readonly G[], seances: readonly SeanceProfil[], aujourdhui: string): G[] {
  const { debutMois, debutSemaine } = bornesDuJour(aujourdhui);
  const courses = seances.filter((w) => isRun(w.sport) && jourDe(w) <= aujourdhui);
  const arrondi = (n: number) => Math.round(n * 10) / 10;
  const kmSemaine = arrondi(somme(courses.filter((w) => jourDe(w) >= debutSemaine)));
  const kmMois = arrondi(somme(courses.filter((w) => jourDe(w) >= debutMois)));
  return objectifs.map((g) =>
    g.type === "weekly_km" ? { ...g, current_value: kmSemaine }
      : g.type === "monthly_km" ? { ...g, current_value: kmMois }
        : g);
}
