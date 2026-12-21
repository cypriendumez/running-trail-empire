import { jourLocal, ecartJours, MIN_JOURS_CHARGE } from "@/lib/streak/compute";
// ─────────────────────────────────────────────────────────────────────────────
//  Modèle de forme : VMA, VO2max (multi-sources, façon Garmin) et prédictions de
//  chrono par distance. Calculs purs, réutilisables (profil, onboarding, IA).
//  Équivalences entre distances : modèle de Daniels & Gilbert (VDOT), lib/running/vdot.
// ─────────────────────────────────────────────────────────────────────────────
import { heatAdvice } from "@/lib/weather/meteo";
import { vdotDe, vmaDeVdot, vdotDeVma, tempsPourVdot, facteurSocle, SL_PLANCHER_KM, SL_PRET_KM, type Socle } from "./vdot";
import { repereDuJourCoureur, aujourdhui, FUSEAU_DEFAUT } from "@/lib/time/fuseau";
export type { Socle } from "./vdot";

// `label` est le nom FRANÇAIS ; l'interface affiche `nomDistance(cle, lang)` (lib/dashboard/records) :
// « Semi » s'affichait tel quel dans les cinq langues (audit du 17/12/2026).
export const RACE_DISTANCES: { label: string; cle: "5k" | "10k" | "semi" | "marathon"; km: number }[] = [
  { label: "5 km", cle: "5k", km: 5 }, { label: "10 km", cle: "10k", km: 10 }, { label: "Semi", cle: "semi", km: 21.0975 }, { label: "Marathon", cle: "marathon", km: 42.195 },
];

// ─────────────────────────────────────────────────────────────────────────────
//  ⚠️ PLUS DE BARÈME EN ESCALIER (02/10/2026). Le % de VMA tenable venait d'une table en
//  marches (0,90 jusqu'à 11 km, 0,83 jusqu'à 22 km, 0,79 jusqu'à 30 km…) : 23,7 km à
//  3'45/km donnaient 21,4 km/h de VMA à un coureur, 10,9 km et 11,5 km différaient de 8 %,
//  et le 5 km prédit (14'55) n'avait aucun rapport avec son record de semi (1h15).
//  Tout passe désormais par le modèle de Daniels & Gilbert (`lib/running/vdot`), continu
//  et validé sur les tables publiées — la VMA y est ce qu'elle est dans l'application :
//  la vitesse tenue six minutes.
// ─────────────────────────────────────────────────────────────────────────────

/**
 * SOCLE D'ENDURANCE — sortie longue et volume réels (détail et sources : lib/running/vdot).
 * Deux ancres de sortie longue : 21 km (on ne prépare pas un marathon en dessous) et
 * 32 km (préparation aboutie). N'intervient qu'AU-DELÀ du semi.
 */
export const LONG_RUN_PRET_KM = SL_PRET_KM;
export const LONG_RUN_PLANCHER_KM = SL_PLANCHER_KM;

/**
 * Un nombre seul est lu comme la plus longue sortie (forme historique de l'argument) ;
 * un objet peut ajouter le volume hebdomadaire.
 */
export function socleDe(socle: number | Socle | null | undefined): Socle | null {
  if (socle == null) return null;
  return typeof socle === "number" ? { sortieLongueKm: socle } : socle;
}

/** VMA de référence pour lire un pourcentage hors contexte (un coureur entraîné). */
export const VMA_REFERENCE_KMH = 17;

/**
 * Fraction de VMA tenue sur une distance, pour une VMA donnée — DÉRIVÉE du modèle, plus
 * une constante : un coureur à 20 km/h boucle son semi plus vite, donc il le court à un
 * pourcentage un peu plus haut qu'un coureur à 14 km/h. Sert à l'affichage et aux tests.
 */
export function pctVmaForDistance(km: number, socle?: number | Socle | null, vma = VMA_REFERENCE_KMH): number {
  const sec = predictRaceSec(vma, km, socle);
  return sec > 0 ? Math.round(((km / (sec / 3600)) / vma) * 1000) / 1000 : 0;
}

// VMA depuis un test de 6 min (demi-Cooper) : distance(m) parcourue / 100.
export const vmaFrom6min = (meters: number): number | null =>
  Number.isFinite(meters) && meters > 0 ? Math.round((meters / 100) * 10) / 10 : null;

/**
 * PART DE LA PÉNALITÉ DE CHALEUR RETENUE POUR RELIRE UNE PERFORMANCE.
 *
 * Pas une constante inventée : c'est EXACTEMENT la fraction que `autoPlan` applique déjà
 * pour corriger les allures de qualité par temps chaud (`heatAdjustDesc` divise par 2),
 * avec sa justification — la chaleur pénalise surtout les efforts longs et continus,
 * beaucoup moins un effort dur et court, où l'athlète compense en partie.
 *
 * Vérifié sur le compte de production : la pénalité PLEINE donne 21,2 km/h depuis un
 * 10 km à 29,6 °C, ce qu'aucune autre source ne corrobore. La moitié donne 19,9 —
 * exactement ce que valent les efforts du même athlète par 13 °C (19,7-19,8).
 */
export const PART_PENALITE_CHALEUR = 0.5;

/**
 * Durée qu'aurait valu cet effort EN CONDITIONS NEUTRES.
 *
 * DÉFAUT RÉEL CORRIGÉ. L'application corrigeait les allures qu'elle PRESCRIT pour la
 * chaleur, mais jamais celles qu'elle LIT. Un 10 km couru à 31 °C était donc interprété
 * comme s'il avait eu lieu à 13 °C : la VMA estimée s'effondrait chaque été, et avec
 * elle toutes les allures de l'athlète — au moment précis où il avait le plus besoin
 * qu'on ne le sous-estime pas. Constaté : 16,1 km/h lus sur une sortie à 31,8 °C contre
 * 19,7 sur la même distance à 13,5 °C, chez le même coureur à trois mois d'écart.
 *
 * `acclimFactor` ≤ 1 : un athlète acclimaté souffre moins, donc on corrige moins.
 * Sans température connue, on ne corrige RIEN — on ne devine pas la météo d'un jour.
 */
