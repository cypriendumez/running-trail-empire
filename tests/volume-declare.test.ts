/**
 * LE DÉPART DÉCLARÉ À L'INSCRIPTION (26/12/2026) : « Combien de km cours-tu par semaine en ce moment ? »
 *
 * Garmin et Polar ne donnent aucune séance d'avant la liaison : un coureur à 60 km par semaine recevait un plan de 15 à 20 km.
 * Le vrai coach tourne ici : le déclaré comble les jours d'avant la première séance vue, puis s'efface sans trou ni saut.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { buildAthleteContext } from "../src/lib/ai/coachContext";
import { buildWeekPlan } from "../src/lib/ai/autoPlan";
import { kmPrevu } from "../src/lib/coach/prevuRealise";
import { tresLongueCourseRecente } from "../src/lib/coach/apresCourse";
import { computeQualityBudget } from "../src/lib/coach/qualityBudget";
import { testVmaAttendLaReprise } from "../src/lib/health/testVmaAEviter";
import { courseAPart, courseARecuperer, longueDiteARecuperer, COURSE_LONGUE_T, DEPART_DECLARE_T, DEPART_PROUVE_T, REMONTEE_T, RIEN_RECU_T, departDeclare, kmDeclares, niveauMontre, oublierAvant, plancherDeclare, remonteeDeclaree, attendLesPremieresSeances, PREMIERES_SEANCES_T, semainesSansDure, volumeDeclare } from "../src/lib/coach/volumeDeclare";
import { kmAEnregistrer, kmDemandes, kmSaisis, type Reponses } from "../src/lib/onboarding/reprise";
import { TYPE_APTITUDE } from "../src/lib/health/aptitude";
import { ligneCsv, lireCsvGarmin } from "../src/lib/garmin/csv";
import { instantDuJour } from "../src/lib/time/fuseau";

let ok = 0, ko = 0;
async function test(nom: string, f: () => Promise<void> | void) {
  try { await f(); ok++; console.log(`  ✓ ${nom}`); } catch (e) { ko++; console.error(`  ✗ ${nom}\n    ${(e as Error).message}`); }
}
const VraieDate = Date;
let T0 = VraieDate.parse("2026-12-22T10:00:00Z");
globalThis.Date = class extends VraieDate {
  constructor(...a: unknown[]) { super(...((a.length ? a : [T0]) as [number])); }
  static now() { return T0; }
} as unknown as DateConstructor;
type Ligne = Record<string, unknown>;
/** Une colonne absente de la table fait échouer TOUTE la requête, comme PostgREST. */
const COLONNES_WORKOUTS = new Set("id,date,type,sport,distance_km,duration_seconds,elevation_gain_m,avg_hr,max_hr,training_effect,tss,weather_temp_c,gap_min_km,hr_zone_seconds,intensity_pct,avg_cadence_spm,avg_power_watts,vertical_oscillation_cm,ground_contact_ms,stride_length_m,vertical_ratio_pct,cardiac_decoupling,hrr_bpm,elevation_loss_m".split(","));

/** `panne` : la requête de l'historique long échoue ; celle des 60 séances répond. */
function fauxClient(tables: Record<string, Ligne[]>, panne = false) {
  const from = (table: string) => {
    let lignes = [...(tables[table] ?? [])], cols: string[] | null = null, max = 1000;
    const rendre = () => lignes.slice(0, max).map((l) => (cols ? Object.fromEntries(cols.flatMap((c) => { const m = c.match(/^(\w+):data->>?(\w+)$/); return m ? [[m[1], (l.data as Ligne | undefined)?.[m[2]]]] : c in l ? [[c, l[c]]] : []; })) : l));
    const q: Record<string, unknown> = {};
    for (const m of ["lte", "lt", "gt", "or", "neq", "is", "ilike", "insert", "upsert"]) q[m] = () => q;
    q.in = (c: string, v: unknown[]) => { if (c === "data->>date") lignes = lignes.filter((l) => v.includes((l.data as Ligne | undefined)?.date)); return q; };
    q.not = (c: string) => { lignes = lignes.filter((l) => l[c] != null); return q; };
    q.eq = (c: string, v: unknown) => { lignes = lignes.filter((l) => !(c in l) || l[c] === v); return q; };
    q.gte = (c: string, v: string) => { if (c === "date") lignes = lignes.filter((l) => String(l.date) >= v); return q; };
    q.order = (c: string, o?: { ascending?: boolean }) => { const s = o?.ascending ? 1 : -1; lignes.sort((a, b) => s * String(a[c] ?? "").localeCompare(String(b[c] ?? ""))); return q; };
    q.limit = (n: number) => { max = Math.min(1000, n); return q; };
    q.select = (c = "*") => { cols = String(c).trim() === "*" ? null : String(c).split(",").map((x) => x.trim()); return q; };
    q.single = () => { const l = rendre(); return Promise.resolve({ data: l[0] ?? null, error: l[0] ? null : { code: "PGRST116" } }); };
    q.maybeSingle = () => Promise.resolve({ data: rendre()[0] ?? null, error: null });
    q.then = (oui: (v: unknown) => unknown, non: (e: unknown) => unknown) =>
      Promise.resolve(table === "workouts" && cols?.some((c) => !COLONNES_WORKOUTS.has(c))
        ? { data: null, error: { code: "42703", message: `colonne inconnue : ${cols}` } } : panne && table === "workouts" && max === 1000 && cols?.join() === "date,sport,distance_km,type,duration_seconds,tss"
        ? { data: null, error: { code: "57014", message: "délai dépassé" } } : { data: rendre(), error: null }).then(oui, non);
    return q;
  };
  return { from } as never;
}


