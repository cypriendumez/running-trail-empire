// ── Raccourcis du filtre « Dates » de la liste des courses (29/11/2026). ─────────
//
// ⚠️ LE FILTRE EST UN « À PARTIR DU », PAS UNE PLAGE. La liste garde les courses dont la
// date est ≥ `dateFrom` (et les « date à venir »). Des raccourcis « Ce mois-ci » ou
// « 3 prochains mois » demanderaient une date de FIN que ce filtre n'a pas : ils auraient
// changé ce que la liste montre. Les raccourcis ne font donc que POSER une date de début
// — exactement la valeur que donnait le calendrier natif — et l'écran affiche laquelle.
//
// ⚠️ PAS DE `new Date()` ICI. « Aujourd'hui » arrive de l'appelant, calculé sur le fuseau
// de l'athlète (`jourCivil(new Date(), fuseau)`) : en UTC, entre minuit et 2 h à Paris,
// « dans 1 mois » serait parti de la veille.

/** Ajoute `n` mois à un jour « AAAA-MM-JJ », en ramenant au dernier jour du mois si besoin (31 janv. + 1 mois → 28 ou 29 févr.). */
export function ajouterMois(jour: string, n: number): string {
  const [a, m, j] = jour.split("-").map(Number);
  const cible = new Date(Date.UTC(a, m - 1 + n, 1));
  const dernier = new Date(Date.UTC(cible.getUTCFullYear(), cible.getUTCMonth() + 1, 0)).getUTCDate();
  cible.setUTCDate(Math.min(j, dernier));
  return cible.toISOString().slice(0, 10);
}

export type RaccourciDate = { cle: "dans1m" | "dans3m" | "dans6m" | "anProchain"; valeur: string };

/**
 * Les raccourcis proposés, du plus proche au plus lointain. Chacun ne fait que poser une
 * date de début. Triés sur leur date : en décembre, « l'an prochain » (1er janvier) tombe
 * AVANT « dans 1 mois ».
 */
export function raccourcisDate(aujourdhui: string): RaccourciDate[] {
  const annee = Number(aujourdhui.slice(0, 4));
  const liste: RaccourciDate[] = [
    { cle: "dans1m", valeur: ajouterMois(aujourdhui, 1) },
    { cle: "dans3m", valeur: ajouterMois(aujourdhui, 3) },
    { cle: "dans6m", valeur: ajouterMois(aujourdhui, 6) },
    { cle: "anProchain", valeur: `${annee + 1}-01-01` },
  ];
  return liste.sort((x, y) => x.valeur.localeCompare(y.valeur));
}
