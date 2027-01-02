/**
 * LES ÉCRANS DE L'ÉDITEUR NE LISENT QUE LES COUREURS DONT L'ACCORD SANTÉ EST EN VIGUEUR (01/01/2027).
 *
 * Les deux routes et la page « Espace coach » sont EXÉCUTÉES, avec une base et un intervals.icu factices : chaque
 * lecture est comptée, avec les comptes qu'elle vise.
 *
 *   npx tsx tests/admin-ecrans-accord.test.ts
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { champsConsentement } from "../src/lib/auth/consentement";
import { _figerJourCoupure } from "../src/lib/intervals/auth";

_figerJourCoupure("2026-12-30"); // clé de démonstration « cle » : refusée depuis le 31/12/2026
(globalThis as { React?: unknown }).React = React;
for (const k of ["NEXT_PUBLIC_SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY", "NEXT_PUBLIC_SUPABASE_ANON_KEY"]) delete process.env[k];
process.exitCode = 1; // remis à 0 par le résumé : un arrêt en route ne passe pas pour un succès

let passed = 0; const fails: string[] = [];
async function test(nom: string, fn: () => void | Promise<void>) {
  try { await fn(); passed++; console.log("  ✓ " + nom); }
  catch (e) { fails.push(nom); console.log("  ✗ " + nom + "\n      " + (e as Error).message); }
}
const code = (f: string) => readFileSync(f, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").split("\n").map((l) => l.replace(/(^|[^:])\/\/.*$/, "$1")).join("\n");

const JOUR = new Date(Date.now() - 864e5).toISOString().slice(0, 10);
const OUI = { data: { user: { app_metadata: champsConsentement("ecran") } }, error: null }, NON = { data: { user: { app_metadata: {} } }, error: null };
const ANCIEN = { data: { user: { app_metadata: { ...champsConsentement("ecran"), consentement_version: "2026-10-11" } } }, error: null };
const PANNE = { data: { user: null }, error: { message: "panne", status: 500 } };

let comptes: Record<string, unknown> = {}, lus: { table: string; ids: string[] | null }[] = [], journal: { message: string; url?: string }[] = [], appels = 0, panneTable = "";
/** Les données d'Ada (accord) et de Bob : la base factice les rend TOUTES si la lecture ne vise personne. */
const TOUS = ["ada", "bob"];
const donnees: Record<string, (id: string) => object> = {
  profiles: (id) => ({ id, full_name: id, email: `${id}@exemple.test`, league: "bronze", discipline_score: 0, weight_kg: 61, intervals_athlete_id: "i1", intervals_api_key: "cle" }),
  workouts: (id) => ({ user_id: id, title: `Sortie ${id}`, type: "Footing", sport: "Run", date: JOUR, distance_km: 10, tss: 50 }),
  sleep_data: (id) => ({ user_id: id, sleep_score: 40, date: JOUR }),
  race_objective: (id) => ({ user_id: id, data: { raceDate: new Date(Date.now() + 7 * 864e5).toLocaleDateString("sv-SE") }, created_at: JOUR }),
  client_message: (id) => ({ user_id: id }),
  hrv_data: (id) => ({ user_id: id, date: JOUR, rmssd: 62, sdnn: null }),
};
const base = { auth: { getUser: async () => ({ data: { user: { id: "editeur", email: "editeur@exemple.test" } } }), admin: { getUserById: async (id: string) => comptes[id] ?? NON } }, from: (nom: string) => {
  let table = nom; // une notification se compte sous son type
  let ids: string[] | null = null, unique = false;
  const rendre = () => {
    if (table === "error_logs") return { data: [], error: null };
    lus.push({ table, ids });
    if (table === panneTable) return { data: null, error: { message: "panne", code: "XX000" } };
    const l = donnees[table] ? (ids ?? TOUS).map(donnees[table]) : [];
    return { data: unique ? l[0] ?? null : l, error: null, count: 0 };
  };
  const p: unknown = new Proxy({}, { get: (_, m) => m === "then" ? (f: (r: unknown) => unknown) => Promise.resolve(rendre()).then(f) : (...a: unknown[]) => {
    if (m === "in" && a[0] === "user_id") ids = a[1] as string[];
    if (m === "eq" && (a[0] === "user_id" || a[0] === "id")) ids = [String(a[1])];
    if (m === "eq" && a[0] === "type") table = String(a[1]);
    if (m === "single" || m === "maybeSingle") unique = true;
    if (m === "insert" && table === "error_logs") journal.push(a[0] as never);
    return p;
  } });
  return p;
} };
const poser = (module: string, exports: object) => { const c = require.resolve(module); require.cache[c] = { id: c, filename: c, loaded: true, exports } as never; };
poser("../src/lib/supabase/server", { createClient: async () => base });
poser("../src/lib/supabase/admin", { createAdminClient: () => base });
poser("../src/lib/admin/acces", { estAdmin: () => true, appareilRefuse: async () => false, gardeAdmin: async () => ({ id: "editeur", email: "editeur@exemple.test" }) });

