/**
 * Les textes du bouton « Signaler » (30/11/2026, audit des stores B1), dans les 5 langues.
 */
import type { Motif, TypeContenu } from "@/lib/moderation/signalementTypes";

export type SignalerDict = {
  signaler: string;
  titre: Record<TypeContenu, string>;
  pourquoi: string;
  motifs: Record<Motif, string>;
  precisions: string;
  precisionsAide: string;
  envoyer: string;
  envoi: string;
  annuler: string;
  fermer: string;
  discret: string;
  merci: string;
  deja: string;
  /** « Contact » devant l'adresse de l'éditeur, en bas de la fenêtre (Apple 1.2 : un contact). */
  contact: string;
  erreurs: Record<"trop" | "introuvable" | "soi_meme" | "pas_encore" | "panne" | "invalide" | "reseau" | "non_authentifie", string>;
};

export const SIGNALER_I18N: Record<string, SignalerDict> = {
  fr: {
    signaler: "Signaler",
    titre: { post: "Signaler cette publication", commentaire: "Signaler ce commentaire", message: "Signaler ce message", club: "Signaler ce club", defi: "Signaler ce défi", profil: "Signaler ce profil", seance: "Signaler cette séance", photo: "Signaler cette photo", avis: "Signaler cet avis" },
    pourquoi: "Pourquoi le signales-tu ?",
    motifs: { harcelement: "Harcèlement ou intimidation", haine: "Propos haineux ou discriminatoires", sexuel: "Contenu sexuel ou nudité", violence: "Violence ou menace", spam: "Spam ou arnaque", autre: "Autre chose" },
    precisions: "Précisions (facultatif)",
    precisionsAide: "{n} caractères au plus.",
    envoyer: "Envoyer le signalement", envoi: "Envoi…", annuler: "Annuler", fermer: "Fermer",
    discret: "La personne signalée ne saura pas que c'est toi.",
    merci: "Merci. Ton signalement est transmis à l'équipe Pacevo, qui va l'examiner.",
    deja: "Tu as déjà signalé ce contenu : l'équipe Pacevo l'examine.",
    contact: "Contact :",
    erreurs: {
      trop: "Trop de signalements d'un coup : réessaie dans un moment.",
      introuvable: "Ce contenu n'existe plus ou n'est plus visible.",
      soi_meme: "On ne signale pas son propre contenu.",
      pas_encore: "Le signalement n'est pas encore activé. Écris-nous à {email} en attendant.",
      panne: "Signalement momentanément impossible, réessaie dans un instant.",
      invalide: "Choisis un motif.",
      reseau: "Connexion impossible, réessaie.",
      non_authentifie: "Connecte-toi pour signaler ce contenu, ou écris-nous à {email}.",
    },
  },
  en: {
    signaler: "Report",
    titre: { post: "Report this post", commentaire: "Report this comment", message: "Report this message", club: "Report this club", defi: "Report this challenge", profil: "Report this profile", seance: "Report this session", photo: "Report this photo", avis: "Report this review" },
    pourquoi: "Why are you reporting it?",
    motifs: { harcelement: "Harassment or bullying", haine: "Hateful or discriminatory speech", sexuel: "Sexual content or nudity", violence: "Violence or threats", spam: "Spam or scam", autre: "Something else" },
    precisions: "Details (optional)",
    precisionsAide: "{n} characters max.",
    envoyer: "Send report", envoi: "Sending…", annuler: "Cancel", fermer: "Close",
    discret: "The person you report won't know it was you.",
    merci: "Thank you. Your report has been sent to the Pacevo team, who will review it.",
    deja: "You've already reported this content: the Pacevo team is reviewing it.",
    contact: "Contact:",
    erreurs: {
      trop: "Too many reports at once: try again in a while.",
      introuvable: "This content no longer exists or is no longer visible.",
      soi_meme: "You can't report your own content.",
      pas_encore: "Reporting isn't available yet. Email us at {email} in the meantime.",
      panne: "Reporting is temporarily unavailable, try again in a moment.",
      invalide: "Pick a reason.",
      reseau: "Connection failed, try again.",
      non_authentifie: "Sign in to report this content, or email us at {email}.",
    },
  },
  de: {
    signaler: "Melden",
    titre: { post: "Diesen Beitrag melden", commentaire: "Diesen Kommentar melden", message: "Diese Nachricht melden", club: "Diesen Club melden", defi: "Diese Challenge melden", profil: "Dieses Profil melden", seance: "Diese Einheit melden", photo: "Dieses Foto melden", avis: "Diese Bewertung melden" },
    pourquoi: "Warum meldest du das?",
    motifs: { harcelement: "Belästigung oder Mobbing", haine: "Hassrede oder Diskriminierung", sexuel: "Sexuelle Inhalte oder Nacktheit", violence: "Gewalt oder Drohung", spam: "Spam oder Betrug", autre: "Etwas anderes" },
    precisions: "Details (optional)",
    precisionsAide: "Höchstens {n} Zeichen.",
    envoyer: "Meldung senden", envoi: "Wird gesendet…", annuler: "Abbrechen", fermer: "Schließen",
    discret: "Die gemeldete Person erfährt nicht, dass du es warst.",
    merci: "Danke. Deine Meldung ist beim Pacevo-Team angekommen, das sie prüfen wird.",
    deja: "Du hast diesen Inhalt bereits gemeldet: Das Pacevo-Team prüft ihn.",
    contact: "Kontakt:",
    erreurs: {
      trop: "Zu viele Meldungen auf einmal: Versuch es später noch einmal.",
      introuvable: "Dieser Inhalt existiert nicht mehr oder ist nicht mehr sichtbar.",
      soi_meme: "Eigene Inhalte kann man nicht melden.",
      pas_encore: "Das Melden ist noch nicht aktiviert. Schreib uns bis dahin an {email}.",
      panne: "Melden gerade nicht möglich, versuch es gleich noch einmal.",
      invalide: "Wähle einen Grund.",
      reseau: "Keine Verbindung, versuch es noch einmal.",
      non_authentifie: "Melde dich an, um diesen Inhalt zu melden, oder schreib uns an {email}.",
    },
  },
  es: {
    signaler: "Denunciar",
    titre: { post: "Denunciar esta publicación", commentaire: "Denunciar este comentario", message: "Denunciar este mensaje", club: "Denunciar este club", defi: "Denunciar este reto", profil: "Denunciar este perfil", seance: "Denunciar esta sesión", photo: "Denunciar esta foto", avis: "Denunciar esta opinión" },
    pourquoi: "¿Por qué lo denuncias?",
    motifs: { harcelement: "Acoso o intimidación", haine: "Discurso de odio o discriminatorio", sexuel: "Contenido sexual o desnudos", violence: "Violencia o amenaza", spam: "Spam o estafa", autre: "Otra cosa" },
    precisions: "Detalles (opcional)",
    precisionsAide: "{n} caracteres como máximo.",
    envoyer: "Enviar la denuncia", envoi: "Enviando…", annuler: "Cancelar", fermer: "Cerrar",
    discret: "La persona denunciada no sabrá que fuiste tú.",
    merci: "Gracias. Tu denuncia se ha enviado al equipo de Pacevo, que la revisará.",
    deja: "Ya denunciaste este contenido: el equipo de Pacevo lo está revisando.",
    contact: "Contacto:",
    erreurs: {
      trop: "Demasiadas denuncias seguidas: inténtalo de nuevo más tarde.",
      introuvable: "Este contenido ya no existe o ya no es visible.",
      soi_meme: "No puedes denunciar tu propio contenido.",
      pas_encore: "La denuncia aún no está activada. Mientras tanto, escríbenos a {email}.",
      panne: "Denuncia imposible por el momento, inténtalo de nuevo en un instante.",
      invalide: "Elige un motivo.",
      reseau: "Sin conexión, inténtalo de nuevo.",
      non_authentifie: "Inicia sesión para denunciar este contenido, o escríbenos a {email}.",
    },
  },
  pt: {
    signaler: "Denunciar",
    titre: { post: "Denunciar esta publicação", commentaire: "Denunciar este comentário", message: "Denunciar esta mensagem", club: "Denunciar este clube", defi: "Denunciar este desafio", profil: "Denunciar este perfil", seance: "Denunciar esta sessão", photo: "Denunciar esta foto", avis: "Denunciar esta avaliação" },
    pourquoi: "Porque estás a denunciar?",
    motifs: { harcelement: "Assédio ou intimidação", haine: "Discurso de ódio ou discriminatório", sexuel: "Conteúdo sexual ou nudez", violence: "Violência ou ameaça", spam: "Spam ou burla", autre: "Outra coisa" },
    precisions: "Detalhes (opcional)",
    precisionsAide: "No máximo {n} caracteres.",
    envoyer: "Enviar a denúncia", envoi: "A enviar…", annuler: "Cancelar", fermer: "Fechar",
    discret: "A pessoa denunciada não vai saber que foste tu.",
    merci: "Obrigado. A tua denúncia foi enviada à equipa Pacevo, que a vai analisar.",
    deja: "Já denunciaste este conteúdo: a equipa Pacevo está a analisá-lo.",
    contact: "Contacto:",
    erreurs: {
      trop: "Demasiadas denúncias seguidas: tenta novamente daqui a pouco.",
      introuvable: "Este conteúdo já não existe ou já não está visível.",
      soi_meme: "Não podes denunciar o teu próprio conteúdo.",
      pas_encore: "A denúncia ainda não está ativa. Entretanto, escreve-nos para {email}.",
      panne: "Denúncia impossível de momento, tenta novamente daqui a instantes.",
      invalide: "Escolhe um motivo.",
      reseau: "Sem ligação, tenta novamente.",
      non_authentifie: "Inicia sessão para denunciar este conteúdo, ou escreve-nos para {email}.",
    },
  },
};
