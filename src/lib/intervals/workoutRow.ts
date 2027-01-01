// ─────────────────────────────────────────────────────────────────────────────
//  CONSTRUCTION D'UNE LIGNE `workouts` DEPUIS UNE ACTIVITÉ intervals.icu
//
//  Cette conversion existait en DEUX exemplaires divergents, et c'est là que se sont
//  logés plusieurs défauts silencieux :
//    · `average_cadence * 2` sans arrondi → 176.54 dans une colonne smallint →
//      Postgres rejetait la LIGNE ENTIÈRE (22P02) et 98 séances n'ont jamais existé ;
//    · `avg_stride_length` et `avg_vertical_oscillation` — des noms de champs qui
//      N'EXISTENT PAS chez intervals.icu (les vrais sont `average_*`) → deux colonnes
//      vides à 100 % pendant que le coach avait pour consigne de les analyser ;
//    · le SPORT confondu avec le RÔLE de la séance → la randonnée comptée en volume
//      de course.
//
//  Un seul endroit, testé contre des activités réelles.
// ─────────────────────────────────────────────────────────────────────────────
import { departDuFichier, memeDepart, PREFIXE_CSV_GARMIN } from "@/lib/garmin/csv";
import { debutActivite } from "@/lib/enregistrer/dejaMontre";
import { sportOf } from "./sport";

/** Champs d'une activité intervals.icu effectivement lus. Les noms sont EXACTS : toute
 *  faute de frappe ici produit une colonne vide sans la moindre erreur. */
// `| null` partout : l'API renvoie explicitement null pour tout capteur absent, et un
// type qui ne l'admet pas force des conversions qui masquent les vraies erreurs.
type N = number | null | undefined;
export type IcuActivity = {
  /** Le départ en temps universel. */
  start_date?: string | null;
  id?: string | null; name?: string | null; type?: string | null; start_date_local?: string | null;
  moving_time?: N; elapsed_time?: N; distance?: N;
  total_elevation_gain?: N; total_elevation_loss?: N;
  average_heartrate?: N; max_heartrate?: N; average_speed?: N;
  average_watts?: N; max_watts?: N; average_cadence?: N;
  icu_training_load?: N; icu_tss?: N; aerobic_te?: N;
  average_vertical_oscillation?: N; average_vertical_ratio?: N;
  average_stride?: N; icu_hrr?: { hrr?: N } | null;
  decoupling?: N; average_temp?: N; gap?: N;
  icu_hr_zone_times?: number[] | null; icu_intensity?: N;
  /** Le nom de la montre (« COROS PACE 4 », « Garmin Forerunner 165 »), s'il est connu. */
  device_name?: string | null;
};

/**
 * Le nom de la montre tel qu'on l'affiche, ou `null`. Jamais deviné : intervals.icu le donne
 * ou non. Borné (un nom de 2 000 caractères n'est pas une montre) et sans retour à la ligne.
 */
export function nomAppareil(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const n = v.replace(/\s+/g, " ").trim();
  return n && n.length <= 60 ? n : null;
}

/** Colonnes entières en base : y écrire un flottant fait échouer toute la ligne. */
export const INTEGER_COLUMNS = [
  "duration_seconds", "elevation_gain_m", "elevation_loss_m", "avg_hr", "max_hr",
  "avg_power_watts", "max_power_watts", "avg_cadence_spm", "ground_contact_ms",
  "intensity_pct", "hrr_bpm",
] as const;

const ri = (v: number | null | undefined) => (v != null && Number.isFinite(v) ? Math.round(v) : null);

