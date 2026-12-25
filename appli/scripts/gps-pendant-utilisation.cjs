// ─────────────────────────────────────────────────────────────────────────────
//  IPHONE : LE GPS NE DEMANDE QUE « PENDANT L'UTILISATION », JAMAIS « TOUJOURS » (17/12/2026).
//
//  Lancé par Capacitor avant chaque mise à jour des projets natifs (`capacitor:update:before`
//  de package.json, donc à chaque `cap sync` et `cap update`). Capacitor lance ce crochet
//  lui-même, par un shell : `npm ci --ignore-scripts` ne l'empêche pas. S'il échoue, `cap sync`
//  échoue (une erreur de crochet de mise à jour est fatale, `@capacitor/cli` 8.5.3,
//  `tasks/update.js`). Le flux `appli-ios.yml` relit en plus le fichier après la synchro, et
//  cherche le mot « requestAlwaysAuthorization » dans l'appli compilée.
//
//  Pourquoi : `@capacitor-community/background-geolocation` 1.3.2 (`ios/Plugin/Swift/Plugin.swift`,
//  `addWatcher`) appelle `requestAlwaysAuthorization()` dès qu'on lui passe `backgroundMessage`
//  (le suivi d'une sortie, `src/lib/native/geo.ts`), et tente même de monter un accord
//  « Pendant l'utilisation » déjà donné en « Toujours ». Pacevo n'en a pas besoin : selon la
//  documentation de Core Location (« Requesting authorization to use location services », relue
//  le 17/12/2026), une appli « Pendant l'utilisation » qui a activé les mises à jour en arrière-plan
//  continue de recevoir la position en arrière-plan tant que le suivi tourne ; le module règle
//  déjà `allowsBackgroundLocationUpdates` (avec `UIBackgroundModes` = location dans Info.plist), et
//  iOS affiche alors la pilule bleue. Demander « Toujours » sans en avoir l'usage expose à un refus
//  d'Apple (règle 5.1.1 : ne demander que les données nécessaires) et inquiète le coureur.
//
//  Le module vient de npm (`npm ci`) et le paquet Swift de l'appli le compile depuis
//  `node_modules` (`ios/App/CapApp-SPM/Package.swift`) : le corriger là, à chaque installation,
//  est la seule voie qui survit à `npm ci` sans copier le module dans le dépôt ni ajouter un outil.
//  Le remplacement porte sur le texte EXACT de la version 1.3.2 : une autre version, ou un texte
//  qui a bougé, fait échouer la synchro au lieu de compiler une appli qui demanderait « Toujours ».
// ─────────────────────────────────────────────────────────────────────────────
const fs = require("node:fs");
const path = require("node:path");

const VERSION = "1.3.2";
const MODULE = path.join(__dirname, "..", "node_modules", "@capacitor-community", "background-geolocation");
const FICHIER = path.join(MODULE, "ios", "Plugin", "Swift", "Plugin.swift");

// Le texte d'origine (1.3.2), à l'espace près, et ce qui le remplace.
const DEMANDE_AVANT = [
  "                    return (",
  "                        background",
  "                        ? manager.requestAlwaysAuthorization()",
  "                        : manager.requestWhenInUseAuthorization()",
  "                    )",
].join("\n");
const DEMANDE_APRES = [
  "                    // Pacevo (appli/scripts/gps-pendant-utilisation.cjs) : « Pendant l'utilisation » seulement.",
  "                    return manager.requestWhenInUseAuthorization()",
].join("\n");
const MONTEE_AVANT = [
  "                if (",
  "                    background && status == .authorizedWhenInUse",
  "                ) {",
  "                    // Attempt to escalate.",
  "                    manager.requestAlwaysAuthorization()",
  "                }",
].join("\n");
const MONTEE_APRES = "                // Pacevo : aucune montée de « Pendant l'utilisation » vers « Toujours ».";

function echec(message) {
  console.error(`gps-pendant-utilisation : ${message}`);
  process.exit(1);
}

const pkgModule = path.join(MODULE, "package.json");
if (!fs.existsSync(pkgModule)) echec(`module introuvable (${MODULE}) : lancer « npm ci » dans appli/ d'abord.`);
const version = JSON.parse(fs.readFileSync(pkgModule, "utf8")).version;
if (version !== VERSION) echec(`version ${version} du module, correctif écrit pour la ${VERSION} : relire Plugin.swift et ce script avant de compiler.`);

// Fins de ligne du fichier telles qu'elles sont (le paquet npm est en LF).
let source = fs.readFileSync(FICHIER, "utf8");
const dejaFait = source.includes(DEMANDE_APRES) && source.includes(MONTEE_APRES);
if (!dejaFait) {
  if (source.split(DEMANDE_AVANT).length !== 2) echec("la demande d'autorisation de Plugin.swift n'est plus celle attendue : relire le module.");
  if (source.split(MONTEE_AVANT).length !== 2) echec("la montée vers « Toujours » de Plugin.swift n'est plus celle attendue : relire le module.");
  source = source.replace(DEMANDE_AVANT, DEMANDE_APRES).replace(MONTEE_AVANT, MONTEE_APRES);
  fs.writeFileSync(FICHIER, source);
}
// Le contrôle qui compte : plus aucun appel à « Toujours » dans le module, corrigé ou non ici.
if (/requestAlwaysAuthorization/.test(source)) echec("Plugin.swift demande encore « Toujours ».");
console.log(`gps-pendant-utilisation : ${dejaFait ? "déjà corrigé" : "corrigé"}, le module GPS ne demande que « Pendant l'utilisation ».`);
