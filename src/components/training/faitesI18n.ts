import type { Lang } from "@/lib/i18n/translations";

export type TextesFaites = { titre: string; une: string; plusieurs: string; sansTitre: string; fait: string; panne: string; vide: string };

/** « Déjà fait » sous le calendrier : les séances enregistrées des dernières semaines. `{n}` = nombre de séances. */
export const FAITES_T: Record<Lang, TextesFaites> = {
  fr: { titre: "Déjà fait", une: "{n} séance", plusieurs: "{n} séances", sansTitre: "Séance", fait: "Fait", panne: "Tes séances passées n'ont pas pu être lues. Réessaie dans un moment.", vide: "Aucune séance enregistrée sur les 8 dernières semaines." },
  en: { titre: "Done", une: "{n} session", plusieurs: "{n} sessions", sansTitre: "Session", fait: "Done", panne: "Your past sessions could not be read. Try again in a moment.", vide: "No session recorded in the last 8 weeks." },
  de: { titre: "Erledigt", une: "{n} Einheit", plusieurs: "{n} Einheiten", sansTitre: "Einheit", fait: "Erledigt", panne: "Deine vergangenen Einheiten konnten nicht gelesen werden. Versuch es gleich noch einmal.", vide: "Keine Einheit in den letzten 8 Wochen aufgezeichnet." },
  es: { titre: "Hecho", une: "{n} sesión", plusieurs: "{n} sesiones", sansTitre: "Sesión", fait: "Hecho", panne: "No se han podido leer tus sesiones pasadas. Inténtalo de nuevo en un momento.", vide: "Ninguna sesión registrada en las últimas 8 semanas." },
  pt: { titre: "Feito", une: "{n} treino", plusieurs: "{n} treinos", sansTitre: "Treino", fait: "Feito", panne: "Não foi possível ler os teus treinos passados. Tenta de novo daqui a pouco.", vide: "Nenhum treino registado nas últimas 8 semanas." },
};
