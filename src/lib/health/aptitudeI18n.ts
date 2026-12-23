// Les textes du questionnaire d'aptitude (lib/health/aptitude), partagés par l'inscription et
// Santé — une seule source, 5 langues. Pur, sans module serveur : importable par un écran client.
import type { Lang } from "@/lib/i18n/translations";
import type { QuestionAptitude } from "@/lib/health/aptitude";

/**
 * LA CONSIGNE D'URGENCE — une seule phrase par langue, pour le questionnaire (inscription et Santé),
 * l'attente d'avis, le chat des cours et la douleur dans la poitrine déclarée dans Santé › Douleurs
 * (audit santé du 30/11/2026 : la poitrine s'y déclarait comme un mollet, sans consigne d'arrêt).
 * Aucune maladie nommée : des signaux, un geste (s'arrêter), un numéro. Le 15 (SAMU) n'existe qu'en
 * France ; le 112 répond partout dans l'Union européenne.
 */
export const URGENCE: Record<Lang, string> = {
  fr: "Douleur dans la poitrine, malaise, essoufflement anormal ou palpitations, pendant ou après un effort : arrête-toi et appelle le 15 ou le 112 (le 112 répond partout en Europe).",
  en: "Chest pain, feeling faint, unusual breathlessness or palpitations, during or after exercise: stop and call 112 (the emergency number everywhere in Europe).",
  de: "Brustschmerz, Schwäche, ungewöhnliche Atemnot oder Herzrasen, während oder nach einer Belastung: Hör sofort auf und ruf die 112 an (die Notrufnummer in ganz Europa).",
  es: "Dolor en el pecho, mareo, falta de aire anormal o palpitaciones, durante o después de un esfuerzo: detente y llama al 112 (el número de emergencias en toda Europa).",
  pt: "Dor no peito, tontura, falta de ar anormal ou palpitações, durante ou depois de um esforço: para e liga 112 (o número de emergência em toda a Europa; no Brasil, 192).",
};

/** Les numéros à appeler, dans l'ordre affiché (le 15 n'a de sens qu'en France). */
// 192 = SAMU au Brésil : la langue pt sert aussi les coureurs brésiliens (06/12/2026).
export const NUMEROS_URGENCE: Record<Lang, readonly string[]> = { fr: ["15", "112"], en: ["112"], de: ["112"], es: ["112"], pt: ["112", "192"] };

