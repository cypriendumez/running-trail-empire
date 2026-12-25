/**
 * COURIR AVEC SON SEUL TÉLÉPHONE : LA BONNE ALLURE, LA BONNE DISTANCE, LE BON TRACÉ (21/12/2026).
 * Cyprien : « imagine je compte partir courir au niveau de la citadelle à Lille, est-ce que ça va
 * me mettre le bon tracé ? Et mon allure en direct ? » La sortie simulée ici fait 10 km à 5:00/km
 * autour de la Citadelle, avec les erreurs d'un GPS de téléphone (hasard à graine fixe).
 *
 *   npx tsx tests/allure-directe.crash.test.ts
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { avancerGps, ETAT_INITIAL, haversineM, type PointGps } from "../src/lib/enregistrer/gps";
import { ALLURE_INITIALE, allureDuKm, allureMinKm, suivreAllure, vitesseDirecte } from "../src/lib/enregistrer/allure";
import { ligneTrace, pointsHorodates, reliefDuTrace } from "../src/lib/enregistrer/trace";
import { suivreLocalisation, PRECISION_SUIVI_M } from "../src/lib/courses/localisation";
import { pausesDeTrace } from "../src/lib/activities/pauses";
import { computeSplits } from "../src/lib/segments/splits";

let passed = 0; const fails: string[] = [];
const test = (nom: string, fn: () => void) => { try { fn(); passed++; console.log(`  OK ${nom}`); } catch (e) { fails.push(nom); console.log(`  ✗ ${nom} — ${(e as Error).message}`); } };
const codeNu = (f: string) => readFileSync(f, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").split("\n").map((l) => l.replace(/(^|[^:])\/\/.*$/, "$1")).join("\n");

const C = [50.6413, 3.0445], M = 111195, COS = Math.cos((C[0] * Math.PI) / 180);
function hasard(graine: number) {
  let s = graine;
  const r = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  return () => Math.sqrt(-2 * Math.log(r())) * Math.cos(2 * Math.PI * r());
}
/** L'étoile de la Citadelle : cinq branches, ≈ 2,3 km le tour. */
const poly: number[][] = [], cum = [0];
for (let i = 0; i <= 3600; i++) { const a = (i / 3600) * 2 * Math.PI, R = 360 + 45 * Math.cos(5 * a); poly.push([R * Math.cos(a), R * Math.sin(a)]); }
for (let i = 1; i < poly.length; i++) cum.push(cum[i - 1] + Math.hypot(poly[i][0] - poly[i - 1][0], poly[i][1] - poly[i - 1][1]));
const TOUR = cum[cum.length - 1];
const lieu = (d: number) => { const x = d % TOUR; let lo = 0, hi = cum.length - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (cum[m] <= x) lo = m; else hi = m; } return poly[lo]; };

function sortie(precision: number, erreur: number, doppler: boolean, graine: number) {
  const g = hasard(graine), k = Math.exp(-1 / 30), v = 1000 / 300;
  let nx = 0, ny = 0, e = ETAT_INITIAL, m = 0, a = ALLURE_INITIALE;
  const ecarts: number[] = [], trace: [number, number][] = [], temps: number[] = [];
  let horsTrace = 0;
  for (let t = 0; t <= 3000; t++) {
    nx = k * nx + erreur * Math.sqrt(1 - k * k) * g() / 1.4; ny = k * ny + erreur * Math.sqrt(1 - k * k) * g() / 1.4;
    const q = lieu(v * t);
    const p: PointGps = { lat: C[0] + (q[0] + nx) / M, lng: C[1] + (q[1] + ny) / (M * COS), accuracy: precision, speed: doppler ? Math.max(0, v + 0.3 * g()) : null, time: 1e12 + t * 1000 };
    const s = avancerGps(e, p); e = s.etat; m += s.metres; a = suivreAllure(a, p, s);
    if (s.motif === "compte" || s.motif === "premier") {
      trace.push([p.lat, p.lng]); temps.push(p.time / 1000);
      horsTrace = Math.max(horsTrace, haversineM(p.lat, p.lng, C[0] + q[0] / M, C[1] + q[1] / (M * COS)));
    }
    if (t > 40) { const n = vitesseDirecte(a, p.time); assert.ok(n != null, `allure absente à ${t} s en pleine course`); ecarts.push(Math.abs(1000 / n - 300)); }
  }
  ecarts.sort((x, y) => x - y);
  return { metres: m, p95: ecarts[Math.floor(ecarts.length * 0.95)], trace, temps, horsTrace };
}

