"use client";

import dynamic from "next/dynamic";
import { prechargerStylePlan } from "@/lib/carte/stylePlan";
import { SqueletteCarte } from "./SqueletteCarte";

/**
 * ⚠️ LA CARTE ARRIVAIT PAR UNE CASCADE (Cyprien, 15/12/2026 : « met du temps à afficher la
 * carte »). Le code du constructeur n'était demandé qu'une fois la page hydratée ; celui de
 * la carte (MapLibre, ≈ 1 Mo) qu'une fois le constructeur monté ; le style d'OpenFreeMap
 * qu'une fois MapLibre évalué ; les « workers » de MapLibre qu'une fois la carte créée.
 * Quatre attentes bout à bout.
 *
 * Désormais, dès que ce module s'évalue dans le navigateur (avec la page), TOUT part en
 * même temps : le code du constructeur, celui de la carte (qui démarre aussitôt ses
 * workers, `prechaufferCarte`) et le style. `next/dynamic` reprend ensuite les mêmes
 * téléchargements, déjà en route ou finis : un `import()` n'est jamais fait deux fois.
 */
if (typeof window !== "undefined") {
  prechargerStylePlan();
  void import("./TrailBuilder").catch(() => { /* next/dynamic réessaiera au montage */ });
  void import("@/components/ghost-runner/CarteDirect").then((m) => m.prechaufferCarte()).catch(() => { /* la carte réessaiera en se montant */ });
}

// TrailBuilder embarque MapLibre (la carte d'Enregistrer, lourde). On le charge à la demande côté client
// pour que la page Trail s'affiche immédiatement (la carte arrive juste après).
// ⚠️ L'attente a la FORME de la carte (même hauteur, même fond) : un rond qui tourne dans
// une boîte de 288 px faisait sauter toute la page quand la vraie carte (≈ tout l'écran)
// arrivait.
const TrailBuilder = dynamic(() => import("./TrailBuilder").then((m) => m.TrailBuilder), {
  ssr: false,
  loading: () => <SqueletteCarte />,
});

export function TrailBuilderLazy({ centre, onTrace, exportGpx }: {
  centre?: { lat: number; lon: number } | null;
  onTrace?: (points: { lat: number; lon: number }[]) => void;
  exportGpx: boolean;
}) {
  return <TrailBuilder centre={centre} onTrace={onTrace} exportGpx={exportGpx} />;
}
