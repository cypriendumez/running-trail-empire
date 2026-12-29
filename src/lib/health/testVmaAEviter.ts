/**
 * LE TEST VMA (6 MINUTES À FOND) EST-IL À ÉVITER POUR CE COUREUR ? — UNE seule règle, pour le bandeau
 * du test (`TestVmaBanner`, tableau de bord), le Profil et la fiche vitesse (17/11/2026).
 *
 * À éviter : l'avis d'un médecin est attendu (questionnaire d'aptitude), le coureur suit le programme
 * marche-course (le coach ne prescrit pas le test tant qu'il ne court pas 30 minutes d'affilée), un
 * antécédent lui interdit l'effort maximal (cardiaque, covid long, grossesse : `lib/health/effortMaximal`,
 * 19/11/2026), il reprend après un arrêt (règle de reprise ou marche de sortie en cours : aucune séance dure
 * n'y est permise, encore moins un effort maximal ; 23/11/2026), son kinésithérapeute lui demande « sans intensité » ou
 * borne la durée de ses sorties (23/12/2026), ou l'une des lectures est en panne — dans le doute, on ne pousse pas un
 * effort maximal.
 * ⚠️ La VMA estimée, désormais affichée partout, ne doit pas emporter avec elle une invitation au test
 * vers ces coureurs-là (@HeadCoach, 17/11/2026). Le tableau de bord recopiait la règle et ignorait la
 * panne de l'état du coach : il appelle désormais `testVmaAEviterDe` avec ses propres lectures.
 */
import { TYPE_APTITUDE, lireAptitude, avisAttenduAvecProfil } from "@/lib/health/aptitude";
import { effortMaximalInterdit } from "@/lib/health/effortMaximal";
import { lireDouleurActive } from "@/lib/health/douleurActive";
import { effortDurExcluDe, modeRemesure, type ModeRemesure } from "@/lib/coach/remesureVma";
import { TYPE_CONSIGNES, consignesEnVigueur, consignesSansEffortDur, testPermisApresKine, type ConsignesKine } from "@/lib/health/consignesKine";
import { ecartJours } from "@/lib/coach/recuperation";
import { arretHorsEchelle, repriseApresArret } from "@/lib/coach/repriseArret";
import { decaleJour } from "@/lib/streak/compute";
import { aujourdhui, FUSEAU_DEFAUT } from "@/lib/time/fuseau";
import { perdusSansSortieDepuis } from "@/lib/coach/absences";

type Lecteur = { from: (t: string) => any }; // eslint-disable-line @typescript-eslint/no-explicit-any
type Lecture = { data?: unknown; error?: unknown };
/** Une douleur active, lue par `lireDouleurActive` (mêmes règles que le coach). */
export type LectureDouleur = { active: boolean; error?: unknown };

/**
 * L'AVIS D'UN MÉDECIN EST-IL ATTENDU ? — la décision « pas de course » (carte « Avis médical attendu »
 * du tableau de bord), sur la seule lecture d'aptitude : avis attendu, ou questionnaire illisible.
 * ⚠️ DISTINCTE de « pas de test VMA » (`testVmaAEviterDe`), qui couvre AUSSI la marche-course et la panne
 * de l'état du coach : un coureur en marche-course DOIT courir (en alternance), il n'attend aucun
 * médecin. Les confondre affichait une fausse alerte de santé (@HeadCoach, @Maestro, 19/11/2026).
 */
export function avisMedicalEnAttenteDe(aptitude: Lecture, profil: Lecture): boolean {
  // Le profil porte « Antécédent cardiaque » et « Hypertension », qui valent une situation cochée
  // (`avisAttenduAvecProfil`, 23/12/2026) : illisible, on ne sait pas — dans le doute, l'avis est attendu.
  if (aptitude.error || profil.error) return true;
  return avisAttenduAvecProfil(lireAptitude(((aptitude.data ?? []) as { data?: unknown }[])[0]?.data),
    (profil.data as { health_conditions?: unknown } | null)?.health_conditions);
}