export function buildWorkoutRow(
  act: IcuActivity,
  opts: {
    userId: string; type: string; hasNewCols?: boolean;
    /**
     * La température de l'AIR au milieu de la séance (lib/weather/temperatureSeances), ou
     * absente. ⚠️ JAMAIS `act.average_temp` : c'est le capteur du poignet, 12 °C trop haut en
     * hiver (Cyprien, 07/11/2026). Absente → la clé n'est pas écrite : une mise à jour ne
     * remplace pas une vraie température déjà enregistrée par un vide.
     */
    tempAir?: number | null;
    /** La colonne `appareil` existe (migration 054) : on y écrit la montre, si elle est connue. */
    hasAppareil?: boolean;
    /** La colonne `debut` existe (migrations 064 et 065). */
    hasDebut?: boolean;
  },
): Record<string, unknown> {
  // Absente → la clé n'est pas écrite : une mise à jour n'efface pas une montre déjà connue.
  const appareil = opts.hasAppareil ? nomAppareil(act.device_name) : null;
  const debut = opts.hasDebut ? debutActivite(act.start_date) : null;
  const title = act.name ?? opts.type;
  return {
    user_id: opts.userId,
    title,
    type: opts.type,
    date: String(act.start_date_local ?? "").split("T")[0],
    ...(appareil ? { appareil } : {}),
    ...(debut ? { debut } : {}),
    ...(opts.hasNewCols === false ? {} : {
      sport: sportOf(act.type),
      external_id: act.id != null ? String(act.id) : null,
      // Le ratio vertical est le meilleur marqueur d'économie de course : il rapporte
      // l'oscillation à la longueur de foulée, donc il ne dépend pas de la taille.
      vertical_ratio_pct: act.average_vertical_ratio != null
        ? Math.round(act.average_vertical_ratio * 100) / 100 : null,
      // `icu_hrr` est un OBJET ; seule la chute de FC nous intéresse.
      hrr_bpm: ri(act.icu_hrr?.hrr),
    }),
    // ⚠️ `duration_seconds` est NOT NULL avec `CHECK (duration_seconds > 0)` en base (relevé
    // le 17/12/2026) : une durée absente ne peut pas y rester absente. Le plancher d'1 s reste,
    // faute de mieux (le changer demande une migration : colonne facultative).
    duration_seconds: Math.max(1, ri(act.moving_time ?? act.elapsed_time) ?? 1),
    distance_km: act.distance ? act.distance / 1000 : null,
    // ⚠️ UN DÉNIVELÉ ABSENT N'EST PAS « 0 m » (17/12/2026). Les colonnes acceptent null (vérifié
    // en base) : `?? 0` inscrivait comme mesure un plat qui n'a jamais été mesuré (tapis, montre
    // sans baromètre), et les cumuls de D+ le comptaient. Null = inconnu, affiché « — ».
    elevation_gain_m: ri(act.total_elevation_gain),
    elevation_loss_m: ri(act.total_elevation_loss),
    avg_hr: ri(act.average_heartrate),
    max_hr: ri(act.max_heartrate),
    avg_pace_min_km: act.average_speed ? Math.min(999, 1000 / 60 / act.average_speed) : null,
    avg_power_watts: ri(act.average_watts),
    max_power_watts: ri(act.max_watts),
    // La cadence de l'API est en cycles (une jambe) : ×2 pour des pas par minute.
    avg_cadence_spm: act.average_cadence ? Math.round(act.average_cadence * 2) : null,
    tss: act.icu_training_load ?? act.icu_tss ?? null,
    training_effect: act.aerobic_te ?? null,
    // ⚠️ `average_vertical_oscillation` est en MILLIMÈTRES, la colonne en centimètres.
    vertical_oscillation_cm: act.average_vertical_oscillation != null
      ? Math.round(act.average_vertical_oscillation / 10 * 10) / 10 : null,
    stride_length_m: act.average_stride ?? null,
    cardiac_decoupling: act.decoupling ?? null,
    ...(typeof opts.tempAir === "number" && Number.isFinite(opts.tempAir) ? { weather_temp_c: opts.tempAir } : {}),
    gap_min_km: act.gap && act.gap > 0.3 ? Math.round((1000 / 60 / act.gap) * 100) / 100 : null,
    hr_zone_seconds: Array.isArray(act.icu_hr_zone_times) ? act.icu_hr_zone_times : null,
    intensity_pct: ri(act.icu_intensity),
    source: "garmin",
  };
}

/**
 * Appariement d'une activité avec une ligne existante.
 *
 * L'identifiant d'origine est exact ; (date, titre) ne l'est pas, car Garmin nomme les
 * sorties d'après la ville et deux séances le même jour partagent le même titre. On ne
 * s'en sert donc QUE pour les lignes historiques sans identifiant, et une ligne ne peut
 * être revendiquée qu'UNE fois : la seconde sortie du jour crée la sienne au lieu
 * d'écraser la première.
 */
/** L'identifiant d'origine d'une séance lue en direct chez Polar (`lib/polar/exercices`). */
export const PREFIXE_POLAR = "polar:";
/** Celui d'une séance reçue en direct de Garmin (`lib/garmin/activites`). */
export const PREFIXE_GARMIN = "garmin:";
/** Celui d'une sortie lue en direct chez Hammerhead (`lib/hammerhead/sorties`). */
export const PREFIXE_HAMMERHEAD = "hammerhead:";
/** Celui d'une séance lue en direct chez Wahoo (`lib/wahoo/seances`). */
export const PREFIXE_WAHOO = "wahoo:";
/** Lue dans Apple Santé par l'appli iPhone (src/lib/appleSante). */
export const PREFIXE_APPLE_SANTE = "apple-sante:";
/** Lue dans Health Connect par l'appli Android (même code). */
export const PREFIXE_HEALTH_CONNECT = "health-connect:";
/** Séance arrivée en direct d'une marque, sans intervals.icu : aucune trace GPS à y demander, et intervals.icu peut la ramener. */
export const estLiaisonDirecte = (id: string | null | undefined): boolean => !!id && [PREFIXE_POLAR, PREFIXE_GARMIN, PREFIXE_HAMMERHEAD, PREFIXE_WAHOO, PREFIXE_APPLE_SANTE, PREFIXE_HEALTH_CONNECT].some((p) => id.startsWith(p));

/**
 * Deux durées décrivent-elles la MÊME sortie ? Les sources ne comptent pas pareil (pauses, arrêt
 * tardif du chrono) : 15 % d'écart, ou trois minutes pour les séances courtes.
 */
