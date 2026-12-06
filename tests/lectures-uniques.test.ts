/**
 * L'OBJECTIF ET LE PLAN ACTIF SE LISENT TOUJOURS TRIÉS (06/12/2026).
 *
 * Défaut constaté : 28 lectures prenaient l'objectif déclaré (`notifications` de type
 * `race_objective`) ou le plan actif (`training_plans`, `is_active`) par `.maybeSingle()` ou
 * `.single()` SANS tri. Deux lignes (un ancien défaut d'insertion en a laissé) font échouer la
 * lecture en PGRST116, que `estUnePanne` range parmi les absences : le coach, le tableau de
 * bord, le chat ou l'espace admin disaient « aucun objectif / aucun plan », et
 * l'enregistrement d'un nouvel objectif levait une erreur, sans issue pour le coureur.
 * Désormais : la ligne la plus récente, `.order("created_at", desc).limit(1).maybeSingle()`,
 * partout — l'enregistrement met à jour la même ligne que tout le monde lit.
 *
 * Lancer : npx tsx tests/lectures-uniques.test.ts
 */
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

let passed = 0; const fails: string[] = [];
function test(nom: string, fn: () => void) {
  try { fn(); passed++; console.log("  OK " + nom); }
  catch (e) { fails.push(nom); console.log("  ✗ " + nom + "\n      " + (e as Error).message); }
}
const codeNu = (p: string) => readFileSync(p, "utf8").replace(/\/\*[\s\S]*?\*\//g, "")
  .split("\n").map((l) => l.replace(/(^|[^:])\/\/.*$/, "$1")).join("\n");
function fichiers(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? fichiers(p) : /\.tsx?$/.test(n) ? [p] : [];
  });
}

console.log("\n=== LECTURES UNIQUES DE L'OBJECTIF ET DU PLAN ===\n");

// Une lecture « unique » : le filtre, puis une chaîne d'appels SANS point-virgule, jusqu'à single/maybeSingle.
const LECTURE = /(\.eq\("type", "race_objective"\)|from\("training_plans"\)[^;]*?\.eq\("is_active", true\))([^;]*?)\.(maybeSingle|single)\(\)/g;
const TRIEE = /\.order\("created_at", \{ ascending: false \}\)\s*\.limit\(1\)\s*$/;

const relevees: { f: string; triee: boolean }[] = [];
for (const f of fichiers("src")) {
  const src = codeNu(f);
  for (const m of src.matchAll(LECTURE)) relevees.push({ f, triee: TRIEE.test(m[2]) && m[3] === "maybeSingle" });
}

test("le relevé trouve les lectures (sinon le motif est cassé et le test ne prouve rien)", () => {
  assert.ok(relevees.length >= 28, `${relevees.length} lectures relevées seulement`);
  for (const f of ["src/lib/ai/coachContext.ts", "src/lib/coach/objective.ts", "src/app/dashboard/page.tsx", "src/lib/indicateurs/donnees.ts", "src/app/api/admin/client-detail/route.ts"])
    assert.ok(relevees.some((r) => r.f === f), `${f} n'est plus relevé`);
});

test("chaque lecture unique de l'objectif ou du plan actif prend la plus récente", () => {
  const ko = relevees.filter((r) => !r.triee).map((r) => r.f);
  assert.deepEqual(ko, [], `deux lignes y redeviendraient « aucun objectif / aucun plan » :\n      ${ko.join("\n      ")}`);
});

test("l'enregistrement de l'objectif met à jour la ligne que tout le monde lit", () => {
  const src = codeNu("src/lib/coach/objective.ts");
  assert.match(src, /\.select\("id, data"\)\.eq\("user_id", userId\)\.eq\("type", "race_objective"\)\.order\("created_at", \{ ascending: false \}\)\.limit\(1\)\.maybeSingle\(\)/,
    "deux objectifs bloquent de nouveau l'enregistrement d'un nouvel objectif");
  assert.match(src, /update\(row\)\.eq\("id", existing\.id\)/, "l'enregistrement ne met plus à jour la ligne lue");
});

console.log(`\n${passed} test(s) passé(s), ${fails.length} échec(s)`);
if (fails.length) process.exit(1);
