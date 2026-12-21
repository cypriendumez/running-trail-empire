import type { Sport } from "@/lib/intervals/sport";
import { VITESSE_MAX_MPS, VITESSE_MOYENNE_MAX_KMH } from "./gps";

/**
 * LES SPORTS QU'ON PEUT ENREGISTRER AU TÉLÉPHONE (Cyprien, 21/12/2026 : « course à pied, vélo, trail… »).
 *
 * Module PUR, partagé par l'écran « Enregistrer » et la route `/api/workouts/log`.
 *
 * ⚠️ `sport` ET `type` SONT CEUX DES IMPORTS DE MONTRE (`lib/intervals/sport`) : c'est ce qui tient une
 * sortie à vélo hors du volume de course, des records et de la VMA. Le trail reste de la COURSE
 * (`sport: "run"`), reconnu à son `type`.
 */
export const SPORTS_ENREGISTRES = ["course", "trail", "velo", "marche", "rando"] as const;
export type SportEnregistre = (typeof SPORTS_ENREGISTRES)[number];

export type ProfilSport = {
  /** `workouts.sport`. */
  sport: Sport;
  /** `workouts.type`. */
  type: string;
  /** Au-delà, un point est un saut GPS ou un véhicule (m/s). */
  pointeMps: number;
  /** Au-delà, la moyenne n'est pas celle de ce sport (km/h). */
  moyenneMaxKmh: number;
  /** L'écran parle en km/h, pas en minutes au kilomètre. */
  enKmh: boolean;
  /** Le coach a-t-il une allure, une distance ou une zone à y proposer ? Sinon : on part, on mesure. */
  objectif: boolean;
  /** Une annonce vocale tous les combien de kilomètres. */
  voixKm: number;
};

const APIED = { pointeMps: VITESSE_MAX_MPS, moyenneMaxKmh: VITESSE_MOYENNE_MAX_KMH, enKmh: false, voixKm: 1 };
export const PROFILS_SPORT: Record<SportEnregistre, ProfilSport> = {
  course: { ...APIED, sport: "run", type: "easy", objectif: true },
  trail: { ...APIED, sport: "run", type: "trail", objectif: true },
  // 90 km/h en descente ; 60 km/h de moyenne, au-delà du record de l'heure.
  velo: { sport: "bike", type: "easy", pointeMps: 25, moyenneMaxKmh: 60, enKmh: true, objectif: false, voixKm: 5 },
  marche: { ...APIED, sport: "walk", type: "recovery", objectif: false },
  rando: { ...APIED, sport: "hike", type: "trail", objectif: false },
};

/** Une valeur reçue ou relue du téléphone. Inconnue ou absente : la course, comme avant ce choix. */
export const sportEnregistre = (v: unknown): SportEnregistre =>
  (SPORTS_ENREGISTRES as readonly unknown[]).includes(v) ? (v as SportEnregistre) : "course";

/** Le dernier sport choisi, gardé sur le téléphone. */
export const CLE_SPORT = "pacevo_sport";
