/**
 * LES ABONNÉS DE L'APPLI ONT LES MÊMES DROITS QUE CEUX DU SITE (04/12/2026, option A).
 *
 * Le défaut : seul le webhook Stripe écrivait l'état d'abonnement, et la route de rétractation
 * exigeait un abonnement Stripe. Un abonné qui avait payé dans l'appli n'avait donc ni bouton
 * « Renoncer au contrat ici », ni rappel avant la reconduction annuelle (art. L221-21, L215-1),
 * alors que Pacevo reste le professionnel face à lui (Apple encaisse pour notre compte).
 *
 * Ce fichier prouve le parcours en vrai, avec un faux client Supabase qui RETOURNE ses erreurs
 * comme le vrai : l'événement RevenueCat écrit l'état, la rétractation l'enregistre et envoie
 * l'accusé, le rappel part sans le prix du site. Les dates sont figées et passées aux fonctions.
 */
import assert from "node:assert/strict";
import type { SupabaseClient } from "@supabase/supabase-js";
import { etatStoreApres, estRemboursement, magasinDe, remboursementSansFin, visaUnAncienContrat } from "../src/lib/billing/etatStore";
import { periodeDuProduit, PRODUITS_STORES } from "../src/lib/billing/stores";
import { traiterEvenementStore } from "../src/lib/billing/revenuecat";
import { retractationStore } from "../src/lib/billing/retractationStore";
import { envoyerRappelsReconduction } from "../src/lib/billing/reconduction";
import { litEtatAbo, messageAbo, type EtatAbonnement } from "../src/lib/billing/etatAbonnement";
import type { EtatVente } from "../src/lib/billing/vente";

let ok = 0;
const echecs: string[] = [];
async function test(nom: string, fn: () => void | Promise<void>) {
  try { await fn(); ok++; console.log(`  OK ${nom}`); }
  catch (e) { echecs.push(`${nom} — ${(e as Error).message}`); console.log(`  ✗ ${nom}\n    ${(e as Error).message}`); }
}

// ── Un faux client Supabase qui RETOURNE ses erreurs, comme le vrai ─────────────
type Rep = { data?: unknown; error?: { message: string; code?: string } | null };
type Op = { table: string; action: "select" | "insert" | "update" | "delete"; valeur?: unknown; filtres: string[] };
function fauxClient(repondre: (op: Op) => Rep) {
  const ops: Op[] = [];
  const client = {
    from(table: string) {
      const op: Op = { table, action: "select", filtres: [] };
      const b: Record<string, unknown> = {};
      for (const m of ["eq", "gte", "is", "maybeSingle", "single", "limit"]) {
        b[m] = (...a: unknown[]) => { op.filtres.push(`${m}:${a.map(String).join(",")}`); return b; };
      }
      b.select = () => b;
      for (const a of ["insert", "update", "delete"] as const) b[a] = (v?: unknown) => { op.action = a; op.valeur = v; return b; };
      b.then = (res: (r: Rep) => unknown, rej?: (e: unknown) => unknown) => {
        ops.push({ ...op, filtres: [...op.filtres] });
        return Promise.resolve({ data: null, error: null, ...repondre(op) }).then(res, rej);
      };
      return b;
    },
  };
  return { client: client as unknown as SupabaseClient, ops };
}
const ecritsEtat = (ops: Op[]) => ops.filter((o) => o.table === "notifications" && (o.action === "insert" || o.action === "update")
  && (o.action === "update" || (o.valeur as { type?: string }).type === "abonnement_etat"))
  .map((o) => (o.action === "insert" ? (o.valeur as { data: EtatAbonnement }).data : (o.valeur as { data: EtatAbonnement }).data));
const tiers = (ops: Op[]) => ops.filter((o) => o.table === "profiles" && o.action === "update").map((o) => (o.valeur as { subscription_tier: string }).subscription_tier);
const auJournal = (ops: Op[]) => ops.filter((o) => o.table === "error_logs" && o.action === "insert").map((o) => String((o.valeur as { message: string }).message));

const ID = "ef60cb0c-e5c5-4aa5-b839-e5b5fae6c31e";
const MAINTENANT = new Date("2027-03-10T12:00:00Z");
const ACHAT = Date.parse("2027-03-08T09:00:00Z");
const FIN_AN = Date.parse("2028-03-08T09:00:00Z");
const VENTE_OUVERTE = { ouverte: true } as unknown as EtatVente;
const ACHAT_AN = { type: "INITIAL_PURCHASE", app_user_id: ID, product_id: PRODUITS_STORES.premium.an, store: "APP_STORE", period_type: "NORMAL", purchased_at_ms: ACHAT, expiration_at_ms: FIN_AN };
const ETAT_STORE: EtatAbonnement = { statut: "active", periodeFin: "2028-03-08", annuleALaFin: false, echecPaiement: false, souscritLe: new Date(ACHAT).toISOString(), intervalle: "an", source: "store", magasin: "apple" };

