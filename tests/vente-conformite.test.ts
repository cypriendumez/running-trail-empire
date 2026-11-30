/**
 * VENTE ET CONSOMMATION — les trois bloquants de l'audit du 30/11/2026 (B1, B3, B5).
 *
 *  · B1 — aucune vente avant que l'identité légale soit complète : SIREN publié, médiateur
 *    nommé, début d'activité atteint. Seul le médiateur fermait le paiement Stripe, et
 *    l'achat intégré ne regardait que la présence des clés RevenueCat.
 *  · B3 — « Résilier mon abonnement » : un bouton qui le dit, un récapitulatif, une
 *    confirmation, puis un accusé de réception par e-mail avec la date de fin (L215-1-1).
 *  · B5 — l'essai payant demande la carte et devient un abonnement payant : la vitrine
 *    disait « sans engagement… ton compte passe au palier gratuit ».
 *
 * ⚠️ LES DATES SONT FIGÉES ET PASSÉES AUX FONCTIONS (`etatVente(env, maintenant)`) : le
 * verrou dépend du 01/01/2027, et un test qui lirait l'horloge changerait de verdict ce jour-là.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import type { SupabaseClient } from "@supabase/supabase-js";
import { etatVente, raisonVenteFermee, messagePaiement } from "../src/lib/billing/vente";
import { sirenEditeur } from "../src/lib/brand/statutEditeur";
import { DEBUT_ACTIVITE } from "../src/lib/brand/editeur";
import { mentionTva } from "../src/lib/billing/prix";
import { traiterEvenementStore } from "../src/lib/billing/revenuecat";
import { PRODUITS_STORES } from "../src/lib/billing/stores";
import { acheterDansLAppli } from "../src/lib/natif/achat";
import { confirmerResiliation, demandeDeResiliation, TYPE_RESILIATION } from "../src/lib/billing/resiliation";
import { emailConfirmationResiliation } from "../src/lib/billing/emailsAbonnement";
import { LANDING } from "../src/components/landing/landingI18n";
import { CHROME, LIEN_RESILIATION } from "../src/components/layout/chromeI18n";
import { cheminSur } from "../src/lib/social/amisLiens";
import { LEGAL } from "../src/app/legalI18n";

let ok = 0, ko = 0;
async function t(nom: string, f: () => void | Promise<void>) {
  try { await f(); ok++; } catch (e) { ko++; console.error(`✗ ${nom}\n  ${(e as Error).message}`); }
}
// Le CODE seul : blocs /* */, lignes // et fins de ligne // (jamais « :// » d'une adresse).
const code = (f: string) => readFileSync(f, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
const LANGUES = ["fr", "en", "de", "es", "pt"] as const;

// Un SIREN dont la clé de Luhn est juste (1+4+3+8+5+3+7+7+2 = 40), et un faux.
const SIREN_OK = "123 456 782";
const ENV_COMPLET = {
  EDITEUR_STATUT: `Cyprien Dumez, entrepreneur individuel (micro-entreprise), SIREN ${SIREN_OK}`,
  MEDIATEUR_NOM: "Médiateur Exemple", MEDIATEUR_SITE: "https://mediateur.example.fr",
};
const APRES = new Date("2027-01-04T10:00:00Z");
const AVANT = new Date("2026-12-15T10:00:00Z");

async function main() {
  // ── B1. LE VERROU UNIQUE ──────────────────────────────────────────────────────
  await t("le SIREN ne se lit que s'il est plausible : neuf chiffres, clé de Luhn juste", () => {
    assert.equal(sirenEditeur({ EDITEUR_STATUT: `SIREN ${SIREN_OK}` }), "123456782");
    assert.equal(sirenEditeur({ EDITEUR_STATUT: "SIRET 123 456 782 00015" }), "123456782", "un SIRET porte le SIREN");
    for (const v of [undefined, "", "Personne physique, micro-entreprise en cours de création, SIREN à venir",
      "Micro-entreprise, début d'activité le 01/01/2027", "SIREN 123 456 789", "SIREN 12345678"]) {
      assert.equal(sirenEditeur({ EDITEUR_STATUT: v }), null, `« ${v} » a été lu comme un SIREN`);
    }
  });

  await t("la vente n'ouvre que si SIREN, médiateur ET début d'activité sont réunis", () => {
    assert.deepEqual(etatVente(ENV_COMPLET, APRES), { ouverte: true, manques: [] }, "témoin : tout est réuni, la vente doit s'ouvrir");
    const sansSiren = etatVente({ ...ENV_COMPLET, EDITEUR_STATUT: "Micro-entreprise en cours de création, SIREN à venir" }, APRES);
    assert.equal(sansSiren.ouverte, false, "la vente s'ouvre sans SIREN publié");
    assert.deepEqual(sansSiren.manques, ["siren"]);
    assert.match(raisonVenteFermee(sansSiren), /SIREN/);
    assert.deepEqual(etatVente({ EDITEUR_STATUT: ENV_COMPLET.EDITEUR_STATUT }, APRES).manques, ["mediateur"], "la vente s'ouvre sans médiateur");
    assert.deepEqual(etatVente(ENV_COMPLET, AVANT).manques, ["debut_activite"], "la vente s'ouvre avant le début d'activité");
    assert.equal(etatVente({}, APRES).ouverte, false);
  });

  await t("le début d'activité se juge au jour de Paris (23 h 30 UTC le 31/12 = déjà le 1er janvier)", () => {
    assert.equal(DEBUT_ACTIVITE, "2027-01-01");
    assert.equal(etatVente(ENV_COMPLET, new Date("2026-12-31T22:30:00Z")).ouverte, false, "23 h 30 à Paris le 31/12 : encore fermé");
    assert.equal(etatVente(ENV_COMPLET, new Date("2026-12-31T23:30:00Z")).ouverte, true, "0 h 30 à Paris le 1er janvier : ouvert");
  });

  await t("côté serveur : /api/stripe/checkout refuse sans SIREN, avant tout appel à Stripe", async () => {
    const sauve = { ...process.env };
    const appels: string[] = [];
    const vraiFetch = globalThis.fetch;
    const erreurs: string[] = [];
    const vraiError = console.error;
    try {
      Object.assign(process.env, {
        STRIPE_SECRET_KEY: "sk_test_factice",
        STRIPE_PRICE_STARTER_MONTHLY: "price_a", STRIPE_PRICE_STARTER_YEARLY: "price_b",
        STRIPE_PRICE_PREMIUM_MONTHLY: "price_c", STRIPE_PRICE_PREMIUM_YEARLY: "price_d",
        MEDIATEUR_NOM: ENV_COMPLET.MEDIATEUR_NOM, MEDIATEUR_SITE: ENV_COMPLET.MEDIATEUR_SITE,
        EDITEUR_STATUT: "Personne physique, micro-entreprise en cours de création, SIREN à venir",
      });
      globalThis.fetch = (async (u: unknown) => { appels.push(String(u)); return new Response("{}", { status: 500 }); }) as typeof fetch;
      console.error = (...a: unknown[]) => { erreurs.push(a.map(String).join(" ")); };
      const { POST } = await import("../src/app/api/stripe/checkout/route");
      const res = await POST(new Request("https://pacevo.fr/api/stripe/checkout", {
        method: "POST", body: JSON.stringify({ formule: "premium", periode: "mois" }),
      }));
      assert.equal(res.status, 503, "le paiement s'est ouvert sans SIREN publié");
      assert.match(String((await res.json() as { error?: string }).error), /pas encore ouvert/);
      assert.ok(erreurs.some((e) => /SIREN/.test(e)), "le refus ne dit pas pourquoi (SIREN) dans le journal");
      assert.deepEqual(appels, [], "un appel réseau est parti (Stripe ou base) alors que la vente est fermée");
    } finally {
      globalThis.fetch = vraiFetch;
      console.error = vraiError;
      for (const k of Object.keys(process.env)) if (!(k in sauve)) delete process.env[k];
      Object.assign(process.env, sauve);
    }
  });

  await t("la route de paiement passe par le verrou unique, avant toute création chez Stripe", () => {
    const src = code("src/app/api/stripe/checkout/route.ts");
    const verrou = src.indexOf("etatVente()"), client = src.indexOf("customers.create"), session = src.indexOf("checkout.sessions.create");
    assert.ok(verrou > 0 && verrou < client && verrou < session, "le verrou doit précéder la création du client et de la session");
    assert.match(src, /if \(!vente\.ouverte\)/);
  });

  await t("achat intégré : sans « vente ouverte » dite par le serveur, aucun achat n'est lancé", async () => {
    const g = globalThis as unknown as { window?: unknown };
    const avantWindow = g.window, avantCle = process.env.NEXT_PUBLIC_REVENUECAT_IOS;
    let achats = 0;
    g.window = { Capacitor: { isNativePlatform: () => true, getPlatform: () => "ios", Plugins: { Purchases: {
      configure: async () => {},
      getProducts: async ({ productIdentifiers }: { productIdentifiers: string[] }) => ({ products: productIdentifiers.map((identifier) => ({ identifier })) }),
      purchaseStoreProduct: async () => { achats++; return {}; },
      restorePurchases: async () => ({}),
    } } } };
    process.env.NEXT_PUBLIC_REVENUECAT_IOS = "appl_factice";
    try {
      assert.equal(await acheterDansLAppli("premium", "mois", "u1", false), "indisponible");
      assert.equal(achats, 0, "un achat store est parti alors que la vente est fermée");
      assert.equal(await acheterDansLAppli("premium", "mois", "u1", true), "achete", "témoin : vente ouverte, l'achat doit partir");
      assert.equal(achats, 1);
    } finally {
      g.window = avantWindow;
      if (avantCle === undefined) delete process.env.NEXT_PUBLIC_REVENUECAT_IOS; else process.env.NEXT_PUBLIC_REVENUECAT_IOS = avantCle;
    }
  });

  await t("achat store arrivé vente fermée : accès accordé ET signalé à l'éditeur", async () => {
    const journal = (vente: ReturnType<typeof etatVente>) => {
      const lignes: string[] = [];
      const client = {
        from: (table: string) => ({
          insert: (v: Record<string, unknown>) => { if (table === "error_logs") lignes.push(String(v.message)); return Promise.resolve({ error: null }); },
          update: () => ({ eq: () => ({ select: () => Promise.resolve({ data: [{ id: "x" }], error: null }) }) }),
        }),
      };
      return { lignes, run: () => traiterEvenementStore(client as never, { type: "INITIAL_PURCHASE", app_user_id: "ef60cb0c-e5c5-4aa5-b839-e5b5fae6c31e", product_id: PRODUITS_STORES.starter.mois }, vente) };
    };
    const ferme = journal(etatVente({}, AVANT));
    assert.equal((await ferme.run()).statut, 200, "l'acheteur a payé : son accès ne doit pas être refusé");
    assert.ok(ferme.lignes.some((l) => /vente est fermée/.test(l)), "l'achat vente fermée n'est pas journalisé");
    const ouvert = journal(etatVente(ENV_COMPLET, APRES));
    await ouvert.run();
    assert.equal(ouvert.lignes.length, 0, "un achat normal a été journalisé comme anormal");
  });

  await t("les écrans se règlent sur le verrou du serveur : message honnête à la place du bouton", () => {
    const essai = code("src/app/api/billing/essai/route.ts");
    assert.match(essai, /const vente = etatVente\(\)\.ouverte/);
    assert.equal((essai.match(/jours: [^,}]+, vente \}/g) ?? []).length, 2, "les deux réponses (connecté ou non) doivent porter `vente`");
    const page = code("src/app/pricing/page.tsx");
    assert.match(page, /vente: j\.vente === true/, "/pricing doit tenir une réponse sans `vente` pour fermée");
    assert.match(page, /essai\?\.vente === false \? \(/, "/pricing n'affiche pas le message à la place du bouton");
    assert.match(page, /\{P\.venteFermee\}/);
    assert.match(page, /acheterDansLAppli\(formule, periode, id, essai\?\.vente === true\)/, "l'achat intégré ne reçoit pas l'état de la vente");
    for (const lg of LANGUES) assert.ok(LANDING[lg].pricing.venteFermee.length > 40, `${lg} : message de vente fermée absent`);
  });

  // ── B5. CE QUE L'ESSAI COÛTE, DIT AVANT LE PAIEMENT ─────────────────────────────
  await t("la vitrine ne promet plus « sans engagement » ni « palier gratuit » pour l'essai payant", () => {
    const fr = LANDING.fr.pricing;
    assert.doesNotMatch(fr.essai, /sans engagement/, "« sans engagement » au-dessus de boutons qui prennent la carte");
    assert.match(fr.essai, /sans carte bancaire/);
    assert.match(fr.apres, /rien n'est prélevé/);
    assert.match(fr.apres, /prélevé automatiquement/, "le texte ne dit plus ce qui arrive à qui s'abonne");
    for (const lg of LANGUES) {
      const p = LANDING[lg].pricing;
      for (const [cle, v] of [["noteEssai", p.noteEssai], ["noteAbo", p.noteAbo]] as const) {
        assert.ok(v.includes("{prix}") && v.includes("{rythme}"), `${lg} : ${cle} ne dit pas le prix ou le rythme`);
      }
      assert.ok(p.noteEssai.includes("{n}"), `${lg} : la note d'essai ne dit pas la durée`);
      assert.ok(p.rythme.mois && p.rythme.an);
      assert.ok(p.ctaEssai.includes("{n}"), `${lg} : le bouton d'essai ne dit plus la durée accordée`);
    }
    assert.match(fr.ctaEssai, /payant/, "le bouton d'essai ne dit pas qu'un abonnement payant suit");
    assert.match(fr.ctaAbo, /payer/);
  });

  await t("/pricing : sous chaque bouton payant, ce qui sera prélevé ; jamais « Essayer 7 jours » par défaut", () => {
    const page = code("src/app/pricing/page.tsx");
    assert.match(page, /notePaiement\(plan\.cle as "starter" \| "premium"\)/, "la note de paiement n'est pas rendue sous le bouton");
    assert.doesNotMatch(page, /libelleAbo\(\) \?\? plan\.cta/, "le libellé par défaut redevient « Essayer 7 jours »");
    assert.match(page, /libelleAbo\(\) \?\? P\.ctaAbo/);
  });

  await t("à côté du bouton de Stripe : l'obligation de payer, le montant et la date du premier prélèvement", () => {
    const essai = messagePaiement("premium", "mois", 5, new Date("2027-01-04T10:00:00Z"));
    assert.match(essai, /obligation de paiement/);
    assert.match(essai, /14,99\s€ par mois/u);
    assert.match(essai, /9 janvier 2027/, "la date du premier prélèvement est fausse ou absente");
    const immediat = messagePaiement("starter", "an", 0, new Date("2027-01-04T10:00:00Z"));
    assert.match(immediat, /99,90\s€ par an/u);
    assert.match(immediat, /dès aujourd'hui/);
    assert.match(code("src/app/api/stripe/checkout/route.ts"), /submit: \{ message: messagePaiement\(formule, periode, joursEssai\) \}/,
      "la phrase n'est pas posée à côté du bouton de Stripe");
  });

  await t("Réglages : plus de « 7 jours d'essai » en dur pour un compte dont l'essai est fini", () => {
    const src = code("src/components/profile/ProfileSettings.tsx");
    assert.doesNotMatch(src, /JOURS_ESSAI/, "le nombre de jours d'essai redevient une constante");
    assert.match(src, /fetch\("\/api\/billing\/essai"\)/);
    assert.match(src, /essaiVente\.jours > 0 \? tr\("sub\.trial", \{ n: essaiVente\.jours \}\) : tr\("sub\.voir"\)/);
  });

  await t("mention de franchise de TVA : rien avant le 01/01/2027, la mention du CIBS ensuite", () => {
    assert.equal(mentionTva("fr", "2026-12-31"), null);
    assert.equal(mentionTva("fr", "2027-01-01"), "TVA non applicable, article L. 223-3 du CIBS");
    for (const lg of LANGUES) assert.match(String(mentionTva(lg, "2027-06-01")), /L\. 223-3/);
  });

  // ── B3. RÉSILIER, ET LE CONFIRMER PAR E-MAIL ───────────────────────────────────
  await t("une demande de résiliation se reconnaît quand elle VIENT d'être posée", () => {
    assert.equal(demandeDeResiliation({ cancel_at_period_end: true }, { cancel_at_period_end: false }), true);
    assert.equal(demandeDeResiliation({ cancel_at_period_end: false, cancel_at: 1_800_000_000 }, { cancel_at: null }), true);
    assert.equal(demandeDeResiliation({ cancel_at_period_end: true }, { status: "trialing" }), false, "un autre changement a relancé l'accusé");
    assert.equal(demandeDeResiliation({ cancel_at_period_end: true }, undefined), false);
    assert.equal(demandeDeResiliation({ cancel_at_period_end: false }, { cancel_at_period_end: true }), false, "une réactivation a envoyé un accusé de résiliation");
  });

  await t("l'accusé de résiliation dit la date de demande, la fin d'accès, les effets et l'article", () => {
    const m = emailConfirmationResiliation({ lang: "fr", formule: "premium", recueLe: new Date("2027-02-03T09:30:00Z"), finAcces: "2027-02-28", lien: "https://pacevo.fr/dashboard/profile?onglet=abonnement" });
    assert.match(m.objet, /résiliation/);
    assert.match(m.texte, /3 février 2027 à 10:30/);
    assert.match(m.texte, /Premium/);
    assert.match(m.texte, /jusqu'au 28 février 2027/);
    assert.match(m.texte, /palier gratuit/);
    assert.match(m.texte, /L215-1-1/);
    const objets = new Set(LANGUES.map((lg) => emailConfirmationResiliation({ lang: lg, formule: "starter", recueLe: new Date(), finAcces: null, lien: "x" }).objet));
    assert.equal(objets.size, 5, "une langue retombe sur une autre");
  });

  // Un faux client Supabase qui note chaque opération et répond selon le scénario.
  type Op = { table: string; action: string; valeur?: unknown; filtres: string[] };
  const fauxClient = (repondre: (op: Op) => { data?: unknown; error?: { message: string } | null }) => {
    const ops: Op[] = [];
    const client = {
      from(table: string) {
        const op: Op = { table, action: "select", filtres: [] };
        const b: Record<string, unknown> = {};
        for (const m of ["eq", "gte", "is", "limit", "maybeSingle", "single"]) b[m] = (...a: unknown[]) => { op.filtres.push(`${m}:${a.map(String).join(",")}`); return b; };
        b.select = () => b;
        for (const a of ["insert", "update", "delete"]) b[a] = (v?: unknown) => { op.action = a; op.valeur = v; return b; };
        b.then = (res: (r: unknown) => unknown, rej?: (e: unknown) => unknown) => {
          ops.push({ ...op, filtres: [...op.filtres] });
          return Promise.resolve({ data: null, error: null, ...repondre(op) }).then(res, rej);
        };
        return b;
      },
    };
    return { client: client as unknown as SupabaseClient, ops };
  };
  const DEMANDE = { userId: "u1", abonnement: "sub_1", evenement: "evt_1", formule: "premium", recueLe: new Date("2027-02-03T09:30:00Z"), finAcces: "2027-02-28" };
  const scenario = (o: { deja?: boolean } = {}) => fauxClient((op) => {
    if (op.table === "notifications" && op.action === "select") return { data: o.deja ? { id: "n0" } : null };
    if (op.table === "notifications" && op.action === "insert") return { data: { id: "n1" } };
    if (op.table === "profiles") return { data: { email: "abonne@exemple.fr", preferred_language: "fr" } };
    return {};
  });

  await t("l'accusé de résiliation part une fois, sa trace posée AVANT l'envoi ; son échec est journalisé et réessayé", async () => {
    const sauve = { ...process.env };
    const vraiFetch = globalThis.fetch;
    let resend = 0, resendRefuse = false;
    const journalBase: string[] = [];
    globalThis.fetch = (async (u: unknown, init?: RequestInit) => {
      const url = String(u);
      if (url.includes("api.resend.com")) {
        resend++;
        return resendRefuse ? new Response("rate limit", { status: 429 }) : new Response(JSON.stringify({ id: "e1" }), { status: 200 });
      }
      if (url.includes("/rest/v1/error_logs")) { journalBase.push(String(init?.body ?? "")); return new Response("[]", { status: 201 }); }
      return new Response("[]", { status: 200 });
    }) as typeof fetch;
    Object.assign(process.env, { RESEND_API_KEY: "re_test_factice", NEXT_PUBLIC_SUPABASE_URL: "https://faux.supabase.co", SUPABASE_SERVICE_ROLE_KEY: "cle-factice" });
    try {
      // 1. Témoin : l'accusé part, une fois, après la trace.
      const normal = scenario();
      const r1 = await confirmerResiliation(normal.client, DEMANDE);
      assert.equal(r1.envoye, true, "l'accusé de résiliation n'est pas parti");
      assert.equal(resend, 1);
      const trace = normal.ops.findIndex((o) => o.table === "notifications" && o.action === "insert");
      assert.ok(trace >= 0, "aucune trace de la résiliation");
      assert.equal((normal.ops[trace].valeur as { type: string }).type, TYPE_RESILIATION);
      assert.equal(((normal.ops[trace].valeur as { data: { finAcces: string } }).data).finAcces, "2027-02-28");

      // 2. Stripe réémet le même événement : rien ne repart.
      resend = 0;
      const r2 = await confirmerResiliation(scenario({ deja: true }).client, DEMANDE);
      assert.equal(r2.deja, true);
      assert.equal(resend, 0, "le même accusé est reparti à la réémission");

      // 3. Resend refuse : l'échec est journalisé (par l'envoi ET par la résiliation), le verrou
      //    est retiré, et l'appelant doit faire réémettre Stripe.
      resend = 0; resendRefuse = true;
      const panne = scenario();
      const r3 = await confirmerResiliation(panne.client, DEMANDE);
      assert.equal(r3.envoye, false);
      assert.equal(r3.reessayer, true, "un accusé non envoyé n'est pas réessayé");
      assert.equal(resend, 1);
      assert.ok(journalBase.some((b) => /"source":"resiliation"/.test(b) && /429/.test(b)), "le refus de Resend n'atteint pas error_logs");
      assert.ok(panne.ops.some((o) => o.table === "notifications" && o.action === "delete"), "le verrou reste posé : l'accusé ne repartira jamais");
      assert.ok(panne.ops.some((o) => o.table === "error_logs" && o.action === "insert" && /Accusé de résiliation non envoyé/.test(String((o.valeur as { message?: string }).message))),
        "la résiliation ne dit pas, dans le journal, que l'accusé est à renvoyer");
    } finally {
      globalThis.fetch = vraiFetch;
      for (const k of Object.keys(process.env)) if (!(k in sauve)) delete process.env[k];
      Object.assign(process.env, sauve);
    }
  });

  await t("le webhook envoie l'accusé sur une demande nouvelle et fait réémettre Stripe en cas d'échec", () => {
    const src = code("src/app/api/stripe/webhook/route.ts");
    assert.match(src, /demandeDeResiliation\(sub, \(event\.data as \{ previous_attributes\?: Record<string, unknown> \}\)\.previous_attributes\)/);
    assert.match(src, /const issue = await confirmerResiliation\(admin, \{/);
    assert.match(src, /if \(issue\.reessayer\) echecs\.push\(/, "un accusé non envoyé ne fait pas réémettre l'événement");
  });

  await t("« Résilier mon abonnement » : bouton, récapitulatif, confirmation — et le même libellé partout", () => {
    const ecran = readFileSync("src/components/profile/ProfileSettings.tsx", "utf8");
    const libelles = [...ecran.matchAll(/"resil\.cta": "([^"]+)"/g)].map((m) => m[1]);
    assert.equal(libelles.length, 5, "le libellé du bouton manque dans une langue");
    assert.equal(libelles[0], "Résilier mon abonnement", "le libellé français ne dit plus « résilier »");
    LANGUES.forEach((lg, i) => {
      assert.equal(CHROME[lg].footer.resilier, libelles[i], `${lg} : le lien du pied de page ne porte pas le libellé du bouton`);
      const cgv = LEGAL[lg].terms.sections.find((s) => s.title.startsWith("5. "));
      assert.ok(cgv && [...(cgv.paras ?? []), ...(cgv.list ?? [])].join(" ").includes(libelles[i]), `${lg} : les CGV ne nomment pas le bouton`);
    });
    const src = code("src/components/profile/ProfileSettings.tsx");
    assert.match(src, /onClick=\{\(\) => setResil\("recap"\)\}/, "le bouton ne mène pas au récapitulatif");
    assert.match(src, /onClick=\{resilier\}/, "le récapitulatif n'a pas de bouton de confirmation");
    assert.match(src, /fetch\("\/api\/stripe\/resiliation"/);
    assert.match(code("src/components/layout/SiteFooter.tsx"), /\{ href: LIEN_RESILIATION, label: f\.resilier \}/);
    const route = code("src/app/api/stripe/resiliation/route.ts");
    assert.match(route, /if \(corps\.confirmation !== true\)/, "la route résilie sans confirmation");
    assert.match(route, /cancel_at_period_end: true/, "la résiliation ne garde pas la période payée");
    assert.match(route, /if \(eProfil\)/, "un profil illisible vaut « aucun abonnement »");
  });

  // ── Relecture du 30/11/2026 : accès direct, CGV exactes, abonnés des stores ────────
  await t("le lien du pied de page mène au bouton : par la connexion sans session, directement avec", () => {
    // Sans session, /dashboard renvoie sur /login SANS destination : le lien doit porter `next`,
    // et `next` doit survivre à `cheminSur` (la page de connexion le relit ainsi), requête comprise.
    const u = new URL(LIEN_RESILIATION, "https://pacevo.fr");
    assert.equal(u.pathname, "/login", "le lien ne passe plus par la connexion : sans session, la destination se perd");
    assert.equal(cheminSur(u.searchParams.get("next")), "/dashboard/profile?onglet=abonnement", "la destination ou l'onglet se perd à la connexion");
    const login = code("src/app/(auth)/login/page.tsx");
    assert.match(login, /if \(demande\) \{\s*const \{ data \} = await supabase\.auth\.getUser\(\);\s*if \(data\.user\) router\.replace\(cheminSur\(demande\)\);/,
      "un coureur déjà connecté retombe sur le formulaire de connexion au lieu de l'onglet Abonnement");
    assert.match(login, /router\.push\(cheminSur\(next\)\)/, "après connexion, la page ne va plus à `next`");
  });

  await t("les CGV disent où est le lien (pages publiques) et comment résilier un abonnement des stores", () => {
    const publiques: Record<(typeof LANGUES)[number], RegExp> = {
      fr: /en bas des pages publiques du site/, en: /at the bottom of the public pages of the site/,
      de: /unten auf den öffentlichen Seiten der Website/, es: /al pie de las páginas públicas del sitio/, pt: /no fundo das páginas públicas do site/,
    };
    for (const lg of LANGUES) {
      const s = LEGAL[lg].terms.sections.find((x) => x.title.startsWith("5. "));
      const texte = [...(s?.paras ?? []), ...(s?.list ?? [])].join(" ");
      assert.match(texte, publiques[lg], `${lg} : les CGV ne situent pas le lien sur les pages publiques`);
      assert.doesNotMatch(texte, /chaque page|every page|jeder Seite|cada página/, `${lg} : « chaque page » est faux (pied de page des seules pages publiques)`);
      assert.match(texte, /App[ -]Store/, `${lg} : les CGV ne disent pas où résilier un abonnement pris dans l'appli`);
      assert.match(texte, /Google[ -]Play/);
    }
  });

  await t("un abonné des stores voit où résilier ; le récapitulatif dit « Retour », pas « Annuler »", () => {
    const ecran = readFileSync("src/components/profile/ProfileSettings.tsx", "utf8");
    const store = [...ecran.matchAll(/"resil\.store": "([^"]+)"/g)].map((m) => m[1]);
    assert.equal(store.length, 5, "la phrase des stores manque dans une langue");
    for (const s of store) assert.ok(/iPhone/.test(s) && /Android/.test(s) && /Play Store/.test(s), `« ${s} » ne dit pas où résilier`);
    const retour = [...ecran.matchAll(/"resil\.retour": "([^"]+)"/g)].map((m) => m[1]);
    assert.deepEqual(retour, ["Retour", "Back", "Zurück", "Volver", "Voltar"]);
    const src = code("src/components/profile/ProfileSettings.tsx");
    assert.match(src, /profile\?\.subscription_tier !== "free" && !profile\?\.stripe_subscription_id[^\n]*\n[\s\S]{0,200}tr\("resil\.store"\)/,
      "la phrase des stores n'est pas montrée à une formule payante sans abonnement Stripe");
    const bloc = src.slice(src.indexOf('setResil("recap")'), src.indexOf('tr("resil.store")'));
    assert.match(bloc, /tr\("resil\.retour"\)/);
    assert.doesNotMatch(bloc, /tr\("common\.cancel"\)/, "« Annuler » à côté de « résilier » est ambigu");
  });

  console.log(`vente-conformite : ${ok} réussi(s), ${ko} échec(s)`);
  if (ko) process.exit(1);
}
main().catch((e) => { console.error(e); process.exit(1); });
