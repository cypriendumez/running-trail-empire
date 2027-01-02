/**
 * LES TEXTES DE L'ACHAT INTÉGRÉ (appli des stores), dans les cinq langues — 05/11/2026.
 * Sortis de la page des formules le 02/12/2026 : une page Next ne peut rien exporter d'autre
 * que sa page, et `tests/appli-native.test.ts` doit pouvoir les relire.
 *
 * ⚠️ `note` EST PROPRE À CHAQUE STORE (02/12/2026). L'ancienne phrase unique (« Paiement et
 * résiliation par ton compte App Store ou Google Play ») avait deux défauts :
 *  · elle ne disait ni que l'abonnement se renouvelle seul, ni où l'on résilie, ce qu'Apple
 *    exige à l'écran d'achat d'un abonnement (règle 3.1.2) ;
 *  · elle nommait Google Play dans l'appli iPhone, ce qui vaut un refus (règle 2.3.10 : aucun
 *    nom d'une autre plateforme dans l'appli).
 * `resilier` (02/12/2026) suit la même règle : le profil disait « sur iPhone… ; sur Android… »
 * dans les deux applis. Le site garde cette phrase double (`resil.store`), l'appli n'affiche
 * que le chemin de son store. La dernière phrase couvre l'abonnement pris ailleurs (autre compte,
 * autre téléphone) sans nommer l'autre plateforme.
 * Le prix n'est PAS écrit ici : c'est la feuille d'achat du store qui le donne. Le moment du
 * paiement l'est depuis le 01/01/2027 : un coureur en essai lisait « il te reste 5 jours » puis
 * payait tout de suite. ⚠️ À retirer si une offre d'essai est un jour activée chez Apple ou Google.
 */
import type { Lang } from "@/lib/i18n/translations";

export type PlateformeStore = "ios" | "android";

/**
 * LA PAGE DES ABONNEMENTS DU STORE DU TÉLÉPHONE (03/12/2026). L'aide d'Apple recommande, là
 * où l'on supprime son compte, un lien direct vers la gestion des abonnements : supprimer le
 * compte n'arrête pas un abonnement pris par l'achat intégré (règle 5.1.1(v)). Dans l'appli,
 * un lien hors de pacevo.fr s'ouvre hors de la fenêtre (App Store, Play Store).
 */
export const GESTION_ABONNEMENTS: Record<PlateformeStore, string> = {
  ios: "https://apps.apple.com/account/subscriptions",
  android: "https://play.google.com/store/account/subscriptions",
};

export type TextesAchat = {
  indispo: string;
  erreur: string;
  merci: string;
  /** Le store a encaissé, le serveur n'a pas encore ouvert l'accès (01/01/2027, `attendreAcces`). `{email}` : `EDITEUR.email`. */
  activation: string;
  restaurer: string;
  restaure: string;
  note: Record<PlateformeStore, string>;
  /** Profil → Abonnement, pour un abonnement pris par l'achat intégré : où il se résilie. */
  resilier: Record<PlateformeStore, string>;
  /** Le lien vers `GESTION_ABONNEMENTS` : il ne nomme aucun store, il ouvre celui du téléphone. */
  gerer: string;
  /**
   * À la place du bouton d'achat, pour un compte déjà abonné hors de l'appli (03/12/2026,
   * règle 3.1.2(b)). Ne nomme ni le site ni un autre moyen de paiement (règle 3.1.1).
   */
  dejaAbonne: string;
  inconnu: string;
  /** « Restaurer mes achats » sans aucun droit actif rendu par le store (17/12/2026). */
  rien: string;
  /** En haut de la page des formules dans l'appli, à la place de l'en-tête du site. */
  retour: string;
  /** Le store n'a rendu aucun prix : on le dit, avec un bouton pour redemander. */
  prixIndispo: string;
  reessayer: string;
  /** Les prix du store se lisent pour un compte : un visiteur non connecté est invité à se connecter. */
  prixConnexion: string;
  seConnecter: string;
  /** Carte Gratuit, pour un compte connecté qui n'a ni essai ni abonnement en cours. */
  formuleActuelle: string;
};

