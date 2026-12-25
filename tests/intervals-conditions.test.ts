/**
 * CONDITIONS D'API D'INTERVALS.ICU EN VIGUEUR LE 31/12/2026 (https://www.intervals.icu/api-terms/).
 *
 * Message de David (intervals.icu) reçu le 02/12/2026. Ce qui est garanti ici :
 *  · OAuth seulement (clauses 3.1 et 8.2) : aucune route, aucun écran ne recueille de clé API ;
 *  · un 429 met en pause les appels, pour le délai de `Retry-After` (annexe 1, points 3 et 4),
 *    et le cron n'enchaîne plus les coureurs suivants ;
 *  · avant « Autoriser Pacevo », chaque portée demandée est expliquée, IA comprise (clause 5.2),
 *    dans les cinq langues ;
 *  · la politique de confidentialité ne dit plus que les séances Strava arrivent par intervals.icu
 *    (annexe 1, point 5 : elles sont exclues de l'API).
 *
 *   npx tsx tests/intervals-conditions.test.ts
 */
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { PORTEES } from "../src/lib/intervals/oauth";
import { TEXTES_DONNEES_DEMANDEES } from "../src/lib/intervals/donneesDemandeesI18n";
import { causeDuRefus, estPassager } from "../src/lib/intervals/refusSynchro";
import { pushIntervalsWorkout, supprimerIntervalsWorkout } from "../src/lib/watch/intervals";
import { echecMontrePassager } from "../src/lib/ai/autoCoach";
import { cleApiCoupee, DATE_FIN_CLES_API, enteteIntervals, _figerJourCoupure } from "../src/lib/intervals/auth";
import { identifiantsDe, identifiantsDePaire } from "../src/lib/intervals/identifiants";
import { delaiRetryAfter, enteteCleCoupee, estCoupureReseau, fetchIntervals, noterReponse, pauseRestante, _reinitialiserPause, PAUSE_MAX_S, PAUSE_PAR_DEFAUT_S } from "../src/lib/intervals/limite";

