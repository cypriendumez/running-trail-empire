/**
 * TITRES ET DESCRIPTIONS DES PAGES PUBLIQUES, DANS LA LANGUE DU VISITEUR (18/12/2026).
 *
 * ⚠️ AVANT CE JOUR, CES PAGES AVAIENT UN TITRE ET UNE DESCRIPTION FIGÉS EN FRANÇAIS : un visiteur
 * anglais, allemand ou espagnol lisait la page dans sa langue, mais l'onglet, le partage et
 * l'extrait de Google restaient en français (audit du site du 18/12/2026). La langue est celle
 * que la page affiche (`getPublicLang` : cookie, puis Accept-Language), comme les titres de
 * /courses, /chaussures, /méthode et /notre-histoire, déjà traduits.
 */
import type { Metadata } from "next";
import { getPublicLang } from "@/lib/i18n/serverLang";
import type { Lang } from "@/lib/i18n/translations";
import { TITRE_ACCUEIL } from "@/lib/brand/entite";

type Meta = { title: string; description: string };
type PagePublique = "accueil" | "confidentialite" | "terms" | "robot" | "suppression" | "contact" | "blog" | "mentions" | "avis" | "pricing";

export const META_PUBLIQUES: Record<PagePublique, Record<Lang, Meta>> = {
  accueil: {
    fr: { title: TITRE_ACCUEIL, description: "Pacevo, coach de running et de trail. Donne ton objectif, Pacevo prépare tes séances. Avec Premium, il lit aussi ton sommeil, ton rythme cardiaque et tes sorties pour les ajuster." },
    en: { title: "Pacevo — Running and trail coach that adapts to your watch", description: "Pacevo, running and trail coach. Set your goal and Pacevo prepares your sessions. With Premium, it also reads your sleep, your heart rate and your runs to adjust them." },
    de: { title: "Pacevo — Lauf- und Trailcoach, abgestimmt auf deine Uhr", description: "Pacevo, Coach für Laufen und Trail. Nenne dein Ziel, Pacevo plant deine Einheiten. Mit Premium liest es auch deinen Schlaf, deinen Puls und deine Läufe, um sie anzupassen." },
    es: { title: "Pacevo — Entrenador de running y trail adaptado a tu reloj", description: "Pacevo, entrenador de running y trail. Di cuál es tu objetivo y Pacevo prepara tus sesiones. Con Premium, también lee tu sueño, tu pulso y tus salidas para ajustarlas." },
    pt: { title: "Pacevo — Treinador de corrida e trail para o teu relógio", description: "Pacevo, treinador de corrida e trail. Diz qual é o teu objetivo e o Pacevo prepara os teus treinos. Com o Premium, lê também o teu sono, a tua frequência cardíaca e as tuas corridas para os ajustar." },
  },
  confidentialite: {
    fr: { title: "Politique de confidentialité", description: "Comment Pacevo collecte, utilise et protège tes données personnelles (RGPD)." },
    en: { title: "Privacy policy", description: "How Pacevo collects, uses and protects your personal data (GDPR)." },
    de: { title: "Datenschutzerklärung", description: "Wie Pacevo deine personenbezogenen Daten erhebt, nutzt und schützt (DSGVO)." },
    es: { title: "Política de privacidad", description: "Cómo Pacevo recoge, utiliza y protege tus datos personales (RGPD)." },
    pt: { title: "Política de privacidade", description: "Como o Pacevo recolhe, utiliza e protege os teus dados pessoais (RGPD)." },
  },
  terms: {
    fr: { title: "Conditions générales (CGU / CGV)", description: "Conditions générales d'utilisation et de vente de Pacevo." },
    en: { title: "Terms of use and sale", description: "Pacevo's general terms of use and sale." },
    de: { title: "Allgemeine Nutzungs- und Verkaufsbedingungen", description: "Die allgemeinen Nutzungs- und Verkaufsbedingungen von Pacevo." },
    es: { title: "Condiciones generales de uso y venta", description: "Condiciones generales de uso y de venta de Pacevo." },
    pt: { title: "Condições gerais de utilização e venda", description: "Condições gerais de utilização e de venda do Pacevo." },
  },
  robot: {
    fr: { title: "Robot d'exploration", description: "Ce que lit le robot de Pacevo, comment il respecte robots.txt et comment s'y opposer." },
    en: { title: "Crawler", description: "What Pacevo's crawler reads, how it respects robots.txt and how to opt out." },
    de: { title: "Crawler", description: "Was der Crawler von Pacevo liest, wie er robots.txt beachtet und wie man widerspricht." },
    es: { title: "Rastreador", description: "Qué lee el rastreador de Pacevo, cómo respeta robots.txt y cómo oponerse." },
    pt: { title: "Rastreador", description: "O que o rastreador do Pacevo lê, como respeita o robots.txt e como te opores." },
  },
  suppression: {
    fr: { title: "Supprimer ton compte", description: "Comment supprimer ton compte Pacevo et ses données : depuis l'application, le site ou par e-mail." },
    en: { title: "Delete your account", description: "How to delete your Pacevo account and its data: from the app, the website or by email." },
    de: { title: "Konto löschen", description: "So löschst du dein Pacevo-Konto und seine Daten: in der App, auf der Website oder per E-Mail." },
    es: { title: "Eliminar tu cuenta", description: "Cómo eliminar tu cuenta de Pacevo y sus datos: desde la aplicación, el sitio o por correo." },
    pt: { title: "Eliminar a tua conta", description: "Como eliminar a tua conta Pacevo e os seus dados: na aplicação, no site ou por e-mail." },
  },
  contact: {
    fr: { title: "Contact", description: "Une question, un bug, une suggestion ? Contacte l'équipe de Pacevo." },
    en: { title: "Contact", description: "A question, a bug, a suggestion? Contact the Pacevo team." },
    de: { title: "Kontakt", description: "Eine Frage, ein Fehler, ein Vorschlag? Kontaktiere das Pacevo-Team." },
    es: { title: "Contacto", description: "¿Una pregunta, un fallo, una sugerencia? Contacta con el equipo de Pacevo." },
    pt: { title: "Contacto", description: "Uma pergunta, um erro, uma sugestão? Contacta a equipa do Pacevo." },
  },
  blog: {
    fr: { title: "Conseils course à pied et trail", description: "Entraînement, allures, blessures, matériel : les articles de Pacevo pour progresser en limitant le risque de blessure." },
    en: { title: "Running and trail advice", description: "Training, paces, injuries, gear: Pacevo's articles to progress while limiting the risk of injury." },
    de: { title: "Tipps für Laufen und Trail", description: "Training, Tempo, Verletzungen, Ausrüstung: die Artikel von Pacevo, um Fortschritte zu machen und das Verletzungsrisiko zu senken." },
    es: { title: "Consejos de running y trail", description: "Entrenamiento, ritmos, lesiones, material: los artículos de Pacevo para progresar limitando el riesgo de lesión." },
    pt: { title: "Conselhos de corrida e trail", description: "Treino, ritmos, lesões, material: os artigos do Pacevo para progredir limitando o risco de lesão." },
  },
  mentions: {
    fr: { title: "Mentions légales", description: "Mentions légales de Pacevo (éditeur, hébergeur, contact)." },
    en: { title: "Legal notice", description: "Pacevo's legal notice (publisher, host, contact)." },
    de: { title: "Impressum", description: "Impressum von Pacevo (Herausgeber, Hosting, Kontakt)." },
    es: { title: "Aviso legal", description: "Aviso legal de Pacevo (editor, alojamiento, contacto)." },
    pt: { title: "Informação legal", description: "Informação legal do Pacevo (editor, alojamento, contacto)." },
  },
  avis: {
    fr: { title: "Avis", description: "Les avis laissés par les coureurs qui utilisent Pacevo, coach de running et de trail." },
    en: { title: "Reviews", description: "Reviews left by runners who use Pacevo, the running and trail coach." },
    de: { title: "Bewertungen", description: "Bewertungen von Läuferinnen und Läufern, die Pacevo nutzen, den Coach für Laufen und Trail." },
    es: { title: "Opiniones", description: "Las opiniones de los corredores que usan Pacevo, entrenador de running y trail." },
    pt: { title: "Avaliações", description: "As avaliações deixadas pelos corredores que usam o Pacevo, treinador de corrida e trail." },
  },
  pricing: {
    fr: { title: "Tarifs", description: "Les formules Pacevo : compte gratuit et abonnement Premium. Prix toutes taxes comprises, résiliable à tout moment." },
    en: { title: "Pricing", description: "Pacevo plans: free account and Premium subscription. Prices include all taxes, cancel at any time." },
    de: { title: "Preise", description: "Die Pacevo-Tarife: Gratis-Konto und Premium-Abo. Preise inklusive aller Steuern, jederzeit kündbar." },
    es: { title: "Precios", description: "Los planes de Pacevo: cuenta gratuita y suscripción Premium. Precios con impuestos incluidos, cancelable en cualquier momento." },
    pt: { title: "Preços", description: "Os planos do Pacevo: conta gratuita e subscrição Premium. Preços com impostos incluídos, cancelável a qualquer momento." },
  },
};

/** À exporter tel quel : `export const generateMetadata = metaPublique("contact", "/contact");` */
export function metaPublique(page: PagePublique, canonical: string): () => Promise<Metadata> {
  return async () => {
    const m = META_PUBLIQUES[page][await getPublicLang()] ?? META_PUBLIQUES[page].fr;
    return { title: m.title, description: m.description, alternates: { canonical } };
  };
}
