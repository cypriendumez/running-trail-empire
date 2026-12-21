import type { Lang } from "@/lib/i18n/translations";

/**
 * Dans l'appli iPhone, des notifications refusées ne se rouvrent que dans les Réglages du
 * téléphone (iOS ne repose jamais la question) : le texte du navigateur (« réglages de ton
 * navigateur ») y serait faux.
 */
export const PUSH_NATIF_BLOQUE: Record<Lang, string> = {
  fr: "Réactive-les sur ton iPhone : Réglages → Notifications → Pacevo.",
  en: "Turn them back on on your iPhone: Settings → Notifications → Pacevo.",
  de: "Aktiviere sie auf deinem iPhone: Einstellungen → Mitteilungen → Pacevo.",
  es: "Vuelve a activarlas en tu iPhone: Ajustes → Notificaciones → Pacevo.",
  pt: "Reativa-as no teu iPhone: Definições → Notificações → Pacevo.",
};

/**
 * Les notifications du coach (« plan prêt », `src/lib/notify/planReady.ts` ; en Premium, `lib/coach/alertesCoach`) exigent l'accord
 * `notif_coach`, éteint par défaut, que seul l'interrupteur du profil allume. Sans cette phrase,
 * l'appli affichait « Notifications activées » à quelqu'un qui n'en recevrait aucune (relecture
 * du 03/12/2026). Le nom de l'interrupteur est celui de `notif.coach` (ProfileSettings.tsx).
 */
export const PUSH_NATIF_CONDITION: Record<Lang, { avant: string; interrupteur: string; apres: string }> = {
  fr: { avant: "Pour recevoir les alertes du coach (plan prêt ; en Premium, séance du jour changée et charge qui monte trop vite), allume aussi ", interrupteur: "« Conseils du coach IA »", apres: " dans ton profil, rubrique Notifications." },
  en: { avant: "To get the coach’s alerts (plan ready; with Premium, today’s session changed and load rising too fast), also turn on ", interrupteur: "“AI coach tips”", apres: " in your profile, under Notifications." },
  de: { avant: "Für die Meldungen des Coachs (Plan bereit; mit Premium: heutige Einheit geändert, Belastung steigt zu schnell) schalte auch ", interrupteur: "„Tipps des KI-Coachs“", apres: " in deinem Profil ein, Bereich Benachrichtigungen." },
  es: { avant: "Para recibir los avisos del entrenador (plan listo; con Premium, sesión de hoy cambiada y carga que sube demasiado rápido), activa también ", interrupteur: "«Consejos del entrenador IA»", apres: " en tu perfil, sección Notificaciones." },
  pt: { avant: "Para receberes os alertas do treinador (plano pronto; com Premium, treino de hoje alterado e carga a subir depressa demais), ativa também ", interrupteur: "«Conselhos do treinador IA»", apres: " no teu perfil, secção Notificações." },
};
