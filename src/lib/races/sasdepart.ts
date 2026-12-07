/**
 * COURSES REPRISES DE SAS DEPART (accord écrit du 30/11/2026, licence CC BY 4.0).
 *
 * Conditions de l'accord (preuve hors dépôt, partenariats/accords/sasdepart-2026-11-30.md) :
 *   - chaque fiche porte la mention « Dates et inscriptions : Sas Depart, licence CC BY 4.0, relevé du
 *     JJ/MM/AAAA. Le site de l'organisateur fait foi », avec un lien vers la page de la course chez eux,
 *     sinon vers sa ligne dans leur calendrier ;
 *   - une date « estimée » chez eux reste estimée chez nous (`date_confirmee = false`, affichée « ≈ ») ;
 *   - ni leurs textes, ni leurs photos, ni leur logo.
 *
 * La table `races` n'a pas de colonne pour l'adresse de la source : elle vit dans `source_id`,
 * `sasdepart:<chemin sur sasdepart.fr>:<km>` (ex. `sasdepart:calendrier/vosges-88/#course-trail-ajolais:28`).
 */
const PREFIXE = "sasdepart:";

export const estSourceSasDepart = (sourceId: unknown): boolean =>
  typeof sourceId === "string" && sourceId.startsWith(PREFIXE);

/** L'adresse de la course chez Sas Depart, ou `null` si l'identifiant n'en vient pas ou est illisible. */
export function lienSasDepart(sourceId: unknown): string | null {
  if (!estSourceSasDepart(sourceId)) return null;
  const s = String(sourceId);
  const fin = s.lastIndexOf(":");
  if (fin <= PREFIXE.length) return null;
  const chemin = s.slice(PREFIXE.length, fin);
  // Un chemin relatif propre au site, jamais une adresse complète ni un protocole glissé dans la donnée.
  if (!/^[a-z0-9][a-z0-9\-/#]*$/i.test(chemin) || chemin.includes("//")) return null;
  return `https://sasdepart.fr/${chemin}`;
}

/** « 30/11/2026 » à partir de `source_date_maj` (AAAA-MM-JJ), `null` sinon : jamais une date inventée. */
export function dateReleve(v: unknown): string | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(v ?? ""));
  return m ? `${m[3]}/${m[2]}/${m[1]}` : null;
}
