// LA RÈGLE DU SOMMEIL ET DE LA VFC (21/12/2026) : une mauvaise nuit change aujourd'hui ; plusieurs nuits
// changent l'intensité de la semaine ; une VFC trop peu mesurée ne change rien. Cas qui l'a fait écrire :
// montre portée une nuit sur deux, « VFC sous sa base » sur trois mesures, sortie longue de J+6 raccourcie.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { buildAthleteContext } from "../src/lib/ai/coachContext";
import { buildWeekPlan } from "../src/lib/ai/autoPlan";
import { computeQualityBudget, MOTIF_SOMMEIL, MOTIF_VFC } from "../src/lib/coach/qualityBudget";
import { duretePrevue, jourDesNuits, nuitDegradee, nuitsRepetees, porteeNuitTardive, tendanceVfc } from "../src/lib/coach/recuperation";
import { ZONE_NORMALE_VFC } from "../src/lib/health/vfc";
import { VFC_ZONE_PCT } from "../src/lib/coach/recuperation";
import { decaleJour } from "../src/lib/streak/compute";
import { aujourdhui, FUSEAU_DEFAUT } from "../src/lib/time/fuseau";

let passed = 0; const fails: string[] = [];
async function test(nom: string, f: () => void | Promise<void>) {
  try { await f(); passed++; console.log("  ✓ " + nom); } catch (e) { fails.push(nom); console.log("  ✗ " + nom + "\n    " + (e as Error).message); }
}
const sansCommentaires = (c: string) => c.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
const J = "2026-12-21";
const vfc = (paires: [number, number][]) => paires.map(([n, ms]) => ({ date: decaleJour(J, -n), hrv_ms: ms }));
const REF = [7, 9, 11, 13, 16, 19, 22].map((n) => [n, 100] as [number, number]);

type Ligne = Record<string, unknown>;
/** Faux client de lecture : `eq` et bornes sur les colonnes présentes, tri, limite. */
function faux(tables: Record<string, Ligne[]>) {
  return { from(t: string) {
    let l = [...(tables[t] ?? [])]; const q: Record<string, unknown> = {};
    for (const m of ["select", "not", "ilike", "or", "neq", "is", "in"]) q[m] = () => q;
    q.eq = (c: string, v: unknown) => { l = l.filter((x) => !(c in x) || x[c] === v); return q; };
    const borne = (ok: (a: string, b: string) => boolean) => (c: string, v: unknown) => { l = l.filter((x) => !(c in x) || ok(String(x[c]), String(v))); return q; };
    q.gte = borne((a, b) => a >= b); q.lte = borne((a, b) => a <= b); q.gt = borne((a, b) => a > b); q.lt = borne((a, b) => a < b);
    q.order = (c: string, o?: { ascending?: boolean }) => { l.sort((a, b) => String(a[c] ?? "").localeCompare(String(b[c] ?? "")) * (o?.ascending === false ? -1 : 1)); return q; };
    q.limit = (n: number) => { l = l.slice(0, n); return q; };
    q.single = q.maybeSingle = async () => ({ data: l[0] ?? null, error: null });
    q.then = (ok: (v: unknown) => unknown, ko: (e: unknown) => unknown) => Promise.resolve({ data: l, error: null }).then(ok, ko);
    return q;
  } } as never;
}
const JOUR = aujourdhui(FUSEAU_DEFAUT);
const ilYa = (n: number) => decaleJour(JOUR, -n);
const profil = { id: "u", preferred_language: "fr", full_name: "Camille", age: 32, gender: "male", weight_kg: 68, height_cm: 178, max_hr: 188, resting_hr: 50,
  days_per_week: 6, available_days: [0, 1, 2, 3, 4, 5, 6], health_conditions: [], injury_zones: [], health_declared: true, running_years: 8 };
const seances = Array.from({ length: 40 }, (_, i) => i + 1).filter((n) => n % 3 !== 0).map((n) => ({ id: `s${n}`, user_id: "u", date: ilYa(n), type: "easy", sport: "run",
  distance_km: 10, duration_seconds: 3000, avg_hr: 135, max_hr: 150, tss: [40, 55, 70, 45][n % 4], hr_zone_seconds: [1500, 1400, 100, 0, 0] }));
