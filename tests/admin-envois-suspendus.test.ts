/**
 * L'ÉDITEUR NE PUBLIE NI N'ENVOIE RIEN À UN COUREUR DONT L'AVIS MÉDICAL EST ATTENDU (24/12/2026).
 *
 * Constaté en relecture de la PR 299 : `publish-plan`, `assign-session` et `repush-watch` ne lisaient que « à la
 * sensation » : publier effaçait le plan sans course du coach, et des allures partaient encore sur la montre.
 * `analyze-session` refusait déjà, sauf quand la lecture du profil échouait. Les quatre routes sont EXÉCUTÉES ici, avec une base et un intervals.icu factices : écritures et envois comptés.
 *
 *   npx tsx tests/admin-envois-suspendus.test.ts
 */
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { _figerJourCoupure } from "../src/lib/intervals/auth";
import { champsConsentement } from "../src/lib/auth/consentement";

// Clé de démonstration « k » : refusée depuis le 31/12/2026, elle se juge donc la veille (le test rougissait seul ce jour-là).
_figerJourCoupure("2026-12-30");

// Aucun accès à la base : rien de ce fichier ne doit s'écrire en vrai.
for (const k of ["NEXT_PUBLIC_SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY", "NEXT_PUBLIC_SUPABASE_ANON_KEY"]) delete process.env[k];
process.exitCode = 1; // remis à 0 par le résumé : un arrêt en route ne passe pas pour un succès

