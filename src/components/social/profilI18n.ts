/**
 * Les textes du PROFIL D'UN ATHLÈTE (/dashboard/athletes/<id>) et de la nouvelle page
 * « Ajouter des amis » (29/11/2026), dans les 5 langues.
 */
export type ProfilDict = Record<
  | "abonnes" | "abonnements" | "publications" | "suivre" | "suivi" | "demandeEnvoyee" | "annulerDemande"
  | "public" | "prive" | "priveTitre" | "priveSous" | "soiMeme" | "modifier" | "partager" | "lienCopie"
  | "copieKo" | "aucunePublication" | "aucunePublicationMoi" | "introuvable" | "introuvableSous" | "retour"
  | "monProfil" | "voirProfil" | "voirSonProfil" | "demandes" | "accepter" | "refuser" | "demandesVide" | "rendrePrive"
  | "titrePage" | "sousPage" | "invitationTitre" | "invitationSous" | "qrTitre" | "qrSous" | "pourToi"
  | "erreur" | "dejaSuivi" | "athlete" | "publierTitre" | "reessayer" | "indispo"
  | "activites" | "aucuneActivite" | "aucuneActiviteMoi" | "activitesCacheesTitre" | "cacheAbonnes" | "cacheMoi"
  | "activiteSansTitre" | "distance" | "duree" | "allure" | "denivele" | "dernieresActivites" | "quiVoit"
  | "apercuBandeau" | "apercuQuitter" | "confidentialite" | "plusOptions" | "bloquer" | "bloquerConfirme" | "bloqueOk" | "debloqueOk"
  | "debloquer" | "bloqueTitre" | "bloqueSous" | "discretTitre" | "discretSous" | "discretSousPrive" | "retirerQ" | "annulerQ" | "suivreRetour",
  string
>;

