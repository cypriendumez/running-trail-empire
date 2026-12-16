// ─────────────────────────────────────────────────────────────────────────────
//  LES REFUS DU PAIEMENT, dans la langue du visiteur (16/12/2026).
//
//  `/api/stripe/checkout` répond ses refus en français, et la page de tarifs les
//  affichait TELS QUELS : un visiteur anglophone lisait « Le paiement n'est pas encore
//  ouvert ». La route joint désormais un `code` stable ; la page affiche ce texte-ci.
//  Le message français du serveur ne sert plus que de repli à un code inconnu.
// ─────────────────────────────────────────────────────────────────────────────
import type { Lang } from "@/lib/i18n/base";

export type CodeRefusPaiement = "appli" | "ferme" | "formule" | "indispo" | "deja_site" | "deja_autre" | "interne" | "reseau";

export const REFUS_PAIEMENT: Record<Lang, Record<CodeRefusPaiement, string>> = {
  fr: {
    appli: "Dans l'appli, l'abonnement se prend par l'achat intégré.",
    ferme: "Le paiement n'est pas encore ouvert. Reviens très bientôt.",
    formule: "Formule ou périodicité inconnue.",
    indispo: "Paiement indisponible pour le moment, réessaie dans un instant.",
    deja_site: "Tu es déjà abonné. Pour changer de formule ou de rythme, passe par Profil → Abonnement.",
    deja_autre: "Ton compte a déjà un abonnement actif, pris dans l'application mobile ou offert. Il se gère là où il a été souscrit.",
    interne: "Erreur lors de la création du paiement. Réessaie dans un instant.",
    reseau: "Erreur réseau. Vérifie ta connexion et réessaie.",
  },
  en: {
    appli: "In the app, subscriptions are bought through in-app purchase.",
    ferme: "Payments are not open yet. Check back very soon.",
    formule: "Unknown plan or billing period.",
    indispo: "Payment unavailable right now, please try again shortly.",
    deja_site: "You're already subscribed. To change plan or billing period, go to Profile → Subscription.",
    deja_autre: "Your account already has an active subscription, taken in the mobile app or offered. It is managed where it was started.",
    interne: "Could not create the payment. Please try again shortly.",
    reseau: "Network error. Check your connection and try again.",
  },
  de: {
    appli: "In der App wird das Abo über den In-App-Kauf abgeschlossen.",
    ferme: "Die Zahlung ist noch nicht freigeschaltet. Schau bald wieder vorbei.",
    formule: "Unbekannter Tarif oder Zahlungsrhythmus.",
    indispo: "Zahlung gerade nicht möglich, versuch es gleich noch einmal.",
    deja_site: "Du hast bereits ein Abo. Tarif oder Rhythmus änderst du unter Profil → Abo.",
    deja_autre: "Dein Konto hat bereits ein aktives Abo, in der mobilen App abgeschlossen oder geschenkt. Es wird dort verwaltet, wo es abgeschlossen wurde.",
    interne: "Die Zahlung konnte nicht erstellt werden. Versuch es gleich noch einmal.",
    reseau: "Netzwerkfehler. Prüfe deine Verbindung und versuch es erneut.",
  },
  es: {
    appli: "En la app, la suscripción se contrata mediante la compra integrada.",
    ferme: "El pago aún no está abierto. Vuelve muy pronto.",
    formule: "Plan o periodicidad desconocidos.",
    indispo: "Pago no disponible por ahora, inténtalo de nuevo en un momento.",
    deja_site: "Ya estás suscrito. Para cambiar de plan o de periodicidad, ve a Perfil → Suscripción.",
    deja_autre: "Tu cuenta ya tiene una suscripción activa, contratada en la app móvil u ofrecida. Se gestiona donde se contrató.",
    interne: "No se pudo crear el pago. Inténtalo de nuevo en un momento.",
    reseau: "Error de red. Comprueba tu conexión e inténtalo de nuevo.",
  },
  pt: {
    appli: "Na app, a subscrição faz-se pela compra integrada.",
    ferme: "O pagamento ainda não está aberto. Volta muito em breve.",
    formule: "Plano ou periodicidade desconhecidos.",
    indispo: "Pagamento indisponível de momento, tenta novamente daqui a pouco.",
    deja_site: "Já tens uma subscrição. Para mudar de plano ou de periodicidade, vai a Perfil → Subscrição.",
    deja_autre: "A tua conta já tem uma subscrição ativa, feita na app móvel ou oferecida. Gere-se onde foi subscrita.",
    interne: "Não foi possível criar o pagamento. Tenta novamente daqui a pouco.",
    reseau: "Erro de rede. Verifica a tua ligação e tenta novamente.",
  },
};

/** Le texte d'un refus : celui du code dans la langue du visiteur, sinon le message reçu. */
export function texteRefusPaiement(lang: Lang, code: unknown, recu?: string): string {
  const t = REFUS_PAIEMENT[lang] ?? REFUS_PAIEMENT.fr;
  if (typeof code === "string" && code in t) return t[code as CodeRefusPaiement];
  return lang === "fr" && recu ? recu : t.interne;
}
