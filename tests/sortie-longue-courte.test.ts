/**
 * LA SORTIE LONGUE D'UN 5 OU D'UN 10 KM (21/12/2026). Données FABRIQUÉES.
 *
 * ⚠️ CAS D'ORIGINE : objectif 5 km, 41 km par semaine, 16 km faciles courus la veille. Le plan donnait 12 km (le pic
 * d'un 5 km servait de plafond), puis 10 : une part d'intensité trop haute raccourcissait la sortie FACILE, sous le
 * motif « signaux de fatigue » et un verdict vert. Règle du directeur scientifique : 35 % de la semaine au plus,
 * jamais au-dessus de la plus longue sortie facile des 28 derniers jours ; la vitesse ne coupe plus l'endurance.
 *
 *   npx tsx tests/sortie-longue-courte.test.ts
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { buildAthleteContext, type AthleteContext } from "../src/lib/ai/coachContext";
import { buildWeekPlan, kmSortieLonguePosee } from "../src/lib/ai/autoPlan";
import { computeQualityBudget, coupeSortieLongue } from "../src/lib/coach/qualityBudget";
import { picSortieLongueCourte, referenceFacileKm } from "../src/lib/coach/sortieLongueCourte";
import { PLAN_T } from "../src/lib/ai/planI18n";
import { aujourdhui, FUSEAU_DEFAUT } from "../src/lib/time/fuseau";
import { avecAvisMedecin } from "./fixtures/avisMedecin";

let passed = 0; const fails: string[] = [];
async function test(nom: string, fn: () => void | Promise<void>) {
  try { await fn(); passed++; console.log("  ✓ " + nom); }
  catch (e) { fails.push(`${nom} — ${(e as Error).message}`); console.log("  ✗ " + nom + "\n      " + (e as Error).message); }
}
type Ligne = Record<string, unknown>;
/** Faux client PostgREST : eq, gte, lte, gt, lt, in, order, limit, single, maybeSingle. Aucune écriture. */
function fauxClient(tables: Record<string, Ligne[]>) {
  tables = avecAvisMedecin(tables); // cardiaque, hypertension : après l'avis du médecin (tests/fixtures/avisMedecin)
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
  id: "u", preferred_language: "fr", full_name: "Test", age: 30, gender: "male", weight_kg: 65, running_level: "confirme",
  days_per_week: 6, available_days: [0, 1, 2, 3, 4, 5, 6], health_conditions: [], injury_zones: [], health_declared: true,
};
const VMA = 16;
const sortie = (n: number, o: Ligne = {}) => ({
  user_id: "u", date: ilYa(n), type: "easy", sport: "run", distance_km: 10, duration_seconds: 3000,
  elevation_gain_m: 30, avg_hr: 140, max_hr: 160, tss: 55, hr_zone_seconds: [600, 2400, 0, 0, 0], ...o,
});
/** Cinq sorties faciles de `km` km par semaine sur dix semaines (environ 5 × km par semaine), sauf les jours remplacés. */
const seances = (remplace: Record<number, Ligne> = {}, km = 8) =>
  Array.from({ length: 70 }, (_, k) => k + 1).filter((n) => (n % 7 !== 3 && n % 7 !== 5) || remplace[n])
    .map((n) => sortie(n, { distance_km: km, duration_seconds: Math.round(km * 300), ...remplace[n] }));
