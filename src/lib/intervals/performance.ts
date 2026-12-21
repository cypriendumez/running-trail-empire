// ─────────────────────────────────────────────────────────────────────────────
//  PERFORMANCE MESURÉE — ce que l'athlète a RÉELLEMENT fait
//
//  Jusqu'ici le coach raisonnait sur une VMA estimée et sur des allures déduites
//  d'un pourcentage de cette estimation. intervals.icu expose deux sources bien
//  plus solides, qui n'étaient pas exploitées :
//    · la courbe d'allure sur 42 jours, avec un modèle de vitesse critique ajusté
//      sur les données réelles (r² observé : 0,9999) ;
//    · les intervalles réellement courus, répétition par répétition.
// ─────────────────────────────────────────────────────────────────────────────
import { fetchIntervals } from "@/lib/intervals/limite";
import type { SupabaseClient } from "@supabase/supabase-js";
import { enteteIntervals } from "@/lib/intervals/auth";
import { journaliserEchecUneFois, causeStable } from "@/lib/journal/echecServeur";

const BASE = "https://intervals.icu/api/v1";
const auth = (apiKey: string) => ({ Authorization: enteteIntervals(apiKey) });

/** Distances de référence sur lesquelles on suit la progression. */
const TARGETS = [400, 1000, 3000, 5000, 10000];

/** % de VMA soutenable selon la distance — même barème que le reste de l'application. */
function pctVmaFor(km: number): number {
  if (km <= 0.4) return 1.18;
  if (km <= 0.8) return 1.12;
  if (km <= 1.5) return 1.06;
  if (km <= 3.2) return 1.0;
  if (km <= 5.5) return 0.94;
  if (km <= 11) return 0.90;
  return 0.85;
}

/** VMA implicite des meilleurs efforts : on retient la plus favorable, car un effort
 *  non maximal ne peut que sous-estimer la capacité réelle. */
function vmaFromBest(best: { m: number; sec: number }[]): number | null {
  let top: number | null = null;
  for (const b of best) {
    if (!(b.m > 0) || !(b.sec > 0)) continue;
    const v = (b.m / 1000) / (b.sec / 3600) / pctVmaFor(b.m / 1000);
    if (v > 5 && v < 30 && (top == null || v > top)) top = Math.round(v * 10) / 10;
  }
  return top;
}

/** Un relevé daté de la capacité de l'athlète. Sert à mesurer une TENDANCE : sans
 *  historique, la courbe d'allure ne dit que « où il en est », jamais « où il va ». */
export type CurvePoint = { at: string; cs: number | null; vma: number | null };

export type PaceCurve = {
  /** Meilleur temps (s) par distance de référence, sur les 42 derniers jours. */
  best: { m: number; sec: number }[];
  /** Vitesse critique en m/s — seuil MESURÉ, pas un pourcentage de VMA estimée. */
  criticalSpeed: number | null;
  /** Réserve anaérobie (m) : capacité à courir au-dessus du seuil. */
  dPrime: number | null;
  at: string;
  /** Relevés antérieurs, du plus ancien au plus récent (16 max, ~1 par 4 jours). */
  history?: CurvePoint[];
};

export async function fetchPaceCurve(athleteId: string, apiKey: string): Promise<PaceCurve | null> {
  try {
    const r = await fetchIntervals(`${BASE}/athlete/${athleteId}/pace-curves?type=Run&curves=42d`, {
      headers: auth(apiKey), signal: AbortSignal.timeout(15000),
    });
    if (!r.ok) return null;
    const j = await r.json() as { list?: { distance?: number[]; values?: number[]; paceModels?: { criticalSpeed?: number; dPrime?: number }[] }[] };
    const c = j.list?.[0];
    if (!c?.distance?.length || !c.values?.length) return null;

    const best: { m: number; sec: number }[] = [];
    for (const target of TARGETS) {
      let bi = -1, bd = Infinity;
      c.distance.forEach((d, i) => { const gap = Math.abs(d - target); if (gap < bd) { bd = gap; bi = i; } });
      // On n'accepte le point que s'il correspond vraiment à la distance visée (±6 %),
      // sinon on inventerait un record de 10 km à partir d'un effort de 7 km.
      if (bi >= 0 && bd / target <= 0.06) best.push({ m: target, sec: Math.round(c.values[bi]) });
    }
    const pm = c.paceModels?.[0];
    return {
      best,
      criticalSpeed: typeof pm?.criticalSpeed === "number" ? Math.round(pm.criticalSpeed * 1000) / 1000 : null,
      dPrime: typeof pm?.dPrime === "number" ? Math.round(pm.dPrime) : null,
      at: new Date().toISOString(),
    };
  } catch { return null; }
}

