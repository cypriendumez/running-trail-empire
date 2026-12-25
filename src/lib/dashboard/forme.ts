import { isRun } from "@/lib/intervals/sport";
import { longRunPeakKm, demonstratedWeeklyKm, type RaceGoal } from "@/lib/running/volume";
import { raceProjection, type Socle } from "@/lib/running/fitness";
import { dansFenetre } from "./fenetre";
import { JOURS_VMA, chronosDeForme } from "./vmaAffichee";

/**
 * SCORE DE FORME — et ce qu'il mesure vraiment.
 *
 * ⚠️ CE SCORE ÉTAIT UN /100 AUX REPÈRES INVENTÉS. Trois constantes universelles y
 * décidaient de tout : sortie longue de 30 km = 100 %, 50 km/semaine = 100 %, VMA
 * comprise entre 8 et 20. Appliquées à tout le monde, elles disent n'importe quoi :
 * un coureur de 10 km qui a fait 12 km en sortie longue — soit exactement ce qu'il
 * faut — obtenait 40 % d'endurance et se croyait mal préparé. À l'inverse, sur ce
 * compte-ci, le score sortait à 99/100 avec deux axes saturés à 100 : un chiffre qui
 * n'apprend plus rien.
 *
 * Les repères suivent désormais L'OBJECTIF DE L'ATHLÈTE, en réutilisant les fonctions
 * qui font déjà autorité dans l'app plutôt qu'en inventant de nouvelles constantes :
 *   · sortie longue → `longRunPeakKm`, dont les repères sont documentés et justifiés ;
 *   · volume        → la capacité qu'il a DÉJÀ démontrée (`demonstratedWeeklyKm`) ;
 *   · vitesse       → le chrono qu'il courrait aujourd'hui face au chrono qu'il vise.
 *
 * Et quand un repère ne peut pas être déduit, on ne le remplace pas en silence : le
 * champ `reference` dit sur quoi le score a été calculé, et la carte l'affiche. Un
 * score sur 100 dont on ignore le dénominateur n'est pas une mesure.
 */

export type ObjectifForme = { distanceKm: number | null; targetSeconds: number | null } | null;

export type Forme = {
  total: number;
  endurance: number;
  /** `null` : VMA inconnue (« à remesurer ») — absente, pas zéro : hors du total. */
  speed: number | null;
  /** `null` : aucune mesure récente (sommeil, VFC) — absente, pas zéro. */
  recovery: number | null;
  /** `null` : aucune journée prescrite à juger sur 14 jours. */
  regularity: number | null;
  hasData: boolean;
  /** Sur quoi les échelles sont calées — affiché à l'athlète. */
  reference: "objectif" | "general";
  cibleLongueKm: number | null;
  cibleVolumeKm: number | null;
  /**
   * Les valeurs INTERMÉDIAIRES — lues par la page détaillée (/dashboard/indicateurs/forme)
   * pour montrer le calcul avec les vrais chiffres de l'athlète, pas une formule abstraite.
   */
  details: {
    plusLongueKm: number; volumeMoyenKm: number; refLongueKm: number; refVolumeKm: number;
    /** « objectif » : chrono visé ÷ chrono prédit ; « vma » : VMA ramenée sur 8–20 km/h. */
    modeVitesse: "objectif" | "vma"; chronoPreditSec: number | null;
  };
};

/**
 * LE VOLUME, LU ASSEZ LOIN (22/12/2026). Les cartes et les fiches ne lisent que les 40 dernières activités : à deux par
 * jour, 20 jours, et la carte Forme divisait ces 20 jours par six semaines (endurance presque deux fois trop basse).
 * `seances` couvre au moins 42 jours ; `demontreKm` est le volume démontré sur 26 semaines. Absent : `workouts` seul.
 */
export type VolumeLu = { seances: readonly Seance[]; demontreKm: number | null };

type Seance = { date: string; sport?: string | null; distance_km?: number | null; duration_seconds?: number | null };

/** Repères de repli, ceux d'avant. Conservés pour ne pas laisser un athlète SANS
 *  objectif devant une carte vide — mais annoncés comme génériques, pas comme sa mesure. */
const LONGUE_GENERIQUE = 30;
const VOLUME_GENERIQUE = 50;
const VMA_PLANCHER = 8;
const VMA_ETENDUE = 12;

/** La distance d'une séance, ou 0 si elle est aberrante (négative, NaN, infinie). */
const km = (w: { distance_km?: number | null }): number => {
  const d = Number(w.distance_km);
  return Number.isFinite(d) && d > 0 ? d : 0;
};

