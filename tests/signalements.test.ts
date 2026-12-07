/**
 * SIGNALER UN CONTENU (30/11/2026, audit des stores B1).
 *
 * Publications, commentaires, messages, clubs, défis et profils n'avaient aucun bouton
 * « Signaler » : Apple 1.2 et Google Play (contenus des utilisateurs) l'exigent. Ce fichier
 * fige : la route (session exigée, limite de débit, lecture de `{ error }`, échec journalisé,
 * jamais de faux « merci » tant que la table manque), la migration 048 (RLS et politiques),
 * l'e-mail à l'éditeur (sans contenu ni nom), et la présence du bouton sur chaque type.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import type { SupabaseClient } from "@supabase/supabase-js";
import { signaler, prevenirEditeur, nettoyerPrecisions, tableSignalementsAbsente, type DepsSignalement } from "../src/lib/moderation/signaler";
import { MOTIFS, PRECISIONS_MAX, TYPES_CONTENU } from "../src/lib/moderation/signalementTypes";
import { SIGNALER_I18N } from "../src/components/moderation/signalerI18n";

let passed = 0; const fails: string[] = [];
let enAttente: Promise<void> = Promise.resolve();
/** Les titres de section s'impriment dans l'ordre des tests (qui s'enchaînent un par un). */
function section(titre: string) { enAttente = enAttente.then(() => { console.log(titre); }); }
function test(nom: string, fn: () => void | Promise<void>) {
  enAttente = enAttente.then(() => fn()).then(
    () => { passed++; console.log(`  OK ${nom}`); },
    (e: Error) => { fails.push(`${nom} — ${e.message}`); console.log(`  ✗ ${nom}`); },
  );
}

