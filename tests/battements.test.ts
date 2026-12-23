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
import { ciblesFcPour, fcDesFootings, lireFootingsFc, referencesSaison } from "../src/lib/coach/ciblesFcServeur";
import { avecFcMaxMontre, etapeCardio, fenetreValide, plageEnPctMax, referencesAthlete, referencesFc } from "../src/lib/coach/fcCible";
import { bornesZone, cibleGuidee, ecartCible, footingsComptes } from "../src/lib/coach/zonesFc";
import { aujourdhui, FUSEAU_DEFAUT } from "../src/lib/time/fuseau";
import { GX } from "../src/components/ghost-runner/ghostI18n";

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
      const cible = await referencesSaison(sb() as never, "u", refs, profil, { url: "test", delaiMeteoMs: 2000 });
      if (cible.max !== refs.max) saisonVue++;
      for (const [z, k] of [[1, "recup"], [2, "endurance"]] as const) {
        const ecran = cibleGuidee(z, cible, fcs)!;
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
    assert.equal(saisonVue, 2, "les deux cas de saison ne jouent plus");
  });

  await test("la récupération reste sous l'endurance, à l'écran aussi", () => {
    const r = referencesFc({ maxObservee: 212, repos: 49 }), f = Array(10).fill(128);
    assert.deepEqual(cibleGuidee(2, r, f), { lo: 123, hi: 133 });
    assert.deepEqual(cibleGuidee(1, r, f), { lo: 113, hi: 123 }, "elle repartait à 134-144");
    assert.equal(ecartCible(1, r, cibleGuidee(1, r, f)), "footings");
  });

  await test("la saison déplace la cible, jamais l'échelle, et l'écran le dit", () => {
    const refs = referencesFc({ maxObservee: 212, repos: 40 }), hiver = { ...refs, max: 205 };
    const c = cibleGuidee(2, hiver, []);
    assert.ok(c!.lo < bornesZone(2, 212).lo, "le cas ne sort plus de la zone");
    assert.equal(ecartCible(2, refs, cibleGuidee(2, refs, []), refs), null);
    assert.equal(ecartCible(2, refs, c, hiver), "saison");
    // Des footings plus calmes encore : ce sont eux, pas la saison.
    assert.equal(ecartCible(2, refs, cibleGuidee(2, hiver, Array(9).fill(128)), hiver), "footings");
    // Sans la saison, elle sortait déjà : la saison n'est pas accusée.
    const haut = referencesFc({ maxObservee: 190, repos: 75 });
    assert.equal(ecartCible(2, haut, cibleGuidee(2, { ...haut, max: 187 }, []), { ...haut, max: 187 }), "repos");
  });

  await test("météo muette : la page n'attend pas, et rien n'est baissé", async () => {
    globalThis.fetch = (() => new Promise(() => {})) as typeof fetch;
    const refs = referencesFc({ maxDeclaree: 205, repos: 52 }), t0 = Date.now();
    const r = await referencesSaison(fauxClient({}) as never, "u", refs, { last_lat: 50.6, last_lon: 3 }, { url: "test", delaiMeteoMs: 50 });
    assert.equal(r.max, 205); assert.ok(Date.now() - t0 < 1500, "la page attend une météo en panne");
    // Sans FC max mesurée, aucune lecture et aucune valeur.
    let lectures = 0;
    const vide = referencesFc({});
    assert.equal(await referencesSaison({ from: () => { lectures++; throw new Error("lecture"); } } as never, "u", vide, null, { url: "test" }), vide);
    assert.equal(lectures, 0, "deux lectures pour rien");
  });

  await test("moins de 8 footings retenus : l'écran le dit, avec le vrai compte", () => {
    const r = referencesFc({ maxObservee: 190, repos: 55 });
    assert.equal(footingsComptes(r, []), 0);
    assert.equal(footingsComptes(r, [...Array(7).fill(130), ...Array(5).fill(175)]), 7, "un footing trop dur ne compte pas");
    assert.equal(footingsComptes(r, Array(8).fill(130)), null);
    assert.equal(footingsComptes(referencesFc({}), []), null);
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
    assert.match(page, /const refsFc = referencesAthlete\(profileRes\.data, baselineRes\.data, fcMaxObservee\);/);
    assert.match(page, /const refsCible = await referencesSaison\(supabase, user!\.id, refsFc, profileRes\.data, \{ url: "[^"]+", delaiMeteoMs: 2000 \}\);/);
    assert.match(page, /refsFc=\{refsFc\} refsCible=\{refsCible\} fcFootings=\{eRecentes \? null : fcFootings\}/, "une panne passerait pour « aucun footing »");
    const g = code("src/components/ghost-runner/GhostRunner.tsx");
    assert.match(g, /cibleGuidee\(zone, refsCible, fcFootings \?\? \[\]\)/);
    assert.match(g, /const comptes = hrZone === 2 && fcFootings \? footingsComptes\(refsCible, fcFootings\) : null;/);
    assert.match(g, /hrZone, fcLo: cibleFc\?\.lo, fcHi: cibleFc\?\.hi,/, "la montre ne reçoit plus la cible affichée");
    assert.match(g, /if \(j\.cible === "zone"\) toast\.info\(tg\("w\.zoneMontre", \{ z: hrZone \}\)/, "le repli sur la zone de la montre redevient muet");
    const route = code("src/app/api/watch/push/route.ts");
    assert.match(route, /etapeCardio\(durationMin, hrZone, fenetre, fenetre \? await fcMaxMontre\(/);
    assert.match(route, /^\s*etape,$/m); assert.match(route, /^\s*cible,$/m);
    assert.doesNotMatch(route, /Z\$\{hrZone\} HR/, "la route réécrit la zone d'intervals.icu");
    for (const l of ["fr", "en", "de", "es", "pt"] as const) for (const [k, v] of [["ecart.saison", "{n}"], ["cible.theorie", "{n}"], ["w.zoneMontre", "{z}"]]) assert.ok(GX[l][k]?.includes(v), `${k} (${l})`);
  });

  globalThis.fetch = vraiFetch;
  console.log(`\n  ${passed} réussis, ${fails.length} échoués`);
  if (fails.length) { fails.forEach((f) => console.log(`  ✗ ${f}`)); process.exit(1); }
  process.exitCode = 0;
}
void main();
