/**
 * « C'ÉTAIT TA SORTIE LONGUE ? », SUR LE COACH ENTIER (28/12/2026). Deux défauts que les tests du plan seul ne pouvaient pas voir :
 *  · le test VMA du départ (« 6 min à fond ») se posait le lendemain ou le surlendemain de la sortie longue déclarée ;
 *  · une marche ou un vélo enregistré le jour même gelait la journée, et la sortie longue y restait après un « oui ».
 *
 *   npx tsx tests/longue-avancee-coach.test.ts
 */
process.env.TZ = "UTC";
import assert from "node:assert/strict";
import { test, horloge, Vraie, conclure } from "./aides/rejeu-coach";
import { autoCoachForUser } from "../src/lib/ai/autoCoach";
import { testVmaAEviter } from "../src/lib/health/testVmaAEviter";
import { decaleJour } from "../src/lib/streak/compute";

type Ligne = Record<string, unknown>;
/** Base en mémoire qui ÉCRIT aussi : le coach de bout en bout, sans montre ni réseau. */
let n = 1; // commun à toutes les bases : recréé à chaque passage, une ligne réécrite reprenait le même identifiant et ne se voyait pas
function base(t: Record<string, Ligne[]>, panne?: string) {
  return { auth: { admin: { getUserById: async () => ({ data: { user: { user_metadata: {} } }, error: null }) } }, from(nom: string) {
    t[nom] ??= []; const f: ((x: Ligne) => boolean)[] = [], tri: [string, boolean][] = []; let enPanne = false; let lim = Infinity, op = "select", charge: unknown = null; const q: Record<string, unknown> = {};
    const lire = (x: Ligne, c: string) => (c.startsWith("data->>") ? (x.data as Ligne | undefined)?.[c.slice(7)] : x[c]);
    for (const m of ["select", "not", "ilike", "or"]) q[m] = () => q;
    q.is = (c: string, v: unknown) => { f.push((x) => (lire(x, c) ?? null) === v); return q; };
    q.eq = (c: string, v: unknown) => { if ((c === "type" || c === "data->>sessionType") && v === panne) enPanne = true; f.push((x) => lire(x, c) === v || (nom !== "notifications" && lire(x, c) === undefined)); return q; };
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
    const PANNE = { data: null, error: { code: "57014", message: "panne" } };
    q.single = q.maybeSingle = async () => (enPanne ? PANNE : { data: fait()[0] ?? null, error: null });
    q.then = (ok: (v: unknown) => unknown, ko: (e: unknown) => unknown) => Promise.resolve(enPanne ? PANNE : { data: fait(), error: null }).then(ok, ko);
    return q;
  } } as never;
}