export function dureeEnConditionsNeutres(
  durationSec: number, distanceKm: number, tempC: number | null | undefined, acclimFactor = 1,
): number {
  if (tempC == null || !(distanceKm > 0) || !(durationSec > 0)) return durationSec;
  const penalite = heatAdvice(tempC, null).penaltySecPerKm * acclimFactor * PART_PENALITE_CHALEUR;
  if (!(penalite > 0)) return durationSec;
  const secParKm = durationSec / distanceKm;
  // Garde-fou : une correction ne peut pas rendre un effort plus de deux fois plus rapide.
  return Math.max(durationSec / 2, (secParKm - penalite) * distanceKm);
}

// VMA estimée depuis une performance (course ou séance dure) : vitesse / %VMA.
// On lit ce qui a été COURU : aucun socle d'endurance n'entre ici, il ne sert qu'à prédire.
export function vmaFromEffort(distanceKm: number, durationSec: number): number | null {
  if (!(distanceKm > 0) || !(durationSec > 0)) return null;
  const speed = distanceKm / (durationSec / 3600); // km/h
  if (speed < 5 || speed > 30) return null; // garde-fou (données aberrantes)
  const vdot = vdotDe(distanceKm, durationSec);
  const vma = vdot != null ? vmaDeVdot(vdot) : null;
  return vma != null ? Math.round(vma * 10) / 10 : null;
}

/**
 * ALLURE D'ENDURANCE MESURÉE — celle que l'athlète tient RÉELLEMENT en zone 2.
 *
 * DÉFAUT RÉEL, ET IL SE MORDAIT LA QUEUE. L'allure de footing était déduite d'un
 * pourcentage de VMA (70 %). Or une allure facile ne se définit pas par un pourcentage
 * de vitesse : elle se définit par la FRÉQUENCE CARDIAQUE. Le rapport entre les deux
 * dépend de l'économie de course, du terrain, de la fraîcheur — il varie d'un coureur
 * à l'autre bien plus que le modèle ne le suppose.
 *
 * Mesuré sur le compte de production, 99 séances en zone 2 (146-163 bpm, Karvonen) :
 * allure réelle 4'59/km. Le modèle en prescrivait 4'26 — soit 33 s/km trop vite, ce qui
 * situe le « footing » en zone 3. L'application reprochait donc à l'athlète de courir
 * ses footings trop vite (« 31 % du temps en Z3+ ») TOUT EN LUI PRESCRIVANT une allure
 * qui l'y envoyait. Elle causait le défaut qu'elle signalait.
 *
 * On lit l'allure DANS SES CONDITIONS (correction de chaleur) et on renvoie une valeur
 * NEUTRE : le plan ré-applique ensuite la pénalité météo du jour prescrit. Sans cela,
 * la chaleur serait comptée deux fois.
 *
 * `null` si l'historique ne permet pas de conclure — l'appelant retombe alors sur le
 * pourcentage de VMA, et doit le dire.
 */
export const MIN_SEANCES_ALLURE_Z2 = 5;

export function easyPaceFromHeartRate(
  runs: { distance_km?: number | null; duration_seconds?: number | null; avg_hr?: number | null; weather_temp_c?: number | null }[],
  maxHr: number | null | undefined,
  restHr: number | null | undefined,
  acclimFactor = 1,
): number | null {
  if (!(maxHr && maxHr > 120) || !(restHr && restHr > 20) || maxHr <= restHr) return null;
  // Zone 2 « facile » au sens de l'application elle-même : réserve cardiaque 60-70 %
  // (Karvonen), la définition déjà utilisée pour afficher les zones à l'athlète.
  const bas = restHr + (maxHr - restHr) * 0.6;
  const haut = restHr + (maxHr - restHr) * 0.7;
  const allures: number[] = [];
  for (const w of runs) {
    // 4 km minimum : sur plus court, l'échauffement pèse trop dans la moyenne.
    if (!w.distance_km || w.distance_km < 4 || !w.duration_seconds || w.avg_hr == null) continue;
    if (w.avg_hr < bas || w.avg_hr >= haut) continue;
    const sec = dureeEnConditionsNeutres(w.duration_seconds, w.distance_km, w.weather_temp_c, acclimFactor);
    allures.push(sec / w.distance_km);
  }
  if (allures.length < MIN_SEANCES_ALLURE_Z2) return null;
  // MÉDIANE et pas moyenne : une seule sortie en montagne ou un GPS qui déraille
  // déplacerait la moyenne, jamais la médiane.
  allures.sort((a, b) => a - b);
  return Math.round(allures[Math.floor(allures.length / 2)]);
}

// VO2max (ml/kg/min) à partir de plusieurs sources, comme Garmin combine les données.
//  • VMA × 3.5 (Léger)  • 15.3 × FCmax/FCrepos (Uth-Sørensen)
// VMA (km/h) déduite d'une VO2max (formule de Léger : VO2max ≈ 3,5 × VMA).
// Une VO2max absente ou aberrante ne donne PAS de VMA : 0 est lu comme « pas de
// valeur » par les appelants, là où NaN se propageait jusqu'à l'écran.
export const vmaFromVo2max = (vo2max: number): number =>
  Number.isFinite(vo2max) && vo2max > 0 ? Math.round((vo2max / 3.5) * 10) / 10 : 0;

export function vo2maxEstimate(opts: { vma?: number | null; maxHr?: number | null; restHr?: number | null; garmin?: number | null }): { value: number; sources: string[] } | null {
  // Mesure Garmin (montre) = source de vérité → on la prend telle quelle, sans moyenner avec l'estimation.
  if (opts.garmin && opts.garmin > 0) return { value: Math.round(opts.garmin), sources: ["Garmin"] };
  const ests: { v: number; src: string }[] = [];
  if (opts.vma && opts.vma > 0) ests.push({ v: opts.vma * 3.5, src: "VMA" });
  if (opts.maxHr && opts.restHr && opts.restHr > 0 && opts.maxHr > opts.restHr) ests.push({ v: 15.3 * (opts.maxHr / opts.restHr), src: "FC max/repos" });
  if (!ests.length) return null;
  return { value: Math.round(ests.reduce((a, b) => a + b.v, 0) / ests.length), sources: ests.map(e => e.src) };
}

