/**
 * L'ALLURE TENABLE ET LA VRAIE CAUSE DE L'INTENSITÉ (21/12/2026). Données FABRIQUÉES.
 *
 * ⚠️ CAS D'ORIGINE : un objectif 5 km à plus de 100 % de la VMA donnait 5×1 km à cette allure dans la semaine, sous un
 * encadré « CHRONO TRÈS AMBITIEUX » ; « tes footings sont courus trop vite » s'affichait alors que des sorties rapides
 * portaient l'essentiel du temps intense ; et une sortie continue, coupée par la montre tous les kilomètres, passait
 * pour une série décrochée et retirait une séance de qualité de plus.
 *
 *   npx tsx tests/allure-tenable.test.ts
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { buildAthleteContext, type AthleteContext } from "../src/lib/ai/coachContext";
import { buildWeekPlan } from "../src/lib/ai/autoPlan";
import { allureDepartSec, allureRameneeSec, partVmaTenable, porteeObjectif, repsAllureCourse } from "../src/lib/coach/allureTenable";
import { causeIntensite, intensiteDueALaSerie, qualitesHonorees, zone4Dure } from "../src/lib/coach/causeIntensite";
import { computeQualityBudget } from "../src/lib/coach/qualityBudget";
import { serieDeRepetitions, type IntervalleIcu } from "../src/lib/intervals/performance";
import { buildWorkoutDescription } from "../src/lib/watch/intervals";
import { QUALITE_T } from "../src/lib/ai/qualityI18n";
import { PLAN_T } from "../src/lib/ai/planI18n";
import { aujourdhui, FUSEAU_DEFAUT } from "../src/lib/time/fuseau";
import { avecAvisMedecin } from "./fixtures/avisMedecin";

let passed = 0; const fails: string[] = [];
async function test(nom: string, fn: () => void | Promise<void>) {
  try { await fn(); passed++; console.log("  ✓ " + nom); }
  catch (e) { fails.push(`${nom} — ${(e as Error).message}`); console.log("  ✗ " + nom + "\n      " + (e as Error).message); }
}
type Ligne = Record<string, unknown>;
/** Faux client PostgREST : eq, gte, lte, gt, lt, in, order, limit, single, maybeSingle. Aucune écriture. */
function fauxClient(tables: Record<string, Ligne[]>) {
  tables = avecAvisMedecin(tables); // cardiaque, hypertension : après l'avis du médecin (tests/fixtures/avisMedecin)
  const requete = (toutes: Ligne[]) => {
    let lignes = [...toutes]; let tri: [string, boolean] | null = null; let lim: number | null = null;
    const q: Record<string, unknown> = {};
    const cmp = (op: (a: string, b: string) => boolean) => (c: string, v: unknown) => {
      lignes = lignes.filter((l) => !(c in l) || (l[c] != null && op(String(l[c]), String(v)))); return q;
    };
    for (const m of ["select", "not", "ilike", "or", "neq", "is"]) q[m] = () => q;
    q.eq = (c: string, v: unknown) => { lignes = lignes.filter((l) => !(c in l) || l[c] === v); return q; };
    q.gte = cmp((a, b) => a >= b); q.lte = cmp((a, b) => a <= b); q.gt = cmp((a, b) => a > b); q.lt = cmp((a, b) => a < b);
    q.in = (c: string, vs: unknown[]) => { lignes = lignes.filter((l) => !(c in l) || vs.includes(l[c])); return q; };
    q.order = (c: string, o?: { ascending?: boolean }) => { tri = [c, o?.ascending !== false]; return q; };
    q.limit = (n: number) => { lim = n; return q; };
    const fin = () => {
      let r = lignes;
      if (tri) {
        const [c, asc] = tri;
        r = [...r].sort((a, b) => (String(a[c] ?? "") < String(b[c] ?? "") ? -1 : String(a[c] ?? "") > String(b[c] ?? "") ? 1 : 0) * (asc ? 1 : -1));
      }
      return lim != null ? r.slice(0, lim) : r;
    };
    q.single = () => { const r = fin(); return Promise.resolve({ data: r[0] ?? null, error: r[0] ? null : { code: "PGRST116" } }); };
    q.maybeSingle = () => Promise.resolve({ data: fin()[0] ?? null, error: null });
    q.then = (ok: (v: unknown) => unknown, ko: (e: unknown) => unknown) => Promise.resolve({ data: fin(), error: null }).then(ok, ko);
    return q;
  };
  return { from: (t: string) => requete(tables[t] ?? []) } as never;
}


