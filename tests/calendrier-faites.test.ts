/**
 * LE CALENDRIER MONTRE LES SÉANCES DÉJÀ FAITES (24/12/2026), semaine par semaine.
 * Lancer : npx tsx tests/calendrier-faites.test.ts
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { debutDeSemaine, dureeFaite, lienSeanceFaite, premierJourFaites, semainesFaites, SEMAINES_FAITES, type SeanceFaite } from "../src/lib/calendrier/faites";
import { FAITES_T } from "../src/components/training/faitesI18n";

let passed = 0; const fails: string[] = [];
function test(nom: string, f: () => void) {
  try { f(); passed++; console.log("  ✓ " + nom); } catch (e) { fails.push(nom); console.log("  ✗ " + nom + "\n    " + (e as Error).message); }
}
const JOUR = "2026-12-24"; // un jeudi
const f = (date: string, secondes: number | null = 3000, distanceKm: number | null = 8): SeanceFaite => ({ date, title: "Footing", sport: "Run", distanceKm, secondes });

test("la semaine commence le lundi, ou le dimanche selon le réglage", () => {
  assert.equal(debutDeSemaine(JOUR), "2026-12-21");
  assert.equal(debutDeSemaine("2026-12-21"), "2026-12-21");
  assert.equal(debutDeSemaine("2026-12-27"), "2026-12-21", "le dimanche appartient à la semaine du lundi d'avant");
  assert.equal(debutDeSemaine(JOUR, "sun"), "2026-12-20");
  assert.equal(debutDeSemaine("2026-12-20", "sun"), "2026-12-20");
  // Passage à l'heure d'hiver (25/10/2026) : la semaine garde sept jours.
  assert.equal(debutDeSemaine("2026-10-25"), "2026-10-19");
  assert.equal(debutDeSemaine("2026-10-26"), "2026-10-26");
});

test("huit semaines, la plus récente d'abord, la séance la plus récente en tête", () => {
  assert.equal(SEMAINES_FAITES, 8);
  assert.equal(premierJourFaites(JOUR), "2026-11-02");
  const s = semainesFaites([f("2026-12-22"), f("2026-12-24", 1800), f("2026-12-14"), f("2026-11-02"), f("2026-11-01"), f("2026-12-25")], JOUR);
  assert.deepEqual(s.map((x) => x.debut), ["2026-12-21", "2026-12-14", "2026-11-02"]);
  assert.deepEqual(s[0].seances.map((x) => x.date), ["2026-12-24", "2026-12-22"]);
  assert.equal(s[0].secondes, 4800);
  assert.equal(s.flatMap((x) => x.seances).some((x) => x.date === "2026-11-01"), false, "une séance d'avant la fenêtre est montrée");
  assert.equal(s.flatMap((x) => x.seances).some((x) => x.date === "2026-12-25"), false, "une séance datée de demain est montrée comme faite");
});

test("une date illisible est écartée ; une semaine sans durée ne dit pas « 0 min »", () => {
  const s = semainesFaites([f("", 100), f("pas-une-date"), f("2026-12-23T07:10:00Z", null), f("2026-12-22", 0)], JOUR);
  assert.equal(s.length, 1);
  assert.deepEqual(s[0].seances.map((x) => x.date), ["2026-12-23", "2026-12-22"]);
  assert.equal(s[0].secondes, null);
  assert.deepEqual(semainesFaites([], JOUR), []);
});

test("durée courte et lien vers la fiche", () => {
  assert.deepEqual([20, 59 * 60, 3600, 3900, 7260].map(dureeFaite), ["1 min", "59 min", "1 h 00", "1 h 05", "2 h 01"]);
  assert.equal(lienSeanceFaite({ date: "2026-12-22", title: "Sortie & côtes", sport: "Run", distanceKm: 8.2, secondes: 1 }), "/dashboard/activite?date=2026-12-22&dist=8.2&title=Sortie%20%26%20c%C3%B4tes");
  assert.equal(lienSeanceFaite({ date: "2026-12-22", title: null, sport: null, distanceKm: null, secondes: null }), "/dashboard/activite?date=2026-12-22&dist=&title=");
});

test("la page lit l'erreur et l'écran dit la panne ; textes dans les cinq langues", () => {
  const page = readFileSync("src/app/dashboard/calendrier/page.tsx", "utf8");
  assert.match(page, /const faites: SeanceFaite\[\] \| null = faitesRes\.error \? null/, "une lecture en panne passe pour « aucune séance faite »");
  assert.match(page, /nomAffiche\(nomsChoisis\.get\(String\(w\.id\)\) \?\? null, cleanActivityName\(w\.title\), ""\)/, "le nom brut de la montre revient dans la liste");
  const vue = readFileSync("src/components/training/CalendarView.tsx", "utf8");
  assert.ok(vue.indexOf('aria-labelledby="cal-faites"') > vue.indexOf("{/* Panneau du jour sélectionné */}"), "« Déjà fait » repasse avant le panneau du jour : le panneau s'ouvre hors de l'écran");
  assert.match(vue, /semainesDejaFaites === null \? \(\s*<p[^>]*>\{txFaites\.panne\}<\/p>/, "la panne n'est plus dite");
  assert.match(vue, /faites \? semainesFaites\(faites, todayKey, weekStart\) : null/, "les semaines ne suivent plus le jour ni le réglage du coureur");
  for (const l of ["fr", "en", "de", "es", "pt"] as const) {
    for (const [k, v] of Object.entries(FAITES_T[l])) assert.ok(v.trim(), `${l} : ${k} vide`);
    assert.match(FAITES_T[l].une, /\{n\}/); assert.match(FAITES_T[l].plusieurs, /\{n\}/);
  }
});

test("les consignes de santé restent en clair sur téléphone : le pourquoi n'est ni replié ni caché, le texte de l'agenda n'est pas coupé", () => {
  // Relecture du 28/12/2026 : « douleur signalée, consulte un médecin » vit dans `why`, « saute tout exercice… » à la fin de `detail`.
  const vue = readFileSync("src/components/training/CalendarView.tsx", "utf8").replace(/\{\/\*[\s\S]*?\*\/\}/g, "").replace(/(^|\s)\/\/.*$/gm, "");
  const pourquoi = vue.split("\n").filter((l) => l.includes("coach.why"));
  assert.equal(pourquoi.length, 1, "le pourquoi est affiché à plusieurs endroits : un seul, visible partout");
  assert.match(pourquoi[0], /\{coach\.why && <div className="mt-3 max-w-2xl /);
  assert.doesNotMatch(pourquoi[0], /hidden|line-clamp|<details/, "le pourquoi est caché ou coupé");
  const carte = vue.slice(vue.indexOf("{s.detail && (() => {"), vue.indexOf("{s.tags.length > 0 &&"));
  assert.ok(carte.length > 100, "la carte de l'agenda est introuvable");
  assert.match(carte, /dense \? "line-clamp-2 text-\[10px\]" : "text-xs"\}`\}>\{resume\}/, "le texte de l'agenda est coupé");
  assert.doesNotMatch(carte, /hidden/, "une partie du texte de l'agenda est cachée sur téléphone");
  assert.match(vue, /\{semainesDejaFaites\.map\(/, "les semaines faites ne sont plus affichées");
});

console.log(`\n${passed} test(s) passé(s), ${fails.length} échec(s)`);
if (fails.length) process.exit(1);
