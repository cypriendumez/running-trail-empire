/**
 * LES ÉCRANS DE L'ÉDITEUR NE LISENT QUE LES COUREURS DONT L'ACCORD SANTÉ EST EN VIGUEUR (01/01/2027).
 *
 * Les deux routes et la page « Espace coach » sont EXÉCUTÉES, avec une base et un intervals.icu factices : chaque
 * lecture est comptée, avec les comptes qu'elle vise.
 *
 *   npx tsx tests/admin-ecrans-accord.test.ts
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { champsConsentement } from "../src/lib/auth/consentement";
import { estBruitDeDev } from "../src/lib/admin/bugs";
import { _figerJourCoupure } from "../src/lib/intervals/auth";

_figerJourCoupure("2026-12-30"); // clé de démonstration « cle » : refusée depuis le 31/12/2026
(globalThis as { React?: unknown }).React = React;
for (const k of ["NEXT_PUBLIC_SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY", "NEXT_PUBLIC_SUPABASE_ANON_KEY"]) delete process.env[k];
process.exitCode = 1; // remis à 0 par le résumé : un arrêt en route ne passe pas pour un succès

let passed = 0; const fails: string[] = [];
async function test(nom: string, fn: () => void | Promise<void>) {
  try { await fn(); passed++; console.log("  ✓ " + nom); }
  catch (e) { fails.push(nom); console.log("  ✗ " + nom + "\n      " + (e as Error).message); }
}
const code = (f: string) => readFileSync(f, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").split("\n").map((l) => l.replace(/(^|[^:])\/\/.*$/, "$1")).join("\n");

const JOUR = new Date(Date.now() - 864e5).toISOString().slice(0, 10);
const OUI = { data: { user: { app_metadata: champsConsentement("ecran") } }, error: null }, NON = { data: { user: { app_metadata: {} } }, error: null };
const ANCIEN = { data: { user: { app_metadata: { ...champsConsentement("ecran"), consentement_version: "2026-10-11" } } }, error: null };
const PANNE = { data: { user: null }, error: { message: 'panne sur "72,5"', status: 500 } }; // 72,5 : un poids, qui ne doit jamais atteindre le journal

const tousJournaux: string[] = [];
let comptes: Record<string, unknown> = {}, lus: { table: string; ids: string[] | null }[] = [], journal: { message: string; url?: string }[] = [], appels = 0, panneTable = "", lectures: string[] = [], compteSeul = false, listeSeule = false;
/** Les données d'Ada (accord) et de Bob : la base factice les rend TOUTES si la lecture ne vise personne. */
let TOUS = ["ada", "bob"], pannePour = ""; // pannePour : seule la tranche qui contient ce compte est en panne
/** Au-delà de 1000 : PostgREST ne rend pas plus de lignes, un comptage si. */
const SEANCES: Record<string, number> = { ada: 1234, bob: 77 };
const donnees: Record<string, (id: string) => object> = {
  profiles: (id) => ({ id, full_name: id, email: `${id}@exemple.test`, league: "bronze", discipline_score: 0, weight_kg: 61, intervals_athlete_id: "i1", intervals_api_key: "cle" }),
  workouts: (id) => ({ user_id: id, title: `Sortie ${id}`, type: "Footing", sport: "Run", date: JOUR, distance_km: 10, tss: 50 }),
  sleep_data: (id) => ({ user_id: id, sleep_score: 40, date: JOUR }),
  race_objective: (id) => ({ user_id: id, data: { raceDate: new Date(Date.now() + 7 * 864e5).toLocaleDateString("sv-SE") }, created_at: JOUR }),
  client_message: (id) => ({ user_id: id }),
  notifications: () => ({ type: "client_message", data: { body: "Bonjour coach" }, created_at: JOUR }),
  hrv_data: (id) => ({ user_id: id, date: JOUR, rmssd: 62, sdnn: null }),
};
const base = { auth: { getUser: async () => ({ data: { user: { id: "editeur", email: "editeur@exemple.test" } } }), admin: { getUserById: async (id: string) => comptes[id] ?? NON } }, from: (nom: string) => {
  let table = nom; // une notification se compte sous son type
  let ids: string[] | null = null, unique = false, stricte = false, compte = false, colonnes = ""; const filtres: string[] = [];
  const rendre = () => {
    if (table === "error_logs") return { data: [], error: null };
    lus.push({ table, ids }); lectures.push([nom, colonnes, ...filtres].join(" | "));
    if (table === panneTable && (!pannePour || ids?.includes(pannePour)) && (compte ? !listeSeule : !compteSeul)) return { data: null, error: { message: compte ? "" : 'panne sur "72,5"', code: "XX000" }, count: null, status: 503 };
    if (compte && table === "workouts") return { data: null, error: null, count: (ids ?? TOUS).reduce((n, id) => n + (SEANCES[id] ?? 0), 0) };
    const l = donnees[table] ? (ids ?? TOUS).map(donnees[table]) : [];
    if (nom === "profiles") l.forEach((x) => { for (const k of Object.keys(x)) if (!colonnes.split(/,\s*/).includes(k)) delete (x as Record<string, unknown>)[k]; });
    if (stricte && !l.length) return { data: null, error: { code: "PGRST116", message: "no rows" }, status: 406 };
    return { data: unique ? l[0] ?? null : l, error: null, count: 0 };
  };
  const p: unknown = new Proxy({}, { get: (_, m) => m === "then" ? (f: (r: unknown) => unknown) => Promise.resolve(rendre()).then(f) : (...a: unknown[]) => {
    if (m === "eq" || m === "in") filtres.push(`${String(a[0])}=${String(a[1])}`);
    if (m === "in" && a[0] === "user_id") ids = a[1] as string[];
    if (m === "eq" && (a[0] === "user_id" || a[0] === "id")) ids = [String(a[1])];
    if (m === "eq" && a[0] === "type") table = String(a[1]);
    if (m === "select") { colonnes = String(a[0] ?? ""); const o = a[1] as { head?: boolean; count?: string } | undefined; compte = !!o?.head && o.count === "exact"; }
    if (m === "single" || m === "maybeSingle") { unique = true; stricte = m === "single"; }
    if (m === "insert" && table === "error_logs") { journal.push(a[0] as never); tousJournaux.push(JSON.stringify(a[0])); }
    return p;
  } });
  return p;
} };
const poser = (module: string, exports: object) => { const c = require.resolve(module); require.cache[c] = { id: c, filename: c, loaded: true, exports } as never; };
poser("../src/lib/supabase/server", { createClient: async () => base });
poser("../src/lib/supabase/admin", { createAdminClient: () => base });
poser("../src/lib/moderation/filePhotos", { lirePhotosAControler: async () => ({ ok: true, photos: [], total: 0 }) }); // la file des photos a ses propres tests (photos-controle)
poser("../src/lib/admin/acces", { estAdmin: () => true, appareilRefuse: async () => false, gardeAdmin: async () => ({ id: "editeur", email: "editeur@exemple.test" }) });

