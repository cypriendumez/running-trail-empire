// ─────────────────────────────────────────────────────────────────────────────
//  CE QUI REMESURERA LA VMA « À REMESURER » — une seule décision et un seul texte, pour le plan (motif), le
//  coach, le Profil et la tuile du tableau de bord (relecture @HeadCoach du 16/12/2026).
//
//  ⚠️ L'EFFORT QUI REMESURE EST UN EFFORT INTENSE : 2 km soutenus à au moins 85 % de la FC max, c'est presque
//  le test sous un autre nom. Il n'est donc décrit QUE si le test lui-même ne serait pas déconseillé : jamais
//  sur une douleur active, ni à qui l'effort maximal est interdit (antécédent, avis médical attendu), ni en
//  marche-course. Une lecture en panne ne décrit aucun effort non plus. En REPRISE après un arrêt, aucune séance
//  dure n'est permise : on ne décrit pas l'effort, le plan le proposera quand la reprise sera finie.
//  Le critère réel (`meilleurEffort`, lib/running/fitness) : un effort CONTINU d'au moins EFFORT_MIN_KM km, FC
//  moyenne d'au moins EFFORT_PART_FC_MAX de la FC max. « Soutenu », pas « à fond ».
// ─────────────────────────────────────────────────────────────────────────────
import type { Lang } from "@/lib/i18n/translations";
import { EFFORT_MIN_KM, EFFORT_PART_FC_MAX } from "@/lib/running/fitness";

export type ModeRemesure = "effort-test" | "effort" | "douleur" | "medecin" | "marche" | "reprise" | "course" | "plus-tard";

/**
 * L'ordre : effort maximal interdit ou avis médical attendu, puis consignes du kiné qui écartent l'effort dur (« plus-tard » :
 * dès que le plan le permettra, 23/12/2026), puis douleur active, puis marche-course, puis
 * reprise après un arrêt, puis une COURSE proche ou sa récupération (`testVmaAttendLaCourse`, 17/12/2026 :
 * « 2 km à 85 % de la FC max » se lisait à J-2 et pendant la récupération) ; sinon l'effort soutenu, avec
 * le test s'il est proposé maintenant.
 */
export function modeRemesure(i: { medecin: boolean; kine?: boolean; douleurActive: boolean; marcheCourse: boolean; reprise: boolean; course?: boolean; testPropose: boolean }): ModeRemesure {
  return i.medecin ? "medecin" : i.kine ? "plus-tard" : i.douleurActive ? "douleur" : i.marcheCourse ? "marche" : i.reprise ? "reprise"
    : i.course ? "course" : i.testPropose ? "effort-test" : "effort";
}

/**
 * LE CADRE DE SANTÉ ÉCARTE-T-IL TOUT EFFORT DUR ? — lu sur le mode de remesure, donc la MÊME décision pour la tuile VMA du
 * tableau de bord et pour les fiches d'indicateurs (23/12/2026) : accord du médecin (antécédent ou avis attendu), douleur
 * active, marche-course, reprise après un arrêt, ou lecture en panne (« plus-tard »). Une course proche (« course ») n'en
 * fait pas partie : elle ne reporte que le test. Sert à ne plus écrire « fais mieux », « séance de VMA » ou « sorties de
 * 30 km » à ces coureurs — les fiches ne conseillaient pas selon l'état de santé.
 */
export const effortDurExcluDe = (mode: ModeRemesure): boolean => mode !== "effort" && mode !== "effort-test" && mode !== "course";

/** Le mode à AFFICHER : une lecture des consignes du kiné en panne, par exemple. Si un cadre écarte l'effort dur, aucun effort
 *  n'est décrit (« refais un effort à fond », « 2 km à 85 % de la FC max »), même quand le mode seul le permettrait. */
export const remesureSelonCadre = (mode: ModeRemesure, effortDurExclu: boolean): ModeRemesure =>
  effortDurExclu && (mode === "effort" || mode === "effort-test") ? "plus-tard" : mode;

const K = EFFORT_MIN_KM, P = Math.round(EFFORT_PART_FC_MAX * 100);

