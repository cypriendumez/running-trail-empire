/**
 * AVANT UN DÉPART (lib/coach/joursBloques, `departAVenir`, 23/12/2026). Rebâti chaque matin sur les seuls jours restants, le plan
 * y tassait les séances de l'absence : sur 588 situations rejouées, 275 perdaient une séance dure, 291 recevaient des sorties en
 * plus (29 km devenus 52). La semaine suivie jusqu'à la veille est désormais celle qu'il aurait sans partir.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test, conclure, rejoue, J, wd, contexte, horloge, sortie, COURSE, DURE, Vraie, type L } from "./aides/rejeu-coach";
import { buildWeekPlan, type PlanDay } from "../src/lib/ai/autoPlan";
import { departAVenir, DEPART_MIN_JOURS } from "../src/lib/coach/joursBloques";
import { GARDES_T } from "../src/lib/coach/gardesSemaineI18n";
import { PLAN_T } from "../src/lib/ai/planI18n";
import { cibleAffichee, kmPoses } from "../src/lib/coach/consignesPlan";

const TOUS = [0, 1, 2, 3, 4, 5, 6];
/** Une absence de J+a à J+b, une ligne par jour, comme la route l'enregistre. */
const absence = (a: number, b: number): L[] => Array.from({ length: b - a + 1 }, (_, k) => ({ id: `a${a + k}`, user_id: "u", type: "jour_bloque", created_at: `${J(-30)}T05:00:00Z`, data: { date: J(a + k), absence: `abs${a}`, du: J(a), au: J(b) } }));
const bloques = (...n: number[]): L[] => n.map((k) => ({ id: `b${k}`, user_id: "u", type: "jour_bloque", created_at: `${J(-30)}T05:00:00Z`, data: { date: J(k) } }));
/** Douze semaines d'habitude, du dimanche au samedi. */
const habitude = (semaine: number[], j = 0) => { const l: L[] = []; for (let d = j - 84; d < j; d++) if (semaine[wd(d)]) l.push(sortie(d, semaine[wd(d)])); return l; };
const CINQ = [14, 8, 9, 0, 9, 0, 10];
const matin = async (notifications: L[], o: { regle?: number; semaine?: number[]; jours?: number[]; j?: number; profil?: L } = {}) => {
  const j = o.j ?? 0; horloge(Vraie.parse(`${J(j)}T06:00:00Z`));
  const c = (await contexte(habitude(o.semaine ?? CINQ, j), o.regle ?? 5, { j, jours: o.jours, notifications, profil: o.profil }))!;
  return { c, p: buildWeekPlan(c, new Date(`${J(j)}T12:00:00Z`)) };
};
const courses = (p: PlanDay[]) => p.filter((d) => COURSE.test(d.type)), dures = (p: PlanDay[]) => p.filter((d) => DURE.test(d.type));

