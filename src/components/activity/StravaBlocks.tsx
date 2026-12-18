"use client";
// ─────────────────────────────────────────────────────────────────────────────
//  Détail d'une séance — carte, temps intermédiaires, profil d'altitude.
//
//  Reprend la structure des écrans Strava : le tracé d'abord, puis les chiffres
//  clés, puis le découpage kilomètre par kilomètre avec sa barre d'allure et son
//  dénivelé, enfin le profil du terrain.
//
//  Une différence assumée : le DERNIER TRONÇON est marqué « partiel ». Une sortie de
//  12,01 km finit sur 10 mètres ; présenter cela comme un kilomètre plein affiche un
//  chrono aberrant en bas de tableau. Strava masque ce détail, on préfère le dire.
// ─────────────────────────────────────────────────────────────────────────────
import Link from "next/link";
import { Play } from "lucide-react";
import { splitPace, type Split } from "@/lib/segments/splits";
import { SegmentMapLazy } from "@/components/segments/SegmentMapLazy";
import { useT } from "@/lib/i18n/LanguageProvider";
import { kmhDepuisAllure, chiffreKmh } from "@/lib/activities/vitesse";
import { fmtNombre } from "@/lib/i18n/nombres";
import { MetricChart } from "@/components/activity/MetricChart";

export type Chiffre = { label: string; value: string };
/** Un meilleur effort, déjà mis en forme côté serveur (chrono + allure, ou vitesse à vélo). */
export type EffortVu = { cle: string; label: string; chrono: string; allure: string };

const paceLabel = (secParKm: number) => {
  const m = Math.floor(Math.round(secParKm) / 60), s = (Math.round(secParKm) % 60);
  return s === 60 ? `${m + 1}:00` : `${m}:${String(s).padStart(2, "0")}`;
};

/** Cases vides à ajouter pour finir la rangée. Sans elles, le fond gris des séparateurs
 *  apparaît en bloc à la fin d'une grille de 7 cases sur 4 colonnes — un trou qui fait
 *  « écran inachevé » alors qu'il ne manque aucune donnée. */
const combler = (n: number, colonnes = 4) => Array.from({ length: (colonnes - (n % colonnes)) % colonnes });