/**
 * LA SANTÉ EST-ELLE ILLISIBLE, ET NON « UN AVIS MÉDICAL ATTENDU » ? — la décision ne change pas (aucune séance proposée,
 * `avisMedicalEnAttenteDe`), le TEXTE oui : sur une panne de lecture, un coureur sans aucune pathologie lisait « ton profil
 * ou ton questionnaire signale une situation à faire voir à un médecin », une alerte fabriquée (relecture du 23/12/2026).
 * Une lecture en panne dont l'AUTRE moitié, lisible, demande bien l'avis reste une vraie attente. L'inverse (pathologie
 * lue, questionnaire en panne) ne se conclut pas : son avis a pu être donné, et c'est dans la ligne illisible.
 */
export function santeIllisibleDe(aptitude: Lecture, profil: Lecture): boolean {
  if (aptitude.error) return true;
  if (!profil.error) return false;
  return !avisAttenduAvecProfil(lireAptitude(((aptitude.data ?? []) as { data?: unknown }[])[0]?.data), undefined);
}

/** Pourquoi un écran tait chronos et allures : l'avis d'un médecin est attendu, ou la santé est illisible. `null` : rien à taire. */
export type SansChrono = "attente" | "illisible" | null;

/** La raison, sur des lectures déjà faites (24/12/2026) : UNE règle pour chaque écran qui donne un chrono ou une allure. */
export function sansChronoDe(aptitude: Lecture, profil: Lecture): SansChrono {
  if (!avisMedicalEnAttenteDe(aptitude, profil)) return null;
  return santeIllisibleDe(aptitude, profil) ? "illisible" : "attente";
}

/** La lecture d'aptitude dont `sansChronoDe` a besoin : la dernière ligne du questionnaire. */
export async function lireLigneAptitude(sb: Lecteur, userId: string): Promise<Lecture> {
  return await sb.from("notifications").select("data").eq("user_id", userId).eq("type", TYPE_APTITUDE).order("created_at", { ascending: false }).limit(1) as Lecture;
}

/**
 * LES CONSIGNES DU KINÉ, sur leur lecture brute (`lireConsignesKine`), écartent-elles tout effort dur CE JOUR-LÀ ? En panne :
 * oui, on ne sait pas. Expirées, ou limitées au nombre de sorties : non. `jour` : le jour du coureur.
 */
function kineSansEffortDur(consignes: Lecture | undefined, jour: string): boolean {
  if (!consignes) return false;
  return !!consignes.error || consignesSansEffortDur(consignesEnVigueur(((consignes.data ?? []) as { data?: unknown }[])[0]?.data, jour));
}

/**
 * La règle, sur des lectures déjà faites : la dernière ligne d'aptitude (`notifications`, type
 * `aptitude`, liste), l'état du coach (`notifications`, type `auto_coach_state`, une ligne) et le
 * profil (`health_conditions`). Sans profil passé, les antécédents ne sont pas lus ; sans `consignes`, celles du kiné non plus.
 * `course: false` : pour DEMANDER un test (« Programmer un test VMA », 21/12/2026), la course proche ne compte pas.
 * De même les jours qui suivent la fin de consignes du kiné (`apresKine`, qui suit `course` sauf demande contraire).
 * Elle n'interdit que le JOUR du test, et le coach la relit jour par jour en le posant (`placerTestVma`). Le Profil
 * cachait le bouton pendant les 3 jours d'après une course : le coureur cliquait, rien ne se passait.
 */
