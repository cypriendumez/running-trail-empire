"use client";
// Ce que Pacevo demande à intervals.icu, et pourquoi — affiché JUSTE AVANT le bouton
// « Autoriser Pacevo » (page Synchro et inscription).
//
// ⚠️ Conditions d'API d'intervals.icu en vigueur le 31/12/2026, clause 5.2 : avant de demander
// l'accès, expliquer quelles données l'application demande et pourquoi, y compris tout usage
// par l'IA ou pour entraîner un modèle. Une ligne par portée de `PORTEES`
// (src/lib/intervals/oauth.ts) : `tests/intervals-conditions.test.ts` vérifie qu'aucune n'est
// demandée sans être expliquée.
import { useT } from "@/lib/i18n/LanguageProvider";
import { TEXTES_DONNEES_DEMANDEES } from "@/lib/intervals/donneesDemandeesI18n";

export function DonneesDemandees({ className = "", sansCadre = false }: {
  className?: string;
  /** Dans une carte qui a déjà son cadre (inscription) : un trait au lieu d'une boîte dans la boîte, et 13 px au lieu de 12. */
  sansCadre?: boolean;
}) {
  const { lang } = useT();
  const t = TEXTES_DONNEES_DEMANDEES[lang] ?? TEXTES_DONNEES_DEMANDEES.fr;
  return (
    <div className={`${sansCadre ? "border-t border-zinc-200 pt-4 text-[13px] text-zinc-700" : "mt-3 max-w-prose rounded-xl border border-zinc-200 bg-zinc-50 p-3 text-xs text-zinc-600"} leading-relaxed ${className}`}>
      <p className={sansCadre ? "text-sm font-semibold text-zinc-900" : "font-semibold text-zinc-800"}>{t.titre}</p>
      <ul className="mt-1.5 list-disc space-y-1 pl-4">
        <li>{t.activites}</li>
        <li>{t.bienEtre}</li>
        <li>{t.calendrier}</li>
        <li>{t.reglages}</li>
      </ul>
      <p className="mt-2">{t.strava}</p>
      <p className="mt-1">{t.ia}</p>
      <p className="mt-1">
        {t.retrait}{" "}
        <a href="/confidentialite" className="font-medium text-zinc-800 underline underline-offset-2">{t.lien}</a>
      </p>
    </div>
  );
}
