"use client";
import { useEffect } from "react";

/**
 * Compte UNE vue de la fiche d'une course de source partenaire (bilan promis à Top Chrono).
 * N'envoie que l'identifiant de la course : aucune donnée sur le visiteur.
 * Rendu seulement quand la course vient d'une source suivie (lib/races/sourcesSuivies).
 */
export function CompteurVueSource({ raceId }: { raceId: string }) {
  useEffect(() => {
    try {
      const corps = JSON.stringify({ race: raceId });
      if (navigator.sendBeacon) {
        navigator.sendBeacon("/api/courses/vue", new Blob([corps], { type: "application/json" }));
      } else {
        void fetch("/api/courses/vue", { method: "POST", body: corps, headers: { "Content-Type": "application/json" }, keepalive: true }).catch(() => {});
      }
    } catch { /* une mesure ne fait jamais tomber une page */ }
  }, [raceId]);
  return null;
}
