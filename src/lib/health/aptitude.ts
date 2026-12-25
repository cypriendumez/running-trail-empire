// ─────────────────────────────────────────────────────────────────────────────
//  LE QUESTIONNAIRE D'APTITUDE À L'EFFORT (Santé, lot 3, 10/11/2026).
//
//  Sept situations qui doivent faire voir un médecin AVANT de s'entraîner (inspiré des
//  questionnaires de pré-participation type PAR-Q et des « 10 règles d'or » du Club des
//  cardiologues du sport ; formulation propre à Pacevo). Pacevo ne conclut rien : il oriente.
//
//  Décisions de Cyprien (10/11/2026) : si le coureur coche au moins une situation, le plan ne
//  contient AUCUNE séance d'endurance (course, vélo, natation) tant qu'il n'a pas indiqué avoir
//  vu un médecin qui l'autorise à courir — repos, renfo doux sans saut, pas de test VMA
//  (lib/coach/consignesPlan `appliquerAptitude`, autoCoach). L'application n'est pas bloquée.
//  Le questionnaire se repose chaque année. Une ligne `aptitude` par coureur (`notifications`).
//  Une ligne illisible vaut « absent » : Santé redemande le questionnaire (pas de valeur inventée).
// ─────────────────────────────────────────────────────────────────────────────
import type { Lang } from "@/lib/i18n/translations";
import { ANTECEDENTS_A_LA_SENSATION } from "@/lib/health/effortMaximal";

export const TYPE_APTITUDE = "aptitude";
/** Le questionnaire se repose chaque année (décision de Cyprien, comme QS-SPORT : « ces 12 derniers mois »). */
export const JOURS_RENOUVELLEMENT = 365;
// Ajoutées le 10/11/2026 (directeur scientifique) : mort subite d'un proche avant 50 ans (seuil du
// dépistage en 14 points de l'American Heart Association), maladie cardiaque, hypertension ou
// traitement pour le cœur ou la tension (PAR-Q+ ; Cyprien a écarté « tout traitement au long
// cours », qui aurait coupé la course pour une pilule ou une thyroïde). Une ligne ancienne reste valide.
export const QUESTIONS_APTITUDE = ["poitrine", "malaise", "essoufflement", "palpitations", "avisContraire", "familleMortSubite", "maladieConnue"] as const;
export type QuestionAptitude = (typeof QUESTIONS_APTITUDE)[number];

export type Aptitude = {
  /** Les situations cochées (vide = aucune). */
  oui: QuestionAptitude[];
  /** Jour de la réponse (AAAA-MM-JJ, fixé par le serveur ou l'inscription). */
  date: string;
  /** Jour où le coureur a indiqué avoir vu un médecin qui l'autorise ; `null` sinon. */
  avisMedecin: string | null;
  /** Les pathologies du profil (`PATHOLOGIES_MALADIE_CONNUE`) que cet avis couvre. Absent : avis d'avant le 23/12/2026. */
  couvre?: string[];
};

const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** Valide une réponse : la liste des situations cochées, rien d'autre. */
export function validerAptitude(brut: unknown, date: string): { ok: true; aptitude: Aptitude } | { ok: false } {
  const b = (brut ?? {}) as Record<string, unknown>;
  if (!Array.isArray(b.oui) || !DATE.test(date)) return { ok: false };
  const oui = [...new Set(b.oui)].filter((q): q is QuestionAptitude => (QUESTIONS_APTITUDE as readonly unknown[]).includes(q));
  if (oui.length !== b.oui.length) return { ok: false };
  return { ok: true, aptitude: { oui, date, avisMedecin: null } };
}

/** Une ligne lue en base, ou `null` si elle est absente ou illisible (jamais de valeur inventée). */
export function lireAptitude(data: unknown): Aptitude | null {
  const d = (data ?? {}) as Record<string, unknown>;
  const v = validerAptitude(d, typeof d.date === "string" ? d.date : "");
  if (!v.ok) return null;
  const avis = typeof d.avisMedecin === "string" && DATE.test(d.avisMedecin) ? d.avisMedecin : null;
  const couvre = Array.isArray(d.couvre) ? pathologiesLiees(d.couvre) : undefined;
  return { ...v.aptitude, avisMedecin: avis, ...(couvre ? { couvre } : {}) };
}

