# L'appli Pacevo des stores (iPhone, Android)

`appli/` est une **coquille Capacitor** : une application native presque vide qui affiche
https://pacevo.fr dans une fenêtre web. Une seule application à maintenir : chaque mise en ligne
du site arrive dans l'appli sans repasser par Apple. Ce qui est natif passe par le pont que
Capacitor injecte dans la page (`window.Capacitor.Plugins`) : l'achat intégré (RevenueCat), les
notifications (`src/lib/push/natif.ts`) et le GPS écran verrouillé (`src/lib/native/geo.ts`).
Le site n'importe aucun paquet Capacitor (`src/lib/natif/`).

État au 03/12/2026 : le projet iPhone existe et il est réglé, **mais il n'a jamais été compilé
ni lancé** (pas de Xcode sur le Mac de travail, macOS trop ancien). Rien n'est envoyé à Apple.
Android est commencé le même jour : le projet `android/` existe et il est réglé, **mais il n'a
jamais été compilé** (ni Java ni SDK Android sur le Mac) ; le flux `appli-android.yml` le
compilera sur GitHub. Rien n'est envoyé à Google. Suite et démarches :
`store/fiche-google-play.md`.

## Ce qu'il y a ici

| Chemin | Rôle |
|---|---|
| `capacitor.config.ts` | Identifiant `fr.pacevo.app`, adresse du site, signature `PacevoApp`, domaines affichés dans l'appli, page de secours |
| `www/index.html` | La page de secours (pas de réseau, site injoignable). Elle vit DANS l'appli, sans aucune ressource externe |
| `ios/App/App.xcodeproj` | Le projet Xcode (Swift Package Manager, pas de CocoaPods) |
| `ios/App/App/Info.plist` | Langues, textes des autorisations, iPhone seul, portrait |
| `ios/App/App/xx.lproj/InfoPlist.strings` | Les textes des autorisations en fr, en, de, es, pt |
| `ios/App/App/PrivacyInfo.xcprivacy` | Le manifeste de confidentialité d'Apple : aucun suivi, les données de la fiche (section 7), l'API à motif requis réellement appelée |
| `ios/App/App/SceneDelegate.swift` | La fenêtre web, avec le geste « glisser pour revenir » |
| `ios/App/ExportOptions.plist` | Réglages de l'envoi vers App Store Connect |
| `store/fiche-app-store.md` | Les textes de la fiche du store et les réponses aux questionnaires d'Apple |
| `../.github/workflows/appli-ios.yml` | Construction (et plus tard envoi TestFlight) sur une machine macOS de GitHub |
| `android/app/src/main/AndroidManifest.xml` | Réglages Android : `singleTop` (achats), sauvegarde coupée, GPS facultatif, service GPS refermé |
| `android/app/src/main/res/` | Icônes (adaptatives, rondes, monochrome), icône de notification, écrans de lancement |
| `store/fiche-google-play.md` | La fiche Google Play, les formulaires de la Play Console et ce qui reste à faire |
| `../.github/workflows/appli-android.yml` | Contrôle à chaque pull request, AAB signé à la demande, sur une machine ubuntu de GitHub |
| `scripts/adresse-android.cjs` | Crochet `capacitor:copy:after` : retire la barre finale de l'adresse dans la copie Android (sinon Capacitor retombe en silence sur l'ancien pont, ouvert aux iframes) |
| `scripts/gps-pendant-utilisation.cjs` | Crochet `capacitor:update:before` : corrige le module GPS installé par `npm ci` pour qu'il ne demande que « Pendant l'utilisation », jamais « Toujours » |
| `scripts/signer-archive.sh` | Signe l'archive non signée comme Xcode (cadres embarqués d'abord, puis l'appli) et la contrôle ; lancé par les deux tâches du flux iPhone |
| `.gitignore` | Aucune clé, aucun compte de service, aucun `google-services.json` dans le dépôt public |