export const vo2maxLabel = (v: number): string =>
  v >= 65 ? "Élite" : v >= 56 ? "Excellent" : v >= 46 ? "Bon" : v >= 36 ? "Moyen" : "En progression";

// Temps prédit (secondes) sur une distance, depuis la VMA.
export function predictRaceSec(vma: number, distanceKm: number, socle?: number | Socle | null): number {
  // Sans VMA exploitable il n'y a pas de prédiction : 0 se lit comme « pas de valeur »
  // par les appelants, là où `Infinity` se lisait « InfinityhNaN » à l'écran.
  if (!Number.isFinite(vma) || vma <= 0 || !Number.isFinite(distanceKm) || distanceKm <= 0) return 0;
  const vdot = vdotDeVma(vma);
  if (vdot == null) return 0;
  // L'équivalence de Daniels, puis le socle d'endurance au-delà du semi (lib/running/vdot).
  const s = socleDe(socle);
  const modele = tempsPourVdot(vdot, distanceKm) * facteurSocle(distanceKm, s);
  // ⚠️ JAMAIS PLUS LENT QU'UN CHRONO DÉJÀ COURU SUR LA DISTANCE (09/11/2026). Cas réel, J+15
  // d'un marathon : la carte prédisait 2 min de plus que le chrono couru. La VMA venait de ce même
  // marathon, puis le socle (volume démontré < 100 km/sem) rajoutait jusqu'à 6 % au retour :
  // l'aller-retour effort → VMA → prédiction rendait un temps plus lent que l'effort lui-même.
  // Un temps réalisé dans la fenêtre de forme, à ±2 % de la distance, borne la prédiction —
  // tel quel : à cet écart, c'est le GPS qui diffère (42,47 km mesurés pour 42,195 officiels),
  // pas la course. Le ramener à la distance exacte rendait une minute de moins que le chrono couru.
  const realise = (s?.realises ?? [])
    .filter((r) => r.km > 0 && r.sec > 0 && Math.abs(r.km - distanceKm) / distanceKm <= 0.02)
    .map((r) => r.sec);
  return realise.length ? Math.min(modele, ...realise) : modele;
}

/**
 * ⚠️ LE DERNIER REMPART AVANT L'ÉCRAN. Ces deux formateurs rendaient « NaN:NaN » et
 * « NaN'NaN/km » — et `racePredictions(null)` allait jusqu'à « InfinityhNaN ». Les
 * quatre appelants actuels gardent tous leur entrée (`vma > 0`), donc rien de tel n'est
 * affiché aujourd'hui : c'est une fragilité, pas un défaut vivant. Mais le jour où un
 * cinquième appelant oublie la garde, mieux vaut un tiret honnête qu'un charabia qui
 * ressemble à une panne du produit.
 *
 * ⚠️ ET `?? 0` NE RATTRAPE PAS `NaN` : seul `Number.isFinite` le voit.
 */
export const NON_CHIFFRE = "—";

export const fmtTime = (sec: number): string => {
  if (!Number.isFinite(sec)) return NON_CHIFFRE;
  const h = Math.floor(Math.round(sec) / 3600), m = Math.floor((Math.round(sec) % 3600) / 60), s = (Math.round(sec) % 60);
  return h ? `${h}h${String(m).padStart(2, "0")}` : `${m}:${String(s).padStart(2, "0")}`;
};
export const fmtPaceSec = (secPerKm: number): string =>
  !Number.isFinite(secPerKm) ? NON_CHIFFRE :
  `${Math.floor(Math.round(secPerKm) / 60)}'${String((Math.round(secPerKm) % 60)).padStart(2, "0")}`;

// Prédictions complètes par distance depuis la VMA.
export function racePredictions(vma: number, socle?: number | Socle | null): { label: string; cle: "5k" | "10k" | "semi" | "marathon"; km: number; time: string; pace: string }[] {
  return RACE_DISTANCES.map(d => {
    const sec = predictRaceSec(vma, d.km, socle);
    return { label: d.label, cle: d.cle, km: d.km, time: fmtTime(sec), pace: fmtPaceSec(sec / d.km) + "/km" };
  });
}

// ── Projection vers l'objectif : chrono atteignable maintenant + projeté le jour J ──
export type RaceProjection = {
  nowSec: number; projectedSec: number; gapSec: number | null;
  verdict: "acquis" | "atteignable" | "ambitieux" | "irrealiste";
};
export function raceProjection(
  currentVma: number, distanceKm: number, targetSec: number | null, weeksToRace: number | null,
  /** Amélioration attendue d'ici la course, en fraction (0,05 = 5 %). Quand elle est
   *  fournie, elle vient de la pente RÉELLE de l'athlète (`lib/running/progression`)
   *  et remplace l'hypothèse générique — laquelle promettait le même progrès à tout le
   *  monde, qu'il monte ou qu'il stagne. */
  ameliorationMesuree?: number | null,
  /** Socle d'endurance réel (sortie longue, volume) : sans lui, la prédiction prudente. */
  socle?: number | Socle | null,
): RaceProjection {
  const nowSec = predictRaceSec(currentVma, distanceKm, socle);
  // Amélioration réaliste sur le bloc : ~0,4 %/sem de gain d'allure, plafonné à 8 %.
  const improv = typeof ameliorationMesuree === "number" && Number.isFinite(ameliorationMesuree)
    ? Math.min(0.08, Math.max(0, ameliorationMesuree))
    : weeksToRace != null ? Math.min(0.08, Math.max(0, weeksToRace) * 0.004) : 0;
  const projectedSec = Math.round(nowSec * (1 - improv));
  let verdict: RaceProjection["verdict"] = "atteignable";
  let gapSec: number | null = null;
  if (targetSec != null && targetSec > 0) {
    gapSec = projectedSec - targetSec;
    verdict = targetSec >= nowSec ? "acquis"
      : targetSec >= projectedSec ? "atteignable"
      : targetSec >= projectedSec * 0.97 ? "ambitieux"
      : "irrealiste";
  }
  return { nowSec, projectedSec, gapSec, verdict };
}

