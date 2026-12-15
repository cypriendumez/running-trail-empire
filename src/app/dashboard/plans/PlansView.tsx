"use client";
import { useState } from "react";
import {
  ArrowLeft, ChevronRight, Gauge, Footprints, Bike, TrendingUp, Info,
  Timer, Route, Medal, Mountain, Zap, HeartPulse, Scale, Play, CalendarDays,
} from "lucide-react";
import Link from "next/link";
import { btnClass } from "@/components/ui/Button";
import { peutDemarrer } from "@/lib/plans/demarrer";
import { DemarrerPlan, type ObjectifActuel } from "./DemarrerPlan";
import type { FormulePlan } from "@/lib/plans/demarrer";
import { useT } from "@/lib/i18n/LanguageProvider";
import { PROGRAMMES, genererPlan, volumeTotal, type CleProgramme, type Niveau } from "@/lib/plans/catalogue";
import { PLANS_I18N } from "./plansI18n";
import { PHOTOS_PROGRAMMES, photoUnsplash, type ClePhotoProgramme } from "@/lib/brand/photosProgrammes";

/**
 * LES PHOTOS DE LA PAGE D'ACCUEIL, REPRISES ICI (Cyprien, 28/09/2026 : « améliore le
 * design, tu peux remettre ces images »). Mêmes photos auditées — aucun visage
 * identifiable, aucune marque lisible —, lues dans la MÊME liste que l'accueil.
 * Les clés de l'accueil sont historiques : « km10 » y est la carte 5 km, « endurance » la 10 km.
 */
const PHOTO: Record<CleProgramme, ClePhotoProgramme> = {
  km5: "km10", km10: "endurance", semi: "semi", marathon: "marathon", trail: "trail",
  debutant: "beginner", vitesse: "speed", blessure: "injury", poids: "weightloss",
};
/** Largeurs servies aux cartes (3 colonnes Retina au plus) et au bandeau du plan choisi. */
const LARGEURS_CARTE = [400, 600, 800];
const LARGEURS_BANDEAU = [800, 1200, 1600];

/** Teinte par phase — la lecture doit se faire d'un coup d'œil, sans lire les mots. */
const TEINTE: Record<string, string> = {
  "Reprise": "bg-sky-50 text-sky-700 ring-sky-200",
  "Base": "bg-zinc-100 text-zinc-600 ring-zinc-200",
  "Développement": "bg-emerald-50 text-emerald-700 ring-emerald-200",
  "Spécifique": "bg-amber-50 text-amber-700 ring-amber-200",
  "Affûtage": "bg-violet-50 text-violet-700 ring-violet-200",
};

/**
 * ⚠️ LES NEUF PLANS NE SONT PAS DE MÊME NATURE, et les aligner dans une grille uniforme
 * le cachait. Cinq visent une COURSE avec une date (le plan finit par un affûtage), quatre
 * n'en ont pas (aucun affûtage, cf. `phaseDe` dans le catalogue). Les séparer n'est donc
 * pas une coquetterie : c'est la seule différence qui change la structure du plan.
 */
const GROUPES: { cle: "course" | "sansCourse"; plans: CleProgramme[] }[] = [
  { cle: "course", plans: ["km5", "km10", "semi", "marathon", "trail"] },
  { cle: "sansCourse", plans: ["debutant", "vitesse", "blessure", "poids"] },
];

/** Une icône par programme : la carte se reconnaît avant d'être lue. */
const ICONE: Record<CleProgramme, typeof Gauge> = {
  km5: Timer, km10: Gauge, semi: Route, marathon: Medal, trail: Mountain,
  debutant: Footprints, vitesse: Zap, blessure: HeartPulse, poids: Scale,
};

