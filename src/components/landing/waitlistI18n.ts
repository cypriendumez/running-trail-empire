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
    title: "Rejoins la liste d'attente",
    subtitle: "Pacevo arrive. Laisse ton e-mail : tu seras prévenu·e en premier au lancement.",
    b1: "Accès prioritaire au lancement",
    b2: "Zéro engagement · désinscription en un clic",
    note: "Pas de spam. On t'écrit pour le lancement, c'est tout.",
  },
  en: {
    eyebrow: "Early access",
    title: "Join the waitlist",
    subtitle: "Pacevo is coming. Drop your email: you'll be the first to know at launch.",
    b1: "Priority access at launch",
    b2: "No commitment · one-click unsubscribe",
    note: "No spam. We'll email you about the launch, nothing else.",
  },
  de: {
    eyebrow: "Vorpremiere",
    title: "Trag dich in die Warteliste ein",
    subtitle: "Pacevo kommt. Hinterlasse deine E-Mail: Du erfährst es beim Start als Erste·r.",
    b1: "Bevorzugter Zugang zum Start",
    b2: "Keine Bindung · Abmeldung mit einem Klick",
    note: "Kein Spam. Wir schreiben dir nur zum Start.",
  },
  es: {
    eyebrow: "Preestreno",
    title: "Únete a la lista de espera",
    subtitle: "Pacevo llega pronto. Deja tu correo: serás de los primeros en saberlo al lanzamiento.",
    b1: "Acceso prioritario en el lanzamiento",
    b2: "Sin compromiso · baja en un clic",
    note: "Sin spam. Solo te escribiremos para el lanzamiento.",
  },
  pt: {
    eyebrow: "Pré-estreia",
    title: "Junta-te à lista de espera",
    subtitle: "O Pacevo está a chegar. Deixa o teu e-mail: serás dos primeiros a saber no lançamento.",
    b1: "Acesso prioritário no lançamento",
    b2: "Sem compromisso · anular em um clique",
    note: "Sem spam. Escrevemos-te só para o lançamento.",
  },
};
