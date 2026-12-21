/**
 * REFAIRE UN TEST VMA À LA DEMANDE (20/12/2026, demande de Cyprien : « une personne aimerait faire un test VMA
 * tous les ans pour savoir son niveau »).
 *
 * Avant, le test 6 minutes n'existait qu'au tout début : le coach ne le prescrivait que sans VMA mesurée, et sa
 * saisie disparaissait dès le premier test enregistré. Un coureur déjà mesuré n'avait aucun moyen de le refaire.
 *
 * Le coureur DEMANDE le test (Profil) : une ligne `notifications` de type {@link TYPE_TEST_VMA_DEMANDE}, une par
 * compte, qui n'apparaît pas dans la cloche (liste fermée `TYPES_NOTIFIES`). Le coach ne vide PAS son plan : le
 * test prend la place de la séance VMA de la semaine qu'il vient de bâtir ({@link placerTestVma}), avec les mêmes
 * interdits que le test du départ (avis médical, antécédent, marche-course, reprise, douleur, course proche),
 * relus à chaque passage. La demande s'éteint quand un test est enregistré depuis, ou après
 * {@link DUREE_DEMANDE_JOURS} jours.
 */
import type { PlanDay } from "@/lib/ai/autoPlan";
import { JOURS_SANS_TEST_APRES_COURSE, testVmaAttendLaCourse } from "@/lib/health/testVmaAEviter";

export const TYPE_TEST_VMA_DEMANDE = "test_vma_demande";
/** Au-delà, une demande jamais suivie d'un test s'éteint : le coach ne pose plus un effort maximal oublié. */
export const DUREE_DEMANDE_JOURS = 21;

const JOUR = /^\d{4}-\d{2}-\d{2}$/;
const ecart = (a: string, b: string) => Math.round((Date.parse(`${a}T12:00:00Z`) - Date.parse(`${b}T12:00:00Z`)) / 86_400_000);

/** Le jour de la demande, `null` sans demande lisible. */
export function jourDeLaDemande(ligne: { data?: unknown } | null | undefined): string | null {
  const d = String((ligne?.data as { demandeLe?: unknown } | null)?.demandeLe ?? "").slice(0, 10);
  return JOUR.test(d) ? d : null;
}

/**
 * La demande est-elle encore à servir ? Non si un test a été enregistré le jour de la demande ou après
 * (`dernierTestLe`, `performance_baselines.tested_at`), ni après {@link DUREE_DEMANDE_JOURS} jours.
 */
export function demandeEnCours(demandeLe: string | null, dernierTestLe: string | null, aujourdhui: string): boolean {
  if (!demandeLe) return false;
  const teste = String(dernierTestLe ?? "").slice(0, 10);
  if (JOUR.test(teste) && teste >= demandeLe) return false;
  const age = ecart(aujourdhui, demandeLe);
  // -1 toléré : la demande est datée au fuseau du navigateur, le coach au sien (un coureur loin de Paris, autour de minuit).
  return Number.isFinite(age) && age >= -1 && age <= DUREE_DEMANDE_JOURS;
}

export type TexteTest = { title: string; detail: string; why: string; tags: string[] };

/**
 * Le test PREND LA PLACE DE LA SÉANCE VMA DE LA SEMAINE (avis @HeadCoach, 20/12/2026) : c'est un effort de VMA. Il
 * se compte ainsi dans le budget de qualité, et le moteur l'a déjà espacé des autres séances dures (fréquence,
 * affûtage, veille de sortie longue). La première version remplaçait un footing : le test s'AJOUTAIT à la qualité,
 * et une semaine à trois sorties n'avait plus aucun footing facile. Pas de séance VMA cette semaine (budget à zéro,
 * affûtage, semaine allégée…) : pas de test, la demande attend.
 * Jamais un jour doublé, ni un jour déjà couru (`from`), ni près d'une course (`testVmaAttendLaCourse`, jour par jour),
 * ni le jour qui suit une course de la semaine. Le jour où il est déjà posé est gardé s'il porte encore la séance VMA.
 */
export function placerTestVma(
  semaine: readonly PlanDay[], from: string,
  course: Parameters<typeof testVmaAttendLaCourse>[0],
  textes: { fr: TexteTest } & Partial<Record<"en" | "de" | "es" | "pt", TexteTest>>,
  /** Le jour où le test est DÉJÀ posé (plan publié) : gardé s'il convient encore, sinon le test suivrait la séance VMA. */
  dejaPoseLe: string | null = null,
): { semaine: PlanDay[]; date: string | null } {
  const du = (date: string) => semaine.filter((d) => d.date === date);
  const avant = (date: string, n: number) => { const d = new Date(`${date}T12:00:00Z`); d.setUTCDate(d.getUTCDate() - n); return d.toISOString().slice(0, 10); };
  const convient = (date: string) => {
    const jour = du(date);
    if (date < from || jour.length !== 1 || jour[0].moment || jour[0].type !== "VMA") return false;
    // Une course DE LA SEMAINE (pas encore courue : `derniereCoursePassee` ne la voit pas) dans les
    // JOURS_SANS_TEST_APRES_COURSE jours qui précèdent : le moteur y pose sa VMA à J+2 ou J+3 (relecture du 20/12/2026).
    for (let n = 1; n <= JOURS_SANS_TEST_APRES_COURSE; n++) if (du(avant(date, n)).some((d) => d.type === "Course")) return false;
    return !testVmaAttendLaCourse(course, date);
  };
  const dates = [...new Set(semaine.map((d) => d.date))].sort();
  const date = dejaPoseLe && convient(dejaPoseLe) ? dejaPoseLe : dates.find(convient);
  if (!date) return { semaine: [...semaine], date: null };
  const remplace = du(date)[0];
  const { fr, ...autres } = textes;
  const test: PlanDay = {
    date, type: "Test", title: fr.title, detail: fr.detail, why: fr.why, tags: [...fr.tags], confirmed: remplace.confirmed,
    i18n: Object.fromEntries(Object.entries(autres).map(([l, t]) => [l, { title: t!.title, detail: t!.detail, why: t!.why, tags: [...t!.tags] }])),
  };
  return { semaine: semaine.map((d) => (d.date === date ? test : d)), date };
}