/** Le code sans ses commentaires (sans couper `://`). */
const codeNu = (f: string) => readFileSync(f, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1").replace(/\{\s*\/\*[\s\S]*?\*\/\s*\}/g, "");

// ── Un faux client Supabase qui RETOURNE ses erreurs, comme le vrai ─────────────
type Rep = { data?: unknown; error?: { message: string; code?: string } | null };
type Op = { table: string; action: "select" | "insert" | "update" | "upsert" | "delete"; valeur?: unknown; options?: unknown; filtres: string[] };
function fauxClient(repondre: (op: Op) => Rep) {
  const ops: Op[] = [];
  const client = {
    from(table: string) {
      const op: Op = { table, action: "select", filtres: [] };
      const b: Record<string, unknown> = {};
      for (const m of ["eq", "gte", "lte", "in", "limit", "order", "maybeSingle", "single", "neq", "is", "not", "or"]) {
        b[m] = (...a: unknown[]) => { op.filtres.push(`${m}:${a.map(String).join(",")}`); return b; };
      }
      b.select = () => b;
      for (const a of ["insert", "update", "upsert", "delete"] as const) b[a] = (v?: unknown, o?: unknown) => { op.action = a; op.valeur = v; op.options = o; return b; };
      b.then = (ok: (r: Rep) => unknown, ko?: (e: unknown) => unknown) => {
        ops.push({ ...op, filtres: [...op.filtres] });
        return Promise.resolve({ data: null, error: null, ...repondre(op) }).then(ok, ko);
      };
      return b;
    },
  };
  return { client: client as unknown as SupabaseClient, ops };
}
const auJournal = (ops: Op[]) => ops.filter((o) => o.table === "error_logs" && o.action === "insert").map((o) => o.valeur as { source: string; message: string });

const MOI = "11111111-1111-4111-8111-111111111111";
const AUTRE = "22222222-2222-4222-8222-222222222222";
const CONTENU = "33333333-3333-4333-8333-333333333333";

type Scenario = {
  lecture?: (op: Op) => Rep;            // réponses de la session (contenu, signalements)
  ecriture?: Rep;                        // réponse de l'upsert dans `signalements`
  adminRep?: (op: Op) => Rep;            // réponses du client admin (profils, journal)
  autorise?: boolean;
};
function monter(s: Scenario = {}) {
  const session = fauxClient((op) => {
    if (op.table === "signalements") return s.ecriture ?? { data: [{ id: "sig-1" }] };
    return s.lecture ? s.lecture(op) : { data: { user_id: AUTRE } };
  });
  const admin = fauxClient((op) => (s.adminRep ? s.adminRep(op) : { data: [] }));
  const prevenus: unknown[] = [];
  const cles: string[] = [];
  const deps: DepsSignalement = {
    sb: session.client, admin: admin.client, userId: MOI,
    autoriser: async (cle) => { cles.push(cle); return s.autorise ?? true; },
    prevenir: async (x) => { prevenus.push(x); },
  };
  return { deps, session, admin, prevenus, cles };
}
const corps = (x: Record<string, unknown> = {}) => ({ type: "post", id: CONTENU, motif: "haine", ...x });

section("\nSIGNALEMENTS — la route");

test("la route refuse sans session, AVANT toute lecture ou écriture", () => {
  const src = codeNu("src/app/api/signalements/route.ts");
  const refus = src.indexOf("if (!user) return NextResponse.json(");
  assert.ok(refus > 0, "plus de refus sans session");
  assert.match(src.slice(refus, refus + 200), /status: 401/);
  for (const apres of ["createAdminClient()", "signaler(", "req.json("]) {
    assert.ok(src.indexOf(apres) > refus, `${apres} passe avant le refus sans session`);
  }
});

test("la route limite le débit avec le compteur PARTAGÉ (autoriserPartage)", () => {
  const src = codeNu("src/app/api/signalements/route.ts");
  assert.match(src, /autoriser: \(cle\) => autoriserPartage\(admin, cle, SIGNALEMENTS_PAR_HEURE, 60 \* 60_000\)/);
  assert.match(src, /prevenir: \(s\) => prevenirEditeur\(admin, user\.id, s\)/, "l'éditeur n'est plus prévenu");
});

test("au-delà de la limite : 429, rien lu, rien écrit, personne prévenu", async () => {
  const m = monter({ autorise: false });
  const r = await signaler(m.deps, corps());
  assert.equal(r.status, 429);
  assert.equal(r.body.ok, false);
  assert.deepEqual(m.cles, [`signaler:${MOI}`], "la clé de débit n'est plus par compte");
  assert.equal(m.session.ops.length, 0);
  assert.equal(m.prevenus.length, 0);
});

test("demande invalide (type, motif, identifiant) : 400 sans rien lire", async () => {
  for (const c of [corps({ type: "photo" }), corps({ motif: "jaime-pas" }), corps({ id: "123" }), null, "texte"]) {
    const m = monter();
    const r = await signaler(m.deps, c);
    assert.equal(r.status, 400, JSON.stringify(c));
    assert.equal(m.session.ops.length, 0);
  }
});

test("une publication d'un autre : écrite AVEC LA SESSION, une fois, et l'éditeur prévenu", async () => {
  const m = monter();
  const r = await signaler(m.deps, corps({ precisions: "  insulte\u0007 raciste  " }));
  assert.equal(r.status, 200);
  assert.deepEqual(r.body, { ok: true, deja: false });
  const lu = m.session.ops.find((o) => o.table === "activity_posts");
  assert.ok(lu && lu.filtres.includes(`eq:id,${CONTENU}`), "le contenu n'est plus relu avec la session (RLS)");
  const ecrit = m.session.ops.find((o) => o.table === "signalements");
  assert.equal(ecrit?.action, "upsert");
  assert.deepEqual(ecrit?.valeur, { signaleur: MOI, type_contenu: "post", contenu_id: CONTENU, auteur_id: AUTRE, motif: "haine", precisions: "insulte raciste" });
  assert.deepEqual(ecrit?.options, { onConflict: "signaleur,type_contenu,contenu_id", ignoreDuplicates: true });
  assert.ok(!m.admin.ops.some((o) => o.table === "signalements"), "écrit avec le service role : la politique de 048 n'est plus éprouvée");
  assert.deepEqual(m.prevenus, [{ id: "sig-1", type: "post", motif: "haine" }]);
});

test("déjà signalé par la même personne : « déjà », pas de second e-mail", async () => {
  const m = monter({ ecriture: { data: [] } });
  const r = await signaler(m.deps, corps());
  assert.deepEqual(r.body, { ok: true, deja: true });
  assert.equal(m.prevenus.length, 0);
});

test("son propre contenu ne se signale pas", async () => {
  const m = monter({ lecture: () => ({ data: { user_id: MOI } }) });
  const r = await signaler(m.deps, corps());
  assert.equal(r.status, 400);
  assert.ok(!r.body.ok && r.body.code === "soi_meme");
  assert.ok(!m.session.ops.some((o) => o.table === "signalements"));
});

test("un contenu invisible ou disparu : 404, rien écrit", async () => {
  const m = monter({ lecture: () => ({ data: null }) });
  const r = await signaler(m.deps, corps());
  assert.equal(r.status, 404);
  assert.ok(!m.session.ops.some((o) => o.table === "signalements"));
});

test("une PANNE de lecture n'est pas « introuvable » : 503 et journal", async () => {
  const m = monter({ lecture: () => ({ error: { message: "timeout", code: "57014" } }) });
  const r = await signaler(m.deps, corps());
  assert.equal(r.status, 503);
  assert.ok(!r.body.ok && r.body.code === "panne");
  assert.equal(auJournal(m.admin.ops).length, 1);
  assert.equal(auJournal(m.admin.ops)[0].source, "signalement");
});

test("table pas encore créée : 503 « pas encore activé », JOURNALISÉ, jamais un faux merci", async () => {
  const m = monter({ ecriture: { error: { message: "Could not find the table 'public.signalements' in the schema cache", code: "PGRST205" } } });
  const r = await signaler(m.deps, corps());
  assert.equal(r.status, 503);
  assert.ok(!r.body.ok && r.body.code === "pas_encore");
  assert.match(r.body.ok ? "" : r.body.error, /pas encore activé/);
  assert.equal(m.prevenus.length, 0, "l'éditeur prévenu d'un signalement qui n'existe pas");
  const j = auJournal(m.admin.ops);
  assert.equal(j.length, 1);
  assert.match(j[0].message, /migration 048/);
});

test("toute autre erreur d'écriture est LUE : 500 et journal", async () => {
  const m = monter({ ecriture: { error: { message: "new row violates row-level security policy", code: "42501" } } });
  const r = await signaler(m.deps, corps());
  assert.equal(r.status, 500);
  assert.equal(r.body.ok, false);
  assert.match(auJournal(m.admin.ops)[0]?.message ?? "", /42501/);
  assert.equal(m.prevenus.length, 0);
});

test("un message : SA copie reçue d'un athlète, l'auteur est l'expéditeur", async () => {
  const m = monter({ lecture: (op) => (op.table === "notifications" ? { data: { data: { from_id: AUTRE, body: "…" } } } : { data: null }) });
  const r = await signaler(m.deps, corps({ type: "message" }));
  assert.equal(r.status, 200);
  const lu = m.session.ops.find((o) => o.table === "notifications");
  for (const f of [`eq:id,${CONTENU}`, `eq:user_id,${MOI}`, "eq:type,athlete_message"]) assert.ok(lu?.filtres.includes(f), `filtre perdu : ${f}`);
  assert.equal((m.session.ops.find((o) => o.table === "signalements")?.valeur as { auteur_id: string }).auteur_id, AUTRE);
});

test("commentaire, club, défi : relus dans leur table, avec leur colonne d'auteur", async () => {
  for (const [type, table, col] of [["commentaire", "post_comments", "user_id"], ["club", "clubs", "created_by"], ["defi", "challenges", "created_by"]] as const) {
    const m = monter({ lecture: (op) => (op.table === table ? { data: { [col]: AUTRE } } : { data: null }) });
    const r = await signaler(m.deps, corps({ type }));
    assert.equal(r.status, 200, type);
  }
});

test("un profil : même règle que le blocage (masqué ou inachevé = introuvable)", async () => {
  const visible = monter({ adminRep: (op) => (op.table === "athletes_publics" ? { data: { onboarding_completed: true } } : { data: [] }) });
  assert.equal((await signaler(visible.deps, corps({ type: "profil", id: AUTRE }))).status, 200);
  const masque = monter({ adminRep: (op) => (op.table === "athletes_publics" ? { data: { onboarding_completed: true } } : op.table === "notifications" ? { data: [{ user_id: AUTRE, data: { communityVisible: false } }] } : { data: [] }) });
  assert.equal((await signaler(masque.deps, corps({ type: "profil", id: AUTRE }))).status, 404);
  const soi = monter({ adminRep: (op) => (op.table === "athletes_publics" ? { data: { onboarding_completed: true } } : { data: [] }) });
  assert.equal((await signaler(soi.deps, corps({ type: "profil", id: MOI }))).status, 400);
});

test("précisions : bornées, sans caractères de contrôle, vides = null", () => {
  assert.equal(nettoyerPrecisions("x".repeat(900))?.length, PRECISIONS_MAX);
  assert.equal(nettoyerPrecisions("   "), null);
  assert.equal(nettoyerPrecisions(42), null);
  assert.equal(nettoyerPrecisions("a\u0000b\nc"), "ab\nc");
  assert.equal(tableSignalementsAbsente({ code: "42P01", message: 'relation "signalements" does not exist' }), true);
  assert.equal(tableSignalementsAbsente({ code: "57014", message: "timeout" }), false);
});

section("\nSIGNALEMENTS — l'e-mail à l'éditeur");

test("l'e-mail part vers l'éditeur, avec le type et le motif, SANS contenu ni nom", async () => {
  const avant = globalThis.fetch, cle = process.env.RESEND_API_KEY, coach = process.env.COACH_EMAIL;
  const envois: { to: string[]; subject: string; text: string; html: string }[] = [];
  globalThis.fetch = (async (_u: unknown, init?: RequestInit) => { envois.push(JSON.parse(String(init?.body))); return new Response(JSON.stringify({ id: "e1" }), { status: 200 }); }) as typeof fetch;
  process.env.RESEND_API_KEY = "re_test"; process.env.COACH_EMAIL = "editeur@exemple.fr";
  try {
    const { client } = fauxClient(() => ({ data: [] }));
    await prevenirEditeur(client, MOI, { id: "sig-1", type: "message", motif: "harcelement" });
    assert.equal(envois.length, 1);
    assert.deepEqual(envois[0].to, ["editeur@exemple.fr"]);
    assert.match(envois[0].subject, /signalement/i);
    assert.match(envois[0].text, /un message privé \(motif : harcèlement\)/);
    assert.match(envois[0].text, /\/admin\/signalements/);
    assert.ok(!envois[0].text.includes(MOI), "l'identifiant du signaleur part dans l'e-mail");
  } finally {
    globalThis.fetch = avant;
    if (cle === undefined) delete process.env.RESEND_API_KEY; else process.env.RESEND_API_KEY = cle;
    if (coach === undefined) delete process.env.COACH_EMAIL; else process.env.COACH_EMAIL = coach;
  }
});

test("sans adresse d'éditeur exploitable : rien n'est envoyé, et c'est journalisé", async () => {
  const coach = process.env.COACH_EMAIL, admins = process.env.ADMIN_EMAILS;
  process.env.COACH_EMAIL = "illisible"; process.env.ADMIN_EMAILS = "illisible";
  const erreurConsole = console.error; console.error = () => {};
  try {
    const { client, ops } = fauxClient(() => ({ data: [] }));
    await prevenirEditeur(client, MOI, { id: "sig-1", type: "post", motif: "spam" });
    assert.equal(auJournal(ops).length, 1);
    assert.match(auJournal(ops)[0].message, /aucune adresse éditeur/);
  } finally {
    console.error = erreurConsole;
    if (coach === undefined) delete process.env.COACH_EMAIL; else process.env.COACH_EMAIL = coach;
    if (admins === undefined) delete process.env.ADMIN_EMAILS; else process.env.ADMIN_EMAILS = admins;
  }
});

section("\nSIGNALEMENTS — la migration 048");

test("la migration crée la table avec RLS et les politiques du signaleur", () => {
  const sql = readFileSync("supabase/migrations/048_signalements.sql", "utf8").replace(/--.*$/gm, "");
  assert.match(sql, /create table if not exists public\.signalements/);
  assert.match(sql, /alter table public\.signalements enable row level security/);
  assert.match(sql, /create policy signalements_insertion on public\.signalements for insert to authenticated\s+with check \(auth\.uid\(\) = signaleur and statut = 'nouveau' and traite_at is null\)/);
  assert.match(sql, /create policy signalements_lecture on public\.signalements for select to authenticated\s+using \(auth\.uid\(\) = signaleur\)/);
  assert.match(sql, /exiger_aal2_si_mfa on public\.signalements as restrictive/);
  // Ni modification ni suppression par l'inscrit ; aucune politique ne joint `profiles`.
  assert.doesNotMatch(sql, /for (update|delete|all) to authenticated\s+(using|with check) \(auth\.uid/);
  assert.doesNotMatch(sql.slice(sql.indexOf("enable row level security")), /from public\.profiles|join\s+public\.profiles/);
  assert.match(sql, /constraint signalements_unique unique \(signaleur, type_contenu, contenu_id\)/, "l'upsert de la route n'a plus de contrainte sur laquelle s'appuyer");
});

test("les listes de la migration et du code concordent", () => {
  const sql = readFileSync("supabase/migrations/048_signalements.sql", "utf8");
  const liste = (nom: string) => (sql.match(new RegExp(`constraint ${nom} check \\(\\w+ in \\(([^)]*)\\)\\)`))?.[1] ?? "").split(",").map((s) => s.trim().replace(/'/g, ""));
  assert.deepEqual(liste("signalements_type_valide"), [...TYPES_CONTENU]);
  assert.deepEqual(liste("signalements_motif_valide"), [...MOTIFS]);
  assert.match(sql, new RegExp(`char_length\\(precisions\\) <= ${PRECISIONS_MAX}\\)`));
});

section("\nSIGNALEMENTS — le bouton, partout où un inscrit écrit");

test("chaque type de contenu a son bouton « Signaler » à l'écran", () => {
  const SITES: Record<string, string> = {
    post: "src/components/social/SocialHub.tsx",
    commentaire: "src/components/social/SocialHub.tsx",
    message: "src/components/messages/MessageThread.tsx",
    club: "src/components/clubs/ClubsHub.tsx",
    defi: "src/components/clubs/ClubsHub.tsx",
    profil: "src/components/social/ProfilAthlete.tsx",
  };
  assert.deepEqual(Object.keys(SITES).sort(), [...TYPES_CONTENU].sort(), "un type de contenu n'a plus d'écran attitré");
  for (const [type, f] of Object.entries(SITES)) {
    assert.match(codeNu(f), new RegExp(`<BoutonSignaler type="${type}" id=\\{`), `${f} : plus de « Signaler » sur le type ${type}`);
  }
  // Le classement des ligues affiche aussi le nom et la photo des autres.
  assert.match(codeNu("src/components/gamification/LeaguesHub.tsx"), /\{!isMe && !anonyme && <BoutonSignaler type="profil" id=\{m\.user_id\} \/>\}/);
  // Pas sur ses propres contenus (le serveur refuse de toute façon).
  assert.match(codeNu("src/components/social/SocialHub.tsx"), /\{!c\.mine && <BoutonSignaler type="commentaire"/);
  assert.match(codeNu("src/components/messages/MessageThread.tsx"), /\{!moi && m\.avec && m\.avec !== COACH && \(\s*<BoutonSignaler type="message"/);
  assert.match(codeNu("src/components/clubs/ClubsHub.tsx"), /\{!d\.mien && <BoutonSignaler type="defi"/);
  // Le serveur dit quels commentaires sont les miens.
  assert.match(codeNu("src/app/api/social/interact/route.ts"), /return \{ \.\.\.c, mine: id === user\.id \};/);
});

test("le bouton lit la réponse : « merci » seulement si r.ok ET ok", () => {
  const src = codeNu("src/components/moderation/BoutonSignaler.tsx");
  assert.match(src, /if \(r\.ok && j\.ok\) \{ setEtat\(\{ t: "fait", deja: !!j\.deja \}\); return; \}/);
  // Chaque champ relié à son libellé (useId + htmlFor/id).
  assert.match(src, /const uid = useId\(\);/);
  assert.match(src, /<input id=\{champ\}/);
  assert.match(src, /<label htmlFor=\{champ\}/);
  assert.match(src, /<label htmlFor=\{precisionsId\}/);
  assert.match(src, /<textarea id=\{precisionsId\}/);
});

test("les textes du bouton existent dans les 5 langues, motif par motif", () => {
  for (const l of ["fr", "en", "de", "es", "pt"]) {
    const d = SIGNALER_I18N[l];
    assert.ok(d, `langue absente : ${l}`);
    for (const m of MOTIFS) assert.ok(d.motifs[m]?.trim(), `${l} : motif ${m}`);
    for (const t of TYPES_CONTENU) assert.ok(d.titre[t]?.trim(), `${l} : titre ${t}`);
    assert.ok(d.erreurs.pas_encore.includes("{email}"), `${l} : l'adresse de repli n'est plus proposée`);
  }
});

test("l'admin voit la file : lien depuis l'espace coach, route gardée", () => {
  assert.match(codeNu("src/components/admin/AdminDashboard.tsx"), /href="\/admin\/signalements"/);
  const route = codeNu("src/app/api/admin/signalements/route.ts");
  assert.equal((route.match(/if \(!user \|\| !estAdmin\(user\?\.email\) \|\| await appareilRefuse\(user\.id\)\) \{/g) ?? []).length, 2, "GET et POST ne sont plus gardés tous les deux");
  assert.match(route, /if \(!\(data \?\? \[\]\)\.length\) return NextResponse\.json\(\{ ok: false, error: "Signalement introuvable" \}, \{ status: 404 \}\);/);
});

test("aucune donnée de santé dans le signalement", () => {
  const src = codeNu("src/lib/moderation/signaler.ts");
  for (const mot of ["hrv", "sleep", "heart_rate", "max_hr", "health", "weight_kg", "injur", "douleur", "poids"]) assert.ok(!new RegExp(mot, "i").test(src), `« ${mot} » dans le signalement`);
  // Un balayage qui ne parcourt rien passe toujours : le fichier existe et a du contenu.
  assert.ok(src.length > 2000);
});

// Les tests asynchrones s'enchaînent ; le résumé attend le dernier.
void (async () => {
  await enAttente;
  console.log(`\n${passed} test(s) passé(s), ${fails.length} échec(s)`);
  if (fails.length) { for (const f of fails) console.log("  ✗ " + f); process.exit(1); }
})();
