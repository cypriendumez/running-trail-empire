"use client";

import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type FocusEvent, type KeyboardEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Check, ChevronDown, X, type LucideIcon } from "lucide-react";

/**
 * ══ LES PASTILLES DE FILTRE DE LA LISTE DES COURSES (29/11/2026) ═══════════════════
 *
 * Cyprien : la barre « fait beaucoup trop vieux ». Elle était faite de `<select>` natifs —
 * gris, flèches ↕, rendu différent sur chaque navigateur — et d'un calendrier natif.
 * Ici : des pastilles arrondies qui ouvrent un menu maison, noires quand le filtre est
 * posé, pour qu'on voie d'un regard ce qui trie la liste.
 *
 * ⚠️ LE MENU VIT DANS UN PORTAIL. Sur téléphone, la barre défile de côté
 * (`overflow-x-auto`), ce qui coupe tout enfant positionné qui en dépasse : un menu
 * déroulant classique s'y serait ouvert… à l'intérieur de la barre, invisible.
 *
 * ⚠️ SUR TÉLÉPHONE, UNE FEUILLE EN BAS DE L'ÉCRAN, à portée du pouce, avec des lignes de
 * 44 px (la cible tactile minimale). Le voile se ferme au CLIC, pas à l'appui : fermé à
 * l'appui, il disparaissait sous le doigt et le clic qui suit tombait sur la course
 * placée dessous, qui s'ouvrait.
 *
 * Clavier : Échap ferme et rend le focus à la pastille, ↑/↓ parcourent les choix, la
 * pastille porte `aria-expanded`, chaque choix `aria-pressed`.
 */

const PASTILLE = "flex h-11 max-w-[15rem] flex-shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-4 text-sm font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 focus-visible:ring-offset-2 sm:h-10";
const PASTILLE_INACTIVE = "border-zinc-200 bg-white text-zinc-700 hover:border-zinc-300 hover:bg-zinc-50";
const PASTILLE_ACTIVE = "border-zinc-900 bg-zinc-900 text-white hover:bg-zinc-800";