const clamp = (n: number, lo = 0, hi = 100) => Math.max(lo, Math.min(hi, Number.isFinite(n) ? n : 0));

/** Famille de course déduite de la distance visée — même découpage que `longRunPeakKm`. */
export function butDe(distanceKm: number | null): RaceGoal {
  if (!distanceKm || distanceKm <= 0) return "general";
  if (distanceKm > 45) return "ultra";
  if (distanceKm > 25) return "marathon";
  if (distanceKm > 15) return "semi";
  if (distanceKm > 7) return "10k";
  return "5k";
}

/**
 * LE SOCLE D'ENDURANCE RÉEL, depuis les séances : la plus longue sortie des 6 dernières
 * semaines et le volume DÉMONTRÉ (médiane des 4 meilleures semaines). C'est ce que le
 * modèle de prédiction (lib/running/vdot) lit pour ajuster tout ce qui dépasse le semi —
 * le même pour la carte « Vitesse & prédictions » et pour le score de forme.
 */
export function socleDesSeances(workouts: Seance[], aujourdhui?: string,
  /**
   * Les séances des {@link JOURS_VMA} jours (`lireSeancesVma`) quand l'appelant n'en a lu qu'un nombre
   * borné : le tableau de bord et les fiches lisent les 40 DERNIÈRES séances, qui ne couvrent pas
   * 120 jours chez un coureur qui fait aussi du vélo ou du renfo (relecture du 07/12/2026). Sans elles,
   * les chronos sont pris dans `workouts`.
   */
  seancesChronos?: readonly Seance[] | null,
  volume?: VolumeLu | null,
): Socle {
  const courses = workouts.filter((w) => isRun(w.sport));
  const recentes = (volume?.seances.length ? volume.seances.filter((w) => isRun(w.sport)) : courses).filter((w) => dansFenetre(w.date, 42, aujourdhui));
  const plusLongue = Math.max(0, ...recentes.map(km));
  return {
    sortieLongueKm: plusLongue > 0 ? plusLongue : null,
    volumeHebdoKm: volume?.demontreKm ?? demonstratedWeeklyKm(courses.map((w) => ({ date: w.date, distance_km: km(w) }))),
    // Les chronos déjà courus : une prédiction ne descend pas sous eux (voir `predictRaceSec`,
    // un marathon couru prédit 2 min plus lent le 09/11/2026).
    // ⚠️ SUR LA FENÊTRE DE LA VMA ({@link JOURS_VMA} jours), PAS SUR LES 42 JOURS DU SOCLE (audit du
    // 07/12/2026). À J+43, le marathon sortait des 42 jours alors que la VMA affichée venait encore
    // de lui (« d'après ta séance du 25 octobre ») : la carte prédisait 8 min de trop pour un marathon
    // couru, avec la VMA tirée de ce même marathon. Tant que l'effort fonde la VMA, il borne aussi
    // la prédiction ; le socle (sortie longue, volume) reste, lui, sur 6 semaines.
    // Après une coupure, les chronos d'avant portent la même baisse que la VMA (`chronosDeForme`, 21/12/2026).
    realises: chronosDeForme(
      (seancesChronos ? seancesChronos.filter((w) => isRun(w.sport)) : courses).filter((w) => dansFenetre(w.date, JOURS_VMA, aujourdhui)),
      aujourdhui ? Date.parse(`${aujourdhui}T12:00:00Z`) : undefined,
    ),
  };
}

