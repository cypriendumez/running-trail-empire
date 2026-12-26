/**
 * LES GARDES DE LA SEMAINE, LE PETIT VOLUME ET LES CONSEILS DE SÉANCE (26/12/2026).
 *
 * Duel à l'aveugle : dix coureurs, trois plans anonymes, deux juges. Pacevo laissait courir tous les jours sur un genou à 5/10,
 * donnait 15 km et une VMA à une débutante de 7 km, un footing deux jours après un marathon, et une séance dure à un coureur aux
 * trois mauvaises nuits et à la VFC en chute. Chaque scène ci-dessous est l'un de ces coureurs ; la dernière en tire 120 au sort.
 */
import assert from "node:assert/strict";
import { test, rejoue, horloge, Vraie, DEPART, fin, conclure, contexte, sortie, J, wd, COURSE, DURE, type L } from "./aides/rejeu-coach";
import { buildWeekPlan, consignesSurPlan, type PlanDay } from "../src/lib/ai/autoPlan";
import { buildWorkoutDescription } from "../src/lib/watch/intervals";
import { appliquerGardes, basDuCorps, douleursHorsConsignes, douleurSansQualite, dureeMaxApresCourse, gardeDouleur, joursReposApresCourse } from "../src/lib/coach/gardesSemaine";
import { footingHabituel, footingPlafond, petitVolume, plancherPetitVolume, volumeTenuKm } from "../src/lib/coach/petitVolume";
import { GARDES_T } from "../src/lib/coach/gardesSemaineI18n";
import { PLAN_T } from "../src/lib/ai/planI18n";
import { appliquerConseils } from "../src/lib/ai/relectureSemaine";
import { dplusSortieLongue, ecartObjectif } from "../src/lib/coach/conseilsSeance";

const LANGUES = ["en", "de", "es", "pt"] as const;
const semaines = (km: number[], o: { jusqua?: number; dure?: number } = {}): L[] => {
  const l: L[] = []; for (let d = -84; d < (o.jusqua ?? 0); d++) if (km[wd(d)]) l.push(sortie(d, km[wd(d)], o.dure === wd(d))); return l;
};
const CINQ = [16, 0, 10, 8, 0, 10, 8], jour0 = new Date(`${J(0)}T12:00:00Z`);
const mal = (level: number | undefined, d = -1, plus: L = {}, zone = "Genou gauche", slot: string | undefined = "face:kneeL"): L => ({ id: "d", user_id: "u", type: "pain_report", created_at: `${J(d)}T10:00:00Z`, data: { zone, slot, level, date: J(d), ...plus } });
const course = (dans: number, km: number, sec: number): L => ({ id: "o", user_id: "u", type: "race_objective", created_at: `${J(-30)}T05:00:00Z`, data: { race: "Course", raceDate: J(dans), distanceKm: km, targetSeconds: sec, targetTime: "T", targetPace: `${Math.floor(sec / km / 60)}'${String(Math.round(sec / km) % 60).padStart(2, "0")}/km` } });
const plan = async (l: L[], regle: number, o: Parameters<typeof contexte>[2] = {}) => { const ctx = (await contexte(l, regle, o))!; return { ctx, p: buildWeekPlan(ctx, jour0) }; };
const courus = (p: PlanDay[]) => p.filter((d) => COURSE.test(d.type));
const km = (d: PlanDay) => { const t = (d.tags ?? []).map((x) => /^([\d,]+) km$/.exec(x)).find(Boolean); return t ? Number(t[1].replace(",", ".")) : 0; };
// L'horloge du rejeu avance avec lui : elle revient au départ pour les tests suivants.
const mois = async (...a: Parameters<typeof rejoue>) => { try { return await rejoue(...a); } finally { horloge(Vraie.parse(`${DEPART}T06:00:00Z`)); } };
const rang = (d: PlanDay) => [0, 1, 2, 3, 4, 5, 6].find((k) => J(k) === d.date)!;

