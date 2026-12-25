import type { Lang } from "@/lib/i18n/translations";
import type { LegalPage } from "@/app/legalI18n";
import { EDITEUR } from "@/lib/brand/editeur";

/**
 * LA PAGE PUBLIQUE « SUPPRIMER TON COMPTE » (03/12/2026).
 *
 * Exigée par Google pour toute application qui crée des comptes : une adresse publique, lisible SANS
 * l'application ni connexion, qui dit comment demander la suppression, ce qui est effacé, ce qui est
 * gardé et combien de temps. Apple exige le même chemin dans l'application (Paramètres › Compte).
 *
 * ⚠️ CHAQUE PHRASE DÉCRIT LE CODE, PAS UNE INTENTION. Ce qui est effacé suit `/api/account/delete`
 * (fichiers, lettre, journal d'erreurs, abonnement Stripe, profil puis cascade, autorisation
 * intervals.icu, demande d'effacement du client RevenueCat, compte de connexion) et les clés étrangères relevées en production le 03/12/2026.
 * Ce qui RESTE est dit aussi : la copie des messages chez leur destinataire (une ligne par
 * destinataire dans `notifications`), les clubs, défis et segments créés (`created_by` → null),
 * les abonnements pris dans l'application mobile (le compte ne les arrête pas).
 *
 * ⚠️ Comme `legalI18n.ts`, ce texte peut s'afficher dans l'application iPhone : il ne nomme aucun
 * magasin d'applications ni système de téléphone (tests/suppression-compte.test.ts).
 */
