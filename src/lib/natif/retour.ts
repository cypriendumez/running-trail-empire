/**
 * LE BOUTON « RETOUR » D'ANDROID DANS L'APPLI — 16/12/2026.
 *
 * Sans rien faire, Capacitor (module `App`) recule dans l'historique de la fenêtre web, ou ferme
 * l'appli s'il n'y a plus rien derrière. Deux défauts pour un téléphone :
 *   · une feuille ouverte (« Plus », un signalement, une photo agrandie) ne se fermait pas : le
 *     geste changeait de PAGE derrière elle, alors que tout Android ferme d'abord ce qui est ouvert ;
 *   · au bout de l'historique, l'appli était tuée au lieu d'être rangée (Android 12 et plus range
 *     l'activité racine ; une appli tuée relance l'écran de lancement au retour).
 *
 * Dès qu'on écoute `backButton`, Capacitor ne fait PLUS rien de lui-même : chaque cas doit être
 * traité ici. Le site n'importe aucun paquet Capacitor : le module passe par le pont
 * (`moduleNatif`, `src/lib/natif/appli.ts`).
 */
import { moduleNatif, plateformeNative } from "@/lib/natif/appli";

export type ActionRetour = "fermer" | "precedent" | "ranger";

/** Ce que fait le bouton : fermer la fenêtre ouverte d'abord, puis reculer, enfin ranger l'appli. */
export function actionRetour(o: { fenetreOuverte: boolean; peutReculer: boolean }): ActionRetour {
  if (o.fenetreOuverte) return "fermer";
  return o.peutReculer ? "precedent" : "ranger";
}

type ElementVu = {
  getClientRects: () => { length: number };
  // `closest` regarde aussi l'élément lui-même : une fenêtre `hidden`, ou dans un parent `hidden`.
  closest: (sel: string) => unknown;
};
type DocumentVu = { querySelectorAll: (sel: string) => ArrayLike<ElementVu> };

/**
 * Une fenêtre modale VISIBLE est-elle ouverte ? La page « Plus » reste dans le document, masquée
 * par `hidden` : seule compte une fenêtre qui occupe de la place à l'écran.
 */
export function fenetreOuverte(doc: DocumentVu): boolean {
  const fenetres = Array.from(doc.querySelectorAll('[aria-modal="true"]'));
  return fenetres.some((f) => !f.closest("[hidden]") && f.getClientRects().length > 0);
}

/**
 * Ferme la fenêtre ouverte comme le ferait la touche Échap, que toutes les feuilles du tableau de
 * bord écoutent (sur `window`, `document` ou l'élément qui a le focus). Envoyée depuis l'élément
 * actif, elle remonte jusqu'à `window`.
 */
export function fermerFenetre(): void {
  const cible = (document.activeElement as HTMLElement | null) ?? document.body;
  const ev = new KeyboardEvent("keydown", { key: "Escape", code: "Escape", bubbles: true, cancelable: true });
  // Marqué : une fenêtre qui ignore Échap tapé DANS un champ (recherche de la carte) doit quand
  // même se fermer au bouton retour, qui l'envoie depuis l'élément actif, champ compris.
  Object.defineProperty(ev, MARQUE_RETOUR, { value: true });
  cible.dispatchEvent(ev);
}

const MARQUE_RETOUR = "pacevoRetourAndroid";

/** Cet Échap vient-il du bouton retour d'Android (et non d'un clavier) ? */
export const echapDuRetour = (e: unknown): boolean =>
  typeof e === "object" && e !== null && (e as Record<string, unknown>)[MARQUE_RETOUR] === true;

type Ecouteur = { remove: () => Promise<void> | void };
type ModuleApp = {
  // Le pont injecté rend l'écouteur tel quel ; le paquet npm, une promesse (voir `src/lib/push/natif.ts`).
  addListener: (evenement: string, rappel: (donnee: unknown) => void) => Ecouteur | Promise<Ecouteur>;
  minimizeApp?: () => Promise<void>;
  exitApp?: () => Promise<void>;
};

/** Branche le bouton retour d'Android. Ailleurs (iPhone, navigateur), ne fait rien. Rend la fonction qui débranche. */
export function brancherRetourAndroid(): () => void {
  if (plateformeNative() !== "android") return () => undefined;
  const App = moduleNatif<ModuleApp>("App");
  if (!App?.addListener) return () => undefined;
  let ecouteur: Promise<Ecouteur | null>;
  try {
    ecouteur = Promise.resolve(App.addListener("backButton", (d) => {
      const peutReculer = (d as { canGoBack?: unknown } | null)?.canGoBack === true;
      const action = actionRetour({ fenetreOuverte: fenetreOuverte(document), peutReculer });
      if (action === "fermer") fermerFenetre();
      else if (action === "precedent") window.history.back();
      // Ranger, pas tuer : `minimizeApp` (Android seulement) remet l'appli en arrière-plan.
      // Repli sur `exitApp` si le module ne l'a pas (version de `@capacitor/app` sans lui) : c'est
      // ce que faisait Capacitor sans écouteur ; sans ce repli, le bouton ne ferait plus RIEN.
      else void (App.minimizeApp ?? App.exitApp)?.call(App)?.catch(() => undefined);
    })).catch(() => null);
  } catch {
    ecouteur = Promise.resolve(null);
  }
  return () => { ecouteur.then((e) => e?.remove()).catch(() => undefined); };
}
