/** LES DEUX CARNETS DE SANTÉ DU TÉLÉPHONE (01/01/2027) : Apple Santé (iPhone) et Health Connect (Android). Même
 *  lecture, mêmes règles ; seuls changent le préfixe, la source en base et l'appli à préférer entre deux copies. */
import { PREFIXE_APPLE_SANTE, PREFIXE_HEALTH_CONNECT } from "@/lib/intervals/workoutRow";

export type Origine = {
  prefixe: string; source: "apple_health" | "health_connect"; journal: string; marque: string; url: string;
  /** Écrite par la montre elle-même plutôt que recopiée : préférée entre deux copies de la même sortie. */
  deLaMontre: (appli: string) => boolean;
};

export const APPLE: Origine = {
  prefixe: PREFIXE_APPLE_SANTE, source: "apple_health", journal: "apple-sante", marque: "Apple Santé", url: "/api/apple-sante/seances",
  deLaMontre: (a) => a.startsWith("com.apple."),
};
export const HEALTH_CONNECT: Origine = {
  // Valeur « health_connect » de l'énumération : migration 069.
  prefixe: PREFIXE_HEALTH_CONNECT, source: "health_connect", journal: "health-connect", marque: "Health Connect", url: "/api/health-connect/seances",
  deLaMontre: (a) => a !== "" && !a.startsWith("com.strava"),
};
