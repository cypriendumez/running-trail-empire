/**
 * REFAIRE UN TEST VMA À LA DEMANDE (20/12/2026, `lib/coach/testVmaDemande`).
 *
 * Défaut constaté : le test 6 min n'existait qu'au tout début. Le coach ne le prescrivait qu'à un coureur sans VMA
 * mesurée, et sa saisie disparaissait dès le premier test : un coureur qui voulait se tester chaque année n'avait
 * aucun moyen de le faire. Ces tests figent : où le coach pose le test (un jour calme, jamais près d'une course ni
 * à côté d'une séance dure), qu'il ne recule pas chaque jour, quand la demande s'éteint, et que chaque interdit
 * du test du départ s'applique aussi au test redemandé.
 */
process.env.TZ = "UTC";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import type { PlanDay } from "../src/lib/ai/autoPlan";
import { longuesPourLui,
  placerTestVma, demandeEnCours, jourDeLaDemande, TEST_VMA_REFAIT, DUREE_DEMANDE_JOURS, TYPE_TEST_VMA_DEMANDE,
} from "../src/lib/coach/testVmaDemande";
import { allegerApresLongue } from "../src/lib/coach/allegerApresLongue";
import { testVmaAEviterDe } from "../src/lib/health/testVmaAEviter";
import { TYPES_NOTIFIES } from "../src/lib/notifications/panneau";
import { jourVouluDe, jourVouluValide } from "../src/lib/coach/testVmaDemande";
import { estQualitePrescrite } from "../src/lib/coach/qualiteRecente";

