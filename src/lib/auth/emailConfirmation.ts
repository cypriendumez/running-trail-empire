import { coquilleEmail, ech } from "@/lib/newsletter/gabarit";
import { bouton } from "@/lib/notify/gabarit";
import { normLang } from "@/lib/i18n/base";

/**
 * L'E-MAIL DE CONFIRMATION D'INSCRIPTION — le nôtre, pas celui de Supabase.
 *
 * ⚠️ CE QUI PARTAIT AVANT. Le gabarit par défaut de Supabase : « Confirm your email
 * address », en ANGLAIS quelle que soit la langue choisie, expédié par
 * `noreply@mail.app.supabase.io`, sans logo, sans un mot sur Pacevo. C'est le TOUT
 * PREMIER message qu'une personne reçoit après avoir donné son adresse et son mot de
 * passe — celui qui décide si elle clique ou si elle referme l'onglet. Un message qui
 * porte le nom d'un prestataire inconnu ressemble exactement à ce qu'on apprend à ne
 * pas ouvrir.
 *
 * ── POURQUOI ON NE PASSE PAS PAR LE TABLEAU DE BORD ──────────────────────────
 * Supabase permet de personnaliser ses gabarits et de brancher un SMTP maison, mais
 * seulement à la main, dans son interface — donc invérifiable par un test et invisible
 * dans l'historique du dépôt. En générant le lien côté serveur (`generateLink`) et en
 * envoyant NOTRE message, la mise en forme vit dans le code, se relit, se teste, et
 * suit l'application si elle change d'hébergeur.
 *
 * ⚠️ Le lien est à USAGE UNIQUE et daté : il ne se journalise pas et ne se met pas en
 * cache. Il ne doit apparaître nulle part ailleurs que dans ce message.
 */
type Bloc = { objet: string; titre: string; p1: string; bouton: string; p2: string; secours: string; pied: string };

const T: Record<string, Bloc> = {
  fr: {
    objet: "Confirme ton adresse e-mail pour Pacevo",
    titre: "Confirme ton adresse e-mail",
    p1: "Clique sur le bouton pour activer ton compte Pacevo. Tu répondras ensuite à quelques questions pour préparer ton plan.",
    bouton: "Confirmer mon adresse",
    p2: "Ce lien ne sert qu'une fois. S'il ne marche plus, connecte-toi sur pacevo.fr\u00a0: tu pourras en demander un autre.",
    secours: "Si le bouton ne fonctionne pas, copie ce lien dans ton navigateur :",
    pied: "Tu reçois ce message parce qu'un compte Pacevo vient d'être créé avec cette adresse. Si ce n'est pas toi, ignore-le : sans confirmation, le compte reste inutilisable.",
  },
  en: {
    objet: "Confirm your email address for Pacevo",
    titre: "Confirm your email address",
    p1: "Click the button to activate your Pacevo account. You'll then answer a few questions to prepare your plan.",
    bouton: "Confirm my address",
    p2: "This link works only once. If it no longer works, log in at pacevo.fr and you can ask for a new one.",
    secours: "If the button doesn't work, copy this link into your browser:",
    pied: "You're getting this because a Pacevo account was just created with this address. If it wasn't you, ignore it: without confirmation the account stays unusable.",
  },
  de: {
    objet: "Bestätige deine E-Mail-Adresse für Pacevo",
    titre: "Bestätige deine E-Mail-Adresse",
    p1: "Klicke auf den Button, um dein Pacevo-Konto zu aktivieren. Danach beantwortest du ein paar Fragen, damit dein Plan erstellt werden kann.",
    bouton: "Adresse bestätigen",
    p2: "Dieser Link funktioniert nur einmal. Geht er nicht mehr, melde dich auf pacevo.fr an: Dort kannst du einen neuen anfordern.",
    secours: "Wenn der Button nicht funktioniert, kopiere diesen Link in deinen Browser:",
    pied: "Du erhältst diese Nachricht, weil gerade ein Pacevo-Konto mit dieser Adresse erstellt wurde. Warst du das nicht, ignoriere sie: Ohne Bestätigung bleibt das Konto unbrauchbar.",
  },
  es: {
    objet: "Confirma tu dirección de correo para Pacevo",
    titre: "Confirma tu dirección de correo",
    p1: "Haz clic en el botón para activar tu cuenta Pacevo. Después responderás a unas preguntas para preparar tu plan.",
    bouton: "Confirmar mi dirección",
    p2: "Este enlace sirve una sola vez. Si ya no funciona, inicia sesión en pacevo.fr y podrás pedir otro.",
    secours: "Si el botón no funciona, copia este enlace en tu navegador:",
    pied: "Recibes este mensaje porque se acaba de crear una cuenta Pacevo con esta dirección. Si no has sido tú, ignóralo: sin confirmación la cuenta queda inutilizable.",
  },
  pt: {
    objet: "Confirma o teu endereço de e-mail para o Pacevo",
    titre: "Confirma o teu endereço de e-mail",
    p1: "Clica no botão para ativar a tua conta Pacevo. Depois respondes a algumas perguntas para preparar o teu plano.",
    bouton: "Confirmar o meu endereço",
    p2: "Este link serve uma única vez. Se já não funcionar, inicia sessão em pacevo.fr e poderás pedir outro.",
    secours: "Se o botão não funcionar, copia este link para o teu navegador:",
    pied: "Recebes esta mensagem porque acabou de ser criada uma conta Pacevo com este endereço. Se não foste tu, ignora-a: sem confirmação a conta fica inutilizável.",
  },
};