let passed = 0; const fails: string[] = [];
async function test(nom: string, fn: () => void | Promise<void>) {
  try { await fn(); passed++; console.log("  ✓ " + nom); }
  catch (e) { fails.push(nom); console.log("  ✗ " + nom + "\n      " + (e as Error).message); }
}
const code = (f: string) => readFileSync(f, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").split("\n").map((l) => l.replace(/(^|[^:])\/\/.*$/, "$1")).join("\n");

type Reponse = { data: unknown; error: { message: string; code: string } | null; count?: number };
const ok = (data: unknown): Reponse => ({ data, error: null });
const PANNE: Reponse = { data: null, error: { message: "panne", code: "XX000" } };
const DEMAIN = new Date(Date.now() + 864e5).toISOString().slice(0, 10);
const COUREUR = "coureur-test";

/** L'état du coureur, et ce que la route a écrit dans la base factice. */
let conditions: string[] = [], aptitude: Reponse = ok([]), profilSante: Reponse | null = null;
let ecrits: string[] = [], journal: { message: string; url?: string; user_id?: string }[] = [], envois: string[] = [], appels = 0;
/** Sans intervals.icu : ce que la route confie au compte Garmin relié en direct. */
let sansIntervals = false, planIllisible = false, typeSeance = "Seuil", versGarmin: { test?: boolean }[][] = [];
/** L'accord santé du coureur, lu dans Auth (`accordDuCompte`) : en vigueur par défaut. */
const ACCORD = { data: { user: { app_metadata: champsConsentement("ecran") } }, error: null }, SANS_ACCORD = { data: { user: { app_metadata: {} } }, error: null };
let compte: unknown = ACCORD, lusSante = 0;
const base = { auth: { getUser: async () => ({ data: { user: { id: "editeur", email: "editeur@exemple.test" } } }), admin: { getUserById: async (id: string) => id === COUREUR ? compte : SANS_ACCORD } }, from: (table: string) => {
  let type = "", unique = false, colonnes = "", quiFiltre = "";
  const lire = (): Reponse => {
    if (colonnes === "health_conditions" || type === "aptitude") lusSante++;
    if (table === "profiles" && colonnes === "health_conditions") return quiFiltre === COUREUR ? profilSante ?? ok({ health_conditions: conditions }) : ok(null);
    if (table === "profiles") return ok({ id: COUREUR, intervals_athlete_id: sansIntervals ? null : "i1", intervals_api_key: sansIntervals ? null : "cle", health_conditions: conditions, preferred_language: "fr", max_hr: 190 });
    if (type === "aptitude") return quiFiltre === COUREUR ? aptitude : ok([]);
    if (type === "coach_session" && !unique) return planIllisible ? PANNE : ok([{ id: "s1", title: "Seuil", created_at: `${DEMAIN}T00:00:00Z`, data: { date: DEMAIN, sessionType: typeSeance, subtitle: "3×2 km à 3'45/km" } }]);
    if (table === "performance_baselines") return ok(unique ? { vma_kmh: 17.5, tested_at: DEMAIN } : [{ vma_kmh: 17.5, tested_at: DEMAIN }]);
    return { data: unique ? null : [], error: null, count: 0 };
  };
  const p: unknown = new Proxy({}, { get: (_, m) => {
    if (m === "then") return (f: (r: Reponse) => unknown) => Promise.resolve(lire()).then(f);
    return (...a: unknown[]) => {
      if (m === "select") colonnes = String(a[0]);
      if (m === "eq" && a[0] === "type") type = String(a[1]);
      if (m === "eq" && (a[0] === "user_id" || a[0] === "id")) quiFiltre = String(a[1]);
      if (m === "maybeSingle" || m === "single") unique = true;
      if (m === "insert" || m === "update" || m === "delete" || m === "upsert") {
        if (table === "error_logs") journal.push(a[0] as never); else ecrits.push(`${String(m)} ${table}`);
      }
      return p;
    };
  } });
  return p;
} };
const poser = (module: string, exports: object) => { const c = require.resolve(module); require.cache[c] = { id: c, filename: c, loaded: true, exports } as never; };
poser("../src/lib/supabase/server", { createClient: async () => base });
poser("../src/lib/supabase/admin", { createAdminClient: () => base });
poser("../src/lib/ai/accordIA", { ...require("../src/lib/ai/accordIA"), accordIADuCompte: async () => true });
poser("../src/lib/garmin/envoiDirect", { ...require("../src/lib/garmin/envoiDirect"), envoyerSeancesEditeur: async (_a: unknown, _u: string, _p: unknown, s: { test?: boolean }[]) => { versGarmin.push(s); return s.length; } });
process.env.GEMINI_API_KEY = "cle-de-test";
poser("../src/lib/admin/acces", { estAdmin: () => true, appareilRefuse: async () => false });

const SEANCE = { date: DEMAIN, type: "Seuil", title: "Seuil", detail: "3×2 km à 3'45/km" };
const ROUTES: [string, object][] = [
  ["publish-plan", { sessions: [SEANCE], ia: true }],
  ["publish-plan", { sessions: [SEANCE], ia: true, auto: true }],
  ["assign-session", { title: "Seuil", subtitle: "3×2 km à 3'45/km", tags: ["Seuil"], ia: true }],
  ["repush-watch", {}],
  ["analyze-session", { date: DEMAIN }],
];

void (async () => {
  const { ENVOI_SUSPENDU, ENVOI_ILLISIBLE, ENVOI_SANS_ACCORD } = require("../src/lib/admin/envoiSuspendu") as typeof import("../src/lib/admin/envoiSuspendu");
  const vrai = globalThis.fetch, erreur = console.error;
  const appeler = async (route: string, corps: object, c: string[], a: Reponse, ps: Reponse | null = null) => {
    conditions = c; aptitude = a; profilSante = ps; ecrits = []; journal = []; envois = []; appels = 0; lusSante = 0;
    globalThis.fetch = (async (u: unknown, i?: { method?: string }) => {
      appels++; if (/^(POST|PUT)$/.test(i?.method ?? "GET") && String(u).includes("/events")) envois.push(String(u));
      return new Response(String(u).includes("events?") ? "[]" : "{}", { status: 200 });
    }) as never;
    console.error = () => {};
    try {
      const { POST } = require(`../src/app/api/admin/${route}/route`) as { POST: (r: Request) => Promise<Response> };
      const r = await POST(new Request(`http://localhost/api/admin/${route}`, { method: "POST", body: JSON.stringify({ user_id: COUREUR, ...corps }) }));
      return { statut: r.status, j: await r.json() as Record<string, unknown> };
    } finally { globalThis.fetch = vrai; console.error = erreur; }
  };
  const OUI = ok([{ data: { date: DEMAIN, oui: ["poitrine"] } }]);

  console.log("\nLES ENVOIS DE L'ÉDITEUR");
  for (const [route, corps] of ROUTES) {
    const auto = "auto" in corps, nom = route + (auto ? " (automatique)" : "");
    if (route === "analyze-session") await test(`${nom} : un coureur ordinaire n'est pas refusé, sa séance est lue`, async () => {
      const r = await appeler(route, corps, [], ok([]));
      assert.ok(r.statut === 404 && appels > 0, `précondition : aucune activité ce jour-là dans l'intervals.icu factice (${r.statut})`);
    });
    else await test(`${nom} : un coureur ordinaire, ou dont le médecin a donné son accord, reçoit toujours sa séance`, async () => {
      for (const a of [ok([]), ok([{ data: { date: DEMAIN, oui: ["poitrine"], avisMedecin: DEMAIN } }])]) {
        const r = await appeler(route, corps, [], a);
        assert.deepEqual([r.statut, r.j.ok], [200, true]);
        if (route !== "repush-watch") assert.ok(ecrits.includes("insert notifications"), "la séance n'est plus publiée");
        assert.equal(envois.length > 0, !auto, "l'envoi à la montre a changé pour un coureur ordinaire");
      }
    });
    await test(`${nom} : avis attendu, rien n'est effacé, publié ni envoyé`, async () => {
      for (const [c, a] of [[["cardiaque"], ok([])], [[], OUI]] as [string[], Reponse][]) {
        const r = await appeler(route, corps, c, a);
        assert.deepEqual([r.statut, r.j.ok, r.j.error], [409, false, ENVOI_SUSPENDU]);
        assert.deepEqual([ecrits, appels, journal.length], [[], 0, 0]);
      }
    });
    await test(`${nom} : sans accord santé en vigueur, rien n'est lu, effacé, publié ni envoyé`, async () => {
      const ancien = { data: { user: { app_metadata: { ...champsConsentement("ecran"), consentement_version: "2026-10-11" } } }, error: null };
      const efface = { data: { user: null }, error: { message: "User not found", status: 404 } };
      for (const c of [SANS_ACCORD, ancien, efface]) {
        compte = c; const r = await appeler(route, corps, [], ok([])).finally(() => { compte = ACCORD; });
        assert.deepEqual([r.statut, r.j.ok, r.j.error], [409, false, ENVOI_SANS_ACCORD]);
        assert.deepEqual([ecrits, appels, lusSante, journal.length], [[], 0, 0, 0]);
      }
    });
    await test(`${nom} : accord illisible, rien ne part et la panne est journalisée`, async () => {
      compte = { data: { user: null }, error: { message: "panne", status: 500 } };
      const r = await appeler(route, corps, [], ok([])).finally(() => { compte = ACCORD; });
      assert.deepEqual([r.statut, r.j.ok, r.j.error], [503, false, ENVOI_ILLISIBLE]);
      assert.deepEqual([ecrits, appels, lusSante, journal.length], [[], 0, 0, 1]);
      assert.equal(journal[0].url, `/api/admin/${route}`);
    });
    await test(`${nom} : santé illisible, rien ne part non plus, et la panne est journalisée`, async () => {
      for (const [a, ps] of [[PANNE, null], [ok([]), PANNE]] as [Reponse, Reponse | null][]) {
        const r = await appeler(route, corps, [], a, ps);
        assert.deepEqual([r.statut, r.j.ok, r.j.error], [503, false, ENVOI_ILLISIBLE]);
        assert.deepEqual([ecrits, appels, journal.length], [[], 0, 1]);
        assert.equal(journal[0].url, `/api/admin/${route}`); assert.equal(journal[0].user_id, COUREUR);
      }
    });
  }

  await test("⚠️ renvoi du plan, calendrier illisible : 503, et rien n'est confié à Garmin, qui retirerait toute la semaine", async () => {
    for (const s of [true, false]) {
      sansIntervals = s; planIllisible = true; versGarmin = [];
      const r = await appeler("repush-watch", {}, [], ok([])); planIllisible = false;
      assert.deepEqual([r.statut, versGarmin.length, appels, journal.length], [503, 0, 0, 1], s ? "Garmin" : "intervals.icu");
    }
  });
  await test("renvoi du plan vers Garmin : le test VMA part comme un test, une séance ordinaire non", async () => {
    sansIntervals = true; versGarmin = [];
    for (const t of ["Test", "Seuil"]) { typeSeance = t; await appeler("repush-watch", {}, [], ok([])); }
    sansIntervals = false; typeSeance = "Seuil"; assert.deepEqual(versGarmin.map((x) => x.map((s) => s.test)), [[true], [false]]);
  });

  console.log("\nLES GARDE-FOUS");
  await test("le message de l'éditeur ne donne aucun motif de santé", () => {
    for (const m of [ENVOI_SUSPENDU, ENVOI_ILLISIBLE, ENVOI_SANS_ACCORD]) assert.doesNotMatch(m, /santé|médecin|médical|cardi|malad|patholog/i);
  });
  await test("toute route admin qui publie une séance ou écrit sur la montre passe par le contrôle", () => {
    const routes = readdirSync("src/app/api/admin").map((d) => `src/app/api/admin/${d}/route.ts`).filter((f) => { try { return /pushIntervalsWorkout\(|type: "coach_session"|type: "session_ai_analysis"/.test(code(f)); } catch { return false; } });
    assert.ok(routes.length >= 4, "précondition : les quatre routes sont trouvées");
    for (const f of routes) assert.match(code(f), /const refus = await refusEnvoiSuspendu\(admin, user_id, "[^"]+"\);\s*if \(refus\) return refus;/, f);
  });
  await test("l'écran : la publication automatique refusée se lit dans le bandeau", () => {
    const e = code("src/components/admin/SessionDetail.tsx");
    assert.match(e, /else setAutoPub\(\{ state: "refus", count: 0, raison: j\.error \}\);/);
    assert.match(e, /autoPub\?\.state === "refus" \? \(\s*<span className="font-semibold">\{autoPub\.raison \|\|/);
  });

  console.log(`\n${passed} test(s) passé(s), ${fails.length} échec(s)`);
  if (fails.length) { for (const f of fails) console.log("  ✗ " + f); process.exit(1); }
  process.exitCode = 0;
})();
