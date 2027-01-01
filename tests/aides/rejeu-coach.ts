/**
 * LE BANC DE REJEU DU COACH : un coureur fabriqué, le plan rebâti chaque matin, une horloge figée qui avance d'un jour par matin.
 * Écrit le 22/12/2026, utilisé par `jours-de-course`. L'importer fige `Date` pour tout le fichier de test.
 */
import { buildAthleteContext } from "../../src/lib/ai/coachContext";
import { buildWeekPlan } from "../../src/lib/ai/autoPlan";
import { decaleJour } from "../../src/lib/streak/compute";

let passed = 0; const fails: string[] = [];
export async function test(nom: string, fn: () => void | Promise<void>) {
  try { await fn(); passed++; console.log("  OK " + nom); }
  catch (e) { fails.push(nom); console.log("  ✗ " + nom + "\n      " + (e as Error).message); }
}
// Tout le rejeu vit à une date figée : le contexte lit l'horloge, elle avance donc d'un jour par matin rejoué.
export const DEPART = "2027-03-16"; export const Vraie = Date; let maintenant = Vraie.parse(`${DEPART}T06:00:00Z`);
globalThis.Date = class extends Vraie { constructor(...a: unknown[]) { super(...((a.length ? a : [maintenant]) as [number])); } static now() { return maintenant; } } as DateConstructor;
export const J = (n: number) => decaleJour(DEPART, n), wd = (n: number) => new Date(`${J(n)}T12:00:00Z`).getUTCDay();