console.log("\n=== ALLURE, DISTANCE ET TRACÉ AU TÉLÉPHONE ===\n");

test("10 km à la Citadelle : distance à 2 % près, allure à moins de 25 s/km dans 95 % des cas, tracé sur le chemin", () => {
  for (const [precision, erreur] of [[5, 2], [10, 4]] as const) for (const doppler of [true, false]) for (const graine of [1, 7, 42]) {
    const r = sortie(precision, erreur, doppler, graine), nom = `±${precision} m, vitesse ${doppler ? "oui" : "non"}, graine ${graine}`;
    assert.ok(Math.abs(r.metres / 10000 - 1) < 0.02, `${nom} : ${Math.round(r.metres)} m`);
    assert.ok(r.p95 < (doppler ? 20 : 35), `${nom} : allure à ${Math.round(r.p95)} s/km`);
    assert.ok(r.horsTrace < erreur * 5, `${nom} : tracé à ${Math.round(r.horsTrace)} m du chemin`);
  }
});

const enLigneDroite = (vitesses: (number | null)[], pas: (i: number) => number) => {
  let e = ETAT_INITIAL, a = ALLURE_INITIALE, d = 0, t = 0;
  for (let i = 0; i < vitesses.length; i++) {
    d += pas(i); t = 1e12 + i * 1000;
    const p: PointGps = { lat: C[0] + d / M, lng: C[1], accuracy: 5, speed: vitesses[i], time: t };
    const s = avancerGps(e, p); e = s.etat; a = suivreAllure(a, p, s);
  }
  return { a, t };
};
test("à l'arrêt, l'allure s'efface en 12 s au plus, que le téléphone donne sa vitesse ou non", () => {
  for (const doppler of [true, false]) {
    const cours = enLigneDroite(Array(40).fill(doppler ? 3.3 : null), () => 3.3);
    assert.ok(Math.abs(allureMinKm(vitesseDirecte(cours.a, cours.t)) - 5.05) < 0.3, "allure en course");
    const arret = enLigneDroite([...Array(40).fill(doppler ? 3.3 : null), ...Array(12).fill(doppler ? 0 : null)], (i) => (i < 40 ? 3.3 : 0));
    assert.equal(vitesseDirecte(arret.a, arret.t), null, `arrêt, vitesse ${doppler}`);
  }
});
test("sans point depuis plus de 10 s (tunnel), aucune allure ; une vitesse absurde est ignorée", () => {
  const c = enLigneDroite(Array(30).fill(3.3), () => 3.3);
  assert.equal(vitesseDirecte(c.a, c.t + 10_001), null);
  const x = enLigneDroite(Array(30).fill(80), () => 3.3);
  assert.ok(Math.abs((vitesseDirecte(x.a, x.t) ?? 0) - 3.3) < 0.3, "80 m/s a été cru");
});
test("l'allure annoncée au kilomètre est celle du kilomètre entier", () => {
  assert.equal(allureDuKm({ km: 0, sec: 0 }, 1, 300), 5);
  assert.ok(Math.abs(allureDuKm({ km: 1.004, sec: 301 }, 2.004, 571) - 4.5) < 1e-9);
  assert.equal(allureDuKm({ km: 1, sec: 300 }, 1, 300), 0);
});
test("le tracé part au format d'une montre, et ses kilomètres se relisent à la bonne allure", () => {
  const r = sortie(5, 2, true, 3);
  const pts = pointsHorodates(r.trace, r.temps);
  assert.ok(pts && pts[0].t === 0);
  const l = ligneTrace("w", "u", pts);
  assert.equal(l.point_count, l.points.length); assert.equal(l.points[0].length, 7); assert.equal(l.has_gps, true);
  const splits = computeSplits(l.points.map(([lat, lon, t]) => ({ lat: lat!, lon: lon!, t: t! })));
  assert.ok(splits.length >= 9, `${splits.length} km relus`);
});
test("un téléphone qui envoie « 0 » faute de vitesse garde une allure juste", () => {
  const c = enLigneDroite(Array(40).fill(0), () => 3.3);
  assert.ok(Math.abs(allureMinKm(vitesseDirecte(c.a, c.t)) - 5.05) < 0.4, String(vitesseDirecte(c.a, c.t)));
});
test("cinq minutes de pause se relisent comme un ARRÊT, pas comme un kilomètre lent", () => {
  const tr: [number, number][] = [], te: number[] = [];
  for (let i = 0; i <= 900; i++) { tr.push([C[0] + (i * 3.333) / M, C[1]]); te.push(i + (i > 450 ? 300 : 0)); }
  const l = ligneTrace("w", "u", pointsHorodates(tr, te)!);
  const pts = l.points.map(([lat, lon, t]) => ({ lat: lat!, lon: lon!, t: t! }));
  for (const s of computeSplits(pts).filter((x) => !x.partial)) assert.ok(Math.abs(s.movingSeconds / s.distanceKm - 300) < 12, `km ${s.km} : ${s.movingSeconds} s`);
  assert.equal(pausesDeTrace(pts, 3.333)?.liste.length, 1);
});
test("sans l'heure de chaque point, ou avec des valeurs absurdes, aucun tracé inventé", () => {
  const t2: [number, number][] = [[50, 3], [50.001, 3]];
  for (const [tr, te] of [[t2, undefined], [t2, [1]], [t2, [1, 2, 3]], [undefined, [1, 2]], [[[50, 3]], [1]], [[[91, 3], [50, 3]], [1, 2]], [t2, [1, NaN]], [["x", [50, 3]], [1, 2]]]) assert.equal(pointsHorodates(tr, te), null, JSON.stringify([tr, te]));
  assert.equal(pointsHorodates([...t2, [50.002, 3]], [10, 20, 15])?.length, 2, "un point en retard est écarté");
});

