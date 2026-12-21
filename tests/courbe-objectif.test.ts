// Courbe de l'objectif (Premium, 21/12/2026) : le chrono prédit sur la course visée, un point par semaine.
// Rien d'inventé : elle part du premier point noté ; un nouvel objectif la remet à zéro.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { lundiDe, avecPointDeLaSemaine, courbePourObjectif, SEMAINES_COURBE } from "../src/lib/coach/courbeObjectif";
import { chrono, ecartChrono } from "../src/components/dashboard/CourbeObjectifCarte";

let passed = 0; const fails: string[] = [];
function test(nom: string, f: () => void) {
  try { f(); passed++; console.log("  ✓ " + nom); } catch (e) { fails.push(nom); console.log("  ✗ " + nom + "\n    " + (e as Error).message); }
}
const sansCommentaires = (c: string) => c.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
const O = { race: "10 km de Lyon", distanceKm: 10 };

test("le lundi de la semaine", () => {
  assert.equal(lundiDe("2026-12-21"), "2026-12-21");
  assert.equal(lundiDe("2026-12-27"), "2026-12-21");
  assert.equal(lundiDe("2027-01-01"), "2026-12-28");
});
test("premier point, puis même semaine remplacée, puis rien à écrire si rien ne change", () => {
  const c1 = avecPointDeLaSemaine(null, { ...O, jour: "2026-12-21", sec: 2400.4 })!;
  assert.deepEqual(c1.points, [{ semaine: "2026-12-21", sec: 2400 }]);
  const c2 = avecPointDeLaSemaine(c1, { ...O, jour: "2026-12-23", sec: 2390 })!;
  assert.deepEqual(c2.points, [{ semaine: "2026-12-21", sec: 2390 }]);
  assert.equal(avecPointDeLaSemaine(c2, { ...O, jour: "2026-12-24", sec: 2390 }), null);
  const c3 = avecPointDeLaSemaine(c2, { ...O, jour: "2026-12-28", sec: 2370 })!;
  assert.deepEqual(c3.points.map((p) => p.sec), [2390, 2370]);
});
test("un nouvel objectif remet la courbe à zéro ; 26 semaines au plus ; rien sans chrono", () => {
  const c = avecPointDeLaSemaine({ ...O, points: [{ semaine: "2026-12-14", sec: 2400 }] }, { race: "Semi de Paris", distanceKm: 21.1, jour: "2026-12-21", sec: 5400 })!;
  assert.deepEqual(c.points, [{ semaine: "2026-12-21", sec: 5400 }]);
  let long: unknown = null;
  for (let i = 0; i < 30; i++) long = avecPointDeLaSemaine(long, { ...O, jour: new Date(Date.UTC(2026, 0, 5 + 7 * i)).toISOString().slice(0, 10), sec: 2500 - i });
  assert.equal((long as { points: unknown[] }).points.length, SEMAINES_COURBE);
  assert.equal(avecPointDeLaSemaine(null, { ...O, jour: "2026-12-21", sec: 0 }), null);
});
test("l'écran ne trace que la courbe de l'objectif en cours", () => {
  const c = { ...O, points: [{ semaine: "2026-12-21", sec: 2400 }] };
  assert.ok(courbePourObjectif(c, O));
  assert.equal(courbePourObjectif(c, { race: "Autre", distanceKm: 10 }), null);
  assert.equal(courbePourObjectif(c, null), null);
  assert.equal(courbePourObjectif({ garbage: true }, O), null);
});
test("affichage des chronos et des écarts", () => {
  assert.equal(chrono(2390), "39'50"); assert.equal(chrono(5400), "1 h 30");
  assert.equal(ecartChrono(-72), "−1'12"); assert.equal(ecartChrono(40), "+0'40");
});
test("câblage : le coach note le point (Premium), une lecture ratée n'écrit rien, le tableau de bord le lit", () => {
  const coach = sansCommentaires(readFileSync("src/lib/ai/autoCoach.ts", "utf8"));
  assert.match(coach, /if \(premium && ctx\.objective && ctx\.predictionObjectifSec\) \{\s*await noterPointObjectif\(/, "Starter (« plan ») noterait la courbe");
  assert.match(coach, /if \(eLu\) \{\s*await journaliserEchecUneFois\([\s\S]{0,200}\);\s*return;\s*\}/);
  const page = sansCommentaires(readFileSync("src/app/dashboard/page.tsx", "utf8"));
  assert.match(page, /const courbeObjectif = courbeRes\.error \|\| !peut\(acces\.etat, "plan_ia"\) \? null : courbePourObjectif\(courbeRes\.data\?\.data, objective\);/, "hors Premium, une courbe figée passerait pour à jour");
  assert.match(sansCommentaires(readFileSync("src/lib/notifications/panneau.ts", "utf8")), /TYPES_NOTIFIES = new Set\(\[/);
  assert.doesNotMatch(readFileSync("src/lib/notifications/panneau.ts", "utf8"), /prediction_objectif/, "la courbe n'est pas une notification à montrer");
});

console.log(`\ncourbe-objectif : ${passed} réussi(s), ${fails.length} échec(s)`);
if (fails.length) process.exit(1);
