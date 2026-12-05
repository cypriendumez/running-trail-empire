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
 * La seule notification envoyée (« plan prêt », `src/lib/notify/planReady.ts`) exige l'accord
 * `notif_coach`, éteint par défaut, que seul l'interrupteur du profil allume. Sans cette phrase,
 * l'appli affichait « Notifications activées » à quelqu'un qui n'en recevrait aucune (relecture
 * du 03/12/2026). Le nom de l'interrupteur est celui de `notif.coach` (ProfileSettings.tsx).
 */
export const PUSH_NATIF_CONDITION: Record<Lang, { avant: string; interrupteur: string; apres: string }> = {
  fr: { avant: "Pour recevoir l'alerte « plan prêt », allume aussi ", interrupteur: "« Conseils du coach IA »", apres: " dans ton profil, rubrique Notifications." },
  en: { avant: "To get the “plan ready” alert, also turn on ", interrupteur: "“AI coach tips”", apres: " in your profile, under Notifications." },
  de: { avant: "Für die Meldung „Plan bereit“ schalte auch ", interrupteur: "„Tipps des KI-Coachs“", apres: " in deinem Profil ein, Bereich Benachrichtigungen." },
  es: { avant: "Para recibir el aviso «plan listo», activa también ", interrupteur: "«Consejos del entrenador IA»", apres: " en tu perfil, sección Notificaciones." },
  pt: { avant: "Para receberes o alerta «plano pronto», ativa também ", interrupteur: "«Conselhos do treinador IA»", apres: " no teu perfil, secção Notificações." },
};
