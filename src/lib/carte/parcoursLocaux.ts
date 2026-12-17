/**
 * LES PARCOURS GARDÉS DANS CE NAVIGATEUR, PAR COMPTE (audit App Store / vie privée, 17/12/2026).
 *
 * Quand l'enregistrement en ligne d'un parcours échoue, il est gardé dans `localStorage`
 * (« Enregistré dans CE navigateur seulement », `TrailBuilder`). La clé était `trail_routes`,
 * commune à TOUS les comptes : la personne suivante sur le même appareil voyait les parcours
 * (donc souvent les départs de chez soi) de la précédente, et la suppression du compte les
 * laissait sur le téléphone.
 *
 * Désormais : une clé PAR COMPTE (`trail_routes:<identifiant>`). L'ancienne clé est versée
 * une fois dans le compte courant au premier chargement (migration douce : ce sont, en
 * pratique, les parcours de la personne qui utilise l'appareil), puis retirée. La suppression
 * du compte efface sa clé (`deconnexion({ compteSupprime: true })`).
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

/** Les parcours locaux du compte, après avoir versé l'ancienne clé commune (une seule fois). */
export function lireParcoursLocaux<T extends AvecId>(idCompte: string, stockage: Stockage = localStorage): T[] {
  const cle = cleParcoursLocaux(idCompte);
  const anciens = stockage.getItem(ANCIENNE_CLE_PARCOURS);
  if (anciens != null) {
    const vus = new Set<string>();
    const fusion = [...lire<T>(stockage, cle), ...lire<T>(stockage, ANCIENNE_CLE_PARCOURS)]
      .filter((r) => r && typeof r.id === "string" && !vus.has(r.id) && (vus.add(r.id), true))
      .slice(0, MAX_PARCOURS_LOCAUX);
    stockage.setItem(cle, JSON.stringify(fusion));
    stockage.removeItem(ANCIENNE_CLE_PARCOURS);
    return fusion;
  }
  return lire<T>(stockage, cle);
}

export function ecrireParcoursLocaux<T>(idCompte: string, parcours: T[], stockage: Stockage = localStorage): void {
  stockage.setItem(cleParcoursLocaux(idCompte), JSON.stringify(parcours.slice(0, MAX_PARCOURS_LOCAUX)));
}

/** Retire les parcours locaux d'un compte (et l'ancienne clé commune, s'il en reste). */
export function effacerParcoursLocaux(idCompte: string | null, stockage: Stockage = localStorage): void {
  if (idCompte) stockage.removeItem(cleParcoursLocaux(idCompte));
  stockage.removeItem(ANCIENNE_CLE_PARCOURS);
}
