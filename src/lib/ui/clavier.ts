"use client";
import { useEffect, useState } from "react";

/**
 * LE CLAVIER DU TÉLÉPHONE EST-IL OUVERT ? — 16/12/2026.
 *
 * Défaut : dans l'appli Android, la fenêtre web RÉTRÉCIT quand le clavier s'ouvre (Capacitor 8,
 * `SystemBars` : marge du bas = hauteur du clavier). La barre d'onglets, fixée en bas, montait
 * donc AU-DESSUS du clavier et mangeait 64 px de l'espace qui restait pour écrire (messages,
 * assistant, recherche) ; sur iPhone, elle flottait au milieu de l'écran pendant la saisie.
 * Toutes les applis natives la retirent pendant qu'on tape.
 *
 * Aucun navigateur ne dit « le clavier est ouvert » : on regarde si un champ de saisie a le focus,
 * sur un écran tactile seulement (au clavier physique, rien ne recouvre la barre).
 */

const TYPES_SANS_CLAVIER = new Set(["button", "submit", "reset", "checkbox", "radio", "range", "color", "file", "image", "hidden"]);

type ElementVu = { tagName?: string; type?: string; isContentEditable?: boolean; readOnly?: boolean; disabled?: boolean } | null | undefined;

/** Cet élément ouvre-t-il le clavier quand il a le focus ? */
export function estChampDeSaisie(el: ElementVu): boolean {
  if (!el) return false;
  if (el.isContentEditable) return true;
  const tag = String(el.tagName ?? "").toUpperCase();
  if (el.readOnly || el.disabled) return false;
  if (tag === "TEXTAREA") return true;
  if (tag !== "INPUT") return false;
  return !TYPES_SANS_CLAVIER.has(String(el.type ?? "text").toLowerCase());
}

/** Vrai tant qu'un champ de saisie a le focus sur un écran tactile. */
export function useClavierOuvert(): boolean {
  const [ouvert, setOuvert] = useState(false);
  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia?.("(pointer: coarse)").matches) return;
    const relire = () => setOuvert(estChampDeSaisie(document.activeElement as ElementVu));
    // `focusout` arrive AVANT que le focus suivant soit posé : on relit au tour d'après.
    const plusTard = () => { setTimeout(relire, 0); };
    document.addEventListener("focusin", relire);
    document.addEventListener("focusout", plusTard);
    // Un champ retiré de la page avec le focus ne déclenche aucun `focusout` : le premier
    // toucher suivant relit l'état, pour ne jamais laisser la barre cachée.
    document.addEventListener("pointerdown", plusTard, true);
    return () => {
      document.removeEventListener("focusin", relire);
      document.removeEventListener("focusout", plusTard);
      document.removeEventListener("pointerdown", plusTard, true);
    };
  }, []);
  return ouvert;
}
