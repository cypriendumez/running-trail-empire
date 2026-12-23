/**
 * LA SORTIE LONGUE À VÉLO NE FAIT PLUS FONDRE LE VOLUME (23/12/2026, trouvé par @HeadCoach).
 *
 * « Sorties longues : En vélo » retirait les kilomètres de la sortie longue du volume à courir, sans que le vélo soit
 * compté nulle part : 60 km par semaine tombaient à 22 en seize semaines, plan suivi à la lettre. Invisible sur un seul
 * plan, ce défaut ne se voit qu'EN BOUCLE : le vrai coach bâtit la semaine, le coureur simulé la suit.
 *
 * ⚠️ Une première correction comptait TOUT le vélo : un coureur qui roulait déjà, un blessé ou un coureur en reprise
 * recevait plus de course (60 km + 2 h de vélo : 65 km courus au lieu de 48). D'où les cas « il roulait déjà ».
 * ⚠️ La deuxième prenait un footing pour « la sortie longue courue quand même » : le volume fondait encore, sauf chez
 * les coureurs aux sept jours libres, les seuls essayés. D'où les jours libres variés et le plan rebâti chaque matin.
 *
 *   npx tsx tests/longue-velo.test.ts
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { buildAthleteContext } from "../src/lib/ai/coachContext";
import { buildWeekPlan, planALaSensation } from "../src/lib/ai/autoPlan";
import { PLAN_T } from "../src/lib/ai/planI18n";
import { longuesAVelo, lireLonguePrescrite } from "../src/lib/coach/longueVelo";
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
    for (const m of ["lte", "lt", "gt", "in", "or", "neq", "is", "ilike"]) q[m] = () => q;
    q.not = (c: string) => { lignes = lignes.filter((l) => l[c] != null); return q; };
    // Les alias de PostgREST (« tags:data->tags ») : la ligne rendue porte les champs de `data`.
    q.select = (c?: string) => { if (/^date:data->>date/.test(c ?? "")) lignes = lignes.map((l) => ({ ...(l.data as Ligne), type: l.type, created_at: l.created_at })); return q; };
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
const course = (d: string, km: number, dure = false): Ligne => ({ id: `r${d}`, date: d, type: dure ? "tempo" : "easy", sport: "run", distance_km: km, duration_seconds: Math.round(km * 330), avg_hr: dure ? 160 : 128, max_hr: 165, tss: Math.round(km * (dure ? 7 : 5)) });
const velo = (d: string, min: number): Ligne => ({ id: `v${d}`, date: d, type: "easy", sport: "bike", distance_km: Math.round(min * 0.45), duration_seconds: min * 60, avg_hr: 125, max_hr: 145, tss: Math.round(min * 0.7) });

/** Du dimanche au samedi. */
const SEMAINES: Record<number, number[]> = { 60: [17, 0, 11, 12, 0, 12, 8], 40: [12, 0, 9, 10, 0, 9, 0], 95: [24, 0, 16, 15, 14, 14, 12], 45: [0, 0, 11, 14, 0, 12, 8], 25: [9, 0, 8, 0, 8, 0, 0], 0: [0, 0, 0, 0, 0, 0, 0] };
type Seance = ReturnType<typeof buildWeekPlan>[number];
const corpsVelo = (s: Seance) => { const m = s.detail.match(/→ (?:(\d+)h(\d{2})|(\d+) min) en FC Z2/); assert.ok(m, `durée du vélo illisible : ${s.detail}`); return m[3] ? Number(m[3]) : Number(m[1]) * 60 + Number(m[2]); };

type Cas = { km: number; mode: "run" | "bike"; semaines: number; sorties: number; roule?: boolean; profil?: Ligne;
  /** Minutes de vélo faites de lui-même, avant le réglage : le samedi, ou chaque jour. */ veloAvant?: number; chaqueJour?: boolean;
  /** Jours sans courir avant le début. */ arret?: number; /** Douleur (sur 10) déclarée la semaine `s`. */ mal?: (s: number) => number | null;
  libres?: number[]; /** Il court AUSSI cette part de la sortie longue, tant de jours après. */ enPlus?: [number, number]; /** Il court ce jour-là au lieu de rouler. */ auLieu?: boolean; /** Le plan rebâti chaque matin, comme en production (chaque semaine sinon). */ quotidien?: boolean };
