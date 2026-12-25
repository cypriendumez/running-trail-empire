"use client";
// ⚠️ DIRECTIVE INDISPENSABLE : ce composant appelle `useT()`, un crochet React qui
// n'existe que côté client. Sans elle, Next tente de le rendre sur le serveur et lève
// « Attempted to call useT() from the server » — la liste des segments disparaît derrière une page
// d'erreur. Constaté en production le 03/09/2026 sur /dashboard/segments, reproduit
// en local. Le composant n'a par ailleurs ni état ni gestionnaire : la directive est
// le seul changement nécessaire.

// ─────────────────────────────────────────────────────────────────────────────
//  Liste des segments du coureur : son meilleur temps sur ses 100 dernières courses, et son dernier passage.
//
//  Il n'y a plus ni classement ni « Maître » (25/12/2026) : les segments viennent des seules
//  courses de celui qui regarde, personne d'autre n'y figure. Montrer un rang entre coureurs
//  supposerait de publier où chacun court.
// ─────────────────────────────────────────────────────────────────────────────
import { Repeat, TrendingUp } from "lucide-react";
import { VignetteSegment } from "./VignetteSegment";
import { useT } from "@/lib/i18n/LanguageProvider";
import { fill } from "@/lib/i18n/base";
import { fmtNombre } from "@/lib/i18n/nombres";
import { SEGMENTS_T, nomSegment } from "./segmentsI18n";

export type SegmentVue = {
  id: string; numero: number; commune: string | null;
  distance_m: number;
  /** null : aucune altitude mesurée. Ce n'est pas « plat ». */
  montee_m: number | null;
  polyline: string;
  sorties: number; record: number; dernier: number; dernierJour: string;
};

/** Chrono court : 3'36" plutôt que 00:03:36. */
function chrono(sec: number): string {
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
  if (h > 0) return `${h}h${String(m).padStart(2, "0")}`;
  return `${m}'${String(s).padStart(2, "0")}"`;
}

export function SegmentList({ segments }: { segments: SegmentVue[] }) {
  const { t, lang } = useT();
  const d = SEGMENTS_T[lang] ?? SEGMENTS_T.fr;
  if (!segments.length) {
    return (
      <div className="rounded-2xl border border-dashed border-zinc-300 bg-white p-12 text-center">
        <p className="font-semibold text-zinc-900">{t("seg.vide")}</p>
        <p className="mx-auto mt-1 max-w-md text-sm text-zinc-500">
          {d.videAide}
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {segments.map((s, i) => (
        <article key={s.id} className="overflow-hidden rounded-2xl border border-zinc-200 bg-white transition hover:shadow-md">
          <div className="flex flex-wrap items-center gap-4 p-4">
            <div className="w-full sm:w-[200px] sm:shrink-0">
              <VignetteSegment polyline={s.polyline} prioritaire={i < 3} />
            </div>
            <div className="w-full min-w-0 sm:w-auto sm:flex-1">
              <h2 className="break-words font-semibold text-zinc-900">{nomSegment(d.nom, s)}</h2>
              <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-zinc-500">
                <span>{fmtNombre(s.distance_m / 1000, lang, 2)} km</span>
                {s.montee_m != null && (
                  <span className="inline-flex items-center gap-1"><TrendingUp className="h-3 w-3" />{fmtNombre(s.montee_m, lang, 0)} m D+</span>
                )}
                <span className="inline-flex items-center gap-1"><Repeat className="h-3 w-3" /> {fill(d.sorties, { n: s.sorties })}</span>
              </div>
            </div>

            <div className="flex items-center gap-6">
              <div className="sm:text-right">
                <div className="text-[11px] font-semibold text-zinc-400">{d.record}</div>
                <div className="text-xl font-semibold text-emerald-600">{chrono(s.record)}</div>
              </div>
              <div className="sm:text-right">
                <div className="text-[11px] font-semibold text-zinc-400">{d.dernier} · {s.dernierJour}</div>
                <div className="text-xl font-semibold text-zinc-900">{chrono(s.dernier)}</div>
              </div>
            </div>
          </div>
        </article>
      ))}
    </div>
  );
}
