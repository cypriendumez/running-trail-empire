"use client";

/**
 * LA MESSAGERIE, EN MESSAGES PRIVÉS — refaite le 30/09/2026, puis « façon Instagram » le 06/12/2026.
 *
 * Cyprien (30/09) : « ça fait trop formel, boîte mail pro ; fais plutôt en mode Instagram ».
 * Puis (06/12) : « tu penses pas faire mieux ? est-ce que c'est intuitif ? un peu dans le style
 * Instagram ». Ce qui a changé ce jour-là :
 *  · les AMIS en rangée d'avatars en haut (comme les notes d'Instagram), la liste en dessous ne
 *    montre que les conversations qui existent (coach épinglé) — plus de lignes vides ;
 *  · une pastille et un nom en gras sur la conversation qui a du nouveau ;
 *  · les bulles par PAQUETS (même auteur, moins de 5 min) : coins resserrés, avatar une fois ;
 *    l'heure en repère centré quand le fil fait une pause, plus sous chaque bulle ;
 *  · on TOUCHE une bulle pour Copier / Supprimer / Signaler : les corbeilles toujours visibles
 *    encombraient chaque ligne sur téléphone ;
 *  · le message apparaît AUSSITÔT (« Envoi… » puis « Envoyé ») ; un refus (grossièreté, plus
 *    ami) le retire, rend le texte au champ et dit pourquoi, sous le champ ;
 *  · le fil se met à jour TOUT SEUL (toutes les 8 s quand l'onglet est visible) : il fallait
 *    recharger la page pour voir la réponse d'un ami ;
 *  · une conversation avec quelqu'un qui n'est plus un ami le dit, au lieu d'un champ qui échoue.
 *
 * Inchangé : Entrée envoie, Maj+Entrée va à la ligne ; brouillon gardé par conversation ;
 * suppression rattrapable (« Annuler ») ; chaque message au coach part aussi dans sa boîte mail.
 */
import { useState, useRef, useEffect, useMemo, useCallback, Fragment } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { Loader2, Paperclip, Trash2, FileText, X, Mail, Search, GraduationCap, ChevronLeft, Copy, MoreHorizontal, UserPlus, MessageCircle, Ban } from "lucide-react";
import { timeAgo } from "@/lib/utils/time";
import { useFuseau } from "@/lib/time/FuseauProvider";
import { formatInstant, jourCivil } from "@/lib/time/fuseau";
import { useT } from "@/lib/i18n/LanguageProvider";
import { EDITEUR } from "@/lib/brand/editeur";
import { BoutonSignaler } from "@/components/moderation/BoutonSignaler";
import { ACCEPT_FICHIERS } from "@/lib/upload/sniff";
import { COACH, MAX_MESSAGE, fusionner, memePaquet, repereHoraire, codeEchec, decouperLiens, type Attachment, type Msg } from "@/lib/messages/conversation";
import { erreurServeur, messageApi } from "@/lib/i18n/erreurServeur";
import { useAppliNative } from "@/lib/natif/useAppli";
import { cibleLien } from "@/lib/natif/liens";

export type { Attachment, Msg };

const brouillonCle = (conv: string) => `rte:draft:${conv}`;
/** Cadence du rafraîchissement en direct, onglet visible. */
const RAFRAICHIR_MS = 8000;
/** Un message « envoi… » à l'écran : identifiant provisoire, inconnu de la base. */
const estProvisoire = (id: string) => id.startsWith("tmp-");

