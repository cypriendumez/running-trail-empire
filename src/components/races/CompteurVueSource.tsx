"use client";
import { useEffect } from "react";
import { envoyerBalise, estClicCompte, ROUTE_VUE, ROUTE_CLIC, type EnvBalise } from "@/lib/races/baliseCompteur";

/**
 * Compte UNE vue de la fiche d'une course de source partenaire (bilan promis à Top Chrono), et chaque
 * clic sur son bouton d'inscription (`a[data-compteur-clic]`). N'envoie que l'identifiant de la course :
 * aucune donnée sur le visiteur. Rendu seulement quand la fiche affiche la mention d'une source suivie.
 *
 * ⚠️ Le clic n'est qu'ÉCOUTÉ : le bouton garde son `href` direct, rien n'empêche ni ne retarde la
 * navigation (jamais de `preventDefault`), et une panne de la balise n'a aucun effet sur l'inscription.
 */
function env(): EnvBalise {
  return {
    sendBeacon: typeof navigator !== "undefined" && typeof navigator.sendBeacon === "function" ? navigator.sendBeacon.bind(navigator) : undefined,
    fetch: typeof fetch === "function" ? fetch.bind(globalThis) : undefined,
  };
}

export function CompteurVueSource({ raceId }: { raceId: string }) {
  useEffect(() => {
    envoyerBalise(ROUTE_VUE, raceId, env());
    const surClic = (e: MouseEvent) => {
      if (estClicCompte(e.target)) envoyerBalise(ROUTE_CLIC, raceId, env());
    };
    document.addEventListener("click", surClic, true);
    return () => document.removeEventListener("click", surClic, true);
  }, [raceId]);
  return null;
}
