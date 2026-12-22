"use client";

import { ChevronLeft } from "lucide-react";
import { useT } from "@/lib/i18n/LanguageProvider";
import type { Lang } from "@/lib/i18n/translations";

const T: Record<Lang, string> = { fr: "Retour", en: "Back", de: "Zurück", es: "Volver", pt: "Voltar" };

/**
 * LE RETOUR, SUR UNE PAGE PUBLIQUE OUVERTE DANS L'APPLI (22/12/2026). `data-seul-appli` : le
 * serveur le décide avant la première peinture (globals.css). On revient d'où l'on vient :
 * l'inscription (formulaire en cours), l'écran d'achat ou les réglages ; sans page précédente
 * (lien ouvert au lancement), l'accueil de l'appli.
 */
export function BarreRetourAppli() {
  const { lang } = useT();
  return (
    <div data-seul-appli className="sticky top-0 z-50 border-b border-zinc-200/70 bg-white px-4" style={{ paddingTop: "env(safe-area-inset-top)" }}>
      <button type="button" onClick={() => { if (window.history.length > 1) window.history.back(); else window.location.href = "/dashboard"; }}
        className="inline-flex min-h-11 items-center gap-1.5 py-2 text-sm font-semibold text-zinc-700 hover:text-zinc-900">
        <ChevronLeft className="h-4 w-4" aria-hidden="true" />{T[lang as Lang] ?? T.fr}
      </button>
    </div>
  );
}
