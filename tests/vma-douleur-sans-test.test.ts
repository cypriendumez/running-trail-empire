/**
 * PAS DE TEST VMA À FOND PENDANT UNE DOULEUR ACTIVE — le COMPORTEMENT (relecture du 16/12/2026, 3e passe).
 *
 * La règle se pose une fois : dans la règle commune des écrans (`testVmaAEviterDe`, avec la lecture
 * `lireDouleurActive`, mêmes règles que le coach) et dans le verrou du coach qui prescrit le test
 * (`testVmaAttendLaDouleur`). Ici, on les fait TOURNER sur un faux client en mémoire, sans base.
 *
 * Jour figé (16/12/2026), passé aux fonctions fenêtrées ; le contexte du coach est bâti à cette date.
 *
 *   npx tsx tests/vma-douleur-sans-test.test.ts
 */
process.env.TZ = "UTC";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { lireDouleurActive } from "../src/lib/health/douleurActive";
import { testVmaAEviter, testVmaAEviterDe, testVmaAttendLaDouleur, modeRemesureDe } from "../src/lib/health/testVmaAEviter";
import { modeRemesure, REMESURE_T, type ModeRemesure } from "../src/lib/coach/remesureVma";
import { motifVma, testVmaPermis } from "../src/lib/coach/vmaMotif";
import { buildSessionCatalog } from "../src/data/workoutLibrary";
import { buildAthleteContext } from "../src/lib/ai/coachContext";
import { avecAvisMedecin } from "./fixtures/avisMedecin";

