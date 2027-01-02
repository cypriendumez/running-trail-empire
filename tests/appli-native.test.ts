/**
 * L'APPLI DES STORES (iPhone, Android) — 05/11/2026.
 *
 * La coquille Capacitor (`appli/`) affiche pacevo.fr. Règles gardées ici :
 *   · dans l'appli, JAMAIS de paiement web (règle 3.1.1 d'Apple) : la page d'abonnement passe
 *     par l'achat intégré, le serveur refuse Stripe à l'appli ;
 *   · un achat store accorde l'accès au même endroit qu'un paiement Stripe
 *     (`profiles.subscription_tier`), et sa fin ne coupe pas un abonnement web en cours ;
 *   · le site n'embarque aucun paquet natif.
 *
 * Chantier App Store du 02/12/2026 (projet iPhone `appli/ios/`), règles ajoutées :
 *   · l'appli s'ouvre sur l'application, jamais sur la vitrine (ses prix web : règle 3.1.1) ;
 *   · sans réseau, une page de secours qui dit la vérité et repart seule, sans jamais rester
 *     bloquée ni clignoter (son script est REJOUÉ ici sur un faux document) ;
 *   · seuls les domaines voulus s'affichent dans l'appli (chacun reçoit le pont natif) ;
 *   · le projet iPhone : langues du site, textes des autorisations, iPhone seul, icône ;
 *   · ce qui n'a pas sa place dans l'appli (connexion Google, facturation du site) n'y est pas ;
 *   · un export (GPX, « mes données ») passe par la feuille de partage : dans la fenêtre de
 *     l'appli, un lien de téléchargement ne fait rien, et le site annonçait quand même « exporté » ;
 *   · l'écran d'achat de l'appli dit ce que le STORE fera : son bouton annonçait « Essai de
 *     N jours » (le report du paiement du site, que le store n'accorde pas), la page disait
 *     « ta carte bancaire est demandée » et les réglages affichaient les prix du site ;
 *   · la fiche du store (`appli/store/`) tient dans les limites d'Apple et reprend les
 *     identifiants de produit, les prix et la durée d'essai du code.
 *
 * Avant la soumission (17/12/2026), règles ajoutées :
 *   · le manifeste de confidentialité (`PrivacyInfo.xcprivacy`) existe, suit la section 7 de la
 *     fiche et est embarqué dans l'appli ;
 *   · le GPS ne demande que « Pendant l'utilisation » : le module demandait « Toujours » dès
 *     qu'une sortie démarrait (correctif rejoué ici sur le vrai fichier du module 1.3.2) ;
 *   · l'archive est signée de l'intérieur vers l'extérieur (cadres embarqués d'abord), dès la
 *     pull request (signature rejouée ici sur une appli factice, sur un Mac) ;
 *   · aucun lien vers Pacevo n'ouvre un nouvel onglet dans l'appli : Capacitor l'enverrait
 *     dans Safari, sans session, et une page tarifs y montrerait le paiement du site.
 *
 *   npx tsx tests/appli-native.test.ts
 */
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import vm from "node:vm";
import { estAppliNativeUA, SIGNATURE_APPLI } from "../src/lib/natif/appli";
import { cibleLien, estLienInterne } from "../src/lib/natif/liens";
import { LANGS } from "../src/lib/i18n/base";
import { AUTH } from "../src/components/auth/authI18n";
import { TB } from "../src/components/trail/trailI18n";
import { remettreFichier } from "../src/lib/natif/telecharger";
import { ACHAT_NATIF, GESTION_ABONNEMENTS } from "../src/lib/natif/achatI18n";
import { T } from "../src/lib/i18n/translations";
import { PRIX_AFFICHES } from "../src/lib/billing/prix";
import { JOURS_ESSAI } from "../src/lib/billing/access";
import { formuleDuProduit, PRODUITS_STORES } from "../src/lib/billing/stores";
import { traiterEvenementStore } from "../src/lib/billing/revenuecat";
import { abonnementEnCours } from "../src/lib/billing/abonnementEnCours";
import { POST as paiement } from "../src/app/api/stripe/checkout/route";
import { POST as portail } from "../src/app/api/stripe/portal/route";

let passed = 0; const fails: string[] = [];
async function test(nom: string, fn: () => void | Promise<void>) {
  try { await fn(); passed++; console.log("  ✓ " + nom); }
  catch (e) { fails.push(`${nom} — ${(e as Error).message}`); console.log("  ✗ " + nom + "\n      " + (e as Error).message); }
}
const sansCommentaires = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, "")
  .split("\n").map((l) => l.replace(/(^|[^:])\/\/.*$/, "$1")).join("\n");
