#!/usr/bin/env bash
# ─────────────────────────────────────────────────────────────────────────────
#  SIGNER L'APPLI D'UNE ARCHIVE NON SIGNÉE, PUIS LA CONTRÔLER (17/12/2026).
#
#  Usage : bash appli/scripts/signer-archive.sh <chemin de App.app> <fichier .entitlements>
#
#  Lancé par le flux `.github/workflows/appli-ios.yml` dans ses DEUX tâches, sur la même archive
#  Release construite sans signature (CODE_SIGNING_ALLOWED=NO) : le contrôle des pull requests
#  (aucun secret) et l'envoi TestFlight. Un défaut de signature apparaît ainsi dès la pull
#  request, et non au premier envoi à Apple.
#
#  POURQUOI UNE SIGNATURE ICI : une archive non signée perd les droits de l'appli
#  (`aps-environment`, sans lequel aucune notification n'arrive). Une signature locale « ad hoc »
#  (`--sign -`, sans certificat) les y remet ; l'export (`xcodebuild -exportArchive`) la remplace
#  ensuite par la vraie, en gardant ces droits. Pari documenté dans l'en-tête du flux.
#
#  DE L'INTÉRIEUR VERS L'EXTÉRIEUR, comme Xcode : d'abord chaque cadre embarqué
#  (`Frameworks/*.framework` : Capacitor, Cordova…), puis l'appli. « Sign code from the inside
#  out » (Apple, « Creating distribution-signed code for the Mac », relu le 17/12/2026). Signer
#  l'appli seule échoue : `codesign` refuse un contenant dont le code embarqué n'est pas signé.
#  Pas de `--deep` pour signer : Apple le déconseille (mêmes options appliquées à tout le code
#  embarqué). Il ne sert ici qu'à VÉRIFIER, ce qu'Apple admet.
#
#  CONTRÔLES (chacun fait échouer le flux) :
#   · le manifeste de confidentialité est dans l'appli et se lit ;
#   · l'appli ne déclare pas, et son code ne demande pas, l'autorisation de position « Toujours »
#     (crochet `appli/scripts/gps-pendant-utilisation.cjs`) ;
#   · les cadres de Capacitor sont bien embarqués (la boucle de signature n'est pas vide) ;
#   · CHAQUE cadre embarqué porte sa propre signature : `codesign --verify --deep` sur l'appli
#     ne le voit pas (essai du 17/12/2026 sur une appli factice : un cadre non signé est alors
#     scellé comme un simple fichier, et la vérification de l'appli passe quand même) ;
#   · la signature de l'appli tient, droit `aps-environment` compris.
# ─────────────────────────────────────────────────────────────────────────────
set -euo pipefail

APP="${1:?chemin de App.app manquant}"
DROITS_SOURCE="${2:?fichier .entitlements manquant}"

if [ ! -d "$APP" ]; then
  echo "::error::Appli introuvable dans l'archive : $APP"
  exit 1
fi

# ── Contrôles du contenu, avant de signer ──
# Capacitor et Cordova arrivent en cadres dynamiques (cibles binaires de capacitor-swift-pm 8.5.3).
for cadre in Capacitor Cordova; do
  if [ ! -d "$APP/Frameworks/$cadre.framework" ]; then
    echo "::error::$cadre.framework n'est pas dans l'appli : relire ce script (la signature du code embarqué ne couvrirait plus rien)."
    ls -la "$APP/Frameworks" 2>/dev/null || true
    exit 1
  fi
done
# La course sur l'écran verrouillé (cible CourseEcran), et le droit iOS de l'afficher.
EXTENSION="$APP/PlugIns/CourseEcran.appex"
if [ ! -d "$EXTENSION" ]; then
  echo "::error::CourseEcran.appex n'est pas dans l'appli : la course ne s'afficherait pas sur l'écran verrouillé."
  exit 1
fi
if [ "$(plutil -extract NSSupportsLiveActivities raw "$APP/Info.plist")" != "true" ]; then
  echo "::error::NSSupportsLiveActivities manque dans Info.plist : iOS refuserait la course en direct."
  exit 1
fi
# App Store Connect refuse une extension dont la version diffère de celle de l'appli.
for cle in CFBundleShortVersionString CFBundleVersion; do
  if [ "$(plutil -extract "$cle" raw "$APP/Info.plist")" != "$(plutil -extract "$cle" raw "$EXTENSION/Info.plist")" ]; then
    echo "::error::$cle diffère entre l'appli et CourseEcran.appex."
    exit 1
  fi
done
if [ ! -f "$APP/PrivacyInfo.xcprivacy" ]; then
  echo "::error::PrivacyInfo.xcprivacy n'est pas dans l'appli : il n'est plus dans la phase Resources du projet Xcode."
  exit 1
fi
plutil -lint "$APP/PrivacyInfo.xcprivacy"
if plutil -extract NSLocationAlwaysAndWhenInUseUsageDescription raw "$APP/Info.plist" > /dev/null 2>&1; then
  echo "::error::L'appli déclare de nouveau l'autorisation de position « Toujours » (Info.plist) : Pacevo ne demande que « Pendant l'utilisation »."
  exit 1
fi
toujours=$(grep -rl --binary-files=text "requestAlwaysAuthorization" "$APP" || true)
if [ -n "$toujours" ]; then
  echo "::error::Du code de l'appli demande la position « Toujours » (requestAlwaysAuthorization) : le crochet gps-pendant-utilisation.cjs n'a pas tourné, ou un autre module la demande."
  echo "$toujours"
  exit 1
fi

# Le fichier de droits en XML standard, sans commentaire (exigence d'Apple pour `codesign`) :
# celui du dépôt garde ses commentaires pour les lecteurs.
DROITS="${RUNNER_TEMP:-${TMPDIR:-/tmp}}/droits-appli.plist"
plutil -convert xml1 -o "$DROITS" "$DROITS_SOURCE"

# ── Signature, de l'intérieur vers l'extérieur ──
shopt -s nullglob
embarques=0
for code in "$APP"/Frameworks/*.framework "$APP"/Frameworks/*.dylib; do
  codesign --force --sign - --timestamp=none "$code"
  embarques=$((embarques + 1))
done
echo "Code embarqué signé : $embarques élément(s)"
# L'extension « course en direct » : du code embarqué comme les cadres, signé avant l'appli.
codesign --force --sign - --timestamp=none "$EXTENSION"
codesign --force --sign - --timestamp=none --entitlements "$DROITS" "$APP"

# ── Vérification ──
for code in "$APP"/Frameworks/*.framework "$APP"/Frameworks/*.dylib; do
  if ! codesign --verify --strict "$code"; then
    echo "::error::Code embarqué sans signature valable : $code (l'export vers Apple le refuserait, l'iPhone ne le chargerait pas)."
    exit 1
  fi
done
if ! codesign --verify --strict "$EXTENSION"; then
  echo "::error::CourseEcran.appex n'a pas de signature valable."
  exit 1
fi
codesign --verify --deep --strict --verbose=2 "$APP"
if ! codesign -d --entitlements - "$APP" 2>/dev/null | grep -q "aps-environment"; then
  echo "::error::L'archive n'a pas le droit aps-environment : les notifications ne marcheraient pas."
  exit 1
fi
echo "Appli signée (ad hoc), droits présents, manifeste de confidentialité présent, aucune demande « Toujours »."
