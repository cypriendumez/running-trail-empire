/**
 * LE SOMMEIL ET LE CŒUR ENVOYÉS PAR GARMIN (25/12/2026) : conversion pure, aucun réseau.
 *
 * Mêmes bornes que par intervals.icu (`wellnessRow`) : une mesure absente reste NULL, jamais 0.
 * La nuit porte la date que Garmin Connect lui donne, celle du réveil.
 */
import { RESPIRATION_MAX, SPO2_MIN, ligneSommeil, ligneVfc, mesure, type LigneSommeilEcrite, type LigneVfcEcrite } from "@/lib/intervals/wellnessRow";
import type { MetriquesGarmin, PointVo2 } from "@/lib/intervals/metriquesGarmin";

type Entree = Record<string, unknown>;
export type NuitGarmin = Omit<LigneSommeilEcrite, "source" | "deep_sleep_min" | "light_sleep_min" | "rem_sleep_min"> & {
  deep_sleep_min: number | null; light_sleep_min: number | null; rem_sleep_min: number | null; awake_min: number | null; source: "garmin";
};

/** Sans relevé de la montre (heures tapées à la main, montre retirée), une durée n'est pas une mesure. */
const SANS_MESURE = new Set(["MANUAL", "OFF_WRIST"]);
/** Les versions sur lesquelles Garmin ne reviendra pas. Toute autre, ou aucune, est provisoire. */
const DEFINITIVES = new Set(["AUTO_FINAL", "ENHANCED_FINAL", "AUTO_MANUAL", "DEVICE"]);
/** Une nuit provisoire finie depuis moins longtemps que ça : le coureur dort peut-être encore. */
const DELAI_REVEIL_MS = 60 * 60_000;
/** Avant 10 h CHEZ LE COUREUR, une nuit provisoire a pu être coupée par un réveil à 4 h : il se rendort. */
const HEURE_NUIT_FINIE = 10;

const jourDe = (e: Entree): string | null => (typeof e.calendarDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(e.calendarDate) ? e.calendarDate : null);
const secondes = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : null);
const enMinutes = (v: unknown): number | null => { const s = secondes(v); return s == null ? null : Math.round(s / 60); };

/** Moyenne des relevés plausibles d'une nuit, ou `null` sans aucun relevé. */
function moyenne(v: unknown, min: number, max: number): number | null {
  if (!v || typeof v !== "object") return null;
  const n = Object.values(v).filter((x): x is number => mesure(x) != null && (x as number) >= min && (x as number) <= max);
  return n.length ? n.reduce((a, b) => a + b, 0) / n.length : null;
}

/** 10 h, heure du coureur, le jour que porte l'envoi. Sans décalage horaire donné par Garmin : 10 h UTC. */
export function matineeFinie(e: Entree): number {
  const decalage = typeof e.startTimeOffsetInSeconds === "number" && Number.isFinite(e.startTimeOffsetInSeconds) ? e.startTimeOffsetInSeconds : 0;
  return Date.parse(`${jourDe(e)}T00:00:00Z`) + HEURE_NUIT_FINIE * 3600_000 - decalage * 1000;
}

/** L'heure du réveil, ou `null` si Garmin ne donne pas de quoi la calculer. */
function reveil(e: Entree): number | null {
  const debut = mesure(e.startTimeInSeconds), duree = secondes(e.durationInSeconds);
  return debut == null || duree == null ? null : (debut + duree + (secondes(e.awakeDurationInSeconds) ?? 0)) * 1000;
}

/** `finale` : Garmin n'y reviendra plus. `tropTot` : à garder de côté, sans la donner encore au coach. */
export type NuitLue = { ligne: NuitGarmin; debut: number | null; fin: number | null; finale: boolean; tropTot: boolean };

