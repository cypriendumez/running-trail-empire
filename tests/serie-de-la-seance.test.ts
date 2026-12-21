// Le verdict d'une série ne se dit que sous la séance de cette série (lib/coach/serieDeLaSeance).
// Cas réel (Cyprien, 20/12/2026) : « allure tenue du début à la fin de la série : la charge était bien
// calibrée » affiché sous 16 km d'endurance du 20/12 ; la série était celle du 13/12.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { estLaSeanceDeLaSerie } from "../src/lib/coach/serieDeLaSeance";

let passed = 0; const fails: string[] = [];
function test(nom: string, f: () => void) {
  try { f(); passed++; console.log("  ✓ " + nom); } catch (e) { fails.push(nom); console.log("  ✗ " + nom + "\n    " + (e as Error).message); }
}
const codeNu = (p: string) => readFileSync(p, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");

const serie = { date: "2026-12-13", distance_km: 10.5 };
const sortieLongue = { date: "2026-12-20", distance_km: 16 };

test("sortie d'endurance une semaine après la série : aucun verdict de série", () => {
  assert.equal(estLaSeanceDeLaSerie(sortieLongue, "2026-12-13", serie), false);
  assert.equal(estLaSeanceDeLaSerie(sortieLongue, "2026-12-13", undefined), false, "sans séance retrouvée, la date tranche");
});
test("la séance de la série elle-même : le verdict s'affiche", () => {
  assert.equal(estLaSeanceDeLaSerie(serie, "2026-12-13", serie), true);
  assert.equal(estLaSeanceDeLaSerie({ date: "2026-12-13T08:00:00Z" }, "2026-12-13", null), true);
});
test("deux séances le même jour : seulement celle de la série", () => {
  const footingDuSoir = { date: "2026-12-13", distance_km: 5 };
  assert.equal(estLaSeanceDeLaSerie(footingDuSoir, "2026-12-13", serie), false);
});
test("pas de série ou pas de séance : rien", () => {
  assert.equal(estLaSeanceDeLaSerie(serie, null, serie), false);
  assert.equal(estLaSeanceDeLaSerie(null, "2026-12-13", serie), false);
});
test("coachContext : le verdict de la dernière séance passe par la règle", () => {
  const c = codeNu("src/lib/ai/coachContext.ts");
  assert.match(c, /if \(qe\?\.repsSec\?\.length && qe\.fadeSec != null && estLaSeanceDeLaSerie\(w, qe\.date, seanceQualite\)\) \{\s*shows\.push\(verdictQualite/);
  assert.equal(c.match(/shows\.push\(verdictQualite/g)?.length, 1, "un autre verdict de série s'affiche sans la règle");
});

console.log(`\n${passed} test(s) passé(s), ${fails.length} échec(s)`);
if (fails.length) { for (const f of fails) console.log("  ✗ " + f); process.exit(1); }
