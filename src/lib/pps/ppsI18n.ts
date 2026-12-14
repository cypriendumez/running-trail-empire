// ─────────────────────────────────────────────────────────────────────────────
//  PPS — les 5 langues.
//
//  Le dispositif est FRANÇAIS, mais le public ne l'est pas : un Allemand qui vient
//  courir un marathon en France y est soumis exactement comme un Français. Les textes
//  précisent donc « pour les courses en France » plutôt que de supposer le lecteur.
//
//  RÈGLE DE RÉDACTION. On n'écrit NULLE PART que l'athlète est « apte », « en règle »
//  ou « autorisé à courir ». Nous ne vérifions rien auprès de la fédération — il n'y a
//  pas d'API pour cela — et nous ne raisonnons que sur une date qu'il a saisie lui-même.
//  Chaque formulation le rappelle. L'autorité reste l'organisateur et la FFA.
// ─────────────────────────────────────────────────────────────────────────────
import type { Lang } from "@/lib/i18n/translations";

export type TextesPps = {
  nav: string;
  titre: string;
  sousTitre: string;
  quoiTitre: string;
  quoi: string;
  quiTitre: string;
  qui: string;
  licencie: string;
  /** Les 4 étapes du parcours officiel. */
  etapes: string[];
  etapesTitre: string;
  cta: string;
  prixEtDuree: (prix: number, mois: number) => string;

  // ── Suivi personnel ────────────────────────────────────────────────────────
  suiviTitre: string;
  suiviIntro: string;
  champDate: string;
  champDateAide: string;
  champNumero: string;
  champNumeroAide: string;
  licencieCase: string;
  licencieAide: string;
  enregistrer: string;
  enregistre: string;
  /** L'enregistrement a échoué : rien n'est sauvé, il faut réessayer. */
  echecEnregistrement: string;
  effacer: string;

  // ── Verdicts ───────────────────────────────────────────────────────────────
  vInconnu: string;
  vInconnuAide: string;
  /** « Compris, masquer » sur le bandeau de la page Courses, et l'échec d'enregistrement. */
  masquer: string;
  masquerEchec: string;
  vValide: (expire: string, jours: number) => string;
  vExpire: (expire: string) => string;
  vExpireAvantCourse: (expire: string, course: string) => string;
  vLicencie: string;
  /** Rappel affiché sous CHAQUE verdict : nous ne vérifions rien. */
  avertissement: string;
  /** Pastille compacte, sur une carte de course. */
  pastilleRequis: string;
  pastilleOk: string;
  pastilleAlerte: string;
  /** Bandeau au moment de s'inscrire. */
  avantInscription: string;

  // ── Vérification du pass ────────────────────────────────────────────────────
  verifTitre: string;
  /** « Tu peux courir jusqu'au 24 mars 2027 inclus. » */
  jusquA: (date: string) => string;
  jusquALicencie: string;
  jusquAInconnu: string;
  /** Le pass saisi est déjà expiré : ne jamais l'annoncer comme valable. */
  jusquAExpire: (date: string) => string;
  /** Une date d'expiration à plus de 13 mois : un pass vaut 12 mois, l'année est sans doute fausse. */
  anneeDouteuse: string;
  /** Pourquoi nous ne validons PAS le numéro — limite de droit, pas d'oubli. */
  pasDeVerification: string;
  mesCourses: string;
  aucuneCourse: string;
  couverte: string;
  nonCouverte: string;
  numeroFormat: string;
  /** Second bouton de la carte d'état : qui a déjà son pass va droit à la saisie. */
  dejaUnPass: string;
  /** Titre du bloc replié qui explique le dispositif. */
  enSavoirPlus: string;
  /** Exemple de saisie, au format imprimé sur le pass. */
  champDateExemple: string;
  /** Date incomplète ou impossible : rien n'est enregistré. */
  dateInvalide: string;
};

