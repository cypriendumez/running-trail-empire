/**
 * APPLE SANTÉ (01/01/2027) : une mesure absente reste absente, une sortie écrite par deux applis n'est
 * comptée qu'une fois, le compte relié est le seul servi, et le module natif est bien embarqué.
 *
 *   npx tsx tests/apple-sante.test.ts
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { lireSeance, MAX_SEANCES, sansJumelles, type SeanceSante } from "../src/lib/appleSante/seances";
import { rangerSante } from "../src/lib/appleSante/ranger";
import { HEALTH_CONNECT } from "../src/lib/appleSante/origines";
import { estLiaisonDirecte } from "../src/lib/intervals/workoutRow";
import { JOURS_PREMIERE, JOURS_SUITE, compteRelie, compteSupprimeAppleSante, lireAppleSante, oublierAppleSante, relieParUnAutre, santeDuTelephone } from "../src/lib/natif/appleSante";

const ROOT = join(import.meta.dirname, "..");
const lire = (p: string) => readFileSync(join(ROOT, p), "utf8");
const nu = (p: string) => lire(p).replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
let reussis = 0; const echecs: string[] = [];
async function test(nom: string, fn: () => void | Promise<void>) {
  try { await fn(); reussis++; console.log(`  ✓ ${nom}`); }
  catch (e) { echecs.push(nom); console.log(`  ✗ ${nom} — ${(e as Error).message.split("\n")[0]}`); }
}
const MAINTENANT = Date.parse("2027-01-10T12:00:00Z");
const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const brute = (n: number, plus: Record<string, unknown> = {}) => ({
  id: uuid(n), jour: "2027-01-09", debut: "2027-01-09T08:00:00Z", secondes: 3600, sport: "course",
  source: "com.apple.health.ABC", metres: 12000, fcMoyenne: 148.6, fcMax: 171.2, montee: 85.4, appareil: "Apple Watch", ...plus,
});
const seance = (n: number, plus = {}) => lireSeance(brute(n, plus), "u1", MAINTENANT) as SeanceSante;

/** Une base en mémoire, juste ce que lit et écrit le rangement. */
type R = Record<string, unknown>;
function base(panne?: string) {
  const t: Record<string, R[]> = { workouts: [], seances_jumelles: [], travaux_en_cours: [] };
  let n = 0;
  const lireCle = (r: R, k: string) => k.startsWith("ligne->>") ? (r.ligne as R)?.[k.slice(8)] : r[k];
  const from = (nom: string) => {
    const f: ((r: R) => boolean)[] = []; let op = "select", val: R = {};
    const q: Record<string, unknown> = {
      select: () => q, limit: () => q, lt: () => q,
      eq: (k: string, v: unknown) => (f.push((r) => lireCle(r, k) === v), q), neq: (k: string, v: unknown) => (f.push((r) => lireCle(r, k) !== v), q),
      in: (k: string, v: unknown[]) => (f.push((r) => v.includes(lireCle(r, k))), q),
      like: (k: string, p: string) => (f.push((r) => String(r[k]).startsWith(p.slice(0, -1))), q),
      insert: (v: R) => { op = "insert"; val = v; return q; }, upsert: (v: R) => { op = "upsert"; val = v; return q; },
      update: (v: R) => { op = "update"; val = v; return q; }, delete: () => { op = "delete"; return q; },
      then: (ok: (x: unknown) => unknown) => {
        if (nom === panne) return ok({ data: null, error: { code: "42P01", message: "absente" }, status: 404 });
        const T = (t[nom] ??= []), vus = T.filter((r) => f.every((g) => g(r)));
        if (op === "insert") T.push({ id: `w${++n}`, created_at: new Date().toISOString(), ...val });
        if (op === "upsert") { const i = T.findIndex((r) => r.user_id === val.user_id && r.external_id === val.external_id); if (i < 0) T.push({ ...val }); else Object.assign(T[i], val); }
        if (op === "update") vus.forEach((r) => Object.assign(r, val));
        if (op === "delete") t[nom] = T.filter((r) => !vus.includes(r));
        return ok({ data: op === "select" ? vus.map((r) => ({ ...r })) : [], error: null, status: 200 });
      },
    };
    return q;
  };
  return { t, admin: { from, rpc: async () => ({ data: null, error: null }) } as never };
}