export type QualityExec = {
  date: string;
  /** Allures réalisées des répétitions dures (min/km, format décimal secondes). */
  repsSec: number[];
  /** Moyenne des FC sur ces répétitions. */
  avgHr: number | null;
  /** Décrochage : écart entre la 1re et la dernière répétition, en secondes/km. */
  fadeSec: number | null;
  at: string;
};

/** Un intervalle tel qu'intervals.icu le rend (`icu_intervals`). */
export type IntervalleIcu = {
  zone?: number; average_speed?: number; gap?: number; average_heartrate?: number; moving_time?: number; elapsed_time?: number; distance?: number;
};

/** Une répétition : allure en s/km (corrigée du dénivelé quand la montre la donne), durée, FC. */
export type Repetition = { allureSec: number; dureeSec: number; distanceM: number | null; fc: number | null; zone: number };

/** La série d'une séance de qualité, dans l'ordre où elle a été courue, et son décrochage. */
export type SerieRepetitions = { reps: Repetition[]; fadeSec: number; fcMoy: number | null };

/** Le corps d'une séance continue (seuil, tempo) : la plus longue suite d'efforts enchaînés en
 *  zone 3 ou plus, avec l'allure de chacun des tours qui la composent. */
export type BlocContinu = { allureSec: number; dureeSec: number; fc: number | null; tours: number[] };

/** Les intervalles d'une séance, tels qu'intervals.icu les découpe : la série et le bloc s'en
 *  déduisent selon ce qui était PRÉVU (le nombre de répétitions attendu), voir `faitsDeSeance`. */
export type DetailIntervalles = { liste: IntervalleIcu[] };

// Allure ajustée au dénivelé quand elle existe : sinon une répétition en montée
// passerait pour un décrochage alors que l'effort était identique.
const allureDe = (x: { average_speed?: number; gap?: number }) => {
  const v = x.gap && x.gap > 0.3 ? x.gap : x.average_speed;
  return v && v > 0.3 ? Math.round(1000 / v) : null;
};

/** En dessous, un tour entre deux efforts est un résidu de découpage, pas une récupération. */
const RECUP_MIN_SEC = 10;
/** Arrêt (temps écoulé moins temps couru) qui vaut une récupération debout. */
const ARRET_RECUP_SEC = 20;

/**
 * Isole la SÉRIE de répétitions d'une séance : on retient les répétitions réellement
 * dures et on regarde si l'allure a tenu du début à la fin. Un décrochage marqué
 * signifie que la séance était trop ambitieuse — information qu'aucune moyenne
 * globale ne révèle.
 *
 * ATTENTION au piège de la zone FC : après une série, le cœur redescend lentement.
 * Vérifié sur une séance réelle (04/08) — les quatre tours de retour au calme, courus
 * à 4:35-4:45/km, étaient classés en zone 4 par intervals.icu parce que la FC stagnait
 * à 182-185. Les compter comme des répétitions faisait apparaître 61 s/km de
 * décrochage sur une séance en réalité parfaitement tenue. On identifie donc la série
 * par l'ALLURE — un paquet d'efforts homogènes autour du plus rapide — et la FC ne
 * sert plus que de garde-fou.
 *
 * Fonction PURE, partagée par le coach (`analyseQualityExecution`) et l'analyse Premium
 * d'une séance (`faitsDeSeance`) : une seule définition d'une « répétition ».
 *
 * ⚠️ UNE SORTIE CONTINUE N'EST PAS UNE SÉRIE (21/12/2026). La montre coupe un tour tous les kilomètres : une
 * sortie vive sans aucune récupération passait pour « 6 répétitions, décrochage de 11 s/km », et ce décrochage
 * retirait une séance de qualité au coureur. Une série a des récupérations : au moins une transition sur deux
 * entre deux répétitions doit en contenir une : un tour qui n'est pas une répétition, ou un ARRÊT dans la
 * répétition qui précède (récupération debout : la montre met le chronomètre en pause et n'écrit aucun tour).
 *
 * `minReps` : trois par défaut — en dessous, deux efforts proches ressemblent à n'importe quoi.
 * L'analyse le ramène au nombre PRÉVU quand la séance en comptait deux (un over-under 2×5 min).
 */
