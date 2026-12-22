// ABSENCE SUR PLUSIEURS JOURS (22/12/2026). Défaut d'origine : aucun moyen de dire « je pars au ski huit jours », et le
// plan posait une séance dure le jour du retour.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { buildAthleteContext } from "../src/lib/ai/coachContext";
import { buildWeekPlan, type PlanDay } from "../src/lib/ai/autoPlan";
import { absencesDe, dureeReprise, effetAbsence, sansJoursAbsents, jourDeRetour, lireAbsence, routeAvecAbsences } from "../src/lib/coach/absences";
import { ABSENCE_T } from "../src/components/training/absencesI18n";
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
/** Une absence de J+a à J+b, telle que la route l'enregistre : une ligne par jour. */
const absence = (a: number, b: number, motif = "ski") => Array.from({ length: b - a + 1 }, (_, i) => ({ user_id: "u", type: "jour_bloque", created_at: J(-1),
  data: { date: J(a + i), absence: `abs${a}`, du: J(a), au: J(b), motif } }));
const objectif = (dans: number) => ({ user_id: "u", type: "race_objective", created_at: J(-1), data: { race: "10 km", raceDate: J(dans), distanceKm: 10, targetSeconds: 2400, targetTime: "40:00", targetPace: "4'00/km" } });
/** `depuis` : dernier jour où le coureur a pu courir (il n'a rien fait pendant l'absence). */
const contexte = async (notifications: Ligne[] = [], plus: Ligne = {}, depuis = -1, extra: Ligne[] = [], echelle = 1) => (await buildAthleteContext(faux({ profiles: [{ ...PROFIL, ...plus }], workouts: [...extra, ...seances.filter((s) => s.date <= J(depuis)).map((s) => ({ ...s, distance_km: s.distance_km * echelle, duration_seconds: s.duration_seconds * echelle }))],
  sleep_data: nuits, hrv_data: [], performance_baselines: [{ user_id: "u", vma_kmh: 17, tested_at: J(-20) }], notifications }), "u"))!;
const plan = (c: Awaited<ReturnType<typeof contexte>>) => buildWeekPlan(c, new Date(`${JOUR}T12:00:00Z`));
const COURSE = /^(Endurance|Récup|VMA|Seuil|Spécifique|Côtes|Sortie longue|Test|Marche\/course)$/;
const sorties = (p: PlanDay[]) => p.filter((d) => COURSE.test(d.type));
const dures = (p: PlanDay[]) => p.filter((d) => /^(VMA|Seuil|Spécifique|Côtes)$/.test(d.type));

const muet = (c: { readiness: { reasons: string[] } }) => !c.readiness.reasons.some((r) => /montre|aucune course/i.test(r));
const FACILE = /^(Endurance|Récup|Repos|Renfo|Marche\/course|Sortie longue)$/;