// ── i18n local (5 langues). ─────────────────────────────────────────────────
const M: Record<string, Record<string, string>> = {
  fr: {
    "titre": "Messages", "searchPh": "Rechercher un abonné", "coachYou": "Ton coach", "sla": "Répond sous 24-48 h",
    "amis": "Tes amis", "amisVides": "Aucun ami pour l'instant. Pour écrire à quelqu'un, chacun doit suivre l'autre : cherche un de tes abonnés ci-dessus et suis-le en retour.",
    "toi": "Toi", "ami": "Ami", "retour": "Retour", "aujourdhui": "Aujourd'hui", "hier": "Hier",
    "vide.coach": "Une question, un imprévu, une douleur, un objectif ? Écris à ton coach, il te répond ici.",
    "vide.ami": "Écris le premier message à {nom}.",
    "ecrire": "Écris un message…", "envoyer": "Envoyer", "joindre": "Joindre un fichier", "pj": "Pièce jointe",
    "suppr": "Supprimer", "supprime": "Message supprimé", "annuler": "Annuler",
    "mail": "Écrire par e-mail", "mailNote": "Tes messages au coach arrivent aussi directement dans sa boîte mail.",
    "messages": "Messages", "copier": "Copier", "copie": "Message copié", "envoye": "Envoyé", "envoi": "Envoi…",
    "plusAmi": "{nom} et toi ne vous suivez plus l'un l'autre : tu ne peux plus lui écrire. Pour reprendre la conversation, suis {nom} depuis son profil ; tu pourras lui écrire dès qu'il ou elle te suivra en retour.",
    "erreurLecture": "Tes messages n'ont pas pu être chargés. Recharge la page dans un instant.",
    "profil": "Voir le profil", "supprFail": "Suppression impossible, le message est revenu", "restFail": "Restauration impossible",
    "actions": "Actions sur le message", "nonLu": "Nouveau",
    "reseau": "Abonnés et abonnements", "teSuit": "Te suit", "tuSuis": "Tu le suis", "demande": "Demande envoyée",
    "aucunResultat": "Personne de ce nom parmi tes abonnés et abonnements.",
    "suivreRetour": "Suivre en retour pour écrire", "suivreEchec": "Suivi impossible pour l'instant, réessaie.",
    "attenteRetour": "{nom} doit te suivre en retour pour que tu puisses lui écrire.",
    "attenteDemande": "Ta demande à {nom} attend sa réponse : tu pourras lui écrire dès qu'elle sera acceptée.",
    "accueil.titre": "Tes messages", "accueil.texte": "Cherche un de tes abonnés en haut pour lui écrire, ou touche un ami.",
    "trouverAmis": "Trouver des amis", "amisEchec": "Tes abonnés n'ont pas pu être chargés.", "reessayer": "Réessayer", "chargement": "Chargement…",
    "suggestions": "Suggestions",
    "bloquer": "Bloquer", "bloquerConfirme": "Bloquer {nom} ? Plus aucun message ne passera entre {nom} et toi, et cette conversation disparaîtra.", "bloqueOk": "{nom} est bloqué(e).", "bloquerEchec": "Blocage impossible pour l'instant, réessaie.", "bloqueFil": "Tu as bloqué {nom} : plus aucun message ne passe entre {nom} et toi. Tu peux le ou la débloquer dans tes réglages de confidentialité.",
    "e.vide": "Écris un message ou joins un fichier.", "e.trop_long": "Message trop long ({max} caractères au plus).", "e.invalide": "Message illisible, réessaie.", "e.grossierete": "Message refusé : « {mot} » n'a pas sa place ici.", "e.grossiereteSansMot": "Message refusé : il contient une grossièreté.", "e.pas_ami": "Tu ne peux pas écrire à cette personne : chacun doit suivre l'autre.", "e.cadence": "Tu envoies beaucoup de messages d'un coup : patiente une minute.", "e.panne": "Envoi momentanément impossible : ton message est resté dans le champ, réessaie dans un instant.", "e.introuvable": "Ce message n'existe plus.", "e.horsLigne": "Pas de réseau : ton message est resté dans le champ, il partira quand tu le renverras.",
    "t.upFail": "Envoi du fichier échoué", "t.upErr": "Fichier impossible à envoyer", "t.fail": "Échec", "t.sendErr": "Envoi impossible",
  },
  en: {
    "titre": "Messages", "searchPh": "Search your followers", "coachYou": "Your coach", "sla": "Replies within 24-48 h",
    "amis": "Your friends", "amisVides": "No friends yet. To chat, follow each other: search one of your followers above and follow them back.",
    "toi": "You", "ami": "Friend", "retour": "Back", "aujourdhui": "Today", "hier": "Yesterday",
    "vide.coach": "A question, a hiccup, an ache, a goal? Write to your coach — the reply lands here.",
    "vide.ami": "Send the first message to {nom}.",
    "ecrire": "Write a message…", "envoyer": "Send", "joindre": "Attach a file", "pj": "Attachment",
    "suppr": "Delete", "supprime": "Message deleted", "annuler": "Undo",
    "mail": "Write by email", "mailNote": "Your messages to the coach also land straight in their inbox.",
    "messages": "Messages", "copier": "Copy", "copie": "Message copied", "envoye": "Sent", "envoi": "Sending…",
    "plusAmi": "You and {nom} no longer follow each other: you can't write to them anymore. To pick the conversation back up, follow {nom} from their profile; you can write again as soon as they follow you back.",
    "erreurLecture": "Your messages couldn't be loaded. Reload the page in a moment.",
    "profil": "View profile", "supprFail": "Couldn't delete — the message is back", "restFail": "Couldn't restore",
    "actions": "Message actions", "nonLu": "New",
    "reseau": "Followers and following", "teSuit": "Follows you", "tuSuis": "You follow", "demande": "Request sent",
    "aucunResultat": "Nobody by that name among your followers and following.",
    "suivreRetour": "Follow back to write", "suivreEchec": "Couldn't follow right now, try again.",
    "attenteRetour": "{nom} needs to follow you back before you can chat.",
    "attenteDemande": "Your request to {nom} is awaiting a reply: you can chat as soon as it's accepted.",
    "accueil.titre": "Your messages", "accueil.texte": "Search one of your followers above to write to them, or tap a friend.",
    "trouverAmis": "Find friends", "amisEchec": "Your followers couldn't be loaded.", "reessayer": "Try again", "chargement": "Loading…",
    "suggestions": "Suggestions",
    "bloquer": "Block", "bloquerConfirme": "Block {nom}? You won't be able to message each other, and this conversation will disappear.", "bloqueOk": "{nom} is blocked.", "bloquerEchec": "Couldn't block right now, try again.", "bloqueFil": "You blocked {nom}: you can no longer message each other. You can unblock them in your privacy settings.",
    "e.vide": "Write a message or attach a file.", "e.trop_long": "Message too long ({max} characters max).", "e.invalide": "Message could not be read, try again.", "e.grossierete": "Message rejected: “{mot}” has no place here.", "e.grossiereteSansMot": "Message rejected: it contains a swear word.", "e.pas_ami": "You can't write to this person: you need to follow each other.", "e.cadence": "You are sending a lot of messages at once: wait a minute.", "e.panne": "Sending is temporarily unavailable: your message stayed in the box, try again in a moment.", "e.introuvable": "This message no longer exists.", "e.horsLigne": "No network: your message stayed in the box, it will go when you send it again.",
    "t.upFail": "File upload failed", "t.upErr": "Couldn't upload the file", "t.fail": "Failed", "t.sendErr": "Couldn't send",
  },
  de: {
    "titre": "Nachrichten", "searchPh": "Follower suchen", "coachYou": "Dein Coach", "sla": "Antwortet innerhalb von 24-48 h",
    "amis": "Deine Freunde", "amisVides": "Noch keine Freunde. Um euch zu schreiben, müsst ihr euch gegenseitig folgen: Suche oben einen deiner Follower und folge ihm zurück.",
    "toi": "Du", "ami": "Freund", "retour": "Zurück", "aujourdhui": "Heute", "hier": "Gestern",
    "vide.coach": "Eine Frage, etwas Unvorhergesehenes, ein Schmerz, ein Ziel? Schreib deinem Coach — die Antwort kommt hier an.",
    "vide.ami": "Schreib {nom} die erste Nachricht.",
    "ecrire": "Nachricht schreiben…", "envoyer": "Senden", "joindre": "Datei anhängen", "pj": "Anhang",
    "suppr": "Löschen", "supprime": "Nachricht gelöscht", "annuler": "Rückgängig",
    "mail": "Per E-Mail schreiben", "mailNote": "Deine Nachrichten an den Coach landen auch direkt in seinem Postfach.",
    "messages": "Nachrichten", "copier": "Kopieren", "copie": "Nachricht kopiert", "envoye": "Gesendet", "envoi": "Wird gesendet…",
    "plusAmi": "Du und {nom} folgt euch nicht mehr gegenseitig: Du kannst {nom} nicht mehr schreiben. Um das Gespräch fortzusetzen, folge {nom} über das Profil; du kannst wieder schreiben, sobald {nom} dir zurückfolgt.",
    "erreurLecture": "Deine Nachrichten konnten nicht geladen werden. Lade die Seite gleich neu.",
    "profil": "Profil ansehen", "supprFail": "Löschen nicht möglich — die Nachricht ist zurück", "restFail": "Wiederherstellen nicht möglich",
    "actions": "Aktionen zur Nachricht", "nonLu": "Neu",
    "reseau": "Follower und Gefolgte", "teSuit": "Folgt dir", "tuSuis": "Du folgst", "demande": "Anfrage gesendet",
    "aucunResultat": "Niemand mit diesem Namen unter deinen Followern und Gefolgten.",
    "suivreRetour": "Zurückfolgen, um zu schreiben", "suivreEchec": "Folgen gerade nicht möglich, versuch es erneut.",
    "attenteRetour": "{nom} muss dir zurückfolgen, damit ihr schreiben könnt.",
    "attenteDemande": "Deine Anfrage an {nom} wartet auf Antwort. Sobald sie angenommen ist, könnt ihr euch schreiben.",
    "accueil.titre": "Deine Nachrichten", "accueil.texte": "Suche oben einen deiner Follower, um ihm zu schreiben, oder tippe auf einen Freund.",
    "trouverAmis": "Freunde finden", "amisEchec": "Deine Follower konnten nicht geladen werden.", "reessayer": "Erneut versuchen", "chargement": "Wird geladen…",
    "suggestions": "Vorschläge",
    "bloquer": "Blockieren", "bloquerConfirme": "{nom} blockieren? Du und {nom} könnt euch nicht mehr schreiben, und diese Unterhaltung verschwindet.", "bloqueOk": "{nom} ist blockiert.", "bloquerEchec": "Blockieren gerade nicht möglich, versuch es noch einmal.", "bloqueFil": "Du hast {nom} blockiert: Du und {nom} könnt euch nicht mehr schreiben. Du kannst die Blockierung in deinen Datenschutzeinstellungen aufheben.",
    "e.vide": "Schreib eine Nachricht oder hänge eine Datei an.", "e.trop_long": "Nachricht zu lang (höchstens {max} Zeichen).", "e.invalide": "Nachricht nicht lesbar, versuch es noch einmal.", "e.grossierete": "Nachricht abgelehnt: „{mot}“ hat hier keinen Platz.", "e.grossiereteSansMot": "Nachricht abgelehnt, weil sie ein Schimpfwort enthält.", "e.pas_ami": "Du kannst dieser Person nicht schreiben, solange ihr euch nicht gegenseitig folgt.", "e.cadence": "Du sendest viele Nachrichten auf einmal: Warte eine Minute.", "e.panne": "Senden gerade nicht möglich: Deine Nachricht ist im Feld geblieben, versuch es gleich noch einmal.", "e.introuvable": "Diese Nachricht gibt es nicht mehr.", "e.horsLigne": "Kein Netz: Deine Nachricht ist im Feld geblieben und geht raus, wenn du sie erneut sendest.",
    "t.upFail": "Datei-Upload fehlgeschlagen", "t.upErr": "Datei konnte nicht hochgeladen werden", "t.fail": "Fehlgeschlagen", "t.sendErr": "Senden nicht möglich",
  },
  es: {
    "titre": "Mensajes", "searchPh": "Buscar un seguidor", "coachYou": "Tu coach", "sla": "Responde en 24-48 h",
    "amis": "Tus amigos", "amisVides": "Aún no tienes amigos. Para escribiros, seguíos mutuamente: busca arriba a uno de tus seguidores y síguelo de vuelta.",
    "toi": "Tú", "ami": "Amigo", "retour": "Volver", "aujourdhui": "Hoy", "hier": "Ayer",
    "vide.coach": "¿Una pregunta, un imprevisto, un dolor, un objetivo? Escribe a tu coach: la respuesta llega aquí.",
    "vide.ami": "Envía el primer mensaje a {nom}.",
    "ecrire": "Escribe un mensaje…", "envoyer": "Enviar", "joindre": "Adjuntar un archivo", "pj": "Archivo adjunto",
    "suppr": "Eliminar", "supprime": "Mensaje eliminado", "annuler": "Deshacer",
    "mail": "Escribir por e-mail", "mailNote": "Tus mensajes al coach también llegan directamente a su correo.",
    "messages": "Mensajes", "copier": "Copiar", "copie": "Mensaje copiado", "envoye": "Enviado", "envoi": "Enviando…",
    "plusAmi": "{nom} y tú ya no os seguís mutuamente: no puedes escribirle. Para retomar la conversación, sigue a {nom} desde su perfil; podrás escribirle en cuanto te siga de vuelta.",
    "erreurLecture": "No se pudieron cargar tus mensajes. Recarga la página en un momento.",
    "profil": "Ver perfil", "supprFail": "No se pudo eliminar: el mensaje ha vuelto", "restFail": "No se pudo restaurar",
    "actions": "Acciones del mensaje", "nonLu": "Nuevo",
    "reseau": "Seguidores y seguidos", "teSuit": "Te sigue", "tuSuis": "Lo sigues", "demande": "Solicitud enviada",
    "aucunResultat": "Nadie con ese nombre entre tus seguidores y seguidos.",
    "suivreRetour": "Seguir de vuelta para escribir", "suivreEchec": "No se pudo seguir ahora, inténtalo de nuevo.",
    "attenteRetour": "{nom} tiene que seguirte de vuelta para que podáis escribiros.",
    "attenteDemande": "Tu solicitud a {nom} espera respuesta: podréis escribiros en cuanto la acepte.",
    "accueil.titre": "Tus mensajes", "accueil.texte": "Busca arriba a uno de tus seguidores para escribirle, o toca a un amigo.",
    "trouverAmis": "Encontrar amigos", "amisEchec": "No se pudieron cargar tus seguidores.", "reessayer": "Reintentar", "chargement": "Cargando…",
    "suggestions": "Sugerencias",
    "bloquer": "Bloquear", "bloquerConfirme": "¿Bloquear a {nom}? No podréis escribiros y esta conversación desaparecerá.", "bloqueOk": "{nom} está bloqueado/a.", "bloquerEchec": "No se puede bloquear ahora mismo, inténtalo de nuevo.", "bloqueFil": "Has bloqueado a {nom}: ya no podéis escribiros. Puedes desbloquearlo/a en tus ajustes de privacidad.",
    "e.vide": "Escribe un mensaje o adjunta un archivo.", "e.trop_long": "Mensaje demasiado largo ({max} caracteres como máximo).", "e.invalide": "No se pudo leer el mensaje, inténtalo de nuevo.", "e.grossierete": "Mensaje rechazado: «{mot}» no tiene cabida aquí.", "e.grossiereteSansMot": "Mensaje rechazado: contiene una palabrota.", "e.pas_ami": "No puedes escribir a esta persona: tenéis que seguiros mutuamente.", "e.cadence": "Estás enviando muchos mensajes seguidos: espera un minuto.", "e.panne": "Envío no disponible por ahora: tu mensaje sigue en el campo, inténtalo en un momento.", "e.introuvable": "Este mensaje ya no existe.", "e.horsLigne": "Sin red: tu mensaje sigue en el campo, saldrá cuando lo vuelvas a enviar.",
    "t.upFail": "Error al subir el archivo", "t.upErr": "No se pudo subir el archivo", "t.fail": "Error", "t.sendErr": "No se pudo enviar",
  },
  pt: {
    "titre": "Mensagens", "searchPh": "Pesquisar um seguidor", "coachYou": "O teu coach", "sla": "Responde em 24-48 h",
    "amis": "Os teus amigos", "amisVides": "Ainda sem amigos. Para conversarem, sigam-se mutuamente: pesquisa acima um dos teus seguidores e segue-o de volta.",
    "toi": "Tu", "ami": "Amigo", "retour": "Voltar", "aujourdhui": "Hoje", "hier": "Ontem",
    "vide.coach": "Uma pergunta, um imprevisto, uma dor, um objetivo? Escreve ao teu coach — a resposta chega aqui.",
    "vide.ami": "Envia a primeira mensagem a {nom}.",
    "ecrire": "Escreve uma mensagem…", "envoyer": "Enviar", "joindre": "Anexar um ficheiro", "pj": "Anexo",
    "suppr": "Eliminar", "supprime": "Mensagem eliminada", "annuler": "Anular",
    "mail": "Escrever por e-mail", "mailNote": "As tuas mensagens ao coach também chegam diretamente à caixa de correio dele.",
    "messages": "Mensagens", "copier": "Copiar", "copie": "Mensagem copiada", "envoye": "Enviada", "envoi": "A enviar…",
    "plusAmi": "Tu e {nom} já não se seguem mutuamente: não podes escrever-lhe. Para retomar a conversa, segue {nom} a partir do perfil; poderás escrever-lhe assim que te seguir de volta.",
    "erreurLecture": "Não foi possível carregar as tuas mensagens. Recarrega a página daqui a pouco.",
    "profil": "Ver perfil", "supprFail": "Não foi possível eliminar — a mensagem voltou", "restFail": "Não foi possível restaurar",
    "actions": "Ações da mensagem", "nonLu": "Nova",
    "reseau": "Seguidores e a seguir", "teSuit": "Segue-te", "tuSuis": "Segues", "demande": "Pedido enviado",
    "aucunResultat": "Ninguém com esse nome entre os teus seguidores e quem segues.",
    "suivreRetour": "Seguir de volta para escrever", "suivreEchec": "Não foi possível seguir agora, tenta de novo.",
    "attenteRetour": "{nom} tem de te seguir de volta para poderem conversar.",
    "attenteDemande": "O teu pedido a {nom} aguarda resposta: podem conversar assim que for aceite.",
    "accueil.titre": "As tuas mensagens", "accueil.texte": "Pesquisa acima um dos teus seguidores para lhe escrever, ou toca num amigo.",
    "trouverAmis": "Encontrar amigos", "amisEchec": "Não foi possível carregar os teus seguidores.", "reessayer": "Tentar de novo", "chargement": "A carregar…",
    "suggestions": "Sugestões",
    "bloquer": "Bloquear", "bloquerConfirme": "Bloquear {nom}? Deixarão de poder escrever-se e esta conversa vai desaparecer.", "bloqueOk": "{nom} está bloqueado/a.", "bloquerEchec": "Não é possível bloquear agora, tenta novamente.", "bloqueFil": "Bloqueaste {nom}: já não se podem escrever. Podes desbloquear nas definições de privacidade.",
    "e.vide": "Escreve uma mensagem ou anexa um ficheiro.", "e.trop_long": "Mensagem demasiado longa ({max} caracteres no máximo).", "e.invalide": "Não foi possível ler a mensagem, tenta de novo.", "e.grossierete": "Mensagem recusada: «{mot}» não tem lugar aqui.", "e.grossiereteSansMot": "Mensagem recusada: contém um palavrão.", "e.pas_ami": "Não podes escrever a esta pessoa: têm de se seguir mutuamente.", "e.cadence": "Estás a enviar muitas mensagens de uma vez: espera um minuto.", "e.panne": "Envio indisponível de momento: a tua mensagem ficou no campo, tenta daqui a pouco.", "e.introuvable": "Esta mensagem já não existe.", "e.horsLigne": "Sem rede: a tua mensagem ficou no campo, segue quando a voltares a enviar.",
    "t.upFail": "Falha no envio do ficheiro", "t.upErr": "Não foi possível enviar o ficheiro", "t.fail": "Falhou", "t.sendErr": "Não foi possível enviar",
  },
};