/**
 * L'E-MAIL DE RÉINITIALISATION DU MOT DE PASSE — le nôtre, pas celui de Supabase.
 *
 * ⚠️ CE QUI PARTAIT AVANT (constaté le 13/09/2026). `resetPasswordForEmail()` déclenche le
 * gabarit « Reset Your Password » du tableau de bord Supabase : en ANGLAIS, sans logo, avec
 * un lien nu « Reset Password ». Il est arrivé DANS LES INDÉSIRABLES d'Outlook — un contenu
 * anglais générique sur un domaine tout neuf a exactement la signature d'un hameçonnage.
 * Comme pour l'inscription, on génère le lien nous-mêmes (`generateLink` type `recovery`) et
 * on envoie NOTRE message : logo, français, expéditeur unique (`RESEND_FROM`), lien
 * `token_hash` robuste multi-navigateur. Un même expéditeur pour tous nos e-mails aide aussi
 * la réputation du domaine à se construire — donc à sortir des indésirables.
 */
const R: Record<string, Bloc> = {
  fr: {
    objet: "Réinitialise ton mot de passe — Pacevo",
    titre: "Nouveau mot de passe",
    p1: "Tu as demandé à réinitialiser ton mot de passe Pacevo. Clique ci-dessous pour en choisir un nouveau.",
    bouton: "Choisir un nouveau mot de passe",
    p2: "Ce lien expire dans une heure et ne sert qu'une fois.",
    secours: "Si le bouton ne fonctionne pas, copie cette adresse dans ton navigateur :",
    pied: "Tu reçois ce message parce qu'une réinitialisation a été demandée pour cette adresse. Si ce n'est pas toi, ignore-le : ton mot de passe actuel reste valable.",
  },
  en: {
    objet: "Reset your password — Pacevo",
    titre: "New password",
    p1: "You asked to reset your Pacevo password. Click below to choose a new one.",
    bouton: "Choose a new password",
    p2: "This link expires in one hour and works once.",
    secours: "If the button doesn't work, copy this address into your browser:",
    pied: "You're getting this because a reset was requested for this address. If it wasn't you, ignore it: your current password still works.",
  },
  de: {
    objet: "Setze dein Passwort zurück — Pacevo",
    titre: "Neues Passwort",
    p1: "Du hast angefragt, dein Pacevo-Passwort zurückzusetzen. Klicke unten, um ein neues zu wählen.",
    bouton: "Neues Passwort wählen",
    p2: "Dieser Link läuft in einer Stunde ab und funktioniert einmal.",
    secours: "Wenn der Button nicht funktioniert, kopiere diese Adresse in deinen Browser:",
    pied: "Du erhältst diese Nachricht, weil für diese Adresse ein Zurücksetzen angefragt wurde. Warst du das nicht, ignoriere sie: Dein aktuelles Passwort bleibt gültig.",
  },
  es: {
    objet: "Restablece tu contraseña — Pacevo",
    titre: "Nueva contraseña",
    p1: "Has pedido restablecer tu contraseña de Pacevo. Haz clic abajo para elegir una nueva.",
    bouton: "Elegir una nueva contraseña",
    p2: "Este enlace caduca en una hora y sirve una sola vez.",
    secours: "Si el botón no funciona, copia esta dirección en tu navegador:",
    pied: "Recibes este mensaje porque se solicitó un restablecimiento para esta dirección. Si no has sido tú, ignóralo: tu contraseña actual sigue siendo válida.",
  },
  pt: {
    objet: "Repõe a tua palavra-passe — Pacevo",
    titre: "Nova palavra-passe",
    p1: "Pediste para repor a tua palavra-passe Pacevo. Clica abaixo para escolher uma nova.",
    bouton: "Escolher uma nova palavra-passe",
    p2: "Esta ligação expira numa hora e serve uma única vez.",
    secours: "Se o botão não funcionar, copia este endereço para o teu navegador:",
    pied: "Recebes esta mensagem porque foi pedida uma reposição para este endereço. Se não foste tu, ignora-a: a tua palavra-passe atual continua válida.",
  },
};