// ── Risque de charge (anti-blessure proactif / déload auto) ──
const TSS_BY_TYPE: Record<string, number> = { easy: 50, tempo: 75, interval: 90, vma: 100, long_run: 65, trail: 70, hill_repeat: 85, race: 110, recovery: 30, strength: 40 };
export function estimateTSS(w: { duration_seconds?: number | null; type?: string | null; tss?: number | null }): number {
  // Un TSS ou une durée aberrants (NaN, infini, négatif) ne pèsent rien : sinon l'ACWR devenait
  // NaN et déclenchait « Déload recommandé » à tort (crash-test au hasard, 06/11/2026).
  const tss = Number(w.tss);
  if (w.tss != null && Number.isFinite(tss) && tss >= 0) return tss;
  const duree = Number(w.duration_seconds);
  return Math.round(((Number.isFinite(duree) && duree > 0 ? duree : 0) / 3600) * (TSS_BY_TYPE[String(w.type ?? "")] ?? 60));
}
/**
 * La charge (TSS mesuré, sinon estimé) de chacun des `jours` derniers jours de CALENDRIER —
 * indice 0 = aujourd'hui. La base de l'ACWR et de la monotonie (`loadRisk`), exposée pour
 * que la page détaillée trace exactement ce que la carte a additionné.
 */
export function chargesQuotidiennes(
  workouts: { date: string; type?: string | null; duration_seconds?: number | null; tss?: number | null }[],
  jours = 28, aujourdhui = jourLocal(),
): number[] {
  const out = new Array(jours).fill(0);
  for (const w of workouts) {
    const j = String(w.date ?? "").slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(j)) continue;
    const n = ecartJours(j, aujourdhui);
    if (Number.isFinite(n) && n >= 0 && n < jours) out[n] += estimateTSS(w);
  }
  return out;
}

/** Un arrêt : au moins six jours de suite sans charge (le même seuil que la reprise du coach). */
export const JOURS_COUPURE = 6;
/** Au-delà de +30 % d'une semaine à l'autre, l'alerte reste active même après un arrêt.
 *  Une convention de prudence, pas un seuil prouvé. */
export const HAUSSE_SEMAINE_ALERTE = 1.3;
/** Jours à fournir à `loadRisk` : les 28 du ratio, plus de quoi voir en entier un arrêt qui déborde avant eux. */
export const JOURS_LUS_CHARGE = 28 + JOURS_COUPURE - 1;

export type LoadRisk = {
  acwr: number; monotony: number; deload: boolean; level: "ok" | "vigilance" | "deload";
  /** Phrase FRANÇAISE (journaux, lecture humaine). L'interface ne l'affiche plus : elle compose
   *  son texte dans la langue du coureur à partir de `cause` et `hausse` (audit du 17/12/2026 :
   *  « charge aiguë +60 % vs ta moyenne » s'affichait en français sur un tableau de bord anglais). */
  reason: string;
  /** Pourquoi le niveau n'est pas « ok » : `charge` (ACWR > 1,5, hors ratio peu lisible), `monotonie` (> 2,2), `hausse` (ACWR > 1,3). */
  cause: "charge" | "monotonie" | "hausse" | null;
  /** Hausse de la charge aiguë sur la moyenne chronique, en % entier (0 sans base). */
  hausse: number;
  /** La base chronique suffit-elle pour qu'un ratio veuille dire quelque chose ? (≥ MIN_JOURS_CHARGE
   *  journées actives sur 28). Sans elle, `acwr` vaut 0 et ne se lit PAS comme une sous-charge. */
  base?: boolean;
  /** Ratio au-dessus de 1,3 mais gonflé par un arrêt récent, sans hausse brutale d'une semaine à
   *  l'autre : il ne déclenche ni bandeau ni notification, et l'écran le dit « peu lisible ». */
  peuLisible: boolean;
};
export function loadRisk(
  workouts: { date: string; type?: string | null; duration_seconds?: number | null; tss?: number | null }[],
  // Le jour de référence (défaut : aujourd'hui à Paris). La page détaillée passe le SIEN : sans
  // lui, le ratio se lisait sur l'horloge et les barres sur la page — deux jours différents
  // entre minuit à Paris et minuit UTC (test indicateurs rouge le 25/10/2026 à 00 h 30).
  aujourdhui: string = jourLocal(),
): LoadRisk {
  // ⚠️ JOURS DE CALENDRIER, comme partout ailleurs sur le tableau de bord. Les fenêtres
  //    étaient ancrées sur l'heure exacte de l'appel et le découpage quotidien se faisait
  //    en UTC : le ratio bougeait selon le moment de la consultation, et la journée
  //    d'entraînement d'un athlète parisien basculait à 02 h du matin. Le 0,58 affiché
  //    était juste, mais il n'était pas STABLE — et il est lu à côté d'un volume et d'une
  //    charge qui, eux, comptent en cases de calendrier.
  // Une seule lecture jour par jour, partagée avec la page détaillée de l'ACWR
  // (`chargesQuotidiennes`) : 7 jours et 28 jours sont des sommes de la même série.
  const large = chargesQuotidiennes(workouts, JOURS_LUS_CHARGE, aujourdhui);
  const q = large.slice(0, 28);
  const tss7 = q.slice(0, 7).reduce((a, b) => a + b, 0);
  const tss28 = q.reduce((a, b) => a + b, 0);
  // ⚠️ PAS DE RATIO SANS BASE CHRONIQUE (audit du 09/11/2026). Deux séances dans la semaine d'un
  //    nouvel inscrit donnaient 4,00 : « Risque élevé », et le bandeau rouge de décharge en tête
  //    du tableau de bord (« charge aiguë +300 % vs ta moyenne ») — alors que le coach, lui
  //    (`acwrAu`), refuse ce ratio sous MIN_JOURS_CHARGE journées actives sur 28. Même règle ici :
  //    une division par une base maigre n'est pas une surcharge.
  const joursActifs = q.filter((v) => v > 0).length;
  const base = tss28 > 0 && joursActifs >= MIN_JOURS_CHARGE;
  const acwr = base ? Math.round((tss7 / (tss28 / 4)) * 100) / 100 : 0;
  const daily = q.slice(0, 7);
  const mean = daily.reduce((a, b) => a + b, 0) / 7;
  const sd = Math.sqrt(daily.reduce((a, b) => a + (b - mean) ** 2, 0) / 7) || 1;
  const monotony = mean > 0 ? Math.round((mean / sd) * 10) / 10 : 0;
  // ⚠️ APRÈS UN ARRÊT, LA MOYENNE EST CREUSE ET LE RATIO GONFLE TOUT SEUL (21/12/2026). Cas réel :
  //    seize jours sans courir, puis 61, 191 et 234 de charge par semaine (+22 % sur la dernière).
  //    Le ratio donnait 1,78 : « Risque élevé » et bandeau de décharge, alors que le plan montait
  //    doucement. Une vraie hausse (plus de 30 % sur les 7 jours d'avant) alerte toujours.
  let suite = 0, coupure = false;
  for (const v of large) { suite = v > 0 ? 0 : suite + 1; if (suite >= JOURS_COUPURE) coupure = true; }
  const tssAvant = q.slice(7, 14).reduce((a, b) => a + b, 0);
  const peuLisible = acwr > 1.3 && coupure && tss7 <= tssAvant * HAUSSE_SEMAINE_ALERTE;
  const surcharge = acwr > 1.5 && !peuLisible;
  const deload = surcharge || monotony > 2.2;
  const level: LoadRisk["level"] = deload ? "deload" : (acwr > 1.3 || monotony > 1.8 ? "vigilance" : "ok");
  const hausse = acwr > 0 ? Math.round((acwr - 1) * 100) : 0;
  const cause: LoadRisk["cause"] = surcharge ? "charge" : monotony > 2.2 ? "monotonie" : acwr > 1.3 ? "hausse" : null;
  const reason = cause === "charge" ? `charge aiguë +${hausse} % vs ta moyenne`
    : cause === "monotonie" ? "entraînement trop monotone (varie l'intensité, ajoute un vrai repos)"
    : cause === "hausse" ? "charge en hausse — surveille la récupération" : "";
  return { acwr, monotony, deload, level, reason, cause, hausse, base, peuLisible };
}

