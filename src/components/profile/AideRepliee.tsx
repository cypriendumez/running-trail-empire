"use client";

import type { ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { useT } from "@/lib/i18n/LanguageProvider";
import { AIDE_T } from "./aideI18n";

/**
 * Une explication du profil, repliée par défaut (24/12/2026, Cyprien : « trop de texte, on s'y perd »).
 * L'onglet ouvrait sur près de 500 mots d'aides dépliées en permanence. Le texte reste entier, à un toucher.
 * `id` garde le lien `aria-describedby` du champ : un lecteur d'écran lit l'aide même repliée.
 */
export function AideRepliee({ children, className = "", id }: { children: ReactNode; className?: string; id?: string }) {
  const { lang } = useT();
  return (
    <details className={`group ${className}`}>
      <summary className="inline-flex min-h-11 cursor-pointer list-none items-center gap-1 text-xs font-medium text-zinc-500 hover:text-zinc-800 [&::-webkit-details-marker]:hidden">
        {AIDE_T[lang] ?? AIDE_T.fr}
        <ChevronDown className="h-3.5 w-3.5 transition-transform group-open:rotate-180" />
      </summary>
      <p id={id} className="pb-1 text-xs leading-relaxed text-zinc-500">{children}</p>
    </details>
  );
}