const AUJOURDHUI = aujourdhui(FUSEAU_DEFAUT);
const ilYa = (n: number) => {
  const d = new Date(`${AUJOURDHUI}T12:00:00Z`); d.setUTCDate(d.getUTCDate() - n); return d.toISOString().slice(0, 10);
};
const PROFIL = {
  id: "u", preferred_language: "fr", full_name: "Test", age: 30, gender: "male", weight_kg: 65, running_level: "confirme",
  days_per_week: 6, available_days: [0, 1, 2, 3, 4, 5, 6], health_conditions: [], injury_zones: [], health_declared: true,
};
const VMA = 16;
const sortie = (n: number, o: Ligne = {}) => ({
  user_id: "u", date: ilYa(n), type: "easy", sport: "run", distance_km: 10, duration_seconds: 3000,
  elevation_gain_m: 30, avg_hr: 140, max_hr: 160, tss: 55, hr_zone_seconds: [600, 2400, 0, 0, 0], ...o,
});
/** Six sorties faciles par semaine sur dix semaines, sauf les jours remplacés. */
const seances = (remplace: Record<number, Ligne> = {}) =>
  Array.from({ length: 70 }, (_, k) => k + 1).filter((n) => n % 7 !== 3 || remplace[n]).map((n) => sortie(n, remplace[n]));
/** Une sortie vive : dix-sept minutes en zone 4 et plus. */
const RAPIDE = { avg_hr: 168, tss: 85, hr_zone_seconds: [600, 300, 700, 1000, 400] };
/** Un footing trop soutenu : tout en zone 3, presque rien au-dessus. */
const SOUTENU = { avg_hr: 168, tss: 75, hr_zone_seconds: [200, 700, 2050, 50, 0] };
type Obj = { race: string; km: number; sec: number; dans: number };
const allure = (o: Obj) => { const s = Math.round(o.sec / o.km); return `${Math.floor(s / 60)}'${String(s % 60).padStart(2, "0")}`; };
async function contexte(o: Obj | null, s: Ligne[] = seances(), profil: Ligne = {}, autres: Ligne[] = []): Promise<AthleteContext> {
  const notifications = [...autres, ...(o ? [{ user_id: "u", type: "race_objective", data: {
    race: o.race, raceDate: ilYa(-o.dans), distanceKm: o.km, targetSeconds: o.sec, targetTime: `T${o.sec}`, targetPace: `${allure(o)}/km`, officielle: true } }] : [])];
  return buildAthleteContext(fauxClient({
    profiles: [{ ...PROFIL, ...profil }], performance_baselines: [{ user_id: "u", vma_kmh: VMA, max_hr: 200, resting_hr: 45, tested_at: ilYa(40) }],
    workouts: s, notifications,
  }), "u");
}
const LANGUES = ["fr", "en", "de", "es", "pt"] as const;
// 5 km à 106 % de la VMA ; 5 km à 94 % (atteignable).
const TROP: Obj = { race: "Course Test", km: 5, sec: Math.round((5 / (VMA * 1.06)) * 3600), dans: 24 };
const JUSTE: Obj = { ...TROP, sec: Math.round((5 / (VMA * 0.94)) * 3600) };
/** La plus rapide permise : deux points au-dessus de ses 93 %, soit 95 % de 16 km/h = 237 s/km. */
const TENABLE = "3'57";
/** Et au départ de la course : ses 93 %, sans la marge des séances = 242 s/km. */
const DEPART = "4'02";

