// Le trail préparé comme une route (01/01/2027) : reconnu au catalogue, des côtes, et un dénivelé de sortie longue qui monte.
import assert from "node:assert";
import { readFileSync } from "node:fs";
import { buildWeekPlan, type PlanDay } from "../src/lib/ai/autoPlan";
import { conseilLongue, dplusSortieLongue } from "../src/lib/coach/conseilsSeance";
import { courseAuCatalogue, estTrail, surSentier } from "../src/lib/coach/courseCatalogue";
import { COURSE, DURE, J, Vraie, contexte, horloge, sortie, wd } from "./aides/rejeu-coach";

type L = Record<string, unknown>;
let ok = 0, ko = 0;
const test = async (nom: string, f: () => void | Promise<void>) => { try { await f(); ok++; console.log(`  ✓ ${nom}`); } catch (e) { ko++; console.log(`  ✗ ${nom}\n    ${(e as Error).message}`); } };
const km = (d: PlanDay) => Number((d.tags ?? []).find((t) => /^[\d,.]+ km$/.test(t))?.replace(",", ".").replace(" km", "") ?? (d.type === "Récup" ? 5 : 9));
const plan = (ctx: Awaited<ReturnType<typeof contexte>>, j = 0) => buildWeekPlan(ctx, new Date(`${J(j)}T12:00:00Z`));
const but = (race: string, dans: number, distanceKm: number) => ({ user_id: "u", type: "race_objective", created_at: `${J(-1)}T05:00:00Z`, data: { race, raceDate: J(dans), distanceKm, targetSeconds: 0, targetTime: "", targetPace: "" } });
const passe = (sem: number[], dplus = 0) => { const c: L[] = []; for (let d = -84; d < 0; d++) if (sem[wd(d)]) c.push({ ...sortie(d, sem[wd(d)], false, `a${d}`), elevation_gain_m: sem[wd(d)] * dplus }); return c; };

