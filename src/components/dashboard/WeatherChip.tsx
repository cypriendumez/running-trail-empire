"use client";

import { useCallback, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Cloud, MapPin } from "lucide-react";
import { estAppliNative } from "@/lib/natif/appli";
import type { Lang } from "@/lib/i18n/translations";
import { arrondiPosition } from "@/lib/geo/arrondi";
import { useT } from "@/lib/i18n/LanguageProvider";
import { etatPermission } from "@/lib/courses/localisation";
import { positionUneFois } from "@/lib/native/geo";
import { METEO_POSITION_I18N } from "./meteoPositionI18n";

// Chips météo + lieu — géolocalisation navigateur (avec consentement) + notre relais `/api/meteo`
// (MET Norway pour la température, API Géo de l'État pour la ville, tous deux depuis le serveur).
//
// ⚠️ 28/11/2026 : plus d'open-meteo (offre gratuite NON commerciale) ni de qualité de l'air :
// aucune source gratuite permise en usage commercial ne la donne par point (CAMS : des grilles
// à télécharger ; Atmo : indice quotidien par commune, inscription validée à la main). La puce
// « air » a été retirée plutôt que d'afficher une qualité d'air sans source.
// Si refusé/échec → rien ne s'affiche ; sans ville lisible, la température seule (jamais une ville inventée).
//
// ⚠️ 03/12/2026 : PLUS AUCUN SERVICE TIERS APPELÉ DEPUIS LA PAGE. La ville venait de BigDataCloud,
// appelé par le navigateur : la position et l'adresse IP du coureur partaient chez une société
// australienne, hors de l'Union européenne, sans que la politique de confidentialité le dise
// (relecture de @Trésorier). Notre relais `/api/meteo` rend maintenant la température ET la commune
// (API Géo de l'État, `src/lib/geo/commune.ts`) ; hors de France, la température seule. La position
// envoyée est ARRONDIE au centième de degré (≈ 1 km) : assez pour la météo et la ville, pas plus.
/* LA SOURCE (MET Norway, CC BY 4.0) N'EST PLUS SUR LA PUCE (choix de Cyprien, 02/12/2026) : « MET Norway »
 * à côté de la température faisait croire à la météo de la Norvège. MET Norway demande d'être cité comme
 * source sans imposer de place, et CC BY 4.0 admet « tout moyen raisonnable selon le support » : la
 * mention vit dans les mentions légales (section 7, 5 langues), testée par tests/meteo-met. À la place,
 * la ville du coureur, dans la même puce ; sans ville lisible, la température seule (jamais une ville inventée). */
const chip = "inline-flex max-w-full min-w-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-zinc-200/70 bg-white/70 px-3 py-1 text-xs font-medium text-zinc-600";

/* ⚠️ LA POSITION N'EST JAMAIS DEMANDÉE SANS EXPLICATION (03/12/2026, App Store 5.1.1 et Google Play).
 * La puce ouvrait la fenêtre du système dès l'arrivée sur le tableau de bord, sans dire pourquoi.
 * Désormais : autorisation DÉJÀ accordée → la météo comme avant ; refusée → rien (on ne harcèle
 * pas) ; pas encore décidée, ou navigateur qui ne sait pas le dire → une puce « Météo près de
 * toi » qui ouvre une explication, et la fenêtre du système ne s'ouvre qu'après « Autoriser ».
 * « Pas maintenant » la range pour la session (sessionStorage : un simple choix, aucune donnée). */
const CLE_PLUS_TARD = "pacevo_meteo_plus_tard";
/* ⚠️ L'ACCORD EST RETENU SUR L'APPAREIL (06/12/2026, vidéo de Cyprien sur iPhone). Dans l'appli et
 * dans Safari, `permissions.query` répond « prompt » à chaque relance même après « Autoriser » : la
 * puce « Météo près de toi » revenait comme si de rien n'était. Le coureur a lu l'explication et
 * accepté : on le note (localStorage, un simple choix, aucune position), et on lit la météo
 * directement aux visites suivantes. Un refus du système efface la note. */
const CLE_ACCORDE = "pacevo_meteo_accorde";
const CONTINUER: Record<Lang, string> = { fr: "Continuer", en: "Continue", de: "Weiter", es: "Continuar", pt: "Continuar" };
type Etat = "attente" | "demander" | "refuse" | "pret";