export function serieDeRepetitions(intervalles: readonly IntervalleIcu[], minReps = 3): SerieRepetitions | null {
  type Cand = { i: number; pace: number; dur: number; dist: number | null; hr: number | null; zone: number };
  const cands: Cand[] = [];
  for (const [i, x] of intervalles.entries()) {
    const pace = allureDe(x);
    const dur = x.moving_time ?? 0;
    // Trop court = un tour parasite ; zone 1-2 = échauffement ou récupération.
    if (pace == null || dur < 45 || (x.zone ?? 0) < 3) continue;
    cands.push({
      i, pace, dur, dist: typeof x.distance === "number" && x.distance > 0 ? Math.round(x.distance) : null,
      hr: typeof x.average_heartrate === "number" ? x.average_heartrate : null, zone: x.zone ?? 0,
    });
  }
  if (cands.length < minReps) return null;

  // La série = les efforts à moins de 20 % du plus rapide. La marge laisse passer un
  // vrai décrochage (c'est précisément ce qu'on cherche à mesurer) sans absorber un
  // footing de récupération, toujours bien plus lent que ça.
  const fastest = Math.min(...cands.map((c) => c.pace));
  const inBand = cands.filter((c) => c.pace <= fastest * 1.2);
  if (inBand.length < minReps) return null;

  // Une série est aussi homogène en durée : on écarte le tour deux fois plus long
  // que les autres, qui serait un bloc continu et non une répétition.
  const durs = [...inBand.map((c) => c.dur)].sort((a, b) => a - b);
  const medDur = durs[Math.floor(durs.length / 2)];
  const reps = inBand.filter((c) => c.dur >= medDur * 0.5 && c.dur <= medDur * 2);
  // Sans au moins un effort franchement dur, c'est une sortie régulière, pas une séance.
  if (reps.length < minReps || !reps.some((c) => c.zone >= 4)) return null;

  const arret = (x: IntervalleIcu) => (x.elapsed_time ?? 0) - (x.moving_time ?? 0);
  const separees = reps.slice(1).filter((c, k) => arret(intervalles[reps[k].i]) >= ARRET_RECUP_SEC
    || intervalles.slice(reps[k].i + 1, c.i).some((x) => (x.moving_time ?? 0) >= RECUP_MIN_SEC)).length;
  if (separees * 2 < reps.length - 1) return null;

  const repsSec = reps.map((c) => c.pace);
  const hrs = reps.map((c) => c.hr).filter((h): h is number => h != null);
  // Décrochage : moyenne du dernier tiers moins moyenne du premier tiers.
  const n = Math.max(1, Math.floor(repsSec.length / 3));
  const first = repsSec.slice(0, n).reduce((a, b) => a + b, 0) / n;
  const last = repsSec.slice(-n).reduce((a, b) => a + b, 0) / n;
  return {
    reps: reps.map((c) => ({ allureSec: c.pace, dureeSec: c.dur, distanceM: c.dist, fc: c.hr, zone: c.zone })),
    fadeSec: Math.round(last - first),
    fcMoy: hrs.length ? Math.round(hrs.reduce((a, b) => a + b, 0) / hrs.length) : null,
  };
}

