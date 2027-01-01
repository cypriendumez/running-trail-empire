/**
 * LES FICHES D'INDICATEURS CONSEILLENT SELON L'ÉTAT DE SANTÉ (23/12/2026).
 *
 * Suite du lot « à la sensation » (tests/sensation-reperes). Restaient, relevés par @HeadCoach :
 *   - la fiche « Objectif » annonçait un verdict, un chrono prédit, « séance à l'allure visée » et « accélère au
 *     dernier quart » à un coureur dont la page Jour J écrit « pas de chrono à viser ni d'allure à tenir » ;
 *   - la fiche « Vitesse » conseillait encore la séance de VMA courte et « fais mieux » pendant un avis médical
 *     attendu ou une douleur active, et les sorties de 30–32 km à qui n'a droit à aucune intensité ;
 *   - les fiches « Forme », « Discipline » et « Zones » conseillaient « ajoute une séance de qualité » sans regarder
 *     le cadre de santé.
 * Aucune règle de santé n'est créée ici : les fiches relisent celles du coach (`effortMaximalInterdit`,
 * `intensiteInterdite`, `pilotageSensation`, `qualiteAEviterDe`, et le mode de remesure de la tuile VMA).
 *
 * Toutes les fiches sont EXÉCUTÉES, à date fixée (`aujourdhui` et `maintenant` passés aux fonctions fenêtrées).
 *
 *   npx tsx tests/fiches-sante.test.ts
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ficheIndicateur, type DonneesFiche } from "../src/lib/indicateurs/fiches";
import { chargerDonnees } from "../src/lib/indicateurs/donnees";
import { TEXTES } from "../src/lib/indicateurs/textes";
import { FicheIndicateur } from "../src/components/indicateurs/FicheIndicateur";
import { JOURJ_T } from "../src/lib/coach/jourJI18n";
import { packJourJ } from "../src/lib/coach/jourJ";
import { effortDurExcluDe, remesureSelonCadre, REMESURE_T, type ModeRemesure } from "../src/lib/coach/remesureVma";
import { testVmaAEviterDe, effortDurExcluPour, modeRemesureDe } from "../src/lib/health/testVmaAEviter";
import { ANTECEDENTS_SANS_EFFORT_MAXIMAL, ANTECEDENTS_SANS_INTENSITE, effortMaximalInterdit, intensiteInterdite } from "../src/lib/health/effortMaximal";
import type { Workout } from "../src/types";

process.exitCode = 1; // remis à 0 par le résumé : un arrêt en route ne passe pas pour un succès
let passed = 0; const fails: string[] = [];
const test = (nom: string, fn: () => void) => { try { fn(); passed++; console.log(`  OK ${nom}`); } catch (e) { fails.push(nom); console.log(`  ✗ ${nom} — ${(e as Error).message}`); } };
const code = (f: string) => readFileSync(f, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").split("\n").map((l) => l.replace(/(^|[^:])\/\/.*$/, "$1")).join("\n");
const LANGS = ["fr", "en", "de", "es", "pt"] as const;
type L = (typeof LANGS)[number];

// ── Un coureur, à date FIXÉE : seize footings faciles sur 26 jours, une VMA de test, un marathon dans 40 jours ──
const AUJ = "2026-12-23", MAINT = Date.parse("2026-12-23T12:00:00Z");
const jour = (n: number) => new Date(MAINT - n * 864e5).toISOString().slice(0, 10);
const seance = (n: number, km: number, x: Partial<Workout> = {}): Workout => ({
  id: `s${n}-${km}`, user_id: "u", title: `Sortie ${km} km`, type: "easy", sport: "run", source: "garmin", date: jour(n), duration_seconds: Math.round(km * 300),
  distance_km: km, elevation_gain_m: 20, avg_hr: 145, max_hr: 175, tss: km * 6, hr_zone_seconds: [Math.round(km * 150), Math.round(km * 150), 0, 0, 0], ...x } as Workout);
const FACILES = [0, 1, 2, 4, 5, 7, 8, 9, 11, 12, 14, 16, 18, 20, 23, 26].map((n, i) => seance(n, [8, 6, 10, 7, 12, 8, 9, 6, 11, 8, 12, 9, 7, 12, 8, 10][i]));
/** Une séance sur deux en intervalles, l'essentiel du temps en Z3–Z5 : « trop d'intensité ». */
const DURES = FACILES.map((w, i) => (i % 2 === 0 ? ({ ...w, type: "interval", hr_zone_seconds: [300, 300, 600, 1200, 600] } as Workout) : w));
const OBJECTIF = { race: "Marathon de test", distanceKm: 42.195, raceDate: jour(-40), targetSeconds: 3 * 3600, targetTime: "3h00" };
const donnees = (x: Partial<DonneesFiche> = {}, lang: L = "fr"): DonneesFiche => {
  const seances = x.seances ?? FACILES;
  return { lang, aujourdhui: AUJ, maintenant: MAINT, seances, historique: seances,
    vfc: Array.from({ length: 30 }, (_, i) => ({ date: jour(i), hrv_ms: 80 + (i % 5) * 3, physiological_state: "optimal" as const })),
    sommeil: [{ date: jour(0), sleep_score: 82, total_sleep_min: 470 }], charge: seances.map((w) => ({ date: w.date, tss: w.tss, type: w.type, duration_seconds: w.duration_seconds })),
    vma: { vma: 15, source: { type: "test", date: jour(20) } as DonneesFiche["vma"]["source"] }, objectif: OBJECTIF, plan: null, fcRepos: 48, ...x };
};
/** La date longue, écrite comme la fiche l'écrit. */
const LOC: Record<L, string> = { fr: "fr-FR", en: "en-GB", de: "de-DE", es: "es-ES", pt: "pt-PT" };
const dateLongue = (l: L, iso: string) => new Intl.DateTimeFormat(LOC[l], { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }).format(new Date(`${iso}T12:00:00Z`));
/** Tout le texte qu'une fiche affiche. */
const lu = (f: ReturnType<typeof ficheIndicateur>) => JSON.stringify(f);
/** Les cadres : l'antécédent seul, le cadre du moment seul, la qualité à ne pas suggérer seule (course proche). */
const ANTECEDENT = { effortMaxInterdit: true, testVmaExclu: true, qualiteExclue: true };
const MOMENT = { effortDurExclu: true, testVmaExclu: true, qualiteExclue: true };
const COURSE_PROCHE = { testVmaExclu: true, qualiteExclue: true };