let passed = 0; const fails: string[] = [];
function test(nom: string, fn: () => void) {
  try { fn(); passed++; console.log("  ✓ " + nom); }
  catch (e) { fails.push(`${nom} — ${(e as Error).message}`); console.log("  ✗ " + nom + "\n      " + (e as Error).message); }
}
const code = (f: string) => readFileSync(f, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");

const J0 = "2026-12-21";
const j = (n: number) => { const d = new Date(`${J0}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const jourPlan = (n: number, type: string, o: Partial<PlanDay> = {}): PlanDay =>
  ({ date: j(n), type, title: type, detail: type, why: "", tags: [], confirmed: n < 5, ...o });
/** Lun. footing, mar. VMA, mer. footing, jeu. footing, ven. repos, sam. sortie longue, dim. footing. */
const semaine = (): PlanDay[] => [
  jourPlan(0, "Endurance"), jourPlan(1, "VMA"), jourPlan(2, "Endurance"), jourPlan(3, "Endurance"),
  jourPlan(4, "Repos"), jourPlan(5, "Sortie longue"), jourPlan(6, "Endurance"),
];
const SANS_COURSE = { prochaineCourse: null, derniereCoursePassee: null, recuperation: null };

test("le test prend la place de la séance VMA de la semaine, rien d'autre ne bouge", () => {
  const r = placerTestVma(semaine(), j(0), SANS_COURSE, TEST_VMA_REFAIT);
  assert.equal(r.date, j(1), "la séance VMA du mardi");
  const test = r.semaine.find((d) => d.date === j(1))!;
  assert.equal(test.type, "Test");
  assert.match(test.detail, /6 min À FOND/);
  assert.match(test.detail, /3 accélérations progressives/, "échauffement terminé par des accélérations");
  assert.match(test.detail, /Arrête-toi si une douleur apparaît, en cas de malaise ou de douleur dans la poitrine, et consulte un médecin/);
  assert.match(test.detail, /Profil/, "la séance dit où saisir le résultat");
  assert.ok(test.tags.includes("Qualité"), "tag « Qualité » : le test compte comme séance dure les jours suivants");
  assert.ok(estQualitePrescrite({ sessionType: test.type, tags: test.tags }), "le moteur voit le test passé comme une qualité");
  assert.equal(test.i18n?.en?.title, TEST_VMA_REFAIT.en.title, "les autres langues suivent");
  assert.equal(r.semaine.length, 7, "une séance remplacée, aucune ajoutée ni retirée");
  assert.deepEqual(r.semaine.filter((d) => d.date !== j(1)), semaine().filter((d) => d.date !== j(1)), "le reste du plan est intact");
  assert.equal(r.semaine.filter((d) => d.type === "Endurance").length, 4, "les quatre footings faciles restent");
});

test("pas de séance VMA (seuil seul, budget à zéro, semaine allégée) : pas de test, la demande attend", () => {
  const sansVma = semaine().map((d) => (d.type === "VMA" ? jourPlan(1, "Seuil") : d));
  const r = placerTestVma(sansVma, j(0), SANS_COURSE, TEST_VMA_REFAIT);
  assert.equal(r.date, null);
  assert.deepEqual(r.semaine, sansVma);
  const footings = [0, 1, 2, 3, 4, 5, 6].map((n) => jourPlan(n, "Endurance"));
  assert.equal(placerTestVma(footings, j(0), SANS_COURSE, TEST_VMA_REFAIT).date, null, "jamais à la place d'un footing");
});

test("une journée longue POUR LUI : 45 min, 1,3 fois l'habitude, et 90 min ou les trois quarts de la plus longue du mois", () => {
  const un = (m: number, km?: number) => ({ date: j(0), duration_seconds: m * 60, distance_km: km ?? null });
  const mois = (...minutes: number[]) => minutes.map((m, k) => ({ date: j(-1 - 2 * k), duration_seconds: m * 60, distance_km: null }));
  const lu = (couru: ReturnType<typeof un>[], avant: ReturnType<typeof mois>) => longuesPourLui([...couru, ...avant], j(0));
  const m100 = mois(40, 60, 40, 40, 100, 40, 40, 60, 40, 40);
  assert.deepEqual(lu([un(75)], m100), [j(0)]); assert.deepEqual(lu([un(40), un(35)], m100), [j(0)], "deux sorties le même jour s'additionnent");
  assert.deepEqual(lu([un(74)], m100), [], "1,3 fois l'habitude ne suffit pas : c'est un gros footing");
  assert.deepEqual(lu([un(100)], mois(80, 80, 80, 80)), [], "tous les jours 80 min : 100 n'est pas une sortie longue");
  assert.deepEqual(lu([un(44)], mois(25, 25, 25, 25)), [], "moins de 45 min");
  // Une grande sortie dans le mois ne cache plus les suivantes : 4 h de trail la veille, puis 2 h 50.
  const trail = mois(240, 70, 60, 60, 240, 70, 60, 60);
  assert.deepEqual(lu([un(170)], trail), [j(0)]); assert.deepEqual(lu([un(90)], trail), [j(0)]); assert.deepEqual(lu([un(89)], trail), []);
  // Deux sorties par semaine : l'habitude est la courte, pas la sortie longue elle-même.
  assert.deepEqual(lu([un(86)], mois(86, 46, 86, 46, 86, 46, 86, 46)), [j(0)]);
  // Au-delà de 28 jours, plus rien ne compte ; sans aucune sortie dans le mois, la durée seule.
  const vieux = [{ date: j(-29), duration_seconds: 100 * 60, distance_km: null }];
  assert.deepEqual(lu([un(70)], [...mois(40, 60, 40, 40, 40, 60), ...vieux]), [j(0)]);
  assert.deepEqual(lu([un(89)], vieux), []); assert.deepEqual(lu([un(90)], vieux), [j(0)]);
  assert.deepEqual(longuesPourLui([...m100, { date: j(0), duration_seconds: null }], j(0)), [], "sans durée, rien n'est supposé");
});

test("un footing PRÉVU et suivi, à 20 % près, n'est jamais une longue sortie ; une journée doublée se lit une fois", () => {
  const mois = [50, 50, 50, 50, 100, 50, 50, 50].map((m, k) => ({ date: j(-1 - 2 * k), duration_seconds: m * 60, distance_km: m / 5.5 }));
  const lu = (km: number, min: number, ...prevues: { sessionType: string; moment?: string; tags?: string[] }[]) =>
    longuesPourLui([{ date: j(0), duration_seconds: min * 60, distance_km: km }, ...mois], j(0), prevues.map((p) => ({ date: j(0), ...p }))).length;
  const footing = { sessionType: "Endurance", tags: ["Endurance", "Z2", "16 km"] };
  assert.equal(lu(16, 91), 1, "rien de prévu : longue"); assert.equal(lu(16, 91, footing), 0, "prévu et suivi");
  assert.equal(lu(19.2, 110, footing), 0, "20 % de plus"); assert.equal(lu(19.3, 110, footing), 1, "au-delà, il a couru autre chose");
  // La durée aussi (allure habituelle 5'30, donc 88 min prévues) : en montagne, 16 km en 2 h 45 ne sont plus ce footing ; 15 % plus lent (chaleur), si.
  assert.equal(lu(16, 165, footing), 1); assert.equal(lu(16, 101, footing), 0); assert.equal(lu(16, 114, footing), 0); assert.equal(lu(16, 115, footing), 1);
  // L'allure habituelle est la médiane des 28 jours : deux sorties de sentier, une très rapide ou une vieille sortie lente ne la changent pas.
  const jours = (...allures: number[]) => allures.map((al, k) => ({ date: j(-1 - 2 * k), duration_seconds: 50 * 60, distance_km: 50 / al }));
  const avec = (avant: { date: string; duration_seconds: number; distance_km: number }[], min: number, km = 16) => longuesPourLui([{ date: j(0), duration_seconds: min * 60, distance_km: km }, ...avant], j(0), [{ date: j(0), ...footing }]).length;
  assert.equal(avec(jours(5.5, 5.5, 5.5, 5.5, 9.5, 9.5, 4), 116), 1); assert.equal(avec(jours(5.5, 5.5, 5.5, 5.5, 9.5, 9.5, 4), 113), 0);
  assert.equal(avec(jours(5.5, 9.5), 165), 0, "autant de sentier que de route : son allure est aussi celle du sentier");
  const lentes = [-29, -31, -33].map((k) => ({ date: j(k), duration_seconds: 50 * 60, distance_km: 50 / 9.5 }));
  assert.equal(avec([...jours(5.5, 5.5), ...lentes], 165), 1, "au-delà de 28 jours, plus rien ne compte");
  assert.equal(avec(jours(5.5, 5.5, 5.5), 116, 19), 1, "la durée se compare aux kilomètres PRÉVUS");
  const sansKm = mois.map((c) => ({ ...c, distance_km: null })), prevu = [{ date: j(0), ...footing }];
  assert.deepEqual(longuesPourLui([{ date: j(0), duration_seconds: 9900, distance_km: 16 }, ...sansKm], j(0), prevu), [], "aucune allure connue : la distance seule");
  assert.equal(lu(16, 91, { sessionType: "Récup", tags: ["Récup", "Z1", "40 min"] }), 1); assert.equal(lu(16, 91, { sessionType: "Récup", tags: ["76 min"] }), 0);
  for (const sessionType of ["Sortie longue", "Repos", "Renfo", "VMA"]) assert.equal(lu(16, 91, { ...footing, sessionType }), 1, `${sessionType} : une longue sortie reste une longue sortie`);
  assert.equal(lu(16, 91, footing, { sessionType: "Renfo", tags: ["Renfo"] }), 0, "le renforcement du jour n'y change rien");
  // Le soir porte la distance des DEUX footings : 16 km en tout, pas 16 de plus le matin.
  const matin = { sessionType: "Endurance", moment: "matin", tags: ["Endurance", "Z1", "Matin", "9 km"] }, soir = { ...footing, moment: "soir" };
  assert.equal(lu(16, 91, soir, matin), 0); assert.equal(lu(22, 125, soir, matin), 1);
  assert.equal(lu(16, 91, { sessionType: "Endurance", tags: [] }), 1, "prévu sans distance ni durée : rien n'est supposé");
});

test("le jour où le coach allège, pas de « 6 min à fond » : ni à la place d'une VMA raccourcie, ni sur le jour choisi", () => {
  // Constaté en rejouant 4 h 30 de sommeil : « Séance VMA (allégée) » du matin remplacée par le test (29/12/2026).
  const plan = (vma: number, o: Partial<PlanDay> = {}): PlanDay[] => [0, 1, 2, 3, 4, 5, 6].map((n) => (n === vma ? jourPlan(n, "VMA", o) : jourPlan(n, n % 2 ? "Repos" : "Endurance")));
  const pose = (s: PlanDay[], ctx: object, deja: string | null = null, o: object = {}) => placerTestVma(s, j(0), { ...SANS_COURSE, ...ctx }, TEST_VMA_REFAIT, deja, o).date;
  const feu = (level: string) => ({ readiness: { level } });
  // Témoins : la même semaine, feu vert ou jaune, porte bien le test.
  for (const f of ["vert", "jaune"]) assert.equal(pose(plan(0), feu(f), j(0)), j(0), `feu ${f}`);
  assert.equal(pose(plan(0), { bilanMatin: { allege: false } }, j(0)), j(0), "bilan du matin correct");
  // La VMA raccourcie, d'aujourd'hui ou de plus tard dans la semaine : jamais remplacée.
  const courte = { title: "Séance VMA (allégée)" };
  for (const n of [0, 3]) for (const deja of [null, j(n)]) assert.equal(pose(plan(n, courte), {}, deja), null, `VMA raccourcie à J+${n}`);
  // Le jour même sous feu orange, rouge ou mauvais bilan : pas de test, même sur un titre sans mention.
  for (const c of [feu("orange"), feu("rouge"), { bilanMatin: { allege: true } }]) {
    assert.equal(pose(plan(0), c, j(0)), null, `VMA du jour, ${JSON.stringify(c)}`);
    assert.equal(pose([0, 1, 2, 3, 4, 5, 6].map((n) => jourPlan(n, n ? "Repos" : "Seuil")), c, j(0)), null, `seuil du jour, ${JSON.stringify(c)}`);
    // Un jour simple choisi par le coureur : le test attend la VMA de la semaine.
    assert.equal(pose(plan(4), c, j(0), { jourVoulu: j(0) }), j(4), `jour choisi, ${JSON.stringify(c)}`);
    // Le feu d'aujourd'hui ne dit rien des jours suivants.
    assert.equal(pose(plan(4), c, j(4)), j(4), `test de J+4, ${JSON.stringify(c)}`);
  }
  assert.equal(pose(plan(4), {}, j(0), { jourVoulu: j(0) }), j(0), "témoin : le jour choisi, sans fatigue");
  // VMA raccourcie ce matin seulement, test choisi plus tard : elle devient le footing, le test garde son jour.
  assert.equal(pose(plan(0, courte), feu("orange"), j(4), { jourVoulu: j(4) }), j(4), "échange avec la VMA raccourcie du jour");
  // Raccourcie pour toute la semaine (étiquette), ou un autre jour : le test ne la prend pas.
  assert.equal(pose(plan(0, { ...courte, tags: ["VMA", "Qualité", "Allégée"] }), feu("orange"), j(4), { jourVoulu: j(4) }), null, "semaine allégée");
  assert.equal(pose(plan(2, courte), {}, j(4), { jourVoulu: j(4) }), null, "VMA raccourcie d'un autre jour");
});

test("le lendemain seul : la séance dure devient un footing facile, un double seuil n'en laisse qu'un, rien d'autre ne bouge", () => {
  const plan = [jourPlan(0, "Repos"), jourPlan(1, "Seuil", { moment: "matin" }), jourPlan(1, "Seuil", { moment: "soir" }), jourPlan(2, "VMA"), jourPlan(3, "Sortie longue")];
  const o = { date: j(0), km: 0, allureFacile: "6'00", lendemainSeul: true }, r = allegerApresLongue(plan, o);
  assert.deepEqual(r.map((d) => d.type), ["Repos", "Récup", "VMA", "Sortie longue"]);
  assert.deepEqual([r[0], r[2], r[3]], [plan[0], plan[3], plan[4]]); assert.match(r[1].why, /^Tu viens de courir longtemps/);
  assert.equal(new Set([r[1].why, ...Object.values(r[1].i18n ?? {}).map((t) => t!.why)]).size, 5, "cinq langues");
  assert.deepEqual(allegerApresLongue(r, o), r, "idempotent");
  const facile = [jourPlan(1, "Endurance"), jourPlan(1, "Renfo", { moment: "soir" }), jourPlan(2, "Sortie longue")];
  assert.deepEqual(allegerApresLongue(facile, o), facile, "sans séance dure le lendemain, le plan est intact");
  const renfo = [jourPlan(1, "VMA"), jourPlan(1, "Renfo", { moment: "soir" })];
  assert.deepEqual(allegerApresLongue(renfo, o)[1], renfo[1], "le renforcement du même jour reste");
});

test("jamais le lendemain d'un jour dur couru (`joursDurs`), au jour choisi, au jour déjà posé ou sur la séance VMA", () => {
  const veille = { joursDurs: new Set([j(0)]) };
  assert.equal(placerTestVma(semaine(), j(1), SANS_COURSE, TEST_VMA_REFAIT).date, j(1), "précondition : la VMA est le jour 1");
  assert.equal(placerTestVma(semaine(), j(1), SANS_COURSE, TEST_VMA_REFAIT, null, veille).date, null, "sur la séance VMA");
  assert.equal(placerTestVma(semaine(), j(1), SANS_COURSE, TEST_VMA_REFAIT, j(1), veille).date, null, "déjà posé");
  const plusTard = [0, 1, 2, 3, 4, 5, 6].map((n) => jourPlan(n, n === 4 ? "VMA" : "Endurance"));
  assert.equal(placerTestVma(plusTard, j(1), SANS_COURSE, TEST_VMA_REFAIT, null, { jourVoulu: j(1) }).date, j(1), "précondition : le jour choisi convient");
  assert.equal(placerTestVma(plusTard, j(1), SANS_COURSE, TEST_VMA_REFAIT, null, { jourVoulu: j(1), ...veille }).date, j(4), "au jour choisi : la VMA suivante");
  assert.equal(placerTestVma(plusTard, j(1), SANS_COURSE, TEST_VMA_REFAIT, null, { jourVoulu: j(2), ...veille }).date, j(2), "le surlendemain reste permis");
});

test("jamais un jour doublé, un jour déjà couru, ni le lendemain d'une course de la semaine", () => {
  assert.equal(placerTestVma(semaine(), j(2), SANS_COURSE, TEST_VMA_REFAIT).date, null, "la VMA est avant `from` (jour déjà couru)");
  const doublee = [...semaine().filter((d) => d.date !== j(1)), jourPlan(1, "VMA", { moment: "matin" }), jourPlan(1, "Endurance", { moment: "soir" })];
  assert.equal(placerTestVma(doublee, j(0), SANS_COURSE, TEST_VMA_REFAIT).date, null);
  const apresCourse = semaine().map((d) => (d.date === j(0) ? jourPlan(0, "Course") : d));
  assert.equal(placerTestVma(apresCourse, j(0), SANS_COURSE, TEST_VMA_REFAIT).date, null, "VMA au lendemain d'une course : pas de test");
  // La course de la semaine, pas encore courue, à J-2 et J-3 de la VMA : le moteur y pose sa VMA (relecture du 20/12/2026).
  const vmaA = (n: number) => [0, 1, 2, 3, 4, 5, 6].map((k) => jourPlan(k, k === 0 ? "Course" : k === n ? "VMA" : "Endurance"));
  assert.equal(placerTestVma(vmaA(2), j(0), SANS_COURSE, TEST_VMA_REFAIT).date, null, "J+2 d'une course de la semaine : pas de test");
  assert.equal(placerTestVma(vmaA(3), j(0), SANS_COURSE, TEST_VMA_REFAIT).date, null, "J+3 d'une course de la semaine : pas de test");
  assert.equal(placerTestVma(vmaA(4), j(0), SANS_COURSE, TEST_VMA_REFAIT).date, j(4), "J+4 : permis");
});

test("pas de test dans les 10 jours avant une course, ni dans les 3 jours après", () => {
  assert.equal(placerTestVma(semaine(), j(0), { ...SANS_COURSE, prochaineCourse: { date: j(12) } }, TEST_VMA_REFAIT).date, j(1), "j1 à 11 jours de la course : permis");
  assert.equal(placerTestVma(semaine(), j(0), { ...SANS_COURSE, prochaineCourse: { date: j(11) } }, TEST_VMA_REFAIT).date, null, "j1 à 10 jours : écarté");
  assert.equal(placerTestVma(semaine(), j(0), { ...SANS_COURSE, derniereCoursePassee: { date: j(-2) } }, TEST_VMA_REFAIT).date, null, "j1 = 3 jours après une course : écarté");
  assert.equal(placerTestVma(semaine(), j(0), { ...SANS_COURSE, derniereCoursePassee: { date: j(-3) } }, TEST_VMA_REFAIT).date, j(1), "4 jours après : permis");
});

test("un test déjà posé garde sa date tant qu'elle porte la séance VMA, sinon il suit la séance VMA", () => {
  const deuxVma = semaine().map((d) => (d.date === j(3) ? jourPlan(3, "VMA") : d));
  assert.equal(placerTestVma(deuxVma, j(0), SANS_COURSE, TEST_VMA_REFAIT, j(3)).date, j(3), "gardé");
  assert.equal(placerTestVma(deuxVma, j(0), SANS_COURSE, TEST_VMA_REFAIT, j(2)).date, j(1), "le jour gardé est un footing : la VMA du mardi");
});

test("le Profil dit les vraies raisons d'attente, et ne promet plus « la séance VMA, le même effort », dans les cinq langues", () => {
  const p = code("src/components/profile/TestVmaALaDemande.tsx"), champ = (c: string) => [...p.matchAll(new RegExp(`\\b${c}: "([^"]+)"`, "g"))].map((m) => m[1]);
  const intro = champ("intro"), attente = champ("enAttente"); assert.equal(intro.length, 5); assert.equal(attente.length, 5);
  for (const x of intro) { assert.match(x, /séance dure|hard sessions|harten Einheit|sesión dura|sessão dura/); assert.doesNotMatch(x, /même effort|same effort|dieselbe Belastung|mismo esfuerzo|mesmo esforço/); }
  for (const x of attente) { assert.match(x, /sortie longue|long run|langen Lauf|tirada larga|treino longo/); assert.match(x, /séance dure|hard session|harten Einheit|sesión dura|sessão dura/); }
});

