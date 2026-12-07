/**
 * LIGUES — le palier se gagne et se perd (audit du 07/12/2026).
 *
 * Constaté sur la base : une seule ligue (Bronze, semaine du 08/06/2026, score 0), les 12 profils
 * en « bronze ». Aucun code n'écrivait `profiles.league` et aucune planification n'appelait la route.
 * Choix de Cyprien : le palier suit des SEUILS de score, moyenne des 4 dernières semaines complètes.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { classer, palierDuScore, palierDesSeances, scoreDeLaSemaine, SEUILS_PALIER, weekBounds } from "../src/lib/leagues/engine";

let passed = 0; const fails: string[] = [];
function test(nom: string, fn: () => void) {
  try { fn(); passed++; console.log(`  OK ${nom}`); }
  catch (e) { fails.push(`${nom} — ${(e as Error).message}`); console.log(`  ✗ ${nom}`); }
}
const code = (f: string) => readFileSync(f, "utf8").replace(/\/\*[\s\S]*?\*\//g, "")
  .split("\n").map((l) => l.replace(/(^|[^:])\/\/.*$/, "$1")).join("\n");

// Lundi 07/12/2026 : semaines complètes 09/11, 16/11, 23/11, 30/11.
const LUNDI = new Date("2026-12-07T10:00:00Z");
const w = (date: string, km: number, elev = 0) => ({ date, distance_km: km, elevation_gain_m: elev });

test("les seuils dans l'ordre, et rien n'est décerné sur un score illisible", () => {
  assert.equal(palierDuScore(0), "bronze");
  assert.equal(palierDuScore(SEUILS_PALIER.silver - 0.1), "bronze");
  assert.equal(palierDuScore(SEUILS_PALIER.silver), "silver");
  assert.equal(palierDuScore(SEUILS_PALIER.gold), "gold");
  assert.equal(palierDuScore(SEUILS_PALIER.platinum), "platinum");
  assert.equal(palierDuScore(SEUILS_PALIER.diamond + 500), "diamond");
  assert.equal(palierDuScore(Number.NaN), "bronze");
});

test("un coureur régulier MONTE, un coureur arrêté REDESCEND", () => {
  // 4 semaines à 6 sorties / 90 km dont une de 20 km, 600 m D+ : ≈ 141 points → Diamant.
  const fort = ["2026-11-09", "2026-11-16", "2026-11-23", "2026-11-30"].flatMap((lundi) => {
    const j = (n: number) => new Date(Date.parse(`${lundi}T12:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
    return [w(j(0), 14, 100), w(j(1), 14, 100), w(j(2), 14, 100), w(j(3), 14, 100), w(j(4), 14, 100), w(j(6), 20, 100)];
  });
  assert.equal(palierDesSeances(fort, LUNDI).palier, "diamond");
  assert.equal(palierDesSeances([], LUNDI).palier, "bronze", "sans séance, on redescend en bronze");
});

test("la semaine EN COURS n'entre pas dans le palier (on ne redescend pas chaque lundi)", () => {
  const encours = [w("2026-12-07", 40), w("2026-12-08", 40)];
  assert.equal(palierDesSeances(encours, LUNDI).moyenne, 0);
  assert.ok(scoreDeLaSemaine(encours, weekBounds(LUNDI).weekStart) > 0, "mais le score de la semaine la compte");
});

test("le compte réel du 07/12/2026 : moyenne lue sur les 4 semaines, pas sur octobre", () => {
  const reel = [w("2026-11-09", 7.249, 52), w("2026-11-11", 8.556, 77), w("2026-11-13", 11.01, 94),
    w("2026-11-30", 5.63, 52), w("2026-11-30", 2.691, 6), w("2026-12-03", 5.537, 42), w("2026-12-06", 5.263, 42),
    w("2026-10-25", 42.467, 173)];
  const { palier, moyenne } = palierDesSeances(reel, LUNDI);
  assert.ok(moyenne > 15 && moyenne < 25, `moyenne ${moyenne}`);
  assert.equal(palier, "bronze", "4 semaines légères : bronze, et la carte dit pourquoi");
});

test("le rang suit le score de la semaine, du meilleur au moins bon", () => {
  const r = classer([{ user_id: "a", score: 12 }, { user_id: "b", score: 40 }, { user_id: "c", score: 25 }]);
  assert.deepEqual(r.map((m) => [m.user_id, m.rank]), [["b", 1], ["c", 2], ["a", 3]]);
  assert.match(code("src/lib/leagues/engine.ts"), /rows\.push\(\.\.\.classer\(membres\)\)/, "le moteur écrit les rangs de classer()");
});

test("le moteur ne compte que la course, écrit le palier en lisant son erreur, et est planifié", () => {
  const moteur = code("src/lib/leagues/engine.ts");
  assert.match(moteur, /if \(!isRun\(w\.sport\)\) continue;/, "le vélo compte de nouveau dans la ligue");
  assert.match(moteur, /const \{ error \} = await admin\.from\("profiles"\)\.update\(\{ league: palier \}\)/);
  assert.match(moteur, /if \(wErr\) \{\s*await journaliserEchecUneFois\(admin, \{ source: "ligues", message: `workouts:[^\n]*\n\s*return \{ ok: false/, "une lecture en échec ferait tout le monde bronze, et sa cause doit aller dans error_logs");
  // PostgREST plafonne une réponse à 1000 lignes SANS erreur : la lecture doit paginer (relecture du 07/12/2026).
  assert.match(moteur, /\.order\("id", \{ ascending: true \}\)\s*\.range\(page \* PAGE, page \* PAGE \+ PAGE - 1\)/, "lecture paginée dans un ordre stable");
  assert.match(moteur, /if \(lignes\.length < PAGE\) break;/, "on lit jusqu'à une page incomplète");
  assert.match(moteur, /if \(pErr\) \{\s*await journaliserEchecUneFois\(admin, \{ source: "ligues", message: `profiles:/, "profils illisibles : cause dans error_logs");
  assert.match(moteur, /from\("profiles"\)\.select\("id, league"\)\s*\.order\("id", \{ ascending: true \}\)\.range\(/, "profils paginés");
  assert.match(moteur, /from\("league_members"\)\.upsert\(rows, \{ onConflict: "league_id,user_id" \}\)/, "membres et rangs en une écriture");
  assert.doesNotMatch(moteur, /\.update\(\{ rank:/, "plus d'update de rang membre par membre");
  assert.match(moteur, /from\("league_members"\)\.delete\(\)\.eq\("user_id", id\)\.in\("league_id", anciennes\)/, "l'ancienne ligue de la semaine est quittée");
  assert.match(moteur, /if \(changes\.length && membresEcrits\)/, "pas de retrait de l'ancienne ligue si la nouvelle n'est pas écrite");
  assert.match(code("src/app/api/cron/leagues/route.ts"), /export const maxDuration = 60;/, "durée de fonction déclarée");
  const pageLigues = code("src/app/dashboard/leagues/page.tsx");
  assert.match(pageLigues, /listeAdhesions\.find\(\(a\) => ligueDe\(a\)\.week_start === weekStart && ligueDe\(a\)\.tier === palier\?\.palier\)/, "classement de la ligue du palier affiché");
  assert.match(code("src/app/dashboard/trophees/page.tsx"), /\{\(eSeances \|\| eObjectif\) && \(/, "trophées : la panne se dit à l'écran");
  assert.doesNotMatch(moteur, /\.limit\(20000\)/, "un limit au-delà du plafond ne lit rien de plus");
  assert.match(moteur, /journaliserEchecUneFois\(admin, \{ source: "ligues", message: `writes:/, "les écritures en échec vont dans error_logs");
  assert.match(code("src/app/api/cron/leagues/route.ts"), /if \(!process\.env\.CRON_SECRET \|\| secret !== process\.env\.CRON_SECRET\)/, "route fermée sans secret configuré");
  assert.doesNotMatch(moteur, /Montée de palier/, "la récompense « top 3 → montée » n'existe plus");
  const wf = readFileSync(".github/workflows/ligues.yml", "utf8");
  assert.match(wf, /https:\/\/pacevo\.fr\/api\/cron\/leagues/);
  assert.doesNotMatch(wf, /cat reponse\.json/, "journal public : la réponse ne s'imprime pas");
  const page = code("src/app/dashboard/leagues/page.tsx");
  assert.match(page, /palierDesSeances\(\(palierRes\.data \?\? \[\]\)\.filter\(\(w\) => isRun\(w\.sport\)\)\)/);
  assert.match(page, /palier=\{palier\}/);
});

console.log(`\n${passed} test(s) de ligue passé(s), ${fails.length} échec(s)`);
if (fails.length) { for (const f of fails) console.log("  ✗ " + f); process.exit(1); }
