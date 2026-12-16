// ─────────────────────────────────────────────────────────────────────────────
//  LES CHIFFRES CLÉS D'UNE SÉANCE, dans les cinq langues (16/12/2026).
//
//  La page de séance traduisait tout (forme de course, meilleurs efforts, courbes)
//  SAUF la première rangée de chiffres, écrite en dur : « Temps », « Allure moyenne »,
//  « FC moyenne »… et « 10,52 km » avec une virgule forcée, même pour un anglophone.
// ─────────────────────────────────────────────────────────────────────────────
import type { Lang } from "@/lib/i18n/base";

export type ChiffresSeance = {
  distance: string; temps: string; vitesseMoy: string; allureMoy: string;
  denivele: string; fcMoy: string; cadenceMoy: string; puissanceMoy: string;
};

export const CHIFFRES_SEANCE: Record<Lang, ChiffresSeance> = {
  fr: { distance: "Distance", temps: "Temps", vitesseMoy: "Vitesse moyenne", allureMoy: "Allure moyenne", denivele: "Dénivelé +", fcMoy: "FC moyenne", cadenceMoy: "Cadence moy.", puissanceMoy: "Puissance moy." },
  en: { distance: "Distance", temps: "Time", vitesseMoy: "Avg speed", allureMoy: "Avg pace", denivele: "Elevation gain", fcMoy: "Avg HR", cadenceMoy: "Avg cadence", puissanceMoy: "Avg power" },
  de: { distance: "Distanz", temps: "Zeit", vitesseMoy: "Ø-Geschwindigkeit", allureMoy: "Ø-Pace", denivele: "Höhenmeter +", fcMoy: "Ø-Puls", cadenceMoy: "Ø-Kadenz", puissanceMoy: "Ø-Leistung" },
  es: { distance: "Distancia", temps: "Tiempo", vitesseMoy: "Velocidad media", allureMoy: "Ritmo medio", denivele: "Desnivel +", fcMoy: "FC media", cadenceMoy: "Cadencia media", puissanceMoy: "Potencia media" },
  pt: { distance: "Distância", temps: "Tempo", vitesseMoy: "Velocidade média", allureMoy: "Ritmo médio", denivele: "Desnível +", fcMoy: "FC média", cadenceMoy: "Cadência média", puissanceMoy: "Potência média" },
};