/**
 * Le test refait, dans les cinq langues (le français est canonique : la montre et l'analyse le lisent). Le tag
 * « Qualité » le fait compter comme une séance dure les jours suivants (`estQualitePrescrite`, `qualiteRecente`).
 * Échauffement terminé par des accélérations, et consigne d'arrêt (avis @HeadCoach, 20/12/2026).
 */
export const TEST_VMA_REFAIT: { fr: TexteTest } & Record<"en" | "de" | "es" | "pt", TexteTest> = {
  fr: {
    title: "Test VMA (6 min)",
    detail: "Échauffe-toi 15 min en footing facile, termine par 3 accélérations progressives. Puis cours 6 min À FOND (l'allure la plus rapide que tu tiens), sur du plat : une piste est idéale. Retour au calme 10 min. Arrête-toi si une douleur apparaît, en cas de malaise ou de douleur dans la poitrine, et consulte un médecin. Relève la distance des 6 min et saisis-la dans ton Profil : elle met ta VMA à jour.",
    why: "Tu as demandé à refaire ton test VMA. Il prend la place de ta séance VMA de la semaine : c'est le même effort.",
    tags: ["Test", "VMA", "Qualité"],
  },
  en: {
    title: "vVO2max test (6 min)",
    detail: "Warm up 15 min easy, finish with 3 progressive strides. Then run 6 min ALL OUT (the fastest pace you can hold), on flat ground: a track is ideal. Cool down 10 min. Stop if pain appears, if you feel unwell or have chest pain, and see a doctor. Note the distance of the 6 min and enter it in your Profile: it updates your vVO2max.",
    why: "You asked to redo your vVO2max test. It takes the place of this week's VO2max session: it's the same effort.",
    tags: ["Test", "vVO2max", "Quality"],
  },
  de: {
    title: "VMA-Test (6 Min)",
    detail: "15 Min locker einlaufen, zum Schluss 3 Steigerungsläufe. Dann 6 Min VOLL (schnellstes haltbares Tempo), flach: eine Bahn ist ideal. 10 Min auslaufen. Hör auf, wenn Schmerzen auftreten, bei Unwohlsein oder Brustschmerzen, und geh zum Arzt. Notiere die Distanz der 6 Min und trag sie in deinem Profil ein: Sie aktualisiert deine VMA.",
    why: "Du wolltest deinen VMA-Test wiederholen. Er ersetzt die VMA-Einheit dieser Woche: Es ist dieselbe Belastung.",
    tags: ["Test", "VMA", "Qualität"],
  },
  es: {
    title: "Test de VMA (6 min)",
    detail: "Calienta 15 min suave y termina con 3 aceleraciones progresivas. Luego corre 6 min A TOPE (el ritmo más rápido que aguantes), en llano: una pista es ideal. Vuelta a la calma 10 min. Para si aparece dolor, si te encuentras mal o tienes dolor en el pecho, y consulta a un médico. Anota la distancia de los 6 min e introdúcela en tu Perfil: actualiza tu VMA.",
    why: "Pediste repetir tu test de VMA. Sustituye a la sesión de VMA de la semana: es el mismo esfuerzo.",
    tags: ["Test", "VMA", "Calidad"],
  },
  pt: {
    title: "Teste de VMA (6 min)",
    detail: "Aquece 15 min leve e termina com 3 acelerações progressivas. Depois corre 6 min NO MÁXIMO (o ritmo mais rápido que aguentas), em plano: uma pista é ideal. Volta à calma 10 min. Para se surgir dor, se te sentires mal ou com dor no peito, e consulta um médico. Regista a distância dos 6 min e introdu-la no teu Perfil: atualiza a tua VMA.",
    why: "Pediste para repetir o teu teste de VMA. Substitui a sessão de VMA da semana: é o mesmo esforço.",
    tags: ["Test", "VMA", "Qualidade"],
  },
};

/** La description envoyée à la montre : une séance libre, sans allure cible (c'est un effort maximal). */
export const TEST_VMA_MONTRE = "Échauffement 15 min très facile (Z1), puis 3 accélérations progressives.\n6 min À FOND — allure la plus rapide tenable, terrain plat.\nRetour au calme 10 min.\nArrête-toi en cas de douleur, de malaise ou de douleur dans la poitrine.\nRelève la distance des 6 min dans Pacevo : elle fixe ta VMA.";
