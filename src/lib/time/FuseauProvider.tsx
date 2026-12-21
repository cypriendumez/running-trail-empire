"use client";
import { createContext, useContext, useEffect } from "react";
import { FUSEAU_DEFAUT, fuseauOuDefaut } from "./fuseau";

const FuseauContext = createContext<string>(FUSEAU_DEFAUT);

/** Le fuseau de l'athlète, identique côté serveur et côté navigateur. */
export function useFuseau(): string {
  return useContext(FuseauContext);
}

/**
 * Diffuse le fuseau, et l'apprend pour la prochaine visite.
 *
 * ⚠️ LE FUSEAU DU RENDU VIENT DU COOKIE, PAS DU NAVIGATEUR. Lire
 * `Intl.DateTimeFormat().resolvedOptions().timeZone` pendant le rendu rétablirait
 * EXACTEMENT le défaut qu'on corrige : le serveur ne connaît pas cette valeur, il
 * écrirait donc un autre texte que le navigateur, et React #418 reviendrait. Le
 * navigateur ne fait que DÉPOSER le cookie, après le montage ; le rendu suivant en
 * bénéficie. La première visite se fait donc sur le repli, mais identique des deux côtés.
 *
 * Même mécanisme que `pacevo_lang`, volontairement : un seul motif à comprendre.
 */
export function FuseauProvider({ fuseau, children }: { fuseau: string; children: React.ReactNode }) {
  const tz = fuseauOuDefaut(fuseau);
  useEffect(() => {
    try {
      const reel = Intl.DateTimeFormat().resolvedOptions().timeZone;
      if (!reel || reel === tz) return;
      // 400 jours : le fuseau d'un athlète change quand il déménage, pas chaque semaine.
      document.cookie = `pacevo_tz=${encodeURIComponent(reel)}; path=/; max-age=34560000; SameSite=Lax`;
    } catch { /* navigateur sans Intl complet : on garde le repli */ }
  }, [tz]);
  // Le serveur le retient aussi (`/api/fuseau`) : le coach de nuit et les notifications tournent sans
  // le navigateur. Une fois par visite, et de nouveau si le fuseau change (voyage, appli restée ouverte).
  useEffect(() => {
    let envoye: string | null = null;
    const retenir = () => {
      if (document.visibilityState !== "visible") return;
      try {
        const reel = Intl.DateTimeFormat().resolvedOptions().timeZone;
        if (!reel || reel === envoye) return;
        envoye = reel;
        void fetch("/api/fuseau", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ tz: reel }) })
          .then((r) => { if (!r.ok) envoye = null; }, () => { envoye = null; });
      } catch { /* navigateur sans Intl complet : le serveur garde le dernier fuseau connu */ }
    };
    retenir();
    document.addEventListener("visibilitychange", retenir);
    return () => document.removeEventListener("visibilitychange", retenir);
  }, []);
  return <FuseauContext.Provider value={tz}>{children}</FuseauContext.Provider>;
}