const nuit = (n: number, min: number, score: number) => ({ user_id: "u", date: ilYa(n), total_sleep_min: min, sleep_score: score });
const BONNES = Array.from({ length: 14 }, (_, n) => nuit(n, 450, 84));
const contexte = (sleep: Ligne[], hrv: [number, number][] = [], plus: Ligne = {}, courses: Ligne[] = seances) => buildAthleteContext(faux({ profiles: [{ ...profil, ...plus }], workouts: courses, sleep_data: sleep,
  performance_baselines: [{ user_id: "u", vma_kmh: 17, tested_at: ilYa(20) }], notifications: [], hrv_data: hrv.map(([n, rmssd]) => ({ user_id: "u", date: ilYa(n), rmssd, sdnn: null })) }), "u");
const midi = (jour: string) => new Date(`${jour}T12:00:00Z`);

(async () => {
  await test("cas réel : trois mesures en sept jours ne font pas une tendance", () => {
    const reel = vfc([[0, 71], [5, 58], [6, 71], [7, 69], [8, 66], [13, 82], [14, 82], [15, 60], [16, 71], [17, 69], [18, 50], [19, 64], [20, 55]]);
    assert.deepEqual(tendanceVfc(reel, J, false), { sens: null, recentes: 3, reference: 10 });
  });
  await test("les deux minimums : 4 mesures récentes et 7 de référence ; la zone est ± 6 %, bornes comprises", () => {
    const r = (ms: number, n = 4, ref = REF) => tendanceVfc(vfc([...[0, 2, 4, 6].slice(0, n).map((d) => [d, ms] as [number, number]), ...ref]), J, false).sens;
    assert.equal(r(92), "baisse"); assert.equal(r(95), "stable"); assert.equal(r(94), "stable"); assert.equal(r(107), "hausse"); assert.equal(r(105), "stable");
    assert.equal(r(80, 3), null, "3 mesures récentes suffisent"); assert.equal(r(80, 4, REF.slice(1)), null, "6 mesures de référence suffisent");
    assert.equal(VFC_ZONE_PCT, ZONE_NORMALE_VFC * 100, "la tendance et la carte VFC n'ont plus la même zone normale");
  });
  await test("une matinée normale ne lève pas une baisse ; deux de suite, avec un sommeil correct, la lèvent", () => {
    const une = vfc([[0, 98], [1, 70], [2, 70], [3, 70], ...REF]), deux = vfc([[0, 98], [1, 98], [2, 70], [3, 70], ...REF]);
    assert.equal(tendanceVfc(une, J, false).sens, "baisse"); assert.equal(tendanceVfc(deux, J, false).sens, "stable");
    assert.equal(tendanceVfc(deux, J, true).sens, "baisse", "un mauvais sommeil n'empêche plus la levée");
    assert.equal(tendanceVfc(vfc([[0, 98], [4, 98], [5, 60], [6, 60], ...REF]), J, false).sens, "baisse", "deux mesures à quatre jours d'écart lèvent la baisse");
  });
  await test("mauvaise nuit, nuits répétées, nuit du jour pas encore arrivée", () => {
    assert.equal(nuitDegradee({ sleep_score: 59 }), true); assert.equal(nuitDegradee({ total_sleep_min: 359 }), true);
    assert.equal(nuitDegradee({ sleep_score: 60, total_sleep_min: 360 }), false); assert.equal(nuitDegradee({}), false); assert.equal(nuitDegradee(null), false);
    const n = (d: number, min: number) => ({ date: decaleJour(J, -d), total_sleep_min: min });
    assert.equal(nuitsRepetees([n(0, 300), n(1, 450), n(2, 300)], J), true); assert.equal(nuitsRepetees([n(0, 300), n(1, 450), n(3, 300)], J), false);
    assert.equal(jourDesNuits([n(0, 300)], J), J); assert.equal(jourDesNuits([n(1, 300)], J), decaleJour(J, -1));
  });
  await test("une nuit arrivée tard : 13 h 59 libre, 14 h plus facile seulement, 20 h demain", () => {
    assert.deepEqual([0, 13, 14, 19, 20, 23].map(porteeNuitTardive), ["libre", "libre", "plus_facile", "plus_facile", "demain", "demain"]);
    const d = (type: string, title = "x") => duretePrevue({ type, title });
    assert.ok(d("VMA") > d("VMA", "VMA courte (allégée)") && d("VMA", "VMA (allégée)") > d("Endurance") && d("Endurance") > d("Récup") && d("Récup") > d("Repos"));
    // Le test VMA, « 6 min à fond », coûte une séance dure : compté comme un footing, il restait après une nuit courte reçue à 15 h (29/12/2026).
    assert.equal(d("Test"), d("VMA"), "le test VMA pèse comme une VMA");
  });
  const Q = { level: "confirme" as const, goal: "10k" as const, phase: "DÉVELOPPEMENT", noHistory: false, pains: [] as string[], hrvDown: false, hrvUp: false, badNight: false,
    acr: 1, tsb: 0, rpeHigh: false, rpeAvg: null, hardTimePct: null, fadeSec: null, plateau: false, noMaxEffort: false, runYears: 8, weightLossMaxQuality: null,
    hasObjective: false, daysToRace: null, isShortGoal: false };
  await test("budget de la semaine : une mauvaise nuit ne coûte rien, plusieurs coûtent une séance, une seule fois", () => {
    const b = computeQualityBudget(Q);
    assert.deepEqual(computeQualityBudget({ ...Q, badNight: true }), b);
    const s = computeQualityBudget({ ...Q, sommeilSemaine: true });
    assert.equal(s.qBudget, b.qBudget - 1); assert.deepEqual(s.easeReasons, [MOTIF_SOMMEIL]);
    assert.deepEqual(computeQualityBudget({ ...Q, hrvDown: true }).easeReasons, [MOTIF_VFC]);
  });
  await test("moteur : une mauvaise nuit allège AUJOURD'HUI, les jours 1 à 6 ne bougent pas", async () => {
    // Des sorties de 15 km : raccourcie d'un cinquième, même en semaine allégée, la sortie longue garde les 12 km sous lesquels elle n'est plus « progressive ».
    const grandes = seances.map((x) => ({ ...x, distance_km: 15, duration_seconds: 4500 }));
    const bonne = await contexte(BONNES, [], {}, grandes), mauvaise = await contexte([nuit(0, 330, 45), ...BONNES.slice(1)], [], {}, grandes);
    assert.ok(mauvaise.volume.longRunKm >= 12, "prémisse : sortie longue trop courte pour être progressive");
    assert.equal(bonne.readiness.level, "vert"); assert.equal(mauvaise.readiness.level, "orange");
    assert.equal(mauvaise.weekPlan.qBudget, bonne.weekPlan.qBudget);
    let vus = 0;
    for (let d = 0; d < 7; d++) {
      const depart = decaleJour(JOUR, d), a = buildWeekPlan(bonne, midi(depart)), b = buildWeekPlan(mauvaise, midi(depart));
      // J+1 et J+2 compris ; seule une sortie longue de J0 à J+2 peut raccourcir (testé plus bas).
      const titres = (p: typeof a) => p.filter((x) => x.date > depart).map((x) => `${x.date} ${x.type} ${x.title}`);
      assert.deepEqual(titres(b), titres(a), `départ ${depart}`);
      const avant = a.find((x) => x.date === depart)!, apres = b.find((x) => x.date === depart)!;
      if (/VMA|Seuil|Spécifique|Sortie longue/.test(avant.type)) { vus++; assert.ok(duretePrevue(apres) < duretePrevue(avant), `départ ${depart} : ${avant.title} → ${apres.title}`); }
    }
    assert.ok(vus > 0, "aucun départ ne pose de séance dure le jour même : le test ne prouve rien");
  });
  await test("moteur : la nuit d'HIER, mauvaise, ne passe plus pour celle d'aujourd'hui", async () => {
    const hier = await contexte([nuit(1, 330, 45), ...BONNES.slice(2)]);
    assert.equal(hier.readiness.level, "vert"); assert.match(hier.text, /nuit dernière pas reçue de la montre/);
  });
  await test("moteur : la sortie longue proche est raccourcie par le sommeil, la lointaine reste entière", async () => {
    const c = await contexte([nuit(0, 330, 45), ...BONNES.slice(1)]);
    assert.ok(c.volume.longRunKm < c.volume.longRunPlanned, "témoin : le verdict orange raccourcit"); assert.equal(c.volume.longueLoin?.km, c.volume.longRunPlanned);
    const vus = new Set<string>();
    for (let d = 0; d < 7; d++) {
      const depart = decaleJour(JOUR, d), i = buildWeekPlan(c, midi(depart)).filter((x) => !x.moment || x.moment !== "matin").find((x) => x.type === "Sortie longue");
      if (!i) continue;
      const loin = i.date > decaleJour(depart, 2), km = loin ? c.volume.longueLoin!.km : c.volume.longRunKm;
      vus.add(loin ? "loin" : "près");
      assert.ok(i.tags.some((t) => t.includes(String(km))), `départ ${depart}, longue le ${i.date} : attendu ${km} km, lu ${i.tags.join(" ")}`);
      assert.equal(/RACCOURCIE/.test(i.why), !loin && i.title === "Sortie longue", `départ ${depart} : ${i.why.slice(0, 90)}`);
    }
    assert.deepEqual([...vus].sort(), ["loin", "près"]);
  });
  await test("moteur : plusieurs nuits retirent une séance APRÈS les plafonds, ou allègent la dernière", async () => {
    const dette = [0, 1, 2].map((n) => nuit(n, 250, 45)).concat(BONNES.slice(3));
    const dures = (p: ReturnType<typeof buildWeekPlan>) => p.filter((x) => /^(VMA|Seuil|Spécifique)$/.test(x.type));
    for (const plus of [{}, { running_years: 2 }]) {
      const c = await contexte(dette, [], plus), sain = await contexte(BONNES, [], plus);
      assert.equal(c.readiness.level, "orange"); assert.equal(c.weekPlan.recup?.retrait, 1); assert.equal(sain.weekPlan.recup, undefined);
      let deuxVersUn = 0;
      for (let d = 0; d < 7; d++) {
        const depart = midi(decaleJour(JOUR, d)), a = dures(buildWeekPlan(sain, depart)).length, b = dures(buildWeekPlan(c, depart)).length;
        assert.ok(b <= Math.max(1, a - 1), `départ +${d} (${JSON.stringify(plus)}) : ${a} → ${b}`); if (a >= 2 && b < a) deuxVersUn++;
      }
      assert.ok(deuxVersUn > 0, "aucune semaine à deux séances dures : le test ne prouve rien");
    }
    // Trois jours de course par semaine : une seule séance dure, gardée mais raccourcie, avec le vrai motif.
    const trois = await contexte(dette, [], { days_per_week: 3 });
    let gardees = 0;
    for (let d = 0; d < 7; d++) for (const x of dures(buildWeekPlan(trois, midi(decaleJour(JOUR, d))))) {
      gardees++; assert.match(x.title, /allégée/); if (x.date > decaleJour(JOUR, d)) assert.match(x.why, /récupère mal en ce moment \(.*sommeil/);
    }
    assert.ok(gardees > 0, "la dernière séance dure a disparu");
  });
  await test("moteur : fatigué, jamais PLUS de séances dures que reposé (la longue raccourcie ne libère pas de place)", async () => {
    const dures = (p: ReturnType<typeof buildWeekPlan>) => p.filter((x) => /^(VMA|Seuil|Spécifique)$/.test(x.type));
    let sensibles = 0;
    for (const km of [5, 6, 7, 8]) for (const jours of [[1, 3, 5, 0], [0, 1, 2, 3, 4, 5, 6]]) {
      const petites = Array.from({ length: 28 }, (_, i) => ({ ...seances[0], id: `p${i}`, date: ilYa(i * 2 + 1), distance_km: km, duration_seconds: km * 300, tss: 30 }));
      const plus = { days_per_week: 4, available_days: jours };
      const sain = await contexte(BONNES, [], plus, petites);
      for (const nuits of [[nuit(0, 330, 45), ...BONNES.slice(1)], [0, 1, 2].map((n) => nuit(n, 250, 45)).concat(BONNES.slice(3))]) {
        const las = await contexte(nuits, [], plus, petites);
        if (las.volume.longRunKm < las.volume.longRunPlanned) sensibles++;
        for (let d = 0; d < 7; d++) {
          const depart = midi(decaleJour(JOUR, d)), a = dures(buildWeekPlan(sain, depart)), b = dures(buildWeekPlan(las, depart));
          assert.ok(b.length <= a.length, `${km} km, départ +${d} : ${a.map((x) => x.type)} → ${b.map((x) => x.type)}`);
          if (las.weekPlan.recup && a.length && b.length) assert.ok(b.length < a.length || b.every((x) => /allégée/.test(x.title)), `${km} km, départ +${d} : la dette ne retire ni n'allège rien`);
        }
      }
    }
    assert.ok(sensibles > 0, "aucune sortie longue raccourcie : le test ne prouve rien");
  });
  await test("budget : plusieurs nuits comptent dans le double signal, et n'effacent pas une alerte de charge", () => {
    const prep = { ...Q, hasObjective: true, daysToRace: 60, hrvDown: true, sommeilSemaine: true, rpeHigh: true, rpeAvg: 8, acr: 2, tsb: -35 };
    assert.equal(computeQualityBudget(prep).qBudget, 0, "le plancher de préparation rend une séance malgré le double signal");
    assert.equal(computeQualityBudget({ ...Q, hrvUp: true, sommeilSemaine: true, acr: 2, tsb: -35 }).bodySaysFresh, false);
  });
  await test("moteur : montre portée une nuit sur deux, aucun malus, et le coureur le lit", async () => {
    const maigre = await contexte(BONNES, [[0, 71], [5, 58], [6, 71], [7, 82], [8, 82], [13, 82], [14, 82], [15, 80], [16, 81], [17, 79]]);
    const sans = await contexte(BONNES);
    assert.equal(maigre.readiness.level, sans.readiness.level); assert.equal(maigre.weekPlan.qBudget, sans.weekPlan.qBudget); assert.equal(maigre.volume.longRunKm, sans.volume.longRunKm);
    assert.match(maigre.readiness.note?.fr ?? "", /3 mesure\(s\) ces 7 jours/);
    assert.ok(![...maigre.readiness.reasons, ...maigre.readiness.reasonsAll.map((r) => r.fr)].some((r) => /trop peu/.test(r)), "la note sert de motif à une séance raccourcie");
    assert.equal(sans.readiness.note, undefined, "qui n'a pas de VFC lit un message sur la VFC");
  });
  await test("moteur : une vraie baisse retire une séance de qualité et allège, et le double signal reste rouge", async () => {
    const baisse: [number, number][] = [[0, 85], [2, 85], [4, 85], [6, 85], ...REF];
    const b = await contexte(BONNES, baisse), s = await contexte(BONNES);
    assert.equal(b.readiness.level, "jaune"); assert.ok(b.weekPlan.qBudget < s.weekPlan.qBudget);
    assert.equal((await contexte([nuit(0, 330, 45), ...BONNES.slice(1)], baisse)).readiness.level, "rouge");
  });
  await test("câblage : après 14 h le jour 0 ne se durcit pas ; une chute de VFC n'efface pas la charge", () => {
    const coach = sansCommentaires(readFileSync("src/lib/ai/autoCoach.ts", "utf8"));
    assert.match(coach, /if \(opts\.parLaNuit && porteeNuitTardive\(heureDe\(maintenant, ctx\.fuseau \?\? FUSEAU_DEFAUT\)\) !== "libre"\)/);
    assert.match(coach, /nuitTropTard = ePrevue != null \|\| dure\(semaineMoteur\.filter\(\(d\) => d\.date === today\)\) >= avant;/);
    assert.match(coach, /const from = dayZeroFrozen \? decaleJour\(today, 1\) : today;/, "deux séances le jour 0 : une position dans le tableau ne vaut pas une date");
    assert.match(coach, /const longueLoinPosee = semaineMoteur\.some\(\(d\) => d\.type === "Sortie longue" && d\.date > decaleJour\(today, 2\)\);/);
    // Une seule exception au gel : la sortie longue déclarée faite la veille (ou ce « oui » annulé), sans aucune course aujourd'hui (28/12/2026).
    assert.match(coach, /const dayZeroFrozen = eDone != null \|\| \(\(doneToday\?\.length \?\? 0\) > 0 && !longueACorriger\) \|\| nuitTropTard;/);
    assert.match(coach, /let longueACorriger = false;\s*if \(\(ctx\.weekPlan\.longueAvancee === 1 \|\| ctx\.weekPlan\.longueRendue\) && !eDone && \(doneToday\?\.length \?\? 0\) > 0 && !\(ctx\.sortiesRecentes \?\? \[\]\)\.includes\(today\)\) \{/);
    assert.equal((coach.match(/longueACorriger = /g) ?? []).length, 3, "la journée entamée se dégèle ailleurs");
    assert.match(sansCommentaires(readFileSync("src/lib/ai/coachContext.ts", "utf8")), /hrvUp: tendance\.sens === "hausse" && !vfcAigue/);
  });

  console.log(`\nregle-sommeil : ${passed} réussi(s), ${fails.length} échec(s)`);
  if (fails.length) process.exit(1);
})();
