/**
 * OUVRIR PACEVO SANS 4G (21/12/2026). Le service worker est EXÉCUTÉ ici, avec un faux réseau et de
 * faux caches : ce qu'il garde, ce qu'il sert, et ce qu'il efface.
 *
 *   npx tsx tests/sans-reseau.crash.test.ts
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { horsLigneEnLigne } from "../scripts/enligne";
import { GX } from "../src/components/ghost-runner/ghostI18n";
import { PAGES_GARDEES, REPIT_GARDE_MS, REPONSE_PRET, gardeAFaire, relectureAutorisee, relireQuandLeReseauRepond, reseauRepond, ESSAIS_MS, REPIT_RELECTURE_MS, sortDuLien } from "../src/lib/pwa/pagesGardees";

let passed = 0, fini = false; const fails: string[] = [];
// Une page jamais rendue laisserait Node sortir en silence, code 0 : c'est un échec.
process.on("exit", () => { if (!fini) { console.log("  ✗ test resté sans réponse"); process.exitCode = 1; } });
const test = async (nom: string, fn: () => void | Promise<void>) => { try { await fn(); passed++; console.log(`  OK ${nom}`); } catch (e) { fails.push(nom); console.log(`  ✗ ${nom} — ${(e as Error).message}`); } };
const codeNu = (f: string) => readFileSync(f, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").split("\n").map((l) => l.replace(/(^|[^:])\/\/.*$/, "$1")).join("\n");

const O = "https://pacevo.fr";
const HORS = `hors ligne<script src="/_next/static/chunks/a.js"></script>`;
type Rep = { corps: string; statut?: number; versUrl?: string; type?: string };
function monde(dossier = "", boites = new Map<string, Map<string, Response>>()) {
  const cle = (r: string | { url: string }) => new URL(typeof r === "string" ? r : r.url, O).href;
  const boite = (n: string) => { const m = boites.get(n) ?? new Map<string, Response>(); boites.set(n, m); return m; };
  const ouvrir = (n: string) => ({
    match: async (r: string) => boite(n).get(cle(r))?.clone(), put: async (r: string, x: Response) => { boite(n).set(cle(r), x); },
    keys: async () => [...boite(n).keys()].map((url) => ({ url })), delete: async (r: { url: string }) => boite(n).delete(cle(r)),
  });
  const caches = { open: async (n: string) => ouvrir(n), keys: async () => [...boites.keys()], delete: async (n: string) => boites.delete(n),
    match: async (r: string) => { for (const m of boites.values()) { const x = m.get(cle(r)); if (x) return x.clone(); } } };
  const etat = { ici: "/dashboard", reseau: true, lent: false, demandes: [] as string[], pages: new Map<string, Rep>(), pendant: null as null | ((u: string) => void) };
  const fetch = async (r: string | { url: string }) => {
    const u = cle(r); etat.demandes.push(new URL(u).pathname);
    if (!etat.reseau) throw new TypeError("Failed to fetch");
    if (etat.lent) return new Promise<Response>(() => undefined);
    etat.pendant?.(u);
    const p = etat.pages.get(new URL(u).pathname);
    const rep = new Response(p?.corps ?? "absent", { status: p?.type ? 200 : p ? p.statut ?? 200 : 404 });
    if (p?.versUrl) { Object.defineProperty(rep, "redirected", { value: true }); Object.defineProperty(rep, "url", { value: O + p.versUrl }); }
    if (p?.type) { Object.defineProperty(rep, "type", { value: p.type }); Object.defineProperty(rep, "ok", { value: false }); }
    return rep;
  };
  const ecoute: Record<string, (e: unknown) => void> = {};
  const self = { addEventListener: (t: string, f: (e: unknown) => void) => { ecoute[t] = f; }, skipWaiting: async () => undefined, clients: { claim: async () => undefined, get: async () => ({ url: `${O}${etat.ici}` }) }, location: { origin: O }, registration: {} };
  // Le délai du réseau (8 s) est ramené à 20 ms.
  vm.runInNewContext(readFileSync("public/sw.js", "utf8"), { self, caches, fetch, Response, URL, Set, Math, console, clearTimeout, setTimeout: (f: () => void) => setTimeout(f, 20), clients: self.clients });
  const emettre = async (t: string, plus: object = {}) => {
    const att: Promise<unknown>[] = []; let rep: Promise<Response> | undefined;
    ecoute[t]({ waitUntil: (p: Promise<unknown>) => att.push(p), respondWith: (p: Promise<Response>) => { rep = Promise.resolve(p); }, ports: [], ...plus });
    const r = await rep; for (let i = 0; i < att.length; i++) await att[i]; return r;
  };
  const aller = (chemin: string, plus: object = {}) => emettre("fetch", { request: { url: O + chemin, method: "GET", mode: "navigate", ...plus } });
  // `dossier` : « » sur le Mac, « immutable/ » sur le vrai site (Vercel).
  const N = `/_next/static/${dossier}`;
  for (const p of PAGES_GARDEES) etat.pages.set(p, { corps: `page ${p} <img src="/pacevo-logo.png" alt=""><img src="/absente.png"><script src="${N}chunks/a.js"></script><link href="${N}css/s.css">` });
  etat.pages.set("/offline", { corps: `hors ligne<script src="${N}chunks/a.js"></script>` });
  etat.pages.set(`${N}chunks/a.js`, { corps: `charger("static/${dossier}chunks/carte-1.js")` });
  etat.pages.set(`${N}chunks/carte-1.js`, { corps: "carte" });
  etat.pages.set(`${N}css/s.css`, { corps: "body{}" });
  etat.pages.set("/pacevo-logo.png", { corps: "logo" });
  etat.pages.set("/maplibre-gl-worker.mjs", { corps: "moteur" });
  const dire = async (type: string) => { let r = ""; await emettre("message", { data: { type }, ports: [{ postMessage: (m: string) => { r = m; } }] }); return r; };
  return { etat, boites, emettre, aller, dire, asset: (c: string) => emettre("fetch", { request: { url: c.startsWith("http") ? c : O + c, method: "GET", mode: "cors" } }) };
}

(async () => {
  console.log("\n=== PACEVO SANS RÉSEAU ===\n");

  await test("après une garde, les trois pages s'ouvrent sans réseau avec tout leur code, carte comprise", async () => {
    const m = monde(); assert.equal(await m.dire("garder-pages"), REPONSE_PRET);
    m.etat.reseau = false;
    for (const p of PAGES_GARDEES) assert.match(await (await m.aller(p))!.text(), new RegExp(`^page ${p} `));
    assert.match(await (await m.aller("/dashboard/calendrier?semaine=2"))!.text(), /^page \/dashboard\/calendrier /, "un réglage dans l'adresse perd la page");
    for (const f of ["/_next/static/chunks/a.js", "/_next/static/chunks/carte-1.js", "/_next/static/css/s.css", "/maplibre-gl-worker.mjs"]) assert.equal((await m.asset(f))!.status, 200, f);
    assert.equal(await (await m.aller("/dashboard/trail"))!.text(), HORS, "une page non gardée");
  });
  // Cyprien, 21/12/2026 : « ça fonctionne 1 seconde, et après je peux plus accéder », « ils mettent pas le logo ».
  await test("SUR LE VRAI SITE les fichiers sont dans static/immutable/ : ils sont gardés aussi, logo compris", async () => {
    const m = monde("immutable/"); assert.equal(await m.dire("garder-pages"), REPONSE_PRET); m.etat.reseau = false;
    for (const f of ["chunks/a.js", "chunks/carte-1.js", "css/s.css"]) assert.equal((await m.asset(`/_next/static/immutable/${f}`))!.status, 200, f);
    assert.equal(await (await m.asset("/pacevo-logo.png"))!.text(), "logo");
  });
  await test("`npm run enligne` contrôle le vrai site : une page en ligne dont le worker ne garderait rien est refusée", () => {
    const page = (d: string) => `<script src="/_next/static/${d}chunks/a.js"></script><link href="/_next/static/${d}chunks/s.css">`;
    for (const d of ["", "immutable/", "nouveau/rangement/"]) assert.equal(horsLigneEnLigne(page(d)).manquants.length, 0, d);
    assert.equal(horsLigneEnLigne('<script src="/_next/static/chunks/a.js?x=1"></script><script src="/_next/autre/b.js"></script>').manquants.length, 1);
    assert.equal(horsLigneEnLigne("rien").reconnus, 0);
    assert.match(codeNu("scripts/enligne.ts"), /if \(!reconnus \|\| manquants\.length\) \{[\s\S]{0,300}process\.exit\(1\)/);
  });
  await test("aucun fichier reconnu dans la page : jamais « C'est prêt », et l'ancienne page reste", async () => {
    const m = monde(); await m.dire("garder-pages");
    for (const p of PAGES_GARDEES) m.etat.pages.set(p, { corps: 'neuve <script src="/ailleurs/a.js">' });
    assert.equal(await m.dire("garder-pages"), "partiel"); m.etat.reseau = false;
    assert.match(await (await m.aller("/dashboard"))!.text(), /^page /);
  });
  await test("après une mise à jour, rien d'une ancienne version ne reste, même réécrit par l'ancien worker", async () => {
    const m = monde(); await m.emettre("activate");
    m.boites.set("pacevo-v2-pages", new Map([[`${O}/dashboard`, new Response("vieux")]])); m.boites.set("pacevo-v2-statique", new Map());
    await m.dire("garder-pages"); assert.deepEqual([...m.boites.keys()].filter((n) => !n.startsWith("pacevo-v3")), []);
    m.boites.set("pacevo-v2-pages", new Map()); await m.dire("oublier-pages");
    assert.deepEqual([...m.boites.keys()].filter((n) => n.endsWith("-pages")), [], "déconnexion : une page d'un compte reste");
  });
  await test("l'application n'est « prête » que sur la réponse du worker à jour, et refait la garde quand il change", () => {
    assert.equal(REPONSE_PRET, `ok ${readFileSync("public/sw.js", "utf8").match(/const VERSION = "([^"]+)"/)![1]}`);
    const c = codeNu("src/components/pwa/SansReseau.tsx");
    assert.match(c, /direAuWorker\("garder-pages", 45_000, REPONSE_PRET\)/);
    assert.match(c, /const vite = !complet && essais\+\+ < 3;\s*if \(vite\) reprise = setTimeout\(garder, 61_000\);/, "une préparation coupée par l'iPhone n'est pas reprise"); assert.match(c, /fini\(e\.data === attendu\)/);
    assert.match(c, /serviceWorker\.addEventListener\("controllerchange", releve\)/);
    assert.match(c, /const releve = \(\) => \{ try \{ if \(!gardeAFaire\([^;]*\.oublier\) noter\(0\);/);
  });
  await test("la carte absente ne remplace pas Enregistrer par un écran d'erreur", () => {
    assert.match(codeNu("src/components/ghost-runner/GhostRunner.tsx"), /dynamic\(\(\) => import\("\.\/CarteDirect"\)\.then\(\(m\) => m\.CarteDirect\)\.catch\(\(\) => CarteAbsente\)/);
    for (const l of ["fr", "en", "de", "es", "pt"]) assert.ok(GX[l]["map.absente"]?.length > 20, l);
  });
  await test("avec du réseau, c'est toujours la page fraîche ; s'il ne répond pas, la page gardée", async () => {
    const m = monde(); await m.dire("garder-pages");
    const FRAICHE = 'fraîche <script src="/_next/static/chunks/a.js">'; m.etat.pages.set("/dashboard", { corps: FRAICHE });
    assert.equal(await (await m.aller("/dashboard"))!.text(), FRAICHE);
    m.etat.lent = true;
    assert.equal(await (await m.aller("/dashboard"))!.text(), FRAICHE, "la dernière page vue n'a pas été gardée");
  });
  await test("une page dont un fichier manque n'est pas gardée : elle s'ouvrirait sans rien pouvoir faire", async () => {
    const m = monde(); m.etat.pages.delete("/_next/static/css/s.css");
    assert.equal(await m.dire("garder-pages"), "partiel"); m.etat.reseau = false;
    assert.equal(await (await m.aller("/dashboard"))!.text(), HORS);
  });
  await test("session expirée : plus rien du compte ne reste sur le téléphone", async () => {
    for (const cas of ["garde", "navigation"]) {
      const m = monde(); await m.dire("garder-pages");
      if (cas === "garde") { for (const p of PAGES_GARDEES) m.etat.pages.set(p, { corps: "connexion", versUrl: "/login" }); assert.equal(await m.dire("garder-pages"), "partiel"); }
      else { m.etat.pages.set("/dashboard", { corps: "", type: "opaqueredirect" }); await m.aller("/dashboard"); }
      m.etat.reseau = false;
      for (const p of PAGES_GARDEES) assert.equal(await (await m.aller(p))!.text(), HORS, `${cas} ${p}`);
    }
  });
  await test("déconnexion pendant une garde : elle ne réécrit pas les pages juste après", async () => {
    // Au moment où la page arrive, puis au moment où arrivent ses fichiers.
    for (const moment of ["/dashboard/calendrier", "/_next/static/chunks/cal.js"]) {
      const m = monde(); let dite: Promise<string> | null = null;
      m.etat.pages.set("/dashboard/calendrier", { corps: 'page <script src="/_next/static/chunks/cal.js">' });
      m.etat.pages.set("/_next/static/chunks/cal.js", { corps: "cal" });
      m.etat.pendant = (u) => { if (!dite && u.endsWith(moment)) dite = m.dire("oublier-pages"); };
      await m.dire("garder-pages"); assert.equal(await dite!, "ok"); m.etat.reseau = false;
      for (const p of PAGES_GARDEES) assert.equal(await (await m.aller(p))!.text(), HORS, `${moment} ${p}`);
    }
  });
  await test("jamais une API, une écriture ni un autre site ; le plan déjà vu, si", async () => {
    const m = monde();
    assert.equal(await m.asset("/api/profile"), undefined); assert.equal(await m.aller("/api/account/export"), undefined); assert.equal(await m.asset("/auth/callback"), undefined);
    assert.equal(await m.aller("/dashboard", { method: "POST" }), undefined);
    assert.equal(await m.asset("https://x.supabase.co/rest/v1/profiles"), undefined);
    m.etat.pages.set("/planet/2026/14/1/2.pbf", { corps: "tuile" });
    await m.asset("https://tiles.openfreemap.org/planet/2026/14/1/2.pbf"); m.etat.reseau = false;
    assert.equal(await (await m.asset("https://tiles.openfreemap.org/planet/2026/14/1/2.pbf"))!.text(), "tuile");
  });
  await test("réseau muet : toucher un onglet gardé échoue vite, relire la page ouverte jamais (elle se rechargerait)", async () => {
    const m = monde(); await m.dire("garder-pages"); m.etat.lent = true;
    const rsc = (chemin: string, entetes = {}) => Promise.race([m.emettre("fetch", { clientId: "c", request: { url: `${O}${chemin}?_rsc=x`, method: "GET", mode: "cors", headers: new Headers(entetes) } }).then((r) => r?.type ?? "laissée"), new Promise((r) => setTimeout(() => r("attend"), 120))]);
    assert.equal(await rsc("/dashboard/ghost-runner"), "error"); assert.equal(await rsc("/dashboard"), "attend");
    assert.equal(await rsc("/dashboard/trail"), "laissée"); assert.equal(await rsc("/dashboard/ghost-runner", { "next-router-prefetch": "1" }), "laissée");
    m.boites.clear(); assert.equal(await rsc("/dashboard/ghost-runner"), "attend", "aucune page gardée : on attend le réseau");
  });
  // 466 rechargements en 14 s, mesurés : Wi-Fi sans Internet, page gardée depuis plus de 5 min.
  await test("réseau mort mais « en ligne » : on vérifie qu'il répond avant de relire la page, sinon elle se recharge sans fin", async () => {
    const vrai = globalThis.fetch, nav = Object.getOwnPropertyDescriptor(globalThis, "navigator"); let appels = 0;
    const cas = async (enLigne: boolean, f: (u: unknown, o?: RequestInit) => Promise<unknown>) => { Object.defineProperty(globalThis, "navigator", { value: { onLine: enLigne }, configurable: true }); globalThis.fetch = ((u: unknown, o?: RequestInit) => { appels++; return f(u, o); }) as typeof fetch; return Promise.race([reseauRepond(20), new Promise<string>((ok) => setTimeout(() => ok("jamais répondu"), 1000))]); };
    try {
      const json = (corps: unknown, plus: object = {}) => async () => ({ ok: true, redirected: false, json: async () => corps, ...plus });
      assert.equal(await cas(true, json({ commit: "0d9e22b8" })), true);
      assert.equal(await cas(true, async () => { throw new TypeError("Load failed"); }), false);
      assert.equal(await cas(true, async () => ({ ok: false })), false, "erreur du serveur");
      // Un vrai portail Wi-Fi : redirection suivie jusqu'à SA page, en 200.
      assert.equal(await cas(true, json({ commit: "x" }, { redirected: true })), false, "portail Wi-Fi qui redirige");
      assert.equal(await cas(true, async () => ({ ok: true, redirected: false, json: async () => { throw new SyntaxError("<html>"); } })), false, "page HTML en 200");
      assert.equal(await cas(true, json({ autre: 1 })), false, "un JSON qui n'est pas celui de Pacevo");
      assert.equal(await cas(true, (_u, o) => new Promise((_ok, non) => o?.signal?.addEventListener("abort", () => non(new Error("coupé"))))), false, "réseau muet");
      appels = 0; assert.equal(await cas(false, json({ commit: "x" })), false); assert.equal(appels, 0);
    } finally { globalThis.fetch = vrai; if (nav) Object.defineProperty(globalThis, "navigator", nav); }
  });
  await test("relire la page : réessayé à 0, 5, 15, 45 s tant que le réseau ne répond pas, jamais plus d'une fois par 30 s", async () => {
    const stock = new Map<string, string>(), stockage = { getItem: (k: string) => stock.get(k) ?? null, setItem: (k: string, v: string) => { stock.set(k, v); } };
    const pas: number[] = []; let file: (() => void)[] = [];
    const planifier = (f: () => void, ms: number) => { pas.push(ms); file.push(f); return file.length; };
    const tourner = async () => { while (file.length) { const f = file.shift()!; f(); await new Promise((r) => setTimeout(r, 0)); } };
    // Le réseau ne répond jamais : 4 essais, aucune relecture, puis on s'arrête.
    let relus = 0; const reponses: boolean[] = [];
    relireQuandLeReseauRepond(() => relus++, () => true, { repond: async () => (reponses.push(false), false), planifier, annuler: () => undefined, stockage });
    await tourner();
    assert.deepEqual(pas, ESSAIS_MS); assert.equal(reponses.length, 4); assert.equal(relus, 0);
    // Il répond au 3e essai : une relecture, puis plus rien.
    pas.length = 0; let n = 0;
    relireQuandLeReseauRepond(() => relus++, () => true, { repond: async () => ++n >= 3, planifier, annuler: () => undefined, stockage });
    await tourner(); assert.equal(relus, 1); assert.deepEqual(pas, ESSAIS_MS.slice(0, 3));
    // La relecture a échoué et la page s'est rechargée : moins de 30 s après, on ne relit pas (la boucle lente).
    relireQuandLeReseauRepond(() => relus++, () => true, { repond: async () => true, planifier, annuler: () => undefined, stockage });
    await tourner(); assert.equal(relus, 1, "la page se relit en boucle");
    assert.equal(relectureAutorisee(stockage, Number(stock.get("pacevo_relecture")) + REPIT_RELECTURE_MS - 1), false);
    assert.equal(relectureAutorisee(stockage, Number(stock.get("pacevo_relecture")) + REPIT_RELECTURE_MS), true);
    // Sur Enregistrer (garde fausse) : jamais ; démonté : jamais.
    stock.clear(); let enCourse = true;
    let demandes = 0;
    relireQuandLeReseauRepond(() => relus++, () => !enCourse, { repond: async () => (demandes++, true), planifier, annuler: () => undefined, stockage });
    await tourner(); assert.equal(relus, 1, "la page Enregistrer est relue pendant une course"); assert.equal(demandes, 0, "le réseau est interrogé pendant une course");
    enCourse = false;
    const arreter = relireQuandLeReseauRepond(() => relus++, () => true, { repond: async () => true, planifier, annuler: () => undefined, stockage });
    arreter(); await tourner(); assert.equal(relus, 1, "relue après démontage");
    // Les deux sites d'appel passent par ce chemin, et la page d'erreur ne relance pas Enregistrer.
    const c = codeNu("src/components/pwa/SansReseau.tsx"), e = codeNu("src/app/dashboard/error.tsx");
    assert.equal(c.match(/router\.refresh\(\)/g)?.length, 1); assert.match(c, /relireQuandLeReseauRepond\(\(\) => router\.refresh\(\), \(\) => cheminRef\.current !== ENREGISTRER\)/);
    assert.match(c, /if \(vieille\) relire\(\);/);
    assert.match(e, /if \(!reseau \|\| pathname\?\.startsWith\("\/dashboard\/ghost-runner"\)\) return;/);
    assert.equal(e.match(/relireQuandLeReseauRepond\(relancer\)/g)?.length, 2); assert.ok(!/setTimeout/.test(e), "une relance à l'aveugle");
  });
  await test("la synchro de la montre ne recharge jamais la page pendant une course", () => {
    const c = codeNu("src/components/AutoSync.tsx");
    assert.equal(c.match(/router\.refresh\(\)/g)?.length, 1); assert.match(c, /const relire = \(\) => \{ if \(document\.documentElement\.dataset\.pageGardee === undefined\) router\.refresh\(\); \};/);
    assert.match(codeNu("src/components/ghost-runner/GhostRunner.tsx"), /useGarderPage\(phase === "running"\)/);
  });
  await test("la même liste de pages dans le worker, l'application et la feuille de style", () => {
    const sw = JSON.parse(readFileSync("public/sw.js", "utf8").match(/const PAGES_GARDEES = (\[.*\]);/)![1]);
    assert.deepEqual(sw, [...PAGES_GARDEES]);
    const css = readFileSync("src/app/globals.css", "utf8");
    for (const p of PAGES_GARDEES) assert.ok(css.includes(`:not([href="${p}"])`), p);
  });
  await test("sans réseau, un lien gardé s'ouvre, un autre se bloque, un numéro de téléphone passe", () => {
    const ici = { origin: O, pathname: "/dashboard" };
    assert.deepEqual(sortDuLien("/dashboard/calendrier?j=1", ici), { type: "ouvrir", chemin: "/dashboard/calendrier?j=1" });
    assert.deepEqual(sortDuLien(`${O}/dashboard/trail`, ici), { type: "bloquer" });
    for (const h of ["tel:112", "sms:0600000000", "https://strava.com/x", "#haut", "/dashboard?x=1"]) assert.equal(sortDuLien(h, ici), null, h);
  });
  await test("les pages se regardent toutes les 30 min, et un autre compte les efface d'abord", () => {
    const g = (compte: string, quand: number) => JSON.stringify({ compte, quand });
    assert.deepEqual(gardeAFaire(g("a", 1000), "a", 2000), { garder: false, oublier: false });
    assert.deepEqual(gardeAFaire(g("a", 1000), "a", 1000 + REPIT_GARDE_MS), { garder: true, oublier: false });
    assert.deepEqual(gardeAFaire(g("a", 1000), "b", 2000), { garder: true, oublier: true });
    for (const x of [null, "{", "null"]) assert.deepEqual(gardeAFaire(x, "a", 1), { garder: true, oublier: true });
  });
  await test("branché : bandeau monté avec l'heure du rendu, boutons marqués, déconnexion qui prévient le worker", () => {
    assert.match(codeNu("src/app/dashboard/layout.tsx"), /<SansReseau compte=\{user\.id\} renduA=\{renduA\} \/>/);
    const c = codeNu("src/components/pwa/SansReseau.tsx");
    assert.match(c, /setTimeout\(garder, dejaGarde\(\) \? 6000 : 1500\)/);
    assert.match(c, /\?\.complet === true/, "une première garde ratée ferait taire « c'est prêt »");
    assert.match(c, /if \(complet && premiereFois\) toast\.success/, "« c'est prêt » se dit seulement quand tout est gardé");
    assert.ok(c.indexOf("void purger()") > 0 && c.indexOf("void purger()") < c.indexOf("if (!navigator.maxTouchPoints) return;"), "sur ordinateur, les pages du compte précédent restent");
    assert.match(c, /document\.addEventListener\("click", surClic, true\)/);
    assert.equal([...c.matchAll(/bloque: "[^"]{20,}"/g)].length, 5);
    // Se déconnecter sans réseau effacerait les courses en attente d'envoi.
    for (const f of ["Sidebar", "TopBar", "MobileTabBar"]) assert.match(codeNu(`src/components/layout/${f}.tsx`), /<button (?:type="button" )?data-reseau onClick=\{signOut\}/, f);
    assert.match(codeNu("src/components/ghost-runner/GhostRunner.tsx"), /data-reseau\s+onClick=\{sendToWatch\}/);
    const d = codeNu("src/lib/auth/deconnexion.ts");
    assert.ok(d.indexOf('type: "oublier-pages"') > 0 && d.indexOf('type: "oublier-pages"') < d.indexOf("caches.delete(k)"), "le worker réécrirait les pages après le ménage");
  });

  fini = true;
  console.log(`\n${passed} test(s) passé(s), ${fails.length} échec(s)`);
  if (fails.length) process.exit(1);
})();
