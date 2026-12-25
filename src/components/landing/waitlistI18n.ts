/**
 * TEXTES DE LA LISTE D'ATTENTE (avant-lancement), dans les cinq langues publiées.
 *
 * Dictionnaire local (comme `pwaI18n`) pour ne pas alourdir le grand `landingI18n`.
 *
 * ⚠️ AUCUNE REMISE ANNONCÉE (21/12/2026). L'offre « −30 % la première année pour les
 * 100 premiers » a été retirée de la page à la demande de Cyprien : plus aucun texte ne
 * promet de prix. Ceux qui se sont inscrits pendant qu'elle était affichée la gardent
 * (voir `OFFRE_FONDATEUR`, `src/lib/brand/waitlist.ts`) : ne pas la réintroduire ici sans
 * décision de Cyprien.
 */
export type WaitlistBloc = {
  eyebrow: string;
  title: string;
  subtitle: string;
  b1: string;         // avantage 1
  b2: string;         // avantage 2
  note: string;
};

export const WAITLIST_I18N: Record<string, WaitlistBloc> = {
  fr: {
    eyebrow: "Avant-première",
    title: "Sois prévenu·e de l'ouverture des abonnements",
    subtitle: "Le compte gratuit est déjà ouvert, les abonnements arrivent. Laisse ton e-mail : tu reçois l'annonce et la lettre du lundi.",
    b1: "La lettre running du lundi, gratuite",
    b2: "Zéro engagement · désinscription en un clic",
    note: "En t'inscrivant, tu reçois notre lettre du lundi et l'annonce de l'ouverture des abonnements. Rien d'autre.",
  },
  en: {
    eyebrow: "Early access",
    title: "Know when subscriptions open",
    subtitle: "Free accounts are already open, subscriptions are coming. Leave your email: you'll get the announcement and our Monday newsletter.",
    b1: "The Monday running newsletter, free",
    b2: "No commitment · one-click unsubscribe",
    note: "By signing up you receive our Monday newsletter and the announcement when subscriptions open. Nothing else.",
  },
  de: {
    eyebrow: "Vorpremiere",
    title: "Erfahre, wann die Abos starten",
    subtitle: "Das kostenlose Konto ist schon offen, die Abos kommen bald. Hinterlasse deine E-Mail: Du bekommst die Ankündigung und unseren Montags-Newsletter.",
    b1: "Der Lauf-Newsletter am Montag, kostenlos",
    b2: "Keine Bindung · Abmeldung mit einem Klick",
    note: "Mit der Anmeldung erhältst du unseren Montags-Newsletter und die Ankündigung zum Start der Abos. Sonst nichts.",
  },
  es: {
    eyebrow: "Preestreno",
    title: "Entérate cuando abran las suscripciones",
    subtitle: "La cuenta gratuita ya está abierta, las suscripciones llegan pronto. Deja tu correo: recibirás el anuncio y el boletín del lunes.",
    b1: "El boletín de running del lunes, gratis",
    b2: "Sin compromiso · baja en un clic",
    note: "Al inscribirte recibes nuestro boletín del lunes y el anuncio de apertura de las suscripciones. Nada más.",
  },
  pt: {
    eyebrow: "Pré-estreia",
    title: "Fica a saber quando abrirem as subscrições",
    subtitle: "A conta gratuita já está aberta, as subscrições estão a chegar. Deixa o teu e-mail: recebes o anúncio e a newsletter de segunda-feira.",
    b1: "A newsletter de corrida de segunda-feira, grátis",
    b2: "Sem compromisso · anular em um clique",
    note: "Ao inscreveres-te, recebes a nossa newsletter de segunda-feira e o anúncio da abertura das subscrições. Mais nada.",
  },
};
