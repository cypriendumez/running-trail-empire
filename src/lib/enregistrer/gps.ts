/**
 * LA DISTANCE D'UNE COURSE ENREGISTRÉE AU TÉLÉPHONE — ce qui décide qu'un point GPS compte
 * (16/12/2026, crash-tests de l'écran « Enregistrer »).
 *
 * Module PUR (pas de DOM ni de réseau) : importé par `GhostRunner` (navigateur) et par la route
 * `/api/workouts/log` (serveur), éprouvé par `tests/enregistrer-gps.crash.test.ts`.
 *
 * ⚠️ TROIS DÉFAUTS DE L'ANCIEN FILTRE (`d >= 2 && d < 80`, ancre déplacée à CHAQUE point) :
 *  · LA MARCHE NE COMPTAIT RIEN. Sur le web, `watchPosition` livre ~1 point par seconde : à
 *    1,4 m/s, chaque pas faisait 1,4 m, sous le seuil de 2 m, et l'ancre avançait quand même.
 *    Un débutant en marche-course perdait toutes ses marches (et un marcheur toute sa sortie) ;
 *  · UN TROU DE SIGNAL EFFAÇAIT LA DISTANCE. Écran verrouillé, tunnel, sous-bois : le point
 *    suivant tombait à plus de 80 m, il était jeté ET devenait l'ancre. 2 min sans signal à
 *    12 km/h = 400 m perdus pour toujours ;
 *  · UN SAUT ABSURDE PASSAIT. 79 m en 1 s (285 km/h) était compté.
 *  Le critère est désormais la VITESSE impliquée (distance / temps depuis le dernier point
 *  retenu), pas une distance fixe ; et l'ancre ne bouge que sur un point retenu.
 */

/** Au-delà, ce n'est pas un coureur (record du 100 m ≈ 12,4 m/s en pointe) : un saut GPS ou un véhicule. */
export const VITESSE_MAX_MPS = 12;
/** Un point moins précis que ça (rayon en mètres) est ignoré. */
export const PRECISION_MAX_M = 40;
/** Sans point depuis ce délai, en pleine course, le signal est dit PERDU à l'écran. */
export const SIGNAL_PERDU_MS = 20_000;
/** Après autant de sauts d'affilée, la nouvelle position devient l'ancre (sans compter le trajet). */
export const SAUTS_AVANT_REANCRAGE = 3;
/** Points de tracé gardés au plus en base : au-delà, on SOUS-ÉCHANTILLONNE (jamais on ne coupe). */
export const POINTS_TRACE_MAX = 500;

export type PointGps = { lat: number; lng: number; accuracy: number | null; speed?: number | null; time: number };
export type EtatGps = { ancre: { lat: number; lng: number; t: number } | null; sauts: number };
export type Pas = {
  etat: EtatGps;
  /** Mètres à ajouter à la distance (0 si le point ne compte pas). */
  metres: number;
  /** Vitesse retenue (m/s) quand le point compte. */
  vitesse: number | null;
  motif: "compte" | "premier" | "imprecis" | "derive" | "saut" | "reancre" | "horloge";
};

export const ETAT_INITIAL: EtatGps = { ancre: null, sauts: 0 };

/** Distance réelle entre deux points (mètres), formule de Haversine. */
export function haversineM(aLat: number, aLng: number, bLat: number, bLng: number): number {
  const R = 6371000, toR = Math.PI / 180;
  const dLat = (bLat - aLat) * toR, dLng = (bLng - aLng) * toR;
  const x = Math.sin(dLat / 2) ** 2 + Math.cos(aLat * toR) * Math.cos(bLat * toR) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(x));
}

/**
 * Le déplacement minimal pour compter : le bruit d'un GPS immobile est de l'ordre de sa
 * précision annoncée. 4 m au moins, la précision au-delà, plafonnée à 20 m. Comme l'ancre ne
 * bouge pas sous ce seuil, un marcheur finit toujours par le franchir : rien n'est perdu, la
 * distance est seulement comptée par paliers.
 */
export function seuilMouvement(accuracy: number | null | undefined): number {
  const a = typeof accuracy === "number" && Number.isFinite(accuracy) && accuracy > 0 ? accuracy : 10;
  return Math.max(4, Math.min(a, 20));
}

/** `pointeMps` : la vitesse de pointe du sport (`sports.ts`) ; à défaut, celle d'un coureur.
 * Un nouveau point : compte-t-il, et de combien ? L'état rendu remplace l'ancien. */
