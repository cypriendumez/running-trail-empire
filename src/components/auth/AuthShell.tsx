"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { Logo } from "@/components/brand/Logo";
import { Wordmark } from "@/components/brand/Wordmark";
import { useT } from "@/lib/i18n/LanguageProvider";
import { AUTH } from "@/components/auth/authI18n";
import { CHIFFRES_AUTH, chiffreAffiche } from "@/lib/brand/stats";
import { useCoursesAVenir } from "@/components/auth/CoursesAVenir";
import { fmtNombre } from "@/lib/i18n/nombres";
import { CHROME } from "@/components/layout/chromeI18n";

/**
 * COURBES DE NIVEAU — le motif du panneau de gauche.
 *
 * Le panneau était un aplat NOIR : sur une app de course et de trail, c'était l'écran le
 * plus neutre possible, juste avant de demander un mot de passe. On aurait pu y mettre
 * une photo, mais `app/(accueil)/page.tsx` documente la bataille déjà perdue sur le hero — une
 * silhouette sur une piste n'a aucun contraste STABLE, il change à chaque pixel, et
 * aucun voile ne le rattrape partout. Un motif qu'on DESSINE a un contraste connu : il
 * ne peut pas manger le texte. Il n'a pas non plus de droit à l'image.
 *
 * Les lignes sont générées et non dessinées à la main, pour qu'elles ne se répètent pas
 * mécaniquement : l'amplitude et la phase suivent deux sinusoïdes de périodes
 * différentes, d'où un empilement irrégulier — l'allure d'une carte IGN plutôt que
 * d'une texture de fond.
 *
 * ⚠️ AUCUN aléa ici. Un `Math.random()` produirait un tracé différent au rendu serveur
 * et au rendu client, et React signalerait une divergence d'hydratation.
 */
const COURBES = Array.from({ length: 17 }, (_, i) => {
  const y = 40 + i * 54;
  const a = 30 + Math.sin(i * 0.9) * 18;
  const b = 20 + Math.cos(i * 0.65) * 14;
  return `M-80 ${y} C 90 ${(y - a).toFixed(1)}, 210 ${(y + b).toFixed(1)}, 350 ${(y - b).toFixed(1)} S 590 ${(y + a).toFixed(1)}, 800 ${(y - a / 2).toFixed(1)}`;
});

/**
 * LE PANNEAU DE GAUCHE, REFAIT LE 23/12/2026 (remarques de Cyprien sur pacevo.fr).
 *
 * Trois défauts relevés à l'écran : le logo « tout petit » en haut, un grand vide entre lui et
 * le slogan, et un troisième chiffre (« 7 j de plan glissant ») qui décrit une fonction au lieu
 * de compter quelque chose. Désormais : le logo à sa taille, le slogan au milieu, et tout en
 * bas les deux chiffres qui se recomptent (les courses à venir, les parcours).
 *
 * `etapes` (l'inscription) ajoute, sous le slogan, ce qui attend la personne : elle ne sait pas
 * ce qu'on va lui demander après son mot de passe. L'ordre est celui du parcours réel (le
 * compte, le questionnaire, la montre), la première étape est marquée comme celle en cours.
 * Aucune durée promise.
 */
