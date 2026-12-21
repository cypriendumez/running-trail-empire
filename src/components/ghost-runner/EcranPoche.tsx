"use client";

/**
 * LE TÉLÉPHONE DANS LA POCHE, SUR LE SITE (Cyprien, 21/12/2026 : « il y a toujours des solutions »).
 *
 * Un navigateur coupe le GPS dès que l'écran S'ÉTEINT : aucun site n'y peut rien. Celui-ci reste donc
 * allumé (verrou d'écran de `GhostRunner`), mais NOIR — presque rien à éclairer sur un écran OLED — et
 * VERROUILLÉ : la cuisse ne peut pas appuyer sur « Pause ». On en sort en maintenant le bouton 1 s.
 * L'appli native, elle, suit écran éteint et n'affiche pas ce bouton.
 */
import { useEffect, useRef, useState } from "react";
import { Lock } from "lucide-react";
import { useT } from "@/lib/i18n/LanguageProvider";
import { fmtNombre } from "@/lib/i18n/nombres";
import { GX } from "./ghostI18n";

export const MAINTIEN_MS = 1000;

export function EcranPoche({ temps, km, alerte, onSortir }: { temps: string; km: number; alerte: string | null; onSortir: () => void }) {
  const { lang } = useT();
  const d = GX[lang] ?? GX.fr;
  const [tenu, setTenu] = useState(false);
  const minuterie = useRef<ReturnType<typeof setTimeout> | null>(null);
  const sortirRef = useRef(onSortir);
  sortirRef.current = onSortir;
  const lacher = () => { if (minuterie.current) clearTimeout(minuterie.current); minuterie.current = null; setTenu(false); };
  const tenir = () => { lacher(); setTenu(true); minuterie.current = setTimeout(() => sortirRef.current(), MAINTIEN_MS); };
  useEffect(() => {
    // La page ne défile pas derrière l'écran noir.
    const avant = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const surTouche = (e: KeyboardEvent) => { if (e.key === "Escape") sortirRef.current(); };
    window.addEventListener("keydown", surTouche);
    return () => { window.removeEventListener("keydown", surTouche); document.body.style.overflow = avant; if (minuterie.current) clearTimeout(minuterie.current); };
  }, []);
  return (
    <div role="dialog" aria-modal="true" aria-label={d["poche.bouton"]} data-ecran-poche onContextMenu={(e) => e.preventDefault()}
      className="fixed inset-0 z-[2900] flex touch-none select-none flex-col items-center justify-between bg-black px-6 pb-[max(2.5rem,env(safe-area-inset-bottom))] pt-[max(4rem,env(safe-area-inset-top))] text-center text-zinc-400"
      style={{ WebkitTouchCallout: "none" }}>
      <div>
        <div className="text-[56px] font-bold leading-none tabular-nums text-zinc-300">{fmtNombre(km, lang, 2)}<span className="ml-1.5 text-xl font-semibold text-zinc-500">km</span></div>
        <div className="mt-3 text-2xl font-semibold tabular-nums">{temps}</div>
      </div>
      <p role="status" className="max-w-xs text-[15px] leading-relaxed">{alerte ?? d["poche.aide"]}</p>
      <button type="button" autoFocus onPointerDown={tenir} onPointerUp={lacher} onPointerCancel={lacher} onPointerLeave={lacher}
        onKeyDown={(e) => { if ((e.key === "Enter" || e.key === " ") && !e.repeat) tenir(); }} onKeyUp={lacher}
        className={`flex min-h-16 w-full max-w-xs items-center justify-center gap-2 rounded-full border text-[15px] font-semibold transition-colors duration-1000 ${tenu ? "border-emerald-600 bg-emerald-700 text-white" : "border-zinc-700 bg-black text-zinc-300"}`}>
        <Lock className="h-4 w-4" aria-hidden /> {d["poche.sortir"]}
      </button>
    </div>
  );
}