/** Kilomètres COURUS, semaine après semaine. `roule: false` : il saute la sortie à vélo. */
async function enBoucle(c: Cas) {
  const faites: Ligne[] = [], km: number[] = [], plans: Seance[][] = [], notes: Ligne[] = [], reel = T0;
  for (let i = 120; i > 0; i--) {
    const d = plusJ(DEBUT, -i), j = new VraieDate(`${d}T12:00:00Z`).getUTCDay(), n = SEMAINES[c.km][j];
    if (n && i > (c.arret ?? 0)) faites.push(course(d, n));
    if (c.veloAvant && (c.chaqueJour || j === 6)) faites.push(velo(d, c.veloAvant));
  }
  try {
    const pas = c.quotidien ? 1 : 7;
    for (let k = 0; k < c.semaines * 7; k += pas) {
      const s = Math.floor(k / 7), d = plusJ(DEBUT, k), hier = plusJ(d, -1); T0 = VraieDate.parse(`${d}T05:00:00Z`);
      const niveau = c.mal?.(s) ?? null;
      if (k % 7 === 0) {
        if (niveau) notes.push({ id: `d${s}`, user_id: "u", type: "pain_report", created_at: `${hier}T10:00:00Z`, data: { zone: "Mollet gauche", level: niveau, date: hier } });
        else for (const m of notes) if (m.type === "pain_report") m.data = { ...(m.data as Ligne), etat: "resolu", majA: hier };
      }
      const ctx = await buildAthleteContext(fauxClient({
        profiles: [{ id: "u", preferred_language: "fr", age: 32, running_years: 8, available_days: c.libres ?? [0, 1, 2, 3, 4, 5, 6], health_conditions: [], injury_zones: [], health_declared: true, peut_courir_30min: true, days_per_week: c.sorties, long_run_mode: c.mode, target_weekly_km: null, ...c.profil }],
        performance_baselines: [{ vma_kmh: 16, max_hr: 190, tested_at: plusJ(DEBUT, -20) }], workouts: faites, notifications: notes,
      }), "u");
      const plan = buildWeekPlan(ctx, instantDuJour(d)); plans.push(plan);
      // Ce que l'enregistrement du plan fait (lib/ai/autoCoach) : il efface les jours à venir, puis réécrit.
      for (let n = notes.length - 1; n >= 0; n--) if (notes[n].type === "coach_session" && String((notes[n].data as Ligne).date) >= d) notes.splice(n, 1);
      for (const p of plan) notes.push({ id: `s${p.date}${p.title}`, user_id: "u", type: "coach_session", created_at: `${d}T05:00:00Z`, data: { date: p.date, sessionType: p.type, tags: p.tags, ...(p.veloLong ? { veloLong: p.veloLong } : {}) } });
      let total = 0;
      for (const p of c.quotidien ? plan.filter((x) => x.date === d) : plan) {
        if (p.veloLong && c.auLieu) { faites.push(course(p.date, p.veloLong.km)); total += p.veloLong.km; continue; }
        if (p.veloLong && c.enPlus) { const n = Math.round(p.veloLong.km * c.enPlus[0] * 10) / 10; faites.push({ ...course(plusJ(p.date, c.enPlus[1]), n), id: `e${p.date}` }); total += n; }
        if (/^Vélo/.test(p.type)) { if (c.roule !== false && /longue/i.test(p.title)) faites.push(velo(p.date, corpsVelo(p) + 25)); continue; }
        if (/Repos|Renfo/i.test(p.type)) continue;
        const n = kmPrevu(p as never) ?? (/Récup/.test(p.type) ? 5 : 11);
        if (n > 0) { total += n; faites.push(course(p.date, n, /VMA|Seuil|Sp/.test(p.type))); }
      }
      km[s] = (km[s] ?? 0) + total;
    }
    km.forEach((n, s) => { km[s] = Math.round(n); });
  } finally { T0 = reel; }
  if (process.env.VOIR) console.log(JSON.stringify(c), km.join());
  return { km, plans };
}
const minutesDe = (d: string) => d.split("\n").flatMap((l) => { const m = l.match(/(?:(\d+)h)?(\d+)m\b/); return m ? [Number(m[1] ?? 0) * 60 + Number(m[2])] : []; });
const moyenne = (l: number[]) => l.reduce((a, b) => a + b, 0) / l.length;

