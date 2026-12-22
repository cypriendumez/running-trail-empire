/**
 * LA GÉOMÉTRIE DU GRAPHIQUE D'UNE FICHE, séparée du dessin pour être testée (22/12/2026).
 * Dessiné sur 640 px puis réduit à la largeur d'un téléphone, il affichait ses dates à 5 px.
 */
export const LARGEUR_MAX = 640;
export const MARGES = { haut: 16, droite: 14, bas: 28, gauche: 40 };

/** Taille du dessin pour une largeur disponible : celle de l'écran, jusqu'à 640 px. */
export function tailleGraphe(largeurDispo: number): { L: number; H: number } {
  const L = Math.min(LARGEUR_MAX, largeurDispo);
  return { L, H: L < 480 ? 200 : 240 };
}

/** Les points dont la date s'écrit : le dernier toujours, les autres sans jamais se toucher. */
export function indicesDates(n: number, L: number): number[] {
  if (n <= 0) return [];
  const largeurUtile = L - MARGES.gauche - MARGES.droite;
  const places = L < 480 ? Math.max(2, Math.min(5, Math.floor(largeurUtile / 42))) : 7;
  const pas = Math.max(1, Math.ceil(n / places));
  return Array.from({ length: n }, (_, i) => i)
    .filter((i) => i === n - 1 || (i % pas === 0 && ((n - 1 - i) / n) * largeurUtile >= 36));
}
