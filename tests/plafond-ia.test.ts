/**
 * LE PLAFOND D'IA NE SE CONTOURNE PLUS (25/12/2026). Quatre défauts constatés dans le code et en base :
 *  1. le compteur vivait dans `notifications`, que le coureur a le droit d'effacer ;
 *  2. « lire, puis écrire » laissait passer ensemble des appels simultanés ;
 *  3. les trois relectures Premium par jour repartaient de zéro au changement d'objectif ;
 *  4. la séance du jour coûtait un échange même resservie depuis la mémoire.
 *
 *   npx tsx tests/plafond-ia.test.ts
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import type { SupabaseClient } from "@supabase/supabase-js";

process.env.NEXT_PUBLIC_SUPABASE_URL = "http://base.test";
process.env.SUPABASE_SERVICE_ROLE_KEY = "cle-de-service";
process.env.GEMINI_API_KEY = "cle-modele";

let passes = 0; const fails: string[] = [];
async function test(nom: string, fn: () => void | Promise<void>) {
  try { await fn(); passes++; console.log(`  ✓ ${nom}`); }
  catch (e) { fails.push(nom); console.log(`  ✗ ${nom}\n      ${e instanceof Error ? e.message : String(e)}`); }
}
const codeNu = (p: string) => readFileSync(p, "utf8").replace(/\/\*[\s\S]*?\*\//g, "")
  .split("\n").map((l) => l.replace(/(^|[^:])\/\/.*$/, "$1")).join("\n");

/** Le compteur de la base (migration 037) : compte et décide en une opération, refus compris. */
function compteur() {
  const comptes = new Map<string, number>(); const vus: { cle: string; fenetre: number; max: number }[] = [];
  const frapper = (a: { p_cle: string; p_fenetre_ms: number; p_max: number }) => {
    vus.push({ cle: a.p_cle, fenetre: a.p_fenetre_ms, max: a.p_max });
    const n = (comptes.get(a.p_cle) ?? 0) + 1; comptes.set(a.p_cle, n);
    return n <= a.p_max;
  };
  return { comptes, vus, frapper };
}
const attendre = () => new Promise((ok) => setTimeout(ok, 1));

