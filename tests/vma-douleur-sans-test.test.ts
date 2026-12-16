/**
 * PAS DE TEST VMA À FOND PENDANT UNE DOULEUR ACTIVE — le COMPORTEMENT (relecture du 16/12/2026, 3e passe).
 *
 * La règle se pose une fois : dans la règle commune des écrans (`testVmaAEviterDe`, avec la lecture
 * `lireDouleurActive`, mêmes règles que le coach) et dans le verrou du coach qui prescrit le test
 * (`testVmaAttendLaDouleur`). Ici, on les fait TOURNER sur un faux client en mémoire, sans base.
 *
 * Jour figé (16/12/2026), passé aux fonctions fenêtrées ; le contexte du coach est bâti à cette date.
 *
 *   npx tsx tests/vma-douleur-sans-test.test.ts
 */
process.env.TZ = "UTC";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { lireDouleurActive } from "../src/lib/health/douleurActive";
import { testVmaAEviter, testVmaAEviterDe, testVmaAttendLaDouleur } from "../src/lib/health/testVmaAEviter";
import { buildAthleteContext } from "../src/lib/ai/coachContext";

let passed = 0; const fails: string[] = [];
async function test(nom: string, fn: () => Promise<void> | void) {
  try { await fn(); passed++; console.log("  ✓ " + nom); }
  catch (e) { fails.push(`${nom} — ${(e as Error).message}`); console.log("  ✗ " + nom + "\n      " + (e as Error).message); }
}
const code = (f: string) => readFileSync(f, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");

type Ligne = Record<string, unknown>;
/** Faux client en lecture seule ; `panneType` : les lectures de `notifications` de ce type rendent `{ error }`. */
function fauxClient(tables: Record<string, Ligne[]>, panneType?: string) {
  const requete = (toutes: Ligne[]) => {
    let lignes = [...toutes]; let tri: [string, boolean] | null = null; let lim: number | null = null; let enPanne = false;
    const q: Record<string, unknown> = {};
    const cmp = (op: (a: string, b: string) => boolean) => (c: string, v: unknown) => {
      lignes = lignes.filter((l) => !(c in l) || (l[c] != null && op(String(l[c]), String(v)))); return q;
    };
    for (const m of ["select", "not", "ilike", "or", "neq", "is"]) q[m] = () => q;
    for (const m of ["insert", "update", "upsert", "delete", "rpc"]) q[m] = () => { throw new Error(`écriture interdite : ${m}`); };
    q.eq = (c: string, v: unknown) => { if (c === "type" && v === panneType) enPanne = true; lignes = lignes.filter((l) => !(c in l) || l[c] === v); return q; };
    q.gte = cmp((a, b) => a >= b); q.lte = cmp((a, b) => a <= b); q.gt = cmp((a, b) => a > b); q.lt = cmp((a, b) => a < b);
    q.in = (c: string, vs: unknown[]) => { lignes = lignes.filter((l) => !(c in l) || vs.includes(l[c])); return q; };
    q.order = (c: string, o?: { ascending?: boolean }) => { tri = [c, o?.ascending !== false]; return q; };
    q.limit = (n: number) => { lim = n; return q; };
    const fin = () => {
      let r = lignes;
      if (tri) { const [c, asc] = tri; r = [...r].sort((a, b) => (String(a[c] ?? "") < String(b[c] ?? "") ? -1 : String(a[c] ?? "") > String(b[c] ?? "") ? 1 : 0) * (asc ? 1 : -1)); }
      return lim != null ? r.slice(0, lim) : r;
    };
    const panne = { data: null, error: { code: "XX000", message: "panne simulée" } };
    q.single = () => { if (enPanne) return Promise.resolve(panne); const r = fin(); return Promise.resolve({ data: r[0] ?? null, error: r[0] ? null : { code: "PGRST116" } }); };
    q.maybeSingle = () => Promise.resolve(enPanne ? panne : { data: fin()[0] ?? null, error: null });
    q.then = (ok: (v: unknown) => unknown, ko: (e: unknown) => unknown) => Promise.resolve(enPanne ? panne : { data: fin(), error: null }).then(ok, ko);
    return q;
  };
  return { from: (t: string) => requete(tables[t] ?? []) } as never;
}
async function aLaDate<T>(jour: string, fn: () => Promise<T>): Promise<T> {
  const Vrai = Date;
  const delta = new Vrai(`${jour}T10:00:00Z`).getTime() - Vrai.now();
  class Faux extends Vrai {
    constructor(...a: unknown[]) { if (a.length === 0) super(Vrai.now() + delta); else super(...(a as [number])); }
    static now() { return Vrai.now() + delta; }
  }
  (globalThis as { Date: DateConstructor }).Date = Faux as DateConstructor;
  try { return await fn(); } finally { (globalThis as { Date: DateConstructor }).Date = Vrai; }
}

const J = "2026-12-16";
const pj = (n: number) => { const d = new Date(`${J}T12:00:00Z`); d.setUTCDate(d.getUTCDate() - n); return d.toISOString().slice(0, 10); };
const douleurDeclaree = (n: number, etat?: string): Ligne => ({ user_id: "u", type: "pain_report", data: { zone: "Genou gauche", level: 4, date: pj(n), ...(etat ? { etat } : {}) } });
const ressenti = (n: number, pain: string[]): Ligne => ({ user_id: "u", type: "session_feedback", data: { date: pj(n), ts: `${pj(n)}T18:00:00Z`, rpe: 5, pain } });
const ok = { data: [], error: null }, okEtat = { data: null, error: null };

async function main() {
console.log("\nPAS DE TEST VMA À FOND PENDANT UNE DOULEUR ACTIVE — le comportement");

await test("lireDouleurActive : douleur déclarée active, cochée après une séance, aucune, passée", async () => {
  const lire = (notifications: Ligne[]) => lireDouleurActive(fauxClient({ notifications }), "u", J);
  assert.deepEqual(await lire([douleurDeclaree(3)]), { active: true, error: null }, "une douleur déclarée il y a 3 jours est active");
  assert.deepEqual(await lire([ressenti(2, ["Musculaire"])]), { active: true, error: null }, "une douleur cochée après une séance est active");
  assert.deepEqual(await lire([]), { active: false, error: null }, "aucune douleur : rien d'actif");
  assert.deepEqual(await lire([douleurDeclaree(3, "resolu")]), { active: false, error: null }, "une douleur déclarée passée ne compte plus");
  assert.deepEqual(await lire([douleurDeclaree(30)]), { active: false, error: null }, "une douleur de 30 jours est périmée (14 jours)");
  assert.deepEqual(await lire([ressenti(2, ["Aucune douleur"])]), { active: false, error: null }, "« Aucune douleur » n'est pas une douleur");
});

await test("lireDouleurActive en panne : `{ error }`, et JAMAIS d'invitation au test", async () => {
  // La règle commune ne se fie pas au seul `active` : une erreur, même sans douleur lue, écarte le test.
  assert.equal(testVmaAEviterDe(ok, okEtat, undefined, { active: false, error: { message: "panne" } }), true, "une lecture des douleurs en panne propose le test");
  for (const type of ["pain_report", "session_feedback"]) {
    const r = await lireDouleurActive(fauxClient({ notifications: [] }, type), "u", J);
    assert.ok(r.error, `${type} illisible : l'erreur n'est pas rendue`);
    assert.equal(r.active, true, `${type} illisible : compté « pas de douleur »`);
    assert.equal(testVmaAEviterDe(ok, okEtat, undefined, r), true, `${type} illisible : le test est proposé`);
    assert.equal(await testVmaAEviter(fauxClient({ notifications: [] }, type), "u"), true, `${type} illisible : la règle des écrans propose le test`);
  }
});

await test("la règle commune des écrans : douleur active → pas de test ; sans douleur → test permis", async () => {
  const sans = await lireDouleurActive(fauxClient({ notifications: [] }), "u", J);
  const avec = await lireDouleurActive(fauxClient({ notifications: [douleurDeclaree(3)] }), "u", J);
  assert.equal(testVmaAEviterDe(ok, okEtat, undefined, sans), false, "précondition : sans douleur, le test est permis");
  assert.equal(testVmaAEviterDe(ok, okEtat, undefined, avec), true, "douleur active : le bandeau, le Ghost Runner, la fiche ou le Profil invitent au test");
  // L'état écrit par le coach suffit aussi (écrans qui ne relisent que lui).
  assert.equal(testVmaAEviterDe(ok, { data: { data: { douleurActive: true } }, error: null }), true, "l'état du coach « douleur active » est ignoré");
  // La lecture complète (lecturesSante) des écrans voit la douleur.
  assert.equal(await testVmaAEviter(fauxClient({ notifications: [douleurDeclaree(3)] }), "u"), true, "la règle lue des écrans ne voit pas la douleur");
});

/** Footings et un 10 km APRÈS la douleur déclarée : VMA estimée depuis les séances, aucun test. */
const FOOTINGS: Ligne[] = [];
for (let n = 118; n >= 1; n--) if (n % 7 === 1 || n % 7 === 3 || n % 7 === 5)
  FOOTINGS.push({ user_id: "u", date: pj(n), type: "easy", sport: "run", distance_km: 10, duration_seconds: 3300, avg_hr: 140, max_hr: 152, elevation_gain_m: 50, elevation_loss_m: 50, tss: 50 });
const COURSE: Ligne = { user_id: "u", date: pj(4), type: "race", sport: "run", distance_km: 10, duration_seconds: 2520, avg_hr: 174, max_hr: 188, elevation_gain_m: 40, elevation_loss_m: 40, tss: 90 };
const PROFIL = { id: "u", preferred_language: "fr", full_name: "Test", age: 34, gender: "male", weight_kg: 66,
  days_per_week: 5, available_days: [0, 1, 2, 4, 6], health_conditions: [], injury_zones: [], health_declared: true };
const contexte = (notifications: Ligne[]) => aLaDate(J, () =>
  buildAthleteContext(fauxClient({ profiles: [PROFIL], performance_baselines: [], workouts: [...FOOTINGS, COURSE], notifications }), "u", {}));

await test("le coach, douleur active et aucun test : le verrou ne prescrit pas le test, le contexte ne le recommande pas", async () => {
  const sans = await contexte([]);
  assert.match(sans.text, /ESTIMÉE depuis ses séances/, "précondition : VMA estimée, aucun test");
  assert.match(sans.text, /recommande-lui un test VMA/, "contre-épreuve : sans douleur, le test est recommandé");
  assert.equal(testVmaAttendLaDouleur(sans), false, "contre-épreuve : sans douleur, le verrou n'attend rien");
  const ctx = await contexte([douleurDeclaree(10)]);
  assert.ok((ctx.douleursActives?.length ?? 0) > 0, "précondition : la douleur est dans le contexte");
  assert.match(ctx.text, /ESTIMÉE depuis ses séances/, "précondition : VMA estimée, aucun test");
  assert.equal(testVmaAttendLaDouleur(ctx), true, "le verrou du coach prescrirait le test sur une douleur");
  assert.doesNotMatch(ctx.text, /recommande-lui un test VMA/, "le contexte recommande le test sur une douleur");
  assert.match(ctx.text, /DOULEUR ACTIVE : ne propose AUCUN test à fond/, "la consigne au coach ne dit pas pourquoi");
  const douleur = await lireDouleurActive(fauxClient({ notifications: [douleurDeclaree(10)] }), "u", J);
  assert.equal(testVmaAEviterDe(ok, okEtat, undefined, douleur), true, "la règle des écrans propose le test");
  // Le verrou s'appuie sur ce même signal, et l'écrit dans l'état relu par les écrans.
  const ac = code("src/lib/ai/autoCoach.ts");
  assert.match(ac, /if \(testVmaDu && !testVmaAttendLaReprise\(ctx\.weekPlan\) && !testVmaAttendLaDouleur\(ctx\)\) \{\s*return prescrireTestVma\(/, "le verrou ne lit plus la douleur");
  assert.match(ac, /douleurActive: testVmaAttendLaDouleur\(ctx\),/, "l'état du coach n'écrit plus la douleur");
});

console.log(`\n${passed} test(s) passé(s), ${fails.length} échec(s)`);
if (fails.length) { for (const f of fails) console.log("  ✗ " + f); process.exit(1); }
}
main().catch((e) => { console.error(e); process.exit(1); });
