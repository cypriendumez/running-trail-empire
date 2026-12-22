"use client";

import { Backpack, Bike, Footprints, Mountain, PersonStanding } from "lucide-react";
import { SPORTS_ENREGISTRES, type SportEnregistre } from "@/lib/enregistrer/sports";

const ICONES = { course: Footprints, trail: Mountain, velo: Bike, marche: PersonStanding, rando: Backpack };

/** Le sport, en un appui, juste au-dessus de « Démarrer » : les cinq visibles, aucun menu à ouvrir. */
export function ChoixSport({ sport, onChoix, d }: { sport: SportEnregistre; onChoix: (s: SportEnregistre) => void; d: Record<string, string> }) {
  return (
    <div role="radiogroup" aria-label={d["sport.titre"]} data-choix-sport className="mx-auto mb-4 grid max-w-md grid-cols-5 gap-1 rounded-2xl bg-zinc-100 p-1">
      {SPORTS_ENREGISTRES.map((s) => {
        const Icone = ICONES[s], choisi = s === sport;
        return (
          <button key={s} type="button" role="radio" aria-checked={choisi} onClick={() => onChoix(s)}
            className={`flex min-h-[52px] min-w-0 flex-col items-center justify-center gap-1 rounded-xl text-[12px] font-semibold transition max-[374px]:text-[10.5px] ${choisi ? "bg-white text-emerald-700 shadow-sm" : "text-zinc-600"}`}>
            <Icone className="h-5 w-5" aria-hidden />
            <span className="max-w-full truncate">{d[`sport.${s}`]}</span>
          </button>
        );
      })}
    </div>
  );
}
