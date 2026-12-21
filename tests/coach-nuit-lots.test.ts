// Passage de nuit en lots (21/12/2026) : /api/cron/auto-coach traitait les coureurs un par un dans une
// fonction coupée à 60 s ; au-delà de quelques dizaines, les derniers gardaient le plan de la veille.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { aTraiterCetteNuit, debutDeNuit, enLots, LOT_NUIT, BUDGET_NUIT_MS, lotPeutDemarrer } from "../src/lib/cron/coachNuit";

let passed = 0; const fails: string[] = [];
function test(nom: string, f: () => void) {
  try { f(); passed++; console.log("  ✓ " + nom); } catch (e) { fails.push(nom); console.log("  ✗ " + nom + "\n    " + (e as Error).message); }
}
const sansCommentaires = (c: string) => c.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");

test("la nuit commence à 1 h UTC du jour, avant le premier passage (3 h 30 UTC)", () => {
  assert.equal(debutDeNuit(new Date("2026-12-21T03:35:00Z")), "2026-12-21T01:00:00.000Z");
  assert.equal(debutDeNuit(new Date("2026-12-21T05:17:00Z")), "2026-12-21T01:00:00.000Z");
});
test("reprise : les coureurs déjà republiés cette nuit sont sautés, l'ordre est stable", () => {
  const comptes = [{ id: "c" }, { id: "a" }, { id: "d" }, { id: "b" }];
  assert.deepEqual(aTraiterCetteNuit(comptes, new Set(["b"])).map((c) => c.id), ["a", "c", "d"]);
  assert.deepEqual(aTraiterCetteNuit(comptes, new Set(["a", "b", "c", "d"])), []);
});
test("lots : personne n'est perdu ni doublé", () => {
  const ids = Array.from({ length: 10 }, (_, i) => i);
  const lots = enLots(ids, 3);
  assert.deepEqual(lots.map((l) => l.length), [3, 3, 3, 1]);
  assert.deepEqual(lots.flat(), ids);
  assert.ok(LOT_NUIT >= 2 && BUDGET_NUIT_MS <= 30_000, "un lot doit pouvoir finir avant la coupure à 60 s");
});
test("un lot ne démarre que s'il a le temps de finir avant la coupure (55 s)", () => {
  const d = 1_000_000, limite = d + BUDGET_NUIT_MS;
  assert.equal(lotPeutDemarrer(d, limite, d, 0), true, "le premier lot part toujours");
  assert.equal(lotPeutDemarrer(d + 20_000, limite, d, 10_000), true);
  assert.equal(lotPeutDemarrer(d + 20_000, limite, d, 20_000), false, "deux lots de 20 s ne tiennent plus avant 55 s");
  assert.equal(lotPeutDemarrer(limite + 1, limite, d, 0), false, "budget épuisé");
});
test("la route : saute les faits, s'arrête au budget, dit les restants ; les relances existent", () => {
  const route = sansCommentaires(readFileSync("src/app/api/cron/auto-coach/route.ts", "utf8"));
  assert.match(route, /for \(const paquet of enLots\(traites\.map\(\(p\) => String\(p\.id\)\), IDS_PAR_LECTURE\)\)/, "la reprise ne lit que les comptes avec accord");
  assert.match(route, /\.eq\("type", "auto_coach_state"\)\.in\("user_id", paquet\)\.gte\("data->>at", debut\);/);
  assert.match(route, /if \(eFaits\) await journaliserEchecUneFois\(/, "une reprise impossible doit se voir");
  assert.match(route, /if \(!lotPeutDemarrer\(Date\.now\(\), limite, debutPassage, dureeLot\)\) \{ restants \+= lot\.length; continue; \}/);
  assert.match(route, /await Promise\.all\(lot\.map\(\(p\) => traiter\(p\)\)\);/);
  assert.match(route, /restants, sans_accord/);
  assert.match(route, /export const maxDuration = 60;/);
  const wf = readFileSync(".github/workflows/coach-nuit.yml", "utf8");
  assert.match(wf, /https:\/\/pacevo\.fr\/api\/cron\/auto-coach/);
  assert.doesNotMatch(wf.replace(/^\s*#.*$/gm, ""), /cat reponse\.json/, "le corps liste les coureurs : jamais imprimé (journaux publics)");
});

console.log(`\ncoach-nuit-lots : ${passed} réussi(s), ${fails.length} échec(s)`);
if (fails.length) process.exit(1);