export const PPS_T: Record<Lang, TextesPps> = {
  fr: {
    nav: "PPS course",
    titre: "Pass Prévention Santé",
    sousTitre: "Obligatoire pour courir une course chronométrée en France, sauf licenciés FFA.",
    quoiTitre: "Ce que c'est",
    quoi: "Depuis le 1er septembre 2024, le certificat médical ne suffit plus pour s'inscrire à une compétition de course à pied chronométrée en France. Il est remplacé par le PPS, un parcours de prévention en ligne de la Fédération Française d'Athlétisme. Depuis janvier 2026, c'est un pass payant, valable un an, qui inclut une responsabilité civile.",
    quiTitre: "Qui doit le faire",
    qui: "Tout coureur MAJEUR NON LICENCIÉ qui s'inscrit à une course chronométrée en France — route comme trail, du 10 km à l'ultra.",
    licencie: "Licencié FFA : ta licence en tient lieu, tu n'as rien à faire.",
    etapesTitre: "Comment l'obtenir",
    etapes: [
      "Crée ton compte sur pps.athle.fr.",
      "Regarde les vidéos de prévention.",
      "Paie 5 € en ligne.",
      "Note ton numéro de pass : l'organisateur te le demandera.",
    ],
    cta: "Obtenir mon PPS sur pps.athle.fr",
    prixEtDuree: (p, m) => `${p} € · valable ${m} mois`,

    suiviTitre: "Garde-le à l'œil",
    suiviIntro: "Note ici la date à laquelle tu l'as obtenu. On te préviendra s'il expire avant une de tes courses — c'est le piège classique d'une préparation longue.",
    champDate: "Expire le",
    champDateAide: "La date imprimée sur ton pass, après « Expire le ».",
    champNumero: "Numéro de pass (facultatif)",
    champNumeroAide: "Pour l'avoir sous la main le jour de l'inscription.",
    licencieCase: "Je suis licencié FFA",
    licencieAide: "Ta licence remplace le PPS : on cesse de t'en parler.",
    enregistrer: "Enregistrer",
    enregistre: "Enregistré",
    echecEnregistrement: "Non enregistré : réessaie dans un instant.",
    effacer: "Effacer",

    vInconnu: "PPS non renseigné",
    vInconnuAide: "Tu en auras besoin pour t'inscrire à une course en France.",
    masquer: "Compris, masquer",
    masquerEchec: "Impossible d'enregistrer ce choix. Réessaie.",
    vValide: (e, j) => `Valable jusqu'au ${e} — encore ${j} jour${j > 1 ? "s" : ""}`,
    vExpire: (e) => `Expiré depuis le ${e}`,
    vExpireAvantCourse: (e, c) => `Il expire le ${e}, avant ta course du ${c} : refais-le, sinon tu ne pourras pas t'inscrire ou retirer ton dossard.`,
    vLicencie: "Licencié FFA — dispensé de PPS",
    avertissement: "Calculé à partir de la date que tu as saisie. Nous ne vérifions rien auprès de la fédération : seul l'organisateur de la course fait foi.",
    pastilleRequis: "PPS requis",
    pastilleOk: "PPS valable ce jour-là",
    pastilleAlerte: "PPS à refaire",
    avantInscription: "Avant de t'inscrire",
    verifTitre: "Vérifier mon pass",
    jusquA: (d) => `Tu peux courir toute course jusqu'au ${d} inclus.`,
    jusquALicencie: "Ta licence FFA te couvre : aucune date d'expiration à surveiller.",
    jusquAInconnu: "Renseigne la date d'expiration de ton pass pour savoir jusqu'à quand tu peux courir.",
    jusquAExpire: (d) => `Ton pass a expiré le ${d} : refais-le sur pps.athle.fr avant ta prochaine course.`,
    anneeDouteuse: "Un pass vaut 12 mois : vérifie l'année.",
    pasDeVerification: "Nous ne pouvons pas vérifier ton pass auprès de la FFA : le jour de la course, c'est l'organisateur qui le contrôle.",
    mesCourses: "Tes courses à venir",
    aucuneCourse: "Aucune course prévue pour l'instant — ajoute-en une depuis l'onglet Courses.",
    couverte: "couverte",
    nonCouverte: "après expiration",
    numeroFormat: "Ce numéro ne ressemble pas à un numéro de pass — vérifie la copie.",
    dejaUnPass: "J'ai déjà mon pass",
    enSavoirPlus: "Ce qu'il faut savoir",
    champDateExemple: "JJ/MM/AAAA",
    dateInvalide: "Date incomplète ou impossible : écris-la comme sur ton pass, par exemple 24/03/2027.",
  },

  en: {
    nav: "Race health pass",
    titre: "Health Prevention Pass (PPS)",
    sousTitre: "Required to run a timed race in France, unless you hold an FFA licence.",
    quoiTitre: "What it is",
    quoi: "Since 1 September 2024 a medical certificate is no longer enough to enter a timed running competition in France. It has been replaced by the PPS, an online prevention course run by the French Athletics Federation. Since January 2026 it is a paid pass, valid for one year, and it includes third-party liability cover.",
    quiTitre: "Who needs one",
    qui: "Every ADULT runner WITHOUT A FEDERATION LICENCE entering a timed race in France — road and trail alike, from 10 km to ultra.",
    licencie: "FFA licence holder: your licence covers it, there is nothing to do.",
    etapesTitre: "How to get it",
    etapes: [
      "Create your account on pps.athle.fr.",
      "Watch the prevention videos.",
      "Pay €5 online.",
      "Note your pass number: the organiser will ask for it.",
    ],
    cta: "Get my PPS on pps.athle.fr",
    prixEtDuree: (p, m) => `€${p} · valid for ${m} months`,

    suiviTitre: "Keep an eye on it",
    suiviIntro: "Record the date you got it. We will warn you if it runs out before one of your races — the classic trap of a long build-up.",
    champDate: "Expires on",
    champDateAide: "The date printed on your pass, after “Expire le”.",
    champNumero: "Pass number (optional)",
    champNumeroAide: "So you have it to hand when you enter.",
    licencieCase: "I hold an FFA licence",
    licencieAide: "Your licence replaces the PPS: we will stop bringing it up.",
    enregistrer: "Save",
    enregistre: "Saved",
    echecEnregistrement: "Not saved: try again in a moment.",
    effacer: "Clear",

    vInconnu: "PPS not recorded",
    vInconnuAide: "You will need one to enter a race in France.",
    masquer: "Got it, hide",
    masquerEchec: "Could not save this choice. Try again.",
    vValide: (e, j) => `Valid until ${e} — ${j} day${j > 1 ? "s" : ""} left`,
    vExpire: (e) => `Expired on ${e}`,
    vExpireAvantCourse: (e, c) => `It expires on ${e}, before your race on ${c}: renew it, otherwise you will not be able to enter or collect your bib.`,
    vLicencie: "FFA licence holder — no PPS needed",
    avertissement: "Worked out from the date you entered. We check nothing with the federation: only the race organiser decides.",
    pastilleRequis: "PPS required",
    pastilleOk: "PPS valid that day",
    pastilleAlerte: "PPS to renew",
    avantInscription: "Before you enter",
    verifTitre: "Check my pass",
    jusquA: (d) => `You can enter any race up to and including ${d}.`,
    jusquALicencie: "Your FFA licence covers you: no expiry date to watch.",
    jusquAInconnu: "Enter your pass expiry date to find out how far ahead you are covered.",
    jusquAExpire: (d) => `Your pass expired on ${d}: renew it on pps.athle.fr before your next race.`,
    anneeDouteuse: "A pass lasts 12 months: check the year.",
    pasDeVerification: "We cannot check your pass with the French federation: on race day, the organiser is the one who checks it.",
    mesCourses: "Your upcoming races",
    aucuneCourse: "No race planned yet — add one from the Races tab.",
    couverte: "covered",
    nonCouverte: "after expiry",
    numeroFormat: "That does not look like a pass number — check what you pasted.",
    dejaUnPass: "I already have my pass",
    enSavoirPlus: "What you need to know",
    champDateExemple: "DD/MM/YYYY",
    dateInvalide: "Incomplete or impossible date: type it as on your pass, e.g. 24/03/2027.",
  },

  de: {
    nav: "Gesundheitspass",
    titre: "Gesundheits-Präventionspass (PPS)",
    sousTitre: "Pflicht für Läufe mit Zeitmessung in Frankreich, außer mit FFA-Lizenz.",
    quoiTitre: "Worum es geht",
    quoi: "Seit dem 1. September 2024 genügt ein ärztliches Attest nicht mehr, um sich in Frankreich für einen Laufwettkampf mit Zeitmessung anzumelden. An seine Stelle tritt der PPS, ein Online-Präventionsparcours des französischen Leichtathletikverbands. Seit Januar 2026 ist es ein kostenpflichtiger Pass mit einem Jahr Gültigkeit, inklusive Haftpflichtversicherung.",
    quiTitre: "Wer ihn braucht",
    qui: "Jede ERWACHSENE Läuferin und jeder erwachsene Läufer OHNE VERBANDSLIZENZ, die oder der sich in Frankreich für einen Wettkampf mit Zeitmessung anmeldet — Straße wie Trail, von 10 km bis Ultra.",
    licencie: "Mit FFA-Lizenz: Die Lizenz deckt das ab, du musst nichts tun.",
    etapesTitre: "So bekommst du ihn",
    etapes: [
      "Lege dein Konto auf pps.athle.fr an.",
      "Sieh dir die Präventionsvideos an.",
      "Zahle 5 € online.",
      "Notiere deine Passnummer: Der Veranstalter fragt danach.",
    ],
    cta: "PPS auf pps.athle.fr holen",
    prixEtDuree: (p, m) => `${p} € · ${m} Monate gültig`,

    suiviTitre: "Behalte ihn im Blick",
    suiviIntro: "Trage hier ein, wann du ihn bekommen hast. Wir warnen dich, wenn er vor einem deiner Wettkämpfe abläuft — die klassische Falle einer langen Vorbereitung.",
    champDate: "Gültig bis",
    champDateAide: "Das Datum auf deinem Pass, nach „Expire le“.",
    champNumero: "Passnummer (optional)",
    champNumeroAide: "Damit du sie bei der Anmeldung zur Hand hast.",
    licencieCase: "Ich habe eine FFA-Lizenz",
    licencieAide: "Deine Lizenz ersetzt den PPS: Wir sprechen dich nicht mehr darauf an.",
    enregistrer: "Speichern",
    enregistre: "Gespeichert",
    echecEnregistrement: "Nicht gespeichert: versuche es gleich noch einmal.",
    effacer: "Löschen",

    vInconnu: "PPS nicht hinterlegt",
    vInconnuAide: "Du brauchst ihn für die Anmeldung zu einem Wettkampf in Frankreich.",
    masquer: "Verstanden, ausblenden",
    masquerEchec: "Auswahl konnte nicht gespeichert werden. Versuch es erneut.",
    vValide: (e, j) => `Gültig bis ${e} — noch ${j} Tag${j > 1 ? "e" : ""}`,
    vExpire: (e) => `Abgelaufen am ${e}`,
    vExpireAvantCourse: (e, c) => `Er läuft am ${e} ab, also vor deinem Wettkampf am ${c}: erneuere ihn, sonst kannst du dich nicht anmelden und deine Startnummer nicht abholen.`,
    vLicencie: "FFA-Lizenz — kein PPS nötig",
    avertissement: "Berechnet aus dem von dir eingetragenen Datum. Wir prüfen nichts beim Verband: maßgeblich ist allein der Veranstalter.",
    pastilleRequis: "PPS erforderlich",
    pastilleOk: "PPS an dem Tag gültig",
    pastilleAlerte: "PPS erneuern",
    avantInscription: "Vor der Anmeldung",
    verifTitre: "Pass prüfen",
    jusquA: (d) => `Du kannst bis einschließlich ${d} an jedem Wettkampf teilnehmen.`,
    jusquALicencie: "Deine FFA-Lizenz deckt dich ab: kein Ablaufdatum im Blick zu behalten.",
    jusquAInconnu: "Trage das Ablaufdatum deines Passes ein, um zu sehen, wie weit du abgedeckt bist.",
    jusquAExpire: (d) => `Dein Pass ist am ${d} abgelaufen: erneuere ihn vor deinem nächsten Wettkampf auf pps.athle.fr.`,
    anneeDouteuse: "Ein Pass gilt 12 Monate: prüfe das Jahr.",
    pasDeVerification: "Wir können deinen Pass nicht beim französischen Verband prüfen: Am Wettkampftag kontrolliert ihn der Veranstalter.",
    mesCourses: "Deine kommenden Wettkämpfe",
    aucuneCourse: "Noch kein Wettkampf geplant — füge einen über den Reiter Wettkämpfe hinzu.",
    couverte: "abgedeckt",
    nonCouverte: "nach Ablauf",
    numeroFormat: "Das sieht nicht nach einer Passnummer aus — prüfe, was du eingefügt hast.",
    dejaUnPass: "Ich habe meinen Pass schon",
    enSavoirPlus: "Gut zu wissen",
    champDateExemple: "TT/MM/JJJJ",
    dateInvalide: "Datum unvollständig oder unmöglich: Gib es wie auf deinem Pass ein, z. B. 24/03/2027.",
  },

  es: {
    nav: "Pase de salud",
    titre: "Pase de Prevención de Salud (PPS)",
    sousTitre: "Obligatorio para correr una carrera cronometrada en Francia, salvo con licencia FFA.",
    quoiTitre: "Qué es",
    quoi: "Desde el 1 de septiembre de 2024 el certificado médico ya no basta para inscribirse en una competición de carrera cronometrada en Francia. Lo sustituye el PPS, un recorrido de prevención en línea de la Federación Francesa de Atletismo. Desde enero de 2026 es un pase de pago, válido un año, que incluye responsabilidad civil.",
    quiTitre: "Quién debe hacerlo",
    qui: "Todo corredor MAYOR DE EDAD SIN LICENCIA que se inscriba en una carrera cronometrada en Francia — asfalto o trail, del 10 km al ultra.",
    licencie: "Con licencia FFA: tu licencia lo cubre, no tienes que hacer nada.",
    etapesTitre: "Cómo obtenerlo",
    etapes: [
      "Crea tu cuenta en pps.athle.fr.",
      "Mira los vídeos de prevención.",
      "Paga 5 € en línea.",
      "Anota tu número de pase: el organizador te lo pedirá.",
    ],
    cta: "Obtener mi PPS en pps.athle.fr",
    prixEtDuree: (p, m) => `${p} € · válido ${m} meses`,

    suiviTitre: "No lo pierdas de vista",
    suiviIntro: "Anota aquí la fecha en que lo obtuviste. Te avisaremos si caduca antes de una de tus carreras — la trampa clásica de una preparación larga.",
    champDate: "Caduca el",
    champDateAide: "La fecha impresa en tu pase, tras «Expire le».",
    champNumero: "Número de pase (opcional)",
    champNumeroAide: "Para tenerlo a mano al inscribirte.",
    licencieCase: "Tengo licencia FFA",
    licencieAide: "Tu licencia sustituye al PPS: dejamos de mencionártelo.",
    enregistrer: "Guardar",
    enregistre: "Guardado",
    echecEnregistrement: "No guardado: inténtalo de nuevo en un momento.",
    effacer: "Borrar",

    vInconnu: "PPS no registrado",
    vInconnuAide: "Lo necesitarás para inscribirte en una carrera en Francia.",
    masquer: "Entendido, ocultar",
    masquerEchec: "No se pudo guardar esta elección. Inténtalo de nuevo.",
    vValide: (e, j) => `Válido hasta el ${e} — quedan ${j} día${j > 1 ? "s" : ""}`,
    vExpire: (e) => `Caducado el ${e}`,
    vExpireAvantCourse: (e, c) => `Caduca el ${e}, antes de tu carrera del ${c}: renuévalo o no podrás inscribirte ni recoger el dorsal.`,
    vLicencie: "Licencia FFA — exento de PPS",
    avertissement: "Calculado a partir de la fecha que has indicado. No verificamos nada ante la federación: solo el organizador decide.",
    pastilleRequis: "PPS obligatorio",
    pastilleOk: "PPS válido ese día",
    pastilleAlerte: "PPS a renovar",
    avantInscription: "Antes de inscribirte",
    verifTitre: "Comprobar mi pase",
    jusquA: (d) => `Puedes inscribirte en cualquier carrera hasta el ${d} incluido.`,
    jusquALicencie: "Tu licencia FFA te cubre: ninguna fecha de caducidad que vigilar.",
    jusquAInconnu: "Indica la fecha de caducidad de tu pase para saber hasta cuándo estás cubierto.",
    jusquAExpire: (d) => `Tu pase caducó el ${d}: renuévalo en pps.athle.fr antes de tu próxima carrera.`,
    anneeDouteuse: "Un pase dura 12 meses: revisa el año.",
    pasDeVerification: "No podemos comprobar tu pase con la federación francesa: el día de la carrera, es el organizador quien lo controla.",
    mesCourses: "Tus próximas carreras",
    aucuneCourse: "Ninguna carrera prevista todavía — añade una desde la pestaña Carreras.",
    couverte: "cubierta",
    nonCouverte: "tras la caducidad",
    numeroFormat: "Esto no parece un número de pase — revisa lo que has pegado.",
    dejaUnPass: "Ya tengo mi pase",
    enSavoirPlus: "Lo que debes saber",
    champDateExemple: "DD/MM/AAAA",
    dateInvalide: "Fecha incompleta o imposible: escríbela como en tu pase, por ejemplo 24/03/2027.",
  },

  pt: {
    nav: "Passe de saúde",
    titre: "Passe de Prevenção de Saúde (PPS)",
    sousTitre: "Obrigatório para correr uma corrida cronometrada em França, exceto com licença FFA.",
    quoiTitre: "O que é",
    quoi: "Desde 1 de setembro de 2024 o atestado médico deixou de bastar para a inscrição numa competição de corrida cronometrada em França. Foi substituído pelo PPS, um percurso de prevenção em linha da Federação Francesa de Atletismo. Desde janeiro de 2026 é um passe pago, válido um ano, que inclui responsabilidade civil.",
    quiTitre: "Quem tem de o fazer",
    qui: "Todo o corredor MAIOR DE IDADE SEM LICENÇA que se inscreva numa corrida cronometrada em França — estrada ou trail, dos 10 km ao ultra.",
    licencie: "Com licença FFA: a licença cobre-o, não tens nada a fazer.",
    etapesTitre: "Como obtê-lo",
    etapes: [
      "Cria a tua conta em pps.athle.fr.",
      "Vê os vídeos de prevenção.",
      "Paga 5 € online.",
      "Anota o número do passe: o organizador vai pedi-lo.",
    ],
    cta: "Obter o meu PPS em pps.athle.fr",
    prixEtDuree: (p, m) => `${p} € · válido ${m} meses`,

    suiviTitre: "Não o percas de vista",
    suiviIntro: "Regista aqui a data em que o obtiveste. Avisamos-te se expirar antes de uma das tuas corridas — a armadilha clássica de uma preparação longa.",
    champDate: "Expira a",
    champDateAide: "A data impressa no teu passe, depois de «Expire le».",
    champNumero: "Número do passe (opcional)",
    champNumeroAide: "Para o teres à mão na inscrição.",
    licencieCase: "Tenho licença FFA",
    licencieAide: "A tua licença substitui o PPS: deixamos de te falar nisso.",
    enregistrer: "Guardar",
    enregistre: "Guardado",
    echecEnregistrement: "Não guardado: tenta novamente daqui a pouco.",
    effacer: "Apagar",

    vInconnu: "PPS não registado",
    vInconnuAide: "Vais precisar dele para te inscreveres numa corrida em França.",
    masquer: "Entendido, ocultar",
    masquerEchec: "Não foi possível guardar esta escolha. Tenta de novo.",
    vValide: (e, j) => `Válido até ${e} — faltam ${j} dia${j > 1 ? "s" : ""}`,
    vExpire: (e) => `Expirou a ${e}`,
    vExpireAvantCourse: (e, c) => `Expira a ${e}, antes da tua corrida de ${c}: renova-o, senão não poderás inscrever-te nem levantar o dorsal.`,
    vLicencie: "Licença FFA — dispensado de PPS",
    avertissement: "Calculado a partir da data que indicaste. Não verificamos nada junto da federação: só o organizador decide.",
    pastilleRequis: "PPS obrigatório",
    pastilleOk: "PPS válido nesse dia",
    pastilleAlerte: "PPS a renovar",
    avantInscription: "Antes de te inscreveres",
    verifTitre: "Verificar o meu passe",
    jusquA: (d) => `Podes inscrever-te em qualquer corrida até ${d} inclusive.`,
    jusquALicencie: "A tua licença FFA cobre-te: nenhuma data de expiração a vigiar.",
    jusquAInconnu: "Indica a data de expiração do teu passe para saberes até quando estás coberto.",
    jusquAExpire: (d) => `O teu passe expirou a ${d}: renova-o em pps.athle.fr antes da tua próxima corrida.`,
    anneeDouteuse: "Um passe vale 12 meses: verifica o ano.",
    pasDeVerification: "Não podemos verificar o teu passe junto da federação francesa: no dia da corrida, é o organizador que o controla.",
    mesCourses: "As tuas próximas corridas",
    aucuneCourse: "Ainda não há corridas previstas — adiciona uma no separador Corridas.",
    couverte: "coberta",
    nonCouverte: "após a expiração",
    numeroFormat: "Isto não parece um número de passe — confere o que colaste.",
    dejaUnPass: "Já tenho o meu passe",
    enSavoirPlus: "O que precisas de saber",
    champDateExemple: "DD/MM/AAAA",
    dateInvalide: "Data incompleta ou impossível: escreve-a como no teu passe, por exemplo 24/03/2027.",
  },
};