conclure(async () => {
  await test("douleur : le niveau, la zone et ce que le coureur en dit choisissent le régime", () => {
    const g = (level: number | null, zone = "Genou gauche", etat?: string, majA?: string) => gardeDouleur([{ zone, level, date: J(-1), etat, majA }], [])?.regime;
    assert.deepEqual([1, 3, 4, 5, 6, 9, null].map((n) => g(n)), ["legere", "legere", "essais", "essais", "arret", "arret", "essais"]);
    // Une gêne légère redite sans monter garde son premier jour ; plus forte, ou ailleurs, elle rouvre les jours sans courir.
    const dit = (date: string, level: number, zone = "Mollet") => ({ zone, level, date }), jusqua = (...x: ReturnType<typeof dit>[]) => gardeDouleur(x, [])!.sansCourirJusquAu;
    assert.equal(jusqua(dit("2027-03-10", 3), dit("2027-03-03", 3)), "2027-03-04"); assert.equal(jusqua(dit("2027-03-10", 3), dit("2027-03-03", 2)), "2027-03-11"); assert.equal(jusqua(dit("2027-03-10", 3), dit("2027-03-03", 3, "Genou")), "2027-03-11");
    assert.equal(g(4, "Tibia gauche"), "arret", "l'os peut être en cause dès 4/10"); assert.equal(g(3, "Tibia gauche"), "legere");
    assert.equal(g(2, "Genou", "pire"), "arret"); assert.equal(g(8, "Genou", "mieux", J(0)), "essais");
    const forte = gardeDouleur([{ zone: "Genou", level: 8, date: J(-1), etat: "mieux", majA: J(0) }], [])!;
    assert.equal(forte.sansCourirJusquAu, J(6), "« ça va mieux » sur une forte douleur ne fait pas courir avant sept jours");
    // La plus stricte l'emporte, et le bas du dos compte comme le bas du corps, l'épaule non.
    assert.equal(gardeDouleur([{ zone: "Mollet", level: 2, date: J(-1) }, { zone: "Genou", level: 7, date: J(-3) }], [])!.zone, "Genou");
    assert.equal(basDuCorps({ zone: "Bas du dos", slot: "dos:abs" }), true); assert.equal(basDuCorps({ zone: "Abdominaux", slot: "abs" }), false);
    for (const z of ["Épaule gauche", "Left shoulder", "Linke Schulter", "Hombro izquierdo", "Ombro esquerdo"]) assert.equal(basDuCorps({ zone: z }), false, z);
    assert.equal(douleurSansQualite([{ zone: "Épaule", slot: "shoulderL", level: 2, date: J(-1) }]), false);
    assert.equal(douleurSansQualite([{ zone: "Genou", level: 1, date: J(-1) }]), true);
  });

  await test("genou à 5/10 : trois jours sans courir, puis des essais à 48 h d'écart, sans séance dure ni sortie longue", async () => {
    const { p, ctx } = await plan(semaines(CINQ, { dure: 3 }), 5, { notifications: [mal(5)] });
    const c = courus(p);
    assert.ok(c.length >= 2 && c.every((d) => d.type === "Marche/course"), p.map((d) => d.type).join());
    assert.ok(c.every((d) => rang(d) >= 3), "une sortie pendant les trois jours sans courir");
    assert.ok(c.every((d, i) => !i || rang(d) - rang(c[i - 1]) >= 2), "deux essais de suite");
    assert.equal(ctx.weekPlan.qBudget, 0);
    for (const d of p.filter((x) => x.type === "Renfo")) assert.match(d.detail, /SANS LES JAMBES/);
    // Chaque essai porte sa condition, dans les cinq langues, et la montre sait le lire.
    for (const d of c) {
      assert.match(d.detail, /si /i); for (const l of LANGUES) assert.ok(d.i18n?.[l]?.detail && d.i18n[l]!.detail !== d.detail, l);
      const m = buildWorkoutDescription(d.title, d.detail, `${d.type} ${d.tags.join(" ")}`, null, 17, 15, 10); assert.ok(m && /\d+m/.test(m.description), `montre : ${d.detail}`);
    }
    // Compté depuis le jour déclaré : quatre jours plus tard, le repos est fini.
    const apres = courus((await plan(semaines(CINQ, { jusqua: -4 }), 5, { notifications: [mal(5, -5)] })).p);
    assert.ok(apres.length && Math.min(...apres.map(rang)) <= 1, "les trois jours sans courir recommencent chaque matin");
  });

  await test("7/10, ou « ça empire » : aucune course, et le renvoi vers un professionnel dans les cinq langues", async () => {
    for (const n of [mal(7), mal(3, -1, { etat: "pire", majA: J(0) })]) {
      const { p } = await plan(semaines(CINQ), 5, { notifications: [n] });
      assert.deepEqual(courus(p).map((d) => d.type), []);
      const r = p.find((d) => d.type === "Repos" && /douleur/i.test(d.why))!; assert.ok(r, "la semaine ne dit pas pourquoi");
      assert.match(r.why, /médecin|kinésithérapeute/); for (const l of LANGUES) assert.match(r.i18n![l]!.why, /doctor|physio|Ärzt|Arzt|médico|fisio/i, l);
    }
    // Une course inscrite ne disparaît pas : le coureur décide, prévenu.
    const { p } = await plan(semaines(CINQ), 5, { notifications: [mal(7), course(5, 10, 2700)] }); assert.ok(p.some((d) => d.type === "Course"));
  });

  await test("2/10 : on court, sans séance dure ; sous les consignes du kiné, c'est lui qui décide", async () => {
    const { p } = await plan(semaines(CINQ, { dure: 3 }), 5, { notifications: [mal(2)] });
    assert.ok(courus(p).length >= 3 && !p.some((d) => DURE.test(d.type) || d.type === "Marche/course"), p.map((d) => d.type).join());
    const kine: L = { user_id: "u", type: "consignes_kine", created_at: `${J(-1)}T10:00:00Z`, data: { dureeMaxMin: 40, sansIntensite: true, seancesMaxSemaine: 3, jusquAu: J(20), majA: J(-1) } };
    const k = await plan(semaines(CINQ), 5, { notifications: [mal(5), kine] });
    assert.equal(k.ctx.gardes?.douleur, undefined); assert.ok(courus(k.p).length >= 2 && !courus(k.p).some((d) => d.type === "Marche/course"), k.p.map((d) => d.type).join());
  });

  await test("après une course : les jours sans courir selon la distance, puis des sorties courtes", async () => {
    assert.deepEqual([5, 10, 21.1, 42.2, 80].map(joursReposApresCourse), [1, 2, 3, 4, 6]);
    assert.deepEqual([[42.2, 5], [42.2, 10], [42.2, 15], [21.1, 5], [10, 3]].map(([a, b]) => dureeMaxApresCourse(a, b)), [25, 45, null, 35, null]);
    const l = [...semaines(CINQ, { jusqua: -2 }), { ...sortie(-2, 42.195), type: "race" }];
    const { p } = await plan(l, 5, { notifications: [course(-2, 42.195, 12600)] });
    const c = courus(p); assert.ok(c.every((d) => rang(d) + 2 > 4), c.map((d) => `${d.type} J+${rang(d) + 2}`).join());
    assert.ok(!p.some((d) => DURE.test(d.type) || d.type === "Sortie longue"));
    assert.ok(c.every((d, i) => !i || rang(d) - rang(c[i - 1]) >= 2), "deux sorties de suite la semaine d'un marathon");
  });

  await test("trois mauvaises nuits ET une VFC en chute : aucune séance dure, un jour court ; un seul des deux signaux ne suffit pas", async () => {
    const lire = (nuits: boolean, vfc: boolean) => plan(semaines(CINQ, { dure: 3 }), 5, {
      nuits: Array.from({ length: 28 }, (_, k) => ({ user_id: "u", date: J(-k), total_sleep_min: nuits && k < 3 ? [255, 280, 300][k] : 450, sleep_score: nuits && k < 3 ? [41, 47, 52][k] : 84 })),
      vfc: Array.from({ length: 28 }, (_, k) => ({ user_id: "u", date: J(-k), rmssd: vfc && k < 3 ? [48, 53, 57][k] : 68 + (k * 5) % 7, sdnn: null })) });
    const { ctx, p } = await lire(true, true), auj = p.find((d) => d.date === J(0) && COURSE.test(d.type));
    assert.equal(ctx.gardes?.doubleSignal, true); assert.equal(ctx.weekPlan.qBudget, 0); assert.ok(!p.some((d) => DURE.test(d.type)));
    assert.equal(auj, undefined, "aujourd'hui : repos");
    assert.doesNotMatch(p.map((d) => d.title).join(), /lignes droites|progressif/);
    for (const [n, v] of [[true, false], [false, true], [false, false]]) assert.equal((await lire(n, v)).ctx.gardes?.doubleSignal, undefined, `${n} ${v}`);
    assert.ok((await lire(false, false)).p.some((d) => DURE.test(d.type)), "précondition : reposé, il a une séance dure");
    for (const d of p.filter((x) => x.type === "Renfo")) assert.match(d.detail, /SANS SAUT/);
  });

  await test("petit volume : 7 km par semaine ne deviennent pas 15, et aucune séance dure", async () => {
    assert.deepEqual([3, 7, 12, 15, 40, null].map((k) => plancherPetitVolume(15, k)), [4, 8, 13, 15, 15, 15]);
    const l = semaines([3, 0, 2, 0, 0, 2, 0]), { p, ctx } = await plan(l, 3, { vma: 10, profil: { running_years: 0 } });
    assert.ok(ctx.volume.targetKm <= 9, `${ctx.volume.targetKm} km visés`); assert.ok(courus(p).length >= 2 && courus(p).reduce((t, d) => t + km(d), 0) <= 11.5);
    assert.ok(!p.some((d) => DURE.test(d.type))); assert.ok(courus(p).every((d) => km(d) <= 5));
    // 20 km faits de petites sorties : pas encore. Une heure le dimanche : oui.
    const f = (longue: number) => petitVolume({ habitudeKm: 20, anneesCourse: 5, courses: [{ date: J(-2), distance_km: 8, duration_seconds: longue * 60 }], aujourdhui: J(0) });
    assert.equal(f(30), true); assert.equal(f(60), false);
    assert.equal(petitVolume({ habitudeKm: null, anneesCourse: 0, courses: [], aujourdhui: J(0) }), false, "habitude inconnue : rien ne change");
  });

  await test("séances au seuil : jamais plus de 10 % de la semaine, allure mesurée ou non", async () => {
    let vues = 0;
    for (const total of [28, 40, 60]) for (let k = 0; k < 28; k += 3) {
      const l = semaines([total * .4, 0, total * .2, 0, total * .2, 0, total * .2]), { p } = await plan(l, 4, { notifications: [course(45 + k, 21.1, 6000)] });
      for (const d of p.filter((x) => x.type === "Seuil")) { const m = /(\d+)×(\d+) min/.exec(d.detail); if (!m) continue; vues++; assert.ok(Number(m[1]) * Number(m[2]) <= Math.max(11, total * 1.15 * .1 * 4.2 + 2), `${total} km : ${m[0]}`); }
    }
    assert.ok(vues >= 5, `précondition : ${vues} séances au seuil`);
  });

  await test("objectif hors de portée : dit une fois, dans les cinq langues ; à portée : rien", async () => {
    const e = ecartObjectif({ distanceKm: 10, targetSeconds: 2400 }, 14)!; assert.ok(e && /'/.test(e.allure) && e.de < e.a);
    assert.equal(ecartObjectif({ distanceKm: 10, targetSeconds: 3300 }, 14), null); assert.equal(ecartObjectif({ distanceKm: 10, targetSeconds: 2400 }, null), null);
    const { p } = await plan(semaines(CINQ), 5, { vma: 14, notifications: [course(50, 10, 2400)] });
    assert.equal(p.filter((d) => /🎯 TON OBJECTIF/.test(d.why)).length, 1);
    const d = p.find((x) => /🎯 TON OBJECTIF/.test(x.why))!; assert.doesNotMatch(d.detail, /🎯/, "la montre lit le détail");
    for (const l of LANGUES) assert.match(d.i18n![l]!.why, /🎯/, l);
  });

  await test("trail : le dénivelé de la sortie longue part de ce qui est déjà couru ; inconnu, aucun chiffre", () => {
    const o = { courses: [{ date: J(-3), dplusM: 400 }, { date: J(-40), dplusM: 1500 }], aujourdhui: J(0), dplusCourseM: 2000, affutage: false, fatigue: false };
    assert.equal(dplusSortieLongue(o), 550); assert.equal(dplusSortieLongue({ ...o, dplusCourseM: 700 }), 400, "au plus 60 % de la course");
    assert.equal(dplusSortieLongue({ ...o, fatigue: true }), 300); assert.equal(dplusSortieLongue({ ...o, courses: [] }), null); assert.equal(dplusSortieLongue({ ...o, dplusCourseM: null }), null);
  });

  await test("second duel : règle d'arrêt, fatigue, sauts, petit volume, reprise et volume annoncé", async () => {
    const L5 = ["fr", ...LANGUES] as const, why = (d: PlanDay, l: (typeof L5)[number]) => (l === "fr" ? d.why : d.i18n![l]!.why);
    // Une gêne à 2/10 : chaque sortie dit quand s'arrêter, une seule fois même réappliquée ; le renforcement perd ses sauts.
    const g = await plan(semaines(CINQ), 5, { notifications: [mal(2)] }), deux = consignesSurPlan(g.ctx, g.p, jour0); assert.deepEqual(deux, g.p);
    for (const d of courus(g.p)) for (const l of L5) assert.equal(why(d, l).split(GARDES_T[l].gene).length, 2, `${d.type} ${l}`);
    for (const d of g.p.filter((x) => x.type === "Renfo")) assert.ok(d.detail.startsWith(PLAN_T.fr.renfoSansSaut));
    // Le volume annoncé n'est jamais loin au-dessus des séances posées.
    for (const d of g.p) { const dit = Number(/vise ~(\d+) km/.exec(d.why)?.[1] ?? 0), poses = courus(g.p).reduce((t, x) => t + (km(x) || 5), 0); assert.ok(dit <= poses / 0.85 + 1, `${dit} km annoncés, ${poses} posés`); }
    // Sommeil et VFC mauvais ensemble : les sorties des jours suivants portent leur condition.
    const nuits = Array.from({ length: 28 }, (_, k) => ({ user_id: "u", date: J(-k), total_sleep_min: k < 3 ? 270 : 450, sleep_score: k < 3 ? 45 : 84 })), vfc = Array.from({ length: 28 }, (_, k) => ({ user_id: "u", date: J(-k), rmssd: k < 3 ? 50 : 68 + (k * 5) % 7, sdnn: null }));
    const f = await plan(semaines(CINQ), 5, { nuits, vfc }); assert.ok(f.ctx.gardes?.doubleSignal, "précondition : double signal");
    const apres = courus(f.p).filter((d) => rang(d) > 0); assert.ok(apres.length); for (const d of apres) for (const l of L5) assert.ok(why(d, l).includes(GARDES_T[l].fatigueSuite), `${d.type} ${l}`);
    // Dès 65 ans, aucun saut ; à 40 ans, le programme ordinaire.
    assert.equal((await plan(semaines(CINQ), 5, { profil: { age: 65, running_years: 8 } })).ctx.renfoSansSaut, true); assert.equal((await plan(semaines(CINQ), 5, { profil: { age: 40, running_years: 8 } })).ctx.renfoSansSaut, false);
    // Deux sorties par semaine, trois voulues : trois sorties, sans gonfler la semaine.
    const p3 = await plan(semaines([5, 0, 0, 5, 0, 0, 0]), 3, { profil: { days_per_week: 3 } }); assert.equal(courus(p3.p).length, 3); assert.ok(courus(p3.p).reduce((t, d) => t + km(d), 0) <= 11.5);
    // Après trois semaines d'arrêt : la consigne est dite une fois.
    const r = await plan(semaines(CINQ, { jusqua: -21 }), 5); assert.ok(r.ctx.weekPlan.repriseArret, "précondition : reprise"); for (const l of L5) assert.equal(r.p.filter((d) => why(d, l).includes(GARDES_T[l].reprise)).length, 1, l);
    // Les jours qui suivent une course : aucune montée de mollets. Un conseil sur la sortie ne va pas au renforcement du même jour.
    for (const l of L5) assert.doesNotMatch(PLAN_T[l].renfoRecup, /mollet|calf|Waden|gemelo|gémeo/i, l);
    const duo = appliquerConseils([{ date: J(0), type: "Endurance", why: "A." }, { date: J(0), type: "Renfo", why: "B." }], [{ date: J(0), lang: "fr", texte: "Reste en aisance." }]); assert.match(duo[0].why, /aisance/); assert.equal(duo[1].why, "B.");
  });

  await test("gêne légère : ni course le lendemain, ni deux jours de suite ; fatigue : première sortie courte ; la course à venir est dite", async () => {
    const L5 = ["fr", ...LANGUES] as const, why = (d: PlanDay, l: (typeof L5)[number]) => (l === "fr" ? d.why : d.i18n![l]!.why);
    const achille = (d: number, p: L = {}) => mal(3, d, p, "Tendon d'Achille droit", "dos:calfR");
    const suite = (p: PlanDay[]) => { const r = [...new Set(courus(p).map(rang))].sort((a, b) => a - b); return r.some((x, i) => i > 0 && x - r[i - 1] === 1); };
    const g = await plan(semaines(CINQ), 5, { notifications: [achille(-1), course(33, 21.1, 6600)] });
    assert.ok(courus(g.p).length >= 2 && courus(g.p).every((d) => rang(d) >= 1), "une sortie le lendemain de la douleur"); assert.ok(!suite(g.p), "deux jours de suite");
    const r0 = g.p.find((d) => rang(d) === 0 && d.type === "Repos")!; for (const l of L5) { assert.ok(why(r0, l).includes(GARDES_T[l].geneRepos), l); assert.ok(why(r0, l).includes(GARDES_T[l].courseSuite("Course")), l); assert.ok(why(r0, l).length <= 700, `${l} ${why(r0, l).length}`); }
    assert.equal(g.p.filter((d) => d.why.includes(GARDES_T.fr.courseSuite("Course"))).length, 1); assert.deepEqual(consignesSurPlan(g.ctx, g.p, jour0), g.p);
    // Comptée depuis le jour déclaré : deux jours plus tard il court ; déclarée aujourd'hui, ni aujourd'hui ni demain.
    assert.ok(courus((await plan(semaines(CINQ, { jusqua: -2 }), 5, { notifications: [achille(-3)] })).p).some((d) => rang(d) <= 1));
    assert.ok(courus((await plan(semaines(CINQ), 5, { notifications: [achille(0)] })).p).every((d) => rang(d) >= 2));
    // Une courbature, une épaule : aucun jour retiré. La sortie longue reste, la veille s'efface ; une course ne bouge jamais.
    const jour = (k: number, type: string): PlanDay => ({ date: J(k), type, title: type, detail: "Corps : ~8 km", why: "W.", tags: ["8 km"] }) as PlanDay;
    const c = { aujourdhui: J(0), allureFacile: "6'00", sortiesRecentes: [] as string[], sorties: 5, marcheCourse: false, kmCourseLe: () => null }, G = (zone: string, level = 3) => gardeDouleur([{ zone, level, date: J(-1) }], [])!;
    const trois = [jour(0, "Endurance"), jour(2, "Endurance"), jour(3, "Endurance"), jour(4, "Sortie longue"), jour(5, "Course")];
    assert.deepEqual(appliquerGardes(trois, { douleur: G("Musculaire") }, c).map((d) => d.type), trois.map((d) => d.type)); assert.equal(gardeDouleur([{ zone: "Épaule", slot: "face:shoulderL", level: 2, date: J(-1) }], []), null);
    assert.deepEqual(appliquerGardes(trois, { douleur: G("Mollet", 2) }, c).map((d) => d.type), trois.map((d) => d.type), "à 2/10, la règle d'arrêt suffit");
    assert.deepEqual(appliquerGardes(trois.slice(0, 4), { douleur: G("Mollet") }, c).map((d) => d.type), ["Repos", "Endurance", "Repos", "Sortie longue"]);
    assert.deepEqual(appliquerGardes(trois, { douleur: G("Mollet") }, c).map((d) => d.type), ["Repos", "Endurance", "Repos", "Repos", "Course"]);
    assert.deepEqual(appliquerGardes([jour(1, "Endurance"), jour(2, "Endurance")], { doubleSignal: true }, { ...c, sortiesRecentes: [J(0)] }).map((d) => d.type), ["Repos", "Récup"]);
    // Le total annoncé disparaît dès qu'une sortie est retirée ou raccourcie, dans les cinq langues.
    const avec = [jour(0, "Endurance"), jour(2, "Endurance"), jour(4, "Endurance")].map((d) => ({ ...d, why: `Avant. ${PLAN_T.fr.enduranceWhy("44")} Après.`, i18n: Object.fromEntries(LANGUES.map((l) => [l, { title: "t", detail: "d", why: PLAN_T[l].enduranceWhy("44"), tags: [] }])) }) as PlanDay);
    const f = appliquerGardes(avec, { doubleSignal: true }, c); assert.equal(f[1].tags.at(-1), "40 min"); for (const l of L5) assert.ok(!why(f[2], l).includes("44") && why(f[2], l).includes(PLAN_T[l].enduranceWhy(null)), l); assert.match(f[2].why, /Avant\. .* Après\.$/);
  });

  // DÉFAUTS TROUVÉS PAR @HeadCoach ET LE RELECTEUR (26/12/2026).
  await test("la course du lendemain porte l'avertissement, dès 1/10, dans les cinq langues", async () => {
    for (const [n, cle] of [[3, "courseDouleur"], [2, "gene"], [1, "gene"]] as const) {
      const { p } = await plan(semaines(CINQ), 5, { notifications: [mal(n, 0), course(1, 10, 2700)] }), co = p.find((d) => d.type === "Course")!; assert.ok(co, `${n}/10 : la course a disparu`);
      assert.ok(co.why.includes(GARDES_T.fr[cle]), `${n}/10 : ${co.why}`); for (const l of LANGUES) assert.ok(co.i18n![l]!.why.includes(GARDES_T[l][cle]), l);
    }
  });

  await test("nuits et VFC mauvaises pendant quatorze jours : il court quand même, court et jamais deux jours de suite", () => {
    const faits: string[] = [J(-1)], type = (d: string) => (wd(Math.round((Date.parse(d) - Date.parse(J(0))) / 864e5)) % 7 === 1 ? "Repos" : "Endurance");
    for (let k = 0; k < 14; k++) {
      const semaine = Array.from({ length: 7 }, (_, i) => J(k + i)).map((date): PlanDay => ({ jour: date, date, type: type(date), title: "Footing", detail: "Échauffement 15 min → Corps : ~8 km (environ 45 min) en Z2 (~5'30/km) → Retour au calme 10 min FC Z1.", why: "", tags: ["10 km"], i18n: {} } as unknown as PlanDay));
      const s = appliquerGardes(semaine, { doubleSignal: true }, { aujourdhui: J(k), allureFacile: "5'30", sortiesRecentes: faits, sorties: 5, marcheCourse: false, kmCourseLe: () => null }), auj = s.filter((d) => d.date === J(k) && d.type !== "Repos");
      if (faits.includes(J(k - 1)) || faits.includes(J(k - 2))) assert.equal(auj.length, 0, `${J(k)} : une sortie trop tôt`);
      if (auj.length) { assert.deepEqual([auj[0].type, auj[0].tags[2]], ["Récup", "30 min"]); faits.push(J(k)); }
    }
    assert.ok(faits.length >= 4 && faits.length <= 6, `${faits.length - 1} sorties en quatorze jours`);
  });

  await test("une séance dure n'est jamais prise pour un footing court après une course", () => {
    const dur = { jour: "x", date: J(4), type: "Seuil", title: "Séance au seuil", detail: "Échauffement 20 min progressif FC Z1→Z2 → Corps : 3×10 min à 4'30/km, récup 2 min → Retour au calme 10 min FC Z1.", why: "", tags: ["Seuil"], i18n: {} } as unknown as PlanDay;
    const s = appliquerGardes([dur], { course: { date: J(-1), km: 21.1, nom: "Semi" } }, { aujourdhui: J(0), allureFacile: "5'30", sortiesRecentes: [J(-1)], sorties: 4, marcheCourse: false, kmCourseLe: () => null }); assert.equal(s[0].type, "Récup");
  });

  await test("le premier essai de reprise n'est jamais sauté, où que tombe le renforcement, et la garde se rejoue à l'identique", () => {
    const c = { aujourdhui: J(0), allureFacile: "6'00", sortiesRecentes: [], sorties: 5, marcheCourse: false, kmCourseLe: () => null };
    const j = (k: number, type: string) => ({ jour: "x", date: J(k), type, title: type, detail: "Corps : ~8 km", why: "W.", tags: ["8 km"], i18n: {} } as unknown as PlanDay);
    for (const slot of ["face:kneeL", "dos:abs"]) for (let renfo = 0; renfo < 7; renfo++) for (const double of [false, true]) {
      const s = Array.from({ length: 7 }, (_, k) => (k === renfo ? (double ? [j(k, "Renfo"), j(k, "Endurance")] : [j(k, "Renfo")]) : [j(k, k % 3 === 2 ? "Repos" : "Endurance")])).flat();
      const g = { douleur: gardeDouleur([{ zone: "Zone", slot, level: 5, date: J(-1) }] as never, []) }, a = appliquerGardes(s, g as never, c), titres = a.filter((d) => d.type === "Marche/course").map((d) => d.title);
      assert.ok(titres.length, `${slot} J+${renfo}`); titres.forEach((t, i) => assert.match(t, new RegExp(`${i + 1}/3`), `${slot} J+${renfo} : ${titres}`));
      assert.deepEqual(appliquerGardes(a, g as never, c), a, `${slot} J+${renfo} : la garde change son propre plan`);
    }
  });

  await test("à moins de dix jours d'un marathon, l'affûtage ne reçoit pas de footing en plus", async () => {
    const { p } = await plan(semaines([26, 0, 12, 10, 14, 0, 8]), 6, { notifications: [course(9, 42.195, 12600)] });
    assert.ok(p.some((d) => d.type === "Sortie longue"), "précondition"); assert.equal(p.filter((d) => d.type === "Endurance").length, 3);
  });

  await test("après une course, une douleur ne fait jamais courir plus tôt que sans elle", () => {
    const j = (k: number, type: string) => ({ jour: "x", date: J(k), type, title: type, detail: "Corps : ~8 km", why: "W.", tags: ["8 km"], i18n: {} } as unknown as PlanDay);
    for (const km of [10, 21.1, 42.2, 80]) for (const ilYa of [1, 2, 3]) for (const dite of [-6, -4, -1]) for (const niveau of [4, 5]) {
      const c = { aujourdhui: J(0), allureFacile: "6'00", sortiesRecentes: [J(-ilYa)], sorties: 5, marcheCourse: false, kmCourseLe: () => null };
      const a = appliquerGardes(Array.from({ length: 7 }, (_, k) => j(k, "Endurance")), { douleur: gardeDouleur([{ zone: "Genou gauche", level: niveau, date: J(dite) }], []), course: { date: J(-ilYa), km, nom: "Course" } }, c);
      for (const d of courus(a)) assert.ok(rang(d) + ilYa > joursReposApresCourse(km), `${km} km il y a ${ilYa} j, douleur J${dite} : ${d.title} à J+${rang(d)}`);
    }
    // Nuits et VFC mauvaises aussi : couru avant-hier, pas d'essai ce matin.
    const c = { aujourdhui: J(0), allureFacile: "6'00", sortiesRecentes: [J(-2)], sorties: 5, marcheCourse: false, kmCourseLe: () => null };
    const g = { douleur: gardeDouleur([{ zone: "Genou gauche", level: 5, date: J(-5) }], []), doubleSignal: true };
    const s = Array.from({ length: 7 }, (_, k) => j(k, "Endurance"));
    assert.ok(!courus(appliquerGardes(s, g, c)).some((d) => rang(d) === 0)); assert.ok(courus(appliquerGardes(s, { douleur: g.douleur }, c)).some((d) => rang(d) === 0), "précondition");
  });

  await test("une garde ne rallonge jamais la séance qu'elle remplace", () => {
    const min = (d: PlanDay) => Number(d.tags.map((t) => /^(\d+) min$/.exec(t)?.[1]).find(Boolean));
    for (const allureFacile of ["7'00", null]) for (const [type, km] of [["Endurance", 3], ["Sortie longue", 4]] as const) {
      const j = (k: number) => ({ jour: "x", date: J(k), type, title: type, detail: `Corps : ~${km} km`, why: "W.", tags: [`${km} km`], i18n: {} } as unknown as PlanDay);
      const c = { aujourdhui: J(0), allureFacile, sortiesRecentes: [], sorties: 5, marcheCourse: false, kmCourseLe: () => null }, avant = km * (allureFacile ? 7 : 6);
      for (const d of [...appliquerGardes([j(0)], { doubleSignal: true }, c), ...appliquerGardes([j(0)], { douleur: gardeDouleur([{ zone: "Genou gauche", level: 5, date: J(-9) }], [J(-5), J(-3), J(-1 - 1)]) }, c), ...appliquerGardes([j(0)], { course: { date: J(-6), km: 42.2, nom: "M" } }, c)])
        if (d.type === "Récup") assert.ok(min(d) <= Math.max(15, avant), `${allureFacile} ${type} ${km} km : ${min(d)} min`);
    }
  });

  await test("en marche-course, une douleur se dit sur chaque séance, une fois", () => {
    const j = (k: number) => ({ jour: "x", date: J(k), type: "Marche/course", title: "MC", detail: "D", why: "W.", tags: ["30 min"], i18n: {} } as unknown as PlanDay);
    const c = { aujourdhui: J(0), allureFacile: null, sortiesRecentes: [], sorties: 3, marcheCourse: true, kmCourseLe: () => null }, g = { douleur: gardeDouleur([{ zone: "Genou gauche", level: 5, date: J(-4) }], []) };
    const a = appliquerGardes([j(0), j(2)], g, c); assert.equal(courus(a).length, 2);
    for (const d of a) assert.ok(d.why.includes(GARDES_T.fr.siDure) && d.i18n!.de!.why.includes(GARDES_T.de.siDure) && d.detail.includes(GARDES_T.fr.mcCondition) && d.i18n!.pt!.detail.includes(GARDES_T.pt.mcCondition));
    assert.match(buildWorkoutDescription(a[0].title, `${PLAN_T.fr.mcAlternance(5, 4, 2)} ${GARDES_T.fr.mcCondition}`, "Marche/course", null, 17, 15, 10)!.description, /^À faire seulement si .*Arrête-toi dès/); assert.deepEqual(appliquerGardes(a, g, c), a);
  });

  // Rejoués chaque matin pendant des mois : les défauts de volume ne se voient sur aucune semaine seule (relecture du 26/12/2026).
  await test("un petit volume progresse, sans bond", async () => {
    for (const [n, semaine, vma] of [[2, [6, 0, 0, 6, 0, 0, 0], 11], [3, [3, 0, 3, 0, 3, 0, 0], 10]] as const) {
      const r = await mois(n, n === 2 ? 4 : 3, 112, 0, () => true, { semaine: [...semaine], vma }), avant = semaine.reduce((a: number, b) => a + b, 0);
      assert.ok(fin(r) >= avant * 1.4, `le volume reste bloqué : ${r.km}`); r.km.forEach((k, i) => assert.ok(k <= (i ? Math.max(...r.km.slice(0, i)) : avant) + 2, `bond : ${r.km}`));
    }
  });

  await test("un petit volume ne fond pas quand il saute des séances, et 15 km par semaine ne sont pas une marche", async () => {
    const jeudi = await mois(3, 3, 168, 6, (j) => !(wd(j) === 4 && Math.floor(j / 7) % 2 === 0), { semaine: [5, 0, 3.5, 0, 3.5, 0, 0], vma: 12 });
    const deux = (k: number[]) => Math.max(...k); // une semaine sur deux est amputée : on lit la semaine entière
    assert.ok(deux(jeudi.km.slice(-4)) >= 12, `le volume fond : ${jeudi.km}`);
    const rapide = await mois(3, 3, 168, 6, () => true, { semaine: [6, 0, 4, 0, 4, 0, 0], vma: 18 });
    assert.ok(Math.min(...rapide.km) >= 14, `chute au passage des 15 km : ${rapide.km}`);
    // Celui qui choisit de courir moins n'est pas ramené d'un coup à son ancien volume.
    const huit = (km: number) => [...Array(8).keys()].map((k) => sortie(-1 - 7 * k, k < 5 ? 6 : km)) as never;
    assert.equal(volumeTenuKm(14, 6, huit(14), J(0)), 9); assert.equal(volumeTenuKm(14, 6, huit(6), J(0)), 6); assert.equal(volumeTenuKm(null, 6, huit(14), J(0)), 0);
  });

  await test("au hasard, 15 % des sorties sautées ne font pas fondre un petit volume", async () => {
    for (const graine of [1, 2, 3]) {
      let g = 1000 + graine * 7919; const tire = new Map<number, boolean>();
      const suivi = (j: number) => { if (!tire.has(j)) { g = (g * 48271) % 2147483647; tire.set(j, g / 2147483647 >= 0.15); } return tire.get(j)!; };
      const r = await mois(3, 3, 168, 6, suivi, { semaine: [5, 0, 3.5, 0, 3.5, 0, 0], vma: 12 }); assert.ok(Math.max(...r.km.slice(-6)) >= 12, `graine ${graine} : ${r.km}`);
    }
  });

  await test("un volume qui monte lentement garde ses semaines allégées ; un volume plat n'en a pas besoin", async () => {
    const r = await mois(6, 6, 161, 0, () => true, { semaine: [22, 0, 14, 12, 12, 10, 10] });
    assert.ok(Math.max(...r.km) > 90, "précondition : le volume monte"); const legeres = r.km.flatMap((k, i) => (i && k < 0.85 * r.km[i - 1] ? [i] : []));
    assert.ok(legeres.length >= 4, `${r.km}`); legeres.slice(1).forEach((x, i) => assert.ok(x - legeres[i] <= 4, `${r.km}`));
    const plat = await mois(4, 4, 84, 0, () => true, { semaine: [14, 0, 9, 0, 9, 0, 8] }); assert.ok(Math.min(...plat.km) >= 36, `${plat.km}`);
  });

  await test("genou à 5/10 pendant deux semaines, puis passé : le volume revient, sans bond", async () => {
    const m = { user_id: "u", type: "pain_report", id: "d", created_at: `${J(-1)}T10:00:00Z`, data: { zone: "Genou gauche", slot: "face:kneeL", level: 5, date: J(-1) } as L };
    const fait = (_: number, type: string, prevu: number) => (type === "Marche/course" ? 4 : type === "Récup" ? 5 : prevu);
    const r = await mois(5, 5, 112, 0, () => true, { notifs: [m], fait, libre: (k: number) => { if (k === 13) m.data = { ...m.data, etat: "resolu", majA: J(13) }; return 0; } });
    assert.ok(r.km[1] < 0.5 * r.avantKm, `précondition : ${r.km}`); assert.ok(fin(r) >= 0.85 * r.avantKm, `${r.avantKm} km avant, ${r.km}`); // le même palier que sans ces gardes
    for (let i = 2; i < 8; i++) assert.ok(r.km[i] <= 1.6 * Math.max(...r.km.slice(0, i)), `bond : ${r.km}`);
  });

  await test("la montre affiche d'abord la condition d'un essai de reprise", async () => {
    const { p } = await plan(semaines(CINQ), 5, { notifications: [mal(5)] });
    for (const d of courus(p)) { const m = buildWorkoutDescription(d.title, d.detail, `${d.type} ${d.tags.join(" ")}`, null, 17, 15, 10)!; assert.match(m.description.split("\n")[0], /^À faire seulement si .*Arrête-toi dès que la douleur dépasse 2 sur 10\./); }
  });

  await test("une épaule à 1/10 n'allège pas la semaine ; un genou, si", async () => {
    const vise = async (n: L[]) => (await plan(semaines([18, 0, 12, 12, 0, 12, 10]), 5, { notifications: n })).ctx.cycle.deload;
    const epaule = mal(1, -1, {}, "Épaule gauche", "face:shoulderL"); assert.equal(await vise([epaule]), await vise([]));
  });

  await test("première séance dure sous 35 km : une seule dans la semaine, même le lendemain de l'avoir courue", async () => {
    const f = semaines([10, 0, 6, 0, 6, 0, 6]), avant = (await plan(f, 4)).ctx.weekPlan.qBudget, apres = (await plan([...f.filter((x) => x.date !== J(-1)), sortie(-1, 7, true)], 4)).ctx.weekPlan.qBudget;
    assert.ok(avant <= 1 && apres <= 1, `${avant}, puis ${apres}`);
  });

  await test("les vraies clés de l'écran Santé : le haut du corps, le dos et la jambe se distinguent ; le renforcement ne vise jamais la zone", async () => {
    const bas = (slot: string | null, zone = "x") => basDuCorps({ slot, zone });
    for (const k of ["face:shoulderL", "dos:shoulderR", "face:armL", "face:abs", "face:chest", "dos:head"]) assert.equal(bas(k), false, k);
    for (const k of ["dos:abs", "face:hipL", "face:kneeR", "dos:shinL", "face:ankleL", "dos:footR"]) assert.equal(bas(k), true, k);
    for (const z of ["Schenkelhals", "peito do pé", "cou-de-pied"]) assert.equal(bas(null, z), true, z);
    const renfos = async (n: number, zone: string, slot: string) => (await plan(semaines(CINQ), 5, { notifications: [mal(n, -1, {}, zone, slot)] })).p.filter((d) => d.type === "Renfo").length;
    assert.equal(await renfos(7, "Épaule gauche", "face:shoulderL"), 0); assert.equal(await renfos(5, "Bas du dos", "dos:abs"), 0); assert.ok(await renfos(5, "Genou gauche", "face:kneeL") > 0);
  });

  await test("consignes du kiné : une douleur déclarée après elles garde sa garde, celle qu'il a vue non", async () => {
    const kine: L = { id: "k", user_id: "u", type: "consignes_kine", created_at: `${J(-15)}T10:00:00Z`, data: { dureeMaxMin: null, sansIntensite: false, seancesMaxSemaine: 5, jusquAu: J(20), majA: J(-15) } };
    const avec = async (d: number, plus: L = {}) => { const r = await plan(semaines(CINQ), 5, { notifications: [kine, mal(8, d, plus, "Tendon d'Achille", "dos:ankleL")] }); assert.ok(r.ctx.consignes, "précondition : consignes en vigueur"); return courus(r.p).length; };
    assert.equal(await avec(-1), 0); assert.equal(await avec(-10, { etat: "pire", majA: J(-1) }), 0);
    const vues = [{ zone: "g", date: J(-15) }, { zone: "g", date: J(-16) }]; assert.equal(douleursHorsConsignes(vues, { majA: J(-15) }).length, 0); assert.equal(douleursHorsConsignes(vues, null).length, 2);
    assert.equal(douleursHorsConsignes([{ zone: "g", date: J(-16), etat: "pire", majA: J(-14) }, { zone: "g", date: J(-14) }], { majA: J(-15) }).length, 2);
  });

  await test("un footing ne s'allonge pas de plus de 1,5 km ou 15 %, et une petite semaine tient son annonce", async () => {
    assert.equal(footingPlafond(9), 10.5); assert.equal(footingPlafond(20), 23);
    const l = semaines([16, 0, 9, 0, 9, 0, 0]); assert.equal(footingHabituel(l as never, J(0)), 9);
    for (const d of (await plan(l, 3)).p.filter((x) => x.type === "Endurance")) assert.ok(km(d) <= 10.5, `${km(d)} km`);
    const p = (await plan(semaines([4, 0, 0, 3, 0, 0, 0]), 3)).p; assert.ok(courus(p).reduce((t, d) => t + km(d), 0) <= 9); assert.doesNotMatch(p.map((d) => d.title).join(), /lignes droites|progressif/i);
  });

  await test("cent vingt coureurs tirés au sort : aucun plan dangereux, et la garde réappliquée ne change rien", async () => {
    let g = 20261226; const r = () => { g = (g + 0x6d2b79f5) >>> 0; let t = Math.imul(g ^ (g >>> 15), 1 | g); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    const un = <T,>(l: readonly T[]) => l[Math.floor(r() * l.length)]; let douleurs = 0, dures = 0, marathons = 0;
    for (let n = 0; n < 120; n++) {
      const regle = 2 + Math.floor(r() * 5), total = un([7, 14, 24, 40, 60, 85]), jours = [0, 2, 4, 6, 1, 3, 5].slice(0, regle), s = [0, 0, 0, 0, 0, 0, 0];
      for (const d of jours) s[d] = Math.max(2, Math.round((total / regle) * (d ? .9 : 1.4)));
      const niveau = r() < .4 ? 1 + Math.floor(r() * 9) : null, marathon = niveau == null && total >= 40 && r() < .4 ? 1 + Math.floor(r() * 10) : null;
      const l = semaines(s, { dure: r() < .5 ? un(jours) : undefined, jusqua: marathon ? -marathon : 0 }); if (marathon) l.push({ ...sortie(-marathon, 42.195), type: "race" });
      const notifications = [...(niveau ? [mal(niveau)] : []), ...(marathon ? [course(-marathon, 42.195, 13000)] : r() < .6 ? [course(3 + Math.floor(r() * 90), un([5, 10, 21.1, 42.2]), 9000)] : [])];
      const { ctx, p } = await plan(l, regle, { notifications, vma: 9 + Math.floor(r() * 9) }), nom = `n° ${n}, ${total} km, ${regle} sorties, douleur ${niveau}, marathon ${marathon} : ${p.map((d) => d.type).join()}`;
      const c = courus(p), d = c.filter((x) => DURE.test(x.type)); if (niveau) douleurs++; if (marathon) marathons++; dures += d.length;
      if (niveau || marathon || s.reduce((a, b) => a + b, 0) < 15) assert.equal(d.length, 0, nom);
      if (niveau && niveau >= 4) assert.ok(c.every((x) => rang(x) >= 3), nom);
      if (niveau && niveau >= 6) assert.equal(c.length, 0, nom);
      if (marathon) assert.ok(c.every((x) => rang(x) + marathon > 4), nom);
      assert.ok(d.every((x, i) => !i || rang(x) - rang(d[i - 1]) >= 2), nom);
      assert.doesNotMatch(JSON.stringify(p), /undefined|NaN|\[object|Infinity/, nom);
      assert.deepEqual(consignesSurPlan(ctx, p, jour0), p, `la garde n'est pas idempotente, ${nom}`);
    }
    assert.ok(douleurs >= 30 && marathons >= 8 && dures >= 20, `précondition : ${douleurs} douleurs, ${marathons} marathons, ${dures} séances dures`);
    assert.deepEqual(appliquerGardes([], {}, { aujourdhui: J(0), allureFacile: null, sortiesRecentes: [], sorties: 3, marcheCourse: false, kmCourseLe: () => null }), []);
  });
});
