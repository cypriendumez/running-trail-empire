/**
 * PAS DE TEST VMA À FOND JUSTE AVANT UNE COURSE (décision du 17/12/2026).
 *
 * Défaut : la règle du test VMA (`testVmaAEviterDe`, et le verrou du coach dans `autoCoach`) ne regardait
 * pas la date de la prochaine course. Un coureur qui n'avait jamais fait de test pouvait recevoir
 * « 6 min À FOND » deux jours avant une course. Règle : aucun test dans les 10 jours qui la précèdent
 * (jour de course compris), ni pendant la récupération d'après-course (règle existante, `apresCourse`).
 * Une course passée ne compte pas. Toutes les dates sont FIGÉES et passées aux fonctions.
 *
 *   npx tsx tests/test-vma-course.test.ts
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { testVmaAttendLaCourse, testVmaAttendLaCourseAutour, testVmaAEviterDe, modeRemesureDe, JOURS_SANS_TEST_AVANT_COURSE } from "../src/lib/health/testVmaAEviter";
import { prochaineCourse } from "../src/lib/coach/prochaineCourse";
import { motifVma, testVmaPermis, VMA_T } from "../src/lib/coach/vmaMotif";
import { sansAllureInconnue } from "../src/lib/coach/allureInconnue";
import { modeRemesure, REMESURE_T, REMESURE_COACH_FR } from "../src/lib/coach/remesureVma";

let passed = 0; const fails: string[] = [];
function test(nom: string, fn: () => void) {
  try { fn(); passed++; console.log("  ✓ " + nom); }
  catch (e) { fails.push(`${nom} — ${(e as Error).message}`); console.log("  ✗ " + nom + "\n      " + (e as Error).message); }
}
/** Le source sans ses commentaires — sans couper les `://` des adresses. */
const codeNu = (p: string) => readFileSync(p, "utf8").replace(/\/\*[\s\S]*?\*\//g, "")
  .split("\n").map((l) => l.replace(/(^|[^:])\/\/.*$/, "$1")).join("\n");

const JOUR = "2026-12-17";
const course = (date: string) => ({ prochaineCourse: { date }, recuperation: null });

console.log("\nLA RÈGLE, À DATE FIGÉE");
test("le seuil est de 10 jours", () => assert.equal(JOURS_SANS_TEST_AVANT_COURSE, 10));
test("course dans 2 jours : test à éviter (le défaut constaté)", () => {
  assert.equal(testVmaAttendLaCourse(course("2026-12-19"), JOUR), true);
});
test("jour de course, J-1, J-10 : test à éviter", () => {
  for (const d of ["2026-12-17", "2026-12-18", "2026-12-27"]) assert.equal(testVmaAttendLaCourse(course(d), JOUR), true, d);
});
test("J-11 et plus loin : le test reste possible", () => {
  for (const d of ["2026-12-28", "2027-03-01"]) assert.equal(testVmaAttendLaCourse(course(d), JOUR), false, d);
});
test("aucune course, ou une course PASSÉE sans récupération : le test reste possible", () => {
  assert.equal(testVmaAttendLaCourse({ prochaineCourse: null, recuperation: null }, JOUR), false);
  assert.equal(testVmaAttendLaCourse(course("2026-12-15"), JOUR), false, "une course passée bloque encore le test");
  assert.equal(testVmaAttendLaCourse(null, JOUR), false);
});
test("le lendemain d'une course : la récupération en cours écarte le test (règle existante)", () => {
  const ctx = { prochaineCourse: null, recuperation: { course: "10 km de Lyon", reprise: "2026-12-20", fin: "2026-12-23", phase: "sans-intensite" } };
  assert.equal(testVmaAttendLaCourse(ctx, JOUR), true);
});
test("le lendemain d'une course sans distance ou non enregistrée (aucune récupération calculée) : test à éviter", () => {
  const ctx = { prochaineCourse: null, derniereCoursePassee: { date: "2026-12-16" }, recuperation: null };
  assert.equal(testVmaAttendLaCourse(ctx, JOUR), true);
  // J+2 et J+3 sans récupération calculée : toujours écartés (avis @HeadCoach) ; J+4 : de nouveau possible.
  assert.equal(testVmaAttendLaCourse({ ...ctx, derniereCoursePassee: { date: "2026-12-15" } }, JOUR), true, "test à fond à J+2 d'une course déclarée");
  assert.equal(testVmaAttendLaCourse({ ...ctx, derniereCoursePassee: { date: "2026-12-14" } }, JOUR), true, "test à fond à J+3 d'une course déclarée");
  assert.equal(testVmaAttendLaCourse({ ...ctx, derniereCoursePassee: { date: "2026-12-13" } }, JOUR), false, "le test reste bloqué sans fin après une course");
});
test("le contexte expose la dernière course passée, déclarée (saison et objectif remplacé)", () => {
  const src = codeNu("src/lib/ai/coachContext.ts");
  assert.match(src, /const derniereCoursePasseeVue = \(\(\) => \{\s*const passees = \[\s*\.\.\.saison\.map/);
  assert.match(src, /derniereCoursePassee: derniereCoursePasseeVue,/);
  assert.match(src, /objectifDeclare\?\.precedente\?\.raceDate/);
});
test("la source unique écarte la course passée et rend la plus proche (objectif ou calendrier)", () => {
  const c = prochaineCourse({ race: "Marathon", raceDate: "2027-04-11", distanceKm: 42.2 },
    [{ name: "Cross d'hier", date: "2026-12-16" }, { name: "10 km de Noël", date: "2026-12-19" }], JOUR);
  assert.equal(c?.date, "2026-12-19");
  assert.equal(testVmaAttendLaCourse({ prochaineCourse: c, recuperation: null }, JOUR), true);
});

console.log("\nLES ÉCRANS (testVmaAEviterDe) RELISENT L'ÉTAT DU COACH");
const ok = { data: [], error: null };
const etat = (data: Record<string, unknown>) => ({ data: { data }, error: null });
test("état « courseProche » : le bandeau du test se tait", () => {
  assert.equal(testVmaAEviterDe(ok, etat({ courseProche: false })), false, "précondition : rien d'écarté");
  assert.equal(testVmaAEviterDe(ok, etat({ courseProche: true })), true);
});

console.log("\nLE VERROU DU COACH (site d'appel)");
const coach = codeNu("src/lib/ai/autoCoach.ts");
test("autoCoach ne prescrit pas le test quand une course est proche, au jour du coureur et au lendemain", () => {
  assert.match(coach, /const courseProche = testVmaAttendLaCourseAutour\(ctx, jourCoureur\);/);
  assert.match(coach, /if \(testVmaDu && [^{]*&& !courseProche\) \{\s*return prescrireTestVma\(/);
});
test("autoCoach écrit « courseProche » dans son état, que les écrans relisent", () => {
  assert.match(coach, /const stateData = \{[\s\S]*?\n\s*courseProche: courseProche \|\| \(courseAuTest && !testASaisir\),\n/);
});
test("le contexte du coach lit la prochaine course par la source unique, au jour du coureur", () => {
  const ctx = codeNu("src/lib/ai/coachContext.ts");
  assert.match(ctx, /const prochaineCourseVue = \(\(\) => \{ const c = prochaineCourseDe\(objectifDeclare, planifiees, todayStr\);/);
  assert.match(ctx, /prochaineCourse: prochaineCourseVue,/);
});

console.log("\nLE MOTIF DU PLAN ET LA CONSIGNE : TEST PÉRIMÉ, COURSE À J-2");
// Un test VMA de 150 jours (périmé) et une course dans 2 jours, au même jour figé.
const testPerime = { date: "2026-07-20", raison: "age" as const, jours: 150 };
const permis = testVmaPermis({ interdit: false, douleurActive: false, enReprise: false,
  courseProche: testVmaAttendLaCourse({ prochaineCourse: { date: "2026-12-19" }, recuperation: null }, JOUR) });
test("course à J-2 : le test VMA « attend la course »", () => assert.equal(permis, "apres-course"));
test("le motif n'invite plus à refaire le test, dans les 5 langues, et dit qu'il viendra après la course", () => {
  const m = motifVma({ testPerime, aRemesurer: false, test: permis })!;
  const propose = motifVma({ testPerime, aRemesurer: false, test: "propose" })!;
  for (const l of ["fr", "en", "de", "es", "pt"] as const) {
    assert.ok(propose[l].includes(VMA_T[l].refais), `précondition ${l} : hors course, le motif invite au test`);
    assert.ok(!m[l].includes(VMA_T[l].refais), `${l} : « refais un test » à J-2 : ${m[l]}`);
    assert.ok(m[l].endsWith(VMA_T[l].apresCourse), `${l} : ${m[l]}`);
  }
  assert.match(m.fr, /un nouveau test te sera proposé une fois passés ta course et les jours qui la suivent$/);
});
// Cas réel (Cyprien, 20/12/2026) : défi « sub 16 » déclaré le 19/12, NON couru (aucune sortie ce jour-là).
// Le verrou des 3 jours qui suivent la date reste (règle @HeadCoach du 17/12), mais le texte disait « après ta
// course et sa récupération » à un coureur sans course devant lui ni récupération calculée. Le texte doit être
// vrai dans les trois cas du verrou : course à venir, récupération en cours, date tout juste passée.
test("le texte « course proche » ne suppose ni une course à venir ni une récupération (date passée, course non courue)", () => {
  const recup = /récupération|recovery|Erholung|recuperación|recuperação/i;
  for (const l of ["fr", "en", "de", "es", "pt"] as const) {
    assert.doesNotMatch(REMESURE_T[l].course, recup, `${l} : ${REMESURE_T[l].course}`);
    assert.doesNotMatch(VMA_T[l].apresCourse, recup, `${l} : ${VMA_T[l].apresCourse}`);
  }
  assert.doesNotMatch(REMESURE_COACH_FR.course, recup, REMESURE_COACH_FR.course);
  assert.match(REMESURE_COACH_FR.course, /courue ou non/, "l'IA doit savoir qu'une date passée ne prouve pas la course");
  assert.doesNotMatch(codeNu("src/lib/ai/coachContext.ts"), /tout juste courue/, "la consigne à l'IA suppose encore la course courue");
});
test("VMA à remesurer à J-2 ET pendant une récupération : aucun effort décrit, la remesure attend la course", () => {
  const recup = testVmaPermis({ interdit: false, douleurActive: false, enReprise: false,
    courseProche: testVmaAttendLaCourse({ prochaineCourse: null, recuperation: { course: "10 km", reprise: "2026-12-20" } }, JOUR) });
  assert.equal(recup, "apres-course");
  for (const [cas, test, testPerimeCas] of [["J-2", permis, null], ["récupération", recup, null], ["J-2, test périmé", permis, testPerime]] as const) {
    // Le mode passé tel que le coach le calcule, et le mode déduit du seul état du test.
    for (const remesure of [modeRemesure({ medecin: false, douleurActive: false, marcheCourse: false, reprise: false, course: true, testPropose: false }), undefined]) {
      const m = motifVma({ testPerime: testPerimeCas, aRemesurer: true, test, remesure })!;
      for (const l of ["fr", "en", "de", "es", "pt"] as const) {
        assert.ok(m[l].includes(REMESURE_T[l].course), `${cas} (${l}) : ${m[l]}`);
        assert.ok(!m[l].includes(REMESURE_T[l].effort) && !/\b2 km\b/.test(m[l]), `${cas} (${l}) : effort décrit : ${m[l]}`);
      }
    }
  }
});
test("Profil et tuile (modeRemesureDe) : état « courseProche » → mode « course », sans effort décrit", () => {
  const ok2 = { data: [], error: null };
  const etatC = (data: Record<string, unknown>) => ({ data: { data }, error: null });
  assert.equal(modeRemesureDe(ok2, etatC({ courseProche: false })), "effort-test", "précondition : hors course, l'effort-test est décrit");
  assert.equal(modeRemesureDe(ok2, etatC({ courseProche: true })), "course");
  assert.equal(modeRemesure({ medecin: false, douleurActive: false, marcheCourse: false, reprise: true, course: true, testPropose: false }), "reprise", "la reprise reste avant la course");
});
test("hors course, sans autre empêchement, le test reste proposé (contre-poids)", () => {
  assert.equal(testVmaPermis({ interdit: false, douleurActive: false, enReprise: false,
    courseProche: testVmaAttendLaCourse({ prochaineCourse: { date: "2027-03-01" }, recuperation: null }, JOUR) }), "propose");
});
test("le coach lit la course pour le test (site d'appel) : catalogue sans test, consigne et remesure sans invitation", () => {
  const c = codeNu("src/lib/ai/coachContext.ts");
  assert.match(c, /const courseProcheTest = testVmaAttendLaCourseAutour\(\{ prochaineCourse: prochaineCourseVue, derniereCoursePassee: derniereCoursePasseeVue, recuperation: recup \}, todayStr\);/);
  assert.match(c, /testVmaPermis\(\{[^}]*courseProche: courseProcheTest \}\)/);
  assert.match(c, /buildSessionCatalog\(\{[^}]*sansTest: testVma !== "propose" \}\)/);
  assert.match(c, /modeRemesure\(\{[^}]*course: courseProcheTest, testPropose: testVma === "propose" \}\)/);
  assert.match(c, /const consigneTest = testVma === "propose" \? "propose-lui d'en refaire un"[\s\S]{0,400}testVma === "apres-course" \? "COURSE PROCHE/);
});

console.log("\nMÊME FENÊTRE PARTOUT, SÉANCES SANS ALLURE, ATHLÈTE SANS HISTORIQUE");
test("la fenêtre du test : le jour du coureur ET le lendemain (J-11 compte, J-12 non)", () => {
  assert.equal(testVmaAttendLaCourse(course("2026-12-28"), JOUR), false, "précondition : J-11 seul, hors fenêtre");
  assert.equal(testVmaAttendLaCourseAutour(course("2026-12-28"), JOUR), true, "J-11 : le test se poserait demain, à J-10");
  assert.equal(testVmaAttendLaCourseAutour(course("2026-12-29"), JOUR), false, "J-12");
  assert.equal(testVmaAttendLaCourseAutour(course("2026-12-29"), JOUR, "2026-12-19"), true, "J-12, séance dure aujourd'hui : le test se poserait après-demain, à J-10");
  assert.equal(testVmaAttendLaCourseAutour(course("2026-12-30"), JOUR, "2026-12-19"), false, "J-13, séance dure aujourd'hui");
  assert.equal(testVmaAttendLaCourseAutour(course("2026-12-17"), JOUR), true, "jour de course");
});
test("le coach et le motif lisent la MÊME fonction (plus de « refais un test » à J-11 contre « après ta course »)", () => {
  assert.match(coach, /testVmaAttendLaCourseAutour\(ctx, jourCoureur, place\?\.jourTest\)/);
  assert.doesNotMatch(coach, /testVmaAttendLaCourse\(/, "autoCoach a sa propre fenêtre");
  const c = codeNu("src/lib/ai/coachContext.ts");
  assert.match(c, /const courseProcheTest = testVmaAttendLaCourseAutour\(/);
  assert.doesNotMatch(c, /testVmaAttendLaCourse\(/, "le contexte a sa propre fenêtre");
});
test("séance de qualité sans VMA près d'une course : « au ressenti » SANS renvoi au test VMA", () => {
  const t = sansAllureInconnue("Corps : 3×8 min à ~?/km", "fr", testVmaPermis({ interdit: false, douleurActive: false, enReprise: false, courseProche: true }) !== "propose");
  assert.doesNotMatch(t, /test VMA/, t);
  assert.match(sansAllureInconnue("Corps : 3×8 min à ~?/km", "fr", false), /test VMA/, "précondition : hors course, le renvoi au test reste");
  const c = codeNu("src/lib/ai/coachContext.ts");
  assert.equal(c.match(/sansAllureInconnue\([^;]*?, l, testVma !== "propose"\)/g)?.length, 2, "les deux appels lisent l'état réel du test");
  assert.doesNotMatch(c, /sansAllureInconnue\([^;]*?, l, noMaxEffort\)/, "un appel lit encore le seul antécédent");
});
test("athlète sans historique : le test à fond n'est proposé à l'IA que si le test est proposé", () => {
  const c = codeNu("src/lib/ai/coachContext.ts");
  assert.match(c, /ATHLÈTE SANS HISTORIQUE[^`]*\$\{testVma === "propose" \? "propose-lui un test simple[^"]*" : `ne lui propose AUCUN test à fond pour l'instant \(\$\{consigneTest\}\)`\}/);
});

console.log(`\n${passed} test(s) passé(s), ${fails.length} échec(s)`);
if (fails.length) { for (const f of fails) console.log("  ✗ " + f); process.exit(1); }
