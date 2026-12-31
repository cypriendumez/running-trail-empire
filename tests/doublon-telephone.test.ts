/**
 * UNE COURSE SUIVIE PAR LE TÉLÉPHONE ET PAR LA MONTRE NE COMPTE QU'UNE FOIS (25/12/2026).
 *
 * Montre d'abord : `/api/workouts/log` ajoutait la course du téléphone à côté. Téléphone d'abord : les deux synchros
 * d'intervals.icu ajoutaient celle de la montre. Une première version réunissait deux courses SEMBLABLES du même jour, et en
 * perdait une : seule l'heure de départ (`workouts.debut`, migration 065) décide. Les VRAIES routes tournent sur une base de poche.
 *
 *   npx tsx tests/doublon-telephone.test.ts
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { tempsCommun, joursVoisins, memeSortie, debutTelephone, debutActivite, reserveTelephone, sansVides } from "../src/lib/enregistrer/dejaMontre";
import { _figerJourCoupure } from "../src/lib/intervals/auth";

// Clé de démonstration « k » : refusée depuis le 31/12/2026, elle se juge donc la veille (le test rougissait seul ce jour-là).
_figerJourCoupure("2026-12-30");

type Ligne = Record<string, unknown>;
let passed = 0; const fails: string[] = [];
async function test(nom: string, fn: () => void | Promise<void>) {
  try { await fn(); passed++; console.log("  ✓ " + nom); } catch (e) { fails.push(nom); console.log("  ✗ " + nom + "\n      " + (e as Error).message); }
}
const JOUR = "2026-12-20", h = (x: number) => new Date(Date.parse(`${JOUR}T00:00:00Z`) + x * 3600_000).toISOString(), ms = (x: number) => Date.parse(h(x));
Date.now = () => ms(20); // les routes lisent l'heure : le jour du test ne doit pas vieillir

let tables: Record<string, Ligne[]> = {}, sansColonne = false, sansMarque = false, panneMarque = false, panne = false, panneTrace = false, n = 0;
const base = {
  auth: { getUser: async () => ({ data: { user: { id: "u", app_metadata: {} } } }) },
  rpc: async () => ({ data: null, error: null }),
  from(nom: string) {
    const t = (tables[nom] ??= []), filtres: ((l: Ligne) => boolean)[] = []; let faire: (() => unknown) | null = null, cols = "", ecrit: unknown = null, estMaj = false;
    const q: Record<string, unknown> = {};
    const rendre = () => {
      if (panneMarque && cols === "du_telephone") return { data: null, error: { code: "57014", message: "panne" } };
      if (sansColonne && /debut|du_telephone/.test(cols + JSON.stringify(ecrit))) return { data: null, error: { code: ecrit ? "PGRST204" : "42703", message: "colonne absente" } };
      if (sansMarque && /du_telephone/.test(cols + JSON.stringify(ecrit))) return { data: null, error: { code: ecrit ? "PGRST204" : "42703", message: "colonne absente" } };
      if (panne && !ecrit && cols.includes("debut")) return { data: null, error: { code: "57014", message: "panne" } };
      if (panneTrace && !ecrit && cols === "points") return { data: null, error: { code: "57014", message: "panne" } };
      const cle = ecrit && nom === "workouts" && !Array.isArray(ecrit) ? (ecrit as Ligne).external_id : null;
      if (cle && t.some((l) => l.external_id === cle && !(estMaj && filtres.every((f) => f(l))))) return { data: null, error: { code: "23505", message: "déjà là" } };
      return faire ? { data: faire(), error: null } : { data: t.filter((l) => filtres.every((f) => f(l))), error: null };
    };
    const un = async () => { const r = rendre(); return { ...r, data: (r.data as Ligne[] | null)?.[0] ?? null }; };
    Object.assign(q, {
      select: (c = "") => { cols = c; return q; }, order: () => q, limit: () => q, or: () => q, neq: () => q, ilike: () => q, contains: () => q,
      eq: (c: string, v: unknown) => { filtres.push((l) => l[c] === v); return q; }, in: (c: string, v: unknown[]) => { filtres.push((l) => v.includes(l[c])); return q; },
      gte: (c: string, v: string) => { filtres.push((l) => String(l[c]) >= v); return q; }, lte: (c: string, v: string) => { filtres.push((l) => String(l[c]) <= v); return q; },
      gt: () => q, lt: () => q, is: (c: string) => { filtres.push((l) => l[c] == null); return q; }, not: (c: string, op: string, v: string | null) => { filtres.push((l) => op === "like" ? !String(l[c]).startsWith(String(v).replace("%", "")) : l[c] != null); return q; },
      insert: (v: Ligne | Ligne[]) => { ecrit = v; faire = () => [v].flat().map((x) => { const l = { id: `n${++n}`, ...x }; t.push(l); return l; }); return q; },
      update: (v: Ligne) => { ecrit = v; estMaj = true; faire = () => { const c = t.filter((l) => filtres.every((f) => f(l))); c.forEach((l) => Object.assign(l, v)); return c; }; return q; },
      upsert: (v: Ligne | Ligne[], o: { onConflict?: string; ignoreDuplicates?: boolean } = {}) => { ecrit = v; faire = () => [v].flat().map((x) => {
        const la = t.find((l) => (o.onConflict ?? "id").split(",").every((c) => l[c] === x[c])); if (!la) t.push({ ...x }); else if (!o.ignoreDuplicates) Object.assign(la, x); return x; }); return q; },
      single: un, maybeSingle: un, range: () => q, then: (ok: (r: unknown) => unknown) => Promise.resolve(rendre()).then(ok),
    });
    return q;
  },
};
const poser = (m: string, exports: object) => { const c = require.resolve(m); require.cache[c] = { id: c, filename: c, loaded: true, exports } as never; };
// La session du coureur n'a pas le droit d'écrire dans `error_logs` : seul le client admin le peut.
const refuse = { data: null, error: { code: "42501", message: "row-level security" } }, ferme: Record<string, unknown> = {};
for (const m of ["select", "eq", "is", "gte", "limit", "insert"]) ferme[m] = () => ferme;
ferme.then = (ok: (r: unknown) => unknown) => Promise.resolve(refuse).then(ok);
const session = { ...base, from: (nom: string) => nom === "error_logs" ? ferme : base.from(nom) };
poser("../src/lib/supabase/server", { createClient: async () => session });
poser("../src/lib/supabase/admin", { createAdminClient: () => base });
poser("../src/lib/trail/altitude", { chargerProfil: async (p: unknown[]) => ({ altitudes: p.map(() => 100), gain: 77, perte: 66 }) });

const consentement = require.resolve("../src/lib/auth/consentement");
poser(consentement, { ...require(consentement), aConsenti: () => true });

const montre = (o: Ligne = {}): Ligne => ({ id: "m", user_id: "u", date: JOUR, title: "Lille", external_id: "polar:A", source: "garmin", sport: "run", duration_seconds: 3600, distance_km: 12, debut: h(8), elevation_gain_m: null, avg_hr: 150, ...o });
const tel = (o: Ligne = {}): Ligne => montre({ id: "t", title: "Course 12 km", external_id: null, source: "phone_gps", duration_seconds: 3630, distance_km: 12.1, elevation_gain_m: 180, avg_hr: null, ...o });
const track = Array.from({ length: 30 }, (_, i) => [50 + i / 1000, 3]), temps = track.map((_, i) => i * 60);

/** Un tracé enregistré de `m` points, 111 m entre deux ; `fc` : celui de la montre. */
const pts = (m: number, fc: number | null = null) => Array.from({ length: m }, (_, i) => [50 + i / 1000, 3, i * 60, null, fc, null, null]);
const trace = (o: Ligne = {}): Ligne => ({ workout_id: "t", user_id: "u", points: pts(18), has_gps: true, du_telephone: true, ...o });
const vrai = globalThis.fetch;
const flux = (gps: boolean) => gps ? [{ type: "latlng", data: [50, 50.01, 50.02], data2: [3, 3, 3] }, { type: "time", data: [0, 60, 120] }, { type: "heartrate", data: [140, 150, 160] }] : [{ type: "time", data: [0, 60] }];

