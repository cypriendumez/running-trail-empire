/**
 * LES ÉCHECS MUETS DE LA NUIT DU 17/12/2026.
 *
 *  · Après un geste du coureur (douleur « c'est passé », VMA saisie, ajustement appliqué,
 *    génération du plan, priorité d'une course, test de lactate), la lecture des identifiants
 *    de montre ignorait son `error` : une panne devenait « pas de montre », le plan était
 *    reconstruit sans envoi au poignet (séance dure gardée après une douleur), et l'exception
 *    de la replanification partait dans la console ou nulle part.
 *  · L'envoi de la semaine à la montre (`autoCoachForUser`) avalait toute exception.
 *  · `/api/watch/push`, `/api/watch/status` et `/api/intervals/credentials` changeaient une
 *    lecture du profil EN PANNE en « connecte ta montre » / `connected: false` /
 *    `hasCredentials: false`.
 *  · Des routes répondaient 5xx en n'écrivant que `console.error`, que personne ne lit.
 *  · La porte d'accès (`exigeAcces`) repliait sur l'essai sans rien écrire au journal.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import type { SupabaseClient } from "@supabase/supabase-js";
import { replanifierApresAction, IDENTIFIANTS_ILLISIBLES, REPLANIFICATION_EN_ECHEC, type DependancesReplanification } from "../src/lib/coach/replanifierApresAction";

let passed = 0; const fails: string[] = [];
function test(nom: string, fn: () => void) {
  try { fn(); passed++; console.log(`  OK ${nom}`); }
  catch (e) { fails.push(`${nom} — ${(e as Error).message}`); console.log(`  ✗ ${nom}`); }
}
const enAttente: Promise<void>[] = [];
function testAsync(nom: string, fn: () => Promise<void>) {
  enAttente.push(fn().then(
    () => { passed++; console.log(`  OK ${nom}`); },
    (e: Error) => { fails.push(`${nom} — ${e.message}`); console.log(`  ✗ ${nom}`); },
  ));
}

/** Sans commentaires : une explication qui décrit le défaut n'est pas le correctif. */
const codeNu = (f: string) => readFileSync(f, "utf8")
  .replace(/\/\*[\s\S]*?\*\//g, "")
  .split("\n").map((l) => l.replace(/(^|[^:])\/\/.*$/, "$1")).join("\n");

// ── Un faux client Supabase qui RETOURNE ses erreurs, comme le vrai ─────────────
type Rep = { data?: unknown; error?: { message: string; code?: string } | null };
type Op = { table: string; action: "select" | "insert" | "update" | "upsert" | "delete"; valeur?: unknown };
function fauxClient(repondre: (op: Op) => Rep) {
  const ops: Op[] = [];
  const client = {
    from(table: string) {
      const op: Op = { table, action: "select" };
      const b: Record<string, unknown> = {};
      const chaine = () => b;
      for (const m of ["eq", "gte", "lte", "in", "is", "limit", "order", "maybeSingle", "single", "neq", "not"]) b[m] = chaine;
      b.select = () => b;
      for (const a of ["insert", "update", "upsert", "delete"] as const) b[a] = (v?: unknown) => { op.action = a; op.valeur = v; return b; };
      b.then = (ok: (r: Rep) => unknown, ko?: (e: unknown) => unknown) => {
        ops.push({ ...op });
        return Promise.resolve({ data: null, error: null, ...repondre(op) }).then(ok, ko);
      };
      return b;
    },
  };
  return { client: client as unknown as SupabaseClient, ops };
}
const auJournal = (ops: Op[]) => ops.filter((o) => o.table === "error_logs" && o.action === "insert")
  .map((o) => o.valeur as { source: string; message: string; user_id: string | null; url: string | null });

type Appel = { userId: string; athleteId?: string | null; apiKey?: string | null; notify?: boolean };
function fauxCoach(comportement: "ok" | "lever") {
  const appels: Appel[] = [];
  const autoCoach = (async (_a: unknown, o: Appel) => {
    appels.push(o);
    if (comportement === "lever") throw new Error("Cannot read properties of undefined (reading 'date')");
    return { processed: true, days: 7, pushed: 5 };
  }) as unknown as DependancesReplanification["autoCoach"];
  return { appels, deps: { autoCoach } };
}
const OPTS = { userId: "u1", source: "douleur", url: "/api/health/douleur", apres: "un changement de douleur", notify: false };

// ── 1. L'utilitaire commun ──────────────────────────────────────────────────────
testAsync("identifiants illisibles : AUCUN plan « sans montre », et l'échec est au journal", async () => {
  const { client, ops } = fauxClient((op) => op.table === "profiles" ? { error: { message: "canceling statement due to statement timeout", code: "57014" } } : {});
  const { appels, deps } = fauxCoach("ok");
  const r = await replanifierApresAction(client, OPTS, deps);
  assert.equal(appels.length, 0, "le plan est reconstruit sans montre sur une lecture en panne (la montre garde l'ancienne séance)");
  assert.equal(r.processed, false);
  assert.equal(r.reason, IDENTIFIANTS_ILLISIBLES);
  const j = auJournal(ops);
  assert.equal(j.length, 1, "la lecture en panne n'est pas journalisée");
  assert.equal(j[0].source, "douleur");
  assert.equal(j[0].user_id, "u1");
  assert.equal(j[0].url, "/api/health/douleur");
  assert.match(j[0].message, /identifiants de montre illisibles : 57014/);
});

testAsync("une exception de la replanification est journalisée, pas avalée", async () => {
  const { client, ops } = fauxClient((op) => op.table === "profiles" ? { data: { intervals_athlete_id: "i1", intervals_api_key: "oauth:x" } } : {});
  const { appels, deps } = fauxCoach("lever");
  const r = await replanifierApresAction(client, { ...OPTS, source: "vma", url: "/api/vma", apres: "une VMA enregistrée" }, deps);
  assert.equal(appels.length, 1);
  assert.equal(r.processed, false);
  assert.equal(r.reason, REPLANIFICATION_EN_ECHEC, "le message brut de l'exception repart vers le navigateur");
  const j = auJournal(ops);
  assert.equal(j.length, 1, "l'exception de la replanification n'atteint pas error_logs");
  assert.equal(j[0].source, "vma");
  assert.match(j[0].message, /^Replanification en échec après une VMA enregistrée : /);
});

testAsync("lecture réussie : les identifiants du profil et `notify` passent tels quels, rien au journal", async () => {
  const { client, ops } = fauxClient((op) => op.table === "profiles" ? { data: { intervals_athlete_id: "i1", intervals_api_key: "oauth:x" } } : {});
  const { appels, deps } = fauxCoach("ok");
  const r = await replanifierApresAction(client, { ...OPTS, notify: true }, deps);
  assert.deepEqual(appels, [{ userId: "u1", athleteId: "i1", apiKey: "oauth:x", notify: true }]);
  assert.equal(r.processed, true);
  assert.equal(auJournal(ops).length, 0);
  // Profil absent (aucune ligne, aucune erreur) : coureur sans montre, le plan se construit quand même.
  const vide = fauxClient(() => ({ data: null }));
  const c2 = fauxCoach("ok");
  const { notify: _n, ...sansNotify } = OPTS;
  await replanifierApresAction(vide.client, sansNotify, c2.deps);
  assert.deepEqual(c2.appels, [{ userId: "u1", athleteId: null, apiKey: null }], "un profil sans montre ne reçoit plus de plan, ou `notify` est inventé");
});

// ── 2. Les routes passent toutes par lui ────────────────────────────────────────
const ROUTES_REPLANIFIENT = [
  "src/app/api/health/douleur/route.ts",
  "src/app/api/vma/route.ts",
  "src/app/api/ai/ajustement/appliquer/route.ts",
  "src/app/api/coach/generate/route.ts",
  "src/app/api/calendar-entry/route.ts",
  "src/app/api/lactate/route.ts",
];
test("les routes de replanification après un geste passent par `replanifierApresAction`", () => {
  for (const f of ROUTES_REPLANIFIENT) {
    const c = codeNu(f);
    assert.match(c, /await replanifierApresAction\(/, `${f} ne passe plus par l'utilitaire`);
    assert.ok(!/autoCoachForUser\(/.test(c), `${f} rappelle autoCoachForUser en direct (erreur de lecture ignorée)`);
    assert.ok(!/intervals_athlete_id, intervals_api_key/.test(c), `${f} relit les identifiants sans l'utilitaire`);
  }
});

// ── 3. L'envoi de la semaine à la montre ────────────────────────────────────────
test("autoCoach : une exception de l'envoi à la montre est journalisée (hors coupure réseau)", () => {
  const c = codeNu("src/lib/ai/autoCoach.ts");
  const i = c.indexOf("const montre = await litMontre(");
  assert.ok(i > 0, "le bloc d'envoi à la montre a changé de forme");
  const fin = c.indexOf("const { data: prevState }", i);
  const bloc = c.slice(i, fin);
  assert.ok(!/catch\s*\{\s*\}/.test(bloc), "l'exception de l'envoi à la montre est de nouveau avalée");
  const m = /catch \(e\) \{([\s\S]*?)\n {4}\}/.exec(bloc);
  assert.ok(m, "le catch de l'envoi ne lit plus l'exception");
  assert.match(m![1], /if \(!estCoupureReseau\(e\)\) \{\s*await journaliserEchecUneFois\(admin, \{ source: "montre-envoi", userId, message: `[^`]*\$\{causeStable\(e\)\}`/, "l'exception n'est pas journalisée une fois, source montre-envoi, cause stable");
  assert.ok(!/throw/.test(m![1]), "l'échec de la montre fait échouer le calendrier");
});

// ── 4. Une panne de lecture n'est jamais « pas de montre » ──────────────────────
for (const [f, source] of [
  ["src/app/api/watch/push/route.ts", "montre-envoi"],
  ["src/app/api/watch/status/route.ts", "montre-etat"],
  ["src/app/api/intervals/credentials/route.ts", "montre-identifiants"],
] as const) {
  test(`${f} : profil illisible → 503 « inconnu », journalisé, avant tout « non relié »`, () => {
    let c = codeNu(f);
    if (f.endsWith("credentials/route.ts")) c = c.slice(c.indexOf("export async function GET"), c.indexOf("export async function POST"));
    // L'envoi lit aussi les antécédents, pour refuser un coureur guidé à la sensation (23/12/2026).
    const lecture = c.indexOf(f.endsWith("watch/push/route.ts") ? '.select("intervals_athlete_id, intervals_api_key, health_conditions")' : '.select("intervals_athlete_id, intervals_api_key")');
    assert.ok(lecture > 0, "la lecture des identifiants a changé de forme");
    assert.match(c.slice(lecture - 120, lecture), /const \{ data: profile, error: eProfil \} = await supabase/, "l'erreur de lecture du profil n'est plus lue");
    assert.match(c.slice(lecture, lecture + 120), /\.maybeSingle\(\)/, "`.single()` ferait d'un profil absent une panne");
    const garde = c.indexOf("if (eProfil) {", lecture);
    const juge = c.indexOf("identifiantsDe(profile)", lecture);
    assert.ok(garde > 0 && juge > 0 && garde < juge, "la panne est jugée APRÈS « non relié »");
    const corps = c.slice(garde, c.indexOf("\n  }", garde));
    assert.match(corps, new RegExp(`await journaliserEchecUneFois\\(null, \\{ source: "${source}", userId: user\\.id`), "la panne n'est pas journalisée");
    assert.match(corps, /inconnu: true/);
    assert.match(corps, /status: 503, headers: \{ "Retry-After": "60" \}/, "la réponse n'est pas un 503 avec Retry-After");
    assert.ok(!/needsSetup|connected: false|hasCredentials/.test(corps), "la panne répond encore « connecte ta montre »");
  });
}

test("côté écran, un 503 n'est pas affiché comme « pas de montre »", () => {
  const gr = codeNu("src/components/ghost-runner/GhostRunner.tsx");
  // Statut : toute réponse non 2xx → aucun voyant (null), jamais un faux « configure ta montre ».
  assert.match(gr, /fetch\("\/api\/watch\/status"\)\.then\(\(r\) => \(r\.ok \? r\.json\(\) : null\)\)/, "le statut lit encore le corps d'un 503");
  // Envoi : « connecte ta montre » seulement sur `needsSetup`, que le 503 ne porte pas.
  assert.match(gr, /else if \(j\.needsSetup\) toast\.error\(erreurServeur\(j\.message, lang, d\["t\.watchSetup"\]\)/);
  const sync = codeNu("src/app/dashboard/sync/page.tsx");
  assert.match(sync, /fetch\("\/api\/intervals\/credentials"\)\s*\.then\(async r => \{\s*if \(!r\.ok\) throw new Error/, "l'onglet Sync lit un 503 comme « aucun identifiant »");
  assert.match(sync, /\.catch\(\(\) => setCredsIllisibles\(true\)\)/);
});

// ── 5. Les 5xx qui n'écrivaient que dans la console ─────────────────────────────
for (const [f, n] of [
  ["src/app/api/objective/route.ts", 1],
  ["src/app/api/vma/route.ts", 2],
  ["src/app/api/health/douleur/route.ts", 2],
  ["src/app/api/ai/ajustement/appliquer/route.ts", 1],
  ["src/app/api/records/route.ts", 3],
  ["src/app/api/lactate/route.ts", 1],
] as const) {
  test(`${f} : ses échecs vont à error_logs, pas seulement à la console`, () => {
    const c = codeNu(f);
    assert.ok(!/console\.error/.test(c), `${f} écrit encore un échec dans la seule console`);
    const appels = c.match(/journaliserEchec\(/g)?.length ?? 0;
    assert.ok(appels >= n, `${f} : ${appels} appel(s) à journaliserEchec, ${n} attendu(s)`);
  });
}
test("objectif non enregistré : journalisé avant la réponse 500", () => {
  const c = codeNu("src/app/api/objective/route.ts");
  assert.match(c, /\} catch \(e\) \{\s*await journaliserEchec\(admin, \{ source: "objectif", userId: user\.id, url: "\/api\/objective", message: `Objectif non enregistré : \$\{causeStable\(e\)\}` \}\);\s*return NextResponse\.json\(\{ error: "Objectif non enregistré/);
});
test("ajustement : refus non retiré et proposition non consommée sont journalisés", () => {
  const c = codeNu("src/app/api/ai/ajustement/appliquer/route.ts");
  assert.match(c, /if \(error\) await journal\(`Ajustement refusé par le moteur, mais non retiré/);
  assert.match(c, /if \(eConso\) await journal\(`Proposition d'ajustement non consommée/);
  assert.match(c, /const journal = \(message: string\) => journaliserEchec\(admin, \{ source: "ajustement"/);
});

// ── 6. La porte d'accès ─────────────────────────────────────────────────────────
test("exigeAcces : un profil illisible (repli sur l'essai) est journalisé une fois, source « acces »", () => {
  const c = codeNu("src/lib/billing/guard.ts");
  const i = c.indexOf("if (eProfil) {");
  assert.ok(i > 0, "l'erreur du profil n'ouvre plus de bloc");
  const corps = c.slice(i, c.indexOf("\n  }", i));
  assert.match(corps, /await journaliserEchecUneFois\(null, \{ source: "acces", userId, message: `[^`]*\$\{causeStable\(eProfil\)\}`/, "le repli sur l'essai n'atteint pas error_logs");
});

// ═════════════════════════════════════════════════════════════════════════════
//  DEUXIÈME LOT (17/12/2026) : e-mail du lundi, push, position, traces, garde des
//  10 minutes, allure seuil, clubs, segments, cibles de FC, profil, webhook, dénivelé.
// ═════════════════════════════════════════════════════════════════════════════
import { sendPlanSemaineEmail } from "../src/lib/notify/planSemaine";
import { importMissingTracks } from "../src/lib/intervals/tracks";
import { refreshAthleteLocation } from "../src/lib/intervals/location";
import { replanIfFresh } from "../src/lib/intervals/syncAndCoach";
import { ensureRunThresholdPace } from "../src/lib/watch/intervals";
import { buildWorkoutRow } from "../src/lib/intervals/workoutRow";

/** Un faux client qui retient aussi les filtres `eq` (pour distinguer les lignes `notifications`). */
type Op2 = Op & { eq: Record<string, unknown> };
function fauxClient2(repondre: (op: Op2) => Rep) {
  const ops: Op2[] = [];
  const client = {
    from(table: string) {
      const op: Op2 = { table, action: "select", eq: {} };
      const b: Record<string, unknown> = {};
      const chaine = () => b;
      for (const m of ["gte", "lte", "in", "is", "limit", "order", "maybeSingle", "single", "neq", "not"]) b[m] = chaine;
      b.eq = (k: string, v: unknown) => { op.eq[k] = v; return b; };
      b.select = () => b;
      for (const a of ["insert", "update", "upsert", "delete"] as const) b[a] = (v?: unknown) => { op.action = a; op.valeur = v; return b; };
      b.then = (ok: (r: Rep) => unknown, ko?: (e: unknown) => unknown) => {
        ops.push({ ...op, eq: { ...op.eq } });
        return Promise.resolve({ data: null, error: null, ...repondre(op) }).then(ok, ko);
      };
      return b;
    },
  };
  return { client: client as unknown as SupabaseClient, ops };
}

// Un seul `fetch` simulé pour tous les tests (ils tournent en parallèle) : chaque test a ses adresses.
const appelsFetch: { url: string; methode: string }[] = [];
globalThis.fetch = (async (entree: unknown, init?: RequestInit) => {
  const url = String(entree);
  const methode = init?.method ?? "GET";
  appelsFetch.push({ url, methode });
  const json = (corps: unknown, status = 200) => new Response(JSON.stringify(corps), { status, headers: { "Content-Type": "application/json" } });
  if (url.includes("/athlete/iSEUIL/sport-settings/7") && methode === "PUT") return json({ error: "forbidden" }, 403);
  if (url.includes("/athlete/iSEUIL/sport-settings")) return json([{ id: 7, types: ["Run"], threshold_pace: null }]);
  if (url.includes("/activity/aLOC/streams")) return json([{ type: "latlng", data: [45.1], data2: [3.2] }]);
  if (url.includes("resend")) return json({ id: "simule" });
  return json({ error: "inattendu" }, 500);
}) as typeof fetch;
process.env.RESEND_API_KEY ??= "cle-de-test";

const PROFIL_MAIL = { email: "coureur@example.test", full_name: "Léa", preferred_language: "fr", notif_coach: true, created_at: "2026-12-01T00:00:00Z", subscription_tier: null };
testAsync("plan du lundi : des séances illisibles n'envoient PAS « aucune séance », et se journalisent", async () => {
  const { client, ops } = fauxClient2((op) => {
    if (op.table === "profiles") return { data: PROFIL_MAIL };
    if (op.table === "notifications" && op.eq.type === "coach_session") return { error: { message: "statement timeout", code: "57014" } };
    return { data: null };
  });
  const r = await sendPlanSemaineEmail(client, { userId: "uMail1", lundi: "2026-12-14" });
  assert.equal(r.sent, false);
  assert.equal(r.skipped, "plan illisible", "une panne de lecture se fait passer pour « aucune séance prescrite »");
  const j = auJournal(ops);
  assert.equal(j.length, 1, "la panne n'est pas journalisée");
  assert.equal(j[0].source, "plan-semaine");
  assert.match(j[0].message, /^plan illisible, e-mail non envoyé : 57014/);
});
testAsync("plan du lundi : un objectif illisible n'envoie pas un e-mail sans objectif", async () => {
  const { client, ops } = fauxClient2((op) => {
    if (op.table === "profiles") return { data: PROFIL_MAIL };
    if (op.table === "notifications" && op.eq.type === "coach_session") return { data: [{ title: "Footing mailtest", data: { date: "2026-12-15", sessionType: "Footing" } }] };
    if (op.table === "notifications" && op.eq.type === "race_objective") return { error: { message: "permission denied", code: "42501" } };
    return { data: null };
  });
  const avant = appelsFetch.filter((a) => a.url.includes("resend")).length;
  const r = await sendPlanSemaineEmail(client, { userId: "uMail2", lundi: "2026-12-14" });
  assert.equal(r.skipped, "objectif illisible", "l'e-mail part avec un objectif disparu");
  assert.equal(appelsFetch.filter((a) => a.url.includes("resend")).length, avant, "un e-mail est parti malgré la panne");
  assert.equal(auJournal(ops).length, 1);
});
test("cron du lundi : liste illisible et exception d'un envoi vont au journal, sans message brut", () => {
  const c = codeNu("src/app/api/cron/plan-semaine/route.ts");
  assert.match(c, /if \(error\) \{\s*await journaliserEchec\(admin, \{ source: "plan-semaine"/);
  assert.ok(!/error: error\.message/.test(c), "le message brut de la base part dans la réponse");
  assert.match(c, /\.catch\(async \(e: unknown\) => \{[\s\S]{0,200}await journaliserEchec\(admin, \{ source: "plan-semaine", userId: p\.id/, "l'exception d'un envoi est encore avalée");
});

test("plan prêt : la notification est ATTENDUE et son échec journalisé (plus de `void … .catch(() => {})`)", () => {
  const c = codeNu("src/lib/notify/planReady.ts");
  assert.ok(!/void envoyerPush/.test(c), "la notification repart sans être attendue");
  assert.match(c, /await envoyerPush\(opts\.userId, \{[\s\S]{0,300}\}\)\.catch\(\(e: unknown\) => journaliserEchecUneFois\(admin, \{ source: "plan-pret"/);
  const p = codeNu("src/lib/push/envoyer.ts");
  assert.ok(!/\.catch\(\(\) => \(\{ envoyes: 0, morts: 0 \}\)\)/.test(p), "l'exception d'un canal de push est de nouveau avalée");
  assert.match(p, /if \(error\) \{\s*await journaliserEchecUneFois\(admin, \{ source: "push_web"/, "les abonnements illisibles passent pour « aucun abonnement »");
  assert.match(p, /return;\s*\}\s*await journaliserEchecUneFois\(admin, \{ source: "push_web", userId, message: `Le service du navigateur refuse/, "un refus du service push se tait");
});

testAsync("position d'entraînement : un refus de la base est journalisé (plus de `.then(() => {}, () => {})`)", async () => {
  const { client, ops } = fauxClient2((op) => op.table === "profiles" && op.action === "update" ? { error: { message: 'column "last_lat" does not exist', code: "42703" } } : { data: [] });
  const pt = await refreshAthleteLocation(client, { userId: "uLoc", apiKey: "oauth:jeton", activityId: "aLOC" });
  assert.deepEqual(pt, { lat: 45.1, lon: 3.2 });
  const j = auJournal(ops);
  assert.equal(j.length, 1, "la position non enregistrée est tue");
  assert.equal(j[0].source, "position");
  assert.equal(j[0].user_id, null, "une colonne absente écrirait une ligne PAR COMPTE");
  assert.ok(!/45\.1|3\.2/.test(j[0].message), "la position du coureur part dans le journal");
});
test("performance : dérive cardiaque et courbe d'allure ne jettent plus l'`error` retourné", () => {
  const c = codeNu("src/lib/intervals/performance.ts");
  assert.ok(!/\.then\(\(\) => \{\}, \(\) => \{\}\)/.test(c), "une écriture jette de nouveau son erreur");
  assert.match(c, /if \(error\) await journaliserEchecUneFois\(admin, \{ source: "performance", message: `Dérive cardiaque/);
  assert.match(c, /if \(ePatch\) await journaliserEchecUneFois\(admin, \{ source: "performance"/);
});

testAsync("traces : une lecture en panne n'importe rien (pas de re-téléchargement) et se journalise", async () => {
  const { client, ops } = fauxClient2((op) => {
    if (op.table === "workouts") return { data: [{ id: "w1", external_id: "aTRK" }] };
    if (op.table === "activity_tracks" && op.action === "select") return { error: { message: "statement timeout", code: "57014" } };
    return { data: null };
  });
  const r = await importMissingTracks(client, { userId: "uTrk", apiKey: "oauth:jeton" });
  assert.deepEqual(r, { imported: 0, withoutGps: 0, failed: 0, remaining: 0 });
  assert.equal(appelsFetch.filter((a) => a.url.includes("aTRK")).length, 0, "une trace déjà en base est redemandée à intervals.icu");
  const j = auJournal(ops);
  assert.equal(j.length, 1);
  assert.equal(j[0].source, "traces");
});

testAsync("garde des 10 minutes : un horodatage illisible ne replanifie pas, et se journalise", async () => {
  const { client, ops } = fauxClient2((op) => op.table === "notifications" && op.action === "select" && op.eq.type === "auto_coach_state"
    ? { error: { message: "statement timeout", code: "57014" } } : { data: null });
  const r = await replanIfFresh(client, { userId: "uGarde", athleteId: "i1", apiKey: "oauth:jeton", fresh: 1 });
  assert.equal(r.replanned, false);
  const j = auJournal(ops);
  assert.ok(j.some((l) => l.source === "coach-auto" && /^Dernier passage du coach illisible/.test(l.message)), "le garde des 10 minutes saute en silence sur une lecture en panne");
  assert.ok(!ops.some((o) => o.table === "coach_session" || (o.table === "notifications" && o.eq.type === "coach_session")), "le plan a été reconstruit malgré la panne");
});
test("replanIfFresh / importTracksBestEffort : leurs exceptions vont au journal", () => {
  const c = codeNu("src/lib/intervals/syncAndCoach.ts");
  assert.match(c, /\} catch \(e\) \{\s*await journaliserEchecUneFois\(admin, \{ source: "traces"/);
  assert.match(c, /\} catch \(e\) \{\s*await journaliserEchecUneFois\(admin, \{ source: "coach-auto", userId: opts\.userId, message: `Replanification après une séance en exception/);
});

testAsync("allure seuil : un PUT refusé par intervals.icu est RENDU (plus jeté), et autoCoach le journalise", async () => {
  const r = await ensureRunThresholdPace({ athleteId: "iSEUIL", apiKey: "oauth:jeton", vmaKmh: 16 });
  assert.equal(appelsFetch.filter((a) => a.url.includes("iSEUIL/sport-settings/7") && a.methode === "PUT").length >= 1, true, "le PUT n'est pas parti");
  assert.equal(r.ok, false, "un PUT refusé (403) passe pour un réglage réussi");
  assert.equal(r.status, 403);
  const c = codeNu("src/lib/ai/autoCoach.ts");
  assert.match(c, /const seuil = await ensureRunThresholdPace\([^)]*\);\s*if \(!seuil\.ok && !echecMontrePassager\(seuil\)\) \{\s*await journaliserEchecUneFois\(admin, \{ source: "montre-envoi"/, "autoCoach ne lit pas le résultat du réglage");
  const push = codeNu("src/app/api/watch/push/route.ts");
  assert.match(push, /if \(put && !put\.ok && !estErreurTransitoire\(null, put\.status\)\) \{\s*await journaliserEchecUneFois/, "la route d'envoi jette encore la réponse du PUT");
});

test("clubs : seule une table absente est « pas prêt » ; une panne est journalisée et dite", () => {
  const c = codeNu("src/app/api/clubs/route.ts");
  assert.match(c, /if \(error && tableAbsente\(error\)\) return NextResponse\.json\(\{ ready: false, clubs: \[\] \}\);/, "toute erreur redevient « pas encore ouvert »");
  assert.match(c, /const panne = error \?\? eMine;\s*if \(panne\) \{\s*await journaliserEchecUneFois\(null, \{ source: "clubs"[\s\S]{0,300}status: 503/);
});
test("segments/match : chaque panne et l'écriture refusée vont au journal", () => {
  const c = codeNu("src/app/api/segments/match/route.ts");
  for (const e of ["eTraces", "eSegments", "eSeances"]) assert.match(c, new RegExp(`if \\(${e}\\) await journal\\(`), `${e} n'est pas journalisé`);
  assert.match(c, /if \(error\) \{\s*await journal\("Passages de segments non enregistrés", error\);\s*return NextResponse\.json\(\{ error: "Enregistrement impossible" \}, \{ status: 500 \}\);/);
});
test("cibles de FC : une lecture en panne (séance sans cible à la montre) est journalisée", () => {
  const c = codeNu("src/lib/coach/ciblesFcServeur.ts");
  assert.match(c, /if \(panne\) \{\s*await journaliserEchecUneFois\(null, \{ source: "cibles-fc"/);
  assert.match(c, /\} catch \(e\) \{\s*await journaliserEchecUneFois\(null, \{ source: "cibles-fc"/);
});
test("réglages du profil : un échec d'enregistrement atteint /api/log-error, valeurs citées masquées", () => {
  const c = codeNu("src/components/profile/ProfileSettings.tsx");
  const i = c.indexOf("if (error || echecs.length) {");
  assert.ok(i > 0);
  const bloc = c.slice(i, i + 700);
  assert.match(bloc, /noter\(error, "profil"\);/, "l'échec du profil principal n'est pas compté");
  assert.match(bloc, /fetch\("\/api\/log-error", \{[\s\S]*source: "profil"/, "l'échec ne reste que dans la console du navigateur");
  assert.match(c, /e\.message\.replace\(\/:\\s\*"\[\^"\]\*"\/g, ': "\[valeur\]"'\)/, "la valeur saisie (santé, bio) part dans le journal");
});
test("webhook intervals.icu : 503 seulement si réessayer peut réussir ; corps inattendu mais authentifié acquitté et journalisé", () => {
  const c = codeNu("src/app/api/webhooks/intervals/route.ts");
  assert.match(c, /if \(estErreurTransitoire\(error, status\)\) \{\s*console\.warn\([^)]*\);\s*return NextResponse\.json\(\{ error: "Base indisponible" \}, \{ status: 503 \}\);\s*\}\s*await journaliser\(null, [\s\S]{0,200}\);\s*return NextResponse\.json\(\{ ok: false, error: "Base indisponible" \}, \{ status: 200 \}\);/, "un refus durable répond encore 503 (renvoi inutile)");
  assert.match(c, /if \(corps === undefined\) return NextResponse\.json\(\{ error: "Corps illisible" \}, \{ status: 400 \}\);/);
  assert.match(c, /if \(!secretValide\(secretRecu, attendu\)\) return NextResponse\.json\(\{ error: "Format inattendu" \}, \{ status: 400 \}\);\s*await journaliserEchecUneFois\([\s\S]{0,250}\);\s*return NextResponse\.json\(\{ ok: false, error: "Format inattendu" \}, \{ status: 200 \}\);/, "un changement de format d'intervals.icu repasse inaperçu");
});

test("séance importée : un dénivelé absent reste absent (null), jamais « 0 m »", () => {
  const row = buildWorkoutRow({ id: 1, start_date_local: "2026-12-16T08:00:00", moving_time: 1800, distance: 5000 } as never, { userId: "u", type: "Footing" });
  assert.equal(row.elevation_gain_m, null, "un D+ jamais mesuré est enregistré comme un plat");
  assert.equal(row.elevation_loss_m, null);
  const mesure = buildWorkoutRow({ id: 2, start_date_local: "2026-12-16T08:00:00", moving_time: 1800, total_elevation_gain: 0, total_elevation_loss: 12.4 } as never, { userId: "u", type: "Footing" });
  assert.equal(mesure.elevation_gain_m, 0, "un vrai 0 mesuré disparaît");
  assert.equal(mesure.elevation_loss_m, 12);
});

test("ajustement : une panne de lecture dit « réessaie » (503), jamais « refusé » ; un D+ inconnu n'est pas dit 0 à l'IA (relecture 17/12/2026)", () => {
  const c = codeNu("src/app/api/ai/ajustement/appliquer/route.ts");
  assert.match(c, /const replan = await replanifierApresAction\(/, "le résultat de la replanification n'est pas lu");
  assert.match(c, /if \(replan\.processed === false && replan\.reason === IDENTIFIANTS_ILLISIBLES\) \{[\s\S]{0,260}?error: "indisponible" \}, \{ status: 503 \}/, "une panne de base est annoncée « ajustement refusé »");
  const coach = codeNu("src/app/api/admin/coach-analyze/route.ts");
  assert.doesNotMatch(coach, /elevation_gain_m \?\? 0/, "un dénivelé inconnu part à l'IA comme « D+0 m »");
});

Promise.all(enAttente).then(() => {
  console.log(`\n${passed} test(s) passé(s), ${fails.length} échec(s)`);
  if (fails.length) { for (const f of fails) console.log("  ✗ " + f); process.exit(1); }
});