test("un test ANNONCÉ garde son jour quand le moteur y met maintenant un seuil : il prend sa place, jamais en plus", () => {
  // 28/12/2026 : test annoncé la veille, « Seuil » le matin (36 fois en simulation chez un coureur à 31 km par semaine, VMA 14).
  const S = (o: Record<number, string>) => [0, 1, 2, 3, 4, 5, 6].map((n) => jourPlan(n, o[n] ?? "Endurance"));
  const pose = (s: PlanDay[], le: string | null, ctx: object = {}, o: object = {}, from = j(0)) => placerTestVma(s, from, { ...SANS_COURSE, ...ctx }, TEST_VMA_REFAIT, le, o);
  const types = (r: { semaine: PlanDay[] }) => r.semaine.map((d) => d.type);
  for (const dure of ["Seuil", "Spécifique"]) {
    const r = pose(S({ 1: dure, 5: "Sortie longue" }), j(1));
    assert.equal(r.date, j(1), dure);
    assert.deepEqual(types(r), ["Endurance", "Test", "Endurance", "Endurance", "Endurance", "Sortie longue", "Endurance"], `${dure} : remplacé, rien d'autre ne bouge`);
    // Encore une VMA dans la semaine : le test va sur elle, comme avant, et le seuil ne bouge pas. Un échange posait le seuil complet
    // d'un autre jour à la place de la « VMA (allégée) » d'un matin de fatigue (relecture du 29/12/2026).
    for (const sansEchange of [false, true]) {
      const e = pose(S({ 1: dure, 3: "VMA", 5: "Sortie longue" }), j(1), {}, { sansEchange });
      assert.deepEqual(types(e), ["Endurance", dure, "Endurance", "Test", "Endurance", "Sortie longue", "Endurance"], `${dure}, sansEchange ${sansEchange}`);
    }
    // Matin de fatigue : le coach a raccourci la séance, le test n'y met pas 6 min à fond.
    const fatigue = S({ 1: dure }).map((d) => (d.type === dure ? { ...d, title: `${d.title} (allégée)` } : d));
    const f = pose(fatigue, j(1)); assert.equal(f.date, null, `${dure} allégé`); assert.deepEqual(f.semaine, fatigue);
  }
  assert.equal(pose(S({ 1: "Seuil" }), j(1), {}, { joursBloques: [j(1)] }).date, null, "jour bloqué par le coureur");
  assert.equal(pose(S({ 0: "Seuil" }), j(0)).date, j(0), "le matin même");
  assert.equal(pose(S({ 1: "Seuil" }), j(1), {}, { jourVoulu: j(1) }).date, j(1), "au jour qu'il avait choisi");
  assert.equal(pose(S({ 6: "Seuil" }), j(6)).date, j(6), "le dernier jour affiché");
  // Une VMA d'un jour déjà passé (avant `from`) ne compte plus : elle n'est plus à échanger.
  assert.equal(pose(S({ 0: "VMA", 3: "Seuil" }), j(3), {}, {}, j(1)).date, j(3), "VMA du jour gelé");
  // Jamais annoncé : la demande attend une VMA, comme avant.
  assert.equal(pose(S({ 1: "Seuil" }), null).date, null, "pas encore annoncé");
  assert.equal(pose(S({ 1: "Seuil" }), null, {}, { jourVoulu: j(1) }).date, null, "jour choisi mais jamais annoncé");
  assert.equal(pose(S({ 2: "Seuil" }), j(1)).date, null, "le seuil est un autre jour : pas un jour dur de plus");
  assert.equal(pose(S({ 1: "Seuil", 4: "VMA" }), j(1), {}, { jourVoulu: j(4) }).date, j(4), "il a choisi un autre jour depuis");
  // Les mêmes interdits que partout.
  assert.equal(pose(S({ 1: "Seuil" }), j(1), { prochaineCourse: { date: j(11) } }).date, null, "course à dix jours");
  assert.equal(pose(S({ 1: "Seuil" }), j(1), { recuperation: {} }).date, null, "récupération d'une course");
  assert.equal(pose(S({ 1: "Seuil" }), j(1), {}, { joursDurs: new Set([j(0)]) }).date, null, "lendemain d'un jour dur couru");
  assert.equal(pose(S({ 0: "Sortie longue", 1: "Seuil" }), j(1)).date, null, "lendemain d'une sortie longue prévue");
  assert.equal(pose(S({ 1: "Seuil", 2: "Sortie longue" }), j(1)).date, null, "veille d'une sortie longue");
  assert.equal(pose(S({ 1: "Seuil" }), j(1), {}, { pasAvant: j(3) }).date, null, "consignes du kiné finies depuis peu, ou sortie longue déclarée");
  assert.equal(pose([...S({}).filter((d) => d.date !== j(1)), jourPlan(1, "Seuil", { moment: "matin" }), jourPlan(1, "Seuil", { moment: "soir" })], j(1)).date, null, "double seuil");
  for (const l of ["fr", "en", "de", "es", "pt"] as const) assert.doesNotMatch(TEST_VMA_REFAIT[l].why, /VMA de la semaine|VO2max session|VMA-Einheit|sesión de VMA|sessão de VMA/, `${l} : il peut remplacer un seuil`);
});