Ne sont **pas** dans git (reconstruits par `npx cap sync ios`) : `node_modules/`,
`ios/App/App/public/`, `ios/App/App/capacitor.config.json`, `ios/App/App/config.xml`. Côté
Android (reconstruits par `npx cap sync android`) : `android/app/src/main/assets/public/`,
`android/app/src/main/assets/capacitor.config.json`,
`android/app/src/main/assets/capacitor.plugins.json`, `android/app/src/main/res/xml/config.xml`,
`android/capacitor-cordova-android-plugins/`. Avant toute synchro locale, `npm ci` dans
`appli/` (dossier réel, jamais un lien) : sinon un module manquant disparaît du projet.

## Construire

Il faut **Xcode 26 ou plus récent** (exigé par Apple pour tout envoi depuis le 28/04/2026) et
Node 22 ou plus (exigé par Capacitor 8).

Sans Mac récent, c'est GitHub qui construit (`.github/workflows/appli-ios.yml`, machines macOS
gratuites pour un dépôt public). Le flux a deux tâches :

- **Contrôle**, sans aucun secret : compile l'appli pour le simulateur, la lance, vérifie
  qu'elle tourne encore une minute plus tard et garde trois captures d'écran (en bas de la page
  du passage, « Artifacts »). Il part seul à chaque pull request qui touche `appli/`, ou à la
  main **une fois le flux fusionné dans main** (GitHub ne lance à la main qu'un flux de la
  branche par défaut) : onglet **Actions** → « Appli iPhone » → *Run workflow*.
- **Envoi TestFlight**, à la main seulement (case « envoi »), après un contrôle réussi, donc lui
  aussi après la fusion dans main. Il lui faut le compte Apple Developer, la fiche de l'app dans
  App Store Connect, l'accès à l'API App Store Connect (le titulaire le demande, Apple l'examine
  au cas par cas : `store/fiche-app-store.md`, section 11, étape 8) et, dans
  *Settings → Secrets and variables → Actions* du dépôt, trois secrets (`ASC_KEY_ID`,
  `ASC_ISSUER_ID`, `ASC_KEY_P8`) et une variable (`APPLE_TEAM_ID`), décrits dans l'en-tête du
  flux. Chaque construction porte le numéro du passage et de sa tentative : un passage relancé
  (« Re-run jobs ») envoie donc un numéro neuf, qu'Apple accepte. ⚠️ Cet envoi n'a jamais tourné :
  sa façon de signer est un pari, expliqué au même endroit.

Tant que le site en ligne n'a pas la redirection de `next.config.ts`, la capture du contrôle
montre la page d'accueil publique : attendu avant la mise en ligne, défaut après.

