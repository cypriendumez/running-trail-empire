"use client";

import { useState } from "react";
import { Loader2, LocateFixed, X } from "lucide-react";
import { RAYONS_KM, RAYON_DEFAUT_KM, type Point, type Proximite } from "@/lib/races/proximite";
import { localisateur } from "@/lib/native/geo";
import { estAppliNative } from "@/lib/natif/appli";
import { fillR } from "./racesI18n";
import { MenuPastille, OptionMenu } from "./BarreFiltres";

/**
 * Le filtre « Autour de moi » — le même bouton dans la liste et sur la carte des courses.
 *
 * ⚠️ LA POSITION N'EST DEMANDÉE QU'AU CLIC. Jamais à l'ouverture de la page : une demande
 * d'autorisation qui surgit sans geste de l'athlète se refuse par réflexe, et un refus est
 * mémorisé par le navigateur — on perdrait la position pour toutes les visites suivantes.
 *
 * ⚠️ UN REFUS N'EST PAS UNE IMPASSE. Si le navigateur ne donne rien, on part du départ de
 * la dernière sortie GPS (`profiles.last_lat/lon`, arrondi au km) — et on le DIT, pour que
 * l'athlète sache autour de quoi la liste est triée.
 */
export function AutourDeMoi({ valeur, onChange, positionEntrainement, d, compact = false }: {
  valeur: Proximite | null;
  onChange: (p: Proximite | null) => void;
  positionEntrainement: Point | null;
  d: Record<string, string>;
  compact?: boolean;
}) {
  const [enCours, setEnCours] = useState(false);
  const [info, setInfo] = useState<string | null>(null);

  const localiser = () => {
    const rayonKm = valeur?.rayonKm ?? RAYON_DEFAUT_KM;
    const repli = (motif: "refus" | "indispo") => {
      setEnCours(false);
      if (positionEntrainement) {
        onChange({ centre: positionEntrainement, source: "entrainement", rayonKm });
        setInfo(motif === "refus" ? d["near.deniedFallback"] : null);
      } else setInfo(estAppliNative() ? d["near.deniedAppli"] : d["near.denied"]);
    };
    setInfo(null);
    const geoloc = localisateur();
    if (!geoloc) return repli("indispo");
    setEnCours(true);
    geoloc.getCurrentPosition(
      (pos) => {
        setEnCours(false);
        onChange({ centre: { lat: pos.coords.latitude, lon: pos.coords.longitude }, source: "gps", rayonKm });
      },
      (err) => repli(err.code === err.PERMISSION_DENIED ? "refus" : "indispo"),
      // Une précision de quartier suffit à trier des courses : pas de GPS haute précision,
      // qui est lent et vide la batterie ; une position de moins de 10 min est réutilisée.
      { enableHighAccuracy: false, timeout: 10000, maximumAge: 600000 },
    );
  };

  if (!valeur) {
    return (
      <div className="flex flex-col gap-1">
        <button type="button" onClick={localiser} disabled={enCours}
          className={compact
            // Même forme que les filtres « Dates » et « Type » de la carte (30/09/2026).
            ? "flex h-9 flex-shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-zinc-200 bg-white px-3 text-sm font-medium text-zinc-700 transition-colors hover:border-zinc-300 hover:bg-zinc-50 disabled:opacity-60"
            // Liste des courses : une pastille de la barre de filtres (29/11/2026), en vert
            // parce que c'est LA question d'un coureur — « qu'y a-t-il près de chez moi ? ».
            : "flex h-11 flex-shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-emerald-200 bg-emerald-50 px-4 text-sm font-semibold text-emerald-800 transition-colors hover:border-emerald-300 hover:bg-emerald-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 focus-visible:ring-offset-2 disabled:opacity-60 sm:h-10"}>
          {enCours ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <LocateFixed className={`h-3.5 w-3.5 ${compact ? "text-emerald-600" : ""}`} />}
          {enCours ? d["near.locating"] : d["near.btn"]}
        </button>
        {info && <p role="status" className="max-w-xs text-xs text-amber-700">{info}</p>}
      </div>
    );
  }

  return (
    <div className="flex min-w-0 max-w-full flex-col gap-1">
      {/* ⚠️ `max-w-full` + libellé tronquable : à 375 px, « Autour de ta dernière sortie »
          et son rayon débordaient de la carte des filtres (vérifié à l'écran le 28/09/2026). */}
      <div className={`flex min-w-0 max-w-full items-center gap-1.5 rounded-full border border-emerald-600 bg-emerald-600 text-sm font-semibold text-white ${compact ? "h-9 pl-3 pr-1" : "h-11 pl-4 pr-1 sm:h-10"}`}>
        <LocateFixed className="h-3.5 w-3.5 flex-shrink-0" />
        <span className="min-w-0 truncate">{valeur.source === "gps" ? d["near.gps"] : d["near.training"]}</span>
        {/* Le rayon : un menu maison, comme les autres filtres (le `<select>` natif sortait
            gris sur Safari, au milieu d'une pastille verte). Mêmes valeurs qu'avant. */}
        <MenuPastille libelle={d["near.radius"]} texte={fillR("{n} km", { n: valeur.rayonKm })} libelleFermer={d["close"]}
          classe={`flex flex-shrink-0 items-center gap-0.5 rounded-full bg-emerald-700 px-2.5 font-semibold text-white transition-colors hover:bg-emerald-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-white ${compact ? "h-7" : "h-8"}`}
          contenu={(fermer) => RAYONS_KM.map((r) => (
            <OptionMenu key={r} choisi={valeur.rayonKm === r} onClick={() => { onChange({ ...valeur, rayonKm: r }); fermer(); }}>
              {fillR("{n} km", { n: r })}
            </OptionMenu>
          ))} />
        <button type="button" onClick={() => { onChange(null); setInfo(null); }} aria-label={d["near.clear"]} title={d["near.clear"]}
          className={`flex flex-shrink-0 items-center justify-center rounded-full text-white/80 hover:bg-emerald-700 hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-white ${compact ? "h-7 w-7" : "h-9 w-9 sm:h-8 sm:w-8"}`}>
          <X className="h-4 w-4" />
        </button>
      </div>
      {info && <p role="status" className="max-w-xs text-xs text-amber-700">{info}</p>}
    </div>
  );
}
