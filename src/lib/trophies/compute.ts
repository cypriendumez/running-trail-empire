// ─────────────────────────────────────────────────────────────────────────────
//  TROPHÉES — calculés à la lecture, à partir des séances réelles.
//
//  POURQUOI PAS UNE TABLE. Un trophée n'est pas une donnée saisie : c'est une
//  CONCLUSION tirée de l'historique. Le persister, c'est risquer qu'il survive à la
//  correction ou à la suppression de la séance qui l'a produit — une vitrine qui
//  raconterait une performance effacée. Même raisonnement que la VMA estimée, déjà
//  calculée à la lecture ailleurs dans l'app.
//
//  RÈGLE ABSOLUE ICI : aucun trophée sans preuve. Pas de palier « en cours », pas de
//  médaille de participation, aucun chrono déduit d'une distance approchante sans
//  le dire. S'il n'y a rien à décerner, on ne décerne rien — un mur de trophées
//  offerts ne récompense plus rien et ment sur le niveau de l'athlète.
// ─────────────────────────────────────────────────────────────────────────────

import { isRun as isRunSport } from "@/lib/intervals/sport";
import { fill, type Lang } from "@/lib/i18n/base";
import { fmtNombre } from "@/lib/i18n/nombres";
import { TROPHEES_T } from "./trophiesI18n";

export type Tier = "bronze" | "argent" | "or" | "platine";

export type Trophy = {
  /** Clé stable : sert de `key` React et de garde anti-doublon. */
  id: string;
  kind: "record" | "chrono" | "palier" | "serie" | "volume" | "course";
  label: string;
  value: string;
  /** Ce qui PROUVE le trophée (date, distance réelle) — jamais décoratif. */
  detail?: string;
  date?: string;
  tier?: Tier;
};

export type TrophyWorkout = {
  date: string;
  title?: string | null;
  type?: string | null;
  sport?: string | null;
  distance_km?: number | null;
  duration_seconds?: number | null;
  elevation_gain_m?: number | null;
};

// La langue suit l'athlète (16/12/2026) : virgule ou point décimal, mois écrit dans sa langue.
const km1 = (n: number, lang: Lang = "fr") => `${fmtNombre(n, lang, 1)} km`;
const dateFr = (iso: string, lang: Lang = "fr") => new Date(iso).toLocaleDateString(lang, { day: "numeric", month: "long", year: "numeric" });
const mots = (lang: Lang) => TROPHEES_T[lang] ?? TROPHEES_T.fr;

/** Durée en h/min, sans jamais afficher « 0 h ». */
export function hms(secondes: number): string {
  const seconds = Math.round(secondes);
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  if (h > 0) return `${h} h ${String(m).padStart(2, "0")}`;
  if (m > 0) return `${m} min ${String(s).padStart(2, "0")}`;
  return `${s} s`;
}

/** Seules les séances de course comptent : une sortie vélo n'est pas un record de course.
 *
 *  Le filtre listait les sports INTERDITS. Depuis l'élargissement de la table des sports,
 *  tout ce qui n'était pas dans la liste passait pour de la course : 2 h de ski de fond
 *  ou une séance de renfo pouvaient décrocher un record de « plus longue sortie ».
 *  On teste maintenant l'appartenance à la course, et la liste de mots ne sert plus
 *  qu'aux lignes sans `sport` (antérieures à la migration 015). */
const isRunLike = (w: TrophyWorkout) => {
  if (w.sport != null) return isRunSport(w.sport);
  return !/ride|bike|velo|vélo|swim|natation|row|elliptical|walk|marche|hike|rando/.test(String(w.type ?? "").toLowerCase());
};

/** Distances de référence, avec la TOLÉRANCE assumée et affichée. */
const REFERENCES: { key: string; label: (lang: Lang) => string; km: number }[] = [
  { key: "5k", label: () => "5 km", km: 5 },
  { key: "10k", label: () => "10 km", km: 10 },
  { key: "semi", label: (l) => mots(l).semi, km: 21.0975 },
  { key: "marathon", label: (l) => mots(l).marathon, km: 42.195 },
];

/**
 * Meilleur temps sur une distance de référence.
 *
 * ⚠️ HONNÊTETÉ DU CHRONO. Sans les découpes kilométriques (elles vivent dans les flux
 * GPS, non importés), on ne peut PAS connaître le temps de passage au 10ᵉ km d'une
 * sortie de 14 km. On ne retient donc que les sorties dont la distance est comprise
 * entre la référence et +6 %, et on AFFICHE la distance réelle. Élargir la fenêtre
 * ferait passer un 9,2 km pour un record sur 10 km : un chrono flatteur et faux.
 */