export const APTITUDE_UI: Record<Lang, {
  titre: string; aide: string; questions: Record<QuestionAptitude, string>; aucune: string;
  /** Sortie du formulaire ouvert par « Modifier mes réponses ». */
  annuler: string;
  envoyer: string; attenteTitre: string; attente: string; avisBouton: string; avisAide: string;
  ok: string; okAttente: string; okAvis: string;
  /** Sous le questionnaire de l'inscription : la pathologie cochée plus haut demande déjà l'avis d'un médecin, quoi qu'on coche ici. */
  lie: string;
  /** La même explication dans Santé, où les pathologies ne sont pas à l'écran (elles sont dans le Profil). */
  lieSante: string;
  /** Carte « avis attendu » (aucune case à cocher) : c'est le PROFIL qui demande l'avis, et il se corrige s'il est faux. */
  lieAttente: string;
  /** Profil : la pathologie vient d'être ajoutée, le questionnaire la reçoit. */
  okPathologie: string; recalcul: string; erreur: string; panne: string; modifier: string; urgence: string; renouveler: string;
  /** Santé › Douleurs, zone « Poitrine » : l'encadré affiché dès la zone choisie, à toute intensité. */
  poitrineTitre: string; poitrine: string; poitrineBouton: string; okPoitrine: string; appeler: string;
}> = {
  fr: {
    titre: "Avant de t'entraîner fort", aide: "Coche ce qui t'est arrivé ces 12 derniers mois, ou ce qui est vrai pour toi. Ces questions ne posent aucun diagnostic : elles disent seulement quand voir un médecin avant les séances intenses.",
    questions: {
      poitrine: "Une douleur ou une gêne dans la poitrine pendant un effort",
      malaise: "Un malaise ou une perte de connaissance pendant ou juste après un effort",
      essoufflement: "Un essoufflement anormal à l'effort (plus qu'avant, ou que les gens de ton âge)",
      palpitations: "Des palpitations à l'effort ou juste après : un cœur qui bat très vite ou de façon irrégulière",
      avisContraire: "Un médecin t'a déjà dit d'éviter ou de limiter l'effort physique",
      familleMortSubite: "Un proche (parent, frère, sœur) est mort subitement avant 50 ans, d'une cause cardiaque ou inexpliquée",
      maladieConnue: "Tu as une maladie cardiaque, une hypertension connue, ou un traitement pour le cœur ou la tension",
    },
    aucune: "Aucune de ces situations",
    annuler: "Annuler",
    envoyer: "Enregistrer mes réponses",
    attenteTitre: "Avis d'un médecin attendu",
    attente: `Ton profil ou ton questionnaire signale une situation à faire voir à un médecin. En attendant son avis, ne cours pas : ton plan est recalculé sans course (repos, une marche tranquille reste possible, renforcement doux sans saut). ${URGENCE.fr}`,
    avisBouton: "J'ai vu un médecin, il m'autorise à courir",
    avisAide: "C'est toi qui le déclares : Pacevo ne reçoit aucun document médical.",
    ok: "Réponses enregistrées.", okAttente: "Réponses enregistrées : pas de course en attendant l'avis d'un médecin.", okAvis: "C'est noté : la course revient dans ton plan.",
    lie: "Tu as coché « Antécédent cardiaque » ou « Hypertension » plus haut : ton plan ne prévoit pas de course tant qu'un médecin ne t'a pas autorisé à courir, quoi que tu coches ici. Réponds quand même à ces questions. Si un médecin t'a déjà autorisé, indique-le dans Santé après ton inscription.",
    lieSante: "Ton profil indique « Antécédent cardiaque » ou « Hypertension » : l'avis d'un médecin est demandé avant de courir, quoi que tu coches ici. Tu peux le changer dans ton profil.",
    lieAttente: "Ton profil indique « Antécédent cardiaque » ou « Hypertension » : il demande à lui seul l'avis d'un médecin. Si c'est une erreur, corrige-le dans ton profil.",
    okPathologie: "Ton profil indique « Antécédent cardiaque » ou « Hypertension » : ne cours pas avant l'accord d'un médecin. Quand tu l'as, indique-le dans Santé.",
    recalcul: "Ton plan en tiendra compte à son prochain recalcul.", erreur: "Réponses non enregistrées, réessaie dans un instant.",
    panne: "Ton questionnaire d'aptitude n'a pas pu être lu : réessaie dans un instant. En attendant, ton plan n'est pas recalculé.",
    modifier: "Modifier mes réponses au questionnaire d'aptitude",
    renouveler: "Un an a passé depuis tes dernières réponses : mets-les à jour.",
    urgence: URGENCE.fr,
    poitrineTitre: "Douleur dans la poitrine : arrête l'effort",
    poitrine: `Une douleur dans la poitrine ne se traite pas comme une douleur musculaire, même légère. ${URGENCE.fr} Dans tous les cas, vois un médecin avant de reprendre la course. Enregistre-la : ton plan ne proposera plus de course tant que tu n'auras pas indiqué, ici dans Santé, qu'un médecin t'y autorise.`,
    poitrineBouton: "Enregistrer et retirer la course de mon plan",
    okPoitrine: "Douleur enregistrée et reportée à ton questionnaire d'aptitude : ne cours pas avant l'avis d'un médecin. La course sort de ton plan jusqu'à ce que tu déclares son accord.",
    appeler: "Appeler le",
  },
  en: {
    titre: "Before training hard", aide: "Tick what has happened to you in the last 12 months, or what is true for you. These questions make no diagnosis: they only tell you when to see a doctor before intense sessions.",
    questions: {
      poitrine: "Pain or discomfort in your chest during exercise",
      malaise: "Feeling faint or losing consciousness during or just after exercise",
      essoufflement: "Unusual breathlessness during exercise (more than before, or than people your age)",
      palpitations: "Palpitations during or just after exercise: a heart beating very fast or irregularly",
      avisContraire: "A doctor has told you to avoid or limit physical exercise",
      familleMortSubite: "A close relative (parent, brother, sister) died suddenly before 50, from a heart-related or unexplained cause",
      maladieConnue: "You have a heart condition, known high blood pressure, or take medication for your heart or blood pressure",
    },
    aucune: "None of these",
    annuler: "Cancel",
    envoyer: "Save my answers",
    attenteTitre: "Waiting for a doctor's opinion",
    attente: `Your profile or your questionnaire flags something a doctor should look at. Until then, do not run: your plan is recalculated without running (rest, a gentle walk is still fine, gentle strength work without jumps). ${URGENCE.en}`,
    avisBouton: "I have seen a doctor who allows me to run",
    avisAide: "You declare it yourself: Pacevo receives no medical document.",
    ok: "Answers saved.", okAttente: "Answers saved: no running until a doctor has given an opinion.", okAvis: "Noted: running is back in your plan.",
    lie: "You ticked “Heart condition history” or “High blood pressure” above: your plan has no running until a doctor allows you to run, whatever you tick here. Please still answer these questions. If a doctor already has, say so in Health after signing up.",
    lieSante: "Your profile lists “Heart condition history” or “High blood pressure”: a doctor's go-ahead is needed before running, whatever you tick here. You can change this in your profile.",
    lieAttente: "Your profile lists “Heart condition history” or “High blood pressure”: that alone calls for a doctor's go-ahead. If it is a mistake, correct it in your profile.",
    okPathologie: "Your profile lists “Heart condition history” or “High blood pressure”: do not run until a doctor allows it. Once you have their approval, say so in Health.",
    recalcul: "Your plan will take it into account at its next recalculation.", erreur: "Answers not saved, try again in a moment.",
    panne: "Your fitness questionnaire could not be read: try again in a moment. Until then, your plan is not recalculated.",
    modifier: "Change my fitness questionnaire answers",
    renouveler: "A year has passed since your last answers: please update them.",
    urgence: URGENCE.en,
    poitrineTitre: "Chest pain: stop exercising",
    poitrine: `Chest pain is not treated like muscle pain, even when it is mild. ${URGENCE.en} In any case, see a doctor before running again. Save it: your plan will no longer include any running until you state, here in Health, that a doctor allows it.`,
    poitrineBouton: "Save and remove running from my plan",
    okPoitrine: "Pain saved and added to your fitness questionnaire: do not run until a doctor has given an opinion. Running leaves your plan until you declare their approval.",
    appeler: "Call",
  },
  de: {
    titre: "Bevor du intensiv trainierst", aide: "Kreuze an, was dir in den letzten 12 Monaten passiert ist oder was auf dich zutrifft. Diese Fragen stellen keine Diagnose: Sie sagen nur, wann du vor intensiven Einheiten zum Arzt solltest.",
    questions: {
      poitrine: "Schmerzen oder Druck in der Brust bei Belastung",
      malaise: "Schwächeanfall oder Bewusstlosigkeit während oder kurz nach einer Belastung",
      essoufflement: "Ungewöhnliche Atemnot bei Belastung (stärker als früher oder als bei Gleichaltrigen)",
      palpitations: "Herzrasen bei oder kurz nach einer Belastung: ein sehr schneller oder unregelmäßiger Herzschlag",
      avisContraire: "Eine Ärztin oder ein Arzt hat dir geraten, körperliche Belastung zu vermeiden oder zu begrenzen",
      familleMortSubite: "Ein naher Angehöriger (Elternteil, Bruder, Schwester) ist vor 50 plötzlich gestorben, aus kardialer oder ungeklärter Ursache",
      maladieConnue: "Du hast eine Herzerkrankung, bekannten Bluthochdruck oder nimmst Medikamente für Herz oder Blutdruck",
    },
    aucune: "Nichts davon",
    annuler: "Abbrechen",
    envoyer: "Antworten speichern",
    attenteTitre: "Ärztliche Einschätzung ausstehend",
    attente: `Dein Profil oder dein Fragebogen nennt etwas, das ärztlich abgeklärt werden sollte. Bis dahin: nicht laufen. Dein Plan wird ohne Laufen neu berechnet (Ruhe, ein ruhiger Spaziergang ist möglich, sanftes Krafttraining ohne Sprünge). ${URGENCE.de}`,
    avisBouton: "Ich war beim Arzt und darf laufen",
    avisAide: "Du erklärst es selbst: Pacevo erhält kein medizinisches Dokument.",
    ok: "Antworten gespeichert.", okAttente: "Antworten gespeichert: kein Laufen bis zur ärztlichen Einschätzung.", okAvis: "Notiert: Das Laufen kommt zurück in deinen Plan.",
    lie: "Du hast oben „Herz-Vorgeschichte“ oder „Bluthochdruck“ angekreuzt: Dein Plan enthält kein Laufen, bis ein Arzt es dir erlaubt, egal was du hier ankreuzt. Beantworte diese Fragen bitte trotzdem. Hat ein Arzt es schon erlaubt, gib es nach der Anmeldung unter Gesundheit an.",
    lieSante: "In deinem Profil steht „Herz-Vorgeschichte“ oder „Bluthochdruck“: Vor dem Laufen ist die Freigabe eines Arztes nötig, egal was du hier ankreuzt. Ändern kannst du das in deinem Profil.",
    lieAttente: "In deinem Profil steht „Herz-Vorgeschichte“ oder „Bluthochdruck“: Das allein verlangt die Freigabe eines Arztes. Wenn das ein Irrtum ist, korrigiere es in deinem Profil.",
    okPathologie: "In deinem Profil steht „Herz-Vorgeschichte“ oder „Bluthochdruck“: Lauf nicht, bevor ein Arzt es erlaubt. Sobald du die Erlaubnis hast, gib es unter Gesundheit an.",
    recalcul: "Dein Plan berücksichtigt das bei der nächsten Neuberechnung.", erreur: "Antworten nicht gespeichert, versuche es gleich noch einmal.",
    panne: "Dein Fitness-Fragebogen konnte nicht gelesen werden: Versuche es gleich noch einmal. Bis dahin wird dein Plan nicht neu berechnet.",
    modifier: "Meine Antworten zum Fitness-Fragebogen ändern",
    renouveler: "Seit deinen letzten Antworten ist ein Jahr vergangen: Bitte aktualisiere sie.",
    urgence: URGENCE.de,
    poitrineTitre: "Brustschmerz: Belastung abbrechen",
    poitrine: `Ein Brustschmerz wird nicht wie ein Muskelschmerz behandelt, auch wenn er leicht ist. ${URGENCE.de} Geh auf jeden Fall zum Arzt, bevor du wieder läufst. Speichere ihn: Dein Plan enthält kein Laufen mehr, bis du hier unter Gesundheit angibst, dass eine Ärztin oder ein Arzt es erlaubt.`,
    poitrineBouton: "Speichern und Laufen aus meinem Plan nehmen",
    okPoitrine: "Schmerz gespeichert und in deinen Fitness-Fragebogen übernommen: nicht laufen bis zur ärztlichen Einschätzung. Das Laufen verlässt deinen Plan, bis du die Freigabe angibst.",
    appeler: "Anrufen:",
  },
  es: {
    titre: "Antes de entrenar fuerte", aide: "Marca lo que te haya pasado en los últimos 12 meses, o lo que sea cierto para ti. Estas preguntas no hacen ningún diagnóstico: solo indican cuándo ver a un médico antes de las sesiones intensas.",
    questions: {
      poitrine: "Dolor o molestia en el pecho durante un esfuerzo",
      malaise: "Un mareo o una pérdida de conocimiento durante o justo después de un esfuerzo",
      essoufflement: "Una falta de aire anormal en el esfuerzo (más que antes, o que la gente de tu edad)",
      palpitations: "Palpitaciones durante o justo después de un esfuerzo: un corazón que late muy rápido o de forma irregular",
      avisContraire: "Un médico te ha dicho que evites o limites el esfuerzo físico",
      familleMortSubite: "Un familiar cercano (padre, madre, hermano, hermana) murió de repente antes de los 50, por una causa cardíaca o inexplicada",
      maladieConnue: "Tienes una enfermedad cardíaca, hipertensión conocida, o un tratamiento para el corazón o la tensión",
    },
    aucune: "Ninguna de estas situaciones",
    annuler: "Cancelar",
    envoyer: "Guardar mis respuestas",
    attenteTitre: "A la espera de la opinión de un médico",
    attente: `Tu perfil o tu cuestionario señala algo que debe ver un médico. Hasta entonces, no corras: tu plan se recalcula sin carrera (descanso, un paseo tranquilo sigue siendo posible, fuerza suave sin saltos). ${URGENCE.es}`,
    avisBouton: "He visto a un médico y me autoriza a correr",
    avisAide: "Lo declaras tú: Pacevo no recibe ningún documento médico.",
    ok: "Respuestas guardadas.", okAttente: "Respuestas guardadas: sin correr hasta la opinión de un médico.", okAvis: "Anotado: la carrera vuelve a tu plan.",
    lie: "Has marcado «Antecedente cardíaco» o «Hipertensión» más arriba: tu plan no te hará correr hasta que un médico te lo autorice, marques lo que marques aquí. Responde igualmente a estas preguntas. Si ya lo ha hecho, indícalo en Salud después de registrarte.",
    lieSante: "Tu perfil indica «Antecedente cardíaco» o «Hipertensión»: hace falta el visto bueno de un médico antes de correr, marques lo que marques aquí. Puedes cambiarlo en tu perfil.",
    lieAttente: "Tu perfil indica «Antecedente cardíaco» o «Hipertensión»: eso basta para pedir el visto bueno de un médico. Si es un error, corrígelo en tu perfil.",
    okPathologie: "Tu perfil indica «Antecedente cardíaco» o «Hipertensión»: no corras hasta que un médico te lo autorice. Cuando lo haga, indícalo en Salud.",
    recalcul: "Tu plan lo tendrá en cuenta en su próximo recálculo.", erreur: "Respuestas no guardadas, inténtalo de nuevo en un momento.",
    panne: "No se ha podido leer tu cuestionario de aptitud: inténtalo de nuevo en un momento. Mientras tanto, tu plan no se recalcula.",
    modifier: "Modificar mis respuestas al cuestionario de aptitud",
    renouveler: "Ha pasado un año desde tus últimas respuestas: actualízalas.",
    urgence: URGENCE.es,
    poitrineTitre: "Dolor en el pecho: detén el esfuerzo",
    poitrine: `Un dolor en el pecho no se trata como un dolor muscular, aunque sea leve. ${URGENCE.es} En cualquier caso, ve a un médico antes de volver a correr. Guárdalo: tu plan dejará de proponer carrera hasta que indiques, aquí en Salud, que un médico te lo permite.`,
    poitrineBouton: "Guardar y quitar la carrera de mi plan",
    okPoitrine: "Dolor guardado y añadido a tu cuestionario de aptitud: no corras hasta la opinión de un médico. La carrera sale de tu plan hasta que declares su aprobación.",
    appeler: "Llamar al",
  },
  pt: {
    titre: "Antes de treinares forte", aide: "Assinala o que te aconteceu nos últimos 12 meses, ou o que é verdade para ti. Estas perguntas não fazem nenhum diagnóstico: só indicam quando ver um médico antes dos treinos intensos.",
    questions: {
      poitrine: "Dor ou desconforto no peito durante um esforço",
      malaise: "Uma tontura ou perda de consciência durante ou logo após um esforço",
      essoufflement: "Uma falta de ar anormal no esforço (mais do que antes, ou do que pessoas da tua idade)",
      palpitations: "Palpitações durante ou logo após um esforço: um coração a bater muito depressa ou de forma irregular",
      avisContraire: "Um médico já te disse para evitares ou limitares o esforço físico",
      familleMortSubite: "Um familiar próximo (pai, mãe, irmão, irmã) morreu subitamente antes dos 50 anos, por causa cardíaca ou inexplicada",
      maladieConnue: "Tens uma doença cardíaca, hipertensão conhecida, ou um tratamento para o coração ou a tensão",
    },
    aucune: "Nenhuma destas situações",
    annuler: "Cancelar",
    envoyer: "Guardar as minhas respostas",
    attenteTitre: "À espera da opinião de um médico",
    attente: `O teu perfil ou o teu questionário assinala algo que um médico deve ver. Até lá, não corras: o teu plano é recalculado sem corrida (descanso, uma caminhada tranquila continua possível, reforço suave sem saltos). ${URGENCE.pt}`,
    avisBouton: "Já vi um médico e ele autoriza-me a correr",
    avisAide: "És tu que o declaras: o Pacevo não recebe nenhum documento médico.",
    ok: "Respostas guardadas.", okAttente: "Respostas guardadas: sem corrida até à opinião de um médico.", okAvis: "Anotado: a corrida volta ao teu plano.",
    lie: "Assinalaste «Antecedente cardíaco» ou «Hipertensão» mais acima: o teu plano não terá corrida até um médico te autorizar a correr, seja o que for que assinales aqui. Responde na mesma a estas perguntas. Se já o fez, indica-o em Saúde depois da inscrição.",
    lieSante: "O teu perfil indica «Antecedente cardíaco» ou «Hipertensão»: é preciso o acordo de um médico antes de correr, seja o que for que assinales aqui. Podes alterá-lo no teu perfil.",
    lieAttente: "O teu perfil indica «Antecedente cardíaco» ou «Hipertensão»: isso basta para pedir o acordo de um médico. Se for um erro, corrige-o no teu perfil.",
    okPathologie: "O teu perfil indica «Antecedente cardíaco» ou «Hipertensão»: não corras até um médico te autorizar. Quando o fizer, indica-o em Saúde.",
    recalcul: "O teu plano vai ter isso em conta no próximo recálculo.", erreur: "Respostas não guardadas, tenta novamente daqui a pouco.",
    panne: "Não foi possível ler o teu questionário de aptidão: tenta novamente daqui a pouco. Entretanto, o teu plano não é recalculado.",
    modifier: "Alterar as minhas respostas ao questionário de aptidão",
    renouveler: "Passou um ano desde as tuas últimas respostas: atualiza-as.",
    urgence: URGENCE.pt,
    poitrineTitre: "Dor no peito: para o esforço",
    poitrine: `Uma dor no peito não se trata como uma dor muscular, mesmo ligeira. ${URGENCE.pt} Em qualquer caso, vai a um médico antes de voltares a correr. Guarda-a: o teu plano deixa de propor corrida até indicares, aqui em Saúde, que um médico o autoriza.`,
    poitrineBouton: "Guardar e retirar a corrida do meu plano",
    okPoitrine: "Dor guardada e acrescentada ao teu questionário de aptidão: não corras antes da opinião de um médico. A corrida sai do teu plano até declarares a aprovação dele.",
    appeler: "Ligar",
  },
};

