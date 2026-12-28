// ─────────────────────────────────────────────────────────────────────────────
//  TITRES D'ONGLET DU TABLEAU DE BORD, dans la langue du coureur (06/12/2026).
//
//  27 pages et un layout exportaient un `metadata = { title: "Santé" }` fixe : un coureur anglophone,
//  allemand ou brésilien voyait toute l'application dans sa langue, sauf l'onglet du
//  navigateur, son historique et ses favoris, restés en français.
//
//  La langue est celle du cookie `pacevo_lang`, que le LanguageProvider du tableau de bord
//  aligne sur `profiles.preferred_language` dès le premier écran (puis Accept-Language,
//  jamais « fr » par défaut) : aucune lecture de base de plus par page. Les traductions
//  reprennent le menu quand le titre français est le même ; sinon, l'ancien titre traduit.
//
//  ⚠️ SERVEUR SEULEMENT (lit les cookies) : jamais importé par un composant client.
// ─────────────────────────────────────────────────────────────────────────────
import type { Metadata } from "next";
import type { Lang } from "./translations";
import { getPublicLang } from "./serverLang";

type Titres = Record<Lang, string>;

export const TITRES_PAGES = {
  tableau: { fr: "Tableau de bord", en: "Dashboard", de: "Übersicht", es: "Panel", pt: "Painel" },
  sante: { fr: "Santé", en: "Health", de: "Gesundheit", es: "Salud", pt: "Saúde" },
  carnet: { fr: "Carnet de rendez-vous", en: "Appointment log", de: "Terminbuch", es: "Agenda de citas", pt: "Agenda de consultas" },
  parametres: { fr: "Paramètres", en: "Settings", de: "Einstellungen", es: "Ajustes", pt: "Definições" },
  comparateur: { fr: "Comparateur", en: "Compare", de: "Vergleich", es: "Comparador", pt: "Comparador" },
  modele: { fr: "Modèle", en: "Model", de: "Modell", es: "Modelo", pt: "Modelo" },
  profil: { fr: "Profil", en: "Profile", de: "Profil", es: "Perfil", pt: "Perfil" },
  monProfil: { fr: "Mon profil", en: "My profile", de: "Mein Profil", es: "Mi perfil", pt: "O meu perfil" },
  jourJ: { fr: "Pack jour J", en: "Race-day pack", de: "Wettkampf-Paket", es: "Pack día D", pt: "Pack dia D" },
  messagerie: { fr: "Messagerie", en: "Messages", de: "Nachrichten", es: "Mensajes", pt: "Mensagens" },
  clubs: { fr: "Clubs & Défis", en: "Clubs & Challenges", de: "Clubs & Challenges", es: "Clubes y retos", pt: "Clubes e desafios" },
  carte: { fr: "Carte", en: "Map", de: "Karte", es: "Mapa", pt: "Mapa" },
  calendrier: { fr: "Calendrier", en: "Calendar", de: "Kalender", es: "Calendario", pt: "Calendário" },
  activites: { fr: "Activités", en: "Activities", de: "Aktivitäten", es: "Actividades", pt: "Atividades" },
  seance: { fr: "Séance", en: "Workout", de: "Einheit", es: "Sesión", pt: "Sessão" },
  anciennesGarmin: { fr: "Anciennes sorties Garmin", en: "Past Garmin runs", de: "Frühere Garmin-Läufe", es: "Salidas anteriores de Garmin", pt: "Corridas Garmin anteriores" },
  sync: { fr: "Sync Montre", en: "Watch Sync", de: "Uhr-Sync", es: "Sincronizar reloj", pt: "Sincronizar relógio" },
  ligues: { fr: "Ligues et badges", en: "Leagues and badges", de: "Ligen und Abzeichen", es: "Ligas e insignias", pt: "Ligas e medalhas" },
  annee: { fr: "Ton année", en: "Your year", de: "Dein Jahr", es: "Tu año", pt: "O teu ano" },
  vitrine: { fr: "Vitrine", en: "Trophies", de: "Trophäen", es: "Vitrina", pt: "Vitrine" },
  survol: { fr: "Survol 3D", en: "3D Flyover", de: "3D-Überflug", es: "Vuelo 3D", pt: "Sobrevoo 3D" },
  segments: { fr: "Segments", en: "Segments", de: "Segmente", es: "Segmentos", pt: "Segmentos" },
  journal: { fr: "Journal", en: "Log", de: "Tagebuch", es: "Diario", pt: "Diário" },
  actualite: { fr: "Actualité", en: "News", de: "Nachrichten", es: "Actualidad", pt: "Notícias" },
  communaute: { fr: "Ajouter des amis", en: "Add friends", de: "Freunde hinzufügen", es: "Añadir amigos", pt: "Adicionar amigos" },
  pps: { fr: "Pass Prévention Santé", en: "Race health pass", de: "Gesundheitspass", es: "Pase de salud", pt: "Passe de saúde" },
  enregistrer: { fr: "Enregistrer", en: "Record", de: "Aufzeichnen", es: "Grabar", pt: "Gravar" },
  cours: { fr: "Cours du coureur", en: "Runner's lessons", de: "Läuferkurs", es: "Curso del corredor", pt: "Aulas do corredor" },
  courses: { fr: "Courses France", en: "Races", de: "Rennen", es: "Carreras", pt: "Provas" },
  plans: { fr: "Plans d'entraînement", en: "Training plans", de: "Trainingspläne", es: "Planes de entrenamiento", pt: "Planos de treino" },
  indicateur: { fr: "Indicateur", en: "Indicator", de: "Kennzahl", es: "Indicador", pt: "Indicador" },
  // Pages d'accès au compte et premier questionnaire (16/12/2026) : mêmes titres fixes en
  // français, alors que leur contenu suit déjà la langue du visiteur.
  connexion: { fr: "Connexion", en: "Log in", de: "Anmelden", es: "Iniciar sesión", pt: "Iniciar sessão" },
  inscription: { fr: "Créer un compte", en: "Create an account", de: "Konto erstellen", es: "Crear una cuenta", pt: "Criar uma conta" },
  motDePasseOublie: { fr: "Mot de passe oublié", en: "Forgot password", de: "Passwort vergessen", es: "Contraseña olvidada", pt: "Palavra-passe esquecida" },
  nouveauMotDePasse: { fr: "Nouveau mot de passe", en: "New password", de: "Neues Passwort", es: "Nueva contraseña", pt: "Nova palavra-passe" },
  accord: { fr: "Ton accord", en: "Your consent", de: "Deine Zustimmung", es: "Tu consentimiento", pt: "O teu consentimento" },
  deuxFacteurs: { fr: "Double authentification", en: "Two-factor authentication", de: "Zwei-Faktor-Authentifizierung", es: "Verificación en dos pasos", pt: "Autenticação de dois fatores" },
  retraitDeuxFacteurs: { fr: "Retirer la double authentification", en: "Remove two-factor authentication", de: "Zwei-Faktor-Authentifizierung entfernen", es: "Quitar la verificación en dos pasos", pt: "Remover a autenticação de dois fatores" },
  premiersPas: { fr: "Premiers pas", en: "Getting started", de: "Erste Schritte", es: "Primeros pasos", pt: "Primeiros passos" },
} satisfies Record<string, Titres>;

export type PageTitree = keyof typeof TITRES_PAGES;

/** La langue des titres d'onglet : celle du compte, via le cookie que le tableau de bord aligne. */
export const langueDesTitres = getPublicLang;

/** Le titre d'une page dans la langue du coureur. */
export async function titrePage(page: PageTitree): Promise<string> {
  return TITRES_PAGES[page][await langueDesTitres()];
}

/** À exporter tel quel : `export const generateMetadata = metadataTitre("sante");` */
export function metadataTitre(page: PageTitree, o: { horsMoteurs?: boolean } = {}): () => Promise<Metadata> {
  // `horsMoteurs` : une page sans rien à trouver dans Google (connexion, inscription, mot de
  // passe) n'y figure pas. Avant le 18/12/2026, elles y étaient, sans canonique ni noindex.
  return async () => ({ title: await titrePage(page), ...(o.horsMoteurs ? { robots: { index: false, follow: true } } : {}) });
}
