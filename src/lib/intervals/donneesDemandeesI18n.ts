// Textes de l'encadré « ce que Pacevo demande à intervals.icu » (components/intervals/DonneesDemandees).
// Séparés du composant pour être importables par un test. Tournures impersonnelles : la page
// Synchro vouvoie, l'inscription tutoie.
import type { Lang } from "@/lib/i18n/base";

export type TexteDonneesDemandees = {
  titre: string;
  activites: string;
  bienEtre: string;
  calendrier: string;
  reglages: string;
  strava: string;
  ia: string;
  retrait: string;
  lien: string;
};

export const TEXTES_DONNEES_DEMANDEES: Record<Lang, TexteDonneesDemandees> = {
  fr: {
    titre: "Ce que Pacevo demande à intervals.icu, et pourquoi",
    activites: "Lire les activités (distance, allure, fréquence cardiaque, tracé GPS)\u00a0: pour suivre l'entraînement réalisé et adapter le plan.",
    bienEtre: "Lire le bien-être (VFC, sommeil, FC de repos)\u00a0: pour ajuster la charge à la récupération.",
    calendrier: "Écrire dans le calendrier\u00a0: pour envoyer les séances prévues vers la montre. Leurs consignes peuvent citer une douleur signalée dans Pacevo.",
    reglages: "Régler l'allure seuil quand elle est vide\u00a0: pour que les cibles d'allure s'affichent sur la montre.",
    strava: "Les séances arrivées sur intervals.icu depuis Strava ne sont pas transmises aux autres applications\u00a0: elles n'arrivent pas dans Pacevo.",
    ia: "Si tu l'as accepté (Paramètres › Compte), Gemini (Google) rédige l'analyse de certaines séances à partir de ces données. Pacevo n'entraîne aucun modèle d'intelligence artificielle avec elles.",
    retrait: "Retirer l'autorisation, dans Pacevo ou sur intervals.icu, coupe aussitôt l'accès\u00a0; les séances déjà importées restent dans Pacevo jusqu'à la suppression du compte.",
    lien: "Politique de confidentialité",
  },
  en: {
    titre: "What Pacevo asks intervals.icu for, and why",
    activites: "Read activities (distance, pace, heart rate, GPS track): to follow the training actually done and adapt the plan.",
    bienEtre: "Read wellness (HRV, sleep, resting heart rate): to match the load to recovery.",
    calendrier: "Write to the calendar: to send planned sessions to the watch. Their instructions may mention pain reported in Pacevo.",
    reglages: "Set the threshold pace when it is empty: so pace targets show on the watch.",
    strava: "Sessions that reach intervals.icu from Strava are not passed on to other apps: they do not reach Pacevo.",
    ia: "If you have agreed to it (Settings › Account), Gemini (Google) writes the analysis of some sessions from this data. Pacevo does not train any artificial intelligence model with it.",
    retrait: "Removing the authorisation, in Pacevo or on intervals.icu, cuts access at once; sessions already imported stay in Pacevo until the account is deleted.",
    lien: "Privacy policy",
  },
  de: {
    titre: "Was Pacevo von intervals.icu anfragt, und warum",
    activites: "Aktivitäten lesen (Distanz, Tempo, Herzfrequenz, GPS-Strecke): um das absolvierte Training zu verfolgen und den Plan anzupassen.",
    bienEtre: "Wellness lesen (HRV, Schlaf, Ruhepuls): um die Belastung an die Erholung anzupassen.",
    calendrier: "In den Kalender schreiben: um geplante Einheiten an die Uhr zu senden. Ihre Anweisungen können in Pacevo gemeldete Schmerzen erwähnen.",
    reglages: "Die Schwellenpace setzen, wenn sie leer ist: damit Pace-Ziele auf der Uhr erscheinen.",
    strava: "Einheiten, die von Strava zu intervals.icu gelangen, werden nicht an andere Apps weitergegeben: Sie kommen nicht bei Pacevo an.",
    ia: "Wenn du eingewilligt hast (Einstellungen › Konto), verfasst Gemini (Google) aus diesen Daten die Analyse einiger Einheiten. Pacevo trainiert damit kein KI-Modell.",
    retrait: "Wird die Freigabe in Pacevo oder auf intervals.icu entzogen, endet der Zugriff sofort; bereits importierte Einheiten bleiben in Pacevo, bis das Konto gelöscht wird.",
    lien: "Datenschutzerklärung",
  },
  es: {
    titre: "Lo que Pacevo pide a intervals.icu, y por qué",
    activites: "Leer las actividades (distancia, ritmo, frecuencia cardiaca, recorrido GPS): para seguir el entrenamiento realizado y adaptar el plan.",
    bienEtre: "Leer el bienestar (VFC, sueño, FC en reposo): para ajustar la carga a la recuperación.",
    calendrier: "Escribir en el calendario: para enviar las sesiones previstas al reloj. Sus indicaciones pueden citar un dolor señalado en Pacevo.",
    reglages: "Ajustar el ritmo umbral cuando está vacío: para que los objetivos de ritmo aparezcan en el reloj.",
    strava: "Las sesiones que llegan a intervals.icu desde Strava no se transmiten a otras aplicaciones: no llegan a Pacevo.",
    ia: "Si lo has aceptado (Ajustes › Cuenta), Gemini (Google) redacta el análisis de algunas sesiones a partir de estos datos. Pacevo no entrena ningún modelo de inteligencia artificial con ellos.",
    retrait: "Retirar la autorización, en Pacevo o en intervals.icu, corta el acceso de inmediato; las sesiones ya importadas permanecen en Pacevo hasta que se elimina la cuenta.",
    lien: "Política de privacidad",
  },
  pt: {
    titre: "O que o Pacevo pede ao intervals.icu, e porquê",
    activites: "Ler as atividades (distância, ritmo, frequência cardíaca, percurso GPS): para acompanhar o treino realizado e adaptar o plano.",
    bienEtre: "Ler o bem-estar (VFC, sono, FC em repouso): para ajustar a carga à recuperação.",
    calendrier: "Escrever no calendário: para enviar as sessões previstas para o relógio. As instruções podem citar uma dor assinalada no Pacevo.",
    reglages: "Definir o ritmo de limiar quando está vazio: para que os alvos de ritmo apareçam no relógio.",
    strava: "As sessões que chegam ao intervals.icu a partir do Strava não são transmitidas a outras aplicações: não chegam ao Pacevo.",
    ia: "Se o aceitaste (Definições › Conta), o Gemini (Google) redige a análise de algumas sessões a partir destes dados. O Pacevo não treina nenhum modelo de inteligência artificial com eles.",
    retrait: "Retirar a autorização, no Pacevo ou no intervals.icu, corta o acesso de imediato; as sessões já importadas ficam no Pacevo até a conta ser eliminada.",
    lien: "Política de privacidade",
  },
};