const codeNu = (p: string) => sansCommentaires(readFileSync(p, "utf8"));
/** Comme `codeNu`, pour un fichier où `accept="image/*"` ouvrirait un faux commentaire (l'étoile est protégée : ∗). */
const codeNuJsx = (p: string) => sansCommentaires(readFileSync(p, "utf8").replace(/\/\*(?=["',])/g, "/∗"));
/** Tous les fichiers d'un dossier dont le nom passe le filtre. */
function fichiersDe(dossier: string, filtre: RegExp): string[] {
  const trouves: string[] = [];
  const parcourir = (d: string) => { for (const f of readdirSync(d)) { const p = join(d, f); if (statSync(p).isDirectory()) parcourir(p); else if (filtre.test(f)) trouves.push(p); } };
  parcourir(dossier);
  return trouves;
}

/**
 * UN FAUX NAVIGATEUR posé sur `globalThis` le temps d'un test, puis retiré : `window`, un
 * `navigator` (agent utilisateur, partage éventuel) et un `document` dont les liens cliqués
 * sont enregistrés. Sert à rejouer `remettreFichier` côté navigateur puis côté appli.
 */
type DonneesPartage = { files?: File[] };
async function dansUnNavigateur(
  o: { ua: string; share?: (d: DonneesPartage) => Promise<void>; canShare?: (d: DonneesPartage) => boolean },
  fn: (vu: { clics: { href: string; download: string }[] }) => Promise<void>,
): Promise<void> {
  const g = globalThis as Record<string, unknown>;
  const cles = ["window", "navigator", "document"] as const;
  const avant = cles.map((k) => Object.getOwnPropertyDescriptor(g, k));
  const clics: { href: string; download: string }[] = [];
  const poser = (k: string, value: unknown) => Object.defineProperty(g, k, { value, configurable: true, writable: true });
  poser("window", {});
  poser("navigator", { userAgent: o.ua, ...(o.share ? { share: o.share } : {}), ...(o.canShare ? { canShare: o.canShare } : {}) });
  poser("document", { createElement: () => { const a = { href: "", download: "", click() { clics.push({ href: a.href, download: a.download }); } }; return a; } });
  try { await fn({ clics }); }
  finally { cles.forEach((k, i) => { const d = avant[i]; if (d) Object.defineProperty(g, k, d); else delete g[k]; }); }
}

// ── La coquille et le projet iPhone ───────────────────────────────────────────
const CONF_COQUILLE = "appli/capacitor.config.ts";
const PAGE_SECOURS = "appli/www/index.html";
const IOS = "appli/ios/App";
const LANGUES = LANGS.map((l) => String(l.code)).sort();
/** Les demandes d'autorisation que l'appli peut déclencher : sans son texte, iOS FERME l'appli. */
const AUTORISATIONS = ["NSCameraUsageDescription", "NSLocationWhenInUseUsageDescription", "NSPhotoLibraryAddUsageDescription"];

/** Info.plist sans ses commentaires (ils citent les clés qu'on a retirées). */
const plist = () => readFileSync(`${IOS}/App/Info.plist`, "utf8").replace(/<!--[\s\S]*?-->/g, "");
/** La valeur d'une clé d'Info.plist : texte, booléen ou liste de textes. `undefined` = clé absente. */
function clePlist(xml: string, cle: string): string | boolean | string[] | undefined {
  const m = new RegExp(`<key>${cle}</key>\\s*(?:<string>([^<]*)</string>|<(true|false)/>|<array>([\\s\\S]*?)</array>)`).exec(xml);
  if (!m) return undefined;
  if (m[2]) return m[2] === "true";
  if (m[3] !== undefined) return [...m[3].matchAll(/<string>([^<]*)<\/string>/g)].map((x) => x[1]);
  return m[1];
}
/** Les paires « "clé" = "texte"; » d'un fichier InfoPlist.strings. */
const textesStrings = (p: string) =>
  Object.fromEntries([...readFileSync(p, "utf8").matchAll(/^"([^"]+)"\s*=\s*"((?:[^"\\]|\\.)*)";/gm)].map((m) => [m[1], m[2]]));

/** Le flux GitHub qui construit l'appli, sans ses lignes de commentaire (elles citent ce qu'il ne faut pas faire). */
const FLUX_IOS = ".github/workflows/appli-ios.yml";
const flux = () => readFileSync(FLUX_IOS, "utf8").split("\n").filter((l) => !/^\s*#/.test(l)).join("\n");
/** Ses tâches (les blocs sous `jobs:`), puis les étapes de toutes les tâches. */
const tachesDuFlux = () => (flux().split("\njobs:\n")[1] ?? "").split(/\n(?= {2}[a-z][\w-]*:\n)/);
const etapesDuFlux = () => tachesDuFlux().flatMap((t) => t.split(/\n(?= {6}- )/).slice(1));

/**
 * LA PAGE DE SECOURS, REJOUÉE HORS NAVIGATEUR. Son script tourne tel quel sur un faux document :
 * horloge et minuteries pilotées par le test, `location.replace` et `history.back` enregistrés.
 * Une `session` partagée entre deux pages imite le rechargement que provoque un échec (Capacitor
 * recharge la page de secours : son état repart de zéro, pas `sessionStorage` ni l'heure).
 */
type Session = { memoire: Map<string, string>; maintenant: number };
const nouvelleSession = (): Session => ({ memoire: new Map(), maintenant: 1_700_000_000_000 });
function pageDeSecours(o: { enLigne: boolean; langue?: string; stockage?: boolean }, session: Session = nouvelleSession()) {
  const html = readFileSync(PAGE_SECOURS, "utf8");
  const script = /<script>([\s\S]*?)<\/script>/.exec(html)?.[1];
  if (!script) throw new Error("la page de secours n'a plus de script");
  type Ecouteur = (e?: unknown) => void;
  const cible = () => {
    const ecouteurs: Record<string, Ecouteur[]> = {};
    return { ecouteurs, addEventListener: (type: string, f: Ecouteur) => { (ecouteurs[type] ??= []).push(f); } };
  };
  const elements: Record<string, { textContent: string; disabled: boolean } & ReturnType<typeof cible>> = {};
  for (const m of html.matchAll(/<[a-z0-9]+ id="([a-z]+)"/g)) elements[m[1]] = { textContent: "", disabled: false, ...cible() };
  const reseau = { enLigne: o.enLigne };
  const ouvertures: string[] = [];
  const minuteries: { f: () => void; a: number; chaque: number | null }[] = [];
  const fenetre = cible(), doc = cible(), racine = { lang: "" };
  vm.runInNewContext(script, {
    navigator: { language: o.langue ?? "fr-FR", get onLine() { return reseau.enLigne; } },
    document: { ...doc, documentElement: racine, hidden: false, getElementById: (id: string) => elements[id] ?? null },
    window: fenetre,
    location: { replace: (u: string) => { ouvertures.push(u); } },
    history: { length: 3, back: () => { ouvertures.push("history.back()"); }, go: () => { ouvertures.push("history.go()"); } },
    sessionStorage: o.stockage === false
      ? { getItem: () => { throw new Error("stockage refusé"); }, setItem: () => { throw new Error("stockage refusé"); } }
      : { getItem: (k: string) => session.memoire.get(k) ?? null, setItem: (k: string, v: string) => { session.memoire.set(k, v); } },
    Date: { now: () => session.maintenant },
    setTimeout: (f: () => void, delai: number) => { minuteries.push({ f, a: session.maintenant + delai, chaque: null }); },
    setInterval: (f: () => void, delai: number) => { minuteries.push({ f, a: session.maintenant + delai, chaque: delai }); },
  });
  return {
    ouvertures, racine, reseau,
    texte: (id: string) => elements[id].textContent,
    boutonInactif: () => elements.bouton.disabled,
    /** Fait passer `ms` millisecondes : les minuteries échues se déclenchent, dans l'ordre. */
    avancer(ms: number) {
      const fin = session.maintenant + ms;
      for (;;) {
        const m = minuteries.filter((x) => x.a <= fin).sort((x, y) => x.a - y.a)[0];
        if (!m) break;
        session.maintenant = m.a;
        if (m.chaque === null) minuteries.splice(minuteries.indexOf(m), 1); else m.a += m.chaque;
        m.f();
      }
      session.maintenant = fin;
    },
    /** Déclenche un évènement sur la fenêtre, le document ou un élément (par son id). */
    emettre(sur: string, type: string, evenement?: unknown) {
      const c = sur === "window" ? fenetre : sur === "document" ? doc : elements[sur];
      for (const f of c.ecouteurs[type] ?? []) f(evenement);
    },
  };
}

const UA_APPLI = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 PacevoApp";
const UA_SAFARI = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1";

/** Faux client : enregistre les écritures, peut refuser une écriture ou une lecture. */
function fauxAdmin(o: { profil?: Record<string, unknown> | null; refuseEcriture?: boolean; refuseLecture?: boolean } = {}) {
  const ecrits: { table: string; valeurs: Record<string, unknown>; id?: unknown }[] = [];
  const client = {
    from: (table: string) => ({
      insert: (valeurs: Record<string, unknown>) => { ecrits.push({ table, valeurs }); return Promise.resolve({ error: null }); },
      update: (valeurs: Record<string, unknown>) => ({
        eq: (_c: string, id: unknown) => {
          if (!o.refuseEcriture) ecrits.push({ table, valeurs, id });
          // La ligne rendue porte l'abonnement du site du profil, comme `select("id, stripe_subscription_id")`.
          const r = { data: o.refuseEcriture ? null : [{ id, stripe_subscription_id: o.profil?.stripe_subscription_id ?? null }], error: o.refuseEcriture ? { message: "refus" } : null };
          // Comme PostgREST : une colonne non demandée au `select` n'est pas rendue.
          const lu = (colonnes: string) => ({ ...r, data: r.data?.map((l) => (/\bstripe_subscription_id\b/.test(colonnes) ? l : { id: l.id })) ?? null });
          return Object.assign(Promise.resolve(r), { select: (colonnes = "*") => Promise.resolve(colonnes === "*" ? r : lu(colonnes)) });
        },
      }),
      // Filtres enchaînés (`.eq().eq()`), comme la lecture de l'état d'abonnement (04/12/2026).
      // L'état d'abonnement n'existe pas encore : la table `notifications` répond vide.
      select: () => {
        const chaine = {
          eq: () => chaine,
          maybeSingle: () => Promise.resolve(table === "notifications" ? { data: null, error: null } : o.refuseLecture
            ? { data: null, error: { message: "refus" } } : { data: o.profil ?? null, error: null }),
        };
        return chaine;
      },
    }),
  };
  return { client: client as never, ecrits };
}
const ID = "ef60cb0c-e5c5-4aa5-b839-e5b5fae6c31e";
const tierEcrit = (ecrits: { table: string; valeurs: Record<string, unknown> }[]) =>
  ecrits.filter((e) => e.table === "profiles").map((e) => e.valeurs.subscription_tier);

async function main() {
  console.log("\nRECONNAÎTRE L'APPLI");

  await test("la signature de la coquille est reconnue, Safari ne l'est pas", () => {
    assert.equal(estAppliNativeUA(UA_APPLI), true);
    assert.equal(estAppliNativeUA(UA_SAFARI), false);
    assert.equal(estAppliNativeUA(`${UA_SAFARI} PacevoAppli`), false, "un mot qui commence pareil n'est pas l'appli");
    assert.equal(estAppliNativeUA(null), false);
  });

  await test("la coquille pose bien cette signature, et ouvre pacevo.fr", () => {
    const conf = readFileSync("appli/capacitor.config.ts", "utf8");
    assert.match(conf, new RegExp(`ios: \\{ appendUserAgent: "${SIGNATURE_APPLI}"`));
    assert.match(conf, new RegExp(`android: \\{ appendUserAgent: "${SIGNATURE_APPLI}"`));
    // La barre finale : Capacitor compare le DÉBUT de l'adresse ; sans elle, pacevo.fr.exemple.com
    // et pacevo.fr@exemple.com s'ouvraient dans l'appli, avec le pont natif (03/12/2026).
    assert.match(conf, /\n    url: "https:\/\/pacevo\.fr\/",\n/, "l'adresse de l'appli a perdu sa barre finale : un domaine qui commence par « pacevo.fr » s'ouvrirait dans l'appli");
  });

  console.log("\nAUCUN PAIEMENT WEB DANS L'APPLI");

  await test("le serveur refuse le paiement Stripe et son portail à l'appli (403)", async () => {
    const req = (url: string) => new Request(url, { method: "POST", headers: { "user-agent": UA_APPLI, "content-type": "application/json" },
      body: JSON.stringify({ formule: "premium", periode: "mois" }) });
    assert.equal((await paiement(req("http://x/api/stripe/checkout"))).status, 403);
    assert.equal((await portail(req("http://x/api/stripe/portal"))).status, 403);
  });

  await test("dans l'appli, la page d'abonnement achète par le store", () => {
    const src = codeNu("src/app/pricing/page.tsx");
    assert.match(src, /if \(natif\) return souscrireDansLAppli\(formule\);/, "le bouton d'abonnement de l'appli ouvrirait Stripe");
    assert.match(src, /onClick=\{restaurer\}/, "pas de « Restaurer mes achats » (exigé par Apple)");
    // Depuis le 17/12/2026, les deux prix sont rendus et le SERVEUR choisit lequel se voit (`data-appli`).
    assert.match(src, /prixDuStore = plan\.cle === "gratuit" \|\| fermeeAppli \? undefined : prixStore\[PRODUITS_STORES\[plan\.cle\]\[periode\]\]/, "l'appli afficherait le prix du site au lieu de celui du store");
    assert.match(src, /<span data-seul-appli className="text-5xl[^"]*">\s*\{prixDuStore \?\?/, "le prix du store n'est plus réservé à l'appli");
  });

  await test("le site n'importe aucun paquet natif (la coquille fournit le pont)", () => {
    const fichiers: string[] = [];
    const parcourir = (d: string) => { for (const f of readdirSync(d)) { const p = join(d, f); statSync(p).isDirectory() ? parcourir(p) : /\.tsx?$/.test(f) && fichiers.push(p); } };
    parcourir("src");
    const fautifs = fichiers.filter((f) => /from ["']@(capacitor|revenuecat)\//.test(readFileSync(f, "utf8")));
    assert.deepEqual(fautifs, []);
  });

  console.log("\nUN ACHAT STORE ACCORDE L'ACCÈS (webhook RevenueCat)");

  await test("chaque produit des stores a sa formule ; l'offre de base Google est lue", () => {
    assert.deepEqual(Object.keys(PRODUITS_STORES), ["premium"], "une seule formule se vend, dans l'appli comme sur le site");
    assert.equal(formuleDuProduit("fr.pacevo.starter.mois"), null, "Starter n'est plus vendu : son produit n'ouvre rien");
    assert.equal(formuleDuProduit(PRODUITS_STORES.premium.mois), "premium");
    assert.equal(formuleDuProduit(PRODUITS_STORES.premium.an), "premium");
    assert.equal(formuleDuProduit(`${PRODUITS_STORES.premium.an}:annuel`), "premium");
    assert.equal(formuleDuProduit("fr.autre.produit"), null);
  });

  await test("achat et renouvellement : la formule s'écrit sur le profil", async () => {
    for (const type of ["INITIAL_PURCHASE", "RENEWAL"]) {
      const { client, ecrits } = fauxAdmin();
      const r = await traiterEvenementStore(client, { type, app_user_id: ID, product_id: PRODUITS_STORES.premium.mois });
      assert.equal(r.statut, 200);
      assert.deepEqual(tierEcrit(ecrits), ["premium"], type);
    }
    const { client, ecrits } = fauxAdmin();
    await traiterEvenementStore(client, { type: "PRODUCT_CHANGE", app_user_id: ID, product_id: "fr.pacevo.inconnu", new_product_id: PRODUITS_STORES.premium.an });
    assert.deepEqual(tierEcrit(ecrits), ["premium"], "un changement de produit lit encore l'ANCIEN produit");
  });

  await test("une écriture refusée par la base répond 500 (RevenueCat réessaiera) et laisse une trace", async () => {
    const { client, ecrits } = fauxAdmin({ refuseEcriture: true });
    const r = await traiterEvenementStore(client, { type: "INITIAL_PURCHASE", app_user_id: ID, product_id: PRODUITS_STORES.premium.mois });
    assert.equal(r.statut, 500);
    assert.ok(ecrits.some((e) => e.table === "error_logs"), "l'échec n'est pas journalisé");
  });

  await test("fin de l'abonnement store : retour au gratuit, SAUF abonnement web en cours", async () => {
    const sans = fauxAdmin({ profil: { stripe_subscription_id: null } });
    assert.equal((await traiterEvenementStore(sans.client, { type: "EXPIRATION", app_user_id: ID })).statut, 200);
    assert.deepEqual(tierEcrit(sans.ecrits), ["free"]);
    const avec = fauxAdmin({ profil: { stripe_subscription_id: "sub_123" } });
    await traiterEvenementStore(avec.client, { type: "EXPIRATION", app_user_id: ID });
    assert.deepEqual(tierEcrit(avec.ecrits), [], "la fin de l'achat store coupe un abonnement web payé");
    const panne = fauxAdmin({ refuseLecture: true });
    assert.equal((await traiterEvenementStore(panne.client, { type: "EXPIRATION", app_user_id: ID })).statut, 500,
      "une lecture en échec ne vaut pas « pas d'abonnement web »");
    assert.deepEqual(tierEcrit(panne.ecrits), []);
  });

  await test("ni acheteur anonyme, ni produit inconnu, ni résiliation n'écrivent d'accès", async () => {
    for (const ev of [
      { type: "INITIAL_PURCHASE", app_user_id: "$RCAnonymousID:abc", product_id: PRODUITS_STORES.premium.mois },
      { type: "INITIAL_PURCHASE", app_user_id: ID, product_id: "fr.autre.produit" },
      { type: "CANCELLATION", app_user_id: ID, product_id: PRODUITS_STORES.premium.mois },
    ]) {
      const { client, ecrits } = fauxAdmin();
      assert.equal((await traiterEvenementStore(client, ev)).statut, 200);
      assert.deepEqual(tierEcrit(ecrits), [], JSON.stringify(ev));
    }
  });

  await test("transfert d'un achat entre deux comptes : aucun accès écrit, mais une trace pour l'éditeur", async () => {
    const { client, ecrits } = fauxAdmin();
    const r = await traiterEvenementStore(client, { type: "TRANSFER", app_user_id: ID, transferred_from: [ID], transferred_to: ["7b1f6a52-3c0e-4d2b-9a51-0f6c2d8e4b11"] });
    assert.equal(r.statut, 200, "RevenueCat renverrait l'événement sans fin");
    assert.deepEqual(tierEcrit(ecrits), [], "un transfert écrit un accès sans connaître la formule");
    assert.ok(ecrits.some((e) => e.table === "error_logs" && /transfert/.test(String(e.valeurs.message))), "le transfert n'est pas journalisé : le premier compte garderait l'accès en silence");
  });

  console.log("\nJAMAIS DEUX ABONNEMENTS POUR LE MÊME SERVICE (règle 3.1.2(b))");

  await test("un compte qui paie déjà est reconnu : abonnement du site, autre accès payant, ou rien", () => {
    assert.equal(abonnementEnCours({ subscription_tier: "premium", stripe_subscription_id: "sub_1" }), "site");
    assert.equal(abonnementEnCours({ subscription_tier: "starter", stripe_subscription_id: null }), "autre");
    assert.equal(abonnementEnCours({ subscription_tier: "free", stripe_subscription_id: null }), null);
    assert.equal(abonnementEnCours({ subscription_tier: null }), null, "un palier absent n'est pas un abonnement");
    assert.equal(abonnementEnCours(null), null);
  });

  await test("le paiement du site refuse un second abonnement, avant toute écriture chez Stripe (409)", () => {
    const src = codeNu("src/app/api/stripe/checkout/route.ts");
    assert.match(src, /\.select\("stripe_customer_id, stripe_subscription_id, [^"]*subscription_tier"\)/, "le profil lu n'a plus l'abonnement du site : la garde ne le verrait pas");
    const garde = src.indexOf("const enCours = abonnementEnCours(profile);");
    assert.ok(garde > 0, "le paiement du site ne regarde plus si le compte paie déjà");
    assert.ok(garde < src.indexOf("stripe.customers.create(") && garde < src.indexOf("stripe.checkout.sessions.create("), "la garde vient après une écriture chez Stripe");
    assert.match(src.slice(garde), /^const enCours = abonnementEnCours\(profile\);\s*if \(enCours\) \{\s*return NextResponse\.json\(\{[\s\S]*?\}, \{ status: 409 \}\);/, "un compte déjà abonné n'est plus refusé");
  });

  await test("dans l'appli, un abonné du site ne se voit pas proposer un second achat", () => {
    const essai = codeNu("src/app/api/billing/essai/route.ts");
    assert.match(essai, /\.select\(`\$\{COLONNES_ACCES\}, stripe_subscription_id` as const\)/, "la route ne lit plus l'abonnement du site");
    assert.match(essai, /abonnement: abonnementEnCours\(profile\)/, "la route ne dit plus si le compte paie déjà");
    const page = codeNuJsx("src/app/pricing/page.tsx");
    assert.match(page, /\) : plan\.cle !== "gratuit" && natif && essai\?\.abonnement === "site" \? \(\s*<p [^>]*>\s*\{N\.dejaAbonne\}\s*<\/p>/, "dans l'appli, un abonné du site voit encore le bouton d'achat");
    // Réponse absente (profil illisible, réseau) : on ne sait pas s'il paie déjà, donc pas d'achat.
    assert.match(page, /async function souscrireDansLAppli\(formule: "premium"\) \{\s*if \(!essai\) \{ toast\.error\(N\.inconnu\); return; \}\s*if \(essai\.abonnement === "site"\) \{ toast\(N\.dejaAbonne\); return; \}/, "l'achat dans l'appli ne vérifie plus l'abonnement du site");
    assert.match(page, /abonnement: j\.abonnement === "site" \|\| j\.abonnement === "autre" \? j\.abonnement : null/, "la page ne lit plus l'abonnement en cours");
    assert.match(page, /if \(j && typeof j\.jours === "number"\) setEssai\(/, "la page prend une réponse d'erreur pour un état connu");
    for (const l of LANGS) {
      for (const cle of ["dejaAbonne", "inconnu"] as const) {
        const texte = ACHAT_NATIF[l.code][cle];
        assert.ok(texte.length > 40, `${l.code} : le message ${cle} manque`);
        // Règle 3.1.1 : aucune invitation à payer ailleurs ; règle 2.3.10 : aucune autre plateforme.
        assert.doesNotMatch(texte, /site|web|pacevo\.fr|stripe|apple|google|android|iphone|store/i, `${l.code} : le message ${cle} nomme un autre moyen de paiement ou un store`);
      }
    }
  });

  await test("profil illisible : la route de l'essai ne répond pas « aucun abonnement »", () => {
    // Relecture du 03/12/2026 : l'erreur de lecture était ignorée, la route répondait
    // `abonnement: null` et l'appli proposait l'achat à un abonné du site.
    const essai = codeNu("src/app/api/billing/essai/route.ts");
    const lecture = essai.match(/const \{ data: profile, error: eProfil \} = await supabase\s*\.from\("profiles"\)/);
    const refus = essai.match(/if \(eProfil \|\| !profile\) \{\s*await journaliserEchec\(null, \{ source: "essai",[^;]*\);\s*return NextResponse\.json\(\{ connecte: true, error: "Profil illisible" \}, \{ status: 503 \}\);\s*\}/);
    const reponse = essai.indexOf("abonnement: abonnementEnCours(profile)");
    assert.ok(lecture, "la route ne lit plus l'erreur de lecture du profil");
    assert.ok(refus && refus.index! > lecture!.index! && refus.index! < reponse, "profil illisible : pas de 503 journalisé avant la réponse");
    // Une réponse sans `jours` est ignorée par la page : l'état reste inconnu.
    assert.doesNotMatch(refus![0], /jours/, "la réponse d'erreur porte `jours` : la page la prendrait pour un état connu");
  });

  await test("la page demande au serveur si un texte passe, et ne prend pas un silence pour un oui", async () => {
    const { verifierTexte } = await import("../src/lib/social/verifierTexte");
    const avant = globalThis.fetch;
    const appels: string[] = [];
    const repondre = (statut: number, corps: unknown) => (async (url: string | URL | Request, init?: RequestInit) => {
      appels.push(`${String(url)} ${init?.method} ${String(init?.body)}`);
      return new Response(JSON.stringify(corps), { status: statut });
    }) as typeof fetch;
    try {
      globalThis.fetch = repondre(200, { propre: true });
      assert.equal(await verifierTexte("Jean"), "propre");
      assert.deepEqual(appels, ['/api/moderation POST {"texte":"Jean"}'], "la question ne part pas à /api/moderation");
      globalThis.fetch = repondre(200, { propre: false });
      assert.equal(await verifierTexte("x"), "refuse");
      for (const [statut, corps] of [[500, { propre: true }], [200, {}], [200, { propre: "oui" }]] as const) {
        globalThis.fetch = repondre(statut, corps);
        assert.equal(await verifierTexte("x"), "injoignable", `réponse ${statut} ${JSON.stringify(corps)} prise pour un verdict`);
      }
      globalThis.fetch = (async () => { throw new Error("réseau"); }) as typeof fetch;
      assert.equal(await verifierTexte("x"), "injoignable", "une panne réseau est prise pour un verdict");
      appels.length = 0;
      globalThis.fetch = repondre(200, { propre: false });
      assert.equal(await verifierTexte(" \n "), "propre", "un texte vide est refusé");
      assert.equal(appels.length, 0, "un texte vide part au serveur pour rien");
    } finally {
      globalThis.fetch = avant;
    }
  });

  await test("un achat store pendant un abonnement du site : accès accordé, et l'éditeur prévenu", async () => {
    const double = fauxAdmin({ profil: { stripe_subscription_id: "sub_1" } });
    assert.equal((await traiterEvenementStore(double.client, { type: "INITIAL_PURCHASE", app_user_id: ID, product_id: PRODUITS_STORES.premium.mois })).statut, 200);
    assert.deepEqual(tierEcrit(double.ecrits), ["premium"], "l'athlète a payé : l'accès doit être accordé");
    assert.ok(double.ecrits.some((e) => e.table === "error_logs" && /double abonnement/.test(String(e.valeurs.message))), "le double abonnement n'est pas journalisé");
    for (const [nom, o, type] of [["sans abonnement du site", {}, "INITIAL_PURCHASE"], ["renouvellement", { profil: { stripe_subscription_id: "sub_1" } }, "RENEWAL"]] as const) {
      const f = fauxAdmin(o);
      await traiterEvenementStore(f.client, { type, app_user_id: ID, product_id: PRODUITS_STORES.premium.mois });
      // (La vente est fermée dans ce test : l'achat initial laisse sa propre trace, « vente fermée ».)
      assert.ok(!f.ecrits.some((e) => e.table === "error_logs" && /double abonnement/.test(String(e.valeurs.message))), `${nom} : fausse alerte de double abonnement`);
    }
  });

  await test("le webhook refuse sans secret configuré, et avec un mauvais secret", () => {
    const src = codeNu("src/app/api/revenuecat/webhook/route.ts");
    assert.match(src, /if \(!secret\) return NextResponse\.json\(\{ error: "Webhook non configuré" \}, \{ status: 503 \}\);/);
    assert.match(src, /if \(!memeSecret\(req\.headers\.get\("authorization"\) \?\? "", secret\)\) \{\s*return NextResponse\.json\(\{ error: "Unauthorized" \}, \{ status: 401 \}\);/);
  });

  console.log("\nL'APPLI S'OUVRE SUR L'APPLICATION, PAS SUR LA VITRINE");

  await test("à la signature de l'appli, « / » renvoie vers le tableau de bord, par une redirection temporaire", async () => {
    type Regle = { source: string; destination: string; permanent: boolean; has?: { type: string; key?: string; value?: string }[] };
    const conf = (await import("../next.config")).default as unknown as { redirects: () => Promise<Regle[]> };
    const avant = process.env.DOMAINE_CANONIQUE;
    try {
      for (const canon of ["", "pacevo.fr"]) {
        process.env.DOMAINE_CANONIQUE = canon;
        const regles = (await conf.redirects()).filter((r) => r.source === "/");
        assert.equal(regles.length, 1, `DOMAINE_CANONIQUE=« ${canon} » : ${regles.length} règle(s) pour « / », l'appli resterait sur la vitrine`);
        const [r] = regles;
        assert.equal(r.destination, "/dashboard");
        assert.equal(r.permanent, false, "permanente, la réponse serait retenue par les caches et servie à un navigateur");
        assert.deepEqual((r.has ?? []).map((h) => [h.type, h.key]), [["header", "user-agent"]]);
        const valeur = r.has?.[0].value ?? "";
        assert.equal(valeur, `.*\\b${SIGNATURE_APPLI}\\b.*`, "la signature recopiée dans next.config n'est plus celle de la coquille");
        const motif = new RegExp(`^${valeur}$`); // Next encadre ainsi la valeur d'un `has`
        for (const ua of [UA_APPLI, UA_SAFARI, `${UA_SAFARI} PacevoAppli`, `Pacevo App`, SIGNATURE_APPLI]) {
          assert.equal(motif.test(ua), estAppliNativeUA(ua), `la redirection et le serveur ne reconnaissent pas la même appli : « ${ua} »`);
        }
      }
    } finally {
      if (avant === undefined) delete process.env.DOMAINE_CANONIQUE; else process.env.DOMAINE_CANONIQUE = avant;
    }
  });

  await test("la coquille ne règle pas `appStartPath` (sur iPhone, Capacitor quitterait l'appli au lancement)", () => {
    assert.doesNotMatch(codeNu(CONF_COQUILLE), /appStartPath/);
  });

  console.log("\nSANS RÉSEAU : LA PAGE DE SECOURS");

  /** Là où la page de secours renvoie : l'adresse de la coquille + la destination de la redirection. */
  // (La barre finale de l'adresse, posée le 03/12/2026, n'est pas doublée.)
  const TABLEAU = `${/url:\s*"(https:\/\/[^"]+?)\/?"/.exec(codeNu(CONF_COQUILLE))?.[1]}/dashboard`;

  await test("la coquille déclare sa page de secours, et le fichier est bien dans l'appli", () => {
    const conf = codeNu(CONF_COQUILLE);
    const dossier = /webDir:\s*"([^"]+)"/.exec(conf)?.[1];
    const page = /errorPath:\s*"([^"]+)"/.exec(conf)?.[1];
    assert.ok(page, "sans `errorPath`, l'iPhone reste sur un écran vide quand un chargement échoue");
    assert.ok(dossier && existsSync(join("appli", dossier, page)), `la page de secours « ${page} » n'est pas dans appli/${dossier}`);
    assert.equal(join("appli", dossier, page), PAGE_SECOURS, "ces tests rejouent une autre page que celle de l'appli");
  });

  await test("hors ligne : la page le dit, et n'essaie rien toute seule", () => {
    const p = pageDeSecours({ enLigne: false });
    p.avancer(120_000);
    assert.equal(p.texte("titre"), "Pas de connexion");
    assert.equal(p.texte("bouton"), "Réessayer");
    assert.deepEqual(p.ouvertures, [], "sans réseau, chaque tentative recharge la page pour rien");
    assert.equal(p.boutonInactif(), false);
  });

  await test("en ligne : elle le dit autrement, et rouvre le tableau de bord après une seconde", () => {
    const p = pageDeSecours({ enLigne: true });
    assert.equal(p.texte("titre"), "Pacevo ne répond pas");
    p.avancer(999);
    assert.deepEqual(p.ouvertures, []);
    p.avancer(1);
    assert.deepEqual(p.ouvertures, [TABLEAU]);
    assert.equal(p.texte("etat"), "Nouvelle tentative…");
  });

  await test("une seule tentative à la fois : ni le doigt ni les minuteries n'en lancent une seconde", () => {
    const p = pageDeSecours({ enLigne: true });
    p.avancer(1000);
    assert.equal(p.boutonInactif(), true, "le bouton reste actif pendant la tentative");
    p.emettre("bouton", "click"); p.emettre("window", "online"); p.emettre("document", "visibilitychange");
    p.avancer(60_000);
    assert.deepEqual(p.ouvertures, [TABLEAU], "une seconde navigation annule la première : Capacitor réaffiche alors la page de secours");
  });

  await test("un échec recharge la page : pas de nouvelle tentative automatique avant 20 s, mais le bouton répond", () => {
    const session = nouvelleSession();
    const p1 = pageDeSecours({ enLigne: true }, session);
    p1.avancer(1000);
    assert.deepEqual(p1.ouvertures, [TABLEAU]);
    const p2 = pageDeSecours({ enLigne: true }, session); // l'échec : Capacitor recharge la page de secours
    p2.avancer(18_000);
    assert.deepEqual(p2.ouvertures, [], "un site en panne ferait clignoter l'écran à chaque rechargement");
    p2.emettre("bouton", "click");
    assert.deepEqual(p2.ouvertures, [TABLEAU], "le bouton doit toujours répondre");
    const p3 = pageDeSecours({ enLigne: true }, session); // nouvel échec, 19 s après la tentative automatique
    p3.avancer(1000);
    assert.deepEqual(p3.ouvertures, []);
    p3.avancer(5000);
    assert.deepEqual(p3.ouvertures, [TABLEAU], "passé 20 s, la page doit retenter seule");
  });

  await test("une tentative qui traîne puis échoue ne retarde pas la suivante", () => {
    const session = nouvelleSession();
    const p1 = pageDeSecours({ enLigne: true }, session);
    p1.avancer(26_000); // partie à 1 s, toujours sans issue à 26 s
    assert.deepEqual(p1.ouvertures, [TABLEAU]);
    const p2 = pageDeSecours({ enLigne: true }, session); // elle échoue : la page se recharge
    p2.avancer(1000);
    assert.deepEqual(p2.ouvertures, [TABLEAU], "les minuteries de la tentative en cours ont repoussé la suivante");
  });

  await test("le réseau revient, ou l'on rouvre l'appli : elle repart aussitôt", () => {
    const p = pageDeSecours({ enLigne: false });
    p.avancer(30_000);
    p.reseau.enLigne = true;
    p.emettre("window", "online");
    assert.deepEqual(p.ouvertures, [TABLEAU]);
    assert.equal(p.texte("titre"), "Pas de connexion", "« ne répond pas » s'affiche avant même d'avoir demandé");
    assert.equal(p.texte("etat"), "Nouvelle tentative…");
    const q = pageDeSecours({ enLigne: false });
    q.avancer(30_000);
    q.reseau.enLigne = true; // revenu pendant que l'appli était en arrière-plan : pas d'évènement « online »
    q.emettre("document", "visibilitychange");
    assert.deepEqual(q.ouvertures, [TABLEAU]);
  });

  await test("stockage indisponible : rien d'automatique (impossible d'espacer les tentatives), le bouton reste", () => {
    const p = pageDeSecours({ enLigne: true, stockage: false });
    p.avancer(120_000);
    assert.deepEqual(p.ouvertures, []);
    p.emettre("bouton", "click");
    assert.deepEqual(p.ouvertures, [TABLEAU]);
  });

  await test("tentative sans issue : le bouton redevient utilisable", () => {
    const p = pageDeSecours({ enLigne: false });
    p.emettre("bouton", "click");
    assert.equal(p.boutonInactif(), true);
    p.avancer(75_000);
    assert.equal(p.boutonInactif(), false, "un bouton resté inactif laisse l'écran sans issue");
    assert.equal(p.texte("etat"), "");
    p.emettre("bouton", "click");
    assert.deepEqual(p.ouvertures, [TABLEAU, TABLEAU]);
  });

  await test("page ressortie de l'historique (geste « retour ») : sa tentative n'a plus cours, elle repart", () => {
    const p = pageDeSecours({ enLigne: false });
    p.emettre("bouton", "click");
    p.emettre("window", "pageshow", { persisted: false }); // premier affichage : rien à défaire
    assert.equal(p.boutonInactif(), true);
    p.emettre("window", "pageshow", { persisted: true });
    assert.equal(p.boutonInactif(), false, "la page ressort avec un bouton mort");
    const q = pageDeSecours({ enLigne: true });
    q.avancer(31_000); // tentative réussie à 1 s : on a quitté la page…
    q.emettre("window", "pageshow", { persisted: true }); // …puis un geste « retour » la ressort
    assert.deepEqual(q.ouvertures, [TABLEAU, TABLEAU], "revenue sur la page de secours alors que tout marche, l'appli y resterait");
  });

  await test("la page de secours parle les cinq langues du site, le français par défaut", () => {
    const titres = new Set<string>();
    for (const l of LANGUES) {
      const hors = pageDeSecours({ enLigne: false, langue: `${l}-XX` });
      const panne = pageDeSecours({ enLigne: true, langue: l });
      hors.emettre("bouton", "click");
      const textes = [hors.texte("titre"), hors.texte("texte"), hors.texte("bouton"), hors.texte("etat"), panne.texte("titre"), panne.texte("texte")];
      for (const t of textes) assert.ok(typeof t === "string" && t.length > 3, `${l} : un texte manque (${JSON.stringify(textes)})`);
      assert.equal(new Set(textes).size, textes.length, `${l} : deux états affichent le même texte`);
      assert.equal(hors.racine.lang, l);
      titres.add(hors.texte("titre"));
    }
    assert.equal(titres.size, LANGUES.length, `une langue du site n'a pas ses textes : ${[...titres].join(" | ")}`);
    const allemand = pageDeSecours({ enLigne: false, langue: "de-DE" });
    assert.equal(allemand.texte("titre"), "Keine Verbindung");
    const japonais = pageDeSecours({ enLigne: false, langue: "ja-JP" });
    assert.equal(japonais.texte("titre"), "Pas de connexion");
    assert.equal(japonais.racine.lang, "fr");
  });

  await test("la page de secours ne charge rien d'extérieur et ne s'appuie jamais sur l'historique", () => {
    const html = readFileSync(PAGE_SECOURS, "utf8").replace(/<!--[\s\S]*?-->/g, "");
    assert.deepEqual(html.match(/[a-z][a-z0-9+.-]*:\/\/[^\s"'<>)]+/gi), [TABLEAU], "elle s'affiche SANS réseau : toute adresse autre que sa destination est une ressource qui manquera");
    assert.doesNotMatch(html, /<(link|img|iframe|object|embed|video|audio|source)\b|<script[^>]+src=|@import|url\(/i);
    const script = sansCommentaires(/<script>([\s\S]*?)<\/script>/.exec(html)?.[1] ?? "");
    assert.doesNotMatch(script, /history\s*\./, "après deux échecs de suite, la page précédente est cette même page (ou aucune) : le bouton ne ferait plus rien");
  });

  console.log("\nCE QUE L'APPLI AFFICHE CHEZ ELLE");

  await test("seuls les domaines voulus s'ouvrent dans l'appli ; `webcal://pacevo.fr` part vers l'app Calendrier", () => {
    const conf = codeNu(CONF_COQUILLE);
    const hotes = [.../allowNavigation:\s*\[([^\]]*)\]/.exec(conf)?.[1].matchAll(/"([^"]+)"/g) ?? []].map((m) => m[1]);
    const chezSoi = /url:\s*"https:\/\/([^"/]+)\/?"/.exec(conf)?.[1];
    assert.ok(chezSoi && !hotes.includes(chezSoi),
      `« ${chezSoi} » est dans allowNavigation : Capacitor l'accepte alors quel que soit le protocole, et le lien d'agenda webcal://${chezSoi}/… se charge dans la fenêtre web (qui ne sait pas le lire) au lieu de s'ouvrir dans Calendrier`);
    assert.deepEqual(hotes, ["*.pacevo.fr", "intervals.icu"],
      "chaque domaine listé reçoit le pont natif (achat intégré, notifications) : n'en ajouter un qu'en connaissance de cause");
  });

  await test("iPhone sans réseau : pages gardées permises, et aucun domaine de l'appli oublié (21/12/2026)", () => {
    const conf = codeNu(CONF_COQUILLE);
    assert.match(conf, /ios: \{[^}]*limitsNavigationsToAppBoundDomains: true/, "sans ce réglage, iOS refuse le service worker : l'appli ne s'ouvre plus sans réseau");
    const lies = clePlist(plist(), "WKAppBoundDomains") as string[];
    assert.ok(Array.isArray(lies) && lies.length <= 10, "WKAppBoundDomains manque, ou dépasse les 10 qu'iOS lit");
    const voulus = [/url:\s*"https:\/\/([^"/]+)/.exec(conf)![1], ...[.../allowNavigation:\s*\[([^\]]*)\]/.exec(conf)![1].matchAll(/"([^"]+)"/g)].map((m) => m[1].replace(/^\*\./, ""))];
    for (const h of voulus) assert.ok(lies.includes(h), `« ${h} » n'est pas dans WKAppBoundDomains : iOS refuserait d'y aller`);
    assert.ok(lies.includes("capacitor:"), "la page de secours (capacitor://localhost) serait refusée : écran vide");
  });

  console.log("\nLE PROJET IPHONE");

  await test("l'appli déclare les langues du site (la fenêtre web annonce au site celle du téléphone)", () => {
    const xml = plist();
    const pbx = readFileSync(`${IOS}/App.xcodeproj/project.pbxproj`, "utf8");
    assert.deepEqual([...(clePlist(xml, "CFBundleLocalizations") as string[] ?? [])].sort(), LANGUES, "CFBundleLocalizations ≠ langues du site");
    const regions = [.../knownRegions = \(([^)]*)\)/.exec(pbx)?.[1].matchAll(/([A-Za-z-]+),/g) ?? []].map((m) => m[1]);
    assert.deepEqual(regions.filter((r) => r !== "Base").sort(), LANGUES, "knownRegions (projet Xcode) ≠ langues du site");
    const repli = clePlist(xml, "CFBundleDevelopmentRegion");
    assert.equal(repli, "fr", "la langue de repli de l'appli n'est plus le français");
    assert.match(pbx, new RegExp(`developmentRegion = ${repli};`));
    for (const l of LANGUES) {
      assert.ok(existsSync(`${IOS}/App/${l}.lproj/InfoPlist.strings`), `${l}.lproj/InfoPlist.strings manque : iOS ne compte pas « ${l} » parmi les langues de l'appli`);
      assert.ok(pbx.includes(`path = ${l}.lproj/InfoPlist.strings;`), `${l}.lproj n'est pas dans le projet Xcode : le fichier existe mais n'est pas embarqué`);
    }
    assert.match(pbx, /\/\* InfoPlist\.strings in Resources \*\/,/, "InfoPlist.strings n'est plus copié dans l'appli (phase Resources)");
  });

  await test("chaque demande d'autorisation a son texte, dans les cinq langues (sans lui, iOS ferme l'appli)", () => {
    const xml = plist();
    const fr = textesStrings(`${IOS}/App/fr.lproj/InfoPlist.strings`);
    for (const cle of AUTORISATIONS) {
      const defaut = clePlist(xml, cle);
      assert.ok(typeof defaut === "string" && defaut.length > 30, `${cle} manque dans Info.plist`);
      assert.equal(fr[cle], defaut, `${cle} : le texte français de fr.lproj n'est plus celui d'Info.plist`);
      const vus = new Set<string>();
      for (const l of LANGUES) {
        const t = textesStrings(`${IOS}/App/${l}.lproj/InfoPlist.strings`)[cle];
        assert.ok(typeof t === "string" && t.length > 30, `${cle} manque en « ${l} »`);
        vus.add(t);
      }
      assert.equal(vus.size, LANGUES.length, `${cle} : une langue a reçu le texte d'une autre`);
    }
  });

  await test("aucun champ de fichier du site ne propose de filmer (il faudrait l'accès au micro, que l'appli ne déclare pas)", () => {
    assert.equal(clePlist(plist(), "NSMicrophoneUsageDescription"), undefined, "l'appli déclare le micro : ce test n'a plus lieu d'être, le retirer");
    let champs = 0;
    for (const f of fichiersDe("src", /\.tsx$/)) {
      for (const champ of codeNuJsx(f).match(/<input\b(?:=>|[^>])*?type="file"(?:=>|[^>])*?>/g) ?? []) {
        champs++;
        const accept = /accept=(?:"([^"]*)"|\{([A-Za-z_]+)\})/.exec(champ);
        assert.ok(accept, `${f} : un champ de fichier sans \`accept\` propose « Prendre une vidéo » sur iPhone`);
        assert.doesNotMatch(accept[1] ?? "", /video|audio|\*\/∗/, `${f} : le champ accepte la vidéo ou le son`);
      }
    }
    assert.ok(champs >= 5, `seulement ${champs} champ(s) de fichier trouvé(s) : la recherche ne voit plus les champs`);
  });

  await test("iPhone seul, sans seconde fenêtre web, icône de Pacevo, question de l'export déjà répondue", () => {
    const xml = plist();
    const pbx = readFileSync(`${IOS}/App.xcodeproj/project.pbxproj`, "utf8");
    const familles = [...pbx.matchAll(/TARGETED_DEVICE_FAMILY = ([^;]+);/g)].map((m) => m[1]);
    assert.ok(familles.length > 0 && familles.every((f) => f === "1"), `familles d'appareils : ${familles.join(" | ")} (« 1,2 » = iPad : captures et examen iPad exigés)`);
    assert.equal(clePlist(xml, "UISceneStoryboardFile"), undefined, "avec cette clé, iOS crée à chaque lancement une seconde fenêtre web inutile (guide « Updating to 8.5 »)");
    assert.equal(clePlist(xml, "ITSAppUsesNonExemptEncryption"), false, "sans cette clé, App Store Connect repose la question de l'export à chaque envoi");
    const icone = `${IOS}/App/Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png`;
    assert.ok(readFileSync(icone).equals(readFileSync("public/icon-master-1024.png")), "l'icône de l'appli n'est plus celle de Pacevo (celle du gabarit Capacitor vaut un refus)");
  });

  await test("le geste « retour » est actif (l'appli n'a ni barre d'adresse ni bouton Retour)", () => {
    const swift = sansCommentaires(readFileSync(`${IOS}/App/SceneDelegate.swift`, "utf8"));
    const classe = /class (\w+): CAPBridgeViewController \{[\s\S]*?allowsBackForwardNavigationGestures = true/.exec(swift)?.[1];
    assert.ok(classe, "plus de fenêtre web avec le geste « glisser pour revenir »");
    assert.match(swift, new RegExp(`rootViewController = ${classe}\\(\\)`), "la fenêtre affichée n'est pas celle qui active le geste");
  });

  console.log("\nCE QUI N'A PAS SA PLACE DANS L'APPLI N'Y EST PAS AFFICHÉ");

  await test("le serveur marque la page servie à l'appli, et la feuille de style y masque `data-hors-appli`", () => {
    const layout = codeNu("src/app/layout.tsx");
    assert.match(layout, /const appli = estAppliNativeUA\(\(await headers\(\)\)\.get\("user-agent"\)\);/);
    assert.match(layout, /<html lang=\{lang\} data-appli=\{appli \? "" : undefined\}/, "l'attribut n'est plus posé sur <html> : rien n'est masqué dans l'appli");
    const css = readFileSync("src/app/globals.css", "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
    assert.match(css, /html\[data-appli\] \[data-hors-appli\]\s*\{\s*display:\s*none\s*!important;\s*\}/);
  });

  await test("connexion par Google ou Apple : masquée dans l'appli (Google la refuse dans une fenêtre intégrée)", () => {
    const src = codeNu("src/components/auth/BoutonsOAuth.tsx");
    const bloc = /<div data-hors-appli className="space-y-3">[\s\S]*?\n {6}<\/div>/.exec(src)?.[0];
    assert.ok(bloc, "le bloc des boutons de connexion n'est plus marqué `data-hors-appli`");
    assert.ok((bloc.match(/onClick=\{\(\) => lancer\(/g) ?? []).length >= 2, "le bloc marqué ne contient plus les boutons");
    assert.doesNotMatch(src.replace(bloc, ""), /lancer\("/, "un bouton de connexion tierce est sorti du bloc masqué");
    assert.match(src, /\{separateur && \(\s*<div data-hors-appli /, "le « ou » resterait seul à l'écran");
  });

  await test("compte créé avec Google : dans l'appli, l'aide propose de choisir un mot de passe", () => {
    const src = codeNu("src/components/auth/AideCompte.tsx");
    assert.match(src, /const natif = useAppliNative\(\);/);
    assert.match(src, /\{natif\s*\? \(seulOauth \? remplir\(A\.oauthAppli\) : A\.existeMdp\)/, "compte existant : l'appli inviterait à « continuer avec Google », bouton qu'elle n'affiche pas");
    assert.match(src, /remplir\(natif \? A\.oauthAppli : A\.viaOauth\)/, "connexion refusée : même invitation sans bouton");
    assert.equal((src.match(/natif \? A\.choisirMdpAppli : A\.choisirMdp/g) ?? []).length, 2, "le lien « Choisir un mot de passe » de l'appli manque dans un des deux cas");
    for (const l of LANGS) {
      assert.ok(AUTH[l.code].aide.oauthAppli.includes("{fournisseur}"), `${l.code} : le texte ne nomme plus le fournisseur`);
    }
  });

  await test("l'espace de facturation du site : masqué dans l'appli (le serveur le lui refuse, le bouton y échouait)", () => {
    const src = codeNu("src/components/profile/ProfileSettings.tsx");
    const i = src.indexOf("onClick={ouvrirPortail}");
    assert.ok(i > 0, "le bouton du portail a changé de forme : relire ce test");
    assert.equal(src.indexOf("onClick={ouvrirPortail}", i + 1), -1, "un second bouton ouvre le portail : est-il masqué dans l'appli ?");
    const avant = src.slice(0, i);
    assert.match(avant.slice(avant.lastIndexOf("<div ")), /^<div data-hors-appli /, "la carte du portail n'est plus masquée dans l'appli");
  });

  console.log("\nREMETTRE UN FICHIER (export GPX, « mes données ») : TÉLÉCHARGEMENT AU NAVIGATEUR, PARTAGE DANS L'APPLI");

  const gpx = () => new Blob(["<gpx/>"], { type: "application/gpx+xml" });
  const refus = (name: string) => Object.assign(new Error(name), { name });

  await test("dans un navigateur : le téléchargement habituel, sous le nom demandé", async () => {
    const jamais = async () => { throw new Error("la feuille de partage ne doit pas s'ouvrir dans un navigateur"); };
    await dansUnNavigateur({ ua: UA_SAFARI, canShare: () => true, share: jamais }, async ({ clics }) => {
      assert.equal(await remettreFichier(gpx(), "sortie.gpx"), "telecharge");
      assert.equal(clics.length, 1);
      assert.equal(clics[0].download, "sortie.gpx");
      assert.match(clics[0].href, /^blob:/);
    });
  });

  await test("dans l'appli : la feuille de partage reçoit le fichier ; pas de lien de téléchargement (il n'y fait rien)", async () => {
    const partages: File[][] = [];
    await dansUnNavigateur({ ua: UA_APPLI, canShare: (d) => d.files?.length === 1, share: async (d) => { partages.push(d.files ?? []); } }, async ({ clics }) => {
      assert.equal(await remettreFichier(gpx(), "sortie.gpx"), "partage");
      assert.deepEqual(clics, [], "le lien `download` ne fait rien dans la fenêtre de l'appli : le site annoncerait un export qui n'a pas eu lieu");
      assert.equal(partages.length, 1);
      assert.equal(partages[0][0].name, "sortie.gpx");
      assert.equal(partages[0][0].type, "application/gpx+xml");
    });
  });

  await test("dans l'appli : feuille refermée = rien à annoncer ; partage impossible = un échec, jamais un faux « exporté »", async () => {
    await dansUnNavigateur({ ua: UA_APPLI, canShare: () => true, share: async () => { throw refus("AbortError"); } },
      async () => assert.equal(await remettreFichier(gpx(), "a.gpx"), "annule"));
    await dansUnNavigateur({ ua: UA_APPLI, canShare: () => true, share: async () => { throw refus("NotAllowedError"); } },
      async () => assert.equal(await remettreFichier(gpx(), "a.gpx"), "impossible"));
    let partages = 0;
    await dansUnNavigateur({ ua: UA_APPLI, canShare: () => false, share: async () => { partages++; } }, async ({ clics }) => {
      assert.equal(await remettreFichier(gpx(), "a.gpx"), "impossible");
      assert.equal(partages, 0, "le partage est lancé alors que le téléphone dit ne pas pouvoir partager ce fichier");
      assert.deepEqual(clics, []);
    });
    await dansUnNavigateur({ ua: UA_APPLI }, async ({ clics }) => { // iOS sans partage de fichier
      assert.equal(await remettreFichier(gpx(), "a.gpx"), "impossible");
      assert.deepEqual(clics, []);
    });
  });

  await test("tout export du site passe par cette remise, et annonce ce qui s'est vraiment passé", () => {
    const ailleurs = fichiersDe("src", /\.tsx?$/).filter((f) => f !== "src/lib/natif/telecharger.ts" && /\.download\s*=|createObjectURL\(/.test(codeNuJsx(f)));
    assert.deepEqual(ailleurs, [], "un téléchargement direct : dans l'appli il ne fait rien, sans le dire");
    for (const f of ["src/components/trail/TrailBuilder.tsx", "src/components/parcours/ParcoursBrowser.tsx", "src/components/profile/ProfileSettings.tsx"]) {
      const src = codeNuJsx(f);
      assert.match(src, /const remise = await remettreFichier\(/, `${f} : l'export n'attend plus l'issue de la remise`);
      assert.match(src, /if \(remise === "impossible"\) (toast\.error\(|throw new Error\()/, `${f} : un fichier non remis n'est plus annoncé comme un échec`);
      // La seconde forme exige le `else` qui suit : sans lui, « exporté » s'afficherait aussi après un échec ou un abandon.
      assert.match(src, /(else )?if \(remise !== "annule"\) toast\.success\(|else if \(remise === "annule"\) toast\.dismiss\([^)]*\);\s*else toast\.success\(/, `${f} : une feuille de partage refermée serait annoncée comme un export`);
    }
    for (const l of LANGS) assert.ok((TB[l.code]?.["t.gpxFail"] ?? "").length > 5, `${l.code} : le message d'échec de l'export GPX manque (Trail Builder)`);
  });

  console.log("\nLE FLUX QUI CONSTRUIT L'APPLI SANS MAC (GitHub Actions)");

  await test("l'appli exige arm64, et chaque envoi à Apple porte un numéro de construction neuf", () => {
    // Apple demande arm64 pour une appli 64 bits ; le gabarit de Capacitor 8.5.3 porte encore armv7.
    assert.deepEqual(clePlist(plist(), "UIRequiredDeviceCapabilities"), ["arm64"], "Info.plist exige encore armv7 (ou rien)");
    // Relancer un passage (« Re-run jobs ») garde son numéro : sans la tentative, Apple refuserait
    // une construction déjà reçue.
    const archives = [...flux().matchAll(/CURRENT_PROJECT_VERSION="([^"]+)"/g)].map((m) => m[1]);
    assert.ok(archives.length >= 1, "le numéro de construction n'est plus fixé par le flux : relire ce test");
    for (const n of archives) assert.equal(n, "$GITHUB_RUN_NUMBER.$GITHUB_RUN_ATTEMPT", "un passage relancé renverrait le même numéro de construction");
  });

  await test("le flux construit un projet et un schéma qui existent dans le dépôt, depuis le dossier du projet", () => {
    const y = flux();
    const appels = [...y.matchAll(/-project (\S+) -scheme (\S+)/g)];
    assert.ok(appels.length >= 3, `${appels.length} appel(s) à xcodebuild avec un projet : la recherche ne les voit plus`);
    for (const [, projet, schema] of appels) {
      assert.ok(existsSync(`${IOS}/${projet}/project.pbxproj`), `le flux construit « ${projet} », absent de ${IOS}`);
      assert.ok(existsSync(`${IOS}/${projet}/xcshareddata/xcschemes/${schema}.xcscheme`),
        `le schéma « ${schema} » n'est pas partagé (xcshareddata) : il resterait sur le Mac qui l'a créé, et xcodebuild ne le trouverait pas sur la machine de GitHub`);
    }
    const duProjet = etapesDuFlux().filter((e) => /-project |ExportOptions\.plist/.test(e));
    assert.ok(duProjet.length >= 4, "les étapes qui partent du dossier du projet ne sont plus reconnues");
    for (const etape of duProjet) {
      assert.match(etape, new RegExp(`\\n {8}working-directory: ${IOS}\\n`), `une étape lit le projet sans partir de ${IOS} : ${etape.split("\n")[0].trim()}`);
    }
    const identifiant = /PRODUCT_BUNDLE_IDENTIFIER = ([^;]+);/.exec(readFileSync(`${IOS}/App.xcodeproj/project.pbxproj`, "utf8"))?.[1];
    const lances = [...y.matchAll(/simctl launch "\$UDID" ([\w.-]+)/g)].map((m) => m[1]);
    assert.ok(lances.length > 0, "le flux ne lance plus l'appli dans le simulateur : rien ne dit qu'elle démarre");
    assert.deepEqual([...new Set(lances)], [identifiant], "le flux lance une appli qui ne porte pas l'identifiant du projet");
  });

  await test("l'envoi à Apple ne part jamais seul ni d'une pull request, et la clé d'Apple reste hors de portée de npm", () => {
    const y = flux();
    assert.doesNotMatch(y, /pull_request_target/, "ce déclencheur donne les secrets du dépôt au code d'une pull request venue d'ailleurs");
    const declencheurs = [...(/\non:\n([\s\S]*?)\n(?=\S)/.exec(y)?.[1] ?? "").matchAll(/^ {2}(\w+):/gm)].map((m) => m[1]).sort();
    assert.deepEqual(declencheurs, ["pull_request", "workflow_dispatch"], "nouveau déclencheur : l'envoi peut-il partir sans la case cochée ?");
    assert.match(y, /\n {6}envoi:\n(?: {8}.*\n)* {8}default: false\n/, "la case « envoi » n'est plus décochée par défaut");
    const avecSecrets = tachesDuFlux().filter((t) => /secrets\./.test(t));
    assert.equal(avecSecrets.length, 1, "les secrets d'Apple sont lus par plus d'une tâche, ou par aucune");
    assert.match(avecSecrets[0], /\n {4}if: \$\{\{ github\.event_name == 'workflow_dispatch' && inputs\.envoi \}\}\n/,
      "la tâche qui lit les secrets ne dépend plus d'un lancement à la main, case « envoi » cochée");
    assert.match(avecSecrets[0], /\n {4}needs: controle\n/, "on enverrait à Apple une appli qui n'a été ni compilée ni lancée");
    for (const ligne of y.split("\n").filter((l) => /secrets\./.test(l))) {
      assert.match(ligne, /^ {10}\w+: \$\{\{ secrets\.\w+ \}\}$/, `secret posé ailleurs que dans l'environnement d'une étape : « ${ligne.trim()} »`);
    }
    const avecNpm = etapesDuFlux().filter((e) => /\bnp[mx] /.test(e));
    assert.ok(avecNpm.length >= 4, "les étapes qui lancent npm ne sont plus reconnues");
    for (const etape of avecNpm) {
      assert.doesNotMatch(etape, /secrets\./, "une étape qui lance npm reçoit la clé d'Apple : un paquet installé pourrait la lire");
    }
    assert.match(avecSecrets[0], /> "\$RUNNER_TEMP\/cle\/AuthKey\.p8"/, "la clé n'est plus écrite dans le dossier que la dernière étape efface");
    assert.match(avecSecrets[0], /\n {8}if: \$\{\{ always\(\) \}\}\n {8}run: rm -rf "\$RUNNER_TEMP\/cle"/, "la clé resterait sur la machine après un envoi en échec");
  });

  await test("chaque tâche qui installe la coquille prend d'abord le Node qu'exige Capacitor 8 (22 ; le reste du dépôt est en 20)", () => {
    const taches = tachesDuFlux().filter((t) => /\bnpm ci\b/.test(t));
    assert.ok(taches.length >= 2, "les tâches qui installent la coquille ne sont plus reconnues");
    for (const t of taches) {
      const version = /uses: actions\/setup-node@v\d+\n {8}with:\n {10}node-version: "?(\d+)/.exec(t)?.[1];
      assert.ok(Number(version) >= 22, `Node ${version ?? "non réglé"} : @capacitor/cli 8 exige Node 22 (son champ « engines »)`);
      assert.ok(t.indexOf("setup-node") < t.indexOf("npm ci"), "la coquille est installée avant que Node soit réglé");
    }
  });

  await test("les réglages d'export sont là où le flux les lit, et la notice nomme chaque secret à créer", () => {
    const y = flux();
    assert.match(y, /\n {10}cp ExportOptions\.plist /, "le flux ne lit plus ExportOptions.plist : relire ce test");
    const xml = readFileSync(`${IOS}/ExportOptions.plist`, "utf8").replace(/<!--[\s\S]*?-->/g, "");
    assert.equal(clePlist(xml, "method"), "app-store-connect", "l'export ne vise plus l'App Store");
    assert.equal(clePlist(xml, "signingStyle"), "automatic", "le flux signe avec -allowProvisioningUpdates, qui ne sert qu'à une signature automatique");
    assert.equal(clePlist(xml, "teamID"), undefined, "l'identifiant d'équipe vient de la variable du dépôt, pas de ce fichier");
    const attendus = [...new Set([...y.matchAll(/\$\{\{ (?:secrets|vars)\.(\w+) \}\}/g)].map((m) => m[1]))];
    assert.ok(attendus.length >= 4, "les secrets attendus par le flux ne sont plus reconnus");
    const notice = readFileSync("appli/README.md", "utf8");
    for (const nom of attendus) assert.ok(notice.includes(`\`${nom}\``), `${nom} n'est pas nommé dans appli/README.md : rien ne dit quoi créer dans GitHub`);
  });

  await test("une clé ou un certificat d'Apple posé dans le projet n'entre pas dans git (le dépôt est public)", () => {
    const regles = readFileSync(".gitignore", "utf8").split("\n").map((l) => l.trim());
    for (const regle of ["*.p8", "*.p12", "*.mobileprovision"]) assert.ok(regles.includes(regle), `« ${regle} » n'est plus écarté par .gitignore`);
    assert.deepEqual(regles.filter((l) => /^!.*(p8|p12|mobileprovision)/.test(l)), [], "une exception rouvre git à une clé d'Apple");
  });

  console.log("\nL'ÉCRAN D'ACHAT DE L'APPLI DIT CE QUE LE STORE FERA");

  await test("dans l'appli, le bouton d'achat ne promet aucun jour d'essai et la page ne parle pas de carte bancaire", () => {
    const src = codeNu("src/app/pricing/page.tsx");
    // Les jours d'essai restants sont le report que le paiement du SITE accorde (`joursEssaiStripe`) ;
    // le store, lui, prélève aux conditions de sa feuille d'achat.
    assert.equal((src.match(/libelleAbo\(\)/g) ?? []).length, 1, "le libellé du site est rendu à un autre endroit : l'appli le reçoit-elle ?");
    assert.match(src, /plan\.cle === "gratuit" \? plan\.cta : natif \? P\.ctaAbo : \(libelleAbo\(\) \?\? P\.ctaAbo\)/,
      "dans l'appli, le bouton annoncerait « Essai de N jours » alors que le store prélève à l'achat");
    // « Ta carte bancaire est demandée : l'abonnement est prélevé à la fin des jours d'essai » ne vaut que pour le site.
    assert.equal((src.match(/\{P\.apres\}/g) ?? []).length, 1, "le paragraphe d'après-essai est rendu plusieurs fois, ou plus du tout : relire ce test");
    assert.match(src, /\{!natif && <p [^>]*>\{P\.apres\}<\/p>\}/, "dans l'appli, la page dirait « ta carte bancaire est demandée » : faux pour un achat du store");
  });

  await test("dans l'appli, l'écran d'achat dit le renouvellement, où résilier, et donne les conditions et la confidentialité", () => {
    const src = codeNu("src/app/pricing/page.tsx");
    const debut = src.indexOf("{natif && (\n");
    const bloc = debut < 0 ? "" : src.slice(debut, src.indexOf("{!natif && <p", debut));
    assert.ok(bloc.length > 100, "le bloc affiché dans l'appli sous les formules a changé de forme : relire ce test");
    assert.match(bloc, /\{N\.note\[plateforme\]\}/, "la note du store (renouvellement, résiliation) n'est plus affichée");
    assert.match(bloc, /href="\/terms"/, "pas de lien vers les conditions d'utilisation à l'écran d'achat (règle 3.1.2 d'Apple)");
    assert.match(bloc, /href="\/confidentialite"/, "pas de lien vers la politique de confidentialité à l'écran d'achat (règle 3.1.2 d'Apple)");
    assert.match(src, /setPlateforme\(plateformeNative\(\) \?\? "ios"\)/, "la note affichée ne suit plus le store du téléphone");
    for (const l of LANGS) {
      const { ios, android } = ACHAT_NATIF[l.code].note;
      assert.ok(ios.includes("Apple") && ios.includes("24") && ios.includes("→"),
        `${l.code} : la note de l'iPhone ne dit plus le compte Apple, le délai de 24 heures ou le chemin de résiliation`);
      assert.doesNotMatch(ios, /google|android|play store/i, `${l.code} : la note de l'iPhone nomme une autre plateforme (refus d'Apple, règle 2.3.10)`);
      // « Google-Play-Konto » : l'allemand soude le nom.
      assert.ok(/Google[ -]Play/.test(android) && android.includes("→"), `${l.code} : la note d'Android ne dit plus le compte Google Play ou le chemin de résiliation`);
      assert.doesNotMatch(android, /apple|iphone|app store/i, `${l.code} : la note d'Android nomme une autre plateforme`);
    }
  });

  await test("dans l'appli, les réglages n'affichent pas les prix du site (le store facture les siens)", () => {
    const src = codeNuJsx("src/components/profile/ProfileSettings.tsx");
    assert.equal((src.match(/euros\(PRIX_AFFICHES\[/g) ?? []).length, 2, "un prix du site est affiché à un autre endroit des réglages : est-il masqué dans l'appli ?");
    const prix = src.indexOf("euros(PRIX_AFFICHES[");
    const rangee = src.lastIndexOf('(["premium"] as const).map(', prix);
    assert.ok(prix > 0 && rangee > 0, "la carte des formules a changé de forme : relire ce test");
    const avant = src.slice(0, rangee);
    assert.match(avant.slice(avant.lastIndexOf("<div ")), /^<div data-hors-appli /, "les prix du site s'affichent dans l'appli, où le store facture les siens");
  });

  await test("supprimer son compte : un abonné apprend que l'abonnement pris dans l'appli ne s'arrête pas avec lui", () => {
    const src = codeNuJsx("src/components/settings/SettingsView.tsx");
    assert.match(src, /\{tier !== "free" && <p [^>]*>\{t\("set\.danger\.store"\)\}<\/p>\}/, "l'écran de suppression ne prévient plus un abonné");
    for (const l of LANGS) {
      const texte = T[l.code]["set.danger.store"] ?? "";
      assert.ok(texte.length > 80, `${l.code} : l'avertissement manque`);
      assert.doesNotMatch(texte, /google|android|apple|iphone/i, `${l.code} : l'avertissement nomme une plateforme, alors qu'il s'affiche aussi dans l'appli de l'autre (règle 2.3.10)`);
    }
    // Ce que la phrase promet du site doit rester vrai : la suppression résilie l'abonnement Stripe.
    assert.match(codeNu("src/app/api/account/delete/route.ts"), /stripe\.subscriptions\.cancel\(abonnement/, "la suppression ne résilie plus l'abonnement du site : l'avertissement mentirait");
  });

  await test("les badges « télécharger l'appli » ne s'affichent pas dans l'appli", () => {
    assert.match(codeNu("src/components/layout/StoreBadges.tsx"), /return \(\s*<div data-hors-appli className=/,
      "dans l'appli iPhone, le badge de l'autre boutique vaut un refus (règle 2.3.10)");
  });

  await test("dans l'appli, la résiliation d'un abonnement des stores ne donne que le chemin du store du téléphone", () => {
    const src = codeNuJsx("src/components/profile/ProfileSettings.tsx");
    // La phrase du site donne les deux chemins (« sur iPhone… ; sur Android… ») : masquée dans l'appli.
    assert.equal((src.match(/tr\("resil\.store"\)/g) ?? []).length, 1, "la phrase aux deux boutiques est rendue à un autre endroit : y est-elle masquée dans l'appli ?");
    assert.match(src, /<p data-hors-appli [^>]*>\{tr\("resil\.store"\)\}<\/p>/, "dans l'appli iPhone, le profil nommerait Android et le Play Store (refus d'Apple, règle 2.3.10)");
    assert.match(src, /\{plateforme && <p [^>]*>\{\(ACHAT_NATIF\[lang as Lang\] \?\? ACHAT_NATIF\.fr\)\.resilier\[plateforme\]\}<\/p>\}/,
      "dans l'appli, plus rien ne dit où résilier un abonnement pris par l'achat intégré");
    assert.match(src, /const plateforme = usePlateformeNative\(\);/, "le profil ne demande plus le store du téléphone");
    assert.match(codeNu("src/lib/natif/useAppli.ts"), /useEffect\(\(\) => \{ setPlateforme\(plateformeNative\(\)\); \}, \[\]\)/,
      "le store du téléphone n'est plus lu après le montage : le chemin affiché serait figé");
    for (const l of LANGS) {
      const { ios, android } = ACHAT_NATIF[l.code].resilier;
      assert.ok(ios.includes("iPhone") && ios.includes("→"), `${l.code} : le chemin de résiliation de l'iPhone manque`);
      assert.doesNotMatch(ios, /google|android|play store/i, `${l.code} : la résiliation de l'iPhone nomme une autre plateforme (refus d'Apple, règle 2.3.10)`);
      assert.ok(android.includes("Play Store") && android.includes("→"), `${l.code} : le chemin de résiliation d'Android manque`);
      assert.doesNotMatch(android, /apple|iphone|app store/i, `${l.code} : la résiliation d'Android nomme une autre plateforme`);
    }
  });

  await test("dans l'appli, un abonné a un lien direct vers les abonnements de son store (suppression du compte, résiliation)", () => {
    // L'aide d'Apple recommande ce lien là où l'on supprime son compte (règle 5.1.1(v)) : supprimer
    // le compte n'arrête pas un abonnement pris par l'achat intégré.
    assert.equal(GESTION_ABONNEMENTS.ios, "https://apps.apple.com/account/subscriptions", "le lien de l'iPhone ne mène plus à la page d'Apple");
    assert.equal(GESTION_ABONNEMENTS.android, "https://play.google.com/store/account/subscriptions", "le lien d'Android ne mène plus à la page de Google Play");
    const reglages = codeNuJsx("src/components/settings/SettingsView.tsx");
    assert.match(reglages, /\{tier !== "free" && plateforme && <a href=\{GESTION_ABONNEMENTS\[plateforme\]\}[^>]*>\{\(ACHAT_NATIF\[lang as Lang\] \?\? ACHAT_NATIF\.fr\)\.gerer\}/,
      "l'écran de suppression du compte n'a plus de lien vers les abonnements du store");
    assert.match(reglages, /const plateforme = usePlateformeNative\(\);/, "les réglages ne demandent plus le store du téléphone");
    assert.match(codeNuJsx("src/components/profile/ProfileSettings.tsx"), /\{plateforme && <a href=\{GESTION_ABONNEMENTS\[plateforme\]\}[^>]*>\{\(ACHAT_NATIF\[lang as Lang\] \?\? ACHAT_NATIF\.fr\)\.gerer\}<\/a>\}/,
      "la carte de résiliation du profil n'a plus de lien vers les abonnements du store");
    for (const l of LANGS) {
      const gerer = ACHAT_NATIF[l.code].gerer;
      assert.ok(gerer.length > 8, `${l.code} : le texte du lien manque`);
      assert.doesNotMatch(gerer, /apple|iphone|app store|google|android|play/i, `${l.code} : le lien nomme un store, alors qu'il s'affiche dans les deux applis (règle 2.3.10)`);
    }
  });

  await test("la boutique ne nomme pas l'autre plateforme (elle s'affiche dans l'appli iPhone)", () => {
    // 03/12/2026 : deux montres Samsung portaient l'étiquette « Android », visible sur iPhone (règle 2.3.10).
    // ShoppingHub (le catalogue simulé, qui portait ces étiquettes) est supprimé depuis le 17/12/2026 :
    // la boutique, ce sont désormais ces trois composants.
    for (const f of ["GearHub", "FicheModele", "PrixOffre"]) {
      assert.doesNotMatch(codeNu(`src/components/shop/${f}.tsx`), /"Android"/, `une étiquette « Android » est revenue dans la boutique (${f})`);
    }
  });

  await test("dans l'appli, le capteur cardio Bluetooth n'est pas proposé (la fenêtre web d'une appli ne l'a pas)", () => {
    const src = codeNuJsx("src/components/ghost-runner/GhostRunner.tsx");
    // Chaque bouton est pris de son ouverture à sa classe. `onClick` reste le premier attribut :
    // `tests/mobile.test.ts` reconnaît ces mêmes boutons à ce début-là.
    const boutons = src.match(/<button[^>]*onClick=\{connectHrSensor\}[^>]*?className=/g) ?? [];
    assert.ok(boutons.length >= 3, "les boutons du capteur cardio ne sont plus reconnus : relire ce test");
    for (const b of boutons) assert.match(b, /\sdata-hors-appli\s/, "un bouton du capteur Bluetooth s'affiche dans l'appli, où il échoue à chaque appui");
    // Aucun autre chemin vers la connexion : la fonction, et ses boutons marqués.
    assert.equal((src.match(/\bconnectHrSensor\b/g) ?? []).length, boutons.length + 1, "le capteur cardio se connecte par un autre chemin que ses boutons : est-il masqué dans l'appli ?");
  });

  console.log("\nLA FICHE DU STORE");

  await test("la fiche du store tient dans les limites d'Apple, avec les identifiants, les prix et l'essai du code", () => {
    const fiche = readFileSync("appli/store/fiche-app-store.md", "utf8").replace(/ | /g, " ");
    const textes = [...fiche.matchAll(/^#### (.+?) \(≤ (\d+)( octets)?\)\n\n```\n([\s\S]*?)\n```/gm)];
    // Cinq par langue (pas de « Nouveautés » : App Store Connect n'a pas ce champ pour la version 1.0), et les notes d'examen.
    // Cinq langues depuis le 03/12/2026 (allemand, espagnol et portugais ajoutés) : 5 × 5 + 1.
    assert.equal(textes.length, 26, `${textes.length} texte(s) reconnu(s) dans la fiche, 26 attendus (cinq par langue pour cinq langues, et les notes d'examen)`);
    for (const [, titre, limite, octets, contenu] of textes) {
      assert.ok(contenu.trim().length > 0, `« ${titre} » est vide`);
      const taille = octets ? Buffer.byteLength(contenu, "utf8") : Math.max([...contenu].length, contenu.length);
      assert.ok(taille <= Number(limite), `« ${titre} » : ${taille} pour ${limite}${octets ?? ""} admis par App Store Connect`);
    }
    // App Store Connect veut des mots-clés séparés par des virgules, chacun de plus de deux caractères.
    const motsCles = textes.filter(([, titre]) => /^(Mots-clés|Keywords)\b/.test(titre));
    assert.equal(motsCles.length, 5, `${motsCles.length} liste(s) de mots-clés reconnue(s), 5 attendues (une par langue)`);
    for (const [, titre, , , contenu] of motsCles) {
      const courts = contenu.split(",").map((m) => m.trim()).filter((m) => [...m].length <= 2);
      assert.deepEqual(courts, [], `« ${titre} » : mot-clé de deux caractères ou moins, refusé par App Store Connect`);
    }
    // Un identifiant de produit différent de celui du code = un achat payé qui n'ouvre rien.
    const produits = Object.values(PRODUITS_STORES).flatMap((p) => Object.values(p));
    const cites = [...new Set([...fiche.matchAll(/`(fr\.pacevo\.\w+\.(?:mois|an))`/g)].map((m) => m[1]))];
    assert.deepEqual(cites.sort(), [...produits].sort(), "les identifiants de produit de la fiche ne sont pas ceux de lib/billing/stores");
    // Les prix : ceux de lib/billing/prix sur la ligne de chaque produit, et aucun autre montant dans la fiche.
    const enEuros = (centimes: number) => `${(centimes / 100).toFixed(2).replace(".", ",")} €`;
    const formules = ["premium"] as const;
    const periodes = ["mois", "an"] as const;
    for (const f of formules) for (const p of periodes) {
      const ligne = fiche.split("\n").find((l) => l.includes(`\`${PRODUITS_STORES[f][p]}\``)) ?? "";
      assert.ok(ligne.includes(`| ${enEuros(PRIX_AFFICHES[f][p])} |`), `${f}/${p} : la fiche n'affiche pas le prix du site (${enEuros(PRIX_AFFICHES[f][p])})`);
    }
    const admis = new Set(formules.flatMap((f) => periodes.map((p) => enEuros(PRIX_AFFICHES[f][p]))));
    assert.deepEqual((fiche.match(/\d+,\d{2} €/g) ?? []).filter((m) => !admis.has(m)), [], "un montant de la fiche n'est pas un prix de lib/billing/prix");
    // L'essai annoncé dans les deux descriptions.
    assert.equal(JOURS_ESSAI, 7, "la durée de l'essai a changé : corriger « sept jours » et « seven days » dans la fiche du store, puis ce test");
    assert.match(fiche, /\nÀ la création du compte, sept jours des fonctions Premium sont offerts, sans achat\./, "la description française n'annonce plus l'essai");
    assert.match(fiche, /\nWhen you create your account, you get seven days of the Premium features, with no purchase\./, "la description anglaise n'annonce plus l'essai");
    assert.match(fiche, /\nMit der Erstellung des Kontos bekommst du sieben Tage lang die Premium-Funktionen, ohne Kauf\./, "la description allemande n'annonce plus l'essai");
    assert.match(fiche, /\nAl crear tu cuenta tienes siete días de las funciones Premium, sin ninguna compra\./, "la description espagnole n'annonce plus l'essai");
    assert.match(fiche, /\nAo criares a tua conta tens sete dias das funções Premium, sem qualquer compra\./, "la description portugaise n'annonce plus l'essai");
    // Chaque description renvoie aux conditions et à la confidentialité (règle 3.1.2 d'Apple).
    const descriptions = textes.filter(([, titre]) => /^Description\b/.test(titre));
    assert.equal(descriptions.length, 5);
    for (const [, , , , contenu] of descriptions) {
      assert.ok(contenu.includes("https://pacevo.fr/terms") && contenu.includes("https://pacevo.fr/confidentialite"), "une description sans le lien des conditions ou de la confidentialité");
    }
  });

  await test("règle 2.3.10 : les conditions (ouvertes depuis l'écran d'achat de l'appli) ne nomment aucune plateforme", () => {
    // Le 03/12/2026 elles disaient « l'application iOS ou Android … App Store ou Google Play »,
    // dans les cinq langues, sur une page que l'appli affiche.
    const legal = readFileSync("src/app/legalI18n.ts", "utf8");
    assert.doesNotMatch(legal, /Android|Google[ -]Play|\biOS\b|App[ -]Store/, "une plateforme est nommée dans les textes légaux");
    for (const phrase of ["la gestion des abonnements du store de ton téléphone", "subscription settings of your phone's store",
      "Abo-Verwaltung des Stores deines Telefons", "la tienda de tu teléfono", "da loja do teu telemóvel"]) {
      assert.ok(legal.includes(phrase), `le chemin de résiliation de l'appli a disparu : « ${phrase} »`);
    }
  });

  console.log("\nLE PROJET ANDROID (03/12/2026)");

  await test("Android : le manifeste garde les réglages exigés par Google Play et RevenueCat", () => {
    const m = readFileSync("appli/android/app/src/main/AndroidManifest.xml", "utf8").replace(/<!--[\s\S]*?-->/g, "");
    // singleTask annule un achat quand on revient dans l'appli pendant la validation de la banque.
    assert.match(m, /android:launchMode="singleTop"/, "launchMode n'est plus singleTop");
    // La sauvegarde Android emporterait les cookies de session de la WebView.
    assert.match(m, /android:allowBackup="false"/, "sauvegarde Android réactivée");
    // Le module GPS déclare le GPS requis : l'appli serait cachée aux appareils sans GPS.
    assert.match(m, /<uses-feature\s+android:name="android\.hardware\.location\.gps"\s+android:required="false"\s+tools:replace="android:required"\s*\/>/, "GPS de nouveau requis");
    assert.match(m, /xmlns:tools="http:\/\/schemas\.android\.com\/tools"/, "tools:replace sans son espace de noms : la fusion échoue");
    // Localisation en arrière-plan : déclaration lourde chez Google ; le service de premier plan suffit.
    assert.doesNotMatch(m, /ACCESS_BACKGROUND_LOCATION/, "localisation en arrière-plan demandée");
    assert.match(m, /<uses-permission android:name="com\.google\.android\.gms\.permission\.AD_ID" tools:node="remove" \/>/, "l'identifiant publicitaire n'est plus retiré du manifeste");
    // Android 7 à 8.1 permettent le HTTP en clair par défaut ; allowNavigation ne regarde que l'hôte.
    assert.match(m, /android:usesCleartextTraffic="false"/, "le HTTP en clair est de nouveau permis (Android 7 à 8.1)");
    const icone = m.match(/default_notification_icon"\s+android:resource="@drawable\/(\w+)"/)?.[1];
    assert.ok(icone && existsSync(`appli/android/app/src/main/res/drawable-mdpi/${icone}.png`), "icône de notification absente");
    // Le module GPS ouvre son service aux autres applis : il est refermé (relecture de @Architect).
    assert.match(m, /<service\s+android:name="com\.equimaps\.capacitor_background_geolocation\.BackgroundGeolocationService"\s+android:exported="false"\s+tools:replace="android:exported"\s*\/>/, "service GPS de nouveau ouvert aux autres applis");
  });

  await test("Android : ni clé de signature ni configuration Firebase dans le dépôt public, ni à portée de Gradle", () => {
    const ign = readFileSync("appli/android/.gitignore", "utf8").split("\n").map((l) => l.trim());
    for (const motif of ["*.jks", "*.keystore", "app/google-services.json"]) assert.ok(ign.includes(motif), `${motif} n'est plus exclu de git (appli/android)`);
    const ignAppli = readFileSync("appli/.gitignore", "utf8").split("\n").map((l) => l.trim());
    for (const motif of ["*.jks", "*.keystore", "*.p12", "*.pfx", "*.p8", "keystore.properties", "**/google-services.json", "*service-account*.json"]) assert.ok(ignAppli.includes(motif), `${motif} n'est plus exclu de git (appli)`);
    // À la RACINE aussi : `keytool` écrit la clé dans le dossier courant (@Architect, 03/12/2026).
    const ignRacine = readFileSync(".gitignore", "utf8").split("\n").map((l) => l.trim());
    for (const motif of ["*.jks", "*.keystore", "google-services.json"]) assert.ok(ignRacine.includes(motif), `${motif} n'est plus exclu de git à la racine du dépôt`);
    assert.deepEqual(ignRacine.filter((l) => /^!.*(jks|keystore|google-services)/.test(l)), [], "une exception rouvre git à une clé Android");
    // Gradle exécute le code des modules npm : aucune signature ni aucun mot de passe chez lui,
    // ni dans le module de l'appli, ni à la racine, ni dans ses propriétés.
    for (const f of ["appli/android/build.gradle", "appli/android/gradle.properties"]) {
      assert.doesNotMatch(readFileSync(f, "utf8").replace(/^\s*(\/\/|#).*$/gm, ""), /signingConfig|storePassword|keyPassword|storeFile|getenv|KEYSTORE/i, `${f} lit de nouveau la clé de signature`);
    }
    const g = readFileSync("appli/android/app/build.gradle", "utf8").replace(/\/\/.*$/gm, "");
    assert.doesNotMatch(g, /signingConfig|storePassword|keyPassword|getenv/, "Gradle lit de nouveau la clé de signature");
    // Chaque envoi à Google Play exige un numéro de version plus grand : il vient du flux.
    assert.match(g, /versionCode\(\(project\.findProperty\("pacevoVersionCode"\)/, "numéro de version figé dans le fichier");
    const flux = readFileSync(".github/workflows/appli-android.yml", "utf8");
    // pipefail : sans lui, `contrôle | tail` rend toujours 0.
    assert.match(flux, /^defaults:\n {2}run:\n {4}shell: bash$/m, "les contrôles du flux ne sont plus en pipefail");
    const controle = flux.slice(flux.indexOf("\n  controle:"), flux.indexOf("\n  signe:"));
    assert.ok(controle.length > 0 && !/secrets\./.test(controle), "la tâche de contrôle des pull requests voit un secret");
    assert.match(controle, /ACCESS_BACKGROUND_LOCATION/, "le flux ne contrôle plus le manifeste fusionné");
    assert.match(controle, /if grep -q 'com\.google\.android\.gms\.permission\.AD_ID' <<< "\$plat"; then [^\n]*ko=1; fi/, "le flux ne refuse plus l'identifiant publicitaire");
    // Une relance garde le même numéro d'exécution : sans la tentative, Google Play refuserait l'AAB.
    assert.match(controle, /GITHUB_RUN_NUMBER \* 10 \+ GITHUB_RUN_ATTEMPT/, "numéro de version identique d'une relance à l'autre");
    // La tâche qui voit la clé n'exécute que jarsigner : ni dépôt, ni npm, ni Gradle.
    const signe = flux.slice(flux.indexOf("\n  signe:"));
    assert.ok(signe.length > 10, "tâche de signature introuvable");
    assert.doesNotMatch(signe, /actions\/checkout|npm |npx |gradlew/, "la tâche de signature exécute du code du dépôt ou de npm à côté de la clé");
    assert.match(signe, /if ! grep -q '\^jar verified\\\.'/, "la signature n'est plus vérifiée (« jar verified. »)");
    // Gardes de la tâche qui lit la clé (relecture de @Architect, second tour) : jamais sur une
    // pull request, jamais sans contrôle préalable, clé effacée quoi qu'il arrive.
    const sansCommentaires = flux.split("\n").filter((x) => !/^\s*#/.test(x)).join("\n");
    const declencheurs = sansCommentaires.slice(sansCommentaires.indexOf("\non:\n"), sansCommentaires.indexOf("\npermissions:"));
    assert.deepEqual([...declencheurs.matchAll(/^ {2}(\w+):/gm)].map((d) => d[1]), ["pull_request", "workflow_dispatch"], "déclencheurs du flux changés");
    assert.doesNotMatch(flux, /pull_request_target/, "pull_request_target : une pull request verrait les secrets");
    assert.match(declencheurs, /signer:\n[\s\S]*?default: false/, "la case « signer » est cochée par défaut");
    assert.ok(!/secrets\./.test(sansCommentaires.slice(0, sansCommentaires.indexOf("\n  signe:"))), "un secret est lu hors de la tâche de signature");
    assert.match(signe, /^ {4}needs: controle$/m, "la signature n'attend plus le contrôle");
    assert.match(signe, /^ {4}if: \$\{\{ github\.event_name == 'workflow_dispatch' && inputs\.signer \}\}$/m, "la tâche de signature peut tourner hors d'un lancement à la main");
    const lignesSecrets = sansCommentaires.split("\n").filter((x) => /secrets\./.test(x));
    assert.ok(lignesSecrets.length === 4 && lignesSecrets.every((x) => /^ {10}\w+: \$\{\{ secrets\.\w+ \}\}$/.test(x)), "un secret n'est plus posé dans l'env d'une seule étape");
    assert.match(signe, /if: \$\{\{ always\(\) \}\}\n {8}run: rm -rf "\$RUNNER_TEMP\/cle"/, "la clé n'est plus effacée en fin de tâche");
    assert.match(controle, /^ {10}exit \$ko$/m, "le contrôle du manifeste ne fait plus échouer le flux");
    // Secrets dans un environnement limité à main, jamais au niveau du dépôt : sinon tout flux
    // d'une autre branche les lit (relecture de @Architect, troisième tour).
    assert.match(signe, /^ {4}environment: google-play$/m, "la tâche de signature n'est plus dans l'environnement « google-play »");
    // `cap sync` qui modifie un fichier suivi : on compilerait autre chose que ce qui a été relu.
    assert.match(controle, /::error::« cap sync » a modifié des fichiers suivis par git[^\n]*\n {12}exit 1/, "une dérive de « cap sync » ne fait plus échouer le flux");
  });

  await test("fiche Google Play : titres (≤ 30) et descriptions courtes (≤ 80) dans les cinq langues, longueurs exactes", () => {
    const fiche = readFileSync("appli/store/fiche-google-play.md", "utf8");
    for (const [titre, max] of [["#### Titre (≤ 30)", 30], ["#### Description courte (≤ 80)", 80]] as const) {
      const debut = fiche.indexOf(titre);
      assert.ok(debut >= 0, `section « ${titre} » introuvable`);
      const bloc = fiche.slice(debut, fiche.indexOf("\n####", debut + titre.length));
      const lignes = [...bloc.matchAll(/^\| (\w\w) \| `([^`]+)` \| (\d+) \|$/gm)];
      assert.deepEqual(lignes.map((l) => l[1]), ["fr", "en", "de", "es", "pt"], `${titre} : il manque une langue`);
      for (const [, l, texte, n] of lignes) {
        const long = [...texte].length;
        assert.equal(long, Number(n), `${titre} ${l} : ${long} caractères, la fiche en annonce ${n}`);
        assert.ok(long <= max, `${titre} ${l} : ${long} caractères, au-delà de ${max}`);
        assert.doesNotMatch(texte, /Garmin|Suunto|COROS|Polar|Apple|Strava/i, `${titre} ${l} : une marque nommée`);
        assert.doesNotMatch(texte, /’/, `${titre} ${l} : apostrophe courbe (la fiche App Store est en apostrophe droite)`);
      }
    }
  });

  await test("fiche Google Play : descriptions longues écrites en entier, sans promesse que l'Android ne tient pas", () => {
    // Relecture de @Maestro (03/12/2026) : des « consignes de retouche » échappaient à tout
    // contrôle, et une retouche partielle laissait « téléphone en poche ».
    const fiche = readFileSync("appli/store/fiche-google-play.md", "utf8");
    const debut = fiche.indexOf("#### Description longue (≤ 4000)");
    assert.ok(debut >= 0, "section des descriptions longues introuvable");
    const section = fiche.slice(debut, fiche.indexOf("\n## ", debut));
    const blocs = [...section.matchAll(/^##### (\w\w)\n\n```\n([\s\S]*?)\n```$/gm)];
    assert.deepEqual(blocs.map((b) => b[1]), ["fr", "en", "de", "es", "pt"], "il manque la description longue d'une langue");
    const avertissement: Record<string, string> = {
      fr: "Pacevo ne diagnostique, ne traite, ne guérit ni ne prévient aucune maladie.",
      en: "Pacevo does not diagnose, treat, cure or prevent any medical condition.",
      de: "Pacevo dient nicht der Diagnose, Behandlung, Heilung oder Vorbeugung von Krankheiten.",
      es: "Pacevo no diagnostica, trata, cura ni previene ninguna enfermedad.",
      pt: "A Pacevo não diagnostica, não trata, não cura nem previne nenhuma doença.",
    };
    for (const [, l, texte] of blocs) {
      assert.ok([...texte].length <= 4000, `${l} : ${[...texte].length} caractères, au-delà de 4000`);
      // Les notifications Android ne sont pas codées ; l'écran éteint n'est pas garanti.
      // « Mitteilung » : le mot de la description allemande d'Apple (relecture de @Maestro).
      assert.doesNotMatch(texte, /notification|Benachrichtigung|Mitteilung|notificación|notificação|\bpush\b/i, `${l} : promet des notifications`);
      assert.doesNotMatch(texte, /verrouill|locked|gesperrt|bloquead|en poche|in your pocket|in der Tasche|bolsillo|no bolso|écran éteint|screen off|Bildschirm aus|pantalla apagada|ecrã desligado|tela desligada/i, `${l} : promet l'enregistrement écran éteint`);
      // Règles d'Apple : jamais sur Google Play.
      assert.doesNotMatch(texte, /\bApple\b|24 (heures|hours|Stunden|horas)/, `${l} : clause ou nom d'Apple recopié`);
      assert.ok(texte.includes(avertissement[l]), `${l} : avertissement de santé de Google absent`);
      assert.ok(texte.includes("https://pacevo.fr/terms") && texte.includes("https://pacevo.fr/confidentialite"), `${l} : lien des conditions ou de la confidentialité absent`);
      // Paiement et résiliation : le texte Android de l'appli, mot pour mot (une seule source).
      assert.ok(texte.includes(ACHAT_NATIF[l as keyof typeof ACHAT_NATIF].note.android), `${l} : le paragraphe d'abonnement n'est plus le texte Android de l'appli (achatI18n.ts)`);
    }
  });

  await test("Android : l'ancien pont de Capacitor est fermé dans le code (configuration, adresse, vieille WebView) ; la preuve sur appareil reste à faire", () => {
    // Il expose le pont natif (achats, GPS) à toutes les iframes de la page, sans contrôle
    // d'origine (relecture de @Architect, 03/12/2026). Mesurer d'abord la coupure du GPS.
    assert.doesNotMatch(readFileSync("appli/capacitor.config.ts", "utf8"), /useLegacyBridge/, "ancien pont de Capacitor activé");
    // Coupé dans la configuration ne suffit pas (relecture de @Architect, troisième tour) : une
    // règle d'origine refusée par la WebView y ramène AUSSI, en silence (`MessageHandler`). Avec
    // sa barre finale (protection iOS), « https://pacevo.fr/ » est hors du format des règles
    // (SCHEME "://" HOSTNAME [":" PORT]) : le crochet la retire dans la copie Android, et le flux
    // relit la copie produite. Ce test lit du code ; la preuve sur appareil reste à faire
    // (`typeof window.androidBridge.addEventListener === "function"`, fiche Google Play § 8).
    const pkg = JSON.parse(readFileSync("appli/package.json", "utf8"));
    assert.equal(pkg.scripts?.["capacitor:copy:after"], "node scripts/adresse-android.cjs", "le crochet qui retire la barre finale sur Android n'est plus branché");
    const crochet = readFileSync("appli/scripts/adresse-android.cjs", "utf8");
    assert.match(crochet, /if \(process\.env\.CAPACITOR_PLATFORM_NAME !== "android"\) process\.exit\(0\);/, "le crochet toucherait une autre plateforme que l'Android");
    assert.match(crochet, /conf\.server\.url = "https:\/\/pacevo\.fr";/, "le crochet ne pose plus l'adresse sans barre");
    const flux = readFileSync(".github/workflows/appli-android.yml", "utf8");
    assert.match(flux, /if \[ "\$url" != "https:\/\/pacevo\.fr" \]; then [^\n]*exit 1; fi/, "le flux ne vérifie plus l'adresse de la copie Android");
    // Toutes les règles d'origine (adresse ET allowNavigation) : une seule refusée suffit au repli.
    // Les trois sources de règles de Bridge.setAllowedOriginRules : l'origine locale, l'adresse, allowNavigation.
    assert.match(flux, /const regles = \[local, c\.server\.url, \.\.\.\(c\.server\.allowNavigation \|\| \[\]\)/, "le flux ne contrôle plus toutes les règles d'origine (locale, adresse, allowNavigation)");
    assert.match(flux, /if \(ko\.length\) \{[^\n]*process\.exit\(1\); \}/, "une règle d'origine hors format ne fait plus échouer le flux");
    // Seconde cause du repli : une WebView sans WEB_MESSAGE_LISTENER. Le pont n'est pas créé.
    const main = readFileSync("appli/android/app/src/main/java/fr/pacevo/app/MainActivity.java", "utf8");
    assert.match(main, /protected void load\(\) \{\s*if \(!WebViewFeature\.isFeatureSupported\(WebViewFeature\.WEB_MESSAGE_LISTENER\)\) \{[\s\S]*?return;\s*\}\s*super\.load\(\);/, "une WebView sans WEB_MESSAGE_LISTENER ouvrirait l'ancien pont (garde de MainActivity retirée)");
    assert.match(readFileSync("appli/android/app/build.gradle", "utf8"), /implementation "androidx\.webkit:webkit:\$androidxWebkitVersion"/, "WebViewFeature n'est plus une dépendance de l'appli");
    // Même mécanisme, autres portes : deux interfaces des modules de base, sans contrôle d'origine.
    const apres = main.slice(main.indexOf("super.load();"));
    for (const nom of ["CapacitorCookiesAndroidInterface", "CapacitorHttpAndroidInterface"]) {
      assert.ok(apres.includes(`bridge.getWebView().removeJavascriptInterface("${nom}");`), `${nom} n'est plus retirée après la création du pont`);
    }
    assert.match(flux, /connues=\$\(printf '%s\\n' MessageHandler\.java CapacitorHttp\.java CapacitorCookies\.java \| sort\)/, "le flux ne recense plus les interfaces JavaScript de Capacitor");
    assert.match(flux, /if \[ "\$trouvees" != "\$connues" \]; then [^\n]*exit 1; fi/, "une interface JavaScript inconnue de Capacitor ne fait plus échouer le flux");
    for (const dossier of ["values", "values-fr", "values-de", "values-es", "values-pt"]) {
      assert.match(readFileSync(`appli/android/app/src/main/res/${dossier}/strings.xml`, "utf8"), /<string name="webview_trop_ancienne">[^<]*Android System WebView[^<]*<\/string>/, `${dossier} : message « mettre à jour la WebView » absent`);
    }
  });

  console.log("\nAVANT LA SOUMISSION : MANIFESTE DE CONFIDENTIALITÉ (17/12/2026)");

  // Les valeurs admises par Apple (documentation « NSPrivacyCollectedDataType » et
  // « NSPrivacyCollectedDataTypePurposes », relue le 17/12/2026) : une valeur inventée casse le
  // rapport de confidentialité de Xcode sans aucune erreur.
  const TYPES_APPLE = ["Name", "EmailAddress", "PhoneNumber", "PhysicalAddress", "OtherUserContactInfo", "Health", "Fitness",
    "PaymentInfo", "CreditInfo", "OtherFinancialInfo", "PreciseLocation", "CoarseLocation", "SensitiveInfo", "Contacts",
    "EmailsOrTextMessages", "PhotosorVideos", "AudioData", "GameplayContent", "CustomerSupport", "OtherUserContent",
    "BrowsingHistory", "SearchHistory", "UserID", "DeviceID", "PurchaseHistory", "ProductInteraction", "AdvertisingData",
    "OtherUsageData", "CrashData", "PerformanceData", "OtherDiagnosticData", "EnvironmentScanning", "Hands", "Head", "OtherDataTypes"]
    .map((t) => "NSPrivacyCollectedDataType" + t);
  const FINALITES_APPLE = ["ThirdPartyAdvertising", "DeveloperAdvertising", "Analytics", "ProductPersonalization", "AppFunctionality", "Other"]
    .map((f) => "NSPrivacyCollectedDataTypePurpose" + f);
  const MANIFESTE = `${IOS}/App/PrivacyInfo.xcprivacy`;
  /** Les dictionnaires d'un tableau du manifeste (un niveau d'imbrication suffit ici). */
  const dictsDe = (xml: string, cle: string) => {
    const bloc = new RegExp(`<key>${cle}</key>\\s*<array>([\\s\\S]*?)</array>\\s*(?:<key>|</dict>\\s*</plist>)`).exec(xml)?.[1] ?? "";
    return [...bloc.matchAll(/<dict>([\s\S]*?)<\/dict>/g)].map((m) => m[1]);
  };

  await test("le manifeste de confidentialité : aucun suivi, les données de la section 7 de la fiche, liées au compte, finalités d'Apple", () => {
    assert.ok(existsSync(MANIFESTE), "PrivacyInfo.xcprivacy manque : App Store Connect le réclame (données collectées, API à motif requis)");
    const xml = readFileSync(MANIFESTE, "utf8");
    assert.equal(clePlist(xml, "NSPrivacyTracking"), false, "le manifeste déclare un suivi publicitaire (« tracking ») : la fiche dit non");
    assert.match(xml, /<key>NSPrivacyTrackingDomains<\/key>\s*<array\/>/, "des domaines de suivi sont déclarés");
    const donnees = dictsDe(xml, "NSPrivacyCollectedDataTypes");
    const types = donnees.map((d) => /<key>NSPrivacyCollectedDataType<\/key>\s*<string>([^<]+)<\/string>/.exec(d)?.[1] ?? "?");
    // Ce que demande la section 7 de appli/store/fiche-app-store.md (santé et forme, position
    // précise, photos, identifiant, achats, contenu, diagnostic, et le reste de son tableau).
    for (const t of ["Health", "Fitness", "PreciseLocation", "CoarseLocation", "PhotosorVideos", "UserID", "PurchaseHistory",
      "OtherUserContent", "EmailsOrTextMessages", "CustomerSupport", "OtherDiagnosticData", "Name", "EmailAddress", "SensitiveInfo", "Contacts",
      "OtherDataTypes"]) {
      assert.ok(types.includes("NSPrivacyCollectedDataType" + t), `${t} manque au manifeste, alors que la section 7 de la fiche le déclare`);
    }
    // 22/12/2026 : l'appli n'est plus mesurée (components/Visite), donc ni pages vues ni finalité « Statistiques » pour le lieu.
    assert.ok(!types.includes("NSPrivacyCollectedDataTypeProductInteraction"), "le manifeste déclare une mesure d'audience que l'appli ne fait plus");
    assert.doesNotMatch(donnees[types.indexOf("NSPrivacyCollectedDataTypeCoarseLocation")], /PurposeAnalytics/);
    assert.equal(new Set(types).size, types.length, "un type de donnée est déclaré deux fois");
    const fiche = readFileSync("appli/store/fiche-app-store.md", "utf8");
    assert.match(fiche, /\*\*Suivi publicitaire \(« tracking »\) : non\.\*\*/, "la fiche ne dit plus « pas de suivi » : relire le manifeste");
    for (const [i, d] of donnees.entries()) {
      assert.ok(TYPES_APPLE.includes(types[i]), `type inconnu d'Apple : ${types[i]}`);
      assert.match(d, /<key>NSPrivacyCollectedDataTypeLinked<\/key>\s*<true\/>/, `${types[i]} : non lié au compte, alors que la fiche le dit lié`);
      assert.match(d, /<key>NSPrivacyCollectedDataTypeTracking<\/key>\s*<false\/>/, `${types[i]} : servirait au suivi`);
      const finalites = [.../<key>NSPrivacyCollectedDataTypePurposes<\/key>\s*<array>([\s\S]*?)<\/array>/.exec(d)?.[1].matchAll(/<string>([^<]+)<\/string>/g) ?? []].map((m) => m[1]);
      assert.ok(finalites.length > 0, `${types[i]} : aucune finalité`);
      for (const f of finalites) assert.ok(FINALITES_APPLE.includes(f), `${types[i]} : finalité inconnue d'Apple (${f})`);
      // L'adresse sert AUSSI à la lettre et aux annonces de l'éditeur (Apple : « sending marketing communications »).
      const pub = finalites.filter((f) => /Advertising/.test(f));
      assert.deepEqual(pub, types[i] === "NSPrivacyCollectedDataTypeEmailAddress" ? ["NSPrivacyCollectedDataTypePurposeDeveloperAdvertising"] : [], `${types[i]} : finalité publicitaire inattendue ou manquante`);
      const attendue = "AppFunctionality";
      assert.ok(finalites.includes("NSPrivacyCollectedDataTypePurpose" + attendue), `${types[i]} : la finalité « ${attendue} » de la fiche manque`);
    }
  });

  await test("le manifeste, la fiche et les réponses publiées chez Apple (01/01/2027) disent la même chose, finalités comprises", () => {
    // Relevé dans App Store Connect après publication. F = Fonctionnement, P = Personnalisation, S = Statistiques, M = marketing.
    const PUBLIE: Record<string, [ligneFiche: string, finalites: string]> = {
      Name: ["Coordonnées : nom", "F"], EmailAddress: ["Coordonnées : adresse e-mail", "FM"],
      Health: ["Santé et forme : santé", "FP"], Fitness: ["Santé et forme : forme", "FP"],
      PreciseLocation: ["Position : position précise", "FP"], CoarseLocation: ["Position : position approximative", "FP"],
      SensitiveInfo: ["Informations sensibles", "FP"], Contacts: ["Contacts", "F"],
      PhotosorVideos: ["Contenu utilisateur : photos", "F"], CustomerSupport: ["Contenu utilisateur : assistance", "F"],
      EmailsOrTextMessages: ["Contenu utilisateur : e-mails ou SMS", "F"], OtherUserContent: ["Contenu utilisateur : autre", "F"],
      UserID: ["Identifiants : identifiant d'utilisateur", "FS"], DeviceID: ["Identifiants : identifiant d'appareil", "F"],
      PurchaseHistory: ["Achats : historique d'achats", "FS"], OtherDiagnosticData: ["Diagnostic : autres données de diagnostic", "F"],
      OtherDataTypes: ["Autres données", "FP"],
    };
    const LETTRES: [lettre: string, apple: string, fiche: RegExp][] = [
      ["F", "AppFunctionality", /Fonctionnement de l'app/], ["P", "ProductPersonalization", /Personnalisation du produit/],
      ["S", "Analytics", /Statistiques/], ["M", "DeveloperAdvertising", /marketing du développeur/],
    ];
    const attendu = Object.fromEntries(Object.entries(PUBLIE).map(([t, [, f]]) => [t, [...f].sort().join("")]));
    const manifeste = Object.fromEntries(dictsDe(readFileSync(MANIFESTE, "utf8").replace(/<!--[\s\S]*?-->/g, ""), "NSPrivacyCollectedDataTypes").map((d) => [
      /<string>NSPrivacyCollectedDataType([^<]+)<\/string>/.exec(d)?.[1] ?? "?",
      [...d.matchAll(/<string>NSPrivacyCollectedDataTypePurpose([^<]+)<\/string>/g)]
        .map((m) => LETTRES.find((l) => l[1] === m[1])?.[0] ?? `?${m[1]}`).sort().join(""),
    ]));
    assert.deepEqual(manifeste, attendu, "le manifeste ne dit plus ce qui est publié dans App Store Connect : corriger les deux ensemble");
    const fiche = readFileSync("appli/store/fiche-app-store.md", "utf8");
    const section = fiche.slice(fiche.indexOf("## 7. Confidentialité"), fiche.indexOf("\n## 8"));
    const lignes = section.split("\n").filter((l) => l.startsWith("| ") && !l.startsWith("| Catégorie")).map((l) => l.split(" | "));
    assert.equal(lignes.length, Object.keys(PUBLIE).length, "le tableau de la section 7 n'a plus autant de lignes que le formulaire publié");
    for (const [t, [titre]] of Object.entries(PUBLIE)) {
      const ligne = lignes.find((l) => l[0].slice(2).startsWith(titre));
      assert.ok(ligne, `${t} : aucune ligne « ${titre} » dans la section 7`);
      // Ce qui est entre parenthèses est un commentaire, pas une finalité déclarée.
      const cellule = ligne[ligne.length - 1].replace(/\([^)]*\)/g, "");
      const lues = LETTRES.filter((l) => l[2].test(cellule)).map((l) => l[0]).sort().join("");
      const reste = LETTRES.reduce((c, l) => c.replace(l[2], ""), cellule.replace("Publicité ou ", ""));
      assert.match(reste, /^[\s|]*(et[\s|]*)?$/, `${t} : finalité de la section 7 inconnue du formulaire publié (« ${reste.trim()} »)`);
      assert.equal(ligne[ligne.length - 2].trim(), "oui", `${t} : la section 7 ne le dit plus lié au compte`);
      assert.equal(lues, attendu[t], `${t} : la section 7 n'annonce pas les mêmes finalités que le formulaire publié`);
    }
  });

  await test("le manifeste déclare l'API à motif requis réellement appelée (UserDefaults, module d'achat RevenueCat) et rien d'autre", () => {
    // Relu dans les sources iOS des modules installés par appli/package.json (17/12/2026) :
    // seul PurchasesHybridCommon 19.12.0 (dépendance de @revenuecat/purchases-capacitor 13.7.4,
    // compilé DANS l'appli par le paquet Swift) appelle une API de la liste d'Apple :
    // `UserDefaults(suiteName:)`, pour ses propres réglages (motif CA92.1). Le manifeste de ce
    // module n'est pas déclaré comme ressource de son paquet Swift : l'appli le déclare donc.
    // Capacitor, Cordova et RevenueCat (cadres et paquets) portent leurs propres manifestes.
    const xml = readFileSync(MANIFESTE, "utf8");
    const api = dictsDe(xml, "NSPrivacyAccessedAPITypes").map((d) => ({
      type: /<key>NSPrivacyAccessedAPIType<\/key>\s*<string>([^<]+)<\/string>/.exec(d)?.[1],
      motifs: [.../<key>NSPrivacyAccessedAPITypeReasons<\/key>\s*<array>([\s\S]*?)<\/array>/.exec(d)?.[1].matchAll(/<string>([^<]+)<\/string>/g) ?? []].map((m) => m[1]),
    }));
    assert.deepEqual(api, [{ type: "NSPrivacyAccessedAPICategoryUserDefaults", motifs: ["CA92.1"] }],
      "API à motif requis : relire les sources des modules avant d'en ajouter ou d'en retirer une (un motif faux vaut un refus)");
    const pkg = JSON.parse(readFileSync("appli/package.json", "utf8"));
    assert.equal(pkg.dependencies["@revenuecat/purchases-capacitor"], "13.7.4", "le module d'achat a changé de version : relire ses sources iOS et le manifeste");
  });

  await test("le manifeste est embarqué dans l'appli (référence, groupe App et phase Resources du projet Xcode)", () => {
    const pbx = readFileSync(`${IOS}/App.xcodeproj/project.pbxproj`, "utf8");
    const ref = /\n\t\t(\w{24}) \/\* PrivacyInfo\.xcprivacy \*\/ = \{isa = PBXFileReference;[^\n]*path = PrivacyInfo\.xcprivacy; sourceTree = "<group>"; \};/.exec(pbx)?.[1];
    assert.ok(ref, "PrivacyInfo.xcprivacy n'est pas une référence du projet Xcode : le fichier existe mais n'est pas embarqué");
    const construit = new RegExp(`\\n\\t\\t(\\w{24}) /\\* PrivacyInfo\\.xcprivacy in Resources \\*/ = \\{isa = PBXBuildFile; fileRef = ${ref} `).exec(pbx)?.[1];
    assert.ok(construit, "aucune entrée de construction ne copie PrivacyInfo.xcprivacy");
    const groupeApp = /\/\* App \*\/ = \{\s*isa = PBXGroup;\s*children = \(([\s\S]*?)\);\s*path = App;/.exec(pbx)?.[1] ?? "";
    assert.ok(groupeApp.includes(`${ref} /* PrivacyInfo.xcprivacy */,`), "le manifeste n'est pas dans le groupe App (dossier App/)");
    const ressources = /\/\* Resources \*\/ = \{\s*isa = PBXResourcesBuildPhase;[\s\S]*?files = \(([\s\S]*?)\);/.exec(pbx)?.[1] ?? "";
    assert.ok(ressources.includes(`${construit} /* PrivacyInfo.xcprivacy in Resources */,`), "le manifeste n'est pas dans la phase Resources de la cible App");
    assert.equal(pbx.split(ref).length - 1, 3, "la référence du manifeste doit apparaître trois fois (référence, construction, groupe)");
    assert.equal(pbx.split(construit).length - 1, 2, "l'entrée de construction du manifeste doit apparaître deux fois (déclaration, phase Resources)");
  });

  console.log("\nAVANT LA SOUMISSION : LA POSITION « PENDANT L'UTILISATION » SEULEMENT");

  const MODULE_GPS_REF = "tests/fixtures/background-geolocation-1.3.2/Plugin.swift";
  /** Un faux `appli/` : le crochet, et le module GPS 1.3.2 tel que npm l'installe (copie du vrai fichier). */
  function fauxAppli(version = "1.3.2", source = readFileSync(MODULE_GPS_REF, "utf8")) {
    const racine = mkdtempSync(join(tmpdir(), "pacevo-gps-"));
    const mod = join(racine, "node_modules", "@capacitor-community", "background-geolocation");
    mkdirSync(join(mod, "ios", "Plugin", "Swift"), { recursive: true });
    mkdirSync(join(racine, "scripts"));
    cpSync("appli/scripts/gps-pendant-utilisation.cjs", join(racine, "scripts", "gps-pendant-utilisation.cjs"));
    writeFileSync(join(mod, "package.json"), JSON.stringify({ name: "@capacitor-community/background-geolocation", version }));
    writeFileSync(join(mod, "ios", "Plugin", "Swift", "Plugin.swift"), source);
    const lancer = () => spawnSync(process.execPath, [join(racine, "scripts", "gps-pendant-utilisation.cjs")], { encoding: "utf8" });
    return { racine, swift: join(mod, "ios", "Plugin", "Swift", "Plugin.swift"), lancer };
  }

  await test("le crochet corrige le VRAI module 1.3.2 : plus aucune demande « Toujours », le suivi en arrière-plan reste", () => {
    // Le fichier de référence est celui du paquet npm 1.3.2 : son empreinte est celle que publie
    // le registre (fichier ios/Plugin/Swift/Plugin.swift, sha256 relu le 17/12/2026).
    const ref = readFileSync(MODULE_GPS_REF);
    assert.equal(createHash("sha256").update(ref).digest("base64"), "cUGHi0HILeolr8jBusScByeK9r9EqwNvc49TkT+PWBI=", "la copie de référence n'est plus le fichier publié du module 1.3.2");
    assert.equal(ref.toString("utf8").split("requestAlwaysAuthorization()").length - 1, 2, "le module de référence ne demande plus « Toujours » : ce test ne prouverait rien");
    const f = fauxAppli();
    try {
      const r = f.lancer();
      assert.equal(r.status, 0, `le crochet échoue sur le vrai module : ${r.stderr}`);
      const corrige = readFileSync(f.swift, "utf8");
      assert.doesNotMatch(corrige, /requestAlwaysAuthorization/, "le module corrigé demande encore « Toujours »");
      assert.equal(corrige.split("manager.requestWhenInUseAuthorization()").length - 1, 1, "le module ne demande plus « Pendant l'utilisation »");
      // Ce qui fait marcher le suivi écran verrouillé avec « Pendant l'utilisation » est intact.
      assert.match(corrige, /manager\.allowsBackgroundLocationUpdates = background\n/);
      assert.match(corrige, /manager\.showsBackgroundLocationIndicator = background\n/);
      assert.match(corrige, /return watcher\.start\(\)/);
      const r2 = f.lancer();
      assert.equal(r2.status, 0, "relancé (seconde synchro), le crochet échoue");
      assert.equal(readFileSync(f.swift, "utf8"), corrige, "relancé, le crochet modifie encore le module");
    } finally { rmSync(f.racine, { recursive: true, force: true }); }
  });

  await test("le crochet ÉCHOUE (code 1) sur une autre version du module ou un texte qui a bougé, au lieu de laisser « Toujours »", () => {
    const autres = [
      fauxAppli("1.3.3"),
      fauxAppli("1.3.2", readFileSync(MODULE_GPS_REF, "utf8").replace("? manager.requestAlwaysAuthorization()", "?  manager.requestAlwaysAuthorization()")),
      fauxAppli("1.3.2", readFileSync(MODULE_GPS_REF, "utf8").replace("// Attempt to escalate.", "// Escalate.")),
    ];
    try {
      for (const f of autres) {
        const r = f.lancer();
        assert.equal(r.status, 1, `le crochet laisse passer un module qu'il ne reconnaît pas (code ${r.status})`);
      }
    } finally { for (const f of autres) rmSync(f.racine, { recursive: true, force: true }); }
  });

  await test("le crochet est branché sur la mise à jour de Capacitor, et le flux relit le module corrigé après chaque synchro", () => {
    const pkg = JSON.parse(readFileSync("appli/package.json", "utf8"));
    // `capacitor:update:before` : lancé par Capacitor à chaque `cap sync` et `cap update`, et son
    // échec arrête la synchro (contrairement aux crochets de copie, dont l'erreur est journalisée).
    assert.equal(pkg.scripts?.["capacitor:update:before"], "node scripts/gps-pendant-utilisation.cjs", "le correctif du module GPS n'est plus lancé par Capacitor");
    assert.equal(pkg.dependencies["@capacitor-community/background-geolocation"], "1.3.2", "le module GPS a changé de version : relire son Plugin.swift et le crochet");
    const syncs = etapesDuFlux().filter((e) => /npx cap sync ios/.test(e));
    assert.ok(syncs.length >= 2, "les synchros du flux ne sont plus reconnues");
    for (const e of syncs) {
      assert.match(e, /if grep -q "requestAlwaysAuthorization" node_modules\/@capacitor-community\/background-geolocation\/ios\/Plugin\/Swift\/Plugin\.swift; then\n\s*echo "::error::[^"]*"\n\s*exit 1/, "une synchro du flux ne relit plus le module GPS corrigé");
    }
  });

  await test("plus rien ne demande « Toujours » : ni Info.plist, ni ses cinq langues, ni le site", () => {
    for (const cle of ["NSLocationAlwaysAndWhenInUseUsageDescription", "NSLocationAlwaysUsageDescription"]) {
      assert.equal(clePlist(plist(), cle), undefined, `Info.plist déclare ${cle} : l'appli annoncerait une demande « Toujours » qu'elle ne fait plus`);
      for (const l of LANGUES) assert.equal(textesStrings(`${IOS}/App/${l}.lproj/InfoPlist.strings`)[cle], undefined, `${l}.lproj déclare ${cle}`);
    }
    // Le texte « Pendant l'utilisation » couvre maintenant le suivi écran verrouillé : il le dit.
    const fr = clePlist(plist(), "NSLocationWhenInUseUsageDescription");
    assert.ok(typeof fr === "string" && /écran verrouillé/.test(fr), "le texte de la demande de position ne dit plus le suivi écran verrouillé");
    for (const f of fichiersDe("src", /\.tsx?$/)) assert.doesNotMatch(codeNu(f), /requestAlwaysAuthorization|LocationAlways/, `${f} demande la position « Toujours »`);
  });

  console.log("\nAVANT LA SOUMISSION : SIGNER L'ARCHIVE COMME XCODE, DÈS LA PULL REQUEST");

  const SIGNER = "appli/scripts/signer-archive.sh";
  await test("les deux tâches du flux signent l'archive Release par le même script ; le contrôle des pull requests le fait sans secret", () => {
    const [controle, envoi] = tachesDuFlux();
    const appel = 'bash ../../scripts/signer-archive.sh "$APP" App/App.entitlements';
    for (const [nom, t] of [["contrôle", controle], ["envoi", envoi]] as const) {
      const etape = t.split(/\n(?= {6}- )/).find((e) => e.includes(appel));
      assert.ok(etape, `la tâche « ${nom} » ne signe plus l'archive par ${SIGNER}`);
      assert.match(etape, /xcodebuild archive \\\n\s*-project App\.xcodeproj -scheme App -configuration Release \\\n\s*-destination 'generic\/platform=iOS' \\/, `${nom} : l'archive signée n'est plus l'archive Release pour iPhone`);
      assert.match(etape, /CODE_SIGNING_ALLOWED=NO \\/, `${nom} : archive signée par Xcode (il faudrait un certificat sur la machine)`);
      assert.ok(etape.indexOf("xcodebuild archive") < etape.indexOf(appel), `${nom} : signature avant l'archive`);
    }
    assert.doesNotMatch(controle, /secrets\./, "le contrôle des pull requests lit un secret");
    assert.ok(envoi.indexOf(appel) < envoi.indexOf("xcodebuild -exportArchive"), "l'envoi exporte avant d'avoir signé l'archive");
    assert.doesNotMatch(flux(), /codesign --force/, "une signature hors du script commun : la pull request ne contrôlerait plus ce que fait l'envoi");
    assert.match(controle, /\$\{\{ runner\.temp \}\}\/archive\.log/, "le journal de l'archive du contrôle n'est plus gardé");
  });

  await test("le script signe chaque cadre embarqué AVANT l'appli, vérifie chacun, et contrôle le manifeste et l'absence de « Toujours »", () => {
    const sh = readFileSync(SIGNER, "utf8").split("\n").filter((l) => !/^\s*#/.test(l)).join("\n");
    assert.match(sh, /^set -euo pipefail$/m, "une commande en échec ne ferait plus échouer le script");
    const cadres = sh.indexOf('for code in "$APP"/Frameworks/*.framework "$APP"/Frameworks/*.dylib; do\n  codesign --force --sign - --timestamp=none "$code"');
    const appli = sh.indexOf('codesign --force --sign - --timestamp=none --entitlements "$DROITS" "$APP"');
    assert.ok(cadres > -1, "les cadres embarqués (Capacitor, Cordova…) ne sont plus signés");
    assert.ok(appli > cadres, "l'appli est signée avant ses cadres : sa signature scellerait du code non signé, ou serait cassée par la suivante");
    assert.doesNotMatch(sh, /codesign --force[^\n]*--deep/, "--deep pour signer : Apple le déconseille (mêmes droits sur tout le code)");
    assert.match(sh, /for cadre in Capacitor Cordova; do\n\s*if \[ ! -d "\$APP\/Frameworks\/\$cadre\.framework" \]; then[\s\S]*?exit 1/, "le script ne vérifie plus que Capacitor et Cordova sont embarqués (sa boucle pourrait tourner à vide)");
    assert.match(sh, /for code in [^\n]*; do\n\s*if ! codesign --verify --strict "\$code"; then[\s\S]*?exit 1/, "chaque cadre n'est plus vérifié seul (la vérification --deep de l'appli ne voit pas un cadre non signé)");
    assert.match(sh, /if ! codesign -d --entitlements - "\$APP" 2>\/dev\/null \| grep -q "aps-environment"; then\s*echo "::error::[^"]*"\s*exit 1/, "le droit des notifications n'est plus contrôlé");
    assert.match(sh, /plutil -convert xml1 -o "\$DROITS" "\$DROITS_SOURCE"/, "le fichier de droits (avec ses commentaires) passerait tel quel à codesign");
    assert.match(sh, /if \[ ! -f "\$APP\/PrivacyInfo\.xcprivacy" \]; then[\s\S]*?exit 1/, "le script ne vérifie plus que le manifeste de confidentialité est dans l'appli");
    assert.match(sh, /toujours=\$\(grep -rl --binary-files=text "requestAlwaysAuthorization" "\$APP" \|\| true\)\nif \[ -n "\$toujours" \]; then[\s\S]*?exit 1/, "le script ne cherche plus de demande « Toujours » dans le code compilé");
  });

  await test("signature rejouée sur une appli factice (Mac) : le script passe ; l'appli signée seule laisse ses cadres sans signature et le script l'attrape", () => {
    // Banc : une App.app à la façon d'iOS, binaires iOS NON signés, Capacitor et Cordova embarqués.
    const outils = process.platform === "darwin" && ["clang", "codesign", "plutil"].every((o) => spawnSync("/usr/bin/which", [o]).status === 0);
    if (!outils) { console.log("      (ignoré : il faut un Mac avec clang, codesign et plutil ; le flux GitHub le fait à chaque pull request)"); return; }
    const banc = mkdtempSync(join(tmpdir(), "pacevo-signature-"));
    try {
      const c = (args: string[]) => execFileSync("clang", ["-target", "arm64-apple-ios15.0", "-nostdlib", "-Wl,-no_adhoc_codesign", "-Wno-incompatible-sysroot", ...args], { cwd: banc, stdio: "pipe" });
      writeFileSync(join(banc, "f.c"), "int f(void){return 1;}\n");
      writeFileSync(join(banc, "m.c"), "extern int f(void); int main(void){return f()-1;}\n");
      c(["-dynamiclib", "-o", "Cadre", "f.c", "-install_name", "@rpath/Cadre.framework/Cadre"]);
      c(["-o", "App", "m.c", "Cadre", "-Wl,-e,_main"]);
      const info = (exe: string, id: string, type: string) => `<?xml version="1.0" encoding="UTF-8"?><!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd"><plist version="1.0"><dict><key>CFBundleExecutable</key><string>${exe}</string><key>CFBundleIdentifier</key><string>${id}</string><key>CFBundlePackageType</key><string>${type}</string></dict></plist>`;
      const fabriquer = (nom: string) => {
        const app = join(banc, nom, "App.app");
        for (const cadre of ["Capacitor", "Cordova"]) {
          const d = join(app, "Frameworks", `${cadre}.framework`);
          mkdirSync(d, { recursive: true });
          cpSync(join(banc, "Cadre"), join(d, cadre));
          writeFileSync(join(d, "Info.plist"), info(cadre, `fr.essai.${cadre}`, "FMWK"));
        }
        cpSync(join(banc, "App"), join(app, "App"));
        const avec = (x: string, ajout: string) => x.replace("</dict></plist>", `<key>CFBundleShortVersionString</key><string>1.0.0</string><key>CFBundleVersion</key><string>7.1</string>${ajout}</dict></plist>`);
        writeFileSync(join(app, "Info.plist"), avec(info("App", "fr.essai.app", "APPL"), "<key>NSSupportsLiveActivities</key><true/>"));
        cpSync(MANIFESTE, join(app, "PrivacyInfo.xcprivacy"));
        // La course sur l'écran verrouillé (22/12/2026) : une extension, elle aussi à signer avant l'appli.
        const ext = join(app, "PlugIns", "CourseEcran.appex");
        mkdirSync(ext, { recursive: true });
        cpSync(join(banc, "App"), join(ext, "CourseEcran"));
        writeFileSync(join(ext, "Info.plist"), avec(info("CourseEcran", "fr.essai.app.course", "XPC!"), ""));
        return app;
      };
      const lancer = (script: string, app: string) => spawnSync("bash", [script, app, `${IOS}/App/App.entitlements`], { encoding: "utf8", env: { ...process.env, RUNNER_TEMP: banc } });
      const bon = lancer(SIGNER, fabriquer("bon"));
      assert.equal(bon.status, 0, `le script échoue sur une appli correcte : ${bon.stdout}${bon.stderr}`);
      // L'extension de la course en direct : absente, ou d'une autre version que l'appli, elle arrête tout.
      const sansExt = fabriquer("sans-extension");
      rmSync(join(sansExt, "PlugIns"), { recursive: true });
      const rExt = lancer(SIGNER, sansExt);
      assert.equal(rExt.status, 1, "une appli sans l'extension de course passe le script");
      assert.match(rExt.stdout, /CourseEcran\.appex n'est pas dans l'appli/);
      const decalee = fabriquer("decalee");
      const plistExt = join(decalee, "PlugIns", "CourseEcran.appex", "Info.plist");
      writeFileSync(plistExt, readFileSync(plistExt, "utf8").replace("7.1", "7.0"));
      const rDec = lancer(SIGNER, decalee);
      assert.equal(rDec.status, 1, "une extension d'une autre version passe le script");
      assert.match(rDec.stdout, /CFBundleVersion diffère/);
      // L'ancienne méthode : l'appli signée seule, sans ses cadres.
      const ancien = join(banc, "ancien.sh");
      const texte = readFileSync(SIGNER, "utf8");
      const sansCadres = texte.replace(/for code in "\$APP"\/Frameworks\/\*\.framework "\$APP"\/Frameworks\/\*\.dylib; do\n  codesign --force --sign - --timestamp=none "\$code"\n  embarques=\$\(\(embarques \+ 1\)\)\ndone\n/, "");
      assert.notEqual(sansCadres, texte, "la boucle de signature des cadres n'est plus reconnue : le banc ne prouverait rien");
      writeFileSync(ancien, sansCadres);
      const appAncien = fabriquer("ancien");
      const r = lancer(ancien, appAncien);
      assert.equal(r.status, 1, "l'appli signée sans ses cadres passe le script");
      assert.match(r.stdout + r.stderr, /Code embarqué sans signature valable : [^\n]*Capacitor\.framework/);
      // Et ce que `codesign` seul en dit : l'appli « valide », son cadre jamais signé.
      assert.equal(spawnSync("codesign", ["--verify", "--deep", "--strict", appAncien]).status, 0, "codesign voit maintenant le cadre non signé : la vérification cadre par cadre est-elle encore utile ?");
      assert.notEqual(spawnSync("codesign", ["--verify", "--strict", join(appAncien, "Frameworks", "Capacitor.framework")]).status, 0);
    } finally { rmSync(banc, { recursive: true, force: true }); }
  });

  console.log("\nAVANT LA SOUMISSION : AUCUN LIEN VERS PACEVO N'OUVRE UN NOUVEL ONGLET DANS L'APPLI");

  await test("un lien interne garde sa cible au navigateur et la perd dans l'appli ; un lien externe garde la sienne partout", () => {
    for (const h of ["/pricing", "/api/messages/piece?c=abc", "https://pacevo.fr/pricing", "https://www.pacevo.fr/x", "//pacevo.fr/y", "HTTPS://PACEVO.FR", "https://pacevo.fr:443/a"]) {
      assert.equal(estLienInterne(h), true, `${h} n'est pas reconnu comme un lien vers Pacevo`);
      assert.equal(cibleLien(h, true), undefined, `${h} ouvrirait Safari depuis l'appli`);
      assert.equal(cibleLien(h, false), "_blank", `${h} : le navigateur perdrait son nouvel onglet`);
    }
    for (const h of ["https://intervals.icu", "//cdn.exemple.com/a", "https://pacevo.fr.exemple.com/", "https://exemple.com/?u=https://pacevo.fr", "https://notpacevo.fr", "mailto:x@pacevo.fr"]) {
      assert.equal(estLienInterne(h), false, `${h} pris pour un lien vers Pacevo`);
      assert.equal(cibleLien(h, true), "_blank", `${h} : un lien externe resterait dans la fenêtre de l'appli`);
    }
  });

  await test("aucun lien vers Pacevo en nouvel onglet ni `window.open` vers Pacevo dans src/ (sauf exceptions listées), et chaque lien dynamique en nouvel onglet a été relu", () => {
    // Capacitor iOS 8.5.3 (`WebViewDelegationHandler`, `createWebViewWith`) confie à Safari TOUTE
    // nouvelle fenêtre, pacevo.fr compris. Un lien vers Pacevo y perd la session ; une page tarifs
    // y montrerait le paiement du site (règle 3.1.1). `cibleLien` (src/lib/natif/liens.ts) le règle.
    /** Liens INTERNES admis en nouvel onglet : écrans d'administration, utilisés sur ordinateur. */
    const INTERNES_ADMIS: Record<string, string[]> = {
      "src/components/admin/ComptaClient.tsx": ["/api/admin/compta/piece?chemin=${encodeURIComponent(e.pieceFichier)}"],
    };
    /** Adresses CALCULÉES en nouvel onglet, relues le 17/12/2026 : toutes externes, sauf mention. */
    const DYNAMIQUES_RELUS: Record<string, string[]> = {
      // 23/12/2026 : « Ouvrir ma boîte Gmail/Outlook… » après l'inscription. Adresses CONSTANTES de
      // `src/lib/auth/messagerie.ts`, toutes externes (jamais pacevo.fr : `tests/inscription-reprise`
      // le vérifie) ; le bouton porte `data-hors-appli`, il n'existe pas dans l'appli.
      "src/app/(auth)/signup/page.tsx": ["boite.url"],
      "src/app/blog/[slug]/VueArticle.tsx": ["s.url"], // sources scientifiques de l'article
      "src/app/courses/[slug]/page.tsx": ["sasdepart", "topchrono", "tickrace.lien", "chronometrage", "nextrun", "insc.url", "classement.url", "parcours", "e.url"], // partenaires, organisateurs
      "src/app/dashboard/pps/page.tsx": ["PPS_URL"], // pps.athle.fr
      // https://www.garmin.com/privacy/connect, écrit en dur (garminI18n.ts).
      // connect.garmin.com, constante écrite en dur dans le composant (26/12/2026).
      "src/components/garmin/AnciennesGarmin.tsx": ["ACTIVITES_GARMIN"],
      "src/components/garmin/CarteGarmin.tsx": ["LIEN_GARMIN"],
      "src/components/intervals/GestesMontre.tsx": ["adresseConnexions(m.id)", "APP_STORE_COMPANION"], // page Connexions d'intervals.icu (23/12/2026), App Store
      "src/components/admin/AdminMessages.tsx": ["a.url"], // admin (ordinateur) : pièces jointes internes
      "src/components/admin/ConnexionsHelloAsso.tsx": ["e.url"],
      "src/components/admin/CoursesProposees.tsx": ["p.siteOfficiel", "p.inscriptionUrl"],
      "src/components/admin/MicroPanel.tsx": ["URSSAF"],
      "src/components/brand/SocialLinks.tsx": ["r.url"], // réseaux sociaux
      "src/components/community/CommunityFeed.tsx": ["tete.link", "it.link"], // articles de presse
      "src/components/health/HealthCenter.tsx": ["ANNUAIRE_KINE", "ANNUAIRE_KINE"], // ordremk.fr
      "src/components/layout/StoreBadges.tsx": ["href"], // App Store, Google Play
      "src/components/parcours/ParcoursBrowser.tsx": ["LIEN_CC_BY_ND"],
      "src/components/pps/PpsStatusCard.tsx": ["PPS_URL"],
      "src/components/profile/ProfileSettings.tsx": ["GESTION_ABONNEMENTS.ios", "GESTION_ABONNEMENTS.android"], // apps.apple.com, play.google.com (masqués dans l'appli)
      "src/components/races/InscriptionHelloAsso.tsx": ["url", "url"],
      "src/components/races/LiensCourse.tsx": ["insc.url", "tickrace.lien", "chronometrage", "nextrun", "site", "parcours", "classement.url", "e.url"],
      "src/components/races/RacesHub.tsx": ["m.lien", "m.lien"], // Sas Depart, Top Chrono
      "src/components/shop/FicheModele.tsx": ["o.url"], // marchands
      "src/components/shop/GearHub.tsx": ["parModele.get(m.slug)!.offre.url"],
      "src/components/shop/PrixOffre.tsx": ["offre.url"],
      "src/components/trail/Relief3D.tsx": ["m.lien"], // mentions de licence des fonds de carte
      "src/components/trail/TrailBuilder.tsx": ["LIEN_CC_BY_ND"],
    };
    /** `window.open` relus : partage vers des sites tiers (WhatsApp, Telegram…), jamais pacevo.fr. */
    const WINDOW_OPEN_RELUS: Record<string, string[]> = {
      "src/components/social/FeuilleInvitation.tsx": ["a.href", "repli"],
    };
    const internes: Record<string, string[]> = {}, dynamiques: Record<string, string[]> = {}, ouvertures: Record<string, string[]> = {};
    let nouveauxOnglets = 0;
    for (const f of fichiersDe("src", /\.(tsx?|jsx?)$/)) {
      const src = codeNuJsx(f);
      for (const balise of src.match(/<(?:a|Link)\b(?:=>|[^>])*?>/g) ?? []) {
        if (!/\btarget=(?:["']_blank["']|\{[^}]*["'`]_blank["'`][^}]*\})/.test(balise)) continue;
        nouveauxOnglets++;
        const h = /\bhref=(?:"([^"]*)"|'([^']*)'|\{\s*`([^`]*)`\s*\}|\{\s*"([^"]*)"\s*\}|\{([^}]*)\})/.exec(balise);
        assert.ok(h, `${f} : un lien en nouvel onglet dont l'adresse n'est pas lisible ici : ${balise.slice(0, 120)}`);
        if (h[5] !== undefined) (dynamiques[f] ??= []).push(h[5].trim());
        else { const adr = h[1] ?? h[2] ?? h[3] ?? h[4]; if (estLienInterne(adr)) (internes[f] ??= []).push(adr); }
      }
      for (const m of src.matchAll(/\bwindow\.open\s*\(\s*([^,)]*)/g)) {
        const arg = m[1].trim();
        const lit = /^["'`](.*)["'`]$/.exec(arg)?.[1];
        assert.ok(lit === undefined || !estLienInterne(lit), `${f} : window.open vers Pacevo (${arg}) ouvrirait Safari depuis l'appli`);
        (ouvertures[f] ??= []).push(arg);
      }
    }
    assert.ok(nouveauxOnglets >= 50, `seulement ${nouveauxOnglets} lien(s) en nouvel onglet trouvé(s) : la recherche ne voit plus les balises`);
    assert.deepEqual(internes, INTERNES_ADMIS, "un lien vers Pacevo s'ouvre en nouvel onglet : dans l'appli, Capacitor l'enverrait dans Safari. Utiliser `target={cibleLien(href, natif)}` (src/lib/natif/liens.ts), ou justifier l'exception ici");
    assert.deepEqual(dynamiques, DYNAMIQUES_RELUS, "un lien en nouvel onglet vers une adresse calculée est apparu ou a changé : vérifier qu'elle ne mène jamais à pacevo.fr (sinon `cibleLien`), puis l'ajouter à la liste");
    assert.deepEqual(ouvertures, WINDOW_OPEN_RELUS, "un `window.open` est apparu ou a changé : vers pacevo.fr, il ouvrirait Safari depuis l'appli");
    // Les liens de la messagerie (pièces jointes /api/messages/piece, adresses collées) passent par `cibleLien`.
    const fil = codeNuJsx("src/components/messages/MessageThread.tsx");
    assert.match(fil, /const natif = useAppliNative\(\);/);
    assert.equal(fil.split("target={cibleLien(a.url, natif)}").length - 1, 2, "une pièce jointe (interne) s'ouvrirait dans Safari, sans la session");
    assert.equal(fil.split("target={cibleLien(p.lien, natif)}").length - 1, 1, "un lien pacevo.fr collé dans un message s'ouvrirait dans Safari");
  });

  console.log(`\n${passed} test(s) passé(s), ${fails.length} échec(s)`);
  if (fails.length) { for (const f of fails) console.log("  ✗ " + f); process.exit(1); }
}
main().catch((e) => { console.error(e); process.exit(1); });
