/**
 * LA POSITION DE LA CARTE D'ENREGISTRER, ET CE QU'ON DIT QUAND ELLE MANQUE.
 *
 * ⚠️ LE BOUTON « AUTORISER » NE FAISAIT RIEN (29/11/2026, Safari sur Mac). Il relançait
 * la même demande que celle qui venait d'échouer. Or un navigateur ne repose JAMAIS la
 * question une fois la localisation refusée : la demande échoue tout de suite, sans
 * fenêtre, et le bandeau restait le même. Pour l'athlète, le clic était mort.
 * Deux autres cas tombaient dans le même bandeau sans le dire : un Mac sans GPS qui
 * n'obtient pas de position « haute précision » en 8 s, et un appareil dont le service
 * de localisation est coupé. Chacun a désormais son message et SA marche à suivre.
 */
import { estAppliNativeUA } from "@/lib/natif/appli";

/** Ce que la carte sait de la position : en cours, bloquée par l'utilisateur, introuvable. */
export type EtatLocalisation = "cherche" | "ok" | "bloquee" | "introuvable";

/** Code d'erreur de l'API de géolocalisation (1 refus, 2 indisponible, 3 délai dépassé). */
export function etatDeErreur(code: number | undefined): EtatLocalisation {
  return code === 1 ? "bloquee" : "introuvable";
}

/**
 * L'appareil, pour donner le bon chemin dans les réglages.
 *
 * ⚠️ DEUX VERROUS, PAS UN (Cyprien, 29/11/2026 : « j'ai galéré, c'était pas clair »). Sur son
 * Mac, pacevo.fr était bien sur « Autoriser » dans Safari, et la carte restait « désactivée » :
 * c'était le SERVICE DE LOCALISATION DU MAC, coupé pour Safari, qui bloquait. Le navigateur
 * répond alors le même refus, et la page ne peut pas savoir lequel des deux verrous est
 * fermé. L'aide donne donc LES DEUX, en étapes numérotées (le second n'était qu'une petite
 * note grise en bas), avec le chemin exact de chaque système : Mac (Safari, ou Chrome et
 * les autres), iPhone/iPad (Safari, ou Chrome et les autres), Android, Windows.
 */
export type Appareil = "appli-ios" | "appli-android" | "ios" | "ios-autre" | "mac-safari" | "mac-autre" | "android" | "windows" | "autre";

export function appareilDe(ua: string, pointsTactiles = 0): Appareil {
  // L'appli des stores n'a ni barre d'adresse ni « aA » : un seul verrou, le réglage du téléphone
  // (22/12/2026, audit App Store : elle expliquait Safari à qui avait refusé la position).
  if (estAppliNativeUA(ua)) return /Android/.test(ua) ? "appli-android" : "appli-ios";
  // iPadOS se présente comme un Mac : seul le tactile le trahit.
  // Chrome, Firefox, Edge sur iPhone : pas de « aA » ni de « Sites web Safari » chez eux.
  if (/iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && pointsTactiles > 1)) return /CriOS|FxiOS|EdgiOS/.test(ua) ? "ios-autre" : "ios";
  if (/Android/.test(ua)) return "android";
  // Safari sur Mac : « Safari » sans Chrome, Chromium, Edge, Firefox ni Opera.
  if (/Macintosh/.test(ua)) return /Safari\//.test(ua) && !/Chrome|Chromium|CriOS|Edg\/|Firefox|FxiOS|OPR\//.test(ua) ? "mac-safari" : "mac-autre";
  if (/Windows/.test(ua)) return "windows";
  return "autre";
}

/**
 * La clé des ÉTAPES à suivre pour débloquer la localisation sur cet appareil (texte en
 * étapes séparées par « | », affichées numérotées dans la feuille « Activer ») : le réglage
 * du NAVIGATEUR, puis celui du SYSTÈME, puis le bouton vert.
 *
 * ⚠️ « J'AI ACCEPTÉ, ÇA NE MARCHE PAS » (Cyprien, 29/11/2026). Safari garde le refus
 * EN MÉMOIRE DANS LA PAGE OUVERTE : autoriser pacevo.fr dans ses réglages ne change rien
 * tant que la page n'est pas rechargée. La feuille finit donc toujours par un bouton
 * « C'est fait, recharger la page », jamais par un « Réessayer » qui ne pouvait rien.
 */
export const CLES_ETAPES: Record<Appareil, string> = {
  "appli-ios": "map.geoEtapesAppliIos",
  "appli-android": "map.geoEtapesAppliAndroid",
  "ios": "map.geoEtapesIos",
  "ios-autre": "map.geoEtapesIosAutre",
  "mac-safari": "map.geoEtapesMac",
  "mac-autre": "map.geoEtapesMacAutre",
  "android": "map.geoEtapesAndroid",
  "windows": "map.geoEtapesWindows",
  "autre": "map.geoEtapesAutre",
};
export function cleEtapes(appareil: Appareil): string {
  return CLES_ETAPES[appareil];
}