La clé d'API d'Apple (fichier `.p8`) ne se télécharge qu'une fois et ouvre le compte
développeur. Elle va dans les secrets de GitHub et dans un trousseau de mots de passe, jamais
dans ce dépôt public (`.gitignore` l'écarte), jamais dans une capture d'écran. La clé d'achat
intégré (`SubscriptionKey_….p8`), qui va dans RevenueCat, est une autre clé, avec les mêmes
précautions.

Sur un Mac avec Xcode :

```bash
cd appli && npm ci
```

```bash
cd appli && npx cap sync ios
```

```bash
cd appli && npx cap open ios
```

⚠️ `npm ci`, jamais `npm install <paquet>@latest` : Capacitor 9 est sorti, la coquille est en
8.5.3 et les versions sont figées dans `package.json`. Monter de version est un chantier à part
(guide de migration de Capacitor, puis nouvel essai complet sur téléphone).

## Les réglages, et pourquoi

Chacun est gardé par `tests/appli-native.test.ts` (qui rejoue aussi la page de secours).

- **L'appli s'ouvre sur le tableau de bord, jamais sur la vitrine.** La page d'accueil publique
  affiche les prix du site ; Apple n'admet dans l'appli que l'achat intégré (règle 3.1.1). C'est
  le serveur qui redirige `/` vers `/dashboard` à la signature `PacevoApp` (`next.config.ts`).
  Ne **pas** régler `server.appStartPath` : sur iPhone, Capacitor cherche alors un fichier du
  même nom dans l'appli et la ferme au lancement s'il manque.
- **`server.errorPath`** : sans lui, un lancement sans réseau laisse un écran vide. Capacitor
  affiche cette page à chaque chargement en échec, y compris quand une navigation est annulée
  par la suivante. D'où sa logique : elle rouvre le tableau de bord à sa place
  (`location.replace`, jamais `history.back()`), une seule tentative à la fois, et des
  tentatives automatiques espacées de 20 s.
- **`server.url` finit par une barre** (`https://pacevo.fr/`). Capacitor 8.5.3 juge qu'une page
  est « de l'appli » en comparant le DÉBUT de son adresse à ce réglage
  (`WebViewDelegationHandler.swift`). Sans la barre, `https://pacevo.fr.exemple.com/…` ou
  `https://pacevo.fr@exemple.com/…` s'ouvraient dans l'appli, sans barre d'adresse et avec le
  pont natif. Les vraies pages, que WebKit écrit toujours `https://pacevo.fr/…`, passent.
- **`allowNavigation`** : les domaines affichés dans l'appli en plus de pacevo.fr. Chaque
  domaine listé reçoit le pont natif (achat, notifications), quel que soit le protocole.
  `pacevo.fr` lui-même n'y figure pas : le lien d'agenda `webcal://pacevo.fr/…` serait chargé
  dans la fenêtre web au lieu de s'ouvrir dans l'app Calendrier. Tout autre lien part dans Safari.
- **`limitsNavigationsToAppBoundDomains` et `WKAppBoundDomains`** : les deux ensemble permettent à
  l'appli iPhone de garder des pages sans réseau. Un domaine ajouté à `allowNavigation` s'ajoute
  aussi dans `WKAppBoundDomains`, sinon iOS refuse d'y aller. Jamais essayé sur un vrai iPhone.
- **Langues** (`CFBundleLocalizations`, dossiers `xx.lproj`) : la fenêtre web annonce au site
  les langues que l'appli déclare. Sans elles, un iPhone en français demandait le site en anglais.
  Aucune page d'Apple ne documente ce lien : point 3 de la liste d'essais.
- **`arm64`** dans `UIRequiredDeviceCapabilities` (le gabarit de Capacitor portait `armv7`) :
  c'est la valeur qu'Apple demande pour une appli 64 bits, fixée avant la 1.0 parce que cette
  liste ne peut ensuite que s'assouplir.
- **Textes des autorisations** : position (enregistrer une sortie, carte), appareil photo
  (photo de profil, publication, message, lecture du code d'un ami), ajout aux photos. Sans son
  texte, iOS ferme l'appli au moment de la demande. Le site ne propose jamais de filmer (il
  faudrait le micro) : un test l'impose sur chaque champ de fichier.
- **iPhone seul, portrait** (réglage `TARGETED_DEVICE_FAMILY = 1` du projet Xcode). Apple ne
  demande alors aucune capture d'iPad, mais l'appli reste installable sur iPad en mode
  compatibilité, et Apple demande de l'y avoir essayée avant de la soumettre (règle 2.4.1 : une
  appli iPhone devrait tourner sur iPad).
- **Pas de `UISceneStoryboardFile`** : avec cette clé, iOS crée à chaque lancement une seconde
  fenêtre web inutile (guide « Updating to 8.5 » de Capacitor).
- **Geste « retour »** (`FenetrePacevo`) : l'appli n'a ni barre d'adresse ni bouton Retour ;
  c'est le seul chemin pour revenir d'une page hors de Pacevo (autorisation intervals.icu).
- **Position « Pendant l'utilisation » seulement, jamais « Toujours »** (17/12/2026). Le module
  `@capacitor-community/background-geolocation` 1.3.2 demandait « Toujours » dès qu'une sortie
  démarrait (`backgroundMessage`), et tentait de monter un accord déjà donné. Il n'en a pas
  besoin : avec « Pendant l'utilisation », une sortie lancée au premier plan continue d'être
  suivie écran verrouillé (`allowsBackgroundLocationUpdates`, `UIBackgroundModes` = location),
  avec la pilule bleue (documentation de Core Location). Le module vient de npm et le paquet Swift
  le compile depuis `node_modules` : le crochet `scripts/gps-pendant-utilisation.cjs`
  (`capacitor:update:before`, donc à chaque `npx cap sync`) le corrige après chaque `npm ci`.
  Capacitor lance ses crochets lui-même : `npm ci --ignore-scripts` ne les empêche pas, et un
  échec de ce crochet arrête la synchro. Il ne reconnaît que le texte exact de la 1.3.2 : une
  autre version fait échouer la synchro, à relire avant de compiler. Le flux relit le module
  après la synchro et cherche `requestAlwaysAuthorization` dans l'appli compilée. Info.plist et
  les cinq `InfoPlist.strings` n'ont donc plus de phrase pour « Toujours », et la phrase de
  « Pendant l'utilisation » dit le suivi écran verrouillé.
