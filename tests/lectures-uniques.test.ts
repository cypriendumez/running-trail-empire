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
import { plusRecentParCoureur } from "../src/lib/coach/objectifRecent";
import { objectifsAChercher } from "../src/lib/races/heureWeb";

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

test("un objectif par coureur dans les lectures de liste : la ligne la plus récente", () => {
  const r = plusRecentParCoureur([
    { user_id: "a", created_at: "2026-10-01T08:00:00Z", v: "ancien" },
    { user_id: "b", created_at: null, v: "b" },
    { user_id: "a", created_at: "2026-11-30T08:00:00Z", v: "récent" },
    { user_id: "a", created_at: null, v: "sans date" },
    { user_id: "a", created_at: "2026-11-30T09:00:00+01:00", v: "même instant, autre décalage" },
  ]);
  assert.deepEqual(r.map((x) => `${x.user_id}:${x.v}`), ["a:récent", "b:b"]);
  assert.deepEqual(plusRecentParCoureur(null), []);
});

test("les lectures de liste de l'objectif passent par plusRecentParCoureur, avec created_at", () => {
  // Une lecture de LISTE de race_objective : le filtre de type, sans single/maybeSingle avant le point-virgule.
  const LISTE = /\.select\(("[^"]*")\)(?:(?!\.from\()[^;])*?\.eq\("type", "race_objective"\)(?!(?:(?!\.from\()[^;])*?\.(maybeSingle|single)\(\))/g;
  const listes: string[] = [];
  for (const f of fichiers("src")) {
    const src = codeNu(f);
    for (const m of src.matchAll(LISTE)) {
      listes.push(f);
      assert.match(m[1], /created_at/, `${f} : la liste ne lit pas created_at, la ligne la plus récente est introuvable`);
    }
    // La lecture paginée de TOUS les objectifs (lib/coach/lireObjectifs) : une lecture de liste aussi.
    for (const m of src.matchAll(/lireTousLesObjectifs<[\s\S]*?>\(\s*\w+,\s*("[^"]*")\)/g)) {
      listes.push(f);
      assert.match(m[1], /created_at/, `${f} : la liste ne lit pas created_at, la ligne la plus récente est introuvable`);
    }
  }
  // Le lecteur paginé lui-même lit bien race_objective, par pages triées, jusqu'à une page incomplète.
  const lecteur = codeNu("src/lib/coach/lireObjectifs.ts");
  assert.match(lecteur, /\.eq\("type", "race_objective"\)\.order\("id"\)\.range\(de, de \+ TAILLE_PAGE - 1\)/, "le lecteur paginé ne lit plus par pages stables");
  assert.match(lecteur, /if \(error\) return \{ data: tout, error \};/, "une page en échec passe pour la fin de la liste");
  for (const f of ["src/app/api/cron/heure-depart/route.ts", "src/app/api/cron/resultats-course/route.ts"])
    assert.doesNotMatch(codeNu(f), /\.limit\(\d+\)/, `${f} : une borne de lignes oublie de nouveau des coureurs`);
  // Le dédoublonnage vise la variable LUE, au site d'appel (pas un appel ailleurs dans le fichier).
  const SITES: Record<string, RegExp> = {
    "src/app/api/cron/heure-depart/route.ts": /const aChercher = objectifsAChercher\(plusRecentParCoureur\(lignes\), aujourdhui\);/,
    "src/app/api/cron/resultats-course/route.ts": /const concernes = plusRecentParCoureur\(data\)[\s\S]{0,160}?\.filter\(\(r\) => courseATraiter/,
    "src/app/admin/coach/page.tsx": /for \(const r of plusRecentParCoureur\(\(objRes\.data \?\? \[\]\)/,
    "src/lib/leagues/actions.ts": /objPar = new Map\(plusRecentParCoureur\(objectifs as/,
  };
  for (const f of new Set(listes)) {
    assert.ok(SITES[f], `${f} : nouvelle lecture de liste de l'objectif, à dédoublonner (plusRecentParCoureur) et à ajouter ici`);
    assert.match(codeNu(f), SITES[f], `${f} : un coureur avec deux objectifs y serait traité deux fois`);
  }
  for (const f of ["src/app/api/cron/heure-depart/route.ts", "src/app/api/cron/resultats-course/route.ts", "src/app/admin/coach/page.tsx"])
    assert.ok(listes.includes(f), `${f} n'est plus relevé comme lecture de liste`);
});

test("l'heure de départ : jamais cherchés d'abord, puis le plus anciennement cherché, puis la course la plus proche", () => {
  const J = "2026-12-06";
  const l = (race: string, raceDate: string, extra: Record<string, unknown> = {}) => ({ data: { race, raceDate, ...extra } });
  const r = objectifsAChercher([
    l("Cherché hier", "2027-01-10", { heureCherchéeLe: "2026-12-05" }),
    l("Cherché il y a un mois", "2027-06-01", { heureCherchéeLe: "2026-11-06" }),
    l("Jamais, loin", "2027-09-01"),
    l("Jamais, proche", "2026-12-20"),
    l("Cherché aujourd'hui", "2027-01-01", { heureCherchéeLe: J }),
    l("Passée", "2026-12-01"),
    l("Heure connue", "2027-02-01", { heureDepart: "09:00" }),
    l("Défi", "2027-02-01", { officielle: false }),
    { data: { race: "", raceDate: "2027-02-01" } },
  ], J);
  assert.deepEqual(r.map((x) => x.data.race), ["Jamais, proche", "Jamais, loin", "Cherché il y a un mois", "Cherché hier"]);
  const route = codeNu("src/app/api/cron/heure-depart/route.ts");
  assert.match(route, /if \(Date\.now\(\) - debut > BUDGET_MS\) \{ restants = aChercher\.length - i; break; \}/, "le passage n'a plus de budget de temps : coupé par Vercel, il n'écrirait pas ses marqueurs");
  assert.ok(Number(route.match(/const BUDGET_MS = ([\d_]+);/)?.[1].replace(/_/g, "")) <= 240_000, "le budget dépasse la marge sous maxDuration (300 s)");
});

test("la base garantit un seul objectif et un seul plan actif (SQL à exécuter par Cyprien)", () => {
  const sql = readFileSync("supabase/migrations/053_objectif_et_plan_uniques.sql", "utf8");
  assert.match(sql, /create unique index if not exists notifications_un_objectif_par_coureur\s+on public\.notifications \(user_id\) where type = 'race_objective';/);
  assert.match(sql, /create unique index if not exists training_plans_un_actif_par_coureur\s+on public\.training_plans \(user_id\) where is_active;/);
});

console.log(`\n${passed} test(s) passé(s), ${fails.length} échec(s)`);
if (fails.length) process.exit(1);