export function MenuPastille({ libelle, titre, texte, icone: Icone, actif = false, classe, libelleFermer, contenu }: {
  /** Nom accessible de la pastille (« Région »). */
  libelle: string;
  /** Nom du bouton qui ferme la feuille sur téléphone (« Fermer »). */
  libelleFermer: string;
  /** Titre de la feuille sur téléphone (par défaut : `libelle`). */
  titre?: string;
  /** Ce que la pastille affiche : la valeur choisie, ou le nom du filtre. */
  texte: string;
  icone?: LucideIcon;
  actif?: boolean;
  /** Remplace entièrement la forme de la pastille (le rayon d'« Autour de moi »). */
  classe?: string;
  contenu: (fermer: () => void) => ReactNode;
}) {
  const id = useId();
  const [ouvert, setOuvert] = useState(false);
  const [feuille, setFeuille] = useState(false);
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
  const boutonRef = useRef<HTMLButtonElement>(null);
  const panneauRef = useRef<HTMLDivElement>(null);
  const voileRef = useRef<HTMLDivElement>(null);

  const fermer = useCallback((rendreFocus = false) => {
    setOuvert(false);
    setPos(null);
    if (rendreFocus) boutonRef.current?.focus();
  }, []);

  const placer = useCallback(() => {
    const b = boutonRef.current, p = panneauRef.current;
    if (!b || !p) return;
    const r = b.getBoundingClientRect();
    const left = Math.max(8, Math.min(r.left, window.innerWidth - p.offsetWidth - 8));
    let top = r.bottom + 8;
    // Pas la place dessous : au-dessus de la pastille.
    if (top + p.offsetHeight > window.innerHeight - 8 && r.top - p.offsetHeight - 8 > 8) top = r.top - p.offsetHeight - 8;
    setPos({ top, left });
  }, []);

  const basculer = () => {
    if (ouvert) return fermer();
    setFeuille(window.matchMedia("(max-width: 639px)").matches);
    setOuvert(true);
  };

  // Placement (grand écran) AVANT l'affichage, pour que le menu n'apparaisse pas en haut à gauche.
  useLayoutEffect(() => {
    if (ouvert && !feuille) placer();
  }, [ouvert, feuille, placer]);

  // Le focus entre dans le menu une fois celui-ci VISIBLE (un élément en
  // `visibility: hidden` refuse le focus, sans erreur) : sur le choix en cours, sinon le premier.
  const pret = ouvert && (feuille || pos !== null);
  useEffect(() => {
    if (!pret) return;
    const p = panneauRef.current;
    (p?.querySelector<HTMLElement>('[data-option][aria-pressed="true"]') ?? p?.querySelector<HTMLElement>("[data-option], input, button"))
      ?.focus({ preventScroll: true });
  }, [pret]);

  useEffect(() => {
    if (!ouvert) return;
    const dehors = (e: PointerEvent) => {
      const t = e.target as Node;
      if (panneauRef.current?.contains(t) || boutonRef.current?.contains(t) || voileRef.current?.contains(t)) return;
      fermer();
    };
    const touche = (e: globalThis.KeyboardEvent) => { if (e.key === "Escape") { e.preventDefault(); fermer(true); } };
    const defile = (e: Event) => { if (!panneauRef.current?.contains(e.target as Node)) placer(); };
    document.addEventListener("pointerdown", dehors);
    document.addEventListener("keydown", touche);
    if (!feuille) {
      window.addEventListener("scroll", defile, true);
      window.addEventListener("resize", placer);
    }
    return () => {
      document.removeEventListener("pointerdown", dehors);
      document.removeEventListener("keydown", touche);
      window.removeEventListener("scroll", defile, true);
      window.removeEventListener("resize", placer);
    };
  }, [ouvert, feuille, fermer, placer]);

  // ↑/↓ (et Début/Fin) d'un choix à l'autre.
  const clavier = (e: KeyboardEvent<HTMLDivElement>) => {
    if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(e.key)) return;
    const choix = [...(panneauRef.current?.querySelectorAll<HTMLElement>("[data-option]") ?? [])];
    if (!choix.length) return;
    e.preventDefault();
    const i = choix.indexOf(document.activeElement as HTMLElement);
    const n = e.key === "Home" ? 0 : e.key === "End" ? choix.length - 1
      : e.key === "ArrowDown" ? (i + 1) % choix.length : (i - 1 + choix.length) % choix.length;
    choix[n].focus();
  };

  // Le focus qui QUITTE le menu au clavier (Tab) le ferme. `relatedTarget` nul = un clic
  // sur une zone non focalisable du menu (Safari ne focalise pas les boutons) : on reste.
  const sortie = (e: FocusEvent<HTMLDivElement>) => {
    const vers = e.relatedTarget as Node | null;
    if (vers && !panneauRef.current?.contains(vers) && !boutonRef.current?.contains(vers)) fermer();
  };

  const panneau = ouvert && typeof document !== "undefined" ? createPortal(
    feuille ? (
      <>
        <div ref={voileRef} aria-hidden onClick={() => fermer(true)} className="fixed inset-0 z-[90] bg-zinc-950/40" />
        {/* Modale (voile dessous) : le bouton retour d'Android la ferme d'abord (`src/lib/natif/retour.ts`). */}
        <div ref={panneauRef} id={id} role="dialog" aria-modal="true" aria-label={titre ?? libelle} onKeyDown={clavier} onBlur={sortie}
          className="fixed inset-x-0 bottom-0 z-[90] max-h-[80vh] overflow-y-auto overscroll-contain rounded-t-3xl bg-white px-3 pb-[calc(1rem+env(safe-area-inset-bottom))] pt-2 shadow-2xl">
          <div className="mx-auto mb-2 h-1 w-10 rounded-full bg-zinc-200" aria-hidden />
          <div className="mb-1 flex items-center justify-between pl-3">
            <p className="text-base font-semibold text-zinc-900">{titre ?? libelle}</p>
            <button type="button" onClick={() => fermer(true)} aria-label={libelleFermer}
              className="flex h-11 w-11 items-center justify-center rounded-full text-zinc-500 hover:bg-zinc-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500">
              <X className="h-5 w-5" />
            </button>
          </div>
          {contenu(() => fermer(true))}
        </div>
      </>
    ) : (
      <div ref={panneauRef} id={id} role="dialog" aria-label={titre ?? libelle} onKeyDown={clavier} onBlur={sortie}
        style={{ top: pos?.top ?? 0, left: pos?.left ?? 0, visibility: pos ? "visible" : "hidden" }}
        className="fixed z-[90] max-h-[min(26rem,70vh)] w-72 overflow-y-auto overscroll-contain rounded-2xl border border-zinc-200 bg-white p-1.5 shadow-xl">
        {contenu(() => fermer(true))}
      </div>
    ),
    document.body,
  ) : null;

  return (
    <>
      <button ref={boutonRef} type="button" onClick={basculer} aria-label={texte === libelle ? libelle : `${libelle}, ${texte}`}
        aria-haspopup="dialog" aria-expanded={ouvert} aria-controls={ouvert ? id : undefined}
        className={classe ?? `${PASTILLE} ${actif ? PASTILLE_ACTIVE : PASTILLE_INACTIVE}`}>
        {Icone && <Icone className={`h-4 w-4 flex-shrink-0 ${actif ? "" : "text-zinc-500"}`} aria-hidden />}
        <span className="min-w-0 truncate">{texte}</span>
        <ChevronDown className={`h-4 w-4 flex-shrink-0 opacity-60 transition-transform ${ouvert ? "rotate-180" : ""}`} aria-hidden />
      </button>
      {panneau}
    </>
  );
}

