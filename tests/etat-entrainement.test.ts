/**
 * L'ÉTAT D'ENTRAÎNEMENT DU PROFIL (24/12/2026) dit la même chose que la carte « Charge et affûtage » de l'accueil.
 * Lancer : npx tsx tests/etat-entrainement.test.ts
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { etatEntrainement, traceFraicheur, FENETRE_AFFUTAGE_JOURS, historiqueSuffisant, sansSeanceRecente } from "../src/lib/dashboard/etatEntrainement";
import { computeLoad } from "../src/lib/dashboard/charge";
import { T } from "../src/lib/i18n/translations";
import { ETAT_T } from "../src/components/profile/etatEntrainementI18n";

let passed = 0; const fails: string[] = [];
function test(nom: string, f: () => void) {
  try { f(); passed++; console.log("  ✓ " + nom); } catch (e) { fails.push(nom); console.log("  ✗ " + nom + "\n    " + (e as Error).message); }
}
const calme = { eleve: false, fiable: true };
const cle = (tsb: number, jours: number | null = null, ratio = calme) => etatEntrainement({ tsb, ratio, joursAvantCourse: jours }).cle;

test("chaque palier de fraîcheur a son état, aux seuils du coach", () => {
  assert.deepEqual([25.1, 25, 10, 9.9, 0, -0.1, -10, -10.1, -25, -25.1].map((x) => cle(x)), [
    "tap.status.detraining", "tap.status.fresh", "tap.status.fresh", "tap.status.rising", "tap.status.rising",
    "tap.status.balanced", "tap.status.balanced", "tap.status.heavy", "tap.status.heavy", "tap.status.veryHigh",
  ]);
});

test("« affûtage optimal » seulement dans les 21 jours avant la course", () => {
  assert.equal(FENETRE_AFFUTAGE_JOURS, 21);
  assert.equal(cle(15, 21), "tap.status.optimal");
  assert.equal(cle(15, 22), "tap.status.fresh");
  assert.equal(cle(15, 0), "tap.status.fresh", "le jour de la course n'est plus un affûtage");
  assert.equal(cle(15, null), "tap.status.fresh");
  assert.equal(cle(36, 10), "tap.status.optimal", "très frais avant la course : affûtage, pas une forme qui s'érode");
  assert.equal(cle(36, 40), "tap.status.detraining");
});

test("un ratio élevé et fiable se dit avant la pleine charge, jamais après le rouge", () => {
  const haut = { eleve: true, fiable: true };
  assert.equal(cle(-5, null, haut), "tap.status.recentHigh");
  assert.equal(cle(-20, null, haut), "tap.status.recentHigh");
  assert.equal(cle(-30, null, haut), "tap.status.veryHigh");
  assert.equal(cle(-5, null, { eleve: true, fiable: false }), "tap.status.balanced", "un ratio sans assez de journées n'est pas annoncé");
  assert.equal(cle(5, null, haut), "tap.status.rising", "fraîcheur positive : le ratio ne prend pas la main");
});

test("les tons : vert au-dessus de zéro, rouge seulement sous le seuil d'allègement", () => {
  const ton = (tsb: number) => etatEntrainement({ tsb, ratio: calme, joursAvantCourse: null }).ton;
  assert.deepEqual([30, 12, 3, -5, -20, -26].map(ton), ["ambre", "vert", "vert", "ambre", "ambre", "rouge"]);
});

test("le profil et l'accueil gardent les mêmes branches, dans le même ordre", () => {
  const accueil = readFileSync("src/components/dashboard/TaperingWidget.tsx", "utf8");
  const profil = readFileSync("src/lib/dashboard/etatEntrainement.ts", "utf8");
  const ordre = ["tap.status.detraining", "tap.status.optimal", "tap.status.rising", "tap.status.recentHigh", "tap.status.balanced", "tap.status.heavy", "tap.status.veryHigh"];
  for (const [nom, src] of [["accueil", accueil], ["profil", profil]] as const) {
    const corps = src.slice(src.indexOf("const niveau = niveauFraicheur(tsb);"));
    const rangs = ordre.map((k) => corps.indexOf(`"${k}"`));
    assert.ok(rangs.every((r) => r > 0), `${nom} : un état a disparu (${rangs.join(", ")})`);
    assert.deepEqual([...rangs].sort((a, b) => a - b), rangs, `${nom} : l'ordre des états a changé`);
  }
  assert.match(accueil, /tsb > 25 && !isTaperingWindow/);
  assert.match(accueil, /daysToRace <= 21 && daysToRace > 0/);
});

test("chaque état a son libellé dans les cinq langues, et la carte ses textes", () => {
  for (const l of ["fr", "en", "de", "es", "pt"] as const) {
    const d = T[l] as Record<string, string>;
    for (const k of ["detraining", "optimal", "fresh", "rising", "recentHigh", "balanced", "heavy", "veryHigh"]) assert.ok(d[`tap.status.${k}`], `${l} : tap.status.${k}`);
    for (const [k, v] of Object.entries(ETAT_T[l])) assert.ok(v.trim(), `${l} : ${k} vide`);
  }
});

test("la carte lit les mêmes séances que l'accueil et ne s'affiche pas sur une lecture en panne", () => {
  const page = readFileSync("src/app/dashboard/profile/page.tsx", "utf8");
  assert.match(page, /seances: eCharge \|\| eObjectifCourse \|\| ePlanActif \? null : chargePourLaCarte\(/, "une panne de lecture donnerait un état calculé sur rien, ou sans la date de course");
  // La date de course suit la règle de l'accueil : l'objectif en cours, sinon la course du plan actif.
  assert.match(page, /objectifEnCours\([^\n]*\)\?\.raceDate \?\? \(planActif as \{ race_date\?: string \| null \} \| null\)\?\.race_date/, "le profil n'a plus le repli de l'accueil sur la course du plan");
  assert.match(readFileSync("src/components/dashboard/BentoDashboard.tsx", "utf8"), /const raceDate = objective\?\.raceDate \?\? \(plan as \{ race_date\?: string \} \| null\)\?\.race_date \?\? null;/, "l'accueil a changé sa règle de date de course : aligner le profil");
  assert.match(page, /\["seances", \{ error: eCharge \}\]/, "la panne de lecture de la charge n'est plus signalée");
  const carte = readFileSync("src/components/profile/CarteEtatEntrainement.tsx", "utf8");
  assert.match(carte, /seances \? computeLoad\(seances, aujourdhui\) : null/);
  assert.match(carte, /const vide = sansSeanceRecente\(seances, aujourdhui\) \|\| \(!\(charge\.ctl > 0\) && !\(charge\.atl > 0\)\);/, "sans séance, la carte annoncerait un état");
  const profil = readFileSync("src/components/profile/ProfileSettings.tsx", "utf8");
  assert.doesNotMatch(profil, /tr\("perf\.loadTitle"\)/, "l'ancien bloc aux chiffres de la montre est revenu : deux charges différentes sur le même écran");
});

test("sans séance : charge nulle, donc pas d'état ; avec séances : un état", () => {
  const rien = computeLoad([], "2026-12-24");
  assert.equal(rien.ctl, 0); assert.equal(rien.atl, 0);
  const seances = Array.from({ length: 30 }, (_, i) => ({ date: `2026-12-${String(24 - (i % 24)).padStart(2, "0")}`, tss: 60 }));
  const c = computeLoad(seances, "2026-12-24");
  assert.ok(c.ctl > 0 && c.history.length === 42);
  assert.ok(etatEntrainement({ tsb: c.tsb, ratio: c.ratio, joursAvantCourse: null }).cle.startsWith("tap.status."));
});

test("la courbe : zéro placé, bornes dans le cadre, rien sur moins de deux points", () => {
  assert.equal(traceFraicheur([3], 120, 36), null);
  assert.equal(traceFraicheur([Number.NaN, Number.NaN], 120, 36), null);
  const t = traceFraicheur([10, 0, -10], 120, 36)!;
  assert.equal(t.points, "0,0 60,18 120,36");
  assert.equal(t.zeroY, 18);
  const haut = traceFraicheur([5, 10], 100, 20)!;
  assert.equal(haut.zeroY, 20, "une courbe toute positive garde le zéro en bas du cadre");
  assert.equal(haut.points, "0,10 100,0");
  const plat = traceFraicheur([0, 0, 0], 100, 20)!;
  assert.equal(plat.points, "0,10 50,10 100,10");
});

test("moins de six semaines de séances : ni état ni courbe, sinon un nouvel inscrit régulier lit « charge très élevée »", () => {
  const J = "2026-12-27", jour = (n: number) => new Date(Date.parse(`${J}T12:00:00Z`) - n * 86_400_000).toISOString().slice(0, 10);
  // Même semaine répétée : 50 + 55 + 40, puis 115 le dimanche (scénario de @Maestro, 28/12/2026).
  const semaines = (n: number) => Array.from({ length: n }, (_, s) => [[5, 50], [3, 55], [1, 40], [0, 115]].map(([d, tss]) => ({ date: jour(7 * s + d), tss }))).flat();
  const etat = (n: number) => { const c = computeLoad(semaines(n), J); return etatEntrainement({ tsb: c.tsb, ratio: c.ratio, joursAvantCourse: null }).cle; };
  assert.equal(etat(3), "tap.status.veryHigh", "le scénario ne montre plus le défaut : ce test ne prouve rien");
  assert.equal(historiqueSuffisant(semaines(3), J), false);
  assert.equal(historiqueSuffisant([{ date: jour(41) }], J), false); assert.equal(historiqueSuffisant([{ date: jour(42) }], J), true);
  // Une vieille séance isolée ne vaut pas six semaines d'entraînement ; une pause de trois semaines n'efface pas un an.
  for (const n of [60, 200, 900]) assert.equal(historiqueSuffisant([{ date: jour(n) }, ...semaines(2)], J), false, `une séance isolée à J-${n} débloque la carte`);
  const an = Array.from({ length: 100 }, (_, i) => ({ date: jour(3 * i) }));
  assert.equal(historiqueSuffisant(an, J), true);
  assert.equal(historiqueSuffisant(an.filter((_, i) => i < 3 || i > 9), J), true, "trois semaines de pause effacent un an de séances");
  assert.equal(historiqueSuffisant(an.filter((_, i) => i > 10), J), true, "un arrêt en cours n'est pas un nouveau départ");
  assert.equal(historiqueSuffisant([], J), false); assert.equal(historiqueSuffisant([{ date: "" }], J), false);
  assert.notEqual(etat(52), "tap.status.veryHigh", "le même entraînement, installé, reste annoncé très élevé");
  const carte = readFileSync("src/components/profile/CarteEtatEntrainement.tsx", "utf8");
  assert.match(carte, /const tropTot = !vide && !historiqueSuffisant\(seances, aujourdhui\);/);
  assert.match(carte, /const etat = vide \|\| tropTot \? null/); assert.match(carte, /const trace = vide \|\| tropTot \? null/);
  assert.match(carte, /\{tropTot \? tx\.tropTot : tx\.vide\}/, "la carte ne dit pas pourquoi elle attend");
  assert.match(readFileSync("src/components/profile/ProfileSettings.tsx", "utf8"), /<CarteEtatEntrainement seances=\{charge\.seances\} raceDate=\{charge\.raceDate\} aujourdhui=\{charge\.aujourdhui\} \/>/, "la carte n'est plus affichée");
});

test("arrêté depuis quatre semaines ou plus : « pas de séance récente », jamais « fraîcheur en hausse »", () => {
  const J = "2026-12-28", jour = (n: number) => new Date(Date.parse(`${J}T12:00:00Z`) - n * 86_400_000).toISOString().slice(0, 10);
  const arrete = (depuis: number) => Array.from({ length: 60 }, (_, i) => ({ date: jour(depuis + 2 * i), tss: 60 }));
  const c = computeLoad(arrete(90), J);
  assert.equal(etatEntrainement({ tsb: c.tsb, ratio: c.ratio, joursAvantCourse: null }).cle, "tap.status.rising", "le scénario ne montre plus le défaut : ce test ne prouve rien");
  for (const n of [28, 90, 180, 330]) assert.equal(sansSeanceRecente(arrete(n), J), true, `arrêté depuis ${n} jours`);
  for (const n of [0, 14, 27]) assert.equal(sansSeanceRecente(arrete(n), J), false, `dernière séance il y a ${n} jours`);
  assert.equal(sansSeanceRecente([], J), true); assert.equal(sansSeanceRecente([{ date: jour(-3) }], J), true, "une séance datée du futur n'est pas une séance faite");
});

console.log(`\n${passed} test(s) passé(s), ${fails.length} échec(s)`);
if (fails.length) process.exit(1);