(async () => {
  const { POST } = require("../src/app/api/workouts/log/route") as typeof import("../src/app/api/workouts/log/route");
  const enregistrer = async (enBase: Ligne[], o: Ligne = {}, autres: Record<string, Ligne[]> = {}) => {
    tables = { workouts: enBase, ...autres };
    const r = await POST(new Request("https://pacevo.fr/api/workouts/log", { method: "POST", body: JSON.stringify({ title: "Course 12 km", distanceKm: 12.1, durationSeconds: 3630, date: JOUR, sport: "course", debut: ms(8), track, temps, ...o }) }));
    return { statut: r.status, corps: await r.json() as Ligne, ids: tables.workouts.map((w) => w.id) };
  };

  console.log("\nLa règle : l'heure, rien d'autre");
  await test("deux enregistrements se recouvrent, ou ce sont deux sorties ; sans les deux heures, on ne sait pas", () => {
    const c = (d: number, s: number, sport = "run", km: number | null = 12) => ({ debut: h(d), duration_seconds: s, sport, distance_km: km });
    assert.equal(tempsCommun(c(8, 3600), c(8.05, 3600)), 3420); assert.equal(tempsCommun(c(8, 3600), c(8, 7200)), 3600, "pause coupée par un seul appareil");
    assert.equal(tempsCommun(c(8, 7200), c(8, 16000)), 7200, "longue pause"); assert.equal(tempsCommun(c(8, 3600), c(8, 3500, "run", null)), 3500, "sans distance, la durée"); assert.equal(tempsCommun(c(8, 3600), c(8, 3600, "run", 10.3)), 3600);
    for (const [nom, a, b] of [["aller puis retour", c(8, 720), c(8.25, 740)], ["autre sport", c(8, 3600), c(8, 3600, "bike")], ["fin de l'un, début de l'autre", c(8, 3600), c(8.9, 3600)], ["montre morte à mi-course", c(8, 3600), c(8, 1900, "run", 6)], ["morte, sans distance", c(8, 3600, "run", null), c(8, 1900, "run", 6)]] as const) assert.equal(tempsCommun(a, b), 0, nom);
    for (const x of [{ ...c(8, 3600), debut: null }, { ...c(8, 3600), debut: "x" }, c(8, 0)]) { assert.equal(tempsCommun(x, c(8, 3600)), null); assert.equal(tempsCommun(c(8, 3600), x), null); }
    const l = [{ id: "a", ...c(8.3, 3600) }, { id: "b", ...c(8.01, 3600) }]; for (const x of [l, [...l].reverse()]) assert.equal(memeSortie(x, c(8, 3600))?.id, "b");
    assert.equal(memeSortie(l, c(18, 3600)), null);
    assert.deepEqual(joursVoisins(["2026-12-31", "2027-01-01"]), ["2026-12-30", "2026-12-31", "2027-01-01", "2027-01-02"]);
    const r = reserveTelephone([l[1]]); assert.deepEqual([r(c(8, 3600)), r(c(8, 3600))], ["b", undefined], "une ligne ne se cède qu'une fois");
  });
  await test("les heures se lisent en temps universel, et une heure absurde est inconnue", () => {
    assert.equal(debutTelephone(ms(8), ms(9)), h(8)); for (const x of [undefined, "8h", ms(10), ms(8) - 400 * 86_400_000, 0, NaN, 1e300, -1e300]) assert.equal(debutTelephone(x, ms(9)), null, String(x));
    assert.equal(debutActivite(`${JOUR}T08:00:00`), h(8)); assert.equal(debutActivite(`${JOUR}T10:00:00+02:00`), h(8)); assert.equal(debutActivite(h(8)), h(8)); for (const x of [null, "x", 3]) assert.equal(debutActivite(x), null);
    assert.deepEqual(sansVides({ distance_km: null, avg_hr: 0, title: null }), { avg_hr: 0, title: null });
  });

  console.log("\nLa montre d'abord (/api/workouts/log)");
  for (const id of ["polar:A", "i1"]) await test(`déjà reçue (${id}) : une seule séance, la FC de la montre reste, le tracé et le dénivelé manquants arrivent`, async () => {
    const r = await enregistrer([montre({ external_id: id })]);
    assert.deepEqual([r.statut, r.corps, r.ids], [200, { ok: true, id: "m" }, ["m"]]);
    const w = tables.workouts[0]; assert.deepEqual([w.avg_hr, w.duration_seconds, w.distance_km, w.elevation_gain_m, w.elevation_loss_m], [150, 3600, 12, 77, 66]);
    assert.deepEqual(tables.activity_tracks.map((x) => [x.workout_id, x.du_telephone]), [["m", true]], "le tracé de la montre ne pourrait plus le remplacer");
  });
  await test("le dénivelé (même nul) et le tracé de la montre ne sont jamais réécrits ; une montre sans distance reçoit celle du téléphone", async () => {
    await enregistrer([montre({ elevation_gain_m: 0 })], {}, { activity_tracks: [{ workout_id: "m", points: pts(27, 150) }] });
    assert.equal(tables.workouts[0].elevation_gain_m, 0); assert.deepEqual(tables.activity_tracks, [{ workout_id: "m", points: pts(27, 150) }]);
    await enregistrer([montre({ distance_km: null })]); assert.deepEqual([tables.workouts[0].distance_km, tables.workouts[0].avg_pace_min_km], [12.1, 5]);
  });
  await test("montre sans GPS : le tracé du téléphone remplit la ligne vide, et l'import ne le redemande pas", async () => {
    await enregistrer([montre({ external_id: "i1", distance_km: null })], {}, { activity_tracks: [{ workout_id: "m", points: [], has_gps: false, du_telephone: false }] });
    const [x] = tables.activity_tracks; assert.ok((x.points as unknown[]).length > 1); assert.deepEqual([x.has_gps, x.du_telephone], [true, false]);
    await enregistrer([montre()], {}, { activity_tracks: [{ workout_id: "m", points: pts(10, 150), has_gps: true, du_telephone: false }] });
    const [y] = tables.activity_tracks; assert.ok((y.points as number[][]).at(-1)![0] > 50.028, "un bout du parcours cachait le tracé entier du téléphone"); assert.equal(y.du_telephone, false);
  });
  await test("autour de minuit, le jour ne sépare pas la même course ; une lecture en panne se voit et n'empêche rien", async () => {
    assert.deepEqual((await enregistrer([montre({ date: "2026-12-19" })])).ids, ["m"]);
    panne = true; try { const r = await enregistrer([montre()]); assert.deepEqual([r.statut, r.ids.length], [200, 2]); assert.match(JSON.stringify(tables.error_logs), /doublon non vérifié/); } finally { panne = false; }
    await enregistrer([tel()]); assert.deepEqual([tables.workouts.length, tables.activity_tracks[0].du_telephone], [1, true], "renvoi : la montre pourra donner son tracé");
  });
  await test("tracé de la montre illisible : rien n'est écrasé, et l'échec se voit", async () => {
    panneTrace = true; try { const r = await enregistrer([montre()], {}, { activity_tracks: [{ workout_id: "m", points: pts(2, 150), has_gps: true }] }); assert.equal(r.statut, 200); } finally { panneTrace = false; }
    assert.deepEqual(tables.activity_tracks[0].points, pts(2, 150)); assert.match(JSON.stringify(tables.error_logs), /Tracé non enregistré/);
  });
  await test("une AUTRE course entre toujours, avec son heure", async () => {
    for (const [nom, w, o] of [
      ["montre du matin, téléphone le soir", {}, { debut: ms(18) }], ["téléphone du matin envoyé après la montre du soir", { debut: h(18) }, {}], ["vélo", { sport: "bike" }, {}],
      ["autre coureur", { user_id: "v" }, {}], ["saisie à la main", { external_id: null }, {}], ["montre morte à mi-course", { duration_seconds: 1900, distance_km: 6 }, {}], ["heure de la montre inconnue", { debut: null }, {}],
    ] as [string, Ligne, Ligne][]) { const r = await enregistrer([montre(w)], o); assert.equal(r.ids.length, 2, nom); assert.equal(tables.workouts[1].debut, new Date((o.debut as number) ?? ms(8)).toISOString(), nom); }
    const r = await enregistrer([montre()], { debut: undefined }); assert.equal(r.ids.length, 2, "ancienne version de l'appli"); assert.ok(!("debut" in tables.workouts[1]));
    assert.equal(tables.activity_tracks[0].du_telephone, true, "la montre arrivée ensuite ne pourrait plus donner son tracé");
  });
  await test("renvoyée après une coupure : toujours une seule ; migration 065 pas passée : tout s'enregistre comme avant", async () => {
    await enregistrer([montre()]); assert.deepEqual((await enregistrer(tables.workouts)).ids, ["m"]);
    sansColonne = true; try { const r = await enregistrer([montre()]); assert.deepEqual([r.statut, r.ids.length, tables.activity_tracks.length, "debut" in tables.workouts[1], "du_telephone" in tables.activity_tracks[0]], [200, 2, 1, false, false]); } finally { sansColonne = false; }
  });

  console.log("\nLe téléphone d'abord (intervals.icu)");
  const act = (o: Ligne = {}): Ligne => ({ id: "i1", type: "Run", name: "Lille", start_date: h(8), start_date_local: `${JOUR}T09:00:00`, moving_time: 3600, elapsed_time: 3600, distance: 12000, average_heartrate: 150, total_elevation_gain: 190, ...o });
  const { syncIntervalsForUser } = require("../src/lib/intervals/syncUser") as typeof import("../src/lib/intervals/syncUser");
  const { GET } = require("../src/app/api/intervals/sync/route") as { GET: (r: Request) => Promise<Response> };
  const chemins: [string, () => Promise<number>][] = [
    ["synchro serveur", async () => (await syncIntervalsForUser(base as never, { userId: "u", athleteId: "i9", apiKey: "k" })).synced],
    ["synchro du navigateur", async () => { const r = await GET(new Request("https://pacevo.fr/api/intervals/sync?oldest=2026-12-19&newest=2026-12-21")); const c = await r.json() as { freshWorkouts?: number }; assert.equal(r.status, 200, JSON.stringify(c)); return Number(c.freshWorkouts); }],
  ];
  for (const [nom, lancer] of chemins) {
    const passer = async (enBase: Ligne[], acts: Ligne[], fois = 1) => {
      tables = { workouts: enBase, profiles: [{ id: "u", intervals_api_key: "k", intervals_athlete_id: "i9", intervals_icu_id: "i9" }] };
      globalThis.fetch = (async (u: unknown) => new Response(JSON.stringify(/\/activities/.test(String(u)) ? acts : []), { status: 200 })) as never;
      try { return (await Promise.all(Array.from({ length: fois }, lancer))).reduce((a, b) => a + b, 0); } finally { globalThis.fetch = vrai; }
    };
    await test(`${nom} : la montre reprend la course du téléphone, et le plan est à revoir une seule fois`, async () => {
      assert.equal(await passer([tel()], [act()]), 1);
      assert.deepEqual(tables.workouts.map((w) => [w.id, w.external_id, w.avg_hr, w.elevation_gain_m]), [["t", "i1", 150, 190]]);
      assert.equal(await passer(tables.workouts, [act()]), 0, "au passage suivant, ce n'est plus du neuf"); assert.equal(tables.workouts.length, 1);
      assert.equal(await passer([tel()], [act()], 2), 1, "deux synchros en même temps"); assert.equal(tables.workouts.length, 1);
      assert.equal(await passer([tel({ date: "2026-12-19", created_at: h(1) })], [act()]), 1); assert.equal(tables.workouts.length, 1, "minuit"); assert.ok(String(tables.workouts[0].created_at) > h(1), "arrivée tard, elle n'était jamais analysée d'office");
      assert.equal(await passer([tel(), montre({ external_id: "i1", date: "2026-11-01", avg_hr: 1 })], [act()]), 0, "déjà en base à une autre date"); assert.deepEqual(tables.workouts.map((w) => [w.id, w.external_id, w.avg_hr]), [["t", null, null], ["m", "i1", 150]]);
      panne = true; try { assert.equal(await passer([tel()], [act()]), 1); assert.match(JSON.stringify(tables.error_logs), /doublon non vérifié/); } finally { panne = false; }
    });
    await test(`${nom} : une montre sans GPS n'efface ni la distance ni le dénivelé du téléphone, ce jour-là et ensuite`, async () => {
      const nue = act({ distance: null, total_elevation_gain: null, average_heartrate: null }); await passer([tel({ avg_hr: 141 })], [nue]); await passer(tables.workouts, [nue]);
      assert.deepEqual(tables.workouts.map((w) => [w.external_id, w.distance_km, w.elevation_gain_m, w.avg_hr]), [["i1", 12.1, 180, 141]]);
    });
    await test(`${nom} : une autre course reste à part, et porte son heure`, async () => {
      // Montre lancée 20 min avant de courir, puis oubliée en pause : même réponse que quand la montre arrive d'abord.
      const pause = { start_date: h(8), moving_time: 1800, elapsed_time: 40_000, distance: 6000 }, court = { debut: h(8 + 1 / 3), duration_seconds: 1810, distance_km: 6.05 };
      assert.equal(await passer([tel(court)], [act(pause)]), 1); assert.equal(tables.workouts.length, 2);
      assert.equal((await enregistrer([montre({ duration_seconds: 1800, distance_km: 6 })], { debut: ms(8 + 1 / 3), durationSeconds: 1810, distanceKm: 6.05 })).ids.length, 2);
      for (const [cas, t, a] of [
        ["matin et soir", {}, { start_date: h(18) }], ["montre morte à mi-course", {}, { moving_time: 1900, elapsed_time: 1900, distance: 6000 }], ["aller et retour courts", { debut: h(8.25), duration_seconds: 740, distance_km: 2 }, { moving_time: 720, elapsed_time: 720, distance: 2000 }], ["autre sport", { sport: "bike" }, {}],
        ["heure du téléphone inconnue", { debut: null }, {}], ["autre coureur", { user_id: "v" }, {}], ["déjà reprise par une autre activité", { external_id: "i5" }, {}],
      ] as [string, Ligne, Ligne][]) { assert.equal(await passer([tel(t)], [act(a)]), 1, cas); assert.equal(tables.workouts.length, 2, cas); assert.equal(tables.workouts[1].debut, a.start_date ?? h(8), cas); }
      assert.equal(await passer([tel()], [act({ start_date: undefined })]), 1); assert.equal(tables.workouts.length, 2);
      sansColonne = true; try { assert.equal(await passer([tel()], [act()]), 1); assert.equal(tables.workouts.length, 2); assert.ok(!("debut" in tables.workouts[1])); } finally { sansColonne = false; }
    });
  }

  console.log("\nLe tracé (lib/intervals/tracks)");
  const { importMissingTracks } = require("../src/lib/intervals/tracks") as typeof import("../src/lib/intervals/tracks");
  const importer = async (gps: boolean, traces: Ligne[]) => {
    tables = { workouts: [tel({ external_id: "i1" })], activity_tracks: traces }; let appels = 0;
    globalThis.fetch = (async (u: unknown) => { if (/streams/.test(String(u))) appels++; return new Response(JSON.stringify(flux(gps)), { status: 200 }); }) as never;
    try { await importMissingTracks(base as never, { userId: "u", apiKey: "k" }); await importMissingTracks(base as never, { userId: "u", apiKey: "k" }); } finally { globalThis.fetch = vrai; }
    return { appels, t: tables.activity_tracks };
  };
  await test("le tracé de la montre remplace celui du téléphone ; sans GPS, celui du téléphone reste ; demandé une seule fois", async () => {
    const bout = await importer(true, [trace({ points: pts(30) })]); assert.deepEqual([bout.appels, bout.t], [1, [trace({ points: pts(30), du_telephone: false })]], "la montre a perdu le GPS : le parcours entier disparaissait");
    panneTrace = true; try { const p = await importer(true, [trace()]); assert.deepEqual([p.appels, p.t], [2, [trace()]], "lecture en panne : rien d'écrit, on réessaie"); } finally { panneTrace = false; }
    const a = await importer(true, [trace()]); assert.deepEqual([a.appels, a.t.length, a.t[0].du_telephone, (a.t[0].points as number[][])[0][4]], [1, 1, false, 140]);
    const b = await importer(false, [trace()]); assert.deepEqual([b.appels, b.t], [1, [trace({ du_telephone: false })]]);
    assert.equal((await importer(true, [trace({ du_telephone: false })])).appels, 0, "un tracé de montre est redemandé");
    assert.equal((await importer(true, [])).t.length, 1);
    sansColonne = true; try { assert.equal((await importer(true, [{ workout_id: "t", user_id: "u" }])).appels, 0); } finally { sansColonne = false; }
  });

  console.log("\nPolar en direct");
  const { synchroniserPolar } = require("../src/lib/polar/synchro") as typeof import("../src/lib/polar/synchro");
  const polar = async (enBase: Ligne[], o: Ligne = {}) => {
    tables = { workouts: enBase };
    const ex = { id: "P1", start_time: `${JOUR}T09:00:00`, start_time_utc_offset: 60, duration: "PT1H", distance: 12000, sport: "RUNNING", detailed_sport_info: "RUNNING", heart_rate: { average: 150, maximum: 170 }, ...o };
    const f = (async () => new Response(JSON.stringify([ex]), { status: 200 })) as never;
    return synchroniserPolar(base as never, { user_id: "u", polar_user_id: 1, access_token: "k" } as never, { espaceMs: 0, maintenant: ms(20), f });
  };
  await test("l'heure tranche : la même course coupée autrement n'entre pas, une autre course semblable entre avec son heure", async () => {
    await polar([tel({ duration_seconds: 5400 })]); assert.deepEqual(tables.workouts.map((w) => w.id), ["t"], "pause coupée par un seul appareil");
    await polar([tel({ duration_seconds: 1860, distance_km: 6 })]); assert.equal(tables.workouts.length, 2, "téléphone éteint à mi-course : la course entière était perdue");
    await polar([tel({ debut: h(18) })]); assert.equal(tables.workouts.length, 2, "la course de la montre était perdue"); assert.equal(tables.workouts[1].debut, h(8));
    await polar([tel({ debut: null })]); assert.equal(tables.workouts.length, 1, "sans heure : durée et distance, comme avant");
    for (const d of [undefined, null, 9999]) { await polar([], { start_time_utc_offset: d }); assert.ok(!("debut" in tables.workouts[0])); }
    sansColonne = true; try { await polar([]); assert.equal(tables.workouts.length, 1); assert.ok(!("debut" in tables.workouts[0])); } finally { sansColonne = false; }
    await polar([montre({ external_id: "polar:P1", distance_km: 12.1, elevation_gain_m: 77 })], { distance: undefined }); assert.deepEqual([tables.workouts[0].distance_km, tables.workouts[0].elevation_gain_m], [12.1, 77], "Polar efface ce que le téléphone a ajouté");
    // Un autre passage écrit la même séance sous un autre jour : 23505, puis la même mise à jour, sans rien effacer.
    await polar([montre({ external_id: "polar:P1", date: "2026-11-01", distance_km: 12.1 })], { distance: undefined }); assert.deepEqual(tables.workouts.map((w) => w.distance_km), [12.1]);
    panne = true; try { const r = await polar([tel()]); assert.match(String(r.error), /Heures de départ illisibles/); assert.equal(tables.workouts.length, 1, "lecture en panne : on s'arrête, sans doubler"); } finally { panne = false; }
  });

  // L'état réel de la base le 25/12/2026 au soir : la 064 (Garmin) a créé `debut`, la 065 n'est pas passée.
  await test("la 064 sans la 065 : rien n'est réuni, rien n'est refusé, et la montre donne son tracé avec sa FC", async () => {
    const fc = () => tables.activity_tracks.map((x) => (x.points as number[][])[0][4]).sort();
    const importe = async () => { globalThis.fetch = (async () => new Response(JSON.stringify(flux(true)), { status: 200 })) as never; try { await importMissingTracks(base as never, { userId: "u", apiKey: "k" }); } finally { globalThis.fetch = vrai; } };
    sansMarque = true; try {
      await enregistrer([montre({ external_id: "i1" })]); assert.equal(tables.workouts.length, 2, "réunie sans pouvoir marquer son tracé"); assert.ok(tables.workouts[1].debut); assert.equal(tables.activity_tracks.length, 1); assert.equal(tables.error_logs, undefined);
      await importe(); assert.deepEqual(fc(), [140, null], "la FC de la montre n'arrivait jamais");
      for (const [nom, lancer] of chemins) {
        await enregistrer([]); globalThis.fetch = (async (u: unknown) => new Response(JSON.stringify(/streams/.test(String(u)) ? flux(true) : /\/activities/.test(String(u)) ? [act()] : []), { status: 200 })) as never;
        tables.profiles = [{ id: "u", intervals_api_key: "k", intervals_athlete_id: "i9", intervals_icu_id: "i9" }];
        try { assert.equal(await lancer(), 1, nom); } finally { globalThis.fetch = vrai; }
        assert.equal(tables.workouts.length, 2, nom); assert.ok(tables.workouts[1].debut, nom); await importe(); assert.deepEqual(fc(), [140, null], nom);
      }
    } finally { sansMarque = false; }
    panneMarque = true; try { await enregistrer([]); assert.equal(tables.activity_tracks[0].du_telephone, true, "une panne n'est pas une colonne absente"); sansMarque = true; await enregistrer([]); assert.equal(tables.activity_tracks?.length, 1, "sonde en panne et 065 absente : le tracé était perdu"); assert.ok(!("du_telephone" in tables.activity_tracks[0])); } finally { panneMarque = sansMarque = false; }
  });

  await test("l'écran envoie l'heure du départ, aussi pour une course gardée hors ligne ou retrouvée ; le SQL crée les deux colonnes", () => {
    const g = readFileSync("src/components/ghost-runner/GhostRunner.tsx", "utf8"), sql = readFileSync("supabase/migrations/065_workouts_debut.sql", "utf8");
    assert.match(g, /const corps = \{ \.\.\.course, debut: demarreeA \|\| undefined \};/); assert.equal(g.split("body: JSON.stringify(corps)").length - 1, 1); assert.equal(g.split("garderCourse(st, corps, demarreeA").length - 1, 4);
    assert.match(sql, /^alter table public\.workouts add column if not exists debut timestamptz;$/m); assert.match(sql, /^alter table public\.activity_tracks add column if not exists du_telephone boolean not null default false;$/m);
    assert.match(sql, /update public\.activity_tracks t set du_telephone = true from public\.workouts w\n where w\.id = t\.workout_id and w\.source = 'phone_gps' and w\.external_id is null/, "les courses d'avant la 065 cachaient le tracé de la montre");
  });

  console.log(`\n${passed} réussis, ${fails.length} échoués`);
  process.exit(fails.length ? 1 : 0);
})();
