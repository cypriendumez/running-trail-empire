// ─────────────────────────────────────────────────────────────────────────────
//  ANDROID : L'ADRESSE DE L'APPLI SANS BARRE FINALE (03/12/2026, relecture de @Architect).
//
//  Lancé par Capacitor après chaque copie (`capacitor:copy:after` de package.json, donc à
//  chaque `cap sync` / `cap copy`), avec CAPACITOR_PLATFORM_NAME. Ne touche qu'à Android.
//
//  Pourquoi : `capacitor.config.ts` écrit « https://pacevo.fr/ », avec sa barre finale, pour
//  l'iPhone (Capacitor iOS compare le DÉBUT de l'adresse). Capacitor Android 8.5.3 met cette
//  adresse telle quelle dans les règles d'origine du pont (`Bridge.setAllowedOriginRules`). Or
//  une règle d'origine ne prend aucun chemin (format SCHEME "://" HOSTNAME [":" PORT], doc
//  d'AndroidX `WebViewCompat.addWebMessageListener`) : la WebView la refuse, et Capacitor
//  retombe EN SILENCE sur `addJavascriptInterface` (`MessageHandler`), l'ancien pont, ouvert
//  à toutes les iframes sans contrôle d'origine.
//  Android n'a pas besoin de la barre : il compare l'hôte exactement (`Bridge.launchIntent`).
//
//  Le fichier réécrit (`android/app/src/main/assets/capacitor.config.json`) est produit par la
//  copie et ignoré par git. Le flux `appli-android.yml` relit le résultat.
// ─────────────────────────────────────────────────────────────────────────────
const fs = require("node:fs");
const path = require("node:path");

if (process.env.CAPACITOR_PLATFORM_NAME !== "android") process.exit(0);

const fichier = path.join(__dirname, "..", "android", "app", "src", "main", "assets", "capacitor.config.json");
const conf = JSON.parse(fs.readFileSync(fichier, "utf8"));
const avant = conf.server && conf.server.url;
if (avant !== "https://pacevo.fr/" && avant !== "https://pacevo.fr") {
  console.error(`adresse-android : server.url inattendue (${avant}) ; relire ce script avant de compiler.`);
  process.exit(1);
}
conf.server.url = "https://pacevo.fr";
fs.writeFileSync(fichier, JSON.stringify(conf, null, "\t") + "\n");
console.log("adresse-android : server.url = https://pacevo.fr (sans barre finale, pour les règles d'origine du pont)");
