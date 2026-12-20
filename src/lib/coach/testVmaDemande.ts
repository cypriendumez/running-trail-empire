/**
 * REFAIRE UN TEST VMA À LA DEMANDE (20/12/2026, demande de Cyprien : « une personne aimerait faire un test VMA
 * tous les ans pour savoir son niveau »).
 *
 * Avant, le test 6 minutes n'existait qu'au tout début : le coach ne le prescrivait que sans VMA mesurée, et sa
 * saisie disparaissait dès le premier test enregistré. Un coureur déjà mesuré n'avait aucun moyen de le refaire.
 *
 * Le coureur DEMANDE le test (Profil) : une ligne `notifications` de type {@link TYPE_TEST_VMA_DEMANDE}, une par
 * compte, qui n'apparaît pas dans la cloche (liste fermée `TYPES_NOTIFIES`). Le coach ne vide PAS son plan : il
 * place le test sur UN jour calme de la semaine qu'il vient de bâtir ({@link placerTestVma}), avec les mêmes
 * interdits que le test du départ (avis médical, antécédent, marche-course, reprise, douleur, course proche),
 * relus à chaque passage. La demande s'éteint quand un test est enregistré depuis, ou après
 * {@link DUREE_DEMANDE_JOURS} jours.
 */
import type { PlanDay } from "@/lib/ai/autoPlan";
import { testVmaAttendLaCourse } from "@/lib/health/testVmaAEviter";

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
  return Number.isFinite(age) && age >= 0 && age <= DUREE_DEMANDE_JOURS;
}

/** Les séances qui ne se mettent ni la veille ni le lendemain d'un effort maximal. */
const DURES = new Set(["VMA", "Seuil", "Spécifique", "Sortie longue", "Test"]);
/** Les seules séances que le test remplace : un footing. Jamais un repos (le coureur a dit qu'il ne court pas). */
const REMPLACABLES = new Set(["Endurance", "Récup"]);

export type TexteTest = { title: string; detail: string; why: string; tags: string[] };

/**
 * Place le test sur le PREMIER jour calme de la semaine : un footing seul ce jour-là (pas de jour doublé), sans
 * séance dure la veille ni le lendemain, ni course autour (`testVmaAttendLaCourse`, jour par jour). Jamais le
 * premier jour de la semaine (la veille n'y est pas connue) ni le dernier (le lendemain non plus), ni avant
 * `from` (jour déjà couru). Aucun jour ne convient : la semaine est rendue telle quelle, la demande attend.
 */
export function placerTestVma(
  semaine: readonly PlanDay[], from: string,
  course: Parameters<typeof testVmaAttendLaCourse>[0],
  textes: { fr: TexteTest } & Partial<Record<"en" | "de" | "es" | "pt", TexteTest>>,
  /**
   * Le jour où le test est DÉJÀ posé (plan publié). Le plan se rebâtit chaque jour en partant du jour même, qui
   * n'est jamais choisi : sans ce jour gardé, le test reculait d'un jour à chaque passage et n'arrivait jamais.
   * Il est gardé s'il convient encore ; sa veille, connue au moment où il a été posé, n'est relue que si elle
   * est dans la semaine.
   */
  dejaPoseLe: string | null = null,
): { semaine: PlanDay[]; date: string | null } {
  const dates = [...new Set(semaine.map((d) => d.date))].sort();
  const du = (date: string | undefined) => semaine.filter((d) => d.date === date);
  const convient = (i: number, garde: boolean) => {
    const date = dates[i];
    if (date < from || (!garde && (i === 0 || i === dates.length - 1))) return false;
    const jour = du(date);
    if (jour.length !== 1 || jour[0].moment || !REMPLACABLES.has(jour[0].type)) return false;
    if ([...du(dates[i - 1]), ...du(dates[i + 1])].some((d) => DURES.has(d.type))) return false;
    return !testVmaAttendLaCourse(course, date);
  };
  const garde = dejaPoseLe ? dates.indexOf(dejaPoseLe) : -1;
  const ordre = [...(garde >= 0 ? [garde] : []), ...dates.map((_, i) => i).filter((i) => i !== garde)];
  for (const i of ordre) {
    const date = dates[i];
    if (!convient(i, i === garde)) continue;
    const { fr, ...autres } = textes;
    const test: PlanDay = {
      date, type: "Test", title: fr.title, detail: fr.detail, why: fr.why, tags: [...fr.tags], confirmed: du(date)[0].confirmed,
      i18n: Object.fromEntries(Object.entries(autres).map(([l, t]) => [l, { title: t!.title, detail: t!.detail, why: t!.why, tags: [...t!.tags] }])),
    };
    return { semaine: semaine.map((d) => (d.date === date ? test : d)), date };
  }
  return { semaine: [...semaine], date: null };
}