export type L = Record<string, unknown>;
export function faux(tables: Record<string, L[]>) {
  return { from(t: string) {
    let l = [...(tables[t] ?? [])]; const q: L = {};
    const lire = (x: L, c: string) => (c.startsWith("data->>") ? (x.data as L | undefined)?.[c.slice(7)] : x[c]);
    for (const m of ["not", "ilike", "or", "neq", "is"]) q[m] = () => q;
    // SEULES LES COLONNES DEMANDÉES REVIENNENT, comme en production : il les rendait toutes, et un dénivelé jamais lu passait pour lu (01/01/2027).
    let cols: string[] | null = null;
    q.select = (c?: string) => { if (c && !/[*(>]/.test(c)) cols = c.split(",").map((x) => x.trim()); return q; };
    const rend = (x: L): L => (cols ? Object.fromEntries(cols.filter((k) => k in x).map((k) => [k, x[k]])) : x);
    q.in = (c: string, v: unknown[]) => { l = l.filter((x) => lire(x, c) === undefined || v.map(String).includes(String(lire(x, c)))); return q; };
    // Deux nombres se comparent en nombres : en texte, « 10 » passait avant « 9.5 » et une course de 10 km sortait du catalogue (01/01/2027).
    const b = (ok: (a: string | number, z: string | number) => boolean) => (c: string, v: unknown) => { l = l.filter((x) => { const a = lire(x, c); return a === undefined || (typeof a === "number" && typeof v === "number" ? ok(a, v) : ok(String(a), String(v))); }); return q; };
    q.eq = b((a, z) => a === z); q.gte = b((a, z) => a >= z); q.lte = b((a, z) => a <= z); q.gt = b((a, z) => a > z); q.lt = b((a, z) => a < z);
    q.order = (c: string, o?: { ascending?: boolean }) => { l.sort((a, z) => String(lire(a, c) ?? "").localeCompare(String(lire(z, c) ?? "")) * (o?.ascending === false ? -1 : 1)); return q; };
    q.limit = (n: number) => { l = l.slice(0, n); return q; };
    q.single = q.maybeSingle = async () => ({ data: l[0] ? rend(l[0]) : null, error: null });
    q.then = (ok: (v: unknown) => unknown, ko: (e: unknown) => unknown) => Promise.resolve({ data: l.map(rend), error: null }).then(ok, ko);
    return q;
  } } as unknown as Parameters<typeof buildAthleteContext>[0];
}
export const COURSE = /^(Endurance|Récup|VMA|Seuil|Spécifique|Côtes|Sortie longue|Test|Marche\/course)$/, DURE = /^(VMA|Seuil|Spécifique|Côtes)$/;
export const MOTIFS: Record<number, number[]> = { 2: [2, 6], 3: [2, 4, 0], 4: [2, 4, 6, 0], 5: [1, 2, 4, 6, 0], 6: [1, 2, 3, 4, 6, 0], 8: [1, 2, 3, 4, 5] /* jamais le week-end */ };
let lenteur = 1; // 1 = VMA 17 ; un débutant court le même kilomètre plus lentement
export const sortie = (j: number, km: number, dure = false, id = `s${j}`): L => ({ id, user_id: "u", date: J(j), type: "easy", sport: "run", distance_km: km, duration_seconds: Math.round(km * (dure ? 270 : 300) * lenteur),
  avg_hr: dure ? 165 : 135, max_hr: dure ? 182 : 150, tss: km * (dure ? 7 : 5), hr_zone_seconds: dure ? [900, 500, 300, 700, 300] : [km * 150, km * 140, km * 10, 0, 0] });

export const contexte = (courses: L[], regle: number | null, o: { notifications?: L[]; jours?: number[]; j?: number; profil?: L; vma?: number; nuits?: L[]; vfc?: L[]; /** Le catalogue des courses. */ catalogue?: L[] } = {}) => buildAthleteContext(faux({ races: o.catalogue ?? [], workouts: [...courses].reverse(), hrv_data: o.vfc ?? [], notifications: o.notifications ?? [],
  sleep_data: o.nuits ?? Array.from({ length: 14 }, (_, k) => ({ user_id: "u", date: J((o.j ?? 0) - k), total_sleep_min: 450, sleep_score: 84 })), performance_baselines: [{ user_id: "u", vma_kmh: o.vma ?? 17, tested_at: J(-20) }],
  profiles: [{ id: "u", preferred_language: "fr", age: 32, gender: "male", weight_kg: 68, height_cm: 178, max_hr: 188, resting_hr: 50, level: "confirme", days_per_week: regle, available_days: o.jours ?? [0, 1, 2, 3, 4, 5, 6], health_conditions: [], injury_zones: [], health_declared: true, running_years: 8, ...o.profil }] }), "u");

/** Rejoue `jours` matins : le coureur fait chaque jour exactement ce que le plan du matin pose pour ce jour. */
export async function rejoue(n: number, regle: number | null, jours = 28, debut = 0, suivi: (j: number) => boolean = () => true, o: { libre?: (j: number) => number; course?: number; courseKm?: number; /** Kilomètres vraiment courus d'une séance prescrite. */ fait?: (j: number, type: string, km: number) => number; /** Kilomètres d'avant, du dimanche au samedi. */ semaine?: number[]; jours?: number[]; profil?: L; vma?: number; /** Sortie ajoutée un jour où le plan ne posait rien. */ enPlus?: (j: number, prevue: boolean) => number; /** Autres lignes enregistrées (consignes, douleur…). */ notifs?: L[] } = {}) {
  lenteur = 17 / (o.vma ?? 17); const courses: L[] = [], prescrit: L[] = []; for (let d = -84 + debut; d < debut; d++) { const km = o.semaine ? o.semaine[wd(d)] : MOTIFS[n].includes(wd(d)) ? (wd(d) === 0 ? 14 : 9) : 0; if (km) courses.push(sortie(d, km)); }
  const avantKm = courses.filter((c) => String(c.date) >= J(debut - 28)).reduce((s, c) => s + Number(c.distance_km), 0) / 4;
  const faits: { j: number; km: number; type: string }[] = []; const rompus: string[] = []; let hier: ReturnType<typeof buildWeekPlan> = [];
  for (let j = debut; j < debut + jours; j++) {
    maintenant = Vraie.parse(`${J(j)}T06:00:00Z`);
    const ctx = await contexte(courses, regle, { j, jours: o.jours, profil: o.profil, vma: o.vma, notifications: [...(o.notifs ?? []), ...(o.course != null ? [{ user_id: "u", type: "race_objective", created_at: `${J(debut - 1)}T05:00:00Z`, data: { race: "Course", raceDate: J(o.course), distanceKm: o.courseKm ?? 10, targetSeconds: 270 * (o.courseKm ?? 10), targetTime: "" } }] : []), ...prescrit].reverse() });
    const plan = buildWeekPlan(ctx!, new Date(`${J(j)}T12:00:00Z`)), courir = plan.filter((d) => d.date === J(j) && COURSE.test(d.type));
    if (hier.length && !hier.some((d) => d.date === J(j) && COURSE.test(d.type)) && courir.length) rompus.push(J(j));
    hier = plan;
    // Comme l'appli : la séance du jour reste enregistrée, et le coach la relit le lendemain.
    for (const d of plan) if (d.date === J(j)) prescrit.push({ user_id: "u", type: "coach_session", created_at: `${J(j)}T05:00:00Z`, data: { date: d.date, sessionType: d.type, tags: d.tags } });
    const seul = j === o.course ? o.courseKm ?? 10 : o.libre?.(j) ?? 0; // une course, ou une sortie que le plan n'avait pas posée ce jour-là
    if (seul) { faits.push({ j, km: seul, type: j === o.course ? "Course" : "Sortie longue" }); courses.push(sortie(j, seul, j === o.course, `x${j}`)); }
    if (seul || !suivi(j)) continue;
    for (const d of courir) {
      const prevu = Number((d.tags ?? []).find((t) => /^[\d,.]+ km$/.test(t))?.replace(",", ".").replace(" km", "") ?? 9), dure = DURE.test(d.type);
      const km = o.fait ? o.fait(j - debut, d.type, prevu) : prevu; if (!km) continue;
      faits.push({ j, km, type: d.type }); courses.push(sortie(j, km, dure, `f${j}${d.type}`));
    }
    const plus = o.enPlus?.(j - debut, courir.length > 0) ?? 0;
    if (plus) { faits.push({ j, km: plus, type: "Endurance" }); courses.push(sortie(j, plus, false, `p${j}`)); }
  }
  const semaines = Array.from({ length: jours / 7 }, (_, k) => faits.filter((f) => f.j >= debut + 7 * k && f.j < debut + 7 * k + 7));
  lenteur = 1; return { avantKm, faits, rompus, sorties: semaines.map((s) => new Set(s.map((f) => f.j)).size), km: semaines.map((s) => Math.round(s.reduce((t, f) => t + f.km, 0))),
    dures: semaines.map((s) => s.filter((f) => DURE.test(f.type)).length), longues: semaines.map((s) => s.filter((f) => f.type === "Sortie longue").length) };
}

/** Règle l'horloge figée. */
export const horloge = (t: number) => { maintenant = t; };
/** Kilomètres moyens des quatre dernières semaines rejouées. */
export const fin = (r: { km: number[] }) => r.km.slice(-4).reduce((a, b) => a + b, 0) / 4;
/** Lance les tests puis rend le code de sortie : 1 au premier échec. */
export const conclure = (main: () => Promise<void>) => main().then(() => {
  console.log(`\n${passed} test(s) passé(s), ${fails.length} échec(s)`);
  if (fails.length) process.exit(1);
}).catch((e) => { console.error(e); process.exit(1); });
