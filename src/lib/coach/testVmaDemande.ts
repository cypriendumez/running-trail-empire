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
import { decaleJour } from "@/lib/streak/compute";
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

/** Le jour choisi par le coureur pour son test (facultatif), `null` sans choix lisible. */
export function jourVouluDe(ligne: { data?: unknown } | null | undefined): string | null {
  const d = String((ligne?.data as { jourVoulu?: unknown } | null)?.jourVoulu ?? "").slice(0, 10);
  return JOUR.test(d) ? d : null;
}

/** Un jour choisi recevable : du jour de la demande à la fin de sa durée de vie. */
export function jourVouluValide(jour: unknown, demandeLe: string): string | null {
  const d = String(jour ?? "").slice(0, 10);
  // Un vrai jour du calendrier : « 2026-02-31 » se lirait le 3 mars.
  const t = Date.parse(`${d}T12:00:00Z`);
  if (!JOUR.test(d) || !Number.isFinite(t) || new Date(t).toISOString().slice(0, 10) !== d) return null;
  const e = ecart(d, demandeLe);
  return Number.isFinite(e) && e >= 0 && e < DUREE_DEMANDE_JOURS ? d : null;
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
 * ni le jour qui suit une course de la semaine. Le jour où il est déjà posé est gardé s'il convient encore.
 *
 * LE JOUR CHOISI PAR LE COUREUR (`jourVoulu`, 21/12/2026) : le test y est posé, et ce jour ÉCHANGE sa place avec
 * la séance VMA de la semaine (le footing, la récup ou le repos de ce jour part au jour de la VMA). La charge de la
 * semaine ne change donc pas. Il faut un jour simple (Endurance, Récup ou Repos), sans séance dure la veille ni le
 * lendemain, et les mêmes règles de course. Le jour ne convient pas : le test suit la séance VMA, jamais AVANT le
 * jour choisi. Jour choisi au-delà de la semaine : pas de test cette semaine.
 *
 * UN TEST ANNONCÉ NE CÈDE PLUS SA PLACE AU SEUIL DU MATIN (28/12/2026). Chez un coureur à la limite de volume pour sa VMA (31 km par semaine, VMA 14), une seule
 * nuit faisait passer la séance dure de la semaine de VMA à seuil (facteur limitant, coachContext) : test annoncé la veille, seuil le
 * matin, 36 fois en simulation, même en suivant son plan. Au jour déjà posé, et si la semaine n'a plus de VMA, le test prend donc la
 * place du seuil ou de la séance spécifique de ce jour-là. Jamais une séance dure de plus, ni un jour dur de plus. Deux limites
 * (relectures du 29/12/2026) : pas à la place d'une séance « (allégée) » (4 h 30 de sommeil : le coach raccourcit le seuil, le test
 * mettait 6 min à fond) ; et le seuil parti à un autre jour, le test attend. Le jour annoncé peut donc encore bouger : s'il reste une
 * VMA plus loin dans la semaine, le test va sur elle.
 *
 * LE JOUR OÙ LE COACH ALLÈGE, PAS D'EFFORT À FOND (29/12/2026, accord de Cyprien). Après 4 h 30 de sommeil, la « Séance VMA (allégée) » du
 * matin devenait « 6 min à fond ». Le test se lit donc comme toute séance dure : ni aujourd'hui sous un feu orange, un feu rouge ou un
 * bilan du matin mauvais, quelle que soit la séance prévue (le jour choisi par le coureur porte souvent un footing), ni à la place d'une
 * VMA raccourcie, où qu'elle soit. La VMA raccourcie pour le SEUL jour d'aujourd'hui s'échange encore avec un test
 * prévu plus tard : elle devient le footing. Pas celle que toute la semaine raccourcit (étiquette « Allégée », autoPlan, étape 4).
 */