/**
 * LE PREMIER MOT DE PASSE d'un compte ouvert avec Google — même lien que la réinitialisation,
 * autres mots. Ajouté le 11/10/2026, quand l'écran de connexion s'est mis à proposer « Je
 * préfère un mot de passe » aux comptes Google (voir `components/auth/AideCompte`).
 */
const P: Record<string, Bloc> = {
  fr: {
    objet: "Choisis ton mot de passe — Pacevo",
    titre: "Ton mot de passe",
    p1: "Ton compte Pacevo s'ouvre avec {fournisseur}. Choisis un mot de passe pour pouvoir aussi te connecter avec ton adresse e-mail ; {fournisseur} continuera de marcher.",
    bouton: "Choisir mon mot de passe",
    p2: "Ce lien expire dans une heure et ne sert qu'une fois.",
    secours: "Si le bouton ne fonctionne pas, copie cette adresse dans ton navigateur :",
    pied: "Tu reçois ce message parce qu'un mot de passe a été demandé pour cette adresse. Si ce n'est pas toi, ignore-le : ton compte n'a pas changé.",
  },
  en: {
    objet: "Choose your password — Pacevo",
    titre: "Your password",
    p1: "Your Pacevo account opens with {fournisseur}. Choose a password so you can also log in with your email address; {fournisseur} will keep working.",
    bouton: "Choose my password",
    p2: "This link expires in one hour and works once.",
    secours: "If the button doesn't work, copy this address into your browser:",
    pied: "You're getting this because a password was requested for this address. If it wasn't you, ignore it: your account hasn't changed.",
  },
  de: {
    objet: "Wähle dein Passwort — Pacevo",
    titre: "Dein Passwort",
    p1: "Dein Pacevo-Konto öffnet sich mit {fournisseur}. Wähle ein Passwort, um dich auch mit deiner E-Mail-Adresse anzumelden; {fournisseur} funktioniert weiterhin.",
    bouton: "Mein Passwort wählen",
    p2: "Dieser Link läuft in einer Stunde ab und funktioniert einmal.",
    secours: "Wenn der Button nicht funktioniert, kopiere diese Adresse in deinen Browser:",
    pied: "Du erhältst diese Nachricht, weil für diese Adresse ein Passwort angefordert wurde. Warst du das nicht, ignoriere sie: Dein Konto ist unverändert.",
  },
  es: {
    objet: "Elige tu contraseña — Pacevo",
    titre: "Tu contraseña",
    p1: "Tu cuenta Pacevo se abre con {fournisseur}. Elige una contraseña para entrar también con tu dirección de correo; {fournisseur} seguirá funcionando.",
    bouton: "Elegir mi contraseña",
    p2: "Este enlace caduca en una hora y sirve una sola vez.",
    secours: "Si el botón no funciona, copia esta dirección en tu navegador:",
    pied: "Recibes este mensaje porque se pidió una contraseña para esta dirección. Si no has sido tú, ignóralo: tu cuenta no ha cambiado.",
  },
  pt: {
    objet: "Escolhe a tua palavra-passe — Pacevo",
    titre: "A tua palavra-passe",
    p1: "A tua conta Pacevo abre-se com {fournisseur}. Escolhe uma palavra-passe para entrares também com o teu endereço de e-mail; o {fournisseur} continua a funcionar.",
    bouton: "Escolher a minha palavra-passe",
    p2: "Esta ligação expira numa hora e serve uma única vez.",
    secours: "Se o botão não funcionar, copia este endereço para o teu navegador:",
    pied: "Recebes esta mensagem porque foi pedida uma palavra-passe para este endereço. Se não foste tu, ignora-a: a tua conta não mudou.",
  },
};

