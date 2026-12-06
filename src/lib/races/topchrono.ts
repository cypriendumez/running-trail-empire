/**
 * COURSES REPRISES DE TOP CHRONO (accord écrit de Gianni Esparon, Top Chrono, le 06/12/2026).
 *
 * Conditions acceptées (preuve hors dépôt, partenariats/accords/topchrono-2026-12-06.md) :
 *   - seules les informations factuelles : nom, date, lieu, distance, dénivelé ;
 *   - chaque course porte la mention « Source : Top Chrono » et renvoie vers sa page chez eux,
 *     qui est aussi leur page d'inscription ;
 *   - ni leurs textes, ni leurs photos, ni leurs tarifs ; correction ou retrait sur simple courriel.
 *
 * L'adresse de la course chez Top Chrono vit dans `source_id` :
 * `topchrono:<identifiant de la page /evenements/>:<km>` (ex. `topchrono:les-foulees-du-verval-2026:10`).
 */
const PREFIXE = "topchrono:";

export const estSourceTopChrono = (sourceId: unknown): boolean =>
  typeof sourceId === "string" && sourceId.startsWith(PREFIXE);

/** Un identifiant de page Top Chrono : minuscules, chiffres et tirets simples, rien d'autre. */
const IDENTIFIANT = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** L'adresse de la course chez Top Chrono, ou `null` si l'identifiant n'en vient pas ou est illisible. */
export function lienTopChrono(sourceId: unknown): string | null {
  if (!estSourceTopChrono(sourceId)) return null;
  const s = String(sourceId);
  const fin = s.lastIndexOf(":");
  if (fin <= PREFIXE.length) return null;
  const page = s.slice(PREFIXE.length, fin);
  // Jamais une adresse complète, un protocole ou un chemin glissé dans la donnée.
  if (page.length > 120 || !IDENTIFIANT.test(page)) return null;
  return `https://www.topchrono.run/evenements/${page}/`;
}