/** Les étapes d'un texte « a|b|c », sans morceau vide. */
export const etapes = (texte: string | undefined): string[] =>
  (texte ?? "").split("|").map((e) => e.trim()).filter(Boolean);

export type Permission = "granted" | "prompt" | "denied" | "inconnu";
type NavPermissions = { permissions?: { query?: (d: { name: "geolocation" }) => Promise<{ state: string; onchange?: (() => void) | null }> } };

/**
 * Ce que le navigateur a décidé pour la localisation, SANS rien demander à l'athlète.
 * « prompt » : la fenêtre du navigateur s'ouvrira au prochain appel. « denied » : elle
 * ne s'ouvrira plus, il faut passer par les réglages. « inconnu » : API absente (anciens
 * Safari) : on tente l'appel et on lit son refus.
 */
export async function etatPermission(nav: NavPermissions | undefined): Promise<Permission> {
  try {
    const st = await nav?.permissions?.query?.({ name: "geolocation" });
    const s = st?.state;
    return s === "granted" || s === "prompt" || s === "denied" ? s : "inconnu";
  } catch { return "inconnu"; }
}

/**
 * Appelle `surAccord` dès que l'athlète autorise la localisation dans les réglages du
 * navigateur (Chrome, Firefox, Safari récent préviennent la page) : la carte se place
 * seule, sans recharger. Renvoie de quoi arrêter l'écoute.
 */
export function surveillerPermission(nav: NavPermissions | undefined, surAccord: () => void): () => void {
  let actif = true;
  let statut: { state: string; onchange?: (() => void) | null } | null = null;
  void (async () => {
    try {
      statut = (await nav?.permissions?.query?.({ name: "geolocation" })) ?? null;
      if (!statut || !actif) return;
      statut.onchange = () => { if (actif && statut?.state === "granted") surAccord(); };
    } catch { /* API absente : le bouton « recharger » reste le chemin */ }
  })();
  return () => { actif = false; if (statut) statut.onchange = null; };
}

type Geo = Pick<Geolocation, "getCurrentPosition">;

/**
 * Demande la position : d'abord précise (GPS du téléphone), puis, si elle n'arrive pas,
 * approximative (Wi-Fi), qui répond sur un ordinateur. Un REFUS ne se réessaie pas : le
 * navigateur répondrait le même refus.
 */
export function demanderLocalisation(
  geo: Geo | undefined,
  surPosition: (lat: number, lon: number) => void,
  surEchec: (etat: EtatLocalisation) => void,
): void {
  if (!geo) { surEchec("introuvable"); return; }
  const ok = (p: GeolocationPosition) => surPosition(p.coords.latitude, p.coords.longitude);
  geo.getCurrentPosition(
    ok,
    (e) => {
      if (e?.code === 1) { surEchec("bloquee"); return; }
      geo.getCurrentPosition(ok, (e2) => surEchec(etatDeErreur(e2?.code)), {
        enableHighAccuracy: false, timeout: 15000, maximumAge: 300000,
      });
    },
    { enableHighAccuracy: true, timeout: 8000, maximumAge: 60000 },
  );
}

type GeoSuivi = Pick<Geolocation, "watchPosition" | "clearWatch">;
type Visibilite = Pick<Document, "visibilityState" | "addEventListener" | "removeEventListener">;
/** Au-delà de ce rayon (mètres), ce n'est pas le GPS mais une antenne : le point sauterait de rue en rue. */
export const PRECISION_SUIVI_M = 150;

/**
 * SUIT la position tant que la page est VISIBLE (21/12/2026), pour la carte d'avant le départ.
 * Page cachée : le GPS s'arrête (batterie), et repart au retour. Une erreur passagère (tunnel,
 * délai) ne coupe rien ; un refus arrête et se dit. Renvoie de quoi arrêter.
 */
export function suivreLocalisation(
  geo: GeoSuivi | undefined, page: Visibilite,
  surPosition: (lat: number, lon: number) => void, surRefus: () => void,
): () => void {
  if (!geo) return () => undefined;
  let id: number | null = null;
  const arreter = () => { if (id != null) geo.clearWatch(id); id = null; };
  const ajuster = () => {
    if (page.visibilityState !== "visible") { arreter(); return; }
    if (id != null) return;
    id = geo.watchPosition(
      (p) => { if (!(p.coords.accuracy > PRECISION_SUIVI_M)) surPosition(p.coords.latitude, p.coords.longitude); },
      (e) => { if (e?.code === 1) { arreter(); surRefus(); } },
      { enableHighAccuracy: true, maximumAge: 1000 },
    );
  };
  ajuster();
  page.addEventListener("visibilitychange", ajuster);
  return () => { page.removeEventListener("visibilitychange", ajuster); arreter(); };
}
