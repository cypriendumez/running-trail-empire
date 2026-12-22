/**
 * LA SORTIE LONGUE À VÉLO NE FAIT PLUS FONDRE LE VOLUME (23/12/2026, trouvé par @HeadCoach).
 *
 * « Sorties longues : En vélo » retirait les kilomètres de la sortie longue du volume à courir, sans que le vélo soit
 * compté nulle part : 60 km par semaine tombaient à 22 en seize semaines, plan suivi à la lettre. Invisible sur un seul
 * plan, ce défaut ne se voit qu'EN BOUCLE : le vrai coach bâtit la semaine, le coureur simulé la suit.
 *
 *   npx tsx tests/longue-velo.test.ts
 */
import assert from "node:assert/strict";
import { buildAthleteContext } from "../src/lib/ai/coachContext";
import { buildWeekPlan } from "../src/lib/ai/autoPlan";
import { PLAN_T } from "../src/lib/ai/planI18n";
import { longuesAVelo } from "../src/lib/coach/longueVelo";
import { kmPrevu } from "../src/lib/coach/prevuRealise";
import { buildWorkoutDescription } from "../src/lib/watch/intervals";
import { instantDuJour } from "../src/lib/time/fuseau";

let ok = 0, ko = 0;
async function test(nom: string, f: () => Promise<void> | void) {
  try { await f(); ok++; console.log(`  ✓ ${nom}`); } catch (e) { ko++; console.error(`  ✗ ${nom}\n    ${(e as Error).message}`); }
}

