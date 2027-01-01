/**
 * LA LIAISON DIRECTE À POLAR (AccessLink) — figée par des tests (24/12/2026).
 *
 * Ce qui est vérifié, et pourquoi :
 *  · le `state` : contrôlé AVANT l'échange du code, sinon un tiers relie le compte Pacevo d'un
 *    coureur à SON compte Polar (les séances d'un inconnu entrent dans le plan) ;
 *  · l'échange : Basic client:secret, formulaire, `redirect_uri` (exigé par Polar) ;
 *  · la séance : mètres → km, durée ISO → secondes, jour LOCAL, et RIEN d'inventé (pas de durée
 *    = pas de ligne ; la charge de Polar n'est pas notre TSS ; un sport inconnu n'est pas de la course) ;
 *  · le retrait : Polar d'abord, notre ligne ensuite ; Polar injoignable = on garde le jeton ;
 *  · les secrets : le jeton ne vit pas dans `profiles`, et rien ne le journalise.
 *
 *   npx tsx tests/polar.test.ts
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  BASE_API, PORTEE, URL_JETON, adresseRetour, configurationPolar, echangerCode, enregistrerUtilisateur,
  lireCookie, lireReponseJeton, supprimerUtilisateur, urlAutorisation,
} from "../src/lib/polar/oauth";
import { PREFIXE_ID, creditPolar, ligneSeance, secondesDe, typeDe } from "../src/lib/polar/exercices";
import { ESPACE_AUTO_MS, synchroniserPolar, tableAbsente, type Liaison } from "../src/lib/polar/synchro";
import { POLAR_I18N } from "../src/components/polar/polarI18n";
import { makeMatcher, memeDuree } from "../src/lib/intervals/workoutRow";

const ROOT = join(import.meta.dirname, "..");
let passed = 0;
const fails: string[] = [];
function test(nom: string, fn: () => void) {
  try { fn(); passed++; console.log(`  ✓ ${nom}`); }
  catch (e) { fails.push(`${nom} — ${(e as Error).message.split("\n")[0]}`); console.log(`  ✗ ${nom}`); }
}
async function testA(nom: string, fn: () => Promise<void>) {
  try { await fn(); passed++; console.log(`  ✓ ${nom}`); }
  catch (e) { fails.push(`${nom} — ${(e as Error).message.split("\n")[0]}`); console.log(`  ✗ ${nom}`); }
}
/** Le code sans ses commentaires — sans couper les `://` des adresses. */
const codeSeul = (chemin: string): string =>
  readFileSync(join(ROOT, chemin), "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");

const reponse = (status: number, corps?: unknown) =>
  new Response(corps === undefined ? null : JSON.stringify(corps), { status, headers: { "Content-Type": "application/json" } });
type Appel = { url: string; init: RequestInit };
const espion = (rep: (url: string, init: RequestInit) => Response | Promise<Response>) => {
  const appels: Appel[] = [];
  const f = (async (url: unknown, init?: RequestInit) => { appels.push({ url: String(url), init: init ?? {} }); return rep(String(url), init ?? {}); }) as typeof fetch;
  return { f, appels };
};

