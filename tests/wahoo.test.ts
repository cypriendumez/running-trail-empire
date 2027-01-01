/**
 * LA LIAISON DIRECTE À WAHOO, figée le 25/12/2026.
 *  · fermée sans ses trois réglages ; · une alerte sans le mot convenu n'entre pas, et ses chiffres ne servent jamais ;
 *  · seules les séances TERMINÉES entrent, sans tracé GPS ; · accès retiré : tout ce qui vient de Wahoo s'efface (contrat) ;
 *  · rien ne part chez Gemini ; · un défaut de NOS réglages n'efface les séances de personne.
 *   npx tsx tests/wahoo.test.ts
 */
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { aAccordIA, champsAccordIA, champsConsentement, champsGarminDirect, champsWahooDirect, etatAccordIA, WAHOO_DIRECT_EFFACE } from "../src/lib/auth/consentement";
import { estLiaisonDirecte } from "../src/lib/intervals/workoutRow";
import { configurationWahoo, echangerCode, idWahoo, jetonAlerteValide, retirerAcces, urlAutorisation } from "../src/lib/wahoo/oauth";
import { finirEffacement } from "../src/lib/wahoo/effacement";
import { rendreAccesWahoo } from "../src/lib/wahoo/retrait";
import { socleAbsent } from "../src/lib/watch/socle";
import { aGarder, ligneSeance, type SeanceWahoo } from "../src/lib/wahoo/seances";
import { accesValable, effacementsWahoo, listerSeances, passageWahoo, synchroniserWahoo, traiterAlerte, type LiaisonWahoo } from "../src/lib/wahoo/synchro";
import { CorpsWahoo, messageLecture, type StatutWahoo } from "../src/components/wahoo/CarteWahoo";
import { WAHOO_I18N } from "../src/components/wahoo/wahooI18n";
import { _figerJourCoupure } from "../src/lib/intervals/auth";

// Clé de démonstration « k » : refusée depuis le 31/12/2026, elle se juge donc la veille (le test rougissait seul ce jour-là).
_figerJourCoupure("2026-12-30");

