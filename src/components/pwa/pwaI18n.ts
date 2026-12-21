/**
 * TEXTES DE L'EXPÉRIENCE « APPLICATION » (PWA) — installation, hors-ligne, notifications.
 *
 * Regroupés ici, dans les cinq langues publiées, sur le modèle de `authI18n.ts` : un
 * composant client lit `PWA_I18N[lang] ?? PWA_I18N.fr`. Aucune de ces chaînes ne doit
 * rester en anglais chez un coureur francophone — c'est le même principe que pour les
 * e-mails et les erreurs de connexion.
 */
export type PwaBloc = {
  // Installation (Android : bouton natif ; iPhone : geste manuel)
  installTitle: string;
  installBody: string;
  installBtn: string;
  later: string;
  close: string;
  iosTitle: string;
  iosBody: string;
  // Page hors-ligne
  offlineTitle: string;
  offlineBody: string;
  offlineRetry: string;
  /** Les pages gardées sur le téléphone. */
  /** Pendant l'essai, puis s'il échoue. */
  offlineTrying: string;
  offlineNoLuck: string;
  offlineStill: string;
  offlineRun: string;
  offlineHome: string;
  offlineCalendar: string;
  // Notifications push
  pushTitle: string;
  pushBody: string;
  pushEnable: string;
  pushEnabled: string;
  pushBlocked: string;
  pushInstallFirst: string;
};