export function avancerGps(etat: EtatGps, p: PointGps, pointeMps = VITESSE_MAX_MPS): Pas {
  if (!Number.isFinite(p.lat) || !Number.isFinite(p.lng) || !Number.isFinite(p.time)) return { etat, metres: 0, vitesse: null, motif: "imprecis" };
  if (p.accuracy != null && p.accuracy > PRECISION_MAX_M) return { etat, metres: 0, vitesse: null, motif: "imprecis" };
  const ici = { lat: p.lat, lng: p.lng, t: p.time };
  const a = etat.ancre;
  if (!a) return { etat: { ancre: ici, sauts: 0 }, metres: 0, vitesse: null, motif: "premier" };
  const dt = (p.time - a.t) / 1000;
  // Un point plus ancien que l'ancre (horloge qui recule, point livré en retard) ne compte pas.
  if (!(dt > 0)) return { etat, metres: 0, vitesse: null, motif: "horloge" };
  const d = haversineM(a.lat, a.lng, p.lat, p.lng);
  // Immobile ou presque : l'ANCRE RESTE. Les petits pas s'additionnent jusqu'au seuil.
  if (d < seuilMouvement(p.accuracy)) return { etat, metres: 0, vitesse: null, motif: "derive" };
  if (d / dt > pointeMps) {
    const sauts = etat.sauts + 1;
    // Un saut isolé est jeté, l'ancre reste sur le dernier bon point. Trois d'affilée : la
    // position a vraiment changé (signal retrouvé loin, véhicule) ; on repart de là SANS compter.
    if (sauts >= SAUTS_AVANT_REANCRAGE) return { etat: { ancre: ici, sauts: 0 }, metres: 0, vitesse: null, motif: "reancre" };
    return { etat: { ancre: a, sauts }, metres: 0, vitesse: null, motif: "saut" };
  }
  const instant = typeof p.speed === "number" && Number.isFinite(p.speed) && p.speed > 0.5 && p.speed <= pointeMps ? p.speed : null;
  return { etat: { ancre: ici, sauts: 0 }, metres: d, vitesse: instant ?? d / dt, motif: "compte" };
}

/** Pourquoi le GPS ne livre rien : le coureur doit lire la VRAIE raison. */
export type ErreurGps = "refus" | "indisponible" | "delai";

/**
 * Classe une erreur de géolocalisation. Navigateur : `GeolocationPositionError.code` (1 refus,
 * 2 position indisponible, 3 délai). Module natif : `code` texte (`NOT_AUTHORIZED`…). Une
 * absence d'API (`no_geolocation`) est une indisponibilité, pas un refus.
 */
export function classerErreurGps(e: unknown): ErreurGps {
  const o = (e && typeof e === "object" ? e : {}) as { code?: unknown; message?: unknown };
  const code = o.code ?? (typeof e === "string" ? e : undefined);
  if (code === 1 || code === "NOT_AUTHORIZED" || code === "PERMISSION_DENIED" || code === "refus") return "refus";
  if (code === 3 || code === "TIMEOUT" || code === "delai") return "delai";
  return "indisponible";
}

/** En pleine course, le signal est-il perdu (aucun point depuis `SIGNAL_PERDU_MS`) ? */
export function signalPerdu(dernierPointMs: number | null, maintenant: number): boolean {
  return dernierPointMs != null && Number.isFinite(dernierPointMs) && maintenant - dernierPointMs > SIGNAL_PERDU_MS;
}

/**
 * Ramène un tracé à `max` points au plus, RÉPARTIS sur toute la course, premier et dernier
 * compris. ⚠️ La route gardait `slice(0, 500)` : à un point par seconde, le tracé d'une heure
 * s'arrêtait au bout de huit minutes.
 */
export function echantillonnerTrace<T>(pts: T[], max = POINTS_TRACE_MAX): T[] {
  if (!Array.isArray(pts) || pts.length <= max) return Array.isArray(pts) ? pts : [];
  if (max < 2) return pts.slice(0, Math.max(0, max));
  const pas = (pts.length - 1) / (max - 1);
  const out: T[] = [];
  for (let i = 0; i < max; i++) out.push(pts[Math.round(i * pas)]);
  return out;
}

/** Vitesse moyenne au-delà de laquelle une « course » enregistrée n'en est pas une (36 km/h). */
export const VITESSE_MOYENNE_MAX_KMH = 36;