export function chronoRecords(workouts: TrophyWorkout[], lang: Lang = "fr"): Trophy[] {
  const out: Trophy[] = [];
  for (const ref of REFERENCES) {
    const candidats = workouts.filter((w) =>
      isRunLike(w) && (w.distance_km ?? 0) >= ref.km && (w.distance_km ?? 0) <= ref.km * 1.06
      && (w.duration_seconds ?? 0) > 0);
    if (!candidats.length) continue;
    const best = candidats.reduce((a, b) => (a.duration_seconds! <= b.duration_seconds! ? a : b));
    out.push({
      id: `chrono-${ref.key}`,
      kind: "chrono",
      label: ref.label(lang),
      value: hms(best.duration_seconds!),
      detail: fill(mots(lang).chronoDetail, { km: km1(best.distance_km!, lang), date: dateFr(best.date, lang) }),
      date: best.date,
    });
  }
  return out;
}

/** Records bruts : la plus longue sortie, le plus gros dénivelé. */
export function personalRecords(workouts: TrophyWorkout[], lang: Lang = "fr"): Trophy[] {
  const runs = workouts.filter(isRunLike);
  const out: Trophy[] = [];

  const longest = runs.filter((w) => (w.distance_km ?? 0) > 0)
    .reduce<TrophyWorkout | null>((a, b) => (!a || (b.distance_km ?? 0) > (a.distance_km ?? 0) ? b : a), null);
  if (longest) {
    out.push({
      id: "record-distance", kind: "record", label: mots(lang).plusLongue,
      value: km1(longest.distance_km!, lang), detail: dateFr(longest.date, lang), date: longest.date,
    });
  }

  const climb = runs.filter((w) => (w.elevation_gain_m ?? 0) > 0)
    .reduce<TrophyWorkout | null>((a, b) => (!a || (b.elevation_gain_m ?? 0) > (a.elevation_gain_m ?? 0) ? b : a), null);
  if (climb) {
    out.push({
      id: "record-denivele", kind: "record", label: mots(lang).plusGrosDeniv,
      value: fill(mots(lang).deniv, { n: fmtNombre(climb.elevation_gain_m, lang, 0) }), detail: dateFr(climb.date, lang), date: climb.date,
    });
  }
  return out;
}

const PALIERS_KM: { km: number; tier: Tier }[] = [
  { km: 100, tier: "bronze" }, { km: 500, tier: "bronze" }, { km: 1000, tier: "argent" },
  { km: 2500, tier: "or" }, { km: 5000, tier: "or" }, { km: 10000, tier: "platine" },
];
const PALIERS_DPLUS: { m: number; tier: Tier }[] = [
  { m: 5000, tier: "bronze" }, { m: 25000, tier: "argent" }, { m: 100000, tier: "or" },
];

/**
 * Paliers cumulés. On ne décerne QUE les paliers atteints — pas de « prochain palier »
 * grimé en trophée. Le total réel est rappelé en détail pour que le chiffre soit
 * vérifiable par l'athlète.
 */
export function cumulativeMilestones(workouts: TrophyWorkout[], lang: Lang = "fr"): Trophy[] {
  const runs = workouts.filter(isRunLike);
  const totalKm = runs.reduce((s, w) => s + (w.distance_km ?? 0), 0);
  const totalD = runs.reduce((s, w) => s + (w.elevation_gain_m ?? 0), 0);
  const out: Trophy[] = [];

  for (const p of PALIERS_KM) {
    if (totalKm >= p.km) {
      out.push({
        id: `palier-km-${p.km}`, kind: "palier", tier: p.tier,
        label: fill(mots(lang).paliersKm, { n: fmtNombre(p.km, lang, 0) }),
        value: `${fmtNombre(totalKm, lang, 0)} km`, detail: mots(lang).totalEnregistre,
      });
    }
  }
  for (const p of PALIERS_DPLUS) {
    if (totalD >= p.m) {
      out.push({
        id: `palier-dplus-${p.m}`, kind: "palier", tier: p.tier,
        label: fill(mots(lang).paliersDplus, { n: fmtNombre(p.m, lang, 0) }),
        value: `${fmtNombre(totalD, lang, 0)} m`, detail: mots(lang).totalEnregistre,
      });
    }
  }
  // On ne garde que le palier le PLUS HAUT de chaque famille : afficher les six
  // marches d'un athlète à 5 000 km transformerait la vitrine en escalier.
  const dernier = (prefix: string) => out.filter((t) => t.id.startsWith(prefix)).slice(-1);
  return [...dernier("palier-km-"), ...dernier("palier-dplus-")];
}