/**
 * Sur un téléphone, le titre se coupait « Confirme ton adresse e- / mail ». Un mot composé COURT
 * reste entier ; un long (« Zwei-Faktor-Authentifizierung ») garde ses coupures, sinon il déborde.
 */
function titreInsecable(titre: string): string {
  return ech(titre).replace(/[^\s<>&;]+-[^\s<>&;]+/g, (mot) => (mot.length <= 14 ? `<span style="white-space:nowrap">${mot}</span>` : mot));
}

/**
 * Rendu commun aux e-mails d'authentification : un bouton, un lien de secours.
 *
 * ⚠️ LA LANGUE VA JUSQU'À L'HABILLAGE (23/12/2026). Elle ne servait qu'à choisir les phrases :
 * un coureur allemand recevait « Bestätige deine E-Mail-Adresse » sous la devise « Ton coach de
 * course à pied et de trail », dans un document déclaré `lang="fr"` (les lecteurs d'écran le
 * lisaient avec la voix française). L'objet et la première phrase y vont aussi : c'est la ligne
 * lue dans la LISTE des messages, restée vide.
 *
 * Le bouton est celui de tous les mails de Pacevo (`bouton`, une cellule de tableau) : le lien
 * stylé d'avant perdait son fond et ses marges dans Outlook pour Windows.
 */
function rendreEmailLien(t: Bloc, base: string, lien: string, lang: string): { objet: string; html: string; texte: string } {
  const corps = `
      <h1 style="margin:0 0 12px;font-size:24px;line-height:1.25;color:#18181b;font-weight:800">${titreInsecable(t.titre)}</h1>
      <p style="margin:0;font-size:15px;line-height:1.7;color:#52525b">${ech(t.p1)}</p>

      ${bouton(lien, t.bouton)}

      <p style="margin:20px 0 0;font-size:13px;line-height:1.6;color:#71717a">${ech(t.p2)}</p>

      <div style="margin-top:22px;padding-top:18px;border-top:1px solid #f4f4f5">
        <p style="margin:0 0 6px;font-size:12px;color:#71717a">${ech(t.secours)}</p>
        <p style="margin:0;font-size:12px;line-height:1.5;color:#71717a;word-break:break-all">${ech(lien)}</p>
      </div>`;
  return {
    objet: t.objet,
    html: coquilleEmail({ base, corps, pied: `<p style="margin:0">${ech(t.pied)}</p>`, lang: normLang(lang), sujet: t.objet, apercu: t.p1 }),
    texte: `${t.titre}\n\n${t.p1}\n\n${t.bouton} : ${lien}\n\n${t.p2}\n\n${t.pied}`,
  };
}

export function emailInscription(lang: string, base: string, lien: string): { objet: string; html: string; texte: string } {
  return rendreEmailLien(T[lang] ?? T.fr, base, lien, lang);
}

/**
 * Réinitialisation — ou PREMIER mot de passe d'un compte ouvert avec Google/Apple
 * (`premier`) : le même lien `recovery` sert aux deux (GoTrue v2.197 : `addingFirstPassword`),
 * mais « réinitialise ton mot de passe » serait faux pour qui n'en a jamais eu.
 */