- **Manifeste de confidentialité** (`PrivacyInfo.xcprivacy`, 17/12/2026) : aucun suivi, aucun
  domaine de suivi ; les données de la section 7 de `store/fiche-app-store.md`, toutes liées au
  compte, avec ses finalités (« App Functionality », et « Product Personalization » ou
  « Analytics » là où la fiche le dit) ; mêmes réponses que le formulaire publié le 01/01/2027.
  API à motif requis : `UserDefaults` (motif CA92.1) seulement, appelée par PurchasesHybridCommon
  (module d'achat RevenueCat, compilé dans l'appli) ; les sources iOS des autres modules et de
  l'appli n'en appellent aucune (relu le 17/12/2026). Capacitor, Cordova et RevenueCat portent
  leurs propres manifestes. À relire à chaque montée de version d'un module, avec le formulaire
  « Confidentialité de l'app » d'App Store Connect, qui doit dire la même chose.
- **Signature de l'archive** (`scripts/signer-archive.sh`, 17/12/2026) : l'archive est construite
  sans signature, puis signée « ad hoc » de l'intérieur vers l'extérieur, comme Xcode : chaque
  cadre embarqué (`Frameworks/*.framework` : Capacitor, Cordova) d'abord, puis l'appli avec ses
  droits. Signer l'appli seule laissait les cadres sans signature, et `codesign --verify --deep`
  ne le voyait pas (essai sur une appli factice) : chaque cadre est vérifié à part. Le contrôle
  des pull requests construit la même archive Release et la signe par le même script, sans
  secret : un défaut de signature apparaît dès la pull request.
- **Aucun lien vers Pacevo en nouvel onglet** (17/12/2026). Capacitor iOS confie à Safari toute
  nouvelle fenêtre (`target="_blank"`, `window.open`), pacevo.fr compris
  (`WebViewDelegationHandler`, `createWebViewWith`) : la page y perd la session, et une page
  tarifs y montrerait le paiement du site. Un lien interne passe par `cibleLien`
  (`src/lib/natif/liens.ts`), qui retire la cible dans l'appli ; `tests/appli-native.test.ts`
  recense chaque lien en nouvel onglet et chaque `window.open` de `src/`.

## Ce que le site fait autrement dans l'appli

Le site reconnaît l'appli à sa signature d'agent utilisateur (`estAppliNativeUA`,
`src/lib/natif/appli.ts`). Le layout racine pose alors `data-appli` sur `<html>`, et tout
élément marqué `data-hors-appli` est masqué avant le premier affichage.