/** Lundi de la semaine ISO d'une date, en clé `aaaa-mm-jj`. */
function weekKey(iso: string): string {
  const d = new Date(iso);
  const day = (d.getUTCDay() + 6) % 7; // lundi = 0
  d.setUTCDate(d.getUTCDate() - day);
  return d.toISOString().slice(0, 10);
}

/**
 * Plus longue série de semaines consécutives comportant au moins une sortie.
 * En SEMAINES et non en jours : une série quotidienne pousse à courir blessé, ce
 * qu'un coach ne doit jamais récompenser.
 */
export function longestStreak(workouts: TrophyWorkout[], lang: Lang = "fr"): Trophy | null {
  const weeks = [...new Set(workouts.filter(isRunLike).filter((w) => (w.distance_km ?? 0) > 0).map((w) => weekKey(w.date)))].sort();
  if (!weeks.length) return null;

  let best = 1, cur = 1, bestEnd = weeks[0];
  for (let i = 1; i < weeks.length; i++) {
    const ecart = (Date.parse(weeks[i]) - Date.parse(weeks[i - 1])) / 604800000;
    cur = ecart === 1 ? cur + 1 : 1;
    if (cur > best) { best = cur; bestEnd = weeks[i]; }
  }
  if (best < 2) return null; // une semaine isolée n'est pas une série
  return {
    id: "serie-semaines", kind: "serie",
    label: mots(lang).serie, value: fill(mots(lang).semaines, { n: best }),
    detail: fill(mots(lang).serieDetail, { date: dateFr(bestEnd, lang) }), date: bestEnd,
    tier: best >= 52 ? "platine" : best >= 26 ? "or" : best >= 12 ? "argent" : "bronze",
  };
}

/** Meilleure semaine en volume — le repère de charge le plus parlant. */
export function bestVolume(workouts: TrophyWorkout[], lang: Lang = "fr"): Trophy | null {
  const parSemaine = new Map<string, number>();
  for (const w of workouts.filter(isRunLike)) {
    const km = w.distance_km ?? 0;
    if (km <= 0) continue;
    const k = weekKey(w.date);
    parSemaine.set(k, (parSemaine.get(k) ?? 0) + km);
  }
  if (!parSemaine.size) return null;
  const [semaine, km] = [...parSemaine.entries()].reduce((a, b) => (b[1] > a[1] ? b : a));
  return {
    id: "volume-semaine", kind: "volume", label: mots(lang).meilleureSemaine,
    value: km1(km, lang), detail: fill(mots(lang).semaineDu, { date: dateFr(semaine, lang) }), date: semaine,
  };
}

/** Une course connue de l'athlète : son objectif, ou la course que cet objectif a remplacée. */
export type CourseConnue = { date?: unknown; distanceKm?: unknown; officielle?: unknown };

/**
 * Courses terminées.
 *
 * ⚠️ LE TYPE DE SÉANCE NE DIT JAMAIS « COURSE » (audit du 07/12/2026). `workouts.type` est un
 * RÔLE déduit du sport (`roleOf` : easy, trail, recovery…) : le filtre sur /race|course/ ne
 * trouvait rien, et le trophée était impossible à obtenir, marathon de Lille en 2h41 compris.
 * Une séance est une course quand elle tombe le jour d'une course CONNUE de l'athlète (son
 * objectif ou la course précédente, `coursesDeLObjectif`), officielle, et couvre au moins la
 * moitié de sa distance : la même règle que la récupération d'après-course (`lib/coach/apresCourse`).
 * Un défi personnel (`officielle: false`) n'est pas une course. Une séance par jour au plus.
 */