/** Durée minimale du corps d'une séance continue : en dessous, c'est un tour, pas un seuil. */
export const BLOC_MIN_SEC = 6 * 60;

/**
 * Le corps d'une séance continue de qualité (seuil, tempo, allure spécifique) : la plus
 * longue suite d'efforts ENCHAÎNÉS en zone 3 ou plus, d'au moins six minutes au total.
 *
 * ⚠️ UNE SUITE, PAS UN SEUL INTERVALLE. Vu sur un vrai tempo (14/10/2026, « 30 min continues
 * à 3'47/km ») : la montre l'avait coupé en 8 tours d'un kilomètre, aucun ne dépassant 4 min.
 * Chercher UN effort de six minutes ne trouvait rien. Une récupération (zone 1-2) coupe la
 * suite : un fractionné reste un fractionné.
 *
 * ⚠️ C'EST LUI QUI SE COMPARE À L'ALLURE PRÉVUE, PAS LA MOYENNE DE LA SÉANCE : un seuil de
 * 20 min encadré de 25 min d'échauffement et de retour au calme affiche une moyenne bien
 * plus lente que la cible — l'analyse aurait conclu à un seuil raté alors qu'il était tenu.
 */
export function blocPrincipal(intervalles: readonly IntervalleIcu[]): BlocContinu | null {
  type Tour = { pace: number; dur: number; hr: number | null };
  const suites: Tour[][] = [];
  let courante: Tour[] = [];
  for (const x of intervalles) {
    const pace = allureDe(x);
    const dur = x.moving_time ?? 0;
    if (pace == null || dur <= 0 || (x.zone ?? 0) < 3) {
      if (courante.length) suites.push(courante);
      courante = [];
      continue;
    }
    courante.push({ pace, dur, hr: typeof x.average_heartrate === "number" ? x.average_heartrate : null });
  }
  if (courante.length) suites.push(courante);
  const total = (t: Tour[]) => t.reduce((s, x) => s + x.dur, 0);
  const plusLongue = suites.filter((t) => total(t) >= BLOC_MIN_SEC).sort((a, b) => total(b) - total(a))[0];
  if (!plusLongue) return null;
  const duree = total(plusLongue);
  const avecFc = plusLongue.filter((x) => x.hr != null);
  return {
    // L'allure MOYENNE du bloc, pondérée par la durée de chaque tour.
    allureSec: Math.round(plusLongue.reduce((s, x) => s + x.pace * x.dur, 0) / duree),
    dureeSec: duree,
    fc: avecFc.length ? Math.round(avecFc.reduce((s, x) => s + x.hr! * x.dur, 0) / total(avecFc)) : null,
    tours: plusLongue.map((x) => x.pace),
  };
}

/**
 * Analyse l'exécution de la dernière séance de qualité (voir `serieDeRepetitions`), pour
 * le coach : il en tire le décrochage, qui dit si la séance était trop ambitieuse.
 */
export async function analyseQualityExecution(
  activityId: string, apiKey: string, dateISO: string,
): Promise<QualityExec | null> {
  try {
    const r = await fetchIntervals(`${BASE}/activity/${activityId}/intervals`, {
      headers: auth(apiKey), signal: AbortSignal.timeout(15000),
    });
    if (!r.ok) return null;
    const j = await r.json() as { icu_intervals?: IntervalleIcu[] };
    const serie = serieDeRepetitions(j.icu_intervals ?? []);
    if (!serie) return null;
    return {
      date: dateISO,
      repsSec: serie.reps.map((x) => x.allureSec),
      avgHr: serie.fcMoy,
      fadeSec: serie.fadeSec,
      at: new Date().toISOString(),
    };
  } catch { return null; }
}

/** Les flux d'une séance, seconde par seconde : de quoi relire montées et descentes. */
export type FluxSeance = { temps: number[]; distance: number[]; altitude: number[]; fc: number[] | null };

