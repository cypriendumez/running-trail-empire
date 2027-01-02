/**
 * LES SÉANCES, COMME SUR STRAVA (07/12/2026) — partage d'office aux abonnés, likes,
 * commentaires, @mentions, fil « Amis ».
 *
 * Constaté en base le 07/12/2026 : 0 publication, 0 bravo, 0 commentaire. Ce fichier fige
 * QUI VOIT QUOI : une séance masquée, un compte « moi seul », un blocage, un athlète inscrit
 * à moitié ou un suivi en attente ne doivent jamais laisser passer une séance.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import type { SupabaseClient } from "@supabase/supabase-js";
import { authAccords } from "./aides/accords";
import { accesSeance, estLigneDeSeance, extraireMentions, lireFilAmis, lireSeanceVisible, peutVoirSeance, socialDesSeances, titreSocial, visibilitePostDe } from "../src/lib/social/seances";
import { SOCIAL_I18N, phraseAimes } from "../src/components/activity/socialI18n";
import { construirePanneau, lienSocial } from "../src/lib/notifications/panneau";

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

// ── Règles pures ────────────────────────────────────────────────────────────
const BASE_VOIR = { soiMeme: false, prive: false, etat: "suivi" as const, reglage: "tous" as const, bloque: false, athleteVisible: true, seanceMasquee: false };
test("qui voit la séance d'un autre", () => {
  assert.equal(peutVoirSeance(BASE_VOIR), true);
  assert.equal(peutVoirSeance({ ...BASE_VOIR, seanceMasquee: true }), false, "une séance masquée ne se voit pas");
  assert.equal(peutVoirSeance({ ...BASE_VOIR, bloque: true }), false, "un blocage efface tout");
  assert.equal(peutVoirSeance({ ...BASE_VOIR, athleteVisible: false }), false, "athlète masqué ou inscrit à moitié");
  assert.equal(peutVoirSeance({ ...BASE_VOIR, reglage: "moi" }), false, "« moi seul » coupe le partage");
  assert.equal(peutVoirSeance({ ...BASE_VOIR, reglage: "abonnes", etat: "aucun" }), false, "réservé aux abonnés");
  assert.equal(peutVoirSeance({ ...BASE_VOIR, prive: true, etat: "attente" }), false, "compte privé, demande en attente");
  assert.equal(peutVoirSeance({ ...BASE_VOIR, soiMeme: true, reglage: "moi", seanceMasquee: true }), true, "chez soi, toujours");
  assert.equal(visibilitePostDe("tous"), "public");
  assert.equal(visibilitePostDe("abonnes"), "followers");
  assert.equal(visibilitePostDe("moi"), "private");
});

test("@mentions : le plus long nom, sans accents ni majuscules, jamais un inconnu", () => {
  const reseau = [{ id: "m", nom: "Marie" }, { id: "mc", nom: "Marie Claire" }, { id: "p", nom: "Paula" }, { id: "e", nom: "Élodie" }];
  assert.deepEqual(extraireMentions("Bravo @Marie Claire !", reseau), ["mc"]);
  assert.deepEqual(extraireMentions("@marie et @elodie, on y va ?", reseau), ["m", "e"]);
  assert.deepEqual(extraireMentions("@Paul tu viens ?", [{ id: "pl", nom: "Paul" }, ...reseau]), ["pl"]);
  assert.deepEqual(extraireMentions("@Pau", reseau), [], "un nom incomplet ne mentionne personne");
  assert.deepEqual(extraireMentions("@Paulette", [{ id: "pl", nom: "Paul" }]), [], "« @Paul » ne mentionne pas « Paulette »");
  assert.deepEqual(extraireMentions("@Marie @Marie", reseau), ["m"], "une seule notification par personne");
  assert.deepEqual(extraireMentions("@Inconnu", reseau), []);
  assert.deepEqual(extraireMentions("écris à courriel@marie.fr", reseau), [], "une adresse électronique n'est pas une mention");
});

test("les titres de notification existent dans les 5 langues et nomment l'auteur", () => {
  for (const l of ["fr", "en", "de", "es", "pt"] as const) {
    for (const g of ["aime", "commente", "mentionne"] as const) assert.match(titreSocial(l, g, "Zoé"), /Zoé/);
    assert.ok(SOCIAL_I18N[l].amis && SOCIAL_I18N[l].aimer && SOCIAL_I18N[l].prive, `textes ${l}`);
  }
});

// ── Une fausse base qui APPLIQUE les filtres (eq, in, order, range, maybeSingle) ─
type Ligne = Record<string, unknown>;
function fausseBase(tables: Record<string, Ligne[]>, accords: Parameters<typeof authAccords>[0] = {}): SupabaseClient {
  return {
    auth: authAccords(accords),
    from(table: string) {
      const filtres: ((l: Ligne) => boolean)[] = [];
      let tri: { col: string; asc: boolean } | null = null;
      let borne: [number, number] | null = null;
      const lignes = () => {
        let l = (tables[table] ?? []).filter((r) => filtres.every((f) => f(r)));
        if (tri) { const { col, asc } = tri; l = [...l].sort((a, b) => (String(a[col]) < String(b[col]) ? -1 : String(a[col]) > String(b[col]) ? 1 : 0) * (asc ? 1 : -1)); }
        if (borne) l = l.slice(borne[0], borne[1] + 1);
        return l;
      };
      const q: Record<string, unknown> = {
        select: () => q, or: () => q,
        eq: (c: string, v: unknown) => { filtres.push((r) => r[c] === v); return q; },
        in: (c: string, v: unknown[]) => { filtres.push((r) => v.includes(r[c])); return q; },
        not: (c: string, op: string, v: string) => {
          assert.equal(op, "in");
          const exclus = v.replace(/^\(|\)$/g, "").split(",");
          filtres.push((r) => !exclus.includes(String(r[c]))); return q;
        },
        order: (c: string, o?: { ascending?: boolean }) => { tri ??= { col: c, asc: o?.ascending !== false }; return q; },
        range: (a: number, b: number) => { borne = [a, b]; return q; },
        limit: (n: number) => { borne = [0, n - 1]; return q; },
        maybeSingle: () => Promise.resolve({ data: lignes()[0] ?? null, error: null }),
        then: (ok: (v: unknown) => unknown, ko?: (e: unknown) => unknown) => Promise.resolve({ data: lignes(), error: null }).then(ok, ko),
      };
      return q;
    },
  } as unknown as SupabaseClient;
}

const MOI = "moi", A = "a", B = "b", C = "c", D = "d", E = "e", F = "f", G = "g", X = "x";
const reglage = (id: string, data: Ligne) => ({ user_id: id, type: "user_settings", data });
const seance = (id: string, user_id: string, date: string) => ({ id, user_id, date, title: "Footing", type: "Run", sport: "Run", distance_km: 8, duration_seconds: 2400, elevation_gain_m: 40 });
const BASE: Record<string, Ligne[]> = {
  follows: [
    { follower_id: MOI, following_id: A, status: "accepted" },
    { follower_id: MOI, following_id: B, status: "pending" },
    { follower_id: MOI, following_id: C, status: "accepted" },
    { follower_id: MOI, following_id: D, status: "accepted" },
    { follower_id: MOI, following_id: E, status: "accepted" },
    { follower_id: MOI, following_id: F, status: "accepted" },
  ],
  blocages: [{ bloqueur: D, bloque: MOI }],
  notifications: [reglage(C, { activitesVisibles: "moi" }), reglage(F, { activitesVisibles: "abonnes", detailsMasques: ["duree"] })],
  athletes_publics: [A, B, C, D, F, G, X, MOI].map((id) => ({ id, full_name: id.toUpperCase(), avatar_url: null, onboarding_completed: true }))
    .concat([{ id: E, full_name: "E", avatar_url: null, onboarding_completed: false }]),
  profiles: [{ id: G, is_private: true }],
  workouts: [
    seance("wa1", A, "2026-12-06"), seance("wa2", A, "2026-12-05"), seance("wb", B, "2026-12-06"), seance("wc", C, "2026-12-06"),
    seance("wd", D, "2026-12-06"), seance("we", E, "2026-12-06"), seance("wf", F, "2026-12-04"), seance("wg", G, "2026-12-06"), seance("wm", MOI, "2026-12-06"),
  ],
  activity_posts: [
    { id: "pa1", workout_id: "wa1", user_id: A, visibility: "public", kudos_count: 3, comments_count: 1 },
    { id: "pa2", workout_id: "wa2", user_id: A, visibility: "private", kudos_count: 0, comments_count: 0 },
  ],
  post_kudos: [
    { post_id: "pa1", user_id: MOI, created_at: "2026-12-06T10:00:00Z" },
    { post_id: "pa1", user_id: X, created_at: "2026-12-06T09:00:00Z" },
    { post_id: "pa1", user_id: D, created_at: "2026-12-06T08:00:00Z" },
  ],
};

testAsync("fil « Amis » : suivis acceptés seulement, ni masqué, ni « moi seul », ni bloqué, ni inscrit à moitié", async () => {
  const fil = await lireFilAmis(fausseBase(BASE), MOI, 0, 15);
  assert.ok(fil);
  assert.deepEqual(fil.seances.map((s) => s.workout.id), ["wa1", "wf"]);
  assert.equal(fil.suivis, 5, "les suivis ACCEPTÉS (la demande en attente ne compte pas)");
  const f = fil.seances.find((s) => s.workout.id === "wf")!;
  assert.equal(f.workout.duration_seconds, null, "la durée masquée par l'auteur ne quitte pas le serveur");
  assert.equal(f.workout.sans_allure, true);
  assert.equal("user_id" in f.workout, false);
  const a = fil.seances[0].social;
  assert.equal(a.aime, true, "j'ai aimé cette séance");
  assert.equal(a.kudos, 3);
  assert.deepEqual(a.aimeurs.map((x) => x.id), [X], "ni moi ni un bloqué parmi les aimeurs affichés");
  assert.equal(a.nbAimeurs, 1, "« Aimé par X » : ni moi ni le bloqué dans le compte");
});

testAsync("accès à une séance : invisible = introuvable (404), jamais un refus qui trahit", async () => {
  const db = fausseBase(BASE);
  assert.equal((await accesSeance(db, MOI, "wa1")).ok, true);
  assert.deepEqual(await accesSeance(db, MOI, "wa2"), { ok: false, statut: 404 }, "séance masquée par son auteur");
  assert.deepEqual(await accesSeance(db, MOI, "wc"), { ok: false, statut: 404 }, "« moi seul »");
  assert.deepEqual(await accesSeance(db, MOI, "wd"), { ok: false, statut: 404 }, "il m'a bloqué");
  assert.deepEqual(await accesSeance(db, MOI, "we"), { ok: false, statut: 404 }, "inscription inachevée");
  assert.deepEqual(await accesSeance(db, MOI, "wg"), { ok: false, statut: 404 }, "compte privé non suivi");
  assert.deepEqual(await accesSeance(db, MOI, "inconnue"), { ok: false, statut: 404 });
  const moi = await accesSeance(db, MOI, "wm");
  assert.ok(moi.ok && moi.soiMeme);
  const social = await socialDesSeances(db, MOI, ["wm"]);
  assert.equal(social?.get("wm"), undefined, "une séance jamais touchée n'a pas de ligne : 0 like n'est pas une panne");
});

test("« Aimé par » : bloqués exclus du compte, pluriel juste, rien à dire = rien", () => {
  const L = SOCIAL_I18N.fr;
  const f = (nom: string) => ({ nom });
  assert.equal(phraseAimes(L, { nbAimeurs: 0, aimeurs: [], mien: false, aime: false }), L.premier);
  assert.equal(phraseAimes(L, { nbAimeurs: 0, aimeurs: [], mien: true, aime: false }), null, "ma séance sans like : rien");
  assert.equal(phraseAimes(L, { nbAimeurs: 0, aimeurs: [], mien: false, aime: true }), null, "je suis le seul : rien");
  assert.equal(phraseAimes(L, { nbAimeurs: 1, aimeurs: [f("Léa")], mien: true, aime: false }), "Aimé par Léa");
  assert.equal(phraseAimes(L, { nbAimeurs: 2, aimeurs: [f("Léa"), f("Tom")], mien: true, aime: false }), "Aimé par Léa et Tom");
  assert.equal(phraseAimes(L, { nbAimeurs: 5, aimeurs: [f("Léa"), f("Tom"), f("Max")], mien: false, aime: true }), "Aimé par Léa et 4 autres");
});

test("une ligne de séance (vide) n'est pas une publication du Club", () => {
  assert.equal(estLigneDeSeance({ body: null, photo_urls: [] }), true);
  assert.equal(estLigneDeSeance({ body: "  ", photo_urls: null }), true);
  assert.equal(estLigneDeSeance({ body: "Belle sortie", photo_urls: [] }), false);
  assert.equal(estLigneDeSeance({ body: null, photo_urls: ["https://x/y.jpg"] }), false);
  // Les anciennes routes ignorent ces lignes : elles suivent le réglage COURANT ailleurs.
  assert.match(code("src/app/api/social/feed/route.ts"), /\.filter\(\(p\) => !estLigneDeSeance\(p\) && canSee\(/);
  const it = code("src/app/api/social/interact/route.ts");
  assert.equal((it.match(/if \(!post \|\| estLigneDeSeance\(post\)\) return NextResponse\.json\(\{ error: "Publication introuvable" \}, \{ status: 404 \}\)/g) ?? []).length, 2, "like, commentaire ET lecture des commentaires");
  // La ligne créée d'office ne fige aucune visibilité publique.
  assert.match(code("src/app/api/social/seance/route.ts"), /const VISIBILITE_AUTO = "followers" as const;/);
});

testAsync("fil « Amis » paginé : pas de doublon ni de trou malgré une séance masquée", async () => {
  const base = { ...BASE, workouts: [...BASE.workouts,
    seance("wa3", A, "2026-12-03"), seance("wa4", A, "2026-12-02"), seance("wa5", A, "2026-12-01")] };
  const db = fausseBase(base);
  const vus: string[] = [];
  for (let p = 0; p < 5; p++) {
    const fil = await lireFilAmis(db, MOI, p, 2);
    assert.ok(fil);
    vus.push(...fil.seances.map((s) => s.workout.id));
    if (!fil.reste) break;
  }
  assert.deepEqual(vus, ["wa1", "wf", "wa3", "wa4", "wa5"], "chaque séance visible une fois, dans l'ordre");
});

testAsync("publication écrite « abonnés » : un non-abonné ne la lit pas par cette route ; la ligne vide ne restreint rien", async () => {
  const db = fausseBase({ ...BASE, profiles: [...BASE.profiles, { id: X, is_private: false }],
    workouts: [...BASE.workouts, seance("wx", X, "2026-12-06"), seance("wx2", X, "2026-12-05")],
    activity_posts: [...BASE.activity_posts,
      { id: "px", workout_id: "wx", user_id: X, visibility: "followers", body: "Réservé à mes abonnés", photo_urls: [] },
      { id: "px2", workout_id: "wx2", user_id: X, visibility: "followers", body: null, photo_urls: [] }],
  });
  assert.deepEqual(await accesSeance(db, MOI, "wx"), { ok: false, statut: 404 }, "comme `canSee` dans le Club");
  const vide = await accesSeance(db, MOI, "wx2");
  assert.ok(vide.ok && vide.post?.vide === true, "la ligne créée par un like suit le réglage « tous » de l'auteur");
  const suiveur = fausseBase({ ...BASE, profiles: [...BASE.profiles, { id: X, is_private: false }], follows: [...BASE.follows, { follower_id: MOI, following_id: X, status: "accepted" }],
    workouts: [...BASE.workouts, seance("wx", X, "2026-12-06")],
    activity_posts: [{ id: "px", workout_id: "wx", user_id: X, visibility: "followers", body: "Réservé", photo_urls: [] }] });
  assert.equal((await accesSeance(suiveur, MOI, "wx")).ok, true, "un abonné la voit");
});

test("publication écrite : ni rétrogradée par « montrer », ni bloquée par la ligne d'un like", () => {
  const r = code("src/app/api/social/seance/route.ts");
  assert.match(r, /if \(acces\.post && !acces\.post\.vide\) return NextResponse\.json\(\{ error: "Séance publiée dans le Club[^}]*motif: "publiee" \}, \{ status: 409 \}\)/);
  assert.ok(r.indexOf('motif: "publiee"') < r.indexOf('const visibility: "followers" | "private"'), "refus AVANT toute écriture");
  assert.match(r, /visibility: acces\.post && \(!acces\.post\.vide \|\| acces\.post\.visibility === "private"\) \? acces\.post\.visibility : visibiliteNeuve \}/,
    "le droit de commenter ne dépend pas de l'ordre des interactions");
  const pub = code("src/app/api/social/post/route.ts");
  assert.match(pub, /if \(ligne && String\(ligne\.user_id\) === user\.id && estLigneDeSeance\(ligne\)\) \{/);
  assert.match(pub, /\.update\(\{ body, visibility, photo_urls: photoUrls \}\)\.eq\("id", ligne\.id\)\.eq\("user_id", user\.id\);\s*if \(eU\)/);
  assert.match(pub, /if \(!body && photoUrls\.length === 0\) \{\s*return NextResponse\.json\(\{ error: "Ajoute un mot ou une photo/);
  assert.ok(pub.indexOf("estLigneDeSeance(ligne)") < pub.indexOf('.insert({ user_id: user.id, workout_id: workoutId'), "compléter AVANT d'insérer");
});

test("la route : l'accès d'abord, pas de like à soi, modération, compte privé, mentions vérifiées", () => {
  const r = code("src/app/api/social/seance/route.ts");
  const post = r.slice(r.indexOf("export async function POST"));
  const acces = post.indexOf("await accesSeance(admin, user.id, workoutId)");
  assert.ok(acces > 0, "POST contrôle l'accès");
  for (const ecriture of [".insert(", ".delete(", ".update(", "assurerPost("]) {
    const i = post.indexOf(ecriture);
    assert.ok(i > acces, `${ecriture} avant le contrôle d'accès`);
  }
  assert.match(post, /if \(acces\.soiMeme\) return NextResponse\.json\(\{ error: "Tu ne peux pas aimer ta propre séance\." \}/);
  assert.match(post, /const v = verdictGrossierete\(texte\);\s*if \(!v\.propre\)/);
  assert.match(post, /if \(!autorise\) return NextResponse\.json\([^)]*\{ status: 403 \}\)/);
  assert.match(post, /const a = await accesSeance\(admin, id, workoutId\);\s*if \(a\.ok\) verifies\.push\(id\);/, "on ne notifie pas une mention qui ne voit pas la séance");
  assert.match(post, /if \(!acces\.soiMeme\) return NextResponse\.json\(\{ error: "Séance introuvable" \}, \{ status: 404 \}\)/, "seul l'auteur masque sa séance");
  assert.match(post, /String\(\(c as \{ user_id: string \}\)\.user_id\) !== user\.id && !acces\.soiMeme\)\) return NextResponse\.json\(\{ error: "Commentaire introuvable" \}/, "on ne supprime que son commentaire, ou ceux de sa séance");
  assert.match(post, /if \(!eN && !dejaNotifie\?\.length\) await notifierSocial\(/, "un like remis ne renotifie pas");
  const lib = code("src/lib/social/seances.ts");
  assert.match(lib, /if \(error\) await journaliserEchec\(admin, \{ source: "social"/, "une notification ratée est journalisée");
  assert.match(lib, /filter\(\(id\) => id !== o\.de\)/, "on ne se notifie pas soi-même");
  // 07/12/2026, choix de Cyprien : la carte entière aux ABONNÉS (suivi accepté), sauf si
  // l'athlète la masque. Les détails et la carte sont filtrés côté serveur (`enrichirSeances`,
  // figé dans tests/seance-riche.test.ts) ; la carte d'un ami passe par `ligneDe`.
  const page = code("src/app/dashboard/activites/page.tsx");
  assert.match(page, /\{fil\.seances\.map\(\(x\) => <CarteSeanceAmi key=\{x\.workout\.id\} seance=\{x\} e=\{enrichi\.get\(x\.workout\.id\) \?\? ENRICHI_VIDE\} /, "le fil Amis passe par les données filtrées");
  assert.match(page, /const ligne = ligneDe\(w as Brut, e, auteur, lang\);/);
  assert.doesNotMatch(code("src/components/activity/BarreSociale.tsx"), /from "@\/lib\/(social|supabase)/, "composant client : aucun module serveur");
});

testAsync("séance ouverte depuis une notification : mêmes règles que le fil", async () => {
  const db = fausseBase(BASE);
  const a = await lireSeanceVisible(db, MOI, "wa1");
  assert.ok(a && a !== "introuvable");
  assert.equal(a.mien, false);
  assert.equal(a.auteur.id, A);
  assert.equal(a.social.nbAimeurs, 1);
  for (const id of ["wa2", "wc", "wd", "we", "wg", "inconnue"]) assert.equal(await lireSeanceVisible(db, MOI, id), "introuvable", id);
  const f = await lireSeanceVisible(db, MOI, "wf");
  assert.ok(f && f !== "introuvable");
  assert.equal(f.workout.duration_seconds, null, "la durée masquée par l'auteur ne sort pas");
  // Une panne n'est pas « introuvable » : la base qui répond une erreur → null (message de panne).
  // `apres` : la table répond normalement ses `apres` premiers appels, puis tombe en panne.
  const enPanne = (table: string, apres = 0): SupabaseClient => {
    const vraie = fausseBase(BASE) as unknown as { from: (t: string) => Record<string, unknown> };
    let appels = 0;
    return { auth: authAccords(), from(t: string) {
      const q = vraie.from(t);
      if (t !== table || appels++ < apres) return q;
      const ko = { data: null, error: { message: "panne" } };
      const p: Record<string, unknown> = new Proxy(q, { get: (o, k) =>
        k === "then" ? (ok: (v: unknown) => unknown) => Promise.resolve(ko).then(ok)
        : k === "maybeSingle" ? () => Promise.resolve(ko)
        : typeof o[k as string] === "function" ? (...a: unknown[]) => { (o[k as string] as (...x: unknown[]) => unknown)(...a); return p; } : o[k as string] });
      return p;
    } } as unknown as SupabaseClient;
  };
  assert.equal(await lireSeanceVisible(enPanne("follows"), MOI, "wa1"), null, "panne pendant le contrôle d'accès");
  assert.equal(await lireSeanceVisible(enPanne("workouts", 1), MOI, "wa1"), null, "panne à la lecture de la séance (après le contrôle)");
  assert.deepEqual(await accesSeance(enPanne("follows"), MOI, "wa1"), { ok: false, statut: 503 });
  const m = await lireSeanceVisible(db, F, "wf");
  assert.ok(m && m !== "introuvable");
  assert.equal(m.mien, true);
  assert.equal(m.workout.duration_seconds, 2400, "l'auteur voit sa propre durée");
  // La fausse base ignore la liste de colonnes : c'est la requête qui la porte.
  assert.match(code("src/lib/social/seances.ts"), /admin\.from\("workouts"\)\.select\(COLONNES_ACTIVITE_PUBLIQUE\)\.eq\("id", workoutId\)\.maybeSingle\(\)/, "colonnes publiques seulement");
});

test("notification sociale cliquable : elle mène à la séance, et à rien d'autre", () => {
  const u = "0f8fad5b-d9cb-469f-a165-70867728950e";
  assert.equal(lienSocial({ type: "social", workout_id: u }), `/dashboard/activites?seance=${u}`);
  assert.equal(lienSocial({ type: "social", workout_id: u.toUpperCase() }), `/dashboard/activites?seance=${u}`);
  assert.equal(lienSocial({ type: "social", workout_id: "//evil.com" }), null);
  assert.equal(lienSocial({ type: "social", workout_id: null }), null);
  assert.equal(lienSocial({ type: "coach_message", workout_id: u }), null);
  const lib = { planMaj: "Plan", seances: (n: number) => `${n}` };
  const [e] = construirePanneau([{ id: "n1", type: "social", title: "Léa a aimé ta séance", body: null, read: false, created_at: "2026-12-07T10:00:00Z", workout_id: u }], lib);
  assert.equal(e.lien, `/dashboard/activites?seance=${u}`);
  const [p] = construirePanneau([{ id: "n2", type: "coach_session", title: "Footing", body: null, read: false, created_at: "2026-12-07T10:00:00Z" }], lib);
  assert.equal(p.lien, null);
  assert.match(code("src/app/api/notifications/route.ts"), /\.select\("id, type, title, body, read, created_at, date:data->>date, ia:data->>ia, workout_id:data->>workout_id"\)/);
  assert.match(code("src/components/layout/TopBar.tsx"), /\{e\.lien \? \(\s*<Link href=\{e\.lien\} onClick=\{\(\) => setOpenNotif\(false\)\}/);
  const page = code("src/app/dashboard/activites/page.tsx");
  assert.match(page, /const workoutId = estUuid\(brut\) \? brut : null;\s*const admin = createAdminClient\(\);\s*const lue = workoutId \? await lireSeanceVisible\(admin, moi, workoutId\) : "introuvable";/,
    "un identifiant qui n'est pas un UUID n'interroge pas la base (sinon : « panne » à tort)");
  assert.match(page, /\{lue === null \? \(\s*<div[^>]*>\s*<AlertTriangle[^>]*\/>\s*<p className="text-sm text-amber-900">\{S\.seancePanne\}<\/p>/, "une panne se dit comme une panne de CETTE séance");
});

test("commentaires : 10 par minute et par athlète, AVANT toute écriture", () => {
  const r = code("src/app/api/social/seance/route.ts");
  assert.match(r, /const COMMENTAIRES_PAR_MINUTE = 10;/);
  assert.match(r, /if \(!\(await autoriserPartage\(admin, `commentaire:\$\{user\.id\}`, COMMENTAIRES_PAR_MINUTE, 60_000\)\)\) \{\s*return NextResponse\.json\(\{[^}]*motif: "debit" \}, \{ status: 429 \}\)/);
  const c = r.indexOf('if (action === "commenter")');
  assert.ok(r.indexOf("if (!autorise) return", c) < r.indexOf("autoriserPartage(admin, `commentaire:", c), "un commentaire refusé ne consomme pas la limite");
  const lim = r.indexOf("autoriserPartage(admin, `commentaire:");
  assert.ok(c > 0 && lim > c && lim < r.indexOf('from("post_comments").insert(', c), "la limite tombe avant l'insertion");
  assert.match(code("src/components/activity/BarreSociale.tsx"), /r\?\.status === 429 \? L\.tropVite/, "le coureur lit pourquoi, dans sa langue");
});

Promise.all(asynchrones).then(() => {
  console.log(`\n${passed} test(s) social des séances passé(s), ${fails.length} échec(s)`);
  if (fails.length) { for (const f of fails) console.log("  ✗ " + f); process.exit(1); }
});