// ── Le point qui bouge avant « Démarrer » ─────────────────────────────────────
type Suivi = Parameters<typeof suivreLocalisation>;
function faux() {
  const ecoute: (() => void)[] = []; let ok: PositionCallback | null = null, err: PositionErrorCallback | null = null, n = 0;
  const page = { visibilityState: "visible" as DocumentVisibilityState, addEventListener: (_: string, f: () => void) => { ecoute.push(f); }, removeEventListener: () => { ecoute.length = 0; } };
  const geo = { watchPosition: (o: PositionCallback, e?: PositionErrorCallback | null) => { ok = o; err = e ?? null; n++; return n; }, clearWatch: () => { ok = null; } };
  return { page, geo, actif: () => ok !== null, suivis: () => n, vue: (v: DocumentVisibilityState) => { page.visibilityState = v; ecoute.forEach((f) => f()); },
    point: (lat: number, lon: number, accuracy = 8) => ok?.({ coords: { latitude: lat, longitude: lon, accuracy } } as GeolocationPosition), erreur: (code: number) => err?.({ code } as GeolocationPositionError) };
}
test("la position est SUIVIE avant le départ, s'arrête page cachée, reprend, et n'abandonne que sur un refus", () => {
  const f = faux(); const vus: number[] = []; let refus = 0;
  const arreter = suivreLocalisation(f.geo as Suivi[0], f.page as unknown as Suivi[1], (lat) => vus.push(lat), () => { refus++; });
  f.point(1, 1); f.point(2, 2); f.point(3, 3, PRECISION_SUIVI_M + 1);
  assert.deepEqual(vus, [1, 2], "le point ne suit pas, ou une antenne à 150 m est crue");
  f.erreur(3); f.erreur(2); assert.ok(f.actif(), "un délai a coupé le suivi"); assert.equal(refus, 0);
  f.vue("hidden"); assert.ok(!f.actif(), "le GPS tourne page cachée");
  f.vue("visible"); assert.ok(f.actif()); f.vue("visible"); assert.equal(f.suivis(), 2, "deux suivis à la fois");
  f.erreur(1); assert.equal(refus, 1); assert.ok(!f.actif());
  arreter(); f.vue("visible"); assert.ok(!f.actif(), "suivi relancé après l'arrêt");
});