const SAM = "2026-12-26", DIM = "2026-12-27", LUN = "2026-12-28", MAR = "2026-12-29";
const course = (date: string, km: number): Ligne => ({ id: `w${date}`, user_id: "u", date, type: "easy", sport: "run", distance_km: km, duration_seconds: km * 330, avg_hr: 135, max_hr: 150, tss: km * 5, hr_zone_seconds: [km * 170, km * 150, km * 10, 0, 0] });
const oui: Ligne = { id: "o", user_id: "u", type: "longue_avancee", created_at: `${SAM}T18:00:00Z`, data: { date: SAM, longue: true, prevueLe: DIM } };
/** Dimanche long, le reste de la semaine court ; 12,3 km le samedi pour 13 le dimanche. `vma` : mesurée ou non. */
function coureur(semaine: number[], vma: boolean, notifications: Ligne[]): Record<string, Ligne[]> {
  const workouts: Ligne[] = [];
  for (let n = 1; n <= 84; n++) { const d = decaleJour(SAM, -n), km = semaine[new Vraie(`${d}T12:00:00Z`).getUTCDay()]; if (km) workouts.push(course(d, km)); }
  return { workouts, notifications: [...notifications], hrv_data: [], sleep_data: Array.from({ length: 20 }, (_, n) => ({ user_id: "u", date: decaleJour(MAR, -n), total_sleep_min: 450, sleep_score: 84 })),
    performance_baselines: vma ? [{ user_id: "u", vma_kmh: 14, tested_at: "2026-12-01" }] : [],
    profiles: [{ id: "u", preferred_language: "fr", full_name: "Camille", age: 32, gender: "male", weight_kg: 68, height_cm: 178, max_hr: 188, resting_hr: 50, days_per_week: 3, available_days: [0, 2, 4, 6], health_conditions: [], injury_zones: [], health_declared: true, running_years: 8, created_at: "2026-12-23T08:00:00Z" }] };
}
const a = (instant: string) => horloge(Vraie.parse(instant));
const passe = (t: Record<string, Ligne[]>) => autoCoachForUser(base(t), { userId: "u", notify: false } as never);
const types = (t: Record<string, Ligne[]>, date: string) => t.notifications.filter((x) => x.type === "coach_session" && (x.data as Ligne).date === date).map((x) => String((x.data as Ligne).sessionType));
const kineFini = (jusquAu: string): Ligne => ({ id: "k", user_id: "u", type: "consignes_kine", created_at: "2026-12-07T08:00:00Z", data: { dureeMaxMin: null, sansIntensite: true, seancesMaxSemaine: null, jusquAu, majA: "2026-12-07" } });
const S = [13, 0, 7.5, 0, 7.5, 0, 0];

