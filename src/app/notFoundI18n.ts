// La page 404 était entièrement en français en dur (16/12/2026) : un coureur anglophone
// qui suivait un lien mort lisait « Page introuvable » et « Reprends ta course… ».
import type { Lang } from "@/lib/i18n/base";

export const INTROUVABLE_T: Record<Lang, { titre: string; texte: string; tableau: string; accueil: string }> = {
  fr: { titre: "Page introuvable", texte: "Cette page n'existe pas ou a été déplacée. Reprends ta course depuis le tableau de bord.", tableau: "Tableau de bord", accueil: "Accueil" },
  en: { titre: "Page not found", texte: "This page doesn't exist or has moved. Pick up your run from the dashboard.", tableau: "Dashboard", accueil: "Home" },
  de: { titre: "Seite nicht gefunden", texte: "Diese Seite existiert nicht oder wurde verschoben. Mach im Dashboard weiter.", tableau: "Übersicht", accueil: "Startseite" },
  es: { titre: "Página no encontrada", texte: "Esta página no existe o se ha movido. Retoma tu carrera desde el panel.", tableau: "Panel", accueil: "Inicio" },
  pt: { titre: "Página não encontrada", texte: "Esta página não existe ou foi movida. Retoma a tua corrida a partir do painel.", tableau: "Painel", accueil: "Início" },
};