export function testVmaAEviterDe(aptitude: Lecture, etatCoach: Lecture, profil?: Lecture, douleur?: LectureDouleur, consignes?: Lecture,
  { course = true, apresKine = course, jour = aujourdhui(FUSEAU_DEFAUT) }: { course?: boolean; apresKine?: boolean; jour?: string } = {}): boolean {
  if (avisMedicalEnAttenteDe(aptitude, profil ?? {}) || etatCoach.error) return true;
  // ⚠️ JAMAIS UN TEST À FOND SUR UNE DOULEUR ACTIVE (relecture du 16/12/2026), posé ICI une seule fois pour
  // tous les écrans : la lecture des douleurs (`lireDouleurActive`, en panne = douleur), ou l'état du coach.
  if (douleur && (douleur.error || douleur.active)) return true;
  // ⚠️ NI CONTRE LES CONSIGNES DU KINÉ (23/12/2026) : « sans intensité » ou une durée bornée n'écartait que les séances du
  // plan. Sans VMA mesurée, le bandeau invitait à courir 6 minutes à fond.
  if (kineSansEffortDur(consignes, jour)) return true;
  if (effortMaximalInterdit((profil?.data as { health_conditions?: unknown } | null)?.health_conditions)) return true;
  const etat = (etatCoach.data as { data?: { marcheCourse?: { etape?: unknown } | null; repriseArret?: unknown; douleurActive?: unknown } } | null)?.data;
  // ⚠️ NI DANS LES JOURS QUI PRÉCÈDENT UNE COURSE, NI PENDANT LA RÉCUPÉRATION QUI LA SUIT (17/12/2026) :
  // écrit par le coach dans son état (`testVmaAttendLaCourse`), relu ici pour tous les écrans.
  // Zéro kilomètre déclaré, et le coach pas encore passé (plan de l'inscription en échec) : rien ne dit qu'il court, pas d'effort maximal.
  if (etat == null && (profil?.data as { km_semaine_declare?: unknown } | null)?.km_semaine_declare === 0) return true;
  return typeof etat?.marcheCourse?.etape === "number" || typeof etat?.repriseArret === "string" || etat?.douleurActive === true
    || (etat as { testApresAbsence?: unknown } | undefined)?.testApresAbsence === true
    || (course && (etat as { courseProche?: unknown } | undefined)?.courseProche === true)
    // Le nombre de sorties du kiné est atteint (`testVmaAttendUneSortieLibre`) : comme la course, seul le JOUR est en cause.
    || (course && sortiesKineAtteintesDe(etat, consignes, jour))
    // Ses consignes « sans intensité » ou à durée bornée viennent de finir : quelques jours avant un effort maximal (24/12/2026).
    || (apresKine && testPermisApresKine(((consignes?.data ?? []) as { data?: unknown }[])[0]?.data, jour) != null);
}

/**
 * Le nombre de sorties du kiné, noté atteint par le coach dans son état. Une consigne expirée ou retirée depuis son dernier
 * passage ne compte plus : sinon le test restait caché jusqu'au suivant (relecture du 23/12/2026).
 */
function sortiesKineAtteintesDe(etat: unknown, consignes: Lecture | undefined, jour: string): boolean {
  if ((etat as { sortiesKineAtteintes?: unknown } | null | undefined)?.sortiesKineAtteintes !== true) return false;
  return !consignes || !!consignes.error || consignesEnVigueur(((consignes.data ?? []) as { data?: unknown }[])[0]?.data, jour)?.seancesMaxSemaine != null;
}

/**
 * CE QUI REMESURERA LA VMA « À REMESURER », pour les écrans (Profil, tuile du tableau de bord), sur les MÊMES
 * lectures que la règle du test : une panne ne décrit aucun effort (« plus-tard ») ; puis effort maximal
 * interdit ou avis médical, douleur active, marche-course, reprise après un arrêt (lib/coach/remesureVma) ; sinon l'effort soutenu, avec
 * le test seulement s'il n'est pas à éviter (16/12/2026). État du coach absent : « plus-tard » (la reprise s'y lit).
 */
