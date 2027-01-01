"use client";
/** Le passage automatique Apple Santé : à l'ouverture et au retour dans l'appli, au plus tous les quarts d'heure.
 *  Un autre compte Pacevo ouvert sur le même iPhone ne lit rien : l'accord a été donné pour `moi` seulement. */
import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { EVENEMENT_SYNCHRO } from "@/lib/intervals/premierImport";
import { compteRelie, lireAppleSante } from "@/lib/natif/appleSante";

const CADENCE_MS = 15 * 60_000;

export function AutoSyncAppleSante({ moi }: { moi: string }) {
  const router = useRouter();
  useEffect(() => {
    let arrete = false, dernier = 0;
    const passage = async () => {
      if (arrete || document.visibilityState !== "visible" || compteRelie() !== moi || Date.now() - dernier < CADENCE_MS) return;
      dernier = Date.now();
      const r = await lireAppleSante(moi, false);
      if (!arrete && r.etat === "ok" && r.fresh > 0) { router.refresh(); window.dispatchEvent(new Event(EVENEMENT_SYNCHRO)); }
    };
    const relire = () => void passage();
    relire();
    document.addEventListener("visibilitychange", relire);
    return () => { arrete = true; document.removeEventListener("visibilitychange", relire); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return null;
}