let passed = 0; const fails: string[] = [];
async function test(nom: string, fn: () => void | Promise<void>) {
  try { await fn(); passed++; console.log(`  OK ${nom}`); }
  catch (e) { fails.push(`${nom} — ${(e as Error).message}`); console.log(`  ✗ ${nom}`); }
}
// Commentaires retirés SANS couper sur `://`.
const code = (f: string) => readFileSync(f, "utf8").replace(/\/\*[\s\S]*?\*\//g, "")
  .split("\n").map((l) => l.replace(/(^|[^:])\/\/.*$/, "$1")).join("\n");
function fichiers(dir: string, out: string[] = []): string[] {
  for (const nom of readdirSync(dir)) {
    const c = join(dir, nom);
    if (statSync(c).isDirectory()) fichiers(c, out);
    else if (/\.tsx?$/.test(nom)) out.push(c);
  }
  return out;
}
const reponse = (status: number, retryAfter?: string) => ({ status, headers: { get: (n: string) => (n.toLowerCase() === "retry-after" ? retryAfter ?? null : null) } });

// Les clés de démonstration (« k »…) partent en « Basic » : sans ce jour figé, ces tests
// rougiraient seuls le 31/12/2026, jour de coupure des clés. Les tests de la coupure passent
// leur propre jour.
_figerJourCoupure("2026-12-30");

void (async () => {

console.log("\nOAUTH SEULEMENT — plus aucune clé API recueillie");

await test("la route refuse toute clé collée, sans rien enregistrer", () => {
  const src = code("src/app/api/intervals/credentials/route.ts");
  const post = src.slice(src.indexOf("export async function POST"), src.indexOf("export async function DELETE"));
  assert.ok(post.length > 0, "fonction POST introuvable");
  assert.match(post, /code: "oauth_requis"/);
  assert.match(post, /status: 410/);
  assert.ok(!/\.update\(|req\.json|apiKey/.test(post), "la route lit ou enregistre de nouveau une clé");
});

await test("aucun écran n'envoie de clé à la route", () => {
  for (const f of [...fichiers("src/app"), ...fichiers("src/components")]) {
    if (f.includes("/api/")) continue;
    const src = code(f);
    if (!src.includes("/api/intervals/credentials")) continue;
    assert.ok(!/["'`]\/api\/intervals\/credentials["'`],\s*\{\s*method: "POST"/.test(src), `${f} envoie de nouveau une clé API`);
  }
});

console.log("\n429 — on attend ce qu'intervals.icu demande");

await test("Retry-After : secondes, date HTTP, absent ou illisible, borné", () => {
  const t0 = Date.parse("2026-12-02T10:00:00Z");
  assert.equal(delaiRetryAfter("120", t0), 120);
  assert.equal(delaiRetryAfter(" 30 ", t0), 30);
  assert.equal(delaiRetryAfter("Wed, 02 Dec 2026 10:01:30 GMT", t0), 90);
  assert.equal(delaiRetryAfter("0", t0), 1, "un délai nul relancerait aussitôt");
  assert.equal(delaiRetryAfter("999999", t0), PAUSE_MAX_S, "un en-tête aberrant couperait la synchro pour des jours");
  assert.equal(delaiRetryAfter(null, t0), null);
  assert.equal(delaiRetryAfter("bientôt", t0), null);
});

await test("un 429 met en pause, le reste non ; la pause expire", () => {
  _reinitialiserPause();
  const t0 = 1_000_000;
  assert.equal(noterReponse(reponse(503, "30"), t0), null, "un 503 n'est pas une limite de débit");
  assert.equal(pauseRestante(t0), 0);
  assert.equal(noterReponse(reponse(429, "45"), t0), 45);
  assert.equal(pauseRestante(t0), 45);
  assert.equal(pauseRestante(t0 + 44_000), 1);
  assert.equal(pauseRestante(t0 + 45_000), 0);
  _reinitialiserPause();
  assert.equal(noterReponse(reponse(429), t0), PAUSE_PAR_DEFAUT_S, "un 429 sans délai doit quand même attendre");
  assert.equal(pauseRestante(t0), PAUSE_PAR_DEFAUT_S);
  _reinitialiserPause();
});

await test("fetchIntervals : pendant une pause, aucun appel ; un 429 reçu arme la pause", async () => {
  _reinitialiserPause();
  const avant = globalThis.fetch;
  let appels = 0;
  let statut = 200;
  globalThis.fetch = (async () => { appels++; return new Response("[]", { status: statut, headers: statut === 429 ? { "Retry-After": "30" } : {} }); }) as typeof fetch;
  try {
    assert.equal((await fetchIntervals("https://intervals.icu/api/v1/x")).status, 200);
    statut = 429;
    assert.equal((await fetchIntervals("https://intervals.icu/api/v1/x")).status, 429);
    assert.equal(appels, 2);
    statut = 200;
    const r = await fetchIntervals("https://intervals.icu/api/v1/x");
    assert.equal(r.status, 429, "pendant la pause, intervals.icu ne doit pas être rappelé");
    assert.equal(appels, 2, "pendant la pause, intervals.icu a été rappelé");
    assert.ok(Number(r.headers.get("retry-after")) > 0, "le délai restant n'est pas transmis");
  } finally { globalThis.fetch = avant; _reinitialiserPause(); }
});

await test("TOUT appel à l'API d'intervals.icu passe par fetchIntervals", () => {
  let vus = 0;
  for (const f of fichiers("src")) {
    const src = code(f);
    const bases = [...src.matchAll(/const (\w+) = "https:\/\/intervals\.icu\/api\/v1"/g)].map((m) => m[1]);
    for (const b of bases) {
      vus++;
      assert.ok(!new RegExp(`(?<![\\w.])fetch\\(\\s*\`\\$\\{${b}\\}`).test(src), `${f} appelle intervals.icu sans fetchIntervals`);
    }
  }
  assert.ok(vus >= 10, `seulement ${vus} fichiers d'appel relevés : le relevé ne voit plus rien`);
});

await test("la route du navigateur transmet le délai d'un 429", () => {
  assert.match(code("src/app/api/intervals/sync/route.ts"), /if \(activitiesRes\.status === 429\) \{[\s\S]{0,200}status: 429, headers: \{ "Retry-After": String\(attente\) \}/);
});

await test("un 429 sur le bien-être est passager : il ne part pas au journal comme un refus", () => {
  assert.equal(estPassager(causeDuRefus("Bien-être intervals.icu : HTTP 429")), true);
  assert.equal(estPassager(causeDuRefus("Bien-être intervals.icu : HTTP 503")), true);
  assert.equal(estPassager(causeDuRefus("Bien-être intervals.icu : HTTP 401")), false, "un accès retiré doit rester un refus");
});

await test("l'envoi à la montre ne journalise pas un 429 comme un échec", () => {
  const src = code("src/app/api/watch/push/route.ts");
  assert.match(src, /if \(!estErreurTransitoire\(null, res\.status\)\) \{\s*await journaliserEchec\(null, \{ source: "montre-envoi"/);
});

await test("une suppression refusée (429) n'est ni comptée ni recouverte par une nouvelle séance", async () => {
  _reinitialiserPause();
  const avant = globalThis.fetch;
  const appels: string[] = [];
  let refusDelete = 429;
  const ancienne = [{ id: 7, external_id: "rte-coach-u-42-2026-12-03", name: "vieille", description: "x", updated: "2026-01-01T00:00:00Z" }];
  globalThis.fetch = (async (url: string | URL | Request, init?: RequestInit) => {
    const m = init?.method ?? "GET";
    appels.push(m);
    if (m === "DELETE") return new Response("{}", refusDelete === 429 ? { status: 429, headers: { "Retry-After": "2" } } : { status: refusDelete });
    return new Response(JSON.stringify(m === "GET" ? ancienne : { id: 9 }), { status: 200 });
  }) as typeof fetch;
  try {
    const opts = { athleteId: "i1", apiKey: "k", userId: "u-42", date: "2026-12-03" };
    const s = await supprimerIntervalsWorkout(opts);
    assert.equal(s.ok, false, "une séance restée sur la montre passait pour supprimée");
    assert.equal(s.supprimees, 0);
    // Un 500 (et non un 429) : la pause ne doit pas être ce qui empêche la création.
    _reinitialiserPause(); appels.length = 0; refusDelete = 500;
    const p = await pushIntervalsWorkout({ ...opts, name: "Footing", description: "neuve" });
    assert.equal(p.ok, false, "l'envoi s'annonce réussi alors que l'ancienne séance est restée");
    assert.ok(!appels.includes("POST"), "une nouvelle séance a été créée par-dessus l'ancienne : la montre en aurait deux");
    // Le statut remonte à l'autoCoach, qui en dépend pour décider de journaliser.
    assert.equal(p.status, 500, "le statut de la suppression refusée ne remonte plus");
    appels.length = 0;
    globalThis.fetch = (async (_u: string | URL | Request, init?: RequestInit) => {
      const m = init?.method ?? "GET";
      appels.push(m);
      if (m === "POST") return new Response("{}", { status: 403 });
      // Un 204 ne porte AUCUN corps (`new Response("", 204)` lève).
      return m === "GET" ? new Response(JSON.stringify(ancienne), { status: 200 }) : new Response(null, { status: 204 });
    }) as typeof fetch;
    const refuse = await pushIntervalsWorkout({ ...opts, name: "Footing", description: "neuve" });
    assert.equal(refuse.ok, false);
    assert.equal(refuse.status, 403, "le statut d'un envoi refusé ne remonte plus : l'autoCoach ne saurait pas le journaliser");
  } finally { globalThis.fetch = avant; _reinitialiserPause(); }
});

await test("défi Ghost Runner : liste illisible ou suppression refusée = rien n'est créé", () => {
  const src = code("src/app/api/watch/push/route.ts");
  const creation = src.search(/const res = await fetchIntervals\(`\$\{BASE\}\/athlete\/\$\{ATHLETE_ID\}\/events`, \{\s*method: "POST"/);
  assert.ok(creation > 0, "création du défi introuvable");
  for (const [motif, quoi] of [
    [/if \(!existRes\.ok\) bloque = /, "une liste illisible (5xx) laisse de nouveau créer le défi"],
    [/else if \(!Array\.isArray\(existing\)\) bloque = /, "une liste inattendue laisse de nouveau créer le défi"],
    [/\.then\(\(r\) => r\.status\)\.catch\(\(\) => 0\)\)\);\s*const rate = statuts\.find[^\n]*\n\s*if \(rate !== undefined\) bloque = /, "une suppression refusée laisse de nouveau créer le défi"],
    [/\} catch \(e\) \{[\s\S]{0,200}bloque = \{ statut: 0/, "une coupure laisse de nouveau créer le défi"],
  ] as const) {
    const at = src.search(motif);
    assert.ok(at > 0 && at < creation, quoi);
  }
  const arret = src.search(/if \(bloque\) \{[\s\S]{0,900}status: 502 \}\);/);
  assert.ok(arret > 0 && arret < creation, "le défi est recréé alors que l'ancien est peut-être encore en place");
});

await test("plan : une liste illisible n'est pas lue comme vide, rien n'est créé par-dessus", async () => {
  _reinitialiserPause();
  const avant = globalThis.fetch;
  const appels: string[] = [];
  globalThis.fetch = (async (_u: string | URL | Request, init?: RequestInit) => {
    appels.push(init?.method ?? "GET");
    // Un corps « [] » valide : seul le STATUT dit que la liste est illisible.
    return (init?.method ?? "GET") === "GET" ? new Response("[]", { status: 502 }) : new Response(JSON.stringify({ id: 1 }), { status: 200 });
  }) as typeof fetch;
  try {
    const r = await pushIntervalsWorkout({ athleteId: "i1", apiKey: "k", userId: "u-42", date: "2026-12-03", name: "Footing", description: "x" });
    assert.equal(r.ok, false);
    assert.equal(r.status, 502);
    assert.ok(!appels.includes("POST"), "une séance a été créée sans savoir ce qui était déjà sur la montre");
  } finally { globalThis.fetch = avant; _reinitialiserPause(); }
});

await test("plan : une COUPURE est passagère, une ERREUR DE CODE se journalise", async () => {
  _reinitialiserPause();
  const avant = globalThis.fetch;
  const opts = { athleteId: "i1", apiKey: "k", userId: "u-42", date: "2026-12-03" };
  try {
    // Coupure : `fetch` lève sans réponse.
    for (const err of [Object.assign(new Error("This operation was aborted"), { name: "AbortError" }), new TypeError("fetch failed"), new TypeError("Failed to fetch")]) {
      globalThis.fetch = (async () => { throw err; }) as typeof fetch;
      const p = await pushIntervalsWorkout({ ...opts, name: "Footing", description: "x" });
      assert.equal(p.ok, false);
      assert.equal(echecMontrePassager(p), true, `« ${err.message} » partirait au journal comme un défaut`);
      const s2 = await supprimerIntervalsWorkout(opts);
      assert.equal(echecMontrePassager(s2), true, `« ${err.message} » à la suppression partirait au journal`);
    }
    // Liste lue, mais la SUPPRESSION de l'ancienne séance n'obtient aucune réponse : coupure.
    const vieille = [{ id: 7, external_id: "rte-coach-u-42-2026-12-03", name: "vieille", description: "x", updated: "2026-01-01T00:00:00Z" }];
    globalThis.fetch = (async (_u: string | URL | Request, init?: RequestInit) => {
      const m = init?.method ?? "GET";
      if (m === "DELETE") throw new TypeError("fetch failed");
      return new Response(JSON.stringify(m === "GET" ? vieille : { id: 1 }), { status: 200 });
    }) as typeof fetch;
    const pd = await pushIntervalsWorkout({ ...opts, name: "Footing", description: "neuve" });
    assert.equal(pd.ok, false);
    assert.equal(echecMontrePassager(pd), true, "une suppression sans réponse partirait au journal comme un défaut");
    const sd = await supprimerIntervalsWorkout(opts);
    assert.equal(echecMontrePassager(sd), true, "une suppression sans réponse (jour de repos) partirait au journal");
    // Erreur de code : une réponse 200 mal formée (« [null] ») fait lever le traitement.
    globalThis.fetch = (async (_u: string | URL | Request, init?: RequestInit) =>
      (init?.method ?? "GET") === "GET" ? new Response("[null]", { status: 200 }) : new Response(JSON.stringify({ id: 1 }), { status: 200 })) as typeof fetch;
    const p = await pushIntervalsWorkout({ ...opts, name: "Footing", description: "x" });
    assert.equal(p.ok, false);
    assert.equal(echecMontrePassager(p), false, "une erreur de code passerait pour une coupure : l'envoi raterait à chaque passe sans trace");
    const s2 = await supprimerIntervalsWorkout(opts);
    assert.equal(echecMontrePassager(s2), false, "une erreur de code à la suppression passerait pour une coupure");
  } finally { globalThis.fetch = avant; _reinitialiserPause(); }
});

await test("estCoupureReseau : le réseau oui, une erreur de programmation non", () => {
  assert.equal(estCoupureReseau(Object.assign(new Error("x"), { name: "AbortError" })), true);
  assert.equal(estCoupureReseau(Object.assign(new Error("x"), { name: "TimeoutError" })), true);
  assert.equal(estCoupureReseau(new TypeError("fetch failed")), true);
  assert.equal(estCoupureReseau(Object.assign(new TypeError("fetch failed"), { cause: { code: "ECONNRESET" } })), true);
  assert.equal(estCoupureReseau(new TypeError("Cannot read properties of null (reading 'external_id')")), false);
  assert.equal(estCoupureReseau(new SyntaxError("Unexpected token")), false);
  assert.equal(estCoupureReseau(null), false);
});

await test("défi Ghost Runner : une exception qui n'est pas une coupure se journalise", () => {
  const src = code("src/app/api/watch/push/route.ts");
  assert.match(src, /\} catch \(e\) \{[\s\S]{0,200}bloque = \{ statut: 0, quoi: [^\n]*coupure: estCoupureReseau\(e\) \};/, "une exception du défi passe de nouveau pour une coupure");
  assert.match(src, /const passager = bloque\.coupure \|\| \(bloque\.statut !== 0 && estErreurTransitoire\(null, bloque\.statut\)\);\s*if \(!passager\) \{\s*await journaliserEchec\(/);
  assert.ok(!/rien n'a été modifié/.test(src), "le message affirme de nouveau que rien n'a changé sur la montre");
});

await test("pendant une pause, l'état de la montre est « inconnu », pas « non reliée »", () => {
  const st = code("src/app/api/watch/status/route.ts");
  assert.match(st, /if \(!res\.ok && \(res\.status >= 500 \|\| estErreurTransitoire\(null, res\.status\)\)\) \{/, "une panne 500 d'intervals.icu répond de nouveau « montre non reliée »");
  const inconnu = st.search(/if \(!res\.ok && \(res\.status >= 500 \|\| estErreurTransitoire\(null, res\.status\)\)\) \{\s*return NextResponse\.json\(\{ inconnu: true \}, \{ status: 503/);
  const nonRelie = st.search(/if \(!res\.ok\) return NextResponse\.json\(\{ connected: false/);
  assert.ok(inconnu > 0 && nonRelie > inconnu, "un 429 répond de nouveau « montre non reliée »");
  assert.match(code("src/components/ghost-runner/GhostRunner.tsx"), /fetch\("\/api\/watch\/status"\)\.then\(\(r\) => \(r\.ok \? r\.json\(\) : null\)\)/, "l'écran lit de nouveau un 503 comme un état de montre");
  // Une coupure ou une exception : jamais « non reliée » ; une erreur de code se journalise.
  const prise = st.slice(st.lastIndexOf("} catch (e) {"));
  assert.ok(prise.length < st.length, "le dernier catch de watch/status ne lit plus son exception");
  assert.ok(!/connected: false/.test(prise), "une coupure ou une exception répond de nouveau « montre non reliée »");
  assert.match(prise, /if \(!estCoupureReseau\(e\)\) \{\s*await journaliserEchecUneFois\(/, "une erreur de code dans watch/status repasse sous silence");
  assert.match(prise, /return NextResponse\.json\(\{ inconnu: true \}, \{ status: 503/);
});

await test("autoCoach : un échec durable sur la montre se journalise, un incident passager non", () => {
  assert.equal(echecMontrePassager({ error: "HTTP 429 à la suppression", status: 429 }), true);
  assert.equal(echecMontrePassager({ error: "HTTP 503", status: 503 }), true);
  assert.equal(echecMontrePassager({ error: "HTTP réseau à la suppression", status: null, coupure: true }), true);
  // Sans statut : passager SEULEMENT si c'est une coupure (relecture du 02/12/2026).
  assert.equal(echecMontrePassager({ error: "fetch failed", status: null, coupure: true }), true);
  assert.equal(echecMontrePassager({ error: "Cannot read properties of null", status: null, coupure: false }), false, "une erreur de code passerait pour une coupure");
  assert.equal(echecMontrePassager({ error: "réponse inattendue", status: 200 }), false, "une réponse reçue mais inattendue doit se voir");
  assert.equal(echecMontrePassager({ error: "HTTP 403 à la suppression", status: 403 }), false, "un accès retiré doit se voir dans /admin");
  assert.equal(echecMontrePassager({ error: "HTTP 400", status: 400 }), false);
  const src = code("src/lib/ai/autoCoach.ts");
  assert.match(src, /const s = await supprimerIntervalsWorkout\([^)]*\);\s*if \(!s\.ok && !echecMontrePassager\(s\)\) \{\s*await journaliserEchecUneFois\(admin, \{ source: "montre-envoi"/, "une séance restée sur la montre un jour de repos repasse sous silence");
  assert.match(src, /if \(r\.ok\) pushed\+\+;\s*else if \(!echecMontrePassager\(r\)\) \{\s*await journaliserEchecUneFois\(admin, \{ source: "montre-envoi"/, "un envoi raté à la montre repasse sous silence");
  assert.match(src, /if \(r\.ok\) pushed = 1;\s*(?:\/\/[^\n]*\n\s*)?else if \(!echecMontrePassager\(r\)\) \{\s*await journaliserEchecUneFois\(admin, \{ source: "montre-envoi"/, "un test VMA non envoyé repasse sous silence");
  // Messages stables : la date du jour ne doit pas multiplier les lignes du journal.
  assert.ok(!/message: `Séance du \$\{d\.date\}/.test(src), "la date est revenue dans le message : une ligne par jour du plan");
});

await test("le cron s'arrête au premier 429, au lieu d'enchaîner les coureurs suivants", () => {
  const src = code("src/app/api/cron/sync-all/route.ts");
  assert.match(src, /if \(r\.status === 429\) \{ limiteAtteinte = batch\.length - results\.length; break; \}/);
});

await test("le navigateur attend le Retry-After avant de relancer", () => {
  const src = code("src/components/AutoSync.tsx");
  // La pause est vérifiée AVANT le premier import (relecture du 02/12/2026), et un 429 l'arme
  // aussi bien dans les tranches de l'historique que dans la synchro courante.
  const pause = src.search(/if \(enPause\(\)\) return;/), premier = src.search(/const decision = decisionPremierImport/);
  assert.ok(pause > 0 && premier > pause, "le premier import part sans regarder la pause");
  assert.match(src, /if \(r\.status === 429\) noterPause\(r\);/, "un 429 pendant l'import de l'historique n'arme plus la pause");
  assert.match(src, /if \(reponse\.status === 429\) \{ noterPause\(reponse\); return; \}/, "un 429 de la synchro courante n'arme plus la pause");
});

console.log("\nCOUPURE DES CLÉS API COLLÉES — le 31/12/2026 (décision du 02/12/2026)");

await test("une clé collée est refusée À PARTIR du 31/12/2026 (Paris), un jeton OAuth jamais", () => {
  assert.equal(DATE_FIN_CLES_API, "2026-12-31");
  assert.equal(cleApiCoupee("a1b2c3d4e5f6g7h8i9j0k1l2m", "2026-12-30"), false, "coupée un jour trop tôt");
  assert.equal(cleApiCoupee("a1b2c3d4e5f6g7h8i9j0k1l2m", "2026-12-31"), true, "la clé serait encore acceptée le 31/12");
  assert.equal(cleApiCoupee("a1b2c3d4e5f6g7h8i9j0k1l2m", "2027-03-01"), true);
  assert.equal(cleApiCoupee("oauth:jeton123", "2027-03-01"), false, "un jeton OAuth serait coupé");
  assert.equal(cleApiCoupee("", "2027-03-01"), false);
  assert.equal(cleApiCoupee(null, "2027-03-01"), false);
});

await test("identifiantsDe : la montre n'est plus reliée par une clé à partir du 31/12", () => {
  const cle = { intervals_athlete_id: "i42", intervals_api_key: "a1b2c3d4e5f6g7h8i9j0k1l2m" };
  const oauth = { intervals_athlete_id: "i42", intervals_api_key: "oauth:jeton123" };
  assert.ok(identifiantsDe(cle, "2026-12-30"), "la clé ne sert plus avant la date annoncée");
  assert.equal(identifiantsDe(cle, "2026-12-31"), null, "la clé relie encore la montre après la date");
  assert.ok(identifiantsDe(oauth, "2027-03-01"), "un coureur relié par OAuth serait déconnecté");
  assert.equal(identifiantsDePaire("i42", "a1b2c3d4e5f6g7h8i9j0k1l2m", "2026-12-31"), null);
});

await test("fetchIntervals : à partir du 31/12, une clé collée (Basic) n'est plus envoyée, un jeton (Bearer) si", async () => {
  _reinitialiserPause();
  const avant = globalThis.fetch;
  let appels = 0;
  globalThis.fetch = (async () => { appels++; return new Response("[]", { status: 200 }); }) as typeof fetch;
  try {
    const basic = { Authorization: enteteIntervals("a1b2c3d4e5f6g7h8i9j0k1l2m") };
    const bearer = { Authorization: enteteIntervals("oauth:jeton123") };
    assert.equal((await fetchIntervals("https://intervals.icu/api/v1/x", { headers: basic }, "2026-12-30")).status, 200);
    assert.equal(appels, 1);
    const r = await fetchIntervals("https://intervals.icu/api/v1/x", { headers: new Headers(basic) }, "2026-12-31");
    assert.equal(r.status, 401, "une clé collée est encore envoyée après la date");
    assert.equal(appels, 1, "intervals.icu a reçu une clé collée après le 31/12");
    assert.equal((await fetchIntervals("https://intervals.icu/api/v1/x", { headers: bearer }, "2027-03-01")).status, 200);
    assert.equal(appels, 2, "un jeton OAuth n'est plus envoyé");
  } finally { globalThis.fetch = avant; _reinitialiserPause(); }
});

await test("les tâches planifiées, l'écran et l'assistant jugent la montre par la règle de coupure", () => {
  assert.match(code("src/app/api/cron/sync-all/route.ts"), /const relies = \(profiles \?\? \[\]\)\.filter\(\(p\) => identifiantsDe\(p\) !== null\);/, "la synchro de nuit appelle de nouveau intervals.icu avec une clé coupée");
  assert.match(code("src/app/api/cron/auto-coach/route.ts"), /const ids = identifiantsDe\(p\);\s*const r = await autoCoachForUser\(admin, \{\s*userId: [^\n]*\n\s*athleteId: ids\?\.athleteId \?\? null,\s*apiKey: ids\?\.apiKey \?\? null,/, "le coach de nuit envoie de nouveau avec une clé coupée");
  assert.match(code("src/app/api/intervals/credentials/route.ts"), /coupee: cleApiCoupee\(profile\?\.intervals_api_key, jourCoupure\(\)\)/);
  const page = code("src/app/dashboard/sync/page.tsx");
  assert.match(page, /existingCreds\?\.mode === "cle" && existingCreds\.coupee && \(/, "la page ne dit plus pourquoi la montre n'est plus reliée");
  assert.match(code("src/app/dashboard/page.tsx"), /montreReliee=\{[^\n]*&& !cleApiCoupee\(/, "le tableau de bord dit encore « montre reliée » avec une clé coupée");
  assert.match(code("src/app/api/ai/support/route.ts"), /hasIntervalsKey: Boolean\(p\?\.intervals_api_key\) && !cleApiCoupee\(/);
  // Réglages, administration, import des traces et `hasCredentials` : même règle (relecture du 02/12).
  assert.match(code("src/app/dashboard/settings/page.tsx"), /montreReliee=\{identifiantsDe\(/, "Réglages dit de nouveau « Connecté » avec une clé coupée");
  assert.match(code("src/components/settings/SettingsView.tsx"), /const intervalsOn = montreReliee;/, "Réglages juge de nouveau la montre par l'identifiant d'athlète seul");
  const adm = code("src/app/admin/page.tsx");
  assert.match(adm, /intervals_athlete_id: identifiantsDe\(/, "l'administration compte de nouveau une clé coupée comme une montre reliée");
  assert.match(adm, /\(\{ intervals_api_key: _cle, \.\.\.p \}\)/, "la clé partirait au navigateur de l'administration");
  assert.match(code("src/app/api/tracks/import/route.ts"), /const apiKey = identifiantsDe\(profile\)\?\.apiKey;/, "l'import des traces accepte de nouveau une clé coupée");
  assert.match(code("src/app/api/intervals/credentials/route.ts"), /hasCredentials: identifiantsDe\(profile\) !== null,/);
  const dico = readFileSync("src/app/dashboard/sync/syncI18n.tsx", "utf8");
  assert.equal(dico.split('"cle.coupee": ').length - 1, 5, "le message de clé coupée manque dans une langue");
  for (const date of ["31\u00a0décembre 2026", "31 December 2026", "31. Dezember 2026", "31 de diciembre de 2026", "31 de dezembro de 2026"]) {
    assert.ok(dico.includes(date), `la date de coupure manque : ${date}`);
  }
});

console.log("\nAVANT D'AUTORISER — ce qui est demandé, et pourquoi");

const PORTEE_TEXTE: Record<string, keyof (typeof TEXTES_DONNEES_DEMANDEES)["fr"]> = {
  "ACTIVITY:READ": "activites", "WELLNESS:READ": "bienEtre", "CALENDAR:WRITE": "calendrier", "SETTINGS:WRITE": "reglages",
};

await test("chaque portée demandée est expliquée, dans les cinq langues, IA comprise", () => {
  for (const p of PORTEES) assert.ok(PORTEE_TEXTE[p], `portée demandée sans explication : ${p}`);
  const composant = code("src/components/intervals/DonneesDemandees.tsx");
  for (const lang of ["fr", "en", "de", "es", "pt"] as const) {
    const t = TEXTES_DONNEES_DEMANDEES[lang];
    for (const [k, v] of Object.entries(t)) assert.ok(typeof v === "string" && v.trim().length > 0, `${lang}.${k} vide`);
  }
  for (const k of Object.keys(TEXTES_DONNEES_DEMANDEES.fr)) assert.ok(composant.includes(`t.${k}`), `texte jamais affiché : ${k}`);
  assert.match(TEXTES_DONNEES_DEMANDEES.fr.ia, /Gemini/);
  assert.match(TEXTES_DONNEES_DEMANDEES.fr.ia, /n'entraîne aucun modèle/);
});

await test("l'encadré précède le bouton « Autoriser Pacevo », sur la page Synchro et à l'inscription", () => {
  const sync = code("src/app/dashboard/sync/page.tsx");
  // CHAQUE lien vers l'autorisation (bouton principal, et « Autoriser à nouveau » du bandeau
  // d'accès partiel) suit de près un encadré.
  const liens = [...sync.matchAll(/href="\/api\/intervals\/oauth\/start\?retour=sync"/g)].map((m) => m.index ?? 0);
  assert.ok(liens.length >= 2, "liens d'autorisation introuvables");
  for (const l of liens) {
    const avant = sync.slice(Math.max(0, l - 300), l);
    assert.ok(avant.includes("<DonneesDemandees />"), "page Synchro : un lien d'autorisation n'est plus précédé de l'encadré");
  }
  const ob = code("src/app/onboarding/EtapeMontre.tsx");
  const iO = ob.indexOf("<DonneesDemandees"), bO = ob.indexOf("onClick={onOAuth}");
  assert.ok(iO > 0 && bO > iO && bO - iO < 300, "inscription : l'encadré n'est plus juste avant le bouton");
  // La carte d'autorisation en haut de Sync Montre (25/12/2026) : même règle. L'encadré y est rendu tel quel
  // (ni condition, ni repli), dans la même branche que le lien, et c'est le seul lien de la carte.
  const carte = code("src/components/intervals/CarteAutoriser.tsx");
  const iC = carte.indexOf("<DonneesDemandees sansCadre />"), bC = carte.indexOf('href="/api/intervals/oauth/start?retour=sync"');
  assert.ok(iC > 0 && bC > iC && bC - iC < 300, "carte d'autorisation : l'encadré n'est plus juste avant le bouton");
  assert.match(carte, /\{t\.mOAuthIntro\}<\/p>\s*<DonneesDemandees sansCadre \/>/, "carte d'autorisation : l'encadré dépend d'une condition");
  assert.equal(carte.split("/api/intervals/oauth/start").length - 1, 1, "carte d'autorisation : un second lien d'autorisation, sans encadré");
  assert.doesNotMatch(carte, /<details|hidden=/, "carte d'autorisation : l'encadré peut être replié ou masqué");
  // Et aucun autre fichier de l'interface ne mène à l'autorisation : un lien ajouté ailleurs échapperait à la règle.
  const liensAutorisation = fichiers("src").filter((f) => !f.startsWith("src/app/api/") && code(f).includes("/api/intervals/oauth/start")).sort();
  assert.deepEqual(liensAutorisation, ["src/app/dashboard/sync/page.tsx", "src/app/onboarding/page.tsx", "src/components/intervals/CarteAutoriser.tsx"],
    "un lien d'autorisation est apparu ou a disparu : il doit suivre un encadré, puis être listé ici");
});

console.log("\nCONFIDENTIALITÉ");

await test("Strava n'est plus présenté comme arrivant par intervals.icu, dans aucune langue", () => {
  // Partout dans src/ (pas seulement la confidentialité : la page Sync le disait aussi,
  // relecture du 02/12/2026) : Strava cité parmi les sources qu'intervals.icu « récupère ».
  for (const f of fichiers("src")) {
    const t = code(f);
    // Strava cité dans une liste de sources (« …, Suunto ou Strava », « Wahoo et Strava »), ou
    // un conseil de relier Strava à intervals.icu (relecture du 02/12/2026 : la FAQ le disait
    // encore, dans les 5 langues, avec une tournure que l'ancien motif ne voyait pas).
    const source = /(Wahoo|Suunto|COROS|Coros|Polar|Garmin),? (et|and|und|y|e|ou|or|oder|o) Strava|Strava…\)/;
    const conseil = /relie Strava|link Strava|verbinde Strava|enlaza Strava|liga o Strava|Strava (à|to|mit|con|ao) intervals/i;
    assert.ok(!source.test(t), `${f} présente de nouveau Strava comme une source d'intervals.icu`);
    assert.ok(!conseil.test(t), `${f} conseille de nouveau de relier Strava à intervals.icu`);
  }
  const legal = readFileSync("src/app/legalI18n.ts", "utf8");
  for (const phrase of ["ne sont pas transmises aux autres applications", "are not passed on to other apps", "nicht an andere Apps weitergegeben", "no se transmiten a otras aplicaciones", "não são transmitidas a outras aplicações"]) {
    assert.ok(legal.includes(phrase), `la phrase sur Strava manque : « ${phrase} »`);
  }
  assert.equal((legal.match(/Pacevo n'entraîne aucun modèle|Pacevo does not train|Pacevo trainiert mit deinen Daten kein|Pacevo no entrena|Pacevo não treina/g) ?? []).length, 5, "la mention « aucun entraînement de modèle » manque dans une langue");
});

console.log(`\n${passed} test(s) passé(s), ${fails.length} échec(s)`);
if (fails.length) { for (const f of fails) console.log(`  ✗ ${f}`); process.exit(1); }
})();
