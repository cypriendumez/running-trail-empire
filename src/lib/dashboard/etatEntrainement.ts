/**
 * L'ÉTAT D'ENTRAÎNEMENT EN UN MOT, pour la carte du profil (24/12/2026).
 *
 * Mêmes états, mêmes seuils et mêmes libellés (`tap.status.*`) que la carte « Charge et affûtage » de
 * l'accueil (`TaperingWidget`), dont l'ordre des branches est figé par `tests/indicateurs.test.ts` : le
 * profil ne doit pas dire autre chose que l'accueil sur les mêmes séances. Si la carte de l'accueil change,
 * ce module suit (`tests/etat-entrainement.test.ts` relit les deux).
 */
import { niveauFraicheur } from "@/lib/coach/seuilsCharge";
import type { RatioCoach } from "@/lib/dashboard/charge";
import { ecartJours } from "@/lib/streak/compute";

export type TonEtat = "vert" | "ambre" | "rouge";
export type EtatEntrainement = { cle: string; ton: TonEtat };

/** La forme est une moyenne sur 42 jours, partie de zéro : avant, elle dit « charge très élevée » à un nouvel inscrit régulier. */
export const HISTORIQUE_MIN_JOURS = 42;

/** Après une coupure de quatre semaines, la moyenne est à moitié vidée : les six semaines repartent. Choix de Pacevo. */
export const COUPURE_JOURS = 28;

/** Arrêté depuis quatre semaines ou plus : la moyenne ne retombe jamais à zéro, et dirait « fraîcheur en hausse » pendant un an. */
export function sansSeanceRecente(seances: readonly { date: string }[], aujourdhui: string): boolean {
  return !seances.some((s) => { const e = ecartJours(String(s.date).slice(0, 10), aujourdhui); return e != null && e >= 0 && e < COUPURE_JOURS; });
}

/**
 * S'entraîne-t-il depuis au moins six semaines, sans longue coupure ? Sinon, ni état ni courbe (@Maestro, 28/12/2026).
 * La seule date de la plus vieille séance ne suffit pas : une sortie isolée il y a six mois débloquait la carte (relecture).
 */
export function historiqueSuffisant(seances: readonly { date: string }[], aujourdhui: string): boolean {
  const jours = seances.map((s) => String(s.date).slice(0, 10)).filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d)).sort();
  const debut = jours.reduce((d, j, i) => (i && (ecartJours(jours[i - 1], j) ?? 0) >= COUPURE_JOURS ? j : d), jours[0]);
  return jours.length > 0 && (ecartJours(debut, aujourdhui) ?? 0) >= HISTORIQUE_MIN_JOURS;
}

/** Jours avant la course en dessous desquels une fraîcheur haute est un affûtage, pas un simple repos. */
export const FENETRE_AFFUTAGE_JOURS = 21;

export function etatEntrainement(o: {
  tsb: number;
  ratio: Pick<RatioCoach, "eleve" | "fiable">;
  /** Jours restants avant la course préparée ; `null` sans course. */
  joursAvantCourse: number | null;
}): EtatEntrainement {
  const { tsb, ratio } = o;
  const enAffutage = o.joursAvantCourse !== null && o.joursAvantCourse <= FENETRE_AFFUTAGE_JOURS && o.joursAvantCourse > 0;
  const niveau = niveauFraicheur(tsb);
  if (tsb > 25 && !enAffutage) return { cle: "tap.status.detraining", ton: "ambre" };
  if (tsb >= 10) return { cle: enAffutage ? "tap.status.optimal" : "tap.status.fresh", ton: "vert" };
  if (tsb >= 0) return { cle: "tap.status.rising", ton: "vert" };
  if (niveau !== "haute" && ratio.eleve && ratio.fiable) return { cle: "tap.status.recentHigh", ton: "ambre" };
  if (niveau === "equilibre") return { cle: "tap.status.balanced", ton: "ambre" };
  if (niveau === "pleine") return { cle: "tap.status.heavy", ton: "ambre" };
  return { cle: "tap.status.veryHigh", ton: "rouge" };
}

/**
 * Les points de la courbe de fraîcheur, ramenés dans un cadre `largeur × hauteur` (y vers le bas).
 * Rend aussi l'ordonnée du zéro, pour tracer le repère. Une courbe plate se trace au milieu.
 */
export function traceFraicheur(tsb: readonly number[], largeur: number, hauteur: number): { points: string; zeroY: number } | null {
  const v = tsb.filter((x) => Number.isFinite(x));
  if (v.length < 2) return null;
  const min = Math.min(0, ...v), max = Math.max(0, ...v);
  const etendue = max - min || 1;
  const y = (x: number) => Math.round(((max - x) / etendue) * hauteur * 10) / 10;
  const pas = largeur / (v.length - 1);
  return { points: v.map((x, i) => `${Math.round(i * pas * 10) / 10},${max === min ? hauteur / 2 : y(x)}`).join(" "), zeroY: max === min ? hauteur / 2 : y(0) };
}
