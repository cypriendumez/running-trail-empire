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

/** Ce que la carte sait de la position : en cours, bloquée par l'utilisateur, introuvable. */
export type EtatLocalisation = "cherche" | "ok" | "bloquee" | "introuvable";

/** Code d'erreur de l'API de géolocalisation (1 refus, 2 indisponible, 3 délai dépassé). */
export function etatDeErreur(code: number | undefined): EtatLocalisation {
  return code === 1 ? "bloquee" : "introuvable";
}

/** L'appareil, pour donner le bon chemin dans les réglages. */
export type Appareil = "ios" | "mac-safari" | "autre";

export function appareilDe(ua: string, pointsTactiles = 0): Appareil {
  // iPadOS se présente comme un Mac : seul le tactile le trahit.
  if (/iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && pointsTactiles > 1)) return "ios";
  // Safari sur Mac : « Safari » sans Chrome, Chromium, Edge, Firefox ni Opera.
  if (/Macintosh/.test(ua) && /Safari\//.test(ua) && !/Chrome|Chromium|CriOS|Edg\/|Firefox|FxiOS|OPR\//.test(ua)) return "mac-safari";
  return "autre";
}

/**
 * La clé des ÉTAPES à suivre pour débloquer la localisation sur cet appareil (texte en
 * étapes séparées par « | », affichées numérotées dans la feuille « Activer »).
 *
 * ⚠️ « J'AI ACCEPTÉ, ÇA NE MARCHE PAS » (Cyprien, 29/11/2026). Safari garde le refus
 * EN MÉMOIRE DANS LA PAGE OUVERTE : autoriser pacevo.fr dans ses réglages ne change rien
 * tant que la page n'est pas rechargée. La feuille finit donc toujours par un bouton
 * « C'est fait, recharger la page », jamais par un « Réessayer » qui ne pouvait rien.
 */
export function cleEtapes(appareil: Appareil): string {
  return appareil === "ios" ? "map.geoEtapesIos" : appareil === "mac-safari" ? "map.geoEtapesMac" : "map.geoEtapesAutre";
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
