/**
 * Les textes du bouton « Signaler cette réponse » sous les textes de l'IA (03/12/2026), 5 langues.
 */
import type { Lang } from "@/lib/i18n/translations";
import type { MotifIa } from "@/lib/moderation/signalementIaTypes";

export type SignalerIaDict = {
  bouton: string;
  explication: string;
  pourquoi: string;
  motifs: Record<MotifIa, string>;
  precisions: string;
  precisionsAide: string;
  copie: string;
  envoyer: string; envoi: string; annuler: string; fermer: string;
  merci: string;
  deja: string;
  erreurs: Record<"trop" | "pas_encore" | "panne" | "invalide" | "reseau" | "non_authentifie", string>;
};

export const SIGNALER_IA_I18N: Record<Lang, SignalerIaDict> = {
  fr: {
    bouton: "Signaler cette réponse",
    explication: "Ce texte a été rédigé par une intelligence artificielle. S'il te semble dangereux, faux ou choquant, dis-le-nous : l'équipe Pacevo le lira.",
    pourquoi: "Qu'est-ce qui ne va pas ?",
    motifs: { dangereux: "Un conseil dangereux pour ma santé", faux: "Une information fausse", offensant: "Des propos choquants ou déplacés", autre: "Autre chose" },
    precisions: "Précisions (facultatif)", precisionsAide: "{n} caractères au plus.",
    copie: "Le texte de cette réponse est envoyé avec ton signalement, pour que l'équipe le lise.",
    envoyer: "Envoyer le signalement", envoi: "Envoi…", annuler: "Annuler", fermer: "Fermer",
    merci: "Merci. Ton signalement est transmis à l'équipe Pacevo, qui va l'examiner. En cas de doute sur ta santé, demande l'avis d'un médecin.",
    deja: "Tu as déjà signalé cette réponse : l'équipe Pacevo l'examine.",
    erreurs: {
      trop: "Trop de signalements d'un coup : réessaie dans un moment.",
      pas_encore: "Le signalement n'est pas encore activé. Écris-nous à {email} en attendant.",
      panne: "Signalement momentanément impossible, réessaie dans un instant.",
      invalide: "Choisis ce qui ne va pas.",
      reseau: "Pas de connexion : réessaie dans un instant.",
      non_authentifie: "Connecte-toi pour signaler une réponse.",
    },
  },
  en: {
    bouton: "Report this answer",
    explication: "This text was written by artificial intelligence. If it seems dangerous, wrong or offensive, tell us: the Pacevo team will read it.",
    pourquoi: "What is wrong?",
    motifs: { dangereux: "Advice that is dangerous for my health", faux: "Wrong information", offensant: "Offensive or inappropriate wording", autre: "Something else" },
    precisions: "Details (optional)", precisionsAide: "{n} characters at most.",
    copie: "The text of this answer is sent with your report, so the team can read it.",
    envoyer: "Send report", envoi: "Sending…", annuler: "Cancel", fermer: "Close",
    merci: "Thank you. Your report has been sent to the Pacevo team, who will review it. If in doubt about your health, ask a doctor.",
    deja: "You have already reported this answer: the Pacevo team is reviewing it.",
    erreurs: {
      trop: "Too many reports at once: try again in a moment.",
      pas_encore: "Reporting is not active yet. Write to us at {email} in the meantime.",
      panne: "Reporting is temporarily unavailable, try again in a moment.",
      invalide: "Choose what is wrong.",
      reseau: "No connection: try again in a moment.",
      non_authentifie: "Log in to report an answer.",
    },
  },
  de: {
    bouton: "Diese Antwort melden",
    explication: "Dieser Text wurde von einer künstlichen Intelligenz verfasst. Wenn er dir gefährlich, falsch oder anstößig erscheint, sag es uns: Das Pacevo-Team liest ihn.",
    pourquoi: "Was stimmt nicht?",
    motifs: { dangereux: "Ein Rat, der meiner Gesundheit schaden kann", faux: "Eine falsche Information", offensant: "Anstößige oder unpassende Aussagen", autre: "Etwas anderes" },
    precisions: "Details (optional)", precisionsAide: "Höchstens {n} Zeichen.",
    copie: "Der Text dieser Antwort wird mit deiner Meldung gesendet, damit das Team ihn lesen kann.",
    envoyer: "Meldung senden", envoi: "Wird gesendet…", annuler: "Abbrechen", fermer: "Schließen",
    merci: "Danke. Deine Meldung wurde an das Pacevo-Team weitergeleitet, das sie prüft. Frag bei Zweifeln an deiner Gesundheit einen Arzt.",
    deja: "Du hast diese Antwort bereits gemeldet: Das Pacevo-Team prüft sie.",
    erreurs: {
      trop: "Zu viele Meldungen auf einmal: Versuch es gleich noch einmal.",
      pas_encore: "Das Melden ist noch nicht aktiviert. Schreib uns bis dahin an {email}.",
      panne: "Melden ist gerade nicht möglich, versuch es gleich noch einmal.",
      invalide: "Wähle aus, was nicht stimmt.",
      reseau: "Keine Verbindung: Versuch es gleich noch einmal.",
      non_authentifie: "Melde dich an, um eine Antwort zu melden.",
    },
  },
  es: {
    bouton: "Denunciar esta respuesta",
    explication: "Este texto lo ha redactado una inteligencia artificial. Si te parece peligroso, falso u ofensivo, dínoslo: el equipo de Pacevo lo leerá.",
    pourquoi: "¿Qué falla?",
    motifs: { dangereux: "Un consejo peligroso para mi salud", faux: "Una información falsa", offensant: "Expresiones ofensivas o inapropiadas", autre: "Otra cosa" },
    precisions: "Detalles (opcional)", precisionsAide: "{n} caracteres como máximo.",
    copie: "El texto de esta respuesta se envía con tu denuncia, para que el equipo lo lea.",
    envoyer: "Enviar la denuncia", envoi: "Enviando…", annuler: "Cancelar", fermer: "Cerrar",
    merci: "Gracias. Tu denuncia se ha enviado al equipo de Pacevo, que la revisará. Si tienes dudas sobre tu salud, consulta a un médico.",
    deja: "Ya denunciaste esta respuesta: el equipo de Pacevo la está revisando.",
    erreurs: {
      trop: "Demasiadas denuncias seguidas: inténtalo de nuevo en un momento.",
      pas_encore: "La denuncia aún no está activada. Mientras tanto, escríbenos a {email}.",
      panne: "Denuncia imposible por ahora, inténtalo de nuevo en un momento.",
      invalide: "Elige qué falla.",
      reseau: "Sin conexión: inténtalo de nuevo en un momento.",
      non_authentifie: "Inicia sesión para denunciar una respuesta.",
    },
  },
  pt: {
    bouton: "Denunciar esta resposta",
    explication: "Este texto foi redigido por uma inteligência artificial. Se te parecer perigoso, falso ou ofensivo, diz-nos: a equipa Pacevo vai lê-lo.",
    pourquoi: "O que está mal?",
    motifs: { dangereux: "Um conselho perigoso para a minha saúde", faux: "Uma informação falsa", offensant: "Expressões ofensivas ou inadequadas", autre: "Outra coisa" },
    precisions: "Detalhes (facultativo)", precisionsAide: "{n} caracteres no máximo.",
    copie: "O texto desta resposta é enviado com a tua denúncia, para que a equipa o leia.",
    envoyer: "Enviar a denúncia", envoi: "A enviar…", annuler: "Cancelar", fermer: "Fechar",
    merci: "Obrigado. A tua denúncia foi enviada à equipa Pacevo, que a vai analisar. Em caso de dúvida sobre a tua saúde, consulta um médico.",
    deja: "Já denunciaste esta resposta: a equipa Pacevo está a analisá-la.",
    erreurs: {
      trop: "Demasiadas denúncias seguidas: tenta de novo dentro de momentos.",
      pas_encore: "A denúncia ainda não está ativada. Entretanto, escreve-nos para {email}.",
      panne: "Denúncia impossível de momento, tenta de novo dentro de instantes.",
      invalide: "Escolhe o que está mal.",
      reseau: "Sem ligação: tenta de novo dentro de instantes.",
      non_authentifie: "Inicia sessão para denunciar uma resposta.",
    },
  },
};