console.log("\n=== LES FICHES CONSEILLENT SELON L'ÉTAT DE SANTÉ ===\n");

test("la décision : quels modes de remesure écartent tout effort dur, sur les vraies lectures", () => {
  const attendu: Record<ModeRemesure, boolean> = { "effort-test": false, effort: false, course: false, medecin: true, douleur: true, marche: true, reprise: true, "plus-tard": true };
  // Tous les modes existants sont jugés : un mode ajouté plus tard sans décision fait rougir ce test.
  assert.deepEqual(Object.keys(REMESURE_T.fr).sort(), Object.keys(attendu).sort());
  for (const [mode, v] of Object.entries(attendu)) assert.equal(effortDurExcluDe(mode as ModeRemesure), v, mode);
  // Sur les lectures que reçoivent les écrans (aptitude, état du coach, profil, douleur).
  const apt = { data: [], error: null }, etat = (x: object) => ({ data: { data: x }, error: null }), sansDouleur = { active: false };
  const avisAttendu = { data: [{ data: { oui: ["poitrine"], date: jour(5), avisMedecin: null } }], error: null };
  const cas: [string, ModeRemesure, boolean][] = [
    ["coureur ordinaire", modeRemesureDe(apt, etat({}), undefined, sansDouleur), false],
    ["course proche", modeRemesureDe(apt, etat({ courseProche: true }), undefined, sansDouleur), false],
    ["avis médical attendu", modeRemesureDe(avisAttendu, etat({}), undefined, sansDouleur), true],
    ["douleur active", modeRemesureDe(apt, etat({}), undefined, { active: true }), true],
    ["marche-course", modeRemesureDe(apt, etat({ marcheCourse: { etape: 3 } }), undefined, sansDouleur), true],
    ["reprise après un arrêt", modeRemesureDe(apt, etat({ repriseArret: "sans-qualite" }), undefined, sansDouleur), true],
    ["état du coach illisible", modeRemesureDe(apt, { data: null, error: { message: "panne" } }, undefined, sansDouleur), true],
    ["antécédent, avec le profil", modeRemesureDe(apt, etat({}), { data: { health_conditions: ["cardiaque"] } }, sansDouleur), true],
  ];
  for (const [nom, mode, v] of cas) assert.equal(effortDurExcluDe(mode), v, `${nom} : mode ${mode}`);
});

test("la règle commune à la carte et aux fiches : le kiné y compte, l'état du coach absent n'est pas un cadre de santé", () => {
  const apt = { data: [], error: null }, sain = { active: false }, rien = { data: [], error: null };
  const etat = (x: object) => ({ data: { data: x }, error: null });
  const kine = (x: object) => ({ data: [{ data: { dureeMaxMin: null, sansIntensite: false, seancesMaxSemaine: null, jusquAu: jour(-5), majA: jour(5), ...x } }], error: null });
  const profil = (...h: string[]) => ({ data: { health_conditions: h }, error: null }), sansAntecedent = profil();
  const avisDonne = { data: [{ data: { oui: [], date: jour(5), avisMedecin: jour(5), couvre: ["hypertension"] } }], error: null };
  const panne = { data: null, error: { message: "panne" } };
  const cas: [string, boolean, boolean][] = [
    // Le profil vaut une case cochée au questionnaire (PR 296) : sans avis médical, aucun effort dur conseillé.
    ["hypertension au profil, sans avis médical", effortDurExcluPour(apt, etat({}), sain, rien, AUJ, profil("hypertension")), true],
    ["hypertension au profil, avis médical donné", effortDurExcluPour(avisDonne, etat({}), sain, rien, AUJ, profil("hypertension")), false],
    ["asthme au profil", effortDurExcluPour(apt, etat({}), sain, rien, AUJ, profil("asthme")), false],
    ["profil illisible", effortDurExcluPour(apt, etat({}), sain, rien, AUJ, panne), true],
    ["état du coach présent", effortDurExcluPour(apt, etat({ qBudget: 1 }), sain, rien, AUJ, sansAntecedent), false],
    ["inscrit sans test VMA : aucun état du coach", effortDurExcluPour(apt, { data: null, error: null }, sain, rien, AUJ, sansAntecedent), false],
    ["course proche", effortDurExcluPour(apt, etat({ courseProche: true }), sain, rien, AUJ, sansAntecedent), false],
    ["sans état, douleur active", effortDurExcluPour(apt, { data: null, error: null }, { active: true }, rien, AUJ, sansAntecedent), true],
    ["marche-course", effortDurExcluPour(apt, etat({ marcheCourse: { etape: 2 } }), sain, rien, AUJ, sansAntecedent), true],
    ["kiné : sans intensité", effortDurExcluPour(apt, etat({}), sain, kine({ sansIntensite: true }), AUJ, sansAntecedent), true],
    ["kiné : durée bornée", effortDurExcluPour(apt, etat({}), sain, kine({ dureeMaxMin: 40 }), AUJ, sansAntecedent), true],
    ["kiné : nombre de sorties seulement", effortDurExcluPour(apt, etat({}), sain, kine({ seancesMaxSemaine: 3 }), AUJ, sansAntecedent), false],
    ["kiné : consigne expirée", effortDurExcluPour(apt, etat({}), sain, kine({ sansIntensite: true, jusquAu: jour(1) }), AUJ, sansAntecedent), false],
    ["consignes illisibles", effortDurExcluPour(apt, etat({}), sain, panne, AUJ, sansAntecedent), true],
    ["état du coach illisible", effortDurExcluPour(apt, panne, sain, rien, AUJ, sansAntecedent), true],
    ["aptitude illisible", effortDurExcluPour(panne, etat({}), sain, rien, AUJ, sansAntecedent), true],
  ];
  for (const [nom, lu, attendu] of cas) assert.equal(lu, attendu, nom);
  // Le test à fond suit la même attente : hypertension au profil, sans avis médical.
  assert.equal(testVmaAEviterDe(apt, etat({}), profil("hypertension"), sain, rien, { jour: AUJ }), true); assert.equal(testVmaAEviterDe(avisDonne, etat({}), sansAntecedent, sain, rien, { jour: AUJ }), false);
});

