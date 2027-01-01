/**
 * LA CHARGE DU COACH SE CALCULE SUR L'HISTORIQUE LONG, PAS SUR LES 60 DERNIÈRES SÉANCES (22/12/2026).
 *
 * À deux activités par jour, 60 séances ne couvrent que 30 jours : le reste de la fenêtre comptait pour du
 * repos, et une charge parfaitement stable donnait −27 de fraîcheur, donc une séance dure retirée pour rien.
 * Le vrai coach tourne ici sur une base simulée qui respecte `limit`, `gte`, `order` et les colonnes demandées.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { buildWeekPlan } from "../src/lib/ai/autoPlan";
import { kmPrevu } from "../src/lib/coach/prevuRealise";
import { buildAthleteContext, type LectureContexte } from "../src/lib/ai/coachContext";
import { chargePourLaCarte, computeLoad } from "../src/lib/dashboard/charge";
import { computeForme, socleDesSeances } from "../src/lib/dashboard/forme";
import { computeWeeklyTrend, volumeDemontre, volumePourLaCarte } from "../src/lib/dashboard/semaines";
import { robustWeeklyKm } from "../src/lib/running/volume";
import { aujourdhui, FUSEAU_DEFAUT, instantDuJour } from "../src/lib/time/fuseau";

let ok = 0, ko = 0;
async function test(nom: string, f: () => Promise<void> | void) {
  try { await f(); ok++; console.log(`  ✓ ${nom}`); } catch (e) { ko++; console.error(`  ✗ ${nom}\n    ${(e as Error).message}`); }
}

// L'horloge est figée : sans cela, minuit qui passe pendant le test décale les séances d'un jour (relecture du 22/12/2026).
// Seule la simulation en boucle l'avance, puis la remet.
const VraieDate = Date;
// Jour FIGÉ : les semaines allégées tombent autrement selon la date, et la feuille de route rougissait seule au 16/02/2027.
let T0 = VraieDate.parse("2026-12-22T10:00:00Z");
globalThis.Date = class extends VraieDate {
  constructor(...a: unknown[]) { super(...((a.length ? a : [T0]) as [number])); }
  static now() { return T0; }
} as unknown as DateConstructor;

const JOUR = aujourdhui(FUSEAU_DEFAUT);
const ilYa = (n: number) => { const d = new Date(`${JOUR}T12:00:00Z`); d.setUTCDate(d.getUTCDate() - n); return d.toISOString().slice(0, 10); };
type Ligne = Record<string, unknown>;

/** Une colonne absente de la table fait échouer TOUTE la requête, comme PostgREST. */
const COLONNES_WORKOUTS = new Set("id,date,type,sport,distance_km,duration_seconds,elevation_gain_m,avg_hr,max_hr,training_effect,tss,weather_temp_c,gap_min_km,hr_zone_seconds,intensity_pct,avg_cadence_spm,avg_power_watts,vertical_oscillation_cm,ground_contact_ms,stride_length_m,vertical_ratio_pct,cardiac_decoupling,hrr_bpm,elevation_loss_m".split(","));