/** L'avis d'un médecin est-il attendu (donc : aucune course) ? Oui si une situation est cochée et qu'aucun avis n'est venu. */
export function avisAttendu(a: Aptitude | null): boolean {
  return !!a && a.oui.length > 0 && !a.avisMedecin;
}

/**
 * LES PATHOLOGIES DU PROFIL QUE LA QUESTION « maladieConnue » NOMME (23/12/2026). L'écran « Ta santé » propose
 * « Antécédent cardiaque » et « Hypertension » dans ses pathologies, puis demande plus bas « Tu as une maladie
 * cardiaque, une hypertension connue, ou un traitement pour le cœur ou la tension ». Rien ne reliait les deux :
 * « Hypertension » cochée en haut et « Aucune de ces situations » en bas donnaient un plan complet, test « 6 min à
 * fond » compris, quand la même réponse donnée en bas retirait toute course (essais de @HeadCoach). Cocher l'une de
 * ces pathologies vaut donc la situation cochée : c'est le mécanisme existant (plan sans course, sans test, sans
 * séance de l'IA jusqu'à « J'ai vu un médecin ») qui s'applique, lu par `avisAttenduAvecProfil`.
 *
 * LES ÉCRANS NE COCHENT RIEN À LA PLACE DE LA PERSONNE (4e tour, 23/12/2026). Ils montraient la situation cochée et
 * verrouillée d'office, avec « Aucune autre de ces situations » : chaque état de cette case (renouvellement annuel,
 * « Modifier », pathologie retirée dans le même formulaire) créait un défaut (déclaration effacée, avis annulé sans
 * changement, clic sans effet). Le questionnaire est donc redevenu sept cases libres et « Aucune de ces situations » ;
 * une phrase dit que le profil demande déjà l'avis d'un médecin, quoi qu'on coche. La ligne en base garde ce que la
 * personne a coché, et rien d'autre.
 */
export const PATHOLOGIES_MALADIE_CONNUE = ["cardiaque", "hypertension"] as const;

/** `health_conditions` du profil : celles de ces pathologies qui y sont déclarées (ordre de la liste). */
export function pathologiesLiees(conditions: unknown): string[] {
  return Array.isArray(conditions) ? PATHOLOGIES_MALADIE_CONNUE.filter((p) => conditions.includes(p)) : [];
}

/**
 * CE QUI RELANCE LE PLAN dès l'enregistrement du Profil (24/12/2026) : les pathologies ci-dessus, et les antécédents guidés
 * à la sensation. Sans ces derniers, les allures déjà envoyées restaient sur la montre jusqu'au passage suivant du coach.
 */
export function antecedentsQuiRelancent(conditions: unknown): string[] {
  return [...pathologiesLiees(conditions), ...(Array.isArray(conditions) ? ANTECEDENTS_A_LA_SENSATION.filter((p) => conditions.includes(p)) : [])];
}

/** `health_conditions` du profil : l'une de ces pathologies y est-elle déclarée ? */
export function pathologieMaladieConnue(conditions: unknown): boolean {
  return pathologiesLiees(conditions).length > 0;
}

/** Les cases du questionnaire telles que la personne les a cliquées. */
export type CasesAptitude = { coche: QuestionAptitude[]; aucune: boolean };

/** UN CLIC SUR UNE CASE DU QUESTIONNAIRE (inscription et Santé) : « Aucune » décoche les situations, une situation décoche « Aucune ». */
export function clicAptitude(e: CasesAptitude, clic: QuestionAptitude | "aucune"): CasesAptitude {
  if (clic === "aucune") return { coche: [], aucune: !e.aucune };
  return { coche: e.coche.includes(clic) ? e.coche.filter((x) => x !== clic) : [...e.coche, clic], aucune: false };
}

/**
 * LE QUESTIONNAIRE EST-IL RÉPONDU ? Seulement par un clic de la personne : une situation cochée, ou « Aucune ». Une
 * pathologie du profil ne répond pas à sa place — sinon « aucune situation » s'enregistrait pour quelqu'un qui n'avait
 * rien dit (douleur dans la poitrine, malaise…).
 */
