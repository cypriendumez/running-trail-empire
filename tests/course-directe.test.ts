/**
 * LA COURSE EN DIRECT SUR L'ÉCRAN VERROUILLÉ (22/12/2026).
 *   npx tsx tests/course-directe.test.ts
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { afficherCourse, doitEnvoyer, INTERVALLE_MS, terminerCourse, vibrer, type CourseDirecte } from "../src/lib/natif/courseDirecte";

let passed = 0; const fails: string[] = [];
function test(nom: string, f: () => void) {
  try { f(); passed++; console.log("  ✓ " + nom); }
  catch (e) { fails.push(nom); console.log("  ✗ " + nom + "\n     " + (e as Error).message); }
}
const nu = (f: string) => readFileSync(f, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
const IOS = "appli/ios/App";

const appels: { m: string; o?: unknown }[] = [];
const module_ = {
  afficher: (o: unknown) => { appels.push({ m: "afficher", o }); return Promise.resolve({ affiche: true }); },
  terminer: () => { appels.push({ m: "terminer" }); return Promise.resolve(); },
  vibrer: (o: unknown) => { appels.push({ m: "vibrer", o }); return Promise.resolve(); },
};
const g = globalThis as unknown as { window?: unknown };
const c: CourseDirecte = { secondes: 10, enPause: false, distance: "0,03", allure: "5:12", uniteAllure: "/km", statut: "", libelleTemps: "Temps", libelleDistance: "Distance", libelleAllure: "Allure", texteSansNouvelles: "Ouvre Pacevo" };

test("sans le module (web, Android, ancienne appli), rien ne casse", () => {
  afficherCourse(c, 1); terminerCourse(); vibrer("etat");
  g.window = { Capacitor: { Plugins: {} } };
  afficherCourse(c, 1); terminerCourse(); vibrer("etat");
  assert.equal(appels.length, 0);
});

test("une mise à jour toutes les 5 s ; une pause ou une alerte part tout de suite", () => {
  g.window = { Capacitor: { Plugins: { CourseEnDirect: module_ } } };
  const t0 = 1_000_000;
  terminerCourse(); appels.length = 0;
  afficherCourse(c, t0); afficherCourse(c, t0 + 1000); afficherCourse(c, t0 + INTERVALLE_MS - 1);
  assert.equal(appels.length, 1, "les chiffres partent à chaque seconde");
  afficherCourse({ ...c, enPause: true }, t0 + INTERVALLE_MS - 1);
  assert.equal(appels.length, 2, "la pause attend la prochaine mise à jour");
  afficherCourse({ ...c, enPause: true, statut: "Signal GPS perdu" }, t0 + INTERVALLE_MS);
  assert.equal(appels.length, 3, "l'alerte attend");
  assert.equal(doitEnvoyer("a", "a", t0, t0 + 60_000), true, "une horloge du téléphone reculée gèle l'affichage");
});

test("la course suivante s'affiche au départ, même juste après la précédente", () => {
  terminerCourse(); appels.length = 0;
  afficherCourse(c, 2_000_000); terminerCourse(); afficherCourse(c, 2_000_500);
  assert.deepEqual(appels.map((a) => a.m), ["afficher", "terminer", "afficher"]);
});

test("la page et l'appli iPhone parlent des mêmes champs", () => {
  const swift = nu(`${IOS}/App/CourseEnDirect.swift`);
  for (const k of Object.keys(c)) assert.match(swift, new RegExp(`call\\.get(Int|Bool|String)\\("${k}"\\)`), `« ${k} » n'est pas lu par le module iPhone`);
  for (const m of Object.keys(module_)) {
    assert.ok(swift.includes(`CAPPluginMethod(name: "${m}"`), `« ${m} » n'est pas déclaré à Capacitor`);
    assert.ok(swift.includes(`@objc func ${m}(_ call: CAPPluginCall)`), `« ${m} » n'existe pas`);
  }
  assert.match(swift, /jsName = "CourseEnDirect"/);
  assert.match(nu(`${IOS}/App/SceneDelegate.swift`), /registerPluginInstance\(CourseEnDirect\(\)\)/, "le module n'est pas enregistré : la page ne le verrait jamais");
});

test("une longue pause ne passe pas pour une appli muette", () => {
  const g = readFileSync("src/components/ghost-runner/GhostRunner.tsx", "utf8");
  assert.match(g, /if \(phase !== "running" \|\| !enPauseDirect\) return;\s*const i = setInterval\(\(\) => setBattement/);
  assert.match(g, /gpsPerdu, battement, positionCarte\]\);/);
  assert.match(readFileSync("appli/ios/App/App/CourseEnDirect.swift", "utf8"), /etat\.enPause \? Self\.delaiEnPause : Self\.delaiSansNouvelles/);
});

test("écran verrouillé, le chrono suit l'heure du téléphone, pas une minuterie retenue par iOS", () => {
  const g = readFileSync("src/components/ghost-runner/GhostRunner.tsx", "utf8");
  assert.match(g, /const retard = enPauseDirect \? 0 : Math\.max\(0, Math\.floor\(\(Date\.now\(\) - horlogeRef\.current\) \/ 1000\)\);/);
  assert.match(g, /secondes: elapsedRef\.current \+ retard, enPause/);
});

test("une page rechargée enlève la course restée affichée", () => {
  assert.match(readFileSync("src/components/ghost-runner/GhostRunner.tsx", "utf8"), /useEffect\(\(\) => \{ terminerCourse\(\); \}, \[\]\);/);
});

test("ni fréquence cardiaque, ni position sur l'écran verrouillé", () => {
  for (const f of ["src/lib/natif/courseDirecte.ts", `${IOS}/Partage/CourseAttributes.swift`, `${IOS}/CourseEcran/CourseEcran.swift`])
    assert.doesNotMatch(nu(f), /bpm|cardia|liveHr|latitude|longitude|\blat\b/i, f);
  const g2 = nu("src/components/ghost-runner/GhostRunner.tsx");
  const appel = g2.slice(g2.indexOf("afficherCourse({"), g2.indexOf("});", g2.indexOf("afficherCourse({")));
  assert.ok(appel.length > 100);
  assert.doesNotMatch(appel, /liveHr|bpm|Pos\b/);
  assert.match(appel, /distance: mesure \? [^,]+, lang, 2\) : "—"/, "sans GPS, une distance de 0 passerait pour une mesure");
});

test("une course finie quitte l'écran verrouillé, et une appli fermée l'avoue", () => {
  assert.match(nu("src/components/ghost-runner/GhostRunner.tsx"), /if \(phase !== "running"\) return;\s*vibrer\("etat"\);\s*return terminerCourse;\s*\}, \[phase\]\);/);
  const swift = nu(`${IOS}/App/CourseEnDirect.swift`);
  assert.match(swift, /override public func load\(\) \{\s*enfiler \{ if #available\(iOS 16\.2, \*\) \{ await ActiviteCourse\.terminer\(\) \} \}/, "une course restée d'un lancement précédent tournerait sans fin");
  assert.match(swift, /ActivityContent\(state: etat, staleDate: perimeeA\)/);
  assert.match(nu(`${IOS}/CourseEcran/CourseEcran.swift`), /contexte\.isStale \? contexte\.attributes\.texteSansNouvelles/);
});

test("écran atténué : le temps envoyé par l'appli, pas le chrono d'iOS (jusqu'à 4 minutes de trop)", () => {
  const ecran = nu(`${IOS}/CourseEcran/CourseEcran.swift`);
  const chrono = ecran.slice(ecran.indexOf("struct Chrono: View"), ecran.indexOf("struct Chiffre<"));
  assert.match(chrono, /@Environment\(\\\.isLuminanceReduced\) private var attenue/);
  assert.match(chrono, /if fige \|\| etat\.enPause \|\| attenue \{\s*Text\(Self\.texte\(etat\.secondes\)\)\s*\} else \{\s*Text\(timerInterval:/);
  assert.match(ecran, /Chrono\(etat: etat, fige: contexte\.isStale\)/);
  assert.equal(ecran.match(/Text\(timerInterval:/g)?.length, 1, "un chrono d'iOS affiché hors de `Chrono` échapperait à la règle");
  // À l'arrêt, seule la position bouge encore : sans elle, ce temps resterait figé.
  const ghost = nu("src/components/ghost-runner/GhostRunner.tsx");
  const envoi = ghost.slice(ghost.indexOf("afficherCourse({"));
  assert.match(envoi.slice(0, envoi.indexOf("]);") + 3), /\}, \[phase, elapsed, [^\]]*\bpositionCarte\]\);$/);
  assert.match(ghost, /function montrerPosition\(lat: number, lng: number\) \{\s*setPositionCarte\(\[lat, lng\]\);/);
});

test("le projet Xcode construit l'extension, l'embarque, et le droit d'afficher est déclaré", () => {
  const pbx = readFileSync(`${IOS}/App.xcodeproj/project.pbxproj`, "utf8");
  assert.match(pbx, /productType = "com\.apple\.product-type\.app-extension"/);
  assert.match(pbx, /CourseEcran\.appex in Embed Foundation Extensions \*\/,\s*\);/);
  assert.match(pbx, /dstSubfolderSpec = 13;/);
  assert.equal(pbx.match(/CourseAttributes\.swift in Sources \*\/,/g)?.length, 2, "le modèle doit être compilé dans l'appli ET dans l'extension");
  const ids = [...pbx.matchAll(/PRODUCT_BUNDLE_IDENTIFIER = ([^;]+);/g)].map((m) => m[1]);
  assert.deepEqual([...new Set(ids)].sort(), ["fr.pacevo.app", "fr.pacevo.app.course"], "Apple exige un identifiant d'extension préfixé par celui de l'appli");
  assert.equal(new Set([...pbx.matchAll(/MARKETING_VERSION = ([^;]+);/g)].map((m) => m[1])).size, 1, "version différente entre l'appli et l'extension");
  assert.match(readFileSync(`${IOS}/App/Info.plist`, "utf8"), /<key>NSSupportsLiveActivities<\/key>\s*<true\/>/);
});

console.log(`\n${passed} test(s) passé(s), ${fails.length} échec(s)`);
if (fails.length) { for (const f of fails) console.log("  ✗ " + f); process.exit(1); }
