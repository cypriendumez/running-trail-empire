/**
 * En dessous, une gêne n'est pas enregistrée : chaque `pain_report` retire de la qualité au
 * plan (`qualityBudget`), et une gêne à 1/10 l'allégeait comme une douleur à 7. Seuil repris
 * de l'ancienne consultation (relecture du 09/11/2026).
 *
 * Module SANS dépendance serveur : l'écran Santé le lit (un `use client` embarque tout son
 * arbre d'imports, et `douleurDeclaree` tire le journal du serveur).
 */
export const SEUIL_DOULEUR_DECLAREE = 4;

/**
 * LA POITRINE N'EST PAS UNE DOULEUR MUSCULAIRE (audit santé du 30/11/2026) : à toute intensité, sa
 * déclaration est enregistrée et retire la course du plan jusqu'à l'avis d'un médecin
 * (lib/health/douleurPoitrine). Les zones du schéma corporel (`vue:emplacement`) concernées : la
 * poitrine vue de FACE — « dos:chest » est le haut du dos (« Haut du dos »), une douleur musculaire.
 */
export const ZONES_POITRINE = ["face:chest"] as const;

/** La zone déclarée (`vue:emplacement`) est-elle la poitrine ? */
export function estDouleurPoitrine(zoneKey: string | null | undefined): boolean {
  return typeof zoneKey === "string" && (ZONES_POITRINE as readonly string[]).includes(zoneKey);
}
