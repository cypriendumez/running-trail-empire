/**
 * UNE MARQUE À RELIER : SON LOGO, UN BOUTON VERT (26/12/2026, demande de Cyprien : « il y a trop de texte,
 * juste le logo et le bouton »).
 *
 * Ce que Pacevo reçoit et en fait reste à un clic, sous le bouton : replié, jamais supprimé (le coureur doit
 * pouvoir le lire AVANT de partir chez la marque). `alerte` : une conséquence qu'on ne replie pas.
 */
import type { ReactNode } from "react";
import type { Lang } from "@/lib/i18n/base";

export const BOUTON_VERT = "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-emerald-700 disabled:opacity-60";

const PLUS: Record<Lang, string> = { fr: "En savoir plus", en: "Learn more", de: "Mehr erfahren", es: "Más información", pt: "Saber mais" };

const LOGOS: Record<string, string> = { Garmin: "/brands/garmin.svg", Polar: "/brands/polar.svg", Wahoo: "/brands/wahoo.svg" };

/** Le logo, ou le nom en toutes lettres quand on n'a pas de logo (Hammerhead). Le titre de la carte le dit déjà : `alt` vide. */
export function LogoMarque({ nom, petit }: { nom: string; petit?: boolean }) {
  const logo = LOGOS[nom];
  if (!logo) return <span aria-hidden="true" className={`font-semibold text-zinc-900 ${petit ? "text-lg" : "text-2xl"}`}>{nom}</span>;
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={logo} alt="" className={petit ? "h-7 max-w-32 object-contain object-left" : "h-10 max-w-44 object-contain"} />;
}

export function TuileMarque({ nom, href, bouton, alerte, lang, children }: {
  nom: string; href: string; bouton: string; alerte?: string; lang: Lang; children: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center text-center">
      <div className="flex h-20 items-center justify-center"><LogoMarque nom={nom} /></div>
      {alerte && <p className="mb-3 text-sm text-zinc-600">{alerte}</p>}
      <a href={href} className={`w-full ${BOUTON_VERT}`}>{bouton}</a>
      <details className="mt-2 w-full">
        <summary className="inline-flex min-h-11 cursor-pointer list-none items-center text-xs text-zinc-500 underline underline-offset-2 hover:text-zinc-700 [&::-webkit-details-marker]:hidden">{PLUS[lang] ?? PLUS.fr}</summary>
        <div className="space-y-2 pb-1 text-left text-sm text-zinc-600">{children}</div>
      </details>
    </div>
  );
}