export function modeRemesureDe(aptitude: Lecture, etatCoach: Lecture, profil?: Lecture, douleur?: LectureDouleur, consignes?: Lecture,
  { jour = aujourdhui(FUSEAU_DEFAUT) }: { jour?: string } = {}): ModeRemesure {
  if (aptitude.error || etatCoach.error || profil?.error || douleur?.error) return "plus-tard";
  const etat = (etatCoach.data as { data?: { marcheCourse?: { etape?: unknown } | null; repriseArret?: unknown; douleurActive?: unknown } } | null)?.data;
  const mode = modeRemesure({
    medecin: avisMedicalEnAttenteDe(aptitude, profil ?? {}) || effortMaximalInterdit((profil?.data as { health_conditions?: unknown } | null)?.health_conditions),
    // Ou le nombre de sorties qu'il a fixé est atteint : ni test ni effort soutenu en plus aujourd'hui.
    kine: kineSansEffortDur(consignes, jour) || sortiesKineAtteintesDe(etat, consignes, jour),
    douleurActive: !!douleur?.active || etat?.douleurActive === true,
    marcheCourse: typeof etat?.marcheCourse?.etape === "number",
    // La reprise après un arrêt, écrite par le coach dans son état (`repriseArret`, même lecture que la règle du test).
    // Ou une absence déclarée dont le retour demande une reprise (`testApresAbsence`).
    reprise: typeof etat?.repriseArret === "string" || (etat as { testApresAbsence?: unknown } | undefined)?.testApresAbsence === true,
    // Près d'une course ou pendant sa récupération (`courseProche`, écrit par le coach) : aucun effort décrit.
    course: (etat as { courseProche?: unknown } | undefined)?.courseProche === true,
    testPropose: !testVmaAEviterDe(aptitude, etatCoach, profil, douleur, consignes, { jour }),
  });
  // ⚠️ ÉTAT DU COACH ABSENT (jamais écrit, sans erreur ; relecture du 16/12/2026) : la reprise et la marche-course
  // ne se lisent que là. Sans lui, on ne sait pas si le coureur reprend après un arrêt : aucun effort décrit.
  if ((mode === "effort-test" || mode === "effort") && etat == null) return "plus-tard";
  return mode;
}

/**
 * LE TEST VMA ATTEND-IL LA FIN D'UNE REPRISE APRÈS UN ARRÊT ? — lu sur le plan de la semaine du coach :
 * `repriseArret` tant que la règle de reprise dure (6 à 28 jours d'arrêt, ou plus), `sortieReprise` pendant la
 * marche de sortie d'un long arrêt. Une seule règle pour le coach (qui ne prescrit pas le test) et pour l'état
 * qu'il écrit (que le bandeau du test relit).
 */
export function testVmaAttendLaReprise(semaine: { repriseArret?: string | null; sortieReprise?: boolean | null } | null | undefined): boolean {
  return semaine?.repriseArret != null || semaine?.sortieReprise === true;
}

/**
 * LE TEST VMA ATTEND-IL LA FIN D'UNE DOULEUR ? — une douleur ACTIVE dans le contexte du coach (`douleursActives` :
 * déclarée au schéma corporel ou cochée après une séance, 14 jours, « c'est passé »). Le verrou du test ne
 * prescrit pas « 6 min à fond » sur une douleur (relecture du 16/12/2026) ; l'état du coach l'écrit pour les écrans.
 */
export function testVmaAttendLaDouleur(ctx: { douleursActives?: readonly string[] | null } | null | undefined): boolean {
  return (ctx?.douleursActives?.length ?? 0) > 0;
}

/**
 * LE TEST VMA ATTEND-IL LA FIN DES CONSIGNES DU KINÉ ? (23/12/2026) — les consignes en vigueur du contexte du coach. Sans VMA
 * mesurée, un coureur « sans intensité » ou limité à 30 minutes recevait « 6 min À FOND » le jour même, montre comprise :
 * le verrou du test ne les lisait pas. Il reçoit désormais son plan ; le test revient quelques jours après la fin (`testPermisApresKine`).
 */
export function testVmaAttendLeKine(ctx: { consignes?: Pick<ConsignesKine, "sansIntensite" | "dureeMaxMin"> | null } | null | undefined): boolean {
  return consignesSansEffortDur(ctx?.consignes);
}

/**
 * LE TEST DÉPASSERAIT-IL LE NOMBRE DE SORTIES FIXÉ PAR LE KINÉ ? (avis @HeadCoach, 23/12/2026) — ce nombre n'interdit pas le
 * test, mais le test EST une sortie : posé hors du plan, il ignorait celles déjà courues (« 2 au plus », deux de faites, et
 * « 6 min À FOND » en plus). Même compte que le plan (`appliquerConsignes`) : 7 jours GLISSANTS, lus au jour où le test se
 * poserait (demain si une sortie est faite aujourd'hui, puis le premier jour non bloqué). Une place se libère : il revient.
 */