/** Une longue FACILE : 16 km à 5'00, FC 140 (70 % de la FC max). */
const LONGUE16 = { distance_km: 16, duration_seconds: 4800, avg_hr: 140, tss: 90, hr_zone_seconds: [900, 3900, 0, 0, 0] };
/** Une sortie vive : dix-sept minutes en zone 4 et plus. */
const RAPIDE = { avg_hr: 168, tss: 85, hr_zone_seconds: [600, 300, 700, 1000, 400] };
/** Un footing trop soutenu : tout en zone 3, presque rien au-dessus. */
const SOUTENU = { avg_hr: 168, tss: 75, hr_zone_seconds: [200, 700, 2050, 50, 0] };
type Obj = { race: string; km: number; sec: number; dans: number };
const allure = (o: Obj) => { const s = Math.round(o.sec / o.km); return `${Math.floor(s / 60)}'${String(s % 60).padStart(2, "0")}`; };
async function contexte(o: Obj | null, s: Ligne[] = seances(), profil: Ligne = {}, autres: Ligne[] = []): Promise<AthleteContext> {
  const notifications = [...autres, ...(o ? [{ user_id: "u", type: "race_objective", data: {
    race: o.race, raceDate: ilYa(-o.dans), distanceKm: o.km, targetSeconds: o.sec, targetTime: `T${o.sec}`, targetPace: `${allure(o)}/km`, officielle: true } }] : [])];
  return buildAthleteContext(fauxClient({
    profiles: [{ ...PROFIL, ...profil }], performance_baselines: [{ user_id: "u", vma_kmh: VMA, max_hr: 200, resting_hr: 45, tested_at: ilYa(40) }],
    workouts: s, notifications,
  }), "u");
}
const LANGUES = ["fr", "en", "de", "es", "pt"] as const;
const CINQ: Obj = { race: "Course Test", km: 5, sec: 1140, dans: 24 };
const SEMI: Obj = { ...CINQ, km: 21.1, sec: 5400 };
const avecLongue = (o: Ligne = {}, n = 1) => seances({ [n]: { ...LONGUE16, ...o } });
/** Le cas réel : quatre sorties vives en quinze jours, assez pour dépasser 25 % du temps en zone 3 et plus. */
const VIVES = { 2: { ...RAPIDE, distance_km: 9 }, 4: { ...RAPIDE, distance_km: 9 }, 6: { ...RAPIDE, distance_km: 9 }, 9: { ...RAPIDE, distance_km: 9 } };
/** Le volume fabriqué porte ~47 km : la référence vaut 18 km faciles, pour que les 35 % de la semaine la bornent. */
const casReel = (avec16 = true, ref: Ligne = { ...LONGUE16, distance_km: 18, duration_seconds: 5400 }) =>
  seances(avec16 ? { ...VIVES, 1: ref } : VIVES, 7);
const longue = (c: AthleteContext) => buildWeekPlan(c).find((d) => /Sortie longue/.test(d.type));
const kmDe = (c: AthleteContext) => c.volume.longueLoin?.km ?? c.volume.longRunKm;
/** Séances dures du plan : qualité, VMA, seuil, côtes, allure. */
const dures = (c: AthleteContext) => buildWeekPlan(c).filter((d) => /Qualit|VMA|Seuil|Allure|Côtes|Fraction/i.test(`${d.type} ${d.title ?? ""}`)).length;
/** Kilomètres du plan, lus où le moteur les écrit (« ~N km » du détail français), comme lib/coach/rappelPremium. */
const kmPlan = (c: AthleteContext) => buildWeekPlan(c).reduce((a, d) => a + [...d.detail.matchAll(/~(\d+(?:[.,]\d+)?) km/g)].reduce((x, m) => x + Number(m[1].replace(",", ".")), 0), 0);
/** Kilomètres des footings seuls (corps « ~N km » des jours d'endurance). */
const kmFootings = (c: AthleteContext) => buildWeekPlan(c).filter((d) => /Endurance|Footing/.test(d.type))
  .reduce((a, d) => a + [...d.detail.matchAll(/~(\d+(?:[.,]\d+)?) km/g)].reduce((x, m) => x + Number(m[1].replace(",", ".")), 0), 0);
