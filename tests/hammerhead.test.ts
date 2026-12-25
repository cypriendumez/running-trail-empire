/**
 * LA LIAISON DIRECTE À HAMMERHEAD (compteurs Karoo), figée le 25/12/2026.
 *  · fermée sans ses trois réglages ; · une alerte sans bonne signature n'entre pas ;
 *  · les chiffres viennent du fichier FIT, contrôlé ; abîmé, il ne donne rien ;
 *  · une alerte manquée se rattrape par la liste ; une sortie traitée n'est pas relue ;
 *  · rien sans accord santé, rien en double avec intervals.icu ; retrait : Hammerhead d'abord.
 *   npx tsx tests/hammerhead.test.ts
 */
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { champsConsentement } from "../src/lib/auth/consentement";
import { estLiaisonDirecte } from "../src/lib/intervals/workoutRow";
import { activiteValable, configurationHammerhead, echangerCode, lireReponseJetons, retirerAcces, signatureValide, urlAutorisation } from "../src/lib/hammerhead/oauth";
import { controle, lireFit } from "../src/lib/hammerhead/fit";
import { rendreAccesHammerhead } from "../src/lib/hammerhead/retrait";
import { ligneSortie } from "../src/lib/hammerhead/sorties";
import { accesValable, listerSorties, passageHammerhead, recalerApresHammerhead, synchroniserHammerhead, traiterAlerte, type LiaisonHammerhead } from "../src/lib/hammerhead/synchro";
import { CorpsHammerhead, messageLecture, type StatutHammerhead } from "../src/components/hammerhead/CarteHammerhead";
import { HAMMERHEAD_I18N } from "../src/components/hammerhead/hammerheadI18n";

