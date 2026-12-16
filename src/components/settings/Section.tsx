import type { ReactNode, Ref } from "react";

/**
 * La forme commune des réglages (15/12/2026) : UN panneau par onglet, des sections séparées
 * par un filet, le titre à gauche et les commandes à droite sur grand écran. Avant, chaque
 * réglage était sa propre carte arrondie, empilée sous la précédente : sept cartes de même
 * poids, où l'œil ne trouvait pas où commencer.
 */
export function PanneauReglages({ children, danger = false }: { children: ReactNode; danger?: boolean }) {
  return (
    <div className={`divide-y overflow-hidden rounded-2xl border bg-white ${danger ? "divide-red-100 border-red-200" : "divide-zinc-100 border-zinc-200"}`}>
      {children}
    </div>
  );
}

export function SectionReglage({ titre, desc, children, id, sectionRef, className = "" }: {
  titre: string; desc?: string; children: ReactNode; id?: string; sectionRef?: Ref<HTMLElement>; className?: string;
}) {
  return (
    <section id={id} ref={sectionRef} className={`grid gap-4 px-5 py-5 sm:px-6 sm:py-6 lg:grid-cols-[minmax(0,15rem)_minmax(0,1fr)] lg:gap-8 ${className}`}>
      <div className="min-w-0">
        <h3 className="text-[15px] font-semibold text-zinc-900">{titre}</h3>
        {desc && <p className="mt-1 text-sm leading-relaxed text-zinc-500">{desc}</p>}
      </div>
      <div className="min-w-0">{children}</div>
    </section>
  );
}