(async () => {
  await test("la demande : dates inversées, passées, trop longues, motif inconnu", () => {
    const l = (du: unknown, au: unknown, motif: unknown = "ski") => lireAbsence({ du, au, motif }, "2026-12-22");
    const ok = l("2027-01-26", "2027-02-02"); assert.ok("dates" in ok);
    assert.equal(ok.dates.length, 8); assert.equal(ok.dates[0], "2027-01-26"); assert.equal(ok.dates[7], "2027-02-02"); assert.equal(ok.motif, "ski");
    const un = l("2026-12-22", "2026-12-22", "zz"); assert.ok("dates" in un && un.dates.length === 1 && un.motif === "autre");
    assert.deepEqual(l("2027-02-02", "2027-01-26"), { code: "absence_ordre" }); assert.deepEqual(l("2026-12-25", "2026-12-20"), { code: "absence_ordre" });
    assert.deepEqual(l("2026-12-21", "2026-12-25"), { code: "date_passee" }); assert.deepEqual(l("2026-12-25", "x"), { code: "date_invalide" });
    assert.ok("dates" in l("2027-01-01", "2027-03-31")); assert.deepEqual(l("2027-01-01", "2027-04-01"), { code: "absence_longue" });
  });
  await test("l'effet annoncé : retour, fin de reprise, et la course avant, pendant, après", () => {
    const ski = { du: "2027-01-26", au: "2027-02-02" }, c = (date: string) => effetAbsence(ski, { nom: "10 km", date }).course;
    const e = effetAbsence(ski, null); assert.deepEqual([e.jours, e.retour, e.repriseJusquAu], [8, "2027-02-03", "2027-02-10"]);
    assert.equal(c("2027-01-16"), null); assert.equal(c("2027-01-26")!.etat, "pendant"); assert.equal(c("2027-02-02")!.etat, "pendant");
    assert.equal(c("2027-02-10")!.etat, "reprise"); assert.equal(c("2027-02-11")!.etat, "prete"); assert.equal(c("2027-03-03")!.joursApresRetour, 28);
    assert.equal(effetAbsence({ du: "2027-01-01", au: "2027-01-05" }, null).repriseJusquAu, null); assert.equal(dureeReprise(5), 0); assert.equal(dureeReprise(6), 6);
  });
  await test("les lignes redeviennent une absence ; un jour bloqué seul n'en est pas une", () => {
    assert.deepEqual(absencesDe([...bloque(1), ...absence(2, 9)]), [{ id: "abs2", du: J(2), au: J(9), motif: "ski" }]);
    assert.equal(jourDeRetour([J(0), J(1), J(3)], JOUR), J(2)); assert.equal(jourDeRetour([J(1)], JOUR), null);
  });
  await test("moteur : huit jours d'absence rejoués chaque jour, de sept jours avant à deux jours après", async () => {
    let retours = 0, avant = 0;
    for (const obj of [[], [objectif(40)]]) for (const profil of [{}, { peut_courir_30min: false, running_years: 0 }]) for (let k = 7; k >= -9; k--) {
      const c = await contexte([...obj, ...absence(k, k + 7)], profil, Math.min(-1, k - 1)), p = plan(c), nom = `départ J${k >= 0 ? "+" : ""}${k}${obj.length ? ", objectif" : ""}`;
      for (const d of p) if (d.date >= J(k) && d.date <= J(k + 7)) {
        assert.equal(d.type, "Repos", `${nom} : ${d.date}`); assert.match(d.detail, /^Repos.*ski/); assert.match(d.i18n!.en!.detail, /skiing/); assert.doesNotMatch(d.why, /bloqué/);
      }
      if (k > 0 && k < 7) { avant++; assert.ok(sorties(p).length > 0, `${nom} : plus rien avant le départ`); assert.ok(c.readiness.reasons.some((r) => /^absence du/.test(r)), nom); }
      if (k <= 0) assert.ok(muet(c), `${nom} : accuse la montre\n${c.readiness.reasons.join("\n")}`);
      if (k <= 0 && k > -9) assert.ok(c.readiness.reasons.some((r) => /absence/.test(r)), `${nom} : l'absence n'est pas dite`);
      if (k <= -2) {   // le retour tombe dans les sept jours : que des footings, à volume réduit
        retours++; assert.ok(sorties(p).length > 0, `${nom} : aucun retour`);
        for (const d of p) assert.match(d.type, FACILE, `${nom} : ${d.type} le ${d.date}`);
        assert.ok(c.volume.targetKm <= 30, `${nom} : ${c.volume.targetKm} km au retour`);
      }
    }
    assert.ok(retours && avant, "cas jamais rencontré");
  });
  await test("moteur : le retour est anticipé dès les premiers jours de l'absence (aucune séance dure envoyée à la montre)", async () => {
    // Témoin : le même arrêt SANS lecture au jour du retour vaut 1 à 4 jours aujourd'hui, donc aucune reprise.
    let vus = 0;
    for (const n of [6, 7, 8, 9]) for (let k = -1; k > -n; k--) {
      const retour = k + n; if (retour > 6) continue;
      const c = await contexte([objectif(40), ...absence(k, k + n - 1)], {}, k - 1), p = plan(c), nom = `${n} jours, départ J${k}`; vus++;
      assert.equal(dures(p).length, 0, `${nom} : ${dures(p).map((d) => d.type + " " + d.date)}`); assert.equal(c.weekPlan.qBudget, 0, nom);
      assert.ok(c.readiness.reasons.some((r) => /on reprendra le .* sans séance dure/.test(r)), `${nom} : ${c.readiness.reasons}`);
    }
    assert.ok(vus >= 15, `${vus} cas`);
  });
  await test("moteur : une absence courte ne réduit que ses jours, pas la préparation", async () => {
    const t = await contexte([objectif(40)]), c = await contexte([objectif(40), ...absence(-4, -1, "deplacement")], {}, -5);
    assert.ok(Math.abs(c.volume.targetKm - t.volume.targetKm) <= t.volume.targetKm * 0.12, `${c.volume.targetKm} km au retour contre ${t.volume.targetKm}`);
    assert.ok(c.volume.targetKm <= t.volume.targetKm, "plus de kilomètres qu'avant l'absence"); assert.ok(muet(c));
  });
  await test("moteur : une absence ne donne jamais plus que ces mêmes courses sans les jours perdus (coureur en semaines basses, avec ou sans douleur)", async () => {
    const bas = (n: number) => seances.filter((s) => s.date > J(-n) && s.date <= J(-1) && [2, 5, 8, 11, 14, 17, 20].some((d) => s.date === J(-d))).map((s) => ({ ...s, distance_km: 7, duration_seconds: 2300 }));
    const cas = async (n: number, notif: Ligne[], plus: Ligne = {}) => contexte(notif, plus, -n, bas(n));
    for (const n of [14, 21]) for (const [a, b] of [[0, 0], [-1, -1], [-6, -6], [0, 4], [-1, 2]]) for (const plus of [{}, { injury_zones: ["genou"] }]) {
      const perdus = Array.from({ length: b - a + 1 }, (_, i) => J(a + i)).filter((d) => d < JOUR && !bas(n).some((s) => s.date === d));
      // Le même coureur dont les jours d'absence n'ont pas existé : le plus haut plan que l'absence puisse justifier.
      const serre = await contexte([], plus, -60, sansJoursAbsents([...bas(n), ...seances.filter((s) => s.date <= J(-n))], perdus));
      const brut = await cas(n, [], plus), sans = serre.volume.targetKm > brut.volume.targetKm ? serre : brut, avec = await cas(n, absence(a, b, "autre"), plus);
      assert.ok(sans.volume.targetKm < 35, `témoin : ${sans.volume.targetKm} km, la semaine n'est pas basse`);
      assert.ok(avec.volume.targetKm <= sans.volume.targetKm, `${n} j, absence ${a}..${b} : ${avec.volume.targetKm} km contre ${sans.volume.targetKm} sans la déclarer`);
      assert.ok(dures(plan(avec)).length <= dures(plan(sans)).length, "une séance dure de plus");
    }
    assert.deepEqual(sansJoursAbsents([{ date: "2026-12-10" }, { date: "2026-12-20" }], ["2026-12-15", "2026-12-16"]).map((c) => c.date), ["2026-12-12", "2026-12-20"]);
  });
  await test("moteur : des absences courtes qui s'enchaînent ne relèvent rien (témoin : le même coureur, sans déclaration)", async () => {
    // `couru(jour)` : kilomètres de J-jour. Chaque cas : [nom, courses, absences déclarées].
    const base = (n: number) => (n % 3 ? 10 : 0), sem = (n: number) => Math.floor((n - 1) / 7), jour = (n: number) => (n - 1) % 7;   // jour 0 = hier
    const cas: [string, (n: number) => number, [number, number][]][] = [
      ["5 jours, une sortie de 7 km, 5 jours", (n) => (n === 6 ? 7 : n <= 11 ? 0 : base(n)), [[-5, -1], [-11, -7]]],
      ["5 + 1 + 5 + 1 + 5", (n) => (n === 6 || n === 12 ? 7 : n <= 17 ? 0 : base(n)), [[-5, -1], [-11, -7], [-17, -13]]],
      ...[3, 5].map((w) => [`absent cinq jours sur sept, ${w} semaines`, (n: number) => (sem(n) < w ? (jour(n) >= 5 ? 7 : 0) : base(n)), Array.from({ length: w }, (_, i) => [-(7 * i + 5), -(7 * i + 1)])] as [string, (n: number) => number, [number, number][]]),
      ...[2, 3, 4].map((a) => [`absent ${a} jours par semaine`, (n: number) => (jour(n) >= a && jour(n) < a + 3 ? 10 : 0), Array.from({ length: 5 }, (_, i) => [-(7 * i + a), -(7 * i + 1)])] as [string, (n: number) => number, [number, number][]]),
      ["pic isolé à 70 km il y a six semaines, absent trois jours par semaine", (n) => (sem(n) === 6 ? 10 : jour(n) >= 3 ? 7 : 0), Array.from({ length: 5 }, (_, i) => [-(7 * i + 3), -(7 * i + 1)])],
    ];
    for (const [nom, couru, abs] of cas) for (const obj of [[], [objectif(70)]]) {
      const courses = Array.from({ length: 84 }, (_, i) => i + 1).filter((n) => couru(n)).map((n) => ({ ...seances[0], id: `r${n}`, date: J(-n), distance_km: couru(n), duration_seconds: couru(n) * 300 }));
      const avec = await contexte([...obj, ...abs.flatMap(([a, b]) => absence(a, b, "deplacement"))], {}, -400, courses), sans = await contexte(obj, {}, -400, courses);
      assert.ok(avec.volume.targetKm <= sans.volume.targetKm, `${nom} : ${avec.volume.targetKm} km contre ${sans.volume.targetKm} sans déclaration`);
      assert.ok(dures(plan(avec)).length <= dures(plan(sans)).length, `${nom} : une séance dure de plus`);
      avec.macroPlan.forEach((s, i) => assert.ok(s.volumeKm <= sans.macroPlan[i].volumeKm, `${nom}, semaine ${i} : ${s.volumeKm} km contre ${sans.macroPlan[i].volumeKm}`));
    }
  });
  await test("moteur : cinq jours perdus relèvent encore, six non ; un jour d'absence couru n'est pas perdu", async () => {
    const courses = (vides: number[]) => Array.from({ length: 60 }, (_, i) => i + 1).filter((n) => n % 3 && !vides.includes(n)).map((n) => ({ ...seances[0], id: `q${n}`, date: J(-n) }));
    const km = async (abs: [number, number][], vides: number[]) => (await contexte(abs.flatMap(([a, b]) => absence(a, b)), {}, -400, courses(vides))).volume.targetKm;
    const cinq: [number, number][] = [[-3, -1], [-14, -13]], six: [number, number][] = [[-3, -1], [-15, -13]], vides = [1, 2, 3, 13, 14, 15];
    assert.ok(await km(cinq, vides) > await km([], vides), "cinq jours ne relèvent plus"); assert.equal(await km(six, vides), await km([], vides), "six jours relèvent");
    assert.equal(await km(six, [1, 2, 3, 13, 15]), await km(cinq, [1, 2, 3, 13, 15]) , "un jour couru compte comme perdu");
    // Quatorze jours normaux entre deux absences : la plus ancienne ne compte plus. Treize : elles se cumulent.
    for (const [debut, compte] of [[-28, false], [-19, false], [-18, true]] as const) {
      const v = [1, 2, 3, 4, -debut, 1 - debut], abs: [number, number][] = [[-4, -1], [debut - 1, debut]];
      assert.equal(await km(abs, v) > await km([], v), !compte, `absence finie à J${debut}`);
    }
  });
  await test("moteur : rien n'est relevé pendant la récupération d'une course (la course gonflait la semaine relue)", async () => {
    const courses = Array.from({ length: 60 }, (_, i) => i + 1).filter((n) => n === 5 || n === 7 || (n >= 8 && (n % 3 || n === 8))).map((n) => ({ ...seances[0], id: `m${n}`, date: J(-n), distance_km: n === 8 ? 42.2 : n < 8 ? 5 : 10, duration_seconds: n === 8 ? 12600 : n < 8 ? 1500 : 3000 }));
    const marathon = { ...objectif(-8), data: { ...objectif(-8).data, race: "Marathon", distanceKm: 42.195 } };
    const avec = await contexte([marathon, ...absence(-4, -1)], {}, -400, courses), sans = await contexte([marathon], {}, -400, courses), sansCourse = await contexte(absence(-4, -1), {}, -400, courses);
    assert.ok(sansCourse.volume.targetKm > avec.volume.targetKm, "la fixture ne relève rien : elle ne prouve rien"); assert.ok(avec.volume.targetKm <= sans.volume.targetKm, `${avec.volume.targetKm} contre ${sans.volume.targetKm}`);
  });
  await test("feuille de route : pas de saut le lendemain d'une longue absence", async () => {
    for (const n of [14, 30]) { const r = (await contexte([objectif(100), ...absence(-n, -1)], {}, -n - 1)).macroPlan.map((s) => s.volumeKm), sans = (await contexte([objectif(100)], {}, -n - 1)).macroPlan.map((s) => s.volumeKm); assert.deepEqual(r, sans, `${n} jours`); }
  });
  await test("feuille de route au milieu de douze semaines d'absence : le retour reste borné", async () => {
    for (const k of [0, -20, -42, -60, -76]) {
      const c = await contexte([objectif(150), ...absence(k, k + 83)], {}, -400, seances.map((s) => ({ ...s, id: `l${s.id}`, date: decaleJour(s.date, k) }))), i = Math.ceil((k + 84) / 7);
      assert.ok(c.macroPlan[i].volumeKm <= 25, `départ J${k} : ${c.macroPlan.map((s) => s.volumeKm)} (retour semaine ${i})`);
    }
  });
  await test("moteur : une absence ne relève pas la semaine d'un coureur qui a mal", async () => {
    const douleur = { id: "p", user_id: "u", type: "pain_report", created_at: `${J(-1)}T10:00:00Z`, data: { zone: "genou", level: 7, date: J(-1), etat: "pire" } };
    const avec = await contexte([...absence(-4, -1), douleur], {}, -5), sans = await contexte([douleur], {}, -5);
    assert.ok(avec.readiness.reasons.some((r) => /genou/.test(r)), "précondition : la douleur n'est pas lue");
    assert.equal(avec.volume.targetKm, sans.volume.targetKm, "la même douleur, sans l'absence, donne un autre volume");
    assert.ok((await contexte(absence(-4, -1), {}, -5)).volume.targetKm > avec.volume.targetKm, "témoin : sans douleur, la semaine remonte");
  });
  await test("retour anticipé : les jours passés restent et expliquent l'arrêt", async () => {
    const reste = absence(-7, 3).filter((l) => l.data.date < JOUR);   // ce que la route garde
    assert.deepEqual(absencesDe(reste).map((a) => [a.du, a.au]), [[J(-7), J(-1)]]);
    const c = await contexte(reste, {}, -8); assert.ok(muet(c), c.readiness.reasons.join("\n")); assert.ok(sorties(plan(c)).length); assert.equal(dures(plan(c)).length, 0);
  });
  await test("le nombre de jours dit s'arrête à aujourd'hui (arrêt d'avant l'absence)", async () => {
    const dit = (c: { readiness: { reasons: string[] } }) => c.readiness.reasons.find((r) => /depuis \d+ jours/.test(r))?.match(/depuis (\d+) jours/)?.[1];
    const sans = dit(await contexte([], {}, -10)); assert.ok(sans, "témoin muet");
    assert.equal(dit(await contexte(absence(0, 1), {}, -10)), sans);
  });
  await test("feuille de route rejouée PENDANT l'absence : l'arrêt entier compte, pas ce qu'il en reste", async () => {
    for (const n of [14, 40]) for (let k = 0; k > -n; k -= 3) {
      const c = await contexte([objectif(80), ...absence(k, k + n - 1)], {}, Math.min(-1, k - 1)), nom = `${n} jours, départ J${k}`, retour = k + n;
      c.macroPlan.forEach((s, i) => {
        if (n === 40 && 7 * i + 6 < retour + 14) assert.deepEqual(s.quality, [], `${nom}, semaine ${i} : ${s.quality} avant quatorze jours de reprise`);
        if (n === 40 && 7 * i < retour + 40) assert.ok(!s.quality.includes("VMA"), `${nom}, semaine ${i} : VMA en pleine reprise`);
      });
      if (n === 14) { const pic = Math.max(...c.macroPlan.map((s) => s.volumeKm)); assert.ok(pic >= 40 && pic <= 80, `${nom} : pic à ${pic} km`); }
    }
  });
  await test("textes : arrêt que l'absence n'explique pas, course le jour du retour, absences accolées", async () => {
    assert.ok(!muet(await contexte(absence(0, 0, "autre"), {}, -20)), "un jour d'absence explique vingt jours de silence");
    const c = await contexte([objectif(3), ...absence(-5, 2)], {}, -6); assert.ok(c.readiness.reasons.some((r) => /ta course du .* jour de ton retour/.test(r)), c.readiness.reasons.join("\n")); assert.ok(!c.readiness.reasons.some((r) => /par des footings/.test(r)));
    const e = effetAbsence({ du: "2027-01-06", au: "2027-01-10" }, null, [{ du: "2027-01-01", au: "2027-01-05" }]); assert.equal(e.jours, 10); assert.ok(e.repriseJusquAu);
    for (const t of Object.values(ABSENCE_T)) { assert.doesNotMatch(t.coursePrete("X", "Y", 0), /0/); assert.doesNotMatch(t.coursePrete("X", "Y", 1), /1/); assert.match(t.coursePrete("X", "Y", 9), /9/); assert.doesNotMatch(t.court(5, "X"), /perd|lose|verlier/i); }
  });
  await test("moteur : au-delà de 28 jours, deux semaines sans séance dure, dit ainsi", async () => {
    const c = await contexte(absence(-30, 4), {}, -31); assert.equal(dures(plan(c)).length, 0); assert.ok(sorties(plan(c)).length);
    assert.ok(c.readiness.reasons.some((r) => /absence jusqu'au .*deux premières semaines/.test(r))); assert.ok(muet(c));
  });
  await test("moteur : sans absence déclarée, l'arrêt garde son ancien motif, et trois jours après le retour aussi", async () => {
    assert.ok(!muet(await contexte([], {}, -9)), "témoin : l'arrêt inexpliqué ne dit plus rien de la montre");
    assert.ok(!muet(await contexte(absence(-12, -5), {}, -13)), "cinq jours après la fin, sans une sortie : la montre redevient suspecte");
  });
  await test("feuille de route vers l'objectif : ni séance dure pendant, retour réduit, puis la préparation reprend", async () => {
    const t = (await contexte([objectif(40)])).macroPlan, c = (await contexte([objectif(40), ...absence(7, 14)])).macroPlan;
    assert.equal(c.length, t.length); assert.deepEqual(c[0], t[0]);
    assert.equal(c[1].volumeKm, 0); assert.deepEqual(c[1].quality, []); assert.equal(c[1].longRunKm, 0);
    assert.ok(c[2].volumeKm > 0 && c[2].volumeKm <= 25, `retour à ${c[2].volumeKm} km pour une habitude d'environ 47`); assert.ok(c[2].quality.every((q) => q === "Seuil"));
    assert.ok(c[4].volumeKm > c[2].volumeKm && c[4].volumeKm <= 50, `après la reprise, la montée repart de l'habitude : ${c.map((s) => s.volumeKm)}`); assert.ok(c[4].quality.length); c.forEach((s, i) => assert.ok(s.volumeKm <= t[i].volumeKm && s.longRunKm <= t[i].longRunKm && s.quality.length <= t[i].quality.length, `semaine ${i}`));
    const zero = (await contexte([objectif(40), ...absence(0, 7)])).macroPlan[0]; assert.deepEqual([zero.volumeKm, zero.quality, zero.longRunKm], [0, [], 0]);
    assert.deepEqual(routeAvecAbsences(t, { bloques: [], aujourdhui: JOUR, joursDispo: [0, 1, 2, 3, 4, 5, 6], sortiesParSemaine: 5, habitudeKm: 50 }), t);
  });
  await test("dit à l'IA, même hors des sept jours ; course pendant l'absence gardée", async () => {
    const c = await contexte(absence(12, 19)); assert.ok(c.text.includes(`du ${J(12)} au ${J(19)} (ski)`)); assert.deepEqual(plan(c), plan(await contexte()));
  });
  await test("route et écran : formules payantes, un seul insert, erreurs lues, plan rebâti", () => {
    const r = code("src/app/api/calendar-entry/route.ts"), a = r.slice(r.indexOf('b.kind === "absence"'), r.indexOf('b.kind === "race"'));
    assert.match(a, /exigeAcces\(admin, user\.id, "plan"\);\s*if \(refus\) return refus\.reponse/); assert.match(a, /lireAbsence\(/); assert.match(a, /if \(eDeja\) return echec/); assert.match(a, /"absence_chevauche"/);
    assert.equal(a.match(/\.insert\(/g)?.length, 1); assert.match(a, /if \(eAbsence\) return echec/); assert.match(a, /replanifierApresAction\(/);
    const d = r.slice(r.indexOf("export async function DELETE")); assert.match(d, /\.eq\("user_id", user\.id\)\.eq\("type", TYPE_JOUR_BLOQUE\)\.eq\("data->>absence", absence\)\.gte\("data->>date", auj\)/); assert.match(d, /if \(eAnnule\)/); assert.doesNotMatch(d, /exigeAcces/);
    assert.match(code("src/app/dashboard/calendrier/page.tsx"), /absencesOuvertes=\{profilPeut\([^}]*"plan"\)\}/);
    const v = code("src/components/training/CalendarView.tsx"); assert.match(v, /<FormAbsence [^>]*ouvert=\{absencesOuvertes\}/); assert.match(v, /<BandeauAbsences [^>]*onAnnuler=\{annulerAbsence\}/);
    assert.match(code("src/components/training/Absences.tsx"), /kind: "absence", au, motif/);
  });

  console.log(`\nabsences : ${passed} réussis, ${fails.length} échoués`);
  if (fails.length) process.exit(1);
})();
