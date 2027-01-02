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
 * ⚠️ CHAQUE ASSERTION PORTE UN REPÈRE [Axx] : la preuve par mutation
 * (~/Desktop/Pacevo/preuves/mutations-30-11/vente.txt) vérifie, pour chacune, qu'une mutation
 * du code la fait rougir — repère cité dans la sortie, code de sortie 1. Une assertion qu'aucune
 * mutation ne fait rougir n'a rien à faire ici.
 *
 * ⚠️ LES DATES SONT FIGÉES ET PASSÉES AUX FONCTIONS (`etatVente(env, maintenant)`) : le
 * verrou dépend du 01/01/2027, et un test qui lirait l'horloge changerait de verdict ce jour-là.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import type { SupabaseClient } from "@supabase/supabase-js";
import { emailConfirmationResiliation as mailResil, emailRappelReconduction as mailRecond, emailAccuseRetractation as mailRetract, enHtml } from "../src/lib/billing/emailsAbonnement";
import { fraisDeFacture } from "../src/lib/compta/fraisStripe";
import { ecrituresDeLEvenement } from "../src/lib/compta/stripe";
import { finPeriodeStripe, abonnementDeFacture } from "../src/lib/billing/periodeStripe";
import { etatVente as etatVenteReel, OUVERTURE_VENTE, raisonVenteFermee, messagePaiement } from "../src/lib/billing/vente";
import { sirenEditeur, statutEditeurPourLangue } from "../src/lib/brand/statutEditeur";
import { DEBUT_ACTIVITE } from "../src/lib/brand/editeur";
import { traiterEvenementStore } from "../src/lib/billing/revenuecat";
import { PRODUITS_STORES } from "../src/lib/billing/stores";
import { acheterDansLAppli } from "../src/lib/natif/achat";
import { confirmerResiliation, demandeDeResiliation, TYPE_RESILIATION } from "../src/lib/billing/resiliation";
import { emailConfirmationResiliation } from "../src/lib/billing/emailsAbonnement";
import { LANDING } from "../src/components/landing/landingI18n";
import { CHROME, LIEN_RESILIATION } from "../src/components/layout/chromeI18n";
import { cheminSur } from "../src/lib/social/amisLiens";
import { LEGAL } from "../src/app/legalI18n";
import { emailConfirmationAbonnement } from "../src/lib/billing/emailsAbonnement";
import { confirmerAbonnement, naissanceDuContrat, TYPE_ABONNEMENT_CONFIRME } from "../src/lib/billing/confirmationAbonnement";
import { HEBERGEUR_APP } from "../src/lib/brand/editeur";