const ROOT = join(import.meta.dirname, "..");
let passed = 0; const fails: string[] = [];
async function test(nom: string, fn: () => void | Promise<void>) {
  try { await fn(); passed++; console.log(`  ✓ ${nom}`); }
  catch (e) { fails.push(`${nom} — ${(e as Error).message.split("\n")[0]}`); console.log(`  ✗ ${nom}`); }
}
const code = (c: string) => readFileSync(join(ROOT, c), "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
const conf = { clientId: "client", clientSecret: "secret-client", secretAlertes: "secret-alertes" };
const T0 = Date.parse("2026-12-20T10:00:00Z"), EPOQUE = 631_065_600;
const DEPART = Date.parse("2026-12-19T23:30:00Z") / 1000;

/** Fabrique un FIT : une définition et un message par entrée, champs [numéro, taille, valeur]. */
type Champ = [number, 1 | 2 | 4, number];
function fit(messages: { n: number; champs: Champ[]; grand?: boolean; perso?: number }[]): Uint8Array {
  const o: number[] = [];
  const nombre = (v: number, t: number, grand = false) => { const b = Array.from({ length: t }, (_, i) => Math.floor(v / 2 ** (8 * i)) & 0xff); o.push(...(grand ? b.reverse() : b)); };
  for (const m of messages) {
    o.push(m.perso ? 0x60 : 0x40, 0, m.grand ? 1 : 0); nombre(m.n, 2, m.grand); o.push(m.champs.length);
    for (const [n, t] of m.champs) o.push(n, t, 0);
    if (m.perso) o.push(1, 0, m.perso, 0);
    o.push(0); for (const [, t, v] of m.champs) nombre(v, t, m.grand);
    for (let i = 0; i < (m.perso ?? 0); i++) o.push(7);
  }
  const corps = [...o]; o.length = 0;
  o.push(14, 0x20, 0, 0); nombre(corps.length, 4); o.push(...".FIT".split("").map((c) => c.charCodeAt(0)), 0, 0, ...corps);
  const crc = controle(Uint8Array.from(o), 0, o.length); nombre(crc, 2);
  return Uint8Array.from(o);
}
const SESSION: Champ[] = [[2, 4, DEPART - EPOQUE], [7, 4, 7_200_000], [8, 4, 5_400_400], [9, 4, 4_512_300], [16, 1, 141], [17, 1, 172], [20, 2, 188], [21, 2, 0xffff], [22, 2, 640], [23, 2, 0], [5, 1, 2]];
const ACTIVITE: Champ[] = [[253, 4, DEPART - EPOQUE + 7200], [5, 4, DEPART - EPOQUE + 7200 + 3600]];
const FICHIER = fit([{ n: 20, champs: [[3, 1, 120]] }, { n: 18, champs: SESSION }, { n: 34, champs: ACTIVITE }]);

const ID = "1000.activity.abcd";
const liaison: LiaisonHammerhead = { user_id: "u-1", hammerhead_user_id: "1000", jeton: "acces-1", jeton_expire_le: new Date(T0 + 36e5).toISOString(), renouvellement: "renouv-1", reliee_le: "", derniere_synchro: null, acces_perdu_le: null, a_recaler_depuis: null };
const JETONS = { token_type: "Bearer", access_token: "a".repeat(20), refresh_token: "r".repeat(20), expires_in: 52000, user_id: "1000" };

/** Hammerhead de poche. `s` : le statut imposé à une adresse. */
function hammerhead(o: { ids?: string[]; pages?: string[][]; s?: (u: string) => number | null; fichier?: Uint8Array; creeeLe?: string } = {}) {
  const appels: string[] = [];
  const f = (async (u: unknown, i?: RequestInit) => {
    const url = String(u); appels.push(`${i?.method ?? "GET"} ${url.replace("https://api.hammerhead.io/v1", "")}`);
    const impose = o.s?.(url); if (impose) return new Response(null, { status: impose });
    if (url.includes("/oauth/token")) return Response.json(JETONS);
    if (url.includes("/oauth/deauthorize")) return new Response(null, { status: 200 });
    if (url.endsWith("/file")) return new Response((o.fichier ?? FICHIER) as never);
    if (url.includes("/activities?")) { const p = Number(new URL(url).searchParams.get("page")), pages = o.pages ?? [o.ids ?? [ID]]; return Response.json({ totalPages: pages.length, data: (pages[p - 1] ?? []).map((id) => ({ id })) }); }
    return Response.json({ id: ID, name: "Sortie avec Paul", activityType: "GRAVEL", createdAt: o.creeeLe });
  }) as typeof fetch;
  return { appels, f, fichiers: () => appels.filter((a) => a.endsWith("/file")).length };
}

type Ligne = Record<string, unknown>;
/** Base de poche qui GARDE ce qu'on y écrit. */
function monde(o: { l?: Partial<LiaisonHammerhead> | null; profil?: Ligne; meta?: Ligne; refus?: string; seances?: Ligne[]; jumelles?: Ligne[] } = {}) {
  const l = o.l === null ? null : { ...liaison, ...o.l } as Ligne; const vues: Ligne[] = [], seances: Ligne[] = o.seances ?? [], journal: Ligne[] = [];
  const tables: Record<string, Ligne[]> = { hammerhead_liaisons: l ? [l] : [], hammerhead_vues: vues, seances_jumelles: o.jumelles ?? [], workouts: seances, profiles: [{ id: "u-1", ...o.profil }], error_logs: journal };
  const admin = {
    auth: { admin: { getUserById: async () => ({ data: { user: { app_metadata: o.meta ?? champsConsentement("ecran") } }, error: null }) } },
    from(table: string) {
      const t = tables[table] ?? []; let op = "select", v: Ligne = {}; const ou: ((x: Ligne) => boolean)[] = []; const q: Record<string, unknown> = {};
      const fin = () => {
        if (o.refus === `${table}.${op}`) return { data: null, error: { code: "42501", message: "refus" }, status: 403 };
        const x = t.filter((r) => ou.every((c) => c(r)));
        if (op === "insert" || op === "upsert") { t.push({ ...v }); return { data: null, error: null }; }
        if (op === "update") { x.forEach((r) => Object.assign(r, v)); return { data: x, error: null }; }
        if (op === "delete") { x.forEach((r) => t.splice(t.indexOf(r), 1)); return { data: x, error: null }; }
        return { data: x.map((r) => ({ ...r })), error: null };
      };
      for (const m of ["select", "gte", "lt", "limit", "order", "is"]) q[m] = () => q;
      q.not = (c: string) => { if (table === "hammerhead_liaisons") ou.push((r) => r[c] != null); return q; };
      q.or = () => { ou.push((r) => r.recalage_pris_le == null || Date.parse(String(r.recalage_pris_le)) < Date.now() - 120_000); return q; };
      Object.assign(q, {
        eq: (c: string, x: unknown) => { ou.push((r) => r[c] === x); return q; }, in: (c: string, x: unknown[]) => { ou.push((r) => x.includes(r[c])); return q; },
        insert: (x: Ligne) => { op = "insert"; v = x; return q; }, upsert: (x: Ligne) => { op = "upsert"; v = x; return q; }, update: (x: Ligne) => { op = "update"; v = x; return q; }, delete: () => { op = "delete"; return q; },
        maybeSingle: async () => { const r = fin(); return { ...r, data: (r.data as Ligne[] | null)?.[0] ?? null }; }, then: (ok: (x: unknown) => unknown) => Promise.resolve(fin()).then(ok),
      });
      return q;
    },
  };
  return { admin: admin as never, l: l as Ligne, vues, seances };
}
/** Les deux textes sont là, dans cet ordre. Un `indexOf` seul vaut -1 quand la règle a disparu, et passe quand même. */
const avant = (c: string, a: string, b: string) => c.indexOf(a) > 0 && c.indexOf(a) < c.indexOf(b);
const L = (m: { l: Ligne }) => ({ ...m.l }) as unknown as LiaisonHammerhead;
const plan = (vus: string[], replanned = true) => (async () => { vus.push("plan"); return { replanned, skipped: replanned ? null : "republié il y a moins de 10 min" }; }) as never;

async function main() {
  console.log("Autorisation et signature");
  await test("fermée tant qu'un des trois réglages manque ; seule la lecture des sorties est demandée", () => {
    const env = { HAMMERHEAD_CLIENT_ID: "a", HAMMERHEAD_CLIENT_SECRET: "b", HAMMERHEAD_WEBHOOK_SECRET: "c" };
    assert.ok(configurationHammerhead(env)); for (const k of Object.keys(env)) assert.equal(configurationHammerhead({ ...env, [k]: " " }), null, k);
    const u = new URL(urlAutorisation({ clientId: "c", redirectUri: "https://pacevo.fr/r", etat: "e" })); assert.equal(u.origin + u.pathname, "https://api.hammerhead.io/v1/auth/oauth/authorize");
    assert.deepEqual([u.searchParams.get("scope"), u.searchParams.get("state"), u.searchParams.get("response_type")], ["activity:read", "e", "code"]);
  });
  await test("⚠️ signature : le bon secret sur le corps exact, en hexadécimal ou en base64 ; tout le reste est refusé", () => {
    const corps = '{"activityId":"1000.activity.abcd","userId":"1000"}', h = createHmac("sha256", "s").update(corps);
    const e = h.digest(); assert.ok(signatureValide(corps, e.toString("hex"), "s")); assert.ok(signatureValide(corps, e.toString("base64"), "s"));
    for (const x of [null, "", "x", e.toString("hex").replace(/^./, (c) => (c === "0" ? "1" : "0")), e.toString("hex").slice(2)]) assert.equal(signatureValide(corps, x, "s"), false, String(x));
    assert.equal(signatureValide(corps + " ", e.toString("hex"), "s"), false); assert.equal(signatureValide(corps, e.toString("hex"), "autre"), false);
    const r = code("src/app/api/hammerhead/alertes/route.ts"); assert.ok(r.indexOf("signatureValide(brut") > 0 && r.indexOf("signatureValide(brut") < r.indexOf("JSON.parse(brut)"), "corps lu avant d'être vérifié");
  });
  await test("échange : un refus n'est pas une panne, une réponse incomplète n'est pas un succès", async () => {
    const r = await echangerCode(conf, { code: "c", redirectUri: "x" }, hammerhead().f, T0); assert.ok(r.ok && r.compte === "1000" && r.jetons.accesExpireLe === new Date(T0 + 52e6).toISOString());
    assert.deepEqual(await echangerCode(conf, { code: "c", redirectUri: "x" }, hammerhead({ s: () => 400 }).f), { ok: false, code: "refuse", status: 400 });
    assert.deepEqual(await echangerCode(conf, { code: "c", redirectUri: "x" }, hammerhead({ s: () => 503 }).f), { ok: false, code: "indisponible", status: 503 });
    assert.equal(lireReponseJetons({ ...JETONS, refresh_token: undefined }, T0).ok, false); assert.equal(lireReponseJetons({ ...JETONS, expires_in: undefined }, T0).ok, false);
    for (const x of ["../users", "a/b", "", 3, "a?b"]) assert.equal(activiteValable(x), false, String(x)); assert.ok(activiteValable(ID));
  });
  await test("retour : le `state` avant l'échange, l'autre compte Pacevo jamais coupé, le droit de lire vérifié avant de dire « relié »", () => {
    const c = code("src/app/api/hammerhead/oauth/callback/route.ts"), i = (x: string) => { const n = c.indexOf(x); assert.ok(n > 0, x); return n; };
    assert.ok(i("!etatsEgaux(") < i("await echangerCode(")); assert.ok(i('return sortie("dejaRelie")') < i("await listerSorties(jetons.acces)")); assert.ok(i("await listerSorties(jetons.acces)") < i(".upsert("));
    assert.match(c, /if \(error\?\.code === "23505"\) return sortie\("dejaRelie"\);/); assert.match(c, /if \(identifiantsDe\(profil\)\) return sortie\("intervals"\)/);
  });

  console.log("\nFichier FIT");
  await test("durée en mouvement, distance, FC, puissance, dénivelé ; « absent » reste inconnu, zéro reste zéro", () => {
    assert.deepEqual(lireFit(FICHIER), { debut: DEPART, decalage: 3600, duree: 5400.4, metres: 45123, fcMoy: 141, fcMax: 172, wattsMoy: 188, wattsMax: null, montee: 640, descente: 0, sport: 2, sousSport: null });
    assert.deepEqual(lireFit(fit([{ n: 18, champs: SESSION, grand: true, perso: 3 }, { n: 34, champs: ACTIVITE }])), lireFit(FICHIER), "octets inversés ou champs du fabricant");
  });
  await test("⚠️ fichier abîmé, coupé, sans séance ou à plusieurs séances : rien, jamais un chiffre approché", () => {
    const abime = Uint8Array.from(FICHIER); abime[60] ^= 1; assert.equal(lireFit(abime), null);
    for (const n of [0, 13, 40, FICHIER.length - 1]) assert.equal(lireFit(FICHIER.slice(0, n)), null, String(n));
    assert.equal(lireFit(fit([{ n: 34, champs: ACTIVITE }])), null); assert.equal(lireFit(fit([{ n: 18, champs: SESSION }, { n: 18, champs: SESSION }])), null);
    assert.equal(lireFit(new TextEncoder().encode("<!doctype html><title>erreur</title>")), null);
  });
  await test("la ligne : jour LOCAL du compteur, sinon fuseau du coureur ; vélo, jamais d'allure de course ; sans durée, rien", () => {
    const r = lireFit(FICHIER)!, l = ligneSortie(ID, "GRAVEL", r, "u-1", "Europe/Paris")!;
    // La base n'accepte qu'une liste fermée de sources : hors de la liste, elle refuse la sortie.
    assert.ok(readdirSync(join(ROOT, "supabase/migrations")).some((f) => readFileSync(join(ROOT, "supabase/migrations", f), "utf8").includes(`alter type wearable_source add value if not exists '${l.source}';`)), "source refusée par la base : aucune sortie n'entrerait");
    assert.deepEqual([l.date, l.sport, l.external_id, l.duration_seconds, l.distance_km, l.avg_hr, l.avg_power_watts, l.max_power_watts, l.elevation_loss_m, l.avg_pace_min_km, l.source], ["2026-12-20", "bike", `hammerhead:${ID}`, 5400, 45.123, 141, 188, null, 0, null, "hammerhead"]);
    assert.equal(ligneSortie(ID, "RIDE", { ...r, decalage: null }, "u-1", "America/New_York")!.date, "2026-12-19"); assert.equal(ligneSortie(ID, "RIDE", r, "u-1", "America/New_York")!.date, "2026-12-20", "l'heure du compteur est ignorée"); assert.equal(ligneSortie(ID, "RIDE", { ...r, decalage: null }, "u-1", "Europe/Paris")!.date, "2026-12-20");
    assert.equal(ligneSortie(ID, "PLANEUR", r, "u-1", "Europe/Paris")!.sport, "other"); assert.equal(ligneSortie(ID, "RIDE", { ...r, duree: null }, "u-1", "Europe/Paris"), null);
    assert.ok(estLiaisonDirecte(`hammerhead:${ID}`)); assert.ok(!estLiaisonDirecte("i123"));
  });

  console.log("\nLecture des sorties");
  await test("une sortie neuve : rangée, notée, plan à revoir ; relue ensuite, aucun fichier n'est retéléchargé", async () => {
    const m = monde(), h = hammerhead(); const r = await synchroniserHammerhead(m.admin, conf, L(m), { f: h.f, maintenant: T0 });
    assert.deepEqual([r.etat, r.fresh, r.restantes, m.seances.length, m.vues.length], ["ok", 1, 0, 1, 1]); assert.deepEqual([m.l.derniere_synchro, m.l.a_recaler_depuis], [new Date(T0).toISOString(), new Date(T0).toISOString()]);
    assert.ok(!JSON.stringify(m.seances).includes("Paul"), "le nom écrit par le coureur est recopié");
    const r2 = await synchroniserHammerhead(m.admin, conf, L(m), { f: h.f, maintenant: T0 + 1 }); assert.deepEqual([r2.fresh, h.fichiers(), m.seances.length], [0, 1, 1]);
    assert.equal((await synchroniserHammerhead(m.admin, conf, L(m), { f: h.f, maintenant: T0 + 1, espaceMs: 60_000 })).etat, "espace");
  });
  await test("toutes les pages sont lues ; une réponse illisible n'est pas « aucune sortie »", async () => {
    const r = await listerSorties("t", hammerhead({ pages: [["a.activity.1"], ["a.activity.2", "a.activity.1"]] }).f, T0); assert.deepEqual(r, { ok: true, ids: ["a.activity.1", "a.activity.2"] });
    assert.deepEqual(await listerSorties("t", (async () => Response.json({ message: "x" })) as typeof fetch, T0), { ok: false, status: 502 });
    const h = hammerhead(); await listerSorties("t", h.f, T0); assert.match(h.appels[0], /startDate=2026-11-20$/);
  });
  await test("plus de sorties que le passage n'en lit : le reste se dit et vient au suivant", async () => {
    const m = monde(), h = hammerhead({ ids: Array.from({ length: 11 }, (_, i) => `a.activity.${i}`) }); m.seances.length = 0;
    const r = await synchroniserHammerhead(m.admin, conf, L(m), { f: h.f, maintenant: T0 }); assert.deepEqual([h.fichiers(), r.restantes, m.l.derniere_synchro], [8, 3, null], "la lecture se dit finie");
    const r2 = await synchroniserHammerhead(m.admin, conf, L(m), { f: h.f, maintenant: T0, espaceMs: 60_000 }); assert.deepEqual([h.fichiers(), r2.restantes], [11, 0]); assert.ok(m.l.derniere_synchro);
  });
  await test("occupé : rien n'est noté, on reprendra ; fichier illisible : dit, et pas relu sans fin", async () => {
    const m = monde(); const r = await synchroniserHammerhead(m.admin, conf, L(m), { f: hammerhead({ s: (u) => (u.endsWith("/file") ? 503 : null) }).f, maintenant: T0 });
    assert.deepEqual([r.etat, m.vues.length, m.seances.length, m.l.derniere_synchro, m.l.acces_perdu_le], ["indisponible", 0, 0, null, null]);
    const x = monde(), hx = hammerhead({ fichier: FICHIER.slice(0, 50) }); const rx = await synchroniserHammerhead(x.admin, conf, L(x), { f: hx.f, maintenant: T0 }); assert.deepEqual([rx.illisibles, x.seances.length, x.vues.length], [1, 0, 1]);
  });
  await test("⚠️ une sortie toujours en panne ne bloque pas les autres ; Hammerhead en panne ou 429 : on arrête vite", async () => {
    const ids = Array.from({ length: 6 }, (_, i) => `a.activity.${i}`), m = monde(), r = await synchroniserHammerhead(m.admin, conf, L(m), { f: hammerhead({ ids, s: (u) => (u.includes("activity.0") ? 500 : null) }).f, maintenant: T0 });
    assert.deepEqual([r.etat, r.fresh, r.restantes, m.vues.length, m.l.derniere_synchro], ["ok", 5, 1, 5, null]);
    for (const [statut, essais] of [[500, 3], [429, 1]] as const) { const x = monde(), h = hammerhead({ ids, s: (u) => (u.includes("activity.") ? statut : null) }); assert.equal((await synchroniserHammerhead(x.admin, conf, L(x), { f: h.f, maintenant: T0 })).etat, "indisponible"); assert.equal(h.appels.length - 1, essais, String(statut)); assert.equal(x.vues.length, 0); }
  });
  await test("accès retrouvé mais lecture pas finie : l'alerte s'efface, l'heure ne s'écrit pas", async () => {
    const m = monde({ l: { acces_perdu_le: "2026-12-20" } }); await synchroniserHammerhead(m.admin, conf, L(m), { f: hammerhead({ ids: Array.from({ length: 11 }, (_, i) => `a.activity.${i}`) }).f, maintenant: T0 }); assert.deepEqual([m.l.acces_perdu_le, m.l.derniere_synchro], [null, null]);
  });
  await test("⚠️ un aller-retour, l'aller déjà là par une autre source : le retour entre, par la liste comme par les alertes", async () => {
    const ids = ["a.activity.1", "a.activity.2"];
    for (const alertes of [false, true]) {
      const m = monde({ seances: [{ id: "tel", user_id: "u-1", date: "2026-12-20", external_id: null, duration_seconds: 5400, sport: "bike", distance_km: 45 }] }), h = hammerhead({ ids });
      if (alertes) for (const alerte of [...ids, ...ids]) await synchroniserHammerhead(m.admin, conf, L(m), { f: h.f, maintenant: T0, alerte }); else await synchroniserHammerhead(m.admin, conf, L(m), { f: h.f, maintenant: T0 });
      assert.equal(m.seances.length, 2, alertes ? "alertes" : "liste"); assert.match(String(m.seances[1].external_id), /^hammerhead:a\.activity\.[12]$/);
    }
  });
  await test("⚠️ une voisine rendue entre alors que la sortie est refusée : le plan est quand même à revoir, et la sortie reste à relire", async () => {
    const tel = { id: "tel", user_id: "u-1", date: "2026-12-20", external_id: null, duration_seconds: 5400, sport: "bike", distance_km: 45 };
    const m = monde({ seances: [tel], refus: "seances_jumelles.upsert", jumelles: [{ user_id: "u-1", external_id: "hammerhead:voisine", marque: "hammerhead:", workout_id: "tel", ligne: { ...tel, id: undefined, external_id: "hammerhead:voisine", duration_seconds: 5500 } }] });
    const r = await synchroniserHammerhead(m.admin, conf, L(m), { f: hammerhead().f, maintenant: T0 });
    assert.deepEqual([r.fresh, r.refus, m.vues.length, m.seances.length], [1, 1, 0, 2]); assert.ok(m.l.a_recaler_depuis, "plan jamais refait");
  });
  await test("⚠️ fichier pas encore prêt : jamais notée comme lue tant qu'elle est récente, puis lue ; sans fichier depuis deux jours, on n'insiste plus", async () => {
    const sans = (u: string) => (u.endsWith("/file") ? 404 : null);
    for (const [alerte, creee, vues, illisibles] of [[ID, 0, 0, 0], [ID, 3, 0, 0], [undefined, 0, 0, 0], [undefined, 3, 1, 1]] as const) {
      const m = monde(), creeeLe = new Date(T0 - creee * 86_400_000).toISOString();
      const r = await synchroniserHammerhead(m.admin, conf, L(m), { f: hammerhead({ s: sans, creeeLe }).f, maintenant: T0, alerte });
      assert.deepEqual([m.vues.length, m.seances.length, r.illisibles], [vues, 0, illisibles]);
      if (!alerte) { assert.equal(r.restantes, 0); assert.ok(m.l.derniere_synchro, "ce coureur resterait en tête de file"); }
      if (!vues) { await synchroniserHammerhead(m.admin, conf, L(m), { f: hammerhead({ creeeLe }).f, maintenant: T0 }); assert.equal(m.seances.length, 1, "prête, mais jamais redemandée"); }
    }
    const m = monde(); await synchroniserHammerhead(m.admin, conf, L(m), { f: hammerhead({ s: (u) => (u.includes("/activities/") ? 404 : null) }).f, maintenant: T0 }); assert.equal(m.vues.length, 1, "effacée chez Hammerhead");
  });
  await test("refusée par notre base : jamais notée comme lue", async () => {
    const m = monde({ refus: "workouts.insert" }); const r = await synchroniserHammerhead(m.admin, conf, L(m), { f: hammerhead().f, maintenant: T0 }); assert.deepEqual([r.refus, r.fresh, m.vues.length], [1, 0, 0]);
  });
  await test("accès retiré (401) ou renouvellement refusé : l'écran propose de relier ; une lecture qui repasse l'efface", async () => {
    const m = monde(); assert.equal((await synchroniserHammerhead(m.admin, conf, L(m), { f: hammerhead({ s: () => 401 }).f, maintenant: T0 })).etat, "aRelier"); assert.ok(m.l.acces_perdu_le);
    await synchroniserHammerhead(m.admin, conf, L(m), { f: hammerhead().f, maintenant: T0 }); assert.equal(m.l.acces_perdu_le, null);
    const vieux = { jeton_expire_le: new Date(T0).toISOString() }, n = monde({ l: vieux }); assert.equal((await synchroniserHammerhead(n.admin, conf, L(n), { f: hammerhead({ s: () => 400 }).f, maintenant: T0 })).etat, "aRelier");
    const p = monde({ l: vieux }); assert.equal((await synchroniserHammerhead(p.admin, conf, L(p), { f: hammerhead({ s: () => 503 }).f, maintenant: T0 })).etat, "indisponible"); assert.equal(p.l.acces_perdu_le, null);
  });
  await test("le nouveau jeton est écrit avant d'être utilisé ; non écrit, on ne fait pas semblant", async () => {
    const vieux = { jeton_expire_le: new Date(T0).toISOString() }, m = monde({ l: vieux }); assert.deepEqual(await accesValable(m.admin, conf, L(m), hammerhead().f, T0), { ok: true, acces: JETONS.access_token }); assert.equal(m.l.renouvellement, JETONS.refresh_token);
    const x = monde({ l: vieux, refus: "hammerhead_liaisons.update" }); assert.equal((await accesValable(x.admin, conf, L(x), hammerhead().f, T0)).ok, false);
  });

  console.log("\nAlertes et rattrapage");
  const corps = { activityId: ID, userId: "1000" };
  await test("alerte : la sortie entre et le plan se refait ; sans accord santé ou avec intervals.icu, aucun appel", async () => {
    const vus: string[] = [], m = monde(); await traiterAlerte(m.admin, conf, corps, { f: hammerhead().f, maintenant: Date.now(), replan: plan(vus) }); assert.deepEqual([m.seances.length, vus, m.l.a_recaler_depuis], [1, ["plan"], null]);
    for (const o of [{ meta: {} }, { profil: { intervals_api_key: "oauth:x", intervals_athlete_id: "i1" } }]) { const h = hammerhead(), x = monde(o); await traiterAlerte(x.admin, conf, corps, { f: h.f, replan: plan([]) }); assert.deepEqual([h.appels, x.seances.length], [[], 0]); }
    for (const c of [null, {}, { ...corps, activityId: "../../x" }, { ...corps, userId: "9999" }]) { const h = hammerhead(), x = monde(); await traiterAlerte(x.admin, conf, c, { f: h.f, replan: plan([]) }); assert.deepEqual(h.appels, [], JSON.stringify(c)); }
  });
  await test("⚠️ plan remis (garde des 10 minutes) : la marque reste et le passage suivant le refait ; au-delà d'un jour, elle s'efface", async () => {
    const m = monde({ l: { a_recaler_depuis: new Date().toISOString() } }), vus: string[] = []; assert.equal(await recalerApresHammerhead(m.admin, "u-1", { replan: plan(vus, false) }), false); assert.ok(m.l.a_recaler_depuis, "sortie oubliée");
    assert.equal(await recalerApresHammerhead(m.admin, "u-1", { replan: plan(vus) }), true); assert.equal(m.l.a_recaler_depuis, null); await recalerApresHammerhead(m.admin, "u-1", { replan: plan(vus) }); assert.equal(vus.length, 2);
    const v = monde({ l: { a_recaler_depuis: new Date(Date.now() - 25 * 36e5).toISOString() } }); await recalerApresHammerhead(v.admin, "u-1", { replan: plan(vus) }); assert.deepEqual([vus.length, v.l.a_recaler_depuis], [2, null]);
    const p = monde({ l: { a_recaler_depuis: new Date().toISOString() } }); await recalerApresHammerhead(p.admin, "u-1", { replan: (async () => { p.l.a_recaler_depuis = "autre"; return { replanned: true, skipped: null }; }) as never }); assert.equal(p.l.a_recaler_depuis, "autre", "une sortie arrivée pendant le calcul est oubliée");
  });
  await test("alerte manquée : le passage périodique la rattrape ; lu il y a moins de 6 h, il n'appelle personne ; le temps est compté", async () => {
    const m = monde(), vus: string[] = []; assert.equal(await passageHammerhead(m.admin, conf, Date.now() + 1e5, { f: hammerhead().f, replan: plan(vus) }), 1); assert.deepEqual([m.seances.length, vus], [1, ["plan"]]);
    const h = hammerhead(); assert.equal(await passageHammerhead(m.admin, conf, Date.now() + 1e5, { f: h.f, replan: plan(vus) }), 0); assert.deepEqual(h.appels, []);
    const t = monde(); assert.equal(await passageHammerhead(t.admin, conf, 0, { f: h.f, replan: plan(vus) }), 0); assert.deepEqual(h.appels, []);
    const perdu = monde({ l: { acces_perdu_le: "2026-12-20" } }); assert.equal(await passageHammerhead(perdu.admin, conf, Date.now() + 1e5, { f: h.f, replan: plan(vus) }), 0);
    const c = code("src/app/api/cron/sync-all/route.ts"); assert.ok(c.indexOf("await envoyerRappelsReconduction(") > 0 && c.indexOf("await envoyerRappelsReconduction(") < c.indexOf("await passageHammerhead("), "le rappel légal attend Hammerhead");
  });

  await test("⚠️ le passage périodique ne range rien sans accord santé, ni en double d'intervals.icu", async () => {
    for (const o of [{ meta: {} }, { profil: { intervals_api_key: "oauth:x", intervals_athlete_id: "i1" } }]) { const h = hammerhead(), x = monde({ ...o, l: { a_recaler_depuis: new Date().toISOString() } }), vus: string[] = []; await passageHammerhead(x.admin, conf, Date.now() + 1e5, { f: h.f, replan: plan(vus) }); assert.deepEqual([h.appels, x.seances.length, vus], [[], 0, []], JSON.stringify(o)); }
    const s = code("src/app/api/hammerhead/sync/route.ts"); assert.ok(avant(s, 'if (droit === "non") return', "await synchroniserHammerhead(")); assert.ok(avant(s, 'if (droit === "panne") return', "await synchroniserHammerhead("));
    assert.ok(avant(code("src/app/api/hammerhead/oauth/start/route.ts"), "if (!aConsenti(user.app_metadata)) return", "urlAutorisation({"));
    const c = code("src/app/api/hammerhead/oauth/callback/route.ts"); assert.ok(avant(c, "if (!aConsenti(user.app_metadata)) return", "await echangerCode(")); assert.match(c, /!etatsEgaux\([^\n]*\) return sortie\("invalide"\);/);
  });
  await test("⚠️ deux sorties envoyées ensemble : un seul plan se construit ; un passage coupé ne bloque pas le coureur", async () => {
    const m = monde({ l: { a_recaler_depuis: new Date().toISOString() } }), vus: string[] = [];
    const lent = (async () => { vus.push("plan"); await new Promise((ok) => setTimeout(ok, 5)); return { replanned: true, skipped: null }; }) as never;
    await Promise.all([recalerApresHammerhead(m.admin, "u-1", { replan: lent }), recalerApresHammerhead(m.admin, "u-1", { replan: lent })]); assert.deepEqual([vus, m.l.a_recaler_depuis, m.l.recalage_pris_le], [["plan"], null, null]);
    const x = monde({ l: { a_recaler_depuis: new Date().toISOString() } }); await assert.rejects(recalerApresHammerhead(x.admin, "u-1", { replan: (async () => { throw new Error("x"); }) as never })); assert.equal(x.l.recalage_pris_le, null); assert.ok(x.l.a_recaler_depuis);
    x.l.recalage_pris_le = new Date(Date.now() - 300_000).toISOString(); await recalerApresHammerhead(x.admin, "u-1", { replan: plan(vus) }); assert.equal(vus.length, 2);
  });
  await test("⚠️ deux alertes sur un jeton expiré : celle qui perd le renouvellement ne déclare pas l'accès perdu", async () => {
    const vieux = { jeton_expire_le: new Date(T0).toISOString() }, neuf = { jeton: "neuf", jeton_expire_le: new Date(T0 + 36e5).toISOString(), renouvellement: "renouv-2" };
    // L'autre a déjà écrit : on se sert de son accès.
    const m = monde({ l: vieux }), lue = L(m); Object.assign(m.l, neuf); assert.deepEqual(await accesValable(m.admin, conf, lue, hammerhead({ s: () => 400 }).f, T0), { ok: true, acces: "neuf" });
    // L'autre écrit juste après notre relecture : la mention « perdu » s'efface avec son écriture.
    const x = monde({ l: vieux }), avantLui = L(x); await synchroniserHammerhead(x.admin, conf, L(x), { f: hammerhead({ s: () => 400 }).f, maintenant: T0 }); assert.ok(x.l.acces_perdu_le); await accesValable(x.admin, conf, avantLui, hammerhead().f, T0); assert.equal(x.l.acces_perdu_le, null);
    // Un vieil accès refusé alors que la base en porte un neuf : rien à signaler au coureur.
    const y = monde(), ancienne = L(y); Object.assign(y.l, neuf); await synchroniserHammerhead(y.admin, conf, ancienne, { f: hammerhead({ s: () => 401 }).f, maintenant: T0 }); assert.equal(y.l.acces_perdu_le, null, "accès valable déclaré perdu");
    const z = monde({ l: { acces_perdu_le: "2026-12-20" } }); await synchroniserHammerhead(z.admin, conf, L(z), { f: hammerhead().f, maintenant: T0, alerte: ID }); assert.equal(z.l.acces_perdu_le, null, "une alerte lue n'efface pas « perdu »");
  });
  await test("ce qu'on demande à intervals.icu ignore les sorties Hammerhead, comme celles de Garmin", () => {
    for (const [f, n] of [["src/app/api/intervals/status/route.ts", 2], ["src/app/api/tracks/import/route.ts", 1], ["src/lib/intervals/tracks.ts", 1]] as const) assert.equal((code(f).match(/\.not\("external_id", "like", "hammerhead:%"\)/g) ?? []).length, n, f);
  });

  console.log("\nRetrait");
  await test("seul un 200 prouve le retrait : occupé, on garde ; refusé, on le dit", async () => {
    for (const [s, etat] of [[200, "fait"], [503, "aReessayer"], [429, "aReessayer"], [401, "aLaMain"], [404, "aLaMain"]] as const) assert.equal((await retirerAcces(conf, "t", hammerhead({ s: () => s }).f)).etat, etat, String(s));
    const m = monde(); assert.equal((await rendreAccesHammerhead(m.admin, null, L(m))).etat, "aLaMain"); assert.equal((await rendreAccesHammerhead(m.admin, conf, L(m), hammerhead().f)).etat, "fait");
    const d = code("src/app/api/hammerhead/deconnexion/route.ts"); assert.ok(avant(d, 'if (r.etat === "aReessayer") return', ".delete()"), "jetons effacés alors que l'accès n'est pas rendu"); assert.ok(d.indexOf("await rendreAccesHammerhead(") < d.indexOf(".delete()"));
    const s = code("src/app/api/account/delete/route.ts"), i = s.indexOf("await rendreAccesHammerhead("); assert.ok(i > 0 && i < s.indexOf("admin.storage"), "les données s'effacent avant de rendre l'accès"); assert.match(s.slice(i), /^[^;]*;\s*if \(r\.etat === "aReessayer"\) return echec\(/); assert.match(s, /hammerheadAVerifier = r\.etat === "aLaMain";/); assert.match(s, /ok: true, garminAVerifier, hammerheadAVerifier \}/);
    assert.match(code("src/components/admin/SessionDetail.tsx"), /origine === "hammerhead" \? \(HAMMERHEAD_I18N\[lang\]/);
    for (const f of ["src/components/settings/SettingsView.tsx", "src/components/auth/SupprimerInscription.tsx"]) assert.match(code(f), /if \(j\.hammerheadAVerifier\) toast\.warning\([^;]*retirerAVerifier/, f);
  });
  await test("jetons hors de portée du navigateur : tables fermées, aucun jeton dans le statut", () => {
    const sql = readFileSync(join(ROOT, "supabase/migrations/063_hammerhead_liaisons.sql"), "utf8");
    for (const t of ["hammerhead_liaisons", "hammerhead_vues"]) { assert.ok(sql.includes(`alter table public.${t} enable row level security;`)); assert.ok(sql.includes(`revoke all on table public.${t} from anon, authenticated;`)); }
    assert.match(sql, /unique index if not exists \w+ on public\.hammerhead_liaisons \(hammerhead_user_id\)/); assert.doesNotMatch(code("src/app/api/hammerhead/status/route.ts"), /jeton|renouvellement|hammerhead_user_id/);
  });

  console.log("\nÉcran");
  const d = HAMMERHEAD_I18N.fr, rendu = (statut: Partial<StatutHammerhead>) => renderToStaticMarkup(createElement(CorpsHammerhead, { d, lang: "fr", statut: { disponible: true, reliee: false, ...statut }, occupe: null, onLire: () => {}, onRetirer: () => {} }));
  await test("chaque état dit vrai : à relier, relié, en pause, accès perdu", () => {
    const non = rendu({}); for (const x of [d.donnees, d.limites, "/confidentialite", "/api/hammerhead/oauth/start"]) assert.ok(non.includes(x.replace(/'/g, "&#x27;")), x);
    assert.ok(!rendu({ intervals: true }).includes("oauth/start")); const r = rendu({ reliee: true }); assert.ok(r.includes(d.reliee) && r.includes(d.lire) && r.includes(d.source));
    const p = rendu({ reliee: true, accesPerdu: true }); assert.ok(p.includes(d.relier) && p.includes('data-hors-appli=""') && !p.includes(d.reliee) && !p.includes(d.lire)); const pause = rendu({ reliee: true, intervals: true }); assert.ok(pause.includes(d.pause) && pause.includes(d.retirer.replace(/'/g, "&#x27;")) && !pause.includes(d.lire));
  });
  await test("une sortie refusée ou restante ne se cache pas derrière « aucune nouvelle sortie »", () => {
    assert.deepEqual(messageLecture({ etat: "ok", fresh: 0 }, d), { ok: true, texte: d.res0 }); assert.equal(messageLecture(null, d).ok, false);
    const r = messageLecture({ etat: "ok", fresh: 0, refus: 1, illisibles: 1, restantes: 3 }, d); assert.equal(r.ok, false); assert.ok(!r.texte.includes(d.res0) && r.texte.includes("2") && r.texte.includes("3"));
  });

  console.log(`\n${passed} réussis, ${fails.length} échoués`);
  if (fails.length) { fails.forEach((f) => console.log(`  ✗ ${f}`)); process.exit(1); }
}
void main();