export const SUPPRESSION_COMPTE: Record<Lang, LegalPage> = {
  fr: {
    heading: "Supprimer ton compte Pacevo",
    intro: [
      `Pacevo, coach de course à pied et de trail, est édité par ${EDITEUR.nom}. Cette page explique comment supprimer ton compte et les données qui y sont liées, depuis l'application, le site ou par e-mail, même si tu n'as plus accès à ton compte.`,
    ],
    sections: [
      { title: "1. Depuis l'application ou le site", list: [
        "Connecte-toi, puis ouvre Paramètres › Compte.",
        "Dans « Zone sensible », tape SUPPRIMER puis appuie sur « Supprimer définitivement ».",
        "La suppression est immédiate et ne peut pas être annulée.",
      ] },
      { title: "2. Sans accès à ton compte", paras: [
        `Écris à ${EDITEUR.email} depuis l'adresse e-mail de ton compte, avec pour objet « Supprimer mon compte ». Nous supprimons le compte dans un délai de 30 jours au plus et te le confirmons par e-mail. Nous ne te demandons aucun mot de passe.`,
      ] },
      { title: "3. Ce qui est supprimé", list: [
        "Ton profil et ton compte de connexion.",
        "Tes séances, tracés GPS, plans d'entraînement, objectifs, records et chaussures.",
        "Tes données de santé et de bien-être : fréquence cardiaque, VFC, sommeil, poids, douleurs, ressenti, tests de lactate.",
        "Ta messagerie (messages reçus et envoyés), tes notifications, ta photo de profil et tes pièces jointes.",
        "Tes publications, commentaires et encouragements, les personnes que tu suis, tes clubs, ligues et défis rejoints, tes parcours enregistrés et tes avis.",
        "Ton inscription à la lettre d'information, les erreurs techniques rattachées à ton compte, ton lien d'agenda et tes appareils de notification.",
        "Ton abonnement pris sur le site est résilié, et l'accès de Pacevo à ton compte intervals.icu, ou Polar, Garmin, Hammerhead ou Wahoo si tu les as reliés, est retiré.",
      ] },
      { title: "4. Ce qui est gardé", list: [
        "Les messages que tu as envoyés à un autre membre restent dans sa messagerie : c'est sa copie, avec ton nom tel qu'il était affiché. Les pièces jointes, elles, sont supprimées. Écris-nous pour que ces copies soient effacées.",
        "Les clubs, défis et segments que tu as créés restent pour leurs autres membres, sans lien avec ton compte.",
        "Les e-mails que tu nous as écrits, et la copie des messages adressés au coach, restent dans la boîte e-mail de l'éditeur jusqu'à ce que tu nous demandes de les effacer.",
        "Si tu as payé un abonnement, les pièces de paiement que la loi impose de conserver restent dans notre comptabilité et chez notre prestataire de paiement, le temps fixé par la loi.",
        "Un abonnement pris dans l'application mobile ne s'arrête pas avec ton compte : résilie-le dans les abonnements de ton téléphone. L'historique de cet achat reste chez la boutique d'applications où tu l'as acheté. RevenueCat, notre prestataire d'abonnements, qui le garde pour notre compte : nous lui demandons d'effacer ta fiche client ; il le fait en différé, et si la demande ne peut pas partir ou est refusée, nous la faisons à la main.",
        "Les données des e-mails que nous t'avons envoyés (adresse, objet, contenu) restent chez Resend, notre prestataire d'envoi, 30 jours selon sa documentation (resend.com/docs), puis sont effacées par lui.",
        "Les sauvegardes chiffrées de la base, que seul l'éditeur peut lire et qu'il garde sur son propre matériel, hors de tout service en ligne, contiennent encore tes données jusqu'à leur remplacement, au plus 3 mois après la suppression. Elles ne servent qu'à rétablir le service après une panne.",
        "Les données de ton compte intervals.icu restent chez intervals.icu : supprime-les depuis ce service si tu le souhaites.",
        "Les statistiques de fréquentation du site restent, sans lien avec ton compte : le pseudonyme qui comptait tes visites est effacé avec lui. Elles sont supprimées au bout de 13 mois.",
      ] },
      { title: "5. Pour en savoir plus", paras: [
        `La politique de confidentialité (pacevo.fr/confidentialite) détaille les données traitées et tes droits. Pour toute question : ${EDITEUR.email}.`,
      ] },
    ],
  },
  en: {
    heading: "Delete your Pacevo account",
    intro: [
      `Pacevo, a running and trail running coach, is published by ${EDITEUR.nom}. This page explains how to delete your account and the data linked to it, from the app, the website or by email, even if you can no longer access your account.`,
    ],
    sections: [
      { title: "1. From the app or the website", list: [
        "Log in, then open Settings › Account.",
        "In “Danger zone”, type DELETE and tap “Delete permanently”.",
        "Deletion is immediate and cannot be undone.",
      ] },
      { title: "2. Without access to your account", paras: [
        `Write to ${EDITEUR.email} from your account's email address, with the subject “Delete my account”. We delete the account within 30 days at most and confirm it by email. We never ask for your password.`,
      ] },
      { title: "3. What is deleted", list: [
        "Your profile and your login account.",
        "Your sessions, GPS tracks, training plans, goals, records and shoes.",
        "Your health and wellness data: heart rate, HRV, sleep, weight, pain, perceived effort, lactate tests.",
        "Your inbox (messages received and sent), your notifications, your profile photo and your attachments.",
        "Your posts, comments and kudos, the people you follow, the clubs, leagues and challenges you joined, your saved routes and your reviews.",
        "Your newsletter subscription, the technical errors linked to your account, your calendar link and your notification devices.",
        "Your subscription taken on the website is cancelled, and Pacevo's access to your intervals.icu account, or your Polar, Garmin, Hammerhead or Wahoo account if you linked one, is removed.",
      ] },
      { title: "4. What is kept", list: [
        "Messages you sent to another member remain in their inbox: it is their copy, with your name as it was shown. Attachments are deleted. Write to us to have these copies erased.",
        "Clubs, challenges and segments you created remain for their other members, with no link to your account.",
        "Emails you sent us, and the copy of messages addressed to the coach, remain in the publisher's mailbox until you ask us to erase them.",
        "If you paid for a subscription, the payment records the law requires us to keep remain in our accounts and with our payment provider, for the period set by law.",
        "A subscription taken in the mobile app does not stop with your account: cancel it in your phone's subscriptions. The history of that purchase remains with the store you bought it from. RevenueCat, our subscription provider, which keeps it on our behalf: we ask it to erase your customer record; it does so later, and if the request cannot be sent or is refused, we do it by hand.",
        "The data of the emails we sent you (address, subject, content) stays with Resend, our email provider, for 30 days according to its documentation (resend.com/docs), and is then erased by Resend.",
        "The database's encrypted backups, which only the publisher can read and which it keeps on its own hardware, outside any online service, still contain your data until they are replaced, at most 3 months after deletion. They are only used to restore the service after an outage.",
        "The data in your intervals.icu account stays with intervals.icu: delete it from that service if you wish.",
        "The website's traffic statistics remain, with no link to your account: the pseudonym that counted your visits is erased with it. They are deleted after 13 months.",
      ] },
      { title: "5. Learn more", paras: [
        `The privacy policy (pacevo.fr/confidentialite) details the data processed and your rights. For any question: ${EDITEUR.email}.`,
      ] },
    ],
  },
  de: {
    heading: "Dein Pacevo-Konto löschen",
    intro: [
      `Pacevo, ein Coach für Laufen und Trailrunning, wird von ${EDITEUR.nom} herausgegeben. Diese Seite erklärt, wie du dein Konto und die damit verbundenen Daten löschst – in der App, auf der Website oder per E-Mail, auch wenn du keinen Zugang mehr zu deinem Konto hast.`,
    ],
    sections: [
      { title: "1. In der App oder auf der Website", list: [
        "Melde dich an und öffne Einstellungen › Konto.",
        "Gib unter „Gefahrenzone“ LÖSCHEN ein und tippe auf „Endgültig löschen“.",
        "Die Löschung erfolgt sofort und kann nicht rückgängig gemacht werden.",
      ] },
      { title: "2. Ohne Zugang zu deinem Konto", paras: [
        `Schreibe von der E-Mail-Adresse deines Kontos an ${EDITEUR.email}, Betreff „Konto löschen“. Wir löschen das Konto innerhalb von höchstens 30 Tagen und bestätigen es dir per E-Mail. Wir fragen nie nach deinem Passwort.`,
      ] },
      { title: "3. Was gelöscht wird", list: [
        "Dein Profil und dein Anmeldekonto.",
        "Deine Einheiten, GPS-Tracks, Trainingspläne, Ziele, Bestzeiten und Schuhe.",
        "Deine Gesundheits- und Wohlbefindensdaten: Herzfrequenz, HRV, Schlaf, Gewicht, Schmerzen, Empfinden, Laktattests.",
        "Deine Nachrichten (empfangene und gesendete), deine Benachrichtigungen, dein Profilfoto und deine Anhänge.",
        "Deine Beiträge, Kommentare und Kudos, die Personen, denen du folgst, deine Clubs, Ligen und Challenges, deine gespeicherten Strecken und deine Bewertungen.",
        "Dein Newsletter-Abo, die mit deinem Konto verknüpften technischen Fehler, dein Kalenderlink und deine Geräte für Benachrichtigungen.",
        "Dein auf der Website abgeschlossenes Abo wird gekündigt, und der Zugriff von Pacevo auf dein intervals.icu-Konto oder dein verbundenes Polar-, Garmin-, Hammerhead- oder Wahoo-Konto wird entzogen.",
      ] },
      { title: "4. Was erhalten bleibt", list: [
        "Nachrichten, die du einem anderen Mitglied geschickt hast, bleiben in dessen Postfach: Es ist seine Kopie, mit deinem Namen, wie er angezeigt wurde. Anhänge werden gelöscht. Schreib uns, um diese Kopien löschen zu lassen.",
        "Clubs, Challenges und Segmente, die du erstellt hast, bleiben für ihre anderen Mitglieder bestehen, ohne Verbindung zu deinem Konto.",
        "E-Mails, die du uns geschrieben hast, und die Kopie der Nachrichten an den Coach bleiben im Postfach des Herausgebers, bis du uns bittest, sie zu löschen.",
        "Wenn du ein Abo bezahlt hast, bleiben die gesetzlich aufzubewahrenden Zahlungsbelege in unserer Buchhaltung und bei unserem Zahlungsdienstleister, für die gesetzlich festgelegte Dauer.",
        "Ein in der mobilen App abgeschlossenes Abo endet nicht mit deinem Konto: Kündige es in den Abos deines Telefons. Der Verlauf dieses Kaufs bleibt bei dem Store, in dem du es gekauft hast. RevenueCat, unser Abo-Dienstleister, der ihn in unserem Auftrag aufbewahrt: Wir bitten ihn, deinen Kundeneintrag zu löschen; das geschieht zeitversetzt, und kann die Anfrage nicht gesendet werden oder wird sie abgelehnt, erledigen wir es von Hand.",
        "Die Daten der E-Mails, die wir dir geschickt haben (Adresse, Betreff, Inhalt), bleiben laut seiner Dokumentation (resend.com/docs) 30 Tage bei Resend, unserem E-Mail-Dienstleister, und werden dann von ihm gelöscht.",
        "Die verschlüsselten Sicherungen der Datenbank, die nur der Herausgeber lesen kann und die er auf eigener Hardware, außerhalb jedes Online-Dienstes, aufbewahrt, enthalten deine Daten noch bis zu ihrer Ersetzung, höchstens 3 Monate nach der Löschung. Sie dienen nur dazu, den Dienst nach einem Ausfall wiederherzustellen.",
        "Die Daten deines intervals.icu-Kontos bleiben bei intervals.icu: Lösche sie dort, wenn du möchtest.",
        "Die Besuchsstatistiken der Website bleiben, ohne Verbindung zu deinem Konto: Das Pseudonym, mit dem deine Besuche gezählt wurden, wird mit ihm gelöscht. Sie werden nach 13 Monaten gelöscht.",
      ] },
      { title: "5. Mehr erfahren", paras: [
        `Die Datenschutzerklärung (pacevo.fr/confidentialite) beschreibt die verarbeiteten Daten und deine Rechte. Bei Fragen: ${EDITEUR.email}.`,
      ] },
    ],
  },
  es: {
    heading: "Eliminar tu cuenta de Pacevo",
    intro: [
      `Pacevo, entrenador de running y trail, está editado por ${EDITEUR.nom}. Esta página explica cómo eliminar tu cuenta y los datos vinculados a ella, desde la aplicación, el sitio web o por correo, aunque ya no tengas acceso a tu cuenta.`,
    ],
    sections: [
      { title: "1. Desde la aplicación o el sitio web", list: [
        "Inicia sesión y abre Ajustes › Cuenta.",
        "En «Zona sensible», escribe ELIMINAR y pulsa «Eliminar definitivamente».",
        "La eliminación es inmediata y no se puede deshacer.",
      ] },
      { title: "2. Sin acceso a tu cuenta", paras: [
        `Escribe a ${EDITEUR.email} desde la dirección de correo de tu cuenta, con el asunto «Eliminar mi cuenta». Eliminamos la cuenta en un plazo máximo de 30 días y te lo confirmamos por correo. Nunca te pedimos tu contraseña.`,
      ] },
      { title: "3. Qué se elimina", list: [
        "Tu perfil y tu cuenta de acceso.",
        "Tus sesiones, tracks GPS, planes de entrenamiento, objetivos, marcas y zapatillas.",
        "Tus datos de salud y bienestar: frecuencia cardíaca, VFC, sueño, peso, dolores, sensaciones, pruebas de lactato.",
        "Tu mensajería (mensajes recibidos y enviados), tus notificaciones, tu foto de perfil y tus archivos adjuntos.",
        "Tus publicaciones, comentarios y ánimos, las personas que sigues, los clubes, ligas y retos a los que te uniste, tus rutas guardadas y tus opiniones.",
        "Tu suscripción al boletín, los errores técnicos vinculados a tu cuenta, tu enlace de calendario y tus dispositivos de notificación.",
        "Tu suscripción contratada en el sitio web se cancela, y se retira el acceso de Pacevo a tu cuenta de intervals.icu, o de Polar, Garmin, Hammerhead o Wahoo si la vinculaste.",
      ] },
      { title: "4. Qué se conserva", list: [
        "Los mensajes que enviaste a otro miembro permanecen en su mensajería: es su copia, con tu nombre tal como se mostraba. Los archivos adjuntos se eliminan. Escríbenos para que se borren esas copias.",
        "Los clubes, retos y segmentos que creaste permanecen para sus demás miembros, sin vínculo con tu cuenta.",
        "Los correos que nos escribiste, y la copia de los mensajes dirigidos al entrenador, permanecen en el buzón del editor hasta que nos pidas borrarlos.",
        "Si pagaste una suscripción, los justificantes de pago que la ley obliga a conservar permanecen en nuestra contabilidad y en nuestro proveedor de pagos, durante el plazo fijado por la ley.",
        "Una suscripción contratada en la aplicación móvil no se detiene con tu cuenta: cancélala en las suscripciones de tu teléfono. El historial de esa compra permanece en la tienda de aplicaciones donde la compraste. RevenueCat, nuestro proveedor de suscripciones, que lo conserva por cuenta nuestra: le pedimos eliminar tu ficha de cliente; lo hace más tarde y, si la solicitud no puede enviarse o es rechazada, la hacemos a mano.",
        "Los datos de los correos que te enviamos (dirección, asunto, contenido) se quedan en Resend, nuestro proveedor de envío, 30 días según su documentación (resend.com/docs), y después Resend los borra.",
        "Las copias de seguridad cifradas de la base, que solo el editor puede leer y que guarda en su propio equipo, fuera de cualquier servicio en línea, contienen todavía tus datos hasta su sustitución, como máximo 3 meses después de la supresión. Solo sirven para restablecer el servicio tras una avería.",
        "Los datos de tu cuenta de intervals.icu permanecen en intervals.icu: elimínalos desde ese servicio si lo deseas.",
        "Las estadísticas de visitas del sitio se mantienen, sin vínculo con tu cuenta: el seudónimo que contaba tus visitas se borra con ella. Se eliminan a los 13 meses.",
      ] },
      { title: "5. Más información", paras: [
        `La política de privacidad (pacevo.fr/confidentialite) detalla los datos tratados y tus derechos. Para cualquier consulta: ${EDITEUR.email}.`,
      ] },
    ],
  },
  pt: {
    heading: "Eliminar a tua conta Pacevo",
    intro: [
      `A Pacevo, treinador de corrida e trail, é editada por ${EDITEUR.nom}. Esta página explica como eliminar a tua conta e os dados a ela ligados, a partir da aplicação, do site ou por e-mail, mesmo que já não tenhas acesso à tua conta.`,
    ],
    sections: [
      { title: "1. A partir da aplicação ou do site", list: [
        "Inicia sessão e abre Definições › Conta.",
        "Em «Zona sensível», escreve ELIMINAR e toca em «Eliminar definitivamente».",
        "A eliminação é imediata e não pode ser anulada.",
      ] },
      { title: "2. Sem acesso à tua conta", paras: [
        `Escreve para ${EDITEUR.email} a partir do endereço de e-mail da tua conta, com o assunto «Eliminar a minha conta». Eliminamos a conta num prazo máximo de 30 dias e confirmamos-te por e-mail. Nunca te pedimos a palavra-passe.`,
      ] },
      { title: "3. O que é eliminado", list: [
        "O teu perfil e a tua conta de acesso.",
        "As tuas sessões, traçados GPS, planos de treino, objetivos, recordes e sapatilhas.",
        "Os teus dados de saúde e bem-estar: frequência cardíaca, VFC, sono, peso, dores, sensações, testes de lactato.",
        "As tuas mensagens (recebidas e enviadas), as tuas notificações, a tua foto de perfil e os teus anexos.",
        "As tuas publicações, comentários e incentivos, as pessoas que segues, os clubes, ligas e desafios a que aderiste, os teus percursos guardados e as tuas avaliações.",
        "A tua subscrição da newsletter, os erros técnicos ligados à tua conta, a tua ligação de calendário e os teus dispositivos de notificação.",
        "A tua subscrição feita no site é cancelada, e o acesso da Pacevo à tua conta intervals.icu, ou Polar, Garmin, Hammerhead ou Wahoo se a ligaste, é retirado.",
      ] },
      { title: "4. O que é conservado", list: [
        "As mensagens que enviaste a outro membro ficam na caixa dele: é a cópia dele, com o teu nome tal como era mostrado. Os anexos são eliminados. Escreve-nos para que essas cópias sejam apagadas.",
        "Os clubes, desafios e segmentos que criaste ficam para os outros membros, sem ligação à tua conta.",
        "Os e-mails que nos escreveste, e a cópia das mensagens dirigidas ao treinador, ficam na caixa de correio do editor até nos pedires para os apagar.",
        "Se pagaste uma subscrição, os comprovativos de pagamento que a lei obriga a conservar ficam na nossa contabilidade e no nosso prestador de pagamentos, durante o prazo fixado por lei.",
        "Uma subscrição feita na aplicação móvel não termina com a tua conta: cancela-a nas subscrições do teu telefone. O histórico dessa compra fica na loja de aplicações onde a compraste. A RevenueCat, o nosso prestador de subscrições, que o guarda por nossa conta: pedimos-lhe que apague a tua ficha de cliente; fá-lo mais tarde e, se o pedido não puder ser enviado ou for recusado, fazemo-lo à mão.",
        "Os dados dos e-mails que te enviámos (endereço, assunto, conteúdo) ficam na Resend, o nosso prestador de envio, 30 dias segundo a sua documentação (resend.com/docs), e depois são apagados pela Resend.",
        "As cópias de segurança cifradas da base, que só o editor consegue ler e que guarda no seu próprio equipamento, fora de qualquer serviço online, ainda contêm os teus dados até serem substituídas, no máximo 3 meses após a eliminação. Só servem para restabelecer o serviço após uma avaria.",
        "Os dados da tua conta intervals.icu ficam no intervals.icu: elimina-os nesse serviço, se quiseres.",
        "As estatísticas de visitas do site mantêm-se, sem ligação à tua conta: o pseudónimo que contava as tuas visitas é apagado com ela. São eliminadas ao fim de 13 meses.",
      ] },
      { title: "5. Saber mais", paras: [
        `A política de privacidade (pacevo.fr/confidentialite) detalha os dados tratados e os teus direitos. Para qualquer questão: ${EDITEUR.email}.`,
      ] },
    ],
  },
};
