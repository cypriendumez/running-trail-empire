/**
 * LA SÉANCE « FAÇON STRAVA » (07/12/2026) : montre, commune de départ, titre et description,
 * carte pour les abonnés, photos, galerie du profil, photos du Club.
 *
 * Ce fichier fige QUI VOIT QUOI dans ce qui s'ajoute à une carte de séance :
 *  - un détail masqué par l'athlète (titre, commune, carte) ne quitte jamais le serveur ;
 *  - préférences illisibles = tout ce qui peut l'être est masqué ;
 *  - une migration pas encore appliquée n'est pas une panne, une panne n'est pas « rien » ;
 *  - une photo n'est rattachée que par son auteur, et ne s'ouvre que pour qui voit la séance
 *    ou la publication du Club (défaut constaté : les photos du Club étaient perdues sans un mot).
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import type { SupabaseClient } from "@supabase/supabase-js";
import { authAccords } from "./aides/accords";
import { buildWorkoutRow, nomAppareil } from "../src/lib/intervals/workoutRow";
import { appliquerDetailsMasques, normaliserDetails } from "../src/lib/social/confidentialite";
import { lieuAffiche, lieuDuDepart } from "../src/lib/social/lieu";
import { allegerTrace, completerLieux, enrichirSeances, galerieDe, MAX_PHOTOS_SEANCE, urlPhotoSeance } from "../src/lib/social/seanceRiche";
import { photosDePublication, photoVueDansClub, MAX_PHOTOS_CLUB } from "../src/lib/social/photosClub";
import { urlPiece } from "../src/lib/messages/piecesJointes";
import { SOCIAL_I18N } from "../src/components/activity/socialI18n";

let passed = 0; const fails: string[] = [];
function test(nom: string, fn: () => void) {
  try { fn(); passed++; console.log(`  OK ${nom}`); }
  catch (e) { fails.push(`${nom} — ${(e as Error).message}`); console.log(`  ✗ ${nom}`); }
}
const asynchrones: Promise<void>[] = [];
function testAsync(nom: string, fn: () => Promise<void>) {
  asynchrones.push(fn().then(() => { passed++; console.log(`  OK ${nom}`); },
    (e) => { fails.push(`${nom} — ${(e as Error).message}`); console.log(`  ✗ ${nom}`); }));
}
const code = (f: string) => readFileSync(f, "utf8").replace(/\/\*[\s\S]*?\*\//g, "")
  .split("\n").map((l) => l.replace(/(^|[^:])\/\/.*$/, "$1")).join("\n");

// ── Une fausse base qui APPLIQUE les filtres ; `panne` décide d'une erreur par table/colonnes ─
type Ligne = Record<string, unknown>;
type Erreur = { code?: string; message: string };
function fausseBase(tables: Record<string, Ligne[]>, panne: (table: string, cols: string) => Erreur | null = () => null, accords: Parameters<typeof authAccords>[0] = {}): SupabaseClient {
  return {
    auth: authAccords(accords),
    from(table: string) {
      const filtres: ((l: Ligne) => boolean)[] = [];
      let cols = "";
      let maj: Ligne | null = null;
      let borne: number | null = null;
      const lignes = () => {
        const l = (tables[table] ?? []).filter((r) => filtres.every((f) => f(r)));
        return borne === null ? l : l.slice(0, borne);
      };
      const resultat = () => {
        const err = panne(table, maj ? "update" : cols);
        if (err) return { data: null, error: err };
        if (maj) { for (const r of lignes()) Object.assign(r, maj); return { data: null, error: null }; }
        // Comme PostgREST : seules les colonnes demandées reviennent.
        const champs = cols.split(",").map((c) => c.trim()).filter(Boolean);
        return { data: lignes().map((r) => (champs.length ? Object.fromEntries(champs.map((c) => [c, r[c]])) : r)), error: null };
      };
      const q: Record<string, unknown> = {
        select: (c = "") => { cols = c; return q; },
        update: (v: Ligne) => { maj = v; return q; },
        eq: (c: string, v: unknown) => { filtres.push((r) => r[c] === v); return q; },
        neq: (c: string, v: unknown) => { filtres.push((r) => r[c] !== v); return q; },
        in: (c: string, v: unknown[]) => { filtres.push((r) => v.includes(r[c])); return q; },
        contains: (c: string, v: unknown[]) => { filtres.push((r) => Array.isArray(r[c]) && v.every((x) => (r[c] as unknown[]).includes(x))); return q; },
        or: (expr: string) => {
          const groupes = /and\(/.test(expr)
            ? [...expr.matchAll(/and\(([^)]*)\)/g)].map((m) => m[1].split(","))
            : expr.split(",").map((x) => [x]);
          filtres.push((r) => groupes.some((g) => g.every((cond) => { const [col, , val] = cond.split("."); return String(r[col]) === val; })));
          return q;
        },
        order: () => q,
        limit: (n: number) => { borne = n; return q; },
        maybeSingle: () => Promise.resolve(resultat()).then((r) => ({ ...r, data: Array.isArray(r.data) ? r.data[0] ?? null : r.data })),
        then: (ok: (v: unknown) => unknown, ko?: (e: unknown) => unknown) => Promise.resolve(resultat()).then(ok, ko),
      };
      return q;
    },
  } as unknown as SupabaseClient;
}

const MOI = "moi", A = "a", B = "b";
const trace = (lat: number) => [[lat, 3.03], [lat + 0.001, 3.031], [lat + 0.002, 3.032]];
const reglage = (id: string, data: Ligne) => ({ user_id: id, type: "user_settings", data });

// ── Synchro : la montre ──────────────────────────────────────────────────────
test("la montre : le nom d'intervals.icu, borné, jamais deviné ni effacé", () => {
  assert.equal(nomAppareil("  COROS   PACE 4 "), "COROS PACE 4");
  assert.equal(nomAppareil(""), null);
  assert.equal(nomAppareil(null), null);
  assert.equal(nomAppareil(42), null);
  assert.equal(nomAppareil("x".repeat(61)), null, "un nom de 61 caractères n'est pas une montre");
  const act = { id: "i1", name: "Sortie", type: "Run", start_date_local: "2026-12-07T08:00:00", moving_time: 1800, device_name: "Garmin Forerunner 165" };
  assert.equal(buildWorkoutRow(act, { userId: MOI, type: "Run", hasAppareil: true }).appareil, "Garmin Forerunner 165");
  assert.equal("appareil" in buildWorkoutRow(act, { userId: MOI, type: "Run" }), false, "colonne absente (migration 054) : la clé n'est pas écrite, sinon PostgREST rejette TOUTE la ligne");
  assert.equal("appareil" in buildWorkoutRow({ ...act, device_name: null }, { userId: MOI, type: "Run", hasAppareil: true }), false, "montre inconnue : la clé n'est pas écrite (une mise à jour n'efface pas une montre connue)");
});

// ── La commune de départ ─────────────────────────────────────────────────────
testAsync("la commune : position arrondie, « » hors de France, null en panne", async () => {
  const urls: string[] = [];
  const faux = (rep: () => Response): typeof fetch => (async (u: string | URL | Request) => { urls.push(String(u)); return rep(); }) as typeof fetch;
  assert.equal(await lieuDuDepart(50.6543219, 3.0212345, { fetch: faux(() => Response.json([{ nom: "Lambersart" }])) }), "Lambersart");
  assert.ok(!urls[0].includes("50.6543219") && !urls[0].includes("3.0212345"), "la position exacte part vers l'API Géo");
  assert.equal(await lieuDuDepart(41.9, 12.5, { fetch: faux(() => Response.json([])) }), "", "hors de France : cherchée, aucune commune");
  assert.equal(await lieuDuDepart(50.6, 3.0, { fetch: faux(() => new Response("x", { status: 503 })) }), null, "une panne ne s'enregistre pas comme « aucune commune »");
  assert.equal(await lieuDuDepart(50.6, 3.0, { fetch: (async () => { throw new Error("réseau"); }) as typeof fetch }), null);
  assert.equal(lieuAffiche("Lambersart"), "Lambersart, France");
  assert.equal(lieuAffiche(""), null, "aucune commune : rien d'affiché");
  assert.equal(lieuAffiche(null), null);
});

testAsync("les communes manquantes de MES séances se complètent, jamais celles d'un autre ni en panne", async () => {
  const workouts = [
    { id: "w1", user_id: MOI, lieu: null }, { id: "w2", user_id: MOI, lieu: null }, { id: "w3", user_id: A, lieu: null },
  ];
  const db = fausseBase({ workouts });
  const e = (lieu: string | null, avecTrace = true, lieuDispo = true) => ({ titreAthlete: null, description: null, appareil: null, lieu, photos: [], photosDispo: true, lieuDispo, panne: false, trace: avecTrace ? allegerTrace(trace(50.6)) : null });
  const carte = new Map([["w1", e(null)], ["w2", e(null, false)], ["w3", e(null)]]);
  await completerLieux(db, MOI, carte, 15, { fetch: (async () => Response.json([{ nom: "Lille" }])) as typeof fetch });
  assert.equal(carte.get("w1")!.lieu, "Lille");
  assert.equal(workouts[0].lieu, "Lille", "écrite en base");
  assert.equal(carte.get("w2")!.lieu, null, "sans tracé, rien à chercher");
  assert.equal(workouts[2].lieu, null, "la séance d'un AUTRE n'est jamais écrite (filtre user_id)");
  const enPanne = new Map([["w2", e(null)]]);
  await completerLieux(db, MOI, enPanne, 15, { fetch: (async () => new Response("", { status: 500 })) as typeof fetch });
  assert.equal(enPanne.get("w2")!.lieu, null);
  assert.equal(workouts[1].lieu, null, "une panne de l'API n'écrit rien");
  // Sans la migration 054 : aucune requête vers l'API Géo (15 appels de 3 s à chaque affichage, pour rien).
  let appels = 0;
  await completerLieux(db, MOI, new Map([["w2", e(null, true, false)]]), 15, { fetch: (async () => { appels++; return Response.json([{ nom: "Lille" }]); }) as typeof fetch });
  assert.equal(appels, 0, "colonne `lieu` absente : on ne cherche rien");
});

// ── Les détails masqués ──────────────────────────────────────────────────────
test("masquer le titre emporte la description ; la commune et la carte se masquent", () => {
  const s = { title: "Footing", title_custom: "Sortie du dimanche", description: "Avec Léa", lieu: "Lambersart", duration_seconds: 1800, elevation_gain_m: 30 };
  const t = appliquerDetailsMasques(s, ["titre"]);
  assert.equal(t.title, null); assert.equal(t.title_custom, null); assert.equal(t.description, null);
  assert.equal(t.lieu, "Lambersart");
  assert.equal(appliquerDetailsMasques(s, ["lieu"]).lieu, null);
  assert.deepEqual(normaliserDetails(["carte", "lieu", "inconnu"]), ["carte", "lieu"]);
});

const BASE = () => ({
  workouts: [
    { id: "wm", user_id: MOI, title_custom: "Ma sortie", description: "Belle forme", appareil: "COROS PACE 4", lieu: "Lille" },
    { id: "wa", user_id: A, title_custom: "Sortie de A", description: "Texte de A", appareil: "Garmin", lieu: "Lambersart" },
    { id: "wb", user_id: B, title_custom: "Sortie de B", description: "Texte de B", appareil: null, lieu: "Roubaix" },
  ] as Ligne[],
  seance_photos: [{ id: "p1", workout_id: "wa", user_id: A, chemin: "c1" }, { id: "p2", workout_id: "wa", user_id: A, chemin: "c2" }, { id: "p3", workout_id: "wm", user_id: MOI, chemin: "c3" }] as Ligne[],
  photos_controle: [{ cle: "c1", statut: "validee" }, { cle: "c2", statut: "validee" }] as Ligne[],
  activity_tracks: [{ workout_id: "wm", points: trace(50.6) }, { workout_id: "wa", points: trace(50.7) }, { workout_id: "wb", points: trace(50.8) }] as Ligne[],
  notifications: [
    reglage(A, { detailsMasques: ["lieu", "carte"] }), reglage(B, { detailsMasques: ["titre"] }),
    reglage(MOI, { detailsMasques: ["titre", "lieu", "carte"] }),
  ] as Ligne[],
});
const AUTEURS = new Map([["wm", MOI], ["wa", A], ["wb", B]]);

testAsync("enrichir : les masques de l'AUTEUR retirés pour les autres, jamais pour lui-même", async () => {
  const r = await enrichirSeances(fausseBase(BASE()), MOI, AUTEURS, { avecTrace: true });
  const m = r.get("wm")!, a = r.get("wa")!, b = r.get("wb")!;
  assert.equal(m.titreAthlete, "Ma sortie"); assert.equal(m.lieu, "Lille"); assert.ok(m.trace, "ma propre carte, même si je la masque aux autres");
  assert.equal(a.lieu, null, "A masque sa commune"); assert.equal(a.trace, null, "A masque sa carte");
  assert.equal(a.titreAthlete, "Sortie de A"); assert.equal(a.appareil, "Garmin");
  assert.deepEqual(a.photos.map((p) => p.id), ["p1", "p2"]);
  assert.equal(b.titreAthlete, null, "B masque son titre"); assert.equal(b.description, null, "… et sa description avec");
  assert.equal(b.lieu, "Roubaix"); assert.ok(b.trace && b.trace.length >= 2, "B ne masque pas sa carte : ses abonnés la voient");
  assert.equal(a.photosDispo, true);
  const sansTrace = await enrichirSeances(fausseBase(BASE()), MOI, AUTEURS);
  assert.equal(sansTrace.get("wb")!.trace, null, "sans `avecTrace`, aucun tracé ne sort");
  assert.equal(sansTrace.get("wb")!.lieu, null, "non-abonné : pas de commune de départ non plus");
  assert.equal(sansTrace.get("wm")!.lieu, "Lille", "ma propre commune, toujours");
});

testAsync("enrichir : préférences illisibles = titre, commune et carte masqués", async () => {
  const r = await enrichirSeances(fausseBase(BASE(), (t) => (t === "notifications" ? { message: "panne" } : null)), MOI, AUTEURS, { avecTrace: true });
  const b = r.get("wb")!;
  assert.equal(b.titreAthlete, null); assert.equal(b.description, null); assert.equal(b.lieu, null); assert.equal(b.trace, null);
  assert.equal(r.get("wm")!.lieu, "Lille", "mes propres séances ne dépendent pas des réglages des autres");
});

testAsync("enrichir : migration pas encore passée = ni montre ni photos, sans rien inventer", async () => {
  const absente = (t: string, cols: string) =>
    t === "seance_photos" ? { code: "42P01", message: "relation does not exist" }
      : t === "workouts" && cols.includes("appareil") ? { code: "42703", message: "column does not exist" } : null;
  const r = await enrichirSeances(fausseBase(BASE(), absente), MOI, AUTEURS);
  const a = r.get("wa")!;
  assert.equal(a.titreAthlete, "Sortie de A", "les colonnes déjà là se lisent quand même");
  assert.equal(a.appareil, null); assert.equal(a.lieu, null);
  assert.deepEqual(a.photos, []); assert.equal(a.photosDispo, false, "on ne propose pas d'ajouter une photo qu'on ne peut pas enregistrer");
  assert.equal(a.lieuDispo, false, "colonne `lieu` absente : rien à chercher");
  assert.equal(a.panne, false, "une migration manquante n'est pas une panne");
});

testAsync("enrichir : une VRAIE panne se dit (jamais « pas de carte » ni « pas de photo »)", async () => {
  for (const t of ["activity_tracks", "seance_photos", "workouts"]) {
    const r = await enrichirSeances(fausseBase(BASE(), (tb) => (tb === t ? { code: "57014", message: "timeout" } : null)), MOI, AUTEURS, { avecTrace: true });
    assert.equal(r.get("wm")!.panne, true, `panne de ${t} non signalée`);
  }
  const ok = await enrichirSeances(fausseBase(BASE()), MOI, AUTEURS, { avecTrace: true });
  assert.equal(ok.get("wm")!.panne, false);
  assert.equal(ok.get("wm")!.lieuDispo, true);
});

// ── La galerie ───────────────────────────────────────────────────────────────
testAsync("galerie : les séances masquées en sortent pour les autres ; panne = null ; table absente = vide", async () => {
  const base = {
    seance_photos: [{ id: "g1", workout_id: "w1", user_id: A, chemin: "c1" }, { id: "g2", workout_id: "w2", user_id: A, chemin: "c2" }, { id: "g3", workout_id: "w9", user_id: B, chemin: "c3" }],
    photos_controle: [{ cle: "c1", statut: "validee" }, { cle: "c2", statut: "validee" }, { cle: "c3", statut: "validee" }],
    activity_posts: [{ workout_id: "w2", user_id: A, visibility: "private" }],
  };
  assert.deepEqual(await galerieDe(fausseBase(base), MOI, A), [{ id: "g1", workoutId: "w1" }]);
  assert.deepEqual((await galerieDe(fausseBase(base), A, A) as { id: string }[]).map((p) => p.id), ["g1", "g2"], "chez soi, tout");
  assert.equal(await galerieDe(fausseBase(base, (t) => (t === "activity_posts" ? { message: "x" } : null)), MOI, A), null, "séances masquées illisibles : rien ne sort");
  assert.equal(await galerieDe(fausseBase(base, (t) => (t === "seance_photos" ? { message: "x" } : null)), MOI, A), null);
  assert.equal(await galerieDe(fausseBase(base, (t) => (t === "seance_photos" ? { code: "PGRST205", message: "x" } : null)), MOI, A), "absente", "table pas encore créée : ni panne ni « ajoute des photos »");
  assert.equal(urlPhotoSeance("g1"), "/api/seance/photo?id=g1");
});

// ── Les photos du Club ───────────────────────────────────────────────────────
const U = "11111111-1111-4111-8111-111111111111", V = "22222222-2222-4222-8222-222222222222";
const f = (n: number, ext = "jpeg") => `${n}${n}${n}${n}${n}${n}${n}${n}-aaaa-4aaa-8aaa-aaaaaaaaaaaa.${ext}`;
test("une publication ne porte que les photos de son auteur (défaut : elles étaient perdues sans un mot)", () => {
  const mes = [1, 2, 3, 4, 5].map((n) => urlPiece(`${U}/${f(n)}`));
  assert.deepEqual(photosDePublication([mes[0]], U), [mes[0]], "la photo envoyée par /api/upload est acceptée");
  assert.equal(photosDePublication(mes, U).length, MAX_PHOTOS_CLUB);
  assert.deepEqual(photosDePublication([urlPiece(`${V}/${f(1)}`)], U), [], "le fichier d'un AUTRE compte");
  assert.deepEqual(photosDePublication([urlPiece(`${U}/${f(1, "pdf")}`)], U), [], "un PDF n'est pas une photo");
  assert.deepEqual(photosDePublication(["https://evil.example/pixel.gif", "/api/messages/piece?c=../x"], U), [], "adresse extérieure ou chemin forgé");
  assert.deepEqual(photosDePublication([mes[0], mes[0]], U), [mes[0]], "pas de doublon");
  assert.deepEqual(photosDePublication("pas une liste", U), []);
});

testAsync("une photo du Club s'ouvre pour qui voit la publication, et pour personne d'autre", async () => {
  const chemin = `${A}/${f(1)}`;
  const url = urlPiece(chemin);
  const photos_controle = [{ cle: chemin, statut: "validee" }];
  const posts = (visibility: string) => [{ id: "p", user_id: A, visibility, created_at: "2026-12-07", photo_urls: [url] }];
  assert.equal(await photoVueDansClub(fausseBase({ photos_controle, activity_posts: posts("public") }), MOI, chemin), true);
  assert.equal(await photoVueDansClub(fausseBase({ photos_controle, activity_posts: posts("followers") }), MOI, chemin), false, "réservée aux abonnés");
  assert.equal(await photoVueDansClub(fausseBase({ photos_controle, activity_posts: posts("followers"), follows: [{ follower_id: MOI, following_id: A, status: "accepted" }] }), MOI, chemin), true);
  assert.equal(await photoVueDansClub(fausseBase({ photos_controle, activity_posts: posts("followers"), follows: [{ follower_id: MOI, following_id: A, status: "pending" }] }), MOI, chemin), false, "demande en attente");
  assert.equal(await photoVueDansClub(fausseBase({ photos_controle, activity_posts: posts("private") }), MOI, chemin), false);
  assert.equal(await photoVueDansClub(fausseBase({ photos_controle, activity_posts: posts("public"), blocages: [{ bloqueur: A, bloque: MOI }] }), MOI, chemin), false, "un blocage efface tout");
  assert.equal(await photoVueDansClub(fausseBase({ photos_controle, activity_posts: [] }), MOI, chemin), false, "aucune publication ne la porte (photo d'un message)");
  assert.equal(await photoVueDansClub(fausseBase({ photos_controle }, (t) => (t === "activity_posts" ? { message: "x" } : null)), MOI, chemin), null, "panne : on ne sait pas, on refuse");
  assert.equal(await photoVueDansClub(fausseBase({}), A, chemin), true, "son auteur");
});

// ── Les routes et les pages (invariants lus dans le code) ────────────────────
test("la route d'une photo de séance : contrôle d'accès AVANT le fichier, rien en cache partagé", () => {
  const r = code("src/app/api/seance/photo/route.ts");
  const iAcces = r.indexOf("accesSeance(");
  const iFichier = r.indexOf(".download(");
  assert.ok(iAcces > 0 && iFichier > iAcces, "le fichier est lu avant de vérifier que le lecteur voit la séance");
  assert.match(r, /cheminValide\(/);
  assert.match(r, /"Cache-Control": "private/);
  const p = code("src/app/api/seance/photos/route.ts");
  assert.match(p, /if \(!chemin \|\| !chemin\.startsWith\(`\$\{user\.id\}\/`\) \|\| chemin\.endsWith\("\.pdf"\)\)/, "on rattache le fichier d'un autre compte");
  assert.match(p, /from\("workouts"\)\.select\("id"\)\.eq\("id", workoutId\)\.eq\("user_id", user\.id\)/, "on joint une photo à la séance d'un autre");
  assert.match(p, /if \(\(count \?\? 0\) >= MAX_PHOTOS_SEANCE\)/);
  assert.equal(MAX_PHOTOS_SEANCE, 10);
  assert.match(p, /\.delete\(\)\.eq\("id", id\)\.eq\("user_id", user\.id\)/, "on retire la photo d'un autre");
  assert.match(p, /if \(eS\) await journaliserEchec\(/, "un fichier resté stocké doit se voir dans error_logs");
  assert.match(p, /if \(encore\.error \|\| club\.error \|\| messages\.error\) continue;/, "un doute doit garder le fichier");
  assert.match(p, /\.remove\(aSupprimer\)/, "le fichier ne doit partir que si plus rien ne le porte");
});

test("le Club : la publication garde ses photos, et la pièce s'ouvre pour qui voit la publication", () => {
  const post = code("src/app/api/social/post/route.ts");
  assert.match(post, /const photoUrls = photosDePublication\(raw\.photoUrls, user\.id\);/);
  assert.doesNotMatch(post, /storage\/v1\/object\/public/, "l'ancien filtre (stockage PUBLIC) jetait chaque photo");
  const piece = code("src/app/api/messages/piece/route.ts");
  assert.match(piece, /if \(!recu\) \{\s*const vue = await photoVueDansClub\(admin, user\.id, chemin\);\s*if \(vue === null\) \{[^}]*return introuvable\(\); \}\s*recu = vue;/);
  assert.ok(piece.indexOf("photoVueDansClub(") < piece.indexOf("peutOuvrir("), "le contrôle du Club vient avant la décision");
});

test("la page des séances : carte pour l'athlète et ses abonnés seulement", () => {
  const page = code("src/app/dashboard/activites/page.tsx");
  assert.match(page, /enrichirSeances\(admin, moi, new Map\(\[\[lue\.workout\.id, lue\.auteur\.id\]\]\), \{ avecTrace: lue\.mien \|\| lue\.suit \}\)/,
    "un inconnu (compte public, non abonné) verrait la carte, donc le quartier du coureur");
  // Le fil « Amis » ne contient QUE des suivis acceptés (`lireFilAmis`), d'où la carte.
  assert.match(page, /enrichirSeances\(admin, moi, new Map\(fil\.seances\.map\(\(x\) => \[x\.workout\.id, x\.auteur\.id\]\)\), \{ avecTrace: true \}\)/);
  assert.match(code("src/lib/social/seances.ts"), /lireFilAmis[\s\S]*?\.eq\("follower_id", moi\)\.eq\("status", "accepted"\)/, "le fil Amis doit rester limité aux suivis acceptés");
  assert.match(page, /attributionCarte\(CLE_CARTE\)/);
  // La commune suit la règle de la carte : jamais pour un non-abonné d'un compte public.
  assert.match(code("src/lib/social/seanceRiche.ts"), /if \(!opts\.avecTrace\) e\.lieu = null;/, "la commune de départ (souvent le domicile) sortirait vers un inconnu");
  const ph = code("src/app/api/seance/photos/route.ts");
  assert.ok((ph.match(/return panne\(user\.id,/g) ?? []).length >= 4, "un échec des routes photos n'irait pas dans error_logs");
  for (const f of ["src/components/activity/Bandeau.tsx", "src/components/activity/PhotosSeance.tsx", "src/components/activity/BarreSociale.tsx"]) {
    assert.doesNotMatch(code(f), /from "@\/lib\/(social|supabase|journal|intervals)/, `${f} : composant client, aucun module serveur`);
  }
});

test("sans les migrations à la main : ni profil « indisponible », ni bruit dans error_logs, ni synchro ralentie", () => {
  const prof = code("src/app/dashboard/athletes/[id]/page.tsx");
  assert.match(prof, /if \(!estAbsente\(r\.error\)\) return r;\s*return lecteur\.from\("workouts"\)\.select\(COLONNES_ACTIVITE_PUBLIQUE\)/,
    "sans la colonne `title_custom`, tout profil s'afficherait « indisponible »");
  const tr = code("src/lib/intervals/tracks.ts");
  assert.match(tr, /if \(error && !estAbsente\(error\)\)/, "PGRST204 serait journalisé comme une panne");
  assert.match(tr, /if \(communesCherchees < 3\) \{ communesCherchees\+\+; await enregistrerLieu\(/, "la synchro attend l'API Géo pour chaque trace");
  assert.match(code("src/components/activity/PhotosSeance.tsx"), /fd\.append\("file", await reduire\(f\)\);/, "une photo de téléphone dépasse les 4,5 Mo acceptés par Vercel");
});

test("la migration 054 : RLS, propriétaire seulement, images seulement", () => {
  const sql = readFileSync("supabase/migrations/054_seance_appareil_lieu_photos.sql", "utf8");
  assert.match(sql, /alter table public\.seance_photos enable row level security;/);
  assert.match(sql, /\\\.\(jpeg\|png\|gif\|webp\)\$/, "un PDF ou une autre extension passerait");
  assert.match(sql, /for insert with check \(\s*auth\.uid\(\) = user_id\s*and exists \(select 1 from public\.workouts w where w\.id = seance_photos\.workout_id and w\.user_id = auth\.uid\(\)\)/);
  assert.doesNotMatch(sql, /for select using \(true\)/, "les photos d'un autre ne se lisent pas par le client de session");
});

test("les nouveaux textes existent dans les 5 langues, et le texte « jamais de tracé » est parti", () => {
  for (const l of ["fr", "en", "de", "es", "pt"] as const) {
    const L = SOCIAL_I18N[l];
    for (const k of ["partager", "lienCopie", "ajouterPhotos", "galerie", "photoN", "carte", "fermer"] as const) assert.ok(L[k]?.trim(), `${l}.${k}`);
    assert.match(L.photoN, /\{n\}[\s\S]*\{t\}/, `${l}.photoN`);
  }
  assert.doesNotMatch(SOCIAL_I18N.fr.prive, /jamais/, "l'écran promettrait encore que la carte n'est jamais montrée");
});

// ── Résumé ───────────────────────────────────────────────────────────────────
void Promise.all(asynchrones).then(() => {
  console.log(`\n${passed} test(s) séance riche passé(s), ${fails.length} échec(s)`);
  for (const f of fails) console.log(`  ✗ ${f}`);
  if (fails.length) process.exit(1);
});
