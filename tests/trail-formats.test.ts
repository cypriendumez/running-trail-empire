/**
 * DURÉE ET ALLURE DE LA CARTE — crash-test du 06/12/2026 : 119,6 min s'affichait « 1h60 »,
 * une allure de 5,995 min/km « 5:60 ». On arrondit le total, puis on découpe.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { formatDuree, formatAllure } from "../src/lib/trail/formats";

let ok = 0; const echecs: string[] = [];
function test(nom: string, fn: () => void) {
  try { fn(); ok++; console.log(`  ✓ ${nom}`); }
  catch (e) { echecs.push(`${nom} — ${(e as Error).message}`); console.log(`  ✗ ${nom}`); }
}
console.log("\nCARTE — DURÉE ET ALLURE");

test("la durée ne dit jamais « 60 » minutes", () => {
  assert.equal(formatDuree(119.6), "2h00");
  assert.equal(formatDuree(59.6), "1h00");
  assert.equal(formatDuree(89.4), "1h29");
  assert.equal(formatDuree(15.3), "15 min");
  for (let m = 0.1; m < 600; m += 0.37) assert.doesNotMatch(formatDuree(m), /h60$|^60 min$/, `${m} min`);
});

test("sans tracé 0 min ; un tracé minuscule 1 min ; une valeur absurde « — »", () => {
  assert.equal(formatDuree(0), "0 min");
  assert.equal(formatDuree(0.3), "1 min");
  assert.equal(formatDuree(NaN), "—");
  assert.equal(formatDuree(-5), "—");
});

test("l'allure ne dit jamais « :60 »", () => {
  assert.equal(formatAllure(5.995), "6:00");
  assert.equal(formatAllure(5 + 27 / 60), "5:27");
  assert.equal(formatAllure(60 / 11), "5:27");
  assert.equal(formatAllure(0), "—");
  assert.equal(formatAllure(Infinity), "—");
  for (let a = 2; a < 20; a += 0.0013) assert.doesNotMatch(formatAllure(a), /:60$/, `${a} min/km`);
});

test("la Carte affiche par ces fonctions, plus par ses anciennes copies", () => {
  const tb = readFileSync("src/components/trail/TrailBuilder.tsx", "utf8").replace(/^\s*(\/\/|\*).*$/gm, "");
  assert.ok(!/function formatDuration|function formatPace/.test(tb), "une ancienne copie du format est revenue");
  assert.match(tb, /formatDuree\(durationMin\)/);
  assert.match(tb, /\{formatAllure\(paceMinPerKm\)\}/);
});

console.log(`\n${ok} test(s) passé(s), ${echecs.length} échec(s)`);
if (echecs.length) { for (const e of echecs) console.log("  ✗ " + e); process.exit(1); }
