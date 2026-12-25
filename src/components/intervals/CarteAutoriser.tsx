"use client";

import type { ReactNode } from "react";
import { OB } from "@/app/onboarding/onboardingI18n";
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
 */
export function CarteAutoriser({ lang, bouton, indispo, children }: {
  lang: Lang; bouton: boolean; indispo: string; children?: ReactNode;
}) {
  const t = OB[lang] ?? OB.fr;
  return (
    <section aria-labelledby="autoriser-montre-t" className="max-w-3xl rounded-2xl border border-zinc-200 bg-white p-5 sm:p-6">
      <h2 id="autoriser-montre-t" className="text-lg font-semibold text-zinc-900">{t.mEtape3OAuth}</h2>
      {children}
      {bouton ? (
        <>
          <p className="mb-4 mt-2 max-w-prose text-sm leading-relaxed text-zinc-600">{t.mOAuthIntro}</p>
          <DonneesDemandees sansCadre />
          <p className="mt-4 max-w-prose text-sm leading-relaxed text-zinc-600">{t.mDejaConnecte}</p>
          <a href="/api/intervals/oauth/start?retour=sync" className="btn-brand mt-4 w-full justify-center py-3 sm:w-auto">{t.mOAuthBouton}</a>
        </>
      ) : (
        <p role="status" className="mt-2 max-w-prose text-sm leading-relaxed text-zinc-600">{indispo}</p>
      )}
    </section>
  );
}