- Paiement : la page d'abonnement achète par le store ; le serveur refuse Stripe et son portail.
- **L'écran d'achat dit ce que le store fera, pas ce que fait le site** (règles 3.1.1 et 3.1.2
  d'Apple). Le bouton ne promet aucun jour d'essai (les jours restants sont un report que seul
  le paiement du site accorde) ; le paragraphe « ta carte bancaire est demandée »
  n'y est pas ; une note dit le renouvellement automatique et où résilier, suivie des
  liens vers les conditions et la confidentialité et de « Restaurer mes achats ».
- **Aucun nom de l'autre plateforme** (règle 2.3.10). Les textes qui dépendent du store sont
  écrits deux fois, pour iPhone et pour Android (`src/lib/natif/achatI18n.ts`) : la note d'achat,
  la carte « Résilier mon abonnement » du profil et le lien vers la gestion des abonnements. Les
  badges « télécharger l'appli » sont masqués. L'aide de l'agenda ne parle d'Android qu'à un
  téléphone Android ; la boutique décrit les montres Samsung sans nommer Android.
- **Jamais deux abonnements** (règle 3.1.2(b)) : un abonné du site ne voit pas de bouton d'achat
  dans l'appli, et le site refuse de vendre un abonnement à un compte qui en a déjà un.
- Prix du site : masqués dans les réglages du profil (le store facture les siens).
- Suppression du compte : un abonné lit que l'abonnement pris dans l'appli ne s'arrête pas avec
  le compte, avec un lien direct vers la gestion des abonnements de son store (règle
  5.1.1(v)) ; celui du site, lui, est résilié par la suppression.
- Capteur cardio Bluetooth (séance guidée à la fréquence cardiaque) : bouton masqué, la fenêtre
  web d'une appli n'a pas le Bluetooth. La séance marche sans capteur.
- Connexion par Google : masquée (Google refuse sa connexion dans une fenêtre intégrée). L'aide
  « ce compte a été créé avec Google » propose de choisir un mot de passe.
- Export de fichier (GPX, « mes données ») : la feuille de partage d'iOS remplace le
  téléchargement, qui ne fait rien dans la fenêtre de l'appli (`src/lib/natif/telecharger.ts`).
- Invite « installer l'application » du navigateur : absente.

Deux façons de faire, selon le besoin : `data-hors-appli` masque un élément dès la première
peinture (prix, badges, boutons) ; `useAppliNative()` et `usePlateformeNative()`
(`src/lib/natif/useAppli.ts`) servent aux textes qui changent, et ne répondent qu'après le
montage.

## À essayer sur un vrai iPhone (rien de ceci n'a pu l'être)

Tout ce qui suit a été réglé en lisant le code de Capacitor, pas en le voyant tourner.

1. L'appli se lance et arrive sur la connexion ou le tableau de bord, jamais sur la vitrine.
2. Première ouverture en mode avion : la page « Pas de connexion » s'affiche ; après une ouverture
   en ligne, connecté, le mode avion ouvre l'accueil, le calendrier et Enregistrer ; le réseau revenu, l'appli
   repart seule ou au bouton.
3. La langue du site suit celle du téléphone.
4. Photo de profil : « Prendre une photo » ouvre l'appareil photo après la demande d'accès.
5. Enregistrer une sortie : la demande de position s'affiche une seule fois (une seconde
   demande, celle de la fenêtre web, est possible : à relever).
6. Export GPX d'un parcours et « Télécharger mes données » : la feuille de partage s'ouvre.
7. Réglages → agenda → Apple : l'abonnement s'ouvre dans l'app Calendrier.
8. Relier sa montre (intervals.icu) : aller-retour dans l'appli ; le geste « retour » ramène.
9. Un lien externe (réseaux sociaux, site d'une course) s'ouvre dans Safari ; toutes les pages
   de pacevo.fr restent dans l'appli (la barre finale de `server.url` n'a été vérifiée que dans
   le code de Capacitor).
10. Tirer pour actualiser, clavier sur les formulaires, zones sûres en haut et en bas.
11. Connexion, inscription, « mot de passe oublié » et changement de mot de passe : aucune case
    Cloudflare ne s'affiche (22/12/2026 ; le site la garde) et la connexion aboutit. La case ne
    revient qu'après un afflux de demandes (plafonds de `src/lib/auth/antiRobotAppli.ts`) : la
    cocher doit alors laisser passer.
12. Page des formules : le prix renvoyé par Apple est le plus gros chiffre de l'écran ;
    « Restaurer mes achats » et les liens vers les conditions et la confidentialité sont là ; un
    achat en bac à sable ouvre l'accès du compte connecté, et d'aucun autre. « Restaurer mes
    achats » depuis un second compte ne lui donne pas l'accès (réglage de restauration de
    RevenueCat). Un compte abonné par le site ne voit pas de bouton d'achat.
13. Réglages → Compte → zone de danger : l'avertissement sur l'abonnement pris dans l'appli
    s'affiche, son lien ouvre la gestion des abonnements d'Apple, puis la suppression aboutit.
14. Sur un iPad (mode compatibilité) : l'appli se lance et reste utilisable (règle 2.4.1).
15. Enregistrer → Démarrer, puis verrouiller l'écran et courir une dizaine de minutes : au retour,
    le tracé couvre toute la sortie (pas de ligne droite sur la partie écran éteint), la durée est
    la vraie, et la petite pilule bleue de position s'est affichée pendant la sortie. Après
    « Arrêter », plus de pilule. Noter aussi si les annonces vocales parlaient écran verrouillé.
    La demande de position ne propose que « Pendant l'utilisation » (jamais « Toujours »), et
    Réglages → Pacevo → Position n'affiche pas « Toujours » coché après la sortie.
