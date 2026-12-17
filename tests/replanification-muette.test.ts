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
    const lecture = c.indexOf('.select("intervals_athlete_id, intervals_api_key")');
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

Promise.all(enAttente).then(() => {
  console.log(`\n${passed} test(s) passé(s), ${fails.length} échec(s)`);
  if (fails.length) { for (const f of fails) console.log("  ✗ " + f); process.exit(1); }
});