test("une course proche ne bloque pas la DEMANDE (seulement le jour du test) ; la santé, si", () => {
  // Cas réel du 21/12/2026 : objectif 5 km le 19/12, le Profil cachait le bouton jusqu'au 23/12 et le coureur
  // voyait un bloc sans bouton. La course n'interdit que le JOUR du test (`placerTestVma`, testé plus haut).
  const ok = { data: null, error: null };
  const etat = (e: Record<string, unknown>) => ({ data: { data: e }, error: null });
  assert.equal(testVmaAEviterDe(ok, etat({ courseProche: true }), ok), true, "le test du départ attend toujours la course");
  assert.equal(testVmaAEviterDe(ok, etat({ courseProche: true }), ok, undefined, undefined, { course: false }), false, "la demande, non");
  for (const e of [{ repriseArret: "2026-12-01" }, { marcheCourse: { etape: 1 } }, { douleurActive: true }])
    assert.equal(testVmaAEviterDe(ok, etat({ ...e, courseProche: true }), ok, undefined, undefined, { course: false }), true, `la santé bloque la demande : ${Object.keys(e)[0]}`);
  assert.equal(testVmaAEviterDe(ok, { data: null, error: { message: "panne" } }, ok, undefined, undefined, { course: false }), true, "panne : bloquée");
  const route = code("src/app/api/vma/programmer/route.ts");
  assert.match(route, /lecturesSante\(admin, user\.id\)\.then\(\(l\) => testVmaAEviterDe\(\.\.\.l, \{ course: false, jour: demandeLe \}\)\)\.catch\(\(\) => true\)/, "la route ne refuse plus une demande pour une course proche");
  assert.match(code("src/app/dashboard/profile/page.tsx"), /const testDemandeExclu = testVmaAEviterDe\(\.\.\.lectSante, \{ course: false, jour \}\);/);
  assert.match(code("src/components/profile/ProfileSettings.tsx"), /<TestVmaALaDemande exclu=\{!!\(\(fitness\?\.testDemandeExclu \?\? fitness\?\.testVmaExclu\) \|\| fitness\?\.douleurActive\)\}/, "le Profil cache le bouton pour une course proche");
});

