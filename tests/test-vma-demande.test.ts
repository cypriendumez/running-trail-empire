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
import {
  placerTestVma, demandeEnCours, jourDeLaDemande, TEST_VMA_REFAIT, DUREE_DEMANDE_JOURS, TYPE_TEST_VMA_DEMANDE,
} from "../src/lib/coach/testVmaDemande";
import { TYPES_NOTIFIES } from "../src/lib/notifications/panneau";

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

test("le test se pose sur le premier jour calme : un footing, sans séance dure la veille ni le lendemain", () => {
  const r = placerTestVma(semaine(), j(0), SANS_COURSE, TEST_VMA_REFAIT);
  // j1 VMA → j0 et j2 exclus ; j3 : veille j2 footing, lendemain j4 repos → retenu.
  assert.equal(r.date, j(3));
  const test = r.semaine.find((d) => d.date === j(3))!;
  assert.equal(test.type, "Test");
  assert.match(test.detail, /6 min À FOND/);
  assert.match(test.detail, /Profil/, "la séance dit où saisir le résultat");
  assert.equal(test.i18n?.en?.title, TEST_VMA_REFAIT.en.title, "les autres langues suivent");
  assert.equal(r.semaine.length, 7, "une séance remplacée, aucune ajoutée ni retirée");
  assert.deepEqual(r.semaine.filter((d) => d.date !== j(3)), semaine().filter((d) => d.date !== j(3)), "le reste du plan est intact");
});

test("jamais un repos, une séance dure, un jour doublé, le premier ni le dernier jour, ni un jour déjà couru", () => {
  // Que des footings : j0 (veille inconnue) et j6 (lendemain inconnu) exclus → j1.
  const plats = [0, 1, 2, 3, 4, 5, 6].map((n) => jourPlan(n, "Endurance"));
  assert.equal(placerTestVma(plats, j(0), SANS_COURSE, TEST_VMA_REFAIT).date, j(1));
  // Jour déjà couru (from = j2) : rien avant j2.
  assert.equal(placerTestVma(plats, j(2), SANS_COURSE, TEST_VMA_REFAIT).date, j(2));
  // Jour doublé (matin + soir) : écarté.
  const doublee = [...plats.filter((d) => d.date !== j(1)), jourPlan(1, "Endurance", { moment: "matin" }), jourPlan(1, "Endurance", { moment: "soir" })];
  assert.equal(placerTestVma(doublee, j(0), SANS_COURSE, TEST_VMA_REFAIT).date, j(2));
  // Seul le dernier jour serait calme : son lendemain est inconnu, pas de test.
  const finDeSemaine = [0, 1, 2, 3, 4, 5].map((n) => jourPlan(n, "Repos")).concat(jourPlan(6, "Endurance"));
  assert.equal(placerTestVma(finDeSemaine, j(0), SANS_COURSE, TEST_VMA_REFAIT).date, null, "le dernier jour n'est jamais choisi");
  // Que des repos et des séances dures : aucun jour, la semaine est rendue telle quelle.
  const dure = [0, 1, 2, 3, 4, 5, 6].map((n) => jourPlan(n, n % 2 ? "Seuil" : "Repos"));
  const r = placerTestVma(dure, j(0), SANS_COURSE, TEST_VMA_REFAIT);
  assert.equal(r.date, null);
  assert.deepEqual(r.semaine, dure);
});

test("pas de test dans les 10 jours avant une course, ni dans les 3 jours après", () => {
  const plats = [0, 1, 2, 3, 4, 5, 6].map((n) => jourPlan(n, "Endurance"));
  assert.equal(placerTestVma(plats, j(0), { ...SANS_COURSE, prochaineCourse: { date: j(14) } }, TEST_VMA_REFAIT).date, j(1), "course à 13 jours de j1 : permis");
  assert.equal(placerTestVma(plats, j(0), { ...SANS_COURSE, prochaineCourse: { date: j(12) } }, TEST_VMA_REFAIT).date, j(1), "j1 à 11 jours de la course : permis");
  assert.equal(placerTestVma(plats, j(0), { ...SANS_COURSE, prochaineCourse: { date: j(11) } }, TEST_VMA_REFAIT).date, null, "j1 à 10 jours : écarté, comme toute la semaine");
  assert.equal(placerTestVma(plats, j(0), { ...SANS_COURSE, prochaineCourse: { date: j(8) } }, TEST_VMA_REFAIT).date, null, "course dans la semaine : aucun test");
  assert.equal(placerTestVma(plats, j(0), { ...SANS_COURSE, derniereCoursePassee: { date: j(-1) } }, TEST_VMA_REFAIT).date, j(3), "lendemain de course : 3 jours écartés");
});

