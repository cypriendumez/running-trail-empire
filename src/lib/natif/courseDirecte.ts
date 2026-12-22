/**
 * LA COURSE EN DIRECT SUR L'ÉCRAN VERROUILLÉ DE L'IPHONE (22/12/2026).
 *
 * Temps, distance et allure sur l'écran verrouillé et dans la Dynamic Island, et une vibration
 * au départ, à la pause et à chaque kilomètre (appli à l'écran). Le module natif est `CourseEnDirect`
 * (`appli/ios/App/App/CourseEnDirect.swift`) : absent sur le web, sur Android et dans une
 * ancienne construction de l'appli, tout devient alors sans effet.
 *
 * ⚠️ JAMAIS DE FRÉQUENCE CARDIAQUE NI DE LIEU ICI : l'écran verrouillé se lit par n'importe qui.
 * ⚠️ UNE MESURE ABSENTE S'AFFICHE « — », jamais 0 ni une valeur plausible.
 */
import { moduleNatif } from "./appli";

export type CourseDirecte = {
  secondes: number;
  enPause: boolean;
  /** Déjà mis en forme dans la langue du coureur, ou « — » si le GPS ne mesure rien. */
  distance: string;
  allure: string;
  uniteAllure: string;
  statut: string;
  libelleTemps: string;
  libelleDistance: string;
  libelleAllure: string;
  texteSansNouvelles: string;
};

type Module = {
  afficher: (c: CourseDirecte) => Promise<{ affiche: boolean }>;
  terminer: () => Promise<void>;
  vibrer: (o: { genre: "etat" | "kilometre" }) => Promise<void>;
};
const natif = () => moduleNatif<Module>("CourseEnDirect");

/** Pas plus d'une mise à jour toutes les 5 s, sauf changement d'état : iOS fait avancer le chrono seul. */
export const INTERVALLE_MS = 5000;

let dernierEnvoi = 0;
let dernierEtat = "";

/** Faut-il prévenir l'écran verrouillé maintenant ? Un départ, une pause ou une alerte n'attendent pas. */
export function doitEnvoyer(etat: string, etatPrecedent: string, maintenant: number, dernier: number): boolean {
  return etat !== etatPrecedent || maintenant - dernier >= INTERVALLE_MS || maintenant < dernier;
}

export function afficherCourse(c: CourseDirecte, maintenant = Date.now()): void {
  const m = natif();
  if (!m) return;
  const etat = `${c.enPause}|${c.statut}`;
  if (!doitEnvoyer(etat, dernierEtat, maintenant, dernierEnvoi)) return;
  dernierEnvoi = maintenant; dernierEtat = etat;
  // Un refus d'iOS ne doit rien changer à la course : elle s'enregistre sans cet affichage.
  m.afficher(c).catch(() => undefined);
}

export function terminerCourse(): void {
  dernierEnvoi = 0; dernierEtat = "";
  natif()?.terminer().catch(() => undefined);
}

export function vibrer(genre: "etat" | "kilometre"): void {
  natif()?.vibrer({ genre }).catch(() => undefined);
}