/** Un choix du menu : une ligne de 44 px, cochée quand c'est la valeur en cours. */
export function OptionMenu({ choisi, onClick, detail, children }: { choisi: boolean; onClick: () => void; detail?: string; children: ReactNode }) {
  return (
    <button type="button" data-option aria-pressed={choisi} onClick={onClick}
      className={`flex min-h-11 w-full items-center gap-3 rounded-xl px-3 py-2 text-left text-[15px] transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-emerald-500 sm:text-sm ${
        choisi ? "bg-emerald-50 font-semibold text-emerald-800" : "text-zinc-700 hover:bg-zinc-50"}`}>
      <span className="min-w-0 flex-1">
        <span className="block truncate">{children}</span>
        {detail && <span className="block text-xs font-normal text-zinc-500">{detail}</span>}
      </span>
      {choisi && <Check className="h-4 w-4 flex-shrink-0 text-emerald-600" aria-hidden />}
    </button>
  );
}

/** Une pastille qui s'allume et s'éteint (« Mes favoris »). */
export function PastilleBascule({ actif, onClick, icone: Icone, children, badge }: { actif: boolean; onClick: () => void; icone: LucideIcon; children: ReactNode; badge?: number }) {
  return (
    <button type="button" onClick={onClick} aria-pressed={actif}
      className={`${PASTILLE} ${actif ? "border-rose-600 bg-rose-600 text-white hover:bg-rose-700" : PASTILLE_INACTIVE}`}>
      <Icone className={`h-4 w-4 flex-shrink-0 ${actif ? "" : "text-rose-500"}`} fill={actif ? "currentColor" : "none"} aria-hidden />
      <span className="min-w-0 truncate">{children}</span>
      {badge != null && badge > 0 && (
        <span className={`rounded-full px-1.5 text-[11px] font-semibold tabular-nums ${actif ? "bg-white/20 text-white" : "bg-zinc-100 text-zinc-600"}`}>{badge}</span>
      )}
    </button>
  );
}
