/**
 * LES NOTIFICATIONS DANS L'APPLI IPHONE, CÔTÉ TÉLÉPHONE — 03/12/2026.
 *
 * La fenêtre web de l'appli n'a pas le push du web (`src/lib/push/client.ts` y répond
 * « indisponible »). On passe par le module natif `PushNotifications` de Capacitor, que la
 * coquille injecte dans la page (`window.Capacitor.Plugins`) : le site n'importe aucun paquet
 * Capacitor (`src/lib/natif/appli.ts`).
 *
 * Le chemin : permission → `register()` → Apple rend un jeton d'appareil (événement
 * `registration`) → `/api/push/natif` le garde pour l'athlète connecté → le serveur écrit à
 * Apple (`src/lib/push/apns.ts`).
 *
 * ⚠️ À LA DÉCONNEXION, LE JETON EST RETIRÉ (`oublierAppareil`, appelé par `deconnexion()`) :
 * sinon le téléphone continuerait de recevoir les notifications du compte qu'on vient de quitter.
 */
import { moduleNatif, plateformeNative } from "@/lib/natif/appli";

type Ecouteur = { remove: () => Promise<void> };
type ModulePush = {
  checkPermissions: () => Promise<{ receive?: string }>;
  requestPermissions: () => Promise<{ receive?: string }>;
  register: () => Promise<void>;
  // Le pont injecté dans la page (`native-bridge.js` de Capacitor iOS 8.5.3) rend l'écouteur tel
  // quel, sans promesse ; le paquet npm, lui, en rend une. Le site n'importe pas le paquet.
  addListener: (evenement: string, rappel: (donnee: unknown) => void) => Ecouteur | Promise<Ecouteur>;
};

/** Le jeton du téléphone, gardé pour pouvoir le retirer à la déconnexion. */
export const CLE_JETON_PUSH = "pacevo:jeton-push";
/** Le délai laissé à Apple pour rendre le jeton. */
const DELAI_JETON_MS = 15_000;

const modulePush = (): ModulePush | null => moduleNatif<ModulePush>("PushNotifications");

/** L'appli iPhone avec son module de notifications. Côté client, après le montage. */
export function pushNatifDisponible(): boolean {
  return plateformeNative() === "ios" && modulePush() !== null;
}

export type EtatPushNatif = "active" | "inactive" | "bloque";

/** L'état de la permission, sans rien demander. `null` hors de l'appli ou si le module répond mal. */
export async function etatPushNatif(): Promise<EtatPushNatif | null> {
  const P = modulePush();
  if (!P) return null;
  try {
    const { receive } = await P.checkPermissions();
    return receive === "granted" ? "active" : receive === "denied" ? "bloque" : "inactive";
  } catch {
    return null;
  }
}

/** Demande le jeton à Apple, puis le confie au serveur. Vrai seulement si les deux ont réussi. */
async function inscrire(P: ModulePush): Promise<boolean> {
  let rendre: (jeton: string | null) => void = () => undefined;
  const attente = new Promise<string | null>((resolve) => { rendre = resolve; });
  // Les écouteurs AVANT `register()` : sinon le jeton peut arriver avant qu'on l'écoute.
  const ecouteurs = await Promise.all([
    P.addListener("registration", (d) => {
      const v = (d as { value?: unknown } | null)?.value;
      rendre(typeof v === "string" && v ? v : null);
    }),
    P.addListener("registrationError", () => rendre(null)),
  ]);
  const minuterie = setTimeout(() => rendre(null), DELAI_JETON_MS);
  P.register().catch(() => rendre(null));
  const jeton = await attente;
  clearTimeout(minuterie);
  for (const e of ecouteurs) e.remove().catch(() => undefined);
  if (!jeton) return false;
  const rep = await fetch("/api/push/natif", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ jeton }),
  }).catch(() => null);
  if (!rep?.ok) return false;
  try { localStorage.setItem(CLE_JETON_PUSH, jeton); } catch { /* stockage refusé */ }
  return true;
}

export type ResultatActivation = "active" | "bloque" | "erreur" | "indispo";

/** Le bouton « Activer » des réglages : demande la permission si besoin, puis inscrit le téléphone. */
export async function activerPushNatif(): Promise<ResultatActivation> {
  const P = modulePush();
  if (!P) return "indispo";
  try {
    let { receive } = await P.checkPermissions();
    // Refusé une fois, iOS ne repose plus la question : seuls les Réglages du téléphone la rouvrent.
    if (receive !== "granted" && receive !== "denied") ({ receive } = await P.requestPermissions());
    if (receive !== "granted") return "bloque";
    return (await inscrire(P)) ? "active" : "erreur";
  } catch {
    return "erreur";
  }
}

/**
 * À l'ouverture de l'appli : si les notifications sont déjà permises, redonne le jeton au serveur
 * (Apple peut le changer, et un autre compte a pu se connecter sur ce téléphone). Ne demande rien.
 */
export async function rafraichirPushNatif(): Promise<void> {
  const P = modulePush();
  if (!P) return;
  try {
    const { receive } = await P.checkPermissions();
    if (receive === "granted") await inscrire(P);
  } catch { /* au prochain lancement */ }
}

/** Une page du site, jamais une adresse ailleurs (`//exemple.com` compris). */
export function cheminInterne(url: unknown): string | null {
  return typeof url === "string" && url.startsWith("/") && !url.startsWith("//") && !url.startsWith("/\\") ? url : null;
}

/** Toucher une notification ouvre la page qu'elle annonce. Rend la fonction qui débranche. */
export function brancherOuvertures(aller: (chemin: string) => void): () => void {
  const P = modulePush();
  if (!P) return () => undefined;
  let ecouteur: Promise<Ecouteur | null>;
  try {
    ecouteur = Promise.resolve(P.addListener("pushNotificationActionPerformed", (a) => {
      const chemin = cheminInterne((a as { notification?: { data?: { url?: unknown } } } | null)?.notification?.data?.url);
      if (chemin) aller(chemin);
    })).catch(() => null);
  } catch {
    ecouteur = Promise.resolve(null);
  }
  return () => { ecouteur.then((e) => e?.remove()).catch(() => undefined); };
}

/** Retire ce téléphone des notifications du compte (déconnexion). À appeler AVANT de fermer la session. */
export async function oublierAppareil(): Promise<void> {
  let jeton: string | null = null;
  try { jeton = localStorage.getItem(CLE_JETON_PUSH); } catch { return; }
  if (!jeton) return;
  const rep = await fetch("/api/push/natif", {
    method: "DELETE",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ jeton }),
  }).catch(() => null);
  // Gardé en cas d'échec : la prochaine déconnexion réessaie, et la prochaine connexion
  // (`rafraichirPushNatif`) rattache de toute façon le téléphone au nouveau compte.
  if (rep?.ok) try { localStorage.removeItem(CLE_JETON_PUSH); } catch { /* stockage refusé */ }
}
