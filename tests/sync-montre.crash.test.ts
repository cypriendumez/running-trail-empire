/**
 * CRASH-TESTS DE LA PAGE « SYNC MONTRE » ET DE LA CHAÎNE intervals.icu (16/12/2026).
 *
 * Ce qui a été trouvé en cassant volontairement la synchronisation :
 *   · un 401 d'intervals.icu (jeton révoqué) rendait « Intervals.icu fetch failed (HTTP 401) »,
 *     en anglais technique dans les cinq langues, sans rien au journal — AutoSync, qui appelle
 *     toutes les 2 minutes, tait les erreurs : le plan restait figé sans que personne le sache ;
 *   · une page HTML ou un JSON tronqué faisait lever `res.json()` : 500 de Next côté route,
 *     « SyntaxError: Unexpected token '<' » à l'écran ;
 *   · `days=abc` faisait lever `new Date(NaN).toISOString()` ;
 *   · deux synchronisations croisées (double clic, la page et AutoSync) : le 23505 de l'index
 *     unique s'affichait comme une « erreur » et partait au journal comme un refus ;
 *   · la synchro serveur ne lisait pas l'erreur de lecture des séances déjà en base : doublons ;
 *   · une lecture ratée de `/api/intervals/data` s'affichait « Aucune activité » ;
 *   · la route du navigateur importait des données de santé sans vérifier l'accord (RGPD art. 9).
 *
 *   npx tsx tests/sync-montre.crash.test.ts
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  CODES_ECHEC_SYNCHRO, actionPour, classerRefusIntervals, codeDeReponse, lireListe, plageSynchro,
} from "../src/lib/intervals/echecSynchro";
import { estErreurTransitoire } from "../src/lib/cron/transitoire";
import { causeDuRefus, estPassager } from "../src/lib/intervals/refusSynchro";
import { syncIntervalsForUser } from "../src/lib/intervals/syncUser";
import { synchroniser } from "../src/lib/intervals/syncAndCoach";
import { issueDe } from "../src/lib/intervals/webhook";
import { _reinitialiserPause } from "../src/lib/intervals/limite";
import { SY_ETAT } from "../src/app/dashboard/sync/syncI18n";
import { avecUnite, nombre, ESPACE_UNITE } from "../src/lib/intervals/affichageSeance";
import { formatDateCivile } from "../src/lib/time/fuseau";

const ROOT = join(__dirname, "..");
let passed = 0;
const fails: string[] = [];
const enAttente: Promise<void>[] = [];
function test(nom: string, fn: () => void | Promise<void>) {
  enAttente.push((async () => {
    try { await fn(); passed++; console.log(`  ✓ ${nom}`); }
    catch (e) { fails.push(`${nom} — ${(e as Error).message}`); console.log(`  ✗ ${nom}`); }
  })());
}

/** Le code sans commentaires (sans couper `://`). */
const code = (chemin: string): string =>
  readFileSync(join(ROOT, chemin), "utf8")
    .replace(/\/\*[\s\S]*?\*\//g, " ")
    .split("\n")
    .map((l) => l.replace(/(^|[^:])\/\/.*$/, "$1"))
    .join("\n");

// ── 1. Les causes, classées par le STATUT ─────────────────────────────────────
test("un accès retiré (401/403) n'est pas passager ; 429 et 502-504 le sont", () => {
  for (const s of [401, 403]) assert.deepEqual(classerRefusIntervals(s), { code: "acces_retire", passager: false });
  assert.deepEqual(classerRefusIntervals(429), { code: "limite", passager: true });
  for (const s of [502, 503, 504]) assert.deepEqual(classerRefusIntervals(s), { code: "en_panne", passager: true });
  for (const s of [500, 404]) assert.deepEqual(classerRefusIntervals(s), { code: "en_panne", passager: false }, `HTTP ${s} durable : il doit partir au journal`);
});

// ── 2. Les réponses illisibles ────────────────────────────────────────────────
test("une page HTML, un JSON tronqué ou un objet ne sont pas une liste (et rien ne lève)", async () => {
  const rep = (t: string) => ({ text: async () => t });
  assert.equal(await lireListe(rep("<!DOCTYPE html><h1>502 Bad Gateway</h1>")), null);
  assert.equal(await lireListe(rep('[{"id":"i1","type":"Ru')), null);
  assert.equal(await lireListe(rep('{"error":"x"}')), null);
  assert.equal(await lireListe(rep("")), null);
  assert.equal(await lireListe({ text: async () => { throw new Error("socket hang up"); } }), null);
  assert.deepEqual(await lireListe(rep('[{"id":"i1"}]')), [{ id: "i1" }]);
  assert.deepEqual(await lireListe(rep("[]")), [], "zéro séance réelle doit rester zéro, pas « illisible »");
});

// ── 3. La période ─────────────────────────────────────────────────────────────
test("la période : jamais de 500 sur `days=abc`, et `newest` va jusqu'au lendemain UTC", () => {
  const p = (q: string) => plageSynchro(new URLSearchParams(q), Date.parse("2026-12-16T23:30:00Z"));
  assert.equal(p("days=abc"), null);
  assert.equal(p("days=0"), null);
  assert.equal(p("days=-3"), null);
  assert.equal(p("days=2.5"), null);
  assert.equal(p("days=99999"), null);
  // 23 h 30 UTC le 16 = 0 h 30 le 17 à Paris : la sortie de minuit porte le 17.
  assert.deepEqual(p("days=3"), { oldest: "2026-12-13", newest: "2026-12-17" });
  assert.deepEqual(p(""), { oldest: "2026-12-02", newest: "2026-12-17" });
  assert.deepEqual(p("oldest=2026-09-01&newest=2026-11-30"), { oldest: "2026-09-01", newest: "2026-11-30" });
  assert.equal(p("oldest=2026-13-40&newest=2026-12-01"), null, "un jour impossible passait dans l'URL d'intervals.icu");
  assert.equal(p("oldest=2026-02-30&newest=2026-03-01"), null);
  assert.equal(p("oldest=2026-12-01%26x%3D1&newest=2026-12-02"), null, "un paramètre injecté passait dans l'URL d'intervals.icu");
  assert.equal(p("oldest=2026-12-10&newest=2026-12-01"), null);
  assert.equal(p("oldest=2020-01-01&newest=2026-12-01"), null, "une période trop longue ne tient pas dans une fonction");
});

// ── 4. Côté page : la cause d'une réponse ratée ───────────────────────────────
test("la page lit une CAUSE, jamais le texte français ni une page HTML", () => {
  assert.equal(codeDeReponse(504, null), "serveur", "une 504 en HTML de Vercel");
  assert.equal(codeDeReponse(502, { error: "Intervals.icu refuse…", code: "acces_retire" }), "acces_retire");
  assert.equal(codeDeReponse(500, { code: "n'importe quoi" }), "serveur", "un code inconnu ne s'affiche pas brut");
  assert.equal(codeDeReponse(429, null), "limite");
  assert.equal(codeDeReponse(401, { error: "Unauthorized" }), "session");
  assert.equal(codeDeReponse(403, null), "accord_sante_requis");
  assert.equal(codeDeReponse(503, { error: "Profil momentanément illisible…" }), "base_illisible", "une base illisible passe pour une erreur inconnue");
  assert.equal(actionPour("acces_retire"), "relier");
  assert.equal(actionPour("session"), "reconnecter");
  assert.equal(actionPour("accord_sante_requis"), "consentir");
  assert.equal(actionPour("limite"), "attendre");
  assert.equal(actionPour("injoignable"), "reessayer");
});

test("chaque cause et chaque texte d'état existent dans les cinq langues, sans clé vide", () => {
  const cles = Object.keys(SY_ETAT.fr);
  for (const c of CODES_ECHEC_SYNCHRO) assert.ok(cles.includes(`err.${c}`), `cause sans message : ${c}`);
  for (const lang of ["fr", "en", "de", "es", "pt"] as const) {
    assert.deepEqual(Object.keys(SY_ETAT[lang]).sort(), [...cles].sort(), `${lang} : clés différentes du français`);
    for (const [k, v] of Object.entries(SY_ETAT[lang])) assert.ok(v.trim().length > 0, `${lang}.${k} vide`);
    if (lang !== "fr") assert.notEqual(SY_ETAT[lang]["err.acces_retire"], SY_ETAT.fr["err.acces_retire"], `${lang} : texte français recopié`);
  }
});

// ── 5. La synchro serveur (webhook, cron), avec un faux intervals.icu ──────────
type Op = { table: string; action: string; payload?: unknown; filtres: [string, unknown][] };
/** Un faux client Supabase : chaque requête est notée, sa réponse vient de `repondre`. */
function fauxAdmin(repondre: (op: Op) => { data?: unknown; error?: unknown; status?: number }) {
  const ops: Op[] = [];
  const client = {
    from(table: string) {
      const op: Op = { table, action: "select", filtres: [] };
      const b: Record<string, unknown> = {};
      for (const m of ["select", "insert", "update", "upsert", "delete"]) {
        b[m] = (payload?: unknown) => { if (m !== "select" || op.action === "select") { op.action = m; if (m !== "select") op.payload = payload; } return b; };
      }
      for (const m of ["eq", "in", "gte", "lte", "not", "is", "order", "limit"]) b[m] = (...a: unknown[]) => { op.filtres.push([m, a]); return b; };
      b.maybeSingle = () => b; b.single = () => b;
      b.then = (ok: (v: unknown) => unknown, ko?: (e: unknown) => unknown) => { ops.push(op); return Promise.resolve({ data: null, error: null, status: 200, ...repondre(op) }).then(ok, ko); };
      return b;
    },
  };
  return { client: client as unknown as SupabaseClient, ops };
}

const fetchOriginal = globalThis.fetch;
/** intervals.icu simulé : chaque chemin rend la réponse donnée ; une fonction peut lever. */
function fauxIntervals(routes: { activities: () => Response; wellness?: () => Response }) {
  globalThis.fetch = (async (url: string | URL | Request) => {
    const u = String(url);
    if (u.includes("/activities?")) return routes.activities();
    if (u.includes("/wellness?")) return (routes.wellness ?? (() => new Response("[]", { status: 200 })))();
    return new Response("[]", { status: 404 });
  }) as typeof fetch;
}
const json = (v: unknown, status = 200) => new Response(JSON.stringify(v), { status, headers: { "Content-Type": "application/json" } });
const OPTS = { userId: "u1", athleteId: "i42", apiKey: "oauth:jeton-de-test-0123456789" };
const RUN = { id: "i900", type: "Run", name: "Footing", start_date_local: "2026-12-15T07:30:00", moving_time: 2400, distance: 6000 };

// Les cas suivants partagent `globalThis.fetch` : ils s'enchaînent dans UN test.
test("synchro serveur : HTML, JSON tronqué, 401, 503, coupure, lecture ratée, 23505, séance sans FC ni GPS", async () => {
  try {
    // a. Une page HTML servie en 200 : une cause lisible, aucune écriture, pas de levée.
    _reinitialiserPause();
    fauxIntervals({ activities: () => new Response("<html>Maintenance</html>", { status: 200 }) });
    let a = fauxAdmin(() => ({}));
    let r = await syncIntervalsForUser(a.client, OPTS);
    assert.match(r.error ?? "", /illisible/, "une page HTML doit rendre une cause, pas lever");
    assert.equal(a.ops.filter((o) => o.table === "workouts" && o.action !== "select").length, 0);
    assert.equal(r.status, 502, "une réponse tronquée doit porter un statut 502");
    assert.equal(estErreurTransitoire(r.error, r.status ?? null), true, "une réponse tronquée est passagère : le passage suivant réessaie");

    // b. JSON tronqué : pareil.
    fauxIntervals({ activities: () => new Response('[{"id":"i1","type":"Ru', { status: 200 }) });
    r = await syncIntervalsForUser(fauxAdmin(() => ({})).client, OPTS);
    assert.match(r.error ?? "", /illisible/);
    assert.equal(r.status, 502);

    // c. Jeton révoqué : 401, refus durable → « refusé » (journalisé, alerte acquittée).
    fauxIntervals({ activities: () => json({ error: "unauthorized" }, 401) });
    r = await syncIntervalsForUser(fauxAdmin(() => ({})).client, OPTS);
    assert.equal(r.status, 401);
    assert.equal(issueDe({ error: r.error, status: r.status, passagers: 0 }), "refusé");

    // d. 503 : passager (l'alerte d'intervals.icu sera renvoyée).
    fauxIntervals({ activities: () => new Response("<h1>503</h1>", { status: 503 }) });
    r = await syncIntervalsForUser(fauxAdmin(() => ({})).client, OPTS);
    assert.equal(issueDe({ error: r.error, status: r.status, passagers: 0 }), "passager");

    // e. Coupure réseau : `synchroniser` ne lève pas, et c'est passager.
    fauxIntervals({ activities: () => { throw new TypeError("fetch failed"); } });
    const s = await synchroniser(fauxAdmin(() => ({})).client, { ...OPTS, canal: "cron" });
    assert.ok(s.error, "une coupure doit être dite");
    assert.equal(estErreurTransitoire(s.error, s.status ?? null), true);

    // f. Séances en base illisibles : on s'arrête AVANT d'écrire (sinon : doublons + replanification).
    fauxIntervals({ activities: () => json([RUN]) });
    a = fauxAdmin((op) => (op.table === "workouts" && op.action === "select" && op.filtres.some(([m]) => m === "in")
      ? { error: { message: "upstream connect error", code: null }, status: 503 } : {}));
    r = await syncIntervalsForUser(a.client, OPTS);
    assert.match(r.error ?? "", /illisibles/, "une lecture ratée de l'existant doit arrêter la synchro");
    assert.equal(a.ops.filter((o) => o.table === "workouts" && o.action === "insert").length, 0, "une lecture ratée fait tout réinsérer (doublons)");
    assert.equal(estErreurTransitoire(r.error, r.status ?? null), true, "le passage suivant doit réessayer");

    // g. Synchros croisées : 23505 → mise à jour par identifiant, ni refus ni nouveauté.
    a = fauxAdmin((op) => (op.table === "workouts" && op.action === "insert" ? { error: { code: "23505", message: "duplicate key" } } : {}));
    r = await syncIntervalsForUser(a.client, OPTS);
    assert.equal(r.error, undefined);
    assert.equal(r.synced, 0, "une séance déjà écrite par l'autre passage n'est pas « du neuf »");
    assert.equal(r.failures, undefined, "un croisement n'est pas un refus");
    assert.ok(a.ops.some((o) => o.table === "workouts" && o.action === "update" && o.filtres.some(([m, v]) => m === "eq" && (v as unknown[])[0] === "external_id")));

    // h. Séance sans FC ni GPS (tapis) : aucune valeur inventée.
    fauxIntervals({ activities: () => json([{ id: "i901", type: "Run", name: "Tapis", start_date_local: "2026-12-15T19:00:00", moving_time: 1800 }]) });
    a = fauxAdmin(() => ({}));
    r = await syncIntervalsForUser(a.client, OPTS);
    const ins = a.ops.find((o) => o.table === "workouts" && o.action === "insert")?.payload as Record<string, unknown> | undefined;
    assert.ok(ins, "la séance sans FC ni GPS n'est pas importée");
    for (const k of ["avg_hr", "max_hr", "distance_km", "avg_pace_min_km", "avg_cadence_spm"]) assert.equal(ins![k], null, `${k} inventé pour une séance sans capteur`);

    // i. Bien-être illisible : les séances passent, et c'est dit (refus durable, journalisé).
    fauxIntervals({ activities: () => json([]), wellness: () => new Response("<html/>", { status: 200 }) });
    r = await syncIntervalsForUser(fauxAdmin(() => ({})).client, OPTS);
    assert.equal(r.error, undefined);
    assert.deepEqual(r.failures, ["Bien-être intervals.icu : réponse illisible"], "un bien-être illisible passe pour « aucune mesure »");
    assert.equal(estPassager(causeDuRefus(r.failures![0])), false);
  } finally {
    globalThis.fetch = fetchOriginal;
    _reinitialiserPause();
  }
});

// ── 5 bis. Le ton : l'appli tutoie partout ───────────────────────────────────────
test("les textes français de Sync Montre tutoient (aucun « vous », « votre », « -ez »)", () => {
  const src = readFileSync("src/app/dashboard/sync/syncI18n.tsx", "utf8");
  const lignes = src.split("\n");
  const blocsFr: string[] = [];
  for (const nom of ["export const SY: ", "export const SY_NODES", "export const SY_ETAT"]) {
    const i = lignes.findIndex((l) => l.startsWith(nom));
    assert.ok(i >= 0, `bloc introuvable : ${nom}`);
    const a = lignes.findIndex((l, k) => k > i && l.startsWith("  fr: {"));
    const b = lignes.findIndex((l, k) => k > a && l.startsWith("  en: {"));
    assert.ok(a > i && b > a, `bloc fr introuvable : ${nom}`);
    blocsFr.push(...lignes.slice(a, b));
  }
  // Les VALEURS seulement (les clés et commentaires ne parlent pas au coureur).
  const textes = blocsFr.join("\n").match(/"(?:[^"\\]|\\.)*"|<>[\s\S]*?<\/>/g) ?? [];
  assert.ok(textes.length > 100, "le bloc fr n'est plus lu");
  const vouvoie = textes.filter((t) => /(^|[^\p{L}])(vous|votre|vos|[\p{L}]+ez)(?![\p{L}])/iu.test(t));
  assert.deepEqual(vouvoie, [], "l'appli tutoie : ces textes vouvoient");
  // Le portugais aussi tutoie (« tu », « teu ») : pas de « você », « o seu », « tente » (casse ignorée :
  // « tente novamente » en milieu de phrase passait, 16/12/2026).
  const iPt = lignes.findIndex((l, k) => k > lignes.findIndex((x) => x.startsWith("export const SY_ETAT")) && l.startsWith("  pt: {"));
  const pt = lignes.slice(iPt).join("\n");
  assert.ok(!/(^|[^\p{L}])(você|seu|sua|seus|suas|tente|escolha|recarregue)(?![\p{L}])/iu.test(pt), "le portugais de SY_ETAT vouvoie");
});