export function emailReinitialisation(
  lang: string, base: string, lien: string, premier: "google" | "apple" | null = null,
): { objet: string; html: string; texte: string } {
  if (!premier) return rendreEmailLien(R[lang] ?? R.fr, base, lien, lang);
  const t = P[lang] ?? P.fr;
  const nom = premier === "apple" ? "Apple" : "Google";
  return rendreEmailLien({ ...t, p1: t.p1.replaceAll("{fournisseur}", nom) }, base, lien, lang);
}

/**
 * DOUBLE AUTHENTIFICATION — « J'ai perdu mon téléphone » (08/11/2026, choix de Cyprien : la
 * récupération passe par un lien e-mail). Le lien ouvre une session `recovery` et mène à
 * `/verification-2fa/retrait`, où un clic retire le second facteur.
 */
const D: Record<string, Bloc> = {
  fr: {
    objet: "Retirer la double authentification — Pacevo",
    titre: "Téléphone perdu ?",
    p1: "Si tu n'as rien demandé, ne clique pas : quelqu'un connaît ton mot de passe, change-le. Si c'est bien toi (« J'ai perdu mon téléphone »), clique ci-dessous pour retirer la double authentification : tu te connecteras ensuite avec ton seul mot de passe, et tu pourras la réactiver dans Réglages → Sécurité.",
    bouton: "Retirer la double authentification",
    p2: "Ce lien expire dans une heure et ne sert qu'une fois.",
    secours: "Si le bouton ne fonctionne pas, copie cette adresse dans ton navigateur :",
    pied: "Tu reçois ce message parce qu'un retrait de la double authentification a été demandé depuis une session ouverte avec ton mot de passe. Si ce n'est pas toi, ignore-le et change ton mot de passe : quelqu'un le connaît.",
  },
  en: {
    objet: "Remove two-factor authentication — Pacevo",
    titre: "Lost your phone?",
    p1: "If you didn't ask for this, don't click: someone knows your password, change it. If it was you (“I lost my phone”), click below to remove two-factor authentication: you'll then log in with your password alone, and you can turn it back on in Settings → Security.",
    bouton: "Remove two-factor authentication",
    p2: "This link expires in one hour and works once.",
    secours: "If the button doesn't work, copy this address into your browser:",
    pied: "You're getting this because removing two-factor authentication was requested from a session opened with your password. If it wasn't you, ignore it and change your password: someone knows it.",
  },
  de: {
    objet: "Zwei-Faktor-Authentifizierung entfernen — Pacevo",
    titre: "Handy verloren?",
    p1: "Hast du nichts angefordert, klicke nicht: Jemand kennt dein Passwort, ändere es. Warst du es („Ich habe mein Handy verloren“), klicke unten, um die Zwei-Faktor-Authentifizierung zu entfernen: Danach meldest du dich nur mit deinem Passwort an und kannst sie unter Einstellungen → Sicherheit wieder einschalten.",
    bouton: "Zwei-Faktor-Authentifizierung entfernen",
    p2: "Dieser Link läuft in einer Stunde ab und funktioniert einmal.",
    secours: "Wenn der Button nicht funktioniert, kopiere diese Adresse in deinen Browser:",
    pied: "Du erhältst diese Nachricht, weil das Entfernen der Zwei-Faktor-Authentifizierung aus einer mit deinem Passwort geöffneten Sitzung angefordert wurde. Warst du das nicht, ignoriere sie und ändere dein Passwort: Jemand kennt es.",
  },
  es: {
    objet: "Quitar la verificación en dos pasos — Pacevo",
    titre: "¿Has perdido el teléfono?",
    p1: "Si no has pedido nada, no hagas clic: alguien conoce tu contraseña, cámbiala. Si has sido tú («He perdido el teléfono»), haz clic abajo para quitar la verificación en dos pasos: después entrarás solo con tu contraseña y podrás volver a activarla en Ajustes → Seguridad.",
    bouton: "Quitar la verificación en dos pasos",
    p2: "Este enlace caduca en una hora y sirve una sola vez.",
    secours: "Si el botón no funciona, copia esta dirección en tu navegador:",
    pied: "Recibes este mensaje porque se pidió quitar la verificación en dos pasos desde una sesión abierta con tu contraseña. Si no has sido tú, ignóralo y cambia tu contraseña: alguien la conoce.",
  },
  pt: {
    objet: "Remover a verificação em dois passos — Pacevo",
    titre: "Perdeste o telemóvel?",
    p1: "Se não pediste nada, não cliques: alguém conhece a tua palavra-passe, muda-a. Se foste tu («Perdi o telemóvel»), clica abaixo para remover a verificação em dois passos: depois entras só com a tua palavra-passe e podes voltar a ativá-la em Definições → Segurança.",
    bouton: "Remover a verificação em dois passos",
    p2: "Esta ligação expira numa hora e serve uma única vez.",
    secours: "Se o botão não funcionar, copia este endereço para o teu navegador:",
    pied: "Recebes esta mensagem porque foi pedida a remoção da verificação em dois passos a partir de uma sessão aberta com a tua palavra-passe. Se não foste tu, ignora-a e muda a tua palavra-passe: alguém a conhece.",
  },
};