export const PWA_I18N: Record<string, PwaBloc> = {
  fr: {
    installTitle: "Installe Pacevo",
    installBody: "Ton coach en un tap sur l'écran d'accueil, même hors-ligne.",
    installBtn: "Installer l'application",
    later: "Plus tard",
    close: "Fermer",
    iosTitle: "Ajoute Pacevo à ton écran d'accueil",
    iosBody: "Appuie sur Partager, puis « Sur l'écran d'accueil ».",
    offlineTitle: "Tu es hors-ligne",
    offlineBody: "Vérifie ta connexion. Ton plan et tes données reviennent dès que tu es reconnecté.",
    offlineRetry: "Réessayer",
    offlineStill: "Disponible sans réseau :",
    offlineRun: "Enregistrer une activité",
    offlineTrying: "Connexion…",
    offlineNoLuck: "Toujours pas de réseau. Pacevo se relance tout seul dès qu'il revient.",
    offlineHome: "Accueil",
    offlineCalendar: "Calendrier",
    pushTitle: "Reste prévenu",
    pushBody: "Reçois une alerte quand ta séance du jour est prête ou que ton plan change.",
    pushEnable: "Activer les notifications",
    pushEnabled: "Notifications activées",
    pushBlocked: "Notifications bloquées — autorise-les dans les réglages de ton navigateur.",
    pushInstallFirst: "Sur iPhone, ajoute d'abord Pacevo à ton écran d'accueil (Partager → « Sur l'écran d'accueil »), ouvre l'app installée, puis réessaie.",
  },
  en: {
    installTitle: "Install Pacevo",
    installBody: "Your coach one tap away on your home screen, even offline.",
    installBtn: "Install the app",
    later: "Later",
    close: "Close",
    iosTitle: "Add Pacevo to your home screen",
    iosBody: "Tap Share, then “Add to Home Screen”.",
    offlineTitle: "You're offline",
    offlineBody: "Check your connection. Your plan and data come back as soon as you're reconnected.",
    offlineRetry: "Try again",
    offlineStill: "Available offline:",
    offlineRun: "Record an activity",
    offlineTrying: "Connecting…",
    offlineNoLuck: "Still no network. Pacevo restarts by itself as soon as it's back.",
    offlineHome: "Home",
    offlineCalendar: "Calendar",
    pushTitle: "Stay in the loop",
    pushBody: "Get an alert when your session of the day is ready or your plan changes.",
    pushEnable: "Enable notifications",
    pushEnabled: "Notifications on",
    pushBlocked: "Notifications blocked — allow them in your browser settings.",
    pushInstallFirst: "On iPhone, first add Pacevo to your home screen (Share → “Add to Home Screen”), open the installed app, then try again.",
  },
  de: {
    installTitle: "Pacevo installieren",
    installBody: "Dein Coach mit einem Tipp auf dem Startbildschirm, auch offline.",
    installBtn: "App installieren",
    later: "Später",
    close: "Schließen",
    iosTitle: "Füge Pacevo zum Startbildschirm hinzu",
    iosBody: "Tippe auf Teilen und dann „Zum Home-Bildschirm“.",
    offlineTitle: "Du bist offline",
    offlineBody: "Prüfe deine Verbindung. Dein Plan und deine Daten sind zurück, sobald du wieder verbunden bist.",
    offlineRetry: "Erneut versuchen",
    offlineStill: "Ohne Netz verfügbar:",
    offlineRun: "Aktivität aufzeichnen",
    offlineTrying: "Verbinde…",
    offlineNoLuck: "Noch kein Netz. Pacevo startet von selbst, sobald es wieder da ist.",
    offlineHome: "Start",
    offlineCalendar: "Kalender",
    pushTitle: "Bleib informiert",
    pushBody: "Erhalte eine Meldung, wenn deine Einheit des Tages bereit ist oder sich dein Plan ändert.",
    pushEnable: "Benachrichtigungen aktivieren",
    pushEnabled: "Benachrichtigungen an",
    pushBlocked: "Benachrichtigungen blockiert — erlaube sie in den Browsereinstellungen.",
    pushInstallFirst: "Auf dem iPhone füge Pacevo zuerst zum Startbildschirm hinzu (Teilen → „Zum Home-Bildschirm“), öffne die installierte App und versuche es erneut.",
  },
  es: {
    installTitle: "Instala Pacevo",
    installBody: "Tu entrenador a un toque en la pantalla de inicio, incluso sin conexión.",
    installBtn: "Instalar la app",
    later: "Más tarde",
    close: "Cerrar",
    iosTitle: "Añade Pacevo a tu pantalla de inicio",
    iosBody: "Toca Compartir y luego “Añadir a pantalla de inicio”.",
    offlineTitle: "Estás sin conexión",
    offlineBody: "Revisa tu conexión. Tu plan y tus datos vuelven en cuanto te reconectes.",
    offlineRetry: "Reintentar",
    offlineStill: "Disponible sin conexión:",
    offlineRun: "Grabar una actividad",
    offlineTrying: "Conectando…",
    offlineNoLuck: "Sigue sin haber red. Pacevo se reinicia solo en cuanto vuelva.",
    offlineHome: "Inicio",
    offlineCalendar: "Calendario",
    pushTitle: "Mantente al día",
    pushBody: "Recibe un aviso cuando tu sesión del día esté lista o cambie tu plan.",
    pushEnable: "Activar notificaciones",
    pushEnabled: "Notificaciones activadas",
    pushBlocked: "Notificaciones bloqueadas — permítelas en los ajustes del navegador.",
    pushInstallFirst: "En iPhone, añade primero Pacevo a la pantalla de inicio (Compartir → “Añadir a pantalla de inicio”), abre la app instalada y vuelve a intentarlo.",
  },
  pt: {
    installTitle: "Instala o Pacevo",
    installBody: "O teu treinador a um toque no ecrã inicial, mesmo offline.",
    installBtn: "Instalar a aplicação",
    later: "Mais tarde",
    close: "Fechar",
    iosTitle: "Adiciona o Pacevo ao teu ecrã inicial",
    iosBody: "Toca em Partilhar e depois “Adicionar ao ecrã principal”.",
    offlineTitle: "Estás offline",
    offlineBody: "Verifica a tua ligação. O teu plano e os teus dados voltam assim que te reconectares.",
    offlineRetry: "Tentar de novo",
    offlineStill: "Disponível sem rede:",
    offlineRun: "Gravar uma atividade",
    offlineTrying: "A ligar…",
    offlineNoLuck: "Ainda sem rede. A Pacevo reinicia sozinha assim que a rede voltar.",
    offlineHome: "Início",
    offlineCalendar: "Calendário",
    pushTitle: "Fica a par",
    pushBody: "Recebe um alerta quando a tua sessão do dia estiver pronta ou o teu plano mudar.",
    pushEnable: "Ativar notificações",
    pushEnabled: "Notificações ativadas",
    pushBlocked: "Notificações bloqueadas — permite-as nas definições do navegador.",
    pushInstallFirst: "No iPhone, adiciona primeiro o Pacevo ao ecrã inicial (Partilhar → “Adicionar ao ecrã principal”), abre a app instalada e tenta de novo.",
  },
};
