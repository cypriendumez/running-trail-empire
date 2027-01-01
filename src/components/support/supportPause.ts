/** Textes IA en pause (lib/ai/pauseIA) : l'aide répond seule, sans modèle et sans lire le compte. Ces textes remplacent ceux qui annoncent une IA. */
export const EN_PAUSE: Record<string, Record<string, string>> = {
  fr: { sub: "Réponses automatiques tirées de l'aide",
    seed: "Salut ! Pose-moi ta question sur l'app : je cherche la réponse dans l'aide de Pacevo.",
    avis: "Les réponses rédigées par IA sont en pause pour le moment. Ces réponses automatiques viennent de l'aide de Pacevo, pas d'une personne." },
  en: { sub: "Automatic answers from the help",
    seed: "Hi! Ask me your question about the app: I'll look for the answer in Pacevo's help.",
    avis: "AI-written answers are paused for now. These automatic answers come from Pacevo's help, not from a person." },
  de: { sub: "Automatische Antworten aus der Hilfe",
    seed: "Hallo! Stell mir deine Frage zur App: Ich suche die Antwort in der Hilfe von Pacevo.",
    avis: "KI-verfasste Antworten sind derzeit pausiert. Diese automatischen Antworten stammen aus der Hilfe von Pacevo, nicht von einem Menschen." },
  es: { sub: "Respuestas automáticas de la ayuda",
    seed: "¡Hola! Hazme tu pregunta sobre la app: busco la respuesta en la ayuda de Pacevo.",
    avis: "Las respuestas redactadas por IA están en pausa por ahora. Estas respuestas automáticas vienen de la ayuda de Pacevo, no de una persona." },
  pt: { sub: "Respostas automáticas da ajuda",
    seed: "Olá! Faz-me a tua pergunta sobre a app: procuro a resposta na ajuda do Pacevo.",
    avis: "As respostas redigidas por IA estão em pausa por agora. Estas respostas automáticas vêm da ajuda do Pacevo, não de uma pessoa." },
};
