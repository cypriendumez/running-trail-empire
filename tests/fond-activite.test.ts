/**
 * LA CARTE IGN POUR LA MONTAGNE (Cyprien, 30/11/2026) : trail, randonnée et VTT ouvrent le
 * créateur de parcours sur le Plan IGN ; la course et le vélo gardent le plan Pacevo. Hors
 * de France l'IGN n'est pas proposé : l'écran retombe sur le plan Pacevo. Un fond choisi à
 * la main n'est jamais repris.
 *
 *   npx tsx tests/fond-activite.test.ts
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fondParDefaut } from "../src/lib/trail/fondParActivite";
import { fondsDisponibles } from "../src/lib/courses/fondsCarte";

let passed = 0; const fails: string[] = [];
function test(nom: string, fn: () => void) {
  try { fn(); passed++; console.log("  ✓ " + nom); }
  catch (e) { fails.push(`${nom} — ${(e as Error).message.split("\n")[0]}`); console.log("  ✗ " + nom + "\n      " + (e as Error).message.split("\n")[0]); }
}
const code = (p: string) => readFileSync(p, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");

console.log("\nFond de carte selon l'activité");

test("trail, randonnée et VTT → Plan IGN ; course et vélo → plan Pacevo", () => {
  for (const a of ["trail", "marche", "vtt"]) assert.equal(fondParDefaut(a), "ign-plan", a);
  for (const a of ["course", "velo", "inconnue"]) assert.equal(fondParDefaut(a), "plan", a);
});

test("en France le Plan IGN est proposé ; hors de France il ne l'est pas (repli sur le plan Pacevo)", () => {
  const chamonix = fondsDisponibles(undefined, [45.932, 6.845]);
  assert.ok(chamonix.some((f) => f.id === "ign-plan"), "le Plan IGN n'est pas proposé à Chamonix");
  const zermatt = fondsDisponibles(undefined, [46.02, 7.75]);
  assert.ok(!zermatt.some((f) => f.id === "ign-plan"), "le Plan IGN est proposé en Suisse");
  // Le repli de TrailBuilder : `fondsDispo.find(...) ?? fondsDispo[0]`, qui doit être le plan Pacevo.
  assert.equal(zermatt[0]?.id, "plan");
});

test("le créateur de parcours applique le défaut à chaque activité, sauf après un choix manuel", () => {
  const src = code("src/components/trail/TrailBuilder.tsx");
  assert.match(src, /useEffect\(\(\) => \{\s*if \(!fondManuel\.current\) setFondCarte\(fondParDefaut\(activity\)\);\s*\}, \[activity\]\);/);
  assert.match(src, /onFond=\{\(id\) => \{ fondManuel\.current = true; setFondCarte\(id\); \}\}/);
  assert.match(src, /const fondChoisi: FondCarte = fondsDispo\.find\(\(f\) => f\.id === fondCarte\) \?\? fondsDispo\[0\];/);
});

console.log(`\n${passed} test(s) passé(s), ${fails.length} échec(s)`);
if (fails.length) { for (const f of fails) console.log("  ✗ " + f); process.exit(1); }
