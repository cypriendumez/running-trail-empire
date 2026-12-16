"use client";

import { useEffect } from "react";
import { brancherRetourAndroid } from "@/lib/natif/retour";

/**
 * L'APPLI ANDROID : le bouton (ou le geste) « retour » ferme d'abord la fenêtre ouverte, puis
 * recule d'une page, et au bout range l'appli au lieu de la tuer (`src/lib/natif/retour.ts`).
 * N'affiche rien ; hors de l'appli Android, ne fait rien.
 */
export default function RetourAndroid() {
  useEffect(() => brancherRetourAndroid(), []);
  return null;
}