export function WeatherChip() {
  const { lang } = useT();
  const d = METEO_POSITION_I18N[lang] ?? METEO_POSITION_I18N.fr;
  const [data, setData] = useState<{ temp: number; city: string } | null>(null);
  const [etat, setEtat] = useState<Etat>("attente");
  const [explication, setExplication] = useState(false);
  // Échap referme l'explication — et le bouton retour d'Android, qui envoie Échap à toute fenêtre
  // ouverte (`src/lib/natif/retour.ts`) : sans cet écouteur, le retour ne la fermait pas.
  useEffect(() => {
    if (!explication) return;
    const echap = (e: KeyboardEvent) => { if (e.key === "Escape") setExplication(false); };
    window.addEventListener("keydown", echap);
    return () => window.removeEventListener("keydown", echap);
  }, [explication]);

  // Lit la position (le système ne la demande que si elle n'est pas déjà accordée) puis la météo.
  const lireMeteo = useCallback((annule: () => boolean) => {
    // Dans l'appli, le GPS natif (une seule demande pour l'appli) ; ailleurs, le navigateur.
    void positionUneFois(8000).then(async (pos) => {
      if (!pos.ok) {
        // Refus du système : on oublie l'accord, la puce ne repose plus la question cette fois.
        if (pos.refus) { try { localStorage.removeItem(CLE_ACCORDE); } catch { /* sans effet */ } }
        if (!annule()) setEtat("refuse");
        return;
      }
      const lat = arrondiPosition(pos.lat), lon = arrondiPosition(pos.lng);
      try {
        // Relais serveur : sans température (panne, 503), pas de puce — jamais une valeur par défaut.
        const w = await fetch(`/api/meteo?lat=${lat}&lon=${lon}`).then((r) => (r.ok ? r.json() : null));
        const temp = typeof w?.temp === "number" ? Math.round(w.temp) : Number.NaN;
        // Sans commune (hors de France, panne) : la température seule, jamais une ville par défaut.
        const city = typeof w?.ville === "string" ? w.ville : "";
        if (!annule() && Number.isFinite(temp)) setData({ temp, city });
      } catch { /* silencieux */ }
    });
  }, []);

  useEffect(() => {
    if (typeof navigator === "undefined" || !navigator.geolocation) return;
    let cancelled = false;
    const annule = () => cancelled;
    const plusTard = (() => { try { return sessionStorage.getItem(CLE_PLUS_TARD) === "1"; } catch { return false; } })();
    const dejaAccorde = (() => { try { return localStorage.getItem(CLE_ACCORDE) === "1"; } catch { return false; } })();
    void etatPermission(navigator as never).then((statut) => {
      if (cancelled) return;
      if (statut === "granted" || (statut !== "denied" && dejaAccorde)) { setEtat("pret"); lireMeteo(annule); }
      else if (statut === "denied") setEtat("refuse");
      else setEtat(plusTard ? "refuse" : "demander");   // « prompt », ou navigateur muet : on explique d'abord
    });
    return () => { cancelled = true; };
  }, [lireMeteo]);

  function autoriser() {
    setExplication(false);
    setEtat("pret");
    lireMeteo(() => false);
    try { localStorage.setItem(CLE_ACCORDE, "1"); } catch { /* navigation privée : on redemandera */ }
  }
  function plusTard() {
    setExplication(false);
    setEtat("refuse");
    try { sessionStorage.setItem(CLE_PLUS_TARD, "1"); } catch { /* navigation privée : sans effet */ }
  }

  if (etat === "demander") {
    return (
      <>
        <button type="button" onClick={() => setExplication(true)} data-meteo-position
          className={`${chip} transition hover:border-zinc-300 hover:text-zinc-800`}>
          <MapPin className="h-3.5 w-3.5 text-zinc-400" strokeWidth={1.5} />{d.puce}
        </button>
        {explication && createPortal(
          <div className="fixed inset-0 z-[100] flex items-end justify-center bg-black/40 sm:items-center sm:p-4" onClick={() => { if (!estAppliNative()) setExplication(false); }}>
            <div role="dialog" aria-modal="true" aria-labelledby="meteo-position-titre" onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md rounded-t-3xl bg-white p-5 shadow-2xl sm:rounded-3xl">
              <h2 id="meteo-position-titre" className="flex items-center gap-2 text-base font-semibold text-zinc-900">
                <MapPin className="h-4 w-4 text-emerald-600" />{d.titre}
              </h2>
              <p className="mt-3 text-sm leading-relaxed text-zinc-700">{d.pourquoi}</p>
              <p className="mt-2 text-xs leading-relaxed text-zinc-500">{d.garde}</p>
              <div className="mt-5 flex gap-2">
                {/* Dans l'appli, un seul bouton qui mène à la demande d'iOS (règle 5.1.1(iv), 22/12/2026) :
                    c'est la fenêtre du système qui permet de refuser. */}
                <button data-hors-appli type="button" onClick={plusTard} className="flex-1 rounded-full border border-zinc-200 py-2.5 text-sm font-semibold text-zinc-700 hover:bg-zinc-50">{d.plusTard}</button>
                <button type="button" onClick={autoriser} className="flex-1 rounded-full bg-emerald-600 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700"><span data-hors-appli>{d.autoriser}</span><span data-seul-appli>{CONTINUER[lang as Lang] ?? CONTINUER.fr}</span></button>
              </div>
            </div>
          </div>, document.body)}
      </>
    );
  }
  if (!data) return null;
  return (
    <>
      <span className={chip}><Cloud className="h-3.5 w-3.5 text-zinc-400" strokeWidth={1.5} /> {data.temp}°C{data.city && <span className="truncate font-normal text-zinc-500">· {data.city}</span>}</span>
    </>
  );
}
