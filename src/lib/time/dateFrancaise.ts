// Hors de `app/sitemap.ts` : un fichier de route de métadonnées n'exporte que sa fonction par défaut.
const MOIS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
/** « 21 août 2026 » → la date (midi UTC), ou `null` si le texte n'a pas cette forme. */
export function dateFrancaise(texte: string): Date | null {
  const m = /^(\d{1,2})(?:er)? ([a-zéû]+) (\d{4})$/.exec(texte.trim());
  const mois = m ? MOIS.indexOf(m[2]) : -1;
  return m && mois >= 0 ? new Date(Date.UTC(Number(m[3]), mois, Number(m[1]), 12)) : null;
}
