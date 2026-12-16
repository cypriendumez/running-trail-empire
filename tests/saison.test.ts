/**
 * LA SAISON À PLUSIEURS PICS (Cyprien, 05/11/2026 : « pour l'élite : les saisons à
 * plusieurs pics »).
 *
 * Avant : le coach ne connaissait que l'objectif déclaré. Les courses du calendrier
 * n'existaient que sur l'écran — une VMA pouvait tomber le jour d'une course inscrite —,
 * ajouter une course depuis la page Courses REMPLAÇAIT l'objectif, une VMA inconnue était
 * remplacée par 14 km/h pour prédire le chrono, et une course sans date partait au
 * calendrier dans 60 jours. Ces tests gardent la saison : priorités A/B/C, la course A la
 * plus proche visée, B avec mini-affûtage et récupération, C à la place d'une qualité.
 *
 *   npx tsx tests/saison.test.ts
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { buildAthleteContext, type AthleteContext } from "../src/lib/ai/coachContext";
import { buildWeekPlan } from "../src/lib/ai/autoPlan";
import { PLAN_T } from "../src/lib/ai/planI18n";
import { courseCEcarteeDe } from "../src/lib/coach/courseCEcartee";
import { prioriteDe, coursesDeSaison, prochaineCourseA, courseSecondaireDeLaSemaine, coursesPassees } from "../src/lib/coach/saison";
import { aujourdhui, FUSEAU_DEFAUT } from "../src/lib/time/fuseau";

let passed = 0; const fails: string[] = [];
async function test(nom: string, fn: () => void | Promise<void>) {
  try { await fn(); passed++; console.log("  ✓ " + nom); }
  catch (e) { fails.push(`${nom} — ${(e as Error).message}`); console.log("  ✗ " + nom + "\n      " + (e as Error).message); }
}
/** Le source sans ses commentaires — sans couper les `://` des adresses. */
const codeNu = (p: string) => readFileSync(p, "utf8").replace(/\/\*[\s\S]*?\*\//g, "")
  .split("\n").map((l) => l.replace(/(^|[^:])\/\/.*$/, "$1")).join("\n");

type Ligne = Record<string, unknown>;
/** Faux client PostgREST en mémoire : eq, gte, lte, in, order, limit, single, maybeSingle. */
function fauxClient(tables: Record<string, Ligne[]>) {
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
  id: "u", preferred_language: "fr", full_name: "Test", age: 30, gender: "male", weight_kg: 66, days_per_week: 6,
  available_days: [0, 1, 2, 3, 4, 5, 6], health_conditions: [], injury_zones: [], health_declared: true, running_years: 6,
};
const BASE = [{ user_id: "u", vma_kmh: 18, max_hr: 195, resting_hr: 45, tested_at: ilYa(30) }];
/** ~60 km par semaine depuis dix semaines. */
const SEANCES = Array.from({ length: 70 }, (_, k) => k + 1).filter((k) => k % 7 !== 3).map((k) => ({
  user_id: "u", date: ilYa(k), type: "easy", sport: "run", distance_km: 10, duration_seconds: 3000,
  avg_hr: 140, max_hr: 155, tss: 55, hr_zone_seconds: [900, 2100, 0, 0, 0],
}));
const objectif = (race: string, n: number, distanceKm: number) => ({ user_id: "u", type: "race_objective",
  data: { race, raceDate: ilYa(n), distanceKm, targetTime: "3h00", targetSeconds: 10800, targetPace: "4'16/km" } });
const planifiee = (name: string, n: number, distanceKm: number, priorite?: string) => ({ user_id: "u", type: "planned_race",
  created_at: `${AUJOURDHUI}T10:00:00Z`, data: { name, date: ilYa(n), distanceKm, ...(priorite ? { priorite } : {}) } });
async function contexte(notifications: Ligne[], seances: Ligne[] = SEANCES): Promise<AthleteContext> {
  return buildAthleteContext(fauxClient({ profiles: [PROFIL], performance_baselines: BASE, workouts: seances, notifications }), "u");
}
type Jour = ReturnType<typeof buildWeekPlan>[number];
/** Les séances du jour `i` du plan (0 = aujourd'hui), LUES PAR LEUR DATE : un jour peut en
 *  porter deux (un renforcement, un double), si bien que `plan[i]` n'est pas le jour i. */
const seancesDu = (plan: Jour[], i: number) => plan.filter((j) => j.date === ilYa(-i));
const typesDu = (plan: Jour[], i: number) => seancesDu(plan, i).map((j) => j.type);
const DUR = /VMA|Seuil|Spécifique|Sortie longue|Côtes|Fartlek|Tempo/;

async function main() {
  console.log("\nLA RÈGLE — A, B, C ; la course A la plus proche visée");

  await test("une priorité inconnue est C : noter une course ne bouleverse rien", () => {
    assert.deepEqual(["A", "B", "C", undefined, "Z"].map(prioriteDe), ["A", "B", "C", "C", "C"]);
  });

  await test("la saison réunit l'objectif (A) et le calendrier, sans doublon ni date inventée", () => {
    const s = coursesDeSaison({ race: "Marathon", raceDate: ilYa(-60), distanceKm: 42.2 }, [
      { name: "Marathon", date: ilYa(-60), distanceKm: 42.2 },          // la ligne écrite par « M'entraîner »
      { name: "10 km du parc", date: ilYa(-20), distanceKm: 10, priorite: "B" },
      { name: "Trail à venir", date: "2099-01-01", distanceKm: 20 },
    ]);
    assert.deepEqual(s.map((c) => [c.nom, c.priorite, c.declaree]), [["10 km du parc", "B", false], ["Marathon", "A", true]]);
  });

  await test("la course A la plus proche, la B ou C de la semaine, les courses passées", () => {
    const s = coursesDeSaison(null, [
      { name: "Semi", date: ilYa(-40), distanceKm: 21.1, priorite: "A" },
      { name: "10 km", date: ilYa(-12), distanceKm: 10, priorite: "A" },
      { name: "5 km", date: ilYa(-3), distanceKm: 5, priorite: "C" },
      { name: "Cross", date: ilYa(10), distanceKm: 8, priorite: "B" },
    ]);
    assert.equal(prochaineCourseA(s, AUJOURDHUI)?.nom, "10 km", "la course A la plus proche n'est pas visée");
    assert.deepEqual(courseSecondaireDeLaSemaine(s, AUJOURDHUI, null), { idx: 3, course: s.find((c) => c.nom === "5 km")! });
    assert.deepEqual(coursesPassees(s, AUJOURDHUI).map((c) => c.nom), ["Cross"]);
    // Une course A n'est jamais « secondaire », et rien ne double l'objectif le jour J (le
    // même marathon noté sous un autre nom serait sinon une course C le jour de la course).
    const s2 = coursesDeSaison(null, [
      { name: "Semi", date: ilYa(-2), distanceKm: 21.1, priorite: "A" },
      { name: "Marathon Paris 2027", date: ilYa(-5), distanceKm: 42.2 },
      { name: "Cross", date: ilYa(-6), distanceKm: 8, priorite: "B" },
    ]);
    assert.equal(courseSecondaireDeLaSemaine(s2, AUJOURDHUI, ilYa(-5))?.course.nom, "Cross");
  });

  console.log("\nLE COACH — la saison change l'objectif visé, la semaine et la récupération");

  await test("deux pics : une course A du calendrier avant le marathon devient l'objectif visé", async () => {
    const ctx = await contexte([objectif("Marathon de Paris", -120, 42.2), planifiee("Semi de Lille", -30, 21.1, "A")]);
    assert.equal(ctx.objective?.race, "Semi de Lille", `objectif visé : ${ctx.objective?.race}`);
    assert.equal(ctx.daysToRace, 30);
    assert.ok(!ctx.objective?.targetPace, "un chrono inventé pour une course sans objectif chiffré");
  });

  await test("contre-épreuve : une course A APRÈS l'objectif déclaré ne le remplace pas", async () => {
    const ctx = await contexte([objectif("Marathon de Paris", -60, 42.2), planifiee("Semi d'automne", -150, 21.1, "A")]);
    assert.equal(ctx.objective?.race, "Marathon de Paris");
  });

  await test("le déclaré passé et couru : la course A suivante est visée, la récupération reste", async () => {
    const seances = [...SEANCES.filter((s) => s.date !== ilYa(5)), { ...SEANCES[0], date: ilYa(5), distance_km: 42.5, avg_hr: 168 }];
    const ctx = await contexte([objectif("Marathon de Lille", 5, 42.2), planifiee("10 km de Noël", -50, 10, "A")], seances);
    assert.equal(ctx.objective?.race, "10 km de Noël", "la saison s'arrête au premier pic");
    assert.equal(ctx.recuperation?.course, "Marathon de Lille", "la récupération du marathon couru a disparu");
  });

  await test("une course B dans la semaine : mini-affûtage, une qualité de moins, et le bandeau le dit", async () => {
    const sans = await contexte([objectif("Marathon de Paris", -120, 42.2)]);
    const avec = await contexte([objectif("Marathon de Paris", -120, 42.2), planifiee("10 km du parc", -3, 10, "B")]);
    assert.deepEqual(avec.courseSecondaire, { idx: 3, nom: "10 km du parc", distanceKm: 10, priorite: "B" });
    assert.equal(avec.weekPlan.qBudget, Math.max(0, sans.weekPlan.qBudget - 1), "la course B ne prend pas la place d'une qualité");
    assert.ok(avec.volume.targetKm < sans.volume.targetKm, `pas de mini-affûtage : ${avec.volume.targetKm} km contre ${sans.volume.targetKm}`);
    assert.ok(avec.readiness.reasons.some((r) => /^course B cette semaine : 10 km du parc/.test(r)), JSON.stringify(avec.readiness.reasons));
    assert.ok(avec.macroPlan[0]?.focus.includes("course B : 10 km du parc"), `feuille de route : ${avec.macroPlan[0]?.focus}`);
  });

  await test("dans le plan, la course B a son protocole : veille calme, repos après, pas de sortie longue", async () => {
    const ctx = await contexte([objectif("Marathon de Paris", -120, 42.2), planifiee("10 km du parc", -3, 10, "B")]);
    const plan = buildWeekPlan(ctx, new Date());
    assert.deepEqual(seancesDu(plan, 3).map((j) => [j.type, j.title]), [["Course", "10 km du parc · course B"]]);
    assert.deepEqual(typesDu(plan, 2), ["Récup"], `veille de la course B : ${typesDu(plan, 2)}`);
    assert.ok(typesDu(plan, 4).includes("Repos") && !typesDu(plan, 4).some((t) => DUR.test(t)), `lendemain de la course B : ${typesDu(plan, 4)}`);
    assert.ok(!plan.some((j) => j.type === "Sortie longue"), "sortie longue la semaine d'une course B");
  });

  await test("dans le plan, la course C remplace une qualité : veille calme, rien de dur autour", async () => {
    const ctx = await contexte([objectif("Marathon de Paris", -120, 42.2), planifiee("Cross du club", -2, 8, "C")]);
    const plan = buildWeekPlan(ctx, new Date());
    assert.deepEqual(seancesDu(plan, 2).map((j) => [j.type, j.title]), [["Course", "Cross du club · course C"]]);
    assert.deepEqual(typesDu(plan, 1), ["Récup"], `veille de la course C : ${typesDu(plan, 1)}`);
    for (const i of [1, 3]) assert.ok(!typesDu(plan, i).some((t) => DUR.test(t)), `séance dure le jour ${i}, à côté de la course C : ${typesDu(plan, i)}`);
  });

  await test("sans objectif déclaré, la course B allège aussi la semaine (volume sans feuille de route)", async () => {
    const sans = await contexte([]);
    const avec = await contexte([planifiee("10 km du parc", -3, 10, "B")]);
    assert.equal(avec.macroPlan.length, 0, "ce cas doit se calculer sans feuille de route");
    assert.ok(avec.volume.targetKm < sans.volume.targetKm, `pas de mini-affûtage : ${avec.volume.targetKm} km contre ${sans.volume.targetKm}`);
  });

  // La course C compte comme une séance dure : rien de dur dans les 48 h autour. Rejoué à
  // chaque position de la semaine — d'un jour à l'autre, la sortie longue protège parfois
  // déjà le lendemain, et masquerait une règle cassée. (Vérifié par mutation le 05/11/2026 :
  // la règle retirée ressort six jours sur sept ; un jeudi, la sortie longue du dimanche
  // couvre chaque lendemain.)
  await test("une course C, où qu'elle tombe : rien de dur la veille ni le lendemain", async () => {
    for (let k = 1; k <= 5; k++) {
      const ctx = await contexte([objectif("Marathon de Paris", -120, 42.2), planifiee("Cross du club", -k, 8, "C")]);
      assert.ok(ctx.weekPlan.qBudget >= 1, "il faut au moins une qualité à placer pour que ce test dise quelque chose");
      const plan = buildWeekPlan(ctx, new Date());
      assert.deepEqual(typesDu(plan, k), ["Course"], `course C à J+${k} : ${typesDu(plan, k)}`);
      for (const i of [k - 1, k + 1]) {
        assert.ok(!typesDu(plan, i).some((t) => DUR.test(t)), `course C à J+${k} : séance dure à J+${i} (${typesDu(plan, i)})`);
      }
    }
  });

  await test("une course notée sans priorité est une C : le coach ne la piétine plus", async () => {
    const ctx = await contexte([objectif("Marathon de Paris", -120, 42.2), planifiee("Corrida", -4, 10)]);
    assert.equal(ctx.courseSecondaire?.priorite, "C");
    assert.deepEqual(typesDu(buildWeekPlan(ctx, new Date()), 4), ["Course"], "une course du calendrier recouverte par une séance");
  });

  await test("après une course B courue, la récupération s'applique", async () => {
    const seances = [...SEANCES.filter((s) => s.date !== ilYa(2)), { ...SEANCES[0], date: ilYa(2), distance_km: 10.2, avg_hr: 172 }];
    const ctx = await contexte([objectif("Marathon de Paris", -120, 42.2), planifiee("10 km du parc", 2, 10, "B")], seances);
    assert.equal(ctx.recuperation?.course, "10 km du parc", "aucune récupération après la course B");
  });

  console.log("\nLA ROUTE ET LES ÉCRANS");

  await test("ajouter une course n'écrase plus l'objectif, et aucune VMA n'est inventée", () => {
    const src = codeNu("src/app/api/calendar-entry/route.ts");
    assert.doesNotMatch(src, /\?\? 14/, "la VMA de repli à 14 km/h est revenue");
    assert.match(src, /if \(b\.kind === "race" && prioriteDe\(b\.priorite\) === "A"\) \{/, "une course B ou C peut devenir l'objectif");
    // Une lecture en échec de l'objectif ne vaut pas « aucun objectif » : elle l'écraserait.
    assert.match(src, /if \(!eObjectif && !objectifAVenir && vma != null\) \{/, "l'objectif à venir est écrasé, ou fixé sans VMA");
    assert.match(src, /priorite: prioriteDe\(b\.priorite\)/, "la priorité n'est pas enregistrée");
    const patch = src.slice(src.indexOf("export async function PATCH"), src.indexOf("export async function DELETE"));
    assert.match(patch, /\.eq\("id", b\.id\)\.eq\("user_id", user\.id\)\.eq\("type", "planned_race"\)\.maybeSingle\(\)/, "la priorité d'une course d'un autre athlète peut changer");
    assert.match(patch, /\.update\(\{ data \}\)\.eq\("id", b\.id\)\.eq\("user_id", user\.id\)/, "l'écriture n'est pas bornée à l'athlète");
    assert.match(patch, /if \(error\) \{\s*await journaliserEchec\([^;]*;\s*return NextResponse\.json\(\{ error: "[^"]+", code: "enregistrement" \}, \{ status: 500 \}\)/, "l'échec de l'écriture passe inaperçu");
  });

  await test("la page Courses n'invente plus de date et envoie la priorité A", () => {
    const src = codeNu("src/components/races/RacesHub.tsx");
    assert.doesNotMatch(src, /Date\.now\(\) \+ 60 \* 86400000/, "une date à 60 jours est encore inventée");
    assert.match(src, /if \(!r\.date \|\| r\.date\.startsWith\("2099"\)\) \{ toast\(d\["t\.sansDate"\]\); return; \}/);
    assert.match(src, /priorite: "A"/);
    const i18n = readFileSync("src/components/races/racesI18n.ts", "utf8");
    assert.equal(i18n.split('"t.sansDate":').length - 1, 5, "le message manque dans une langue");
  });

  await test("le calendrier choisit la priorité à l'ajout et la change ensuite", () => {
    const src = codeNu("src/components/training/CalendarView.tsx");
    assert.match(src, /distanceKm: race\.distanceKm, priorite: race\.priorite \}/, "la priorité n'est pas envoyée à l'ajout");
    assert.match(src, /fetch\("\/api\/calendar-entry", \{ method: "PATCH"/, "la priorité ne se change pas");
    assert.match(codeNu("src/app/dashboard/calendrier/page.tsx"), /priorite: prioriteDe\(d\.priorite\)/, "la priorité n'est pas lue");
  });

  console.log("\nLA COURSE C ÉCARTÉE, DANS LE VRAI CONTEXTE (décisions de Cyprien, 13/11/2026)");
  /** Le jour 0 du plan, celui du coureur (les dates du test sont en heure de Paris), à midi local. */
  const JOUR0 = new Date(`${AUJOURDHUI}T12:00:00`);

  await test("marathon couru il y a 5 jours, course C dans 2 jours : écartée À LA SOURCE (qualité, motifs, invite) et dite au plan", async () => {
    // Le contexte du coach, bâti par `buildAthleteContext` (pas un contexte fabriqué) : la récupération
    // n'existe que si le marathon a été COURU — une sortie de 42 km ce jour-là.
    const seances = [...SEANCES.filter((w) => w.date !== ilYa(5)), { ...SEANCES[0], date: ilYa(5), type: "race", distance_km: 42.2, duration_seconds: 10500 }];
    const marathon = objectif("Marathon A", 5, 42.2);
    const C = planifiee("Cross C", -2, 8, "C");
    const avec = await contexte([marathon, C], seances);
    const sans = await contexte([marathon], seances);
    assert.ok(avec.recuperation?.fin, "précondition : aucune récupération après le marathon couru");
    assert.equal(avec.courseSecondaire?.priorite, "C", "précondition : la course C de la semaine n'est pas vue");
    assert.equal(avec.weekPlan.qBudget, sans.weekPlan.qBudget, `une course C écartée retire encore une qualité (${sans.weekPlan.qBudget} → ${avec.weekPlan.qBudget})`);
    const tout = JSON.stringify(avec);
    assert.ok(!tout.includes("course C cette semaine"), "une course C écartée est encore annoncée dans les motifs");
    assert.ok(!avec.text.includes("COURSE C CETTE SEMAINE") && avec.text.includes("COURSE C ÉCARTÉE"), "l'invite annonce encore la course C, ou ne dit pas qu'elle est écartée");
    const plan = buildWeekPlan(avec, JOUR0);
    assert.ok(!plan.some((d) => d.type === "Course" && d.title.includes("Cross C")), "la course C est au plan pendant la récupération du marathon");
    assert.deepEqual(avec.courseCEcartee && { idx: avec.courseCEcartee.idx, motif: avec.courseCEcartee.motif, courseA: avec.courseCEcartee.courseA }, { idx: 2, motif: "apres", courseA: "Marathon A" },
      "le contexte ne porte plus la course C écartée qu'il a calculée");
    // Sans récupération ni course A, un recalcul garderait la C : le plan doit suivre le contexte.
    const seulContexte = buildWeekPlan({ ...avec, recuperation: null, daysToRace: null }, JOUR0);
    assert.ok(!seulContexte.some((d) => d.type === "Course" && d.title.includes("Cross C")), "le plan recalcule la règle au lieu de lire celle du coach (jour 0 du serveur)");
    const jourC = plan.filter((d) => d.date === ilYa(-2));
    for (const l of ["fr", "en", "de", "es", "pt"] as const) {
      const attendu = PLAN_T[l].courseCEcarteeRecup("Cross C", "Marathon A");
      assert.ok(jourC.some((d) => (l === "fr" ? d.why : d.i18n?.[l]?.why ?? "").includes(attendu)), `${l} : le jour de la course C ne dit pas qu'elle est écartée pendant la récupération`);
    }
  });

  await test("10 km dans 6 jours, course C la veille : écartée, elle ne retire AUCUNE qualité de la semaine", async () => {
    // Pendant la récupération d'un marathon, la qualité est déjà à zéro : il faut une semaine où elle existe.
    const dix = objectif("10 km A", -6, 10);
    const avec = await contexte([dix, planifiee("Cross C", -5, 8, "C")]);
    const sans = await contexte([dix]);
    assert.equal(avec.courseSecondaire?.priorite, "C", "précondition : la course C n'est pas vue");
    assert.ok(sans.weekPlan.qBudget > 0, `précondition : aucune qualité cette semaine (${sans.weekPlan.qBudget}), l'assertion ne prouverait rien`);
    assert.equal(avec.weekPlan.qBudget, sans.weekPlan.qBudget, `une course C écartée retire encore une qualité (${sans.weekPlan.qBudget} → ${avec.weekPlan.qBudget})`);
    assert.ok(!buildWeekPlan(avec, JOUR0).some((d) => d.type === "Course" && d.title.includes("Cross C")), "la course C de la veille d'un 10 km est au plan");
  });

  await test("10 km couru il y a 2 jours (6 jours de récupération) : C écartée le DERNIER jour, gardée le premier jour normal", async () => {
    // La frontière de la décision de Cyprien (« jusqu'à la fin de sa récupération ») : `fin` = la course + 7
    // jours (premier jour d'entraînement normal). La C du jour d'avant est écartée, celle de `fin` gardée.
    const seances = [...SEANCES.filter((w) => w.date !== ilYa(2)), { ...SEANCES[0], date: ilYa(2), type: "race", distance_km: 10, duration_seconds: 2400 }];
    const dix = objectif("10 km A", 2, 10);
    const dernier = await contexte([dix, planifiee("Cross C", -4, 8, "C")], seances);
    assert.equal(dernier.recuperation?.fin, ilYa(-5), `précondition : la récupération du 10 km ne finit pas au jour attendu (${dernier.recuperation?.fin})`);
    assert.equal(dernier.courseCEcartee?.motif, "apres", "la course C du dernier jour de récupération n'est pas écartée");
    assert.ok(!buildWeekPlan(dernier, JOUR0).some((d) => d.type === "Course" && d.title.includes("Cross C")), "la course C du dernier jour de récupération est au plan");
    const premier = await contexte([dix, planifiee("Cross C", -5, 8, "C")], seances);
    assert.equal(premier.courseSecondaire?.priorite, "C", "précondition : la course C du premier jour normal n'est pas vue");
    assert.equal(premier.courseCEcartee, null, "la course C du premier jour d'entraînement normal est écartée");
    assert.ok(premier.text.includes("COURSE C CETTE SEMAINE"), "la course C du premier jour normal n'est pas annoncée");
    assert.ok(buildWeekPlan(premier, JOUR0).some((d) => d.type === "Course" && d.title.includes("Cross C") && d.date === ilYa(-5)), "la course C du premier jour normal n'est pas au plan");
  });

  await test("les bornes de la semaine d'affûtage : 21 km pile est une course longue, 20,9 km et une distance inconnue non", async () => {
    // Relecture du 16/11/2026 : seuls 21,1, 10 et 5 km étaient éprouvés. A dans 5 jours, C de J-5 à J-3
    // (idx 0 à 2) : hors des 2 jours d'une course courte, dans la semaine d'affûtage d'une course longue.
    const motif = (distanceA: number | null | undefined, daysToRace: number, idx: number) => courseCEcarteeDe({
      courseSecondaire: { idx, nom: "Cross C", priorite: "C" }, daysToRace, distanceA, nomA: "Course A", recuperation: null, aujourdhui: "2026-09-07",
    })?.motif ?? null;
    for (const idx of [0, 1, 2]) {
      for (const km of [null, undefined, 0, 20.9]) assert.equal(motif(km, 5, idx), null, `distance ${km}, C à J-${5 - idx} : traitée comme une course longue`);
      for (const km of [21, 21.1, 42.2]) assert.equal(motif(km, 5, idx), "avant", `distance ${km}, C à J-${5 - idx} : pas écartée pendant l'affûtage`);
    }
    // J-6, la borne de la semaine d'affûtage : écartée à 21 km, gardée à 20,9 ; J-7 jamais.
    assert.equal(motif(21, 6, 0), "avant", "21 km, C à J-6 : pas écartée");
    assert.equal(motif(20.9, 6, 0), null, "20,9 km, C à J-6 : écartée");
    assert.equal(motif(42.2, 7, 0), null, "marathon, C à J-7 : écartée hors de la semaine d'affûtage");
  });

  await test("course A à venir de distance inconnue : la C n'est écartée que dans le protocole (2 jours), rien n'est supposé", async () => {
    const base = { courseSecondaire: null, daysToRace: 2, distanceA: null, nomA: "Course A", recuperation: null, aujourdhui: "2026-09-07" };
    const c = (idx: number) => courseCEcarteeDe({ ...base, courseSecondaire: { idx, nom: "Cross C", priorite: "C" } })?.motif ?? null;
    assert.deepEqual([0, 1, 2, 3, 4, 5, 6].map(c), ["avant", "avant", "avant", "apres", "apres", null, null], "sans distance, la fenêtre d'après n'est plus le seul protocole de course (2 jours)");
    assert.equal(courseCEcarteeDe({ ...base, distanceA: 42.2, courseSecondaire: { idx: 6, nom: "Cross C", priorite: "C" } })?.motif, "apres", "précondition : avec la distance d'un marathon, toute la semaine est en récupération");
    assert.equal(courseCEcarteeDe({ ...base, courseSecondaire: { idx: 1, nom: "Course B", priorite: "B" } }), null, "une course B est écartée par la règle de la C");
  });

  await test("course B courue il y a 3 jours : une course C dans sa récupération est écartée, et le message nomme la B", async () => {
    // Décision de Cyprien (13/11/2026) : la récupération de TOUTE course courue écarte une C, pas seulement la A.
    const seances = [...SEANCES.filter((w) => w.date !== ilYa(3)), { ...SEANCES[0], date: ilYa(3), type: "race", distance_km: 10, duration_seconds: 2500 }];
    const ctx = await contexte([objectif("Marathon A", -60, 42.2), planifiee("10 km B", 3, 10, "B"), planifiee("Cross C", -1, 8, "C")], seances);
    assert.equal(ctx.recuperation?.course, "10 km B", `précondition : la récupération n'est pas celle de la course B (${ctx.recuperation?.course})`);
    assert.equal(ctx.courseSecondaire?.priorite, "C", "précondition : la course C n'est pas vue");
    assert.deepEqual(ctx.courseCEcartee && { motif: ctx.courseCEcartee.motif, courseA: ctx.courseCEcartee.courseA }, { motif: "apres", courseA: "10 km B" }, "la course C n'est pas écartée pendant la récupération d'une course B");
    const jourC = buildWeekPlan(ctx, JOUR0).filter((d) => d.date === ilYa(-1));
    assert.ok(jourC.some((d) => d.why.includes(PLAN_T.fr.courseCEcarteeRecup("Cross C", "10 km B"))), "le message ne nomme pas la course B dont on récupère");
  });

  await test("la même course C (deux jours après un 10 km) est écartée AVANT la course comme APRÈS, sans trou", async () => {
    // Avant : la A est dans la semaine (fenêtre `joursDeRecuperation`) ; après : la A est courue
    // (`recuperation`). Les deux chemins doivent dire la même chose de la même C.
    const avantCourse = await contexte([objectif("10 km A", -1, 10), planifiee("Cross C", -3, 8, "C")]);
    assert.equal(avantCourse.courseCEcartee?.motif, "apres", "la course C deux jours après un 10 km de la semaine n'est pas écartée");
    const seances = [...SEANCES.filter((w) => w.date !== ilYa(1)), { ...SEANCES[0], date: ilYa(1), type: "race", distance_km: 10, duration_seconds: 2400 }];
    const apresCourse = await contexte([objectif("10 km A", 1, 10), planifiee("Cross C", -1, 8, "C")], seances);
    assert.equal(apresCourse.courseCEcartee?.motif, "apres", "la course C deux jours après un 10 km couru n'est plus écartée");
  });

  await test("marathon couru, rejoué sur 7 départs (J+1 à J+7) : la course C du surlendemain est toujours écartée", async () => {
    for (const k of [1, 2, 3, 4, 5, 6, 7]) {
      const seances = [...SEANCES.filter((w) => w.date !== ilYa(k)), { ...SEANCES[0], date: ilYa(k), type: "race", distance_km: 42.2, duration_seconds: 10500 }];
      const ctx = await contexte([objectif("Marathon A", k, 42.2), planifiee("Cross C", -2, 8, "C")], seances);
      assert.ok(ctx.recuperation?.fin, `J+${k} : précondition, aucune récupération`);
      assert.equal(ctx.courseCEcartee?.motif, "apres", `J+${k} après le marathon : la course C du surlendemain n'est pas écartée`);
      assert.ok(!buildWeekPlan(ctx, JOUR0).some((d) => d.type === "Course" && d.title.includes("Cross C")), `J+${k} : la course C est au plan`);
    }
  });

  await test("semi dans 9 jours : une course C à J-5 (semaine d'affûtage) est écartée ; avant un 10 km, gardée", async () => {
    const semi = await contexte([objectif("Semi A", -9, 21.1), planifiee("Cross C", -4, 8, "C")]);
    assert.equal(semi.courseCEcartee?.motif, "avant", "une course C pendant l'affûtage d'un semi n'est pas écartée");
    assert.ok(!buildWeekPlan(semi, JOUR0).some((d) => d.type === "Course" && d.title.includes("Cross C")), "la course C de l'affûtage d'un semi est au plan");
    assert.ok(semi.macroPlan[0]?.focus.includes("course C écartée : Cross C"), `la feuille de route annonce encore la course C écartée (${semi.macroPlan[0]?.focus})`);
    const dix = await contexte([objectif("10 km A", -9, 10), planifiee("Cross C", -4, 8, "C")]);
    assert.equal(dix.courseSecondaire?.priorite, "C", "précondition : la course C n'est pas vue");
    assert.equal(dix.courseCEcartee, null, "une course C cinq jours avant un 10 km est écartée");
  });

  await test("contre-épreuve : la même course C loin de toute course A reste au plan et prend une qualité", async () => {
    const C = planifiee("Cross C", -2, 8, "C");
    const avec = await contexte([objectif("Marathon A", -60, 42.2), C]);
    const sans = await contexte([objectif("Marathon A", -60, 42.2)]);
    assert.equal(avec.courseSecondaire?.priorite, "C", "précondition : la course C n'est pas vue");
    assert.ok(avec.weekPlan.qBudget === Math.max(0, sans.weekPlan.qBudget - 1) && sans.weekPlan.qBudget > 0, `une course C gardée ne prend plus sa qualité (${sans.weekPlan.qBudget} → ${avec.weekPlan.qBudget})`);
    assert.ok(avec.text.includes("COURSE C CETTE SEMAINE"), "une course C gardée n'est plus annoncée à l'IA");
    assert.ok(buildWeekPlan(avec, JOUR0).some((d) => d.type === "Course" && d.title.includes("Cross C")), "une course C loin de toute course A n'est plus au plan");
  });

  console.log(`\n${passed} test(s) passé(s), ${fails.length} échec(s)`);
  if (fails.length) { for (const f of fails) console.log("  ✗ " + f); process.exit(1); }
}
main().catch((e) => { console.error(e); process.exit(1); });
