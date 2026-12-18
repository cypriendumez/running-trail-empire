// Crash tests du 15/12/2026 sur pacevo.fr : deux routes acceptaient ou traitaient mal des
// entrées invalides. Chaque assertion fige un défaut réellement constaté.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { jourCivilExiste } from "../src/lib/time/fuseau";

let passed = 0;
const fails: string[] = [];
function test(nom: string, f: () => void) {
  try { f(); passed++; console.log("  OK " + nom); } catch (e) { fails.push(`${nom} — ${(e as Error).message}`); console.log("  ✗ " + nom); }
}
const code = (p: string) => readFileSync(p, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");

test("un jour qui n'existe pas n'est pas une date", () => {
  assert.equal(jourCivilExiste("2027-02-31"), false, "le 31 février passe pour une date");
  assert.equal(jourCivilExiste("2027-13-01"), false);
  assert.equal(jourCivilExiste("2027-1-01"), false);
  assert.equal(jourCivilExiste("pas-une-date"), false);
  assert.equal(jourCivilExiste("2028-02-29"), true, "le 29 février d'une année bissextile est refusé");
  assert.equal(jourCivilExiste("2027-02-29"), false);
  assert.equal(jourCivilExiste("2027-01-31"), true);
});

test("objectif : date réelle, ni passée ni dans plus de 3 ans, au jour du coureur", () => {
  const src = code("src/app/api/objective/route.ts");
  assert.match(src, /if \(!jourCivilExiste\(raceDate\)\) return NextResponse\.json\(\{ error: "Date invalide", code: "date_invalide" \}, \{ status: 400 \}\);/, "le 31 février est accepté");
  assert.match(src, /if \(raceDate < jour\) return NextResponse\.json\(/, "une course déjà passée devient l'objectif du coach");
  assert.match(src, /if \(raceDate > decaleJour\(jour, 3 \* 366\)\) return/, "une année mal tapée (2207) devient l'objectif");
  assert.match(src, /const jour = aujourdhui\(fuseauOuDefaut\(decodeURIComponent\(\(await cookies\(\)\)\.get\("pacevo_tz"\)/, "« aujourd'hui » n'est plus le jour du coureur");
  // Les contrôles précèdent l'écriture.
  assert.ok(src.indexOf("raceDate < jour") < src.indexOf("setRaceObjective(admin"), "la date est contrôlée après l'écriture");
});

test("analyse de séance : un identifiant qui n'est pas un UUID est refusé (400), pas une panne (500)", () => {
  const src = code("src/app/api/ai/analyse-seance/route.ts");
  const i = src.search(/return NextResponse\.json\(\{ error: "workoutId invalide" \}, \{ status: 400 \}\)/);
  assert.ok(i > 0, "un identifiant invalide part encore en requête et répond 500");
  assert.ok(i < src.indexOf('.from("notifications")'), "l'identifiant est contrôlé après la première requête");
});

console.log(`\n${passed} test(s) d'entrées invalides passé(s), ${fails.length} échec(s)`);
if (fails.length) { for (const f of fails) console.log("  ✗ " + f); process.exit(1); }
