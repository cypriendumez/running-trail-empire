"use client";
import { useState } from "react";
import {
  ArrowLeft, ChevronRight, Gauge, Footprints, Info,
  Timer, Route, Medal, Mountain, Zap, HeartPulse, Scale, Play, CalendarDays,
} from "lucide-react";
import Link from "next/link";
import { btnClass } from "@/components/ui/Button";
import { peutDemarrer } from "@/lib/plans/demarrer";
import { DemarrerPlan, type ObjectifActuel } from "./DemarrerPlan";
import { useT } from "@/lib/i18n/LanguageProvider";
import { PROGRAMMES, genererPlan, volumeTotal, type CleProgramme, type Niveau } from "@/lib/plans/catalogue";
import { PLANS_I18N } from "./plansI18n";
import { APERCUS_PHOTOS, PHOTOS_PROGRAMMES, photoUnsplash, type ClePhotoProgramme } from "@/lib/brand/photosProgrammes";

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
/** Largeurs servies à la photo du plan choisi (320 px Retina au plus à côté du titre, pleine largeur sur téléphone). */
const LARGEURS_PHOTO = [480, 640, 960];
/** La place réelle de la photo : 320 px à côté du titre (≥ 1024), 240 px (≥ 640), pleine largeur sur téléphone. */
const TAILLES_PHOTO = "(min-width: 1024px) 320px, (min-width: 640px) 240px, 100vw";

/**
 * Les attributs de la photo d'un plan, UNE seule source pour la balise ET le préchargement : si
 * les deux divergeaient (une largeur, un `sizes`), le navigateur préchargerait un fichier que la
 * page ne demande jamais, et le préchargement ne servirait à rien sans que rien ne le signale.
 */
function attributsPhoto(cle: CleProgramme) {
  const photo = PHOTOS_PROGRAMMES[PHOTO[cle]];
  return {
    src: photoUnsplash(photo, 640, 3 / 4),
    srcSet: LARGEURS_PHOTO.map((w) => `${photoUnsplash(photo, w, 3 / 4)} ${w}w`).join(", "),
    sizes: TAILLES_PHOTO,
  };
}

/**
 * PRÉCHARGER LA PHOTO DÈS L'INTENTION (16/12/2026). La page d'un plan n'est pas une route : c'est
 * un état de cette vue, donc ni `priority` ni le prefetch de `<Link>` ne peuvent rien demander
 * avant le clic. Mesuré sur pacevo.fr : à froid, le relais `/img/unsplash` répondait en 0,6 à 1 s
 * après le clic. Au survol, au focus ou au premier contact du doigt sur la ligne, on demande la
 * MÊME image (même `srcset`, même `sizes` : le navigateur choisit le même fichier) et on la
 * décode : au clic, elle sort du cache. Une seule fois par plan et par visite.
 */
const prechargees = new Set<CleProgramme>();
function prechargerPhoto(cle: CleProgramme) {
  if (prechargees.has(cle) || typeof window === "undefined") return;
  prechargees.add(cle);
  const { src, srcSet, sizes } = attributsPhoto(cle);
  const img = new window.Image();
  img.fetchPriority = "high";
  // `sizes` et `srcset` AVANT `src` : sinon le navigateur part sur `src` (640 px) puis change d'avis.
  img.sizes = sizes;
  img.srcset = srcSet;
  img.src = src;
  // Un échec ici n'est pas une panne : la balise de la page redemandera l'image et l'affichera ou non.
  img.decode().catch(() => prechargees.delete(cle));
}

/**
 * TEINTE PAR PHASE (refonte du 15/12/2026, « ça fait trop IA ») : une seule gamme, l'émeraude
 * de la marque, qui fonce à mesure que la charge monte, et l'ambre — la couleur des COURSES
 * dans toute l'application — pour l'affûtage qui y mène. Plus de pastilles grises « Base » :
 * une pastille de couleur et le mot, et les barres du graphique se lisent d'un coup d'œil.
 */