test("jour choisi : échange avec la séance VMA, charge identique, voisins et course respectés", () => {
  // Plan simple : j1 VMA, j5 Sortie longue, le reste en footing.
  const plan = () => [0, 1, 2, 3, 4, 5, 6].map((n) => jourPlan(n, n === 1 ? "VMA" : n === 5 ? "Sortie longue" : "Endurance"));
  const r = placerTestVma(plan(), j(0), SANS_COURSE, TEST_VMA_REFAIT, null, { jourVoulu: j(3) });
  assert.equal(r.date, j(3), "le jour choisi");
  assert.equal(r.semaine.find((d) => d.date === j(3))!.type, "Test");
  assert.equal(r.semaine.find((d) => d.date === j(1))!.type, "Endurance", "la séance VMA devient le footing du jour choisi");
  assert.equal(r.semaine.filter((d) => d.type === "VMA").length, 0, "pas de VMA en plus du test");
  assert.equal(r.semaine.filter((d) => d.type === "Endurance").length, 5, "autant de footings qu'avant (5)");
  assert.equal(r.semaine.length, 7);
  // La veille de la sortie longue (j4) : refusé, le test suit la séance VMA… mais jamais avant le jour choisi.
  assert.equal(placerTestVma(plan(), j(0), SANS_COURSE, TEST_VMA_REFAIT, null, { jourVoulu: j(4) }).date, null, "j4 veille de sortie longue, et aucune VMA après : pas de test");
  const deuxVma = plan().map((d) => (d.date === j(6) ? jourPlan(6, "VMA") : d));
  assert.equal(placerTestVma(deuxVma, j(0), SANS_COURSE, TEST_VMA_REFAIT, null, { jourVoulu: j(4) }).date, j(6), "jour refusé : la séance VMA suivante, pas celle d'avant");
  // Un jour sans séance VMA dans la semaine : pas d'échange possible.
  const sansVma = plan().map((d) => (d.type === "VMA" ? jourPlan(1, "Endurance") : d));
  assert.equal(placerTestVma(sansVma, j(0), SANS_COURSE, TEST_VMA_REFAIT, null, { jourVoulu: j(3) }).date, null);
  // La course : 3 jours après une course de la semaine, ou à 10 jours d'une course à venir.
  const avecCourse = plan().map((d) => (d.date === j(0) ? jourPlan(0, "Course") : d));
  assert.equal(placerTestVma(avecCourse, j(0), SANS_COURSE, TEST_VMA_REFAIT, null, { jourVoulu: j(3) }).date, null, "J+3 d'une course");
  assert.equal(placerTestVma(plan(), j(0), { ...SANS_COURSE, prochaineCourse: { date: j(12) } }, TEST_VMA_REFAIT, null, { jourVoulu: j(3) }).date, null, "à 9 jours d'une course");
  // Un jour doublé, ou une séance dure : pas d'échange.
  const seuil = plan().map((d) => (d.date === j(3) ? jourPlan(3, "Seuil") : d));
  assert.equal(placerTestVma(seuil, j(0), SANS_COURSE, TEST_VMA_REFAIT, null, { jourVoulu: j(3) }).date, null, "jamais à la place d'un seuil");
  // Jour choisi au-delà de la semaine : rien cette semaine, même s'il y a une séance VMA.
  assert.equal(placerTestVma(plan(), j(0), SANS_COURSE, TEST_VMA_REFAIT, null, { jourVoulu: j(9) }).date, null, "jour choisi plus tard : on attend");
  // Le jour choisi passe avant le jour déjà posé (le coureur a changé d'avis).
  assert.equal(placerTestVma(deuxVma, j(0), SANS_COURSE, TEST_VMA_REFAIT, j(6), { jourVoulu: j(3) }).date, j(3), "posé hier au j6, choisi maintenant au j3 : j3");
  // Jour choisi passé (déjà couru) : le placement ordinaire reprend, sur la séance VMA suivante.
  const vmaPlusTard = plan().map((d) => (d.date === j(6) ? jourPlan(6, "VMA") : d));
  assert.equal(placerTestVma(vmaPlusTard, j(2), SANS_COURSE, TEST_VMA_REFAIT, null, { jourVoulu: j(1) }).date, j(6), "jour choisi passé : la VMA suivante");
});