export function testVmaAttendUneSortieLibre(
  ctx: { consignes?: Pick<ConsignesKine, "seancesMaxSemaine" | "jusquAu"> | null; sortiesRecentes?: readonly string[] | null; joursBloques?: readonly string[] | null } | null | undefined,
  aujourdhui: string,
): boolean {
  const max = ctx?.consignes?.seancesMaxSemaine;
  if (max == null) return false;
  const faites = ctx?.sortiesRecentes ?? [];
  let jour = faites.includes(aujourdhui) ? decaleJour(aujourdhui, 1) : aujourdhui;
  while (ctx?.joursBloques?.includes(jour)) jour = decaleJour(jour, 1);
  return jour <= ctx!.consignes!.jusquAu && faites.filter((d) => d >= decaleJour(jour, -6) && d <= jour).length >= max;
}

/**
 * LE TEST VMA ATTEND-IL LE RETOUR D'UNE ABSENCE ? (22/12/2026) — le test se pose au premier jour non bloqué. Un coureur
 * sans VMA mesurée, absent huit jours, recevait « 6 min À FOND » EN PLEINE ABSENCE (la liste des jours bloqués s'arrêtait
 * aux sept jours du plan), ou le jour même du retour. Le test attend donc quand ce premier jour libre sort des sept
 * jours du plan, ou quand l'arrêt LU CE JOUR-LÀ demande une reprise. Lu pour aujourd'hui ET pour demain, où le test se
 * pose si une séance est déjà enregistrée (`prescrireTestVma`). Sans jour bloqué à sauter : toujours `false`.
 * Ou quand six jours d'absence ont été perdus en PLUSIEURS fois sans sortie depuis (`absents`) : même règle que les séances
 * dures et la sortie longue du retour. `bloques` : TOUTES les dates bloquées, pas seulement celles du plan.
 */
export function testVmaAttendLAbsence(bloques: readonly string[], joursCourus: readonly string[], aujourdhui: string, absents: readonly string[] = []): boolean {
  return [aujourdhui, decaleJour(aujourdhui, 1)].some((depuis) => {
    let jour = depuis;
    while (bloques.includes(jour)) jour = decaleJour(jour, 1);
    if (jour === depuis) return false;
    return jour > decaleJour(aujourdhui, 6) || perdusSansSortieDepuis(absents, joursCourus, jour) || (repriseApresArret(joursCourus, jour) ?? arretHorsEchelle(joursCourus, jour)) != null;
  });
}

/** Pas de test VMA (6 min à fond) dans les jours qui précèdent une course : la course compte plus que la mesure. */
export const JOURS_SANS_TEST_AVANT_COURSE = 10;
/** Après une course déclarée dont aucune récupération n'est calculée (17/12/2026, relecture @HeadCoach). */
export const JOURS_SANS_TEST_APRES_COURSE = 3;

/**
 * LE TEST VMA ATTEND-IL UNE COURSE ? (17/12/2026) — le coach pouvait poser « 6 min À FOND » deux jours avant
 * une course à un coureur qui n'a jamais fait de test : aucune règle ne regardait la date de la course. À
 * éviter : une course (objectif ou calendrier, A, B ou C ; `lib/coach/prochaineCourse`, la source unique,
 * qui écarte déjà les courses passées) dans les `JOURS_SANS_TEST_AVANT_COURSE` jours, jour de course compris,
 * et toute la récupération d'après-course (`lib/coach/apresCourse`, dès le lendemain) : la règle de
 * récupération existante, sans autre seuil. `aujourdhui` est FOURNI (jour du coureur), jamais lu de l'horloge.
 */
export function testVmaAttendLaCourse(
  ctx: { prochaineCourse?: { date: string } | null; derniereCoursePassee?: { date: string } | null; recuperation?: unknown } | null | undefined,
  aujourdhui: string,
): boolean {
  if (ctx?.recuperation) return true;
  // ⚠️ LE LENDEMAIN D'UNE COURSE DÉCLARÉE, MÊME SANS RÉCUPÉRATION CALCULÉE (relecture @HeadCoach, 17/12/2026) :
  // `apresCourse` exige une distance connue et une sortie enregistrée (règle de CHARGE). Un verrou d'effort
  // maximal ne demande pas la preuve que la course a été courue : les JOURS_SANS_TEST_APRES_COURSE jours
  // qui suivent restent écartés (avis @HeadCoach : un marathon couru sans montre, test à fond dès J+2 = non).
  const passee = ctx?.derniereCoursePassee?.date;
  if (passee) {
    const ecart = ecartJours(aujourdhui, String(passee).slice(0, 10));
    if (ecart != null && ecart >= 1 && ecart <= JOURS_SANS_TEST_APRES_COURSE) return true;
  }
  const date = ctx?.prochaineCourse?.date;
  if (!date) return false;
  const jours = ecartJours(String(date).slice(0, 10), aujourdhui);
  // Une course passée (jours < 0) ne compte pas : sa récupération, elle, est lue au-dessus.
  return jours != null && jours >= 0 && jours <= JOURS_SANS_TEST_AVANT_COURSE;
}

