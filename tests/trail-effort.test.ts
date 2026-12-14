/**
 * DURÉE, DIFFICULTÉ ET D+ : LE MÊME PARCOURS DIT LA MÊME CHOSE PARTOUT (crash-test du 06/12/2026).
 *   • « 1/2 KV de la Toussuire » : « Facile » dans la liste, « Modérée » sur la carte ;
 *   • « Montignac St.Leon » (VTT) : 4h41 dans la liste, 4h29 sur la carte ;
 *   • « La cavée aux coqs » : +197 m dans « Mes parcours », 137 m une fois ouvert.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { SPEED, CLIMB, SPORT_DE_ACTIVITE, dureeEstimeeMin, difficulteEffort, COULEUR_DIFFICULTE, reliefQuiCoute } from "../src/lib/trail/effort";
import { SPORT_ACTIVITY } from "../src/data/parcoursHdf";
import { PX } from "../src/components/parcours/parcoursI18n";
import { TB } from "../src/components/trail/trailI18n";
import { formatDuree } from "../src/lib/trail/formats";

let ok = 0; const echecs: string[] = [];
function test(nom: string, fn: () => void) {
  try { fn(); ok++; console.log(`  ✓ ${nom}`); }
  catch (e) { echecs.push(`${nom} — ${(e as Error).message}`); console.log(`  ✗ ${nom}`); }
}
const codeNu = (f: string) => readFileSync(f, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
console.log("\nPARCOURS — UNE SEULE RÈGLE POUR LA DURÉE ET LA DIFFICULTÉ");

test("les cas réels donnent le chiffre de la fiche, sur la carte aussi", () => {
  // Montignac St.Leon : boucle VTT, 46,0 km, +1 149 m (fiche : 4h41). La carte mesurait 45,88 km.
  assert.equal(formatDuree(dureeEstimeeMin("VTT", 46.0, 1149, 1149)), "4h41");
  assert.equal(formatDuree(dureeEstimeeMin("VTT", 45.88, 1149, 1149)), "4h41", "la carte s'écarte encore de la fiche");
  // 1/2 KV de la Toussuire : même classement des deux côtés (Difficile depuis le plancher de pente).
  assert.equal(difficulteEffort("Trail", 1.49, 499, 0), "Difficile");
  assert.equal(COULEUR_DIFFICULTE[difficulteEffort("Trail", 1.47, 499, 0)], "red");
});

test("plancher de pente : un parcours raide n'est plus « Facile » (décision du 06/12/2026)", () => {
  // Cas réels du catalogue.
  assert.equal(difficulteEffort("Trail", 1.49, 499, 0), "Difficile", "KV de la Toussuire, 33 %");
  assert.equal(difficulteEffort("VTT", 1.22, 0, 431), "Difficile", "Black Garden : une descente raide compte aussi");
  assert.equal(difficulteEffort("Randonnée", 1.47, 297, 0), "Moyen", "Aiguillettes - Le Queyras, 20 %");
  assert.equal(difficulteEffort("Trail", 8.98, 1134, 1134), "Difficile", "Arche de Corte, 25 % : Moyen → Difficile");
  // Les seuils, de part et d'autre.
  assert.equal(difficulteEffort("Running", 2, 149, 149), "Facile", "14,9 % reste Facile");
  assert.equal(difficulteEffort("Running", 2, 150, 150), "Moyen", "15 % : au moins Moyen");
  assert.equal(difficulteEffort("Running", 2, 249, 249), "Moyen", "24,9 % : Moyen");
  assert.equal(difficulteEffort("Running", 2, 250, 250), "Difficile", "25 % : Difficile");
  // Ce qui ne bouge pas.
  assert.equal(difficulteEffort("Running", 0.5, 90, 0), "Facile", "moins de 100 m de relief : une rampe courte reste Facile");
  assert.equal(difficulteEffort("Running", 10, 50, 50), "Facile", "plat : la pente n'y change rien");
  assert.equal(difficulteEffort("Running", 30, 100, 100), "Difficile", "long et plat : le km-effort décide toujours");
  assert.equal(difficulteEffort("Trail", 0, 300, 0), "Facile", "sans distance, aucune pente inventée");
});

test("une longue descente compte comme une montée (aller simple)", () => {
  assert.equal(reliefQuiCoute(100, 900), 900);
  assert.ok(dureeEstimeeMin("Randonnée", 4.6, 50, 1031) > dureeEstimeeMin("Randonnée", 4.6, 50, 50));
  assert.equal(dureeEstimeeMin("Running", 0, 300, 300), 0, "sans distance, aucune durée");
});

test("l'activité de la carte et le sport du catalogue se correspondent dans les deux sens", () => {
  for (const [sport, act] of Object.entries(SPORT_ACTIVITY)) {
    assert.equal(SPORT_DE_ACTIVITE[act as keyof typeof SPORT_DE_ACTIVITE], sport, `${sport} → ${act} → ?`);
    assert.ok(SPEED[sport as keyof typeof SPEED] > 0 && CLIMB[sport as keyof typeof CLIMB] > 0);
  }
});

test("la carte calcule par la règle unique, plus par ses propres vitesses ni par le seul D+", () => {
  const tb = codeNu("src/components/trail/TrailBuilder.tsx");
  assert.ok(!/flat:\s*[\d.]+|climb:\s*\d/.test(tb), "la carte a de nouveau ses propres vitesses");
  assert.ok(!/elevGain > (1500|800|300)/.test(tb), "la difficulté de la carte ne lit de nouveau que le D+");
  assert.match(tb, /const autoDurationMin = dureeEstimeeMin\(sportEffort, distance, elevGain, elevLoss\);/);
  assert.match(tb, /COULEUR_DIFFICULTE\[difficulteEffort\(sportEffort, distance, elevGain, elevLoss\)\]/);
});

test("les scripts du catalogue calculent par la même règle", () => {
  for (const f of ["scripts/parcours-importer.ts", "scripts/parcours-denivele-remesurer.ts", "scripts/parcours-traces-appliquer.ts"]) {
    const s = codeNu(f);
    assert.ok(!/effort < 12/.test(s), `${f} a de nouveau sa propre difficulté`);
    assert.ok(!/const (SPEED|CLIMB)\s*:/.test(s), `${f} a de nouveau ses propres vitesses`);
    assert.match(s, /difficulteEffort\(/, `${f} n'utilise pas la règle unique`);
    assert.match(s, /dureeEstimeeMin\(/, `${f} n'utilise pas la règle unique`);
  }
});

test("le mot de la carte est celui de la fiche (Moyen, pas « Modérée »)", () => {
  for (const l of ["fr", "en", "de", "es", "pt"] as const) {
    const tb = TB[l] as Record<string, string>, px = PX[l] as Record<string, string>;
    assert.equal(tb["diff.green"], px["diff.Facile"], `${l} : Facile`);
    assert.equal(tb["diff.blue"], px["diff.Moyen"], `${l} : Moyen`);
    assert.equal(tb["diff.red"], px["diff.Difficile"], `${l} : Difficile`);
  }
});

test("le D+ d'un parcours enregistré est remplacé par la mesure du jour, et seulement pour CE tracé", () => {
  const tb = codeNu("src/components/trail/TrailBuilder.tsx");
  assert.match(tb, /if \(rs\.length !== 2 \|\| cleTroncon\(rs\[0\], rs\[1\]\) !== r\.cle\) \{ aRemesurer\.current = null; return; \}/, "un tracé modifié remplacerait le D+ enregistré");
  assert.match(tb, /if \(!r \|\| profilEnCours \|\| !profil \|\| altitudeIndispo\) return;/, "une mesure en cours ou en échec remplacerait le D+");
  assert.match(tb, /body: JSON\.stringify\(\{ id: r\.id, elevationGainM: profil\.gain \}\)/);
  assert.match(tb, /if \(res\.ok\) setSavedRoutes\(/, "la liste change même quand le serveur refuse");
  const api = codeNu("src/app/api/routes/route.ts");
  assert.match(api, /\.update\(\{ elevation_gain_m: Math\.round\(dp\) \}\)\s*\.eq\("id", id\)\.eq\("user_id", user\.id\)/, "la mise à jour ne dit pas à qui appartient le parcours");
  assert.match(api, /dp < 0 \|\| dp > 20000/);
});

console.log(`\n${ok} test(s) passé(s), ${echecs.length} échec(s)`);
if (echecs.length) { for (const e of echecs) console.log("  ✗ " + e); process.exit(1); }