/** « 2026-09-30 » d'un horodatage, en heure locale — la clé des séparateurs de jour. */

type Ami = { id: string; nom: string; avatar?: string | null };
/** Un abonné ou un abonnement : on le TROUVE ici ; écrire reste réservé aux amis (suivi réciproque). */
type Proche = Ami & { ilMeSuit: boolean; jeSuis: "accepted" | "pending" | null; ami: boolean };

/** La conversation à ouvrir d'emblée : la plus récente ; "" (coach) seulement s'il y a un historique. */
const premiereConversation = (msgs: Msg[]) => {
  const dernier = msgs.filter((m) => !m.deleted).sort((a, b) => b.ts.localeCompare(a.ts))[0];
  return !dernier || (dernier.avec ?? COACH) === COACH ? "" : dernier.avec!;
};

function Avatar({ coach, nom, src, taille = "md", anneau }: { coach?: boolean; nom?: string; src?: string | null; taille?: "xs" | "sm" | "md" | "lg"; anneau?: boolean }) {
  const t = { xs: "h-7 w-7 text-xs", sm: "h-9 w-9 text-sm", md: "h-14 w-14 text-lg", lg: "h-20 w-20 text-2xl" }[taille];
  const icone = { xs: "h-3.5 w-3.5", sm: "h-4 w-4", md: "h-6 w-6", lg: "h-8 w-8" }[taille];
  const rond = coach
    ? <span className={`flex flex-shrink-0 items-center justify-center rounded-full bg-emerald-600 text-white ${t}`}><GraduationCap className={icone} /></span>
    : src
      // eslint-disable-next-line @next/next/no-img-element
      ? <img src={src} alt="" className={`flex-shrink-0 rounded-full bg-zinc-100 object-cover ${t}`} />
      : <span className={`flex flex-shrink-0 items-center justify-center rounded-full bg-zinc-900 font-semibold text-white ${t}`}>{(nom || "?").trim().charAt(0).toUpperCase()}</span>;
  // L'anneau dégradé d'Instagram, ici aux couleurs de Pacevo : il signale du NOUVEAU.
  return anneau
    ? <span className="flex-shrink-0 rounded-full bg-gradient-to-tr from-emerald-400 via-teal-500 to-sky-500 p-[2px]"><span className="block rounded-full bg-white p-[2px]">{rond}</span></span>
    : rond;
}