export function raceTrophies(workouts: TrophyWorkout[], courses: readonly CourseConnue[] = [], lang: Lang = "fr"): Trophy[] {
  const parDate = new Map<string, TrophyWorkout>();
  const retenir = (w: TrophyWorkout) => {
    const d = String(w.date).slice(0, 10);
    const deja = parDate.get(d);
    if (!deja || (Number(w.distance_km) || 0) > (Number(deja.distance_km) || 0)) parDate.set(d, w);
  };
  for (const w of workouts) if (/race|course|compétition|competition/i.test(`${w.type ?? ""}`)) retenir(w);
  for (const c of courses) {
    if (c?.officielle === false) continue;
    const d = String(c?.date ?? "").slice(0, 10);
    const km = Number(c?.distanceKm);
    if (d.length < 10 || !Number.isFinite(km) || km <= 0) continue;
    const couru = workouts
      .filter((w) => isRunLike(w) && String(w.date).slice(0, 10) === d && Number(w.distance_km) >= km * 0.5)
      .sort((a, b) => (Number(b.distance_km) || 0) - (Number(a.distance_km) || 0))[0];
    if (couru) retenir(couru);
  }
  const races = [...parDate.values()];
  if (!races.length) return [];
  const derniere = races.reduce((a, b) => (Date.parse(b.date) > Date.parse(a.date) ? b : a));
  return [{
    id: "courses-terminees", kind: "course",
    label: races.length > 1 ? mots(lang).courses : mots(lang).premiereCourse,
    value: String(races.length),
    detail: fill(mots(lang).derniereCourse, { nom: derniere.title || mots(lang).courseParDefaut, date: dateFr(derniere.date, lang) }),
    date: derniere.date,
    tier: races.length >= 20 ? "platine" : races.length >= 10 ? "or" : races.length >= 3 ? "argent" : "bronze",
  }];
}

/** Un objectif de l'athlète : son objectif en cours ou celui qu'il a remplacé. */
export type ObjectifConnu = { race?: unknown; date?: unknown; distanceKm?: unknown; targetSeconds?: unknown };

const hms2 = (sec: number) => {
  const s = Math.round(sec), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60;
  return h ? `${h}h${String(m).padStart(2, "0")}` : `${m}:${String(r).padStart(2, "0")}`;
};

/**
 * OBJECTIF ATTEINT (demande de Cyprien, 07/12/2026). Règle choisie : une séance de course à
 * pied LE JOUR de l'objectif, sur sa distance à ±2 % (l'écart du GPS, comme la borne des
 * prédictions), courue dans le temps visé ou mieux. Sans temps visé (objectif ancien, ou
 * course précédente enregistrée avant le 07/12/2026), avoir couru la distance ce jour-là
 * suffit. Un objectif à venir, ou sans séance qui le prouve, ne décerne rien.
 * Limite : une séance qui contient l'échauffement dans la même activité ne se lit pas
 * comme la distance — elle ne décerne rien plutôt que de deviner.
 */
export function objectiveTrophies(workouts: TrophyWorkout[], objectifs: readonly ObjectifConnu[] = [], aujourdhui?: string, lang: Lang = "fr"): Trophy[] {
  const out: Trophy[] = [];
  const vus = new Set<string>();
  for (const o of objectifs) {
    const d = String(o?.date ?? "").slice(0, 10);
    const km = Number(o?.distanceKm);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d) || !Number.isFinite(km) || km <= 0 || vus.has(d)) continue;
    if (aujourdhui && d > aujourdhui) continue;
    const vise = Number(o?.targetSeconds);
    const aVise = Number.isFinite(vise) && vise > 0;
    const preuve = workouts
      .filter((w) => isRunLike(w) && String(w.date).slice(0, 10) === d
        && Math.abs(Number(w.distance_km) - km) / km <= 0.02
        && Number(w.duration_seconds) > 0
        && (!aVise || Number(w.duration_seconds) <= vise))
      .sort((a, b) => Number(a.duration_seconds) - Number(b.duration_seconds))[0];
    if (!preuve) continue;
    vus.add(d);
    const nom = String(o?.race ?? "").trim() || preuve.title || mots(lang).objectifParDefaut;
    out.push({
      id: `objectif-${d}`, kind: "course", label: mots(lang).objectifAtteint,
      value: hms2(Number(preuve.duration_seconds)),
      detail: aVise
        ? fill(mots(lang).objectifVise, { nom, vise: hms2(vise), date: dateFr(d, lang) })
        : fill(mots(lang).objectifSansVise, { nom, date: dateFr(d, lang) }),
      date: d, tier: "or",
    });
  }
  return out;
}

/** Vitrine complète, du plus marquant au plus anecdotique. */
export function computeTrophies(workouts: TrophyWorkout[], courses: readonly CourseConnue[] = [],
  objectifs: readonly ObjectifConnu[] = [], aujourdhui?: string, lang: Lang = "fr"): Trophy[] {
  const valides = workouts.filter((w) => w.date && Number.isFinite(Date.parse(w.date)));
  return [
    ...objectiveTrophies(valides, objectifs, aujourdhui, lang),
    ...raceTrophies(valides, courses, lang),
    ...chronoRecords(valides, lang),
    ...personalRecords(valides, lang),
    ...cumulativeMilestones(valides, lang),
    ...[longestStreak(valides, lang), bestVolume(valides, lang)].filter((t): t is Trophy => !!t),
  ];
}
