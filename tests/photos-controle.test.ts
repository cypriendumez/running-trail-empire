/**
 * UNE PHOTO N'EST VISIBLE DES AUTRES QU'APRÈS VALIDATION (02/01/2027, règle Apple 1.2).
 *
 * Défaut : les textes passaient par un filtre, les photos (séance, Club, profil) partaient en
 * ligne sans aucun contrôle. Ce fichier fige : cachée par défaut, cachée si la base se tait,
 * toujours vue de son auteur, et aucune photo absente de la file de l'éditeur.
 *
 *   npx tsx tests/photos-controle.test.ts
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import type { SupabaseClient } from "@supabase/supabase-js";
import { authAccords } from "./aides/accords";

process.exitCode = 1; // remis à 0 par le résumé : un arrêt en route ne passe pas pour un succès
process.env.ADMIN_EMAILS = "editeur@exemple.test";
const mails: string[] = [];
const poser = (module: string, exports: object) => { const c = require.resolve(module); require.cache[c] = { id: c, filename: c, loaded: true, exports } as never; };
poser("../src/lib/email/envoyer", { envoyerEmail: async (source: string) => { mails.push(source); return { ok: true, id: null }; } });

type Ligne = Record<string, unknown>;
type Err = { code?: string; message: string };
const PK: Record<string, string> = { photos_controle: "cle" };
/** Une fausse base AVEC ÉTAT, qui applique les filtres et RETOURNE ses erreurs, et un faux stockage. */
function base(tables: Record<string, Ligne[]>, fichiers: Record<string, string[]> = {}, panne: (t: string, action: string) => Err | null = () => null) {
  const admin = {
    auth: authAccords(),
    from(t: string) {
      const filtres: ((l: Ligne) => boolean)[] = []; let action = "select", rendu = false, v: Ligne = {}, borne = Infinity, de = 0;
      const faire = () => {
        const e = panne(t, action); if (e) return { data: null, error: e };
        const table = (tables[t] ??= []); const vus = table.filter((l) => filtres.every((f) => f(l)));
        if (action === "insert") { table.push({ created_at: new Date().toISOString(), ...v }); return { data: null, error: null }; }
        if (action === "upsert") { const k = PK[t]; const d = table.find((l) => l[k] === v[k]); if (d) Object.assign(d, v); else table.push({ ...v }); return { data: null, error: null }; }
        if (action === "update") { vus.forEach((l) => Object.assign(l, v)); return { data: rendu ? vus.map((l) => ({ ...l })) : null, error: null }; }
        if (action === "delete") { tables[t] = table.filter((l) => !vus.includes(l)); return { data: null, error: null }; }
        return { data: vus.slice(de, de + borne).map((l) => ({ ...l })), error: null };
      };
      const q: Record<string, unknown> = {
        select: () => { rendu = true; return q; }, order: () => q,
        eq: (c: string, x: unknown) => { filtres.push((l) => l[c] === x); return q; },
        neq: (c: string, x: unknown) => { filtres.push((l) => l[c] !== x); return q; },
        in: (c: string, x: unknown[]) => { filtres.push((l) => x.includes(l[c])); return q; },
        or: () => q,
        contains: (c: string, x: unknown[]) => { filtres.push((l) => Array.isArray(l[c]) && x.every((y) => (l[c] as unknown[]).includes(y))); return q; },
        limit: (n: number) => { borne = n; return q; },
        range: (a: number, b: number) => { de = a; borne = b - a + 1; return q; },
        maybeSingle: async () => { const r = faire(); return { ...r, data: (r.data as Ligne[] | null)?.[0] ?? null }; },
        then: (ok: (r: unknown) => unknown, ko?: (e: unknown) => unknown) => Promise.resolve().then(faire).then(ok, ko),
      };
      for (const a of ["insert", "upsert", "update", "delete"]) q[a] = (x: Ligne = {}) => { action = a; v = x; return q; };
      return q;
    },
    storage: {
      getBucket: async (id: string) => ({ data: { id, public: id === "avatars" }, error: null }),
      from: (seau: string) => {
        const l = () => (fichiers[seau] ??= []);
        return {
          upload: async (c: string) => { const e = panne(`seau:${seau}`, "upload"); if (e) return { error: e }; if (!l().includes(c)) l().push(c); return { error: null }; },
          download: async (c: string) => (l().includes(c) ? { data: new Blob(["x"], { type: "image/jpeg" }), error: null } : { data: null, error: { message: "absent" } }),
          remove: async (cs: string[]) => { fichiers[seau] = l().filter((x) => !cs.includes(x)); return { error: null }; },
          getPublicUrl: (c: string) => ({ data: { publicUrl: `https://x.supabase.co/storage/v1/object/public/${seau}/${c}` } }),
        };
      },
    },
  };
  return { admin: admin as unknown as SupabaseClient, tables, fichiers };
}
const A = "aaaaaaaa-1111-4111-8111-111111111111", MOI = "bbbbbbbb-2222-4222-8222-222222222222", ED = "cccccccc-3333-4333-8333-333333333333";
const fichier = (u: string, n: number) => `${u}/${String(n).repeat(8)}-aaaa-4aaa-8aaa-aaaaaaaaaaaa.jpeg`;
const PANNE = { code: "57014", message: "timeout" }, ABSENTE = { code: "PGRST205", message: "absente" };
const code = (f: string) => readFileSync(f, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");

let passed = 0; const fails: string[] = [];
async function test(nom: string, fn: () => void | Promise<void>) {
  try { await fn(); passed++; console.log("  ✓ " + nom); }
  catch (e) { fails.push(nom); console.log("  ✗ " + nom + "\n      " + (e as Error).message); }
}

void (async () => {
  const { decisionsPhotos, photoValidee, photoProfilEnCours, photoRetenue } = await import("../src/lib/moderation/photosControle");
  const { lirePhotosAControler, annulerDecision, deciderPhoto, deposerPhotoProfil, prevenirPhotoAControler, cheminAvatar } = await import("../src/lib/moderation/filePhotos");
  const { enrichirSeances, galerieDe } = await import("../src/lib/social/seanceRiche");
  const { avecPhotosValidees, photoVueDansClub } = await import("../src/lib/social/photosClub");
  const { urlPiece } = await import("../src/lib/messages/piecesJointes");
  const c = [0, 1, 2, 3, 4].map((n) => fichier(A, n));

  await test("sans décision, table absente ou refus : pas validée ; base en panne : on ne sait pas", async () => {
    const avec = (statut?: string) => base({ photos_controle: statut ? [{ cle: c[1], statut }] : [] }).admin;
    assert.equal(await photoValidee(avec("validee"), c[1]), true);
    for (const s of [undefined, "attente", "refusee", "n'importe quoi"]) assert.equal(await photoValidee(avec(s), c[1]), false, String(s));
    assert.equal(await photoValidee(base({}, {}, () => ABSENTE).admin, c[1]), false);
    assert.equal(await photoValidee(base({}, {}, () => PANNE).admin, c[1]), null);
    const beaucoup = Array.from({ length: 130 }, (_, i) => ({ cle: `k${i}`, statut: "validee" }));
    assert.equal((await decisionsPhotos(base({ photos_controle: beaucoup }).admin, beaucoup.map((b) => b.cle)))?.size, 130, "des décisions perdues entre deux paquets");
  });

  const seances = (statuts: Ligne[], panne?: (t: string) => Err | null) => base({
    workouts: [{ id: "wa", user_id: A }, { id: "wm", user_id: MOI }],
    seance_photos: [1, 2, 3].map((n) => ({ id: `p${n}`, workout_id: "wa", user_id: A, chemin: c[n] })),
    photos_controle: statuts, notifications: [], activity_posts: [],
  }, {}, (t) => panne?.(t) ?? null).admin;
  const DEC = [{ cle: c[1], statut: "validee" }, { cle: c[2], statut: "refusee" }];

  await test("séance et galerie : les autres ne voient que la photo validée, l'auteur voit tout avec le statut", async () => {
    const autre = (await enrichirSeances(seances(DEC), MOI, new Map([["wa", A]]))).get("wa")!;
    assert.deepEqual(autre.photos, [{ id: "p1" }]);
    const auteur = (await enrichirSeances(seances(DEC), A, new Map([["wa", A]]))).get("wa")!;
    assert.deepEqual(auteur.photos, [{ id: "p1" }, { id: "p2", statut: "refusee" }, { id: "p3", statut: "attente" }]);
    assert.deepEqual((await galerieDe(seances(DEC), MOI, A) as { id: string }[]).map((p) => p.id), ["p1"]);
    assert.deepEqual((await galerieDe(seances(DEC), "", A) as { id: string }[]).map((p) => p.id), ["p1"], "« voir comme un autre » montre une photo cachée");
    assert.equal((await galerieDe(seances(DEC), A, A) as unknown[]).length, 3);
  });

  await test("décisions illisibles : aucune photo d'un autre, et la panne se dit", async () => {
    const panne = (t: string) => (t === "photos_controle" ? PANNE : null);
    const autre = (await enrichirSeances(seances(DEC, panne), MOI, new Map([["wa", A]]))).get("wa")!;
    assert.deepEqual(autre.photos, []); assert.equal(autre.panne, true);
    assert.equal((await enrichirSeances(seances(DEC, panne), A, new Map([["wa", A]]))).get("wa")!.photos.length, 3, "l'auteur garde ses photos");
    assert.equal(await galerieDe(seances(DEC, panne), MOI, A), null);
  });

  await test("Club : photo en attente retirée chez les autres, publication sans texte avec ; adresse extérieure jamais", async () => {
    const b = base({ photos_controle: DEC }).admin;
    const posts = [
      { id: "1", user_id: A, body: "Salut", photo_urls: [urlPiece(c[1]), urlPiece(c[3]), "https://evil.example/x.gif"] },
      { id: "2", user_id: A, body: "", photo_urls: [urlPiece(c[3])] },
      { id: "3", user_id: A, body: "Texte seul", photo_urls: [] },
      { id: "4", user_id: A, body: "Mot", photo_urls: [urlPiece(c[2])] },
    ];
    const vus = (await avecPhotosValidees(b, MOI, posts))!;
    assert.deepEqual(vus.map((p) => [p.id, p.photo_urls]), [["1", [urlPiece(c[1])]], ["3", []], ["4", []]]);
    const siens = (await avecPhotosValidees(b, A, posts))!;
    assert.equal(siens.length, 4); assert.deepEqual(siens[3].photos_statut, { [urlPiece(c[2])]: "refusee" });
    assert.equal(await avecPhotosValidees(base({}, {}, () => PANNE).admin, MOI, posts), null);
    const club = (d: Ligne[], p?: Err) => base({ photos_controle: d, blocages: [], activity_posts: [{ id: "p", user_id: A, visibility: "public", created_at: "2027-01-01", photo_urls: [urlPiece(c[1])] }] }, {}, (t) => (p && t === "photos_controle" ? p : null)).admin;
    assert.equal(await photoVueDansClub(club(DEC), MOI, c[1]), true);
    assert.equal(await photoVueDansClub(club([]), MOI, c[1]), false, "l'adresse du fichier ouvre une photo pas validée");
    assert.equal(await photoVueDansClub(club(DEC, PANNE), MOI, c[1]), null);
    assert.equal(await photoVueDansClub(club([]), A, c[1]), true, "son auteur");
  });

  const AVATAR = `https://x.supabase.co/storage/v1/object/public/avatars/${A}/avatar.jpg`;
  const monde = (plus: Partial<Record<string, Ligne[]>> = {}) => ({
    photos_controle: [] as Ligne[], notifications: [] as Ligne[], error_logs: [] as Ligne[],
    profiles: [{ id: A, full_name: "Ada", avatar_url: null }] as Ligne[],
    seance_photos: [{ id: "p1", chemin: c[1], user_id: A, workout_id: "w1", created_at: "2027-01-02T10:00:00Z" }] as Ligne[],
    activity_posts: [{ id: "a", user_id: A, workout_id: null, visibility: "followers", photo_urls: [urlPiece(c[2])], created_at: "2027-01-01T10:00:00Z" }] as Ligne[], ...plus,
  }) as Record<string, Ligne[]>;

  await test("la file : séance, Club, profil déposé ET profil déjà en ligne, la plus ancienne d'abord, sans les photos jugées", async () => {
    const f = await lirePhotosAControler(base(monde({
      photos_controle: [{ cle: c[3], user_id: A, genre: "profil", statut: "attente", created_at: "2027-01-03T10:00:00Z" }],
      profiles: [{ id: A, full_name: "Ada", avatar_url: AVATAR }],
    })).admin);
    assert.ok(f.ok); assert.deepEqual(f.photos.map((p) => [p.genre, p.cle, p.enLigne]), [["profil", AVATAR, true], ["club", c[2], false], ["seance", c[1], false], ["profil", c[3], false]]);
    assert.equal(f.photos[1].auteur.nom, "Ada");
    const g = await lirePhotosAControler(base(monde({ photos_controle: [{ cle: c[1], genre: "seance", statut: "validee" }, { cle: c[2], genre: "club", statut: "refusee" }] })).admin);
    assert.ok(g.ok); assert.equal(g.total, 0);
  });

  await test("la file ne montre pas à l'éditeur ce que l'auteur ne montre à personne", async () => {
    for (const plus of [
      { notifications: [{ user_id: A, type: "user_settings", data: { activitesVisibles: "moi" } }], activity_posts: [] },
      { activity_posts: [{ id: "x", user_id: A, workout_id: "w1", visibility: "private", photo_urls: [urlPiece(c[2])] }] },
    ]) { const f = await lirePhotosAControler(base(monde(plus)).admin); assert.ok(f.ok); assert.equal(f.total, 0); }
  });

  await test("file illisible ≠ file vide, et plus de 1 000 photos ne se perdent pas", async () => {
    assert.deepEqual(await lirePhotosAControler(base(monde(), {}, (t) => (t === "photos_controle" ? ABSENTE : null)).admin), { ok: false, raison: "absente" });
    for (const t of ["photos_controle", "seance_photos", "activity_posts", "profiles", "notifications"]) {
      assert.deepEqual(await lirePhotosAControler(base(monde(), {}, (x) => (x === t ? PANNE : null)).admin), { ok: false, raison: "panne" }, t);
    }
    const mille = Array.from({ length: 1203 }, (_, i) => ({ id: String(i), chemin: `${A}/${String(i).padStart(8, "0")}-aaaa-4aaa-8aaa-aaaaaaaaaaaa.jpeg`, user_id: A, workout_id: "w1", created_at: "2027-01-01" }));
    const f = await lirePhotosAControler(base(monde({ seance_photos: mille, activity_posts: [] })).admin);
    assert.ok(f.ok); assert.equal(f.total, 1203); assert.equal(f.photos.length, 12);
  });

  await test("décider : séance et Club s'ouvrent ou restent cachées ; une clé inconnue est refusée", async () => {
    const b = base(monde());
    assert.deepEqual(await deciderPhoto(b.admin, { editeur: ED, cle: c[1], decision: "validee" }), { ok: true });
    assert.deepEqual(await deciderPhoto(b.admin, { editeur: ED, cle: c[2], decision: "refusee" }), { ok: true });
    assert.equal(await photoValidee(b.admin, c[1]), true); assert.equal(await photoValidee(b.admin, c[2]), false);
    assert.deepEqual(b.tables.photos_controle.map((d) => [d.genre, d.user_id]), [["seance", A], ["club", A]]);
    for (const cle of [c[4], "https://evil.example/x.jpg"]) { const r = await deciderPhoto(b.admin, { editeur: ED, cle, decision: "validee" }); assert.equal(r.ok === false && r.status, 404); }
    const ko = base(monde(), {}, (t, a) => (t === "photos_controle" && a === "upsert" ? PANNE : null));
    const r = await deciderPhoto(ko.admin, { editeur: ED, cle: c[1], decision: "validee" });
    assert.equal(r.ok === false && r.status, 500, "une décision perdue s'affiche réussie"); assert.equal(ko.tables.error_logs.length, 1);
  });

  await test("photo de profil : déposée en privé, l'ancienne reste ; validée, elle passe en ligne et sort de la file", async () => {
    const b = base(monde({ profiles: [{ id: A, full_name: "Ada", avatar_url: AVATAR }], seance_photos: [], activity_posts: [] }), { avatars: [`${A}/avatar.jpg`], "pieces-jointes": [] });
    const un = await deposerPhotoProfil(b.admin, A, Buffer.from("x"), "image/jpeg"); assert.ok(un.ok);
    assert.equal(b.tables.profiles[0].avatar_url, AVATAR, "la photo est en ligne avant la validation"); assert.deepEqual(b.fichiers.avatars, [`${A}/avatar.jpg`]);
    const deux = await deposerPhotoProfil(b.admin, A, Buffer.from("x"), "image/png"); assert.ok(deux.ok);
    assert.deepEqual(b.fichiers["pieces-jointes"], [deux.chemin], "la photo remplacée reste stockée");
    assert.deepEqual([un.attendait, deux.attendait], [false, true], "un e-mail à chaque essai de photo");
    assert.deepEqual(await photoProfilEnCours(b.admin, A), { chemin: deux.chemin, statut: "attente" });
    assert.equal((await deciderPhoto(b.admin, { editeur: ED, cle: un.chemin, decision: "validee" })).ok, false, "une photo remplacée se valide encore");
    assert.deepEqual(await deciderPhoto(b.admin, { editeur: ED, cle: deux.chemin, decision: "validee" }), { ok: true, enLigne: `https://x.supabase.co/storage/v1/object/public/avatars/${deux.chemin}` });
    assert.equal(cheminAvatar(b.tables.profiles[0].avatar_url), deux.chemin);
    assert.deepEqual(b.fichiers, { avatars: [deux.chemin], "pieces-jointes": [] }, "un fichier d'avant reste accessible");
    const f = await lirePhotosAControler(b.admin); assert.ok(f.ok); assert.equal(f.total, 0, "validée, elle revient dans la file");
    assert.equal(await photoProfilEnCours(b.admin, A), null);
  });

  await test("photo de profil refusée : jamais en ligne, dite à son auteur ; déjà en ligne, elle est retirée", async () => {
    const b = base(monde({ seance_photos: [], activity_posts: [] }), { "pieces-jointes": [] });
    const d = await deposerPhotoProfil(b.admin, A, Buffer.from("x"), "image/jpeg"); assert.ok(d.ok);
    assert.deepEqual(await deciderPhoto(b.admin, { editeur: ED, cle: d.chemin, decision: "refusee" }), { ok: true });
    assert.equal(b.tables.profiles[0].avatar_url, null);
    assert.deepEqual(await photoProfilEnCours(b.admin, A), { chemin: d.chemin, statut: "refusee" });
    assert.deepEqual(await deciderPhoto(b.admin, { editeur: ED, cle: d.chemin, decision: "refusee" }), { ok: true }, "réponse perdue : le second essai perd « Annuler »");
    assert.equal((await deciderPhoto(b.admin, { editeur: ED, cle: d.chemin, decision: "validee" })).ok, false, "une photo refusée se met en ligne par un second clic");
    assert.equal(b.tables.profiles[0].avatar_url, null);
    // Validation arrêtée juste avant la fin, puis changement d'avis : la photo ne reste pas en ligne.
    let bloque = true;
    const p = base(monde({ seance_photos: [], activity_posts: [] }), { "pieces-jointes": [] }, (t, a) => (bloque && t === "photos_controle" && a === "delete" ? PANNE : null));
    const q = await deposerPhotoProfil(p.admin, A, Buffer.from("x"), "image/jpeg"); assert.ok(q.ok);
    assert.equal((await deciderPhoto(p.admin, { editeur: ED, cle: q.chemin, decision: "validee" })).ok, false);
    bloque = false;
    assert.equal((await deciderPhoto(p.admin, { editeur: ED, cle: q.chemin, decision: "refusee" })).ok, true);
    assert.equal(p.tables.profiles[0].avatar_url, null, "refusée, elle est encore en ligne"); assert.deepEqual(p.fichiers.avatars, []);
    const e = base(monde({ profiles: [{ id: A, full_name: "Ada", avatar_url: AVATAR }] }), { avatars: [`${A}/avatar.jpg`] });
    assert.deepEqual(await deciderPhoto(e.admin, { editeur: ED, cle: AVATAR, decision: "refusee" }), { ok: true, retiree: true });
    assert.equal(e.tables.profiles[0].avatar_url, null); assert.deepEqual(e.fichiers.avatars, []);
  });

  await test("annuler : la photo redevient cachée et à valider, sans jamais dire annulée une photo restée en ligne", async () => {
    const b = base(monde());
    const annuler = (x: ReturnType<typeof base>, cle: string) => annulerDecision(x.admin, { editeur: ED, cle });
    for (const [cle, decision] of [[c[1], "validee"], [c[2], "refusee"]] as const) {
      assert.ok((await deciderPhoto(b.admin, { editeur: ED, cle, decision })).ok);
      const avant = await lirePhotosAControler(b.admin); assert.ok(avant.ok && !avant.photos.some((p) => p.cle === cle));
      assert.deepEqual(await annuler(b, cle), { ok: true });
      assert.equal(await photoValidee(b.admin, cle), false, "annulée, elle reste visible des autres");
      const apres = await lirePhotosAControler(b.admin); assert.ok(apres.ok && apres.photos.some((p) => p.cle === cle), "annulée, elle ne revient pas dans la file");
      assert.deepEqual(await annuler(b, cle), { ok: true }, "un second clic affiche une erreur");
    }
    const r = base(monde({ seance_photos: [], activity_posts: [] }), { "pieces-jointes": [] });
    const d = await deposerPhotoProfil(r.admin, A, Buffer.from("x"), "image/jpeg"); assert.ok(d.ok);
    assert.ok((await deciderPhoto(r.admin, { editeur: ED, cle: d.chemin, decision: "refusee" })).ok);
    assert.deepEqual(await annuler(r, d.chemin), { ok: true });
    assert.deepEqual(await photoProfilEnCours(r.admin, A), { chemin: d.chemin, statut: "attente" }, "la photo de profil refusée est perdue");
    const v = await deciderPhoto(r.admin, { editeur: ED, cle: d.chemin, decision: "validee" }); assert.ok(v.ok && v.enLigne);
    for (const cle of [d.chemin, v.enLigne]) { const x = await annuler(r, cle); assert.equal(x.ok === false && x.status, 409, "dite annulée, elle est en ligne"); }
    assert.ok((await deciderPhoto(r.admin, { editeur: ED, cle: v.enLigne, decision: "refusee" })).ok);
    assert.equal(r.tables.profiles[0].avatar_url, null, "« Retirer » la laisse en ligne"); assert.deepEqual(r.fichiers.avatars, []);
    for (const l of [{ cle: c[1], genre: "seance", statut: "validee" }, { cle: d.chemin, genre: "profil", statut: "refusee" }]) {
      const panne = base(monde({ photos_controle: [{ ...l, user_id: A }] }), {}, (t, a) => (t === "photos_controle" && a === "update" ? PANNE : null));
      const x = await annuler(panne, l.cle); assert.equal(x.ok === false && x.status, 500, "panne dite réussie"); assert.equal(panne.tables.error_logs.length, 1);
    }
    // Refusée, retirée de la séance mais gardée par un message, puis annulée : elle reste fermée.
    const m = base(monde({ seance_photos: [], activity_posts: [], photos_controle: [{ cle: c[1], user_id: A, genre: "seance", statut: "refusee" }] }));
    assert.deepEqual(await annuler(m, c[1]), { ok: true }); assert.equal(await photoRetenue(m.admin, c[1]), true, "annuler rouvre une photo refusée au destinataire d'un message");
  });

  await test("réponse perdue en publiant une photo de profil : redite en ligne, et toujours retirable", async () => {
    const publier = async () => {
      const b = base(monde({ seance_photos: [], activity_posts: [] }), { "pieces-jointes": [] });
      const d = await deposerPhotoProfil(b.admin, A, Buffer.from("x"), "image/jpeg"); assert.ok(d.ok);
      const v = await deciderPhoto(b.admin, { editeur: ED, cle: d.chemin, decision: "validee" }); assert.ok(v.ok && v.enLigne);
      return { b, cle: d.chemin, url: v.enLigne };
    };
    const x = await publier();
    assert.deepEqual(await deciderPhoto(x.b.admin, { editeur: ED, cle: x.cle, decision: "validee" }), { ok: true, enLigne: x.url });
    assert.equal(x.b.tables.profiles[0].avatar_url, x.url);
    assert.deepEqual(await deciderPhoto(x.b.admin, { editeur: ED, cle: x.cle, decision: "refusee" }), { ok: true, retiree: true }, "l'écran proposerait d'annuler une photo détruite");
    assert.equal(x.b.tables.profiles[0].avatar_url, null, "refusée, elle est encore en ligne"); assert.deepEqual(x.b.fichiers.avatars, []);
  });

  await test("la carte : elle garde son état en panne, et offre le bon retour", async () => {
    const { jugementApres, retourPossible } = await import("../src/lib/moderation/jugementPhoto");
    const s = { cle: "s", genre: "seance" } as const, p = { cle: "p", genre: "profil" } as const, vieux = { cle: "http://v", genre: "profil" } as const;
    const ok = { ok: true, status: 200, enLigne: null, retiree: false }, ko = { ...ok, ok: false };
    for (const d of ["validee", "refusee"] as const) {
      const j = jugementApres(undefined, d, ok); assert.equal(j?.statut, d);
      assert.deepEqual(retourPossible(s, j), { libelle: "Annuler", cle: "s", decision: "annuler" });
      assert.equal(jugementApres(j, "annuler", ok), undefined);
      for (const status of [0, 500]) assert.equal(jugementApres(j, "annuler", { ...ko, status }), j, "une panne efface la décision à l'écran");
      for (const status of [404, 409]) assert.equal(jugementApres(j, "annuler", { ...ko, status })?.statut, "partie");
    }
    const publiee = jugementApres(undefined, "validee", { ...ok, enLigne: "http://p" });
    assert.deepEqual(retourPossible(p, publiee), { libelle: "Retirer", cle: "http://p", decision: "refusee" });
    assert.equal(retourPossible(p, jugementApres(undefined, "refusee", ok))?.libelle, "Annuler");
    assert.deepEqual(retourPossible(vieux, jugementApres(undefined, "validee", ok)), { libelle: "Retirer", cle: "http://v", decision: "refusee" });
    for (const j of [jugementApres(publiee, "refusee", { ...ok, retiree: true }), jugementApres(undefined, "refusee", { ...ok, retiree: true })]) { assert.equal(j?.statut, "retiree"); assert.equal(retourPossible(p, j), null); }
    assert.equal(retourPossible(s, undefined), null); assert.equal(retourPossible(s, { statut: "partie", enLigne: null }), null);
  });

  await test("photo de profil : un échec en route ne se dit pas réussi et ne laisse rien en ligne", async () => {
    const sansTable = base(monde(), {}, (t) => (t === "photos_controle" ? ABSENTE : null));
    const r = await deposerPhotoProfil(sansTable.admin, A, Buffer.from("x"), "image/jpeg");
    assert.equal(r.ok === false && r.absente, true); assert.deepEqual(sansTable.fichiers, {}, "un fichier déposé sans file");
    const sansLigne = base(monde(), {}, (t, a) => (t === "photos_controle" && a === "insert" ? PANNE : null));
    assert.equal((await deposerPhotoProfil(sansLigne.admin, A, Buffer.from("x"), "image/jpeg")).ok, false);
    assert.deepEqual(sansLigne.fichiers["pieces-jointes"], [], "fichier orphelin");
    const copie = base(monde(), {}, (t) => (t === "seau:avatars" ? PANNE : null));
    const d = await deposerPhotoProfil(copie.admin, A, Buffer.from("x"), "image/jpeg"); assert.ok(d.ok);
    assert.equal((await deciderPhoto(copie.admin, { editeur: ED, cle: d.chemin, decision: "validee" })).ok, false);
    assert.equal(copie.tables.profiles[0].avatar_url, null); assert.equal(copie.tables.photos_controle[0].statut, "attente", "elle doit rester dans la file");
  });

  const B = "dddddddd-4444-4444-8444-444444444444";
  await test("un compte ne bloque pas la file : chemin d'un autre écarté, et au plus 12 photos par auteur à l'écran", async () => {
    const faux = Array.from({ length: 200 }, (_, i) => ({ id: `f${i}`, user_id: B, visibility: "public", created_at: "1970-01-01", photo_urls: [urlPiece(`${i < 100 ? A : B}/${String(i).padStart(8, "0")}-aaaa-4aaa-8aaa-aaaaaaaaaaaa.jpeg`)] }));
    const f = await lirePhotosAControler(base(monde({ activity_posts: faux })).admin);
    assert.ok(f.ok); assert.equal(f.total, 101, "le fichier d'un autre compte entre dans la file"); assert.ok(f.photos.some((p) => p.cle === c[1]), "la vraie photo est noyée");
    const s = await lirePhotosAControler(base(monde({ activity_posts: [], seance_photos: [{ id: "x", chemin: c[1], user_id: B, workout_id: "w" }] })).admin);
    assert.ok(s.ok); assert.equal(s.total, 0);
    mails.length = 0;
    await prevenirPhotoAControler(base(monde({ activity_posts: faux })).admin, A, [c[1]]); assert.equal(mails.length, 1, "la file d'un autre fait taire l'e-mail");
  });

  await test("messages : une photo pas validée reste fermée même « reçue », une image de message s'ouvre", async () => {
    const m = (d: Ligne[] = [], p?: (t: string) => Err | null) => base(monde({ photos_controle: d }), {}, (t) => p?.(t) ?? null).admin;
    for (const k of [c[1], c[2]]) {
      assert.equal(await photoRetenue(m(), k), true); assert.equal(await photoRetenue(m([{ cle: k, statut: "refusee" }]), k), true);
      assert.equal(await photoRetenue(m([{ cle: k, statut: "validee" }]), k), false);
      assert.equal(await photoRetenue(m([], (t) => (t === "photos_controle" ? ABSENTE : null)), k), true);
    }
    assert.equal(await photoRetenue(m([{ cle: c[3], statut: "attente" }]), c[3]), true, "photo de profil en attente");
    assert.equal(await photoRetenue(m(), c[4]), false, "une image jointe à un message seulement");
    for (const t of ["photos_controle", "seance_photos", "activity_posts"]) assert.equal(await photoRetenue(m([], (x) => (x === t ? PANNE : null)), c[4]), null, t);
    const r = code("src/app/api/messages/piece/route.ts");
    assert.match(r, /recu = \(data \?\? \[\]\)\.length > 0;\s*if \(recu && \(await photoRetenue\(admin, chemin\)\) !== false\) return introuvable\(\);/);
  });

  await test("une séance partagée reste au fil quand sa photo est cachée", async () => {
    const vus = await avecPhotosValidees(base({ photos_controle: [] }).admin, MOI, [{ id: "1", user_id: A, body: "", workout: { id: "w" }, photo_urls: [urlPiece(c[1])] }]);
    assert.deepEqual(vus?.map((p) => p.photo_urls), [[]]);
  });

  await test("photo de profil d'ailleurs ou d'un autre compte : refusable seulement, et le fichier de l'autre reste", async () => {
    for (const url of ["https://evil.example/x.jpg", AVATAR.replace(A, B)]) {
      const b = base(monde({ profiles: [{ id: A, full_name: "Ada", avatar_url: url }] }), { avatars: [`${B}/avatar.jpg`] });
      assert.equal((await deciderPhoto(b.admin, { editeur: ED, cle: url, decision: "validee" })).ok, false);
      assert.equal((await deciderPhoto(b.admin, { editeur: ED, cle: url, decision: "refusee" })).ok, true);
      assert.equal(b.tables.profiles[0].avatar_url, null); assert.deepEqual(b.fichiers.avatars, [`${B}/avatar.jpg`]);
    }
  });

  await test("l'éditeur reçoit UN e-mail quand la file se remplit, pas un par photo", async () => {
    mails.length = 0;
    const b = base(monde({ activity_posts: [] }));
    await prevenirPhotoAControler(b.admin, A, [c[1]]); assert.deepEqual(mails, ["photo-a-valider"]);
    b.tables.seance_photos.push({ id: "p2", chemin: c[2], user_id: A, workout_id: "w1", created_at: "2027-01-02T10:00:05Z" });
    await prevenirPhotoAControler(b.admin, A, [c[2]]); assert.equal(mails.length, 1, "un e-mail par photo");
    mails.length = 0;
    await prevenirPhotoAControler(base(monde({ seance_photos: [], activity_posts: [{ id: "a", user_id: A, visibility: "public", photo_urls: [c[1], c[2]].map(urlPiece), created_at: "2027-01-02" }] })).admin, A, [c[1], c[2]]);
    assert.equal(mails.length, 1, "une publication à deux photos ne prévient personne");
    mails.length = 0;
    await prevenirPhotoAControler(base(monde(), {}, (t) => (t === "photos_controle" ? PANNE : null)).admin, A, [c[1]]);
    assert.equal(mails.length, 1, "file illisible : mieux vaut un e-mail de trop");
  });

  await test("les portes du code : chaque route contrôle, et la photo de profil ne se pose qu'à la validation", () => {
    const photo = code("src/app/api/seance/photo/route.ts");
    const garde = photo.indexOf("const validee = await photoValidee(admin, photo.chemin);");
    assert.ok(garde > 0 && garde < photo.indexOf(".download("), "la photo de séance est servie sans contrôle");
    assert.match(photo, /if \(!editeur && String\(photo\.user_id\) !== user\.id\) \{/);
    assert.match(photo, /if \(validee === null\) return [^;]*503[^;]*;\s*if \(!validee\) return introuvable\(\);/);
    assert.match(photo, /!photo\.chemin\.startsWith\(`\$\{photo\.user_id\}\/`\)/);
    const fil = code("src/app/api/social/feed/route.ts");
    assert.match(fil, /const posts = await avecPhotosValidees\(admin, user\.id, visibles\);\s*if \(posts === null\) return/);
    const av = code("src/app/api/profile/upload-avatar/route.ts");
    assert.match(av, /deposerPhotoProfil\(admin, user\.id, Buffer\.from\(propre\), contentType\)/);
    assert.doesNotMatch(av, /avatar_url|from\("avatars"\)/, "la photo de profil se met en ligne sans validation");
    const api = code("src/app/api/admin/photos/route.ts");
    const g = api.indexOf("if (!user || !estAdmin(user?.email) || await appareilRefuse(user.id)) {");
    assert.ok(g > 0 && g < api.indexOf("deciderPhoto(createAdminClient()"), "n'importe qui validerait ses photos");
    assert.ok(g < api.indexOf("annulerDecision(createAdminClient()"), "n'importe qui annulerait une décision");
    // Essai réel du 02/01/2027 : la photo jugée sortait de la liste, la suivante glissait sous la souris.
    const ecran = code("src/components/admin/PhotosAdmin.tsx");
    assert.match(ecran, /\{initial\.map\(\(p\) => \{\s*const j = jugees\[p\.cle\], [^;]*;\s*return \(\s*<li/, "une photo jugée quitte sa place : un second clic valide la suivante");
    assert.match(ecran, /\{j \? \(\s*<p role="status"[^\n]*\{DIT\[j\.statut\]\}<\/p>\s*\) : \(\s*<div className="mt-3 flex gap-2">/, "une photo jugée garde ses boutons Valider et Refuser");
    assert.equal(ecran.match(/disabled=\{enCours !== null\}/g)?.length, 3);
    assert.ok(ecran.indexOf("envoyer(p, r.cle, r.decision)") > 0 && ecran.indexOf("envoyer(p, r.cle, r.decision)") < ecran.indexOf('envoyer(p, p.cle, "validee")'), "« Annuler » est sous Valider ou Refuser");
    assert.ok(ecran.indexOf('role="alert"') > ecran.indexOf('envoyer(p, p.cle, "refusee")'), "le message d'erreur décale les cartes");
    assert.match(ecran, /if \(r\.libelle === "Annuler" \|\| window\.confirm\(/, "« Retirer » sans confirmation");
    assert.match(ecran, /enLigne: j\?\.enLigne \?\? null, retiree: j\?\.retiree === true \}\)/); assert.match(api, /ok: true, enLigne: r\.enLigne \?\? null, retiree: !!r\.retiree \}/, "« Retirer » viserait la mauvaise adresse");
    for (const r of ["src/app/api/seance/photos/route.ts", "src/app/api/social/post/route.ts", "src/app/api/profile/upload-avatar/route.ts"]) assert.match(code(r), /await prevenirPhotoAControler\(/, r);
    assert.equal(code("src/app/api/social/post/route.ts").match(/await prevenir\(\);\s*return NextResponse\.json\(\{ id:/g)?.length, 2, "une publication ne prévient plus l'éditeur");
    assert.match(av, /if \(!depot\.attendait\) await prevenirPhotoAControler\(/);
  });

  await test("la migration 068 : lecture de ses propres décisions, aucune écriture du navigateur, photo de profil comprise", () => {
    const sql = readFileSync("supabase/migrations/068_photos_controle.sql", "utf8").replace(/--.*$/gm, "");
    assert.match(sql, /enable row level security/); assert.match(sql, /revoke all on public\.photos_controle from anon, authenticated;\s*grant select on public\.photos_controle to authenticated;/);
    assert.match(sql, /for select using \(auth\.uid\(\) = user_id\)/); assert.doesNotMatch(sql.replace(/as restrictive for all/, ""), /for (all|insert|update|delete)\b/); assert.match(sql, /exiger_aal2_si_mfa on public\.photos_controle as restrictive/);
    assert.match(sql, /before insert or update on public\.profiles/); assert.match(sql, /v_role in \('authenticated', 'anon'\) and new\.avatar_url is not null/);
  });

  await test("les textes : cinq langues, et rien ne promet plus une photo « à jour » avant validation", async () => {
    const { PHOTOS_CONTROLE_I18N } = await import("../src/lib/moderation/photosControleI18n");
    const fr = PHOTOS_CONTROLE_I18N.fr;
    for (const l of ["en", "de", "es", "pt"] as const) for (const k of Object.keys(fr) as (keyof typeof fr)[]) { assert.ok(PHOTOS_CONTROLE_I18N[l][k]?.trim()); assert.notEqual(PHOTOS_CONTROLE_I18N[l][k], fr[k], `${l}.${k} en français`); }
    for (const f of ["src/components/settings/SettingsView.tsx", "src/components/profile/ProfileSettings.tsx"]) assert.match(code(f), /\.envoyee\)/, f);
    assert.match(readFileSync("appli/store/fiche-app-store.md", "utf8"), /photos are shown only after our review \(not in private messages\)/);
  });

  console.log(`\n${passed} réussis, ${fails.length} échoués`);
  process.exitCode = fails.length ? 1 : 0;
})();
