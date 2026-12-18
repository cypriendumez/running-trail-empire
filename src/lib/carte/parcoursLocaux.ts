/**
 * LES PARCOURS GARDÉS DANS CE NAVIGATEUR, PAR COMPTE (audit App Store / vie privée, 17/12/2026).
 *
 * Quand l'enregistrement en ligne d'un parcours échoue, il est gardé dans `localStorage`
 * (« Enregistré dans CE navigateur seulement », `TrailBuilder`). La clé était `trail_routes`,
 * commune à TOUS les comptes : la personne suivante sur le même appareil voyait les parcours
 * (donc souvent les départs de chez soi) de la précédente, et la suppression du compte les
 * laissait sur le téléphone.
 *
 * Désormais : une clé PAR COMPTE (`trail_routes:<identifiant>`). L'ancienne clé commune est
 * SUPPRIMÉE au premier chargement, SANS ÊTRE LUE (seconde relecture du 17/12/2026) : rien ne dit à
 * qui elle appartient, et la verser dans le compte ouvert donnerait à une personne les parcours
 * (donc les départs de chez soi) d'une autre. Ce qui se perd : uniquement les copies de SECOURS,
 * écrites là quand l'enregistrement en ligne avait échoué ; un parcours enregistré en ligne vit
 * dans `user_routes` et ne passe jamais par ce stockage. La suppression du compte efface sa clé
 * (`deconnexion({ compteSupprime: true })`).
 */
export const ANCIENNE_CLE_PARCOURS = "trail_routes";
export const PREFIXE_PARCOURS = "trail_routes:";
const MAX_PARCOURS_LOCAUX = 20;

export const cleParcoursLocaux = (idCompte: string): string => `${PREFIXE_PARCOURS}${idCompte}`;

type Stockage = Pick<Storage, "getItem" | "setItem" | "removeItem">;
type AvecId = { id: string };

function lire<T>(stockage: Stockage, cle: string): T[] {
  try {
    const v = JSON.parse(stockage.getItem(cle) || "[]");
    return Array.isArray(v) ? (v as T[]) : [];
  } catch { return []; }
}

/** Les parcours locaux du compte. L'ancienne clé commune est retirée, jamais lue. */
export function lireParcoursLocaux<T extends AvecId>(idCompte: string, stockage: Stockage = localStorage): T[] {
  stockage.removeItem(ANCIENNE_CLE_PARCOURS);
  return lire<T>(stockage, cleParcoursLocaux(idCompte));
}

export function ecrireParcoursLocaux<T>(idCompte: string, parcours: T[], stockage: Stockage = localStorage): void {
  stockage.setItem(cleParcoursLocaux(idCompte), JSON.stringify(parcours.slice(0, MAX_PARCOURS_LOCAUX)));
}

/** Retire les parcours locaux d'un compte (et l'ancienne clé commune, s'il en reste). */
export function effacerParcoursLocaux(idCompte: string | null, stockage: Stockage = localStorage): void {
  if (idCompte) stockage.removeItem(cleParcoursLocaux(idCompte));
  stockage.removeItem(ANCIENNE_CLE_PARCOURS);
}
