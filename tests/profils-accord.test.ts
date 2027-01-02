/**
 * UN COUREUR SANS ACCORD SANTÉ EN VIGUEUR N'EXISTE PAS POUR LES AUTRES (02/01/2027).
 *
 * Les routes sociales et la page du profil sont EXÉCUTÉES avec une base factice : ce qui sort est
 * comparé entre Ola (accord) et Sam (accord d'une version dépassée), et quand l'accord est illisible.
 *
 *   npx tsx tests/profils-accord.test.ts
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import React from "react";
import { PROFIL_I18N } from "../src/components/social/profilI18n";
import { MOTIFS } from "../src/lib/moderation/signalementTypes";
import { authAccords } from "./aides/accords";

(globalThis as { React?: unknown }).React = React;
process.env.SUPABASE_SERVICE_ROLE_KEY = "cle-de-test"; // le jeton d'invitation se calcule avec elle
process.exitCode = 1; // remis à 0 par le résumé : un arrêt en route ne passe pas pour un succès

let passed = 0; const fails: string[] = [];
async function test(nom: string, fn: () => void | Promise<void>) {
  try { await fn(); passed++; console.log("  ✓ " + nom); }
  catch (e) { fails.push(nom); console.log("  ✗ " + nom + "\n      " + (e as Error).message); }
}

type Ligne = Record<string, unknown>;
const V = "11111111-1111-4111-8111-111111111111", OLA = "22222222-2222-4222-8222-222222222222", SAM = "33333333-3333-4333-8333-333333333333";
const PHOTO = (id: string) => `${id}/44444444-4444-4444-8444-444444444444.jpg`;
const fiche = (id: string, full_name: string) => ({ id, full_name, avatar_url: null, league: "or", discipline_score: 42, is_private: false, onboarding_completed: true, email: `${full_name.toLowerCase()}@exemple.test` });
const monde = (): Record<string, Ligne[]> => {
  const gens = [fiche(V, "Vic"), fiche(OLA, "Ola"), fiche(SAM, "Sam")];
  const { urlPiece } = require("../src/lib/messages/piecesJointes") as typeof import("../src/lib/messages/piecesJointes");
  return {
    athletes_publics: gens, profiles: gens,
    follows: [OLA, SAM].flatMap((id) => [{ follower_id: V, following_id: id, status: "accepted" }, { follower_id: id, following_id: V, status: "pending", created_at: "2026-12-01" }]),
    workouts: [OLA, SAM].map((u) => ({ id: `w-${u}`, user_id: u, title: `Sortie ${u}`, type: "Run", sport: "Run", date: "2026-11-29", distance_km: 12, duration_seconds: 3600, elevation_gain_m: 90 })),
    activity_posts: [OLA, SAM].map((u) => ({ id: `p-${u}`, user_id: u, workout_id: null, title: "Sortie", body: "Belle sortie", photo_urls: [urlPiece(PHOTO(u))], visibility: "public", created_at: "2026-11-29" })),
    club_members: [OLA, SAM].map((u) => ({ user_id: u, club_id: "55555555-5555-4555-8555-555555555555" })),
    blocages: [OLA, SAM].map((u) => ({ bloqueur: "x", bloque: "y", u })),
    photos_controle: [OLA, SAM].map((u) => ({ cle: PHOTO(u), statut: "validee" })),
    notifications: [], error_logs: [], seance_photos: [], post_kudos: [],
  };
};
let t: Record<string, Ligne[]> = {}, demandes: string[] = [], auth = authAccords(), seancesLues: string[] = [], connecte = true;
const from = (table: string) => {
  const filtres: ((l: Ligne) => boolean)[] = []; let ajout: Ligne | null = null, un = false, tete = false, bornes: [number, number] = [0, 999];
  const faire = () => {
    if (ajout) { (t[table] ??= []).push(ajout); return { data: ajout, error: null, count: 1 }; }
    const l = (t[table] ?? []).filter((x) => filtres.every((f) => f(x)));
    if (table === "workouts" && !tete) seancesLues.push(...l.map((x) => String(x.user_id)));
    return { data: un ? l[0] ?? null : tete ? null : l.slice(bornes[0], bornes[1] + 1), error: null, count: l.length };
  };
  const q: Record<string, unknown> = {
    select: (_c?: string, o?: { head?: boolean }) => { tete = !!o?.head; return q; },
    insert: (l: Ligne) => { ajout = l; return q; }, upsert: (l: Ligne) => { ajout = l; return q; }, delete: () => q,
    eq: (c: string, v: unknown) => { filtres.push((x) => x[c] === v); return q; },
    neq: (c: string, v: unknown) => { filtres.push((x) => x[c] !== v); return q; },
    in: (c: string, v: unknown[]) => { filtres.push((x) => v.includes(x[c])); return q; },
    ilike: (c: string, v: string) => { const r = new RegExp(`^${v.replace(/%/g, ".*").replace(/_/g, ".")}$`, "i"); filtres.push((x) => r.test(String(x[c]))); return q; },
    contains: (c: string, v: unknown[]) => { filtres.push((x) => v.every((y) => (x[c] as unknown[]).includes(y))); return q; },
    range: (a: number, b: number) => { bornes = [a, b]; return q; }, limit: (n: number) => { bornes = [0, n - 1]; return q; },
    maybeSingle: () => { un = true; return q; }, single: () => { un = true; return q; },
    then: (f: (r: unknown) => unknown, g?: (e: unknown) => unknown) => Promise.resolve().then(faire).then(f, g),
  };
  for (const m of ["or", "order", "not", "gte", "lte", "gt", "lt", "is"]) q[m] = () => q;
  return q;
};
const client = { from, rpc: async () => ({ data: true, error: null }), get auth() { return { ...auth, getUser: async () => ({ data: { user: connecte ? { id: V, email: "vic@exemple.test" } : null }, error: null }) }; } };
const poser = (module: string, exports: object) => { const c = require.resolve(module); require.cache[c] = { id: c, filename: c, loaded: true, exports } as never; };
poser("../src/lib/supabase/server", { createClient: async () => client });
poser("../src/lib/supabase/admin", { createAdminClient: () => client });
poser("next/headers", { cookies: async () => ({ get: () => undefined, getAll: () => [] }), headers: async () => new Headers() });

type Cas = "normal" | "panne";
const raz = (cas: Cas = "normal") => { t = monde(); demandes = []; seancesLues = []; auth = authAccords({ sans: [SAM], ...(cas === "panne" ? { panne: SAM } : {}) }, demandes); };
const appeler = async (route: string, methode: "GET" | "POST", o: { q?: string; corps?: unknown; cas?: Cas } = {}) => {
  raz(o.cas);
  const erreur = console.error; console.error = () => {};
  try {
    const m = require(`../src/app/api/social/${route}/route`) as Record<string, (r: Request) => Promise<Response>>;
    const r = await m[methode](new Request(`http://localhost/api/social/${route}${o.q ?? ""}`, methode === "POST" ? { method: "POST", body: JSON.stringify(o.corps) } : {}));
    return { statut: r.status, texte: await r.text() };
  } finally { console.error = erreur; }
};
/** Ola sort, Sam non (ni son identifiant, ni son nom). */
const seuleOla = (r: { statut: number; texte: string }) => {
  assert.equal(r.statut, 200, r.texte);
  assert.ok(r.texte.includes(OLA), "le coureur qui a donné son accord a disparu lui aussi");
  assert.ok(!r.texte.includes(SAM) && !/\bSam\b/.test(r.texte), "un coureur sans accord se montre aux autres");
};