// Jour FIGÉ, avancé par la seule simulation (les semaines allégées tombent autrement selon la date).
const VraieDate = Date;
let T0 = VraieDate.parse("2026-12-22T10:00:00Z");
globalThis.Date = class extends VraieDate {
  constructor(...a: unknown[]) { super(...((a.length ? a : [T0]) as [number])); }
  static now() { return T0; }
} as unknown as DateConstructor;
const DEBUT = "2026-12-22";
const plusJ = (j: string, n: number) => { const d = new VraieDate(`${j}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };

type Ligne = Record<string, unknown>;
function fauxClient(tables: Record<string, Ligne[]>) {
  const from = (table: string) => {
    let lignes = [...(tables[table] ?? [])], max = 1000;
    const q: Record<string, unknown> = {};
    for (const m of ["select", "lte", "lt", "gt", "in", "or", "neq", "is", "ilike"]) q[m] = () => q;
    q.not = (c: string) => { lignes = lignes.filter((l) => l[c] != null); return q; };
    q.eq = (c: string, v: unknown) => { lignes = lignes.filter((l) => !(c in l) || l[c] === v); return q; };
    q.gte = (c: string, v: string) => { if (c === "date") lignes = lignes.filter((l) => String(l.date) >= v); return q; };
    q.order = (c: string, o?: { ascending?: boolean }) => { const s = o?.ascending ? 1 : -1; lignes.sort((a, b) => s * String(a[c] ?? "").localeCompare(String(b[c] ?? ""))); return q; };
    q.limit = (n: number) => { max = Math.min(1000, n); return q; };
    q.single = q.maybeSingle = () => Promise.resolve({ data: lignes[0] ?? null, error: null });
    q.then = (oui: (v: unknown) => unknown, non: (e: unknown) => unknown) => Promise.resolve({ data: lignes.slice(0, max), error: null }).then(oui, non);
    return q;
  };
  return { from } as never;
}
const course = (d: string, km: number, dure = false): Ligne => ({ id: `r${d}`, date: d, type: dure ? "tempo" : "easy", sport: "run", distance_km: km, duration_seconds: Math.round(km * 330), avg_hr: dure ? 160 : 135, max_hr: 165, tss: Math.round(km * (dure ? 7 : 5)) });
const velo = (d: string, min: number): Ligne => ({ id: `v${d}`, date: d, type: "easy", sport: "bike", distance_km: Math.round(min * 0.45), duration_seconds: min * 60, avg_hr: 125, max_hr: 145, tss: Math.round(min * 0.7) });

/** Du dimanche au samedi. */
const SEMAINES: Record<number, number[]> = { 60: [17, 0, 11, 12, 0, 12, 8], 40: [12, 0, 9, 10, 0, 9, 0], 95: [24, 0, 16, 15, 14, 14, 12], 0: [0, 0, 0, 0, 0, 0, 0] };
type Seance = ReturnType<typeof buildWeekPlan>[number];
const corpsVelo = (s: Seance) => { const m = s.detail.match(/→ (?:(\d+)h(\d{2})|(\d+) min) en FC Z2/); assert.ok(m, `durée du vélo illisible : ${s.detail}`); return m[3] ? Number(m[3]) : Number(m[1]) * 60 + Number(m[2]); };

type Cas = { km: number; mode: "run" | "bike"; semaines: number; sorties: number; roule?: boolean; veloAvant?: number; profil?: Ligne };
/** Kilomètres COURUS, semaine après semaine. `roule: false` : il saute la sortie à vélo. */
async function enBoucle(c: Cas) {
  const faites: Ligne[] = [], km: number[] = [], plans: Seance[][] = [], reel = T0;
  for (let i = 120; i > 0; i--) {
    const d = plusJ(DEBUT, -i), n = SEMAINES[c.km][new VraieDate(`${d}T12:00:00Z`).getUTCDay()];
    if (n) faites.push(course(d, n));
    if (c.veloAvant) faites.push(velo(d, c.veloAvant));
  }
  try {
    for (let s = 0; s < c.semaines; s++) {
      const d = plusJ(DEBUT, 7 * s); T0 = VraieDate.parse(`${d}T05:00:00Z`);
      const ctx = await buildAthleteContext(fauxClient({
        profiles: [{ id: "u", preferred_language: "fr", age: 32, running_years: 8, available_days: [0, 1, 2, 3, 4, 5, 6], health_conditions: [], injury_zones: [], health_declared: true, peut_courir_30min: true, days_per_week: c.sorties, long_run_mode: c.mode, target_weekly_km: null, ...c.profil }],
        performance_baselines: [{ vma_kmh: 16, max_hr: 190, tested_at: plusJ(DEBUT, -20) }], workouts: faites,
      }), "u");
      const plan = buildWeekPlan(ctx, instantDuJour(d)); plans.push(plan);
      let total = 0;
      for (const p of plan) {
        if (/^Vélo/.test(p.type)) { if (c.roule !== false && /longue/i.test(p.title)) faites.push(velo(p.date, corpsVelo(p) + 25)); continue; }
        if (/Repos|Renfo/i.test(p.type)) continue;
        const n = kmPrevu(p as never) ?? (/Récup/.test(p.type) ? 5 : 11);
        if (n > 0) { total += n; faites.push(course(p.date, n, /VMA|Seuil|Sp/.test(p.type))); }
      }
      km.push(Math.round(total));
    }
  } finally { T0 = reel; }
  if (process.env.VOIR) console.log(JSON.stringify(c), km.join());
  return { km, plans };
}
const moyenne = (l: number[]) => l.reduce((a, b) => a + b, 0) / l.length;

async function main() {
  await test("en boucle, 16 semaines : le volume couru à côté du vélo ne fond plus, et ne dépasse jamais celui d'avant", async () => {
    for (const [km, sorties] of [[40, 4], [60, 5], [95, 6]] as const) {
      const v = await enBoucle({ km, mode: "bike", semaines: 16, sorties });
      const debut = moyenne(v.km.slice(0, 4)), fin = moyenne(v.km.slice(12));
      assert.ok(fin >= debut * 0.95, `${km} km : ${v.km}`);
      const r = await enBoucle({ km, mode: "run", semaines: 16, sorties });
      assert.ok(fin < moyenne(r.km.slice(12)), `${km} km : plus de course avec le vélo (${v.km}) que sans (${r.km})`);
    }
  });
  await test("il ne roule pas : le vélo prévu mais pas fait ne compte pas", async () => {
    const fait = await enBoucle({ km: 60, mode: "bike", semaines: 8, sorties: 5 }), saute = await enBoucle({ km: 60, mode: "bike", semaines: 8, sorties: 5, roule: false });
    assert.ok(moyenne(saute.km.slice(5)) < moyenne(fait.km.slice(5)), `${saute.km} contre ${fait.km}`);
  });
  await test("un cycliste qui ne court pas ne reçoit pas un kilomètre de plus", async () => {
    const sans = await enBoucle({ km: 0, mode: "bike", semaines: 1, sorties: 5 }), avec = await enBoucle({ km: 0, mode: "bike", semaines: 1, sorties: 5, veloAvant: 150 });
    assert.ok(avec.km[0] <= sans.km[0], `${avec.km} contre ${sans.km}`);
  });
  await test("réglage « En course » : le vélo d'un coureur ne change pas son volume d'un kilomètre", async () => {
    assert.deepEqual(longuesAVelo([{ date: "2027-01-10", sport: "bike", duration_seconds: 7200 }], 25), []);
    const c = { km: 60, mode: "run" as const, semaines: 1, sorties: 5 };
    const [a, b] = [await enBoucle(c), await enBoucle({ ...c, veloAvant: 40 })];
    assert.ok(b.km[0] <= a.km[0], `${b.km} contre ${a.km}`);
  });
  await test("les bornes : une seule par semaine, la moitié de la course au plus, durée et allure connues", () => {
    const run = (date: string, km: number, sec: number | null = km * 360) => ({ date, sport: "run", distance_km: km, duration_seconds: sec });
    const bike = (date: string, min: number | null) => ({ date, sport: "bike", distance_km: 40, duration_seconds: min == null ? null : min * 60 });
    const quatre = [run("2027-01-04", 10), run("2027-01-06", 10), run("2027-01-08", 10), run("2027-01-09", 10)];
    // 85 min − 25 = 60 min à 6'00/km : 10 km.
    assert.deepEqual(longuesAVelo([...quatre, bike("2027-01-10", 85)], 25), [{ date: "2027-01-10", distance_km: 10 }]);
    assert.deepEqual(longuesAVelo([...quatre, bike("2027-01-10", 300)], 25), [{ date: "2027-01-10", distance_km: 20 }]);
    assert.equal(longuesAVelo([...quatre, bike("2027-01-10", 85), bike("2027-01-08", 80), bike("2027-01-06", 80)], 25).length, 1);
    assert.deepEqual(longuesAVelo([...quatre, bike("2027-01-10", 20)], 25), []);
    assert.deepEqual(longuesAVelo([...quatre, bike("2027-01-10", null)], 25), []);
    assert.deepEqual(longuesAVelo([run("2027-01-08", 10, null), bike("2027-01-10", 85)], 25), []);
  });
  await test("UNE durée, le retour au calme réglé, et la montre reçoit exactement le texte", async () => {
    for (const [km, sorties] of [[0, 5], [40, 4], [95, 6]] as const) {
      const { plans } = await enBoucle({ km, mode: "bike", semaines: 1, sorties, profil: { warmup_min: 15, cooldown_min: 15 } });
      const s = plans[0].find((p) => /longue/i.test(p.title));
      assert.ok(s, `${km} km : aucune sortie longue à vélo`);
      assert.ok(!/ à 2h/.test(s.detail) && /Retour au calme 15 min/.test(s.detail), s.detail);
      const w = buildWorkoutDescription(s.title, s.detail, s.type, null, 16, 15, 15)!;
      assert.equal(w.sport, "Ride");
      const minutes = w.description.split("\n").flatMap((l) => { const m = l.match(/(?:(\d+)h)?(\d+)m\b/); return m ? [Number(m[1] ?? 0) * 60 + Number(m[2])] : []; });
      assert.deepEqual(minutes, [15, corpsVelo(s), 15], `${s.detail}\n${w.description}`);
    }
    for (const l of ["fr", "en", "de", "es", "pt"] as const) { const t = PLAN_T[l].veloLongDetail(12, "1h31", 7, ""); assert.ok(/12 min/.test(t) && /1h31/.test(t) && /7 min/.test(t) && !/2h/.test(t), t); }
  });
  await test("compte sans historique : une sortie à vélo courte, et jamais « scinde en deux » sur un petit footing", async () => {
    for (const mode of ["bike", "run"] as const) {
      const { plans } = await enBoucle({ km: 0, mode, semaines: 1, sorties: 6 });
      for (const p of plans[0]) assert.ok(!/DEUX sorties/i.test(p.detail + p.why), `${p.title} : ${p.detail}`);
      if (mode === "bike") assert.ok(corpsVelo(plans[0].find((p) => /longue/i.test(p.title))!) <= 45);
    }
  });
  console.log(`\n${ok} test(s) passé(s), ${ko} échec(s)`);
  if (ko) process.exit(1);
}
main();
