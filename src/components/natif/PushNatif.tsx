"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { brancherOuvertures, pushNatifDisponible, rafraichirPushNatif } from "@/lib/push/natif";

/**
 * L'APPLI IPHONE, À CHAQUE OUVERTURE DU TABLEAU DE BORD (03/12/2026) — n'affiche rien.
 *  · si les notifications sont permises, redonne le jeton du téléphone au serveur (Apple peut
 *    le changer ; un autre compte a pu se connecter sur ce téléphone) ;
 *  · toucher une notification ouvre la page qu'elle annonce.
 * Hors de l'appli, ne fait rien. Rien n'est demandé ici : la permission se demande au bouton
 * des Réglages, jamais à l'ouverture.
 */
export default function PushNatif() {
  const router = useRouter();
  useEffect(() => {
    if (!pushNatifDisponible()) return;
    void rafraichirPushNatif();
    return brancherOuvertures((chemin) => router.push(chemin));
  }, [router]);
  return null;
}
