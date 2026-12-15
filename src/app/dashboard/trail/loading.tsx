import { preconnect } from "react-dom";
import { SqueletteCarte } from "@/components/trail/SqueletteCarte";

/**
 * L'attente de l'onglet Carte (15/12/2026). Le squelette générique du tableau de bord
 * (`dashboard/loading.tsx`) montre une grille de cartes : sur la page Carte, l'écran
 * passait de cette grille à une carte plein écran — un saut, et l'impression que rien
 * n'arrivait. Ici, l'attente a déjà la forme de la page : les deux onglets, puis la carte.
 */
export default function CarteLoading() {
  // Ce squelette part AVANT la page (qui attend la base) : la connexion à OpenFreeMap
  // s'ouvre donc dès le premier octet, pas après les lectures. Voir `page.tsx`.
  preconnect("https://tiles.openfreemap.org", { crossOrigin: "anonymous" });
  return (
    <div className="space-y-6" aria-hidden="true">
      <div className="space-y-3 sm:space-y-4">
        <div className="flex w-fit animate-pulse rounded-xl bg-zinc-100 p-1 dark:bg-zinc-800">
          <div className="h-9 w-28 rounded-lg bg-white dark:bg-zinc-700" />
          <div className="h-9 w-28" />
        </div>
        <SqueletteCarte />
      </div>
    </div>
  );
}