/** Footings du plan (le type d'une sortie facile). */
const footings = (c: AthleteContext) => buildWeekPlan(c).filter((d) => /Endurance|Footing/.test(d.type)).length;
/** `jours` sorties faciles de `km` km par semaine sur dix semaines, sauf les jours remplacés. */
const semaines = (km: number, jours: number, remplace: Record<number, Ligne> = {}) => {
  const repos = [3, 5, 1, 6, 2, 4, 0].slice(0, 7 - jours);
  return Array.from({ length: 70 }, (_, k) => k + 1).filter((n) => !repos.includes(n % 7) || remplace[n])
    .map((n) => sortie(n, { distance_km: km, duration_seconds: Math.round(km * 300), ...remplace[n] }));
};
/** Tirage reproductible (mulberry32) : le même germe donne les mêmes semaines. */
const tirage = (germe: number) => () => { germe |= 0; germe = (germe + 0x6d2b79f5) | 0; let t = Math.imul(germe ^ (germe >>> 15), 1 | germe);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

async function main() {
  console.log("\nSORTIE LONGUE D'UN OBJECTIF COURT");

  await test("le pic : jamais sous celui d'avant, jamais au-dessus de la référence, des 35 %, ni de 22 km", () => {
    for (const vol of [25, 30, 41, 50, 70]) for (const ref of [8, 12, 16, 25]) {
      const p = picSortieLongueCourte(12, ref, vol);
      assert.ok(p >= 12, `${vol}/${ref} : ${p} sous le pic d'avant`);
      if (p > 12) assert.ok(p <= ref && p <= vol * 0.35 && p <= 22, `${vol}/${ref} : ${p} dépasse un plafond`);
    }
    assert.equal(picSortieLongueCourte(12, 16, 41), 14, "le cas d'origine");
    assert.equal(picSortieLongueCourte(12, null, 70), 12, "sans référence, une sortie inventée");
    assert.equal(picSortieLongueCourte(12, 30, 80), 22);
    // 1 h 40 à SON allure : 25 km à 6'00 n'en valent que 16,7.
    assert.equal(Math.floor(referenceFacileKm([{ km: 25, dureeSec: 9000, facile: true }])!), 16);
    assert.equal(referenceFacileKm([{ km: 16, dureeSec: 4800, facile: false }]), null, "une sortie dure prise pour référence");
  });

  await test("la vitesse ne raccourcit plus la sortie longue ; la fatigue, si", () => {
    const n = (o: Parameters<typeof computeQualityBudget>[0]) => coupeSortieLongue(computeQualityBudget(o).naturesAllegement);
    const base = { level: "confirme", goal: "5k", phase: "DÉVELOPPEMENT", noHistory: false, pains: [], acr: 1, tsb: 0, runYears: 5, hasObjective: true, daysToRace: 24, isShortGoal: true, seancesRecentes: 20 } as unknown as Parameters<typeof computeQualityBudget>[0];
    for (const v of [{ hardTimePct: 40 }, { fadeSec: 11 }, { hardTimePct: 40, fadeSec: 11 }, { hardTimePct: 26, fadeSec: 11, decrochageDejaCompte: true }])
      assert.deepEqual(n({ ...base, ...v }), [], `${JSON.stringify(v)} coupe la sortie longue`);
    assert.deepEqual(n({ ...base, hardTimePct: 40, rpeHigh: true, rpeAvg: 8 }), ["ressenti"]);
    assert.deepEqual(n({ ...base, fadeSec: 11, pains: ["mollet"] }), ["douleur"]);
    // Peu de séances vues (4 à 7 en quatre semaines) : une seule séance dure, la sortie longue entière. Un coureur à deux sorties par
    // semaine y est en permanence (23/12/2026). Presque aucune séance vue : la prudence d'avant.
    assert.deepEqual(n({ ...base, seancesRecentes: 7 }), []); assert.equal(computeQualityBudget({ ...base, seancesRecentes: 7 }).qBudget, 1);
    assert.deepEqual(n({ ...base, seancesRecentes: 2 }), ["historique"]);
    // Le budget ne change pas : les deux motifs retirent toujours leur séance.
    const q = computeQualityBudget({ ...base, fadeSec: 11 });
    assert.equal(q.easeReasons.length, q.naturesAllegement.length, "un motif sans nature");
    assert.ok(q.qBudget < computeQualityBudget(base).qBudget, "le décrochage ne retire plus de séance");
  });

  await test("l'allongement ne prend jamais la place du dernier footing (cas trouvé par le directeur scientifique)", async () => {
    // 9 km × 5 jours, une sortie facile de 16 km avant-hier, un 5 km dans 30 jours (n° 257 du tirage, garde retirée).
    const o = { ...CINQ, dans: 30, sec: 1140 };
    const ref = { ...LONGUE16, distance_km: 16, duration_seconds: 4800 };
    const avec = await contexte(o, semaines(9, 5, { 2: ref })), sans = await contexte(o, semaines(9, 5, { 2: { ...ref, avg_hr: null } }));
    assert.ok(avec.volume.longRunAvantAllongementKm != null && footings(sans) >= 1, `montage : ${JSON.stringify(avec.volume)}, ${buildWeekPlan(sans).map((d) => d.type).join(", ")}`);
    assert.ok(footings(avec) >= 1, `plus aucun footing : ${buildWeekPlan(avec).map((d) => d.type).join(", ")}`);
    assert.ok(dures(avec) <= dures(sans), "une séance dure de plus");
    // La phrase : la garde ne mord pas tous les jours de la semaine (le plan glisse), on cherche une course qui la déclenche.
    // La phrase dit vrai, dans les deux sens : elle accompagne une sortie longue arrêtée sous celle du contexte, et
    // seulement elle. La garde ne mord pas tous les jours de départ (le plan glisse) : chaque cas se juge seul.
    for (const [dans, kmS, jours] of [[30, 9, 5], [33, 9, 5], [36, 9, 5], [30, 8, 6], [33, 8, 6], [30, 10, 5], [33, 10, 5], [30, 7, 6], [30, 9, 6], [30, 12, 4]]) {
      const c = await contexte({ ...o, dans }, semaines(kmS, jours, { 2: ref })), l = longue(c);
      if (!l) continue;
      assert.ok(footings(c) >= 1 || footings(await contexte({ ...o, dans }, semaines(kmS, jours, { 2: { ...ref, avg_hr: null } }))) === 0, `J-${dans}, ${kmS} km × ${jours} : plus aucun footing`);
      const km = Number(l.tags.map((g) => g.match(/^(\d+(?:[.,]\d+)?) km$/)?.[1]).find(Boolean)?.replace(",", ".") ?? NaN);
      assert.ok(Number.isFinite(km), `montage : aucune étiquette de kilomètres (${l.tags.join(", ")})`);
      const arretee = !c.weekPlan.eased && km < c.volume.longRunKm;
      assert.equal(kmSortieLonguePosee(buildWeekPlan(c)), km, `J-${dans} : le calendrier ne lit pas la séance posée`);
      assert.equal(l.why.includes(PLAN_T.fr.longGardeFooting.trim()), arretee, `J-${dans}, ${kmS} km × ${jours} : ${km} km pour ${c.volume.longRunKm}, phrase ${!arretee ? "en trop" : "absente"}`);
    }
  });

  await test("tirage de semaines au hasard : jamais une séance dure de plus, jamais sans footing, total tenu, longue bornée", async () => {
    const N = Number(process.env.TIRAGE_N ?? 400), hasard = tirage(Number(process.env.TIRAGE_GERME ?? 20261221));
    const ecarts: string[] = []; let allongees = 0, memesDures = 0;
    for (let k = 0; k < N; k++) {
      const km = 4 + Math.floor(hasard() * 11), jours = 3 + Math.floor(hasard() * 5), refKm = 8 + Math.floor(hasard() * 19), quand = 1 + Math.floor(hasard() * 27);
      const o = { ...CINQ, km: hasard() < 0.5 ? 5 : 10, sec: 0, dans: 10 + Math.floor(hasard() * 71) }; o.sec = Math.round(o.km * 228);
      const ref = { ...LONGUE16, distance_km: refKm, duration_seconds: refKm * 300 };
      const [avec, sans] = await Promise.all([contexte(o, semaines(km, jours, { [quand]: ref })), contexte(o, semaines(km, jours, { [quand]: { ...ref, avg_hr: null } }))]);
      const cas = `#${k} ${km} km × ${jours} j, réf ${refKm} km à J-${quand}, ${o.km} km à J+${o.dans}`;
      if (kmDe(avec) !== kmDe(sans)) { allongees++; if (dures(avec) === dures(sans)) memesDures++; }
      if (dures(avec) > dures(sans)) ecarts.push(`${cas} : une séance dure de plus`);
      if (footings(sans) >= 1 && footings(avec) === 0) ecarts.push(`${cas} : plus aucun footing`);
      // Les kilomètres ajoutés viennent des footings ou d'une place que la semaine laissait vide (footings plafonnés par
      // la sortie longue d'avant) : à séances dures égales, les footings ne grossissent jamais, et la semaine ne grandit
      // pas plus que la sortie longue.
      if (dures(avec) === dures(sans) && kmFootings(avec) > kmFootings(sans) + 1) ecarts.push(`${cas} : footings ${kmFootings(avec)} contre ${kmFootings(sans)} km`);
      if (dures(avec) === dures(sans) && kmPlan(avec) - kmPlan(sans) > Math.max(2, kmDe(avec) - kmDe(sans))) ecarts.push(`${cas} : total ${kmPlan(avec)} contre ${kmPlan(sans)}`);
      if (kmDe(avec) > Math.max(kmDe(sans), Math.min(refKm, Math.floor(avec.volume.targetKm * 0.35)))) ecarts.push(`${cas} : ${kmDe(avec)} km au-dessus de la référence ou des 35 %`);
    }
    // Seuls le corps de la sortie longue et des footings s'écrivent « ~N km » : les séances dures, égales, n'y comptent pas.
    assert.ok(kmPlan(await contexte(CINQ)) >= 5, "montage : le total du plan ne se lit pas");
    assert.ok(memesDures >= N / 20, `montage : ${memesDures} allongées à séances dures égales, où le total se compare`);
    assert.ok(allongees >= N / 10, `montage : ${allongees} sorties longues allongées sur ${N}`);
    assert.deepEqual(ecarts.slice(0, 8), [], `${ecarts.length} écart(s) sur ${N}`);
  });

  await test("le calendrier annonce la sortie longue posée, pas celle du contexte d'avant la garde", async () => {
    const src = readFileSync("src/lib/ai/autoCoach.ts", "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
    const ligne = src.match(/^\s*longRunKm:[^\n]*(?:\n\s*:[^\n]*)*/m)?.[0] ?? "";
    // Depuis le 23/12/2026, la liste lue est celle des séances POSÉES, jour gelé compris (plus `week`, dont l'« aujourd'hui » est recalculé).
    assert.match(ligne, /kmSortieLonguePosee\(\(poseesLues \?\? aVenirPosees\)\.map\(/, `le calendrier ne lit pas la séance posée : ${ligne}`);
    // Le scénario du directeur scientifique : 4 km × 7 jours, une sortie facile de 24 km avant-hier, un 5 km dans 40 jours.
    const c = await contexte({ ...CINQ, dans: 40 }, semaines(4, 7, { 2: { ...LONGUE16, distance_km: 24, duration_seconds: 7200 } }));
    const l = longue(c)!;
    assert.ok(l.tags.includes(`${kmSortieLonguePosee(buildWeekPlan(c))} km`), `étiquette ${l.tags.join(", ")}`);
    assert.equal(kmSortieLonguePosee([]), null);
  });

  await test("le cas d'origine : 35 % de la semaine, aucune coupe, aucun bloc, même budget de qualité", async () => {
    const avec = await contexte(CINQ, casReel()), sans = await contexte(CINQ, casReel(false));
    assert.ok(avec.weekPlan.eased && avec.readiness.level === "vert", `montage : allègement ${avec.weekPlan.eased}, verdict ${avec.readiness.level}`);
    assert.equal(avec.volume.longRunEased, false, "la vitesse raccourcit encore la sortie longue");
    assert.ok(kmDe(sans) <= 12, `montage : sans la longue de 16 km, ${kmDe(sans)} km`);
    assert.equal(kmDe(avec), Math.floor(avec.volume.targetKm * 0.35));
    assert.ok(kmDe(avec) > 12 && kmDe(avec) < 18, `montage : ${kmDe(avec)} km sur ${avec.volume.targetKm}`);
    assert.equal(avec.volume.longRunAvantAllongementKm, 12);
    assert.equal(avec.weekPlan.qBudget, sans.weekPlan.qBudget, "l'allongement change le budget de qualité");
    assert.ok(dures(avec) <= dures(sans), "une séance dure de plus");
    const l = longue(avec)!;
    assert.equal(l.type, "Sortie longue");
    assert.ok(!/RACCOURCIE|signaux de fatigue/.test(l.why), l.why);
    assert.ok(l.why.includes(PLAN_T.fr.longPartSemaine.trim()), `le tiers de la semaine n'est pas dit : ${JSON.stringify(avec.volume)} ${l.why}`);
    // Bornée par la sortie déjà courue, et non par la semaine : la phrase du tiers serait fausse.
    const parRef = await contexte(CINQ, casReel(true, { ...LONGUE16, distance_km: 14, duration_seconds: 4200 }));
    assert.equal(kmDe(parRef), 14, "montage : la référence de 14 km borne");
    assert.ok(!longue(parRef)!.why.includes(PLAN_T.fr.longPartSemaine.trim()), "« un tiers de ta semaine » sous une sortie bornée par la référence");
    // Des jours bloqués réduisent la semaine : les 35 % se comptent sur elle, pas sur la feuille de route.
    const bloques = [1, 2, 3, 4].map((k) => ({ user_id: "u", type: "jour_bloque", data: { date: ilYa(-k) } }));
    const petite = await contexte(CINQ, casReel(), {}, bloques);
    assert.ok(petite.volume.targetKm < avec.volume.targetKm, `montage : ${petite.volume.targetKm} km`);
    assert.ok(kmDe(petite) <= Math.max(12, Math.floor(petite.volume.targetKm * 0.35)), `${kmDe(petite)} km pour une semaine de ${petite.volume.targetKm}`);
    assert.equal(petite.macroPlan[0]?.longRunKm, petite.volume.longRunPlanned, "la feuille de route annonce une autre sortie longue que le plan");
  });

  await test("les kilomètres ajoutés restent faciles : le bloc et le finish se calculent sur 12 km", async () => {
    const c = await contexte(CINQ, avecLongue());
    assert.ok(c.volume.longRunAvantAllongementKm === 12 && c.volume.longRunKm > 12 && !c.weekPlan.eased, `montage : ${JSON.stringify(c.volume)}`);
    const l = longue(c)!;
    assert.match(l.detail, /\b3 km\b/, `le bloc n'est pas celui de 12 km : ${l.detail}`);
    for (const m of l.detail.matchAll(/(\d+) km à/g)) assert.ok(Number(m[1]) <= 3, `bloc de ${m[1]} km : ${l.detail}`);
  });

  await test("une sortie de référence refusée : dure, trail, trop vieille, sans FC, ou course", async () => {
    for (const [nom, o, n] of [["dure", { avg_hr: 176, hr_zone_seconds: [300, 1200, 1500, 1500, 300] }, 1], ["dure par ses zones", { avg_hr: 150, hr_zone_seconds: [600, 2000, 500, 1200, 500] }, 1],
      ["trail", { type: "trail" }, 1],
      ["vieille", {}, 30], ["sans FC", { avg_hr: null, hr_zone_seconds: null }, 1], ["dénivelé", { elevation_gain_m: 400 }, 1]] as [string, Ligne, number][]) {
      const c = await contexte(CINQ, avecLongue(o, n));
      assert.equal(c.volume.longRunAvantAllongementKm, undefined, `${nom} : allongée`);
      assert.ok(kmDe(c) <= 12, `${nom} : ${kmDe(c)} km`);
    }
  });

  await test("hors de la règle : semi, cadre de santé, affûtage, reprise après un arrêt", async () => {
    assert.equal((await contexte(SEMI, avecLongue())).volume.longRunAvantAllongementKm, undefined, "un semi");
    // 18 km : un pic de 16 km, sous une sortie facile de 20 km et une semaine qui en porterait 21.
    const dixHuit = await contexte({ ...CINQ, km: 18, sec: 4500 }, seances({ 1: { ...LONGUE16, distance_km: 20, duration_seconds: 6000 } }, 9));
    assert.equal(dixHuit.volume.longRunAvantAllongementKm, undefined, `au-delà de 15 km : ${JSON.stringify(dixHuit.volume)}`);
    assert.equal((await contexte(CINQ, avecLongue(), { health_conditions: ["cardiaque"] })).volume.longRunAvantAllongementKm, undefined, "cadre de santé");
    for (const dans of [6, 9, 12]) {
      const affutage = await contexte({ ...CINQ, dans }, avecLongue());
      // Pour un 5 km, l'affûtage est la seule semaine de course : la feuille de route n'y pose aucune sortie longue.
      for (const w of affutage.macroPlan.filter((x) => x.phase === "Affûtage")) assert.equal(w.longRunKm, 0, `affûtage à J-${dans} : ${w.longRunKm} km`);
      if (dans <= 6) assert.equal(affutage.volume.longRunAvantAllongementKm, undefined, `semaine de course à J-${dans}`);
    }
    assert.ok((await contexte({ ...CINQ, dans: 16 }, avecLongue())).macroPlan.some((w) => w.phase === "Affûtage"), "montage : aucune semaine d'affûtage");
    // Douze jours sans courir avant la longue d'hier : une reprise.
    const reprise = seances(Object.fromEntries([[1, LONGUE16], ...Array.from({ length: 12 }, (_, k) => [k + 2, { sport: "ride" }])]));
    assert.equal((await contexte(CINQ, reprise.filter((w) => w.sport === "run"))).volume.longRunAvantAllongementKm, undefined, "reprise");
  });

  await test("le volume de la semaine reste celui du plan, d'un petit à un grand coureur", async () => {
    for (const km of [5, 8, 12, 14]) {
      // Le jumeau court la même sortie de 16 km, sans FC : même volume, aucune référence.
      const avec = await contexte(CINQ, seances({ 1: LONGUE16 }, km)), sans = await contexte(CINQ, seances({ 1: { ...LONGUE16, avg_hr: null } }, km));
      if (avec.volume.longRunAvantAllongementKm != null) assert.ok(kmDe(avec) <= Math.floor(avec.volume.targetKm * 0.35), `${km} km/sortie : ${kmDe(avec)}`);
      assert.ok(dures(avec) <= dures(sans), `${km} km/sortie : une séance dure de plus`);
      if (dures(avec) === dures(sans)) assert.ok(kmFootings(avec) <= kmFootings(sans) + 1 && kmPlan(avec) - kmPlan(sans) <= Math.max(2, kmDe(avec) - kmDe(sans)), `${km} km/sortie : ${kmPlan(avec)} contre ${kmPlan(sans)} km`);
      assert.ok(footings(avec) >= Math.min(1, footings(sans)), `${km} km/sortie : plus aucun footing`);
    }
  });

  await test("le motif dit ce qui coupe, jamais « fatigue » par défaut, dans les 5 langues", () => {
    for (const l of LANGUES) assert.doesNotMatch(PLAN_T[l].motifDefaut, /fatigue|fatiga|fadiga|Ermüdung/i, l);
    for (const l of LANGUES) assert.doesNotMatch(PLAN_T[l].longWhyRaccourcie("10", "12", "x"), /charge|load|Belastung|carga/i, l);
    // Sans les commentaires (sans couper « :// ») : un commentaire ne prouve rien.
    const src = readFileSync("src/lib/ai/autoPlan.ts", "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
    assert.match(src, /ctx\.volume\.motifsCoupe\?\.length \? ctx\.volume\.motifsCoupe\[0\]/, "la séance ne lit plus le vrai motif");
  });

  console.log(`\n${passed} test(s) passé(s), ${fails.length} échec(s)`);
  if (fails.length) { for (const f of fails) console.log("  ✗ " + f); process.exit(1); }
}
main().catch((e) => { console.error(e); process.exit(1); });