export function placerTestVma(
  semaine: readonly PlanDay[], from: string,
  course: Parameters<typeof testVmaAttendLaCourse>[0] & {
    /** Jours d'une qualité faite ou due (`qualiteRecente`) : la veille du test, quand elle est passée. */
    qualiteRecente?: { jours?: readonly string[] } | null;
    /** Jours depuis la dernière séance dure réellement courue (0 = aujourd'hui). */
    lastHardDaysAgo?: number | null;
    /** Le feu et le bilan d'AUJOURD'HUI, premier jour de la semaine bâtie (autoPlan, étape 7). */
    readiness?: { level: string } | null; bilanMatin?: { allege?: boolean } | null;
  },
  textes: { fr: TexteTest } & Partial<Record<"en" | "de" | "es" | "pt", TexteTest>>,
  /** Le jour où le test est DÉJÀ posé (plan publié) : gardé s'il convient encore. */
  dejaPoseLe: string | null = null,
  { jourVoulu = null, joursBloques = [], pasAvant = null, sansEchange = false, joursDurs }: { /** Jours durs COURUS, hier et aujourd'hui (`joursDurs`, autoCoach), sortie longue comprise : jamais de test le lendemain. */ joursDurs?: ReadonlySet<string>; /** Consignes du kiné finies depuis peu (`testPermisApresKine`) : jamais de test avant ce jour. */ pasAvant?: string | null; /** Le kiné a fixé un nombre de sorties : échanger deux jours pourrait le dépasser sur sept jours glissants. */ sansEchange?: boolean; jourVoulu?: string | null; /** Jours bloqués par le coureur : jamais de test. */ joursBloques?: readonly string[] } = {},
): { semaine: PlanDay[]; date: string | null } {
  const du = (date: string) => semaine.filter((d) => d.date === date);
  const decale = (date: string, n: number) => { const d = new Date(`${date}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
  const seul = (date: string) => { const jour = du(date); return date >= from && jour.length === 1 && !jour[0].moment ? jour[0] : null; };
  const pasDeCourse = (date: string) => {
    // Une course DE LA SEMAINE (pas encore courue : `derniereCoursePassee` ne la voit pas) dans les
    // JOURS_SANS_TEST_APRES_COURSE jours qui précèdent : le moteur y pose sa VMA à J+2 ou J+3 (relecture du 20/12/2026).
    for (let n = 1; n <= JOURS_SANS_TEST_APRES_COURSE; n++) if (du(decale(date, -n)).some((d) => d.type === "Course")) return false;
    return !testVmaAttendLaCourse(course, date);
  };
  const dates = [...new Set(semaine.map((d) => d.date))].sort();
  // Sur la séance VMA elle-même.
  // ⚠️ NI AU LENDEMAIN D'UNE SORTIE LONGUE COURUE (28/12/2026) : sortie longue le dimanche, lundi choisi, et « 6 min à fond » le lundi.
  // `qualiteRecente` et `lastHardDaysAgo` ne la voient pas (courue facile) ; le test du départ, lui, la lisait déjà.
  const lendemainDur = (date: string) => joursDurs?.has(decale(date, -1)) === true;
  // Un allègement ne se lit que dans le titre français, canonique (autoPlan, étapes 4 et 7).
  const raccourcie = (date: string) => / \(allégée\)$/.test(seul(date)?.title ?? "");
  const jourAllege = (date: string) => date === dates[0] && (["orange", "rouge"].includes(course?.readiness?.level ?? "") || !!course?.bilanMatin?.allege);
  const surLaVma = (date: string) => seul(date)?.type === "VMA" && !raccourcie(date) && !jourAllege(date) && pasDeCourse(date) && !lendemainDur(date);
  const dernier = dates[dates.length - 1] ?? "";
  // ⚠️ LA VEILLE HORS DE LA SEMAINE (relectures du 21/12/2026) : le jour choisi arrive au premier jour de la semaine
  // bâtie, sa veille est passée et n'y figure plus. Elle se lit dans l'historique : qualité faite ou due ce jour-là,
  // ou dernière séance dure courue (`lastHardDaysAgo`, compté depuis aujourd'hui).
  const veilleDure = (date: string) => {
    const veille = decale(date, -1);
    if (lendemainDur(date)) return true;
    if (veille >= (dates[0] ?? from) && du(veille).some((d) => DURES.has(d.type))) return true;
    // Dans la semaine mais déjà joué (jour 0 gelé : `from` est demain, aujourd'hui y figure en « Récup » alors qu'une
    // séance dure vient d'être courue, relecture du 21/12/2026) : l'historique aussi.
    if (veille >= from) return false;
    if (course?.qualiteRecente?.jours?.includes(veille)) return true;
    const ilYa = course?.lastHardDaysAgo;
    // Le premier jour de la semaine est aujourd'hui : veille = hier (1) ou aujourd'hui (0, jour gelé).
    return typeof ilYa === "number" && Number.isFinite(ilYa) && ilYa <= ecart(dates[0] ?? from, veille);
  };
  // Sur un jour simple, hors du jour de la séance VMA : rend le jour de la VMA échangée, ou null.
  // ⚠️ TOUJOURS UNE VMA CÉDÉE (avis @HeadCoach, 21/12/2026) : un test « gardé sur place » sans séance VMA à remplacer
  // s'ajoutait à la qualité choisie par le moteur (semaine allégée, seuil à la place…). Pas de VMA : pas de test,
  // la demande attend (sauf au jour déjà annoncé, `surLeSeuil`). Le test peut alors changer de jour, jamais s'ajouter à la charge.
  const ailleurs = (date: string): string | null => {
    if (sansEchange || joursBloques.includes(date) || jourAllege(date)) return null;
    if (!["Endurance", "Récup", "Repos"].includes(seul(date)?.type ?? "") || !pasDeCourse(date)) return null;
    // Le dernier jour de la semaine : son lendemain n'est pas encore bâti, on ne le voit pas.
    if (date === dernier) return null;
    // La séance VMA la plus proche (à égalité, la plus tôt) : celle que le moteur a prévue pour ce moment-là.
    const vma = dates.filter((d) => d !== date && seul(d)?.type === "VMA" && (!raccourcie(d) || (d === dates[0] && !seul(d)?.tags.includes("Allégée"))))
      .sort((a, b) => Math.abs(ecart(a, date)) - Math.abs(ecart(b, date)) || (a < b ? -1 : 1))[0] ?? null;
    // Pas de VMA : rend null plus bas.
    // Ni la veille ni le lendemain : une séance dure (la VMA déplacée ne compte plus, elle devient le jour simple).
    if (decale(date, -1) !== vma && veilleDure(date)) return null;
    if (decale(date, 1) !== vma && du(decale(date, 1)).some((d) => DURES.has(d.type))) return null;
    return vma;
  };
  // Le test annoncé, au jour où le moteur met maintenant un seuil et plus aucune VMA dans la semaine : il prend sa place.
  const surLeSeuil = (date: string) => ["Seuil", "Spécifique"].includes(seul(date)?.type ?? "") && !raccourcie(date) && !jourAllege(date)
    && !semaine.some((d) => d.type === "VMA" && d.date >= from) && !joursBloques.includes(date) && pasDeCourse(date)
    && !veilleDure(date) && !du(decale(date, 1)).some((d) => DURES.has(d.type));
  const essai = (date: string | null, dejaAnnonce = false): { date: string; vma: string | null } | null => {
    if (!date) return null;
    if (surLaVma(date) || (dejaAnnonce && surLeSeuil(date))) return { date, vma: null };
    const vma = ailleurs(date);
    return vma ? { date, vma } : null;
  };
  // Jamais avant le jour choisi (au-delà de la semaine : aucun jour, pas de test cette semaine).
  const permis = pasAvant && pasAvant > from ? pasAvant : from;
  const plancher = jourVoulu && jourVoulu > permis ? jourVoulu : permis;
  // Le jour choisi d'abord (le coureur peut l'avoir changé), puis le jour déjà posé, puis la séance VMA.
  const choix = (jourVoulu && jourVoulu >= permis ? essai(jourVoulu) : null)
    ?? essai(dejaPoseLe && dejaPoseLe >= plancher ? dejaPoseLe : null, true)
    ?? (() => { const d = dates.find((x) => x >= plancher && surLaVma(x)); return d ? { date: d, vma: null } : null; })();
  if (!choix) return { semaine: [...semaine], date: null };
  const { date, vma } = choix;
  const remplace = du(date)[0];
  const { fr, ...autres } = textes;
  const test: PlanDay = {
    date, type: "Test", title: fr.title, detail: fr.detail, why: fr.why, tags: [...fr.tags], confirmed: remplace.confirmed,
    i18n: Object.fromEntries(Object.entries(autres).map(([l, t]) => [l, { title: t!.title, detail: t!.detail, why: t!.why, tags: [...t!.tags] }])),
  };
  return {
    semaine: semaine.map((d) => (d.date === date ? test : vma && d.date === vma ? { ...remplace, date: vma, confirmed: d.confirmed } : d)),
    date,
  };
}

/** Une sortie longue faite SANS plan : au moins 90 min de course dans la journée, et 1,3 fois sa sortie habituelle (médiane des
 *  autres jours courus). Choix de Pacevo (24/12/2026), pas un chiffre d'étude. Le second seuil : qui court 1 h 30 tous les jours
 *  attendrait son test sans fin. Un nouveau venu qui n'a que cette sortie : la durée seule. Dès 2 h 30, toujours longue (@HeadCoach). */
export const LONGUE_SANS_PLAN = { minutes: 90, foisHabitude: 1.3, toujoursMin: 150 };
export function sortiesLonguesCourues(courses: readonly { date: unknown; duration_seconds?: number | null }[], depuis: string): string[] {
  const parJour = new Map<string, number>();
  for (const c of courses) { const d = String(c.date).slice(0, 10); parJour.set(d, (parJour.get(d) ?? 0) + (Number(c.duration_seconds) || 0) / 60); }
  return [...parJour].filter(([d, min]) => {
    if (d < depuis || min < LONGUE_SANS_PLAN.minutes) return false;
    const autres = [...parJour].filter(([x, m]) => x !== d && m > 0).map(([, m]) => m).sort((a, b) => a - b);
    return min >= LONGUE_SANS_PLAN.toujoursMin || !autres.length || min >= LONGUE_SANS_PLAN.foisHabitude * autres[Math.floor(autres.length / 2)];
  }).map(([d]) => d);
}

/**
 * UNE JOURNÉE LONGUE POUR LUI, HORS DE CE QUE LE PLAN AVAIT PRÉVU (28/12/2026). Choix de dosage de Pacevo, pas un chiffre d'étude.
 *  · Le plan avait posé un footing ou une récupération et il l'a suivi, à 20 % près : jamais une longue sortie. Comparés au seul historique, les
 *    gros footings PRÉVUS y passaient, et cinq coureurs sur quarante perdaient des séances dures en suivant leur plan (@HeadCoach).
 *    La DURÉE compte aussi : 16 km prévus à plat, courus en montagne en 2 h 45, ne sont plus le footing prévu (30 % de plus qu'à son allure habituelle).
 *  · Sinon, au moins 45 min et 1,3 fois sa journée habituelle des 28 jours d'avant ; et 90 min, ou les trois quarts de sa plus longue. Les 90 min
 *    comptent seules : une grande sortie dans le mois (4 h de trail) cachait 2 h 50 courues la veille d'une VMA.
 *  · Habitude : la médiane BASSE. À deux sorties par semaine (15 et 8 km), la haute était sa sortie longue elle-même.
 */
export const LONGUE_POUR_LUI = { minutes: 45, foisHabitude: 1.3, toujoursAssez: 90, partDeLaPlusLongue: 0.75, jours: 28, margeDuPrevu: 1.2, margeDeDuree: 1.3 };
type CourseCourue = { date: unknown; duration_seconds?: number | null; distance_km?: number | null };
type SeancePrevue = { date?: string; sessionType?: string; tags?: readonly unknown[] | null };
export function longuesPourLui(courses: readonly CourseCourue[], depuis: string, prevues: readonly SeancePrevue[] = []): string[] {
  const R = LONGUE_POUR_LUI, parJour = new Map<string, { min: number; km: number }>();
  for (const c of courses) {
    const d = String(c.date).slice(0, 10), t = parJour.get(d) ?? { min: 0, km: 0 };
    parJour.set(d, { min: t.min + (Number(c.duration_seconds) || 0) / 60, km: t.km + (Number(c.distance_km) || 0) });
  }
  const suitLePlan = (d: string, couru: { min: number; km: number }) => {
    const duJour = prevues.filter((p) => String(p.date).slice(0, 10) === d && !/^(repos|renfo)/i.test(String(p.sessionType ?? "")));
    if (!duJour.length || !duJour.every((p) => /^(endurance|récup)/i.test(String(p.sessionType ?? "")))) return false;
    // La plus grande étiquette, jamais la somme : dans une journée doublée, celle du soir porte déjà la distance des deux sorties.
    const lu = (unite: "km" | "min") => Math.max(0, ...duJour.flatMap((p) => p.tags ?? [])
      .map((t) => Number((new RegExp(`^(\\d+(?:,\\d+)?) ${unite}$`).exec(String(t))?.[1] ?? "0").replace(",", "."))));
    const km = lu("km"), min = lu("min");
    const allures = [...parJour].filter(([x, c]) => x < d && x >= decaleJour(d, -R.jours) && c.min > 0 && c.km > 0).map(([, c]) => c.min / c.km).sort((a, b) => a - b);
    const allure = allures[allures.length >> 1] ?? Infinity; // aucune allure connue : la distance seule
    return km > 0 && couru.km > 0 ? couru.km <= R.margeDuPrevu * km && couru.min <= R.margeDeDuree * km * allure : min > 0 && couru.min <= R.margeDuPrevu * min;
  };
  return [...parJour].filter(([d, couru]) => {
    const { min } = couru;
    if (d < depuis || min < R.minutes || suitLePlan(d, couru)) return false;
    const avant = [...parJour].filter(([x, c]) => x < d && x >= decaleJour(d, -R.jours) && c.min > 0).map(([, c]) => c.min).sort((a, b) => a - b);
    // Aucune sortie dans le mois : rien à comparer, la durée seule.
    if (!avant.length) return min >= R.toujoursAssez;
    return min >= R.foisHabitude * avant[(avant.length - 1) >> 1] && (min >= R.toujoursAssez || min >= R.partDeLaPlusLongue * avant[avant.length - 1]);
  }).map(([d]) => d);
}

/** Les séances dures : jamais la veille ni le lendemain d'un test posé au jour choisi. */
/** Aussi lue pour le test du départ (`prescrireTestVma`) : jamais de test au lendemain de l'une d'elles. */
export const DURES = new Set(["VMA", "Seuil", "Spécifique", "Sortie longue", "Course", "Test"]);

/**
 * Le test refait, dans les cinq langues (le français est canonique : la montre et l'analyse le lisent). Le tag
 * « Qualité » le fait compter comme une séance dure les jours suivants (`estQualitePrescrite`, `qualiteRecente`).
 * Échauffement terminé par des accélérations, et consigne d'arrêt (avis @HeadCoach, 20/12/2026).
 */
export const TEST_VMA_REFAIT: { fr: TexteTest } & Record<"en" | "de" | "es" | "pt", TexteTest> = {
  fr: {
    title: "Test VMA (6 min)",
    detail: "Échauffe-toi 15 min en footing facile, termine par 3 accélérations progressives. Puis cours 6 min À FOND (l'allure la plus rapide que tu tiens), sur du plat : une piste est idéale. Retour au calme 10 min. Arrête-toi si une douleur apparaît, en cas de malaise ou de douleur dans la poitrine, et consulte un médecin. Relève la distance des 6 min et saisis-la dans ton Profil : elle met ta VMA à jour.",
    why: "Tu as demandé à refaire ton test VMA. Il prend la place d'une séance dure de ta semaine : tu n'en fais pas une de plus.",
    tags: ["Test", "VMA", "Qualité"],
  },
  en: {
    title: "vVO2max test (6 min)",
    detail: "Warm up 15 min easy, finish with 3 progressive strides. Then run 6 min ALL OUT (the fastest pace you can hold), on flat ground: a track is ideal. Cool down 10 min. Stop if pain appears, if you feel unwell or have chest pain, and see a doctor. Note the distance of the 6 min and enter it in your Profile: it updates your vVO2max.",
    why: "You asked to redo your vVO2max test. It takes the place of one of this week's hard sessions: it isn't an extra one.",
    tags: ["Test", "vVO2max", "Quality"],
  },
  de: {
    title: "VMA-Test (6 Min)",
    detail: "15 Min locker einlaufen, zum Schluss 3 Steigerungsläufe. Dann 6 Min VOLL (schnellstes haltbares Tempo), flach: eine Bahn ist ideal. 10 Min auslaufen. Hör auf, wenn Schmerzen auftreten, bei Unwohlsein oder Brustschmerzen, und geh zum Arzt. Notiere die Distanz der 6 Min und trag sie in deinem Profil ein: Sie aktualisiert deine VMA.",
    why: "Du wolltest deinen VMA-Test wiederholen. Er ersetzt eine harte Einheit dieser Woche: Es kommt keine dazu.",
    tags: ["Test", "VMA", "Qualität"],
  },
  es: {
    title: "Test de VMA (6 min)",
    detail: "Calienta 15 min suave y termina con 3 aceleraciones progresivas. Luego corre 6 min A TOPE (el ritmo más rápido que aguantes), en llano: una pista es ideal. Vuelta a la calma 10 min. Para si aparece dolor, si te encuentras mal o tienes dolor en el pecho, y consulta a un médico. Anota la distancia de los 6 min e introdúcela en tu Perfil: actualiza tu VMA.",
    why: "Pediste repetir tu test de VMA. Sustituye a una sesión dura de la semana: no se añade ninguna.",
    tags: ["Test", "VMA", "Calidad"],
  },
  pt: {
    title: "Teste de VMA (6 min)",
    detail: "Aquece 15 min leve e termina com 3 acelerações progressivas. Depois corre 6 min NO MÁXIMO (o ritmo mais rápido que aguentas), em plano: uma pista é ideal. Volta à calma 10 min. Para se surgir dor, se te sentires mal ou com dor no peito, e consulta um médico. Regista a distância dos 6 min e introdu-la no teu Perfil: atualiza a tua VMA.",
    why: "Pediste para repetir o teu teste de VMA. Substitui uma sessão dura da semana: não acrescenta nenhuma.",
    tags: ["Test", "VMA", "Qualidade"],
  },
};

/** La description envoyée à la montre : une séance libre, sans allure cible (c'est un effort maximal). */
export const TEST_VMA_MONTRE = "Échauffement 15 min très facile (Z1), puis 3 accélérations progressives.\n6 min À FOND — allure la plus rapide tenable, terrain plat.\nRetour au calme 10 min.\nArrête-toi en cas de douleur, de malaise ou de douleur dans la poitrine.\nRelève la distance des 6 min dans Pacevo : elle fixe ta VMA.";

/** Jamais de test avant ce jour : la date rendue par le kiné, et le troisième jour après une sortie longue déclarée (longueAvancee). */
export function testVmaPasAvant(desLe: string | null | undefined, longueAvancee: number | undefined, today: string): string | null {
  return [desLe, longueAvancee == null ? null : decaleJour(today, 3 - longueAvancee)].filter((d): d is string => !!d).sort().pop() ?? null;
}