test("jour choisi au premier jour de la semaine : la veille se lit dans l'historique ; jamais sans VMA cédée ; dernier jour exclu", () => {
  // Relectures du 21/12/2026 : choisi lundi, sortie longue dimanche. Le lundi, dimanche est passé et sort de la semaine.
  const plan = () => [0, 1, 2, 3, 4, 5, 6].map((n) => jourPlan(n, n === 2 ? "VMA" : "Endurance"));
  assert.equal(placerTestVma(plan(), j(0), SANS_COURSE, TEST_VMA_REFAIT, null, { jourVoulu: j(0) }).date, j(0), "veille calme : le jour choisi");
  assert.equal(placerTestVma(plan(), j(0), { ...SANS_COURSE, qualiteRecente: { jours: [j(-1)] } }, TEST_VMA_REFAIT, null, { jourVoulu: j(0) }).date, j(2), "qualité prévue hier : la séance VMA suivante");
  assert.equal(placerTestVma(plan(), j(0), { ...SANS_COURSE, lastHardDaysAgo: 1 }, TEST_VMA_REFAIT, null, { jourVoulu: j(0) }).date, j(2), "séance dure courue hier");
  assert.equal(placerTestVma(plan(), j(0), { ...SANS_COURSE, lastHardDaysAgo: 0 }, TEST_VMA_REFAIT, null, { jourVoulu: j(0) }).date, j(2), "séance dure courue aujourd'hui");
  assert.equal(placerTestVma(plan(), j(0), { ...SANS_COURSE, lastHardDaysAgo: 2 }, TEST_VMA_REFAIT, null, { jourVoulu: j(0) }).date, j(0), "avant-hier : permis");
  // Semaine rebâtie sans séance VMA (allégée, seuil à la place…) : pas de test, même déjà posé, avec ou sans jour
  // choisi (avis @HeadCoach, 21/12/2026 : gardé « sur place », il s'ajoutait à la qualité du moteur).
  const sansVma = [0, 1, 2, 3, 4, 5, 6].map((n) => jourPlan(n, n === 5 ? "Seuil" : "Endurance"));
  assert.equal(placerTestVma(sansVma, j(0), SANS_COURSE, TEST_VMA_REFAIT, j(3), { jourVoulu: j(3) }).date, null, "déjà posé, aucune VMA à céder : retiré");
  assert.equal(placerTestVma(sansVma, j(0), SANS_COURSE, TEST_VMA_REFAIT, j(3)).date, null, "sans jour choisi non plus");
  assert.equal(placerTestVma(sansVma, j(0), SANS_COURSE, TEST_VMA_REFAIT, null, { jourVoulu: j(3) }).date, null, "jamais posé : il faut une séance VMA à échanger");
  // Le dernier jour de la semaine : son lendemain n'est pas bâti.
  const vmaTot = [0, 1, 2, 3, 4, 5, 6].map((n) => jourPlan(n, n === 1 ? "VMA" : "Endurance"));
  assert.equal(placerTestVma(vmaTot, j(0), SANS_COURSE, TEST_VMA_REFAIT, null, { jourVoulu: j(6) }).date, null, "dernier jour : on attend");
  assert.equal(placerTestVma(vmaTot, j(0), SANS_COURSE, TEST_VMA_REFAIT, null, { jourVoulu: j(5) }).date, j(5), "l'avant-dernier : permis");
});

test("jour choisi : séance dure la veille dans la semaine, jour 0 gelé après une séance dure, VMA du bloc suivant", () => {
  const plan = () => [0, 1, 2, 3, 4, 5, 6].map((n) => jourPlan(n, n === 4 ? "VMA" : "Endurance"));
  // Un seuil la veille du jour choisi, dans la semaine : refusé, le test va sur la séance VMA.
  const seuilVeille = plan().map((d) => (d.date === j(1) ? jourPlan(1, "Seuil") : d));
  assert.equal(placerTestVma(seuilVeille, j(0), SANS_COURSE, TEST_VMA_REFAIT, null, { jourVoulu: j(2) }).date, j(4), "seuil la veille");
  assert.equal(placerTestVma(plan(), j(0), SANS_COURSE, TEST_VMA_REFAIT, null, { jourVoulu: j(2) }).date, j(2), "veille calme");
  // Jour 0 gelé (from = demain) : aujourd'hui figure en « Récup » alors qu'une séance dure vient d'être courue.
  const gele = plan().map((d) => (d.date === j(0) ? jourPlan(0, "Récup") : d));
  assert.equal(placerTestVma(gele, j(1), { ...SANS_COURSE, lastHardDaysAgo: 0 }, TEST_VMA_REFAIT, null, { jourVoulu: j(1) }).date, j(4), "séance dure courue aujourd'hui : pas de test demain");
  assert.equal(placerTestVma(gele, j(1), { ...SANS_COURSE, qualiteRecente: { jours: [j(0)] } }, TEST_VMA_REFAIT, null, { jourVoulu: j(1) }).date, j(4), "qualité due aujourd'hui");
  assert.equal(placerTestVma(gele, j(1), { ...SANS_COURSE, lastHardDaysAgo: 2 }, TEST_VMA_REFAIT, null, { jourVoulu: j(1) }).date, j(1), "rien de dur aujourd'hui : demain");
  // Test déjà posé au j1 ; le moteur a rebâti la VMA au j5 : elle est cédée (jamais de VMA en plus du test).
  const bloc = [0, 1, 2, 3, 4, 5, 6].map((n) => jourPlan(n, n === 5 ? "VMA" : "Endurance"));
  const r = placerTestVma(bloc, j(0), SANS_COURSE, TEST_VMA_REFAIT, j(1), { jourVoulu: j(1) });
  assert.equal(r.date, j(1));
  assert.equal(r.semaine.filter((d) => d.type === "VMA").length, 0, "la VMA est cédée au test, pas ajoutée");
  // Le moteur a rebâti la VMA juste à côté (j3, même bloc) : échangée, pas de VMA en plus du test.
  const memeBloc = [0, 1, 2, 3, 4, 5, 6].map((n) => jourPlan(n, n === 3 ? "VMA" : "Endurance"));
  assert.equal(placerTestVma(memeBloc, j(0), SANS_COURSE, TEST_VMA_REFAIT, j(1), { jourVoulu: j(1) }).semaine.filter((d) => d.type === "VMA").length, 0);
  // La plus proche est échangée (pas la première de la semaine).
  const deux = [0, 1, 2, 3, 4, 5, 6].map((n) => jourPlan(n, n === 1 || n === 5 ? "VMA" : "Endurance"));
  const p = placerTestVma(deux, j(0), SANS_COURSE, TEST_VMA_REFAIT, null, { jourVoulu: j(4) });
  assert.equal(p.date, j(4));
  assert.equal(p.semaine.find((d) => d.date === j(5))!.type, "Endurance", "la VMA la plus proche (j5) est échangée");
  assert.equal(p.semaine.find((d) => d.date === j(1))!.type, "VMA", "pas la première de la semaine");
  // À égale distance (j1 et j5 autour de j3) : la plus tôt.
  const egal = placerTestVma(deux, j(0), SANS_COURSE, TEST_VMA_REFAIT, null, { jourVoulu: j(3) });
  assert.equal(egal.date, j(3));
  assert.equal(egal.semaine.find((d) => d.date === j(1))!.type, "Endurance", "à égalité, la plus tôt est cédée");
  assert.equal(egal.semaine.find((d) => d.date === j(5))!.type, "VMA");
});

