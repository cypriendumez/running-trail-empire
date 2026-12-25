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
import { traiterAlertes } from "../src/lib/garmin/alertes";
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
function base(o: { liaison?: LiaisonGarmin | null; erreurLiaison?: Erreur; profil?: Record<string, unknown>; erreurProfil?: Erreur; meta?: Record<string, unknown>; pannAuth?: boolean; seances?: Record<string, unknown>[]; erreurInsert?: Erreur; erreurEcriture?: Erreur } = {}) {
  const ecrits: { table: string; op: string; v: Record<string, unknown>; ou: [string, unknown][] }[] = [];
  const admin = {
    auth: { admin: { getUserById: async () => o.pannAuth ? { data: null, error: { message: "fetch failed", status: 503 } } : { data: { user: { app_metadata: o.meta ?? champsConsentement("ecran") } }, error: null } } },
    from(table: string) {
      let op = "select", v: Record<string, unknown> = {}; const ou: [string, unknown][] = [];
      const fin = () => {
        if (op !== "select") ecrits.push({ table, op, v, ou });
        if (table === "garmin_liaisons") return op === "select" ? { data: o.liaison === undefined ? liaison : o.liaison, error: o.erreurLiaison ?? null } : { data: null, error: o.erreurEcriture ?? null };
        if (table === "profiles") return { data: o.profil ?? {}, error: o.erreurProfil ?? null };
        if (table === "workouts") return op === "select" ? { data: o.seances ?? [], error: null } : { data: null, error: op === "insert" ? o.erreurInsert ?? null : null };
        return { data: [], error: null };
      };
      const q: Record<string, unknown> = {};
      for (const m of ["select", "in", "gte", "is", "limit", "order"]) q[m] = () => q;
      Object.assign(q, {
        eq: (c: string, x: unknown) => { ou.push([c, x]); return q; },
        insert: (x: Record<string, unknown>) => { op = "insert"; v = x; return q; }, update: (x: Record<string, unknown>) => { op = "update"; v = x; return q; }, delete: () => { op = "delete"; return q; },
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

  console.log("\nAilleurs");
  await test("aucune donnée d'un compte Garmin direct ne part chez Gemini, même avec l'accord IA", () => {
    const oui = { ...champsConsentement("ecran"), ...champsAccordIA(true) };
    assert.equal(aAccordIA(oui), true);
    assert.equal(aAccordIA({ ...oui, ...champsGarminDirect() }), false);
    assert.equal(etatAccordIA({ ...champsConsentement("ecran"), ...champsGarminDirect() }), "non");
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
