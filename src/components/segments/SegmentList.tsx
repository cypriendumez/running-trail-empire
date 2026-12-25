"use client";
// ⚠️ DIRECTIVE INDISPENSABLE : ce composant appelle `useT()`, un crochet React qui
// n'existe que côté client. Sans elle, Next tente de le rendre sur le serveur et lève
// « Attempted to call useT() from the server » — la liste des segments disparaît derrière une page
// d'erreur. Constaté en production le 03/09/2026 sur /dashboard/segments, reproduit
// en local. Le composant n'a par ailleurs ni état ni gestionnaire : la directive est
// le seul changement nécessaire.

// ─────────────────────────────────────────────────────────────────────────────
//  Liste des segments — le chrono d'abord, la couronne ensuite.
//
//  Le « Maître du segment » (notre équivalent du Local Legend) est mis en avant à
//  égalité avec le record, parce qu'il récompense autre chose : la régularité. C'est
//  le seul titre qu'un coureur du dimanche peut prendre à un élite, et c'est
//  précisément ce qui le rend motivant.
// ─────────────────────────────────────────────────────────────────────────────
import { Crown, Timer, Users, Repeat, TrendingUp } from "lucide-react";
import { SegmentMapLazy } from "./SegmentMapLazy";
import { useT } from "@/lib/i18n/LanguageProvider";
import { fill } from "@/lib/i18n/base";
import { fmtNombre } from "@/lib/i18n/nombres";
import { SEGMENTS_T } from "./segmentsI18n";

export type SegmentVue = {
  id: string; name: string; distance_m: number; elevation_gain_m: number;
  polyline: string | null; avg_grade_pct: number | null;
  passages: number; coureurs: number;
  record: number | null;
  monRang: number | null; monTemps: number | null;
  maitreCount: number | null; jeSuisMaitre: boolean; maitreExAequo: boolean;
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
      {segments.map((s) => (
        <article key={s.id} className="overflow-hidden rounded-2xl border border-zinc-200 bg-white transition hover:shadow-md">
          <div className="flex flex-wrap items-center gap-4 p-4">
            {s.polyline && (
              <div className="w-full sm:w-[200px] sm:shrink-0">
                <SegmentMapLazy polyline={s.polyline} height={120} />
              </div>
            )}
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <h2 className="truncate font-semibold text-zinc-900">{s.name}</h2>
                {s.jeSuisMaitre && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-700 first-letter:uppercase">
                    <Crown className="h-3 w-3" /> {s.maitreExAequo ? d.maitreExAequo : d.maitre}
                  </span>
                )}
              </div>
              <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-zinc-500">
                <span>{fmtNombre(s.distance_m / 1000, lang, 2)} km</span>
                {s.elevation_gain_m > 0
                  ? <span className="inline-flex items-center gap-1"><TrendingUp className="h-3 w-3" />{fmtNombre(s.elevation_gain_m, lang, 0)} m D+{s.avg_grade_pct ? ` · ${Number(s.avg_grade_pct).toLocaleString(lang, { maximumFractionDigits: 1 })} %` : ""}</span>
                  : <span>{d.plat}</span>}
                <span className="inline-flex items-center gap-1"><Repeat className="h-3 w-3" /> {fill(d.passages, { n: s.passages })}</span>
                <span className="inline-flex items-center gap-1"><Users className="h-3 w-3" /> {fill(s.coureurs > 1 ? d.coureurs : d.coureur, { n: s.coureurs })}</span>
              </div>
            </div>

            <div className="flex items-center gap-6">
              <div className="text-right">
                <div className="text-[11px] font-semibold text-zinc-400 first-letter:uppercase">{d.record}</div>
                {/* Pas de record = pas de tiret trompeur : on dit qu'il n'y en a pas. */}
                <div className="text-xl font-semibold text-zinc-900">
                  {s.record != null ? chrono(s.record) : <span className="text-sm font-medium text-zinc-400">{d.aucunRecord}</span>}
                </div>
              </div>
              <div className="text-right">
                <div className="text-[11px] font-semibold text-zinc-400 first-letter:uppercase">{t("seg.myTime")}</div>
                <div className="text-xl font-semibold text-emerald-600">
                  {s.monTemps != null ? chrono(s.monTemps) : <span className="text-sm font-medium text-zinc-400">—</span>}
                </div>
                {/* « 1ᵉ sur 1 » n'est pas un classement (22/12/2026) : seul sur le segment, on se tait. */}
                {s.monRang != null && s.coureurs > 1 && (
                  <div className="text-[11px] text-zinc-400">{t(s.monRang === 1 ? "seg.rank1" : "seg.rank", { n: s.monRang, total: s.coureurs })}</div>
                )}
              </div>
            </div>
          </div>

          {s.maitreCount != null && (
            <div className="flex items-center gap-2 border-t border-zinc-100 bg-amber-50/50 px-4 py-2 text-xs text-amber-800">
              <Timer className="h-3.5 w-3.5" />
              <span>
                <strong>{t("seg.master")}</strong> — {t("seg.masterCount", { n: s.maitreCount })}
                {s.jeSuisMaitre ? d.cEstToi : ""}
                {s.maitreExAequo ? d.plusieursExAequo : ""}
              </span>
            </div>
          )}
        </article>
      ))}
    </div>
  );
}