void (async () => {
  const { consommerAppelIA, compterAppelDuJour, PLAFOND_JOUR, PLAFOND_SUPPORT_JOUR } = await import("../src/lib/billing/aiQuota");
  const { exigeAcces } = await import("../src/lib/billing/guard");
  const { relireSemaine } = await import("../src/lib/ai/relectureServeur");
  const { planBorne } = await import("../src/lib/ai/ajustement");
  const { APPELS_MAX_JOUR } = await import("../src/lib/ai/relectureSemaine");

  // Une base qui n'a QUE la fonction : tout retour à une lecture de table échoue.
  const baseCompteur = (c = compteur()) => ({
    c, client: { rpc: async (nom: string, a: never) => { await attendre(); assert.equal(nom, "rate_limit_hit"); return { data: c.frapper(a), error: null }; } } as unknown as SupabaseClient,
  });

  console.log("\nLE COMPTEUR");

  await test("cinquante appels simultanés : exactement le plafond passe", async () => {
    const b = baseCompteur();
    const r = await Promise.all(Array.from({ length: 50 }, () => consommerAppelIA(b.client, "u", "premium")));
    assert.equal(r.filter((x) => x.accorde).length, PLAFOND_JOUR.premium);
    assert.ok(r.every((x) => !x.indisponible), "un plafond atteint se fait passer pour une panne");
    assert.ok(b.c.vus.every((v) => v.fenetre === 86_400_000), "la fenêtre n'est plus d'une journée");
  });

  await test("chaque coureur, le coach et l'aide ont leur compteur", async () => {
    const b = baseCompteur();
    for (let i = 0; i < PLAFOND_SUPPORT_JOUR.premium; i++) assert.equal((await consommerAppelIA(b.client, "u", "premium", "support")).accorde, true);
    // Insister au-delà du plafond du COACH : avec un compteur commun, il serait bloqué lui aussi.
    for (let i = 0; i < PLAFOND_JOUR.premium + 5; i++) assert.equal((await consommerAppelIA(b.client, "u", "premium", "support")).accorde, false, "l'aide n'a plus de plafond");
    assert.equal((await consommerAppelIA(b.client, "u", "premium")).accorde, true, "l'aide mange les échanges du coach");
    assert.equal((await consommerAppelIA(b.client, "v", "premium", "support")).accorde, true, "un coureur bloque les autres");
  });

  await test("qui insiste pendant l'essai puis s'abonne n'est pas bloqué jusqu'au lendemain", async () => {
    const b = baseCompteur();
    for (let i = 0; i < 40; i++) await consommerAppelIA(b.client, "u", "essai");
    assert.equal((await consommerAppelIA(b.client, "u", "premium")).accorde, true);
  });

  await test("un compteur muet FERME le plafond, et le dit", async () => {
    const pannes = [
      { rpc: async () => ({ data: null, error: { code: "XX000", message: "base en panne" } }) },
      { rpc: async () => ({ data: null, error: null }) },
      { rpc: async () => { throw new Error("réseau"); } },
    ];
    for (const p of pannes) {
      const r = await compterAppelDuJour(p as unknown as SupabaseClient, "k", 5);
      assert.equal(r.accorde, false, "une base illisible ouvre le plafond");
      assert.ok(r.indisponible, "la panne se fait passer pour un plafond atteint");
    }
  });

  await test("le compteur ne revient pas dans une table que le coureur peut modifier", () => {
    assert.doesNotMatch(codeNu("src/lib/billing/aiQuota.ts"), /\.from\(|notifications/);
    const sql = readFileSync("supabase/migrations/037_limiteur_partage.sql", "utf8");
    assert.match(sql, /revoke all on function public\.rate_limit_hit\(text, bigint, int\) from public, anon, authenticated;/);
    assert.match(sql, /alter table public\.rate_limits enable row level security;/);
  });

  // ── Le vrai client Supabase et le vrai modèle, réseau simulé ────────────────
  const vraiFetch = globalThis.fetch;
  const reseau = { c: compteur(), autorisations: [] as string[], modele: 0, compteurEnPanne: false, journal: [] as string[] };
  globalThis.fetch = (async (u: RequestInfo | URL, init?: RequestInit) => {
    const url = String(u instanceof Request ? u.url : u);
    const json = (v: unknown, status = 200) => new Response(JSON.stringify(v), { status, headers: { "content-type": "application/json" } });
    if (url.includes("/rpc/rate_limit_hit")) {
      reseau.autorisations.push(new Headers(init?.headers).get("authorization") ?? "");
      if (reseau.compteurEnPanne) return json({ code: "XX000", message: "panne" }, 500);
      return json(reseau.c.frapper(JSON.parse(String(init?.body))));
    }
    if (url.includes("generativelanguage")) { reseau.modele++; return json({ candidates: [{ content: { parts: [{ text: "[]" }] }, finishReason: "STOP" }] }); }
    if (url.includes("error_logs") && init?.method === "POST") reseau.journal.push(String(init.body));
    return json([]);
  }) as typeof fetch;

  /** Le client du COUREUR : il lit son profil, rien d'autre ; compter avec lui échoue. */
  const coureur = (profil: Record<string, unknown>) => {
    const q: Record<string, unknown> = {}; q.select = () => q; q.eq = () => q;
    q.maybeSingle = async () => ({ data: profil, error: null });
    return { from: (t: string) => { assert.equal(t, "profiles"); return q; }, rpc: () => { throw new Error("compté avec le client du coureur"); } } as unknown as SupabaseClient;
  };
  const PREMIUM = { subscription_tier: "premium", created_at: "2026-01-01T00:00:00Z" };
  const GRATUIT = { subscription_tier: null, created_at: "2026-01-01T00:00:00Z" };

  console.log("\nLA PORTE");

  await test("la porte compte avec la clé de service, puis répond 429", async () => {
    for (let i = 0; i < PLAFOND_JOUR.premium; i++) assert.equal(await exigeAcces(coureur(PREMIUM), "p1", "ia"), null);
    assert.equal((await exigeAcces(coureur(PREMIUM), "p1", "ia"))?.reponse.status, 429);
    assert.ok(reseau.autorisations.length > 0 && reseau.autorisations.every((a) => a === "Bearer cle-de-service"));
  });

  await test("`compter: false` vérifie le droit sans rien décompter", async () => {
    const avant = reseau.c.vus.length;
    assert.equal(await exigeAcces(coureur(PREMIUM), "p2", "ia", { compter: false }), null);
    assert.equal((await exigeAcces(coureur(GRATUIT), "p2", "ia", { compter: false }))?.reponse.status, 402, "le gratuit passe la porte");
    assert.equal(reseau.c.vus.length, avant, "un échange a été décompté");
  });

  await test("compteur en panne : 503, et une ligne au journal", async () => {
    reseau.compteurEnPanne = true;
    const r = await exigeAcces(coureur(PREMIUM), "p3", "ia");
    reseau.compteurEnPanne = false;
    assert.equal(r?.reponse.status, 503);
    assert.ok(reseau.journal.some((l) => l.includes("quota-ia")), "toute l'IA peut se fermer sans que personne le sache");
  });

  await test("la séance du jour n'est décomptée qu'après la mémoire et avant le modèle", () => {
    const src = codeNu("src/app/api/ai/session/route.ts");
    const portes = [...src.matchAll(/exigeAcces\(supabase, user\.id, "ia"(, \{ compter: false \})?\)/g)];
    assert.equal(portes.length, 2);
    const memoire = src.indexOf("if (isCacheUsable("), modele = src.indexOf("await generateContent(");
    assert.ok(portes[0][1] && portes[0].index! < memoire, "le premier contrôle décompte un échange");
    assert.ok(!portes[1][1] && portes[1].index! > memoire && portes[1].index! < modele, "le décompte n'est plus entre la mémoire et le modèle");
    assert.match(src, /const plafond = await exigeAcces\(supabase, user\.id, "ia"\);\s*if \(plafond\) return plafond\.reponse;/);
  });

  await test("supprimer son compte efface ses compteurs, et seulement une fois le profil parti", () => {
    const src = codeNu("src/app/api/account/delete/route.ts");
    const profil = src.indexOf('from("profiles").delete()'), compteurs = src.indexOf('from("rate_limits").delete().like("cle", `%:${user.id}`)');
    assert.ok(profil > 0 && compteurs > profil, "les compteurs restent en base, ou une suppression interrompue les remet à zéro");
    assert.match(src, /if \(eCompteurs\) await journaliserEchec\(/);
  });

  console.log("\nLA RELECTURE PREMIUM");

  // L'état du coach est VIDE à chaque passage : objectif changé, ligne supprimée, passage sans séance.
  const baseCoach = (c: ReturnType<typeof compteur>, panne = false, relecture: unknown = null) => {
    const q: Record<string, unknown> = {};
    for (const m of ["select", "eq", "gte", "order", "limit", "insert"]) q[m] = () => q;
    q.maybeSingle = async () => ({ data: relecture ? { data: { relecture } } : null, error: null });
    q.then = (ok: (v: unknown) => unknown) => Promise.resolve({ data: [], error: null }).then(ok);
    return { from: () => q, rpc: async (_: string, a: never) => (panne ? { data: null, error: { code: "XX000", message: "panne" } } : { data: c.frapper(a), error: null }) } as unknown as SupabaseClient;
  };
  const relire = (admin: SupabaseClient) => relireSemaine(admin, {
    userId: "u", ctx: { text: "dossier" } as never, from: "2026-12-25", lang: "fr",
    week: [{ date: "2026-12-26", type: "Seuil", title: "Seuil", detail: "3×10 min", why: "Motif." }],
  });

  await test("état effacé entre chaque passage : trois appels au modèle, pas un de plus", async () => {
    const c = compteur(); reseau.modele = 0;
    for (let i = 0; i < 8; i++) assert.ok(await relire(baseCoach(c)), "la relecture a été abandonnée");
    assert.equal(reseau.modele, APPELS_MAX_JOUR);
  });

  await test("huit passages simultanés : trois appels au modèle", async () => {
    const c = compteur(); reseau.modele = 0;
    await Promise.all(Array.from({ length: 8 }, () => relire(baseCoach(c))));
    assert.equal(reseau.modele, APPELS_MAX_JOUR);
  });

  await test("refusé avant minuit UTC pour les appels de la veille, l'abonné retrouve ses conseils ensuite", async () => {
    const c = compteur(); const semaine = (detail: string) => ({ userId: "u", ctx: { text: "dossier" } as never, from: "2026-12-25", lang: "fr" as const, week: [{ date: "2026-12-26", type: "Seuil", title: "Seuil", detail, why: "Motif." }] });
    for (let i = 0; i < APPELS_MAX_JOUR; i++) await relire(baseCoach(c));
    const refuse = await relireSemaine(baseCoach(c), semaine("3×10 min"));
    c.comptes.clear(); // minuit UTC : la base ouvre une nouvelle fenêtre, le jour du coureur n'a pas changé
    reseau.modele = 0;
    await relireSemaine(baseCoach(c, false, refuse), semaine("3×10 min"));
    assert.equal(reseau.modele, 1, "les mêmes séances ne sont plus relues de la journée");
    await relireSemaine(baseCoach(c, false, refuse), semaine("4×8 min"));
    assert.equal(reseau.modele, 2, "des séances changées ne sont plus relues de la journée");
  });

  await test("compteur en panne : aucun appel, et la prochaine publication retentera", async () => {
    reseau.modele = 0;
    const r = await relire(baseCoach(compteur(), true));
    assert.equal(reseau.modele, 0);
    assert.equal(r?.empreinte, "", "l'état ferait croire que ces séances ont été relues");
  });

  console.log("\nLA TAILLE DE CHAQUE APPEL");

  await test("un texte démesuré ne part pas au modèle, l'invite la plus longue de Pacevo passe", async () => {
    const { generateContent, INVITE_MAX } = await import("../src/lib/ai/gemini");
    const invite = (n: number) => [{ role: "user", parts: [{ text: "a".repeat(n) }] }];
    reseau.modele = 0;
    const trop = await generateContent(invite(INVITE_MAX + 1), {});
    assert.equal(!trop.ok && trop.status, 413);
    assert.equal(reseau.modele, 0, "l'invite démesurée a été payée");
    assert.ok((await generateContent(invite(60_000), {})).ok, "l'aide, 60 000 caractères, est refusée");
    // Une pièce jointe (photo, PDF en base64) n'est pas du texte : elle passe.
    assert.ok((await generateContent([{ role: "user", parts: [{ inlineData: { data: "a".repeat(INVITE_MAX + 1) } }, { text: "lis" }] }], {})).ok);
  });

  await test("l'avis sur la semaine borne ce que le navigateur envoie", () => {
    const long = "x".repeat(1_000_000);
    const p = planBorne({ week: [{ date: long, type: long, title: long, autre: long }, null], raisons: Array(50).fill(long), lang: long });
    assert.ok(JSON.stringify(p).length < 3_000, "un corps démesuré part au modèle");
    assert.equal(p.week.length, 1); assert.equal(p.lang, "fr");
    assert.deepEqual(planBorne({ week: Array(5_000).fill({ date: "2026-12-25", type: "Repos", title: "Repos" }) }).week, []);
    const vrai = [{ date: "2026-12-25", type: "Seuil", title: "Seuil 3×10 min" }];
    assert.deepEqual(planBorne({ week: vrai, raisons: ["Charge haute"], lang: "de" }), { week: vrai, raisons: ["Charge haute"], lang: "de" });
    assert.match(codeNu("src/app/api/ai/ajustement/route.ts"), /const \{ week, raisons, lang \} = planBorne\(recu\);/);
  });

  globalThis.fetch = vraiFetch;
  console.log(`\n${passes} test(s) passé(s), ${fails.length} échec(s)`);
  process.exit(fails.length ? 1 : 0);
})();
