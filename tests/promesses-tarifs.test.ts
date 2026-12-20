// La page tarifs ne promet que ce que le code fait (20/12/2026).
// « Analyse IA de chaque séance » (Starter, Premium) : l'analyse ne part que sur un bouton, avec l'accord IA,
// et compte dans le quota du jour. Rien ne l'envoie d'office : la promesse est donc « à la demande ».
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

let passed = 0; const fails: string[] = [];
function test(nom: string, f: () => void) {
  try { f(); passed++; console.log("  ✓ " + nom); } catch (e) { fails.push(nom); console.log("  ✗ " + nom + "\n    " + (e as Error).message); }
}
const landing = readFileSync("src/components/landing/landingI18n.ts", "utf8");
const aide = readFileSync("src/data/helpKb.ts", "utf8");

test("aucune langue ne promet l'analyse IA de CHAQUE séance", () => {
  for (const motif of [/analyse[^"]{0,25}chaque séance/i, /analysis of (every|each) session/i, /Analyse jeder Einheit/i, /An[áa]lisis[^"]{0,20}cada sesi[óo]n/i, /An[áa]lise[^"]{0,20}cada treino/i]) {
    assert.doesNotMatch(landing, motif, String(motif));
  }
  assert.doesNotMatch(aide, /analyse[^.]{0,20}de chaque séance/i, "l'assistant de support le promet encore");
});
test("le code ne lance toujours pas l'analyse d'office (si cela change, la promesse peut redevenir « chaque séance »)", () => {
  const c = readFileSync("src/components/activity/AnalyseCoach.tsx", "utf8");
  assert.match(c, /onClick/, "l'analyse part d'un bouton");
});
test("l'aide ne promet plus le kiné IA, retiré (410)", () => {
  assert.doesNotMatch(aide, /kiné IA avec photo/i);
});

console.log(`\n${passed} test(s) passé(s), ${fails.length} échec(s)`);
if (fails.length) { for (const f of fails) console.log("  ✗ " + f); process.exit(1); }
