/**
 * L'année que la carte du profil propose : en janvier, celle qui vient de finir (le bilan intéresse surtout
 * à ce moment-là, et l'année neuve est encore vide) ; le reste du temps, l'année en cours.
 * Module à part, sans dépendance : il est chargé par l'écran du profil.
 */
export function anneeDuBilan(aujourdhui: string): number {
  const annee = Number(aujourdhui.slice(0, 4));
  return aujourdhui.slice(5, 7) === "01" ? annee - 1 : annee;
}
