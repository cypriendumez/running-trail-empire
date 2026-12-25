"use client";
// ⚠️ DIRECTIVE INDISPENSABLE : ce composant appelle `useT()`, un crochet React qui
// n'existe que côté client. Sans elle, Next tente de le rendre sur le serveur et lève
// « Attempted to call useT() from the server » — les segments d'une séance disparaît derrière une page
// d'erreur. Constaté en production le 03/09/2026 sur /dashboard/segments, reproduit
// en local. Le composant n'a par ailleurs ni état ni gestionnaire : la directive est
// le seul changement nécessaire.

// ─────────────────────────────────────────────────────────────────────────────
//  Segments franchis pendant CETTE sortie — l'équivalent du bloc « Meilleurs
//  efforts / Segments » de Strava.
//
//  On n'affiche que les segments réellement chronométrés sur cette séance, avec la
//  place de ce passage parmi ceux du coureur. Lister des segments proches mais non parcourus laisserait croire à
//  des efforts qui n'ont pas eu lieu.
// ─────────────────────────────────────────────────────────────────────────────
import { Medal, Crown } from "lucide-react";
import { useT } from "@/lib/i18n/LanguageProvider";
import { fill } from "@/lib/i18n/base";
import { fmtNombre } from "@/lib/i18n/nombres";
import { SEGMENTS_T, nomSegment } from "@/components/segments/segmentsI18n";

export type EffortVue = {
  id: string;
  numero: number;
  commune: string | null;
  distance_m: number;
  secondes: number;
  /** Sa place parmi les propres sorties du coureur sur ce segment. */
  rang: number;
  total: number;
};

const chrono = (s: number) => {
  const m = Math.floor(s / 60), r = s % 60;
  return `${m}:${String(r).padStart(2, "0")}`;
};
const allure = (sec: number, m: number) => {
  const p = sec / (m / 1000), mm = Math.floor(Math.round(p) / 60), ss = (Math.round(p) % 60);
  return `${mm}:${String(ss).padStart(2, "0")} /km`;
};

export function SessionSegments({ efforts }: { efforts: EffortVue[] }) {
  const { t, lang } = useT();
  const d = SEGMENTS_T[lang] ?? SEGMENTS_T.fr;
  if (!efforts.length) return null;
  return (
    <section className="overflow-hidden rounded-2xl border border-zinc-200 bg-white">
      <h2 className="border-b border-zinc-100 px-4 py-3 text-sm font-semibold text-zinc-900">
        {fill(d.segmentsSeance, { n: efforts.length })}
      </h2>
      <div className="divide-y divide-zinc-50">
        {efforts.map((e) => (
          <div key={e.id} className="flex items-center gap-3 px-4 py-3">
            <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${
              e.rang === 1 ? "bg-amber-100 text-amber-700" : "bg-zinc-100 text-zinc-500"}`}>
              {e.rang === 1 ? <Crown className="h-4 w-4" /> : <Medal className="h-4 w-4" />}
            </span>
            <div className="min-w-0 flex-1">
              <div className="truncate text-sm font-semibold text-zinc-900">{nomSegment(d.nom, e)}</div>
              <div className="text-xs text-zinc-500">
                {fmtNombre(e.distance_m / 1000, lang, 2)} km · {allure(e.secondes, e.distance_m)}
                {/* Une place parmi SES sorties, dite comme telle : ce n'est pas un classement entre coureurs. */}
                {` · ${t(e.rang === 1 ? "seg.rank1" : "seg.rank", { n: e.rang, total: e.total })}`}
              </div>
            </div>
            <span className="shrink-0 text-lg font-semibold tabular-nums text-zinc-900">{chrono(e.secondes)}</span>
          </div>
        ))}
      </div>
    </section>
  );
}