const plusJ = (j: string, n: number) => { const d = new VraieDate(`${j}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
/** Inscrit ce jour-là : sept départs de suite, pour qu'aucun résultat ne tienne à un jour de la semaine. */
const DEPARTS = Array.from({ length: 7 }, (_, n) => plusJ("2026-11-30", n));
const sortie = (date: string, km: number): Ligne => ({ id: `s${date}`, date, type: "easy", sport: "run", distance_km: km, duration_seconds: Math.round(km * 330), avg_hr: 135, max_hr: 160, tss: Math.round(km * 5) });
/** [jours après l'inscription, km] */
type Cas = { /** [jour, km] lus dans un fichier Garmin */ fichier?: [number, number][]; inscrit: string; jour?: number; km?: number | null; courses?: [number, number][]; profil?: Ligne; course?: { dans: number; km: number }; notifs?: (jour: string) => Ligne[]; gratuit?: boolean; vma?: boolean; /** jour du test, compté de l'inscription */ testLe?: number; /** jours avec une sortie à vélo */ velo?: number[] };
/** Les courses d'un fichier Garmin Connect, écrites en CSV puis lues par le vrai lecteur : ni charge ni dénivelé, comme en base. */
function duFichier(c: Cas): Ligne[] {
  if (!c.fichier?.length) return [];
  const p = (n: number) => String(n).padStart(2, "0");
  const csv = ["Type d'activité,Date,Favori,Titre,Distance,Calories,Durée,Fréquence cardiaque moyenne,Fréquence cardiaque maximale", ...c.fichier.map(([j, k]) => { const s = Math.round(k * 330);
    return `Course à pied,${plusJ(c.inscrit, j)} 08:00:00,false,"Sortie",${k.toFixed(2)},500,${p(Math.floor(s / 3600))}:${p(Math.floor(s / 60) % 60)}:${p(s % 60)},135,160`; })].join("\n");
  const lu = lireCsvGarmin(csv, { aujourdhui: plusJ(c.inscrit, c.jour ?? 0) });
  assert.ok(lu.ok && lu.courses.length === c.fichier.length, "le fichier de l'essai ne se lit pas");
  return lu.courses.map((x, n) => ({ id: `f${n}`, training_effect: null, tss: null, ...ligneCsv(x, "u") }));
}
async function plan(c: Cas) {
  const jour = plusJ(c.inscrit, c.jour ?? 0), avant = T0;
  T0 = VraieDate.parse(`${jour}T05:00:00Z`);
  try {
    const ctx = await buildAthleteContext(fauxClient({
      profiles: [{ id: "u", preferred_language: "fr", age: 32, running_years: 4, available_days: [0, 1, 2, 3, 4, 5, 6], health_conditions: [], injury_zones: [], health_declared: true, peut_courir_30min: true,
        target_weekly_km: null, days_per_week: 5, ...(c.km === undefined ? {} : { km_semaine_declare: c.km, km_semaine_declare_le: c.inscrit }), ...c.profil }],
      performance_baselines: c.vma === false ? [] : [{ vma_kmh: 16, max_hr: 190, tested_at: c.testLe == null ? jour : plusJ(c.inscrit, c.testLe) }],
      notifications: [...(c.notifs?.(jour) ?? []), ...(c.course ? [{ user_id: "u", type: "race_objective", created_at: `${plusJ(c.inscrit, -1)}T12:00:00Z`, data: { race: "Course", raceDate: plusJ(jour, c.course.dans), distanceKm: c.course.km, targetSeconds: c.course.km * 300, targetTime: "" } }] : [])],
      hrv_data: [], sleep_data: [], shoes: [], weight_logs: [], workouts: [...(c.courses ?? []).map(([j, k]) => sortie(plusJ(c.inscrit, j), k)), ...(c.velo ?? []).map((j) => ({ ...sortie(plusJ(c.inscrit, j), 25), id: `v${j}`, sport: "bike" })), ...duFichier(c)],
    }), "u", c.gratuit ? { objectifSeul: true } : {});
    const semaine = buildWeekPlan(ctx, instantDuJour(jour));
    return { ctx, semaine, km: ctx.volume.targetKm, longue: ctx.volume.longRunKm, dures: semaine.filter((s) => /VMA|Seuil|Sp[ée]c|Fraction|Côtes/i.test(s.type)).length };
  } finally { T0 = avant; }
}
/** Les kilomètres que la semaine pose vraiment : viser 48 et n'en écrire que 20 ne servirait à rien. */
const poses = (s: unknown[]) => Math.round(s.reduce<number>((t, x) => t + (kmPrevu(x as never) ?? 0), 0));
/** Ce qu'il court en suivant la séance. ⚠️ Un footing de récupération est écrit en MINUTES, sans étiquette « N km » : compté zéro, le coureur du test
 *  ne le courait jamais, et « il retrouve son volume » ne prouvait rien (visa refusé, 26/12/2026). 6,2 min/km : hypothèse de test. */
const kmCourus = (s: unknown): number => {
  const x = s as { title?: string; type?: string; detail?: string }, km = kmPrevu(s as never); if (km) return km;
  if (/VMA|Seuil|Sp[ée]c|C[ôo]tes/i.test(String(x.type))) return 9;
  if (/Repos|Renfo/i.test(String(x.type)) || !/footing|endurance|course|sortie/i.test(`${x.title} ${x.type}`)) return 0;
  return [...String(x.detail).replace(/[^.]*Ou repos.*/, "").matchAll(/(\d+) min/g)].reduce((t, m) => t + Number(m[1]), 0) / 6.2;
};
const VOIR = !!process.env.VOIR;
const entre = (v: number, a: number, b: number, quoi: string) => { if (VOIR) console.log("     ", quoi, v); assert.ok(v >= a && v <= b, `${quoi} : ${v}, attendu entre ${a} et ${b}`); };
/** Semaine de cinq sorties : ce qu'il court vraiment, `total` km par semaine, à partir du lendemain de l'inscription. */
const semaineDe = (total: number, jours: number): [number, number][] => Array.from({ length: jours }, (_, j) => j + 1).filter((j) => ![3, 6].includes(j % 7)).map((j) => [j, total / 5]);

async function main() {
  await test("le nombre déclaré : zéro est une réponse, le vide et l'absurde n'en sont pas", () => {
    assert.deepEqual([kmDeclares(0), kmDeclares("60"), kmDeclares(200)], [0, 60, 200]);
    for (const v of [null, undefined, "", " ", -1, 201, 12.5, "abc"]) assert.equal(kmDeclares(v), null, String(v));
  });
  await test("le départ : 80 % du déclaré, plafonné par les sorties et l'ancienneté", () => {
    const d = (km: number, sorties = 5, annees: number | null = 4, prudent = false) => Math.round(departDeclare({ km, sorties, annees, prudent }));
    assert.deepEqual([d(60), d(60, 5, 0), d(60, 5, null), d(60, 3), d(200, 7, 12), d(8), d(0), d(16), d(60, 5, 4, true), d(8, 5, 4, true)], [48, 20, 20, 29, 67, 8, 8, 15, 15, 8]);
  });
  await test("aucune séance reçue : le plan part du déclaré, sans séance dure, puis l'oublie au bout de deux semaines", async () => {
    for (const inscrit of DEPARTS) {
      for (const jour of [0, 7, 14]) { const p = await plan({ inscrit, jour, km: 60 }); if (!p.ctx.cycle.deload) entre(p.km, 47, 49, `J${jour}`); if (!p.ctx.cycle.deload) entre(p.longue, 10, 12, `longue J${jour}`); assert.equal(p.dures, 0); if (!p.ctx.cycle.deload) entre(poses(p.semaine), 36, 50, `km posés J${jour}`); }
      const p = await plan({ inscrit, jour: 15, km: 60 }); entre(p.km, 12, 15, "J15");
    }
  });
  await test("la première petite séance ne fait pas s'effondrer la semaine", async () => {
    for (const inscrit of DEPARTS) { const p = await plan({ inscrit, jour: 1, km: 60, courses: [[0, 3]] }); if (p.ctx.cycle.deload) continue; entre(p.km, 42, 48, "J1 après 3 km"); entre(p.longue, 10, 13, "longue"); assert.equal(p.dures, 0); }
  });
  await test("il court ce que le plan demande : ni trou ni bond pendant quatre semaines", async () => {
    for (const inscrit of DEPARTS) for (let jour = 1; jour <= 30; jour++) { const p = await plan({ inscrit, jour, km: 60, courses: semaineDe(48, jour - 1) }); if (!p.ctx.cycle.deload) entre(p.km, 43, 54, `départ ${inscrit}, J${jour}`); }
  });
  await test("il avait surestimé : 20 km par semaine en vrai, le plan redescend tout seul", async () => {
    for (const inscrit of DEPARTS) {
      const p7 = await plan({ inscrit, jour: 8, km: 60, courses: semaineDe(20, 7) }); if (!p7.ctx.cycle.deload) entre(p7.km, 24, 32, "J8");
      const p16 = await plan({ inscrit, jour: 17, km: 60, courses: semaineDe(20, 16) }); if (!p16.ctx.cycle.deload) entre(p16.km, 18, 28, "J17");
    }
  });
  await test("une séance puis une semaine sans rien : jamais un plan à 1 km", async () => {
    for (const inscrit of DEPARTS) { const p = await plan({ inscrit, jour: 8, km: 60, courses: [[0, 3]] }); entre(p.km, 13, 24, "J8"); }
  });
  await test("petit volume déclaré : 8 km ne deviennent pas 15, avec ou sans course prévue", async () => {
    for (const inscrit of DEPARTS) for (const course of [undefined, { dans: 80, km: 10 }]) { const p = await plan({ inscrit, km: 8, profil: { days_per_week: 2 }, course }); entre(p.km, 6, 9, "8 km"); }
    const pl = (depart: number, semainesCourues: number, h = 0, couru = [15, 15, 15, 15]) => plancherDeclare(15, { depart, vise: depart, prudent: false, semainesCourues }, h, { semainesKm: couru, ordinaire: 8 });
    assert.deepEqual([plancherDeclare(15, null, 0, { semainesKm: [], ordinaire: 8 }), pl(8, 0), pl(8, 4), pl(8, 6), pl(8, 30), pl(8, 0, 11), pl(48, 0)], [15, 8, 8, 10, 15, 12, 15]);
  });
  await test("zéro kilomètre : petit départ, et ni test à fond ni séance dure avant six jours de course sur quatre semaines", async () => {
    const p = await plan({ inscrit: DEPARTS[0], km: 0, vma: false }); entre(p.km, 6, 8, "0 km"); assert.equal(p.ctx.testVmaApresPremieresSeances, true);
    const q = await plan({ inscrit: DEPARTS[0], jour: 9, km: 0, vma: false, courses: [[1, 2], [3, 2], [5, 2], [7, 3]] }); assert.equal(q.ctx.testVmaApresPremieresSeances, true, "quatre sorties en huit jours : trop tôt");
    assert.equal((await plan({ inscrit: DEPARTS[0], km: 60, vma: false })).ctx.testVmaApresPremieresSeances, false);
    // Jours de course comptés à rebours d'aujourd'hui. Six au moins, dans les 56 derniers jours, le premier il y a 28 jours ou plus.
    const J = "2027-03-01", il = (n: number) => plusJ(J, -n);
    const attend = (il_y_a: number[], o: { km?: unknown; declareLe?: unknown; testLe?: unknown } = {}) => attendLesPremieresSeances({ km: 0, declareLe: il(100), testLe: null, courses: il_y_a.map((n) => ({ date: il(n) })), aujourdhui: J, ...o });
    assert.deepEqual([attend([27, 24, 20, 13, 10, 3]), attend([28, 24, 20, 13, 10, 3])], [true, false], "27 jours, puis 28");
    assert.deepEqual([attend([40, 30, 20, 17, 6]), attend([40, 30, 20, 17, 6, 0])], [true, false], "cinq jours, puis six");
    assert.equal(attend([30, 30, 20, 20, 10, 10]), true, "six sorties sur trois jours");
    assert.deepEqual([attend([57, 42, 35, 28, 21, 14]), attend([56, 42, 35, 28, 21, 14])], [true, false], "la fenêtre de 56 jours");
    assert.equal(attend([28, 24, 20, 13, 10, -2]), true, "une sortie datée de demain ne compte pas");
    assert.deepEqual([null, "", 1, 15, 60].map((km) => attend([], { km })), [false, false, false, false, false], "les autres réponses ne changent rien");
    // Un test passé au moins 28 jours après la réponse éteint la règle ; avant, le jour même, demain, ou sans date de réponse : non.
    assert.deepEqual([110, 100, 73, 72, 0, -1].map((n) => attend([], { testLe: `${il(n)}T09:00:00Z` })), [true, true, true, false, false, true], "la date du test");
    assert.deepEqual([null, "hier"].map((declareLe) => attend([], { declareLe, testLe: il(10) })), [true, true], "réponse sans date");
    // Dans le vrai coach : trois sorties par semaine, avec ou sans course isolée d'avant l'inscription, puis un passé déjà visible.
    const trois = (jour: number) => Array.from({ length: jour }, (_, j) => j).filter((j) => [1, 3, 5].includes(j % 7)).map((j) => [j, 3] as [number, number]);
    for (const avant of [[], [[-40, 8]]] as [number, number][][]) for (const [jour, attendu] of [[16, true], [28, true], [30, false]] as [number, boolean][])
      assert.equal((await plan({ inscrit: DEPARTS[0], jour, km: 0, vma: false, courses: [...avant, ...trois(jour)] })).ctx.testVmaApresPremieresSeances, attendu, `J${jour}, avant ${JSON.stringify(avant)}`);
    assert.equal((await plan({ inscrit: DEPARTS[0], km: 0, vma: false, courses: Array.from({ length: 25 }, (_, n) => [-2 * n - 1, 4] as [number, number]) })).ctx.testVmaApresPremieresSeances, false, "trois par semaine déjà visibles");
    // Une sortie par semaine, une ratée sur sept : le test vient quand même.
    const une = (jour: number) => Array.from({ length: jour }, (_, j) => j).filter((j) => j % 7 === 0 && j % 49 !== 14).map((j) => [j, 3] as [number, number]);
    for (const [jour, attendu] of [[42, true], [43, false]] as [number, boolean][]) assert.equal((await plan({ inscrit: DEPARTS[0], jour, km: 0, vma: false, courses: une(jour) })).ctx.testVmaApresPremieresSeances, attendu, `une par semaine, J${jour}`);
    // Il ne commence qu'un mois, ou 200 jours, après l'inscription : ni date de fin, ni séance dure pendant que le test attend.
    for (const debut of [30, 200]) {
      const tard = (n: number, o: Partial<Cas> = {}) => plan({ inscrit: DEPARTS[0], jour: debut + n, km: 0, testLe: -10, courses: Array.from({ length: n }, (_, j) => j).filter((j) => [0, 2, 4, 6].includes(j % 7)).map((j) => [debut + j, 10] as [number, number]), ...o }); // 40 km par semaine : à petit volume, le coach ne pose rien de dur à personne
      const tot = await tard(20), pret = await tard(30), sans = await tard(20, { km: undefined }), dit = (x: Awaited<ReturnType<typeof plan>>, m: string) => JSON.stringify(x.ctx.readiness.reasonsAll).includes(m);
      assert.deepEqual([tot.ctx.testVmaApresPremieresSeances, tot.ctx.weekPlan.qBudget, tot.ctx.weekPlan.recup?.budgetSans ?? 0], [true, 0, 0], `début J${debut}, vingt jours après`);
      assert.ok(sans.ctx.weekPlan.qBudget > 0, "témoin : sans déclaration, le budget est ouvert"); assert.ok(pret.ctx.weekPlan.qBudget > 0 && !pret.ctx.testVmaApresPremieresSeances, `début J${debut}, trente jours après`);
      assert.ok(dit(tot, PREMIERES_SEANCES_T.fr) && !dit(tot, REMONTEE_T.fr), "le motif parle d'un souci de santé, ou se tait"); assert.ok(!dit(pret, PREMIERES_SEANCES_T.fr) && !dit(sans, PREMIERES_SEANCES_T.fr));
      // Test passé quatre semaines après sa réponse : plus rien n'attend, même sans course récente.
      if (debut === 30) assert.equal((await tard(20, { testLe: 28 })).ctx.testVmaApresPremieresSeances, false);
    }
    // La sortie longue et la feuille de route disent la même chose que le motif : ni fin accélérée, ni « semaine prochaine : Seuil ».
    const gros = (km: number | null | undefined, n: number) => plan({ inscrit: DEPARTS[0], jour: 30 + n, km, testLe: -10, course: { dans: 70, km: 21.1 }, courses: Array.from({ length: n }, (_, j) => j).filter((j) => j % 7 < 5).map((j) => [30 + j, 13] as [number, number]) });
    const vite = (x: Awaited<ReturnType<typeof plan>>) => x.semaine.some((s) => /longue/i.test(s.type) && (s.tags ?? []).some((e) => /Progressif|Spécifique/.test(e)));
    for (const n of [20, 26]) {
      const zero = await gros(0, n), temoin = await gros(undefined, n);
      assert.equal(zero.ctx.weekPlan.sansDure, true); assert.equal(vite(zero), false, `J${n} : la sortie longue finit vite`); assert.equal(vite(temoin), true, "témoin : la fin accélérée existe sans déclaration");
      assert.deepEqual(zero.ctx.macroPlan.slice(0, 2).map((m) => m.quality), [[], []], `J${n} : la feuille de route annonce une séance dure`); assert.ok(zero.ctx.macroPlan[2].quality.length > 0, "la suite de la préparation reste annoncée"); assert.ok(temoin.ctx.macroPlan[1].quality.length > 0);
    }
    assert.deepEqual([[], [0], [6], [7], [13], [14], [27], [60]].map((l) => semainesSansDure(l.map((x) => ({ date: il(x) })), J)), [4, 4, 4, 3, 3, 2, 2, 4]);
    // Les footings non plus : ni lignes droites, ni dernier tiers plus rapide. Tout revient une fois la règle levée, à kilomètres égaux.
    const vifs = (x: Awaited<ReturnType<typeof plan>>) => x.semaine.filter((s) => /Footing progressif|lignes droites/i.test(s.title)).length;
    const cinq = (km: number | undefined, jour: number) => plan({ inscrit: DEPARTS[0], jour, km, testLe: -10, courses: Array.from({ length: jour }, (_, j) => j).filter((j) => j % 7 < 5).map((j) => [j, 8] as [number, number]) });
    for (const km of [0, 25, 60]) { const x = await cinq(km, 20); assert.equal(x.ctx.weekPlan.sansDure, true); assert.equal(vifs(x), 0, `${km} km, J20 : ${x.semaine.map((s) => s.title)}`); }
    assert.ok(vifs(await cinq(60, 30)) > 0, "ils reviennent"); assert.ok(vifs(await cinq(undefined, 20)) > 0, "témoin sans déclaration");
    const coach = readFileSync("src/lib/ai/autoCoach.ts", "utf8"), calendrier = readFileSync("src/components/training/CalendarView.tsx", "utf8");
    assert.match(coach, /lignesRetireesParDouleur\(footings\.length,[^;]*effortMax: [^\n]*ctx\.weekPlan\.sansDure,/, "l'écran Santé attribue à la douleur ce que cette règle retire");
    // La phrase « dès que la fatigue redescend » se tait : l'état le dit au calendrier, et s'efface avec le plan.
    assert.match(coach, /\.\.\.\(ctx\.weekPlan\.sansDure \? \{ sansDure: true \} : \{\}\)/); assert.match(coach, /DU_PLAN_EFFACE = \[[^\]]*"sansDure"/);
    assert.match(calendrier, /suiteObjectif = hasObjective && !\(noQuality && state\.sansDure\);/); assert.match(calendrier, /\{suiteObjectif && <p[^>]*>\{t\(noQuality \? "cal\.why\.noQualityTail"/);
    // Souci de santé au départ, fini depuis : pas de test à fond tant que le volume remonte. Sans souci de santé, 60 km : libre.
    for (const jour of [0, 3, 10, 20]) assert.equal((await plan({ inscrit: DEPARTS[0], jour, km: 60, vma: false, courses: Array.from({ length: jour }, (_, j) => j).filter((j) => j % 2 === 0).map((j) => [j, 4] as [number, number]), profil: { km_semaine_prudent_le: DEPARTS[0] } })).ctx.testVmaApresPremieresSeances, true, `après un souci de santé, J${jour}`);
    // À 8 km déclarés, il n'a rien à remonter : c'est le départ prudent lui-même qui retient le test.
    for (const prudent of [true, false]) assert.equal((await plan({ inscrit: DEPARTS[0], jour: 3, km: 8, vma: false, courses: [[1, 3]], profil: prudent ? { km_semaine_prudent_le: DEPARTS[0] } : {} })).ctx.testVmaApresPremieresSeances, prudent, `8 km, souci de santé : ${prudent}`);
    // Et sans une seule sortie : la déclaration expire à quatorze jours, pas la prudence. Elle se lève quatre semaines après la première course.
    const mal = (jour: string): Ligne[] => [{ id: "d", user_id: "u", type: "pain_report", created_at: `${DEPARTS[0]}T08:00:00Z`, data: { zone: "genou", level: 4, date: DEPARTS[0], ...(jour >= plusJ(DEPARTS[0], 3) ? { etat: "resolu", majA: plusJ(DEPARTS[0], 3) } : {}) } }];
    const depuis30 = (jour: number) => Array.from({ length: Math.max(0, jour - 30) }, (_, j) => j).filter((j) => j % 2 === 0).map((j) => [30 + j, 3] as [number, number]);
    for (const km of [8, 16]) for (const [jour, attendu] of [[15, true], [20, true], [29, true], [45, true], [90, false]] as [number, boolean][])
      assert.equal((await plan({ inscrit: DEPARTS[0], jour, km, vma: false, notifs: mal, courses: depuis30(jour) })).ctx.testVmaApresPremieresSeances, attendu, `${km} km, douleur de trois jours, J${jour}`);
    // Zéro km, douleur passée, aucune sortie : la phrase du départ explique encore l'absence de séance dure (@HeadCoach, 27/12/2026).
    for (const jour of [20, 41]) assert.ok(JSON.stringify((await plan({ inscrit: DEPARTS[0], jour, km: 0, testLe: -10, notifs: mal })).ctx.readiness.reasonsAll).includes(PREMIERES_SEANCES_T.fr), `0 km, aucune sortie, J${jour} : aucun motif`);
    // Le plan dit la même chose que les écrans : quand le test attend, aucune séance dure (relecture du 27/12/2026 : une séance VMA à J40).
    const depuis15 = (jour: number) => Array.from({ length: jour - 15 }, (_, j) => j).filter((j) => j % 2 === 0).map((j) => [15 + j, 4] as [number, number]);
    for (const km of [8, 16]) { for (const jour of [20, 29, 36, 40]) {
      const x = await plan({ inscrit: DEPARTS[0], jour, km, notifs: mal, courses: depuis15(jour) });
      assert.deepEqual([x.ctx.testVmaApresPremieresSeances, x.ctx.weekPlan.sansDure, x.ctx.weekPlan.qBudget, x.dures], [true, true, 0, 0], `${km} km, sorties depuis J15, J${jour}`);
      assert.ok(JSON.stringify(x.ctx.readiness.reasonsAll).includes(REMONTEE_T.fr), "et le plan dit pourquoi"); }
      const libre = (await plan({ inscrit: DEPARTS[0], jour: 90, km, notifs: mal, courses: depuis15(90) })).ctx; assert.deepEqual([libre.testVmaApresPremieresSeances, !!libre.weekPlan.sansDure], [false, false], `${km} km, J90 : tout est rendu`); }
    assert.equal((await plan({ inscrit: DEPARTS[0], jour: 20, km: 8, vma: false })).ctx.testVmaApresPremieresSeances, false, "témoin sans souci de santé");
    // La prudence écrite au profil n'y reste pas un verrou : à J90, trois sorties par semaine depuis le départ, le test est rendu.
    assert.equal((await plan({ inscrit: DEPARTS[0], jour: 90, km: 60, vma: false, courses: Array.from({ length: 90 }, (_, j) => j).filter((j) => j % 7 % 2 === 0 && j % 7 < 5).map((j) => [j, 5] as [number, number]), profil: { km_semaine_prudent_le: DEPARTS[0] } })).ctx.testVmaApresPremieresSeances, false, "prudence écrite, J90");
    const remonteEncore = await plan({ inscrit: DEPARTS[0], jour: 40, km: 60, vma: false, courses: Array.from({ length: 40 }, (_, j) => j).filter((j) => j % 2 === 0).map((j) => [j, 4] as [number, number]), profil: { km_semaine_prudent_le: DEPARTS[0] } });
    assert.deepEqual([remonteEncore.ctx.weekPlan.sansDure, remonteEncore.ctx.testVmaApresPremieresSeances], [true, true], "la remontée après quatre semaines vues");
    // Un an à trois sorties par semaine, deux mois d'arrêt, reprise depuis dix jours : la phrase dit sur quelle durée on compte.
    const ancien = await plan({ inscrit: DEPARTS[0], jour: 370, km: 0, testLe: -10, courses: Array.from({ length: 370 }, (_, j) => j).filter((j) => [0, 2, 4].includes(j % 7) && (j < 300 || j >= 360)).map((j) => [j, 5] as [number, number]) });
    assert.ok(ancien.ctx.readiness.reasonsAll && JSON.stringify(ancien.ctx.readiness.reasonsAll).includes("six jours de course en huit semaines"));
    // En marche-course ou avis médical attendu, un autre motif parle déjà.
    for (const o of [{ profil: { peut_courir_30min: false } }, { notifs: () => [{ id: "a", user_id: "u", type: TYPE_APTITUDE, created_at: `${DEPARTS[0]}T08:00:00Z`, data: { oui: ["maladieConnue"], date: DEPARTS[0], avisMedecin: null } }] }] as Partial<Cas>[]) assert.ok(!JSON.stringify((await plan({ inscrit: DEPARTS[0], jour: 20, km: 0, testLe: -10, ...o })).ctx.readiness.reasonsAll).includes(PREMIERES_SEANCES_T.fr), JSON.stringify(o));
    const cooper = (x: { ctx: unknown }) => /propose-lui un test simple/.test((x.ctx as { text: string }).text);
    assert.equal(cooper(p), false, "le coach propose un test à fond à qui ne court plus"); assert.equal(cooper(await plan({ inscrit: DEPARTS[0], km: 60, vma: false })), true);
    assert.match(readFileSync("src/lib/ai/autoCoach.ts", "utf8"), /if \(testVmaDu [^\n]*&& !ctx\.testVmaApresPremieresSeances && !fatigueQuiDure && place/);
  });
  await test("aucune marche aux échéances : petit volume, J13 à J30 sans séance, J50 à J64 en courant ce qu'il a dit", async () => {
    for (const inscrit of DEPARTS) for (const km of [0, 8]) for (const jour of [13, 14, 15, 16, 21, 28, 29, 30, 56, 57]) { const p = await plan({ inscrit, jour, km, profil: { days_per_week: 3 } }); entre(p.km, 5, 9, `${km} km, rien vu, J${jour}`); assert.ok(poses(p.semaine) <= 9, `J${jour} : ${poses(p.semaine)} km posés`); }
    for (const inscrit of DEPARTS) { let hier: number | null = null; for (let jour = 50; jour <= 64; jour++) {
      const p = await plan({ inscrit, jour, km: 9, profil: { days_per_week: 3 }, courses: Array.from({ length: jour }, (_, j) => j).filter((j) => [1, 3, 5].includes(j % 7)).map((j) => [j, 3] as [number, number]) });
      if (p.ctx.cycle.deload) { hier = null; continue; }
      if (hier != null) entre(p.km - hier, -2, 1, `9 km fidèles, J${jour}, écart avec la veille`);
      hier = p.km;
    } }
  });
  await test("24 semaines à courir exactement son plan : le petit départ remonte au plancher ordinaire, avec ou sans semi", async () => {
    for (const semi of [false, true]) {
      const courses: [number, number][] = [], cibles: number[] = [];
      for (let s = 0; s < 24; s++) {
        const p = await plan({ inscrit: DEPARTS[0], jour: s * 7, km: 8, profil: { days_per_week: 3 }, courses, course: semi ? { dans: 168 - s * 7, km: 21.1 } : undefined });
        if (!p.ctx.cycle.deload) cibles.push(p.km);
        for (const x of p.semaine) { const n = kmPrevu(x as never) ?? 0; if (n > 0) courses.push([Math.round((VraieDate.parse(`${x.date}T12:00:00Z`) - VraieDate.parse(`${DEPARTS[0]}T12:00:00Z`)) / 86400000), n]); }
      }
      if (VOIR) console.log("     ", semi ? "semi" : "libre", cibles.join());
      assert.ok(cibles[0] <= 9 && Math.max(...cibles) >= 15, `bloqué (${cibles})`);
    }
  });
  await test("peu de vrais km déjà connus : une petite déclaration ne change rien au plan", async () => {
    for (const total of [4, 6, 12, 16]) for (const km of [0, 8]) for (const course of [undefined, { dans: 80, km: 21.1 }]) {
      const courses = Array.from({ length: 56 }, (_, j) => j + 1).filter((j) => [1, 4].includes(j % 7)).map((j) => [-j, total / 2] as [number, number]);
      for (const jour of [0, 20, 60]) { const o = { inscrit: DEPARTS[2], jour, courses, course, profil: { days_per_week: 3 } }; assert.deepEqual((await plan({ ...o, km })).semaine, (await plan(o)).semaine, `${total} km réels, ${km} déclarés, J${jour}`); }
    }
  });
  await test("ancien petit déclarant devenu gros coureur, puis 100 jours d'arrêt : comme s'il n'avait rien déclaré", async () => {
    const courses = Array.from({ length: 300 }, (_, j) => j).filter((j) => [1, 3, 5, 6].includes(j % 7)).map((j) => [j, 11] as [number, number]);
    for (const jour of [300, 330, 400]) { const o = { inscrit: "2026-01-05", jour, courses, profil: { days_per_week: 4 } }; assert.equal((await plan({ ...o, km: 8 })).km, (await plan(o)).km, `J${jour}`); }
  });
  await test("une séance puis plus rien : une petite semaine chaque jour, jamais zéro", async () => {
    for (const inscrit of DEPARTS) for (let jour = 8; jour <= 27; jour++) { const p = await plan({ inscrit, jour, km: 60, courses: [[0, 3]] }); if (!p.ctx.cycle.deload) entre(p.km, 7, 24, `J${jour}`); assert.ok(poses(p.semaine) >= 4, `J${jour} : ${poses(p.semaine)} km posés pour ${p.km} visés`); }
  });
  await test("le profil : pas de champ pour un ancien inscrit, jamais la date du jour", () => {
    const src = readFileSync("src/components/profile/ProfileSettings.tsx", "utf8");
    assert.match(src, /km_semaine_declare_le: profile\?\.km_semaine_declare_le \?\? \(String\(profile\?\.created_at \?\? ""\)\.slice\(0, 10\) \|\| null\) \}/);
    assert.match(src, /FACULTATIFS\.filter\(\(c\) => montrerDepart \|\| !DU_DEPART\.has\(c\.k\)\)/);
    // Une faute de frappe à l'inscription (30 pour 13) se corrige : la plus longue sortie a son champ, avec les bornes de la base.
    assert.match(src, /new Set\(\["km_semaine_declare", "longue_declaree_km"\]\)/); assert.match(src, /\{ k: "longue_declaree_km", l: "f\.longDep", min: 1, max: 100 \}/);
    assert.equal(src.match(/"f\.longDep": "/g)!.length, 5);
    // « 40-45 » dans un champ « nombre » se lit vide : la réponse s'effaçait sous un « Enregistré ». Il se refuse, comme à l'inscription.
    const champ = src.slice(src.indexOf("<input id={`${cid}-${c.k}`}")).slice(0, 200); assert.match(champ, /type="text"/);
    assert.match(src, /k === "km_semaine_declare" \? kmSaisis\(texte\) : k === "longue_declaree_km" \? longueSaisie\(texte\) : nombreSaisi\(texte\)/);
    assert.match(src, /const n = facultatifLu\(c\.k, form\[c\.k\]\);\s*if \(form\[c\.k\]\.trim\(\) && !\(n != null && /); assert.match(src, /\[c\.k\]: lu, /);
  });
  /** Le plan refait chaque matin, il court la séance du jour ; une séance dure, sans distance écrite, compte 9 km. */
  const suivre = async (o: { km?: number; n: number; inscrit: string; passe?: number; semaines: number; profil?: Ligne; notifs?: (jour: string) => Ligne[]; des?: number; avant?: [number, number][] }) => {
    const TYPES = /^(Endurance|Récup|VMA|Seuil|Spécifique|Côtes|Sortie longue)$/, courses: [number, number][] = [...(o.avant ?? [])]; let prudentLe: string | undefined;
    const JOURS: Record<number, number[]> = { 3: [1, 3, 6], 4: [1, 3, 5, 6], 5: [0, 1, 3, 5, 6] };
    if (o.passe) for (let j = -28; j < 0; j++) if (JOURS[o.n].includes((j + 28) % 7)) { const l = Math.min(16, o.passe * 0.3); courses.push([j, (j + 28) % 7 === 6 ? l : (o.passe - l) / (o.n - 1)]); }
    let dures = 0; const vises: number[] = [];
    for (let jour = o.des ?? 0; jour < 7 * o.semaines; jour++) {
      const p = await plan({ notifs: o.notifs, inscrit: o.inscrit, jour, km: o.km, profil: { days_per_week: o.n, km_semaine_prudent_le: prudentLe, ...o.profil }, courses });
      prudentLe = p.ctx.volume.departPrudentAMemoriser ?? prudentLe;
      if (jour < 28) dures += p.dures;
      vises.push(p.km);
      for (const x of p.semaine) if (String(x.date).slice(0, 10) === plusJ(o.inscrit, jour) && TYPES.test(x.type)) courses.push([jour, kmPrevu(x as never) ?? (/VMA|Seuil|Sp|C.tes/.test(x.type) ? 9 : 0)]);
    }
    return { dures, hausse: Math.max(...vises.slice(1).map((v, i) => v - vises[i])), semaine: (k: number) => courses.filter((c) => c[0] >= 7 * k && c[0] < 7 * k + 7).reduce((t, c) => t + c[1], 0), bloc: (de: number) => courses.filter((c) => c[0] >= 7 * de && c[0] < 7 * de + 28).reduce((t, c) => t + c[1], 0) / 4 };
  };
  await test("il court la séance de chaque matin : pas de fonte face à son jumeau au vrai passé, deux mois durant", async () => {
    for (const [km, n] of [[60, 5], [45, 5], [40, 4], [30, 3], [25, 3], [20, 3]]) for (const inscrit of km <= 25 ? DEPARTS : [DEPARTS[0], DEPARTS[2], DEPARTS[4]]) {
      const a = await suivre({ km, n, inscrit, semaines: 8 }), b = await suivre({ n, inscrit, semaines: 8, passe: departDeclare({ km, sorties: n, annees: 4, prudent: false }) });
      for (const de of [0, 4]) entre(Math.round((100 * a.bloc(de)) / b.bloc(de)), 80, 118, `${km} km en ${n} sorties, ${inscrit}, semaines ${de + 1} à ${de + 4}, % du jumeau`);
      assert.equal(a.dures, 0, "séance dure avant quatre semaines vues");
    }
  });
  await test("une douleur qui expire, ou « c'est passé » : le départ ne bondit pas le lendemain", async () => {
    const douleur = (inscrit: string, le: number, passe?: number) => (jour: string): Ligne[] => plusJ(inscrit, le) > jour ? [] : [{ id: "d", user_id: "u", type: "pain_report", created_at: `${plusJ(inscrit, le)}T08:00:00Z`,
      data: { zone: "genou", level: 4, date: plusJ(inscrit, le), ...(passe != null && jour >= plusJ(inscrit, passe) ? { etat: "resolu", majA: plusJ(inscrit, passe) } : {}) } }];
    const kine = (inscrit: string) => (): Ligne[] => [{ id: "k", user_id: "u", type: "consignes_kine", created_at: `${inscrit}T08:00:00Z`, data: { dureeMaxMin: 40, sansIntensite: true, seancesMaxSemaine: null, jusquAu: plusJ(inscrit, 5), majA: inscrit } }];
    const avis = (inscrit: string) => (jour: string): Ligne[] => [{ id: "a", user_id: "u", type: TYPE_APTITUDE, created_at: `${inscrit}T08:00:00Z`, data: { oui: ["maladieConnue"], date: inscrit, avisMedecin: jour >= plusJ(inscrit, 5) ? plusJ(inscrit, 5) : null } }];
    for (const inscrit of DEPARTS) for (const [nom, notifs] of [["expire", douleur(inscrit, -1)], ["passée", douleur(inscrit, -1, 3)], ["kiné", kine(inscrit)], ["médecin", avis(inscrit)]] as const) for (const courses of [[], [[11, 3], [13, 3]]] as [number, number][][])
      for (let jour = 0; jour <= 28; jour++) entre((await plan({ inscrit, jour, km: 60, courses, notifs })).km, 0, 16, `${nom}, ${inscrit}, J${jour}`);
  });
  await test("consigne du kiné retirée, questionnaire corrigé : la prudence écrite au profil tient, et elle s'écrit", async () => {
    const kine = (inscrit: string) => (jour: string): Ligne[] => jour >= plusJ(inscrit, 5) ? [] : [{ id: "k", user_id: "u", type: "consignes_kine", created_at: `${inscrit}T08:00:00Z`, data: { dureeMaxMin: 40, sansIntensite: true, seancesMaxSemaine: null, jusquAu: plusJ(inscrit, 20), majA: inscrit } }];
    const apt = (inscrit: string) => (jour: string): Ligne[] => [{ id: "a", user_id: "u", type: TYPE_APTITUDE, created_at: `${inscrit}T08:00:00Z`, data: { oui: jour >= plusJ(inscrit, 5) ? [] : ["maladieConnue"], date: inscrit, avisMedecin: null } }];
    for (const inscrit of DEPARTS) for (const notifs of [kine(inscrit), apt(inscrit)]) {
      const avant = (await plan({ inscrit, jour: 1, km: 60, notifs })).ctx.volume.departPrudentAMemoriser; assert.equal(avant, inscrit);
      for (const courses of [[], [[1, 5], [3, 5]]] as [number, number][][]) for (const jour of [5, 6, 9, 14]) { const p = await plan({ inscrit, jour, km: 60, notifs, courses, profil: { km_semaine_prudent_le: avant } }); entre(p.km, 0, 17, `retirée, J${jour}`); assert.equal(p.ctx.volume.departPrudentAMemoriser, undefined); }
    }
    // Une autre déclaration ne garde pas la prudence de la précédente ; sans souci de santé, rien ne s'écrit.
    const p = await plan({ inscrit: DEPARTS[0], km: 60, profil: { km_semaine_prudent_le: "2026-01-01" } }); entre(p.km, 47, 49, "nouvelle déclaration"); assert.equal(p.ctx.volume.departPrudentAMemoriser, undefined);
    assert.match(readFileSync("src/lib/ai/autoCoach.ts", "utf8"), /if \(ctx\.volume\.departPrudentAMemoriser\) \{\s*const \{ error: ePrudence \} = await admin\.from\("profiles"\)\.update\(\{ km_semaine_prudent_le: ctx\.volume\.departPrudentAMemoriser \}\)\.eq\("id", userId\);\s*if \(ePrudence\) await journaliserEchecUneFois/);
  });
  await test("un genou douloureux trois jours à l'inscription : le volume remonte, sans bond ni séance dure trop tôt", async () => {
    for (const inscrit of [DEPARTS[0], DEPARTS[3]]) {
      const notifs = (jour: string): Ligne[] => [{ id: "d", user_id: "u", type: "pain_report", created_at: `${plusJ(inscrit, -1)}T08:00:00Z`, data: { zone: "genou", level: 4, date: plusJ(inscrit, -1), ...(jour >= plusJ(inscrit, 3) ? { etat: "resolu", majA: plusJ(inscrit, 3) } : {}) } }];
      const s = await suivre({ km: 60, n: 4, inscrit, semaines: 24, notifs });
      entre(s.bloc(0), 8, 17, "semaines 1 à 4"); if (VOIR) console.log("     ", Array.from({ length: 24 }, (_, k) => Math.round(s.semaine(k))).join(" ")); entre(s.bloc(8), 14, 24, "semaines 9 à 12"); assert.equal(s.dures, 0);
      for (let k = 5; k < 24; k++) entre(s.semaine(k), 0, 1.3 * Math.max(15, ...Array.from({ length: k }, (_, n) => s.semaine(n))), `semaine ${k + 1}`);
    }
    assert.ok(JSON.stringify((await plan({ inscrit: DEPARTS[0], jour: 40, km: 60, courses: semaineDe(15, 39), profil: { km_semaine_prudent_le: DEPARTS[0] } })).ctx).includes(REMONTEE_T.fr));
  });
  await test("la remontée part d'un niveau couru deux fois, jamais d'une seule grosse semaine", () => {
    const r = (semaines: number[], x: object = {}, hausse = 1.1, semaine = { km: 99, toit: 99 }) => remonteeDeclaree(15, { depart: 48, vise: 48, prudent: false, semainesCourues: 4, ...x }, semaines, hausse, semaine);
    assert.equal(remonteeDeclaree(15, null, [20, 20, 20, 20], 1.1, { km: 20, toit: 28 }), 0);
    // La semaine qu'il vient de courir la retient, sauf le petit pas de 6 km, qu'un coureur fragile n'a pas.
    assert.deepEqual([r([40, 40, 40, 6], {}, 1.1, { km: 6, toit: 8.4 }), r([40, 40, 40, 30], {}, 1.1, { km: 30, toit: 42 }), r([40, 40, 40, 6], {}, 1.05, { km: 6, toit: 8 }), r([14, 14, 14, 11], {}, 1.1, { km: 11, toit: 15.4 })], [12, 42, 8, 17]);
    assert.deepEqual([r([14, 14, 0, 0]), r([20, 20, 20, 20]), r([40, 20, 20, 20]), r([60, 60, 0, 0]), r([40, 40, 40, 20]), r([60, 60, 60, 60])], [20, 22, 22, 22, 44, 48]);
    assert.deepEqual([r([20, 20, 20, 20], {}, 1.05), r([20, 20, 0, 0], {}, 1.05), r([20, 20, 20, 20], { vise: 12 }), r([20, 20, 20, 20], { semainesCourues: 26 }), r([])], [21, 0, 0, 0, 6]);
  });
  await test("une semaine presque sans courir : le plan repart comme sans déclaration, ni volume ni séance dure de plus", async () => {
    for (const [km, par] of [[60, [[1, 8], [3, 8], [5, 9]]], [60, [[1, 10], [3, 10], [4, 9], [6, 11]]], [40, [[1, 10], [3, 10], [4, 9], [6, 11]]]] as [number, [number, number][]][]) for (const n of [5, 10]) for (const malade of [[[1, 3], [4, 3]], [[2, 2], [5, 2]]] as [number, number][][]) {
      const o = { inscrit: DEPARTS[0], jour: 7 * n + 7, courses: [...Array.from({ length: n }, (_, s) => par.map(([j, k]) => [7 * s + j, k] as [number, number])).flat(), ...malade.map(([j, k]) => [7 * n + j, k] as [number, number])], profil: { days_per_week: par.length } };
      const a = await plan({ ...o, km }), b = await plan(o); entre(a.km, 0, b.km, `${km} km déclarés, ${n} semaines puis ${JSON.stringify(malade)}, sans déclaration ${b.km}`); assert.equal(a.dures, b.dures);
    }
  });
  await test("une grosse semaine isolée, dès la deuxième : pas un niveau, et le plan suivi ensuite ne monte pas", async () => {
    assert.deepEqual([[20, 20, 60], [60, 20], [44, 44, 37], [30, 30, 30], [20]].map((s) => Math.round(niveauMontre(Array.from({ length: 7 * s.length - 6 }, (_, n) => Array.from({ length: 7 }, (_, j) => s[Math.floor((n + j) / 7)] / 7).reduce((t, k) => t + k, 0))))), [24, 24, 44, 30, 20]);
    // Une grosse semaine à cheval sur deux semaines comptées ne passe pas pour deux semaines moyennes.
    const jours = [...Array(10).fill(20 / 7), ...Array(7).fill(60 / 7), ...Array(7).fill(20 / 7)] as number[];
    assert.equal(Math.round(niveauMontre(Array.from({ length: 18 }, (_, n) => jours.slice(n, n + 7).reduce((t, k) => t + k, 0)))), 24);
    const h5 = (s: number[]) => s.flatMap((km, k) => [0, 1, 2, 4, 5].map((j) => [7 * k + j, km / 5] as [number, number]));
    for (const [s, max] of [[[20, 60], 38], [[20, 20, 60], 38], [[20, 20, 40], 32], [[20, 40, 20], 28], [[20, 20, 20, 60], 38], [[15, 15, 45], 32]] as [number[], number][]) for (const inscrit of DEPARTS) {
      const o = { inscrit, jour: 7 * s.length + 7, courses: [...h5(s), ...h5([...s.map(() => 0), s[0]])] }, a = await plan({ ...o, km: 60 }), b = await plan(o);
      entre(a.km, 0, Math.max(1.3 * b.km, 1.3 * s[0]), `${s} puis ${s[0]}, sans déclaration ${b.km}`);
      const v = await suivre({ km: 60, n: 5, inscrit, semaines: s.length + 4, des: 7 * s.length, avant: h5(s) }); entre(v.bloc(s.length), 0, max, `${s} puis plan suivi, moyenne`);
    }
  });
  await test("une vieille séance isolée n'efface pas ce qu'il a dit ; des semaines qui mènent à l'inscription, si", async () => {
    for (const inscrit of DEPARTS) {
      for (const j of [-100, -60, -56, -40, -30, -28, -27, -20, -8]) entre((await plan({ inscrit, km: 60, courses: [[j, 8]] })).km, 47, 49, `une séance à J${j}`);
      // Un marathon ou un semi récent se récupère : lui compte encore.
      entre((await plan({ inscrit, km: 60, courses: [[-25, 21]] })).km, 0, 30, "21 km à J-25");
      // Depuis l'accord de Cyprien du 27/12/2026, une course non prévue ne baisse plus les kilomètres : le départ reste celui de sa réponse.
      for (const j of [-10, -25]) entre((await plan({ inscrit, km: 60, courses: [[j, 42]] })).km, 36, 48, `42 km à J${j}`);
      entre((await plan({ inscrit, km: 60, courses: [[-90, 8], [-60, 8], [-30, 8]] })).km, 0, 16, "trois semaines d'avant : ses séances parlent");
      entre((await plan({ inscrit, jour: 3, km: 60, courses: [-13, -11, -9, -6, -4, -2].map((j) => [j, 20 / 3] as [number, number]) })).km, 0, 25, "deux semaines à 20 km juste avant");
    }
    // Vieille ou récente, elle ne change RIEN au plan, ni le premier jour ni un mois plus tard : la règle des arrêts y lisait
    // quarante jours sans courir, et 60 km déclarés restaient à 15 km par semaine.
    for (const inscrit of [DEPARTS[1], DEPARTS[4]]) for (const km of [60, 0]) for (const jour of [0, 3, 10, 24]) for (const j of [-100, -40, -24]) {
      const suite = semaineDe(km ? 40 : 8, jour).filter(([x]) => x < jour), o = { inscrit, jour, km, profil: { days_per_week: 5 } };
      assert.deepEqual((await plan({ ...o, courses: [[j, 8], ...suite] })).semaine, (await plan({ ...o, courses: suite })).semaine, `${km} km, séance à J${j}, vu à J${jour}`);
    }
    const seule = await suivre({ km: 60, n: 5, inscrit: DEPARTS[1], semaines: 5, avant: [[-40, 8]] }); entre(seule.bloc(1), 34, 48, "une séance à J-40 puis plan suivi, moyenne d'un mois");
    // Un ou deux footings juste avant l'inscription ne la contredisent pas davantage.
    for (const inscrit of [DEPARTS[0], DEPARTS[3]]) for (const avant of [[[-4, 8]], [[-1, 8]], [[-6, 8], [-3, 8]]] as [number, number][][]) entre((await suivre({ km: 60, n: 5, inscrit, semaines: 4, avant })).bloc(0), 34, 48, `${JSON.stringify(avant)} puis plan suivi, moyenne d'un mois`);
    // Sans déclaration, ou avec un vrai passé, aucune séance n'est oubliée.
    const de = (km: number, ...jours: string[]) => jours.map((date) => ({ date, distance_km: km })), d = de(8, "2026-10-01"), o = { km: 60, declareLe: "2026-12-01" };
    assert.deepEqual([oublierAvant(d, o), oublierAvant(d, { ...o, km: null }), oublierAvant(d, { ...o, declareLe: null }), oublierAvant(d, { ...o, km: 0 }), oublierAvant(de(8, "2026-10-01", "2026-10-03", "2026-10-05"), o), oublierAvant(de(8, "2026-10-01", "2026-10-01", "2026-10-03"), o)], ["2026-12-01", null, null, "2026-12-01", null, "2026-12-01"]);
    assert.equal(oublierAvant(de(8, "2026-11-29", "2026-11-23", "2026-11-17", "2026-10-01"), o), "2026-11-17", "les séances qui mènent à l'inscription comptent toujours");
    assert.deepEqual([oublierAvant(de(20, "2026-10-20"), o), oublierAvant(de(20, "2026-10-19"), o), oublierAvant(de(19.9, "2026-11-20"), o), oublierAvant(de(42, "2026-11-20"), { ...o, km: 15 }), oublierAvant(de(42, "2026-11-20"), { ...o, km: 16 })], [null, "2026-12-01", "2026-12-01", "2026-12-01", null]);
  });
  await test("les courses juste avant la réponse : le plan part du déclaré, mais les faits, la charge et le repos les comptent", async () => {
    // Oubliées partout, 18 km hier et avant-hier donnaient « 0 km cette semaine », « aucune séance enregistrée » et un feu vert (relecture, 26/12/2026).
    for (const inscrit of [DEPARTS[0], DEPARTS[3]]) {
      const o = { inscrit, courses: [[-2, 18], [-1, 18]] as [number, number][] }, a = await plan({ ...o, km: 60 }), b = await plan(o);
      const texte = (x: { ctx: unknown }) => (x.ctx as { text: string }).text, lignes = (x: { ctx: unknown }) => [texte(x).match(/36 km COURUS cette semaine · ~9 km/)?.[0], texte(x).match(/- Repos : [^\n]*/)?.[0], texte(x).match(/- 5 dernières séances : [^\n]*/)?.[0], texte(x).match(/ratio aigu:chronique [\d.,]+/)?.[0]];
      assert.ok(lignes(b).every(Boolean), JSON.stringify(lignes(b))); assert.deepEqual(lignes(a), lignes(b), "les mêmes faits que sans déclaration");
      assert.ok(!texte(a).includes("ATHLÈTE SANS HISTORIQUE")); assert.ok(!JSON.stringify(a.ctx).includes("volume hebdomadaire de 0 km"));
      assert.equal(a.km, 48);
    }
    // 8 km la veille ne font pas un feu rouge : la première semaine se court comme sans cette course.
    for (const inscrit of [DEPARTS[0], DEPARTS[2]]) entre((await suivre({ km: 60, n: 5, inscrit, semaines: 1, avant: [[-1, 8]] })).semaine(0), 40, 48, "8 km la veille, première semaine");
  });
  await test("la sortie longue de la veille et les kilomètres depuis lundi comptent, même oubliés pour le volume", async () => {
    // Un inscrit du mercredi : sorties du lundi et du mardi.
    const mercredi = Array.from({ length: 7 }, (_, n) => plusJ(DEPARTS[0], n)).find((d) => new Date(`${d}T12:00:00Z`).getUTCDay() === 3)!;
    const o = { inscrit: mercredi, courses: [[-2, 14], [-1, 19]] as [number, number][] };
    const lu = (x: { ctx: unknown }) => { const w = (x.ctx as { weekPlan: { longueHier?: unknown; depuisLundi?: unknown } }).weekPlan; return { longueHier: w.longueHier, depuisLundi: w.depuisLundi }; };
    const sans = lu(await plan(o)); assert.equal(sans.longueHier, true); assert.deepEqual(sans.depuisLundi, { sorties: 2, km: 33 });
    for (const km of [12, 30, 60]) assert.deepEqual(lu(await plan({ ...o, km })), sans, `${km} km déclarés`);
  });
  await test("un semi ou un marathon récent : pas de test à fond avant la fin de la récupération, même oublié pour le volume", async () => {
    // Libre une semaine après un marathon à 12 km déclarés (visa refusé, 26/12/2026). Dernier jour d'attente, puis libre.
    for (const inscrit of [DEPARTS[1], DEPARTS[4]]) for (const [j, km, dernier] of [[-7, 42.2, 19], [-15, 42.2, 11], [-10, 21.1, 3], [-15, 21.1, -1], [-10, 8, -1]] as [number, number, number][])
      for (const jour of [0, 3, 4, 11, 12, 19, 20]) assert.equal((await plan({ inscrit, jour, km: 12, vma: false, courses: [[j, km]] })).ctx.testVmaApresPremieresSeances, jour <= dernier, `${km} km à J${j}, vu à J${jour}`);
    const p = await plan({ inscrit: DEPARTS[1], km: 12, vma: false, courses: [[-7, 42.2]] }), seul = await plan({ inscrit: DEPARTS[1], km: 12, vma: false });
    // Ni plus ni moins que sans lui ; le repos et les footings seuls font la récupération.
    assert.equal(p.km, seul.km); assert.equal(p.dures, 0); assert.ok(poses(p.semaine) <= seul.km, `${poses(p.semaine)} km posés`);
    assert.equal((await plan({ inscrit: DEPARTS[1], vma: false, courses: [[-7, 42.2]] })).ctx.testVmaApresPremieresSeances, true, "sans déclaration aussi, depuis l'accord de Cyprien du 26/12/2026");
    assert.equal((await plan({ inscrit: DEPARTS[1], vma: false, courses: [[-28, 42.2]] })).ctx.testVmaApresPremieresSeances, false, "récupéré : plus rien ne le retient");
    assert.equal((await plan({ inscrit: DEPARTS[1], jour: 5, km: 12, vma: false, courses: [[1, 42.2]] })).ctx.testVmaApresPremieresSeances, true, "une course d'après l'inscription aussi");
    assert.equal((await plan({ inscrit: DEPARTS[1], km: 12, vma: false, courses: [[-5, 19]] })).ctx.testVmaApresPremieresSeances, false, "sous 20 km, une sortie d'entraînement");
    assert.equal((await plan({ inscrit: DEPARTS[1], vma: false, courses: [[-7, 42.2]], profil: { km_semaine_declare: null, km_semaine_declare_le: DEPARTS[1] } })).ctx.testVmaApresPremieresSeances, true, "« Je ne sais pas » aussi");
    assert.equal((await plan({ inscrit: DEPARTS[1], jour: 3, km: 12, vma: false, courses: [[0, 42.2]] })).ctx.testVmaApresPremieresSeances, true, "couru le matin de l'inscription");
    // Quatre activités le même jour ne font pas quatre séances.
    assert.equal((await plan({ inscrit: DEPARTS[0], jour: 9, km: 0, vma: false, courses: [[5, 2], [5, 2], [5, 2], [5, 2]] })).ctx.testVmaApresPremieresSeances, true);
  });
  await test("un petit déclaré court ce que son plan annonce, quelle que soit la course d'avant", async () => {
    // Visé 8, couru 22 (visa refusé, 26/12/2026) : ce sont les kilomètres COURUS qui se vérifient.
    for (const inscrit of [DEPARTS[0], DEPARTS[4]]) for (const km of [0, 5]) for (const avant of [[[-27, 8]], [[-24, 8]], [[-26, 8], [-22, 8]], [[-25, 21]]] as [number, number][][])
      entre((await suivre({ km, n: 5, inscrit, semaines: 4, avant, profil: { running_years: 0 } })).bloc(0), 4, 15, `${km} km déclarés, ${JSON.stringify(avant)}, ${inscrit}`);
  });
  await test("une course de moins de 28 jours ne s'efface pas en route : le volume visé ne double pas en une nuit", async () => {
    // Suivi chaque matin. Dix kilomètres au plus : les paliers de la reprise après un arrêt. La borne qui glissait donnait 18 ou 19.
    for (const inscrit of [DEPARTS[0], DEPARTS[3]]) for (const avant of [[[-20, 8]], [[-25, 42]], [[-27, 8]], [[-24, 8], [-31, 8]]] as [number, number][][])
      entre((await suivre({ km: 60, n: 4, inscrit, semaines: 5, avant })).hausse, 0, 10, `${JSON.stringify(avant)}, ${inscrit}, plus forte hausse en un jour`);
  });
  await test("deux semaines courues puis six sans courir : l'arrêt reste un arrêt, ni test à fond ni séance dure à la reprise", async () => {
    const avant = [-55, -54, -52, -50, -48, -47, -45, -44].map((j) => [j, 12] as [number, number]);
    for (const inscrit of [DEPARTS[0], DEPARTS[3]]) for (const km of [undefined, 30, 0]) for (const [jour, suite] of [[0, []], [9, [[1, 4], [3, 4], [5, 4], [7, 4]]]] as [number, [number, number][]][]) {
      const p = await plan({ inscrit, jour, km, vma: false, courses: [...avant, ...suite] });
      assert.ok(testVmaAttendLaReprise(p.ctx.weekPlan), `${km} km déclarés, J${jour} : un test à fond pendant la reprise`); assert.equal(p.dures, 0);
    }
  });
  await test("après deux semaines vues, le motif ne dit plus « en attendant tes vraies séances »", async () => {
    for (const inscrit of DEPARTS) for (const km of [60, 0]) {
      const dit = async (jour: number) => { const t = JSON.stringify((await plan({ inscrit, jour, km, courses: semaineDe(20, jour - 1) })).ctx.readiness.reasonsAll); return [t.includes(DEPART_DECLARE_T.fr(String(km))), t.includes(DEPART_PROUVE_T.fr)]; };
      assert.deepEqual([await dit(5), await dit(14), await dit(16), await dit(27), await dit(31)], [[true, false], [true, false], [false, true], [false, true], [false, false]], `${inscrit} ${km}`);
    }
    assert.equal(new Set(Object.values(DEPART_PROUVE_T)).size, 5);
  });
  await test("douleur, récupération ou reprise d'un arrêt : aucune remontée vers le déclaré", async () => {
    for (const inscrit of DEPARTS) for (const jour of [40, 64, 90]) {
      const notifs = (): Ligne[] => [{ id: "d", user_id: "u", type: "pain_report", created_at: `${plusJ(inscrit, jour - 1)}T08:00:00Z`, data: { zone: "genou", level: 3, date: plusJ(inscrit, jour - 1) } }];
      const o = { inscrit, jour, courses: semaineDe(14, jour - 1), notifs, profil: { days_per_week: 4 } }, a = await plan({ ...o, km: 60 }), b = await plan(o); entre(a.km, 0, b.km + 1, `genou J${jour}, sans déclaration ${b.km}`);
      const p = { inscrit, jour, courses: semaineDe(14, jour - 12), profil: { days_per_week: 4 } }, c = await plan({ ...p, km: 60 }), d = await plan(p); entre(c.km, 0, d.km + 1, `arrêt J${jour}, sans déclaration ${d.km}`);
    }
    for (const inscrit of DEPARTS) for (const jour of [20, 24]) {
      const q = { inscrit, jour, courses: [...semaineDe(14, jour - 1).filter((c) => c[0] !== jour - 2), [jour - 2, 10] as [number, number]], course: { dans: -2, km: 10 }, profil: { days_per_week: 4 } }, e = await plan({ ...q, km: 60 }), f = await plan(q); entre(e.km, 0, f.km + 1, `10 km couru deux jours avant, J${jour}, sans déclaration ${f.km}`);
    }
    // Un mois d'arrêt après une seule semaine, puis deux semaines de reprise : ce sont les règles de la reprise qui décident.
    const h = (km: number, de: number, a: number) => Array.from({ length: a - de }, (_, i) => de + i).filter((j) => ![3, 6].includes(j % 7)).map((j) => [j, km / 5] as [number, number]);
    entre((await plan({ inscrit: DEPARTS[1], jour: 53, km: 60, courses: [...h(20, 0, 7), ...h(12, 37, 53)], profil: { days_per_week: 4 } })).km, 0, 13, "reprise après un mois");
  });
  await test("en surcharge, la remontée ne passe pas devant le frein : ni volume ni séance dure de plus que sans déclaration", async () => {
    const h = (km: number, de: number, a: number) => Array.from({ length: a - de }, (_, i) => de + i).filter((j) => ![3, 6].includes(j % 7)).map((j) => [j, km / 5] as [number, number]);
    let vus = 0;
    for (const inscrit of DEPARTS) for (const [base, haut, jour] of [[5, 42, 68], [5, 42, 75], [10, 48, 73], [10, 42, 73]]) {
      const o = { inscrit, jour, courses: [...h(base, 0, 56), ...h(haut, 56, jour)] }, a = await plan({ ...o, km: 60 }), b = await plan(o);
      const ratio = Number(/aigu:chronique ([\d.,]+)/.exec(a.ctx.text)![1].replace(",", ".")); if (ratio < 1.6) continue;
      vus++; entre(a.km, 0, 1.1 * b.km + 1, `${base} puis ${haut} km, J${jour}, ratio ${ratio}, sans déclaration ${b.km}`); entre(a.dures, 0, b.dures, `${base} puis ${haut} km, J${jour}, séances dures`);
    }
    assert.ok(vus >= 14, `surcharge vue ${vus} fois`);
  });
  await test("coureur fragile : sa limite se compte depuis le déclaré, comme chez son jumeau au vrai passé", async () => {
    const h = (km: number, de: number, a: number) => Array.from({ length: a - de }, (_, i) => de + i).filter((j) => ![3, 6].includes(((j % 7) + 7) % 7)).map((j) => [j, km / 5] as [number, number]);
    const profil = { days_per_week: 5, injury_zones: ["fracture_fatigue"] };
    for (const inscrit of DEPARTS) for (const jour of [5, 8, 10]) { const a = await plan({ inscrit, jour, km: 60, courses: h(20, 0, jour), profil }), b = await plan({ inscrit, jour, courses: [...h(48, -56, 0), ...h(20, 0, jour)], profil }); entre(a.km, 0.95 * b.km, 1.2 * b.km, `J${jour}, jumeau ${b.km}`); }
  });
  await test("retour d'absence : jamais « à N % de ton volume habituel » quand ce volume n'est que déclaré", async () => {
    for (const inscrit of DEPARTS) for (const jour of [8, 9]) {
      const notifs = (): Ligne[] => Array.from({ length: 6 }, (_, k) => ({ id: `b${k}`, user_id: "u", type: "jour_bloque", created_at: `${inscrit}T05:00:00Z`, data: { date: plusJ(inscrit, 3 + k), absence: "x", du: plusJ(inscrit, 3), au: plusJ(inscrit, 8) } }));
      const dit = JSON.stringify((await plan({ inscrit, jour, km: 60, courses: [[0, 4], [1, 4], [2, 4]], notifs, profil: { days_per_week: 4 } })).ctx.readiness);
      assert.ok(!/% de ton volume habituel/.test(dit), `J${jour}`);
    }
  });
  await test("il avait surestimé : jamais plus de 10 % au-dessus de ce qu'il court, même en suivant ensuite le plan", async () => {
    for (const inscrit of DEPARTS) for (const profil of [{ days_per_week: 5 }, { days_per_week: 5, injury_zones: ["fracture_fatigue"] }]) {
      for (const jour of [36, 57, 64, 90, 120]) { const o = { inscrit, jour, courses: semaineDe(20, jour - 1), profil }, a = await plan({ ...o, km: 60 }), b = await plan(o); entre(a.km, 0, Math.max(23, b.km + 1), `20 km courus, J${jour}, sans déclaration ${b.km}`); }
      // Coureur fragile à 16 km : ses 5 % par semaine tiennent, le pas franc des petits volumes ne s'applique pas à lui.
      if ("injury_zones" in profil) for (const jour of [36, 57, 64, 90]) { const o = { inscrit, jour, courses: semaineDe(16, jour - 1), profil }, a = await plan({ ...o, km: 60 }), b = await plan(o); entre(a.km, 0, b.km + 1, `fragile, 16 km courus, J${jour}, sans déclaration ${b.km}`); }
      // Une seule semaine à 40 km ne fait pas un niveau.
      for (const jour of [57, 60, 63]) { const o = { inscrit, jour, courses: semaineDe(20, jour - 1).map(([j, k]) => [j, j >= 49 && j < 56 ? 8 : k] as [number, number]), profil }, a = await plan({ ...o, km: 60 }), b = await plan(o); entre(a.km, 0, b.km + 1, `pic isolé, J${jour}, sans déclaration ${b.km}`); }
    }
    for (const inscrit of [DEPARTS[0], DEPARTS[3]]) {
      const s = await suivre({ km: 60, n: 4, inscrit, semaines: 14, des: 56, avant: semaineDe(20, 55) });
      for (let k = 8; k < 14; k++) entre(s.semaine(k), 0, 1.3 * Math.max(20, ...Array.from({ length: k - 4 }, (_, n) => s.semaine(n + 4))), `semaine ${k + 1}`);
      entre(s.bloc(10), 14, 30, "deux mois après");
    }
  });
  await test("une gêne de deux jours après six semaines saines ne retire pas les séances dures et ne s'écrit pas", async () => {
    for (const inscrit of DEPARTS) {
      const notifs = (jour: string): Ligne[] => jour < plusJ(inscrit, 45) ? [] : [{ id: "d", user_id: "u", type: "pain_report", created_at: `${plusJ(inscrit, 45)}T08:00:00Z`, data: { zone: "mollet", level: 2, date: plusJ(inscrit, 45), ...(jour >= plusJ(inscrit, 47) ? { etat: "resolu", majA: plusJ(inscrit, 47) } : {}) } }];
      for (const jour of [46, 50, 60, 75, 90]) {
        const o = { inscrit, jour, courses: semaineDe(30, jour - 1), notifs }, a = await plan({ ...o, km: 60 }), b = await plan(o);
        assert.equal(a.dures, b.dures, `J${jour}`); assert.equal(a.ctx.volume.departPrudentAMemoriser, undefined);
      }
    }
  });
  await test("aucune séance au quinzième jour : le plan baisse et le DIT ; la montre reliée tard, il remonte", async () => {
    for (const inscrit of DEPARTS) {
      const dit = async (jour: number, km: number, courses: [number, number][] = []) => JSON.stringify((await plan({ inscrit, jour, km, courses })).ctx.readiness.reasonsAll).includes(RIEN_RECU_T.fr);
      assert.deepEqual([await dit(14, 60), await dit(15, 60), await dit(56, 60), await dit(57, 60), await dit(15, 8), await dit(20, 60, [[17, 5]]), await dit(15, 60, [[-40, 8]]), await dit(15, 60, [[-3, 8]])], [false, true, true, false, false, false, true, true], inscrit);
    }
    // Trois sorties juste avant l'inscription puis plus rien : un seul motif. Un vrai passé puis une pause : sa réponse n'y est pour rien.
    const motifs = async (courses: [number, number][]) => { const t = JSON.stringify((await plan({ inscrit: DEPARTS[0], jour: 15, km: 40, courses })).ctx.readiness.reasonsAll); return [t.includes(RIEN_RECU_T.fr), t.includes(DEPART_PROUVE_T.fr)]; };
    assert.deepEqual(await motifs([[-12, 8], [-8, 8], [-4, 8]]), [true, false]); assert.deepEqual(await motifs(Array.from({ length: 21 }, (_, n) => [-1 - 2 * n, 8])), [false, false]);
    // Une douleur passée et aucune sortie : le volume ne remonte pas, et rien ne le prétend (relecture, 26/12/2026).
    for (const jour of [16, 20, 30, 45, 60]) { const t = JSON.stringify((await plan({ inscrit: DEPARTS[0], jour, km: 40, profil: { km_semaine_prudent_le: DEPARTS[0] } })).ctx.readiness.reasonsAll); assert.ok(!t.includes(REMONTEE_T.fr), `J${jour} : « ton volume remonte » sans une sortie`); }
    // Des sorties à vélo reçues : la montre marche, c'est la course à pied qui manque, et le motif le dit.
    const velo = JSON.stringify((await plan({ inscrit: DEPARTS[0], jour: 20, km: 40, velo: [2, 4, 6, 9, 11, 13, 16, 18, 19] })).ctx.readiness.reasonsAll);
    assert.match(velo, /aucune sortie de course à pied reçue/); assert.doesNotMatch(velo, /aucune séance/);
    assert.deepEqual(Object.values(RIEN_RECU_T).map((t) => /course à pied|no runs|keine Läufe|carrera a pie|corrida/.test(t)), [true, true, true, true, true]);
    const s = await suivre({ km: 60, n: 5, inscrit: DEPARTS[0], semaines: 16, des: 16 }); entre(s.bloc(3), 10, 34, "premières semaines"); entre(s.bloc(12), 14, 50, "trois mois après (13 km pour qui n'a rien déclaré)");
  });
  await test("sa plus longue sortie : courte, elle retient la première ; longue, elle la libère sans la croire sur parole", async () => {
    const lk = (longue: number | null | undefined, prudent = false) => Math.round(volumeDeclare({ km: 60, longue, declareLe: "2026-12-01", aujourdhui: "2026-12-01", sorties: 5, annees: 4, prudent, passe: [], courses: [] })!.longueKm);
    assert.deepEqual([lk(undefined), lk(null), lk(5), lk(18), lk(60), lk(60, true), lk(2, true)], [11, 11, 5, 18, 24, 3, 2]);
    for (const inscrit of DEPARTS) { const l = async (longue_declaree_km?: number) => { const p = await plan({ inscrit, km: 60, profil: { longue_declaree_km } }); return p.ctx.cycle.deload ? null : p.longue; };
      const [sans, courte, longue] = [await l(), await l(5), await l(20)]; if (sans == null) continue; entre(courte!, 5, 7, "courte"); assert.ok(longue! >= sans && longue! <= 22, `${sans} puis ${longue}`); }
  });
  await test("avis d'un médecin attendu : le motif du départ ne parle pas d'un volume que le plan ne pose pas", async () => {
    const p = await plan({ inscrit: DEPARTS[0], km: 60, notifs: () => [{ id: "a", user_id: "u", type: TYPE_APTITUDE, created_at: `${DEPARTS[0]}T08:00:00Z`, data: { oui: ["maladieConnue"], date: DEPARTS[0], avisMedecin: null } }] });
    assert.ok(!JSON.stringify(p.ctx.readiness).includes("ce que tu as déclaré"));
  });
  await test("60 déclarés, 20 courus : le volume visé rejoint le réel et y reste", async () => {
    const vu = (jours: number) => volumeDeclare({ km: 60, declareLe: "2026-12-01", aujourdhui: plusJ("2026-12-01", jours + 1), sorties: 5, annees: 4, prudent: false, passe: [], courses: semaineDe(20, jours).map(([j, distance_km]) => ({ date: plusJ("2026-12-01", j), distance_km })) })!.habitudeKm;
    entre(vu(10), 40, 48, "dix jours vus : encore le déclaré"); entre(vu(15), 15, 24, "quinze jours vus : ce qu'il court");
    for (const inscrit of DEPARTS) for (const jour of [21, 28, 40, 55, 56, 57, 70]) entre((await plan({ inscrit, jour, km: 60, courses: semaineDe(20, jour - 1) })).km, 15, 28, `J${jour}`);
  });
  await test("le déclaré n'est jamais « ton volume habituel », ni un défaut de volume, après une séance puis un arrêt", async () => {
    for (const inscrit of DEPARTS) for (const jour of [2, 7, 8, 9, 12]) {
      const { ctx } = await plan({ inscrit, jour, km: 60, courses: [[0, 3]] }), tout = JSON.stringify(ctx);
      assert.ok(!/% de ton volume habituel/.test(tout), `J${jour}`); assert.ok(!/le VOLUME \(/.test(tout), `limiteur J${jour}`);
      assert.match((ctx as { text: string }).text, /il DÉCLARE 60 km\/sem avant ça, ce n'est PAS une mesure/);
    }
  });
  await test("cinq sorties voulues, deux jours libres : le départ compte deux sorties", async () => {
    const p = await plan({ inscrit: DEPARTS[0], km: 60, profil: { available_days: [2, 6] } }); entre(p.km, 15, 20, "deux jours");
  });
  await test("santé : jamais plus de 15 km au départ (douleur, antécédent qui interdit l'effort maximal, grossesse)", async () => {
    const douleur = (jour: string): Ligne[] => [{ id: "d", user_id: "u", type: "pain_report", created_at: `${plusJ(jour, -1)}T10:00:00Z`, data: { zone: "Genou", level: 4, date: plusJ(jour, -1) } }];
    for (const c of [{ notifs: douleur }, { profil: { health_conditions: ["cardiaque"] } }, { profil: { health_conditions: ["grossesse"] } }] as Partial<Cas>[])
      for (const course of [undefined, { dans: 80, km: 21.1 }]) { const p = await plan({ inscrit: DEPARTS[1], km: 60, course, ...c }); entre(p.km, 0, 15, JSON.stringify(c.profil ?? "douleur")); }
  });
  await test("de vraies semaines, « Je ne sais pas » ou une colonne absente : le plan ne change pas", async () => {
    const vraies: [number, number][] = Array.from({ length: 56 }, (_, j) => j + 1).filter((j) => j % 2).map((j) => [-j, 30 / 3.5]);
    for (const inscrit of DEPARTS.slice(0, 3)) {
      const nu = await plan({ inscrit, courses: vraies }), avec = await plan({ inscrit, courses: vraies, km: 60 });
      assert.deepEqual(avec.semaine, nu.semaine); assert.equal(avec.km, nu.km);
      for (const courses of [[], [[0, 5]]] as [number, number][][]) { const a = await plan({ inscrit, jour: 2, courses }), b = await plan({ inscrit, jour: 2, courses, km: null }); assert.deepEqual(b.semaine, a.semaine); }
    }
  });
  await test("plan gratuit : même départ, et le motif dit « déclarés », jamais « habituel »", async () => {
    const g = await plan({ inscrit: DEPARTS[0], km: 60, gratuit: true }), p = await plan({ inscrit: DEPARTS[0], km: 60 });
    assert.equal(g.km, p.km);
    assert.ok(JSON.stringify(p.ctx).includes(DEPART_DECLARE_T.fr("60"))); assert.ok(!JSON.stringify((await plan({ inscrit: DEPARTS[0] })).ctx).includes("ce que tu as déclaré"));
    assert.equal(p.ctx.volume.weekKm, 0, "un kilomètre déclaré s'affiche comme couru"); assert.equal(p.ctx.volume.avg4wkKm, 0);
  });
  await test("moins de quatre séances vues : aucune séance dure, même à soixante jours d'une course", async () => {
    for (const km of [60, undefined]) for (const n of [1, 2, 3]) { const p = await plan({ inscrit: DEPARTS[2], jour: 6, km, course: { dans: 60, km: 10 }, courses: ([[1, 8], [3, 8], [5, 8]] as [number, number][]).slice(0, n), profil: { running_years: 8 } }); assert.equal(p.dures, 0, `${n} vues`); }
    // Le plancher « course proche » rendait une séance dure : c'est CETTE règle qui la retire, pas une autre.
    const b = (seancesRecentes: number | null, departDeclare = true) => computeQualityBudget({ departDeclare, level: "confirme", goal: "10k", phase: "SPÉCIFIQUE", noHistory: false, seancesRecentes, pains: [], hrvDown: false, hrvUp: false, badNight: false, acr: 1, tsb: 0, rpeHigh: false, hardTimePct: null, fadeSec: null, plateau: false, noMaxEffort: false, hasObjective: true, daysToRace: 40, runYears: 8 } as never).qBudget;
    assert.deepEqual([b(1), b(3)], [0, 0]); assert.ok(b(4) >= 1); assert.ok(b(null) >= 1);
    // Qui n'a rien déclaré garde son plan (relecture, 26/12/2026).
    assert.ok(b(1, false) >= 1);
  });
  await test("ce qui s'enregistre : un nombre daté, ou rien", () => {
    const r = { running_years: 4, peut_courir_30min: "", km_semaine: "40", km_inconnu: false, longue_sortie: "14", longue_inconnue: false } as Reponses;
    assert.deepEqual(kmAEnregistrer(r, "2026-12-26"), { km_semaine_declare: 40, km_semaine_declare_le: "2026-12-26", longue_declaree_km: 14 });
    assert.deepEqual(kmAEnregistrer({ ...r, km_inconnu: true }, "2026-12-26"), { km_semaine_declare: null, km_semaine_declare_le: "2026-12-26", longue_declaree_km: null });
    for (const x of [{ km_semaine: "" }, { km_semaine: "900" }, { running_years: 0, peut_courir_30min: "non" as const }]) assert.deepEqual(kmAEnregistrer({ ...r, ...x }, "2026-12-26"), { km_semaine_declare: null, km_semaine_declare_le: null, longue_declaree_km: null });
    const longue = (x: Partial<Reponses>) => kmAEnregistrer({ ...r, ...x }, "2026-12-26").longue_declaree_km;
    assert.deepEqual([longue({ longue_inconnue: true }), longue({ longue_sortie: "0" }), longue({ longue_sortie: "101" }), longue({ longue_sortie: "12,5" }), longue({ km_semaine: "0" })], [null, null, null, 13, null]);
    // Un filtre « chiffres seuls » changeait le nombre au lieu de le refuser (relecture de @Maestro).
    assert.deepEqual(["12,5", "12.4", " 40 ", "0", "200"].map(kmSaisis), [13, 12, 40, 0, 200]);
    for (const v of ["10-15", "15 à 20", "1000", "900", "-5", "200,4", "abc", ""]) assert.equal(kmSaisis(v), null, v);
    assert.equal(kmAEnregistrer({ ...r, km_semaine: "12,5" }, "2026-12-26").km_semaine_declare, 13);
    assert.ok(!/km_semaine[^\n]*replace\(|replace\([^\n]*-km`/.test(readFileSync("src/app/onboarding/page.tsx", "utf8")), "la saisie des km est de nouveau filtrée");
    assert.ok(!DEPART_DECLARE_T.fr("0").includes("0"));
    assert.equal(kmDemandes({ running_years: 0, peut_courir_30min: "oui" }), true);
    // Trois vraies semaines (jour 22) : la médiane réelle existe, elle passe devant.
    const trois = { km: 60, declareLe: "2026-12-01", aujourdhui: "2026-12-23", sorties: 5, annees: 4, prudent: false, courses: [{ date: "2026-12-02", distance_km: 5 }] };
    assert.equal(volumeDeclare({ ...trois, passe: ["2026-01-01", "2026-01-09", "2026-01-17"].map((date) => ({ date })) }), null); assert.ok(volumeDeclare({ ...trois, passe: [] }));
    assert.equal(volumeDeclare({ km: 60, declareLe: null, aujourdhui: "2026-12-26", sorties: 5, annees: 4, prudent: false, passe: [], courses: [] }), null);
  });
  await test("le fichier Garmin et les kilomètres déclarés, ensemble : entier, il décide seul ; partiel, le déclaré comble le reste", async () => {
    const avant = (total: number, jours: number): [number, number][] => semaineDe(total, jours).map(([j, k]) => [-j, k]);
    for (const inscrit of DEPARTS) {
      const vise = async (vrais: number, dits: number | undefined, n: number, jour = 0) => { const p = await plan({ inscrit, jour, km: dits, courses: semaineDe(vrais, Math.max(0, jour - 1)), fichier: avant(vrais, n) }); return p.ctx.cycle.deload ? null : p.km; };
      // Seize semaines dans le fichier : ce qu'il a dit ne change plus rien, trop haut comme trop bas.
      for (const [vrais, a, b] of [[45, 45, 51], [20, 18, 24], [60, 60, 67]] as const) { const v = await vise(vrais, undefined, 112); entre(v!, a, b, `fichier entier, ${vrais} km`); for (const dits of [0, 20, 60]) assert.equal(await vise(vrais, dits, 112), v, `${vrais} courus, ${dits} dits`); }
      // Une à deux semaines : jamais moins que le déclaré seul, jamais plus que ce qu'il court.
      const seul = (await plan({ inscrit, km: 45 })).km;
      for (const n of [7, 10, 14]) entre((await vise(45, 45, n))!, seul, 46, `fichier de ${n} jours`);
      // Et il l'emporte sur une réponse trop haute.
      entre((await vise(20, 60, 14))!, 18, 24, "60 dits, 20 dans le fichier");
      // Les semaines suivantes, à 45 km courus : ni trou ni bond.
      for (const n of [7, 14, 21, 112]) for (const jour of [3, 7, 21, 28]) { const v = await vise(45, 45, n, jour); if (v != null) entre(v, 34, 51, `fichier de ${n} jours, J${jour}`); }
    }
  });
  await test("un marathon ou un ultra tout frais, 60 km déclarés : jamais plus de volume qu'une semaine plus tard, et le motif le dit", async () => {
    for (const inscrit of DEPARTS) {
      const jourDe = async (fichier: [number, number][], jour = 0, courses?: [number, number][]) => plan({ inscrit, jour, km: 60, fichier, courses });
      for (const km of [42.2, 80]) for (const j of [-1, -2, -4, -6, -7]) {
        const p = await jourDe([[j, km]]); entre(p.km, 36, 48, `${km} km à J${j}`); /* Depuis l'accord de Cyprien du 27/12/2026, une course non prévue ne baisse plus les kilomètres ; les premiers jours restent du repos. */ if (j >= -2) assert.ok(p.semaine.reduce((x: number, s) => x + kmCourus(s), 0) <= 15, `${km} km à J${j} : trop posé`); assert.ok(poses(p.semaine) <= 45, `${km} km à J${j} : ${poses(p.semaine)} km posés`); assert.equal(p.dures, 0);
        // Le lendemain matin non plus, rien ne bondit.
        entre((await jourDe([[j, km]], 1)).km - p.km, -10, 10, `${km} km à J${j}, écart du lendemain`);
      }
      entre((await jourDe([[-6, 8], [-4, 8], [-2, 42.2]])).km, 15, 48, "marathon entouré de deux footings");
      entre((await jourDe([[1, 42.2]], 3)).km, 15, 48, "marathon le lendemain de l'inscription");
      const dit = async (p: ReturnType<typeof jourDe>) => JSON.stringify((await p).ctx.readiness.reasonsAll).includes("récupération après 42 km");
      assert.deepEqual([await dit(jourDe([[-2, 42.2]])), await dit(jourDe([[-2, 18]])), await dit(jourDe([[-40, 42.2]]))], [true, false, false]);
      // Un petit départ ne monte pas à cause d'elle, et le plan dit la récupération.
      const bas = await plan({ inscrit, km: 12, fichier: [[-2, 42.2]] }); entre(bas.km, 8, 12, "12 km déclarés"); assert.match(JSON.stringify(bas.ctx.readiness.reasonsAll), /récupération après 42 km/);
      // La feuille de route d'un objectif ne dépasse pas ce départ pendant la récupération.
      const p = await plan({ inscrit, km: 60, fichier: [[-2, 42.2]], course: { dans: 90, km: 21.1 } }); entre(p.km, 36, 48, "avec un objectif"); assert.equal(p.dures, 0);
      const route = (p.ctx as { macroPlan: { volumeKm: number }[] }).macroPlan.map((s) => s.volumeKm); assert.ok(route[0] <= 48 && route[1] <= 48 && Math.max(...route.slice(4, 8)) >= 36, `feuille de route ${route}`);
      // Comparé au même coureur, un footing de 8 km à la place du marathon : rien n'est réduit, donc rien ne le dit. Et 30 km la veille ne raccourcit pas la récupération d'un 80 km.
      for (const jour of [9, 22, 26]) { const courses = Array.from({ length: jour - 2 }, (_, n) => n + 2).filter((n) => [0, 2, 4].includes(n % 7)).map((n) => [n, 8] as [number, number]);
        const [long, court] = [await jourDe([[1, 42.2]], jour, courses), await jourDe([[1, 8]], jour, courses)]; const parle = JSON.stringify(long.ctx.readiness.reasonsAll).includes("après 42 km");
        // Ses semaines de récupération ne jugent pas son habitude : au plus un cinquième de plus que ce qu'il court (24 km).
        assert.ok(!parle || long.km <= Math.max(court.km, 29), `J${jour} : ${long.km} km contre ${court.km}`); }
      { const q = await jourDe([[-12, 80], [-1, 30]]); assert.equal(q.dures, 0); assert.ok(JSON.stringify(q.ctx.readiness.reasonsAll).includes("après 30 km")); }
      // Avec un objectif, semaines allégées comprises : jamais PLUS de volume à cause du marathon.
      let parle = 0;
      for (const inscrit of DEPARTS) for (const dk of [10, 42.2]) for (const jour of [3, 9, 14, 17, 20, 24]) {
        const courses = Array.from({ length: Math.max(0, jour - 2) }, (_, n) => n + 2).filter((n) => [0, 2, 4].includes(n % 7)).map((n) => [n, 9.6] as [number, number]);
        const avec = (km: number) => plan({ inscrit, jour, km: 60, fichier: [[1, km]], courses, course: { dans: 100 - jour, km: dk } });
        const [long, court] = [await avec(42.2), await avec(8)]; const ou = `${inscrit} J${jour}, objectif ${dk} : ${long.km} km contre ${court.km}`;
        // La semaine allégée du témoin ne s'ajoute pas à la récupération.
        assert.ok(long.km <= Math.ceil(court.km / (court.ctx.cycle.deload ? 0.8 : 1)), ou); if (JSON.stringify(long.ctx.readiness.reasonsAll).includes("après 42 km")) { parle++; assert.equal(long.dures > 0 && long.ctx.recuperation?.phase === "sans-intensite", false, ou); }
      }
      assert.ok(parle > 0, "la récupération n'est jamais dite : ce test ne prouve rien");
      // Une longue sortie d'entraînement n'est pas un marathon.
      entre((await jourDe([[-2, 22]])).km, 40, 48, "22 km avant-hier");
    }
    assert.equal(new Set(Object.values(COURSE_LONGUE_T).map((f) => f("42"))).size, 5);
    // 80 km il y a neuf jours, 30 la veille de ce jour-là ou après : la plus prudente des parts, quel que soit l'ordre des lignes.
    const deux = [{ date: "2026-12-01", distance_km: 80 }, { date: "2026-12-02", distance_km: 30 }];
    for (const s of [deux, [...deux].reverse()]) { const c = tresLongueCourseRecente(s, "2026-12-10")!; assert.deepEqual([c.km, c.part(0), c.part(7), c.part(30)], [80, 0.5, 0.7, 1]); }
    assert.deepEqual([tresLongueCourseRecente([{ date: "2026-12-09", distance_km: 29.9 }], "2026-12-10"), tresLongueCourseRecente([{ date: "2026-12-11", distance_km: 42 }], "2026-12-10"), tresLongueCourseRecente([{ date: "2026-12-09" }], "2026-12-10")], [null, null, null]);
    // « En attendant tes vraies séances » s'affichait encore après l'import d'un fichier de dix jours (relecture, 26/12/2026).
    for (const f of Object.values(DEPART_DECLARE_T)) assert.doesNotMatch(f("60"), /vraies séances|real sessions|echten Einheiten|sesiones reales|treinos reais/);
  });
  await test("un marathon autour de l'inscription : il ne sert jamais de référence, ni pour le volume, ni pour la sortie longue", async () => {
    // Même coureur, un footing de 8 km à la place : jamais plus de volume ni une plus longue sortie, même chez qui court moins qu'il n'a dit.
    let reduits = 0;
    for (const inscrit of [DEPARTS[0], DEPARTS[2], DEPARTS[5]]) for (const [km, reel] of [[60, 20], [45, 15], [30, 24]]) for (const j of [-20, -8, 1]) for (const dk of [0, 42.2]) for (const jour of [5, 9, 20, 33]) {
      const courses = semaineDe(reel, jour - 1).filter(([a]) => Math.abs(a - j) > 1), avec = (c: number) => plan({ inscrit, jour, km, fichier: [[j, c]], courses, course: dk ? { dans: 100 - jour, km: dk } : undefined });
      const [a, b] = [await avec(42.2), await avec(8)], ou = `${inscrit}, ${km} dits, ${reel} courus, course à J${j}, objectif ${dk}, J${jour}`;
      // Court-il moins qu'il n'a dit ? Pendant la récupération on ne le sait pas encore : au plus un cinquième de plus, puis la hausse ordinaire.
      assert.ok(a.km <= Math.max(b.km / (b.ctx.cycle.deload ? 0.8 : 1), Math.ceil((jour - j > 26 ? 1.4 : 1.2) * reel)), `${ou} : ${a.km} km contre ${b.km}`); assert.ok(a.longue <= b.longue + 1, `${ou} : sortie longue de ${a.longue} km contre ${b.longue}`); if (a.km < b.km) reduits++;
    }
    assert.ok(reduits > 0);
    // Jour par jour, six semaines : 32 km se posaient d'un coup, 27 jours après, à qui n'avait pas dépassé 10 km depuis (visa refusé, 26/12/2026).
    for (const inscrit of DEPARTS) for (const [km, dk] of [[60, 42.2], [30, 42.2], [60, 21.1], [60, 50]]) {
      const courses: [number, number][] = [[-2, 42.2]]; let max = 0;
      for (let jour = 0; jour < 42; jour++) {
        const p = await plan({ inscrit, jour, km, courses, course: { dans: 98 - jour, km: dk } });
        const k = p.semaine.filter((x) => String(x.date).slice(0, 10) === plusJ(inscrit, jour)).reduce((t, x) => t + kmCourus(x), 0);
        if (k > 0) { if (max) assert.ok(k <= Math.max(1.1 * max, max + 1.5) + 0.5, `${inscrit}, ${km} dits, objectif ${dk}, J${jour} : ${k} km après ${max} au plus`); assert.ok(k <= p.km, `${k} km en une fois pour ${p.km} visés`); max = Math.max(max, k); courses.push([jour, k]); }
      }
    }
    // Une seule sortie de 32 km est une course à récupérer, même après des semaines d'entraînement ; et DEUX aussi : deux courses à trois semaines d'écart ne font pas une habitude (27/12/2026).
    // Deux AUTRES de 26 km ou plus dans les 70 jours, dont une à 5 à 35 jours, en font une.
    const passe = Array.from({ length: 6 }, (_, n) => ({ date: plusJ("2026-12-01", -7 * n - 2), distance_km: n ? 15 : 32 })), dit = { km: 60, declareLe: "2026-12-01" };
    assert.deepEqual([passe, passe.slice(0, 2), passe.slice(0, 1)].map((s) => courseAPart(s, dit)(s[0])), [true, true, true]);
    assert.deepEqual(([[32, 26, [7]], [32, 32, [21]], [32, 26, [7, 14]], [32, 25, [7, 14]], [32, 32, [4, 14]], [32, 32, [5, 14]], [32, 32, [35, 70]], [32, 32, [35, 71]], [32, 32, [36, 70]], [32, 32, [7, 7]], [32, 32, [-7, 14]], [42.2, 39, [7, 14]], [39, 42.2, [7, 14]], [32, 26, [7, 14, 21]], [32, 25, [7, 14, 21]], [32, 32, [14, 15]], [32, 26, [7, 8, 21]]] as [number, number, number[]][]).map(([km, autre, ecarts]) => { const s = [{ date: "2026-11-29", distance_km: km }, ...ecarts.map((e) => ({ date: plusJ("2026-11-29", -e), distance_km: autre }))]; return courseAPart(s, dit)(s[0]); }),
      [true, true, true, true, true, false, false, true, true, true, false, false, true, false, true, true, true]);
    assert.deepEqual([[-43, 42], [-42, 42], [28, 42], [29, 42], [0, 29.9]].map(([j, k]) => { const c = { date: plusJ("2026-12-01", j), distance_km: k }; return courseAPart([c], dit)(c); }), [false, true, true, false, false]);
    assert.equal(courseAPart(passe.slice(0, 1), { km: null, declareLe: "2026-12-01" })(passe[0]), false);
    // Pour tous, réponse ou non : 30 km et plus se récupère, sauf la course déjà suivie, et sauf la sortie longue de qui prépare un marathon.
    assert.deepEqual(([[29.9, null, 0], [30, null, 0], [42.2, null, 0], [42.2, "2026-11-29", 42.2], [35, null, 21.1], [35, null, 42.2], [39.9, null, 40], [40, null, 42.2]] as [number, string | null, number][]).map(([km, suivie, prepareKm]) => { const c = { date: "2026-11-29", distance_km: km }; return courseARecuperer([c], { suivie, prepareKm })(c); }), [false, true, true, false, true, false, false, true]);
    // 45 km chaque dimanche : deux autres d'autant dans les 35 jours d'avant, ou c'est une course.
    assert.deepEqual([[45, 2], [45, 1], [40.5, 2], [40, 2]].map(([autres, n]) => { const s = [{ date: "2026-11-29", distance_km: 45 }, ...Array.from({ length: n }, (_, i) => ({ date: plusJ("2026-11-29", -7 * (i + 1)), distance_km: autres }))]; return courseAPart(s, dit)(s[0]); }), [false, true, false, true]);
    const apres = [{ date: "2026-11-29", distance_km: 45 }, ...[7, 14, 21].map((e) => ({ date: plusJ("2026-11-29", e), distance_km: 45 }))]; assert.equal(courseAPart(apres, dit)(apres[0]), true, "les sorties d'après ne font pas d'une course une habitude");
  });
  await test("sans aucune réponse sur ses kilomètres : un marathon se récupère quand même", async () => {
    // Relecture du 26/12/2026 (déjà en ligne) : 68 km visés et une VMA trois jours après, pour qui avait répondu « Je ne sais pas ».
    const dure = /VMA|Seuil|Sp[ée]c|Fraction|Côtes/i; let temoins = 0;
    for (const inscrit of [DEPARTS[0], DEPARTS[3], DEPARTS[6]]) for (const profil of [{}, { km_semaine_declare: null, km_semaine_declare_le: inscrit }]) for (const sem of [2, 4, 10]) for (const [j, long] of [[-2, 42.2], [-2, 80], [-9, 42.2], [40, 42.2]]) for (const recul of [0, 3, 8, 15]) {
      const jour = Math.max(0, j + recul + 1), courses = Array.from({ length: 7 * sem + jour }, (_, i) => i - 7 * sem).filter((x) => x < j && [0, 1, 3, 5].includes(((x % 7) + 7) % 7)).map((x): [number, number] => [x, 12]);
      const avec = (d: number) => plan({ inscrit, jour, courses: [...courses, [j, d]], profil: { running_years: 6, days_per_week: 4, ...profil } });
      const [a, b] = [await avec(long), await avec(8)], ou = `${inscrit}, ${sem} semaines, ${long} km à J${j}, J${jour}`;
      const dures = (p: typeof a) => p.semaine.filter((s) => dure.test(s.type) && String(s.date).slice(0, 10) <= plusJ(inscrit, j + 26)).length;
      assert.equal(dures(a), 0, `${ou} : séance dure`); // Deux semaines de passé, rien couru depuis : le volume suit la règle des arrêts, comme avant. La semaine allégée ne s'ajoute pas à la récupération.
      // Au plus ce qu'il courait sans elle, 48 km par semaine (la semaine coupée du témoin fait baisser sa médiane).
      if (sem > 2) assert.ok(a.km <= Math.max(48, Math.ceil(b.km / (b.ctx.cycle.deload ? 0.8 : 1))), `${ou} : ${a.km} km contre ${b.km}`); temoins += dures(b);
    }
    assert.ok(temoins > 0, "le témoin sans course n'a jamais de séance dure : ce test ne prouve rien");
  });
  await test("un marathon ou un ultra, une ou deux semaines de passé : ses kilomètres ne font pas l'habitude", async () => {
    for (const inscrit of [DEPARTS[0], DEPARTS[3]]) for (const sem of [1, 2, 3, 10]) for (const long of [42.2, 80]) for (const jour of [-1, 0, 2, 5]) {
      const courses = Array.from({ length: 7 * sem - 2 }, (_, i) => i - 7 * sem).filter((x) => [0, 1, 3, 5].includes(((x % 7) + 7) % 7)).map((x): [number, number] => [x, 12]);
      entre((await plan({ inscrit, jour, courses: [...courses, [-2, long]], profil: { running_years: 6, days_per_week: 4 } })).km, 8, sem < 2 ? 36 : 48, `${inscrit}, ${sem} semaines, ${long} km, J${jour}`);
    }
  });
  await test("un petit coureur et un marathon : jamais plus que sans lui, avec ou sans réponse", async () => {
    // Relecture du 26/12/2026 : 12 km par semaine, trail de 31 km six jours avant, 37 km visés au lieu de 13. Au plus ce qu'il courait déjà, à un kilomètre près.
    for (const inscrit of DEPARTS) for (const km of [undefined, 12]) for (const [n, d] of [[2, 5], [2, 6], [3, 4.7], [2, 7.5]]) for (const long of [31, 42.2]) for (const recul of [1, 3, 6, 9]) {
      const courses = Array.from({ length: 70 }, (_, i) => i - 70).filter((x) => x < -recul && [1, 4, 6].slice(0, n).includes(((x % 7) + 7) % 7)).map((x): [number, number] => [x, d]);
      const avec = (c: [number, number][]) => plan({ inscrit, km, courses: [...courses, ...c], profil: { running_years: 1, days_per_week: 3 } });
      const [a, b] = [await avec([[-recul, long]]), await avec([])], ou = `${inscrit}, ${n * d} km par semaine, dit ${km}, ${long} km à J-${recul}`;
      assert.ok(a.km <= Math.max(Math.ceil(b.km / (b.ctx.cycle.deload ? 0.8 : 1)) + 1, Math.round(n * d) + 1), `${ou} : ${a.km} km contre ${b.km}`); assert.equal(a.dures, 0, ou); assert.ok(a.km >= Math.floor((n * d) / 2), `${ou} : ${a.km} km`);
    }
  });
  await test("« 42 km au plus long » dit à l'inscription : rien de dur annoncé tant que rien de dur ne se pose", async () => {
    // Relecture du 26/12/2026 : « La semaine prochaine : VMA » sous un plan qui n'en posait aucune.
    for (const inscrit of [DEPARTS[0], DEPARTS[4]]) {
      const route = async (longue: number) => (await plan({ inscrit, km: 50, profil: { longue_declaree_km: longue }, course: { dans: 90, km: 21.1 } })).ctx as unknown as { macroPlan: { quality: string[] }[] };
      assert.deepEqual((await route(42)).macroPlan.slice(1, 4).map((s) => s.quality.length), [0, 0, 0]); assert.ok((await route(16)).macroPlan.slice(4).some((s) => s.quality.length > 0), "témoin : la préparation reste annoncée après les quatre semaines sans séance dure");
    }
  });
  await test("un déclarant avec un vrai passé, un marathon, puis le plan suivi quatre mois : il retrouve son volume", async () => {
    // Relecture du 26/12/2026 : 26 semaines à 80 km en quatre sorties, réponse « 80 », marathon la veille, 10 km en vue : 29 km par semaine pendant six mois.
    for (const [km, dk] of [[80, 10], [60, 0]]) {
      const suivi = async (dit?: number) => { const courses: [number, number][] = [...Array.from({ length: 180 }, (_, i) => i - 182).filter((x) => [0, 2, 4, 6].includes(((x % 7) + 7) % 7)).map((x): [number, number] => [x, km / 4]), [-1, 42.2]]; let fin = 0;
        for (let sem = 0; sem < 14; sem++) { const p = await plan({ inscrit: DEPARTS[5], jour: 7 * sem, km: dit, courses, profil: { days_per_week: 4 }, course: dk ? { dans: 110 - 7 * sem, km: dk } : undefined });
          for (const s of p.semaine) { const k = kmCourus(s), x = Math.round((Date.parse(`${String(s.date).slice(0, 10)}T12:00:00Z`) - Date.parse(`${DEPARTS[5]}T12:00:00Z`)) / 86400000); if (k > 0 && x < 7 * sem + 7) courses.push([x, k]); }
          if (sem >= 10) fin += p.km / 4; }
        return fin; };
      const [a, b] = [await suivi(km), await suivi()]; assert.ok(a >= 0.6 * km, `${km} km dits et courus, objectif ${dk} : ${a} km au quatrième mois`); assert.ok(Math.abs(a - b) <= 1, `${a} avec sa réponse, ${b} sans : ses vraies séances parlent`);
    }
  });
  await test("la sortie longue que le plan a demandée n'est pas une course ; un marathon ce jour-là, si", async () => {
    // Relecture du 26/12/2026 : 40 km demandés à qui prépare un 100 km, 40,5 courus : 104 km visés tombaient à 47, sans séance dure.
    const inscrit = DEPARTS[3], courses: [number, number][] = [...Array.from({ length: 63 }, (_, i) => i - 63).filter((x) => [1, 2, 4, 5].includes(((x % 7) + 7) % 7) && x < -1).map((x): [number, number] => [x, 15]), [-8, 36], [-15, 33], [-22, 30], [-29, 34], [-36, 27]];
    const avec = (d: number, demandee: boolean) => plan({ inscrit, courses: [...courses, [-1, d]], course: { dans: 40, km: 100 }, profil: { running_years: 8 }, notifs: () => (demandee ? [{ user_id: "u", type: "coach_session", created_at: `${plusJ(inscrit, -2)}T05:00:00Z`, data: { date: plusJ(inscrit, -1), sessionType: "Sortie longue", tags: ["40 km"] } }] : []) } as never);
    const [suivie, seule, marathon, temoin] = [await avec(40.5, true), await avec(40.5, false), await avec(42.2, true), await avec(39.5, false)];
    assert.equal(suivie.ctx.recuperation, null); assert.ok(suivie.km >= temoin.km - 2, `${suivie.km} km contre ${temoin.km}`);
    assert.equal(seule.ctx.recuperation?.course, "41 km"); assert.equal(marathon.ctx.recuperation?.course, "42 km");
  });
  await test("32 km toutes les cinq ou six semaines, ou un marathon : le volume revient, plan recalculé chaque jour", async () => {
    // Visa refusé du 26/12/2026 : les semaines de récupération devenaient l'habitude. 66 km visés descendaient à 11-35 pour toujours.
    const inscrit = "2026-08-03", SORTIES: Record<number, number[]> = { 3: [1, 3, 6], 5: [0, 1, 3, 5, 6] };
    const suivre = async (v: number, n: number, ecart: number | null, C: number) => {
      const courses: [number, number][] = [], prevues = new Set<number>(), sem = new Array(12).fill(0) as number[];
      for (let j = -120; j < (ecart ? 0 : -1); j++) { const k = ((j % 7) + 7) % 7; if (SORTIES[n].includes(k)) courses.push([j, k === 6 ? v * 0.3 : (v * 0.7) / (n - 1)]); }
      if (ecart) for (let j = 6; j < 84; j += ecart) prevues.add(j); else courses.push([-1, C]);
      if (ecart) for (let j = 6 - ecart; j > -120; j -= ecart) courses.push([j, C]);
      for (let jour = 0; jour < 84; jour++) {
        if (prevues.has(jour)) { courses.push([jour, C]); continue; }
        const p = await plan({ inscrit, jour, courses, profil: { days_per_week: n } });
        const k = p.semaine.filter((x) => String(x.date).slice(0, 10) === plusJ(inscrit, jour)).reduce((t: number, s) => t + kmCourus(s), 0);
        if (k > 0) { courses.push([jour, k]); sem[Math.floor(jour / 7)] += k; }
      }
      return sem;
    };
    // Une sortie par mois environ est une habitude : aucune semaine de récupération. Au-delà, elle se récupère, puis le volume revient à chaque fois.
    const mensuelle = await suivre(60, 5, 31, 32); assert.ok(Math.min(...mensuelle.slice(2)) >= 40, `tous les 31 jours : ${mensuelle.map(Math.round)}`);
    for (const ecart of [36, 42]) { const s = await suivre(60, 5, ecart, 32); assert.ok(Math.min(...s.slice(1, 3)) < 25, `${ecart} j : aucune récupération`); assert.ok(Math.max(...s.slice(7)) >= 45, `tous les ${ecart} jours : ${s.map(Math.round)}`); }
    const marathon = await suivre(30, 3, null, 42.2); assert.ok(Math.max(...marathon.slice(8)) >= 28, `30 km par semaine après un marathon : ${marathon.map(Math.round)}`);
  });
  await test("il prépare un marathon et a répondu : ses 30 km d'entraînement ne sont pas une course", async () => {
    // Relecture du 26/12/2026 : seize semaines à 60 km, réponse « 60 », marathon dans neuf semaines, 31 km dimanche : 67 km visés tombaient à 28, sans séance dure.
    const inscrit = DEPARTS[3], passe: [number, number][] = Array.from({ length: 16 }, (_, i) => i - 16).flatMap((s): [number, number][] => [[7 * s + 1, 12], [7 * s + 2, 12], [7 * s + 3, 12], [7 * s + 6, s % 3 ? 20 : 23]]);
    const p = (km: number | undefined, long: number, dans: number | null) => plan({ inscrit, jour: 7, km, courses: [...passe, [1, 12], [2, 12], [3, 12], [6, long]], course: dans ? { dans, km: 42.2 } : undefined });
    const [dit, tait, sansBut] = [await p(60, 31, 63), await p(undefined, 31, 63), await p(60, 31, null)];
    assert.equal(dit.ctx.recuperation, null); assert.deepEqual([dit.km, dit.longue, dit.dures], [tait.km, tait.longue, tait.dures]);
    assert.equal(sansBut.ctx.recuperation?.course, "31 km", "sans marathon en vue, 31 km après des 23 se récupèrent");
    // Nouveau, sans passé : 70 dits, 30 au plus long, 30 km courus le cinquième jour. 24 km visés, contre 55 s'il n'en courait que 20.
    const neuf = (long: number) => plan({ inscrit, jour: 6, km: 70, profil: { longue_declaree_km: 30 }, courses: [[1, 12], [2, 14], [3, 12], [5, long]], course: { dans: 64, km: 42.2 } });
    const [trente, vingt] = [await neuf(30), await neuf(20)]; assert.equal(trente.ctx.recuperation, null); assert.ok(trente.km >= vingt.km, `${trente.km} contre ${vingt.km}`);
  });
  await test("un débutant qui court 32 km d'un coup, marathon en vue : le plan ne lui en repose pas", async () => {
    // Visa refusé du 26/12/2026 : quatre sorties de 32 km en cinq semaines à qui avait dit 12 au plus long. Plan recalculé chaque jour.
    for (const [km, longue] of [[25, 12], [40, 18], [25, undefined]] as const) {
      const courses: [number, number][] = []; let max = 0, tot = 0;
      for (let jour = 0; jour < 42; jour++) {
        if (jour === 6) { courses.push([jour, 32]); continue; }
        const inscrit = "2026-08-03", p = await plan({ inscrit, jour, km, courses, course: { dans: 70 - jour, km: 42.2 }, profil: { days_per_week: 4, ...(longue ? { longue_declaree_km: longue } : {}) } });
        const k = p.semaine.filter((x) => String(x.date).slice(0, 10) === plusJ(inscrit, jour)).reduce((t: number, s) => t + kmCourus(s), 0);
        if (k > 0) courses.push([jour, k]); if (jour > 6) { max = Math.max(max, k); tot += k; }
      }
      assert.ok(max <= 15, `${km} dits, ${longue} au plus long : ${max} km d'un coup`); assert.ok(tot >= 25, `${tot} km en cinq semaines : le plan est vide`);
    }
  });
  await test("déclaré haut, court peu, une course des mois plus tard : même récupération que sans réponse", async () => {
    // Relecture du 26/12/2026 : 100 dits, 20 courus, 80 km au sixième mois. 22 km visés dès le huitième jour, contre 12 sans réponse.
    const inscrit = "2026-03-02", courses: [number, number][] = Array.from({ length: 179 }, (_, i) => i + 1).filter((x) => [1, 3, 5, 6].includes(x % 7)).map((x): [number, number] => [x, 5]);
    for (const course of [false, true]) for (const j of [1, 4, 8, 15, 20]) {
      const p = (km?: number) => plan({ inscrit, jour: 180 + j, km, courses: [...courses, [180, 80]], course: course ? { dans: -j, km: 80 } : undefined, profil: { days_per_week: 4, running_years: 8 } });
      const [dit, tait] = [await p(100), await p()]; assert.ok(dit.km <= tait.km + 1, `J${j}${course ? " en objectif" : ""} : ${dit.km} km contre ${tait.km}`); assert.ok(dit.km <= (course ? 17 : 20), `J${j} : ${dit.km} km pour 20 d'habitude`);
    }
  });
  await test("42 km une semaine sur deux : c'est son entraînement ; un seul, une course", async () => {
    const inscrit = "2026-09-07", passe = (long: (s: number) => number): [number, number][] => Array.from({ length: 84 }, (_, i) => i - 84).flatMap((j): [number, number][] => { const d = ((j % 7) + 7) % 7; return d === 6 ? [[j, long(Math.floor((-j - 1) / 7))]] : [0, 1, 3, 4].includes(d) ? [[j, 15]] : []; });
    const p = (long: (s: number) => number, km?: number) => plan({ inscrit, jour: 0, km, courses: passe(long), profil: { days_per_week: 6 } });
    for (const km of [undefined, 90]) { const q = await p((s) => (s % 2 ? 25 : 42), km); assert.equal(q.ctx.recuperation, null, `${km}`); assert.ok(q.km >= 85 && q.dures >= 1, `${q.km} km, ${q.dures} dure`); }
    // Une seule sortie avancée d'un jour : 29 jours d'écart, toujours son entraînement.
    const decale = passe((s) => (s % 2 ? 25 : 42)).map(([j, k]): [number, number] => (j === -29 ? [-30, k] : [j, k])); assert.equal((await plan({ inscrit, jour: 0, courses: decale, profil: { days_per_week: 6 } })).ctx.recuperation, null, "décalée d'un jour");
    const seul = await p((s) => (s ? 25 : 42)); assert.equal(seul.ctx.recuperation?.course, "42 km"); assert.equal(seul.dures, 0);
  });
  await test("le marathon couru ce matin : rien de dur dans la semaine", async () => {
    const inscrit = DEPARTS[2], courses: [number, number][] = [...Array.from({ length: 60 }, (_, i) => i - 61).filter((x) => [0, 2, 4, 6].includes(((x % 7) + 7) % 7)).map((x): [number, number] => [x, 14]), [0, 42.2]];
    assert.equal((await plan({ inscrit, courses, profil: { days_per_week: 4 } })).dures, 0);
    assert.ok((await plan({ inscrit, courses: courses.slice(0, -1), profil: { days_per_week: 4 } })).dures >= 1, "témoin sans séance dure : ne prouve rien");
  });
  await test("prévue ou non, une même course se récupère pareil : même repos, rien de dur ; non prévue, elle ne baisse ni ne monte les kilomètres", async () => {
    // Accord de Cyprien, 26/12/2026. Hors objectif : 7 km le lendemain, nordic curls au quatrième jour, et « la semaine prochaine : VMA » sans aucune séance dure.
    const inscrit = DEPARTS[2], dures = (p: { semaine: { type: string }[] }) => p.semaine.map((s) => s.type).filter((x) => /VMA|Seuil|Sp[ée]c|Côtes/i.test(x)).join();
    for (const km of [undefined, 48]) for (const [n, d] of [[3, 10], [4, 12]]) for (const long of [32, 42.2, 80]) for (const recul of [1, 3, 8, 13, 16, 22]) {
      const courses = Array.from({ length: 70 }, (_, i) => i - 70).filter((x) => x < -recul && [0, 1, 3, 5].slice(0, n).includes(((x % 7) + 7) % 7)).map((x): [number, number] => [x, d]);
      const o = { inscrit, km, courses: [...courses, [-recul, long] as [number, number]], profil: { running_years: 6, days_per_week: n } };
      const [a, b] = [await plan(o), await plan({ ...o, course: { dans: -recul, km: long } })], ou = `dit ${km}, ${n * d} km par semaine, ${long} km à J-${recul}`;
      if (recul > long / 1.609) continue; // récupération finie
      assert.equal(b.ctx.recuperation?.course, "Course", `${ou} : précondition`); assert.equal(a.ctx.recuperation?.course, `${Math.round(long)} km`, ou);
      const repos = (p: typeof a) => p.semaine.filter((s) => /Repos/i.test(s.type)).map((s) => s.date).join();
      if (recul <= 3) assert.equal(repos(a), repos(b), ou); assert.equal(dures(a), dures(b), ou); assert.ok(a.km <= n * d + 1, `${ou} : ${a.km} km pour ${n * d} d'habitude`);
      if (a.ctx.recuperation && !/aucune course enregistrée/.test(JSON.stringify(a.ctx.readiness.reasonsAll))) assert.doesNotMatch(JSON.stringify(a.ctx.readiness.reasonsAll), /% de ton volume habituel/, `${ou} : une baisse annoncée qui n'a pas lieu`);
      if (recul <= 3) assert.doesNotMatch(JSON.stringify(a.semaine.map((s) => [s.type, s.title, s.detail])), /nordic curls \d|bondissements courts/i, ou);
      // Ce qui est annoncé pour la suite : rien de dur tant que rien ne doit l'être, jamais plus que le seuil jusqu'à la fin.
      const suite = (a.ctx as unknown as { macroPlan: { quality: string[] }[] }).macroPlan[1]?.quality ?? [];
      if (recul <= 16 && long > 40) assert.ok(suite.every((q) => q === "Seuil"), `${ou} : ${suite}`);
    }
  });
  await test("une très longue course hors objectif, puis le plan suivi quatre mois : il retrouve son volume", async () => {
    // Relecture du 26/12/2026 : 30 km par semaine en trois sorties, bloqué à 15 km pendant des mois après un marathon ; 11 après une simple sortie de 30 km.
    for (const [total, n] of [[20, 3], [30, 3], [40, 4]]) for (const long of [30, 42.2]) {
      const avant = Array.from({ length: 70 }, (_, i) => i - 70).filter((x) => x < -4 && [0, 2, 5, 6].slice(0, n).includes(((x % 7) + 7) % 7)).map((x): [number, number] => [x, total / n]);
      const suivi = async (d: number) => {
        const courses: [number, number][] = [...avant, [-2, d]]; let dernier = 0;
        for (let sem = 0; sem < 16; sem++) {
          const p = await plan({ inscrit: DEPARTS[0], jour: 7 * sem, courses, profil: { days_per_week: n } });
          for (const s of p.semaine) { const km = kmCourus(s), x = Math.round((Date.parse(`${String(s.date).slice(0, 10)}T12:00:00Z`) - Date.parse(`${DEPARTS[0]}T12:00:00Z`)) / 86400000); if (km > 0 && x < 7 * sem + 7) courses.push([x, km]); }
          if (sem >= 12) dernier += p.km / 4;
        }
        return dernier;
      };
      const a = await suivi(long); assert.ok(a >= 0.85 * total, `${total} km en ${n} sorties, puis ${long} km : ${a} km par semaine au quatrième mois`);
    }
  });
  await test("60 km déclarés, un marathon, puis le plan suivi : ses semaines de récupération ne deviennent pas son habitude", async () => {
    // Constaté le 26/12/2026 : 22 km par semaine pendant deux mois, contre 35 à 40 sans marathon ; et 13 km au neuvième jour, la part de récupération appliquée deux fois.
    for (const [inscrit, km] of [[DEPARTS[3], 40], [DEPARTS[0], 60]] as [string, number][]) for (const prevue of [false, true]) {
      const suivi = async (d: number) => { const courses: [number, number][] = [[-10, d]], vus: number[] = [];
        for (let jour = 0; jour <= 45; jour++) {
          const p = await plan({ inscrit, jour, km, courses, profil: { days_per_week: 4 }, course: prevue && d > 40 ? { dans: -10 - jour, km: d } : undefined }); vus.push(p.km);
          const k = p.semaine.filter((x) => String(x.date).slice(0, 10) === plusJ(inscrit, jour)).reduce((x: number, s) => x + kmCourus(s), 0); if (k > 0) courses.push([jour, k]);
        } return vus; };
      const [a, b] = [await suivi(42.2), await suivi(8)], ou = `${inscrit}, ${km} dits, prévue ${prevue}`;
      assert.ok(Math.min(...a) >= 15, `${ou} : ${a}`); assert.ok(a[42] >= 0.8 * b[42] && a[42] <= b[42] + 1, `${ou}, sixième semaine : ${a[42]} km contre ${b[42]}`);
    }
  });
  await test("un marathon en objectif : sa séance de reprise reste, même chez qui a déclaré ses kilomètres", async () => {
    // Relecture du 26/12/2026 : le bandeau annonçait « une seule séance de qualité par semaine », le plan n'en posait aucune.
    const inscrit = DEPARTS[1]; let reprises = 0;
    for (const jour of [7, 13, 20, 22, 26, 30]) {
      const courses = Array.from({ length: 70 + jour }, (_, i) => i - 70).filter((x) => x !== 6 && [0, 1, 3, 5].includes(((x % 7) + 7) % 7) && (x < 6 || x > 14)).map((x): [number, number] => [x, 12]);
      const avec = (km?: number) => plan({ inscrit, jour, km, courses: [...courses, [6, 42.2]], profil: { running_years: 6, days_per_week: 4 }, course: { dans: 6 - jour, km: 42.2 } });
      const [a, b] = [await avec(48), await avec()]; assert.ok(b.ctx.recuperation, `J${jour} : précondition, course suivie`);
      assert.equal(a.ctx.weekPlan.qBudget, b.ctx.weekPlan.qBudget, `J${jour} : séances dures`); assert.ok(a.km <= b.km + 1, `J${jour} : ${a.km} km contre ${b.km}`); reprises += b.ctx.weekPlan.qBudget;
    }
    assert.ok(reprises > 0, "aucune séance de reprise vue : ce test ne prouve rien");
  });
  await test("« 42 km au plus long » dit à l'inscription, sans séance connue : rien de dur, et le plan le dit", async () => {
    // Relecture du 26/12/2026 : un marathon qu'aucun fichier ne montrait. La date n'est pas connue : la plus prudente.
    for (const inscrit of [DEPARTS[0], DEPARTS[4]]) {
      const avec = (longue: number, jour = 0, courses: [number, number][] = []) => plan({ inscrit, jour, km: 60, courses, profil: { longue_declaree_km: longue } });
      const [a, b] = [await avec(42), await avec(39)]; assert.ok(a.km <= b.km && a.dures === 0, `${inscrit} : ${a.km} km contre ${b.km}`);
      assert.ok(JSON.stringify(a.ctx.readiness.reasonsAll).includes(COURSE_LONGUE_T.fr("42")));
      assert.equal(a.ctx.testVmaApresPremieresSeances, true);
    }
    const le = "2026-12-01", dite = (longue: unknown, c: [number, number][] = [], declareLe: unknown = le) => longueDiteARecuperer(c.map(([j, k]) => ({ date: plusJ(le, j), distance_km: k })), { longue, declareLe });
    assert.deepEqual(dite(42), { date: le, distance_km: 42 }); assert.equal(dite(39), null); assert.equal(dite(null), null); assert.equal(dite(42, [], null), null);
    assert.equal(dite(42, [[-35, 42.2]]), null, "déjà lue dans ses séances : sa vraie date parle"); assert.ok(dite(42, [[-10, 20]])); assert.ok(dite(42, [[-43, 42.2]]));
  });
  await test("42 km courus aujourd'hui, hors objectif : aucune séance dure au budget, le soir même", async () => {
    const passe: [number, number][] = Array.from({ length: 84 }, (_, i) => i - 84).filter((x) => [0, 1, 3, 5].includes(((x % 7) + 7) % 7)).map((x): [number, number] => [x, 15]);
    const budget = async (km: number) => (await plan({ inscrit: DEPARTS[0], testLe: -10, courses: [...passe, [0, km]], profil: { days_per_week: 4 } })).ctx.weekPlan;
    const [longue, courte] = [await budget(42.2), await budget(10)];
    assert.equal(longue.qBudget, 0); assert.ok(courte.qBudget > 0, "témoin : 10 km ce jour-là"); assert.equal(longue.sansDure, undefined, "ce n'est pas un départ : la récupération a ses propres phrases");
  });
  await test("« 42 km au plus long » dit par qui a déjà ses vraies séances : elles parlent, le plan ne change pas", async () => {
    const lu = (p: Awaited<ReturnType<typeof plan>>) => [p.km, ...p.semaine.map((x) => `${x.date} ${x.type} ${kmPrevu(x as never)}`)];
    // Relecture du 27/12/2026 : 60 km par semaine lus, un marathon vieux de cinquante jours, « 42 » répondu : 28 km visés, puis 42 par semaine pendant des mois.
    for (const [total, semaines] of [[60, 16], [30, 4]]) for (const marathon of [[], [[-50, 42.2]]] as [number, number][][]) {
      const courses: [number, number][] = [...Array.from({ length: 7 * semaines }, (_, i) => i - 7 * semaines).filter((x) => [0, 1, 3, 5].includes(((x % 7) + 7) % 7)).map((x): [number, number] => [x, total / 4]), ...marathon];
      for (const jour of [0, 10]) {
        const avec = (longue?: number) => plan({ inscrit: DEPARTS[0], jour, km: total, courses, profil: { days_per_week: 4, longue_declaree_km: longue } });
        assert.deepEqual(lu(await avec(42)), lu(await avec()), `${total} km sur ${semaines} semaines, marathon ${marathon.length}, J${jour}`);
      }
    }
    // Deux semaines courues ne suffisent pas : sa réponse protège encore.
    const le = "2026-12-01", dite = (jours: number[]) => longueDiteARecuperer(jours.map((j) => ({ date: plusJ(le, j), distance_km: 10 })), { longue: 42, declareLe: le });
    assert.ok(dite([-3, -10])); assert.equal(dite([-3, -10, -17]), null); assert.ok(dite([-3, -10, 4, 11, 18]), "les séances d'après sa réponse ne comptent pas");
  });
  await test("trois semaines de séances, un marathon non prévu, puis le plan suivi : il retrouve son volume et ses séances dures", async () => {
    // Relecture du 27/12/2026 : 35 km par semaine, et le plan restait à 25 sans aucune séance dure pendant six mois ; il prenait ses propres semaines réduites pour l'habitude.
    // De même « 60 km par semaine, 42 au plus long » avec deux semaines lues : 25 km par semaine.
    for (const [total, sem, course, km, longue, mini] of [[35, 3, -10, undefined, undefined, 30], [60, 2, null, 60, 42, 36]] as [number, number, number | null, number | undefined, number | undefined, number][]) {
      const inscrit = DEPARTS[1], n = 4; let dures = 0; const semaines: number[] = [];
      const courses: [number, number][] = Array.from({ length: 7 * sem }, (_, i) => i - 7 * sem).filter((x) => x !== course && [0, 1, 3, 5].includes(((x % 7) + 7) % 7)).map((x): [number, number] => [x, total / n]);
      if (course != null) courses.push([course, 42.2]);
      for (let jour = 0; jour < 84; jour++) {
        const p = await plan({ inscrit, jour, km, courses, profil: { days_per_week: n, longue_declaree_km: longue } });
        if (course != null && jour === 0) { assert.equal(p.dures, 0); assert.equal(p.ctx.recuperation?.nonPrevue, true); }
        const k = p.semaine.filter((x) => String(x.date).slice(0, 10) === plusJ(inscrit, jour)).reduce((x: number, s) => x + kmCourus(s), 0);
        if (k > 0) courses.push([jour, k]); semaines[Math.floor(jour / 7)] = (semaines[Math.floor(jour / 7)] ?? 0) + k; if (jour >= 56) dures += p.dures;
      }
      const fin = semaines.slice(8).reduce((x, y) => x + y, 0) / 4;
      assert.ok(fin >= mini, `${total} km, ${sem} semaines lues : ${fin} km par semaine au troisième mois (${semaines.map(Math.round)})`); assert.ok(dures > 0, `${total} km : aucune séance dure au troisième mois`);
    }
  });
  await test("le soir même d'une course non prévue : les mêmes jours sans courir qu'une course prévue, sans saut, et la remontée est dite", async () => {
    // Visa @HeadCoach du 27/12/2026 : 15 km le lendemain d'un marathon, tant que le passage de la nuit n'avait pas rebâti le plan.
    for (const inscrit of [DEPARTS[1], DEPARTS[4]]) for (const n of [3, 4]) for (const [long, sans] of [[32, 4], [42.2, 4], [80, 6]]) {
      const courses: [number, number][] = [...Array.from({ length: 70 }, (_, i) => i - 70).filter((x) => x < -1 && [0, 1, 3, 5].slice(0, n).includes(((x % 7) + 7) % 7)).map((x): [number, number] => [x, 15]), [0, long]];
      for (const jour of [0, 1]) {
        const p = await plan({ inscrit, jour, courses, profil: { days_per_week: n, running_years: 6 } }), ou = `${long} km, ${n} sorties, vu à J+${jour}`;
        const courus = p.semaine.filter((s) => String(s.date).slice(0, 10) > plusJ(inscrit, 0) && String(s.date).slice(0, 10) <= plusJ(inscrit, sans) && !/^(Repos|Renfo|Récup)$/.test(s.type));
        assert.deepEqual(courus.map((s) => s.type), [], ou); assert.ok(p.semaine.every((s) => String(s.date).slice(0, 10) <= plusJ(inscrit, 0) || String(s.date).slice(0, 10) > plusJ(inscrit, sans) || kmCourus(s) === 0), `${ou} : il court`);
        assert.equal(p.dures, 0, ou); assert.doesNotMatch(JSON.stringify(p.semaine.map((s) => s.detail)), /nordic curls \d|bondissements courts/i, ou);
        if (jour) assert.match(JSON.stringify(p.ctx.readiness.reasonsAll), /tes kilomètres remontent petit à petit/, ou);
      }
    }
    // Une sortie ordinaire du matin ne déclenche rien.
    const ordinaire = await plan({ inscrit: DEPARTS[1], courses: [[-3, 12], [-1, 12], [0, 15]] }); assert.equal(ordinaire.ctx.gardes?.course, undefined);
  });
  await test("un marathon entre de vraies séances : ni volume, ni sortie longue de plus", async () => {
    // Relecture du 26/12/2026 : son jour ne comptait plus, les séances d'avant s'oubliaient (29 km au lieu de 25) ; et la charge de fond gonflée
    // levait la coupe de la sortie longue (15 km au lieu de 13).
    const cas: [string, number, number, number, number[], number, number, number, { running_years: number; days_per_week: number }][] = [
      ["2026-12-07", 2, 120, 5, [-7, -6, 0, 1], -4, 42.2, 42.2, { running_years: 10, days_per_week: 6 }],
      ["2026-12-07", 2, 60, 5, [-14, -13, -11, -7, -6, -4, 0, 1], -20, 42.2, 0, { running_years: 4, days_per_week: 5 }],
      ["2026-11-15", 5, 15, 15, [0, 1, 3], -4, 42.2, 10, { running_years: 4, days_per_week: 5 }],
      ["2026-11-15", 14, 15, 15, [0, 1, 3, 7, 8, 10, 14], -4, 42.2, 10, { running_years: 4, days_per_week: 5 }],
    ];
    for (const [inscrit, jour, km, c, js, j, long, dk, profil] of cas) {
      const avec = (d: number) => plan({ inscrit, jour, km, fichier: [[j, d]], courses: js.map((x): [number, number] => [x, c]), course: dk ? { dans: 100 - jour, km: dk } : undefined, profil });
      const [a, b] = [await avec(long), await avec(8)], ou = `${inscrit} J${jour}, ${km} dits`;
      assert.ok(a.km <= Math.ceil(1.2 * b.km), `${ou} : ${a.km} km contre ${b.km}`); assert.ok(a.longue <= b.longue + 1, `${ou} : sortie longue de ${a.longue} km contre ${b.longue}`);
    }
  });
  await test("il a surestimé et court toujours pareil : le plan rejoint ce qu'il court en deux mois", async () => {
    // Relecture du 26/12/2026 : 20 déclarés, 9 courus, et le plan en posait 15 pendant six mois.
    for (const inscrit of [DEPARTS[0], DEPARTS[3], DEPARTS[5]]) for (const [total, n] of [[5, 4], [9, 4], [12, 3]]) for (const jour of [75, 170]) {
      const jours = n === 3 ? [1, 3, 6] : [0, 1, 3, 5], courses = Array.from({ length: jour - 1 }, (_, i) => i + 1).filter((j) => jours.includes(j % 7)).map((j): [number, number] => [j, total / n]);
      const avec = (km?: number) => plan({ inscrit, jour, km, courses, profil: { days_per_week: n } }), temoin = await avec();
      for (const km of [20, 25, 60]) { const p = await avec(km); assert.ok(p.km <= temoin.km + 1, `${inscrit} J${jour}, ${km} dits, ${total} courus : ${p.km} km contre ${temoin.km}`); }
    }
  });
  await test("un marathon, deux ou trois semaines de footings, puis l'inscription : pas de séance dure avant la fin de la récupération", async () => {
    // Visa refusé du 26/12/2026 : son jour formait la troisième semaine courue, le départ déclaré s'éteignait et sa récupération avec lui.
    for (const inscrit of DEPARTS) for (const j of [-20, -15]) for (const reel of [15, 30, 45]) for (const jour of [0, 5]) {
      const de = Math.max(-13, j + 4), courses = Array.from({ length: jour - de }, (_, i) => de + i).filter((x) => [0, 1, 3, 5, 6].includes(((x % 7) + 7) % 7)).map((x): [number, number] => [x, reel / 5]);
      const avec = (c: number) => plan({ inscrit, jour, km: 60, courses: [...courses, [j, c]], course: reel === 30 ? undefined : { dans: 60, km: 10 } });
      const [a, b] = [await avec(42.2), await avec(8)], ou = `${inscrit}, marathon à J${j}, ${reel} km par semaine depuis, J${jour}`;
      const dures = a.semaine.filter((s) => /VMA|Seuil|Sp[ée]c|Fraction|Côtes/i.test(s.type) && String(s.date).slice(0, 10) <= plusJ(inscrit, j + 26));
      assert.equal(dures.length, 0, `${ou} : séance dure`);
      assert.ok(JSON.stringify(a.ctx.readiness).includes("pas de séance dure pour l'instant"), `${ou} : le plan ne dit plus pourquoi`);
      // Jamais plus que ce qu'il court depuis. (Un footing isolé à la place fait une petite semaine de plus et baisse la médiane : 9 km pour 15 courus.)
      // Au plus un cinquième de plus que ce qu'il court.
      assert.ok(a.km <= Math.max(b.km + 2, Math.ceil(1.2 * reel)), `${ou} : ${a.km} km contre ${b.km}`);
    }
  });
  await test("un marathon, rien jusqu'à l'inscription, puis le plan suivi : courir ce qu'il demande ne le fait pas tomber", async () => {
    // Relecture du 26/12/2026 : 27 km visés à l'inscription, 15 dès le premier footing, et 27 à 33 pour qui ne courait pas.
    for (const inscrit of [DEPARTS[0], DEPARTS[3]]) for (const [j, ...footings] of [[-10], [-10, -7, -4], [-10, -8, -6, -4, -2], [-14, -8, -5, -2], [-18, -9], [-22]]) for (const km of [40, 60]) {
      // Un, deux ou trois footings de récupération avant l'inscription ne disent pas non plus ce qu'il court par semaine.
      const avant: [number, number][] = [[j, 42.2], ...footings.map((f): [number, number] => [f, 5])], o = { inscrit, km, profil: { days_per_week: 4 } }, courues = [...avant];
      let precedent = 0;
      // Une semaine allégée fait passer de 38 à 30 km vers le 13e jour, marathon ou non. Et une semaine ne dépasse pas 1,4 fois celle qu'il vient de courir.
      for (let jour = 0; jour <= 13; jour++) {
        const suit = await plan({ ...o, jour, courses: courues }), ou = `${inscrit}, marathon à J${j}, ${km} dits, J${jour}`;
        assert.ok(suit.km >= 0.7 * precedent, `${ou} : ${suit.km} km après ${precedent} la veille`); precedent = suit.km;
        { const repos = await plan({ ...o, jour, courses: avant }); assert.ok(suit.km >= 0.6 * repos.km, `${ou} : ${suit.km} km pour qui le suit, ${repos.km} pour qui ne court pas`); }
        if (footings.length && jour % 6 === 0) { const sans = await plan({ ...o, jour, courses: courues.filter(([x]) => !footings.includes(x)) }); assert.ok(suit.km >= 0.8 * sans.km, `${ou} : ${suit.km} km avec ses footings, ${sans.km} sans`); }
        const fait = suit.semaine.filter((s) => String(s.date).slice(0, 10) === plusJ(inscrit, jour)).reduce((x: number, s) => x + kmCourus(s), 0);
        if (fait > 0) courues.push([jour, fait]);
      }
    }
  });
  await test("des semaines de vraies séances, puis un marathon autour de l'inscription : sa récupération tient, quel que soit son passé", async () => {
    // Relecture du 26/12/2026 : dès trois semaines dans le fichier Garmin, 66 km visés au lieu de 45 et une VMA cinq jours après.
    const dure = /VMA|Seuil|Sp[ée]c|Fraction|Côtes/i; let temoins = 0;
    for (const inscrit of [DEPARTS[0], DEPARTS[2], DEPARTS[5]]) for (const sem of [3, 4, 8, 26]) for (const [j, long] of [[-2, 42.2], [-2, 80], [-15, 42.2], [2, 42.2]]) for (const jour of [3, 10]) {
      const avant = Array.from({ length: 7 * sem + jour }, (_, i) => i - 7 * sem).filter((x) => x < j && [0, 1, 3, 5].includes(((x % 7) + 7) % 7)).map((x): [number, number] => [x, 12]);
      const avec = (d: number) => plan({ inscrit, jour, km: 60, courses: [...avant, [j, d]], profil: { running_years: 6, days_per_week: 4 } });
      const [a, b] = [await avec(long), await avec(8)], ou = `${inscrit}, ${sem} semaines, ${long} km à J${j}, J${jour}`;
      const dures = (p: typeof a) => p.semaine.filter((s) => dure.test(s.type) && String(s.date).slice(0, 10) <= plusJ(inscrit, j + 26)).length;
      assert.equal(dures(a), 0, `${ou} : séance dure`); assert.ok(a.km <= b.km, `${ou} : ${a.km} km contre ${b.km}`); temoins += dures(b);
    }
    assert.ok(temoins > 0, "le témoin sans course n'a jamais de séance dure : ce test ne prouve rien");
  });
  await test("deux longues courses à moins d'un mois : la seconde se récupère comme la première, et le soir même sans excentrique", async () => {
    // Avant-vente du 27/12/2026 : 32 km puis 32 km trois semaines après passaient pour de l'entraînement : aucune récupération, une VMA au huitième jour.
    const inscrit = "2026-09-07", passe = Array.from({ length: 84 }, (_, i) => i - 84).filter((x) => [0, 1, 3, 5].includes(((x % 7) + 7) % 7)).map((x): [number, number] => [x, 12]);
    const dur = (s: { type: string }) => /VMA|Seuil|Sp[ée]c|Fraction|Côtes/i.test(s.type);
    for (const [a, b, ecart] of [[32, 32, 21], [32, 32, 14], [35, 32, 10], [32, 38, 28], [42.2, 42.2, 21], [42.2, 32, 21], [32, 42.2, 21]]) for (const j of [0, 1, 3, 5, 8]) {
      const suite = Array.from({ length: j }, (_, i) => i + 1).filter((x) => x > 2 && x % 2).map((x): [number, number] => [x, 8]);
      const p = await plan({ inscrit, jour: j, courses: [...passe.filter(([x]) => x !== -ecart), [-ecart, a], [0, b], ...suite], profil: { days_per_week: 4 } }), ou = `${a} puis ${b} km à ${ecart} jours, J+${j}`;
      if (j) assert.equal(p.ctx.recuperation?.course, `${Math.round(b)} km`, ou);
      const tot = p.semaine.filter((s) => dur(s) && String(s.date).slice(0, 10) <= plusJ(inscrit, Math.round(b / 3))); assert.deepEqual(tot.map((s) => s.type), [], `${ou} : du dur pendant les jours sans intensité`);
      assert.ok(!p.semaine.some((s) => /^VMA/i.test(s.type)), `${ou} : une VMA`);
      if (j <= 8) for (const s of p.semaine.filter((x) => x.type === "Renfo")) assert.match(s.detail, /RÉCUPÉRATION.*Aucun saut ni travail excentrique/, `${ou} : ${s.detail.slice(0, 80)}`);
    }
    // Une ou deux sorties de préparation de 26 à 28 km n'effacent pas la récupération (relecture, 27/12/2026), ni un week-end de 30 + 30 km.
    for (const avant of [[[-56, 26], [-21, 32]], [[-35, 27], [-14, 32]], [[-28, 26], [-14, 26]], [[-28, 30], [-27, 30]]] as [number, number][][]) for (const j of [0, 3, 8]) {
      const p = await plan({ inscrit, jour: j, courses: [...passe.filter(([x]) => !avant.some(([a]) => a === x)), ...avant, [0, 32]], profil: { days_per_week: 4 } }), ou = `${JSON.stringify(avant)} puis 32 km, J+${j}`;
      if (j) assert.equal(p.ctx.recuperation?.course, "32 km", ou);
      assert.ok(!p.semaine.some((s) => /^VMA/i.test(s.type)), `${ou} : une VMA`);
      if (!j) for (const s of p.semaine.filter((x) => x.type === "Renfo")) assert.match(s.detail, /RÉCUPÉRATION.*Aucun saut ni travail excentrique/, ou);
    }
    // La même règle au bas de la fourchette : 27 ou 28 km deux fois, puis une course de 30 ou 31 km (deux relectures, 28/12/2026).
    for (const [e1, e2, prepa, course] of [[-35, -14, 27, 30], [-35, -14, 28, 30], [-56, -28, 28, 31], [-28, -14, 28, 31]]) for (const j of [0, 3, 8]) {
      const p = await plan({ inscrit, jour: j, courses: [...passe.filter(([q]) => q !== e1 && q !== e2), [e1, prepa], [e2, prepa], [0, course]], profil: { days_per_week: 4 } }), ou = `${prepa} km à J${e1} et J${e2}, puis ${course} km, J+${j}`;
      if (j) assert.equal(p.ctx.recuperation?.course, `${course} km`, ou);
      assert.ok(!p.semaine.some((s) => /^VMA/i.test(s.type)), `${ou} : une VMA`);
      if (!j) for (const s of p.semaine.filter((x) => x.type === "Renfo")) assert.match(s.detail, /RÉCUPÉRATION.*Aucun saut ni travail excentrique/, ou);
    }
    // Une longue par mois autour de 30 km est une habitude, que le GPS dise 29,9 ou 30,1 (@HeadCoach, 28/12/2026) : au seuil net de 30 km, ce coureur perdait presque la moitié de son volume en six mois.
    for (const [x, y, z] of [[31, 29, 31], [31, 29.9, 31], [29, 29, 31], [29.8, 29.9, 30.2]]) for (const j of [0, 3]) {
      const p = await plan({ inscrit, jour: j, courses: [...passe.filter(([q]) => ![-57, -29, -1].includes(q)), [-57, x], [-29, y], [-1, z]], profil: { days_per_week: 4 } }); assert.equal(p.ctx.recuperation, null, `${x}, ${y} puis ${z} km, une fois par mois, J+${j}`);
    }
    // Trois sorties de 28 km : c'est sa sortie longue, une de 32 n'est pas une course.
    assert.equal((await plan({ inscrit, jour: 0, courses: [...passe.filter(([x]) => ![-1, -14, -28, -42].includes(x)), [-1, 32], [-14, 28], [-28, 28], [-42, 28]], profil: { days_per_week: 4 } })).ctx.recuperation, null);
    // Le témoin garde ses séances dures : sans la seconde course, ce coureur en a.
    assert.ok((await plan({ inscrit, jour: 3, courses: passe, profil: { days_per_week: 4 } })).dures > 0, "le témoin n'a rien de dur : ce test ne prouve rien");
    // La seconde est prévue cette semaine : le renforcement posé après elle est déjà celui de la récupération.
    let vus = 0;
    for (const dans of [1, 2, 3]) for (const ecart of [17, 20, 23]) {
      const p = await plan({ inscrit, jour: 0, courses: [...passe.filter(([x]) => x !== -ecart), [-ecart, 42.2]], course: { dans, km: 21.1 }, profil: { days_per_week: 4 } }); assert.equal(p.ctx.recuperation?.phase, "reprise");
      for (const s of p.semaine.filter((x) => x.type === "Renfo" && String(x.date).slice(0, 10) > plusJ(inscrit, dans))) { vus++; assert.match(s.detail, /RÉCUPÉRATION.*Aucun saut ni travail excentrique/, `semi dans ${dans} jours, marathon il y a ${ecart} : ${s.detail.slice(0, 80)}`); }
    }
    assert.ok(vus > 0, "aucun renforcement après la course : ce test ne prouve rien");
    // Tous les 21 jours, c'est son entraînement : trois sorties de 32 km dans les 70 jours, aucune récupération.
    assert.equal((await plan({ inscrit, jour: 0, courses: [...passe.filter(([x]) => ![-1, -22, -43].includes(x)), [-1, 32], [-22, 32], [-43, 32]], profil: { days_per_week: 4 } })).ctx.recuperation, null);
  });
  await test("deux semaines lues, un marathon, puis le plan suivi : il retrouve son volume, sans remonter plus vite que son jumeau au vrai passé", async () => {
    // Avant-vente du 27/12/2026 : 60 km par semaine, et le plan restait vers 25 pendant seize semaines (deux semaines lues), contre 63 avec trois.
    const suivre = async (inscrit: string, sem: number, km?: number, sortie = 15, motif = [0, 1, 3, 5]) => {
      const courses: [number, number][] = Array.from({ length: 7 * sem }, (_, i) => i - 7 * sem).filter((x) => x !== -1 && motif.includes(((x % 7) + 7) % 7)).map((x): [number, number] => [x, sortie]); courses.push([-1, 42.2]);
      const s = new Array(12).fill(0) as number[];
      for (let jour = 0; jour < 84; jour++) {
        const p = await plan({ inscrit, jour, km, courses, profil: { days_per_week: 5, running_years: 6, ...(km ? { longue_declaree_km: 20 } : {}) } });
        const k = p.semaine.filter((x) => String(x.date).slice(0, 10) === plusJ(inscrit, jour)).reduce((x: number, y) => x + kmCourus(y), 0); if (k > 0) courses.push([jour, k]); s[Math.floor(jour / 7)] += k;
      }
      return s;
    };
    const mois3 = (s: number[]) => s.slice(8).reduce((x, y) => x + y, 0) / 4;
    for (const inscrit of [DEPARTS[0], DEPARTS[3]]) {
      const jumeau = await suivre(inscrit, 16);
      for (const [km, mini] of [[undefined, 50], [60, 40]] as [number | undefined, number][]) {
        const s = await suivre(inscrit, 2, km), ou = `${inscrit}, ${km ?? "rien"} dit : ${s.map(Math.round)} contre ${jumeau.map(Math.round)}`;
        entre(mois3(s), mini, 1.1 * mois3(jumeau), ou);
        // La récupération reste douce : pendant les quatre premières semaines, jamais plus que lui.
        for (let n = 0; n < 4; n++) assert.ok(s[n] <= jumeau[n] * 1.1 + 2, `semaine ${n + 1}, ${ou}`);
      }
    }
    // Quels que soient ses jours de course, et sans desservir un petit volume (28 km) : la première version ne marchait que pour un seul rythme.
    for (const [sortie, motif, inscrit] of [[15, [1, 2, 4, 6], DEPARTS[3]], [15, [2, 3, 5, 6], DEPARTS[0]], [10, [1, 2, 4, 6], DEPARTS[0]], [7, [0, 1, 3, 5], DEPARTS[3]]] as [number, number[], string][]) {
      const jumeau = await suivre(inscrit, 16, undefined, sortie, motif), s = await suivre(inscrit, 2, undefined, sortie, motif);
      const suite = (v: number[]) => v.slice(4).reduce((x, y) => x + y, 0) / 8; // une fois la récupération passée
      entre(suite(s), 0.88 * suite(jumeau), 1.12 * suite(jumeau), `${4 * sortie} km, jours ${motif} : ${s.map(Math.round)} contre ${jumeau.map(Math.round)}`);
    }
  });
  await test("32 km chaque dimanche : de l'entraînement, le plan ne tombe pas", async () => {
    // Relecture du 26/12/2026 : 24 km visés pendant un mois pour 80 courus, 46 à 85 avec 29 km le dimanche.
    for (const inscrit of [DEPARTS[0], DEPARTS[4]]) for (const jour of [15, 22, 30]) {
      const avec = (dimanche: number) => plan({ inscrit, jour, km: 80, courses: Array.from({ length: jour }, (_, i) => i).filter((x) => [0, 1, 3, 5, 6].includes(x % 7)).map((x): [number, number] => [x, x % 7 === 6 ? dimanche : 12]), profil: { running_years: 8, days_per_week: 5 } });
      const [a, b] = [await avec(32), await avec(29)]; assert.ok(a.km >= 0.9 * b.km, `${inscrit} J${jour} : ${a.km} km contre ${b.km} avec 29 km le dimanche`);
    }
  });
  await test("un marathon déjà récupéré, puis trois footings avant l'inscription : ils comptent, et la course ne fait rien monter", async () => {
    // Visa refusé du 26/12/2026 : 48 km visés au lieu de 22, les footings d'après la course ignorés quelle que soit leur date.
    for (const inscrit of DEPARTS) for (const j of [-27, -30, -35, -41]) for (const reel of [5, 8, 12]) {
      const avec = (d: number) => plan({ inscrit, jour: 0, km: 60, courses: [[j, d], ...[-10, -6, -2].map((x): [number, number] => [x, reel])] });
      const [a, b] = [await avec(42.2), await avec(8)]; assert.ok(a.km <= b.km + 2, `${inscrit}, marathon à J${j}, trois footings de ${reel} km : ${a.km} km contre ${b.km}`);
    }
  });
  await test("une très longue course deux ou trois semaines après l'inscription : sa récupération tient, même quand le départ déclaré ne sert plus", async () => {
    let temoins = 0;
    for (const inscrit of DEPARTS) for (const [course, long, jour] of [[14, 42.2, 30], [14, 42.2, 33], [14, 42.2, 38], [21, 50, 31]]) {
      const courses = semaineDe(45, jour - 1), o = { inscrit, jour, km: 15, course: { dans: 60, km: 10 }, profil: { running_years: 8 } };
      const a = await plan({ ...o, courses: [...courses.filter(([x]) => x < course || x > course + 3), [course, long]] }), b = await plan({ ...o, courses });
      const ou = `${inscrit}, ${long} km il y a ${jour - course} jours`;
      // Comme la même course en objectif : aucune séance dure les quatorze premiers jours, puis une par semaine, au seuil, jusqu'au 26e.
      const dures = a.semaine.filter((s) => /VMA|Seuil|Sp[ée]c|Fraction|Côtes/i.test(s.type) && String(s.date).slice(0, 10) <= plusJ(inscrit, course + 26));
      assert.ok(dures.length <= 1 && dures.every((s) => /Seuil/i.test(s.type)), `${ou} : ${dures.map((s) => s.type)}`); assert.ok(a.km <= b.km, `${ou} : ${a.km} km contre ${b.km}`); temoins += b.dures;
    }
    assert.ok(temoins > 0, "le témoin sans course n'a jamais de séance dure : ce test ne prouve rien");
  });
  await test("il court toujours pareil : un petit volume déclaré ne monte pas tout seul", async () => {
    // Visa refusé du 26/12/2026 : 7 km par semaine, courus et déclarés, devenaient 15 puis 20 visés, 12 posés.
    const pose = (p: { semaine: unknown[] }) => p.semaine.reduce((x: number, s) => x + (kmPrevu(s as never) ?? 0), 0);
    for (const inscrit of DEPARTS) for (const [total, n] of [[7, 3], [4, 2]]) for (const dk of [0, 10]) for (const jour of dk ? [45, 230] : [120]) {
      const courses = Array.from({ length: jour - 1 }, (_, i) => i + 1).filter((j) => (n === 3 ? [1, 3, 6] : [1, 4]).includes(j % 7)).map((j): [number, number] => [j, total / n]);
      const avec = (km?: number) => plan({ inscrit, jour, km, courses, profil: { running_years: 0, days_per_week: n }, course: dk ? { dans: 90, km: dk } : undefined });
      const temoin = await avec();
      for (const km of [total, 12, 15]) { const p = await avec(km), ou = `${inscrit} J${jour}, ${total} km courus, ${km} dits, objectif ${dk}`;
        assert.ok(p.km <= temoin.km + 2, `${ou} : ${p.km} km visés contre ${temoin.km}`); assert.ok(pose(p) <= pose(temoin) + 2, `${ou} : ${pose(p)} km posés contre ${pose(temoin)}`); }
    }
  });
  await test("un vieux fichier Garmin, 60 km déclarés : une ou deux sorties isolées ne changent rien, un vrai arrêt reste un arrêt", async () => {
    const bloc = (semaines: number, fin: number): [number, number][] => Array.from({ length: semaines }, (_, n) => [0, 1, 3, 4, 6].map((d) => [fin - 7 * n - d, 9] as [number, number])).flat();
    const lu = (p: Awaited<ReturnType<typeof plan>>) => [p.km, ...p.semaine.map((x) => `${x.date} ${x.type} ${kmPrevu(x as never)}`)];
    for (const inscrit of DEPARTS) for (const jour of [0, 10, 28]) {
      const o = { inscrit, jour, courses: semaineDe(48, Math.max(0, jour - 1)) }, seul = await plan({ ...o, km: 60 });
      for (const fichier of [[[-20, 8]], [[-40, 8]], [[-45, 8], [-40, 10]], [[-70, 8], [-35, 10]]] as [number, number][][]) assert.deepEqual(lu(await plan({ ...o, km: 60, fichier })), lu(seul), `${inscrit}, J${jour}, sorties ${fichier.map((x) => x[0])}`);
      // Deux ou dix semaines courues puis plus de 28 jours sans rien : le plan de l'arrêt, comme s'il n'avait rien déclaré.
      for (const fichier of [bloc(2, -30), bloc(2, -40), bloc(10, -40)]) {
        const p = await plan({ ...o, km: 60, fichier }); assert.deepEqual(lu(p), lu(await plan({ ...o, fichier })), `${inscrit}, J${jour}, arrêt après ${fichier.length} sorties`);
        if (jour === 0) { entre(p.km, 12, 16, "reprise d'un arrêt"); assert.equal(p.dures, 0); assert.equal(p.longue, 0); }
      }
      // Trois sorties seulement avant l'arrêt : pas oubliées non plus, des footings en moins et rien de dur.
      if (jour < 28) { const p = await plan({ ...o, km: 60, fichier: [[-46, 8], [-43, 8], [-40, 10]] }); assert.equal(p.dures, 0); assert.ok(poses(p.semaine) < poses(seul.semaine), `${inscrit}, J${jour} : ${poses(p.semaine)} km posés`); }
    }
  });
  console.log(`\n${ok} test(s) passé(s), ${ko} échec(s)`);
  if (ko) process.exit(1);
}
void main();