export function PlansView({ niveau, volumeKm, aujourdhui, objectifActuel, chronosEstimes, vma, formule }: {
  niveau: Niveau;
  /** Volume hebdomadaire réel (médiane) ; `null` = l'historique ne permet pas de conclure. */
  volumeKm: number | null;
  /** Jour civil du coureur (serveur) : la date de course proposée en part. */
  aujourdhui: string;
  objectifActuel: ObjectifActuel;
  /** Chrono estimé depuis la VMA, par plan « course » ; absent sans VMA. */
  chronosEstimes: Partial<Record<CleProgramme, number>>;
  vma: number | null;
  /** Ce que lit le plan de la formule du coureur ; `null` si le profil n'a pas pu être lu. */
  formule: FormulePlan | null;
}) {
  const { lang } = useT();
  const t = PLANS_I18N[lang] ?? PLANS_I18N.fr;
  const [choisi, setChoisi] = useState<CleProgramme | null>(null);
  const [semaines, setSemaines] = useState<number | null>(null);
  /** Ouvert par le bouton « Démarrer » d'une carte : le formulaire arrive déplié. */
  const [demarrage, setDemarrage] = useState(false);
  const ouvrir = (cle: CleProgramme, demarrer: boolean) => {
    setChoisi(cle); setSemaines(PROGRAMMES[cle].semaines[0]); setDemarrage(demarrer);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  if (!choisi) {
    return (
      <div className="space-y-8">
        <header>
          <h1 className="text-2xl font-semibold text-zinc-900 sm:text-3xl">{t.titre}</h1>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-zinc-500">{t.sousTitre}</p>
        </header>

        {/* Les DEUX chiffres qui personnalisent chaque plan, mis en évidence : sans eux,
            l'athlète ne peut pas savoir sur quoi les volumes affichés sont bâtis. */}
        <div className="grid grid-cols-2 gap-2 sm:gap-3 lg:max-w-xl">
          <div className="flex items-center gap-2.5 rounded-2xl bg-white px-3 py-3 ring-1 ring-inset ring-zinc-200 sm:gap-3 sm:px-5 sm:py-4">
            <span className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-xl bg-emerald-600/10 text-emerald-700 sm:h-10 sm:w-10">
              <Gauge className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <div className="text-[11px] font-semibold text-zinc-400 first-letter:uppercase">{t.niveau}</div>
              <div className="text-base font-semibold leading-tight text-zinc-900 sm:text-lg">{t.niveaux[niveau]}</div>
            </div>
          </div>
          <div className="flex items-center gap-2.5 rounded-2xl bg-white px-3 py-3 ring-1 ring-inset ring-zinc-200 sm:gap-3 sm:px-5 sm:py-4">
            <span className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-xl bg-emerald-600/10 text-emerald-700 sm:h-10 sm:w-10">
              <TrendingUp className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <div className="text-[11px] font-semibold text-zinc-400 first-letter:uppercase">{t.volumeActuel}</div>
              {/* Sans historique suffisant, on le DIT : « 0 km/sem » se lisait comme une mesure. */}
              <div className="text-base font-semibold leading-tight text-zinc-900 sm:text-lg">
                {volumeKm == null ? <span className="text-sm font-medium text-zinc-500">{t.volumeInconnu}</span>
                  : <>{volumeKm} <span className="text-sm font-medium text-zinc-400">{t.parSemaine}</span></>}
              </div>
            </div>
          </div>
        </div>

        {GROUPES.map((groupe) => (
          <section key={groupe.cle} className="space-y-4">
            <h2 className="flex items-center gap-3 text-xs font-semibold text-zinc-400 first-letter:uppercase">
              {groupe.cle === "course" ? t.groupeCourse : t.groupeSansCourse}
              <span aria-hidden className="h-px flex-1 bg-zinc-200" />
            </h2>
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 sm:gap-5 lg:grid-cols-3">
              {groupe.plans.map((cle) => {
                const prog = PROGRAMMES[cle];
                const Icone = ICONE[cle];
                const photo = PHOTOS_PROGRAMMES[PHOTO[cle]];
                const distance = prog.distanceKm != null && groupe.cle === "course" ? `${prog.distanceKm} km` : null;
                const demarrable = groupe.cle === "course" && peutDemarrer(cle);
                // ⚠️ UNE CARTE, DEUX ACTIONS NOMMÉES (Cyprien, 15/12/2026 : « je ne vois pas de
                // bouton lancer »). Toute la carte reste cliquable pour VOIR le plan (le bouton
                // « Voir le plan » s'étend sur elle par son `after:`) ; « Démarrer », au-dessus,
                // pose l'objectif de course du coach (DemarrerPlan → /api/objective).
                return (
                  <article
                    key={cle}
                    className="group relative flex overflow-hidden rounded-2xl bg-white text-left shadow-sm ring-1 ring-inset ring-zinc-200 transition duration-300 hover:shadow-xl hover:ring-zinc-300 sm:flex-col sm:rounded-2xl"
                  >
                    {/* ── LA PHOTO ── vignette carrée sur téléphone (une liste se parcourt
                        plus vite que neuf grandes cartes), grande image à partir de 640 px. */}
                    <div className="relative h-auto w-28 flex-shrink-0 overflow-hidden bg-zinc-900 sm:aspect-[4/3] sm:w-full">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={photoUnsplash(photo, 600, 3 / 4)}
                        srcSet={LARGEURS_CARTE.map((w) => `${photoUnsplash(photo, w, 3 / 4)} ${w}w`).join(", ")}
                        sizes="(min-width: 1024px) 33vw, (min-width: 640px) 50vw, 112px"
                        alt="" loading="lazy" decoding="async"
                        className="absolute inset-0 h-full w-full object-cover transition-transform duration-700 ease-out group-hover:scale-[1.05]"
                      />
                      <div aria-hidden className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/20 to-transparent" />
                      {distance && (
                        <span className="absolute right-3 top-3 hidden rounded-full bg-white/95 px-2.5 py-1 text-[11px] font-semibold tabular-nums text-zinc-900 shadow-sm sm:inline-block">
                          {distance}
                        </span>
                      )}
                      {/* Titre SUR la photo à partir de 640 px, comme les cartes de l'accueil. */}
                      <div className="absolute inset-x-0 bottom-0 hidden p-4 sm:block">
                        <div className="flex items-center gap-2 text-white/80">
                          <Icone className="h-4 w-4" />
                          <span className="text-[11px] font-semibold first-letter:uppercase">{prog.semaines[0]} {t.semaines}</span>
                        </div>
                        <h3 className="mt-1 text-xl font-semibold leading-tight tracking-tight text-white">{t.noms[cle]}</h3>
                      </div>
                    </div>

                    <div className="flex min-w-0 flex-1 flex-col p-3.5 sm:p-4">
                      {/* Sur téléphone, le titre et la distance vivent ici (la vignette est trop petite). */}
                      <div className="flex items-start justify-between gap-2 sm:hidden">
                        <h3 className="text-sm font-semibold leading-snug text-zinc-900">{t.noms[cle]}</h3>
                        {distance && <span className="flex-shrink-0 rounded-full bg-zinc-100 px-2 py-0.5 text-[11px] font-semibold tabular-nums text-zinc-600">{distance}</span>}
                      </div>
                      <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-zinc-500 sm:mt-0 sm:text-sm">{t.pitchs[cle]}</p>
                      <div className="mt-2.5 flex w-full flex-wrap items-center gap-1.5 sm:mt-3.5">
                        {/* La durée est déjà SUR la photo à partir de 640 px : pas deux fois. */}
                        <span className="contents sm:hidden"><Chip>{prog.semaines[0]} {t.semaines}</Chip></span>
                        {prog.marcheCourse && <Chip icone={<Footprints className="h-3 w-3" />}>{t.marcheCourse}</Chip>}
                        {prog.sansImpactPct > 0 && <Chip icone={<Bike className="h-3 w-3" />}>{prog.sansImpactPct} %</Chip>}
                      </div>
                      <div className="mt-3 flex items-center gap-2 sm:mt-auto sm:pt-4">
                        {demarrable && (
                          <button type="button" onClick={() => ouvrir(cle, true)}
                            className={btnClass("primary", "sm", "relative z-10 px-3 py-1.5")}>
                            <Play className="h-3.5 w-3.5" /> {t.demarrer}
                          </button>
                        )}
                        <button type="button" onClick={() => ouvrir(cle, false)}
                          className="ml-auto inline-flex items-center gap-0.5 rounded-lg py-1.5 pl-2 text-[13px] font-semibold text-zinc-600 transition-colors after:absolute after:inset-0 after:rounded-2xl group-hover:text-emerald-700 focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-inset focus-visible:after:ring-zinc-900">
                          {t.choisir}
                          <ChevronRight className="h-4 w-4 transition group-hover:translate-x-0.5" />
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          </section>
        ))}
      </div>
    );
  }

  const prog = PROGRAMMES[choisi];
  const plan = genererPlan({ programme: choisi, niveau, volumeDepartKm: volumeKm ?? 0, semaines: semaines ?? prog.semaines[0] });

  return (
    <div className="space-y-6">
      <button onClick={() => setChoisi(null)} className="inline-flex items-center gap-1.5 text-sm font-semibold text-zinc-500 transition-colors hover:text-zinc-900">
        <ArrowLeft className="h-4 w-4" /> {t.retour}
      </button>

      {/* Bandeau : la même photo que la carte — on sait où l'on est sans relire le titre. */}
      <header className="relative overflow-hidden rounded-2xl bg-zinc-900 shadow-sm">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={photoUnsplash(PHOTOS_PROGRAMMES[PHOTO[choisi]], 1200, 0.42)}
          srcSet={LARGEURS_BANDEAU.map((w) => `${photoUnsplash(PHOTOS_PROGRAMMES[PHOTO[choisi]], w, 0.42)} ${w}w`).join(", ")}
          sizes="(min-width: 1024px) 70vw, 100vw"
          alt="" decoding="async"
          className="absolute inset-0 h-full w-full object-cover"
        />
        <div aria-hidden className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/35 to-black/10" />
        <div className="relative flex min-h-[180px] flex-col justify-end p-5 sm:min-h-[240px] sm:p-7">
          <h1 className="text-2xl font-semibold tracking-tight text-white sm:text-4xl">{t.noms[choisi]}</h1>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-white/85">{t.pitchs[choisi]}</p>
        </div>
      </header>

      <div className="flex flex-wrap items-center gap-2">
        <span className="mr-1 text-xs font-semibold text-zinc-400 first-letter:uppercase">{t.duree}</span>
        {prog.semaines.map((n) => (
          <button
            key={n} onClick={() => setSemaines(n)}
            className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors ${
              (semaines ?? prog.semaines[0]) === n ? "bg-zinc-900 text-white" : "bg-zinc-100 text-zinc-600 hover:bg-zinc-200"
            }`}
          >{n} {t.semaines}</button>
        ))}
      </div>

      {/* Le branchement sur le coach : un formulaire réel pour les plans « course », une
          phrase franche pour les autres (aucun objectif à poser, donc aucun faux bouton). */}
      {peutDemarrer(choisi) ? (
        <DemarrerPlan key={choisi} cle={choisi} semaines={semaines ?? prog.semaines[0]} t={t} lang={lang}
          aujourdhui={aujourdhui} objectifActuel={objectifActuel} chronoEstime={chronosEstimes[choisi] ?? null}
          vma={vma} ouvertAuDepart={demarrage} formule={formule} />
      ) : (
        <section className="flex flex-col gap-3 rounded-2xl bg-white p-4 ring-1 ring-inset ring-zinc-200 sm:flex-row sm:items-center sm:gap-5 sm:p-5">
          <p className="min-w-0 flex-1 text-[13px] leading-relaxed text-zinc-600">{t.sansDemarrage}</p>
          <Link href="/dashboard/calendrier" className={btnClass("secondary", "md", "w-full sm:w-auto")}>
            <CalendarDays className="h-4 w-4" /> {t.voirCalendrier}
          </Link>
        </section>
      )}

      <p className="flex items-start gap-2 rounded-2xl bg-amber-50 px-4 py-3 text-xs leading-relaxed text-amber-800 ring-1 ring-inset ring-amber-100">
        <Info className="mt-0.5 h-3.5 w-3.5 flex-shrink-0" />{t.avertissement}
      </p>

      {/* ⚠️ SUR TÉLÉPHONE, UNE LISTE, PAS UN TABLEAU DE 640 PX (Cyprien, 21/09/2026) : une
          ligne par semaine — phase, volume, sortie longue (ou km sans impact), qualités. */}
      <div className="space-y-1.5 sm:hidden">
        {plan.map((w) => (
          <div key={w.semaine} className="flex items-center gap-3 rounded-2xl bg-white px-3.5 py-2.5 ring-1 ring-inset ring-zinc-200">
            <span className="w-7 flex-shrink-0 text-sm font-semibold tabular-nums text-zinc-900">S{w.semaine}</span>
            <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ring-inset ${TEINTE[w.phase]}`}>{t.phases[w.phase]}{w.decharge ? " ↓" : ""}</span>
            <span className="ml-auto text-sm font-semibold tabular-nums text-zinc-900">{w.volumeKm} km</span>
            <span className="text-xs tabular-nums text-zinc-500">
              {prog.marcheCourse ? `${w.sansImpactKm} km` : w.sortieLongueKm != null ? `SL ${w.sortieLongueKm}` : "—"}
            </span>
            <span className="w-7 text-right text-xs tabular-nums text-zinc-500">{w.qualites > 0 ? `${w.qualites}×` : "—"}</span>
          </div>
        ))}
        <div className="flex items-center justify-between rounded-2xl bg-zinc-50 px-3.5 py-2.5 text-xs font-semibold text-zinc-400 first-letter:uppercase">
          <span>{t.total}</span><span className="text-sm normal-case tracking-normal text-zinc-900">{volumeTotal(plan)} km</span>
        </div>
      </div>

      <div className="hidden overflow-x-auto rounded-2xl bg-white shadow-sm ring-1 ring-inset ring-zinc-200 sm:block">
        <table className="w-full min-w-[640px] text-sm">
          <thead>
            <tr className="border-b border-zinc-100 text-left text-xs font-semibold text-zinc-400 first-letter:uppercase">
              <th className="px-5 py-3">{t.colSemaine}</th>
              <th className="px-5 py-3">{t.colPhase}</th>
              <th className="px-5 py-3">{t.colVolume}</th>
              <th className="px-5 py-3">{prog.marcheCourse ? t.colSansImpact : t.colLongue}</th>
              <th className="px-5 py-3">{t.colQualite}</th>
            </tr>
          </thead>
          <tbody>
            {plan.map((w) => (
              <tr key={w.semaine} className="border-b border-zinc-50 last:border-0">
                <td className="px-5 py-3 font-semibold text-zinc-900">{w.semaine}</td>
                <td className="px-5 py-3">
                  <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ring-inset ${TEINTE[w.phase]}`}>
                    {t.phases[w.phase]}
                  </span>
                  {w.decharge && <span className="ml-2 text-xs text-zinc-400">{t.decharge}</span>}
                </td>
                <td className="px-5 py-3 text-zinc-700">{w.volumeKm} km</td>
                <td className="px-5 py-3 text-zinc-700">
                  {prog.marcheCourse ? `${w.sansImpactKm} km` : w.sortieLongueKm != null ? `${w.sortieLongueKm} km` : t.aucuneQualite}
                </td>
                <td className="px-5 py-3 text-zinc-700">{w.qualites > 0 ? `${w.qualites}×` : t.aucuneQualite}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="bg-zinc-50/70">
              <td className="px-5 py-3 text-xs font-semibold text-zinc-400 first-letter:uppercase" colSpan={2}>{t.total}</td>
              <td className="px-5 py-3 font-semibold text-zinc-900" colSpan={3}>{volumeTotal(plan)} km</td>
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  );
}

function Chip({ children, icone }: { children: React.ReactNode; icone?: React.ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-zinc-100 px-2.5 py-1 text-[11px] font-semibold text-zinc-600">
      {icone}{children}
    </span>
  );
}
