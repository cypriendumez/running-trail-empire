"use client";
import { useEffect } from "react";

/**
 * « NE QUITTE PAS CETTE PAGE PAR ACCIDENT » — pendant une course enregistrée (16/12/2026).
 *
 * Défaut : en pleine course, un « retour » quittait Enregistrer et ARRÊTAIT l'enregistrement
 * (le GPS est coupé au démontage ; on ne retrouvait qu'un brouillon à valider). Or ce retour
 * part tout seul au téléphone : le geste du bord d'écran d'Android, le bouton retour, et dans
 * l'appli iPhone le glissement depuis le bord gauche (`allowsBackForwardNavigationGestures`,
 * `appli/ios/App/App/SceneDelegate.swift`), d'une main qui tient le téléphone en courant.
 *
 * Le remède : tant que la garde est armée, une entrée d'historique de PLUS, à la même adresse.
 * Un retour la consomme sans changer de page, et on la remet aussitôt. Next.js accepte ces
 * `pushState` natifs (il y recopie son propre état) : la page n'est ni rechargée ni démontée.
 * Le drapeau `data-page-gardee` sur <html> coupe aussi le « tirer pour actualiser ».
 *
 * Désarmée, la garde ne touche PAS à l'historique : un `history.back()` au nettoyage pouvait
 * tomber après la navigation demandée par un lien (Next met l'adresse à jour pendant le même
 * rendu) et ramener le coureur ici. Reste, course finie, une entrée en double à la même adresse :
 * un retour de plus, sans effet visible.
 */
const MARQUE = "pacevoGarde";

type HistoriqueVu = {
  state: unknown;
  pushState: (data: unknown, unused: string, url?: string | null) => void;
};
type FenetreVue = {
  history: HistoriqueVu;
  location: { href: string };
  addEventListener: (type: "popstate", fn: () => void) => void;
  removeEventListener: (type: "popstate", fn: () => void) => void;
};
type RacineVue = { dataset: Record<string, string | undefined> };

/** Notre entrée d'historique est-elle la page courante ? */
export const estEntreeGardee = (etat: unknown): boolean =>
  typeof etat === "object" && etat !== null && (etat as Record<string, unknown>)[MARQUE] === true;

/** Arme la garde. Rend la fonction qui la désarme. */
export function armerGarde(w: FenetreVue, racine: RacineVue): () => void {
  const pousser = () => w.history.pushState({ [MARQUE]: true }, "", w.location.href);
  if (!estEntreeGardee(w.history.state)) pousser();
  // Un retour est arrivé sur l'entrée d'en dessous (même adresse) : on remet la garde.
  const surRetour = () => { if (!estEntreeGardee(w.history.state)) pousser(); };
  w.addEventListener("popstate", surRetour);
  racine.dataset.pageGardee = "";
  return () => {
    w.removeEventListener("popstate", surRetour);
    delete racine.dataset.pageGardee;
  };
}

/** La garde, tant que `actif` est vrai (Enregistrer : course lancée, en pause comprise). */
export function useGarderPage(actif: boolean): void {
  useEffect(() => {
    if (!actif || typeof window === "undefined") return;
    return armerGarde(window as unknown as FenetreVue, document.documentElement as unknown as RacineVue);
  }, [actif]);
}