// ── 6. La route du navigateur (le code, faute de session dans un test) ─────────
test("la route du navigateur : accord santé, période, coupure, refus classé et journalisé, réponse illisible, 23505", () => {
  const src = code("src/app/api/intervals/sync/route.ts");
  const iAccord = src.indexOf("if (!aConsenti(user.app_metadata)) return echec(\"accord_sante_requis\"");
  assert.ok(iAccord > 0, "la route importe des données de santé sans accord en vigueur");
  assert.ok(iAccord < src.indexOf("fetchIntervals("), "l'accord doit être lu avant d'appeler intervals.icu");
  assert.match(src, /const plage = plageSynchro\(url\.searchParams\);\s*if \(!plage\) return echec\("periode_invalide"/);
  assert.ok(!/parseInt\(/.test(src), "`days=abc` refait tomber la route");
  assert.match(src, /try \{\s*\[activitiesRes, wellnessRes\] = await Promise\.all\(\[lireIcu\("activities"\), lireIcu\("wellness"\)\]\);\s*\} catch \(e\) \{[\s\S]{0,300}if \(estCoupureReseau\(e\)\) \{[\s\S]{0,120}return echec\("injoignable", [^;]*, 503\);\s*\}\s*await journaliserEchecUneFois\(null, \{\s*source: "synchro", userId: user\.id, url: "\/api\/intervals\/sync",[\s\S]{0,200}\}\);\s*return echec\("serveur", [^;]*, 500\);/, "une exception qui n'est pas une coupure passe pour « injoignable », sans journal");
  assert.match(src, /const \{ code, passager \} = classerRefusIntervals\(activitiesRes\.status\);\s*if \(!passager\) \{\s*await journaliserEchecUneFois\(/, "un refus durable d'intervals.icu n'atteint pas error_logs");
  assert.ok(!/detail:/.test(src), "le corps brut d'intervals.icu repart à l'écran");
  assert.ok(!/activitiesRes\.json\(\)|wellnessRes\.json\(\)/.test(src), "`res.json()` refait tomber la route sur une page HTML");
  assert.match(src, /const lues = await lireListe<IntervalsActivity>\(activitiesRes\);\s*if \(!lues\) \{\s*await journaliserEchecUneFois\(/);
  assert.match(src, /if \(e2\?\.code === "23505" && p\.external_id\) \{[\s\S]{0,200}\.update\(p\)\s*\.eq\("user_id", user\.id\)\.eq\("external_id", String\(p\.external_id\)\)\.select\("id"\);\s*if \(!eDejaLa && \(majDejaLa\?\.length \?\? 0\) > 0\) \{ freshWorkouts--; synced\.workouts\+\+; continue; \}\s*e2 = eDejaLa \?\? \{/, "deux synchros croisées : une mise à jour qui ne touche aucune ligne compte pour synchronisée");
  for (const c of ["eProfil", "repli.error"]) assert.match(src, new RegExp(`if \\(${c.replace(".", "\\.")}\\) return NextResponse\\.json\\([^\\n]*status: 503`), `${c} : la page ne lit plus « base illisible » (503)`);
});

test("la synchro serveur lit l'erreur de l'existant et ne parse plus à l'aveugle", () => {
  const src = code("src/lib/intervals/syncUser.ts");
  assert.match(src, /if \(lu\.error\) return \{ synced: 0, error:/);
  assert.ok(!/activitiesRes\.json\(\)|wellnessRes\.json\(\)/.test(src));
});

test("les données de la page : une panne n'est pas « aucune activité », et l'accord santé est exigé", () => {
  const src = code("src/app/api/intervals/data/route.ts");
  assert.match(src, /\.limit\(Math\.min\(days \* 3, 2000\)\);\s*if \(error\) return illisible\(\);/);
  assert.match(src, /if \(hrvRes\.error \|\| sleepRes\.error\) return illisible\(\);/);
  assert.match(src, /if \(!aConsenti\(user\.app_metadata\)\) return NextResponse\.json\(/);
  assert.ok(!/parseInt\(/.test(src));
});

test("le statut dit quand la dernière séance est arrivée, et « illisible » n'est pas « aucune »", () => {
  const src = code("src/app/api/intervals/status/route.ts");
  assert.match(src, /derniereSeance = eDerniere \? "illisible" : d\?\.created_at \?/);
  assert.match(src, /derniereSeance, premierImport \}\)/);
});

// ── 7. La page ────────────────────────────────────────────────────────────────
test("la page : double clic verrouillé, réponse HTML lue, cause traduite, panne dite, déconnexion vérifiée", () => {
  const src = code("src/app/dashboard/sync/page.tsx");
  assert.match(src, /async function handleSync\(\) \{\s*if \(syncEnCours\.current\) return;\s*syncEnCours\.current = true;/, "un double clic relance deux synchronisations");
  assert.match(src, /finally \{\s*syncEnCours\.current = false;/, "le verrou ne se libère plus");
  assert.match(src, /const data = await res\.json\(\)\.catch\(\(\) => null\);\s*if \(!res\.ok \|\| !data\) \{ echecSync = codeDeReponse\(res\.status, data\); break; \}/);
  assert.ok(!/data\??\.error(?!s)/.test(src), "le message français de la route repart à l'écran");
  assert.ok(!/String\(e\)\.replace/.test(src), "une exception brute repart à l'écran");
  assert.match(src, /<p>\{e\[`err\.\$\{syncError\}`\]\}<\/p>/);
  assert.match(src, /const action = actionPour\(syncError\);/, "un échec s'affiche sans dire quoi faire");
  assert.match(src, /if \(actRes\.ok\) \{[^\n]*\} else panne = true;/, "une panne de lecture s'affiche « aucune activité »");
  assert.match(src, /activities\.length === 0 && donneesIllisibles \? null :/);
  assert.match(src, /const ok = await fetch\("\/api\/intervals\/credentials", \{ method: "DELETE" \}\)\.then\(r => r\.ok\)\.catch\(\(\) => false\);\s*if \(!ok\) \{ setDisconnectEchec\(true\); return; \}/, "« déconnecté » s'affiche alors que la montre reste reliée");
  assert.match(src, /\.catch\(\(\) => setCredsIllisibles\(true\)\)/);
  assert.match(src, /configured === false && \(\s*<div[\s\S]{0,300}e\["nc\.title"\]/, "sans montre, la page ne dit pas quoi faire");
  // 375 px : les métriques secondaires d'une ligne d'activité se replient.
  assert.match(src, /\{act\.tss && \(\s*<div className="hidden text-center sm:block">/);
  // 375 px, mesuré dans un navigateur le 16/12/2026 : la barre d'onglets débordait de 7 px (fr) à
  // 65 px (de). Trois colonnes égales sous `sm`.
  assert.match(src, /<div className="grid w-full grid-cols-3 gap-1 [^"]*sm:flex sm:w-fit">/, "la barre d'onglets déborde de nouveau à 375 px");
});

test("l'import GPX : cause traduite, accord santé, aucun message brut de la base", () => {
  const route = code("src/app/api/intervals/import-gpx/route.ts");
  assert.match(route, /if \(!aConsenti\(user\.app_metadata\)\) return NextResponse\.json\(/);
  assert.ok(!/error: error\.message/.test(route), "le message brut de la base repart à l'écran");
  for (const l of route.split("\n").filter((x) => /NextResponse\.json\(\{ error:/.test(x))) assert.match(l, /code: "/, `réponse sans cause traduisible : ${l.trim().slice(0, 80)}`);
  assert.match(route, /if \(error\) \{[\s\S]{0,300}await journaliserEchec\(null, \{ source: "import-gpx"/, "un refus de la base n'atteint pas error_logs");
  for (const c of ["sans_fichier", "format", "invalide", "sans_points", "sans_heures", "illisible", "deja", "refus"]) {
    assert.ok(route.includes(`code: "${c}"`), `cause ${c} absente de la route`);
    for (const lang of ["fr", "en", "de", "es", "pt"] as const) assert.ok((SY_ETAT[lang] as Record<string, string>)[`gpx.${c}`], `${lang} : gpx.${c} manque`);
  }
  const page = code("src/app/dashboard/sync/page.tsx");
  assert.match(page, /const cle = `gpx\.\$\{String\(data\?\.code \?\? ""\)\}`/);
});

// ── 8. Constats sur pacevo.fr (16/12/2026) : faux état vide, ISO brut, point décimal ──
test("les nombres et les dates de la liste sont dans la langue du coureur", () => {
  assert.equal(avecUnite(9, "cm", "fr", 1), `9,0${ESPACE_UNITE}cm`, "« 9.0cm » en français");
  assert.equal(avecUnite(9, "cm", "en", 1), `9.0${ESPACE_UNITE}cm`);
  assert.equal(nombre(10.45, "fr", 1), "10,5");
  assert.equal(nombre(10, "de", 1), "10,0");
  assert.equal(nombre(1234, "fr"), "1\u202f234");
  assert.equal(nombre(null, "fr", 1), "—", "une mesure absente n'est pas zéro");
  assert.equal(avecUnite(undefined, "cm", "fr", 1), "—", "« — cm » : une unité sans mesure");
  assert.equal(nombre(Number.NaN, "fr"), "—");
  assert.equal(formatDateCivile("2026-12-15", "fr", { weekday: "short", day: "numeric", month: "short" }), "mar. 15 déc.");
  const page = code("src/app/dashboard/sync/page.tsx");
  assert.ok(!/\.toFixed\(/.test(page), "un `toFixed` réécrit le point décimal en français");
  assert.ok(!/\{act\.date\}/.test(page), "la date ISO brute « 2026-12-15 » repart à l'écran");
  assert.match(page, /formatDateCivile\(act\.date, lang,/);
  assert.match(page, /formatDateCivile\(w\.date, lang,/);
});

test("pendant le premier chargement, la page ne dit pas « aucune activité »", () => {
  const page = code("src/app/dashboard/sync/page.tsx");
  assert.match(page, /const \[loadingData, setLoadingData\] = useState\(true\);/, "faux état vide pendant 3 à 8 s");
  assert.equal([...page.matchAll(/\{loadingData \? \(\s*<div aria-busy="true"/g)].length, 2, "un onglet n'a plus son squelette");
});

test("AutoSync dit un accès retiré, une fois par visite, dans les deux chemins", () => {
  const src = code("src/components/AutoSync.tsx");
  assert.match(src, /if \(j\?\.code !== "acces_retire" \|\| stopped\) return;/);
  assert.match(src, /if \(sessionStorage\.getItem\(CLE_ACCES_SIGNALE\)\) return;/, "le bandeau reviendrait toutes les 2 minutes");
  assert.match(src, /if \(!r\.ok\) await signalerSiAccesRetire\(r\);/, "premier import : accès retiré muet");
  assert.match(src, /if \(!reponse\.ok\) \{ await signalerSiAccesRetire\(reponse\); return; \}/, "synchro périodique : accès retiré muet");
});

Promise.all(enAttente).then(() => {
  console.log(`\n${passed} test(s) passé(s), ${fails.length} échec(s)`);
  if (fails.length) { for (const f of fails) console.log("  ✗ " + f); process.exit(1); }
});
