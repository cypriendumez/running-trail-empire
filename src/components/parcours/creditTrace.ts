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

/** Le crédit écrit dans un GPX exporté : celui du parcours chargé, et, si le tracé a été changé dans le builder
 *  après son chargement, la mention qu'il ne s'agit plus de l'itinéraire tel que publié. */
export const creditExporte = (credit: string | undefined, modifie: boolean) =>
  credit ? (modifie ? `${credit} (modifié par l'utilisateur)` : credit) : undefined;
/** Le tracé a-t-il changé depuis son chargement ? Mêmes tronçons (mêmes clés, mêmes tableaux de points) = non :
 *  un point ajouté puis retiré par « Retour » rend le tracé chargé, et le crédit redevient celui d'origine. */
export const traceModifie = <T,>(actuels: Record<string, T>, charges: Record<string, T> | null) => {
  if (!charges) return true;
  const cles = Object.keys(actuels);
  return cles.length !== Object.keys(charges).length || cles.some((k) => actuels[k] !== charges[k]);
};
/** Un crédit de licence CC BY-ND 4.0 (Haute-Loire) : la copie enregistrée dans « mes parcours » ne le garderait pas. */
export const creditCcByNd = (credit: string | undefined) => !!credit && credit.includes(" — CC BY-ND 4.0");

/** La licence du Département de la Haute-Loire, affichée à l'écran avec son lien (promesse du mail du 03/12/2026 :
 *  « à l'écran comme dans les fichiers GPX »). */
export const LICENCE_CC_BY_ND = "CC BY-ND 4.0";
export const LIEN_CC_BY_ND = "https://creativecommons.org/licenses/by-nd/4.0/deed.fr";

/**
 * Mention COURTE d'une fiche sous CC BY-ND 4.0 (Haute-Loire), pour une ligne de liste : l'origine (début de la
 * source, avant la virgule), le propriétaire et la licence (texte seul : la ligne est dans un bouton, où un lien
 * n'a pas sa place ; la fiche détaillée porte le lien). `undefined` pour toute autre licence.
 */
export const mentionCourte = (p: { licence?: string; source?: string; proprietaire?: string }) =>
  p.licence === "CC BY-ND 4.0" && p.source
    ? [p.source.split(",")[0].trim(), p.proprietaire, LICENCE_CC_BY_ND].filter(Boolean).join(" · ")
    : undefined;
