/**
 * AVIS D'UN MÉDECIN ATTENDU : LE DÉFI DÉJÀ ENVOYÉ QUITTE LA MONTRE (24/12/2026).
 *
 * Défaut : un coureur envoyait un défi depuis « Enregistrer », puis signalait une situation de santé. Le coach retirait ses
 * séances, l'appli refusait tout nouvel envoi, mais le défi du jour gardait son allure au poignet. On fait TOURNER le coach
 * en entier, avec une base en mémoire et un faux intervals.icu.
 * Même défaut à la sensation (aucune cible sur la montre) ; et déclarer ce cas dans le Profil ne relançait pas le coach :
 * le défi ET ses séances restaient au poignet jusqu'au passage suivant.
 *
 *   npx tsx tests/defi-montre-avis.test.ts
 */
process.env.TZ = "UTC";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { autoCoachForUser } from "../src/lib/ai/autoCoach";
import { idDefi, idSeanceCoach } from "../src/lib/watch/intervals";
import { decaleJour } from "../src/lib/streak/compute";
import { aujourdhui, FUSEAU_DEFAUT } from "../src/lib/time/fuseau";

let passed = 0; const fails: string[] = [];
async function test(nom: string, f: () => void | Promise<void>) {
  try { await f(); passed++; console.log("  ✓ " + nom); } catch (e) { fails.push(nom); console.log("  ✗ " + nom + "\n    " + (e as Error).message); }
}
const codeNu = (p: string) => readFileSync(p, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");

type Ligne = Record<string, unknown>;
const U = "u-1";
/** Base en mémoire qui ÉCRIT aussi : le coach de bout en bout, sans montre ni réseau. */
function base(t: Record<string, Ligne[]>, panne?: string) {
  let n = 1;
  return { auth: { getUser: async () => ({ data: { user: { id: U } } }), admin: { getUserById: async () => ({ data: { user: { user_metadata: {} } }, error: null }) } }, from(nom: string) {
    t[nom] ??= []; const f: ((x: Ligne) => boolean)[] = [], tri: [string, boolean][] = []; let enPanne = false; let lim = Infinity, op = "select", charge: unknown = null; const q: Record<string, unknown> = {};
    const lire = (x: Ligne, c: string) => (c.startsWith("data->>") ? (x.data as Ligne | undefined)?.[c.slice(7)] : x[c]);
    for (const m of ["select", "not", "ilike", "or"]) q[m] = () => q;
    q.is = (c: string, v: unknown) => { f.push((x) => (lire(x, c) ?? null) === v); return q; };
    q.eq = (c: string, v: unknown) => { if (c === "type" && v === panne) enPanne = true; f.push((x) => lire(x, c) === v || (nom !== "notifications" && lire(x, c) === undefined)); return q; };
    q.neq = (c: string, v: unknown) => { f.push((x) => lire(x, c) !== v); return q; }; q.in = (c: string, v: unknown[]) => { f.push((x) => v.includes(lire(x, c))); return q; };
    const borne = (ok: (a: string, b: string) => boolean) => (c: string, v: unknown) => { f.push((x) => lire(x, c) != null && ok(String(lire(x, c)), String(v))); return q; };
    q.gte = borne((a, b) => a >= b); q.lte = borne((a, b) => a <= b); q.gt = borne((a, b) => a > b); q.lt = borne((a, b) => a < b);
    q.order = (c: string, o?: { ascending?: boolean }) => { tri.push([c, o?.ascending !== false]); return q; }; q.limit = (k: number) => { lim = k; return q; };
    q.insert = q.upsert = (x: unknown) => { op = "insert"; charge = x; return q; }; q.update = (x: unknown) => { op = "update"; charge = x; return q; }; q.delete = () => { op = "delete"; return q; };
    const fait = () => {
      if (op === "insert") { const l = [charge].flat().map((x) => ({ id: `n${n++}`, created_at: new Date().toISOString(), ...(x as Ligne) })); t[nom].push(...l); return l; }
      let l = t[nom].filter((x) => f.every((g) => g(x)));
      if (op === "delete") { t[nom] = t[nom].filter((x) => !l.includes(x)); return l; }
      if (op === "update") { l.forEach((x) => Object.assign(x, charge)); return l; }
      for (const [c, a] of [...tri].reverse()) l = [...l].sort((x, y) => String(lire(x, c) ?? "").localeCompare(String(lire(y, c) ?? "")) * (a ? 1 : -1));
      return l.slice(0, lim);
    };
    const PANNE = { data: null, error: { code: "57014", message: "panne" } };
    q.single = q.maybeSingle = async () => (enPanne ? PANNE : { data: fait()[0] ?? null, error: null });
    q.then = (ok: (v: unknown) => unknown, ko: (e: unknown) => unknown) => Promise.resolve(enPanne ? PANNE : { data: fait(), error: null }).then(ok, ko);
    return q;
  } } as never;
}
const JOUR = aujourdhui(FUSEAU_DEFAUT), J = (n: number) => decaleJour(JOUR, n);
const base0 = (conditions: string[], gratuit: boolean): Record<string, Ligne[]> => ({
  profiles: [{ id: U, intervals_athlete_id: "i1", intervals_api_key: "oauth:jeton", preferred_language: "fr", full_name: "Camille", age: 32, gender: "male", weight_kg: 68, height_cm: 178, max_hr: 188, resting_hr: 50, days_per_week: 5,
    available_days: [0, 1, 2, 3, 4, 5, 6], health_conditions: conditions, injury_zones: [], health_declared: true, running_years: 8, created_at: `${gratuit ? "2020-01-01" : J(-3)}T08:00:00Z` }],
  performance_baselines: [{ user_id: U, vma_kmh: 15, tested_at: J(-20) }], notifications: [], sleep_data: [], hrv_data: [],
  workouts: Array.from({ length: 12 }, (_, i) => ({ id: `s${i}`, user_id: U, date: J(-2 - i * 2), type: "easy", sport: "run", distance_km: 8, duration_seconds: 2700, avg_hr: 135, max_hr: 150, tss: 45 })) });
const apt = (d: Ligne): Ligne => ({ id: "apt", user_id: U, type: "aptitude", created_at: `${J(0)}T06:00:00Z`, data: { date: JOUR, ...d } });

/** Faux intervals.icu : il garde un calendrier, et le DELETE en retire vraiment l'événement. */
type Ev = { id: number; external_id?: string; jour: string };
let calendrier: Ev[] = [], refus: number | null = null, lectures: string[] = [];
const depart = (): Ev[] => [
  { id: 1, external_id: idDefi(U, JOUR), jour: JOUR }, { id: 2, external_id: idDefi(U, J(3)), jour: J(3) }, { id: 3, external_id: idDefi(U, J(-1)), jour: J(-1) },
  { id: 4, external_id: idDefi("autre", JOUR), jour: JOUR }, { id: 5, jour: JOUR }, { id: 6, external_id: idDefi(U, J(13)), jour: J(13) },
  { id: 7, external_id: idSeanceCoach(U, J(1)), jour: J(1) }, { id: 8, external_id: idSeanceCoach(U, JOUR, "soir"), jour: JOUR }, { id: 9, external_id: idSeanceCoach("autre", JOUR), jour: JOUR },
  { id: 10, external_id: idSeanceCoach(U, J(6)), jour: J(6) },
];
globalThis.fetch = (async (u: unknown, init?: { method?: string }) => {
  const url = String(u), m = init?.method ?? "GET";
  assert.ok(url.startsWith("https://intervals.icu/"), `appel inattendu : ${new URL(url).host}`);
  const ev = /\/events\/(\d+)$/.exec(url), per = /oldest=([\d-]+)&newest=([\d-]+)/.exec(url);
  if (m === "DELETE" && ev) { if (refus) return new Response(null, { status: refus }); calendrier = calendrier.filter((e) => e.id !== Number(ev[1])); return new Response(null, { status: 200 }); }
  if (m === "GET" && per) { lectures.push(`${per[1]}→${per[2]}`); return Response.json(calendrier.filter((e) => e.jour >= per[1] && e.jour <= per[2])); }
  if (m === "GET" && url.includes("sport-settings")) return Response.json([]);
  return Response.json({ id: 99 });
}) as typeof fetch;
const reste = () => calendrier.map((e) => e.id).filter((id) => id <= 6);
const passe = (t: Record<string, Ligne[]>, montre = true) => autoCoachForUser(base(t), { userId: U, notify: false, ...(montre ? { athleteId: "i1", apiKey: "oauth:jeton" } : {}) } as never);
const lancer = async (conditions: string[], a: Ligne | null, gratuit = false, montre = true, status: number | null = null) => {
  const t = base0(conditions, gratuit); if (a) t.notifications.push(a);
  calendrier = depart(); refus = status; lectures = [];
  const r = await passe(t, montre); assert.ok(r.processed, `le coach n'a pas tourné : ${r.reason}`);
  return t;
};
const ATTENTE: [string, string[], Ligne][] = [["situation cochée au questionnaire", [], apt({ oui: ["poitrine"], avisMedecin: null })], ["antécédent cardiaque au profil", ["cardiaque"], apt({ oui: [], avisMedecin: null })]];
const SENSATION: [string, string[], Ligne] = ["guidée à la sensation", ["grossesse"], apt({ oui: [], avisMedecin: null })];

/** La route que le Profil appelle après son enregistrement, exécutée sur la même base. */
const poser = (module: string, exports: object) => { const c = require.resolve(module); require.cache[c] = { id: c, filename: c, loaded: true, exports } as never; };
const enregistrerProfil = async (t: Record<string, Ligne[]>, avant: unknown) => {
  poser("../src/lib/supabase/server", { createClient: async () => base(t) }); poser("../src/lib/supabase/admin", { createAdminClient: () => base(t) });
  const c = require.resolve("../src/app/api/health/aptitude/route"); delete require.cache[c];
  const { POST } = require(c) as typeof import("../src/app/api/health/aptitude/route");
  const r = await POST(new Request("https://exemple.test/api/health/aptitude", { method: "POST", body: JSON.stringify({ pathologie: true, avant }) }));
  return { statut: r.status, ...(await r.json() as { replanifie?: boolean; change?: boolean; attente?: boolean }) };
};

void (async () => {
  console.log("\nLE DÉFI DÉJÀ SUR LA MONTRE");
  for (const [nom, cond, a] of [...ATTENTE, SENSATION]) for (const gratuit of [false, true]) {
    await test(`${nom}${gratuit ? " (formule gratuite)" : ""} : ses défis d'aujourd'hui et à venir partent, rien d'autre`, async () => {
      await lancer(cond, a, gratuit);
      assert.deepEqual(reste(), [3, 4, 5], "attendu : le défi d'hier, celui d'un autre compte et la séance posée à la main");
    });
  }
  await test("coureur ordinaire, ou avis du médecin reçu : son défi reste", async () => {
    for (const a of [null, apt({ oui: [], avisMedecin: null }), apt({ oui: ["poitrine"], avisMedecin: JOUR })]) {
      await lancer([], a); assert.deepEqual(reste(), [1, 2, 3, 4, 5, 6], JSON.stringify(a?.data ?? null));
    }
  });
  await test("antécédent sans rapport avec la montre : son défi reste", async () => {
    await lancer(["asthme"], apt({ oui: [], avisMedecin: null })); assert.deepEqual(reste(), [1, 2, 3, 4, 5, 6]);
  });
  await test("Profil : passer à la sensation relance le coach aussitôt, le défi et ses séances quittent la montre", async () => {
    const t = base0(["grossesse"], false); t.notifications.push(apt({ oui: [], avisMedecin: null })); calendrier = depart(); refus = null;
    const r = await enregistrerProfil(t, []);
    assert.equal(r.statut, 200); assert.equal(r.change, true); assert.equal(r.replanifie, true); assert.equal(r.attente, false, "aucun avis n'est attendu : l'écran dirait « pas de course »");
    assert.deepEqual(reste(), [3, 4, 5]); assert.ok(!calendrier.some((e) => e.id === 7), "la séance du coach garde son allure au poignet");
  });
  await test("une activité déjà enregistrée aujourd'hui : les séances du coach partent quand même, aujourd'hui et à J+6 ; le calendrier du jour ne bouge pas", async () => {
    for (const [nom, cond, a] of [...ATTENTE, SENSATION]) {
      const t = base0(cond, false), posee = { id: "jour", user_id: U, type: "coach_session", title: "Footing", body: "", created_at: `${JOUR}T05:00:00Z`, data: { from: "coach-auto", date: JOUR, sessionType: "Endurance" } };
      t.workouts.push({ id: "velo", user_id: U, date: JOUR, type: "easy", sport: "bike", distance_km: 20, duration_seconds: 3600, tss: 40 }); t.notifications.push(a, posee);
      calendrier = depart(); refus = null; assert.ok((await passe(t)).processed);
      assert.deepEqual(calendrier.filter((e) => e.id >= 7 && e.id <= 10).map((e) => e.id), [9], `${nom} : une séance du coach garde son allure au poignet`);
      assert.ok(t.notifications.includes(posee), `${nom} : la journée entamée est réécrite`);
    }
  });
  await test("coureur ordinaire, activité déjà enregistrée : sa séance du soir reste sur la montre", async () => {
    const t = base0([], false); t.workouts.push({ id: "velo", user_id: U, date: JOUR, type: "easy", sport: "bike", distance_km: 20, duration_seconds: 3600, tss: 40 });
    calendrier = depart(); refus = null; await passe(t); assert.deepEqual(calendrier.filter((e) => e.id === 8 || e.id === 10).map((e) => e.id), [8, 10]);
  });
  await test("Profil : le retirer relance aussi le plan ; enregistrer sans rien changer ne relance rien", async () => {
    const sans = base0([], false); calendrier = depart(); assert.equal((await enregistrerProfil(sans, ["grossesse"])).replanifie, true);
    for (const [cond, avant] of [[["grossesse"], ["grossesse"]], [["grossesse", "asthme"], ["grossesse"]], [[], []], [["asthme"], []]]) {
      const t = base0(cond, false); calendrier = depart(); const r = await enregistrerProfil(t, avant);
      assert.equal(r.change, false, JSON.stringify([cond, avant])); assert.equal(t.notifications.length, 0, "le plan est rebâti pour rien");
    }
  });
  await test("sans montre reliée : aucun appel", async () => { await lancer(...ATTENTE[0].slice(1) as [string[], Ligne], false, false); assert.deepEqual(lectures, []); });
  await test("retrait refusé : journalisé sans motif de santé, puis repris au passage suivant", async () => {
    const t = await lancer([], ATTENTE[0][2], true, true, 403);
    assert.deepEqual(reste(), [1, 2, 3, 4, 5, 6]);
    const j = (t.error_logs ?? []).filter((l) => /Défi non retiré/.test(String(l.message)));
    assert.equal(j.length, 1, "le refus durable ne se voit nulle part"); assert.equal((t.error_logs ?? []).filter((l) => /Séances du coach non retirées/.test(String(l.message))).length, 1, "séances restées au poignet : rien au journal"); assert.doesNotMatch(JSON.stringify(t.error_logs), /médecin|avis|santé|aptitude|poitrine/i);
    refus = null; await passe(t); assert.deepEqual(reste(), [3, 4, 5]);
  });
  await test("panne passagère : pas de ligne au journal, la passe suivante réessaie", async () => {
    const t = await lancer([], ATTENTE[0][2], true, true, 503);
    assert.deepEqual((t.error_logs ?? []).filter((l) => /non retiré(es)? de la montre/.test(String(l.message))), []);
    assert.deepEqual(reste(), [1, 2, 3, 4, 5, 6]); refus = null; await passe(t); assert.deepEqual(reste(), [3, 4, 5]);
  });
  await test("le défi se crée avec le même identifiant que celui qu'on retire, jamais celui du coach", () => {
    assert.match(codeNu("src/app/api/watch/push/route.ts"), /external_id: idDefi\(user\.id, date\)/);
    assert.equal(idDefi("u", "2026-12-24"), "rte-objective-u-2026-12-24"); assert.ok(!idSeanceCoach("u", "2026-12-24").startsWith(idDefi("u", "")));
  });

  console.log(`\n${passed} test(s) passé(s), ${fails.length} échec(s)`);
  if (fails.length) { for (const f of fails) console.log("  ✗ " + f); process.exit(1); }
})();
