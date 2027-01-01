import type { Lang } from "@/lib/i18n/translations";

export type TextesEtat = { titre: string; courbe: string; vide: string; tropTot: string; estimee: string };

/** Carte « État d'entraînement » du profil. `vide` et `tropTot` servent aussi sous « Charge et affûtage » : aucun pronom qui dépende du titre. Les noms d'état viennent de `tap.status.*` (dictionnaire commun). */
export const ETAT_T: Record<Lang, TextesEtat> = {
  fr: { titre: "État d'entraînement", courbe: "Fraîcheur sur 6 semaines", vide: "Pas assez de séances récentes.", tropTot: "Disponible après quelques semaines de séances.", estimee: "Charge en partie estimée" },
  en: { titre: "Training status", courbe: "Freshness over 6 weeks", vide: "Not enough recent sessions.", tropTot: "Available after a few weeks of sessions.", estimee: "Load partly estimated" },
  de: { titre: "Trainingszustand", courbe: "Frische über 6 Wochen", vide: "Zu wenige Einheiten in letzter Zeit.", tropTot: "Verfügbar nach einigen Wochen mit Einheiten.", estimee: "Belastung teilweise geschätzt" },
  es: { titre: "Estado de entrenamiento", courbe: "Frescura en 6 semanas", vide: "No hay suficientes sesiones recientes.", tropTot: "Disponible tras unas semanas de sesiones.", estimee: "Carga estimada en parte" },
  pt: { titre: "Estado de treino", courbe: "Frescura em 6 semanas", vide: "Não há treinos recentes suficientes.", tropTot: "Disponível após algumas semanas de treinos.", estimee: "Carga em parte estimada" },
};