let ok = 0, ko = 0;
async function t(nom: string, f: () => void | Promise<void>) {
  try { await f(); ok++; } catch (e) { ko++; console.error(`✗ ${nom}\n  ${(e as Error).message.split("\n")[0]}`); }
}
// Le CODE seul : blocs /* */, lignes // et fins de ligne // (jamais « :// » d'une adresse).
const code = (f: string) => readFileSync(f, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
const LANGUES = ["fr", "en", "de", "es", "pt"] as const;
const cgv5 = (lg: (typeof LANGUES)[number]) => {
  const s = LEGAL[lg].terms.sections.find((x) => x.title.startsWith("5. "));
  return [...(s?.paras ?? []), ...(s?.list ?? [])].join(" ");
};

// Un SIREN dont la clé de Luhn est juste (1+4+3+8+5+3+7+7+2 = 40).
const SIREN_OK = "123 456 782";
const ENV_COMPLET = {
  EDITEUR_STATUT: `Cyprien Dumez, entrepreneur individuel (micro-entreprise), SIREN ${SIREN_OK}`,
  MEDIATEUR_NOM: "Médiateur Exemple", MEDIATEUR_SITE: "https://mediateur.example.fr",
};
const APRES = new Date("2027-01-04T10:00:00Z");
const AVANT = new Date("2026-12-15T10:00:00Z");

// Les cas du SIREN, du médiateur et du début d'activité se jugent avec une ouverture déjà
// décidée et passée : la décision elle-même (`OUVERTURE_VENTE`) a son propre test, plus bas.
const etatVente = (env: Record<string, string | undefined>, maintenant: Date) => etatVenteReel(env, maintenant, "2026-12-01");

async function main() {
  // ── B1. LE VERROU UNIQUE ──────────────────────────────────────────────────────
  await t("le SIREN ne se lit que s'il est annoncé et plausible", () => {
    assert.equal(sirenEditeur({ EDITEUR_STATUT: `SIREN ${SIREN_OK}` }), "123456782", "[A01] un SIREN annoncé et valide n'est pas lu");
    assert.equal(sirenEditeur({ EDITEUR_STATUT: "SIRET 123 456 782 00015" }), "123456782", "[A02] un SIRET ne donne pas son SIREN");
    assert.equal(sirenEditeur({ EDITEUR_STATUT: "SIREN 123 456 789" }), null, "[A03] un numéro à la clé de Luhn fausse est lu comme un SIREN");
    // 123 456 782 passe la clé de Luhn : sans « SIREN » ou « SIRET » devant, ce n'est pas un SIREN.
    assert.equal(sirenEditeur({ EDITEUR_STATUT: "Micro-entreprise, tél. 123 456 782, SIREN à venir" }), null,
      "[A04] un numéro sans « SIREN » ni « SIRET » devant ouvre la vente");
  });

  await t("la vente n'ouvre que si SIREN, médiateur ET début d'activité sont réunis", () => {
    assert.deepEqual(etatVente(ENV_COMPLET, APRES), { ouverte: true, manques: [] }, "[A05] témoin : tout est réuni, la vente doit s'ouvrir");
    const sansSiren = etatVente({ ...ENV_COMPLET, EDITEUR_STATUT: "Micro-entreprise en cours de création, SIREN à venir" }, APRES);
    assert.deepEqual(sansSiren, { ouverte: false, manques: ["siren"] }, "[A06] la vente s'ouvre sans SIREN publié");
    assert.match(raisonVenteFermee(sansSiren), /SIREN/, "[A07] le journal ne dit pas que c'est le SIREN qui manque");
    assert.deepEqual(etatVente({ EDITEUR_STATUT: ENV_COMPLET.EDITEUR_STATUT }, APRES).manques, ["mediateur"], "[A08] la vente s'ouvre sans médiateur");
    assert.deepEqual(etatVente(ENV_COMPLET, AVANT).manques, ["debut_activite"], "[A09] la vente s'ouvre avant le début d'activité");
  });

  await t("pouvoir vendre n'est pas décider de vendre : sans date de Cyprien, la vente reste fermée (22/12/2026)", () => {
    assert.deepEqual(etatVenteReel(ENV_COMPLET, APRES, null), { ouverte: false, manques: ["ouverture"] }, "[A09a] la vente s'ouvre seule le jour du début d'activité");
    assert.match(raisonVenteFermee(etatVenteReel(ENV_COMPLET, APRES, null)), /OUVERTURE_VENTE/, "[A09b] le journal ne dit pas où ouvrir la vente");
    assert.equal(etatVenteReel(ENV_COMPLET, new Date("2027-03-14T22:30:00Z"), "2027-03-15").ouverte, false, "[A09c] 23 h 30 à Paris la veille : déjà ouverte");
    assert.equal(etatVenteReel(ENV_COMPLET, new Date("2027-03-14T23:30:00Z"), "2027-03-15").ouverte, true, "[A09d] 0 h 30 à Paris le jour choisi : encore fermée");
    assert.equal(etatVenteReel(ENV_COMPLET, APRES, "15/03/2027").ouverte, false, "[A09e] une date mal écrite ouvre la vente");
    assert.equal(etatVenteReel(ENV_COMPLET, APRES, "2027-00-00").ouverte, false, "[A09j] un jour qui n'existe pas ouvre la vente");
    assert.equal(etatVenteReel(ENV_COMPLET, AVANT, "2026-12-01").ouverte, false, "[A09f] une date choisie avant le début d'activité ouvre la vente");
    // La valeur par défaut, celle que lisent le site et l'appli, est bien la décision écrite dans le code.
    assert.deepEqual(etatVenteReel(ENV_COMPLET, APRES), etatVenteReel(ENV_COMPLET, APRES, OUVERTURE_VENTE), "[A09g] le site n'applique pas OUVERTURE_VENTE");
    assert.match(code("src/lib/billing/vente.ts"), /ouverture: string \| null = OUVERTURE_VENTE,/, "[A09h] la date par défaut n'est plus celle de Cyprien");
    assert.ok(OUVERTURE_VENTE === null || /^\d{4}-\d{2}-\d{2}$/.test(OUVERTURE_VENTE), "[A09i] OUVERTURE_VENTE n'est ni null ni une date AAAA-MM-JJ");
  });

  await t("le début d'activité se juge au jour de Paris", () => {
    assert.equal(DEBUT_ACTIVITE, "2027-01-01", "[A10] le début d'activité déclaré a changé");
    assert.equal(etatVente(ENV_COMPLET, new Date("2026-12-31T22:30:00Z")).ouverte, false, "[A11] 23 h 30 à Paris le 31/12 : la vente est déjà ouverte");
    assert.equal(etatVente(ENV_COMPLET, new Date("2026-12-31T23:30:00Z")).ouverte, true, "[A12] 0 h 30 à Paris le 1er janvier : la vente est encore fermée");
  });

  await t("la dérogation d'essai n'ouvre qu'en local, avec une clé de test et la variable posée exprès", () => {
    const ESSAI = { VENTE_ESSAI_LOCAL: "1", STRIPE_SECRET_KEY: "sk_test_factice" };
    const ouvert = etatVente(ESSAI, AVANT);
    assert.equal(ouvert.ouverte, true, "[A12a] témoin : variable + clé de test, hors Vercel, la vente d'essai doit s'ouvrir");
    assert.deepEqual(ouvert.manques, ["siren", "mediateur", "debut_activite"], "[A12b] la dérogation efface ce qui fermerait la vente réelle");
    assert.equal(etatVente({ ...ESSAI, STRIPE_SECRET_KEY: "sk_live_factice" }, AVANT).ouverte, false, "[A12c] une clé RÉELLE ouvre la vente avant l'heure");
    assert.equal(etatVente({ ...ESSAI, STRIPE_SECRET_KEY: "rk_test_factice" }, AVANT).ouverte, true, "[A12h] une clé de test RESTREINTE (rk_test_) n'ouvre pas la vente d'essai");
    assert.equal(etatVente({ ...ESSAI, STRIPE_SECRET_KEY: "rk_live_factice" }, AVANT).ouverte, false, "[A12i] une clé RÉELLE restreinte ouvre la vente avant l'heure");
    assert.equal(etatVente({ ...ESSAI, VERCEL: "1" }, AVANT).ouverte, false, "[A12d] la dérogation ouvre la vente sur Vercel (production ou préversion)");
    assert.equal(etatVente({ STRIPE_SECRET_KEY: "sk_test_factice" }, AVANT).ouverte, false, "[A12e] une clé de test seule, sans la variable, ouvre la vente");
    assert.equal(etatVente({ ...ESSAI, VENTE_ESSAI_LOCAL: "true" }, AVANT).ouverte, false, "[A12f] une valeur autre que « 1 » ouvre la vente");
    assert.equal(etatVente(ENV_COMPLET, APRES).essaiLocal, undefined, "[A12g] la vraie vente se dit vente d'essai");
  });

  await t("côté serveur : /api/stripe/checkout refuse sans SIREN", async () => {
    const sauve = { ...process.env };
    const vraiFetch = globalThis.fetch;
    const erreurs: string[] = [];
    const vraiError = console.error;
    try {
      Object.assign(process.env, {
        STRIPE_SECRET_KEY: "sk_test_factice",
        STRIPE_PRICE_PREMIUM_MONTHLY: "price_c", STRIPE_PRICE_PREMIUM_YEARLY: "price_d",
        MEDIATEUR_NOM: ENV_COMPLET.MEDIATEUR_NOM, MEDIATEUR_SITE: ENV_COMPLET.MEDIATEUR_SITE,
        EDITEUR_STATUT: "Personne physique, micro-entreprise en cours de création, SIREN à venir",
      });
      delete process.env.VENTE_ESSAI_LOCAL; // la dérogation d'essai rouvrirait la vente ici
      globalThis.fetch = (async () => new Response("{}", { status: 500 })) as typeof fetch;
      console.error = (...a: unknown[]) => { erreurs.push(a.map(String).join(" ")); };
      const { POST } = await import("../src/app/api/stripe/checkout/route");
      const res = await POST(new Request("https://pacevo.fr/api/stripe/checkout", {
        method: "POST", body: JSON.stringify({ formule: "premium", periode: "mois" }),
      }));
      const status = res.status, corps = await res.json() as { error?: string };
      console.error = vraiError;
      assert.equal(status, 503, "[A13] le paiement ne refuse pas (503) sans SIREN publié");
      assert.match(String(corps.error), /pas encore ouvert/, "[A14] l'acheteur ne lit pas que le paiement n'est pas encore ouvert");
      assert.ok(erreurs.some((e) => /SIREN/.test(e)), "[A15] le refus ne dit pas pourquoi (SIREN) dans le journal");
    } finally {
      globalThis.fetch = vraiFetch;
      console.error = vraiError;
      for (const k of Object.keys(process.env)) if (!(k in sauve)) delete process.env[k];
      Object.assign(process.env, sauve);
    }
  });

  await t("la route de paiement passe par le verrou avant toute création chez Stripe", () => {
    const src = code("src/app/api/stripe/checkout/route.ts");
    const verrou = src.indexOf("const vente = etatVente()"), client = src.indexOf("customers.create"), session = src.indexOf("checkout.sessions.create");
    assert.ok(verrou > 0 && verrou < client && verrou < session, "[A16] le verrou ne précède pas la création du client et de la session");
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
      const r = await acheterDansLAppli("premium", "mois", "u1", false);
      assert.deepEqual([r, achats], ["indisponible", 0], "[A17] un achat store part alors que la vente est fermée");
      const r2 = await acheterDansLAppli("premium", "mois", "u1", true);
      assert.deepEqual([r2, achats], ["achete", 1], "[A18] témoin : vente ouverte, l'achat ne part pas");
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
          // Lecture de l'état d'abonnement (04/12/2026) : aucun état encore.
          select: () => { const c = { eq: () => c, maybeSingle: () => Promise.resolve({ data: null, error: null }) }; return c; },
        }),
      };
      return { lignes, run: () => traiterEvenementStore(client as never, { type: "INITIAL_PURCHASE", app_user_id: "ef60cb0c-e5c5-4aa5-b839-e5b5fae6c31e", product_id: PRODUITS_STORES.premium.mois, store: "APP_STORE" }, vente) };
    };
    const ferme = journal(etatVente({}, AVANT));
    await ferme.run();
    assert.ok(ferme.lignes.some((l) => /vente est fermée/.test(l)), "[A19] l'achat store vente fermée n'est pas journalisé");
    const ouvert = journal(etatVente(ENV_COMPLET, APRES));
    await ouvert.run();
    assert.equal(ouvert.lignes.length, 0, "[A20] un achat normal est journalisé comme anormal");
  });

  await t("les écrans se règlent sur le verrou du serveur : message honnête à la place du bouton", () => {
    const essai = code("src/app/api/billing/essai/route.ts");
    assert.match(essai, /const vente = estAppliNativeUA\(req\.headers\.get\("user-agent"\)\)\s*\? etatVenteAppli\(\)\.ouverte\s*: etatVente\(\)\.ouverte && stripeConfigured;/, "[A21] /api/billing/essai ne lit pas le verrou (appli : sa date ; site : la vente ET Stripe)");
    assert.equal((essai.match(/jours: [^,}]+, vente \}/g) ?? []).length, 2, "[A22] une des deux réponses (connecté ou non) ne porte pas `vente`");
    const page = code("src/app/pricing/page.tsx");
    assert.match(page, /vente: j\.vente === true/, "[A23] /pricing ne tient pas une réponse sans `vente` pour fermée");
    assert.match(page, /essai\?\.vente === false \? \(/, "[A24] /pricing n'affiche pas le message à la place du bouton");
    assert.match(page, /\{natif \? N\.indispo : P\.venteFermee\}/, "[A25] /pricing n'affiche pas le texte de vente fermée");
    assert.match(page, /acheterDansLAppli\(formule, periode, id, essai\?\.vente === true\)/, "[A26] l'achat intégré ne reçoit pas l'état de la vente");
    for (const lg of LANGUES) assert.ok(LANDING[lg].pricing.venteFermee.length > 40, `[A27] ${lg} : message de vente fermée absent`);
  });

  // ── B5. CE QUE L'ESSAI COÛTE, DIT AVANT LE PAIEMENT ─────────────────────────────
  await t("la vitrine ne promet plus « sans engagement » ni « palier gratuit » pour l'essai payant", () => {
    const fr = LANDING.fr.pricing;
    assert.doesNotMatch(fr.essai, /sans engagement/, "[A28] « sans engagement » au-dessus de boutons qui prennent la carte");
    assert.match(fr.essai, /sans carte bancaire/, "[A29] l'essai de l'inscription ne dit plus qu'il est sans carte");
    assert.match(fr.apres, /rien n'est prélevé/, "[A30] la fin de l'essai gratuit ne dit plus que rien n'est prélevé");
    assert.match(fr.apres, /prélevé automatiquement/, "[A31] le texte ne dit plus ce qui arrive à qui s'abonne");
    for (const lg of LANGUES) {
      const p = LANDING[lg].pricing;
      assert.ok(p.noteEssai.includes("{prix}") && p.noteEssai.includes("{rythme}") && p.noteEssai.includes("{n}"), `[A32] ${lg} : la note d'essai ne dit pas le prix, le rythme ou la durée`);
      assert.ok(p.noteAbo.includes("{prix}") && p.noteAbo.includes("{rythme}"), `[A33] ${lg} : la note d'abonnement ne dit pas le prix ou le rythme`);
      assert.ok(p.rythme.mois && p.rythme.an, `[A34] ${lg} : le rythme de prélèvement manque`);
      assert.ok(p.ctaEssai.includes("{n}"), `[A35] ${lg} : le bouton d'essai ne dit plus la durée accordée`);
    }
    // 25/12/2026 : le mois est mis en avant par « Résiliable à tout moment » (vrai), jamais « sans engagement ».
    for (const lg of LANGUES) assert.match(LANDING[lg].pricing.resiliable, /tout moment|anytime|jederzeit|cuando quieras|quando quiseres/i, `[A38] ${lg} : la mention du prix au mois a changé de sens`);
    for (const [f, cle] of [["src/app/(accueil)/page.tsx", "L.pricing.resiliable"], ["src/app/pricing/page.tsx", "P.resiliable"]])
      assert.ok(code(f).includes(`: ${cle}}`), `[A39] ${f} : le prix au mois n'affiche plus « Résiliable à tout moment »`);
    assert.match(fr.ctaEssai, /payant/, "[A36] le bouton d'essai ne dit pas qu'un abonnement payant suit");
    assert.match(fr.ctaAbo, /payer/, "[A37] le bouton d'abonnement ne dit pas qu'on paie");
  });

  await t("/pricing : sous chaque bouton payant, ce qui sera prélevé ; jamais « Essayer 7 jours » par défaut", () => {
    const page = code("src/app/pricing/page.tsx");
    assert.match(page, /\{notePaiement\(plan\.cle as "premium"\)\}/, "[A38] la note de paiement n'est pas rendue sous le bouton");
    assert.match(page, /libelleAbo\(\) \?\? P\.ctaAbo/, "[A39] le libellé par défaut n'est plus « S'abonner et payer »");
  });

  await t("à côté du bouton de Stripe : l'obligation de payer, le montant, et quand", () => {
    const essai = messagePaiement("premium", "mois", 5);
    assert.match(essai, /obligation de paiement/, "[A40] la phrase ne dit pas l'obligation de payer");
    assert.match(essai, /12,99\s€ par mois/u, "[A41] la phrase ne dit pas le montant mensuel");
    assert.match(essai, /à la fin des 5 jours d'essai/, "[A42] la phrase ne dit pas quand a lieu le premier prélèvement");
    assert.doesNotMatch(essai, /\d{4}/, "[A43] la phrase date le prélèvement (la date de Stripe peut différer d'un jour)");
    const immediat = messagePaiement("premium", "an", 0);
    assert.match(immediat, /99,90\s€ par an/u, "[A44] la phrase ne dit pas le montant annuel");
    assert.match(immediat, /dès aujourd'hui/, "[A45] sans essai, la phrase ne dit pas que le prélèvement est immédiat");
    assert.match(code("src/app/api/stripe/checkout/route.ts"), /submit: \{ message: messagePaiement\(formule, periode, joursEssai\) \}/,
      "[A46] la phrase n'est pas posée à côté du bouton de Stripe");
  });

  await t("Réglages : plus de « 7 jours d'essai » en dur pour un compte dont l'essai est fini", () => {
    const src = code("src/components/profile/ProfileSettings.tsx");
    assert.doesNotMatch(src, /JOURS_ESSAI/, "[A47] le nombre de jours d'essai redevient une constante");
    assert.match(src, /fetch\("\/api\/billing\/essai"\)/, "[A48] les réglages ne demandent plus les jours réels au serveur");
    assert.match(src, /essaiVente\.jours > 0 \? tr\("sub\.trial", \{ n: essaiVente\.jours \}\) : tr\("sub\.voir"\)/, "[A49] le libellé ne suit plus les jours restants");
  });

  // ── B3. RÉSILIER, ET LE CONFIRMER PAR E-MAIL ───────────────────────────────────
  await t("une demande de résiliation se reconnaît quand elle VIENT d'être posée", () => {
    assert.equal(demandeDeResiliation({ cancel_at_period_end: true }, { cancel_at_period_end: false }), true, "[A50] une résiliation en fin de période n'est pas reconnue");
    assert.equal(demandeDeResiliation({ cancel_at_period_end: false, cancel_at: 1_800_000_000 }, { cancel_at: null }), true, "[A51] une résiliation datée n'est pas reconnue");
    assert.equal(demandeDeResiliation({ cancel_at_period_end: true }, { status: "trialing" }), false, "[A52] un autre changement relance l'accusé");
    assert.equal(demandeDeResiliation({ cancel_at_period_end: true }, undefined), false, "[A53] sans état précédent, un accusé part à chaque notification");
    assert.equal(demandeDeResiliation({ cancel_at_period_end: false }, { cancel_at_period_end: true }), false, "[A54] une réactivation envoie un accusé de résiliation");
  });

  await t("l'accusé de résiliation dit la date de demande, la fin d'accès, les effets et l'article", () => {
    const m = emailConfirmationResiliation({ lang: "fr", formule: "premium", recueLe: new Date("2027-02-03T09:30:00Z"), finAcces: "2027-02-28", lien: "https://pacevo.fr/dashboard/profile?onglet=abonnement" });
    assert.match(m.texte, /3 février 2027 à 10:30/, "[A55] l'accusé ne date pas la demande (heure de Paris)");
    assert.match(m.texte, /jusqu'au 28 février 2027/, "[A56] l'accusé ne dit pas la date de fin d'accès");
    assert.match(m.texte, /palier gratuit/, "[A57] l'accusé ne dit pas les effets de la résiliation");
    assert.match(m.texte, /L215-1-1/, "[A58] l'accusé ne cite pas l'article L215-1-1");
    const objets = new Set(LANGUES.map((lg) => emailConfirmationResiliation({ lang: lg, formule: "starter", recueLe: new Date(), finAcces: null, lien: "x" }).objet));
    assert.equal(objets.size, 5, "[A59] une langue de l'accusé retombe sur une autre");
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
    let resend = 0, resendRefuse = false, statutRefusResil = 429;
    const journalBase: string[] = [];
    globalThis.fetch = (async (u: unknown, init?: RequestInit) => {
      const url = String(u);
      if (url.includes("api.resend.com")) {
        resend++;
        return resendRefuse ? new Response(statutRefusResil === 429 ? "rate limit" : "invalid to address", { status: statutRefusResil }) : new Response(JSON.stringify({ id: "e1" }), { status: 200 });
      }
      if (url.includes("/rest/v1/error_logs")) { journalBase.push(String(init?.body ?? "")); return new Response("[]", { status: 201 }); }
      return new Response("[]", { status: 200 });
    }) as typeof fetch;
    Object.assign(process.env, { RESEND_API_KEY: "re_test_factice", NEXT_PUBLIC_SUPABASE_URL: "https://faux.supabase.co", SUPABASE_SERVICE_ROLE_KEY: "cle-factice" });
    try {
      // 1. Témoin : l'accusé part, une fois, après la trace.
      const normal = scenario();
      const r1 = await confirmerResiliation(normal.client, DEMANDE);
      assert.deepEqual([r1.envoye, resend], [true, 1], "[A60] l'accusé de résiliation n'est pas parti, une fois");
      const iTrace = normal.ops.findIndex((o) => o.table === "notifications" && o.action === "insert");
      const trace = normal.ops[iTrace]?.valeur as { type?: string; data?: { finAcces?: string } } | undefined;
      assert.equal(trace?.type, TYPE_RESILIATION, "[A61] aucune trace de la résiliation n'est posée");
      assert.equal(trace?.data?.finAcces, "2027-02-28", "[A62] la trace ne garde pas la date de fin d'accès");

      // 2. Stripe réémet le même événement : rien ne repart.
      resend = 0;
      const r2 = await confirmerResiliation(scenario({ deja: true }).client, DEMANDE);
      assert.deepEqual([r2.deja, resend], [true, 0], "[A63] le même accusé repart à la réémission");

      // 3. Resend refuse : l'échec est journalisé (par l'envoi ET par la résiliation), le verrou
      //    est retiré, et l'appelant doit faire réémettre Stripe.
      resend = 0; resendRefuse = true;
      const panne = scenario();
      const r3 = await confirmerResiliation(panne.client, DEMANDE);
      assert.equal(r3.envoye, false, "[A64] un accusé refusé par Resend est compté comme envoyé");
      assert.equal(r3.reessayer, true, "[A65] un accusé non envoyé n'est pas réessayé");
      assert.ok(journalBase.some((b) => /"source":"resiliation"/.test(b) && /429/.test(b)), "[A66] le refus de Resend n'atteint pas error_logs");
      assert.ok(panne.ops.some((o) => o.table === "notifications" && o.action === "delete"), "[A67] le verrou reste posé : l'accusé ne repartira jamais");
      assert.ok(panne.ops.some((o) => o.table === "error_logs" && o.action === "insert" && /Accusé de résiliation non envoyé/.test(String((o.valeur as { message?: string }).message))),
        "[A68] la résiliation ne dit pas, dans le journal, que l'accusé est à renvoyer");

      // 4. Refus DÉFINITIF (adresse invalide : 422) : pas de réémission de Stripe pendant trois
      //    jours pour le même refus ; le journal dit qu'il faut l'envoyer à la main (18/12/2026).
      statutRefusResil = 422;
      const refusDefinitif = scenario();
      const r4 = await confirmerResiliation(refusDefinitif.client, DEMANDE);
      assert.deepEqual([r4.envoye, r4.reessayer ?? false], [false, false], "[A173] un refus définitif de l'accusé de résiliation fait réémettre Stripe");
      assert.ok(refusDefinitif.ops.some((o) => o.table === "error_logs" && /à envoyer à la main/.test(JSON.stringify(o.valeur ?? ""))), "[A174] un accusé refusé n'est pas signalé comme à envoyer à la main");
    } finally {
      globalThis.fetch = vraiFetch;
      for (const k of Object.keys(process.env)) if (!(k in sauve)) delete process.env[k];
      Object.assign(process.env, sauve);
    }
  });

  await t("le webhook envoie l'accusé sur une demande nouvelle et fait réémettre Stripe en cas d'échec", () => {
    const src = code("src/app/api/stripe/webhook/route.ts");
    assert.match(src, /&& demandeDeResiliation\(sub, \(event\.data as \{ previous_attributes\?: Record<string, unknown> \}\)\.previous_attributes\)\) \{/, "[A69] le webhook n'attend pas une demande nouvelle pour envoyer l'accusé");
    assert.match(src, /const issue = await confirmerResiliation\(admin, \{/, "[A70] le webhook n'envoie pas l'accusé de résiliation");
    assert.match(src, /if \(issue\.reessayer\) echecs\.push\(/, "[A71] un accusé non envoyé ne fait pas réémettre l'événement");
  });

  await t("« Résilier mon abonnement » : bouton, récapitulatif, confirmation — et le même libellé partout", () => {
    const ecran = readFileSync("src/components/profile/ProfileSettings.tsx", "utf8");
    const libelles = [...ecran.matchAll(/"resil\.cta": "([^"]+)"/g)].map((m) => m[1]);
    assert.equal(libelles.length, 5, "[A72] le libellé du bouton manque dans une langue");
    assert.equal(libelles[0], "Résilier mon abonnement", "[A73] le libellé français ne dit plus « Résilier mon abonnement »");
    LANGUES.forEach((lg, i) => {
      assert.equal(CHROME[lg].footer.resilier, libelles[i], `[A74] ${lg} : le lien du pied de page ne porte pas le libellé du bouton`);
      assert.ok(cgv5(lg).includes(libelles[i]), `[A75] ${lg} : les CGV ne nomment pas le bouton`);
    });
    const src = code("src/components/profile/ProfileSettings.tsx");
    assert.match(src, /onClick=\{\(\) => setResil\("recap"\)\}/, "[A76] le bouton ne mène pas au récapitulatif");
    assert.match(src, /onClick=\{resilier\}/, "[A77] le récapitulatif n'a pas de bouton de confirmation");
    assert.match(src, /fetch\("\/api\/stripe\/resiliation"/, "[A78] l'écran n'appelle pas la route de résiliation");
    assert.match(code("src/components/layout/SiteFooter.tsx"), /\{ href: LIEN_RESILIATION, label: f\.resilier \}/, "[A79] le pied de page n'a plus le lien de résiliation");
    const route = code("src/app/api/stripe/resiliation/route.ts");
    assert.match(route, /if \(corps\.confirmation !== true\) \{\s*return NextResponse\.json\(\{ error: "Confirme ta résiliation\." \}, \{ status: 400 \}\);/, "[A80] la route résilie sans confirmation");
    assert.match(route, /cancel_at_period_end: true,/, "[A81] la résiliation ne garde pas la période payée");
    assert.match(route, /if \(eProfil\) \{/, "[A82] un profil illisible vaut « aucun abonnement »");
  });

  // ── Relecture du 30/11/2026 : accès direct, CGV exactes, abonnés des stores ────────
  await t("le lien du pied de page mène au bouton : par la connexion sans session, directement avec", () => {
    // Sans session, /dashboard renvoie sur /login SANS destination : le lien doit porter `next`,
    // et `next` doit survivre à `cheminSur` (la page de connexion le relit ainsi), requête comprise.
    const u = new URL(LIEN_RESILIATION, "https://pacevo.fr");
    assert.equal(u.pathname, "/login", "[A83] le lien ne passe plus par la connexion : sans session, la destination se perd");
    assert.equal(cheminSur(u.searchParams.get("next")), "/dashboard/profile?onglet=resilier", "[A84] la destination ou l'onglet se perd à la connexion");
    const login = code("src/app/(auth)/login/page.tsx");
    assert.match(login, /if \(demande\) \{\s*const \{ data \} = await supabase\.auth\.getUser\(\);\s*if \(data\.user\) router\.replace\(cheminSur\(demande\)\);/,
      "[A85] un coureur déjà connecté n'est pas envoyé, par cheminSur, vers l'onglet Abonnement");
    assert.match(login, /router\.push\(cheminSur\(next\)\)/, "[A86] après connexion, la page ne va plus à `next` par cheminSur");
  });

  await t("le `next` du lien ne peut jamais mener hors du site", () => {
    // Le même chemin que la page de connexion : `?next=` relu par `cheminSur`. Un `next`
    // fabriqué (lien piégé qui imite celui de la résiliation) retombe sur /dashboard.
    const lu = (next: string) => cheminSur(new URL(`/login?next=${encodeURIComponent(next)}`, "https://pacevo.fr").searchParams.get("next"));
    assert.equal(lu("//evil.com/dashboard"), "/dashboard", "[A87] « //evil.com » mène hors du site");
    assert.equal(lu("/\\evil.com"), "/dashboard", "[A88] « /\\evil.com » mène hors du site");
    assert.equal(lu("https://x.example/dashboard"), "/dashboard", "[A89] « https://x » mène hors du site");
  });

  await t("les CGV disent où est le lien (pages publiques) et comment résilier un abonnement des stores", () => {
    const publiques: Record<(typeof LANGUES)[number], RegExp> = {
      fr: /en bas des pages publiques du site/, en: /at the bottom of the public pages of the site/,
      de: /unten auf den öffentlichen Seiten der Website/, es: /al pie de las páginas públicas del sitio/, pt: /no fundo das páginas públicas do site/,
    };
    // Depuis le 03/12/2026 les CGV, ouvertes depuis l'écran d'achat de l'appli iPhone, ne nomment
    // plus les stores (règle 2.3.10 d'Apple) : elles renvoient à la gestion des abonnements du
    // store du téléphone, avec le compte qui a payé.
    const store: Record<(typeof LANGUES)[number], RegExp> = {
      fr: /gestion des abonnements du store de ton téléphone/, en: /subscription settings of your phone's store/,
      de: /Abo-Verwaltung des Stores deines Telefons/, es: /la tienda de tu teléfono/, pt: /da loja do teu telemóvel/,
    };
    for (const lg of LANGUES) {
      assert.match(cgv5(lg), publiques[lg], `[A90] ${lg} : les CGV ne situent pas le lien sur les pages publiques`);
      assert.match(cgv5(lg), store[lg], `[A91] ${lg} : les CGV ne disent pas où résilier un abonnement pris dans l'appli`);
    }
  });

  await t("un abonné des stores voit où résilier ; le récapitulatif dit « Retour », pas « Annuler »", () => {
    const ecran = readFileSync("src/components/profile/ProfileSettings.tsx", "utf8");
    const store = [...ecran.matchAll(/"resil\.store": "([^"]+)"/g)].map((m) => m[1]);
    assert.equal(store.length, 5, "[A92] la phrase des stores manque dans une langue");
    for (const s of store) assert.ok(/iPhone/.test(s) && /Play Store/.test(s), `[A93] « ${s.slice(0, 30)}… » ne dit pas où résilier`);
    const retour = [...ecran.matchAll(/"resil\.retour": "([^"]+)"/g)].map((m) => m[1]);
    assert.deepEqual(retour, ["Retour", "Back", "Zurück", "Volver", "Voltar"], "[A94] le libellé « Retour » a changé");
    const src = code("src/components/profile/ProfileSettings.tsx");
    // Fenêtre de 240 caractères (200 avant le 02/12/2026) : le paragraphe porte désormais
    // `data-hors-appli`, l'appli des stores affichant à sa place le chemin de son seul store.
    assert.match(src, /profile\?\.subscription_tier !== "free" && !profile\?\.stripe_subscription_id[^\n]*\n[\s\S]{0,240}tr\("resil\.store"\)/,
      "[A95] la phrase des stores n'est pas réservée à une formule payante sans abonnement Stripe");
    const bloc = src.slice(src.indexOf('setResil("recap")'), src.indexOf('tr("resil.store")'));
    assert.match(bloc, /tr\("resil\.retour"\)/, "[A96] le récapitulatif ne propose plus « Retour »");
  });

  await t("la fin de période se lit aussi dans les versions récentes de l'API Stripe (défaut du 14/12/2026)", () => {
    // Forme réelle d'un événement en version 2026-11-18 : plus de `current_period_end` sur l'abonnement.
    const recente = { object: "subscription", trial_end: 1797853096, items: { data: [{ current_period_end: 1797853096 }] } };
    assert.equal(finPeriodeStripe(recente), 1797853096, "[A97] la date de fin d'une ligne d'abonnement (API récente) n'est pas lue");
    assert.equal(finPeriodeStripe({ current_period_end: 1700000000, items: { data: [{ current_period_end: 1 }] } }), 1700000000, "[A98] l'ancien emplacement n'est plus lu en premier");
    assert.equal(finPeriodeStripe({ items: { data: [] } }), null, "[A99] une date est inventée là où Stripe n'en donne aucune");
    const webhook = code("src/app/api/stripe/webhook/route.ts"), resil = code("src/app/api/stripe/resiliation/route.ts");
    assert.match(webhook, /finPeriodeStripe\(sub\)/, "[A100] le webhook lit encore la fin de période à l'ancien seul emplacement");
    assert.match(resil, /finPeriodeStripe\(sub\)/, "[A101] la résiliation lit encore la fin de période à l'ancien seul emplacement");
  });

  await t("après une rétractation, le bloc de résiliation disparaît ; le bouton d'essai ne se coupe plus", () => {
    const ecran = code("src/components/profile/ProfileSettings.tsx");
    assert.match(ecran, /\{retr !== "fait" && \(\(Boolean\(profile\?\.stripe_subscription_id\)/, "[A102] le bloc « Résilier » reste affiché après une rétractation");
    const tarifs = code("src/app/pricing/page.tsx");
    assert.match(tarifs, /"mt-8 w-full !whitespace-normal/, "[A103] le bouton d'essai de la page Tarifs interdit encore le retour à la ligne");
  });

  await t("les e-mails d'abonnement portent l'habillage Pacevo (logo, bouton), pas du HTML nu", () => {
    const lien = "https://pacevo.fr/dashboard/profile?onglet=abonnement";
    const m = mailResil({ lang: "fr", formule: "premium", recueLe: new Date("2026-12-14T11:40:00Z"), finAcces: "2026-12-21", lien } as Parameters<typeof mailResil>[0]);
    assert.match(m.html, /\/icon\.png" width="40"/, "[A104] l'e-mail de résiliation n'a plus le logo Pacevo");
    assert.match(m.html, />Gérer mon abonnement<\/a>/, "[A105] le lien de l'onglet Abonnement n'est pas un bouton");
    assert.ok(!/<p[^>]*>[^<]*https:\/\/pacevo\.fr\/dashboard/.test(m.html), "[A106] l'adresse brute reste écrite dans un paragraphe");
    assert.match(m.texte, /https:\/\/pacevo\.fr\/dashboard\/profile\?onglet=abonnement/, "[A107] la version texte a perdu le lien");
  });

  await t("une facture en API récente livre encore son abonnement et ses frais (relecture PR 198)", () => {
    // Forme réelle d'un `invoice.paid` en 2026-11-18 : ni `subscription` ni `charge`.
    const recente = { object: "invoice", id: "in_x", subscription: null, charge: null, parent: { subscription_details: { subscription: "sub_123" } } };
    assert.equal(abonnementDeFacture(recente), "sub_123", "[A108] l'abonnement d'une facture récente n'est pas lu : l'échec de paiement passe en silence");
    assert.equal(abonnementDeFacture({ subscription: "sub_ancien" }), "sub_ancien", "[A109] l'ancien emplacement n'est plus lu");
    assert.equal(abonnementDeFacture({ subscription: { id: "sub_obj" } }), "sub_obj", "[A110] un abonnement développé (objet) n'est pas lu");
    assert.equal(abonnementDeFacture({ parent: null }), null, "[A111] un abonnement est inventé pour une facture qui n'en a pas");
    const webhook = code("src/app/api/stripe/webhook/route.ts");
    assert.match(webhook, /const subId = abonnementDeFacture\(event\.data\.object\)/, "[A112] l'échec de paiement lit encore invoice.subscription seul");
    assert.match(webhook, /const frais = await fraisDeFacture\(event\.data\.object, stripe\)/, "[A113] les frais d'une facture ne passent plus par fraisDeFacture (relecture en API récente)");
  });

  await t("rappel de reconduction et accusé de rétractation gardent leurs mentions dans l'habillage", () => {
    const lien = "https://pacevo.fr/dashboard/profile?onglet=abonnement";
    const r = mailRecond({ lang: "fr", formule: "premium", echeance: "2027-12-21", montantCentimes: 11990, lien } as Parameters<typeof mailRecond>[0]);
    assert.match(r.html, /font-size:13px[^>]*>Ce message t&#39;est envoyé en application de l&#39;article L215-1 du code/, "[A114] la mention de l'article L215-1 n'est plus en note sous le filet");
    assert.match(r.html, />Gérer mon abonnement<\/a>/, "[A115] le rappel de reconduction n'a plus de bouton vers l'abonnement");
    const a = mailRetract({ lang: "fr", nom: "A <b>", formule: "premium", recueLe: new Date("2026-12-14T11:40:00Z"), souscritLe: null, email: "a@b.fr", rembourseCentimes: 0 } as Parameters<typeof mailRetract>[0]);
    assert.match(a.html, /Garde cet e-mail/, "[A116] l'accusé de rétractation a perdu la phrase qui en fait une preuve");
    assert.ok(!a.html.includes("A <b>") && a.html.includes("A &lt;b&gt;"), "[A117] le nom de l'abonné n'est plus échappé dans l'accusé");
  });

  await t("compta : un Stripe en panne n'empêche pas l'encaissement et la panne est journalisée", async () => {
    const enPanne = {
      invoices: { retrieve: async () => { throw new Error("Stripe indisponible"); } },
      charges: { retrieve: async () => { throw new Error("jamais appelé"); } },
    };
    const facture = { id: "in_1", charge: null, amount_paid: 1499, currency: "eur", number: "F-1", status_transitions: { paid_at: 1797000000 }, created: 1797000000 };
    const r = await fraisDeFacture(facture, enPanne);
    assert.deepEqual(r, { cents: null, erreur: "Stripe indisponible" }, "[A118] une panne de Stripe lève une exception ou se tait");
    const conv = ecrituresDeLEvenement({ id: "evt_1", type: "invoice.paid", data: { object: facture as unknown as Record<string, unknown> } }, r.cents);
    assert.ok(!conv.ignore && conv.ecritures.length > 0, "[A119] l'encaissement n'est plus écrit quand les frais manquent");
    assert.match(String(conv.ecritures[0].note), /à saisir à la main/, "[A120] l'écriture ne dit pas que les frais sont à saisir à la main");
    // API récente : `charge` absent de l'événement, retrouvé en relisant la facture.
    const sain = {
      invoices: { retrieve: async () => ({ id: "in_1", charge: "ch_1" }) },
      charges: { retrieve: async () => ({ balance_transaction: { fee: 47 } }) },
    };
    assert.deepEqual(await fraisDeFacture({ id: "in_1", charge: null }, sain), { cents: 47, erreur: null }, "[A121] les frais d'une facture en API récente ne sont pas retrouvés");
    const webhook = code("src/app/api/stripe/webhook/route.ts");
    assert.match(webhook, /if \(frais\.erreur\) \{[\s\S]{0,160}journaliserEchecUneFois\(null, \{ source: "compta"[^\n]*causeStable\(frais\.erreur\.replace\(/, "[A122] l'échec de lecture des frais n'est pas journalisé dans /admin, ou sans cause stable (une ligne par facture)");
  });

  await t("e-mails : seul le deux-points qui précède le lien devient un point", () => {
    const lien = "https://pacevo.fr/dashboard/profile?onglet=abonnement";
    const m = mailResil({ lang: "fr", formule: "premium", recueLe: new Date("2026-12-14T11:40:00Z"), finAcces: "2026-12-21", lien } as Parameters<typeof mailResil>[0]);
    assert.match(m.html, /Profil → Abonnement\.<\/p>/, "[A123] « … Abonnement : lien » ne devient pas « … Abonnement. »");
    // Le cas qui distingue : un autre « : » en fin de ligne, AVANT la ligne du lien.
    const h = enHtml({ lang: "fr", objet: "o", paragraphes: ["Deux façons :\nVa sur ton profil : " + lien], lien });
    assert.match(h, /Deux façons :<br>Va sur ton profil\.<\/p>/, "[A124] un deux-points hors du lien a été remplacé, ou celui du lien ne l'a pas été");
  });

  await t("frais illisibles d'une facture payée : remontés, pas tus (relecture PR 198)", async () => {
    const sansCharge = { invoices: { retrieve: async () => ({ id: "in_1", charge: null }) }, charges: { retrieve: async () => ({}) } };
    assert.deepEqual(await fraisDeFacture({ id: "in_1", charge: null, amount_paid: 1499 }, sansCharge), { cents: null, erreur: "facture payée sans paiement lisible" }, "[A125] une facture payée sans paiement lisible passe en silence");
    assert.deepEqual(await fraisDeFacture({ id: "in_0", charge: null, amount_paid: 0 }, sansCharge), { cents: null, erreur: null }, "[A126] une facture d'essai à 0 € est signalée comme une anomalie");
    assert.deepEqual(await fraisDeFacture({ id: "in_3", charge: null, amount_paid: 1499, paid_out_of_band: true }, sansCharge), { cents: null, erreur: null }, "[A134] une facture marquée payée hors Stripe est signalée comme une anomalie");
    const btChaine = { invoices: { retrieve: async () => ({}) }, charges: { retrieve: async () => ({ balance_transaction: "txn_1" }) } };
    assert.equal((await fraisDeFacture({ id: "in_2", charge: "ch_2", amount_paid: 1499 }, btChaine)).erreur, "transaction de solde illisible (frais absents)", "[A127] une transaction de solde non développée passe en silence");
  });

  await t("alertes internes de rétractation : date par le module du temps", () => {
    for (const f of ["src/app/api/stripe/retractation/route.ts", "src/lib/billing/retractationStore.ts"]) {
      const c = code(f);
      assert.match(c, /formatInstant\(recueLe, "fr-FR", "Europe\/Paris"/, `[A128] ${f} n'écrit plus la date par formatInstant`);
      assert.ok(!/toLocaleString\(/.test(c), `[A129] ${f} formate encore une date à la main`);
    }
  });

  await t("e-mails : en-tête qui tient sans image, pied sans adresse en double", () => {
    const lien = "https://pacevo.fr/dashboard/profile?onglet=abonnement";
    const m = mailResil({ lang: "fr", formule: "premium", recueLe: new Date("2026-12-14T11:40:00Z"), finAcces: "2026-12-21", lien } as Parameters<typeof mailResil>[0]);
    assert.match(m.html, /<td width="40" height="40" bgcolor="#026e4a"[^>]*background:#026e4a[^>]*>\s*<img src="https:\/\/pacevo\.fr\/icon\.png"[^>]*alt="Pacevo"[^>]*font:700 9px\/40px/, "[A130] le logo bloqué ne laisse plus un carré vert avec son nom tenu dedans (« Pace » coupé, capture du 14/12)");
    assert.match(m.html, /color:#475569">Ton coach de course à pied et de trail/, "[A131] la devise sous le nom a disparu, ou son gris est trop clair (contraste sous 4,5:1)");
    assert.equal(m.html.split("contact@pacevo.fr").length - 1, 1, "[A132] l'adresse de contact est écrite deux fois (signature + pied)");
    assert.match(m.html, /Tu reçois cet e-mail parce que tu as souscrit un abonnement Pacevo\./, "[A133] le pied ne dit plus pourquoi on reçoit l'e-mail");
  });

  await t("mentions légales : le statut bilingue ne s'affiche que dans la langue de la page (audit du 18/12)", () => {
    const env = { EDITEUR_STATUT: `Entrepreneur individuel (EI) — SIREN ${SIREN_OK} / Sole trader (EI) — SIREN ${SIREN_OK}` };
    assert.equal(statutEditeurPourLangue("fr", env), `Entrepreneur individuel (EI) — SIREN ${SIREN_OK}`, "[A134] la page française affiche aussi la moitié anglaise du statut");
    assert.equal(statutEditeurPourLangue("de", env), `Sole trader (EI) — SIREN ${SIREN_OK}`, "[A135] les autres langues n'ont pas la moitié anglaise");
    assert.equal(statutEditeurPourLangue("fr", { EDITEUR_STATUT: `EI, SIREN ${SIREN_OK}` }), `EI, SIREN ${SIREN_OK}`, "[A136] un statut sans « / » est coupé");
    assert.equal(sirenEditeur(env), "123456782", "[A137] la vente ne lit plus le SIREN du statut bilingue");
    const legal = readFileSync("src/app/legalI18n.ts", "utf8");
    assert.equal((legal.match(/statutEditeurPourLangue\("(fr|en|de|es|pt)"\)/g) ?? []).length, 5, "[A138] une des cinq pages légales n'affiche pas le statut dans sa langue");
    assert.doesNotMatch(legal, /statutEditeur\(\)/, "[A139] une page légale affiche encore le statut entier");
  });

  // ── AVANT LE PREMIER CLIENT (audit du 18/12/2026) ─────────────────────────────────
  const BASE_CONF = {
    formule: "premium", periode: "an" as const, prixCentimes: 9990, remisePct: null, souscritLe: new Date("2027-01-04T10:00:00Z"),
    finEssai: null, prochaineEcheance: "2028-01-04", statut: "Entrepreneur individuel (EI) — SIREN 133 644 112",
    mediateur: { nom: "Médiateur Exemple", site: "https://mediateur.example.fr" },
    lien: "https://pacevo.fr/dashboard/profile?onglet=abonnement", lienConditions: "https://pacevo.fr/terms",
  };

  await t("la confirmation du contrat dit tout ce que L221-13 exige, dans les cinq langues", () => {
    const fr = emailConfirmationAbonnement({ ...BASE_CONF, lang: "fr" });
    assert.match(fr.texte, /abonnement Premium, 99,90\s€ chaque année, toutes taxes comprises/, "[A140] le contrat ne dit pas la formule, le prix TTC et le rythme");
    assert.match(fr.texte, /TVA non applicable, article 293 B du code général des impôts/, "[A141] la mention de franchise de TVA manque");
    assert.match(fr.texte, /renoncer au contrat pendant 14 jours/, "[A142] le droit de rétractation n'est pas rappelé");
    assert.match(fr.texte, /tu paies seulement la part du service déjà fournie/, "[A143] le coût d'une rétractation après accès immédiat n'est pas dit");
    assert.match(fr.texte, /garantie légale de conformité/, "[A144] la garantie légale n'est pas rappelée");
    assert.match(fr.texte, /Médiateur Exemple — https:\/\/mediateur\.example\.fr/, "[A145] le médiateur n'est pas nommé");
    assert.match(fr.texte, /SIREN 133 644 112, 28 avenue Pasteur, 59130 Lambersart, France/, "[A146] le vendeur n'est pas identifié");
    assert.match(fr.texte, /https:\/\/pacevo\.fr\/terms/, "[A147] les conditions acceptées ne sont pas jointes par un lien");
    assert.match(fr.texte, /prochaine échéance le 4 janvier 2028/, "[A148] la prochaine échéance n'est pas datée");
    const essai = emailConfirmationAbonnement({ ...BASE_CONF, lang: "fr", finEssai: "2027-01-08", prochaineEcheance: null });
    assert.match(essai.texte, /Premier prélèvement le 8 janvier 2027/, "[A149] pendant un essai, la date du premier prélèvement n'est pas dite");
    assert.match(emailConfirmationAbonnement({ ...BASE_CONF, lang: "fr", remisePct: 30 }).texte, /remise de 30 %/, "[A150] une remise appliquée n'est pas dite");
    for (const lang of LANGUES) {
      const m = emailConfirmationAbonnement({ ...BASE_CONF, lang });
      assert.match(m.texte, /293 B/, `[A151] ${lang} : la mention de TVA manque`);
      const avecAdresse = emailConfirmationAbonnement({ ...BASE_CONF, lang, mediateur: { ...BASE_CONF.mediateur, adresse: "5 rue de l'Exemple 12000 Rodez" } });
      assert.ok(avecAdresse.texte.includes("Médiateur Exemple, 5 rue de l'Exemple 12000 Rodez — https://mediateur.example.fr"), `[A151b] ${lang} : l'adresse du médiateur manque`);
      assert.match(m.texte, /L221-13/, `[A152] ${lang} : l'article de loi manque`);
      if (lang !== "fr") assert.notEqual(m.objet, fr.objet, `[A153] ${lang} : l'e-mail n'est pas traduit`);
    }
  });

  await t("la confirmation part une fois par abonnement, trace AVANT l'envoi, échec réessayé", async () => {
    const sauve = { ...process.env };
    const vraiFetch = globalThis.fetch;
    let resend = 0, refuse = false, statutRefus = 429;
    globalThis.fetch = (async (u: unknown) => {
      if (String(u).includes("api.resend.com")) { resend++; return refuse ? new Response("refus", { status: statutRefus }) : new Response(JSON.stringify({ id: "e1" }), { status: 200 }); }
      return new Response("[]", { status: 200 });
    }) as typeof fetch;
    Object.assign(process.env, { RESEND_API_KEY: "re_test_factice", NEXT_PUBLIC_SUPABASE_URL: "https://faux.supabase.co", SUPABASE_SERVICE_ROLE_KEY: "cle-factice" });
    const NOUVEL = { userId: "u1", abonnement: "sub_9", formule: "premium", periode: "an" as const, prixCentimes: 9990, remisePct: null, souscritLe: new Date("2027-01-04T10:00:00Z"), finEssai: null, prochaineEcheance: "2028-01-04" };
    try {
      const normal = scenario();
      const r1 = await confirmerAbonnement(normal.client, NOUVEL);
      assert.deepEqual([r1.envoye, resend], [true, 1], "[A154] la confirmation d'abonnement n'est pas partie, une fois");
      const trace = normal.ops.find((o) => o.table === "notifications" && o.action === "insert")?.valeur as { type?: string; data?: { abonnement?: string } } | undefined;
      assert.deepEqual([trace?.type, trace?.data?.abonnement], [TYPE_ABONNEMENT_CONFIRME, "sub_9"], "[A155] aucune trace de la confirmation n'est posée");
      resend = 0;
      const r2 = await confirmerAbonnement(scenario({ deja: true }).client, NOUVEL);
      assert.deepEqual([r2.deja, resend], [true, 0], "[A156] la confirmation repart quand Stripe réémet");
      resend = 0; refuse = true;
      const panne = scenario();
      const r3 = await confirmerAbonnement(panne.client, NOUVEL);
      assert.deepEqual([r3.envoye, r3.reessayer], [false, true], "[A157] une confirmation refusée par Resend n'est pas réessayée");
      assert.ok(panne.ops.some((o) => o.table === "notifications" && o.action === "delete"), "[A158] le verrou reste posé : la confirmation ne repartira jamais");
      // Un refus DÉFINITIF (adresse invalide : 422) ne fait pas réémettre Stripe pendant des jours.
      statutRefus = 422;
      const refusDefinitif = scenario();
      const r4 = await confirmerAbonnement(refusDefinitif.client, NOUVEL);
      assert.deepEqual([r4.envoye, r4.reessayer ?? false], [false, false], "[A167] un refus définitif de Resend fait réémettre Stripe (endpoint désactivé au bout)");
      assert.ok(refusDefinitif.ops.some((o) => o.table === "error_logs" && /à envoyer à la main/.test(JSON.stringify(o.valeur ?? ""))), "[A168] un refus définitif n'est pas signalé comme à envoyer à la main");
    } finally {
      globalThis.fetch = vraiFetch;
      for (const k of Object.keys(process.env)) if (!(k in sauve)) delete process.env[k];
      Object.assign(process.env, sauve);
    }
  });

  await t("le webhook confirme le contrat à la création de l'abonnement, et fait réémettre en cas d'échec", () => {
    const src = code("src/app/api/stripe/webhook/route.ts");
    assert.match(src, /if \(naissanceDuContrat\(event\.type, sub\.status, \(event\.data as \{ previous_attributes\?: Record<string, unknown> \}\)\.previous_attributes\)\) \{/, "[A159] le webhook n'envoie pas la confirmation à la naissance du contrat");
    assert.equal(naissanceDuContrat("customer.subscription.created", "active", undefined), true, "[A169] un abonnement créé actif n'est pas confirmé");
    assert.equal(naissanceDuContrat("customer.subscription.created", "incomplete", undefined), false, "[A170] un abonnement encore impayé est confirmé");
    assert.equal(naissanceDuContrat("customer.subscription.updated", "active", { status: "incomplete" }), true, "[A171] un paiement SEPA validé plus tard ne confirme jamais le contrat");
    assert.equal(naissanceDuContrat("customer.subscription.updated", "active", { cancel_at_period_end: false }), false, "[A172] chaque mise à jour renvoie une confirmation");
    assert.match(src, /const issue = await confirmerAbonnement\(admin, \{[\s\S]*?\}\);\s*if \(issue\.reessayer\) echecs\.push\(`confirmation d'abonnement/, "[A160] une confirmation non envoyée ne fait pas réémettre l'événement");
  });

  await t("conditions, mentions et tarifs : garanties, tribunal, téléphone de l'hébergeur, TTC et TVA (audit du 18/12)", () => {
    for (const lg of LANGUES) {
      const terms = JSON.stringify(LEGAL[lg].terms);
      assert.match(terms, /L224-25-12/, `[A161] ${lg} : la garantie légale de conformité n'est pas détaillée`);
      assert.match(terms, /R631-3/, `[A162] ${lg} : le tribunal compétent n'est pas dit`);
      assert.ok(JSON.stringify(LEGAL[lg]).includes(HEBERGEUR_APP.telephone), `[A163] ${lg} : le téléphone de l'hébergeur manque aux mentions`);
      assert.match(LANDING[lg].pricing.taxes, /293 B/, `[A164] ${lg} : la page tarifs ne dit pas « TVA non applicable »`);
    }
    assert.match(HEBERGEUR_APP.telephone, /^\+1 \d{3} \d{3} \d{4}$/, "[A165] le téléphone de l'hébergeur est vide ou mal formé");
    assert.match(code("src/app/pricing/page.tsx"), /\{P\.taxes\}/, "[A166] la page tarifs n'affiche pas la mention TTC et TVA");
  });

  // ── 21/12/2026 : résilier sans chercher ─────────────────────────────────────────────
  await t("la résiliation se trouve sans chercher : raccourci, adresse directe, pied du tableau de bord, liens des stores", () => {
    const src = code("src/components/profile/ProfileSettings.tsx");
    assert.equal((src.match(/id="resilier"/g) ?? []).length, 2, "[A175] un des deux blocs de résiliation a perdu son ancre");
    assert.match(src, /if \(o === "resilier"\) \{\s*setTab\("subscription"\);\s*vaResilier\.current = true;/, "[A176] `?onglet=resilier` n'ouvre plus l'onglet Abonnement");
    assert.match(src, /\{peutResilier && \(\s*<button[\s\S]{0,120}onClick=\{allerAResilier\}/, "[A177] la carte de l'abonnement n'a plus le raccourci « Résilier »");
    // 22/12/2026 : le texte seul faisait 16 px de haut, difficile à toucher au doigt.
    assert.match(src, /onClick=\{allerAResilier\}\s*className="[^"]*\bmin-h-11\b[^"]*"/, "[A191] le raccourci « Résilier » a perdu sa zone à toucher de 44 px");
    assert.match(src, /if \(resilWeb\) setResil\("recap"\);/, "[A178] le raccourci n'ouvre plus le récapitulatif d'un abonnement web");
    assert.match(src, /const resilWeb = retr !== "fait" && /, "[A179] le raccourci ouvre une résiliation après une rétractation");
    // Le bloc de résiliation passe AVANT la rétractation et la gestion : plus de défilement.
    assert.ok(src.indexOf('tr("resil.title")') < src.indexOf('tr("retr.title")'), "[A180] la résiliation est redescendue sous la rétractation");
    assert.match(src, /href=\{GESTION_ABONNEMENTS\.ios\}/, "[A181] le site ne donne plus le lien Apple");
    assert.match(src, /href=\{GESTION_ABONNEMENTS\.android\}/, "[A182] le site ne donne plus le lien Google Play");
    for (const cle of ["resil.raccourci", "resil.apple", "resil.google"]) {
      assert.equal([...src.matchAll(new RegExp(`"${cle.replace(".", "\\.")}": "`, "g"))].length, 5, `[A183] « ${cle} » manque dans une langue`);
    }
    assert.match(code("src/components/layout/MedicalDisclaimer.tsx"), /href="\/dashboard\/profile\?onglet=resilier"[^>]*>\{resilier\}<\/a>/, "[A184] le pied du tableau de bord n'a plus le lien de résiliation");
  });

  // ── 22/12/2026 : l'onglet Abonnement dit la formule RÉELLE ─────────────────────────
  await t("l'onglet Abonnement montre la vraie formule et le contenu de /pricing, plus le tableau « Gratuit / Pro »", () => {
    const src = code("src/components/profile/ProfileSettings.tsx");
    assert.ok(!/"feat\.(dash|journal|plans3|ghost|shop|leagues)"/.test(src), "[A185] l'ancien tableau Gratuit / Pro (Journal NLP, Shopping Hub…) est revenu");
    assert.ok(!/"sub\.pro":/.test(src), "[A186] le libellé « Pro », palier qui n'existe plus, est revenu");
    assert.match(src, /const etatFormule = accesDe\(/, "[A187] la formule affichée ne vient plus de `accesDe`");
    assert.match(src, /\(LANDING\[lang as Lang\] \?\? LANDING\.fr\)\.pricing\.plans/, "[A188] le contenu de la formule ne vient plus de la carte de /pricing");
    assert.match(src, /etatFormule === "gratuit" \? cartesFormules\[0\]\s*: cartePremium;/, "[A189] l'essai ne montre plus la carte Premium");
    assert.match(src, /etatFormule === "essai" \? f\.replace\([^\n]*PLAFOND_JOUR\.premium[^\n]*String\(PLAFOND_JOUR\.essai\)\) : f/, "[A189] l'essai annonce les échanges de Premium, pas les siens");
    assert.match(src, /<span>\{ligneFormule\(f\)\}<\/span>/, "[A189] le nombre d'échanges de l'essai n'est plus appliqué à l'écran");
    assert.match(src, /tr\("sub\.plan", \{ tier: formuleAffichee\.name \}\)/, "[A190] le titre affiche encore le nom brut de `subscription_tier`");
  });

  console.log(`vente-conformite : ${ok} réussi(s), ${ko} échec(s)`);
  if (ko) process.exit(1);
}
main().catch((e) => { console.error(e); process.exit(1); });
