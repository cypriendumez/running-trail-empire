// ─────────────────────────────────────────────────────────────────────────────
//  LE COUREUR À PETIT VOLUME. Duel à l'aveugle du 26/12/2026 : une débutante à 7 km par semaine en recevait 15, avec une
//  VMA. Le plancher de volume (15 km, 20 pour la feuille de route) servait au compte dont on ne sait rien ; il écrasait
//  celui dont on connaît les semaines. Règles de @HeadCoach (choix prudents de Pacevo, pas des mesures) :
//   · la semaine monte de 10 % ou de 1,5 km, le plus grand des deux, sans dépasser un quart de plus ;
//   · le plus petit footing suit la sortie habituelle, 15 minutes au moins ;
//   · pas de séance dure sous 15 km par semaine, ni tant que la plus longue sortie dure moins de 40 minutes, ni la
//     première année avant huit semaines régulières.
//  Tout se lit sur ce qui a été COURU ; habitude inconnue (moins de trois semaines courues) : rien ne change ici.
// ─────────────────────────────────────────────────────────────────────────────

type Sortie = { date: string; distance_km?: number | null; duration_seconds?: number | null };

/** Sous ce volume hebdomadaire, aucune séance dure. */
export const VOLUME_SANS_DURE_KM = 15;
/** Au-delà, la durée de la plus longue sortie ne compte plus : un coureur rapide couvre 8 km en moins de 40 minutes. */
export const VOLUME_ETABLI_KM = 25;
export const LONGUE_MIN_MINUTES = 40;
export const SEMAINES_REGULIERES = 8;
const FOOTING_PLANCHER_MINUTES = 15;

const ecart = (de: string, a: string) => Math.round((Date.parse(`${a.slice(0, 10)}T12:00:00Z`) - Date.parse(`${de.slice(0, 10)}T12:00:00Z`)) / 86400000);
const mediane = (v: number[]) => { const t = [...v].sort((a, b) => a - b); return t.length ? t[Math.floor((t.length - 1) / 2)] : null; };

/** Semaines (glissantes, sur les huit dernières) avec au moins deux sorties. */
export function semainesRegulieres(courses: readonly Sortie[], aujourdhui: string): number {
  return Array.from({ length: SEMAINES_REGULIERES }, (_, k) => new Set(courses
    .filter((w) => { const e = ecart(w.date, aujourdhui); return (w.distance_km ?? 0) > 0 && e >= 1 + 7 * k && e <= 7 + 7 * k; })
    .map((w) => w.date.slice(0, 10))).size >= 2).filter(Boolean).length;
}

/** Le volume est-il trop petit, ou trop récent, pour porter une séance dure ? */
export function petitVolume(o: { habitudeKm: number | null; anneesCourse: number | null; courses: readonly Sortie[]; aujourdhui: string }): boolean {
  if (o.habitudeKm == null || !(o.habitudeKm > 0)) return false;
  if (o.habitudeKm < VOLUME_SANS_DURE_KM) return true;
  if (o.habitudeKm < VOLUME_ETABLI_KM) {
    const longues = o.courses.filter((w) => { const e = ecart(w.date, o.aujourdhui); return e >= 0 && e <= 30; }).map((w) => (w.duration_seconds ?? 0) / 60).filter((m) => m > 0);
    if (longues.length && Math.max(...longues) < LONGUE_MIN_MINUTES) return true;
  }
  return o.anneesCourse != null && o.anneesCourse < 1 && semainesRegulieres(o.courses, o.aujourdhui) < SEMAINES_REGULIERES;
}

/** Ce qu'il tient quand rien ne le gêne : sa meilleure semaine des huit dernières, sans dépasser ce qu'il a déjà tenu quatre fois (`demontreKm`)
 *  ni une fois et demie son habitude : celui qui a choisi de courir moitié moins n'est pas ramené d'un coup à son ancien volume. */