test("jour choisi : la route le valide (3 semaines), l'écrit, et le Profil l'affiche", () => {
  assert.equal(jourVouluValide("2026-12-21", "2026-12-21"), "2026-12-21");
  assert.equal(jourVouluValide("2027-01-10", "2026-12-21"), "2027-01-10", "20 jours");
  assert.equal(jourVouluValide("2027-01-11", "2026-12-21"), null, "21 jours : au-delà de la demande");
  assert.equal(jourVouluValide("2026-12-20", "2026-12-21"), null, "hier");
  assert.equal(jourVouluValide("n'importe quoi", "2026-12-21"), null);
  assert.equal(jourVouluValide("2026-12-32", "2026-12-21"), null, "jour inexistant");
  assert.equal(jourVouluValide("2026-02-31", "2026-02-20"), null, "31 février : se lirait le 3 mars");
  assert.equal(jourVouluDe({ data: { demandeLe: "2026-12-21", jourVoulu: "2026-12-24" } }), "2026-12-24");
  assert.equal(jourVouluDe({ data: { demandeLe: "2026-12-21" } }), null);
  const route = code("src/app/api/vma/programmer/route.ts");
  assert.match(route, /if \(corps\?\.jour != null && corps\.jour !== "" && !jourDemande\) return NextResponse\.json\(\{ error: "jour_invalide" \}, \{ status: 400 \}\);/, "un jour invalide doit être refusé");
  assert.match(route, /data: jourDemande \? \{ demandeLe, jourVoulu: jourDemande \} : \{ demandeLe \}/);
  assert.match(route, /: jourVouluValide\(corps\.jour, demandeLe\);/, "la route doit valider le jour contre la date de la demande");
  const comp = code("src/components/profile/TestVmaALaDemande.tsx");
  assert.match(comp, /<input type="date" value=\{jour\} min=\{borne\(0\)\} max=\{borne\(20\)\}/, "le sélecteur borné à la durée d'une demande");
  assert.match(comp, /className="[^"]*text-base[^"]*"/, "16 px sur téléphone : sinon iOS zoome");
  assert.match(comp, /\{jour && \(\s*<button type="button" onClick=\{\(\) => setJour\(""\)\}/, "le jour choisi doit pouvoir s'effacer");
  assert.match(comp, /<p className="[^"]*">\{t\.aide\}<\/p>/, "l'écran prévient avant le choix que le jour peut être refusé");
  assert.match(comp, /jourVoulu && !prevuLe && !passeLe && aujourdhui && jourVoulu < aujourdhui \? ` \$\{t\.voulupasse\}` : ""/, "jour choisi passé sans test : l'écran le dit");
  assert.match(comp, /body: JSON\.stringify\(\{ jour: jour \|\| null \}\)/);
  assert.match(comp, /jourVoulu && prevuLe && prevuLe !== jourVoulu \? ` \$\{t\.nonRetenu\}` : ""/, "posé ailleurs : l'écran dit pourquoi");
  assert.match(code("src/app/dashboard/profile/page.tsx"), /jourVoulu: jourVouluDe\(demandeRes\.data as/);
  assert.match(code("src/app/dashboard/profile/page.tsx"), /aujourdhui: jour,/, "sans le jour du coureur, le sélecteur perd ses bornes");
  assert.match(code("src/components/profile/ProfileSettings.tsx"), /aujourdhui=\{fitness\?\.testDemande\?\.aujourdhui \?\? null\}/);
  assert.match(comp, /r\.status === 400 \? t\.jourInvalide/, "un 400 doit dire pourquoi");
});

test("la demande s'éteint quand un test est enregistré depuis, ou après 21 jours", () => {
  assert.equal(DUREE_DEMANDE_JOURS, 21);
  assert.equal(jourDeLaDemande({ data: { demandeLe: "2026-12-20" } }), "2026-12-20");
  assert.equal(jourDeLaDemande({ data: { demandeLe: "n'importe quoi" } }), null);
  assert.equal(jourDeLaDemande(null), null);
  assert.equal(demandeEnCours("2026-12-20", "2025-12-01", "2026-12-21"), true, "ancien test : la demande court");
  assert.equal(demandeEnCours("2026-12-20", null, "2026-12-21"), true, "aucun test : la demande court");
  assert.equal(demandeEnCours("2026-12-20", "2026-12-20", "2026-12-21"), false, "test du jour de la demande : servie");
  assert.equal(demandeEnCours("2026-12-20", "2026-12-24", "2026-12-25"), false, "test après la demande : servie");
  assert.equal(demandeEnCours("2026-12-20", null, "2027-01-10"), true, "21 jours : encore");
  assert.equal(demandeEnCours("2026-12-21", null, "2026-12-20"), true, "demande datée au fuseau du coureur, un jour d'avance sur le coach : gardée");
  assert.equal(demandeEnCours("2026-12-22", null, "2026-12-20"), false, "deux jours d'avance : illisible");
  assert.equal(demandeEnCours("2026-12-20", null, "2027-01-11"), false, "22 jours : éteinte");
  assert.equal(demandeEnCours(null, null, "2026-12-21"), false);
});

test("le coach relit chaque interdit du test du départ avant de poser le test demandé", () => {
  const c = code("src/lib/ai/autoCoach.ts");
  const bloc = c.slice(c.indexOf("TYPE_TEST_VMA_DEMANDE).order"), c.indexOf("const week = semaineAvecTest"));
  assert.ok(bloc.length > 100, "bloc du test demandé introuvable");
  for (const garde of ["!testVmaAttendLeKine(ctx)", "(ctx.weekPlan.qBudget ?? 0) > 0", "!ctx.cycle.taper", "!avisMedicalAttendu", "!effortMaxInterdit", "!ctx.pilotageSensation", "!ctx.marcheCourse", "!testVmaAttendLaReprise(ctx.weekPlan)", "!testVmaAttendLaDouleur(ctx)", "!ctx.testVmaApresPremieresSeances"]) {
    assert.ok(bloc.includes(garde), `interdit oublié : ${garde}`);
  }
  assert.match(bloc, /if \(eDemande\) \{\s*await journaliserEchecUneFois/, "une demande illisible doit se journaliser, sans test");
  assert.match(bloc, /if \(!demandeEnCours\(demandeLe, dernierTestLe, today\)\) \{\s*const \{ error: eRetrait \}/, "une demande servie ou trop ancienne doit être retirée");
  assert.match(bloc, /placerTestVma\(semaineBatie, from, ctx, TEST_VMA_REFAIT, jours\.find\(\(d\) => d >= from\) \?\? null, \{ jourVoulu: jourVouluDe\(ligneDemande\), joursBloques: ctx\.joursBloques, pasAvant: testVmaPasAvant\(ctx\.testVmaDesLe, ctx\.weekPlan\.longueAvancee, today\), sansEchange: ctx\.consignes\?\.seancesMaxSemaine != null, joursDurs: await joursDurs\(admin, userId, today, ctx\) \}\)/, "le jour déjà posé et le jour choisi doivent être transmis");
  // Un jour de test déjà PASSÉ depuis la demande (couru sans saisie, ou sauté) : aucun second test, ni le
  // lendemain ni la semaine suivante (relecture du 20/12/2026).
  assert.match(bloc, /\.gte\("data->>date", demandeLe!\)/, "les tests posés se relisent depuis la demande, passés compris");
  assert.match(bloc, /if \(!jours\.some\(\(d\) => d < from\)\) \{\s*const place = placerTestVma/, "un jour de test passé doit bloquer tout nouveau test");
  assert.match(bloc, /if \(eDejaPose\) \{\s*await journaliserEchecUneFois\([^\n]*\n\s*\} else \{/, "lecture en panne : pas de test");
  assert.match(c, /\.select\("vma_kmh, tested_at"\)/, "la date du dernier test sert à éteindre la demande");
  // Montre : séance libre, sans allure cible.
  assert.match(c, /const built = ctx\.pilotageSensation \? null : d\.type === "Test" \? \{ name: d\.title, description: TEST_VMA_MONTRE, sport: "Run" as const \}/);
  // Aucun conseil rédigé sur le jour du test.
  assert.match(c, /\.map\(\(d\) => \(testPose && d\.date === testPose \? week\.find\(\(w\) => w\.date === testPose\) \?\? d : d\)\)/);
});

test("la route de demande refuse un test à éviter (409), lit chaque erreur, et la saisie retire la demande", () => {
  const r = code("src/app/api/vma/programmer/route.ts");
  assert.match(r, /const aEviter = await lecturesSante\(admin, user\.id\)\.then\(\(l\) => testVmaAEviterDe\(\.\.\.l, \{ course: false, jour: demandeLe \}\)\)\.catch\(\(\) => true\);\s*if \(aEviter\) return NextResponse\.json\(\{ error: "test_a_eviter" \}, \{ status: 409 \}\);/);
  assert.equal((r.match(/if \((eRetrait|error)\) \{\s*await journaliserEchec/g) ?? []).length, 3, "chaque écriture lit son erreur");
  assert.match(r, /const user = await utilisateur\(\);\s*if \(!user\) return NextResponse\.json\(\{ error: "Non authentifié" \}, \{ status: 401 \}\);/);
  const v = code("src/app/api/vma/route.ts");
  assert.match(v, /delete\(\)\.eq\("user_id", user\.id\)\.eq\("type", TYPE_TEST_VMA_DEMANDE\);\s*if \(eDemande\) await journaliserEchec/);
});

test("la demande n'apparaît pas dans la cloche", () => {
  assert.equal(TYPE_TEST_VMA_DEMANDE, "test_vma_demande");
  assert.ok(![...(TYPES_NOTIFIES as Iterable<string>)].includes(TYPE_TEST_VMA_DEMANDE));
});

test("le Profil montre le bloc à toutes les offres, sans bouton quand le test est à éviter", () => {
  const p = code("src/components/profile/ProfileSettings.tsx");
  assert.match(p, /<TestVmaALaDemande exclu=\{!!\(\(fitness\?\.testDemandeExclu \?\? fitness\?\.testVmaExclu\) \|\| fitness\?\.douleurActive\)\}/);
  const page = code("src/app/dashboard/profile/page.tsx");
  assert.match(page, /fitness=\{\{ estimatedVma, vmaSource, testVmaExclu, testDemandeExclu, testDemande,/);
  assert.match(page, /if \(demandeRes\.error \|\| testsRes\.error\) await signalerLectures/, "une lecture en panne se signale");
  const comp = code("src/components/profile/TestVmaALaDemande.tsx");
  assert.match(comp, /\{exclu \? \(/, "test à éviter : la phrase, pas le bouton");
  assert.match(comp, /\{t\.exclu\}<\/p>[\s\S]{0,120}?\{demandeLe && \(\s*<button type="button" onClick=\{\(\) => demander\("DELETE"\)\}/, "une demande devenue à éviter reste annulable");
  assert.match(code("src/lib/ai/relectureSemaine.ts"), /const SANS_CONSEIL = \/\^\(repos\|renfo\|vélo\|velo\|test\)\$\/i;/, "la relecture Premium ne doit pas dépenser un appel sur le jour du test");
  assert.match(comp, /\{!exclu && saisie && <div className="mt-4"><TestVmaBanner measured=\{false\} refaire \/><\/div>\}/);
  assert.match(comp, /router\.refresh\(\);/, "après la demande, la page se relit");
  assert.match(comp, /useState\(!!passeLe\)/, "jour du test passé : la saisie s'ouvre d'emblée");
  assert.match(page, /passeLe: joursTest\.filter\(\(d\) => d < jour\)\.pop\(\) \?\? null/);
  assert.match(code("src/app/api/vma/programmer/route.ts"), /const demandeLe = aujourdhui\(fuseauOuDefaut\(decodeURIComponent\(\(await cookies\(\)\)\.get\("pacevo_tz"\)/, "la demande se date au jour du coureur");
  for (const l of ["fr", "en", "de", "es", "pt"]) assert.match(comp, new RegExp(`\\n  ${l}: \\{\\n    aide: "[^"]+", effacer: "[^"]+", voulupasse: "[^"]+",\\n    jourLabel: "[^"]+", voulu: "[^"]+\\{d\\}[^"]*", nonRetenu: "[^"]+", jourInvalide: "[^"]+",\\n    passe: "[^"]+", titre: "`), `langue absente : ${l}`);
  const banniere = code("src/components/dashboard/TestVmaBanner.tsx");
  for (const l of ["fr", "en", "de", "es", "pt"]) assert.match(banniere, new RegExp(`\\n  ${l}: \\{ eyebrow: "`), `texte « refaire » absent : ${l}`);
});

console.log(`\n${passed} test(s) passé(s), ${fails.length} échec(s)`);
if (fails.length) { for (const f of fails) console.log("  ✗ " + f); process.exit(1); }
