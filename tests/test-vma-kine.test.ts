/**
 * LE TEST VMA (6 MINUTES À FOND) RESPECTE LES CONSIGNES DU KINÉ (23/12/2026).
 *
 * Défaut reproduit : un coureur sans VMA mesurée, sous consigne « sans intensité » ou limité à 30 minutes, recevait « 6 min
 * À FOND » le jour même (essai comme gratuit), et le bandeau, le Profil et « Programmer un test » l'y invitaient. Le verrou
 * du test et la règle commune des écrans ne lisaient pas ces consignes. Ici, on fait TOURNER le coach en entier sur une base
 * en mémoire, et la règle des écrans sur ses lectures.
 *
 *   npx tsx tests/test-vma-kine.test.ts
 */
process.env.TZ = "UTC";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { autoCoachForUser } from "../src/lib/ai/autoCoach";
import { buildAthleteContext } from "../src/lib/ai/coachContext";
import { effortDurExcluPour, lecturesSante, modeRemesureDe, qualiteAEviterDe, testVmaAEviter, testVmaAEviterDe, testVmaAttendLeKine, testVmaAttendUneSortieLibre } from "../src/lib/health/testVmaAEviter";
import { modeRemesure } from "../src/lib/coach/remesureVma";
import { decaleJour } from "../src/lib/streak/compute";
import { aujourdhui, FUSEAU_DEFAUT } from "../src/lib/time/fuseau";