/** Le test refait, dans les cinq langues (le français est canonique : la montre et l'analyse le lisent). */
export const TEST_VMA_REFAIT: { fr: TexteTest } & Record<"en" | "de" | "es" | "pt", TexteTest> = {
  fr: {
    title: "Test VMA (6 min)",
    detail: "Échauffe-toi 15 min en footing facile, puis cours 6 min À FOND (l'allure la plus rapide que tu tiens), sur du plat : une piste est idéale. Retour au calme 10 min. Relève la distance des 6 min et saisis-la dans ton Profil : elle met ta VMA à jour.",
    why: "Tu as demandé à refaire ton test VMA. Le coach l'a placé sur un jour calme, sans séance dure la veille ni le lendemain.",
    tags: ["Test", "VMA"],
  },
  en: {
    title: "vVO2max test (6 min)",
    detail: "Warm up 15 min easy, then run 6 min ALL OUT (the fastest pace you can hold), on flat ground: a track is ideal. Cool down 10 min. Note the distance of the 6 min and enter it in your Profile: it updates your vVO2max.",
    why: "You asked to redo your vVO2max test. The coach placed it on a calm day, with no hard session the day before or after.",
    tags: ["Test", "vVO2max"],
  },
  de: {
    title: "VMA-Test (6 Min)",
    detail: "15 Min locker einlaufen, dann 6 Min VOLL (schnellstes haltbares Tempo), flach: eine Bahn ist ideal. 10 Min auslaufen. Notiere die Distanz der 6 Min und trag sie in deinem Profil ein: Sie aktualisiert deine VMA.",
    why: "Du wolltest deinen VMA-Test wiederholen. Der Coach hat ihn auf einen ruhigen Tag gelegt, ohne harte Einheit am Vortag oder danach.",
    tags: ["Test", "VMA"],
  },
  es: {
    title: "Test de VMA (6 min)",
    detail: "Calienta 15 min suave, luego corre 6 min A TOPE (el ritmo más rápido que aguantes), en llano: una pista es ideal. Vuelta a la calma 10 min. Anota la distancia de los 6 min e introdúcela en tu Perfil: actualiza tu VMA.",
    why: "Pediste repetir tu test de VMA. El coach lo puso en un día tranquilo, sin sesión dura el día antes ni el día después.",
    tags: ["Test", "VMA"],
  },
  pt: {
    title: "Teste de VMA (6 min)",
    detail: "Aquece 15 min leve, depois corre 6 min NO MÁXIMO (o ritmo mais rápido que aguentas), em plano: uma pista é ideal. Volta à calma 10 min. Regista a distância dos 6 min e introdu-la no teu Perfil: atualiza a tua VMA.",
    why: "Pediste para repetir o teu teste de VMA. O coach colocou-o num dia calmo, sem sessão dura na véspera nem no dia seguinte.",
    tags: ["Test", "VMA"],
  },
};

/** La description envoyée à la montre : une séance libre, sans allure cible (c'est un effort maximal). */
export const TEST_VMA_MONTRE = "Échauffement 15 min très facile (Z1).\n6 min À FOND — allure la plus rapide tenable, terrain plat.\nRetour au calme 10 min.\nRelève la distance des 6 min dans Pacevo : elle fixe ta VMA.";
