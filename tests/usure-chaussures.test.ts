/**
 * L'E-MAIL D'USURE DES CHAUSSURES : 80 %, puis 100 %, deux messages par paire et jamais plus.
 * Demandé par Cyprien le 27/12/2026. L'envoi est joué de bout en bout avec une fausse base et un
 * faux Resend : aucun message réel ne part.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import type { SupabaseClient } from "@supabase/supabase-js";
import { seuilAEnvoyer, construireEmailUsure, prevenirUsure, nomPropre, TYPE_USURE } from "../src/lib/notify/usureChaussures";

let passed = 0; const fails: string[] = [];
async function test(nom: string, fn: () => void | Promise<void>) {
  try { await fn(); passed++; console.log(`  OK ${nom}`); }
  catch (e) { fails.push(`${nom} : ${(e as Error).message}`); console.log(`  ✗ ${nom}`); }
}
const code = (f: string) => readFileSync(f, "utf8").replace(/\/\*[\s\S]*?\*\//g, "")
  .split("\n").map((l) => l.replace(/(^|[^:])\/\/.*$/, "$1")).join("\n");

type Ligne = Record<string, unknown>;
/** Une base minimale : filtres `eq` (y compris `data->>champ`), clé primaire unique, et une panne
 *  au choix (`panne` = « table:opération » ou « auth »). Chaque réponse arrive au tour suivant. */
function base(tables: Record<string, Ligne[]>, panne = "") {
  const ko = { code: "57014", message: "panne simulée" };
  const lit = (l: Ligne, c: string) => c.startsWith("data->>") ? String((l.data as Ligne | undefined)?.[c.slice(7)]) : l[c];
  const compte = async (id: string) => panne === "auth" ? { data: { user: null }, error: ko }
    : { data: { user: { id, email: tables.comptes.find((c) => c.id === id)?.email } }, error: null };
  return { auth: { admin: { getUserById: compte } }, from(t: string) {
    const lignes = (tables[t] ??= []); const filtres: [string, unknown][] = [];
    let mode = "select", neuve: Ligne | null = null;
    const joue = (): { data: Ligne[] | null; error: { code: string; message: string } | null } => {
      if (panne === `${t}:${mode}`) return { data: null, error: ko };
      if (mode === "insert") {
        if (tables[t].some((l) => l.id === neuve!.id)) return { data: null, error: { code: "23505", message: "duplicate key" } };
        tables[t].push(neuve!); return { data: [neuve!], error: null };
      }
      const ok = lignes.filter((l) => filtres.every(([c, v]) => lit(l, c) === v));
      if (mode === "delete") tables[t] = lignes.filter((l) => !ok.includes(l));
      return { data: ok, error: null };
    };
    const q = {
      select: () => q, eq: (c: string, v: unknown) => { filtres.push([c, v]); return q; },
      insert: (l: Ligne) => { mode = "insert"; neuve = l; return q; },
      delete: () => { mode = "delete"; return q; },
      maybeSingle: async () => { const r = joue(); return { data: r.data?.[0] ?? null, error: r.error }; },
      then: (f: (r: unknown) => unknown) => Promise.resolve().then(joue).then(f),
    };
    return q;
  } } as unknown as SupabaseClient;
}
const vraiFetch = globalThis.fetch;
let envois: { to: string[]; subject: string; html: string }[] = [], statut = 200;
process.env.RESEND_API_KEY = "cle-de-test";
delete process.env.NEXT_PUBLIC_SUPABASE_URL; // le journal d'échec ne doit joindre aucune vraie base
globalThis.fetch = (async (u: unknown, o?: { body?: string }) => {
  assert.equal(String(u), "https://api.resend.com/emails", "appel réseau inattendu");
  if (statut === 200 || statut === 0) envois.push(JSON.parse(o!.body!));
  if (statut === 0) throw new Error("délai dépassé"); // parti, mais la réponse s'est perdue
  return new Response(JSON.stringify({ id: "x" }), { status: statut });
}) as typeof fetch;