/** L'avis envoyé APRÈS chaque retrait : si ce n'était pas le titulaire, il le sait tout de suite. */
const N: Record<string, Bloc> = {
  fr: {
    objet: "Double authentification retirée — Pacevo",
    titre: "Double authentification retirée",
    p1: "La double authentification de ton compte Pacevo vient d'être retirée, après un clic sur le lien envoyé à cette adresse. Ton compte s'ouvre désormais avec ton seul mot de passe.",
    bouton: "La réactiver dans mes réglages",
    p2: "Si ce n'est pas toi, change tout de suite ton mot de passe et réactive la double authentification.",
    secours: "Si le bouton ne fonctionne pas, copie cette adresse dans ton navigateur :",
    pied: "Message de sécurité envoyé à chaque retrait de la double authentification.",
  },
  en: {
    objet: "Two-factor authentication removed — Pacevo",
    titre: "Two-factor authentication removed",
    p1: "Two-factor authentication was just removed from your Pacevo account, after a click on the link sent to this address. Your account now opens with your password alone.",
    bouton: "Turn it back on in my settings",
    p2: "If it wasn't you, change your password right away and turn two-factor authentication back on.",
    secours: "If the button doesn't work, copy this address into your browser:",
    pied: "Security message sent every time two-factor authentication is removed.",
  },
  de: {
    objet: "Zwei-Faktor-Authentifizierung entfernt — Pacevo",
    titre: "Zwei-Faktor-Authentifizierung entfernt",
    p1: "Die Zwei-Faktor-Authentifizierung deines Pacevo-Kontos wurde gerade entfernt, nach einem Klick auf den an diese Adresse gesendeten Link. Dein Konto öffnet sich jetzt nur mit deinem Passwort.",
    bouton: "In meinen Einstellungen wieder einschalten",
    p2: "Warst du das nicht, ändere sofort dein Passwort und schalte die Zwei-Faktor-Authentifizierung wieder ein.",
    secours: "Wenn der Button nicht funktioniert, kopiere diese Adresse in deinen Browser:",
    pied: "Sicherheitsnachricht, die bei jedem Entfernen der Zwei-Faktor-Authentifizierung gesendet wird.",
  },
  es: {
    objet: "Verificación en dos pasos quitada — Pacevo",
    titre: "Verificación en dos pasos quitada",
    p1: "Se acaba de quitar la verificación en dos pasos de tu cuenta Pacevo, tras un clic en el enlace enviado a esta dirección. Tu cuenta se abre ahora solo con tu contraseña.",
    bouton: "Volver a activarla en mis ajustes",
    p2: "Si no has sido tú, cambia tu contraseña enseguida y vuelve a activar la verificación en dos pasos.",
    secours: "Si el botón no funciona, copia esta dirección en tu navegador:",
    pied: "Mensaje de seguridad enviado cada vez que se quita la verificación en dos pasos.",
  },
  pt: {
    objet: "Verificação em dois passos removida — Pacevo",
    titre: "Verificação em dois passos removida",
    p1: "A verificação em dois passos da tua conta Pacevo acabou de ser removida, após um clique na ligação enviada para este endereço. A tua conta abre-se agora só com a tua palavra-passe.",
    bouton: "Voltar a ativá-la nas minhas definições",
    p2: "Se não foste tu, muda já a tua palavra-passe e volta a ativar a verificação em dois passos.",
    secours: "Se o botão não funcionar, copia este endereço para o teu navegador:",
    pied: "Mensagem de segurança enviada sempre que a verificação em dois passos é removida.",
  },
};