/**
 * LES FLUX D'UNE SÉANCE DE TRAIL, pour l'analyse Premium (vitesse en montée, descentes).
 * « illisible » n'est pas « plat » : sans flux, l'analyse dit qu'elle ne sait pas.
 */
export async function fluxDeSeance(activityId: string, apiKey: string): Promise<FluxSeance | "illisible"> {
  try {
    const r = await fetchIntervals(`${BASE}/activity/${activityId}/streams?types=time,distance,altitude,heartrate`, {
      headers: auth(apiKey), signal: AbortSignal.timeout(15000),
    });
    if (!r.ok) return "illisible";
    const j = await r.json();
    const arr = Array.isArray(j) ? j : [j];
    const flux = (t: string) => arr.find((x) => x?.type === t)?.data as number[] | undefined;
    const temps = flux("time"), distance = flux("distance"), altitude = flux("altitude") ?? flux("fixed_altitude");
    if (!temps?.length || !distance?.length || !altitude?.length) return "illisible";
    return { temps, distance, altitude, fc: flux("heartrate") ?? null };
  } catch { return "illisible"; }
}

/**
 * LES INTERVALLES D'UNE SÉANCE, pour l'analyse Premium (`api/ai/analyse-seance`) : la série
 * de répétitions et le bloc principal, tirés de la même réponse d'intervals.icu.
 *
 * ⚠️ « illisible » N'EST PAS « rien » : sans réponse d'intervals.icu, on ne SAIT pas s'il y
 * avait un fractionné, et l'analyse doit le dire au lieu de conclure qu'il n'a pas été fait.
 */
export async function intervallesDeSeance(activityId: string, apiKey: string): Promise<DetailIntervalles | "illisible"> {
  try {
    const r = await fetchIntervals(`${BASE}/activity/${activityId}/intervals`, {
      headers: auth(apiKey), signal: AbortSignal.timeout(15000),
    });
    if (!r.ok) return "illisible";
    const j = await r.json() as { icu_intervals?: IntervalleIcu[] };
    return { liste: j.icu_intervals ?? [] };
  } catch { return "illisible"; }
}

/**
 * Rafraîchit les deux analyses sur le profil, au plus une fois par jour :
 * ce sont deux appels réseau supplémentaires, inutiles à répéter à chaque synchro.
 */