export const ACHAT_NATIF: Record<Lang, TextesAchat> = {
  fr: {
    indispo: "L'abonnement n'est pas disponible dans l'appli pour le moment. Réessaie plus tard.",
    erreur: "L'achat n'a pas abouti. Aucun montant n'a été prélevé par Pacevo.",
    merci: "Merci ! Ton abonnement est actif.",
    activation: "Achat reçu. L'activation de ton abonnement prend plus de temps que prévu : n'achète pas une seconde fois, rouvre l'appli dans quelques minutes. Si rien ne change, écris à {email}.",
    restaurer: "Restaurer mes achats",
    restaure: "Achats restaurés.",
    note: {
      ios: "Paiement par ton compte Apple, au prix affiché au moment de l'achat. L'abonnement se renouvelle automatiquement, sauf résiliation au moins 24 heures avant l'échéance : Réglages → ton nom → Abonnements. Le paiement est débité dès la confirmation de l'achat : les jours d'essai offerts à l'inscription ne le repoussent pas.",
      android: "Paiement par ton compte Google Play, au prix affiché au moment de l'achat. L'abonnement se renouvelle automatiquement, sauf résiliation avant l'échéance : Play Store → ta photo → Paiements et abonnements → Abonnements. Le paiement est débité dès la confirmation de l'achat : les jours d'essai offerts à l'inscription ne le repoussent pas.",
    },
    resilier: {
      ios: "Abonnement pris dans cette application ? Il se résilie sur ton iPhone : Réglages → ton nom → Abonnements. S'il n'y figure pas, il a été pris avec un autre compte ou sur un autre appareil : c'est là qu'il se résilie.",
      android: "Abonnement pris dans cette application ? Il se résilie dans Play Store → ta photo → Paiements et abonnements → Abonnements. S'il n'y figure pas, il a été pris avec un autre compte ou sur un autre appareil : c'est là qu'il se résilie.",
    },
    gerer: "Gérer mes abonnements",
    dejaAbonne: "Ton compte a déjà un abonnement actif, pris en dehors de cette application. Il reste valable ici : rien à racheter.",
    inconnu: "Impossible de vérifier ton abonnement pour l'instant : aucun achat n'est lancé, réessaie dans un instant.",
    rien: "Aucun achat à restaurer : aucun abonnement Pacevo en cours n'a été trouvé pour le compte de paiement de cet appareil.",
    retour: "Retour au tableau de bord",
    prixIndispo: "Les prix ne se sont pas chargés. Vérifie ta connexion, puis réessaie.",
    reessayer: "Réessayer",
    prixConnexion: "Connecte-toi pour voir les prix de l'abonnement dans l'appli.",
    seConnecter: "Se connecter",
    formuleActuelle: "Ta formule actuelle",
  },
  en: {
    indispo: "The subscription isn't available in the app right now. Try again later.",
    erreur: "The purchase didn't go through. Pacevo charged nothing.",
    merci: "Thank you! Your subscription is active.",
    activation: "Purchase received. Activating your subscription is taking longer than expected: don't buy it again, reopen the app in a few minutes. If nothing changes, write to {email}.",
    restaurer: "Restore purchases",
    restaure: "Purchases restored.",
    note: {
      ios: "Payment through your Apple account, at the price shown at the time of purchase. The subscription renews automatically unless you cancel at least 24 hours before the renewal date: Settings → your name → Subscriptions. Payment is charged as soon as you confirm the purchase: the free trial days given at sign-up do not delay it.",
      android: "Payment through your Google Play account, at the price shown at the time of purchase. The subscription renews automatically unless you cancel before the renewal date: Play Store → your photo → Payments & subscriptions → Subscriptions. Payment is charged as soon as you confirm the purchase: the free trial days given at sign-up do not delay it.",
    },
    resilier: {
      ios: "Subscribed in this app? You cancel it on your iPhone: Settings → your name → Subscriptions. If it isn't listed there, it was taken with another account or on another device, and that is where you cancel it.",
      android: "Subscribed in this app? You cancel it in Play Store → your photo → Payments & subscriptions → Subscriptions. If it isn't listed there, it was taken with another account or on another device, and that is where you cancel it.",
    },
    gerer: "Manage my subscriptions",
    dejaAbonne: "Your account already has an active subscription, taken outside this app. It is valid here too: nothing to buy again.",
    inconnu: "Your subscription can't be checked right now: no purchase was started, try again in a moment.",
    rien: "No purchases to restore: no active Pacevo subscription was found for this device's payment account.",
    retour: "Back to dashboard",
    prixIndispo: "Prices didn't load. Check your connection, then try again.",
    reessayer: "Try again",
    prixConnexion: "Log in to see the subscription prices in the app.",
    seConnecter: "Log in",
    formuleActuelle: "Your current plan",
  },
  de: {
    indispo: "Das Abo ist in der App gerade nicht verfügbar. Versuch es später erneut.",
    erreur: "Der Kauf wurde nicht abgeschlossen. Pacevo hat nichts abgebucht.",
    merci: "Danke! Dein Abo ist aktiv.",
    activation: "Kauf eingegangen. Die Aktivierung deines Abos dauert länger als erwartet: Kaufe es nicht noch einmal, öffne die App in ein paar Minuten erneut. Wenn sich nichts ändert, schreib an {email}.",
    restaurer: "Käufe wiederherstellen",
    restaure: "Käufe wiederhergestellt.",
    note: {
      ios: "Zahlung über dein Apple-Konto, zum beim Kauf angezeigten Preis. Das Abo verlängert sich automatisch, sofern du nicht mindestens 24 Stunden vor Ablauf kündigst: Einstellungen → dein Name → Abonnements. Die Zahlung wird sofort bei der Kaufbestätigung abgebucht: Die Gratistage nach der Anmeldung verschieben sie nicht.",
      android: "Zahlung über dein Google-Play-Konto, zum beim Kauf angezeigten Preis. Das Abo verlängert sich automatisch, sofern du nicht vor Ablauf kündigst: Play Store → dein Profilbild → Zahlungen und Abos → Abos. Die Zahlung wird sofort bei der Kaufbestätigung abgebucht: Die Gratistage nach der Anmeldung verschieben sie nicht.",
    },
    resilier: {
      ios: "In dieser App abonniert? Du kündigst auf deinem iPhone: Einstellungen → dein Name → Abonnements. Steht das Abo dort nicht, wurde es mit einem anderen Konto oder auf einem anderen Gerät abgeschlossen: Dort kündigst du es.",
      android: "In dieser App abonniert? Du kündigst im Play Store → dein Profilbild → Zahlungen und Abos → Abos. Steht das Abo dort nicht, wurde es mit einem anderen Konto oder auf einem anderen Gerät abgeschlossen: Dort kündigst du es.",
    },
    gerer: "Meine Abos verwalten",
    dejaAbonne: "Dein Konto hat bereits ein aktives Abo, außerhalb dieser App abgeschlossen. Es gilt auch hier: Du musst nichts erneut kaufen.",
    inconnu: "Dein Abo kann gerade nicht geprüft werden: Es wurde kein Kauf gestartet, versuch es gleich noch einmal.",
    rien: "Keine Käufe zum Wiederherstellen: Für das Zahlungskonto dieses Geräts wurde kein aktives Pacevo-Abo gefunden.",
    retour: "Zurück zum Dashboard",
    prixIndispo: "Die Preise wurden nicht geladen. Prüfe deine Verbindung und versuch es erneut.",
    reessayer: "Erneut versuchen",
    prixConnexion: "Melde dich an, um die Abopreise in der App zu sehen.",
    seConnecter: "Anmelden",
    formuleActuelle: "Dein aktueller Tarif",
  },
  es: {
    indispo: "La suscripción no está disponible en la app por el momento. Inténtalo más tarde.",
    erreur: "La compra no se completó. Pacevo no ha cobrado nada.",
    merci: "¡Gracias! Tu suscripción está activa.",
    activation: "Compra recibida. La activación de tu suscripción tarda más de lo previsto: no la compres otra vez, vuelve a abrir la app en unos minutos. Si nada cambia, escribe a {email}.",
    restaurer: "Restaurar compras",
    restaure: "Compras restauradas.",
    note: {
      ios: "Pago con tu cuenta de Apple, al precio mostrado en el momento de la compra. La suscripción se renueva automáticamente, salvo cancelación al menos 24 horas antes del vencimiento: Ajustes → tu nombre → Suscripciones. El pago se cobra en cuanto confirmas la compra: los días de prueba ofrecidos al registrarte no lo retrasan.",
      android: "Pago con tu cuenta de Google Play, al precio mostrado en el momento de la compra. La suscripción se renueva automáticamente, salvo cancelación antes del vencimiento: Play Store → tu foto → Pagos y suscripciones → Suscripciones. El pago se cobra en cuanto confirmas la compra: los días de prueba ofrecidos al registrarte no lo retrasan.",
    },
    resilier: {
      ios: "¿Te suscribiste en esta app? Se cancela en tu iPhone: Ajustes → tu nombre → Suscripciones. Si no aparece ahí, se contrató con otra cuenta o en otro dispositivo: es ahí donde se cancela.",
      android: "¿Te suscribiste en esta app? Se cancela en Play Store → tu foto → Pagos y suscripciones → Suscripciones. Si no aparece ahí, se contrató con otra cuenta o en otro dispositivo: es ahí donde se cancela.",
    },
    gerer: "Gestionar mis suscripciones",
    dejaAbonne: "Tu cuenta ya tiene una suscripción activa, contratada fuera de esta app. También vale aquí: no hay nada que volver a comprar.",
    inconnu: "No se puede comprobar tu suscripción ahora mismo: no se ha iniciado ninguna compra, inténtalo de nuevo en un momento.",
    rien: "No hay compras que restaurar: no se ha encontrado ninguna suscripción activa a Pacevo para la cuenta de pago de este dispositivo.",
    retour: "Volver al panel",
    prixIndispo: "Los precios no se han cargado. Comprueba tu conexión y vuelve a intentarlo.",
    reessayer: "Reintentar",
    prixConnexion: "Inicia sesión para ver los precios de la suscripción en la app.",
    seConnecter: "Iniciar sesión",
    formuleActuelle: "Tu plan actual",
  },
  pt: {
    indispo: "A subscrição não está disponível na app de momento. Tenta mais tarde.",
    erreur: "A compra não foi concluída. A Pacevo não cobrou nada.",
    merci: "Obrigado! A tua subscrição está ativa.",
    activation: "Compra recebida. A ativação da tua subscrição está a demorar mais do que o previsto: não compres outra vez, volta a abrir a app dentro de alguns minutos. Se nada mudar, escreve para {email}.",
    restaurer: "Restaurar compras",
    restaure: "Compras restauradas.",
    note: {
      ios: "Pagamento pela tua conta Apple, ao preço indicado no momento da compra. A subscrição renova-se automaticamente, salvo cancelamento pelo menos 24 horas antes do fim do período: Definições → o teu nome → Subscrições. O pagamento é cobrado assim que confirmas a compra: os dias de teste oferecidos no registo não o adiam.",
      android: "Pagamento pela tua conta Google Play, ao preço indicado no momento da compra. A subscrição renova-se automaticamente, salvo cancelamento antes do fim do período: Play Store → a tua foto → Pagamentos e subscrições → Subscrições. O pagamento é cobrado assim que confirmas a compra: os dias de teste oferecidos no registo não o adiam.",
    },
    resilier: {
      ios: "Subscreveste nesta app? Cancela-se no teu iPhone: Definições → o teu nome → Subscrições. Se não aparecer aí, foi feita com outra conta ou noutro dispositivo: é aí que se cancela.",
      android: "Subscreveste nesta app? Cancela-se na Play Store → a tua foto → Pagamentos e subscrições → Subscrições. Se não aparecer aí, foi feita com outra conta ou noutro dispositivo: é aí que se cancela.",
    },
    gerer: "Gerir as minhas subscrições",
    dejaAbonne: "A tua conta já tem uma subscrição ativa, feita fora desta app. Também vale aqui: não há nada a voltar a comprar.",
    inconnu: "Não é possível verificar a tua subscrição agora: nenhuma compra foi iniciada, tenta de novo daqui a pouco.",
    rien: "Não há compras para restaurar: não foi encontrada nenhuma subscrição Pacevo ativa para a conta de pagamento deste dispositivo.",
    retour: "Voltar ao painel",
    prixIndispo: "Os preços não carregaram. Verifica a tua ligação e tenta de novo.",
    reessayer: "Tentar de novo",
    prixConnexion: "Inicia sessão para ver os preços da subscrição na app.",
    seConnecter: "Iniciar sessão",
    formuleActuelle: "O teu plano atual",
  },
};