async function main() {
  await test("une course devient une ligne de course, en km et au bon jour", () => {
    const l = seance(1).ligne;
    assert.deepEqual([l.sport, l.date, l.distance_km, l.duration_seconds, l.avg_hr, l.max_hr, l.elevation_gain_m, l.avg_pace_min_km, l.source],
      ["run", "2027-01-09", 12, 3600, 149, 171, 85, 5, "apple_health"]);
    assert.ok(estLiaisonDirecte(String(l.external_id)));
  });
  await test("une mesure absente ou absurde reste null, jamais 0", () => {
    const l = seance(1, { metres: undefined, fcMoyenne: 0, fcMax: "170", montee: undefined, appareil: undefined }).ligne;
    for (const c of ["distance_km", "avg_hr", "max_hr", "elevation_gain_m", "elevation_loss_m", "avg_pace_min_km", "appareil"]) assert.equal(l[c], null, c);
  });
  await test("sans identifiant, durée, départ ou jour crédible : pas de ligne", () => {
    for (const p of [{ id: "x" }, { secondes: 0 }, { debut: "hier" }, { debut: "2027-02-01T08:00:00Z", jour: "2027-02-01" }, { jour: "2026-12-01" }, { debut: "2025-01-01T08:00:00Z", jour: "2025-01-01" }])
      assert.equal(lireSeance(brute(1, p), "u1", MAINTENANT), null, JSON.stringify(p));
    assert.equal(lireSeance(null, "u1", MAINTENANT), null);
  });
  await test("un sport inconnu n'entre pas dans le volume de course ; le tapis, si", () => {
    assert.equal(seance(1, { sport: "autre" }).ligne.sport, "other");
    assert.equal(seance(1, { sport: "toString" }).ligne.sport, "other");
    assert.equal(seance(1, { interieur: true }).ligne.sport, "run");
  });
  await test("la même sortie écrite par deux applis ne compte qu'une fois, et c'est celle d'Apple", () => {
    const strava = seance(1, { source: "com.strava.stravaride", debut: "2027-01-09T08:01:00Z", secondes: 3500 });
    assert.deepEqual(sansJumelles([strava, seance(2)], []).map((s) => s.id), [uuid(2)]);
  });
  await test("la jumelle déjà rangée garde sa place, présente ou non dans la lecture", () => {
    const strava = seance(1, { source: "com.strava.stravaride" });
    const rangee = [{ externalId: String(strava.ligne.external_id), debut: strava.debut, secondes: 3600, km: 12 }];
    assert.deepEqual(sansJumelles([strava, seance(2)], rangee).map((s) => s.id), [uuid(1)]);
    assert.deepEqual(sansJumelles([seance(2)], rangee), []);
  });
  await test("une marche ou un renforcement lancé pendant la course n'efface jamais la course", () => {
    const course = seance(1, { source: "com.garmin.connect.mobile", secondes: 5400, metres: 16000 });
    for (const plus of [{ sport: "marche", metres: 400 }, { sport: "renforcement", metres: undefined }]) {
      const dedans = seance(2, { debut: "2027-01-09T08:20:00Z", secondes: 300, ...plus });
      assert.ok(sansJumelles([dedans, course], []).some((s) => s.id === uuid(1)), "course de 16 km perdue");
    }
  });
  await test("un renforcement lancé par erreur à la place de la course n'efface pas ses 12 km", () => {
    const erreur = seance(1, { sport: "renforcement", metres: undefined }), strava = seance(2, { source: "com.strava.stravaride" });
    assert.deepEqual(sansJumelles([erreur, strava], []).map((s) => s.id), [uuid(2)]);
  });
  await test("deux sorties du même jour restent deux sorties", () => {
    assert.equal(sansJumelles([seance(1), seance(2, { debut: "2027-01-09T17:00:00Z" })], []).length, 2);
  });
  await test("une course déjà là par Garmin n'entre jamais en double, même quand une seconde copie arrive dans Santé", async () => {
    const b = base();
    b.t.workouts.push({ id: "P", user_id: "u1", external_id: "garmin:123", date: "2027-01-09", debut: "2027-01-09T08:00:00Z", duration_seconds: 3600, distance_km: 12, sport: "run", source: "garmin", created_at: "2027-01-09T09:05:00Z" });
    const garmin = brute(1, { source: "com.garmin.connect.mobile" }), strava = brute(2, { source: "com.strava.stravaride", debut: "2027-01-09T07:59:40Z" });
    for (const lot of [[garmin], [garmin, strava], [strava], [garmin, strava, brute(3)]]) assert.equal((await rangerSante(b.admin, "u1", lot, MAINTENANT)).fresh, 0);
    assert.equal(b.t.workouts.length, 1, b.t.workouts.map((w) => w.external_id).join());
  });
  await test("une nouvelle course entre une fois ; relue, elle ne bouge pas ; l'illisible est compté", async () => {
    const b = base();
    assert.deepEqual(await rangerSante(b.admin, "u1", [brute(1), brute(2, { secondes: 0 })], MAINTENANT), { fresh: 1, refus: 0, illisibles: 1 });
    assert.equal((await rangerSante(b.admin, "u1", [brute(1)], MAINTENANT)).fresh, 0);
    assert.equal(b.t.workouts.length, 1);
  });
  await test("une lecture ratée de la base n'écrit rien et se dit", async () => {
    const b = base("seances_jumelles"), r = await rangerSante(b.admin, "u1", [brute(1)], MAINTENANT);
    assert.equal(r.echec?.quoi, "Séances jumelles illisibles"); assert.equal(b.t.workouts.length, 0);
  });
  await test("la route : accord santé, compte relié, intervals.icu en pause, avant toute écriture", () => {
    const r = nu("src/lib/appleSante/recevoir.ts");
    assert.match(nu("src/app/api/apple-sante/seances/route.ts"), /POST = \(req: Request\) => recevoirSeances\(req, APPLE\)/);
    assert.match(nu("src/app/api/health-connect/seances/route.ts"), /POST = \(req: Request\) => recevoirSeances\(req, HEALTH_CONNECT\)/);
    const ordre = ["aConsenti(user.app_metadata)", "corps.compte !== user.id", "identifiantsDe(profil)", "rangerSante(admin"].map((x) => r.indexOf(x));
    assert.ok(ordre.every((x, i) => x > 0 && (i === 0 || x > ordre[i - 1])), ordre.join());
    assert.match(r, /if \(r\.echec\) return echec\(/);
  });
  await test("le passage automatique ne lit rien pour un autre compte", () => {
    assert.match(nu("src/components/appleSante/AutoSyncAppleSante.tsx"), /compteRelie\(\) !== moi/);
    assert.match(nu("src/app/dashboard/layout.tsx"), /<AutoSyncAppleSante moi=\{user\.id\} \/>/);
  });
  await test("la page : liaison au premier geste seulement, pour CE compte, et un arrêt n'est jamais annulé", async () => {
    const appels: string[] = [], boite = new Map<string, string>(), envois: string[] = [];
    const g = globalThis as unknown as Record<string, unknown>;
    g.localStorage = { getItem: (k: string) => boite.get(k) ?? null, setItem: (k: string, v: string) => void boite.set(k, v), removeItem: (k: string) => void boite.delete(k) };
    g.window = { Capacitor: { Plugins: { AppleSante: { autoriser: async () => { appels.push("autoriser"); return {}; }, seances: async (o: { jours: number }) => { appels.push(`seances ${o.jours}`); return { seances: [brute(1)] }; } } } } };
    let statut = 503, etat = "ok", pendant = () => undefined as void;
    g.fetch = async (_: string, o: { body: string }) => { envois.push(JSON.parse(o.body).compte); pendant(); return new Response(JSON.stringify({ etat, fresh: 0, refus: 0, illisibles: 0 }), { status: statut }); };
    assert.equal((await lireAppleSante("u1", false)).etat, "erreur");
    assert.equal(appels.length, 0, "lu sans liaison");
    assert.equal((await lireAppleSante("u1", true)).etat, "erreur");
    assert.equal(compteRelie(), null, "relié malgré un échec du serveur");
    statut = 200;
    assert.equal((await lireAppleSante("u1", true)).etat, "ok");
    assert.equal(compteRelie(), "u1");
    assert.deepEqual([...new Set(envois)], ["u1"], "le compte n'est pas dit au serveur");
    // Un autre compte sur le même iPhone : rien n'est lu, et il ne coupe pas la liaison du premier.
    appels.length = 0;
    await lireAppleSante("u2", false); oublierAppleSante("u2");
    assert.equal(appels.length, 0, "Santé lue pour un autre compte");
    assert.equal(compteRelie(), "u1");
    // Passage suivant : aucune nouvelle demande d'iOS.
    await lireAppleSante("u1", false);
    assert.equal(appels.join(), `seances ${JOURS_SUITE}`);
    // « Arrêter » pressé pendant un passage : la réponse ne rétablit pas la liaison.
    const avant = envois.length;
    pendant = () => oublierAppleSante("u1");
    await lireAppleSante("u1", false);
    assert.equal(compteRelie(), null, "la lecture reprend après un arrêt");
    assert.equal(envois.length, avant + 1);
    // Arrêté avant même l'envoi : rien ne part. Et le compte suivant est prévenu, même après l'arrêt ou la suppression.
    boite.set("pacevo_apple_sante", "u1"); const n = envois.length;
    g.window = { Capacitor: { Plugins: { AppleSante: { autoriser: async () => ({}), seances: async () => { oublierAppleSante("u1"); return { seances: [] }; } } } } };
    await lireAppleSante("u1", false);
    assert.equal(envois.length, n, "des séances partent après l'arrêt");
    assert.deepEqual([relieParUnAutre("u1"), relieParUnAutre("u2")], [false, true]);
    compteSupprimeAppleSante("u1");
    assert.equal(relieParUnAutre("u2"), true); assert.ok(![...boite.values()].includes("u1"), "l'identifiant d'un compte supprimé reste");
    g.window = { Capacitor: { Plugins: { AppleSante: { autoriser: async () => ({}), seances: async () => ({ seances: [] }) } } } };
    // Trois semaines sans ouvrir Pacevo : on relit depuis la dernière lecture complète, pas seulement 14 jours.
    etat = "ok"; let lus = 0, refus = 0, vues: unknown[] = [];
    g.fetch = async () => { pendant(); return new Response(JSON.stringify({ etat, fresh: 0, refus, illisibles: 0 }), { status: statut }); };
    pendant = () => undefined;
    g.window = { Capacitor: { Plugins: { AppleSante: { autoriser: async () => ({}), seances: async (o: { jours: number }) => { lus = o.jours; return { seances: vues }; } } } } };
    // Lecture refusée dans iOS : liste vide, sans erreur. Autorisée ensuite, les 90 jours doivent encore entrer.
    await lireAppleSante("u1", true); await lireAppleSante("u1", false); assert.equal(lus, JOURS_PREMIERE, "passé perdu après un refus d'iOS");
    vues = [brute(1)]; await lireAppleSante("u1", false); await lireAppleSante("u1", false); assert.equal(lus, JOURS_SUITE);
    const ilYA = (j: number) => boite.set("pacevo_apple_sante_lue", new Date(Date.now() - j * 86_400_000).toISOString());
    for (const [absence, mini, maxi] of [[20, 20, 23], [400, JOURS_PREMIERE, JOURS_PREMIERE]]) { ilYA(absence); await lireAppleSante("u1", false); assert.ok(lus >= mini && lus <= maxi, `${absence} jours d'absence : ${lus} lus`); }
    // Une séance refusée par la base : la date n'avance pas, elle sera relue.
    ilYA(20); refus = 1; await lireAppleSante("u1", false); await lireAppleSante("u1", false); assert.ok(lus >= 20, "séance refusée jamais relue"); refus = 0;
    // Première liaison ratée après l'accord d'iOS : le compte suivant est quand même prévenu.
    boite.clear(); statut = 503; await lireAppleSante("u1", true);
    assert.deepEqual([compteRelie(), relieParUnAutre("u2")], [null, true]); statut = 200;
    // Relié à Intervals.icu depuis : la lecture s'arrête.
    pendant = () => undefined;
    await lireAppleSante("u1", true); etat = "pause";
    assert.equal((await lireAppleSante("u1", false)).etat, "pause");
    assert.equal(compteRelie(), null, "Santé toujours lue alors que tout est jeté");
  });
  await test("la carte ne dit « relié » que pour le compte connecté, et prévient avant d'en changer", () => {
    const c = nu("src/components/appleSante/CarteAppleSante.tsx");
    assert.match(c, /noter\(!tel\.aInstaller && compteRelie\(\) === id, tel\.carnet\)/);
    assert.match(c, /premiere && relieParUnAutre\(moi\) && !window\.confirm\(d\.confirmer\)\) return/);
    assert.match(nu("src/lib/auth/deconnexion.ts"), /if \(compteDisparu && idCompte\) compteSupprimeAppleSante\(idCompte\)/);
  });
  await test("le module natif est embarqué, enregistré, en lecture seule, et borné comme le serveur", () => {
    const swift = nu("appli/ios/App/App/AppleSante.swift");
    assert.match(nu("appli/ios/App/App/SceneDelegate.swift"), /registerPluginInstance\(AppleSante\(\)\)/);
    assert.match(lire("appli/ios/App/App.xcodeproj/project.pbxproj"), /AppleSante\.swift in Sources \*\/,/);
    assert.match(swift, /requestAuthorization\(toShare: \[\]/);
    assert.doesNotMatch(swift, /\.save\(/);
    assert.equal(Number(/maximum = (\d+)/.exec(swift)?.[1]), MAX_SEANCES);
    assert.ok(Number(/min\((\d+), max\(1, call\.getInt/.exec(swift)?.[1]) >= JOURS_PREMIERE);
    assert.match(lire("appli/ios/App/App/App.entitlements"), /<key>com\.apple\.developer\.healthkit<\/key>\s*<true\/>/);
    for (const l of ["fr", "en", "de", "es", "pt"]) assert.match(lire(`appli/ios/App/App/${l}.lproj/InfoPlist.strings`), /"NSHealthShareUsageDescription" = ".{60,}";/, l);
  });
  await test("aucune séance Apple Santé n'est cherchée chez intervals.icu", () => {
    for (const f of ["src/app/api/tracks/import/route.ts", "src/app/api/intervals/status/route.ts", "src/lib/intervals/tracks.ts"]) {
      const c = nu(f); assert.equal(c.split('"apple-sante:%"').length, c.split('"wahoo:%"').length, f);
      assert.equal(c.split('"health-connect:%"').length, c.split('"wahoo:%"').length, f);
    }
  });
  await test("Health Connect : sa propre source, son préfixe, et la copie de Strava passe après la montre", async () => {
    const hc = (n: number, plus = {}) => lireSeance(brute(n, { source: "com.sec.android.app.shealth", appareil: null, ...plus }), "u1", MAINTENANT, HEALTH_CONNECT) as SeanceSante;
    const montre = hc(2), strava = hc(1, { source: "com.strava" });
    assert.equal(montre.ligne.external_id, `health-connect:${uuid(2)}`); assert.equal(montre.ligne.source, "health_connect");
    assert.ok(estLiaisonDirecte(String(montre.ligne.external_id)));
    assert.deepEqual(sansJumelles([strava, montre], []).map((s) => s.id), [montre.id]);
    const b = base();
    assert.equal((await rangerSante(b.admin, "u1", [brute(3, { source: "com.garmin.android.apps.connectmobile" })], MAINTENANT, HEALTH_CONNECT)).fresh, 1);
    assert.equal((await rangerSante(b.admin, "u1", [brute(3, { source: "com.garmin.android.apps.connectmobile" })], MAINTENANT, HEALTH_CONNECT)).fresh, 0, "relue, elle entre deux fois");
    assert.match(lire("supabase/migrations/069_source_health_connect.sql"), /^alter type wearable_source add value if not exists 'health_connect';$/m);
  });
  await test("Android : un refus se dit, et le passé au-delà de 30 jours entre dès que l'accès est donné", async () => {
    const boite = new Map<string, string>(), urls: string[] = [], jours: number[] = [];
    const g = globalThis as unknown as Record<string, unknown>;
    g.localStorage = { getItem: (k: string) => boite.get(k) ?? null, setItem: (k: string, v: string) => void boite.set(k, v), removeItem: (k: string) => void boite.delete(k) };
    g.fetch = async (u: string) => { urls.push(u); return new Response(JSON.stringify({ etat: "ok", fresh: 1, refus: 0, illisibles: 0 }), { status: 200 }); };
    let refus = true, historique = false, ouvrable = false, dispo: Record<string, unknown> = { disponible: true };
    const nonAccorde = () => { if (refus) throw Object.assign(new Error("x"), { code: "REFUS" }); };
    g.window = { Capacitor: { Plugins: { HealthConnect: {
      disponible: async () => ({ ...dispo, historique }),
      autoriser: async () => { nonAccorde(); return {}; },
      seances: async (o: { jours: number }) => { nonAccorde(); jours.push(o.jours); return { seances: [brute(1)], limite: !historique && o.jours > 30, limiteOuvrable: ouvrable }; },
    } } } };
    assert.deepEqual(await santeDuTelephone(), { carnet: "healthConnect", aInstaller: false });
    assert.equal((await lireAppleSante("u1", true)).etat, "refuse");
    assert.equal(compteRelie(), null, "relié malgré le refus"); assert.equal(urls.length, 0);
    refus = false;
    const l = await lireAppleSante("u1", true);
    assert.ok(l.etat === "ok" && l.limite === "fixe", "un réglage absent de ce téléphone est demandé");
    ouvrable = true; jours.length = 0;
    const l2 = await lireAppleSante("u1", true);
    assert.ok(l2.etat === "ok" && l2.limite === "ouvrable", "la limite de 30 jours n'est pas dite");
    assert.deepEqual([...new Set(urls)], ["/api/health-connect/seances"]);
    await lireAppleSante("u1", false); await lireAppleSante("u1", false);
    historique = true; await lireAppleSante("u1", false); await lireAppleSante("u1", false);
    assert.deepEqual(jours, [JOURS_PREMIERE, JOURS_SUITE, JOURS_SUITE, JOURS_PREMIERE, JOURS_SUITE]);
    refus = true; assert.equal((await lireAppleSante("u1", false)).etat, "refuse");
    dispo = { disponible: false, aInstaller: true }; assert.deepEqual(await santeDuTelephone(), { carnet: "healthConnect", aInstaller: true });
    dispo = { disponible: false, aInstaller: false }; assert.equal(await santeDuTelephone(), null);
  });
  await test("plus de 300 séances : tous les lots partent, et la date n'avance qu'après le dernier", async () => {
    const boite = new Map<string, string>(), demandes: (string | undefined)[] = [], envoyees: number[] = [];
    const g = globalThis as unknown as Record<string, unknown>;
    g.localStorage = { getItem: (k: string) => boite.get(k) ?? null, setItem: (k: string, v: string) => void boite.set(k, v), removeItem: (k: string) => void boite.delete(k) };
    let panne = true, pendant = () => undefined as void;
    g.fetch = async (_: string, o: { body: string }) => { envoyees.push(JSON.parse(o.body).seances.length); pendant(); return new Response(JSON.stringify({ etat: "ok", fresh: 1, refus: 0, illisibles: 0 }), { status: panne && envoyees.length === 2 ? 503 : 200 }); };
    const lots: Record<string, { seances: unknown[]; suite?: string }> = { "": { seances: [brute(1), brute(2)], suite: "A" }, A: { seances: [brute(3)], suite: "B" }, B: { seances: [brute(4)] }, Z: { seances: [brute(5)], suite: "Z" } };
    g.window = { Capacitor: { Plugins: { AppleSante: { autoriser: async () => ({}), seances: async (o: { avant?: string }) => { demandes.push(o.avant); return lots[o.avant ?? ""]; } } } } };
    assert.equal((await lireAppleSante("u1", true)).etat, "erreur");
    assert.equal(boite.has("pacevo_apple_sante_lue"), false, "un lot perdu passe pour lu");
    panne = false; demandes.length = envoyees.length = 0;
    const r = await lireAppleSante("u1", false);
    assert.deepEqual([demandes, envoyees], [[undefined, "A", "B"], [2, 1, 1]]);
    assert.ok(r.etat === "ok" && r.lues === 4 && r.fresh === 3); assert.ok(boite.has("pacevo_apple_sante_lue"));
    // « Arrêter » entre deux lots : le suivant ne part pas.
    envoyees.length = 0; pendant = () => oublierAppleSante("u1"); await lireAppleSante("u1", false); assert.equal(envoyees.length, 1);
    // Un téléphone qui rend toujours la même suite ne boucle pas, et rien n'est dit lu.
    pendant = () => undefined; boite.clear(); boite.set("pacevo_apple_sante", "u1"); lots[""].suite = "Z"; envoyees.length = 0;
    await lireAppleSante("u1", false); assert.equal(envoyees.length, 2); assert.equal(boite.has("pacevo_apple_sante_lue"), false);
    const kt = nu("appli/android/app/src/main/java/fr/pacevo/app/HealthConnect.kt"), swift = nu("appli/ios/App/App/AppleSante.swift");
    assert.match(kt, /page\.pageToken != null\).*put\("suite"/); assert.match(swift, /resultats\.count == Self\.maximum[\s\S]{0,60}\{\s*reponse\["suite"\]/);
    // Une page d'intervals.icu ouverte dans l'appli a le pont aussi : elle ne lit rien.
    assert.equal(kt.split("if (!chezPacevo()) {").length, 3); assert.match(kt, /page\.scheme == "https" && page\.host == "pacevo\.fr"/);
    assert.equal(swift.split("siChezPacevo(call) {").length, 3); assert.match(swift, /page\?\.scheme == "https", page\?\.host == "pacevo\.fr"/);
  });
  await test("le module Android est enregistré, en lecture seule, et ne demande que ce qu'il lit", () => {
    const J = "appli/android/app/src/main/java/fr/pacevo/app/", kt = nu(`${J}HealthConnect.kt`), principal = nu(`${J}MainActivity.java`);
    const inscrit = principal.indexOf("if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) registerPlugin(HealthConnect.class)");
    assert.ok(inscrit > 0 && inscrit < principal.indexOf("super.onCreate("), "inscrit après la création du pont : introuvable pour la page");
    assert.doesNotMatch(kt, /insertRecords|updateRecords|deleteRecords|getWritePermission/);
    assert.equal(Number(/MAXIMUM = (\d+)/.exec(kt)?.[1]), MAX_SEANCES);
    assert.ok(Number(/coerceIn\(1, (\d+)\)/.exec(kt)?.[1]) >= JOURS_PREMIERE);
    assert.match(kt, /AggregateRequest\(mesures, TimeRangeFilter\.between\(s\.startTime, s\.endTime\), setOf\(origine\)\)/);
    const manifeste = lire("appli/android/app/src/main/AndroidManifest.xml").replace(/<!--[\s\S]*?-->/g, "");
    const sante = (t: string) => [...new Set(t.match(/android\.permission\.health\.[A-Z_]+/g))].sort();
    const demandees = sante(manifeste);
    assert.deepEqual(demandees.map((x) => x.split(".").pop()), ["READ_DISTANCE", "READ_ELEVATION_GAINED", "READ_EXERCISE", "READ_HEALTH_DATA_HISTORY", "READ_HEART_RATE"]);
    const attendues = /attendues='([^']+)'/.exec(lire(".github/workflows/appli-android.yml"))?.[1] ?? "";
    assert.deepEqual(sante(attendues), demandees, "le contrôle GitHub n'attend pas les permissions du manifeste");
    const classes: Record<string, string> = { ExerciseSessionRecord: "READ_EXERCISE", DistanceRecord: "READ_DISTANCE", HeartRateRecord: "READ_HEART_RATE", ElevationGainedRecord: "READ_ELEVATION_GAINED" };
    const lues = [...kt.matchAll(/getReadPermission\((\w+)::class\)/g)].map((m) => classes[m[1]] ?? m[1]);
    assert.deepEqual([...lues, "READ_HEALTH_DATA_HISTORY"].sort(), demandees.map((x) => x.split(".").pop()));
    for (const a of ["androidx.health.ACTION_SHOW_PERMISSIONS_RATIONALE", "android.intent.action.VIEW_PERMISSION_USAGE"]) assert.ok(manifeste.includes(a), a);
    assert.match(nu(`${J}ConfidentialiteActivity.java`), /"https:\/\/pacevo\.fr\/confidentialite"/);
  });
  console.log(`\n${reussis} réussis, ${echecs.length} échoués`);
  if (echecs.length) process.exit(1);
}
void main();