test("carte VMA : pendant une consigne du kiné, aucun effort à fond ni à 85 % n'est décrit", () => {
  for (const l of LANGS) for (const m of ["effort", "effort-test"] as const) {
    assert.match(REMESURE_T[l][m], /85/, `${l} : précondition`);
    assert.equal(remesureSelonCadre(m, true), "plus-tard"); assert.equal(remesureSelonCadre(m, false), m);
    assert.doesNotMatch(REMESURE_T[l][remesureSelonCadre(m, true)], /85/, `${l} : un effort reste décrit`);
  }
  for (const m of ["medecin", "douleur", "marche", "reprise", "course", "plus-tard"] as const) assert.equal(remesureSelonCadre(m, true), m, `${m} : son motif est perdu`);
  assert.match(code("src/app/dashboard/page.tsx"), /const remesureVma = remesureSelonCadre\(modeRemesureDe\([^\n]*\), effortDurExclu\);/);
});

test("les drapeaux des fiches viennent des lectures de santé : antécédent d'un côté, cadre du moment de l'autre ; la carte décide pareil", () => {
  const d = code("src/lib/indicateurs/donnees.ts");
  assert.match(d, /const sansIntensite = !!lectSante\[2\]\.error \|\| intensiteInterdite\(antecedents\);/);
  assert.match(d, /const effortDurExclu = effortDurExcluPour\(lectSante\[0\], lectSante\[1\], lectSante\[3\], consignes, aujourdhui, lectSante\[2\]\);/);
  assert.match(d, /lang, aujourdhui, testVmaExclu, qualiteExclue, effortMaxInterdit, sensation, sansIntensite, effortDurExclu, profilIllisible: !!lectSante\[2\]\.error,/);
  // La carte VMA : même fonction, sur les lectures du tableau de bord.
  const c = code("src/components/dashboard/BentoDashboard.tsx");
  assert.match(c, /\? t\(effortMaximalInterdit\(\(profile as \{ health_conditions\?: unknown \} \| null\)\?\.health_conditions\) \|\| effortDurExclu\s*\? \(\(sourceVma\.efforts \?\? 1\) >= 2 \? "dash\.vma\.jusqua2SansEffort" : "dash\.vma\.jusquaSansEffort"\)/);
  const page = code("src/app/dashboard/page.tsx");
  assert.match(page, /const effortDurExclu = !!profileRes\.error \|\| effortDurExcluPour\(\{ data: lignesApt, error: eApt \}, etatCoachRes, douleurRes, consignesRes, streakToday, profileRes\);/);
  assert.match(page, /effortDurExclu=\{effortDurExclu\}/);
  // La liste « sans intensité » est dans la liste « sans effort maximal » : le drapeau de la fiche ne peut pas la manquer.
  for (const a of ANTECEDENTS_SANS_INTENSITE) assert.ok(effortMaximalInterdit([a]) && intensiteInterdite([a]), a);
});

test("fiche « Vitesse » : ni séance de VMA ni « plus rapide » pendant un cadre de santé du moment ; la sortie de 30 km suit sa propre règle", () => {
  const plusVite = { fr: /effort plus rapide/, en: /faster effort/, de: /schnellere Leistung/, es: /esfuerzo más rápido/, pt: /esforço mais rápido/ };
  const aFond = { fr: /effort à fond/, en: /all-out effort/, de: /Ausbelastung/, es: /esfuerzo a tope/, pt: /esforço máximo/ };
  for (const l of LANGS) for (const efforts of [1, 2]) {
    const t = TEXTES[l].vitesse;
    const src = { objectif: null, vma: { vma: 15, source: { type: "seances", date: jour(20), km: 8, jusquAu: "2027-01-29", efforts } as DonneesFiche["vma"]["source"] } };
    const temoin = ficheIndicateur("vitesse", donnees(src, l)).conseils;
    assert.ok(temoin.includes(t.conseilProgres) && temoin.includes(t.conseilLong) && temoin.some((c) => plusVite[l].test(c)), `${l} ${efforts} : précondition — le témoin lit les trois invitations`);
    // Le cadre du moment (avis médical attendu, douleur active, marche-course, reprise) : plus aucune des trois.
    const moment = ficheIndicateur("vitesse", donnees({ ...src, effortDurExclu: true }, l)).conseils;
    assert.ok(!moment.includes(t.conseilProgres), `${l} ${efforts} : séance de VMA conseillée pendant un cadre de santé`);
    assert.ok(!moment.includes(t.conseilLong), `${l} ${efforts} : sorties de 30 km conseillées pendant un cadre de santé`);
    assert.ok(temoin.includes(t.conseilTest) && !moment.includes(t.conseilTest), `${l} ${efforts} : « un test à fond » reste conseillé pendant un cadre de santé`);
    assert.ok(!moment.some((c) => plusVite[l].test(c)), `${l} ${efforts} : « un effort plus rapide » reste`);
    assert.ok(moment.some((c) => /29/.test(c)), `${l} ${efforts} : l'explication (jusqu'à quand) a disparu avec l'invitation`);
    // Aucune intensité permise : la sortie de 30 km disparaît. L'effort maximal interdit SEUL la garde.
    assert.ok(!ficheIndicateur("vitesse", donnees({ ...src, effortMaxInterdit: true, sansIntensite: true }, l)).conseils.includes(t.conseilLong), `${l} ${efforts} : sorties de 30 km sans intensité permise`);
    assert.ok(ficheIndicateur("vitesse", donnees({ ...src, effortMaxInterdit: true }, l)).conseils.includes(t.conseilLong), `${l} ${efforts} : l'effort maximal interdit seul retire la sortie longue`);
    // Course proche ou plan sans qualité : plus de séance de VMA (la règle des autres fiches) ; le reste ne change pas.
    assert.deepEqual(ficheIndicateur("vitesse", donnees({ ...src, ...COURSE_PROCHE }, l)).conseils, temoin.filter((c) => c !== t.conseilTest && c !== t.conseilProgres), `${l} ${efforts} : une course proche change les autres conseils`);
  }
  for (const l of LANGS) {
    const src = { objectif: null, vma: { vma: 15, source: { type: "avantReprise", date: jour(30), km: 8 } as DonneesFiche["vma"]["source"] } };
    const texte = (x: Partial<DonneesFiche>) => { const f = ficheIndicateur("vitesse", donnees({ ...src, ...x }, l)); return `${f.statut?.libelle} ${f.verdict}`; };
    assert.match(texte({}), aFond[l], `${l} : précondition — le témoin lit « à confirmer par un effort à fond »`);
    assert.doesNotMatch(texte({ effortDurExclu: true }), aFond[l], `${l} : l'invitation reste pendant un cadre de santé`);
    assert.doesNotMatch(texte({ effortMaxInterdit: true }), aFond[l], `${l} : l'invitation reste malgré l'effort maximal interdit`);
  }
});

test("fiche « Vitesse », VMA de test : « refais le test » ne se dit pas pendant un cadre de santé", () => {
  for (const l of LANGS) {
    const t = TEXTES[l].vitesse, c = (x: Partial<DonneesFiche>) => ficheIndicateur("vitesse", donnees(x, l)).conseils;
    assert.ok(c({}).includes(t.conseilRetest), `${l} : précondition`);
    for (const x of [{ effortDurExclu: true }, { effortMaxInterdit: true }, COURSE_PROCHE]) assert.ok(!c(x).includes(t.conseilRetest), `${l} ${JSON.stringify(x)} : « refais le test de 6 minutes »`);
  }
});

test("fiche « Forme » : « séance de qualité » et « allonge ta sortie longue » suivent le cadre de santé ; le score ne bouge pas", () => {
  for (const l of LANGS) {
    const t = TEXTES[l].forme, plan = TEXTES[l].charge.conseilSuisPlan;
    const f = (x: Partial<DonneesFiche>) => ficheIndicateur("forme", donnees({ objectif: null, ...x }, l));
    const temoin = f({});
    assert.ok(temoin.conseils.includes(t.conseilVitesse), `${l} : précondition — le témoin lit « une séance de qualité par semaine »`);
    assert.ok(temoin.conseils.some((c) => c.startsWith(t.conseilEndurance("").slice(0, 25))), `${l} : précondition — le témoin lit « allonge ta sortie longue »`);
    const allonge = (c: string[]) => c.some((x) => x.startsWith(t.conseilEndurance("").slice(0, 25)));
    // La qualité n'est pas à suggérer (course proche, plan sans qualité) : la séance de qualité disparaît, la sortie longue reste.
    const proche = f(COURSE_PROCHE);
    assert.ok(!proche.conseils.includes(t.conseilVitesse) && proche.conseils.includes(plan) && allonge(proche.conseils), `${l} course proche : ${proche.conseils.join(" | ")}`);
    // L'effort maximal interdit seul : idem (le coach lui garde la sortie longue).
    const antecedent = f(ANTECEDENT);
    assert.ok(!antecedent.conseils.includes(t.conseilVitesse) && allonge(antecedent.conseils), `${l} antécédent : ${antecedent.conseils.join(" | ")}`);
    // Cadre du moment, à la sensation, ou aucune intensité : ni l'une ni l'autre — « suis ton plan », UNE fois.
    for (const [nom, x] of [["moment", MOMENT], ["sensation", { ...ANTECEDENT, sensation: true }], ["sans intensité", { ...ANTECEDENT, sansIntensite: true }]] as const) {
      const c = f(x).conseils;
      assert.ok(!c.includes(t.conseilVitesse) && !allonge(c), `${l} ${nom} : un conseil d'effort reste — ${c.join(" | ")}`);
      assert.equal(c.filter((y) => y === plan).length, 1, `${l} ${nom} : « suis ton plan » absent ou répété — ${c.join(" | ")}`);
    }
    // À trois semaines de la course : le plan pour tous, témoin compris (28/12/2026).
    const affut = (x: Partial<DonneesFiche>) => ficheIndicateur("forme", donnees({ objectif: { ...OBJECTIF, raceDate: jour(-10) }, ...x }, l)).conseils;
    for (const x of [{}, COURSE_PROCHE, ANTECEDENT, MOMENT]) assert.ok(!affut(x).includes(t.conseilVitesse) && !allonge(affut(x)) && affut(x).includes(plan), `${l} affûtage : ${affut(x).join(" | ")}`);
    // Les chiffres et les autres conseils (récupération) ne dépendent pas du cadre.
    for (const x of [COURSE_PROCHE, ANTECEDENT, MOMENT]) {
      const g = ficheIndicateur("forme", donnees(x, l)), ref = ficheIndicateur("forme", donnees({}, l));
      assert.equal(g.valeur, ref.valeur); assert.deepEqual(g.composantes, ref.composantes); assert.equal(g.verdict, ref.verdict);
      assert.ok(ref.conseils.includes(t.conseilRecuperation) && g.conseils.includes(t.conseilRecuperation), `${l} : le conseil de récupération a disparu`);
    }
  }
});

test("fiche « Discipline » : « ajoute du seuil ou de la VMA » ne se dit pas à qui la qualité n'est pas à suggérer ; « trop d'intensité » se dit toujours", () => {
  for (const l of LANGS) {
    const t = TEXTES[l].discipline, plan = TEXTES[l].charge.conseilSuisPlan;
    const f = (x: Partial<DonneesFiche>) => ficheIndicateur("discipline", donnees(x, l));
    assert.ok(f({}).conseils.includes(t.conseilPrecisionFacile), `${l} : précondition — le témoin lit « il manque une séance de qualité »`);
    for (const x of [COURSE_PROCHE, ANTECEDENT, MOMENT, { effortMaxInterdit: true }, { effortDurExclu: true }]) {
      const g = f(x);
      assert.ok(!g.conseils.includes(t.conseilPrecisionFacile) && g.conseils.includes(plan), `${l} ${JSON.stringify(x)} : ${g.conseils.join(" | ")}`);
      assert.ok(g.conseils.includes(t.conseilRecup), `${l} : le conseil de récupération a disparu`);
      assert.equal(g.valeur, f({}).valeur);
    }
    // Trop d'intensité : ralentir se conseille à tout le monde, cadre de santé ou non.
    for (const x of [{}, ANTECEDENT, MOMENT]) assert.ok(f({ seances: DURES, ...x }).conseils.includes(t.conseilPrecisionDur), `${l} : « trop d'intensité » n'est plus dit`);
    // Course dans les trois semaines : l'intensité vient du plan. Sans intensité permise, l'excès est réel et se dit.
    const course = (x: Partial<DonneesFiche>, n: number) => f({ seances: DURES, objectif: { ...OBJECTIF, raceDate: jour(-n) }, ...x }).conseils;
    for (const n of [0, 4, 15, 21]) {
      assert.ok(!course({}, n).includes(t.conseilPrecisionDur) && course({}, n).includes(TEXTES[l].zones.conseilDur), `${l} J-${n} : la fiche défait une séance du plan`);
      for (const x of [{ effortDurExclu: true }, { sansIntensite: true }]) assert.ok(course(x, n).includes(t.conseilPrecisionDur), `${l} J-${n} : l'excès n'est plus dit`);
    }
    assert.ok(course({}, 22).includes(t.conseilPrecisionDur));
  }
});

test("fiche « Zones » : ni « pas assez d'intensité » ni « ajoute une séance de qualité » à qui l'effort dur est écarté ; « trop d'intensité » reste", () => {
  for (const l of LANGS) {
    const t = TEXTES[l].zones, plan = TEXTES[l].charge.conseilSuisPlan;
    const f = (x: Partial<DonneesFiche>) => ficheIndicateur("zones", donnees(x, l));
    const temoin = f({});
    assert.equal(temoin.statut?.libelle, t.tropFacile, `${l} : précondition — tout en zones faciles`);
    assert.deepEqual(temoin.conseils, [t.conseilFacile]); assert.ok(temoin.reperes?.lignes.some((r) => r.actif));
    // Course proche : le constat sur six semaines reste, seul le conseil change.
    const proche = f(COURSE_PROCHE);
    assert.equal(proche.statut?.libelle, t.tropFacile); assert.ok(proche.reperes); assert.deepEqual(proche.conseils, [plan]);
    const intense = { fr: /VMA|stimulation|80 ?%|progress/, en: /intervals|stimulus|80%/i, de: /Intervalle|Reiz|80 ?%/, es: /series|estímulo|80 ?%/, pt: /séries|estímulo|80 ?%/ };
    // Le pourquoi et la mesure (généraux) mis à part, plus rien ne pousse à l'intensité ni ne désigne une cible à atteindre.
    const corps = (g: ReturnType<typeof f>) => JSON.stringify({ ...g, pourquoi: "", mesure: "", sources: [], tableaux: [] });
    assert.match(corps(temoin), intense[l], `${l} : précondition — le témoin lit les doses d'intensité`);
    // Une séance sur trois en partie dure : 80 à 90 % de facile, « bien réparti » pour un coureur ordinaire.
    const reparties = FACILES.map((w, k) => (k % 3 === 0 ? ({ ...w, hr_zone_seconds: [900, 900, 300, 600, 0] } as Workout) : w));
    assert.equal(f({ seances: reparties }).statut?.libelle, t.polarise, `${l} : précondition — bien réparti`);
    assert.deepEqual(f({ seances: reparties }).conseils, [t.conseilBien]);
    assert.deepEqual(f({ seances: reparties, ...COURSE_PROCHE }).conseils, [plan], `${l} : « garde cette répartition » quand la qualité n'est pas à suggérer`);
    // Antécédent ou cadre du moment : ni état, ni repère, ni couleur de jugement ; le pourcentage reste.
    for (const seances of [FACILES, reparties]) for (const x of [ANTECEDENT, MOMENT, { effortMaxInterdit: true }, { effortDurExclu: true }]) {
      const g = f({ seances, ...x }), ref = f({ seances });
      assert.equal(g.statut, undefined, `${l} ${JSON.stringify(x)} : « ${g.statut?.libelle} » affiché`);
      assert.equal(g.reperes, undefined, `${l} : les repères désignent encore une cible`);
      assert.deepEqual(g.conseils, [plan]);
      assert.doesNotMatch(corps(g), intense[l], `${l} : ${corps(g).match(intense[l])?.[0]} reste dans la fiche`);
      assert.equal(g.valeur, ref.valeur); assert.equal(g.composantes?.[0].ton, "neutre"); assert.deepEqual(g.tableaux, ref.tableaux);
      assert.ok(g.verdict.includes(g.valeur));
    }
    // Trop d'intensité : dit à tout le monde ; sans dose de VMA ni repère « pas assez d'intensité » sous un cadre de santé.
    for (const x of [{}, ANTECEDENT, MOMENT]) {
      const g = f({ seances: DURES, ...x });
      assert.equal(g.statut?.libelle, t.tropDur, `${l} : « trop d'intensité » n'est plus l'état`);
      assert.deepEqual(g.conseils, [t.conseilDur]);
      if ("testVmaExclu" in x) { assert.equal(g.reperes, undefined); assert.doesNotMatch(corps(g), intense[l], `${l} trop dur : ${corps(g).match(intense[l])?.[0]}`); } else assert.ok(g.reperes);
    }
  }
});

test("fiches « Volume », « VFC », « Charge », « Forme » : pas de hausse ni de séance clé pendant un cadre de santé", () => {
  for (const l of LANGS) {
    const T = TEXTES[l], plan = T.charge.conseilSuisPlan;
    const v = (x: Partial<DonneesFiche>) => ficheIndicateur("volume", donnees(x, l)).conseils;
    assert.ok(v({}).includes(T.volume.conseilRampe) && v({ effortMaxInterdit: true }).includes(T.volume.conseilRampe), `${l} : précondition`);
    for (const x of [{ effortDurExclu: true }, { sensation: true }, { sansIntensite: true }]) assert.ok(!v(x).includes(T.volume.conseilRampe) && v(x).includes(plan), `${l} ${JSON.stringify(x)} : « augmente de 10 % » reste conseillé`);
    // Ratio de charge : ni « reprends progressivement » (8 jours sans courir), ni « si tu augmentes » (charge stable).
    const regulier = (de: number) => Array.from({ length: 60 - de }, (_, i) => ({ date: jour(i + de), tss: 40, type: "easy", duration_seconds: 2400 })) as DonneesFiche["charge"];
    for (const [de, conseil] of [[8, T.acwr.conseilSous], [0, T.acwr.conseilOptimal]] as const) {
      const r = (x: Partial<DonneesFiche>) => ficheIndicateur("acwr", donnees({ charge: regulier(de), ...x }, l)).conseils;
      assert.deepEqual(r({}), [conseil], `${l} : précondition`); assert.deepEqual(r({ effortMaxInterdit: true }), [conseil]);
      for (const x of [{ effortDurExclu: true }, { sensation: true }, { sansIntensite: true }]) assert.deepEqual(r(x), [plan], `${l} ${JSON.stringify(x)} : « ${conseil} »`);
    }
    // La mise en garde, elle, reste dite à tous.
    const monte = Array.from({ length: 60 }, (_, i) => ({ date: jour(i), tss: i < 7 ? 120 : 40, type: "easy", duration_seconds: 2400 })) as DonneesFiche["charge"];
    const garde = (x: Partial<DonneesFiche>) => ficheIndicateur("acwr", donnees({ charge: monte, ...x }, l)).conseils;
    assert.ok([T.acwr.conseilVigilance, T.acwr.conseilRisque].includes(garde({})[0]), `${l} : précondition — charge qui monte`);
    assert.deepEqual(garde({ effortDurExclu: true }), garde({}), `${l} : la mise en garde a disparu`);
    // Un seul drapeau suffit : `qualiteExclue` peut être faux alors que le cadre écarte l'effort dur.
    const haute = Array.from({ length: 30 }, (_, i) => ({ date: jour(i), hrv_ms: i === 0 ? 130 : 80 + (i % 5) * 3, physiological_state: "optimal" as const }));
    const h = (x: Partial<DonneesFiche>) => ficheIndicateur("vfc", donnees({ vfc: haute as never, ...x }, l)).conseils;
    assert.ok(h({}).includes(T.vfc.conseilAuDessus), `${l} : précondition — VFC haute`);
    assert.ok(!h({ effortDurExclu: true }).includes(T.vfc.conseilAuDessus) && h({ effortDurExclu: true }).includes(T.vfc.conseilNormale), `${l} : « bon jour pour la qualité »`);
    // Le verdict dit comme le conseil : seule sa phrase « bon jour pour une séance de qualité » change.
    const w = (x: Partial<DonneesFiche>) => ficheIndicateur("vfc", donnees({ vfc: haute as never, ...x }, l)).verdict;
    assert.notEqual(w({}), w({ qualiteExclue: true }), `${l} : précondition — deux verdicts`);
    assert.equal(w({ effortDurExclu: true }), w({ qualiteExclue: true }), `${l} : le verdict garde « bon jour pour la qualité »`);
    const anciennes = FACILES.slice(6), frais = { seances: anciennes, historique: anciennes, objectif: null, charge: Array.from({ length: 60 }, (_, i) => ({ date: jour(i + 6), tss: 40, type: "easy", duration_seconds: 2400 })) as DonneesFiche["charge"] };
    const c = (x: Partial<DonneesFiche>) => ficheIndicateur("charge", donnees({ ...frais, ...x }, l)).conseils;
    assert.ok(c({}).includes(T.charge.conseilFrais), `${l} : précondition — frais : ${c({}).join(" | ")}`);
    assert.deepEqual(c({ effortDurExclu: true }), [plan], `${l} : « bon moment pour une séance clé »`);
  }
  // « Quatre séances courtes valent mieux que deux longues » ne se dit pas à qui attend un avis médical.
  const src = code("src/lib/indicateurs/fiches.ts");
  assert.match(src, /conseils\.push\(d\.effortDurExclu \|\| courseApproche\(d\) \? T\.charge\.conseilSuisPlan : t\.conseilRegularite\)/);
});

test("fiche « Objectif », à effort contrôlé : ni chrono, ni allure, ni verdict — la consigne du Jour J, mot pour mot", () => {
  // La MÊME règle que le pack Jour J : tout antécédent sans effort maximal y passe en mode « controle ».
  assert.match(code("src/app/dashboard/jour-j/page.tsx"), /effortControle: effortMaximalInterdit\(p\?\.health_conditions\),/);
  assert.match(code("src/lib/indicateurs/donnees.ts"), /const effortMaxInterdit = !!lectSante\[2\]\.error \|\| effortMaximalInterdit\(antecedents\);/);
  for (const a of ANTECEDENTS_SANS_EFFORT_MAXIMAL) {
    const pack = packJourJ({ objectif: { nom: "x", date: "2027-02-01", distanceKm: 42.195, viseSec: 10800, officielle: true }, joursRestants: 40, vma: 15, socle: null,
      ameliorationAttendue: 0, progressionMesuree: false, dplusM: 40, terrain: "route", poidsKg: 60, meteo: null, effortControle: effortMaximalInterdit([a]) });
    assert.equal(pack.mode, "controle", a);
  }
  for (const l of LANGS) {
    const t = TEXTES[l].objectif;
    const f = (x: Partial<DonneesFiche>, j = -40) => ficheIndicateur("objectif", donnees({ objectif: { ...OBJECTIF, raceDate: jour(j) }, ...x }, l));
    const temoin = f({});
    assert.ok(temoin.statut && temoin.verdict.includes("3h00") && temoin.composantes!.length === 5 && temoin.calcul.length === 3, `${l} : précondition — le témoin a verdict, chronos et calcul`);
    assert.ok(temoin.conseils.includes(t.conseilSpecifique) && temoin.conseils.includes(t.conseilAmbitieux), `${l} : précondition — le témoin lit les conseils d'allure`);
    for (const j of [-10, -40, -80]) {
      const c = f(ANTECEDENT, j);
      assert.equal(c.vide, undefined, `${l} J${j} : la fiche est vide`);
      assert.equal(c.statut, undefined, `${l} J${j} : un verdict de portée (« ${c.statut?.libelle} ») est affiché`);
      assert.equal(c.verdict, t.verdictControle(OBJECTIF.race, dateLongue(l, jour(j)), -j), `${l} J${j}`);
      assert.ok(c.verdict.startsWith(`${OBJECTIF.race}, `) && c.verdict.includes(String(-j)), `${l} J${j} : la course ou le compte à rebours manque`);
      assert.equal(c.valeur, f({}, j).valeur, `${l} J${j} : le compte à rebours a changé`);
      // Aucun chrono ni allure nulle part : ni le visé (3h00, 4'16/km), ni le prédit, ni le projeté.
      assert.doesNotMatch(lu(c), /\d+h\d\d|\d'\d\d/, `${l} J${j} : un chrono ou une allure reste — ${lu(c).match(/[^"]*(\d+h\d\d|\d'\d\d)[^"]*/)?.[0]}`);
      assert.deepEqual(c.composantes!.map((x) => x.libelle), [t.preparation], `${l} J${j}`);
      assert.deepEqual(c.calcul, [], `${l} J${j} : le calcul d'un chrono est expliqué`);
      assert.equal(c.mesure, t.mesureControle); assert.equal(c.pourquoi, t.pourquoiControle);
      // La consigne du Jour J en premier, puis « suis ton plan » ; la nutrition reste à six semaines de la course.
      assert.equal(c.conseils[0], JOURJ_T[l].controle, `${l} J${j}`);
      assert.equal(c.conseils[1], TEXTES[l].charge.conseilSuisPlan, `${l} J${j}`);
      assert.deepEqual(c.conseils.slice(2), j >= -42 ? [t.conseilNutrition] : [], `${l} J${j}`);
      for (const interdit of [t.conseilSpecifique, t.conseilFoncier, t.conseilAmbitieux]) assert.ok(!c.conseils.includes(interdit), `${l} J${j} : « ${interdit.slice(0, 40)}… » reste`);
    }
    // Les textes neufs ne nomment aucun antécédent et ne portent aucun chiffre.
    for (const s of [t.mesureControle, t.pourquoiControle]) assert.doesNotMatch(s, /\d|cardia|covid|grossesse|pregnan|schwanger|embaraz|gravidez|Herz|coraz|cœur|heart/i, `${l} : ${s}`);
    assert.equal(t.verdict(OBJECTIF.race, "D", 3, "V", "P").startsWith(t.verdictControle(OBJECTIF.race, "D", 3)), true, `${l} : le verdict sans chrono n'est plus le début du verdict complet`);
    assert.equal(t.verdictControle("C", "D", 1).includes("1"), true);
  }
});

test("fiche « Objectif », hors effort contrôlé : les chronos restent, les conseils d'allure suivent le cadre de santé", () => {
  for (const l of LANGS) {
    const t = TEXTES[l].objectif, plan = TEXTES[l].charge.conseilSuisPlan;
    const f = (x: Partial<DonneesFiche>, j = -40) => ficheIndicateur("objectif", donnees({ objectif: { ...OBJECTIF, raceDate: jour(j) }, ...x }, l));
    for (const [j, phase] of [[-10, plan], [-40, t.conseilSpecifique], [-80, t.conseilFoncier]] as const) {
      assert.equal(f({}, j).conseils[0], phase, `${l} J${j} : précondition`);
      // Course proche ou plan sans qualité : « suis ton plan » à la place du conseil d'allure ; la stratégie de course reste.
      const proche = f(COURSE_PROCHE, j);
      assert.equal(proche.conseils[0], plan, `${l} J${j}`); assert.ok(proche.conseils.includes(t.conseilAmbitieux), `${l} J${j} : la stratégie de course a disparu pour un coureur ordinaire`);
      // Cadre de santé du moment : ni conseil d'allure, ni « accélère au dernier quart ».
      const moment = f(MOMENT, j);
      assert.equal(moment.conseils[0], plan, `${l} J${j}`); assert.ok(!moment.conseils.includes(t.conseilAmbitieux), `${l} J${j} : « accélère au dernier quart » pendant un cadre de santé`);
      for (const g of [proche, moment]) { assert.deepEqual(g.composantes, f({}, j).composantes); assert.equal(g.verdict, f({}, j).verdict); assert.deepEqual(g.statut, f({}, j).statut); assert.equal(g.conseils[0] === JOURJ_T[l].controle, false); }
    }
  }
});

test("fiche « Objectif », antécédents illisibles : la même prudence, sans affirmer un antécédent", () => {
  for (const l of LANGS) {
    const t = TEXTES[l].objectif, g = ficheIndicateur("objectif", donnees({ ...ANTECEDENT, sensation: true, sansIntensite: true, profilIllisible: true }, l));
    assert.ok(!lu(g).includes(JOURJ_T[l].controle) && g.pourquoi !== t.pourquoiControle, `${l} : la fiche affirme un antécédent que personne n'a lu`);
    assert.doesNotMatch(lu(g), /\d+h\d\d|\d'\d\d/); assert.equal(g.statut, undefined);
    assert.deepEqual(g.conseils, [TEXTES[l].charge.conseilSuisPlan, t.conseilNutrition]);
  }
});

/** Une base factice : chaque lecture rend la ligne prévue pour sa table et son type, ou une panne. */
type Reponse = { data: unknown; error: { message: string; code: string } | null };
const base = (rep: (table: string, type: string, colonnes: string) => Reponse | undefined) => ({
  from: (table: string) => {
    let type = "", colonnes = "", unique = false;
    const q: Record<string, unknown> = {};
    const p: unknown = new Proxy(q, { get: (_, m) => {
      if (m === "then") return (ok: (r: Reponse) => unknown) => Promise.resolve(rep(table, type, colonnes) ?? { data: unique ? null : [], error: null }).then(ok);
      return (...a: unknown[]) => { if (m === "select") colonnes = String(a[0]); if (m === "eq" && a[0] === "type") type = String(a[1]); if (m === "maybeSingle" || m === "single") unique = true; return p; };
    } });
    return p;
  } });
const charge = (rep: Parameters<typeof base>[0]) => chargerDonnees(base(rep) as never, "u", "fr", AUJ);
const silence = async <R,>(fn: () => Promise<R>) => { const e = console.error; console.error = () => {}; try { return await fn(); } finally { console.error = e; } };
void (async () => {
const ordinaire = await charge(() => undefined);
const kine = await charge((_, type) => (type === "consignes_kine" ? { data: [{ data: { sansIntensite: true, jusquAu: jour(-5) } }], error: null } : undefined));
const cardiaque = await charge((table, _, c) => (table === "profiles" && String(c).startsWith("health_conditions") ? { data: { health_conditions: ["cardiaque"] }, error: null } : undefined));
// Son avis médical est donné, et couvre la pathologie : l'antécédent ne joue plus que par ses propres règles.
const cardiaqueSuivi = await charge((table, type, c) => (table === "profiles" && String(c).startsWith("health_conditions") ? { data: { health_conditions: ["cardiaque"] }, error: null }
  : type === "aptitude" ? { data: [{ data: { oui: [], date: jour(5), avisMedecin: jour(5), couvre: ["cardiaque"] } }], error: null } : undefined));
const illisible = await silence(() => charge((table, _, c) => (table === "profiles" && String(c).startsWith("health_conditions") ? { data: null, error: { message: "panne", code: "XX000" } } : undefined)));
test("le CHARGEUR, exécuté : inscrit sans état du coach, consigne du kiné, antécédent, antécédents illisibles (et le bandeau de panne)", () => {
  const drapeaux = (d: Awaited<ReturnType<typeof charge>>) => [d.effortMaxInterdit, d.sansIntensite, d.sensation, d.effortDurExclu, d.profilIllisible];
  assert.deepEqual(drapeaux(ordinaire), [false, false, false, false, false]); assert.deepEqual(ordinaire.pannes, []);
  assert.deepEqual(drapeaux(kine), [false, false, false, true, false]);
  assert.deepEqual(drapeaux(cardiaque), [true, false, false, true, false], "sans avis médical, aucun effort dur"); assert.deepEqual(cardiaque.pannes, []);
  assert.deepEqual(drapeaux(cardiaqueSuivi), [true, false, false, false, false], "avis donné");
  assert.deepEqual(drapeaux(illisible), [true, true, true, true, true]); assert.equal(illisible.pannes.length, 1, "la panne des antécédents n'est pas dite");
  assert.match(code("src/lib/indicateurs/donnees.ts"), /await signalerLectures\("indicateurs", userId, sante\);/);
});

test("la fiche RENDUE : pas de titre « calcul » au-dessus de rien à effort contrôlé ; la consigne du Jour J est à l'écran", () => {
  const titres = Object.fromEntries(["forme", "volume", "vitesse", "discipline", "objectif", "vfc", "zones", "charge", "acwr"].map((k) => [k, k])) as Parameters<typeof FicheIndicateur>[0]["titres"];
  const html = (cle: "objectif" | "zones", x: Partial<DonneesFiche>) => renderToStaticMarkup(createElement(FicheIndicateur, { fiche: ficheIndicateur(cle, donnees(x)), titres, textes: TEXTES.fr.commun, lang: "fr" }));
  const titreCalcul = TEXTES.fr.commun.calcul, echappe = (s: string) => s.replace(/&/g, "&amp;").replace(/'/g, "&#x27;").replace(/"/g, "&quot;");
  assert.ok(html("objectif", {}).includes(echappe(titreCalcul)), "précondition : la fiche témoin rend sa section de calcul");
  const controle = html("objectif", ANTECEDENT);
  assert.ok(!controle.includes(echappe(titreCalcul)), "un titre « calcul » est rendu sans calcul");
  assert.ok(controle.includes(echappe(JOURJ_T.fr.controle)), "la consigne du Jour J n'est pas à l'écran");
  assert.ok(controle.includes(echappe(TEXTES.fr.objectif.pourquoiControle)) && !controle.includes(echappe(TEXTES.fr.objectif.pourquoi)), "le « pourquoi » parle encore de comparer le visé au prédit");
  assert.doesNotMatch(controle.replace(/<[^>]+>/g, " "), /3h00|4&#x27;16/, "le chrono visé est à l'écran");
  // Une fiche sans repères garde son calcul (Zones, effort dur écarté) ; avec les deux, rien ne change.
  const zones = html("zones", MOMENT);
  assert.ok(zones.includes(echappe(titreCalcul)) && !zones.includes(echappe(TEXTES.fr.zones.tropFacile)) && !zones.includes("stimulation"), "la fiche Zones perd son calcul, ou garde « pas assez d'intensité »");
  assert.ok(html("zones", {}).includes(echappe(TEXTES.fr.commun.reperes)));
  // Des repères sans calcul : les repères restent, sans titre « calcul » au-dessus de rien.
  const sansCalcul = renderToStaticMarkup(createElement(FicheIndicateur, { fiche: { ...ficheIndicateur("zones", donnees({})), calcul: [] }, titres, textes: TEXTES.fr.commun, lang: "fr" }));
  assert.ok(!sansCalcul.includes(echappe(titreCalcul)) && sansCalcul.includes(echappe(TEXTES.fr.commun.reperes)), "un titre « calcul » est rendu sans calcul, ou les repères ont disparu");
});

console.log(`\n${passed} test(s) passé(s), ${fails.length} échec(s)`);
if (fails.length === 0) process.exitCode = 0;
})();
