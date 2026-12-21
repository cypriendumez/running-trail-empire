/**
 * GARDER LA CARTE AUTOUR DE SOI, POUR LA VOIR SANS RÉSEAU (21/12/2026). Cyprien, hors connexion : « on voit
 * pas la carte ». Les adresses à garder (lib/carte/carteHorsLigne), puis le service worker EXÉCUTÉ avec un faux
 * réseau et de faux caches : il garde, il sert sans réseau, il tient les conditions d'OpenFreeMap, il oublie.
 *
 *   npx tsx tests/carte-hors-ligne.test.ts
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { adressesAGarder, carteGardeeExiste, distanceTuileKm, garderCarteAutour, partDuTelechargement, rayonGarde, suivreTelechargement, tuilesAutour, MARQUE_CARTE_FINIE, MAX_ADRESSES, RAYON_KM, SILENCE_MAX_MS, ZOOM_MAX } from "../src/lib/carte/carteHorsLigne";
import { STYLE_PLAN_URL } from "../src/lib/courses/fondsCarte";
import { TILEJSON_PLAN_URL } from "../src/lib/carte/stylePlan";
import { GX } from "../src/components/ghost-runner/ghostI18n";

let passed = 0, fini = false; const fails: string[] = [];
process.on("exit", () => { if (!fini) { console.log("  ✗ test resté sans réponse"); process.exitCode = 1; } });
const test = async (nom: string, fn: () => void | Promise<void>) => { try { await fn(); passed++; console.log(`  OK ${nom}`); } catch (e) { fails.push(nom); console.log(`  ✗ ${nom} — ${(e as Error).message}`); } };
const codeNu = (f: string) => readFileSync(f, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").split("\n").map((l) => l.replace(/(^|[^:])\/\/.*$/, "$1")).join("\n");

const OFM = "https://tiles.openfreemap.org";
const GABARIT = `${OFM}/planet/20261214_190122_pt/{z}/{x}/{y}.pbf`;
/** La forme du style « Liberty » lue le 21/12/2026 : un sprite, un gabarit de polices, trois polices. */
const STYLE = {
  sprite: `${OFM}/sprites/ofm_f384/ofm`, glyphs: `${OFM}/fonts/{fontstack}/{range}.pbf`,
  layers: [{ layout: { "text-font": ["Noto Sans Regular"] } }, { layout: { "text-font": ["Noto Sans Bold"] } },
    { layout: { "text-font": ["step", ["zoom"], ["literal", ["Noto Sans Italic"]], 10, ["literal", ["Noto Sans Regular"]]] } }, { layout: {} }],
};
const TJ = { tiles: [GABARIT], maxzoom: 14 };
const LILLE: [number, number] = [50.6292, 3.0573];
/** La tuile qui contient le point, au zoom z. */
const tuileDe = (lat: number, lng: number, z: number) => {
  const n = 2 ** z, r = (lat * Math.PI) / 180;
  return { x: Math.floor(((lng + 180) / 360) * n), y: Math.floor(((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * n) };
};

/** Le service worker, exécuté : faux caches, faux réseau qui répond `octets` par adresse. */
function monde() {
  const boites = new Map<string, Map<string, Response>>();
  const boite = (n: string) => { const m = boites.get(n) ?? new Map<string, Response>(); boites.set(n, m); return m; };
  const cle = (r: string | { url: string }) => new URL(typeof r === "string" ? r : r.url, "https://pacevo.fr").href;
  const caches = {
    open: async (n: string) => ({ match: async (r: string) => boite(n).get(cle(r))?.clone(), put: async (r: string, x: Response) => { if (etat.plein?.(n, boite(n).size, cle(r))) throw new DOMException("plein", "QuotaExceededError"); boite(n).set(cle(r), x); },
      keys: async () => [...boite(n).keys()].map((url) => ({ url })), delete: async (r: { url: string }) => boite(n).delete(cle(r)) }),
    keys: async () => [...boites.keys()], delete: async (n: string) => boites.delete(n),
    match: async (r: string) => { for (const m of boites.values()) { const x = m.get(cle(r)); if (x) return x.clone(); } },
  };
  const etat = { reseau: true, octets: 1000, demandes: [] as string[], enVol: 0, maxEnVol: 0, rate: null as null | RegExp, pendant: null as null | (() => void), plein: null as null | ((n: string, taille: number, url: string) => boolean) };
  const fetch = async (r: string | { url: string }) => {
    const u = cle(r); etat.demandes.push(u);
    if (!etat.reseau) throw new TypeError("Failed to fetch");
    etat.enVol++; etat.maxEnVol = Math.max(etat.maxEnVol, etat.enVol);
    await new Promise((f) => setTimeout(f, 1));
    etat.enVol--; etat.pendant?.();
    if (etat.rate?.test(u)) return new Response("non", { status: 503 });
    const corps = u.endsWith("/planet") ? JSON.stringify(TJ) : u.includes("/styles/") ? JSON.stringify(STYLE) : "x".repeat(etat.octets);
    return new Response(corps, { status: 200 });
  };
  const ecoute: Record<string, (e: unknown) => void> = {};
  const self = { addEventListener: (t: string, f: (e: unknown) => void) => { ecoute[t] = f; }, skipWaiting: async () => undefined,
    clients: { claim: async () => undefined, get: async () => ({ url: "https://pacevo.fr/dashboard" }) }, location: { origin: "https://pacevo.fr" } };
  vm.runInNewContext(readFileSync("public/sw.js", "utf8"), { self, caches, fetch, Response, URL, Set, Math, console, clearTimeout, setTimeout: (f: () => void) => setTimeout(f, 20), clients: self.clients });
  const emettre = async (t: string, plus: object = {}) => {
    const att: Promise<unknown>[] = []; let rep: Promise<Response> | undefined;
    ecoute[t]({ waitUntil: (p: Promise<unknown>) => att.push(p), respondWith: (p: Promise<Response>) => { rep = Promise.resolve(p); }, ports: [], ...plus });
    const r = await rep; for (let i = 0; i < att.length; i++) await att[i]; return r;
  };
  const garder = async (adresses: unknown) => {
    const recus: { part?: number; issue?: string; gardees?: number }[] = [];
    await emettre("message", { data: { type: "garder-carte", adresses }, ports: [{ postMessage: (m: { part?: number; issue?: string; gardees?: number }) => recus.push(m) }] });
    const fin = recus.find((m) => m.issue) as { issue?: string; gardees?: number } | undefined;
    return { issue: fin?.issue, gardees: fin?.gardees, parts: recus.filter((m) => typeof m.part === "number").map((m) => m.part!) };
  };
  const demander = (url: string) => emettre("fetch", { request: { url, method: "GET", mode: "cors" } });
  return { etat, boites, emettre, garder, demander };
}
const adresses = () => adressesAGarder(STYLE, TJ, ...LILLE)!;

(async () => {
  console.log("\n=== LA CARTE GARDÉE SANS RÉSEAU ===\n");

  await test("8 km autour du point : la tuile du point à chaque zoom, jusqu'au 14, et bien moins que 3 000 tuiles", () => {
    const t = tuilesAutour(...LILLE);
    for (let z = 5; z <= ZOOM_MAX; z++) { const c = tuileDe(...LILLE, z); assert.ok(t.some((x) => x.z === z && x.x === c.x && x.y === c.y), `zoom ${z}`); }
    assert.ok(!t.some((x) => x.z > ZOOM_MAX), "un zoom que OpenFreeMap n'a pas");
    // 16 km de côté au zoom 14 (≈ 1,6 km par tuile à Lille) : une dizaine de tuiles par côté.
    const z14 = t.filter((x) => x.z === 14).length;
    assert.ok(z14 >= 81 && z14 <= 196, `${z14} tuiles au zoom 14`);
    assert.ok(t.length < 400, `${t.length} tuiles`);
    assert.deepEqual(tuilesAutour(Number.NaN, 3), [], "une position absente ne se remplace pas par un lieu inventé");
    assert.equal(RAYON_KM, 8);
  });

  await test("les adresses : style, description, icônes, polices du français, tuiles, et rien hors d'OpenFreeMap", () => {
    const a = adresses();
    assert.ok(a.includes(STYLE_PLAN_URL) && a.includes(TILEJSON_PLAN_URL), "le style et sa description");
    for (const s of [".json", ".png", "@2x.json", "@2x.png"]) assert.ok(a.includes(`${STYLE.sprite}${s}`), s);
    for (const p of ["Noto%20Sans%20Regular", "Noto%20Sans%20Bold", "Noto%20Sans%20Italic"]) for (const r of ["0-255", "256-511"]) assert.ok(a.includes(`${OFM}/fonts/${p}/${r}.pbf`), `${p} ${r}`);
    const c = tuileDe(...LILLE, 14);
    assert.ok(a.includes(`${OFM}/planet/20261214_190122_pt/14/${c.x}/${c.y}.pbf`), "la tuile du point");
    assert.ok(a.every((x) => x.startsWith(`${OFM}/`)), "une adresse hors d'OpenFreeMap");
    assert.ok(a.length <= MAX_ADRESSES && new Set(a).size === a.length);
    assert.equal(adressesAGarder(STYLE, { tiles: ["https://ailleurs.example/{z}/{x}/{y}.pbf"] }, ...LILLE), null, "des tuiles d'ailleurs");
    assert.equal(adressesAGarder(null, TJ, ...LILLE), null);
    const ailleurs = adressesAGarder({ ...STYLE, sprite: "https://ailleurs.example/s", glyphs: "https://ailleurs.example/f/{fontstack}/{range}.pbf" }, TJ, ...LILLE)!;
    assert.ok(ailleurs.length > 100 && ailleurs.every((x) => x.startsWith(`${OFM}/`)), "un sprite ou des polices d'ailleurs");
  });

  await test("le worker garde tout, 4 demandes à la fois au plus, dit son avancée, puis sert la carte SANS réseau", async () => {
    const m = monde(), a = adresses();
    const { issue, parts } = await m.garder(a);
    assert.equal(issue, "ok");
    assert.ok(m.etat.maxEnVol <= 4 && m.etat.maxEnVol >= 2, `${m.etat.maxEnVol} demandes à la fois`);
    assert.equal(parts.at(-1), 1); assert.ok(parts.length >= 3, "aucune avancée dite");
    m.etat.reseau = false;
    const c = tuileDe(...LILLE, 14);
    for (const u of [STYLE_PLAN_URL, TILEJSON_PLAN_URL, `${OFM}/planet/20261214_190122_pt/14/${c.x}/${c.y}.pbf`, `${OFM}/fonts/Noto%20Sans%20Regular/0-255.pbf`]) {
      assert.equal((await m.demander(u))?.status, 200, u);
    }
  });

  await test("hors réseau, le style et la description de la carte GARDÉE passent avant ceux d'une visite en ligne plus récente", async () => {
    const m = monde(); await m.garder(adresses());
    // Une visite en ligne range une description qui cite un AUTRE chemin daté.
    const neuve = { tiles: [`${OFM}/planet/20261221_000000_pt/{z}/{x}/{y}.pbf`], maxzoom: 14 };
    const boite = m.boites.get("pacevo-v3-carte") ?? new Map<string, Response>();
    m.boites.set("pacevo-v3-carte", boite);
    boite.set(TILEJSON_PLAN_URL, new Response(JSON.stringify(neuve)));
    assert.match(readFileSync("public/sw.js", "utf8"), /const CARTE = `\$\{VERSION\}-carte`;/);
    assert.match(readFileSync("public/sw.js", "utf8"), /const VERSION = "pacevo-v3"/);
    m.etat.reseau = false;
    assert.match(await (await m.demander(TILEJSON_PLAN_URL))!.text(), /20261214/, "la description d'une visite en ligne cite des tuiles non gardées");
  });

  await test("les conditions d'OpenFreeMap : rien d'ailleurs, jamais plus de 3 000 adresses ni de 50 Mo", async () => {
    const m = monde();
    assert.equal((await m.garder(["https://ailleurs.example/a.pbf"])).issue, "sans-style");
    assert.equal(m.etat.demandes.length, 0, "une adresse hors d'OpenFreeMap demandée");
    assert.equal((await m.garder(Array.from({ length: 3001 }, (_, i) => `${OFM}/planet/x/14/${i}/0.pbf`))).issue, "trop");
    assert.equal(m.etat.demandes.length, 0, "un téléchargement de plus de 3 000 adresses lancé");
  });

  // Mesuré le 21/12/2026 dans un vrai navigateur : 8 km autour de Paris dépassent 50 Mo.
  await test("zone trop lourde : on garde le CŒUR sous 50 Mo, et on dit combien d'adresses ; jamais plus de 50 Mo", async () => {
    const m = monde(); m.etat.octets = 300 * 1024;
    const liste = Array.from({ length: 400 }, (_, i) => `${OFM}/planet/x/14/${i}/0.pbf`);
    const r = await m.garder(liste);
    assert.equal(r.issue, "borne");
    assert.ok(m.etat.demandes.length <= 160 && m.etat.demandes.length >= 140, `${m.etat.demandes.length} demandes`);
    const gardee = [...m.boites.entries()].find(([n]) => /-carte-gardee-[ab]$/.test(n))![1];
    let octets = 0; for (const x of gardee.values()) octets += (await x.clone().arrayBuffer()).byteLength;
    assert.ok(octets <= 50 * 1024 * 1024, `${octets} octets gardés`);
    assert.ok(gardee.has(liste[0]) && gardee.has(liste[100]) && !gardee.has(liste[399]), "le cœur n'est pas gardé en premier");
    assert.equal(r.gardees, m.etat.demandes.length);
  });

  await test("des tuiles très lourdes : celles déjà en route ne font jamais dépasser 50 Mo", async () => {
    const m = monde(); m.etat.octets = Math.round(4.5 * 1024 * 1024);
    const r = await m.garder(Array.from({ length: 40 }, (_, i) => `${OFM}/planet/x/14/${i}/0.pbf`));
    assert.equal(r.issue, "borne");
    assert.ok(r.gardees! <= 11, `${r.gardees} adresses annoncées gardées pour au plus 11 rangées`);
    const m2 = monde(); m2.etat.octets = Math.round(4.5 * 1024 * 1024);
    await m2.garder(Array.from({ length: 40 }, (_, i) => `${OFM}/planet/x/14/${i}/0.pbf`));
    for (const [n, b] of m2.boites) if (n.includes("carte-gardee")) { let o = 0; for (const x of b.values()) o += (await x.clone().arrayBuffer()).byteLength; assert.ok(o <= 50 * 1024 * 1024, `${n} : ${o} octets`); }
  });

  await test("la déconnexion efface aussi une carte gardée TERMINÉE", async () => {
    const m = monde(); assert.equal((await m.garder(adresses())).issue, "ok");
    await m.emettre("message", { data: { type: "oublier-pages" }, ports: [] });
    assert.deepEqual([...m.boites.keys()].filter((n) => n.includes("carte-gardee")), []);
  });

  await test("les tuiles sont rangées du centre vers le bord, et le rayon gardé se lit sur la première laissée de côté", () => {
    const a = adresses();
    const d14 = a.filter((x) => x.includes("/14/")).map((x) => { const [, X, Y] = x.match(/\/14\/(\d+)\/(\d+)/)!; return distanceTuileKm({ z: 14, x: +X, y: +Y }, ...LILLE); });
    for (let i = 1; i < d14.length; i++) assert.ok(d14[i] >= d14[i - 1] - 1e-9, `tuile ${i} plus près que la précédente`);
    assert.equal(d14[0], 0, "la tuile du point en premier");
    assert.equal(rayonGarde(a, a.length, ...LILLE), RAYON_KM);
    const i14 = a.findIndex((x, i) => x.includes("/14/") && d14[a.slice(0, i).filter((y) => y.includes("/14/")).length] >= 4);
    assert.equal(rayonGarde(a, i14, ...LILLE), Math.floor(d14[a.slice(0, i14).filter((y) => y.includes("/14/")).length]));
    assert.ok(rayonGarde(a, i14, ...LILLE) >= 4 && rayonGarde(a, i14, ...LILLE) < RAYON_KM);
  });

  await test("un nouveau téléchargement raté (réseau coupé) ne fait PAS perdre la carte gardée d'avant", async () => {
    const m = monde(); await m.garder(adresses());
    m.etat.reseau = false;
    assert.equal((await m.garder(adresses())).issue, "partiel");
    const c = tuileDe(...LILLE, 14);
    assert.equal((await m.demander(`${OFM}/planet/20261214_190122_pt/14/${c.x}/${c.y}.pbf`))?.status, 200, "la carte d'avant est perdue");
    assert.equal([...m.boites.keys()].filter((n) => n.includes("-carte-gardee")).length, 1, "un brouillon reste");
  });

  await test("une nouvelle carte réussie REMPLACE l'ancienne (une seule carte gardée à la fois)", async () => {
    const m = monde(); await m.garder(adresses());
    await new Promise((f) => setTimeout(f, 5));
    assert.equal((await m.garder(adressesAGarder(STYLE, TJ, 48.8566, 2.3522)!)).issue, "ok");
    assert.equal([...m.boites.keys()].filter((n) => n.includes("-carte-gardee")).length, 1);
    m.etat.reseau = false;
    const c = tuileDe(...LILLE, 14);
    assert.notEqual((await m.demander(`${OFM}/planet/20261214_190122_pt/14/${c.x}/${c.y}.pbf`).catch(() => null))?.status, 200, "l'ancienne carte reste en plus");
  });

  await test("un nouveau téléchargement TROUÉ (réseau perdu en route) ne remplace pas une carte complète", async () => {
    const m = monde(); await m.garder(adresses());
    let fois = 0; m.etat.pendant = () => { if (++fois > 40) m.etat.reseau = false; };
    assert.equal((await m.garder(adressesAGarder(STYLE, TJ, 48.8566, 2.3522)!)).issue, "partiel");
    m.etat.reseau = false; m.etat.pendant = null;
    const c = tuileDe(...LILLE, 14);
    assert.equal((await m.demander(`${OFM}/planet/20261214_190122_pt/14/${c.x}/${c.y}.pbf`))?.status, 200, "la carte complète d'avant est remplacée par une carte trouée");
  });

  await test("STOCKAGE PLEIN (Safari) au milieu de la nouvelle carte : l'ancienne reste servie, la nouvelle n'est jamais servie à moitié", async () => {
    const m = monde(); assert.equal((await m.garder(adresses())).issue, "ok");
    const ancienne = [...m.boites.keys()].find((n) => n.includes("carte-gardee"))!;
    m.etat.plein = (n, taille) => n !== ancienne && taille >= 30;
    const r = await m.garder(adressesAGarder(STYLE, TJ, 48.8566, 2.3522)!);
    assert.equal(r.issue, "partiel", "un stockage plein annoncé comme une carte gardée");
    // La marque « finie » est écrite en dernier : ici elle ne passe pas (stockage plein), donc rien ne change.
    m.etat.reseau = false;
    const c = tuileDe(...LILLE, 14);
    assert.equal((await m.demander(`${OFM}/planet/20261214_190122_pt/14/${c.x}/${c.y}.pbf`))?.status, 200, "l'ancienne carte est perdue");
    assert.deepEqual([...m.boites.keys()].filter((n) => n.includes("carte-gardee")), [ancienne], "une carte à moitié rangée reste");
  });

  await test("stockage plein mais la marque passe : le cœur rangé devient la carte, annoncé « borne » avec le bon compte", async () => {
    const m = monde(); m.etat.plein = (_n, taille, url) => url.includes("/14/") && taille >= 40;
    const r = await m.garder(adresses());
    assert.equal(r.issue, "borne");
    const gardee = [...m.boites.entries()].find(([n]) => n.includes("carte-gardee"))![1];
    const a = adresses();
    assert.ok(a.slice(0, r.gardees).every((u) => gardee.has(u)), "le compte annoncé inclut une adresse non rangée");
  });

  await test("un brouillon laissé par un worker arrêté en route n'est jamais servi, et part au téléchargement suivant", async () => {
    const m = monde(); assert.equal((await m.garder(adresses())).issue, "ok");
    const ancienne = [...m.boites.keys()].find((n) => n.includes("carte-gardee"))!;
    const autre = ancienne.endsWith("-a") ? ancienne.replace(/-a$/, "-b") : ancienne.replace(/-b$/, "-a");
    const P = adressesAGarder(STYLE, TJ, 48.8566, 2.3522)!;
    const tP = P.find((u) => u.includes("/14/"))!;
    m.boites.set(autre, new Map([[tP, new Response("orphelin")]]));
    m.etat.reseau = false;
    assert.notEqual((await m.demander(tP).catch(() => null))?.status, 200, "un brouillon sans marque « finie » est servi");
    m.etat.reseau = true;
    assert.equal((await m.garder(adresses())).issue, "ok");
    const neuve = [...m.boites.entries()].filter(([n]) => n.includes("carte-gardee"));
    assert.equal(neuve.length, 1); assert.ok(!neuve[0][1].has(tP), "le brouillon orphelin s'est glissé dans la nouvelle carte");
    // Un nouveau worker qui s'active range les brouillons jamais finis, et garde la carte finie.
    m.boites.set(ancienne, new Map([[tP, new Response("orphelin")]]));
    await m.emettre("activate");
    assert.deepEqual([...m.boites.keys()].filter((n) => n.includes("carte-gardee")).sort(), [neuve[0][0]], "un brouillon reste après l'activation");
    // Sans aucune carte finie, un brouillon seul n'est jamais servi.
    const m2 = monde(); m2.boites.set("pacevo-v3-carte-gardee-a", new Map([[tP, new Response("orphelin")]])); m2.etat.reseau = false;
    assert.notEqual((await m2.demander(tP).catch(() => null))?.status, 200, "un brouillon seul est servi");
    assert.match(readFileSync("public/sw.js", "utf8"), new RegExp(`const CARTE_FINIE = "${MARQUE_CARTE_FINIE}"`), "la page et le worker ne lisent pas la même marque");
  });

  await test("un téléchargement EN FILE derrière une déconnexion ne démarre jamais", async () => {
    const m = monde();
    const recus: string[] = [];
    const envoyer = () => m.emettre("message", { data: { type: "garder-carte", adresses: adresses() }, ports: [{ postMessage: (x: { issue?: string }) => { if (x.issue) recus.push(x.issue); } }] });
    let fois = 0; m.etat.pendant = () => { if (++fois === 3) void m.emettre("message", { data: { type: "oublier-pages" }, ports: [] }); };
    const a = envoyer(); const b = envoyer();
    await Promise.all([a, b]);
    const apres = m.etat.demandes.length;
    assert.ok(apres < 30, `${apres} demandes : le second téléchargement est parti après la déconnexion`);
    assert.deepEqual([...m.boites.keys()].filter((n) => n.includes("carte-gardee") && (m.boites.get(n)?.size ?? 0) > 0), []);
    assert.deepEqual(recus, ["partiel", "partiel"]);
  });

  await test("un seul téléchargement à la fois, même si le tiroir est rouvert ; le bouton se débloque si le worker se tait", async () => {
    const postes: unknown[] = [];
    const nav = globalThis.navigator as unknown as { serviceWorker?: unknown; onLine?: boolean };
    Object.defineProperty(globalThis, "navigator", { value: { onLine: true, serviceWorker: { controller: { postMessage: (m: unknown) => postes.push(m) } } }, configurable: true });
    const vrai = globalThis.setTimeout;
    const minuteries: (() => void)[] = [];
    (globalThis as { setTimeout: unknown }).setTimeout = ((f: () => void, ms: number) => { if (ms === SILENCE_MAX_MS) { minuteries.push(f); return 0; } return vrai(f, ms); });
    const f = (async (u: string) => new Response(JSON.stringify(u.endsWith("/planet") ? TJ : STYLE))) as unknown as typeof fetch;
    try {
      const vus: (number | null)[] = []; const fin = suivreTelechargement((p) => vus.push(p));
      const p1 = garderCarteAutour(...LILLE, f); const p2 = garderCarteAutour(...LILLE, f);
      assert.equal(p1, p2, "un second appui lance un second téléchargement");
      assert.equal(partDuTelechargement(), 0, "un tiroir rouvert ne retrouve pas le téléchargement en cours");
      await new Promise((r) => vrai(r, 20));
      assert.equal(postes.length, 1);
      assert.ok(minuteries.length >= 1, "aucun garde-fou contre un worker muet");
      minuteries.at(-1)!();
      assert.equal((await p1).issue, "partiel");
      assert.equal(partDuTelechargement(), null); assert.equal(vus.at(-1), null);
      fin();
    } finally {
      (globalThis as { setTimeout: unknown }).setTimeout = vrai;
      Object.defineProperty(globalThis, "navigator", { value: nav, configurable: true });
    }
    // Sans Cache API (ou sans carte finie) : jamais « carte gardée ».
    assert.equal(await carteGardeeExiste(), false);
  });

  await test("le bouton : la date n'est dite que si la carte existe encore, la zone d'annonce reste dans la page", () => {
    const panneau = codeNu("src/components/carte/commandesCarte.tsx");
    assert.match(panneau, /q > 0 && km >= 1 && \(await carteGardeeExiste\(\)\)/);
    assert.match(panneau, /<p role="status" aria-live="polite" className="sr-only">\{\[palier, erreur, gardee\]/);
    assert.match(panneau, /<p aria-hidden [^>]*>\{\[erreur, gardee\]/, "un second % visible sous le bouton");
    assert.ok(!/\{\w+ && <p role="status"/.test(panneau), "zone d'annonce montée avec son texte");
    assert.ok(!/Math\.max\(1,/.test(panneau.slice(panneau.indexOf("function GarderCarte"))), "un rayon mesuré gonflé à 1 km");
  });

  await test("une adresse refusée : « partiel », jamais « ok »", async () => {
    const m = monde(); m.etat.rate = /\/14\//;
    assert.equal((await m.garder(adresses())).issue, "partiel");
  });

  await test("une déconnexion pendant le téléchargement l'arrête et efface la carte : elle dit où l'on court", async () => {
    const m = monde(); let fois = 0;
    m.etat.pendant = () => { if (++fois === 5) void m.emettre("message", { data: { type: "oublier-pages" }, ports: [] }); };
    const { issue } = await m.garder(adresses());
    assert.notEqual(issue, "ok");
    assert.ok(m.etat.demandes.length < 60, `${m.etat.demandes.length} demandes après la déconnexion`);
    assert.deepEqual([...m.boites.keys()].filter((n) => n.includes("-carte-gardee") && (m.boites.get(n)?.size ?? 0) > 0), []);
    const src = codeNu("src/lib/auth/deconnexion.ts");
    assert.match(src, /localStorage\.removeItem\(CLE_CARTE_GARDEE\)/, "la date de la carte gardée survit à la déconnexion");
  });

  await test("le bouton : dans le panneau de la carte d'Enregistrer et de Carte, lancé par un appui, en 5 langues", () => {
    const panneau = codeNu("src/components/carte/commandesCarte.tsx");
    assert.match(panneau, /onClick=\{\(\) => void garder\(\)\}/);
    // Aucun effet (au chargement, à un changement de position) ne lance le téléchargement : seul l'appui le fait.
    const effets = panneau.slice(panneau.indexOf("function GarderCarte")).match(/useEffect\([\s\S]*?\}, \[[^\]]*\]\)/g) ?? [];
    assert.ok(effets.length >= 1 && effets.every((e) => !/garder(CarteAutour)?\(/.test(e)), "un téléchargement sans appui");
    for (const f of ["src/components/ghost-runner/GhostRunner.tsx", "src/components/trail/TrailBuilder.tsx"]) assert.match(codeNu(f), /garderAutour=\{positionCarte\}/, f);
    const cles = Object.keys(GX.fr).filter((k) => k.startsWith("map.hl."));
    assert.equal(cles.length, 10);
    for (const l of ["en", "de", "es", "pt"]) for (const k of cles) assert.ok(GX[l][k], `${l} ${k}`);
  });

  fini = true;
  console.log(`\n${passed} test(s) carte hors ligne passé(s), ${fails.length} échec(s)`);
  if (fails.length) { for (const f of fails) console.log(`  ✗ ${f}`); process.exit(1); }
})();