const SANTE = ["workouts", "race_objective", "sleep_data", "hrv_data", "performance_baselines"];
const raz = (c: Record<string, unknown>, t = "") => { comptes = c; lus = []; journal = []; appels = 0; panneTable = t; };

void (async () => {
  const { LECTURE_SANS_ACCORD, LECTURE_ILLISIBLE, lireParComptes } = require("../src/lib/admin/lectureSante") as typeof import("../src/lib/admin/lectureSante");
  const { CoachPanel } = require("../src/components/admin/CoachPanel") as typeof import("../src/components/admin/CoachPanel");
  const vrai = globalThis.fetch, erreur = console.error;
  const appeler = async (route: string, c: unknown) => {
    raz({ ada: c });
    globalThis.fetch = (async () => { appels++; return new Response("[]", { status: 200 }); }) as never; console.error = () => {};
    try {
      const { POST } = require(`../src/app/api/admin/${route}/route`) as { POST: (r: Request) => Promise<Response> };
      const r = await POST(new Request(`http://localhost/api/admin/${route}`, { method: "POST", body: JSON.stringify({ user_id: "ada", date: JOUR }) }));
      return { statut: r.status, j: await r.json() as Record<string, unknown> };
    } finally { globalThis.fetch = vrai; console.error = erreur; }
  };

  console.log("\nLES DEUX ROUTES");
  await test("avec accord, la fiche et la séance se lisent comme avant", async () => {
    const f = await appeler("client-detail", OUI);
    assert.equal(f.statut, 200); assert.equal((f.j.workouts as unknown[]).length, 1); assert.equal((f.j.sleep as unknown[]).length, 1);
    const s = await appeler("activity-detail", OUI);
    assert.ok(s.statut === 404 && appels > 0, `aucune activité dans l'intervals.icu factice, mais il est interrogé (${s.statut})`);
  });
  for (const route of ["client-detail", "activity-detail"]) {
    await test(`${route} : sans accord en vigueur, rien n'est lu, ni en base ni chez intervals.icu`, async () => {
      for (const c of [NON, ANCIEN]) {
        const r = await appeler(route, c);
        assert.deepEqual([r.statut, r.j, lus, appels, journal.length], [409, { sansAccord: true, error: LECTURE_SANS_ACCORD }, [], 0, 0]);
      }
    });
    await test(`${route} : accord illisible, rien n'est lu et la panne est journalisée`, async () => {
      const r = await appeler(route, PANNE);
      assert.deepEqual([r.statut, r.j.error, lus, appels, journal.length], [503, LECTURE_ILLISIBLE, [], 0, 1]);
      assert.equal(journal[0].url, `/api/admin/${route}`);
    });
  }

  console.log("\nL'ESPACE COACH");
  type Props = { clients: import("../src/components/admin/CoachPanel").CoachClient[]; panne: boolean };
  const page = async (c: Record<string, unknown>, t = "") => {
    raz(c, t); console.error = () => {};
    try { const { default: P } = require("../src/app/admin/coach/page") as { default: () => Promise<React.ReactElement<Props>> }; const e = await P(); return { p: e.props, h: renderToStaticMarkup(React.createElement(CoachPanel, e.props)) }; }
    finally { console.error = erreur; }
  };
  await test("seuls les comptes avec accord sont lus ; les autres restent dans la liste, avec leurs seuls messages", async () => {
    const { p, h } = await page({ ada: OUI, bob: NON });
    for (const t of SANTE.slice(0, 4)) assert.deepEqual(lus.filter((l) => l.table === t).map((l) => l.ids), [["ada"]], t);
    const [ada, bob] = ["ada", "bob"].map((id) => p.clients.find((c) => c.id === id)!);
    assert.deepEqual([ada.accord, ada.weekKm, ada.sleepScore, ada.hrv], ["oui", 10, 40, 62]); for (const l of ["Sommeil bas", "Course J-7", "Message"]) assert.ok(ada.flags.some((f) => f.label === l), l);
    assert.deepEqual([bob.accord, bob.weekKm, bob.lastRun, bob.sleepScore, bob.hrv, bob.load14, bob.state, bob.score, bob.flags.map((f) => f.label)], ["non", null, null, null, null, null, null, null, ["Message"]]);
    assert.ok(h.includes("accord santé en vigueur") && !h.includes("Sortie bob") && h.includes("Sortie ada")); assert.equal(p.panne, false); assert.ok(!h.includes('role="alert"'));
  });
  await test("personne n'a donné son accord : aucune lecture de santé", async () => {
    const { p } = await page({});
    assert.equal(lus.filter((l) => SANTE.includes(l.table)).length, 0); assert.equal(p.clients.length, 2); assert.equal(p.panne, false);
  });
  await test("accords illisibles : aucune lecture de santé, l'écran dit qu'il est incomplet, la panne est journalisée", async () => {
    const { p, h } = await page({ ada: OUI, bob: PANNE });
    assert.equal(lus.filter((l) => SANTE.includes(l.table)).length, 0); assert.deepEqual(p.clients.map((c) => c.accord), ["inconnu", "inconnu"]);
    assert.ok(h.includes('role="alert"') && h.includes("accord santé illisible")); assert.equal(journal.length, 1);
  });
  await test("une table illisible ne passe pas pour « rien à signaler »", async () => {
    for (const t of ["workouts", "sleep_data", "hrv_data", "race_objective", "client_message"]) {
      const { p, h } = await page({ ada: OUI, bob: OUI }, t);
      assert.equal(p.panne, true, t); assert.ok(h.includes('role="alert"')); assert.equal(journal.length, 1);
    }
  });
  await test("par tranches de 100 comptes : tous sont lus, une fois, et une panne remonte", async () => {
    const ids = Array.from({ length: 250 }, (_, i) => `c${i}`), t: number[] = [];
    const r = await lireParComptes<string>(ids, async (x) => { t.push(x.length); return { data: x, error: null }; });
    assert.deepEqual([t, r.data, r.error], [[100, 100, 50], ids, null]);
    assert.equal((await lireParComptes(ids, async (x) => ({ data: null, error: x[0] === "c100" ? { message: "panne" } : null }))).error?.message, "panne");
  });

  console.log("\nLES ÉCRANS");
  await test("un refus s'affiche, et n'est jamais pris pour une fiche", () => {
    const c = code("src/components/admin/CoachPanel.tsx"), d = code("src/components/admin/AdminDashboard.tsx");
    assert.match(c, /if \(!r\.ok \|\| j\.error\) setRefus\([^;]+; else setDetail\(j\);/); assert.match(c, /\) : refus \? \(\s*<p [^>]*>\{refus\}<\/p>/); assert.doesNotMatch(c, /setDetail\(await/);
    assert.match(c, /const n = \+\+demande\.current;/); assert.match(d, /return \(\) => \{ actuel = false; \};/); assert.match(c, /if \(n !== demande\.current\) return;\s*if \(!r\.ok/); assert.match(d, /if \(!actuel\) return; if \(j\.error\) setDetailRefus\(j\.error\); else setDetail\(j\);/); assert.match(d, /\) : detailRefus \? \(\s*<p [^>]*>\{detailRefus\}<\/p>/);
  });

  console.log(`\n${passed} test(s) passé(s), ${fails.length} échec(s)`);
  if (fails.length) { for (const f of fails) console.log("  ✗ " + f); process.exit(1); }
  process.exitCode = 0;
})();