16. Notifications : Réglages → Notifications → « Activer » ; la demande d'iOS s'affiche, puis
    « Activées ». Une ligne apparaît dans `push_natifs`. Tant que « Conseils du coach IA » est
    éteint dans le profil, une phrase sous le bouton dit de l'allumer : l'allumer (sans cet
    accord, `planReady.ts` n'envoie rien), puis revenir aux Réglages, où la phrase a disparu. Une notification « plan prêt » arrive
    (appli fermée, puis appli ouverte), et la toucher ouvre le tableau de bord. Se déconnecter :
    la ligne disparaît et plus rien n'arrive.
17. Course en direct (22/12/2026) : Enregistrer → Démarrer, verrouiller. L'écran verrouillé montre la
    durée, la distance et l'allure, qui avancent ; sur un iPhone à Dynamic Island, la course y
    figure aussi. Écran allumé, appli ouverte : une vibration au départ, à la pause et à chaque kilomètre
    (iOS ne la joue sans doute pas écran verrouillé : ne jamais la promettre). Balayer la course :
    elle disparaît sans arrêter l'enregistrement. Terminer la sortie : elle s'en va. Fermer
    l'appli de force pendant une sortie : au bout de 2 minutes, l'écran verrouillé
    affiche « Ouvre Pacevo » et le chrono se fige ; elle disparaît au lancement suivant.

## Limites connues

- **Risque de refus « site web empaqueté »** (règle 4.2 d'Apple : une appli doit dépasser le
  site réemballé). L'appli doit apporter plus qu'un site dans Safari : achat intégré, puis
  notifications natives et suivi GPS écran éteint. Apple ne publie aucun seuil : même avec ces
  ajouts, rien ne garantit l'acceptation. C'est le premier risque du dossier.
- **Rien de caché à l'examen** (règle 2.5.19, du 16/10/2026 : ni fonction cachée, ni dormante,
  ni non documentée). Le site change l'appli sans repasser par Apple, ce que le contrat de licence
  admet tant que l'objet de l'appli ne change pas (section 3.3.1(B), règle 2.5.2) : ne jamais
  masquer une fonction pendant l'examen pour l'allumer ensuite, ne jamais mettre en ligne ce qui
  ferait réapparaître le paiement web dans l'appli, et décrire dans les notes d'examen ce que
  l'appli sert (`store/fiche-app-store.md`, section 9).
- **Notifications natives** (branchées le 03/12/2026, jamais essayées) : bouton des Réglages →
  `src/lib/push/natif.ts` → jeton gardé par `/api/push/natif` dans `push_natifs` → envoi à
  Apple par `src/lib/push/apns.ts`, appelé par `envoyerPush` (aujourd'hui pour « plan prêt »
  seulement). Il faut encore : la capacité Push Notifications sur l'identifiant de l'appli, la
  clé APNs et les variables `APNS_KEY_ID`, `APNS_TEAM_ID`, `APNS_KEY_P8` sur Vercel (la table
  `push_natifs`, `supabase/migrations/050_push_natifs.sql`, existe : exécutée par Cyprien le
  03/12/2026). TestFlight et l'App Store
  utilisent l'environnement de production d'Apple ; `APNS_ENV=sandbox` seulement pour une
  construction installée depuis Xcode. Pari du flux : l'archive non signée reçoit le droit
  `aps-environment` par une signature locale, contrôlée ; l'export le garde-t-il ? À voir à
  l'essai 16. L'envoi « plan prêt » part sans être attendu (`void envoyerPush`, déjà le cas pour
  le web) : la fin d'une fonction serveur peut le couper.
