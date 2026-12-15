import { arrondiPosition } from "@/lib/geo/arrondi";

/**
 * OÙ OUVRIR LA CARTE SANS ATTENDRE LE GPS (15/12/2026).
 *
 * Depuis le 06/12, si la localisation est déjà permise, la Carte demande la position du
 * moment et s'y rend — mais seulement APRÈS : la carte s'ouvrait d'abord sur la dernière
 * trace (Rouen), puis volait jusqu'à Lille une ou plusieurs secondes plus tard. On garde
 * donc sur l'appareil la dernière position LUE, et la carte s'ouvre directement là ; le
 * GPS, quand il répond, ne fait plus qu'ajuster.
 *
 * ⚠️ CE N'EST PAS UNE MESURE AFFICHÉE : elle ne sert qu'à CADRER la carte. Le point bleu
 * (« vous êtes ici ») ne s'y pose jamais — il attend une vraie lecture du GPS.
 *
 * ⚠️ ARRONDIE AU CENTIÈME DE DEGRÉ (≈ 1 km, `arrondiPosition`) AVANT D'ÊTRE ÉCRITE : assez
 * pour ouvrir la carte sur le bon quartier, pas assez pour désigner un domicile. Effacée à
 * la déconnexion (`lib/auth/deconnexion`), oubliée au bout de 30 jours (on a pu déménager).
 */
export const CLE_POSITION_CARTE = "pacevo_carte_position";
const VALIDITE_MS = 30 * 24 * 3600_000;

export type PositionCarte = { lat: number; lon: number };

const valide = (lat: unknown, lon: unknown): boolean =>
  typeof lat === "number" && typeof lon === "number" && Number.isFinite(lat) && Number.isFinite(lon)
  && Math.abs(lat) <= 90 && Math.abs(lon) <= 180 && !(lat === 0 && lon === 0);

/** Ce qui s'écrit : la position arrondie et sa date. `null` si la position est absurde. */
export function enregistrementPosition(lat: number, lon: number, maintenant = Date.now()): string | null {
  if (!valide(lat, lon)) return null;
  return JSON.stringify({ lat: arrondiPosition(lat), lon: arrondiPosition(lon), t: maintenant });
}

/** Relit ce qui a été écrit ; `null` si absent, illisible, hors bornes ou trop vieux. */
export function lirePositionEnregistree(brut: string | null, maintenant = Date.now()): PositionCarte | null {
  if (!brut) return null;
  try {
    const v = JSON.parse(brut) as { lat?: unknown; lon?: unknown; t?: unknown };
    if (!valide(v.lat, v.lon) || typeof v.t !== "number" || !Number.isFinite(v.t)) return null;
    if (maintenant - v.t > VALIDITE_MS || v.t > maintenant + 60_000) return null;
    return { lat: v.lat as number, lon: v.lon as number };
  } catch {
    return null;
  }
}

/** Lecture sur l'appareil (navigation privée, stockage refusé : `null`, sans bruit). */
export function dernierePositionCarte(): PositionCarte | null {
  try { return lirePositionEnregistree(localStorage.getItem(CLE_POSITION_CARTE)); } catch { return null; }
}

/** Écriture sur l'appareil, arrondie. */
export function noterPositionCarte(lat: number, lon: number): void {
  const v = enregistrementPosition(lat, lon);
  if (!v) return;
  try { localStorage.setItem(CLE_POSITION_CARTE, v); } catch { /* stockage refusé : la carte s'ouvrira sur l'historique */ }
}
