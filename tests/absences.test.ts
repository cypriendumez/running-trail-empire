// ABSENCE SUR PLUSIEURS JOURS (22/12/2026). Défaut d'origine : aucun moyen de dire « je pars huit jours », et le
// plan posait une séance dure le jour du retour.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { buildAthleteContext } from "../src/lib/ai/coachContext";
import { buildWeekPlan, type PlanDay } from "../src/lib/ai/autoPlan";
import { absencesDe, dateAbsence, jourDeRecourse, perdusSansSortieDepuis, retourAMenager, dureeReprise, effetAbsence, sansJoursAbsents, jourDeRetour, lireAbsence, routeAvecAbsences } from "../src/lib/coach/absences";
import { autoCoachForUser } from "../src/lib/ai/autoCoach";
import { modeRemesureDe, testVmaAEviterDe, testVmaAttendLAbsence } from "../src/lib/health/testVmaAEviter";
import { PLAN_T } from "../src/lib/ai/planI18n";
import { effetPose, qualitesPosees } from "../src/lib/coach/qualiteRecente";
import { TEST_VMA_REFAIT } from "../src/lib/coach/testVmaDemande";
import { corpsDitSonEchauffement, dureeEntiere, extractBody, minutesAutour, sansNoteMeteo, semainePasEcrite } from "../src/lib/calendar/texte";
import { heatAdvice, windAdvice } from "../src/lib/weather/meteo";
import { stepsForType } from "../src/lib/watch/intervals";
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
/** Base en mémoire qui ÉCRIT aussi : le coach de bout en bout, sans montre ni réseau. */
function base(t: Record<string, Ligne[]>) {
  let n = 1;
  return { auth: { admin: { getUserById: async () => ({ data: { user: { user_metadata: {} } }, error: null }) } }, from(nom: string) {
    t[nom] ??= []; const f: ((x: Ligne) => boolean)[] = [], tri: [string, boolean][] = []; let lim = Infinity, op = "select", charge: unknown = null; const q: Record<string, unknown> = {};
    const lire = (x: Ligne, c: string) => (c.startsWith("data->>") ? (x.data as Ligne | undefined)?.[c.slice(7)] : x[c]);
    for (const m of ["select", "not", "ilike", "or"]) q[m] = () => q;
    q.is = (c: string, v: unknown) => { f.push((x) => (lire(x, c) ?? null) === v); return q; };
    q.eq = (c: string, v: unknown) => { f.push((x) => lire(x, c) === v || (nom !== "notifications" && lire(x, c) === undefined)); return q; };
    q.neq = (c: string, v: unknown) => { f.push((x) => lire(x, c) !== v); return q; }; q.in = (c: string, v: unknown[]) => { f.push((x) => v.includes(lire(x, c))); return q; };
    const borne = (ok: (a: string, b: string) => boolean) => (c: string, v: unknown) => { f.push((x) => lire(x, c) != null && ok(String(lire(x, c)), String(v))); return q; };
    q.gte = borne((a, b) => a >= b); q.lte = borne((a, b) => a <= b); q.gt = borne((a, b) => a > b); q.lt = borne((a, b) => a < b);
    q.order = (c: string, o?: { ascending?: boolean }) => { tri.push([c, o?.ascending !== false]); return q; }; q.limit = (k: number) => { lim = k; return q; };
    q.insert = q.upsert = (x: unknown) => { op = "insert"; charge = x; return q; }; q.update = (x: unknown) => { op = "update"; charge = x; return q; }; q.delete = () => { op = "delete"; return q; };
    const fait = () => {
      if (op === "insert") { const l = [charge].flat().map((x) => ({ id: `n${n++}`, created_at: new Date().toISOString(), ...(x as Ligne) })); t[nom].push(...l); return l; }
      let l = t[nom].filter((x) => f.every((g) => g(x)));
      if (op === "delete") { t[nom] = t[nom].filter((x) => !l.includes(x)); return l; }
      if (op === "update") { l.forEach((x) => Object.assign(x, charge)); return l; }
      for (const [c, a] of [...tri].reverse()) l = [...l].sort((x, y) => String(lire(x, c) ?? "").localeCompare(String(lire(y, c) ?? "")) * (a ? 1 : -1));
      return l.slice(0, lim);
    };
    q.single = q.maybeSingle = async () => ({ data: fait()[0] ?? null, error: null });
    q.then = (ok: (v: unknown) => unknown, ko: (e: unknown) => unknown) => Promise.resolve({ data: fait(), error: null }).then(ok, ko);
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
/** Une absence de J+a à J+b, telle que la route l'enregistre : une ligne par jour. `motif` : les lignes d'avant le 22/12/2026 au soir en portent un ; il ne doit ressortir nulle part. */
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
  await test("la demande : dates inversées, passées, trop longues ; la raison n'est jamais gardée", () => {
    const l = (du: unknown, au: unknown, motif: unknown = "ski") => lireAbsence({ du, au, motif } as { du: unknown; au: unknown }, "2026-12-22");
    const ok = l("2027-01-26", "2027-02-02"); assert.ok("dates" in ok);
    assert.equal(ok.dates.length, 8); assert.equal(ok.dates[0], "2027-01-26"); assert.equal(ok.dates[7], "2027-02-02"); assert.deepEqual(Object.keys(ok).sort(), ["au", "dates", "du"]);
    const un = l("2026-12-22", "2026-12-22", "zz"); assert.ok("dates" in un && un.dates.length === 1);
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
    assert.deepEqual(absencesDe([...bloque(1), ...absence(2, 9)]), [{ id: "abs2", du: J(2), au: J(9) }]);
    assert.equal(jourDeRetour([J(0), J(1), J(3)], JOUR), J(2)); assert.equal(jourDeRetour([J(1)], JOUR), null);
  });
  await test("moteur : huit jours d'absence rejoués chaque jour, de sept jours avant à deux jours après", async () => {
    let retours = 0, avant = 0;
    for (const obj of [[], [objectif(40)]]) for (const profil of [{}, { peut_courir_30min: false, running_years: 0 }]) for (let k = 7; k >= -9; k--) {
      const c = await contexte([...obj, ...absence(k, k + 7)], profil, Math.min(-1, k - 1)), p = plan(c), nom = `départ J${k >= 0 ? "+" : ""}${k}${obj.length ? ", objectif" : ""}`;
      for (const d of p) if (d.date >= J(k) && d.date <= J(k + 7)) {
        assert.equal(d.type, "Repos", `${nom} : ${d.date}`); assert.equal(d.detail, "Repos : tu es absent ce jour-là."); assert.equal(d.i18n!.en!.detail, "Rest: you are away that day."); assert.doesNotMatch(JSON.stringify(d), /\bski/i); assert.doesNotMatch(d.why, /bloqué/);
      }
      if (k > 0 && k < 7) { avant++; // Avant le départ, la semaine est EXACTEMENT celle qu'il aurait sans partir (23/12/2026) : deux jours de repos restent deux jours de repos.
        const avantLui = (q: PlanDay[]) => q.filter((d) => d.date < J(k)).map((d) => [d.date, d.type, d.title, d.detail, d.tags]); assert.deepEqual(avantLui(p), avantLui(plan(await contexte(obj, profil)))); if (k > 2) assert.ok(sorties(p).length > 0, `${nom} : plus rien avant le départ`); assert.ok(c.readiness.reasons.some((r) => /^absence du/.test(r)), nom); }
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
      assert.ok(c.readiness.reasons.some((r) => /de retour le .* tu reprendras par des footings.* sans séance dure/.test(r)), `${nom} : ${c.readiness.reasons}`);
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
    const km = async (abs: [number, number][], vides: number[], plus: Ligne = {}) => (await contexte(abs.flatMap(([a, b]) => absence(a, b)), plus, -400, courses(vides))).volume.targetKm;
    const cinq: [number, number][] = [[-3, -1], [-14, -13]], six: [number, number][] = [[-3, -1], [-15, -13]], vides = [1, 2, 3, 13, 14, 15];
    assert.ok(await km(cinq, vides) > await km([], vides), "cinq jours ne relèvent plus"); assert.equal(await km(six, vides), await km([], vides), "six jours relèvent");
    assert.equal(await km(six, [1, 2, 3, 13, 15]), await km(cinq, [1, 2, 3, 13, 15]) , "un jour couru compte comme perdu");
    // Quatorze jours normaux entre deux absences : la plus ancienne ne compte plus. Treize : elles se cumulent.
    for (const [debut, compte] of [[-28, false], [-19, false], [-18, true]] as const) {
      const v = [1, 2, 3, 4, -debut, 1 - debut], abs: [number, number][] = [[-4, -1], [debut - 1, debut]];
      // À trois sorties, quatre jours vides sont ordinaires : sans absence déclarée, rien ne les relève (`retourKm`).
      assert.equal(await km(abs, v, { days_per_week: 3 }) > await km([], v, { days_per_week: 3 }), !compte, `absence finie à J${debut}`);
    }
  });
  await test("moteur : rien n'est relevé pendant la récupération d'une course (la course gonflait la semaine relue)", async () => {
    const courses = Array.from({ length: 60 }, (_, i) => i + 1).filter((n) => n === 5 || n === 7 || (n >= 8 && (n % 3 || n === 8))).map((n) => ({ ...seances[0], id: `m${n}`, date: J(-n), distance_km: n === 8 ? 42.2 : n < 8 ? 5 : 10, duration_seconds: n === 8 ? 12600 : n < 8 ? 1500 : 3000 }));
    // Le témoin sans course : les mêmes kilomètres en deux sorties. Depuis le 26/12/2026, un marathon se récupère même sans objectif.
    const enDeux = courses.flatMap((c) => (c.distance_km > 40 ? [1, 2].map((k) => ({ ...c, id: `${c.id}-${k}`, distance_km: 21.1, duration_seconds: 6300 })) : [c]));
    const marathon = { ...objectif(-8), data: { ...objectif(-8).data, race: "Marathon", distanceKm: 42.195 } };
    const avec = await contexte([marathon, ...absence(-4, -1)], {}, -400, courses), sans = await contexte([marathon], {}, -400, courses), sansCourse = await contexte(absence(-4, -1), {}, -400, enDeux);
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
    for (const t of Object.values(ABSENCE_T)) { assert.doesNotMatch(t.coursePrete("X", "Y", 0), /0/); assert.doesNotMatch(t.coursePrete("X", "Y", 1), /1/); assert.match(t.coursePrete("X", "Y", 9), /9/); assert.doesNotMatch(t.court(5, "X", null), /perd|lose|verlier/i); }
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
    const vide = routeAvecAbsences([{ volumeKm: 0, quality: ["VMA"], longRunKm: 12, focus: "" }], { bloques: [], aujourdhui: JOUR, joursDispo: [1], sortiesParSemaine: 1, habitudeKm: 0 })[0]; assert.deepEqual([vide.quality, vide.longRunKm], [[], 0]);
    assert.deepEqual(routeAvecAbsences(t, { bloques: [], aujourdhui: JOUR, joursDispo: [0, 1, 2, 3, 4, 5, 6], sortiesParSemaine: 5, habitudeKm: 50 }), t);
  });
  await test("dit à l'IA, même hors des sept jours ; course pendant l'absence gardée", async () => {
    const c = await contexte(absence(12, 19)); assert.ok(c.text.includes(`du ${J(12)} au ${J(19)}.`)); assert.doesNotMatch(c.text, /\bski\b/); assert.deepEqual(plan(c), plan(await contexte()));
  });
  await test("coach de bout en bout, sans VMA mesurée : jamais « 6 min à fond » pendant l'absence ni à son retour", async () => {
    // Témoin d'abord : le même coureur sans absence reçoit bien son test, sinon ce test ne prouve rien.
    const joue = async (lignes: Ligne[], depuis: number, aujourdhuiCouru = false, profil: Ligne = {}) => {
      const t: Record<string, Ligne[]> = { profiles: [{ ...PROFIL, ...profil, created_at: `${J(-3)}T08:00:00Z` }], sleep_data: nuits, hrv_data: [], performance_baselines: [], notifications: [...lignes],
        workouts: [...(aujourdhuiCouru ? [{ ...seances[0], id: "auj", date: JOUR }] : []), ...seances.filter((x) => x.date <= J(depuis))] };
      const r = await autoCoachForUser(base(t), { userId: "u", notify: false } as never); assert.ok(r.processed, r.reason);
      const de = (type: string) => t.notifications.filter((x) => x.type === type).map((x) => x.data as Ligne);
      return { seances: de("coach_session"), tests: de("coach_session").filter((d) => d.sessionType === "Test").map((d) => String(d.date)), etat: de("auto_coach_state")[0], etats: de("auto_coach_state").length };
    };
    assert.deepEqual((await joue([], -1)).tests, [JOUR], "témoin sans absence");
    assert.deepEqual((await joue(absence(0, 1, "deplacement"), -1)).tests, [J(2)], "témoin : deux jours d'absence, le test attend le retour");
    for (const [nom, lignes, depuis, couru] of [["8 jours, départ aujourd'hui", absence(0, 7), -1, false], ["7 jours", absence(0, 6), -1, false], ["60 jours", absence(0, 59), -1, false], ["8 jours, couru ce matin, départ demain", absence(1, 8), -1, true],
      ["8 jours, retour dans deux jours", absence(-6, 1), -7, false], ["huit jours bloqués un par un", bloque(0, 1, 2, 3, 4, 5, 6, 7), -1, false], ["ski de huit jours, une sortie au milieu, retour demain", absence(-7, 0), -8, false]] as [string, Ligne[], number, boolean][]) {
      const x = await joue(lignes, depuis, couru); assert.deepEqual(x.tests, [], `${nom} : test posé le ${x.tests}`); assert.ok(x.seances.length, `${nom} : aucun plan`);
      assert.ok(x.etat?.repriseArret || x.etat?.testApresAbsence === true, `${nom} : le bandeau du test l'invite quand même`);
    }
    // Zéro kilomètre déclaré, aucune séance vue (26/12/2026) : le coach ne posait pas le test, l'accueil invitait quand même à courir à fond.
    assert.deepEqual((await joue([], -400)).tests, [JOUR], "témoin : sans séance ni déclaration, le test est posé");
    const zero = await joue([], -400, false, { km_semaine_declare: 0, km_semaine_declare_le: JOUR }); assert.deepEqual(zero.tests, []); assert.ok(zero.seances.length, "aucun plan");
    assert.equal(testVmaAEviterDe({ data: [] }, { data: { data: zero.etat } }), true, "zéro km déclaré : le bandeau du test l'invite quand même");
    // Zéro kilomètre déclaré, mais six jours courus sur quatre semaines déjà lus (27/12/2026) : le test se posait et sa saisie restait cachée, sans fin.
    const dejaCouru = await joue([], -1, false, { km_semaine_declare: 0, km_semaine_declare_le: JOUR }); assert.deepEqual(dejaCouru.tests, [JOUR], "témoin : son passé lui ouvre le test");
    assert.deepEqual(dejaCouru.etat, { premium: true, jourPlan: JOUR, fuseau: "Europe/Paris" }, "le passage du coach n'est pas noté, ou en dit trop (« at » retiendrait la replanification)");
    assert.equal(testVmaAEviterDe({ data: [] }, { data: { data: dejaCouru.etat } }, { data: { km_semaine_declare: 0 } }), false, "le test est au calendrier, sa saisie est cachée");
    // Depuis le 29/12/2026, chacun a son état : la nuit reçue après le passage et la fatigue s'y lisent (`premier-test-fatigue`). Rien n'y cache le test.
    const sansReponse = (await joue([], -1)).etat; assert.equal(sansReponse.at, undefined); assert.equal(testVmaAEviterDe({ data: [] }, { data: { data: sansReponse } }), false);
    // Un état déjà là n'est ni doublé ni vidé de sa mémoire.
    const memoire = [{ id: "e", user_id: "u", type: "auto_coach_state", data: { lastPlanEmailAt: "2026-01-01", testApresAbsence: true } }], garde = await joue(memoire, -1, false, { km_semaine_declare: 0, km_semaine_declare_le: JOUR });
    assert.deepEqual(garde.tests, [JOUR]); assert.equal(garde.etats, 1); assert.deepEqual([garde.etat.lastPlanEmailAt, garde.etat.testApresAbsence], ["2026-01-01", false]);
    // L'état du coach jamais écrit : sa réponse suffit. Un autre chiffre, ou un état écrit sans verrou, n'écarte rien.
    assert.deepEqual([[0, null], [30, null], [null, null], [0, {}]].map(([km, etat]) => testVmaAEviterDe({ data: [] }, { data: etat && { data: etat } }, { data: { km_semaine_declare: km } })), [true, false, false, false]);
    assert.equal(testVmaAttendLAbsence([], [J(-30)], JOUR), false, "sans jour bloqué, la règle ne dit rien"); assert.equal(testVmaAttendLAbsence([J(0)], [J(-1)], JOUR), false);
    // Sans aucune sortie connue, l'arrêt ne se lit pas : c'est la date du retour qui retient le test. Et dernière sortie il y
    // a trois jours, départ demain pour quatre jours : sept jours sans courir au retour, dans la semaine du plan.
    assert.equal(testVmaAttendLAbsence([0, 1, 2, 3, 4, 5, 6, 7].map(J), [], JOUR), true); assert.equal(testVmaAttendLAbsence([1, 2, 3, 4].map(J), [J(-3)], JOUR), true); assert.equal(testVmaAttendLAbsence([1, 2, 3, 4].map(J), [JOUR], JOUR), false);
    const etat = { data: { data: { testApresAbsence: true } } }, rien = { data: [] }; assert.equal(testVmaAEviterDe(rien, etat), true); assert.equal(testVmaAEviterDe(rien, { data: { data: {} } }), false);
    assert.equal(modeRemesureDe(rien, etat), modeRemesureDe(rien, { data: { data: { repriseArret: "sans-qualite" } } })); assert.notEqual(modeRemesureDe(rien, etat), modeRemesureDe(rien, { data: { data: { courseProche: true } } }));
  });
  await test("une même absence relue chaque jour, de la veille au retour, avec des jours où il ne court jamais", async () => {
    const wd = (n: number) => new Date(`${J(n)}T12:00:00Z`).getUTCDay(), q = (n: number) => ({ ...seances[0], id: `r${n}`, date: J(n) });
    // `k` = rang du premier jour d'absence vu d'aujourd'hui ; tout se lit à partir de lui.
    for (let k = 1; k >= -4; k--) {
      const c = await contexte([objectif(45), ...absence(k, k + 3)], { available_days: [0, 1, 2, 3, 5].map((n) => wd(k + n)), days_per_week: 4 }, k - 3, [q(k - 2)]), p = plan(c);
      assert.ok(!p.some((d) => d.date >= J(k + 4) && d.date <= J(k + 5) && (d.type === "Sortie longue" || dures([d]).length)), `quatre jours, vu à ${-k} : ${p.map((d) => `${d.date} ${d.type}`)}`);
    }
    for (let k = -1; k >= -6; k--) {
      const c = await contexte([objectif(45), ...absence(k, k + 2), ...absence(k + 4, k + 6)], { available_days: [0, 1, 2, 4, 5, 6].map((n) => wd(k + n)), days_per_week: 5 }, k - 2, [q(k - 1)]), p = plan(c);
      assert.ok(!p.some((d) => d.date === J(k + 7) && (d.type === "Sortie longue" || dures([d]).length)), `deux absences, vu à ${-k} : ${p.map((d) => `${d.date} ${d.type}`)}`);
    }
    // Coureur du samedi et du dimanche : ses jours de semaine n'accusent pas la montre, et la reprise est dite.
    for (const [du, au] of [[4, 8], [3, 7], [2, 6]]) for (let v = du; v <= au; v++) {
      const c = await contexte([objectif(45), ...absence(du - v, au - v)], { available_days: [wd(5 - v), wd(6 - v)], days_per_week: 2 }, -400, Array.from({ length: 12 }, (_, i) => [q(-1 - v - 7 * i), q(-2 - v - 7 * i)]).flat());
      assert.ok(muet(c), `J${du}-J${au} lu à J${v} : ${c.readiness.reasons}`);
      if (du === 4 && v === au) assert.ok(c.readiness.reasons.some((x) => /après 9 jours sans courir/.test(x)), c.readiness.reasons.join());
    }
    // Un seul jour libre au retour : une petite sortie, pas une semaine vide sous « tu reprendras par des footings ».
    const seul = await contexte([objectif(45), ...absence(0, 4)], { available_days: [wd(0), wd(3), wd(6)], days_per_week: 3 }, -400, Array.from({ length: 12 }, (_, i) => [q(-1 - 7 * i), q(-4 - 7 * i), q(-8 - 7 * i)]).flat().map((x) => ({ ...x, distance_km: 7, duration_seconds: 2300 })));
    assert.ok(seul.weekPlan.repriseArret); assert.deepEqual(sorties(plan(seul)).map((d) => [d.date, d.type]), [[J(6), "Endurance"]], `${seul.volume.targetKm} km`);
    // Neuf jours bloqués un par un : la première sortie du retour n'est pas une « sortie longue ».
    const un = await contexte([objectif(45), ...bloque(-5, -4, -3, -2, -1, 0, 1, 2, 3)], { days_per_week: 7 }, -400, Array.from({ length: 80 }, (_, i) => ({ ...q(-6 - i), distance_km: 7, duration_seconds: 2100 }))); assert.ok(!plan(un).some((d) => d.type === "Sortie longue"));
  });
  await test("absence annulée ou finie : le test revient au calendrier ET les écrans le proposent", async () => {
    for (const [nom, lignes] of [["annulée avant le départ", absence(1, 10)], ["en cours, annulée", absence(0, 7)]] as [string, Ligne[]][]) {
      const t: Record<string, Ligne[]> = { profiles: [{ ...PROFIL, created_at: `${J(-3)}T08:00:00Z` }], sleep_data: nuits, hrv_data: [], performance_baselines: [], notifications: [...lignes], workouts: seances.filter((x) => x.date <= J(-1)) };
      const passe = async () => { const r = await autoCoachForUser(base(t), { userId: "u", notify: false } as never); assert.ok(r.processed, r.reason); return t.notifications.find((x) => x.type === "auto_coach_state") as Ligne; };
      assert.equal(testVmaAEviterDe({ data: [] }, { data: await passe() }), true, `${nom} : pendant`);
      t.notifications = t.notifications.filter((x) => x.type !== "jour_bloque");
      const etat = await passe(); assert.ok(t.notifications.some((x) => (x.data as Ligne).sessionType === "Test"), nom);
      assert.equal(testVmaAEviterDe({ data: [] }, { data: etat }), false, `${nom} : le test est au calendrier, l'écran le cache`); assert.ok((etat.data as Ligne).at, "le reste de l'état est gardé");
    }
  });
  await test("jours perdus en plusieurs fois, vu d'avance : ni test VMA ni sortie longue au retour", async () => {
    const s = (n: number) => ({ ...seances[0], id: `v${n}`, date: J(n), distance_km: 7, duration_seconds: 2300 });
    const t: Record<string, Ligne[]> = { profiles: [{ ...PROFIL, created_at: `${J(-3)}T08:00:00Z` }], sleep_data: nuits, hrv_data: [], performance_baselines: [], notifications: [...absence(-7, -3), ...absence(1, 3)], workouts: [s(0), s(-1), s(-2), ...seances.filter((x) => x.date <= J(-8))] };
    const r = await autoCoachForUser(base(t), { userId: "u", notify: false } as never); assert.ok(r.processed, r.reason);
    assert.ok(!t.notifications.some((x) => (x.data as Ligne | undefined)?.sessionType === "Test"), "test posé au retour");
    assert.equal(testVmaAttendLAbsence([1, 2, 3].map(J), [J(0)], JOUR, [-7, -6, -5, -4, -3, 1, 2, 3].map(J)), true); assert.equal(testVmaAttendLAbsence([1, 2, 3].map(J), [J(0)], JOUR, [1, 2, 3].map(J)), false);
    const a = await contexte([objectif(40), ...absence(-9, -5), ...absence(1, 4)], {}, -10, [s(-4), s(-3), s(-1), s(0)]); assert.equal(a.weekPlan.qualiteAvant, 5);
    const force = (qualiteAvant?: number) => buildWeekPlan({ ...a, availability: { ...a.availability, courir: [new Date(`${J(5)}T12:00:00Z`).getUTCDay()], longue: new Date(`${J(5)}T12:00:00Z`).getUTCDay() }, volume: { ...a.volume, longRunKm: 12, longueLoin: undefined }, weekPlan: { ...a.weekPlan, qualiteAvant } }, new Date(`${JOUR}T12:00:00Z`)).filter((d) => d.type === "Sortie longue" && d.date >= J(5)).length;
    assert.equal(force(5), 0); assert.equal(force(), 1, "témoin : sans la borne, la sortie longue tombe au retour"); assert.ok(!plan(a).some((d) => d.type === "Sortie longue" && d.date >= J(5)));
    for (const days_per_week of [3, 4, 5]) { const c = await contexte([objectif(60), ...absence(-9, -5), ...absence(-3, -1)], { days_per_week }, -10, [s(-4)]); assert.equal(c.volume.longRunKm, 0); assert.ok(!plan(c).some((d) => d.type === "Sortie longue"), `${days_per_week} sorties`); }
    // La règle vue d'avance compte les jours SANS COURIR, comme celle du jour même (visa du 22/12/2026).
    const wd = (n: number) => new Date(`${J(n)}T12:00:00Z`).getUTCDay(), sansAuj = { available_days: [0, 1, 2, 3, 4, 5, 6].filter((d) => d !== wd(0)) };
    for (const [nom, lignes, der, rang, profil] of [["deux absences et un jour indisponible", [...absence(-4, -1), ...absence(1, 1)], -5, 2, sansAuj], ["couru hier, cinq jours dès demain", absence(1, 5), -1, 6, sansAuj],
      ["la même, jours bloqués un par un", bloque(1, 2, 3, 4, 5), -1, 6, sansAuj], ["repos puis quatre jours", absence(1, 4), -3, 5, sansAuj], ["absent aujourd'hui, puis une seconde absence", [...absence(-1, 0), ...absence(2, 5)], -2, 6, {}]] as [string, Ligne[], number, number, Record<string, unknown>][]) {
      const c = await contexte([objectif(40), ...lignes], profil, der - 1, [s(der)]), p = plan(c); assert.equal((c.avantDepart?.apres ?? c).weekPlan.qualiteAvant, rang, nom);
      assert.ok(!p.some((d) => d.date >= J(rang) && (d.type === "Sortie longue" || dures([d]).length)), `${nom} : ${p.map((d) => `${d.date} ${d.type}`)}`);
    }
    const rien = (bloques: number[], courus: number[], dispo: number[] | null) => assert.equal(retourAMenager({ aujourdhui: JOUR, bloques: bloques.map(J), absents: bloques.map(J), courus: courus.map(J), dispo }), undefined, `${bloques}`);
    rien([1, 2, 3, 4, 5], [-1], null); rien([], [-5], [wd(6)]); rien([2], [-1], [wd(6)]); rien([1, 2, 3], [0], null);
    const un = await contexte([objectif(40), ...bloque(-8, -7, -6, -5, -4, -3, -2, -1)], {}, -9); assert.ok(muet(un), `huit jours bloqués un par un, retour aujourd'hui : ${un.readiness.reasons}`);
  });
  await test("jours perdus en plusieurs fois : rien de dur avant une sortie facile au retour, et c'est dit", async () => {
    const sortie = (n: number) => ({ ...seances[0], id: `x${n}`, date: J(n), distance_km: 7, duration_seconds: 2300 });
    const cas: [string, Ligne[], number, Ligne[]][] = [["ski de huit jours, une sortie au quatrième, retour aujourd'hui", absence(-8, -1), -9, [sortie(-5)]], ["la même, retour demain", absence(-7, 0), -8, [sortie(-4)]],
      ["cinq jours, deux sorties, quatre jours", [...absence(-11, -7), ...absence(-4, -1)], -12, [sortie(-6), sortie(-5)]]];
    for (const [nom, lignes, depuis, courus] of cas) {
      const c = await contexte([objectif(40), ...lignes], {}, depuis, courus), p = plan(c);
      assert.equal(dures(p).length, 0, `${nom} : ${dures(p).map((d) => `${d.type} ${d.date}`)}`); assert.ok(sorties(p).length, nom); assert.notEqual(sorties(p)[0].type, "Sortie longue", nom);
      assert.ok(c.readiness.reasons.some((x) => /sans séance dure tant que tu n'as pas refait une sortie facile/.test(x)), `${nom} : ${c.readiness.reasons}`); assert.ok(muet(c), nom);
    }
    // La première sortie faite, la règle s'éteint.
    const apres = await contexte([objectif(40), ...absence(-8, -1)], {}, -9, [sortie(-5), sortie(0)]); assert.ok(dures(plan(apres)).length > 0, "la qualité ne revient pas après la première sortie");
    // Vu d'avance : cinq jours perdus, deux sorties, et trois jours qui commencent demain.
    const avant = await contexte([objectif(40), ...absence(-7, -3), ...absence(1, 3)], {}, -8, [sortie(-2), sortie(-1), sortie(0)]), pa = plan(avant);
    assert.equal(avant.weekPlan.qualiteAvant, 4); assert.ok(dures(pa).every((d) => d.date < J(1)), dures(pa).map((d) => `${d.type} ${d.date}`).join());
    const borne = (qualiteAvant?: number) => dures(buildWeekPlan({ ...avant, volume: { ...avant.volume, longRunKm: 0 }, weekPlan: { ...avant.weekPlan, qualiteDes: 1, qualiteAvant } }, new Date(`${JOUR}T12:00:00Z`))).length;
    assert.equal(borne(4), 0); assert.ok(borne() > 0, "témoin : sans la borne, une séance dure tombe au retour");
    assert.equal(perdusSansSortieDepuis([1, 2, 3, 4, 5].map((n) => J(-n)), [], JOUR), false, "cinq jours suffisent"); assert.equal(perdusSansSortieDepuis([16, 17, 18, 19, 20, 21].map((n) => J(-n)), [], JOUR), false, "trop vieux");
  });
  await test("au retour : pas de sortie longue en première sortie, ni plus longue que la semaine, et le bon jour lu", async () => {
    for (let k = -6; k >= -8; k--) for (const n of [7, 8]) {
      const c = await contexte([objectif(40), ...absence(k, k + n - 1)], {}, k - 1), p = plan(c);
      if (sorties(p).length) assert.notEqual(sorties(p)[0].type, "Sortie longue", `départ J${k}, ${n} jours`); assert.ok(!p.some((d) => d.type === "Sortie longue"), `départ J${k}, ${n} jours`);
    }
    for (let k = 2; k <= 6; k++) { const c = await contexte([objectif(40), ...absence(0, k - 1, "deplacement")]); assert.ok(c.volume.longRunKm <= Math.max(4, c.volume.targetKm), `${k} jours : longue ${c.volume.longRunKm} km pour ${c.volume.targetKm} visés`); assert.ok(c.macroPlan[0].longRunKm <= c.macroPlan[0].volumeKm); }
    const seul = await contexte([objectif(40), ...bloque(0, 1, 2, 4, 5, 6)]); assert.ok(seul.volume.longRunKm > 0 && seul.volume.longRunKm <= seul.volume.targetKm, `un seul jour libre : longue ${seul.volume.longRunKm} km pour ${seul.volume.targetKm} visés`);
    // Huit kilomètres chaque jour : 30 % de la semaine de reprise dépassent sa sortie habituelle, seule la règle du retour retire la longue.
    const quotidien = Array.from({ length: 80 }, (_, i) => ({ ...seances[0], id: `q${i}`, date: J(-8 - i), distance_km: 8, duration_seconds: 2400 })).filter((x) => x.date < J(-7));
    const q = await contexte([objectif(40), ...absence(-7, -1)], { days_per_week: 7 }, -400, quotidien); assert.equal(q.weekPlan.repriseArret, "sans-qualite"); assert.equal(q.volume.longRunKm, 0);
    assert.ok((await contexte([objectif(40)], { days_per_week: 7 }, -400, quotidien)).volume.longRunKm > 0, "témoin : sans absence déclarée, elle est au plan");
    // Cinq jours d'absence, retour un jour où il ne court jamais : l'arrêt se lit au jour où il recourra, le sixième.
    const wd = (d: string) => new Date(`${d}T12:00:00Z`).getUTCDay(), c = await contexte([objectif(40), ...absence(-4, 0)], { available_days: [0, 1, 2, 3, 4, 5, 6].filter((d) => d !== wd(J(1))) }, -5);
    assert.equal(dures(plan(c)).length, 0); assert.equal(c.weekPlan.repriseArret, "sans-qualite");
  });
  await test("l'aperçu compte comme le coach : absences finies, jours seuls, dernière sortie", () => {
    const e = (du: string, au: string, o: { abs?: { du: string; au: string }[]; courus?: string[] } = {}) => effetAbsence({ du, au }, null, o.abs ?? [], { aujourdhui: "2027-01-20", courus: o.courus ?? ["2027-01-19"], absents: (o.abs ?? []).flatMap((a) => Array.from({ length: 40 }, (_, i) => decaleJour(a.du, i)).filter((d) => d <= a.au)) });
    assert.deepEqual([e("2027-01-20", "2027-01-23").jours, e("2027-01-20", "2027-01-23").repriseJusquAu], [4, null]);
    const repos = e("2027-01-20", "2027-01-23", { courus: ["2027-01-16"] }); assert.equal(repos.jours, 7); assert.ok(repos.repriseJusquAu, "trois jours de repos puis quatre d'absence font sept jours");
    assert.equal(e("2027-01-20", "2027-01-23", { courus: ["2027-01-14"], abs: [{ du: "2027-01-15", au: "2027-01-19" }] }).jours, 9);
    assert.equal(e("2027-01-20", "2027-01-23", { courus: ["2027-01-13", "2027-01-19"], abs: [{ du: "2027-01-14", au: "2027-01-18" }] }).nuance, "facile");
    assert.equal(e("2027-01-26", "2027-01-30").nuance, "avant"); assert.equal(e("2027-01-26", "2027-01-26").nuance, null); assert.equal(e("2027-01-26", "2027-02-02").nuance, null);
    assert.equal(dateAbsence("2027-02-01", "fr", "2026-12-22"), "1er février 2027"); assert.equal(dateAbsence("2027-02-01", "fr", "2027-01-20"), "1er février"); assert.equal(dateAbsence("2027-02-11", "fr", "2027-01-20"), "11 février");
    for (const t of Object.values(ABSENCE_T)) { assert.doesNotMatch(t.periode("X", null), /null/); assert.equal(new Set([t.court(4, "R", null), t.court(4, "R", "avant"), t.court(4, "R", "facile")]).size, 3); }
  });
  await test("l'écran et le coach lisent le même arrêt, et un jour bloqué ne coupe pas la semaine d'un coureur du week-end", async () => {
    const wd = (n: number) => new Date(`${J(n)}T12:00:00Z`).getUTCDay(), autres = (...n: number[]) => [0, 1, 2, 3, 4, 5, 6].filter((d) => !n.some((k) => wd(k) === d));
    for (const [nom, du, au, depuis, dispo] of [["5 jours, retour indisponible", -2, 2, -3, autres(3)], ["5 jours", -2, 2, -3, null], ["5 jours, retour et lendemain indisponibles", -1, 3, -2, autres(4, 5)], ["4 jours, retour indisponible", 0, 3, -1, autres(4)], ["8 jours", -2, 5, -3, null], ["départ après du repos", 0, 3, -4, null], ["finie hier, aujourd'hui indisponible", -5, -1, -6, autres(0)]] as [string, number, number, number, number[] | null][]) {
      const c = await contexte([objectif(40), ...absence(du, au)], dispo ? { available_days: dispo } : {}, depuis);
      const e = effetAbsence({ du: J(du), au: J(au) }, null, [], { aujourdhui: JOUR, courus: seances.map((x) => String(x.date)).filter((d) => d <= J(depuis)), absents: [], dispo });
      assert.equal(!!e.repriseJusquAu, !!c.weekPlan.repriseArret, `${nom} : l'écran dit ${e.repriseJusquAu}, le coach ${c.weekPlan.repriseArret}`);
      const dit = c.readiness.reasons.join().match(/après (\d+) jours sans courir/)?.[1]; if (dit) { assert.equal(e.jours, Number(dit), nom); const derniere = seances.map((x) => String(x.date)).filter((d) => d <= J(depuis)).sort().at(-1)!; assert.equal(decaleJour(derniere, Number(dit)), J(au), `${nom} : jours comptés jusqu'à la date annoncée`); }
    }
    // (Un retour au-delà des sept jours du plan n'y change encore rien : l'écran l'annonce, le coach l'applique le jour venu.)
    // Un seul jour bloqué ou déclaré : le plan ne perd que ce jour (relecture du 22/12/2026).
    for (const jours of [[4, 6], [2, 6], [6]]) for (const lignes of [bloque(0), absence(0, 0), absence(-1, -1)]) for (const depuis of [-3, -5]) {
      const profil = { available_days: jours.map((k) => (wd(0) + k) % 7), days_per_week: jours.length };
      const sans = await contexte([objectif(40)], profil, depuis), avec = await contexte([objectif(40), ...lignes], profil, depuis);
      if (!sans.weekPlan.repriseArret && depuis > -5) assert.ok(!avec.weekPlan.repriseArret, `${jours} depuis ${depuis} : ${avec.readiness.reasons}`);
      assert.ok(!/montre ne synchronise/.test(avec.readiness.reasons.join()) || /montre ne synchronise/.test(sans.readiness.reasons.join()), `${jours} depuis ${depuis} : ${avec.readiness.reasons}`);
    }
    assert.equal(jourDeRecourse("2027-01-08", ["2027-01-05", "2027-01-06", "2027-01-07"], ["2027-01-04"], [6]), null); assert.equal(jourDeRecourse("2027-01-08", ["2027-01-03", "2027-01-04", "2027-01-05", "2027-01-06", "2027-01-07"], ["2027-01-02"], [6]), "2027-01-09");
    const vu = (courus: string[] | null) => ({ aujourdhui: "2026-12-22", courus, absents: [] });
    assert.equal(effetAbsence({ du: "2026-12-23", au: "2026-12-24" }, null, [], vu(["2026-12-12"])).nuance, "avant", "déjà à l'arrêt, départ demain"); assert.equal(effetAbsence({ du: "2026-12-23", au: "2026-12-24" }, null, [], vu(["2026-12-21"])).nuance, null);
    assert.equal(effetAbsence({ du: "2027-01-23", au: "2027-01-24" }, null, [], vu(["2026-12-12"])).nuance, null, "dans un mois, rien à dire");
    assert.equal(effetAbsence({ du: "2026-12-23", au: "2026-12-31" }, null, [], vu([])).repriseJusquAu, null, "aucune sortie connue : pas de reprise promise"); assert.ok(effetAbsence({ du: "2026-12-23", au: "2026-12-31" }, null, [], vu(null)).repriseJusquAu);
    assert.equal(effetAbsence({ du: "2026-12-26", au: "2027-01-02" }, { nom: "T", date: "2027-01-05" }, [{ du: "2027-01-03", au: "2027-01-08" }], vu(["2026-12-21"])).course?.etat, "pendant");
  });
  await test("motifs : un seul jour, et le jour du retour n'est pas promis comme un jour de séance", async () => {
    for (const l of ["fr", "en", "de", "es", "pt"] as const) {
      const un = (await contexte(absence(2, 2))).readiness.reasonsAll.map((x) => (x as Record<string, string>)[l] ?? "").join("\n"); assert.doesNotMatch(un, /null/); assert.equal(un.split(dateAbsence(J(2), l, JOUR)).length, 2, `${l} : la date est dite deux fois\n${un}`);
    }
    const seuls = await contexte([objectif(40), ...bloque(-3, -2, -1, 0, 1, 2, 3)], {}, -4); assert.ok(muet(seuls), seuls.readiness.reasons.join()); assert.ok(seuls.readiness.reasons.some((x) => /^absence jusqu'au .* après 7 jours sans courir/.test(x)), seuls.readiness.reasons.join());
    const c = await contexte(absence(-1, 1, "deplacement"), {}, -2); assert.ok(c.readiness.reasons.some((x) => /tu es de retour le/.test(x))); assert.ok(!c.readiness.reasons.some((x) => /séances reprennent/.test(x)));
  });
  await test("écran : mêmes entrées que le coach, toute course signalée, refus dit avant le clic, relecture après un conflit", () => {
    const v = code("src/components/training/CalendarView.tsx"), a = code("src/components/training/Absences.tsx"), p = code("src/app/dashboard/calendrier/page.tsx"), r = code("src/app/api/calendar-entry/route.ts");
    assert.match(v, /toutes: toutesAbsences, joursSeuls: bloques\.filter\(\(b\) => !b\.absence\)[^}]*courus: joursCourus, dispo: joursDispo \}/); assert.match(a, /c && c\.etat !== "pendant" && \(/); assert.match(p, /courusRes\.error \? null :/); assert.match(p, /available_days/); assert.match(v, /if \(bloquesLus !== bloquesProp\) \{ setBloquesLus\(bloquesProp\); setBloques\(bloquesProp\); \}/); assert.match(v, /bloques: bloquesProp = AUCUN_BLOQUE/);
    assert.equal(v.match(/vu=\{vuParLeCoach\}/g)?.length, 2); assert.equal(v.match(/setAbsenceDu\(null\); boutonAbsenceRef\.current\?\.focus\(/g)?.length, 2, "le focus se perd à la fermeture ou à l'enregistrement"); assert.match(v, /onConflit=\{\(\) => router\.refresh\(\)\}/); assert.match(p, /joursCourus=\{joursCourus\}/); assert.match(p, /if \(courusRes\.error\) console\.error/);
    assert.match(a, /const pendant = courses\.filter\(\(c\) => c\.date >= du && c\.date <= au\)/); assert.match(a, /const chevauche = [^;]*a\.du <= lue\.au && a\.au >= lue\.du/); assert.match(a, /r\.status === 409\) onConflit\(\)/); assert.match(a, /\} catch \{[^}]*onConflit\(\); \}/);
    assert.match(r, /await req\.json\(\)\.catch\(\(\) => null\) \?\? \{\}/); assert.match(r, /try \{ tz = decodeURIComponent\(brut\); \} catch/); assert.equal(r.match(/await jourDuCoureur\(\)/g)?.length, 3);
    assert.doesNotMatch(p.slice(p.indexOf('from("workouts")'), p.indexOf('from("workouts")') + 160), /\.gte\(/, "la dernière sortie se lit sans borne basse, comme le coach");
    assert.match(r, /if \(jourLibere && \(bloque as [^\n]*\)\.data\?\.absence\) return NextResponse\.json\(\{ error: "Ce jour fait partie/); assert.ok(r.indexOf("Ce jour fait partie d'une absence.") > 0 && r.indexOf("Ce jour fait partie d'une absence.") < r.indexOf("const { error: eDebloque }"), "le refus vient après la suppression");
  });
  await test("route et écran : formules payantes, un seul insert, erreurs lues, plan rebâti", () => {
    const r = code("src/app/api/calendar-entry/route.ts"), a = r.slice(r.indexOf('b.kind === "absence"'), r.indexOf('b.kind === "race"'));
    assert.equal((r.match(/await req\.json\(\)/g) ?? []).length, 2); assert.doesNotMatch(r, /await req\.json\(\)(?!\.catch\(\(\) => null\) \?\? \{\})/, "un corps vide ou illisible fait planter la route au lieu d'un 400");
    assert.match(a, /exigeAcces\(admin, user\.id, "plan"\);\s*if \(refus\) return refus\.reponse/); assert.match(a, /lireAbsence\(/); assert.match(a, /if \(eDeja\) return echec/); assert.match(a, /"absence_chevauche"/);
    assert.equal(a.match(/\.insert\(/g)?.length, 1); assert.match(a, /if \(eAbsence\) return echec/); assert.match(a, /replanifierApresAction\(/);
    const d = r.slice(r.indexOf("export async function DELETE")); assert.match(d, /\.eq\("user_id", user\.id\)\.eq\("type", TYPE_JOUR_BLOQUE\)\.eq\("data->>absence", absence\)\.gte\("data->>date", auj\)/); assert.match(d, /if \(eAnnule\)/); assert.doesNotMatch(d, /exigeAcces/);
    assert.match(code("src/app/dashboard/calendrier/page.tsx"), /absencesOuvertes=\{profilPeut\([^}]*"plan"\)\}/);
    const v = code("src/components/training/CalendarView.tsx"); assert.match(v, /<FormAbsence [^>]*ouvert=\{absencesOuvertes\}/); assert.match(v, /<BandeauAbsences [^>]*onAnnuler=\{annulerAbsence\}/);
    assert.match(code("src/components/training/Absences.tsx"), /kind: "absence", au \}/);
    // La raison est confidentielle (Cyprien, 22/12/2026) : ni demandée, ni envoyée, ni enregistrée.
    for (const f of ["src/components/training/Absences.tsx", "src/components/training/absencesI18n.ts", "src/lib/coach/absences.ts"]) assert.doesNotMatch(code(f), /motif|pourquoi/i, f);
    assert.doesNotMatch(code("src/app/api/calendar-entry/route.ts"), /motif/i);
  });

  await test("ce que le coureur lit est ce que la semaine porte", () => {
    const e = "Fraîcheur vert (TSB 2, ratio 0,9) → 1 séance de qualité cette semaine.";
    assert.equal(effetPose(e, 0), "Fraîcheur vert (TSB 2, ratio 0,9) → pas de séance de qualité dans les 7 jours qui viennent."); assert.equal(effetPose(e, 1), e);
    assert.match(effetPose(e.replace("1 séance", "2 séances"), 1), /→ 1 séance de qualité dans les 7 jours/); assert.equal(effetPose("→ aucune séance de qualité cette semaine.", 0), "→ aucune séance de qualité cette semaine.");
    assert.equal(code("src/lib/ai/autoCoach.ts").match(/effect: effetPose\(ctx\.lastSession\.effect, duresPosees\)/g)?.length, 2, "l'écran ET l'e-mail");
    const f = "Échauffement 8 min progressif FC Z1→Z2 → Corps : ~5 km (environ 24 min) en Z2 → Retour au calme 6 min FC Z1.";
    assert.deepEqual(minutesAutour(f), { warm: 8, cool: 6 }); assert.match(extractBody(f), /^~5 km/); assert.deepEqual(minutesAutour("30 min de footing facile"), { warm: null, cool: null });
    // Relecture : la durée d'une récup ou d'un bloc n'est pas celle de l'échauffement.
    for (const t of ["Échauffement 2 km puis 8×400 m, récup 1 min 30, retour au calme 2 km", "Échauffement + 6×800 m à 3'40/km (récup 2 min) + retour au calme", "Échauffement 15 à 20 min → Course"]) assert.deepEqual(minutesAutour(t), { warm: null, cool: null }, t);
    assert.deepEqual(minutesAutour("20 min d'échauffement, puis 3×10 min au seuil, récup 2 min, 10 min de retour au calme"), { warm: 20, cool: 10 });
    for (const l of ["fr", "en", "de", "es", "pt"] as const) assert.deepEqual(minutesAutour(PLAN_T[l].veloLongDetail(9, "1h30", 7, "")), { warm: 9, cool: 7 }, l); // le retour au calme du vélo suit le réglage (23/12/2026)
    assert.deepEqual(minutesAutour("Warm-up 9 min building HR Z1→Z2 → Main set: ~6 km → Cool-down 7 min HR Z1."), { warm: 9, cool: 7 });
    assert.deepEqual(minutesAutour("Aufwärmen 9 min → Hauptteil: 5 km → Auslaufen 7 min"), { warm: 9, cool: 7 }); assert.deepEqual(minutesAutour("Calentamiento 9 min → x → Vuelta a la calma 7 min"), { warm: 9, cool: 7 }); assert.deepEqual(minutesAutour("Aquecimento 9 min → x → Retorno à calma 7 min"), { warm: 9, cool: 7 });
    const v = code("src/components/training/CalendarView.tsx"); assert.match(v, /min: autour\?\.warm \?\? warmupMin/); assert.match(v, /min: autour\?\.cool \?\? cooldownMin/);
    assert.match(v, /const aFaire = sessions\.filter\(\(s\) => categoryOf\(s\.type\) !== "rest"\);/); assert.equal(v.match(/Count = aFaire\.filter\(/g)?.length, 2, "un repos compté comme une séance"); assert.match(v, /cats\.filter\(\(c\) => c !== "rest"\)\.length/); assert.match(v, /pasEncore \? "cal\.week\.pasEncore" : "cal\.week\.rest"/); assert.match(v, /semainePasEcrite\(count, fmtKey\(week\[6\]\), dernierJourPose\)/);
    assert.equal(semainePasEcrite(0, "2027-04-04", "2027-03-29"), true, "un seul jour écrit, en repos : les six autres ne sont pas libres"); assert.equal(semainePasEcrite(0, "2027-04-04", "2027-04-04"), false, "écrite jusqu'au dimanche, sans séance : vraiment libre");
    assert.equal(semainePasEcrite(2, "2027-04-04", "2027-03-29"), false); assert.equal(semainePasEcrite(0, "2027-04-04", null), false);
  });

  await test("journée gelée : la séance dure affichée aujourd'hui n'est pas niée par la phrase du coach", async () => {
    // Relecture du 23/12/2026 : du vélo ce matin gèle le jour, la VMA d'aujourd'hui reste au calendrier, départ demain.
    const joue = async (type: string, tags: string[] = []) => {
      const t: Record<string, Ligne[]> = { profiles: [{ ...PROFIL, created_at: `${J(-3)}T08:00:00Z` }], sleep_data: nuits, hrv_data: [], performance_baselines: [{ user_id: "u", vma_kmh: 17, tested_at: J(-20) }],
        notifications: [objectif(40), ...absence(1, 8), { user_id: "u", type: "coach_session", title: type, body: "x", read: true, data: { date: JOUR, sessionType: type, tags } }],
        workouts: [{ ...seances[0], id: "velo", date: JOUR, type: "cycling", sport: "cycling", distance_km: 12, duration_seconds: 1800, avg_hr: 105, tss: 10 }, ...seances.filter((x) => x.date <= J(-1))] };
      const r = await autoCoachForUser(base(t), { userId: "u", notify: false } as never); assert.ok(r.processed, r.reason);
      const etat = t.notifications.find((x) => x.type === "auto_coach_state")!.data as { lastSession?: { effect?: string }; dayZeroFrozen?: boolean };
      assert.equal(etat.dayZeroFrozen, true); poses = (etat as { plannedQuality?: string[] }).plannedQuality ?? null; longue = (etat as { longRunKm?: number }).longRunKm ?? null; return String(etat.lastSession?.effect);
    };
    let poses: string[] | null = null, longue: number | null = null;
    assert.match(await joue("Endurance"), /→ pas de séance de qualité dans les 7 jours/, "témoin : aucune séance dure, ni aujourd'hui ni ensuite"); assert.deepEqual(poses, [], "la ligne « Qualité prévue » annonce une séance que la semaine ne porte pas");
    assert.doesNotMatch(await joue("VMA"), /pas de séance de qualité/); assert.deepEqual(poses, ["VMA"], "la séance dure du jour gelé manque à la ligne « Qualité prévue »");
    // Un test VMA posé aujourd'hui est un effort maximal : la phrase ne le nie pas, sans en faire une « séance de qualité ».
    assert.doesNotMatch(await joue("Test"), /pas de séance de qualité/); assert.deepEqual(poses, ["Test"]);
    // Avec les étiquettes que le vrai test porte (« Qualité ») : même lecture.
    assert.doesNotMatch(await joue("Test", [...TEST_VMA_REFAIT.fr.tags]), /pas de séance de qualité/); assert.deepEqual(poses, ["Test"]); assert.ok(TEST_VMA_REFAIT.fr.tags.includes("Qualité"));
    // La sortie longue courue le jour gelé : annoncée, avec la distance écrite au calendrier. Sans elle, rien n'est annoncé.
    await joue("Sortie longue", ["Sortie longue", "19 km"]); assert.equal(longue, 19, "la sortie longue du jour gelé n'est pas lue sur la séance écrite");
    await joue("Endurance"); assert.equal(longue, 0, "une sortie longue est annoncée alors que le calendrier n'en porte pas");
  });
  await test("la ligne « Qualité prévue » dit ce que le calendrier porte, jamais la feuille de route", async () => {
    // Sans jour bloqué ni absence : avant, la feuille de route était recopiée telle quelle (23/12/2026).
    let vus = 0, avecDure = 0, avecLongue = 0, sansLongue = 0;
    for (const depuis of [-1, -2, -4]) for (const n of [3, 4, 5]) {
      const t: Record<string, Ligne[]> = { profiles: [{ ...PROFIL, days_per_week: n, created_at: `${J(-3)}T08:00:00Z` }], sleep_data: nuits, hrv_data: [], performance_baselines: [{ user_id: "u", vma_kmh: 17, tested_at: J(-20) }],
        notifications: [objectif(40)], workouts: seances.filter((x) => x.date <= J(depuis)) };
      const r = await autoCoachForUser(base(t), { userId: "u", notify: false } as never); assert.ok(r.processed, r.reason);
      const etat = t.notifications.find((x) => x.type === "auto_coach_state")!.data as { plannedQuality?: string[] };
      const ecrites = t.notifications.filter((x) => x.type === "coach_session").map((x) => x.data as { date: string; sessionType: string }).filter((d) => d.date >= JOUR && /^(VMA|Seuil|Spécifique|Côtes)$/.test(d.sessionType)).sort((a, b) => a.date.localeCompare(b.date));
      assert.deepEqual(etat.plannedQuality, [...new Map(ecrites.map((d) => [d.date, d.sessionType])).values()], `${n} sorties, dernière séance à J${depuis}`); vus++; if (ecrites.length) avecDure++;
      const longue = t.notifications.some((x) => x.type === "coach_session" && (x.data as { date: string; sessionType: string }).date >= JOUR && (x.data as { sessionType: string }).sessionType === "Sortie longue");
      assert.equal(Boolean((etat as { longRunKm?: number }).longRunKm), longue, `${n} sorties, J${depuis} : sortie longue annoncée ${longue ? "absente" : "sans sortie longue au calendrier"}`); if (longue) avecLongue++; else sansLongue++;
    }
    assert.ok(vus === 9 && avecDure > 0 && avecLongue > 0, `le test ne prouve rien : ${avecDure} plan(s) avec séance dure, ${avecLongue} avec sortie longue`);
    // Semaine de course : aucune sortie longue au calendrier, donc aucune annoncée (avant : « sortie longue ~4 km »).
    for (const dans of [2, 3, 5]) {
      const t: Record<string, Ligne[]> = { profiles: [{ ...PROFIL, days_per_week: 3, created_at: `${J(-3)}T08:00:00Z` }], sleep_data: nuits, hrv_data: [], performance_baselines: [{ user_id: "u", vma_kmh: 17, tested_at: J(-20) }],
        notifications: [objectif(dans)], workouts: seances.filter((x) => x.date <= J(-1)) };
      const r = await autoCoachForUser(base(t), { userId: "u", notify: false } as never); assert.ok(r.processed, r.reason);
      const etat = t.notifications.find((x) => x.type === "auto_coach_state")!.data as { longRunKm?: number };
      const longue = t.notifications.some((x) => x.type === "coach_session" && (x.data as { date: string }).date >= JOUR && (x.data as { sessionType: string }).sessionType === "Sortie longue");
      assert.equal(Boolean(etat.longRunKm), longue, `course dans ${dans} j`); if (!longue) sansLongue++;
    }
    assert.ok(sansLongue > 0, "aucune semaine sans sortie longue : le test ne prouve rien");
    assert.deepEqual(qualitesPosees([{ date: "2027-03-18", sessionType: "Seuil" }, { date: "2027-03-16", sessionType: "VMA" }, { date: "2027-03-18", sessionType: "Seuil" }, { date: "2027-03-17", sessionType: "Endurance" }, { date: "2027-03-19", sessionType: "Sortie longue", tags: ["Spécifique"] }]), ["VMA", "Seuil"], "dans l'ordre, un double seuil une fois, jamais la sortie longue");
    const v = code("src/components/training/CalendarView.tsx");
    assert.match(v, /quality\.map\(\(q\) => libelleType\(q, lang as Lang\)\)\.join\(" \+ "\)/, "les types de séance s'affichent en français dans les autres langues");
    assert.match(v, /!noQuality && !easedQuality && \(quality\.length > 0 \|\| Boolean\(state\.targetKm\) \|\| Boolean\(state\.longRunKm\)\)/, "sans séance dure, le volume et la sortie longue ne sont plus dits");
  });
  await test("veille de course, récupération, marche-course : la durée écrite est celle de toute la séance, par tous les temps", () => {
    const LANGUES = ["fr", "en", "de", "es", "pt"] as const;
    // Ce que l'écran décide pour une séance : `true` = le texte seul, `false` = encadré d'un échauffement et d'un retour au calme.
    const seul = (type: string, d: string) => corpsDitSonEchauffement(extractBody(d)) || dureeEntiere(type, d);
    for (const l of LANGUES) {
      const P = PLAN_T[l], T = P as unknown as Record<string, unknown>;
      const blocs: [string, string][] = [
        ...["veilleDetail", "veilleDetailSansLignes", "avantVeilleDetail", "avantVeilleDetailSansAllure", "recupCourseDetail"].map((k): [string, string] => ["Récup", String(T[k])]),
        ["Marche/course", P.mcAlternance(8, 1, 2)], ["Marche/course", P.mcContinu(20)], ["Vélo", P.sansImpactDetail("45 min")],
      ];
      const encadrees: [string, string][] = [
        ["Récup", P.recupDetail(8, 6)], ["Vélo", P.veloLongDetail(9, "1h30", 7, "")],
        ["Endurance", "30 min de footing facile"], ["Seuil", "3×8 min à 4'10/km, récup 2 min"],
      ];
      for (const [type, d] of blocs) { assert.ok(d.length > 20 && !/undefined/.test(d), `${l} ${type} : gabarit absent`); assert.equal(seul(type, d), true, `${l} ${type} : ${d.slice(0, 40)}`); }
      for (const [type, d] of encadrees) assert.equal(seul(type, d), false, `${l} ${type} : ${d.slice(0, 40)}`);
      // Le thermomètre et le vent ne changent ni le mode d'affichage ni les minutes lues : ce sont des notes SOUS la séance.
      for (const temp of [-8, -3, 0, 3, 4, 22, 27, 33]) for (const vent of [0, 45]) {
        const note = `\n\n${[heatAdvice(temp, 80, l).note, vent ? windAdvice(vent, l).note : ""].filter(Boolean).join("\n")}`;
        assert.match(note, /°C/);
        for (const [type, d] of [...blocs, ...encadrees]) {
          assert.equal(seul(type, d + note), seul(type, d), `${l} ${temp} °C ${type} : ${d.slice(0, 40)}`);
          assert.deepEqual(minutesAutour(d + note), minutesAutour(d), `${l} ${temp} °C minutes : ${d.slice(0, 40)}`);
          assert.equal(sansNoteMeteo(d + note).includes("°C"), false, `${l} ${temp} °C : la note de température reste`);
        }
      }
    }
    assert.equal(sansNoteMeteo("~5 km en Z2\n\n⚠️ Version ALLÉGÉE aujourd'hui."), "~5 km en Z2\n\n⚠️ Version ALLÉGÉE aujourd'hui.", "seule la météo est retirée");
    // Le texte seul garde ses retours à la ligne : la note de météo reste sous la séance, pas collée à sa dernière phrase.
    assert.match(code("src/components/training/CalendarView.tsx"), /<p className="[^"]*whitespace-pre-line[^"]*">\{plainSingle\}<\/p>/);
    // La montre, elle, n'ajoute rien autour : la veille tient dans ses 20 min, la marche-course commence par sa marche.
    const F = PLAN_T.fr, montre = (type: string, d: string, min: number) => String(stepsForType(type, min, 15, null, 15, 10, null, d));
    const minutes = (e: string) => [...e.matchAll(/^- (\d+)m /gm)].reduce((n, m) => n + Number(m[1]), 0);
    assert.doesNotMatch(montre("Récup", F.veilleDetail, 20), /Échauffement|Retour au calme/); assert.ok(minutes(montre("Récup", F.veilleDetail, 20)) <= 20);
    assert.doesNotMatch(montre("Récup", F.avantVeilleDetail, 30), /Échauffement|Retour au calme/); assert.equal(minutes(montre("Récup", F.avantVeilleDetail, 30)), 30);
    assert.doesNotMatch(montre("Marche/course", F.mcAlternance(8, 1, 2), 34), /Échauffement|Retour au calme/); assert.match(montre("Marche/course", F.mcAlternance(8, 1, 2), 34), /^- 5m Z1 HR Marche active/);
    assert.equal(minutes(montre("Vélo", F.sansImpactDetail("45 min"), 45)), 45, "la séance sans impact : 45 min en tout, pas 45 + 25");
  });
  await test("jour de course, test VMA : le texte dit son échauffement, l'écran n'y ajoute pas celui du profil", () => {
    for (const l of ["fr", "en", "de", "es", "pt"] as const) {
      const T = PLAN_T[l] as unknown as Record<string, unknown>;
      for (const k of ["courseBDetail", "courseCDetail", "courseBDetailControle", "courseCDetailControle"]) assert.equal(corpsDitSonEchauffement(extractBody(String(T[k]))), true, `${l} ${k}`);
      assert.equal(corpsDitSonEchauffement(extractBody(PLAN_T[l].courseDetail("4'30"))), true, `${l} courseDetail`);
      // Les séances ordinaires gardent leurs trois blocs : leur corps ne parle pas d'échauffement.
      assert.equal(corpsDitSonEchauffement(extractBody(PLAN_T[l].veloLongDetail(9, "1h30", 7, ""))), false, `${l} vélo`);
      assert.equal(corpsDitSonEchauffement(extractBody(TEST_VMA_REFAIT[l].detail)), true, `${l} test VMA refait`);
    }
    assert.equal(corpsDitSonEchauffement(extractBody("Échauffement 8 min progressif FC Z1→Z2 → Corps : ~5 km (environ 24 min) en Z2 → Retour au calme 6 min FC Z1.")), false);
    assert.equal(corpsDitSonEchauffement("3×8 min à 4'10/km, récup 2 min"), false);
    assert.match(code("src/components/training/CalendarView.tsx"), /const body = extractBody\(raw\);\s*if \(corpsDitSonEchauffement\(body\) \|\| dureeEntiere\(type, raw\)\) return \{ mode: "plain", text: raw \};\s*return \{ mode: "wrapped", body \};/);
    // « mot N min » d'abord : les 2 min d'une récup ne deviennent pas le retour au calme.
    assert.deepEqual(minutesAutour("3×8 min au seuil, récup 2 min retour au calme 10 min"), { warm: null, cool: 10 }); assert.deepEqual(minutesAutour("20 min d'échauffement, puis 3×10 min au seuil, récup 2 min, 10 min de retour au calme"), { warm: 20, cool: 10 });
  });

  console.log(`\nabsences : ${passed} réussis, ${fails.length} échoués`);
  if (fails.length) process.exit(1);
})();
