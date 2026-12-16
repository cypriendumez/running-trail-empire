/**
 * LA CARTE S'AFFICHE TOUT DE SUITE (Cyprien, 15/12/2026 : « met du temps à afficher la
 * carte : règle ça afin que ça se fasse directement »).
 *
 * La lenteur venait d'une CASCADE, pas d'un seul gros morceau : lectures en base l'une
 * après l'autre, puis code du constructeur demandé après l'hydratation, puis MapLibre
 * après le constructeur, puis le style d'OpenFreeMap après MapLibre, puis la description
 * des tuiles après la création de la carte. Chaque test ci-dessous fige un étage coupé.
 */
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { incorporerTileJson, telechargerStylePlan, styleBrutPlan, oublierStylePlan, TILEJSON_PLAN_URL, type StyleBrut } from "../src/lib/carte/stylePlan";
import { enregistrementPosition, lirePositionEnregistree, CLE_POSITION_CARTE } from "../src/lib/carte/dernierePosition";
import { STYLE_PLAN_URL } from "../src/lib/courses/fondsCarte";

let passed = 0; const fails: string[] = [];
async function test(nom: string, fn: () => void | Promise<void>) {
  try { await fn(); passed++; console.log(`  OK ${nom}`); }
  catch (e) { fails.push(`${nom} — ${(e as Error).message}`); console.log(`  ✗ ${nom}`); }
}
const codeNu = (f: string) => readFileSync(f, "utf8")
  .replace(/\/\*[\s\S]*?\*\//g, "")
  .split("\n").map((l) => l.replace(/(^|[^:])\/\/.*$/, "$1")).join("\n");

const STYLE: StyleBrut = {
  version: 8,
  sources: {
    openmaptiles: { type: "vector", url: TILEJSON_PLAN_URL },
    ne2_shaded: { type: "raster", tiles: ["https://tiles.openfreemap.org/natural_earth/ne2sr/{z}/{x}/{y}.png"], maxzoom: 6 },
  },
  layers: [{ id: "background", type: "background" }],
};
const TJ = { tiles: ["https://tiles.openfreemap.org/planet/20261214_190122_pt/{z}/{x}/{y}.pbf"], minzoom: 0, maxzoom: 14, bounds: [-180, -85.05113, 180, 85.05113] };

/** Un faux `fetch` qui note l'ordre des demandes et répond depuis une table. */
function fauxFetch(rep: Record<string, unknown | "panne" | 500>) {
  const appels: string[] = [];
  let enVol = 0, maxEnVol = 0;
  const f = (async (url: string) => {
    appels.push(url); enVol++; maxEnVol = Math.max(maxEnVol, enVol);
    await new Promise((r) => setTimeout(r, 5));
    enVol--;
    const v = rep[url];
    if (v === "panne") throw new TypeError("Failed to fetch");
    if (v === 500 || v === undefined) return { ok: false, json: async () => ({}) };
    return { ok: true, json: async () => JSON.parse(JSON.stringify(v)) };
  }) as unknown as typeof fetch;
  return { f, appels, enVol: () => maxEnVol };
}

async function main() {
  await test("le style et la description des tuiles partent ENSEMBLE, pas l'un après l'autre", async () => {
    const { f, appels, enVol } = fauxFetch({ [STYLE_PLAN_URL]: STYLE, [TILEJSON_PLAN_URL]: TJ });
    const s = await telechargerStylePlan(f);
    assert.deepEqual([...appels].sort(), [STYLE_PLAN_URL, TILEJSON_PLAN_URL].sort());
    assert.equal(enVol(), 2, "les deux demandes ne sont plus en vol en même temps : un aller-retour de plus avant la carte");
    assert.ok(s, "le style n'est pas rendu");
  });

  await test("les tuiles sont glissées dans le style : MapLibre n'a plus à redemander le TileJSON", () => {
    const s = incorporerTileJson(STYLE, TJ);
    const om = s.sources.openmaptiles;
    assert.equal(om.url, undefined, "le style garde son `url` : MapLibre refera la demande après sa création");
    assert.deepEqual(om.tiles, TJ.tiles);
    assert.equal(om.maxzoom, 14, "sans maxzoom 14, MapLibre demanderait des tuiles au zoom 15 qui n'existent pas");
    assert.equal(om.minzoom, 0);
    assert.deepEqual(om.bounds, TJ.bounds);
    assert.equal(om.type, "vector");
    // Les autres sources ne bougent pas, et le style d'origine non plus (il est partagé).
    assert.deepEqual(s.sources.ne2_shaded, STYLE.sources.ne2_shaded);
    assert.equal(STYLE.sources.openmaptiles.url, TILEJSON_PLAN_URL, "le style partagé a été modifié en place");
  });

  await test("une description incomplète ou étrangère n'est PAS incorporée (le style garde son url)", () => {
    const sansMax = incorporerTileJson(STYLE, { tiles: TJ.tiles, minzoom: 0 });
    assert.equal(sansMax.sources.openmaptiles.url, TILEJSON_PLAN_URL, "sans maxzoom, la carte se viderait au-delà du zoom 14");
    const ailleurs = incorporerTileJson(STYLE, { ...TJ, tiles: ["https://exemple.invalid/{z}/{x}/{y}.pbf"] });
    assert.equal(ailleurs.sources.openmaptiles.url, TILEJSON_PLAN_URL, "des tuiles d'un autre hôte (hors CSP) seraient servies");
    assert.equal(incorporerTileJson(STYLE, { ...TJ, tiles: [] }).sources.openmaptiles.url, TILEJSON_PLAN_URL);
    assert.equal(incorporerTileJson(STYLE, null), STYLE);
  });

  await test("TileJSON en panne : le style passe quand même ; style en panne : null (CarteDirect retombe sur OSM)", async () => {
    const a = await telechargerStylePlan(fauxFetch({ [STYLE_PLAN_URL]: STYLE, [TILEJSON_PLAN_URL]: "panne" }).f);
    assert.equal(a?.sources.openmaptiles.url, TILEJSON_PLAN_URL);
    assert.equal(await telechargerStylePlan(fauxFetch({ [STYLE_PLAN_URL]: 500, [TILEJSON_PLAN_URL]: TJ }).f), null);
    assert.equal(await telechargerStylePlan(fauxFetch({ [STYLE_PLAN_URL]: "panne", [TILEJSON_PLAN_URL]: TJ }).f), null);
    assert.equal(await telechargerStylePlan(fauxFetch({ [STYLE_PLAN_URL]: { pas: "un style" }, [TILEJSON_PLAN_URL]: TJ }).f), null);
  });

  await test("le style préchargé est REPRIS par la carte (une seule demande), un échec n'est pas gardé, 30 min max", async () => {
    oublierStylePlan();
    const ok = fauxFetch({ [STYLE_PLAN_URL]: STYLE, [TILEJSON_PLAN_URL]: TJ });
    const t0 = 1_000_000;
    const p1 = styleBrutPlan(ok.f, t0);
    const p2 = styleBrutPlan(ok.f, t0 + 1000);
    assert.equal(p1, p2, "la carte relance sa propre demande au lieu de reprendre le préchargement");
    await p1;
    assert.equal(ok.appels.length, 2);
    await styleBrutPlan(ok.f, t0 + 31 * 60_000);
    assert.equal(ok.appels.length, 4, "un style gardé plus de 30 min : le chemin daté des tuiles finirait en 404");

    oublierStylePlan();
    const ko = fauxFetch({ [STYLE_PLAN_URL]: "panne", [TILEJSON_PLAN_URL]: "panne" });
    assert.equal(await styleBrutPlan(ko.f, t0), null);
    await new Promise((r) => setTimeout(r, 0));
    await styleBrutPlan(ko.f, t0 + 1);
    assert.equal(ko.appels.length, 4, "un échec est gardé : plus aucune carte vectorielle jusqu'au rechargement");
    oublierStylePlan();
  });

  await test("CarteDirect reprend le style partagé au lieu de refaire sa propre demande", () => {
    const carte = codeNu("src/components/ghost-runner/CarteDirect.tsx");
    const charge = carte.slice(carte.indexOf("async function stylePlan()"), carte.indexOf("export function CarteDirect"));
    assert.match(charge, /await styleBrutPlan\(\)/);
    assert.ok(!/fetch\(STYLE_PLAN_URL\)/.test(carte), "CarteDirect télécharge de nouveau le style de son côté, après MapLibre");
    assert.match(charge, /if \(!brut\) return styleRepli\(\);/, "un style indisponible n'a plus de repli");
    assert.match(charge, /catch \{\s*\n\s*return styleRepli\(\);/, "une panne n'a plus de repli");
    assert.match(charge, /stylePacevo\(brut/, "le style n'est plus repeint (ou plus sur une copie)");
    assert.match(charge, /export function prechaufferCarte\(\)[\s\S]{0,300}maplibregl\.prewarm\(\)/, "les workers de MapLibre ne démarrent plus avant la carte");
  });

  await test("dès son évaluation, la page de la Carte lance en parallèle constructeur, carte et style", () => {
    const lazy = codeNu("src/components/trail/TrailBuilderLazy.tsx");
    const i = lazy.indexOf('if (typeof window !== "undefined") {');
    assert.ok(i > 0 && i < lazy.indexOf("export function TrailBuilderLazy"), "le préchargement n'est plus au niveau du module (il attendrait le montage)");
    const bloc = lazy.slice(i, lazy.indexOf("}", lazy.indexOf("prechaufferCarte")) + 1);
    assert.match(bloc, /prechargerStylePlan\(\);/, "le style n'est plus demandé tôt");
    assert.match(bloc, /void import\("\.\/TrailBuilder"\)\.catch\(/, "le code du constructeur n'est plus demandé tôt, ou son échec n'est plus rattrapé (rejet non géré → error_logs)");
    assert.match(bloc, /import\("@\/components\/ghost-runner\/CarteDirect"\)[^;]*\.catch\(/, "l'échec du préchargement de la carte n'est plus rattrapé");
    assert.match(bloc, /import\("@\/components\/ghost-runner\/CarteDirect"\)\.then\(\(m\) => m\.prechaufferCarte\(\)\)/, "MapLibre n'est plus demandé en même temps que le constructeur");
  });

  await test("la page ouvre la connexion à OpenFreeMap d'emblée, et ses lectures partent ensemble", () => {
    const page = codeNu("src/app/dashboard/trail/page.tsx");
    assert.match(page, /preconnect\("https:\/\/tiles\.openfreemap\.org", \{ crossOrigin: "anonymous" \}\)/,
      "plus de préconnexion (ou sans `anonymous` : la connexion ne servirait pas aux fetch CORS de MapLibre)");
    const pa = page.indexOf("await Promise.all([");
    assert.ok(pa > 0, "les lectures de la page ne sont plus groupées");
    const bloc = page.slice(pa, page.indexOf("]);", pa));
    for (const l of ['from("profiles")', "getAccountLang(", 'from("activity_tracks")'])
      assert.ok(bloc.includes(l), `${l} est de nouveau lu à part, après les autres`);
    // Une seule attente en base après l'identification : pas de `await sb.from` isolé.
    assert.ok(!/await sb\.from\(/.test(page), "une lecture en base attend de nouveau la précédente");
  });

  await test("l'attente a la forme de la carte : squelette de route + chargements dynamiques", () => {
    assert.ok(existsSync("src/app/dashboard/trail/loading.tsx"), "l'onglet Carte retombe sur la grille générique du tableau de bord");
    assert.match(codeNu("src/app/dashboard/trail/loading.tsx"), /<SqueletteCarte \/>/);
    assert.match(codeNu("src/app/dashboard/trail/loading.tsx"), /preconnect\("https:\/\/tiles\.openfreemap\.org", \{ crossOrigin: "anonymous" \}\)/,
      "le squelette (envoyé avant la page) n'ouvre plus la connexion à OpenFreeMap");
    const sq = codeNu("src/components/trail/SqueletteCarte.tsx");
    const tb = codeNu("src/components/trail/TrailBuilder.tsx");
    // Même boîte que la section du constructeur : rien ne saute quand la carte arrive.
    const boite = "relative isolate -mx-3 h-[calc(100dvh-12rem)] min-h-[520px] overflow-hidden";
    assert.ok(sq.includes(boite) && tb.includes(boite), "le squelette n'a plus la taille de la carte : la page saute à son arrivée");
    assert.ok(!/useState|useEffect|"use client"/.test(sq), "le squelette doit pouvoir être rendu côté serveur, sans état");
    assert.match(codeNu("src/components/trail/TrailBuilderLazy.tsx"), /loading: \(\) => <SqueletteCarte \/>/);
    assert.match(tb, /import\("@\/components\/ghost-runner\/CarteDirect"\)[\s\S]{0,120}ssr: false,\s*\n\s*loading: \(\) => <div[^>]*bg-\[#f2f1ed\]/, "la zone de la carte est blanche pendant l'arrivée de MapLibre");
  });

  await test("dernière position : arrondie à ≈ 1 km, oubliée après 30 jours, jamais absurde", () => {
    const t = 1_800_000_000_000;
    const brut = enregistrementPosition(49.443232, 1.099971, t);
    assert.ok(brut);
    const v = JSON.parse(brut!);
    assert.equal(v.lat, 49.44, "la position est écrite au mètre près sur l'appareil");
    assert.equal(v.lon, 1.1);
    assert.deepEqual(lirePositionEnregistree(brut, t + 1000), { lat: 49.44, lon: 1.1 });
    assert.equal(lirePositionEnregistree(brut, t + 31 * 24 * 3600_000), null, "une position d'il y a un mois ouvre encore la carte");
    assert.equal(lirePositionEnregistree(brut, t - 3600_000), null, "une date dans le futur est acceptée");
    assert.equal(enregistrementPosition(NaN, 2), null);
    assert.equal(enregistrementPosition(120, 2), null, "une latitude hors bornes est écrite");
    assert.equal(enregistrementPosition(0, 0), null, "le point (0, 0) — GPS non initialisé — ouvrirait la carte dans le golfe de Guinée");
    assert.equal(lirePositionEnregistree("pas du json", t), null);
    assert.equal(lirePositionEnregistree(JSON.stringify({ lat: "49", lon: 1, t }), t), null);
    assert.equal(lirePositionEnregistree(null, t), null);
  });

  await test("le constructeur s'ouvre sur la dernière position SANS attendre le GPS, et l'efface à la déconnexion", () => {
    const tb = codeNu("src/components/trail/TrailBuilder.tsx");
    assert.match(tb, /const \[centre\] = useState\(\(\) => dernierePositionCarte\(\) \?\? centrePage \?\? null\);/,
      "la carte n'ouvre plus d'emblée sur la dernière position connue");
    assert.ok((tb.match(/noterPositionCarte\(p\.lat, p\.lng\)/g) ?? []).length >= 2, "une lecture du GPS n'est plus retenue pour la prochaine ouverture");
    // Le cadrage n'est pas une position : le point bleu ne se pose JAMAIS sur la position gardée.
    assert.ok(!/setMaPosition\([^)]*centre/.test(tb), "le point bleu est posé sur la position gardée : l'athlète se verrait où il n'est peut-être plus");
    assert.match(tb, /if \(centre && distanceKm\(\{ lat: centre\.lat, lng: centre\.lon \}, p\) < 1\.5\) return;/,
      "la carte revole vers une position qu'elle montre déjà");
    const dec = codeNu("src/lib/auth/deconnexion.ts");
    assert.match(dec, /localStorage\.removeItem\(CLE_POSITION_CARTE\)/, "la position reste sur l'appareil après la déconnexion");
    assert.equal(CLE_POSITION_CARTE, "pacevo_carte_position");
  });

  console.log(`\n${passed} test(s) passé(s), ${fails.length} échec(s)`);
  if (fails.length) { for (const f of fails) console.log("  ✗ " + f); process.exit(1); }
}
void main();