export function memeDuree(a: number | null | undefined, b: number | null | undefined): boolean {
  if (!a || !b || a <= 0 || b <= 0) return false;
  return Math.abs(a - b) <= Math.max(180, 0.15 * Math.max(a, b));
}

/**
 * ⚠️ UN COUREUR RELIÉ À POLAR EN DIRECT QUI BRANCHE ENSUITE INTERVALS.ICU (24/12/2026) : l'import
 * ramène les mêmes sorties sous un autre identifiant. Sans appariement, chacune était insérée une
 * seconde fois (volume doublé, plan faussé). Les lignes `polar:` (et `garmin:`) du jour sont donc mises de côté :
 * l'activité d'intervals.icu de même jour et de même durée REPREND la ligne (elle y écrit son
 * identifiant), une seule fois par ligne.
 */
export type Reperes = { durees: (number | null | undefined)[]; sport?: string | null; km?: number | null; /** `start_date_local` : l'heure locale de départ. */ depart?: string | null };
export type LigneReperes = { duration_seconds?: number | null; sport?: string | null; distance_km?: number | string | null };

/**
 * ⚠️ LA DURÉE SEULE NE SUFFIT PAS (relecture du 24/12/2026) : une marche de 40 min le matin et un
 * footing de 40 min le soir étaient pris pour la même sortie, et l'un des deux disparaissait. Il faut
 * donc le MÊME SPORT (les deux connus), une durée proche et, quand les deux en ont une, une distance
 * proche (15 %). Rend l'écart de durée en secondes, ou `null` si ce n'est pas la même sortie.
 */
export function ecartMemeSortie(ligne: LigneReperes, r: Reperes): number | null {
  if (!ligne.sport || !r.sport || ligne.sport !== r.sport) return null;
  const kmL = Number(ligne.distance_km), kmR = Number(r.km);
  if (kmL > 0 && kmR > 0 && Math.abs(kmL - kmR) > 0.15 * Math.max(kmL, kmR)) return null;
  const ecarts = r.durees.filter((d) => memeDuree(ligne.duration_seconds, d)).map((d) => Math.abs((ligne.duration_seconds as number) - (d as number)));
  return ecarts.length ? Math.min(...ecarts) : null;
}

/**
 * Une ligne reprise du fichier Garmin ne se cède qu'à la MÊME HEURE (26/12/2026) : intervals.icu, branché après, n'apporte souvent que
 * la sortie du soir, et elle réécrivait celle du matin. Sans heure des deux côtés, deux séances.
 */
function ecartReprise(ligne: { external_id?: string | null } & LigneReperes, r: Reperes): number | null {
  const depart = departDuFichier(ligne.external_id);
  if (!ligne.external_id?.startsWith(PREFIXE_CSV_GARMIN)) return ecartMemeSortie(ligne, r);
  const autre = Date.parse(`${(r.depart ?? "").slice(0, 19)}Z`) / 1000;
  if (depart == null || !Number.isFinite(autre) || r.sport !== "run") return null;
  return memeDepart({ depart, secondes: ligne.duration_seconds ?? 0, km: Number(ligne.distance_km) }, { depart: autre, secondes: Math.max(0, ...r.durees.map((d) => d ?? 0)), km: Number(r.km) });
}

export function reservePolar(existing: ({ id: string; date: string; external_id?: string | null } & LigneReperes)[]) {
  const parJour = new Map<string, ({ id: string; external_id?: string | null } & LigneReperes)[]>();
  for (const w of existing) {
    if (!estLiaisonDirecte(w.external_id)) continue;
    parJour.set(w.date, [...(parJour.get(w.date) ?? []), w]);
  }
  return (date: string, r: Reperes): string | undefined => {
    const pool = parJour.get(date);
    if (!pool?.length) return undefined;
    // La plus PROCHE, pas la première dans la tolérance : deux sorties du jour ne se croisent pas.
    let meilleur = -1, ecartMin = Infinity;
    pool.forEach((l, i) => { const e = ecartReprise(l, r); if (e != null && e < ecartMin) { ecartMin = e; meilleur = i; } });
    return meilleur >= 0 ? pool.splice(meilleur, 1)[0].id : undefined;
  };
}

export function makeMatcher(existing: ({ id: string; date: string; title: string; external_id?: string | null } & LigneReperes)[]) {
  const byExt = new Map<string, string>();
  const unclaimed = new Map<string, string[]>();
  const polar = reservePolar(existing);
  for (const w of existing) {
    if (w.external_id) { byExt.set(w.external_id, w.id); continue; }
    const k = `${w.date}__${w.title}`;
    unclaimed.set(k, [...(unclaimed.get(k) ?? []), w.id]);
  }
  return (act: { id?: string; date: string; title: string; reperes?: Reperes }): string | undefined => {
    if (act.id && byExt.has(String(act.id))) return byExt.get(String(act.id));
    const pool = unclaimed.get(`${act.date}__${act.title}`);
    if (pool?.length) return pool.shift();
    return act.reperes ? polar(act.date, act.reperes) : undefined;
  };
}