const TEINTE: Record<string, string> = {
  "Reprise": "bg-zinc-300",
  "Base": "bg-emerald-200",
  "Développement": "bg-emerald-400",
  "Spécifique": "bg-emerald-600",
  "Affûtage": "bg-amber-400",
};
const ORDRE_PHASES = ["Reprise", "Base", "Développement", "Spécifique", "Affûtage"] as const;
/** Une semaine de décharge garde la couleur de sa phase, hachurée : le creux se voit sans perdre la phase. */
const HACHURE = { backgroundImage: "repeating-linear-gradient(135deg, rgba(255,255,255,.6) 0 3px, transparent 3px 6px)" };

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

/** Une icône par programme sans course : la ligne se reconnaît avant d'être lue (les plans « course » portent leur distance). */
const ICONE: Record<CleProgramme, typeof Gauge> = {
  km5: Timer, km10: Gauge, semi: Route, marathon: Medal, trail: Mountain,
  debutant: Footprints, vitesse: Zap, blessure: HeartPulse, poids: Scale,
};

export function PlansView({ niveau, volumeKm, aujourdhui, objectifActuel, chronosEstimes, vma }: {
  niveau: Niveau;
  /** Volume hebdomadaire réel (médiane) ; `null` = l'historique ne permet pas de conclure. */
  volumeKm: number | null;
  /** Jour civil du coureur (serveur) : la date de course proposée en part. */
  aujourdhui: string;
  objectifActuel: ObjectifActuel;
  /** Chrono estimé depuis la VMA, par plan « course » ; absent sans VMA. */
  chronosEstimes: Partial<Record<CleProgramme, number>>;
  vma: number | null;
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
      <div className="space-y-10">
        <header className="space-y-5">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-zinc-900 sm:text-3xl">{t.titre}</h1>
            <p className="mt-2 max-w-2xl text-sm leading-relaxed text-zinc-500">{t.sousTitre}</p>
          </div>
          {/* Les DEUX chiffres qui personnalisent chaque plan, mis en évidence : sans eux,
              l'athlète ne peut pas savoir sur quoi les volumes affichés sont bâtis. Deux
              chiffres posés sur la page, séparés d'un filet — plus deux tuiles à icône. */}
          <dl className="flex items-stretch gap-6 sm:gap-8">
            <div>
              <dt className="text-[13px] text-zinc-500">{t.niveau}</dt>
              <dd className="mt-0.5 text-lg font-semibold text-zinc-900">{t.niveaux[niveau]}</dd>
            </div>
            <span aria-hidden className="w-px bg-zinc-200" />
            <div>
              <dt className="text-[13px] text-zinc-500">{t.volumeActuel}</dt>
              {/* Sans historique suffisant, on le DIT : « 0 km/sem » se lisait comme une mesure. */}
              <dd className="mt-0.5 text-lg font-semibold tabular-nums text-zinc-900">
                {volumeKm == null ? <span className="text-sm font-medium text-zinc-500">{t.volumeInconnu}</span>
                  : <>{volumeKm} <span className="text-sm font-medium text-zinc-500">{t.parSemaine}</span></>}
              </dd>
            </div>
          </dl>
        </header>

        {GROUPES.map((groupe) => (
          <section key={groupe.cle} className="space-y-3">
            <h2 className="text-sm font-medium text-zinc-900">
              {groupe.cle === "course" ? t.groupeCourse : t.groupeSansCourse}
            </h2>
            {/* UNE LISTE, PAS UNE GRILLE DE CARTES (refonte du 15/12/2026) : une ligne par plan,
                la distance en chiffres de dossard à gauche, la description, les deux actions.
                Neuf plans se comparent d'un coup d'œil, sur téléphone comme sur ordinateur. */}
            <ul className="divide-y divide-zinc-100 overflow-hidden rounded-2xl bg-white ring-1 ring-inset ring-zinc-200">
              {groupe.plans.map((cle) => {
                const prog = PROGRAMMES[cle];
                const Icone = ICONE[cle];
                const distance = prog.distanceKm != null && groupe.cle === "course" ? prog.distanceKm : null;
                const demarrable = groupe.cle === "course" && peutDemarrer(cle);
                const meta = [
                  `${prog.semaines[0]} ${t.semaines}`,
                  prog.marcheCourse ? t.marcheCourse : null,
                  prog.sansImpactPct > 0 ? `${t.sansImpact} ${prog.sansImpactPct} %` : null,
                ].filter(Boolean).join(" · ");
                // ⚠️ UNE LIGNE, DEUX ACTIONS NOMMÉES (Cyprien, 15/12/2026 : « je ne vois pas de
                // bouton lancer »). Toute la ligne reste cliquable pour VOIR le plan (le bouton
                // « Voir le plan » s'étend sur elle par son `after:`) ; « Démarrer », au-dessus,
                // pose l'objectif de course du coach (DemarrerPlan → /api/objective).
                // Le préchargement suit l'INTENTION sur toute la ligne (souris, clavier, doigt).
                const precharger = () => prechargerPhoto(cle);
                return (
                  <li key={cle} className="group relative flex gap-4 px-4 py-4 transition-colors hover:bg-zinc-50 sm:gap-5 sm:px-5"
                    onPointerEnter={precharger} onFocus={precharger} onTouchStart={precharger}>
                    <div className="flex w-12 flex-shrink-0 flex-col pt-0.5 sm:w-16">
                      {distance != null ? (
                        <>
                          <span className="font-sport text-[28px] leading-none tabular-nums text-zinc-900 sm:text-[32px]">{distance.toLocaleString(lang)}</span>
                          <span className="mt-1 text-[11px] text-zinc-500">km</span>
                        </>
                      ) : <Icone aria-hidden className="h-5 w-5 text-zinc-400" strokeWidth={1.5} />}
                    </div>
                    <div className="min-w-0 flex-1 sm:flex sm:items-center sm:gap-6">
                      <div className="min-w-0 flex-1">
                        <h3 className="text-[15px] font-semibold leading-snug text-zinc-900">{t.noms[cle]}</h3>
                        <p className="mt-0.5 line-clamp-2 text-[13px] leading-relaxed text-zinc-500">{t.pitchs[cle]}</p>
                        <p className="mt-1.5 text-[12px] tabular-nums text-zinc-500">{meta}</p>
                      </div>
                      <div className="mt-3 flex items-center gap-3 sm:mt-0 sm:flex-shrink-0">
                        {demarrable && (
                          <button type="button" onClick={() => ouvrir(cle, true)}
                            className={btnClass("secondary", "sm", "relative z-10")}>
                            <Play className="h-3.5 w-3.5 text-[#059669]" strokeWidth={2} /> {t.demarrer}
                          </button>
                        )}
                        <button type="button" onClick={() => ouvrir(cle, false)}
                          className="inline-flex items-center gap-0.5 py-1.5 text-[13px] font-medium text-zinc-600 transition-colors after:absolute after:inset-0 group-hover:text-zinc-900 focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-inset focus-visible:after:ring-zinc-900">
                          {t.choisir}
                          <ChevronRight className="h-4 w-4" strokeWidth={1.5} />
                        </button>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
      </div>
    );
  }

  const prog = PROGRAMMES[choisi];
  const plan = genererPlan({ programme: choisi, niveau, volumeDepartKm: volumeKm ?? 0, semaines: semaines ?? prog.semaines[0] });
  const photo = attributsPhoto(choisi);
  const apercu = APERCUS_PHOTOS[PHOTO[choisi]];
  const estCourse = GROUPES[0].plans.includes(choisi);
  // `pic` s'affiche (le vrai maximum) ; `volMax` ne sert qu'à l'échelle des barres (jamais 0).
  const pic = Math.max(0, ...plan.map((w) => w.volumeKm));
  const volMax = Math.max(1, pic);
  const phasesPresentes = ORDRE_PHASES.filter((p) => plan.some((w) => w.phase === p));
  const n = plan.length;
  // Sous les barres, quelques repères seulement (1, 4, 8… et la dernière) : vingt numéros
  // serrés en 375 px ne se lisent plus.
  const repere = (i: number) => i === 0 || i === n - 1 || ((i + 1) % 4 === 0 && n - 1 - i >= 2);
  const deuxieme = prog.marcheCourse ? t.colSansImpact : t.colLongue;

  return (
    <div className="space-y-8">
      <button onClick={() => setChoisi(null)} className="inline-flex items-center gap-1.5 text-sm font-medium text-zinc-500 transition-colors hover:text-zinc-900">
        <ArrowLeft className="h-4 w-4" strokeWidth={1.5} /> {t.retour}
      </button>

      {/* En-tête : le titre sur la page, la photo à côté (elle situe le plan sans l'écraser). */}
      <header className="grid gap-5 sm:grid-cols-[minmax(0,1fr)_240px] sm:items-center sm:gap-8 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="min-w-0">
          <p className="text-[13px] text-zinc-500">
            {estCourse ? t.groupeCourse : t.groupeSansCourse}
            {estCourse && prog.distanceKm != null && <span className="tabular-nums"> · {prog.distanceKm.toLocaleString(lang)} km</span>}
          </p>
          <h1 className="mt-1 text-3xl font-semibold tracking-tight text-zinc-900 sm:text-4xl">{t.noms[choisi]}</h1>
          <p className="mt-3 max-w-xl text-[15px] leading-relaxed text-zinc-600">{t.pitchs[choisi]}</p>

          <div className="mt-5 flex flex-wrap items-center gap-3">
            <span className="text-[13px] text-zinc-500">{t.duree}</span>
            <div role="group" aria-label={t.duree} className="inline-flex rounded-lg bg-zinc-100 p-1">
              {prog.semaines.map((nb) => {
                const actif = (semaines ?? prog.semaines[0]) === nb;
                return (
                  <button
                    key={nb} type="button" onClick={() => setSemaines(nb)} aria-pressed={actif}
                    aria-label={`${nb} ${t.semaines}`}
                    className={`min-w-10 rounded-md px-3 py-1.5 text-[13px] font-medium tabular-nums transition-colors ${
                      actif ? "bg-white text-zinc-900 shadow-sm" : "text-zinc-500 hover:text-zinc-900"
                    }`}
                  >{nb}</button>
                );
              })}
            </div>
            <span className="text-[13px] text-zinc-500">{t.semaines}</span>
          </div>
        </div>
        {/* LA PHOTO DU HAUT, AFFICHÉE SANS ATTENTE (16/12/2026) : préchargée au survol de la ligne
            (`prechargerPhoto`), demandée en priorité haute et sans chargement différé, et posée sur
            son aperçu (teinte moyenne + miniature floue, dans le code) : jamais de trou blanc ni gris.
            `key` : changer de plan remonte la balise, l'ancienne photo ne reste pas affichée. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          key={choisi}
          src={photo.src} srcSet={photo.srcSet} sizes={photo.sizes}
          alt="" loading="eager" fetchPriority="high"
          style={{ backgroundColor: apercu.teinte, backgroundImage: `url(${apercu.flou})`, backgroundSize: "cover", backgroundPosition: "center" }}
          className="order-first aspect-[16/7] w-full rounded-2xl object-cover sm:order-none sm:aspect-[4/3]"
        />
      </header>

      {/* Le branchement sur le coach : un formulaire réel pour les plans « course », une
          phrase franche pour les autres (aucun objectif à poser, donc aucun faux bouton). */}
      {peutDemarrer(choisi) ? (
        <DemarrerPlan key={choisi} cle={choisi} semaines={semaines ?? prog.semaines[0]} t={t} lang={lang}
          aujourdhui={aujourdhui} objectifActuel={objectifActuel} chronoEstime={chronosEstimes[choisi] ?? null}
          vma={vma} ouvertAuDepart={demarrage} />
      ) : (
        <section className="flex flex-col gap-3 border-y border-zinc-200 py-4 sm:flex-row sm:items-center sm:gap-6">
          <p className="min-w-0 flex-1 text-[13px] leading-relaxed text-zinc-600">{t.sansDemarrage}</p>
          <Link href="/dashboard/calendrier" className={btnClass("secondary", "md", "w-full sm:w-auto")}>
            <CalendarDays className="h-4 w-4" strokeWidth={1.5} /> {t.voirCalendrier}
          </Link>
        </section>
      )}

      {/* ── LA PÉRIODISATION ── un seul bloc : le graphique des semaines, puis le détail. */}
      <section className="overflow-hidden rounded-2xl bg-white ring-1 ring-inset ring-zinc-200">
        <div className="p-4 sm:p-6">
          <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-3">
            <h2 className="text-[15px] font-semibold text-zinc-900">{t.graphTitre}</h2>
            <dl className="flex gap-6 sm:gap-8">
              <div>
                <dt className="text-[12px] text-zinc-500">{t.total}</dt>
                <dd className="mt-0.5 font-sport text-2xl leading-none tabular-nums text-zinc-900">{volumeTotal(plan)}<span className="ml-1 font-sans text-[13px] text-zinc-500">km</span></dd>
              </div>
              <div>
                <dt className="text-[12px] text-zinc-500">{t.pic}</dt>
                <dd className="mt-0.5 font-sport text-2xl leading-none tabular-nums text-zinc-900">{pic}<span className="ml-1 font-sans text-[13px] text-zinc-500">km</span></dd>
              </div>
            </dl>
          </div>

          {/* Une barre par semaine, hauteur = volume, couleur = phase ; une décharge est la
              même barre en clair : le creux se voit sans lire le tableau. */}
          <div className="relative mt-6">
            <div aria-hidden className="absolute inset-x-0 top-0 border-t border-dashed border-zinc-200" />
            <span aria-hidden className="absolute right-0 -top-5 text-[11px] tabular-nums text-zinc-400">{pic} km</span>
            <div className="flex h-32 items-end gap-[3px] sm:h-40 sm:gap-1">
              {plan.map((w) => (
                <div key={w.semaine} title={`${t.semAbrege}${w.semaine} · ${t.phases[w.phase]}${w.decharge ? ` (${t.decharge})` : ""} · ${w.volumeKm} km`}
                  className={`flex-1 rounded-t-[3px] ${TEINTE[w.phase]}`}
                  style={{ height: `${Math.max(3, (w.volumeKm / volMax) * 100)}%`, ...(w.decharge ? HACHURE : {}) }} />
              ))}
            </div>
            <div aria-hidden className="mt-1.5 flex gap-[3px] border-t border-zinc-200 pt-1.5 sm:gap-1">
              {plan.map((w, i) => (
                <span key={w.semaine} className="flex-1 text-center text-[11px] tabular-nums text-zinc-400">{repere(i) ? w.semaine : ""}</span>
              ))}
            </div>
          </div>

          <ul className="mt-4 flex flex-wrap gap-x-4 gap-y-1.5 text-[12px] text-zinc-600">
            {phasesPresentes.map((p) => (
              <li key={p} className="inline-flex items-center gap-1.5"><span aria-hidden className={`h-2.5 w-2.5 rounded-sm ${TEINTE[p]}`} />{t.phases[p]}</li>
            ))}
            {plan.some((w) => w.decharge) && (
              <li className="inline-flex items-center gap-1.5"><span aria-hidden className="h-2.5 w-2.5 rounded-sm bg-emerald-400" style={HACHURE} />{t.decharge}</li>
            )}
          </ul>

          <p className="mt-4 flex items-start gap-2 text-[12px] leading-relaxed text-zinc-500">
            <Info className="mt-0.5 h-3.5 w-3.5 flex-shrink-0" strokeWidth={1.5} />{t.avertissement}
          </p>
        </div>

        {/* ⚠️ SUR TÉLÉPHONE, UNE LISTE, PAS UN TABLEAU DE 640 PX (Cyprien, 21/09/2026) : une
            ligne par semaine — phase, volume, sortie longue (ou km sans impact), qualités. */}
        <ul className="divide-y divide-zinc-100 border-t border-zinc-200 sm:hidden">
          {plan.map((w) => (
            <li key={w.semaine} className="flex items-center gap-2 px-4 py-2.5 text-[13px]">
              <span className="w-8 flex-shrink-0 font-medium tabular-nums text-zinc-900">{t.semAbrege}{w.semaine}</span>
              <span className="inline-flex min-w-0 flex-1 items-center gap-1.5 text-zinc-600">
                {/* La décharge se dit par la pastille hachurée (légende au-dessus) : le mot ne tient pas en 375 px. */}
                <span aria-hidden className={`h-2.5 w-2.5 flex-shrink-0 rounded-sm ${TEINTE[w.phase]}`} style={w.decharge ? HACHURE : undefined} />
                <span className="truncate">{t.phases[w.phase]}</span>
                {w.decharge && <span className="sr-only">{t.decharge}</span>}
              </span>
              <span className="w-14 text-right font-medium tabular-nums text-zinc-900">{w.volumeKm} km</span>
              <span className="w-12 text-right text-[12px] tabular-nums text-zinc-500" aria-label={deuxieme}>
                {prog.marcheCourse ? `${w.sansImpactKm} km` : w.sortieLongueKm != null ? `${w.sortieLongueKm} km` : "—"}
              </span>
              <span className="w-6 text-right text-[12px] tabular-nums text-zinc-500" aria-label={t.colQualite}>{w.qualites > 0 ? `${w.qualites}×` : "—"}</span>
            </li>
          ))}
        </ul>

        <div className="hidden overflow-x-auto border-t border-zinc-200 sm:block">
          <table className="w-full min-w-[640px] text-sm">
            <thead>
              <tr className="border-b border-zinc-100 text-left text-[12px] text-zinc-500">
                <th className="px-6 py-2.5 font-medium">{t.colSemaine}</th>
                <th className="px-6 py-2.5 font-medium">{t.colPhase}</th>
                <th className="px-6 py-2.5 font-medium">{t.colVolume}</th>
                <th className="px-6 py-2.5 text-right font-medium">{deuxieme}</th>
                <th className="px-6 py-2.5 text-right font-medium">{t.colQualite}</th>
              </tr>
            </thead>
            <tbody>
              {plan.map((w) => (
                <tr key={w.semaine} className="border-b border-zinc-100 last:border-0">
                  <td className="px-6 py-2.5 font-medium tabular-nums text-zinc-900">{w.semaine}</td>
                  <td className="px-6 py-2.5 text-zinc-700">
                    <span className="inline-flex items-center gap-2">
                      <span aria-hidden className={`h-2.5 w-2.5 rounded-sm ${TEINTE[w.phase]}`} style={w.decharge ? HACHURE : undefined} />
                      {t.phases[w.phase]}
                      {w.decharge && <span className="text-[12px] text-zinc-500">· {t.decharge}</span>}
                    </span>
                  </td>
                  <td className="px-6 py-2.5">
                    <span className="flex items-center gap-3">
                      <span className="w-12 text-right font-medium tabular-nums text-zinc-900">{w.volumeKm} km</span>
                      <span aria-hidden className="h-1.5 w-28 overflow-hidden rounded-full bg-zinc-100">
                        <span className={`block h-full rounded-full ${w.decharge ? "bg-zinc-300" : "bg-zinc-400"}`} style={{ width: `${(w.volumeKm / volMax) * 100}%` }} />
                      </span>
                    </span>
                  </td>
                  <td className="px-6 py-2.5 text-right tabular-nums text-zinc-700">
                    {prog.marcheCourse ? `${w.sansImpactKm} km` : w.sortieLongueKm != null ? `${w.sortieLongueKm} km` : t.aucuneQualite}
                  </td>
                  <td className="px-6 py-2.5 text-right tabular-nums text-zinc-700">{w.qualites > 0 ? `${w.qualites}×` : t.aucuneQualite}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
