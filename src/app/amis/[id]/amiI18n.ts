/** Les textes de la page publique d'invitation (/amis/<id>), dans les cinq langues. */
export type TextesAmi = {
  titre: string; sous: string; titreSansNom: string; sousSansNom: string;
  connexion: string; inscription: string; introuvable: string; introuvableSous: string;
  panne: string; panneSous: string; decouvrir: string;
};
export const AMI_I18N: Record<string, TextesAmi> = {
  fr: {
    titre: "{prenom} t'invite sur Pacevo",
    sous: "Connecte-toi ou crée ton compte : tu pourras suivre {prenom} juste après, et voir ses sorties dans ton fil.",
    connexion: "Se connecter", inscription: "Créer un compte",
    introuvable: "Invitation introuvable",
    introuvableSous: "Ce lien ne mène à aucun athlète visible. Demande à ton ami de te montrer à nouveau son QR code, dans Pacevo › Ajouter des amis.",
    titreSansNom: "Un ami t'invite sur Pacevo",
    sousSansNom: "Connecte-toi ou crée ton compte : tu pourras le suivre juste après, et voir ses sorties dans ton fil.",
    panne: "Invitation momentanément illisible",
    panneSous: "Pacevo n'arrive pas à lire cette invitation pour l'instant. Recharge la page dans un instant : le lien, lui, est bon.",
    decouvrir: "Découvrir Pacevo",
  },
  en: {
    titre: "{prenom} invites you to Pacevo",
    sous: "Sign in or create your account: you'll be able to follow {prenom} right after, and see their runs in your feed.",
    connexion: "Sign in", inscription: "Create an account",
    introuvable: "Invitation not found",
    introuvableSous: "This link doesn't lead to any visible athlete. Ask your friend to show you their QR code again, in Pacevo › Add friends.",
    titreSansNom: "A friend invites you to Pacevo",
    sousSansNom: "Sign in or create your account: you'll be able to follow them right after, and see their runs in your feed.",
    panne: "Invitation temporarily unreadable",
    panneSous: "Pacevo can't read this invitation right now. Reload the page in a moment: the link itself is fine.",
    decouvrir: "Discover Pacevo",
  },
  de: {
    titre: "{prenom} lädt dich zu Pacevo ein",
    sous: "Melde dich an oder erstelle dein Konto: gleich danach kannst du {prenom} folgen und seine Läufe in deinem Feed sehen.",
    connexion: "Anmelden", inscription: "Konto erstellen",
    introuvable: "Einladung nicht gefunden",
    introuvableSous: "Dieser Link führt zu keinem sichtbaren Athleten. Bitte deinen Freund, dir seinen QR-Code noch einmal zu zeigen, in Pacevo › Freunde hinzufügen.",
    titreSansNom: "Ein Freund lädt dich zu Pacevo ein",
    sousSansNom: "Melde dich an oder erstelle dein Konto: gleich danach kannst du ihm folgen und seine Läufe in deinem Feed sehen.",
    panne: "Einladung gerade nicht lesbar",
    panneSous: "Pacevo kann diese Einladung gerade nicht lesen. Lade die Seite gleich neu: Der Link selbst ist in Ordnung.",
    decouvrir: "Pacevo entdecken",
  },
  es: {
    titre: "{prenom} te invita a Pacevo",
    sous: "Inicia sesión o crea tu cuenta: podrás seguir a {prenom} justo después y ver sus salidas en tu feed.",
    connexion: "Iniciar sesión", inscription: "Crear una cuenta",
    introuvable: "Invitación no encontrada",
    introuvableSous: "Este enlace no lleva a ningún atleta visible. Pide a tu amigo que te muestre de nuevo su código QR, en Pacevo › Añadir amigos.",
    titreSansNom: "Un amigo te invita a Pacevo",
    sousSansNom: "Inicia sesión o crea tu cuenta: podrás seguirle justo después y ver sus salidas en tu feed.",
    panne: "Invitación ilegible por el momento",
    panneSous: "Pacevo no consigue leer esta invitación ahora mismo. Recarga la página en un momento: el enlace es correcto.",
    decouvrir: "Descubrir Pacevo",
  },
  pt: {
    titre: "{prenom} convida-te para a Pacevo",
    sous: "Inicia sessão ou cria a tua conta: poderás seguir {prenom} logo a seguir e ver as suas saídas no teu feed.",
    connexion: "Iniciar sessão", inscription: "Criar conta",
    introuvable: "Convite não encontrado",
    introuvableSous: "Esta ligação não leva a nenhum atleta visível. Pede ao teu amigo para te mostrar de novo o código QR, em Pacevo › Adicionar amigos.",
    titreSansNom: "Um amigo convida-te para a Pacevo",
    sousSansNom: "Inicia sessão ou cria a tua conta: poderás segui-lo logo a seguir e ver as suas saídas no teu feed.",
    panne: "Convite ilegível de momento",
    panneSous: "A Pacevo não consegue ler este convite agora. Recarrega a página daqui a pouco: a ligação está correta.",
    decouvrir: "Descobrir a Pacevo",
  },
};

/**
 * Le titre et la phrase de l'invitation. ⚠️ SANS PRÉNOM (crash test du 16/12/2026) : un athlète
 * inscrit sans nom donnait « t'invite sur Pacevo » et « tu pourras suivre  juste après » —
 * une phrase trouée, sur la première page que voit l'ami invité. Sans prénom, la phrase neutre.
 */
export function textesInvitation(L: TextesAmi, prenom: string | null | undefined): { titre: string; sous: string } {
  const p = (prenom ?? "").trim();
  if (!p) return { titre: L.titreSansNom, sous: L.sousSansNom };
  return { titre: L.titre.split("{prenom}").join(p), sous: L.sous.split("{prenom}").join(p) };
}
