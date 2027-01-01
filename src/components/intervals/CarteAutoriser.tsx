"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { OB } from "@/app/onboarding/onboardingI18n";
import { BOUTON_VERT } from "@/components/watch/TuileMarque";
import { DonneesDemandees } from "./DonneesDemandees";
import type { Lang } from "@/lib/i18n/translations";

/**
 * LA MONTRE N'EST PAS RELIÉE : UNE CARTE, UN BOUTON, EN HAUT DE SYNC MONTRE (25/12/2026).
 *
 * Avant, celui qui avait remis sa montre à plus tard lisait un bandeau ambre « pas encore reliée »
 * dont le bouton ne faisait que changer d'onglet ; le vrai bouton était plus bas, dans un « guide »
 * à bandeau noir, sous une barre de synchronisation grisée. Il lit maintenant les MÊMES phrases
 * qu'à l'étape Montre du questionnaire (validées le 24/12), puis un seul bouton vert.
 *
 * ⚠️ L'encadré « ce que Pacevo demande, et pourquoi » reste ENTIER et juste avant le bouton
 * (conditions d'API d'intervals.icu, clause 5.2). `sansCadre` ne change que son habillage.
 *
 * `children` : ce que la page a à dire AVANT (montre détachée, clé API coupée). `bouton` faux :
 * l'application OAuth n'est pas configurée, on ne propose pas un chemin qui mène à une erreur.
 *
 * `replie` (26/12/2026) : quand une marque se relie en direct juste au-dessus, celle-ci tient en une tuile (les
 * autres marques, un bouton). Le bouton OUVRE la carte entière : l'encadré de la clause 5.2 se lit toujours avant.
 */
const AUTRE: Record<Lang, string> = {
  fr: "Relier une autre montre", en: "Link another watch", de: "Andere Uhr verbinden", es: "Vincular otro reloj", pt: "Ligar outro relógio",
};

export function CarteAutoriser({ lang, bouton, indispo, replie = false, memeAppli = false, sansEnvoi, children }: {
  lang: Lang; bouton: boolean; indispo: string; replie?: boolean; /** Replier aussi dans l'appli : Apple Santé y est déjà relié. */ memeAppli?: boolean; sansEnvoi?: string; children?: ReactNode;
}) {
  const t = OB[lang] ?? OB.fr;
  const [ouverte, setOuverte] = useState(false);
  // Le bouton pressé disparaît : le clavier et le lecteur d'écran repartent du titre de la carte ouverte.
  const titre = useRef<HTMLHeadingElement>(null);
  useEffect(() => { if (ouverte) titre.current?.focus(); }, [ouverte]);
  // Dans l'appli iPhone/Android, les cartes directes sont masquées : tout le monde passe par ici, Garmin compris.
  const dansAppli = typeof document !== "undefined" && document.documentElement.hasAttribute("data-appli");
  if (replie && !ouverte && (memeAppli || !dansAppli)) return (
    <section aria-label={AUTRE[lang] ?? AUTRE.fr} className="flex max-w-3xl flex-col items-center rounded-2xl border border-zinc-200 bg-white p-4 text-center sm:p-5">
      <div className="flex min-h-20 flex-wrap items-center justify-center gap-x-7 gap-y-3 py-3">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {[["COROS", "coros.png"], ["Suunto", "suunto.svg"], ["Amazfit", "amazfit.svg"], ["Huawei", "huawei.svg"], ["Wahoo", "wahoo.svg"]].map(([nom, f]) => <img key={nom} src={`/brands/${f}`} alt={nom} className="h-7 max-w-24 object-contain" />)}
        <span className="text-sm font-semibold text-zinc-900">Apple Watch</span>
      </div>
      <button type="button" onClick={() => setOuverte(true)} className={`w-full sm:w-auto ${BOUTON_VERT}`}>{AUTRE[lang] ?? AUTRE.fr}</button>
    </section>
  );
  return (
    <section aria-labelledby="autoriser-montre-t" className="max-w-3xl rounded-2xl border border-zinc-200 bg-white p-5 sm:p-6">
      <h2 id="autoriser-montre-t" ref={titre} tabIndex={-1} className="text-lg font-semibold text-zinc-900 outline-none">{t.mEtape3OAuth}</h2>
      {children}
      {bouton ? (
        <>
          <p className="mb-4 mt-2 max-w-prose text-sm leading-relaxed text-zinc-600">{t.mOAuthIntro}</p>
          <DonneesDemandees sansCadre />
          {/* Compte gratuit : l'accès au calendrier est demandé, mais rien ne part sur la montre. */}
          {sansEnvoi && <p className="mt-3 max-w-prose text-sm leading-relaxed text-zinc-600">{sansEnvoi}</p>}
          <p className="mt-4 max-w-prose text-sm leading-relaxed text-zinc-600">{t.mDejaConnecte}</p>
          <a href="/api/intervals/oauth/start?retour=sync" className="btn-brand mt-4 w-full justify-center py-3 sm:w-auto">{t.mOAuthBouton}</a>
        </>
      ) : (
        <p role="status" className="mt-2 max-w-prose text-sm leading-relaxed text-zinc-600">{indispo}</p>
      )}
    </section>
  );
}
