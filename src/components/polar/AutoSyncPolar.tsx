"use client";
/**
 * LE PASSAGE AUTOMATIQUE POLAR (24/12/2026) : à l'ouverture de l'application puis toutes les
 * 15 minutes (les limites de Polar ne permettent pas plus), pour un coureur relié à Polar en direct.
 * Séparé d'`AutoSync` (intervals.icu) : les deux chaînes ne partagent ni état ni cadence.
 *
 * Seule une réponse RÉUSSIE décide : « pas relié » arrête les passages de cette visite ; une panne
 * ne dit rien, la question est reposée au passage suivant. Une séance inédite fait relire l'écran.
 */
import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { EVENEMENT_SYNCHRO } from "@/lib/intervals/premierImport";

// Une minute de plus que l'espacement du serveur (15 min) : pile à 15, un passage sur deux tombait
// quelques millisecondes trop tôt et repartait sans rien lire.
const CADENCE_MS = 16 * 60_000;

export function AutoSyncPolar() {
  const router = useRouter();
  useEffect(() => {
    let arrete = false, enCours = false;
    let relie: boolean | null = null;
    const passage = async () => {
      if (arrete || enCours || relie === false || document.visibilityState !== "visible") return;
      enCours = true;
      try {
        if (relie === null) {
          const r = await fetch("/api/polar/status");
          if (r.ok) { const s = await r.json(); relie = s.disponible === true && s.reliee === true && s.intervals !== true; }
        }
        if (relie && !arrete) {
          const r = await fetch("/api/polar/sync?auto=1", { method: "POST" });
          const j = r.ok ? await r.json() : null;
          if (j?.etat === "nonReliee" || j?.etat === "pause" || j?.etat === "aRelier" || j?.etat === "consentement") relie = false;
          if (!arrete && j?.etat === "ok" && j.fresh > 0) { router.refresh(); window.dispatchEvent(new Event(EVENEMENT_SYNCHRO)); }
        }
      } catch { /* sans réponse : on ne sait pas, le passage suivant reprend */ }
      enCours = false;
    };
    void passage();
    const id = setInterval(() => void passage(), CADENCE_MS);
    return () => { arrete = true; clearInterval(id); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return null;
}
