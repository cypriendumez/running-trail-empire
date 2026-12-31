/**
 * LES MÊMES BATTEMENTS PARTOUT (23/12/2026) : le coach, l'écran Enregistrer et la montre.
 * Enregistrer sautait la FC de repos du test et la FC max de la saison, sa récupération passait au-dessus de
 * l'endurance, et son défi partait en « Z2 HR » : la zone d'intervals.icu, pas la cible affichée.
 * On compare ici le RÉSULTAT des trois chemins sur les mêmes séances, pas les fonctions appelées.
 *
 *   npx tsx tests/battements.test.ts
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { buildAthleteContext } from "../src/lib/ai/coachContext";
import { ciblesFcPour, fcDesFootings, lireFootingsFc, lireSaison, positionDe, avecSaison } from "../src/lib/coach/ciblesFcServeur";
import { avecFcMaxMontre, etapeCardio, fenetreValide, plageEnPctMax, referencesAthlete, referencesFc } from "../src/lib/coach/fcCible";
import { bornesZone, cibleGuidee, ecartCible, footingsComptes } from "../src/lib/coach/zonesFc";
import { aujourdhui, FUSEAU_DEFAUT } from "../src/lib/time/fuseau";
import { _figerJourCoupure } from "../src/lib/intervals/auth";
import { lireFcMaxMontre } from "../src/lib/watch/intervals";
import { GX, fillG } from "../src/components/ghost-runner/ghostI18n";

// Clé de démonstration « Basic » : refusée depuis le 31/12/2026, elle se juge donc la veille (le test rougissait seul ce jour-là).
_figerJourCoupure("2026-12-30");

let passed = 0; const fails: string[] = [];
async function test(nom: string, fn: () => void | Promise<void>) {
  try { await fn(); passed++; console.log("  ✓ " + nom); }
  catch (e) { fails.push(`${nom} — ${(e as Error).message}`); console.log("  ✗ " + nom + "\n      " + (e as Error).message); }
}
const code = (f: string) => readFileSync(f, "utf8").replace(/\/\*[\s\S]*?\*\//g, "")
  .split("\n").map((l) => l.replace(/(^|[^:])\/\/.*$/, "$1")).join("\n");

type Ligne = Record<string, unknown>;
/** Faux client PostgREST en mémoire (lecture seule). */
function fauxClient(tables: Record<string, Ligne[]>) {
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


const AUJ = aujourdhui(FUSEAU_DEFAUT);
const ilYa = (n: number) => { const d = new Date(`${AUJ}T12:00:00Z`); d.setUTCDate(d.getUTCDate() - n); return d.toISOString().slice(0, 10); };
const PROFIL = { id: "u", preferred_language: "fr", full_name: "Test", age: 30, gender: "male", weight_kg: 66, days_per_week: 5,
  available_days: [0, 1, 2, 3, 4, 5, 6], health_conditions: [], injury_zones: [], health_declared: true, running_years: 6 };
const seance = (k: number, avg_hr: number, o: Ligne = {}) => ({ user_id: "u", date: ilYa(k), type: "easy", sport: "run", distance_km: 9, duration_seconds: 3000, avg_hr, max_hr: 165, tss: 50, ...o });
const footings = (n: number, fc: number) => Array.from({ length: n }, (_, k) => seance(2 + k * 3, fc));

/** Prévisions MET Norway à `t` °C, heure par heure puis toutes les 6 h. */
const met = (t: number) => {
  const t0 = Date.parse(`${ilYa(0)}T00:00:00Z`), h = [...Array.from({ length: 48 }, (_, i) => i), ...Array.from({ length: 29 }, (_, i) => 48 + i * 6)];
  return { geometry: { coordinates: [3, 50, 28] }, properties: { timeseries: h.map((x) => ({ time: new Date(t0 + x * 3600_000).toISOString(), data: {
    instant: { details: { air_temperature: t, relative_humidity: 80, wind_speed: 3 } }, next_6_hours: { details: { air_temperature_max: t + 1, air_temperature_min: t - 1, precipitation_amount: 0 } } } })) } };
};
const vraiFetch = globalThis.fetch;
const meteo = (t: number | null) => { globalThis.fetch = (async () => { if (t == null) throw new Error("réseau interdit en test"); return new Response(JSON.stringify(met(t)), { status: 200 }); }) as typeof fetch; };

type Cas = { nom: string; profil?: Ligne; base?: Ligne; seances: Ligne[]; air?: number };
const CAS: Cas[] = [
  { nom: "footings calmes", base: { max_hr: 212, resting_hr: 49 }, seances: footings(12, 128) },
  { nom: "FC de repos du test ≠ celle du profil", profil: { resting_hr: 75 }, base: { max_hr: 190, resting_hr: 50 }, seances: footings(4, 140) },
  { nom: "pic d'hiver l'an dernier", profil: { max_hr: 212, resting_hr: 49 }, seances: [...footings(3, 150), seance(366, 170, { max_hr: 201 })] },
  { nom: "air froid, aucun hiver connu", profil: { max_hr: 205, resting_hr: 52, last_lat: 50.6, last_lon: 3 }, seances: footings(3, 150), air: 2 },
  { nom: "air froid à l'ouest de Greenwich", profil: { max_hr: 205, resting_hr: 52, last_lat: 47.2, last_lon: -1.55 }, seances: footings(3, 150), air: 2 },
  { nom: "air froid, hémisphère sud", profil: { max_hr: 205, resting_hr: 52, last_lat: -45.0, last_lon: 168.7 }, seances: footings(3, 150), air: 2 },
  { nom: "séances dures en « easy », vélo", profil: { max_hr: 212, resting_hr: 49 }, seances: [...footings(9, 142), ...Array.from({ length: 10 }, (_, k) => seance(1 + k * 3, 175)), ...Array.from({ length: 9 }, (_, k) => seance(3 + k * 3, 110, { sport: "ride" }))] },
  { nom: "montre seule", profil: { garmin_metrics: { maxHR: 196, restingHR: 47, lthr: 172 } }, seances: footings(2, 139) },
];

// ⚠️ Une attente sans fin vide la boucle de Node, qui sort en 0 sans résumé : échec tant que la fin n'est pas atteinte.
process.exitCode = 1;
async function main() {
  await test("coach, montre et Enregistrer : mêmes battements sur les mêmes séances", async () => {
    let saisonVue = 0;
    for (const c of CAS) {
      meteo(c.air ?? null);
      const profil = { ...PROFIL, ...c.profil }, base = c.base ? [{ user_id: "u", vma_kmh: 17, tested_at: ilYa(20), ...c.base }] : [];
      const sb = () => fauxClient({ profiles: [profil], performance_baselines: base, workouts: c.seances, notifications: [] });
      const coach = (await buildAthleteContext(sb(), "u")).ciblesFc!;
      const envoi = (await ciblesFcPour(sb() as never, "u"))!;
      assert.ok(coach && envoi, `${c.nom} : aucune cible`);
      // Le chemin de la page : ses références, la saison, ses footings.
      const lus = await lireFootingsFc(sb() as never, "u");
      const fcs = fcDesFootings(lus.data);
      const picObserve = Math.max(0, ...c.seances.filter((s) => String(s.date) >= ilYa(183)).map((s) => Number(s.max_hr))) || null;
      const refs = referencesAthlete(profil, base[0] ?? null, picObserve);
      const saison = await lireSaison(sb() as never, "u", profil, { url: "test", delaiMeteoMs: 2000 });
      const cible = avecSaison(refs, saison.pics, saison.froid);
      if (cible.max !== refs.max) saisonVue++;
      for (const [z, k] of [[1, "recup"], [2, "endurance"]] as const) {
        const ecran = cibleGuidee(z, refs, fcs, cible)!;
        assert.deepEqual(ecran, coach[k], `${c.nom}, ${k} : écran ≠ coach`);
        assert.deepEqual(envoi[k], coach[k], `${c.nom}, ${k} : envoi ≠ coach`);
        // La montre : le même pourcentage que la séance du coach, et les mêmes battements une fois relus.
        const max = 214, { etape, enBattements } = etapeCardio(45, z, fenetreValide(ecran.lo, ecran.hi), max);
        assert.ok(enBattements);
        assert.equal(etape, `- 45m ${plageEnPctMax(avecFcMaxMontre(coach, max)![k], max)}`);
        const [lo, hi] = etape.match(/[\d.]+(?=-|%)/g)!.map((p) => Math.round(Number(p) * max / 100));
        assert.deepEqual({ lo, hi }, coach[k], `${c.nom} : la montre arrondit à d'autres battements`);
      }
    }
    assert.equal(saisonVue, 4, "les quatre cas de saison ne jouent plus");
  });

  await test("la récupération reste sous l'endurance, à l'écran aussi", () => {
    const r = referencesFc({ maxObservee: 212, repos: 49 }), f = Array(10).fill(128);
    assert.deepEqual(cibleGuidee(2, r, f), { lo: 123, hi: 133 });
    assert.deepEqual(cibleGuidee(1, r, f), { lo: 113, hi: 123 }, "elle repartait à 134-144");
    assert.equal(ecartCible(1, r, cibleGuidee(1, r, f)), "footings");
  });

  await test("la saison déplace récup et endurance, jamais l'échelle, et l'écran le dit", () => {
    const refs = referencesFc({ maxObservee: 212, repos: 40 }), hiver = { ...refs, max: 205 };
    const c = cibleGuidee(2, refs, [], hiver);
    assert.ok(c!.lo < bornesZone(2, 212).lo, "le cas ne sort plus de la zone");
    assert.equal(ecartCible(2, refs, cibleGuidee(2, refs, []), refs), null);
    assert.equal(ecartCible(2, refs, c, hiver), "saison");
    // Des footings plus calmes encore : ce sont eux, pas la saison.
    assert.equal(ecartCible(2, refs, cibleGuidee(2, refs, Array(9).fill(128), hiver), hiver), "footings");
    // Elle dépassait déjà par le haut, ou surtout par le bas : la saison n'est pas accusée.
    const haut = referencesFc({ maxObservee: 190, repos: 75 }), bas = referencesFc({ maxObservee: 168, repos: 30 });
    assert.equal(ecartCible(2, haut, cibleGuidee(2, haut, [], { ...haut, max: 187 }), { ...haut, max: 187 }), "repos");
    // 168/30 : déjà 2 bpm sous la zone à cause du repos, la saison n'en ajoute qu'un.
    const hiverBas = { ...bas, max: 166 }, cBas = cibleGuidee(2, bas, [], hiverBas)!, sansBas = cibleGuidee(2, bas, [])!, zBas = bornesZone(2, 168);
    assert.ok(cBas.lo < sansBas.lo && sansBas.lo - cBas.lo < zBas.lo - sansBas.lo, "le cas ne distingue plus rien");
    assert.equal(ecartCible(2, bas, cBas, hiverBas), "repos");
  });

  await test("les zones 3 à 5 restent sur la vraie FC max : deux hivers sans effort dur ne font pas une « Z5 » à 159-169", () => {
    const refs = referencesFc({ maxDeclaree: 205, repos: 52 }), hiver = avecSaison(refs, { recent: 165, anDernier: 170 });
    assert.equal(hiver.max, 170, "le cas ne joue plus");
    for (const [z, lo, hi] of [[3, 169, 179], [4, 182, 192], [5, 192, 202]]) assert.deepEqual(cibleGuidee(z, refs, [], hiver), { lo, hi });
    const seuil = referencesFc({ maxDeclaree: 212, repos: 49, seuil: 192 });
    assert.deepEqual(cibleGuidee(5, seuil, [], { ...seuil, max: 198 }), cibleGuidee(5, seuil, []), "le plafond de saison coupe la zone 5");
    for (let max = 160; max <= 212; max += 4) for (const repos of [null, 40, 55, 70]) for (const baisse of [3, 5, 8]) for (const z of [3, 4, 5]) {
      const r = referencesFc({ maxDeclaree: max, repos }), s = { ...r, max: max - baisse }, c2 = cibleGuidee(z, r, [], s);
      assert.notEqual(ecartCible(z, r, c2, s), "saison"); assert.equal(ecartCible(z, r, c2, s), ecartCible(z, r, c2));
    }
  });

  await test("la position : négative, nulle ou absente", () => {
    assert.deepEqual(positionDe({ last_lat: 47.2, last_lon: -1.55 }), { lat: 47.2, lon: -1.55 });
    assert.deepEqual(positionDe({ last_lat: "-45.0", last_lon: 0 }), { lat: -45, lon: 0 });
    for (const p of [null, {}, { last_lat: 47 }, { last_lat: "", last_lon: "" }, { last_lat: 91, last_lon: 0 }, { last_lat: 0, last_lon: 181 }, { last_lat: "x", last_lon: 1 }]) assert.equal(positionDe(p), null);
  });

  await test("météo muette : la page n'attend pas, et rien n'est baissé", async () => {
    globalThis.fetch = (() => new Promise(() => {})) as typeof fetch;
    const t0 = Date.now();
    const r = await lireSaison(fauxClient({}) as never, "u", { last_lat: 50.6, last_lon: 3 }, { url: "test", delaiMeteoMs: 50 });
    assert.equal(r.froid, false); assert.ok(Date.now() - t0 < 1500, "la page attend une météo en panne");
    assert.equal(avecSaison(referencesFc({}), { recent: 190, anDernier: 180 }, true).max, null, "la saison invente une FC max");
  });

  await test("un pic de saison illisible rend `null` : la page n'envoie alors aucune cible", async () => {
    globalThis.fetch = (async () => new Response("{}", { status: 503 })) as typeof fetch;
    const q: unknown = new Proxy({}, { get: (_c, k) => k === "then" ? (ok: (v: unknown) => unknown) => Promise.resolve({ data: null, error: { message: "panne", code: "500" } }).then(ok) : () => q });
    assert.equal((await lireSaison({ from: () => q } as never, "u", null, { url: "test" })).pics, null);
    assert.deepEqual((await lireSaison(fauxClient({}) as never, "u", null, { url: "test" })).pics, { recent: null, anDernier: null }, "aucune séance n'est pas une panne");
  });

  await test("« pas réglée » et « intervals.icu n'a pas répondu » ne se confondent pas", async () => {
    const o = { athleteId: "i1", apiKey: "k" }, rep = (corps: unknown, status = 200) => { globalThis.fetch = (async () => new Response(JSON.stringify(corps), { status })) as typeof fetch; };
    rep({ sportSettings: [{ types: ["Run"], max_hr: 201 }] }); assert.deepEqual(await lireFcMaxMontre(o), { max: 201, lue: true });
    rep({ sportSettings: [{ types: ["Ride"], max_hr: 190 }] }); assert.deepEqual(await lireFcMaxMontre(o), { max: null, lue: true });
    rep({}, 500); assert.deepEqual(await lireFcMaxMontre(o), { max: null, lue: false });
    globalThis.fetch = (async () => { throw new TypeError("fetch failed"); }) as typeof fetch; assert.deepEqual(await lireFcMaxMontre(o), { max: null, lue: false });
  });

  await test("moins de 8 footings retenus : l'écran le dit, avec le vrai compte", () => {
    const r = referencesFc({ maxObservee: 190, repos: 55 });
    // 190/55 : endurance théorique 139-149, un footing « dur » dès 154 de moyenne.
    assert.deepEqual(footingsComptes(r, []), { n: 0, sous: 154 });
    assert.deepEqual(footingsComptes(r, [...Array(7).fill(130), 153, 154, ...Array(5).fill(175)].filter((v) => v !== 153)), { n: 7, sous: 154 }, "154 pile ne compte pas");
    assert.equal(footingsComptes(r, [...Array(7).fill(130), 153]), null, "sous 154, il compte");
    assert.equal(footingsComptes(referencesFc({}), []), null);
    // Vingt footings trop rapides : « 0 », mais la phrase dit sous quelle FC, dans les 5 langues.
    const vingt = footingsComptes(referencesFc({ maxObservee: 212, repos: 49 }), Array(20).fill(170))!;
    assert.deepEqual(vingt, { n: 0, sous: 167 });
    for (const l of ["fr", "en", "de", "es", "pt"] as const) assert.match(fillG(GX[l]["cible.theorie"], { n: vingt.n, p: vingt.sous }), /\b8\b.*\b60\b.*\b20 min\b.*\b167 bpm\b.*\b0\b/, l);
    // Le compte décrit vraiment le calcul : à 8, la cible suit ; à 7, non.
    assert.deepEqual(cibleGuidee(2, r, Array(7).fill(125)), cibleGuidee(2, r, []));
    assert.notDeepEqual(cibleGuidee(2, r, Array(8).fill(125)), cibleGuidee(2, r, []));
  });

  await test("fenêtre absurde ou FC max de montre inutilisable : la zone, jamais un pourcentage impossible", () => {
    for (const [lo, hi] of [[140, 130], [140, 142], [100, 180], [0, 10], [240, 250], ["140", "150"], [140.5, 150], [undefined, undefined], [Number.NaN, 150]]) assert.equal(fenetreValide(lo, hi), null, `${lo}-${hi}`);
    assert.deepEqual(fenetreValide(137, 147), { lo: 137, hi: 147 });
    const f = { lo: 180, hi: 190 };
    assert.deepEqual(etapeCardio(30, 5, f, 185), { etape: "- 30m Z5 HR", enBattements: false });
    assert.deepEqual(etapeCardio(30, 5, f, null), { etape: "- 30m Z5 HR", enBattements: false });
    assert.deepEqual(etapeCardio(30, 2, null, 200), { etape: "- 30m Z2 HR", enBattements: false });
    assert.deepEqual(etapeCardio(30, 5, f, 190), { etape: "- 30m 94.7-100% HR", enBattements: true });
  });

  await test("branchements : la page, l'écran et la route se passent ces valeurs", () => {
    const page = code("src/app/dashboard/ghost-runner/page.tsx");
    assert.match(page, /const refsFc = referencesAthlete\(profileRes\.data, baselineRes\.data, fcMaxObservee\);\s*const refsSaison = avecSaison\(refsFc, saison\.pics, saison\.froid\);/);
    assert.match(page, /lireSaison\(supabase, user!\.id, profileRes\.data, \{ url: "[^"]+", delaiMeteoMs: 3000 \}\),\s*\]\);/, "la saison redevient une attente de plus");
    assert.match(page, /const cibleFiable = !\(ePic \|\| eRecentes \|\| !saison\.pics \|\| profileRes\.error \|\| \(baselineRes\.error && baselineRes\.error\.code !== "PGRST116"\)\);/, "une lecture en panne redevient une cible");
    assert.match(page, /refsFc=\{refsFc\} refsSaison=\{refsSaison\} cibleFiable=\{cibleFiable\} fcFootings=\{eRecentes \? null : fcFootings\}/);
    const g = code("src/components/ghost-runner/GhostRunner.tsx");
    assert.match(g, /cibleGuidee\(zone, refsFc, fcFootings \?\? \[\], refsSaison\)/);
    assert.match(g, /const comptes = hrZone === 2 && cibleFiable && fcFootings \? footingsComptes\(refsSaison, fcFootings\) : null;/);
    assert.match(g, /comptes \? tg\("cible\.theorie", \{ n: comptes\.n, p: comptes\.sous \}\) : null/, "le compte s'affiche sans son critère");
    assert.match(g, /hrZone, \.\.\.\(cibleFiable && cibleFc \? \{ fcLo: cibleFc\.lo, fcHi: cibleFc\.hi \} : \{\}\),/, "la montre ne reçoit plus la cible affichée, ou reçoit une cible en panne");
    assert.match(g, /const ou = j\.cible === "aucune" \? `\$\{lieu\} \$\{tg\("w\.sansCible", \{ z: hrZone \}\)\}`\s*: j\.cible !== "zone" \? lieu\s*: `\$\{lieu\} \$\{tg\(j\.raison === "reglage" \? "w\.zoneReglage" : j\.raison === "lecture" \? "w\.zoneLecture" : !cibleFiable \? "w\.zonePanne" : "w\.zoneSans", \{ z: hrZone \}\)\}`;/, "le repli sur la zone de la montre redevient muet");
    const route = code("src/app/api/watch/push/route.ts");
    assert.match(route, /const reglage = fenetre \? await lireFcMaxMontre\(/);
    assert.match(route, /etapeCardio\(durationMin, hrZone, fenetre, reglage\?\.max \?\? null\)/);
    assert.match(route, /cible = enBattements \? "bpm" : "zone";\s*raison = enBattements \|\| !reglage \? null : reglage\.lue \? "reglage" : "lecture";/);
    assert.match(route, /^\s*etape,$/m); assert.match(route, /^\s*cible,$/m); assert.match(route, /^\s*raison,$/m);
    assert.doesNotMatch(route, /Z\$\{hrZone\} HR/, "la route réécrit la zone d'intervals.icu");
    for (const l of ["fr", "en", "de", "es", "pt"] as const) for (const [k, ...v] of [["ecart.saison", "{n}", "{m}"], ["cible.theorie", "{n}", "{p}"], ["w.zonePanne", "{z}"], ["w.zoneReglage", "{z}"], ["w.zoneLecture", "{z}"], ["w.zoneSans", "{z}"]]) for (const x of v) assert.ok(GX[l][k]?.includes(x), `${k} ${x} (${l})`);
  });

  globalThis.fetch = vraiFetch;
  console.log(`\n  ${passed} réussis, ${fails.length} échoués`);
  if (fails.length) { fails.forEach((f) => console.log(`  ✗ ${f}`)); process.exit(1); }
  process.exitCode = 0;
}
void main();
