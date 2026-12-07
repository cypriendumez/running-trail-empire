/**
 * SIGNALER UNE RÉPONSE DE L'IA (03/12/2026, Google Play : contenu généré par l'IA).
 *
 * Google Play exige qu'un texte produit par l'IA puisse être signalé SANS quitter l'application.
 * Ce fichier fige : la logique de la route (session, limite de débit, validation, lecture de
 * `{ error }`, jamais de faux « merci » tant que la table manque, un doublon ne prévient pas deux
 * fois), les listes du code égales aux `check` de la migration 052, l'e-mail à l'éditeur SANS le
 * texte, la file de l'admin, et le bouton sous CHAQUE texte rédigé par l'IA, dans les 5 langues.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import type { SupabaseClient } from "@supabase/supabase-js";
import { signalerIa, nettoyerExtrait, empreinteExtrait, tableSignalementsIaAbsente, type DepsSignalementIa } from "../src/lib/moderation/signalementIa";
import { EXTRAIT_IA_MAX, FONCTIONS_IA, MOTIFS_IA } from "../src/lib/moderation/signalementIaTypes";
import { SIGNALER_IA_I18N } from "../src/components/moderation/signalerIaI18n";

let passed = 0; const fails: string[] = [];
let enAttente: Promise<void> = Promise.resolve();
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
type Op = { table: string; action: "select" | "insert" | "update" | "upsert" | "delete"; valeur?: unknown; options?: unknown };
function fauxClient(repondre: (op: Op) => Rep) {
  const ops: Op[] = [];
  const client = {
    from(table: string) {
      const op: Op = { table, action: "select" };
      const b: Record<string, unknown> = {};
      for (const m of ["eq", "gte", "lte", "in", "limit", "order", "maybeSingle", "single", "neq", "is", "not", "or", "select"]) b[m] = () => b;
      for (const a of ["insert", "update", "upsert", "delete"] as const) b[a] = (v?: unknown, o?: unknown) => { op.action = a; op.valeur = v; op.options = o; return b; };
      b.then = (ok: (r: Rep) => unknown, ko?: (e: unknown) => unknown) => {
        ops.push({ ...op });
        return Promise.resolve({ data: null, error: null, ...repondre(op) }).then(ok, ko);
      };
      return b;
    },
  };
  return { client: client as unknown as SupabaseClient, ops };
}
const auJournal = (ops: Op[]) => ops.filter((o) => o.table === "error_logs" && o.action === "insert").map((o) => o.valeur as { source: string; message: string });

const MOI = "11111111-1111-4111-8111-111111111111";
const TEXTE = "Fais 10 × 400 m à 3'20/km avec 1 min de récupération.";
const corpsValide = { fonction: "analyse_seance", motif: "dangereux", extrait: TEXTE, precisions: "Trop dur pour moi" };

function monter(s: { ecriture?: Rep; autorise?: boolean } = {}) {
  const session = fauxClient((op) => (op.table === "signalements_ia" ? s.ecriture ?? { data: [{ id: "sig-ia-1" }] } : { data: null }));
  const admin = fauxClient(() => ({ data: [] }));
  const prevenus: unknown[] = []; const cles: string[] = [];
  const deps: DepsSignalementIa = {
    sb: session.client, admin: admin.client, userId: MOI,
    autoriser: async (cle) => { cles.push(cle); return s.autorise ?? true; },
    prevenir: async (x) => { prevenus.push(x); },
  };
  return { deps, session, admin, prevenus, cles };
}

console.log("Signaler une réponse de l'IA (Google Play)");

test("un signalement valide s'écrit avec la SESSION, sans doublon possible, et prévient l'éditeur", async () => {
  const m = monter();
  const r = await signalerIa(m.deps, corpsValide);
  assert.equal(r.status, 200);
  assert.deepEqual(r.body, { ok: true, deja: false });
  assert.deepEqual(m.cles, [`signaler-ia:${MOI}`], "la limite de débit n'est plus consultée par compte");
  const ec = m.session.ops.find((o) => o.table === "signalements_ia");
  assert.ok(ec && ec.action === "upsert", "le signalement n'est plus écrit par la session");
  const v = ec.valeur as Record<string, unknown>;
  assert.equal(v.signaleur, MOI); assert.equal(v.fonction, "analyse_seance"); assert.equal(v.motif, "dangereux");
  assert.equal(v.extrait, TEXTE); assert.equal(v.empreinte, empreinteExtrait(TEXTE)); assert.equal(v.precisions, "Trop dur pour moi");
  assert.deepEqual(ec.options, { onConflict: "signaleur,fonction,empreinte", ignoreDuplicates: true });
  assert.equal(m.admin.ops.filter((o) => o.table === "signalements_ia").length, 0, "le service role écrit le signalement : la RLS ne joue plus");
  assert.deepEqual(m.prevenus, [{ id: "sig-ia-1", fonction: "analyse_seance", motif: "dangereux" }]);
});

test("la même réponse signalée deux fois : « déjà signalé », l'éditeur n'est pas prévenu une 2e fois", async () => {
  const m = monter({ ecriture: { data: [] } });
  const r = await signalerIa(m.deps, corpsValide);
  assert.deepEqual(r, { status: 200, body: { ok: true, deja: true } });
  assert.equal(m.prevenus.length, 0);
});

test("trop de signalements : 429, rien d'écrit", async () => {
  const m = monter({ autorise: false });
  const r = await signalerIa(m.deps, corpsValide);
  assert.equal(r.status, 429); assert.equal((r.body as { code: string }).code, "trop");
  assert.equal(m.session.ops.length, 0);
});

test("une demande invalide est refusée (fonction, motif, texte vide), rien d'écrit", async () => {
  for (const corps of [null, { ...corpsValide, fonction: "kine" }, { ...corpsValide, motif: "spam" }, { ...corpsValide, extrait: "   " }, { ...corpsValide, extrait: 42 }]) {
    const m = monter();
    const r = await signalerIa(m.deps, corps);
    assert.equal(r.status, 400, JSON.stringify(corps)); assert.equal((r.body as { code: string }).code, "invalide");
    assert.equal(m.session.ops.length, 0);
  }
});

test("table absente (052 pas exécutée) : 503 « pas encore », journalisé, jamais un faux merci", async () => {
  const m = monter({ ecriture: { data: null, error: { code: "PGRST205", message: "Could not find the table 'public.signalements_ia' in the schema cache" } } });
  const r = await signalerIa(m.deps, corpsValide);
  assert.equal(r.status, 503); assert.equal((r.body as { code: string }).code, "pas_encore");
  assert.ok(auJournal(m.admin.ops).some((j) => /052/.test(j.message)), "l'absence de la table n'est plus journalisée");
  assert.equal(m.prevenus.length, 0);
  assert.ok(tableSignalementsIaAbsente({ code: "42P01", message: "" }));
  assert.ok(!tableSignalementsIaAbsente({ code: "23514", message: "violates check constraint" }));
});

test("une autre erreur de la base : 500 « panne », journalisée avec son code", async () => {
  const m = monter({ ecriture: { data: null, error: { code: "42501", message: "new row violates row-level security policy" } } });
  const r = await signalerIa(m.deps, corpsValide);
  assert.equal(r.status, 500); assert.equal((r.body as { code: string }).code, "panne");
  assert.ok(auJournal(m.admin.ops).some((j) => j.message.includes("42501")), "l'échec n'est plus journalisé");
  assert.equal(m.prevenus.length, 0);
});

test("le texte est nettoyé et borné à 4 000 caractères (contrainte de 052)", () => {
  assert.equal(nettoyerExtrait("  a\u0000b\u0007c  "), "abc");
  assert.equal(nettoyerExtrait("x".repeat(EXTRAIT_IA_MAX + 50))?.length, EXTRAIT_IA_MAX);
  assert.equal(nettoyerExtrait(""), null);
  assert.match(empreinteExtrait("x"), /^[0-9a-f]{64}$/);
});

test("les listes du code sont celles des `check` de la migration 052", () => {
  const sql = readFileSync("supabase/migrations/052_signalements_ia.sql", "utf8");
  const liste = (nom: string) => {
    const m = sql.match(new RegExp(`${nom} check \\((\\w+) in \\(([^)]*)\\)\\)`));
    assert.ok(m, `contrainte ${nom} introuvable`);
    return m[2].split(",").map((x) => x.trim().replace(/'/g, ""));
  };
  assert.deepEqual(liste("signalements_ia_fonction_valide"), [...FONCTIONS_IA]);
  assert.deepEqual(liste("signalements_ia_motif_valide"), [...MOTIFS_IA]);
  assert.match(sql, new RegExp(`char_length\\(extrait\\) between 1 and ${EXTRAIT_IA_MAX}\\b`));
  assert.match(sql, /constraint signalements_ia_unique unique \(signaleur, fonction, empreinte\)/);
  assert.match(sql, /signaleur\s+uuid not null references public\.profiles\(id\) on delete cascade/, "le texte signalé survivrait au compte");
  assert.match(sql, /with check \(auth\.uid\(\) = signaleur and statut = 'nouveau' and traite_at is null\)/);
  assert.match(sql, /revoke all on table public\.signalements_ia from anon;/);
  assert.match(sql, /alter column created_by drop not null;[\s\S]*foreign key \(created_by\) references public\.profiles\(id\) on delete set null/, "un défi d'équipe bloquerait encore la suppression d'un compte");
});

test("l'e-mail à l'éditeur ne porte ni le texte ni le nom", () => {
  const src = codeNu("src/lib/moderation/signalementIa.ts");
  const mail = src.slice(src.indexOf("export async function prevenirEditeurIa"));
  assert.ok(mail.length > 200);
  assert.ok(!/extrait|full_name|precisions/.test(mail), "le texte, les précisions ou le nom partent par e-mail");
  assert.match(mail, /\/admin\/signalements/);
});

test("la route exige une session et passe par la logique testée", () => {
  const route = codeNu("src/app/api/signalements/ia/route.ts");
  assert.match(route, /if \(!user\) return NextResponse\.json\(\{ ok: false, code: "non_authentifie"[^\n]*\{ status: 401 \}\);/);
  assert.match(route, /await signalerIa\(\{/);
  assert.match(route, /autoriserPartage\(admin, cle, SIGNALEMENTS_IA_PAR_HEURE, 60 \* 60_000\)/);
});

test("l'admin lit la file de l'IA et la marque traitée, route gardée", () => {
  const route = codeNu("src/app/api/admin/signalements/route.ts");
  assert.equal((route.match(/if \(!user \|\| !estAdmin\(user\?\.email\) \|\| await appareilRefuse\(user\.id\)\) \{/g) ?? []).length, 2);
  assert.match(route, /lireSignalementsIa\(admin\)/);
  assert.match(route, /const table = quelle === "ia" \? "signalements_ia" : "signalements";/);
  assert.match(route, /await admin\.from\(table\)\.update\(\{ statut, traite_at: traiteAt \}\)/);
  const lire = codeNu("src/lib/moderation/lireSignalements.ts");
  assert.match(lire, /if \(error\) return \{ ok: false, raison: tableSignalementsIaAbsente\(error\) \? "absente" : "panne" \};/);
  const page = codeNu("src/app/admin/signalements/page.tsx");
  assert.match(page, /initialIa=\{ia\.ok \? ia\.lignes : \[\]\} indisponibleIa=\{ia\.ok \? null : ia\.raison\}/);
  const ecran = codeNu("src/components/admin/SignalementsAdmin.tsx");
  assert.match(ecran, /onClick=\{\(\) => changer\(s\.id, "traite", true\)\}/);
  assert.match(ecran, /\{s\.extrait\}/);
});

test("le bouton est sous CHAQUE texte rédigé par l'IA", () => {
  const ecrans: [string, RegExp][] = [
    ["src/components/cours/CoursChat.tsx", /\{m\.ia && <SignalerReponseIA fonction="cours" texte=\{m\.text\}/],
    ["src/components/activity/AnalyseCoach.tsx", /<SignalerReponseIA fonction="analyse_seance" texte=\{texte\}/],
    ["src/components/training/AvisCoach.tsx", /<SignalerReponseIA fonction="avis_coach" texte=\{texte\}/],
    ["src/components/dashboard/BilanSemaine.tsx", /<SignalerReponseIA fonction="bilan" texte=\{texte\}/],
    ["src/components/support/SupportBubble.tsx", /<SignalerReponseIA fonction="assistant" texte=\{m\.text\}/],
  ];
  for (const [f, re] of ecrans) assert.match(codeNu(f), re, f);
  const bento = codeNu("src/components/dashboard/BentoDashboard.tsx");
  assert.match(bento, /<SignalerReponseIA fonction="seance_du_jour" texte=\{\[aiSession\.title/);
  assert.equal((bento.match(/\{coachSession\?\.ia && <SignalerReponseIA fonction="seance_du_jour" sombre/g) ?? []).length, 2, "la séance du coach rédigée par l'IA n'a plus son bouton");
  assert.match(bento, /<SignalerReponseIA fonction="analyse_seance" texte=\{analyse\.texte\}/);
  // Chaque mention « rédigé par l'IA » a son bouton à côté : autant de boutons que de mentions,
  // à l'exception de la bannière compacte de la séance proposée (même texte que sa carte).
  const mentions = (bento.match(/data-ai-generated/g) ?? []).length;
  const boutons = (bento.match(/<SignalerReponseIA /g) ?? []).length;
  assert.equal(boutons, mentions - 1, `${mentions} textes d'IA, ${boutons} boutons dans le tableau de bord`);
});

test("le bouton lit la vraie réponse du serveur, jamais un « merci » d'office", () => {
  const src = codeNu("src/components/moderation/SignalerReponseIA.tsx");
  assert.match(src, /if \(r\.ok && j\.ok\) \{ setEtat\(\{ t: "fait", deja: !!j\.deja \}\); return; \}/);
  assert.match(src, /fetch\("\/api\/signalements\/ia"/);
  assert.match(src, /extrait: texte\.slice\(0, EXTRAIT_IA_MAX\)/);
  assert.match(src, /\{d\.copie\}/, "la personne n'est plus prévenue que le texte part avec le signalement");
});

test("les textes du bouton existent dans les 5 langues", () => {
  for (const l of ["fr", "en", "de", "es", "pt"] as const) {
    const d = SIGNALER_IA_I18N[l];
    assert.ok(d, `langue absente : ${l}`);
    for (const m of MOTIFS_IA) assert.ok(d.motifs[m]?.trim(), `${l} : motif ${m}`);
    for (const k of ["bouton", "explication", "copie", "merci", "deja", "envoyer"] as const) assert.ok(d[k]?.trim(), `${l} : ${k}`);
    for (const k of ["trop", "pas_encore", "panne", "invalide", "reseau", "non_authentifie"] as const) assert.ok(d.erreurs[k]?.trim(), `${l} : erreur ${k}`);
    assert.ok(d.erreurs.pas_encore.includes("{email}"), `${l} : l'adresse de repli n'est plus proposée`);
  }
});

void (async () => {
  await enAttente;
  console.log(`\n${passed} test(s) passé(s), ${fails.length} échec(s)`);
  if (fails.length) { for (const f of fails) console.log("  ✗ " + f); process.exit(1); }
})();