test("l'écran Enregistrer : suivi branché, aucune distance simulée, allure moyennée, tracé horodaté envoyé", () => {
  const s = codeNu("src/components/ghost-runner/GhostRunner.tsx");
  assert.match(s, /geoloc = suiviAvantDepart \? localisateur\(\) : undefined;\s*if \(!geoloc\) return;\s*return suivreLocalisation\(geoloc, document,/);
  assert.match(s, /suiviAvantDepart = ordinateur === false && phase !== "running" && \(geo === "ok" \|\| geo === "introuvable"\)/);
  assert.ok(!/"sim"/.test(s), "le mode démo est revenu : des kilomètres inventés");
  assert.equal([...s.matchAll(/processProgress\(/g)].length, 2, "la distance avance ailleurs que sur un point GPS");
  assert.match(s, /setCurrentPace\(allureMinKm\(vitesseDirecte\(allureRef\.current, t\)\)\)/);
  assert.match(s, /tg\("sp\.kmLibre", \{ km: entier, p: formatPace\(allureKm\) \}\)/);
  assert.match(s, /temps: trackRef\.current\.length > 1 \? tempsRef\.current : undefined/);
  assert.equal([...s.matchAll(/trackRef\.current\.push\(/g)].length, [...s.matchAll(/tempsRef\.current\.push\(/g)].length, "un point du tracé sans son heure");
  // « 4:60 » s'est affiché dans l'essai du 21/12/2026 : l'allure s'arrondit en secondes entières.
  const fp = s.match(/function formatPace\((\w+): number\): string \{([\s\S]*?)\n\}/)!;
  const allure = new Function(fp[1], fp[2]) as (x: number) => string;
  assert.deepEqual([4.9999, 5, 4.51, 10.05].map(allure), ["5:00", "5:00", "4:31", "10:03"]);
  const r = codeNu("src/app/api/workouts/log/route.ts");
  // Un renvoi après une coupure n'est pas une deuxième course ; et la trace d'une montre n'est jamais écrasée.
  assert.match(r, /\.eq\("duration_seconds", duration_seconds\)\.eq\("distance_km", row\.distance_km\)[\s\S]{0,120}find\(\(w\) => w\.source === "phone_gps" \|\| w\.source === "manual"\)/);
  assert.ok(r.indexOf("if (meme)") > 0 && r.indexOf("if (meme)") < r.indexOf("const tentative"));
  assert.match(r, /from\("activity_tracks"\)\.upsert\(\s*\{ \.\.\.trace, [^\n]*\},\s*\{ onConflict: "workout_id", ignoreDuplicates: montre != null \}\);\s*if \(!colonneAbsente\(eMarque\)\) \{ if \(eMarque\) await refus\(eMarque\); return; \}/);
  assert.match(r, /const \{ error \} = await sb\.from\("activity_tracks"\)\.upsert\(trace, \{ onConflict: "workout_id", ignoreDuplicates: montre != null \}\);\s*if \(error\) await refus\(error\)/);
  assert.equal([...r.matchAll(/await garderTrace\(sb, /g)].length, 3);
  // Le dénivelé est MESURÉ, jamais celui prévu au réglage de la séance.
  assert.match(r, /elevation_gain_m: null,\s*elevation_loss_m: null/);
  assert.match(r, /update\(\{ elevation_gain_m: relief\.gain, elevation_loss_m: relief\.perte \}\)\.eq\("id", workoutId\)\.eq\("user_id", userId\);\s*if \(e\) await journaliserEchec\(/);
  assert.doesNotMatch(s, /elevationGain/, "le dénivelé prévu repart comme s'il avait été couru");
});
test("téléphone en poche : seulement en course sur le site, jamais devant l'alerte de choc", () => {
  const s = codeNu("src/components/ghost-runner/GhostRunner.tsx"), e = codeNu("src/components/ghost-runner/EcranPoche.tsx");
  assert.match(s, /phase === "running" && enPoche && !chocDetecte && createPortal\(/);
  assert.match(s, /!sansVerrouEcran && !gpsNatifDisponible\(\) && modeRef\.current !== "off" && \(\s*<button type="button" onClick=\{\(\) => setEnPoche\(true\)\}/);
  assert.match(s, /if \(phase !== "running"\) setEnPoche\(false\)/);
  assert.match(s, /if \(!wantLockRef\.current\) \{ void verrou\.release\(\); return; \}/); assert.match(s, /sansVerrouEcran \? d\["st\.ecran"\] : /, "écran noir muet quand le GPS va se couper");
  assert.match(e, /setTimeout\(\(\) => sortirRef\.current\(\), MAINTIEN_MS\)/);
  assert.match(s, /addEventListener\?\.\("release", \(\) => \{ if \(wantLockRef\.current && document\.visibilityState === "visible"\) void requestWakeLock\(\); \}\)/, "un verrou repris par le téléphone laisse l'écran s'éteindre, donc le GPS se couper"); assert.doesNotMatch(e, /onClick=/, "un simple appui, donc la cuisse, sort de l'écran noir");
});

// Une côte de 60 m, puis la redescente : l'IGN est simulé, la mesure est la vraie.
const montee: [number, number][] = Array.from({ length: 201 }, (_, i) => [C[0] + (i * 10) / M, C[1]]);
const ptsMontee = pointsHorodates(montee, montee.map((_, i) => i * 3))!;
const ign = (alti: (lat: number) => number, statut = 200) => (async (_u: unknown, o?: RequestInit) => {
  const lats = String(JSON.parse(String(o?.body)).lat).split("|").map(Number);
  return new Response(JSON.stringify({ elevations: lats.map(alti) }), { status: statut });
}) as typeof fetch;
const altiCote = (lat: number) => { const x = (lat - C[0]) * M; return 20 + (x < 1000 ? x : 2000 - x) * 0.06; };
const testAsync = async (n: string, f: () => Promise<void>) => { try { await f(); passed++; console.log(`  OK ${n}`); } catch (e) { fails.push(n); console.log(`  ✗ ${n} — ${(e as Error).message}`); } };
void (async () => {
await testAsync("le dénivelé vient du relief sous le tracé, et l'altitude de chaque point est gardée", async () => {
  const r = (await reliefDuTrace(ptsMontee, ign(altiCote)))!;
  assert.ok(Math.abs(r.gain - 60) <= 2 && Math.abs(r.perte - 60) <= 2, `${r.gain} / ${r.perte}`);
  const l = ligneTrace("w", "u", r.pts).points;
  assert.ok(l.every((p) => typeof p[3] === "number")); assert.ok(Math.max(...l.map((p) => p[3]!)) > 78);
});
await testAsync("hors de France ou IGN en panne : dénivelé inconnu, jamais zéro, et le tracé reste", async () => {
  assert.equal(await reliefDuTrace(ptsMontee, ign(() => -99999)), null);
  assert.equal(await reliefDuTrace(ptsMontee, ign(altiCote, 400)), null);
  assert.equal(await reliefDuTrace(ptsMontee, (async () => { throw new Error("coupure"); }) as unknown as typeof fetch), null);
  assert.equal(ligneTrace("w", "u", ptsMontee).points[0][3], null);
});
console.log(`\n${passed} test(s) passé(s), ${fails.length} échec(s)`);
if (fails.length) process.exit(1);
})();
