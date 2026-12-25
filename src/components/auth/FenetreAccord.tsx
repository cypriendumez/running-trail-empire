"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { X } from "lucide-react";

/**
 * « AVANT DE CONTINUER » — LA FENÊTRE D'ACCORD DE L'INSCRIPTION PAR GOOGLE OU APPLE.
 *
 * ⚠️ CONSTATÉ SUR pacevo.fr LE 23/12/2026 : « Continuer avec Google » est le premier bouton
 * de l'inscription, et il refusait tant que les deux cases d'accord, placées tout en bas du
 * formulaire, n'étaient pas cochées. Le clic affichait « coche d'abord les deux cases
 * ci-dessous » et envoyait le curseur sous le mot de passe : il fallait descendre toute la
 * page pour un bouton censé éviter le formulaire.
 *
 * Les deux cases viennent désormais à la personne, au moment où elles sont exigées : même
 * composant (`CasesAccord`), même état que celles du formulaire, et le même bouton du
 * fournisseur juste dessous. Rien n'est pré-coché, rien ne part sans les deux accords.
 *
 * Même patron que `FeuilleInvitation` : feuille en bas sur téléphone, boîte centrée au-delà,
 * Échap et clic sur le voile ferment, la page dessous ne défile plus. À la fermeture, le
 * curseur revient sur l'élément qui l'avait (le bouton cliqué).
 */
export function FenetreAccord({ ouverte, onFermer, titre, texte, fermer, children }: {
  ouverte: boolean;
  onFermer: () => void;
  titre: string;
  texte: string;
  /** Nom du bouton de fermeture, pour les lecteurs d'écran. */
  fermer: string;
  children: ReactNode;
}) {
  const boite = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!ouverte) return;
    const origine = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const echap = (e: KeyboardEvent) => {
      if (e.key === "Escape") { onFermer(); return; }
      // `aria-modal` ne retient pas le clavier à lui seul : sans ceci, Tab partait dans le
      // formulaire caché derrière le voile. On boucle entre le premier et le dernier contrôle.
      if (e.key !== "Tab" || !boite.current) return;
      const cibles = [...boite.current.querySelectorAll<HTMLElement>('a[href], button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])')];
      if (!cibles.length) return;
      const premier = cibles[0], dernier = cibles[cibles.length - 1], actif = document.activeElement;
      const dehors = !boite.current.contains(actif) || actif === boite.current;
      if (e.shiftKey ? (dehors || actif === premier) : (dehors || actif === dernier)) {
        e.preventDefault();
        (e.shiftKey ? dernier : premier).focus();
      }
    };
    document.addEventListener("keydown", echap);
    const avant = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    boite.current?.focus();
    return () => {
      document.removeEventListener("keydown", echap);
      document.body.style.overflow = avant;
      origine?.focus();
    };
  }, [ouverte, onFermer]);

  if (!ouverte) return null;

  return (
    <div className="fixed inset-0 z-[80] flex items-end justify-center sm:items-center" role="presentation">
      <button type="button" aria-label={fermer} tabIndex={-1} onClick={onFermer} className="absolute inset-0 bg-black/40" />
      <div ref={boite} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby="titre-fenetre-accord" aria-describedby="texte-fenetre-accord"
        className="relative max-h-[90vh] w-full max-w-md overflow-y-auto rounded-t-2xl bg-white px-6 pb-[calc(1.5rem+env(safe-area-inset-bottom))] pt-5 shadow-2xl outline-none sm:rounded-2xl sm:pb-6">
        <div className="flex items-start justify-between gap-3">
          <h2 id="titre-fenetre-accord" className="text-lg font-semibold text-zinc-900">{titre}</h2>
          <button type="button" onClick={onFermer} aria-label={fermer} className="-mr-1.5 -mt-0.5 rounded-full p-1.5 text-zinc-500 hover:bg-zinc-100 hover:text-zinc-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500">
            <X aria-hidden className="h-5 w-5" />
          </button>
        </div>
        <p id="texte-fenetre-accord" className="mt-1 text-sm leading-relaxed text-zinc-600">{texte}</p>
        <div className="mt-5 space-y-5">{children}</div>
      </div>
    </div>
  );
}
