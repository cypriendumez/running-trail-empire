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
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { GestesMontre } from "../src/components/intervals/GestesMontre";
import { marqueDe } from "../src/app/onboarding/marquesMontre";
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
import { SY, SY_ETAT } from "../src/app/dashboard/sync/syncI18n";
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
  for (const nom of ["export const SY: ", "export const SY_ETAT"]) {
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
  assert.match(src, /if \(e2\?\.code === "23505" && p\.external_id\) \{[\s\S]{0,200}\.update\(sansVides\(p\)\)\s*\.eq\("user_id", user\.id\)\.eq\("external_id", String\(p\.external_id\)\)\.select\("id"\);\s*if \(!eDejaLa && \(majDejaLa\?\.length \?\? 0\) > 0\) \{ freshWorkouts--; synced\.workouts\+\+; continue; \}\s*e2 = eDejaLa \?\? \{/, "deux synchros croisées : une mise à jour qui ne touche aucune ligne compte pour synchronisée");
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
  assert.match(src, /derniereSeance, premierImport, envoiCompris/);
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
  // 25/12/2026 : plus un bandeau dont le bouton changeait d'onglet, mais la carte qui PORTE le bouton d'autorisation.
  assert.match(src, /\{aAutoriser && \(\s*<CarteAutoriser lang=\{lang\} bouton=\{oauth\} indispo=\{d\["oa\.indispo"\]\}\s*replie=/, "sans montre, la page ne dit pas quoi faire");
  assert.match(code("src/components/intervals/CarteAutoriser.tsx"), /<a href="\/api\/intervals\/oauth\/start\?retour=sync" className="btn-brand /, "la carte « Relie ta montre » n'a plus son bouton");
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

// ── 7 bis. Sync Montre refaite avec Cyprien (25/12/2026) ─────────────────────────
// Un nouveau coureur voyait « Intervals.icu connecté » en vert sans aucune montre, une barre de période grisée,
// trois onglets vides, et le bouton pour relier sa montre caché derrière un onglet « Configuration ».
/** Les conditions d'affichage, EXÉCUTÉES telles que la page les écrit (pas une copie, pas un simple grep). */
type Vue = { aAutoriser: boolean; montreVue: boolean; pastille: string; boutonDansOnglet: boolean; barreVisible: boolean; ongletsVisibles: boolean; ongletVu: string; cacherPolar: boolean; cacherGarmin: boolean; cacherHammerhead: boolean; cacherWahoo: boolean; carteMontre: boolean };
function vuePour(p: { configured: boolean | null; polar: string | null; derniereSeance?: unknown; activites?: number; activeTab?: string; retourPolar?: boolean; statutIllisible?: boolean; ancien?: boolean; periodeChangee?: boolean; acces?: boolean; garmin?: string | null; hammerhead?: string | null; wahoo?: string | null; retourWahoo?: boolean }): Vue {
  const src = code("src/app/dashboard/sync/page.tsx");
  const noms = ["directe", "reliee", "liaisonIllisible", "directSeul", "carteMontre", "aAutoriser", "seanceRecue", "montreVue", "pastille", "aDesDonnees", "barreVisible", "ongletsVisibles", "ongletVu", "sansCarteDirecte", "cacherPolar", "cacherGarmin", "cacherHammerhead", "cacherWahoo", "boutonDansOnglet"];
  const lignes = noms.map((n) => {
    const m = src.match(new RegExp(`^  const ${n}(?:: boolean \\| null)? = [^;]*;`, "m"));
    assert.ok(m, `la page n'a plus la condition « ${n} »`);
    return m[0].replace(": boolean | null", "");
  });
  const f = new Function("configured", "polar", "derniereSeance", "activities", "wellness", "ancien", "periodeChangee", "activeTab", "retourPolar", "statutIllisible", "accesActivites", "oauth", "garmin", "hammerhead", "wahoo", "retourGarmin", "retourHammerhead", "retourWahoo",
    `${lignes.join("\n")}\nreturn { ${noms.join(", ")} };`);
  return f(p.configured, p.polar, p.derniereSeance, Array(p.activites ?? 0).fill({}), [], p.ancien ?? false, p.periodeChangee ?? false, p.activeTab ?? "activities", p.retourPolar ?? false, p.statutIllisible ?? false, p.acces ?? true, true,
    p.garmin === undefined ? "non" : p.garmin, p.hammerhead === undefined ? "non" : p.hammerhead, p.wahoo === undefined ? "non" : p.wahoo, false, false, p.retourWahoo ?? false) as Vue;
}
const SEANCE = { recueLe: "2026-12-24T08:00:00Z", date: "2026-12-24" };

test("Sync Montre : chaque situation montre son geste, et rien d'autre", () => {
  // Rien de relié : la carte d'autorisation seule. Ni barre de période, ni onglets vides.
  const neuf = vuePour({ configured: false, polar: "non", activeTab: "setup" });
  assert.deepEqual([neuf.aAutoriser, neuf.barreVisible, neuf.ongletsVisibles, neuf.montreVue], [true, false, false, false]);
  assert.equal(neuf.ongletVu, "activities", "un onglet mémorisé s'affiche alors que les onglets sont masqués");
  // Polar en panne : la carte RESTE (sinon plus aucun bouton). Polar pas encore lu : on attend.
  assert.equal(vuePour({ configured: false, polar: "illisible" }).aAutoriser, true, "une panne de Polar cache le bouton pour relier sa montre");
  assert.equal(vuePour({ configured: false, polar: null }).aAutoriser, false, "la carte clignote avant que Polar ait répondu");
  assert.equal(vuePour({ configured: null, polar: "non" }).aAutoriser, false, "la carte s'affiche avant de savoir si la montre est reliée");
  // Autorisé, aucune séance : la carte de la marque, pas encore « reliée », pas de barre.
  const attente = vuePour({ configured: true, polar: "non", derniereSeance: null });
  assert.deepEqual([attente.carteMontre, attente.aAutoriser, attente.montreVue, attente.barreVisible], [true, false, false, false], "« reliée » s'affiche sans aucune séance reçue");
  assert.equal(attente.cacherPolar, true, "« ta montre est déjà reliée » (carte Polar) s'affiche sous « Relie ta Garmin »");
  // Date de la dernière séance illisible, ou pas encore lue : on ne l'affirme pas.
  assert.equal(vuePour({ configured: true, polar: "non", derniereSeance: "illisible" }).montreVue, false);
  assert.equal(vuePour({ configured: true, polar: "non" }).montreVue, false);
  // Une séance reçue : tout s'affiche.
  const reliee = vuePour({ configured: true, polar: "non", derniereSeance: SEANCE, activeTab: "setup" });
  assert.deepEqual([reliee.montreVue, reliee.barreVisible, reliee.ongletsVisibles, reliee.ongletVu, reliee.aAutoriser], [true, true, true, "setup", false]);
  // Polar seul : relié, sans la barre d'intervals.icu ; sa carte n'est jamais masquée.
  const polar = vuePour({ configured: false, polar: "reliee" });
  assert.deepEqual([polar.montreVue, polar.aAutoriser, polar.barreVisible, polar.ongletsVisibles, polar.cacherPolar], [true, false, false, true, false]);
  assert.equal(vuePour({ configured: true, polar: "reliee", derniereSeance: SEANCE }).cacherPolar, false, "relié aux deux : on ne peut plus retirer l'accès Polar");
  assert.equal(vuePour({ configured: true, polar: "non", derniereSeance: SEANCE, retourPolar: true }).cacherPolar, false, "un refus de Polar n'est plus annoncé");
  // Montre détachée, ou GPX importé : ses données et sa période restent accessibles, avec la carte.
  const detachee = vuePour({ configured: false, polar: "non", activites: 3 });
  assert.deepEqual([detachee.aAutoriser, detachee.barreVisible, detachee.ongletsVisibles], [true, true, true]);
  assert.equal(vuePour({ configured: false, polar: "non", periodeChangee: true }).barreVisible, true, "choisir une période vide fait disparaître la barre : impossible d'en revenir");
  // Ses dernières sorties ont plus de 30 jours : la barre et les onglets restent (relecture du 25/12/2026).
  for (const configured of [false, true]) {
    const v = vuePour({ configured, polar: "non", derniereSeance: null, ancien: true });
    assert.deepEqual([v.barreVisible, v.ongletsVisibles], [true, true], "un historique hors période devient inaccessible");
  }
});

test("Sync Montre : la pastille, dans chaque situation, pannes comprises", () => {
  const p = (configured: boolean | null, polar: string | null, derniereSeance?: unknown, statutIllisible = false) => vuePour({ configured, polar, derniereSeance, statutIllisible });
  assert.equal(p(null, null).pastille, "verif");
  assert.equal(p(null, "non", undefined, true).pastille, "illisible");
  assert.equal(p(false, "illisible").pastille, "illisible", "« non reliée » affirmé alors que Polar n'a pas pu être lu");
  assert.equal(p(false, "non").pastille, "nonReliee");
  assert.equal(p(true, "non", null).pastille, "autorise");
  assert.equal(p(true, "non", "illisible").pastille, "autorise");
  assert.equal(p(true, "non", SEANCE).pastille, "reliee");
  // Polar relié : dit avant même qu'intervals.icu réponde, et quand son statut est en panne.
  for (const v of [p(null, "reliee"), p(null, "reliee", undefined, true), p(false, "reliee"), p(true, "reliee", null)]) assert.deepEqual([v.pastille, v.montreVue], ["polar", true], "« Montre non reliée » à un coureur relié à Polar");
  assert.equal(p(true, "reliee", SEANCE).pastille, "reliee");
  // La carte Polar n'apparaît pas pour disparaître ; une panne d'intervals.icu ne la cache pas.
  assert.equal(p(null, "non").cacherPolar, true);
  assert.equal(p(null, "non", undefined, true).cacherPolar, false);
  const src = code("src/app/dashboard/sync/page.tsx");
  assert.match(src, /\{pastille === "illisible" \? d\["st\.illisible"\] : pastille === "verif" \? d\["st\.checking"\]\s*: pastille === "garmin" \? \(GARMIN_I18N\[lang\] \?\? GARMIN_I18N\.fr\)\.reliee\s*: pastille === "polar" \? \(POLAR_I18N\[lang\] \?\? POLAR_I18N\.fr\)\.reliee\s*: pastille === "hammerhead" \? \(HAMMERHEAD_I18N\[lang\] \?\? HAMMERHEAD_I18N\.fr\)\.reliee\s*: pastille === "wahoo" \? \(WAHOO_I18N\[lang\] \?\? WAHOO_I18N\.fr\)\.reliee\s*: pastille === "reliee" \? e\["st\.reliee"\] : pastille === "autorise" \? e\["st\.autorise"\] : pastille === "coupee" \? e\["st\.coupee"\] : appleVue \? \(carnet === "healthConnect" \? HEALTH_CONNECT_I18N\[lang\] \?\? HEALTH_CONNECT_I18N\.fr : APPLE_SANTE_I18N\[lang\] \?\? APPLE_SANTE_I18N\.fr\)\.reliee : e\["st\.nonReliee"\]\}/);
  // Apple Santé ne remplace QUE « Montre non reliée » : jamais une panne, un accès coupé ou une montre reliée.
  assert.match(src, /const appleVue = appleSante && pastille === "nonReliee";/);
});

test("Sync Montre : Garmin relié en direct vaut une montre ; un compteur de vélo, non", () => {
  const v = (o: object) => vuePour({ configured: false, polar: "non", ...o });
  const g = v({ garmin: "reliee" });
  assert.deepEqual([g.pastille, g.montreVue, g.aAutoriser, g.barreVisible, g.ongletsVisibles, g.cacherGarmin, g.boutonDansOnglet], ["garmin", true, false, false, true, false, true], "« Montre non reliée » à un coureur relié à Garmin");
  assert.equal(v({ garmin: null }).aAutoriser, false, "la carte clignote avant que Garmin ait répondu");
  assert.deepEqual([v({ garmin: "illisible" }).aAutoriser, v({ garmin: "illisible" }).pastille], [true, "illisible"], "une panne de Garmin cache le bouton, ou se lit « non reliée »");
  // Accès coupé ou séances non partagées : jamais de vert, et la carte qui permet de relier à nouveau reste.
  const k = v({ garmin: "coupee" });
  assert.deepEqual([k.pastille, k.montreVue, k.aAutoriser, k.cacherGarmin], ["coupee", false, false, false], "« Compte Garmin relié » en vert alors que Garmin refuse l'accès");
  assert.equal(vuePour({ configured: true, polar: "non", derniereSeance: SEANCE, garmin: "coupee" }).cacherGarmin, false);
  for (const x of ["hammerhead", "wahoo"]) { const c = v({ [x]: "coupee" }); assert.deepEqual([c.pastille, c.montreVue, c.aAutoriser], ["coupee", false, true], x); }
  assert.deepEqual([v({ garmin: "libre" }).pastille, v({ garmin: "libre" }).aAutoriser], ["nonReliee", true]);
  assert.match(code("src/components/garmin/CarteGarmin.tsx"), /s\.accesPerdu \|\| s\.seances === false \? "coupee" : "reliee"/);
  for (const X of ["hammerhead/CarteHammerhead", "wahoo/CarteWahoo"]) assert.match(code(`src/components/${X}.tsx`), /s\.accesPerdu \? "coupee" : "reliee"/, X);
  // Des tuiles (26/12/2026) : les marques reliées en direct d'abord, les autres montres dans une tuile qui OUVRE la carte
  // entière. Un avis ou un refus à lire ne se cache jamais dans la tuile fermée.
  const pg = code("src/app/dashboard/sync/page.tsx");
  assert.ok(pg.indexOf("<CarteGarmin ") > 0 && pg.indexOf("<CarteGarmin ") < pg.indexOf("<CartePolar ") && pg.indexOf("<CartePolar ") < pg.indexOf("<CarteAutoriser "));
  assert.match(pg, /replie=\{oauth && \(garmin === "libre" \|\| appleSante\) && !retourOAuth && !credsIllisibles && !existingCreds\?\.detacheeLe && !existingCreds\?\.coupee\}/);
  assert.match(pg, /<div className=\{cacherPolar && cacherGarmin && cacherHammerhead && cacherWahoo \? \"hidden\" : \"grid /);
  const autre = code("src/components/intervals/CarteAutoriser.tsx");
  assert.match(autre, /if \(replie && !ouverte && \(memeAppli \|\| !dansAppli\)\) return \(/); assert.match(autre, /onClick=\{\(\) => setOuverte\(true\)\}/);
  assert.match(autre, /if \(ouverte\) titre\.current\?\.focus\(\)/, "le focus se perd à l'ouverture");
  // Compte gratuit : rien ne part sur la montre, le chemin intervals.icu ne le promet pas non plus.
  assert.match(code("src/app/api/intervals/status/route.ts"), /envoiCompris: profilPeut\(profile, "plan"\)/);
  assert.match(pg, /setEnvoiCompris\(d\.envoiCompris !== false\)/);
  const gestes = (o: object) => renderToStaticMarkup(createElement(GestesMontre, { tr: (k: string) => k, m: marqueDe("suunto")!, onPartir: () => {}, onFait: () => {}, ...o }));
  assert.ok(gestes({}).includes("w1Perm4")); const gratuit = gestes({ sansEnvoi: "RESERVE" }); assert.ok(!gratuit.includes("w1Perm4") && gratuit.includes("RESERVE") && gratuit.includes("w1Perm1"));
  // L'Apple Watch a ses propres gestes : son intro et son troisième réglage parlaient encore d'envoi (relecture du 26/12/2026).
  const pomme = (o: object) => gestes({ m: marqueDe("apple")!, ...o });
  assert.ok(pomme({}).includes("mApple3") && !pomme({}).includes("mAppleIntroSans"));
  const pg0 = pomme({ sansEnvoi: "RESERVE" }); assert.ok(!pg0.includes("mApple3") && pg0.includes("mAppleIntroSans") && pg0.includes("RESERVE") && pg0.includes("mApple2"));
  assert.match(pg, /const sansEnvoi = envoiCompris \? undefined : /); assert.match(pg, /\{sansEnvoi && <p [^>]*>\{sansEnvoi\}<\/p>\}/); assert.match(pg, /<CarteAutoriser [^>]*sansEnvoi=\{sansEnvoi\}/);
  assert.match(autre, /\{sansEnvoi && <p [^>]*>\{sansEnvoi\}<\/p>\}/);
  const cr = code("src/components/intervals/CarteRelierMontre.tsx");
  assert.match(cr, /lue\.envoi === true && envoiCompris \?/); assert.match(cr, /\{envoiCompris && lue\.manque\.includes\("envoi"\)/); assert.match(cr, /\{envoiCompris && lue\.manque\.includes\("accordEnvoi"\)/); assert.match(cr, /sansEnvoi=\{envoiCompris \? undefined :/);
  // Un Karoo ou un ELEMNT n'est pas sa montre : le compte se dit relié, le bouton pour la montre reste.
  for (const x of ["hammerhead", "wahoo"]) { const c = v({ [x]: "reliee" }); assert.deepEqual([c.pastille, c.montreVue, c.aAutoriser], [x, false, true], x); }
  // Relié à intervals.icu : les cartes directes s'effacent, sauf reliées (sinon plus moyen de retirer l'accès) ou au retour.
  const i = (o: object) => vuePour({ configured: true, polar: "non", derniereSeance: SEANCE, ...o });
  assert.deepEqual([i({}).cacherGarmin, i({}).cacherHammerhead, i({}).cacherWahoo], [true, true, true]);
  assert.deepEqual([i({ garmin: "reliee" }).cacherGarmin, i({ hammerhead: "reliee" }).cacherHammerhead, i({ wahoo: "reliee" }).cacherWahoo, i({ retourWahoo: true }).cacherWahoo], [false, false, false, false]);
  const src = code("src/app/dashboard/sync/page.tsx");
  for (const [x, X] of [["garmin", "Garmin"], ["hammerhead", "Hammerhead"], ["wahoo", "Wahoo"]]) {
    assert.match(src, new RegExp(`<div key=\\{\`${x}-\\$\\{deconnexions\\}\`\\} hidden=\\{cacher${X}\\}[^>]*>\\s*<Carte${X} lang=\\{lang\\} onEtat=\\{set${X}\\} />`), `la carte ${X} n'est pas sur la page`);
    assert.match(src, new RegExp(`if \\(q\\.has\\("${x}"\\)\\) setRetour${X}\\(true\\);`), `le retour de ${X} est masqué`);
  }
});

test("Sync Montre : un refus mène toujours à un bouton, et les avis restent lisibles", () => {
  const src = code("src/app/dashboard/sync/page.tsx");
  // Déjà relié, ou Polar seul : la carte du haut n'est pas là, « ci-dessous » serait faux.
  assert.deepEqual([vuePour({ configured: true, polar: "non", derniereSeance: SEANCE }).boutonDansOnglet, vuePour({ configured: false, polar: "reliee" }).boutonDansOnglet, vuePour({ configured: false, polar: "non" }).boutonDansOnglet], [true, true, false]);
  assert.match(src, /boutonDansOnglet \? \(\s*<>\s*\{configured === true && <p [^>]*>\{e\["ret\.garde"\]\}<\/p>\}\s*<button type="button" onClick=\{\(\) => \{ setActiveTab\("setup"\); setAllerAutoriser\(\(n\) => n \+ 1\); \}\}/, "refus d'une nouvelle autorisation : plus aucun bouton à l'écran");
  assert.match(src, /\) : aAutoriser && oauth \? <p [^>]*>\{d\["ret\.retry"\]\}<\/p> : null/, "« le bouton ci-dessous » se dit sans bouton");
  assert.match(src, /\{directSeul && avisLiaison\}/, "relié à Polar : la clé coupée ou la montre détachée ne s'expliquent plus nulle part");
  assert.match(src, /<div key=\{deconnexions\} hidden=\{cacherPolar\}/, "après « Déconnecter », la carte Polar dit encore « déjà reliée »");
  assert.match(src, /setDeconnexions\(\(n\) => n \+ 1\);\s*checkStatus\(\);/);
  // La liste vide se lit AUSSI sous « Ta COROS est reliée » : elle ne dit jamais que la montre reste à relier.
  for (const l of ["fr", "en", "de", "es", "pt"] as const) assert.doesNotMatch(SY[l]["act.emptyNoWatch"], /reliée|linked|connected|verbunden|conectad|vinculad|ligad/i, `${l} : la liste vide contredit la carte`);
  // Case « activités » décochée : pas de cadre blanc vide.
  assert.match(src, /\{configured === true && !carteMontre && \(derniereSeance != null \|\| accesActivites\) && \(\s*<div role="status"/, "un cadre vide s'affiche");
  assert.match(src, /if \(loadingData \|\| \(configured === null && !statutIllisible\) \|\| /, "statut en panne : l'ancien historique n'est plus cherché");
  // L'historique ancien : lu sur la plus longue période de la barre, et une panne ne le cache pas.
  assert.match(src, /fetch\("\/api\/intervals\/data\?type=activities&days=730"\)/);
  assert.match(src, /\.catch\(\(\) => \{ if \(vivant\) setAncien\(true\); \}\);/);
  assert.match(src, /setAncien\(true\);\s*loadData\(\);/, "un vieux GPX importé n'apparaît nulle part");
  assert.match(src, /setDays\(n\); setPeriodeChangee\(true\);/);
  assert.match(src, /\{accesActivites && <p [^>]*>\{e\["st\.auto"\]\}<\/p>\}/, "accès aux activités décoché : l'écran promet encore des séances");
  assert.match(code("src/app/api/intervals/status/route.ts"), /\.not\("external_id", "like", "gpx:%"\)\s*\.order\("created_at"/, "un GPX déposé à la main fait dire « Montre reliée »");
  assert.doesNotMatch(readFileSync("src/data/helpKb.ts", "utf8").split("\n").find((l) => l.includes('path: "/dashboard/sync"')) ?? "", /guide pas à pas/, "l'assistant annonce un guide supprimé");
});

test("Sync Montre : l'état et l'onglet « Ma montre » disent ce qui est, en mots", () => {
  const src = code("src/app/dashboard/sync/page.tsx");
  assert.match(src, /\(reliee !== null && montreVue\) \|\| appleVue \? "border-emerald-200/, "la pastille est verte sans montre");
  assert.doesNotMatch(src, /animate-ping|(?:bg|text|border)-red-\d+[^"]*"[^\n]*st\.nonReliee/, "la pastille clignote, ou passe au rouge pour qui a remis à plus tard");
  // « Déconnecter » s'écrit : une corbeille sans texte ne se devinait pas. Et la carte dit ce qui reste.
  assert.match(src, /<button type="button" onClick=\{handleDeleteCredentials\} className="btn-secondary mt-4">\{d\["disconnect"\]\}<\/button>/);
  assert.doesNotMatch(src, /Trash2/);
  // Une erreur « relie de nouveau » amène au bloc qui porte le bouton.
  assert.match(src, /setActiveTab\("setup"\); setAllerAutoriser\(\(n\) => n \+ 1\);/);
  assert.match(src, /<section ref=\{cibleAutoriser\}/);
  // Sans montre, la liste vide n'accuse pas la période.
  assert.match(src, /\{\(aAutoriser \|\| carteMontre\) && !appleSante && !aDesDonnees \? d\["act\.emptyNoWatch"\] : d\["act\.empty"\]\}/);
  // Un retour de l'autorisation (refus, case décochée) se lit AVANT la carte, pas sous la barre.
  assert.ok(src.indexOf("{retourOAuth && ") > 0 && src.indexOf("{retourOAuth && ") < src.indexOf("{aAutoriser && ("), "le refus se lit sous la carte");
});

test("Sync Montre : les textes, dans les cinq langues", () => {
  const cles = ["sub", "tab.setup", "act.emptyNoWatch", "act.empty", "well.empty", "connected.title", "cf.delete", "ra.desc", "autre.title", "autre.desc", "autre.cta", "dev.phrase", "priv.lien", "disconnect", "oa.indispo"];
  const etats = ["st.reliee", "ret.garde", "st.autorise", "st.nonReliee"];
  for (const l of ["fr", "en", "de", "es", "pt"] as const) {
    const sy = SY[l] as Record<string, string>, et = SY_ETAT[l] as Record<string, string>;
    for (const k of cles) {
      assert.ok(sy[k]?.length > 3, `${l} : « ${k} » manque`);
      if (l !== "fr") assert.notEqual(sy[k], (SY.fr as Record<string, string>)[k], `${l} : « ${k} » est resté en français`);
    }
    for (const k of etats) {
      assert.ok(et[k]?.length > 3, `${l} : « ${k} » manque`);
      if (l !== "fr") assert.notEqual(et[k], (SY_ETAT.fr as Record<string, string>)[k], `${l} : « ${k} » est resté en français`);
    }
    for (const [k, v] of Object.entries({ ...sy, ...et })) {
      assert.ok(!/[—–]/.test(v), `${l}.${k} : tiret long`);
      // Le service s'écrit « intervals.icu ». Seule son app iPhone porte une majuscule (« Intervals.icu Companion »).
      assert.ok(!/Intervals\.icu(?! Companion)/.test(v), `${l}.${k} : « Intervals.icu »`);
      assert.ok(!/Supabase/i.test(v), `${l}.${k} : nom d'un prestataire technique`);
    }
  }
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
