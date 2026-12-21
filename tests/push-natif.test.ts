/**
 * L'APPLI IPHONE : NOTIFICATIONS PAR APPLE ET GPS ÉCRAN ÉTEINT (03/12/2026).
 *
 * Pourquoi : la fenêtre web de l'appli n'a ni le push du web ni le GPS quand l'écran est
 * verrouillé. Sans les deux, l'appli n'était qu'un site réemballé (règle 4.2 d'Apple), et ses
 * Réglages conseillaient d'« installer l'app » à quelqu'un qui était dedans.
 *
 * Ce que ce fichier garde :
 *  · l'envoi à Apple (jeton JWT ES256, requête HTTP/2, réponses) — en vrai, avec une clé
 *    générée ici et un transport factice ;
 *  · le téléphone (permission, jeton, inscription, déconnexion, ouverture d'une notification) —
 *    en vrai, avec un faux module Capacitor ;
 *  · les branchements qu'on ne peut pas exécuter ici (route, envoi, réglages, course guidée,
 *    projet Xcode, flux de construction) — par lecture du code.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { generateKeyPairSync, verify } from "node:crypto";
import {
  configApns, jetonFournisseur, requeteApns, envoyerApns, cheminDe, oublierJetonFournisseur,
  type ConfigApns, type RequeteApns,
} from "../src/lib/push/apns";
import {
  activerPushNatif, rafraichirPushNatif, oublierAppareil, brancherOuvertures, cheminInterne,
  etatPushNatif, pushNatifDisponible, CLE_JETON_PUSH,
} from "../src/lib/push/natif";
import { PUSH_NATIF_BLOQUE, PUSH_NATIF_CONDITION } from "../src/lib/push/natifI18n";
import { ID_APPLI } from "../src/lib/natif/appli";

let passed = 0; const fails: string[] = [];
async function test(nom: string, fn: () => void | Promise<void>) {
  try { await fn(); passed++; console.log(`  OK ${nom}`); }
  catch (e) { fails.push(`${nom} — ${(e as Error).message}`); console.log(`  ✗ ${nom}`); }
}
function codeOf(path: string): string {
  return readFileSync(path, "utf8")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .split("\n").map((l) => l.replace(/(^|[^:])\/\/.*$/, "$1")).join("\n");
}
const brut = (path: string) => readFileSync(path, "utf8");
const dec = (s: string) => JSON.parse(Buffer.from(s, "base64url").toString("utf8"));

const { privateKey, publicKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
const CLE_P8 = privateKey.export({ type: "pkcs8", format: "pem" }).toString();
const CFG: ConfigApns = { cleId: "ABC123DEFG", equipeId: "TEAM123456", cle: CLE_P8, sujet: ID_APPLI, hote: "api.push.apple.com" };
const JETON_TEL = "a1".repeat(32);

async function main() {
  console.log("\nENVOI À APPLE (src/lib/push/apns.ts)");

  await test("sans les trois variables, rien n'est configuré ; production par défaut, bac à sable sur demande", () => {
    assert.equal(configApns({}), null);
    assert.equal(configApns({ APNS_KEY_ID: "k", APNS_TEAM_ID: "t" }), null, "sans clé, configuré quand même");
    const c = configApns({ APNS_KEY_ID: " k ", APNS_TEAM_ID: "t", APNS_KEY_P8: "a\\nb" });
    assert.ok(c);
    assert.equal(c.hote, "api.push.apple.com");
    assert.equal(c.sujet, ID_APPLI, "le sujet n'est pas l'identifiant de l'appli");
    assert.equal(c.cle, "a\nb", "les « \\n » d'une variable d'une seule ligne ne sont pas rendus");
    assert.equal(c.cleId, "k");
    assert.equal(configApns({ APNS_KEY_ID: "k", APNS_TEAM_ID: "t", APNS_KEY_P8: "x", APNS_ENV: "sandbox" })?.hote, "api.sandbox.push.apple.com");
  });

  await test("le jeton du fournisseur est un JWT ES256 qu'Apple peut vérifier (kid, iss, iat, signature r‖s)", () => {
    const j = jetonFournisseur(CFG, 1_700_000_000);
    const [e, c, s] = j.split(".");
    assert.deepEqual(dec(e), { alg: "ES256", kid: "ABC123DEFG" });
    assert.deepEqual(dec(c), { iss: "TEAM123456", iat: 1_700_000_000 });
    const sig = Buffer.from(s, "base64url");
    assert.equal(sig.length, 64, "signature DER au lieu de la forme brute qu'exige JWT");
    assert.ok(verify("sha256", Buffer.from(`${e}.${c}`), { key: publicKey, dsaEncoding: "ieee-p1363" }, sig), "signature invalide");
  });

  await test("la requête : chemin du téléphone, en-têtes d'Apple, notification visible, chemin du site", () => {
    const r = requeteApns(CFG, "JWT", JETON_TEL, { title: "Titre", body: "Corps", url: "https://pacevo.fr/dashboard/messages?x=1#b", tag: "plan-pret" });
    assert.equal(r.entetes[":method"], "POST");
    assert.equal(r.entetes[":path"], `/3/device/${JETON_TEL}`);
    assert.equal(r.entetes.authorization, "bearer JWT");
    assert.equal(r.entetes["apns-topic"], ID_APPLI);
    assert.equal(r.entetes["apns-push-type"], "alert");
    assert.equal(r.entetes["apns-priority"], "10");
    assert.equal(r.entetes["apns-collapse-id"], "plan-pret");
    const corps = JSON.parse(r.corps);
    assert.deepEqual(corps.aps.alert, { title: "Titre", body: "Corps" });
    assert.equal(corps.aps.sound, "default");
    assert.equal(corps.url, "/dashboard/messages?x=1#b", "l'appli recevrait une adresse complète qu'elle n'ouvre pas");
    const sansTag = requeteApns(CFG, "JWT", JETON_TEL, { title: "t", body: "b", tag: "x".repeat(65) });
    assert.equal(sansTag.entetes["apns-collapse-id"], undefined, "identifiant de plus de 64 octets envoyé : Apple refuse la notification");
  });

  await test("cheminDe : rien → tableau de bord ; adresse complète → son chemin ; « //ailleurs » → tableau de bord", () => {
    assert.equal(cheminDe(undefined), "/dashboard");
    assert.equal(cheminDe("/calendrier"), "/calendrier");
    assert.equal(cheminDe("https://pacevo.fr/x"), "/x");
    assert.equal(cheminDe("//exemple.com/x"), "/dashboard");
    assert.equal(cheminDe("pas une adresse"), "/dashboard");
  });

  await test("envoyerApns : rien sans configuration, une requête par téléphone, réponses rendues telles quelles", async () => {
    oublierJetonFournisseur();
    assert.equal(await envoyerApns([JETON_TEL], { title: "t", body: "b" }, { cfg: null }), null);
    let hoteVu = ""; let vues: RequeteApns[] = [];
    const transport = async (hote: string, reqs: RequeteApns[]) => {
      hoteVu = hote; vues = reqs;
      return [{ statut: 200, raison: null }, { statut: 410, raison: "Unregistered" }];
    };
    const r = await envoyerApns([JETON_TEL, "b2".repeat(32)], { title: "t", body: "b" }, { cfg: CFG, transport, maintenantS: 1_700_000_000 });
    assert.equal(hoteVu, "api.push.apple.com");
    assert.equal(vues.length, 2);
    assert.deepEqual(r, [
      { jeton: JETON_TEL, statut: 200, raison: null },
      { jeton: "b2".repeat(32), statut: 410, raison: "Unregistered" },
    ]);
  });

  await test("le jeton JWT est gardé 50 minutes, puis refait (Apple refuse un renouvellement toutes les requêtes)", async () => {
    oublierJetonFournisseur();
    const auth: string[] = [];
    const transport = async (_h: string, reqs: RequeteApns[]) => { auth.push(reqs[0].entetes.authorization); return [{ statut: 200, raison: null }]; };
    await envoyerApns([JETON_TEL], { title: "t", body: "b" }, { cfg: CFG, transport, maintenantS: 1_000_000 });
    await envoyerApns([JETON_TEL], { title: "t", body: "b" }, { cfg: CFG, transport, maintenantS: 1_000_000 + 49 * 60 });
    await envoyerApns([JETON_TEL], { title: "t", body: "b" }, { cfg: CFG, transport, maintenantS: 1_000_000 + 51 * 60 });
    assert.equal(auth[0], auth[1], "jeton refait avant 50 minutes");
    assert.notEqual(auth[1], auth[2], "jeton gardé au-delà de 50 minutes");
  });

  await test("clé .p8 illisible : aucune requête, chaque téléphone reçoit la raison (à journaliser)", async () => {
    oublierJetonFournisseur();
    let appels = 0;
    const r = await envoyerApns([JETON_TEL], { title: "t", body: "b" }, {
      cfg: { ...CFG, cle: "pas une clé" }, transport: async () => { appels++; return []; }, maintenantS: 5,
    });
    assert.equal(appels, 0);
    assert.equal(r?.[0].statut, 0);
    assert.match(r?.[0].raison ?? "", /^cle_illisible/);
  });

  console.log("\nLE TÉLÉPHONE (src/lib/push/natif.ts), avec un faux module Capacitor");

  // Node a son propre `navigator`, en lecture seule : on le remplace par une propriété.
  const poserNavigateur = (userAgent: string) =>
    Object.defineProperty(globalThis, "navigator", { value: { userAgent }, configurable: true, writable: true });
  type Faux = {
    permission: string; apresDemande: string; jeton: string | null; erreurRegister?: boolean;
    ordre: string[]; ecouteurs: Map<string, (d: unknown) => void>; retires: number;
  };
  function installer(f: Faux, reponseServeur = 200) {
    const stockage = new Map<string, string>();
    const envois: { methode: string; corps: unknown }[] = [];
    const g = globalThis as Record<string, unknown>;
    g.localStorage = {
      getItem: (k: string) => stockage.get(k) ?? null,
      setItem: (k: string, v: string) => { stockage.set(k, v); },
      removeItem: (k: string) => { stockage.delete(k); },
    };
    g.fetch = async (url: string, init: { method: string; body: string }) => {
      assert.equal(url, "/api/push/natif");
      envois.push({ methode: init.method, corps: JSON.parse(init.body) });
      return { ok: reponseServeur >= 200 && reponseServeur < 300, status: reponseServeur };
    };
    const module = {
      checkPermissions: async () => ({ receive: f.permission }),
      requestPermissions: async () => { f.ordre.push("demande"); f.permission = f.apresDemande; return { receive: f.permission }; },
      register: async () => {
        f.ordre.push("register");
        if (f.erreurRegister) { f.ecouteurs.get("registrationError")?.({ error: "x" }); return; }
        if (f.jeton) f.ecouteurs.get("registration")?.({ value: f.jeton });
      },
      // Comme le vrai pont de l'appli (`cap.addListener` de native-bridge.js, Capacitor iOS
      // 8.5.3) : l'écouteur est rendu TEL QUEL, sans promesse. Un faux `async` laissait passer un
      // `.catch` appelé sur cet objet, qui plantait le tableau de bord de l'appli (relecture du 03/12).
      addListener: (evt: string, cb: (d: unknown) => void) => {
        f.ordre.push(`ecoute:${evt}`); f.ecouteurs.set(evt, cb);
        return { remove: async () => { f.retires++; f.ecouteurs.delete(evt); } };
      },
    };
    g.window = { Capacitor: { isNativePlatform: () => true, getPlatform: () => "ios", Plugins: { PushNotifications: module } } };
    poserNavigateur("Mozilla/5.0 (iPhone) PacevoApp");
    return { stockage, envois };
  }
  const faux = (p: Partial<Faux> = {}): Faux => ({ permission: "prompt", apresDemande: "granted", jeton: JETON_TEL, ordre: [], ecouteurs: new Map(), retires: 0, ...p });

  await test("hors de l'appli : indisponible, rien n'est demandé", async () => {
    const g = globalThis as Record<string, unknown>;
    g.window = {}; poserNavigateur("Mozilla/5.0 (iPhone) Safari");
    assert.equal(pushNatifDisponible(), false);
    assert.equal(await etatPushNatif(), null);
    assert.equal(await activerPushNatif(), "indispo");
    // Un téléphone Android avec le module : pas d'envoi par Apple, donc pas de bouton natif.
    const f = faux();
    installer(f);
    (g.window as { Capacitor: { getPlatform: () => string } }).Capacitor.getPlatform = () => "android";
    assert.equal(pushNatifDisponible(), false, "Android pris pour un iPhone");
  });

  await test("activer : permission demandée, écoute AVANT register, jeton confié au serveur et gardé", async () => {
    const f = faux();
    const { stockage, envois } = installer(f);
    assert.equal(pushNatifDisponible(), true);
    assert.equal(await activerPushNatif(), "active");
    assert.ok(f.ordre.indexOf("ecoute:registration") < f.ordre.indexOf("register"), `ordre : ${f.ordre.join(", ")}`);
    assert.ok(f.ordre.includes("ecoute:registrationError"), "un refus d'Apple ne serait vu qu'au bout de 15 s");
    assert.ok(f.ordre.includes("demande"), "la permission n'a pas été demandée");
    assert.deepEqual(envois, [{ methode: "POST", corps: { jeton: JETON_TEL } }]);
    assert.equal(stockage.get(CLE_JETON_PUSH), JETON_TEL);
    assert.equal(f.retires, 2, "écouteurs laissés branchés");
  });

  await test("refusé : « bloque », sans register ni envoi ; déjà refusé : aucune nouvelle demande", async () => {
    const f = faux({ apresDemande: "denied" });
    const { envois } = installer(f);
    assert.equal(await activerPushNatif(), "bloque");
    assert.ok(!f.ordre.includes("register"));
    assert.equal(envois.length, 0);
    const g = faux({ permission: "denied" });
    installer(g);
    assert.equal(await activerPushNatif(), "bloque");
    assert.ok(!g.ordre.includes("demande"), "iOS ne repose pas la question : la demander ne sert à rien");
    assert.equal(await etatPushNatif(), "bloque");
  });

  await test("Apple refuse le jeton, ou le serveur ne le garde pas : « erreur », rien de gardé", async () => {
    const f = faux({ permission: "granted", erreurRegister: true });
    const a = installer(f);
    assert.equal(await activerPushNatif(), "erreur");
    assert.equal(a.envois.length, 0);
    const g = faux({ permission: "granted" });
    const b = installer(g, 500);
    assert.equal(await activerPushNatif(), "erreur");
    assert.equal(b.stockage.get(CLE_JETON_PUSH), undefined, "jeton gardé alors que le serveur ne l'a pas");
  });

  await test("à l'ouverture : inscrit seulement si déjà permis, sans jamais demander", async () => {
    const f = faux({ permission: "prompt" });
    const a = installer(f);
    await rafraichirPushNatif();
    assert.equal(a.envois.length, 0);
    assert.ok(!f.ordre.includes("demande"), "une question posée à l'ouverture de l'appli");
    const g = faux({ permission: "granted" });
    const b = installer(g);
    await rafraichirPushNatif();
    assert.deepEqual(b.envois, [{ methode: "POST", corps: { jeton: JETON_TEL } }]);
  });

  await test("déconnexion : le jeton est retiré au serveur ; gardé si le retrait échoue", async () => {
    const a = installer(faux());
    a.stockage.set(CLE_JETON_PUSH, JETON_TEL);
    await oublierAppareil();
    assert.deepEqual(a.envois, [{ methode: "DELETE", corps: { jeton: JETON_TEL } }]);
    assert.equal(a.stockage.get(CLE_JETON_PUSH), undefined);
    const b = installer(faux(), 500);
    b.stockage.set(CLE_JETON_PUSH, JETON_TEL);
    await oublierAppareil();
    assert.equal(b.stockage.get(CLE_JETON_PUSH), JETON_TEL, "jeton oublié alors qu'il est encore rattaché au compte");
    const c = installer(faux());
    await oublierAppareil();
    assert.equal(c.envois.length, 0, "appel au serveur sans jeton");
  });

  await test("toucher une notification ouvre une page du site, jamais une adresse ailleurs", async () => {
    const f = faux();
    installer(f);
    const allees: string[] = [];
    const debrancher = brancherOuvertures((c) => allees.push(c));
    await new Promise((r) => setTimeout(r, 0));
    const toucher = f.ecouteurs.get("pushNotificationActionPerformed");
    assert.ok(toucher, "aucune écoute des touchers");
    toucher({ notification: { data: { url: "/dashboard/messages" } } });
    toucher({ notification: { data: { url: "https://exemple.com" } } });
    toucher({ notification: { data: { url: "//exemple.com" } } });
    toucher({ notification: {} });
    assert.deepEqual(allees, ["/dashboard/messages"]);
    debrancher();
    await new Promise((r) => setTimeout(r, 0));
    assert.equal(f.retires, 1, "écoute non débranchée");
    assert.equal(cheminInterne("/\\exemple.com"), null);
    // Un module qui lève à l'écoute ne doit pas faire tomber le tableau de bord qui le monte.
    const fenetre = (globalThis as Record<string, unknown>).window as { Capacitor: { Plugins: { PushNotifications: { addListener: () => never } } } };
    fenetre.Capacitor.Plugins.PushNotifications.addListener = () => { throw new Error("pont absent"); };
    let leve = false;
    try { brancherOuvertures(() => undefined)(); } catch { leve = true; }
    assert.equal(leve, false, "une écoute qui lève fait planter le tableau de bord");
  });

  console.log("\nLES BRANCHEMENTS (lecture du code)");

  await test("la route : session exigée avant tout, jeton validé, compte lu dans la session, erreurs lues", () => {
    const src = codeOf("src/app/api/push/natif/route.ts");
    const posts = src.split("export async function ");
    assert.equal(posts.length, 3, "POST et DELETE attendus");
    for (const p of posts.slice(1)) {
      assert.ok(p.indexOf("if (!user) return") > -1 && p.indexOf("if (!user) return") < p.indexOf("createAdminClient()"), "la clé de service avant le contrôle de session");
      assert.match(p, /if \(error\) \{\s*await journaliserEchec\(/, "erreur de la base ignorée");
    }
    assert.match(src, /user_id: user\.id,\s*jeton,/);
    assert.match(src, /onConflict: "jeton"/);
    assert.match(src, /\.delete\(\)\.eq\("jeton", jeton\)\.eq\("user_id", user\.id\)/, "on pourrait retirer le téléphone d'un autre");
    assert.match(src, /const FORME_JETON = \/\^\[0-9a-f\]\{64,200\}\$\//);
  });

  await test("l'envoi : 410 retire le jeton, tout autre refus se journalise sans rien effacer ; le web inchangé", () => {
    const src = codeOf("src/lib/push/envoyer.ts");
    assert.match(src, /envoyerPushWeb\(userId, charge\)\.catch\(/);
    assert.match(src, /envoyerPushNatif\(userId, charge\)\.catch\(/);
    const natif = src.slice(src.indexOf("async function envoyerPushNatif"), src.indexOf("async function envoyerPushWeb"));
    assert.match(natif, /if \(!configApns\(\)\) return/);
    assert.match(natif, /if \(error\) \{\s*await journaliserEchecUneFois\(/, "lecture des jetons sans lire l'erreur");
    assert.match(natif, /if \(r\.statut === 410\) \{\s*morts\+\+;\s*const \{ error: eSuppr \} = await admin\.from\("push_natifs"\)\.delete\(\)\.eq\("jeton", r\.jeton\)/);
    assert.equal(natif.split(".delete()").length - 1, 1, "un autre refus efface aussi des jetons");
    assert.match(natif, /continue;\s*\}\s*await journaliserEchecUneFois\(admin, \{ source: "push_natif"/);
    const web = src.slice(src.indexOf("async function envoyerPushWeb"));
    assert.match(web, /if \(!configurer\(\)\) return \{ envoyes: 0, morts: 0 \};/);
  });

  await test("la déconnexion retire le téléphone AVANT de fermer la session", () => {
    const src = codeOf("src/lib/auth/deconnexion.ts");
    const i = src.indexOf("await oublierAppareil()");
    assert.ok(i > -1, "le téléphone n'est pas retiré");
    assert.ok(i < src.indexOf("auth.signOut()"), "retiré après la fermeture : la route refuse (401)");
  });

  await test("les Réglages : dans l'appli, le bouton passe par Apple et le texte parle des Réglages de l'iPhone", () => {
    const src = codeOf("src/components/settings/SettingsView.tsx");
    assert.match(src, /if \(pushNatifDisponible\(\)\) \{\s*setNatif\(true\);/);
    assert.match(src, /if \(natif\) \{\s*const etat = await activerPushNatif\(\);/);
    assert.match(src, /setIosAInstaller\(ios && !standalone && !estAppliNative\(\)\)/, "l'appli conseille d'installer l'app");
    assert.match(src, /perm === "denied" \? \(natif \? \(PUSH_NATIF_BLOQUE\[lang as Lang\]/);
    for (const l of ["fr", "en", "de", "es", "pt"] as const) assert.match(PUSH_NATIF_BLOQUE[l], /Pacevo\.$/, `texte ${l}`);
  });

  await test("« Activées » ne ment pas : tant que « Conseils du coach IA » est éteint, l'appli dit de l'allumer", () => {
    // Le 03/12/2026, l'appli affichait « Notifications activées » à qui n'en recevrait aucune :
    // la seule notification (« plan prêt ») exige l'accord `notif_coach`, éteint par défaut.
    assert.match(codeOf("src/lib/notify/planReady.ts"), /if \(!p\?\.notif_coach\) return/, "la condition a changé : la phrase ne dit plus vrai");
    const src = codeOf("src/components/settings/SettingsView.tsx");
    assert.match(src, /\{natif && profile\.notif_coach !== true && \(\(\) => \{\s*const c = PUSH_NATIF_CONDITION\[lang as Lang\]/, "la condition n'est pas affichée dans l'appli");
    assert.match(src, /\{c\.avant\}<Link href="\/dashboard\/profile"[^>]*>\{c\.interrupteur\}<\/Link>\{c\.apres\}/, "la phrase ne mène pas au profil");
    // Le nom cité est exactement celui de l'interrupteur, dans chaque langue.
    const profil = readFileSync("src/components/profile/ProfileSettings.tsx", "utf8");
    const noms = [...profil.matchAll(/"notif\.coach": "([^"]+)"/g)].map((m) => m[1]);
    assert.equal(noms.length, 5, "libellés de l'interrupteur introuvables");
    (["fr", "en", "de", "es", "pt"] as const).forEach((l, i) => {
      assert.ok(PUSH_NATIF_CONDITION[l].interrupteur.includes(noms[i]), `${l} : « ${PUSH_NATIF_CONDITION[l].interrupteur} » ne nomme pas « ${noms[i]} »`);
    });
    const fiche = readFileSync("appli/store/fiche-app-store.md", "utf8");
    assert.doesNotMatch(fiche, /notif_coach` déjà demandé/, "la fiche dit l'accord déjà demandé");
    assert.match(fiche, /Compte de démonstration avec « Conseils du coach IA » allumé/, "la liste finale oublie l'accord du compte de démonstration");
    assert.match(readFileSync("appli/README.md", "utf8"), /16\. Notifications[\s\S]{0,400}Conseils du coach IA/, "l'essai 16 n'allume pas l'interrupteur");
  });

  await test("le tableau de bord monte PushNatif, qui ne demande rien et n'ouvre que dans l'appli", () => {
    assert.match(codeOf("src/app/dashboard/layout.tsx"), /<PushNatif \/>/);
    const c = codeOf("src/components/natif/PushNatif.tsx");
    assert.match(c, /if \(!pushNatifDisponible\(\)\) return;/);
    assert.match(c, /return brancherOuvertures\(/, "écoute jamais débranchée");
    assert.doesNotMatch(c, /activerPushNatif|requestPermissions/, "permission demandée à l'ouverture");
  });

  await test("la course guidée : GPS par startRunTracking, sans démo inventée NULLE PART (21/12/2026), horloge en temps réel", () => {
    const src = codeOf("src/components/ghost-runner/GhostRunner.tsx");
    assert.doesNotMatch(src, /watchPosition|clearWatch/, "le GPS du navigateur appelé en direct : rien en arrière-plan");
    assert.equal(src.split(/(?<!function )demarrerGps\(\);/).length - 1, 2, "les deux séances ne passent pas par demarrerGps");
    assert.match(src, /startRunTracking\(onGpsPosition, \(e: ErreurGps\) => \{ if \(e === "refus"\) \{ setGpsRefus\(true\); abandon\(\); \} \}\)\s*\.then\(\(arret\) => \{ if \(annule\) arret\(\); else arretGpsRef\.current = arret; \}\)\s*\.catch\(abandon\)/);
    // La démo de 8 s est supprimée partout : sans 4G, le premier point arrive souvent plus tard.
    assert.doesNotMatch(src, /"sim"|window\.setTimeout\([^\n]*modeRef/, "la distance avance de nouveau toute seule quand le GPS tarde");
    assert.equal(src.split("for (let k = secondesEcoulees(); k > 0 && intervalRef.current !== null; k--) {").length - 1, 2);
    // Deux départs, et la remise à plat de la pause automatique (21/12/2026) : le temps arrêté n'est pas rattrapé.
    assert.equal(src.split("horlogeRef.current = Date.now();").length - 1, 3);
    assert.match(src, /if \(pauseAutoRef\.current\.enPause\) horlogeRef\.current = Date\.now\(\);/);
    assert.match(src, /const n = Math\.floor\(\(Date\.now\(\) - horlogeRef\.current\) \/ 1000\);\s*if \(n <= 0\) return 0;\s*horlogeRef\.current \+= n \* 1000;/);
    // Six : demarrerGps (repartir propre), les quatre fins de séance et le démontage de la page.
    assert.equal(src.split("arreterGps();").length - 1, 6, "un arrêt de séance laisse le GPS tourner");
    const geo = codeOf("src/lib/native/geo.ts");
    assert.match(geo, /gpsNatifDisponible = \(\): boolean => isNativeApp\(\) && !!cap\(\)\?\.Plugins\?\.BackgroundGeolocation/);
    assert.match(geo, /backgroundMessage:/, "sans backgroundMessage, le module ne suit plus en arrière-plan");
  });

  console.log("\nLA COQUILLE IPHONE (appli/)");

  await test("Info.plist et les 5 langues : arrière-plan « location » seul, et la phrase de « Pendant l'utilisation » (plus de « Toujours » depuis le 17/12/2026)", () => {
    // Le suivi écran verrouillé tourne avec « Pendant l'utilisation » : le module GPS est corrigé
    // pour ne plus demander « Toujours » (appli/scripts/gps-pendant-utilisation.cjs, gardé par
    // tests/appli-native.test.ts), et la phrase de « Toujours » a quitté l'appli.
    const plist = brut("appli/ios/App/App/Info.plist").replace(/<!--[\s\S]*?-->/g, "");
    assert.match(plist, /<key>UIBackgroundModes<\/key>\s*<array>\s*<string>location<\/string>\s*<\/array>/);
    assert.doesNotMatch(plist, /NSLocationAlways/, "l'appli déclare de nouveau une autorisation « Toujours »");
    assert.match(plist, /<key>NSLocationWhenInUseUsageDescription<\/key>\s*<string>[^<]{40,}<\/string>/);
    for (const l of ["fr", "en", "de", "es", "pt"]) {
      const strings = brut(`appli/ios/App/App/${l}.lproj/InfoPlist.strings`);
      assert.match(strings, /"NSLocationWhenInUseUsageDescription" = "[^"]{40,}";/, `langue ${l}`);
      assert.doesNotMatch(strings, /NSLocationAlways/, `langue ${l} : phrase de « Toujours » revenue`);
    }
  });

  await test("notifications : AppDelegate passe le jeton au module, droit aps-environment déclaré dans les deux configurations", () => {
    const d = brut("appli/ios/App/App/AppDelegate.swift");
    assert.match(d, /didRegisterForRemoteNotificationsWithDeviceToken deviceToken: Data\) \{\s*NotificationCenter\.default\.post\(name: \.capacitorDidRegisterForRemoteNotifications, object: deviceToken\)/);
    assert.match(d, /didFailToRegisterForRemoteNotificationsWithError error: Error\) \{\s*NotificationCenter\.default\.post\(name: \.capacitorDidFailToRegisterForRemoteNotifications, object: error\)/);
    assert.match(brut("appli/ios/App/App/App.entitlements"), /<key>aps-environment<\/key>\s*<string>development<\/string>/);
    assert.equal(brut("appli/ios/App/App.xcodeproj/project.pbxproj").split("CODE_SIGN_ENTITLEMENTS = App/App.entitlements;").length - 1, 2);
    const conf = codeOf("appli/capacitor.config.ts");
    assert.match(conf, /presentationOptions: \["badge", "sound", "banner", "list"\]/);
    assert.match(conf, new RegExp(`appId: "${ID_APPLI.replace(/\./g, "\\.")}"`), "ID_APPLI n'est plus l'appId de la coquille");
  });

  await test("le module GPS est déclaré partout à la même version (package.json, verrou, paquet Swift)", () => {
    const pkg = JSON.parse(brut("appli/package.json"));
    const lock = JSON.parse(brut("appli/package-lock.json"));
    const v = pkg.dependencies["@capacitor-community/background-geolocation"];
    assert.equal(v, "1.3.2");
    assert.equal(lock.packages[""].dependencies["@capacitor-community/background-geolocation"], v);
    assert.equal(lock.packages["node_modules/@capacitor-community/background-geolocation"].version, v);
    assert.match(lock.packages["node_modules/@capacitor-community/background-geolocation"].integrity, /^sha512-/);
    const spm = brut("appli/ios/App/CapApp-SPM/Package.swift");
    assert.match(spm, /\.package\(name: "CapacitorCommunityBackgroundGeolocation", path: "\.\.\/\.\.\/\.\.\/node_modules\/@capacitor-community\/background-geolocation"\)/);
    assert.match(spm, /\.product\(name: "CapacitorCommunityBackgroundGeolocation", package: "CapacitorCommunityBackgroundGeolocation"\)/);
  });

  await test("le flux remet les droits dans l'archive non signée et échoue s'ils manquent", () => {
    // Depuis le 17/12/2026, la signature est dans un script commun aux deux tâches du flux
    // (appli/scripts/signer-archive.sh, détaillé et rejoué par tests/appli-native.test.ts).
    const y = brut(".github/workflows/appli-ios.yml");
    const i = y.indexOf('bash ../../scripts/signer-archive.sh "$APP" App/App.entitlements', y.indexOf("Pacevo.xcarchive"));
    assert.ok(i > -1, "archive sans droits : aucune notification n'arriverait");
    assert.ok(i < y.indexOf("xcodebuild -exportArchive"), "droits remis après l'export");
    const sh = brut("appli/scripts/signer-archive.sh");
    assert.match(sh, /codesign --force --sign - --timestamp=none --entitlements "\$DROITS" "\$APP"/);
    assert.match(sh, /plutil -convert xml1 -o "\$DROITS" "\$DROITS_SOURCE"/);
    assert.match(sh, /if ! codesign -d --entitlements - "\$APP" 2>\/dev\/null \| grep -q "aps-environment"; then\s*echo "::error::[^"]*"\s*exit 1/);
  });

  await test("la table : jeton unique, RLS avec politique, aucun « drop »", () => {
    const sql = brut("supabase/migrations/050_push_natifs.sql").replace(/--.*$/gm, "");
    assert.match(sql, /jeton\s+text not null unique/);
    assert.match(sql, /alter table public\.push_natifs enable row level security;/);
    assert.match(sql, /create policy push_natifs_self on public\.push_natifs\s+for all\s+using \(auth\.uid\(\) = user_id\)\s+with check \(auth\.uid\(\) = user_id\);/);
    assert.doesNotMatch(sql, /\bdrop\b/i);
  });

  await test("la notification « plan à jour » : le prénom du profil seul, jamais le début de l'adresse", () => {
    // La politique (§5) annonce « ton prénom s'il figure dans ton profil » : le repli de l'e-mail
    // (`email.split("@")[0]`) envoyait une partie de l'adresse à Apple sans le dire.
    const src = codeOf("src/lib/notify/planReady.ts");
    const appel = src.slice(src.indexOf("await envoyerPush("), src.indexOf("}).catch(", src.indexOf("await envoyerPush(")));
    assert.ok(appel.length > 0, "l'envoi de la notification a disparu de planReady");
    assert.doesNotMatch(appel, /firstName|email/, "la notification reprend un prénom tiré de l'adresse");
    assert.match(appel, /body: prenomProfil \? `\$\{prenomProfil\}, ta séance du jour t'attend\.` : "Ta séance du jour t'attend\.",/);
    assert.match(src, /const prenomProfil = String\(p\.full_name \?\? ""\)\.trim\(\)\.split\(\/\\s\+\/\)\[0\];/, "le prénom de la notification ne vient plus du seul profil");
  });

  console.log(`\n${passed} test(s) passé(s), ${fails.length} échec(s)`);
  if (fails.length) { for (const f of fails) console.log("  ✗ " + f); process.exit(1); }
}

main().catch((e) => { console.error(e); process.exit(1); });