async function main() {
  console.log("\nL'ÉTAT D'UN ABONNEMENT DE L'APPLI (fonction pure)");

  await test("un premier achat annuel : souscription, échéance, périodicité et boutique", () => {
    assert.equal(periodeDuProduit(PRODUITS_STORES.premium.mois), "mois");
    assert.equal(periodeDuProduit(`${PRODUITS_STORES.premium.an}:annuel`), "an");
    assert.equal(periodeDuProduit("fr.autre"), null);
    assert.deepEqual(etatStoreApres(ACHAT_AN, null, MAINTENANT), ETAT_STORE);
    assert.equal(etatStoreApres({ ...ACHAT_AN, period_type: "TRIAL" }, null, MAINTENANT)?.statut, "trialing");
    // Passer du mois à l'année : la périodicité est celle du NOUVEAU produit.
    assert.equal(etatStoreApres({ ...ACHAT_AN, type: "PRODUCT_CHANGE", product_id: PRODUITS_STORES.premium.mois, new_product_id: PRODUITS_STORES.premium.an }, ETAT_STORE, MAINTENANT)?.intervalle, "an");
  });

  await test("un renouvellement garde la date de souscription ; un réabonnement après la fin en ouvre une nouvelle", () => {
    const renouv = { ...ACHAT_AN, type: "RENEWAL", purchased_at_ms: FIN_AN, expiration_at_ms: Date.parse("2029-03-08T09:00:00Z") };
    const r = etatStoreApres(renouv, ETAT_STORE, MAINTENANT);
    assert.equal(r?.souscritLe, ETAT_STORE.souscritLe, "un renouvellement rouvre le délai de rétractation");
    assert.equal(r?.periodeFin, "2029-03-08");
    const apresFin = etatStoreApres(renouv, { ...ETAT_STORE, statut: "canceled" }, MAINTENANT);
    assert.equal(apresFin?.souscritLe, new Date(FIN_AN).toISOString(), "un réabonnement après la fin n'ouvre pas son délai de 14 jours");
    // Sans état connu, aucune date de souscription n'est inventée.
    assert.equal(etatStoreApres(renouv, null, MAINTENANT)?.souscritLe, null);
  });

  await test("l'état d'un ancien abonnement du site n'est jamais repris (sa date rouvrirait un délai)", () => {
    const site: EtatAbonnement = { ...ETAT_STORE, source: "stripe", magasin: null, souscritLe: "2026-12-01T10:00:00.000Z" };
    const r = etatStoreApres({ ...ACHAT_AN, type: "RENEWAL" }, site, MAINTENANT);
    assert.equal(r?.souscritLe, null);
    assert.equal(etatStoreApres({ type: "CANCELLATION", app_user_id: ID }, site, MAINTENANT), null, "une résiliation de l'appli modifie l'état du site");
  });

  await test("une offre accordée à la main n'est pas un achat payé : aucun état", () => {
    assert.equal(magasinDe("PROMOTIONAL"), null);
    assert.equal(magasinDe("PLAY_STORE"), "google");
    assert.equal(etatStoreApres({ ...ACHAT_AN, store: "PROMOTIONAL" }, null, MAINTENANT), null);
  });

  await test("résiliation : l'accès court jusqu'à l'échéance ; remboursement : il prend fin", () => {
    const resil = etatStoreApres({ type: "CANCELLATION", cancel_reason: "UNSUBSCRIBE", expiration_at_ms: FIN_AN }, ETAT_STORE, MAINTENANT);
    assert.equal(resil?.annuleALaFin, true);
    assert.equal(resil?.statut, "active");
    const remb = { type: "CANCELLATION", cancel_reason: "CUSTOMER_SUPPORT", expiration_at_ms: Date.parse("2027-03-10T08:00:00Z") };
    assert.equal(estRemboursement(remb, MAINTENANT), true);
    assert.equal(etatStoreApres(remb, ETAT_STORE, MAINTENANT)?.statut, "canceled");
    // Une fin encore à venir n'est qu'une résiliation, même au motif « service client ».
    assert.equal(estRemboursement({ ...remb, expiration_at_ms: FIN_AN }, MAINTENANT), false);
    // Une fin INCONNUE ne prouve rien : l'accès reste, l'éditeur est prévenu.
    const sansFin = { type: "CANCELLATION", cancel_reason: "CUSTOMER_SUPPORT", expiration_at_ms: null };
    assert.equal(estRemboursement(sansFin, MAINTENANT), false, "une fin inconnue retire l'accès d'un abonné payant");
    assert.equal(remboursementSansFin(sansFin), true);
    assert.equal(remboursementSansFin(remb), false);
    // Remboursement à fin encore à venir : PAS une résiliation (le renouvellement peut rester
    // actif, documentation RevenueCat) ; rien n'est conclu, le rappel annuel reste dû.
    assert.equal(etatStoreApres({ ...remb, expiration_at_ms: FIN_AN }, ETAT_STORE, MAINTENANT), null, "un remboursement est pris pour une résiliation : le rappel annuel ne partirait plus");
    assert.equal(etatStoreApres({ type: "EXPIRATION", expiration_at_ms: FIN_AN }, ETAT_STORE, MAINTENANT)?.statut, "canceled");
    // L'instant de l'ÉVÉNEMENT tranche, pas celui du traitement : un renvoi tardif d'un
    // remboursement à fin future ne devient pas un remboursement passé.
    const futur = { ...remb, expiration_at_ms: Date.parse("2027-03-10T10:00:00Z"), event_timestamp_ms: Date.parse("2027-03-10T09:00:00Z") };
    assert.equal(estRemboursement(futur, MAINTENANT), false, "un renvoi tardif est jugé à l'heure du traitement");
    assert.equal(estRemboursement({ ...futur, event_timestamp_ms: Date.parse("2027-03-10T11:00:00Z") }, new Date("2027-03-10T10:30:00Z")), true);
    // Un achat antérieur à la souscription en cours vise un ancien contrat.
    assert.equal(visaUnAncienContrat({ ...remb, purchased_at_ms: ACHAT - 400 * 86_400_000 }, ETAT_STORE), true);
    assert.equal(visaUnAncienContrat({ ...remb, purchased_at_ms: ACHAT }, ETAT_STORE), false);
    assert.equal(visaUnAncienContrat({ ...remb, purchased_at_ms: ACHAT + 86_400_000 }, ETAT_STORE), false, "un renouvellement du contrat en cours est pris pour un ancien contrat");
    assert.equal(visaUnAncienContrat({ ...remb, purchased_at_ms: ACHAT - 86_400_000 }, null), false);
    assert.equal(etatStoreApres({ ...remb, purchased_at_ms: ACHAT - 400 * 86_400_000 }, ETAT_STORE, MAINTENANT), null, "un ancien contrat remboursé met fin au contrat en cours");
    assert.equal(etatStoreApres({ type: "EXPIRATION", purchased_at_ms: ACHAT - 400 * 86_400_000, expiration_at_ms: ACHAT - 35 * 86_400_000 }, ETAT_STORE, MAINTENANT), null, "la fin d'un ancien contrat marque le contrat en cours comme résilié");
  });

  await test("le bandeau d'un achat dans l'appli suit les règles de SA boutique, pas celles de Stripe", () => {
    assert.equal(messageAbo(ETAT_STORE)?.cle, "renouvelleApple", "Apple : « prochain prélèvement le » alors qu'Apple débite jusqu'à 24 h avant");
    assert.equal(messageAbo({ ...ETAT_STORE, statut: "trialing" })?.cle, "essaiApple", "Apple : « aucun prélèvement d'ici là » pendant l'essai");
    assert.equal(messageAbo({ ...ETAT_STORE, magasin: "google" })?.cle, "renouvelleStore");
    assert.equal(messageAbo({ ...ETAT_STORE, magasin: null, statut: "trialing" })?.cle, "essaiStore");
    assert.equal(messageAbo({ ...ETAT_STORE, source: "stripe" })?.cle, "renouvelle", "le bandeau du site a changé");
    assert.equal(messageAbo({ ...ETAT_STORE, annuleALaFin: true })?.cle, "annule");
  });

  await test("litEtatAbo lit la source ; tout le reste vaut « le site »", () => {
    assert.equal(litEtatAbo(ETAT_STORE)?.source, "store");
    assert.equal(litEtatAbo(ETAT_STORE)?.magasin, "apple");
    assert.equal(litEtatAbo({ statut: "active", source: "autre", magasin: "amazon" })?.source, "stripe");
    assert.equal(litEtatAbo({ statut: "active", magasin: "amazon" })?.magasin, null);
  });

  console.log("\nLE WEBHOOK RevenueCat ÉCRIT L'ÉTAT");

  await test("un achat dans l'appli écrit l'état lu par le bouton et par le rappel", async () => {
    const { client, ops } = fauxClient((op) => (op.table === "profiles" ? { data: [{ id: ID, stripe_subscription_id: null }] } : {}));
    const r = await traiterEvenementStore(client, ACHAT_AN, VENTE_OUVERTE, MAINTENANT);
    assert.equal(r.statut, 200);
    assert.deepEqual(ecritsEtat(ops), [ETAT_STORE]);
  });

  await test("un état déjà là est remplacé, pas doublé", async () => {
    const { client, ops } = fauxClient((op) => op.table === "profiles" ? { data: [{ id: ID, stripe_subscription_id: null }] }
      : op.table === "notifications" && op.action === "select" ? { data: { id: "n1", data: ETAT_STORE } } : {});
    await traiterEvenementStore(client, { ...ACHAT_AN, type: "RENEWAL" }, VENTE_OUVERTE, MAINTENANT);
    const maj = ops.filter((o) => o.table === "notifications" && o.action === "update");
    assert.equal(maj.length, 1);
    assert.ok(maj[0].filtres.includes("eq:id,n1"));
    assert.equal(ops.filter((o) => o.table === "notifications" && o.action === "insert").length, 0);
  });

  await test("avec un abonnement du site en cours, l'état reste celui de Stripe", async () => {
    const { client, ops } = fauxClient((op) => (op.table === "profiles" ? { data: [{ id: ID, stripe_subscription_id: "sub_1" }] } : {}));
    await traiterEvenementStore(client, ACHAT_AN, VENTE_OUVERTE, MAINTENANT);
    assert.deepEqual(ecritsEtat(ops), []);
  });

  await test("un état non écrit répond 500 (RevenueCat réessaiera) et laisse une trace", async () => {
    const { client, ops } = fauxClient((op) => op.table === "profiles" ? { data: [{ id: ID, stripe_subscription_id: null }] }
      : op.table === "notifications" && op.action === "insert" ? { error: { message: "permission denied" } } : {});
    const r = await traiterEvenementStore(client, ACHAT_AN, VENTE_OUVERTE, MAINTENANT);
    assert.equal(r.statut, 500);
    assert.ok(auJournal(ops).some((m) => /état d'abonnement store non écrit/.test(m)));
    // Un état illisible ne vaut pas « aucun état » : on ne l'écrase pas à l'aveugle.
    const illisible = fauxClient((op) => op.table === "profiles" ? { data: [{ id: ID, stripe_subscription_id: null }] }
      : op.table === "notifications" && op.action === "select" ? { error: { message: "timeout" } } : {});
    assert.equal((await traiterEvenementStore(illisible.client, ACHAT_AN, VENTE_OUVERTE, MAINTENANT)).statut, 500);
    assert.deepEqual(ecritsEtat(illisible.ops), []);
  });

  await test("un remboursement accordé par la boutique retire l'accès ; une résiliation, non", async () => {
    const remb = { type: "CANCELLATION", app_user_id: ID, cancel_reason: "CUSTOMER_SUPPORT", expiration_at_ms: Date.parse("2027-03-10T08:00:00Z"), store: "APP_STORE" };
    const lire = (op: Op): Rep => op.table === "profiles" && op.action === "select" ? { data: { stripe_subscription_id: null } }
      : op.table === "notifications" && op.action === "select" ? { data: { id: "n1", data: ETAT_STORE } } : {};
    const a = fauxClient(lire);
    assert.equal((await traiterEvenementStore(a.client, remb, VENTE_OUVERTE, MAINTENANT)).statut, 200);
    assert.deepEqual(tiers(a.ops), ["free"], "l'abonné remboursé garde Premium");
    assert.equal(ecritsEtat(a.ops)[0]?.statut, "canceled");
    const b = fauxClient(lire);
    await traiterEvenementStore(b.client, { ...remb, cancel_reason: "UNSUBSCRIBE", expiration_at_ms: FIN_AN }, VENTE_OUVERTE, MAINTENANT);
    assert.deepEqual(tiers(b.ops), [], "une simple résiliation coupe l'accès avant l'échéance payée");
    assert.equal(ecritsEtat(b.ops)[0]?.annuleALaFin, true);
    // Un abonnement du site en cours : la résiliation de l'appli ne touche à rien.
    const c = fauxClient((op) => op.table === "profiles" ? { data: { stripe_subscription_id: "sub_1" } } : {});
    await traiterEvenementStore(c.client, remb, VENTE_OUVERTE, MAINTENANT);
    assert.deepEqual(tiers(c.ops), []);
    // Profil illisible : 500, rien d'écrit.
    const d = fauxClient((op) => op.table === "profiles" ? { error: { message: "timeout" } } : {});
    assert.equal((await traiterEvenementStore(d.client, remb, VENTE_OUVERTE, MAINTENANT)).statut, 500);
    assert.deepEqual(tiers(d.ops), []);
    // Remboursement sans date de fin : l'accès reste, l'éditeur le sait.
    const e = fauxClient(lire);
    assert.equal((await traiterEvenementStore(e.client, { ...remb, expiration_at_ms: null }, VENTE_OUVERTE, MAINTENANT)).statut, 200);
    assert.deepEqual(tiers(e.ops), [], "un remboursement sans date de fin retire l'accès");
    assert.ok(auJournal(e.ops).some((m) => /sans date de fin/.test(m)), "un remboursement sans date de fin n'est pas signalé");
    // Fin à venir : ni accès retiré, ni « résilié » écrit, mais l'éditeur le sait.
    const f = fauxClient(lire);
    assert.equal((await traiterEvenementStore(f.client, { ...remb, expiration_at_ms: FIN_AN }, VENTE_OUVERTE, MAINTENANT)).statut, 200);
    assert.deepEqual(tiers(f.ops), []);
    assert.deepEqual(ecritsEtat(f.ops), [], "un remboursement à fin future écrit « résilié »");
    assert.ok(auJournal(f.ops).some((m) => /renouvellement peut-être actif/.test(m)), "un remboursement à fin future n'est pas signalé");
    // Un remboursement d'un contrat ANTÉRIEUR, reçu après un réabonnement : rien n'est coupé.
    const g = fauxClient(lire);
    assert.equal((await traiterEvenementStore(g.client, { ...remb, purchased_at_ms: ACHAT - 400 * 86_400_000 }, VENTE_OUVERTE, MAINTENANT)).statut, 200);
    assert.deepEqual(tiers(g.ops), [], "le remboursement d'un ancien contrat retire l'accès du contrat en cours");
    assert.deepEqual(ecritsEtat(g.ops), []);
    assert.ok(auJournal(g.ops).some((m) => /contrat antérieur/.test(m)), "un ancien contrat remboursé passe sans trace");
    // La FIN d'un ancien contrat, reçue après un réabonnement : rien n'est coupé non plus.
    const x = fauxClient(lire);
    assert.equal((await traiterEvenementStore(x.client, { type: "EXPIRATION", app_user_id: ID, store: "APP_STORE", purchased_at_ms: ACHAT - 400 * 86_400_000, expiration_at_ms: ACHAT - 35 * 86_400_000 }, VENTE_OUVERTE, MAINTENANT)).statut, 200);
    assert.deepEqual(tiers(x.ops), [], "la fin d'un ancien contrat retire l'accès du contrat en cours");
    assert.deepEqual(ecritsEtat(x.ops), []);
    assert.ok(auJournal(x.ops).some((m) => /EXPIRATION store d'un contrat antérieur/.test(m)), "la fin d'un ancien contrat passe sans trace");
    // La fin du contrat EN COURS, elle, retire l'accès.
    const y = fauxClient(lire);
    await traiterEvenementStore(y.client, { type: "EXPIRATION", app_user_id: ID, store: "APP_STORE", purchased_at_ms: ACHAT, expiration_at_ms: FIN_AN }, VENTE_OUVERTE, MAINTENANT);
    assert.deepEqual(tiers(y.ops), ["free"]);
    // État illisible : 500, rien d'écrit (RevenueCat réessaiera).
    const h = fauxClient((op) => op.table === "notifications" && op.action === "select" ? { error: { message: "timeout" } } : lire(op));
    assert.equal((await traiterEvenementStore(h.client, remb, VENTE_OUVERTE, MAINTENANT)).statut, 500);
    assert.deepEqual(tiers(h.ops), []);
  });

  await test("un achat sans boutique reconnue est signalé (ni bouton ni rappel sans état)", async () => {
    const lire = (op: Op): Rep => op.table === "profiles" ? { data: [{ id: ID, stripe_subscription_id: null }] } : {};
    const a = fauxClient(lire);
    await traiterEvenementStore(a.client, { ...ACHAT_AN, store: undefined }, VENTE_OUVERTE, MAINTENANT);
    assert.ok(auJournal(a.ops).some((m) => /sans boutique reconnue/.test(m)), "un achat sans boutique passe sans état ni trace");
    // Une offre accordée à la main n'est pas un achat payé : rien à signaler.
    const b = fauxClient(lire);
    await traiterEvenementStore(b.client, { ...ACHAT_AN, store: "PROMOTIONAL" }, VENTE_OUVERTE, MAINTENANT);
    assert.ok(!auJournal(b.ops).some((m) => /sans boutique reconnue/.test(m)));
  });

  await test("un remboursement annulé par Apple est signalé à l'éditeur, sans rien écrire d'office", async () => {
    const { client, ops } = fauxClient(() => ({}));
    const r = await traiterEvenementStore(client, { type: "REFUND_REVERSED", app_user_id: ID, product_id: PRODUITS_STORES.premium.an, store: "APP_STORE", expiration_at_ms: FIN_AN }, VENTE_OUVERTE, MAINTENANT);
    assert.equal(r.statut, 200);
    assert.ok(auJournal(ops).some((m) => /remboursement store annulé/.test(m)), "un remboursement annulé passe sans que l'éditeur le sache");
    assert.deepEqual(tiers(ops), []);
  });

  console.log("\n« RENONCER AU CONTRAT ICI » POUR UN ABONNEMENT DE L'APPLI");

  const avantFetch = globalThis.fetch, cleAvant = process.env.RESEND_API_KEY, coachAvant = process.env.COACH_EMAIL;
  let envois: { to: string[]; subject: string; text: string }[] = [];
  globalThis.fetch = (async (_u: unknown, init?: { body?: string }) => {
    envois.push(JSON.parse(String(init?.body ?? "{}")));
    return new Response(JSON.stringify({ id: "e1" }), { status: 200 });
  }) as typeof fetch;
  process.env.RESEND_API_KEY = "re_test_factice";
  process.env.COACH_EMAIL = "editeur@exemple.fr";
  const DEMANDE = { userId: ID, nom: "Alex Martin", email: "abonne@exemple.fr", lang: "fr", formule: "premium", maintenant: MAINTENANT };
  const avecEtat = (etat: EtatAbonnement | null, o: { trace?: Rep; deja?: Rep } = {}) => fauxClient((op) => {
    if (op.table === "notifications" && op.action === "insert") return o.trace ?? {};
    if (op.table === "notifications" && op.filtres.some((f) => f.includes("retractation"))) return o.deja ?? { data: null };
    if (op.table === "notifications") return { data: etat ? { data: etat } : null };
    return {};
  });
  try {
    await test("dans le délai : la demande est enregistrée, l'accusé dit qui rembourse, l'éditeur est prévenu", async () => {
      envois = [];
      const { client, ops } = avecEtat(ETAT_STORE);
      const r = await retractationStore(client, DEMANDE);
      assert.equal(r.statut, 200);
      assert.equal(r.corps.store, true);
      const trace = ops.find((o) => o.table === "notifications" && o.action === "insert")?.valeur as { type: string; data: Record<string, unknown> } | undefined;
      assert.equal(trace?.type, "retractation", "la demande n'est pas enregistrée");
      assert.equal(trace?.data.abonnement, `store:${ETAT_STORE.souscritLe}`);
      assert.equal(trace?.data.recueLe, MAINTENANT.toISOString());
      assert.equal(trace?.data.statut, "a_rembourser_par_apple");
      const accuse = envois.find((e) => e.to[0] === "abonne@exemple.fr");
      assert.ok(accuse, "aucun accusé de réception");
      assert.match(accuse.text, /rightofwithdrawal@apple\.com/);
      assert.match(accuse.text, /10 mars 2027/);
      assert.ok(envois.some((e) => e.to[0] === "editeur@exemple.fr" && /ne rembourse PAS lui-même/.test(e.text)), "l'éditeur n'est pas prévenu");
    });

    await test("une seconde demande rend la première, sans second accusé", async () => {
      envois = [];
      const { client, ops } = avecEtat(ETAT_STORE, { deja: { data: { data: { recueLe: "2027-03-09T08:00:00.000Z" } } } });
      const r = await retractationStore(client, DEMANDE);
      assert.equal(r.corps.deja, true);
      assert.equal(envois.length, 0);
      assert.equal(ops.filter((o) => o.action === "insert").length, 0);
      // La demande déjà faite se cherche AVANT le délai : après le dernier jour, ou une fois
      // remboursé (état « canceled »), on rend la demande faite à temps, pas « délai dépassé ».
      const tard = await retractationStore(avecEtat({ ...ETAT_STORE, statut: "canceled" }, { deja: { data: { data: { recueLe: "2027-03-09T08:00:00.000Z" } } } }).client,
        { ...DEMANDE, maintenant: new Date("2027-04-30T12:00:00Z") });
      assert.equal(tard.statut, 200, "un second clic après le délai répond « délai dépassé » à quelqu'un qui a renoncé à temps");
      assert.equal(tard.corps.recueLe, "2027-03-09T08:00:00.000Z");
    });

    await test("pendant l'essai gratuit : rien n'a été prélevé, l'accusé ne demande aucun remboursement", async () => {
      envois = [];
      const { client, ops } = avecEtat({ ...ETAT_STORE, statut: "trialing" });
      const r = await retractationStore(client, DEMANDE);
      assert.equal(r.statut, 200);
      assert.equal(r.corps.essai, true, "l'écran ne sait pas que c'était l'essai");
      const trace = ops.find((o) => o.table === "notifications" && o.action === "insert")?.valeur as { data: Record<string, unknown> } | undefined;
      assert.equal(trace?.data.statut, "essai_rien_a_rembourser");
      const accuse = envois.find((e) => e.to[0] === "abonne@exemple.fr");
      assert.ok(accuse, "aucun accusé de réception");
      assert.match(accuse.text, /rien n'a été prélevé/);
      assert.doesNotMatch(accuse.text, /rightofwithdrawal|Demande-le aujourd'hui/, "l'accusé d'un essai demande un remboursement");
      const editeur = envois.find((e) => e.to[0] === "editeur@exemple.fr");
      assert.ok(editeur && /Essai gratuit en cours/.test(editeur.text), "l'éditeur n'est pas averti que c'était l'essai");
      // Hors essai, l'éditeur sait qu'il doit retirer l'accès lui-même si le webhook ne le fait pas.
      envois = [];
      await retractationStore(avecEtat(ETAT_STORE).client, DEMANDE);
      assert.ok(envois.some((e) => e.to[0] === "editeur@exemple.fr" && /le retirer à la main/.test(e.text)), "l'éditeur ignore qu'il doit mettre fin à l'accès promis par les CGV");
    });

    await test("achat Google ou boutique inconnue : nous remboursons sous 14 jours, l'éditeur doit le faire", async () => {
      for (const magasin of ["google", null] as const) {
        envois = [];
        const { client, ops } = avecEtat({ ...ETAT_STORE, magasin });
        assert.equal((await retractationStore(client, DEMANDE)).statut, 200);
        const trace = ops.find((o) => o.table === "notifications" && o.action === "insert")?.valeur as { data: Record<string, unknown> } | undefined;
        assert.equal(trace?.data.statut, "a_rembourser_par_pacevo");
        const accuse = envois.find((e) => e.to[0] === "abonne@exemple.fr");
        assert.ok(accuse, "aucun accusé de réception");
        assert.doesNotMatch(accuse.text, /Apple|qui te rembourse/, `${magasin} : l'accusé affirme qui rembourse`);
        const editeur = envois.find((e) => e.to[0] === "editeur@exemple.fr");
        assert.ok(editeur && /REMBOURSEMENT À FAIRE PAR NOUS, au plus tard 14 jours après la demande/.test(editeur.text), `${magasin} : l'éditeur ignore qu'il doit rembourser sous 14 jours`);
        assert.match(accuse.text, /Nous te remboursons la part du prix qui n'a pas servi au plus tard dans les 14 jours/, `${magasin} : l'accusé ne promet pas le remboursement`);
        assert.doesNotMatch(editeur.text, /ne rembourse PAS lui-même/);
      }
    });

    await test("achat Google : l'éditeur reçoit la marche à suivre lue chez Google et RevenueCat (04/12/2026)", async () => {
      envois = [];
      await retractationStore(avecEtat({ ...ETAT_STORE, magasin: "google" }).client, DEMANDE);
      const editeur = envois.find((e) => e.to[0] === "editeur@exemple.fr");
      assert.ok(editeur, "l'éditeur n'est pas prévenu");
      // Le montant promis est partiel : la voie est le remboursement partiel du SITE de la Play Console.
      assert.match(editeur.text, /remboursement PARTIEL sur le SITE de la Play Console/, "l'éditeur ne sait pas où faire le remboursement partiel");
      // RevenueCat ne détecte que « refund and revoke », et l'aide de Google ne dit pas qu'un partiel révoque :
      // l'éditeur annule donc l'abonnement et retire l'accès lui-même.
      assert.match(editeur.text, /annuler ensuite l'abonnement dans la Play Console/, "l'éditeur ne sait pas qu'il doit annuler l'abonnement après un partiel");
      assert.match(editeur.text, /retirer l'accès à la main/, "l'éditeur ne sait pas qu'il doit retirer l'accès après un partiel");
      // Certains moyens de paiement refusent le partiel : il reste le remboursement total.
      // Partiel refusé : remboursement total dans les 14 jours, décidé par Cyprien le 04/12/2026, en
      // disant qu'il dépasse la promesse des CGV.
      assert.match(editeur.text, /Si le moyen de paiement refuse le partiel[^.]*: rembourser EN ENTIER, dans les 14 jours \(décision de Cyprien du 04\/12\/2026 : plus que la part promise par les CGV/, "l'éditeur ne sait pas quoi faire quand le partiel est refusé");
      // Le total doit aussi arrêter les prélèvements : RevenueCat ne rembourse qu'un abonnement actif
      // (l. 47, 90) ; dans la Play Console, seul « Refund and revoke » sur la dernière commande supprime
      // l'abonnement (aide Google l. 138-139), sinon il faut l'annuler.
      assert.match(editeur.text, /depuis RevenueCat \(abonnement encore actif seulement/, "l'éditeur ignore que RevenueCat ne rembourse qu'un abonnement actif");
      assert.match(editeur.text, /la commande la plus récente \(« Refund and revoke » : abonnement supprimé, renouvellements annulés\)/, "le total par la Play Console peut laisser l'abonnement actif");
      // Annuler s'AJOUTE au remboursement, jamais à sa place : annuler ne rembourse pas (aide Google l. 112).
      assert.match(editeur.text, /Si l'abonnement est encore actif après le remboursement, l'annuler AUSSI \(Cancel subscription\) pour qu'il ne soit plus prélevé : annuler ne rembourse pas/, "l'abonné qui a renoncé peut être prélevé de nouveau, ou l'annulation passe pour un remboursement");
      // Remboursement refusé à l'éditeur (aide Google l. 235-245), partiel OU total : la dette
      // demeure, même après le 14e jour (@Trésorier, 04/12/2026).
      assert.match(editeur.text, /Pour tout remboursement chez Google, partiel ou total : si Google le refuse à l'éditeur[^.]*, réessayer 24 h après le premier refus, ou contacter Google[^.]*; le remboursement reste dû, même après le 14e jour/, "un refus de Google laisse croire que le remboursement n'est plus dû, ou ne vaut que pour le total");
      assert.doesNotMatch(editeur.text, /reste dû dans les 14 jours/, "la dette se lit comme limitée aux 14 jours");
      // Refus qui dure : les sources ne décrivent pas d'autre voie, on le dit et on renvoie au juriste.
      assert.match(editeur.text, /Si le refus dure malgré la nouvelle tentative et le contact avec Google : les sources lues ne décrivent pas d'autre voie, voir avec un juriste ; le remboursement reste dû/, "l'éditeur ne sait pas quoi faire si Google refuse durablement");
      assert.doesNotMatch(editeur.text, /(à défaut|sinon|faute de quoi), annuler l'abonnement/, "une annulation est présentée comme repli au remboursement");
      assert.doesNotMatch(editeur.text, /rien n'est décidé|c'est un choix à faire/, "la consigne laisse ouvert un choix déjà tranché");
      // Le champ montant de Google est hors taxes : le pourcentage évite de rembourser trop.
      assert.match(editeur.text, /de préférence un POURCENTAGE, car le champ montant attend un montant HORS TAXES/, "l'éditeur risque de saisir le prix payé dans le champ hors taxes");
      // Le webhook ne coupe l'accès que sur un remboursement reconnu ou une EXPIRATION (revenuecat.ts),
      // formats non vérifiés chez Google : l'éditeur vérifie.
      assert.match(editeur.text, /vérifier que l'accès Pacevo est coupé \(le webhook ne coupe l'accès que sur un remboursement reconnu ou une expiration/, "l'éditeur croit que l'accès se coupe tout seul après un remboursement total");
      // Google : un abonnement annulé ne peut pas être rétabli (aide, l. 221) ; si UNCANCELLATION arrive
      // quand même, le webhook rouvre Premium (UNCANCELLATION dans ACTIFS).
      assert.match(editeur.text, /un abonnement annulé ne peut pas être rétabli ; si un événement de réactivation \(UNCANCELLATION\) arrive quand même/, "l'éditeur ignore qu'une réactivation rouvrirait l'accès");
      assert.doesNotMatch(editeur.text, /réactive son abonnement avant la fin|ne le coupe que s'il reconnaît un remboursement/, "la consigne contredit l'aide de Google ou le webhook");
      // Ce que les sources ne décrivent pas ne s'écrit pas comme un fait (relecture du 04/12/2026).
      assert.doesNotMatch(editeur.text, /ne rembourse qu'en entier|ne voit pas un remboursement partiel|tout seuls|sinon il se renouvelle/, "la consigne affirme ce que les sources ne disent pas");
      // L'ancienne consigne renvoyait à une vérification désormais faite.
      assert.doesNotMatch(editeur.text, /n'y est pas vérifié/, "la consigne dit encore que le partiel n'est pas vérifié");
    });

    await test("essai hors Apple : un prélèvement après la renonciation se rembourse en entier, marche à suivre Google comprise", async () => {
      envois = [];
      await retractationStore(avecEtat({ ...ETAT_STORE, magasin: "google", statut: "trialing" }).client, DEMANDE);
      const editeur = envois.find((e) => e.to[0] === "editeur@exemple.fr");
      assert.ok(editeur, "l'éditeur n'est pas prévenu");
      // CGV §6 : pendant l'essai, renoncer ne coûte rien ; tout prélèvement ultérieur est dû en entier.
      assert.match(editeur.text, /Hors Apple, ce prélèvement se rembourse EN ENTIER \(CGV §6 : pendant l'essai, renoncer ne coûte rien\)/, "l'éditeur ne sait pas combien rembourser après un essai");
      assert.match(editeur.text, /le rembourser depuis RevenueCat \(abonnement encore actif seulement[\s\S]*la commande la plus récente \(« Refund and revoke »/, "l'éditeur ne sait pas comment rembourser chez Google après un essai");
      assert.match(editeur.text, /l'annuler AUSSI \(Cancel subscription\) pour qu'il ne soit plus prélevé/, "l'abonné de l'essai peut être prélevé de nouveau");
      assert.match(editeur.text, /Pour tout remboursement chez Google, partiel ou total : si Google le refuse[\s\S]*voir avec un juriste ; le remboursement reste dû/, "l'éditeur ne sait pas quoi faire si Google refuse le remboursement de l'essai");
      assert.match(editeur.text, /vérifier que l'accès Pacevo est coupé/, "l'éditeur croit que l'accès se coupe tout seul après l'essai");
      assert.doesNotMatch(editeur.text, /remboursement PARTIEL|REMBOURSEMENT À FAIRE PAR NOUS, au plus tard 14 jours après la demande/, "l'essai reçoit la consigne d'un abonnement payé");
      // Le délai part de la demande (L221-24, lu sur Légifrance le 04/12/2026), pas du prélèvement.
      assert.match(editeur.text, /au plus tard 14 jours après CETTE demande \(art\. L221-24 : le délai part de la demande, pas du prélèvement\) ; un prélèvement qui tombe après ce délai se rembourse dès qu'il est constaté/, "l'éditeur ne sait pas d'où part le délai de 14 jours");
      // L'alerte du webhook ne part que si RevenueCat signale la fin d'essai (champ « Sometimes ») ou si
      // l'état dit encore « essai » : la consigne ne la promet pas sans condition (@Trésorier, 04/12/2026).
      assert.match(editeur.text, /prévient l'éditeur seulement s'il reconnaît ce prélèvement : fin d'essai \(champ is_trial_conversion, que RevenueCat n'envoie que « Sometimes », ou abonnement encore enregistré en essai\), ou reprise d'un abonnement enregistré comme terminé \(alerte « À VÉRIFIER »\)/, "la consigne promet l'alerte du webhook sans dire quand elle part");
      assert.match(editeur.text, /cette alerte peut manquer, donc vérifier soi-même dans RevenueCat si l'abonné a été prélevé/, "la consigne dispense l'éditeur de vérifier lui-même le prélèvement");
      // Le contrôle se fait APRÈS la fin de l'essai (le jour donné est un jour UTC), puis vaut pour tout
      // prélèvement tardif de ce contrat (@Trésorier, 05/12/2026).
      assert.match(editeur.text, /vérifier soi-même dans RevenueCat si l'abonné a été prélevé, à partir du lendemain de la fin de l'essai/, "le contrôle manuel tombe avant le prélèvement");
      assert.match(editeur.text, /un prélèvement de ce contrat peut aussi arriver plus tard \(reprise d'un contrat terminé\) : le rembourser de même dès qu'il est constaté/, "le contrôle unique laisse passer un prélèvement tardif");
      // Le contrôle manuel porte sa date (@Trésorier, 04/12/2026) : sinon il repose sur la mémoire de l'éditeur.
      assert.match(editeur.text, /\(prévue le 2028-03-08, jour UTC de RevenueCat\)/, "le contrôle manuel de fin d'essai ne donne pas sa date");
      // Seul CE contrat se rembourse : un réabonnement choisi plus tard n'en fait pas partie.
      assert.match(editeur.text, /rembourser quand même tout prélèvement de CE contrat/, "la consigne fait rembourser tout prélèvement, réabonnement compris");
      assert.doesNotMatch(editeur.text, /prévient l'éditeur si ce prélèvement arrive/, "la consigne promet une alerte sans condition");
      // Le délai appliqué à un prélèvement POSTÉRIEUR est une interprétation : la consigne le dit (@Trésorier, 05/12/2026).
      assert.match(editeur.text, /Appliquer ce délai à un prélèvement arrivé après la renonciation est la lecture la plus protectrice pour l'abonné \(L221-24 vise les sommes versées\), à confirmer par un juriste\./, "la consigne présente comme le texte de L221-24 une lecture à confirmer");
      // Chez Google, l'éditeur peut lui-même arrêter les prélèvements (aide Google, « Cancel subscription ») ;
      // l'effet pendant un essai n'est pas décrit : le remboursement reste dû.
      assert.match(editeur.text, /Chez Google, l'éditeur peut AUSSI arrêter le renouvellement : annuler l'abonnement dans la Play Console \(Cancel subscription\) dès cette demande/, "l'éditeur laisse l'abonné être prélevé alors qu'il peut l'éviter");
      assert.match(editeur.text, /ce que l'annulation produit pendant un essai n'est pas décrit : rembourser quand même tout prélèvement/, "la consigne affirme l'effet d'une annulation pendant l'essai, que la source ne décrit pas");
      // Date de fin d'essai inconnue : la consigne le dit, sans inventer de date.
      envois = [];
      await retractationStore(avecEtat({ ...ETAT_STORE, magasin: "google", statut: "trialing", periodeFin: null }).client, DEMANDE);
      const sansFin = envois.find((e) => e.to[0] === "editeur@exemple.fr");
      assert.ok(sansFin && /\(date de fin d'essai inconnue : la chercher dans RevenueCat\)/.test(sansFin.text), "une date de fin d'essai inconnue est passée sous silence ou inventée");
      // Essai Apple : Apple rembourse, aucune marche à suivre de Google.
      envois = [];
      await retractationStore(avecEtat({ ...ETAT_STORE, statut: "trialing" }).client, DEMANDE);
      const apple = envois.find((e) => e.to[0] === "editeur@exemple.fr");
      assert.ok(apple && /Essai gratuit en cours/.test(apple.text), "l'éditeur n'est pas averti que c'était l'essai");
      assert.doesNotMatch(apple.text, /Play Console|RevenueCat/, "l'essai Apple reçoit la marche à suivre de Google");
    });

    await test("essai renoncé puis prélevé : le webhook alerte l'éditeur, avec la marche à suivre ; jamais sans renonciation", async () => {
      const ESSAI_GOOGLE: EtatAbonnement = { ...ETAT_STORE, statut: "trialing", magasin: "google" };
      const RENONCE = { abonnement: `store:${ETAT_STORE.souscritLe}`, statut: "essai_rien_a_rembourser", recueLe: "2027-03-09T08:00:00.000Z", nom: "Alex Martin", email: "abonne@exemple.fr" };
      const FIN_ESSAI = { ...ACHAT_AN, type: "RENEWAL", store: "PLAY_STORE", period_type: "NORMAL" };
      const banc = (etat: EtatAbonnement, o: { traces?: Rep; etat?: Rep } = {}) => fauxClient((op) => {
        if (op.table === "profiles") return { data: [{ id: ID, stripe_subscription_id: null }] };
        if (op.table === "notifications" && op.filtres.some((f) => f.includes("retractation"))) return o.traces ?? { data: [{ data: RENONCE }] };
        if (op.table === "notifications" && op.action === "select") return o.etat ?? { data: { id: "n1", data: etat } };
        return {};
      });
      const alerte = () => envois.find((e) => e.to[0] === "editeur@exemple.fr" && /À REMBOURSER/.test(e.subject));
      // Google, l'état dit encore « essai » : alerte, remboursement EN ENTIER par nous.
      envois = [];
      const g = banc(ESSAI_GOOGLE);
      assert.equal((await traiterEvenementStore(g.client, FIN_ESSAI, VENTE_OUVERTE, MAINTENANT)).statut, 200);
      assert.ok(auJournal(g.ops).some((m) => /ESSAI RENONCÉ PUIS PRÉLEVÉ/.test(m)), "le prélèvement après renonciation ne laisse aucune trace");
      const mail = alerte();
      assert.ok(mail, "l'éditeur n'est pas averti du prélèvement après la renonciation");
      assert.match(mail.text, /REMBOURSEMENT À FAIRE PAR NOUS, EN ENTIER \(CGV §6 : pendant l'essai, renoncer ne coûte rien\)/, "l'alerte ne dit pas de tout rembourser");
      assert.match(mail.text, /le délai de 14 jours court depuis la demande de l'abonné, pas depuis ce prélèvement \(art\. L221-24\)/, "l'alerte ne dit pas d'où part le délai");
      assert.match(mail.text, /\(art\. L221-24\)\. Appliquer ce délai à un prélèvement arrivé après la renonciation est la lecture la plus protectrice pour l'abonné \(L221-24 vise les sommes versées\), à confirmer par un juriste\./, "l'alerte présente comme le texte de L221-24 une lecture à confirmer");
      // Un 500 fait renvoyer l'événement par RevenueCat : l'alerte peut arriver deux fois (@Trésorier, 05/12/2026).
      assert.match(mail.text, /Si cette alerte arrive deux fois pour le même prélèvement \(RevenueCat renvoie l'événement quand Pacevo répond en erreur\), ne rembourser qu'une fois\./, "un doublon de l'alerte peut se rembourser deux fois");
      assert.match(mail.text, /le rembourser depuis RevenueCat \(abonnement encore actif seulement[\s\S]*voir avec un juriste ; le remboursement reste dû/, "l'alerte ne donne pas la marche à suivre Google");
      // La renonciation pendant l'essai ne coupe pas l'accès : le prélèvement le PROLONGE (ou le rouvre).
      assert.match(mail.text, /Ce prélèvement prolonge l'accès payant \(ou le rouvre s'il avait été retiré\) : le retirer à la main une fois le remboursement fait/, "l'éditeur ignore que le prélèvement a rouvert l'accès");
      // Le champ de RevenueCat suffit, même si l'état ne dit plus « essai ».
      envois = [];
      await traiterEvenementStore(banc(ETAT_STORE).client, { ...FIN_ESSAI, is_trial_conversion: true }, VENTE_OUVERTE, MAINTENANT);
      assert.ok(alerte(), "une conversion d'essai signalée par RevenueCat passe inaperçue");
      // Apple : Pacevo ne rembourse pas lui-même, pas de marche Google.
      envois = [];
      await traiterEvenementStore(banc({ ...ESSAI_GOOGLE, magasin: "apple" }).client, { ...FIN_ESSAI, store: "APP_STORE" }, VENTE_OUVERTE, MAINTENANT);
      const pomme = alerte();
      assert.ok(pomme && /Pacevo ne rembourse PAS lui-même/.test(pomme.text), "l'alerte d'un achat Apple dit que Pacevo rembourse");
      assert.doesNotMatch(pomme.text, /Play Console/, "l'alerte d'un achat Apple donne la marche Google");
      // `store` n'arrive que « Sometimes » : la boutique de la renonciation décide alors.
      envois = [];
      const { store: _sansStore, ...SANS_STORE } = FIN_ESSAI;
      void _sansStore;
      await traiterEvenementStore(banc({ ...ESSAI_GOOGLE, magasin: "apple" }, { traces: { data: [{ data: { ...RENONCE, magasin: "apple" } }] } }).client, SANS_STORE, VENTE_OUVERTE, MAINTENANT);
      const pommeSansStore = alerte();
      assert.ok(pommeSansStore && /Pacevo ne rembourse PAS lui-même/.test(pommeSansStore.text) && !/REMBOURSEMENT À FAIRE PAR NOUS/.test(pommeSansStore.text), "sans « store », un achat Apple reçoit la consigne « nous remboursons »");
      // Boutique inconnue partout : l'éditeur vérifie d'abord, les deux consignes sont données.
      envois = [];
      await traiterEvenementStore(banc(ESSAI_GOOGLE).client, SANS_STORE, VENTE_OUVERTE, MAINTENANT);
      const inconnue = alerte();
      assert.ok(inconnue && /Boutique inconnue : vérifier d'abord laquelle\. Si c'est Apple : Pacevo ne rembourse PAS lui-même[\s\S]*Sinon : REMBOURSEMENT À FAIRE PAR NOUS/.test(inconnue.text), "boutique inconnue : l'alerte choisit une consigne au hasard");
      // Contrat terminé (« canceled »), puis RENEWAL signalé comme conversion d'essai : ce peut être
      // un RÉABONNEMENT (nouveau contrat, RevenueCat « a lapsed user resubscribed »). Aucun ordre de
      // rembourser : une alerte « à vérifier » qui pose les deux cas (@Trésorier, 04/12/2026).
      envois = [];
      const reabo = banc({ ...ETAT_STORE, statut: "canceled", magasin: "google" });
      await traiterEvenementStore(reabo.client, { ...FIN_ESSAI, is_trial_conversion: true }, VENTE_OUVERTE, MAINTENANT);
      assert.equal(alerte(), undefined, "un réabonnement après la fin du contrat renoncé reçoit l'ordre de tout rembourser");
      assert.ok(auJournal(reabo.ops).some((m) => /PRÉLEVÉ APRÈS LA FIN DU CONTRAT : réabonnement \(rien à rembourser\) ou reprise du contrat renoncé \(remboursement EN ENTIER dû\), À VÉRIFIER/.test(m)), "le prélèvement après la fin du contrat renoncé ne laisse aucune trace");
      const verif = envois.find((e) => e.to[0] === "editeur@exemple.fr" && /^À VÉRIFIER : prélevé après la fin d'un contrat renoncé/.test(e.subject));
      assert.ok(verif, "l'éditeur n'est pas averti du prélèvement après la fin du contrat renoncé");
      assert.match(verif.text, /Ce que RevenueCat envoie pour un réabonnement après un essai n'est pas décrit : vérifier dans RevenueCat/, "l'alerte tranche ce que la source ne décrit pas");
      assert.match(verif.text, /Si c'est un RÉABONNEMENT \(nouvel achat fait par l'abonné\) : nouveau contrat, rien à rembourser au titre de l'ancienne renonciation/, "l'alerte ne dit pas qu'un réabonnement ne se rembourse pas");
      assert.match(verif.text, /Si c'est le contrat renoncé qui reprend : remboursement EN ENTIER dû\. REMBOURSEMENT À FAIRE PAR NOUS/, "l'alerte ne dit pas quoi faire si le contrat renoncé reprend");
      assert.match(verif.text, /en cas de remboursement, le retirer à la main/, "l'alerte fait retirer l'accès d'un réabonné");
      assert.match(verif.text, /ne rembourser qu'une fois/, "un doublon de l'alerte « À VÉRIFIER » peut se rembourser deux fois");
      // Contrat terminé qui reprend SANS le champ de RevenueCat : la même alerte « À VÉRIFIER »
      // (le contrat renoncé peut reprendre après sa fin ; @Trésorier, 05/12/2026).
      envois = [];
      await traiterEvenementStore(banc({ ...ETAT_STORE, statut: "canceled", magasin: "google" }).client, FIN_ESSAI, VENTE_OUVERTE, MAINTENANT);
      assert.equal(alerte(), undefined, "la reprise d'un contrat terminé reçoit l'ordre de tout rembourser");
      assert.ok(envois.some((e) => e.to[0] === "editeur@exemple.fr" && /^À VÉRIFIER : prélevé après la fin d'un contrat renoncé/.test(e.subject)), "la reprise d'un contrat terminé, sans le champ de RevenueCat, ne déclenche aucune alerte");
      // Aucun état d'abonnement de l'appli : le contrat du prélèvement est inconnu, la renonciation
      // ne s'y rattache pas avec certitude. « À VÉRIFIER », jamais « À REMBOURSER » (@Trésorier, 05/12/2026).
      envois = [];
      const inconnu = banc(ESSAI_GOOGLE, { etat: { data: null } });
      await traiterEvenementStore(inconnu.client, { ...FIN_ESSAI, is_trial_conversion: true }, VENTE_OUVERTE, MAINTENANT);
      assert.equal(alerte(), undefined, "un prélèvement d'un contrat inconnu reçoit l'ordre de tout rembourser");
      assert.ok(auJournal(inconnu.ops).some((m) => /PRÉLÈVEMENT D'UN CONTRAT INCONNU .* À VÉRIFIER/.test(m)), "le prélèvement d'un contrat inconnu ne laisse aucune trace");
      const verifInconnu = envois.find((e) => e.to[0] === "editeur@exemple.fr" && /^À VÉRIFIER : prélèvement d'un contrat inconnu/.test(e.subject));
      assert.ok(verifInconnu, "l'éditeur n'est pas averti du prélèvement d'un contrat inconnu");
      assert.match(verifInconnu.text, /Pacevo ne sait pas à quel contrat il se rattache[\s\S]*Si c'est un AUTRE contrat que celui de la renonciation : rien à rembourser[\s\S]*Si c'est le contrat renoncé : remboursement EN ENTIER dû\. REMBOURSEMENT À FAIRE PAR NOUS/, "l'alerte d'un contrat inconnu ne pose pas les deux cas");
      assert.match(verifInconnu.text, /ne rembourser qu'une fois/, "un doublon de l'alerte d'un contrat inconnu peut se rembourser deux fois");
      // La raison donnée doit être vraie dans chaque cas de `cle === null`, dont un état de l'appli
      // sans date de souscription (etatStore.ts) : il existe, l'alerte ne doit pas dire le contraire (@Trésorier, 05/12/2026).
      assert.match(verifInconnu.text, /\(état d'abonnement de l'appli absent, sans date de souscription, ou abonnement du site\)/, "l'alerte d'un contrat inconnu n'en donne pas les trois causes possibles");
      assert.doesNotMatch(verifInconnu.text, /aucun état d'abonnement/, "l'alerte d'un contrat inconnu affirme qu'aucun état n'est enregistré");
      envois = [];
      const sansDate = banc({ ...ESSAI_GOOGLE, souscritLe: null });
      await traiterEvenementStore(sansDate.client, FIN_ESSAI, VENTE_OUVERTE, MAINTENANT);
      assert.equal(alerte(), undefined, "un état de l'appli sans date de souscription reçoit l'ordre de tout rembourser");
      assert.ok(envois.some((e) => e.to[0] === "editeur@exemple.fr" && /^À VÉRIFIER : prélèvement d'un contrat inconnu/.test(e.subject)), "un état de l'appli sans date de souscription n'est pas signalé « À VÉRIFIER »");
      // Un renouvellement ordinaire, une renonciation absente ou d'un autre contrat : aucune alerte.
      envois = [];
      await traiterEvenementStore(banc(ETAT_STORE).client, FIN_ESSAI, VENTE_OUVERTE, MAINTENANT);
      assert.equal(alerte(), undefined, "chaque renouvellement déclenche une alerte");
      await traiterEvenementStore(banc(ESSAI_GOOGLE, { traces: { data: [] } }).client, FIN_ESSAI, VENTE_OUVERTE, MAINTENANT);
      assert.equal(alerte(), undefined, "une fin d'essai sans renonciation déclenche une alerte");
      await traiterEvenementStore(banc(ESSAI_GOOGLE, { traces: { data: [{ data: { ...RENONCE, abonnement: "store:2026-01-01T00:00:00.000Z" } }] } }).client, FIN_ESSAI, VENTE_OUVERTE, MAINTENANT);
      assert.equal(alerte(), undefined, "la renonciation d'un autre contrat déclenche une alerte");
      // Renonciation illisible : 500, RevenueCat renverra l'événement.
      const panne = banc(ESSAI_GOOGLE, { traces: { error: { message: "timeout" } } });
      assert.equal((await traiterEvenementStore(panne.client, FIN_ESSAI, VENTE_OUVERTE, MAINTENANT)).statut, 500, "une renonciation illisible est prise pour « aucune »");
      assert.ok(auJournal(panne.ops).some((m) => /fin d'essai store non vérifiée/.test(m)), "la panne de lecture ne laisse aucune trace");
      // État illisible : la fin d'essai n'est pas vérifiée, le journal le dit (le 500 vient aussi de
      // l'écriture de l'état, qui lit le même état).
      const etatIllisible = banc(ESSAI_GOOGLE, { etat: { error: { message: "timeout" } } });
      await traiterEvenementStore(etatIllisible.client, FIN_ESSAI, VENTE_OUVERTE, MAINTENANT);
      assert.ok(auJournal(etatIllisible.ops).some((m) => /fin d'essai store non vérifiée : état illisible/.test(m)), "l'état illisible ne laisse aucune trace");
      // Seul un RENEWAL payé signale une fin d'essai : ni un changement de formule, ni une période d'essai.
      envois = [];
      await traiterEvenementStore(banc(ESSAI_GOOGLE).client, { ...FIN_ESSAI, type: "PRODUCT_CHANGE", new_product_id: PRODUITS_STORES.premium.an }, VENTE_OUVERTE, MAINTENANT);
      assert.equal(alerte(), undefined, "un changement de formule pendant l'essai déclenche une alerte");
      await traiterEvenementStore(banc(ESSAI_GOOGLE).client, { ...FIN_ESSAI, period_type: "TRIAL" }, VENTE_OUVERTE, MAINTENANT);
      assert.equal(alerte(), undefined, "une période d'essai déclenche une alerte");
      // E-mail refusé : le journal le dit.
      const fetchBanc = globalThis.fetch;
      globalThis.fetch = (async () => new Response(JSON.stringify({ message: "quota" }), { status: 429 })) as typeof fetch;
      try {
        const refus = banc(ESSAI_GOOGLE);
        await traiterEvenementStore(refus.client, FIN_ESSAI, VENTE_OUVERTE, MAINTENANT);
        assert.ok(auJournal(refus.ops).some((m) => /alerte « essai renoncé puis prélevé » non envoyée/.test(m)), "une alerte non envoyée passe inaperçue");
      } finally { globalThis.fetch = fetchBanc; }
    });

    await test("délai dépassé, date de souscription inconnue, ou abonnement du site : rien n'est enregistré", async () => {
      envois = [];
      const tard = await retractationStore(avecEtat(ETAT_STORE).client, { ...DEMANDE, maintenant: new Date("2027-03-30T12:00:00Z") });
      assert.equal(tard.statut, 409);
      assert.equal((await retractationStore(avecEtat({ ...ETAT_STORE, souscritLe: null }).client, DEMANDE)).statut, 409);
      assert.equal((await retractationStore(avecEtat({ ...ETAT_STORE, source: "stripe" }).client, DEMANDE)).statut, 400);
      assert.equal((await retractationStore(avecEtat(null).client, DEMANDE)).statut, 400);
      assert.equal(envois.length, 0);
    });

    await test("trace impossible à écrire : 500, aucun accusé (il annoncerait une demande non enregistrée)", async () => {
      envois = [];
      const { client, ops } = avecEtat(ETAT_STORE, { trace: { error: { message: "permission denied" } } });
      assert.equal((await retractationStore(client, DEMANDE)).statut, 500);
      assert.equal(envois.length, 0);
      assert.ok(auJournal(ops).some((m) => /non enregistrée/.test(m)));
      // État illisible : on ne conclut pas « aucun abonnement ».
      const panne = fauxClient((op) => (op.table === "notifications" ? { error: { message: "timeout" } } : {}));
      assert.equal((await retractationStore(panne.client, DEMANDE)).statut, 502);
      assert.ok(auJournal(panne.ops).some((m) => /état d'abonnement illisible/.test(m)), "la panne de lecture de l'état n'est pas journalisée");
      // Demande antérieure illisible : 502 journalisé, rien d'enregistré ni d'envoyé.
      const doublon = avecEtat(ETAT_STORE, { deja: { error: { message: "timeout" } } });
      assert.equal((await retractationStore(doublon.client, DEMANDE)).statut, 502);
      assert.ok(auJournal(doublon.ops).some((m) => /non vérifiable/.test(m)), "la panne de lecture de la demande antérieure n'est pas journalisée");
      assert.equal(doublon.ops.filter((o) => o.table === "notifications" && o.action === "insert").length, 0);
      assert.equal(envois.length, 0);
    });

    console.log("\nLE RAPPEL AVANT RECONDUCTION D'UN ABONNEMENT ANNUEL DE L'APPLI");

    await test("le rappel part, sans le prix du site, avec le chemin de la boutique", async () => {
      envois = [];
      const echeance = new Date(MAINTENANT.getTime() + 40 * 86_400_000).toISOString().slice(0, 10);
      const { client } = fauxClient((op) => {
        if (op.table === "notifications" && op.action === "insert") return { data: { id: "r1" } };
        if (op.table === "notifications" && op.filtres.some((f) => f.includes("rappel_reconduction"))) return { data: null };
        if (op.table === "notifications") return { data: [{ user_id: ID, data: { ...ETAT_STORE, periodeFin: echeance } }] };
        if (op.table === "profiles") return { data: { email: "abonne@exemple.fr", preferred_language: "fr", subscription_tier: "premium" } };
        return {};
      });
      const r = await envoyerRappelsReconduction(client, MAINTENANT);
      assert.equal(r.envoyes, 1, "aucun rappel pour l'abonné de l'appli");
      assert.match(envois[0].text, /payé dans l'application/);
      assert.match(envois[0].text, /section « Gérer les abonnements » des réglages de ton compte Apple/);
      assert.doesNotMatch(envois[0].text, /€/, "le rappel annonce le prix du site");
    });

    await test("profil illisible : aucun rappel, et la panne est journalisée", async () => {
      envois = [];
      const echeance = new Date(MAINTENANT.getTime() + 40 * 86_400_000).toISOString().slice(0, 10);
      const { client, ops } = fauxClient((op) => {
        if (op.table === "notifications" && op.filtres.some((f) => f.includes("rappel_reconduction"))) return { data: null };
        if (op.table === "notifications") return { data: [{ user_id: ID, data: { ...ETAT_STORE, periodeFin: echeance } }] };
        if (op.table === "profiles") return { error: { message: "timeout" } };
        return {};
      });
      const r = await envoyerRappelsReconduction(client, MAINTENANT);
      assert.equal(r.envoyes, 0);
      assert.equal(envois.length, 0);
      assert.ok(auJournal(ops).some((m) => /profil illisible/.test(m)), "un profil illisible fait taire le rappel sans trace");
    });
  } finally {
    globalThis.fetch = avantFetch;
    if (cleAvant === undefined) delete process.env.RESEND_API_KEY; else process.env.RESEND_API_KEY = cleAvant;
    if (coachAvant === undefined) delete process.env.COACH_EMAIL; else process.env.COACH_EMAIL = coachAvant;
  }

  console.log(`\nabonnés de l'appli : ${ok} réussi(s), ${echecs.length} échec(s)`);
  if (echecs.length) { for (const e of echecs) console.log(`  ✗ ${e}`); process.exit(1); }
}

main().catch((e) => { console.error(e); process.exit(1); });
