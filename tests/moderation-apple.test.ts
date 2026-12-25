/**
 * RÈGLE APPLE 1.2 — CONTENUS DES UTILISATEURS (audit du 17/12/2026).
 *
 * Apple exige : un filtre, un signalement, un blocage, un éditeur qui RETIRE le contenu et
 * ÉCARTE l'auteur, un contact. L'audit a trouvé, en plus des boutons « Signaler » manquants
 * (figés dans `signalements.test.ts`) :
 *   · la messagerie ignorait le blocage : l'ancienne conversation restait visible ;
 *   · /admin/signalements ne savait que marquer « traité » : le contenu restait en ligne ;
 *   · les parcours partagés et leurs avis publiaient du texte sans le filtre ;
 *   · un club ou un défi refusé pour grossièreté s'affichait comme une erreur générique ;
 *   · le refus d'un avis grossier annonçait une « relecture » qui n'existe pas.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import type { SupabaseClient } from "@supabase/supabase-js";
import { chargerMessages } from "../src/lib/messages/charger";
import { agirSurSignalement, DUREE_SUSPENSION } from "../src/lib/moderation/actionsEditeur";
import { refusDe } from "../src/lib/avis/store";

let passed = 0; const fails: string[] = [];
let enAttente: Promise<void> = Promise.resolve();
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
type Op = { table: string; action: "select" | "insert" | "update" | "upsert" | "delete"; valeur?: unknown; filtres: string[] };
function fauxClient(repondre: (op: Op) => Rep, auth: Record<string, (...a: unknown[]) => Promise<unknown>> = {}) {
  const ops: Op[] = [];
  const appelsAuth: { nom: string; args: unknown[] }[] = [];
  const client = {
    from(table: string) {
      const op: Op = { table, action: "select", filtres: [] };
      const b: Record<string, unknown> = {};
      for (const m of ["eq", "gte", "lte", "in", "limit", "order", "maybeSingle", "single", "neq", "is", "not", "or", "contains"]) {
        b[m] = (...a: unknown[]) => { op.filtres.push(`${m}:${a.map((x) => (typeof x === "object" ? JSON.stringify(x) : String(x))).join(",")}`); return b; };
      }
      b.select = () => b;
      for (const a of ["insert", "update", "upsert", "delete"] as const) b[a] = (v?: unknown) => { op.action = a; op.valeur = v; return b; };
      b.then = (ok: (r: Rep) => unknown, ko?: (e: unknown) => unknown) => {
        ops.push({ ...op, filtres: [...op.filtres] });
        return Promise.resolve({ data: null, error: null, ...repondre(op) }).then(ok, ko);
      };
      return b;
    },
    storage: { from: () => ({ remove: async () => ({ data: [], error: null }) }) },
    auth: {
      admin: new Proxy({}, {
        get: (_t, nom: string) => async (...args: unknown[]) => {
          appelsAuth.push({ nom, args });
          return auth[nom] ? auth[nom](...args) : { data: null, error: null };
        },
      }),
    },
  };
  return { client: client as unknown as SupabaseClient, ops, appelsAuth };
}
const auJournal = (ops: Op[]) => ops.filter((o) => o.table === "error_logs" && o.action === "insert").map((o) => o.valeur as { source: string; message: string });

const MOI = "11111111-1111-4111-8111-111111111111";
const AMI = "22222222-2222-4222-8222-222222222222";
const BLOQUE = "33333333-3333-4333-8333-333333333333";
const SIG = "55555555-5555-4555-8555-555555555555";
const CONTENU = "66666666-6666-4666-8666-666666666666";

const msg = (id: string, type: string, avec: string) => ({
  id, type, read: true, created_at: "2026-12-17T10:00:00Z",
  data: type === "athlete_message" ? { from: "athlete", from_id: avec, from_name: "X", body: "salut", ts: "2026-12-17T10:00:00Z" } : { from: "athlete", from_id: MOI, to_id: avec, to_name: "X", body: "salut", ts: "2026-12-17T10:00:00Z" },
});

section("\nAPPLE 1.2 — la messagerie respecte le blocage");

test("un compte bloqué (dans un sens OU dans l'autre) disparaît de la messagerie", async () => {
  const sb = fauxClient(() => ({ data: [msg("m1", "athlete_message", AMI), msg("m2", "athlete_message", BLOQUE), msg("m3", "athlete_message_sent", BLOQUE)] }));
  const admin = fauxClient((op) => (op.table === "blocages" ? { data: [{ bloqueur: BLOQUE, bloque: MOI }] } : { data: [] }));
  const r = await chargerMessages(sb.client, admin.client, MOI);
  assert.equal(r.erreur, undefined);
  assert.deepEqual(r.msgs.map((m) => m.id), ["m1"], "la conversation avec un compte bloqué reste affichée");
});

test("blocages illisibles : une ERREUR, jamais la conversation bloquée affichée", async () => {
  const sb = fauxClient(() => ({ data: [msg("m2", "athlete_message", BLOQUE)] }));
  const admin = fauxClient((op) => (op.table === "blocages" ? { error: { message: "timeout", code: "57014" } } : { data: [] }));
  const r = await chargerMessages(sb.client, admin.client, MOI);
  assert.ok(r.erreur, "une panne des blocages montre tout");
  assert.equal(r.msgs.length, 0);
  // Table pas encore créée (045) : aucun blocage n'existe, les messages s'affichent.
  const sans = fauxClient((op) => (op.table === "blocages" ? { error: { message: "relation blocages does not exist", code: "42P01" } } : { data: [] }));
  assert.equal((await chargerMessages(sb.client, sans.client, MOI)).msgs.length, 1);
});

test("l'envoi à un compte bloqué est refusé PAR LE SERVEUR, comme « pas ami », avant toute écriture", () => {
  const src = codeNu("src/app/api/messages/route.ts");
  const garde = src.indexOf("const bloque = await bloqueEntre(admin, user.id, destinataire);");
  assert.ok(garde > 0, "plus de contrôle du blocage à l'envoi");
  assert.match(src.slice(garde, garde + 400), /if \(bloque === null\) return echec\([^)]*"panne", 503\);\s*if \(bloque \|\| !peutEcrire\(user\.id, destinataire/);
  assert.ok(src.indexOf('from("notifications").insert([') > garde, "le message est écrit avant le contrôle du blocage");
});

test("« Bloquer » à côté de « Signaler » dans la conversation ; un compte bloqué ne se voit plus proposer « suivre »", () => {
  const src = codeNu("src/components/messages/MessageThread.tsx");
  const signaler = src.indexOf('<BoutonSignaler type="message"');
  const bloquer = src.indexOf("onClick={() => void bloquer(m.avec!, nomConv)}");
  assert.ok(signaler > 0 && bloquer > signaler && bloquer - signaler < 600, "le bouton Bloquer n'est plus à côté de Signaler");
  assert.match(src, /fetch\("\/api\/social\/bloquer", \{ method: "POST"[^;]*JSON\.stringify\(\{ athleteId: id, bloquer: true \}\)/);
  assert.match(src, /if \(!r\.ok \|\| !j\.ok \|\| j\.bloque !== true\) \{ toast\.error\(d\["bloquerEchec"\]\); return; \}/, "un blocage refusé s'affiche réussi");
  // La branche « bloqué » passe AVANT « plus ami » (qui propose de suivre).
  const b = src.indexOf('{aQui && bloques.has(aQui) ? (');
  const p = src.indexOf(") : plusAmi ? (");
  assert.ok(b > 0 && p > b, "un compte bloqué tombe sur « suis-le depuis son profil »");
  assert.doesNotMatch(src.slice(b, p), /suivreEnRetour|href=\{`\/dashboard\/athletes/);
  for (const l of ["fr", "en", "de", "es", "pt"]) {
    const bloc = readFileSync("src/components/messages/MessageThread.tsx", "utf8").split(new RegExp(`\\n  ${l}: \\{`))[1] ?? "";
    for (const k of ["bloquer", "bloquerConfirme", "bloqueOk", "bloquerEchec", "bloqueFil"]) assert.match(bloc.slice(0, 6000), new RegExp(`"${k}": "`), `${l} : ${k}`);
  }
});

section("\nAPPLE 1.2 — l'éditeur retire le contenu et suspend l'auteur");

type Sc = { signalement?: Rep; suppression?: Rep; marquage?: Rep; utilisateur?: { email: string } | null; ban?: { error: unknown } };
function monter(type: string, s: Sc = {}) {
  const f = fauxClient((op) => {
    if (op.table === "signalements" && op.action === "select") return s.signalement ?? { data: { id: SIG, type_contenu: type, contenu_id: CONTENU, auteur_id: AMI } };
    if (op.table === "signalements" && op.action === "update") return s.marquage ?? { data: null };
    if (op.action === "delete") return s.suppression ?? { data: [{ id: CONTENU }] };
    return { data: [] };
  }, {
    getUserById: async () => ({ data: { user: s.utilisateur === undefined ? { email: "coureur@exemple.fr" } : s.utilisateur }, error: null }),
    updateUserById: async () => s.ban ?? { data: {}, error: null },
  });
  return f;
}

test("retirer un commentaire : supprimé, signalement traité, geste au journal", async () => {
  const f = monter("commentaire");
  const r = await agirSurSignalement(f.client, { editeur: MOI, id: SIG, action: "retirer" });
  assert.deepEqual(r, { ok: true, detail: "Contenu supprimé." });
  const sup = f.ops.find((o) => o.action === "delete");
  assert.equal(sup?.table, "post_comments");
  assert.ok(sup?.filtres.includes(`eq:id,${CONTENU}`));
  const maj = f.ops.find((o) => o.table === "signalements" && o.action === "update");
  assert.equal((maj?.valeur as { statut: string }).statut, "traite");
  assert.match(auJournal(f.ops)[0]?.message ?? "", /contenu retiré \(commentaire\)/);
});

test("chaque type va dans SA table ; un message ne touche que la copie reçue", async () => {
  for (const [type, table] of [["post", "activity_posts"], ["message", "notifications"], ["club", "clubs"], ["defi", "challenges"], ["photo", "seance_photos"]] as const) {
    const f = monter(type);
    assert.equal((await agirSurSignalement(f.client, { editeur: MOI, id: SIG, action: "retirer" })).ok, true, type);
    assert.equal(f.ops.find((o) => o.action === "delete")?.table, table, type);
    if (type === "message") assert.ok(f.ops.find((o) => o.action === "delete")?.filtres.includes("eq:type,athlete_message"));
  }
  // Un avis est DÉPUBLIÉ, son texte intact (directive UE 2019/2161).
  const avis = fauxClient((op) => (op.table === "signalements" && op.action === "select" ? { data: { id: SIG, type_contenu: "avis", contenu_id: CONTENU, auteur_id: AMI } }
    : op.table === "notifications" && op.action === "select" ? { data: { data: { note: 1, texte: "Texte d'origine", auteur: "A.", at: "", publie: true } } } : { data: [] }));
  const r = await agirSurSignalement(avis.client, { editeur: MOI, id: SIG, action: "retirer" });
  assert.deepEqual(r, { ok: true, detail: "Avis dépublié." });
  const maj = avis.ops.find((o) => o.table === "notifications" && o.action === "update")?.valeur as { data: { publie: boolean; texte: string } };
  assert.equal(maj.data.publie, false);
  assert.equal(maj.data.texte, "Texte d'origine");
  assert.ok(!avis.ops.some((o) => o.action === "delete"), "un avis supprimé au lieu d'être dépublié");
});

test("signalement de REPLI (avant 059, rangé sous le profil) : « Retirer » vise la photo nommée, jamais la photo de profil", async () => {
  const f = monter("profil", { signalement: { data: { id: SIG, type_contenu: "profil", contenu_id: AMI, auteur_id: AMI, precisions: `[photo ${CONTENU}] insulte` } } });
  const r = await agirSurSignalement(f.client, { editeur: MOI, id: SIG, action: "retirer" });
  assert.deepEqual(r, { ok: true, detail: "Contenu supprimé." });
  const sup = f.ops.find((o) => o.action === "delete");
  assert.equal(sup?.table, "seance_photos");
  assert.ok(sup?.filtres.includes(`eq:id,${CONTENU}`));
  assert.ok(!f.ops.some((o) => o.table === "profiles"), "la photo de profil retirée à la place du contenu signalé");
  // Un vrai signalement de profil retire bien la photo de profil.
  const vrai = monter("profil", { signalement: { data: { id: SIG, type_contenu: "profil", contenu_id: AMI, auteur_id: AMI, precisions: "photo choquante" } } });
  assert.equal((await agirSurSignalement(vrai.client, { editeur: MOI, id: SIG, action: "retirer" })).ok, true);
  assert.ok(vrai.ops.some((o) => o.table === "profiles" && o.action === "update"));
  assert.match(codeNu("src/components/admin/SignalementsAdmin.tsx"), /RETRAIT\[contenuVise\(s\.type, s\.contenuId, s\.precisions\)\.type\]/, "la confirmation annonce la photo de profil");
});

test("une suppression en ERREUR : 500, journalisée, le signalement reste à traiter", async () => {
  const f = monter("post", { suppression: { error: { message: "permission denied", code: "42501" } } });
  const r = await agirSurSignalement(f.client, { editeur: MOI, id: SIG, action: "retirer" });
  assert.equal(r.ok, false);
  assert.equal(!r.ok && r.status, 500);
  assert.ok(!f.ops.some((o) => o.table === "signalements" && o.action === "update"), "marqué traité alors que le contenu est en ligne");
  assert.match(auJournal(f.ops)[0]?.message ?? "", /NON retiré/);
});

test("suspendre l'auteur : bannissement Supabase Auth, signalement traité, journal", async () => {
  const f = monter("post");
  const r = await agirSurSignalement(f.client, { editeur: MOI, id: SIG, action: "suspendre" });
  assert.equal(r.ok, true);
  const ban = f.appelsAuth.find((a) => a.nom === "updateUserById");
  assert.deepEqual(ban?.args, [AMI, { ban_duration: DUREE_SUSPENSION }]);
  assert.ok(f.ops.some((o) => o.table === "signalements" && o.action === "update"));
  assert.match(auJournal(f.ops)[0]?.message ?? "", /auteur suspendu/);
});

test("jamais un compte éditeur, jamais soi-même ; un refus de l'API est lu", async () => {
  const admin = monter("post", { utilisateur: { email: "cypriendumez@outlook.fr" } });
  const r = await agirSurSignalement(admin.client, { editeur: MOI, id: SIG, action: "suspendre" });
  assert.equal(!r.ok && r.status, 400);
  assert.ok(!admin.appelsAuth.some((a) => a.nom === "updateUserById"), "un compte éditeur suspendu");
  const soi = monter("post", { signalement: { data: { id: SIG, type_contenu: "post", contenu_id: CONTENU, auteur_id: MOI } } });
  assert.equal((await agirSurSignalement(soi.client, { editeur: MOI, id: SIG, action: "suspendre" })).ok, false);
  const refus = monter("post", { ban: { error: { message: "User not allowed" } } });
  const r3 = await agirSurSignalement(refus.client, { editeur: MOI, id: SIG, action: "suspendre" });
  assert.equal(!r3.ok && r3.status, 500);
  assert.ok(!refus.ops.some((o) => o.table === "signalements" && o.action === "update"), "marqué traité alors que l'auteur n'est pas suspendu");
});

test("la route est gardée (compte éditeur ET appareil de confiance) AVANT toute lecture ; l'écran a les deux boutons", () => {
  const src = codeNu("src/app/api/admin/signalements/action/route.ts");
  const garde = src.indexOf("if (!user || !estAdmin(user?.email) || await appareilRefuse(user.id)) {");
  assert.ok(garde > 0, "plus de garde admin");
  for (const apres of ["createAdminClient()", "agirSurSignalement(", "req.json("]) assert.ok(src.indexOf(apres) > garde, `${apres} avant la garde`);
  const ecran = codeNu("src/components/admin/SignalementsAdmin.tsx");
  assert.match(ecran, /onClick=\{\(\) => void agir\(s, "retirer"\)\}/);
  assert.match(ecran, /onClick=\{\(\) => void agir\(s, "suspendre"\)\}/);
  assert.match(ecran, /if \(!window\.confirm\(question\)\) return;/, "un geste définitif sans confirmation");
  assert.match(ecran, /if \(!r\.ok \|\| !j\.ok\) throw new Error/, "« fait » affiché sans le oui du serveur");
});

section("\nAPPLE 1.2 — le filtre sur tout texte public, et son vrai motif à l'écran");

test("parcours partagés et avis de parcours passent par le filtre AVANT d'écrire", () => {
  for (const [f, ecriture] of [["src/app/api/community/routes/route.ts", '.from("community_routes")\n    .insert('], ["src/app/api/community/reviews/route.ts", '.from("route_reviews")\n    .upsert(']] as const) {
    const src = codeNu(f);
    const filtre = src.indexOf("verdictGrossierete(");
    assert.ok(filtre > 0, `${f} : plus de filtre`);
    assert.ok(src.indexOf(ecriture) > filtre, `${f} : écrit avant de filtrer`);
    assert.match(src.slice(filtre, filtre + 500), /motif: "grossierete" \}, \{ status: 422 \}\)/);
  }
  assert.match(codeNu("src/app/api/community/routes/route.ts"), /verdictGrossierete\(\[name, description, region, city\]/);
});

test("club et défi refusés pour grossièreté : le vrai motif, traduit (plus l'erreur générique)", () => {
  const src = codeNu("src/components/clubs/ClubsHub.tsx");
  assert.equal((src.match(/setErr\(j\?\.motif === "grossierete" \? REFUS_GROSSIERETE\[lang\] \?\? REFUS_GROSSIERETE\.fr : erreurServeur/g) ?? []).length, 2);
  for (const f of ["src/app/api/clubs/route.ts", "src/app/api/challenges/route.ts"]) assert.match(codeNu(f), /motif: "grossierete" \}, \{ status: 422 \}/, f);
});

test("le refus d'un avis grossier n'annonce plus une « relecture » qui n'existe pas", () => {
  for (const t of ["Ce coach est de la merde complète", "m e r d e, vraiment pas terrible du tout"]) {
    const r = refusDe(3, t) ?? "";
    assert.ok(r, `pas refusé : ${t}`);
    assert.doesNotMatch(r, /relecture/i);
  }
});

void (async () => {
  await enAttente;
  console.log(`\n${passed} test(s) passé(s), ${fails.length} échec(s)`);
  if (fails.length) { for (const f of fails) console.log("  ✗ " + f); process.exit(1); }
})();