- **GPS écran éteint** (branché le 03/12/2026, jamais essayé) : la course guidée passe par
  `startRunTracking` (`src/lib/native/geo.ts`) et le module `@capacitor-community/background-geolocation`
  (1.3.2, déclaré à la main dans `package.json`, le verrou et `CapApp-SPM/Package.swift`).
  Inconnue principale : iOS laisse-t-il tourner le JavaScript de la page écran verrouillé ? Le
  module rend les positions à la page ; si iOS la suspend, elles arrivent en retard ou pas du
  tout (essai 15). L'horloge de la séance compte le temps réel, pour ne pas raccourcir la durée
  si les minuteries ralentissent. La navigation sur un parcours (Carte) reste sur le GPS du
  navigateur.
- **Connexion à intervals.icu « avec Google »** : impossible dans la fenêtre de l'appli. Par
  e-mail et mot de passe, elle fonctionne.
- **Connexion Google à Pacevo** : absente de l'appli. La remettre demande une connexion native
  (et, selon la règle 4.8, un service équivalent comme « Se connecter avec Apple »).
- **Vente** : fermée tant que `venteOuverte` est faux. Les produits d'achat intégré
  (`fr.pacevo.premium.{mois,an}`) restent à créer dans App Store Connect et RevenueCat.
  Tant qu'elle est fermée, la page des formules n'a aucun bouton d'achat : l'appli ne peut pas
  être soumise à Apple avant.
- **La page des formules garde l'en-tête et le pied de page du site** dans l'appli : par eux on
  atteint les pages publiques. Jamais vue sur un iPhone ; à regarder au premier essai.
- **Achat intégré au premier envoi** : la construction doit porter la capacité In-App Purchase.
  L'archive est construite sans signature et c'est l'export qui crée le profil : à contrôler au
  premier envoi, achat en bac à sable compris.
- **Liens universels** (ouvrir l'appli depuis un lien pacevo.fr) : pas encore. Il faut
  l'identifiant d'équipe Apple pour le fichier `apple-app-site-association` ET le droit
  « Associated Domains » dans l'appli, ce qui oblige à revoir l'envoi sans signature du flux.
- **Manifeste de confidentialité** : ajouté le 17/12/2026 (voir « Les réglages »). Seul l'envoi
  à App Store Connect dira s'il manque une API à motif requis dans un module (Apple l'écrit par
  e-mail, ou refuse l'envoi) ; le rapport de confidentialité de Xcode (Organizer → archive →
  « Generate Privacy Report ») se relit sur un Mac avec Xcode.
- La documentation de Capacitor dit de `server.url` qu'il n'est « pas prévu pour la
  production ». C'est pourtant le principe même de cette coquille : choix assumé, à réexaminer
  si Apple refuse l'appli pour ce motif.

## Suite du chantier

1. Première compilation réelle : faite. Le contrôle du flux GitHub (compilation, lancement dans un
   simulateur d'iPhone) est au vert depuis le 03/12/2026, dernier passage le 17/12/2026. Il
   repart à chaque pull request qui touche l'appli : regarder ses captures.
2. Compte Apple Developer de particulier (choix du 03/12/2026 ; règle 5.1.1(ix) et rendez-vous
   avec Apple avant de soumettre : `store/fiche-app-store.md`, section 1). Puis fiche de l'app,
   demande d'accès à l'API et clé d'API App Store Connect, fusion du flux dans main, premier
   envoi TestFlight et essai de la liste ci-dessus.
3. Notifications natives, GPS écran éteint : branchés dans le code le 03/12/2026 ; restent la
   clé APNs, la table et les essais 15 et 16 (règle 4.2 : Apple ne publie aucun seuil, donc
   aucune garantie).
4. Abonnements chez Apple, clé d'achat intégré, RevenueCat (ordre et réglages :
   `store/fiche-app-store.md`, section 6), compte de démonstration pour l'examen d'Apple.
5. Android : commencé le 03/12/2026 (projet `android/`, flux `appli-android.yml`, fiche
   `store/fiche-google-play.md`). La suite et les essais sur téléphone (pont moderne, achat,
   GPS écran éteint, écran de lancement, contacts) sont dans la section 8 de cette fiche, et
   les démarches de l'éditeur dans sa section 9. Une synchro locale (`npx cap sync android`)
   peut échouer sans le dire : relire sa sortie ; avant une construction iPhone dans Xcode,
   relancer `npx cap sync ios` (la copie locale de la configuration n'est pas suivie par git).
