"use client";

import { useEffect, useState } from "react";
import { Cloud, MapPin } from "lucide-react";
import { useT } from "@/lib/i18n/LanguageProvider";
import { arrondiPosition } from "@/lib/geo/arrondi";

// Chips météo + lieu — géolocalisation navigateur (avec consentement) + notre relais `/api/meteo`
// (MET Norway, depuis le serveur) + BigDataCloud (reverse-geocode, sans clé).
//
// ⚠️ 28/11/2026 : plus d'open-meteo (offre gratuite NON commerciale) ni de qualité de l'air :
// aucune source gratuite permise en usage commercial ne la donne par point (CAMS : des grilles
// à télécharger ; Atmo : indice quotidien par commune, inscription validée à la main). La puce
// « air » a été retirée plutôt que d'afficher une qualité d'air sans source.
// Si refusé/échec → rien ne s'affiche ; sans ville lisible, pas de puce « lieu » (jamais une ville inventée).
//
// ⚠️ 28/11/2026 : BigDataCloud a déménagé ; `api.bigdatacloud.net` répond 307 vers `api-bdc.io`,
// absent de la CSP (connect-src) : le navigateur bloquait la redirection, la ville ne s'affichait
// plus, et le rapport CSP enregistrait la position EXACTE du coureur dans `error_logs`. On appelle
// donc `api-bdc.io` directement (autorisé dans next.config.ts), et la position envoyée aux services
// tiers est ARRONDIE au centième de degré (≈ 1 km) : assez pour la météo et la ville, pas plus.
const BDC = "https://api-bdc.io/data/reverse-geocode-client";
const chip = "inline-flex flex-shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-zinc-200/70 bg-white/70 px-3 py-1 text-xs font-medium text-zinc-600";

export function WeatherChip() {
  const { lang } = useT();
  const [data, setData] = useState<{ temp: number; city: string } | null>(null);

  useEffect(() => {
    if (typeof navigator === "undefined" || !navigator.geolocation) return;
    let cancelled = false;
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const lat = arrondiPosition(pos.coords.latitude), lon = arrondiPosition(pos.coords.longitude);
        try {
          const [w, g] = await Promise.all([
            // Relais serveur : sans température (panne, 503), pas de puce — jamais une valeur par défaut.
            fetch(`/api/meteo?lat=${lat}&lon=${lon}`).then((r) => (r.ok ? r.json() : null)),
            fetch(`${BDC}?latitude=${lat}&longitude=${lon}&localityLanguage=${lang}`).then((r) => r.json()).catch(() => null),
          ]);
          const temp = typeof w?.temp === "number" ? Math.round(w.temp) : Number.NaN;
          const city = String(g?.city || g?.locality || "");
          if (!cancelled && Number.isFinite(temp)) setData({ temp, city });
        } catch { /* silencieux */ }
      },
      () => { /* refus / indisponible */ },
      { timeout: 8000, maximumAge: 600000 },
    );
    return () => { cancelled = true; };
  }, [lang]);

  if (!data) return null;
  return (
    <>
      {/* Source citée (CC BY 4.0), VISIBLE (le survol n'existe pas au doigt), et dans les mentions légales. */}
      <span className={chip}><Cloud className="h-3.5 w-3.5 text-zinc-400" strokeWidth={1.5} /> {data.temp}°C<span className="text-[10px] font-normal text-zinc-400">MET Norway</span></span>
      {data.city && <span className={chip}><MapPin className="h-3.5 w-3.5 text-zinc-400" strokeWidth={1.5} /> {data.city}</span>}
    </>
  );
}