let passed = 0; const fails: string[] = [];
async function test(nom: string, f: () => void | Promise<void>) {
  try { await f(); passed++; console.log("  ✓ " + nom); } catch (e) { fails.push(nom); console.log("  ✗ " + nom + "\n    " + (e as Error).message); }
}
const code = (p: string) => readFileSync(p, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");

type Ligne = Record<string, unknown>;
/** Base en mémoire qui ÉCRIT aussi : le coach de bout en bout, sans montre ni réseau. */
function base(t: Record<string, Ligne[]>, panne?: string) {
  let n = 1;
  return { auth: { admin: { getUserById: async () => ({ data: { user: { user_metadata: {} } }, error: null }) } }, from(nom: string) {
    t[nom] ??= []; const f: ((x: Ligne) => boolean)[] = [], tri: [string, boolean][] = []; let enPanne = false; let lim = Infinity, op = "select", charge: unknown = null; const q: Record<string, unknown> = {};
    const lire = (x: Ligne, c: string) => (c.startsWith("data->>") ? (x.data as Ligne | undefined)?.[c.slice(7)] : x[c]);
    for (const m of ["select", "not", "ilike", "or"]) q[m] = () => q;
    q.is = (c: string, v: unknown) => { f.push((x) => (lire(x, c) ?? null) === v); return q; };
    q.eq = (c: string, v: unknown) => { if (c === "type" && v === panne) enPanne = true; f.push((x) => lire(x, c) === v || (nom !== "notifications" && lire(x, c) === undefined)); return q; };
    q.neq = (c: string, v: unknown) => { f.push((x) => lire(x, c) !== v); return q; }; q.in = (c: string, v: unknown[]) => { f.push((x) => v.includes(lire(x, c))); return q; };
    const borne = (ok: (a: string, b: string) => boolean) => (c: string, v: unknown) => { f.push((x) => lire(x, c) != null && ok(String(lire(x, c)), String(v))); return q; };
    q.gte = borne((a, b) => a >= b); q.lte = borne((a, b) => a <= b); q.gt = borne((a, b) => a > b); q.lt = borne((a, b) => a < b);
    q.order = (c: string, o?: { ascending?: boolean }) => { tri.push([c, o?.ascending !== false]); return q; }; q.limit = (k: number) => { lim = k; return q; };
    q.insert = q.upsert = (x: unknown) => { op = "insert"; charge = x; return q; }; q.update = (x: unknown) => { op = "update"; charge = x; return q; }; q.delete = () => { op = "delete"; return q; };
    const fait = () => {
      if (op === "insert") { const l = [charge].flat().map((x) => ({ id: `n${n++}`, created_at: new Date().toISOString(), ...(x as Ligne) })); t[nom].push(...l); return l; }
      let l = t[nom].filter((x) => f.every((g) => g(x)));
      if (op === "delete") { t[nom] = t[nom].filter((x) => !l.includes(x)); return l; }
      if (op === "update") { l.forEach((x) => Object.assign(x, charge)); return l; }
      for (const [c, a] of [...tri].reverse()) l = [...l].sort((x, y) => String(lire(x, c) ?? "").localeCompare(String(lire(y, c) ?? "")) * (a ? 1 : -1));
      return l.slice(0, lim);
    };
    const PANNE = { data: null, error: { code: "57014", message: "panne" } };
    q.single = q.maybeSingle = async () => (enPanne ? PANNE : { data: fait()[0] ?? null, error: null });
    q.then = (ok: (v: unknown) => unknown, ko: (e: unknown) => unknown) => Promise.resolve(enPanne ? PANNE : { data: fait(), error: null }).then(ok, ko);
    return q;
  } } as never;
}
const JOUR = aujourdhui(FUSEAU_DEFAUT);
const J = (n: number) => decaleJour(JOUR, n);
const PROFIL = { id: "u", preferred_language: "fr", full_name: "Camille", age: 32, gender: "male", weight_kg: 68, height_cm: 178, max_hr: 188, resting_hr: 50,
  days_per_week: 5, available_days: [0, 1, 2, 3, 4, 5, 6], health_conditions: [], injury_zones: [], health_declared: true, running_years: 8 };
const seances = Array.from({ length: 40 }, (_, i) => i + 1).filter((n) => n % 3 !== 0).map((n) => ({ id: `s${n}`, user_id: "u", date: J(-n), type: "easy", sport: "run",
  distance_km: 10, duration_seconds: 3000, avg_hr: 135, max_hr: 150, tss: [40, 55, 70, 45][n % 4], hr_zone_seconds: [1500, 1400, 100, 0, 0] }));
const nuits = Array.from({ length: 14 }, (_, n) => ({ user_id: "u", date: J(-n), total_sleep_min: 450, sleep_score: 84 }));

const CONSIGNE = { dureeMaxMin: null, sansIntensite: false, seancesMaxSemaine: null, jusquAu: J(10), majA: J(-2) };
const kine = (c: Ligne): Ligne => ({ id: "k", user_id: "u", type: "consignes_kine", created_at: `${J(-2)}T08:00:00Z`, data: { ...CONSIGNE, ...c } });
/** Ce qui écarte tout effort dur, puis ce qui le laisse permis. */
const BRIDENT: [string, Ligne][] = [["sans intensité", { sansIntensite: true }], ["30 minutes au plus", { dureeMaxMin: 30 }], ["90 minutes au plus", { dureeMaxMin: 90 }],
  ["sans intensité, dernier jour aujourd'hui", { sansIntensite: true, jusquAu: J(0) }], ["durée et sorties", { dureeMaxMin: 40, seancesMaxSemaine: 3 }]];
/** Quatre ou cinq sorties courues sur sept jours chez ce coureur : six au plus laissent une place. */
const PERMETTENT: [string, Ligne][] = [["six sorties par semaine", { seancesMaxSemaine: 6 }], ["sans intensité, expirée hier", { sansIntensite: true, jusquAu: J(-1) }], ["durée, expirée hier", { dureeMaxMin: 30, jusquAu: J(-1) }]];

const tables = (notifications: Ligne[], gratuit = false): Record<string, Ligne[]> => ({ profiles: [{ ...PROFIL, created_at: `${gratuit ? "2020-01-01" : J(-3)}T08:00:00Z` }], sleep_data: nuits, hrv_data: [], performance_baselines: [],
  notifications: [...notifications], workouts: [...seances] });
const du = (t: Record<string, Ligne[]>, type: string) => t.notifications.filter((x) => x.type === type).map((x) => x.data as Ligne);
const tests = (t: Record<string, Ligne[]>) => du(t, "coach_session").filter((d) => d.sessionType === "Test").map((d) => String(d.date));
const passe = async (t: Record<string, Ligne[]>, panne?: string) => autoCoachForUser(base(t, panne), { userId: "u", notify: false } as never);

void (async () => {
  console.log("\nTEST VMA ET CONSIGNES DU KINÉ");

  await test("coach de bout en bout : jamais « 6 min à fond » sous une consigne qui écarte l'effort dur, un plan sans séance dure à la place", async () => {
    for (const gratuit of [false, true]) {
      const temoin = tables([], gratuit); assert.equal((await passe(temoin)).reason, "attente_test_vma"); assert.deepEqual(tests(temoin), [JOUR], "témoin : sans consigne, le test est posé");
      for (const [nom, c] of BRIDENT) {
        const t = tables([kine(c)], gratuit), r = await passe(t);
        assert.ok(r.processed, `${nom} : ${r.reason}`); assert.deepEqual(tests(t), [], `${nom}${gratuit ? " (gratuit)" : ""} : test posé le ${tests(t)}`);
        const seancesPosees = du(t, "coach_session"); assert.ok(seancesPosees.some((d) => ["Endurance", "Récup"].includes(String(d.sessionType))), `${nom} : aucune sortie facile au plan`);
        if (c.jusquAu == null) assert.ok(!seancesPosees.some((d) => ["VMA", "Seuil", "Côtes"].includes(String(d.sessionType))), `${nom} : ${seancesPosees.map((d) => d.sessionType)}`);
      }
      for (const [nom, c] of PERMETTENT) { const t = tables([kine(c)], gratuit); await passe(t); assert.deepEqual(tests(t), [JOUR], `${nom} : le test est retenu à tort`); }
    }
  });

  await test("un test déjà au calendrier est retiré quand la consigne arrive, et revient quand elle est retirée", async () => {
    const t = tables([]); await passe(t); assert.deepEqual(tests(t), [JOUR], "précondition");
    t.notifications.push(kine({ sansIntensite: true })); await passe(t); assert.deepEqual(tests(t), [], "le test reste au calendrier contre l'avis du kiné");
    t.notifications = t.notifications.filter((x) => x.type !== "consignes_kine"); await passe(t); assert.deepEqual(tests(t), [JOUR]);
    // Le coach a écrit son état pendant la consigne : il ne doit ni cacher le test, ni décrire encore le plan effacé.
    const etat = du(t, "auto_coach_state")[0]; assert.ok(etat.at, "la mémoire du coach est perdue"); assert.ok("lastPlanEmailAt" in etat);
    for (const c of ["qBudget", "consignes", "reasons", "targetKm", "longRunKm", "plannedQuality", "advice"]) assert.equal(etat[c], undefined, `le calendrier décrit encore le plan de la consigne : ${c}`);
    assert.equal(await testVmaAEviter(base(t), "u"), false, "consigne retirée : l'écran cache encore le test posé");
  });

  await test("nombre de sorties fixé par le kiné : le test est une sortie, il attend qu'une place se libère", async () => {
    // Courues : hier, avant-hier, J-4 et J-5 (quatre sur les six derniers jours).
    const jours = [-1, -2, -4, -5].map(J), avec = (max: number, extra: Ligne[] = [], couru: number[] = []) => { const t = tables([kine({ seancesMaxSemaine: max }), ...extra]);
      t.workouts = [...t.workouts, ...couru.map((n) => ({ ...seances[0], id: `c${n}`, date: J(n) }))]; return t; };
    for (const max of [2, 3, 4]) { const t = avec(max), r = await passe(t); assert.ok(r.processed, r.reason); assert.deepEqual(tests(t), [], `${max} sorties au plus, quatre déjà courues`);
      assert.equal(await testVmaAEviter(base(t), "u"), true, "l'écran invite au test que le coach retient"); assert.equal(testVmaAEviterDe(...await lecturesSante(base(t), "u"), { course: false }), false, "demander un test pour plus tard reste possible"); }
    const libre = avec(5); await passe(libre); assert.deepEqual(tests(libre), [JOUR], "une place reste : le test est posé");
    const plein = avec(5, [], [0]); await passe(plein); assert.deepEqual(tests(plein), [], "couru aujourd'hui : demain, cinq sorties sont déjà faites");
    // Une place se libère, consigne toujours en vigueur : le test est posé ET l'écran ne le cache plus.
    const l = avec(4); await passe(l); assert.equal(await testVmaAEviter(base(l), "u"), true, "précondition"); l.workouts = l.workouts.filter((w) => w.date !== J(-5)); await passe(l);
    assert.deepEqual(tests(l), [JOUR]); assert.equal(await testVmaAEviter(base(l), "u"), false, "le test est posé, l'écran le cache encore");
    // La consigne est retirée : le test revient et l'écran ne le cache plus.
    const t = avec(2); await passe(t); t.notifications = t.notifications.filter((x) => x.type !== "consignes_kine"); await passe(t);
    assert.deepEqual(tests(t), [JOUR]); assert.equal(await testVmaAEviter(base(t), "u"), false);
    // La règle seule : dernier jour de la consigne, jour bloqué, fenêtre de sept jours.
    const c = (max: number, plus: Ligne = {}) => ({ consignes: { seancesMaxSemaine: max, jusquAu: J(10) }, sortiesRecentes: jours, ...plus }) as never;
    assert.equal(testVmaAttendUneSortieLibre(c(4), JOUR), true); assert.equal(testVmaAttendUneSortieLibre(c(5), JOUR), false); assert.equal(testVmaAttendUneSortieLibre(null, JOUR), false);
    assert.equal(testVmaAttendUneSortieLibre({ consignes: { seancesMaxSemaine: 1, jusquAu: J(10) }, sortiesRecentes: [J(-6)] }, JOUR), true, "J-6 compte"); assert.equal(testVmaAttendUneSortieLibre({ consignes: { seancesMaxSemaine: 1, jusquAu: J(10) }, sortiesRecentes: [J(-7)] }, JOUR), false, "J-7 ne compte plus");
    assert.equal(testVmaAttendUneSortieLibre(c(4, { joursBloques: [J(0)] }), JOUR), true, "demain : quatre sorties de J-5 à J-1"); assert.equal(testVmaAttendUneSortieLibre(c(4, { joursBloques: [J(0), J(1)] }), JOUR), false, "après-demain, J-5 est sorti de la fenêtre");
    assert.equal(testVmaAttendUneSortieLibre({ consignes: { seancesMaxSemaine: 1, jusquAu: J(0) }, sortiesRecentes: [JOUR] }, JOUR), false, "le test se poserait demain, après la fin de la consigne");
  });

  await test("test DEMANDÉ au Profil : sous un simple nombre de sorties il prend la place de la séance VMA, sans dépasser le compte ni échanger de jours", async () => {
    const demande = async (cons: Ligne[], jourVoulu?: string) => { const t = tables([...cons, { id: "d", user_id: "u", type: "test_vma_demande", created_at: `${JOUR}T06:00:00Z`, data: { demandeLe: JOUR, ...(jourVoulu ? { jourVoulu } : {}) } }]);
      t.performance_baselines = [{ user_id: "u", vma_kmh: 16, tested_at: J(-60) }]; await passe(t); return t; };
    const vma = async (max: number) => { const t = tables([kine({ seancesMaxSemaine: max })]); t.performance_baselines = [{ user_id: "u", vma_kmh: 16, tested_at: J(-60) }]; await passe(t); return du(t, "coach_session").filter((d) => d.sessionType === "VMA").map((d) => String(d.date)); };
    assert.equal(tests(await demande([])).length, 1, "témoin : sans consigne, le test demandé est posé");
    for (const [nom, c] of BRIDENT) if (c.jusquAu == null) assert.deepEqual(tests(await demande([kine(c)])), [], nom);
    let poses = 0;
    for (const max of [3, 4, 5, 6]) { const prevues = await vma(max);
      for (const voulu of [undefined, J(1), J(2), J(3), J(4), J(5)]) { const t = await demande([kine({ seancesMaxSemaine: max })], voulu), le = tests(t);
        if (!voulu) assert.equal(le.length, prevues.length ? 1 : 0, `${max} : demande acceptée, jamais servie`);
        for (const d of le) { poses++; assert.ok(prevues.includes(d), `${max} au plus, jour voulu ${voulu} : le test sort de la séance VMA (${d})`); assert.ok(!voulu || d >= voulu, "avant le jour choisi"); }
        const sorties = [...seances.map((s) => s.date), ...du(t, "coach_session").filter((d) => !["Repos", "Renfo"].includes(String(d.sessionType))).map((d) => String(d.date))];
        for (let n = 0; n < 7; n++) { const nb = new Set(sorties.filter((d) => d > J(n - 7) && d <= J(n))).size; const deja = new Set(seances.map((s) => s.date).filter((d) => d > J(n - 7) && d <= J(n))).size; assert.ok(nb <= Math.max(max, deja), `${max} au plus, jour ${n} : ${nb} sorties`); } } }
    assert.ok(poses > 0, "aucun test posé : le cas n'est pas exercé");
  });

  await test("nombre de sorties atteint : ni motif, ni dossier IA, ni tuile n'invitent à un test que le coach retient (VMA mesurée comprise)", async () => {
    const avec = (l: Ligne[], b: Ligne[] = []) => { const t = tables(l); t.performance_baselines = b; return t; }, vieux = [{ user_id: "u", vma_kmh: 16, tested_at: J(-200) }];
    for (const [max, plein] of [[2, true], [6, false]] as const) {
      const t = avec([kine({ seancesMaxSemaine: max })], vieux); await passe(t); const etat = du(t, "auto_coach_state")[0], l = await lecturesSante(base(t), "u");
      assert.equal(/refais un test VMA/.test((etat.reasons as string[]).join("\n")), !plein, `${max} : ${etat.reasons}`); assert.match((etat.reasons as string[]).join("\n"), /test VMA/);
      assert.equal(modeRemesureDe(...l), plein ? "plus-tard" : "effort-test", `${max} : la tuile`); assert.equal(testVmaAEviterDe(...l), plein);
    }
    const course = { ...seances[0], id: "c", date: J(-4), type: "race", duration_seconds: 2520, avg_hr: 174, max_hr: 188 };
    const texte = async (max: number) => (await buildAthleteContext(base({ ...tables([kine({ seancesMaxSemaine: max })]), workouts: [...seances.filter((x) => x.date !== J(-4)), course] }), "u", {})).text;
    assert.doesNotMatch(await texte(2), /recommande-lui un test VMA/); assert.match(await texte(6), /recommande-lui un test VMA/);
    // Consigne expirée ou retirée depuis le dernier passage du coach : son état ne cache plus rien.
    const t = avec([kine({ seancesMaxSemaine: 2 })]); await passe(t); assert.equal(await testVmaAEviter(base(t), "u"), true, "précondition");
    t.notifications.find((x) => x.type === "consignes_kine")!.data = { ...CONSIGNE, seancesMaxSemaine: 2, jusquAu: J(-1) }; assert.equal(await testVmaAEviter(base(t), "u"), false, "consigne expirée : le test reste caché");
    t.notifications = t.notifications.filter((x) => x.type !== "consignes_kine"); assert.equal(await testVmaAEviter(base(t), "u"), false, "consigne retirée : le test reste caché");
  });

  await test("le test couru remplit le compte : pas de second test, mais la saisie de sa distance reste à l'écran", async () => {
    const t = tables([kine({ seancesMaxSemaine: 5 })]); await passe(t); assert.deepEqual(tests(t), [JOUR], "précondition");
    // Couru sans être saisi. Le même jour couru sans test posé, lui, ferme l'invitation (cas « couru aujourd'hui » plus haut).
    t.workouts.push({ ...seances[0], id: "test", date: JOUR, distance_km: 5 }); await passe(t);
    assert.deepEqual(tests(t).filter((d) => d > JOUR), [], "un second « 6 min à fond » est posé"); assert.equal(du(t, "auto_coach_state")[0].sortiesKineAtteintes ?? false, false);
    assert.equal(await testVmaAEviter(base(t), "u"), false, "le coureur ne peut plus saisir le test qu'il vient de courir");
    // Test posé mais PAS couru, compte plein par une autre sortie : l'invitation se ferme.
    const p = tables([kine({ seancesMaxSemaine: 5 }), { id: "ts", user_id: "u", type: "coach_session", data: { sessionType: "Test", date: J(-3) } }]); p.workouts.push({ ...seances[0], id: "x", date: JOUR }); await passe(p);
    assert.equal(await testVmaAEviter(base(p), "u"), true);
  });

  await test("nombre de sorties atteint : le cadre « aucun effort dur » des fiches et de la carte ne change pas", async () => {
    const t = tables([kine({ seancesMaxSemaine: 2 })]); await passe(t); const l = await lecturesSante(base(t), "u"); assert.equal(du(t, "auto_coach_state")[0].sortiesKineAtteintes, true, "précondition");
    assert.equal(effortDurExcluPour(l[0], l[1], l[3], l[4], JOUR, l[2]), false); assert.equal(effortDurExcluPour(l[0], l[1], l[3], { data: [] }, JOUR, l[2]), false, "consigne retirée");
  });

  await test("le calendrier ne fait pas juger au coach IA une semaine sans budget (le test a remplacé le plan)", () => {
    const c = code("src/components/training/CalendarView.tsx");
    assert.match(c, /const avisPossible = semaine\.length > 0 && state\.qBudget != null;/); assert.equal((c.match(/<AvisCoach /g) ?? []).length, 2); assert.equal((c.match(/\{avisPossible && <AvisCoach /g) ?? []).length, 2);
    assert.match(c, /return avisPossible \|\| rappel\s/);
  });

  await test("consignes illisibles : le coach ne pose pas de test et laisse le plan en place", async () => {
    const t = tables([]), r = await passe(t, "consignes_kine"); assert.equal(r.processed, false); assert.deepEqual(tests(t), []);
  });

  await test("la règle des écrans (bandeau, Profil, Enregistrer, « Programmer un test ») sur ses propres lectures", async () => {
    const lu = (l: Ligne[], panne?: string) => base(tables(l), panne);
    assert.equal(await testVmaAEviter(lu([]), "u"), false, "témoin : coureur ordinaire");
    for (const [nom, c] of BRIDENT) {
      assert.equal(await testVmaAEviter(lu([kine(c)]), "u"), true, `${nom} : l'écran invite au test`);
      assert.equal(testVmaAEviterDe(...await lecturesSante(lu([kine(c)]), "u"), { course: false }), true, `${nom} : le coureur peut programmer un test`);
    }
    for (const [nom, c] of PERMETTENT) assert.equal(await testVmaAEviter(lu([kine(c)]), "u"), false, `${nom} : le test est caché à tort`);
    assert.equal(await testVmaAEviter(lu([], "consignes_kine"), "u"), true, "consignes illisibles : l'écran invite au test");
    // La plus récente compte : un double enregistrement ne fait pas revenir l'ancienne.
    const ancienne = { ...kine({ sansIntensite: true }), id: "k0", created_at: `${J(-9)}T08:00:00Z` };
    assert.equal(await testVmaAEviter(lu([ancienne, kine({ seancesMaxSemaine: 3 })]), "u"), false);
  });

  await test("le jour du coureur, pas celui de Paris : la consigne vaut encore pour lui le soir de son dernier jour", async () => {
    const l = await lecturesSante(base(tables([kine({ sansIntensite: true, jusquAu: "2026-12-23" })])), "u"), plan = { data: { data: { qBudget: 1 } } };
    for (const [jour, attendu] of [["2026-12-23", true], ["2026-12-24", false]] as const) {
      assert.equal(testVmaAEviterDe(...l, { jour }), attendu, jour); assert.equal(qualiteAEviterDe(l[0], plan, l[2], l[3], l[4], { jour }), attendu, jour);
      assert.equal(modeRemesureDe(l[0], plan, l[2], l[3], l[4], { jour }), attendu ? "plus-tard" : "effort-test", jour);
      assert.equal(effortDurExcluPour(l[0], plan, l[3], l[4], jour, l[2]), attendu, jour);
    }
  });

  await test("« VMA à remesurer » : ni test ni effort soutenu décrit, sans promettre que la fin de la douleur suffira", () => {
    const rien = { data: [] }, etat = { data: { data: {} } }, sain = { active: false }, ligne = (c: Ligne) => ({ data: [{ data: { ...CONSIGNE, ...c } }] });
    assert.equal(modeRemesureDe(rien, etat, undefined, sain, rien), "effort-test", "témoin");
    for (const [nom, c] of BRIDENT) assert.equal(modeRemesureDe(rien, etat, undefined, sain, ligne(c)), "plus-tard", nom);
    for (const [nom, c] of PERMETTENT) assert.equal(modeRemesureDe(rien, etat, undefined, sain, ligne(c)), "effort-test", nom);
    assert.equal(modeRemesureDe(rien, etat, undefined, sain, { data: null, error: { message: "panne" } }), "plus-tard");
    const m = { medecin: false, douleurActive: false, marcheCourse: false, reprise: false, testPropose: false };
    assert.equal(modeRemesure({ ...m, kine: true, douleurActive: true }), "plus-tard"); assert.equal(modeRemesure({ ...m, kine: true, medecin: true }), "medecin"); assert.equal(modeRemesure({ ...m, kine: false, douleurActive: true }), "douleur");
  });

  await test("le dossier du coach (IA) et le motif du plan : le test n'est ni recommandé ni annoncé sous consigne", async () => {
    const ctx = (l: Ligne[], baselines: Ligne[] = []) => buildAthleteContext(base({ ...tables(l), performance_baselines: baselines }), "u", {});
    const course = { ...seances[0], id: "c", date: J(-4), type: "race", duration_seconds: 2520, avg_hr: 174, max_hr: 188 };
    const avec = async (l: Ligne[]) => buildAthleteContext(base({ ...tables(l), workouts: [...seances.filter((x) => x.date !== J(-4)), course] }), "u", {});
    assert.match((await avec([])).text, /recommande-lui un test VMA/, "témoin : sans consigne, le test est recommandé");
    for (const [nom, c] of BRIDENT) { const x = await avec([kine(c)]); assert.ok(testVmaAttendLeKine(x), nom); assert.doesNotMatch(x.text, /recommande-lui un test VMA/, nom); }
    for (const [nom, c] of PERMETTENT) { const x = await avec([kine(c)]); assert.ok(!testVmaAttendLeKine(x), nom); assert.match(x.text, /recommande-lui un test VMA/, nom); }
    // Un test périmé : le motif du plan disait « refais un test VMA pour les recaler ».
    const vieux = [{ user_id: "u", vma_kmh: 16, tested_at: J(-200) }], dit = async (l: Ligne[]) => (await ctx(l, vieux)).readiness.reasons.join("\n") + JSON.stringify((await ctx(l, vieux)).readiness.note ?? "");
    const libre = await dit([]), bride = await dit([kine({ sansIntensite: true })]);
    assert.match(libre, /refais un test VMA/, "témoin"); assert.match(bride, /test VMA.*ne règle plus tes allures/, "le test périmé n'est plus dit"); assert.doesNotMatch(bride, /refais un test VMA/);
    // VMA à remesurer après une douleur passée : le motif affiché ne décrit ni test ni effort à 85 %.
    const passee = { user_id: "u", type: "pain_report", created_at: `${J(-3)}T08:00:00Z`, data: { zone: "Genou gauche", level: 5, date: J(-3), etat: "resolu" } };
    const remesure = async (l: Ligne[]) => (await ctx([passee, ...l])).readiness.reasons.find((r) => /VMA à remesurer/.test(r)) ?? "";
    assert.match(await remesure([]), /ou un test VMA, la remesurera/, "témoin : VMA à remesurer");
    for (const [nom, c] of BRIDENT) { const r = await remesure([kine(c)]); assert.match(r, /dès que ton plan le permettra/, nom); assert.doesNotMatch(r, /effort soutenu|test VMA/, nom); }
  });

  await test("chaque écran passe les consignes et le jour du coureur à la règle commune", () => {
    const tdb = code("src/app/dashboard/page.tsx"), profil = code("src/app/dashboard/profile/page.tsx"), route = code("src/app/api/vma/programmer/route.ts"), enr = code("src/app/dashboard/ghost-runner/page.tsx"), fiches = code("src/lib/indicateurs/donnees.ts");
    assert.match(tdb, /const sansTestVma = testVmaAEviterDe\([^;]*douleurRes, consignesRes, \{ jour: streakToday \}\);/); assert.match(tdb, /modeRemesureDe\([^;]*douleurRes, consignesRes, \{ jour: streakToday \}\), effortDurExclu\)/);
    assert.match(tdb, /<TestVmaBanner measured=\{[^}]*\|\| sansTestVma\}/);
    assert.match(profil, /const testVmaExclu = testVmaAEviterDe\(\.\.\.lectSante, \{ jour \}\);/); assert.match(profil, /testVmaAEviterDe\(\.\.\.lectSante, \{ course: false, jour \}\)/); assert.match(profil, /modeRemesureDe\(\.\.\.lectSante, \{ jour \}\)/);
    assert.match(profil, /if \(lectSante\[4\]\.error\) await signalerLectures\(/, "Profil : consignes illisibles, échec muet");
    assert.match(enr, /const jourCoureur = aujourdhui\(fuseauOuDefaut\([^;]*pacevo_tz/); assert.match(enr, /testVmaAEviter\(supabase, user!\.id, jourCoureur\)/, "Enregistrer lit la consigne au jour de Paris");
    assert.match(route, /testVmaAEviterDe\(\.\.\.l, \{ course: false, jour: demandeLe \}\)/);
    assert.match(fiches, /testVmaAEviterDe\(\.\.\.lectSante, \{ jour: aujourdhui \}\)/); assert.match(fiches, /qualiteAEviterDe\(\.\.\.lectSante, \{ jour: aujourdhui \}\)/);
  });

  console.log(`\n${passed} tests passés${fails.length ? `, ${fails.length} en échec : ${fails.join(" ; ")}` : ""}`);
  if (fails.length) process.exit(1);
})();