export function MessageThread({ initial, lectureEnEchec = false }: { initial: Msg[]; lectureEnEchec?: boolean }) {
  const { lang } = useT();
  // ⚠️ Le premier fil s'ouvre DÈS le rendu serveur : ses heures doivent s'y écrire dans le fuseau
  // du coureur, pas dans celui du serveur (UTC), sinon React #418 (constaté le 06/12/2026).
  const tz = useFuseau();
  const d = M[lang] ?? M.fr;
  const tr = (k: string, p?: Record<string, string>) => { let s = d[k] ?? M.fr[k] ?? k; for (const [c, v] of Object.entries(p ?? {})) s = s.split(`{${c}}`).join(v); return s; };
  const [msgs, setMsgs] = useState<Msg[]>(initial);
  const [query, setQuery] = useState("");
  /** La conversation ouverte : "" = le coach (historique seulement), sinon l'identifiant de l'ami. */
  const [aQui, setAQui] = useState<string>(() => premiereConversation(initial));
  /** Sur téléphone : la liste OU la conversation, comme Instagram. */
  const [ouverte, setOuverte] = useState(false);
  const [body, setBody] = useState("");
  const [pending, setPending] = useState<Attachment[]>([]);
  const [sending, setSending] = useState(false);
  /**
   * ⚠️ LE VERROU DU DOUBLE ENVOI EST UNE RÉFÉRENCE, PAS UN ÉTAT (16/12/2026). `sending` ne
   * change qu'au rendu suivant : deux appuis rapides (ou Entrée puis le bouton) voyaient tous
   * deux `false` et envoyaient deux fois le même message.
   */
  const envoiRef = useRef(false);
  const [uploading, setUploading] = useState(false);
  /** Pourquoi le dernier envoi a été refusé — affiché SOUS le champ, là où l'on regarde. */
  const [erreur, setErreur] = useState("");
  /** La bulle touchée, dont on montre l'heure et les actions. */
  const [choisi, setChoisi] = useState<string | null>(null);
  const [, setTick] = useState(0);
  const fileRef = useRef<HTMLInputElement>(null);
  const filRef = useRef<HTMLDivElement>(null);
  const saisieRef = useRef<HTMLTextAreaElement>(null);
  /** Suppressions / restaurations pas encore confirmées : le rafraîchissement ne les écrase pas. */
  const enCoursRef = useRef<Set<string>>(new Set());
  /** Dans l'appli, un lien vers Pacevo (pièce jointe, page du site) reste dans l'appli : en
   *  nouvel onglet, Capacitor l'ouvrirait dans Safari, sans la session (`src/lib/natif/liens.ts`). */
  const natif = useAppliNative();
  const conv = aQui || COACH;

  // ⚠️ LA LISTE VIENT DU SERVEUR, ET LE DROIT D'ÉCRIRE Y EST REVÉRIFIÉ. Ce qu'on
  // affiche ici n'est qu'un confort : la route refuse un destinataire non réciproque,
  // qu'il soit dans cette liste ou non.
  const [amis, setAmis] = useState<Ami[]>([]);
  /** Mes abonnés et abonnements : ce que la barre de recherche trouve (06/12/2026). */
  const [reseau, setReseau] = useState<Proche[]>([]);
  /** La liste d'amis a-t-elle VRAIMENT été lue ? Sans elle, on ne conclut pas « plus ami ». */
  const [amisLus, setAmisLus] = useState(false);
  /** La liste n'a pas pu être lue : on le DIT (et on propose de réessayer), pas de roue sans fin. */
  const [amisEchec, setAmisEchec] = useState(false);
  const [suivi, setSuivi] = useState(false);
  const chargerAmis = useCallback(async () => {
    try {
      const r = await fetch("/api/social/amis", { cache: "no-store" });
      if (!r.ok) { setAmisEchec(true); return false; }
      const j = await r.json() as { amis?: Ami[]; reseau?: Proche[] };
      setAmis(Array.isArray(j.amis) ? j.amis : []);
      setReseau(Array.isArray(j.reseau) ? j.reseau : []);
      setAmisLus(true); setAmisEchec(false);
      return true;
    } catch { setAmisEchec(true); return false; /* les conversations déjà là doivent rester lisibles même si cette liste échoue */ }
  }, []);
  useEffect(() => { void chargerAmis(); }, [chargerAmis]);

  // ── En direct : le fil se met à jour tout seul, onglet visible. ──────────────
  const rafraichir = useCallback(async () => {
    try {
      const r = await fetch("/api/messages", { cache: "no-store" });
      if (!r.ok) return; // une panne garde l'écran tel quel, on réessaie au prochain tour
      const j = await r.json() as { msgs?: Msg[] };
      if (Array.isArray(j.msgs)) setMsgs((ecran) => fusionner(ecran, j.msgs!, enCoursRef.current));
    } catch { /* hors ligne : prochain tour */ }
  }, []);
  useEffect(() => {
    const tour = () => { if (document.visibilityState === "visible") void rafraichir(); };
    const i = setInterval(tour, RAFRAICHIR_MS);
    document.addEventListener("visibilitychange", tour);
    return () => { clearInterval(i); document.removeEventListener("visibilitychange", tour); };
  }, [rafraichir]);

  // « il y a 3 min » se rafraîchit chaque minute.
  useEffect(() => { const i = setInterval(() => setTick((t) => t + 1), 60000); return () => clearInterval(i); }, []);
  // Le brouillon est gardé PAR conversation, et revient quand on la rouvre.
  useEffect(() => {
    try { setBody(localStorage.getItem(brouillonCle(conv)) ?? ""); } catch { setBody(""); }
    setPending([]); setErreur(""); setChoisi(null);
  }, [conv]);
  useEffect(() => {
    try { if (body.trim()) localStorage.setItem(brouillonCle(conv), body); else localStorage.removeItem(brouillonCle(conv)); } catch { /* navigation privée */ }
  }, [body, conv]);

  const visibles = msgs.filter((m) => !m.deleted);
  const amiDe = (id: string) => amis.find((a) => a.id === id);
  const procheDe = (id: string) => reseau.find((p) => p.id === id);
  const nomDe = (id: string) => amiDe(id)?.nom ?? procheDe(id)?.nom ?? visibles.find((m) => m.avec === id && m.avecNom)?.avecNom ?? d["ami"];
  /** Il y a déjà eu des échanges avec le coach : on garde ce fil lisible, rien d'autre. */
  const coachAHistorique = visibles.some((m) => (m.avec ?? COACH) === COACH);

  // Les conversations qui EXISTENT, la plus récente d'abord. ⚠️ « TON COACH » N'EST PLUS ÉPINGLÉ
  // (Cyprien, 06/12/2026 : « enlève le Ton coach, ici il faut juste que des amis puissent
  // parler ») : son fil n'apparaît que chez un coureur qui a déjà échangé avec lui, pour ne
  // pas faire disparaître un historique. Les amis sans message sont dans la rangée du haut.
  const conversations = useMemo(() => {
    const q = query.trim().toLowerCase();
    const ids = new Set<string>(visibles.map((m) => m.avec ?? COACH));
    return [...ids].map((id) => {
      const fil = visibles.filter((m) => (m.avec ?? COACH) === id);
      return { id, nom: id === COACH ? d["coachYou"] : nomDe(id), dernier: fil.at(-1) ?? null, nonLu: fil.some((m) => m.nonLu) };
    })
      .filter((c) => !q || c.nom.toLowerCase().includes(q) || visibles.some((m) => (m.avec ?? COACH) === c.id && m.body.toLowerCase().includes(q)))
      .sort((a, b) => (b.dernier?.ts ?? "").localeCompare(a.dernier?.ts ?? ""));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [msgs, amis, reseau, query, lang]);
  /** La recherche « façon Instagram » : mes abonnés et abonnements dont le nom correspond. */
  const trouves = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    return reseau.filter((p) => p.nom.toLowerCase().includes(q))
      // Les amis d'abord (on peut leur écrire tout de suite), puis les abonnés, puis le reste.
      .sort((a, b) => Number(b.ami) - Number(a.ami) || Number(b.ilMeSuit) - Number(a.ilMeSuit) || a.nom.localeCompare(b.nom))
      .slice(0, 20);
  }, [reseau, query]);
  const amisFiltres = amis.filter((a) => !query.trim() || a.nom.toLowerCase().includes(query.trim().toLowerCase()));
  const nonLuDe = (id: string) => visibles.some((m) => (m.avec ?? COACH) === id && m.nonLu);

  const fil = visibles.filter((m) => (m.avec ?? COACH) === conv).sort((a, b) => a.ts.localeCompare(b.ts));

  // Ouvrir une conversation, c'est la lire : sa pastille s'éteint.
  useEffect(() => {
    if (!fil.some((m) => m.nonLu)) return;
    if (!ouverte && typeof window !== "undefined" && window.innerWidth < 768) return; // sur téléphone, la liste est devant
    setMsgs((ms) => ms.map((m) => ((m.avec ?? COACH) === conv && m.nonLu ? { ...m, nonLu: undefined } : m)));
  }, [conv, ouverte, fil]);

  // Le fil s'ouvre en bas ; un message qui arrive y ramène, sauf si l'on relit plus haut.
  const nbFil = fil.length;
  const dernierEstMoi = fil.at(-1)?.from === "client";
  useEffect(() => { filRef.current?.scrollTo({ top: filRef.current.scrollHeight }); }, [conv, ouverte]);
  useEffect(() => {
    const el = filRef.current; if (!el) return;
    if (dernierEstMoi || el.scrollHeight - el.scrollTop - el.clientHeight < 160) el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
  }, [nbFil, dernierEstMoi]);

  /**
   * « Suivre en retour » : un abonné que je ne suis pas encore. ⚠️ LA ROUTE EST UNE BASCULE —
   * appelée sur quelqu'un que je suis déjà (ou à qui j'ai demandé), elle me DÉSABONNERAIT.
   * Double garde : le bouton n'existe que pour `jeSuis === null`, ET l'appel passe
   * `seulementSuivre` (la route ne retire alors jamais rien, même si cet écran est périmé).
   */
  const suivreEnRetour = async (id: string) => {
    if (suivi || procheDe(id)?.jeSuis) return;
    setSuivi(true); setErreur("");
    try {
      const r = await fetch("/api/social/follow", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ athleteId: id, seulementSuivre: true }) });
      if (!r.ok) { setErreur(d["suivreEchec"]); return; }
      if (!(await chargerAmis())) setErreur(d["suivreEchec"]);
      else setTimeout(() => saisieRef.current?.focus(), 50);
    } catch { setErreur(d["suivreEchec"]); }
    finally { setSuivi(false); }
  };

  /**
   * BLOQUER depuis la conversation (17/12/2026, audit Apple 1.2) : à côté de « Signaler ». La
   * route coupe les abonnements dans les deux sens ; ici, le fil se ferme à l'écriture tout de
   * suite, et la conversation disparaît au rafraîchissement suivant (`chargerMessages` écarte
   * les comptes bloqués, dans les deux sens).
   * Rien ne disparaît tant que le serveur n'a pas répondu oui.
   */
  const [bloques, setBloques] = useState<Set<string>>(new Set());
  const [blocage, setBlocage] = useState(false);
  const bloquer = async (id: string, nom: string) => {
    if (blocage || !window.confirm(tr("bloquerConfirme", { nom }))) return;
    setBlocage(true);
    try {
      const r = await fetch("/api/social/bloquer", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ athleteId: id, bloquer: true }) });
      const j = await r.json().catch(() => ({})) as { ok?: boolean; bloque?: boolean };
      if (!r.ok || !j.ok || j.bloque !== true) { toast.error(d["bloquerEchec"]); return; }
      setBloques((b) => new Set(b).add(id));
      setChoisi(null);
      toast.success(tr("bloqueOk", { nom }));
      void chargerAmis();
    } catch { toast.error(d["bloquerEchec"]); }
    finally { setBlocage(false); }
  };

  const ouvrir = (id: string) => { setAQui(id === COACH ? "" : id); setOuverte(true); setQuery(""); setTimeout(() => saisieRef.current?.focus(), 50); };

  const onFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0]; if (!f) return;
    setUploading(true);
    try {
      const fd = new FormData(); fd.append("file", f);
      const r = await fetch("/api/upload", { method: "POST", body: fd });
      const j = await r.json();
      if (j.ok) setPending((p) => [...p, { url: j.url, name: j.name, type: j.type }]);
      else toast.error(messageApi(j, lang, d["t.upFail"]));
    } catch { toast.error(d["t.upErr"]); }
    finally { setUploading(false); if (fileRef.current) fileRef.current.value = ""; }
  };

  const doSend = async () => {
    if ((!body.trim() && pending.length === 0) || envoiRef.current) return;
    // Hors ligne : on ne fait pas semblant d'envoyer. Le texte reste dans le champ, on le dit.
    if (typeof navigator !== "undefined" && navigator.onLine === false) { setErreur(d["e.horsLigne"]); return; }
    envoiRef.current = true;
    setSending(true); setErreur("");
    const texte = body, pieces = pending, ici = conv, dest = aQui;
    // Le message apparaît AUSSITÔT (« Envoi… ») ; le champ se vide comme dans toute messagerie.
    const tmp = `tmp-${Date.now()}`;
    setMsgs((m) => [...m, { id: tmp, from: "client", subject: "", body: texte, ts: new Date().toISOString(), attachments: pieces, deleted: false, avec: ici, avecNom: dest ? amis.find((a) => a.id === aQui)?.nom : undefined }]);
    setBody(""); setPending([]);
    if (saisieRef.current) saisieRef.current.style.height = "auto";
    const echec = (raison: string) => {
      // Refusé : la bulle disparaît, le texte revient dans le champ, et on dit POURQUOI.
      setMsgs((m) => m.filter((x) => x.id !== tmp));
      setBody(texte); setPending(pieces); setErreur(raison);
    };
    try {
      // Pas d'objet à remplir : la route le déduit du texte pour l'e-mail du coach.
      const r = await fetch("/api/messages", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ subject: "", body: texte, attachments: pieces, to: aQui || undefined }) });
      const j = await r.json().catch(() => ({})) as { ok?: boolean; id?: string; error?: string; code?: string; mot?: string | null };
      if (r.ok && j.ok && j.id) {
        setMsgs((m) => m.map((x) => (x.id === tmp ? { ...x, id: j.id! } : x)));
        try { localStorage.removeItem(brouillonCle(ici)); } catch { /* */ }
      } else if (r.ok && j.ok) {
        // Parti, mais sans identifiant : le prochain rafraîchissement le remplacera.
        void rafraichir();
      } else {
        // La raison, dans la langue du coureur (la route répond un code, plus une phrase française).
        const code = codeEchec(r.status, j);
        echec(code === "grossierete"
          ? (j.mot ? tr("e.grossierete", { mot: j.mot }) : d["e.grossiereteSansMot"])
          : tr(`e.${code}`, { max: String(MAX_MESSAGE) }));
      }
    } catch { echec(typeof navigator !== "undefined" && navigator.onLine === false ? d["e.horsLigne"] : d["e.panne"]); }
    finally { envoiRef.current = false; setSending(false); }
  };

  // ⚠️ SUPPRIMER ET RESTAURER LISENT LA RÉPONSE (06/12/2026). Un échec laissait le message
  // effacé à l'écran ; il revenait au rechargement, sans un mot.
  const restore = async (id: string) => {
    enCoursRef.current.add(id);
    setMsgs((m) => m.map((x) => x.id === id ? { ...x, deleted: false } : x));
    let ok = false;
    try { ok = (await fetch("/api/messages", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "restore", id }) })).ok; } catch { /* */ }
    if (!ok) { setMsgs((m) => m.map((x) => x.id === id ? { ...x, deleted: true } : x)); toast.error(d["restFail"]); }
    enCoursRef.current.delete(id);
  };
  const softDelete = async (id: string) => {
    if (estProvisoire(id)) return;
    setChoisi(null);
    enCoursRef.current.add(id);
    setMsgs((m) => m.map((x) => x.id === id ? { ...x, deleted: true } : x));
    toast(d["supprime"], { action: { label: d["annuler"], onClick: () => { void restore(id); } } });
    let ok = false;
    try { ok = (await fetch(`/api/messages?id=${encodeURIComponent(id)}`, { method: "DELETE" })).ok; } catch { /* */ }
    if (!ok) { setMsgs((m) => m.map((x) => x.id === id ? { ...x, deleted: false } : x)); toast.error(d["supprFail"]); }
    enCoursRef.current.delete(id);
  };
  const copier = async (texte: string) => {
    setChoisi(null);
    try { await navigator.clipboard.writeText(texte); toast(d["copie"]); } catch { /* presse-papiers refusé */ }
  };

  const heure = (ts: string) => formatInstant(ts, lang, tz, { hour: "2-digit", minute: "2-digit" });
  const repere = (ts: string) => {
    const j = jourCivil(ts, tz), auj = jourCivil(Date.now(), tz);
    const hier = jourCivil(Date.now() - 864e5, tz);
    const jour = j === auj ? d["aujourdhui"] : j === hier ? d["hier"] : formatInstant(ts, lang, tz, { weekday: "short", day: "numeric", month: "short" });
    return `${jour} ${heure(ts)}`;
  };
  const nomConv = aQui ? (amis.find((a) => a.id === aQui)?.nom ?? nomDe(aQui)) : d["coachYou"];
  const avatarConv = aQui ? (amiDe(aQui)?.avatar ?? procheDe(aQui)?.avatar) : null;
  /** Une conversation avec quelqu'un qui n'est pas (ou plus) un ami : on le dit, au lieu d'un champ qui échoue. */
  const plusAmi = !!aQui && amisLus && !amiDe(aQui);
  // Tant que la liste d'amis n'est pas lue, on ne sait pas si l'écriture est permise : pas de
  // champ « Écris un message » qu'on retirerait une seconde plus tard. (En panne, le serveur tranche.)
  const attenteAmis = !!aQui && !amisLus && !amisEchec;
  const lien = aQui ? procheDe(aQui) : undefined;
  const texteLien = (p: Proche) => p.ami ? d["ami"] : p.jeSuis === "pending" ? d["demande"] : p.ilMeSuit ? d["teSuit"] : d["tuSuis"];
  /** Rien d'ouvert : ni ami choisi, ni historique avec le coach. */
  const accueil = !aQui && !coachAHistorique;
  const mailto = `mailto:${EDITEUR.email}?subject=${encodeURIComponent("Pacevo — ")}`;
  const peutEnvoyer = !!body.trim() || pending.length > 0;
  const iDernierMoi = fil.map((m) => m.from).lastIndexOf("client");

  return (
    <div className="flex h-full min-h-[480px] overflow-hidden bg-white md:rounded-2xl md:border md:border-zinc-200"
      onKeyDown={(e) => { if (e.key === "Escape") setChoisi(null); }}>
      {/* ░░ Conversations ░░ */}
      <aside className={`${ouverte ? "hidden" : "flex"} w-full flex-shrink-0 flex-col border-zinc-100 md:flex md:w-96 md:border-r`}>
        <div className="px-4 pb-2 pt-4">
          <h1 className="mb-3 text-xl font-bold tracking-tight text-zinc-900">{d["titre"]}</h1>
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
            <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={d["searchPh"]} aria-label={d["searchPh"]}
              className="h-10 w-full rounded-xl bg-zinc-100 pl-9 pr-3 text-[15px] text-zinc-800 outline-none placeholder:text-zinc-500 focus:ring-2 focus:ring-emerald-500/30" />
          </div>
        </div>

        <div className="flex-1 overflow-y-auto pb-3">
          {/* La liste d'abonnés n'a pas pu être lue : on le dit ICI, pas « aucun ami ». */}
          {amisEchec && !amisLus && !query.trim() && (
            <p role="alert" className="mx-4 mt-2 rounded-xl bg-amber-50 px-3 py-2 text-[13px] text-amber-800">
              {d["amisEchec"]}{" "}
              <button type="button" onClick={() => void chargerAmis()} className="font-semibold underline underline-offset-2">{d["reessayer"]}</button>
            </p>
          )}
          {lectureEnEchec && (
            <p role="alert" className="mx-4 mt-2 rounded-xl bg-amber-50 px-3 py-2 text-[13px] text-amber-800">{d["erreurLecture"]}</p>
          )}

          {/* La recherche trouve mes ABONNÉS et ABONNEMENTS, comme Instagram ou Strava : un
              toucher ouvre la conversation (ou propose de suivre en retour). */}
          {query.trim() && (
            <div className="border-b border-zinc-100 pb-2">
              <div className="px-4 pb-1 pt-2 text-[13px] font-semibold text-zinc-900">{d["reseau"]}</div>
              {trouves.length === 0 ? (
                amisEchec && !amisLus ? (
                  <p role="alert" className="px-4 py-2 text-[13px] text-zinc-600">
                    {d["amisEchec"]}{" "}
                    <button type="button" onClick={() => void chargerAmis()} className="font-semibold text-emerald-700 underline underline-offset-2">{d["reessayer"]}</button>
                  </p>
                ) : amisLus ? (
                  <div className="px-4 py-2 text-[13px] text-zinc-500">
                    <p>{d["aucunResultat"]}</p>
                    <Link href="/dashboard/communaute" className="mt-1 inline-block font-semibold text-emerald-700 hover:underline">{d["trouverAmis"]}</Link>
                  </div>
                ) : (
                  <p role="status" className="flex items-center gap-2 px-4 py-2 text-[13px] text-zinc-500"><Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />{d["chargement"]}</p>
                )
              ) : (
                <div className="px-2">
                  {trouves.map((p) => (
                    <button key={p.id} type="button" onClick={() => ouvrir(p.id)}
                      className="flex w-full items-center gap-3 rounded-2xl px-2 py-2 text-left transition-colors hover:bg-zinc-50 active:bg-zinc-100">
                      <Avatar nom={p.nom} src={p.avatar} taille="sm" />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[15px] font-medium text-zinc-900">{p.nom}</span>
                        <span className="block truncate text-[13px] text-zinc-500">{texteLien(p)}</span>
                      </span>
                      {p.ami ? <MessageCircle className="h-5 w-5 flex-shrink-0 text-emerald-600" /> : p.ilMeSuit && !p.jeSuis ? <UserPlus className="h-5 w-5 flex-shrink-0 text-zinc-500" /> : null}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Les amis, en rangée d'avatars : un toucher ouvre la conversation. */}
          {!query.trim() && amisFiltres.length > 0 && (
            <div className="border-b border-zinc-100 pb-3">
              <div className="px-4 pb-2 pt-2 text-[13px] font-semibold text-zinc-900">{d["amis"]}</div>
              <div className="flex gap-3 overflow-x-auto px-4 [scrollbar-width:none]">
                {amisFiltres.map((a) => (
                  <button key={a.id} type="button" onClick={() => ouvrir(a.id)} className="flex w-[72px] flex-shrink-0 flex-col items-center gap-1 rounded-xl py-1 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500">
                    <Avatar nom={a.nom} src={a.avatar} anneau={nonLuDe(a.id)} />
                    <span className="w-full truncate text-center text-xs text-zinc-700">{a.nom.split(/\s+/)[0]}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {conversations.length > 0 && <div className="px-4 pb-1 pt-3 text-[13px] font-semibold text-zinc-900">{d["messages"]}</div>}
          <div className="px-2">
            {conversations.map((c) => {
              const active = conv === c.id;
              const moiDernier = c.dernier?.from === "client";
              const apercu = c.dernier
                ? `${moiDernier ? `${d["toi"]} : ` : ""}${c.dernier.body || d["pj"]}`
                : c.id === COACH ? d["sla"] : "";
              return (
                <button key={c.id} type="button" onClick={() => ouvrir(c.id)}
                  className={`flex w-full items-center gap-3 rounded-2xl px-2 py-2 text-left transition-colors ${active ? "md:bg-zinc-100" : ""} hover:bg-zinc-50 active:bg-zinc-100`}>
                  <Avatar coach={c.id === COACH} nom={c.nom} src={c.id === COACH ? null : amiDe(c.id)?.avatar} />
                  <span className="min-w-0 flex-1">
                    <span className={`block truncate text-[15px] ${c.nonLu ? "font-bold text-zinc-900" : "font-medium text-zinc-900"}`}>{c.nom}</span>
                    <span className={`flex min-w-0 items-baseline gap-1 text-[13px] ${c.nonLu ? "font-semibold text-zinc-900" : "text-zinc-500"}`}>
                      <span className="truncate">{apercu}</span>
                      {c.dernier && <span className="flex-shrink-0" suppressHydrationWarning>· {timeAgo(c.dernier.ts, lang)}</span>}
                    </span>
                  </span>
                  {c.nonLu && <span className="h-2.5 w-2.5 flex-shrink-0 rounded-full bg-emerald-500" aria-label={d["nonLu"]} />}
                </button>
              );
            })}
          </div>
          {/* L'explication seulement s'il n'y a AUCUN ami ni conversation d'ami. */}
          {amisLus && amis.length === 0 && !conversations.some((c) => c.id !== COACH) && !query.trim() && (
            <div className="mx-4 mt-4 rounded-2xl bg-zinc-50 px-3 py-2.5 text-[13px] leading-relaxed text-zinc-600">
              <p>{d["amisVides"]}</p>
              {/* Sans abonné, la recherche ne trouve personne : le chemin vers de nouvelles personnes. */}
              <Link href="/dashboard/communaute" className="mt-2 inline-block font-semibold text-emerald-700 hover:underline">{d["trouverAmis"]}</Link>
            </div>
          )}
        </div>
      </aside>

      {/* ░░ La conversation ░░ */}
      <section className={`${ouverte ? "flex" : "hidden"} min-w-0 flex-1 flex-col md:flex`}>
        {accueil ? (
          <div className="relative flex flex-1 flex-col items-center justify-center px-6 text-center">
            {/* Sur téléphone, un fil vidé (dernier message supprimé) mène ici : on doit pouvoir revenir. */}
            <button type="button" onClick={() => setOuverte(false)} aria-label={d["retour"]} className="absolute left-2 top-2 flex h-10 w-10 items-center justify-center rounded-full text-zinc-800 hover:bg-zinc-100 md:hidden">
              <ChevronLeft className="h-6 w-6" />
            </button>
            <span className="flex h-20 w-20 items-center justify-center rounded-full border-2 border-zinc-900 text-zinc-900"><MessageCircle className="h-9 w-9" /></span>
            <p className="mt-4 text-xl font-semibold text-zinc-900">{d["accueil.titre"]}</p>
            <p className="mt-1 max-w-xs text-sm text-zinc-600">{d["accueil.texte"]}</p>
            <Link href="/dashboard/communaute" className="mt-4 rounded-xl bg-zinc-100 px-4 py-2 text-sm font-semibold text-zinc-900 hover:bg-zinc-200">{d["trouverAmis"]}</Link>
          </div>
        ) : (<>
        <header className="flex items-center gap-3 border-b border-zinc-100 px-2 py-2 sm:px-4">
          <button type="button" onClick={() => setOuverte(false)} aria-label={d["retour"]} className="flex h-10 w-10 items-center justify-center rounded-full text-zinc-800 hover:bg-zinc-100 md:hidden">
            <ChevronLeft className="h-6 w-6" />
          </button>
          <Avatar coach={!aQui} nom={nomConv} src={avatarConv} taille="sm" />
          <div className="min-w-0 flex-1">
            {/* À QUI on écrit, toujours visible : un message ne part jamais chez un autre que prévu. */}
            <div className="truncate text-[15px] font-semibold text-zinc-900">{aQui ? (amis.find((a) => a.id === aQui)?.nom ?? nomDe(aQui)) : d["coachYou"]}</div>
            {/* Ce qui nous lie, vraiment : « Ami » seulement s'il l'est. */}
            <div className="truncate text-xs text-zinc-500">{!aQui ? d["sla"] : amiDe(aQui) ? d["ami"] : lien ? texteLien(lien) : ""}</div>
          </div>
          {!aQui ? (
            <a href={mailto} title={d["mailNote"]} aria-label={d["mail"]}
              className="flex flex-shrink-0 items-center gap-1.5 rounded-full border border-zinc-200 px-3 py-1.5 text-xs font-semibold text-zinc-700 transition-colors hover:bg-zinc-50">
              <Mail className="h-3.5 w-3.5" /><span className="hidden sm:inline">{d["mail"]}</span>
            </a>
          ) : (
            <Link href={`/dashboard/athletes/${aQui}`} className="flex-shrink-0 rounded-full px-3 py-1.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-50">{d["profil"]}</Link>
          )}
        </header>

        <div ref={filRef} className="flex-1 overflow-y-auto px-3 py-4 sm:px-5" onClick={(e) => { if (e.target === e.currentTarget) setChoisi(null); }}>
          {fil.length === 0 ? (
            <div className="mx-auto mt-8 flex max-w-sm flex-col items-center text-center">
              <Avatar coach={!aQui} nom={nomConv} src={avatarConv} taille="lg" />
              <p className="mt-3 text-lg font-semibold text-zinc-900">{nomConv}</p>
              {!plusAmi && <p className="mt-1 text-sm text-zinc-600">{aQui ? tr("vide.ami", { nom: nomConv }) : d["vide.coach"]}</p>}
              {!aQui && <p className="mt-2 text-xs text-zinc-500">{d["mailNote"]}</p>}
              {aQui && <Link href={`/dashboard/athletes/${aQui}`} className="mt-4 rounded-xl bg-zinc-100 px-4 py-2 text-sm font-semibold text-zinc-900 hover:bg-zinc-200">{d["profil"]}</Link>}
            </div>
          ) : fil.map((m, i) => {
            const moi = m.from === "client";
            const avant = fil[i - 1], apres = fil[i + 1];
            const marque = repereHoraire(avant, m);
            const colleAvant = !marque && memePaquet(avant, m);
            const colleApres = !!apres && !repereHoraire(m, apres) && memePaquet(m, apres);
            const provisoire = estProvisoire(m.id);
            const ouvert = choisi === m.id;
            // Coins resserrés côté auteur dans un paquet, comme Instagram.
            const coins = moi
              ? `rounded-3xl ${colleAvant ? "rounded-tr-md" : ""} ${colleApres ? "rounded-br-md" : ""}`
              : `rounded-3xl ${colleAvant ? "rounded-tl-md" : ""} ${colleApres ? "rounded-bl-md" : ""}`;
            return (
              <Fragment key={m.id}>
                {marque && <div className="pb-2 pt-4 text-center text-[11px] font-medium text-zinc-500" suppressHydrationWarning>{repere(m.ts)}</div>}
                <div className={`group flex items-end gap-2 ${colleAvant ? "mt-0.5" : "mt-2"} ${moi ? "justify-end" : "justify-start"}`}>
                  {!moi && (colleApres
                    ? <span className="w-7 flex-shrink-0" />
                    : <Avatar coach={!aQui} nom={nomConv} src={avatarConv} taille="xs" />)}
                  {moi && !provisoire && (
                    <button type="button" onClick={() => setChoisi(ouvert ? null : m.id)} aria-label={d["actions"]}
                      className="mb-1 hidden h-7 w-7 flex-shrink-0 items-center justify-center rounded-full text-zinc-500 hover:bg-zinc-100 md:flex md:opacity-0 md:focus:opacity-100 md:group-hover:opacity-100">
                      <MoreHorizontal className="h-4 w-4" />
                    </button>
                  )}
                  {/* La bulle se TOUCHE (téléphone) ; au clavier et à la souris, le bouton « ⋯ » à côté. */}
                  <div onClick={() => setChoisi(ouvert ? null : m.id)}
                    className={`max-w-[75%] cursor-pointer px-4 py-2 text-left text-[15px] leading-snug transition-opacity ${coins} ${moi ? "bg-gradient-to-br from-emerald-500 to-teal-600 text-white" : "bg-zinc-100 text-zinc-900"} ${provisoire ? "opacity-60" : ""}`}>
                    {/* Les adresses web deviennent des liens (http/https seulement, nouvel onglet, sans référent). */}
                    {m.body && (
                      <span className="block whitespace-pre-wrap break-words">
                        {decouperLiens(m.body).map((p, k) => p.lien
                          ? <a key={k} href={p.lien} target={cibleLien(p.lien, natif)} rel="noopener noreferrer nofollow ugc" onClick={(e) => e.stopPropagation()}
                              className={`underline underline-offset-2 ${moi ? "text-white" : "text-emerald-700"}`}>{p.texte}</a>
                          : <Fragment key={k}>{p.texte}</Fragment>)}
                      </span>
                    )}
                    {m.attachments.length > 0 && (
                      <span className={`flex flex-col gap-1 ${m.body ? "mt-1.5" : ""}`}>
                        {m.attachments.map((a, k) => a.type?.startsWith("image/") ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <a key={k} href={a.url} target={cibleLien(a.url, natif)} rel="noopener noreferrer" onClick={(e) => e.stopPropagation()}><img src={a.url} alt={a.name} className="max-h-60 rounded-2xl object-cover" /></a>
                        ) : (
                          <a key={k} href={a.url} target={cibleLien(a.url, natif)} rel="noopener noreferrer" onClick={(e) => e.stopPropagation()}
                            className={`flex items-center gap-1.5 text-sm underline underline-offset-2 ${moi ? "text-white" : "text-emerald-700"}`}>
                            <FileText className="h-4 w-4 flex-shrink-0" /><span className="max-w-[200px] truncate">{a.name}</span>
                          </a>
                        ))}
                      </span>
                    )}
                  </div>
                  {!moi && (
                    <button type="button" onClick={() => setChoisi(ouvert ? null : m.id)} aria-label={d["actions"]}
                      className="mb-1 hidden h-7 w-7 flex-shrink-0 items-center justify-center rounded-full text-zinc-500 hover:bg-zinc-100 md:flex md:opacity-0 md:focus:opacity-100 md:group-hover:opacity-100">
                      <MoreHorizontal className="h-4 w-4" />
                    </button>
                  )}
                </div>
                {/* La bulle touchée : son heure, et ce qu'on peut en faire. */}
                {ouvert && (
                  <div className={`mt-1 flex flex-wrap items-center gap-1 ${moi ? "justify-end" : "justify-start pl-9"}`}>
                    <span className="px-1 text-[11px] text-zinc-500">{heure(m.ts)}</span>
                    {m.body && (
                      <button type="button" onClick={() => void copier(m.body)} className="flex items-center gap-1 rounded-full bg-zinc-100 px-3 py-1 text-xs font-semibold text-zinc-700 hover:bg-zinc-200">
                        <Copy className="h-3.5 w-3.5" />{d["copier"]}
                      </button>
                    )}
                    <button type="button" onClick={() => void softDelete(m.id)} className="flex items-center gap-1 rounded-full bg-zinc-100 px-3 py-1 text-xs font-semibold text-red-600 hover:bg-red-50">
                      <Trash2 className="h-3.5 w-3.5" />{d["suppr"]}
                    </button>
                    {/* Audit des stores (30/11/2026, B1) : un message REÇU d'un autre athlète se
                        signale (pas ceux du coach : c'est l'éditeur lui-même). */}
                    {!moi && m.avec && m.avec !== COACH && (
                      <BoutonSignaler type="message" id={m.id} className="bg-zinc-100 text-zinc-500" />
                    )}
                    {/* … et l'auteur se bloque, au même endroit (Apple 1.2, 17/12/2026). */}
                    {!moi && m.avec && m.avec !== COACH && !bloques.has(m.avec) && (
                      <button type="button" onClick={() => void bloquer(m.avec!, nomConv)} disabled={blocage}
                        className="flex items-center gap-1 rounded-full bg-zinc-100 px-3 py-1 text-xs font-semibold text-zinc-700 hover:bg-red-50 hover:text-red-700 disabled:opacity-50">
                        <Ban className="h-3.5 w-3.5" />{d["bloquer"]}
                      </button>
                    )}
                  </div>
                )}
                {/* Sous MON dernier message : où il en est. */}
                {moi && i === iDernierMoi && !ouvert && (
                  <div className="mt-0.5 pr-1 text-right text-[11px] text-zinc-500">{provisoire ? d["envoi"] : d["envoye"]}</div>
                )}
              </Fragment>
            );
          })}
        </div>

        {aQui && bloques.has(aQui) ? (
          // Bloqué à l'instant : ni « suivre », ni lien vers le profil, ni champ d'écriture.
          <p role="status" className="border-t border-zinc-100 px-4 py-4 text-center text-[13px] leading-relaxed text-zinc-600">{tr("bloqueFil", { nom: nomConv })}</p>
        ) : plusAmi ? (
          // Pas (ou plus) ami : on dit POURQUOI, et le seul geste qui débloque quand il existe.
          <div className="border-t border-zinc-100 px-4 py-4 text-center">
            {lien?.ilMeSuit && !lien.jeSuis ? (
              <button type="button" onClick={() => void suivreEnRetour(aQui)} disabled={suivi}
                className="inline-flex min-h-10 items-center gap-2 rounded-full bg-emerald-600 px-5 py-2 text-sm font-semibold text-white transition-colors hover:bg-emerald-700 disabled:opacity-60">
                {suivi ? <Loader2 className="h-4 w-4 animate-spin" /> : <UserPlus className="h-4 w-4" />}{d["suivreRetour"]}
              </button>
            ) : (
              <p className="text-[13px] leading-relaxed text-zinc-600">
                {lien?.jeSuis === "pending" ? tr("attenteDemande", { nom: nomConv })
                  : lien?.jeSuis === "accepted" ? tr("attenteRetour", { nom: nomConv })
                  : tr("plusAmi", { nom: nomConv })}
              </p>
            )}
            {!lien?.ilMeSuit && !lien?.jeSuis && aQui && (
              <Link href={`/dashboard/athletes/${aQui}`} className="mt-2 inline-block text-[13px] font-semibold text-emerald-700 hover:underline">{d["profil"]}</Link>
            )}
            {erreur && <p role="alert" className="mt-2 text-[13px] text-red-700">{erreur}</p>}
          </div>
        ) : attenteAmis ? (
          <p role="status" className="border-t border-zinc-100 px-4 py-4 text-center text-[13px] text-zinc-500">{d["chargement"]}</p>
        ) : (
          <>
            {erreur && <p role="alert" className="mx-3 mb-2 rounded-xl bg-red-50 px-3 py-2 text-[13px] text-red-700 sm:mx-4">{erreur}</p>}

            {pending.length > 0 && (
              <div className="flex flex-wrap gap-2 px-3 pb-2 sm:px-4">
                {pending.map((a, i) => (
                  <span key={i} className="flex items-center gap-1.5 rounded-full bg-zinc-100 px-3 py-1 text-xs text-zinc-700">
                    <FileText className="h-3.5 w-3.5" /><span className="max-w-[160px] truncate">{a.name}</span>
                    <button type="button" onClick={() => setPending((p) => p.filter((_, k) => k !== i))} aria-label={d["suppr"]}><X className="h-3.5 w-3.5" /></button>
                  </span>
                ))}
              </div>
            )}

            <form onSubmit={(e) => { e.preventDefault(); void doSend(); }} className="px-3 pb-3 pt-1 sm:px-4">
              {/* Le champ en pilule, l'icône de pièce jointe dedans, « Envoyer » dès qu'il y a du texte. */}
              <div className="flex items-end gap-1 rounded-3xl border border-zinc-200 bg-white py-1 pl-1 pr-2 focus-within:border-emerald-400 focus-within:ring-2 focus-within:ring-emerald-500/20">
                <input ref={fileRef} type="file" accept={ACCEPT_FICHIERS} className="hidden" onChange={onFile} />
                <button type="button" onClick={() => fileRef.current?.click()} disabled={uploading} aria-label={d["joindre"]} title={d["joindre"]}
                  className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-full text-zinc-600 transition-colors hover:bg-zinc-100 disabled:opacity-50">
                  {uploading ? <Loader2 className="h-5 w-5 animate-spin" /> : <Paperclip className="h-5 w-5" />}
                </button>
                <textarea ref={saisieRef} value={body} rows={1} placeholder={d["ecrire"]} aria-label={d["ecrire"]} maxLength={MAX_MESSAGE}
                  onChange={(e) => { setBody(e.target.value); setErreur(""); e.target.style.height = "auto"; e.target.style.height = `${Math.min(e.target.scrollHeight, 160)}px`; }}
                  // Entrée envoie, Maj+Entrée va à la ligne — comme dans toute messagerie.
                  onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void doSend(); } }}
                  className="max-h-40 min-h-[36px] flex-1 resize-none bg-transparent px-2 py-1.5 text-[15px] leading-snug text-zinc-900 outline-none placeholder:text-zinc-500" />
                {peutEnvoyer && (
                  <button type="submit" disabled={sending} aria-label={d["envoyer"]}
                    className="h-9 flex-shrink-0 rounded-full px-2 text-[15px] font-semibold text-emerald-600 transition-colors hover:text-emerald-800 disabled:text-zinc-400">
                    {d["envoyer"]}
                  </button>
                )}
              </div>
              {body.length > MAX_MESSAGE - 200 && (
                <p className="mt-1 pr-2 text-right text-[11px] text-zinc-500">{body.length}/{MAX_MESSAGE}</p>
              )}
            </form>
          </>
        )}
        </>)}
      </section>
    </div>
  );
}