test("un test déjà posé garde sa date, le jour même compris : il ne recule plus d'un jour à chaque passage", () => {
  const plats = [0, 1, 2, 3, 4, 5, 6].map((n) => jourPlan(n, "Endurance"));
  // Posé hier pour aujourd'hui : le plan d'aujourd'hui part de j0, qui n'est jamais choisi sans cette garde.
  assert.equal(placerTestVma(plats, j(0), SANS_COURSE, TEST_VMA_REFAIT, j(0)).date, j(0));
  assert.equal(placerTestVma(plats, j(0), SANS_COURSE, TEST_VMA_REFAIT, j(4)).date, j(4));
  // Le jour gardé ne convient plus (le moteur y a mis une séance dure le lendemain) : on cherche ailleurs.
  const durLendemain = plats.map((d) => (d.date === j(5) ? jourPlan(5, "Seuil") : d));
  assert.equal(placerTestVma(durLendemain, j(0), SANS_COURSE, TEST_VMA_REFAIT, j(4)).date, j(1));
  // Déjà couru aujourd'hui (from = j1) : le test d'aujourd'hui n'est plus gardé.
  assert.equal(placerTestVma(plats, j(1), SANS_COURSE, TEST_VMA_REFAIT, j(0)).date, j(1));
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
  assert.equal(demandeEnCours("2026-12-20", null, "2027-01-11"), false, "22 jours : éteinte");
  assert.equal(demandeEnCours(null, null, "2026-12-21"), false);
});

test("le coach relit chaque interdit du test du départ avant de poser le test demandé", () => {
  const c = code("src/lib/ai/autoCoach.ts");
  const bloc = c.slice(c.indexOf("TYPE_TEST_VMA_DEMANDE).order"), c.indexOf("const week = semaineAvecTest"));
  assert.ok(bloc.length > 100, "bloc du test demandé introuvable");
  for (const garde of ["!avisMedicalAttendu", "!effortMaxInterdit", "!ctx.pilotageSensation", "!ctx.marcheCourse", "!testVmaAttendLaReprise(ctx.weekPlan)", "!testVmaAttendLaDouleur(ctx)"]) {
    assert.ok(bloc.includes(garde), `interdit oublié : ${garde}`);
  }
  assert.match(bloc, /if \(eDemande\) \{\s*await journaliserEchecUneFois/, "une demande illisible doit se journaliser, sans test");
  assert.match(bloc, /if \(!demandeEnCours\(demandeLe, dernierTestLe, today\)\) \{\s*const \{ error: eRetrait \}/, "une demande servie ou trop ancienne doit être retirée");
  assert.match(bloc, /placerTestVma\(semaineBatie, from, ctx, TEST_VMA_REFAIT, dejaPoseLe\)/, "le jour déjà posé doit être transmis");
  assert.match(c, /\.select\("vma_kmh, tested_at"\)/, "la date du dernier test sert à éteindre la demande");
  // Montre : séance libre, sans allure cible.
  assert.match(c, /const built = d\.type === "Test" \? \{ name: d\.title, description: TEST_VMA_MONTRE, sport: "Run" as const \}/);
  // Aucun conseil rédigé sur le jour du test.
  assert.match(c, /\.map\(\(d\) => \(testPose && d\.date === testPose \? week\.find\(\(w\) => w\.date === testPose\) \?\? d : d\)\)/);
});

test("la route de demande refuse un test à éviter (409), lit chaque erreur, et la saisie retire la demande", () => {
  const r = code("src/app/api/vma/programmer/route.ts");
  assert.match(r, /const aEviter = await testVmaAEviter\(admin, user\.id\)\.catch\(\(\) => true\);\s*if \(aEviter\) return NextResponse\.json\(\{ error: "test_a_eviter" \}, \{ status: 409 \}\);/);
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
  assert.match(p, /<TestVmaALaDemande exclu=\{!!\(fitness\?\.testVmaExclu \|\| fitness\?\.douleurActive\)\}/);
  const page = code("src/app/dashboard/profile/page.tsx");
  assert.match(page, /fitness=\{\{ estimatedVma, vmaSource, testVmaExclu, testDemande,/);
  assert.match(page, /if \(demandeRes\.error \|\| testPrevuRes\.error\) await signalerLectures/, "une lecture en panne se signale");
  const comp = code("src/components/profile/TestVmaALaDemande.tsx");
  assert.match(comp, /\{exclu \? \(/, "test à éviter : la phrase, pas le bouton");
  assert.match(comp, /\{!exclu && saisie && <div className="mt-4"><TestVmaBanner measured=\{false\} refaire \/><\/div>\}/);
  assert.match(comp, /router\.refresh\(\);/, "après la demande, la page se relit");
  for (const l of ["fr", "en", "de", "es", "pt"]) assert.match(comp, new RegExp(`\\n  ${l}: \\{\\n    titre: "`), `langue absente : ${l}`);
  const banniere = code("src/components/dashboard/TestVmaBanner.tsx");
  for (const l of ["fr", "en", "de", "es", "pt"]) assert.match(banniere, new RegExp(`\\n  ${l}: \\{ eyebrow: "`), `texte « refaire » absent : ${l}`);
});

console.log(`\n${passed} test(s) passé(s), ${fails.length} échec(s)`);
if (fails.length) { for (const f of fails) console.log("  ✗ " + f); process.exit(1); }