async function main() {
  console.log("\nConfiguration et adresses");
  test("sans identifiant ou sans secret, pas de configuration", () => {
    assert.equal(configurationPolar({}), null);
    assert.equal(configurationPolar({ POLAR_CLIENT_ID: "a" }), null);
    assert.equal(configurationPolar({ POLAR_CLIENT_ID: " ", POLAR_CLIENT_SECRET: "b" }), null);
    assert.deepEqual(configurationPolar({ POLAR_CLIENT_ID: " a ", POLAR_CLIENT_SECRET: "b\n" }), { clientId: "a", clientSecret: "b" });
  });
  test("l'adresse d'autorisation porte le state, la portée et l'adresse de retour déclarée", () => {
    const u = new URL(urlAutorisation({ clientId: "cid", redirectUri: adresseRetour("https://pacevo.fr/"), etat: "e".repeat(48) }));
    assert.equal(u.origin + u.pathname, "https://flow.polar.com/oauth2/authorization");
    assert.equal(u.searchParams.get("response_type"), "code");
    assert.equal(u.searchParams.get("client_id"), "cid");
    assert.equal(u.searchParams.get("scope"), PORTEE);
    assert.equal(u.searchParams.get("state"), "e".repeat(48));
    assert.equal(u.searchParams.get("redirect_uri"), "https://pacevo.fr/api/polar/oauth/callback");
  });
  test("le cookie n'est lu que s'il a la forme d'un state", () => {
    assert.equal(lireCookie("ab".repeat(24)), "ab".repeat(24));
    for (const v of [undefined, null, "", "ab".repeat(23), "zz".repeat(24), "ab".repeat(24) + ".sync"]) assert.equal(lireCookie(v), null);
  });

  console.log("\nÉchange du code");
  test("la réponse du jeton est vérifiée champ par champ", () => {
    const bon = { access_token: "a".repeat(32), token_type: "bearer", expires_in: 31535999, x_user_id: 10579 };
    assert.deepEqual(lireReponseJeton(bon), { ok: true, jeton: "a".repeat(32), polarUserId: 10579 });
    assert.deepEqual(lireReponseJeton({ ...bon, x_user_id: "10579" }), { ok: true, jeton: "a".repeat(32), polarUserId: 10579 });
    for (const mauvais of [null, {}, { ...bon, token_type: "mac" }, { ...bon, access_token: "court" }, { ...bon, access_token: "a b".repeat(10) },
      { ...bon, x_user_id: 0 }, { ...bon, x_user_id: -3 }, { ...bon, x_user_id: 1.5 }, { ...bon, x_user_id: "12/../x" }, { ...bon, x_user_id: undefined }]) {
      assert.equal(lireReponseJeton(mauvais).ok, false);
    }
  });
  await testA("l'échange part en Basic, en formulaire, avec redirect_uri", async () => {
    const { f, appels } = espion(() => reponse(200, { access_token: "t".repeat(40), token_type: "bearer", x_user_id: 7 }));
    const r = await echangerCode({ clientId: "cid", clientSecret: "sec", code: "le-code", redirectUri: "https://pacevo.fr/api/polar/oauth/callback" }, f);
    assert.deepEqual(r, { ok: true, jeton: "t".repeat(40), polarUserId: 7 });
    assert.equal(appels[0].url, URL_JETON);
    assert.equal(appels[0].init.method, "POST");
    const h = appels[0].init.headers as Record<string, string>;
    assert.equal(h.Authorization, `Basic ${Buffer.from("cid:sec").toString("base64")}`);
    assert.equal(h["Content-Type"], "application/x-www-form-urlencoded");
    const corps = new URLSearchParams(String(appels[0].init.body));
    assert.equal(corps.get("grant_type"), "authorization_code");
    assert.equal(corps.get("code"), "le-code");
    assert.equal(corps.get("redirect_uri"), "https://pacevo.fr/api/polar/oauth/callback");
    assert.equal(corps.get("client_secret"), null);
  });
  await testA("un refus n'est pas une panne : 400 = refusé, 503/429/coupure = indisponible", async () => {
    const p = { clientId: "c", clientSecret: "s", code: "x", redirectUri: "https://pacevo.fr/api/polar/oauth/callback" };
    assert.deepEqual(await echangerCode(p, espion(() => reponse(400, { error: "invalid_grant" })).f), { ok: false, code: "refuse", status: 400 });
    assert.deepEqual(await echangerCode(p, espion(() => reponse(503)).f), { ok: false, code: "indisponible", status: 503 });
    assert.deepEqual(await echangerCode(p, espion(() => reponse(429)).f), { ok: false, code: "indisponible", status: 429 });
    assert.deepEqual(await echangerCode(p, espion(() => { throw new Error("réseau"); }).f), { ok: false, code: "indisponible", status: 503 });
  });

  console.log("\nEnregistrement et retrait chez Polar");
  await testA("l'enregistrement envoie notre identifiant ; 403 = accords non acceptés", async () => {
    const e = espion(() => reponse(200, {}));
    assert.deepEqual(await enregistrerUtilisateur({ jeton: "tok", memberId: "u-1", polarUserId: 9 }, e.f), { ok: true });
    assert.equal(e.appels[0].url, `${BASE_API}/users`);
    assert.equal((e.appels[0].init.headers as Record<string, string>).Authorization, "Bearer tok");
    assert.deepEqual(JSON.parse(String(e.appels[0].init.body)), { "member-id": "u-1" });
    assert.deepEqual(await enregistrerUtilisateur({ jeton: "t", memberId: "u", polarUserId: 9 }, espion(() => reponse(403)).f), { ok: false, code: "consentement", status: 403 });
    assert.deepEqual(await enregistrerUtilisateur({ jeton: "t", memberId: "u", polarUserId: 9 }, espion(() => reponse(500)).f), { ok: false, code: "indisponible", status: 500 });
    assert.deepEqual(await enregistrerUtilisateur({ jeton: "t", memberId: "u", polarUserId: 9 }, espion(() => reponse(204)).f), { ok: false, code: "refuse", status: 204 });
  });
  await testA("201 (créé) est une réussite : Polar le répond en vrai, là où sa documentation annonce 200 (25/12/2026)", async () => {
    const e = espion(() => reponse(201, {}));
    assert.deepEqual(await enregistrerUtilisateur({ jeton: "t", memberId: "u", polarUserId: 9 }, e.f), { ok: true });
    assert.equal(e.appels.length, 1);
  });
  await testA("409 ne vaut réussite que si CE compte Polar est bien enregistré (GET 200) ; sinon la liaison est refusée", async () => {
    // Déjà enregistré : le contrôle répond 200.
    const oui = espion((url, init) => reponse(init.method === "POST" ? 409 : 200, {}));
    assert.deepEqual(await enregistrerUtilisateur({ jeton: "t", memberId: "u", polarUserId: 9 }, oui.f), { ok: true });
    assert.equal(oui.appels[1].url, `${BASE_API}/users/9`);
    assert.notEqual(oui.appels[1].init.method, "POST");
    // Notre identifiant est resté attaché à un AUTRE compte Polar : celui-ci est inconnu (204).
    const non = espion((url, init) => reponse(init.method === "POST" ? 409 : 204));
    assert.deepEqual(await enregistrerUtilisateur({ jeton: "t", memberId: "u", polarUserId: 9 }, non.f), { ok: false, code: "refuse", status: 409 });
    // Le contrôle ne répond pas : on ne sait pas, donc pas « relié ».
    const panne = espion((url, init) => reponse(init.method === "POST" ? 409 : 503));
    assert.equal((await enregistrerUtilisateur({ jeton: "t", memberId: "u", polarUserId: 9 }, panne.f)).ok, false);
  });
  await testA("le retrait : 204 ou accès déjà disparu = fait ; Polar occupé, injoignable ou 403 = pas fait", async () => {
    const e = espion(() => reponse(204));
    assert.deepEqual(await supprimerUtilisateur({ jeton: "tok", polarUserId: 42 }, e.f), { etat: "fait", status: 204 });
    assert.equal(e.appels[0].url, `${BASE_API}/users/42`);
    assert.equal(e.appels[0].init.method, "DELETE");
    for (const s of [401, 404]) assert.equal((await supprimerUtilisateur({ jeton: "t", polarUserId: 1 }, espion(() => reponse(s)).f)).etat, "fait");
    for (const s of [403, 429, 500, 503]) assert.equal((await supprimerUtilisateur({ jeton: "t", polarUserId: 1 }, espion(() => reponse(s)).f)).etat, "aReessayer");
    assert.equal((await supprimerUtilisateur({ jeton: "t", polarUserId: 1 }, espion(() => { throw new Error("réseau"); }).f)).etat, "aReessayer");
  });

  console.log("\nUne séance Polar → une ligne");
  test("les durées ISO 8601 se lisent en secondes, une durée illisible reste inconnue", () => {
    assert.equal(secondesDe("PT2H44M"), 9840);
    assert.equal(secondesDe("PT45M12.5S"), 2713);
    assert.equal(secondesDe("PT3723S"), 3723);
    for (const v of ["PT", "", "2h44", "P1D", null, 3600, undefined]) assert.equal(secondesDe(v), null);
  });
  // L'exemple de la documentation de Polar (GET /v3/exercises), relu le 24/12/2026.
  const exemple = {
    id: "2AC312F", upload_time: "2008-10-13T10:40:02Z", polar_user: "https://www.polaraccesslink/v3/users/1", device: "Polar M400",
    start_time: "2008-10-13T10:40:02", start_time_utc_offset: 180, duration: "PT2H44M", calories: 530, distance: 1600,
    heart_rate: { average: 129, maximum: 147 }, training_load: 143.22, sport: "OTHER", has_route: true, detailed_sport_info: "RUNNING",
  };
  test("l'exemple de la documentation : mètres → km, jour local, FC, allure, source", () => {
    const l = ligneSeance(exemple, "u-1");
    assert.ok(l);
    assert.equal(l.user_id, "u-1");
    assert.equal(l.external_id, `${PREFIXE_ID}2AC312F`);
    assert.equal(l.date, "2008-10-13");
    assert.equal(l.duration_seconds, 9840);
    assert.equal(l.distance_km, 1.6);
    assert.equal(l.avg_hr, 129);
    assert.equal(l.max_hr, 147);
    assert.equal(l.sport, "run");
    assert.equal(l.type, "easy");
    assert.equal(l.title, "Course à pied");
    assert.equal(l.appareil, "Polar M400");
    assert.equal(l.source, "polar");
    assert.equal(l.avg_pace_min_km, 102.5);
  });
  test("rien n'est inventé : la charge de Polar n'entre pas dans tss, ni dénivelé ni cadence", () => {
    const l = ligneSeance(exemple, "u-1") as Record<string, unknown>;
    for (const cle of ["tss", "avg_cadence_spm", "training_effect"]) assert.ok(!(cle in l), cle);
    // Le dénivelé vaut 0 PAR DÉFAUT en base : il s'écrit `null` (inconnu), sinon un trail était rangé « 0 m ».
    assert.equal(l.elevation_gain_m, null); assert.ok("elevation_gain_m" in l);
    assert.equal(l.elevation_loss_m, null); assert.ok("elevation_loss_m" in l);
    assert.match(readFileSync(join(ROOT, "supabase/migrations/001_initial_schema.sql"), "utf8"), /elevation_gain_m\s+smallint default 0/);
  });
  test("sans identifiant, sans jour ou sans durée : pas de ligne (jamais une seconde inventée)", () => {
    assert.equal(ligneSeance({ ...exemple, id: undefined }, "u"), null);
    assert.equal(ligneSeance({ ...exemple, id: "a/b" }, "u"), null);
    assert.equal(ligneSeance({ ...exemple, start_time: "hier" }, "u"), null);
    assert.equal(ligneSeance({ ...exemple, duration: undefined }, "u"), null);
    assert.equal(ligneSeance({ ...exemple, duration: "PT0S" }, "u"), null);
    // Une case vide ou illisible dans la liste ne fait pas échouer les autres.
    for (const vide of [null, undefined, "x", 3]) assert.equal(ligneSeance(vide as never, "u"), null);
  });
  test("distance ou FC absentes restent vides ; pas d'allure sans distance", () => {
    const l = ligneSeance({ ...exemple, distance: undefined, heart_rate: null }, "u") as Record<string, unknown>;
    assert.equal(l.distance_km, null); assert.equal(l.avg_hr, null); assert.equal(l.max_hr, null); assert.equal(l.avg_pace_min_km, null);
    assert.equal((ligneSeance({ ...exemple, distance: 0 }, "u") as Record<string, unknown>).distance_km, null);
  });
  test("le sport : trail, vélo, marche classés ; un sport inconnu n'est PAS de la course", () => {
    assert.equal(typeDe({ detailed_sport_info: "TRAIL_RUNNING" }), "TrailRun");
    assert.equal(typeDe({ sport: "RUNNING" }), "Run");
    assert.equal(typeDe({ detailed_sport_info: "CURLING", sport: "OTHER" }), null);
    const velo = ligneSeance({ ...exemple, detailed_sport_info: "ROAD_BIKING" }, "u") as Record<string, unknown>;
    assert.equal(velo.sport, "bike"); assert.equal(velo.avg_pace_min_km, null); assert.equal(velo.title, "Vélo");
    const inconnu = ligneSeance({ ...exemple, detailed_sport_info: "CURLING" }, "u") as Record<string, unknown>;
    assert.equal(inconnu.sport, "other"); assert.equal(inconnu.title, "Séance Polar"); assert.equal(inconnu.avg_pace_min_km, null);
    assert.equal((ligneSeance({ ...exemple, detailed_sport_info: "TRAIL_RUNNING" }, "u") as Record<string, unknown>).type, "trail");
  });

  console.log("\nSynchronisation");
  /** Une base de poche : juste ce que `synchroniserPolar` appelle, et un journal de ce qui est écrit. */
  function base(opts: { existantes?: { id: string; external_id: string | null; date?: string; duration_seconds?: number; sport?: string; distance_km?: number | null }[]; erreurLecture?: boolean; erreurInsertion?: string } = {}) {
    const ecrits: { table: string; op: string; valeurs: Record<string, unknown> }[] = [];
    const admin = {
      from(table: string) {
        const q: Record<string, unknown> = {};
        let op = "select", valeurs: Record<string, unknown> = {};
        const fin = () => {
          if (op !== "select") ecrits.push({ table, op, valeurs });
          if (table === "workouts" && op === "select") return opts.erreurLecture ? { data: null, error: { code: "57014", message: "timeout" } } : { data: opts.existantes ?? [], error: null };
          if (table === "workouts" && op === "insert" && opts.erreurInsertion) return { data: null, error: { code: opts.erreurInsertion, message: "refus" } };
          return { data: [], error: null };
        };
        Object.assign(q, {
          select: () => q, eq: () => q, in: () => q, gte: () => q, is: () => q, limit: () => q,
          insert: (v: Record<string, unknown>) => { op = "insert"; valeurs = v; return q; },
          update: (v: Record<string, unknown>) => { op = "update"; valeurs = v; return q; },
          then: (ok: (v: unknown) => unknown) => Promise.resolve(fin()).then(ok),
        });
        return q;
      },
    };
    return { admin: admin as never, ecrits };
  }
  const liaison: Liaison = { user_id: "u-1", polar_user_id: 7, jeton: "tok", reliee_le: null, derniere_synchro: null };
  const T0 = Date.parse("2026-12-24T10:00:00Z");

  await testA("une séance inédite est insérée et comptée ; l'heure du passage est notée", async () => {
    const b = base();
    const e = espion(() => reponse(200, [exemple]));
    const r = await synchroniserPolar(b.admin, liaison, { espaceMs: ESPACE_AUTO_MS, maintenant: T0, f: e.f });
    assert.deepEqual(r, { fresh: 1, recues: 1, ecartees: 0, refus: 0, dejaLa: 0 });
    assert.equal(e.appels[0].url, `${BASE_API}/exercises`);
    assert.equal((e.appels[0].init.headers as Record<string, string>).Authorization, "Bearer tok");
    assert.equal(b.ecrits.filter((x) => x.table === "workouts" && x.op === "insert").length, 1);
    const date = b.ecrits.find((x) => x.table === "polar_liaisons");
    assert.equal(date?.valeurs.derniere_synchro, new Date(T0).toISOString());
  });
  await testA("une séance déjà en base est mise à jour, pas comptée comme nouvelle", async () => {
    const b = base({ existantes: [{ id: "w1", external_id: `${PREFIXE_ID}2AC312F` }] });
    const r = await synchroniserPolar(b.admin, liaison, { espaceMs: 0, maintenant: T0, f: espion(() => reponse(200, [exemple])).f });
    assert.equal(r.fresh, 0);
    assert.equal(b.ecrits.filter((x) => x.table === "workouts" && x.op === "insert").length, 0);
    assert.equal(b.ecrits.filter((x) => x.table === "workouts" && x.op === "update").length, 1);
  });
  await testA("un passage trop rapproché n'appelle pas Polar", async () => {
    const e = espion(() => reponse(200, []));
    const proche = { ...liaison, derniere_synchro: new Date(T0 - 5 * 60_000).toISOString() };
    assert.deepEqual(await synchroniserPolar(base().admin, proche, { espaceMs: ESPACE_AUTO_MS, maintenant: T0, f: e.f }), { fresh: 0, recues: 0, ecartees: 0, refus: 0, dejaLa: 0, espace: true });
    assert.equal(e.appels.length, 0);
    const loin = { ...liaison, derniere_synchro: new Date(T0 - 16 * 60_000).toISOString() };
    await synchroniserPolar(base().admin, loin, { espaceMs: ESPACE_AUTO_MS, maintenant: T0, f: e.f });
    assert.equal(e.appels.length, 1);
  });
  await testA("Polar refuse (401) ou répond n'importe quoi : une erreur avec son statut, aucune écriture", async () => {
    const b = base();
    const r = await synchroniserPolar(b.admin, liaison, { espaceMs: 0, maintenant: T0, f: espion(() => reponse(401)).f });
    assert.equal(r.status, 401); assert.ok(r.error); assert.equal(b.ecrits.length, 0);
    const r2 = await synchroniserPolar(b.admin, liaison, { espaceMs: 0, maintenant: T0, f: espion(() => reponse(200, { pas: "une liste" })).f });
    assert.equal(r2.status, 502); assert.equal(b.ecrits.length, 0);
    const r3 = await synchroniserPolar(b.admin, liaison, { espaceMs: 0, maintenant: T0, f: espion(() => { throw new Error("réseau"); }).f });
    assert.equal(r3.status, null); assert.ok(r3.error);
  });
  await testA("l'existant illisible arrête tout : aucune insertion à l'aveugle", async () => {
    const b = base({ erreurLecture: true });
    const r = await synchroniserPolar(b.admin, liaison, { espaceMs: 0, maintenant: T0, f: espion(() => reponse(200, [exemple])).f });
    assert.equal(r.status, 503); assert.equal(r.fresh, 0);
    assert.equal(b.ecrits.filter((x) => x.table === "workouts").length, 0);
  });
  await testA("une écriture refusée par la base est comptée en refus, pas en nouvelle séance", async () => {
    const b = base({ erreurInsertion: "22P02" });
    const r = await synchroniserPolar(b.admin, liaison, { espaceMs: 0, maintenant: T0, f: espion(() => reponse(200, [exemple])).f });
    assert.equal(r.fresh, 0); assert.equal(r.refus, 1); assert.equal(r.ecartees, 1);
  });
  await testA("une séance sans durée est écartée et dite, les autres passent", async () => {
    const b = base();
    const r = await synchroniserPolar(b.admin, liaison, { espaceMs: 0, maintenant: T0, f: espion(() => reponse(200, [exemple, { ...exemple, id: "B2", duration: undefined }])).f });
    assert.deepEqual(r, { fresh: 1, recues: 2, ecartees: 1, refus: 0, dejaLa: 0 });
  });
  await testA("la même sortie déjà en base par une autre source (même jour, même durée) n'est pas réécrite", async () => {
    const ligne = ligneSeance(exemple, "u-1") as Record<string, unknown>;
    const duree = ligne.duration_seconds as number;
    // Reprise par intervals.icu (autre identifiant), ou enregistrée au téléphone (sans identifiant).
    for (const external_id of ["i123456", null]) {
      const b = base({ existantes: [{ id: "w9", external_id, date: String(ligne.date), duration_seconds: Math.round(duree * 0.95), sport: String(ligne.sport), distance_km: ligne.distance_km as number }] });
      const r = await synchroniserPolar(b.admin, liaison, { espaceMs: 0, maintenant: T0, f: espion(() => reponse(200, [exemple])).f });
      assert.equal(r.fresh, 0); assert.equal(r.dejaLa, 1); assert.equal(r.ecartees, 0);
      assert.equal(b.ecrits.filter((x) => x.table === "workouts").length, 0);
    }
    // Une AUTRE sortie du même jour (durée très différente) n'empêche pas l'insertion.
    // Une AUTRE séance du même jour n'empêche pas l'insertion : durée sans rapport, autre SPORT de même
    // durée (marche du matin, footing du soir), ou même sport mais distance sans rapport.
    for (const autre of [
      { duration_seconds: duree * 3, sport: String(ligne.sport), distance_km: null },
      { duration_seconds: duree, sport: "walk", distance_km: null },
      { duration_seconds: duree, sport: String(ligne.sport), distance_km: (ligne.distance_km as number) * 2 },
    ]) {
      const b2 = base({ existantes: [{ id: "w9", external_id: "i1", date: String(ligne.date), ...autre }] });
      const r2 = await synchroniserPolar(b2.admin, liaison, { espaceMs: 0, maintenant: T0, f: espion(() => reponse(200, [exemple])).f });
      assert.equal(r2.fresh, 1, JSON.stringify(autre)); assert.equal(r2.dejaLa, 0);
    }
  });
  test("un coureur Polar qui relie ensuite intervals.icu : l'activité REPREND la ligne Polar, une seule fois", () => {
    const existantes = [
      { id: "p1", date: "2026-12-20", title: "Course à pied", external_id: "polar:AAA", duration_seconds: 3600, sport: "run", distance_km: 10 },
      { id: "p2", date: "2026-12-20", title: "Vélo", external_id: "polar:BBB", duration_seconds: 3600, sport: "ride", distance_km: 25 },
    ];
    const course = (durees: number[], km = 10) => ({ durees, sport: "run", km });
    const apparie = makeMatcher(existantes);
    // Même jour, même sport, durée proche (pauses comptées autrement) : la ligne Polar est reprise.
    assert.equal(apparie({ id: "i777", date: "2026-12-20", title: "Lambersart Course à pied", reperes: course([3480, 3650]) }), "p1");
    // Une seconde course du même jour ne revendique pas la même ligne : elle crée la sienne.
    assert.equal(apparie({ id: "i778", date: "2026-12-20", title: "Lambersart Course à pied", reperes: course([3500]) }), undefined);
    // Le vélo de même durée reprend la ligne du vélo, jamais celle de la course.
    assert.equal(makeMatcher(existantes)({ id: "i9", date: "2026-12-20", title: "x", reperes: { durees: [3600], sport: "ride", km: 25 } }), "p2");
    // Autre jour, durée sans rapport, autre sport (natation), distance sans rapport : pas d'appariement.
    assert.equal(makeMatcher(existantes)({ id: "i1", date: "2026-12-21", title: "x", reperes: course([3600]) }), undefined);
    assert.equal(makeMatcher(existantes)({ id: "i1", date: "2026-12-20", title: "x", reperes: course([900]) }), undefined);
    assert.equal(makeMatcher(existantes)({ id: "i1", date: "2026-12-20", title: "x", reperes: { durees: [3600], sport: "swim", km: null } }), undefined);
    assert.equal(makeMatcher(existantes)({ id: "i1", date: "2026-12-20", title: "x", reperes: course([3600], 20) }), undefined);
    // Deux courses Polar le même jour : la plus PROCHE en durée est reprise, pas la première.
    const deux = [
      { id: "a", date: "2026-12-20", title: "Course à pied", external_id: "polar:A", duration_seconds: 3300, sport: "run", distance_km: null },
      { id: "b", date: "2026-12-20", title: "Course à pied", external_id: "polar:B", duration_seconds: 3590, sport: "run", distance_km: null },
    ];
    assert.equal(makeMatcher(deux)({ id: "i5", date: "2026-12-20", title: "x", reperes: { durees: [3600], sport: "run", km: null } }), "b");
    // Une ligne Polar ne s'apparie jamais par son TITRE, même identique.
    assert.equal(makeMatcher(existantes)({ id: "i6", date: "2026-12-20", title: "Course à pied" }), undefined);
    assert.equal(memeDuree(3600, 3600 * 1.14), true); assert.equal(memeDuree(3600, 3600 * 1.3), false);
    assert.equal(memeDuree(600, 760), true); assert.equal(memeDuree(null, 600), false);
    // Les deux chemins de synchro d'intervals.icu passent par là, et lisent la durée de l'existant.
    assert.match(codeSeul("src/lib/intervals/syncUser.ts"), /select\("id, date, title, external_id, duration_seconds, sport, distance_km"\)/);
    assert.match(codeSeul("src/lib/intervals/syncUser.ts"), /match\(\{ id: act\.id, date, title, reperes: \{ durees: \[act\.moving_time, act\.elapsed_time\], sport: sportOf\(act\.type\)/);
    const route = codeSeul("src/app/api/intervals/sync/route.ts");
    assert.match(route, /select\("id, date, title, external_id, duration_seconds, sport, distance_km"\)/);
    assert.match(route, /\?\? polarDirect\(date, \{ durees: \[act\.moving_time, act\.elapsed_time\], sport: sportOf\(act\.type\)/);
    // Dans la route du navigateur aussi, une ligne Polar ne s'apparie pas par son titre.
    assert.match(route, /if \(!estLiaisonDirecte\(w\.external_id\)\) existingMap\.set\(/);
    // Une séance Polar n'est pas « une séance reçue d'intervals.icu » (premier import, dernière séance).
    assert.equal((codeSeul("src/app/api/intervals/status/route.ts").match(/\.not\("external_id", "like", "polar:%"\)/g) ?? []).length, 2);
  });
  test("une séance Polar n'est jamais demandée à intervals.icu pour sa trace", () => {
    assert.match(codeSeul("src/lib/intervals/tracks.ts"), /\.not\("external_id", "like", "polar:%"\)/);
    assert.match(codeSeul("src/app/api/tracks/import/route.ts"), /\.not\("external_id", "like", "polar:%"\)/);
  });
  test("table absente : reconnue par son code, pas confondue avec une panne", () => {
    assert.equal(tableAbsente({ code: "42P01" }), true);
    assert.equal(tableAbsente({ code: "PGRST205" }), true);
    assert.equal(tableAbsente({ code: "57014" }), false);
    assert.equal(tableAbsente(null), false);
  });

  console.log("\nInvariants lus dans le code");
  const retour = codeSeul("src/app/api/polar/oauth/callback/route.ts");
  test("le retour contrôle le state AVANT d'échanger le code", () => {
    const iEtat = retour.indexOf("etatsEgaux("), iEchange = retour.indexOf("echangerCode(");
    assert.ok(iEtat > 0 && iEchange > 0 && iEtat < iEchange);
  });
  test("le retour efface le cookie et revient sur une page fixe", () => {
    assert.match(retour, /cookies\.set\(COOKIE_ETAT, "", \{[^}]*maxAge: 0/);
    assert.match(retour, /new URL\(PAGE_RETOUR, url\.origin\)/);
    assert.ok(!/searchParams\.get\("(retour|next|redirect)"\)/.test(retour));
  });
  test("le jeton va dans polar_liaisons, jamais dans profiles", () => {
    assert.match(retour, /from\("polar_liaisons"\)\.upsert\(/);
    assert.ok(!/from\("profiles"\)\s*\.(update|upsert|insert)\(/.test(retour));
  });
  test("ni le code ni le jeton ne sont journalisés ou renvoyés dans une adresse", () => {
    for (const f of ["src/app/api/polar/oauth/callback/route.ts", "src/app/api/polar/sync/route.ts", "src/app/api/polar/deconnexion/route.ts", "src/lib/polar/synchro.ts"]) {
      const c = codeSeul(f);
      for (const ligne of c.split("\n").filter((l) => /journal\(|journaliserEchec|searchParams\.set|console\./.test(l))) {
        assert.ok(!/\$\{\s*(code|r\.jeton|l\.liaison\.jeton|liaison\.jeton|conf\.clientSecret)\b/.test(ligne), `${f} : ${ligne.trim().slice(0, 80)}`);
      }
    }
  });
  test("le statut ne renvoie ni jeton ni identifiant Polar", () => {
    const c = codeSeul("src/app/api/polar/status/route.ts");
    assert.ok(!/jeton|polar_user_id/.test(c.slice(c.indexOf("NextResponse.json({\n"))));
  });
  test("le départ refuse un coureur déjà relié à intervals.icu (séances comptées deux fois)", () => {
    const c = codeSeul("src/app/api/polar/oauth/start/route.ts");
    const iGarde = c.indexOf('if (identifiantsDe(profil)) return sortie("intervals")'), iDepart = c.indexOf("urlAutorisation(");
    assert.ok(iGarde > 0 && iGarde < iDepart);
    assert.match(codeSeul("src/app/api/polar/sync/route.ts"), /if \(identifiantsDe\(profil\)\) return NextResponse\.json\(\{ etat: "pause"/);
  });
  test("la déconnexion retire l'accès chez Polar AVANT d'effacer la ligne, et garde la ligne si Polar ne répond pas", () => {
    const c = codeSeul("src/app/api/polar/deconnexion/route.ts");
    const iPolar = c.indexOf("supprimerUtilisateur("), iGarde = c.indexOf('if (r.etat !== "fait" && r.status !== 403) return'), iEfface = c.indexOf('.from("polar_liaisons").delete()');
    assert.ok(iPolar > 0 && iPolar < iGarde && iGarde < iEfface);
  });
  test("la suppression de compte retire l'accès chez Polar AVANT tout effacement, et s'arrête si Polar ne répond pas", () => {
    const c = codeSeul("src/app/api/account/delete/route.ts");
    const iLecture = c.indexOf("lireLiaison(admin, user.id)"), iPolar = c.indexOf("supprimerUtilisateur({ jeton: polar.liaison.jeton");
    const iArret = c.indexOf('if (r.etat !== "fait" && passager) return echec('), iFichiers = c.indexOf("admin.storage.from(seau)");
    assert.ok(iLecture > 0 && iLecture < iPolar && iPolar < iArret && iArret < iFichiers);
  });
  test("aucune lecture ni liaison Polar sans l'accord santé en vigueur", () => {
    const sync = codeSeul("src/app/api/polar/sync/route.ts");
    const iAccord = sync.indexOf("if (!aConsenti(user.app_metadata)) return"), iLecture = sync.indexOf("synchroniserPolar(");
    assert.ok(iAccord > 0 && iAccord < iLecture);
    const depart = codeSeul("src/app/api/polar/oauth/start/route.ts");
    assert.ok(depart.indexOf("if (!aConsenti(user.app_metadata)) return") > 0 && depart.indexOf("if (!aConsenti(user.app_metadata)) return") < depart.indexOf("urlAutorisation("));
    assert.ok(retour.indexOf("if (!aConsenti(user.app_metadata)) return") > 0 && retour.indexOf("if (!aConsenti(user.app_metadata)) return") < retour.indexOf("echangerCode("));
  });
  test("401 propose de relier à nouveau, 403 renvoie aux accords de Polar Flow ; un refus d'écriture se dit", () => {
    const sync = codeSeul("src/app/api/polar/sync/route.ts");
    assert.match(sync, /etat: r\.status === 401 \? "aRelier" : "consentement"/);
    assert.match(sync, /refus: r\.refus/);
    const carte = codeSeul("src/components/polar/CartePolar.tsx");
    assert.match(carte, /j\.etat === "consentement"\) setMessage\(\{ ton: "alerte", texte: d\.retConsentement \}\)/);
    assert.match(carte, /if \(j\.refus > 0\) setMessage\(\{ ton: "alerte", texte: d\.resRefus/);
    assert.match(carte, /\{aRelier && !statut\.intervals && \(\s*<a href="\/api\/polar\/oauth\/start"/);
  });
  test("un compte Polar ne se relie qu'à un compte Pacevo, et le doublon ne coupe pas l'autre", () => {
    const sql = readFileSync(join(ROOT, "supabase/migrations/061_polar_liaisons.sql"), "utf8");
    assert.match(sql, /create unique index if not exists polar_liaisons_polar_user_id_key on public\.polar_liaisons \(polar_user_id\);/);
    const i23505 = retour.indexOf('if (error?.code === "23505")'), iRendu = retour.indexOf("supprimerUtilisateur(");
    assert.ok(i23505 > 0 && i23505 < iRendu);
    assert.match(retour.slice(i23505, iRendu), /return sortie\("dejaRelie"\);/);
  });
  test("dans l'appli iPhone/Android, la liaison n'est pas proposée (elle y échouerait)", () => {
    const carte = codeSeul("src/components/polar/CartePolar.tsx");
    assert.match(carte, /data-hors-appli=\{statut\.reliee \? undefined : ""\}/);
    assert.match(readFileSync(join(ROOT, "src/app/globals.css"), "utf8"), /html\[data-appli\] \[data-hors-appli\] \{ display: none !important; \}/);
    assert.ok(!/polar/i.test(readFileSync(join(ROOT, "appli/capacitor.config.ts"), "utf8").split("allowNavigation:")[1].split("\n")[0]));
  });
  test("la politique de confidentialité nomme Polar dans les 5 langues, et l'aide ne dit plus « uniquement intervals.icu »", () => {
    const legal = readFileSync(join(ROOT, "src/app/legalI18n.ts"), "utf8");
    assert.equal((legal.match(/"Polar — /g) ?? []).length, 5);
    const aide = readFileSync(join(ROOT, "src/data/helpKb.ts"), "utf8");
    assert.ok(!/ne se connecte qu'à/.test(aide));
    assert.match(aide, /Polar, en direct/);
  });
  test("la table est fermée au public (RLS, droits retirés)", () => {
    const sql = readFileSync(join(ROOT, "supabase/migrations/061_polar_liaisons.sql"), "utf8");
    assert.match(sql, /alter table public\.polar_liaisons enable row level security;/);
    assert.match(sql, /revoke all on table public\.polar_liaisons from anon, authenticated;/);
    assert.ok(!/create policy/i.test(sql));
  });
  test("la carte cite Polar comme source et dit que rien ne part vers la montre, dans les 5 langues", () => {
    const cles = Object.keys(POLAR_I18N.fr).sort();
    for (const lang of ["fr", "en", "de", "es", "pt"] as const) {
      assert.deepEqual(Object.keys(POLAR_I18N[lang]).sort(), cles, lang);
      for (const [k, v] of Object.entries(POLAR_I18N[lang])) assert.ok(v.trim().length > 0, `${lang}.${k}`);
      assert.match(POLAR_I18N[lang].source, /Polar/);
    }
    const carte = codeSeul("src/components/polar/CartePolar.tsx");
    assert.match(carte, /\{d\.source\}/);
    // Avant de relier : le logo et le bouton, et le détail replié juste dessous (26/12/2026).
    assert.match(carte, /<TuileMarque nom="Polar" href="\/api\/polar\/oauth\/start"[^>]*>\s*<p>\{d\.desc\}<\/p><p>\{d\.donnees\}<\/p><p>\{d\.limites\}<\/p>/);
  });

  test("relié à Polar seul : la page montre ne dit plus « pas reliée », et n'affirme rien avant d'avoir lu", () => {
    const page = codeSeul("src/app/dashboard/sync/page.tsx");
    assert.match(page, /<CartePolar lang=\{lang\} onEtat=\{setPolar\} \/>/);
    assert.match(page, /const directe = polar === "reliee" \|\| garmin === "reliee" \|\| garmin === "coupee";\s*const reliee: boolean \| null = configured === true \|\| directe \? true\s*: configured === null \|\| polar === null \|\| garmin === null \|\| polar === "illisible" \|\| garmin === "illisible" \? null : false/);
    // 25/12/2026 (Sync Montre refaite) : la carte d'autorisation remplace l'encadré ambre. Elle ne s'affiche ni à
    // qui est relié par Polar seul, ni avant que Polar ait répondu ; une lecture Polar en panne ne la cache pas
    // (sans elle, plus aucun bouton pour relier sa montre), et la pastille dit alors « statut illisible ».
    assert.match(page, /const aAutoriser = configured === false && polar !== null && garmin !== null && !directe;/);
    assert.match(page, /\{aAutoriser && \(\s*<CarteAutoriser /);
    assert.ok(!/configured === false && \(/.test(page), "l'encadré ne regarde qu'intervals.icu");
    assert.ok(!/st\.connected|st\.notConfigured/.test(page), "la pastille ne regarde qu'intervals.icu");
    assert.match(page, /const barreVisible = !directSeul && \(/);
    assert.match(page, /<div hidden=\{!barreVisible\}/);
    // La pastille : relié à Polar, elle dit « Compte Polar relié », jamais « non reliée » (matrice exécutée dans sync-montre.crash).
    assert.match(page, /pastille === "polar" \? \(POLAR_I18N\[lang\] \?\? POLAR_I18N\.fr\)\.reliee/);
  });
  test("Polar est toujours cité sur une séance, même sans nom de montre", () => {
    assert.equal(creditPolar("Polar M400"), "Polar M400");
    assert.equal(creditPolar("Vantage V3"), "Polar Vantage V3");
    assert.equal(creditPolar(undefined), "Polar");
    assert.equal((ligneSeance({ ...exemple, device: undefined }, "u") as Record<string, unknown>).appareil, "Polar");
  });
  await testA("deux courses proches le même jour, une seule déjà là : c'est la plus proche qui est reconnue", async () => {
    const a = { ...exemple, id: "A30", duration: "PT30M", distance: 6000 }, c = { ...exemple, id: "A32", duration: "PT32M", distance: 6000 };
    const l = ligneSeance(c, "u-1") as Record<string, unknown>;
    const b = base({ existantes: [{ id: "tel", external_id: null, date: String(l.date), duration_seconds: 1920, sport: String(l.sport), distance_km: 6 }] });
    const r = await synchroniserPolar(b.admin, liaison, { espaceMs: 0, maintenant: T0, f: espion(() => reponse(200, [a, c])).f });
    assert.equal(r.fresh, 1); assert.equal(r.dejaLa, 1);
    const ecrites = JSON.stringify(b.ecrits.filter((x) => x.table === "workouts"));
    assert.ok(ecrites.includes("A30") && !ecrites.includes("A32"), ecrites);
  });
  await testA("la jumelle au téléphone d'une séance Polar déjà écrite ne fait pas disparaître une autre course du jour", async () => {
    const a = { ...exemple, id: "A30", duration: "PT30M", distance: 6000 }, c = { ...exemple, id: "B32", duration: "PT32M", distance: 6000 };
    const l = ligneSeance(a, "u-1") as Record<string, unknown>;
    const commun = { date: String(l.date), duration_seconds: 1800, sport: String(l.sport), distance_km: 6 };
    const b = base({ existantes: [{ id: "p", external_id: String(l.external_id), ...commun }, { id: "tel", external_id: null, ...commun }] });
    const r = await synchroniserPolar(b.admin, liaison, { espaceMs: 0, maintenant: T0, f: espion(() => reponse(200, [a, c])).f });
    assert.equal(r.fresh, 1); assert.equal(r.dejaLa, 0);
  });
  test("la fiche d'une séance lue chez Polar cite Polar : l'appareil et le pied de page", () => {
    const route = codeSeul("src/app/api/activity-detail/route.ts");
    assert.match(route, /const direct = w\.source === "polar" \? "polar" as const/);
    assert.match(route, /device_name: direct \? \(w\.appareil \?\? \(\{ polar: "Polar", garmin: "Garmin", hammerhead: "Hammerhead", wahoo: "Wahoo", appleSante: null, healthConnect: null \}\[direct\]\)\) : null/);
    assert.match(route, /origine: direct \?\? "seance" as const/);
    assert.match(codeSeul("src/components/admin/SessionDetail.tsx"), /origine === "polar" \? \(POLAR_I18N\[lang\] \?\? POLAR_I18N\.fr\)\.source/);
  });
  await testA("204 : Polar n'a rien à donner, ce n'est pas une panne", async () => {
    const b = base();
    const r = await synchroniserPolar(b.admin, liaison, { espaceMs: 0, maintenant: T0, f: espion(() => reponse(204)).f });
    assert.equal(r.error, undefined); assert.equal(r.fresh, 0);
  });

  console.log(`\n${passed} réussis, ${fails.length} échoués`);
  if (fails.length) { for (const f of fails) console.log(`  ✗ ${f}`); process.exit(1); }
}
main();
