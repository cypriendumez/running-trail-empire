/**
 * L'ÉCRAN « ENREGISTRER » PARLE DU COUREUR, PAS D'UN COUREUR MOYEN (revue du 06/12/2026).
 *   • les objectifs du haut étaient écrits en dur (« 5 km sub 20 », « Marathon sub 3h30 ») ;
 *   • l'allure de départ était 6:00/km pour tous (plus lente que la récup d'un coureur à 19,5 de VMA) ;
 *   • « Marathon » puis « Z4 Seuil » réglait un marathon en 2h26 sans un mot ;
 *   • aucun titre ; « Z2 Aérobie » d'un onglet, « Z2 Endurance » de l'autre ; « 19.5 » à la place de « 19,5 ».
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { predictRaceSec } from "../src/lib/running/fitness";
import { GX } from "../src/components/ghost-runner/ghostI18n";

let ok = 0; const echecs: string[] = [];
function test(nom: string, fn: () => void) {
  try { fn(); ok++; console.log(`  ✓ ${nom}`); }
  catch (e) { echecs.push(`${nom} — ${(e as Error).message}`); console.log(`  ✗ ${nom}`); }
}
const codeNu = (f: string) => readFileSync(f, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/\{\/\*[\s\S]*?\*\/\}/g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
const gr = codeNu("src/components/ghost-runner/GhostRunner.tsx");
const page = codeNu("src/app/dashboard/ghost-runner/page.tsx");
console.log("\nENREGISTRER — LES CHIFFRES DU COUREUR");

test("les objectifs du haut sont SES temps prédits, plus des objectifs écrits en dur", () => {
  assert.doesNotMatch(gr, /sub 20|sub 45|sub 1h45|sub 3h30|targetTime: (1200|2700|6300|12600|10800)\b/, "des objectifs génériques sont revenus");
  assert.match(gr, /DISTANCES_PREDITES\.map\(\(p\) => \(\{ \.\.\.p, sec: Math\.round\(predictRaceSec\(vma, p\.distance, socle\)\) \}\)\)/);
  assert.match(gr, /const predits = vma != null\s*\?/, "sans VMA, des temps seraient inventés");
  assert.match(gr, /\{predits\.length > 0 && \(/);
  // Le socle vient des vraies séances, lu côté serveur, comme la carte « Vitesse & prédictions ».
  assert.match(page, /socle=\{eSocle \? null : socleDesSeances\(/);
  // Ce que la VMA dit vraiment : 19,5 km/h court le 5 km bien sous les 20 min de l'ancien objectif.
  assert.ok(predictRaceSec(19.5, 5) < 1200 - 60);
});

test("l'allure de départ est SON endurance, pas 6:00/km pour tous", () => {
  assert.doesNotMatch(gr, /const \[targetTime, setTargetTime\] = useState\(3600\)/);
  assert.match(gr, /useState\(\(\) => \(vmaEff != null \? Math\.round\(\(10 \/ \(vmaEff \* PCT_VMA_DEPART\)\) \* 3600\) : 3600\)\)/);
  assert.match(gr, /export const PCT_VMA_DEPART = 0\.675;/, "le départ sort de l'endurance (Z2, 60–75 % de la VMA)");
});

test("une allure plus rapide que le temps prédit sur la distance est DITE", () => {
  assert.match(gr, /const tropRapide = targetMode === "pace" && !libre && tempsPreditIci > 0 && targetTime < tempsPreditIci \* 0\.99/);
  assert.match(gr, /\{tropRapide > 0 && \(\s*<p role="status"/, "l'avertissement ne s'affiche pas, ou affiche « 0 » quand il n'y a rien à dire");
  // Vu en ligne le 06/12/2026 : `{tropRapide && (…)}` affichait « 0 » sous les réglages.
  assert.doesNotMatch(gr, /\{(tropRapide|tempsPreditIci|predits\.length) && /, "un nombre devant && s'affiche « 0 » à l'écran");
  assert.match(gr, /tg\("pr\.tropRapide", \{ d: distance\.toLocaleString\(lang\), t: formatTime\(tropRapide\) \}\)/);
});

test("l'écran dit ce qu'il fait, et une zone porte le même nom dans les deux onglets", () => {
  assert.match(gr, /<h1 className="[^"]*">\{d\["pg\.titre"\]\}<\/h1>/);
  assert.doesNotMatch(gr, /d\["ep\.2"\]|label: "VMA"/, "une zone d'allure a de nouveau son propre nom");
  assert.match(gr, /\{ label: d\["hz\.2"\], lo: 0\.60, hi: 0\.75/);
  assert.match(gr, /\{ label: d\["hz\.5"\], lo: 0\.92, hi: 1\.00/);
  assert.match(gr, /text-zinc-900">\{distance\.toLocaleString\(lang\)\}<span/, "la distance s'affiche « 42.2 » en français");
  assert.match(gr, /VMA \{vma\.toLocaleString\(lang\)\} km\/h/, "la VMA ne s'affiche pas dans le format de la langue (19,5 en français)");
  for (const l of ["fr", "en", "de", "es", "pt"] as const) {
    const t = GX[l] as Record<string, string>;
    for (const k of ["pg.titre", "pg.sous", "pr.titre", "pr.tropRapide"]) assert.ok(t[k]?.trim(), `${l} : ${k} manque`);
    assert.match(t["pr.tropRapide"], /\{d\}.*\{t\}/, `${l} : la distance ou le temps manque à l'avertissement`);
  }
});

console.log(`\n${ok} test(s) passé(s), ${echecs.length} échec(s)`);
if (echecs.length) { for (const e of echecs) console.log("  ✗ " + e); process.exit(1); }
