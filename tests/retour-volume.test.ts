
/**
 * LE VOLUME NE FOND PLUS TOUT SEUL (22/12/2026) : petit volume en trois sorties, douleur de plusieurs semaines, long arrêt.
 *
 * Trois défauts invisibles sur un seul jour : chaque plan paraissait raisonnable, et le volume fondait de semaine en
 * semaine. Le vrai coach tourne donc EN BOUCLE : le plan se bâtit le matin, le coureur simulé le suit sept jours.
 */
import { qualitesSansPerdreDeSortie } from "../src/lib/coach/coutSeance";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { buildWeekPlan } from "../src/lib/ai/autoPlan";
import { kmPrevu } from "../src/lib/coach/prevuRealise";
import { buildAthleteContext } from "../src/lib/ai/coachContext";
import { longueHabituelleKm, partLongueSelonSorties } from "../src/lib/running/volume";
import { cibleAffichee, kmPoses } from "../src/lib/coach/consignesPlan";
import { plafondSautKm, plusLongueSortieKm } from "../src/lib/coach/sautSortie";
import { dernierEpisodeDouleur, volumeDeRetour, zoneSansTenue } from "../src/lib/coach/retourVolume";
import { aujourdhui, FUSEAU_DEFAUT, instantDuJour } from "../src/lib/time/fuseau";

let ok = 0, ko = 0;
async function test(nom: string, f: () => Promise<void> | void) {
  try { await f(); ok++; console.log(`  ✓ ${nom}`); } catch (e) { ko++; console.error(`  ✗ ${nom}\n    ${(e as Error).message}`); }
}

// L'horloge est figée : sans cela, minuit qui passe pendant le test décale les séances d'un jour (relecture du 22/12/2026).
// Seule la simulation en boucle l'avance, puis la remet.
const VraieDate = Date;
// Jour FIGÉ : les semaines allégées tombent autrement selon la date. Au jour réel, deux scènes rougissaient seules (22/12/2026).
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

