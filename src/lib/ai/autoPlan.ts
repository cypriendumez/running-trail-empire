// ─────────────────────────────────────────────────────────────────────────────
//  PLAN AUTONOME SUR 7 JOURS — le moteur qui remplace le coach humain.
//
//  Volontairement DÉTERMINISTE (aucun appel LLM) : ce code tourne dans un cron,
//  pour tous les athlètes, tous les jours. Un plan toujours correct et instantané
//  vaut mieux qu'un plan plus joliment rédigé qui échoue une nuit sur trois et
//  laisse un client sans séance. L'IA générative reste sur la page coach, pour
//  l'analyse approfondie d'une séance à la demande.
//
//  L'intelligence est dans buildAthleteContext : VMA, allures calculées, budget de
//  qualité (plafonné par le passif, la santé, la fraîcheur), volume cible, phase du
//  cycle, dernière séance dure, jours systématiquement ratés. Ce module POSE ces
//  séances dans la semaine sans violer les règles de récupération.
// ─────────────────────────────────────────────────────────────────────────────
import { aLaSensation, etiquettesALaSensation, QUALITE_WHY_SENSATION } from "@/lib/coach/sensation";
import type { AthleteContext, QualitySession } from "@/lib/ai/coachContext";
import { allegerApresLongue } from "@/lib/coach/allegerApresLongue";
import { ecartJours } from "@/lib/streak/compute";
import { coutQualiteKm, footingMinKm } from "@/lib/coach/coutSeance";
import { heatAdvice, windAdvice } from "@/lib/weather/meteo";
import { dureesMarcheCourse, MARCHE_ENCADRANTE_MIN } from "@/lib/coach/marcheCourse";
import { choisirJourQualite } from "@/lib/coach/meteoPlacement";
import { fenetreRespectee } from "@/lib/coach/qualiteRecente";
import { joursEtales, repartirFootings, varianteFooting } from "@/lib/coach/footings";
import { manqueDeVolume } from "@/lib/coach/ecartVolume";
import { PART_FOOTING_DE_LA_LONGUE } from "@/lib/running/volume";
import { joursSansIntensite } from "@/lib/coach/apresCourse";
import { axesRenforcement } from "@/lib/coach/renforcement";
import { scinderFacile, seanceMatinFacile } from "@/lib/coach/doubleSessions";
import { GARDES_T } from "@/lib/coach/gardesSemaineI18n";
import { footingPlafond } from "@/lib/coach/petitVolume";
import { PLAN_T } from "@/lib/ai/planI18n";
import type { VeloLong } from "@/lib/coach/longueVelo";
import { courseCEcarteeDe, type CourseCEcartee } from "@/lib/coach/courseCEcartee";
import { appliquerConsignes, appliquerAptitude, appliquerMalaise } from "@/lib/coach/consignesPlan";
import { appliquerGardes, kmEffort } from "@/lib/coach/gardesSemaine";
import { conseilLongue, noteObjectif } from "@/lib/coach/conseilsSeance";
import { BILAN_T } from "@/lib/health/bilanMatin";
import { nRaw, type I18nText } from "@/lib/i18n/multi";
import type { Lang } from "@/lib/i18n/translations";

/** Les quatre langues matérialisées À CÔTÉ du français canonique. */
const AUTRES_LANGUES: Lang[] = ["en", "de", "es", "pt"];

/** Ce qu'un athlète LIT. Le français, lui, reste dans les champs de premier niveau. */
export type PlanDayText = { title: string; detail: string; why: string; tags: string[] };

export type PlanDay = {
  date: string;          // AAAA-MM-JJ
  type: string;          // Repos | Récup | Endurance | Sortie longue | VMA | Seuil | Spécifique | Renfo | Vélo
  /**
   * ⚠️ CES QUATRE CHAMPS SONT EN FRANÇAIS, ET C'EST VOLONTAIRE.
   *
   * `lib/watch/intervals.ts` construit la séance Garmin en ANALYSANT cette prose :
   * « corps : » délimite le corps de séance, « récup » donne la durée de récupération,
   * « seuil »/« vma »/« côte » choisissent la zone d'allure, « repos » signifie « ne
   * rien pousser », et le motif « N×DISTANCE à ALLURE » produit les répétitions.
   * `type` et `tags` alimentent le même analyseur (`${type} ${tags.join(" ")}`).
   *
   * Les traduire ici casserait la poussée montre EN SILENCE : `buildWorkoutDescription`
   * renverrait null ou des étapes fausses, sans lever la moindre erreur. La version
   * lue par l'athlète vit dans `i18n`.
   */
  title: string;
  detail: string;
  why: string;
  tags: string[];
  /**
   * Le MÊME jour, rendu dans les autres langues — pour l'affichage seulement.
   * Le français n'y figure pas : il est déjà au-dessus, et le dupliquer offrirait
   * une seconde vérité qui finirait par diverger. Une langue absente retombe donc
   * naturellement sur le français, jamais sur du vide.
   */
  i18n?: Partial<Record<Lang, PlanDayText>>;
  /** Sortie longue à vélo : ce qu'elle remplace, relu les semaines suivantes (`lib/coach/longueVelo`). */
  veloLong?: VeloLong;
  /** false = jour prévisionnel, susceptible d'être réajusté par le cron des jours suivants. */
  confirmed: boolean;
  /** Créneau dans la journée, quand l'athlète double. Absent = séance unique, et tout
   *  se comporte alors exactement comme avant. La déduplication des écrans porte sur
   *  `date#moment` : sans ce champ, la seconde séance du jour disparaîtrait. */
  moment?: "matin" | "soir";
};

/** Nombre de jours confirmés (verrouillés) en tête de plan. Au-delà : prévisionnel. */
/**
 * Jours poussés vers la montre — et donc affichés comme CONFIRMÉS.
 *
 * Porté de 3 à 5. La synchronisation Garmin Connect → montre passe par le Bluetooth du
 * téléphone, sur le calendrier de Garmin : aucun serveur ne peut la déclencher (vérifié,
 * intervals.icu n'expose aucun endpoint de renvoi). La seule variable qu'on maîtrise est
 * l'AVANCE : plus une séance est posée tôt, plus la synchronisation naturelle a
 * d'occasions de l'attraper avant le départ. Avec cinq jours, une séance a été déposée
 * quatre nuits avant d'être courue — il faudrait rater quatre synchronisations
 * consécutives pour la manquer.
 *
 * Les jours lointains restent provisoires : ils sont recalculés et corrigés chaque matin.
 */
export const CONFIRMED_DAYS = 5;

const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const addDays = (d: Date, n: number) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };

/** Durée approximative d'une distance à une allure donnée (« 4'20 » → « 1h05 »). */
/** Minutes pour `km` à l'allure donnée, ou NaN si elle est illisible. */
function minutesPour(km: number, paceMinKm: string): number {
  const m = paceMinKm.match(/(\d+)['’:](\d{1,2})/);
  return m ? Math.round((km * (Number(m[1]) * 60 + Number(m[2]))) / 60) : NaN;
}
function durationFor(km: number, paceMinKm: string | null): string | null {
  const min = paceMinKm ? minutesPour(km, paceMinKm) : NaN;
  return Number.isFinite(min) ? dureeLisible(min) : null;
}
const dureeLisible = (min: number) => min >= 60 ? `${Math.floor(min / 60)}h${String(min % 60).padStart(2, "0")}` : `${min} min`;

/**
 * Allure inconnue : la durée de la sortie longue à vélo se compte à 7 min/km. Un choix de dosage, jamais affiché comme son
 * allure. « 1h30 » en dur en remplaçait une de 4 km chez un compte neuf (23/12/2026).
 */
const ALLURE_PRUDENTE = "7'00";

/** « ~12 km (environ 1h02) » — ou juste la distance si l'allure est inconnue. */
function kmAndTime(km: number, pace: string | null, lang: Lang): string {
  return PLAN_T[lang].kmEtTemps(nRaw(km, lang), durationFor(km, pace));
}

/**
 * Les kilomètres de la sortie longue POSÉE, lus sur son étiquette canonique (« 14 km »), ou `null` sans sortie longue.
 * Un chiffre affiché ailleurs (calendrier) se lit ici, jamais sur `ctx.volume.longRunKm` : le plan peut encore
 * l'arrêter plus court (garde du dernier footing, 21/12/2026 ; le calendrier annonçait 16 km pour une séance de 14).
 */
export function kmSortieLonguePosee(week: readonly PlanDay[]): number | null {
  const km = week.filter((d) => d.type === "Sortie longue")
    .map((d) => d.tags.map((t) => /^(\d+(?:[.,]\d+)?) km$/.exec(t)?.[1]).find(Boolean)).find(Boolean);
  return km ? Number(km.replace(",", ".")) : null;
}

/**
 * Pose 7 jours d'entraînement à partir du contexte de l'athlète.
 *
 * Ordre de placement (du plus contraint au plus souple) :
 *   1. les jours systématiquement ratés → repos d'office (inutile de s'obstiner) ;
 *   2. la sortie longue sur le week-end (c'est elle qui structure la semaine) ;
 *   3. le repos complet le lendemain de la sortie longue ;
 *   4. les séances de qualité, espacées d'au moins `hardGapHours` — y compris
 *      par rapport à la dernière séance dure DÉJÀ EFFECTUÉE ;
 *   5. le renforcement sur un jour facile, jamais la veille d'un jour dur ;
 *   6. tout le reste en endurance, dimensionnée sur le volume cible restant.
 *
 * Le jour J est ensuite écrasé par le verdict de fraîcheur : feu rouge = pas
 * d'intensité, quoi qu'il ait été planifié.
 */
export function buildWeekPlan(ctx: AthleteContext, today = new Date()): PlanDay[] {
  return planALaSensation(ctx, apresLongueDeclaree(ctx, buildWeekPlanBrut(ctx, today), today));
}

/**
 * « C'ÉTAIT MA SORTIE LONGUE » (28/12/2026) : le plan FINI, allégé (lib/coach/allegerApresLongue). Sans réponse, le plan tel quel.
 * Le coach le refait après ses ajustements. Les gardes, les consignes du kiné et le message d'une course C écartée repassent : un jour réécrit perdait leurs phrases.
 */
export function apresLongueDeclaree(ctx: AthleteContext, plan: PlanDay[], today: Date): PlanDay[] {
  const n = ctx.weekPlan.longueAvancee;
  if (n == null) return plan;
  const debut = new Date(today); debut.setHours(0, 0, 0, 0);
  const allege = allegerApresLongue(plan, { date: iso(addDays(debut, -n)), km: ctx.weekPlan.longueAvanceeKm ?? 0, allureFacile: ctx.allureCalcul ?? ctx.easyPace ?? null });
  return avecCourseCEcartee(ctx, consignesSurPlan(ctx, allege, today), today);
}

/**
 * JAMAIS DE SÉANCE DURE LE LENDEMAIN D'UNE LONGUE SORTIE COURUE, prévue ou non (28/12/2026). `longueHier` exige un kilomètre de plus que
 * toutes les sorties des sept derniers jours : 18 km le lundi après 18 le dimanche ne comptaient pas, et la VMA restait le mardi.
 * Le moteur ne bouge pas : le plan FINI, sa séance dure remplacée ce
 * jour-là. `joursLongs` : hier et aujourd'hui, longs POUR LUI (`longuesPourLui`). Rend le MÊME tableau quand rien ne change.
 */
export function lendemainDeLongue(ctx: AthleteContext, plan: PlanDay[], joursLongs: readonly string[]): PlanDay[] {
  const durs = joursLongs.filter((date) => plan.some((d) => ecartJours(date, d.date) === 1 && ["VMA", "Seuil", "Spécifique"].includes(d.type)));
  if (!durs.length) return plan;
  const allege = durs.reduce((p, date) => allegerApresLongue(p, { date, km: 0, allureFacile: ctx.allureCalcul ?? ctx.easyPace ?? null, lendemainSeul: true }), plan);
  return planALaSensation(ctx, avecCourseCEcartee(ctx, allege, new Date(`${plan[0].date}T12:00:00`)));
}

/**
 * À LA SENSATION (grossesse, 20/11/2026) : plus aucune zone de FC dans les textes, dans les cinq langues. Idempotente.
 * Le coach la refait après ses ajustements et sa seconde passe de consignes, qui réécrivent des jours (le footing du
 * kiné et la récupération d'« alléger » remettaient « piloté à la FRÉQUENCE CARDIAQUE » ; relecteur, 3e tour).
 */
export function planALaSensation(ctx: AthleteContext, plan: PlanDay[]): PlanDay[] {
  return ctx.pilotageSensation ? plan.map(jourALaSensation) : plan;
}

function jourALaSensation(d: PlanDay): PlanDay {
  // La note « sur terrain vallonné… fie-toi à la FC » tombe ; le « pourquoi » calé sur la VMA devient celui de la
  // sensation ; les étiquettes de zone aussi (relecteur, 3e tour).
  const s = (t: PlanDayText, l: Lang): PlanDayText => ({ ...t,
    title: aLaSensation(t.title, l),
    detail: aLaSensation(t.detail.split(PLAN_T[l].noteGAP).join(""), l),
    why: aLaSensation(t.why === PLAN_T[l].qualiteWhy ? QUALITE_WHY_SENSATION[l] : t.why.split(PLAN_T[l].qualiteWhy).join(QUALITE_WHY_SENSATION[l]), l),
    tags: etiquettesALaSensation(t.tags ?? [], l) });
  const fr = s({ title: d.title, detail: d.detail, why: d.why, tags: d.tags }, "fr");
  return {
    ...d, ...fr,
    i18n: d.i18n ? Object.fromEntries(Object.entries(d.i18n).map(([l, t]) => [l, t ? s(t as PlanDayText, l as Lang) : t])) as PlanDay["i18n"] : d.i18n,
  };
}

function buildWeekPlanBrut(ctx: AthleteContext, today: Date): PlanDay[] {
  // AVANT UN DÉPART : la semaine sans le départ jusqu'à la veille, puis celle des jours bloqués et du retour (`avantDepart`).
  const depart = ctx.avantDepart;
  if (depart) {
    const avant = buildWeekPlanBrut(depart.avant, today).filter((d) => d.date < depart.du);
    // Parti demain pour cinq jours, il rentre dans les sept jours. LE RETOUR EST UN SIMPLE FOOTING FACILE (24/12/2026) : posé avant même
    // le départ, il ne sait pas ce qui aura été couru d'ici là, et le plan du lendemain démentait la séance dure ou la sortie longue
    // annoncée. Sa distance est fixée ici et `construireSemaine` le pose tel quel (`retourKm`) : passé par le reste du moteur, il
    // devenait deux sorties chez qui double, ou du renforcement seul après une petite course inscrite.
    // La part de ce jour dans la semaine d'absence, nettement sous sa sortie longue ; au moins le plus petit footing ; et jamais
    // au-dessus des bornes de chaque sortie (saut de distance, reprise, kiné, 18 km).
    const { apres } = depart, { days } = apres.availability, normale = depart.avant.volume.longRunKm;
    const debut = new Date(today); debut.setHours(0, 0, 0, 0);
    const rentre = [0, 1, 2, 3, 4, 5, 6].map((i) => addDays(debut, i)).filter((d) => iso(d) >= depart.du).map((d) => d.getDay());
    const libres = days.filter((d) => rentre.includes(d));
    const part = Math.min(apres.volume.targetKm / Math.max(1, days.length), normale > 0 ? normale * PART_FOOTING_DE_LA_LONGUE : Infinity);
    const retourKm = Math.min(Math.max(footingMinKm(apres.allureCalcul ?? apres.easyPace), Math.round(part)),
      18, apres.volume.sortieMaxKm ?? Infinity, apres.weekPlan.footingMaxKm ?? Infinity, apres.consignes?.kmMax ?? Infinity);
    // `courir` : ses jours fixés écartaient le retour (une sortie par semaine chez le kiné).
    const retour = buildWeekPlanBrut({ ...apres, retourKm, availability: { ...apres.availability, days: libres, daysPerWeek: 1, courir: libres } }, today).filter((d) => d.date >= depart.du);
    // La limite de sorties du kiné compte sur sept jours : elle se contrôle sur le plan assemblé, pas sur chaque moitié.
    return avecCourseCEcartee(ctx, consignesSurPlan(ctx, [...avant, ...retour], today), today);
  }
  // LES CONSIGNES DU KINÉSITHÉRAPEUTE : un contrôle unique sur le plan FINI, quel que soit le
  // chemin qui a produit chaque séance (lib/coach/consignesPlan).
  // Puis le message d'une course C écartée, posé EN DERNIER : le feu rouge, le bilan du matin ou les
  // consignes réécrivent le « pourquoi » du jour 0, et l'effaçaient (relecture du 13/11/2026).
  return avecCourseCEcartee(ctx, consignesSurPlan(ctx, construireSemaine(ctx, today), today), today);
}

/**
 * La course C écartée de la semaine qui commence `today`, ou `null` — la règle de
 * `lib/coach/courseCEcartee` (décisions de Cyprien, 13/11/2026), lue sur le contexte du coach.
 */
export function courseCEcartee(ctx: AthleteContext, today: Date): CourseCEcartee | null {
  // Le résultat du coach fait foi : il a été calculé avec le jour 0 du COUREUR (son fuseau). Le calcul
  // ci-dessous ne sert qu'aux contextes bâtis sans `buildAthleteContext` (tests).
  if (ctx.courseCEcartee !== undefined) return ctx.courseCEcartee;
  const debut = new Date(today); debut.setHours(0, 0, 0, 0);
  return courseCEcarteeDe({
    courseSecondaire: ctx.courseSecondaire ?? null, daysToRace: ctx.daysToRace,
    distanceA: ctx.objective?.distanceKm ?? null, nomA: ctx.objective?.race ?? null,
    recuperation: ctx.recuperation ?? null, aujourdhui: iso(debut),
  });
}
/** Le message d'une course C écartée, dans la langue `l`, selon son motif. */
const messageCourseCEcartee = (c: CourseCEcartee, l: Lang) =>
  c.motif === "apres" ? PLAN_T[l].courseCEcarteeRecup(c.nom, c.courseA) : PLAN_T[l].courseCEcartee(c.nom);

/**
 * Pose au « pourquoi » du jour de la course C écartée (5 langues) le message qui le dit. À appeler EN
 * DERNIER sur le plan publié : `buildWeekPlan` le fait, et le coach le refait après ses ajustements
 * (« alléger », « décaler », « échanger ») et sa seconde passe de consignes, qui réécrivent ou
 * déplacent les jours (relecture du 13/11/2026). Idempotente : le message est d'abord retiré PARTOUT,
 * puis posé une seule fois, sur le bon jour — un « échanger » ne l'emporte pas ailleurs.
 */
export function avecCourseCEcartee(ctx: AthleteContext, plan: PlanDay[], today: Date): PlanDay[] {
  const c = courseCEcartee(ctx, today);
  if (!c) return plan;
  const nettoye = sansCourseCEcartee(ctx, plan, today);
  const debut = new Date(today); debut.setHours(0, 0, 0, 0);
  const date = iso(addDays(debut, c.idx));
  // L'entrée principale du jour (pas le footing du soir d'un jour doublé).
  const i = nettoye.findIndex((d) => d.date === date && d.moment !== "soir");
  if (i < 0) return nettoye;
  const jour = nettoye[i];
  // EN TÊTE du « pourquoi » (16/11/2026) : la relecture Premium (`composerPourquoi`) garde le DÉBUT et
  // coupe la fin pour loger son conseil, et l'écriture en base coupe à 700 caractères. Posé en fin, le
  // message disparaissait à l'enregistrement ; en tête, il passe les deux, et le coureur le lit d'abord.
  const enTete = (m: string, texte: string | undefined) => (texte ? `${m} ${texte}` : m);
  const i18n = Object.fromEntries(Object.entries(jour.i18n ?? {}).map(([l, t]) =>
    [l, t ? { ...t, why: enTete(messageCourseCEcartee(c, l as Lang), t.why) } : t])) as Partial<Record<Lang, PlanDayText>>;
  return nettoye.map((d, k) => (k === i ? { ...jour, why: enTete(messageCourseCEcartee(c, "fr"), jour.why), i18n } : d));
}

/** Le plan SANS le message de la course C écartée (5 langues) : la première étape d'`avecCourseCEcartee`. */
export function sansCourseCEcartee<T extends { why: string; i18n?: Partial<Record<Lang, { why: string }>> }>(ctx: AthleteContext, plan: readonly T[], today: Date): T[] {
  const c = courseCEcartee(ctx, today);
  if (!c) return [...plan];
  // Le message en tête (suivi d'une espace), seul, ou à l'ancienne place (en fin, précédé d'une espace).
  const sans = (texte: string | undefined, l: Lang) => {
    const m = messageCourseCEcartee(c, l);
    return (texte ?? "").split(`${m} `).join("").split(` ${m}`).join("").split(m).join("");
  };
  return plan.map((d) => ({
    ...d, why: sans(d.why, "fr"),
    i18n: Object.fromEntries(Object.entries(d.i18n ?? {}).map(([l, t]) => [l, t ? { ...t, why: sans(t.why, l as Lang) } : t])),
  }));
}

/**
 * Les consignes du kinésithérapeute appliquées à une semaine FINIE. Le coach l'appelle aussi
 * APRÈS les ajustements de l'athlète (autoCoach), qui réécrivent la semaine ensuite.
 */
export function consignesSurPlan(ctx: AthleteContext, plan: PlanDay[], today = new Date()): PlanDay[] {
  const aptitude = !!ctx.aptitude?.attente;
  const gardes = ctx.gardes;
  if (!ctx.consignes && !aptitude && !ctx.malaiseApresEffort && !gardes) return plan;
  const debut = new Date(today); debut.setHours(0, 0, 0, 0);
  const cs = ctx.courseSecondaire ?? null;
  const objectifIdx = ctx.daysToRace != null && ctx.daysToRace >= 0 && ctx.daysToRace <= 6 ? ctx.daysToRace : -1;
  const commun = {
    allureFacile: ctx.allureCalcul ?? ctx.easyPace ?? null,
    // Celles d'aujourd'hui comprises : une sortie non prévue courue ce matin compte.
    sortiesRecentes: (ctx.sortiesRecentes ?? []).filter((d) => d <= iso(debut)),
    courseC: cs?.priorite === "C" && cs.idx !== objectifIdx ? iso(addDays(debut, cs.idx)) : null,
    // Les jours où il court VRAIMENT : déclarés, moins ceux qu'il rate systématiquement (comme autoCoach).
    joursDispo: ctx.availability?.days?.filter((d) => !(ctx.skippedWeekdays ?? []).includes(d)),
  };
  // LES GARDES (26/12/2026, lib/coach/gardesSemaine) : douleur, jours d'après-course, nuits et VFC mauvaises ensemble. Avant
  // les consignes du kinésithérapeute, qui gardent le dernier mot.
  const gardee = !gardes ? plan : appliquerGardes(plan, gardes, {
    aujourdhui: iso(debut), allureFacile: commun.allureFacile, sortiesRecentes: commun.sortiesRecentes, joursDispo: commun.joursDispo,
    sorties: ctx.availability?.daysPerWeek ?? 7, marcheCourse: !!ctx.marcheCourse,
    kmCourseLe: (date) => {
      if (cs && cs.distanceKm && iso(addDays(debut, cs.idx)) === date) return { km: cs.distanceKm, nom: cs.nom };
      const o = ctx.objective;
      return objectifIdx >= 0 && o?.distanceKm && iso(addDays(debut, objectifIdx)) === date
        ? { km: kmEffort(Number(o.distanceKm), gardes.dplusObjectif), nom: o.race } : null;
    },
  });
  let semaine = ctx.consignes ? appliquerConsignes(gardee, { consignes: ctx.consignes, ...commun }) : gardee;
  // LE QUESTIONNAIRE D'APTITUDE (lot 3, décision de Cyprien) : une situation cochée et pas encore
  // d'avis médical → AUCUNE séance d'endurance (lib/coach/consignesPlan, `appliquerAptitude`).
  if (aptitude) semaine = appliquerAptitude(semaine);
  // LE MALAISE D'UN COVID LONG, en dernier, sur la semaine finie (lib/coach/consignesPlan `appliquerMalaise`) — sauf
  // sous avis médical attendu, où aucune séance n'est posée et dont le « pourquoi » prime.
  else if (ctx.malaiseApresEffort) semaine = appliquerMalaise(semaine, iso(debut));
  return semaine;
}

/** Les types de séance dure posés au titre du budget de qualité. */
const QUALITES = new Set(["VMA", "Seuil", "Spécifique"]);

function construireSemaine(ctx: AthleteContext, today: Date): PlanDay[] {
  // ⚠️ LA VEILLE DE COURSE SANS LIGNES DROITES pour un antécédent qui interdit l'effort maximal (19/11/2026) :
  // « 3 lignes droites à l'allure de course » échappaient au budget de qualité comme aux gardes des footings.
  const veilleDetail = (l: Lang) => ctx.effortMaximalInterdit ? PLAN_T[l].veilleDetailSansLignes : PLAN_T[l].veilleDetail;
  // Ni l'avant-veille « 4×30 s à l'allure de course » (100 % de la VMA pour un 5 km ambitieux, @HeadCoach).
  const avantVeilleDetail = (l: Lang) => ctx.effortMaximalInterdit ? PLAN_T[l].avantVeilleDetailSansAllure : PLAN_T[l].avantVeilleDetail;
  const start = new Date(today); start.setHours(0, 0, 0, 0);
  const dates = Array.from({ length: 7 }, (_, i) => addDays(start, i));
  const gapDays = Math.max(2, Math.ceil(ctx.hardGapHours / 24));
  // Échauffement / retour au calme : on écrit dans le texte EXACTEMENT les durées que la
  // montre appliquera. Elles étaient codées en dur ici (10/15/20 et 5/10) pendant que la
  // montre lisait le réglage du profil : le site annonçait « échauffement 10 min » et la
  // montre en envoyait 15, avec un corps de séance réduit de 25 à 10 min. Deux séances
  // différentes pour le même jour.
  const { warm, cool } = ctx.warmCool;
  // ── UNE DOULEUR ACTIVE (déclarée dans Santé, ou signalée après une séance) ────────
  // Constaté le 09/11/2026 (relecture) : l'écran Santé promet « ton plan s'allège », mais
  // le renforcement restait celui d'un coureur sans douleur — montées de mollets, fentes,
  // nordic curls — et pouvait même AJOUTER des bonds. Pacevo ne choisit pas d'exercice de
  // soin (lib/health/kineIa) : rien n'est ajouté, et CHAQUE séance de renforcement (les
  // trois chemins : semaine normale, marche-course, renfo greffé sur un footing) dit de
  // sauter ce qui sollicite la zone, et quand consulter.
  const douleur = (ctx.douleursActives?.length ?? 0) > 0;
  const gardeDouleur = (l: Lang) => (douleur ? PLAN_T[l].renfoDouleur : "");
  // Allure visée le jour J, quand un objectif chiffré existe.
  // ⚠️ `targetPace` est ENREGISTRÉ AVEC SON UNITÉ (« 4'13/km », `fmtObjectivePace`), et les
  // gabarits du plan ajoutent « /km » : la sortie longue spécifique et le jour de course
  // affichaient « 4'13/km/km » (@Sparring, profil marathonien sub-3 h, 09/11/2026).
  // `coachContext` retirait déjà l'unité pour ses propres séances ; on fait de même ici.
  // L'allure des séances et du départ : ramenée à la forme du moment quand l'objectif est hors de portée
  // (`ctx.allureCourse`, lib/coach/allureTenable). Un contexte sérialisé plus ancien n'a pas ce champ.
  const goalPace = ctx.allureCourse ? ctx.allureCourse.pace
    : ctx.objective?.targetPace ? ctx.objective.targetPace.replace(/\s*\/?\s*km\s*$/i, "").trim() || null : null;
  const ramenee = ctx.allureCourse?.ramenee === true && ctx.objective ? ctx.objective : null;
  // Sous cadre de santé, aucun verdict de chrono (décision du 20/11/2026) : l'encadré se tait, cette note aussi.
  const noteRamenee = (l: Lang) => (ramenee && !ctx.effortMaximalInterdit && !ctx.cadreSante ? PLAN_T[l].allureRamenee(ramenee.targetTime) : "");
  // Même position de cycle que la qualité : 0-2 montée, 3 assimilation.
  const blockWeekRenfo = (() => { const d = new Date(start); const on = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate())); const day = on.getUTCDay() || 7; on.setUTCDate(on.getUTCDate() + 4 - day); const ys = new Date(Date.UTC(on.getUTCFullYear(), 0, 1)); return Math.ceil(((on.getTime() - ys.getTime()) / 86400000 + 1) / 7) % 4; })();
  // Avant une séance de qualité, l'échauffement est allongé (mise en action progressive).
  const warmQ = Math.min(30, warm + 5);
  // `pace` / `easy` retirés : déclarés ici, jamais lus. Trouvé par mutation — forcer
  // « (~null/km) » dans `easy` ne changeait STRICTEMENT RIEN au plan produit, ce qui est
  // la définition d'une variable morte. Les allures affichées viennent de `paceFor()`.
  const wp = ctx.weekPlan;
  const { targetKm } = ctx.volume;
  let { longRunKm } = ctx.volume;
  // Vrai quand la sortie longue allongée s'arrête pour laisser un footing (plus bas, garde du dernier footing).
  let longueGardeFooting = false;
  // En terrain vallonné, une allure au km brute est intenable en montée et trop facile
  // en descente : on précise que la cible s'entend en allure AJUSTÉE AU DÉNIVELÉ.
  const gapNote = (l: Lang) => (ctx.hillyTraining ? PLAN_T[l].noteGAP : "");
  const cycleNote = (l: Lang) => (ctx.gardes?.doubleSignal && !ctx.cycle.taper ? "" : ctx.cycle.taper ? PLAN_T[l].noteAffutage
    : ctx.cycle.deload ? PLAN_T[l].noteAllegee : "");
  // D'OÙ VIENT LA FATIGUE, quand une part notable ne vient pas de la course. Un athlète
  // qui rentre d'une semaine de randonnée en montagne doit lire « ta charge vient aussi
  // de tes 12 h de rando », pas un allègement inexpliqué de ses séances de course.
  // Optionnel : un `auto_coach_state` sérialisé avant cette version n'a pas ce champ.
  const crossNote = (l: Lang) => (ctx.cross && ctx.cross.sharePct >= 20 && ctx.cross.label
    ? PLAN_T[l].noteCross(ctx.cross.sharePct, ctx.cross.labelAll?.[l] ?? ctx.cross.label)
    : "");
  /** Motifs de fraîcheur, dans la langue demandée — français si le contexte est ancien. */
  const motifs = (l: Lang, n: number) =>
    (ctx.readiness.reasonsAll?.length ? ctx.readiness.reasonsAll.map((r: I18nText) => r[l] ?? r.fr) : ctx.readiness.reasons)
      .slice(0, n).join(", ");

  // Météo RÉELLE du jour concerné (prévisions MET Norway à la position de l'athlète).
  // On n'ajoute la consigne que si elle change quelque chose : inutile d'alourdir une
  // séance par 18 °C. Le repos et le renfo ne sont pas concernés.
  /**
   * Allure du jour, CORRIGÉE DE LA CHALEUR.
   *
   * La météo n'était jusqu'ici qu'une note ajoutée au texte : l'allure prescrite restait
   * la même par 12 °C et par 31 °C. Or c'est le CHIFFRE que la montre lit et transforme
   * en alarme d'allure — l'athlète recevait donc une cible impossible, contredite deux
   * lignes plus bas par une note lui disant de lever le pied. On corrige le nombre.
   */
  // Chaleur ET vent : les deux ralentissent, et ils se cumulent.
  // La chaleur s'apprivoise (10-14 j d'exposition) ; le vent, non.
  // Un seul endroit calcule ce surcoût : il sert à RALENTIR l'allure du jour ET à
  // CHOISIR le jour de la séance de qualité, qui ne peuvent donc pas se contredire.
  const penaliteMeteo = (i: number): number => {
    const f = ctx.forecast.find((x) => x.date === iso(dates[i]));
    if (!f) return 0;
    return Math.round(heatAdvice(f.tempMax, f.humidity).penaltySecPerKm * ctx.heatAcclim.factor)
      + windAdvice(f.windMaxKmh).penaltySecPerKm;
  };

  /** L'allure facile du jour i, pénalité météo comprise, à partir de `base`. */
  const allureDuJour = (base: string | null | undefined, i: number): string | null => {
    if (!base) return null;
    const m = base.match(/(\d+)['’:](\d{2})/);
    const f = ctx.forecast.find((x) => x.date === iso(dates[i]));
    if (!m || !f) return base;
    const penalty = penaliteMeteo(i);
    if (!penalty) return base;
    const sec = Number(m[1]) * 60 + Number(m[2]) + penalty;
    return `${Math.floor(sec / 60)}'${String(sec % 60).padStart(2, "0")}`;
  };
  /** L'allure AFFICHÉE (vide à la sensation). */
  const paceFor = (i: number): string | null => allureDuJour(ctx.easyPace, i);
  /** L'allure des CALCULS (découpe, durées) : à la sensation, celle qu'on n'affiche pas. Jamais écrite. */
  const paceCalcFor = (i: number): string | null => allureDuJour(ctx.allureCalcul ?? ctx.easyPace, i);

  /**
   * UN FOOTING OU UNE SORTIE LONGUE DÉCOUPÉS : échauffement, corps, retour au calme.
   *
   * ⚠️ L'échauffement et le retour au calme s'AJOUTAIENT aux kilomètres annoncés : un
   * footing de 8 km partait sur la montre en 15 min + 8 km + 10 min, ~5 km de plus, et la
   * semaine dépassait sa cible d'autant par sortie (audit du 05/11/2026). Le chiffre annoncé
   * (étiquette, volume de la semaine) est désormais la séance ENTIÈRE.
   *
   * Et ils sont à la MESURE de la séance : au plus le réglage du profil, au plus ~20 % et
   * ~15 % de la séance, jamais moins de 5 min. Un footing de 24 min ne contient pas 25 min
   * d'échauffement et de retour au calme. La montre lit ces durées dans le texte
   * (`buildWorkoutDescription`) : l'écran et le poignet disent la même séance.
   *
   * Sans allure connue, la distance de l'échauffement l'est aussi peu : le corps garde
   * toute la distance et l'échauffement le réglage du profil, faute de mieux que d'inventer.
   */
  const decoupe = (totalKm: number, i: number): { e: number; k: number; corps: number } => {
    const m = paceCalcFor(i)?.match(/(\d+)['’:](\d{1,2})/);
    if (!m) return { e: warm, k: cool, corps: totalKm };
    const secKm = Number(m[1]) * 60 + Number(m[2]);
    const totalMin = (totalKm * secKm) / 60;
    const e = Math.min(warm, Math.max(5, Math.round(totalMin * 0.2)));
    const k = Math.min(cool, Math.max(5, Math.round(totalMin * 0.15)));
    return { e, k, corps: Math.max(1, Math.round((totalKm - ((e + k) * 60) / secKm) * 2) / 2) };
  };

  /**
   * Allures d'une séance de QUALITÉ, corrigées de la chaleur.
   *
   * Sans cela, la description annonçait « 12×400 m à ~3'20/km » un jour à 27 °C tout en
   * ajoutant une note conseillant de lever le pied : le texte et le chiffre se
   * contredisaient, et c'est le chiffre que la montre transforme en alarme d'allure.
   * Correction à MOITIÉ de la pénalité : la chaleur pénalise surtout les efforts longs,
   * beaucoup moins les répétitions courtes — appliquer la pénalité pleine sous-doserait
   * le stimulus qu'on cherche précisément à produire.
   */
  const heatAdjustDesc = (desc: string, i: number): string => {
    const f = ctx.forecast.find((x) => x.date === iso(dates[i]));
    if (!f) return desc;
    const penalty = Math.round((heatAdvice(f.tempMax, f.humidity).penaltySecPerKm * ctx.heatAcclim.factor
      + windAdvice(f.windMaxKmh).penaltySecPerKm) / 2);
    if (!penalty) return desc;
    return desc.replace(/(\d+)['’](\d{2})\/km/g, (_m, mm: string, ss: string) => {
      const sec = Number(mm) * 60 + Number(ss) + penalty;
      return `${Math.floor(sec / 60)}'${String(sec % 60).padStart(2, "0")}/km`;
    });
  };

  const weatherFor = (i: number, type: string, l: Lang): string => {
    if (/Repos|Renfo/.test(type)) return "";
    const f = ctx.forecast.find((x) => x.date === iso(dates[i]));
    if (!f) return "";
    const a = heatAdvice(f.tempMax, f.humidity, l);
    const w = windAdvice(f.windMaxKmh, l);
    const notes = [a.penaltySecPerKm > 0 || f.tempMax < 5 ? a.note : "", w.note].filter(Boolean);
    return notes.length ? `\n\n${notes.join("\n")}` : "";
  };

  /**
   * Une journée décrite par des GABARITS, pas par des chaînes déjà rendues.
   *
   * C'est ce qui garantit que les cinq langues décrivent LA MÊME séance : elles sortent
   * du même gabarit, appelé avec les mêmes nombres. Le français n'est pas un cas
   * particulier — il est simplement le rendu qui atterrit dans les champs canoniques.
   */
  type DaySpec = {
    type: string;
    title: (l: Lang) => string;
    detail: (l: Lang) => string;
    why: (l: Lang) => string;
    tags: (l: Lang) => string[];
    /** Rendu à la pose, comme les textes : la sortie longue peut être raccourcie ensuite. */
    veloLong?: () => VeloLong;
  };

  const slot: (PlanDay | null)[] = Array(7).fill(null);
  const put = (i: number, d: DaySpec) => {
    if (i < 0 || i > 6 || slot[i]) return false;
    const rendu = (l: Lang): PlanDayText => ({
      title: d.title(l), detail: d.detail(l) + weatherFor(i, d.type, l), why: d.why(l), tags: d.tags(l),
    });
    slot[i] = {
      ...rendu("fr"), type: d.type, date: iso(dates[i]), confirmed: i < CONFIRMED_DAYS,
      ...(d.veloLong ? { veloLong: d.veloLong() } : {}),
      i18n: Object.fromEntries(AUTRES_LANGUES.map((l) => [l, rendu(l)])) as Partial<Record<Lang, PlanDayText>>,
    };
    return true;
  };
  /**
   * Réécrit un jour DANS LES CINQ LANGUES à partir de ce qu'il contient déjà.
   *
   * Les étapes 7 et 8 ne reconstruisent pas une séance : elles retouchent celle qui est
   * là (suffixe « (allégée) », mention du doublage…). Sans ce passage, la retouche
   * n'aurait porté que sur le français et les autres langues auraient gardé le texte
   * d'avant — exactement le genre de divergence silencieuse qu'on cherche à éviter.
   */
  const reecrire = (d: PlanDay, f: (l: Lang, avant: PlanDayText) => PlanDayText): PlanDay => {
    const frText: PlanDayText = { title: d.title, detail: d.detail, why: d.why, tags: d.tags };
    const avant = (l: Lang): PlanDayText => (l === "fr" ? frText : d.i18n?.[l] ?? frText);
    return {
      ...d, ...f("fr", frText),
      i18n: Object.fromEntries(AUTRES_LANGUES.map((l) => [l, f(l, avant(l))])) as Partial<Record<Lang, PlanDayText>>,
    };
  };

  /** Raccourci pour un texte identique dans toutes les langues (nom propre, nombre…). */
  const brut = (s: string) => () => s;
  /** Étiquettes : la liste est fixe, chaque langue rend la sienne. */
  const tags = (...keys: (keyof (typeof PLAN_T)["fr"]["tags"])[]) => (l: Lang) => keys.map((k) => PLAN_T[l].tags[k]);

  // ── PROGRAMME MARCHE-COURSE (lib/coach/marcheCourse) ───────────────────────
  // Qui ne court pas encore 30 minutes d'affilée reçoit SA semaine : trois fois la séance
  // de son étape, jamais deux jours de suite, un renforcement pour débuter, du repos
  // ailleurs. Ni qualité, ni sortie longue, ni allure : la séance se mesure en minutes.
  // ── LES JOURS BLOQUÉS PAR LE COUREUR (lib/coach/joursBloques) : repos, renforcement compris. `availability.days`
  // les écarte déjà de toute sortie ; ici, le repos est posé et DIT. Une course inscrite ce jour-là reste sa course.
  const poserJoursBloques = () => {
    for (let i = 0; i <= 6; i++) {
      const jour = iso(dates[i]);
      if (!ctx.joursBloques?.includes(jour)) continue;
      const absence = ctx.absences?.find((a) => a.du <= jour && jour <= a.au);
      put(i, {
        type: "Repos", title: (l) => PLAN_T[l].reposTitre, tags: tags("Repos"),
        detail: (l) => absence ? PLAN_T[l].reposAbsenceDetail : PLAN_T[l].reposBloqueDetail,
        why: (l) => absence ? PLAN_T[l].reposAbsenceWhy : PLAN_T[l].reposBloqueWhy,
      });
    }
  };
  // LES JOURS DE COURSE SONT FIXÉS POUR LA SEMAINE (lib/coach/joursDeCourse) : pris dans l'ordre depuis aujourd'hui, ils
  // posaient une sortie tous les matins. Le protocole d'une course, lui, garde tous les jours praticables.
  const { courir } = ctx.availability;
  const jourDeSortie = (i: number) => !courir || courir.includes(dates[i].getDay());
  const mc = ctx.marcheCourse;
  if (mc) {
    poserJoursBloques();
    const voulues = Math.max(2, Math.min(3, ctx.availability.daysPerWeek || 3));
    const dispo = (i: number) => ctx.availability.days.includes(dates[i].getDay()) && jourDeSortie(i);
    const poses: number[] = [];
    for (let i = 0; i <= 6 && poses.length < voulues; i++) if (dispo(i) && !poses.includes(i - 1)) poses.push(i);
    // Trop peu de jours espacés : les jours disponibles restants, plutôt qu'une séance de moins. PAS quand c'est un jour
    // bloqué qui manque (visa @HeadCoach, 21/12/2026) : trois jours de suite à qui ne court pas encore 30 minutes ; la
    // séance sans place est enlevée, comme demandé.
    if (!ctx.joursBloques?.length) for (let i = 0; i <= 6 && poses.length < voulues; i++) if (dispo(i) && !poses.includes(i)) poses.push(i);
    const seance = mc.seance;
    const { totalMin } = dureesMarcheCourse(seance);
    for (const i of poses) put(i, {
      type: "Marche/course",
      title: (l) => PLAN_T[l].mcTitre(nRaw(mc.etape, l), nRaw(mc.total, l)),
      detail: (l) => ("continuMin" in seance
        ? PLAN_T[l].mcContinu(seance.continuMin)
        : PLAN_T[l].mcAlternance(seance.reps, seance.courseMin, seance.marcheMin)),
      why: (l) => PLAN_T[l].mcWhy(nRaw(mc.etape, l), nRaw(mc.total, l)),
      tags: (l) => [PLAN_T[l].marcheCourseTitre, `${totalMin} min`],
    });
    // Le renforcement : un jour sans séance, de préférence pas la veille d'une séance.
    const libres = [0, 1, 2, 3, 4, 5, 6].filter((i) => !slot[i]);
    const renfo = libres.find((i) => !poses.includes(i + 1)) ?? libres[0];
    if (renfo != null) put(renfo, {
      type: "Renfo", title: (l) => PLAN_T[l].renfoTitre,
      // Sauts exclus (antécédent, fracture de fatigue, tibia, Achille) : ce renforcement n'en contient aucun, mais il doit le
      // DIRE, sinon le guide général du calendrier (squat jump, box jumps) s'affiche dessous (relecture @HeadCoach, 23/12/2026).
      detail: (l) => PLAN_T[l].renfoDebutant + (ctx.renfoSansSaut ? ` ${PLAN_T[l].aucunSaut}` : "") + gardeDouleur(l), why: (l) => PLAN_T[l].renfoDebutantWhy,
      tags: tags("Renfo", "Prévention"),
    });
    for (let i = 0; i <= 6; i++) put(i, {
      type: "Repos", title: (l) => PLAN_T[l].reposTitre, tags: tags("Repos"),
      detail: (l) => PLAN_T[l].reposFinalDetail, why: (l) => PLAN_T[l].reposFinalWhy,
    });
    return slot as PlanDay[];
  }

  // UN JOUR PRATICABLE : déclaré disponible ET pas systématiquement raté (13/11/2026, visa @HeadCoach).
  // Le protocole de course est posé AVANT les étapes 1 et 1 bis (jours ratés, disponibilités) : chaque
  // sortie qu'il pose vérifie donc elle-même ce critère. Un jour non praticable reste vide — il deviendra
  // « Repos » plus bas, ce qui protège la course tout autant : rien de dur n'y sera posé.
  const praticable = (i: number) => i >= 0 && i <= 6 && ctx.availability.days.includes(dates[i].getDay())
    && !(ctx.skippedWeekdays ?? []).includes(dates[i].getDay());

  // ── 0. LA COURSE. Elle prime sur tout le reste : c'est l'objectif, pas une séance.
  // Sans ce bloc, le moteur pouvait poser une VMA la veille ou une sortie longue le
  // jour J — il ne consultait simplement jamais la date de course.
  const objectifIdx = ctx.daysToRace != null && ctx.daysToRace >= 0 && ctx.daysToRace <= 6 ? ctx.daysToRace : -1;
  // LA SAISON (lib/coach/saison) : une course B prend le protocole complet d'une course —
  // avant-veille et veille calmes, repos et récupération après, pas de sortie longue.
  // Une course C se court comme une séance de qualité : la course, une veille calme.
  const cs = ctx.courseSecondaire ?? null;
  const courseB = objectifIdx < 0 && cs?.priorite === "B";
  const raceIdx = objectifIdx >= 0 ? objectifIdx : courseB ? cs!.idx : -1;
  // Une C écartée (`courseCEcartee`) n'existe plus pour la semaine : ni posée, ni sortie longue du
  // lendemain bloquée, ni espacement imposé aux séances de qualité.
  const courseCIdx = cs?.priorite === "C" && cs.idx !== raceIdx && !courseCEcartee(ctx, today) ? cs.idx : -1;

  // Budget de SORTIES de la semaine. Déclaré avant tout placement : la semaine de course
  // pose elle aussi des footings (déblocage, avant-veille, reprise) qui doivent le
  // consommer — les oublier donnait 6 séances à un athlète qui en déclare 3.
  // Une sortie longue effacée par la borne de `sautSortie` ne laisse pas sa place à un footing de plus : la semaine a un repos.
  const longueEffacee = ctx.volume.longRunKm === 0 && (ctx.volume.retireParSautKm ?? 0) > 0;
  let runBudget = Math.max(1, ctx.availability.daysPerWeek - (raceIdx >= 0 || longueEffacee ? 1 : 0));
  const spend = () => { runBudget -= 1; };

  if (raceIdx >= 0) {
    const o = ctx.objective;
    put(raceIdx, courseB ? {
      type: "Course",
      title: (l) => PLAN_T[l].courseSecondaireTitre(cs!.nom, "B"),
      detail: (l) => ctx.effortMaximalInterdit ? PLAN_T[l].courseBDetailControle : PLAN_T[l].courseBDetail,
      why: (l) => PLAN_T[l].courseBWhy,
      tags: (l) => [PLAN_T[l].tags["Course"], ...(cs!.distanceKm ? [PLAN_T[l].tagKm(nRaw(cs!.distanceKm, l))] : [])],
    } : {
      type: "Course",
      // Le NOM DE LA COURSE est un nom propre : il traverse les cinq langues tel quel.
      title: (l) => PLAN_T[l].courseTitre(o?.race ?? null),
      // Une course A du calendrier n'a pas de chrono visé : chaîne vide → aucune allure écrite.
      // ⚠️ À EFFORT CONTRÔLÉ pour un antécédent qui interdit l'effort maximal (décision de Cyprien, 20/11/2026) :
      // ni lignes droites à l'échauffement, ni allure de départ chiffrée, ni chrono à aller chercher.
      detail: (l) => ctx.effortMaximalInterdit ? PLAN_T[l].courseDetailControle : PLAN_T[l].courseDetail(ctx.allureCourse?.depart ?? goalPace),
      why: (l) => ctx.effortMaximalInterdit ? PLAN_T[l].courseWhyControle : ctx.allureCourse?.depart && o ? PLAN_T[l].courseWhy(null) + (ctx.cadreSante ? "" : PLAN_T[l].departRamene(o.targetTime)) : PLAN_T[l].courseWhy(o?.targetTime || null),
      tags: (l) => [PLAN_T[l].tags["Course"], o?.distanceKm ? PLAN_T[l].tagKm(nRaw(o.distanceKm, l)) : PLAN_T[l].tags["Objectif"]],
    });
    // Les 2 jours qui précèdent : décrassage seulement. Aucune séance dure dans les 48 h.
    for (const d of [1, 2]) {
      const i = raceIdx - d;
      // Un jour non praticable reste vide (13/11/2026) : la veille posée un jour indisponible y comptait
      // une sortie que le coureur a dit ne pas pouvoir faire.
      if (i < 0 || !praticable(i)) continue;
      // Ces jours-là sont des SORTIES : ils consomment le budget hebdomadaire au même
      // titre qu'un footing. Les oublier donnait 6 séances à un athlète qui en déclare 3.
      //
      // Et le protocole complet — avant-veille + veille + reprise — suppose au moins
      // quatre sorties dans la semaine. En dessous, on garde le seul déblocage de la
      // veille : celui qui compte. Un coureur à trois sorties par semaine préfère du
      // repos à un footing de plus juste avant sa course.
      if (runBudget <= 0) continue;
      if (put(i, d === 1
        ? { type: "Récup", title: (l) => PLAN_T[l].veilleTitre,
            detail: veilleDetail,
            why: (l) => PLAN_T[l].veilleWhy,
            tags: tags("Récup", "Veille de course") }
        : { type: "Récup", title: (l) => PLAN_T[l].avantVeilleTitre,
            detail: avantVeilleDetail,
            why: (l) => ctx.effortMaximalInterdit ? PLAN_T[l].avantVeilleWhySansAllure : PLAN_T[l].avantVeilleWhy, tags: tags("Récup", "Affûtage") })) spend();
    }
    // Les jours qui suivent : récupération obligatoire.
    for (const d of [1, 2]) {
      const i = raceIdx + d;
      if (i > 6) continue;
      // Le footing de reprise n'a lieu que si le budget de sorties le permet, un jour praticable.
      if (d === 2 && (runBudget <= 0 || !praticable(i))) continue;
      const placedRest = put(i, d === 1
        ? { type: "Repos", title: (l) => PLAN_T[l].reposCourseTitre, detail: (l) => PLAN_T[l].reposCourseDetail,
            why: (l) => PLAN_T[l].reposCourseWhy, tags: tags("Repos") }
        : { type: "Récup", title: (l) => PLAN_T[l].recupCourseTitre,
            detail: (l) => PLAN_T[l].recupCourseDetail,
            why: (l) => PLAN_T[l].recupCourseWhy, tags: tags("Récup", "Z1") });
      if (placedRest && d === 2) spend();   // le footing de reprise est une sortie
    }
  }
  // LA COURSE JUSTE APRÈS LA FENÊTRE (J+7, J+8) : elle n'est pas dans les sept jours affichés, mais sa
  // veille et son avant-veille, si. Sans ce bloc, le moteur posait un seuil la veille d'un 10 km
  // (rejeu @Sparring du profil élite, 13/11/2026) — remplacé le lendemain par la replanification,
  // mais affiché au calendrier et poussé à la montre d'ici là. Même protocole que dans la fenêtre, jours
  // praticables seulement (`praticable`).
  // L'indice de la course A (`objectifIdx`), pas celui de « la course de la semaine » (`raceIdx`) : une
  // course B posée au jour 1 ou 2 faisait sauter cette protection (visa @HeadCoach, 2e tour).
  const courseApres = objectifIdx < 0 && ctx.daysToRace != null && ctx.daysToRace >= 7 && ctx.daysToRace <= 8 ? ctx.daysToRace : -1;
  if (courseApres > 0) {
    for (const d of [1, 2]) {
      const i = courseApres - d;
      if (i > 6 || runBudget <= 0 || !praticable(i)) continue;
      if (put(i, d === 1
        ? { type: "Récup", title: (l) => PLAN_T[l].veilleTitre, detail: veilleDetail,
            why: (l) => PLAN_T[l].veilleWhy, tags: tags("Récup", "Veille de course") }
        : { type: "Récup", title: (l) => PLAN_T[l].avantVeilleTitre, detail: avantVeilleDetail,
            why: (l) => ctx.effortMaximalInterdit ? PLAN_T[l].avantVeilleWhySansAllure : PLAN_T[l].avantVeilleWhy, tags: tags("Récup", "Affûtage") })) spend();
    }
  }

  // LA SEMAINE D'AVANT LA COURSE GARDE SES SORTIES (relecture du 23/12/2026) : la veille, l'avant-veille et la course vidaient le budget
  // des jours qui les précèdent. À trois sorties, une course le jeudi laissait six jours vides avant elle. Les jours de course fixés,
  // le budget se compte par semaine du lundi au dimanche : celle d'avant garde ses sorties, celle de la course paie la course et ses veilles.
  const jourDeCourseA = raceIdx >= 0 ? raceIdx : courseApres;
  if (courir && jourDeCourseA > 0) {
    const lundiCourse = jourDeCourseA - (new Date(dates[0].getTime() + jourDeCourseA * 86400000).getDay() + 6) % 7;
    if (lundiCourse > 0) {
      const part = (de: number, a: number, pris: number) => {
        const rangs = [0, 1, 2, 3, 4, 5, 6].filter((i) => i >= de && i < a);
        const protocole = rangs.filter((i) => slot[i]?.type === "Récup").length, libres = rangs.filter((i) => !slot[i] && praticable(i) && jourDeSortie(i)).length;
        return Math.min(libres, Math.max(0, ctx.availability.daysPerWeek - pris - protocole));
      };
      runBudget = Math.max(runBudget, part(0, lundiCourse, 0) + part(lundiCourse, 7, 1) - (longueEffacee ? 1 : 0));
    }
  }

  // Course C : la course, une veille calme ; elle compte comme une séance dure (étape 4).
  if (courseCIdx >= 0) {
    const poseeC = put(courseCIdx, {
      type: "Course",
      title: (l) => PLAN_T[l].courseSecondaireTitre(cs!.nom, "C"),
      detail: (l) => ctx.effortMaximalInterdit ? PLAN_T[l].courseCDetailControle : PLAN_T[l].courseCDetail,
      why: (l) => PLAN_T[l].courseCWhy,
      tags: (l) => [PLAN_T[l].tags["Course"], ...(cs!.distanceKm ? [PLAN_T[l].tagKm(nRaw(cs!.distanceKm, l))] : [])],
    });
    if (poseeC) spend();
    const veille = courseCIdx - 1;
    // Un jour praticable seulement, comme tout le protocole de course (visa @HeadCoach, 2e tour) ; et pas
    // de veille pour une course C écartée.
    if (poseeC && veille >= 0 && praticable(veille) && runBudget > 0 && put(veille, {
      type: "Récup", title: (l) => PLAN_T[l].veilleTitre, detail: veilleDetail,
      why: (l) => PLAN_T[l].veilleWhy, tags: tags("Récup", "Veille de course"),
    })) spend();
  }

  // LE LENDEMAIN DE LA COURSE EST UN REPOS, dans le plan rebâti ce matin-là aussi (23/12/2026) : le protocole ci-dessus ne le pose que
  // tant que la course est dans la fenêtre. Les jours de course fixés, le dimanche d'après un marathon du samedi portait une sortie.
  if (ctx.recuperation?.lendemain && raceIdx < 0) put(0, { type: "Repos", title: (l) => PLAN_T[l].reposCourseTitre, detail: (l) => PLAN_T[l].reposCourseDetail,
    why: (l) => PLAN_T[l].reposCourseWhy, tags: tags("Repos") });

  poserJoursBloques();

  // ── 1. Jours systématiquement ratés → repos assumé.
  // Continuer à prescrire un jour que l'athlète ne court jamais ne fait que dégrader
  // son adhérence et fausser nos statistiques. Mieux vaut l'acter.
  for (let i = 0; i <= 6; i++) {
    if (ctx.skippedWeekdays.includes(dates[i].getDay())) {
      put(i, { type: "Repos", title: (l) => PLAN_T[l].reposTitre, tags: tags("Repos"),
        detail: (l) => PLAN_T[l].reposJourRateDetail,
        why: (l) => PLAN_T[l].reposJourRateWhy });
    }
  }

  // ── 1 bis. DISPONIBILITÉS : on ne place de la course QUE les jours praticables.
  const isFree = (i: number) => i >= 0 && i <= 6 && !slot[i];
  const avail = (i: number) => ctx.availability.days.includes(dates[i].getDay());
  for (let i = 0; i <= 6; i++) {
    if (isFree(i) && !avail(i)) put(i, {
      type: "Repos", title: (l) => PLAN_T[l].reposTitre, tags: tags("Repos"),
      detail: (l) => PLAN_T[l].reposIndispoDetail,
      why: (l) => PLAN_T[l].reposIndispoWhy,
    });
  }
  // ── LE RETOUR D'UN DÉPART (`retourKm`, voir `buildWeekPlanBrut`) : la course inscrite et son protocole sont posés ; les jours libres
  // qui restent portent le footing, rien d'autre, sauf juste après une course. Ni sortie longue, ni séance dure, ni deuxième sortie, ni renforcement.
  const { retourKm } = ctx;
  if (retourKm != null) {
    // LE LENDEMAIN D'UNE COURSE EST UN REPOS, LE SURLENDEMAIN UNE RÉCUPÉRATION, course C comprise (visa @HeadCoach, 24/12/2026) : son
    // protocole ne porte que la veille, et le retour posait 11 km au lendemain d'une petite course que le plan du matin mettait au repos.
    for (let i = 1; i <= 6; i++) if (isFree(i) && slot[i - 1]?.type === "Course") put(i, { type: "Repos", title: (l) => PLAN_T[l].reposCourseTitre,
      detail: (l) => PLAN_T[l].reposCourseDetail, why: (l) => PLAN_T[l].reposCourseWhy, tags: tags("Repos") });
    for (let i = 2; i <= 6; i++) if (isFree(i) && slot[i - 2]?.type === "Course") put(i, { type: "Récup", title: (l) => PLAN_T[l].recupCourseTitre,
      detail: (l) => PLAN_T[l].recupCourseDetail, why: (l) => PLAN_T[l].recupCourseWhy, tags: tags("Récup", "Z1") });
    for (let i = 0; i <= 6; i++) if (isFree(i)) { const { e, k, corps } = decoupe(retourKm, i); put(i, {
      type: "Endurance", title: (l) => PLAN_T[l].enduranceTitre,
      detail: (l) => PLAN_T[l].enduranceDetail(e, kmAndTime(corps, paceFor(i), l), paceFor(i) ? ` (~${paceFor(i)}/km)` : "", k, gapNote(l), false, cycleNote(l)),
      why: (l) => PLAN_T[l].enduranceWhy(null),
      tags: (l) => [PLAN_T[l].tags["Endurance"], PLAN_T[l].tags["Z2"], PLAN_T[l].tagKm(nRaw(retourKm, l))],
    }); }
    return orienterDouleur(menagerArticulations(slot as PlanDay[]));
  }

  // ── 1 ter. UN JOUR SANS COURSE ENTRE DEUX SORTIES (`weekPlan.espacer`, règle d'intensité d'un arrêt de plus de
  // 28 jours) : couru hier, le jour 0 reste au repos. Les footings, eux, s'espacent à l'étape 5. Couru hier ET déjà ce
  // matin (visa @HeadCoach, 27/11/2026), le jour 0 n'est pas un repos : il reste libre, l'étape 5 y pose le footing (la
  // sortie faite), et le jour 1 ne reçoit rien, parce qu'il touche un jour couru.
  const espacer = ctx.weekPlan.espacer;
  if (espacer?.hier && !espacer.aujourdhui && isFree(0)) put(0, {
    type: "Repos", title: (l) => PLAN_T[l].reposTitre, tags: tags("Repos"),
    detail: (l) => PLAN_T[l].reposEspaceDetail,
    why: (l) => PLAN_T[l].reposEspaceWhy,
  });
  // Budget de séances de COURSE pour la semaine (la course elle-même en consomme une).
  // C'est ce plafond qui empêche de prescrire 6 sorties à quelqu'un qui peut en faire 3.

  const canRun = (i: number) => isFree(i) && avail(i) && jourDeSortie(i) && runBudget > 0;

  // ── 2. Sortie longue : dimanche de préférence, sinon samedi, sinon un jour praticable.
  // Semaine de course : PAS de sortie longue. La course est déjà l'effort long et dur
  // de la semaine ; y ajouter 18 km trois jours avant saboterait la fraîcheur.
  // ── LE JOUR 0 SERA ÉCRASÉ PAR LA FRAÎCHEUR : ON N'Y POSE RIEN QUI COMPTE ──────
  //  L'étape 7 remplace la séance du jour par de la récupération quand la fraîcheur est
  //  au rouge (ou qu'une séance dure a déjà eu lieu aujourd'hui). Ce drapeau existait
  //  déjà plus bas pour les séances de QUALITÉ, avec ce constat : « placer la qualité
  //  sur le jour 0 revenait à la SUPPRIMER ». Le même piège valait pour la sortie
  //  longue, et il n'y avait jamais été traité.
  //
  //  DÉFAUT RÉEL, resté invisible parce qu'il ne se produit QUE le dimanche : la sortie
  //  longue va de préférence sur un dimanche, or un dimanche le dimanche EST le jour 0.
  //  Un athlète au rouge ce jour-là perdait sa sortie longue pour les sept jours — pas
  //  décalée, pas raccourcie, pas expliquée : absente. Six jours sur sept, personne ne
  //  pouvait le voir. Sept jours consécutifs contenant toujours exactement un samedi et
  //  un dimanche, l'écarter laisse forcément l'autre jour de week-end disponible.
  // ⚠️ NI LE JOUR DONT LA SORTIE EST DÉJÀ FAITE, PENDANT UNE REPRISE (visa @HeadCoach, 27/11/2026) : couru hier et ce
  // matin sous la garde `espacer`, le jour 0 n'est plus mis au repos (étape 1 ter) pour recevoir le footing déjà fait ;
  // un dimanche, la sortie longue le prenait alors, au lendemain d'une autre sortie et le jour même d'une première. Ce
  // jour-là ne porte rien de plus qu'un footing : ni sortie longue ni séance dure, sous `espacer` comme sous `etaler`.
  const jourZeroFait = !!(ctx.weekPlan.espacer ?? ctx.weekPlan.etaler)?.aujourdhui;
  const dayZeroDropped = ctx.readiness.level === "rouge" || ctx.lastHardDaysAgo === 0 || jourZeroFait;
  // LE LENDEMAIN D'UNE SORTIE FAITE NE PORTE PAS LA SORTIE LONGUE : sous la garde `espacer` (jamais deux jours de course de
  // suite), dès que la sortie du jour est faite (3ᵉ visa @HeadCoach, 27/11/2026 : couru samedi matin, la sortie longue tombait
  // dimanche) ; sous `etaler`, quand on a couru hier ET ce matin (réserve du 4ᵉ visa : vendredi et samedi courus, la sortie
  // longue du dimanche faisait trois jours d'affilée). Elle est déplacée vers un autre jour libre ; quand le lendemain était
  // le seul, elle n'est pas posée et ses kilomètres vont aux footings (1 plan sur 927 tirés dans ce cas, 27/11/2026).
  const lendemainProtege = jourZeroFait && (!!ctx.weekPlan.espacer || !!ctx.weekPlan.etaler?.hier);
  // Jamais le lendemain d'une course C : la course était la séance dure de la veille. Ni le lendemain d'une sortie déjà
  // faite quand `lendemainProtege` le protège.
  // Ni à partir du retour d'une absence à venir, après six jours perdus en plusieurs fois (`qualiteAvant`, 22/12/2026).
  const lendemainInterdit = (i: number) => i >= (wp.qualiteAvant ?? 7) || (courseCIdx >= 0 && i === courseCIdx + 1) || (lendemainProtege && i === 1);
  // JAMAIS DEUX SORTIES LONGUES DEUX JOURS DE SUITE (visa du 23/12/2026). Samedi, dimanche, lundi, course un dimanche : le samedi
  // suivant est la veille de la course, et le repli posait une sortie longue aujourd'hui, au lendemain de celle d'hier (14 + 14 km
  // à J-8 et J-7, trois de suite avant une course du lundi). Aujourd'hui n'est donc pas un repli quand la sortie longue date d'hier.
  const apresLongue = (i: number) => i === 0 && !!ctx.weekPlan.longueHier;
  const weekend = dates.map((d, i) => ({ i, day: d.getDay() }))
    .filter((x) => (x.day === 0 || x.day === 6) && canRun(x.i) && !(dayZeroDropped && x.i === 0) && !lendemainInterdit(x.i) && !apresLongue(x.i));
  // Une « sortie longue » de moins de 4 km n'est pas une sortie longue. Cas rencontré
  // sur un profil sans aucune donnée (volume cible nul) : le plan annonçait « Sortie
  // longue : ~0 km (environ 0 min) ». Mieux vaut ne rien poser.
  // Jours de course fixés et sortie longue déjà faite ou perdue cette semaine (`longue` nul) : aucune autre ne la remplace.
  const longIdx = longRunKm < 4 || (courir && ctx.availability.longue == null) ? -1 : raceIdx >= 0 ? -1
    : ((courir ? [0, 1, 2, 3, 4, 5, 6].find((i) => dates[i].getDay() === ctx.availability.longue && canRun(i) && !(dayZeroDropped && i === 0) && !lendemainInterdit(i)) : undefined)
      ?? weekend.find((x) => x.day === 0)?.i ?? weekend[0]?.i
      ?? [6, 5, 4, 3, 2, 1, 0].find((i) => canRun(i) && !(dayZeroDropped && i === 0) && !lendemainInterdit(i) && !apresLongue(i)) ?? -1);
  /** La sortie longue serait tombée aujourd'hui, et seule celle d'hier l'en écarte : le footing qui la remplace reste sous elle. */
  const longueEcartee = longIdx < 0 && raceIdx < 0 && longRunKm >= 4 && !(courir && ctx.availability.longue == null) && apresLongue(0) && canRun(0) && !dayZeroDropped && !lendemainInterdit(0);
  // Après J+2, le sommeil et la VFC d'aujourd'hui ne la raccourcissent pas (coachContext, `longueLoin`).
  const loin = longIdx > 2 ? ctx.volume.longueLoin : undefined;
  if (loin) longRunKm = loin.km;
  /** Ce que la borne de `sautSortie` retire à CETTE sortie longue. */
  let retireSaut = (longIdx >= 0 || ctx.volume.longRunKm === 0 ? ctx.volume.retireParSautKm : 0) ?? 0;
  /** La sortie longue telle qu'elle serait sans la borne, fatigue du jour comprise. */
  const longueSansSaut = !(retireSaut > 0) ? longRunKm : longIdx > 2 ? longRunKm + retireSaut : Math.max(longRunKm, ctx.volume.longueAvantSautKm ?? 0);
  /** Faux quand la fatigue l'a raccourcie encore plus que la borne : le « pourquoi » ne parle plus de la borne. */
  const borneDecide = longueSansSaut > longRunKm && longRunKm >= (ctx.volume.sortieMaxKm ?? Infinity);
  /** En affûtage, la suivante sera plus courte ; et un coureur fatigué, gêné ou suivi par un
   *  kinésithérapeute (semaine allégée) n'est jamais poussé à la finir. */
  const noteSaut = (l: Lang) => PLAN_T[l].longPasDeSaut + (ctx.cycle.taper || ctx.readiness.level !== "vert" || ctx.weekPlan.eased ? "" : PLAN_T[l].longPourAllonger);
  const longueRaccourcie = loin ? loin.km < ctx.volume.longRunPlanned : ctx.volume.longRunEased;
  const bike = ctx.longRunMode === "bike";
  /** Durée du vélo, sans échauffement ni retour au calme : celle de la sortie longue qu'il remplace. */
  const dureeLongue = () => { const a = paceCalcFor(longIdx); return a ? minutesPour(longRunKm, a) : null; };
  const veloMin = () => minutesPour(longRunKm, paceCalcFor(longIdx) ?? ALLURE_PRUDENTE);
  // Gardée pour être rendue à nouveau si la garde du dernier footing la raccourcit (plus bas).
  let longuePosee: DaySpec | null = null;
  if (longIdx >= 0) {
    put(longIdx, longuePosee = bike
      ? { type: "Vélo", title: (l) => PLAN_T[l].veloLongTitre,
          detail: (l) => PLAN_T[l].veloLongDetail(warm, dureeLisible(veloMin()), cool, cycleNote(l)),
          why: (l) => PLAN_T[l].veloLongWhy, veloLong: () => ({ km: longRunKm, min: veloMin() }), tags: tags("Vélo", "Z2", "Long") }
      : (() => {
          // ── SORTIE LONGUE : PLUS UN SIMPLE BLOC DE Z2 ────────────────────────
          // Elle était toujours identique — « X km en Z2, conversationnel » — quelle que
          // soit la phase et quel que soit l'objectif. C'est la séance la plus longue de
          // la semaine, donc la plus coûteuse : la laisser sans intention, c'est gâcher
          // sa moitié la plus utile. Un entraîneur y insère de la spécificité dès que
          // l'athlète encaisse le volume.
          //
          // Trois conditions pour oser : un athlète qui a de l'historique, une fraîcheur
          // qui le permet, et une distance suffisante pour que la fin ait un sens.
          const p = paceFor(longIdx);
          const easyTag = p ? ` (~${p}/km)` : "";
          // Méthode norvégienne : deux journées de double seuil portent TOUTE l'intensité de la
          // semaine ; la sortie longue reste facile, sans bloc ni finish progressif.
          const doubleSeuil = wp.quality.some((q) => !!q.matin);
          // ⚠️ NI PENDANT UNE REPRISE APRÈS UN ARRÊT (17/11/2026) : le budget de qualité y est à 0
          // ou 1, mais un bloc à allure course ou un finish progressif dans la sortie longue est
          // une séance dure de plus, que ce budget ne compte pas. Constaté sur un coureur à gros
          // volume : « Sortie longue progressive » posée avant la moindre sortie facile.
          // ⚠️ NI AVEC UN ANTÉCÉDENT QUI INTERDIT L'EFFORT MAXIMAL (19/11/2026) : pour un 5 km ambitieux, le
          // bloc à allure course tombait à 100 % de la VMA (« 4 km à 4'00/km sur jambes fatiguées »), en plus
          // du seuil bas de la semaine (@HeadCoach).
          // Les kilomètres que la sortie de référence ajoute restent faciles : le bloc d'allure et le finish
          // progressif se calculent sur la sortie longue d'avant (lib/coach/sortieLongueCourte, @HeadCoach 21/12/2026).
          const kmEpice = Math.min(longRunKm, ctx.volume.longRunAvantAllongementKm ?? Infinity);
          // ⚠️ NI TANT QUE LE PLAN DIT « PAS DE SÉANCE DURE » (relecture du 26/12/2026) : à zéro km déclaré, « les 4 DERNIERS kilomètres accélérés ».
          const canSpice = kmEpice >= 12 && ctx.readiness.level !== "rouge" && !ctx.cycle.taper && !ctx.weekPlan.eased && !doubleSeuil
            && !ctx.weekPlan.repriseArret && !ctx.effortMaximalInterdit && !ctx.weekPlan.footingsChoisis && !ctx.weekPlan.sansDure
            // Ni pour un trail (26/12/2026) : « les 5 derniers km à 6'40/km » n'a pas de sens sur un sentier. Ni sous un vrai signal.
            // Ni à quatre sorties ou moins quand la semaine porte déjà deux séances dures : il ne resterait qu'un footing.
            && !(wp.quality.length >= 2 && wp.qBudget >= 2 && ctx.availability.daysPerWeek <= 4)
            && !ctx.trail && !ctx.gardes?.doubleSignal && !ctx.gardes?.douleur && !ctx.renfoDebutant;
          const phase = ctx.macroPlan[0]?.phase ?? "Développement";
          const tagLong = (cat: "Spécifique" | "Progressif" | "Z2") => (l: Lang) =>
            [PLAN_T[l].tags["Long"], PLAN_T[l].tags[cat], PLAN_T[l].tagKm(nRaw(longRunKm, l))];
          if (canSpice && phase === "Spécifique" && goalPace) {
            // Bloc à allure course EN FIN de sortie longue : courir vite sur des jambes
            // déjà fatiguées, c'est ce qui se passe le jour J.
            const spec = Math.max(2, Math.round(kmEpice * 0.25));
            return { type: "Sortie longue", title: (l: Lang) => PLAN_T[l].longSpecTitre,
              detail: (l: Lang) => PLAN_T[l].longSpecDetail(decoupe(longRunKm - spec, longIdx).e, kmAndTime(decoupe(longRunKm - spec, longIdx).corps, p, l), easyTag, nRaw(spec, l), goalPace, decoupe(longRunKm - spec, longIdx).k, `${gapNote(l)}${cycleNote(l)}`),
              why: (l: Lang) => PLAN_T[l].longSpecWhy + noteRamenee(l) + (longueGardeFooting ? PLAN_T[l].longGardeFooting : borneDecide ? noteSaut(l) : ""),
              tags: tagLong("Spécifique") };
          }
          if (canSpice) {
            // Finish progressif : le dernier tiers plus rapide que le premier. Habitue à
            // finir fort plutôt qu'à survivre, et se paie en confiance le jour de course.
            const fast = p ? (() => { const m = p.match(/(\d+)['’](\d{2})/); if (!m) return null;
              const sec = Number(m[1]) * 60 + Number(m[2]) - 20; return `${Math.floor(sec / 60)}'${String(sec % 60).padStart(2, "0")}`; })() : null;
            const third = Math.max(2, Math.round(decoupe(kmEpice, longIdx).corps / 3));
            return { type: "Sortie longue", title: (l: Lang) => PLAN_T[l].longProgTitre,
              detail: (l: Lang) => PLAN_T[l].longProgDetail(decoupe(longRunKm, longIdx).e, kmAndTime(decoupe(longRunKm, longIdx).corps, p, l), easyTag, nRaw(third, l), fast, decoupe(longRunKm, longIdx).k, `${gapNote(l)}${cycleNote(l)}`),
              why: (l: Lang) => PLAN_T[l].longProgWhy + (longueGardeFooting ? PLAN_T[l].longGardeFooting : borneDecide ? noteSaut(l) : ""),
              tags: tagLong("Progressif") };
          }
          return { type: "Sortie longue", title: (l: Lang) => PLAN_T[l].longTitre,
            detail: (l: Lang) => PLAN_T[l].longDetail(decoupe(longRunKm, longIdx).e, kmAndTime(decoupe(longRunKm, longIdx).corps, p, l), easyTag, decoupe(longRunKm, longIdx).k, `${gapNote(l)}${conseilLongue(l, { trail: ctx.trail ? { ...ctx.trail, dplusLongueM: longIdx > 2 && ctx.trail.dplusLoinM !== undefined ? ctx.trail.dplusLoinM : ctx.trail.dplusLongueM } : null, minutes: dureeLongue() })}${cycleNote(l)}`),
            why: (l: Lang) => (longueRaccourcie
              // Une sortie longue raccourcie sans explication passe pour une erreur du plan :
              // l'athlète voit un chiffre plus petit que la semaine d'avant et n'en sait rien.
              ? PLAN_T[l].longWhyRaccourcie(nRaw(longRunKm, l), nRaw(ctx.volume.longRunPlanned, l), (loin ? loin.motifs[0]?.[l] ?? loin.motifs[0]?.fr : ctx.volume.motifsCoupe?.length ? ctx.volume.motifsCoupe[0]?.[l] ?? ctx.volume.motifsCoupe[0]?.fr : motifs(l, 1)) || PLAN_T[l].motifDefaut)
              : PLAN_T[l].longWhy(nRaw(longRunKm, l)) + (longueGardeFooting ? PLAN_T[l].longGardeFooting
                : borneDecide ? noteSaut(l)
                : ctx.volume.longueAuPlafondSemaine && !loin ? PLAN_T[l].longPartSemaine : "")),
            tags: tagLong("Z2") };
        })());
    spend();
  }

  // ── 3. Repos complet le lendemain de la sortie longue.
  // ⚠️ LA VEILLE N'EST PLUS UN REPOS DE REMPLACEMENT (23/12/2026) : quand le lendemain est déjà sans course, ou hors des sept
  // jours, elle retirait une vraie sortie, et 40 km en quatre sorties fondaient à 24.
  const restIdx = longIdx < 0 ? undefined : courir ? [longIdx + 1].find((i) => isFree(i) && !jourDeSortie(i)) : [longIdx + 1, longIdx - 1].find((i) => isFree(i));
  // Un lendemain BLOQUÉ est déjà ce repos : la veille reste un jour de course.
  const lendemainBloque = longIdx >= 0 && longIdx < 6 && !!ctx.joursBloques?.includes(iso(dates[longIdx + 1]));
  if (restIdx != null && !lendemainBloque) put(restIdx, {
    type: "Repos", title: (l) => PLAN_T[l].reposCompletTitre,
    detail: (l) => PLAN_T[l].reposCompletDetail,
    why: (l) => PLAN_T[l].reposCompletWhy, tags: tags("Repos"),
  });

  // ── 4. Séances de qualité, espacées — Y COMPRIS PAR RAPPORT AU PASSÉ.
  // La dernière séance dure DÉJÀ EFFECTUÉE est traitée comme un jour dur d'index négatif :
  // si elle date d'hier, elle occupe l'index −1 et repousse d'autant la première qualité.
  // La course, elle, agit comme un jour dur à ne pas approcher à moins de 48 h.
  // (`dayZeroDropped` est déclaré plus haut : il sert d'abord à la sortie longue, puis
  //  ici à la qualité. Deux déclarations auraient fini par diverger.)
  const placed: number[] = ctx.lastHardDaysAgo != null ? [-ctx.lastHardDaysAgo] : [];
  if (raceIdx >= 0) placed.push(raceIdx);
  if (courseCIdx >= 0) placed.push(courseCIdx);
  // ── LE BUDGET S'APPLIQUE À SEPT JOURS GLISSANTS, PASSÉ COMPRIS ──────────────────
  //  Le plan repart d'aujourd'hui chaque matin. Sans mémoire du passé, « une qualité par
  //  semaine » voulait dire « une qualité dans les sept jours qui viennent », recalculé
  //  tous les jours : une séance manquée retombait sur aujourd'hui le lendemain (quatre
  //  seuils identiques du 21 au 24/09/2026 chez un coureur), et une séance faite en appelait
  //  une autre 48 h plus tard. Les jours de qualité passés — courus, ou prescrits et
  //  manqués — occupent désormais leur place dans la fenêtre (lib/coach/qualiteRecente).
  //  La course n'y entre pas : son approche est déjà protégée par l'espacement.
  const indiceDe = (jour: string) =>
    Math.round((Date.parse(`${jour.slice(0, 10)}T12:00:00Z`) - Date.parse(`${iso(dates[0])}T12:00:00Z`)) / 86400000);
  const qualitePassee = (ctx.qualiteRecente?.jours ?? []).map(indiceDe).filter((i) => Number.isFinite(i) && i <= 0);
  const qualitePosee: number[] = [];
  // UNE SÉANCE DURE MANQUÉE ESPACE LA SUIVANTE COMME SI ELLE AVAIT ÉTÉ COURUE (31/12/2026). Seule la dernière COURUE comptait :
  // VMA prévue mardi, pas encore faite mercredi matin, et le plan en posait une autre le mercredi. Le coureur qui décale d'un jour
  // courait les deux d'affilée, mercredi et jeudi.
  placed.push(...(ctx.qualiteRecente?.manquees ?? []).map(indiceDe));
  // Un jour à 30 °C n'est pas un jour de qualité s'il existe une alternative plus fraîche
  // dans la fenêtre : on ne sacrifie pas une séance clé à la canicule.
  const tempOf = (i: number) => ctx.forecast.find((x) => x.date === iso(dates[i]))?.tempMax ?? null;
  // Reporter une séance pour cause de chaleur n'a de sens que si l'alternative est
  // réellement plus fraîche ET utilisable. Sans la condition d'espacement, une semaine
  // entièrement caniculaire voyait TOUS ses jours disqualifiés par le seul jour un peu
  // moins chaud — la qualité basculait alors sur le repli, et se perdait.
  const coolerExists = (i: number) => {
    const t = tempOf(i);
    if (t == null || t < 28) return false;
    return dates.some((_, j) => j !== i && canRun(j) && okSpacing(j) && (tempOf(j) ?? 99) < t - 3);
  };
  // ── APRÈS LA COURSE, LA MÊME RÈGLE QUE LE LENDEMAIN DE LA SYNCHRO ───────────────
  //  Seules 48 h séparaient la course de la qualité suivante, AVANT comme APRÈS : à J−3 d'un
  //  marathon, le plan posait un seuil 5×10 min à J+3 (@Sparring, profil sub-3 h, 09/11/2026),
  //  et l'envoyait à la montre. Une fois la course courue et synchronisée, `lib/coach/apresCourse`
  //  interdit pourtant toute intensité pendant un jour par 3 km (Daniels) : 14 jours après un
  //  marathon, 3 après un 10 km. Le plan d'avant la course dit désormais la même chose que celui
  //  d'après. Distance inconnue : on ne suppose rien, les 48 h restent la seule règle.
  const distanceCourse = raceIdx < 0 ? null : courseB ? cs!.distanceKm : ctx.objective?.distanceKm ?? null;
  const reposApresCourse = distanceCourse != null && distanceCourse > 0
    ? Math.max(3, joursSansIntensite(distanceCourse) + 1) : 3;
  const okSpacing = (i: number) => placed.every((p) => Math.abs(p - i) >= gapDays)
    && (longIdx < 0 || Math.abs(i - longIdx) >= 2)
    && !(i === 0 && ctx.weekPlan.longueHier)
    && (raceIdx < 0 || (i < raceIdx ? raceIdx - i >= 3 : i - raceIdx >= reposApresCourse))    // rien de dur dans les 48 h avant la course
    && fenetreRespectee(i, [...qualitePassee, ...qualitePosee], plafondQualite);
  // Le VOLUME plafonne aussi le nombre de qualités : une séance complète (20 min
  // d'échauffement + corps + 10 min de retour au calme) pèse ~11 km. En dessous de
  // 35 km/semaine, deux séances de ce type ne rentrent pas à côté de la sortie longue.
  // Coût kilométrique d'une séance de qualité. C'était une CONSTANTE de 11 km, quel que
  // soit le coureur : pour un débutant visant 18 km par semaine, une seule séance en
  // consommait plus de la moitié, et le plan dépassait sa cible de 45 %. On le calcule
  // sur SON allure : échauffement + retour au calme + ~25 min de corps.
  // ⚠️ Calculé dans `lib/coach/coutSeance`, que le contexte du coach lit aussi : c'est lui qui décide qu'une semaine
  // de reprise est trop petite pour une séance dure, et il doit compter comme le plan. Sur l'allure de CALCUL : à la
  // sensation, l'allure affichée est vide (relecteur J, 5e tour du cadre de santé).
  const QUALITY_KM = coutQualiteKm(ctx.allureCalcul ?? ctx.easyPace, warm, cool);
  // `longRunReserveKm` : ce que le plafond d'un long arrêt a retiré à la sortie longue ne fait pas de
  // place à une séance de qualité de plus (voir `coachContext`).
  // La sortie longue PRÉVUE, pas celle que la fatigue a raccourcie (visa du 21/12/2026) : les kilomètres retirés
  // ouvraient la place d'une séance dure de plus à un coureur fatigué (longue 7 → 6 km : « Seuil + VMA »).
  const longuePourPlafond = longRunKm > 0 ? Math.max(longRunKm, ctx.volume.longRunPlanned ?? 0) : 0;
  const maxByVolume = Math.max(1, Math.floor((targetKm - longuePourPlafond - (ctx.volume.longRunReserveKm ?? 0)) / QUALITY_KM));
  // La FRÉQUENCE plafonne aussi : à 3 sorties par semaine, deux séances de qualité plus
  // la sortie longue ne laissent AUCUN footing facile — soit 100 % d'intensité, l'inverse
  // du modèle polarisé. Une qualité pour trois sorties, deux à partir de cinq.
  const maxByFrequency = ctx.availability.daysPerWeek <= 3 ? 1 : ctx.availability.daysPerWeek <= 5 ? 2 : 3;
  // AFFÛTAGE : on garde l'intensité mais on coupe le VOLUME dur. Sans ce plafond, une
  // semaine d'affûtage cumulait sortie longue + 3 qualités — quatre séances exigeantes
  // à quinze jours de l'objectif, soit exactement ce que l'affûtage doit empêcher.
  const maxByTaper = ctx.cycle.taper ? (longIdx >= 0 ? 1 : 2) : 99;
  // ⚠️ `wp.qBudget` EST DANS LE MIN, et il n'y était pas. Le budget de qualité — le seul
  // frein contre l'intensité quand la fatigue est avérée — n'était appliqué qu'en AMONT
  // (`coachContext` fait déjà `menu.slice(0, qBudget)`). Le plan recevait donc le chiffre
  // sans jamais le lire : à ce jour le comportement est identique, mais le jour où un
  // appelant fournirait une liste non taillée, une semaine au feu rouge repartait avec
  // deux séances dures sans qu'une seule ligne ne s'y oppose. Vérifié en lui tendant des
  // candidats avec un budget à zéro : VMA le lundi, seuil le mercredi.
  // Le plafond est celui d'une SEMAINE : il borne aussi toute fenêtre de sept jours qui
  // chevauche le passé (`okSpacing` → `fenetreRespectee`).
  const { recup } = wp;
  const plafonds = Math.min(recup?.budgetSans ?? wp.qBudget, maxByVolume, maxByFrequency, maxByTaper);
  // Le CALENDRIER absorbe aussi (budget de trois, deux jours possibles) : on compte donc ce que la même semaine
  // poserait sans ces signaux, le menu complété à la taille du budget (seul le NOMBRE est lu).
  const plafondsSansRecup = !recup || !wp.quality.length ? plafonds : Math.min(plafonds, new Set(construireSemaine({ ...ctx, weekPlan: { ...wp, recup: undefined, qBudget: recup.budgetSans,
    quality: Array.from({ length: recup.budgetSans }, (_, i) => wp.quality[i % wp.quality.length]) } }, today).filter((d) => QUALITES.has(d.type)).map((d) => d.date)).size);
  // LE SOMMEIL ET LA VFC SE RETIRENT APRÈS LES PLAFONDS (21/12/2026) : avant, un plafond plus bas que le budget
  // absorbait la déduction. La dernière séance n'est pas retirée (sauf budget à zéro) : elle est allégée.
  const plafondQualite = Math.min(wp.qBudget, recup ? Math.max(Math.min(1, wp.qBudget), plafondsSansRecup - recup.retrait) : plafondsSansRecup);
  const allegeeParRecup = !!recup && plafondsSansRecup - recup.retrait < 1 && !wp.repriseArret;
  const quality = wp.quality.slice(0, Math.min(wp.quality.length, plafondQualite));
  // Premier jour possible pour une qualité : jamais avant la reprise d'après-course
  // (`qualiteDes`), qui peut tomber au milieu des sept jours du plan.
  // La sortie du jour faite, la séance dure attend le surlendemain : sous `espacer`, toujours (jamais deux jours de course
  // de suite, 3ᵉ visa @HeadCoach) ; sous `etaler`, quand on a couru hier ET ce matin. Chassée du jour 0 (`jourZeroFait`),
  // elle glissait au jour 1 : troisième jour d'affilée sous `etaler` (tirage du 27/11/2026 : 3 plans sur 1 518 où la sortie
  // du jour était faite, et un renforcement perdu), deuxième sous `espacer`.
  const qualiteAuSurlendemain = lendemainProtege;
  const finQualite = wp.qualiteAvant ?? 7;
  const debutQualite = Math.max(qualiteAuSurlendemain ? 2 : dayZeroDropped ? 1 : 0, Math.min(7, Math.max(0, Math.trunc(wp.qualiteDes ?? 0))));
  // La reprise après une course : séance déjà écrite courte (coachContext), et annoncée.
  // Elle l'emporte sur le « sauvée par le plancher », dont le texte parle de charge et
  // couperait une seconde fois des répétitions déjà réduites.
  const reprise = !!wp.reprise;
  // Journées de DOUBLE SEUIL posées (indice → séance) : leur matin s'ajoute à la fin.
  const doublesSeuil = new Map<number, QualitySession>();
  for (let qi = 0; qi < quality.length; qi++) {
    const q = quality[qi];
    // Tous les jours possibles, plus seulement le premier : c'est ce qui permet à la
    // météo de départager. Sans cette liste, une séance de VMA pouvait tomber sur le
    // jour à 25 s/km de pénalité alors qu'un jour à 0 attendait 48 h plus tard.
    const eligibles: number[] = [];
    // LE FOOTING D'ABORD, ET LA SÉANCE DURE DÉJÀ COURUE COMPTE (visa du 23/12/2026). La règle ne regardait que les sept jours à venir :
    // seuil couru le mardi, le plan du mercredi en posait un deuxième le vendredi (26 km en cinq sorties devenaient 39 km dès la
    // première semaine). Un jour n'est donc bon que si, avec les séances dures des sept jours d'avant, il reste de quoi faire un footing.
    const regleFooting = qi > 0 || (longIdx >= 0 && Math.min(ctx.availability.daysPerWeek, ctx.availability.days.length) >= 3 && !ctx.consignes);
    const tient = (i: number) => !regleFooting
      || targetKm - longuePourPlafond - (qi + 1 + qualitePassee.filter((p) => i - p < 7).length) * QUALITY_KM >= footingMinKm(ctx.allureCalcul ?? ctx.easyPace);
    for (let i = debutQualite; i < finQualite; i++) if (canRun(i) && okSpacing(i) && !coolerExists(i) && tient(i)) eligibles.push(i);
    let idx = choisirJourQualite(eligibles, penaliteMeteo, quality.length - 1 - qi);
    // Le repli ignorait `dayZeroDropped` : il replaçait la qualité sur le jour même,
    // que l'étape 7 convertissait ensuite en récupération. La séance disparaissait donc
    // de la semaine — le défaut que le premier correctif était censé supprimer, intact
    // dans le chemin de secours.
    if (idx < 0) for (let i = debutQualite; i < finQualite; i++) if (canRun(i) && okSpacing(i) && tient(i)) { idx = i; break; }
    if (idx < 0) break; // impossible sans violer la récupération ou le budget → on n'insiste pas
    // ── PENDANT UNE REPRISE, UNE SÉANCE DURE N'EST POSÉE QUE S'IL RESTE UN JOUR POUR UN FOOTING ──────
    // Le contexte borne le NOMBRE de séances à ce que le VOLUME tient avec un footing à côté
    // (`qualitesTenablesAvecFooting`). Le CALENDRIER, lui, ne se lit qu'ici : avec quatre jours
    // disponibles, deux séances dures, la sortie longue et le repos complet posé à côté d'elle
    // ne laissaient aucun jour au footing (26 plans sur 12 960, relecture du 23/11/2026).
    // Il faut donc un autre jour libre et disponible, et une sortie de plus au budget.
    const jourPourUnFooting = runBudget >= 2 && [0, 1, 2, 3, 4, 5, 6].some((i) => i !== idx && isFree(i) && avail(i) && jourDeSortie(i));
    if (ctx.weekPlan.footingExige && !jourPourUnFooting) break;
    // PLUS UN FOOTING POSSIBLE, faute de jour ou de kilomètres : la DEUXIÈME séance dure cède sa place (visa du directeur scientifique,
    // 23/12/2026). À 90 % du plan, quatre sorties devenaient VMA, seuil et sortie longue, rien de facile, quatre semaines de suite.
    // Et la PREMIÈRE aussi, dès trois sorties avec une sortie longue (visa du 23/12/2026) : 20 km en trois sorties donnaient une séance
    // dure et la sortie longue, sans footing, onze semaines sur douze, et le volume ne remontait plus après quatre jours bloqués.
    // Pas sous consignes du kinésithérapeute : il fixe le nombre de séances et permet l'intensité, la semaine le suit (`footingExige`).
    // Trois sorties POSSIBLES, pas seulement réglées : avec deux jours libres, régler trois sorties retirait la séance dure que le
    // même coureur gardait en en réglant deux (relecture du 23/12/2026).
    if (regleFooting && !jourPourUnFooting) break;
    const title = (l: Lang) => q.type === "VMA" ? PLAN_T[l].qualiteTitreVMA
      : q.type === "Seuil" ? PLAN_T[l].qualiteTitreSeuil
      : q.type === "Spécifique" ? PLAN_T[l].qualiteTitreSpecifique : q.type;
    // La description de la séance vient du menu de qualité, déjà rendue dans les
    // 5 langues (`QualitySession.descAll`). Un contexte sérialisé par une version
    // antérieure n'a pas ce champ : on retombe alors sur le français, jamais sur du vide.
    const corps = (l: Lang) => heatAdjustDesc(q.descAll?.[l] ?? q.desc, idx);
    // ── SÉANCE SAUVÉE PAR LE PLANCHER « PRÉPARATION EN COURS » ──────────────────
    // Le budget de qualité tombait à zéro dès qu'une montée en charge se voyait dans
    // les chiffres — c'est-à-dire pendant toute une préparation. Résultat vécu à 72 jours
    // d'un marathon : semaine entière en footings lents, alors que c'est la période où
    // l'allure spécifique se construit. On garde donc UNE séance, mais RACCOURCIE et
    // annoncée comme telle : une qualité allégée n'est pas une qualité normale.
    const rescued = (ctx.weekPlan.floored || allegeeParRecup) && !reprise;
    const course = ctx.recuperation?.course ?? "";
    // Double seuil : cette séance est celle du SOIR ; celle du matin s'ajoute plus bas.
    const ds = !!q.matin;
    if (ds) doublesSeuil.set(idx, q);
    put(idx, {
      type: q.type,
      title: (l) => (ds ? PLAN_T[l].dsTitreSoir : reprise ? `${title(l)}${PLAN_T[l].suffixeReprise}` : rescued ? `${title(l)}${PLAN_T[l].suffixeAllegee}` : title(l)),
      detail: (l) => PLAN_T[l].qualiteDetail(warmQ, corps(l), cool, ctx.cycle.taper, rescued, !!ctx.effortMaximalInterdit),
      why: (l) => (ds ? PLAN_T[l].dsWhy : reprise ? PLAN_T[l].qualiteWhyReprise(course) : allegeeParRecup && recup ? PLAN_T[l].qualiteWhyRecup(recup.motif[l] ?? recup.motif.fr) : rescued ? PLAN_T[l].qualiteWhySauvee(crossNote(l)) : PLAN_T[l].qualiteWhy) + (q.type === "Spécifique" ? noteRamenee(l) : ""),
      tags: (l) => [
        PLAN_T[l].tags[q.type as keyof (typeof PLAN_T)["fr"]["tags"]] ?? q.type,
        PLAN_T[l].tags["Qualité"],
        ...(rescued || reprise ? [PLAN_T[l].tags["Allégée"]] : []),
      ],
    });
    placed.push(idx);
    qualitePosee.push(idx);
    spend();
  }

  // ── 5. Endurance sur les jours de course restants (budget non consommé).
  const easySlots: number[] = [];
  // Le jour 0 RESTE un créneau de footing même quand la fraîcheur le convertit en
  // récupération : une séance de récup est un footing court, elle porte du kilométrage.
  // (En reprise, `joursEtales` peut toutefois le laisser au repos quand la sortie d'hier le touche.)
  // (À la différence d'une séance de qualité annulée, dont les 11 km, eux, se libèrent.)
  // Pendant la règle d'intensité d'un long arrêt (`espacer`), un footing ne touche aucun jour couru : sortie longue,
  // séance dure, course, footing déjà retenu, ni la sortie d'hier pour le jour 0. Les créneaux se prennent espacés,
  // jamais les premiers de la liste ; un créneau sans place est perdu et rend sa sortie au budget.
  const SANS_COURSE = new Set(["Repos", "Renfo", "Vélo", "Natation", "Croisé", "Mobilité"]);
  // La veille n'est pas lue ici sous `espacer` : couru hier (et pas encore aujourd'hui), l'étape 1 ter a déjà mis le
  // jour 0 au repos. Sous `etaler`, la veille entre dans les jours courus de `joursEtales` ; le jour 0 déjà couru y entre
  // par `couruLe`, comme pour la garde `espacer`.
  // Le jour 0 dont la sortie est déjà faite compte comme couru, même si le plan n'y pose rien (jour indisponible).
  const couruLe = (j: number) => j >= 0 && j <= 6 && (easySlots.includes(j) || (slot[j] != null && !SANS_COURSE.has(slot[j]!.type))
    || (j === 0 && !!(espacer ?? ctx.weekPlan.etaler)?.aujourdhui));
  // La séance du jour est arbitrée par la fraîcheur à l'étape 7. Si la qualité prévue
  // aujourd'hui va être remplacée par de la récupération, ses kilomètres ne doivent PAS
  // être décomptés du budget : sinon les footings de la semaine rétrécissent pour
  // financer une séance qui n'aura jamais lieu (constaté : footings ramenés à 4 km).
  const qualityKept = placed.filter((i) => i >= 0 && i !== raceIdx && !(dayZeroDropped && i === 0));
  // La séance du MATIN d'une journée de double seuil pèse autant qu'une qualité : sans
  // elle, les footings de la semaine financeraient deux fois moins de seuil qu'il n'en court.
  const matinsSeuilKm = [...doublesSeuil.keys()].filter((i) => !(dayZeroDropped && i === 0)).length * QUALITY_KM;
  // ⚠️ L'ALLONGEMENT D'UNE SORTIE LONGUE NE PREND JAMAIS LA PLACE DU DERNIER FOOTING (avis du directeur scientifique,
  // 21/12/2026). Les séances dures se comptent APRÈS la sortie longue (`maxByVolume`), les footings sur ce qui reste :
  // 4 km de plus à la sortie longue (lib/coach/sortieLongueCourte) laissaient, une semaine sur cent, trois séances dures,
  // la sortie longue et des jours de repos, sans une seule sortie facile. La sortie longue s'arrête donc là où elle
  // laisse un footing, quand celle d'avant l'allongement en laissait un ; jamais sous celle d'avant.
  const avantAllongement = ctx.volume.longRunAvantAllongementKm;
  const plancherAvant = ctx.weekPlan.footingMaxKm != null
    ? Math.min(footingMinKm(ctx.allureCalcul ?? ctx.easyPace), ctx.weekPlan.footingMaxKm) : footingMinKm(ctx.allureCalcul ?? ctx.easyPace);
  const horsLongue = qualityKept.length * QUALITY_KM + matinsSeuilKm;
  // Et une semaine qui n'avait déjà plus de footing ne dépasse pas sa cible pour autant : l'allongement ne prend que la
  // place libre (tirage de 400 semaines, 21/12/2026 : 14 km de sortie longue sur une semaine pleine, 7 km de trop).
  const footingAvant = longIdx >= 0 && avantAllongement != null && targetKm - horsLongue - avantAllongement >= plancherAvant;
  const placeLongue = targetKm - horsLongue - (footingAvant ? plancherAvant : 0);
  if (longIdx >= 0 && avantAllongement != null && longRunKm > avantAllongement && longRunKm > placeLongue) {
    longRunKm = Math.max(avantAllongement, Math.floor(placeLongue));
    longueGardeFooting = footingAvant;
    // Les textes se rendent à la pose : sans ce second rendu, la séance annonçait encore les kilomètres d'avant la garde.
    if (longuePosee) { slot[longIdx] = null; put(longIdx, longuePosee); }
  }
  // Sans la borne, cette même garde aurait arrêté la sortie longue à la place libre : on ne retire pas plus.
  if (longIdx >= 0 && avantAllongement != null) retireSaut = Math.max(0, Math.min(retireSaut, Math.max(avantAllongement, Math.floor(placeLongue)) - longRunKm));
  const usedKm = (longIdx >= 0 ? longRunKm : 0) + qualityKept.length * QUALITY_KM + matinsSeuilKm;
  // Le budget restant ne suffit pas toujours à alimenter tous les créneaux libres. Plutôt
  // que d'y poser des footings au rabais — ce qui faisait dépasser la cible hebdomadaire —
  // on réduit le NOMBRE de sorties : un jour de repos vaut mieux qu'un footing de 2 km.
  // ── UN FOOTING DURE AU MOINS 25 MINUTES ─────────────────────────────────────
  //  Le plancher était de 4 km de CORPS, auxquels la montre ajoutait 25 min d'échauffement
  //  et de retour au calme : la séance réelle faisait ~45 min pour « 4 km ». Depuis que
  //  les kilomètres annoncés sont la séance entière (`decoupe`, 05/11/2026), 4 km à 5'15
  //  donnaient 21 min — en dessous de ce qui vaut une séance (scénarios : « séance montre
  //  trop courte »). Le plancher se dit donc en TEMPS : 25 min à l'allure facile, 4 km
  //  au moins, et 4 km tout court quand l'allure est inconnue.
  const kmMinFooting = ctx.weekPlan.footingPlancherKm ?? footingMinKm(ctx.allureCalcul ?? ctx.easyPace);
  // PENDANT UNE REPRISE, AUCUN FOOTING PLUS LONG QUE LA SORTIE HABITUELLE D'AVANT L'ARRÊT (`footingMaxKm`, décidé par le
  // contexte ; avis du directeur scientifique, 26/11/2026). Elle l'emporte sur les 25 minutes du plus petit footing,
  // et le NOMBRE de footings se compte avec ce plancher borné : des créneaux déjà ouverts et déjà au budget, jamais un
  // jour de plus. Ce qui ne rentre toujours pas est perdu (en reprise, une semaine sous sa cible est le bon côté de
  // l'erreur). Le critère des petites semaines (contexte) garde, lui, le plancher de 25 minutes : la borne ne rouvre
  // jamais une séance dure.
  const footingMax = ctx.weekPlan.footingMaxKm;
  const plancherFooting = footingMax != null ? Math.min(kmMinFooting, footingMax) : kmMinFooting;
  // Ce que la borne de `sautSortie` retire à la sortie longue est perdu : il reste aux footings ce qu'ils auraient eu sans elle.
  const remaining = Math.max(0, targetKm - usedKm - retireSaut);
  // LE RETOUR D'UNE ABSENCE GARDE UNE SORTIE (22/12/2026) : un seul jour libre, 4 km visés, un plancher à 5 : la semaine
  // n'en posait aucune, sous un motif qui promettait des footings. Un footing court, sans dépasser le volume visé.
  const seuleSortie = !!ctx.joursBloques?.length && !!ctx.weekPlan.repriseArret && longIdx < 0 && raceIdx < 0 && !qualityKept.length && remaining >= 3 && remaining < plancherFooting;
  // AU RETOUR D'UNE DOULEUR, la sortie longue repart de 4 ou 5 km et borne les footings : comptés à 25 minutes chacun, ils
  // étaient trop peu pour porter le volume visé, et 56 km par semaine restaient à 15 pour toujours (26/12/2026).
  const plancherCompte = ctx.volume.retourEnCours && longIdx >= 0 && footingMax == null ? Math.min(plancherFooting, Math.max(4, longRunKm * PART_FOOTING_DE_LA_LONGUE)) : plancherFooting;
  const payes = seuleSortie ? 1 : Math.max(0, Math.floor(remaining / plancherCompte));
  // L'AFFÛTAGE RACCOURCIT LES SORTIES, IL N'EN SUPPRIME PAS (@HeadCoach, 26/12/2026) : quatre sorties en devenaient trois à
  // douze jours d'un marathon. Un footing court de plus, tant que la semaine reste sous 72 % de l'habitude.
  // Pas à moins de dix jours d'un marathon : la semaine y gardait 41 km pour 31 visés (@HeadCoach, 26/12/2026).
  const affordable = payes + (ctx.cycle.taper && raceIdx < 0 && !((ctx.objective?.distanceKm ?? 0) >= 30 && ctx.daysToRace != null && ctx.daysToRace < 10) && !ctx.recuperation && !ctx.consignes
    && usedKm + (payes + 1) * plancherFooting <= 0.72 * (ctx.volume.avg4wkKm ?? 0) ? 1 : 0);
  // EN REPRISE (`etaler`, 26/11/2026), les footings que le budget finance ne prennent plus les premiers jours libres :
  // ils s'étalent (`joursEtales`), la sortie d'hier comptant pour le jour 0. Leur NOMBRE ne change pas : le même que
  // la boucle ci-dessous et la coupe de l'étape suivante auraient gardé (budget de sorties, puis kilomètres).
  const etaler = !espacer ? ctx.weekPlan.etaler : undefined;
  if (etaler) {
    const candidats = [0, 1, 2, 3, 4, 5, 6].filter((i) => isFree(i) && avail(i) && jourDeSortie(i));
    const courus = new Set<number>([0, 1, 2, 3, 4, 5, 6].filter((j) => couruLe(j)));
    if (etaler.hier) courus.add(-1);
    const n = Math.min(Math.max(0, runBudget), candidats.length, affordable);
    for (const i of joursEtales(candidats, n, courus)) { easySlots.push(i); spend(); }
  } else {
    for (let i = 0; i <= 6; i++) if (canRun(i) && (!espacer || (!couruLe(i - 1) && !couruLe(i + 1)))) { easySlots.push(i); spend(); }
  }
  if (easySlots.length > affordable) {
    // UNE SEMAINE DÉJÀ PLEINE NE REÇOIT PAS UNE SORTIE DE PLUS (visa du 23/12/2026). Les footings que le volume ne paie pas étaient
    // retirés par la fin des sept jours : le samedi retiré dans le plan du lundi revenait dans celui du samedi, et 26 km en cinq
    // sorties en faisaient 39 dès la première semaine. Jours de course fixés : la semaine en cours (du lundi au dimanche, sorties
    // déjà courues comprises) ne porte pas plus de sorties que ce plan n'en paie pour sept jours. Le footing de trop part d'abord.
    // Jamais un footing de plus n'est retiré : retirer toujours les mêmes jours enfermait une petite semaine (11 km après quatre
    // jours bloqués). Et jamais tant que la semaine reste sous son habitude : au retour de jours bloqués, le volume visé tombe
    // sous l'habitude en milieu de semaine, et c'est ce footing-là qui la fait remonter.
    const aRetirer = easySlots.length - affordable, retires: number[] = [];
    if (courir && !etaler && !espacer && raceIdx < 0) {
      const dimanche = (7 - dates[0].getDay()) % 7, autres = (de: number, a: number) => (longIdx >= de && longIdx <= a ? 1 : 0) + qualityKept.filter((i) => i >= de && i <= a).length;
      const payees = autres(0, 6) + affordable;
      let sorties = (ctx.weekPlan.depuisLundi?.sorties ?? 0) + autres(0, dimanche);
      let km = (ctx.weekPlan.depuisLundi?.km ?? 0) + (longIdx >= 0 && longIdx <= dimanche ? longRunKm : 0) + qualityKept.filter((i) => i <= dimanche).length * QUALITY_KM;
      for (const i of easySlots) {
        if (i > dimanche) break;
        if (retires.length < aRetirer && sorties + 1 > payees && km + plancherFooting > (ctx.volume.avg4wkKm ?? 0)) retires.push(i); else { sorties++; km += plancherFooting; }
      }
    }
    for (let k = easySlots.length - 1; retires.length < aRetirer && k >= 0; k--) if (!retires.includes(easySlots[k])) retires.push(easySlots[k]);
    for (const i of retires) { easySlots.splice(easySlots.indexOf(i), 1); slot[i] = null; runBudget += 1; }
  }
  // Le footing gardé en affûtage dure lui aussi ses 25 minutes : partager le reste donnait deux sorties de 3 km.
  const rawEasy = easySlots.length > 0 ? (affordable > payes ? Math.max(remaining, easySlots.length * plancherFooting) : remaining) / easySlots.length : 0;
  // Bornes de réalisme : en dessous de 4 km ce n'est plus une séance, au-dessus de 18 km
  // ce n'est plus un footing — un gros volume se couvre en DOUBLANT les sorties.
  // Semaine de course : les footings restent courts quoi qu'il arrive. Un « footing »
  // de 18 km trois jours avant un départ ruinerait la fraîcheur, même si le volume
  // cible n'a pas été correctement réduit en amont.
  // Un footing plus long que la sortie longue n'a aucun sens : c'est la sortie longue qui
  // porte le volume, et deux séances de même durée n'en font qu'une répétée. Constaté sur
  // 3 sorties par semaine — 16 km de « footing » contre 13 km de sortie longue.
  // Sur la sortie longue d'AVANT son allongement (lib/coach/sortieLongueCourte) : l'allongement ne fait grossir aucun footing.
  const easyCapAvantSaut = Math.min(raceIdx >= 0 ? 10 : 18, longIdx >= 0 ? Math.max(4, Math.min(longRunKm, avantAllongement ?? Infinity) * PART_FOOTING_DE_LA_LONGUE, borneDecide ? Math.min(longRunKm - 1, longueSansSaut * PART_FOOTING_DE_LA_LONGUE) : 0)
    // Sortie longue écartée d'aujourd'hui parce qu'elle date d'hier : le footing reste sous elle aussi (15 km, puis 18 km de
    // « footing »). Ce cas seulement : en semaine de course, `longRunKm` n'est pas une sortie longue et le plafond est déjà de 10 km.
    : longueEcartee ? Math.max(4, longRunKm * PART_FOOTING_DE_LA_LONGUE) : 18,
    // La durée maximale du kinésithérapeute vaut pour CHAQUE sortie, footing compris.
    ctx.consignes?.kmMax ?? Infinity);
  // Aucun footing au-dessus de la borne de `sautSortie` non plus, dans une semaine sans sortie longue par exemple. Elle
  // l'emporte sur les 25 minutes ; le NOMBRE de footings, lui, se compte avec elles (aucun jour de plus).
  const easyCapSansBorne = Math.min(easyCapAvantSaut, ctx.volume.sortieMaxKm ?? Infinity, ctx.weekPlan.footingHabituelKm != null ? Math.max(plancherFooting, footingPlafond(ctx.weekPlan.footingHabituelKm)) : Infinity);
  const easyCap = Math.min(easyCapSansBorne, footingMax ?? Infinity);
  // Plancher à 4 km SAUF si le budget ne le permet pas : mieux vaut une sortie de moins
  // qu'un dépassement de la cible hebdomadaire.
  // À petit volume, au demi-kilomètre : 3,5 km arrondis à 4, deux fois, dépassaient d'un kilomètre une semaine de 11 (26/12/2026).
  const easyKm = Math.min(easyCap, Math.max(rawEasy >= 3 || ctx.weekPlan.footingPlancherKm != null ? plancherFooting : 3, ctx.weekPlan.footingPlancherKm != null ? Math.floor(rawEasy * 2) / 2 : Math.round(rawEasy)));
  // Jamais pendant la récupération d'après-course : le volume y est volontairement réduit,
  // et « scinde en DEUX sorties » à J+5 d'un marathon disait l'inverse du bandeau.
  // Ni pendant une reprise après un arrêt (`footingExige`) : la borne de la sortie habituelle ferait dire « scinde en
  // deux sorties » à un coureur à qui la reprise demande justement de courir moins.
  // Ni quand la borne de `sautSortie` retient la sortie longue : elle ne fait pas courir deux fois par jour.
  // Ni sous 8 km : deux moitiés de moins de 4 km ne sont pas deux séances (compte sans historique, 23/12/2026).
  // Ni au lendemain de la sortie longue, quand ce plafond-là raccourcit le footing : on ne court pas deux fois ce jour-là.
  // Ni sous 60 km par semaine : « à ton volume, scinde » s'affichait à 40 km en quatre sorties (26/12/2026).
  const doubles = easyKm >= 8 && targetKm >= 60 && rawEasy > Math.min(easyCapAvantSaut, footingMax ?? Infinity) && !(retireSaut > 0) && raceIdx < 0 && !longueEcartee && !ctx.recuperation && !ctx.consignes && !ctx.aptitude?.attente && !ctx.weekPlan.footingExige;
  // ⚠️ TOUS les créneaux recevaient EXACTEMENT la même séance : même titre, même
  // distance, même texte. Trois footings de suite étaient donc trois fois le même
  // footing — l'athlète l'a signalé, et il avait raison. On fait varier la distance
  // autour de la moyenne SANS toucher au volume de la semaine, et un footing porte
  // des lignes droites (coût en fatigue quasi nul, entretien de la vitesse), ce qui
  // compte double une semaine sans aucune séance de qualité.
  const distances = seuleSortie ? easySlots.map(() => Math.round(remaining)) : repartirFootings(easySlots.length, easyKm, Math.min(ctx.volume.sortieMaxKm ?? Infinity, rawEasy >= 3 || ctx.weekPlan.footingPlancherKm != null ? plancherFooting : 3), easyCap);
  // À PETIT VOLUME, LES MÊMES KILOMÈTRES CHAQUE MATIN (relecture du 26/12/2026). La variation des footings sert toujours le plus court au
  // premier jour ; le plan se refait chaque matin, donc le coureur ne courait que des courts : 13 km posés, 11,5 courus, et 12 km par semaine
  // pour toujours. Ici tous se valent, et le reste s'ajoute par demi-kilomètre aux premières sorties de la semaine du CALENDRIER.
  if (ctx.weekPlan.footingPlancherKm != null && !seuleSortie && raceIdx < 0 && distances.length) {
    const finSemaine = (7 - dates[0].getDay()) % 7, restes = Math.floor((remaining - distances.length * easyKm) * 2 + 1e-6);
    easySlots.forEach((i, rang) => {
      const avant = i <= finSemaine ? (ctx.weekPlan.depuisLundi?.sorties ?? 0) + rang : easySlots.filter((x) => x > finSemaine && x < i).length;
      distances[rang] = Math.min(Math.max(easyCap, easyKm), easyKm + 0.5 * Math.max(0, Math.floor((restes - avant - 1) / distances.length) + 1));
    });
  }
  // La borne a-t-elle raccourci CE footing ? On le compare, rang par rang et sur les mêmes créneaux, à la répartition que
  // la semaine lui aurait donnée sans elle (plancher de 25 minutes, plafond ordinaire). Son « pourquoi » ne le dit que
  // s'il est plus court : un footing que la sortie longue ou les 18 km plafonnaient déjà n'a rien perdu à la borne
  // (relecture du 26/11/2026).
  const distancesSansBorne = footingMax == null ? distances : repartirFootings(easySlots.length,
    Math.min(easyCapSansBorne, Math.max(rawEasy >= 3 ? kmMinFooting : 3, Math.round(rawEasy))), Math.min(ctx.volume.sortieMaxKm ?? Infinity, rawEasy >= 3 ? kmMinFooting : 3), easyCapSansBorne);
  const raccourciParBorne = (rang: number) => footingMax != null && (distances[rang] ?? 0) < (distancesSansBorne[rang] ?? 0) - 0.01;
  // LE VOLUME ANNONCÉ EST CELUI DES SÉANCES : une douleur retient chaque sortie, la semaine en pose 21 sur 37 visés et le « pourquoi »
  // promettait toujours 37 (26/12/2026). Un écart de moins de 15 % reste la cible : les séances dures n'ont pas de distance exacte.
  const posesKm = Math.round(distances.reduce((t, x) => t + x, 0) + (longIdx >= 0 ? longRunKm : 0) + qualityKept.length * QUALITY_KM + 5 * slot.filter((x) => x?.type === "Récup").length);
  const annonceKm = raceIdx < 0 && posesKm < 0.85 * (targetKm - retireSaut) ? posesKm : targetKm - retireSaut;
  // `sansDure` : ni lignes droites ni fin plus rapide tant que le plan dit « pas de séance dure » (@HeadCoach, 26/12/2026).
  const gardes = { taper: ctx.cycle.taper, semaineCourse: raceIdx >= 0, sansHistorique: ctx.noHistory, douleur, effortMax: !!ctx.effortMaximalInterdit || !!ctx.weekPlan.footingsChoisis || !!ctx.weekPlan.sansDure
    // Ni chez un débutant ou à petit volume, la régularité d'abord ; la fin d'une reprise garde les siennes (`lignesPermises`).
    || (!!ctx.renfoDebutant && !ctx.weekPlan.lignesPermises) };
  // ⚠️ PAR JOUR, pas par semaine (troisième double relecture, 17/11/2026) : pendant une reprise après
  // un arrêt, un footing posé AVANT le premier jour où une séance dure est permise (`debutQualite`)
  // reste simple. Lire l'état de la semaine (« sans-qualite ») laissait des lignes droites et un
  // footing progressif dans la première moitié d'une reprise longue, quand la séance dure n'est
  // permise qu'au 4ᵉ ou au 5ᵉ jour du plan.
  // Ni pendant les jours sans intensité qui suivent une course (26/12/2026) : des accélérations revenaient à J+8 d'un marathon.
  // Ni quand les nuits et la VFC sont mauvaises ensemble.
  // Ni sous les consignes d'un kinésithérapeute quand la semaine ne porte aucune séance dure : rien ne vient l'accélérer.
  const sansIntensiteJusque = ctx.recuperation && ctx.recuperation.phase !== "reprise" ? indiceDe(ctx.recuperation.reprise) : 0;
  const gardesDu = (i: number) => ({ ...gardes, effortMax: gardes.effortMax || !!ctx.gardes?.doubleSignal || i < sansIntensiteJusque || (!!ctx.consignes && !ctx.weekPlan.qBudget),
    reprise: !!ctx.weekPlan.repriseArret && i < debutQualite,
    // Le lendemain de la sortie longue du plan, ou de celle COURUE hier, que le plan ne porte plus (27/12/2026).
    lignesPermises: !!ctx.weekPlan.lignesPermises, lendemainLongue: (longIdx >= 0 && i === longIdx + 1) || apresLongue(i) });
  easySlots.forEach((i, rang) => put(i, {
    type: "Endurance",
    title: (l) => { const v = varianteFooting(rang, easySlots.length, gardesDu(i));
      return v === "lignes" ? PLAN_T[l].enduranceTitreLignes : v === "progressif" ? PLAN_T[l].enduranceTitreProg : PLAN_T[l].enduranceTitre; },
    detail: (l) => PLAN_T[l].enduranceDetail(decoupe(distances[rang] ?? easyKm, i).e, kmAndTime(decoupe(distances[rang] ?? easyKm, i).corps, paceFor(i), l),
      paceFor(i) ? ` (~${paceFor(i)}/km)` : "", decoupe(distances[rang] ?? easyKm, i).k, gapNote(l), doubles, cycleNote(l))
      + (() => { const v = varianteFooting(rang, easySlots.length, gardesDu(i));
        return v === "lignes" ? PLAN_T[l].lignesDroites : v === "progressif" ? PLAN_T[l].footingProgressif : ""; })(),
    why: (l) => (ctx.tooMuchIntensity
      ? (ctx.causeIntensite === "sorties" ? PLAN_T[l].enduranceWhySortiesRapides : ctx.causeIntensite === "qualites" ? PLAN_T[l].enduranceWhyQualites : PLAN_T[l].enduranceWhyTropIntense)(nRaw(ctx.tooMuchIntensity, l))
      : PLAN_T[l].enduranceWhy(ctx.coupeeParDepart ? null : nRaw(annonceKm, l))) + (rang === 0 && ctx.weekPlan.repriseArret && !ctx.consignes ? ` ${GARDES_T[l].reprise}` : "") + (raccourciParBorne(rang) && footingMax != null ? PLAN_T[l].footingBorneReprise(nRaw(footingMax, l)) : ""),
    tags: (l) => [PLAN_T[l].tags["Endurance"], PLAN_T[l].tags["Z2"], PLAN_T[l].tagKm(nRaw(distances[rang] ?? easyKm, l))],
  }));

  // ── 6. Renforcement : sur un jour SANS course, jamais la veille d'un jour dur.
  // Il ne consomme pas de budget de course : 30 min à la maison restent possibles
  // un jour de repos de course.
  const hardIdx = new Set<number>([...placed.filter((i) => i >= 0), longIdx].filter((i) => i >= 0));
  // Le repli acceptait N'IMPORTE quel jour libre, y compris la veille d'une séance dure —
  // ce que la règle principale interdit précisément. Constaté sur 164 scénarios : renfo
  // le samedi, VMA le dimanche. Un renforcement la veille d'une qualité en gâche les
  // deux : jambes lourdes le jour J, et bénéfice de force non assimilé.
  // Mieux vaut PAS de renfo qu'un renfo mal placé — il n'est pas urgent à la journée près.
  const renfoIdx = [1, 2, 3, 4, 5, 6].find((i) => isFree(i) && avail(i) && !hardIdx.has(i + 1))
    ?? [1, 2, 3, 4, 5, 6].find((i) => isFree(i) && !hardIdx.has(i + 1));
  if (renfoIdx != null) put(renfoIdx, {
    type: "Renfo", title: (l) => PLAN_T[l].renfoTitre,
    // Le renforcement était un texte UNIQUE, identique toute l'année. C'est pourtant le
    // premier facteur de prévention des blessures, et il obéit aux mêmes lois que la
    // course : il se périodise et il surcharge. Trois erreurs corrigées ici —
    // aucune progression, aucune spécificité de phase, et de la force lourde maintenue
    // pendant l'affûtage (où elle coûte de la fraîcheur sans plus rien apporter).
    detail: (l) => {
      const phase = ctx.cycle.taper ? "affûtage" : ctx.macroPlan[0]?.phase ?? "Développement";
      // La veille de l'affûtage n'est pas une semaine d'assimilation (`cycle.veilleAffutage`,
      // même règle que la feuille de route) : la charge du renfo y est tenue, pas réduite.
      const assimilation = blockWeekRenfo === 3 && !ctx.cycle.veilleAffutage;
      const sets = assimilation ? 2 : 3 + Math.min(1, blockWeekRenfo);
      // ── AXE PERSONNEL, choisi sur une MESURE ────────────────────────────────
      // La séance ignorait tout de la foulée de l'athlète : deux coureurs aux
      // fragilités opposées recevaient le même gainage. On ajoute UN axe (deux au
      // plus), et seulement quand la mesure existe — une valeur absente n'est pas
      // une valeur normale. Rien pendant l'affûtage : on n'y ajoute pas de travail.
      // Douleur active : aucun axe en plus, et la consigne (`gardeDouleur`, en tête).
      const axes = ctx.cycle.taper || douleur ? [] : axesRenforcement({
        ratioVertical: ctx.forme?.ratioVertical ?? null,
        cadence: ctx.forme?.cadence ?? null,
        zones: ctx.zonesFragiles ?? [],
      });
      const enPlus = axes.map((a) => PLAN_T[l].renfoAxe[a] ?? "").join("");
      const garde = gardeDouleur(l);
      // APRÈS UNE COURSE COURUE, tant que l'intensité attend : ni sauts ni excentrique, quelle
      // que soit la phase de l'objectif suivant — « fentes sautées, bondissements, nordic
      // curls » arrivaient à J+12 d'un marathon (05/11/2026). Pendant la
      // reprise, les fondations ; le renforcement spécifique attend la fin de la récupération.
      const recup = ctx.recuperation;
      // Le soir même d'une course non prévue, la récupération n'est pas encore comptée : seule la garde la porte.
      // Et la course de ce matin prime sur la fin de récupération de la précédente : le soir du second marathon, trois semaines
      // après le premier, il recevait squats, fentes et nordic curls (27/12/2026).
      if ((recup && recup.phase !== "reprise") || (ctx.gardes?.course && (!recup || ctx.gardes.course.date === iso(start)))) return PLAN_T[l].renfoRecup + garde;
      // SANS SAUT (23/12/2026) : antécédent sans effort maximal, fracture de fatigue, tibia ou tendon d'Achille déclarés.
      // Ni fentes sautées ni bondissements, et aucun axe « corde à sauter » ajouté, quelle que soit la phase. Après
      // la course de la semaine, le texte de récupération (plus léger encore, sans saut) — décidé ICI, avant la
      // branche « reprise » : entre deux courses proches, elle rendait corde à sauter et bondissements (@HeadCoach).
      if (ctx.renfoSansSaut) return (raceIdx >= 0 && renfoIdx > raceIdx ? PLAN_T[l].renfoRecup : PLAN_T[l].renfoSansSaut) + garde;
      // Débuts et petit volume, ou reprise après un arrêt : ni excentrique ni saut (@HeadCoach, 26/12/2026).
      if (ctx.renfoDebutant) return PLAN_T[l].renfoDebutant + garde;
      if (ctx.weekPlan.repriseArret) return PLAN_T[l].renfoSansSaut + garde;
      if (recup) return (raceIdx >= 0 && renfoIdx > raceIdx ? PLAN_T[l].renfoRecup : PLAN_T[l].renfoBase(sets) + enPlus) + garde;
      // APRÈS LA COURSE DE LA SEMAINE, avant même qu'elle soit synchronisée : le même renfo de
      // récupération que le plan reconstruit ensuite (sans sauts ni excentrique). Le plan bâti à
      // J−3 d'un marathon proposait sinon des bondissements à J+3 (@Sparring, 09/11/2026).
      if (raceIdx >= 0 && renfoIdx > raceIdx) return PLAN_T[l].renfoRecup + garde;
      if (phase === "affûtage" || ctx.cycle.taper) return PLAN_T[l].renfoAffutage + garde;
      if (phase === "Base") return PLAN_T[l].renfoBase(sets) + enPlus + garde;
      if (phase === "Spécifique") return PLAN_T[l].renfoSpecifique(sets) + enPlus + garde;
      return PLAN_T[l].renfoDeveloppement(sets, sets > 3) + enPlus + garde;
    },
    why: (l) => PLAN_T[l].renfoWhy,
    tags: tags("Renfo", "Prévention"),
  });

  // ── 7. Tout ce qui reste = repos.
  // En reprise (`etaler`), un jour laissé libre est un repos VOULU : « le nombre de séances que tu peux réellement
  // assurer » serait faux pour un coureur qui en déclare six (visa @HeadCoach, 27/11/2026). Le texte ne dit pas « entre
  // deux sorties » : le repos peut tomber après le dernier footing de la fenêtre (relectures du 27/11).
  for (let i = 0; i <= 6; i++) put(i, {
    type: "Repos", title: (l) => PLAN_T[l].reposTitre, tags: tags("Repos"),
    detail: (l) => PLAN_T[l].reposFinalDetail,
    why: (l) => (etaler ? PLAN_T[l].reposEtaleWhy : PLAN_T[l].reposFinalWhy),
  });

  const week = slot as PlanDay[];

  // ── 7. Le jour J est arbitré par la FRAÎCHEUR RÉELLE, pas par le squelette.
  const lvl = ctx.readiness.level;
  const isHardToday = /VMA|Seuil|Spécifique|Sortie longue/i.test(week[0].type);
  // LE BILAN DU MATIN (Santé, lot 2, décision de Cyprien du 10/11/2026) : fatigue ou jambes à 4-5/5
  // → la séance DURE du jour devient une récupération facile. Les autres jours ne bougent pas : le
  // bilan ne parle que d'aujourd'hui. Le feu, lui, n'en devient pas rouge.
  const bilan = ctx.bilanMatin ?? null;
  const bilanAllege = !!bilan?.allege;
  const hardToday = ctx.lastHardDaysAgo === 0;   // une séance dure a DÉJÀ eu lieu aujourd'hui

  // ⚠️ LE JOUR DE LA COURSE, LE FEU ROUGE N'ANNULE PAS LA COURSE (09/11/2026). Un marathon,
  // 25/10 : une douleur déclarée a fait publier « Récupération — 25 min
  // en Z1 » à la place du marathon, le matin même ; l'analyse l'a ensuite jugé « inapproprié ».
  // Le départ appartient à l'athlète, pas au plan : la course reste la séance du jour, et le
  // signal rouge s'ajoute à son « pourquoi » — l'écouter à l'échauffement, renoncer s'il s'aggrave.
  // Le DÉTAIL (lu par la montre) ne change pas.
  // Course DÉJÀ COURUE ce jour-là (synchronisée le matin) : « ne prends pas le départ » n'aurait
  // plus de sens — on n'ajoute rien (relecture du 09/11/2026).
  if (week[0].type === "Course" && lvl === "rouge" && !hardToday) {
    week[0] = reecrire(week[0], (l, avant) => ({ ...avant, why: `${avant.why}${PLAN_T[l].courseFeuRouge(motifs(l, 2))}` }));
  } else if ((lvl === "rouge" || hardToday || (bilanAllege && isHardToday)) && week[0].type !== "Repos" && week[0].type !== "Course") {
    week[0] = reecrire({ ...week[0], type: "Récup" }, (l) => ({
      title: PLAN_T[l].recupTitre,
      // Sous une durée maximale du kinésithérapeute, la récupération entière y tient.
      detail: ctx.consignes?.dureeMaxMin != null
        ? PLAN_T[l].recupDetail(5, 5, Math.max(5, Math.min(25, ctx.consignes.dureeMaxMin - 10)))
        : PLAN_T[l].recupDetail(warm, cool),
      why: hardToday ? PLAN_T[l].recupWhyDejaDur
        : lvl === "rouge" || !bilan ? PLAN_T[l].recupWhyRouge(motifs(l, 2))
        : BILAN_T[l].recupWhy(bilan.fatigue, bilan.jambes),
      tags: [PLAN_T[l].tags["Récup"], PLAN_T[l].tags["Z1"]],
    }));
  } else if (lvl === "orange" && isHardToday) {
    // Le suffixe n'est ajouté QUE s'il n'y est pas déjà : la séance sauvée par le plancher
    // « préparation en cours » est posée alléguée dès l'étape 4, et le verdict orange du
    // jour la ré-annotait — « Séance au seuil (allégée) (allégée) » sur le calendrier
    // ET sur la montre.
    // Le test porte sur le titre FRANÇAIS canonique : c'est le même fait pour les cinq
    // langues, et le lire dans chacune ferait dépendre le plan de ses traductions.
    const dejaAllegee = / \(allégée\)$/.test(week[0].title);
    week[0] = reecrire(week[0], (l, avant) => ({
      ...avant,
      title: dejaAllegee ? avant.title : `${avant.title}${PLAN_T[l].suffixeAllegee}`,
      detail: `${avant.detail}${PLAN_T[l].allegeeDetailSuffixe}`,
      why: PLAN_T[l].allegeeWhy(motifs(l, 2)),
    }));
  }

  // ── DOUBLE SEUIL : la séance du MATIN des journées posées à l'étape 4 ─────────
  // Le jour même, un feu orange ou rouge ramène la journée à une seule séance (étape 7).
  const matinsSeuil: PlanDay[] = [];
  for (const [i, q] of doublesSeuil) {
    const j = week[i];
    if (!j || j.type !== "Seuil" || (i === 0 && (lvl === "orange" || lvl === "rouge"))) continue;
    week[i] = { ...j, moment: "soir" };
    const matin = (l: Lang): PlanDayText => ({
      title: PLAN_T[l].dsTitreMatin,
      detail: PLAN_T[l].qualiteDetail(warmQ, q.matin![l] ?? q.matin!.fr, cool, ctx.cycle.taper, false, !!ctx.effortMaximalInterdit),
      why: PLAN_T[l].dsWhy,
      tags: [PLAN_T[l].tags["Seuil"], PLAN_T[l].tags["Qualité"], PLAN_T[l].tags["Matin"]],
    });
    matinsSeuil.push({
      date: j.date, type: "Seuil", moment: "matin", ...matin("fr"),
      i18n: Object.fromEntries(AUTRES_LANGUES.map((l) => [l, matin(l)])) as Partial<Record<Lang, PlanDayText>>,
      confirmed: j.confirmed,
    });
  }
  // Rangées avec les autres jours : les étapes suivantes (doubles faciles, renfo, constat
  // d'écart de volume) voient la semaine entière, matins compris.
  week.push(...matinsSeuil);

  // ── 8. DOUBLES SÉANCES — matin + soir ────────────────────────────────────────
  // On SCINDE, on n'ajoute pas. Une sortie facile devenue trop longue pour un seul
  // bloc est répartie sur la journée : même volume, mieux absorbé. Le plan se
  // contentait jusqu'ici d'un conseil dans le texte (« scinde en deux sorties »), que
  // rien ne transformait en séances réelles — ni sur le calendrier, ni sur la montre.
  //
  // Les conditions (option cochée, volume, fraîcheur, absence de douleur, hors
  // affûtage) sont décidées dans lib/coach/doubleSessions et arrivent ici tranchées :
  // ce module POSE les séances, il ne juge pas de leur opportunité.
  if (ctx.doubles?.autorise) {
    const doubles: PlanDay[] = [];
    // Au plus deux jours doublés par semaine : au-delà, la contrainte d'organisation
    // dépasse le bénéfice, et c'est le premier motif d'abandon de la méthode.
    let restants = 2;
    for (let i = 0; i < week.length && restants > 0; i++) {
      const j = week[i];
      if (j.type !== "Endurance") continue;               // on ne scinde qu'un footing
      const km = Number(/(\d+(?:[.,]\d+)?)\s*km/.exec(j.detail)?.[1]?.replace(",", ".") ?? 0);
      const part = scinderFacile(km);
      if (!part) continue;                                // trop court pour valoir deux sorties
      week[i] = { ...reecrire(j, (l, avant) => ({
        title: `${avant.title}${PLAN_T[l].suffixeSoir}`,
        detail: avant.detail.replace(/(\d+(?:[.,]\d+)?)\s*km/, `${nRaw(part.soirKm, l)} km`),
        why: `${avant.why}${PLAN_T[l].whySoir}`,
        tags: [...avant.tags.slice(0, 3), PLAN_T[l].tags["Soir"]],
      })), moment: "soir" };
      const matin = (l: Lang): PlanDayText => ({
        title: PLAN_T[l].matinTitre,
        detail: seanceMatinFacile(part.matinKm, ctx.easyPace, l),
        why: PLAN_T[l].matinWhy,
        tags: [PLAN_T[l].tags["Endurance"], PLAN_T[l].tags["Z1"], PLAN_T[l].tags["Matin"]],
      });
      doubles.push({
        date: j.date, type: "Endurance", moment: "matin",
        ...matin("fr"),
        i18n: Object.fromEntries(AUTRES_LANGUES.map((l) => [l, matin(l)])) as Partial<Record<Lang, PlanDayText>>,
        confirmed: j.confirmed,
      });
      restants--;
    }
    // Le matin AVANT le soir : les écrans trient par date, et deux séances de même
    // date doivent s'afficher dans l'ordre où elles se courent.
    if (doubles.length) {
      return orienterDouleur(annoncerEcart(menagerArticulations(sortir([...week, ...doubles]))));
    }
  }

  return orienterDouleur(annoncerEcart(menagerArticulations(sortir(week))));

  /**
   * DOULEUR ACTIVE, SEMAINE SANS RENFORCEMENT : LE RENVOI MÉDICAL NE DOIT PAS DISPARAÎTRE.
   * Depuis le 09/11/2026, la consigne « si elle persiste, consulte » n'était portée que par le
   * renforcement (`gardeDouleur`). Une semaine sans renfo (un seul jour disponible, aucun jour
   * libre) servait un plan allégé pour une douleur… sans jamais orienter vers un médecin ni un
   * kinésithérapeute (@SafeRun, 09/11/2026). On l'ajoute au « pourquoi » du premier jour couru,
   * jamais au détail : la montre analyse le détail, pas le pourquoi.
   */
  function orienterDouleur(jours: PlanDay[]): PlanDay[] {
    if (!douleur || jours.some((d) => d.type === "Renfo")) return jours;
    const i = Math.max(0, jours.findIndex((d) => !/Repos/i.test(d.type)));
    const jour = jours[i];
    if (!jour) return jours;
    const i18n = { ...(jour.i18n ?? {}) } as Partial<Record<Lang, PlanDayText>>;
    for (const l of AUTRES_LANGUES) {
      const t = i18n[l];
      if (t) i18n[l] = { ...t, why: `${t.why ?? ""}${PLAN_T[l].douleurOrientation}` };
    }
    const copie = [...jours];
    copie[i] = { ...jour, why: `${jour.why ?? ""}${PLAN_T.fr.douleurOrientation}`, i18n };
    return copie;
  }

  /**
   * ── MÉNAGER LES ARTICULATIONS (mode perte de poids) ────────────────────────
   *
   * ⚠️ DEUX RÈGLES ÉTAIENT CALCULÉES ET N'ÉTAIENT CONSOMMÉES PAR PERSONNE.
   * `weightTrainingRules` (lib/weight/coaching) produit cinq consignes. Deux d'entre
   * elles pilotaient déjà le plan — `maxQualityPerWeek` plafonne le budget qualité,
   * `maxWeeklyProgressPct` plafonne la montée de volume. Les deux autres,
   * `walkRunAdvised` et `lowImpactSharePct`, n'étaient AFFICHÉES que dans l'onglet
   * Poids : l'écran annonçait « 60 % du volume sans impact, alternance marche/course »
   * pendant que la montre recevait de la course continue.
   *
   * Pour quelqu'un en obésité qui débute, ce n'est pas un détail d'affichage : c'est
   * exactement le scénario de la périostite et de la fasciite plantaire à la 3ᵉ semaine.
   *
   * On ne touche QUE les séances faciles. Une qualité ou une sortie longue ne se
   * convertit pas ici — le budget qualité les a déjà plafonnées en amont, et les
   * transformer ferait disparaître la structure de la semaine.
   */
  function menagerArticulations(jours: PlanDay[]): PlanDay[] {
    const regles = ctx.weightLoss?.rules;
    if (!regles) return jours;
    const { walkRunAdvised, lowImpactSharePct } = regles;
    if (!walkRunAdvised && !(lowImpactSharePct > 0)) return jours;

    const FACILES = new Set(["Endurance", "Récup"]);
    const faciles = jours.map((d, i) => ({ d, i })).filter(({ d }) => FACILES.has(d.type));
    if (!faciles.length) return jours;

    // Durée de la séance remplacée : on la relit dans la prose française, seule version
    // canonique (même procédé que le doublage plus haut). Sans distance ni allure
    // connues, on retombe sur une durée neutre plutôt que d'inventer un chiffre.
    // ⚠️ La distance se lit dans l'ÉTIQUETTE (la séance entière), plus dans le texte : le
    // « Corps : X km » n'en est que le milieu, échauffement et retour au calme déduits.
    const kmDe = (d: PlanDay): number => Number(
      (`${d.tags.join(" ")} ${d.detail}`.match(/(\d+(?:[.,]\d+)?)\s*km/)?.[1] ?? "").replace(",", "."));
    const dureeDe = (d: PlanDay): string => {
      const km = kmDe(d);
      return (Number.isFinite(km) && km > 0 ? durationFor(km, ctx.easyPace) : null) ?? "40 min";
    };
    const minutesDe = (d: PlanDay): number | null => {
      const km = kmDe(d);
      const m = ctx.easyPace?.match(/(\d+)['’:](\d{1,2})/);
      return Number.isFinite(km) && km > 0 && m ? Math.round((km * (Number(m[1]) * 60 + Number(m[2]))) / 60) : null;
    };

    const out = [...jours];

    // 1) LA PART SANS IMPACT, prise sur les DERNIERS footings faciles de la semaine —
    //    choix déterministe : un plan qui change à chaque rafraîchissement n'est plus un plan.
    const nSansImpact = Math.min(faciles.length, Math.round((faciles.length * lowImpactSharePct) / 100));
    const versVelo = new Set(faciles.slice(faciles.length - nSansImpact).map(({ i }) => i));
    for (const i of versVelo) {
      const duree = dureeDe(out[i]);
      out[i] = reecrire({ ...out[i], type: "Vélo" }, (l) => ({
        title: PLAN_T[l].sansImpactTitre,
        detail: PLAN_T[l].sansImpactDetail(duree),
        why: PLAN_T[l].sansImpactWhy,
        tags: [PLAN_T[l].tags["Vélo"], PLAN_T[l].tags["Z2"]],
      }));
    }

    // 2) MARCHE/COURSE sur les séances à pied qui restent.
    //    ⚠️ LA MONTRE RECEVAIT DE LA COURSE CONTINUE. La séance gardait le type « Endurance »
    //    et un texte libre (« cours deux minutes, marche une minute… ») que rien ne lisait :
    //    l'écran disait marche/course, la montre faisait courir 40 minutes d'affilée. Elle
    //    prend désormais le type et le texte du programme marche-course des débutants
    //    (`PLAN_T.mcAlternance`), que `etapesMarcheCourse` (lib/watch/intervals) transforme
    //    en étapes : 2 min de course, 1 min de marche, encadrées de 5 min de marche.
    if (walkRunAdvised) {
      for (const { i } of faciles) {
        if (versVelo.has(i)) continue;
        const total = minutesDe(out[i]);
        // Sans durée connue (ni distance ni allure), huit répétitions : 34 minutes en tout.
        const reps = total == null ? 8 : Math.min(20, Math.max(4, Math.round((total - 2 * MARCHE_ENCADRANTE_MIN) / 3)));
        out[i] = reecrire({ ...out[i], type: "Marche/course" }, (l) => ({
          title: PLAN_T[l].marcheCourseTitre,
          detail: PLAN_T[l].mcAlternance(reps, 2, 1),
          why: PLAN_T[l].marcheCourseWhy,
          tags: [PLAN_T[l].tags["Endurance"], PLAN_T[l].tags["Z1"]],
        }));
      }
    }
    return out;
  }

  /**
   * ── LE RENFORCEMENT DE SECOURS ─────────────────────────────────────────────
   *
   * ⚠️ IL DISPARAISSAIT CHEZ CEUX QUI EN ONT LE PLUS BESOIN. L'étape 6 cherche un jour
   * LIBRE — `isFree`, c'est-à-dire un jour où rien n'a été posé. Or à ce stade le repos
   * l'est déjà, comme séance à part entière. Un coureur qui court sept jours sur sept
   * n'avait donc plus un seul créneau : mesuré, 0 renfo sur un profil élite à 70 km,
   * alors que c'est précisément le profil le plus exposé à la blessure. Le commentaire
   * de l'étape 6 annonçait pourtant l'inverse — « 30 min à la maison restent possibles
   * un jour de repos de course ».
   *
   * Quand aucun jour n'est libre, le renforcement se pose donc EN SECOND sur un footing
   * facile — ce que fait tout coureur à haut volume : de la force après une sortie
   * facile, jamais la veille d'une séance dure.
   *
   * ⚠️ Trois interdits maintenus : pas la veille d'un jour dur (jambes lourdes le jour J,
   * force non assimilée), pas sur la sortie longue, pas un jour de repos complet — ce
   * repos-là est prescrit, pas une case vide.
   */
  /**
   * Le plan ne peut pas toujours atteindre la cible : avec deux jours disponibles et
   * 68 km visés, les plafonds de sécurité (un footing ne dépasse pas 85 % de la sortie
   * longue) plafonnent la semaine à 16 km. Ce n'est pas un défaut de calcul — c'est
   * physique. Le défaut serait de le TAIRE : l'athlète lit un plan complet et se
   * demande ensuite pourquoi il ne progresse pas.
   */
  function annoncerEcart(semaineNue: PlanDay[]): PlanDay[] {
    // L'OBJECTIF HORS DE PORTÉE SE DIT À LA PREMIÈRE SÉANCE (26/12/2026) : 40 minutes visées, forme pour 48, et rien dans le plan.
    const e = ctx.allureCourse?.ecart, o = ctx.objective;
    const premiere = e && o?.targetTime && raceIdx < 0 ? semaineNue.findIndex((d) => !/Repos|Renfo/i.test(d.type)) : -1;
    const jours = premiere < 0 ? semaineNue : semaineNue.map((d, i) => i !== premiere ? d : {
      ...d, why: `${d.why ?? ""}${noteObjectif("fr", o!.targetTime, e!)}`,
      i18n: Object.fromEntries(Object.entries(d.i18n ?? {}).map(([l, t]) => [l, t ? { ...t, why: `${t.why ?? ""}${noteObjectif(l as Lang, o!.targetTime, e!)}` } : t])) as PlanDay["i18n"],
    });
    // ⚠️ NE PAS LIRE LES KILOMÈTRES DANS LA PROSE. Premier jet : une regex sur le texte
    // des séances. En semaine de course, elles sont décrites en MINUTES (« 30 min de
    // footing ») — la somme tombait à zéro et le constat annonçait « 0 km sur 60 visés ».
    // Le crash-test du projet l'a attrapé. On additionne ce qu'on a RÉELLEMENT posé.
    const prescrits = (longIdx >= 0 ? longRunKm : 0)
      + qualityKept.length * QUALITY_KM + matinsSeuilKm
      + distances.reduce((a, b) => a + b, 0);
    // Semaine de course : le volume n'est plus le sujet, l'affûtage le réduit exprès.
    // Et une somme nulle veut dire « je ne sais pas mesurer », pas « il n'a rien couru ».
    // Des jours bloqués : l'écart est voulu, et « ajoute un jour » dirait le contraire de ce qu'il a demandé.
    const ecart = raceIdx >= 0 || ctx.joursBloques?.length || ctx.coupeeParDepart || !(prescrits > 0) ? null : manqueDeVolume(prescrits, targetKm - retireSaut);
    if (!ecart) return jours;
    const i = jours.findIndex((d) => !/Repos|Renfo/i.test(d.type));
    if (i < 0) return jours;
    const jour = jours[i];
    // ⚠️ NE PAS ACCUSER LE MAUVAIS COUPABLE. Le premier jet blâmait le nombre de jours
    // disponibles ; or sur un athlète à 7 jours disponibles, le manque venait de la
    // sortie longue RÉDUITE pour cause de fatigue, qui rabote aussi les footings
    // (plafonnés à 85 % d'elle). Deux causes, deux messages — et dans le second cas
    // l'écart n'est pas un problème à corriger, c'est la décision d'entraînement.
    // Troisième cause : la borne de `sautSortie`, citée dès qu'elle a VRAIMENT retiré des kilomètres, sans prétendre être la seule
    // cause. Deviner « ce que ferait la semaine sans elle » s'est trompé dans les deux sens (relectures du 22/12/2026) : « ajoute un
    // jour » à un coureur en reprise, ou la borne accusée sur un plan qu'elle ne touchait pas. Au rouge, c'est l'alerte qui compte.
    const borne = ctx.readiness.level !== "rouge" && (longIdx >= 0 && borneDecide
      || rawEasy > easyCapSansBorne && easyCapSansBorne < Math.min(easyCapAvantSaut, footingMax ?? Infinity));
    const allegee = longueRaccourcie || ctx.weekPlan.eased || ctx.cycle.taper || ctx.readiness.level !== "vert";
    // Les jours où il court, pas ses jours libres : « avec 7 jours disponibles, ajoute un jour » ne voulait rien dire.
    const joursCourus = new Set(jours.filter((d) => !/Repos|Renfo/i.test(d.type)).map((d) => d.date)).size;
    const note = (l: Lang) => (borne ? PLAN_T[l].manqueVolumeBorne(nRaw(ecart.prescritKm, l), nRaw(ecart.cibleKm, l)) : allegee
      ? PLAN_T[l].manqueVolumeAllege(nRaw(ecart.prescritKm, l), nRaw(ecart.cibleKm, l))
      // Au retour d'un arrêt, « ajoute un jour » contredit la reprise, même avec sept jours libres (relectures du 22/12/2026).
      : ctx.weekPlan.enRetour ? PLAN_T[l].manqueVolumeRetour(nRaw(ecart.prescritKm, l), nRaw(ecart.cibleKm, l))
      : PLAN_T[l].manqueVolume(nRaw(ecart.prescritKm, l), nRaw(ecart.cibleKm, l), nRaw(joursCourus, l)));
    const i18n = { ...(jour.i18n ?? {}) } as Partial<Record<Lang, PlanDayText>>;
    for (const l of AUTRES_LANGUES) {
      const t = i18n[l];
      if (t) i18n[l] = { ...t, why: `${t.why ?? ""}${note(l)}` };
    }
    jours[i] = { ...jour, why: `${jour.why ?? ""}${note("fr")}`, i18n };
    return jours;
  }

  function sortir(jours: PlanDay[]): PlanDay[] {
    if (jours.some((d) => d.type === "Renfo")) return jours;

    const dur = new Set(jours.filter((d) => /VMA|Seuil|Sp[ée]cifique|Allure|C[oô]te|Sortie longue/i.test(d.type)).map((d) => d.date));
    const veilleDeDur = (date: string) => {
      const d = new Date(date + "T00:00:00Z");
      d.setUTCDate(d.getUTCDate() + 1);
      return dur.has(d.toISOString().slice(0, 10));
    };
    // ⚠️ NE JAMAIS GREFFER LE RENFO SUR UN JOUR DÉJÀ DOUBLÉ. `sortir` passe APRÈS la
    // pose des doubles séances : un jour scindé matin + soir a déjà son créneau du soir
    // occupé par un footing. Sans ce garde-fou, l'athlète recevait TROIS séances le même
    // jour, dont deux annoncées au même moment — « Footing en endurance (soir) » ET
    // « Renforcement musculaire », impossibles à faire toutes les deux. Constaté sur le
    // scénario « doubles autorisés, gros volume » : 3 séances le 2 septembre.
    const joursDoubles = new Set(jours.filter((d) => d.moment === "matin").map((d) => d.date));
    const hote = jours.find((d) => d.type === "Endurance" && d.moment !== "matin"
      && !joursDoubles.has(d.date) && !veilleDeDur(d.date));
    if (!hote) return jours;

    // Après la course de la semaine : le renfo de récupération, sans sauts (voir plus haut).
    const apresLaCourse = raceIdx >= 0 && hote.date > iso(dates[raceIdx]);
    // Et pendant toute la récupération d'une course courue, phase « reprise » comprise : la séance légère
    // contient des bondissements, absents alors du renforcement principal (`@HeadCoach`, 22/12/2026).
    const recuperation = apresLaCourse || ctx.recuperation != null || !!ctx.gardes?.course;
    // « À l'approche de la course » ne se dit que si une course approche (22/12/2026 : le texte
    // d'affûtage sortait à J−75, le reste de l'année aussi).
    const courseProche = raceIdx >= 0 || ctx.cycle.taper;
    const rendu = (l: Lang): PlanDayText => ({
      title: PLAN_T[l].renfoTitre,
      // ⚠️ La version ALLÉGÉE, volontairement. Ce renforcement-là s'ajoute à un footing
      // le même jour : y mettre de la force lourde ferait deux séances dures en une
      // journée, ce que le plan passe son temps à éviter ailleurs.
      detail: (recuperation ? PLAN_T[l].renfoRecup : ctx.renfoSansSaut ? PLAN_T[l].renfoSansSaut : ctx.renfoDebutant ? PLAN_T[l].renfoDebutant : ctx.weekPlan.repriseArret ? PLAN_T[l].renfoSansSaut : courseProche ? PLAN_T[l].renfoAffutage : PLAN_T[l].renfoLeger) + gardeDouleur(l),
      why: PLAN_T[l].renfoWhy,
      tags: [PLAN_T[l].tags["Renfo"], PLAN_T[l].tags["Prévention"]],
    });
    const renfo: PlanDay = {
      date: hote.date, type: "Renfo", moment: "soir",
      ...rendu("fr"),
      i18n: Object.fromEntries(AUTRES_LANGUES.map((l) => [l, rendu(l)])) as Partial<Record<Lang, PlanDayText>>,
      confirmed: hote.confirmed,
    };
    return [...jours, renfo].sort((a, b) =>
      a.date.localeCompare(b.date) || (a.moment === "matin" ? -1 : b.moment === "matin" ? 1 : 0));
  }
}