/** Une phrase complète, à placer après « VMA à remesurer … ». */
export const REMESURE_T: Record<Lang, Record<ModeRemesure, string>> = {
  fr: {
    effort: `Un effort soutenu et continu d'au moins ${K} km avec la fréquence cardiaque (moyenne d'au moins ${P} % de ta FC max) la remesurera.`,
    "effort-test": `Un effort soutenu et continu d'au moins ${K} km avec la fréquence cardiaque (moyenne d'au moins ${P} % de ta FC max), ou un test VMA, la remesurera.`,
    douleur: "Ta VMA sera remesurée quand la douleur sera passée.",
    medecin: "Ta VMA sera remesurée avec l'accord de ton médecin.",
    marche: "Ta VMA sera remesurée quand tu courras en continu.",
    reprise: "Ta VMA sera remesurée quand ton plan te proposera une séance soutenue.",
    course: "Ta VMA sera remesurée une fois passés ta course et les jours qui la suivent.",
    "plus-tard": "Ta VMA sera remesurée dès que ton plan le permettra.",
  },
  en: {
    effort: `A sustained, continuous effort of at least ${K} km with heart rate (average at least ${P}% of your max HR) will measure it again.`,
    "effort-test": `A sustained, continuous effort of at least ${K} km with heart rate (average at least ${P}% of your max HR), or a MAS test, will measure it again.`,
    douleur: "Your MAS will be measured again once the pain has gone.",
    medecin: "Your MAS will be measured again with your doctor's approval.",
    marche: "Your MAS will be measured again once you run continuously.",
    reprise: "Your MAS will be measured again once your plan offers you a sustained session.",
    course: "Your MAS will be measured again once your race and the days after it are over.",
    "plus-tard": "Your MAS will be measured again as soon as your plan allows.",
  },
  de: {
    effort: `Eine anhaltende, durchgehende Belastung von mindestens ${K} km mit Herzfrequenz (Durchschnitt mindestens ${P} % deiner maximalen Herzfrequenz) misst sie neu.`,
    "effort-test": `Eine anhaltende, durchgehende Belastung von mindestens ${K} km mit Herzfrequenz (Durchschnitt mindestens ${P} % deiner maximalen Herzfrequenz) oder ein vVO2max-Test misst sie neu.`,
    douleur: "Deine vVO2max wird neu gemessen, sobald der Schmerz vorbei ist.",
    medecin: "Deine vVO2max wird mit dem Einverständnis deines Arztes neu gemessen.",
    marche: "Deine vVO2max wird neu gemessen, sobald du durchgehend läufst.",
    reprise: "Deine vVO2max wird neu gemessen, sobald dein Plan dir wieder eine anhaltende Belastung vorschlägt.",
    course: "Deine vVO2max wird neu gemessen, sobald dein Wettkampf und die Tage danach vorbei sind.",
    "plus-tard": "Deine vVO2max wird neu gemessen, sobald dein Plan es erlaubt.",
  },
  es: {
    effort: `Un esfuerzo sostenido y continuo de al menos ${K} km con frecuencia cardiaca (media de al menos el ${P} % de tu FC máxima) la volverá a medir.`,
    "effort-test": `Un esfuerzo sostenido y continuo de al menos ${K} km con frecuencia cardiaca (media de al menos el ${P} % de tu FC máxima), o un test de VAM, la volverá a medir.`,
    douleur: "Tu VAM se volverá a medir cuando el dolor haya pasado.",
    medecin: "Tu VAM se volverá a medir con el visto bueno de tu médico.",
    marche: "Tu VAM se volverá a medir cuando corras de forma continua.",
    reprise: "Tu VAM se volverá a medir cuando tu plan te proponga una sesión sostenida.",
    course: "Tu VAM se volverá a medir cuando hayan pasado tu carrera y los días siguientes.",
    "plus-tard": "Tu VAM se volverá a medir en cuanto tu plan lo permita.",
  },
  pt: {
    effort: `Um esforço sustentado e contínuo de pelo menos ${K} km com frequência cardíaca (média de pelo menos ${P} % da tua FC máxima) voltará a medi-la.`,
    "effort-test": `Um esforço sustentado e contínuo de pelo menos ${K} km com frequência cardíaca (média de pelo menos ${P} % da tua FC máxima), ou um teste de VAM, voltará a medi-la.`,
    douleur: "A tua VAM voltará a ser medida quando a dor tiver passado.",
    medecin: "A tua VAM voltará a ser medida com o acordo do teu médico.",
    marche: "A tua VAM voltará a ser medida quando correres de forma contínua.",
    reprise: "A tua VAM voltará a ser medida quando o teu plano te propuser uma sessão sustentada.",
    course: "A tua VAM voltará a ser medida quando a tua prova e os dias seguintes tiverem passado.",
    "plus-tard": "A tua VAM voltará a ser medida assim que o teu plano o permitir.",
  },
};

/**
 * La même décision, pour le dossier du coach (IA) : en minuscules (la phrase suit un « ; ») et à la troisième
 * personne, comme le reste du dossier, qui parle DU coureur et non AU coureur.
 */
export const REMESURE_COACH_FR: Record<ModeRemesure, string> = {
  effort: `un effort soutenu et continu d'au moins ${K} km avec la fréquence cardiaque (moyenne d'au moins ${P} % de sa FC max) la remesurera`,
  "effort-test": `un effort soutenu et continu d'au moins ${K} km avec la fréquence cardiaque (moyenne d'au moins ${P} % de sa FC max), ou un test VMA, la remesurera`,
  douleur: "sa VMA sera remesurée quand la douleur sera passée",
  medecin: "sa VMA sera remesurée avec l'accord de son médecin",
  marche: "sa VMA sera remesurée quand il courra en continu",
  reprise: "sa VMA sera remesurée quand son plan lui proposera une séance soutenue, après la reprise",
  course: "pas de test à fond autour d'une course : sa VMA sera remesurée une fois passés la course (courue ou non) et les jours qui la suivent",
  "plus-tard": "sa VMA sera remesurée dès que son plan le permettra",
};