export function nuitDe(e: Entree, userId: string, maintenant: number): NuitLue | null {
  const validation = typeof e.validation === "string" ? e.validation : "";
  if (SANS_MESURE.has(validation)) return null;
  const base = ligneSommeil(userId, {
    id: jourDe(e), sleepSecs: mesure(e.durationInSeconds), sleepScore: mesure((e.overallSleepScore as Entree | null | undefined)?.value),
    spO2: moyenne(e.timeOffsetSleepSpo2, SPO2_MIN, 100), respiration: moyenne(e.timeOffsetSleepRespiration, 1, RESPIRATION_MAX),
  });
  if (!base) return null;
  const profond = enMinutes(e.deepSleepDurationInSeconds), leger = enMinutes(e.lightSleepDurationInSeconds);
  // Seules les montres « ENHANCED » savent voir le sommeil paradoxal : ailleurs, un 0 veut dire « pas mesuré ».
  const paradoxal = enMinutes(e.remSleepInSeconds);
  const vues = (profond ?? 0) + (leger ?? 0) + (paradoxal ?? 0) > 0;
  const ligne: NuitGarmin = {
    ...base, source: "garmin", awake_min: enMinutes(e.awakeDurationInSeconds),
    deep_sleep_min: vues ? profond : null, light_sleep_min: vues ? leger : null,
    rem_sleep_min: vues && (paradoxal || validation.startsWith("ENHANCED")) ? paradoxal : null,
  };
  // ⚠️ MONTRE SYNCHRONISÉE À 3 H DU MATIN : la nuit tient encore en 3 h, et le coach allégerait la séance pour une
  // « mauvaise nuit » qui n'est pas finie. Même au-dessus de 6 h : la dette de sommeil se juge sur l'habitude du
  // coureur, et 6 h 05 en est loin pour qui dort 8 h 30. Gardée de côté (`garmin_nuits`), relue une heure après le réveil, et pas avant 10 h chez lui.
  const fin = reveil(e), finale = DEFINITIVES.has(validation);
  return {
    ligne, debut: mesure(e.startTimeInSeconds), fin: fin == null ? null : Math.round(fin / 1000), finale,
    tropTot: !finale && maintenant < Math.max(fin == null ? 0 : fin + DELAI_REVEIL_MS, matineeFinie(e)),
  };
}

export type NuitConnue = { debut: number | null; fin: number | null; finale: boolean; minutes: number };
/**
 * La nuit reçue remplace-t-elle celle qu'on a pour ce jour ? Deux sommeils qui se chevauchent sont deux versions du
 * MÊME (Garmin corrige aussi l'heure du coucher) : la dernière fait foi même plus courte, sauf une provisoire en retard.
 * Garmin envoie les siestes à part, jamais ici. S'il venait quand même deux sommeils séparés pour un jour : le plus long.
 */
export function remplaceNuit(n: NuitLue, connue: NuitConnue | null): boolean {
  if (!connue) return true;
  const chevauche = n.debut != null && connue.debut != null && (n.debut === connue.debut
    || (n.fin != null && connue.fin != null && n.debut < connue.fin && connue.debut < n.fin));
  if (chevauche) return n.finale || !connue.finale;
  return n.ligne.total_sleep_min >= connue.minutes;
}

/** La VFC de la nuit, en rMSSD : celle que Garmin mesure. */
export const vfcDe = (e: Entree, userId: string): LigneVfcEcrite | null => ligneVfc(userId, { id: jourDe(e), hrv: mesure(e.lastNightAvg) });

const entre = (v: unknown, min: number, max: number): number | null => { const m = mesure(v); return m != null && m >= min && m <= max ? m : null; };
const JOURS_REPOS = 3;

/**
 * FC de repos et VO2max COURSE (celle du vélo est une autre mesure). `null` : rien à écrire.
 * Un résumé vieux de plusieurs jours ne remplace pas la FC de repos du moment.
 */
export function metriquesDe(resumes: Entree[], mesures: Entree[], maintenant: number, reposLe: string | null = null): { metriques: MetriquesGarmin; reposLe: string | null } | null {
  const plancher = new Date(maintenant - JOURS_REPOS * 86_400_000).toISOString().slice(0, 10);
  // `reposLe` : le jour de la valeur en base. Un résumé d'avant-hier arrivé en retard ne la remplace pas.
  const limite = reposLe && reposLe > plancher ? reposLe : plancher;
  const repos = resumes.map((e) => ({ jour: jourDe(e), v: entre(e.restingHeartRateInBeatsPerMinute, 25, 130) }))
    .filter((x): x is { jour: string; v: number } => x.jour != null && x.jour >= limite && x.v != null)
    .sort((a, b) => a.jour.localeCompare(b.jour)).at(-1) ?? null;
  const vo2 = mesures.map((e) => ({ date: jourDe(e), v: entre(e.vo2Max, 15, 100) }))
    .filter((x): x is PointVo2 => x.date != null && x.v != null);
  if (repos == null && !vo2.length) return null;
  return { reposLe: repos?.jour ?? null, metriques: {
    vo2max: null, restingHR: repos?.v ?? null, lthr: null, maxHR: null, thresholdPaceSecPerKm: null, ctl: null, atl: null, rampRate: null,
    vo2maxHistory: vo2, updatedAt: new Date(maintenant).toISOString(),
  } };
}