const monde = (km: number, profil: Ligne = {}) => ({
  comptes: [{ id: "u", email: "coureur@exemple.fr" }],
  // L'adresse du PROFIL est modifiable par le coureur : elle ne doit jamais servir.
  profiles: [{ id: "u", email: "tiers@exemple.fr", preferred_language: "fr", notif_coach: true, ...profil }],
  shoes: [{ id: "p", user_id: "u", brand: "Brooks", model: "Ghost 16", current_km: km, max_km: 800, is_active: true }],
  notifications: [] as Ligne[],
}) as Record<string, Ligne[]>;
const passe = (t: Record<string, Ligne[]>, userId = "u", id = "p", panne = "") => prevenirUsure(base(t, panne), { userId, chaussureId: id, url: "/test" });

async function tout() {
  await test("les seuils : rien avant 80 %, 80 une fois, 100 une fois, puis plus rien", () => {
    assert.equal(seuilAEnvoyer(639.9, 800, []), null);
    assert.equal(seuilAEnvoyer(640, 800, []), 80);
    assert.equal(seuilAEnvoyer(700, 800, [80]), null);
    assert.equal(seuilAEnvoyer(799.9, 800, [80]), null);
    assert.equal(seuilAEnvoyer(800, 800, [80]), 100);
    assert.equal(seuilAEnvoyer(950, 800, [80, 100]), null);
    assert.equal(seuilAEnvoyer(6500, 800, []), null, "une faute de frappe brûle les messages de la paire");
    assert.equal(seuilAEnvoyer(1200, 800, []), 100);
    assert.equal(seuilAEnvoyer(900, 800, []), 100, "une paire déjà au-delà de 100 % ne reçoit que le second");
    assert.equal(seuilAEnvoyer(650, 800, [100]), null, "80 % annoncé après 100 %");
  });

  await test("sans kilométrage ou sans durée de vie, aucun verdict", () => {
    for (const [k, m] of [[0, 800], [null, 800], [500, null], [500, 0], ["x", 800], [undefined, undefined]]) assert.equal(seuilAEnvoyer(k, m, []), null);
  });

  await test("la vie entière d'une paire : exactement deux e-mails", async () => {
    const t = monde(0); envois = []; statut = 200;
    for (let km = 10; km <= 1200; km += 10) { t.shoes[0].current_km = km; await passe(t); await passe(t); }
    assert.deepEqual(envois.map((e) => e.subject), ["Tes Brooks Ghost 16 ont 640 km", "Tes Brooks Ghost 16 ont atteint 800 km"]);
    assert.deepEqual(envois[0].to, ["coureur@exemple.fr"]);
    assert.equal(t.notifications.filter((n) => n.type === TYPE_USURE).length, 2);
    // Compteur corrigé à la baisse puis remonté : rien ne repart.
    for (const km of [300, 650, 810]) { t.shoes[0].current_km = km; await passe(t); }
    assert.equal(envois.length, 2);
  });

  await test("sans accord, sans adresse, paire retirée ou d'un autre coureur : rien ne part", async () => {
    envois = [];
    await passe(monde(700, { notif_coach: false })); await passe(monde(700, { notif_coach: null })); const sans = monde(700); sans.comptes = []; await passe(sans);
    const retiree = monde(700); retiree.shoes[0].is_active = false; await passe(retiree);
    const autre = monde(700); autre.comptes.push({ id: "v", email: "v@exemple.fr" }); autre.profiles.push({ id: "v", notif_coach: true }); await passe(autre, "v");
    assert.equal(envois.length, 0);
  });

  await test("un envoi refusé n'est pas compté : il repart à la séance suivante", async () => {
    const t = monde(700); envois = []; statut = 500;
    assert.equal((await passe(t)).sent, false);
    assert.equal(t.notifications.length, 0, "la réservation d'un envoi raté est restée");
    statut = 200; assert.equal((await passe(t)).sent, true);
    assert.equal(envois.length, 1);
  });

  await test("quatre demandes simultanées : un seul e-mail", async () => {
    const t = monde(700); envois = [];
    await Promise.all([passe(t), passe(t), passe(t), passe(t)]);
    assert.equal(envois.length, 1);
  });

  await test("deux paires : chacune ses messages", async () => {
    const t = monde(700); envois = []; t.shoes.push({ ...t.shoes[0], id: "q", model: "Autre" });
    await passe(t); await passe(t, "u", "q");
    assert.deepEqual(envois.map((e) => e.subject), ["Tes Brooks Ghost 16 ont 700 km", "Tes Brooks Autre ont 700 km"]);
  });

  await test("réponse perdue : l'e-mail est peut-être parti, il n'est pas renvoyé", async () => {
    const t = monde(700); envois = []; statut = 0;
    await passe(t); statut = 200; await passe(t);
    assert.equal(envois.length, 1);
  });

  await test("la base en panne : rien ne part, rien ne lève", async () => {
    envois = [];
    for (const panne of ["profiles:select", "shoes:select", "notifications:select", "notifications:insert", "auth"]) {
      const r = await passe(monde(700), "u", "p", panne);
      assert.equal(r.sent, false); assert.match(r.skipped ?? "", /illisible|non réservé/, `${panne} : erreur non lue`);
    }
    statut = 500; const r = await passe(monde(700), "u", "p", "notifications:delete"); statut = 200;
    assert.match(r.skipped ?? "", /réservation non retirée/);
    assert.equal(envois.length, 0);
  });

  await test("le nom de la paire ne transporte ni lien ni long message", () => {
    assert.equal(nomPropre("Brooks", "Ghost 16"), "Brooks Ghost 16");
    assert.equal(nomPropre("Hoka", "Clifton 9.5"), "Hoka Clifton 9.5");
    assert.ok(!/exemple\.com|:\/\/|@|\n/.test(nomPropre("Va sur\nhttps://exemple.com", "a@exemple.com")));
    assert.ok(nomPropre("x".repeat(500), "").length <= 60);
  });

  await test("le message : logo, chiffres du Garage, 5 langues, nom échappé", () => {
    for (const lang of ["fr", "en", "de", "es", "pt"] as const) for (const seuil of [80, 100] as const) {
      const m = construireEmailUsure({ lang, nom: "Brooks <b>16</b>", km: seuil === 80 ? 652.4 : 812, maxKm: 800, seuil, appUrl: "https://pacevo.fr" });
      assert.ok(m.html.includes("https://pacevo.fr/icon.png"), "plus de logo");
      assert.ok(m.html.includes("/dashboard/profile?onglet=garage") && m.text.includes("?onglet=garage"));
      assert.ok(!m.html.includes("<b>16</b>") && m.html.includes("&lt;b&gt;16"), "le nom de la paire n'est pas échappé");
      for (const x of seuil === 80 ? ["652", "800", "148"] : ["812", "800"]) assert.ok(m.text.includes(x), `${lang} ${seuil} : ${x} absent`);
      assert.ok(!/[—–]|undefined|NaN/.test(m.subject + m.text), `${lang} ${seuil} : tiret long ou valeur vide`);
    }
    const presque = construireEmailUsure({ lang: "fr", nom: "X", km: 799.6, maxKm: 800, seuil: 80, appUrl: "https://pacevo.fr" });
    assert.ok(presque.text.includes("799 km") && !presque.text.includes("environ 0 km"));
  });

  await test("les deux endroits qui écrivent le kilométrage déclenchent le contrôle, après l'écriture", () => {
    const f = code("src/app/api/feedback/route.ts");
    const i = f.indexOf("after(() => prevenirUsure(admin, usure))");
    assert.ok(i > f.indexOf("update({ current_km: nouveau })") && i > 0, "le ressenti ne prévient plus");
    const p = code("src/components/profile/ProfileSettings.tsx");
    const maj = p.slice(p.indexOf("async function majKm"), p.indexOf("async function addShoe"));
    assert.ok(maj.indexOf('fetch("/api/chaussures/usure"') > maj.indexOf("if (error)"), "la saisie au Garage ne prévient plus");
    const r = code("src/app/api/chaussures/usure/route.ts");
    assert.ok(r.indexOf("status: 401") > 0 && r.indexOf("status: 401") < r.indexOf("await prevenirUsure("), "la route est ouverte à tous");
    assert.ok(/prevenirUsure\(admin, \{ userId: user\.id,/.test(r));
    assert.ok(r.indexOf("await autoriserPartage(") > 0 && r.indexOf("await autoriserPartage(") < r.indexOf("await prevenirUsure("), "plus de limite de débit");
  });

  globalThis.fetch = vraiFetch;
  console.log(`\n${passed} test(s) de l'usure des chaussures passé(s), ${fails.length} échec(s)`);
  if (fails.length) { for (const f of fails) console.log(`  ✗ ${f}`); process.exit(1); }
}
void tout();
