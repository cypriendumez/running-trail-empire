// JOUR BLOQUÉ et CHOIX SANS OBJECTIF (21/12/2026). Défaut d'origine : une VMA annoncée le 25 décembre à un coureur
// sans objectif, sans aucun moyen de dire « pas ce jour-là » ni « footings seulement ».
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { buildAthleteContext } from "../src/lib/ai/coachContext";
import { joursDeCourse } from "../src/lib/coach/joursDeCourse";
import { buildWeekPlan, type PlanDay } from "../src/lib/ai/autoPlan";
import { choixSansObjectif, datesBloquees, jourBlocable, joursLibres, partDesJoursLibres } from "../src/lib/coach/joursBloques";
import { computeQualityBudget } from "../src/lib/coach/qualityBudget";
import { placerTestVma, TEST_VMA_REFAIT } from "../src/lib/coach/testVmaDemande";
import { decaleJour } from "../src/lib/streak/compute";
import { aujourdhui, FUSEAU_DEFAUT } from "../src/lib/time/fuseau";

let passed = 0; const fails: string[] = [];
async function test(nom: string, f: () => void | Promise<void>) {
  try { await f(); passed++; console.log("  ✓ " + nom); } catch (e) { fails.push(nom); console.log("  ✗ " + nom + "\n    " + (e as Error).message); }
}
const code = (p: string) => readFileSync(p, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");

type Ligne = Record<string, unknown>;
/** Faux client de lecture ; `panne` : le type de `notifications` dont la lecture échoue. */
function faux(tables: Record<string, Ligne[]>, panne?: string) {
  return { from(t: string) {
    let l = [...(tables[t] ?? [])], erreur: unknown = null; const q: Record<string, unknown> = {};
    const lire = (x: Ligne, c: string) => (c.startsWith("data->>") ? (x.data as Ligne | undefined)?.[c.slice(7)] : x[c]);
    for (const m of ["select", "not", "ilike", "or", "neq", "is", "in"]) q[m] = () => q;
    q.eq = (c: string, v: unknown) => { if (c === "type" && v === panne) erreur = { code: "57014", message: "panne" }; l = l.filter((x) => lire(x, c) === undefined || lire(x, c) === v); return q; };
    const borne = (ok: (a: string, b: string) => boolean) => (c: string, v: unknown) => { l = l.filter((x) => lire(x, c) === undefined || ok(String(lire(x, c)), String(v))); return q; };
    q.gte = borne((a, b) => a >= b); q.lte = borne((a, b) => a <= b); q.gt = borne((a, b) => a > b); q.lt = borne((a, b) => a < b);
    q.order = (c: string, o?: { ascending?: boolean }) => { l.sort((a, b) => String(lire(a, c) ?? "").localeCompare(String(lire(b, c) ?? "")) * (o?.ascending === false ? -1 : 1)); return q; };
    q.limit = (n: number) => { l = l.slice(0, n); return q; };
    q.single = q.maybeSingle = async () => ({ data: erreur ? null : l[0] ?? null, error: erreur });
    q.then = (ok: (v: unknown) => unknown, ko: (e: unknown) => unknown) => Promise.resolve({ data: erreur ? null : l, error: erreur }).then(ok, ko);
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
const bloque = (...n: number[]) => n.map((d) => ({ user_id: "u", type: "jour_bloque", created_at: J(-1), data: { date: J(d) } }));
const veut = (sansObjectif: string) => ({ user_id: "u", type: "user_settings", created_at: J(-1), data: { sansObjectif } });
const objectif = { user_id: "u", type: "race_objective", created_at: J(-1), data: { goal: "10k", name: "10 km", date: J(40), distanceKm: 10 } };
const contexte = async (notifications: Ligne[] = [], plus: Ligne = {}, panne?: string) => (await buildAthleteContext(faux({ profiles: [{ ...PROFIL, ...plus }], workouts: seances,
  sleep_data: nuits, hrv_data: [], performance_baselines: [{ user_id: "u", vma_kmh: 17, tested_at: J(-20) }], notifications }, panne), "u"))!;
const plan = (c: Awaited<ReturnType<typeof contexte>>) => buildWeekPlan(c, new Date(`${JOUR}T12:00:00Z`));
const COURSE = /^(Endurance|Récup|VMA|Seuil|Spécifique|Côtes|Sortie longue|Test|Marche\/course)$/;
const sorties = (p: PlanDay[]) => p.filter((d) => COURSE.test(d.type));
const dures = (p: PlanDay[]) => p.filter((d) => /^(VMA|Seuil|Spécifique|Côtes)$/.test(d.type));

(async () => {
  await test("la date : vrai jour, pas passé, un an au plus ; lignes illisibles et doublons écartés", () => {
    assert.deepEqual(jourBlocable("2026-12-25", "2026-12-21"), { date: "2026-12-25" }); assert.deepEqual(jourBlocable("2026-12-21", "2026-12-21"), { date: "2026-12-21" });
    assert.deepEqual(jourBlocable("2026-12-20", "2026-12-21"), { code: "date_passee" }); assert.deepEqual(jourBlocable("2028-01-01", "2026-12-21"), { code: "date_lointaine" });
    for (const d of ["2026-02-31", "25/12/2026", null, "2026-12-25T10:00", {}]) assert.deepEqual(jourBlocable(d, "2026-01-01"), { code: "date_invalide" });
    assert.deepEqual(datesBloquees([{ data: { date: "2026-12-26" } }, { data: { date: "2026-12-25" } }, { data: { date: "2026-12-25" } }, { data: null }, { data: { date: "x" } }]), ["2026-12-25", "2026-12-26"]);
  });
  await test("les jours libres : la fenêtre de sept jours, bornes comprises ; la part du volume qui reste", () => {
    const tous = [0, 1, 2, 3, 4, 5, 6]; // le 21/12/2026 est un lundi
    assert.deepEqual(joursLibres(tous, ["2026-12-25"], "2026-12-21"), [0, 1, 2, 3, 4, 6]);
    assert.deepEqual(joursLibres(tous, ["2026-12-21", "2026-12-27"], "2026-12-21"), [2, 3, 4, 5, 6]);
    assert.deepEqual(joursLibres(tous, ["2026-12-20", "2026-12-28"], "2026-12-21"), tous);
    assert.equal(partDesJoursLibres(5, 7, 5), 1); assert.equal(partDesJoursLibres(5, 7, 4), 0.8); assert.equal(partDesJoursLibres(5, 3, 2), 2 / 3); assert.equal(partDesJoursLibres(5, 7, 0), 0); assert.equal(partDesJoursLibres(5, 3, 3), 1);
  });
  await test("moteur : chacun des sept jours bloqué est un repos expliqué, et la séance passe à un autre jour", async () => {
    const libre = plan(await contexte());
    for (let d = 0; d < 7; d++) {
      const p = plan(await contexte(bloque(d))), jour = p.filter((x) => x.date === J(d));
      assert.deepEqual(jour.map((x) => x.type), ["Repos"], `J+${d}`); assert.match(jour[0].detail, /bloqué/); assert.match(jour[0].i18n!.de!.detail, /gesperrt/);
      // ⚠️ REPORTÉE HORS DES SEPT JOURS AFFICHÉS N'EST PAS PERDUE (rouge du jeudi au dimanche, vu le 24/12/2026) : le mercredi
      // J+6 bloqué, sa sortie passe au vendredi J+8. Admis seulement si la semaine de ce jour, lue en entier depuis son lundi, garde le même
      // nombre de sorties. Un dimanche bloqué le jour même : la semaine est finie, rien ne se rattrape (`remplace`).
      const rang = (new Date(`${J(d)}T12:00:00Z`).getUTCDay() + 6) % 7, enEntier = (bloques: string[]) => joursDeCourse({ dispo: PROFIL.available_days, sorties: PROFIL.days_per_week,
        courus: seances.map((s) => s.date), bloques, aujourdhui: J(d - rang) }).courir.length;
      const reportee = sorties(p).length === sorties(libre).length - 1 && (d - rang > 0 ? enEntier([J(d)]) === enEntier([]) : d === 0 && rang === 6);
      assert.ok(reportee || sorties(p).length === sorties(libre).length, `J+${d} : une sortie perdue alors qu'il reste de la place`);
      assert.equal(dures(p).length, dures(libre).length, `J+${d} : une séance dure perdue`);
    }
  });
  await test("moteur : quatre jours bloqués enlèvent des séances ET leurs kilomètres ; sept, tout", async () => {
    const libre = await contexte(), c = await contexte(bloque(1, 2, 3, 4)), p = plan(c);
    // Lu aussi par les ajustements (« décaler ») et les consignes du kiné, après le moteur.
    assert.deepEqual(c.availability.days, [0, 5, 6].map((n) => new Date(`${J(n)}T12:00:00Z`).getUTCDay()).sort());
    assert.equal(c.availability.daysPerWeek, 3); assert.equal(c.volume.targetKm, Math.round(libre.volume.targetKm * 3 / 5));
    assert.ok(sorties(p).length <= 3 && sorties(p).every((d) => ![1, 2, 3, 4].some((n) => d.date === J(n))));
    assert.ok(plan(await contexte(bloque(0, 1, 2, 3, 4, 5, 6))).every((d) => d.type === "Repos"));
  });
  await test("moteur : un jour bloqué hors des sept jours ne change rien ; dit à l'IA dans la fenêtre", async () => {
    const libre = await contexte(), loin = await contexte(bloque(7, -1));
    assert.deepEqual(plan(loin), plan(libre)); assert.ok(!loin.text.includes("JOURS BLOQUÉS"));
    assert.ok((await contexte(bloque(3))).text.includes(`aucune séance ces jours-là : ${J(3)}`));
  });
  await test("moteur : marche-course, aucune séance ni renforcement le jour bloqué", async () => {
    let vus = 0;
    for (let d = 0; d < 7; d++) {
      const c = await contexte(bloque(d), { peut_courir_30min: false, running_years: 0 }); if (c.marcheCourse) vus++;
      assert.deepEqual(plan(c).filter((x) => x.date === J(d)).map((x) => x.type), ["Repos"], `J+${d}`);
    }
    assert.equal(vus, 7, "le programme marche-course ne tourne pas : le test ne prouve rien");
  });
  await test("moteur : les 128 combinaisons de jours bloqués (visa @HeadCoach)", async () => {
    let mcReduits = 0, deuxDures = 0, longueLibre = 0;
    for (let m = 1; m < 128; m++) {
      const jours = [0, 1, 2, 3, 4, 5, 6].filter((d) => m & (1 << d)), nom = `J+${jours.join(",")}`;
      const p = plan(await contexte(bloque(...jours))), w = plan(await contexte(bloque(...jours), { peut_courir_30min: false, running_years: 0 }));
      for (const x of [...p, ...w]) if (jours.some((d) => J(d) === x.date)) assert.equal(x.type, "Repos", nom);
      const mc = w.filter((x) => x.type === "Marche/course").map((x) => x.date); if (mc.length < 3) mcReduits++;
      assert.ok(!mc.some((d) => mc.includes(decaleJour(d, 1))), `${nom} : deux jours de marche-course de suite`);
      assert.ok(!p.some((x) => /Ajoute un jour|totalise que/.test(x.why)), `${nom} : on lui reproche les jours qu'il a bloqués`);
      if (dures(p).length > 1) { deuxDures++; assert.ok(p.some((x) => /^(Endurance|Récup)$/.test(x.type)), `${nom} : que des séances dures`); }
      const l = p.find((x) => x.type === "Sortie longue");
      if (l && jours.some((d) => J(d) === decaleJour(l.date, 1))) { longueLibre++; assert.ok(!p.some((x) => x.date === decaleJour(l.date, -1) && x.title === "Repos complet" && !/bloqué/.test(x.detail)), `${nom} : deux repos autour de la sortie longue`); }
    }
    assert.ok(mcReduits && deuxDures && longueLibre, "un des cas n'est jamais rencontré : le test ne prouve rien");
    // Moins ce que la borne de `sautSortie` retire : l'invite annonce le volume que le plan pose (22/12/2026).
    const quatre = await contexte(bloque(1, 2, 3, 4));
    assert.match(quatre.text, new RegExp(`VOLUME CIBLE de la semaine à venir : ~${quatre.volume.targetKm - (quatre.volume.retireParSautKm ?? 0)} km`));
    const src = code("src/lib/ai/autoCoach.ts");
    assert.match(src, /plannedQuality: qualitesPosees\(poseesLues \?\? aVenirPosees\),/, "la ligne « Qualité prévue » recopie la feuille de route"); assert.match(src, /longRunKm: !\(poseesLues \?\? aVenirPosees\)\.some\(\(x\) => x\.sessionType === "Sortie longue"\) \? 0/);
    assert.match(src, /of \[\[depuis, decaleJour\(jourTest, -1\)\], \[decaleJour\(jourTest, 1\), decaleJour\(jourTest, 7\)\]\]\) \{\s*if \(oldest > newest\) continue;\s*const v = await retirerSeancesCoachDesJours/);
  });
  await test("le test VMA ne tombe jamais un jour bloqué, même choisi", async () => {
    const c = await contexte(), p = plan(c);
    const sans = placerTestVma(p, JOUR, c, TEST_VMA_REFAIT, null, {}).date; assert.ok(sans, "témoin : un test se pose");
    for (let d = 0; d < 7; d++) {
      const b = await contexte(bloque(d)), pose = placerTestVma(plan(b), JOUR, b, TEST_VMA_REFAIT, null, { jourVoulu: J(d), joursBloques: b.joursBloques }).date;
      assert.notEqual(pose, J(d), `J+${d}`);
    }
    const src = code("src/lib/ai/autoCoach.ts");
    assert.match(src, /placerTestVma\([^;]*joursBloques: ctx\.joursBloques/); assert.match(src, /return prescrireTestVma\([^;]*joursBloques: ctx\.joursBloques/);
    assert.match(src, /const saute = \(d: string\) => dures\.has\(decaleJour\(d, -1\)\) \|\| \(o\.sauteAujourdhui && d === jour\);\s*while \(ctx\.joursBloques\?\.includes\(jourTest\) \|\| saute\(jourTest\)\) jourTest = decaleJour\(jourTest, 1\)/);
  });
  await test("sans objectif : « footings » enlève toute vitesse et le dit, « vitesse » en garde une au plus", async () => {
    const rien = await contexte(), f = await contexte([veut("footings")]), v = await contexte([veut("vitesse")]);
    assert.ok(rien.weekPlan.qBudget >= 2, "témoin : deux séances dures sans réponse");
    assert.equal(f.weekPlan.qBudget, 0); assert.equal(v.weekPlan.qBudget, 1);
    const p = plan(f); assert.equal(dures(p).length, 0); assert.equal(dures(plan(v)).length, 1);
    assert.ok(sorties(p).length >= sorties(plan(rien)).length, "les séances retirées ne sont pas devenues des footings");
    const vite = (d: PlanDay) => /lignes droites|progressif/i.test(`${d.title} ${d.detail.replace(/Échauffement[^→]*→[^→]*→/, "")}`);
    assert.ok(plan(rien).some(vite), "témoin : un footing à accélérations sans réponse"); assert.ok(!p.some(vite), "un footing garde des accélérations");
    const longue = (x: PlanDay[]) => x.find((d) => d.type === "Sortie longue")!;
    assert.match(longue(plan(rien)).title, /progressive/i, "témoin : la sortie longue finit plus vite sans réponse"); assert.equal(longue(p).title, "Sortie longue");
    assert.ok(f.readiness.reasons.some((r) => r.includes("footings seulement"))); assert.equal(f.readiness.level, rien.readiness.level);
  });
  await test("un objectif à venir l'emporte ; une valeur inconnue ne vaut pas un choix", async () => {
    const o = await contexte([objectif]), of = await contexte([objectif, veut("footings")]);
    assert.ok(o.objective && o.weekPlan.qBudget > 0); assert.equal(of.weekPlan.qBudget, o.weekPlan.qBudget); assert.deepEqual(plan(of), plan(o));
    assert.equal(choixSansObjectif({ sansObjectif: "sprint" }), null); assert.equal(choixSansObjectif(null), null);
    const q = { level: "confirme" as const, goal: "10k" as const, phase: "DÉVELOPPEMENT", noHistory: false, pains: ["mollet"], hrvDown: true, hrvUp: false, badNight: false, acr: 1.6, tsb: -30, rpeHigh: true, rpeAvg: 9,
      hardTimePct: null, fadeSec: null, plateau: false, noMaxEffort: false, runYears: 8, weightLossMaxQuality: null, hasObjective: false, daysToRace: null, isShortGoal: false };
    const sansPasse = { ...q, pains: [], hrvDown: false, acr: 1, tsb: 0, rpeHigh: false, noHistory: true }; assert.equal(computeQualityBudget(sansPasse).qBudget, 0, "témoin : budget nul");
    assert.equal(computeQualityBudget({ ...sansPasse, sansObjectif: "vitesse" }).qBudget, 0, "le choix relève un budget réduit par la fatigue");
  });
  await test("une lecture en panne laisse le plan en place", async () => {
    await assert.rejects(contexte([], {}, "jour_bloque"), /Jours bloqués illisibles/); await assert.rejects(contexte([], {}, "user_settings"), /Réglages illisibles/);
  });
  await test("routes et écrans : enregistrer, rebâtir le plan, afficher", () => {
    const cal = code("src/app/api/calendar-entry/route.ts"), reg = code("src/app/api/settings/route.ts"), vue = code("src/components/training/CalendarView.tsx"), profil = code("src/components/profile/ProfileSettings.tsx");
    assert.equal(cal.match(/apres: "un jour (bloqué|débloqué)"/g)?.length, 2); assert.match(cal, /jourBlocable\(b\.date, auj\)/);
    assert.match(reg, /if \("sansObjectif" in patch\) await replanifierApresAction/);
    assert.match(vue, /JSON\.stringify\(\{ date: sel, kind: "bloque" \}\)/); assert.match(vue, /onClick=\{basculerBlocage\}/);
    assert.match(code("src/app/dashboard/calendrier/page.tsx"), /bloques=\{bloques\}/);
    assert.match(profil, /JSON\.stringify\(\{ sansObjectif: choixLibre \}\)/); assert.match(code("src/app/dashboard/profile/page.tsx"), /sansObjectif=\{reglagesRes\.error \? "illisible"/);
  });

  console.log(`\njour-bloque : ${passed} réussis, ${fails.length} échoués`);
  if (fails.length) process.exit(1);
})();
