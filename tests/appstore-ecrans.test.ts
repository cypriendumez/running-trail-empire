/**
 * CE QU'UN EXAMINATEUR D'APPLE VOIT DANS L'APPLI (17/12/2026).
 *
 * Relecture des écrans de l'appli iPhone avant soumission, souvent par un examinateur anglophone.
 * Chaque bloc fige un défaut constaté :
 *   1. la page des formules montrait l'en-tête et le pied du SITE (« Log in » / « Sign up » à un
 *      connecté), les prix du site au premier rendu, « jusqu'à 4 mois offerts » (calculé sur les
 *      prix du site), « Créer mon compte » à un connecté, « 7 jours d'essai » à un essai fini, et
 *      « … » sans fin quand le store ne rendait aucun prix ;
 *   2. « Restaurer mes achats » disait « Achats restaurés » sans rien vérifier ; un changement de
 *      compte rappelait `configure` au lieu de `logIn` ;
 *   3. « DELETE to confirm » sans verbe ; aucune confirmation après la suppression ; aucune entrée
 *      « Supprimer mon compte » dans le menu Plus ;
 *   4. aucune adresse de contact dans les Réglages ;
 *   5. les liens des e-mails s'ouvrent dans le navigateur, et rien ne disait de revenir dans l'appli ;
 *   6. le CAPTCHA disait « recharge la page » et « désactive ton bloqueur de pub » dans l'appli ;
 *   7. un compte neuf gardait `preferred_language = 'fr'` : tableau de bord en français pour un anglophone.
 *
 *   npx tsx tests/appstore-ecrans.test.ts
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { load } from "cheerio";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime";
import { toast } from "sonner";
import PricingPage from "../src/app/pricing/page";
import { LanguageProvider } from "../src/lib/i18n/LanguageProvider";
import { T } from "../src/lib/i18n/translations";
import { LANGS } from "../src/lib/i18n/base";
import { LANDING } from "../src/components/landing/landingI18n";
import { CHROME } from "../src/components/layout/chromeI18n";
import { PRIX_AFFICHES, euros, MOIS_OFFERTS_MAX } from "../src/lib/billing/prix";
import { JOURS_ESSAI } from "../src/lib/billing/access";
import { ACHAT_NATIF } from "../src/lib/natif/achatI18n";
import { carteGratuite, chargerPrixStore } from "../src/lib/natif/ecranFormules";
import { restaurerAchats, prixDansLAppli, aUnDroitActif } from "../src/lib/natif/achat";
import { AUTH } from "../src/components/auth/authI18n";
import { jetonPourEnvoi, messageCaptcha, exigerCaptchaAppli, type TurnstileRef } from "../src/components/auth/Turnstile";
import { motSuppression } from "../src/lib/i18n/motSuppression";
import { EDITEUR } from "../src/lib/brand/editeur";
import { ecrireLangueInscription } from "../src/lib/i18n/langueInscription";

let passed = 0; const fails: string[] = [];
async function test(nom: string, fn: () => void | Promise<void>) {
  try { await fn(); passed++; console.log("  ✓ " + nom); }
  catch (e) { fails.push(`${nom} — ${(e as Error).message}`); console.log("  ✗ " + nom + "\n      " + (e as Error).message); }
}
/** Le source sans ses commentaires, sans couper les « :// » des adresses. */
const codeNu = (p: string) => readFileSync(p, "utf8").replace(/\/\*[\s\S]*?\*\//g, "")
  .split("\n").map((l) => l.replace(/(^|[^:"'`])\/\/.*$/, "$1")).join("\n");
const LANGUES = LANGS.map((l) => l.code);

/** L'appli des stores, simulée : le pont Capacitor et la signature d'agent utilisateur. */
function dansLAppli(plugins: Record<string, unknown> = {}): () => void {
  const g = globalThis as unknown as { window?: unknown; navigator?: unknown };
  const avantW = g.window;
  const avantN = Object.getOwnPropertyDescriptor(globalThis, "navigator");
  g.window = { Capacitor: { isNativePlatform: () => true, getPlatform: () => "ios", Plugins: plugins } };
  Object.defineProperty(globalThis, "navigator", { value: { userAgent: "Mozilla/5.0 (iPhone) PacevoApp" }, configurable: true, writable: true });
  return () => {
    g.window = avantW;
    if (avantN) Object.defineProperty(globalThis, "navigator", avantN); else delete g.navigator;
  };
}

/** La page des formules au PREMIER rendu (serveur), puis ce que la feuille de style en montre. */
function premierRendu(lang: "en" | "fr") {
  const routeur = { push() {}, replace() {}, refresh() {}, back() {}, forward() {}, prefetch() {} };
  return renderToStaticMarkup(h(AppRouterContext.Provider, { value: routeur as never },
    h(LanguageProvider, { initialLang: lang, dict: T[lang], children: h(PricingPage) })));
}
/** `html[data-appli] [data-hors-appli]` et `html:not([data-appli]) [data-seul-appli]` (globals.css). */
function vu(html: string, appli: boolean): string {
  const $ = load(html);
  $(appli ? "[data-hors-appli]" : "[data-seul-appli]").remove();
  return $.html();
}

async function main() {
  console.log("\n1. LA PAGE DES FORMULES DANS L'APPLI");

  await test("la feuille de style masque, AVANT le JavaScript, ce qui n'est pas pour l'appli, et l'inverse", () => {
    const css = readFileSync("src/app/globals.css", "utf8");
    assert.match(css, /^html\[data-appli\] \[data-hors-appli\] \{ display: none !important; \}$/m);
    assert.match(css, /^html:not\(\[data-appli\]\) \[data-seul-appli\] \{ display: none !important; \}$/m, "rien ne masque sur le site ce qui n'est que pour l'appli");
    assert.match(codeNu("src/app/layout.tsx"), /data-appli=\{appli \? "" : undefined\}/, "le serveur ne pose plus `data-appli`");
  });

  const html = premierRendu("en");
  const appli = vu(html, true), site = vu(html, false);
  const P = LANDING.en.pricing, N = ACHAT_NATIF.en;
  const prixSite = (["premium"] as const).flatMap((f) => [
    euros(PRIX_AFFICHES[f].mois, "en"), euros(PRIX_AFFICHES[f].an, "en"), euros(Math.round(PRIX_AFFICHES[f].an / 12), "en"),
  ]);

  await test("premier rendu, dans l'appli : ni prix du site, ni « /month », ni « up to N months free »", () => {
    for (const prix of prixSite) assert.ok(!appli.includes(prix), `prix du site « ${prix} » visible dans l'appli avant le JavaScript`);
    assert.ok(!appli.includes(P.parMois), `« ${P.parMois} » visible dans l'appli`);
    assert.ok(!appli.includes(P.economie.replace("{n}", String(MOIS_OFFERTS_MAX))), "« jusqu'à N mois offerts » (prix du site) visible dans l'appli");
    // Témoin : sur le site, tout y est.
    for (const prix of [euros(PRIX_AFFICHES.premium.mois, "en")]) assert.ok(site.includes(prix), `témoin : le site n'affiche plus ${prix}`);
    assert.ok(site.includes(P.parMois) && site.includes(P.economie.replace("{n}", String(MOIS_OFFERTS_MAX))), "témoin : le site n'affiche plus « /mois » ni l'économie");
  });

  await test("dans l'appli : ni l'en-tête ni le pied du site, un lien de retour vers le tableau de bord", () => {
    const $a = load(appli), $s = load(site);
    assert.equal($a("header").length, 0, "l'en-tête du site (Programs, Blog, Log in, Sign up) est dans l'appli");
    assert.equal($a("footer").length, 0, "le pied de page du site est dans l'appli");
    assert.ok(!appli.includes(`>${CHROME.en.nav.blog}<`), "le lien « Blog » du site est dans l'appli");
    const retour = $a('a[href="/dashboard"]');
    assert.ok(retour.length === 1 && retour.text().includes(N.retour), "pas de lien « Back to dashboard » dans l'appli");
    assert.ok($s("header").length === 1 && $s("footer").length === 1, "témoin : le site a perdu son en-tête ou son pied");
    assert.ok(!site.includes(N.retour), "le lien de retour de l'appli s'affiche sur le site");
  });

  await test("premier rendu, dans l'appli : pas de « Create my account » ni d'essai de 7 jours tant qu'on ne sait pas qui regarde", () => {
    const gratuit = P.plans.find((p) => p.cle === "gratuit")!;
    assert.ok(!appli.includes(`>${gratuit.cta}<`), "« Créer mon compte » visible dans l'appli avant de savoir si la personne est connectée");
    assert.ok(!appli.includes(P.essai.replace("{n}", String(JOURS_ESSAI))), "la ligne d'essai est visible dans l'appli avant de savoir qui regarde");
    assert.ok(site.includes(`>${gratuit.cta}<`) && site.includes(P.essai.replace("{n}", String(JOURS_ESSAI))), "témoin : le site a perdu le bouton gratuit ou la ligne d'essai");
  });

  await test("carte Gratuit : « Créer mon compte » au seul visiteur sans compte ; « formule actuelle » ou rien pour un compte", () => {
    assert.equal(carteGratuite(null), "inconnu");
    assert.equal(carteGratuite({ connecte: false, jours: 7, vente: true, abonnement: null }), "creer");
    assert.equal(carteGratuite({ connecte: true, jours: 0, vente: true, abonnement: null }), "actuelle");
    assert.equal(carteGratuite({ connecte: true, jours: 3, vente: true, abonnement: null }), "rien", "un compte en essai lirait « formule actuelle » sur le gratuit");
    assert.equal(carteGratuite({ connecte: true, jours: 0, vente: true, abonnement: "autre" }), "rien", "un abonné lirait « formule actuelle » sur le gratuit");
    const page = codeNu("src/app/pricing/page.tsx");
    assert.match(page, /const gratuit = plan\.cle === "gratuit" \? carteGratuite\(essai\) : null;/);
    assert.match(page, /\) : gratuit === "actuelle" \|\| gratuit === "rien" \? \(\s*gratuit === "actuelle" \? \(\s*<p [^>]*>\{N\.formuleActuelle\}<\/p>\s*\) : null/, "un compte connecté voit encore « Créer mon compte »");
    assert.match(page, /<button data-hors-appli=\{gratuit === "inconnu" \? "" : undefined\}/);
  });

  await test("dans l'appli, ni ligne d'essai « sans carte bancaire », ni bouton d'achat sans son prix", () => {
    const page = codeNu("src/app/pricing/page.tsx");
    assert.match(page, /<p data-hors-appli className="[^"]*">\{P\.essai\.replace/, "la ligne d'essai de l'inscription s'affiche dans l'appli");
    assert.match(page, /const achatSansPrix = natif && plan\.cle !== "gratuit" && !prixDuStore;/);
    assert.match(page, /disabled=\{loading !== null \|\| restauration \|\| achatSansPrix \|\| /, "dans l'appli, « S'abonner » reste actif sur une carte sans prix");
  });

  await test("prix du store : connexion demandée sans compte, message et « Réessayer » sans prix, jamais d'attente sans fin", async () => {
    assert.deepEqual(await chargerPrixStore(async () => null, async () => ({ a: "1" }), 50), { etat: "deconnecte", prix: {} });
    assert.deepEqual(await chargerPrixStore(async () => "u", async () => ({}), 50), { etat: "vide", prix: {} });
    assert.deepEqual(await chargerPrixStore(async () => "u", async () => { throw new Error("store"); }, 50), { etat: "vide", prix: {} });
    const debut = Date.now();
    // La garde a SA minuterie : sans elle, une attente sans fin viderait la boucle et le test finirait « vert ».
    const muet = await Promise.race([
      chargerPrixStore(async () => "u", () => new Promise(() => {}), 60),
      new Promise<{ etat: string }>((ok) => setTimeout(() => ok({ etat: "pendu" }), 1500)),
    ]);
    assert.equal(muet.etat, "vide", "un store qui ne répond pas laisse l'attente ouverte");
    assert.ok(Date.now() - debut < 2000, "l'attente des prix n'est pas bornée");
    assert.deepEqual(await chargerPrixStore(async () => "u", async () => ({ "pacevo.premium.mois": "9,99 €" }), 50), { etat: "pret", prix: { "pacevo.premium.mois": "9,99 €" } });
    const page = codeNu("src/app/pricing/page.tsx");
    assert.ok(!page.includes('"…"'), "le « … » sans fin est revenu à la place du prix");
    assert.match(page, /\{etatPrix === "vide" && !fermeeAppli && \(\s*<p data-seul-appli[^>]*>\s*\{N\.prixIndispo\}\{" "\}\s*<button type="button" onClick=\{\(\) => void chargerPrix\(\)\}[^>]*>\{N\.reessayer\}<\/button>/, "sans prix du store : pas de message ni de « Réessayer »");
    assert.match(page, /\{etatPrix === "deconnecte" && !fermeeAppli && \(\s*<p data-seul-appli[^>]*>\s*\{N\.prixConnexion\}\{" "\}\s*<Link href="\/login\?next=\/pricing"/, "non connecté dans l'appli : pas de lien de connexion");
    assert.match(page, /chargerPrixStore\(idUtilisateur, prixDansLAppli, DELAI_PRIX_MS\)/);
    for (const l of LANGUES) {
      const n = ACHAT_NATIF[l];
      for (const k of ["retour", "prixIndispo", "reessayer", "prixConnexion", "seConnecter", "formuleActuelle", "rien"] as const) {
        assert.ok(n[k] && (l === "fr" || n[k] !== ACHAT_NATIF.fr[k]), `${l} : « ${k} » absent ou non traduit`);
      }
    }
  });

  console.log("\n2. RESTAURATION ET CHANGEMENT DE COMPTE (RevenueCat)");

  await test("« Achats restaurés » seulement si le store rend un droit ACTIF ; sinon « aucun achat à restaurer »", async () => {
    assert.equal(aUnDroitActif({ entitlements: { active: {} } }), false);
    assert.equal(aUnDroitActif({ entitlements: { active: { premium: { isActive: true } } } }), true);
    assert.equal(aUnDroitActif(undefined), false);
    let actifs: Record<string, unknown> = {};
    const remettre = dansLAppli({ Purchases: {
      configure: async () => {}, isConfigured: async () => ({ isConfigured: false }), logIn: async () => ({}),
      getProducts: async () => ({ products: [] }), purchaseStoreProduct: async () => ({}),
      restorePurchases: async () => ({ customerInfo: { entitlements: { active: actifs, all: {} } } }),
    } });
    const avantCle = process.env.NEXT_PUBLIC_REVENUECAT_IOS;
    process.env.NEXT_PUBLIC_REVENUECAT_IOS = "appl_factice";
    try {
      assert.equal(await restaurerAchats("u-rien"), "rien", "« Achats restaurés » annoncé à un compte qui n'a rien acheté");
      actifs = { premium: { isActive: true } };
      assert.equal(await restaurerAchats("u-rien"), "restaure");
    } finally {
      remettre();
      if (avantCle === undefined) delete process.env.NEXT_PUBLIC_REVENUECAT_IOS; else process.env.NEXT_PUBLIC_REVENUECAT_IOS = avantCle;
    }
    const page = codeNu("src/app/pricing/page.tsx");
    assert.match(page, /if \(r === "restaure"\) \{[\s\S]{0,220}?toast\.success\(N\.restaure\);[\s\S]{0,200}?else \{ noterAchat\(id\); setActivation\(true\);[^\n]*\}\s*\}\s*else if \(r === "rien"\) toast\(N\.rien\);/, "la page ne distingue plus « restauré » de « rien à restaurer »");
    for (const l of LANGUES) assert.doesNotMatch(ACHAT_NATIF[l].rien, /\b(apple|google|iphone|android|play|store)\b/i, `${l} : le message nomme une plateforme (règle 2.3.10)`);
  });

  await test("`configure` une seule fois, puis `logIn` à chaque changement de compte", async () => {
    // Ce test vient après le précédent : le module est déjà identifié (« u-rien »).
    const appels: string[] = [];
    const remettre = dansLAppli({ Purchases: {
      configure: async (o: { appUserID: string }) => { appels.push(`configure:${o.appUserID}`); },
      isConfigured: async () => ({ isConfigured: true }),
      logIn: async (o: { appUserID: string }) => { appels.push(`logIn:${o.appUserID}`); return {}; },
      getProducts: async () => ({ products: [{ identifier: "x", priceString: "1 €" }] }),
      purchaseStoreProduct: async () => ({}), restorePurchases: async () => ({}),
    } });
    process.env.NEXT_PUBLIC_REVENUECAT_IOS = "appl_factice";
    try {
      await prixDansLAppli("u-b");
      await prixDansLAppli("u-b");
      await Promise.all([prixDansLAppli("u-c"), prixDansLAppli("u-c")]);
      assert.deepEqual(appels, ["logIn:u-b", "logIn:u-c"], `appels : ${appels.join(", ")}`);
    } finally { remettre(); delete process.env.NEXT_PUBLIC_REVENUECAT_IOS; }
    const src = codeNu("src/lib/natif/achat.ts");
    assert.equal((src.match(/m\.configure\(/g) ?? []).length, 1, "`configure` est appelé à plusieurs endroits");
    assert.match(src, /if \(dejaConfigure && m\.logIn\) await m\.logIn\(\{ appUserID: userId \}\);\s*else await m\.configure\(\{ apiKey: cle, appUserID: userId \}\);/);
    assert.match(src, /const dejaConfigure = identifiePour !== null\s*\|\| \(m\.isConfigured \?/, "un module natif déjà configuré (page rechargée) serait reconfiguré");
    // L'API vient du paquet réellement installé dans l'appli (13.7.4) : la version est figée.
    assert.match(readFileSync("appli/package.json", "utf8"), /"@revenuecat\/purchases-capacitor": "13\.7\.4"/, "le paquet RevenueCat a changé de version : relire son API (logIn, isConfigured, customerInfo)");
  });

  console.log("\n3. SUPPRESSION DU COMPTE");

  await test("la consigne dit quoi faire : « Type DELETE to confirm », avec le verbe, dans les cinq langues", () => {
    const verbe: Record<string, RegExp> = { fr: /^Tape \{mot\} pour confirmer\./, en: /^Type \{mot\} to confirm\./, de: /^Gib zur Bestätigung \{mot\} ein\./, es: /^Escribe \{mot\} para confirmar\./, pt: /^Escreve \{mot\} para confirmar\./ };
    for (const l of LANGUES) assert.match((T[l] as Record<string, string>)["set.danger.confirm"], verbe[l], `${l} : la consigne n'a pas son verbe ou son mot`);
    const ecran = codeNu("src/components/settings/SettingsView.tsx");
    assert.match(ecran, /\{t\("set\.danger\.confirm"\)\.split\("\{mot\}"\)\[0\]\}<b>\{motSuppression\(lang\)\}<\/b>\{t\("set\.danger\.confirm"\)\.split\("\{mot\}"\)\[1\] \?\? ""\}/, "le mot n'est plus inséré à sa place dans la phrase");
    assert.equal(motSuppression("en"), "DELETE");
  });

  await test("après une suppression réussie, la page de connexion dit « compte supprimé »", () => {
    const ecran = codeNu("src/components/settings/SettingsView.tsx");
    assert.match(ecran, /await deconnexion\(\{ compteSupprime: true \}\);\s*(?:if \(j\.\w+AVerifier\) toast\.warning\([^;]*\);\s*)*router\.push\(j\.ok \? "\/login\?compte=supprime" : "\/login"\); \}/, "la suppression réussie ne mène plus au message de confirmation");
    const login = codeNu("src/app/(auth)/login/page.tsx");
    assert.match(login, /setAnnonce\(p\.get\("compte"\) === "supprime" \? L\.compteSupprime : p\.get\("mdp"\) === "change" \? L\.mdpChange : null\);/);
    assert.match(login, /\{annonce && \(\s*<p role="status"[^>]*>\{annonce\}<\/p>/, "la page de connexion n'affiche pas l'annonce");
    for (const l of LANGUES) assert.ok(AUTH[l].login.compteSupprime && (l === "fr" || AUTH[l].login.compteSupprime !== AUTH.fr.login.compteSupprime), `${l} : « compte supprimé » absent ou non traduit`);
  });

  await test("le menu Plus mène à la suppression du compte, et l'onglet Compte s'ouvre et l'amène à l'écran", () => {
    const barre = codeNu("src/components/layout/MobileTabBar.tsx");
    assert.match(barre, /<Link href="\/dashboard\/settings\?onglet=compte#supprimer-compte" onClick=\{\(\) => setOuvert\(false\)\}[^>]*>\s*<Trash2 [^>]*\/><span className="flex-1">\{d\.supprimer\}<\/span>/, "pas d'entrée « Supprimer mon compte » dans le menu Plus");
    const T_BARRE = readFileSync("src/components/layout/MobileTabBar.tsx", "utf8");
    for (const l of LANGUES) {
      const attendu = (T[l] as Record<string, string>)["set.danger.delete"];
      assert.ok(new RegExp(`\\n  ${l}: \\{[^\\n]*supprimer: "${attendu}"`).test(T_BARRE), `${l} : l'entrée du menu ne dit pas « ${attendu} » comme les Réglages`);
    }
    const ecran = codeNu("src/components/settings/SettingsView.tsx");
    assert.match(ecran, /const ANCRE_SUPPRESSION = "supprimer-compte";/);
    assert.match(ecran, /<div id=\{ANCRE_SUPPRESSION\} className="scroll-mt-24">/, "la zone de suppression n'a plus l'ancre visée par le menu");
    // Depuis les Réglages eux-mêmes, le lien ne remonte pas la page : l'onglet suit l'adresse.
    assert.match(ecran, /const ongletDemande = useSearchParams\(\)\?\.get\("onglet"\) \?\? null;\s*useEffect\(\(\) => \{\s*const cible = ongletDemande;[\s\S]{0,120}\}, \[ongletDemande\]\);/, "l'onglet n'est lu qu'au montage : le lien du menu n'ouvre pas « Compte » depuis les Réglages");
    assert.match(ecran, /if \(tab !== "compte" \|\| window\.location\.hash !== `#\$\{ANCRE_SUPPRESSION\}`\) return;\s*const id = requestAnimationFrame\(\(\) => document\.getElementById\(ANCRE_SUPPRESSION\)\?\.scrollIntoView\(\{ block: "center" \}\)\);/, "la zone de suppression reste hors de l'écran du téléphone");
  });

  console.log("\n4. CONTACT DANS LES RÉGLAGES");

  await test("les Réglages donnent l'adresse de contact, tirée de l'identité de l'éditeur", () => {
    const ecran = codeNu("src/components/settings/SettingsView.tsx");
    assert.match(ecran, /import \{ EDITEUR \} from "@\/lib\/brand\/editeur";/);
    assert.match(ecran, /<Card title=\{lt\("contact"\)\}>\s*<p [^>]*>\s*\{lt\("contactD"\)\}\{" "\}\s*<a href=\{`mailto:\$\{EDITEUR\.email\}`\}[^>]*>\{EDITEUR\.email\}<\/a>/, "pas de ligne « Contact » dans les Réglages");
    assert.ok(!ecran.includes(EDITEUR.email), "l'adresse est recopiée en dur au lieu de venir de l'éditeur");
    assert.equal((ecran.match(/"contact": "[^"]+", "contactD": "[^"]+:? ?[^"]*"/g) ?? []).length, 5, "le libellé du contact manque dans une langue");
  });

  console.log("\n5. LIENS REÇUS PAR E-MAIL (ouverts dans le navigateur)");

  await test("dans l'appli, l'attente du mail dit de revenir dans l'appli ; après le lien, le navigateur le rappelle", () => {
    for (const l of LANGUES) {
      const a = AUTH[l];
      for (const [nom, txt] of [["signup.verifyAppli", a.signup.verifyAppli], ["forgot.sentAppli", a.forgot.sentAppli], ["login.mdpChange", a.login.mdpChange], ["signup.confirmeAppli", a.signup.confirmeAppli]] as const) {
        assert.ok(txt && txt.length > 30 && (l === "fr" || txt !== (nom.startsWith("login") ? AUTH.fr.login.mdpChange : nom === "forgot.sentAppli" ? AUTH.fr.forgot.sentAppli : nom === "signup.verifyAppli" ? AUTH.fr.signup.verifyAppli : AUTH.fr.signup.confirmeAppli)), `${l} : ${nom} absent ou non traduit`);
      }
    }
    assert.match(codeNu("src/app/(auth)/signup/page.tsx"), /<p data-seul-appli [^>]*>\{L\.verifyAppli\}<\/p>/, "l'écran « vérifie ton e-mail » ne dit pas de revenir dans l'appli");
    assert.match(codeNu("src/app/(auth)/forgot-password/page.tsx"), /<p data-seul-appli [^>]*>\{L\.sentAppli\}<\/p>/, "« mot de passe oublié » ne dit pas de revenir dans l'appli");
    assert.match(codeNu("src/app/(auth)/reset-password/page.tsx"), /router\.push\("\/login\?mdp=change"\);/, "après un nouveau mot de passe, la page de connexion ne rappelle pas l'appli");
    assert.match(codeNu("src/app/auth/confirm/route.ts"), /return NextResponse\.redirect\(`\$\{origin\}\/onboarding\?confirme=\$\{searchParams\.get\("appli"\) === "1" \? "appli" : "1"\}`\);/, "la confirmation de l'adresse n'est plus signalée au questionnaire");
    const ob = codeNu("src/app/onboarding/page.tsx");
    // 23/12/2026 : la phrase « reviens dans l'appli » ne va plus qu'aux comptes créés dans l'appli
    // (`confirme=appli`, posé d'après la signature de l'appli à l'envoi du mail).
    assert.match(ob, /setConfirme\(c === "appli" \? "appli" : c === "1" \? "site" : null\);/);
    assert.match(codeNu("src/app/api/auth/confirmation/route.ts"), /&type=signup&next=\/onboarding\$\{depuisAppli \? "&appli=1" : ""\}`;/, "le lien d'un compte créé dans l'appli ne le dit plus : le navigateur ne rappellera pas l'appli");
    assert.match(ob, /\{confirme && \(\s*<p data-hors-appli role="status"[^>]*>\s*\{confirme === "appli" \? \(AUTH\[lang as Lang\] \?\? AUTH\.fr\)\.signup\.confirmeAppli :/, "le questionnaire ne dit pas qu'on peut revenir dans l'appli");
  });

  console.log("\n6. CAPTCHA DANS L'APPLI");

  await test("dans l'appli, ni « recharge la page » ni « bloqueur de pub » : « Réessayer », qui relance le widget", async () => {
    const interdit = /recharge|reload|neu lade|lade die seite|recarga|recarrega|bloqueur|blocker|blocker|werbeblocker|bloqueador|pacevo\.fr/i;
    for (const l of LANGUES) {
      const c = AUTH[l].captcha;
      for (const k of ["refuse", "indisponible", "delai"] as const) {
        assert.doesNotMatch(c.appli[k], interdit, `${l} : captcha.appli.${k} parle de recharger ou de bloqueur`);
        assert.ok(l === "fr" || c.appli[k] !== AUTH.fr.captcha.appli[k], `${l} : captcha.appli.${k} non traduit`);
      }
      assert.ok(c.appli.indisponible.includes(c.appli.reessayer) && c.appli.delai.includes(c.appli.reessayer), `${l} : le message ne nomme pas le bouton « ${c.appli.reessayer} »`);
      assert.match(c.indisponible, /pacevo\.fr/, `${l} : témoin, le message du site a changé`);
    }
    assert.doesNotMatch(codeNu("src/components/auth/Turnstile.tsx"), /toast\.error\(messages\.(delai|indisponible)/, "un échec du CAPTCHA affiche encore le texte du site dans l'appli");
    // Hors de l'appli : le texte du site. Dans l'appli : celui de l'appli, et le widget est prévenu.
    assert.equal(messageCaptcha(AUTH.en.captcha, "indisponible"), AUTH.en.captcha.indisponible);
    const recus: string[] = [];
    const avantErreur = toast.error;
    (toast as unknown as { error: (m: unknown) => void }).error = (m: unknown) => { recus.push(String(m)); };
    const remettre = dansLAppli();
    let echecs = 0;
    try {
      assert.equal(messageCaptcha(AUTH.en.captcha, "refuse"), AUTH.en.captcha.appli.refuse);
      assert.equal(messageCaptcha(AUTH.en.captcha, "echec"), AUTH.en.captcha.appli.delai, "l'appli conseille un autre navigateur");
      // Depuis le 22/12/2026, la case ne revient dans l'appli que si le serveur la redemande.
      exigerCaptchaAppli();
      const w = { current: { reinitialiser: () => {}, attendreJeton: async () => ({ jeton: null, bloque: true }), relancer: () => {}, estVisible: () => false,
        jetonFrais: () => null, caseAffichee: () => false, montrer: () => {}, signalerEchec: () => { echecs++; } } as TurnstileRef };
      assert.equal(await jetonPourEnvoi(w, null, AUTH.en.captcha), null);
    } finally { remettre(); (toast as unknown as { error: typeof avantErreur }).error = avantErreur; }
    assert.deepEqual(recus, [AUTH.en.captcha.appli.indisponible], "dans l'appli, l'échec dit encore « bloqueur de pub »");
    assert.equal(echecs, 1, "le widget n'est pas prévenu de l'échec : pas de « Réessayer »");
    const widget = codeNu("src/components/auth/Turnstile.tsx");
    assert.match(widget, /\{echec && \(\s*<div [^>]*>\s*<button type="button" onClick=\{reessayer\}[^>]*>\s*\{R\.reessayer\}/, "le widget n'affiche pas « Réessayer » dans l'appli");
    assert.match(widget, /const reessayer = \(\) => \{\s*setEchec\(false\);\s*toast\.dismiss\(TOAST_CAPTCHA\);\s*relance\.current = true;\s*setRelances\(\(n\) => n \+ 1\);\s*\};/, "« Réessayer » ne recrée pas le widget");
    for (const f of ["src/app/(auth)/login/page.tsx", "src/app/(auth)/signup/page.tsx", "src/app/(auth)/forgot-password/page.tsx", "src/components/settings/SettingsView.tsx"]) {
      assert.doesNotMatch(codeNu(f), /captcha\.refuse\b|\bC\.refuse\b/, `${f} : le refus du CAPTCHA contourne le texte de l'appli`);
    }
  });

  console.log("\n7. LANGUE D'UN COMPTE NEUF");

  await test("la fin du questionnaire écrit la langue du compte, sans écraser une langue déjà choisie, et lit son erreur", async () => {
    const appels: string[] = [];
    const client = (erreur: { message: string } | null) => ({
      from: (t: string) => { appels.push(`from:${t}`); return {
        update: (v: Record<string, unknown>) => { appels.push(`update:${JSON.stringify(v)}`); return {
          eq: (c: string, id: string) => { appels.push(`eq:${c}=${id}`); return {
            or: async (f: string) => { appels.push(`or:${f}`); return { error: erreur }; },
          }; },
        }; },
      }; },
    });
    assert.deepEqual(await ecrireLangueInscription(client(null) as never, "u1", "en"), { ecrite: true, error: null });
    assert.deepEqual(appels, ["from:profiles", 'update:{"preferred_language":"en"}', "eq:id=u1", "or:preferred_language.is.null,preferred_language.eq.fr"]);
    appels.length = 0;
    assert.deepEqual(await ecrireLangueInscription(client(null) as never, "u1", "fr"), { ecrite: false, error: null });
    assert.deepEqual(appels, [], "le français (défaut de la colonne) est réécrit pour rien");
    const panne = { message: "column does not exist" };
    assert.deepEqual(await ecrireLangueInscription(client(panne) as never, "u1", "de"), { ecrite: false, error: panne }, "l'erreur de l'écriture n'est pas rendue");
    const ob = codeNu("src/app/onboarding/page.tsx");
    const debut = ob.indexOf("async function handleFinish("), fin = ob.indexOf("const jourLong = ", debut);
    const corps = ob.slice(debut, fin > 0 ? fin : undefined);
    assert.match(corps, /const \{ error: eLangue \} = await ecrireLangueInscription\([^)]*, user\.id, lang\);\s*if \(eLangue\) journaliser\("langue du compte", causeSansValeur\(eLangue\)\);/, "handleFinish n'écrit pas la langue, ou ne lit pas son erreur");
  });

  console.log(`\n${passed} test(s) passé(s), ${fails.length} échec(s)`);
  if (fails.length) { for (const f of fails) console.log("  ✗ " + f); process.exit(1); }
}
main().catch((e) => { console.error(e); process.exit(1); });