async function main() {
  horloge(Vraie.parse(`${J(0)}T06:00:00Z`));
  await test("un trail se reconnaît au dénivelé et au type du catalogue, pas qu'à son nom ; une ligne ambiguë n'est pas choisie", async () => {
    const c = (elevation_gain_m: number | null, type: string | null = null) => ({ elevation_gain_m, type, distance_km: 42 });
    assert.ok(estTrail("Boucle du Lac", 42, c(2500))); assert.ok(estTrail("La Montliardaise", 39, c(null, "trail_m"))); assert.ok(!estTrail("Course des Vergers", 14, c(null, "trail_s")), "une foulée de village rangée trail court"); assert.ok(!estTrail("Marathon du Lac", 42, c(null, "marathon"))); assert.ok(estTrail("Trail du Lac", 12, null)); assert.ok(estTrail("x", 60, null));
    assert.ok(!estTrail("Marathon du Lac", 42, c(300))); assert.ok(!estTrail("Marathon du Lac", 42, c(null))); assert.ok(!estTrail("Marathon du Lac", 42, null));
    assert.ok(!surSentier("Boucle du Lac", c(2500)), "une route qui monte"); for (const t of ["trail_s", "trail_m", "trail_l", "trail_xl", "ultra"]) assert.ok(surSentier("La Montliardaise", c(null, t)), t); assert.ok(!surSentier("Montée du Faron", c(500, "road_10k")));
    const sb = (data: unknown, error: unknown = null) => { const q: L = {}; for (const k of ["select", "ilike", "eq", "gte", "lte"]) q[k] = () => q; q.limit = async () => ({ data, error }); return { from: () => q } as never; }, o = { race: "x", raceDate: J(40), distanceKm: 42 };
    assert.ok(await courseAuCatalogue(sb([c(2500)]), o)); assert.strictEqual(await courseAuCatalogue(sb([c(2500), c(900)]), o), null); assert.strictEqual(await courseAuCatalogue(sb([c(2500)], { message: "x" }), o), null); assert.strictEqual(await courseAuCatalogue(sb([c(1)]), { ...o, distanceKm: null }), null);
  });
  await test("le dénivelé de la sortie longue : +100 m ou +20 %, jamais avec la distance, jamais inventé", () => {
    const d = (dplusM: number | null, o: Partial<Parameters<typeof dplusSortieLongue>[0]> = {}) => dplusSortieLongue({ courses: [{ date: J(-3), dplusM }], aujourdhui: J(0), dplusCourseM: 2500, affutage: false, fatigue: false, ...o });
    assert.strictEqual(d(300), 400); assert.strictEqual(d(1000), 1200); assert.strictEqual(d(300, { distanceMonte: true }), 300); assert.strictEqual(d(0), 100, "un passé plat, mesuré"); assert.strictEqual(d(null), null, "jamais mesuré"); assert.strictEqual(d(300, { dplusCourseM: null }), null);
    assert.ok(d(400, { fatigue: true })! <= 400 && d(2000)! <= 1500);
    // Jamais plus raide que la course : 2 500 m sur 50 km, donc 800 sur 16 km ; ce qu'il court déjà de plus raide reste.
    assert.strictEqual(d(780, { km: 16, courseKm: 50 }), 800); assert.strictEqual(d(1000, { km: 16, courseKm: 50 }), 1000);
    // Tenu, à 97 % de la cible : il ne perd pas un cran par mois.
    assert.strictEqual(d(388, { tient: true }), 400); assert.strictEqual(d(388, { distanceMonte: true }), 400); assert.strictEqual(d(410, { tient: true }), 400);
    for (const l of ["fr", "en", "de", "es", "pt"] as const) assert.ok(conseilLongue(l, { trail: { dplusLongueM: 400, sentier: true }, minutes: null }).length > conseilLongue(l, { trail: { dplusLongueM: 400, sentier: false }, minutes: null }).length, l);
  });
  await test("un trail de montagne sans le mot « trail » : des côtes, un dénivelé chiffré, et un seul des deux qui monte", async () => {
    const c = passe([18, 0, 0, 10, 0, 0, 12], 20), course = [{ name: "Boucle du Lac", date: J(54), distance_km: 42, elevation_gain_m: 2500, type: null }], o = { jours: [0, 3, 6], vma: 13, profil: { age: 50, running_years: 15 }, notifications: [but("Boucle du Lac", 54, 42)] };
    const avec = await contexte(c, 3, { ...o, catalogue: course }), sans = await contexte(c, 3, o);
    assert.ok(avec.trail && !sans.trail, "le catalogue seul fait la différence"); assert.match(JSON.stringify(avec.weekPlan.quality[0]), /Côtes/); assert.ok(avec.trail!.dplusLongueM! > 0);
    const P = plan(avec), longue = P.find((d) => d.type === "Sortie longue")!; assert.match(longue.detail, /Vise environ \d+ m de dénivelé positif\./); assert.ok(!/DERNIERS kilomètres/.test(longue.detail));
    const notes: L[] = [], monte = { km: 0, dplus: 0, deux: 0 }; let avantKm = 18, avantD = 360;
    for (let j = 0; j < 28; j++) { horloge(Vraie.parse(`${J(j)}T06:00:00Z`)); const ctx = await contexte(c, 3, { ...o, j, catalogue: course, notifications: [...o.notifications, ...notes].reverse() });
      for (const d of plan(ctx, j)) if (d.date === J(j) && COURSE.test(d.type)) { notes.push({ user_id: "u", type: "coach_session", created_at: `${J(j)}T05:00:00Z`, data: { date: d.date, sessionType: d.type, tags: d.tags } });
        const k = km(d), D = d.type === "Sortie longue" ? ctx.trail!.dplusLongueM ?? 0 : k * 20; c.push({ ...sortie(j, k, DURE.test(d.type), `f${j}`), elevation_gain_m: D });
        if (d.type === "Sortie longue") { const a = k > avantKm + 0.4, b = D > avantD + 40; if (a) monte.km++; if (b) monte.dplus++; if (a && b) monte.deux++; avantKm = Math.max(avantKm, k); avantD = Math.max(avantD, D); } } }
    horloge(Vraie.parse(`${J(0)}T06:00:00Z`)); assert.ok(monte.dplus >= 1 && monte.deux === 0, JSON.stringify(monte));
  });
  await test("un trail presque plat : pas de côtes ; un défi personnel n'emprunte pas le dénivelé d'un homonyme", async () => {
    const c = passe([18, 0, 0, 10, 0, 0, 12], 20), cat = (elevation_gain_m: number) => [{ name: "Trail du Lac", date: J(54), distance_km: 30, elevation_gain_m, type: null }], o = { jours: [0, 3, 6], vma: 13, profil: { age: 40 }, notifications: [but("Trail du Lac", 54, 30)] };
    const cotes = async (d: number) => /Côtes/.test(JSON.stringify((await contexte(c, 3, { ...o, catalogue: cat(d) })).weekPlan.quality));
    assert.ok(await cotes(450), "15 m par kilomètre : des côtes"); assert.ok(!await cotes(440), "en dessous : non"); assert.ok(await cotes(0), "0 au catalogue : dénivelé inconnu, pas une course plate");
    const defi = but("Boucle du Lac", 54, 30), course = [{ name: "Boucle du Lac", date: J(54), distance_km: 30, elevation_gain_m: 1500, type: null }];
    assert.ok((await contexte(c, 3, { ...o, notifications: [defi], catalogue: course })).trail);
    assert.ok(!(await contexte(c, 3, { ...o, notifications: [{ ...defi, data: { ...defi.data, officielle: false } }], catalogue: course })).trail);
  });
  await test("le dénivelé visé suit la sortie posée : sa part de la plus longue, rien de plus si la distance monte, tenu s'il est fragile", async () => {
    const course = [{ name: "Trail du Lac", date: J(75), distance_km: 42, elevation_gain_m: 4000, type: null }], base = { jours: [0, 2, 4, 6], vma: 14, notifications: [but("Trail du Lac", 75, 42)], catalogue: course };
    const vise = async (c: L[], profil: L = {}, j = 0) => { horloge(Vraie.parse(`${J(j)}T06:00:00Z`)); const x = await contexte(c, 4, { ...base, profil, j }); horloge(Vraie.parse(`${J(0)}T06:00:00Z`)); return { m: x.trail!.dplusLongueM!, km: x.volume.longRunKm }; };
    const c = passe([16, 0, 10, 0, 10, 0, 10], 25);
    assert.deepStrictEqual(await vise(c), { m: 500, km: 16 }, "même distance : 400 m courus, 100 de plus");
    assert.deepStrictEqual(await vise(c, { injury_zones: ["fracture_fatigue"] }), { m: 400, km: 16 }, "antécédent de fracture de fatigue : ce qu'il court déjà, pas plus");
    assert.deepStrictEqual(await vise(passe([14, 0, 13, 0, 13, 0, 13], 25)), { m: 350, km: 15 }, "un kilomètre de plus : le dénivelé ne monte pas");
    // Il a grimpé 1 500 m sur 42 km il y a trois semaines : on ne les lui redemande pas sur 11 km.
    const grande = [...passe([14, 0, 8, 0, 8, 0, 8], 25).filter((w) => w.date !== J(-24)), { ...sortie(-24, 42, false, "g"), elevation_gain_m: 1500 }].sort((a, b) => String(a.date).localeCompare(String(b.date)));
    assert.deepStrictEqual(await vise(grande), { m: 450, km: 11 });
    // ⚠️ CE QUI DURE NE FAIT PAS FONDRE LE DÉNIVELÉ (relecture du 01/01/2027) : un quart de moins chaque mois le menait de 650 à 200 m.
    for (const profil of [{ injury_zones: ["fracture_fatigue"] }, { health_conditions: ["covid_long"] }, { health_conditions: ["hypertension"] }]) {
      const cs = [...c], m: number[] = []; for (let j = 0; j < 56; j++) if ([0, 2, 4, 6].includes(wd(j))) { const v = wd(j) === 0 ? await vise(cs, profil, j) : { m: 200, km: 10 }; if (wd(j) === 0) m.push(Math.round(v.m / v.km)); cs.push({ ...sortie(j, v.km, false, `f${j}`), elevation_gain_m: v.m }); }
      assert.ok(Math.min(...m) >= 20, `${JSON.stringify(profil)} : mètres par kilomètre, semaine par semaine ${m}`);
    }
    // ⚠️ SUR CINQ MOIS, distance stable : la montée s'arrête à la pente de la course (1 300 m sur 14 km en relecture) ; le genou tient.
    const doux = [{ name: "Trail du Lac", date: J(170), distance_km: 42, elevation_gain_m: 2200, type: "trail_m" }], loin = { ...base, notifications: [but("Trail du Lac", 170, 42)], catalogue: doux };
    for (const [profil, part] of [[{}, 1], [{ injury_zones: ["genou"] }, 0.97], [{ injury_zones: ["fracture_fatigue"] }, 0.97]] as [L, number][]) {
      const cs = [...c], m: number[] = []; for (let j = 0; j < 140; j++) if ([0, 2, 4, 6].includes(wd(j))) { horloge(Vraie.parse(`${J(j)}T06:00:00Z`)); const L0 = wd(j) === 0, x = L0 ? await contexte(cs, 4, { ...loin, profil, j }) : null, D = x ? x.trail!.dplusLongueM! : 200; if (x) m.push(D / x.volume.longRunKm); cs.push({ ...sortie(j, x ? x.volume.longRunKm : 10, false, `h${j}`), elevation_gain_m: D * part }); }
      horloge(Vraie.parse(`${J(0)}T06:00:00Z`)); const dit = `${JSON.stringify(profil)} : ${m.map(Math.round)}`;
      assert.ok(Math.max(...m) <= 2200 / 42 + 1, `plus raide que la course : ${dit}`); assert.ok(Math.min(...m) >= 15, `fond : ${dit}`);
      if (part === 1) assert.ok(Math.max(...m) >= 40, `ne progresse plus : ${dit}`); else assert.ok(Math.max(...m) <= 29, `devait tenir : ${dit}`);
    }
    // Une mauvaise nuit ne change ni les kilomètres ni le dénivelé d'une sortie longue posée dans plus de deux jours.
    { const x = await contexte(c, 4, base), P = plan({ ...x, trail: { ...x.trail!, dplusLongueM: 150, dplusLoinM: 450 } } as typeof x), i = P.findIndex((d) => d.type === "Sortie longue"); assert.match(P[i].detail, i > 2 ? /Vise environ 450 m/ : /Vise environ 150 m/, `jour ${i}`); }
    // La nuit du jour raccourcit la sortie d'aujourd'hui, pas celle de la fin de semaine.
    { const nuits = Array.from({ length: 14 }, (_, k) => ({ user_id: "u", date: J(-k), total_sleep_min: k ? 450 : 345, sleep_score: k ? 84 : 40 })), bonne = await contexte(c, 4, base), courte = await contexte(c, 4, { ...base, nuits });
      assert.ok(courte.volume.longRunKm < bonne.volume.longRunKm && courte.trail!.dplusLongueM! < bonne.trail!.dplusLongueM!, "précondition : la mauvaise nuit allège aujourd'hui");
      assert.strictEqual(courte.trail!.dplusLoinM, bonne.trail!.dplusLongueM); }
    // Une douleur passée, le volume d'avant pas encore revenu : le dénivelé attend les kilomètres.
    { const mal = (j: number, level: number, etat: string) => ({ id: `p${j}`, user_id: "u", type: "pain_report", created_at: `${J(j)}T05:00:00Z`, data: { slot: "genou_g", zone: "Genou gauche", level, date: J(j), etat } });
      const creux = [...c.filter((w) => String(w.date) < J(-17) || String(w.date) >= J(-10)).map((w) => (String(w.date) >= J(-10) ? { ...w, distance_km: 5, duration_seconds: 1800, elevation_gain_m: 125 } : w)), ...[0, 1, 2, 3, 4, 5, 6].filter((k) => [0, 2, 4, 6].includes(wd(k))).map((k) => ({ ...sortie(k, 6, false, `z${k}`), elevation_gain_m: 150 }))];
      horloge(Vraie.parse(`${J(7)}T06:00:00Z`)); const x = await contexte(creux, 4, { ...base, j: 7, notifications: [mal(-10, 0, "passe"), mal(-17, 5, "actif"), ...base.notifications] }); horloge(Vraie.parse(`${J(0)}T06:00:00Z`));
      assert.ok(x.trail!.dplusLongueM! <= 25 * x.volume.longRunKm, `retour de douleur : ${x.trail!.dplusLongueM} m sur ${x.volume.longRunKm} km, il en faisait 25 par kilomètre`); }
    // Une douleur active, puis la semaine allégée d'un bloc qui a monté : le dénivelé baisse.
    // Une semaine ordinaire (la première du rejeu est allégée : elle baissait déjà le dénivelé, avec ou sans douleur).
    horloge(Vraie.parse(`${J(7)}T06:00:00Z`)); const suite7 = [...c, ...[0, 1, 2, 3, 4, 5, 6].filter((k) => [0, 2, 4, 6].includes(wd(k))).map((k) => ({ ...sortie(k, wd(k) === 0 ? 16 : 10, false, `s${k}`), elevation_gain_m: wd(k) === 0 ? 400 : 250 }))];
    for (const profil of [{}, { injury_zones: ["fracture_fatigue"] }, { health_conditions: ["covid_long"] }]) { const mal = await contexte(suite7, 4, { ...base, j: 7, profil, notifications: [...base.notifications, { id: "p", user_id: "u", type: "pain_report", created_at: `${J(7)}T05:00:00Z`, data: { slot: "genou_g", zone: "Genou gauche", level: 3, date: J(7), etat: "actif" } }] }), m = mal.trail!.dplusLongueM!;
      assert.ok(m > 0 && m <= 25 * mal.volume.longRunKm * 0.75, `douleur active, même chez un coureur déjà fragile : ${m} m sur ${mal.volume.longRunKm} km`); }
    horloge(Vraie.parse(`${J(0)}T06:00:00Z`));
    assert.deepStrictEqual(await vise(c, { health_conditions: ["hypertension"] }), { m: 350, km: 14 }, "sous cadre de santé : à proportion de la sortie, pas plus");
    assert.deepStrictEqual(await vise(c, { health_conditions: ["covid_long"] }), { m: 400, km: 16 }, "effort maximal déconseillé : pas plus");
    const allegees: number[] = []; for (const j of [0, 7, 14, 21]) { const faits = Array.from({ length: j + 84 }, (_, k) => k - 84).filter((k) => [0, 2, 4, 6].includes(wd(k))).map((k) => { const km = (wd(k) === 0 ? 16 : 10) + (k >= j - 21 ? 2 : 0); return { ...sortie(k, km, false, `f${k}`), elevation_gain_m: 400 }; }); allegees.push((await vise(faits, {}, j)).m); }
    assert.strictEqual(allegees.filter((m) => m < 400).length, 1, `une semaine allégée sur quatre : ${allegees}`);
  });
  await test("le catalogue change la séance, jamais le nombre de séances dures ; un trail nommé garde son budget", async () => {
    for (const [dist, dplus, sem] of [[42, 2200, [14, 0, 9, 0, 9, 0, 9]], [30, 1000, [12, 0, 8, 0, 8, 0, 8]], [10, 400, [10, 0, 6, 0, 6, 0, 6]], [42, 2200, [7, 0, 4, 0, 5, 0, 4]]] as [number, number, number[]][]) for (const vma of [10, 12, 13.5, 17]) for (const dans of [75, 54, 33]) {
      const o = { jours: [0, 2, 4, 6], vma, profil: { age: 66 }, notifications: [but("Boucle du Lac", dans, dist)] }, c = passe(sem, 18), cat = [{ name: "Boucle du Lac", date: J(dans), distance_km: dist, elevation_gain_m: dplus, type: null }];
      const avec = await contexte(c, 4, { ...o, catalogue: cat }), sans = await contexte(c, 4, o), cas = `${dist} km, VMA ${vma}, dans ${dans} j`;
      assert.ok(avec.trail && !sans.trail, cas); assert.strictEqual(avec.weekPlan.qBudget, sans.weekPlan.qBudget, cas);
      if (dist === 42 && vma === 10) { assert.strictEqual(avec.weekPlan.quality.length, 0, cas); assert.ok(avec.trail!.dplusLongueM! > 0, `sans séance dure, le dénivelé reste : ${cas}`); }
    }
    // Le plancher des courses courtes n'agit qu'en cumul avec d'autres retraits : les deux entrées du budget se lisent donc aussi dans le code.
    const src = readFileSync(new URL("../src/lib/ai/coachContext.ts", import.meta.url), "utf8").replace(/^\s*\/\/.*$/gm, "");
    assert.match(src, /const isShortGoal = butBudget === "5k"/); assert.match(src, /level: libLevel, goal: butBudget,/);
    const nomme = await contexte(passe([14, 0, 9, 0, 9, 0, 9], 18), 4, { jours: [0, 2, 4, 6], vma: 12, notifications: [but("Trail du Lac", 54, 42)] });
    assert.strictEqual(nomme.weekPlan.qBudget, 1, "« Trail du Lac » : comme avant");
  });
  await test("un antécédent de genou : jamais de longue côte ni de descente travaillée, son jumeau les reçoit", async () => {
    const vues = async (injury_zones: string[]) => { const t: string[] = []; for (const j of [0, 7, 14, 21]) { horloge(Vraie.parse(`${J(j)}T06:00:00Z`)); const suite = Array.from({ length: j }, (_, k) => k).filter((k) => [0, 2, 4, 6].includes(wd(k))).map((k) => ({ ...sortie(k, 11, false, `f${k}`), elevation_gain_m: 200 }));
      t.push(JSON.stringify((await contexte([...passe([14, 0, 11, 0, 11, 0, 11], 18), ...suite], 4, { j, jours: [0, 2, 4, 6], vma: 15, profil: { injury_zones }, notifications: [but("Trail du Lac", 110, 30)] })).weekPlan.quality)); } horloge(Vraie.parse(`${J(0)}T06:00:00Z`)); return t; };
    const INTERDIT = /Côtes longues|Côtes \\+ descente|Côtes \+ descente/, genou = await vues(["genou"]), jumeau = await vues([]);
    assert.ok(genou.every((q) => /Côtes/.test(q)), "il garde des côtes"); assert.ok(!genou.some((q) => INTERDIT.test(q)), genou.join("\n").slice(0, 600));
    assert.ok(jumeau.some((q) => /Côtes longues/.test(q)) && jumeau.some((q) => /Côtes \+ descente/.test(q)), "le jumeau reçoit les deux");
  });
  await test("l'objectif enregistré demande au catalogue s'il s'agit d'un trail, sauf pour un défi personnel", () => {
    const src = readFileSync(new URL("../src/app/api/objective/route.ts", import.meta.url), "utf8").replace(/^\s*\/\/.*$/gm, "");
    assert.match(src, /trail: estTrail\(race, distanceKm, officielle \? await courseAuCatalogue\(/);
  });
  console.log(`\n${ok} réussis, ${ko} échoués`); if (ko) process.exit(1);
}
main().catch((e) => { console.error(e); process.exit(1); });