async function main() {
  await test("en boucle, 16 semaines : le volume couru à côté du vélo ne fond plus, et reste sous celui du même coureur qui court sa sortie longue", async () => {
    for (const [km, sorties] of [[40, 4], [60, 5], [95, 6]] as const) {
      const v = await enBoucle({ km, mode: "bike", semaines: 16, sorties });
      const debut = moyenne(v.km.slice(0, 4)), fin = moyenne(v.km.slice(12));
      assert.ok(fin >= debut * 0.95, `${km} km : ${v.km}`);
      const r = await enBoucle({ km, mode: "run", semaines: 16, sorties });
      assert.ok(fin < moyenne(r.km.slice(12)), `${km} km : plus de course avec le vélo (${v.km}) que sans (${r.km})`);
    }
  });
  await test("en boucle, comme en vrai : jours libres comptés, plan rebâti chaque matin, 25 km, première année, fracture, après une douleur", async () => {
    const cinq = [0, 2, 3, 5, 6], fracture = { injury_zones: ["fracture_fatigue"] }, debutant = { running_years: 0.5 };
    const cas: Omit<Cas, "mode">[] = [
      { km: 60, sorties: 5, libres: cinq, semaines: 16, quotidien: true }, { km: 60, sorties: 5, libres: cinq, semaines: 16, quotidien: true, profil: fracture },
      { km: 40, sorties: 4, libres: [0, 2, 3, 5], semaines: 16, quotidien: true, profil: debutant }, { km: 40, sorties: 4, libres: [0, 2, 3, 5], semaines: 16, profil: debutant },
      { km: 25, sorties: 3, semaines: 16 },
    ];
    for (const c of cas) {
      const { km } = await enBoucle({ ...c, mode: "bike" });
      assert.ok(moyenne(km.slice(12)) >= moyenne(km.slice(0, 4)) * 0.85, `${JSON.stringify(c)} : ${km}`);
    }
    const { km } = await enBoucle({ km: 60, sorties: 5, mode: "bike", semaines: 16, mal: (s) => (s >= 3 && s < 8 ? 5 : null) });
    assert.ok(moyenne(km.slice(12)) >= 36, `après une douleur : ${km}`);
  });
  await test("il ne roule pas : le vélo prévu mais pas fait ne compte pas", async () => {
    const fait = await enBoucle({ km: 60, mode: "bike", semaines: 8, sorties: 5 }), saute = await enBoucle({ km: 60, mode: "bike", semaines: 8, sorties: 5, roule: false });
    assert.ok(moyenne(saute.km.slice(5)) < moyenne(fait.km.slice(5)), `${saute.km} contre ${fait.km}`);
  });
  await test("il roulait déjà : pas un kilomètre de course de plus (sain, fracture, première année, reprise, douleur, cycliste)", async () => {
    const fracture = { injury_zones: ["fracture_fatigue"] }, debutant = { running_years: 0.5 };
    const cas: (Omit<Cas, "mode" | "semaines"> & { semaines?: number })[] = [
      { km: 60, sorties: 5, veloAvant: 120 }, { km: 60, sorties: 5, veloAvant: 120, profil: fracture }, { km: 60, sorties: 5, veloAvant: 180, chaqueJour: true },
      { km: 40, sorties: 4, veloAvant: 150, profil: debutant }, { km: 45, sorties: 5, veloAvant: 120 }, { km: 45, sorties: 5, veloAvant: 120, profil: fracture },
      { km: 60, sorties: 5, veloAvant: 120, arret: 10 }, { km: 60, sorties: 5, veloAvant: 120, arret: 21 }, { km: 60, sorties: 5, veloAvant: 120, arret: 10, profil: fracture },
      { km: 0, sorties: 5, veloAvant: 150 }, { km: 60, sorties: 5, veloAvant: 120, semaines: 7, mal: (s) => (s >= 1 && s < 5 ? 5 : null) },
    ];
    for (const c of cas) {
      const b = { semaines: 4, ...c, mode: "bike" as const };
      const avec = await enBoucle(b), sans = await enBoucle({ ...b, veloAvant: 0 });
      avec.km.forEach((k, s) => assert.ok(k <= sans.km[s] + 1, `${JSON.stringify(c)} : ${avec.km} contre ${sans.km} sans vélo d'avant`));
    }
  });
  await test("reprise et douleur, plan suivi : jamais plus de course que le même coureur en réglage « En course »", async () => {
    for (const c of [{ arret: 10, semaines: 6 }, { arret: 21, semaines: 6 }, { arret: 45, semaines: 8, quotidien: true, libres: [0, 2, 3, 5, 6] }, { semaines: 9, mal: (s: number) => (s >= 3 && s < 8 ? 5 : null) }]) {
      const v = await enBoucle({ km: 60, sorties: 5, mode: "bike", ...c }), r = await enBoucle({ km: 60, sorties: 5, mode: "run", ...c });
      v.km.forEach((k, s) => assert.ok(k <= r.km[s] + 1, `${JSON.stringify(c)} : ${v.km} contre ${r.km}`));
    }
  });
  await test("ce qui compte : la sortie demandée ET faite, sa distance prévue au plus, une seule fois", () => {
    const run = (date: string, km: number) => ({ date, sport: "run", distance_km: km, duration_seconds: km * 360 });
    const bike = (date: string, min: number | null) => ({ date, sport: "bike", distance_km: 40, duration_seconds: min == null ? null : min * 60 });
    const p = (date: string, km = 15, min = 90) => ({ date, sessionType: "Vélo", tags: ["Vélo"], veloLong: { km, min } }), un = [{ date: "2027-01-10", distance_km: 15 }];
    const footing = (date: string, km: number) => ({ date, sessionType: "Endurance", tags: ["Endurance", `${String(km).replace(".", ",")} km`] });
    assert.deepEqual(longuesAVelo([p("2027-01-10")], [run("2027-01-08", 10), bike("2027-01-10", 300)]), un);
    assert.deepEqual(longuesAVelo([p("2027-01-10")], [bike("2027-01-11", 115)]), un, "faite le lendemain");
    assert.deepEqual(longuesAVelo([p("2027-01-10")], [bike("2027-01-09", 115)]), [], "la veille : le plan la redemande");
    assert.deepEqual(longuesAVelo([p("2027-01-10")], [bike("2027-01-10", 45)]), [{ date: "2027-01-10", distance_km: 7.5 }], "moitié faite");
    assert.deepEqual(longuesAVelo([p("2027-01-10"), p("2027-01-08")], [bike("2027-01-10", 115), bike("2027-01-08", 115)]), un, "déplacée par une replanification");
    assert.equal(longuesAVelo([p("2027-01-10"), p("2027-01-03")], [bike("2027-01-10", 115), bike("2027-01-03", 115)]).length, 2);
    assert.deepEqual(longuesAVelo([p("2027-01-10")], [bike("2027-01-07", 115), bike("2027-01-10", null)]), []);
    assert.deepEqual(longuesAVelo([], [bike("2027-01-10", 300)]), [], "du vélo fait de lui-même");
    // La sortie longue courue quand même, jamais reconnue à sa seule distance.
    const roule = bike("2027-01-10", 115);
    assert.deepEqual(longuesAVelo([p("2027-01-10"), footing("2027-01-12", 15.5)], [roule, run("2027-01-12", 15.5)]), un, "un footing demandé par le plan");
    assert.deepEqual(longuesAVelo([p("2027-01-10"), { date: "2027-01-12", sessionType: "VMA", tags: ["VMA"] }], [roule, run("2027-01-12", 16)]), un, "une séance de qualité");
    assert.deepEqual(longuesAVelo([p("2027-01-10"), footing("2027-01-08", 12)], [roule, run("2027-01-08", 20)]), [], "bien plus long que demandé");
    assert.deepEqual(longuesAVelo([p("2027-01-10"), footing("2027-01-07", 12)], [roule, run("2027-01-09", 17)]), [], "un jour où rien n'était demandé");
    assert.deepEqual(longuesAVelo([p("2027-01-10"), footing("2027-01-07", 18)], [roule, run("2027-01-09", 17)]), un, "un footing décalé d'un jour");
    assert.deepEqual(lireLonguePrescrite(p("2027-01-10")), { date: "2027-01-10", km: 15, min: 90 });
    for (const d of [null, {}, { ...p("2027-01-10"), veloLong: null }, { ...p("2027-01-10"), veloLong: { km: "x", min: 90 } }, { ...p("2027-01-10"), sessionType: "Repos" }, { ...p("2027-01-10"), date: null }]) assert.equal(lireLonguePrescrite(d), null);
  });
  await test("le jour du vélo reste au plan quand il roule, et s'en va s'il ne roule jamais", async () => {
    const c = { km: 95, mode: "bike" as const, semaines: 5, sorties: 6 }, rates = (p: Seance[][]) => p.flat().filter((x) => /Tu n'as pas couru ce jour-là/.test(x.why)).length;
    assert.equal(rates((await enBoucle(c)).plans), 0);
    assert.ok(rates((await enBoucle({ ...c, roule: false })).plans) > 0);
  });
  await test("il court ce jour-là au lieu de rouler : le jour reste au plan", async () => {
    const { plans } = await enBoucle({ km: 60, mode: "bike", semaines: 5, sorties: 5, libres: [0, 2, 3, 5, 6], quotidien: true, auLieu: true });
    assert.equal(plans.flat().filter((x) => /Tu n'as pas couru ce jour-là/.test(x.why)).length, 0);
  });
  await test("il court sa sortie longue EN PLUS du vélo, à 90, 97 ou 100 % : elle ne compte pas deux fois", async () => {
    const base = { km: 40, sorties: 4, libres: [0, 2, 3, 5], semaines: 12, quotidien: true };
    for (const c of [{}, { profil: { injury_zones: ["fracture_fatigue"] } }, { mal: (s: number) => (s >= 3 && s < 8 ? 5 : null) }, { arret: 21 }]) {
      const r = moyenne((await enBoucle({ ...base, ...c, mode: "run" })).km.slice(8));
      for (const enPlus of [[0.9, 1], [0.97, 1], [1, 1], [0.97, 0]] as [number, number][]) {
        const { km } = await enBoucle({ ...base, ...c, mode: "bike", enPlus });
        assert.ok(moyenne(km.slice(8)) <= r * 1.08, `${JSON.stringify({ ...c, enPlus })} : ${km} contre ${r} en course`);
      }
    }
  });
  await test("la note est écrite avec la séance, et seulement sur la sortie longue à vélo", async () => {
    const [v, r] = [await enBoucle({ km: 60, mode: "bike", semaines: 1, sorties: 5 }), await enBoucle({ km: 60, mode: "run", semaines: 1, sorties: 5 })];
    const s = v.plans[0].filter((p) => p.veloLong);
    assert.equal(s.length, 1);
    assert.ok(/longue/i.test(s[0].title) && s[0].veloLong!.min === corpsVelo(s[0]) && s[0].veloLong!.km > 0, JSON.stringify(s[0].veloLong));
    assert.ok(r.plans[0].every((p) => !p.veloLong));
    const source = readFileSync("src/lib/ai/autoCoach.ts", "utf8").replace(/^\s*\/\/.*$/gm, "");
    assert.match(source, /\.\.\.\(d\.veloLong \? \{ veloLong: d\.veloLong \} : \{\}\)/);
  });
  await test("UNE durée, le retour au calme réglé, et la montre reçoit exactement le texte", async () => {
    for (const [km, sorties] of [[0, 5], [40, 4], [95, 6]] as const) {
      const { plans } = await enBoucle({ km, mode: "bike", semaines: 1, sorties, profil: { warmup_min: 15, cooldown_min: 15 } });
      const s = plans[0].find((p) => /longue/i.test(p.title));
      assert.ok(s, `${km} km : aucune sortie longue à vélo`);
      assert.ok(!/ à 2h/.test(s.detail) && /Retour au calme 15 min/.test(s.detail), s.detail);
      const w = buildWorkoutDescription(s.title, s.detail, s.type, null, 16, 15, 15)!;
      assert.equal(w.sport, "Ride");
      assert.deepEqual(minutesDe(w.description), [15, corpsVelo(s), 15], `${s.detail}\n${w.description}`);
    }
    // À la sensation (grossesse), le même texte sans zone : la montre garde la durée écrite.
    const s = (await enBoucle({ km: 60, mode: "bike", semaines: 1, sorties: 5 })).plans[0].find((p) => p.veloLong)!;
    const doux = planALaSensation({ pilotageSensation: true } as never, [s])[0];
    assert.match(doux.detail, /à la sensation/);
    assert.deepEqual(minutesDe(buildWorkoutDescription(doux.title, doux.detail, doux.type, null, 16, 15, 10)!.description), [15, corpsVelo(s), 10], doux.detail);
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