/**
 * LA FENÊTRE OÙ LE TEST SE POSERAIT : le jour du coureur ET le lendemain (`prescrireTestVma` le reporte à demain
 * quand une séance est déjà enregistrée aujourd'hui). UNE seule fonction pour le verrou du coach (autoCoach), son
 * état (bandeau, Profil, tuile) et le motif du plan (coachContext) : à J-11, le plan disait « refais un test »
 * pendant que le Profil disait « après ta course » (double relecture du 17/12/2026).
 * `jourTest` : le jour où il se poserait vraiment, quand le coach le sait (`placeDuTest`, 24/12/2026) : il peut être après demain.
 */
export function testVmaAttendLaCourseAutour(ctx: Parameters<typeof testVmaAttendLaCourse>[0], aujourdhui: string, jourTest?: string | null): boolean {
  const d = new Date(`${String(aujourdhui).slice(0, 10)}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  const demain = Number.isFinite(d.getTime()) ? d.toISOString().slice(0, 10) : aujourdhui;
  return testVmaAttendLaCourse(ctx, aujourdhui) || testVmaAttendLaCourse(ctx, demain) || (jourTest != null && testVmaAttendLaCourse(ctx, jourTest));
}

/**
 * UNE SÉANCE DE QUALITÉ EST-ELLE À NE PAS SUGGÉRER ? — la fiche VFC disait « c'est le bon jour pour la
 * séance de qualité » sans regarder le cadre de santé (audit santé du 30/11/2026, I3) : elle poussait à
 * l'intensité le coureur à qui le plan l'interdit. À éviter : tout ce qui écarte le test VMA (avis d'un
 * médecin attendu — douleur dans la poitrine comprise —, antécédent sans effort maximal, marche-course,
 * reprise, lecture en panne) ET un plan du coach sans aucune qualité cette semaine (`qBudget` 0 : douleur
 * active, consignes du kiné, récupération d'après-course…), comme la phrase du jour du tableau de bord
 * (`phraseDuJour`). Dans le doute, on ne pousse pas l'intensité.
 */
export function qualiteAEviterDe(aptitude: Lecture, etatCoach: Lecture, profil?: Lecture, douleur?: LectureDouleur, consignes?: Lecture, options: { jour?: string } = {}): boolean {
  // ⚠️ PAS LES JOURS QUI SUIVENT LA FIN DES CONSIGNES DU KINÉ (@HeadCoach, 24/12/2026) : ils ne retiennent que le test. Le plan a
  // repris ses séances dures ; les compter ici ferait dire le contraire aux fiches.
  if (testVmaAEviterDe(aptitude, etatCoach, profil, douleur, consignes, { ...options, apresKine: false })) return true;
  return (etatCoach.data as { data?: { qBudget?: unknown } } | null)?.data?.qBudget === 0;
}

/** La dernière ligne des consignes du kinésithérapeute, telle que la lit le coach (`buildAthleteContext`). */
export async function lireConsignesKine(sb: Lecteur, userId: string): Promise<Lecture> {
  return sb.from("notifications").select("data").eq("user_id", userId).eq("type", TYPE_CONSIGNES).order("created_at", { ascending: false }).limit(1);
}

/**
 * LE CADRE DE SANTÉ DU MOMENT ÉCARTE-T-IL TOUT EFFORT DUR ? — UNE règle pour la carte VMA du tableau de bord et les
 * fiches d'indicateurs (23/12/2026) : avis médical attendu, douleur active, marche-course, reprise après un arrêt,
 * consignes du kiné « sans intensité » ou à durée bornée (comme `cadreDeSante`), ou une lecture en panne.
 * L'antécédent seul (avis médical déjà donné) n'y est PAS : il a ses propres règles (l'effort maximal interdit seul garde la sortie longue).
 * ⚠️ État du coach ABSENT sans erreur : ce n'est pas un cadre de santé. Un inscrit en bonne santé sans test VMA n'en a pas
 * encore (premier passage du coach pas fait) : le compter lui retirait tous ses conseils (double relecture, 23/12/2026).
 */
export function effortDurExcluPour(aptitude: Lecture, etatCoach: Lecture, douleur: LectureDouleur, consignes: Lecture, aujourdhui: string, profil: Lecture): boolean {
  // L'avis attendu se lit AUSSI au profil (hypertension, antécédent cardiaque ; `avisAttenduAvecProfil`) : sans lui, un coureur
  // sans avis médical lisait « séance de VMA » dans ses fiches. Profil illisible : attendu, dans le doute.
  if (avisMedicalEnAttenteDe(aptitude, profil)) return true;
  if (kineSansEffortDur(consignes, aujourdhui)) return true;
  if (etatCoach.error) return true;
  // ⚠️ LE NOMBRE DE SORTIES ATTEINT NON PLUS (relecture du 23/12/2026) : il retient le JOUR du test, comme une course proche.
  // Compté ici, il retirait aux fiches leurs conseils de qualité alors que le plan garde les siens.
  const etat = { ...((etatCoach.data as { data?: object | null } | null)?.data ?? {}), sortiesKineAtteintes: false };
  return effortDurExcluDe(modeRemesureDe(aptitude, { data: { data: etat } }, undefined, douleur));
}

/** Les kilomètres déclarés se lisent À PART : sur une base sans cette colonne récente, la lecture commune échouait et tous passaient pour « illisibles ». */
async function lireProfilSante(sb: Lecteur, userId: string): Promise<Lecture> {
  const [sante, km] = await Promise.all([
    sb.from("profiles").select("health_conditions").eq("id", userId).maybeSingle(),
    sb.from("profiles").select("km_semaine_declare").eq("id", userId).maybeSingle(),
  ]) as [Lecture, Lecture];
  if (sante.error || !sante.data) return sante;
  // Colonne absente : rien n'est déclaré. Toute autre panne reste une lecture illisible, donc la prudence.
  if (km.error) return (km.error as { code?: string }).code === "42703" ? sante : km;
  return { ...sante, data: { ...(sante.data as object), ...(km.data as object | null) } };
}

/** Les cinq lectures des deux règles : aptitude (dernière ligne), état du coach, antécédents, douleurs actives, consignes du kiné. */
export async function lecturesSante(sb: Lecteur, userId: string): Promise<[Lecture, Lecture, Lecture, LectureDouleur, Lecture]> {
  return Promise.all([
    sb.from("notifications").select("data").eq("user_id", userId).eq("type", TYPE_APTITUDE).order("created_at", { ascending: false }).limit(1),
    sb.from("notifications").select("data").eq("user_id", userId).eq("type", "auto_coach_state").maybeSingle(),
    lireProfilSante(sb, userId),
    lireDouleurActive(sb as never, userId).catch((e: unknown) => ({ active: true, error: e })),
    lireConsignesKine(sb, userId),
  ]) as Promise<[Lecture, Lecture, Lecture, LectureDouleur, Lecture]>;
}

/** Le test du départ attend-il un jour plus reposé ? Fatigue (`fatigueDuTest`), ou test posé un jour encore à venir pour le
 *  coureur (`testPoseLe`), écrits par le coach. La saisie, elle, reste ouverte. */
export const testAttendLeReposDe = (etatCoach: Lecture, jour: string): boolean => {
  const d = (etatCoach.data as { data?: { testFatigue?: { actif?: unknown } | null; testPoseLe?: unknown } | null } | null)?.data;
  return d?.testFatigue?.actif === true || (typeof d?.testPoseLe === "string" && d.testPoseLe > jour);
};

/** La même règle, lectures comprises. */
export async function testVmaAEviter(sb: Lecteur, userId: string, jour?: string): Promise<boolean> {
  return testVmaAEviterDe(...await lecturesSante(sb, userId), { jour });
}
