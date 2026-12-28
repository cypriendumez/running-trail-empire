/**
 * « TON ANNÉE » (24/12/2026) : le récapitulatif ne compte que ce qui a été couru dans l'année, et tait ce qui manque.
 * Lancer : npx tsx tests/bilan-annee.test.ts
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { anneeDemandee, bilanAnnee, bornesAnnee, type SeanceAnnee } from "../src/lib/annee/bilanAnnee";
import { ANNEE_T } from "../src/lib/annee/anneeI18n";
import { anneeDuBilan } from "../src/lib/annee/anneeDuBilan";

let passed = 0; const fails: string[] = [];
function test(nom: string, f: () => void) {
  try { f(); passed++; console.log("  ✓ " + nom); } catch (e) { fails.push(nom); console.log("  ✗ " + nom + "\n    " + (e as Error).message); }
}
const run = (date: string, km: number, sec: number | null = null, extra: Partial<SeanceAnnee> = {}): SeanceAnnee =>
  ({ date, sport: "Run", distance_km: km, duration_seconds: sec, elevation_gain_m: null, ...extra });

const SEANCES: SeanceAnnee[] = [
  run("2025-12-31", 30, 9000, { lieu: "Lille" }),                    // année d'avant : jamais comptée
  run("2026-01-05", 10.2, 2700, { lieu: "Lambersart", elevation_gain_m: 40 }),
  run("2026-01-07", 8, 2600, { lieu: "Lambersart" }),
  run("2026-03-14", 10.1, 2640, { lieu: "Lille" }),                  // meilleur 10 km de l'année
  run("2026-03-15", 21.3, 6300, { lieu: "Lambersart", elevation_gain_m: 120 }),
  run("2026-03-21", 9.6, 2300),                                      // trop court pour un 10 km : ne compte pas comme chrono
  { date: "2026-03-22", sport: "Ride", distance_km: 60, duration_seconds: 7200, elevation_gain_m: 500, lieu: "Lille" },
  run("2027-01-01", 12, 3600),                                       // année d'après
];

test("seules les sorties de course de l'année comptent", () => {
  const b = bilanAnnee(SEANCES, 2026);
  assert.equal(b.sorties, 5);
  assert.ok(Math.abs(b.km - 59.2) < 1e-9, `km = ${b.km}`);
  assert.equal(b.secondes, 2700 + 2600 + 2640 + 6300 + 2300);
  assert.equal(b.denivele, 160, "le dénivelé du vélo est compté dans la course");
  assert.equal(b.autresSeances, 1);
  assert.equal(b.vide, false);
});

test("les chronos viennent de l'année, et seulement d'une sortie qui a couvert la distance", () => {
  const b = bilanAnnee(SEANCES, 2026);
  const dix = b.chronos.find((c) => c.id === "chrono-10k");
  assert.equal(dix?.date, "2026-03-14");
  assert.equal(dix?.value, "44 min 00");
  assert.equal(b.chronos.find((c) => c.id === "chrono-semi")?.date, "2026-03-15");
  assert.equal(b.chronos.find((c) => c.id === "chrono-5k"), undefined, "un 5 km est inventé");
  assert.equal(b.chronos.find((c) => c.id === "chrono-marathon"), undefined);
  assert.equal(b.records.find((r) => r.id === "record-distance")?.date, "2026-03-15", "la plus longue sortie vient d'une autre année");
});

test("le mois le plus couru et le départ le plus fréquent", () => {
  const b = bilanAnnee(SEANCES, 2026);
  assert.equal(b.moisFort?.mois, 2, "mars attendu");
  assert.ok(Math.abs((b.moisFort?.km ?? 0) - 41) < 1e-9);
  assert.deepEqual(b.depart, { nom: "Lambersart", sorties: 3 });
  // Le vélo parti de Lille ne compte pas ; une commune vue une seule fois n'est pas un « préféré ».
  assert.equal(bilanAnnee([run("2026-02-01", 5, 1500, { lieu: "Lille" })], 2026).depart, null);
  // À égalité, l'ordre alphabétique : le résultat ne dépend pas de l'ordre de lecture.
  const egal = [run("2026-02-01", 5, 1, { lieu: "Lille" }), run("2026-02-02", 5, 1, { lieu: "Arras" }), run("2026-02-03", 5, 1, { lieu: "Lille" }), run("2026-02-04", 5, 1, { lieu: "Arras" })];
  assert.equal(bilanAnnee(egal, 2026).depart?.nom, "Arras");
  assert.equal(bilanAnnee([...egal].reverse(), 2026).depart?.nom, "Arras");
});

test("ce qui manque n'est pas remplacé par un zéro", () => {
  const b = bilanAnnee([run("2026-05-01", 7), run("2026-05-03", 6)], 2026);
  assert.equal(b.secondes, null, "une durée de 0 s est affichée");
  assert.equal(b.denivele, null, "un dénivelé de 0 m est affiché");
  assert.equal(b.depart, null);
  assert.deepEqual(b.chronos, []);
  const vide = bilanAnnee(SEANCES, 2024);
  assert.equal(vide.vide, true);
  assert.equal(vide.moisFort, null);
  assert.equal(vide.meilleureSemaine, null);
  assert.equal(bilanAnnee([{ date: "2026-06-01", sport: "Ride", distance_km: 40, duration_seconds: 3600 }], 2026).vide, true, "une année de vélo seul passe pour une année de course");
});

test("l'année de l'adresse : plausible ou ignorée", () => {
  assert.equal(anneeDemandee("2025", "2026-12-24"), 2025);
  assert.equal(anneeDemandee(["2024", "2023"], "2026-12-24"), 2024);
  for (const brut of [undefined, "", "abc", "2027", "1999", "2025.5", "-1"]) assert.equal(anneeDemandee(brut, "2026-12-24"), 2026, `« ${brut} »`);
  assert.deepEqual(bornesAnnee(2026), { du: "2026-01-01", au: "2026-12-31" });
});

test("la page : lecture paginée, panne dite, lieu lu à part ; textes dans les cinq langues", () => {
  const page = readFileSync("src/app/dashboard/annee/page.tsx", "utf8");
  assert.match(page, /\.range\(page \* 1000, page \* 1000 \+ 999\)/, "la lecture est tronquée à 1000 lignes sans le dire");
  assert.match(page, /if \(r\.error\) \{ erreur = r\.error; break; \}/, "une erreur de lecture passe pour une année vide");
  assert.match(page, /\{erreur \? \(\s*<p[^>]*>\{tx\.panne\}<\/p>/, "la panne n'est plus dite à l'écran");
  assert.doesNotMatch(page, /select\("id, date[^"]*lieu/, "`lieu` est relu avec les autres colonnes : sans la migration 054, toute la page tombe");
  for (const l of ["fr", "en", "de", "es", "pt"] as const) {
    for (const [k, v] of Object.entries(ANNEE_T[l])) assert.ok(v.trim(), `${l} : ${k} vide`);
    assert.match(ANNEE_T[l].titre, /\{annee\}/); assert.match(ANNEE_T[l].vide, /\{annee\}/);
    assert.match(ANNEE_T[l].departDetail, /\{n\}/); assert.match(ANNEE_T[l].autres, /\{n\}/);
    assert.doesNotMatch(ANNEE_T[l].autre, /\{n\}/); assert.notEqual(ANNEE_T[l].sortie, ANNEE_T[l].sorties, `${l} : pas de singulier`);
  }
});

test("en janvier, la carte du profil ouvre l'année qui vient de finir", () => {
  assert.equal(anneeDuBilan("2026-12-31"), 2026);
  assert.equal(anneeDuBilan("2027-01-01"), 2026);
  assert.equal(anneeDuBilan("2027-01-31"), 2026);
  assert.equal(anneeDuBilan("2027-02-01"), 2027);
  const profil = readFileSync("src/components/profile/ProfileSettings.tsx", "utf8");
  assert.match(profil, /href=\{`\/dashboard\/annee\?annee=\$\{anneeDuBilan\(charge\.aujourdhui\)\}`\}/, "la carte ouvre une année vide en janvier");
});

test("la page ne lit que les séances du coureur, dans l'année demandée, page par page", () => {
  const src = readFileSync("src/app/dashboard/annee/page.tsx", "utf8").replace(/(^|\s)\/\/.*$/gm, "");
  const lectures = src.split('sb.from("workouts")').slice(1).map((l) => l.slice(0, l.indexOf(";")));
  assert.equal(lectures.length, 2);
  for (const l of lectures) for (const f of ['.eq("user_id", user.id)', '.gte("date", du)', '.lte("date", au)', ".range(page * 1000, page * 1000 + 999)"]) assert.ok(l.includes(f), `une lecture a perdu ${f}`);
});

console.log(`\n${passed} test(s) passé(s), ${fails.length} échec(s)`);
if (fails.length) process.exit(1);