/** La réponse du chat des cours pendant l'attente d'avis (aucun entraînement proposé). */
export const APTITUDE_CHAT: Record<Lang, string> = {
  fr: `Ton profil ou ton questionnaire d'aptitude signale une situation à faire voir à un médecin : en attendant son avis, je ne te propose aucun entraînement. Tu peux le déclarer dans Santé dès que tu l'as vu. ${URGENCE.fr}`,
  en: `Your profile or your fitness questionnaire flags something a doctor should look at: until they have given their opinion, I won't suggest any training. You can declare it in Health once you have seen them. ${URGENCE.en}`,
  de: `Dein Profil oder dein Fitness-Fragebogen nennt etwas, das ärztlich abgeklärt werden sollte: Bis dahin schlage ich dir kein Training vor. Du kannst die Einschätzung unter Gesundheit angeben, sobald du beim Arzt warst. ${URGENCE.de}`,
  es: `Tu perfil o tu cuestionario de aptitud señala algo que debe ver un médico: hasta su opinión, no te propongo ningún entrenamiento. Puedes declararla en Salud en cuanto lo hayas visto. ${URGENCE.es}`,
  pt: `O teu perfil ou o teu questionário de aptidão assinala algo que um médico deve ver: até à opinião dele, não te proponho nenhum treino. Podes declará-la em Saúde assim que o vires. ${URGENCE.pt}`,
};

/** La réponse du chat quand ses données de santé n'ont pas pu être LUES : aucune séance non plus, mais aucune situation annoncée. */
export const SANTE_ILLISIBLE_CHAT: Record<Lang, string> = {
  fr: "Tes informations de santé n'ont pas pu être lues : sans elles, je ne te propose aucun entraînement. Réessaie dans un instant.",
  en: "Your health information could not be read: without it, I won't suggest any training. Try again in a moment.",
  de: "Deine Gesundheitsangaben konnten nicht gelesen werden: Ohne sie schlage ich dir kein Training vor. Versuche es gleich noch einmal.",
  es: "No se han podido leer tus datos de salud: sin ellos, no te propongo ningún entrenamiento. Inténtalo de nuevo en un momento.",
  pt: "Não foi possível ler as tuas informações de saúde: sem elas, não te proponho nenhum treino. Tenta novamente daqui a pouco.",
};