/**
 * L'avis envoyé quand la désactivation vient des RÉGLAGES (01/01/2027) : même message que `N`, sauf
 * la cause et le pied (« à chaque retrait » serait faux, voir `desactiverDeuxFacteurs`). Sans parler de « seul mot de passe » : un compte peut aussi s'ouvrir avec Google.
 */
const DESACTIVEE: Record<string, Pick<Bloc, "objet" | "titre" | "p1" | "pied">> = {
  fr: {
    objet: "Double authentification désactivée — Pacevo",
    titre: "Double authentification désactivée",
    p1: "La double authentification vient d'être désactivée depuis les réglages de ton compte Pacevo. Le code à 6 chiffres n'est plus demandé à la connexion.",
    pied: "Message de sécurité envoyé quand la double authentification est désactivée depuis les réglages.",
  },
  en: {
    objet: "Two-factor authentication turned off — Pacevo",
    titre: "Two-factor authentication turned off",
    p1: "Two-factor authentication was just turned off from your Pacevo account settings. The 6-digit code is no longer asked for when you log in.",
    pied: "Security message sent when two-factor authentication is turned off from the settings.",
  },
  de: {
    objet: "Zwei-Faktor-Authentifizierung ausgeschaltet — Pacevo",
    titre: "Zwei-Faktor-Authentifizierung ausgeschaltet",
    p1: "Die Zwei-Faktor-Authentifizierung wurde gerade in den Einstellungen deines Pacevo-Kontos ausgeschaltet. Der 6-stellige Code wird bei der Anmeldung nicht mehr abgefragt.",
    pied: "Sicherheitsnachricht, die gesendet wird, wenn die Zwei-Faktor-Authentifizierung in den Einstellungen ausgeschaltet wird.",
  },
  es: {
    objet: "Verificación en dos pasos desactivada — Pacevo",
    titre: "Verificación en dos pasos desactivada",
    p1: "Se acaba de desactivar la verificación en dos pasos desde los ajustes de tu cuenta Pacevo. Ya no se pide el código de 6 cifras al iniciar sesión.",
    pied: "Mensaje de seguridad enviado cuando se desactiva la verificación en dos pasos desde los ajustes.",
  },
  pt: {
    objet: "Verificação em dois passos desativada — Pacevo",
    titre: "Verificação em dois passos desativada",
    p1: "A verificação em dois passos acabou de ser desativada nas definições da tua conta Pacevo. O código de 6 algarismos já não é pedido ao iniciar sessão.",
    pied: "Mensagem de segurança enviada quando a verificação em dois passos é desativada nas definições.",
  },
};