export function volumeTenuKm(demontreKm: number | null, habitudeKm: number | null, courses: readonly Sortie[], aujourdhui: string): number {
  const semaines = [0, 1, 2, 3, 4, 5, 6, 7].map((k) => courses.reduce((t, w) => { const e = ecart(w.date, aujourdhui); return e >= 1 + 7 * k && e <= 7 + 7 * k ? t + (w.distance_km ?? 0) : t; }, 0));
  return Math.floor(Math.min(demontreKm ?? 0, Math.max(...semaines), (habitudeKm ?? 0) * 1.5));
}

/**
 * Le plancher de volume de la semaine, ramené à ce que ce coureur peut ajouter à la sienne.
 * ⚠️ `tenuKm` (`volumeTenuKm`) ARRÊTE LA CHUTE (relecture du 26/12/2026) : la cible suivait l'habitude, l'habitude
 * suivait les séances manquées, et 12 km par semaine en devenaient 7 en sautant un jeudi sur deux.
 */
export function plancherPetitVolume(plancherKm: number, habitudeKm: number | null, tenuKm: number | null = null): number {
  if (habitudeKm == null || !(habitudeKm > 0) || habitudeKm >= plancherKm) return plancherKm;
  const hausse = Math.min(Math.max(1.5, habitudeKm * 0.1), habitudeKm * 0.25);
  // En kilomètres entiers, comme la cible ; un kilomètre de plus au moins, sinon 3 km n'en deviendraient jamais 4.
  return Math.min(plancherKm, Math.max(Math.floor(habitudeKm) + 1, Math.floor(habitudeKm + hausse), tenuKm ?? 0));
}

/** Le plus petit footing (km) d'un coureur à petit volume, ou `null` : le plancher ordinaire de 25 minutes vaut. */
export function plancherFootingPetitVolume(o: { habitudeKm: number | null; courses: readonly Sortie[]; aujourdhui: string; ordinaireKm: number; sortiesVoulues?: number | null }): number | null {
  if (o.habitudeKm == null || !(o.habitudeKm > 0) || o.habitudeKm >= VOLUME_ETABLI_KM) return null;
  const s = o.courses.filter((w) => { const e = ecart(w.date, o.aujourdhui); return e >= 0 && e <= 42 && (w.distance_km ?? 0) > 0; });
  const habituelle = mediane(s.map((w) => w.distance_km!));
  if (habituelle == null) return null;
  const km = s.filter((w) => (w.duration_seconds ?? 0) > 0), min = km.reduce((t, w) => t + w.duration_seconds! / 60, 0), dist = km.reduce((t, w) => t + w.distance_km!, 0);
  // 15 minutes à SON allure courue ; durées inconnues : 2 km.
  const quinze = min > 0 ? (FOOTING_PLANCHER_MINUTES * dist) / min : 2;
  // Il veut courir plus souvent qu'il ne le fait : la sortie de plus est courte (2 km au moins), les autres ne s'allongent pas (second duel).
  const enPlus = o.sortiesVoulues != null && o.sortiesVoulues > Math.round(new Set(s.map((w) => w.date.slice(0, 10))).size / 6);
  const p = Math.round((enPlus ? Math.max(quinze, 2) : Math.max(quinze, habituelle)) * 2) / 2;
  return p < o.ordinaireKm ? p : null;
}

/** Le plus long footing (km) des quatre dernières semaines, la sortie longue de chaque semaine mise à part ; `null` si trop peu de sorties. */
export function footingHabituel(courses: readonly Sortie[], aujourdhui: string): number | null {
  const restes = [0, 1, 2, 3].flatMap((k) => courses.filter((w) => { const e = ecart(w.date, aujourdhui); return (w.distance_km ?? 0) > 0 && e >= 1 + 7 * k && e <= 7 + 7 * k; })
    .map((w) => w.distance_km!).sort((a, b) => b - a).slice(1));
  return restes.length >= 4 ? Math.max(...restes) : null;
}
/** Un footing ne s'allonge que de 15 %, ou de 1,5 km : 9 km n'en deviennent pas 13 d'une semaine à l'autre (second duel, 26/12/2026). */
export const footingPlafond = (habituelKm: number) => Math.round(Math.max(habituelKm * 1.15, habituelKm + 1.5) * 2) / 2;
