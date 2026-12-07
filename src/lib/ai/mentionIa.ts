import { normLang, type Lang } from "@/lib/i18n/base";

/**
 * LA MENTION « RÉDIGÉ PAR IA » DES TEXTES QUE LES OUTILS DE L'ÉDITEUR ÉCRIVENT CHEZ UN COUREUR.
 *
 * Règlement (UE) 2024/1689, art. 50 ; audit juridique du 30/11/2026 ; décision de Cyprien sur
 * les outils admin qui font écrire Gemini : « Garde-le, étiquette IA ». Une analyse de séance
 * (`session_ai_analysis`) ou une séance proposée par le modèle puis publiée par l'éditeur
 * (`coach_session` avec `data.ia`) arrivent chez le coureur : elles portent la mention dans
 * SA langue, dans la donnée elle-même (`data.ia`, `data.mention`), et l'affichage la montre.
 *
 * Les écrans du coureur qui appellent eux-mêmes une route IA ont leur propre table
 * (`an.mention`, `mention` des composants) : mêmes mots.
 */
export const MENTION_IA: Record<Lang, string> = {
  fr: "Rédigé par IA (Gemini, de Google) à partir de tes données. Peut contenir des erreurs.",
  en: "Written by AI (Gemini, by Google) from your data. May contain mistakes.",
  de: "Von KI verfasst (Gemini von Google) auf Grundlage deiner Daten. Kann Fehler enthalten.",
  es: "Redactado por IA (Gemini, de Google) a partir de tus datos. Puede contener errores.",
  pt: "Redigido por IA (Gemini, da Google) a partir dos teus dados. Pode conter erros.",
};

/**
 * Une séance ou un plan PROPOSÉ par le modèle et PUBLIÉ par l'éditeur. « Publié », pas « relu » :
 * l'écran de séance de l'éditeur publie aussi automatiquement le plan proposé à son ouverture,
 * sans relecture séance par séance ; écrire « relu » serait faux dans ce cas.
 */
export const MENTION_PLAN_IA: Record<Lang, string> = {
  fr: "Séance proposée par IA (Gemini, de Google) et publiée par l'éditeur de Pacevo, hors du plan calculé automatiquement. Peut contenir des erreurs.",
  en: "Session suggested by AI (Gemini, by Google) and published by Pacevo's publisher, outside the automatically calculated plan. May contain mistakes.",
  de: "Von KI vorgeschlagene Einheit (Gemini von Google), vom Herausgeber von Pacevo veröffentlicht, außerhalb des automatisch berechneten Plans. Kann Fehler enthalten.",
  es: "Sesión propuesta por IA (Gemini, de Google) y publicada por el editor de Pacevo, fuera del plan calculado automáticamente. Puede contener errores.",
  pt: "Sessão proposta por IA (Gemini, da Google) e publicada pelo editor do Pacevo, fora do plano calculado automaticamente. Pode conter erros.",
};

/**
 * Une mise à jour du plan (panneau de notifications) qui REGROUPE des séances dont une partie
 * seulement a été proposée par le modèle : la mention dit « contient », sans prétendre que tout
 * le plan vient de l'IA (relecture du 30/11/2026).
 */
export const MENTION_PLAN_IA_PARTIEL: Record<Lang, string> = {
  fr: "Contient au moins une séance proposée par IA (Gemini, de Google) et publiée par l'éditeur de Pacevo. Peut contenir des erreurs.",
  en: "Includes at least one session suggested by AI (Gemini, by Google) and published by Pacevo's publisher. May contain mistakes.",
  de: "Enthält mindestens eine von KI vorgeschlagene Einheit (Gemini von Google), vom Herausgeber von Pacevo veröffentlicht. Kann Fehler enthalten.",
  es: "Incluye al menos una sesión propuesta por IA (Gemini, de Google) y publicada por el editor de Pacevo. Puede contener errores.",
  pt: "Inclui pelo menos uma sessão proposta por IA (Gemini, da Google) e publicada pelo editor do Pacevo. Pode conter erros.",
};
export const mentionPlanIaPartiel = (lang: string | null | undefined): string => MENTION_PLAN_IA_PARTIEL[normLang(lang)];

/**
 * Un plan rédigé par le modèle et ENVOYÉ par l'éditeur (e-mail, route `generate-plan`).
 * « Envoyé », et rien de plus : aucun écran n'impose sa lecture avant l'envoi (relecture du
 * 30/11/2026), la mention ne promet donc aucune vérification humaine.
 */
export const MENTION_PLAN_IA_ENVOYE: Record<Lang, string> = {
  fr: "Plan proposé par IA (Gemini, de Google), envoyé par l'éditeur de Pacevo. Peut contenir des erreurs.",
  en: "Plan suggested by AI (Gemini, by Google), sent by Pacevo's publisher. May contain mistakes.",
  de: "Von KI vorgeschlagener Plan (Gemini von Google), vom Herausgeber von Pacevo versendet. Kann Fehler enthalten.",
  es: "Plan propuesto por IA (Gemini, de Google), enviado por el editor de Pacevo. Puede contener errores.",
  pt: "Plano proposto por IA (Gemini, da Google), enviado pelo editor do Pacevo. Pode conter erros.",
};

export const mentionIa = (lang: string | null | undefined): string => MENTION_IA[normLang(lang)];
export const mentionPlanIa = (lang: string | null | undefined): string => MENTION_PLAN_IA[normLang(lang)];
export const mentionPlanIaEnvoye = (lang: string | null | undefined): string => MENTION_PLAN_IA_ENVOYE[normLang(lang)];