// Meilleure VMA estimée depuis l'historique : UNIQUEMENT des efforts réellement
// soutenus (FC élevée), sinon on surestime (un footing rapide n'est pas un max).
/**
 * VMA déduite des MEILLEURS EFFORTS mesurés (courbe d'allure intervals.icu, 42 j).
 *
 * De loin la source la plus fiable, et pour une raison simple : une moyenne d'activité
 * divise la distance totale par la durée totale, échauffement et retour au calme
 * compris — elle sous-estime l'effort réel. La courbe d'allure, elle, retient le
 * meilleur segment continu à chaque distance.
 *
 * On prend le MAXIMUM des VMA implicites : chaque effort n'est un révélateur que s'il
 * a été maximal, et un effort non maximal ne peut que sous-estimer. Le plus favorable
 * est donc le plus proche de la vérité.
 */
export function vmaFromPaceCurve(best: { m: number; sec: number }[] | null | undefined): number | null {
  if (!best?.length) return null;
  let top: number | null = null;
  for (const b of best) {
    if (!(b.m > 0) || !(b.sec > 0)) continue;
    const v = vmaFromEffort(b.m / 1000, b.sec);
    if (v != null && (top == null || v > top)) top = v;
  }
  return top;
}

/**
 * LA VMA EFFECTIVE — un seul calcul, pour toute l'application.
 *
 * DÉFAUT RÉEL CORRIGÉ. Quatre chaînes distinctes calculaient la VMA : le coach, le
 * tableau de bord, le profil et `getEffectiveVma`. Elles ne consultaient ni les mêmes
 * sources ni dans le même ordre — le tableau de bord ignorait purement et simplement la
 * courbe d'allure. Relevé sur le compte de production : coach 17,3 km/h, tableau de bord
 * 18,7 km/h, profil 17,3, pour le même athlète au même instant. Chaque commentaire de
 * chaque chaîne affirmait pourtant « garantit le MÊME chiffre côté coach et côté client ».
 *
 * CE QUI A CHANGÉ EN PLUS : LA COURBE ET LA VO2max SE CROISENT.
 * La courbe d'allure ne connaît que ce que l'athlète A COURU. Sans effort maximal récent,
 * son meilleur 5 000 m est une sortie d'entraînement, et la VMA qu'on en déduit est
 * plancher, pas plafond. Constaté : courbe → 17,3 km/h alors que la VO2max mesurée par la
 * montre (63) en donne 18,0 et que le meilleur 10 000 m de la courbe (41'08) est très
 * au-dessous de ce qu'une VO2max de 63 permet. La VO2max n'était jamais consultée : elle
 * était en dernier recours, derrière une courbe qui répond toujours.
 *
 * On retient donc la PLUS HAUTE des deux. Ce n'est pas de l'optimisme : les deux sources
 * ne peuvent que SOUS-estimer (un effort non maximal ne révèle pas le maximum), donc la
 * plus favorable est la plus proche de la vérité. Le même raisonnement que
 * `vmaFromPaceCurve` applique déjà entre ses propres points.
 *
 * Un test enregistré garde la priorité : c'est la seule valeur MESURÉE. Mais il PÉRIME (règle validée
 * par Cyprien le 16/12/2026, voir plus bas `testValable`).
 *
 * ── LA RÈGLE DU 16/12/2026 (proposée par @HeadCoach, validée par Cyprien) ──────────────────────────────
 * DÉFAUT RÉEL : la VMA prenait le MEILLEUR effort des 120 jours, le test ne périmait jamais, et la plus
 * haute des trois sources gagnait. Un 10 km de mars réglait encore les allures d'août ; un effort isolé
 * (GPS qui saute) ou d'avant une coupure fixait toutes les allures. Désormais :
 *  1. le test prime tant qu'il est VALABLE : 120 jours au plus ({@link JOURS_TEST_VMA}), et aucune coupure
 *     ni blessure déclarée depuis. Sinon il est « périmé » (`testPerime`), dit au coureur et au coach ;
 *  2. après une coupure ou une blessure déclarée (`reprise`), seules les mesures POSTÉRIEURES comptent ;
 *     la courbe (42 j) et la VO2max de la montre (non datée chez nous) attendent que leur fenêtre soit
 *     entière après la reprise ; sans aucune mesure depuis, AUCUNE VMA n'est fabriquée (`aRemesurer`) ;
 *  3. un effort est confirmé par un second : `meilleurEffort` retient le 2e meilleur (voir sa doc) ;
 *  4. les efforts sans FC ou en forte descente sont écartés ;
 *  5. aucune décroissance selon l'âge de l'effort : un effort valable compte entier, ou pas du tout.
 */
