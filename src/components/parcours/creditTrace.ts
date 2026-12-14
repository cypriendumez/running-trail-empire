/** Le crédit d'un tracé qui ne vient PAS d'OSM (IGN, Métropole) ; `undefined` : celui d'OSM.
 *  CC BY-ND 4.0 (Département de la Haute-Loire) : la licence exige son lien et la mention exacte de la
 *  modification (le tracé est simplifié pour l'affichage, à moins de 5 m près : traitement validé par écrit par
 *  le Département le 07/12/2026 ; la licence, elle, date de l'accord du 03/12/2026) ; l'accord du 07/12/2026
 *  exige aussi le PROPRIÉTAIRE de l'itinéraire (l'intercommunalité), juste après l'origine. */
export const creditTrace = (p: { osm_type?: string; source?: string; licence?: string; proprietaire?: string }) =>
  p.osm_type && p.osm_type !== "relation" && p.osm_type !== "way" && p.source
    ? `Tracé : ${p.source}${p.proprietaire ? ` — propriété : ${p.proprietaire}` : ""}${p.licence ? ` — ${p.licence}` : ""}${p.licence === "CC BY-ND 4.0"
      ? " (https://creativecommons.org/licenses/by-nd/4.0/) ; tracé simplifié pour l'affichage (écart maximal inférieur à 5 m) ; distance : celle du Département"
      : ""}`
    : undefined;

/**
 * Mention COURTE d'une fiche sous CC BY-ND 4.0 (Haute-Loire), pour une ligne de liste : l'origine (début de la
 * source, avant la virgule) et le propriétaire. `undefined` pour toute autre licence (la fiche détaillée la cite).
 */
export const mentionCourte = (p: { licence?: string; source?: string; proprietaire?: string }) =>
  p.licence === "CC BY-ND 4.0" && p.source
    ? [p.source.split(",")[0].trim(), p.proprietaire].filter(Boolean).join(" · ")
    : undefined;
