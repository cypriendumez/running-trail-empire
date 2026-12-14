"use client";
// ─────────────────────────────────────────────────────────────────────────────
//  LE BANDEAU D'UNE SÉANCE (07/12/2026) : la carte, puis les photos, qu'on fait défiler du
//  doigt comme sur Strava. Défilement natif (`scroll-snap`) : fluide sur téléphone, sans
//  bibliothèque. Sur ordinateur, deux flèches au survol ou au clavier (Tab puis ← →), et les
//  points disent qu'il y a autre chose à voir. Une seule diapo : ni points ni flèches.
// ─────────────────────────────────────────────────────────────────────────────
import { useRef, useState, type ReactNode } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useT } from "@/lib/i18n/LanguageProvider";
import { SOCIAL_I18N, remplir } from "./socialI18n";

export function Bandeau({ diapos, libelles }: { diapos: ReactNode[]; libelles: string[] }) {
  const { lang } = useT();
  const L = SOCIAL_I18N[lang] ?? SOCIAL_I18N.fr;
  const rail = useRef<HTMLDivElement>(null);
  const [i, setI] = useState(0);
  const n = diapos.length;
  if (!n) return null;

  const aller = (k: number) => {
    const el = rail.current;
    if (!el) return;
    el.scrollTo({ left: Math.max(0, Math.min(n - 1, k)) * el.clientWidth, behavior: "smooth" });
  };

  return (
    <div className="group/bandeau relative">
      <div ref={rail} role="region" aria-roledescription="carrousel" aria-label={libelles.join(", ")} tabIndex={n > 1 ? 0 : undefined}
        onKeyDown={(e) => {
          if (e.key === "ArrowRight") { e.preventDefault(); aller(i + 1); }
          if (e.key === "ArrowLeft") { e.preventDefault(); aller(i - 1); }
        }}
        onScroll={(e) => { const el = e.currentTarget; setI(Math.round(el.scrollLeft / Math.max(1, el.clientWidth))); }}
        className="flex snap-x snap-mandatory overflow-x-auto overscroll-x-contain outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-emerald-500 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {diapos.map((d, k) => (
          <div key={k} role="group" aria-roledescription="diapositive" aria-label={libelles[k] ?? remplir(L.photoN, { n: k + 1, t: n })}
            className="relative aspect-[38/21] w-full shrink-0 snap-center overflow-hidden bg-zinc-100">
            {d}
          </div>
        ))}
      </div>
      {n > 1 && (
        <>
          <div className="pointer-events-none absolute inset-x-0 bottom-2.5 flex justify-center gap-1.5" aria-hidden="true">
            {diapos.map((_, k) => (
              <span key={k} className={`h-1.5 rounded-full bg-white shadow transition-all ${k === i ? "w-4 opacity-100" : "w-1.5 opacity-60"}`} />
            ))}
          </div>
          {i > 0 && (
            <button type="button" onClick={() => aller(i - 1)} aria-label={L.precedent}
              className="absolute left-2 top-1/2 hidden h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full bg-white/90 text-zinc-800 shadow-md transition hover:bg-white group-hover/bandeau:flex group-focus-within/bandeau:flex">
              <ChevronLeft className="h-5 w-5" aria-hidden="true" />
            </button>
          )}
          {i < n - 1 && (
            <button type="button" onClick={() => aller(i + 1)} aria-label={L.suivant}
              className="absolute right-2 top-1/2 hidden h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full bg-white/90 text-zinc-800 shadow-md transition hover:bg-white group-hover/bandeau:flex group-focus-within/bandeau:flex">
              <ChevronRight className="h-5 w-5" aria-hidden="true" />
            </button>
          )}
        </>
      )}
    </div>
  );
}