export type VmaSource = "test" | "courbe" | "vo2max" | "séances" | null;

/** Durée de validité d'un test VMA, en jours : la fenêtre de forme des efforts (`meilleurEffort`), pas une
 *  seconde constante. Un test de plus de 120 jours ne vaut pas mieux qu'un effort de plus de 120 jours. */
export const JOURS_TEST_VMA = 120;
/** Fenêtre de la courbe d'allure d'intervals.icu (`fetchPaceCurve` : `curves=42d`). */
export const JOURS_COURBE = 42;

/**
 * LA REPRISE QUI BORNE LES MESURES : après une coupure (dernier arrêt de plus de 14 jours,
 * `repriseDuDernierArret`) ou une blessure déclarée, seules les mesures datées APRÈS `le` comptent.
 * `le` = la dernière sortie d'avant l'arrêt, ou le jour de la déclaration (un effort du même jour est
 * écarté : la douleur suit souvent la séance qui l'a causée).
 */
export type RepriseVma = {
  cause: "arret" | "blessure";
  /** Dernier jour « d'avant » (AAAA-MM-JJ) : seules les mesures STRICTEMENT postérieures comptent. */
  le: string;
  /** `true` tant qu'aucune sortie n'a suivi l'arrêt (l'athlète n'a pas repris). */
  enCours: boolean;
  /** Le jour de la reprise (première sortie après l'arrêt), ou `null`. */
  repriseLe: string | null;
};

/** Pourquoi un test n'est plus pris comme VMA sûre. */
export type TestPerime = {
  date: string | null;
  raison: "age" | "arret" | "blessure" | "sans-date";
  /** Âge du test en jours (`null` sans date). */
  jours: number | null;
};

const MS_JOUR = 86400000;
/** Jours entre deux dates civiles (`fin - debut`), `NaN` si l'une est illisible. */
function joursEntre(debut: string, fin: string): number {
  const a = Date.parse(`${String(debut).slice(0, 10)}T12:00:00Z`), b = Date.parse(`${String(fin).slice(0, 10)}T12:00:00Z`);
  return Number.isFinite(a) && Number.isFinite(b) ? Math.round((b - a) / MS_JOUR) : Number.NaN;
}

/**
 * LE TEST EST-IL ENCORE UNE VMA SÛRE ? `null` s'il l'est, sinon la raison.
 * Même âge que les efforts : il compte tant que `maintenant − date ≤ 120 jours` (fin du jour du coureur).
 * Il périme aussi dès qu'une coupure ou une blessure déclarée lui est POSTÉRIEURE : un test fait AVANT un
 * arrêt de six semaines ne dit plus rien des allures du retour.
 */
export function testValable(testedAt: string | null | undefined, maintenant: number, reprise: RepriseVma | null | undefined): TestPerime | null {
  const date = /^\d{4}-\d{2}-\d{2}/.test(String(testedAt ?? "")) ? String(testedAt).slice(0, 10) : null;
  const t = date ? new Date(date).getTime() : Number.NaN;
  // Sans date, on ne peut pas dire qu'il est récent : on le dit, on ne le suppose pas.
  if (!date || !Number.isFinite(t)) return { date: null, raison: "sans-date", jours: null };
  const jours = Math.floor((maintenant - t) / MS_JOUR);
  if (maintenant - t > JOURS_TEST_VMA * MS_JOUR) return { date, raison: "age", jours };
  if (reprise && !(date > reprise.le)) return { date, raison: reprise.cause, jours };
  return null;
}

