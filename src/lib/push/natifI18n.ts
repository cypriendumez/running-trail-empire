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
  fr: { avant: "Pour recevoir les alertes du coach (avec un abonnement : plan prêt ; en Premium, séance du jour changée et charge qui monte trop vite), allume aussi ", interrupteur: "« Conseils du coach IA »", apres: " dans ton profil, rubrique Notifications." },
  en: { avant: "To get the coach’s alerts (with a subscription: plan ready; with Premium, today’s session changed and load rising too fast), also turn on ", interrupteur: "“AI coach tips”", apres: " in your profile, under Notifications." },
  de: { avant: "Für die Meldungen des Coachs (mit einem Abo: Plan bereit; mit Premium: heutige Einheit geändert, Belastung steigt zu schnell) schalte auch ", interrupteur: "„Tipps des KI-Coachs“", apres: " in deinem Profil ein, Bereich Benachrichtigungen." },
  es: { avant: "Para recibir los avisos del entrenador (con una suscripción: plan listo; con Premium, sesión de hoy cambiada y carga que sube demasiado rápido), activa también ", interrupteur: "«Consejos del entrenador IA»", apres: " en tu perfil, sección Notificaciones." },
  pt: { avant: "Para receberes os alertas do treinador (com uma subscrição: plano pronto; com Premium, treino de hoje alterado e carga a subir depressa demais), ativa também ", interrupteur: "«Conselhos do treinador IA»", apres: " no teu perfil, secção Notificações." },
};

/** La carte « Notifications » des réglages, dans l'appli : celle du site parlait de navigateur, d'onglet
 *  et d'alertes de message qu'aucun envoi ne produit (22/12/2026, audit App Store). */
export const PUSH_NATIF_TEXTES: Record<Lang, { titre: string; desc: string; actives: string }> = {
  fr: { titre: "Notifications", desc: "Avec un abonnement, une alerte du coach sur ton téléphone quand ton plan est prêt.", actives: "Ton téléphone affichera les alertes du coach." },
  en: { titre: "Notifications", desc: "With a subscription, an alert from the coach on your phone when your plan is ready.", actives: "Your phone will show the coach’s alerts." },
  de: { titre: "Mitteilungen", desc: "Mit einem Abo: eine Meldung des Coachs auf deinem Telefon, wenn dein Plan bereit ist.", actives: "Dein Telefon zeigt die Meldungen des Coachs an." },
  es: { titre: "Notificaciones", desc: "Con una suscripción, un aviso del entrenador en tu teléfono cuando tu plan está listo.", actives: "Tu teléfono mostrará los avisos del entrenador." },
  pt: { titre: "Notificações", desc: "Com uma subscrição, um alerta do treinador no teu telemóvel quando o teu plano está pronto.", actives: "O teu telemóvel mostrará os alertas do treinador." },
};
