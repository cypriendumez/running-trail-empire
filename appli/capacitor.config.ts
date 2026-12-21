// ─────────────────────────────────────────────────────────────────────────────
//  LA COQUILLE NATIVE DE PACEVO (iPhone, Android) — 05/11/2026.
//
//  L'appli affiche le site en ligne (https://pacevo.fr) : une seule application à
//  maintenir, et chaque déploiement Vercel arrive dans l'appli sans repasser par Apple.
//  Ce qui est natif passe par le pont que Capacitor injecte dans la page
//  (`window.Capacitor.Plugins`) : l'achat intégré (RevenueCat) et les notifications.
//  Le site n'importe donc AUCUN paquet Capacitor (src/lib/natif/appli.ts).
//
//  ⚠️ `appendUserAgent` est la signature de l'appli : le serveur la lit pour refuser le
//  paiement web dans l'appli (règle 3.1.1 d'Apple) — voir `estAppliNativeUA`.
//  ⚠️ `appId` est définitif dès le PREMIER ENVOI d'une construction à App Store Connect
//  (TestFlight compris), pas seulement à la publication.
//
//  ⚠️ L'APPLI S'OUVRE SUR L'APPLICATION, JAMAIS SUR LA VITRINE (02/12/2026). L'accueil
//  public affiche les prix du web et des offres hors achat intégré : une appli qui démarre
//  dessus est refusée (règle 3.1.1). C'est le SERVEUR qui s'en charge : à cette signature,
//  `/` répond par une redirection vers `/dashboard` (`next.config.ts`).
//  Ne PAS régler `server.appStartPath` pour autant : Capacitor iOS 8.5.3
//  (`CAPBridgeViewController.loadWebView`) cherche alors un fichier `www/dashboard` DANS
//  l'appli et la quitte (`exit(1)`) s'il manque. Le test `tests/appli-native.test.ts` le garde.
// ─────────────────────────────────────────────────────────────────────────────
import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "fr.pacevo.app",
  appName: "Pacevo",
  // La page de secours (`www/index.html`), affichée quand un chargement échoue.
  webDir: "www",
  server: {
    // ⚠️ LA BARRE FINALE EST UNE PROTECTION (03/12/2026). Capacitor iOS 8.5.3 décide qu'une page
    // est « de l'appli » en comparant le DÉBUT de son adresse à celle-ci
    // (`WebViewDelegationHandler.decidePolicyFor`, `starts(with: serverURL.absoluteString)`).
    // Sans la barre, https://pacevo.fr.exemple.com/… ou https://pacevo.fr@exemple.com/…
    // s'ouvraient DANS l'appli, sans barre d'adresse et avec le pont natif. WebKit écrit
    // toujours https://pacevo.fr/ avec sa barre : les vraies pages de l'appli passent.
    // ⚠️ ANDROID : SANS LA BARRE. Capacitor Android met cette adresse dans les règles d'origine
    // du pont, qui n'acceptent aucun chemin : refusée, il retomberait en silence sur l'ancien
    // pont ouvert aux iframes. `scripts/adresse-android.cjs` (crochet `capacitor:copy:after`)
    // la retire dans la copie Android, et le flux `appli-android.yml` le vérifie.
    url: "https://pacevo.fr/",
    cleartext: false,
    // Pas de réseau, site injoignable : la page de secours. Sans ce réglage, l'iPhone reste
    // sur un écran vide (`WebViewDelegationHandler.didFailProvisionalNavigation`).
    errorPath: "index.html",
    // Les domaines affichés dans l'appli EN PLUS de `url` ; tout autre lien s'ouvre dans Safari.
    // L'autorisation intervals.icu sort de pacevo.fr puis y revient (le retour lit un cookie de
    // la fenêtre de l'appli : elle ne peut pas se faire dans Safari).
    // ⚠️ Chaque domaine listé reçoit le pont natif (achat, notifications) : `JSExport.swift`
    // l'injecte dans toute page principale, sans regarder son origine. D'où le retrait, le
    // 02/12/2026, de `*.supabase.co` (qui couvrait les pages de N'IMPORTE QUEL projet Supabase)
    // et de `accounts.google.com` : ils ne servaient qu'à la connexion Google, que Google refuse
    // dans une fenêtre intégrée (« disallowed_useragent ») et que le site n'y propose plus
    // (`BoutonsOAuth`, `data-hors-appli`).
    // ⚠️ NE PAS y remettre `pacevo.fr` (retiré le 02/12/2026). Les pages https://pacevo.fr/… sont
    // déjà celles de l'appli (`url`). Listé ici, le domaine est accepté QUEL QUE SOIT LE PROTOCOLE
    // (`WebViewDelegationHandler.decidePolicyFor` ne regarde que l'hôte) : le lien d'abonnement
    // `webcal://pacevo.fr/…` (Réglages → agenda) était alors chargé dans la fenêtre web, qui ne
    // sait pas le lire, au lieu d'être confié à l'app Calendrier.
    allowNavigation: ["*.pacevo.fr", "intervals.icu"],
  },
  // Le fond visible avant le premier affichage et quand on tire la page : celui du site.
  // ⚠️ SANS RÉSEAU (21/12/2026) : iOS n'autorise les pages gardées (service worker) qu'aux applis qui
  // s'engagent à ne naviguer que chez elles : ce réglage ET `WKAppBoundDomains` (Info.plist). Tout
  // domaine d'`allowNavigation` doit y figurer, sinon iOS refuse d'y aller ; `capacitor:` aussi,
  // l'adresse de la page de secours (lu dans WebKit, `WebsiteDataStoreCocoa.mm`).
  ios: { appendUserAgent: "PacevoApp", limitsNavigationsToAppBoundDomains: true, contentInset: "automatic", backgroundColor: "#FAFAFA" },
  android: { appendUserAgent: "PacevoApp" },
  plugins: {
    // Une notification reçue pendant que l'appli est ouverte s'affiche quand même. « alert » est
    // obsolète sur iOS (notice du module, 8.1.3) : « banner » et « list » le remplacent.
    PushNotifications: { presentationOptions: ["badge", "sound", "banner", "list"] },
  },
};

export default config;
