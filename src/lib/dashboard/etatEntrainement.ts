/**
 * L'ÉTAT D'ENTRAÎNEMENT EN UN MOT, pour la carte du profil (24/12/2026).
 *
 * Mêmes états, mêmes seuils et mêmes libellés (`tap.status.*`) que la carte « Charge et affûtage » de
 * l'accueil (`TaperingWidget`), dont l'ordre des branches est figé par `tests/indicateurs.test.ts` : le
 * profil ne doit pas dire autre chose que l'accueil sur les mêmes séances. Si la carte de l'accueil change,
 * ce module suit (`tests/etat-entrainement.test.ts` relit les deux).
 */
import { niveauFraicheur } from "@/lib/coach/seuilsCharge";
import { chargeMesuree, estimateTSS, type RatioCoach } from "@/lib/dashboard/charge";
import { ecartJours } from "@/lib/streak/compute";

export type TonEtat = "vert" | "ambre" | "rouge";
export type EtatEntrainement = { cle: string; ton: TonEtat };

/** La forme est une moyenne sur 42 jours, partie de zéro : avant, elle dit « charge très élevée » à un nouvel inscrit régulier. */
export const HISTORIQUE_MIN_JOURS = 42;

/** Une coupure de quatre semaines sépare deux périodes d'entraînement. Choix de Pacevo. */
export const COUPURE_JOURS = 28;

/** Arrêté depuis quatre semaines ou plus : la moyenne ne retombe jamais à zéro, et dirait « fraîcheur en hausse » pendant un an. */
export function sansSeanceRecente(seances: readonly { date: string }[], aujourdhui: string): boolean {
  return !seances.some((s) => { const e = ecartJours(String(s.date).slice(0, 10), aujourdhui); return e != null && e >= 0 && e < COUPURE_JOURS; });
}

/** Points de fraîcheur que le départ à zéro peut encore fausser quand la carte s'ouvre : la largeur d'un palier. Choix de Pacevo. */
export const ECART_DEPART_MAX = 10;

type SeanceDatee = { date: string; tss?: number | null; type?: string | null; duration_seconds?: number | null };
const jourDe = (s: { date: string }) => String(s.date).slice(0, 10);

/** Au-delà de trois mois sans courir, la forme d'avant est presque effacée : on repart comme un nouvel inscrit. Choix de Pacevo. */
export const ARRET_LONG_JOURS = 90;

/**
 * Les périodes d'entraînement de l'année, séparées par une coupure de quatre semaines ou plus, bornées à leurs séances.
 * Un an, comme `computeLoad` : la fiche reçoit plus de séances que l'accueil et le profil, elle doit répondre pareil.
 */
function periodes(seances: readonly { date: string }[], aujourdhui: string): { debut: string; fin: string }[] {
  const jours = seances.map(jourDe).filter((d) => { const e = /^\d{4}-\d{2}-\d{2}$/.test(d) ? ecartJours(d, aujourdhui) : null; return e != null && e >= 0 && e <= 365; }).sort();
  const p: { debut: string; fin: string }[] = [];
  for (const d of jours) {
    const derniere = p[p.length - 1];
    if (derniere && (ecartJours(derniere.fin, d) ?? 0) < COUPURE_JOURS) derniere.fin = d; else p.push({ debut: d, fin: d });
  }
  return p;
}

/**
 * Le départ à zéro ne faussait plus la fraîcheur à la fin de cette période. Son effet vaut la charge moyenne depuis le
 * début, que chaque jour efface un peu (42 et 7 jours). Il a suffi d'UN jour, passé six semaines, où il était sous le
 * seuil : ni une grosse course ni un repos ne referment donc une carte ouverte.
 */
function departEfface(seances: readonly SeanceDatee[], { debut, fin }: { debut: string; fin: string }): boolean {
  const n = ecartJours(debut, fin) ?? 0;
  const parJour = new Array<number>(n + 1).fill(0);
  for (const s of seances) {
    const k = ecartJours(debut, jourDe(s)) ?? -1;
    if (k >= 0 && k <= n) parJour[k] += chargeMesuree(s.tss) ?? estimateTSS(s);
  }
  let total = 0;
  for (let k = 0; k <= n; k++) {
    total += parJour[k];
    if (k >= HISTORIQUE_MIN_JOURS && (total / k) * ((41 / 42) ** (k + 1) - (6 / 7) ** (k + 1)) <= ECART_DEPART_MAX) return true;
  }
  return false;
}

/**
 * Pourquoi la fraîcheur ne se lit pas encore, ou `null` si elle se lit. UNE SEULE RÈGLE pour le profil, la carte de
 * l'accueil et la fiche Charge : les deux dernières disaient « Charge très élevée » à un nouvel inscrit (28/12/2026).
 *  - Une période d'entraînement ouvre la carte quand le départ à zéro n'y pèse plus.
 *  - Au retour d'une coupure, elle reste ouverte TOUS les jours : ses chiffres étaient justes, ils le restent. Elle ne
 *    dépend jamais de l'état du jour, sinon elle apparaît et disparaît pendant toute la reprise (@HeadCoach, 28/12/2026).
 *  - Trois mois de coupures en tout, et on repart de zéro, comme un nouvel inscrit.
 */
export function sansEtat(seances: readonly SeanceDatee[], charge: { ctl: number; atl: number }, aujourdhui: string): "vide" | "tropTot" | null {
  if (sansSeanceRecente(seances, aujourdhui) || (!(charge.ctl > 0) && !(charge.atl > 0))) return "vide";
  const p = periodes(seances, aujourdhui);
  for (let i = p.length - 1, arret = 0; i >= 0 && arret < ARRET_LONG_JOURS; i--) {
    if (departEfface(seances, p[i])) return null;
    if (i > 0) arret += ecartJours(p[i - 1].fin, p[i].debut) ?? 0;
  }
  return "tropTot";
}

/** Six premières semaines après une coupure : être frais n'y est pas un feu vert pour une séance dure. */
export function enReprise(seances: readonly { date: string }[], aujourdhui: string): boolean {
  const p = periodes(seances, aujourdhui);
  return p.length > 1 && (ecartJours(p[p.length - 1].debut, aujourdhui) ?? 0) < HISTORIQUE_MIN_JOURS;
}

/** Jours avant la course en dessous desquels une fraîcheur haute est un affûtage, pas un simple repos. */
export const FENETRE_AFFUTAGE_JOURS = 21;

/** De trois semaines avant la course au jour J compris : le plan décide seul, aucun écran ne donne sa dose ni un effort à fond (28/12/2026). */
export const courseEnVue = (jours: number | null | undefined): boolean => jours != null && jours >= 0 && jours <= FENETRE_AFFUTAGE_JOURS;

export function etatEntrainement(o: {
  tsb: number;
  ratio: Pick<RatioCoach, "eleve" | "fiable">;
  /** Jours restants avant la course préparée ; `null` sans course. */
  joursAvantCourse: number | null;
}): EtatEntrainement {
  const { tsb, ratio } = o;
  const enAffutage = o.joursAvantCourse !== null && o.joursAvantCourse <= FENETRE_AFFUTAGE_JOURS && o.joursAvantCourse > 0;
  const niveau = niveauFraicheur(tsb);
  // Le matin de la course, l'affûtage a fait son travail : « frais », jamais « la forme s'érode ».
  if (tsb > 25 && !enAffutage && o.joursAvantCourse !== 0) return { cle: "tap.status.detraining", ton: "ambre" };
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