/** Les textes d'une page déjà rendue. */
const textes = (n: React.ReactNode): string => React.Children.toArray(n).map((x) => React.isValidElement(x) ? textes((x.props as { children?: React.ReactNode }).children) : String(x)).join(" ");

void (async () => {
  await test("recherche, suggestions, contacts, messagerie et fils : le coureur sans accord n'y est pas", async () => {
    seuleOla(await appeler("follow", "GET", { q: "?q=a" }));
    for (const id of [OLA, SAM]) assert.equal((await appeler("follow", "GET", { q: `?id=${id}` })).statut, id === OLA ? 200 : 404);
    seuleOla(await appeler("contacts", "POST", { corps: { emails: ["ola@exemple.test", "sam@exemple.test"] } }));
    seuleOla(await appeler("amis", "GET"));
    seuleOla(await appeler("feed", "GET"));
    seuleOla(await appeler("feed", "GET", { q: "?club=55555555-5555-4555-8555-555555555555" }));
    for (const id of [OLA, SAM]) assert.equal((await appeler("feed", "GET", { q: `?auteur=${id}` })).statut, id === OLA ? 200 : 404);
  });

  await test("suggestions : celui que je ne suis pas encore non plus", async () => {
    const { athletesSansAccord } = require("../src/lib/social/visibilite") as typeof import("../src/lib/social/visibilite");
    raz(); t.follows = [];
    const { GET } = require("../src/app/api/social/follow/route") as { GET: (r: Request) => Promise<Response> };
    const r = await GET(new Request("http://localhost/api/social/follow"));
    seuleOla({ statut: r.status, texte: await r.text() });
    assert.deepEqual([...(await athletesSansAccord(client as never, [OLA, SAM]))!], [SAM]);
  });

  await test("une demande reçue garde son nom, sans la ligue tirée des séances", async () => {
    for (const cas of ["normal", "panne"] as const) {
      const r = await appeler("demandes", "GET", { cas });
      assert.equal(r.statut, 200, r.texte);
      const d = (JSON.parse(r.texte) as { demandes: { id: string; full_name: string; league: string | null }[] }).demandes;
      assert.deepEqual(d.map((x) => [x.full_name, x.league]), [["Ola", cas === "panne" ? null : "or"], ["Sam", null]]);
    }
  });

  await test("accord illisible : une panne qui se dit, jamais un coureur montré", async () => {
    const appels: [string, "GET" | "POST", { q?: string; corps?: unknown }][] = [
      ["follow", "GET", { q: "?q=a" }], ["follow", "GET", {}], ["feed", "GET", {}],
      ["contacts", "POST", { corps: { emails: ["ola@exemple.test", "sam@exemple.test"] } }],
    ];
    for (const [route, methode, o] of appels) {
      raz("panne");
      const r = await appeler(route, methode, { ...o, cas: "panne" });
      assert.equal(r.statut, 503, `${route} : ${r.texte}`);
      assert.ok(!r.texte.includes(SAM));
      assert.ok(t.error_logs.some((l) => l.source === "visibilite" && String(l.url).startsWith("lib/")), `${route} : panne pas journalisée`);
    }
    assert.equal((await appeler("amis", "GET", { cas: "panne" })).statut, 500);
    assert.equal((await appeler("feed", "GET", { q: `?auteur=${SAM}`, cas: "panne" })).statut, 503);
  });

  await test("bloquer et signaler restent possibles, sans accord comme en panne", async () => {
    const { signaler } = require("../src/lib/moderation/signaler") as typeof import("../src/lib/moderation/signaler");
    for (const cas of ["normal", "panne"] as const) {
      assert.equal((await appeler("bloquer", "POST", { corps: { athleteId: SAM, bloquer: true }, cas })).statut, 200, cas);
      assert.ok(t.blocages.some((b) => b.bloqueur === V && b.bloque === SAM), "le blocage n'est pas écrit");
      raz(cas);
      assert.equal((await signaler({ sb: client, admin: client, userId: V, autoriser: async () => true, prevenir: async () => {} } as never, { type: "profil", id: SAM, motif: MOTIFS[0] })).status, 200, cas);
    }
  });

  const profil = async (id: string, o: { c?: string; cas?: Cas } = {}) => {
    raz(o.cas);
    const { default: Page } = require("../src/app/dashboard/athletes/[id]/page") as { default: (p: unknown) => Promise<React.ReactElement<{ profil?: { nom: string | null; ligue: string | null; parLien?: boolean }; activites?: unknown[] }>> };
    return (await Page({ params: Promise.resolve({ id }), searchParams: Promise.resolve(o.c ? { c: o.c } : {}) })).props;
  };
  await test("profil : introuvable sans accord, et aucune de ses séances n'est même lue", async () => {
    const ola = await profil(OLA);
    assert.equal(ola.activites?.length, 1, "le profil d'un coureur avec accord ne montre plus ses séances");
    for (const cas of ["normal", "panne"] as const) {
      const sam = await profil(SAM, { cas });
      assert.equal(sam.profil, undefined, `${cas} : le profil s'ouvre`);
      assert.equal(textes((sam as { children?: React.ReactNode }).children).includes(PROFIL_I18N.fr.indispo), cas === "panne", `${cas} : panne et absence confondues`);
      assert.deepEqual(seancesLues, [], `${cas} : ses séances sont lues`);
    }
  });
  await test("profil ouvert par son propre lien : le prénom, ni ligue ni séance", async () => {
    const { jetonInvitation } = require("../src/lib/social/jetonInvitation") as typeof import("../src/lib/social/jetonInvitation");
    const sam = await profil(SAM, { c: jetonInvitation(SAM)! });
    assert.equal(sam.profil?.parLien, true); assert.equal(sam.profil?.nom, "Sam"); assert.equal(sam.profil?.ligue, null);
    assert.deepEqual([sam.activites, seancesLues], [[], []]);
  });
  await test("page d'invitation et liste des bloqués : sans accord, ni nom ni photo", async () => {
    const { default: Page } = require("../src/app/amis/[id]/page") as { default: (p: unknown) => Promise<React.ReactElement> };
    for (const id of [OLA, SAM]) {
      raz(); connecte = false; const rendu = textes(await Page({ params: Promise.resolve({ id }), searchParams: Promise.resolve({}) })); connecte = true;
      assert.equal(/\b(Ola|Sam)\b/.test(rendu), id === OLA, id);
    }
    raz(); t.blocages = [OLA, SAM].map((bloque) => ({ bloqueur: V, bloque }));
    const { GET } = require("../src/app/api/social/bloquer/route") as { GET: () => Promise<Response> };
    assert.deepEqual(((await (await GET()).json()) as { bloques: { full_name: string | null }[] }).bloques.map((b) => b.full_name), ["Ola", null]);
  });
  await test("accord illisible, liste des bloqués et lien d'invitation : une panne, pas un coureur sans nom ni « discret »", async () => {
    const { GET } = require("../src/app/api/social/bloquer/route") as { GET: () => Promise<Response> };
    raz("panne"); t.blocages = [OLA, SAM].map((bloque) => ({ bloqueur: V, bloque }));
    assert.equal((await GET()).status, 503);
    const { jetonInvitation } = require("../src/lib/social/jetonInvitation") as typeof import("../src/lib/social/jetonInvitation");
    const sam = await profil(SAM, { c: jetonInvitation(SAM)!, cas: "panne" });
    assert.equal(sam.profil, undefined);
    assert.ok(textes((sam as { children?: React.ReactNode }).children).includes(PROFIL_I18N.fr.indispo));
  });
  await test("messagerie : un ami réciproque reste joignable, sans que son accord soit lu", async () => {
    raz("panne"); t.follows = [{ follower_id: V, following_id: SAM, status: "accepted" }, { follower_id: SAM, following_id: V, status: "accepted" }];
    const { GET } = require("../src/app/api/social/amis/route") as { GET: () => Promise<Response> };
    const r = await GET(); assert.equal(r.status, 200);
    assert.deepEqual(((await r.json()) as { amis: unknown[] }).amis, [{ id: SAM, nom: "Sam", avatar: null }]);
    assert.deepEqual(demandes, []);
  });
  await test("son propre profil ne dépend pas de cette règle", async () => {
    await profil(V);
    assert.ok(!demandes.includes(V));
  });

  await test("fil « Amis », séance ouverte et photo du Club : même règle", async () => {
    const { lireFilAmis, accesSeance } = require("../src/lib/social/seances") as typeof import("../src/lib/social/seances");
    const { photoVueDansClub } = require("../src/lib/social/photosClub") as typeof import("../src/lib/social/photosClub");
    raz();
    assert.deepEqual((await lireFilAmis(client as never, V, 0, 15))?.seances.map((s) => s.auteur.id), [OLA]);
    assert.equal((await accesSeance(client as never, V, `w-${OLA}`)).ok, true);
    assert.deepEqual(await accesSeance(client as never, V, `w-${SAM}`), { ok: false, statut: 404 });
    assert.deepEqual([await photoVueDansClub(client as never, V, PHOTO(OLA)), await photoVueDansClub(client as never, V, PHOTO(SAM))], [true, false]);
    raz("panne");
    assert.equal(await lireFilAmis(client as never, V, 0, 15), null);
    assert.deepEqual(await accesSeance(client as never, V, `w-${SAM}`), { ok: false, statut: 503 });
    assert.equal(await photoVueDansClub(client as never, V, PHOTO(SAM)), null);
  });

  await test("qui passe une liste vide à `athletesMasques` lit l'accord ailleurs", () => {
    const fichiers = execFileSync("grep", ["-rlE", "athletesMasques\\([^)]*(\\(\\))?, \\[\\]\\)", "src"], { encoding: "utf8" }).trim().split("\n").sort();
    assert.deepEqual(fichiers, ["src/app/api/social/contacts/route.ts", "src/app/api/social/feed/route.ts", "src/app/api/social/follow/route.ts", "src/app/dashboard/leagues/page.tsx"]);
    for (const f of fichiers) assert.match(readFileSync(f, "utf8"), /await (Promise\.all\(\[[^;]*)?athletesSansAccord\(|scoresEnDirect\(/, f);
  });

  console.log(`\n${passed} test(s) passé(s), ${fails.length} échec(s)`);
  if (fails.length) { for (const f of fails) console.log("  ✗ " + f); process.exit(1); }
  process.exitCode = 0;
})();
