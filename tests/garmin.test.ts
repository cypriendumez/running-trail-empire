/**
 * LA LIAISON DIRECTE À GARMIN, figée le 25/12/2026.
 *  · fermée tant qu'un des trois réglages manque ; · `state` contrôlé avant l'échange ;
 *  · une séance qu'on n'a pas pu écrire est redemandée (jamais acquittée puis perdue) ;
 *  · rien sans accord santé, rien en double avec intervals.icu, rien vers Gemini ;
 *  · retrait : Garmin d'abord, notre ligne ensuite.
 *   npx tsx tests/garmin.test.ts
 */
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { aRenouveler, configurationGarmin, defiDe, echangerCode, lireCookie, lireIdentifiant, lireReponseJetons, nouveauVerificateur, retirerAcces, urlAutorisation, valeurCookie } from "../src/lib/garmin/oauth";
import { creditGarmin, ligneActivite, typeDe } from "../src/lib/garmin/activites";
import { accesValable, type LiaisonGarmin } from "../src/lib/garmin/liaison";
import { rendreAccesGarmin } from "../src/lib/garmin/retrait";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { CorpsGarmin, type StatutGarmin } from "../src/components/garmin/CarteGarmin";
import { GARMIN_I18N, LIEN_GARMIN } from "../src/components/garmin/garminI18n";
import { metriquesDe, nuitDe, remplaceNuit } from "../src/lib/garmin/sante";
import { reprendreNuits, traiterAlertes } from "../src/lib/garmin/alertes";
import { aAccordIA, champsAccordIA, champsConsentement, champsGarminDirect, etatAccordIA } from "../src/lib/auth/consentement";
import { makeMatcher } from "../src/lib/intervals/workoutRow";

