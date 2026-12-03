"use client";

import { useEffect, useState } from "react";
import { estAppliNative, plateformeNative } from "@/lib/natif/appli";

/**
 * Sommes-nous dans l'appli des stores ? Connu APRÈS le montage seulement : le serveur ne connaît
 * pas `window`, et un premier rendu différent au serveur et au téléphone est une erreur React
 * #418. Sert aux textes qui changent dans l'appli (un encadré affiché après un geste). Pour
 * MASQUER un élément dès la première peinture, préférer `data-hors-appli` (layout racine).
 */
export function useAppliNative(): boolean {
  const [natif, setNatif] = useState(false);
  useEffect(() => { setNatif(estAppliNative()); }, []);
  return natif;
}

/**
 * « ios », « android », ou `null` hors de l'appli et avant le montage. Pour un texte qui dépend
 * du store (où l'on résilie) : l'appli iPhone ne nomme jamais l'autre plateforme (règle 2.3.10
 * d'Apple), et l'inverse vaut pour Google.
 */
export function usePlateformeNative(): "ios" | "android" | null {
  const [plateforme, setPlateforme] = useState<"ios" | "android" | null>(null);
  useEffect(() => { setPlateforme(plateformeNative()); }, []);
  return plateforme;
}
