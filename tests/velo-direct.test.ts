/**
 * LE VÉLO REÇU EN DIRECT, ET UN SEUL PLAN PAR COUREUR, figés le 25/12/2026.
 *  · 45 km en 1 h 30 s'affichaient « 2:00 /km » : le vélo se lit en km/h ;
 *  · deux heures très dures comptaient comme deux heures tranquilles : la charge suit la FC, sans rien inventer ;
 *  · Garmin et Hammerhead reliés ensemble lançaient deux plans en même temps.
 *   npx tsx tests/velo-direct.test.ts
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { chiffresEnTete, construireSections, kmhDepuisMps } from "../src/lib/activities/detailSeance";
import { chargeVelo, completerChargeVelo } from "../src/lib/coach/chargeVelo";
import { planSeul } from "../src/lib/coach/planUnique";
import { recalerApresHammerhead } from "../src/lib/hammerhead/synchro";
import { recalerApresGarmin } from "../src/lib/intervals/syncAndCoach";

let passed = 0; const fails: string[] = [];
async function test(nom: string, fn: () => void | Promise<void>) {
  try { await fn(); passed++; console.log(`  ✓ ${nom}`); }
  catch (e) { fails.push(`${nom} — ${(e as Error).message.split("\n")[0]}`); console.log(`  ✗ ${nom}`); }
}
const code = (f: string) => readFileSync(join(import.meta.dirname, "..", f), "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");

type Ligne = Record<string, unknown>;
/** Base de poche : applique les conditions, et la clé unique de `plans_en_cours`. */
function base(t: Record<string, Ligne[]>, panne = "") {
  const cond = (r: Ligne, c: string) => { const [, col, op, val] = c.match(/^(\w+)\.(is|lt)\.(.+)$/)!; return op === "is" ? r[col] == null : r[col] != null && String(r[col]) < val.replace(/"/g, ""); };
  return { from(table: string) {
    let op = "select", v: Ligne = {}; const ou: ((r: Ligne) => boolean)[] = []; const q: Record<string, unknown> = {}; t[table] ??= [];
    const fin = async () => {
      await new Promise((ok) => setTimeout(ok, 1));
      if (panne === `${table}.${op}`) return { data: null, error: { code: "57014", message: "x" } };
      const vues = t[table].filter((r) => ou.every((x) => x(r)));
      if (op === "insert") { if (table === "plans_en_cours" && t[table].some((r) => r.user_id === v.user_id)) return { data: null, error: { code: "23505", message: "x" } }; t[table].push({ ...v }); }
      if (op === "update") vues.forEach((r) => Object.assign(r, v));
      if (op === "delete") t[table] = t[table].filter((r) => !vues.includes(r));
      return { data: vues.map((r) => ({ ...r })), error: null };
    };
    const et = (f: (r: Ligne) => boolean) => { ou.push(f); return q; };
    for (const m of ["select", "limit", "order", "gte", "is"]) q[m] = () => q;
    for (const m of ["insert", "update"]) q[m] = (x: Ligne) => { op = m; v = x; return q; };
    Object.assign(q, { delete: () => { op = "delete"; return q; }, eq: (c: string, x: unknown) => et((r) => r[c] === x), lt: (c: string, x: string) => et((r) => String(r[c]) < x), not: (c: string) => et((r) => r[c] != null),
      or: (x: string) => et((r) => x.split(",").some((c) => cond(r, c))), maybeSingle: async () => { const r = await fin(); return { data: r.data?.[0] ?? null, error: r.error }; },
      then: (ok: (x: unknown) => unknown, ko: (e: unknown) => unknown) => fin().then(ok, ko) });
    return q;
  } } as never;
}

async function main() {
  await test("⚠️ 45 km en 1 h 30 à vélo : 30 km/h, jamais « 2:00 /km » ; la course garde son allure", () => {
    const a = { type: "Ride", distance: 45_000, moving_time: 5400, average_speed: 45_000 / 5400, gap: 8 };
    assert.deepEqual(chiffresEnTete(a, "fr")[2], { label: "Vitesse moy", val: "30,0", unit: "km/h" });
    assert.equal(chiffresEnTete({ ...a, average_speed: null }, "fr")[2].val, "—"); assert.equal(kmhDepuisMps(8, "en"), "28.8");
    const unites = (x: Ligne) => construireSections(x, null, "fr").find((s) => s.cle === "allure")!.items.map((i) => i.unit);
    for (const type of ["Ride", "GravelRide", "EBikeRide", "VirtualRide"]) assert.deepEqual(unites({ ...a, type }), ["km/h"], type);
    assert.deepEqual(unites({ ...a, type: "Run" }), ["/km", "/km", "km/h"]); assert.equal(chiffresEnTete({ ...a, type: "Run" }, "fr")[2].unit, "/km");
    const e = code("src/components/admin/SessionDetail.tsx");
    assert.match(e, /\{velo\s*\? <Chart [\s\S]{0,60}?kmh: p\.pace \? 60 \/ p\.pace : null[\s\S]{0,60}?dataKey="kmh"/); assert.match(e, /velo \? kmhDepuisMps\(l\.paceMps, lang\) : allureDepuisMps/); assert.match(e, /\{!velo && <td[^>]*>\{allureDepuisMps\(l\.gapMps\)/);
    const r = code("src/app/api/activity-detail/route.ts"); assert.match(r, /type: seLitEnVitesse\(w\.sport as string \| null\) \? "Ride" : "Run"/); assert.match(r, /power: watts > 0 \? \{ avg: watts/, "les watts enregistrés sont cachés");
  });
  await test("⚠️ la charge vélo suit la FC : une heure au seuil vaut 100, une sortie dure compte bien plus qu'une tranquille", () => {
    const r = { max: 190, seuil: 170 }, h2 = (fcMoy: number) => chargeVelo({ fcMoy, secondes: 7200 }, r)!;
    assert.equal(chargeVelo({ fcMoy: 170, secondes: 3600 }, r), 100); assert.deepEqual([h2(120), h2(165)], [100, 188]);
    assert.equal(chargeVelo({ fcMoy: 184, secondes: 3600 }, { max: 200, seuil: null }), 100, "seuil : 92 % de la FC max connue");
    assert.equal(chargeVelo({ fcMoy: 184, fcMax: 200, secondes: 3600 }, { max: 180, seuil: null }), 100, "un pic plus haut que la FC max connue la remplace");
    assert.equal(chargeVelo({ fcMoy: 230, secondes: 3600 }, r), 121, "capteur fou : plafonné");
  });
  await test("rien d'inventé : sans FC, sans repère mesuré ou en panne, pas de charge ; la course et une charge déjà là ne bougent pas", async () => {
    for (const s of [{ fcMoy: null, secondes: 3600 }, { fcMoy: 0, secondes: 3600 }, { fcMoy: 30, secondes: 3600 }, { fcMoy: 150, secondes: null }]) assert.equal(chargeVelo(s, { max: 190, seuil: null }), null);
    assert.equal(chargeVelo({ fcMoy: 150, fcMax: 190, secondes: 3600 }, { max: null, seuil: null }), null, "le pic d'une seule sortie n'est pas une FC max");
    const l = (o: Ligne = {}): Ligne => ({ sport: "bike", avg_hr: 170, duration_seconds: 3600, ...o }), tables = () => ({ profiles: [{ id: "u", max_hr: 190 }], performance_baselines: [{ user_id: "u", lt_hr: 170 }], workouts: [], error_logs: [] });
    const lignes = [l(), l({ sport: "run" }), l({ tss: 7 }), l({ avg_hr: null })]; await completerChargeVelo(base(tables()), "u", lignes);
    assert.deepEqual(lignes.map((x) => x.tss), [100, undefined, 7, undefined]);
    const p = [l()]; await completerChargeVelo(base(tables(), "profiles.select"), "u", p); assert.equal(p[0].tss, undefined);
    for (const [f, appel] of [["src/lib/garmin/alertes.ts", "completerChargeVelo(admin, userId, uniques)"], ["src/lib/hammerhead/synchro.ts", "completerChargeVelo(admin, l.user_id, [s.ligne])"]]) { const c = code(f), i = c.indexOf(`await ${appel}`); assert.ok(i > 0 && i < c.indexOf("await rangerSeances("), f); }
  });
  await test("⚠️ Garmin et Hammerhead au même instant : un seul plan à la fois, et l'autre garde sa marque", async () => {
    const marque = new Date().toISOString();
    const t: Record<string, Ligne[]> = { garmin_liaisons: [{ user_id: "u", a_recaler_depuis: marque, a_recaler_seance: true, a_recaler_nuit: null, recalage_pris_le: null }], hammerhead_liaisons: [{ user_id: "u", a_recaler_depuis: marque, recalage_pris_le: null }] };
    let ensemble = 0, max = 0, plans = 0;
    const lent = (async () => { plans++; max = Math.max(max, ++ensemble); await new Promise((ok) => setTimeout(ok, 30)); ensemble--; return { replanned: true, skipped: null }; }) as never;
    const a = base(t); await Promise.all([recalerApresGarmin(a, "u", { seance: lent }), recalerApresHammerhead(a, "u", { replan: lent })]);
    assert.deepEqual([max, plans, t.plans_en_cours.length], [1, 1, 0], "deux plans ensemble, ou place non rendue");
    const reste = [t.garmin_liaisons[0], t.hammerhead_liaisons[0]]; assert.equal(reste.filter((x) => x.a_recaler_depuis).length, 1, "la sortie de l'autre marque serait oubliée"); assert.ok(reste.every((x) => x.recalage_pris_le == null));
    await recalerApresGarmin(a, "u", { seance: lent }); await recalerApresHammerhead(a, "u", { replan: lent }); assert.ok(reste.every((x) => x.a_recaler_depuis == null)); assert.equal(plans, 2);
  });
  await test("la place se rend même si le plan échoue, se reprend si sa fonction est morte, et une panne remet le plan", async () => {
    const t: Record<string, Ligne[]> = {}, a = base(t); await assert.rejects(planSeul(a, "u", async () => { throw new Error("x"); })); assert.equal(t.plans_en_cours.length, 0);
    t.plans_en_cours = [{ user_id: "u", pris_le: new Date().toISOString() }]; assert.deepEqual(await planSeul(a, "u", async () => 1), { pris: false }); assert.equal(t.plans_en_cours.length, 1, "la place d'un autre est rendue");
    assert.deepEqual(await planSeul(a, "v", async () => 1), { pris: true, r: 1 }, "un coureur en bloque un autre");
    t.plans_en_cours = [{ user_id: "u", pris_le: new Date(Date.now() - 300_000).toISOString() }]; assert.deepEqual(await planSeul(a, "u", async () => 2), { pris: true, r: 2 });
    let vu = 0;
    for (const [op, l] of [["insert", []], ["update", [{ user_id: "u", pris_le: "2026-01-01" }]]] as const) {
      const x: Record<string, Ligne[]> = { plans_en_cours: [...l], error_logs: [] };
      assert.deepEqual(await planSeul(base(x, `plans_en_cours.${op}`), "u", async () => { vu++; }), { pris: false }); assert.equal(x.error_logs.length, 1, `${op} : panne muette`);
    }
    assert.equal(vu, 0);
    const reprise: Record<string, Ligne[]> = {}; await planSeul(base(reprise), "u", async () => { reprise.plans_en_cours[0].pris_le = "2099-01-01"; }); assert.equal(reprise.plans_en_cours.length, 1, "la place reprise par un autre est effacée");
    const sql = readFileSync(join(import.meta.dirname, "../supabase/migrations/064_seances_jumelles.sql"), "utf8");
    for (const x of ["seances_jumelles", "plans_en_cours"]) { assert.ok(sql.includes(`alter table public.${x} enable row level security`)); assert.ok(sql.includes(`revoke all on table public.${x} from anon, authenticated`)); }
  });
  console.log(`\n${passed} réussis, ${fails.length} échoués`);
  if (fails.length) { for (const f of fails) console.log("  ✗ " + f); process.exit(1); }
}
void main();