/** `panne` : la requête de l'historique long échoue ; celle des 60 séances répond. */
function fauxClient(tables: Record<string, Ligne[]>, panne = false) {
  const from = (table: string) => {
    let lignes = [...(tables[table] ?? [])], cols: string[] | null = null, max = 1000;
    const rendre = () => lignes.slice(0, max).map((l) => (cols ? Object.fromEntries(cols.filter((c) => c in l).map((c) => [c, l[c]])) : l));
    const q: Record<string, unknown> = {};
    for (const m of ["lte", "lt", "gt", "in", "or", "neq", "is", "ilike", "insert", "upsert"]) q[m] = () => q;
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

/** `parJour(âge)` activités le jour J−âge, la première à pied ; `charge` = TSS mesuré. */
const activites = (parJour: (age: number) => number, charge: (age: number) => number = () => 60) =>
  Array.from({ length: 900 }, (_, a) => a).flatMap((a) => Array.from({ length: parJour(a) }, (_, k) => ({
    id: `s${a}-${k}`, date: ilYa(a), type: "easy", sport: k === 0 ? "run" : "ride", distance_km: k === 0 ? 10 : 25,
    duration_seconds: 3600, elevation_gain_m: 20, avg_hr: 135, max_hr: 160, tss: charge(a),
  })));

/** Budget de séances dures et motifs de charge, tels que le coach les calcule. */
async function coach(workouts: Ligne[], lecture: LectureContexte = {}, panne = false, notifications: Ligne[] = [], profil: Ligne = {}) {
  const ctx = await buildAthleteContext(fauxClient({
    profiles: [{ id: "u", preferred_language: "fr", age: 32, running_years: 8, days_per_week: 7, available_days: [0, 1, 2, 3, 4, 5, 6], target_weekly_km: 70, health_conditions: [], injury_zones: [], health_declared: true, peut_courir_30min: true, ...profil }],
    performance_baselines: [{ vma_kmh: 16, max_hr: 190, tested_at: ilYa(20) }],
    notifications, hrv_data: [], sleep_data: [], shoes: [], weight_logs: [], workouts,
  }, panne), "u", lecture);
  const m = /TSB (-?\d+) \(fraîcheur\) · ratio aigu:chronique ([\d.,]+)/.exec(JSON.stringify(ctx));
  assert.ok(m, "la ligne de charge du dossier a disparu : le test ne lit plus rien");
  return { tsb: Number(m[1]), ratio: Number(m[2].replace(",", ".")), ctx };
}

async function main() {
  const stable = activites(() => 2);
  await test("deux activités par jour, charge stable : fraîcheur autour de zéro, aucune séance dure retirée", async () => {
    const r = await coach(stable);
    assert.ok(Math.abs(r.tsb) <= 2 && Math.abs(r.ratio - 1) < 0.05, `fraîcheur ${r.tsb}, ratio ${r.ratio}`);
    // Contre-épreuve : les 60 dernières séances seules (30 jours) donnaient une fausse surcharge, et coûtaient une séance.
    const avant = await coach(stable, {}, true);
    assert.ok(avant.tsb < -25, `prémisse : ${avant.tsb} sur 60 séances`);
    assert.equal(r.ctx.weekPlan.qBudget, avant.ctx.weekPlan.qBudget + 1, "la séance dure n'est pas rendue");
  });

  await test("une vraie hausse de charge retire toujours une séance dure", async () => {
    const r = await coach(activites(() => 2, (a) => (a < 7 ? 120 : 60)));
    assert.ok(r.tsb < -25, `fraîcheur ${r.tsb} après une semaine doublée`);
    assert.equal(r.ctx.weekPlan.qBudget, (await coach(stable)).ctx.weekPlan.qBudget - 1, "le frein de charge ne joue plus");
  });

  await test("montre reliée depuis trois semaines : la charge n'est pas « rouge » ; une panne de lecture, elle, ne l'adoucit pas", async () => {
    const lourde = (a: number) => (a < 7 ? 200 : 40);
    const recent = await coach(activites((a) => (a < 20 ? 3 : 0), lourde)), ancien = await coach(activites(() => 3, lourde));
    assert.equal(ancien.ctx.readiness.level, "rouge", "prémisse : la charge n'est pas rouge avec un long historique");
    assert.equal(recent.ctx.readiness.level, "orange");
    // Trois activités par jour : les 60 séances du repli ne couvrent que vingt jours, sans que l'historique soit court.
    assert.equal((await coach(activites(() => 3, lourde), {}, true)).ctx.readiness.level, "rouge", "la panne passe pour un historique court");
  });

  await test("à une séance par jour ou moins et à charge stable, rien ne bouge", async () => {
    for (const parJour of [() => 1, (a: number) => (a % 7 === 3 || a % 7 === 6 ? 0 : 1), (a: number) => ([0, 2, 4].includes(a % 7) ? 1 : 0)]) {
      const [apres, avant] = [await coach(activites(parJour)), await coach(activites(parJour), {}, true)];
      assert.ok(Math.abs(apres.tsb - avant.tsb) <= 1 && Math.abs(apres.ratio - avant.ratio) <= 0.1, `${avant.tsb} → ${apres.tsb}, ${avant.ratio} → ${apres.ratio}`);
      assert.equal(apres.ctx.weekPlan.qBudget, avant.ctx.weekPlan.qBudget);
    }
  });

  // Quand la charge a changé il y a deux mois, 60 séances se trompaient même à une par jour. La référence se déroule sur 900 jours.
  const reference = (parJour: (age: number) => number, charge: (age: number) => number) => {
    let ctl = 0, atl = 0;
    for (let a = 899; a >= 0; a--) { ctl += (parJour(a) * charge(a) - ctl) / 42; atl += (parJour(a) * charge(a) - atl) / 7; }
    return { tsb: ctl - atl, ratio: atl / ctl };
  };
  await test("une charge qui a varié : la fraîcheur et le ratio sont ceux de tout l'historique", async () => {
    const cas: [string, number, (a: number) => number][] = [
      ["charge doublée il y a deux mois", 1, (a) => (a < 60 ? 70 : 30)],
      ["charge réduite il y a deux mois", 1, (a) => (a < 60 ? 60 : 100)],
      ["montée, puis une grosse semaine", 1, (a) => (a < 7 ? 100 : a < 60 ? 50 : 30)],
      ["cinq activités par jour : le plafond de lignes ne coupe pas la fenêtre", 5, (a) => (a < 90 ? 12 : 40)],
    ];
    for (const [nom, n, charge] of cas) {
      const [r, vrai] = [await coach(activites(() => n, charge)), reference(() => n, charge)];
      assert.ok(Math.abs(r.tsb - vrai.tsb) <= 1.5 && Math.abs(r.ratio - vrai.ratio) <= 0.1, `${nom} : ${r.tsb} / ${r.ratio}, attendu ${vrai.tsb.toFixed(1)} / ${vrai.ratio.toFixed(2)}`);
    }
  });

  /** `reprise` jours à `n` activités par jour, un jour sur deux si `alterne`, après `arret` jours sans rien. */
  const apresArret = (arret: number, reprise: number, n: number, alterne: boolean) =>
    (a: number) => (a < reprise ? (alterne && a % 2 ? 0 : n) : a < reprise + arret ? 0 : 1);
  await test("après un long arrêt, la reprise n'est pas prise pour une charge stable", async () => {
    for (const [arret, reprise, n, alterne] of [[150, 42, 1, true], [170, 28, 1, true], [200, 35, 1, true], [250, 56, 1, true], [150, 42, 2, false], [400, 49, 1, true], [330, 40, 2, false], [360, 50, 2, false], [400, 49, 2, false]] as const) {
      const parJour = apresArret(arret, reprise, n, alterne), [r, vrai] = [await coach(activites(parJour)), reference(parJour, () => 60)];
      assert.ok(Math.abs(r.tsb - vrai.tsb) <= 1.5 && Math.abs(r.ratio - vrai.ratio) <= 0.1, `${arret} j d'arrêt, ${reprise} j de reprise : ${r.tsb} / ${r.ratio}, attendu ${vrai.tsb.toFixed(1)} / ${vrai.ratio.toFixed(2)}`);
      // La page Charge lit les mêmes séances et dit la même chose.
      const page = computeLoad(activites(parJour) as never, JOUR).ratio;
      assert.ok(Math.abs(page.tsb - r.tsb) <= 0.51 && Math.abs(page.valeur - r.ratio) <= 0.051, `${arret} j d'arrêt : la page dit ${page.tsb} / ${page.valeur}, le coach ${r.tsb} / ${r.ratio}`);
      // La carte de l'accueil reçoit moins de lignes, pour les mêmes chiffres.
      const toutes = activites(parJour), recues = chargePourLaCarte(toutes, JOUR);
      assert.deepEqual(computeLoad(recues as never, JOUR), computeLoad(toutes as never, JOUR));
      assert.ok(recues.length < toutes.length && recues.filter((s) => s.date < ilYa(365)).length === 1, `${recues.length} lignes sur ${toutes.length}`);
    }
  });

  await test("200 jours d'arrêt, sept semaines de reprise puis une vraie hausse : la séance dure est retirée", async () => {
    const parJour = (a: number) => (a < 49 ? (a % 7 === 6 ? 0 : 1) : a < 249 ? 0 : 1);
    const hausse = await coach(activites(parJour, (a) => (a < 14 ? 110 : 60)));
    assert.equal(hausse.ctx.weekPlan.qBudget, 0, `une séance dure malgré une fraîcheur de ${hausse.tsb} et un ratio de ${hausse.ratio}`);
    assert.ok((await coach(activites(parJour))).ctx.weekPlan.qBudget > 0, "prémisse : sans hausse, cette reprise n'a déjà plus de séance dure");
  });

  await test("panne pendant une reprise : l'arrêt et le volume visé sont ceux de la lecture normale", async () => {
    const seances = activites((a) => (a < 12 ? 0 : 1));
    const [normal, panne] = [(await coach(seances)).ctx, (await coach(seances, {}, true)).ctx];
    assert.ok(normal.weekPlan.repriseArret, "prémisse : onze jours sans courir ne font pas une reprise");
    assert.deepEqual([panne.weekPlan.repriseArret, panne.volume.targetKm], [normal.weekPlan.repriseArret, normal.volume.targetKm]);
  });

  await test("200 jours d'arrêt puis quatre semaines : aucune séance dure, volume loin de l'ancien", async () => {
    const { ctx } = await coach(activites((a) => (a < 28 ? (a % 2 ? 0 : 1) : a < 228 ? 0 : 1)));
    assert.equal(ctx.weekPlan.qBudget, 0, "une séance dure après 200 jours d'arrêt");
    assert.ok(ctx.volume.targetKm <= 40, `${ctx.volume.targetKm} km visés, contre 70 avant l'arrêt`);
  });

  await test("la panne de l'historique long va au journal, au site d'appel", () => {
    const src = readFileSync("src/lib/ai/coachContext.ts", "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
    assert.match(src, /if \(histRes\.error\) \{[\s\S]{0,400}?await journaliserEchecUneFois\(null, \{ source: "coach-historique", userId/);
  });

  // LE VOLUME HABITUEL (22/12/2026). Le jumeau qui ne fait que courir voit les mêmes courses : même volume lu.
  /** `km(âge)` en course chaque jour, plus `autres` sorties à vélo sans charge, qui ne changent que le nombre de lignes. */
  const courant = (km: (a: number) => number, autres: number) => Array.from({ length: 400 }, (_, a) => a).flatMap((a) => [
    { id: `c${a}`, date: ilYa(a), type: "easy", sport: "run", distance_km: km(a), duration_seconds: km(a) * 330, avg_hr: 135, max_hr: 160, tss: 60 },
    ...Array.from({ length: autres }, (_, k) => ({ id: `v${a}-${k}`, date: ilYa(a), type: "easy", sport: "ride", distance_km: 25, duration_seconds: 3600, avg_hr: 110, max_hr: 130, tss: 0 })),
  ]);
  const lu = (r: Awaited<ReturnType<typeof coach>>) => ({ semaine: r.ctx.volume.weekKm, moyenne4: r.ctx.volume.avg4wkKm, vise: r.ctx.volume.targetKm });
  await test("volume habituel : avec du vélo chaque jour, le coach vise les mêmes kilomètres que sans", async () => {
    assert.equal(lu(await coach(courant((a) => (a < 28 ? 6 : 10), 1))).semaine, 42, "la semaine courue, en valeur absolue");
    for (const [nom, km] of [["volume baissé", (a: number) => (a < 28 ? 6 : 10)], ["volume monté", (a: number) => (a < 28 ? 10 : 6)], ["trois semaines allégées", (a: number) => (a < 21 ? 5 : 11)]] as const) {
      const jumeau = lu(await coach(courant(km, 0)));
      for (const autres of [1, 2]) assert.deepEqual(lu(await coach(courant(km, autres))), jumeau, `${nom}, ${autres} sortie(s) à vélo par jour`);
      // Contre-épreuve : sur les 60 dernières séances, le volume visé n'était pas celui-là.
      // (Volume monté : le plafond déclaré de 70 km tient déjà le volume visé, seule la médiane différait.)
      if (nom !== "volume monté") assert.notEqual(lu(await coach(courant(km, 1), {}, true)).vise, jumeau.vise, `prémisse : ${nom}`);
    }
  });

  // UNE SEULE PROGRESSION (22/12/2026) : sans objectif, +10 % étaient appliqués deux fois, la seconde après le plafond.
  const vise = async (km: (a: number) => number, notifications: Ligne[] = [], profil: Ligne = {}) =>
    (await coach(courant(km, 0), {}, false, notifications, { target_weekly_km: null, ...profil })).ctx;
  const semaineIso = (() => { const d = new Date(`${JOUR}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + 4 - (d.getUTCDay() || 7)); return Math.ceil(((d.getTime() - Date.UTC(d.getUTCFullYear(), 0, 1)) / 86400000 + 1) / 7); })();
  /** Une semaine sur quatre est allégée de 20 %, sauf reprise : le test tient toute l'année. */
  const part = semaineIso % 4 === 3 ? 0.8 : 1;
  const course10 = [{ user_id: "u", type: "race_objective", created_at: `${ilYa(0)}T12:00:00Z`, data: { race: "10 km", raceDate: ilYa(-70), distanceKm: 10, targetSeconds: 2700, targetTime: "45:00" } }];
  const douleur = [{ id: "d1", user_id: "u", type: "pain_report", created_at: `${ilYa(1)}T10:00:00Z`, data: { zone: "Mollet gauche", level: 5, date: ilYa(1) } }];
  await test("sans objectif, le volume ne monte qu'une fois, et jamais au-delà de 1,4 fois la semaine courue", async () => {
    for (const [nom, km, attendu] of [["stable à 56 km", () => 8, 62], ["42 km après 70", (a: number) => (a < 28 ? 6 : 10), 59], ["35 km après 70", (a: number) => (a < 7 ? 5 : 10), 49]] as const) {
      const sans = await vise(km), avec = await vise(km, course10);
      assert.equal(sans.macroPlan.length, 0, "prémisse : une feuille de route sans objectif");
      assert.ok(avec.macroPlan.length > 0, "prémisse : pas de feuille de route avec un objectif");
      assert.equal(sans.volume.targetKm, Math.round(attendu * part), `${nom}, sans objectif`);
      assert.equal(avec.volume.targetKm, sans.volume.targetKm, `${nom} : le plan sans objectif n'est pas celui du même coureur avec objectif`);
    }
  });
  await test("moins d'un an de course, ou fracture de fatigue : 5 % au plus, avec ou sans objectif", async () => {
    for (const profil of [{ running_years: 0.5 }, { injury_zones: ["fracture_fatigue"] }]) for (const objectif of [[], course10])
      assert.equal((await vise(() => 8, objectif, profil)).volume.targetKm, Math.round(59 * part), `${JSON.stringify(profil)}, ${objectif.length} objectif`);
  });
  await test("mode perte de poids en surpoids : 7 % au plus", async () => {
    const poids = { weight_mode_enabled: true, weight_kg: 90, height_cm: 180, weight_goal_kg: 82, gender: "male" };
    for (const objectif of [[], course10]) assert.equal((await vise(() => 8, objectif, poids)).volume.targetKm, Math.round(60 * part));
  });
  await test("une douleur déclarée ne fait pas monter le volume deux fois, et ne le cale pas sur la semaine que le plan a réduite", async () => {
    for (const objectif of [[], course10]) for (const [km, attendu] of [[() => 8, 62], [(a: number) => (a < 28 ? 6 : 10), 59]] as const)
    {
      const vu = await vise(km, [...objectif, ...douleur]), { volume } = vu;
      assert.match(JSON.stringify(vu.readiness), /ollet/, "prémisse : la douleur n'est pas lue");
      assert.equal(volume.targetKm, Math.round(attendu * part));
    }
  });

  // EN BOUCLE (visa du directeur scientifique, 22/12/2026) : le plan se bâtit le MATIN, sans la séance du jour, et le coureur
  // le suit sept jours. Un seul instant, avec la séance du jour déjà faite, ne montrait ni l'emballement ni le blocage.
  const plusJ = (j: string, n: number) => { const d = new VraieDate(`${j}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
  const SEMAINE = [16, 0, 10, 12, 0, 10, 8]; // du dimanche au samedi : 56 km en cinq sorties
  const sortie = (d: string, km: number, dure = false): Ligne => ({ id: `b${d}`, date: d, type: dure ? "tempo" : "easy", sport: "run", distance_km: km, duration_seconds: Math.round(km * 330), avg_hr: dure ? 160 : 135, max_hr: 165, tss: Math.round(km * (dure ? 7.5 : 5.5)) });
  /** Kilomètres posés par le plan, semaine après semaine ; une séance dure sans distance compte 11 km, une récupération 5. */
  /** Ce que chaque semaine de la dernière boucle VISAIT : les kilomètres posés, eux, portent les arrondis des séances. */
  let vises: number[] = [];
  const enBoucle = async (debut: string, semaines: number, joursDouleur: number, profil: Ligne = {}, suivi = 1, arret = 0, niveau = 3) => {
    const faites: Ligne[] = [], km: number[] = [], reel = T0; vises = [];
    for (let i = 200; i > arret; i--) { const d = plusJ(debut, -i), n = SEMAINE[new VraieDate(`${d}T12:00:00Z`).getUTCDay()]; if (n) faites.push(sortie(d, n)); }
    try {
      for (let s = 0; s < semaines; s++) {
        const d = plusJ(debut, 7 * s);
        T0 = VraieDate.parse(`${d}T05:00:00Z`);
        const mal = 7 * s < joursDouleur ? [{ ...douleur[0], created_at: `${plusJ(debut, -1)}T10:00:00Z`, data: { ...douleur[0].data, level: niveau, date: plusJ(debut, -1) } }] : [];
        const { ctx } = await coach(faites, {}, false, mal, { target_weekly_km: null, days_per_week: 5, ...profil });
        vises.push(ctx.volume.targetKm);
        let total = 0;
        for (const p of buildWeekPlan(ctx, instantDuJour(d))) {
          if (/Repos|Renfo|Vélo/i.test(p.type)) continue;
          const n = kmPrevu(p as never) ?? (/Récup/.test(p.type) ? 5 : 11);
          if (n > 0) { total += n; faites.push(sortie(p.date, n * suivi, /VMA|Seuil|Sp/.test(p.type))); }
        }
        km.push(Math.round(total));
      }
    } finally { T0 = reel; }
    return km;
  };
  await test("plan suivi huit semaines, depuis chaque jour de la semaine : ni emballement, ni blocage après une douleur", async () => {
    for (let s = 0; s < 7; s++) {
      const debut = plusJ(JOUR, s), sain = await enBoucle(debut, 8, 0), blesse = await enBoucle(debut, 11, 14);
      const nom = `départ le ${debut}`;
      // Avant : 56 km stables montaient à 87 en huit semaines (progression double).
      assert.ok(Math.max(...sain) <= 80, `${nom} : le volume s'emballe (${sain})`);
      assert.ok(Math.min(...sain) >= 45, `${nom} : le volume fond sans raison (${sain})`);
      // Deux semaines de douleur réduisent le volume, puis il revient (30 km sans retour, un départ sur sept).
      // Onze semaines (26/12/2026) : à 3/10 la première semaine court un jour sur deux, et un départ sur sept marque un palier à 50 km avant de revenir.
      assert.ok(blesse[1] < 50, `${nom}, prémisse : la douleur ne réduit rien (${blesse})`);
      assert.ok(Math.max(...blesse.slice(5)) >= 55, `${nom} : le volume ne revient pas après la douleur (${blesse})`);
      assert.ok(Math.max(...blesse) <= 75, `${nom} : le volume dépasse l'habitude au retour (${blesse})`);
      if (process.env.VOIR) console.log(debut, sain.join(), "|", blesse.join());
    }
  });

  await test("limite de 5 % : un coureur qui fait un peu moins que le plan garde son volume pendant quatre mois", async () => {
    const km = await enBoucle(plusJ(JOUR, 1), 16, 0, { injury_zones: ["fracture_fatigue"] }, 0.86);
    assert.ok(Math.max(...km.slice(12)) >= 54, `le volume fond (${km})`);
    assert.ok(Math.max(...km) <= 70, `le volume s'emballe (${km})`);
    if (process.env.VOIR) console.log("86 %", km.join());
  });

  await test("fracture de fatigue ou première année : après dix jours d'arrêt, la remontée reste étalée", async () => {
    for (const profil of [{ injury_zones: ["fracture_fatigue"] }, { running_years: 0.5 }]) for (let s = 0; s < 7; s++) {
      const km = await enBoucle(plusJ(JOUR, s), 5, 0, profil, 1, 10);
      if (process.env.VOIR) console.log("arrêt", km.join());
      assert.ok(km[0] <= 35, `prémisse : la reprise n'est pas réduite (${km})`);
      for (let i = 2; i < 5; i++) assert.ok(vises[i] <= 1.25 * Math.max(km[i - 1], km[i - 2]) + 1 && km[i] <= 1.4 * Math.max(km[i - 1], km[i - 2]) && km[i] <= 1.15 * vises[i] + 1, `départ +${s} j, semaine ${i + 1} : ${km}, visés ${vises}`);
      assert.ok(Math.max(...km) >= 48, `le volume ne revient pas (${km})`);
    }
  });

  await test("la plus longue sortie récente reste vue avec deux séances de vélo chaque jour", async () => {
    // À 25 jours : au-delà de 30, elle n'autorise plus rien (`sautSortie`, 22/12/2026).
    const km = (a: number) => (a === 25 ? 24 : 7);
    const semi = [{ user_id: "u", type: "race_objective", created_at: ilYa(1), data: { race: "Semi", raceDate: ilYa(-70), distanceKm: 21.1, targetSeconds: 6000, targetTime: "1:40:00" } }];
    const longue = async (autres: number, panne = false) => (await coach(courant(km, autres), {}, panne, semi)).ctx.macroPlan[0]?.longRunKm;
    const jumeau = await longue(0);
    assert.ok(jumeau > 0, "prémisse : aucune feuille de route, le test comparerait deux vides");
    assert.equal(await longue(2), jumeau);
    assert.notEqual(await longue(2, true), jumeau, "prémisse : 60 séances suffisaient");
  });

  await test("la carte Volume de l'accueil : la médiane et les barres de tout l'historique, en dix semaines", () => {
    const T7 = Date.parse(`${JOUR}T12:00:00Z`) - 7 * 86400000;
    for (const autres of [0, 1, 2]) {
      const toutes = courant((a) => (a < 28 ? 10 : 6), autres), recues = volumePourLaCarte(toutes, JOUR);
      const courses = (l: readonly { date: string; sport?: string | null; distance_km?: number | null }[]) => l.filter((s) => s.sport === "run") as never;
      assert.deepEqual(robustWeeklyKm(courses(recues), T7, 8), robustWeeklyKm(courses(toutes), T7, 8));
      assert.deepEqual(computeWeeklyTrend(recues, 6, JOUR), computeWeeklyTrend(toutes, 6, JOUR));
      assert.notDeepEqual(robustWeeklyKm(courses(toutes.slice(0, 40)), T7, 8), robustWeeklyKm(courses(toutes), T7, 8), "prémisse : 40 séances suffisaient");
      assert.equal(recues.length, 70 * (1 + autres));
    }
    assert.deepEqual(volumePourLaCarte([{ date: ilYa(-1) }, { date: ilYa(0) }], JOUR).map((s) => s.date), [ilYa(0)], "une séance datée de demain est comptée");
  });

  await test("palier gratuit : la même fenêtre longue, sans jamais lire la charge mesurée", async () => {
    const r = await coach(activites(() => 2, (a) => (a < 7 ? 400 : 60)), { objectifSeul: true });
    assert.ok(Math.abs(r.tsb) <= 2 && Math.abs(r.ratio - 1) < 0.05, `fraîcheur ${r.tsb}, ratio ${r.ratio} : la durée n'est plus lue, la charge mesurée est lue, ou la fenêtre est restée courte`);
  });

  // ── CE QUI LISAIT ENCORE LES 60 OU 40 DERNIÈRES ACTIVITÉS (22/12/2026) ──
  const contexte = (workouts: Ligne[], plus: { profil?: Ligne; shoes?: Ligne[]; panne?: boolean; notifications?: Ligne[] } = {}) => buildAthleteContext(fauxClient({
    profiles: [{ id: "u", preferred_language: "fr", age: 32, running_years: 8, days_per_week: 5, available_days: [0, 1, 2, 3, 4, 5, 6], health_conditions: [], injury_zones: [], health_declared: true, peut_courir_30min: true, ...plus.profil }],
    performance_baselines: [{ vma_kmh: 16, max_hr: 190, tested_at: ilYa(20) }],
    notifications: plus.notifications ?? [], hrv_data: [], sleep_data: [], shoes: plus.shoes ?? [], weight_logs: [], workouts,
  }, plus.panne), "u");
  const paire = (achat: number, plus: Ligne = {}): Ligne => ({ user_id: "u", is_active: true, brand: "Marque", model: "Modèle", current_km: 0, km_at_purchase: 0, max_km: 900, purchase_date: ilYa(achat), terrain: "road", ...plus });
  const usure = (texte: string) => texte.match(/Marque Modèle : (au moins |~)(\d+) km/)?.slice(1).join("") ?? "absente";

  await test("usure des chaussures : toutes les courses depuis l'achat, avec du vélo chaque jour", async () => {
    // 80 jours à 10 km : 800 km. Lus sur 60 activités (30 jours), 300 seulement.
    assert.equal(usure((await contexte(activites(() => 2), { shoes: [paire(79)] })).text), "~800");
    assert.equal(usure((await contexte(activites(() => 2), { shoes: [paire(79, { km_at_purchase: 50 })] })).text), "~850");
  });
  await test("usure des chaussures : une lecture qui s'arrête avant l'achat donne un minimum, et le dit", async () => {
    assert.equal(usure((await contexte(activites(() => 2), { shoes: [paire(700)] })).text), "au moins 5000");
    assert.equal(usure((await contexte(activites(() => 2), { shoes: [paire(79)], panne: true })).text), "au moins 300");
    // Deux paires pour le même terrain : le compteur déclaré, jamais un calcul.
    const deux = (await contexte(activites(() => 2), { shoes: [paire(79, { current_km: 120 }), paire(79, { model: "Autre" })] })).text;
    assert.match(deux, /Marque Modèle : ~120 km .*\[compteur déclaré\]/);
  });
  await test("marche-course : un débutant qui enregistre aussi ses marches finit le programme", async () => {
    // Trois courses par semaine depuis onze semaines et demie, et deux marches par jour.
    const debutant = (semaines: number, marches: number) => Array.from({ length: semaines * 7 }, (_, a) => a).flatMap((a) => [
      ...([1, 3, 5].includes(a % 7) ? [{ id: `c${a}`, date: ilYa(a), type: "easy", sport: "run", distance_km: 4, duration_seconds: 1800, avg_hr: 140 }] : []),
      ...Array.from({ length: marches }, (_, k) => ({ id: `m${a}-${k}`, date: ilYa(a), type: "easy", sport: "walk", distance_km: 3, duration_seconds: 2400 })),
    ]);
    const etape = async (w: Ligne[]) => (await contexte(w, { profil: { peut_courir_30min: false } })).marcheCourse?.etape ?? null;
    for (const semaines of [4, 6, 9, 12]) assert.equal(await etape(debutant(semaines, 2)), await etape(debutant(semaines, 0)), `${semaines} semaines : les marches changent l'étape`);
    assert.equal(await etape(debutant(12, 2)), null, "le programme ne finit jamais");
    assert.ok((await etape(debutant(4, 2)))! >= 4, "prémisse : le programme est en cours à quatre semaines");
  });
  await test("un cycliste qui court encore n'est pas un compte vide", async () => {
    const velo = Array.from({ length: 80 }, (_, a) => ({ id: `v${a}`, date: ilYa(Math.floor(a / 4)), type: "easy", sport: "ride", distance_km: 20, duration_seconds: 3600 }));
    const courses = Array.from({ length: 12 }, (_, a) => ({ id: `c${a}`, date: ilYa(21 + 3 * a), type: "easy", sport: "run", distance_km: 8, duration_seconds: 2600 }));
    assert.equal((await contexte([...velo, ...courses])).noHistory, false);
    assert.equal((await contexte(velo)).noHistory, true, "sans aucune course, le compte reste à observer");
  });
  await test("feuille de route : la hausse affichée suit la limite du coureur", async () => {
    const course = { user_id: "u", type: "race_objective", created_at: `${ilYa(1)}T12:00:00Z`, data: { race: "Course", raceDate: ilYa(-100), distanceKm: 21.1, targetSeconds: 6300, targetTime: "" } };
    const pente = async (profil: Ligne) => { const r = (await contexte(activites((a) => (a % 7 < 5 ? 1 : 0)), { profil, notifications: [course] })).macroPlan.map((s) => s.volumeKm); return Math.max(...r.slice(0, 7)) / r[0]; };
    const libre = await pente({}), limite = await pente({ injury_zones: ["fracture_fatigue"] });
    assert.ok(limite < libre, `limité à 5 % : ×${limite.toFixed(2)}, sans limite : ×${libre.toFixed(2)}`);
    const route = (await contexte(activites((a) => (a % 7 < 5 ? 1 : 0)), { profil: { injury_zones: ["fracture_fatigue"] }, notifications: [course] })).macroPlan.map((s) => s.volumeKm);
    route.slice(0, 7).forEach((v, i) => assert.ok(v <= Math.round(route[0] * (1 + 0.05 * i)) + 1, `semaine ${i + 1} : ${route.join()}`));
    if (process.env.VOIR) console.log(route.join());
    assert.match((await contexte(activites(() => 1), { profil: { injury_zones: ["fracture_fatigue"] } })).text, /\+5 % de charge\/volume maximum par semaine/);
    assert.match((await contexte(activites(() => 1))).text, /\+10 % de charge\/volume maximum par semaine/);
  });
  await test("carte Forme et prédictions : le vélo quotidien ne fait pas baisser l'endurance", () => {
    const toutes = (velos: number) => activites((a) => (a < 200 ? 1 + velos : 0)) as unknown as Parameters<typeof computeForme>[0];
    const lu = (t: typeof toutes extends (n: number) => infer R ? R : never) => ({ seances: volumePourLaCarte(t, JOUR), demontreKm: volumeDemontre(t, JOUR) });
    const carte = (velos: number) => { const t = toutes(velos), q = t.slice(0, 40); return { e: computeForme(q, 16, null, null, null, JOUR, lu(t)).endurance, s: socleDesSeances(q, JOUR, [], lu(t)) }; };
    assert.deepEqual(carte(3), carte(0));
    assert.ok(computeForme(toutes(3).slice(0, 40), 16, null, null, null, JOUR).endurance < carte(3).e, "prémisse : quarante activités suffisaient");
    // La fiche passe par la même lecture que la carte.
    const page = readFileSync("src/components/dashboard/BentoDashboard.tsx", "utf8"), fiches = readFileSync("src/lib/indicateurs/fiches.ts", "utf8");
    assert.equal((page.match(/, volumeLu\)/g) ?? []).length, 2); assert.equal((fiches.match(/, volumeLuDe\(d\)\)/g) ?? []).length, 3);
  });
  await test("montre reliée depuis moins de quatre semaines : une charge inconnue n'est pas un feu rouge", async () => {
    const jours = (n: number) => activites((a) => (a < n ? 1 : 0), () => 90);
    const nouveau = await contexte(jours(14)), ancien = await contexte([...jours(7), ...activites((a) => (a > 90 && a < 200 ? 1 : 0))]);
    const charge = computeLoad(jours(14) as never, JOUR as never); assert.ok(charge.ratio.valeur > 1.8 || charge.tsb < -30, `prémisse : ratio ${charge.ratio.valeur}, fraîcheur ${charge.tsb}`);
    assert.notEqual(nouveau.readiness.level, "rouge");
    assert.equal(ancien.readiness.level, "rouge", "la vraie hausse après une coupure n'est plus rouge");
  });
}
main().then(() => { console.log(`\n${ok} passé(s), ${ko} échec(s)`); if (ko) process.exit(1); });