conclure(async () => {
  await test("le départ : cinq jours bloqués d'affilée au moins, à venir ; les jours où il ne court jamais ne coupent pas", () => {
    const d = (n: number[], dispo = TOUS) => departAVenir(n.map(J), J(0), dispo), suite = (a: number, n: number) => Array.from({ length: n }, (_, k) => a + k);
    assert.equal(DEPART_MIN_JOURS, 5); assert.deepEqual(d(suite(3, 5)), { du: J(3), au: J(7) }); assert.equal(d(suite(3, 4)), null, "quatre jours se déplacent dans la semaine");
    assert.equal(d([]), null); assert.equal(d(suite(0, 8)), null, "déjà parti"); assert.deepEqual(d(suite(13, 5)), { du: J(13), au: J(17) }); assert.equal(d(suite(14, 5)), null, "trop loin");
    assert.deepEqual(d([0, 2, ...suite(5, 6)]), { du: J(5), au: J(10) }, "un jour bloqué seul n'est pas le départ");
    assert.deepEqual(d([...suite(0, 5), ...suite(7, 5)]), { du: J(7), au: J(11) }, "parti, puis un second départ");
    // J+0 est un mardi : samedi et dimanche tombent à J+4 et J+5.
    assert.deepEqual([wd(4), wd(5)], [6, 0]); assert.deepEqual(d([1, 2, 3, 6, 7], [1, 2, 3, 4, 5]), { du: J(1), au: J(7) }); assert.equal(d([1, 2, 3, 6, 7]), null, "libre le week-end : deux coupures");
    assert.equal(d([1, 2, 3, 6], [1, 2, 3, 4, 5]), null, "le week-end sans course ne compte pas");
    // Le 25 bloqué à part, puis une absence dès le 26 : le départ est celui de l'absence. Aujourd'hui bloqué, absence demain : idem.
    const declare = (n: number[], abs: number[]) => departAVenir(n.map(J), J(0), TOUS, abs.map(J));
    assert.deepEqual(declare(suite(2, 7), suite(3, 6)), { du: J(3), au: J(8) }); assert.deepEqual(declare(suite(0, 7), suite(1, 6)), { du: J(1), au: J(6) });
    assert.deepEqual(declare(suite(2, 5), suite(3, 4)), { du: J(2), au: J(6) }, "un jour bloqué et quatre d'absence : cinq d'affilée, un départ");
    // Cinq jours bloqués un par un forment déjà un départ, quelle que soit l'absence collée derrière.
    assert.deepEqual(declare(suite(2, 11), suite(7, 6)), { du: J(2), au: J(12) }); assert.deepEqual(declare(suite(2, 8), suite(8, 2)), { du: J(2), au: J(9) }); assert.deepEqual(declare(suite(2, 9), suite(6, 5)), { du: J(6), au: J(10) }, "quatre jours devant : ils gardent leur règle");
    assert.equal(declare(suite(0, 9), suite(0, 6)), null, "déjà parti");
    assert.deepEqual(declare(suite(3, 6), suite(3, 4)), { du: J(3), au: J(8) }, "les jours bloqués après l'absence la prolongent"); assert.equal(declare(suite(12, 8), suite(14, 6)), null, "trop loin");
  });

  await test("suivi matin après matin, le coureur fait avant le départ exactement ce qu'il aurait fait sans partir", async () => {
    let cas = 0, durs = 0, longues = 0;
    for (const [regle, semaine, jours] of [[2, [13, 0, 0, 9, 0, 0, 0], TOUS], [3, [14, 0, 9, 0, 9, 0, 0], TOUS], [5, CINQ, TOUS], [4, [0, 9, 9, 0, 9, 13, 0], [1, 2, 3, 4, 5]]] as const)
      for (const avance of [3, 8]) for (let debut = 0; debut < 7; debut++) {
        const dep = debut + avance, o = { semaine: [...semaine], jours: [...jours], course: dep + 28, courseKm: debut % 2 ? 10 : 42.2 };
        const fait = async (notifs: L[]) => (await rejoue(3, regle, avance, debut, () => true, { ...o, notifs })).faits.map((f) => `${J(f.j)} ${f.type} ${f.km}`);
        const sans = await fait([]), avec = await fait(absence(dep, dep + 7));
        assert.deepEqual(avec, sans, `${regle} sorties, départ ${J(dep)}, suivi depuis ${J(debut)}`);
        cas++; durs += sans.filter((x) => DURE.test(x.split(" ")[1])).length; longues += sans.filter((x) => x.includes("Sortie longue")).length;
      }
    assert.ok(cas === 56 && durs > 30 && longues > 25, `précondition : ${cas} cas, ${durs} séances dures, ${longues} longues`);
  });

  await test("jours bloqués un par un, second départ, départ juste après la fenêtre : la même règle", async () => {
    const nu = await matin([]), jusqua = (p: PlanDay[], n: number) => p.filter((d) => d.date < J(n)).map((d) => [d.date, d.type, d.title, d.detail, d.tags]);
    for (const [nom, notifs, n] of [["un par un", bloques(4, 5, 6, 7, 8), 4], ["départ à J+8", absence(8, 15), 7], ["départ à J+7", absence(7, 14), 7]] as [string, L[], number][]) {
      const { p, c } = await matin(notifs); assert.ok(c.avantDepart, nom); assert.deepEqual(jusqua(p, n), jusqua(nu.p, n), nom);
      assert.ok(p.filter((d) => d.date >= J(n)).every((d) => d.type === "Repos"), nom);
    }
    assert.equal(nu.c.avantDepart, undefined); assert.equal((await matin(absence(3, 6))).c.avantDepart, undefined, "quatre jours : la règle de la semaine reste");
    // Un jour bloqué à part, avant le départ, reste bloqué : seul le départ est ignoré.
    let seances = 0;
    for (let k = 1; k <= 4; k++) {
      if (courses(nu.p).some((d) => d.date === J(k))) seances++;
      const p = (await matin([...bloques(k), ...absence(6, 13)])).p; assert.ok(p.filter((d) => d.date === J(k)).every((d) => d.type === "Repos"), `J+${k} bloqué : ${p.map((d) => d.type).join(", ")}`);
    }
    assert.ok(seances > 0, "aucune séance sur ces jours : le test ne prouve rien");
    // Un jour bloqué à part, COLLÉ à l'absence : sa séance passe à un autre jour, comme sans partir. Elle disparaissait, sortie longue comprise.
    let deplacees = 0;
    for (const [regle, jours] of [[3, TOUS], [4, TOUS], [5, TOUS], [5, [1, 2, 3, 4, 5]]] as const) for (let j = 0; j < 7; j++) for (const k of [1, 2, 3, 4]) {
      // Du lundi au vendredi, un vendredi bloqué touche encore une absence qui commence le lundi.
      const saut = jours.length === 5 && wd(j + k) === 5 ? 3 : 1, o = { regle, j, jours: [...jours] }, seul = (await matin(bloques(j + k), o)).p, tout = await matin([...bloques(j + k), ...absence(j + k + saut, j + k + saut + 7)], o);
      assert.equal(tout.c.avantDepart?.du, J(j + k + saut)); assert.deepEqual(jusqua(tout.p, j + k + saut), jusqua(seul, j + k + saut), `${regle} sorties, ${J(j)}, J+${k} bloqué puis absence`);
      if (JSON.stringify(jusqua(seul, j + k)) !== JSON.stringify(jusqua((await matin([], o)).p, j + k))) deplacees++;
    }
    assert.ok(deplacees > 10, `précondition : ${deplacees} semaines où la séance du jour bloqué est avancée`);
    // Des jours bloqués un par un, puis une absence collée : cinq d'affilée, donc un départ dès le premier.
    for (const [k, n, m] of [[2, 5, 6], [2, 6, 2], [2, 4, 4], [2, 1, 4]]) for (const regle of [3, 5]) for (let j = 0; j < 7; j++) {
      const o = { regle, j }, p = (await matin([...bloques(...Array.from({ length: n }, (_, x) => j + k + x)), ...absence(j + k + n, j + k + n + m - 1)], o)).p;
      assert.deepEqual(jusqua(p, j + k), jusqua((await matin([], o)).p, j + k), `${n} bloqués puis ${m} d'absence, ${regle} sorties, ${J(j)}`);
    }
    // La lecture sans départ n'en cherche pas un autre à son tour.
    assert.equal((await matin([...absence(3, 8), ...absence(11, 18)])).c.avantDepart!.avant.avantDepart, undefined);
  });

  await test("parti demain pour cinq jours : sept jours au plan, repos pendant l'absence, aucune séance dure au retour", async () => {
    let vus = 0;
    for (const regle of [3, 4, 5, 6]) for (let j = 0; j < 7; j++) {
      const { p } = await matin([...absence(j + 1, j + 5)], { regle, j }), nom = `${regle} sorties, ${J(j)} : ${p.map((d) => d.type).join(", ")}`;
      const jours = new Set(p.map((d) => d.date)); assert.equal(jours.size, 7, nom); assert.deepEqual(p.map((d) => d.date), [...p.map((d) => d.date)].sort(), nom);
      assert.ok(p.filter((d) => d.date > J(j) && d.date <= J(j + 5)).every((d) => d.type === "Repos"), nom);
      if (dures(p).some((d) => d.date === J(j))) vus++;
      assert.ok(dures(p).every((d) => d.date === J(j)), nom);
    }
    assert.ok(vus > 0, "aucune séance dure la veille d'un départ : le test ne prouve rien");
  });

  await test("rentré dans les sept jours : un simple footing facile, dès qu'il aurait couru ce jour-là", async () => {
    // Trois lectures ont trouvé au retour, tour à tour : rien, une VMA après une course, une sortie longue à allure marathon, du renforcement seul.
    let footings = 0, dimanches = 0; const objectif = (dans: number, km: number): L => ({ user_id: "u", type: "race_objective", created_at: `${J(-10)}T05:00:00Z`, data: { race: "Course", raceDate: J(dans), distanceKm: km, targetSeconds: km * 250, targetTime: "", targetPace: "4'10/km" } });
    const LUNDI_VENDREDI = [0, 8, 9, 0, 9, 0, 0], GROS = [26, 10, 12, 0, 12, 0, 12], debutant: L = { level: "debutant", running_years: 0 };
    const cas: { nom: string; regle: number; semaine?: number[]; jours?: number[]; profil?: L; notifs?: (j: number) => L[]; hier?: true }[] = [
      ...[2, 3, 4, 5, 6].map((regle) => ({ nom: "ordinaire", regle })),
      { nom: "gros volume, marathon à J+30", regle: 5, semaine: GROS, notifs: (j) => [objectif(j + 30, 42.2)] }, { nom: "gros volume", regle: 5, semaine: GROS },
      ...[3, 5].flatMap((regle) => [{ nom: "lundi à vendredi, marathon à J+20", regle, semaine: LUNDI_VENDREDI, jours: [1, 2, 3, 4, 5], notifs: (j: number) => [objectif(j + 20, 42.2)] },
        { nom: "lundi à vendredi, débutant", regle, semaine: LUNDI_VENDREDI, jours: [1, 2, 3, 4, 5], profil: debutant },
        { nom: "séance dure hier", regle, hier: true as const }, { nom: "course hier", regle, hier: true as const, notifs: (j: number) => [objectif(j - 1, 10)] },
        ...[0, 1, 2].map((k) => ({ nom: `course à J+${k}`, regle, notifs: (j: number) => [objectif(j + k, 10)] }))]),
    ];
    for (const c0 of cas) for (let j = 0; j < 7; j++) {
      horloge(Vraie.parse(`${J(j)}T06:00:00Z`)); const jour = new Date(`${J(j)}T12:00:00Z`), l = habitude(c0.semaine ?? CINQ, c0.hier ? j - 1 : j); if (c0.hier) l.push(sortie(j - 1, 10, true, "hier"));
      const lu = async (n: L[]) => (await contexte(l, c0.regle, { j, jours: c0.jours, profil: c0.profil, notifications: [...(c0.notifs?.(j) ?? []), ...n] }))!;
      const c = await lu(absence(j + 1, j + 5)), sans = buildWeekPlan(await lu([]), jour), p = buildWeekPlan(c, jour), retour = p.filter((d) => d.date === J(j + 6)), nom = `${c0.nom}, ${c0.regle} sorties, ${J(j)} : ${p.map((d) => d.title).join(", ")}`;
      assert.ok(retour.length && retour.every((d) => ["Endurance", "Récup", "Marche/course", "Renfo", "Repos"].includes(d.type)), nom); assert.ok(retour.filter((d) => COURSE.test(d.type)).length <= 1, nom);
      // Ni bloc à allure course, ni finish accéléré, ni lignes droites : l'étiquette et le titre le disent, pas le type.
      assert.ok(retour.every((d) => !(d.tags ?? []).some((t) => /Spécifique|Progressif|Qualité/.test(String(t)))) && retour.every((d) => d.type !== "Endurance" || d.title === "Footing en endurance"), nom);
      if (courses(sans).some((d) => d.date === J(j + 6))) assert.ok(courses(retour).length, `${nom} : sans partir, il courait ce jour-là`);
      let part = 0; const km = kmPoses(retour, c.easyPace, 10) ?? 0, moyenne = c.volume.targetKm / c0.regle;
      if (retour.some((d) => d.type === "Endurance")) { footings++; if (wd(j + 6) === 0) dimanches++; assert.ok(km >= 4 && km <= Math.max(6, Math.ceil(moyenne)), `${nom} : ${km} km au retour, ${moyenne} km par sortie`); const v = c.avantDepart!.apres; part = v.volume.targetKm / v.availability.days.length; assert.ok(km <= Math.max(6, Math.round(part)), `${nom} : ${km} km au retour, ${part} km pour ce jour`); }
    }
    // LE KINÉ LIMITE À UNE SORTIE : le retour hors des jours fixés n'avait plus que du renforcement. REPRISE D'UN LONG ARRÊT (`espacer`, sans
    // jours fixés) : la sortie longue y revenait. Marche-course, course le jour du retour ou pendant l'absence : elles restent posées.
    // Peu de sorties réglées, de gros jours en semaine : une sortie moyenne valait sa sortie longue ou plus (17 km au retour).
    let bornes = 0;
    for (const regle of [1, 2]) for (let j = 0; j < 7; j++) {
      const { c, p } = await matin(absence(j + 1, j + 5), { regle, semaine: [0, 0, 8, 8, 15, 10, 0], jours: [0, 2, 4], j }), foot = p.filter((d) => d.date === J(j + 6) && d.type === "Endurance"); if (!foot.length) continue;
      const v = c.avantDepart!.avant; if (v.volume.targetKm / v.availability.daysPerWeek > v.volume.longRunKm) bornes++;
      assert.ok(kmPoses(foot, c.easyPace, 10)! <= Math.max(6, Math.round(v.volume.longRunKm * 0.85)), `${J(j)} : ${foot[0].tags}, sortie longue ${v.volume.longRunKm}`);
    }
    assert.ok(bornes > 0, "précondition : la borne ne joue jamais");
    let kine = 0, reprises = 0, marches = 0;
    for (const regle of [3, 5]) for (let j = 0; j < 7; j++) {
      horloge(Vraie.parse(`${J(j)}T06:00:00Z`)); const jour = new Date(`${J(j)}T12:00:00Z`), dix = [10, 9, 18, 19, 11, 4, 19], quand = J(j + 6), nom = `${regle} sorties, ${J(j)}`;
      const lu = async (l: L[], n: L[], profil?: L) => buildWeekPlan((await contexte(l, regle, { j, profil, notifications: n }))!, jour), absent = absence(j + 1, j + 5);
      const consigne: L = { user_id: "u", type: "consignes_kine", created_at: `${J(j - 2)}T05:00:00Z`, data: { dureeMaxMin: null, sansIntensite: false, seancesMaxSemaine: 1, jusquAu: J(j + 30), majA: J(j - 2) } };
      const court = (p: PlanDay[]) => p.filter((d) => d.date === quand && COURSE.test(d.type)).map((d) => d.type);
      if (court(await lu(habitude(CINQ, j), [consigne])).length) { kine++; assert.equal(court(await lu(habitude(CINQ, j), [consigne, ...absent])).length, 1, `kiné, ${nom}`); }
      const long: L[] = []; for (let d = j - 120; d < j; d++) if (d <= j - 44 ? dix[wd(d)] : d >= j - 12) long.push(sortie(d, dix[wd(d)]));
      const r = court(await lu(long, absent)); if (r.length) { reprises++; assert.deepEqual(r, ["Endurance"], `reprise, ${nom}`); }
      const mc = { peut_courir_30min: false }; if (court(await lu([], [], mc)).includes("Marche/course")) { marches++; assert.deepEqual(court(await lu([], absent, mc)), ["Marche/course"], `marche-course, ${nom}`); }
      for (const [k, a] of [[6, absent], [3, absence(j + 2, j + 7)]] as [number, L[]][]) assert.ok((await lu(habitude(CINQ, j), [objectif(j + k, 10), ...a])).some((d) => d.type === "Course" && d.date === J(j + k)), `course à J+${k}, ${nom}`);
    }
    assert.ok(kine > 3 && reprises > 3 && marches > 3, `précondition : ${kine} kiné, ${reprises} reprises, ${marches} marches-courses`);
    // La veille et l'avant-veille d'une course gardent leur protocole au retour. Et la limite du kiné se compte sur les deux moitiés du plan.
    let veilles = 0;
    for (let j = 0; j < 7; j++) {
      for (const k of [7, 8]) {
        const o = [objectif(j + k, 10)], titre = async (n: L[]) => (await matin(n, { j })).p.filter((d) => d.date === J(j + 6) && COURSE.test(d.type)).map((d) => d.title);
        const sans = await titre(o); if (sans.length) { veilles++; assert.deepEqual(await titre([...o, ...absence(j + 1, j + 5)]), sans, `course à J+${k}, ${J(j)}`); }
      }
      horloge(Vraie.parse(`${J(j)}T06:00:00Z`)); const consigne: L = { user_id: "u", type: "consignes_kine", created_at: `${J(j - 2)}T05:00:00Z`, data: { dureeMaxMin: null, sansIntensite: false, seancesMaxSemaine: 1, jusquAu: J(j + 30), majA: J(j - 2) } };
      for (const regle of [3, 5]) { const p = buildWeekPlan((await contexte(habitude(CINQ, j - 8), regle, { j, notifications: [consigne, ...absence(j + 1, j + 5)] }))!, new Date(`${J(j)}T12:00:00Z`)); assert.ok(courses(p).length <= 1, `kiné, une sortie : ${p.map((d) => d.type).join(", ")}`); }
    }
    // QUI DOUBLE SES JOURS : une seule sortie au retour (18 km le soir et 5 le matin, 24/12/2026). UNE PETITE COURSE inscrite (C) avant ou
    // pendant l'absence prenait le footing du retour ; elle reste posée, lui aussi.
    // Le lendemain de cette course est un repos, le surlendemain une récupération : jamais le footing.
    let doubles = 0, petites = 0; const apresCourse: Record<number, string> = { 1: PLAN_T.fr.reposCourseTitre, 2: PLAN_T.fr.recupCourseTitre };
    const courseC = (dans: number, km: number): L => ({ id: `c${dans}`, user_id: "u", type: "planned_race", created_at: `${J(-10)}T05:00:00Z`, data: { name: "Petite course", date: J(dans), distanceKm: km, priorite: "C" } });
    for (const regle of [3, 5]) for (let j = 0; j < 7; j++) {
      const o = { regle, semaine: [26, 15, 18, 12, 18, 10, 20], j, profil: { double_sessions: true } }, nom = `${regle} sorties, ${J(j)}`;
      if ((await matin([], o)).p.some((d) => d.moment === "matin")) doubles++;
      const auRetour = (await matin(absence(j + 1, j + 5), o)).p.filter((d) => d.date === J(j + 6)); assert.deepEqual(auRetour.map((d) => d.title), ["Footing en endurance"], `double, ${nom}`);
      for (const k of [0, 1, 2, 3, 4, 5]) for (const km of [5, 21.1]) {
        const c = courseC(j + k, km), sans = (await matin([c], { regle, j })).p, avec = (await matin([c, ...absence(j + 1, j + 5)], { regle, j })).p, du = (p: PlanDay[], n: number) => p.filter((d) => d.date === J(j + n));
        assert.equal(du(avec, k).some((d) => d.type === "Course"), du(sans, k).some((d) => d.type === "Course"), `course C à J+${k}, ${nom}`);
        if (du(sans, k).some((d) => d.type === "Course") && courses(du(sans, 6)).length) { petites++; const n = 6 - k; assert.deepEqual(du(avec, 6).map((d) => d.title), [km >= 15 && n <= 3 ? GARDES_T.fr.apresCourseTitre : apresCourse[n] ?? (km >= 15 ? GARDES_T.fr.courtTitre : "Footing en endurance")], `course C de ${km} km à J+${k}, ${nom}`); }
      }
    }
    assert.ok(doubles > 5 && petites > 20, `précondition : ${doubles} semaines doublées, ${petites} petites courses`);
    assert.ok(veilles > 5, `précondition : ${veilles} veilles de course`);
    // Une petite semaine de reprise donne des lignes droites à son seul footing (`lignesPermises`) : pas à celui du retour.
    const { c: petite } = await matin(absence(1, 5)), dep = petite.avantDepart!;
    const lignes = buildWeekPlan({ ...petite, avantDepart: { ...dep, apres: { ...dep.apres, weekPlan: { ...dep.apres.weekPlan, lignesPermises: true } } } }, new Date(`${J(0)}T12:00:00Z`)).filter((d) => d.date === J(6) && d.type === "Endurance");
    assert.deepEqual(lignes.map((d) => d.title), ["Footing en endurance"]);
    // Aucune borne d'une sortie n'est dépassée au retour : saut de distance, reprise, kiné, dix-huit kilomètres.
    const auRetour = (change: (a: typeof dep.apres) => Partial<typeof dep.apres>, avant = dep.avant) => buildWeekPlan({ ...petite, avantDepart: { ...dep, avant, apres: { ...dep.apres, ...change(dep.apres) } } }, new Date(`${J(0)}T12:00:00Z`)).filter((d) => d.date === J(6)).flatMap((d) => d.tags.filter((t) => /km/.test(t)));
    assert.deepEqual(auRetour((a) => ({ volume: { ...a.volume, sortieMaxKm: 3 } })), ["3 km"]); assert.deepEqual(auRetour((a) => ({ weekPlan: { ...a.weekPlan, footingMaxKm: 3 } })), ["3 km"]);
    assert.deepEqual(auRetour(() => ({ consignes: { dureeMaxMin: null, sansIntensite: false, seancesMaxSemaine: null, jusquAu: J(30), majA: J(-2), kmMax: 3 } as never })), ["3 km"]);
    assert.deepEqual(auRetour((a) => ({ volume: { ...a.volume, targetKm: 400, sortieMaxKm: undefined } }), { ...dep.avant, volume: { ...dep.avant.volume, longRunKm: 40 } }), ["18 km"]);
    // Perte de poids, 40 % sans impact : le footing du retour se juge seul, celui d'aujourd'hui (déjà au plan d'avant) ne le change pas en vélo.
    // Marche-course : la séance du retour ne dépend pas des jours de course fixés pour la semaine.
    const types = (change: Partial<typeof dep.apres>) => buildWeekPlan({ ...petite, avantDepart: { ...dep, apres: { ...dep.apres, ...change } } }, new Date(`${J(0)}T12:00:00Z`)).filter((d) => d.date === J(6)).map((d) => d.type);
    assert.deepEqual(types({ weightLoss: { rules: { walkRunAdvised: false, lowImpactSharePct: 40 } } as never }), ["Endurance"]);
    assert.deepEqual(types({ marcheCourse: { etape: 1, total: 8, seance: { reps: 8, courseMin: 1, marcheMin: 2 } } as never, availability: { ...dep.apres.availability, courir: [wd(0)] } }), ["Marche/course"]);
    assert.ok(footings > 100 && dimanches > 10, `précondition : ${footings} footings au retour, dont ${dimanches} un dimanche`);
  });

  await test("le contexte publié est celui des séances posées : budget, motifs, volume, texte pour l'IA", async () => {
    // Visa du coach (23/12/2026) : en reprise, l'écran disait « footings seulement cette semaine » au-dessus d'un seuil.
    let durs = 0, ecarts = 0;
    for (const regle of [3, 5]) for (let j = 0; j < 7; j++) for (const dans of [1, 2, 3]) {
      const semaine = regle === 3 ? [16, 0, 9, 0, 9, 0, 0] : [18, 8, 9, 0, 10, 0, 9], l: L[] = [];
      for (let d = j - 84; d < j; d++) if (semaine[wd(d)] && (d <= j - 24 || d > j - 10)) l.push(sortie(d, semaine[wd(d)] * (d > j - 10 ? 0.6 : 1)));
      horloge(Vraie.parse(`${J(j)}T06:00:00Z`)); const jour = new Date(`${J(j)}T12:00:00Z`);
      const lu = async (notifications: L[]) => (await contexte(l, regle, { j, notifications }))!, c = await lu(absence(j + dans, j + dans + 7)), sans = await lu([]), nom = `${regle} sorties, ${J(j)}, départ dans ${dans} jour(s)`;
      const n = dures(buildWeekPlan(c, jour)).length; assert.ok(n <= c.weekPlan.qBudget, `${nom} : ${n} séance(s) dure(s), budget ${c.weekPlan.qBudget}`);
      assert.equal(c.weekPlan.qBudget, sans.weekPlan.qBudget, nom); assert.equal(c.volume.targetKm, sans.volume.targetKm, nom); assert.deepEqual(c.lastSession, sans.lastSession, nom);
      const absent = c.readiness.reasons.filter((r) => /^absence du/.test(r)); assert.equal(absent.length, 1, nom); assert.match(absent[0], /rien ne change avant ton départ$/);
      assert.deepEqual(c.readiness.reasons.filter((r) => !absent.includes(r)), sans.readiness.reasons, nom); assert.equal(c.readiness.reasonsAll.length, sans.readiness.reasonsAll.length + 1);
      if (n) { durs++; if (c.avantDepart!.apres.weekPlan.qBudget < n) ecarts++; }
    }
    assert.ok(durs && ecarts, `précondition : ${durs} semaines avec du dur, ${ecarts} où la semaine raccourcie l'interdit`);
    const course: L[] = [{ user_id: "u", type: "race_objective", created_at: `${J(-1)}T05:00:00Z`, data: { race: "10 km", raceDate: J(40), distanceKm: 10, targetSeconds: 2400, targetTime: "40:00", targetPace: "4'00/km" } }];
    const { c } = await matin([...course, ...absence(3, 10)]), sans = (await matin(course)).c;
    assert.ok(sans.macroPlan.length > 2 && sans.macroPlan[1].volumeKm > c.macroPlan[1].volumeKm, "précondition : la semaine d'absence doit être réduite");
    assert.ok(c.text.startsWith(sans.text), "le texte pour l'IA ne décrit plus la semaine posée"); assert.match(c.text, new RegExp(`DÉPART LE ${J(3)}`)); assert.match(c.text, new RegExp(`du ${J(3)} au ${J(10)}`));
    const seules = /seules les séances d'avant le départ seront courues \(et une course inscrite, qui reste posée\)/; assert.match(c.text, seules);
    const rentre = (await matin(absence(1, 5))).c.text; assert.doesNotMatch(rentre, seules, "une course est posée au retour"); assert.match(rentre, new RegExp(`Il rentre le ${J(6)}.*\\(sauf une course inscrite ou sa veille, qui restent posées ; le lendemain d'une course est un repos, le surlendemain une récupération\\)`));
    // Départ après les sept jours du plan : la semaine se court en entier, et le texte le dit.
    for (const k of [6, 7, 8, 13]) {
      const { c: loin, p } = await matin(absence(k, k + 7)); assert.ok(loin.avantDepart, `J+${k}`);
      assert.equal(/se court en entier/.test(loin.text), k > 6, `J+${k}`); assert.equal(seules.test(loin.text) || /ne sera pas courue en entier/.test(loin.text), k <= 6, `J+${k}`);
      assert.equal(p.some((d) => loin.joursBloques?.includes(d.date)), k <= 6, `J+${k}`);
    }
    assert.ok(!(await matin(absence(8, 15))).c.readiness.reasons.some((r) => /absence/.test(r)), "un départ hors des sept jours ne s'annonce pas encore"); assert.equal(c.absences?.length, 1);
    assert.deepEqual(c.joursBloques, [3, 4, 5, 6].map(J)); assert.ok(![3, 4, 5, 6].some((k) => c.availability.days.includes(wd(k))), "une séance se déplacerait en pleine absence");
    assert.equal(c.macroPlan[0]?.volumeKm, sans.macroPlan[0]?.volumeKm); assert.deepEqual(c.macroPlan.slice(1), c.avantDepart!.apres.macroPlan.slice(1));
  });

  await test("ce que l'écran annonce avant un départ : les kilomètres posés, sans « ajoute un jour »", async () => {
    // Une sortie réglée, quatre courues : sans départ, le plan dit qu'il manque des kilomètres. La même sortie, veille d'un départ, non.
    const note = /ajoute un jour/i, o1 = { regle: 1, semaine: [12, 0, 12, 0, 12, 0, 12] }, dit = (p: PlanDay[], r: RegExp) => p.some((d) => r.test(d.why));
    assert.ok(dit((await matin([], o1)).p, note), "précondition"); const seul = (await matin(absence(6, 13), o1)).p; assert.ok(courses(seul).length && !dit(seul, note));
    assert.ok(dit((await matin(absence(7, 14), o1)).p, note), "le départ ne coupe pas cette semaine : le constat reste");
    const vise = /Ta semaine vise/, nu = await matin([]), avec = await matin(absence(5, 12)); assert.ok(dit(nu.p, vise), "précondition");
    assert.ok(!dit(avec.p, vise)); assert.ok(dit(avec.p, /^Le socle aérobie\. C'est le volume facile/));
    // Le footing du RETOUR non plus n'annonce pas ses seuls kilomètres comme ceux de la semaine (visa du coach, 23/12/2026).
    const rentre = (await matin(absence(1, 5))).p, foot = rentre.filter((d) => d.date === J(6) && d.type === "Endurance"); assert.equal(foot.length, 1, "précondition"); assert.ok(!dit(foot, vise), foot[0].why);
    for (const d of [...avec.p, ...foot].filter((x) => x.type === "Endurance")) for (const l of ["en", "de", "es", "pt"] as const) assert.doesNotMatch(d.i18n![l]!.why, /null|\d+ km/, l);
    const c = avec.c, posés = kmPoses(avec.p, c.easyPace, 10)!;
    assert.ok(posés > 0); assert.equal(cibleAffichee(avec.p, { targetKm: 999, douleur: false, allureFacile: c.easyPace, kmDure: 10, avantDepart: true }), posés);
    assert.equal(cibleAffichee(avec.p, { targetKm: 1, douleur: false, allureFacile: c.easyPace, kmDure: 10, avantDepart: true }), posés, "la cible réduite n'abaisse pas ce qui est posé");
    assert.equal(cibleAffichee(avec.p, { targetKm: 999, douleur: false, allureFacile: c.easyPace, kmDure: 10 }), 999);
    // Aucune course dans les sept jours : pas de volume annoncé, surtout pas celui de la semaine entière.
    const vide = await matin(absence(2, 9), { j: 1 }), rien = (await matin(absence(1, 8), { j: 1 })).p;
    assert.ok(vide.c.volume.targetKm > 20 && !courses(rien).length, `précondition : ${rien.map((d) => d.type).join(", ")}`);
    assert.equal(cibleAffichee(rien, { targetKm: vide.c.volume.targetKm, douleur: false, allureFacile: vide.c.easyPace, kmDure: 10, avantDepart: true }), 0);
    // Un jour doublé : l'étiquette du soir compte la journée entière, le matin ne se compte ni deux fois ni pour « inconnu » (cible à 0).
    const D = await matin(absence(5, 12), { semaine: [26, 15, 18, 12, 18, 10, 20], profil: { double_sessions: true } }); assert.ok(D.p.some((d) => d.moment === "matin" && d.type === "Endurance"), "précondition");
    const sansMatin = D.p.filter((d) => !(d.moment === "matin" && d.type === "Endurance")); assert.ok(kmPoses(D.p, D.c.easyPace, 10)! > 20); assert.equal(kmPoses(D.p, D.c.easyPace, 10), kmPoses(sansMatin, D.c.easyPace, 10));
    // L'ACCUEIL : cible 0 parce qu'un départ coupe la semaine, il n'annonce aucun objectif (« 50 km » au-dessus de sept jours de repos).
    const source = (f: string) => readFileSync(f, "utf8").replace(/(^|[^:])\/\/.*$/gm, "$1"), bento = source("src/components/dashboard/BentoDashboard.tsx");
    assert.match(bento, /const refVolume: number \| null = semaineCoupee && !cibleVolumeKm \? null : /);
    assert.match(source("src/app/dashboard/page.tsx"), /semaineCoupee=\{\(etatCoach as \{ semaineCoupee\?: unknown \} \| null\)\?\.semaineCoupee === true\}/);
    const auto = readFileSync("src/lib/ai/autoCoach.ts", "utf8").replace(/(^|[^:])\/\/.*$/gm, "$1");
    assert.match(auto, /const semaineCoupee = !!ctx\.coupeeParDepart;/); assert.match(auto, /DU_PLAN_EFFACE = \[[^\]]*"semaineCoupee"/);
    // La semaine n'est coupée que si le départ tombe dans les sept jours du plan, comptés depuis aujourd'hui.
    for (const k of [1, 6, 7, 8]) assert.equal(!!(await matin(absence(k, k + 7))).c.coupeeParDepart, k <= 6, `départ à J+${k}`);
    assert.match(auto, /avantDepart: semaineCoupee,/); assert.match(auto, /^    semaineCoupee,$/m);
  });
});