/** L'avis envoyé à CHAQUE activation : si quelqu'un l'active avec son téléphone, le titulaire le sait. */
const A: Record<string, Bloc> = {
  fr: {
    objet: "Double authentification activée — Pacevo",
    titre: "Double authentification activée",
    p1: "La double authentification vient d'être activée sur ton compte Pacevo : à chaque connexion, un code à 6 chiffres te sera demandé en plus de ton mot de passe.",
    bouton: "Voir mes réglages de sécurité",
    p2: "Si ce n'est pas toi, quelqu'un connaît ton mot de passe : sur l'écran du code, choisis « J'ai perdu mon téléphone » pour la retirer, puis change ton mot de passe.",
    secours: "Si le bouton ne fonctionne pas, copie cette adresse dans ton navigateur :",
    pied: "Message de sécurité envoyé à chaque activation de la double authentification.",
  },
  en: {
    objet: "Two-factor authentication turned on — Pacevo",
    titre: "Two-factor authentication turned on",
    p1: "Two-factor authentication was just turned on for your Pacevo account: each time you log in, you'll be asked for a 6-digit code on top of your password.",
    bouton: "See my security settings",
    p2: "If it wasn't you, someone knows your password: on the code screen, choose “I lost my phone” to remove it, then change your password.",
    secours: "If the button doesn't work, copy this address into your browser:",
    pied: "Security message sent every time two-factor authentication is turned on.",
  },
  de: {
    objet: "Zwei-Faktor-Authentifizierung eingeschaltet — Pacevo",
    titre: "Zwei-Faktor-Authentifizierung eingeschaltet",
    p1: "Für dein Pacevo-Konto wurde gerade die Zwei-Faktor-Authentifizierung eingeschaltet: Bei jeder Anmeldung wird zusätzlich zu deinem Passwort ein 6-stelliger Code abgefragt.",
    bouton: "Meine Sicherheitseinstellungen ansehen",
    p2: "Warst du das nicht, kennt jemand dein Passwort: Wähle auf dem Code-Bildschirm „Ich habe mein Handy verloren“, um sie zu entfernen, und ändere dann dein Passwort.",
    secours: "Wenn der Button nicht funktioniert, kopiere diese Adresse in deinen Browser:",
    pied: "Sicherheitsnachricht, die bei jedem Einschalten der Zwei-Faktor-Authentifizierung gesendet wird.",
  },
  es: {
    objet: "Verificación en dos pasos activada — Pacevo",
    titre: "Verificación en dos pasos activada",
    p1: "Se acaba de activar la verificación en dos pasos en tu cuenta Pacevo: en cada inicio de sesión se te pedirá un código de 6 cifras además de tu contraseña.",
    bouton: "Ver mis ajustes de seguridad",
    p2: "Si no has sido tú, alguien conoce tu contraseña: en la pantalla del código, elige «He perdido el teléfono» para quitarla y después cambia tu contraseña.",
    secours: "Si el botón no funciona, copia esta dirección en tu navegador:",
    pied: "Mensaje de seguridad enviado cada vez que se activa la verificación en dos pasos.",
  },
  pt: {
    objet: "Verificação em dois passos ativada — Pacevo",
    titre: "Verificação em dois passos ativada",
    p1: "A verificação em dois passos acabou de ser ativada na tua conta Pacevo: em cada início de sessão, ser-te-á pedido um código de 6 algarismos além da tua palavra-passe.",
    bouton: "Ver as minhas definições de segurança",
    p2: "Se não foste tu, alguém conhece a tua palavra-passe: no ecrã do código, escolhe «Perdi o telemóvel» para a remover e depois muda a tua palavra-passe.",
    secours: "Se o botão não funcionar, copia este endereço para o teu navegador:",
    pied: "Mensagem de segurança enviada sempre que a verificação em dois passos é ativada.",
  },
};

export function emailDeuxFacteursActivee(lang: string, base: string): { objet: string; html: string; texte: string } {
  return rendreEmailLien(A[lang] ?? A.fr, base, `${base}/dashboard/settings`, lang);
}

export function emailRetraitDeuxFacteurs(lang: string, base: string, lien: string): { objet: string; html: string; texte: string } {
  return rendreEmailLien(D[lang] ?? D.fr, base, lien, lang);
}

export function emailDeuxFacteursRetiree(lang: string, base: string): { objet: string; html: string; texte: string } {
  return rendreEmailLien(N[lang] ?? N.fr, base, `${base}/dashboard/settings`, lang);
}

export function emailDeuxFacteursDesactivee(lang: string, base: string): { objet: string; html: string; texte: string } {
  return rendreEmailLien({ ...(N[lang] ?? N.fr), ...(DESACTIVEE[lang] ?? DESACTIVEE.fr) }, base, `${base}/dashboard/settings`, lang);
}