export const PROFIL_I18N: Record<string, ProfilDict> = {
  fr: {
    abonnes: "Abonnés", abonnements: "Abonnements", publications: "Publications",
    suivre: "Suivre", suivi: "Abonné", demandeEnvoyee: "Demande envoyée", annulerDemande: "Annuler la demande",
    public: "Compte public", prive: "Compte privé",
    priveTitre: "Ce compte est privé", priveSous: "Envoie une demande : dès que {prenom} l'accepte, tu vois ses publications.",
    soiMeme: "C'est ton profil, tel que les autres le voient.", modifier: "Modifier mon profil", partager: "Partager le profil",
    lienCopie: "Lien du profil copié", copieKo: "Copie impossible",
    aucunePublication: "{prenom} n'a encore rien publié.", aucunePublicationMoi: "Tu n'as encore rien publié. Partage ta dernière séance avec tes abonnés.",
    introuvable: "Athlète introuvable", introuvableSous: "Ce profil n'existe pas ou n'est pas visible.", retour: "Retour à Ajouter des amis",
    monProfil: "Ton profil", voirProfil: "Voir mon profil", voirSonProfil: "Voir son profil", demandes: "Demandes d'abonnement",
    accepter: "Accepter", refuser: "Refuser", demandesVide: "Aucune demande en attente.", rendrePrive: "Choisir public ou privé",
    titrePage: "Ajouter des amis", sousPage: "Suis des coureurs, partage tes séances, motivez-vous ensemble.",
    invitationTitre: "Invite tes amis", invitationSous: "Ils arrivent directement sur ton profil, et te suivent en un geste.",
    qrTitre: "Ton QR code", qrSous: "À scanner avec l'appareil photo : il ouvre ton profil.", pourToi: "Suggestions pour toi",
    erreur: "Action impossible, réessaie.", dejaSuivi: "Tu suis déjà tous les athlètes suggérés.", athlete: "Athlète",
    publierTitre: "Partager une séance", reessayer: "Réessayer", indispo: "Profil momentanément indisponible. Réessaie dans un instant.", activites: "Activités", aucuneActivite: "{prenom} n'a encore aucune activité.", aucuneActiviteMoi: "Aucune activité pour l'instant : relie ta montre et elles apparaîtront ici.", activitesCacheesTitre: "Activités masquées", cacheAbonnes: "{prenom} montre ses activités à ses abonnés seulement. Abonne-toi pour les voir.", cacheMoi: "{prenom} garde ses activités pour lui.", activiteSansTitre: "Activité", distance: "Distance", duree: "Durée", allure: "Allure", denivele: "Dénivelé +", dernieresActivites: "Les {n} dernières activités", quiVoit: "Qui voit mes activités ?", apercuBandeau: "Aperçu : ton profil tel qu'un inscrit qui ne te suit pas le voit.", apercuQuitter: "Quitter l'aperçu", confidentialite: "Confidentialité", plusOptions: "Plus d'options", bloquer: "Bloquer {prenom}", bloquerConfirme: "Bloquer {prenom} ? Vous ne vous verrez plus (profil, recherche, activités) et vos abonnements mutuels seront retirés.", bloqueOk: "{prenom} est bloqué.", debloqueOk: "{prenom} est débloqué.", debloquer: "Débloquer", bloqueTitre: "Tu as bloqué {prenom}", bloqueSous: "Vous ne vous voyez plus. Débloque pour retrouver son profil.", discretTitre: "{prenom} reste discret", discretSous: "Son profil n'est visible que par son lien. Tu peux le suivre d'ici.", discretSousPrive: "Son profil n'est visible que par son lien. Envoie-lui une demande d'ami d'ici.",
    retirerQ: "Ne plus suivre ?", annulerQ: "Annuler la demande ?", suivreRetour: "Suivre en retour",
  },
  en: {
    abonnes: "Followers", abonnements: "Following", publications: "Posts",
    suivre: "Follow", suivi: "Following", demandeEnvoyee: "Requested", annulerDemande: "Cancel request",
    public: "Public account", prive: "Private account",
    priveTitre: "This account is private", priveSous: "Send a request: as soon as {prenom} accepts, you'll see their posts.",
    soiMeme: "This is your profile, as others see it.", modifier: "Edit my profile", partager: "Share profile",
    lienCopie: "Profile link copied", copieKo: "Couldn't copy",
    aucunePublication: "{prenom} hasn't posted anything yet.", aucunePublicationMoi: "You haven't posted anything yet. Share your latest run with your followers.",
    introuvable: "Athlete not found", introuvableSous: "This profile doesn't exist or isn't visible.", retour: "Back to Add friends",
    monProfil: "Your profile", voirProfil: "View my profile", voirSonProfil: "View their profile", demandes: "Follow requests",
    accepter: "Accept", refuser: "Decline", demandesVide: "No pending requests.", rendrePrive: "Choose public or private",
    titrePage: "Add friends", sousPage: "Follow runners, share your runs, keep each other going.",
    invitationTitre: "Invite your friends", invitationSous: "They land straight on your profile and follow you in one tap.",
    qrTitre: "Your QR code", qrSous: "Scan it with the camera: it opens your profile.", pourToi: "Suggested for you",
    erreur: "Something went wrong, try again.", dejaSuivi: "You already follow every suggested athlete.", athlete: "Athlete",
    publierTitre: "Share a run", reessayer: "Try again", indispo: "Profile unavailable right now. Try again in a moment.", activites: "Activities", aucuneActivite: "{prenom} has no activities yet.", aucuneActiviteMoi: "No activities yet: connect your watch and they'll appear here.", activitesCacheesTitre: "Activities hidden", cacheAbonnes: "{prenom} only shows activities to followers. Follow to see them.", cacheMoi: "{prenom} keeps their activities private.", activiteSansTitre: "Activity", distance: "Distance", duree: "Time", allure: "Pace", denivele: "Elevation gain", dernieresActivites: "Latest {n} activities", quiVoit: "Who sees my activities?", apercuBandeau: "Preview: your profile as a member who doesn't follow you sees it.", apercuQuitter: "Exit preview", confidentialite: "Privacy", plusOptions: "More options", bloquer: "Block {prenom}", bloquerConfirme: "Block {prenom}? You won't see each other anymore (profile, search, activities) and your mutual follows will be removed.", bloqueOk: "{prenom} is blocked.", debloqueOk: "{prenom} is unblocked.", debloquer: "Unblock", bloqueTitre: "You blocked {prenom}", bloqueSous: "You no longer see each other. Unblock to see their profile again.", discretTitre: "{prenom} keeps a low profile", discretSous: "Their profile is only reachable through their link. You can follow them from here.", discretSousPrive: "Their profile is only reachable through their link. Send them a friend request from here.",
    retirerQ: "Unfollow?", annulerQ: "Cancel request?", suivreRetour: "Follow back",
  },
  de: {
    abonnes: "Follower", abonnements: "Folge ich", publications: "Beiträge",
    suivre: "Folgen", suivi: "Abonniert", demandeEnvoyee: "Angefragt", annulerDemande: "Anfrage zurückziehen",
    public: "Öffentliches Konto", prive: "Privates Konto",
    priveTitre: "Dieses Konto ist privat", priveSous: "Schick eine Anfrage: Sobald {prenom} annimmt, siehst du die Beiträge.",
    soiMeme: "Das ist dein Profil, so wie andere es sehen.", modifier: "Profil bearbeiten", partager: "Profil teilen",
    lienCopie: "Profil-Link kopiert", copieKo: "Kopieren nicht möglich",
    aucunePublication: "{prenom} hat noch nichts gepostet.", aucunePublicationMoi: "Du hast noch nichts gepostet. Teile deinen letzten Lauf mit deinen Followern.",
    introuvable: "Athlet nicht gefunden", introuvableSous: "Dieses Profil existiert nicht oder ist nicht sichtbar.", retour: "Zurück zu Freunde hinzufügen",
    monProfil: "Dein Profil", voirProfil: "Mein Profil ansehen", voirSonProfil: "Profil ansehen", demandes: "Follower-Anfragen",
    accepter: "Annehmen", refuser: "Ablehnen", demandesVide: "Keine offenen Anfragen.", rendrePrive: "Öffentlich oder privat wählen",
    titrePage: "Freunde hinzufügen", sousPage: "Folge Läufern, teile deine Einheiten, motiviert euch gegenseitig.",
    invitationTitre: "Lade deine Freunde ein", invitationSous: "Sie landen direkt auf deinem Profil und folgen dir mit einem Tipp.",
    qrTitre: "Dein QR-Code", qrSous: "Mit der Kamera scannen: Er öffnet dein Profil.", pourToi: "Vorschläge für dich",
    erreur: "Aktion nicht möglich, versuche es erneut.", dejaSuivi: "Du folgst schon allen vorgeschlagenen Athleten.", athlete: "Athlet",
    publierTitre: "Einheit teilen", reessayer: "Erneut versuchen", indispo: "Profil gerade nicht verfügbar. Versuche es gleich noch einmal.", activites: "Aktivitäten", aucuneActivite: "{prenom} hat noch keine Aktivitäten.", aucuneActiviteMoi: "Noch keine Aktivitäten: Verbinde deine Uhr, dann erscheinen sie hier.", activitesCacheesTitre: "Aktivitäten verborgen", cacheAbonnes: "{prenom} zeigt Aktivitäten nur Followern. Folge, um sie zu sehen.", cacheMoi: "{prenom} behält die Aktivitäten für sich.", activiteSansTitre: "Aktivität", distance: "Distanz", duree: "Zeit", allure: "Tempo", denivele: "Höhenmeter", dernieresActivites: "Die letzten {n} Aktivitäten", quiVoit: "Wer sieht meine Aktivitäten?", apercuBandeau: "Vorschau: dein Profil, wie ein Mitglied es sieht, das dir nicht folgt.", apercuQuitter: "Vorschau beenden", confidentialite: "Privatsphäre", plusOptions: "Weitere Optionen", bloquer: "{prenom} blockieren", bloquerConfirme: "{prenom} blockieren? Ihr seht euch nicht mehr (Profil, Suche, Aktivitäten) und gegenseitiges Folgen wird entfernt.", bloqueOk: "{prenom} ist blockiert.", debloqueOk: "{prenom} ist nicht mehr blockiert.", debloquer: "Blockierung aufheben", bloqueTitre: "Du hast {prenom} blockiert", bloqueSous: "Ihr seht euch nicht mehr. Hebe die Blockierung auf, um das Profil wieder zu sehen.", discretTitre: "{prenom} bleibt lieber unsichtbar", discretSous: "Das Profil ist nur über den persönlichen Link erreichbar. Du kannst hier folgen.", discretSousPrive: "Das Profil ist nur über den persönlichen Link erreichbar. Schick hier eine Freundschaftsanfrage.",
    retirerQ: "Nicht mehr folgen?", annulerQ: "Anfrage zurückziehen?", suivreRetour: "Zurückfolgen",
  },
  es: {
    abonnes: "Seguidores", abonnements: "Siguiendo", publications: "Publicaciones",
    suivre: "Seguir", suivi: "Siguiendo", demandeEnvoyee: "Solicitud enviada", annulerDemande: "Cancelar solicitud",
    public: "Cuenta pública", prive: "Cuenta privada",
    priveTitre: "Esta cuenta es privada", priveSous: "Envía una solicitud: en cuanto {prenom} la acepte, verás sus publicaciones.",
    soiMeme: "Este es tu perfil, tal como lo ven los demás.", modifier: "Editar mi perfil", partager: "Compartir perfil",
    lienCopie: "Enlace del perfil copiado", copieKo: "No se pudo copiar",
    aucunePublication: "{prenom} aún no ha publicado nada.", aucunePublicationMoi: "Aún no has publicado nada. Comparte tu última salida con tus seguidores.",
    introuvable: "Atleta no encontrado", introuvableSous: "Este perfil no existe o no es visible.", retour: "Volver a Añadir amigos",
    monProfil: "Tu perfil", voirProfil: "Ver mi perfil", voirSonProfil: "Ver su perfil", demandes: "Solicitudes de seguimiento",
    accepter: "Aceptar", refuser: "Rechazar", demandesVide: "No hay solicitudes pendientes.", rendrePrive: "Elegir público o privado",
    titrePage: "Añadir amigos", sousPage: "Sigue a corredores, comparte tus salidas, motivaos juntos.",
    invitationTitre: "Invita a tus amigos", invitationSous: "Llegan directamente a tu perfil y te siguen con un toque.",
    qrTitre: "Tu código QR", qrSous: "Escanéalo con la cámara: abre tu perfil.", pourToi: "Sugerencias para ti",
    erreur: "No se pudo hacer, inténtalo de nuevo.", dejaSuivi: "Ya sigues a todos los atletas sugeridos.", athlete: "Atleta",
    publierTitre: "Compartir una salida", reessayer: "Reintentar", indispo: "Perfil no disponible ahora mismo. Inténtalo de nuevo en un momento.", activites: "Actividades", aucuneActivite: "{prenom} aún no tiene actividades.", aucuneActiviteMoi: "Aún no hay actividades: conecta tu reloj y aparecerán aquí.", activitesCacheesTitre: "Actividades ocultas", cacheAbonnes: "{prenom} solo muestra sus actividades a sus seguidores. Síguele para verlas.", cacheMoi: "{prenom} guarda sus actividades para sí.", activiteSansTitre: "Actividad", distance: "Distancia", duree: "Tiempo", allure: "Ritmo", denivele: "Desnivel +", dernieresActivites: "Las {n} últimas actividades", quiVoit: "¿Quién ve mis actividades?", apercuBandeau: "Vista previa: tu perfil tal como lo ve un miembro que no te sigue.", apercuQuitter: "Salir de la vista previa", confidentialite: "Privacidad", plusOptions: "Más opciones", bloquer: "Bloquear a {prenom}", bloquerConfirme: "¿Bloquear a {prenom}? Ya no os veréis (perfil, búsqueda, actividades) y se quitarán los seguimientos mutuos.", bloqueOk: "{prenom} está bloqueado.", debloqueOk: "{prenom} está desbloqueado.", debloquer: "Desbloquear", bloqueTitre: "Has bloqueado a {prenom}", bloqueSous: "Ya no os veis. Desbloquea para volver a ver su perfil.", discretTitre: "{prenom} prefiere pasar desapercibido", discretSous: "Su perfil solo es accesible con su enlace. Puedes seguirle desde aquí.", discretSousPrive: "Su perfil solo es accesible con su enlace. Envíale una solicitud de amistad desde aquí.",
    retirerQ: "¿Dejar de seguir?", annulerQ: "¿Cancelar la solicitud?", suivreRetour: "Seguir también",
  },
  pt: {
    abonnes: "Seguidores", abonnements: "A seguir", publications: "Publicações",
    suivre: "Seguir", suivi: "A seguir", demandeEnvoyee: "Pedido enviado", annulerDemande: "Cancelar pedido",
    public: "Conta pública", prive: "Conta privada",
    priveTitre: "Esta conta é privada", priveSous: "Envia um pedido: assim que {prenom} aceitar, vês as publicações.",
    soiMeme: "Este é o teu perfil, tal como os outros o veem.", modifier: "Editar o meu perfil", partager: "Partilhar perfil",
    lienCopie: "Ligação do perfil copiada", copieKo: "Não foi possível copiar",
    aucunePublication: "{prenom} ainda não publicou nada.", aucunePublicationMoi: "Ainda não publicaste nada. Partilha a tua última saída com os teus seguidores.",
    introuvable: "Atleta não encontrado", introuvableSous: "Este perfil não existe ou não está visível.", retour: "Voltar a Adicionar amigos",
    monProfil: "O teu perfil", voirProfil: "Ver o meu perfil", voirSonProfil: "Ver o perfil", demandes: "Pedidos para seguir",
    accepter: "Aceitar", refuser: "Recusar", demandesVide: "Sem pedidos pendentes.", rendrePrive: "Escolher pública ou privada",
    titrePage: "Adicionar amigos", sousPage: "Segue corredores, partilha as tuas saídas, motivem-se juntos.",
    invitationTitre: "Convida os teus amigos", invitationSous: "Chegam diretamente ao teu perfil e seguem-te com um toque.",
    qrTitre: "O teu código QR", qrSous: "Lê-o com a câmara: abre o teu perfil.", pourToi: "Sugestões para ti",
    erreur: "Não foi possível, tenta novamente.", dejaSuivi: "Já segues todos os atletas sugeridos.", athlete: "Atleta",
    publierTitre: "Partilhar uma saída", reessayer: "Tentar de novo", indispo: "Perfil indisponível de momento. Tenta novamente daqui a pouco.", activites: "Atividades", aucuneActivite: "{prenom} ainda não tem atividades.", aucuneActiviteMoi: "Ainda sem atividades: liga o teu relógio e elas aparecem aqui.", activitesCacheesTitre: "Atividades ocultas", cacheAbonnes: "{prenom} só mostra as atividades aos seguidores. Segue para as ver.", cacheMoi: "{prenom} guarda as atividades para si.", activiteSansTitre: "Atividade", distance: "Distância", duree: "Tempo", allure: "Ritmo", denivele: "Desnível +", dernieresActivites: "As {n} últimas atividades", quiVoit: "Quem vê as minhas atividades?", apercuBandeau: "Pré-visualização: o teu perfil tal como um membro que não te segue o vê.", apercuQuitter: "Sair da pré-visualização", confidentialite: "Privacidade", plusOptions: "Mais opções", bloquer: "Bloquear {prenom}", bloquerConfirme: "Bloquear {prenom}? Deixam de se ver (perfil, pesquisa, atividades) e os seguimentos mútuos são removidos.", bloqueOk: "{prenom} está bloqueado.", debloqueOk: "{prenom} está desbloqueado.", debloquer: "Desbloquear", bloqueTitre: "Bloqueaste {prenom}", bloqueSous: "Deixaram de se ver. Desbloqueia para voltar a ver o perfil.", discretTitre: "{prenom} prefere passar despercebido", discretSous: "O perfil só é acessível pelo link pessoal. Podes segui-lo daqui.", discretSousPrive: "O perfil só é acessível pelo link pessoal. Envia-lhe um pedido de amizade daqui.",
    retirerQ: "Deixar de seguir?", annulerQ: "Cancelar o pedido?", suivreRetour: "Seguir de volta",
  },
};

export const avecPrenom = (s: string, prenom: string) => s.replace("{prenom}", prenom);