export function reponduAptitude(e: CasesAptitude): boolean {
  return e.aucune || e.coche.length > 0;
}

/**
 * LES CASES AU DÉPART DU FORMULAIRE DE SANTÉ. « Modifier mes réponses » repart des réponses enregistrées. Le
 * RENOUVELLEMENT ANNUEL repart de cases VIDES : la question porte sur les douze derniers mois, et une réponse d'il y a
 * un an déjà cochée (« Aucune », bouton actif) se revalidait d'un clic sans relire les sept situations (3e relecture
 * du 23/12/2026 ; avant ce jour le formulaire s'ouvrait vide). Toutes les cases sont libres : la personne recoche ce
 * qui est encore vrai.
 */
export function casesDepart(reponses: QuestionAptitude[] | null | undefined, renouveler: boolean): CasesAptitude {
  if (renouveler || reponses == null) return { coche: [], aucune: false };
  return { coche: [...reponses], aucune: reponses.length === 0 };
}

/**
 * L'AVIS D'UN MÉDECIN EST-IL ATTENDU, PROFIL COMPRIS ? — la règle telle que la LISENT le coach, le plan de nuit, le test
 * VMA, le chat, la séance de l'IA et les écrans (relecture du 23/12/2026). Elle n'était appliquée qu'à l'ÉCRITURE du
 * questionnaire : un inscrit d'avant avec « Hypertension » au profil et « Aucune de ces situations » gardait VMA, seuil
 * et sortie longue tant qu'il ne réenregistrait rien, et un report en échec depuis le Profil laissait le même trou.
 * Avec une de ces pathologies au profil, l'avis est attendu tant qu'aucun avis ne la COUVRE : `couvre` note les
 * pathologies du profil au jour de l'avis, écrit par le serveur. Un avis d'avant (sans `couvre`) n'en couvre aucune :
 * on ne sait pas ce que le profil déclarait ce jour-là, et le borner depuis le navigateur laissait un trou (appel en
 * échec, puis page rechargée) — un clic sur « J'ai vu un médecin » le redonne. Sans questionnaire du tout, l'avis est
 * attendu aussi. Décocher la pathologie rend la course : la ligne en base ne garde que ce que la personne a coché.
 */
export function avisAttenduAvecProfil(a: Aptitude | null, conditions: unknown): boolean {
  if (avisAttendu(a)) return true;
  const liees = pathologiesLiees(conditions);
  if (!liees.length) return false;
  if (!a?.avisMedecin) return true;
  return !a.couvre || !liees.every((p) => a.couvre!.includes(p));
}

/** « J'ai vu un médecin » : l'avis, et les pathologies du profil qu'il couvre ce jour-là. */
export function aptitudeApresAvis(avant: Aptitude, conditions: unknown, jour: string): Aptitude {
  return { ...avant, avisMedecin: jour, couvre: pathologiesLiees(conditions) };
}

// « Profil ou questionnaire » : l'attente vient aussi d'une pathologie du profil, même avec « Aucune » au questionnaire.
// Ce motif s'affiche dans « Pourquoi ce plan » du calendrier et part dans l'état du coach (relecture du 23/12/2026).
export const APTITUDE_T: Record<Lang, { motif: string }> = {
  fr: { motif: "profil ou questionnaire d'aptitude : avis d'un médecin attendu, pas de course" },
  en: { motif: "profile or fitness questionnaire: waiting for a doctor's opinion, no running" },
  de: { motif: "Profil oder Fitness-Fragebogen: ärztliche Einschätzung ausstehend, kein Laufen" },
  es: { motif: "perfil o cuestionario de aptitud: a la espera de la opinión de un médico, sin correr" },
  pt: { motif: "perfil ou questionário de aptidão: à espera da opinião de um médico, sem corrida" },
};

/** À reposer : la dernière réponse date d'un an ou plus (l'attente d'avis, elle, ne se périme pas). */
export function aRenouveler(a: Aptitude | null, jour: string): boolean {
  if (!a) return false;
  const ecart = (new Date(`${jour}T12:00:00Z`).getTime() - new Date(`${a.date}T12:00:00Z`).getTime()) / 864e5;
  return ecart >= JOURS_RENOUVELLEMENT;
}
