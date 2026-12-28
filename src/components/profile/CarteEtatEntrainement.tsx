"use client";

import { useMemo } from "react";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { useT } from "@/lib/i18n/LanguageProvider";
import { computeLoad, type SeanceCharge } from "@/lib/dashboard/charge";
import { ecartJours } from "@/lib/streak/compute";
import { etatEntrainement, historiqueSuffisant, sansSeanceRecente, traceFraicheur, type TonEtat } from "@/lib/dashboard/etatEntrainement";
import { ETAT_T } from "./etatEntrainementI18n";

const TON: Record<TonEtat, { texte: string; point: string }> = {
  vert: { texte: "text-emerald-700", point: "bg-emerald-500" },
  ambre: { texte: "text-amber-700", point: "bg-amber-400" },
  rouge: { texte: "text-rose-700", point: "bg-rose-500" },
};

/**
 * L'état d'entraînement en un mot et sa courbe (24/12/2026). Mêmes séances, même calcul (`computeLoad`) et
 * mêmes libellés que la carte « Charge et affûtage » de l'accueil : l'ancien bloc du profil lisait d'autres
 * chiffres (ceux de la montre) et les nommait autrement.
 */
export function CarteEtatEntrainement({ seances, raceDate, aujourdhui }: {
  /** Un an de séances (plus celle d'avant), comme l'accueil. `null` : lecture en panne, la carte ne s'affiche pas. */
  seances: SeanceCharge[] | null;
  raceDate: string | null;
  /** Jour civil du coureur, fourni par le serveur. */
  aujourdhui: string;
}) {
  const { t, lang } = useT();
  const tx = ETAT_T[lang] ?? ETAT_T.fr;
  const charge = useMemo(() => (seances ? computeLoad(seances, aujourdhui) : null), [seances, aujourdhui]);
  if (!charge || !seances) return null;

  const vide = sansSeanceRecente(seances, aujourdhui) || (!(charge.ctl > 0) && !(charge.atl > 0));
  const tropTot = !vide && !historiqueSuffisant(seances, aujourdhui);
  const jours = raceDate ? ecartJours(aujourdhui, String(raceDate).slice(0, 10)) : null;
  const etat = vide || tropTot ? null : etatEntrainement({ tsb: charge.tsb, ratio: charge.ratio, joursAvantCourse: Number.isFinite(jours) ? jours : null });
  const trace = vide || tropTot ? null : traceFraicheur(charge.history.map((m) => m.tsb), 120, 36);

  return (
    <Link href="/dashboard/indicateurs/charge"
      className="flex items-center gap-4 rounded-2xl border border-zinc-200 bg-white px-4 py-4 transition-colors hover:border-zinc-300 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 sm:px-5">
      <div className="min-w-0 flex-1">
        <div className="text-xs text-zinc-500">{tx.titre}</div>
        {etat ? (
          <div className={`mt-1 flex items-center gap-2 text-lg font-semibold leading-tight ${TON[etat.ton].texte}`}>
            <span className={`h-2 w-2 flex-shrink-0 rounded-full ${TON[etat.ton].point}`} />
            <span className="min-w-0">{t(etat.cle)}</span>
          </div>
        ) : (
          <div className="mt-1 text-sm text-zinc-600">{tropTot ? tx.tropTot : tx.vide}</div>
        )}
        {etat && charge.estimees > 0 && <div className="mt-1 text-xs text-zinc-500">{tx.estimee}</div>}
      </div>
      {trace && (
        <svg viewBox="0 0 120 36" role="img" aria-label={tx.courbe} className="h-9 w-28 flex-shrink-0 overflow-visible">
          <line x1="0" x2="120" y1={trace.zeroY} y2={trace.zeroY} className="stroke-zinc-200" strokeWidth="1" strokeDasharray="2 3" />
          <polyline points={trace.points} fill="none" className="stroke-zinc-700" strokeWidth="1.5" strokeLinejoin="round" strokeLinecap="round" />
        </svg>
      )}
      <ChevronRight className="h-4 w-4 flex-shrink-0 text-zinc-400" strokeWidth={1.75} />
    </Link>
  );
}