/** Tous les éléments d'un arbre React déjà rendu, pour lire leurs props et déclencher leurs gestes. */
type Elt = React.ReactElement<Record<string, unknown> & { children?: React.ReactNode }>;
const elements = (n: React.ReactNode): Elt[] => React.Children.toArray(n).flatMap((x) => React.isValidElement(x) ? [x as Elt, ...elements((x as Elt).props.children)] : []);
const SANTE = ["workouts", "race_objective", "sleep_data", "hrv_data", "performance_baselines"];
const raz = (c: Record<string, unknown>, t = "") => { comptes = c; lus = []; journal = []; appels = 0; panneTable = t; lectures = []; };

void (async () => {
  const { LECTURE_SANS_ACCORD, LECTURE_ILLISIBLE, lireParComptes } = require("../src/lib/admin/lectureSante") as typeof import("../src/lib/admin/lectureSante");
  const { lireFil, EtatFil, envoyerMessage, ConversationClient } = require("../src/components/admin/ConversationClient") as typeof import("../src/components/admin/ConversationClient");
  const { CoachPanel, DonneesCoureur } = require("../src/components/admin/CoachPanel") as typeof import("../src/components/admin/CoachPanel");
  const vrai = globalThis.fetch, erreur = console.error;
  const appeler = async (route: string, c: unknown, panneDe = "") => {
    raz({ ada: c }, panneDe);
    globalThis.fetch = (async () => { appels++; return new Response("[]", { status: 200 }); }) as never; console.error = () => {};
    try {
      const { POST } = require(`../src/app/api/admin/${route}/route`) as { POST: (r: Request) => Promise<Response> };
      const r = await POST(new Request(`http://localhost/api/admin/${route}`, { method: "POST", body: JSON.stringify({ user_id: "ada", date: JOUR }) }));
      return { statut: r.status, j: await r.json() as Record<string, unknown> };
    } finally { globalThis.fetch = vrai; console.error = erreur; }
  };

  console.log("\nLES DEUX ROUTES");
  await test("avec accord, la fiche et la séance se lisent comme avant", async () => {
    const f = await appeler("client-detail", OUI);
    assert.equal(f.statut, 200); assert.equal((f.j.workouts as unknown[]).length, 1); assert.equal((f.j.sleep as unknown[]).length, 1);
    const s = await appeler("activity-detail", OUI);
    assert.ok(s.statut === 404 && appels > 0, `aucune activité dans l'intervals.icu factice, mais il est interrogé (${s.statut})`);
  });
  for (const route of ["client-detail", "activity-detail"]) {
    await test(`${route} : sans accord en vigueur, rien n'est lu, ni en base ni chez intervals.icu`, async () => {
      for (const c of [NON, ANCIEN]) {
        const r = await appeler(route, c);
        assert.deepEqual([r.statut, r.j, lus, appels, journal.length], [409, { sansAccord: true, error: LECTURE_SANS_ACCORD }, [], 0, 0]);
      }
    });
    await test(`${route} : accord illisible, rien n'est lu et la panne est journalisée`, async () => {
      const r = await appeler(route, PANNE);
      assert.deepEqual([r.statut, r.j.error, lus, appels, journal.length], [503, LECTURE_ILLISIBLE, [], 0, 1]);
      assert.equal(journal[0].url, `/api/admin/${route}`);
    });
  }

  console.log("\nUNE LECTURE EN PANNE N'EST PAS « RIEN »");
  const fiche = async (panneDe = "") => {
    const { statut, j } = await appeler("client-detail", OUI, panneDe);
    return { statut, j, h: renderToStaticMarkup(React.createElement(DonneesCoureur, { detail: j as never, userId: "ada" })) };
  };
  await test("fiche : sans panne, rien n'est annoncé illisible et rien n'est journalisé", async () => {
    const { j, h } = await fiche(); assert.deepEqual([j.pannes, journal.length], [[], 0]);
    assert.ok(h.includes("Sortie ada") && h.includes("(1)") && !/illisible/i.test(h) && !h.includes('role="alert"'));
  });
  await test("fiche : chaque partie en panne est nommée à l'écran et journalisée, jamais « aucune séance » ni « non synchronisé »", async () => {
    for (const [table, partie, nom] of [["profiles", "profile", "profil"], ["workouts", "workouts", "séances"], ["hrv_data", "hrv", "VFC"], ["sleep_data", "sleep", "sommeil"], ["performance_baselines", "baseline", "FC et FTP de référence"], ["training_plans", "plan", "objectif"]]) {
      const { statut, j, h } = await fiche(table);
      assert.deepEqual([statut, j.pannes], [200, [partie]], table); assert.ok(h.includes(`Illisible pour le moment : ${nom}.`) && h.includes('role="alert"'), table);
      const ligne = journal.find((l) => l.message.startsWith(`Fiche incomplète (${partie})`)); assert.ok(ligne, table); assert.equal(ligne.url, "/api/admin/client-detail"); assert.equal(estBruitDeDev(ligne as never), false);
      if (partie === "workouts") assert.ok(h.includes("Séances illisibles pour le moment.") && h.includes("(—)") && !h.includes("Aucune séance") && !h.includes("(0)"));
      if (partie === "hrv") assert.ok(h.includes(">illisible<") && !h.includes("non synchronisée"));
      if (partie === "sleep") assert.ok(h.includes(">illisible<") && !h.includes("non synchronisé<"));
    }
  });
  const conversation = async (panneDe = "") => {
    raz({}, panneDe); console.error = () => {};
    try { const { GET } = require("../src/app/api/admin/conversation/route") as { GET: (r: Request) => Promise<Response> }; const r = await GET(new Request("http://localhost/api/admin/conversation?user_id=ada")); return { statut: r.status, j: await r.json() as Record<string, unknown> }; }
    finally { console.error = erreur; }
  };
  await test("conversation : la route ne rend jamais un fil vide à la place d'un fil illisible", async () => {
    const ok = await conversation(); assert.deepEqual([ok.statut, ok.j.ok, (ok.j.messages as { texte: string }[]).map((m) => m.texte), journal.length], [200, true, ["Bonjour coach"], 0]);
    const ko = await conversation("notifications"); assert.deepEqual([ko.statut, ko.j.ok, "messages" in ko.j, journal.length], [503, false, false, 1]);
    assert.equal(journal[0].url, "/api/admin/conversation"); assert.match(journal[0].message, /^Conversation illisible : /); assert.equal(estBruitDeDev(journal[0] as never), false);
  });
  await test("conversation : à l'écran, panne, fil vide et chargement ne se confondent pas", async () => {
    const lire = async (rep: () => Response) => { globalThis.fetch = (async () => rep()) as never; try { return await lireFil("ada"); } finally { globalThis.fetch = vrai; } };
    assert.deepEqual(await lire(() => Response.json({ ok: true, messages: [] })), []);
    for (const rep of [() => Response.json({ ok: false }, { status: 503 }), () => Response.json({ ok: true, messages: [] }, { status: 500 }), () => Response.json({ ok: true }), () => new Response("<html>"), () => { throw new Error("réseau"); }]) assert.equal(await lire(rep), "panne");
    const h = (msgs: [] | "panne" | null) => renderToStaticMarkup(React.createElement(EtatFil, { msgs }));
    assert.ok(h("panne").includes("Conversation illisible") && h("panne").includes('role="alert"') && !h("panne").includes("Aucun message")); assert.ok(h([]).includes("Aucun message")); assert.ok(h(null).includes("Chargement"));
    const c = code("src/components/admin/ConversationClient.tsx"); assert.match(c, /<EtatFil msgs=\{msgs\} \/>/);
    assert.match(c, /const n = \+\+lecture\.current, fil = await lireFil\(userId\); if \(n === lecture\.current\) setMsgs\(fil\);/); assert.match(c, /if \(!courriel\.envoi \|\| msgs === null\) charger\(\);[^}]*\}, \[courriel\.envoi\]\)/);
    const poses = code("src/components/admin/AdminDashboard.tsx").match(/<ConversationClient\b.*\/>/g) ?? []; assert.equal(poses.length, 1);
assert.match(poses[0], /key=\{selected\.id\} userId=\{selected\.id\}/, "sans clé, le fil tardif d'un autre coureur resterait sous ce nom");
  });
  await test("conversation : l'issue d'un envoi revient au coureur à qui on écrit, et un échec garde le texte", async () => {
    const { majCourriel, COURRIEL_VIDE } = require("../src/components/admin/EmailCoureur") as typeof import("../src/components/admin/EmailCoureur");
    const envoi = async (rep: () => Response, c = { ...COURRIEL_VIDE, texte: " Pour Ada " }) => {
      const bob = { ...COURRIEL_VIDE, texte: "Pour Bob" }; let tous: Record<string, typeof COURRIEL_VIDE> = { ada: c, bob }; const recu: unknown[] = [];
      globalThis.fetch = (async (u: string, o: RequestInit) => { recu.push(u, JSON.parse(String(o.body)), tous.ada.envoi); return rep(); }) as never;
      try { await envoyerMessage("ada", tous.ada, (x) => { tous = majCourriel(tous, "ada", x); }); } finally { globalThis.fetch = vrai; }
      assert.equal(tous.bob, bob); return { ada: tous.ada, recu };
    };
    const ok = await envoi(() => Response.json({ ok: true })); assert.deepEqual(ok, { ada: COURRIEL_VIDE, recu: ["/api/admin/reply-message", { user_id: "ada", body: "Pour Ada", attachments: [] }, true] });
    for (const [rep, dit] of [[() => Response.json({ error: "x" }, { status: 500 }), "a échoué"], [() => { throw new Error("réseau"); }, "Connexion impossible"]] as const) {
      const { ada } = await envoi(rep); assert.deepEqual([ada.texte, ada.envoi], [" Pour Ada ", false]);
      const h = renderToStaticMarkup(React.createElement(ConversationClient, { userId: "ada", nom: "Ada", courriel: ada, maj: () => {} })); assert.ok(h.includes(dit) && h.includes("Pour Ada"), "l'échec ou le texte ne s'affiche pas");
    }
    assert.deepEqual((await envoi(() => Response.json({}), { ...COURRIEL_VIDE, texte: "a", envoi: true })).recu, [], "un envoi en cours ne repart pas");
    const pendant = renderToStaticMarkup(React.createElement(ConversationClient, { userId: "ada", nom: "Ada", courriel: { ...COURRIEL_VIDE, texte: "a", envoi: true }, maj: () => {} })); assert.match(pendant, /<textarea[^>]* disabled=""/); assert.match(pendant, /<button[^>]* disabled=""/);
    assert.ok(code("src/components/admin/ConversationClient.tsx").includes("value={courriel.texte} disabled={courriel.envoi} onChange={(e) => maj({ texte: e.target.value.slice(0, 2000), erreur: null })}"));
    const d = code("src/components/admin/AdminDashboard.tsx"); assert.ok(d.includes("courriel={messages[selected.id] ?? COURRIEL_VIDE} maj={(champs) => setMessages((tous) => majCourriel(tous, selected.id, champs))} />"));
    assert.match(d, /^      <EchecsCourriel quoi="Message" courriels=\{messages\} users=\{users\} \/>$/m, "l'échec se dit sous tous les onglets");
    assert.equal((code("src/components/admin/ConversationClient.tsx").match(/useState/g) ?? []).length, 2, "le message en cours vit au-dessus de la fiche (import compris)");
  });
  await test("messagerie : un message parti ne revient pas comme brouillon, même si la page a été quittée pendant l'envoi", async () => {
    const { envoyerReponse, SAISIE_VIDE } = require("../src/components/admin/AdminMessages") as typeof import("../src/components/admin/AdminMessages");
    const g = globalThis as { localStorage?: unknown }, rien = () => {};
    for (const [rep, reste] of [[{ ok: true }, ["bob"]], [{ error: "refusé" }, ["ada", "bob"]]] as const) {
      const m = new Map(["ada", "bob"].map((id) => [`rte:draft:coach:${id}`, "x"])); g.localStorage = { setItem: (k: string, v: string) => m.set(k, v), removeItem: (k: string) => m.delete(k) }; globalThis.fetch = (async () => Response.json(rep)) as never;
      try { await envoyerReponse({ userId: "ada", name: "Ada" }, { ...SAISIE_VIDE, texte: "x" }, rien, rien, { success: rien, error: rien }); } finally { globalThis.fetch = vrai; delete g.localStorage; } // `maj` sans effet : composant démonté
      assert.deepEqual([...m.keys()], reste.map((id) => `rte:draft:coach:${id}`));
    }
  });
  await test("messagerie : chaque brouillon gardé par le navigateur est lu et rangé sous son coureur", () => {
    const { lireBrouillon, garderBrouillons, SAISIE_VIDE } = require("../src/components/admin/AdminMessages") as typeof import("../src/components/admin/AdminMessages");
    const S = (texte: string) => ({ ...SAISIE_VIDE, texte }), cle = (id: string) => `rte:draft:coach:${id}`, m = new Map([[cle("ada"), "Pour Ada"], [cle("bob"), "Écrit dans un autre onglet"]]), g = globalThis as { localStorage?: unknown };
    g.localStorage = { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => m.set(k, v), removeItem: (k: string) => m.delete(k) };
    try {
      assert.deepEqual(["ada", "bob", "eve"].map(lireBrouillon), ["Pour Ada", "Écrit dans un autre onglet", ""]);
      garderBrouillons({}, { ada: S(""), bob: S("") }); assert.equal(m.size, 2, "ouvrir un fil n'efface rien");
      garderBrouillons({ ada: S("Pour Ada"), bob: S("") }, { ada: S("Pour Ada !"), bob: S("") }); assert.deepEqual([...m.values()], ["Pour Ada !", "Écrit dans un autre onglet"]);
      garderBrouillons({ ada: S("Pour Ada !") }, { ada: S("") }); assert.deepEqual([...m.keys()], [cle("bob")]);
    } finally { delete g.localStorage; }
    const c = code("src/components/admin/AdminMessages.tsx"); assert.match(c, /const texte = lireBrouillon\(userId\);\s*setSaisies\(\(toutes\) => toutes\[userId\] \? toutes : majSaisie\(toutes, userId, \(\) => \(\{ texte \}\)\)\);/);
    assert.match(c, /garderBrouillons\(gardees\.current, saisies\); gardees\.current = saisies; \}, \[saisies\]\)/); assert.equal((c.match(/localStorage/g) ?? []).length, 3); assert.match(c, /setSel\(userId\);\s*ouvrirSaisie\(userId\);/); assert.match(c, /if \(sel\) \{\s*ouvrirSaisie\(sel\);/);
  });
  await test("e-mail : le brouillon et l'issue d'un envoi restent avec le coureur à qui on écrit", async () => {
    const { EmailCoureur, EchecsCourriel, envoyerCourriel, majCourriel, COURRIEL_VIDE } = require("../src/components/admin/EmailCoureur") as typeof import("../src/components/admin/EmailCoureur");
    const users = ["ada", "bob"].map((id) => ({ id, full_name: id, email: `${id}@exemple.test` })), attente = globalThis.setTimeout;
    const envoi = async (rep: () => Response) => {
      let tous = majCourriel(majCourriel({}, "ada", { sujet: "Bonjour", texte: "Pour Ada" }), "bob", { texte: "Pour Bob" }); const recu: unknown[] = [], pendant: boolean[] = [];
      globalThis.fetch = (async (u: string, o: RequestInit) => { recu.push([u, o.method, JSON.parse(String(o.body))]); pendant.push(tous.ada.envoi); return rep(); }) as never; globalThis.setTimeout = (() => 0) as never;
      try { await envoyerCourriel("ada@exemple.test", tous.ada, (c) => { tous = majCourriel(tous, "ada", c); }); } finally { globalThis.fetch = vrai; globalThis.setTimeout = attente; }
      assert.deepEqual([recu, pendant], [[["/api/admin/send-email", "POST", { to: "ada@exemple.test", subject: "Bonjour", body: "Pour Ada" }]], [true]]);
      assert.deepEqual(tous.bob, { ...COURRIEL_VIDE, texte: "Pour Bob" }, "l'envoi à Ada a touché le brouillon de Bob"); return tous;
    };
    const ecran = (courriel: typeof COURRIEL_VIDE) => renderToStaticMarkup(React.createElement(EmailCoureur, { email: "ada@exemple.test", courriel, maj: () => {} }));
    const alerte = (courriels: Record<string, typeof COURRIEL_VIDE>) => renderToStaticMarkup(React.createElement(EchecsCourriel, { quoi: "E-mail", courriels, users }));
    const ok = await envoi(() => Response.json({ ok: true })); assert.deepEqual(ok.ada, { ...COURRIEL_VIDE, parti: true });
    assert.ok(ecran(ok.ada).includes("Email envoyé avec succès")); assert.equal(alerte(ok), "");
    for (const rep of [() => Response.json({ error: "refusé" }, { status: 502 }), () => { throw new Error("refusé"); }]) {
      const ko = await envoi(rep); assert.deepEqual(ko.ada, { ...COURRIEL_VIDE, sujet: "Bonjour", texte: "Pour Ada", erreur: "refusé" });
      const h = ecran(ko.ada); assert.ok(h.includes("refusé") && h.includes("Pour Ada") && !h.includes("succès"));
      assert.match(alerte(ko), /role="alert".*E-mail non envoyé à ada\./);
    }
    let deux = 0; globalThis.fetch = (async () => { deux++; return Response.json({ ok: true }); }) as never;
    try { await envoyerCourriel("ada@exemple.test", { ...COURRIEL_VIDE, sujet: "a", texte: "b", envoi: true }, () => {}); } finally { globalThis.fetch = vrai; }
    assert.equal(deux, 0, "un envoi en cours ne repart pas une seconde fois");
    // Ce que le rendu statique ne montre pas : les brouillons sont tenus au-dessus des onglets, et rangés sous le coureur ouvert.
    // Les vrais champs : ce qu'ils montrent, ce que la frappe et le clic déclenchent, et leur blocage pendant l'envoi.
    const poser2 = (envoi: boolean) => { const dits: unknown[] = [], e = elements(EmailCoureur({ email: "ada@exemple.test", courriel: { ...COURRIEL_VIDE, sujet: "S", texte: "T", envoi }, maj: (x) => { dits.push(x); } })); return { dits, champs: ["input", "textarea", "button"].map((t) => e.find((x) => x.type === t)!.props) }; };
    const { dits, champs: [sujet, texte, bouton] } = poser2(false); assert.deepEqual([sujet.value, texte.value, sujet.disabled, texte.disabled, bouton.disabled], ["S", "T", false, false, false]);
    (sujet.onChange as (e: unknown) => void)({ target: { value: "s2" } }); (texte.onChange as (e: unknown) => void)({ target: { value: "t2" } }); assert.deepEqual(dits, [{ sujet: "s2", erreur: null }, { texte: "t2", erreur: null }]);
    const partis: unknown[] = []; globalThis.fetch = (async (_: string, o: RequestInit) => { partis.push(JSON.parse(String(o.body))); return Response.json({}, { status: 500 }); }) as never;
    try { await (bouton.onClick as () => Promise<void>)(); } finally { globalThis.fetch = vrai; } assert.deepEqual(partis, [{ to: "ada@exemple.test", subject: "S", body: "T" }]);
    assert.deepEqual(poser2(true).champs.map((x) => x.disabled), [true, true, true], "un texte tapé pendant l'envoi serait effacé à la réussite");
    const d = code("src/components/admin/AdminDashboard.tsx");
    assert.deepEqual(d.match(/<EmailCoureur\b.*\/>/g), ["<EmailCoureur key={selected.id} email={selected.email} courriel={courriels[selected.id] ?? COURRIEL_VIDE} maj={(champs) => setCourriels((tous) => majCourriel(tous, selected.id, champs))} />"]);
    assert.match(d, /^      <EchecsCourriel quoi="E-mail" courriels=\{courriels\} users=\{users\} \/>$/m, "l'échec se dit sous tous les onglets");
    assert.doesNotMatch(code("src/components/admin/EmailCoureur.tsx"), /useState/, "un brouillon gardé dans la fiche se perd au changement d'onglet");
  });
  await test("messagerie : une pièce jointe ou un envoi terminés en retard restent avec leur coureur", async () => {
    const { joindreFichier, envoyerReponse, majSaisie, SAISIE_VIDE } = require("../src/components/admin/AdminMessages") as typeof import("../src/components/admin/AdminMessages");
    const P = (name: string) => ({ url: `/p/${name}`, name, type: "image/png" }), bob = { ...SAISIE_VIDE, texte: "Pour Bob", pieces: [P("bob")] };
    let toutes: Record<string, typeof SAISIE_VIDE> = {}, recu: unknown[] = [], pendant: unknown[] = [], dits: string[][] = [], fil: { body: string; attachments: unknown[] }[] = [];
    const ada = { userId: "ada", name: "Ada" }, dire = { success: (t: string) => { dits.push(["ok", t]); }, error: (t: string) => { dits.push(["ko", t]); } };
    const agir = async (rep: () => Response, faire: (maj: Parameters<typeof joindreFichier>[2]) => Promise<void>) => {
      dits = []; fil = []; toutes = { ada: { ...SAISIE_VIDE, texte: "Pour Ada", pieces: [P("un")] }, bob }; recu = []; pendant = [];
      globalThis.fetch = (async (u: string, o: RequestInit) => { recu.push(u, typeof o.body === "string" ? JSON.parse(o.body) : (o.body as FormData).has("file")); pendant.push(toutes.ada.charge, toutes.ada.envoi); return rep(); }) as never;
      try { return await faire((ch) => { toutes = majSaisie(toutes, "ada", ch); }); } finally { globalThis.fetch = vrai; assert.equal(toutes.bob, bob, "la réponse à Bob a changé"); }
    };
    const joindre = (rep: () => Response) => agir(rep, (maj) => joindreFichier(new File(["x"], "deux"), ada, maj, dire)), envoyer = (rep: () => Response) => agir(rep, (maj) => envoyerReponse(ada, toutes.ada, maj, (x) => { fil.push(x); }, dire));
    await joindre(() => Response.json({ ok: true, ...P("deux") })); assert.deepEqual(dits, []); assert.deepEqual([recu, pendant], [["/api/upload", true], [true, false]]);
    assert.deepEqual(toutes.ada, { ...SAISIE_VIDE, texte: "Pour Ada", pieces: [P("un"), P("deux")] });
    await envoyer(() => Response.json({ ok: true })); assert.deepEqual([dits, fil.map((x) => [x.body, x.attachments])], [[["ok", "Réponse envoyée à Ada ✅"]], [["Pour Ada", [P("un")]]]]); assert.deepEqual(toutes.ada, SAISIE_VIDE);
    assert.deepEqual([recu, pendant], [["/api/admin/reply-message", { user_id: "ada", body: "Pour Ada", attachments: [P("un")] }], [false, true]]);
    for (const [faire, pour] of [[joindre, "(fichier pour Ada)"], [envoyer, "(réponse à Ada)"]] as const) for (const [rep, dit] of [[() => Response.json({ error: "refusé" }, { status: 500 }), "refusé"], [() => { throw new Error("réseau"); }, "impossible"]] as const) {
      await faire(rep); const [[genre, texte], ...reste] = dits as string[][]; assert.equal(reste.length, 0); assert.ok(genre === "ko" && texte.includes(dit) && texte.endsWith(pour), "l'échec nomme son destinataire"); assert.equal(fil.length, 0, "une réponse non partie ne s'ajoute pas au fil");
      assert.deepEqual(toutes.ada, { ...SAISIE_VIDE, texte: "Pour Ada", pieces: [P("un")] }, "un échec garde la réponse");
    }
    const m = code("src/components/admin/AdminMessages.tsx"); // le coureur visé se fige au clic, jamais à la réponse
    assert.ok(m.includes("await joindreFichier(f, current, majPour(current.userId), toast);") && m.includes("const { userId } = current;\n    await envoyerReponse(current, saisie, majPour(userId), (m) => setConvs((cs) => cs.map((c) => c.userId === userId ? { ...c, msgs: [...c.msgs, m], lastTs: m.ts } : c)), toast);"));
    assert.match(m, /const saisie = \(sel && saisies\[sel\]\) \|\| SAISIE_VIDE;/); assert.match(m, /setSaisies\(\(toutes\) => majSaisie\(toutes, userId, changer\)\)/);
    assert.match(m, /toutes\[userId\] \? toutes : majSaisie/, "rouvrir un fil ne doit pas effacer ses pièces jointes"); assert.match(m, /saisie\.pieces\.length === 0\) \|\| occupe\) return;/); assert.match(m, /const occupe = saisie\.charge \|\| saisie\.envoi;/);
    for (const l of ["<textarea key={current.userId} value={saisie.texte} disabled={saisie.envoi} onChange={(e) => { const texte = e.target.value; majPour(current.userId)(() => ({ texte })); }}", "<button disabled={saisie.envoi} onClick={() => majPour(current.userId)((s) => ({ pieces: s.pieces.filter((_, j) => j !== i) }))}", "onChange={onFile}", "onClick={send} disabled={occupe ||"]) assert.ok(m.includes(l), `geste à revoir : ${l}`);
    assert.equal((m.match(/majPour\(/g) ?? []).length, 4, "un geste de plus sur une saisie se décide ici");
    assert.equal((m.match(/useState/g) ?? []).length, 6, "un état de saisie commun à tous les fils se décide ici (import compris)");
  });
  await test("l'espace coach affiche la fiche par ce composant", () => assert.match(code("src/components/admin/CoachPanel.tsx"), /detail && <DonneesCoureur detail=\{detail\} userId=\{sel\.id\} \/>/));

  console.log("\nL'ESPACE COACH");
  type Props = { clients: import("../src/components/admin/CoachPanel").CoachClient[]; panne: boolean; unread: number | null };
  const page = async (c: Record<string, unknown>, t = "") => {
    raz(c, t); console.error = () => {};
    try { const { default: P } = require("../src/app/admin/coach/page") as { default: () => Promise<React.ReactElement<Props>> }; const e = await P(); return { p: e.props, h: renderToStaticMarkup(React.createElement(CoachPanel, e.props)) }; }
    finally { console.error = erreur; }
  };
  await test("seuls les comptes avec accord sont lus ; les autres restent dans la liste, avec leurs seuls messages", async () => {
    const { p, h } = await page({ ada: OUI, bob: NON });
    for (const t of SANTE.slice(0, 4)) assert.deepEqual(lus.filter((l) => l.table === t).map((l) => l.ids), [["ada"]], t);
    const [ada, bob] = ["ada", "bob"].map((id) => p.clients.find((c) => c.id === id)!);
    assert.deepEqual([ada.accord, ada.weekKm, ada.sleepScore, ada.hrv], ["oui", 10, 40, 62]); for (const l of ["Sommeil bas", "Course J-7", "Message"]) assert.ok(ada.flags.some((f) => f.label === l), l);
    assert.deepEqual([bob.accord, bob.weekKm, bob.lastRun, bob.sleepScore, bob.hrv, bob.load14, bob.state, bob.score, bob.league, bob.flags.map((f) => f.label)], ["non", null, null, null, null, null, null, null, null, ["Message"]]);
    for (const c of p.clients) assert.deepEqual(Object.keys(c).sort(), ["accord", "email", "flags", "hrv", "hrvMetrique", "id", "lastRun", "league", "load14", "name", "priority", "score", "sleepScore", "state", "weekKm"], "une autre donnée part au navigateur");
    assert.deepEqual(Object.keys(p).sort(), ["clients", "panne", "profilsIllisibles", "unread"]);
    // Une lecture sous condition ne s'exécuterait peut-être pas ici : leur nombre se fige aussi dans le source.
    assert.deepEqual(["coach/page", "page"].map((f) => (code(`src/app/admin/${f}.tsx`).match(/\.(from|rpc)\(|\bfetch\(/g) ?? []).length), [7, 1], "une lecture en plus se décide ici");
    assert.ok(h.includes("accord santé en vigueur") && !h.includes("Sortie bob") && h.includes("Sortie ada")); assert.equal(p.panne, false); assert.ok(!h.includes('role="alert"'));
    // TOUTES les lectures de la page : table, colonnes, filtres. Une table, une colonne, une jointure, un `*` ou un filtre d'accord retiré se décide ici.
    assert.deepEqual([...lectures].sort(), [
      "hrv_data | user_id, date, rmssd, sdnn | user_id=ada",
      "notifications | id | type=client_message | read=false",
      "notifications | user_id | type=client_message | read=false",
      "notifications | user_id, data, created_at | type=race_objective | user_id=ada",
      "profiles | id, full_name, email, league, discipline_score",
      "sleep_data | user_id, sleep_score, body_battery_end, date | user_id=ada",
      "workouts | user_id, title, type, sport, date, distance_km, tss | user_id=ada",
    ]);
  });
  await test("personne n'a donné son accord : aucune lecture de santé", async () => {
    const { p } = await page({});
    assert.equal(lus.filter((l) => SANTE.includes(l.table)).length, 0); assert.equal(p.clients.length, 2); assert.equal(p.panne, false);
  });
  await test("accords illisibles : aucune lecture de santé, l'écran dit qu'il est incomplet, la panne est journalisée", async () => {
    const { p, h } = await page({ ada: OUI, bob: PANNE });
    assert.equal(lus.filter((l) => SANTE.includes(l.table)).length, 0); assert.deepEqual(p.clients.map((c) => [c.accord, c.league, c.score]), [["inconnu", null, null], ["inconnu", null, null]]);
    assert.ok(h.includes('role="alert"') && h.includes("accord santé illisible")); assert.equal(journal.length, 1); assert.equal(estBruitDeDev(journal[0] as never), false);
  });
  await test("une table illisible ne passe pas pour « rien à signaler »", async () => {
    for (const t of ["workouts", "sleep_data", "hrv_data", "race_objective", "client_message"]) {
      const { p, h } = await page({ ada: OUI, bob: OUI }, t);
      assert.equal(p.panne, true, t); assert.ok(h.includes('role="alert"')); assert.equal(journal.length, 1);
      if (t === "workouts") { assert.deepEqual(p.clients.map((c) => [c.weekKm, c.lastRun, c.load14]), [[null, null, null], [null, null, null]]); assert.ok(h.includes("séances illisibles") && !h.includes("aucune séance") && !h.includes("0 km")); }
      if (t === "client_message") { assert.equal(p.unread, null); assert.ok(h.includes(">?<")); }
    }
    const { h } = await page({ ada: OUI, bob: OUI }, "profiles");
    assert.ok(h.includes("Liste illisible") && h.includes("<b>—</b>") && !h.includes("Aucun client") && !h.includes("<b>0</b>"), "une liste illisible s'affiche comme une liste vide");
  });
  await test("une tranche de séances en panne : aucun coureur ne garde un volume amputé, même dans la tranche lue", async () => {
    const avant = TOUS; TOUS = Array.from({ length: 150 }, (_, i) => `c${i}`); pannePour = "c149";
    try {
      const { p } = await page(Object.fromEntries(TOUS.map((id) => [id, OUI])), "workouts");
      assert.equal(p.panne, true); assert.equal(p.clients.length, 150);
      for (const c of p.clients) assert.deepEqual([c.weekKm, c.lastRun, c.load14], [null, null, null], c.id);
    } finally { TOUS = avant; pannePour = ""; }
  });
  await test("un comptage de messages refusé sans message garde une cause lisible", async () => {
    compteSeul = true;
    try { const { p } = await page({ ada: OUI, bob: OUI }, "client_message"); assert.equal(p.unread, null); assert.match(journal[0].message, /comptage des messages refusé/); }
    finally { compteSeul = false; }
  });
  await test("la liste des messages non lus en panne, seule : l'écran le dit et la panne est journalisée", async () => {
    listeSeule = true;
    try { const { p, h } = await page({ ada: OUI, bob: OUI }, "client_message"); assert.deepEqual([p.panne, p.unread, journal.length], [true, 0, 1]); assert.ok(h.includes('role="alert"')); }
    finally { listeSeule = false; }
  });
  await test("par tranches de 100 comptes : tous sont lus, une fois, et une panne remonte", async () => {
    const ids = Array.from({ length: 250 }, (_, i) => `c${i}`), t: number[] = [];
    const r = await lireParComptes<string>(ids, async (x) => { t.push(x.length); return { data: x, error: null }; });
    assert.deepEqual([t, r.data, r.error], [[100, 100, 50], ids, null]);
    assert.equal((await lireParComptes(ids, async (x) => ({ data: null, error: x[0] === "c100" ? { message: "panne" } : null }))).error?.message, "panne");
  });

  console.log("\nL'ACCUEIL DE L'ADMIN");
  const { AdminDashboard, chiffresAccueil } = require("../src/components/admin/AdminDashboard") as typeof import("../src/components/admin/AdminDashboard");
  type Accueil = Parameters<typeof AdminDashboard>[0];
  const accueil = async (c: Record<string, unknown>, t = "") => {
    raz(c, t); console.error = () => {};
    try {
      const { default: P } = require("../src/app/admin/page") as { default: () => Promise<React.ReactElement<{ children: React.ReactNode }>> };
      const e = React.Children.toArray((await P()).props.children).find((x) => (x as React.ReactElement).type === AdminDashboard) as React.ReactElement<Accueil>;
      return { p: e.props, h: renderToStaticMarkup(React.createElement(AdminDashboard, e.props)), s: renderToStaticMarkup(React.createElement(AdminDashboard, { ...e.props, ongletInitial: "stats" })) };
    } finally { console.error = erreur; }
  };
  const de = (p: Accueil) => Object.fromEntries(p.users.map((u) => [u.id, [u.accord, u.workout_count]]));
  await test("les séances ne se comptent que pour les comptes avec accord, même au-delà de 1000", async () => {
    for (const c of [NON, ANCIEN]) {
      const { p, h } = await accueil({ ada: OUI, bob: c });
      assert.deepEqual(lus.filter((l) => SANTE.includes(l.table)), [{ table: "workouts", ids: ["ada"] }]);
      assert.deepEqual(de(p), { ada: ["oui", 1234], bob: ["non", null] }); assert.equal(p.panne, false);
      assert.ok(h.includes("1234") && !h.includes('role="alert"')); assert.equal(journal.length, 0);
      assert.doesNotMatch(JSON.stringify(p), /:77|"cle"/); assert.deepEqual(p.users.map((u) => u.league), ["bronze", null], "la ligue se calcule sur les séances");
      for (const x of p.users) assert.deepEqual(Object.keys(x).sort(), ["accord", "email", "full_name", "id", "intervals_athlete_id", "league", "workout_count"], "une autre colonne part au navigateur");
      assert.deepEqual([...lectures].sort(), [
        "profiles | id, full_name, email, age, gender, subscription_tier, league, onboarding_completed, created_at, intervals_athlete_id, intervals_api_key, avatar_url, mode",
        "workouts | id | user_id=ada",
      ], "une lecture en plus (table, colonne, jointure, `*`) se décide ici");
    }
    const { h } = await accueil({ ada: NON, bob: OUI }); assert.ok(h.includes("Sans accord") && !h.includes("1234"), "la fiche ouverte d'emblée est celle d'Ada");
  });
  await test("accord illisible ou comptage en panne : inconnu, jamais zéro, et la panne est dite et journalisée", async () => {
    for (const [c, t, attendu] of [[{ ada: PANNE, bob: OUI }, "", "inconnu"], [{ ada: OUI, bob: OUI }, "workouts", "oui"]] as const) {
      const { p, h } = await accueil(c, t);
      assert.deepEqual(de(p), { ada: [attendu, null], bob: [attendu, null] }); assert.equal(p.panne, true);
      assert.ok(h.includes('role="alert"') && h.includes("Illisible")); assert.equal(journal.length, 1); assert.equal(estBruitDeDev(journal[0] as never), false, "la ligne serait masquée dans l'onglet Bugs");
      assert.match(journal[0].message, t ? /comptage des séances refusé/ : /panne/);
      assert.deepEqual(p.users.map((u) => u.league), attendu === "inconnu" ? [null, null] : ["bronze", "bronze"]);
      if (attendu === "inconnu") assert.equal(lus.filter((l) => l.table === "workouts").length, 0);
    }
    const { p, h } = await accueil({ ada: OUI, bob: OUI }, "profiles"); assert.deepEqual([p.users.length, p.panne, p.profilsIllisibles, journal.length], [0, true, true, 1]);
    assert.ok(h.includes("Liste illisible") && !h.includes("Aucun résultat") && !/>0( |<)/.test(h), "une liste illisible s'affiche comme une liste vide");
  });
  await test("les Statistiques disent leurs pannes : une alerte et des tirets, jamais un zéro", async () => {
    const ok = (await accueil({ ada: OUI, bob: NON })).s; assert.ok(ok.includes("2 total") && ok.includes(">1234<") && ok.includes("ne comptent pas 1 compte(s)") && !ok.includes('role="alert"'));
    for (const [t, tirets] of [["workouts", 2], ["profiles", 6]] as const) {
      const { s } = await accueil({ ada: OUI, bob: OUI }, t); assert.ok(s.includes('role="alert"'), t);
      const cartes = [...s.matchAll(/text-2xl font-semibold text-zinc-900">([^<]*)</g)].map((m) => m[1]); assert.equal(cartes.length, 6);
      assert.equal(cartes.filter((x) => x === "—").length, tirets, t); if (t === "profiles") assert.ok(s.includes("— total") && s.includes("— compte") && !/>0( |<)/.test(s));
    }
  });
  await test("les totaux disent qui ils ne comptent pas, et une panne n'affiche pas un total amputé", () => {
    const d = code("src/components/admin/AdminDashboard.tsx");
    const u = (workout_count: number | null, accord: "oui" | "non") => ({ workout_count, accord, onboarding_completed: true }) as never, ch = [u(3, "oui"), u(0, "oui"), u(null, "non")];
    assert.deepEqual(chiffresAccueil(ch, false, false), { total: 3, onboarded: 3, withWatch: 0, elite: 0, active: 1, totalWorkouts: 3, sansAccord: 1 });
    assert.deepEqual(chiffresAccueil(ch, true, false), { total: 3, onboarded: 3, withWatch: 0, elite: 0, active: "—", totalWorkouts: "—", sansAccord: 1 });
    assert.deepEqual(chiffresAccueil([], true, true), { total: "—", onboarded: "—", withWatch: "—", elite: "—", active: "—", totalWorkouts: "—", sansAccord: 0 });
    assert.match(d, /stats\.sansAccord > 0 && <p[^>]*>« Actifs » et « Activités total » ne comptent pas/);
    assert.doesNotMatch(d, /discipline/i);
  });

  console.log("\nLES ÉCRANS");
  await test("un refus s'affiche, et n'est jamais pris pour une fiche", () => {
    const c = code("src/components/admin/CoachPanel.tsx"), d = code("src/components/admin/AdminDashboard.tsx");
    assert.match(c, /if \(!r\.ok \|\| j\.error\) setRefus\([^;]+; else setDetail\(j\);/); assert.match(c, /\) : refus \? \(\s*<p [^>]*>\{refus\}<\/p>/); assert.doesNotMatch(c, /setDetail\(await/);
    assert.match(c, /const n = \+\+demande\.current;/); assert.match(c, /catch \{ if \(n === demande\.current\) setRefus\(/); assert.match(d, /\.catch\(\(\) => \{ if \(actuel\) setDetailRefus\(/); assert.match(d, /return \(\) => \{ actuel = false; \};/); assert.match(c, /if \(n !== demande\.current\) return;\s*if \(!r\.ok/); assert.match(d, /if \(!actuel\) return; if \(j\.error\) setDetailRefus\(j\.error\); else if \(j\.pannes\?\.includes\("workouts"\)\) setDetailRefus\("Séances illisibles pour le moment\."\); else setDetail\(j\);/); assert.match(d, /\) : detailRefus \? \(\s*<p [^>]*>\{detailRefus\}<\/p>/);
  });

  await test("aucune ligne du journal ne recopie une valeur citée par la base", () => {
    assert.ok(tousJournaux.length > 10); assert.deepEqual(tousJournaux.filter((l) => l.includes("72,5")), []);
  });

  console.log(`\n${passed} test(s) passé(s), ${fails.length} échec(s)`);
  if (fails.length) { for (const f of fails) console.log("  ✗ " + f); process.exit(1); }
  process.exitCode = 0;
})();