function Etapes() {
  const { lang } = useT();
  const e = (AUTH[lang] ?? AUTH.fr).shell.etapes;
  return (
    <div className="mt-7 border-t border-white/10 pt-6 [@media(max-height:600px)]:hidden">
      <h3 className="text-sm font-medium text-white/70">{e.titre}</h3>
      <ol className="mt-4 space-y-4">
        {e.liste.map(([titre, texte], i) => (
          <li key={titre} aria-current={i === 0 ? "step" : undefined} className="flex gap-4">
            <span aria-hidden="true"
              className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[13px] font-semibold tabular-nums ${i === 0 ? "bg-emerald-400 text-[#04120c]" : "border border-white/25 text-white/70"}`}>
              {i + 1}
            </span>
            <div>
              <div className="text-base font-medium leading-7 text-white">{titre}</div>
              <p className="text-sm leading-relaxed text-white/60 [@media(max-height:780px)]:hidden [@media(max-height:900px)_and_(max-width:1279px)]:hidden">{texte}</p>
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
}

/**
 * ⚠️ Ce bandeau affichait « 10k+ coureurs », « 4.9★ note moyenne » et « 98 % satisfaction ».
 * Les TROIS étaient inventés : la base compte un profil, et il n'existe ni note ni enquête de
 * satisfaction. Ils avaient été retirés de la page d'accueil ; personne n'était venu les
 * retirer ici, sur la page même où l'on demande une adresse et un mot de passe. Les valeurs
 * viennent désormais de `lib/brand/stats`, partagé avec l'accueil, et chacune se recompte.
 */
function Chiffres() {
  const { lang } = useT();
  const s = (AUTH[lang] ?? AUTH.fr).shell;
  // Compté en base (cache d'un jour) : absent si la lecture a échoué, jamais une valeur de repli.
  const courses = useCoursesAVenir();
  const chiffres = [
    ...(courses != null ? [{ valeur: fmtNombre(courses, lang, 0), nom: s.courses }] : []),
    ...CHIFFRES_AUTH.map((valeur, i) => ({ valeur: chiffreAffiche(valeur, lang), nom: s.stats[i] })),
  ];
  return (
    <div className="flex items-end gap-12 border-t border-white/10 pt-6">
      {chiffres.map((c) => (
        <div key={c.nom}>
          <div className="text-[1.75rem] font-semibold leading-none tabular-nums text-white">{c.valeur}</div>
          <div className="mt-2 text-sm leading-tight text-white/60">{c.nom}</div>
        </div>
      ))}
      {/* Le copyright partage la ligne des chiffres : une ligne de moins, tout tient sur un portable. */}
      <p className="ml-auto text-xs leading-tight text-white/60">© 2026 Pacevo</p>
    </div>
  );
}

// Cadre commun des pages d'auth — panneau de marque à gauche, formulaire centré sur fond
// blanc à droite. Sur mobile, seul le formulaire s'affiche. `etapes` : l'inscription.
export function AuthShell({ children, etapes = false }: { children: ReactNode; etapes?: boolean }) {
  const { lang } = useT();
  const s = (AUTH[lang] ?? AUTH.fr).shell;
  const f = (CHROME[lang] ?? CHROME.fr).footer;
  return (
    <div className="min-h-screen bg-white lg:grid lg:grid-cols-2">
      {/* ── Panneau de marque ────────────────────────────────────────────── */}
      {/* `sticky` + hauteur de l'écran : le formulaire peut être plus haut que l'écran (il défile),
          le panneau, lui, reste entier à l'écran, chiffres compris. Sans cela il s'étirait à la
          hauteur de la page et ses chiffres passaient sous le bord d'un portable (23/12/2026). */}
      <div className="relative hidden h-screen flex-col overflow-hidden bg-[#04120c] px-12 py-10 lg:sticky lg:top-0 lg:flex lg:self-start">
        {/* Fond : vert profond en haut à gauche, qui s'éteint vers le bas à droite. */}
        <div className="pointer-events-none absolute inset-0 bg-[linear-gradient(155deg,#064e3b_0%,#052e20_38%,#04120c_72%,#020806_100%)]" />
        {/* Halo émeraude, calé sur le logo. */}
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(80%_55%_at_12%_-5%,rgba(16,185,129,.30),transparent_62%)]" />
        {/* Courbes de niveau. */}
        <svg
          className="pointer-events-none absolute inset-0 h-full w-full text-emerald-200/[0.14]"
          viewBox="0 0 700 960" preserveAspectRatio="xMidYMid slice" aria-hidden="true"
        >
          <g fill="none" stroke="currentColor" strokeWidth="1.4">
            {COURBES.map((d, i) => <path key={i} d={d} />)}
          </g>
        </svg>
        {/* Voile bas : les chiffres et le copyright gardent leur contraste quel que soit le motif dessous. */}
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-56 bg-gradient-to-t from-[#020806] to-transparent" />

        <Link href="/" className="relative flex items-center gap-3">
          <Logo size={48} />
          <Wordmark tone="light" className="text-[1.75rem]" />
        </Link>

        {/* `my-auto` : le bloc se cale au milieu de la hauteur restante, entre le logo et les chiffres. */}
        <div className="relative my-auto max-w-md py-6">
          <h2 className="text-[2.4rem] font-semibold leading-[1.08] tracking-tight text-white">
            {s.title1}<br />{s.title2}
          </h2>
          {/* ÉCRANS BAS (portable zoomé à 125 %, fenêtre réduite) : le panneau a la hauteur de l'écran et
              ne défile pas. Mesuré le 23/12/2026 à 1280×600 : le contenu faisait 632 px, les libellés des
              chiffres étaient rognés. Trois paliers : sous 780 px les explications des étapes s'effacent,
              sous 720 px cette phrase (quand les étapes sont là), sous 600 px les étapes elles-mêmes. Seuils
              pris avec de la marge sur le pire cas mesuré (espagnol, 1040 px de large : 691 px de contenu).
              Fenêtre étroite (moins de 1280 px) : la colonne est plus serrée, les textes passent à la ligne,
              et les explications des étapes s'effacent dès 900 px (espagnol à 1040×785 : 827 px de contenu). */}
          <p className={`mt-4 text-[15px] leading-relaxed text-white/70 ${etapes ? "[@media(max-height:720px)]:hidden" : ""}`}>
            {s.subtitle}
          </p>
          {etapes && <Etapes />}
        </div>

        <div className="relative">
          <Chiffres />
        </div>
      </div>

      {/* ── Formulaire ───────────────────────────────────────────────────── */}
      <div className="flex min-h-screen items-center justify-center px-6 py-12 lg:min-h-0">
        <div className="w-full max-w-md">
          {children}
          {/* Les trois liens légaux, sur chaque page de compte (22/12/2026) : la connexion n'en portait aucun. */}
          <nav className="mt-10 flex flex-wrap justify-center gap-x-4 gap-y-2 text-xs text-zinc-500">
            <Link href="/mentions-legales" className="hover:text-zinc-900">{f.legal}</Link>
            <Link href="/confidentialite" className="hover:text-zinc-900">{f.privacy}</Link>
            <Link href="/terms" className="hover:text-zinc-900">{f.cgu}</Link>
          </nav>
        </div>
      </div>
    </div>
  );
}