const ROOT = join(import.meta.dirname, "..");
let passed = 0; const fails: string[] = [];
async function test(nom: string, fn: () => void | Promise<void>) {
  try { await fn(); passed++; console.log(`  ✓ ${nom}`); }
  catch (e) { fails.push(`${nom} — ${(e as Error).message.split("\n")[0]}`); console.log(`  ✗ ${nom}`); }
}
const code = (c: string) => readFileSync(join(ROOT, c), "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
const avant = (c: string, a: string, b: string) => c.indexOf(a) > 0 && c.indexOf(a) < c.indexOf(b);
const conf = { clientId: "client", clientSecret: "secret-client", jetonAlertes: "mot-convenu" };
const T0 = Date.parse("2026-12-20T10:00:00Z"), JOUR = 86_400_000;
const liaison: LiaisonWahoo = { user_id: "u-1", wahoo_user_id: "60462", jeton: "acces-1", jeton_expire_le: new Date(T0 + 36e5).toISOString(), renouvellement: "renouv-1", reliee_le: "", derniere_synchro: null, acces_perdu_le: null, a_recaler_depuis: null, a_effacer_depuis: null };
const JETONS = { access_token: "a".repeat(20), refresh_token: "r".repeat(20), expires_in: 7199 };
/** L'exemple de la documentation, à des dates récentes. */
const seance = (o: Record<string, unknown> = {}, r: Record<string, unknown> | null = {}): SeanceWahoo => ({
  id: 56519, starts: "2026-12-19T23:30:00.000Z", minutes: 12, name: "Friday Fun", workout_type_id: 1, ...o,
  workout_summary: r && { id: 8297, ascent_accum: "45.60", distance_accum: "10009.71", duration_active_accum: "3179.40", duration_total_accum: "3375.00", heart_rate_avg: "144.23", power_avg: "0.00", time_zone: "Europe/Paris", updated_at: "2026-12-20T01:00:00.000Z", file: { url: "https://server.com/a.fit" }, ...r },
} as SeanceWahoo);

function wahoo(o: { seances?: SeanceWahoo[]; s?: (u: string) => number | null; corpsErreur?: unknown; pendant?: () => void } = {}) {
  const appels: string[] = [];
  const f = (async (u: unknown, i?: RequestInit) => {
    const url = String(u); appels.push(`${i?.method ?? "GET"} ${url.replace("https://api.wahooligan.com", "")}`);
    o.pendant?.();
    const impose = o.s?.(url); if (impose) return Response.json(o.corpsErreur ?? {}, { status: impose });
    if (url.endsWith("/oauth/token")) return Response.json(JETONS);
    if (url.endsWith("/v1/permissions")) return Response.json({ success: "ok" });
    if (url.endsWith("/v1/user")) return Response.json({ id: 60462 });
    const l = o.seances ?? [seance()], q = new URL(url);
    if (q.pathname === "/v1/workouts") { const p = Number(q.searchParams.get("page")), n = Number(q.searchParams.get("per_page")); return Response.json({ workouts: l.slice((p - 1) * n, p * n), total: l.length }); }
    const x = l.find((y) => q.pathname === `/v1/workouts/${y.id}`); return x ? Response.json(x) : new Response(null, { status: 404 });
  }) as typeof fetch;
  return { appels, f };
}

type Ligne = Record<string, unknown>;
/** Base de poche qui GARDE ce qu'on y écrit et applique les conditions. */
function monde(o: { l?: Partial<LiaisonWahoo> | null; profil?: Ligne; meta?: Ligne; refus?: string[]; seances?: Ligne[]; jumelles?: Ligne[] } = {}) {
  const t: Record<string, Ligne[]> = { wahoo_liaisons: o.l === null ? [] : [{ ...liaison, ...o.l }], seances_jumelles: o.jumelles ?? [], workouts: o.seances ?? [], profiles: [{ id: "u-1", ...o.profil }], error_logs: [], travaux_en_cours: [] };
  const metas: Ligne[] = [], refus = new Set(o.refus ?? []); let n = 0;
  const admin = {
    auth: { admin: { getUserById: async () => ({ data: { user: { app_metadata: o.meta ?? champsConsentement("ecran") } }, error: null }), updateUserById: async (_: string, x: { app_metadata: Ligne }) => { if (refus.has("auth")) return { error: { message: "refus" } }; metas.push(x.app_metadata); return { error: null }; } } },
    from(table: string) {
      const l = (t[table] ??= []); let op = "select", v: Ligne = {}; const ou: ((x: Ligne) => boolean)[] = []; const q: Record<string, unknown> = {};
      const fin = () => {
        if (refus.has(`${table}.${op}`)) return { data: null, error: { code: "42501", message: "refus" }, status: 403 };
        const x = l.filter((r) => ou.every((c) => c(r)));
        if (op === "insert" || op === "upsert") { l.push({ id: `w-${++n}`, ...v }); return { data: null, error: null }; }
        if (op === "update") { x.forEach((r) => Object.assign(r, v)); return { data: x.map((r) => ({ ...r })), error: null }; }
        if (op === "delete") { x.forEach((r) => l.splice(l.indexOf(r), 1)); return { data: x, error: null }; }
        return { data: x.map((r) => ({ ...r })), error: null };
      };
      for (const m of ["select", "gte", "lt", "limit", "order"]) q[m] = () => q;
      const cond = (f: (r: Ligne) => boolean) => { ou.push(f); return q; };
      Object.assign(q, {
        eq: (c: string, x: unknown) => cond((r) => r[c] === x), neq: (c: string, x: unknown) => cond((r) => r[c] !== x), in: (c: string, x: unknown[]) => cond((r) => x.includes(r[c])),
        is: (c: string, x: unknown) => cond((r) => (r[c] ?? null) === x), like: (c: string, x: string) => cond((r) => String(r[c] ?? "").startsWith(x.replace("%", ""))),
        not: (c: string) => cond((r) => r[c] != null), or: () => q,
        insert: (x: Ligne) => { op = "insert"; v = x; return q; }, upsert: (x: Ligne) => { op = "upsert"; v = x; return q; }, update: (x: Ligne) => { op = "update"; v = x; return q; }, delete: () => { op = "delete"; return q; },
        maybeSingle: async () => { const r = fin(); return { ...r, data: (r.data as Ligne[] | null)?.[0] ?? null }; }, then: (ok: (x: unknown) => unknown) => Promise.resolve(fin()).then(ok),
      });
      return q;
    },
  };
  return { admin: admin as never, t, metas, refus, L: () => ({ ...t.wahoo_liaisons[0] }) as unknown as LiaisonWahoo };
}
const plan = (vus: string[]) => (async () => { vus.push("plan"); return { replanned: true, skipped: null }; }) as never;

async function main() {
  console.log("Autorisation et alertes");
  await test("fermée tant qu'un des trois réglages manque ; aucun droit d'écriture n'est demandé", () => {
    const env = { WAHOO_CLIENT_ID: "a", WAHOO_CLIENT_SECRET: "b", WAHOO_WEBHOOK_TOKEN: "c" };
    assert.ok(configurationWahoo(env)); for (const k of Object.keys(env)) assert.equal(configurationWahoo({ ...env, [k]: " " }), null, k);
    const u = new URL(urlAutorisation({ clientId: "c", redirectUri: "https://pacevo.fr/r", etat: "e" }));
    assert.deepEqual([u.origin + u.pathname, u.searchParams.get("scope"), u.searchParams.get("state")], ["https://api.wahooligan.com/oauth/authorize", "user_read workouts_read offline_data", "e"]);
  });
  await test("⚠️ alerte : le mot convenu exact, rien d'autre, et avant tout travail", () => {
    assert.ok(jetonAlerteValide("mot-convenu", "mot-convenu")); for (const x of ["", "mot", "mot-convenu ", null, undefined, 3, {}]) assert.equal(jetonAlerteValide(x, "mot-convenu"), false);
    assert.equal(jetonAlerteValide("", ""), false);
    const c = code("src/app/api/wahoo/alertes/route.ts"); assert.match(c, /if \(!jetonAlerteValide\(corps\?\.webhook_token, conf\.jetonAlertes\)\) return [^;]*status: 401/); assert.ok(avant(c, "if (!jetonAlerteValide(", "await traiterAlerte("));
  });
  await test("⚠️ le secret voyage dans le corps ; seul `invalid_grant` est un refus du coureur", async () => {
    let vu = ""; const f = (s: number, c: unknown) => (async (u: unknown, i: RequestInit) => { vu = `${u} ${i.body}`; return Response.json(c, { status: s }); }) as typeof fetch;
    const r = await echangerCode(conf, { code: "x", redirectUri: "r" }, f(200, JETONS), T0); assert.ok(r.ok && r.jetons.accesExpireLe === new Date(T0 + 7_199_000).toISOString());
    assert.ok(vu.startsWith("https://api.wahooligan.com/oauth/token client_id")); 
    const c = async (s: number, x: unknown) => { const y = await echangerCode(conf, { code: "x", redirectUri: "r" }, f(s, x), T0); return y.ok ? "ok" : y.code; };
    assert.deepEqual([await c(400, { error: "invalid_grant" }), await c(401, { error: "invalid_client" }), await c(429, {}), await c(500, {}), await c(200, {})], ["refuse", "reponse_invalide", "indisponible", "indisponible", "reponse_invalide"]);
  });
  await test("retour : le `state` avant l'échange, l'autre compte jamais coupé, le marqueur IA avant la liaison", () => {
    const c = code("src/app/api/wahoo/oauth/callback/route.ts");
    const ordre = ["etatsEgaux(q.get(", "aConsenti(user.app_metadata)", "identifiantsDe(profil)", "await echangerCode(", "await lireCompte(", 'return sortie("dejaRelie")', "await listerSeances(", "app_metadata: champsWahooDirect()", '.from("wahoo_liaisons").upsert('].map((x) => c.indexOf(x));
    assert.ok(ordre.every((x, i) => x > 0 && (!i || x > ordre[i - 1])), String(ordre)); assert.match(c, /a_effacer_depuis: null/);
  });

  console.log("Une séance");
  await test("⚠️ jour LOCAL de la séance, temps en mouvement, décimaux en texte ; zéro ou absent reste inconnu", () => {
    const l = ligneSeance(seance(), "u-1", "UTC")!;
    assert.deepEqual([l.date, l.duration_seconds, Number(l.distance_km).toFixed(3), l.avg_hr, l.avg_power_watts, l.elevation_gain_m, l.sport, l.external_id, l.avg_pace_min_km], ["2026-12-20", 3179, "10.010", 144, null, 46, "run", "wahoo:56519", 5.29]);
    assert.ok("elevation_loss_m" in l && l.elevation_loss_m === null, "la base écrirait 0 m de descente");
    assert.equal(ligneSeance(seance({}, { time_zone: "Pas/Ici" }), "u-1", "UTC")!.date, "2026-12-19"); assert.equal(ligneSeance(seance({}, { duration_active_accum: null }), "u-1", "UTC")!.duration_seconds, 3375);
    const velo = ligneSeance(seance({ workout_type_id: 15 }), "u-1", "UTC")!; assert.deepEqual([velo.sport, velo.avg_pace_min_km], ["bike", null]);
    for (const [n, s] of [[4, "run"], [5, "run"], [9, "hike"], [25, "swim"], [62, "other"], [255, "other"], [999, "other"], [19, "other"]] as const) assert.equal(ligneSeance(seance({ workout_type_id: n }), "u-1", "UTC")!.sport, s, String(n));
  });
  await test("⚠️ une séance PRÉVUE n'est pas une séance faite ; sans durée, sans date ou sans identifiant : rien", () => {
    assert.equal(aGarder(seance({}, null)), false); assert.equal(aGarder(seance({ workout_type_id: 17 })), false); assert.equal(aGarder(seance()), true);
    assert.equal(ligneSeance(seance({}, { duration_active_accum: "0.00", duration_total_accum: "x" }), "u-1", "UTC"), null); assert.equal(ligneSeance(seance({ starts: null }), "u-1", "UTC"), null); assert.equal(ligneSeance(seance({ id: "1/../2" }), "u-1", "UTC"), null);
    assert.deepEqual([idWahoo(5), idWahoo("5"), idWahoo(-1), idWahoo("5a"), idWahoo(1.5)], ["5", "5", null, null, null]);
  });
  await test("⚠️ ni tracé GPS ni nom de séance : le fichier n'est jamais demandé", async () => {
    const w = wahoo(), m = monde(); await synchroniserWahoo(m.admin, conf, m.L(), { f: w.f, maintenant: T0 });
    assert.ok(w.appels.every((a) => a.startsWith("GET /v1/workouts"))); assert.ok(!JSON.stringify(m.t.workouts).match(/Friday|\.fit/));
    for (const f of readdirSync(join(ROOT, "src/lib/wahoo"))) assert.doesNotMatch(code(`src/lib/wahoo/${f}`), /\.file\b|polyline|activity_tracks/, f);
  });

  console.log("Lecture");
  await test("une séance neuve entre et marque le plan ; déjà là et inchangée, elle n'est pas réécrite ; modifiée, elle l'est", async () => {
    const m = monde(), r = await synchroniserWahoo(m.admin, conf, m.L(), { f: wahoo().f, maintenant: T0 });
    assert.deepEqual([r.etat, r.fresh, m.t.workouts.length], ["ok", 1, 1]); assert.equal(m.L().derniere_synchro, new Date(T0).toISOString()); assert.ok(m.L().a_recaler_depuis);
    m.t.workouts[0].avg_hr = 1; await synchroniserWahoo(m.admin, conf, m.L(), { f: wahoo().f, maintenant: T0 + 7 * 36e5 }); assert.equal(m.t.workouts[0].avg_hr, 1);
    const maj = wahoo({ seances: [seance({}, { updated_at: new Date(T0 + 6 * 36e5).toISOString() })] }); await synchroniserWahoo(m.admin, conf, m.L(), { f: maj.f, maintenant: T0 + 8 * 36e5 }); assert.deepEqual([m.t.workouts.length, m.t.workouts[0].avg_hr], [1, 144]);
  });
  await test("les pages se suivent jusqu'à 30 jours ; une réponse illisible n'est pas « aucune séance »", async () => {
    const l = Array.from({ length: 120 }, (_, i) => seance({ id: i + 1, starts: new Date(T0 - i * JOUR / 2).toISOString() })), w = wahoo({ seances: l }), r = await listerSeances("a", w.f, T0);
    assert.ok(r.ok && r.seances.length === 61); assert.equal(w.appels.length, 2);
    assert.deepEqual(await listerSeances("a", (async () => Response.json({ x: 1 })) as never, T0), { ok: false, status: 502 });
  });
  await test("⚠️ refusée par notre base : l'heure de lecture ne s'écrit pas, la suivante la reprend", async () => {
    const m = monde({ refus: ["workouts.insert"] }), r = await synchroniserWahoo(m.admin, conf, m.L(), { f: wahoo().f, maintenant: T0 }); assert.deepEqual([r.refus, m.L().derniere_synchro], [1, null]);
    m.refus.clear(); assert.equal((await synchroniserWahoo(m.admin, conf, m.L(), { f: wahoo().f, maintenant: T0 + 6e4 })).fresh, 1);
  });
  await test("accès refusé : l'écran propose de relier, sans repousser la date ; panne ou mauvais réglage chez nous : non", async () => {
    const m = monde(); assert.equal((await synchroniserWahoo(m.admin, conf, m.L(), { f: wahoo({ s: () => 401 }).f, maintenant: T0 })).etat, "aRelier"); assert.equal(m.L().acces_perdu_le, new Date(T0).toISOString());
    assert.equal((await synchroniserWahoo(m.admin, conf, m.L(), { f: wahoo({ s: () => 400, corpsErreur: { error: "invalid_grant" } }).f, maintenant: T0 + JOUR })).etat, "aRelier"); assert.equal(m.L().acces_perdu_le, new Date(T0).toISOString(), "les 7 jours ne finissent jamais");
    for (const [s, c] of [[503, {}], [429, {}], [401, { error: "invalid_client" }]] as const) {
      const p = monde({ l: { jeton_expire_le: new Date(T0).toISOString() } }); assert.equal((await synchroniserWahoo(p.admin, conf, p.L(), { f: wahoo({ s: (u) => (u.endsWith("/token") ? s : null), corpsErreur: c }).f, maintenant: T0 })).etat, "indisponible"); assert.equal(p.L().acces_perdu_le, null, String(s));
    }
  });
  await test("le nouveau jeton est écrit avant d'être utilisé ; non écrit, on ne fait pas semblant", async () => {
    const m = monde({ l: { jeton_expire_le: new Date(T0).toISOString() } }); assert.deepEqual(await accesValable(m.admin, conf, m.L(), wahoo().f, T0), { ok: true, acces: JETONS.access_token }); assert.equal(m.L().renouvellement, JETONS.refresh_token);
    const x = monde({ l: { jeton_expire_le: new Date(T0).toISOString() }, refus: ["wahoo_liaisons.update"] }); assert.equal((await accesValable(x.admin, conf, x.L(), wahoo().f, T0)).ok, false);
  });
  const alerte = { event_type: "workout_summary", user: { id: 60462 }, workout_summary: { distance_accum: "99999999", workout: { id: 56519 } } };
  await test("⚠️ alerte : la séance est RELUE chez Wahoo, le plan se refait ; sans accord santé ou avec intervals.icu, aucun appel", async () => {
    const m = monde(), w = wahoo(), vus: string[] = []; await traiterAlerte(m.admin, conf, alerte, { f: w.f, maintenant: Date.now() - 1000, replan: plan(vus) });
    // L'accès du modèle a expiré « aujourd'hui » : il est renouvelé d'abord.
    assert.deepEqual(w.appels.at(-1), "GET /v1/workouts/56519"); assert.equal(Number(m.t.workouts[0].distance_km).toFixed(3), "10.010", "les chiffres de l'alerte sont crus"); assert.deepEqual(vus, ["plan"]);
    for (const o of [{ meta: {} }, { profil: { intervals_athlete_id: "i1", intervals_api_key: "k" } }]) { const y = monde(o), z = wahoo(); await traiterAlerte(y.admin, conf, alerte, { f: z.f }); assert.equal(z.appels.length, 0); }
    const z = wahoo(); await traiterAlerte(monde().admin, conf, { ...alerte, user: { id: 1 } }, { f: z.f }); assert.equal(z.appels.length, 0);
  });

  console.log("Retrait et effacement");
  const enBase = () => [{ id: "a", user_id: "u-1", external_id: "wahoo:1", date: "2026-12-19", distance_km: 10, avg_power_watts: 200 }, { id: "b", user_id: "u-1", external_id: null, date: "2026-12-18" }, { id: "c", user_id: "u-2", external_id: "wahoo:1" }, { id: "d", user_id: "u-1", external_id: "wahoo:2", date: "2026-12-17", avg_power_watts: 210, tss: 80 }];
  const jumelles = () => [{ user_id: "u-1", external_id: "wahoo:9", marque: "wahoo:", workout_id: "b", ligne: {} }, { user_id: "u-1", external_id: "garmin:7", marque: "garmin:", workout_id: "d", ligne: { external_id: "garmin:7", distance_km: 9, source: "garmin" } }];
  await test("⚠️ accès retiré : les séances Wahoo de CE coureur partent, les autres restent, celle de Garmin reprend sa place", async () => {
    const m = monde({ seances: enBase(), jumelles: jumelles() }); assert.equal(await finirEffacement(m.admin, "u-1"), true);
    assert.deepEqual(m.t.workouts.map((w) => [w.id, w.external_id]), [["b", null], ["c", "wahoo:1"], ["d", "garmin:7"]]); assert.deepEqual([m.t.workouts[2].distance_km, m.t.workouts[2].avg_power_watts, m.t.workouts[2].tss], [9, null, null], "une mesure de Wahoo reste sous le nom de Garmin");
    assert.deepEqual([m.t.seances_jumelles.length, m.t.wahoo_liaisons.length, m.metas], [0, 0, [WAHOO_DIRECT_EFFACE]]);
  });
  await test("⚠️ effacement interrompu : la ligne reste, n'est plus « reliée », l'IA reste fermée, et le passage le finit", async () => {
    for (const r of ["auth", "wahoo_liaisons.delete", "workouts.delete", "seances_jumelles.select", "seances_jumelles.delete", "workouts.update"]) {
      const m = monde({ seances: enBase(), jumelles: jumelles(), refus: [r] }); assert.equal(await finirEffacement(m.admin, "u-1"), false, r); assert.equal(m.metas.length, r === "wahoo_liaisons.delete" ? 1 : 0); assert.ok(m.L().a_effacer_depuis, r); assert.ok(m.t.error_logs.length, r);
      m.refus.clear(); const w = wahoo(); await passageWahoo(m.admin, conf, Infinity, { f: w.f }); await effacementsWahoo(m.admin, null); assert.equal(w.appels.length, 0, "relu pendant l'effacement"); assert.equal(m.t.wahoo_liaisons.length, 0, r); assert.ok(!m.t.workouts.some((x) => x.user_id === "u-1" && String(x.external_id).startsWith("wahoo:")), r);
    }
  });
  await test("⚠️ retiré PENDANT une lecture : ce qui vient d'être écrit s'efface aussi", async () => {
    const m: ReturnType<typeof monde> = monde(); const w = wahoo({ pendant: () => { if (m.t.wahoo_liaisons[0]) m.t.wahoo_liaisons[0].a_effacer_depuis = "2026-12-20"; } });
    assert.equal((await synchroniserWahoo(m.admin, conf, m.L(), { f: w.f, maintenant: T0 })).etat, "aRelier"); assert.deepEqual([m.t.workouts.length, m.t.wahoo_liaisons.length], [0, 0]);
  });
  const REFUS = { s: (u: string) => (u.endsWith("/token") ? 400 : null), corpsErreur: { error: "invalid_grant" } };
  await test("⚠️ accès retiré chez Wahoo : une semaine pour relier, un dernier essai, puis ses séances s'effacent ; relié à intervals.icu ou pas", async () => {
    const icu = { intervals_athlete_id: "i1", intervals_api_key: "k" };
    const passe = async (j: number, w: Parameters<typeof wahoo>[0], profil = {}, c: typeof conf | null = conf) => { const m = monde({ l: { acces_perdu_le: new Date(T0 - j * JOUR).toISOString(), jeton_expire_le: new Date(T0 - j * JOUR).toISOString() }, seances: enBase(), profil }); await effacementsWahoo(m.admin, c, { f: wahoo(w).f, maintenant: () => T0 }); return m.t.workouts.length; };
    assert.deepEqual([await passe(6, REFUS), await passe(8, REFUS), await passe(8, REFUS, icu)], [4, 2, 2]);
    assert.deepEqual([await passe(8, {}), await passe(8, { s: () => 503 }), await passe(8, { s: () => 401, corpsErreur: { error: "invalid_client" } }), await passe(8, REFUS, {}, null)], [4, 4, 4, 4], "effacé sans refus confirmé");
  });
  await test("⚠️ un refus isolé n'efface rien : le passage réessaie, et un 403 n'est pas un retrait", async () => {
    let s: number | null = 401; const m = monde({ seances: enBase() }), w = wahoo({ s: (u) => (u.endsWith("/token") ? null : s) }), passe = (j: number) => passageWahoo(m.admin, conf, Infinity, { f: w.f, maintenant: () => T0 + j * JOUR, replan: plan([]) });
    await passe(0); assert.ok(m.L().acces_perdu_le); s = null; await passe(1); assert.equal(m.L().acces_perdu_le, null, "plus jamais relu après un seul refus"); assert.equal(m.t.workouts.length, 5);
    s = 403; await passe(2); assert.equal(m.L().acces_perdu_le, null, "un 403 est pris pour un retrait");
  });
  await test("⚠️ coureur en pause (intervals.icu, ou sans accord santé) : son retrait chez Wahoo se voit, ses séances ne sont pas lues", async () => {
    for (const o of [{ meta: {} }, { profil: { intervals_athlete_id: "i1", intervals_api_key: "k" } }]) {
      const m = monde({ ...o, l: { jeton_expire_le: new Date(T0 - 2 * JOUR).toISOString() } }), w = wahoo(REFUS); await passageWahoo(m.admin, conf, Infinity, { f: w.f, maintenant: () => T0 });
      assert.deepEqual([w.appels, m.L().acces_perdu_le], [["POST /oauth/token"], new Date(T0).toISOString()]);
    }
  });
  await test("⚠️ coureur en pause : jamais un jeton neuf sans appel derrière (Wahoo en accepte 10), un essai par jour, un 401 est un retrait", async () => {
    const m = monde({ meta: {}, seances: enBase() }), w = wahoo();
    for (let h = 0; h < 96; h++) await passageWahoo(m.admin, conf, Infinity, { f: w.f, maintenant: () => T0 + h * 36e5 });
    const n = w.appels.filter((a) => a === "POST /oauth/token").length; assert.ok(n >= 3 && n <= 4, String(n));
    assert.deepEqual(w.appels, Array.from({ length: n }, () => ["POST /oauth/token", "GET /v1/user"]).flat()); assert.equal(m.L().acces_perdu_le, null);
    const r = monde({ meta: {}, l: { jeton_expire_le: new Date(T0 - 2 * JOUR).toISOString() } }); await passageWahoo(r.admin, conf, Infinity, { f: wahoo({ s: (u) => (u.endsWith("/v1/user") ? 401 : null) }).f, maintenant: () => T0 }); assert.ok(r.L().acces_perdu_le);
  });
  await test("⚠️ deux renouvellements en même temps : le jeton jamais écrit ne sert pas", async () => {
    const m = monde({ l: { jeton_expire_le: new Date(T0).toISOString() } }), w = wahoo({ pendant: () => Object.assign(m.t.wahoo_liaisons[0], { jeton: "acces-autre", renouvellement: "renouv-autre", jeton_expire_le: new Date(T0 + 72e5).toISOString() }) });
    assert.deepEqual(await accesValable(m.admin, conf, { ...liaison, jeton_expire_le: new Date(T0).toISOString() }, w.f, T0), { ok: true, acces: "acces-autre" }); assert.equal(m.L().jeton, "acces-autre");
  });
  await test("⚠️ relier à nouveau n'oublie pas un effacement dû ; un retrait pas même noté ne promet rien", async () => {
    const c = code("src/app/api/wahoo/oauth/callback/route.ts"); assert.match(c, /!!avant\.a_effacer_depuis \|\| avant\.wahoo_user_id !== compte/); assert.match(c, /!\(await finirEffacement\(admin, user\.id\)\)\) \{ await rendre\(\); return sortie\("indisponible"\); \}/);
    assert.ok(avant(c, "await finirEffacement(", "app_metadata: champsWahooDirect()")); assert.ok(avant(c, "await finirEffacement(", ".upsert("));
    const m = monde({ seances: enBase(), refus: ["wahoo_liaisons.update"] }); assert.equal(await finirEffacement(m.admin, "u-1"), false); assert.equal(m.L().a_effacer_depuis, null);
    assert.match(code("src/app/api/wahoo/deconnexion/route.ts"), /if \(!efface\) \{ const reste = await lireLiaison\(admin, user\.id\); if \(reste\.etat !== "aucune"\) return [^;]*status: 500/);
  });
  await test("⚠️ sans la migration 064, aucune marque ne se propose ; une panne n'est pas une absence", async () => {
    const base = (codes: Record<string, string>) => ({ from: (t: string) => ({ select: () => ({ limit: async () => ({ error: codes[t] ? { code: codes[t] } : null }) }) }) }) as never;
    assert.deepEqual([await socleAbsent(base({})), await socleAbsent(base({ seances_jumelles: "PGRST205" })), await socleAbsent(base({ travaux_en_cours: "42P01" })), await socleAbsent(base({ workouts: "42703" })), await socleAbsent(base({ workouts: "57014" }))], [false, true, true, true, false]);
    for (const x of ["garmin", "hammerhead", "wahoo"]) for (const r of ["status", "oauth/start"]) assert.match(code(`src/app/api/${x}/${r}/route.ts`), /\|\| await socleAbsent\(admin\)\) return/, `${x} ${r}`);
  });
  await test("le passage relit toutes les 6 heures, un coureur en panne n'arrête pas les autres, le temps est compté", async () => {
    const lu = async (h: number, jusquA = Infinity) => { const m = monde({ l: { derniere_synchro: new Date(T0 - h * 36e5).toISOString() } }), w = wahoo(); await passageWahoo(m.admin, conf, jusquA, { f: w.f, maintenant: () => T0, replan: plan([]) }); return w.appels.length; };
    assert.deepEqual([await lu(5), await lu(7), await lu(7, T0)], [0, 1, 0]); const cron = code("src/app/api/cron/sync-all/route.ts"); assert.match(cron, /\n  try \{ await effacementsWahoo\(admin, configurationWahoo\(\)\); \}/, "un effacement dépend de nos clés"); assert.ok(avant(cron, "await effacementsWahoo(", "await passageGarmin(")); assert.match(cron, /await passageWahoo\(admin, wahoo, debut \+ 40_000\)/);
  });
  await test("rendre l'accès : occupé, on garde tout ; refus ou réglage mort, on efface quand même et on le dit", async () => {
    const e = async (s: number | null) => (await retirerAcces("a", wahoo({ s: () => s }).f)).etat; assert.deepEqual([await e(null), await e(503), await e(429), await e(401)], ["fait", "aReessayer", "aReessayer", "aLaMain"]);
    const m = monde({ l: { jeton_expire_le: new Date(0).toISOString() } }); assert.equal((await rendreAccesWahoo(m.admin, conf, m.L(), wahoo({ s: () => 401, corpsErreur: { error: "invalid_client" } }).f)).etat, "aLaMain", "nos réglages bloquent le droit à l'effacement"); assert.equal((await rendreAccesWahoo(m.admin, null, m.L())).etat, "aLaMain");
    const d = code("src/app/api/wahoo/deconnexion/route.ts"); assert.ok(avant(d, 'if (r.etat === "aReessayer") return', "await finirEffacement(")); assert.match(d, /enCours: !efface/);
    const s = code("src/app/api/account/delete/route.ts"); assert.ok(avant(s, "await rendreAccesWahoo(", "auth.admin.deleteUser(")); assert.match(s, /ok: true, garminAVerifier, hammerheadAVerifier, wahooAVerifier/);
    for (const f of ["src/components/settings/SettingsView.tsx", "src/components/auth/SupprimerInscription.tsx"]) assert.match(code(f), /if \(j\.wahooAVerifier\) toast\.warning\([^;]*WAHOO_I18N\.fr\)\.retirerAVerifier/, f);
  });

  console.log("Confidentialité et écran");
  await test("⚠️ relié à Wahoo : rien ne part chez Gemini, même avec un oui ; après l'effacement, le oui revient", () => {
    const oui = { ...champsConsentement("ecran"), ...champsAccordIA(true) }; assert.equal(aAccordIA(oui), true);
    assert.deepEqual([aAccordIA({ ...oui, ...champsWahooDirect() }), etatAccordIA({ ...oui, ...champsWahooDirect() }), aAccordIA({ ...oui, ...WAHOO_DIRECT_EFFACE })], [false, "wahoo", true]); assert.equal(aAccordIA({ ...oui, ...champsGarminDirect(), ...WAHOO_DIRECT_EFFACE }), false);
    assert.match(code("src/app/api/auth/accord-ia/route.ts"), /corps\.accord && recoitWahooDirect\(user\.app_metadata\)\) return [^;]*ia_wahoo/); assert.match(code("src/components/auth/AccordIA.tsx"), /if \(etat === "wahoo"\) return <p[^>]*>\{t\.wahoo\}<\/p>;/);
  });
  await test("jetons hors de portée du navigateur ; source acceptée par la base", () => {
    const sql = readFileSync(join(ROOT, "supabase/migrations/066_wahoo_liaisons.sql"), "utf8"); for (const x of [/enable row level security;/, /revoke all on table public\.wahoo_liaisons from anon, authenticated;/, /on delete cascade/, /add value if not exists 'wahoo'/, /unique index if not exists wahoo_liaisons_compte_key/]) assert.match(sql, x);
    const s = code("src/app/api/wahoo/status/route.ts"); assert.doesNotMatch(s, /jeton|renouvellement|wahoo_user_id/); assert.match(s, /statut_illisible" \}, \{ status: 503 \}/);
  });
  await test("ce qu'on demande à intervals.icu ignore les séances Wahoo ; la fiche cite Wahoo", () => {
    assert.ok(estLiaisonDirecte("wahoo:1"));
    for (const f of ["src/app/api/tracks/import/route.ts", "src/app/api/intervals/status/route.ts", "src/lib/intervals/tracks.ts"]) { const c = code(f); assert.equal((c.match(/"wahoo:%"/g) ?? []).length, (c.match(/"polar:%"/g) ?? []).length, f); }
    assert.match(code("src/app/api/activity-detail/route.ts"), /startsWith\(PREFIXE_WAHOO\) \? "wahoo"/); assert.match(code("src/components/admin/SessionDetail.tsx"), /origine === "wahoo" \? \(WAHOO_I18N\[lang\]/);
  });
  const rendu = (s: Partial<StatutWahoo>) => renderToStaticMarkup(createElement(CorpsWahoo, { statut: { disponible: true, reliee: false, ...s }, d: WAHOO_I18N.fr, lang: "fr", occupe: null, onLire: () => {}, onRetirer: () => {} } as never)).replace(/&#x27;/g, "'");
  await test("l'écran montre le logo et le bouton, le détail se déplie dessous ; l'effacement avant le retrait, en 5 langues", () => {
    const d = WAHOO_I18N.fr, h = rendu({}), b = h.indexOf('href="/api/wahoo/oauth/start"'); assert.ok(b > 0); const plie = h.slice(h.indexOf("<details"), h.indexOf("</details>")); for (const x of [d.donnees, d.limites, "/confidentialite"]) assert.ok(plie.includes(x), x);
    // Qui a accepté l'IA la voit coupée : dit en clair AVANT le bouton, jamais seulement replié.
    const ia = rendu({ iaActive: true }); assert.ok(ia.indexOf(d.iaCourt) > 0 && ia.indexOf(d.iaCourt) < ia.indexOf("oauth/start")); assert.ok(!h.includes(d.iaCourt));
    assert.match(code("src/app/api/wahoo/status/route.ts"), /iaActive: aAccordIA\(user\.app_metadata\)/);
    assert.ok(rendu({ reliee: true }).includes(d.reliee)); const p = rendu({ reliee: true, accesPerdu: true }); assert.ok(p.includes(d.perdu) && !p.includes(d.reliee)); assert.ok(rendu({ reliee: true, intervals: true }).includes(d.pause)); assert.ok(rendu({ reliee: true, intervals: true, accesPerdu: true }).includes(d.perduPause), "l'effacement est tu"); assert.ok(!rendu({ intervals: true }).includes("oauth/start"));
    for (const [l, x] of Object.entries(WAHOO_I18N)) { assert.match(x.retirerConfirme, /effac|erased|gelöscht|borrar|apagad/, l); assert.match(x.perdu, /7 /, l); assert.match(x.donnees, /GPS/, l); assert.match(x.limites, /Google/, l); assert.ok(!JSON.stringify(x).includes("Hammerhead") && !JSON.stringify(x).includes("Karoo"), l); }
    assert.equal((readFileSync(join(ROOT, "src/app/legalI18n.ts"), "utf8").match(/"Wahoo — [^"]*Gemini[^"]*7 [^"]*"/g) ?? []).length, 5);
    assert.equal(messageLecture({ etat: "ok", fresh: 0, refus: 1 }, d).ok, false); assert.equal(messageLecture({ etat: "ok", fresh: 0 }, d).texte, d.res0); assert.equal(messageLecture(null, d).ok, false);
  });

  console.log(`\nWahoo : ${passed} passés, ${fails.length} échoués`);
  if (fails.length) { console.error(fails.join("\n")); process.exit(1); }
}
void main();