export function effectiveVma(i: {
  /** `performance_baselines.vma_kmh` — un vrai test, s'il existe. */
  vmaStored?: number | null;
  /** `performance_baselines.tested_at` — OBLIGATOIRE dès qu'un test est passé : sans date, il périme. */
  testedAt?: string | null;
  /** `profiles.pace_curve.best` — meilleurs efforts continus. */
  paceCurveBest?: { m: number; sec: number }[] | null;
  /** `profiles.pace_curve.at` — jour du relevé de la courbe (elle couvre les 42 jours qui le précèdent). */
  courbeAu?: string | null;
  /** VO2max mesurée par la montre (`profiles.garmin_vo2max`). */
  garminVo2?: number | null;
  /** Les efforts soutenus de l'historique, DÉJÀ bornés à la reprise (`vmaDesSeances`). */
  fromRuns?: number | null;
  /** La dernière coupure ou blessure déclarée (`repriseVma`), `null` sans. */
  reprise?: RepriseVma | null;
  /** L'instant d'où se comptent les âges (fin du jour du coureur par défaut). */
  maintenant?: number;
}): { vma: number | null; source: VmaSource; testPerime: TestPerime | null; aRemesurer: boolean } {
  const maintenant = i.maintenant ?? repereDuJourCoureur();
  const reprise = i.reprise ?? null;
  const jour = aujourdhui(FUSEAU_DEFAUT, new Date(maintenant));
  let testPerime: TestPerime | null = null;
  if (i.vmaStored != null && i.vmaStored > 0) {
    testPerime = testValable(i.testedAt, maintenant, reprise);
    if (!testPerime) return { vma: i.vmaStored, source: "test", testPerime: null, aRemesurer: false };
  }
  // LA COURBE : 42 jours de meilleurs efforts, sans dire de quelle séance vient chaque point. Elle ne compte
  // donc que si TOUTE sa fenêtre est postérieure à la reprise, et si elle n'est pas plus vieille que la
  // fenêtre de forme (un relevé de mai ne pilote pas décembre, même raison que les efforts).
  const ageCourbe = i.courbeAu ? joursEntre(i.courbeAu, jour) : Number.NaN;
  const courbeLisible = !i.courbeAu || (Number.isFinite(ageCourbe) && ageCourbe <= JOURS_TEST_VMA);
  const courbeApresReprise = !reprise || (!!i.courbeAu && joursEntre(reprise.le, i.courbeAu) > JOURS_COURBE);
  const curve = courbeLisible && courbeApresReprise ? vmaFromPaceCurve(i.paceCurveBest) : null;
  // LA VO2max DE LA MONTRE : une valeur non datée chez nous (le dernier relevé du wellness). Après une
  // reprise, on ne peut pas prouver qu'elle est postérieure : elle attend, comme la courbe, que la reprise
  // ait {@link JOURS_COURBE} jours de sorties (choix du 16/12/2026, écrit dans le rapport : aucune durée sourcée de la
  // mise à jour de la VO2max des montres n'est connue ; on reprend la fenêtre de la courbe plutôt qu'en
  // inventer une). Sans cette garde, une VO2max d'avant une coupure l'emportait sur « à remesurer ».
  // Comptés depuis la REPRISE (la première sortie d'après l'arrêt), pas depuis le début de l'arrêt : la
  // montre ne remet sa VO2max à jour qu'avec des sorties courues.
  const vo2Apres = !reprise || (!reprise.enCours && joursEntre(reprise.repriseLe ?? reprise.le, jour) > JOURS_COURBE);
  const vo2 = vo2Apres && i.garminVo2 != null && i.garminVo2 > 0 ? vmaFromVo2max(i.garminVo2) : null;
  const runs = i.fromRuns != null && i.fromRuns > 0 ? i.fromRuns : null;
  // LES SOURCES RESTANTES SE COMPARENT, la plus haute gagne — et on NOMME celle qui a gagné,
  // pour que l'athlète puisse vérifier d'où sort son chiffre au lieu de le subir.
  //
  // Les efforts réels ne sont plus un simple REPLI : depuis qu'ils sont relus dans leurs
  // conditions (chaleur), ils redeviennent la mesure la plus directe qu'on ait. Les
  // reléguer derrière une courbe d'allure polluée par un été à 31 °C revenait à jeter
  // la meilleure donnée disponible. ⚠️ Le « max » ne réintroduit pas le défaut : chaque source a
  // DÉJÀ passé sa propre garde (2e effort, reprise, âge) avant d'entrer ici.
  const candidats: { v: number; s: VmaSource }[] = [
    ...(curve != null ? [{ v: curve, s: "courbe" as const }] : []),
    ...(vo2 != null ? [{ v: vo2, s: "vo2max" as const }] : []),
    ...(runs != null ? [{ v: runs, s: "séances" as const }] : []),
  ];
  // Après une coupure ou une blessure, sans aucune mesure depuis : à remesurer, on ne fabrique rien.
  if (!candidats.length) return { vma: null, source: null, testPerime, aRemesurer: reprise != null };
  const gagnant = candidats.reduce((a, b) => (b.v > a.v ? b : a));
  return { vma: gagnant.v, source: gagnant.s, testPerime, aRemesurer: false };
}

/**
 * L'effort qui donne la VMA « séances » : sa valeur, de QUAND et de QUOI il date.
 * `efforts` : le nombre d'efforts valables de la fenêtre (1 = une seule séance, gardée telle quelle).
 * `aussiFixePar` : la date de l'AUTRE effort dont la sortie de la fenêtre changerait le chiffre (le
 * meilleur, quand le 2e est retenu et qu'un 3e attend derrière), sinon `null`.
 */
export type MeilleurEffort = { vma: number; date: string | null; distanceKm: number; efforts: number; aussiFixePar: string | null };

export function bestVmaFromWorkouts(
  ...args: Parameters<typeof meilleurEffort>
): number | null {
  return meilleurEffort(...args)?.vma ?? null;
}

/**
 * PERTE NETTE DE DÉNIVELÉ au-delà de laquelle un effort « en descente » ne dit pas la VMA : 1 m par km.
 * SOURCE : World Athletics, homologation des records sur route : la baisse d'altitude entre le départ et
 * l'arrivée ne doit pas dépasser 1/1000 (1 m par km), faute de quoi la course n'est pas homologuable (un
 * marathon de Boston, à environ 3 m/km de perte nette, ne l'est pas). La perte nette d'une séance, c'est
 * exactement `D− − D+` (altitude de départ moins altitude d'arrivée).
 * ⚠️ Le dénivelé d'une montre est bruité : sur une boucle plate, D− et D+ peuvent différer de quelques
 * mètres. La garde ne peut qu'ÉCARTER un effort (jamais gonfler la VMA), et un écart de 1 m par km sur
 * 10 km, c'est déjà 10 m de plus en descente qu'en montée.
 * Une séance sans dénivelé enregistré (0 / 0, la valeur par défaut de la colonne) n'est pas écartée.
 */
export const PERTE_NETTE_MAX_M_PAR_KM = 1;

/** Distance minimale d'un effort retenu (km) : en deçà, la VMA tirée du chrono n'est pas fiable. */
export const EFFORT_MIN_KM = 2;
/** Part de la FC max qu'un effort doit atteindre EN MOYENNE sur la séance pour être dit maximal. */
export const EFFORT_PART_FC_MAX = 0.85;