export async function refreshPerformance(
  admin: SupabaseClient,
  opts: { userId: string; athleteId: string; apiKey: string; lastQualityId?: string | null; lastQualityDate?: string | null; storedAt?: string | null; previous?: PaceCurve | null },
): Promise<void> {
  if (opts.storedAt && Date.now() - new Date(opts.storedAt).getTime() < 20 * 3600_000) return;
  // La séance de qualité à analyser n'est presque JAMAIS dans la fenêtre de synchro :
  // le cron ne rapatrie qu'un jour d'activités, et une séance dure a lieu une à deux
  // fois par semaine. `last_quality_exec` restait donc éternellement vide, et l'analyse
  // répétition par répétition — pourtant écrite et testée — ne servait à rien.
  // On va la chercher nous-mêmes sur 14 jours ; l'appel est de toute façon limité à un
  // rafraîchissement par 20 h.
  const quality = await (async () => {
    if (opts.lastQualityId && opts.lastQualityDate) {
      return analyseQualityExecution(opts.lastQualityId, opts.apiKey, opts.lastQualityDate);
    }
    const oldest = new Date(Date.now() - 14 * 86400_000).toISOString().slice(0, 10);
    const newest = new Date().toISOString().slice(0, 10);
    try {
      const r = await fetchIntervals(`${BASE}/athlete/${opts.athleteId}/activities?oldest=${oldest}&newest=${newest}`, {
        headers: auth(opts.apiKey), signal: AbortSignal.timeout(15000),
      });
      if (!r.ok) return null;
      const acts = await r.json() as { id?: string; type?: string; start_date_local?: string; icu_intensity?: number; icu_training_load?: number }[];
      // Les activités arrivent de la plus récente à la plus ancienne. On ne s'arrête PAS
      // à la première « dure » : une sortie longue affiche une intensité élevée du seul
      // fait de sa durée (26 km à 87), l'analyse échoue faute de répétitions, et la vraie
      // séance de qualité — trois jours plus tôt — n'est jamais examinée. On essaie donc
      // les candidates dans l'ordre jusqu'à ce que l'une livre une série exploitable.
      const candidates = acts.filter((a) => a.id && a.start_date_local && /run/i.test(String(a.type ?? ""))
        && ((a.icu_intensity ?? 0) >= 85 || (a.icu_training_load ?? 0) >= 60)).slice(0, 6);
      for (const c of candidates) {
        const res = await analyseQualityExecution(String(c.id), opts.apiKey, String(c.start_date_local).slice(0, 10));
        if (res) return res;
      }
      return null;
    } catch { return null; }
  })();

  // ── DÉRIVE CARDIAQUE sur la dernière sortie CONTINUE ────────────────────────
  // Uniquement sur un effort continu : sur un fractionné, l'alternance effort/récup rend
  // le rapport allure/FC ininterprétable (+11,4 % mesuré sur une séance de VMA, ce qui ne
  // dit rien de l'endurance). Le résultat va dans `workouts.cardiac_decoupling`, colonne
  // qui existait depuis l'origine et n'avait jamais reçu la moindre valeur.
  await (async () => {
    const oldest = new Date(Date.now() - 14 * 86400_000).toISOString().slice(0, 10);
    try {
      const r = await fetchIntervals(`${BASE}/athlete/${opts.athleteId}/activities?oldest=${oldest}&newest=${new Date().toISOString().slice(0, 10)}`, {
        headers: auth(opts.apiKey), signal: AbortSignal.timeout(15000),
      });
      if (!r.ok) return;
      const acts = await r.json() as { id?: string; type?: string; moving_time?: number; icu_intensity?: number }[];
      // On prend la PLUS LONGUE sortie d'au moins une heure. Filtrer sur l'intensité
      // écartait justement le meilleur candidat : une sortie longue de 2 h affiche une
      // intensité élevée sans être fractionnée. Au-delà d'une heure, une course est
      // continue dans l'immense majorité des cas — et c'est là que la dérive parle.
      const cont = acts
        .filter((a) => a.id && /run/i.test(String(a.type ?? "")) && (a.moving_time ?? 0) >= 60 * 60)
        .sort((a, b) => (b.moving_time ?? 0) - (a.moving_time ?? 0))[0];
      if (!cont?.id) return;
      const drift = await cardiacDrift(String(cont.id), opts.apiKey);
      if (drift == null) return;
      // L'`error` RETOURNÉ était jeté (`.then(() => {}, () => {})`) : il va au journal (17/12/2026).
      const { error } = await admin.from("workouts").update({ cardiac_decoupling: drift })
        .eq("user_id", opts.userId).eq("external_id", String(cont.id));
      if (error) await journaliserEchecUneFois(admin, { source: "performance", message: `Dérive cardiaque non enregistrée : ${error.code ?? "?"} ${causeStable(error)}`, meta: { userId: opts.userId } });
    } catch { /* best-effort */ }
  })();

  const [curve, exec] = [await fetchPaceCurve(opts.athleteId, opts.apiKey), quality];
  const patch: Record<string, unknown> = {};
  if (curve) {
    // ── HISTORIQUE ────────────────────────────────────────────────────────────
    // La courbe d'allure était écrasée à chaque rafraîchissement : on savait où en
    // était l'athlète, jamais dans quel sens il allait. Or c'est la TENDANCE qui
    // permet de détecter un plateau (stagnation malgré une charge qui monte) et de
    // projeter sa capacité au jour de la course. On conserve donc des relevés datés.
    //
    // Rangés DANS le JSON existant plutôt que dans une nouvelle colonne : pas de
    // migration, et l'historique reste indissociable de la mesure dont il dérive.
    const prev = opts.previous ?? null;
    const past = Array.isArray(prev?.history) ? prev!.history! : [];
    const lastAt = past.length ? new Date(past[past.length - 1].at).getTime() : 0;
    // Un relevé tous les 4 jours au minimum : plus dense, on mesurerait du bruit.
    const shouldAppend = Date.now() - lastAt >= 4 * 86400_000;
    const point: CurvePoint = {
      at: curve.at,
      cs: curve.criticalSpeed,
      vma: vmaFromBest(curve.best),
    };
    curve.history = (shouldAppend ? [...past, point] : past).slice(-16);
    patch.pace_curve = curve;
  }
  if (exec) patch.last_quality_exec = exec;
  if (!Object.keys(patch).length) return;
  // Même règle : une colonne absente ou un refus ne se taisent plus (une ligne par jour et par cause).
  const { error: ePatch } = await admin.from("profiles").update(patch).eq("id", opts.userId);
  if (ePatch) await journaliserEchecUneFois(admin, { source: "performance", message: `Courbe d'allure / exécution non enregistrées : ${ePatch.code ?? "?"} ${causeStable(ePatch)}`, meta: { userId: opts.userId, colonnes: Object.keys(patch) } });
}