export function StravaBlocks({ polyline, chiffres, splits, profil, efforts = [], forme = [], survolHref = null, enVitesse = false }: {
  polyline: string | null;
  chiffres: Chiffre[];
  splits: Split[];
  profil: { d: number; alt: number }[] | null;
  efforts?: EffortVu[];
  /** Métriques de foulée et de charge — chacune n'apparaît que si elle est MESURÉE. */
  forme?: Chiffre[];
  /** Lien vers le survol 3D DE CETTE sortie. Absent quand la trace ne le permet pas. */
  survolHref?: string | null;
  /** Vélo : le découpage se lit en km/h, pas en allure (lib/activities/vitesse). */
  enVitesse?: boolean;
}) {
  const { t, lang } = useT();
  // Barres proportionnelles à l'allure : la plus rapide occupe toute la largeur.
  // ⚠️ L'échelle et le « plus rapide » se calculent sur les kilomètres PLEINS : le
  // dernier tronçon (souvent quelques dizaines de mètres) a une allure trop bruitée
  // pour servir de référence. On ne retombe sur tous les tronçons que s'il n'y a que lui.
  const pleins = splits.filter((s) => !s.partial);
  const base = pleins.length ? pleins : splits;
  const allures = base.map(splitPace).filter((v): v is number => v != null);
  const meilleure = allures.length ? Math.min(...allures) : 0;
  const pire = allures.length ? Math.max(...allures) : 1;
  // Allure moyenne du découpage, pondérée par la distance (temps en mouvement / distance).
  const distTotale = splits.reduce((a, s) => a + s.distanceKm, 0);
  const allureMoy = distTotale > 0 ? splits.reduce((a, s) => a + s.movingSeconds, 0) / distTotale : null;
  const kmhMoy = enVitesse && allureMoy ? kmhDepuisAllure(allureMoy) : null;
  // Le kilomètre le plus rapide n'est distingué que s'il y en a au moins deux à comparer.
  const kmPlusRapide = pleins.length >= 2
    ? pleins.reduce((a, b) => ((splitPace(b) ?? Infinity) < (splitPace(a) ?? Infinity) ? b : a)).km
    : null;
  /** Largeur relative : la plus rapide remplit, la plus lente garde 45 %. */
  const largeurDe = (pace: number | null) => (pace && pire > meilleure
    ? Math.min(100, Math.max(8, 45 + 55 * (1 - (pace - meilleure) / (pire - meilleure))))
    : 100);
  /** Couleur selon l'écart à l'allure moyenne : plus vite en vert franc, autour en vert
   *  clair, plus lent en gris, nettement plus lent (+8 %) en ambre. */
  const couleurDe = (pace: number | null, km: number) => {
    if (km === kmPlusRapide) return "bg-emerald-600";
    if (!pace || !allureMoy) return "bg-zinc-300";
    const ecart = (pace - allureMoy) / allureMoy;
    if (ecart <= -0.02) return "bg-emerald-500";
    if (ecart < 0.02) return "bg-emerald-300";
    if (ecart < 0.08) return "bg-zinc-300";
    return "bg-amber-300";
  };
  const repereMoy = allureMoy ? largeurDe(allureMoy) : null;

  return (
    <div className="space-y-6">
      {polyline && (
        <section className="relative overflow-hidden rounded-2xl border border-zinc-200 bg-white">
          {/* Plus haute que large aurait été impossible ; mais à 300 px, une boucle
              compacte n'occupait qu'un quart de la largeur — Leaflet cadre sur la
              hauteur. 420 px laissent le parcours remplir l'écran, comme chez Strava. */}
          <SegmentMapLazy polyline={polyline} height={420} />
          {/* Le bouton de lecture de Strava lance leur rejeu. Ici il ouvre le survol 3D
              DE CETTE sortie — le lien accepte déjà `?w=<id>`. Placé en bas à droite,
              au-dessus de la carte mais SOUS l'attribution, qui reste obligatoire. */}
          {survolHref && (
            <Link href={survolHref} title={t("eff.survolAide")}
              className="group absolute bottom-4 right-4 z-[1000] flex h-16 w-16 items-center justify-center rounded-full bg-white text-emerald-700 shadow-lg ring-1 ring-black/5 transition hover:bg-emerald-600 hover:text-white">
              <Play className="ml-1 h-7 w-7 fill-current" aria-hidden="true" />
              <span className="sr-only">{t("eff.survol")}</span>
            </Link>
          )}
        </section>
      )}

      {chiffres.length > 0 && (
        <section className="grid grid-cols-2 gap-px overflow-hidden rounded-2xl border border-zinc-200 bg-zinc-200 sm:grid-cols-4">
          {chiffres.map((c) => (
            <div key={c.label} className="bg-white p-4">
              <div className="text-[11px] font-semibold text-zinc-500 first-letter:uppercase">{c.label}</div>
              <div className="mt-1 text-2xl font-semibold tabular-nums tracking-tight text-zinc-900">{c.value}</div>
            </div>
          ))}
          {combler(chiffres.length).map((_, i) => <div key={`vide-${i}`} className="hidden bg-white sm:block" />)}
        </section>
      )}

      {efforts.length > 0 && (
        <section className="overflow-hidden rounded-2xl border border-zinc-200 bg-white">
          <div className="border-b border-zinc-100 px-4 py-3">
            <h2 className="text-sm font-semibold text-zinc-900">{t("eff.titre")}</h2>
            {/* La nuance compte : ce n'est PAS le premier kilomètre, c'est le plus rapide. */}
            <p className="mt-0.5 text-xs text-zinc-500">{t("eff.sous")}</p>
          </div>
          <ul className="divide-y divide-zinc-100">
            {efforts.map((e) => (
              <li key={e.cle} className="flex items-baseline gap-3 px-4 py-2.5">
                <span className="w-28 shrink-0 text-sm font-semibold text-zinc-700">{e.label}</span>
                <span className="text-lg font-semibold tabular-nums tracking-tight text-zinc-900">{e.chrono}</span>
                <span className="ml-auto text-sm font-medium tabular-nums text-zinc-500">{e.allure}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {forme.length > 0 && (
        <section className="overflow-hidden rounded-2xl border border-zinc-200 bg-white">
          <div className="border-b border-zinc-100 px-4 py-3">
            <h2 className="text-sm font-semibold text-zinc-900">{t("act.forme")}</h2>
            <p className="mt-0.5 text-xs text-zinc-500">{t("act.formeSous")}</p>
          </div>
          <div className="grid grid-cols-2 gap-px bg-zinc-100 sm:grid-cols-4">
            {forme.map((c) => (
              <div key={c.label} className="bg-white px-4 py-3">
                <div className="text-[11px] font-semibold text-zinc-500 first-letter:uppercase">{c.label}</div>
                <div className="mt-0.5 text-xl font-semibold tabular-nums tracking-tight text-zinc-900">{c.value}</div>
              </div>
            ))}
            {combler(forme.length).map((_, i) => <div key={`vide-${i}`} className="hidden bg-white sm:block" />)}
          </div>
        </section>
      )}

      {profil && profil.length > 3 && <ProfilAltitude points={profil} />}

      {splits.length > 0 && (
        <section className="overflow-hidden rounded-2xl border border-zinc-200 bg-white">
          <div className="flex items-baseline justify-between gap-3 border-b border-zinc-100 px-4 py-3">
            <h2 className="text-sm font-semibold text-zinc-900">{t("act.splits")}</h2>
            {allureMoy != null && (
              <span className="flex items-baseline gap-1.5 text-xs text-zinc-500">
                {t("act.moy")}
                <span className="text-sm font-semibold tabular-nums text-zinc-900">
                  {kmhMoy != null ? `${chiffreKmh(kmhMoy, lang)} km/h` : `${paceLabel(allureMoy)} /km`}
                </span>
              </span>
            )}
          </div>
          <div className="grid grid-cols-[2rem_3.25rem_1fr_2.75rem] gap-3 px-4 pb-1 pt-2.5 text-[11px] font-medium text-zinc-400 first-letter:uppercase">
            <span>Km</span><span>{enVitesse ? "km/h" : t("feed.pace")}</span><span /><span className="text-right">{t("act.elev")}</span>
          </div>
          <div className="pb-2">
            {splits.map((s) => {
              const pace = splitPace(s);
              const kmh = enVitesse && pace ? kmhDepuisAllure(pace) : null;
              const largeur = largeurDe(pace);
              const rapide = s.km === kmPlusRapide;
              return (
                <div key={s.km} className={`grid grid-cols-[2rem_3.25rem_1fr_2.75rem] items-center gap-3 px-4 py-[5px] text-sm ${rapide ? "bg-emerald-50" : ""}`}>
                  <span className="tabular-nums text-zinc-500">{s.km}</span>
                  <span className={`tabular-nums ${rapide ? "font-semibold text-emerald-700" : "font-medium text-zinc-900"}`}>{kmh != null ? chiffreKmh(kmh, lang) : pace ? paceLabel(pace) : "—"}</span>
                  {/* La piste occupe TOUJOURS toute la colonne : les mentions (plus rapide,
                      tronçon partiel, arrêt) passent dessous, sinon elles raccourciraient la
                      piste de leur ligne et décaleraient le repère de moyenne. */}
                  <span className="flex min-w-0 flex-col justify-center gap-1">
                    <span className="relative block h-2 w-full rounded-full bg-zinc-100">
                      <span className={`absolute inset-y-0 left-0 rounded-full ${couleurDe(pace, s.km)} ${s.partial ? "opacity-50" : ""}`} style={{ width: `${largeur}%` }} />
                      {/* Repère de l'allure moyenne, au même endroit sur chaque ligne. */}
                      {repereMoy != null && (
                        <span className="absolute -inset-y-1 w-px bg-zinc-400" style={{ left: `${repereMoy}%` }} aria-hidden="true" />
                      )}
                    </span>
                    {(rapide || s.partial || s.stoppedSeconds > 30) && (
                      <span className="flex flex-wrap items-center gap-x-2 leading-none">
                        {rapide && (
                          <span className="text-[10px] font-semibold uppercase tracking-wide text-emerald-700">{t("act.plusRapide")}</span>
                        )}
                        {/* Le tronçon incomplet est ÉTIQUETÉ, jamais présenté comme un km plein. */}
                        {s.partial && (
                          <span className="text-[10px] tabular-nums text-zinc-400">
                            {fmtNombre(s.distanceKm, lang, 2)} km
                          </span>
                        )}
                        {/* L'arrêt est AFFICHÉ, pas gommé. L'allure ci-contre l'exclut
                            (temps en mouvement) ; sans cette mention, l'athlète ne
                            comprendrait pas pourquoi son chrono total ne colle pas à la
                            somme des allures. */}
                        {s.stoppedSeconds > 30 && (
                          <span className="text-[10px] font-medium text-amber-600">
                            {t("act.stopped", { n: Math.floor(s.stoppedSeconds / 60) })}
                          </span>
                        )}
                      </span>
                    )}
                  </span>
                  <span className={`text-right tabular-nums text-xs ${
                    s.elevation == null ? "text-zinc-300" : s.elevation > 0 ? "text-zinc-700" : "text-zinc-400"}`}>
                    {s.elevation == null ? "—" : s.elevation > 0 ? `+${s.elevation}` : s.elevation}
                  </span>
                </div>
              );
            })}
          </div>
          <p className="border-t border-zinc-100 px-4 py-2 text-[11px] leading-relaxed text-zinc-400">
            {t(enVitesse ? "act.splitsNoteKmh" : "act.splitsNote")}
          </p>
        </section>
      )}
    </div>
  );
}

/** Profil d'altitude : même instrument que les courbes de la séance, en gris terrain. */
function ProfilAltitude({ points }: { points: { d: number; alt: number }[] }) {
  const { t, lang } = useT();
  return (
    <section className="overflow-hidden rounded-2xl border border-zinc-200 bg-white">
      <MetricChart cle="altitude" titre={t("act.altitude")} unite="m" couleur="#71717a" etendue lang={lang}
        points={points.map((p) => ({ d: p.d, v: p.alt }))} />
    </section>
  );
}