export function computeForme(
  workouts: Seance[],
  currentVma: number,
  recovery: number | null,
  regularity: number | null,
  objectif: ObjectifForme = null,
  /**
   * Jour de référence (AAAA-MM-JJ, jour local) ; par défaut, aujourd'hui. Pour les tests à date
   * figée : sans lui, les séances d'un test daté du 02/09 sortaient de la fenêtre de 42 jours au
   * fil du calendrier, et le test rougissait seul le 15/10/2026 sans qu'une ligne ait changé.
   */
  aujourdhui?: string,
  volume?: VolumeLu | null,
): Forme {
  const recent = (volume?.seances.length ? volume.seances : workouts).filter((w) => isRun(w.sport) && dansFenetre(w.date, 42, aujourdhui));
  const hasData = workouts.length > 0;
  const longest = Math.max(0, ...recent.map(km));
  const weeklyKm = recent.reduce((s, w) => s + km(w), 0) / 6;

  const raceKm = objectif?.distanceKm && objectif.distanceKm > 0 ? objectif.distanceKm : null;
  const cibleLongueKm = longRunPeakKm(butDe(raceKm), raceKm);
  // La capacité DÉMONTRÉE, pas une cible tombée du ciel : c'est le volume que
  // l'athlète a réellement tenu. `null` tant qu'il n'a pas 4 semaines courues.
  const cibleVolumeKm = volume?.demontreKm ?? demonstratedWeeklyKm(
    workouts.filter((w) => isRun(w.sport)).map((w) => ({ date: w.date, distance_km: km(w) })),
    // Midi local : `demonstratedWeeklyKm` relit ce jour-là en jour LOCAL, sans glisser d'un cran.
    aujourdhui ? Date.parse(`${aujourdhui}T12:00:00`) : undefined,
  );

  const refLongue = cibleLongueKm ?? LONGUE_GENERIQUE;
  const refVolume = cibleVolumeKm ?? VOLUME_GENERIQUE;
  const endurance = clamp(Math.round(0.6 * (longest / refLongue) * 100 + 0.4 * (weeklyKm / refVolume) * 100));

  // Vitesse : le chrono qu'il courrait AUJOURD'HUI face à celui qu'il vise. C'est la
  // seule échelle qui ait un sens pour lui — une VMA de 17 est excellente pour un
  // coureur de 10 km et juste pour un objectif marathon ambitieux.
  let speed: number | null;
  let chronoPreditSec: number | null = null;
  const modeVitesse: Forme["details"]["modeVitesse"] = currentVma > 0 && raceKm && objectif?.targetSeconds && objectif.targetSeconds > 0 ? "objectif" : "vma";
  if (currentVma > 0 && raceKm && objectif?.targetSeconds && objectif.targetSeconds > 0) {
    // Le même socle que la carte de prédictions : les deux chiffres sont lus côte à côte.
    const { nowSec } = raceProjection(currentVma, raceKm, objectif.targetSeconds, null, null, { sortieLongueKm: longest || null, volumeHebdoKm: cibleVolumeKm });
    // Projection impossible (chrono visé absurde) : l'échelle de la VMA, mesurée, plutôt que rien.
    speed = nowSec > 0 ? clamp(Math.round((objectif.targetSeconds / nowSec) * 100)) : clamp(Math.round(((currentVma - VMA_PLANCHER) / VMA_ETENDUE) * 100));
    chronoPreditSec = nowSec > 0 ? nowSec : null;
  } else {
    // ⚠️ SANS VMA, PAS DE VITESSE (17/12/2026). Une VMA « à remesurer » (reprise, test périmé,
    //    douleur) donnait 0 % : « À travailler : Vitesse 0 % » et un score de forme tiré vers le
    //    bas par une mesure qui n'existe pas. Absente, pas zéro : hors de la moyenne, comme
    //    la récupération sans sommeil ni VFC.
    speed = currentVma > 0 ? clamp(Math.round(((currentVma - VMA_PLANCHER) / VMA_ETENDUE) * 100)) : null;
  }

  // ⚠️ `recovery` et `regularity` ARRIVENT DE L'EXTÉRIEUR ET N'ÉTAIENT PAS BORNÉS.
  //    Le total en sortait à 113 sur 100 : l'anneau se serait dessiné hors de son
  //    cercle et la carte aurait annoncé « 113 / 100 ». En production ces deux valeurs
  //    sont bornées à la source, mais un calcul ne doit pas dépendre de la prudence de
  //    son appelant — surtout quand il alimente un tracé. Trouvé par crash-test.
  // ⚠️ ABSENTE N'EST PAS ZÉRO (06/11/2026) : sans mesure récente, la récupération valait
  // 85 inventés par le score discipline. Une composante `null` est écartée de la moyenne.
  const rec = recovery == null ? null : clamp(recovery);
  const reg = regularity == null ? null : clamp(regularity);
  const axes = [endurance, speed, rec, reg].filter((v): v is number => v != null);
  const total = clamp(Math.round(axes.reduce((a, b) => a + b, 0) / axes.length));
  const reference: Forme["reference"] = cibleLongueKm != null ? "objectif" : "general";
  return {
    total, endurance, speed, recovery: rec, regularity: reg, hasData, reference, cibleLongueKm, cibleVolumeKm,
    details: { plusLongueKm: longest, volumeMoyenKm: weeklyKm, refLongueKm: refLongue, refVolumeKm: refVolume, modeVitesse, chronoPreditSec },
  };
}