let passed = 0; const fails: string[] = [];
async function test(nom: string, fn: () => Promise<void> | void) {
  try { await fn(); passed++; console.log("  ✓ " + nom); }
  catch (e) { fails.push(`${nom} — ${(e as Error).message}`); console.log("  ✗ " + nom + "\n      " + (e as Error).message); }
}
const code = (f: string) => readFileSync(f, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");

type Ligne = Record<string, unknown>;
/** Faux client en lecture seule ; `panneType` : les lectures de `notifications` de ce type rendent `{ error }`. */
function fauxClient(tables: Record<string, Ligne[]>, panneType?: string) {
  tables = avecAvisMedecin(tables); // cardiaque, hypertension : après l'avis du médecin (tests/fixtures/avisMedecin)
  const requete = (toutes: Ligne[]) => {
    let lignes = [...toutes]; let tri: [string, boolean] | null = null; let lim: number | null = null; let enPanne = false;
    const q: Record<string, unknown> = {};
    const cmp = (op: (a: string, b: string) => boolean) => (c: string, v: unknown) => {
      lignes = lignes.filter((l) => !(c in l) || (l[c] != null && op(String(l[c]), String(v)))); return q;
    };
    for (const m of ["select", "not", "ilike", "or", "neq", "is"]) q[m] = () => q;
    for (const m of ["insert", "update", "upsert", "delete", "rpc"]) q[m] = () => { throw new Error(`écriture interdite : ${m}`); };
    q.eq = (c: string, v: unknown) => { if (c === "type" && v === panneType) enPanne = true; lignes = lignes.filter((l) => !(c in l) || l[c] === v); return q; };
    q.gte = cmp((a, b) => a >= b); q.lte = cmp((a, b) => a <= b); q.gt = cmp((a, b) => a > b); q.lt = cmp((a, b) => a < b);
    q.in = (c: string, vs: unknown[]) => { lignes = lignes.filter((l) => !(c in l) || vs.includes(l[c])); return q; };
    q.order = (c: string, o?: { ascending?: boolean }) => { tri = [c, o?.ascending !== false]; return q; };
    q.limit = (n: number) => { lim = n; return q; };
    const fin = () => {
      let r = lignes;
      if (tri) { const [c, asc] = tri; r = [...r].sort((a, b) => (String(a[c] ?? "") < String(b[c] ?? "") ? -1 : String(a[c] ?? "") > String(b[c] ?? "") ? 1 : 0) * (asc ? 1 : -1)); }
      return lim != null ? r.slice(0, lim) : r;
    };
    const panne = { data: null, error: { code: "XX000", message: "panne simulée" } };
    q.single = () => { if (enPanne) return Promise.resolve(panne); const r = fin(); return Promise.resolve({ data: r[0] ?? null, error: r[0] ? null : { code: "PGRST116" } }); };
    q.maybeSingle = () => Promise.resolve(enPanne ? panne : { data: fin()[0] ?? null, error: null });
    q.then = (ok: (v: unknown) => unknown, ko: (e: unknown) => unknown) => Promise.resolve(enPanne ? panne : { data: fin(), error: null }).then(ok, ko);
    return q;
  };
  return { from: (t: string) => requete(tables[t] ?? []) } as never;
}
async function aLaDate<T>(jour: string, fn: () => Promise<T>): Promise<T> {
  const Vrai = Date;
  const delta = new Vrai(`${jour}T10:00:00Z`).getTime() - Vrai.now();
  class Faux extends Vrai {
    constructor(...a: unknown[]) { if (a.length === 0) super(Vrai.now() + delta); else super(...(a as [number])); }
    static now() { return Vrai.now() + delta; }
  }
  (globalThis as { Date: DateConstructor }).Date = Faux as DateConstructor;
  try { return await fn(); } finally { (globalThis as { Date: DateConstructor }).Date = Vrai; }
}

const J = "2026-12-16";
const pj = (n: number) => { const d = new Date(`${J}T12:00:00Z`); d.setUTCDate(d.getUTCDate() - n); return d.toISOString().slice(0, 10); };
const douleurDeclaree = (n: number, etat?: string): Ligne => ({ user_id: "u", type: "pain_report", data: { zone: "Genou gauche", level: 4, date: pj(n), ...(etat ? { etat } : {}) } });
const ressenti = (n: number, pain: string[]): Ligne => ({ user_id: "u", type: "session_feedback", data: { date: pj(n), ts: `${pj(n)}T18:00:00Z`, rpe: 5, pain } });
const ok = { data: [], error: null }, okEtat = { data: null, error: null };

async function main() {
console.log("\nPAS DE TEST VMA À FOND PENDANT UNE DOULEUR ACTIVE — le comportement");

await test("lireDouleurActive : douleur déclarée active, cochée après une séance, aucune, passée", async () => {
  const lire = (notifications: Ligne[]) => lireDouleurActive(fauxClient({ notifications }), "u", J);
  assert.deepEqual(await lire([douleurDeclaree(3)]), { active: true, error: null }, "une douleur déclarée il y a 3 jours est active");
  assert.deepEqual(await lire([ressenti(2, ["Musculaire"])]), { active: true, error: null }, "une douleur cochée après une séance est active");
  assert.deepEqual(await lire([]), { active: false, error: null }, "aucune douleur : rien d'actif");
  assert.deepEqual(await lire([douleurDeclaree(3, "resolu")]), { active: false, error: null }, "une douleur déclarée passée ne compte plus");
  assert.deepEqual(await lire([douleurDeclaree(30)]), { active: false, error: null }, "une douleur de 30 jours est périmée (14 jours)");
  assert.deepEqual(await lire([ressenti(2, ["Aucune douleur"])]), { active: false, error: null }, "« Aucune douleur » n'est pas une douleur");
});

await test("lireDouleurActive en panne : `{ error }`, et JAMAIS d'invitation au test", async () => {
  // La règle commune ne se fie pas au seul `active` : une erreur, même sans douleur lue, écarte le test.
  assert.equal(testVmaAEviterDe(ok, okEtat, undefined, { active: false, error: { message: "panne" } }), true, "une lecture des douleurs en panne propose le test");
  for (const type of ["pain_report", "session_feedback"]) {
    const r = await lireDouleurActive(fauxClient({ notifications: [] }, type), "u", J);
    assert.ok(r.error, `${type} illisible : l'erreur n'est pas rendue`);
    assert.equal(r.active, true, `${type} illisible : compté « pas de douleur »`);
    assert.equal(testVmaAEviterDe(ok, okEtat, undefined, r), true, `${type} illisible : le test est proposé`);
    assert.equal(await testVmaAEviter(fauxClient({ notifications: [] }, type), "u"), true, `${type} illisible : la règle des écrans propose le test`);
  }
});

await test("la règle commune des écrans : douleur active → pas de test ; sans douleur → test permis", async () => {
  const sans = await lireDouleurActive(fauxClient({ notifications: [] }), "u", J);
  const avec = await lireDouleurActive(fauxClient({ notifications: [douleurDeclaree(3)] }), "u", J);
  assert.equal(testVmaAEviterDe(ok, okEtat, undefined, sans), false, "précondition : sans douleur, le test est permis");
  assert.equal(testVmaAEviterDe(ok, okEtat, undefined, avec), true, "douleur active : le bandeau, le Ghost Runner, la fiche ou le Profil invitent au test");
  // L'état écrit par le coach suffit aussi (écrans qui ne relisent que lui).
  assert.equal(testVmaAEviterDe(ok, { data: { data: { douleurActive: true } }, error: null }), true, "l'état du coach « douleur active » est ignoré");
  // La lecture complète (lecturesSante) des écrans voit la douleur.
  // À la date du scénario : au vrai jour, la douleur du 13/12 sort des 14 jours et le test rougissait seul le 28/12/2026.
  assert.equal(await aLaDate(J, () => testVmaAEviter(fauxClient({ notifications: [douleurDeclaree(3)] }), "u")), true, "la règle lue des écrans ne voit pas la douleur");
});

/** Footings et un 10 km APRÈS la douleur déclarée : VMA estimée depuis les séances, aucun test. */
const FOOTINGS: Ligne[] = [];
for (let n = 118; n >= 1; n--) if (n % 7 === 1 || n % 7 === 3 || n % 7 === 5)
  FOOTINGS.push({ user_id: "u", date: pj(n), type: "easy", sport: "run", distance_km: 10, duration_seconds: 3300, avg_hr: 140, max_hr: 152, elevation_gain_m: 50, elevation_loss_m: 50, tss: 50 });
const COURSE: Ligne = { user_id: "u", date: pj(4), type: "race", sport: "run", distance_km: 10, duration_seconds: 2520, avg_hr: 174, max_hr: 188, elevation_gain_m: 40, elevation_loss_m: 40, tss: 90 };
const PROFIL = { id: "u", preferred_language: "fr", full_name: "Test", age: 34, gender: "male", weight_kg: 66,
  days_per_week: 5, available_days: [0, 1, 2, 4, 6], health_conditions: [], injury_zones: [], health_declared: true };
const contexte = (notifications: Ligne[]) => aLaDate(J, () =>
  buildAthleteContext(fauxClient({ profiles: [PROFIL], performance_baselines: [], workouts: [...FOOTINGS, COURSE], notifications }), "u", {}));

await test("le coach, douleur active et aucun test : le verrou ne prescrit pas le test, le contexte ne le recommande pas", async () => {
  const sans = await contexte([]);
  assert.match(sans.text, /ESTIMÉE depuis ses séances/, "précondition : VMA estimée, aucun test");
  assert.match(sans.text, /recommande-lui un test VMA/, "contre-épreuve : sans douleur, le test est recommandé");
  assert.equal(testVmaAttendLaDouleur(sans), false, "contre-épreuve : sans douleur, le verrou n'attend rien");
  const ctx = await contexte([douleurDeclaree(10)]);
  assert.ok((ctx.douleursActives?.length ?? 0) > 0, "précondition : la douleur est dans le contexte");
  assert.match(ctx.text, /ESTIMÉE depuis ses séances/, "précondition : VMA estimée, aucun test");
  assert.equal(testVmaAttendLaDouleur(ctx), true, "le verrou du coach prescrirait le test sur une douleur");
  assert.doesNotMatch(ctx.text, /recommande-lui un test VMA/, "le contexte recommande le test sur une douleur");
  assert.match(ctx.text, /DOULEUR ACTIVE : ne propose AUCUN test à fond/, "la consigne au coach ne dit pas pourquoi");
  const douleur = await lireDouleurActive(fauxClient({ notifications: [douleurDeclaree(10)] }), "u", J);
  assert.equal(testVmaAEviterDe(ok, okEtat, undefined, douleur), true, "la règle des écrans propose le test");
  // Le verrou s'appuie sur ce même signal, et l'écrit dans l'état relu par les écrans.
  const ac = code("src/lib/ai/autoCoach.ts");
  assert.match(ac, /if \(testVmaDu && !testVmaAttendLaReprise\(ctx\.weekPlan\) && !testVmaAttendLaDouleur\(ctx\)(?: && [^{]*)?\) \{\s*return prescrireTestVma\(/, "le verrou ne lit plus la douleur");
  assert.match(ac, /douleurActive: testVmaAttendLaDouleur\(ctx\),/, "l'état du coach n'écrit plus la douleur");
});


/** Ce qui décrit un effort intense ou le test, dans les 5 langues. */
const INTENSE = /à fond|85 ?%|test VMA|run hard|MAS test|voller Kraft|vVO.?max-Test|a tope|test de VAM|a fundo|teste de VAM|soutenu|sustained|zügige|anhaltend|sostenido|sustentado/i;
const LANGS = ["fr", "en", "de", "es", "pt"] as const;
const contexteAvec = (workouts: Ligne[], notifications: Ligne[], profil: Ligne = {}) => aLaDate(J, () =>
  buildAthleteContext(fauxClient({ profiles: [{ ...PROFIL, ...profil }], performance_baselines: [], workouts, notifications }), "u", {}));
/** La VMA est « à remesurer » : une course il y a 30 jours, une douleur déclarée il y a 10 jours, des footings depuis. */
const COURSE_AVANT: Ligne = { ...COURSE, date: pj(30) };
/** La ligne « VMA À REMESURER » du dossier du coach. */
const segment = (t: string) => (t.match(/VMA À REMESURER[^\n]*/) ?? [""])[0];

await test("« à remesurer » : aucun effort intense ni test décrit sur une douleur, un antécédent ou en marche-course (5 langues, 4 textes)", async () => {
  // La décision des écrans (Profil, tuile du tableau de bord), sur leurs vraies lectures.
  const avecDouleur = await lireDouleurActive(fauxClient({ notifications: [douleurDeclaree(3)] }), "u", J);
  const sans = await lireDouleurActive(fauxClient({ notifications: [] }), "u", J);
  const cardiaque = { data: { health_conditions: ["cardiaque"] }, error: null };
  const marche = { data: { data: { marcheCourse: { etape: 3 } } }, error: null };
  const cas: [string, ModeRemesure, ModeRemesure][] = [
    ["douleur active", modeRemesureDe(ok, okEtat, undefined, avecDouleur), "douleur"],
    ["antécédent qui interdit l'effort maximal", modeRemesureDe(ok, okEtat, cardiaque, sans), "medecin"],
    ["avis médical attendu", modeRemesureDe({ data: [{ data: { oui: ["poitrine"], date: pj(5), avisMedecin: null } }], error: null }, okEtat, undefined, sans), "medecin"],
    ["marche-course", modeRemesureDe(ok, marche, undefined, sans), "marche"],
    ["douleurs illisibles", modeRemesureDe(ok, okEtat, undefined, { active: true, error: { message: "panne" } }), "plus-tard"],
  ];
  for (const [nom, mode, attendu] of cas) {
    assert.equal(mode, attendu, `${nom} : mode ${mode}`);
    // Profil et tuile : leur phrase + REMESURE_T[lang][mode] ; le motif du plan : la même phrase.
    const motif = motifVma({ testPerime: null, aRemesurer: true, test: testVmaPermis({ interdit: attendu === "medecin" || attendu === "marche", douleurActive: attendu === "douleur", enReprise: false }), remesure: mode })!;
    for (const l of LANGS) {
      assert.doesNotMatch(REMESURE_T[l][mode], INTENSE, `${nom}, ${l} : l'écran décrit un effort intense`);
      assert.doesNotMatch(motif[l], INTENSE, `${nom}, ${l} : le motif du plan décrit un effort intense`);
    }
  }
  // Contre-épreuve : sans rien, l'écran décrit l'effort soutenu ET le test (le motif sait donc rougir).
  const etatVide = { data: { data: {} }, error: null };
  assert.equal(modeRemesureDe(ok, etatVide, undefined, sans), "effort-test");
  // État du coach jamais écrit (aucune ligne, aucune erreur) : la reprise ne s'y lit pas, aucun effort décrit.
  assert.equal(modeRemesureDe(ok, okEtat, undefined, sans), "plus-tard", "état du coach absent : l'écran décrit l'effort chiffré");
  assert.equal(modeRemesureDe(ok, { data: { data: null }, error: null }, undefined, sans), "plus-tard", "état du coach sans données : l'écran décrit l'effort chiffré");
  // Les décisions qui ne dépendent pas de l'état tiennent sans lui.
  assert.equal(modeRemesureDe(ok, okEtat, undefined, avecDouleur), "douleur");
  assert.equal(modeRemesureDe(ok, okEtat, cardiaque, sans), "medecin");
  // En reprise après un arrêt (test à éviter, rien d'autre) : ni l'effort chiffré ni le test, la séance soutenue viendra du plan.
  assert.equal(modeRemesureDe(ok, { data: { data: { repriseArret: "sans-qualite" } }, error: null }, undefined, sans), "reprise", "reprise : l'écran décrit l'effort de 2 km à 85 %");
  for (const l of LANGS) assert.match(REMESURE_T[l]["effort-test"], INTENSE, `${l} : contre-épreuve`);
  assert.match(REMESURE_T.fr["effort-test"], /effort soutenu et continu d'au moins 2 km avec la fréquence cardiaque \(moyenne d'au moins 85 % de ta FC max\), ou un test VMA/);
  assert.doesNotMatch(REMESURE_T.fr.effort, /test VMA/, "l'effort sans test cite le test");
  // Le coach : sa ligne « VMA À REMESURER » et le motif du plan, sur un vrai contexte.
  const blesse = await contexteAvec([...FOOTINGS, COURSE_AVANT], [douleurDeclaree(10)]);
  assert.match(segment(blesse.text), /VMA À REMESURER/, "précondition : la VMA est à remesurer");
  assert.match(segment(blesse.text), /quand la douleur sera passée/);
  assert.doesNotMatch(segment(blesse.text), INTENSE, "le coach décrit un effort intense à un coureur blessé");
  // Contre-épreuve du coach : douleur passée et rien d'interdit → l'effort soutenu est décrit.
  const gueri = await contexteAvec([...FOOTINGS, COURSE_AVANT], [douleurDeclaree(10, "resolu")]);
  assert.match(segment(gueri.text), /effort soutenu et continu d'au moins 2 km/, "contre-épreuve : le coach ne décrit plus rien");
  // La ligne du coach parle DU coureur, en minuscules après « ; » (comme le reste de son dossier).
  assert.match(segment(gueri.text), /NE SUPPOSE PAS sa VMA d'avant ; un effort soutenu et continu d'au moins 2 km avec la fréquence cardiaque \(moyenne d'au moins 85 % de sa FC max\)/, "le coach parle au coureur ou en majuscule");
  assert.match(segment(blesse.text), /; sa VMA sera remesurée quand la douleur sera passée ; ne lui décris AUCUN effort intense/, "le coach parle au coureur ou en majuscule");
  assert.doesNotMatch(segment(blesse.text) + segment(gueri.text), /\bta (VMA|FC)\b|; [A-Z][a-z]/, "le dossier du coach tutoie ou met une majuscule après « ; »");
  // modeRemesure garde son ordre : l'interdit médical passe avant la douleur, la douleur avant la marche-course.
  assert.equal(modeRemesure({ medecin: true, douleurActive: true, marcheCourse: true, reprise: true, testPropose: true }), "medecin");
  assert.equal(modeRemesure({ medecin: false, douleurActive: true, marcheCourse: true, reprise: true, testPropose: true }), "douleur");
  assert.equal(modeRemesure({ medecin: false, douleurActive: false, marcheCourse: true, reprise: true, testPropose: true }), "marche");
  assert.equal(modeRemesure({ medecin: false, douleurActive: false, marcheCourse: false, reprise: true, testPropose: false }), "reprise");
  assert.equal(modeRemesure({ medecin: false, douleurActive: false, marcheCourse: false, reprise: false, testPropose: false }), "effort");
});

/** Les petites sorties de 3 km d'un vrai débutant en marche-course. */
const PETITES: Ligne[] = [8, 6, 4, 2].map((n) => ({ user_id: "u", date: pj(n), type: "easy", sport: "run", distance_km: 3, duration_seconds: 1500, avg_hr: 135, max_hr: 150, elevation_gain_m: 10, elevation_loss_m: 10, tss: 20 }));
/** Avis médical attendu : une douleur à la poitrine cochée au questionnaire d'aptitude, aucun avis. */
const AVIS_ATTENDU: Ligne = { user_id: "u", type: "aptitude", created_at: pj(5), data: { oui: ["poitrine"], date: pj(5), avisMedecin: null } };
/** Le motif du plan (ce que lit le coureur, `readiness.reasonsAll`) qui parle de la VMA à remesurer, 5 langues. */
const motifRemesure = (ctx: { readiness: { reasonsAll: Record<string, string>[] } }) => {
  const m = ctx.readiness.reasonsAll.filter((r) => /remesur/.test(r.fr));
  assert.equal(m.length, 1, `précondition : un seul motif « à remesurer » dans le plan (${m.length})`);
  return m[0];
};
/** L'effort chiffré ou le test, dans les 5 langues (le texte de la reprise dit « séance soutenue », sans chiffre). */
const EFFORT_CHIFFRE = /85 ?%|\b2 km|test VMA|MAS test|vVO2max-Test|test de VAM|teste de VAM/;

await test("le MOTIF DU PLAN sur un vrai contexte : médecin, avis attendu, marche-course, reprise ne décrivent aucun effort ; le guéri, si", async () => {
  // Cardiaque (effort maximal interdit, cadre de santé) : douleur passée, VMA à remesurer.
  const cardio = await contexteAvec([...FOOTINGS, COURSE_AVANT], [douleurDeclaree(10, "resolu")], { health_conditions: ["cardiaque"] });
  // Avis médical attendu (questionnaire d'aptitude), sans antécédent.
  const avis = await contexteAvec([...FOOTINGS, COURSE_AVANT], [douleurDeclaree(10, "resolu"), AVIS_ATTENDU]);
  // Vraie marche-course : ne court pas 30 min d'affilée, quelques sorties de 3 km.
  // Course au J-40 (et non J-30) : du J-30 aux petites sorties (J-8), 21 jours sans courir feraient une coupure
  // estimable depuis le 20/12/2026 (`vmaAvantReprise`) ; à 31 jours, la VMA reste à remesurer, ce que ce cas teste.
  const marche = await contexteAvec([{ ...COURSE, date: pj(40) }, ...PETITES], [douleurDeclaree(10, "resolu")], { peut_courir_30min: false });
  // Reprise après un arrêt de ~20 jours (footings jusqu'à J-25, rien, puis trois footings) : la règle de reprise court.
  // SANS effort d'avant l'arrêt : depuis le 20/12/2026, un effort d'avant une coupure de 28 jours au plus donne une
  // VMA ESTIMÉE (moins 7 %, `vmaAvantReprise`) au lieu de « à remesurer » — la contre-épreuve suit.
  const retour = [5, 3, 1].map((n) => ({ ...FOOTINGS[0], date: pj(n), distance_km: 6, duration_seconds: 2100 }));
  // FC max déclarée (celle de la course, 188) : sans la course, le pic des seuls footings (152) ferait d'un
  // footing à 140 bpm un « effort à 92 % » — la FC max se lirait sur des séances faciles.
  const reprise = await contexteAvec([...FOOTINGS.filter((w) => String(w.date) <= pj(25)), ...retour], [], { max_hr: 188 });
  assert.ok(typeof reprise.weekPlan?.repriseArret === "string", "précondition : la règle de reprise court");
  // Contre-épreuve (Cyprien, 20/12/2026) : la même reprise avec la course d'avant l'arrêt n'est plus « à remesurer ».
  const repriseCourse = await contexteAvec([...FOOTINGS.filter((w) => String(w.date) <= pj(25)), COURSE_AVANT, ...retour], []);
  assert.equal(repriseCourse.readiness.reasonsAll.filter((r) => /remesur/.test(r.fr)).length, 0, "reprise avec un effort d'avant : encore « à remesurer »");
  assert.doesNotMatch(segment(repriseCourse.text), /VMA À REMESURER/, "reprise avec un effort d'avant : le coach croit encore la VMA à remesurer");
  // Une douleur déclarée juste avant l'arrêt (J-25) ou pendant (J-15), ENCORE ACTIVE : le coach ne suppose pas la forme
  // d'avant. GUÉRIE (choix de Cyprien, 20/12/2026) : elle ne bloque plus l'estimation.
  for (const n of [25, 15]) {
    const avant = [...FOOTINGS.filter((w) => String(w.date) <= pj(25)), COURSE_AVANT, ...retour];
    const active = await contexteAvec(avant, [douleurDeclaree(n, "actif")]);
    assert.match(segment(active.text), /VMA À REMESURER/, `douleur active au J-${n} : le coach estime la VMA d'avant la douleur`);
    const guerie = await contexteAvec(avant, [douleurDeclaree(n, "resolu")]);
    assert.doesNotMatch(segment(guerie.text), /VMA À REMESURER/, `douleur guérie au J-${n} : le coach croit encore la VMA à remesurer`);
    assert.match(guerie.text, /ESTIMÉE depuis son dernier effort d'AVANT sa coupure/, `douleur guérie au J-${n} : le coach ne dit pas d'où vient l'estimation`);
  }
  // Marche de sortie d'un arrêt de plus de 28 jours (33 jours, reprise il y a 30 jours : règle d'intensité finie,
  // `marcheSortie` en cours, `repriseIntensite` nulle).
  const sortie = await contexteAvec([...FOOTINGS.filter((w) => String(w.date) <= pj(63) || String(w.date) >= pj(30)),
    { ...COURSE, date: pj(68) }], []);
  assert.equal(sortie.weekPlan?.repriseArret ?? null, null, "précondition : plus de règle de reprise");
  assert.equal(sortie.weekPlan?.sortieReprise, true, "précondition : la marche de sortie court");
  const ms = motifRemesure(sortie);
  assert.match(ms.fr, /Ta VMA sera remesurée quand ton plan te proposera une séance soutenue\./, `marche de sortie : ${ms.fr}`);
  for (const l of LANGS) assert.doesNotMatch(ms[l], EFFORT_CHIFFRE, `marche de sortie, ${l} : le motif chiffre l'effort ou cite le test (${ms[l]})`);
  assert.match(segment(sortie.text), /sa VMA sera remesurée quand son plan lui proposera une séance soutenue, après la reprise ; ne lui décris AUCUN effort intense/,
    "marche de sortie : la ligne du coach décrit l'effort");
  assert.doesNotMatch(segment(sortie.text), EFFORT_CHIFFRE, "marche de sortie : la ligne du coach chiffre l'effort");
  // Témoin : douleur passée, rien d'interdit, aucune reprise.
  const gueri = await contexteAvec([...FOOTINGS, COURSE_AVANT], [douleurDeclaree(10, "resolu")]);
  const cas: [string, Record<string, string>, RegExp][] = [
    ["cardiaque", motifRemesure(cardio), /Ta VMA sera remesurée avec l'accord de ton médecin\./],
    ["avis médical attendu", motifRemesure(avis), /Ta VMA sera remesurée avec l'accord de ton médecin\./],
    ["marche-course", motifRemesure(marche), /Ta VMA sera remesurée quand tu courras en continu\./],
  ];
  for (const [nom, m, attendu] of cas) {
    assert.match(m.fr, attendu, `${nom} : le motif du plan ne dit pas ce qui remesurera (${m.fr})`);
    for (const l of LANGS) assert.doesNotMatch(m[l], INTENSE, `${nom}, ${l} : le motif du plan décrit un effort intense (${m[l]})`);
  }
  const mr = motifRemesure(reprise);
  assert.match(mr.fr, /Ta VMA sera remesurée quand ton plan te proposera une séance soutenue\./, `reprise : ${mr.fr}`);
  for (const l of LANGS) assert.doesNotMatch(mr[l], EFFORT_CHIFFRE, `reprise, ${l} : le motif chiffre l'effort ou cite le test (${mr[l]})`);
  assert.match(segment(reprise.text), /sa VMA sera remesurée quand son plan lui proposera une séance soutenue, après la reprise ; ne lui décris AUCUN effort intense/,
    "reprise : la ligne du coach décrit l'effort");
  // Contre-épreuve : le témoin guéri lit l'effort (le motif sait rougir), et le test.
  const mg = motifRemesure(gueri);
  assert.match(mg.fr, /Un effort soutenu et continu d'au moins 2 km avec la fréquence cardiaque \(moyenne d'au moins 85 % de ta FC max\), ou un test VMA, la remesurera\./, `témoin : ${mg.fr}`);
  for (const l of LANGS) assert.match(mg[l], INTENSE, `témoin, ${l} : contre-épreuve`);
  // Sans le mode passé par le coach, la décision du test suffit : après la reprise → « reprise ».
  const seul = motifVma({ testPerime: null, aRemesurer: true, test: "apres-reprise" })!;
  assert.match(seul.fr, /quand ton plan te proposera une séance soutenue/, "motifVma : « après la reprise » décrit l'effort");
});

await test("allemand : une seule graphie (vVO2max, comme translations.ts) et « anhaltende » pour « soutenu »", () => {
  for (const f of ["src/lib/i18n/translations.ts", "src/lib/coach/remesureVma.ts", "src/lib/coach/vmaMotif.ts", "src/lib/coach/allureInconnue.ts",
    "src/lib/health/effortMaximal.ts", "src/components/profile/ProfileSettings.tsx", "src/app/methode/methodeI18n.ts"])
    assert.doesNotMatch(code(f), /vVO\u2082max/, `${f} : la graphie « vVO₂max » (indice) côtoie « vVO2max »`);
  assert.match(REMESURE_T.de.effort, /^Eine anhaltende, durchgehende Belastung von mindestens 2 km/, "de : l'effort n'est plus « anhaltend »");
  assert.match(REMESURE_T.de["effort-test"], /^Eine anhaltende, durchgehende Belastung/, "de : l'effort et le test ne sont plus « anhaltend »");
  for (const f of ["src/lib/coach/remesureVma.ts", "src/app/methode/methodeI18n.ts"])
    assert.doesNotMatch(code(f), /zügige, durchgehende/, `${f} : « zügige » (rapide) est de retour pour « soutenu »`);
});

await test("le catalogue de séances de l'IA perd la catégorie « test » quand le test n'est pas proposé", async () => {
  assert.match(buildSessionCatalog({ goal: "10k" }), /Test \/ évaluation/, "précondition : le catalogue contient les tests");
  assert.doesNotMatch(buildSessionCatalog({ goal: "10k", sansTest: true }), /Test \/ évaluation|Cooper/, "sansTest garde les tests");
  const blesse = await contexte([douleurDeclaree(10)]);
  const libre = await contexte([]);
  assert.match(libre.text, /Test \/ évaluation/, "contre-épreuve : sans douleur, le catalogue garde les tests");
  assert.doesNotMatch(blesse.text, /Test \/ évaluation/, "douleur active : l'IA peut piocher un demi-Cooper");
});

console.log(`\n${passed} test(s) passé(s), ${fails.length} échec(s)`);
if (fails.length) { for (const f of fails) console.log("  ✗ " + f); process.exit(1); }
}
main().catch((e) => { console.error(e); process.exit(1); });