/**
 * DÉRIVE CARDIAQUE (découplage aérobie).
 *
 * Rapport allure/FC sur la seconde moitié d'un effort continu comparé à la première.
 * C'est le meilleur marqueur d'ENDURANCE AÉROBIE : il dit si l'athlète tient son allure
 * sans que le cœur monte. Un coureur qui dérive de 8 % sur une heure explosera au 7e km
 * de son 10 km ; un coureur sous 5 % est prêt à tenir son allure jusqu'au bout.
 *
 * Le champ `decoupling` d'intervals.icu est resté NUL sur 100 % des séances de ce
 * compte. Les flux, eux, existent (3 000 points de FC et de vitesse par séance) : la
 * mesure était disponible, elle n'était simplement pas calculée.
 *
 * Convention : positif = la FC monte à allure égale (dérive, mauvais signe).
 */
export async function cardiacDrift(activityId: string, apiKey: string): Promise<number | null> {
  try {
    const r = await fetchIntervals(`${BASE}/activity/${activityId}/streams?types=heartrate,velocity_smooth`, {
      headers: auth(apiKey), signal: AbortSignal.timeout(15000),
    });
    if (!r.ok) return null;
    const j = await r.json();
    const arr = Array.isArray(j) ? j : [j];
    const hr = arr.find((x) => x?.type === "heartrate")?.data as number[] | undefined;
    const vel = arr.find((x) => x?.type === "velocity_smooth")?.data as number[] | undefined;
    if (!hr?.length || !vel?.length) return null;
    const n = Math.min(hr.length, vel.length);
    if (n < 1800) return null;   // moins de 30 min : la dérive n'a pas le temps de s'exprimer

    // On écarte les 5 premières minutes : la FC n'a pas fini de monter, le rapport y est
    // artificiellement favorable et gonflerait mécaniquement la dérive.
    const start = 300;
    const usable = n - start;
    const mid = start + Math.floor(usable / 2);
    const ratio = (from: number, to: number) => {
      let sv = 0, sh = 0, c = 0;
      for (let i = from; i < to; i++) {
        const v = vel[i], h = hr[i];
        // Seuils : au repos ou à l'arrêt, le rapport n'a aucun sens.
        if (typeof v !== "number" || typeof h !== "number" || v < 1.8 || h < 90) continue;
        sv += v; sh += h; c++;
      }
      return c > 60 ? (sv / c) / (sh / c) : null;
    };
    const first = ratio(start, mid), second = ratio(mid, n);
    if (first == null || second == null || first <= 0) return null;
    // Le rapport allure/FC BAISSE quand on dérive → on inverse pour que positif = dérive.
    const drift = ((first - second) / first) * 100;
    return Math.abs(drift) > 40 ? null : Math.round(drift * 10) / 10;
  } catch { return null; }
}