const ROOT = join(import.meta.dirname, "..");
let passed = 0; const fails: string[] = [];
async function test(nom: string, fn: () => void | Promise<void>) {
  try { await fn(); passed++; console.log(`  ✓ ${nom}`); }
  catch (e) { fails.push(`${nom} — ${(e as Error).message.split("\n")[0]}`); console.log(`  ✗ ${nom}`); }
}
const code = (c: string) => readFileSync(join(ROOT, c), "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
const rep = (s: number, c?: unknown) => new Response(c === undefined ? null : JSON.stringify(c), { status: s });
const espion = (f: (u: string, i: RequestInit) => Response) => {
  const appels: { url: string; init: RequestInit }[] = [];
  return { appels, f: (async (u: unknown, i?: RequestInit) => { appels.push({ url: String(u), init: i ?? {} }); return f(String(u), i ?? {}); }) as typeof fetch };
};
const conf = { clientId: "client", clientSecret: "secret-client", cleAlertes: "k".repeat(40) };
const T0 = Date.parse("2026-12-20T10:00:00Z");
const JETONS = { access_token: "a".repeat(20), refresh_token: "r".repeat(20), expires_in: 86400, refresh_token_expires_in: 7775998 };
const GID = "abcdef0123456789";
const liaison: LiaisonGarmin = { user_id: "u-1", garmin_user_id: GID, jeton: "vieux", jeton_expire_le: new Date(T0 + 3600_000).toISOString(), renouvellement: "renouv-1", renouvellement_expire_le: new Date(T0 + 1e9).toISOString(), autorisations: null, reliee_le: "", derniere_reception: null, envoi_accepte_le: null };
const course = { userId: GID, summaryId: "s-1", activityType: "RUNNING", startTimeInSeconds: Date.parse("2026-12-19T23:30:00Z") / 1000, startTimeOffsetInSeconds: 3600, durationInSeconds: 3000, distanceInMeters: 10000, averageHeartRateInBeatsPerMinute: 150, averageRunCadenceInStepsPerMinute: 172, deviceName: "Forerunner 165" };

type Erreur = { code: string; message: string } | null;
/** Base de poche : lit ce que `alertes`, `liaison` et `rangerSeances` demandent, note ce qui est écrit. */
function base(o: { liaison?: LiaisonGarmin | null; erreurLiaison?: Erreur; profil?: Record<string, unknown>; erreurProfil?: Erreur; meta?: Record<string, unknown>; pannAuth?: boolean; seances?: Record<string, unknown>[]; erreurInsert?: Erreur; erreurEcriture?: Erreur; nuits?: Record<string, unknown>[]; suivi?: Record<string, unknown>[]; erreurSante?: Erreur; doublee?: boolean } = {}) {
  const ecrits: { table: string; op: string; v: Record<string, unknown>; ou: [string, unknown][] }[] = [];
  const admin = {
    auth: { admin: { getUserById: async () => o.pannAuth ? { data: null, error: { message: "fetch failed", status: 503 } } : { data: { user: { app_metadata: o.meta ?? champsConsentement("ecran") } }, error: null } } },
    from(table: string) {
      let op = "select", v: Record<string, unknown> = {}; const ou: [string, unknown][] = [];
      const fin = () => {
        if (op !== "select") ecrits.push({ table, op, v, ou });
        if (table === "garmin_liaisons") return op === "select" ? { data: o.liaison === undefined ? liaison : o.liaison, error: o.erreurLiaison ?? null } : { data: null, error: o.erreurEcriture ?? null };
        if (table === "garmin_nuits") return { data: op === "select" ? o.suivi ?? [] : null, error: null };
        if (table === "sleep_data" || table === "hrv_data") return op === "select" ? { data: o.nuits ?? [], error: null } : { data: null, error: o.erreurSante ?? null };
        if (table === "profiles" && op === "update") return { data: o.doublee ? [] : [{ id: "u-1" }], error: null };
        if (table === "profiles") return { data: o.profil ?? {}, error: o.erreurProfil ?? null };
        if (table === "workouts") return op === "select" ? { data: o.seances ?? [], error: null } : { data: null, error: op === "insert" ? o.erreurInsert ?? null : null };
        return { data: [], error: null };
      };
      const q: Record<string, unknown> = {};
      for (const m of ["select", "in", "gte", "lt", "not", "is", "limit", "order"]) q[m] = () => q;
      Object.assign(q, {
        eq: (c: string, x: unknown) => { ou.push([c, x]); return q; },
        insert: (x: Record<string, unknown>) => { op = "insert"; v = x; return q; }, upsert: (x: Record<string, unknown>) => { op = "upsert"; v = x; return q; }, update: (x: Record<string, unknown>) => { op = "update"; v = x; return q; }, delete: () => { op = "delete"; return q; },
        maybeSingle: async () => fin(), then: (ok: (x: unknown) => unknown) => Promise.resolve(fin()).then(ok),
      });
      return q;
    },
  };
  return { admin: admin as never, ecrits, inserees: () => ecrits.filter((e) => e.table === "workouts" && e.op === "insert") };
}

async function main() {
  console.log("Autorisation");
  await test("fermée tant qu'un des trois réglages manque ou que la clé des alertes est courte", () => {
    const env = { GARMIN_CLIENT_ID: "a", GARMIN_CLIENT_SECRET: "b", GARMIN_ALERTES_CLE: "k".repeat(32) };
    assert.ok(configurationGarmin(env));
    for (const k of Object.keys(env)) assert.equal(configurationGarmin({ ...env, [k]: "" }), null, k);
    assert.equal(configurationGarmin({ ...env, GARMIN_ALERTES_CLE: "court" }), null);
  });
  await test("PKCE : le défi est l'empreinte du secret, et le secret ne part pas dans l'adresse", () => {
    const v = nouveauVerificateur();
    assert.match(v, /^[A-Za-z0-9_-]{64}$/);
    assert.equal(defiDe(v), createHash("sha256").update(v).digest("base64url"));
    const u = new URL(urlAutorisation({ clientId: "c", redirectUri: "https://pacevo.fr/r", etat: "e", verificateur: v }));
    assert.equal(u.searchParams.get("code_challenge"), defiDe(v)); assert.equal(u.searchParams.get("code_challenge_method"), "S256");
    assert.ok(!u.toString().includes(v));
  });
  await test("le cookie rend l'état et le secret, et refuse tout autre format", () => {
    const e = "a".repeat(48), v = nouveauVerificateur();
    assert.deepEqual(lireCookie(valeurCookie(e, v)), { etat: e, verificateur: v });
    for (const x of [undefined, "", e, `${e}.court`, `${e}.${v}.x`]) assert.equal(lireCookie(x), null);
  });
  await test("échange : le secret PKCE part, un refus n'est pas une panne, une réponse incomplète non plus un succès", async () => {
    const e = espion(() => rep(200, JETONS));
    const r = await echangerCode(conf, { code: "c", verificateur: "v", redirectUri: "https://x" }, e.f, T0);
    assert.ok(r.ok && r.jetons.accesExpireLe === new Date(T0 + 86400_000).toISOString());
    const corps = new URLSearchParams(String(e.appels[0].init.body));
    assert.equal(corps.get("code_verifier"), "v"); assert.equal(corps.get("grant_type"), "authorization_code");
    assert.deepEqual(await echangerCode(conf, { code: "c", verificateur: "v", redirectUri: "x" }, espion(() => rep(400)).f), { ok: false, code: "refuse", status: 400 });
    assert.deepEqual(await echangerCode(conf, { code: "c", verificateur: "v", redirectUri: "x" }, espion(() => rep(503)).f), { ok: false, code: "indisponible", status: 503 });
    assert.equal(lireReponseJetons({ ...JETONS, refresh_token: undefined }, T0).ok, false);
    assert.equal(lireReponseJetons({ ...JETONS, expires_in: undefined }, T0).ok, false);
  });
  await test("l'identifiant : un 200 sans identifiant n'est pas un succès", async () => {
    assert.deepEqual(await lireIdentifiant("t", espion(() => rep(200, { userId: GID })).f), { ok: true, id: GID });
    assert.deepEqual(await lireIdentifiant("t", espion(() => rep(200, {})).f), { ok: false, status: 502 });
  });
  await test("retour : `state` contrôlé avant l'échange, marqueur IA posé avant la liaison, accès rendu si l'écriture échoue", () => {
    const c = code("src/app/api/garmin/oauth/callback/route.ts");
    const ordre = ["etatsEgaux(url.searchParams", "aConsenti(user.app_metadata)", "identifiantsDe(profil)", "await echangerCode(", "champsGarminDirect()", '.from("garmin_liaisons").upsert('].map((x) => c.indexOf(x));
    assert.ok(ordre.every((x, i) => x > 0 && (i === 0 || x > ordre[i - 1])), String(ordre));
    const bloc23505 = c.slice(c.indexOf('"23505"'), c.indexOf('sortie("dejaRelie")'));
    assert.ok(!bloc23505.includes("rendre()"), "un compte Garmin déjà relié ailleurs perdrait son accès");
    assert.match(c.slice(c.indexOf('sortie("dejaRelie")')), /if \(error\) \{[\s\S]*?await rendre\(\);/);
  });

  console.log("\nJetons");
  await test("renouvelé seulement près de la fin ; le nouveau jeton de renouvellement est gardé, sous condition de l'ancien", async () => {
    assert.equal(aRenouveler(new Date(T0 + 3600_000).toISOString(), T0), false);
    assert.equal(aRenouveler(new Date(T0 + 60_000).toISOString(), T0), true);
    assert.equal(aRenouveler("illisible", T0), true);
    const b = base(); const e = espion(() => rep(200, JETONS));
    assert.deepEqual(await accesValable(b.admin, conf, { ...liaison, jeton_expire_le: new Date(T0).toISOString() }, e.f, T0), { ok: true, acces: JETONS.access_token });
    assert.equal(b.ecrits[0].v.renouvellement, JETONS.refresh_token);
    assert.deepEqual(b.ecrits[0].ou, [["user_id", "u-1"], ["renouvellement", "renouv-1"]]);
    assert.deepEqual(await accesValable(base({ erreurEcriture: { code: "57014", message: "x" } }).admin, conf, { ...liaison, jeton_expire_le: new Date(T0).toISOString() }, e.f, T0), { ok: false, status: 503 });
  });
  await test("retrait : occupé, on réessaie ; refus durable, à la main ; déjà retiré, c'est fait", async () => {
    const l = { ...liaison, jeton_expire_le: new Date(Date.now() + 3600_000).toISOString() };
    const pour = async (s: number) => (await rendreAccesGarmin(base().admin, conf, l, espion(() => rep(s)).f)).etat;
    assert.equal(await pour(204), "fait"); assert.equal(await pour(401), "fait"); assert.equal(await pour(503), "aReessayer"); assert.equal(await pour(403), "aLaMain");
    assert.equal((await rendreAccesGarmin(base().admin, null, l)).etat, "aLaMain");
    const e = espion(() => rep(204)); await retirerAcces("tok", e.f);
    assert.equal(e.appels[0].init.method, "DELETE");
  });
  await test("déconnexion et suppression de compte : Garmin d'abord, l'effacement ensuite", () => {
    const d = code("src/app/api/garmin/deconnexion/route.ts");
    assert.ok(d.indexOf("await rendreAccesGarmin(") > 0 && d.indexOf("await rendreAccesGarmin(") < d.indexOf('.from("garmin_liaisons").delete()'));
    assert.match(d, /r\.etat === "aReessayer"\) return NextResponse\.json\([^\n]*503/);
    const s = code("src/app/api/account/delete/route.ts");
    assert.ok(s.indexOf("await rendreAccesGarmin(") > 0 && s.indexOf("await rendreAccesGarmin(") < s.indexOf("admin.storage.from(seau)"));
    assert.match(s, /if \(r\.etat === "aReessayer"\) return echec\("retrait de l'accès Garmin"/);
  });

  console.log("\nSéance");
  await test("jour LOCAL, kilomètres, allure, cadence non doublée, dénivelé absent = inconnu", () => {
    const l = ligneActivite(course, "u-1") as Record<string, unknown>;
    assert.equal(l.date, "2026-12-20"); assert.equal(l.distance_km, 10); assert.equal(l.avg_pace_min_km, 5); assert.equal(l.avg_cadence_spm, 172);
    assert.equal(l.elevation_gain_m, null); assert.equal(l.external_id, "garmin:s-1"); assert.equal(l.appareil, "Garmin Forerunner 165");
    assert.equal((ligneActivite({ ...course, totalElevationGainInMeters: 0 }, "u") as Record<string, unknown>).elevation_gain_m, 0);
  });
  await test("sans identifiant, sans décalage horaire, sans durée, ou parente d'un multisport : pas de ligne", () => {
    for (const x of [{ summaryId: undefined }, { startTimeOffsetInSeconds: undefined }, { durationInSeconds: 0 }, { startTimeInSeconds: undefined }, { isParent: true }]) assert.equal(ligneActivite({ ...course, ...x }, "u"), null, JSON.stringify(x));
  });
  await test("trail et vélo à leur place, sport inconnu exclu de la course, Garmin toujours cité", () => {
    assert.equal((ligneActivite({ ...course, activityType: "TRAIL_RUNNING" }, "u") as Record<string, unknown>).type, "trail");
    const velo = ligneActivite({ ...course, activityType: "ROAD_BIKING" }, "u") as Record<string, unknown>;
    assert.equal(velo.sport, "bike"); assert.equal(velo.avg_pace_min_km, null); assert.equal(velo.avg_cadence_spm, null);
    assert.equal(typeDe({ activityType: "PARACHUTE" }), null);
    assert.equal((ligneActivite({ ...course, activityType: "PARACHUTE" }, "u") as Record<string, unknown>).sport, "other");
    assert.equal(creditGarmin("unknown"), "Garmin"); assert.equal(creditGarmin(null), "Garmin"); assert.equal(creditGarmin("Garmin fenix 8"), "Garmin fenix 8");
  });

  console.log("\nRéception");
  const envoi = { activities: [course] };
  await test("une séance est rangée une fois, même reçue deux fois dans l'envoi", async () => {
    const b = base(); const r = await traiterAlertes(b.admin, { activities: [course, { ...course, durationInSeconds: 3010 }] }, T0);
    assert.deepEqual(r, { aRenvoyer: false, nouvelles: [{ userId: "u-1", fresh: 1 }] });
    assert.equal(b.inserees().length, 1); assert.equal(b.inserees()[0].v.duration_seconds, 3010);
  });
  await test("⚠️ écriture refusée, liaison, profil ou accord illisibles : Garmin doit renvoyer", async () => {
    const panne = { code: "57014", message: "timeout" };
    for (const o of [{ erreurInsert: panne }, { erreurLiaison: panne }, { erreurProfil: panne }, { pannAuth: true }]) {
      const r = await traiterAlertes(base(o).admin, envoi, T0);
      assert.equal(r.aRenvoyer, true, JSON.stringify(o)); assert.equal(r.nouvelles.length, 0);
    }
  });
  await test("sans accord santé, sans liaison, ou relié à intervals.icu : rien n'est écrit, rien n'est redemandé", async () => {
    for (const o of [{ meta: {} }, { liaison: null }, { profil: { intervals_athlete_id: "i1", intervals_api_key: "oauth:abc" } }]) {
      const b = base(o); const r = await traiterAlertes(b.admin, envoi, T0);
      assert.equal(b.inserees().length, 0, JSON.stringify(o)); assert.equal(r.aRenvoyer, false, JSON.stringify(o));
    }
  });
  await test("la même sortie déjà là (téléphone) n'est pas comptée deux fois", async () => {
    const b = base({ seances: [{ id: "w", date: "2026-12-20", external_id: null, duration_seconds: 3010, sport: "run", distance_km: 10.1 }] });
    await traiterAlertes(b.admin, envoi, T0);
    assert.equal(b.inserees().length, 0);
  });
  await test("désinscription et partage modifié : la bonne ligne, et un échec est redemandé", async () => {
    const b = base();
    await traiterAlertes(b.admin, { deregistrations: [{ userId: GID }], userPermissionsChange: [{ userId: GID, permissions: ["ACTIVITY_EXPORT"] }] }, T0);
    assert.deepEqual(b.ecrits.map((e) => [e.op, e.ou]), [["delete", [["garmin_user_id", GID]]], ["update", [["garmin_user_id", GID]]]]);
    assert.equal((await traiterAlertes(base({ erreurEcriture: { code: "x", message: "x" } }).admin, { deregistrations: [{ userId: GID }] }, T0)).aRenvoyer, true);
  });
  await test("la route contrôle la clé AVANT de lire le corps, et ne répond 200 que si tout est rangé", () => {
    const c = code("src/app/api/garmin/alertes/[cle]/route.ts");
    assert.ok(c.indexOf("if (!secretValide(") > 0 && c.indexOf("if (!secretValide(") < c.indexOf("req.json()"));
    assert.match(c, /return bilan\.aRenvoyer \? NextResponse\.json\([^\n]*status: 503/);
  });

  console.log("\nSommeil et cœur");
  const REVEIL = Date.parse("2026-12-20T06:00:00Z");
  const nuit = (x: Record<string, unknown> = {}) => ({ userId: GID, summaryId: "n-1", calendarDate: "2026-12-20", startTimeInSeconds: REVEIL / 1000 - 27600, durationInSeconds: 27000, awakeDurationInSeconds: 600, deepSleepDurationInSeconds: 5400, lightSleepDurationInSeconds: 16200, remSleepInSeconds: 5400, validation: "ENHANCED_FINAL", overallSleepScore: { value: 82 }, timeOffsetSleepSpo2: { "0": 95, "60": 97 }, ...x });
  const COURTE = { startTimeInSeconds: REVEIL / 1000 - 11400, durationInSeconds: 10800, overallSleepScore: undefined };
  await test("la nuit garde ce que Garmin mesure ; ce qui manque reste vide, jamais 0", () => {
    const n = nuitDe(nuit(), "u-1", T0)!.ligne;
    assert.deepEqual([n.date, n.total_sleep_min, n.deep_sleep_min, n.light_sleep_min, n.rem_sleep_min, n.awake_min, n.sleep_score, n.source], ["2026-12-20", 450, 90, 270, 90, 10, 82, "garmin"]);
    const v = nuitDe(nuit({ validation: "AUTO_FINAL", remSleepInSeconds: 0, awakeDurationInSeconds: undefined, overallSleepScore: undefined, timeOffsetSleepSpo2: undefined }), "u-1", T0)!.ligne;
    assert.deepEqual([v.rem_sleep_min, v.awake_min, v.sleep_score, v.deep_sleep_min], [null, null, null, 90]);
    const z = nuitDe(nuit({ deepSleepDurationInSeconds: 0, lightSleepDurationInSeconds: 0, remSleepInSeconds: 0 }), "u-1", T0)!.ligne; assert.deepEqual([z.deep_sleep_min, z.light_sleep_min, z.rem_sleep_min], [null, null, null]);
    for (const x of [{ validation: "MANUAL" }, { validation: "OFF_WRIST" }, { calendarDate: undefined }, { durationInSeconds: 0 }]) assert.equal(nuitDe(nuit(x), "u-1", T0), null, JSON.stringify(x));
  });
  await test("⚠️ réveillé à 3 h, montre synchronisée : la demi-nuit provisoire attend, puis compte si elle était vraie", async () => {
    const c = nuit({ ...COURTE, validation: "ENHANCED_TENTATIVE" }); const tot = REVEIL + 10 * 60_000, tard = REVEIL + 2 * 3600_000;
    assert.equal(nuitDe(c, "u-1", tot)!.tropTot, true); assert.equal(nuitDe(c, "u-1", tard)!.tropTot, false); assert.equal(nuitDe({ ...c, validation: "ENHANCED_FINAL" }, "u-1", tot)!.tropTot, false);
    const V = { userId: GID, calendarDate: "2026-12-20", lastNightAvg: 58 };
    const b = base(); const r = await traiterAlertes(b.admin, { sleeps: [c], hrv: [V] }, tot);
    assert.deepEqual(r, { aRenvoyer: false, nouvelles: [] }); const [m] = b.ecrits.filter((e) => e.op === "upsert"); assert.equal(m.table, "garmin_nuits");
    const attente = (m.v as unknown as { attente: { nuit: object; vfc: object } }[])[0].attente; assert.deepEqual(attente, { nuit: c, vfc: V }, "nuit ou VFC perdue");
    assert.equal(b.ecrits.filter((e) => e.op === "upsert").length, 1, "la demi-nuit est déjà donnée au coach");
    // Garmin ne renvoie rien : la vraie nuit courte compte quand même, avec sa VFC.
    const suivi = [{ user_id: "u-1", date: "2026-12-20", debut: null, finale: false, attente }];
    const encore = base({ suivi }); assert.deepEqual(await reprendreNuits(encore.admin, tot), []); assert.deepEqual(encore.ecrits, [], "réécrite toutes les 10 minutes");
    const x = base({ suivi }); assert.deepEqual(await reprendreNuits(x.admin, tard), [{ userId: "u-1", fresh: 0 }]);
    assert.deepEqual(x.ecrits.filter((e) => e.op === "upsert").map((e) => e.table), ["sleep_data", "hrv_data", "garmin_nuits"]);
    assert.equal((x.ecrits.find((e) => e.table === "garmin_nuits")!.v as unknown as { attente: unknown }[])[0].attente, null);
    assert.deepEqual(await reprendreNuits(base({ suivi, meta: {} }).admin, tard), [], "santé rangée sans accord");
  });
  await test("deux versions de la même nuit : la dernière, même plus courte ; deux sommeils : le plus long", async () => {
    const lue = (x: Record<string, unknown>) => nuitDe(nuit(x), "u-1", T0)!; const connue = { debut: REVEIL / 1000 - 27600, finale: false, minutes: 455 };
    assert.equal(remplaceNuit(lue({}), connue), true); assert.equal(remplaceNuit(lue({ validation: "ENHANCED_TENTATIVE" }), { ...connue, finale: true }), false);
    assert.equal(remplaceNuit(lue({ startTimeInSeconds: 5 }), connue), false); assert.equal(remplaceNuit(lue({ startTimeInSeconds: 5 }), { ...connue, minutes: 90 }), true);
    const enBase = [{ date: "2026-12-20", total_sleep_min: 455, sleep_score: null, source: "garmin" }], suivi = [{ date: "2026-12-20", debut: connue.debut, finale: false, attente: null }];
    const b = base({ nuits: enBase, suivi }); const r = await traiterAlertes(b.admin, { sleeps: [nuit({ overallSleepScore: { value: 48 } })] }, T0);
    assert.deepEqual(r.nouvelles, [{ userId: "u-1", fresh: 0, corrigees: ["2026-12-20"] }], "bonne nuit devenue mauvaise : la séance du jour doit être revue");
    const ecrites = async (o: object) => { const x = base(o); await traiterAlertes(x.admin, { sleeps: [nuit()] }, T0); return x.ecrits.filter((e) => e.table === "sleep_data").length; };
    assert.equal(await ecrites({ nuits: [{ ...enBase[0], total_sleep_min: 480 }] }), 0); assert.equal(await ecrites({ nuits: [{ ...enBase[0], total_sleep_min: 480, source: "manual" }] }), 1);
  });
  await test("sommeil et VFC rangés, plan du matin demandé ; en panne, Garmin renvoie", async () => {
    const corps = { sleeps: [nuit()], hrv: [{ userId: GID, calendarDate: "2026-12-20", lastNightAvg: 58 }] };
    const b = base(); assert.deepEqual(await traiterAlertes(b.admin, corps, T0), { aRenvoyer: false, nouvelles: [{ userId: "u-1", fresh: 0 }] });
    assert.deepEqual(b.ecrits.filter((e) => e.op === "upsert").map((e) => e.table), ["sleep_data", "hrv_data", "garmin_nuits"]);
    const p = await traiterAlertes(base({ erreurSante: { code: "57014", message: "x" } }).admin, corps, T0); assert.equal(p.aRenvoyer, true); assert.deepEqual(p.nouvelles, []);
  });
  await test("⚠️ santé : rien sans accord en vigueur, rien si le coureur est relié à intervals.icu", async () => {
    for (const o of [{ meta: {} }, { profil: { intervals_athlete_id: "i1", intervals_api_key: "k" } }, { liaison: null }]) {
      const b = base(o); await traiterAlertes(b.admin, { sleeps: [nuit()], hrv: [{ userId: GID, calendarDate: "2026-12-20", lastNightAvg: 58 }], userMetrics: [{ userId: GID, calendarDate: "2026-12-20", vo2Max: 52 }] }, T0);
      assert.deepEqual(b.ecrits.filter((e) => e.table !== "error_logs"), [], JSON.stringify(o));
    }
  });
  await test("FC de repos du moment, VO2max de course seulement, valeurs absurdes écartées", () => {
    const r = (calendarDate: string, v: number) => ({ calendarDate, restingHeartRateInBeatsPerMinute: v });
    assert.equal(metriquesDe([r("2026-12-20", 48), r("2026-12-19", 52)], [], T0)!.metriques.restingHR, 48);
    assert.equal(metriquesDe([r("2026-12-19", 52)], [], T0, "2026-12-20"), null, "un résumé en retard remplace la valeur du jour");
    for (const x of [r("2026-12-01", 52), r("2026-12-20", 0), r("2026-12-20", 240)]) assert.equal(metriquesDe([x], [], T0), null);
    assert.equal(metriquesDe([], [{ calendarDate: "2026-12-20", vo2MaxCycling: 60 }], T0), null);
  });
  await test("un ancien relevé de VO2max entre dans la courbe sans devenir la valeur du moment ; FC max gardée", async () => {
    const avant = { vo2max: 52, maxHR: 190, updatedAt: "2026-12-19T00:00:00Z", vo2maxHistory: [{ date: "2026-12-19", v: 52 }] };
    const envoi = (o: object) => { const b = base({ profil: { garmin_metrics: avant }, ...o }); return { b, r: traiterAlertes(b.admin, { userMetrics: [{ userId: GID, calendarDate: "2026-12-10", vo2Max: 50 }] }, T0) }; };
    const x = envoi({}); await x.r; const m = x.b.ecrits.find((e) => e.table === "profiles")!;
    assert.deepEqual([(m.v.garmin_metrics as { vo2max: number }).vo2max, (m.v.garmin_metrics as { maxHR: number }).maxHR], [52, 190]);
    assert.ok(m.ou.some(([c, v]) => c === "garmin_metrics->>updatedAt" && v === avant.updatedAt), "deux envois simultanés s'effacent");
    assert.equal((await envoi({ doublee: true }).r).aRenvoyer, true);
  });

  console.log("\nL'écran et les textes");
  const rendu = (s: Partial<StatutGarmin>, lang: keyof typeof GARMIN_I18N = "fr") => renderToStaticMarkup(createElement(CorpsGarmin, { d: GARMIN_I18N[lang], lang, statut: { disponible: true, reliee: false, ...s }, occupe: false, onEnvoi: () => {}, onRetirer: () => {} })).replace(/&#x27;/g, "'").replace(/&amp;/g, "&");
  await test("avant de relier : données reçues et arrêt de l'IA, dans les 5 langues ; relié à intervals.icu, aucun bouton", () => {
    for (const l of Object.keys(GARMIN_I18N) as (keyof typeof GARMIN_I18N)[]) {
      const h = rendu({}, l), lien = h.indexOf('href="/api/garmin/oauth/start"');
      for (const k of ["donnees", "ia"] as const) assert.ok(h.indexOf(GARMIN_I18N[l][k]) > 0 && h.indexOf(GARMIN_I18N[l][k]) < lien, `${l}.${k}`);
      assert.deepEqual(Object.keys(GARMIN_I18N[l]).sort(), Object.keys(GARMIN_I18N.fr).sort()); assert.ok(Object.values(GARMIN_I18N[l]).every((v) => v.trim()));
    }
    assert.ok(!rendu({ intervals: true }).includes("oauth/start"));
  });
  await test("⚠️ l'accord d'envoi : ce qui part, l'interdiction et la politique de Garmin AVANT le bouton, jamais repliés", () => {
    const h = rendu({ reliee: true }), d = GARMIN_I18N.fr, bouton = h.indexOf(d.envoiOui);
    for (const x of [d.envoiQuoi, d.envoiFormule, d.envoiInterdit, `href="${LIEN_GARMIN}"`]) assert.ok(h.indexOf(x) > 0 && h.indexOf(x) < bouton, x);
    assert.ok(!/<details|type="checkbox"/.test(h)); assert.ok(h.includes(d.source));
    assert.ok(!rendu({ reliee: true, envoiAccepte: true }).includes(d.envoiOui)); assert.ok(!rendu({ reliee: true, intervals: true }).includes(d.envoiOui));
    assert.ok(rendu({ reliee: true, intervals: true, envoiAccepte: true }).includes(d.envoiNon), "en pause, l'accord ne peut plus être retiré"); assert.ok(rendu({ reliee: true, envoiAccepte: true, envoiRefuse: true }).includes(d.envoiBloque)); assert.ok(rendu({ reliee: true, seances: false }).includes(d.retSansSeances));
  });
  await test("la politique de confidentialité et la suppression de compte nomment Garmin dans les 5 langues", () => {
    const l = readFileSync(join(ROOT, "src/app/legalI18n.ts"), "utf8"), g = l.match(/"Garmin — [^"]*"/g) ?? [];
    assert.equal(g.length, 5); for (const x of g) { assert.ok(x.includes(LIEN_GARMIN) && x.includes("Gemini")); }
    assert.equal((readFileSync(join(ROOT, "src/app/suppression-compte/textes.ts"), "utf8").match(/Garmin/g) ?? []).length >= 5, true);
  });

  console.log("\nAilleurs");
  await test("une séance reçue de Garmin cite Garmin, reconnue par son identifiant", () => {
    assert.match(code("src/app/api/activity-detail/route.ts"), /startsWith\(PREFIXE_GARMIN\) \? "garmin"/); assert.match(code("src/components/admin/SessionDetail.tsx"), /origine === "garmin" \? \(GARMIN_I18N\[lang\]/);
  });
  await test("aucune donnée d'un compte Garmin direct ne part chez Gemini, même avec l'accord IA", () => {
    const oui = { ...champsConsentement("ecran"), ...champsAccordIA(true) };
    assert.equal(aAccordIA(oui), true);
    assert.equal(aAccordIA({ ...oui, ...champsGarminDirect() }), false);
    assert.equal(etatAccordIA({ ...champsConsentement("ecran"), ...champsGarminDirect() }), "garmin");
    assert.match(code("src/components/auth/AccordIA.tsx"), /if \(etat === "garmin"\) return <p[^>]*>\{t\.garmin\}<\/p>;\s*const bouton/, "un bouton qui ne sert à rien");
    assert.match(code("src/components/ghost-runner/GhostRunner.tsx"), /\{!watchStatus\?\.direct && <ol/);
  });
  await test("en passant à intervals.icu, la séance Garmin est reprise, pas doublée", () => {
    const m = makeMatcher([{ id: "g", date: "2026-12-20", title: "Course à pied", external_id: "garmin:s-1", duration_seconds: 3000, sport: "run", distance_km: 10 }]);
    assert.equal(m({ id: "i9", date: "2026-12-20", title: "Lyon Course", reperes: { durees: [3005], sport: "run", km: 10 } }), "g");
  });
  await test("les traces et l'état d'intervals.icu ignorent les séances Garmin directes", () => {
    for (const f of ["src/app/api/intervals/status/route.ts", "src/app/api/tracks/import/route.ts", "src/lib/intervals/tracks.ts"]) {
      const c = code(f); assert.equal((c.match(/"polar:%"/g) ?? []).length, (c.match(/"garmin:%"/g) ?? []).length, f);
    }
  });
  await test("la table des jetons est fermée au public, et part avec le compte", () => {
    const sql = readFileSync(join(ROOT, "supabase/migrations/062_garmin_liaisons.sql"), "utf8");
    for (const x of [/enable row level security;/, /revoke all on table public\.garmin_liaisons from anon, authenticated;/, /on delete cascade/, /unique index if not exists garmin_liaisons_garmin_user_id_key/]) assert.match(sql, x);
    assert.doesNotMatch(sql, /create policy/i);
  });

  console.log(`\n${passed} réussis, ${fails.length} échoués`);
  if (fails.length) { for (const f of fails) console.log("  ✗ " + f); process.exit(1); }
}
main();