conclure(async () => {
  await test("le test VMA du départ attend le troisième jour après la sortie longue déclarée, et le coureur garde son plan", async () => {
    for (const fin of ["2026-12-19", "2026-12-20"]) {
      const suivi = async (repondu: boolean) => {
        const t = coureur(S, false, [kineFini(fin)]), poses: string[] = [];
        a(`${SAM}T07:00:00Z`); await passe(t); t.workouts.unshift(course(SAM, 12.3)); if (repondu) t.notifications.push(oui);
        a(`${SAM}T18:30:00Z`); await passe(t);
        for (const d of [DIM, LUN, MAR]) {
          a(`${d}T07:00:00Z`); await passe(t);
          if (types(t, d).includes("Test")) { poses.push(d); break; }
          if (repondu && d !== MAR) { assert.ok(types(t, d).length > 0, `${fin} : aucun plan le ${d}`); assert.equal(await testVmaAEviter(base(t), "u"), true, `${fin} : l'écran invite au test le ${d}`); }
        }
        return poses;
      };
      const sans = await suivi(false), avec = await suivi(true);
      assert.ok(sans[0] <= LUN || fin === "2026-12-20", `précondition, fin ${fin} : sans réponse le test tombe ${sans}`);
      assert.deepEqual(avec, [MAR], `fin ${fin} : test posé ${avec}`);
    }
  });

  await test("une marche ou un vélo enregistré dimanche ne garde pas la sortie longue après un « oui » ; une course, si", async () => {
    for (const [sport, attendu] of [["walk", false], ["bike", false], ["run", true]] as const) {
      const t = coureur(S, true, []);
      a(`${SAM}T07:00:00Z`); await passe(t); t.workouts.unshift(course(SAM, 12.3)); a(`${SAM}T18:30:00Z`); await passe(t);
      a(`${DIM}T07:00:00Z`); await passe(t);
      assert.ok(types(t, DIM).includes("Sortie longue"), `précondition : ${types(t, DIM)}`);
      t.workouts.unshift({ ...course(DIM, 5), id: "x", sport, type: sport });
      a(`${DIM}T10:00:00Z`); await passe(t); assert.ok(types(t, DIM).includes("Sortie longue"), "sans réponse, la journée entamée reste telle quelle");
      t.notifications.push(oui); await passe(t);
      assert.equal(types(t, DIM).includes("Sortie longue"), attendu, `${sport} : ${types(t, DIM)}`);
      assert.ok(!types(t, DIM).some((x) => /VMA|Seuil|Spécifique/.test(x)));
    }
  });

  await test("« Annuler » rend la sortie longue du jour même après une marche ou un vélo, et n'y touche plus ensuite", async () => {
    // Quatrième relecture (28/12/2026) : dimanche restait « Récup », et l'écran annonçait « ton plan est à jour ».
    for (const sport of ["walk", "bike", "run", null] as const) for (const repondu of ["avant", "apres"] as const) {
      const t = coureur(S, true, []), ou = `${sport}, « oui » ${repondu} l'activité`, bouge = () => { if (sport) t.workouts.unshift({ ...course(DIM, 5), id: "x", sport, type: sport }); };
      a(`${SAM}T07:00:00Z`); await passe(t); t.workouts.unshift(course(SAM, 12.3)); a(`${SAM}T18:30:00Z`); await passe(t); a(`${DIM}T07:00:00Z`); await passe(t);
      assert.ok(types(t, DIM).includes("Sortie longue"), `précondition : ${types(t, DIM)}`);
      const dit: Ligne = { ...oui, data: { ...(oui.data as Ligne) } };
      if (repondu === "avant") { t.notifications.push(dit); await passe(t); bouge(); } else { bouge(); t.notifications.push(dit); await passe(t); }
      a(`${DIM}T11:00:00Z`); await passe(t);
      const allege = !types(t, DIM).includes("Sortie longue"); assert.equal(allege, !(sport === "run" && repondu === "apres"), ou);
      dit.data = { date: SAM, longue: false, prevueLe: DIM, annulee: true };
      a(`${DIM}T11:20:00Z`); await passe(t);
      // Une course faite entre-temps fige la journée : ce qui a été couru ne se réécrit pas.
      assert.equal(types(t, DIM).includes("Sortie longue"), sport !== "run" || repondu === "apres", `${ou} : ${types(t, DIM)}`);
      const lignes = () => t.notifications.filter((x) => x.type === "coach_session" && (x.data as Ligne).date === DIM).map((x) => x.id).join();
      if (sport) { const avant = lignes(); a(`${DIM}T11:40:00Z`); await passe(t); assert.equal(lignes(), avant, `${ou} : la journée se réécrit encore`); }
    }
  });

  await test("journée entamée : le jour bloqué après « Annuler » ne se réécrit pas en boucle, et une lecture en panne la laisse telle quelle", async () => {
    const lignes = (t: Record<string, Ligne[]>) => t.notifications.filter((x) => x.type === "coach_session" && (x.data as Ligne).date === DIM).map((x) => x.id).join();
    const depart = async () => { const t = coureur(S, true, []); a(`${SAM}T07:00:00Z`); await passe(t); t.workouts.unshift(course(SAM, 12.3)); a(`${SAM}T18:30:00Z`); await passe(t); a(`${DIM}T07:00:00Z`); await passe(t);
      t.workouts.unshift({ ...course(DIM, 5), id: "x", sport: "walk", type: "walk" }); return t; };
    const t = await depart(), dit: Ligne = { ...oui }; t.notifications.push(dit); await passe(t); assert.ok(types(t, DIM).includes("Récup"), `précondition : ${types(t, DIM)}`);
    // Le « oui » déjà appliqué : le passage suivant ne réécrit rien non plus.
    const apresOui = lignes(t); a(`${DIM}T10:00:00Z`); await passe(t); assert.equal(lignes(t), apresOui, "après le « oui »");
    dit.data = { date: SAM, longue: false, prevueLe: DIM, annulee: true }; t.profiles[0].available_days = [2, 4, 6];
    const avant = lignes(t); for (const h of ["11", "12"]) { a(`${DIM}T${h}:00:00Z`); await passe(t); assert.equal(lignes(t), avant, `dimanche retiré de ses jours, ${h} h`); }
    // Panne de la lecture : la sortie longue reste, la panne est journalisée.
    const p = await depart(); p.notifications.push({ ...oui }); const posees = lignes(p);
    await autoCoachForUser(base(p, "Sortie longue"), { userId: "u", notify: false } as never);
    assert.equal(lignes(p), posees); assert.ok((p.error_logs ?? []).some((x) => /Sortie longue du jour illisible/.test(String(x.message))), "panne muette");
  });
  await test("un test VMA redemandé ne tombe jamais le lendemain d'une sortie longue courue, prévue ou non, jour choisi ou non", async () => {
    // [jour couru, km, minutes, jour voulu (en jours après), habitude dim→sam]. Le 27/12 est un dimanche, la sortie longue du plan.
    const HAB = [18, 0, 10, 0, 10, 0, 8], GROS = [30, 0, 14, 12, 14, 0, 12];
    const joue = async (X: string, km: number, voulu: number | null, sem: number[], jours: number[]) => {
      const t = coureur(sem, true, [{ id: "d", user_id: "u", type: "test_vma_demande", created_at: `${decaleJour(X, -2)}T08:00:00Z`, data: { demandeLe: decaleJour(X, -2), ...(voulu ? { jourVoulu: decaleJour(X, voulu) } : {}) } }]);
      t.workouts = []; for (let k = 1; k <= 84; k++) { const d = decaleJour(X, -k), q = sem[new Vraie(`${d}T12:00:00Z`).getUTCDay()]; if (q) t.workouts.push({ ...course(d, q), duration_seconds: q * 330 }); }
      Object.assign(t.profiles[0], { available_days: jours, days_per_week: jours.length });
      a(`${X}T07:00:00Z`); await passe(t); if (km) t.workouts.unshift({ ...course(X, km), duration_seconds: km * 330 }); a(`${X}T18:30:00Z`); await passe(t);
      const J1 = decaleJour(X, 1); a(`${J1}T07:00:00Z`); await passe(t); const lendemain = types(t, J1);
      a(`${decaleJour(X, 2)}T07:00:00Z`); await passe(t);
      return { lendemain, tests: t.notifications.filter((x) => x.type === "coach_session" && (x.data as Ligne).sessionType === "Test").map((x) => String((x.data as Ligne).date)) };
    };
    for (const [X, km, voulu, sem, jours] of [[DIM, 20, 1, HAB, [0, 2, 4, 6]], ["2026-12-24", 29, 1, HAB, [0, 2, 4, 6]], ["2026-12-21", 29, null, GROS, [0, 2, 3, 4, 6]]] as [string, number, number | null, number[], number[]][]) {
      const r = await joue(X, km, voulu, sem, jours); assert.ok(!r.lendemain.includes("Test"), `${km} km le ${X} : ${r.lendemain}`);
      assert.ok(r.tests.length > 0, `${km} km le ${X} : le test est repoussé, pas perdu`);
    }
    // Contre-poids : rien couru la veille, le jour choisi est tenu.
    assert.ok((await joue(DIM, 0, 1, HAB, [0, 2, 4, 6])).lendemain.includes("Test"), "jour choisi, sans sortie la veille");
  });
  await test("rien de dur le lendemain d'une longue sortie courue, prévue ou non ; un footing court n'enlève rien, et qui suit son plan garde ses séances", async () => {
    const DUR = /^(VMA|Seuil|Spécifique|Test)$/, REG = [15, 0, 8, 0, 9, 0, 7], J = [0, 2, 4, 6];
    const depart = (X: string, sem: number[], jours: number[], al: number) => { const t = coureur(sem, true, []); t.workouts = [];
      for (let k = 1; k <= 84; k++) { const d = decaleJour(X, -k), q = sem[new Vraie(`${d}T12:00:00Z`).getUTCDay()]; if (q) t.workouts.push({ ...course(d, q), duration_seconds: q * al }); }
      Object.assign(t.profiles[0], { available_days: jours, days_per_week: jours.length }); return t; };
    const lendemain = async (X: string, km: number, sem = REG, jours = J, al = 345, demande = false) => { const t = depart(X, sem, jours, al), J1 = decaleJour(X, 1);
      if (demande) t.notifications.push({ id: "dem", user_id: "u", type: "test_vma_demande", created_at: `${decaleJour(X, -2)}T08:00:00Z`, data: { demandeLe: decaleJour(X, -2) } });
      a(`${X}T07:00:00Z`); await passe(t); t.workouts.unshift({ ...course(X, km), duration_seconds: km * al });
      a(`${X}T18:30:00Z`); await passe(t); const soir = types(t, J1); a(`${J1}T07:00:00Z`); await passe(t);
      return { soir, matin: types(t, J1), ligne: t.notifications.find((x) => x.type === "coach_session" && (x.data as Ligne).date === J1) }; };
    // Lundi et mercredi : 15 km, comme le dimanche d'avant. La séance dure du lendemain devient un footing très facile.
    for (const X of ["2026-12-21", "2026-12-23"]) { const r = await lendemain(X, 15);
      assert.deepEqual([r.soir, r.matin], [["Récup"], ["Récup"]], X); assert.match(String(r.ligne?.body) + JSON.stringify(r.ligne?.data), /Tu viens de courir longtemps/); }
    // Contre-poids : 6 km le lundi, le mardi reste dur.
    const court = await lendemain("2026-12-21", 6); assert.ok(court.soir.some((x) => DUR.test(x)) && court.matin.some((x) => DUR.test(x)), `${court.soir} ${court.matin}`);
    // Deux sorties par semaine ; et 2 h 50 de trail au lendemain de 4 h, qui les cachaient.
    for (const r of [await lendemain("2026-12-21", 15, [15, 0, 0, 8, 0, 0, 0], [0, 2]), await lendemain("2026-12-21", 21.25, [30, 0, 7.5, 0, 7.5, 0, 9], J, 480)])
      assert.deepEqual([r.soir, r.matin], [["Récup"], ["Récup"]]);
    // Un test VMA redemandé, attendu mardi : 15 km lundi (1 h 26) le repoussent aussi.
    const avecTest = await lendemain("2026-12-21", 15, REG, J, 345, true); assert.deepEqual([avecTest.soir, avecTest.matin], [["Récup"], ["Récup"]]);
    const sansLongue = await lendemain("2026-12-21", 6, REG, J, 345, true); assert.deepEqual([sansLongue.soir, sansLongue.matin], [["Test"], ["Test"]]);
    // Contre-poids : 28 km le dimanche, gros footings prévus la veille des séances dures. Trois semaines de plan suivi, aucune ne tombe.
    // Et cinq footings de 70 min avec 100 le vendredi : le plan pose 91 min la veille d'une VMA.
    for (const [sem, jours, al, vma] of [[[28, 10, 14, 12, 14, 0, 12], [0, 1, 2, 3, 4, 6], 300, 17], [[0, 12.35, 12.35, 12.35, 12.35, 17.65, 0], [1, 2, 3, 4, 5], 340, 14.5]] as [number[], number[], number, number][]) {
      const t = depart("2026-12-21", sem, jours, al); t.performance_baselines[0].vma_kmh = vma; let dures = 0;
      for (let k = 0; k < 21; k++) { const d = decaleJour("2026-12-21", k); a(`${d}T06:00:00Z`); await passe(t); let km = 0;
        for (const x of t.notifications.filter((y) => y.type === "coach_session" && (y.data as Ligne).date === d)) { const g = ((x.data as { tags?: string[] }).tags ?? []);
          const lu = g.map((z) => /^([\d,.]+) (km|min)$/.exec(z)).find(Boolean), dure = DUR.test(String((x.data as Ligne).sessionType)); if (dure) dures++;
          km += dure ? 3300 / al : lu ? Number(lu[1].replace(",", ".")) * (lu[2] === "min" ? 60 / al : 1) : 0; }
        if (km) t.workouts.unshift({ ...course(d, km), duration_seconds: km * al });
        a(`${d}T19:00:00Z`); await passe(t); assert.doesNotMatch(JSON.stringify(t.notifications), /Tu viens de courir longtemps/, `plan suivi, ${sem}, ${d}`); }
      assert.ok(dures >= 5, `${dures} séances dures en trois semaines`); }
  });

  await test("un test VMA redemandé et annoncé la veille est toujours là le matin, quand la séance dure de la semaine devient un seuil", async () => {
    // 28/12/2026 : 31 km par semaine pour une VMA de 14, juste à la limite. La nuit, « le volume » devient son facteur limitant et la VMA
    // de la semaine passe au seuil : test annoncé le lundi, « Seuil » le mardi matin, sans qu'il ait rien fait de travers.
    const LUNDI = "2026-12-21", MARDI = "2026-12-22", t = coureur([0, 0, 0, 0, 0, 0, 0], true, []);
    const semaine = [12.4, 0, 6.2, 0, 6.2, 0, 6.2];
    for (let k = 1; k <= 84; k++) { const d = decaleJour(LUNDI, -k), km = semaine[new Vraie(`${d}T12:00:00Z`).getUTCDay()]; if (km) t.workouts.push(course(d, km)); }
    Object.assign(t.performance_baselines[0], { tested_at: "2026-11-20" }); Object.assign(t.profiles[0], { days_per_week: 4, created_at: "2026-12-10T08:00:00Z" });
    t.sleep_data = Array.from({ length: 30 }, (_, k) => ({ user_id: "u", date: decaleJour(MARDI, -k), total_sleep_min: 450, sleep_score: 84 }));
    const sans = structuredClone(t);
    t.notifications.push({ id: "dem", user_id: "u", type: "test_vma_demande", created_at: `${LUNDI}T04:00:00Z`, data: { demandeLe: LUNDI, jourVoulu: null } });
    for (const x of [sans, t]) { a(`${LUNDI}T05:00:00Z`); await passe(x); }
    assert.deepEqual([types(sans, MARDI), types(t, MARDI)], [["VMA"], ["Test"]], "précondition : VMA prévue, test annoncé à sa place");
    for (const x of [sans, t]) { a(`${MARDI}T05:00:00Z`); await passe(x); }
    assert.deepEqual(types(sans, MARDI), ["Seuil"], "précondition : la nuit a changé la VMA en seuil");
    assert.deepEqual(types(t, MARDI), ["Test"], "le test annoncé la veille a disparu");
    const dures = (x: Record<string, Ligne[]>) => x.notifications.filter((l) => l.type === "coach_session" && /^(VMA|Seuil|Spécifique|Test)$/.test(String((l.data as Ligne).sessionType))).length;
    assert.equal(dures(t), dures(sans), "une séance dure de plus");
  });

  await test("test annoncé la veille, puis une nuit de 4 h 30 : le seuil raccourci du matin reste, pas de 6 min à fond ; après une bonne nuit, le test", async () => {
    const LUNDI = "2026-12-21", MARDI = "2026-12-22";
    for (const [min, score, attendu] of [[270, 45, "Seuil"], [450, 84, "Test"]] as const) {
      const t = coureur([0, 0, 0, 0, 0, 0, 0], true, [{ id: "dem", user_id: "u", type: "test_vma_demande", created_at: `${LUNDI}T04:00:00Z`, data: { demandeLe: LUNDI, jourVoulu: null } }]);
      const semaine = [12.4, 0, 6.2, 0, 6.2, 0, 6.2];
      for (let k = 1; k <= 84; k++) { const d = decaleJour(LUNDI, -k), km = semaine[new Vraie(`${d}T12:00:00Z`).getUTCDay()]; if (km) t.workouts.push(course(d, km)); }
      // Essai en cours : sans lui, le coach ne lit pas le sommeil et le cas ne se produit pas.
      Object.assign(t.performance_baselines[0], { tested_at: "2026-11-20" }); Object.assign(t.profiles[0], { days_per_week: 4, created_at: "2026-12-19T08:00:00Z" });
      t.sleep_data = Array.from({ length: 30 }, (_, k) => ({ user_id: "u", date: decaleJour(LUNDI, -k), total_sleep_min: 450, sleep_score: 84 }));
      a(`${LUNDI}T05:00:00Z`); await passe(t); assert.deepEqual(types(t, MARDI), ["Test"], "précondition : test annoncé");
      t.sleep_data.unshift({ user_id: "u", date: MARDI, total_sleep_min: min, sleep_score: score });
      a(`${MARDI}T08:00:00Z`); await passe(t); assert.deepEqual(types(t, MARDI), [attendu], `nuit de ${min} min`);
      if (attendu === "Seuil") assert.match(JSON.stringify(t.notifications.filter((x) => x.type === "coach_session" && (x.data as Ligne).date === MARDI)), /\(allégée\)/);
    }
  });

  await test("nuit de 4 h 30, coureur au-dessus de la limite de volume : la VMA raccourcie reste, pas de 6 min à fond, que la nuit arrive à 8 h ou à 15 h", async () => {
    // 29/12/2026 : 40 km par semaine, la séance dure reste une VMA ; le test la remplaçait malgré « (allégée) ». Et la nuit reçue après
    // 14 h ne changeait rien : le test y comptait comme un footing.
    const LUNDI = "2026-12-21", MARDI = "2026-12-22";
    for (const heure of ["08", "15"]) for (const [min, score, attendu] of [[270, 45, "VMA"], [450, 84, "Test"]] as const) {
      const t = coureur([0, 0, 0, 0, 0, 0, 0], true, [{ id: "dem", user_id: "u", type: "test_vma_demande", created_at: `${LUNDI}T04:00:00Z`, data: { demandeLe: LUNDI, jourVoulu: null } }]);
      const semaine = [16.1, 0, 8.1, 0, 8.1, 0, 8.1];
      for (let k = 1; k <= 84; k++) { const d = decaleJour(LUNDI, -k), km = semaine[new Vraie(`${d}T12:00:00Z`).getUTCDay()]; if (km) t.workouts.push(course(d, km)); }
      Object.assign(t.performance_baselines[0], { tested_at: "2026-11-20" }); Object.assign(t.profiles[0], { days_per_week: 4, created_at: "2026-12-19T08:00:00Z" });
      t.sleep_data = Array.from({ length: 30 }, (_, k) => ({ user_id: "u", date: decaleJour(LUNDI, -k), total_sleep_min: 450, sleep_score: 84 }));
      a(`${LUNDI}T05:00:00Z`); await passe(t);
      a(`${MARDI}T05:00:00Z`); await passe(t); assert.deepEqual(types(t, MARDI), ["Test"], "précondition : test au calendrier ce matin, nuit pas encore reçue");
      t.sleep_data.unshift({ user_id: "u", date: MARDI, total_sleep_min: min, sleep_score: score });
      a(`${MARDI}T${heure}:00:00Z`); await autoCoachForUser(base(t), { userId: "u", notify: false, parLaNuit: true } as never);
      assert.deepEqual(types(t, MARDI), [attendu], `nuit de ${min} min reçue à ${heure} h`);
      if (attendu === "VMA") assert.match(JSON.stringify(t.notifications.filter((x) => x.type === "coach_session" && (x.data as Ligne).date === MARDI)), /\(allégée\)/);
    }
  });
});