const plusJ = (j: string, n: number) => { const d = new VraieDate(`${j}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const sortie = (d: string, km: number, dure = false): Ligne => ({ id: `b${d}`, date: d, type: dure ? "tempo" : "easy", sport: "run", distance_km: km, duration_seconds: Math.round(km * 330), avg_hr: dure ? 160 : 135, max_hr: 165, tss: Math.round(km * (dure ? 7.5 : 5.5)) });

type Cas = { semaine: number[]; sorties: number; semaines: number; debut?: number; douleur?: number; pire?: boolean; niveau?: number; auRessenti?: boolean; arret?: number; longueLe?: number; ultra?: number; gene?: number; geneA?: number; baisse?: { km: number; jours: number }; suivi?: number; profil?: Ligne; course?: number; guerie?: boolean; maux?: Ligne[]; trou?: { fin: number; jours: number }; trou2?: { fin: number; jours: number }; voir?: (ctx: Awaited<ReturnType<typeof buildAthleteContext>>, plan: ReturnType<typeof buildWeekPlan>) => void };
const CINQ = { semaine: [16, 0, 10, 12, 0, 10, 8], sorties: 5 }; // du dimanche au samedi : 56 km
const TROIS = { semaine: [14, 0, 8, 0, 8, 0, 0], sorties: 3 }; // 30 km

/** Ce que le dernier plan visait, sa sortie longue, et les sept jours courus avant lui. */
let dernier = { vise: 0, longue: 0, couru: 0 };
/** Kilomètres posés par le plan, semaine après semaine (une séance dure sans distance compte 11 km, une récupération 5). */
async function enBoucle(c: Cas): Promise<number[]> {
  const debut = plusJ(JOUR, c.debut ?? 0), faites: Ligne[] = [], maux: Ligne[] = [...(c.maux ?? [])], km: number[] = [], reel = T0;
  for (let i = 200; i > (c.arret ?? 0); i--) { const d = plusJ(debut, -i), n = c.semaine[new VraieDate(`${d}T12:00:00Z`).getUTCDay()]; if (n && ![c.trou, c.trou2].some((t) => t && i > t.fin && i <= t.fin + t.jours)) faites.push(sortie(d, c.baisse && i <= c.baisse.jours + (c.arret ?? 0) ? n * c.baisse.km / c.semaine.reduce((a, b) => a + b, 0) : n)); }
  if (c.guerie) {
    for (const w of faites) { const age = Math.round((VraieDate.parse(debut) - VraieDate.parse(String(w.date))) / 864e5), part = age <= 21 ? 10 / 19 : age <= 49 ? 12 / 19 : 1; Object.assign(w, { distance_km: Number(w.distance_km) * part, duration_seconds: Number(w.duration_seconds) * part }); }
    for (const k of [42, 35, 28, 21]) maux.push({ id: `z${k}`, user_id: "u", type: "pain_report", created_at: `${plusJ(debut, -k)}T10:00:00Z`, data: { zone: "Genou", level: 4, date: plusJ(debut, -k), etat: "resolu", majA: plusJ(debut, -20) } });
  }
  if (c.ultra) faites.push(sortie(plusJ(debut, -c.ultra), 66));
  if (c.longueLe) faites.push(sortie(plusJ(debut, -c.longueLe), 26));
  if (c.gene) maux.push({ id: "gene", user_id: "u", type: "pain_report", created_at: `${plusJ(debut, -c.gene)}T10:00:00Z`, data: { zone: "Genou", level: 3, date: plusJ(debut, -c.gene), etat: "resolu", majA: plusJ(debut, 1 - c.gene) } });
  try {
    for (let s = 0; s < c.semaines; s++) {
      const d = plusJ(debut, 7 * s), hier = plusJ(d, -1);
      T0 = VraieDate.parse(`${d}T05:00:00Z`);
      if (7 * s < (c.douleur ?? 0)) maux.unshift(c.auRessenti
        ? { id: `r${s}`, user_id: "u", type: "session_feedback", created_at: `${hier}T18:00:00Z`, data: { rpe: 4, date: hier, ts: `${hier}T18:00:00Z`, pain: ["Tibia (périoste)"] } }
        : { id: `d${s}`, user_id: "u", type: "pain_report", created_at: `${hier}T10:00:00Z`, data: { zone: "Mollet gauche", level: c.niveau ?? 3, date: hier, ...(c.pire ? { etat: "pire" } : {}) } });
      else if (c.auRessenti && 7 * s < (c.douleur ?? 0) + 7) maux.unshift({ id: "fin", user_id: "u", type: "session_feedback", created_at: `${hier}T19:00:00Z`, data: { rpe: 4, date: hier, ts: `${hier}T19:00:00Z`, pain: ["Aucune douleur"] } });
      else for (const m of maux) if (m.type === "pain_report" && (m.data as Ligne).etat !== "resolu") m.data = { ...(m.data as Ligne), etat: "resolu", majA: hier };
      if (c.geneA && 7 * s >= c.geneA + 7 && !maux.some((m) => m.id === "gene")) maux.push({ id: "gene", user_id: "u", type: "pain_report", created_at: `${plusJ(debut, c.geneA)}T10:00:00Z`, data: { zone: "Genou", level: 4, date: plusJ(debut, c.geneA), etat: "resolu", majA: plusJ(debut, c.geneA + 1) } });
      const course = c.course ? [{ user_id: "u", type: "race_objective", created_at: `${plusJ(debut, -1)}T12:00:00Z`, data: { race: "Course", raceDate: plusJ(debut, 7 * c.semaines + 30), distanceKm: c.course, targetSeconds: c.course * 300, targetTime: "" } }] : [];
      const ctx = await buildAthleteContext(fauxClient({
        profiles: [{ id: "u", preferred_language: "fr", age: 32, running_years: 8, available_days: [0, 1, 2, 3, 4, 5, 6], health_conditions: [], injury_zones: [], health_declared: true, peut_courir_30min: true, target_weekly_km: null, days_per_week: c.sorties, ...c.profil }],
        performance_baselines: [{ vma_kmh: 16, max_hr: 190, tested_at: ilYa(20) }],
        notifications: [...maux, ...course], hrv_data: [], sleep_data: [], shoes: [], weight_logs: [], workouts: faites,
      }), "u");
      dernier = { vise: ctx.volume.targetKm, longue: ctx.volume.longRunKm, couru: faites.filter((w) => String(w.date) >= plusJ(d, -7)).reduce((t, w) => t + Number(w.distance_km), 0) };
      c.voir?.(ctx, buildWeekPlan(ctx, instantDuJour(d)));
      let total = 0;
      for (const p of buildWeekPlan(ctx, instantDuJour(d))) {
        if (/Repos|Renfo|Vélo/i.test(p.type)) continue;
        const n = kmPrevu(p as never) ?? (/Récup/.test(p.type) ? 5 : /Marche/.test(p.type) ? 4 : 11);
        // Partout dans ce fichier : aucune sortie longue ne dépasse la borne, reprise d'un arrêt et douleur comprises.
        if (/longue/i.test(p.type) && c.profil?.long_run_mode !== "bike") {
          const plafond = plafondSautKm(plusLongueSortieKm(faites as never, plusJ(d, -30), p.date));
          assert.ok(n <= plafond, `${JSON.stringify(c).slice(0, 120)} semaine ${s} : ${n} km de sortie longue, plafond ${plafond}`);
        }
        if (n > 0) { total += n; faites.push(sortie(p.date, n * (c.suivi ?? 1), /VMA|Seuil|Sp/.test(p.type))); }
      }
      km.push(Math.round(total));
    }
  } finally { T0 = reel; }
  if (process.env.VOIR) console.log(JSON.stringify(c).slice(0, 150), km.join());
  return km;
}
const max = (l: number[]) => Math.max(...l);
const FRACTURE = { injury_zones: ["fracture_fatigue"] };

async function main() {
  await test("la semaine tient dans ses sorties : sortie longue + footings à 85 % d'elle font tout le volume", () => {
    for (let n = 2; n <= 7; n++) { const p = partLongueSelonSorties(n); assert.ok(p * (1 + 0.85 * (n - 1)) >= 0.999, `${n} sorties`); assert.ok(p >= 0.25 && p < 0.55); }
    assert.equal(partLongueSelonSorties(5), 0.25); assert.equal(partLongueSelonSorties(1), 0.25); assert.equal(partLongueSelonSorties(0), 0.25);
  });
  await test("petit volume : 30 km en trois sorties ne fondent plus, avec ou sans course prévue, et ne s'emballent pas", async () => {
    for (const cas of [{}, { debut: 3 }, { course: 10 }, { course: 21.1 }]) {
      const km = await enBoucle({ ...TROIS, semaines: 10, ...cas });
      // Avant : 22, 22, 22, 22, 16… puis 16 km pour toujours.
      assert.ok(max(km.slice(7)) >= 30, `le volume fond (${km})`); assert.ok(max(km) <= 42, `le volume s'emballe (${km})`);
    }
    const deux = await enBoucle({ semaine: [14, 0, 0, 11, 0, 0, 0], sorties: 2, semaines: 10 });
    assert.ok(max(deux.slice(7)) >= 20, `25 km en deux sorties fondent (${deux})`);
  });
  await test("sortie longue : jamais plus de 10 % au-dessus de la longue habituelle, pour tenir la semaine", async () => {
    await enBoucle({ semaine: [8, 0, 8, 0, 8, 0, 0], sorties: 3, semaines: 1 });
    assert.ok(dernier.longue <= 9, `sorties de 8 km, puis une longue de ${dernier.longue} km`);
  });
  await test("un seul jour disponible : une seule sortie ne porte pas la moitié de la semaine", async () => {
    // Sept séances déclarées, le vendredi seul de libre, 56 km courus : 28 km d'un coup, plus 14.
    for (let debut = 0; debut < 7; debut++) {
      await enBoucle({ ...CINQ, sorties: 7, semaines: 1, debut, profil: { available_days: [5] } });
      assert.ok(dernier.longue <= Math.ceil(dernier.vise * 0.25), `départ J+${debut} : ${dernier.longue} km de sortie longue pour ${dernier.vise} visés`);
    }
  });
  await test("un ultra isolé ne lève pas la limite de la sortie longue", async () => {
    const semaine = [12, 0, 12, 0, 12, 0, 0], vise = async (ultra?: number) => { await enBoucle({ semaine, sorties: 3, semaines: 1, ultra }); return dernier; };
    await vise(); assert.ok(dernier.longue <= 13, `prémisse : ${dernier.longue} km`);
    await vise(24); assert.ok(dernier.longue <= 13, `66 km courus une fois il y a 24 jours : ${dernier.longue} km de sortie longue pour des sorties de 12`);
    const c = (d: string, distance_km: number) => ({ date: d, distance_km });
    assert.equal(longueHabituelleKm([c("2027-03-01", 12), c("2027-02-22", 66), c("2027-02-15", 14), c("2027-02-15", 9)], "2027-03-01"), 14);
    assert.equal(longueHabituelleKm([c("2027-03-01", 8), c("2027-02-22", 8), c("2027-02-15", 14)], "2027-03-01"), 14, "la longue d'avant une reprise prise pour une exception");
    assert.equal(longueHabituelleKm([c("2027-03-01", 20)], "2027-03-01"), 20);
    assert.equal(longueHabituelleKm([c("2027-03-02", 30), c("2026-12-01", 30)], "2027-03-01"), 0, "une sortie future, ou de plus de six semaines, compte");
  });
  await test("six semaines de douleur : le volume réduit tient, puis revient à celui d'avant, sans le dépasser aussitôt", async () => {
    for (const cas of [{}, { debut: 3 }, { course: 21.1 }, { auRessenti: true }]) {
      const km = await enBoucle({ ...CINQ, semaines: 12, douleur: 42, ...cas });
      assert.ok(max(km.slice(0, 6)) <= 48, `prémisse : la douleur ne réduit plus rien (${km})`);
      // Avant : 24 km la sixième semaine, puis 34 km pendant deux mois.
      // Au tibia (cas « ressenti »), il baisse par choix : l'os peut être en cause, et il revient ensuite.
      // Mollet à 3/10 : la première semaine court un jour sur deux (26/12/2026), les suivantes tiennent à 24 km au lieu de 30, et le retour est entier.
      // Sans niveau, au tibia : des essais de marche-course seulement (26/12/2026, `lib/coach/gardesSemaine`), puis une remontée
      // par paliers. Le jour où la règle a été écrite, il restait à 8 km, puis à 15, pour toujours.
      const essais = "auRessenti" in cas;
      assert.ok(essais ? max(km.slice(0, 6)) <= 12 : max(km.slice(4, 6)) >= 24, `pendant la douleur (${km})`);
      if (essais) for (let i = 7; i < 12; i++) assert.ok(km[i] <= 1.4 * max(km.slice(i - 2, i)) + 2, `bond au retour (${km})`);
      assert.ok(max(km.slice(8)) >= (essais ? 38 : 52), `le volume ne revient pas (${km})`); assert.ok(max(km) <= 64, `le volume dépasse celui d'avant (${km})`);
      // Deux kilomètres de marge : la distance moyenne d'un footing s'arrondit au kilomètre (6,5 devient 7), et quatre footings posent
      // alors jusqu'à 2 km de plus que la semaine visée. Mesuré au tibia : 35 km visés (1,4 fois 25), 36,5 posés. La semaine VISÉE, elle,
      // tient la limite ; l'arrondi vaut pour tous les plans, il n'est pas propre à cette reprise.
      assert.ok(essais ? km[6] <= 16 : km[6] <= 1.4 * max(km.slice(4, 6)) + 2, `bond au retour (${km})`);
    }
  });
  await test("trois et quatre sorties : la limite de la sortie longue ne bloque pas le retour après une douleur ou un arrêt", async () => {
    // La sortie longue y porte un tiers de la semaine : sa limite ne doit pas se caler sur les semaines réduites.
    // ⚠️ À 90 % du plan, le retour dépend du jour de départ : 18 km sur 30, 21 sur 46 à certains. Limite connue, avant ce test.
    const QUATRE = { semaine: [14, 0, 9, 9, 0, 9, 0], sorties: 4 };
    for (const [cas, attendu] of [[{ ...TROIS, douleur: 42 }, 26], [{ ...TROIS, arret: 35 }, 26], [{ ...TROIS, douleur: 42, suivi: 0.9 }, 20], [{ ...QUATRE, douleur: 42, suivi: 0.9 }, 28]] as [Omit<Cas, "semaines">, number][]) {
      const km = await enBoucle({ ...cas, semaines: 14 });
      assert.ok(max(km.slice(10)) >= attendu, `${JSON.stringify(cas)} : ${km}`);
    }
  });
  await test("une douleur qui empire ou dépasse 5/10, ou une fracture de fatigue : le volume continue de baisser tant qu'elle dure", async () => {
    const tenu = await enBoucle({ ...CINQ, semaines: 6, douleur: 42 });
    for (const cas of [{ pire: true }, { niveau: 6 }, { niveau: 8 }, { profil: FRACTURE }]) { const km = await enBoucle({ ...CINQ, semaines: 6, douleur: 42, ...cas }); assert.ok(km[5] <= tenu[5] - 5, `${JSON.stringify(cas)} : ${km} contre ${tenu}`); }
  });
  await test("douleur en cours : un coureur descendu de lui-même à 30 km y reste, le plan ne le fait pas remonter", async () => {
    for (const debut of [0, 3]) {
      const km = await enBoucle({ ...CINQ, semaines: 8, douleur: 56, debut, baisse: { km: 30, jours: 9 } });
      assert.ok(max(km) <= 33, `remontée avec une douleur en cours : ${km} après une semaine à 30`);
    }
  });
  await test("arrêt après une baisse volontaire : on revient au volume que le coureur courait, pas à celui d'il y a deux mois", async () => {
    for (const arret of [21, 35]) {
      const km = await enBoucle({ ...CINQ, semaines: 9, arret, baisse: { km: 30, jours: 21 } });
      assert.ok(max(km.slice(0, 7)) <= 40, `${arret} jours d'arrêt : poussé vers 56 km alors qu'il en courait 30 (${km})`);
    }
  });
  await test("une gêne levée le lendemain n'ouvre pas huit semaines de retour", async () => {
    const vise = async (gene?: number) => { await enBoucle({ ...CINQ, semaines: 1, gene, baisse: { km: 30, jours: 42 } }); return dernier.vise; };
    assert.equal(await vise(49), await vise(), "une gêne d'un jour, il y a sept semaines, relève le volume");
  });
  await test("une gêne d'un jour, après une longue douleur guérie, n'annule pas le retour", () => {
    const j = (n: number) => plusJ("2027-03-01", n), longue = Array.from({ length: 5 }, (_, k) => ({ zone: "Genou", date: j(7 * k), etat: "resolu" as const, majA: j(7 * k + 7) }));
    const gene = { zone: "Mollet", date: j(60), etat: "resolu" as const, majA: j(61) };
    assert.deepEqual(dernierEpisodeDouleur([gene, ...longue], [], j(70), 7), { debut: j(0), fin: j(35) });
    assert.deepEqual(dernierEpisodeDouleur([gene, ...longue], [], j(70)), { debut: j(60), fin: j(61) });
  });
  await test("le retour après six semaines de douleur survit à une gêne d'un jour", async () => {
    const km = await enBoucle({ ...CINQ, semaines: 10, douleur: 42, geneA: 49 });
    assert.ok(max(km.slice(8)) >= 48, `la gêne a bloqué le retour (${km})`);
  });
  await test("une douleur déclarée hier ne relève rien : la semaine basse a une autre cause que le plan", async () => {
    for (let debut = 0; debut < 7; debut++) {
      await enBoucle({ ...CINQ, semaines: 1, douleur: 7, arret: 4, debut });
      assert.ok(dernier.vise <= Math.max(15, 1.4 * dernier.couru) + 1, `${dernier.vise} km visés après ${dernier.couru} km courus`);
    }
  });
  await test("arrêt de 25 ou 35 jours : le volume d'avant revient en huit à dix semaines, sans jamais bondir", async () => {
    for (const cas of [{ arret: 35 }, { arret: 35, debut: 3 }, { arret: 35, profil: FRACTURE }, { arret: 35, course: 21.1 }, { arret: 25 }]) {
      const km = await enBoucle({ ...CINQ, semaines: 11, ...cas });
      // Avant : 20 km encore, quatorze semaines plus tard.
      assert.ok(max(km.slice(7)) >= 52, `le volume ne revient pas (${km})`); assert.ok(max(km) <= 66, `le volume dépasse celui d'avant (${km})`);
      // La seconde moitié de la reprise vaut 75 % de l'habitude d'AVANT l'arrêt : 42 km, plus 23.
      if (cas.arret === 25) assert.ok(max(km.slice(2, 4)) >= 38, `l'habitude a fondu pendant la reprise (${km})`);
      if (cas.arret === 35) for (let i = 2; i < km.length; i++) assert.ok(km[i] <= 1.4 * Math.max(km[i - 1], km[i - 2]), `bond en semaine ${i + 1} (${km})`);
    }
  });
  await test("fracture de fatigue, reprise après 10 à 25 jours : jamais 29 puis 43 km d'une semaine à l'autre", async () => {
    for (const arret of [10, 20, 25]) for (const debut of [0, 3]) {
      const km = await enBoucle({ ...CINQ, semaines: 6, arret, debut, profil: FRACTURE });
      assert.ok(km[0] >= 20, `la reprise tombe sous la moitié de l'habitude (${km})`); assert.ok(max(km) >= 45, `le volume ne revient pas (${km})`);
      for (let i = 1; i < km.length; i++) assert.ok(km[i] <= 1.36 * Math.max(km[i - 1], km[i - 2] ?? 0) + 0.5, `${arret} jours d'arrêt, bond en semaine ${i + 1} (${km})`);
    }
  });
  await test("arrêt de 80 jours : 10 % par semaine, et le volume d'avant n'est pas rendu avant trois mois", async () => {
    const km = await enBoucle({ ...CINQ, semaines: 14, arret: 80 });
    assert.ok(max(km.slice(0, 9)) <= 36, `remontée trop rapide (${km})`); assert.ok(max(km.slice(11)) >= 45, `le volume ne revient pas (${km})`);
  });
  await test("le début et la fin d'un épisode : déclarations qui se suivent, « c'est passé », « Aucune douleur »", () => {
    const j = (n: number) => plusJ("2027-03-01", n), d = (n: number, plus: Ligne = {}) => ({ zone: "Genou", date: j(n), ...plus });
    assert.equal(dernierEpisodeDouleur([], [], j(0)), null);
    assert.deepEqual(dernierEpisodeDouleur([d(0), d(12), d(30)], [], j(31)), { debut: j(0), fin: j(44) });
    assert.deepEqual(dernierEpisodeDouleur([d(0), d(40)], [], j(41)), { debut: j(40), fin: j(54) }, "deux épisodes séparés confondus");
    assert.deepEqual(dernierEpisodeDouleur([d(0, { etat: "resolu", majA: j(5) })], [], j(41)), { debut: j(0), fin: j(5) });
    assert.deepEqual(dernierEpisodeDouleur([], [{ date: j(0), pain: ["Tibia (périoste)"] }, { date: j(4), pain: ["Aucune douleur"] }], j(9)), { debut: j(0), fin: j(4) });
    assert.equal(dernierEpisodeDouleur([d(9)], [], j(3)), null, "une date future compte");
  });
  await test("le retour ne dépasse jamais le volume d'avant, et ne relève rien quand il est inconnu", () => {
    assert.equal(volumeDeRetour({ avantKm: 0, semaineKm: 40, semaineAvantKm: 40 }), 0);
    assert.equal(volumeDeRetour({ avantKm: 50, semaineKm: 48, semaineAvantKm: 40 }), 50);
    assert.equal(volumeDeRetour({ avantKm: 50, semaineKm: 20, semaineAvantKm: 24 }), 30);
    assert.equal(volumeDeRetour({ avantKm: 50, semaineKm: 0, semaineAvantKm: 40, douleurActive: true }), 0, "un coureur qui s'est arrêté est poussé à courir avec sa douleur");
  });
  // ── TIBIA, ZONES OSSEUSES ET RETOUR À 90 % DU PLAN (22/12/2026) ──
  const TIBIA = { injury_zones: ["tibia"] };
  const QUATRE = { semaine: [14, 0, 8, 0, 10, 0, 8], sorties: 4 };
  const departs = [0, 1, 2, 3, 4, 5, 6];
  await test("antécédent au tibia : +5 % par semaine au plus, contre +10 % sans antécédent", async () => {
    for (const debut of departs) {
      const vise = async (profil: Ligne) => { await enBoucle({ ...CINQ, semaines: 1, profil, debut }); return dernier.vise; };
      const tibia = await vise(TIBIA), libre = await vise({});
      assert.ok(tibia <= 59 && libre >= 61, `J${debut} : tibia ${tibia} km, libre ${libre} km pour 56 courus`);
    }
  });
  await test("tibia ou fracture de fatigue : dix jours d'arrêt à trois sorties ne bloquent plus à 19 km sur 30", async () => {
    for (const profil of [TIBIA, FRACTURE]) for (const suivi of [1, 0.9]) for (const debut of [0, 3, 6]) {
      const km = await enBoucle({ ...TROIS, semaines: 10, arret: 10, profil, suivi, debut });
      assert.ok(Math.max(...km) >= 28, `${JSON.stringify(profil)} ${suivi} J${debut} : ${km.join()}`);
    }
  });
  await test("quatre sorties, six ou sept jours d'arrêt : la séance dure ne prend pas la place des footings", async () => {
    // Reprise un samedi, antécédent au tibia : 20, 22, 24, 24, 15, 22, 22… sur 40 km, avec une séance dure presque chaque semaine.
    for (const arret of [6, 7]) for (const profil of [TIBIA, { injury_zones: ["fracture_fatigue"] }]) for (const debut of departs) {
      const km = await enBoucle({ ...QUATRE, semaines: 11, arret, profil, suivi: 0.9, debut });
      assert.ok(Math.max(...km) >= 36, `${arret} j, ${JSON.stringify(profil)} J${debut} : ${km.join()}`);
    }
  });
  await test("volume revenu : il ne retombe pas quand la période de retour se ferme, et un second trou ne masque pas l'arrêt", async () => {
    // 28 départs : une semaine allégée tôt dans le retour laissait cinq jours vides, pris pour LE dernier arrêt (22 km sur 40, sans fin).
    for (let debut = 0; debut < 28; debut++) {
      const km = await enBoucle({ ...QUATRE, semaines: 16, arret: 6, profil: TIBIA, suivi: 0.9, debut }), fin = km.slice(9);
      assert.ok(fin.filter((k) => k >= 36).length >= fin.length - 3 && Math.min(...fin) >= 28, `J${debut} : ${km.join()}`);
    }
  });
  await test("pendant le retour, une séance dure ne coûte jamais une sortie", async () => {
    // Sans sortie longue, quatre sorties sont quatre footings : 23 km n'en laissent pas trois à côté d'un seuil, 28 km si.
    const semaine = { longRunKm: 0, easyPace: "5'21", warmMin: 15, coolMin: 10, sorties: 4 };
    assert.equal(qualitesSansPerdreDeSortie({ ...semaine, targetKm: 23 }), 0); assert.ok(qualitesSansPerdreDeSortie({ ...semaine, targetKm: 28 }) >= 1);
    let vues = 0;
    for (const debut of departs) await enBoucle({ ...QUATRE, semaines: 8, arret: 6, profil: TIBIA, suivi: 0.9, debut, voir: (ctx, plan) => {
      if (ctx.volume.targetKm >= 40) return;
      const courses = plan.filter((p) => !/Repos|Renfo|Vélo/.test(p.type)).length;
      // Les premiers jours de la reprise suivent leur propre règle : une séance dure, s'il reste des footings (`plan-reprise`).
      if (ctx.weekPlan.repriseArret) { assert.ok(plan.some((p) => p.type === "Endurance"), `J${debut} : aucun footing`); return; }
      if (courses) vues++;
      assert.ok(courses === 4 || !plan.some((p) => /VMA|Seuil|Sp[ée]|Côtes/.test(p.type)), `J${debut}, ${ctx.volume.targetKm} km : ${plan.map((p) => p.type).join()}`);
    } });
    assert.ok(vues >= 20, `prémisse : ${vues} semaines réduites seulement`);
  });
  await test("gros volume après une douleur : les séances dures reviennent, et le volume aussi", async () => {
    // 70 km en quatre sorties : interdites sous 80 % du volume d'avant, elles ne revenaient jamais (0 en 16 semaines, 40 km).
    // (Départs J0 et J6 : le placement n'en pose aucune, déjà avant ce changement.)
    for (const debut of [1, 2, 3, 4, 5]) {
      let dures = 0;
      const km = await enBoucle({ semaine: [25, 0, 14, 0, 17, 0, 14], sorties: 4, semaines: 14, douleur: 28, suivi: 0.9, debut, voir: (_, plan) => { dures += plan.filter((p) => /VMA|Seuil|Sp[ée]/.test(p.type)).length; } });
      assert.ok(dures >= 6 && Math.max(...km.slice(8)) >= 42, `J${debut} : ${dures} séances dures, ${km.join()}`);
    }
  });
  await test("baisse voulue de 56 à 30 km : un trou de quatre, cinq ou dix jours, plus d'un mois avant, ne fait pas remonter de force", async () => {
    for (const profil of [{}, TIBIA, { injury_zones: ["fracture_fatigue"] }]) for (const jours of [4, 5, 10]) for (const debut of departs) {
      const fin = jours < 5 ? 36 : 50, scene = { ...CINQ, semaines: 4, profil, debut, baisse: { km: 30, jours: fin } };
      const sans = await enBoucle(scene), avec = await enBoucle({ ...scene, trou: { fin, jours } });
      assert.ok(Math.max(...avec) <= Math.max(...sans) + 3, `${jours} j, ${JSON.stringify(profil)} J${debut} : ${avec.join()} au lieu de ${sans.join()}`);
    }
  });
  await test("un trou de quatre jours pendant le retour d'un long arrêt n'efface pas le volume d'avant", async () => {
    for (const debut of departs) {
      const vus: number[] = [];
      // 56 km, 25 jours d'arrêt, puis cinq semaines à 20-25 km coupées de quatre jours vides.
      await enBoucle({ ...CINQ, semaines: 1, debut, baisse: { km: 25, jours: 33 }, trou: { fin: 33, jours: 25 }, voir: (c) => { vus.push(c.volume.targetKm); } });
      await enBoucle({ ...CINQ, semaines: 1, debut, baisse: { km: 25, jours: 33 }, trou: { fin: 33, jours: 25 }, trou2: { fin: 10, jours: 4 }, voir: (c) => { vus.push(c.volume.targetKm); } });
      assert.ok(vus[1] >= vus[0] - 8, `J${debut} : ${vus.join()}`);
    }
  });
  await test("revenu à son volume, puis baisse choisie : ni l'arrêt ni la douleur d'avant ne font remonter", async () => {
    for (const profil of [{}, TIBIA]) for (const debut of departs) {
      const scene = { ...CINQ, semaines: 4, profil, debut, baisse: { km: 30, jours: 42 } }, sans = Math.max(...await enBoucle(scene));
      // Trois semaines normales entre le trou et la baisse.
      for (const jours of [4, 10]) {
        const km = await enBoucle({ ...scene, trou: { fin: 63, jours } });
        assert.ok(Math.max(...km) <= sans + 3, `trou de ${jours} j, ${JSON.stringify(profil)} J${debut} : ${km.join()} pour ${sans} sans trou`);
      }
      // Douleur de deux semaines, guérie, puis huit semaines à 30 km.
      const km = await enBoucle({ ...scene, baisse: { km: 30, jours: 56 }, maux: [70, 63].map((k) => ({ id: `v${k}`, user_id: "u", type: "pain_report", created_at: `${plusJ(plusJ(JOUR, debut), -k)}T10:00:00Z`, data: { zone: "Genou", level: 4, date: plusJ(plusJ(JOUR, debut), -k), etat: "resolu", majA: plusJ(plusJ(JOUR, debut), -57) } })) });
      assert.ok(Math.max(...km) <= sans + 3, `douleur, ${JSON.stringify(profil)} J${debut} : ${km.join()} pour ${sans}`);
    }
  });
  await test("deux longs arrêts rapprochés : on revient au volume d'entre les deux, pas à celui d'avant le premier", async () => {
    // 56 km, 14 jours d'arrêt, trois semaines à 25 km, 16 jours d'arrêt, puis trois semaines à 25 km.
    for (const debut of departs) await enBoucle({ ...CINQ, semaines: 1, debut, baisse: { km: 25, jours: 58 }, trou: { fin: 58, jours: 14 }, trou2: { fin: 21, jours: 16 }, voir: (c) => {
      assert.ok(c.volume.targetKm <= 30, `J${debut} : ${c.volume.targetKm} km visés`);
    } });
  });
  await test("quatre ou cinq jours sans courir : la semaine creuse ne devient pas le nouveau plafond", async () => {
    // 56 km devenaient 15, puis 15 encore huit semaines plus tard. Un jour sous chaque seuil, sur les sept départs.
    for (const [base, but] of [[CINQ, 52], [TROIS, 28]] as const) for (const arret of [4, 5]) for (const profil of [{}, TIBIA]) for (const debut of departs) {
      const km = await enBoucle({ ...base, semaines: 11, arret, profil, suivi: 0.9, debut });
      assert.ok(Math.max(...km) >= but, `${base.sorties} sorties, ${arret} j, ${JSON.stringify(profil)} J${debut} : ${km.join()}`);
    }
  });
  await test("un antécédent au tibia ne fait pas fondre le volume pour une douleur au mollet ; la fracture, si", async () => {
    const libre = await enBoucle({ ...TROIS, semaines: 4, douleur: 28 }), tibia = await enBoucle({ ...TROIS, semaines: 4, douleur: 28, profil: TIBIA });
    assert.ok(tibia[3] >= libre[3] - 1, `tibia ${tibia.join()}, libre ${libre.join()}`);
    const fracture = await enBoucle({ ...TROIS, semaines: 4, douleur: 28, profil: FRACTURE });
    assert.ok(fracture[3] < libre[3], `la fracture de fatigue tient le volume : ${fracture.join()}`);
  });
  await test("zones où l'os peut être en cause : reconnues dans les cinq langues, le mollet et l'Achille à part", () => {
    for (const z of ["Tibia (périoste)", "Tibia gauche (3/10)", "Pied / cheville", "Hanche", "Cheville droite", "Talon gauche", "Left shin", "Right ankle", "Left hip / groin", "Left heel", "Linkes Schienbein", "Linker Knöchel", "Linker Fuß", "Linke Hüfte / Leiste", "Linke Ferse", "Espinilla izquierda", "Tobillo izquierdo", "Pie izquierdo", "Cadera / ingle izquierda", "Talón izquierdo", "Canela esquerda", "Tornozelo esquerdo", "Pé esquerdo", "Anca / virilha esquerda", "Calcanhar esquerdo"]) assert.equal(zoneSansTenue(z), true, z);
    for (const z of ["Mollet gauche (5/10)", "Genou", "Tendon d'Achille", "Cuisse", "Ischio-jambier", "Dos / bas du dos", "Musculaire", "Articulaire", "Fessier gauche", "Left calf", "Left Achilles tendon", "Linke Wade", "Gemelo izquierdo", "Glúteo esquerdo", "Tendão de Aquiles esquerdo"]) assert.equal(zoneSansTenue(z), false, z);
  });
  await test("douleur au tibia : le volume baisse encore ; au mollet, il tient", async () => {
    const tibia = await enBoucle({ ...TROIS, semaines: 4, douleur: 28, auRessenti: true }), mollet = await enBoucle({ ...TROIS, semaines: 4, douleur: 28 });
    assert.ok(tibia[3] < mollet[3], `tibia ${tibia.join()}, mollet ${mollet.join()}`);
  });
  await test("douleur au tibia cochée après une séance : aucune séance dure tant qu'elle est active, et le volume baisse", async () => {
    for (const base of [TROIS, CINQ]) for (const debut of departs) {
      const types: string[] = [];
      const scene = { ...base, semaines: 4, douleur: 28, debut };
      const tibia = await enBoucle({ ...scene, auRessenti: true, voir: (_, plan) => { types.push(...plan.map((p) => p.type)); } }), mollet = await enBoucle(scene);
      assert.ok(!types.some((t) => /VMA|Seuil|Sp[ée]|Côtes/.test(t)), `${base.sorties} sorties J${debut} : ${types.join()}`);
      // La quatrième semaine, allégée, peut être au plus petit footing dans les deux cas (trois sorties) : elle ne dépasse jamais.
      assert.ok(tibia[2] < mollet[2] && tibia[3] <= mollet[3], `${base.sorties} sorties J${debut} : tibia ${tibia.join()}, mollet ${mollet.join()}`);
    }
  });
  await test("quatre semaines de douleur, puis 90 % du plan : le volume revient, de deux à cinq sorties", async () => {
    for (const [nom, base, but] of [["2 sorties", { semaine: [14, 0, 0, 10, 0, 0, 0], sorties: 2 }, 20], ["3 sorties", TROIS, 27], ["4 sorties", QUATRE, 34], ["5 sorties", CINQ, 48]] as const)
      for (const debut of departs) {
        const km = await enBoucle({ ...base, semaine: [...base.semaine], semaines: 12, douleur: 28, suivi: 0.9, debut });
        assert.ok(Math.max(...km) >= but, `${nom} J${debut} : ${km.join()}`);
      }
  });
  await test("deux sorties, 90 % du plan : pas de semaine à moitié vide une fois le volume presque revenu", async () => {
    for (const debut of departs) {
      const km = await enBoucle({ semaine: [14, 0, 0, 10, 0, 0, 0], sorties: 2, semaines: 12, douleur: 28, suivi: 0.9, debut });
      assert.ok(Math.min(...km.slice(9)) >= 17, `J${debut} : ${km.join()}`);
    }
  });
  await test("petite semaine du retour : footings seulement, et le motif le dit", async () => {
    const vus: { dure: boolean; motif: string }[] = [];
    await enBoucle({ ...QUATRE, semaines: 6, douleur: 28, suivi: 0.9, debut: 1, voir: (ctx, plan) => vus.push({ dure: plan.some((p) => /VMA|Seuil|Spé|Côtes/.test(p.type)), motif: JSON.stringify(ctx) }) });
    assert.equal(vus[4].dure, false); assert.match(vus[4].motif, /retour vers ton volume d'avant : footings seulement/);
  });
  await test("cible affichée avec une douleur : ce que le plan pose", () => {
    const jour = (type: string, plus: object) => ({ date: "2027-03-01", type, tags: [], detail: "", ...plus }) as never;
    assert.equal(kmPoses([jour("Endurance", { tags: ["6 km"] }), jour("Récup", { detail: "Corps : 30 min" }), jour("Repos", {})], "6'00"), 11);
    assert.equal(kmPoses([jour("Endurance", { tags: ["6 km"] }), jour("Seuil", {})], "6'00"), null, "une séance sans mesure vaut zéro");
    assert.match(readFileSync("src/lib/ai/autoCoach.ts", "utf8"), /targetKm: cibleAffichee\(week, \{ targetKm: ctx\.volume\.targetKm, douleur: !!ctx\.effetsDouleur \|\| !!ctx\.recuperation\?\.nonPrevue \|\| ctx\.gardes\?\.course\?\.date === jourCoureur, retireParSautKm: ctx\.volume\.retireParSautKm, sortieMaxKm: ctx\.volume\.sortieMaxKm/);
    // Sous la borne, une séance dure compte ce que le plan lui compte : la cible restait à 70 km au-dessus de 57 km posés.
    const o = { targetKm: 40, douleur: false, allureFacile: "6'00", kmDure: 11 }, semaine = [jour("Endurance", { tags: ["9 km"] }), jour("Seuil", {})];
    assert.equal(cibleAffichee(semaine, { ...o, retireParSautKm: 5 }), 20); assert.equal(cibleAffichee(semaine, { ...o, sortieMaxKm: 9 }), 20);
    assert.equal(cibleAffichee(semaine, { ...o, sortieMaxKm: 15 }), 40, "hors borne, la cible ne change pas");
  });
  await test("douleur déclarée dans Santé : la cible se compte même quand la VMA est à remesurer", async () => {
    for (const debut of departs) await enBoucle({ ...CINQ, semaines: 2, douleur: 14, niveau: 4, debut, voir: (ctx, plan) => {
      const km = kmPoses(plan, ctx.allureCalcul ?? ctx.easyPace ?? ctx.allureVecue ?? null);
      assert.ok(km != null && km < ctx.volume.targetKm, `J${debut} : ${km} km posés, ${ctx.volume.targetKm} visés, allure ${ctx.allureVecue}`);
    } });
  });
  await test("petit coureur guéri : la sortie longue ne grandit pas au prix de la troisième sortie", async () => {
    // 12 puis 10 km par semaine après une douleur au genou guérie depuis vingt jours, 19 km avant elle.
    for (const suivi of [1, 0.9]) for (const debut of departs) {
      const km = await enBoucle({ semaine: [7, 0, 6, 0, 6, 0, 0], sorties: 3, semaines: 8, debut, suivi, guerie: true });
      assert.ok(km.filter((k) => k >= (suivi === 1 ? 17 : 16)).length >= 4, `${suivi} J${debut} : ${km.join()}`);
    }
  });
  await test("saut de sortie : 10 % au-dessus de la plus longue des 30 derniers jours, 1,5 km au moins", () => {
    assert.deepEqual([3, 8, 9.2, 15, 20, 30].map(plafondSautKm), [5, 10, 11, 17, 22, 33]);
    assert.equal(plafondSautKm(0), Infinity, "aucune sortie récente : rien à comparer");
    const c = (date: string, distance_km: number | null) => ({ date, distance_km });
    assert.equal(plusLongueSortieKm([c("2027-01-30", 30), c("2027-01-31T08:00:00Z", 20), c("2027-03-02", 12), c("2027-03-03", 40), c("2027-02-10", null)], "2027-01-31", "2027-03-02"), 20);
  });
  // Six sorties égales, 80 km par semaine : le plan posait 20 à 22 km d'un coup, contre 13 courus.
  const EGALES = { semaine: [13.4, 0, 13.3, 13.3, 13.3, 13.3, 13.4], sorties: 6 };
  await test("sorties égales : la sortie longue s'allonge peu à peu, sur le plan comme sur la feuille de route", async () => {
    for (const course of [0, 10, 42.2]) for (const debut of departs) await enBoucle({ ...EGALES, semaines: 1, course, debut, voir: (ctx, plan) => {
      assert.equal(ctx.volume.longRunKm, 15, `course ${course} J${debut}`);
      const longue = plan.find((p: { type: string }) => /longue/i.test(p.type));
      assert.ok(longue, `course ${course} J${debut} : plus de sortie longue`); assert.ok((kmPrevu(longue as never) ?? 99) <= 15);
      for (const p of plan) if (p.type === "Endurance") assert.ok((kmPrevu(p as never) ?? 0) <= 14, `course ${course} J${debut} : un footing aussi long que la sortie longue`);
      assert.doesNotMatch(JSON.stringify(plan), /DEUX sorties/, `course ${course} J${debut} : conseil de doublage né de la borne`);
      let atteinte = 13.4;
      for (const w of ctx.macroPlan) { assert.ok(w.longRunKm <= plafondSautKm(atteinte), `course ${course}, semaine ${w.week} : ${w.longRunKm} km après ${atteinte}`); atteinte = Math.max(atteinte, w.longRunKm); }
      if (course === 42.2) assert.ok(atteinte > 15, "la feuille de route n'avance plus");
    } });
  });
  await test("sorties égales : ni le volume ne fond, ni une séance dure ne s'ajoute, même suivi à 90 %", async () => {
    for (const course of [0, 42.2]) {
      const km = await enBoucle({ ...EGALES, semaines: 8, suivi: 0.9, course });
      assert.ok(km.filter((k) => k >= 74).length >= 6, `course ${course} : ${km}`); // sans les footings gardés : 73 au mieux
    }
    await enBoucle({ ...EGALES, semaines: 1, voir: (ctx) => assert.equal(ctx.volume.longRunReserveKm, 7) });
  });
  await test("une sortie de 26 km il y a 40 jours n'autorise plus 26 km aujourd'hui, et le plan dit pourquoi", async () => {
    await enBoucle({ ...EGALES, semaines: 1, course: 42.2, longueLe: 40, voir: (ctx, plan) => {
      assert.equal(ctx.volume.longRunKm, 15);
      assert.match(plan.map((p: { why?: string }) => p.why ?? "").join(" "), /Sa longueur part de ta plus longue sortie des 30 derniers jours/);
    } });
    await enBoucle({ ...EGALES, semaines: 1, course: 42.2, longueLe: 20, voir: (ctx) => { assert.ok(ctx.volume.longRunKm > 15, "26 km il y a 20 jours comptent"); assert.equal(ctx.volume.retireParSautKm, undefined); } });
  });
  await test("sorties égales, plan refait CHAQUE JOUR : la semaine ne s'emballe pas et personne ne double ses footings", async () => {
    // Les kilomètres retirés à la sortie longue, rendus aux footings, menaient de 80 à 124 km par semaine en un mois.
    for (const debut of [0, 4]) {
      const depart = plusJ(JOUR, debut), faites: Ligne[] = [], km = [0, 0, 0, 0], reel = T0;
      for (let i = 200; i > 0; i--) { const d = plusJ(depart, -i), n = EGALES.semaine[new VraieDate(`${d}T12:00:00Z`).getUTCDay()]; if (n) faites.push(sortie(d, n)); }
      try {
        for (let j = 0; j < 28; j++) {
          const d = plusJ(depart, j); T0 = VraieDate.parse(`${d}T05:00:00Z`);
          const ctx = await buildAthleteContext(fauxClient({
            profiles: [{ id: "u", preferred_language: "fr", age: 32, running_years: 8, available_days: [0, 1, 2, 3, 4, 5, 6], health_conditions: [], injury_zones: [], health_declared: true, peut_courir_30min: true, target_weekly_km: null, days_per_week: 6 }],
            performance_baselines: [{ vma_kmh: 16, max_hr: 190, tested_at: ilYa(20) }],
            notifications: [{ user_id: "u", type: "race_objective", created_at: `${plusJ(depart, -1)}T12:00:00Z`, data: { race: "Course", raceDate: plusJ(depart, 100), distanceKm: 42.2, targetSeconds: 12660, targetTime: "" } }],
            hrv_data: [], sleep_data: [], shoes: [], weight_logs: [], workouts: faites,
          }), "u");
          const plan = buildWeekPlan(ctx, instantDuJour(d));
          if (j === 0) assert.doesNotMatch(JSON.stringify(plan), /DEUX sorties/, "conseil de doublage né de la borne");
          for (const p of plan) if (p.date === d && !/Repos|Renfo|Vélo/i.test(p.type)) { const n = kmPrevu(p as never) ?? (/Récup/.test(p.type) ? 5 : 11); km[Math.floor(j / 7)] += n; faites.push(sortie(d, n, /VMA|Seuil|Sp/.test(p.type))); }
        }
      } finally { T0 = reel; }
      assert.ok(max(km) <= 100, `J${debut} : ${km.map(Math.round)}`); assert.ok(km[0] >= 75, `J${debut} : ${km.map(Math.round)}`);
    }
  });
  await test("sorties égales : une petite douleur et la borne ne s'ajoutent pas", async () => {
    const [km] = await enBoucle({ ...EGALES, semaines: 1, douleur: 1, niveau: 2, course: 42.2, voir: (ctx) => assert.equal(ctx.volume.longRunKm, 13) });
    assert.ok(km >= 58, `${km} km`); // 62 avant la borne, 44 quand les deux coupes s'ajoutaient
  });
  await test("reprise d'un arrêt de 8 ou 20 jours : la sortie longue repart des sorties courues", async () => {
    // Avant : 18 km proposés après une plus longue sortie de 6,5 km. La borne se vérifie dans la boucle.
    for (const arret of [8, 20]) for (const debut of [0, 3]) { const km = await enBoucle({ ...EGALES, semaines: 8, arret, debut, course: 42.2 }); assert.ok(max(km) >= 74, `${arret} j : ${km}`); }
  });
  await test("sortie longue à vélo : pas de borne ; et la feuille de route bornée n'ajoute aucune séance dure", async () => {
    for (const n of [6, 6.6, 9, 13.3]) for (const course of [10, 21.1, 42.2]) {
      const route: Record<string, { longRunKm: number; quality: string[] }[]> = {}, longue: Record<string, number> = {};
      for (const mode of ["run", "bike"]) await enBoucle({ semaine: [n, 0, n, n, n, n, n], sorties: 6, semaines: 1, course, profil: { long_run_mode: mode }, voir: (ctx) => { route[mode] = ctx.macroPlan; longue[mode] = ctx.volume.longRunKm; } });
      if (n === 13.3) assert.ok(longue.bike > longue.run, `vélo ${longue.bike} km, course ${longue.run} km`);
      route.run.forEach((w, k) => assert.ok(w.quality.length <= route.bike[k].quality.length, `${n} km, course ${course}, semaine ${k + 1} : ${w.quality.length} séances dures contre ${route.bike[k].quality.length}`));
    }
  });
  await test("reprise après 20 à 27 jours d'arrêt : AUCUNE sortie au-dessus de la borne, footings compris, ni séance ajoutée", async () => {
    // Bornée à 7 km, la sortie longue disparaissait et ses kilomètres passaient dans des footings de 12 km.
    let vus = 0;
    for (const km of [9.3, 13.3]) for (const arret of [20, 24, 27]) for (const repris of [10, 13]) for (const debut of [0, 3, 5]) {
      const jour = plusJ(JOUR, debut), faites: Ligne[] = [], reel = T0;
      for (let i = 200; i > 0; i--) { if (new VraieDate(`${plusJ(jour, -i)}T12:00:00Z`).getUTCDay() === 1) continue; if (i > arret + repris) faites.push(sortie(plusJ(jour, -i), km)); else if (i <= repris) faites.push(sortie(plusJ(jour, -i), 5.5)); }
      const poser = async (mode: string) => {
        T0 = VraieDate.parse(`${jour}T05:00:00Z`);
        const ctx = await buildAthleteContext(fauxClient({
          profiles: [{ id: "u", preferred_language: "fr", age: 32, running_years: 8, available_days: [0, 1, 2, 3, 4, 5, 6], health_conditions: [], injury_zones: [], health_declared: true, peut_courir_30min: true, target_weekly_km: null, days_per_week: 6, long_run_mode: mode }],
          performance_baselines: [{ vma_kmh: 16, max_hr: 190, tested_at: ilYa(20) }],
          notifications: [{ user_id: "u", type: "race_objective", created_at: `${plusJ(jour, -1)}T12:00:00Z`, data: { race: "Course", raceDate: plusJ(jour, 100), distanceKm: 42.2, targetSeconds: 12660, targetTime: "" } }],
          hrv_data: [], sleep_data: [], shoes: [], weight_logs: [], workouts: faites,
        }), "u");
        const plan = buildWeekPlan(ctx, instantDuJour(jour));
        return { ctx, courses: plan.filter((p) => !/Repos|Renfo/i.test(p.type)), dures: plan.filter((p) => /VMA|Seuil|Sp/.test(p.type)).length };
      };
      try {
        const run = await poser("run"), libre = await poser("bike"), nom = `${km} km, ${arret} j d'arrêt, ${repris} j de reprise, J${debut}`;
        for (const p of run.courses) if (!/VMA|Seuil|Sp/.test(p.type)) {
          const n = kmPrevu(p as never) ?? 0, plafond = plafondSautKm(plusLongueSortieKm(faites as never, plusJ(jour, -30), jour));
          assert.ok(n <= plafond, `${nom} : ${p.type} de ${n} km, borne ${plafond}`);
        }
        if (run.ctx.volume.longRunKm === 0 && run.ctx.volume.retireParSautKm) vus++;
        assert.ok(run.courses.length <= libre.courses.length, `${nom} : ${run.courses.length} sorties au lieu de ${libre.courses.length}`);
        assert.ok(run.dures <= libre.dures, `${nom} : ${run.dures} séances dures au lieu de ${libre.dures}`);
      } finally { T0 = reel; }
    }
    assert.ok(vus > 0, "prémisse : la sortie longue ne disparaît jamais, le test ne prouve rien");
  });
  await test("une mauvaise nuit ne fait pas monter la semaine quand la sortie longue est bornée", async () => {
    // La sortie longue tombe après J+2 : son retrait se lit sans la nuit du jour (80 km devenaient 85).
    const total = async (nuit: boolean) => {
      const jour = plusJ(JOUR, -1), faites: Ligne[] = [];
      for (let i = 200; i > 0; i--) { const d = plusJ(jour, -i), n = EGALES.semaine[new VraieDate(`${d}T12:00:00Z`).getUTCDay()]; if (n) faites.push(sortie(d, n)); }
      const reel = T0; T0 = VraieDate.parse(`${jour}T05:00:00Z`);
      try {
        const ctx = await buildAthleteContext(fauxClient({
          profiles: [{ id: "u", preferred_language: "fr", age: 32, running_years: 8, available_days: [0, 1, 2, 3, 4, 5, 6], health_conditions: [], injury_zones: [], health_declared: true, peut_courir_30min: true, target_weekly_km: null, days_per_week: 6 }],
          performance_baselines: [{ vma_kmh: 16, max_hr: 190, tested_at: ilYa(20) }],
          notifications: [{ user_id: "u", type: "race_objective", created_at: `${plusJ(jour, -1)}T12:00:00Z`, data: { race: "Course", raceDate: plusJ(jour, 120), distanceKm: 42.2, targetSeconds: 12660, targetTime: "" } }],
          hrv_data: [], sleep_data: nuit ? [{ total_sleep_min: 300, sleep_score: 45, date: jour }] : [], shoes: [], weight_logs: [], workouts: faites,
        }), "u");
        const plan = buildWeekPlan(ctx, instantDuJour(jour));
        return { niveau: ctx.readiness.level, km: plan.filter((p) => !/Repos|Renfo/i.test(p.type)).reduce((t, p) => t + (kmPrevu(p as never) ?? 11), 0) };
      } finally { T0 = reel; }
    };
    const bonne = await total(false), mauvaise = await total(true);
    assert.notEqual(mauvaise.niveau, bonne.niveau, "prémisse : la nuit n'est pas lue");
    assert.ok(mauvaise.km <= bonne.km + 0.5, `${mauvaise.km} km après une mauvaise nuit, ${bonne.km} sinon`);
  });
  {
    // Un coureur fabriqué : `km` par sortie, un arrêt éventuel, une nuit de 4 h 30 éventuelle.
    const poser = async (o: { jour: string; km: number; parSemaine: number; arret?: number; repris?: number; part?: number; course?: number; nuit?: boolean; jours?: number[]; longue?: number; dans?: number; mal?: number; kine?: boolean }) => {
      const reel = T0, faites: Ligne[] = [], { arret = 0, repris = 0, part = 1 } = o, jours = [0, 3, 5, 2, 6, 4, 1].slice(0, o.parSemaine);
      for (let i = 200; i > 0; i--) { const d = plusJ(o.jour, -i), dow = new VraieDate(`${d}T12:00:00Z`).getUTCDay(); if (!jours.includes(dow) || (i > repris && i <= arret + repris)) continue;
        faites.push(sortie(d, Math.round(o.km * (dow === 0 ? o.longue ?? 1 : 1) * (arret && i <= repris ? part : 1) * 10) / 10)); }
      T0 = VraieDate.parse(`${o.jour}T05:00:00Z`);
      try {
        const ctx = await buildAthleteContext(fauxClient({
          profiles: [{ id: "u", preferred_language: "fr", age: 32, running_years: 8, available_days: o.jours ?? [0, 1, 2, 3, 4, 5, 6], health_conditions: [], injury_zones: [], health_declared: true, peut_courir_30min: true, target_weekly_km: null, days_per_week: o.parSemaine }],
          performance_baselines: [{ vma_kmh: 15, max_hr: 190, tested_at: plusJ(o.jour, -20) }],
          notifications: [...(o.course ? [{ user_id: "u", type: "race_objective", created_at: `${plusJ(o.jour, -1)}T12:00:00Z`, data: { race: "Course", raceDate: plusJ(o.jour, o.dans ?? 110), distanceKm: o.course, targetSeconds: o.course * 330, targetTime: "" } }] : []), ...(o.kine ? [{ user_id: "u", type: "consignes_kine", created_at: `${plusJ(o.jour, -1)}T10:00:00Z`, data: { dureeMaxMin: null, sansIntensite: false, seancesMaxSemaine: 4, jusquAu: plusJ(o.jour, 14), majA: plusJ(o.jour, -1) } }] : []), ...(o.mal ? [{ id: "m", user_id: "u", type: "pain_report", created_at: `${plusJ(o.jour, -1)}T10:00:00Z`, data: { zone: "Mollet gauche", level: o.mal, date: plusJ(o.jour, -1) } }] : [])],
          hrv_data: [], sleep_data: o.nuit ? [{ total_sleep_min: 270, sleep_score: 35, date: o.jour }] : [], shoes: [], weight_logs: [], workouts: faites,
        }), "u");
        const plan = buildWeekPlan(ctx, instantDuJour(o.jour)), courses = plan.filter((p) => !/Repos|Renfo/i.test(p.type));
        return { ctx, plan, courses, texte: JSON.stringify(plan), total: courses.reduce((t, p) => t + (kmPrevu(p as never) ?? (/VMA|Seuil|Sp|Côtes/.test(p.type) ? 11 : 5)), 0) };
      } finally { T0 = reel; }
    };
    await test("mauvaise nuit : la semaine ne monte pas, que la sortie longue tombe aujourd'hui, demain ou plus tard, reprise comprise", async () => {
      const rangs = new Set<number>(); let lues = 0;
      for (let k = 0; k < 7; k++) for (const cas of [{ km: 7, parSemaine: 6 }, { km: 13, parSemaine: 5, course: 42.2 }, { km: 10, parSemaine: 6, longue: 1.8, arret: 6, repris: 20, part: 0.4, course: 21.1 }]) {
        const o = { ...cas, jour: plusJ("2027-01-10", k) }, bonne = await poser(o), mauvaise = await poser({ ...o, nuit: true });
        if (bonne.ctx.readiness.level !== mauvaise.ctx.readiness.level) lues++;
        const rang = bonne.plan.findIndex((p) => /longue/i.test(p.type)); if (rang >= 0 && bonne.ctx.volume.retireParSautKm) rangs.add(rang);
        assert.ok(mauvaise.total <= bonne.total + 1, `${JSON.stringify(o)} : ${bonne.total} km, ${mauvaise.total} après la mauvaise nuit`);
        assert.ok(mauvaise.courses.length <= bonne.courses.length, `${JSON.stringify(o)} : une sortie de plus après la mauvaise nuit`);
      }
      assert.ok(lues > 0 && [0, 1, 2].every((r) => rangs.has(r)), `prémisse : nuits lues ${lues}, jours de la sortie longue bornée ${[...rangs]}`);
    });
    await test("la borne ne fait jamais dire « Ajoute un jour » ni « la fatigue du moment » : elle dit sa vraie raison", async () => {
      let dites = 0;
      for (let k = 0; k < 7; k++) for (const arret of [31, 33, 36]) {
        const r = await poser({ jour: plusJ("2027-01-10", k), km: 13, parSemaine: 5, arret, repris: 26, part: 0.6 });
        assert.doesNotMatch(r.texte, /Ajoute un jour|la fatigue du moment/, `J${k}, ${arret} jours d'arrêt`);
        if (/aucune sortie ne dépasse d’un coup/.test(r.texte)) dites++;
      }
      assert.ok(dites > 0, "prémisse : la borne ne raccourcit jamais assez la semaine");
    });
    await test("semaine courte : la borne est citée si elle a retiré des kilomètres, et seulement là", async () => {
      const borne = /Une limite de distance y contribue/, autre = /Ajoute un jour|la fatigue du moment|en phase de retour/;
      // Relectures du 22/12/2026 : reprises à qui l'on disait « ajoute un jour » (ou « fatigue ») quand la borne avait agi.
      for (const o of [
        { jour: "2027-01-17", km: 6, parSemaine: 6, course: 21.1, dans: 40, jours: [0, 2, 4, 6], arret: 33, repris: 26, part: 0.6 },
        { jour: "2027-01-10", km: 10, parSemaine: 5, longue: 1.8, course: 42.2, dans: 110, jours: [0, 2, 4], arret: 20, repris: 12, part: 0.5 },
        { jour: "2027-01-14", km: 16, parSemaine: 6, arret: 10, repris: 26, part: 0.3, course: 42.2, dans: 16, jours: [0, 3] },
        { jour: "2027-01-10", km: 13, parSemaine: 6, arret: 33, repris: 26, part: 0.6, course: 10, dans: 100 },
        { jour: "2027-01-14", km: 10, parSemaine: 6, jours: [0, 6], course: 21.1 },
      ]) { const r = await poser(o), nom = JSON.stringify(o); assert.match(r.texte, borne, nom); assert.doesNotMatch(r.texte, autre, nom); }
      // Depuis que les footings du retour se comptent à leur vraie taille (26/12/2026), celle-ci tient son volume : rien ne manque.
      { const r = await poser({ jour: "2027-01-12", km: 7, parSemaine: 5, arret: 33, repris: 35, part: 0.4, dans: 16 }); assert.ok(r.total >= r.ctx.volume.targetKm - 2, `${r.total} km`); assert.doesNotMatch(r.texte, borne); assert.doesNotMatch(r.texte, autre); }
      // Quatre jours libres, quatre sorties (23/12/2026) : la semaine tient, elle n'annonce plus aucun manque.
      { const r = await poser({ jour: "2027-01-16", km: 4, parSemaine: 7, arret: 6, repris: 26, course: 5, dans: 9, jours: [0, 2, 4, 6] }); assert.doesNotMatch(r.texte, borne); assert.doesNotMatch(r.texte, autre); }
      // Plans que la borne ne touche pas : la vraie cause reste dite.
      for (const o of [
        { jour: "2027-01-11", km: 13, parSemaine: 3, part: 0.6, course: 5, dans: 16 },
        { jour: "2027-01-13", km: 8, parSemaine: 5, course: 21.1, jours: [0, 2, 4], arret: 12, repris: 14, part: 0.6 },
        { jour: "2027-01-12", km: 6, parSemaine: 3, part: 0.8, dans: 9, jours: [2], mal: 2 },
      ]) { const r = await poser(o), nom = JSON.stringify(o); assert.doesNotMatch(r.texte, borne, nom); assert.match(r.texte, autre, nom); }
    });
    await test("au retour d'un arrêt, jamais « ajoute un jour » ; hors retour, le conseil reste et compte les vrais jours de course", async () => {
      // Sept jours libres, reprise après 33 jours d'arrêt : l'ancien texte disait « avec 7 jour(s) disponibles… Ajoute un jour ».
      const retours = [
        { jour: "2027-01-11", km: 13, parSemaine: 5, jours: [0, 1, 2, 3, 4, 5, 6], arret: 33, repris: 26, part: 0.6, longue: 1.8, dans: 100, course: 42.2 },
        { jour: "2027-01-16", km: 10, parSemaine: 5, jours: [0, 2, 4], arret: 33, repris: 26, part: 0.6, longue: 1.8, dans: 9, course: 10 },
        { jour: "2027-01-14", km: 10, parSemaine: 5, jours: [0, 6], arret: 10, repris: 35, part: 0.3, longue: 1.3, dans: 40 },
        { jour: "2027-01-11", km: 16, parSemaine: 6, jours: [0, 6], arret: 6, repris: 26, part: 0.5, longue: 1.8, dans: 40, course: 10 },
      ];
      let dits = 0;
      for (const o of retours) { const r = await poser(o), nom = JSON.stringify(o); assert.ok(r.ctx.weekPlan.enRetour, `prémisse, ${nom} : pas en retour`); assert.doesNotMatch(r.texte, /Ajoute un jour/, nom); if (/N’ajoute ni jour ni kilomètres/.test(r.texte)) dits++; }
      assert.equal(dits, retours.length, "la phrase du retour n'est pas dite");
      const libre = await poser({ jour: "2027-01-11", km: 13, parSemaine: 3, part: 0.6, course: 5, dans: 16 });
      assert.ok(!libre.ctx.weekPlan.enRetour); assert.match(libre.texte, /avec 3 jour\(s\) de course cette semaine.*Ajoute un jour/);
    });
    await test("mauvaise nuit : la borne ne relève pas le plafond des footings", async () => {
      // La nuit ramène la sortie longue de 22 km à 18, pile sur la borne : les footings passaient de 15,5 à 17 km.
      const r = await poser({ jour: "2027-01-17", km: 16, parSemaine: 6, course: 10, dans: 100, nuit: true }), l = r.ctx.volume.longRunKm;
      assert.equal(l, r.ctx.volume.sortieMaxKm, "prémisse : la sortie longue n'est pas sur la borne"); assert.equal(r.ctx.volume.longueAvantSautKm, l, "prémisse : la borne retire encore des kilomètres ce jour-là");
      for (const p of r.courses) if (p.type === "Endurance") assert.ok((kmPrevu(p as never) ?? 0) <= l * 0.85 + 0.25, `footing de ${kmPrevu(p as never)} km pour ${l} km de sortie longue`);
    });
    await test("petit volume : un footing ne dépasse pas la borne, même sous 25 minutes", async () => {
      let vus = 0;
      for (let k = 0; k < 7; k++) for (const km of [4, 6]) {
        const r = await poser({ jour: plusJ("2027-01-10", k), km, parSemaine: 3, arret: 20, repris: 10, part: 0.3 }), max = r.ctx.volume.sortieMaxKm!;
        for (const p of r.courses) if (p.type === "Endurance") { vus++; assert.ok((kmPrevu(p as never) ?? 0) <= max, `J${k}, ${km} km : footing de ${kmPrevu(p as never)} km, borne ${max}`); }
      }
      assert.ok(vus > 0, "prémisse : aucun footing");
    });
    await test("un coureur fatigué, gêné ou suivi par un kinésithérapeute n'est jamais poussé à courir sa sortie longue en entier", async () => {
      let vert = 0;
      for (let k = 0; k < 7; k++) for (const [nuit, mal, kine] of [[false, 0, false], [true, 0, false], [false, 1, false], [false, 0, true]] as const) {
        const r = await poser({ jour: plusJ("2027-01-10", k), km: 13, parSemaine: 6, course: 42.2, nuit, mal, kine }), dit = /cours-la en entier/.test(r.texte);
        if (kine) assert.ok(r.ctx.consignes, "prémisse : la consigne du kinésithérapeute n'est pas lue");
        if (r.ctx.readiness.level === "vert" && dit) vert++;
        if (r.ctx.readiness.level !== "vert" || mal || kine) assert.ok(!dit, `J${k}, verdict ${r.ctx.readiness.level}`);
      }
      assert.ok(vert > 0, "prémisse : la phrase ne s'affiche jamais");
    });
  }
  console.log(`\n${ok} passé(s), ${ko} échec(s)`);
  if (ko) process.exit(1);
}
main();