async function main() {
  console.log("\nALLURE TENABLE ET CAUSE DE L'INTENSITÉ");

  await test("la portée : au plus deux points au-dessus de ce qu'on tient ; l'encadré prévient à six", () => {
    assert.deepEqual([5, 10, 21.1, 42.2].map(partVmaTenable), [0.93, 0.9, 0.85, 0.8]);
    assert.equal(allureRameneeSec({ distanceKm: 5, targetSeconds: TROP.sec }, VMA), 237);
    assert.equal(allureRameneeSec({ distanceKm: 5, targetSeconds: JUSTE.sec }, VMA), null, "un objectif atteignable est modifié");
    assert.equal(porteeObjectif({ distanceKm: 5, targetSeconds: (5 / (VMA * 0.985)) * 3600 }, VMA)!.horsDePortee, false);
    assert.equal(porteeObjectif({ distanceKm: 5, targetSeconds: (5 / (VMA * 0.995)) * 3600 }, VMA)!.horsDePortee, true);
    for (const vma of [null, undefined, 0]) assert.equal(allureRameneeSec({ distanceKm: 5, targetSeconds: 900 }, vma), null, "VMA inconnue : allure corrigée sans mesure");
    assert.equal(porteeObjectif({ distanceKm: 5, targetSeconds: 900 }, 0), null, "un verdict sans VMA");
    assert.equal(allureRameneeSec({ distanceKm: 5, targetSeconds: 0 }, VMA), null, "sans chrono visé");
  });

  await test("un plafond, pas une marche : plus rapide visé, jamais plus lent prescrit, et 0,1 de VMA change peu", () => {
    for (const km of [5, 10, 12, 21.1, 25, 42.2]) {
      const prescrite = (part: number, vma: number) => {
        const sec = (km / (vma * part)) * 3600;
        return allureRameneeSec({ distanceKm: km, targetSeconds: sec }, vma) ?? Math.round(sec / km);
      };
      let avant = Infinity;
      for (let p = 70; p <= 115; p++) { const a = prescrite(p / 100, VMA); assert.ok(a <= avant, `${km} km, ${p} % : ${a} après ${avant}`); avant = a; }
      for (let v = 100; v < 220; v++) {
        const sec = 5 * 60 * km * 0.72;
        const a = (vma: number) => allureRameneeSec({ distanceKm: km, targetSeconds: sec }, vma) ?? Math.round(sec / km);
        // À VMA basse, 0,1 km/h pèse 1 % : la tolérance suit la VMA.
        assert.ok(Math.abs(a(v / 10) - a((v + 1) / 10)) <= Math.ceil(3600 / (v / 10) / 0.8 / v) + 1, `${km} km, VMA ${v / 10} : un saut d'allure`);
      }
    }
  });

  await test("départ de course : l'allure visée si elle est crédible, puis une pente douce jusqu'à ce qu'on tient", () => {
    for (const km of [5, 10, 21.1, 42.2]) {
      const t = partVmaTenable(km), sec = (part: number, vma = VMA) => (km / (vma * part)) * 3600;
      const depart = (part: number) => allureDepartSec({ distanceKm: km, targetSeconds: sec(part) }, VMA);
      for (const m of [-0.1, 0, 0.014, 0.0199]) assert.equal(depart(t + m), null, `${km} km, tenable ${m} : un objectif crédible est freiné`);
      const tenu = Math.round(3600 / (VMA * t));
      for (const m of [0.0601, 0.1, 0.2]) assert.equal(depart(t + m), tenu, `${km} km, tenable + ${m}`);
      assert.equal(depart(t + 0.04), Math.round(3600 / (VMA * (t + 0.01))), `${km} km : la pente, à mi-chemin`);
      for (let p = 0; p <= 25; p++) {
        const d = depart(t + p / 100) ?? Math.round(sec(t + p / 100) / km);
        assert.ok(d >= Math.round(sec(t + p / 100) / km) && d >= Math.round(3600 / (VMA * (t + 0.02))), `${km} km, + ${p} : départ trop rapide`);
      }
      // 0,1 km/h de VMA en plus ou en moins : au plus 1,5 % d'écart, plus la seconde d'arrondi.
      for (let v = 110; v < 210; v++) for (const part of [t, t + 0.03, t + 0.05]) {
        const o = { distanceKm: km, targetSeconds: sec(part, v / 10) }, a = (x: number) => allureDepartSec(o, x) ?? Math.round(o.targetSeconds / km);
        assert.ok(Math.abs(a(v / 10) - a(v / 10 + 0.1)) <= a(v / 10) * 0.015 + 1, `${km} km, VMA ${v / 10} : un saut de l'allure de départ`);
      }
    }
    assert.equal(allureDepartSec({ distanceKm: 5, targetSeconds: 900 }, null), null);
  });

  await test("trois points au-dessus : la séance est plafonnée sans dire qu'il ne tiendrait pas, et l'IA non plus", async () => {
    const o = { ...TROP, sec: Math.round((5 / (VMA * 0.965)) * 3600) };
    const ctx = await contexte(o);
    assert.equal(ctx.allureCourse!.pace, TENABLE); assert.equal(ctx.allureCourse!.ramenee, false);
    assert.ok(!JSON.stringify(buildWeekPlan(ctx)).includes("ne tiendrais pas"), "le plan dit une chose fausse");
    assert.doesNotMatch(ctx.text, /ne la tiendrait pas/);
    assert.match((await contexte(TROP)).text, /ne la tiendrait pas/);
  });

  await test("la dose à allure de course : ni plus que la course, ni plus de 12 % de la semaine", () => {
    assert.equal(repsAllureCourse(7, 1, 5, 80), 5, "plus de kilomètres que la course");
    assert.equal(repsAllureCourse(5, 1, 5, 44), 5);
    assert.equal(repsAllureCourse(5, 1, 5, 25), 3, "12 % de la semaine");
    assert.equal(repsAllureCourse(4, 2, 5, 80), 2);
    assert.equal(repsAllureCourse(2, 3, 5, 80), null, "2×3 km pour un 5 km");
    assert.equal(repsAllureCourse(2, 3, 10, 80), 2);
    assert.equal(repsAllureCourse(3, 2, 0, 0), 3, "sans distance ni volume : rien à borner");
  });

  await test("objectif hors de portée : aucune séance à son allure, l'allure tenable à la place, et le plan le dit", async () => {
    let vues = 0;
    for (const o of [TROP, { ...TROP, km: 42.195, sec: Math.round((42.195 / (VMA * 0.95)) * 3600) }]) {
      for (let k = 0; k < 7; k++) {
        const obj = { ...o, dans: o.dans + k };
        const ctx = await contexte(obj);
        assert.equal(ctx.objective?.targetSeconds, obj.sec, "l'objectif enregistré a changé");
        assert.ok(ctx.objectiveWarnings.some((w) => /TRÈS AMBITIEUX/.test(w)), "l'encadré ne prévient plus");
        const plan = buildWeekPlan(ctx);
        // L'explication (« ton chrono demande 3'32/km ») cite l'allure visée une fois, à la première séance (26/12/2026) : elle n'est pas une consigne.
        const tout = JSON.stringify([plan, ctx.weekPlan.quality, ctx.macroPlan]).replace(/ (?:🎯|\\ud83c\\udfaf)[^"]*/g, "");
        assert.ok(!tout.includes(`${allure(obj)}/km`), `J-${obj.dans} : l'allure visée ${allure(obj)} est encore prescrite`);
        const spe = plan.filter((d) => d.type === "Spécifique");
        for (const d of spe) {
          vues++;
          if (obj.km === 5) assert.ok(d.detail.includes("spécifique 5 km :") && !d.detail.includes(obj.race), `la séance porte le nom de l'objectif : ${d.detail}`);
          if (obj.km === 5) assert.ok(d.detail.includes(`${TENABLE}/km`), `allure tenable absente : ${d.detail}`);
          for (const l of LANGUES) {
            const why = l === "fr" ? d.why : d.i18n![l]!.why;
            assert.ok(why.includes(`T${obj.sec}`), `${l} : la séance n'explique pas l'allure ramenée`);
          }
        }
      }
    }
    assert.ok(vues >= 7, `trop peu de séances spécifiques pour conclure (${vues})`);
    // Un seul gabarit par semaine est tiré au sort du calendrier : le source garantit les huit.
    const src = readFileSync("src/lib/ai/coachContext.ts", "utf8");
    const bloc = src.slice(src.indexOf("  const spec1km = (l: Lang)"), src.indexOf("QUALITE_T[l].maraSansAllure)"));
    assert.equal((bloc.match(/, allureCourse(?: \?\? "\?")?\)|\(allureCourse\)/g) ?? []).length, 12, "un gabarit n'utilise pas l'allure tenable");
    assert.doesNotMatch(bloc, /\bgoalPace\b/, "un gabarit prescrit encore l'allure visée");
    assert.doesNotMatch(bloc, /spec\w+\([^\n]*prog\(/, "un gabarit de course courte échappe à la dose");
  });

  await test("objectif atteignable : son allure reste celle des séances, sans explication", async () => {
    let vues = 0;
    for (let k = 0; k < 7; k++) {
      const ctx = await contexte({ ...JUSTE, dans: JUSTE.dans + k });
      assert.deepEqual(ctx.allureCourse, { pace: allure(JUSTE), ramenee: false, depart: null });
      for (const d of buildWeekPlan(ctx).filter((x) => x.type === "Spécifique")) {
        vues++;
        assert.ok(d.detail.includes(`${allure(JUSTE)}/km`), d.detail);
        assert.ok(!d.why.includes(`T${JUSTE.sec}`), "l'explication s'affiche sans raison");
      }
    }
    assert.ok(vues >= 5, `trop peu de séances spécifiques (${vues})`);
  });

  await test("sortie longue avec bloc : à l'allure tenable aussi", async () => {
    const o: Obj = { race: "Semi Test", km: 21.1, sec: Math.round((21.1 / (VMA * 0.97)) * 3600), dans: 38 };
    const ctx = await contexte(o, seances({ 1: { distance_km: 17, duration_seconds: 5100 }, 8: { distance_km: 17, duration_seconds: 5100 } }));
    ctx.volume.longRunKm = 16; ctx.weekPlan.eased = false; ctx.readiness.level = "vert"; ctx.cycle.taper = false;
    ctx.macroPlan = [{ ...ctx.macroPlan[0], phase: "Spécifique" }];
    const longue = buildWeekPlan(ctx).find((d) => /bloc/i.test(d.title) && d.type === "Sortie longue");
    assert.ok(longue, "le montage ne pose pas de sortie longue avec bloc");
    assert.ok(longue.detail.includes(`${ctx.allureCourse!.pace}/km`), longue.detail);
    assert.ok(!longue.detail.includes(`${allure(o)}/km`), "bloc à l'allure visée");
    assert.ok(longue.why.includes(`T${o.sec}`), "le bloc n'explique pas son allure");
  });

  await test("une seule table de VMA : le verdict et les séances ne se contredisent plus (12 et 25 km)", async () => {
    for (const [km, frac] of [[12, 90], [25, 85], [5.5, 93]]) {
      const ctx = await contexte({ race: "Course Test", km, sec: Math.round((km / (VMA * (frac / 100 + 0.04))) * 3600), dans: 24 });
      const ligne = ctx.text.split("\n").find((x) => x.includes("se court ~"))!;
      assert.ok(ligne.includes(`~${frac} % VMA`), ligne);
      assert.doesNotMatch(ligne, /TRÈS ambitieux/, "quatre points au-dessus, l'encadré se tait et l'IA prévient");
      assert.notEqual(ctx.allureCourse!.pace, allure({ race: "", km, sec: ctx.objective!.targetSeconds, dans: 24 }), `${km} km : quatre points au-dessus et l'allure visée reste`);
    }
  });

  await test("sous cadre de santé, la séance ne commente pas le chrono", async () => {
    const ctx = await contexte(TROP);
    const lire = (c: AthleteContext) => JSON.stringify(buildWeekPlan(c).filter((d) => d.type === "Spécifique"));
    assert.ok(lire(ctx).includes("Ton chrono visé"), "montage");
    assert.ok(!lire({ ...ctx, effortMaximalInterdit: true }).includes("Ton chrono visé"), "effort contrôlé : un verdict de chrono");
    // Un cadre SANS effort maximal interdit (avis médical, consignes du kiné) : ni la séance, ni le jour J.
    const jour = await contexte({ ...TROP, dans: 4 });
    const cadre = { niveau: "sansIntensite", effortMaxInterdit: false } as unknown as AthleteContext["cadreSante"];
    const course = (c: AthleteContext) => buildWeekPlan(c).find((d) => d.type === "Course")!;
    assert.ok(course(jour).why.includes("Ton chrono visé"), "montage");
    const j = course({ ...jour, cadreSante: cadre });
    assert.ok(!JSON.stringify(j).includes("Ton chrono visé") && !j.why.includes(`T${TROP.sec}`), "jour J : un verdict de chrono");
    assert.ok(j.detail.includes(`${DEPART}/km`), "le départ prudent a disparu");
    // Et l'invite du coach, sur un vrai profil à cadre.
    const vrai = await contexte(TROP, seances(), { health_conditions: ["cardiaque"] });
    assert.ok(vrai.cadreSante, "montage : aucun cadre");
    assert.doesNotMatch(vrai.text, /demande plus que ce qu'il tient|ne la tiendrait pas/, "l'invite juge son chrono");
  });

  await test("hier, dix-sept minutes en zone 4 sous une FC moyenne basse : pas de séance dure aujourd'hui", async () => {
    // Trois jours disponibles dont aujourd'hui : le calendrier du jour où le test tourne ne décide pas du résultat.
    const dow = new Date(`${AUJOURDHUI}T12:00:00Z`).getUTCDay();
    const profil = { days_per_week: 3, available_days: [0, 2, 4].map((k) => (dow + k) % 7) };
    const vive = { avg_hr: 146, hr_zone_seconds: [900, 900, 180, 900, 120] };
    const nette = await contexte(TROP, seances(), profil), apres = await contexte(TROP, seances({ 1: vive }), profil);
    assert.equal(apres.lastHardDaysAgo, 1, "la sortie d'hier ne compte pas comme une séance dure");
    assert.notEqual(nette.lastHardDaysAgo, 1, "montage");
    const dur = (c: AthleteContext) => buildWeekPlan(c).findIndex((d) => /Spécifique|VMA|Seuil/.test(d.type));
    // Le week-end, la sortie longue prend la place : l'assertion du dessus suffit alors.
    if (dow !== 0 && dow !== 6) assert.equal(dur(nette), 0, "montage : aucune qualité aujourd'hui");
    assert.notEqual(dur(apres), 0, "qualité au lendemain d'une sortie rapide");
  });

  await test("jour de course : départ à l'allure tenable, dans les cinq langues", async () => {
    const jour = async (o: Obj) => buildWeekPlan(await contexte({ ...o, dans: 4 })).find((d) => d.type === "Course")!;
    const trop = await jour(TROP), facile = { ...TROP, sec: Math.round((5 / (VMA * 0.9)) * 3600) }, juste = await jour(facile);
    for (const l of LANGUES) {
      const t = l === "fr" ? trop : trop.i18n![l]!;
      assert.ok(t.detail.includes(`${DEPART}/km`) && !t.detail.includes(`${allure(TROP)}/km`), `${l} : ${t.detail}`);
      assert.ok(t.why.includes(PLAN_T[l].departRamene(`T${TROP.sec}`)), `${l} : le départ n'est pas expliqué`);
      assert.ok(!t.why.includes(PLAN_T[l].courseWhy(`T${TROP.sec}`)), `${l} : « tiens ton allure » contredit le départ`);
    }
    assert.ok(juste.detail.includes(`${allure(facile)}/km`));
    assert.match(juste.why, /construit pour ce chrono/);
    const ctx = await contexte(TROP);
    const course = ctx.text.split("\n").find((x) => x.includes("PLAN DE COURSE"))!;
    assert.match(course, /demande plus que ce qu'il tient/);
    assert.ok(course.includes(`corps de course à ${DEPART}`), course);
  });

  await test("la montre : la distance écrite devant la séance ne change aucune étape", () => {
    const q = QUALITE_T.fr;
    const etapes = (corps: string) => buildWorkoutDescription("Allure spécifique objectif", PLAN_T.fr.qualiteDetail(20, corps, 10, false, false), "Spécifique Qualité", null, VMA, 15, 10, "Garmin", null)!
      .description.split("\n").filter((l) => /^(- |\d+x)/.test(l));
    for (const [nom, f] of [["1 km", (c: string) => q.spec1km(c, 5, TENABLE)], ["1500 m", (c: string) => q.spec1500(c, 3, TENABLE)],
      ["2 km", (c: string) => q.spec2km(c, 2, TENABLE)], ["3 km", (c: string) => q.spec3km(c, TENABLE)]] as const) {
      for (const d of ["5 km", "10 km", "21,1 km"]) assert.deepEqual(etapes(f(d)), etapes(f("Course Test")), `${nom}, ${d} : la montre lit la distance de la course`);
    }
    // 1 km à 3'57 = 237 s, cinq fois, dans la fourchette de l'allure permise.
    assert.equal(etapes(q.spec1km("5 km", 5, TENABLE)).filter((l) => /^- 237s 3:52-4:02 pace/.test(l)).length, 5);
  });

  await test("séance dure : huit minutes en zone 4 ; une sortie longue ou un trail en demande 15 % en plus", () => {
    assert.equal(zone4Dure([600, 300, 700, 480, 0]), true);
    assert.equal(zone4Dure([600, 300, 700, 479, 0]), false);
    assert.equal(zone4Dure([0, 0, 3000, 0, 0]), false, "une heure en zone 3");
    assert.equal(zone4Dure(null), false, "zones inconnues");
    assert.equal(zone4Dure([3000, 3000, 1000, 600, 0], true), false, "la dérive d'une sortie longue");
    assert.equal(zone4Dure([2000, 2000, 1000, 1000, 200], true), true);
  });

  await test("les qualités prescrites : chacune prend une sortie dure, la plus proche, et une seule", () => {
    const h = (p: string[], d: string[]) => [...qualitesHonorees(p, d, 2)].sort();
    assert.deepEqual(h(["2026-01-05"], ["2026-01-05", "2026-01-06"]), ["2026-01-05"], "une séance en excuse deux");
    assert.deepEqual(h(["2026-01-05", "2026-01-07"], ["2026-01-06", "2026-01-07"]), ["2026-01-06", "2026-01-07"]);
    assert.deepEqual(h(["2026-01-05"], ["2026-01-08"]), [], "trois jours après, ce n'est plus la même séance");
    assert.deepEqual(h([], ["2026-01-05"]), []);
    assert.deepEqual(h(["2026-01-05"], ["2026-01-04", "2026-01-05"]), ["2026-01-05"], "la voisine passe avant la séance du jour");
  });

  await test("la cause : les séances dures seulement si elles dominent et restent minoritaires", () => {
    const f = { zones: [600, 2400, 0, 0], nature: "footing" as const }, s = { zones: [200, 700, 2000, 50], nature: "footing" as const };
    const r = { zones: [600, 300, 900, 1200], nature: "rapide" as const }, q = { ...r, nature: "qualite" as const };
    assert.equal(causeIntensite([f, f, f, r]), "sorties");
    assert.equal(causeIntensite([f, f, f, q]), "qualites");
    assert.equal(causeIntensite([f, f, f, f, r, q, q]), "qualites", "on reproche ses sorties à qui suit son plan");
    assert.equal(causeIntensite([f, f, f, f, r, r, q]), "sorties");
    assert.equal(causeIntensite([f, f, s, s, r]), "footings", "les footings portent la plus grande part");
    assert.equal(causeIntensite([f, r, r]), "footings", "qui court vite presque à chaque fois doit ralentir");
    assert.equal(causeIntensite([f, f, f]), "footings");
  });

  await test("le footing du plan nomme la bonne cause, dans les cinq langues, et la part ne change pas", async () => {
    const pourquoi = async (s: Ligne[], autres: Ligne[] = []) => {
      const ctx = await contexte(null, s, {}, autres);
      assert.ok((ctx.tooMuchIntensity ?? 0) > 25, `le montage ne dépasse pas le seuil (${ctx.tooMuchIntensity})`);
      return { ctx, d: buildWeekPlan(ctx).find((x) => x.type === "Endurance" && /zone 3 et plus/.test(x.why))! };
    };
    const jours = [2, 4, 6, 9];
    const rapides = await pourquoi(seances(Object.fromEntries(jours.map((n) => [n, { ...RAPIDE, hr_zone_seconds: [200, 200, 900, 1400, 300] }]))));
    assert.equal(rapides.ctx.causeIntensite, "sorties");
    const mots = { fr: /sorties rapides/, en: /fast runs/, de: /schnellen Läufen/, es: /salidas rápidas/, pt: /saídas rápidas/ };
    for (const l of LANGUES) assert.match(l === "fr" ? rapides.d.why : rapides.d.i18n![l]!.why, mots[l]);
    assert.doesNotMatch(rapides.d.why, /footings sont courus trop vite/);
    const soutenus = Object.fromEntries([1, 2, 4, 6, 8, 9, 11].map((n) => [n, SOUTENU]));
    const lents = await pourquoi(seances(soutenus));
    assert.equal(lents.ctx.causeIntensite, "footings");
    assert.match(lents.d.why, /footings sont courus trop vite/);
    assert.doesNotMatch(lents.ctx.text, /excellente discipline/, "des footings trop rapides sont félicités");
    // Les mêmes sorties vives, mais le plan demandait un footing ces jours-là.
    const prevus = jours.map((n) => ({ user_id: "u", type: "coach_session", data: { date: ilYa(n), sessionType: "Endurance", tags: [] } }));
    const desobeis = await pourquoi(seances(Object.fromEntries(jours.map((n) => [n, { ...RAPIDE, hr_zone_seconds: [200, 200, 900, 1400, 300] }]))), prevus);
    assert.equal(desobeis.ctx.causeIntensite, "footings", "un footing prévu et couru en zone 4 est excusé");
    // Les mêmes encore, mais c'étaient les qualités du plan : rien à lui reprocher.
    const qualites = jours.map((n) => ({ user_id: "u", type: "coach_session", data: { date: ilYa(n), sessionType: "VMA", tags: ["qualité"] } }));
    const fidele = await pourquoi(seances(Object.fromEntries(jours.map((n) => [n, { ...RAPIDE, hr_zone_seconds: [200, 200, 900, 1400, 300] }]))), qualites);
    assert.equal(fidele.ctx.causeIntensite, "qualites", "on reproche ses séances à qui suit son plan");
    // Une qualité prescrite pour aujourd'hui ou demain n'excuse pas la sortie d'hier.
    const vives = seances(Object.fromEntries([1, 4, 6, 9].map((n) => [n, { ...RAPIDE, hr_zone_seconds: [200, 200, 900, 1400, 300] }])));
    for (const n of [0, -1]) assert.equal((await contexte(null, vives, {}, [{ ...qualites[0], data: { ...qualites[0].data, date: ilYa(n) } }, ...qualites.slice(1, 2)])).causeIntensite, "sorties", `prescription à J${-n}`);
    for (const l of LANGUES) assert.equal((l === "fr" ? fidele.d.why : fidele.d.i18n![l]!.why).includes(PLAN_T[l].enduranceWhyQualites(String(fidele.ctx.tooMuchIntensity))), true, l);
  });

  await test("sortie longue à bloc courue comme prescrite : elle espace la suite, sans place de qualité ni reproche", async () => {
    const bloc = { avg_hr: 146, duration_seconds: 3480, distance_km: 13, hr_zone_seconds: [900, 1500, 360, 720, 0] };
    const s = seances({ 2: bloc }), presc = (tags: string[]) => [{ user_id: "u", type: "coach_session", data: { date: ilYa(2), sessionType: "Sortie longue", tags } }];
    const avec = await contexte(TROP, s, {}, presc(["Spécifique"])), sans = await contexte(TROP, s, {}, presc(["Z2"]));
    assert.equal(avec.lastHardDaysAgo, 2, "elle n'espace plus la suite");
    assert.ok(!avec.qualiteRecente!.jours.includes(ilYa(2)), "elle prend une place de qualité");
    assert.ok(sans.qualiteRecente!.jours.includes(ilYa(2)), "une longue facile courue vite n'est plus comptée");
    const deux = Object.fromEntries([2, 9].map((n) => [n, { ...bloc, hr_zone_seconds: [100, 100, 8000, 1800, 0] }]));
    const longues = [2, 9].map((n) => ({ user_id: "u", type: "coach_session", data: { date: ilYa(n), sessionType: "Sortie longue", tags: ["Spécifique"] } }));
    assert.equal((await contexte(null, seances(deux), {}, longues)).causeIntensite, "qualites");
  });

  const base: Parameters<typeof computeQualityBudget>[0] = {
    level: "confirme", goal: "5k", phase: "SPÉCIFIQUE", noHistory: false, pains: [], seancesRecentes: 20, hrvDown: false, hrvUp: false,
    badNight: false, acr: 1, tsb: 0, rpeHigh: false, rpeAvg: null, hardTimePct: null, fadeSec: null, plateau: false, noMaxEffort: false,
    runYears: 8, weightLossMaxQuality: null, hasObjective: true, daysToRace: 24, isShortGoal: true };

  await test("la même séance ne coûte qu'une séance de qualité ; deux signaux distincts en coûtent deux", () => {
    const q = (o: Partial<typeof base>) => computeQualityBudget({ ...base, ...o });
    assert.equal(q({}).qBudget, 3);
    assert.equal(q({ hardTimePct: 26, fadeSec: 11 }).qBudget, 1, "la protection est affaiblie");
    assert.equal(q({ hardTimePct: 26, fadeSec: 11, decrochageDejaCompte: true }).qBudget, 2);
    assert.equal(q({ hardTimePct: 26, fadeSec: 11, decrochageDejaCompte: true }).easeReasons.length, 2, "un des deux motifs est tu");
    assert.equal(q({ hardTimePct: 25, fadeSec: 11, decrochageDejaCompte: true }).qBudget, 2, "le décrochage ne coûte plus rien");
    for (const causeI of ["footings", "sorties"] as const) assert.equal(q({ hardTimePct: 40, causeIntensite: causeI }).qBudget, 2, "la cause change la déduction");
    assert.match(q({ hardTimePct: 40, causeIntensite: "sorties" }).easeReasons[0], /sorties rapides/);
    assert.match(q({ hardTimePct: 40, causeIntensite: "qualites" }).easeReasons[0], /séances de qualité/);
  });

  await test("un motif affiché coûte une séance sous chaque plafond d'ancienneté", () => {
    for (const runYears of [2, 8, null]) {
      const q = (o: Partial<typeof base>) => computeQualityBudget({ ...base, runYears, ...o }).qBudget;
      assert.equal(q({ hardTimePct: 26 }), q({}) - 1, `${runYears} ans : la part d'intensité ne coûte rien`);
      assert.equal(q({ hardTimePct: 26, fadeSec: 11, decrochageDejaCompte: true }), q({ hardTimePct: 26 }), `${runYears} ans`);
      assert.ok(q({ hardTimePct: 45, fadeSec: 40 }) >= 1, "en préparation, il reste une séance");
    }
  });

  await test("« déjà compté » : seulement si la part repasse sous le seuil sans la séance de la série", () => {
    const f = (date: string) => ({ date, zones: [2000, 1000, 0, 0] }), r = (date: string) => ({ date, zones: [500, 500, 1000, 1000] });
    const une = [f("2026-01-01"), f("2026-01-02"), r("2026-01-03")];
    assert.equal(intensiteDueALaSerie(une, "2026-01-03", 25), true);
    assert.equal(intensiteDueALaSerie([...une, r("2026-01-04"), r("2026-01-05")], "2026-01-03", 25), false);
    assert.equal(intensiteDueALaSerie(une, "2026-01-09", 25), false, "une série absente des sorties lues");
    assert.equal(intensiteDueALaSerie(une, null, 25), false);
  });

  await test("dans le contexte : la série qui fait à elle seule dépasser le seuil ne coûte qu'une fois", async () => {
    const serie = (n: number) => ({ last_quality_exec: { date: ilYa(n), repsSec: [240, 242, 250, 252], avgHr: 180, fadeSec: 11 } });
    // Moins de 30 km : à partir de là, elle se récupère comme une course (26/12/2026) et plus aucune séance dure ne se pose.
    // Une seule très grosse séance le jour de la série, contre la même répartie sur deux jours.
    const grosse = { avg_hr: 175, tss: 160, duration_seconds: 14000, distance_km: 29, hr_zone_seconds: [1000, 1000, 6000, 6000, 0] };
    const seule = await contexte(TROP, seances({ 5: grosse }), serie(5));
    assert.ok((seule.tooMuchIntensity ?? 0) > 25, "montage");
    const autre = await contexte(TROP, seances({ 5: grosse, 9: grosse }), serie(5));
    assert.equal(seule.weekPlan.qBudget, autre.weekPlan.qBudget + 1, `${seule.weekPlan.qBudget} contre ${autre.weekPlan.qBudget}`);
  });

  await test("une sortie continue coupée tous les kilomètres n'est pas une série", () => {
    const tour = (sec: number, zone: number): IntervalleIcu => ({ zone, average_speed: 1000 / sec, moving_time: sec, distance: 1000 });
    const continue_ = [tour(300, 1), tour(298, 1), tour(246, 4), tour(244, 4), tour(262, 3), tour(243, 4), tour(248, 4), tour(264, 4)];
    assert.equal(serieDeRepetitions(continue_), null);
    const recup: IntervalleIcu = { zone: 1, average_speed: 2, moving_time: 90, distance: 180 };
    const residu: IntervalleIcu = { zone: 1, average_speed: 3, moving_time: 1, distance: 3 };
    const avec = (r: IntervalleIcu) => [246, 244, 248, 262].flatMap((s) => [tour(s, 4), r]);
    assert.deepEqual(serieDeRepetitions(avec(recup))?.reps.map((r) => r.allureSec), [246, 244, 248, 262]);
    assert.equal(serieDeRepetitions(avec(residu)), null, "un résidu d'une seconde passe pour une récupération");
    // Récupération debout : la montre se met en pause, et le tour porte un temps écoulé plus long que le temps couru.
    const debout = (arret: number) => [246, 244, 248, 262].map((s) => ({ ...tour(s, 4), elapsed_time: s + arret }));
    assert.equal(serieDeRepetitions(debout(80))?.reps.length, 4, "un fractionné avec récupération debout est perdu");
    assert.equal(serieDeRepetitions(debout(8)), null, "un feu rouge n'est pas une récupération");
    // Deux séries de trois sans récupération lue entre certains tours : la majorité tranche.
    assert.ok(serieDeRepetitions([tour(240, 4), recup, tour(240, 4), recup, tour(240, 4), tour(242, 4)]));
  });

  console.log(`\n${passed} test(s) passé(s), ${fails.length} échec(s)`);
  if (fails.length) { for (const f of fails) console.log("  ✗ " + f); process.exit(1); }
}
main().catch((e) => { console.error(e); process.exit(1); });
