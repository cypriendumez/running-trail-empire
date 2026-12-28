import type { Lang } from "@/lib/i18n/translations";

export type TextesEtat = { titre: string; courbe: string; vide: string; tropTot: string; estimee: string };

/** Carte « État d'entraînement » du profil. Les noms d'état viennent de `tap.status.*` (dictionnaire commun). */
export const ETAT_T: Record<Lang, TextesEtat> = {
  fr: { titre: "État d'entraînement", courbe: "Fraîcheur sur 6 semaines", vide: "Pas de séance récente pour le calculer.", tropTot: "Disponible après six semaines de séances.", estimee: "Charge en partie estimée" },
  en: { titre: "Training status", courbe: "Freshness over 6 weeks", vide: "No recent session to work it out.", tropTot: "Available after six weeks of sessions.", estimee: "Load partly estimated" },
  de: { titre: "Trainingszustand", courbe: "Frische über 6 Wochen", vide: "Keine aktuelle Einheit für die Berechnung.", tropTot: "Verfügbar nach sechs Wochen mit Einheiten.", estimee: "Belastung teilweise geschätzt" },
  es: { titre: "Estado de entrenamiento", courbe: "Frescura en 6 semanas", vide: "No hay sesiones recientes para calcularlo.", tropTot: "Disponible tras seis semanas de sesiones.", estimee: "Carga estimada en parte" },
  pt: { titre: "Estado de treino", courbe: "Frescura em 6 semanas", vide: "Não há treinos recentes para o calcular.", tropTot: "Disponível após seis semanas de treinos.", estimee: "Carga em parte estimada" },
};