export function effortEnDescente(w: { distance_km?: number | null; elevation_gain_m?: number | null; elevation_loss_m?: number | null }): boolean {
  const km = Number(w.distance_km), dPlus = Number(w.elevation_gain_m), dMoins = Number(w.elevation_loss_m);
  if (!(km > 0) || w.elevation_loss_m == null || w.elevation_gain_m == null || !Number.isFinite(dPlus) || !Number.isFinite(dMoins)) return false;
  return dMoins > dPlus && (dMoins - dPlus) / km > PERTE_NETTE_MAX_M_PAR_KM;
}

/**
 * ⚠️ LA MÊME RECHERCHE, MAIS QUI DIT D'OÙ VIENT LE CHIFFRE. « 19,8 km/h — VMA estimée »
 * ne permettait pas de savoir si la carte suivait la forme ou datait de six mois
 * (question du 28/09/2026 : « est-ce que ça se met régulièrement à jour ? »). Elle suit :
 * c'était un semi du 24/08, relu à 23,9 °C. Il faut pouvoir le LIRE.
 *
 * ⚠️ DEPUIS LE 16/12/2026, CE N'EST PLUS LE MEILLEUR EFFORT, C'EST L'EFFORT CONFIRMÉ. Un effort isolé
 * (GPS qui saute, course en descente mal relevée) fixait à lui seul toutes les allures. On retient le
 * 2e MEILLEUR effort : aucun seuil de « proximité » sourcé n'existe dans le code pour dire qu'un second
 * effort « confirme » le premier, on n'en invente pas. Avec un seul effort valable, on le garde, comme
 * avant (`efforts: 1`). Deux lignes identiques (même jour, même distance, même durée : une séance
 * importée deux fois) ne comptent qu'une fois : une séance ne se confirme pas elle-même.
 * ÉCARTÉS : les efforts sans FC (on ne peut pas dire qu'ils étaient maximaux) et ceux en forte descente
 * (`effortEnDescente`). AUCUNE décroissance selon l'âge : dans la fenêtre, un effort compte entier.
 */
export function meilleurEffort(
  workouts: { date?: string; distance_km?: number | null; duration_seconds?: number | null; type?: string | null; avg_hr?: number | null;
    /** Température du jour de la séance. Sans elle, aucune correction n'est appliquée. */
    weather_temp_c?: number | null;
    elevation_gain_m?: number | null; elevation_loss_m?: number | null }[],
  maxHr?: number | null,
  /**
   * Fenêtre de FORME (jours). Sans elle, un record vieux de cinq mois sert encore de
   * base aux allures prescrites. Constaté en production : une VMA de 19,8 km/h issue
   * d'un 10 km de mars pilotait encore les séances d'août, produisant des fractionnés
   * plus rapides que le record de l'athlète sur la distance. On prescrit sur la forme
   * du moment, pas sur le souvenir du pic.
   */
  windowDays = 120,
  /** Acclimatation à la chaleur (≤ 1) : un athlète acclimaté souffre moins, on corrige moins. */
  heatFactor = 1,
  /**
   * L'instant d'où se compte la fenêtre. Le coach passe la fin du jour du coureur
   * (`finDuJourCoureur`) : à l'heure du serveur (UTC), un effort à J-120 comptait encore entre
   * minuit et 1 h (2 h l'été) à Paris, et la VMA, donc toutes les allures, changeait au matin
   * (@HeadCoach, 16/11/2026 : 17 puis 15,2 km/h, 29 s/km au seuil).
   */
  maintenant = repereDuJourCoureur(),
  /** Après une coupure ou une blessure déclarée : seuls les efforts STRICTEMENT postérieurs à ce jour comptent. */
  apresLe: string | null = null,
): MeilleurEffort | null {
  const now = maintenant;
  const vus = new Set<string>();
  const valables: { vma: number; date: string | null; distanceKm: number }[] = [];
  for (const w of workouts) {
    if (w.date && (now - new Date(w.date).getTime()) > windowDays * 86400000) continue;
    if (apresLe && !(String(w.date ?? "").slice(0, 10) > apresLe)) continue;
    if (!w.distance_km || w.distance_km < EFFORT_MIN_KM || !w.duration_seconds) continue;
    if (/strength|renfo|muscu/i.test(String(w.type ?? ""))) continue;
    // Sans FC, rien ne dit que l'effort était maximal : écarté (règle du 16/12/2026).
    if (!(Number(w.avg_hr) > 0)) continue;
    // Effort vraiment maximal exigé : si on a la FC max, il faut ≥ 85 % de la FC max.
    if (maxHr && maxHr > 120 && w.avg_hr != null && w.avg_hr < maxHr * EFFORT_PART_FC_MAX) continue;
    // Une descente nette gonfle le chrono : écartée (World Athletics, 1 m par km).
    if (effortEnDescente(w)) continue;
    const cle = `${String(w.date ?? "").slice(0, 10)}|${w.distance_km}|${w.duration_seconds}`;
    if (vus.has(cle)) continue;
    vus.add(cle);
    // L'effort est relu DANS SES CONDITIONS : un 10 km à 31 °C ne vaut pas le même
    // chrono qu'à 13 °C, et le lire brut faisait s'effondrer la VMA chaque été.
    const sec = dureeEnConditionsNeutres(w.duration_seconds, w.distance_km, w.weather_temp_c, heatFactor);
    const v = vmaFromEffort(w.distance_km, sec);
    if (v != null) valables.push({ vma: v, date: w.date ? String(w.date).slice(0, 10) : null, distanceKm: w.distance_km });
  }
  if (!valables.length) return null;
  // Tri stable : à VMA égale, le plus récent d'abord (il restera le plus longtemps dans la fenêtre).
  valables.sort((a, b) => b.vma - a.vma || String(b.date ?? "").localeCompare(String(a.date ?? "")));
  if (valables.length === 1) return { ...valables[0], efforts: 1, aussiFixePar: null };
  return { ...valables[1], efforts: valables.length, aussiFixePar: valables.length >= 3 ? valables[0].date : null };
}
