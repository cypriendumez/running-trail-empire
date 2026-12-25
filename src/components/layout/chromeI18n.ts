import type { Lang } from "@/lib/i18n/translations";

/**
 * Le lien « Résilier mon abonnement » du pied de page : la connexion, puis l'onglet Abonnement
 * ouvert sur le bloc de résiliation (`next` est relu par `cheminSur` sur /login, requête comprise ; une session déjà ouverte y
 * va directement). Un lien direct vers /dashboard perdait la destination sans session.
 */
export const LIEN_RESILIATION = `/login?next=${encodeURIComponent("/dashboard/profile?onglet=resilier")}`;

// Chaînes du chrome public partagé (SiteHeader + SiteFooter) en 5 langues.
export type ChromeDict = {
  nav: { programs: string; features: string; pricing: string; blog: string; reviews: string; story: string; login: string; trial: string };
  footer: { badge: string; title: string; desc: string; legal: string; privacy: string; supprimerCompte: string; cgu: string; resilier: string; contact: string; rights: string;
    // Colonnes du pied de page. Les LIBELLÉS de liens réutilisent `nav` (déjà traduit) :
    // une seule copie de « Programmes », « Tarifs », « Blog »… pour la barre et le pied.
    colProduit: string; colRessources: string; colEntreprise: string; colLegal: string;
    races: string; addRace: string; shoes: string; method: string; tagline: string };
};

export const CHROME: Record<Lang, ChromeDict> = {
  fr: {
    nav: { programs: "Programmes", features: "Fonctionnalités", pricing: "Tarifs", blog: "Blog", reviews: "Avis", story: "Notre histoire", login: "Connexion", trial: "Essai gratuit" },
    footer: { badge: "Newsletter", title: "L'essentiel du running, chaque lundi", desc: "L'actualité de la semaine résumée, le matériel qui sort et les courses qui approchent. Un e-mail le lundi matin, et un message à l'ouverture des abonnements.", legal: "Mentions légales", privacy: "Confidentialité", supprimerCompte: "Supprimer mon compte", cgu: "CGU", resilier: "Résilier mon abonnement", contact: "Contact", rights: "© 2026 Pacevo — coaching course à pied et trail.", colProduit: "Produit", colRessources: "Ressources", colEntreprise: "Entreprise", colLegal: "Légal", races: "Courses", addRace: "Ajouter ma course", method: "Comment Pacevo calcule", shoes: "Comparateur de chaussures", tagline: "Le coach qui recalcule ta séance à chaque synchronisation." },
  },
  en: {
    nav: { programs: "Programs", features: "Features", pricing: "Pricing", blog: "Blog", reviews: "Reviews", story: "Our story", login: "Log in", trial: "Free trial" },
    footer: { badge: "Newsletter", title: "The running essentials, every Monday", desc: "The week's news summarised, the gear that's out, and the races coming up. One email on Monday morning, and one message when subscriptions open.", legal: "Legal notice", privacy: "Privacy", supprimerCompte: "Delete my account", cgu: "Terms", resilier: "Cancel my subscription", contact: "Contact", rights: "© 2026 Pacevo — running and trail coaching.", colProduit: "Product", colRessources: "Resources", colEntreprise: "Company", colLegal: "Legal", races: "Races", addRace: "Add my race", method: "How Pacevo works it out", shoes: "Shoe comparator", tagline: "The coach that recalculates your session at every sync." },
  },
  de: {
    nav: { programs: "Programme", features: "Funktionen", pricing: "Preise", blog: "Blog", reviews: "Bewertungen", story: "Unsere Geschichte", login: "Anmelden", trial: "Gratis testen" },
    footer: { badge: "Newsletter", title: "Das Wichtigste zum Laufen, jeden Montag", desc: "Die Woche in Kürze, die Ausrüstung, die erscheint, und die Rennen, die anstehen. Eine E-Mail am Montagmorgen und eine Nachricht zum Start der Abos.", legal: "Impressum", privacy: "Datenschutz", supprimerCompte: "Konto löschen", cgu: "AGB", resilier: "Mein Abo kündigen", contact: "Kontakt", rights: "© 2026 Pacevo — Lauf- und Trail-Coaching.", colProduit: "Produkt", colRessources: "Ressourcen", colEntreprise: "Unternehmen", colLegal: "Rechtliches", races: "Wettkämpfe", addRace: "Meinen Lauf eintragen", method: "Wie Pacevo rechnet", shoes: "Schuhvergleich", tagline: "Der Coach, der deine Einheit bei jeder Synchronisierung neu berechnet." },
  },
  es: {
    nav: { programs: "Programas", features: "Funciones", pricing: "Precios", blog: "Blog", reviews: "Opiniones", story: "Nuestra historia", login: "Iniciar sesión", trial: "Prueba gratis" },
    footer: { badge: "Newsletter", title: "Lo esencial del running, cada lunes", desc: "La actualidad de la semana resumida, el material que sale y las carreras que se acercan. Un correo el lunes por la mañana y un mensaje cuando abran las suscripciones.", legal: "Aviso legal", privacy: "Privacidad", supprimerCompte: "Eliminar mi cuenta", cgu: "Términos", resilier: "Cancelar mi suscripción", contact: "Contacto", rights: "© 2026 Pacevo — entrenamiento de running y trail.", colProduit: "Producto", colRessources: "Recursos", colEntreprise: "Empresa", colLegal: "Legal", races: "Carreras", addRace: "Añadir mi carrera", method: "Cómo calcula Pacevo", shoes: "Comparador de zapatillas", tagline: "El entrenador que recalcula tu sesión en cada sincronización." },
  },
  pt: {
    nav: { programs: "Programas", features: "Funcionalidades", pricing: "Preços", blog: "Blog", reviews: "Avaliações", story: "A nossa história", login: "Entrar", trial: "Teste grátis" },
    footer: { badge: "Newsletter", title: "O essencial da corrida, todas as segundas", desc: "A atualidade da semana resumida, o equipamento que sai e as provas que se aproximam. Um e-mail à segunda de manhã e uma mensagem na abertura das subscrições.", legal: "Aviso legal", privacy: "Privacidade", supprimerCompte: "Eliminar a minha conta", cgu: "Termos", resilier: "Cancelar a minha subscrição", contact: "Contacto", rights: "© 2026 Pacevo — treino de corrida e trail.", colProduit: "Produto", colRessources: "Recursos", colEntreprise: "Empresa", colLegal: "Legal", races: "Corridas", addRace: "Adicionar a minha prova", method: "Como o Pacevo calcula", shoes: "Comparador de sapatilhas", tagline: "O treinador que recalcula a tua sessão a cada sincronização." },
  },
};
