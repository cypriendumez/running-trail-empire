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
import { AccordEnvoi, CorpsGarmin, type StatutGarmin } from "../src/components/garmin/CarteGarmin";
import { GARMIN_I18N, LIEN_GARMIN } from "../src/components/garmin/garminI18n";
import { GARDES_T } from "../src/lib/coach/gardesSemaineI18n";
import { TEXTES_DONNEES_DEMANDEES } from "../src/lib/intervals/donneesDemandeesI18n";
import { metriquesDe, nuitDe, remplaceNuit } from "../src/lib/garmin/sante";
import { passageGarmin } from "../src/lib/garmin/passage";
import { recalerApresGarmin } from "../src/lib/intervals/syncAndCoach";
import { marquerARecaler, traiterAlertes } from "../src/lib/garmin/alertes";
import { rangerSante } from "../src/lib/garmin/rangerSante";
import { aAccordIA, champsAccordIA, champsConsentement, champsGarminDirect, etatAccordIA } from "../src/lib/auth/consentement";
import { makeMatcher } from "../src/lib/intervals/workoutRow";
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
function base(o: { liaison?: LiaisonGarmin | null; erreurLiaison?: Erreur; profil?: Record<string, unknown>; erreurProfil?: Erreur; meta?: Record<string, unknown>; pannAuth?: boolean; seances?: Record<string, unknown>[]; erreurInsert?: Erreur; erreurEcriture?: Erreur; nuits?: Record<string, unknown>[]; suivi?: Record<string, unknown>[]; erreurSante?: Erreur; erreurPlace?: Erreur; erreurVo2?: Erreur; doublee?: boolean } = {}) {
  const ecrits: { table: string; op: string; v: Record<string, unknown>; ou: [string, unknown][] }[] = [];
  const admin = {
    auth: { admin: { getUserById: async () => o.pannAuth ? { data: null, error: { message: "fetch failed", status: 503 } } : { data: { user: { app_metadata: o.meta ?? champsConsentement("ecran") } }, error: null } } },
    from(table: string) {
      let op = "select", v: Record<string, unknown> = {}; const ou: [string, unknown][] = [];
      const fin = () => {
        // La place du rangement (`rangement_pris_le`) : toujours libre ici, et tue. `memoire`, plus bas, l'applique vraiment.
        const place = "rangement_pris_le" in v;
        if (op !== "select" && !place) ecrits.push({ table, op, v, ou });
        if (place) return { data: [{ fc_repos_le: null }], error: o.erreurPlace ?? null };
        if (table === "garmin_liaisons") return op === "select" ? { data: o.liaison === undefined ? liaison : o.liaison, error: o.erreurLiaison ?? null } : { data: [{ user_id: "u-1" }], error: o.erreurEcriture ?? null };
        if (table === "garmin_nuits") return { data: op === "select" ? o.suivi ?? [] : null, error: null };
        if (table === "sleep_data" || table === "hrv_data") return op === "select" ? { data: o.nuits ?? [], error: null } : { data: null, error: o.erreurSante ?? null };
        if (table === "profiles" && "garmin_vo2max" in v) return { data: null, error: o.erreurVo2 ?? null };
        if (table === "profiles" && op === "update") return { data: o.doublee ? [] : [{ id: "u-1" }], error: null };
        if (table === "profiles") return { data: o.profil ?? {}, error: o.erreurProfil ?? null };
        if (table === "workouts") return op === "select" ? { data: o.seances ?? [], error: null } : { data: null, error: op === "insert" ? o.erreurInsert ?? null : null };
        return { data: [], error: null };
      };
      const q: Record<string, unknown> = {};
      for (const m of ["select", "in", "gte", "lt", "not", "is", "or", "limit", "order"]) q[m] = () => q;
      Object.assign(q, {
        eq: (c: string, x: unknown) => { ou.push([c, x]); return q; },
        insert: (x: Record<string, unknown>) => { op = "insert"; v = x; return q; }, upsert: (x: Record<string, unknown>) => { op = "upsert"; v = x; return q; }, update: (x: Record<string, unknown>) => { op = "update"; v = x; return q; }, delete: () => { op = "delete"; return q; },
        maybeSingle: async () => fin(), then: (ok: (x: unknown) => unknown) => Promise.resolve(table === "garmin_liaisons" && op === "select" ? { data: [], error: null } : fin()).then(ok),
      });
      return q;
    },
  };
  return { admin: admin as never, ecrits, inserees: () => ecrits.filter((e) => e.table === "workouts" && e.op === "insert") };
}

  /** Une base qui GARDE ce qu'on écrit et applique les conditions ; chaque requête rend la main, pour que deux envois s'entrecroisent. */
  const memoire = (l: Record<string, unknown> = {}, panne = "") => {
    const t: Record<string, Record<string, unknown>[]> = { garmin_liaisons: [{ ...liaison, a_recaler_depuis: null, a_recaler_seance: false, a_recaler_nuit: null, fc_repos_le: null, rangement_pris_le: null, ...l }], garmin_nuits: [], sleep_data: [], hrv_data: [], profiles: [{ id: "u-1", garmin_metrics: null }], error_logs: [] };
    const cond = (r: Record<string, unknown>, c: string) => { const [, col, op, val] = c.match(/^(\w+)\.(is|lt|lte)\.(.+)$/)!; const x = r[col], y = val.replace(/"/g, ""); return op === "is" ? x == null : x != null && (op === "lt" ? String(x) < y : String(x) <= y); };
    const admin = {
      auth: { admin: { getUserById: async () => ({ data: { user: { app_metadata: champsConsentement("ecran") } }, error: null }) } },
      from(table: string) {
        let op = "select", v: unknown = null; const ou: ((r: Record<string, unknown>) => boolean)[] = []; const q: Record<string, unknown> = {}; t[table] ??= [];
        const fin = async () => {
          await new Promise((ok) => setTimeout(ok, 1)); const lignes = t[table];
          if (panne === `${table}.${op}`) return { data: null, error: { code: "57014", message: "x" } };
          const vues = lignes.filter((r) => ou.every((x) => x(r)));
          if (op === "update") vues.forEach((r) => Object.assign(r, v));
          if (op === "insert" && table === "travaux_en_cours" && lignes.some((r) => r.user_id === (v as Record<string, unknown>).user_id && r.travail === (v as Record<string, unknown>).travail)) return { data: null, error: { code: "23505", message: "x" } };
          if (op === "insert") lignes.push(...[v].flat() as Record<string, unknown>[]);
          if (op === "delete") t[table] = t[table].filter((r) => !vues.includes(r));
          if (op === "upsert" && table === "seances_jumelles") { const n = v as Record<string, unknown>; if (t[table].some((r) => r.external_id !== n.external_id && r.marque === n.marque && r.workout_id === n.workout_id)) return { data: null, error: { code: "23505", message: "x" } }; }
          if (op === "upsert") for (const n of [v].flat() as Record<string, unknown>[]) { const a = lignes.find((r) => r.user_id === n.user_id && r.date === n.date && r.external_id === n.external_id); if (a) Object.assign(a, n); else lignes.push({ ...n }); }
          return { data: vues.map((r) => ({ ...r })), error: null };
        };
        for (const m of ["select", "limit", "order", "not"]) q[m] = () => q;
        for (const m of ["insert", "upsert", "update"]) q[m] = (x: unknown) => { op = m; v = x; return q; };
        q.delete = () => { op = "delete"; return q; };
        const et = (f: (r: Record<string, unknown>) => boolean) => { ou.push(f); return q; };
        Object.assign(q, { eq: (c: string, x: unknown) => et((r) => r[c] === x), in: (c: string, x: unknown[]) => et((r) => x.includes(r[c])), lt: (c: string, x: string) => et((r) => String(r[c]) < x), gte: (c: string, x: string) => et((r) => String(r[c]) >= x), is: (c: string) => et((r) => r[c] == null), or: (x: string) => et((r) => x.split(",").some((c) => cond(r, c))),
          maybeSingle: async () => { const r = await fin(); return { data: r.data?.[0] ?? null, error: null }; }, then: (ok: (x: unknown) => unknown, ko: (e: unknown) => unknown) => fin().then(ok, ko) });
        return q;
      },
    };
    return { admin: admin as never, t };
  };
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
  await test("jeton de renouvellement refusé : l'accès est noté perdu, l'écran propose de relier ; Garmin occupé, non", async () => {
    const l = { ...liaison, jeton_expire_le: new Date(T0).toISOString() }, perdu = async (s: number) => { const b = base({ liaison: l }); await accesValable(b.admin, conf, l, espion(() => rep(s)).f, T0); return b.ecrits.some((e) => e.v.acces_perdu_le); };
    assert.equal(await perdu(400), true); assert.equal(await perdu(503), false);
    const b = base(); await accesValable(b.admin, conf, l, espion(() => rep(200, JETONS)).f, T0); assert.equal(b.ecrits[0].v.acces_perdu_le, null);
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
    assert.match(s, /garminAVerifier = r\.etat === "aLaMain" \|\| r\.reste === true;/); assert.match(s, /ok: true, garminAVerifier\b/);
    for (const f of ["src/components/settings/SettingsView.tsx", "src/components/auth/SupprimerInscription.tsx"]) assert.match(code(f), /await deconnexion\(\{ compteSupprime: true \}\);\s*if \(j\.garminAVerifier\) toast\.warning\([^;]*retirerAVerifier/, f);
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
    assert.deepEqual(r, { aRenvoyer: false, nouvelles: ["u-1"] });
    const marque = b.ecrits.find((e) => e.table === "garmin_liaisons")!.v; assert.deepEqual([marque.a_recaler_seance, marque.a_recaler_depuis, "a_recaler_nuit" in marque], [true, new Date(T0).toISOString(), false]);
    assert.equal(b.inserees().length, 1); assert.equal(b.inserees()[0].v.duration_seconds, 3010);
  });
  await test("⚠️ Garmin réglé pour envoyer une adresse au lieu de la donnée : rien n'est acquitté, et le journal le dit", async () => {
    for (const cle of ["activities", "manuallyUpdatedActivities", "sleeps", "hrv", "dailies", "userMetrics"]) {
      const b = base(), r = await traiterAlertes(b.admin, { [cle]: [{ userId: course.userId, callbackURL: "https://apis.garmin.com/x" }] }, T0);
      assert.equal(r.aRenvoyer, true, cle); assert.equal(b.inserees().length, 0); assert.ok(b.ecrits.some((e) => e.table === "error_logs" && /push/.test(String(e.v.message))), cle);
    }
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
  await test("⚠️ un aller-retour reçu en deux envois, l'aller déjà là par le téléphone : le retour entre quand même", async () => {
    const m = memoire(); m.t.workouts = [{ id: "tel", user_id: "u-1", date: "2026-12-20", external_id: null, duration_seconds: 3010, sport: "run", distance_km: 10 }];
    const aller = { ...course, summaryId: "aller" }, retour = { ...course, summaryId: "retour", startTimeInSeconds: course.startTimeInSeconds + 20_000, durationInSeconds: 3040 };
    for (const a of [aller, retour, aller, retour]) assert.equal((await traiterAlertes(m.admin, { activities: [a] }, T0)).aRenvoyer, false);
    assert.deepEqual(m.t.workouts.map((w) => w.external_id), [null, "garmin:retour"], "retour perdu, ou aller compté deux fois");
    assert.deepEqual(m.t.seances_jumelles.map((x) => [x.external_id, x.workout_id]), [["garmin:aller", "tel"]]);
    // Tous les ordres, en même temps, et le retour reçu d'abord : chaque sortie une fois, une fois les refus renvoyés.
    const proche = { ...retour, durationInSeconds: 3100 };
    for (const [nom, envois] of [["retour d'abord", [[proche], [aller]]], ["ensemble", [[aller, proche]]], ["simultanés", [[aller], [proche]]]] as const) {
      const x = memoire(); x.t.workouts = [{ ...m.t.workouts[0] }];
      const jouer = (a: readonly unknown[]) => traiterAlertes(x.admin, { activities: [...a] }, T0);
      const rs = nom === "simultanés" ? await Promise.all(envois.map(jouer)) : [await jouer(envois[0]), ...(envois[1] ? [await jouer(envois[1])] : [])];
      if (nom === "simultanés") assert.ok(rs.every((r) => !r.aRenvoyer), "le second attend le premier");
      for (const [i, r] of rs.entries()) if (r.aRenvoyer) assert.equal((await jouer(envois[i]!)).aRenvoyer, false);
      assert.deepEqual(x.t.workouts.map((w) => w.external_id), [null, "garmin:retour"], nom);
      assert.deepEqual(x.t.seances_jumelles.map((j) => j.external_id), ["garmin:aller"], nom);
    }
    // Une sortie rendue mais pas écrite ou pas oubliée : renvoyée, puis juste.
    for (const op of ["workouts.insert", "seances_jumelles.delete"]) {
      const x = memoire(); x.t.workouts = [{ ...m.t.workouts[0] }]; await traiterAlertes(x.admin, { activities: [proche] }, T0);
      const y = memoire({}, op); Object.assign(y.t, { workouts: x.t.workouts, seances_jumelles: x.t.seances_jumelles });
      assert.equal((await traiterAlertes(y.admin, { activities: [aller] }, T0)).aRenvoyer, true, op);
      Object.assign(x.t, { workouts: y.t.workouts, seances_jumelles: y.t.seances_jumelles }); await traiterAlertes(x.admin, { activities: [aller] }, T0);
      assert.deepEqual([x.t.workouts.map((w) => w.external_id), x.t.seances_jumelles.map((j) => j.external_id)], [[null, "garmin:retour"], ["garmin:aller"]], op);
    }
    // Les deux déjà là par le téléphone : chacune la sienne, rien de plus.
    const d = memoire(); d.t.workouts = [{ ...m.t.workouts[0] }, { ...m.t.workouts[0], id: "tel2", duration_seconds: 3100 }];
    for (const envois of [[[aller], [proche]], [[aller, proche]]]) {
      const x = memoire(); x.t.workouts = d.t.workouts.map((w) => ({ ...w }));
      for (const e of envois) assert.equal((await traiterAlertes(x.admin, { activities: e }, T0)).aRenvoyer, false);
      assert.deepEqual([x.t.workouts.length, x.t.seances_jumelles.map((j) => j.workout_id).sort()], [2, ["tel", "tel2"]]);
    }
    // Déjà reconnue pour une AUTRE marque : la même sortie l'est aussi pour Garmin.
    const k = memoire(); k.t.workouts = [{ ...m.t.workouts[0] }]; k.t.seances_jumelles = [{ user_id: "u-1", external_id: "hammerhead:x", marque: "hammerhead:", workout_id: "tel", ligne: {} }];
    await traiterAlertes(k.admin, { activities: [aller] }, T0); assert.equal(k.t.workouts.length, 1, "la même sortie comptée deux fois");
    // Déjà écrite par Garmin, puis arrivée par le téléphone : elle tient sa place, le retour entre.
    const z = memoire(); await traiterAlertes(z.admin, { activities: [aller] }, T0); z.t.workouts.push({ ...m.t.workouts[0] });
    await traiterAlertes(z.admin, { activities: [proche] }, T0); assert.ok(z.t.workouts.some((w) => w.external_id === "garmin:retour"), "retour pris pour l'aller déjà écrit");
    // Séance du téléphone corrigée à la main : sa jumelle n'est pas rendue pour autant.
    const c = memoire(); c.t.workouts = [{ ...m.t.workouts[0] }]; await traiterAlertes(c.admin, { activities: [aller] }, T0); c.t.workouts[0].duration_seconds = 9000;
    await traiterAlertes(c.admin, { activities: [aller] }, T0); assert.equal(c.t.workouts.length, 1, "séance corrigée à la main : comptée deux fois");
    for (const op of ["select", "upsert"]) { const x = memoire({}, `seances_jumelles.${op}`); x.t.workouts = [{ ...m.t.workouts[0] }]; assert.equal((await traiterAlertes(x.admin, { activities: [aller] }, T0)).aRenvoyer, true, op); }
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
  const V = { userId: GID, calendarDate: "2026-12-20", startTimeOffsetInSeconds: 3600, lastNightAvg: 58 };
  const suivies = (b: ReturnType<typeof base>) => b.ecrits.filter((e) => e.table === "garmin_nuits" && e.op === "upsert").flatMap((e) => e.v as unknown as { date: string; debut: number | null; fin: number | null; finale: boolean; attente: { nuit: object | null; vfc: object | null } | null }[]);
  const upserts = (b: ReturnType<typeof base>) => b.ecrits.filter((e) => e.op === "upsert").map((e) => e.table);
  await test("⚠️ réveillé à 3 h, montre synchronisée : la demi-nuit attend une heure ET 10 h chez le coureur, puis compte", async () => {
    // Réveil à 6 h UTC, 7 h chez lui (UTC+1) : 10 h chez lui, c'est 9 h UTC.
    const c = nuit({ ...COURTE, startTimeOffsetInSeconds: 3600, validation: "ENHANCED_TENTATIVE" }); const tot = REVEIL + 10 * 60_000, tard = Date.parse("2026-12-20T09:00:00Z");
    const trop = (x: object, quand: number) => nuitDe({ ...c, ...x }, "u-1", quand)!.tropTot;
    assert.deepEqual([trop({}, tot), trop({}, REVEIL + 2 * 3600_000), trop({}, tard - 1), trop({}, tard)], [true, true, true, false]);
    assert.equal(trop({ startTimeOffsetInSeconds: -18000 }, tard), true, "10 h à New York, c'est 15 h UTC"); assert.equal(trop({ validation: "ENHANCED_FINAL" }, tot), false);
    assert.equal(trop({ startTimeInSeconds: tard / 1000 - 10800 - 600 }, tard + 30 * 60_000), true, "réveillé depuis une demi-heure");
    const b = base(); assert.deepEqual(await traiterAlertes(b.admin, { sleeps: [c], hrv: [V] }, tot), { aRenvoyer: false, nouvelles: [] });
    assert.deepEqual(upserts(b), ["garmin_nuits"], "la demi-nuit est déjà donnée au coach"); const attente = suivies(b)[0].attente; assert.deepEqual(attente, { nuit: c, vfc: V }, "nuit ou VFC perdue");
    // Garmin ne renvoie rien : la vraie nuit courte compte quand même, avec sa VFC, au passage périodique.
    const suivi = [{ user_id: "u-1", date: "2026-12-20", debut: null, fin: null, finale: false, attente }], recales: string[] = [], recaler = (async (_: unknown, u: string) => { recales.push(u); return true; }) as typeof recalerApresGarmin;
    const x = base({ suivi }); await passageGarmin(x.admin, tard + 40_000, { maintenant: () => tard, recaler });
    assert.deepEqual(upserts(x), ["sleep_data", "hrv_data", "garmin_nuits"]); assert.equal(suivies(x)[0].attente, null); assert.deepEqual(recales, ["u-1"]);
    assert.equal(x.ecrits.find((e) => e.table === "garmin_liaisons" && e.v.a_recaler_depuis)?.v.a_recaler_nuit, "2026-12-20", "nuit reprise sans que le plan soit revu");
    const encore = base({ suivi }); await passageGarmin(encore.admin, tot + 40_000, { maintenant: () => tot, recaler }); assert.ok(!upserts(encore).includes("sleep_data"));
    const sans = base({ suivi, meta: {} }); recales.length = 0; await passageGarmin(sans.admin, tard + 40_000, { maintenant: () => tard, recaler }); assert.deepEqual([upserts(sans), recales], [[], []], "santé rangée sans accord");
    // Une autre alerte du même coureur relit aussi ce qui attend, sans attendre le passage périodique.
    const y = base({ suivi }); assert.deepEqual((await traiterAlertes(y.admin, { dailies: [{ userId: GID, calendarDate: "2026-12-20" }] }, tard)).nouvelles, ["u-1"]); assert.ok(upserts(y).includes("sleep_data"));
  });
  await test("une VFC arrivée avant son sommeil attend le sommeil, ou la fin de la matinée", async () => {
    const tot = REVEIL + 10 * 60_000, seule = base(); assert.deepEqual((await traiterAlertes(seule.admin, { hrv: [V] }, tot)).nouvelles, []);
    assert.deepEqual(upserts(seule), ["garmin_nuits"]); assert.deepEqual(suivies(seule)[0].attente, { nuit: null, vfc: V });
    const suivi = [{ user_id: "u-1", date: "2026-12-20", debut: null, fin: null, finale: false, attente: { nuit: null, vfc: V } }];
    const b = base({ suivi }); await traiterAlertes(b.admin, { sleeps: [nuit()] }, tot); assert.deepEqual(upserts(b), ["sleep_data", "hrv_data", "garmin_nuits"], "la VFC gardée est perdue"); assert.equal(suivies(b)[0].attente, null);
    assert.deepEqual(upserts(await (async () => { const x = base(); await traiterAlertes(x.admin, { hrv: [V] }, Date.parse("2026-12-20T09:00:00Z")); return x; })()), ["hrv_data"], "montre sans sommeil : sa VFC ne compterait jamais");
  });
  const enBase = [{ date: "2026-12-20", total_sleep_min: 455, sleep_score: null, source: "garmin", rmssd: 58, sdnn: null }];
  await test("deux versions de la même nuit : la dernière, même plus courte ; deux sommeils séparés : le plus long", async () => {
    const lue = (x: Record<string, unknown>) => nuitDe(nuit(x), "u-1", T0)!; const debut = REVEIL / 1000 - 27600, connue = { debut, fin: REVEIL / 1000, finale: false, minutes: 455 };
    assert.equal(remplaceNuit(lue({}), connue), true); assert.equal(remplaceNuit(lue({ validation: "ENHANCED_TENTATIVE" }), { ...connue, finale: true }), false);
    assert.equal(remplaceNuit(lue({ startTimeInSeconds: debut + 1200 }), connue), true, "coucher corrigé de vingt minutes : c'est la même nuit"); assert.equal(remplaceNuit(lue({ startTimeInSeconds: debut + 1200, validation: "ENHANCED_TENTATIVE" }), { ...connue, minutes: 100, finale: true }), false);
    assert.equal(remplaceNuit(lue({ startTimeInSeconds: 5 }), connue), false); assert.equal(remplaceNuit(lue({ startTimeInSeconds: 5 }), { ...connue, minutes: 90 }), true);
    const ecrites = async (o: object) => { const x = base(o); await traiterAlertes(x.admin, { sleeps: [nuit()] }, T0); return x.ecrits.filter((e) => e.table === "sleep_data").length; };
    assert.equal(await ecrites({ nuits: [{ ...enBase[0], total_sleep_min: 480 }] }), 0); assert.equal(await ecrites({ nuits: [{ ...enBase[0], total_sleep_min: 480, source: "manual" }] }), 1);
  });
  await test("le plan se revoit quand la nuit CHANGE, pas quand Garmin la renvoie à l'identique ; une demi-nuit n'efface pas le suivi", async () => {
    const suivi = [{ date: "2026-12-20", debut: REVEIL / 1000 - 27600, fin: REVEIL / 1000, finale: false, attente: null }];
    const pour = async (corps: object, n = enBase) => (await traiterAlertes(base({ nuits: n, suivi }).admin, corps, T0)).nouvelles;
    assert.deepEqual(await pour({ sleeps: [nuit({ overallSleepScore: { value: 48 } })] }), ["u-1"]); assert.deepEqual(await pour({ sleeps: [nuit()] }, [{ ...enBase[0], total_sleep_min: 450, sleep_score: 82 as never }]), [], "renvoi à l'identique : plan refait en boucle");
    assert.deepEqual(await pour({ hrv: [V] }), []); assert.deepEqual(await pour({ hrv: [V] }, [{ ...enBase[0], rmssd: null, sdnn: 58 } as never]), ["u-1"], "58 en SDNN pris pour 58 en rMSSD"); assert.deepEqual(await pour({ hrv: [{ ...V, lastNightAvg: 41 }] }), ["u-1"]);
    const tot = REVEIL + 10 * 60_000, b = base({ nuits: enBase, suivi }); await traiterAlertes(b.admin, { sleeps: [nuit({ durationInSeconds: 10800, overallSleepScore: undefined, validation: "ENHANCED_TENTATIVE" })] }, tot);
    assert.deepEqual(upserts(b), ["garmin_nuits"]); assert.equal(suivies(b)[0].debut, suivi[0].debut); assert.ok(suivies(b)[0].attente?.nuit, "la correction est jetée");
  });
  await test("⚠️ le sommeil et la VFC reçus AU MÊME INSTANT : les deux sont gardés, quel que soit l'ordre", async () => {
    const tot = REVEIL + 10 * 60_000, finale = nuit({ startTimeOffsetInSeconds: 3600 });
    for (const ordre of [[{ sleeps: [finale] }, { hrv: [V] }], [{ hrv: [V] }, { sleeps: [finale] }]]) {
      const m = memoire(), r = await Promise.all(ordre.map((c) => traiterAlertes(m.admin, c, tot)));
      assert.deepEqual(r.map((x) => x.aRenvoyer), [false, false]);
      assert.deepEqual([m.t.sleep_data.length, m.t.hrv_data.length, m.t.garmin_nuits[0]?.attente], [1, 1, null], "VFC livrée puis effacée");
      assert.equal(m.t.garmin_liaisons[0].rangement_pris_le, null, "la place n'est pas rendue");
    }
  });
  await test("place prise par un autre rangement : rien n'est acquitté ; prise depuis plus de deux minutes, elle se reprend", async () => {
    const rien = async () => {}, vide = { sommeils: [nuit()], vfc: [], resumes: [], mesures: [] };
    const p = memoire({ rangement_pris_le: new Date().toISOString() }), r = await rangerSante(p.admin, "u-1", vide, T0, rien); assert.equal(r.erreurs.length, 1); assert.equal(p.t.sleep_data.length, 0); assert.ok(p.t.garmin_liaisons[0].rangement_pris_le, "la place d'un autre est rendue");
    const m = memoire({ rangement_pris_le: new Date(Date.now() - 180_000).toISOString() }); assert.deepEqual((await rangerSante(m.admin, "u-1", vide, T0, rien)).erreurs, []); assert.equal(m.t.sleep_data.length, 1);
    assert.equal((await traiterAlertes(base({ erreurPlace: { code: "57014", message: "x" } }).admin, { hrv: [V] }, T0)).aRenvoyer, true);
  });
  await test("⚠️ la nuit à revoir se décide en base : une marque effacée entre-temps est reposée, une plus récente reste", async () => {
    const etat = async (avant: string | null) => { const m = memoire({ a_recaler_nuit: avant }); assert.equal(await marquerARecaler(m.admin, "u-1", { seance: false, nuits: ["2026-12-20"] }, T0), null); const x = m.t.garmin_liaisons[0]; return [x.a_recaler_nuit, x.a_recaler_depuis]; };
    const D = new Date(T0).toISOString(); assert.deepEqual([await etat(null), await etat("2026-12-20"), await etat("2026-12-19"), await etat("2026-12-21")], [["2026-12-20", D], ["2026-12-20", D], ["2026-12-20", D], ["2026-12-21", D]]);
    // La marque était là quand l'alerte a lu la liaison, un recalage l'efface avant qu'elle n'écrive.
    const m = memoire({ a_recaler_nuit: "2026-12-20" }), en = traiterAlertes(m.admin, { sleeps: [nuit()] }, T0); setTimeout(() => { m.t.garmin_liaisons[0].a_recaler_nuit = null; }, 4); await en;
    assert.equal(m.t.garmin_liaisons[0].a_recaler_nuit, "2026-12-20", "la nuit est en base, le plan du jour l'ignore");
  });
  await test("⚠️ une nuit provisoire de plus de 6 h attend aussi : la dette de sommeil se juge sur l'habitude", () => {
    const n = (validation: string | undefined, quand = REVEIL + 10 * 60_000) => nuitDe(nuit({ validation, durationInSeconds: 21_900 }), "u-1", quand)!;
    assert.deepEqual([n("ENHANCED_TENTATIVE").tropTot, n("AUTO_TENTATIVE").tropTot, n(undefined).tropTot, n("ENHANCED_FINAL").tropTot, n("DEVICE").tropTot], [true, true, true, false, false]);
    assert.equal(n(undefined).finale, false, "sans mention de Garmin, rien ne dit que la nuit est finie"); assert.equal(n("ENHANCED_TENTATIVE", T0 + 3600_000).tropTot, false);
  });

  console.log("\nPlan à revoir");
  /** Une ligne `garmin_liaisons` qui applique vraiment ses conditions. */
  const marquee = (l: Record<string, unknown>) => {
    const admin = { from: (table: string) => {
      let op = "select", v: Record<string, unknown> = {}; const ou: (() => boolean)[] = []; const q: Record<string, unknown> = {};
      const fin = () => { if (table !== "garmin_liaisons") return { data: [], error: null }; const ok = ou.every((x) => x()); if (op === "update" && ok) Object.assign(l, v); return { data: ok ? [{ ...l }] : [], error: null }; };
      Object.assign(q, { select: () => q, limit: () => q, gte: () => q, is: () => q, insert: () => q, delete: () => q, not: (c: string) => { ou.push(() => l[c] != null); return q; }, or: () => { ou.push(() => l.recalage_pris_le == null || Date.parse(String(l.recalage_pris_le)) < Date.now() - 120_000); return q; },
        eq: (c: string, x: unknown) => { if (c !== "user_id") ou.push(() => l[c] === x); return q; }, update: (x: Record<string, unknown>) => { op = "update"; v = x; return q; },
        maybeSingle: async () => { const r = fin(); return { data: r.data[0] ?? null, error: null }; }, then: (ok: (x: unknown) => unknown) => Promise.resolve(fin()).then(ok) });
      return q; } } as never;
    return admin;
  };
  const M = () => ({ user_id: "u-1", a_recaler_depuis: "2026-12-20T08:00:00.000Z", a_recaler_seance: true, a_recaler_nuit: "2026-12-20", recalage_pris_le: null } as Record<string, unknown>);
  type Issue = { replanned: boolean; skipped: null | "erreur" | "rien de neuf" | "republié il y a moins de 10 min" };
  const faux = (vus: string[], nom: string, r: Issue, pendant?: () => void) => (async () => { vus.push(nom); pendant?.(); return r; }) as never;
  const FAIT: Issue = { replanned: true, skipped: null }, REMIS: Issue = { replanned: false, skipped: "republié il y a moins de 10 min" }, RIEN: Issue = { replanned: false, skipped: "rien de neuf" };
  await test("plan refait : la marque et la place partent ; plan remis à plus tard : la marque reste, la place est rendue", async () => {
    let l = M(), vus: string[] = []; assert.equal(await recalerApresGarmin(marquee(l), "u-1", { seance: faux(vus, "s", FAIT), nuit: faux(vus, "n", FAIT) }), true);
    assert.deepEqual([vus, l.a_recaler_depuis, l.a_recaler_seance, l.a_recaler_nuit, l.recalage_pris_le], [["s"], null, false, null, null]);
    for (const r of [REMIS, { replanned: false, skipped: "erreur" } as Issue]) { l = M(); vus = []; await recalerApresGarmin(marquee(l), "u-1", { seance: faux(vus, "s", r), nuit: faux(vus, "n", RIEN) }); assert.deepEqual([vus, l.a_recaler_depuis, l.recalage_pris_le], [["s", "n"], "2026-12-20T08:00:00.000Z", null], "séance oubliée"); }
    l = { ...M(), a_recaler_seance: false }; vus = []; await recalerApresGarmin(marquee(l), "u-1", { seance: faux(vus, "s", FAIT), nuit: faux(vus, "n", RIEN) }); assert.deepEqual([vus, l.a_recaler_depuis], [["n"], null]);
  });
  await test("⚠️ une nuit arrivée PENDANT le calcul : on recommence ; un autre passage au travail : on n'en lance pas un second", async () => {
    const l = M(), vus: string[] = []; let deja = false;
    await recalerApresGarmin(marquee(l), "u-1", { seance: faux(vus, "s", FAIT, () => { if (!deja) { deja = true; l.a_recaler_depuis = "2026-12-20T08:00:09.000Z"; } }), nuit: faux(vus, "n", FAIT) });
    assert.deepEqual([vus, l.a_recaler_depuis, l.recalage_pris_le], [["s", "s"], null, null]);
    const p = { ...M(), recalage_pris_le: new Date().toISOString() }, v2: string[] = []; await recalerApresGarmin(marquee(p), "u-1", { seance: faux(v2, "s", FAIT) }); assert.deepEqual(v2, [], "deux coachs en même temps");
    p.recalage_pris_le = new Date(Date.now() - 300_000).toISOString(); await recalerApresGarmin(marquee(p), "u-1", { seance: faux(v2, "s", FAIT) }); assert.deepEqual(v2, ["s"], "un passage coupé bloque le coureur pour toujours");
    const x = M(); await assert.rejects(recalerApresGarmin(marquee(x), "u-1", { seance: (async () => { throw new Error("x"); }) as never })); assert.equal(x.recalage_pris_le, null); assert.ok(x.a_recaler_depuis);
  });
  await test("le passage périodique : une panne chez l'un n'arrête pas les autres, le temps est compté, la purge passe", async () => {
    const b = base(), de = (b.admin as { from: (t: string) => Record<string, unknown> }).from, liste = ["u-1", "u-2", "u-3"].map((user_id) => ({ user_id }));
    const admin = { ...(b.admin as object), from: (t: string) => { const q = de(t); if (t === "garmin_liaisons") { const fin = q.then as (ok: (x: unknown) => unknown) => unknown; let maj = false; const u = q.update as (x: unknown) => unknown; q.update = (x: unknown) => { maj = true; return u(x); }; q.then = (ok: (x: unknown) => unknown) => maj ? fin(ok) : Promise.resolve({ data: liste, error: null }).then(ok); } return q; } } as never;
    const vus: string[] = []; const recaler = (async (_: unknown, u: string) => { vus.push(u); if (u === "u-1") throw new Error("x"); return true; }) as typeof recalerApresGarmin;
    assert.deepEqual(await passageGarmin(admin, T0 + 1, { maintenant: () => T0, recaler }), { vus: 3, reportes: 0 }); assert.deepEqual(vus, ["u-1", "u-2", "u-3"]);
    assert.ok(b.ecrits.some((e) => e.table === "garmin_nuits" && e.op === "delete")); let t = T0; vus.length = 0;
    assert.deepEqual(await passageGarmin(admin, T0 + 25, { maintenant: () => (t += 10), recaler }), { vus: 1, reportes: 2 });
    const c = code("src/app/api/cron/sync-all/route.ts"); assert.ok(c.indexOf("await envoyerRappelsReconduction(") < c.indexOf("await passageGarmin(admin, debut + 40_000)"), "le rappel légal attend Garmin");
    assert.match(code("src/app/api/garmin/alertes/[cle]/route.ts"), /await recalerApresGarmin\(admin, userId\)/);
  });

  console.log("\nSommeil et cœur, suite");
  await test("sommeil et VFC rangés, plan du matin demandé ; en panne, Garmin renvoie", async () => {
    const corps = { sleeps: [nuit()], hrv: [{ userId: GID, calendarDate: "2026-12-20", lastNightAvg: 58 }] };
    const b = base(); assert.deepEqual(await traiterAlertes(b.admin, corps, T0), { aRenvoyer: false, nouvelles: ["u-1"] });
    const marque = b.ecrits.find((e) => e.table === "garmin_liaisons")!.v; assert.deepEqual([marque.a_recaler_nuit, "a_recaler_seance" in marque], ["2026-12-20", false]);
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
    const x = envoi({}); await x.r; const m = x.b.ecrits.find((e) => e.table === "profiles" && "garmin_metrics" in e.v)!;
    assert.deepEqual([(m.v.garmin_metrics as { vo2max: number }).vo2max, (m.v.garmin_metrics as { maxHR: number }).maxHR], [52, 190]);
    assert.ok(m.ou.some(([c, v]) => c === "garmin_metrics->>updatedAt" && v === avant.updatedAt), "deux envois simultanés s'effacent");
    assert.equal((await envoi({ doublee: true }).r).aRenvoyer, true);
    // `garmin_metrics` dit « déjà rangé » : écrite malgré un échec à côté, le renvoi de Garmin ne réparait jamais rien.
    const y = envoi({ erreurVo2: { code: "57014", message: "x" } }); assert.equal((await y.r).aRenvoyer, true); assert.ok(!y.b.ecrits.some((e) => "garmin_metrics" in e.v), "la VO2max ratée ne sera jamais rejouée");
  });

  console.log("\nL'écran et les textes");
  const rendu = (s: Partial<StatutGarmin>, lang: keyof typeof GARMIN_I18N = "fr") => renderToStaticMarkup(createElement(CorpsGarmin, { d: GARMIN_I18N[lang], lang, statut: { disponible: true, reliee: false, ...s }, occupe: false, onEnvoi: () => {}, onRetirer: () => {} })).replace(/&#x27;/g, "'").replace(/&amp;/g, "&");
  await test("avant de relier : données reçues et arrêt de l'IA, dans les 5 langues ; relié à intervals.icu, aucun bouton", () => {
    for (const l of Object.keys(GARMIN_I18N) as (keyof typeof GARMIN_I18N)[]) {
      const h = rendu({}, l), lien = h.indexOf('href="/api/garmin/oauth/start"');
      // 26/12/2026 (Cyprien : « trop de texte ») : le logo et le bouton ; ce qui est reçu et l'IA se déplient juste dessous.
      const plie = h.slice(h.indexOf("<details"), h.indexOf("</details>")), visible = h.replace(/<details[\s\S]*<\/details>/, "");
      assert.ok(lien > 0 && visible.includes('src="/brands/garmin.svg"'), l);
      for (const k of ["desc", "donnees", "ia"] as const) assert.ok(plie.includes(GARMIN_I18N[l][k]) && !visible.includes(GARMIN_I18N[l][k]), `${l}.${k}`);
      assert.ok(plie.includes('href="/confidentialite"'), l);
      // Qui a accepté l'IA la perd pour de bon : dit en clair, AVANT le bouton. Aux autres, rien.
      const ia = rendu({ iaActive: true }, l); assert.ok(ia.indexOf(GARMIN_I18N[l].iaCourt) > 0 && ia.indexOf(GARMIN_I18N[l].iaCourt) < ia.indexOf("oauth/start"), l); assert.ok(!h.includes(GARMIN_I18N[l].iaCourt), l);
      assert.deepEqual(Object.keys(GARMIN_I18N[l]).sort(), Object.keys(GARMIN_I18N.fr).sort()); assert.ok(Object.values(GARMIN_I18N[l]).every((v) => v.trim()));
    }
    assert.ok(!rendu({ intervals: true }).includes("oauth/start"));
  });
  await test("⚠️ l'accord d'envoi : ce qui part, l'interdiction et la politique de Garmin AVANT le bouton, jamais repliés", () => {
    const h = rendu({ reliee: true, envoiCompris: true }), d = GARMIN_I18N.fr;
    // Le premier bouton OUVRE l'accord, il n'accepte rien.
    assert.ok(h.includes(`>${d.envoiTitre}</button>`) && !h.includes(d.envoiOui));
    const a = renderToStaticMarkup(createElement(AccordEnvoi, { d, occupe: false, onEnvoi: () => {}, ouvert: true })).replace(/&#x27;/g, "'"), bouton = a.indexOf(d.envoiOui);
    for (const x of [d.envoiQuoi, d.envoiFormule, d.envoiInterdit, `href="${LIEN_GARMIN}"`]) assert.ok(a.indexOf(x) > 0 && a.indexOf(x) < bouton, x);
    assert.ok(!/<details|type="checkbox"/.test(a)); assert.match(code("src/components/garmin/CarteGarmin.tsx"), /if \(!ouvert\) return <button type="button" onClick=\{\(\) => setOuvert\(true\)\}/);
    // Compte gratuit : rien ne part sur la montre, donc aucun bouton pour l'accepter ; un accord déjà donné reste retirable.
    const g = rendu({ reliee: true, envoiCompris: false }); assert.ok(g.includes(d.envoiFormule) && !g.includes(d.envoiTitre) && !g.includes(d.envoiOui));
    const ga = rendu({ reliee: true, envoiCompris: false, envoiAccepte: true }); assert.ok(ga.includes(d.envoiFormule) && ga.includes(d.envoiNon) && !ga.includes(d.envoiActif)); assert.ok(!rendu({ reliee: true, envoiCompris: false, envoiAccepte: true, envoiRefuse: true }).includes(d.envoiBloque), "compte gratuit : on lui dit de relier pour un envoi qu'il n'a pas");
    assert.match(code("src/app/api/garmin/status/route.ts"), /envoiCompris: profilPeut\(profil, "plan"\), iaActive: aAccordIA\(user\.app_metadata\)/);
    const pf = rendu({ reliee: true, accesPerdu: true, envoiCompris: false }); assert.ok(pf.includes(d.perduGratuit) && !pf.includes(d.perdu));
    const p = rendu({ reliee: true, accesPerdu: true, envoiAccepte: true }); assert.ok(p.includes(d.perdu) && p.includes('data-hors-appli="" href="/api/garmin/oauth/start"') && !p.includes(d.reliee)); assert.ok(!h.includes(d.perdu));
    assert.ok(!/<details|type="checkbox"/.test(h)); assert.ok(h.includes(d.source));
    assert.ok(!rendu({ reliee: true, envoiAccepte: true }).includes(d.envoiOui)); assert.ok(!rendu({ reliee: true, intervals: true }).includes(d.envoiOui));
    assert.ok(rendu({ reliee: true, intervals: true, envoiAccepte: true }).includes(d.envoiNon), "en pause, l'accord ne peut plus être retiré"); assert.ok(rendu({ reliee: true, envoiAccepte: true, envoiRefuse: true }).includes(d.envoiBloque)); assert.ok(rendu({ reliee: true, seances: false }).includes(d.retSansSeances));
    // Un seul message par état : ni « relié » en vert sans les séances, ni « tes données arrivent » sous un accès coupé.
    assert.ok(!rendu({ reliee: true, seances: false }).includes(d.reliee)); assert.ok(!p.includes(d.jamais)); assert.ok(h.includes(d.jamais) && h.includes(d.reliee));
  });
  // 01/01/2027 : la condition d'un essai de reprise part au poignet (`condition`, lib/watch/intervals) ; elle cite une douleur.
  await test("une consigne envoyée à la montre peut citer une douleur : dit pour intervals.icu, pour Garmin et avant l'accord, en 5 langues", () => {
    const l = readFileSync(join(ROOT, "src/app/legalI18n.ts"), "utf8"), exemple = { fr: "la douleur dépasse 2 sur 10", en: "the pain goes above 2 out of 10", de: "der Schmerz über 2 von 10 steigt", es: "el dolor pase de 2 sobre 10", pt: "a dor passar de 2 em 10" };
    for (const service of ["intervals\\.icu", "Garmin"]) {
      const p = l.match(new RegExp(`"${service} — [^"]*"`, "g")) ?? [];
      assert.equal(p.length, 5); Object.values(exemple).forEach((x, i) => assert.ok(p[i].includes(x), `${service} : ${x}`));
    }
    const mot = { fr: "douleur", en: "pain", de: "Schmerzen", es: "dolor", pt: "dor" };
    for (const k of Object.keys(exemple) as (keyof typeof exemple)[]) {
      assert.ok(GARDES_T[k].essaiCondition.includes(exemple[k]), `${k} : l'exemple n'est plus la consigne envoyée`);
      assert.match(GARMIN_I18N[k].envoiQuoi, new RegExp(`\\([^)]*\\b${mot[k]}\\b[^)]*\\)`), `${k} : l'accord ne le dit pas`);
      assert.match(TEXTES_DONNEES_DEMANDEES[k].calendrier, new RegExp(`\\b${mot[k]}\\b`), `${k} : l'écran d'autorisation d'intervals.icu ne le dit pas`);
    }
  });
  await test("la politique de confidentialité et la suppression de compte nomment Garmin dans les 5 langues", () => {
    const l = readFileSync(join(ROOT, "src/app/legalI18n.ts"), "utf8"), g = l.match(/"Garmin — [^"]*"/g) ?? [];
    assert.equal((l.match(/title: "6\. [^\n]*Garmin Würzburg GmbH/g) ?? []).length, 5, "le § 6 tait où vont les séances envoyées à Garmin");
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
    assert.match(code("src/components/auth/AccordIA.tsx"), /if \(etat === "garmin"\) return <p[^>]*>\{t\.garmin\}<\/p>;\s*if \(etat === "wahoo"\) return <p[^>]*>\{t\.wahoo\}<\/p>;\s*(?:if \(textesIAEnPause\(\)\) \{|const bouton)/, "un bouton qui ne sert à rien");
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
