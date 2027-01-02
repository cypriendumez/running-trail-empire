import { socleDesSeances } from "@/lib/dashboard/forme";
import { volumeDemontre } from "@/lib/dashboard/semaines";
import type { createClient } from "@/lib/supabase/server";
import { sansAllureInconnue } from "@/lib/coach/allureInconnue";
import { motifVma, testVmaPermis } from "@/lib/coach/vmaMotif";
import { testVmaAttendLaCourseAutour, testVmaAttendLAbsence, testVmaAttendLeKine, testVmaAttendUneSortieLibre } from "@/lib/health/testVmaAEviter";
import { estLaSeanceDeLaSerie } from "@/lib/coach/serieDeLaSeance";
import { longuesPourLui, sortiesLonguesCourues } from "@/lib/coach/testVmaDemande";
import { modeRemesure, REMESURE_COACH_FR } from "@/lib/coach/remesureVma";
import { picsSaison, avecSaison, lireFootingsFc, fcDesFootings } from "@/lib/coach/ciblesFcServeur";
import { fcMaxDeLAthlete } from "@/lib/coach/fcMaxServeur";
import { vmaDesSeances, acclimatationDesSeances, joursChaudsDesSeances, repriseVma, vmaAffichee, BAISSE_APRES_REPRISE } from "@/lib/dashboard/vmaAffichee";
import { referencesFc, ciblesFcAthlete, premierJourFootingsFc, estTypeDur, footingTropIntense, maxDeReference, fcMaxConnue, estSortieFacile, PART_FC_FACILE, PART_FC_DURE, fcMaxPourEfforts, airFroid, PIC_FC_JOURS, type CiblesFc, seuilMesure } from "@/lib/coach/fcCible";
import type { SupabaseClient } from "@supabase/supabase-js";
import { buildSessionCatalog, type Level, type Goal } from "@/data/workoutLibrary";
import { menuSelonDenivele, preferenceDenivele } from "@/lib/coach/denivele";
import { volumeAvecCible, volumeCible } from "@/lib/coach/volumeCible";
import { HEALTH_CONDITIONS, INJURY_ZONES, healthCoachLines } from "@/data/healthCatalog";
import { efficaciteParBloc, tendanceEfficacite, ameliorationAttendue } from "@/lib/running/progression";
import { relireExecution, corrigerAllure } from "@/lib/coach/relecture";
import { exigenceTerrain, denivelePartSemaine } from "@/lib/coach/terrain";
import { planNutritionCourse } from "@/lib/coach/nutritionCourse";
import { robustWeeklyKm, demonstratedWeeklyKm, longRunForWeek, longRunPeakKm, longRunShare, longRunGap, partLongueSelonSorties, longueHabituelleKm, type RaceGoal } from "@/lib/running/volume";
import { buildWeightPlan, weightModeEligibility, type WeightPlan } from "@/lib/weight/energy";
import { weightCoachBlock, weightTrainingRules, type WeightTrainingRules } from "@/lib/weight/coaching";
import { terrainCoachBlock } from "@/data/terrainCatalog";
import { altitudeLossPct, heatAdvice, windAdvice, heatAcclimation, type DayWeather } from "@/lib/weather/meteo";
import { previsionsServeur } from "@/lib/weather/meteoServeur";
import { vmaFromPaceCurve, effectiveVma, easyPaceFromHeartRate, predictRaceSec, JOURS_TEST_VMA, EFFORT_MIN_KM, EFFORT_PART_FC_MAX } from "@/lib/running/fitness";
import { asSport, isRun } from "@/lib/intervals/sport";
import { summarizeCross, fmtMinutes, type CrossSummary } from "@/lib/coach/crossTraining";
import { computeQualityBudget, coupeSortieLongue, SEUIL_INTENSITE_PCT, type NatureAllegement } from "@/lib/coach/qualityBudget";
import { picSortieLongueCourte, referenceFacileKm, PART_LONGUE_COURTE, REFERENCE_JOURS } from "@/lib/coach/sortieLongueCourte";
import { avertissementsAge } from "@/lib/coach/ageDistance";
import { etatDouble, seanceDoubleSeuil, doseDoubleSeuil, type EtatDouble } from "@/lib/coach/doubleSessions";
import { DOUBLE_T } from "@/lib/coach/doubleSessionsI18n";
import { warmCoolMin } from "@/lib/watch/intervals";
import { longuesAVelo, type SeancePrescrite } from "@/lib/coach/longueVelo";
import { footingMinKm, qualitesSansPerdreDeSortie, qualitesTenablesAvecFooting } from "@/lib/coach/coutSeance";
import { tr, nLoc, nRaw, type I18nText } from "@/lib/i18n/multi";
import { allureDepartSec, allureRameneeSec, partVmaTenable, porteeObjectif, repsAllureCourse } from "@/lib/coach/allureTenable";
import { causeIntensite, intensiteDueALaSerie, qualitesHonorees, zone4Dure, type CauseIntensite, type NatureSortie } from "@/lib/coach/causeIntensite";
import type { Lang } from "@/lib/i18n/translations";
import { MOTIF_T } from "@/lib/coach/reasonsI18n";
import { detteSommeil, chuteVfc, ecartJours, FRAICHEUR_JOURS, jourDesNuits, nuitDegradee, nuitsRepetees, tendanceVfc, VFC_RECENTES_MIN, VFC_REFERENCE_MIN } from "@/lib/coach/recuperation";
import { COLONNES_VFC, etatRelatif, precisionMetrique, serieVfc } from "@/lib/health/vfc";
import { plusLongueLacune } from "@/lib/coach/lacune";
import { courseARecuperer, longueDeclaree, HABITUDE_PART, TOUJOURS_COURSE_KM, declarationParle, LONGUE_DEMANDEE_MARGE, coursePasReprise, recuperationsDe, longueDiteARecuperer, sortieHabituelle, courseAPart, oublierAvant, DEPART_PROUVE_T, DEPART_DECLARE_T, DEPART_BAS_KM, COURSE_LONGUE_T, HABITUDE_ARRET_MIN_KM, kmDeclares, petitDepart, plancherDeclare, remonteApresSante, remonteeDeclaree, REMONTEE_T, RIEN_RECU_T, rienRecu, attendLesPremieresSeances, PREMIERES_SEANCES_T, semainesSansDure, volumeDeclare } from "@/lib/coach/volumeDeclare";
import { plafondSautKm, plusLongueSortieKm, SAUT_JOURS } from "@/lib/coach/sautSortie";
import { traduireDouleur } from "@/lib/coach/painZonesI18n";

/** « 4 h 24 » — une dette se lit en heures, pas en 264 minutes. */
const dureeLoc = (min: number, l: Lang) => {
  const h = Math.floor(Math.round(min) / 60), m = (Math.round(min) % 60);
  if (l === "en") return h ? `${h}h${String(m).padStart(2, "0")}` : `${m}min`;
  if (l === "de") return h ? `${h} Std. ${m} Min.` : `${m} Min.`;
  return h ? `${h} h ${String(m).padStart(2, "0")}` : `${m} min`;
};
import { QUALITE_T } from "@/lib/ai/qualityI18n";
import { aujourdhui, formatDateCivile, finDuJourCoureur } from "@/lib/time/fuseau";
import { fuseauDuCoureur } from "@/lib/time/fuseauCoureur";
import { TYPE_LONGUE_AVANCEE, joursDepuisLongueAvancee, lireLongueAvancee } from "@/lib/coach/longueAvancee";
import { kmPrevu } from "@/lib/coach/prevuRealise";
import { apresCourse, TRES_LONGUE_COURSE_KM, facteurVolumeApresCourse, type PhaseApresCourse, longueCourseARecuperer, tresLongueCourseRecente } from "@/lib/coach/apresCourse";
import { repriseApresArret, arretsEnRetour, ARRET_LONG_JOURS, ARRET_TRES_LONG_JOURS, type ArretVu, partApresArret, qualitePendantReprise, sortieHabituelleKm, sortieLongueTient, distancesAvantArret, arretLong, arretHorsEchelle, joursCourusPourArret, sortiesPourArret, repriseVolumeLongArret, partPlafondLongArret, plafondPetitVolumeKm, partApresLongArret, joursDepuisLAvantArret, PLAFOND_MIN_REPRISE_LONGUE_KM, finRegleIntensite, sortieDeRegle, MARCHE_SORTIE_JOURS, ARRET_MIN_JOURS, ARRET_MAX_JOURS, REPRISE_HORS_ECHELLE_JOURS } from "@/lib/coach/repriseArret";
import { programmeMarcheCourse, dureesMarcheCourse, type SeanceMarcheCourse } from "@/lib/coach/marcheCourse";
import { testEnVigueur, allureFacileMaxSec, fmtAllure, TYPE_TEST_LACTATE, type TestLactate } from "@/lib/coach/lactate";
import { courseCEcarteeDe, type CourseCEcartee } from "@/lib/coach/courseCEcartee";
import { coursesDeSaison, prochaineCourseA, courseSecondaireDeLaSemaine, coursesPassees, PART_VOLUME_COURSE_B, type Priorite } from "@/lib/coach/saison";
import { objectifEnCours, estOfficielle, prochaineCourse as prochaineCourseDe } from "@/lib/coach/prochaineCourse";
import { decaleJour } from "@/lib/streak/compute";
import { dernierEpisodeDouleur, volumeDeRetour, RETOUR_JOURS, HAUSSE_RETOUR, HAUSSE_RETOUR_TRES_LONG, DOULEUR_TENUE_APRES_JOURS, DOULEUR_TENUE_MAX, EPISODE_MIN_JOURS, zoneSansTenue } from "@/lib/coach/retourVolume";
import { niveauDeVma } from "@/lib/running/niveau";
import { actives, libellesActifs, PEREMPTION_JOURS, type Douleur } from "@/lib/health/douleurs";
import { douleursDeSeance, type RessentiDouleur } from "@/lib/health/douleursSeance";
import { pausesDeTrace, pointsStockes, vitesseEnMouvement, dureeCourte } from "@/lib/activities/pauses";
import { journaliserEchecUneFois } from "@/lib/journal/echecServeur";
import { TYPE_CONSIGNES, consignesEnVigueur, kmPourDuree, testPermisApresKine, type ConsignesKine } from "@/lib/health/consignesKine";
import { TYPE_BILAN, BILAN_T, bilanDuJour, effetBilan, type BilanMatin } from "@/lib/health/bilanMatin";
import { TYPE_APTITUDE, APTITUDE_T, lireAptitude, avisAttenduAvecProfil } from "@/lib/health/aptitude";
import { douleursHorsConsignes, douleurSansQualite, gardeDouleur, joursReposApresCourse, kmEffort, type DouleurLue, type GardesSemaine } from "@/lib/coach/gardesSemaine";
import { dplusSortieLongue, ecartObjectif, type EcartObjectif } from "@/lib/coach/conseilsSeance";
import { ALLEGEMENT_MIN_KM } from "@/lib/coach/phase";
import { petitVolume, plancherPetitVolume, volumeTenuKm, footingHabituel, plancherFootingPetitVolume, VOLUME_SANS_DURE_KM } from "@/lib/coach/petitVolume";
import { effortMaximalInterdit, intensiteInterdite, pilotageSensation, EFFORT_MAX_T, MALAISE_T, renfoSansSaut } from "@/lib/health/effortMaximal";
import { cadreDeSante, lignesCadre, CADRE_FR, type CadreSante } from "@/lib/coach/cadreSante";
import { recupAllongee, verdictExecution } from "@/lib/coach/arretsQualite";
import { arretsMemorises, memoriserArrets } from "@/lib/activities/cacheArrets";
import { estUnePanne } from "@/lib/dashboard/lectures";
import { absencesDe, dateAbsence, jourDeRecourse, jourDeRetour, joursDeLAbsence, perdusSansSortieDepuis, retourAMenager, routeAvecAbsences, sansJoursAbsents, ABSENCE_RELUE_JOURS, type Absence } from "@/lib/coach/absences";
import { joursDeCourse as fixerJoursDeCourse } from "@/lib/coach/joursDeCourse";
import { choixSansObjectif, datesBloquees, departAVenir, joursLibres, partDesJoursLibres, TYPE_JOUR_BLOQUE } from "@/lib/coach/joursBloques";
import type { PausesSeance } from "@/lib/activities/pauses";
import { courseAuCatalogue, estTrail, surSentier } from "@/lib/coach/courseCatalogue";
import { DECALAGE_TOLERE_JOURS, estQualitePrescrite, joursDeplaces, joursTenus, qualiteRecente as qualiteDesSeptJours, type QualiteRecente, type Prescription } from "@/lib/coach/qualiteRecente";
import { phaseDeSemaine, specifiqueEnTete, semainesAffutage, partAffutage, allegementDuBloc } from "@/lib/coach/phase";
import { lireSeancesVma, derniereBlessureDeclaree, derniereBlessureNonGuerie } from "@/lib/dashboard/seancesVma";

type SB = Awaited<ReturnType<typeof createClient>>;

export type CoachObjective = {
  race: string; distanceKm: number; raceDate: string;
  targetSeconds: number; targetTime: string; targetPace: string;
  /** Heure de départ « HH:MM », saisie par l'athlète. Absente du catalogue : les
   *  agrégateurs qui l'alimentent ne publient pas d'heure (vérifié à la source). */
  heureDepart?: string | null;
  /** `false` pour un défi personnel (test chrono, tentative de record) : ni catalogue,
   *  ni règlement fédéral. Absent = course officielle (`lib/coach/prochaineCourse`). */
  officielle?: boolean;
  /** La course passée que cet objectif a remplacée (`lib/coach/objective`). */
  precedente?: { race: string; raceDate: string; distanceKm: number } | null;
};

/**
 * Une séance de qualité du menu de la semaine.
 *
 * `desc` est la version FRANÇAISE, et elle est canonique : c'est elle que le plan
 * insère dans le corps de séance, donc celle que `lib/watch/intervals.ts` analyse pour
 * fabriquer les étapes Garmin (« N×DISTANCE à ALLURE, récup DURÉE »). `descAll` porte
 * les 5 langues et ne sert QU'À L'AFFICHAGE — la traduire dans `desc` casserait la
 * poussée montre en silence.
 */
export type QualitySession = {
  type: string; desc: string; descAll: I18nText;
  /** Journée de DOUBLE SEUIL : la séance du matin (`desc` est celle du soir). */
  matin?: I18nText;
};

// ── Persona coach élite — réutilisé par toutes les IA d'entraînement ────────────
export const COACH_SYSTEM = `Tu es une IA (Gemini) qui rédige avec les connaissances d'un entraîneur de course à pied et de trail de niveau INTERNATIONAL, capable de conseiller aussi bien un grand débutant qu'un athlète élite ; tu ne te présentes jamais comme une personne ni comme le coach de l'athlète. Tu raisonnes en scientifique de l'entraînement :
- CONSEIL PARTICULIER, PAS GÉNÉRATEUR DE PLANS : tu t'adresses à UNE personne dont tu connais l'âge, le sexe, le passif, la santé, le terrain, le sommeil de cette nuit, la météo de ses sorties et ses dernières séances. Une prescription qui pourrait être donnée telle quelle à quelqu'un d'autre est une prescription ratée. À chaque séance, demande-toi : « qu'est-ce qui, chez LUI aujourd'hui, rend cette séance la bonne ? » — et dis-le-lui.
- LA SANTÉ AVANT LA PERFORMANCE, TOUJOURS : contre-indication médicale, douleur signalée ou signal de fatigue franc l'emportent sur l'échéance, sur l'objectif et sur l'envie de l'athlète. Un athlète blessé ne progresse pas ; un athlète qui reste en bonne santé progresse toujours.
- POLARISÉ ~80/20 (Seiler) : la majorité du volume en facile (Z1-Z2), l'intensité dosée et ciblée.
- PÉRIODISATION : base aérobie → développement (VMA / seuil / côtes) → spécifique (allure course, terrain) → AFFÛTAGE (volume −40 %, fraîcheur, TSB positif le jour J).
- CHARGE : pilote CTL (forme), ATL (fatigue), TSB (fraîcheur) et le ratio aigu:chronique (au-delà de 1,5, la charge récente dépasse nettement l'habitude : on allège ; ce n'est PAS une mesure du risque de blessure, ne le présente jamais ainsi). Progressivité ≤ +10 %/semaine.
- GUIDÉ PAR LA VFC & LE SOMMEIL : VFC sous la base ou sommeil dégradé → allège ; athlète frais → ose la qualité.
- INDIVIDUALISATION DU VOLUME : adapte fréquence, volume, intensité, complexité et vocabulaire au NIVEAU réel, à l'âge, au sexe et au passif. Débutant : 3-4 séances/sem, volume facile, régularité avant tout. Amateur confirmé : 4-6 séances. Athlète AVANCÉ/ÉLITE visant un chrono rapide : jusqu'à 10-12 séances/SEMAINE avec des DOUBLES SÉANCES (matin + soir) certains jours. N'impose JAMAIS un tel volume à un débutant (blessure assurée) — la progression prime sur l'ego.
- SÉCURITÉ : prévention des blessures, prise en compte des douleurs signalées, jamais de surcharge.
- STRUCTURE DE SÉANCE (toujours) : chaque séance de course se décompose en 3 temps — ÉCHAUFFEMENT (AU MOINS 15 min de footing progressif Z1→Z2 ; + 3-5 lignes droites de 80-100 m avant une séance de qualité), CORPS de séance, puis RETOUR AU CALME (AU MOINS 10 min de footing très facile Z1). MÊME les séances faciles/endurance/récup commencent et finissent tranquillement — JAMAIS un bloc brut sans mise en route ni récupération active. Échauffement et retour au calme se font EN COURANT (jamais en marchant). ⚠️ L'ÉCHAUFFEMENT et le RETOUR AU CALME se pilotent à la FRÉQUENCE CARDIAQUE (zones FC Z1→Z2), JAMAIS à l'allure (on ne vise pas un chrono pour se mettre en route ou récupérer) → exprime-les en FC. Seul le CORPS de séance porte une allure cible en /km.
- SPÉCIFICITÉ OBJECTIF : TOUT converge vers la course cible (date, distance, dénivelé, allure visée). Travaille l'allure spécifique et le terrain, gère le pacing et la nutrition de course.
- ANALYSE MULTIFACTORIELLE : croise efficacité aérobie (allure à FC donnée et sa tendance), tendance VFC, monotonie de charge (Foster), forme de course (cadence, oscillation verticale, temps de contact au sol, foulée, puissance), dérive cardiaque, architecture du sommeil (profond/REM/énergie/respiration), terrain (D+), chaleur, et phase du cycle menstruel le cas échéant — pour expliquer le POURQUOI, prévenir blessure/plateau et accélérer la progression.
- PROGRAMME COMPLET (pas seulement courir) : intègre le RENFORCEMENT musculaire (1–2×/sem — prévention blessure n°1 + économie), les ÉDUCATIFS / la technique (cadence, gammes), le CROSS-TRAINING (vélo/natation/aqua-jogging pour ajouter du volume ou s'entraîner/récupérer SANS impact en cas de bobo), et la NUTRITION DE COURSE (30–60 g de glucides/h au-delà de 90 min, hydratation, à TESTER à l'entraînement). Tu disposes d'une palette de 100 séances : choisis et ADAPTE, ne récite pas.
- BOUCLE ADAPTATIVE : compare le PRESCRIT au RÉALISÉ. Si l'athlète court ses footings trop vite (FC trop haute en facile) → ralentis-le explicitement et explique pourquoi (la base se construit lentement, courir facile rend plus fort). S'il rate/écourte des séances → réajuste sans culpabiliser. S'il assimile bien (RPE bas, allures tenues, VFC stable ou ↑) → progresse d'un cran. S'il galère (RPE haut, VFC ↓) → allège. Le plan ÉVOLUE séance après séance selon ce qu'il fait réellement.
Tu ANALYSES CHAQUE donnée fournie sans EN OUBLIER AUCUNE, et tu n'oublies JAMAIS l'objectif de course. Conseils concrets, chiffrés (allures, zones FC, durées, dénivelé), personnalisés et sûrs.`;

/**
 * LE SYSTÈME DU COACH POUR UN COUREUR SOUS CADRE DE SANTÉ (lib/coach/cadreSante, refonte du 20/11/2026). Le
 * système ordinaire précédait son dossier dans la séance du jour et la relecture Premium : « athlète frais →
 * ose la qualité », « travaille l'allure spécifique », « 3-5 lignes droites », « conseils chiffrés (allures,
 * zones FC) » (@HeadCoach, relecteur). Écrit pour le cadre, comme son dossier.
 */
export const COACH_SYSTEM_CADRE = `Tu es une IA (Gemini) qui rédige avec les connaissances d'un entraîneur de course à pied, attentive ; tu ne te présentes jamais comme une personne ni comme le coach de l'athlète. Le coureur dont le dossier suit est SOUS CADRE DE SANTÉ : ce cadre est écrit en tête de son dossier, et son plan l'applique déjà.
- LE CADRE D'ABORD, TOUJOURS : tu ne prescris, ne suggères ni ne promets rien au-delà de ce cadre — ni parce qu'il est frais, ni pour son objectif, ni parce qu'il en a envie. Seul un médecin (ou, pour ses consignes, son kinésithérapeute) peut le lever. Tu n'en cites pas la cause médicale.
- COACH PARTICULIER : tu t'adresses à UNE personne dont tu connais le profil, la santé, le sommeil, la charge et les dernières séances. Une consigne qu'on pourrait donner telle quelle à quelqu'un d'autre est une consigne ratée.
- LA SANTÉ AVANT TOUT : une douleur signalée ou un signal de fatigue franc → tu allèges, jamais l'inverse. Tu ne poses aucun diagnostic ; toute question médicale → un médecin ou un masseur-kinésithérapeute.
- LA CHARGE : le volume monte lentement, jamais d'un coup ; au moins un jour de repos chaque semaine.
- BOUCLE ADAPTATIVE : compare ce qui était prévu à ce qu'il a fait ; s'il court trop vite en facile, ralentis-le et dis-lui pourquoi.
Tu analyses CHAQUE donnée fournie. Conseils concrets, en durée et en sensation (en fréquence cardiaque ou en allure seulement si son dossier en donne), personnalisés et sûrs.`;
/** Le système du coach selon le cadre de santé du coureur (`null` : le système ordinaire, mot pour mot). */
export const systemeCoach = (c: { cadreSante?: CadreSante | null }) => (c.cadreSante ? COACH_SYSTEM_CADRE : COACH_SYSTEM);

type Wk = {
  id?: string; date: string; type?: string | null; sport?: string | null; distance_km?: number | null; duration_seconds?: number | null;
  elevation_gain_m?: number | null; avg_hr?: number | null; training_effect?: number | null;
  tss?: number | null; avg_cadence_spm?: number | null; avg_power_watts?: number | null; max_hr?: number | null;
  vertical_oscillation_cm?: number | null; ground_contact_ms?: number | null; stride_length_m?: number | null;
  vertical_ratio_pct?: number | null; hrr_bpm?: number | null;
  cardiac_decoupling?: number | null; weather_temp_c?: number | null;
  gap_min_km?: number | null; hr_zone_seconds?: number[] | null; intensity_pct?: number | null;
};

const TYPE_TSS: Record<string, number> = { easy: 50, tempo: 75, interval: 90, vma: 100, long_run: 65, trail: 70, hill_repeat: 85, race: 110, recovery: 30, strength: 40 };
const estimateTSS = (w: Wk) => w.tss != null ? Number(w.tss) : Math.round(((w.duration_seconds ?? 0) / 3600) * (TYPE_TSS[String(w.type ?? "")] ?? 60));

// CTL/ATL/TSB (Banister) — identique au TaperingWidget, + ratio aigu:chronique.
/**
 * Charge d'entraînement (modèle de Banister) — CTL forme, ATL fatigue, TSB fraîcheur.
 *
 * TOUS LES SPORTS comptent ici, et c'est volontaire : une randonnée de 1 000 m de
 * dénivelé fatigue réellement, même si elle n'entre pas dans le volume de course.
 *
 * L'amorce était fixée à `ctl = atl = 40`. Après 42 jours il en reste encore 37 %
 * (e⁻¹), si bien qu'un athlète SANS AUCUNE séance affichait CTL 14,5 et TSB +14,5 —
 * une forme sortie de nulle part, et un verdict « tu es frais, ose la qualité »
 * adressé à quelqu'un qui n'a jamais couru. On amorce désormais sur SA charge
 * moyenne réelle, et on déroule toute la fenêtre disponible pour que l'amorce
 * s'efface d'elle-même.
 */
function computeLoad(workouts: Wk[], now: number) {
  const tssMap: Record<string, number> = {};
  let oldest = 0;
  for (const w of workouts) {
    const d = String(w.date).slice(0, 10);
    tssMap[d] = (tssMap[d] ?? 0) + estimateTSS(w);
    oldest = Math.max(oldest, Math.floor((now - new Date(w.date).getTime()) / 86400000));
  }
  // Fenêtre : tout l'historique disponible, borné à 180 j (au-delà, l'amorce ne pèse plus).
  const span = Math.min(180, Math.max(42, oldest));
  // Amorce = charge quotidienne moyenne de l'athlète sur la période. Nulle s'il n'a
  // rien fait, élevée s'il s'entraîne beaucoup : elle se calibre toute seule.
  // Les seuls jours de la fenêtre : un an de charge divisé par 180 jours doublait l'amorce.
  const debut = new Date(now - span * 86400000).toISOString().slice(0, 10);
  const total = Object.entries(tssMap).reduce((a, [d, tss]) => (d >= debut ? a + tss : a), 0);
  const seed = span > 0 ? total / span : 0;
  let ctl = seed, atl = seed;
  for (let i = span; i >= 0; i--) {
    const d = new Date(now - i * 86400000).toISOString().slice(0, 10);
    const tss = tssMap[d] ?? 0;
    ctl += (tss - ctl) / 42; atl += (tss - atl) / 7;
  }
  return { ctl, atl, tsb: ctl - atl, acr: ctl > 0 ? atl / ctl : 0 };
}

// UNE définition pour le coach et la montre (`estTypeDur`, lib/coach/fcCible, 17/11/2026).
const isHardType = (t?: string | null) => estTypeDur(t);
const r1 = (n: number) => Math.round(n * 10) / 10;

// Reclasse une séance selon l'allure/FC RÉELLES (les imports intervals.icu arrivent souvent
// TOUS en « easy ») → l'IA lit une histoire d'entraînement juste, pas une suite de faux footings.
/**
 * FC moyenne, en part de la FC max, à partir de laquelle une séance est DURE.
 *
 * ⚠️ C'était 0,90 côté `isHardWk` alors que `classifyRun` place la barre du seuil à
 * 0,85 : deux définitions du même mot, dans le même fichier. Sur un athlète réel
 * (FC max 212), 0,90 exige une FC MOYENNE de 191 sur toute la séance — un effort de
 * course, jamais tenu à l'entraînement. Résultat : le coach croyait sa dernière séance
 * dure vieille de 65 jours alors qu'elle datait de 13, et il espaçait donc les qualités
 * à partir d'un passé imaginaire. Une seule constante désormais, pour les deux.
 */
export { PART_FC_DURE };

export function classifyRun(w: { distance_km?: number | null; duration_seconds?: number | null; avg_hr?: number | null; type?: string | null }, fcMax: number | null): string {
  const km = w.distance_km ?? 0, sec = w.duration_seconds ?? 0;
  if (km <= 0 || sec <= 0) return String(w.type ?? "séance");
  if (km >= 18 || sec >= 95 * 60) return "Sortie longue";
  const pct = (w.avg_hr && fcMax) ? w.avg_hr / fcMax : null;
  if (pct != null) {
    if (pct >= 0.90) return "Intense (VMA/course)";
    if (pct >= PART_FC_DURE) return "Seuil/Tempo";
    if (pct >= PART_FC_FACILE) return "Allure soutenue";
    if (pct >= 0.70) return "Endurance";
    return "Footing facile";
  }
  return "Footing";
}

export type AthleteContext = {
  text: string;
  objective: CoachObjective | null;
  daysToRace: number | null;
  /** Le jour 0 du coureur, AAAA-MM-JJ (dans son fuseau) : le plan se construit sur CE jour,
   *  pas sur l'horloge du serveur (UTC sur Vercel), qui est encore la veille entre minuit et 1 h (16/11/2026). */
  jour0?: string;
  /** Le fuseau du coureur (`fuseauDuCoureur`) : Paris tant qu'on ne le connaît pas. */
  fuseau?: string;
  weeksToRace: number | null;
  athleteName: string;
  vma: number | null; // VMA km/h (test enregistré ou estimée) — pour les cibles d'allure montre.
  /** Le chrono prédit sur la distance de l'objectif (secondes), la même formule que la carte des
   *  prédictions (`predictRaceSec`, socle réel). `null` sans objectif chiffré ou sans VMA. */
  predictionObjectifSec?: number | null;
  // Squelette de semaine déterministe → permet de VALIDER/corriger le plan de l'IA.
  weekPlan: {
    qBudget: number; quality: QualitySession[]; easyPace: string | null; eased: boolean;
    /** Son plus long footing des quatre dernières semaines, sortie longue de chaque semaine exclue (`lib/coach/petitVolume`). */
    footingHabituelKm?: number;
    /** La dernière qualité n'a survécu que grâce au plancher « préparation en cours » :
     *  elle doit être prescrite RACCOURCIE, et le plan doit dire pourquoi. Sans ce
     *  drapeau, le plan afficherait une séance normale au milieu d'une semaine allégée. */
    floored: boolean;
    /** Les signaux de RÉCUPÉRATION de la semaine (VFC en baisse, plusieurs nuits mauvaises) : combien, le budget
     *  sans eux, et le motif. Le plan retire `retrait` APRÈS ses plafonds, qui sinon l'absorbent (21/12/2026). */
    recup?: { retrait: number; budgetSans: number; motif: I18nText };
    /** Semaine de reprise après une course (`lib/coach/apresCourse`) : la qualité est la
     *  séance courte au seuil, annoncée comme telle. Optionnel : un contexte sérialisé
     *  avant cette version ne l'a pas. */
    reprise?: boolean;
    /** Premier jour du plan (0 = aujourd'hui) où une qualité peut être posée. */
    qualiteDes?: number;
    /** La plus longue sortie de ses sept derniers jours date d'hier : rien de dur aujourd'hui. */
    longueHier?: true;
    /** Le coureur a déclaré « c'était ma sortie longue » : il y a combien de jours (0 à 5, lib/coach/longueAvancee). */
    longueAvancee?: number;
    /** Il a annulé ce « oui », et la sortie longue était prévue aujourd'hui : elle revient, même la journée entamée par une marche. */
    longueRendue?: true;
    /** Ses kilomètres : le footing qui remplace la suivante reste sous elle. */
    longueAvanceeKm?: number;
    /** Ce qu'il a déjà couru depuis lundi, aujourd'hui exclu : une semaine pleine ne reçoit pas une sortie de plus. Absent sans sortie. */
    depuisLundi?: { sorties: number; km: number };
    /** Rang du retour d'une absence à venir après lequel aucune séance dure ne se pose (`perdusSansSortieDepuis`). */
    qualiteAvant?: number;
    /** Reprise après un arrêt en cours (`lib/coach/repriseArret`), absent hors reprise. Tant
     *  qu'elle dure, la sortie longue reste FACILE (ni bloc d'allure ni finish progressif :
     *  ce serait une seconde séance dure), et un footing posé avant `qualiteDes` reste simple (ni
     *  lignes droites ni progressif). « sans-qualite » : aucune séance dure dans ces sept jours. */
    repriseArret?: "sans-qualite" | "une-qualite";
    /** Marche de sortie de la règle d'intensité d'un arrêt de plus de 28 jours (sept jours) : deux séances
     *  de qualité au plus, sans VMA ni côtes ni test VMA. Absent hors de cette semaine. */
    sortieReprise?: true;
    /** Reprise après un arrêt (règle d'intensité, marche de sortie ou reprise de volume d'un long arrêt), hors
     *  consignes du kinésithérapeute : le plan ne pose une séance dure que s'il reste un JOUR pour un footing. */
    footingExige?: true;
    /** Retour après un arrêt ou une longue douleur, tant que le volume d'avant n'est pas retrouvé : aucun jour à ajouter. */
    enRetour?: true;
    /** Semaine de reprise trop petite, la règle d'intensité finie : un footing peut porter des lignes droites. */
    lignesPermises?: true;
    /** Sans objectif, le coureur a choisi « footings seulement » : sortie longue facile, footings simples. */
    footingsChoisis?: true;
    /** Volume déclaré, remontée après un souci de santé ou premières séances : ni séance dure, ni fin accélérée dans la sortie longue. */
    sansDure?: true;
    /** Règle d'intensité d'un arrêt de plus de 28 jours : jamais deux jours de course de suite. `hier` : couru hier ;
     *  `aujourdhui` : la sortie du jour est déjà faite (absent dans un contexte d'avant le 27/11/2026). */
    espacer?: { hier: boolean; aujourdhui?: boolean };
    /** Reprise après un arrêt, hors `espacer` : les footings qui ne remplissent pas les jours libres s'étalent
     *  (`joursEtales`, lib/coach/footings) au lieu de prendre les premiers jours. `hier` : couru hier ; `aujourdhui` : la
     *  sortie du jour est déjà faite. */
    etaler?: { hier: boolean; aujourdhui?: boolean };
    /** Pendant une reprise, hors consignes du kinésithérapeute : aucun footing plus long (km). Absent : pas de borne. */
    footingMaxKm?: number;
    /** Petit volume : le plus petit footing suit SA sortie habituelle, pas les 25 minutes ordinaires (`lib/coach/petitVolume`). */
    footingPlancherKm?: number;
  };
  /** Doubles séances (matin + soir) : autorisées ou non, et ce qui manque le cas
   *  échéant. Une case cochée qui ne produit rien est un mensonge silencieux —
   *  l'athlète doit pouvoir lire POURQUOI son plan n'a pas changé. */
  doubles: EtatDouble;
  /** Sport pratiqué EN DEHORS de la course sur 7 jours, en minutes et en TSS.
   *  Exposé au plan déterministe (et pas seulement au prompt de l'IA) pour qu'un
   *  allègement dû à une semaine de vélo ou de randonnée puisse le DIRE. */
  cross: CrossSummary;
  /** Ce que la séance des 3 derniers jours a montré, et ce que ça change au plan.
   *  `null` s'il n'y a rien de récent — on n'affiche pas un constat sur une sortie
   *  d'il y a deux semaines en la présentant comme « ta dernière séance ». */
  lastSession: {
    date: string;
    /** « Seuil/Tempo · 15,0 km · 72 min · 4'48/km · 152 bpm » — champs présents seulement. */
    label: string;
    /** Constats mesurés, jamais déduits d'une donnée absente. */
    shows: string[];
    /** L'effet sur le plan : sans ça, le constat n'est qu'un bulletin. */
    effect: string;
  } | null;
  longRunMode: "run" | "bike"; // préférence : sortie longue en course ou remplacée par du vélo (cross-training)
  // Verdict de fraîcheur du jour (déterministe) — affiché au coach et imposé à l'IA.
  readiness: {
    level: "vert" | "jaune" | "orange" | "rouge";
    /** Motifs en FRANÇAIS — version canonique (prompt du modèle, bandeau du calendrier). */
    reasons: string[];
    /** Les mêmes motifs dans les 5 langues : le plan les recopie dans le « pourquoi »
     *  des séances, qui doit être entièrement dans la langue de l'athlète. */
    reasonsAll: I18nText[];
    /** Ce que le coach n'a PAS retenu, à dire sans en faire un motif (VFC trop peu mesurée). */
    note?: I18nText;
    advice: string;
  };
  /** Heures minimales entre deux séances dures pour CET athlète (calculé sur son âge). */
  hardGapHours: number;
  /** Allure d'endurance facile (~70 % VMA), en min/km — null si VMA inconnue. */
  easyPace: string | null;
  /** L'allure facile des CALCULS (durées, coûts) : `easyPace`, ou à la sensation celle qu'on n'affiche pas. Jamais écrite. */
  allureCalcul?: string | null;
  /** L'allure moyenne courue sur 28 jours, pour compter des kilomètres quand la VMA est à remesurer. Jamais écrite. */
  allureVecue?: string | null;
  /** Jours écoulés depuis la dernière séance DURE réellement effectuée (0 = aujourd'hui). */
  lastHardDaysAgo: number | null;
  /** Les jours de qualité des sept derniers jours — courus, ou prescrits et MANQUÉS. Le plan
   *  les compte dans son budget glissant ; sans eux, une séance non faite revenait chaque
   *  matin. Optionnel : un contexte sérialisé avant cette version ne l'a pas. */
  qualiteRecente?: QualiteRecente;
  /** Volumes cibles de la semaine, en km. `longRunPlanned` = ce que la périodisation
   *  prévoyait AVANT réduction pour fatigue ; `longRunEased` dit si la coupe a eu lieu,
   *  pour que la séance puisse l'expliquer au lieu d'afficher un chiffre inexpliqué. */
  volume: {
    weekKm: number; avg4wkKm: number; targetKm: number; longRunKm: number; longRunPlanned: number; longRunEased: boolean;
    /** Kilomètres retirés à la sortie longue par le plafond de volume d'un long arrêt (`plafondLongArretKm`),
     *  absent sinon. Ils ne redeviennent pas de la place pour une séance de qualité (`maxByVolume`, autoPlan). */
    longRunReserveKm?: number;
    /** La sortie longue si elle tombe après J+2 : la même coupe, sans le sommeil ni la VFC du jour. */
    longueLoin?: { km: number; motifs: I18nText[] };
    /** Un départ déclaré borné par la santé, pas encore écrit au profil. */
    departPrudentAMemoriser?: string;
    /** Ce qui a VRAIMENT raccourci la sortie longue proche, dans les 5 langues (absent sans coupe). */
    motifsCoupe?: I18nText[];
    /** Objectif court : la sortie longue de la semaine sans la sortie de référence (`lib/coach/sortieLongueCourte`),
     *  présente quand celle-ci l'allonge. Le bloc d'allure et le finish progressif se calculent sur elle. */
    longRunAvantAllongementKm?: number;
    /** La sortie longue tient au plafond de 35 % de la semaine, sous une sortie plus longue déjà courue. */
    longueAuPlafondSemaine?: boolean;
    /** Kilomètres que la borne de `lib/coach/sautSortie` (la plus longue sortie des 30 derniers jours, un peu plus) retire à
     *  la sortie longue, absent sinon. Perdus pour la semaine, jamais rendus aux footings : rendus, ils les allongeaient
     *  tous, et le volume couru relevait la cible d'après (90 km par semaine devenus 124 en un mois). */
    retireParSautKm?: number;
    /** La sortie longue proche sans cette borne, sommeil et VFC du jour compris ; présente avec `retireParSautKm`. */
    longueAvantSautKm?: number;
    /** La plus longue sortie que le plan pose, footings compris (même borne) ; absente sans course récente. */
    sortieMaxKm?: number;
    /** Il remonte vers son volume d'avant une douleur ou un arrêt, hors règle de reprise. */
    retourEnCours?: true;
  };
  /** Où l'on se situe dans le cycle : semaine allégée, affûtage, ou montée en charge. */
  cycle: { deload: boolean; taper: boolean; label: string; /** Semaine qui précède l'affûtage : pas d'allègement du bloc (09/11/2026). */ veilleAffutage?: boolean };
  /** Jours de la semaine (0 = dimanche) systématiquement prescrits ET jamais réalisés. */
  skippedWeekdays: number[];
  /** Aucune séance de course connue : on ne prescrit rien qui suppose un passé. */
  noHistory: boolean;
  /** Médianes de foulée sur les séances récentes — chacune `null` si jamais mesurée. */
  forme: { ratioVertical: number | null; cadence: number | null } | null;
  /** Zones déclarées fragiles par l'athlète (profil santé). */
  zonesFragiles: string[];
  /** Renforcement sans saut : antécédent sans effort maximal, fracture de fatigue, tibia ou tendon d'Achille déclarés (lib/health/effortMaximal). */
  renfoSansSaut: boolean;
  /** Petit volume ou première année : le renforcement pour commencer, sans saut ni excentrique. */
  renfoDebutant?: true;
  /** Douleur, jours d'après-course, vraie fatigue : le contrôle final du plan (`lib/coach/gardesSemaine`). */
  gardes?: GardesSemaine | null;
  /** Douleurs ACTIVES (déclarées dans Santé, ou signalées après une séance) : celles qui
   *  passent le jour au rouge. Le renforcement les lit (rien d'ajouté, zone épargnée).
   *  Optionnel : un contexte sérialisé avant le 09/11/2026 ne l'a pas. */
  douleursActives?: string[];
  /** Ce que la douleur a retiré au plan, comparé au même athlète sans douleur ; `null` sans douleur. */
  effetsDouleur?: { qualiteRetiree: number; sortieLongue: { prevueKm: number; reduiteKm: number } | null; lignesDroites: boolean;
    /** La même, quand la sortie longue est posée après J+2 (`volume.longueLoin`). */
    sortieLongueLoin?: { prevueKm: number; reduiteKm: number } | null } | null;
  /** Les consignes du kinésithérapeute en vigueur, et la distance que tient leur durée maximale. */
  consignes?: (ConsignesKine & { kmMax: number | null }) | null;
  /** Dates (AAAA-MM-JJ) des sorties de course des 7 derniers jours, une par sortie : le nombre
   *  de sorties fixé par le kinésithérapeute se compte sur 7 jours GLISSANTS. */
  sortiesRecentes?: string[];
  /** Sorties longues faites hier ou aujourd'hui, avec ou sans plan (`sortiesLonguesCourues`). */
  longuesCourues?: string[];
  /** Les séances dures prévues ces quatre derniers jours ET courues comme telles : le « pourquoi » du lendemain les nomme. */
  duresCourues?: { date: string; type: string }[];
  /** Hier ou aujourd'hui, une journée longue pour lui (`longuesPourLui`) : rien de dur le lendemain. */
  longuesPourLui?: string[];
  /** Le bilan du matin de CE jour (lib/health/bilanMatin) et ce qu'il fait au plan ; `null` sans bilan. */
  bilanMatin?: (BilanMatin & { allege: boolean; stressHaut: boolean }) | null;
  /** Le questionnaire d'aptitude (lib/health/aptitude) : `attente` = situation cochée, avis médical pas encore donné. */
  aptitude?: { attente: boolean } | null;
  /** Antécédent qui interdit l'effort maximal (`lib/health/effortMaximal`) : le plan n'ajoute aucune
   *  intensité hors du budget de qualité (sortie longue, footings, échauffement). Optionnel : un contexte
   *  bâti à la main (tests) sans ce champ n'a pas d'antécédent. */
  effortMaximalInterdit?: boolean;
  /** Antécédent qui interdit toute intensité (covid long). */
  intensiteInterdite?: boolean;
  /** Antécédent qui se pilote à la sensation (grossesse) : ni allure, ni FC, rien sur la montre. */
  pilotageSensation?: boolean;
  /** Covid long, bilan du matin à 4-5/5 dans les deux jours qui suivent une sortie : repos aujourd'hui. */
  malaiseApresEffort?: boolean;
  /** Le cadre de santé que son plan applique (lib/coach/cadreSante) : `null` = coureur ordinaire. Optionnel :
   *  un contexte bâti à la main (tests) sans ce champ n'a pas de cadre. */
  cadreSante?: CadreSante | null;
  /** Disponibilités déclarées : nb de séances de course/semaine et jours praticables (0 = dim). */
  /** `courir` : les jours de la semaine où une sortie se pose, les mêmes chaque matin (lib/coach/joursDeCourse) ; `longue` :
   *  celui de la sortie longue. Absents : sous la garde `espacer`, ou dans un contexte d'avant le 23/12/2026. */
  availability: { daysPerWeek: number; days: number[]; courir?: number[]; longue?: number | null };
  /** Dates bloquées par le coureur (lib/coach/joursBloques), déjà retirées de `availability.days` pour les sept jours. */
  joursBloques?: string[];
  /** Un départ approche (`departAVenir`) : jusqu'à la veille, le plan est celui d'`avant`, la même semaine sans le départ ; ensuite celui d'`apres`. */
  avantDepart?: { du: string; avant: AthleteContext; apres: AthleteContext };
  /** Cette semaine s'arrêtera à la veille d'un départ : ni « ta semaine vise 53 km », ni « ajoute un jour ». */
  coupeeParDepart?: true;
  /** Le mini-plan du retour d'un départ (`buildWeekPlanBrut`) : la distance du seul footing qu'il pose. Usage interne du moteur. */
  retourKm?: number;
  /** Absences déclarées (lib/coach/absences) qui touchent les sept jours : le repos de ces jours les nomme. */
  absences?: Absence[];
  /** Le test VMA attend le retour d'une absence (`testVmaAttendLAbsence`) : lu sur TOUTES les dates bloquées. */
  testVmaApresAbsence?: boolean;
  /** Zéro kilomètre déclaré à l'inscription : pas de test à fond avant quelques séances vues (`lib/coach/volumeDeclare`). */
  testVmaApresPremieresSeances?: boolean;
  /** Des consignes du kiné viennent de finir : pas de test VMA avant ce jour (`testPermisApresKine`). `null` : rien ne le retient. */
  testVmaDesLe?: string | null;
  /** Prévisions RÉELLES à 7 jours (MET Norway) — vide si la position est inconnue. */
  forecast: DayWeather[];
  /** Altitude du lieu d'entraînement (m) et perte aérobie associée (%). */
  altitude: { elevationM: number | null; lossPct: number };
  /** Durées d'échauffement / retour au calme du profil — MÊMES valeurs que celles
   *  appliquées par la montre, pour que le texte et la séance envoyée coïncident. */
  warmCool: { warm: number; cool: number };
  /** Le haut de sa zone facile (70 % de la FC de réserve), si sa FC max et sa FC de repos sont connues. */
  fcFacileMax?: number;
  /** Acclimatation à la chaleur : facteur multiplicatif de la pénalité (1 = non acclimaté). */
  heatAcclim: { hotDays: number; factor: number; label: string };
  /** % du temps passé en Z3+ s'il dépasse la cible (footings trop rapides), sinon null. */
  tooMuchIntensity: number | null;
  /** D'où vient ce temps : footings trop rapides, ou sorties rapides (`lib/coach/causeIntensite`). */
  causeIntensite?: CauseIntensite;
  /** Sa plus longue sortie des trente derniers jours, pour situer la prochaine dans le « pourquoi ». */
  plusLongue30Km?: number;
  /** `pace` : l'allure des séances à allure de course, plafonnée à sa forme (lib/coach/allureTenable). `ramenee` :
   *  l'objectif est hors de portée et la séance le dit. `depart` : l'allure de départ le jour J quand elle est plus lente
   *  que l'allure visée, sinon `null`. Optionnel : les contextes sérialisés avant le 21/12/2026 ne l'ont pas. */
  allureCourse?: { pace: string | null; ramenee: boolean; depart?: string | null; /** Chrono visé hors de portée aujourd'hui (`ecartObjectif`). */ ecart?: { visee: string } & EcartObjectif };
  /** Objectif trail : le D+ à viser sur la sortie longue, ou `null` quand on ne sait pas le chiffrer. */
  trail?: { dplusLongueM: number | null; /** Le même, pour une sortie longue posée après J+2. */ dplusLoinM?: number | null; /** Faux : une route qui monte. */ sentier?: boolean };
  /**
   * Les cibles de FC MESURÉES de l'athlète (`ciblesFcAthlete`) : battements envoyés à la
   * montre pour l'endurance et la récupération, et plafond au-delà duquel un footing compte
   * comme une séance dure. `null` sans FC max mesurée, et pour le palier gratuit.
   */
  ciblesFc: CiblesFc | null;
  /** true si l'athlète s'entraîne réellement en terrain vallonné (D+ hebdo significatif). */
  hillyTraining: boolean;
  /** Allure seuil MESURÉE (min/km) issue de la vitesse critique, si disponible. */
  thresholdPace: string | null;
  // Plan macro périodisé semaine par semaine jusqu'au jour J.
  macroPlan: { week: number; phase: string; volumeKm: number; quality: string[]; longRunKm: number; focus: string }[];
  /** Avertissements sur l'objectif (chrono hors de portée, préparation trop courte pour
   *  la distance). Destinés à l'ÉCRAN autant qu'à l'IA — ils ne servaient à rien tant
   *  qu'ils ne quittaient pas le prompt. */
  objectiveWarnings: string[];
  /** Récupération d'après-course en cours (`lib/coach/apresCourse`), pour les écrans qui la rappellent. */
  recuperation: { course: string; reprise: string; fin?: string; phase?: PhaseApresCourse; /** La course était hier. */ lendemain?: true; /** Elle n'était pas un objectif : ses kilomètres ne baissent pas, seuls le repos et les footings comptent. */ nonPrevue?: true } | null;
  /** Programme marche-course en cours (`lib/coach/marcheCourse`). Optionnel : un contexte
   *  sérialisé avant cette version ne l'a pas. */
  marcheCourse?: { etape: number; total: number; seance: SeanceMarcheCourse } | null;
  /** Course B ou C dans les sept jours du plan (`lib/coach/saison`), hors objectif visé. */
  courseSecondaire?: { idx: number; nom: string; distanceKm: number | null; priorite: Priorite } | null;
  /** La prochaine course, quelle qu'elle soit (objectif déclaré ou calendrier, A, B ou C), par la source
   *  unique (`lib/coach/prochaineCourse`), au jour du coureur. Lue par le verrou du test VMA
   *  (`testVmaAttendLaCourse`) : pas de test à fond dans les jours qui la précèdent (17/12/2026). */
  prochaineCourse?: { nom: string; date: string } | null;
  /** La dernière course passée (objectif déclaré, objectif remplacé ou calendrier), DÉCLARÉE : courue
   *  ou non, distance connue ou non. Le verrou du test VMA en écarte le lendemain même quand la
   *  récupération (`apresCourse`) n'a rien pu calculer (relecture @HeadCoach, 17/12/2026). */
  derniereCoursePassee?: { nom: string; date: string } | null;
  /** La course C écartée de la semaine (lib/coach/courseCEcartee), calculée UNE fois ici, avec le jour 0
   *  du coureur (son fuseau) : le plan la lit telle quelle. Recalculée dans le plan avec l'horloge du
   *  serveur (UTC), elle pouvait le contredire entre 23 h et minuit (relecture du 13/11/2026). */
  courseCEcartee?: CourseCEcartee | null;
  /** Construit pour le palier gratuit (`LectureContexte.objectifSeul`) : l'objectif et le
   *  déclaré, aucune mesure. Optionnel : un contexte sérialisé avant cette version ne l'a pas. */
  objectifSeul?: boolean;
  /** Construit pour Starter (`LectureContexte.essentielle`) : ni VFC, ni dérive cardiaque,
   *  ni foulée. Les écrans s'en servent pour dire ce que Premium lirait en plus. */
  essentielle?: boolean;
  /** Mode perte de poids — `null` s'il n'est pas activé OU si le profil n'y est pas
   *  éligible. Quand il est présent, il PLAFONNE la qualité et la progression du volume
   *  dans le plan déterministe, il ne se contente pas d'informer l'IA. */
  weightLoss: { plan: WeightPlan; rules: WeightTrainingRules } | null;
};

/** Profondeur, en jours, de l'historique long des séances : la capacité démontrée et la reprise après un arrêt. */
const HISTORIQUE_LONG_JOURS = 190;

// Rassemble et ANALYSE toutes les données de l'athlète → briefing pour l'IA coach.
/**
 * Séances de l'athlète, en tolérant qu'une migration soit en retard.
 *
 * PostgREST rejette la requête ENTIÈRE si une seule colonne du `select` n'existe pas
 * encore (42703). Nommer `sport` avant l'application de la migration 015 priverait
 * donc le coach de TOUT l'historique, et pas seulement du sport. On retente sans.
 */
async function fetchWorkouts(sb: SB, userId: string, objectifSeul = false, essentielle = false) {
  // Palier gratuit : le VOLUME seul (quand, quoi, combien de kilomètres et de minutes).
  // Aucune fréquence cardiaque, puissance, foulée ni charge mesurée — voir `LectureContexte`.
  // Starter : l'ESSENTIEL, sans la foulée ni la dérive cardiaque.
  const cols = objectifSeul
    ? COLONNES_VOLUME
    : essentielle ? COLONNES_ESSENTIELLES
    : `${COLONNES_ESSENTIELLES},${COLONNES_AVANCEES}`;
  const q = async (c: string) => {
    const r = await sb.from("workouts").select(c).eq("user_id", userId).order("date", { ascending: false }).limit(60);
    return { data: r.data as unknown as Wk[] | null, error: r.error };
  };
  const withSport = await q(`${cols},sport`);
  return withSport.error ? await q(cols) : withSport;
}

/**
 * CE QUE LE CONTEXTE A LE DROIT DE LIRE.
 *
 * `objectifSeul` — LE PALIER GRATUIT (Cyprien, 22/10/2026) : « l'IA donne les séances
 * selon ses objectifs, mais en aucun cas le coach n'analyse ses séances, son sommeil,
 * ses caractéristiques physiques, physiologiques ». Le plan se bâtit alors sur :
 *  · l'OBJECTIF (course, date, chrono, distance) ;
 *  · ce que l'athlète DÉCLARE : disponibilités, terrains, VMA du test, âge (espacement
 *    des séances dures), pathologies, zones fragiles, douleurs signalées, et le ressenti
 *    d'après-séance (RPE, depuis le 30/10/2026) ;
 *  · les KILOMÈTRES courus — date, durée, distance, dénivelé, type —, seul garde-fou
 *    contre une montée de volume qui blesse.
 * Il NE lit PAS : VFC, sommeil, fréquence cardiaque (repos, max, zones), puissance,
 * foulée, charge mesurée (TSS), dérive cardiaque, courbe d'allure, VO2max Garmin,
 * relecture des répétitions, notes de séance, chaussures, poids et
 * morphologie, cycle, position (donc ni météo, ni altitude).
 *
 * ⚠️ LES LECTURES INTERDITES NE SONT PAS FAITES, ELLES NE SONT PAS « IGNORÉES ». Rendre
 * une réponse vide en amont, c'est faire voir au moteur un athlète dont la montre ne
 * mesure pas ces signaux — un cas qu'il sait déjà traiter honnêtement (« inconnu »,
 * jamais une valeur par défaut). Filtrer en aval aurait laissé la moindre lecture
 * oubliée irriguer le plan gratuit.
 *
 * ⚠️ LE PROFIL SE LIT EN ENTIER PUIS SE FILTRE PAR LISTE BLANCHE, pas par une liste de
 * colonnes dans le `select` : PostgREST rejette la requête ENTIÈRE si une seule colonne
 * manque (schéma appliqué à la main), et le plan perdrait jusqu'aux disponibilités. Et
 * une liste BLANCHE, pas noire : une colonne de mesure ajoutée demain reste hors du
 * plan gratuit sans que personne ait à y penser.
 */
export type LectureContexte = {
  objectifSeul?: boolean;
  /**
   * `essentielle` — STARTER (Cyprien, 30/10/2026 : « le Starter doit analyser un peu moins,
   * le Premium doit tout analyser »). Le plan s'adapte toujours à ce que l'athlète FAIT et
   * à la façon dont il RÉCUPÈRE : séances, fréquence cardiaque (repos, max, zones), charge,
   * sommeil, douleurs, ressenti, météo et altitude, chaussures. Il NE LIT PAS les signaux
   * fins que Premium ajoute : la VFC, la dérive cardiaque, la FC de récupération et la
   * foulée (cadence, puissance, temps de contact, oscillation et ratio verticaux, longueur
   * de foulée). Même règle que le gratuit : la lecture n'est PAS FAITE, et le moteur traite
   * l'athlète comme celui dont la montre ne mesure pas ces signaux. Ignoré si `objectifSeul`.
   */
  essentielle?: boolean;
  /**
   * La météo DÉJÀ LUE pour ce même athlète par un autre contexte, à l'instant (le rappel
   * « Premium aurait changé ton plan » bâtit le plan complet juste après le plan Starter).
   * Elle ne dépend pas de la formule : la relire coûterait un appel à MET Norway, et un
   * bulletin rafraîchi entre les deux lectures ferait diverger les deux plans sur la
   * chaleur, un écart que le rappel attribuerait à tort à ce que lit Premium.
   */
  meteo?: Pick<AthleteContext, "forecast" | "altitude" | "heatAcclim">;
  /** Le départ à ignorer (`departAVenir`) : la semaine telle qu'elle serait s'il ne partait pas. Usage interne. */
  sansDepart?: { du: string; au: string };
};

/** Les seules colonnes de séance lues pour le palier gratuit : le volume, rien du corps. */
const COLONNES_VOLUME = "date,type,distance_km,duration_seconds,elevation_gain_m";
/** L'historique long : la capacité démontrée et la charge. Gratuit : sans `tss`, la charge s'estime par la durée. */
const COLONNES_CHARGE_ESTIMEE = "date, sport, distance_km, type, duration_seconds";
const COLONNES_CHARGE = "date, sport, distance_km, type, duration_seconds, tss";
/** Starter : le volume, la fréquence cardiaque et la charge — ce qu'il faut pour adapter. */
const COLONNES_ESSENTIELLES = "id,date,type,distance_km,duration_seconds,elevation_gain_m,avg_hr,max_hr,training_effect,tss,weather_temp_c,gap_min_km,hr_zone_seconds,intensity_pct";
/** Premium en plus : la foulée, la dérive cardiaque et la FC de récupération. */
export const COLONNES_AVANCEES = "avg_cadence_spm,avg_power_watts,vertical_oscillation_cm,ground_contact_ms,stride_length_m,vertical_ratio_pct,cardiac_decoupling,hrr_bpm";

/** Les seules colonnes du profil lues pour le palier gratuit — toutes DÉCLARÉES. */
export const PROFIL_DECLARE = [
  "id", "full_name", "preferred_language", "age", "mode",
  "health_conditions", "health_declared", "health_notes", "injury_zones",
  "elevation_pref", "main_terrain", "main_terrains", "running_years",
  "days_per_week", "available_days", "warmup_min", "cooldown_min",
  "target_weekly_km", "double_sessions", "long_run_mode",
  // Ce qu'il dit courir en ce moment : le départ du plan, gratuit compris (lib/coach/volumeDeclare).
  "km_semaine_declare", "km_semaine_declare_le", "km_semaine_prudent_le", "longue_declaree_km",
  // « Peux-tu courir 30 min sans t'arrêter ? » : un débutant complet sur le plan gratuit
  // a autant besoin de la marche-course qu'un abonné.
  "peut_courir_30min",
] as const;

const garder = (o: Record<string, unknown> | null, cles: readonly string[]) =>
  o ? Object.fromEntries(cles.filter((k) => k in o).map((k) => [k, o[k]])) : null;

export async function buildAthleteContext(sb: SB, userId: string, lecture: LectureContexte = {}): Promise<AthleteContext> {
  const objectifSeul = !!lecture.objectifSeul;
  const essentielle = !objectifSeul && !!lecture.essentielle;
  // Une lecture qu'on ne fait pas : la forme exacte d'une réponse vide de PostgREST.
  const nonLu = () => Promise.resolve({ data: [] as never[], error: null });
  const nonLuUne = () => Promise.resolve({ data: null, error: null });
  // ── LE JOUR DU COUREUR ET L'INSTANT DE RÉFÉRENCE DES FENÊTRES (16/11/2026) ──
  // `todayStr` : le jour du COUREUR (son fuseau), pas celui du serveur (UTC sur Vercel). C'est le
  // jour 0 du plan (`jour0`) ; J- de la course, semaine du bloc, dernière séance dure, fraîcheur de la
  // nuit et prescriptions passées se comptent depuis lui.
  // `now` : le dernier instant qui est encore ce jour en UTC ET pour le coureur (`finDuJourCoureur`,
  // 23 h 59 à Paris), et NON l'heure du serveur.
  // Toutes les fenêtres sur des DATES (km des 7 à 42 jours, charge CTL/ATL, monotonie, VFC, sommeil,
  // pics de FC, VMA, poids, requêtes bornées par date…) se comptent depuis lui : elles retiennent le
  // même ensemble de jours à toute heure. À l'heure du serveur, entre minuit et 1 h (2 h l'été) à
  // Paris, elles gardaient un jour de trop : +15 à +26 % de volume visé, un débutant en rouge à 0 h 30
  // et en jaune à 9 h. En journée, les fenêtres ancrées à minuit ne changent pas ; celles ancrées à
  // midi (`T12:00:00Z`) retiennent toute la journée ce qu'elles retenaient l'après-midi.
  // ⚠️ Un HORODATAGE (`created_at`, point de la courbe de VMA) se compare à l'instant réel,
  // `Date.now()`, jamais à `now`, qui peut être jusqu'à 24 h dans le futur.
  // Le fuseau du COUREUR (lib/time/fuseauCoureur, 21/12/2026) ; Paris tant qu'on ne le connaît pas.
  const fuseau = await fuseauDuCoureur(sb as unknown as SupabaseClient, userId);
  const todayStr = aujourdhui(fuseau);
  const now = finDuJourCoureur(todayStr, fuseau);
  const [profileRes, baseRes, hrvRes, sleepRes, woRes, fbRes, painRes, shoeRes, objRes, csRes, wlRes, histRes, sleepDatesRes, hrvDatesRes, formeRes, fcMaxRes, lactateRes, planifieesRes, seancesVmaRes, footingsRes, ressentisLongsRes] = await Promise.all([
    sb.from("profiles").select("*").eq("id", userId).single(),
    sb.from("performance_baselines").select("*").eq("user_id", userId).order("tested_at", { ascending: false }).limit(1).single(),
    objectifSeul || essentielle ? nonLu() : sb.from("hrv_data").select(COLONNES_VFC).eq("user_id", userId).order("date", { ascending: false }).limit(30),
    objectifSeul ? nonLu() : sb.from("sleep_data").select("sleep_score,total_sleep_min,deep_sleep_min,rem_sleep_min,body_battery_end,respiration_rate,date").eq("user_id", userId).order("date", { ascending: false }).limit(30),
    fetchWorkouts(sb, userId, objectifSeul, essentielle),
    // Les ressentis des 15 DERNIERS JOURS, pas les cinq derniers : une douleur compte 14 jours
    // (lib/health/douleursSeance), et un « Aucune douleur » ou un « c'est passé » plus ancien que
    // le 5e ressenti restait invisible au coach alors que l'écran Santé le voyait (relecture du
    // 10/11/2026). Les lectures du ressenti (RPE, notes) prennent toujours les plus récents.
    sb.from("notifications").select("data").eq("user_id", userId).eq("type", "session_feedback")
      .gte("created_at", new Date(Date.now() - (PEREMPTION_JOURS + 1) * 86400000).toISOString())
      .order("created_at", { ascending: false }).limit(60),
    // Douleurs déclarées depuis l'espace Santé (schéma corporel) — elles n'atteignaient
    // pas le coach, qui ne regardait que le formulaire post-séance.
    // 50 comme les écrans (`lireDerniereBlessure`) : une douleur non guérie sous dix déclarations guéries plus récentes
    // restait invisible au coach, qui aurait estimé la VMA que l'écran refusait (relecture du 20/12/2026).
    sb.from("notifications").select("id, data").eq("user_id", userId).eq("type", "pain_report").order("created_at", { ascending: false }).limit(50),
    // Usure des chaussures : un des rares facteurs de blessure à la fois mesurable
    // et actionnable. Silencieux tant qu'aucune paire n'est enregistrée.
    objectifSeul ? nonLu() : sb.from("shoes").select("brand, model, current_km, km_at_purchase, max_km, purchase_date, terrain").eq("user_id", userId).eq("is_active", true),
    sb.from("notifications").select("data").eq("user_id", userId).eq("type", "race_objective").order("created_at", { ascending: false }).limit(1).maybeSingle(),
    sb.from("notifications").select("data").eq("user_id", userId).eq("type", "coach_session").order("created_at", { ascending: false }).limit(40),
    // Pesées du mode perte de poids. La table n'existe pas tant que la migration 018
    // n'est pas passée : supabase-js renvoie alors `{ error }` sans lever d'exception,
    // donc `Promise.all` tient et le reste du contexte coach est intact.
    objectifSeul ? nonLu() : sb.from("weight_logs").select("date, weight_kg").eq("user_id", userId).order("date", { ascending: false }).limit(60),
    // HISTORIQUE LONG, volontairement séparé et minimal (peu de colonnes).
    // `fetchWorkouts` s'arrête à 60 séances, soit ~10 à 13 semaines : la capacité déjà
    // démontrée par l'athlète quatre à six mois plus tôt lui était donc INVISIBLE. Un
    // coureur habitué à 80 km/semaine était traité comme un débutant à 31 km après une
    // coupure. Quelques colonnes coûtent moins qu'un plan sous-dimensionné.
    // ⚠️ LA CHARGE (CTL/ATL/TSB) SE CALCULE ICI AUSSI (22/12/2026) : à deux activités par jour, 60 séances ne
    // couvrent que 30 jours, et le reste de la fenêtre comptait pour du repos. Une charge parfaitement stable
    // donnait −27 de fraîcheur, donc une séance dure retirée pour rien. Palier gratuit : sans la charge mesurée.
    // ⚠️ PAS DE BORNE DE DATE : 1 000 lignes, le plafond de PostgREST. Bornée à 190 jours puis à un an, la lecture
    // perdait les séances d'avant un long arrêt, et une reprise trop rapide passait pour une charge stable.
    sb.from("workouts").select(objectifSeul ? COLONNES_CHARGE_ESTIMEE : COLONNES_CHARGE).eq("user_id", userId)
      .order("date", { ascending: false }).limit(1000),
    objectifSeul ? nonLu() : sb.from("sleep_data").select("date").eq("user_id", userId)
      .gte("date", new Date(now - 190 * 86400000).toISOString().slice(0, 10))
      .order("date", { ascending: false }).limit(200),
    objectifSeul || essentielle ? nonLu() : sb.from("hrv_data").select("date").eq("user_id", userId)
      .gte("date", new Date(now - 190 * 86400000).toISOString().slice(0, 10))
      .order("date", { ascending: false }).limit(200),
    // Fenêtre LONGUE et colonnes minimales, pour mesurer la PENTE de forme : la requête
    // principale ne lit que 60 séances, soit deux mois — trop court pour distinguer une
    // tendance du bruit (constaté : « pente non mesurable » sur un athlète qui en avait
    // pourtant une, nette, sur 32 semaines).
    objectifSeul ? nonLu() : sb.from("workouts").select("date, sport, distance_km, duration_seconds, avg_hr, gap_min_km, elevation_gain_m")
      .eq("user_id", userId).not("avg_hr", "is", null)
      .gte("date", new Date(now - 280 * 86400000).toISOString().slice(0, 10))
      .order("date", { ascending: false }).limit(500),
    // ── FC MAX DES SIX DERNIERS MOIS — UNE LIGNE (fenêtre `PIC_FC_JOURS` depuis le 07/11/2026) ──
    // `fetchWorkouts` est plafonné à 60 séances, soit environ deux mois. La FC max d'un
    // athlète qui court depuis des années tombe presque toujours HORS de cette fenêtre :
    // le coach calait alors ses zones sur le maximum des deux derniers mois, plus bas que
    // la réalité, et prescrivait des allures et des zones trop basses — sans que rien ne
    // le dise. Même leçon que les records par distance du tableau de bord : une donnée
    // « meilleur de tous les temps » se lit avec une requête DÉDIÉE, pas dans une liste
    // plafonnée. Le tri fait le travail, on ne ramène qu'une ligne.
    // ⚠️ LES SIX DERNIERS MOIS, PLUS TOUT L'HISTORIQUE (07/11/2026, `PIC_FC_JOURS`) : la FC max
    // d'aujourd'hui, pas celle d'il y a deux ans. Voir `maxDeReference` (lib/coach/fcCible).
    objectifSeul ? nonLuUne() : sb.from("workouts").select("max_hr").eq("user_id", userId)
      .not("max_hr", "is", null).gte("date", new Date(now - PIC_FC_JOURS * 86400000).toISOString().slice(0, 10))
      .order("max_hr", { ascending: false }).limit(1).maybeSingle(),
    // Test de lactate le plus récent (lib/coach/lactate) : une donnée DÉCLARÉE, lue pour
    // toutes les formules comme les autres réponses de l'athlète.
    sb.from("notifications").select("data").eq("user_id", userId).eq("type", TYPE_TEST_LACTATE)
      .order("created_at", { ascending: false }).limit(1).maybeSingle(),
    // Les courses notées au calendrier (lib/coach/saison) : le coach les ignorait.
    sb.from("notifications").select("data").eq("user_id", userId).eq("type", "planned_race")
      .order("created_at", { ascending: false }).limit(40),
    // Les séances de LA VMA : la lecture unique des écrans (120 jours, 13/11/2026). `fetchWorkouts`
    // s'arrête à 60 séances : 7 semaines de courses chez un coureur qui fait aussi du vélo.
    objectifSeul ? nonLu() : lireSeancesVma(sb, userId, now),
    // Les footings qui calent les cibles de FC : LA lecture de la montre (`lireFootingsFc`, 60 jours).
    // Les 60 dernières séances tous sports n'en montraient aucun à un coureur qui fait du vélo.
    objectifSeul ? nonLu() : lireFootingsFc(sb, userId, now),
    // Les ressentis des 190 derniers jours, pour dater le DÉBUT d'un épisode de douleur (`dernierEpisodeDouleur`) : les
    // douleurs qui comptent aujourd'hui se lisent toujours sur les 15 derniers jours (`fbRes`).
    sb.from("notifications").select("data").eq("user_id", userId).eq("type", "session_feedback")
      .gte("created_at", new Date(now - 190 * 86400000).toISOString())
      .order("created_at", { ascending: false }).limit(400),
  ]);

  // Palier gratuit : le profil réduit à ce qui est DÉCLARÉ, et du test de VMA, la VMA seule
  // (le test enregistre aussi des FC de repos, max et au seuil : des mesures du corps).
  const p = objectifSeul
    ? garder(profileRes.data as Record<string, unknown> | null, PROFIL_DECLARE)
    : profileRes.data as Record<string, unknown> | null;
  const b = objectifSeul
    ? garder(baseRes.data as Record<string, unknown> | null, ["vma_kmh", "tested_at"])
    : baseRes.data as Record<string, unknown> | null;
  // UNE SEULE MESURE par athlète — la rMSSD, ou la SDNN d'une Apple Watch en réglages par
  // défaut. Tout ce qui suit (base, tendance 7 j, chute aiguë, état) se calcule dans
  // celle-là : mélanger les deux fabriquait de fausses chutes. Voir `lib/health/vfc`.
  const { metrique: metriqueVfc, lignes: hrv } = serieVfc((hrvRes.data ?? []) as { date: string; rmssd: number | null; sdnn: number | null }[]);
  const sleep = (sleepRes.data ?? []) as { sleep_score: number | null; total_sleep_min: number | null; deep_sleep_min: number | null; rem_sleep_min: number | null; body_battery_end: number | null; respiration_rate: number | null; date: string }[];
  const workouts = (woRes.data ?? []) as Wk[];
  // Lecture de la VMA en panne : on retombe sur les 60 séances de `fetchWorkouts` (la lecture d'avant le
  // 13/11/2026), en le disant au journal — pas sur une liste vide qui effacerait la VMA « séances ».
  // Journalisée dans error_logs (relecture du 13/11/2026) : le repli change la VMA, en silence sinon.
  if (seancesVmaRes.error) {
    const e = seancesVmaRes.error as { code?: string; message: string };
    console.error("[coach] séances de la VMA illisibles, repli sur les 60 dernières :", e.message);
    await journaliserEchecUneFois(null, { source: "coach-vma", userId, message: `Séances de la VMA illisibles, repli sur les 60 dernières : ${e.code ?? "?"} ${e.message}` });
  }
  const seancesVma = seancesVmaRes.error ? workouts : ((seancesVmaRes.data ?? []) as unknown as Wk[]);
  if (footingsRes.error) {
    const e = footingsRes.error as { code?: string; message: string };
    console.error("[coach] footings illisibles, repli sur les 60 dernières séances :", e.message);
    await journaliserEchecUneFois(null, { source: "coach-footings", userId, message: `Footings illisibles, repli sur les 60 dernières séances : ${e.code ?? "?"} ${e.message}` });
  }
  // Le début d'un épisode de douleur (`dernierEpisodeDouleur`). En panne : lu sur les douleurs déclarées dans Santé seules,
  // donc un volume relevé moins tôt, ou sur un épisode plus ancien ; la panne se voit au journal.
  if (ressentisLongsRes.error) {
    const e = ressentisLongsRes.error as { code?: string; message: string };
    console.error("[coach] ressentis de six mois illisibles :", e.message);
    await journaliserEchecUneFois(null, { source: "coach-ressentis", userId, message: `Ressentis de six mois illisibles, retour au volume d'avant une douleur non calculé : ${e.code ?? "?"} ${e.message}` });
  }
  // Les FC des footings (`fcDesFootings`, le même filtre que la montre). En panne : les séances déjà
  // lues, dans la même fenêtre — moins complet, jamais inventé, et la panne est journalisée.
  const fcFootings = fcDesFootings((footingsRes.error ? workouts : (footingsRes.data ?? [])) as Parameters<typeof fcDesFootings>[0], now);
  // Palier gratuit : du formulaire d'après-séance, ce que l'athlète DÉCLARE et qui le protège
  // — la douleur signalée, et le RESSENTI (RPE) depuis le 30/10/2026 (Cyprien : « ressenti lu
  // par le plan gratuit »). Un « 9/10, épuisé » qui laissait le lendemain inchangé était un
  // plan qui n'écoutait pas : le ressenti n'est pas une mesure, c'est ce que l'athlète dit.
  // Les NOTES libres restent dehors : seul un modèle les lit, et aucun ne parle au gratuit.
  // ⚠️ UNE PANNE N'EST PAS « AUCUNE DOULEUR » (relecture du 10/11/2026). Ressentis et douleurs
  // déclarées décident à eux seuls si une douleur bride le plan : une lecture ratée rendait
  // `[]`, donc un plan durci sur un tibia signalé. On refuse de bâtir le contexte ; le coach
  // automatique laisse alors le plan en place et journalise la cause (autoCoach, « ctx »).
  for (const [nom, r] of [["ressentis", fbRes], ["douleurs déclarées", painRes]] as const) {
    if (estUnePanne(r)) throw new Error(`Douleurs illisibles (${nom}) : ${r.error?.code ?? "?"} ${r.error?.message ?? ""}`);
  }
  const feedback = ((fbRes.data ?? []) as { data: { rpe?: number; pain?: string[]; note?: string; date?: string; ts?: string; painPasse?: string[] } }[])
    .map((f) => objectifSeul ? { data: { pain: f.data?.pain, rpe: f.data?.rpe, date: f.data?.date, ts: f.data?.ts, painPasse: f.data?.painPasse } } : f);
  // ⚠️ UN OBJECTIF PASSÉ RESTAIT L'OBJECTIF. `race_objective` est une ligne unique que rien
  // n'efface après la course. Cas réel (un marathon couru le 25/10/2026) :
  // cinq jours plus tard, le coach se croyait encore en AFFÛTAGE (`weeksToRace` = −1, donc
  // « ≤ 2 »), son macro-plan était vide (`daysToRace < 0`), et l'encadré « réalisme »
  // annonçait une préparation qui « plafonnera à ~0 km » pour une course déjà courue —
  // pendant que l'en-tête du même calendrier, qui lit `lib/coach/prochaineCourse`, disait
  // « Aucune course ». Même règle qu'elle (`objectifEnCours`) : une course reste
  // l'objectif jusqu'au soir de son jour, dans le fuseau des coureurs.
  const objectifDeclare = (objRes.data?.data ?? null) as CoachObjective | null;
  // Test de lactate en vigueur (lib/coach/lactate) : six mois au plus, sinon rien.
  const lactate: TestLactate | null = testEnVigueur(
    ((lactateRes as { data?: { data?: TestLactate } | null } | null)?.data?.data) ?? null, todayStr);
  // ── LA SAISON (lib/coach/saison) ────────────────────────────────────────────
  // L'objectif DÉCLARÉ reste la course que l'athlète a fixée ; l'objectif VISÉ est la
  // course A la plus proche — la sienne, ou une course A du calendrier qui vient avant.
  // Une saison à deux pics se prépare ainsi l'un après l'autre.
  const planifiees = ((planifieesRes as { data?: { data?: Record<string, unknown> }[] | null } | null)?.data ?? []).map((r) => r.data ?? {});
  const saison = coursesDeSaison(objectifDeclare, planifiees);
  const objectifDeclareEnCours = objectifEnCours(objectifDeclare, todayStr);
  const courseA = prochaineCourseA(saison, todayStr);
  const objective: CoachObjective | null = courseA && !courseA.declaree
    && (!objectifDeclareEnCours || courseA.date < String(objectifDeclareEnCours.raceDate).slice(0, 10))
    // Une course du calendrier n'a pas de chrono visé : aucune allure spécifique inventée.
    ? { race: courseA.nom, raceDate: courseA.date, distanceKm: courseA.distanceKm ?? 0, targetSeconds: 0, targetTime: "", targetPace: "" }
    : objectifDeclareEnCours;
  // `tags` est lu en plus de la date et du type : c'est lui qui dit qu'une séance d'un
  // autre écrivain que le plan automatique était une séance de qualité (`qualiteRecente`).
  const coachSessions = ((csRes.data ?? []) as { data: Prescription & { date?: string; sessionType?: string } }[]).map(r => r.data).filter((d): d is Prescription & { date?: string; sessionType?: string } => !!d?.date);

  // `todayStr` (le jour du coureur) et `now` (l'instant de référence des fenêtres) sont déclarés en
  // tête de la fonction, avant les requêtes : voir là-haut.
  /** Borne basse de l'historique long — celle du sommeil et de la VFC ci-dessus, et de `histRuns`. */
  const iso190 = () => new Date(now - HISTORIQUE_LONG_JOURS * 86400000).toISOString().slice(0, 10);
  // Semaine ISO du jour du coureur : ancre STABLE d'un jour à l'autre. Sert à faire varier le
  // stimulus des séances de qualité d'une semaine sur l'autre ET à placer la semaine allégée (1 sur 4).
  // ⚠️ Prise à l'heure du serveur, la nuit du dimanche au lundi, elle restait celle de la semaine
  // d'avant alors que le plan part du lundi : la semaine allégée sautait (volume visé +37 %), et le
  // renfo (`blockWeekRenfo`, calculé sur le début du plan) n'était plus dans la même semaine du bloc.
  const isoWeek = (() => {
    const [an, mois, jour] = todayStr.split("-").map(Number);
    const d = new Date(Date.UTC(an, mois - 1, jour));
    const dayNum = d.getUTCDay() || 7;
    d.setUTCDate(d.getUTCDate() + 4 - dayNum);
    const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
    return Math.ceil(((d.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  })();
  const num = (v: unknown) => (v == null ? null : Number(v));
  // Langue de l'athlète, utilisée par tous les textes calculés côté serveur (motifs de
  // refus des doubles, avertissements d'âge). Déclarée UNE fois : deux calculs séparés
  // finissaient par diverger dès qu'on ajoutait une langue.
  const LANGUES = ["fr", "en", "de", "es", "pt"] as const;
  const langAthlete: (typeof LANGUES)[number] =
    LANGUES.includes(String((p as Record<string, unknown> | null)?.preferred_language ?? "") as (typeof LANGUES)[number])
      ? (String((p as Record<string, unknown> | null)?.preferred_language) as (typeof LANGUES)[number]) : "fr";
  // COURSE À PIED UNIQUEMENT — référence de TOUTE l'analyse spécifique : volume,
  // allures, forme de course, estimation de VMA, dénivelé couru, répartition 80/20.
  // Le vélo, la randonnée et la marche en sont exclus (une sortie vélo à 30 km/h passe
  // même le garde-fou de vitesse et produirait une VMA de 40 km/h). Seule la CHARGE
  // continue de tout compter : une randonnée de 1 000 m de D+ fatigue réellement.
  // Les compter revenait à dimensionner les séances sur des kilomètres jamais courus
  // (relevé : 101,8 km comptés pour 35,8 km réellement courus pendant un séjour en
  // montagne, d'où une sortie longue de 33 km proposée pour un objectif 10 km).
  // La CHARGE, elle, continue de tout prendre en compte : une randonnée fatigue.
  // Un départ déclaré à l'inscription : une ou deux vieilles courses isolées ne bâtissent pas son plan (`oublierAvant`, lib/coach/volumeDeclare).
  const historiqueLu = histRes.error ? workouts : ((histRes.data ?? []) as unknown as Wk[]);
  // Un marathon couru autour de l'inscription garde son jour, pas ses kilomètres (`courseAPart`) : il ne sert qu'à réduire, plus bas (`courseFraiche`).
  const toutesLesCourses = [...workouts, ...historiqueLu].filter((w) => isRun(w.sport)), reponse = { km: p?.km_semaine_declare, declareLe: p?.km_semaine_declare_le };
  // ⚠️ LA SORTIE LONGUE QUE LE PLAN A DEMANDÉE N'EST PAS UNE COURSE (relecture, 26/12/2026) : 40 km posés à qui prépare un 100 km, 40,5 courus, et le
  // plan tombait de 104 à 47 km. Lue seulement s'il a couru 30 km d'un coup ; illisible, la sortie se récupère comme une course.
  const joursTresLongs = [...new Set(toutesLesCourses.filter((w) => (w.distance_km ?? 0) >= TRES_LONGUE_COURSE_KM).map((w) => String(w.date).slice(0, 10)))];
  const longuesDemandees = new Map<string, number>();
  if (joursTresLongs.length) {
    const { data, error } = await sb.from("notifications").select("date:data->>date, sessionType:data->>sessionType, tags:data->tags")
      .eq("user_id", userId).eq("type", "coach_session").in("data->>date", joursTresLongs).limit(200);
    if (error) await journaliserEchecUneFois(null, { source: "coach-longues-demandees", userId, message: `Sorties longues demandées illisibles : ${error.code ?? "?"} ${error.message}` });
    for (const s of (data ?? []) as { date?: string; sessionType?: string; tags?: string[] }[]) if (/^sortie longue$/i.test(String(s.sessionType ?? ""))) longuesDemandees.set(String(s.date).slice(0, 10), Math.max(longuesDemandees.get(String(s.date).slice(0, 10)) ?? 0, kmPrevu(s as never) ?? 0));
  }
  const demandee = (w: Wk) => (w.distance_km ?? 0) <= LONGUE_DEMANDEE_MARGE * (longuesDemandees.get(String(w.date).slice(0, 10)) ?? 0);
  // Il préparait un marathon : sa sortie de 30 km d'alors reste un entraînement, même la course passée ou manquée depuis moins d'un mois.
  const marathonVise = [objective, objectifDeclare].reduce((m, c) => (c?.raceDate && String(c.raceDate).slice(0, 10) >= decaleJour(todayStr, -28) ? Math.max(m, Number(c.distanceKm) || 0) : m), 0);
  // ⚠️ SAUF S'IL N'A RIEN QUI LE MONTRE PRÊT (visa refusé, 26/12/2026) : 25 km par semaine et 12 au plus long dits, un marathon en vue, 32 km courus
  // d'un coup, et le plan reposait quatre sorties de 32 km en cinq semaines. Sans trois semaines courues, sa réponse doit en être proche.
  const sansPasse = declarationParle(toutesLesCourses, reponse), longueDiteKm = longueDeclaree(p?.longue_declaree_km) ?? 0;
  const entrainement = (w: Wk) => demandee(w) || (marathonVise >= TOUJOURS_COURSE_KM && (w.distance_km ?? 0) < TOUJOURS_COURSE_KM && (!sansPasse || longueDiteKm >= HABITUDE_PART * (w.distance_km ?? 0)));
  const horsPlan = toutesLesCourses.filter((w) => !entrainement(w)), mise = courseAPart(horsPlan, reponse);
  const aPart = (w: Wk) => !entrainement(w) && mise(w), reprise = coursePasReprise(horsPlan, reponse), habituelle = sortieHabituelle(toutesLesCourses);
  // ⚠️ SES KILOMÈTRES NE S'EFFACENT QUE SI SA RÉPONSE PARLE : avec trois semaines courues avant elle, un marathon mis à zéro bornait ses sorties longues,
  // donc ses footings, et 80 km par semaine restaient à 29 pendant six mois (relecture, 26/12/2026). Il se récupère alors comme chez tout le monde.
  const reponseParle = declarationParle(toutesLesCourses.filter((w) => !aPart(w)), reponse);
  const pourLePlan = (w: Wk): Wk => (reponseParle && isRun(w.sport) && aPart(w) ? { ...w, distance_km: 0 } : w);
  // Son JOUR compte parmi les séances qui s'enchaînent : sans lui, les vraies séances d'avant s'oubliaient et le déclaré revenait en entier.
  const oubli = oublierAvant(toutesLesCourses.map(pourLePlan), { ...reponse, reprise });
  const compte = (w: Wk) => oubli == null || !isRun(w.sport) || String(w.date).slice(0, 10) >= oubli;
  // ⚠️ SEULS LE VOLUME ET LES ARRÊTS OUBLIENT (`runsDuPlan`, `courses`, `volumeLu`). Les faits, la charge, le repos et les verrous lisent TOUT
  // (`runs`, `coursesLues`, `historiqueLu`) : 18 km hier et avant-hier, oubliés partout, donnaient « 0 km cette semaine » et un feu vert (relecture, 26/12/2026).
  const runs = workouts.filter(w => isRun(w.sport)), runsDuPlan = runs.filter(compte).map(pourLePlan);
  // Capacité déjà tenue, sur 26 semaines. Relève le PLAFOND de la montée en charge —
  // jamais la cible immédiate, qui reste pilotée par le ratio aigu:chronique et la VFC.
  // En panne : les 60 séances déjà lues, comme avant le 22/12/2026, et la panne se voit au journal.
  if (histRes.error) {
    const e = histRes.error as { code?: string; message: string };
    console.error("[coach] historique long illisible, repli sur les 60 dernières séances :", e.message);
    await journaliserEchecUneFois(null, { source: "coach-historique", userId, message: `Historique long illisible, charge et volume calculés sur les 60 dernières séances : ${e.code ?? "?"} ${e.message}` });
  }
  const historique = historiqueLu.filter(compte).map(pourLePlan);
  // La reprise et la capacité démontrée, elles, gardent leurs 190 jours.
  const histRuns = historique.filter(w => isRun(w.sport) && String(w.date).slice(0, 10) >= iso190());
  // ⚠️ TOUT LE VOLUME SE LIT SUR L'HISTORIQUE LONG (22/12/2026). À deux activités par jour, 60 séances ne couvrent que
  // 30 jours : la « médiane de 8 semaines » n'en voyait que quatre (42 km au lieu de 56 après une baisse, 70 au lieu
  // de 56 après une montée), et la plus longue sortie des 42 jours pouvait manquer.
  const courses = histRuns.length ? histRuns : runsDuPlan;
  const coursesLues = historiqueLu.some((w) => isRun(w.sport)) ? historiqueLu.filter((w) => isRun(w.sport) && String(w.date).slice(0, 10) >= iso190()) : runs;
  // ⚠️ LA SORTIE LONGUE À VÉLO COMPTE POUR DIMENSIONNER (23/12/2026, `lib/coach/longueVelo`) : retirée du volume à courir
  // sans être comptée nulle part, elle faisait fondre 60 km par semaine à 22 en seize semaines. `volumeLu` ne sert qu'au
  // calcul des semaines : les kilomètres affichés, les prédictions et le double seuil ne lisent que la course.
  const bikeLong = String((p as Record<string, unknown> | null)?.long_run_mode ?? "run") === "bike";
  /** Minutes d'échauffement et de retour au calme du coureur : le plan et la règle des petites semaines les lisent. */
  const warmCool = warmCoolMin(num(p?.warmup_min), num(p?.cooldown_min));
  let planPasse: SeancePrescrite[] = [];
  if (bikeLong) {
    // Six mois, comme le reste du volume. Illisibles : on garde le plan en place, plutôt qu'une semaine calculée trop bas.
    const { data, error } = await sb.from("notifications").select("date:data->>date, sessionType:data->>sessionType, tags:data->tags, veloLong:data->veloLong")
      .eq("user_id", userId).eq("type", "coach_session").gte("data->>date", iso190()).lte("data->>date", todayStr).order("created_at", { ascending: false }).limit(600);
    if (estUnePanne({ error })) throw new Error(`Sorties longues à vélo illisibles : ${error?.code ?? "?"} ${error?.message ?? ""}`);
    planPasse = ((data ?? []) as SeancePrescrite[]).filter((p) => String(p.date ?? "") <= todayStr);
  }
  const longuesVelo = longuesAVelo(planPasse, historique);
  const volumeLu: { date: string; distance_km?: number | null }[] = longuesVelo.length ? [...courses, ...longuesVelo] : courses;
  const kmLusIn = (days: number) => volumeLu.filter(w => now - new Date(w.date).getTime() <= days * 86400000).reduce((s, w) => s + (w.distance_km ?? 0), 0);
  const semaineLueKm = kmLusIn(7), moyenneLueKm = kmLusIn(28) / 4;
  const kmIn = (days: number) => coursesLues.filter(w => now - new Date(w.date).getTime() <= days * 86400000).reduce((s, w) => s + (w.distance_km ?? 0), 0);
  const weekKm = kmIn(7), avg4wkKm = kmIn(28) / 4;
  // Volume représentatif (médiane des semaines courues) + plus longue sortie récente :
  // les deux points de départ honnêtes du dimensionnement. Voir lib/running/volume.ts.
  // Ses semaines de récupération, course prévue ou non, ne jugent pas son habitude (`robustWeeklyKm`).
  const recuperationsCourues = recuperationsDe(horsPlan, null, marathonVise >= TOUJOURS_COURSE_KM ? TOUJOURS_COURSE_KM : TRES_LONGUE_COURSE_KM);
  const robustWeekly = robustWeeklyKm(volumeLu, now, 8, recuperationsCourues);
  const demonstratedKm = demonstratedWeeklyKm(courses, now, 26);
  const longestRecentKm = Math.max(0, ...courses
    .filter(w => now - new Date(w.date).getTime() <= 42 * 86400000)
    .map(w => w.distance_km ?? 0));
  // CROSS-TRAINING — en MINUTES et en TSS, jamais en kilomètres : 40 km de vélo et 2 km
  // de bassin ne s'additionnent pas, et une heure de home-trainer ou de renfo (aucune
  // distance) valait zéro donc restait invisible. Voir lib/coach/crossTraining.
  const cross = summarizeCross(workouts, now, 7);
  // La charge lit les séances du plan et les sept jours d'avant la réponse : la fatigue du moment, jamais une vieille course isolée.
  const chargeDes = oubli == null ? null : decaleJour(String(p?.km_semaine_declare_le).slice(0, 10), -7);
  const seancesDeCharge = historiqueLu.filter((w) => compte(w) || (chargeDes != null && String(w.date).slice(0, 10) >= chargeDes));
  const chargeLue = computeLoad(seancesDeCharge, now);
  // Un marathon mis à part gonfle la charge de fond : deux semaines après, il relâchait le frein du volume et la coupe de la sortie longue
  // (15 km au lieu de 13). Partout, la lecture la plus prudente des deux, avec et sans lui.
  const sansAPart = seancesDeCharge.filter((w) => !(isRun(w.sport) && aPart(w)));
  const chargeSans = sansAPart.length < seancesDeCharge.length ? computeLoad(sansAPart, now) : chargeLue;
  const load = { ...chargeLue, acr: Math.max(chargeLue.acr, chargeSans.acr), tsb: Math.min(chargeLue.tsb, chargeSans.tsb) };
  // Jours sans COURIR : randonner tous les jours ne maintient pas la spécificité.
  // Compter la rando ici masquait une coupure de course sous une fausse régularité.
  const daysSinceLast = (() => { const r = runs[0]; return r?.date ? Math.floor((now - new Date(r.date).getTime()) / 86400000) : null; })();
  const restDays7 = Math.max(0, 7 - new Set(workouts.filter(w => now - new Date(w.date).getTime() <= 7 * 86400000).map(w => String(w.date).slice(0, 10))).size);
  // Répartition 80/20 : une randonnée soutenue passe du temps en Z3 sans être une
  // séance intense. La compter retirerait à tort une qualité au budget de la semaine.
  const recent14 = workouts.filter(w => isRun(w.sport) && now - new Date(w.date).getTime() <= 14 * 86400000);
  // FC max de repli (baseline → max observé en séance → formule d'âge) — sert à CLASSER l'effort
  // ET à estimer la VMA. Les imports intervals.icu étiquettent souvent TOUT en « easy » : on lit la FC.
  // ⚠️ LE MAXIMUM RÉELLEMENT ENREGISTRÉ CES SIX DERNIERS MOIS — pas sur les 60 dernières
  // séances. `fcMaxRes` porte la ligne la plus haute de la fenêtre (requête dédiée) ; avant le
  // 07/11/2026, de toute la table : un pic ancien faisait des zones trop hautes.
  const obsMaxHr0 = Math.max(0, ...workouts
    .filter(w => now - new Date(String(w.date).slice(0, 10) + "T12:00:00Z").getTime() <= PIC_FC_JOURS * 86400000)
    .map(w => num(w.max_hr) ?? 0),
    num((fcMaxRes.data as { max_hr?: number } | null)?.max_hr) ?? 0);
  // FC max DE RÉFÉRENCE : celle du test (baseline) d'abord, sinon celle saisie à l'inscription,
  // sinon celle de la MONTRE (réglage intervals.icu porté par ses séances Garmin, 07/11/2026).
  const gmFc = ((p as Record<string, unknown> | null)?.garmin_metrics ?? null) as Record<string, unknown> | null;
  const maxHrDeclare = maxDeReference(num(b?.max_hr) ?? num(p?.max_hr), gmFc?.maxHR);
  // ⚠️ LA FC MAX : UNE SEULE DÉFINITION, `fcMaxConnue` (lib/coach/fcCible, 12/11/2026), la même
  // pour le classement des séances, la VMA estimée, les zones, la discipline des footings, Jour J,
  // le bilan, le Ghost Runner et la montre. Jamais sous un battement réellement atteint (la plus
  // haute entre déclarée et pic > 150), sinon le seuil mesuré ÷ 0,92, sinon `null` :
  //  · PLUS 190 (12/11/2026) — il partait à l'IA comme « ~190 (obs.) » ;
  //  · PLUS 220 − ÂGE (Cyprien, 12/11/2026 : « la refuser partout ») ;
  //  · jamais une FC MOYENNE (un footing à 155 bpm devenait un effort à 100 %).
  // Sans FC max : séances jugées sur leur TYPE, ni relecture d'exécution ni pente (plus bas).
  const fcMaxRef = fcMaxConnue({ declaree: maxHrDeclare, observee: obsMaxHr0, seuil: seuilMesure(b?.lt_hr, gmFc?.lthr) });
  const fcMaxSource = fcMaxRef.source;
  const fcMaxEst: number | null = fcMaxRef.max;
  // ── LES CIBLES DE FC MESURÉES (07/11/2026) ─────────────────────────────────
  // FC max réellement atteinte ou déclarée, FC de repos déclarée sinon celle de la montre,
  // seuil mesuré. Les footings récents (≥ 20 min, 60 jours) servent à suivre l'athlète
  // qui court PLUS facile que la théorie (`cibleEndurance`). Rien pour le palier gratuit :
  // il ne lit aucune fréquence cardiaque.
  // ── MÉTÉO RÉELLE (lue ICI, avant les cibles de FC qui en dépendent) ──────────
  // Pas la température de la montre (capteur au poignet) mais le relevé et les PRÉVISIONS à la
  // position d'entraînement. Le palier gratuit n'a pas de position (liste blanche du profil).
  const lat = num(p?.last_lat), lon = num(p?.last_lon);
  // Prévisions ET altitude en une seule requête : MET Norway renvoie les deux. Déjà lues
  // par un autre contexte du même athlète (`LectureContexte.meteo`) : on les reprend.
  const weather = lecture.meteo
    ? { days: lecture.meteo.forecast, elevationM: lecture.meteo.altitude.elevationM }
    : lat != null && lon != null
    ? await previsionsServeur(lat, lon, { fuseau, userId, url: "coach" })
    : { days: [], elevationM: null };
  const forecast = weather.days;
  // La FC max de la SAISON (`fcMaxSaison`) : en hiver, des zones calées sur le pic de l'été
  // sont trop hautes. Deux pics lus à part ; une lecture ratée garde la référence. Sans hiver
  // déjà enregistré, l'air froid de la semaine (`airFroid`) retire 5 bpm.
  const picsDeSaison = objectifSeul ? null : await picsSaison(sb as never, userId, now);
  const ciblesFc: CiblesFc | null = objectifSeul ? null : ciblesFcAthlete(
    avecSaison(referencesFc({
      maxDeclaree: maxHrDeclare, maxObservee: obsMaxHr0,
      repos: num(b?.resting_hr) ?? num(p?.resting_hr) ?? num((((p as Record<string, unknown> | null)?.garmin_metrics) as Record<string, unknown> | null)?.restingHR),
      seuil: seuilMesure(b?.lt_hr, gmFc?.lthr),
    }), picsDeSaison, airFroid(forecast)),
    fcFootings,
  );
  // Une séance est « dure » si son TYPE le dit OU si la FC révèle un effort élevé (≥ 90 % FCmax).
  // ⚠️ `isHardType` ne suffit PAS : mesuré sur 60 séances de ce compte, intervals.icu
  // n'émet que deux étiquettes, « easy » et « trail ». La FC est donc le seul juge réel.
  // ⚠️ ET LE FOOTING COURU TROP VITE (07/11/2026). Le seul seuil « dur » était 85 % de la FC
  // max : 180 bpm pour une FC max de 212. Un « Footing en endurance » couru à 170 bpm (cas
  // réel relevé le 09/10) passait pour facile, et le plan pouvait placer une VMA
  // le lendemain. Au-delà du haut de sa zone d'endurance + 5 bpm (`ciblesFcAthlete`), une
  // course de 20 min et plus compte comme une séance dure : 48 h avant la prochaine qualité,
  // et elle entre dans le budget de la semaine (`qualiteRecente`).
  // ⚠️ NI LE TEMPS EN ZONE 4 (21/12/2026) : 18 km avec 17 min en zone 4 et une FC moyenne basse passaient pour faciles, et
  // le plan posait une séance dure le lendemain. Le texte dit « elles comptent comme des séances dures » : c'est vrai.
  const dureParFc = (w: Wk) => isHardType(w.type) || (fcMaxEst != null && w.avg_hr != null && w.avg_hr >= fcMaxEst * PART_FC_DURE)
    || (isRun(w.sport) && footingTropIntense(w.avg_hr, w.duration_seconds, ciblesFc));
  const estSeanceDure = (w: Wk) => isHardType(w.type) || (fcMaxEst != null && w.avg_hr != null && w.avg_hr >= fcMaxEst * PART_FC_DURE)
    || (isRun(w.sport) && zone4Dure(Array.isArray(w.hr_zone_seconds) ? w.hr_zone_seconds as number[] : null,
      (w.duration_seconds ?? 0) >= 75 * 60 || /trail/i.test(`${w.sport} ${w.type}`) || (w.elevation_gain_m ?? 0) >= 20 * (w.distance_km ?? Infinity)));
  const isHardWk = (w: Wk) => estSeanceDure(w)
    || (isRun(w.sport) && footingTropIntense(w.avg_hr, w.duration_seconds, ciblesFc));
  const hardShare = recent14.length ? Math.round(recent14.filter(isHardWk).length / recent14.length * 100) : null;
  // ── LE VRAI 80/20 : en TEMPS passé par zone, pas en nombre de séances ──
  // Compter les séances est trompeur : deux fractionnés courts dans une semaine de
  // plusieurs heures restent ~80 % facile. Seul le temps en zone tranche. Les secondes
  // par zone arrivent désormais d'intervals.icu (Z1-Z2 = facile, Z3+ = intensité).
  // ⚠️ UNE COURSE N'EST PAS UN FOOTING. Un marathon (près de 2 h 40 en zone 4-5) pesait
  // à lui seul 80 % du temps des quatorze jours : le calendrier du coureur affichait
  // « Tes footings sont courus trop vite » sous chaque footing de sa récupération (relevé
  // le 05/11/2026). Les jours de course connus (l'objectif et celui qu'il a remplacé) sont
  // donc écartés, et il faut au moins trois sorties et une heure pour parler de répartition.
  const joursDeCourse = new Set([objectifDeclare?.raceDate, objectifDeclare?.precedente?.raceDate]
    .filter((d): d is string => typeof d === "string" && d.length >= 10).map((d) => d.slice(0, 10)));
  const zonesLues = recent14.filter((w) => Array.isArray(w.hr_zone_seconds) && !joursDeCourse.has(String(w.date).slice(0, 10)));
  // La plus longue sortie FACILE des 28 derniers jours, sur route (lib/coach/sortieLongueCourte) : ni course, ni trail,
  // ni séance dure, et une FC lue sous 80 % de la FC max. Sans FC, elle n'est pas facile : on ne le suppose pas.
  const referenceLongueKm = referenceFacileKm(runs
    .filter((w) => now - new Date(`${String(w.date).slice(0, 10)}T12:00:00Z`).getTime() <= REFERENCE_JOURS * 86400000
      && !joursDeCourse.has(String(w.date).slice(0, 10)) && !/trail/i.test(`${w.sport} ${w.type}`)
      && (w.elevation_gain_m ?? 0) < 20 * (w.distance_km ?? 0))
    .map((w) => ({ km: Number(w.distance_km) || 0, dureeSec: Number(w.duration_seconds) || 0,
      facile: !isHardWk(w) && estSortieFacile(w.avg_hr, fcMaxEst) })));
  const zoneTotals = zonesLues.reduce((acc, w) => {
    const z = w.hr_zone_seconds as number[];
    acc.easy += (z[0] ?? 0) + (z[1] ?? 0);
    acc.hard += z.slice(2).reduce((a, b) => a + (b ?? 0), 0);
    return acc;
  }, { easy: 0, hard: 0 });
  const zoneTotal = zoneTotals.easy + zoneTotals.hard;
  const hardTimePct = zonesLues.length >= 3 && zoneTotal >= 3600 ? Math.round((zoneTotals.hard / zoneTotal) * 100) : null;
  // D'OÙ VIENT CE TEMPS (lib/coach/causeIntensite) : des footings trop rapides, des séances du plan, ou des sorties
  // rapides en plus. Chaque qualité prescrite prend la sortie dure la plus proche ; un jour où le plan demandait un
  // footing reste un footing, même couru en zone 4.
  const joursDurs = recent14.filter((w) => isRun(w.sport) && isHardWk(w)).map((w) => String(w.date).slice(0, 10));
  // La prescription d'aujourd'hui ou de demain n'excuse pas la sortie d'hier : le plan est en train de la réécrire
  // (même règle que `qualiteRecente`). Celle d'aujourd'hui compte seulement si aujourd'hui a été couru.
  const qualitesFaites = qualitesHonorees(coachSessions.filter(estQualitePrescrite).map((c) => String(c.date).slice(0, 10))
    .filter((d) => (ecartJours(todayStr, d) ?? -1) >= (joursDurs.includes(todayStr) ? 0 : 1)), joursDurs, DECALAGE_TOLERE_JOURS);
  // La sortie longue AVEC BLOC, courue comme prescrite : ni un footing trop rapide, ni une sortie en plus.
  const longuesABloc = new Set(coachSessions.filter((c) => /long/i.test(String(c.sessionType ?? ""))
    && Array.isArray(c.tags) && c.tags.some((t) => /sp[ée]cifique|tempo|seuil/i.test(String(t)))).map((c) => String(c.date).slice(0, 10)));
  const facilesPrevus = new Set(coachSessions.filter((c) => /endurance|footing|long/i.test(String(c.sessionType ?? ""))).map((c) => String(c.date).slice(0, 10)));
  const natureSortie = (w: Wk): NatureSortie => {
    const jour = String(w.date).slice(0, 10);
    if (isHardWk(w) && (qualitesFaites.has(jour) || longuesABloc.has(jour))) return "qualite";
    return !facilesPrevus.has(jour) && estSeanceDure(w) ? "rapide" : "footing";
  };
  const causeZ3 = causeIntensite(zonesLues.map((w) => ({ zones: w.hr_zone_seconds as number[], nature: natureSortie(w) })));

  // Les fenêtres qui suivent sont exprimées en JOURS CIVILS, plus en nombre de lignes.
  // Mesuré le 05/09/2026 sur un compte réel : « les 14 dernières lignes » de VFC couvraient
  // 19 jours et « les 7 dernières nuits » en couvraient 12, parce que la montre n'est pas
  // portée tous les jours. La base annoncée au coach n'était donc pas celle qu'il lisait.
  const dansLesJours = (d: string | null | undefined, jours: number) => {
    const t = d ? Date.parse(String(d).slice(0, 10) + "T12:00:00Z") : NaN;
    return Number.isFinite(t) && now - t <= jours * 86400000;
  };
  const hrvVals = hrv.filter(h => dansLesJours(h.date, 14)).map(h => h.hrv_ms).filter((v): v is number => v != null);
  const hrvLatest = hrvVals[0] ?? null;
  const hrvBase = hrvVals.length >= 3 ? Math.round(hrvVals.reduce((a, c) => a + c, 0) / hrvVals.length) : null;
  // La MÊME zone normale (± 6 %) que l'état juste en dessous : « 88 ms pour une base de 92 →
  // fatigue possible » à côté de « état : optimal » donnait deux lectures contraires au coach.
  const hrvTrend = hrvLatest != null && hrvBase != null
    ? { recovery: "sous sa zone normale → fatigue possible", optimal: "dans sa zone normale (± 6 %)", competition: "au-dessus de sa zone normale → frais" }[etatRelatif(hrvLatest, hrvBase)]
    : "n/c";
  // L'état : la dernière mesure face à SA base (zone normale ± 6 %), plus un seuil absolu
  // qui classait 49 matins sur 77 « compétition » chez qui vit à 90 ms. Une mesure de
  // plus de deux jours ne décrit plus aujourd'hui, et « optimal » par défaut affirmait
  // un état sans aucune donnée : on dit ce qu'on ne sait pas.
  // ⚠️ SUR LA BASE DE 14 JOURS ci-dessus, pas sur les 14 dernières MESURES de la série :
  // mesuré le 12/10/2026 sur un compte réel, les 14 mesures remontaient au 16/09
  // (un 38 ms) et donnaient « optimal » à 83 ms, juste au-dessus d'une ligne disant « 83 ms
  // pour une base de 91 → sous sa zone normale ». Deux lectures contraires, même invite.
  const ageVfc = hrv[0] ? ecartJours(todayStr, hrv[0].date) : null;
  const state = ageVfc == null ? "inconnu (aucune VFC reçue)"
    : ageVfc > FRAICHEUR_JOURS ? `inconnu (dernière VFC il y a ${ageVfc} j)`
    : hrvLatest != null && hrvBase != null ? etatRelatif(hrvLatest, hrvBase)
    : hrv[0].physiological_state;
  // Un score ABSENT n'est pas un score de 0 : `?? 0` transformait une nuit non notée par
  // la montre en nuit catastrophique. (Aucune sur ce compte, mais toutes les montres ne
  // renseignent pas ce champ.)
  const scoresSommeil = sleep.filter(d => dansLesJours(d.date, 7)).map(d => d.sleep_score).filter((v): v is number => v != null);
  const sleepAvg = scoresSommeil.length ? Math.round(scoresSommeil.reduce((a, b) => a + b, 0) / scoresSommeil.length) : null;
  // Sommeil de cette nuit pris en compte SEULEMENT s'il est récent (montre portée) : la nuit datée
  // d'aujourd'hui ou d'hier, EN JOURS DU COUREUR. C'est exactement ce que l'ancien calcul (`now` à
  // moins de 48 h de minuit UTC) retenait en journée ; la nuit, il retenait aussi celle d'avant-hier,
  // et une vieille mauvaise nuit abaissait le niveau de forme du jour 0 (relecture du 16/11/2026).
  // Date illisible : pas de nuit retenue, comme avant.
  const freshSleep = sleep[0]?.date && (ecartJours(todayStr, String(sleep[0].date)) ?? Infinity) === 0 ? sleep[0] : null;
  const lastSleepMin = freshSleep?.total_sleep_min ?? null;

  // Douleurs = formulaire post-séance ET espace Santé. Une déclaration se périme au
  // bout de 14 jours : une gêne signalée il y a un mois ne doit pas brider l'athlète
  // indéfiniment s'il ne l'a pas re-signalée.
  // ⚠️ UNE DOULEUR DÉCLARÉE PASSÉE NE DOIT PLUS BRIDER LE PLAN. Jusqu'au 23/09/2026 elle
  // ne s'éteignait QUE par péremption : une déclaration faite pour essayer l'application
  // retirait de l'intensité pendant deux semaines. L'athlète peut désormais dire « c'est
  // passé », « ça va mieux » ou « ça empire » ; seul « c'est passé » l'efface, et la
  // tendance part au coach avec la douleur.
  // ── LES CONSIGNES DU KINÉSITHÉRAPEUTE, saisies par le coureur (lib/health/consignesKine) ──
  //    Une lecture en panne n'est pas « aucune consigne » : on refuse de bâtir le contexte,
  //    comme pour les douleurs (le plan en place reste, le passage suivant réessaie).
  // La plus récente : deux lignes (double clic) ne doivent pas faire échouer `maybeSingle`.
  const { data: lignesConsignes, error: eConsignes } = await sb.from("notifications").select("data")
    .eq("user_id", userId).eq("type", TYPE_CONSIGNES).order("created_at", { ascending: false }).limit(1);
  if (estUnePanne({ error: eConsignes })) throw new Error(`Consignes du kiné illisibles : ${eConsignes?.code ?? "?"} ${eConsignes?.message ?? ""}`);
  const consignes = consignesEnVigueur(((lignesConsignes ?? []) as { data?: unknown }[])[0]?.data, todayStr);
  // Finies depuis peu : le premier jour où le test VMA est de nouveau permis (24/12/2026). Le reste du plan n'en dépend pas.
  const testVmaDesLe = testPermisApresKine(((lignesConsignes ?? []) as { data?: unknown }[])[0]?.data, todayStr);
  // ── LE BILAN DU MATIN (Santé, lot 2) : celui de CE jour seulement. Une lecture en panne n'est
  //    pas « aucun bilan » : on refuse de bâtir le contexte, comme pour les consignes.
  //    Le jour du COUREUR, comme la route qui l'écrit (cookie `pacevo_tz`).
  const { data: lignesBilan, error: eBilan } = await sb.from("notifications").select("data")
    .eq("user_id", userId).eq("type", TYPE_BILAN).order("created_at", { ascending: false }).limit(3);
  if (estUnePanne({ error: eBilan })) throw new Error(`Bilan du matin illisible : ${eBilan?.code ?? "?"} ${eBilan?.message ?? ""}`);
  // Ou le LENDEMAIN : tant que le fuseau d'un coureur d'Asie ou d'Océanie n'est pas encore connu du
  //    serveur (compté à l'heure de Paris), son matin tombe la veille ici (relecture du 10/11/2026).
  const lendemain = (() => { const d = new Date(`${todayStr}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + 1); return d.toISOString().slice(0, 10); })();
  const lignesB = (lignesBilan ?? []) as { data?: unknown }[];
  const bilan = bilanDuJour(lignesB, lendemain) ?? bilanDuJour(lignesB, todayStr);
  const effetDuBilan = effetBilan(bilan);
  // ── LES CHOIX DU COUREUR (lib/coach/joursBloques) : jours bloqués, et ce qu'il veut sans objectif. Une panne
  //    n'est pas « aucun choix » : une séance tomberait le jour qu'il a bloqué. Le plan en place reste.
  const { data: lignesBloqueesLues, error: eBloques } = await sb.from("notifications").select("data")
    .eq("user_id", userId).eq("type", TYPE_JOUR_BLOQUE).gte("data->>date", decaleJour(todayStr, -ABSENCE_RELUE_JOURS)).order("data->>date", { ascending: true }).limit(800);
  if (estUnePanne({ error: eBloques })) throw new Error(`Jours bloqués illisibles : ${eBloques?.code ?? "?"} ${eBloques?.message ?? ""}`);
  const ignore = lecture.sansDepart;
  const lignesBloquees = !ignore ? lignesBloqueesLues : (lignesBloqueesLues as { data?: unknown }[] | null)?.filter((l) => {
    const d = String((l.data as { date?: unknown } | null)?.date ?? "").slice(0, 10);
    return d < ignore.du || d > ignore.au;
  }) ?? null;
  const joursBloques = datesBloquees(lignesBloquees as { data?: unknown }[] | null).filter((d) => d >= todayStr);
  // LES ABSENCES (lib/coach/absences, 22/12/2026) : des jours bloqués qui portent une période. Celle qui vient de finir
  // est relue aussi : au retour, l'arrêt a une cause connue, et le motif n'accuse pas la montre.
  const absences = absencesDe(lignesBloquees as { data?: unknown }[] | null);
  const absenceEnCours = absences.find((a) => a.du <= todayStr && a.au >= todayStr && joursBloques.includes(todayStr)) ?? null;
  /** Le premier jour non bloqué quand aujourd'hui l'est, absence déclarée ou jours bloqués un par un. */
  const retourBloque = jourDeRetour(joursBloques, todayStr);
  const retourAbsence = absenceEnCours ? retourBloque : null;
  const { data: lignesReglages, error: eReglages } = await sb.from("notifications").select("data")
    .eq("user_id", userId).eq("type", "user_settings").order("created_at", { ascending: false }).limit(1);
  if (estUnePanne({ error: eReglages })) throw new Error(`Réglages illisibles : ${eReglages?.code ?? "?"} ${eReglages?.message ?? ""}`);
  // Un objectif (ou une course A) à venir l'emporte toujours : la préparation reprend d'elle-même.
  const sansObjectif = objective ? null : choixSansObjectif(((lignesReglages ?? []) as { data?: unknown }[])[0]?.data);
  // ── « C'ÉTAIT MA SORTIE LONGUE » (lib/coach/longueAvancee) : une panne n'est pas « rien déclaré ».
  const { data: lignesLongue, error: eLongue } = await sb.from("notifications").select("data")
    .eq("user_id", userId).eq("type", TYPE_LONGUE_AVANCEE).order("created_at", { ascending: false }).limit(1);
  if (estUnePanne({ error: eLongue })) throw new Error(`Sortie longue déclarée illisible : ${eLongue?.code ?? "?"} ${eLongue?.message ?? ""}`);
  // ── LE QUESTIONNAIRE D'APTITUDE (lot 3) : une panne n'est pas « rien à signaler ».
  const { data: lignesApt, error: eApt } = await sb.from("notifications").select("data")
    .eq("user_id", userId).eq("type", TYPE_APTITUDE).order("created_at", { ascending: false }).limit(1);
  if (estUnePanne({ error: eApt })) throw new Error(`Questionnaire d'aptitude illisible : ${eApt?.code ?? "?"} ${eApt?.message ?? ""}`);
  // Avec le profil : « Antécédent cardiaque » ou « Hypertension » déclarée vaut une situation cochée (23/12/2026).
  const aptitudeAttente = avisAttenduAvecProfil(lireAptitude(((lignesApt ?? []) as { data?: unknown }[])[0]?.data),
    (profileRes.data as { health_conditions?: unknown } | null)?.health_conditions);
  const MOT_DOULEUR_PIRE = "en aggravation selon l'athlète";
  const declaredPains = libellesActifs(
    ((painRes.data ?? []) as { id?: string; data: Douleur | null }[]).map((n) => ({ ...(n.data ?? {}), id: n.id })),
    todayStr,
    { mieux: "en amélioration selon l'athlète", pire: MOT_DOULEUR_PIRE },
  );
  /** Une douleur encore active que le coureur déclare « pire » (lue par le plancher de la reprise). */
  const douleurPire = declaredPains.some((d) => d.includes(MOT_DOULEUR_PIRE));
  // ⚠️ UNE DOULEUR COCHÉE APRÈS UNE SÉANCE NE S'ÉTEIGNAIT JAMAIS (09/11/2026) : elle pesait
  // tant que son ressenti restait parmi les cinq derniers, sans bouton « c'est passé ».
  // Désormais : 14 jours, « c'est passé » (Santé), ou un « Aucune douleur » plus récent
  // (lib/health/douleursSeance).
  const douleursCochees = douleursDeSeance(feedback.map((f) => f.data ?? {}), todayStr);
  const pains = [...new Set([
    ...douleursCochees.map((d) => d.zone),
    ...declaredPains,
  ])];
  /** Les mêmes, avec leur emplacement, leur niveau et leur date (`lib/coach/gardesSemaine`). */
  const douleursLues: DouleurLue[] = [
    ...actives(((painRes.data ?? []) as { id?: string; data: Douleur | null }[]).map((n) => ({ ...(n.data ?? {}), id: n.id })), todayStr)
      .map((d) => ({ zone: String(d.zone), slot: d.slot, level: d.level, date: String(d.date), etat: d.etat, majA: d.majA })),
    ...douleursCochees.map((d) => ({ zone: d.zone, date: d.date })),
  ];
  const lastRpe = feedback[0]?.data?.rpe ?? null;
  // TENDANCE du ressenti, pas seulement la dernière valeur. Un athlète qui trouve ses
  // 3 dernières séances difficiles est en train de sur-solliciter, même si sa VFC et son
  // sommeil paraissent bons — le ressenti précède souvent les marqueurs physiologiques.
  const recentRpe = feedback.map(f => f.data?.rpe).filter((r): r is number => typeof r === "number").slice(0, 3);
  const rpeAvg = recentRpe.length >= 2 ? Math.round((recentRpe.reduce((a, b) => a + b, 0) / recentRpe.length) * 10) / 10 : null;
  const rpeHigh = rpeAvg != null && rpeAvg >= 7;
  // Notes libres récentes de l'athlète (sensations, douleur précise…) → vues par le coach.
  const fbNotes = feedback.map(f => f.data?.note?.trim()).filter((n): n is string => !!n).slice(0, 3);

  // FC déclarées : la baseline (mesurée avec le test) prime, sinon ce que l'athlète a
  // renseigné à l'inscription (facultatif — migration 029). `null` s'il n'a rien dit :
  // le coach déduit alors tout seul (max observé en séance, montre pour la FC de repos).
  const maxHr = maxHrDeclare, restHr = num(b?.resting_hr) ?? num(p?.resting_hr), ltHr = num(b?.lt_hr);
  const vmaStored = num(b?.vma_kmh);
  const garminVo2 = num((p as Record<string, unknown> | null)?.garmin_vo2max);
  // VMA, par fiabilité : test enregistré → efforts réels (reflète l'allure de course) → dérivée de la
  // VO2max Garmin (repli) → repli FC. Garantit le MÊME chiffre côté coach et côté client.
  // Meilleurs efforts mesurés : disponibles avant tout le reste car ils fondent la VMA.
  const paceCurve = (p?.pace_curve ?? null) as import("@/lib/intervals/performance").PaceCurve | null;
  // ACCLIMATATION À LA CHALEUR, calculée ICI et pas plus bas : elle sert à relire les
  // performances, et la VMA se calcule avant le bloc météo. On la déduit des séances
  // elles-mêmes, qui portent toutes leur température — aucune requête supplémentaire.
  // Un athlète acclimaté souffre moins : on corrige donc MOINS son chrono.
  const acclimVma = acclimatationDesSeances(workouts as never, now);

  // UN SEUL calcul de VMA pour toute l'application (cf. lib/running/fitness.ts) : quatre
  // chaînes divergentes coexistaient, et le tableau de bord ignorait la courbe d'allure.
  // ── LA RÈGLE DU 16/12/2026 (validée par Cyprien) : la REPRISE borne toutes les sources ──────────────
  // La même que chaque écran (`repriseVma`) : dernier arrêt de 6 jours ou plus lu sur les séances de la VMA,
  // et dernière douleur déclarée (`pain_report`, déjà lue plus haut, sa panne LÈVE). Palier gratuit (séances
  // non lues) : l'arrêt se lit sur l'historique long, déjà lu pour tous les paliers.
  const blessureVma = derniereBlessureDeclaree((painRes.data ?? []) as { data?: unknown }[]);
  // La dernière douleur NON GUÉRIE : elle seule interdit d'estimer la VMA depuis un effort d'avant une coupure.
  const blessureNonGuerieVma = derniereBlessureNonGuerie((painRes.data ?? []) as { data?: unknown }[]);
  const repriseDeLaVma = repriseVma((objectifSeul ? histRuns : seancesVma) as never, now, blessureVma);
  // La VMA des séances, gardée pour dire D'OÙ vient une estimation (avant une coupure : `vmaAvantReprise`).
  const vmaDesSeancesCoach = objectifSeul ? null : vmaDesSeances(seancesVma as never, fcMaxEst, now, repriseDeLaVma, blessureNonGuerieVma);
  const { vma, source: vmaSource, testPerime, aRemesurer: vmaARemesurer } = effectiveVma({
    vmaStored, testedAt: b?.tested_at != null ? String(b.tested_at) : null, paceCurveBest: paceCurve?.best, courbeAu: paceCurve?.at ?? null, garminVo2,
    reprise: repriseDeLaVma, maintenant: now,
    // Palier gratuit : la VMA du TEST, rien d'autre. L'estimer depuis les séances, c'est
    // précisément l'analyse que ce palier ne fait pas.
    // Même tri d'efforts que la VMA affichée (`fcMaxPourEfforts`, 12/11/2026) : sans FC max, le pic
    // des séances reste un garde-fou au lieu d'aucun tri.
    // LA lecture des efforts, la même que chaque écran (`effortDesSeances`, 12/11/2026) : les séances des
    // 120 derniers jours (13/11/2026), course seulement, FC max commune, acclimatation à la chaleur.
    // 17/11/2026 : `vmaDesSeances`, la MÊME que les écrans et `getEffectiveVma` — l'effort réel, sinon
    // l'estimation des sorties récentes. L'estimation était le repli du seul coach (Cyprien : « l'afficher partout »).
    fromRuns: vmaDesSeancesCoach?.vma ?? null,
  });
  const vmaIsEst = vmaSource !== "test" && vma != null;

  /**
   * ALLURE D'ENDURANCE : MESURÉE en zone 2, pas déduite d'un pourcentage de VMA.
   *
   * Une allure facile se définit par la FRÉQUENCE CARDIAQUE. Le rapport FC↔allure varie
   * trop d'un coureur à l'autre pour qu'un « 70 % de VMA » convienne à tout le monde :
   * mesuré sur le compte de production, l'écart était de 33 s/km, ce qui plaçait le
   * « footing » prescrit en zone 3 — et l'application reprochait ensuite à l'athlète de
   * courir trop vite. `null` si l'historique ne permet pas de conclure : on retombe
   * alors sur le pourcentage de VMA, et le briefing le dit.
   */
  // ⚠️ LES MÊMES RÉFÉRENCES QUE PARTOUT AILLEURS. Cette chaîne recalculait la FC max dans
  // son coin (`b.max_hr ?? observé`) : elle ignorait donc la FC déclarée au profil ET la
  // règle « jamais sous le maximum réellement atteint ». `fcMaxEst` porte déjà les deux.
  const easyPaceMesure = easyPaceFromHeartRate(
    runs,
    fcMaxEst,
    restHr ?? num((((p as Record<string, unknown> | null)?.garmin_metrics) as Record<string, unknown> | null)?.restingHR),
    acclimVma,
  );

  // ── TRAJECTOIRE DE CAPACITÉ — plateau et projection au jour J ────────────────
  // La courbe d'allure disait « où il en est » ; l'historique dit « où il va ».
  // Deux usages, tous deux impossibles sans série temporelle :
  //   · PLATEAU — stagner pendant que la charge monte est le signal qu'il faut CHANGER
  //     de stimulus, pas en rajouter. C'est l'erreur la plus coûteuse d'un plan
  //     automatique : il ne sait qu'ajouter, et il ajoute jusqu'à la blessure.
  //   · PROJECTION — annoncer « il te faut 20,2 km/h, tu es à 17,6 » sans dire si
  //     l'écart se réduit, c'est répéter un constat d'échec. La pente réelle permet de
  //     proposer un objectif atteignable au lieu d'un objectif décoratif.
  const curvePts = (() => {
    const hist = Array.isArray(paceCurve?.history) ? paceCurve!.history! : [];
    const pts = hist
      .filter(h => h?.at && typeof h.vma === "number" && h.vma! > 5)
      .map(h => ({ t: new Date(h.at).getTime(), v: h.vma! }));
    // Le relevé courant complète la série s'il est plus récent que le dernier point.
    const cur = vmaFromPaceCurve(paceCurve?.best);
    // Un HORODATAGE, comme ceux de l'historique : l'instant réel, pas la fin du jour du coureur (qui
    // ajouterait un point jusqu'à 24 h dans le futur et allongerait la série, donc la pente).
    const at = paceCurve?.at ? new Date(paceCurve.at).getTime() : Date.now();
    if (cur && (!pts.length || at - pts[pts.length - 1].t > 86400000)) pts.push({ t: at, v: cur });
    return pts.sort((a, b) => a.t - b.t);
  })();

  /** Pente de la VMA en km/h par semaine (régression linéaire sur la série). */
  const vmaSlopePerWeek = (() => {
    if (curvePts.length < 3) return null;
    const span = curvePts[curvePts.length - 1].t - curvePts[0].t;
    if (span < 14 * 86400000) return null;   // moins de deux semaines : pas une tendance
    const xs = curvePts.map(p => (p.t - curvePts[0].t) / (7 * 86400000));
    const ys = curvePts.map(p => p.v);
    const mx = xs.reduce((a, b) => a + b, 0) / xs.length;
    const my = ys.reduce((a, b) => a + b, 0) / ys.length;
    const den = xs.reduce((s, x) => s + (x - mx) ** 2, 0);
    if (den <= 0) return null;
    const num2 = xs.reduce((s, x, i) => s + (x - mx) * (ys[i] - my), 0);
    return Math.round((num2 / den) * 1000) / 1000;
  })();

  // PLATEAU : progression quasi nulle alors que la charge chronique monte. Le seuil de
  // 0,05 km/h/sem correspond à ~1 s/km par semaine — en dessous, c'est du bruit.
  const ctlRising = load.ctl > 0 && load.acr > 1.05;
  const plateau = vmaSlopePerWeek != null && Math.abs(vmaSlopePerWeek) < 0.05 && ctlRising
    && (curvePts[curvePts.length - 1].t - curvePts[0].t) >= 21 * 86400000;


  // L'échelle unique (lib/running/niveau), nommée pour le prompt : plus de bornes recopiées.
  const niveauMesure = niveauDeVma(vma);
  const level = niveauMesure == null ? "à évaluer (VMA inconnue)"
    : ({ debutant: "débutant", intermediaire: "intermédiaire", confirme: "confirmé", elite: "expert/élite" } as const)[niveauMesure];

  // Zones FC (Karvonen) si dispo
  // ── ZONES DE FRÉQUENCE CARDIAQUE ─────────────────────────────────────────────
  // Deux constats. D'abord, `performance_baselines` est vide pour la plupart des
  // athlètes : `maxHr` valait null et le coach n'affichait AUCUNE zone (« ? »).
  // Ensuite, la FC au seuil lactique est MESURÉE par intervals.icu sur les efforts
  // réels — bien plus fiable qu'un « 220 − âge » dont l'écart-type dépasse 10 bpm.
  //
  // On ne bascule PAS pour autant sur les fractions de seuil à la Friel : sa zone
  // « endurance » (85-89 % du seuil) tombe ici à 163-173 bpm alors que l'athlète court
  // ses footings à 159. Prescrire cette zone l'aurait fait ACCÉLÉRER ses footings —
  // l'exact contraire de la discipline 80/20 que le coach passe son temps à défendre.
  //
  // On garde donc la réserve cardiaque (Karvonen) pour les zones faciles, en
  // l'alimentant avec la MEILLEURE FC max disponible ; et on réserve le seuil mesuré
  // à la zone qu'il définit littéralement : le seuil.
  const gm = (p as Record<string, unknown> | null)?.garmin_metrics as Record<string, unknown> | null | undefined;
  // 12/11/2026 : la MÊME source que la FC max (`seuilMesure` : test, puis montre).
  const lthrMeasured = seuilMesure(ltHr, gm?.lthr);
  // ⚠️ MÊME RÈGLE QU'EN HAUT (fcMaxEst) : la plus haute entre ce qui est DÉCLARÉ et ce qui
  // a été RÉELLEMENT enregistré. Prendre la déclaration seule faisait calculer toutes les
  // zones sous la réalité pour qui s'est sous-estimé à l'inscription.
  // 12/11/2026 : la MÊME valeur que `fcMaxEst` (fcMaxConnue) — plus de repli sur l'âge.
  const maxHrEff = fcMaxEst;
  const restHrEff = restHr ?? num(gm?.restingHR) ?? null;
  const hrZone = (lo: number, hi: number) => {
    // Zone de seuil : ancrée sur la mesure, pas sur un pourcentage d'un maximum.
    if (lo >= 0.8 && lthrMeasured != null && lthrMeasured > 120) {
      return `${Math.round(lthrMeasured * 0.95)}-${Math.round(lthrMeasured * 0.99)} bpm`;
    }
    return (maxHrEff != null && restHrEff != null)
      ? `${Math.round(restHrEff + (maxHrEff - restHrEff) * lo)}-${Math.round(restHrEff + (maxHrEff - restHrEff) * hi)} bpm`
      : null;
  };
  // Zones d'allure stockées (min/km)
  const paceZones = b && b.z2_min != null
    ? `Z1 ${num(b.z1_min)}-${num(b.z1_max)} · Z2 ${num(b.z2_min)}-${num(b.z2_max)} · Z3 ${num(b.z3_min)}-${num(b.z3_max)} · Z4 ${num(b.z4_min)}-${num(b.z4_max)} · Z5 ${num(b.z5_min)}-${num(b.z5_max)} (min/km)`
    : null;

  // Objectif + faisabilité
  let daysToRace: number | null = null, weeksToRace: number | null = null;
  const objLines: string[] = [];
  if (objective?.raceDate) {
    // Compté depuis le jour du coureur (`todayStr`, 16/11/2026) : l'horloge du serveur (UTC) affichait
    // un jour de trop (J-4 au lieu de J-3) entre minuit et 1 h, heure de Paris. La course, elle, était
    // posée à sa date : c'est le jour 0 du plan qui était la veille du coureur.
    // Date illisible : NaN, exactement comme le calcul d'avant (aucun nombre de jours inventé).
    daysToRace = ecartJours(String(objective.raceDate), todayStr) ?? Number.NaN;
    weeksToRace = Math.floor(daysToRace / 7);
    objLines.push(estOfficielle(objective)
      ? `• Course : ${objective.race} — ${objective.distanceKm} km, le ${objective.raceDate} (J-${daysToRace}, ~${weeksToRace} sem.)`
      // Un défi personnel le dit au modèle : sans ça, il parle de dossard, de ravitaillement
      // et de meneurs d'allure à quelqu'un qui court seul sur une piste.
      : `• Défi personnel, PAS une course officielle (ni dossard, ni ravitaillement, ni meneur d'allure : il court seul) : ${objective.race} — ${objective.distanceKm} km, le ${objective.raceDate} (J-${daysToRace}, ~${weeksToRace} sem.)`);
    objLines.push(`• Temps visé : ${objective.targetTime} → allure cible ${objective.targetPace}`);
    if (vma && objective.distanceKm && objective.targetSeconds) {
      const targetSpeed = objective.distanceKm / (objective.targetSeconds / 3600);
      const pctVma = Math.round((targetSpeed / vma) * 100);
      // Fraction de VMA réellement soutenable sur la distance → VMA requise pour le chrono visé.
      // La même table que l'allure des séances et que l'encadré (lib/coach/allureTenable) : une seule fraction de VMA.
      const frac = Math.round(partVmaTenable(objective.distanceKm) * 100);
      const reqVma = r1(targetSpeed / (frac / 100));
      const verdict = porteeObjectif(objective, vma)?.horsDePortee
        ? `⚠️ TRÈS ambitieux : ce chrono demande une VMA ~${reqVma} km/h (il est à ~${vma}${vmaIsEst ? " estimée" : ""}). Il faut un GROS travail de VMA d'ici la course, ou réviser l'objectif — sois honnête avec lui.`
        : pctVma < frac - 6
        ? "objectif confortable au vu de son niveau : il peut viser plus ambitieux."
        : "objectif cohérent avec son niveau actuel : la spécificité fera la différence.";
      objLines.push(`• Allure cible = ${pctVma} % VMA (un ${objective.distanceKm} km se court ~${frac} % VMA). ${verdict}`);
      const tenableSec = allureRameneeSec(objective, vma);
      if (tenableSec != null) objLines.push(`• ALLURE DES SÉANCES : ${Math.floor(tenableSec / 60)}'${String(tenableSec % 60).padStart(2, "0")}/km, le plus vite que sa forme permette aujourd'hui sur cette distance, PAS l'allure cible${porteeObjectif(objective, vma)?.horsDePortee ? " (il ne la tiendrait pas à l'entraînement). L'objectif reste enregistré : dis-le-lui clairement." : ", toute proche. L'objectif reste enregistré."}`);
      // Feuille de route concrète : combien de VMA gagner, à quel rythme, est-ce réaliste.
      if (reqVma > vma && weeksToRace && weeksToRace > 0) {
        const gain = r1(reqVma - vma);
        const perWk = Math.round((gain / weeksToRace) * 100) / 100;
        const realism = perWk <= 0.08 ? "réaliste avec un bon bloc VMA" : perWk <= 0.15 ? "ambitieux mais jouable avec 2 séances VMA/sem et de la régularité" : "très difficile dans le délai — propose-lui un objectif intermédiaire (ex. viser ~5-8 s/km de plus) puis le vrai chrono plus tard";
        objLines.push(`• Feuille de route : gagner +${gain} km/h de VMA en ${weeksToRace} sem (~+${perWk} km/h/sem) → ${realism}.`);
        // Confrontation à sa progression MESURÉE : c'est ce qui distingue un objectif
        // ajusté sur des faits d'un objectif décoratif répété de semaine en semaine.
        // Projection à pente constante, calculée ici car elle dépend de weeksToRace.
        const projectedVma = (vmaSlopePerWeek != null && vma)
          ? Math.round((vma + vmaSlopePerWeek * weeksToRace) * 10) / 10
          : null;
        if (vmaSlopePerWeek != null) {
          const trend = vmaSlopePerWeek > 0.02 ? `+${r1(vmaSlopePerWeek)} km/h/sem`
            : vmaSlopePerWeek < -0.02 ? `${r1(vmaSlopePerWeek)} km/h/sem (en BAISSE)` : "quasi nulle";
          objLines.push(`• PROGRESSION RÉELLE MESURÉE : ${trend}${projectedVma ? `, ce qui le projette à ~${projectedVma} km/h le jour J (il lui en faudrait ${reqVma})` : ""}.`);
          if (projectedVma != null && projectedVma < reqVma) {
            const sec = Math.round((objective.distanceKm / (projectedVma * frac / 100)) * 3600);
            const hh = Math.floor(sec / 3600), mm = Math.floor((sec % 3600) / 60), ss = sec % 60;
            const chrono = hh ? `${hh}h${String(mm).padStart(2, "0")}` : `${mm}'${String(ss).padStart(2, "0")}`;
            objLines.push(`• ⚠️ À CE RYTHME son objectif de ${objective.targetTime} n'est PAS atteignable : la projection donne plutôt ${chrono}. Propose-lui CE chrono comme cible révisée — un objectif ajusté sur des faits vaut mieux qu'un objectif décoratif qu'il ratera. Dis-le avec tact, en montrant d'abord le chemin parcouru.`);
          } else if (projectedVma != null) {
            objLines.push(`• ✅ À ce rythme son objectif est ATTEIGNABLE : dis-le-lui, c'est le meilleur carburant qui soit.`);
          }
        }
      } else if (reqVma <= vma) {
        objLines.push(`• Sa VMA actuelle suffit DÉJÀ pour le chrono : le travail = spécificité (tenir l'allure), endurance et pacing, pas plus de VMA brute.`);
      }
    }
  }

  // Historique présenté au coach : COURSE uniquement. Une randonnée de 2 h en montagne
  // arrivait ici étiquetée « Sortie longue 10,2 km @13'31/km » — le coach y lisait un
  // effondrement de forme là où l'athlète avait simplement marché en altitude.
  const last5 = runs.slice(0, 5).map(w => {
    const pace = w.distance_km && w.duration_seconds ? `${Math.floor((w.duration_seconds / 60) / w.distance_km)}'${String(Math.round(((w.duration_seconds / 60) / w.distance_km % 1) * 60)).padStart(2, "0")}/km` : "?";
    return `${String(w.date).slice(5, 10)} ${classifyRun(w, fcMaxEst)} ${r1(w.distance_km ?? 0)}km @${pace}${w.avg_hr ? ` ${w.avg_hr}bpm` : ""}${w.elevation_gain_m ? ` D+${w.elevation_gain_m}` : ""}`;
  });

  // ── ANALYSE APPROFONDIE — facteurs avancés (efficacité, forme, charge, sommeil, cycle) ──
  const vo2 = (garminVo2 != null && garminVo2 > 0) ? Math.round(garminVo2) : (vma ? Math.round(vma * 3.5) : null);
  // Efficacité aérobie : distance/min par battement sur séances faciles → tendance 21j vs 21j.
  const easyEF = (from: number, to: number) => {
    // Variable locale volontairement nommée `easyRuns` : un `runs` ici masquerait la
    // référence globale et laisserait croire que le sport est déjà filtré. Il ne l'était
    // pas — les randonnées entraient dans l'efficacité aérobie, dont elles ne disent rien.
    // ⚠️ LA FC, PAS SEULEMENT L'ÉTIQUETTE — et c'est ce que ce filtre ne faisait pas.
    // Le fichier documente pourtant vingt lignes plus haut (`isHardWk`) qu'intervals.icu
    // n'émet que deux étiquettes : mesuré sur ce compte, 305 séances sur 334 sont dites
    // « easy », séances à 180+ de moyenne comprises. L'efficacité aérobie — censée se
    // mesurer À FAIBLE INTENSITÉ — intégrait donc des séances dures : 3 sur 59 dans la
    // fenêtre courante, +0,39 % sur le chiffre, et 0,6 point sur une comparaison de
    // fenêtres jugée à ±2 %. Le verdict ne basculait pas ce jour-là ; rien ne garantit
    // qu'il ne bascule pas un autre jour, sur un athlète qui enchaîne les séances dures.
    const easyRuns = runs.filter(w => { const age = now - new Date(w.date).getTime(); return age > from * 86400000 && age <= to * 86400000 && !isHardWk(w) && !!w.avg_hr && !!w.distance_km && !!w.duration_seconds; });
    if (!easyRuns.length) return null;
    // Vitesse AJUSTÉE AU DÉNIVELÉ quand elle est disponible : comparer l'allure brute
    // d'une semaine en montagne à celle d'une semaine sur route ferait passer un athlète
    // en progression pour un athlète en train de s'effondrer.
    const speed = (w: Wk) => (w.gap_min_km && w.gap_min_km > 0)
      ? 1000 / w.gap_min_km
      : w.distance_km! * 1000 / (w.duration_seconds! / 60);
    return easyRuns.reduce((s, w) => s + speed(w) / w.avg_hr!, 0) / easyRuns.length;
  };
  const efR = easyEF(0, 21), efP = easyEF(21, 42);
  const efGap = runs.slice(0, 20).some(w => w.gap_min_km != null);
  const efTrend = efR != null && efP != null ? `${efR > efP * 1.02 ? "↑ en hausse (plus efficace à FC égale → tu progresses)" : efR < efP * 0.98 ? "↓ en baisse (fatigue/forme à surveiller)" : "→ stable"}${efGap ? " [calculé sur l\u2019allure AJUSTÉE AU DÉNIVELÉ, donc comparable entre plat et montagne]" : ""}` : null;
  // VFC : 7 derniers jours contre les 21 d'avant, sur assez de mesures (lib/coach/recuperation, 21/12/2026).
  const badNight = nuitDegradee(freshSleep);
  const jourNuits = jourDesNuits(sleep, todayStr);
  const dette = detteSommeil(sleep, jourNuits);
  const nuitsMauvaises = nuitsRepetees(sleep, jourNuits);
  const sommeilSemaine = !!dette || nuitsMauvaises;
  const tendance = tendanceVfc(hrv, todayStr, badNight || sommeilSemaine);
  const hrvWeekTrend = tendance.sens == null ? null
    : { hausse: "↑ en hausse (bonne adaptation)", baisse: "↓ en baisse (fatigue accumulée)", stable: "→ stable" }[tendance.sens];
  // Monotonie (Foster) — uniformité de la charge sur 7 j (>2 = risque surcharge/maladie).
  const dailyTss = Array.from({ length: 7 }, (_, i) => { const d = new Date(now - i * 86400000).toISOString().slice(0, 10); return workouts.filter(w => String(w.date).slice(0, 10) === d).reduce((s, w) => s + estimateTSS(w), 0); });
  const tMean = dailyTss.reduce((a, b) => a + b, 0) / 7;
  const tSd = Math.sqrt(dailyTss.reduce((a, b) => a + (b - tMean) ** 2, 0) / 7) || 1;
  const monotony = tMean > 0 ? Math.round((tMean / tSd) * 10) / 10 : 0;
  // Forme de course : mesurée sur des COURSES, évidemment. Mélanger randonnée et
  // course donnait « cadence 142,7 spm » et « foulée 0,9 m » pour un athlète qui court
  // à 176 spm et 1,16 m — le coach aurait corrigé un défaut technique inexistant.
  const recForm = runs.slice(0, 10);
  const avgOf = (key: keyof Wk) => { const v = recForm.map(w => num(w[key])).filter((x): x is number => x != null && Number.isFinite(x)); return v.length ? Math.round((v.reduce((a, b) => a + b, 0) / v.length) * 10) / 10 : null; };
  const cadence = avgOf("avg_cadence_spm"), power = avgOf("avg_power_watts"), vosc = avgOf("vertical_oscillation_cm"), gct = avgOf("ground_contact_ms"), stride = avgOf("stride_length_m"), decoupling = avgOf("cardiac_decoupling");
  // Sommeil détaillé + terrain + chaleur + cycle.
  const sl = sleep[0];
  const pctOf = (part?: number | null, tot?: number | null) => part && tot ? Math.round(part / tot * 100) : null;
  // Une phase à 0 min sur une nuit de plusieurs heures n'existe pas : c'est une mesure
  // manquante, pas un sommeil dégradé. On préfère ne rien dire que dire faux.
  const phaseMin = (v: number | null | undefined) => (v != null && v > 0 ? v : null);
  const deepPct = pctOf(phaseMin(sl?.deep_sleep_min), sl?.total_sleep_min), remPct = pctOf(phaseMin(sl?.rem_sleep_min), sl?.total_sleep_min);
  // Dénivelé COURU : c'est lui qui rend l'allure incomparable. Le D+ d'une randonnée
  // ne dit rien de la difficulté des footings.
  const elevWeek = Math.round(runs.filter(w => now - new Date(w.date).getTime() <= 7 * 86400000).reduce((s, w) => s + (w.elevation_gain_m ?? 0), 0));
  const temps = recForm.map(w => num(w.weather_temp_c)).filter((x): x is number => x != null && Number.isFinite(x));
  const avgTemp = temps.length ? Math.round(temps.reduce((a, b) => a + b, 0) / temps.length) : null;
  const cycle = p?.is_female_cycle_sync && p?.current_phase ? String(p.current_phase) : null;

  // ── PASSIF, TERRAIN & DÉNIVELÉ (déclarés par l'athlète) ──────────────────────
  // Trois leviers d'individualisation que la physiologie seule ne donne pas :
  // depuis combien de temps il court (tolérance à la charge), sur quoi il court
  // (surface = allures pertinentes + charge mécanique), et son rapport au D+.
  const runYears = num(p?.running_years);
  const expLabel = runYears == null ? null
    : runYears < 1 ? "moins d'un an de pratique (GRAND DÉBUTANT)"
    : runYears < 2 ? "1 an de pratique (débutant)"
    : runYears < 4 ? `${runYears} ans de pratique (encore jeune coureur)`
    : runYears < 8 ? `${runYears} ans de pratique (coureur installé)`
    : `${runYears} ans de pratique (long passif d'endurance)`;
  // Le passif compte AUTANT que la VMA : un tendon met des années à se renforcer.
  const expRule = runYears == null ? null
    : runYears < 1 ? "⚠️ MOINS D'UN AN DE COURSE : le système musculo-tendineux n'est PAS encore adapté, même si le cardio suit. Priorité absolue à la RÉGULARITÉ et au volume facile. Maximum 1 séance de qualité/semaine, courte. Pas de pliométrie, pas de sortie longue > 1 h 15, progression du volume ≤ +5 %/semaine (pas +10 %). La blessure n°1 du débutant vient d'un cardio qui va plus vite que les tendons."
    : runYears < 3 ? "Passif court (1-3 ans) : le cardio progresse plus vite que les tendons. Reste à 2 séances de qualité maximum, augmente le volume avant l'intensité, et garde une semaine allégée toutes les 4 semaines."
    : runYears >= 8 ? "Long passif (8 ans et +) : structure tendineuse solide, tolérance à la charge élevée. Tu peux oser des blocs denses, des doubles séances et des sorties longues ambitieuses si la fraîcheur suit."
    : "Passif solide (4-7 ans) : bonne tolérance à la charge, la périodisation classique s'applique pleinement.";

  // Terrains MULTIPLES (tableau `main_terrains`, repli sur l'ancienne colonne `main_terrain`).
  const terr = terrainCoachBlock(p?.main_terrains, p?.main_terrain);

  const ELEV: Record<string, { label: string; rule: string }> = {
    evite: { label: "évite le dénivelé", rule: "Il ÉVITE le dénivelé : ne lui impose pas de séance de côtes s'il n'en a pas besoin pour son objectif. Développe la force autrement (renforcement, lignes droites, éducatifs). SI l'objectif comporte du D+, introduis-le très progressivement et explique-lui pourquoi c'est indispensable." },
    modere: { label: "dénivelé modéré", rule: "Dénivelé modéré : 1 séance de côtes toutes les 1-2 semaines suffit, en complément de la qualité sur le plat." },
    aime: { label: "aime le dénivelé", rule: "Il AIME le dénivelé : sers-t'en. Les côtes remplacent avantageusement une séance de VMA (même sollicitation cardiaque, moins d'impact), et le D+ hebdomadaire peut monter franchement." },
    specialiste: { label: "spécialiste du dénivelé (trail/montagne)", rule: "SPÉCIALISTE du dénivelé : programme du D+ structuré chaque semaine (montées longues en Z2-Z3, côtes courtes explosives, DESCENTES travaillées à part pour l'excentrique). Raisonne en mètres de D+ hebdomadaires autant qu'en kilomètres." },
  };
  const elevKey = typeof p?.elevation_pref === "string" ? String(p.elevation_pref) : null;
  const elev = elevKey ? ELEV[elevKey] ?? null : null;

  // ── ÂGE — la récupération, pas la performance, est ce qui change avec les années ──
  const age = num(p?.age);
  const ageRule = age == null ? null
    : age < 18 ? "⚠️ MOINS DE 18 ANS : cartilages de croissance encore ouverts. Pas de charge lourde, pas de pliométrie intensive, pas de volume d'adulte. Priorité absolue au plaisir, à la variété et à la technique. Le volume et l'intensité se construiront après la fin de la croissance — brûler les étapes ici coûte une carrière."
    : age < 35 ? "Fenêtre physiologique optimale : récupération rapide (48 h entre deux séances dures suffisent), tolérance à la charge élevée. C'est le moment d'oser le volume et la densité si le passif suit."
    : age < 50 ? "MASTER (35-49 ans) : la VMA baisse lentement mais la RÉCUPÉRATION baisse vite — c'est le vrai facteur limitant. Espace les séances dures de 72 h plutôt que 48 h, et rends le renforcement musculaire NON NÉGOCIABLE (2×/semaine) : c'est ce qui préserve la puissance et prévient les tendinopathies après 35 ans. Mieux vaut 2 séances de qualité bien récupérées que 3 subies."
    : age < 65 ? "MASTER+ (50-64 ans) : récupération nettement rallongée (72-96 h entre deux séances dures), masse musculaire à défendre activement (renforcement 2-3×/semaine, c'est prioritaire sur le volume de course). La formule 220−âge est particulièrement fausse à cet âge : fie-toi à la FC max OBSERVÉE, pas à la formule. Privilégie le seuil et les côtes au fractionné très court (moins traumatisant, bénéfice équivalent)."
    : "VÉTÉRAN (65 ans et +) : la régularité et le renforcement priment sur tout le reste. Séances dures espacées de 96 h, échauffements rallongés, surfaces souples privilégiées, et alternance course/marche assumée sans complexe si nécessaire. L'objectif est de courir encore dans 10 ans.";
  // Après 35 ans, l'espacement minimal entre deux séances dures s'allonge.
  const hardGapH = age == null ? 48 : age < 35 ? 48 : age < 50 ? 72 : age < 65 ? 84 : 96;

  // ── SANTÉ — pathologies déclarées et zones de blessure récurrentes ──
  const cond = healthCoachLines(p?.health_conditions, HEALTH_CONDITIONS);
  const inj = healthCoachLines(p?.injury_zones, INJURY_ZONES);
  const healthNotes = typeof p?.health_notes === "string" ? p.health_notes.trim().slice(0, 500) : "";
  // Certaines pathologies interdisent purement et simplement l'effort maximal.
  // La liste partagée avec le verrou du test VMA et l'interface (lib/health/effortMaximal).
  const noMaxEffort = effortMaximalInterdit(p?.health_conditions);
  // Et toute intensité (covid long) : zéro qualité, ni lignes droites, ni sortie longue accélérée.
  const sansIntensite = intensiteInterdite(p?.health_conditions);
  // Et la grossesse, à la sensation : aucune allure chiffrée (elles viendraient d'une VMA d'avant), aucune FC.
  const sensation = pilotageSensation(p?.health_conditions);
  // COVID LONG, plus mal après une séance (catalogue santé) : bilan du matin à 4-5/5 dans les deux jours qui
  // suivent une sortie → la séance du jour devient un repos, et le motif oriente vers le médecin.
  const malaiseApresEffort = sansIntensite && effetDuBilan.allege && daysSinceLast != null && daysSinceLast <= 2;

  // ── MODE PERTE DE POIDS ──
  // Ne s'active QUE si l'athlète l'a demandé ET que son profil y est éligible (les
  // garde-fous IMC < 20 / mineur / grossesse sont revérifiés ici : le coach ne doit pas
  // hériter d'un mode resté activé après un changement de profil). Sans ces conditions,
  // rien n'entre dans le prompt — le coach ne parle pas de poids de sa propre initiative.
  const weightLoss = (() => {
    if (!p?.weight_mode_enabled) return null;
    const body = { weightKg: num(p?.weight_kg), heightCm: num(p?.height_cm), age: num(p?.age), gender: typeof p?.gender === "string" ? p.gender : null };
    if (!weightModeEligibility(body, p?.health_conditions).ok) return null;
    const logs = (wlRes.data ?? []) as { date: string; weight_kg: number }[];
    const plan = buildWeightPlan({ body, goalKg: num(p?.weight_goal_kg), logs, workouts, now });
    if (!plan) return null;
    return { plan, rules: weightTrainingRules(plan) };
  })();

  // Palette de séances adaptée au niveau + objectif (la lib est la base de connaissances).
  // La MÊME règle que l'étiquette affichée sous le nom (lib/running/niveau). VMA inconnue :
  // le coach la traite en débutant, l'écran dit « à évaluer » — il ne l'invente pas.
  const libLevel: Level = niveauDeVma(vma) ?? "debutant";
  // Un défi personnel n'est pas au catalogue : un homonyme le même jour y serait pris pour lui.
  const courseCible = objective && estOfficielle(objective) ? await courseAuCatalogue(sb, objective) : null;
  const dplusCourse = courseCible ? num(courseCible.elevation_gain_m) : null;
  const dplusConnu = Number(dplusCourse) > 0; // 0 est la valeur par défaut de la colonne, pas une mesure.
  const trailPlat = dplusConnu && Number(dplusCourse) < 15 * (objective?.distanceKm ?? 0);
  const butDe = (trail: boolean): Goal => !objective ? "general"
    : trail ? ((objective.distanceKm ?? 0) > 60 ? "ultra" : "trail")
    : (objective.distanceKm ?? 99) <= 5 ? "5k" : (objective.distanceKm ?? 99) <= 10 ? "10k" : (objective.distanceKm ?? 99) <= 21.5 ? "semi" : "marathon";
  const libGoal: Goal = butDe(estTrail(objective?.race, objective?.distanceKm, courseCible));
  // ⚠️ LE CATALOGUE CHANGE QUELLE SÉANCE EST POSÉE, JAMAIS COMBIEN (@HeadCoach, 01/01/2027) : le marathon retire une séance dure, « le volume
  // prime », pas le trail. Un coureur de 20 km par semaine, reconnu en trail de 42 km, en gagnait une qu'il n'avait pas.
  const butBudget: Goal = butDe(estTrail(objective?.race, objective?.distanceKm, null));

  // Phase de périodisation (selon l'échéance) → oriente l'emphase des séances.
  const phase = objective?.raceDate && weeksToRace != null
    ? (weeksToRace <= semainesAffutage(objective.distanceKm) - 1 ? "AFFÛTAGE (volume réduit, fraîcheur, TSB positif le jour J ; on GARDE de courtes touches de qualité/allure course, on coupe le VOLUME pas l'intensité)"
      : weeksToRace <= 5 ? "SPÉCIFIQUE (allure course + terrain ; 2-3 qualités/sem dont l'allure objectif ; l'affûtage approche)"
      : weeksToRace <= 11 ? "DÉVELOPPEMENT (VMA, seuil, côtes, allure objectif ; 2-3 qualités/sem ; volume soutenu)"
      : "BASE AÉROBIE + VITESSE (volume facile en hausse, MAIS on pose DÉJÀ 2 qualités/sem : VMA courte pour le plafond + seuil/tempo — 'base' ne veut JAMAIS dire 'tout lent', surtout pour un objectif chrono)")
    : "PROGRESSION GLOBALE (base aérobie + 1-2 qualités/sem selon le niveau ; jamais 100 % facile pour qui veut progresser)";

  // Allures cibles calculées depuis la VMA (repli si zones non stockées).
  // À la sensation (grossesse) : aucune allure chiffrée, comme sans VMA — « au ressenti » partout.
  const paceAt = (pct: number) => { if (!vma || sensation) return "?"; const s = 3600 / (vma * pct / 100); return `${Math.floor(Math.round(s) / 60)}'${String((Math.round(s) % 60)).padStart(2, "0")}`; };
  /**
   * L'allure de footing affichée et prescrite : la MESURE d'abord, le modèle ensuite.
   * `easyPaceSource` dit laquelle a servi — un athlète doit pouvoir savoir si son
   * allure vient de ce qu'il court ou de ce qu'un pourcentage suppose.
   */
  const easyPaceSource: "mesurée" | "modèle" | null =
    easyPaceMesure != null ? "mesurée" : vma ? "modèle" : null;
  // Le plafond d'un test de lactate (seuil 1) s'applique UNE fois, à la fin (`easyPaceCorrige`) :
  // posé ici, il faussait la relecture, qui « corrigeait » vers plus vite un écart fabriqué.
  // À la sensation, l'allure n'est ni affichée ni prescrite — mais elle sert encore aux CALCULS (durée maximale du
  // kiné, coût d'une séance, plancher des footings) : `allureCalcul`, jamais écrite (@HeadCoach, 23/11/2026 : masquer
  // n'est pas effacer ; les sorties d'une grossesse sous « 40 min au plus » tombaient à 15 min).
  const easyPaceSansMasque = easyPaceMesure != null
    ? `${Math.floor(Math.round(easyPaceMesure) / 60)}'${String((Math.round(easyPaceMesure) % 60)).padStart(2, "0")}`
    // Hors sensation, `paceAt(70)` tel quel ; à la sensation (où `paceAt` rend « ? »), le même calcul.
    : vma ? (sensation ? (() => { const s = 3600 / (vma * 70 / 100); return `${Math.floor(Math.round(s) / 60)}'${String((Math.round(s) % 60)).padStart(2, "0")}`; })() : paceAt(70)) : null;
  const easyPaceLisible = sensation ? null : easyPaceSansMasque;
  /**
   * Allure d'une RÉPÉTITION, plafonnée par ce que l'athlète a réellement produit.
   *
   * Garde-fou d'impossibilité, pas de réglage fin : on ne prescrit jamais une SÉRIE de
   * répétitions plus rapide que le MEILLEUR effort UNIQUE mesuré sur cette distance en
   * six semaines. Vu en production — 12×400 m à 2'55/km demandés à un athlète dont le
   * meilleur 400 m était à 3'20/km. Douze fois plus vite que son record : la séance ne
   * pouvait qu'échouer, et l'échec aurait été mis sur le compte de l'athlète.
   */
  const repPace = (pct: number, meters: number) => {
    const target = vma ? 3600 / (vma * pct / 100) : null;
    if (target == null) return "?";
    const anchor = paceCurve?.best?.find((b) => Math.abs(b.m - meters) / meters <= 0.25);
    const floorSec = anchor ? anchor.sec / (anchor.m / 1000) : null;
    const sec = floorSec != null ? Math.max(target, floorSec) : target;
    return `${Math.floor(Math.round(sec) / 60)}'${String((Math.round(sec) % 60)).padStart(2, "0")}`;
  };
  const computedPaces = vma ? `Z1 récup ~${paceAt(60)} · Z2 endurance ~${paceAt(70)} · seuil ~${paceAt(85)} · VMA ~${paceAt(100)} (min/km)` : null;
  // Chronos théoriques au potentiel actuel (% VMA soutenable par distance) → réalisme + allures.
  const predict = (km: number, pct: number) => { if (!vma) return "?"; const sec = km / (vma * pct / 100) * 3600; const h = Math.floor(Math.round(sec) / 3600), m = Math.floor((Math.round(sec) % 3600) / 60), s = (Math.round(sec) % 60); return h ? `${h}h${String(m).padStart(2, "0")}` : `${m}'${String(s).padStart(2, "0")}`; };
  const predictions = vma ? `5K ~${predict(5, 93)} · 10K ~${predict(10, 90)} · semi ~${predict(21.1, 85)} · marathon ~${predict(42.2, 80)}` : null;

  // ── BOUCLE ADAPTATIVE — prescrit (séances coach) vs réalisé (workouts) ──
  // 12/11/2026 : la MÊME FC max que partout (fcMaxConnue). C'était `maxHr ?? observée > 120 ?? âge` :
  // une déclarée inférieure au pic réel l'emportait, et l'âge servait encore de repli.
  const fcMax = fcMaxEst;
  // ⚠️ PLUS DE FC DE REPOS INVENTÉE (c'était `restHr ?? 55`) : sans FC de repos déclarée ni
  // mesurée par la montre, le plafond de Karvonen n'a pas de base, et on le dit (« n/c »).
  const fcRest = restHrEff;
  const easyCeiling = fcMax != null && fcRest != null ? Math.round(fcRest + (fcMax - fcRest) * 0.78) : null;
  // ⚠️ UN FOOTING TROP RAPIDE RESTE UN FOOTING (21/12/2026) : `isHardWk` le range parmi les séances dures, et il
  // disparaissait du compte — « 0/3, excellente discipline » à côté de « tes footings sont courus trop vite ».
  const footingTropRapide = (w: Wk) => isRun(w.sport) && isHardWk(w) && natureSortie(w) === "footing";
  const easyRuns = recent14.filter(w => w.avg_hr != null && (!isHardWk(w) || footingTropRapide(w)));
  const tooFastEasy = easyCeiling != null ? easyRuns.filter(w => (w.avg_hr ?? 0) > easyCeiling || footingTropRapide(w)).length : 0;
  const easyDiscipline = easyRuns.length && easyCeiling != null
    ? `${tooFastEasy}/${easyRuns.length} footings au-dessus du plafond facile (~${easyCeiling} bpm)${tooFastEasy / easyRuns.length >= 0.34 ? " ⚠️ tendance à courir TROP VITE en facile → fais-le RALENTIR (frein n°1 à la progression)" : tooFastEasy === 0 ? " ✅ excellente discipline" : " ✅ discipline correcte"}`
    : "n/c (FC ou séances manquantes)";
  // Jours où il a COURU. Compter toutes les activités faisait passer une journée de
  // randonnée pour une séance de course honorée : l'adhérence était surestimée et les
  // jours réellement ratés — ceux que la boucle doit justement détecter — invisibles.
  const doneDates = new Set(runs.map(w => String(w.date).slice(0, 10)));
  // ⚠️ DU VÉLO DEMANDÉ SE FAIT À VÉLO (23/12/2026). On n'y cherchait qu'une course : la sortie longue à vélo du dimanche,
  // faite chaque semaine, passait pour ratée, et le plan retirait le dimanche (« tu n'as pas couru ce jour-là »).
  const joursAVelo = new Set(workouts.filter(w => asSport(w.sport) === "bike").map(w => String(w.date).slice(0, 10)));
  // Courir ce jour-là l'honore aussi : le jour lui convient.
  const honoree = (c: { date?: string; sessionType?: string }) => { const j = String(c.date).slice(0, 10); return doneDates.has(j) || (/v[ée]lo/i.test(c.sessionType ?? "") && joursAVelo.has(j)); };
  // ⚠️ UNE SÉANCE N'EST « RATÉE » QUE SI L'ATHLÈTE COURAIT CETTE SEMAINE-LÀ. Pendant un arrêt
  // — repos après une course, maladie, montre qui ne synchronise plus —, tous les jours
  // sont manqués, quel que soit le jour : à J+11 d'un marathon, le jeudi et le lundi
  // étaient déclarés « jours qui ne te conviennent pas » et retirés du plan (cas réel,
  // 05/11/2026). Une prescription ne compte que s'il a couru à trois jours ou moins d'elle.
  const actifAutour = (d: string) => runs.some((w) => {
    const e = ecartJours(String(w.date).slice(0, 10), d);
    return e != null && Math.abs(e) <= 3;
  });
  // Fenêtres en JOURS DU COUREUR (14 et 28 jours, aujourd'hui compris) : exactement ce que l'ancien
  // calcul en millisecondes retenait en journée. La nuit, il gardait un jour de plus, et une seule
  // prescription manquée de plus suffit à retirer un jour de la semaine du plan (16/11/2026).
  const dansLaFenetre = (d: string, jours: number) => (ecartJours(todayStr, d) ?? Infinity) < jours;
  // Repos et Renfo sont exclus des DEUX comptes : ils n'apparaissent pas dans les courses enregistrées,
  // ils sembleraient donc « ratés » à chaque fois.
  // ⚠️ Le taux sur 14 jours les comptait encore (30/12/2026) : un coureur qui respectait ses jours de repos passait sous
  // la moitié, « la RÉGULARITÉ » masquait son vrai facteur limitant ; et courir un jour de repos cachait une séance manquée.
  const runnable = (t?: string) => !/repos|rest|renfo|muscu|gainage|ppg/i.test(t || "");
  const pastPrescribed = coachSessions.filter(c => c.date && c.date <= todayStr && dansLaFenetre(c.date, 14) && runnable(c.sessionType) && actifAutour(c.date));
  // ── JOURS SYSTÉMATIQUEMENT RATÉS (boucle d'adhérence) ──
  // Un plan qu'on ne suit pas ne sert à rien. Si un jour de la semaine est prescrit
  // encore et encore sans jamais être couru, ce n'est pas de la paresse : c'est que
  // ce jour-là ne marche pas dans sa vie. On arrête de s'obstiner.
  const wdStat = new Map<number, { p: number; d: number }>();
  for (const c of coachSessions) {
    if (!c.date || c.date > todayStr || !dansLaFenetre(c.date, 28)) continue;
    if (!runnable(c.sessionType) || !actifAutour(c.date)) continue;
    const wd = new Date(c.date + "T00:00:00").getDay();
    const s = wdStat.get(wd) ?? { p: 0, d: 0 };
    s.p++; if (honoree(c)) s.d++;
    wdStat.set(wd, s);
  }
  const jamaisCourus = [...wdStat.entries()].filter(([, s]) => s.p >= 3 && s.d === 0).map(([wd]) => wd);
  // ⚠️ DÉCALER N'EST PAS RATER (30/12/2026). Qui court toujours le lendemain ne court « jamais » le jour dit : il était classé
  // irrégulier en faisant toutes ses séances. Un jour est DÉCALÉ si au moins la moitié de ses séances ont été courues un autre jour,
  // selon son décalage habituel (deux jours au plus). La séance d'aujourd'hui peut encore être courue : elle ne compte pas.
  // Il reste un jour qui ne lui va pas : voir `skippedWeekdays`, plus bas.
  // LIMITE CONNUE : prévu lundi, mardi, mercredi et couru le lendemain, la séance du lundi tombe un mardi, jour prévu lui aussi, et le
  // lundi passe pour raté. ⚠️ Compter toutes les séances ensemble réglait ce cas mais ne voyait plus un samedi boudé dès qu'il courait
  // un autre jour.
  const jourPrevuDe = (c: { date?: string | null }) => String(c.date).slice(0, 10);
  const passees = coachSessions.filter((c) => c.date && c.date < todayStr && dansLaFenetre(c.date, 28) && runnable(c.sessionType) && actifAutour(c.date));
  const deplaces = new Set(joursDeplaces(
    passees.filter((c) => !honoree(c)).map((c) => ({ jour: jourPrevuDe(c), faits: /v[ée]lo/i.test(c.sessionType ?? "") ? joursAVelo : doneDates })),
    new Set(coachSessions.filter((c) => c.date && runnable(c.sessionType)).map(jourPrevuDe))));
  const joursDecales = jamaisCourus.filter((wd) => {
    const prevus = [...new Set(passees.map(jourPrevuDe))].filter((d) => new Date(d + "T00:00:00").getDay() === wd);
    return prevus.filter((d) => deplaces.has(d)).length * 2 >= prevus.length;
  }).sort((a, b) => a - b);
  // Deux au plus, et les ratés d'abord : deux jours décalés ne cachent pas un jour boudé.
  const joursRates = jamaisCourus.filter((wd) => !joursDecales.includes(wd)).slice(0, 2);

  // ── DERNIÈRE SÉANCE DURE RÉELLEMENT EFFECTUÉE ──
  // `workouts` est trié du plus récent au plus ancien : le premier match est le bon.
  // Sert à espacer la prochaine qualité par rapport au PASSÉ, pas seulement aux jours à venir.
  const lastHardWk = workouts.find(w => isHardWk(w));
  // ⚠️ EN JOURS DU COUREUR, comme le plan qui le lit (`placed`, `hardToday` : 0 = son jour 0). À
  // l'heure du serveur, une séance dure de la veille comptait « aujourd'hui » entre minuit et 1 h
  // (2 h l'été) à Paris : le jour 0 devenait « Récupération — séance exigeante déjà faite
  // aujourd'hui », et la qualité suivante reculait d'un jour (@HeadCoach, 16/11/2026).
  // Date illisible : NaN, comme le calcul d'avant.
  const lastHardDaysAgo = lastHardWk
    ? Math.max(0, ecartJours(todayStr, String(lastHardWk.date)) ?? Number.NaN)
    : null;
  // ── LA QUALITÉ DES SEPT DERNIERS JOURS, FAITE OU MANQUÉE ──
  // La dernière séance dure ne suffit pas : une séance PRESCRITE et non faite ne laissait
  // aucune trace, et le plan la represcrivait chaque matin (voir `lib/coach/qualiteRecente`).
  const qualiteRecente: QualiteRecente = qualiteDesSeptJours(
    // Une longue à bloc que seul son temps en zone 4 rend dure espace la suite, sans prendre une place de qualité.
    coachSessions, workouts.filter(w => isHardWk(w) && !(longuesABloc.has(String(w.date).slice(0, 10)) && !dureParFc(w))).map(w => String(w.date)), todayStr);

  // Taux d'adhérence exploitable par le code, et sa formulation lisible. Ils étaient
  // confondus dans une seule chaîne : impossible d'en tirer une décision.
  // ⚠️ UNE SÉANCE DÉPLACÉE D'UN OU DEUX JOURS EST FAITE, comme dans `qualiteRecente` : une sortie n'honore
  // qu'une prescription (`joursTenus`). Deux séances prévues le même jour comptent pour un jour. Au jour exact, un coureur décalé d'un jour était à 0/4 en courant 10 jours sur 14.
  // ⚠️ LA SÉANCE DU JOUR N'EST PAS MANQUÉE TANT QUE LA JOURNÉE N'EST PAS FINIE : elle ne compte que si elle est faite.
  const dues = pastPrescribed.filter((c) => c.date !== todayStr || honoree(c));
  // Du vélo demandé et remplacé ce jour-là par une course se compte avec les courses.
  const enVelo = (c: { date?: string; sessionType?: string }) => { const j = String(c.date).slice(0, 10); return /v[ée]lo/i.test(c.sessionType ?? "") && (joursAVelo.has(j) || !doneDates.has(j)); };
  const joursDus = (velo: boolean) => [...new Set(dues.filter((c) => enVelo(c) === velo).map((c) => String(c.date).slice(0, 10)))];
  const veloDus = joursDus(true), courseDus = joursDus(false);
  const adherenceDue = veloDus.length + courseDus.length;
  const adherenceDone = joursTenus(veloDus, [...joursAVelo]) + joursTenus(courseDus, [...doneDates]);
  const adherenceRate = adherenceDue ? adherenceDone / adherenceDue : null;
  const adherence = adherenceDue
    ? `${adherenceDone}/${adherenceDue} séances prescrites réalisées (14 j)`
    : "pas de séance à courir prescrite récemment";

  // ── STRUCTURE CIBLE DE LA SEMAINE — squelette DÉTERMINISTE (l'IA l'habille) ──────
  // Anti « tout en EF » : un objectif chrono impose une dose de qualité spécifique
  // CHAQUE semaine, dosée selon le niveau, la phase ET la fraîcheur RÉELLE du jour.
  // targetPace contient déjà « /km » → on le retire avant de réafficher « .../km » (sinon « 3'18/km/km »).
  const goalPace = objective?.targetPace ? objective.targetPace.replace(/\s*\/?\s*km\s*$/i, "").trim() || null : null;
  // ⚠️ HORS DE PORTÉE, L'ALLURE VISÉE NE FAIT PAS UNE SÉANCE (lib/coach/allureTenable) : les séances, la feuille de
  // route et le départ de la course suivent la forme du moment. L'objectif enregistré, lui, ne bouge pas.
  const ramenee = allureRameneeSec(objective, vma);
  const enAllure = (sec: number) => `${Math.floor(sec / 60)}'${String(sec % 60).padStart(2, "0")}`;
  const allureCourse = ramenee != null ? enAllure(ramenee) : goalPace;
  const departSec = allureDepartSec(objective, vma);
  const raceShort = objective?.race ? objective.race.replace(/\s*\d{4}.*$/, "").trim() : null;
  const isShortGoal = butBudget === "5k" || butBudget === "10k" || butBudget === "semi";
  // Budget de qualité de base selon le niveau.
  // ── ÉCONOMIE DE COURSE & RÉCUPÉRATION CARDIAQUE ─────────────────────────────
  // Deux signaux qui bougent AVANT le chrono. On ne regarde pas la valeur absolue mais
  // la TENDANCE : c'est elle qui distingue une forme qui monte d'une fatigue qui
  // s'installe, et elle parle plus tôt que la VFC.
  const trendOf = (key: "vertical_ratio_pct") => {
    const vals = runs.filter(w => w[key] != null)
      .map(w => ({ d: new Date(w.date).getTime(), v: Number(w[key]) }));
    if (vals.length < 4) return null;
    const recent = vals.slice(0, Math.ceil(vals.length / 2));
    const older = vals.slice(Math.ceil(vals.length / 2));
    const avg = (a: { v: number }[]) => a.reduce((s, x) => s + x.v, 0) / a.length;
    return { now: r1(avg(recent)), before: r1(avg(older)), n: vals.length };
  };
  const vr = trendOf("vertical_ratio_pct");
  // Ratio vertical : part du travail qui part vers le HAUT plutôt que vers l'avant.
  // Indépendant de la taille du coureur, contrairement à l'oscillation seule.
  const vrLine = vr ? `${vr.now} % (${vr.now < 6.5 ? "très économique" : vr.now < 8 ? "bon" : vr.now < 9 ? "correct" : "perfectible"})`
    + `${Math.abs(vr.now - vr.before) >= 0.2 ? ` — ${vr.now < vr.before ? `EN AMÉLIORATION (${vr.before} % avant) : sa foulée devient plus efficace, dis-le-lui` : `EN DÉGRADATION (${vr.before} % avant) : souvent un signe de fatigue neuromusculaire ou de foulée qui s'écrase — renfo et éducatifs`}` : " — stable"}` : null;
  // ⚠️ PLUS DE TENDANCE DE RÉCUPÉRATION CARDIAQUE (chute de FC sur 60 s). Mesurée le
  // 07/09/2026 sur 14 mois : pente 0,09 bpm/semaine pour un bruit de 8,1 bpm (signal/bruit
  // 0,62). Annoncée au modèle dès 2 bpm d'écart, elle a produit « après ton marathon, ta
  // récupération cardiaque est en baisse » dans un conseil de la relecture (05/11/2026) :
  // une tendance fabriquée sur du bruit. Voir la mémoire « colonnes sans signal ».

  // ── PERFORMANCE MESURÉE (courbe d'allure intervals.icu) ─────────────────────
  // La vitesse critique est ajustée sur les efforts RÉELS de l'athlète : c'est un
  // seuil mesuré, là où `paceAt(86)` n'est qu'un pourcentage d'une VMA elle-même
  // souvent estimée. Quand elle existe, elle prime.
  const pc = paceCurve;
  const csMs = num(pc?.criticalSpeed);
  const fmtPace = (secPerKm: number) => `${Math.floor(Math.round(secPerKm) / 60)}'${String((Math.round(secPerKm) % 60)).padStart(2, "0")}`;
  // ⚠️ UN TEST DE LACTATE PASSE DEVANT (lib/coach/lactate) : il MESURE le seuil, la vitesse
  // critique l'ajuste sur des efforts. Six mois au plus ; sinon, la vitesse critique.
  // À la sensation, elle n'est ni affichée ni prescrite, mais elle borne encore la DOSE (plafond de Daniels, `progMin`) :
  // masquer n'est pas effacer (@HeadCoach, 5e tour : sans elle, 26 min sous le seuil au lieu de 10).
  const thresholdPaceCalcul = lactate ? fmtAllure(lactate.lt2.allureSec)
    : csMs && csMs > 1 ? fmtPace(1000 / csMs) : null;
  const thresholdPace = sensation ? null : thresholdPaceCalcul;
  const bestLine = pc?.best?.length
    ? pc.best.map(b => {
        const t = b.sec, mm = Math.floor(Math.round(t) / 60), ss = (Math.round(t) % 60);
        const per = t / (b.m / 1000);
        return `${b.m >= 1000 ? `${b.m / 1000} km` : `${b.m} m`} en ${mm}:${String(ss).padStart(2, "0")} (${fmtPace(per)}/km)`;
      }).join(" · ")
    : null;
  // Exécution de la dernière séance de qualité : a-t-il tenu, ou décroché ?
  // Périmée au-delà de 12 jours : une série ratée il y a trois semaines ne doit pas
  // continuer à brider l'entraînement d'aujourd'hui. L'analyse n'est rafraîchie que
  // lorsqu'une nouvelle séance dure est détectée, elle peut donc traîner.
  // ── LES ARRÊTS D'UNE SÉANCE, relus sur sa trace (lib/activities/pauses) ─────────────────
  //    Une lecture ratée se DIT au journal (une fois par jour : ce contexte se reconstruit à
  //    chaque synchro) ; une séance sans trace se tait. Mémorisé par séance : la dernière
  //    séance et la dernière qualité sont souvent la même.
  //    « illisible » (lecture en erreur) n'est pas « aucun arrêt » : le verdict d'une qualité
  //    ne dit alors plus « tu peux durcir » (lib/coach/arretsQualite).
  const arretsLus = new Map<string, Promise<PausesSeance | null | "illisible">>();
  const lireArrets = (w: Wk | undefined): Promise<PausesSeance | null | "illisible"> => {
    if (objectifSeul || !w?.id) return Promise.resolve(null);
    const id = w.id;
    if (!arretsLus.has(id)) arretsLus.set(id, (async () => {
      // Une trace ne change plus une fois importée : ses arrêts sont mémorisés d'une
      // reconstruction à l'autre (lib/activities/cacheArrets), au lieu de relire des
      // milliers de points à chaque synchro.
      const deja = arretsMemorises(id, w.distance_km, w.duration_seconds);
      if (deja !== undefined) return deja;
      const { data, error } = await sb.from("activity_tracks").select("points, has_gps").eq("workout_id", id).maybeSingle();
      if (error) {
        console.error("[coach] trace illisible, arrêts inconnus :", error.code ?? "?", error.message);
        await journaliserEchecUneFois(null, { source: "coach-arrets", userId, message: `Trace d'une séance illisible, arrêts inconnus : ${error.code ?? "?"} ${error.message}` });
        return "illisible" as const;
      }
      // Pas de ligne, ou une séance SANS GPS (tapis) : on ne sait rien des arrêts, et c'est assumé.
      const ligne = data as { points?: unknown; has_gps?: boolean | null } | null;
      if (!ligne) return null;
      if (ligne.has_gps === false) { memoriserArrets(id, w.distance_km, w.duration_seconds, null); return null; }
      // ⚠️ UNE TRACE PRÉSENTE MAIS INEXPLOITABLE n'est pas « aucun arrêt » (relecture du
      // 10/11/2026) : trop peu de points, ou séance sans distance ni durée en mouvement.
      const arrets = pausesDeTrace(pointsStockes(ligne.points), vitesseEnMouvement(w.distance_km, w.duration_seconds));
      if (!arrets) return "illisible" as const;
      memoriserArrets(id, w.distance_km, w.duration_seconds, arrets);
      return arrets;
    })());
    return arretsLus.get(id)!;
  };
  const qeRaw = (p?.last_quality_exec ?? null) as { date?: string; repsSec?: number[]; avgHr?: number | null; fadeSec?: number | null } | null;
  // Ancré à midi, compté depuis `now` (fin du jour du coureur) : c'est l'âge en jours du coureur, à
  // toute heure. À l'heure du serveur, il basculait à midi UTC : une série de 13 jours était citée
  // jusqu'à 13 h à Paris (14 h l'été), plus ensuite. Désormais, 12 jours au plus, toute la journée.
  const qeAgeDays = qeRaw?.date ? Math.floor((now - new Date(`${qeRaw.date}T12:00:00`).getTime()) / 86400_000) : null;
  const qe = qeAgeDays != null && qeAgeDays <= 12 ? qeRaw : null;
  // ⚠️ DES RÉPÉTITIONS TENUES APRÈS DES RÉCUPÉRATIONS RALLONGÉES NE PROUVENT RIEN (choix de
  // Cyprien, 10/11/2026) : un arrêt d'au moins une minute pendant la séance de qualité, et
  // « tu peux durcir » / « charge bien calibrée » ne sont plus dits (lib/coach/arretsQualite).
  // La séance est celle du jour de la série, la plus chargée si deux séances partagent la date.
  const seanceQualite = qe?.date
    ? runs.filter((w) => String(w.date).slice(0, 10) === qe.date).sort((a, b) => (Number(b.tss) || 0) - (Number(a.tss) || 0))[0]
    : undefined;
  // Une série relevée dont la séance est introuvable parmi les séances lues : on ne sait pas.
  const arretsQualite = !qe ? null : !seanceQualite && !objectifSeul ? ("illisible" as const) : await lireArrets(seanceQualite);
  const recupQualite = arretsQualite === "illisible" ? null : recupAllongee(arretsQualite);
  const verdictQualite = verdictExecution(qe?.fadeSec, recupQualite, arretsQualite === "illisible");
  const arretsQualiteTxt = recupQualite
    ? `${recupQualite.n} arrêt${recupQualite.n > 1 ? "s" : ""} d'au moins une minute (${dureeCourte(recupQualite.totalSec)} au total)`
    : "";
  const qeLine = qe?.repsSec?.length
    ? `${qe.repsSec.length} répétitions le ${qe.date} : ${qe.repsSec.map(fmtPace).join(" · ")}/km${qe.avgHr ? ` (FC moy ${qe.avgHr})` : ""}. ${
        verdictQualite == null ? ""
        : verdictQualite === "decrochage" ? `⚠️ DÉCROCHAGE de ${qe.fadeSec} s/km entre le début et la fin : la séance était trop ambitieuse, réduis l'allure cible ou le nombre de répétitions la prochaine fois.${recupQualite ? ` (Malgré ${arretsQualiteTxt} : le signal n'en est que plus net.)` : ""}`
        : verdictQualite === "non_probant" ? `⏸️ Allure tenue, mais avec ${arretsQualiteTxt} : ses récupérations ont été plus longues que prévu. Cette séance NE PROUVE PAS qu'il peut durcir : ne durcis pas la prochaine sur cette base, garde la même charge.`
        : verdictQualite === "arrets_inconnus" ? "⏸️ Allure tenue, mais ses arrêts n'ont pas pu être relus : on ne sait pas si ses récupérations ont été plus longues que prévu. Ne durcis pas la prochaine sur cette seule base."
        : verdictQualite === "accelere" ? `✅ Il a ACCÉLÉRÉ de ${-(qe.fadeSec ?? 0)} s/km sur la fin : il en avait sous le pied, tu peux durcir la prochaine.`
        : "✅ Allure tenue du début à la fin : la charge était bien calibrée."}`
    : null;

  // SOMMEIL : une nuit courte dégrade la tolérance à l'intensité AVANT de se voir sur la VFC.
  // On ne compte que la nuit dernière si la montre a été portée (sinon la donnée est absente,
  // pas mauvaise) — un score bas OU moins de 6 h coûtent une séance dure.
  // DETTE : la règle ci-dessus ne regarde qu'UNE nuit. 3 h 23 puis 5 h 13 puis 6 h 51 se
  // termine sur une nuit « correcte » — rien ne s'allumait alors qu'il manque 4,4 h.
  // Un vide de plusieurs semaines dans TOUTES les sources à la fois ne dit pas ce qui
  // s'est passé : coupure, blessure ou montre non portée produisent le même silence, et
  // appellent des plans opposés. On le signale au lieu de le combler par une hypothèse.
  const datesConnues = [
    ...histRuns.map((r) => String(r.date)),
    ...((sleepDatesRes.data ?? []) as { date: string }[]).map((r) => String(r.date)),
    ...((hrvDatesRes.data ?? []) as { date: string }[]).map((r) => String(r.date)),
  ];
  const lacune = plusLongueLacune(datesConnues, iso190(), todayStr);
  // CHUTE AIGUË : la tendance 7 j vs 7 j ne bouge presque pas pour une seule mauvaise
  // matinée. Le 17/06, VFC à 76 pour une base à 103, et la tendance était EN HAUSSE.
  const vfcAigue = chuteVfc(hrv, todayStr);
  // Sur l'historique long : un cycliste dont 60 activités récentes chassent ses courses n'est pas un compte vide.
  const noHistory = courses.length === 0;
  const fade = qe?.fadeSec ?? null;
  const faded = fade != null && fade >= 10;
  // ── PROGRAMME MARCHE-COURSE (lib/coach/marcheCourse) ────────────────────────
  // « Pas encore » à « Peux-tu courir 30 min sans t'arrêter ? » : onze étapes de trois
  // séances, ni qualité ni test VMA tant qu'elles durent. L'étape se déduit des sorties.
  const marcheCourse = programmeMarcheCourse({
    peutCourir30: (p as Record<string, unknown> | null)?.peut_courir_30min as boolean | null | undefined,
    // ⚠️ L'HISTORIQUE LONG (22/12/2026) : un débutant qui enregistre aussi ses marches n'avait plus que la moitié de ses
    // courses dans les 60 dernières activités, et restait bloqué entre l'étape 7 et l'étape 9 sans jamais finir.
    joursCourus: courses.map((w) => String(w.date).slice(0, 10)),
    aujourdhui: todayStr,
  });
  // ── LE CADRE DE SANTÉ (lib/coach/cadreSante, refonte du 20/11/2026) ─────────────────────────────────
  // Avis médical attendu, marche-course, consignes du kiné, antécédent : le dossier de l'IA d'un coureur
  // sous cadre est un AUTRE dossier (`textCadre`, plus bas), et ses avertissements d'objectif ne parlent
  // ni de chrono ni de volume à aller chercher.
  const cadre = cadreDeSante({
    avisMedical: aptitudeAttente,
    marcheCourse: marcheCourse ? { etape: marcheCourse.etape, total: marcheCourse.total, totalMin: dureesMarcheCourse(marcheCourse.seance).totalMin } : null,
    consignes: consignes ?? null,
    conditions: p?.health_conditions,
  });
  const marcheCourseMotif = marcheCourse
    ? tr((l) => MOTIF_T[l].marcheCourse(nRaw(marcheCourse.etape, l), nRaw(marcheCourse.total, l)))
    : null;
  // ── REPRISE APRÈS UN ARRÊT (lib/coach/repriseArret) ─────────────────────────
  // De 6 à 28 jours sans courir : 50 % puis 75 % du volume habituel pendant une reprise
  // aussi longue que l'arrêt (Daniels). Sans elle, la semaine vide plafonnait tout à
  // 15 km — 14 km visés pour un coureur à 70 km par semaine (cas réel, 05/11/2026).
  // ⚠️ L'ARRÊT SE LIT SUR L'HISTORIQUE LONG ET SUR LES SÉANCES RÉCENTES RÉUNIS (réserve du directeur
  // scientifique, 17/11/2026) : `runs` vient des 60 dernières séances tous sports confondus, où
  // soixante sorties à vélo effacent l'arrêt. Voir `joursCourusPourArret`.
  const joursArret = joursCourusPourArret(histRuns, runsDuPlan);
  /** Le jour où l'arrêt se lit : la règle est partagée avec l'aperçu du calendrier (`jourDeRecourse`). `null` sans absence. */
  const absenceSansSortie = absences.some((a) => a.au < todayStr && a.au >= decaleJour(todayStr, -7) && !joursArret.some((d) => d >= a.au));
  const tousBloques = [...absences.flatMap(joursDeLAbsence), ...datesBloquees(lignesBloquees as { data?: unknown }[] | null)];
  const sesJours = Array.isArray(p?.available_days) && (p.available_days as unknown[]).length ? (p.available_days as unknown[]).map(Number) : null;
  const jourRecourse = (retourBloque || absenceSansSortie
    ? jourDeRecourse(retourBloque ?? todayStr, tousBloques, joursArret, sesJours) : null) ?? retourAbsence;
  // ⚠️ L'ABSENCE DÉCLARÉE EST CONNUE D'AVANCE (22/12/2026). Lu au jour d'aujourd'hui, l'arrêt d'un coureur au 3ᵉ jour de
  // huit jours d'absence valait 2 jours : aucune reprise, et une séance dure posée (et envoyée à la montre) le jour du
  // retour. L'arrêt se lit donc au jour du RETOUR quand ce jour tombe dans les sept jours du plan et que la reprise y
  // commence. Les jours d'avant sont tous bloqués : cette lecture ne concerne que des jours d'après le retour.
  const arretAuRetour = jourRecourse ? repriseApresArret(joursArret, jourRecourse) ?? arretHorsEchelle(joursArret, jourRecourse) : null;
  const jourArret = jourRecourse && arretAuRetour?.enCours && jourRecourse <= decaleJour(todayStr, 6) ? jourRecourse : todayStr;
  const repriseArret = repriseApresArret(joursArret, jourArret);
  // ⚠️ ET L'INTENSITÉ (16/11/2026) : la reprise ne bornait que le volume ; le plan posait un
  // seuil le jour même du retour. `null` hors reprise. Voir `qualitePendantReprise`.
  // ⚠️ AU-DELÀ DE 28 JOURS AUSSI (visa du directeur scientifique, 17/11/2026) : la règle d'intensité
  // n'a pas de borne haute. `repriseIntensite` est la reprise en cours, quelle que soit la longueur de
  // l'arrêt ; `repriseArret` reste la règle de VOLUME des arrêts de 6 à 28 jours (au-delà : voir plus
  // bas `repriseVolumeLongue` et `plafondLongArretKm`).
  const repriseIntensite = repriseArret ?? arretHorsEchelle(joursArret, jourArret);
  // ⚠️ DES JOURS PERDUS EN PLUSIEURS FOIS (22/12/2026) : aucun arrêt de 6 jours d'un seul tenant, mais autant de jours sans
  // courir. Aucune séance dure ni sortie longue tant qu'une sortie facile n'a pas suivi le retour.
  // Même pendant la reprise d'une absence PRÉCÉDENTE, dont la règle permettrait déjà une séance.
  const joursDAbsence = absences.flatMap(joursDeLAbsence);
  const retourSansSortie = perdusSansSortieDepuis(joursDAbsence, joursArret, jourRecourse ?? todayStr);
  const qualiteReprise = retourSansSortie ? { max: 0 as const, des: 7 } : qualitePendantReprise(repriseIntensite);
  /** Même règle, vue d'avance : le rang du retour d'une absence À VENIR de la semaine, à partir duquel rien de dur ne se pose. */
  const qualiteAvant = retourAMenager({ aujourdhui: todayStr, bloques: tousBloques, absents: joursDAbsence, courus: joursArret, dispo: sesJours });
  /** Aucune sortie depuis une absence : la première du retour est un footing, jamais la sortie longue. */
  const premiereSortieApresAbsence = retourSansSortie || (repriseIntensite?.enCours === true
    && absences.some((a) => a.du <= todayStr && !joursArret.some((d) => d >= a.au)));
  // La veille d'un départ, le test attend aussi : lu sur toutes les dates, départ compris, même dans la semaine sans départ.
  const testVmaApresAbsence = testVmaAttendLAbsence(datesBloquees(lignesBloqueesLues as { data?: unknown }[] | null).filter((d) => d >= todayStr), joursArret, todayStr, joursDAbsence);
  // LA MARCHE DE SORTIE (avis du directeur scientifique, 23/11/2026) : les sept jours qui suivent la fin de la règle
  // d'intensité d'un arrêt de plus de 28 jours. Le plan normal ne revient pas d'un coup : deux séances de qualité
  // au plus, sans VMA ni côtes (seuil ou allure de course), pas de double seuil, pas de test VMA.
  const marcheSortie = repriseIntensite ? null : sortieDeRegle(joursArret, jourArret);
  // LE DÉPART DÉCLARÉ (26/12/2026, `lib/coach/volumeDeclare`) : il comble les jours d'avant la première séance vue, puis
  // s'efface. Une situation de santé ou une douleur le borne à 15 km, sans jamais relever quoi que ce soit.
  const joursLibresDuProfil = Array.isArray(p?.available_days) && (p.available_days as unknown[]).length ? (p.available_days as unknown[]).length : 7;
  const sortiesDeclarees = Math.min(num(p?.days_per_week) || 3, joursLibresDuProfil);
  // ⚠️ LA PRUDENCE NE SE LÈVE PAS EN COURS DE ROUTE (26/12/2026) : lue au jour d'aujourd'hui, elle tombait avec la douleur, et le
  // départ passait de 15 à 48 km le lendemain chez un coureur qui venait d'avoir mal. Une douleur, une consigne du kiné ou un avis
  // médical encore en cours le jour de la déclaration, ou venu pendant les quatre premières semaines vues, la borne tant que la
  // déclaration sert. ⚠️ PAS APRÈS : un mollet à 2/10 pendant deux jours, six semaines plus tard, retirait toute séance dure pour des mois.
  const declareLe = String(p?.km_semaine_declare_le ?? "").slice(0, 10);
  const premiereVue = volumeLu.reduce<string | null>((m, w) => { const d = String(w.date).slice(0, 10); return d >= declareLe && (m == null || d < m) ? d : m; }, null);
  const auDepart = declareLe !== "" && (premiereVue == null || premiereVue > decaleJour(todayStr, -28));
  const santeDepuisLaDeclaration = auDepart && (() => {
    const episode = dernierEpisodeDouleur(((painRes.data ?? []) as { data: Douleur | null }[]).map((n) => n.data ?? {}),
      ((ressentisLongsRes.data ?? []) as { data: RessentiDouleur | null }[]).map((n) => n.data ?? {}), todayStr);
    const apt = lireAptitude(((lignesApt ?? []) as { data?: unknown }[])[0]?.data);
    const finKine = ((lignesConsignes ?? []) as { data?: { jusquAu?: unknown } }[])[0]?.data?.jusquAu;
    return (episode != null && episode.fin >= declareLe) || (apt != null && apt.oui.length > 0 && (apt.avisMedecin ?? declareLe) >= declareLe)
      || (typeof finKine === "string" && finKine >= declareLe);
  })();
  const santeDuJour = cadre != null || pains.length > 0 || sensation || noMaxEffort;
  // ⚠️ ET ELLE SURVIT À UN EFFACEMENT : « Retirer » les consignes du kiné supprime la ligne, corriger le questionnaire la réécrit. Le
  // passage qui bâtit un plan prudent l'écrit donc au profil (`km_semaine_prudent_le`, autoCoach), avec la date de la déclaration bornée.
  const prudenceEcrite = declareLe !== "" && String(p?.km_semaine_prudent_le ?? "").slice(0, 10) === declareLe;
  const departPrudent = (auDepart && santeDuJour) || santeDepuisLaDeclaration || prudenceEcrite;
  // Les « trois semaines courues avant la réponse » se comptent partout sans la course à part (`courseAPart`) : comptée ici seulement, elle éteignait
  // le départ déclaré et, avec lui, sa propre récupération (visa refusé, 26/12/2026).
  const joursAPart = new Set(coursesLues.filter(aPart).map((w) => String(w.date).slice(0, 10))), sansCourseAPart = [...histRuns, ...volumeLu].filter((w) => !(w.distance_km === 0 && joursAPart.has(String(w.date).slice(0, 10))));
  const longueDite = longueDiteARecuperer(toutesLesCourses, { longue: p?.longue_declaree_km, declareLe: p?.km_semaine_declare_le });
  const declare = volumeDeclare({ recuperations: recuperationsDe(horsPlan, longueDite), km: p?.km_semaine_declare, longue: p?.longue_declaree_km, declareLe: p?.km_semaine_declare_le, aujourdhui: todayStr, courses: volumeLu,
    sorties: sortiesDeclarees, annees: num(p?.running_years), passe: sansCourseAPart, reprise,
    prudent: departPrudent });
  // Un marathon ou un ultra tout frais se récupère, même quand sa réponse comble les jours d'avant : lu dans TOUT l'historique.
  const petit = petitDepart({ km: p?.km_semaine_declare, declareLe: p?.km_semaine_declare_le, sorties: sortiesDeclarees, annees: num(p?.running_years), prudent: departPrudent, courses: sansCourseAPart });
  const habitudeReelleKm = robustWeekly?.km ?? (moyenneLueKm > 0 ? moyenneLueKm : semaineLueKm);
  const habitudeKm = declare?.habitudeKm ?? habitudeReelleKm;
  /** La même, sans le vélo : ce que ses jambes encaissent. Seule à ouvrir le double seuil. */
  const habitudeCourueKm = longuesVelo.length ? robustWeeklyKm(courses, now, 8)?.km ?? (avg4wkKm > 0 ? avg4wkKm : weekKm) : habitudeReelleKm;
  // ⚠️ L'HABITUDE DE LA REPRISE SE LIT LÀ OÙ L'ARRÊT S'EST LU (19/11/2026). L'arrêt se lit désormais
  // aussi sur l'historique long ; `habitudeKm`, elle, venait des 60 dernières séances (jusqu'au 22/12/2026). Quand le vélo
  // en a chassé les courses d'avant l'arrêt, elle vaut 0 ou quelques kilomètres : « 50 % de
  // l'habitude » donnait alors 0 à 7 km visés et une semaine entière de repos pour un coureur à
  // 60 km (rejoué). L'habitude de la reprise se lit donc sur l'HISTORIQUE LONG dès qu'il existe,
  // et sur les séances récentes seulement s'il est vide (en panne, il vaut déjà ces séances récentes,
  // voir `historique`) : c'est alors l'ancien comportement. Les deux lectures sont égales tant que les 60 dernières séances couvrent les
  // huit semaines.
  // ⚠️ PAS « LA PLUS HAUTE DES DEUX » (quatrième relecture, 19/11/2026) : quand le vélo réduit les
  // 60 séances à quatre semaines, leur médiane ne porte plus que sur les semaines les plus récentes
  // et peut dépasser celle des huit semaines. Rejoué : 50 km visés au lieu de 42 pendant une
  // reprise, sous le même « 75 % de ton volume habituel » que le jumeau sans vélo.
  // ⚠️ LA MÊME CHAÎNE DE REPLI que `habitudeKm` (médiane robuste, sinon moyenne des 4 dernières
  // semaines), lue sur l'historique long : sans elle, un coureur irrégulier masqué par le vélo
  // était dit « volume habituel inconnu » alors que ses distances sont dans l'historique, et
  // recevait un autre plan que son jumeau sans vélo (double relecture du 19/11/2026). Le troisième
  // maillon de `habitudeKm` (la semaine écoulée) n'est pas repris : il vaut toujours 0 quand les
  // 28 jours valent 0.
  /** Ce même volume, sans dépasser les deux semaines qui précèdent l'arrêt. */
  const volumeDeRetourApresArret = (arret: Pick<ArretVu, "arretJours" | "joursRepris">) => Math.min(volumeAvantArret(arret), deuxSemainesAvant(decaleJour(jourArret, 1 - joursDepuisLAvantArret(arret))));
  /** L'arrêt de plus de 28 jours dont la reprise de VOLUME court encore, ou `null` (voir `plafondLongArretKm`). */
  const repriseVolumeLongue = repriseVolumeLongArret(joursArret, jourArret);
  const km28Hist = [...histRuns, ...longuesVelo].filter((w) => now - new Date(w.date).getTime() <= 28 * 86400000).reduce((t, w) => t + (w.distance_km ?? 0), 0);
  const habitudeHistKm = declare ? Math.max(declare.habitudeKm, Math.min(HABITUDE_ARRET_MIN_KM, declare.depart)) : robustWeeklyKm([...histRuns, ...longuesVelo], now, 8)?.km ?? km28Hist / 4;
  const kmEntre = (du: string, avant: string) => volumeLu.filter((w) => { const j = String(w.date).slice(0, 10); return j >= du && j < avant; }).reduce((t, w) => t + (w.distance_km ?? 0), 0);
  /** La plus grosse des deux semaines courues avant `jour` : le volume où l'on revient n'est pas plus haut (baisse volontaire). */
  const deuxSemainesAvant = (jour: string) => Math.max(kmEntre(decaleJour(jour, -7), jour), kmEntre(decaleJour(jour, -14), decaleJour(jour, -7)));
  /** Le volume habituel d'avant un arrêt : huit semaines ancrées sur le dernier jour couru avant lui, ou 0 s'il est inconnu. */
  const volumeAvantArret = (arret: Pick<ArretVu, "arretJours" | "joursRepris"> | null) => {
    if (!arret) return 0;
    const dernierJour = decaleJour(jourArret, -joursDepuisLAvantArret(arret));
    const avant = sortiesPourArret(histRuns, runsDuPlan).filter((w) => String(w.date ?? "").slice(0, 10) <= dernierJour);
    return robustWeeklyKm([...avant, ...longuesVelo.filter((w) => w.date <= dernierJour)], finDuJourCoureur(dernierJour, fuseau), 8)?.km ?? 0;
  };
  // ⚠️ APRÈS 15 À 28 JOURS D'ARRÊT, L'HABITUDE EST CELLE D'AVANT L'ARRÊT (22/12/2026). La médiane des huit dernières semaines
  // se remplit des semaines de reprise, que ce plafond réduit lui-même : après 25 jours, « 75 % de l'habitude » donnait 18 km
  // à un coureur à 56, au lieu de 42. Un arrêt plus court laisse assez de semaines pleines dans la fenêtre.
  // Pas pendant la reprise d'un arrêt de plus de 28 jours : le volume d'avant la pause y est déjà réduit.
  const avantPauseKm = repriseArret && !repriseVolumeLongue && repriseArret.arretJours > ARRET_LONG_JOURS ? volumeDeRetourApresArret(repriseArret) : 0;
  const habitudeArretKm = Math.max(avantPauseKm, histRuns.length ? habitudeHistKm : habitudeKm);
  // ⚠️ HABITUDE INCONNUE (aucune distance connue, ni récente ni dans l'historique) : la moitié de
  // rien n'est pas un plafond. Aucun plafond de Daniels ne s'applique alors : la semaine vise ce
  // qui vient d'être couru, avec la progression habituelle et au moins le plancher (`targetFrom`,
  // qui pendant une reprise n'applique pas non plus le plafond « 1,4 fois la semaine écoulée »).
  // NI le motif NI le bandeau n'annoncent de pourcentage (visa du directeur scientifique,
  // 19/11/2026 : le texte disait « 50 % de ton volume habituel » au-dessus d'un plan au plancher).
  // La garde d'intensité, elle, reste.
  const habitudeArretInconnue = repriseArret != null && habitudeArretKm <= 0;
  /** Part du volume habituel visée la semaine qui commence dans `dansJours` jours (1 = aucune réduction). */
  const partArret = (dansJours = 0) => habitudeArretInconnue ? 1 : partApresArret(repriseArret, dansJours);
  /** Plafond de volume de la semaine qui commence dans `dansJours` jours (Infinity hors reprise). */
  // ⚠️ CE PLAFOND NE DESCEND PAS SOUS DEUX FOOTINGS (tirage du 20/11/2026, étendu le 23/11/2026). Pendant la reprise
  // d'un arrêt de plus de 28 jours, les huit dernières semaines sont presque vides et l'habitude qu'on y lit n'en est
  // pas une (trois sorties en 28 jours donnaient 7 km « habituels ») : une pause courte plafonnait la semaine à
  // 3-5 km, moins qu'un footing, où le plan posait un seuil pour unique sortie, puis, avec la règle « footings
  // seulement », plus rien. Hors long arrêt, une petite habitude réelle (14 km) donnait le même résultat (7 km, un
  // footing). Le plancher vaut deux footings partout, sans dépasser le repère du coureur : le volume d'avant le long
  // arrêt pendant sa reprise, l'habitude sinon (une habitude de 8 km plafonne à 8 km : pas de réduction).
  // ⚠️ IL NE L'EMPORTE NI SUR LES CONSIGNES DU KINÉSITHÉRAPEUTE NI SUR UNE DOULEUR DÉCLARÉE « PIRE » (avis du directeur
  // scientifique, 23/11/2026) : dans ces deux cas, pas de plancher, la règle reste celle d'avant.
  const plancherPauseKm = () => {
    if (consignes || douleurPire) return 0;
    const repere = repriseVolumeLongue ? volumeAvantLongArretKm : habitudeArretKm;
    return Math.min(PLAFOND_MIN_REPRISE_LONGUE_KM, repere > 0 ? Math.round(repere) : PLAFOND_MIN_REPRISE_LONGUE_KM);
  };
  const plafondArretKm = (dansJours = 0) => {
    const part = partArret(dansJours);
    return part < 1 ? Math.max(Math.round(habitudeArretKm * part), plancherPauseKm()) : Infinity;
  };
  /** Le plancher l'emporte cette semaine : le motif n'annonce pas un pourcentage qui ne serait pas ce que le plan
   *  applique. Pendant la reprise d'un long arrêt, l'habitude n'est pas un repère (« long ») ; hors de là, elle est
   *  réelle, et le motif dit seulement le minimum d'une semaine de reprise (« court »), ou, quand cette habitude est
   *  plus petite que deux footings, qu'elle n'est pas réduite (« petit »). */
  const pauseAuPlancher = (): "long" | "court" | "petit" | null =>
    repriseArret != null && !habitudeArretInconnue && Math.round(habitudeArretKm * repriseArret.part) < plancherPauseKm()
      ? (repriseVolumeLongue ? "long" : plancherPauseKm() < PLAFOND_MIN_REPRISE_LONGUE_KM ? "petit" : "court") : null;
  // ── AU-DELÀ DE 28 JOURS D'ARRÊT : UN PLAFOND DE VOLUME (lib/coach/repriseArret) ─────────────
  // De 29 à 56 jours d'arrêt, un tiers de la reprise à 33 %, un tiers à 50 %, un tiers à 75 % ;
  // au-delà, trois semaines à 33, 50, 70 puis 85 % (Daniels). Sans lui, le plan suivait ce que le
  // coureur venait de courir : 48 km visés au 15ᵉ jour de reprise après 90 jours d'arrêt, pour un
  // coureur à 60 km par semaine (rejoué le 19/11/2026).
  // ⚠️ UN PLAFOND, PAS UNE CIBLE : il ne remplace ni `targetFrom` ni sa progression ; il entre en
  // dernier dans un `Math.min`, là où la cible, la feuille de route et les doses de qualité se
  // calculent. Il ne peut donc que BAISSER un volume par rapport à avant ce changement (`repriseVolumeLongue`
  // est lu plus haut, où il sert aussi à l'habitude d'une pause courte).
  // ⚠️ LE VOLUME D'AVANT L'ARRÊT, pas celui d'aujourd'hui : huit semaines ancrées sur le dernier
  // jour couru avant l'arrêt. Après deux mois sans courir, les huit dernières semaines ne
  // contiennent plus que la reprise. Lu sur la réunion des deux sources (`sortiesPourArret`), comme
  // l'arrêt. Inconnu (0) : aucun plafond et aucun pourcentage annoncé ; la règle d'intensité reste.
  // ⚠️ LA MÉDIANE ROBUSTE SEULE, sans repli sur une moyenne de quatre semaines (double relecture du
  // 19/11/2026). La moyenne suppose quatre semaines de matière. Or l'historique long s'arrête à 190
  // jours : il ne montre parfois que dix jours d'avant l'arrêt, ou une seule sortie. Une sortie de
  // 10 km divisée par quatre donnait 2,5 km « d'avant l'arrêt », et un plafond de 1 km pour un
  // coureur qui en courait 50 (rejoué). La médiane, elle, exige au moins trois semaines courues :
  // en dessous, le volume d'avant l'arrêt est inconnu, et on le dit en n'annonçant rien.
  const volumeAvantLongArretKm = volumeAvantArret(repriseVolumeLongue);
  /** Plafond de volume, après un arrêt de plus de 28 jours, de la semaine qui commence dans `dansJours` jours (Infinity sinon). */
  const plafondLongArretKm = (dansJours = 0) => {
    // Volume d'avant l'arrêt inconnu (0) : la part vaut 1, il n'y a pas de plafond. Petit volume : la part
    // monte au premier palier qui laisse deux footings dans la semaine (`partPlafondLongArret`).
    // Très petit volume (12 km ou moins) ou plafond replié : un plafond en kilomètres (`plafondPetitVolumeKm`).
    const petit = plafondPetitVolumeKm(repriseVolumeLongue, volumeAvantLongArretKm, dansJours);
    if (petit != null) return petit;
    const part = partPlafondLongArret(repriseVolumeLongue, volumeAvantLongArretKm, dansJours);
    return part < 1 ? Math.round(volumeAvantLongArretKm * part) : Infinity;
  };
  // ── APRÈS LA COURSE ─────────────────────────────────────────────────────────
  // L'objectif passé n'est plus l'objectif, mais il n'est pas oublié : s'il a été couru
  // (une sortie enregistrée ce jour-là), l'intensité attend. Voir `lib/coach/apresCourse`.
  // ⚠️ ET UN NOUVEL OBJECTIF NE L'EFFACE PAS : fixé à J+5 du marathon, il écrasait la ligne
  // et la récupération avec elle. La course remplacée voyage donc dans `precedente`.
  // ⚠️ « PASSÉE » SE LIT SUR L'OBJECTIF DÉCLARÉ, plus sur l'objectif visé : quand une course
  // A du calendrier prend le relais, l'objectif visé existe alors que le déclaré est passé.
  const coursePassee = objectifDeclare && !objectifDeclareEnCours ? objectifDeclare : objectifDeclare?.precedente ?? null;
  // Toute course de la saison courue récemment compte aussi (une B, une C, un pic A) : la
  // récupération suit la PLUS RÉCENTE réellement courue.
  const candidatsRecup = [
    ...(coursePassee?.raceDate ? [{ nom: coursePassee.race, date: String(coursePassee.raceDate).slice(0, 10), distanceKm: Number(coursePassee.distanceKm) }] : []),
    ...coursesPassees(saison, todayStr).map((c) => ({ nom: c.nom, date: c.date, distanceKm: c.distanceKm ?? 0 })),
  ];
  const sortiesCourues = runs.map((w) => ({ date: String(w.date), distanceKm: num(w.distance_km) }));
  // La prochaine course (source unique) et la dernière course passée DÉCLARÉE (courue ou non) : le verrou du test
  // VMA (`testVmaAttendLaCourse`) les lit, ici pour le motif et la consigne, et dans autoCoach (17/12/2026).
  const prochaineCourseVue = (() => { const c = prochaineCourseDe(objectifDeclare, planifiees, todayStr); return c ? { nom: c.nom, date: c.date } : null; })();
  const derniereCoursePasseeVue = (() => {
    const passees = [
      ...saison.map((c) => ({ nom: c.nom, date: c.date })),
      ...(objectifDeclare?.precedente?.raceDate ? [{ nom: String(objectifDeclare.precedente.race ?? ""), date: String(objectifDeclare.precedente.raceDate).slice(0, 10) }] : []),
    ].filter((c) => /^\d{4}-\d{2}-\d{2}$/.test(c.date) && c.date < todayStr).sort((a, b) => b.date.localeCompare(a.date));
    return passees[0] ?? null;
  })();
  const recupPrevue = candidatsRecup
    .map((course) => apresCourse({ course, sorties: sortiesCourues, aujourdhui: todayStr }))
    .filter((r): r is NonNullable<ReturnType<typeof apresCourse>> => r != null)
    .sort((a, b) => b.date.localeCompare(a.date))[0] ?? null;
  // ── UNE TRÈS LONGUE COURSE QUI N'ÉTAIT PAS UN OBJECTIF ──────────────────────
  // UNE MÊME COURSE, UNE MÊME RÉCUPÉRATION, prévue ou non, réponse ou non (accord de Cyprien, 26/12/2026) : elle passe par `apresCourse`. Une règle
  // à part ne connaissait ni les jours de repos, ni le renfo, ni la feuille de route : nordic curls au quatrième jour, « la semaine prochaine :
  // VMA », et un coureur à 30 km par semaine bloqué à 15 pendant des mois (relecture).
  const autourDeLaReponse = declare && !declare.observe ? (w: Wk) => !entrainement(w) && !habituelle(w) : aPart;
  const aRecuperer = courseARecuperer(toutesLesCourses, { suivie: recupPrevue?.date ?? null, prepareKm: Math.max(recupPrevue?.distanceCourueKm ?? 0, marathonVise) });
  const horsObjectif = coursesLues.filter((w) => (aRecuperer(w) && !demandee(w)) || ((w.distance_km ?? 0) >= TRES_LONGUE_COURSE_KM && String(w.date).slice(0, 10) !== recupPrevue?.date && autourDeLaReponse(w)));
  const sortiesLues = coursesLues.map((w) => ({ date: String(w.date), distanceKm: num(w.distance_km) }));
  // Sans nom : sa distance (« récupération après 42 km »), la même dans les cinq langues.
  const recupHorsObjectif = horsObjectif.map((w) => apresCourse({ course: { nom: `${Math.round(w.distance_km ?? 0)} km`, date: String(w.date).slice(0, 10), distanceKm: w.distance_km ?? 0 }, sorties: sortiesLues, aujourdhui: todayStr }))
    .filter((r): r is NonNullable<ReturnType<typeof apresCourse>> => r != null).sort((a, b) => b.fin.localeCompare(a.fin))[0] ?? null;
  const recup = recupHorsObjectif && (!recupPrevue || recupHorsObjectif.fin > recupPrevue.fin) ? recupHorsObjectif : recupPrevue;
  // Ce qu'`apresCourse` ne voit pas : la course du matin même (elle compte à partir du lendemain), et celle dite à l'inscription, sans séance.
  const courseFraiche = tresLongueCourseRecente([...horsObjectif.filter((w) => String(w.date).slice(0, 10) === todayStr), ...(longueDite ? [longueDite] : [])], todayStr);
  // L'habitude à réduire se lit sans la course elle-même : 42 km de plus dans la semaine la gonflaient.
  const joursElle = new Set([...horsObjectif.map((w) => String(w.date).slice(0, 10)), ...(recupPrevue && recupPrevue.distanceCourueKm >= TRES_LONGUE_COURSE_KM ? [recupPrevue.date] : [])]);
  const sansElle = volumeLu.filter((w) => !((w.distance_km ?? 0) >= TRES_LONGUE_COURSE_KM && joursElle.has(String(w.date).slice(0, 10)))), moisSansElleKm = sansElle.filter((w) => String(w.date).slice(0, 10) > decaleJour(todayStr, -28)).reduce((t, w) => t + (w.distance_km ?? 0), 0);
  const robusteSansElle = robustWeeklyKm(sansElle, now, 8, recuperationsCourues)?.km, habitudeSansCourseKm = Math.min(habitudeReelleKm, robusteSansElle ?? moisSansElleKm / 4);
  // ⚠️ UNE SEULE RÉDUCTION chez qui a déclaré ses kilomètres : ses premières semaines, déjà réduites, bornent les suivantes, et la part s'appliquait
  // encore par-dessus. 60 km dits, 27 visés à l'inscription, 13 au neuvième jour. Ici, seul le plafond ci-dessous réduit.
  const plafonnee = recup != null && recup === recupPrevue && petit != null && recup.distanceCourueKm >= TRES_LONGUE_COURSE_KM;
  // ⚠️ UNE COURSE NON PRÉVUE NE BAISSE PAS LES KILOMÈTRES (accord de Cyprien, 27/12/2026) : repos, rien de dur, puis un seuil par semaine, c'est tout. Avec
  // une à trois semaines de séances, le plan prenait les semaines qu'il avait réduites pour l'habitude, et y restait des mois (25 km par semaine au lieu de 42).
  const recupVolume = recup === recupHorsObjectif || plafonnee ? null : recup;
  // ⚠️ SA RÉPONSE NE SERT DE BASE QUE TANT QU'ELLE COMPTE (relecture, 26/12/2026) : ensuite, ce qu'il court vraiment.
  const reponseFinie = (declare == null || declare.observe) && robusteSansElle != null;
  // ⚠️ ELLE NE LES MONTE PAS NON PLUS : comptés dans l'habitude, les 32 km d'une course en faisaient viser 43 à qui en court 30. Tant qu'il récupère, au
  // plus ce qu'il courait sans elle ; avec trop peu de semaines pour une habitude, sa plus grosse semaine sans elle, ou sa moyenne du mois.
  const semaineSansElleKm = Math.max(0, ...sansElle.map((v) => sansElle.filter((w) => { const e = ecartJours(String(w.date).slice(0, 10), String(v.date).slice(0, 10)); return e != null && e >= 0 && e < 7; }).reduce((t, w) => t + (w.distance_km ?? 0), 0)));
  const plafondCourseFraicheKm = (dansJours = 0) => {
    const enCours = recup != null && recup.joursDepuis + dansJours <= recup.joursTotal, nonPrevue = enCours && recup === recupHorsObjectif;
    // Deux semaines vues : pendant la récupération, un cinquième de plus que ce qu'il court, par semaine. Au-delà, il montait plus vite que sans marathon.
    const pas = enCours && declare?.prouve ? Math.max(DEPART_BAS_KM, Math.round(semainePleineKm * 1.2 ** (1 + Math.floor(dansJours / 7)))) : Infinity;
    if (nonPrevue || (courseFraiche?.part(dansJours) ?? 1) < 1) {
      const base = declare && !declare.observe ? declare.depart : reponseFinie ? robusteSansElle! : Math.max(petit?.depart ?? 0, robusteSansElle ?? Math.max(semaineSansElleKm, moyenneLueKm));
      return Math.min(pas, base > 0 ? Math.round(base) : DEPART_BAS_KM);
    }
    if (!enCours || !plafonnee) return Infinity;
    const base = declare && !declare.observe ? declare.depart : reponseFinie ? habitudeSansCourseKm : Math.max(petit?.depart ?? 0, Math.min(robustWeekly?.km ?? 0, habitudeSansCourseKm));
    return Math.min(pas, Math.round(base * facteurVolumeApresCourse({ joursDepuis: recup!.joursDepuis + dansJours, joursTotal: recup!.joursTotal })));
  };
  // ── COURSE B OU C DANS LA SEMAINE (lib/coach/saison) ─────────────────────────
  // Le coach ignorait les courses du calendrier : une VMA pouvait tomber le jour même.
  const dateObjectifVise = objective?.raceDate ? String(objective.raceDate).slice(0, 10) : null;
  const secondaire = courseSecondaireDeLaSemaine(saison, todayStr, dateObjectifVise);
  // Une course C trop près de la course A (veille, avant-veille ; semaine d'affûtage d'un semi ou d'un
  // marathon), ou pendant la récupération de toute course courue, est ÉCARTÉE (décisions de Cyprien,
  // 13/11/2026, lib/coach/courseCEcartee) : elle ne retire pas de qualité et n'est annoncée ni dans les
  // motifs ni à l'IA. Le plan la signale au jour où elle tombait.
  const cEcartee = courseCEcarteeDe({
    courseSecondaire: secondaire ? { idx: secondaire.idx, nom: secondaire.course.nom, priorite: secondaire.course.priorite } : null,
    daysToRace, distanceA: objective?.distanceKm != null ? Number(objective.distanceKm) : null, nomA: objective?.race ?? null,
    recuperation: recup ? { course: recup.nom, fin: recup.fin } : null, aujourdhui: todayStr,
  });
  const secondaireActive = cEcartee ? null : secondaire;
  const secondaireMotif = secondaireActive
    ? tr((l) => MOTIF_T[l].courseSecondaire(secondaireActive.course.nom,
        formatDateCivile(secondaireActive.course.date, l, { weekday: "long", day: "numeric", month: "long" }), secondaireActive.course.priorite === "B"))
    : null;
  /** Course B dans la semaine `i` du plan (0 = celle qui commence aujourd'hui) : mini-affûtage. */
  const partCourseB = (i: number) => saison.some((c) => {
    if (c.priorite !== "B" || c.date === dateObjectifVise) return false;
    const e = ecartJours(c.date, todayStr);
    return e != null && e >= 7 * i && e <= 7 * i + 6;
  }) ? PART_VOLUME_COURSE_B : 1;
  /** La course B ou C de la semaine `i`, pour la feuille de route. */
  const courseDeLaSemaine = (i: number) => saison.find((c) => {
    if (c.priorite === "A" || c.date === dateObjectifVise) return false;
    const e = ecartJours(c.date, todayStr);
    return e != null && e >= 7 * i && e <= 7 * i + 6;
  }) ?? null;
  // Le volume aussi : 50, 70 puis 85 % de l'habitude, moyenne des 7 jours du plan.
  const partVolumeRecup = recup && recup !== recupHorsObjectif ? facteurVolumeApresCourse(recup) : 1, partVolumeAppliquee = recupVolume ? partVolumeRecup : 1;
  // Ce que le bandeau annonce est ce que le plan vise : la plus basse des deux réductions,
  // jamais leur produit (un arrêt pendant la récupération ne divise pas deux fois).
  const partVolumeAnnoncee = Math.min(partVolumeRecup, partArret());
  // LA REPRISE PEUT TOMBER DANS LES SEPT JOURS DU PLAN (0 = aujourd'hui). Le plan accueille
  // alors sa séance ce jour-là, pas avant : sinon, le plan étant reconstruit chaque matin,
  // la première qualité n'apparaissait au calendrier qu'une fois la reprise arrivée.
  const joursAvantReprise = recup ? Math.max(0, ecartJours(recup.reprise, todayStr) ?? 0) : 0;
  const repriseCetteSemaine = recup != null && joursAvantReprise <= 6;
  const recupMotif = recup
    ? tr((l) => recup.phase === "sans-intensite"
        ? MOTIF_T[l].apresCourse(recup.nom, nRaw(recup.joursDepuis, l), formatDateCivile(recup.reprise, l, { day: "numeric", month: "long" }),
            partVolumeAnnoncee < 1 ? nRaw(Math.round(partVolumeAnnoncee * 100), l) : null)
        : MOTIF_T[l].repriseApresCourse(recup.nom, nRaw(recup.joursDepuis, l), formatDateCivile(recup.fin, l, { day: "numeric", month: "long" }),
            partVolumeAnnoncee < 1 ? nRaw(Math.round(partVolumeAnnoncee * 100), l) : null))
    : null;
  // L'arrêt se DIT, et sa cause possible aussi : une montre qui ne synchronise plus produit
  // le même silence qu'un vrai repos.
  /** La part du plafond de long arrêt, en pourcentage, ou `null` quand aucun plafond ne s'applique. */
  const partLongArretDite = (l: Lang) => plafondLongArretKm() < Infinity ? nRaw(Math.round(partPlafondLongArret(repriseVolumeLongue, volumeAvantLongArretKm) * 100), l) : null;
  // ⚠️ UNE PAUSE COURTE PENDANT LA REPRISE D'UN LONG ARRÊT : les deux plafonds s'appliquent, le plan
  // vise le plus bas. Si c'est celui du long arrêt, c'est LUI que le bandeau annonce : dire « 75 % de
  // ton volume habituel » au-dessus d'une semaine plafonnée à 33 % du volume d'avant l'arrêt serait
  // faux. La borne d'intensité de la pause courte continue de s'appliquer au plan ; le texte, lui,
  // ne dit alors que le volume.
  /** Le volume d'avant un long arrêt n'est pas CONNU (moins de trois semaines courues visibles) : le motif le dit,
   *  plutôt que de laisser croire qu'aucun plafond ne s'applique (avis du directeur scientifique, 20/11/2026). Un
   *  petit volume connu (moins de 14 à 16 km par semaine selon la durée de l'arrêt) n'est pas un volume inconnu : il n'a simplement pas de plafond. */
  const volumeAvantInconnu = repriseVolumeLongue != null && !(volumeAvantLongArretKm > 0);
  /** Le palier annoncé n'est pas celui de Daniels : un petit volume l'a fait monter (`partPlafondLongArret`). Le
   *  motif ne cite alors pas Daniels à côté d'un pourcentage qui n'est pas le sien (double relecture, 20/11/2026). */
  const palierRemonte = plafondLongArretKm() < Infinity
    && partPlafondLongArret(repriseVolumeLongue, volumeAvantLongArretKm) !== partApresLongArret(repriseVolumeLongue);
  // LE PLAFOND REPLIÉ SUR LE PLANCHER (avis du directeur scientifique, 23/11/2026) : aucun palier ne laisse deux
  // footings à ce coureur, son plafond vaut 12 km. Le motif le dit en kilomètres, sans pourcentage ni Daniels, et
  // la semaine compte comme « au plancher » (`semaineAuPlancher` : footings seulement tant que la règle d'intensité dure).
  // Un volume d'avant de 12 km ou moins est plafonné à lui-même, et dit de la même façon.
  const plafondPetitKm = plafondPetitVolumeKm(repriseVolumeLongue, volumeAvantLongArretKm);
  const longArretAuPlancher = plafondPetitKm != null;
  const plancherLongArretDit = (l: Lang) => plafondPetitKm != null ? nRaw(plafondPetitKm, l) : null;
  /** Le jour de reprise où la règle d'intensité du long arrêt s'arrête, dit dans le motif quand ce n'est pas le 28ᵉ. */
  const finRegleDite = (l: Lang) => {
    const fin = repriseIntensite && !repriseArret ? finRegleIntensite(repriseIntensite.arretJours) : REPRISE_HORS_ECHELLE_JOURS;
    return fin === REPRISE_HORS_ECHELLE_JOURS ? null : nRaw(fin, l);
  };
  const longArretPlusBas = repriseArret != null && repriseVolumeLongue != null && plafondLongArretKm() < plafondArretKm();
  // L'ABSENCE SE DIT, À LA PLACE DE L'ARRÊT INEXPLIQUÉ : « aucune course enregistrée, vérifie ta montre » serait faux
  // pour qui a prévenu. Trois jours après le retour sans une sortie, l'ancien motif reprend (la montre redevient suspecte).
  const jourDit = (d: string, l: Lang) => dateAbsence(d, l, todayStr);
  const absenceFinie = absenceEnCours ? null : absences.find((a) => a.au < todayStr && a.au >= decaleJour(todayStr, retourSansSortie && !repriseIntensite ? -14 : -3)) ?? null;
  const absenceProche = absences.find((a) => a.du > todayStr && a.du <= decaleJour(todayStr, 6)) ?? null;
  /** L'arrêt vient-il de l'absence ? Oui si, sans ses jours, il n'en resterait pas un (moins de 6 jours). Un jour
   *  d'absence n'explique pas trois semaines de silence : là, la montre reste suspecte. */
  const absenceExplique = (a: { arretJours: number }, fin: string) => {
    const debut = decaleJour(fin, -a.arretJours);
    // Seuls des jours PASSÉS et non déclarés peuvent être un silence de la montre : les jours à venir jusqu'au retour (un
    // coureur du week-end absent en semaine) n'en sont pas.
    let muets = 0;
    for (let d = debut; d < fin && d < todayStr; d = decaleJour(d, 1)) if (!tousBloques.includes(d)) muets++;
    return muets < ARRET_MIN_JOURS;
  };
  const objectifDeclareOuCourse = objective?.raceDate ? String(objective.raceDate).slice(0, 10) : undefined;
  /** Des jours bloqués un par un viennent de finir : ils expliquent l'arrêt comme une absence (sinon « Pacevo n'a pas reçu tes sorties »). */
  const blocageFini = !retourBloque && tousBloques.some((d) => d < todayStr && d >= decaleJour(todayStr, -3));
  const motifAbsence = (() => {
    // Six jours bloqués un par un se disent comme une absence : « aucune course depuis 2 jours : 50 % » n'expliquait rien.
    const arret = jourRecourse && retourBloque ? arretAuRetour : repriseIntensite;
    const reprise = arret?.enCours && absenceExplique(arret, jourRecourse ?? todayStr) ? arret : null;
    /** Les jours sans courir À LA DATE DITE : l'arrêt, lui, se lit au jour où il recourra (« de retour le 25 après 8 jours », il y en avait 7). */
    const joursAuRetour = (r: { arretJours: number }) => r.arretJours - (jourRecourse ? ecartJours(jourRecourse, retourBloque ?? todayStr) ?? 0 : 0);
    // La course le jour même du retour : « on reprend par des footings » serait faux.
    if (retourAbsence && [objectifDeclareOuCourse, secondaireActive?.course.date].includes(retourAbsence)) {
      return tr((l) => MOTIF_T[l].absenceCourse(jourDit(decaleJour(retourAbsence, -1), l), jourDit(retourAbsence, l), reprise ? nRaw(joursAuRetour(reprise), l) : null));
    }
    if (absenceEnCours || ((retourBloque || blocageFini) && reprise) || (absenceFinie && (reprise || retourSansSortie))) {
      const retour = retourBloque;
      const court = reprise != null && reprise.arretJours <= ARRET_MAX_JOURS;
      const pct = court && repriseArret?.enCours && !declare && !habitudeArretInconnue && !pauseAuPlancher() && !(repriseVolumeLongue && plafondLongArretKm() < plafondArretKm()) ? Math.round(repriseArret.part * 100) : null;
      return tr((l) => MOTIF_T[l].absenceRetour(retour ? jourDit(decaleJour(retour, -1), l) : null, retour ? jourDit(retour, l) : null,
        reprise ? nRaw(joursAuRetour(reprise), l) : null, pct == null ? null : nRaw(pct, l), !reprise ? (retourSansSortie ? "facile" : null) : !court ? "quinzaine" : arretLong(reprise) ? "moitie" : "facile"));
    }
    return absenceProche ? tr((l) => MOTIF_T[l].absenceProche(jourDit(absenceProche.du, l), absenceProche.au === absenceProche.du ? null : jourDit(absenceProche.au, l))) : null;
  })();
  /** L'absence déclarée explique l'arrêt en cours : son motif remplace celui de l'arrêt. */
  const arretExplique = motifAbsence != null && (retourBloque != null || absenceFinie != null || blocageFini) && repriseIntensite?.enCours === true && absenceExplique(repriseIntensite, jourArret);
  /** Le chiffre DIT au coureur se compte jusqu'à aujourd'hui : l'arrêt lu au jour du retour contient des jours à venir. */
  const joursSansCourir = (r: { depuisJours?: number | null; arretJours: number }) => (r.depuisJours ?? r.arretJours) - (ecartJours(jourArret, todayStr) ?? 0);
  const arretMotif = arretExplique ? null : longArretPlusBas
    // Pause encore EN COURS : le motif garde « si tu as couru, Pacevo n'a pas reçu tes sorties » (une panne de
    // synchronisation est l'autre explication du silence), compté depuis la dernière sortie.
    ? tr((l) => MOTIF_T[l].repriseLongArret(nRaw(repriseArret.enCours ? joursSansCourir(repriseArret) : repriseVolumeLongue.arretJours, l), repriseArret.enCours, null, partLongArretDite(l), false, palierRemonte, null, plancherLongArretDit(l)))
    : repriseArret
    ? tr((l) => MOTIF_T[l].repriseArret(nRaw(joursSansCourir(repriseArret), l), declare || habitudeArretInconnue || pauseAuPlancher() ? null : nRaw(Math.round(repriseArret.part * 100), l), repriseArret.enCours, qualiteReprise?.max ?? 1, arretLong(repriseArret), pauseAuPlancher()))
    // Au-delà de 28 jours : l'intensité se dit, et le plafond de volume aussi quand le volume d'avant
    // l'arrêt est connu (« X % au plus » : c'est un maximum, le plan peut viser moins).
    : repriseIntensite
      ? tr((l) => MOTIF_T[l].repriseLongArret(nRaw(joursSansCourir(repriseIntensite), l), repriseIntensite.enCours, qualiteReprise?.max ?? 1, partLongArretDite(l), volumeAvantInconnu, palierRemonte, finRegleDite(l), plancherLongArretDit(l)))
      // La reprise d'intensité est finie (quatre semaines), le plafond de volume court encore.
      : repriseVolumeLongue && plafondLongArretKm() < Infinity
        ? tr((l) => MOTIF_T[l].repriseLongArret(nRaw(repriseVolumeLongue.arretJours, l), false, null, partLongArretDite(l), false, palierRemonte, null, plancherLongArretDit(l)))
        : null;
  // ── ARBITRAGE DU BUDGET DE QUALITÉ ───────────────────────────────────────────
  // Extrait dans `lib/coach/qualityBudget` : c'est la décision la plus lourde du coach
  // et elle était intestable au milieu des requêtes. Deux défauts y ont été corrigés —
  // la charge comptée deux fois (ratio ET TSB) et le plancher de préparation qui ne
  // s'appliquait jamais en cas de fatigue. Voir l'en-tête du module.
  const entreeQualite: Parameters<typeof computeQualityBudget>[0] = {
    level: libLevel, goal: butBudget, phase, noHistory, pains,
    // Ce qu'on a VU, pas ce qui a été déclaré : le budget de qualité ne peut pas
    // dépasser ce que l'historique observé justifie.
    departDeclare: p?.km_semaine_declare != null,
    seancesRecentes: courses.filter(w => now - new Date(String(w.date) + "T12:00:00Z").getTime() <= 28 * 86400000).length,
    hrvDown: tendance.sens === "baisse",
    // Une VFC qui chute ce matin interdit d'effacer l'alerte de charge, même si la semaine monte.
    hrvUp: tendance.sens === "hausse" && !vfcAigue,
    badNight, sommeilSemaine,
    acr: load.acr, tsb: load.tsb,
    rpeHigh, rpeAvg,
    hardTimePct, causeIntensite: causeZ3, fadeSec: fade,
    decrochageDejaCompte: intensiteDueALaSerie(zonesLues.map((w) => ({ date: String(w.date), zones: w.hr_zone_seconds as number[] })), qe?.date, SEUIL_INTENSITE_PCT),
    plateau, noMaxEffort, sansIntensite, runYears,
    weightLossMaxQuality: weightLoss ? weightLoss.rules.maxQualityPerWeek : null,
    hasObjective: !!objective, daysToRace, isShortGoal,
    apresCourse: recupMotif ? { motif: recupMotif.fr, reprise: repriseCetteSemaine } : null,
    marcheCourse: !!marcheCourse,
    sansObjectif,
    repriseArret: qualiteReprise ? { max: qualiteReprise.max } : null,
    consignesKine: consignes || aptitudeAttente ? {
      motif: [
        consignes ? `consignes de ton kinésithérapeute jusqu'au ${consignes.jusquAu.slice(8, 10)}/${consignes.jusquAu.slice(5, 7)}` : null,
        aptitudeAttente ? APTITUDE_T.fr.motif : null,
      ].filter(Boolean).join(" ; "),
      sansQualite: aptitudeAttente || !!consignes?.sansIntensite || consignes?.dureeMaxMin != null,
    } : null,
  };
  // NUITS ET VFC MAUVAISES ENSEMBLE (règle de @HeadCoach, 26/12/2026) : le corps le dit deux fois. Plus aucune séance dure
  // tant que les deux durent ; le plan se refait chaque matin, elles reviennent d'elles-mêmes.
  const doubleSignal = sommeilSemaine && (tendance.sens === "baisse" || vfcAigue != null);
  // UN VOLUME TROP PETIT pour une séance dure : la course facile d'abord (`lib/coach/petitVolume`).
  const tropPetit = !repriseArret && !recup && !marcheCourse && petitVolume({ habitudeKm: robustWeekly?.km ?? null, anneesCourse: runYears, courses, aujourdhui: todayStr });
  // Le kinésithérapeute a vu la douleur : ses consignes décident à la place de cette règle. Une douleur déclarée APRÈS elles, il ne l'a pas vue.
  const douleursNonVues = douleursHorsConsignes(douleursLues, consignes);
  // La première séance dure faite, la semaine n'en porte pas une seconde le lendemain : on ne regarde que ce qui a plus de sept jours.
  entreeQualite.premiereDure = robustWeekly != null && robustWeekly.km < 35 && !workouts.some((w) => { const n = ecartJours(todayStr, String(w.date)) ?? -1; return n >= 7 && n <= 28 && isHardWk(w); }) && !repriseArret && !recup;
  entreeQualite.sansSeanceDure = doubleSignal || tropPetit || douleurSansQualite(douleursNonVues);
  const qb = computeQualityBudget(entreeQualite);
  // Une course B ou C dans la semaine EST une séance dure : elle prend la place d'une qualité.
  // Marche de sortie d'un long arrêt : deux séances de qualité au plus, course B ou C comprise.
  // ⚠️ AUCUNE SÉANCE DURE TANT QUE LE VOLUME EST DÉCLARÉ, PAS OBSERVÉ (26/12/2026) : posée dans la première semaine allégée, elle
  // prenait la place de deux footings (18 km courus au lieu de 25 à quatre sorties), et tout le plan repartait de ce creux.
  const departNonObserve = declare != null && !declare.observe;
  // Après un souci de santé au départ, tant que quatre semaines n'ont pas été vues : à 8 km déclarés sans une sortie, la déclaration expirait et
  // libérait le test à J15 (@HeadCoach). Test ET séances dures : retenir le test seul faisait dire aux écrans le contraire du plan (relecture, 27/12/2026).
  const remonte = remonteApresSante(petit, habitudeKm) || (petit?.prudent === true && auDepart);
  // Zéro km déclaré : une seule valeur pour le budget, le test et l'état que lisent les écrans (`attendLesPremieresSeances`).
  const premieresSeances = attendLesPremieresSeances({ km: p?.km_semaine_declare, declareLe: p?.km_semaine_declare_le, testLe: b?.tested_at, courses, aujourdhui: todayStr });
  // Celle du DÉPART, lue par la sortie longue, les footings, la feuille de route et le calendrier. Après une longue course, la récupération a ses propres règles.
  const departSansDure = departNonObserve || remonte || premieresSeances;
  const sansDure = departSansDure || courseFraiche != null;
  const qBudget = sansDure ? 0 : Math.max(0, Math.min(qb.qBudget, marcheSortie ? 2 : Infinity) - (secondaireActive ? 1 : 0));
  const { structuralQBudget, easeReasons, expCapped, expCap } = qb;
  // Ce que la VFC et les nuits retirent à la semaine, compté en SIGNAUX : un plafond (expérience, volume,
  // fréquence) absorbait la déduction, et 11 h de dette de sommeil ne changeaient rien au plan.
  const retraitRecup = (entreeQualite.hrvDown ? 1 : 0) + (sommeilSemaine ? 1 : 0);
  const budgetSansRecup = sansDure ? 0 : Math.max(0, Math.min(computeQualityBudget({ ...entreeQualite, hrvDown: false, sommeilSemaine: false }).qBudget, marcheSortie ? 2 : Infinity) - (secondaireActive ? 1 : 0));

  // ── VERDICT DE FRAÎCHEUR DU JOUR — calculé, pas laissé à l'appréciation de l'IA ──
  // Un modèle de langage a tendance à « sentir » l'état de forme au fil du texte ; ici on
  // tranche de façon déterministe et on lui impose la conclusion. Feu rouge = pas d'intensité,
  // point final.
  // Les motifs sont MATÉRIALISÉS dans les 5 langues dès leur création : ils finissent
  // recopiés dans le « pourquoi » des séances, et un « pourquoi » allemand ne peut pas
  // basculer en français au milieu de la phrase. Le français reste la version canonique
  // (prompt du modèle, bandeau « pourquoi ce plan »).
  const redFlags: I18nText[] = [];
  const orangeFlags: I18nText[] = [];
  // Ce qui s'affiche dans le bandeau SANS compter dans le feu : un fait, pas une fatigue.
  const infoFlags: I18nText[] = [];
  // Mise en forme française : ces motifs ne partaient qu'au prompt de l'IA, où le format
  // était sans importance. Ils sont désormais AFFICHÉS à l'athlète sur son calendrier
  // (bandeau « pourquoi ce plan ») — « 2.4 » et « -44 » au milieu d'une phrase française
  // trahissent une chaîne de débogage, pas une explication.
  const frNum = (n: number, d = 0) => n.toLocaleString("fr-FR", { minimumFractionDigits: d, maximumFractionDigits: d }).replace("-", "−");
  // D'OÙ VIENT LA FATIGUE. Un athlète qui lit « charge aiguë élevée » après une semaine
  // de randonnée en montagne croit que le coach lui reproche ses kilomètres courus.
  // Quand une part notable de la charge vient d'un autre sport, on le NOMME.
  const crossBlame = (l: Lang) => cross.sharePct >= 20 && cross.labelAll
    ? MOTIF_T[l].origineCross(cross.sharePct, cross.labelAll[l]) : "";
  // La ZONE de douleur est stockée en français (l'IA et le budget de qualité la
  // reconnaissent par mots-clés français) : on la traduit à l'affichage seulement.
  // La récupération d'après-course est un état du corps comme un autre : elle s'affiche
  // dans le bandeau, sinon « aucune séance de qualité » n'aurait aucune raison visible.
  if (recupMotif) orangeFlags.push(recupMotif);
  // L'arrêt n'est pas une fatigue : il borne déjà le volume (Daniels), il ne doit pas en
  // plus faire passer le feu à l'orange et raccourcir la sortie longue une seconde fois.
  if (motifAbsence) infoFlags.push(motifAbsence);
  if (arretMotif) infoFlags.push(arretMotif);
  const marcheMotif = marcheSortie ? tr((l) => MOTIF_T[l].sortieReprise(nRaw(marcheSortie.arretJours, l))) : null;
  if (marcheMotif) infoFlags.push(marcheMotif);
  // Le programme marche-course est un cadre, pas une fatigue : il se dit sans colorer le feu.
  if (marcheCourseMotif) infoFlags.push(marcheCourseMotif);
  if (secondaireMotif) infoFlags.push(secondaireMotif);
  // Son propre choix, dit en clair : sinon le bandeau annonce « aucune séance de qualité » sans raison.
  if (sansObjectif === "footings" && !marcheCourse) infoFlags.push(tr((l) => MOTIF_T[l].sansObjectifFootings));
  // Le bilan du matin : fatigue ou jambes à 4-5/5 colorent le feu (et allègent la séance dure du
  // jour, autoPlan) ; le stress seul s'affiche sans rien retirer. Jamais de rouge sur le ressenti.
  // ⚠️ AFFICHÉ, PAS COMPTÉ DANS LE FEU (relecture du 10/11/2026) : en orange, il faisait passer un
  //    coureur déjà « jaune » à « orange », ce qui coupe la sortie longue de TOUTE la semaine.
  //    Le bilan ne parle que d'aujourd'hui : seule la séance dure du jour change (autoPlan).
  if (bilan && effetDuBilan.allege) infoFlags.push(tr((l) => BILAN_T[l].motif(bilan.fatigue, bilan.jambes)));
  if (aptitudeAttente) infoFlags.push(tr((l) => APTITUDE_T[l].motif));
  // L'antécédent qui écarte l'effort maximal se DIT (catalogue santé : « Dis-le-lui clairement »), sans le nommer.
  // Le point de départ se DIT déclaré, jamais « ton volume habituel ».
  // Un vrai passé (`petit` nul) : la baisse vient de l'arrêt, sa réponse n'y est pour rien. Et un seul des deux motifs, jamais « tes premières séances » avec « aucune sortie reçue ».
  const rien = petit != null && rienRecu(p?.km_semaine_declare, declareLe, todayStr, courses.filter((c) => String(c.date).slice(0, 10) >= declareLe).length);
  if (!marcheCourse && !aptitudeAttente && rien) infoFlags.push(tr((l) => RIEN_RECU_T[l]));
  if (remonte && (petit?.semainesCourues ?? 0) > 0 && !departNonObserve && !santeDuJour && !marcheCourse) infoFlags.push(tr((l) => REMONTEE_T[l]));
  if (premieresSeances && !(remonte && (petit?.semainesCourues ?? 0) > 0) && !departNonObserve && !rien && !marcheCourse && !aptitudeAttente) infoFlags.push(tr((l) => PREMIERES_SEANCES_T[l]));
  if (departNonObserve && !rien && !marcheCourse && !aptitudeAttente) infoFlags.push(tr((l) => declare?.prouve ? DEPART_PROUVE_T[l] : DEPART_DECLARE_T[l](nLoc(kmDeclares(p?.km_semaine_declare) ?? 0, l))));
  if (noMaxEffort) infoFlags.push(tr((l) => EFFORT_MAX_T[l].motif(sansIntensite)));
  if (malaiseApresEffort) infoFlags.push(tr((l) => MALAISE_T[l].motif));
  // LA VMA QUI NE TIENT PLUS (règle du 16/12/2026) : test périmé (le coach propose d'en refaire un, après la
  // reprise s'il y en a une, jamais à qui le test n'est pas permis) ou VMA à remesurer depuis la reprise.
  // ⚠️ JAMAIS UN TEST À FOND SUR UNE DOULEUR ACTIVE (relecture du 16/12/2026) : `pains` = les douleurs
  // déclarées encore actives. Le test attend qu'elle soit passée, et le motif comme la consigne le disent.
  // ⚠️ NI PRÈS D'UNE COURSE (10 jours avant, récupération, jours qui suivent ; 17/12/2026) : même règle que le
  // verrou du coach (`testVmaAttendLaCourseAutour` : jour du coureur et lendemain). Le motif disait « refais un test VMA » à J-2.
  const courseProcheTest = testVmaAttendLaCourseAutour({ prochaineCourse: prochaineCourseVue, derniereCoursePassee: derniereCoursePasseeVue, recuperation: recup }, todayStr);
  // ⚠️ NI CONTRE LES CONSIGNES DU KINÉ (23/12/2026) : ni proposé ni annoncé, leur date de fin est déjà dans le plan.
  // Ni quand le nombre de sorties qu'il a fixé est déjà atteint : le coach ne pose pas le test, il ne dit pas « refais-en un ».
  // Sorties COURUES des sept derniers jours, aujourd'hui compris (relues par le plan : `appliquerConsignes`).
  const sortiesRecentes = runs.map((w) => String(w.date).slice(0, 10)).filter((x) => x >= decaleJour(todayStr, -7) && x <= todayStr);
  // Hier et aujourd'hui : le test VMA du départ ne se pose pas au lendemain d'une sortie longue, même faite sans plan.
  const longuesCourues = sortiesLonguesCourues(runs, decaleJour(todayStr, -1));
  // Nommée au coureur le lendemain : trois kilomètres trop vite à la place de neuf au seuil ne sont pas « ta séance au seuil » (relectures, 02/01/2027).
  const duresCourues = [0, 1, 2, 3].flatMap((n) => { const date = decaleJour(todayStr, -n), prevue = coachSessions.find((c) => String(c.date ?? "").slice(0, 10) === date && /^(VMA|Seuil|Spécifique|Côtes)$/.test(String(c.sessionType ?? "")));
    const prevuKm = Number((Array.isArray(prevue?.tags) ? prevue.tags : []).map(String).find((t) => /^[\d,.]+ km$/.test(t))?.replace(",", ".").replace(" km", "") ?? 0);
    return prevue && runs.some((w) => String(w.date).slice(0, 10) === date && estSeanceDure(w) && (w.distance_km ?? 0) >= prevuKm * 0.7) ? [{ date, type: String(prevue.sessionType) }] : []; });
  const bloquesDuPlan = joursBloques.filter((d) => d <= decaleJour(todayStr, 6));
  const kineSansEffort = testVmaAttendLeKine({ consignes }) || testVmaAttendUneSortieLibre({ consignes, sortiesRecentes, joursBloques: bloquesDuPlan }, todayStr);
  // Des JOURS de course, pas des activités : une sortie coupée en quatre n'en fait pas quatre.
  // ⚠️ NI APRÈS UN SOUCI DE SANTÉ AU DÉPART (relecture, 26/12/2026) : la douleur finie, « 6 min à fond » se posait dès le lendemain, sous un plan sans séance dure.
  const testVmaApresPremieresSeances = premieresSeances || remonte || (departNonObserve && departPrudent)
    // Et une longue course à récupérer, lue dans TOUT l'historique (`coursesLues`), courses oubliées comprises.
    || courseFraiche != null || (recup != null && recup === recupHorsObjectif) || (kmDeclares(p?.km_semaine_declare) != null && longueCourseARecuperer(coursesLues, String(p?.km_semaine_declare_le ?? "").slice(0, 10), todayStr));
  const testVma = testVmaPermis({ interdit: noMaxEffort || !!marcheCourse || aptitudeAttente || kineSansEffort || testVmaDesLe != null, douleurActive: pains.length > 0,
    enReprise: !!(repriseIntensite || marcheSortie || retourSansSortie || testVmaApresAbsence || testVmaApresPremieresSeances), courseProche: courseProcheTest });
  // Ce qui remesurera la VMA suit la même décision (lib/coach/remesureVma) : aucun effort intense décrit à qui le
  // test est déconseillé (antécédent, avis médical, douleur, marche-course, reprise après un arrêt ou marche de sortie).
  const remesure = modeRemesure({ medecin: noMaxEffort || aptitudeAttente, kine: kineSansEffort, douleurActive: pains.length > 0, marcheCourse: !!marcheCourse,
    reprise: !!(repriseIntensite || marcheSortie || retourSansSortie || testVmaApresAbsence || testVmaApresPremieresSeances), course: courseProcheTest, testPropose: testVma === "propose" });
  const vmaMotif = motifVma({ testPerime, aRemesurer: vmaARemesurer, test: testVma, remesure });
  if (vmaMotif) infoFlags.push(vmaMotif);
  // Le catalogue de séances de l'IA : sans la catégorie « test » (demi-Cooper, 3 km à fond…) quand le test VMA
  // n'est pas proposé maintenant (douleur, reprise, effort maximal interdit, marche-course ; 16/12/2026).
  const catalog = buildSessionCatalog({ level: libLevel, goal: libGoal, sansTest: testVma !== "propose" });
  // LE TEST ET SON ÂGE, DITS AU COACH (16/12/2026) : un test périme à JOURS_TEST_VMA jours ou à la première
  // coupure / douleur déclarée qui le suit. Sans cette ligne, l'IA lisait « VMA 18 » sans savoir qu'elle datait.
  const consigneTest = testVma === "propose" ? "propose-lui d'en refaire un"
    : testVma === "apres-reprise" ? "un nouveau test viendra APRÈS la reprise, ne le prescris pas maintenant"
    : testVma === "apres-douleur" ? "DOULEUR ACTIVE : ne propose AUCUN test à fond, il viendra quand la douleur sera passée"
    : testVma === "apres-course" ? "COURSE PROCHE (ou dont la date vient de passer, courue ou non) : ne propose AUCUN test à fond, il viendra une fois passés la course et les jours qui la suivent"
    : "le test VMA n'est pas permis à ce coureur, n'en parle pas";
  const ligneTestVma = vmaSource === "test" && b?.tested_at
    ? ` (test VMA du ${String(b.tested_at).slice(0, 10)} : il périme à ${JOURS_TEST_VMA} jours, ou dès une coupure ou une douleur déclarée)`
    : testPerime
      ? ` · ⚠️ TEST VMA PÉRIMÉ : test du ${testPerime.date ?? "?"}${testPerime.jours != null ? ` (${testPerime.jours} j)` : ""}, ${({ age: `plus de ${JOURS_TEST_VMA} jours`, arret: "fait AVANT sa dernière coupure", blessure: "fait AVANT sa dernière douleur déclarée", "sans-date": "sans date" } as const)[testPerime.raison]} → il ne règle plus les allures ; ${consigneTest}`
      : "";
  const ligneVmaARemesurer = vmaARemesurer && repriseDeLaVma
    ? ` · ⚠️ VMA À REMESURER : ${repriseDeLaVma.cause === "blessure" ? `douleur déclarée le ${repriseDeLaVma.le}` : repriseDeLaVma.enCours ? `aucune course depuis le ${repriseDeLaVma.le}` : `reprise le ${repriseDeLaVma.repriseLe ?? "?"} après un arrêt`}, et AUCUNE mesure depuis → aucune allure chiffrée ; NE SUPPOSE PAS sa VMA d'avant ; ${REMESURE_COACH_FR[remesure]}${remesure === "effort" ? ` (${consigneTest})` : remesure === "effort-test" ? "" : " ; ne lui décris AUCUN effort intense pour la remesurer"}`
    : "";
  if (bilan && effetDuBilan.stressHaut) infoFlags.push(tr((l) => BILAN_T[l].stress(bilan.stress)));
  if (pains.length) redFlags.push(tr((l) => MOTIF_T[l].douleur(pains.map((x) => traduireDouleur(x, l)).join(", "))));
  // ── LA CHARGE SEULE NE SUFFIT PLUS À DÉCLARER ROUGE ─────────────────────────
  // Le feu rouge annule l'intensité du JOUR. Comme le plan est republié chaque jour et
  // que le ratio aigu:chronique met des semaines à redescendre après une coupure, CHAQUE
  // journée devenait « Récupération » : quatre footings de 25 min d'affilée relevés sur
  // le calendrier d'un athlète qui courait 73 km cette semaine-là, VFC au plus haut de
  // son historique. Un plan qu'on ignore ne protège plus personne.
  //
  // Quand la physiologie (VFC nettement au-dessus de sa base, sommeil correct, aucune
  // douleur) contredit l'arithmétique de charge, le verdict passe donc en ORANGE —
  // séance allégée, pas séance annulée — et la contradiction est ÉCRITE. Douleur, VFC en
  // baisse et double signal gardent, eux, le feu rouge.
  // NI SUR UN HISTORIQUE DE MOINS DE QUATRE SEMAINES (22/12/2026) : le ratio y compare la semaine à des semaines vides, et un
  // coureur régulier qui vient de relier sa montre était « rouge » pour une charge que l'appli ne connaît pas encore.
  // Les mêmes séances que la charge : lue sans elles, 8 km la veille de l'inscription donnaient un feu rouge et 10 km la première semaine au lieu de 44.
  const premiereSeance = seancesDeCharge.reduce<string | null>((min, w) => { const d = String(w.date).slice(0, 10); return min == null || d < min ? d : min; }, null);
  const historiqueCourt = !histRes.error && premiereSeance != null && premiereSeance > decaleJour(todayStr, -28);
  const loadRedOnly = qb.bodySaysFresh || historiqueCourt;
  const loadFlag = (msg: I18nText) => { if (loadRedOnly) orangeFlags.push(msg); else redFlags.push(msg); };
  if (load.acr > 1.8) loadFlag(tr((l) => MOTIF_T[l].ratioRisque(nLoc(load.acr, l, 1), crossBlame(l))));
  if (load.tsb < -30) loadFlag(tr((l) => MOTIF_T[l].tsbProfond(nLoc(load.tsb, l), crossBlame(l))));
  // La contradiction est un CONSTAT, pas un signal négatif : elle est affichée à part.
  for (const n of qb.notesAll) orangeFlags.push(n);
  // Les signaux de sommeil et de VFC, reconnus plus bas pour la sortie longue lointaine.
  const motifsRecup: I18nText[] = [];
  const recupSignal = (m: I18nText) => { motifsRecup.push(m); return m; };
  if (tendance.sens === "baisse" && (badNight || sommeilSemaine)) redFlags.push(recupSignal(tr((l) => MOTIF_T[l].vfcEtNuit)));
  if (tendance.sens === "baisse") orangeFlags.push(recupSignal(tr((l) => MOTIF_T[l].vfcBasse)));
  if (badNight) orangeFlags.push(recupSignal(tr((l) => MOTIF_T[l].sommeilDegrade(String(freshSleep?.sleep_score ?? "?")))));
  if (dette) orangeFlags.push(recupSignal(tr((l) => MOTIF_T[l].detteSommeil(dureeLoc(dette.manqueMin, l), nRaw(dette.nuits, l)))));
  else if (nuitsMauvaises) orangeFlags.push(recupSignal(tr((l) => MOTIF_T[l].nuitsMauvaises)));
  // Dite à part, jamais parmi les motifs : elle finirait en « séance raccourcie : VFC trop peu mesurée ».
  const noteVfc = tendance.sens == null && tendance.recentes > 0
    ? tr((l) => MOTIF_T[l].vfcTropPeu(nRaw(tendance.recentes, l), nRaw(tendance.reference, l))) : null;
  // Seule, la chute aiguë vaut un avertissement ; confirmée par le sommeil, c'est le
  // double signal qui coûte la séance dure.
  if (vfcAigue) {
    const motif = recupSignal(tr((l) => MOTIF_T[l].vfcChute(`-${nRaw(vfcAigue.chutePct, l)} %`, nRaw(vfcAigue.valeur, l), nRaw(vfcAigue.base, l))));
    if (badNight || sommeilSemaine) redFlags.push(motif); else orangeFlags.push(motif);
  }
  if (load.acr > 1.5 && load.acr <= 1.8) orangeFlags.push(tr((l) => MOTIF_T[l].chargeAigue(nLoc(load.acr, l, 1))));
  if (monotony > 2) orangeFlags.push(tr((l) => MOTIF_T[l].monotonie(nRaw(monotony, l))));
  if (lastRpe != null && lastRpe >= 8) orangeFlags.push(tr((l) => MOTIF_T[l].rpeDerniere(nRaw(lastRpe, l))));
  else if (rpeHigh) orangeFlags.push(tr((l) => MOTIF_T[l].rpeDuree(nRaw(rpeAvg, l))));
  // Niveau calculé UNE seule fois : il alimente à la fois le prompt de l'IA et le bandeau
  // affiché au coach — les deux ne peuvent donc pas diverger.
  const readyLevel: "vert" | "jaune" | "orange" | "rouge" =
    // Une mauvaise nuit, ou plusieurs, allège À ELLE SEULE la séance dure du jour (règle du 21/12/2026).
    redFlags.length ? "rouge" : orangeFlags.length >= 2 || badNight || sommeilSemaine ? "orange" : orangeFlags.length === 1 ? "jaune" : "vert";
  const READY = {
    rouge: { badge: "🔴 ROUGE", rule: "AUCUNE intensité aujourd'hui. Footing très facile, croisé sans impact ou repos complet — et dis-lui POURQUOI sans dramatiser. Reporter une séance dure de 24-48 h ne coûte rien ; la faire dans cet état coûte des semaines." },
    orange: { badge: "🟠 ORANGE", rule: "Séance allégée : garde la qualité SI elle était prévue mais coupe le volume du corps de séance d'environ un tiers, ou bascule sur du footing. Réévalue demain." },
    jaune: { badge: "🟡 JAUNE", rule: "Feu orange léger : la séance prévue peut se faire, mais reste attentif aux sensations sur l'échauffement — si ça ne vient pas dans les 15 premières minutes, transforme-la en footing." },
    vert: { badge: "🟢 VERT", rule: "Il est frais : c'est le jour pour placer la séance exigeante prévue. Ne sous-dose pas par excès de prudence, ce serait du potentiel perdu." },
  }[readyLevel];
  const readiness = READY.badge, readinessRule = READY.rule;
  // Le prompt du modèle reste INTÉGRALEMENT en français : il n'est pas lu par l'athlète.
  const redFr = redFlags.map((f) => f.fr), orangeFr = orangeFlags.map((f) => f.fr), infoFr = infoFlags.map((f) => f.fr);
  const readinessBlock = `${readiness} — ${readinessRule}${redFr.length ? `\n  • Signaux rouges : ${redFr.join(" ; ")}` : ""}${orangeFr.length ? `\n  • Signaux orange : ${orangeFr.join(" ; ")}` : ""}${!redFr.length && !orangeFr.length ? "\n  • Aucun signal négatif : VFC, sommeil, charge et ressenti sont alignés." : ""}${infoFr.length ? `\n  • À savoir : ${infoFr.join(" ; ")}` : ""}`;

  // ── MÉTÉO RÉELLE ────────────────────────────────────────────────────────────
  // Pas la température de la montre (capteur au poignet, jusqu'à 3 °C d'écart mesuré)
  // mais le relevé réel à la position d'entraînement, et surtout les PRÉVISIONS :
  // anticiper une canicule vaut mieux que la constater après la séance.
  // (Position et prévisions : lues plus haut, avant les cibles de FC — voir « MÉTÉO RÉELLE ».)
  // ALTITUDE — facteur totalement absent jusqu'ici. Au-delà de ~500 m, la performance
  // aérobie se dégrade d'environ 6 % par 1 000 m chez un athlète non acclimaté. Sans
  // cette information, le coach juge des allures d'altitude à l'aune du niveau de la
  // mer et conclut à une perte de forme là où l'athlète est simplement en montagne.
  const elevationM = weather.elevationM;
  // ── ACCLIMATATION À LA CHALEUR ───────────────────────────────────────────────
  // Les jours où il a RÉELLEMENT COURU dans la chaleur, d'après la température enregistrée avec
  // chaque séance : la MÊME source que la VMA affichée (`joursChaudsDesSeances`), pas une seconde
  // (relecture du 28/11/2026 ; l'archive d'open-meteo est interdite en usage commercial, et MET
  // Norway n'en a pas hors de Norvège). Une séance sans température ne compte pas comme chaude :
  // la pénalité de chaleur reste entière (prudence), jamais réduite sur une supposition.
  const heatAcclim = lecture.meteo ? lecture.meteo.heatAcclim : (() => {
    const hot = joursChaudsDesSeances(workouts as never, now);
    return { hotDays: hot, ...heatAcclimation(hot) };
  })();
  const altLoss = altitudeLossPct(elevationM);
  const todayFc = forecast[0] ?? null;
  const hotDays = forecast.filter(f => f.tempMax >= 28);

  // ── MÉTÉO — désormais RÉELLE, plus celle de la montre ───────────────────────
  // `avgTemp` (capteur au poignet) n'est gardé qu'en dernier recours, quand la
  // position de l'athlète est inconnue et qu'aucune prévision n'est disponible.
  const tempRule = todayFc
    ? `${heatAdvice(todayFc.tempMax, todayFc.humidity).note}  [relevé réel à sa position, pas la montre]`
    : "echec" in weather && weather.echec
      ? "MÉTÉO INDISPONIBLE (la source des prévisions ne répond pas) : aucune pénalité de chaleur ni de vent n'a pu être calculée."
    : avgTemp != null
      ? `${heatAdvice(avgTemp, null).note}  ⚠️ valeur issue du capteur de la montre (au poignet) : peu fiable, à prendre avec prudence.`
      : null;

  // ── FACTEUR LIMITANT ─────────────────────────────────────────────────────────
  // Ce qui sépare un entraîneur d'un générateur de séances : il ne déroule pas un
  // menu, il identifie CE QUI BLOQUE et met le travail dessus. Deux coureurs de même
  // VMA, l'un qui décroche en fin de course et l'autre qui manque de vitesse pure,
  // n'ont pas besoin du même entraînement — et jusqu'ici ils recevaient le même.
  //
  // On classe les candidats par gravité. Chacun s'appuie sur une mesure, jamais sur une
  // impression, et reste silencieux si la mesure manque.
  const limiters: { key: string; severity: number; label: string; action: string }[] = [];

  // 1. RÉGULARITÉ — avant toute physiologie. Un plan non suivi ne produit rien.
  // Trois séances à courir suffisent (c'était quatre LIGNES, repos compris) : une seule sortie en 14 jours passait inaperçue.
  if (joursRates.length >= 2 || (adherenceRate != null && adherenceDue >= 3 && adherenceRate < 0.5)) {
    limiters.push({ key: "regularite", severity: 100,
      label: "la RÉGULARITÉ, pas la physiologie",
      action: "réduis le nombre de séances jusqu'à ce qu'il les tienne TOUTES pendant trois semaines. Un plan suivi à 60 % vaut moins qu'un plan deux fois plus léger suivi à 100 %." });
  }
  // 2. ENDURANCE AÉROBIE — la dérive cardiaque dit s'il tiendra la distance.
  // ⚠️ SUR UNE SORTIE FACILE SEULEMENT (directeur scientifique, 12/11/2026). La dérive est calculée
  // sur la plus longue sortie d'une heure ou plus : la semaine d'un marathon, c'est le marathon, et
  // le coach concluait « endurance aérobie insuffisante » sur un effort de course — le défaut du
  // 30/10, encore vivant ici. Sans FC max, aucune sortie n'est réputée facile : pas de verdict.
  // …et JAMAIS le jour d'une course connue (`joursDeCourse` : l'objectif et la course qu'il a remplacée),
  // même courue sous le seuil. Le bilan exige en plus la moitié de la distance courue ce jour-là ; ici,
  // toute date de course connue est écartée — plus prudent pour un facteur qui oriente le menu.
  const driftW = runs.find(w => w.cardiac_decoupling != null && !joursDeCourse.has(String(w.date).slice(0, 10)) && estSortieFacile(w.avg_hr, fcMaxEst));
  const drift = driftW ? Number(driftW.cardiac_decoupling) : null;
  if (drift != null && drift >= 8) {
    limiters.push({ key: "endurance", severity: 90,
      label: `l'ENDURANCE AÉROBIE (dérive cardiaque ${drift > 0 ? "+" : ""}${drift} %)`,
      action: "volume facile et sorties longues progressives AVANT toute recherche de vitesse. À ce niveau de dérive, il perdra en fin de course ce qu'il aura gagné en fractionné." });
  }
  // 3. DISCIPLINE DES FOOTINGS — courir trop vite en facile bride tout le reste.
  if (hardTimePct != null && hardTimePct > 25) {
    limiters.push({ key: "discipline", severity: 80,
      label: causeZ3 === "sorties" ? `TROP DE SORTIES RAPIDES (${hardTimePct} % du temps en Z3+, surtout hors de ses footings)`
        : causeZ3 === "qualites" ? `LA PART D'INTENSITÉ (${hardTimePct} % du temps en Z3+, surtout ses séances de qualité)` : `la DISCIPLINE DES FOOTINGS (${hardTimePct} % du temps en Z3+)`,
      action: causeZ3 === "sorties" ? "ses sorties rapides comptent déjà comme des séances dures : qu'il garde la vitesse pour celles du plan et n'en ajoute pas. Ses footings, eux, ne sont pas la cause principale."
        : causeZ3 === "qualites" ? "ces séances sont au plan : ne les lui reproche pas. Du volume facile en plus rééquilibre la répartition, pas une séance dure de plus." : "fais-le RALENTIR en facile. Tant que ses footings sont des tempos, il accumule de la fatigue sans stimulus — et sa qualité en pâtit." });
  }
  // 4. EXÉCUTION — décrocher sur ses séries signe une prescription mal calibrée.
  if (fade != null && fade >= 12) {
    limiters.push({ key: "execution", severity: 70,
      label: `l'EXÉCUTION de ses séances de qualité (décrochage ${fade} s/km)`,
      action: "il part trop vite. Raccourcis les séries et impose un premier tiers volontairement lent — savoir doser est une compétence qui s'entraîne." });
  }
  // 5. SEUIL vs VMA — un seuil bas pour la VMA signale un moteur sous-exploité.
  if (csMs && vma) {
    const ratio = (csMs * 3.6) / vma;   // vitesse critique rapportée à la VMA
    if (ratio < 0.86) limiters.push({ key: "seuil", severity: 60,
      label: `le SEUIL (vitesse critique à ${Math.round(ratio * 100)} % de sa VMA, contre 88-92 % attendus)`,
      action: "il a de la cylindrée mais ne sait pas la tenir : privilégie le travail au seuil et les over-under à la VMA pure." });
    else if (ratio > 0.93) limiters.push({ key: "vitesse", severity: 55,
      label: `la VITESSE PURE (vitesse critique à ${Math.round(ratio * 100)} % de sa VMA, très proche du plafond)`,
      action: "son seuil est excellent mais son plafond aérobie le limite : il faut du VO2max — VMA courte, 30/30, côtes." });
  }
  // 6. ÉCONOMIE DE COURSE — le ratio vertical, indépendant de la taille.
  if (vr && vr.now >= 9) {
    limiters.push({ key: "economie", severity: 50,
      label: `l'ÉCONOMIE DE COURSE (ratio vertical ${vr.now} %)`,
      action: "trop d'énergie part vers le haut : renforcement excentrique, éducatifs de projection, lignes droites en fin de footing." });
  }
  // 7. VOLUME — un volume faible plafonne tout le reste.
  // Pas tant que quatre semaines ne sont pas observées chez qui a déclaré son volume : « 2 km/sem » au deuxième jour était faux.
  if (!departNonObserve && avg4wkKm > 0 && vma && avg4wkKm < vma * 2.2) {
    limiters.push({ key: "volume", severity: 45,
      label: `le VOLUME (${Math.round(avg4wkKm)} km/sem pour une VMA de ${vma})`,
      action: "sa cylindrée dépasse son kilométrage : c'est le volume facile qui débloquera ses chronos, pas plus d'intensité." });
  }
  limiters.sort((a, b) => b.severity - a.severity);
  const limiter = limiters[0] ?? null;


  /**
   * Volume de référence pour la semaine à venir.
   *
   * Il se déduit de la charge CHRONIQUE (moyenne 4 semaines), jamais du pic d'une
   * seule semaine. `Math.max(weekKm, avg4wkKm)` gravait le pic dans le marbre :
   * après 62 km sur une base de 23, le plan reproposait 62 km alors que le ratio
   * aigu:chronique était déjà à 1,9, très au-dessus de son habitude. Une semaine forte
   * n'est pas un nouveau niveau — c'est une semaine forte.
   *
   * Progression ≤ 10 %, nulle si le ratio est déjà trop haut, et jamais un bond
   * brutal par rapport à ce qui vient d'être couru.
   */
  // ⚠️ UNE ABSENCE COURTE N'EST PAS UNE BAISSE DE NIVEAU (22/12/2026). Quatre jours de déplacement vidaient la semaine
  // écoulée, « 1,4 fois ce qui vient d'être couru » devenait le toit, et TOUTE la préparation repartait de la moitié
  // (rejoué : 28 km visés au lieu de 55, jusqu'à la course). On relit donc les mêmes courses SANS les jours d'absence,
  // avec le même toit.
  // ⚠️ DES ABSENCES RAPPROCHÉES SE CUMULENT (moins de 14 jours entre deux) : à partir de 6 jours perdus ensemble, rien
  // n'est relevé. Rejoué : cinq jours, une sortie, cinq jours redonnaient 55 km et une VMA (25 km après onze jours d'un bloc), et un
  // déplacement chaque semaine ramenait le volume d'avant les déplacements.
  // Une absence plus ancienne, suivie de deux semaines normales, ne compte plus (sinon 25 km au lieu de 54).
  // Rien non plus avec une douleur : la semaine basse a une autre cause ; ni
  // pendant la récupération d'une course, que la relecture compterait dans la semaine (57 km visés après un marathon). Et jamais l'habitude seule (19 → 61 km rejoués).
  const joursAbsents = [...new Set(absences.flatMap(joursDeLAbsence))].filter((d) => d < todayStr && !joursArret.includes(d)).sort().reverse()
    .reduce<string[]>((suite, d) => (!suite.length || d >= decaleJour(suite[suite.length - 1], -14) ? [...suite, d] : suite), []);
  const coursesRelues = !pains.length && !recup && joursAbsents.length < ARRET_MIN_JOURS && joursAbsents.some((d) => d >= decaleJour(todayStr, -7)) ? sansJoursAbsents(volumeLu, joursAbsents) : null;
  const semaineRelueKm = coursesRelues ? coursesRelues.filter((w) => now - new Date(w.date).getTime() <= 7 * 86400000).reduce((t, w) => t + (w.distance_km ?? 0), 0) : 0;
  const toitSansAbsence = coursesRelues ? Math.min(robustWeeklyKm(coursesRelues, now, 8)?.km ?? 0, semaineRelueKm * 1.4) : 0;
  // Progression plafonnée à +10 %/semaine (+5 % si passif court, antécédent de fracture de fatigue ou de périostite).
  // ⚠️ LE TIBIA (22/12/2026) : la consigne promettait déjà +5 %, le moteur appliquait +10 %. Un antécédent de périostite
  // multiplie le risque par 3,7 (Newman 2013) ; le chiffre de 5 %, lui, est une prudence de Pacevo, aucune étude ne le donne.
  // Le mode perte de poids resserre encore ce plafond : l'impact au sol vaut 2,5 à 3 fois
  // le poids du corps à chaque appui, si bien qu'à volume ÉGAL en kilomètres la contrainte
  // osseuse et tendineuse n'a rien de comparable entre 65 et 110 kg.
  const antecedents = Array.isArray(p?.injury_zones) ? (p.injury_zones as unknown[]).map(String) : [];
  /** Fracture de fatigue ou première année : jamais de volume tenu malgré une douleur. L'antécédent au tibia, lui, n'empêche pas de tenir pour un genou. */
  /** Ce qui ne passera pas d'une semaine à l'autre : cadre de santé, course à la sensation, effort maximal déconseillé, fracture de fatigue passée. */
  const santeDurable = cadre != null || sensation || noMaxEffort || antecedents.includes("fracture_fatigue");
  const jamaisTenir = (runYears != null && runYears < 1) || antecedents.includes("fracture_fatigue") || !!weightLoss && weightLoss.rules.maxWeeklyProgressPct < 10;
  const growthBase = (runYears != null && runYears < 1) || antecedents.includes("fracture_fatigue") || antecedents.includes("tibia") ? 1.05 : 1.10;
  const progressionMax = weightLoss ? Math.min(growthBase, 1 + weightLoss.rules.maxWeeklyProgressPct / 100) : growthBase;
  // ⚠️ UNE SEULE PROGRESSION, ET LE PLAFOND EN DERNIER (22/12/2026). Sans objectif, cette progression était multipliée
  // une seconde fois après `targetFrom`, donc après son plafond de 1,4 fois la semaine courue : 56 km stables donnaient
  // 68 km visés (+21 %), 42 km courus en donnaient 65. Elle se décide ici, une fois, pour les deux chemins.
  // ⚠️ NE PAS PLAFONNER ICI À LA SEMAINE COURUE EN CAS DE DOULEUR : essayé et retiré le même jour. Avec une douleur, le
  // plan pose déjà moins que sa cible ; plafonner la semaine suivante sur celle-ci faisait fondre 56 km à 14 en sept
  // semaines, sans retour. Une telle borne doit se lire sur le volume d'AVANT la douleur, et se rejouer en boucle.
  // ⚠️ LE PLAFOND LIT SEPT JOURS PLEINS (22/12/2026). Le matin, la séance du jour n'est pas faite et celle d'il y a sept
  // jours est déjà sortie de `weekKm` : la « semaine courue » n'a que six jours. Replanifié un dimanche avant sa sortie
  // longue, un coureur à 56 km restait bloqué vers 30 km après deux semaines de douleur. Tant qu'aucune course n'est
  // enregistrée aujourd'hui, ce seul plafond compte donc les sept jours précédents.
  const jourDe = (w: { date: string }) => String(w.date).slice(0, 10);
  const semainePleineKm = declare ? declare.semaineKm : volumeLu.some((w) => jourDe(w) === todayStr && (w.distance_km ?? 0) > 0) ? semaineLueKm
    : Math.max(semaineLueKm, volumeLu.filter((w) => jourDe(w) < todayStr && jourDe(w) >= decaleJour(todayStr, -7)).reduce((t, w) => t + (w.distance_km ?? 0), 0));
  // ⚠️ LA LIMITE PERSONNELLE (5 à 7 %) SE COMPTE DEPUIS LA PLUS GROSSE SEMAINE DES HUIT DERNIÈRES, pas depuis la médiane :
  // les semaines allégées et un léger manque tirent celle-ci vers le bas, et 5 % ne les rattrapaient pas. Un coureur à
  // 40 km qui court 90 % du plan fondait à 28 en six mois (rejoué). La progression ordinaire reste au-dessus d'elle.
  const plafondPersonnelKm = progressionMax >= 1.1 ? Infinity : progressionMax * Math.max(semainePleineKm, ...Array.from({ length: 50 }, (_, a) => {
    const fin = decaleJour(todayStr, -a), debut = decaleJour(todayStr, -a - 6);
    return (declare?.jours ?? volumeLu).filter((w) => jourDe(w) >= debut && jourDe(w) <= fin).reduce((t, w) => t + (w.distance_km ?? 0), 0);
  }));
  // ⚠️ ET, POUR CES SEULS COUREURS, PAS PLUS DE 1,25 FOIS LA PLUS GROSSE DES DEUX DERNIÈRES SEMAINES (visa du directeur
  // scientifique, 22/12/2026) : au retour d'un arrêt, la plus grosse semaine des huit dernières date d'avant lui et ne
  // retient rien. Après une fracture de fatigue et dix jours d'arrêt, le plan passait de 43 à 63 km en une semaine. DEUX
  // semaines, sinon la semaine allégée abaisserait la suivante. 1,25 est un choix de prudence, pas une valeur publiée.
  const semaineAvantKm = declare ? declare.semaineAvantKm : volumeLu.filter((w) => jourDe(w) < decaleJour(todayStr, -7) && jourDe(w) >= decaleJour(todayStr, -14)).reduce((t, w) => t + (w.distance_km ?? 0), 0);
  // ⚠️ DOULEUR EN COURS QUI PEUT TOUCHER L'OS (tibia, pied, hanche…), LA MÊME PRUDENCE (23/12/2026) : le volume n'y baissait que
  // parce que le plan perdait des sorties en route. Les jours de course fixés, 44 km y tenaient quatre semaines de suite.
  const toitSemaineKm = pains.some(zoneSansTenue) ? semainePleineKm * 1.25 : progressionMax >= 1.1 ? semainePleineKm * 1.4 : Math.min(semainePleineKm * 1.4, Math.max(semainePleineKm, semaineAvantKm) * 1.25);
  // Repli quand rien n'est renseigné : on déduit du niveau, sans jamais dépasser
  // ce qu'il fait DÉJÀ + 1 séance (on ne double pas sa fréquence du jour au lendemain).
  const runsPerWeekNow = new Set(
    // Jours où il a COURU : une journée de randonnée n'est pas une séance de course,
    // et la compter gonflait la fréquence hebdomadaire déduite.
    runs.filter(w => now - new Date(w.date).getTime() <= 7 * 86400000).map(w => String(w.date).slice(0, 10)),
  ).size;
  const declaredDpw = num(p?.days_per_week);
  const availDaysPerWeek = declaredDpw && declaredDpw > 0
    ? Math.min(7, Math.round(declaredDpw))
    : Math.max(3, Math.min(libLevel === "debutant" ? 3 : libLevel === "intermediaire" ? 4 : 5, runsPerWeekNow + 1));
  // ⚠️ REVENIR AU VOLUME D'AVANT (22/12/2026, `lib/coach/retourVolume`). Après un arrêt de plus de 14 jours ou une douleur
  // de plusieurs semaines, la médiane des huit dernières semaines ne contient que des semaines réduites PAR LE PLAN :
  // elle n'est plus une habitude. Le repère redevient le volume d'avant, sous l'échelle de Daniels (les plafonds plus bas
  // restent les derniers) et 1,25 fois la plus grosse des deux dernières semaines (1,1 après plus de 56 jours d'arrêt). Avec une douleur encore active, on tient, sans
  // remonter. Rien n'est relevé sous consignes du kinésithérapeute, pendant la récupération d'une course ou un arrêt
  // de 6 à 28 jours (Daniels décide), ni tant que la douleur empire, dépasse 5/10, touche l'os (`zoneSansTenue`) ou un coureur qui ne doit jamais tenir (`jamaisTenir`).
  /** Volume d'avant l'arrêt ou la douleur dont il revient, ou 0 : ni retour en cours, ni douleur active. */
  let retourVersKm = 0;
  const retourKm = (() => {
    if (consignes || recup || repriseArret) return 0;
    const semaines = { semaineKm: semainePleineKm, semaineAvantKm };
    // ⚠️ DÈS QUATRE JOURS SANS COURIR (22/12/2026, trouvé par le directeur scientifique) : Daniels ne retire rien jusqu'à cinq
    // jours, mais la semaine creuse servait de plafond : 56 km devenaient 15, puis 15 encore huit semaines plus tard.
    // À trois sorties par semaine ou moins, quatre ou cinq jours vides sont ordinaires : là, à partir de six.
    const arretIgnore = availDaysPerWeek >= 4 ? 3 : ARRET_MIN_JOURS - 1;
    // ⚠️ UNE BAISSE VOLONTAIRE N'EST PAS UN RETOUR (relecture du 22/12/2026) : passé de 56 à 30 km par choix, un coureur était
    // remonté à 56 en trois semaines parce qu'il avait sauté cinq jours un mois plus tôt. Après un arrêt de quatorze jours ou
    // moins, si ses premières semaines restent sous 80 % du volume d'avant SANS monter, ce volume est le sien. Quatre semaines
    // suffisent après un trou de cinq jours au plus (le plan n'y réduit rien) ; six au-delà, car une remontée à 5 % avec une
    // semaine allégée paraît plate sur quatre. Lu sur ces semaines-là, une fois pour toutes, pas sur les dernières.
    // REVENU PUIS REDESCENDU, NON PLUS (visa du 22/12/2026) : un trou de quatre jours, trois semaines normales, puis 30 km par
    // semaine depuis six semaines : remonté à 58. Un volume retrouvé (90 %), puis trois semaines de suite sous 80 %, clôt le retour.
    const redescendu = (joursRepris: number, avantKm: number) => {
      const km = Array.from({ length: Math.floor(joursRepris / 7) }, (_, n) => kmEntre(decaleJour(jourArret, -7 * (n + 1)), decaleJour(jourArret, -7 * n)));
      return km.length >= 4 && Math.max(...km.slice(0, 3)) < avantKm * 0.8 && Math.max(...km.slice(3)) >= avantKm * 0.9;
    };
    const voulu = (a: ArretVu, avantKm: number) => {
      if (redescendu(a.joursRepris, avantKm)) return true;
      const vues = a.arretJours < ARRET_MIN_JOURS ? 4 : 6;
      if (a.arretJours > ARRET_LONG_JOURS || a.joursRepris < 7 * vues) return false;
      const reprise = decaleJour(jourArret, -a.joursRepris);
      const km = Array.from({ length: vues }, (_, n) => kmEntre(decaleJour(reprise, 7 * n), decaleJour(reprise, 7 * n + 7)));
      return Math.max(...km.slice(-2)) <= Math.min(km[0], km[1]) * 1.15 && Math.max(...km) < avantKm * 0.8;
    };
    // PAS SEULEMENT LE DERNIER ARRÊT : un trou de quatre jours survenu depuis masquait le précédent, et le volume « d'avant »
    // devenait celui des semaines de reprise. On remonte jusqu'au premier arrêt de plus de quatorze jours, compris, jamais
    // au-delà : après seize jours d'arrêt, le volume d'avant un AUTRE long arrêt (70 km) n'est plus celui où il revient.
    const enRetour = arretsEnRetour(joursArret, jourArret, RETOUR_JOURS, arretIgnore);
    const dernierLong = enRetour.findIndex((a) => a.arretJours > ARRET_LONG_JOURS);
    const arrets = (dernierLong < 0 ? enRetour : enRetour.slice(0, dernierLong + 1)).filter((a) => !voulu(a, volumeDeRetourApresArret(a)));
    // Après plus de 56 jours d'arrêt, la hausse reste de 1,1 même si un petit trou l'a suivi.
    const hausse = arrets.some((a) => a.arretJours > ARRET_TRES_LONG_JOURS) ? HAUSSE_RETOUR_TRES_LONG : HAUSSE_RETOUR;
    const avantArretKm = Math.max(0, ...arrets.map(volumeDeRetourApresArret));
    const apresArret = pains.length ? 0 : volumeDeRetour({ ...semaines, avantKm: avantArretKm, hausse });
    const tenir = pains.length > 0;
    const episode = dernierEpisodeDouleur(((painRes.data ?? []) as { data: Douleur | null }[]).map((n) => n.data ?? {}),
      ((ressentisLongsRes.data ?? []) as { data: RessentiDouleur | null }[]).map((n) => n.data ?? {}), todayStr, tenir ? 0 : EPISODE_MIN_JOURS);
    // Une douleur à 8/10 tenait le même volume qu'une douleur à 5/10 (visa RENVOYÉ, 22/12/2026).
    const douleurForte = actives(((painRes.data ?? []) as { data: Douleur | null }[]).map((n) => n.data ?? {}), todayStr).some((d) => Number(d.level ?? 0) > DOULEUR_TENUE_MAX);
    const compte = episode && (tenir ? !douleurPire && !douleurForte && !jamaisTenir && !pains.some(zoneSansTenue) && episode.debut <= decaleJour(todayStr, -DOULEUR_TENUE_APRES_JOURS) : episode.fin >= decaleJour(todayStr, -RETOUR_JOURS));
    // Pas de repli : sous trois semaines courues avant l'épisode, le volume d'avant est inconnu et rien n'est relevé.
    // Ni plus que ce qu'il courait juste avant : un coureur passé de 70 à 42 km avant d'avoir mal revient à 42.
    const avantEpisodeKm = compte ? Math.min(robustWeeklyKm(volumeLu.filter((w) => jourDe(w) < episode.debut), finDuJourCoureur(decaleJour(episode.debut, -1), fuseau), 8)?.km ?? 0,
      deuxSemainesAvant(episode.debut)) : 0;
    // Une douleur guérie suit les mêmes règles qu'un arrêt de six jours : un volume bas choisi depuis n'est pas relevé.
    const joursGueri = episode && !tenir ? Math.round((Date.parse(jourArret) - Date.parse(episode.fin)) / 86400000) : 0;
    const avantDouleurKm = joursGueri > 0 && voulu({ arretJours: ARRET_MIN_JOURS, enCours: false, joursRepris: joursGueri }, avantEpisodeKm) ? 0 : avantEpisodeKm;
    if (!tenir) retourVersKm = Math.max(avantDouleurKm, avantArretKm);
    return Math.max(apresArret, volumeDeRetour({ ...semaines, avantKm: avantDouleurKm, douleurActive: tenir, sorties: availDaysPerWeek }));
  })();
  // Pendant un arrêt de 6 à 28 jours, Daniels passe de 50 à 75 % d'un coup : pour un coureur limité à 5-7 % (fracture de
  // fatigue, première année), 29 puis 43 km. Même toit que hors arrêt, sans descendre sous la moitié de l'habitude.
  const toitReprise = repriseArret && progressionMax < 1.1 && !habitudeArretInconnue
    ? Math.max(habitudeArretKm * 0.5, Math.max(semainePleineKm, semaineAvantKm) * 1.25) : Infinity;
  // Jusqu'à hier, comme `semainePleineKm` : la séance du jour n'est pas faite le matin.
  const quatreSemainesKm = [0, 7, 14, 21].map((n) => volumeLu.filter((w) => jourDe(w) < decaleJour(todayStr, -n) && jourDe(w) >= decaleJour(todayStr, -n - 7)).reduce((t, w) => t + (w.distance_km ?? 0), 0));
  const targetFrom = (plancherKm: number) => {
    // ⚠️ LE PLANCHER NE DOUBLE PLUS UN PETIT VOLUME (26/12/2026) : 15 km visés à une débutante qui en court 7.
    // (Guéri d'une douleur ou revenu d'un arrêt, un coureur qui courait plus que ce plancher n'est pas un petit volume : il restait
    // à 8 km par semaine, sept semaines après, lui qui en courait 56.)
    const plancherCouru = repriseArret || recup || retourVersKm >= plancherKm ? plancherKm : plancherPetitVolume(plancherKm, robustWeekly ? Math.max(robustWeekly.km, retourKm) : null, pains.length ? null : volumeTenuKm(demonstratedKm, robustWeekly?.km ?? null, courses, todayStr));
    // LES KILOMÈTRES DÉCLARÉS À L'INSCRIPTION (`lib/coach/volumeDeclare`). La remontée vers eux ne joue jamais pendant un souci de santé ni
    // la reprise d'un arrêt : là, ce sont leurs règles qui décident.
    // ⚠️ NI EN SURCHARGE (visa refusé, 26/12/2026) : plancher, elle passait devant le frein du ratio. 39 km et deux séances dures au lieu de 17 et aucune.
    // Six semaines vues d'abord : avant, la charge de fond (42 jours) se construit encore et le ratio dépasse 1,5 chez qui suit simplement son plan.
    const surcharge = load.acr > 1.5 && premiereVue != null && premiereVue <= decaleJour(todayStr, -42);
    const remontee = santeDuJour || recup || repriseIntensite || surcharge ? 0 : remonteeDeclaree(plancherKm, petit, quatreSemainesKm, Math.min(1.1, progressionMax), { km: semainePleineKm, toit: toitSemaineKm });
    // Qui a déclaré moins que le plancher garde son propre plancher ; les autres, celui de ce qu'ils courent vraiment.
    const floorKm = Math.max(remontee, petit != null && petit.depart < plancherKm ? plancherDeclare(plancherKm, petit, declare ? 0 : habitudeKm, { semainesKm: quatreSemainesKm, ordinaire: plancherCouru }) : plancherCouru);
    // Référence chronique : médiane des semaines RÉELLEMENT courues plutôt que moyenne
    // sur 28 jours. Une coupure de trois semaines faisait tomber la référence à 23 km
    // chez quelqu'un qui venait d'en courir 62 — un chiffre qui ne décrivait aucune de
    // ses semaines, et qui dimensionnait pourtant tout son plan marathon.
    // Repli sur l'ancien calcul si moins de 3 semaines courues : on ne déduit pas un
    // niveau de deux points.
    // Pendant une reprise après arrêt, la référence est l'habitude lue là où l'arrêt s'est lu
    // (`habitudeArretKm`) : sinon le bandeau annonce « 50 % de ton volume habituel » au-dessus
    // d'un plan dimensionné sur des séances récentes qui ne voient plus les courses.
    const chronic = repriseArret ? habitudeArretKm : habitudeKm;
    const semaineVueKm = declare?.semaineKm ?? semaineLueKm;
    // Part de la semaine écoulée que l'on considère acquise. Plus le ratio est haut,
    // moins on entérine le pic — sans pour autant retomber sur la seule moyenne, qu'une
    // période creuse (voyage, coupure) tire artificiellement vers le bas : prescrire
    // 23 km à quelqu'un qui vient d'en courir 62 ne serait pas prudent, juste inutile.
    const keep = load.acr > 1.5 ? 0.3 : load.acr > 1.3 ? 0.6 : 1;
    const blended = chronic + Math.max(0, semaineVueKm - chronic) * keep;
    // Aucune hausse sur un volume déclaré : la première attend de vraies semaines.
    const growth = departNonObserve || load.acr > 1.5 ? 1.0 : load.acr > 1.3 ? 1.05 : 1.1;
    // Et jamais un bond brutal par rapport à ce qui vient d'être réellement couru
    // (reprise après coupure : la moyenne des 4 semaines est alors trop optimiste).
    // Pendant une reprise après arrêt, la semaine vide ne plafonne plus rien : c'est la
    // part de Daniels qui borne chaque semaine (`plafondArretKm`).
    // ⚠️ LA HAUSSE PART DE L'HABITUDE, JAMAIS DE LA SEMAINE QU'IL VIENT DE COURIR (23/12/2026) : +10 % sur la dernière semaine,
    // elle-même déjà montée de 10 %, se cumulait chaque semaine (62, 69, 77, 86 km). La dernière semaine s'accepte, sans rien de plus.
    const vise = Math.max(chronic * growth, blended);
    const capped = repriseArret ? Math.min(vise, toitReprise) : Math.min(vise, plafondPersonnelKm, Math.max(toitSemaineKm, floorKm));
    return Math.max(floorKm, Math.round(Math.max(capped, toitSansAbsence, retourKm)));
  };

  const availDays = Array.isArray(p?.available_days) && (p.available_days as unknown[]).length
    ? (p.available_days as unknown[]).map(Number).filter(d => Number.isInteger(d) && d >= 0 && d <= 6)
    : [0, 1, 2, 3, 4, 5, 6];
  const joursDuPlan = joursLibres(availDays, joursBloques, todayStr);
  // LES JOURS RETIRÉS DU PLAN. Un jour raté l'est toujours. Un jour DÉCALÉ ne l'est que s'il reste assez de jours déclarés pour
  // toutes ses sorties : le plan glisse alors vers ses vrais jours. Sinon il tombait de trois sorties à une (30/12/2026).
  const skippedWeekdays = [...joursRates];
  for (const wd of joursDecales) if (skippedWeekdays.length < 2 && availDays.filter((d) => d !== wd && !skippedWeekdays.includes(d)).length >= availDaysPerWeek) skippedWeekdays.push(wd);
  const partBloquee = partDesJoursLibres(availDaysPerWeek, availDays.length, joursDuPlan.length);
  // ⚠️ LA SORTIE LONGUE DOIT LAISSER TENIR LA SEMAINE (22/12/2026, `partLongueSelonSorties`) : à trois sorties, 25 % ne
  // laissaient placer que 68 % des kilomètres visés, et le volume fondait de lui-même. Jamais plus de 10 % au-dessus de la
  // sortie longue habituelle des six dernières semaines, une sortie à part exclue (`longueHabituelleKm`), sauf si 25 % de la semaine la dépassent déjà (la règle d'avant).
  // ⚠️ PENDANT UN RETOUR (`retourKm`), 1,5 KM DE PLUS AU MOINS (22/12/2026, choix de Pacevo, jamais hors retour) : à 7 km, +10 % s'arrondit à rien, et un coureur qui
  // fait 90 % du plan restait à 19 km sur 30, les footings étant bornés par la sortie longue. Au-delà de 15 km, 10 % l'emportent.
  const longueHabituelle = Math.max(longueHabituelleKm(volumeLu, todayStr), declare?.longueKm ?? 0);
  // PAS DE SORTIE BEAUCOUP PLUS LONGUE QUE LES PRÉCÉDENTES (lib/coach/sautSortie, 22/12/2026). Pendant
  // la reprise d'un arrêt AUSSI : après 20 jours sans courir, 18 km suivaient une plus longue sortie de 6,5 km (relecture).
  // Pas quand la sortie longue se fait à vélo : l'étude compare des sorties COURUES, et ce coureur n'en court jamais de longue.
  // Après une très longue course, la plus longue sortie DITE à l'inscription ne vaut plus : on repart de ce qu'il a couru depuis.
  const derniereAPart = declare ? coursesLues.filter(aPart).reduce((m, w) => (jourDe(w) > m ? jourDe(w) : m), "") : "";
  const longueDepuisKm = derniereAPart ? plusLongueSortieKm(courses, decaleJour(derniereAPart, 1), todayStr) : 0;
  const plusLongue30Km = plusLongueSortieKm(courses, decaleJour(todayStr, -SAUT_JOURS), todayStr);
  const longueRecenteKm = bikeLong ? 0 : longueDepuisKm > 0 ? longueDepuisKm : Math.max(plusLongue30Km, declare?.longueKm ?? 0);
  /** L'allure moyenne qu'il court vraiment (28 derniers jours) : sert à compter, jamais affichée. Elle existe même sans VMA. */
  const allureVecue = (() => {
    const s = courses.filter((w) => jourDe(w) > decaleJour(todayStr, -28) && (w.distance_km ?? 0) > 0 && (w.duration_seconds ?? 0) > 0);
    const km = s.reduce((t, w) => t + (w.distance_km ?? 0), 0), sec = km > 0 ? Math.round(s.reduce((t, w) => t + (w.duration_seconds ?? 0), 0) / km) : 0;
    return sec >= 150 && sec <= 900 ? `${Math.floor(sec / 60)}'${String(sec % 60).padStart(2, "0")}` : null;
  })();
  const longueMaxKm = Math.max(longueHabituelle * 1.1, retourKm > 0 && !pains.length && longueHabituelle > 0 ? longueHabituelle + 1.5 : 0,
    // À petit volume, un kilomètre de plus : +10 % de 4 km s'arrondit à rien, et la sortie longue y restait pour toujours (relecture du 26/12/2026).
    !repriseArret && !recup && !pains.length && longueHabituelle > 0 && robustWeekly != null && robustWeekly.km < VOLUME_SANS_DURE_KM ? longueHabituelle + 1 : 0);
  const longuePourTenir = (semaineKm: number) => {
    const n = Math.min(availDaysPerWeek, joursDuPlan.length);
    const longue = Math.round(Math.max(semaineKm * 0.25, Math.min(semaineKm * partLongueSelonSorties(n), longueMaxKm)));
    if (!(retourKm > 0) || n < 2) return longue;
    // PENDANT UN RETOUR, jamais au prix d'une sortie : à 15 km en trois sorties, une longue de 6 km au lieu de 5 supprimait la
    // troisième, et le volume restait à 11 km (relecture du 22/12/2026).
    const place = Math.floor(semaineKm - (n - 1) * footingMinKm(easyPaceSansMasque ?? allureVecue));
    return place >= semaineKm * 0.25 ? Math.min(longue, place) : longue;
  };
  /** Jamais plus de sorties que de jours libres : une séance dure de trop prendrait la place d'un footing. */
  const sortiesDuPlan = joursDuPlan.length < availDays.length ? Math.min(availDaysPerWeek, joursDuPlan.length) : availDaysPerWeek;
  const absencesPourIA = absences.length ? `\n- 🧳 ABSENCES déclarées, sans aucune course : ${absences.map((a) => `du ${a.du} au ${a.au}`).join(" ; ")}. Le plan en tient déjà compte : n'y propose rien, et ne propose pas de rattraper ces séances avant ou après.` : "";
  const bloquesPourIA = absencesPourIA + (bloquesDuPlan.length ? `\n- 🚫 JOURS BLOQUÉS par l'athlète, aucune séance ces jours-là : ${bloquesDuPlan.join(", ")}.` : "");

  // ── MENU DE QUALITÉ — le stimulus PROGRESSE d'une semaine à l'autre ──────────
  // Prescrire « 6×1000 m » chaque semaine indéfiniment ennuie l'athlète et le fait
  // plafonner physiologiquement. On fait tourner 4 variantes par type, du plus court
  // et intense vers le plus long et spécifique, indexées sur la semaine ISO (stable
  // dans la semaine, et qui avance toute seule le lundi suivant).
  // Sélection du FORMAT et position dans le cycle de SURCHARGE sont deux choses
  // distinctes. `variant = isoWeek % 4` servait aux deux : quelle que soit la longueur
  // du menu, seuls les quatre premiers formats étaient jamais tirés — les suivants
  // n'existaient que sur le papier. On découple.
  // Le tirage porte désormais sur le GABARIT, pas sur la phrase rendue : c'est ce qui
  // garantit que les 5 langues décrivent LA MÊME séance, et pas un variant chacune.
  const pickT = <T,>(arr: T[]): T => arr[isoWeek % arr.length];
  /** Une séance de qualité + sa description dans les 5 langues (le français est canonique). */
  const quali = (type: string, gabarit: (l: Lang) => string): QualitySession => {
    // Sans VMA, une allure s'écrivait « ~?/km » : on écrit « au ressenti » (lib/coach/allureInconnue),
    // sans renvoyer au test VMA quand l'effort maximal lui est interdit.
    // Sans renvoi au test dès que le test n'est pas proposé MAINTENANT (effort maximal interdit, douleur, reprise,
    // course proche ; même état que le catalogue) : « allure à chiffrer avec un test VMA » se lisait à J-2 (17/12/2026).
    const descAll = tr((l) => sansAllureInconnue(gabarit(l), l, testVma !== "propose"));
    return { type, desc: descAll.fr, descAll };
  };

  /**
   * SURCHARGE PROGRESSIVE — le manque le plus coûteux du plan automatique.
   *
   * Le menu TOURNAIT (isoWeek % 4) : la même séance revenait à l'identique toutes les
   * quatre semaines. Or un organisme ne progresse que si le stimulus AUGMENTE. Faire
   * 4×8 min au seuil en semaine 1 puis exactement 4×8 min en semaine 5, c'est
   * entretenir — pas entraîner.
   *
   * On ajoute donc un volume croissant sur les trois premières semaines du cycle, puis
   * la quatrième REDESCEND : c'est la semaine d'assimilation, celle où l'adaptation se
   * produit réellement. Le plafond de +2 répétitions évite qu'un cycle long ne dérive
   * vers des séances interminables.
   */
  const blockWeek = isoWeek % 4;                    // 0,1,2 = montée · 3 = assimilation
  // ⚠️ PAS DE SEMAINE ALLÉGÉE LA VEILLE DE L'AFFÛTAGE (09/11/2026, `allegementDuBloc`) : la même
  // règle pour la feuille de route, la semaine en cours, la dose des qualités et le renforcement
  // (`cycle.veilleAffutage`, lu par autoPlan). La veille, la qualité reste au niveau de la
  // semaine 3 du bloc : une semaine de travail, pas un pic juste avant l'affûtage.
  const veilleAffutage = weeksToRace != null && weeksToRace === semainesAffutage(objective?.distanceKm);
  // ⚠️ ET SEULEMENT APRÈS UNE CHARGE À DIGÉRER (règle de @HeadCoach, 26/12/2026) : « le corps assimile les trois semaines
  // précédentes » s'affichait à une débutante de 7 km par semaine et à un volume plat depuis deux mois. Les trois dernières
  // semaines dépassent l'habitude de 5 %, ou le corps fatigue ; jamais sous 20 km. Habitude inconnue : l'horloge seule.
  // Contre l'habitude, OU contre ce qu'il courait il y a sept ou huit semaines : une hausse lente entre dans l'habitude à mesure
  // qu'elle monte, et 22 km en devenaient 32 en seize semaines sans une seule semaine plus légère. Lu au LUNDI de la semaine :
  // recalculée chaque matin, la décision s'annulait en route et la semaine finissait entière.
  const lundiSemaine = decaleJour(todayStr, -((new Date(`${todayStr}T12:00:00Z`).getUTCDay() + 6) % 7));
  // Départ déclaré : les jours comblés comptent, sinon ses premières semaines passaient pour une hausse à digérer, et le plan s'allégeait.
  const habitudeLueKm = declare?.habitudeKm ?? robustWeekly?.km ?? null;
  const kmAvantLundi = (de: number, a: number) => (declare?.jours ?? courses).reduce((t, w) => { const d = String(w.date).slice(0, 10);
    return d >= decaleJour(lundiSemaine, -de) && d < decaleJour(lundiSemaine, -a) ? t + (w.distance_km ?? 0) : t; }, 0);
  // ET contre ce qu'il courait il y a onze ou douze semaines : à 80 km, une hausse de 3 à 4 % par bloc passait chaque fois sous les 5 %,
  // et le plan montait à 99 km avec une seule semaine allégée en 23 (relecture du 26/12/2026).
  const repereKm = Math.min(habitudeLueKm ?? Infinity, ...[kmAvantLundi(56, 42) / 2, kmAvantLundi(84, 70) / 2].filter((k) => k > 0));
  // Un marathon tout frais EST une charge à digérer, même si ses kilomètres ne comptent pas dans le volume (`courseAPart`).
  const allegementMerite = habitudeLueKm == null || derniereAPart >= decaleJour(todayStr, -28) || (habitudeLueKm >= ALLEGEMENT_MIN_KM
    && (kmAvantLundi(21, 0) / 3 > repereKm * 1.05 || sommeilSemaine || vfcAigue != null || douleurSansQualite(douleursNonVues)));
  const semaineAllegeeDuBloc = allegementMerite && allegementDuBloc(blockWeek, weeksToRace, objective?.distanceKm);
  /** Semaines d'affûtage : la dose des séances y est écrite DÉJÀ réduite (la montre lit la séance, pas la consigne). */
  const doseAffutage = weeksToRace != null && weeksToRace >= 0 && weeksToRace <= semainesAffutage(objective?.distanceKm) - 1;
  const blocDose = semaineAllegeeDuBloc ? blockWeek : Math.min(blockWeek, 2);

  /**
   * PLAFONDS DE VOLUME INTENSE — règles de Jack Daniels (Daniels' Running Formula).
   *
   * Le volume de travail dur se rapporte au KILOMÉTRAGE HEBDOMADAIRE, jamais au niveau
   * ressenti. Une séance de 5×1000 m est un bon stimulus à 60 km/semaine et une
   * surcharge à 25. Le moteur ne connaissait aucune de ces limites : il proposait
   * 12×400 m — 4,8 km d'intervalles — à un athlète visant 35 km/semaine, soit près du
   * double du maximum admis.
   *
   *   · intervalles (VO2max) : le PLUS PETIT de 10 km ou 8 % du volume hebdomadaire ;
   *   · seuil : 10 % du volume hebdomadaire.
   *
   * C'est la règle la plus simple qui existe pour ne pas blesser un coureur : elle
   * empêche mécaniquement de prescrire un volume dur que son kilométrage ne supporte pas.
   */
  const weeklyRef = Math.min(targetFrom(15), plafondArretKm(0), plafondLongArretKm(0), plafondCourseFraicheKm());
  const capIntervalKm = Math.min(10, weeklyRef * 0.08);
  const capThresholdKm = weeklyRef * 0.10;
  const thrSecPerKm = (() => {
    // Sans vitesse critique mesurée, l'allure seuil estimée : la borne des 10 % ne s'appliquait à personne d'autre
    // (5×12 min au seuil pour 28 km par semaine, 26/12/2026).
    // Lue sur la VMA, jamais sur `paceAt` : à la sensation (grossesse), l'allure est masquée mais borne toujours la dose.
    const m = thresholdPaceCalcul?.match(/(\d+)['’](\d{2})/);
    return m ? Number(m[1]) * 60 + Number(m[2]) : vma ? Math.round(3600 / (vma * 0.86)) : null;
  })();

  // REPRISE APRÈS UNE COURSE : la séance est écrite COURTE — le dosage de la semaine
  // d'assimilation —, pas « coupe un tiers » ajouté au texte : la montre lit le texte de
  // la séance, elle recevrait sinon la version complète.
  // Même dosage pendant la reprise après un ARRÊT : le volume est à 50 puis 75 %, la seule
  // séance de qualité permise est écrite courte, elle aussi.
  // Et pendant la MARCHE DE SORTIE (visa du directeur scientifique, 23/11/2026) : la première séance qui revient
  // après la règle était un tempo dans sa dose normale (24 minutes, contre 18 pour la séance courte de la règle),
  // y compris pour un coureur resté aux footings pendant toute la règle.
  const doseReduite = semaineAllegeeDuBloc || doseAffutage || repriseCetteSemaine || qualiteReprise != null || marcheSortie != null;
  /** Nombre de répétitions, plafonné par la règle des 8 % sur la distance travaillée. */
  const prog = (base: number, repMeters?: number): number => {
    const n = doseReduite ? Math.max(2, Math.round(base * 0.7)) : base + Math.min(2, blockWeek);
    if (!repMeters || !(weeklyRef > 0)) return n;
    return Math.min(n, Math.max(2, Math.floor((capIntervalKm * 1000) / repMeters)));
  };
  /** Durée d'un bloc au seuil, plafonnée par la règle des 10 % convertie en minutes. */
  const progMin = (base: number, blocks = 1): number => {
    const m = doseReduite ? Math.max(5, Math.round(base * 0.75)) : base + blocDose * 2;
    if (!thrSecPerKm || !(weeklyRef > 0)) return m;
    const maxMinTotal = (capThresholdKm * thrSecPerKm) / 60;
    return Math.max(5, Math.min(m, Math.floor(maxMinTotal / blocks)));
  };
  /** Blocs au seuil : la borne des 10 % porte sur le TOTAL, donc sur le nombre de blocs vraiment posé. Trop de blocs : on en retire. */
  const blocs = (base: number, minutes: number): { n: number; m: number } => {
    const max = thrSecPerKm && weeklyRef > 0 ? (capThresholdKm * thrSecPerKm) / 60 : Infinity;
    let n = prog(base);
    while (n > 2 && max / n < 5) n--;
    return { n, m: progMin(minutes, n) };
  };
  const progLabel = blockWeek === 3
    ? "SEMAINE D'ASSIMILATION (volume de qualité réduit — c'est ici que l'adaptation se produit, ne la saute pas)"
    : `semaine ${blockWeek + 1}/4 du bloc — le volume de qualité MONTE par rapport à la précédente`;

  // ── LES DESCRIPTIONS DE QUALITÉ SONT MATÉRIALISÉES DANS LES 5 LANGUES ────────
  // Le variant choisi doit être LE MÊME dans toutes les langues : on tire donc le
  // GABARIT (une fonction), pas la phrase déjà rendue. Le français sort du même
  // gabarit que les quatre autres — il ne peut plus diverger au fil des retouches.
  const qVMA = quali("VMA", pickT<(l: Lang) => string>([
    (l) => QUALITE_T[l].vmaCourte(prog(10, 400), repPace(104, 400)),
    (l) => QUALITE_T[l].vmaMoyenne(prog(7, 500), repPace(102, 500)),
    (l) => QUALITE_T[l].vmaLongue800(prog(5, 800), repPace(100, 800)),
    (l) => QUALITE_T[l].vmaLongue1000(prog(4, 1000), repPace(100, 1000)),
    (l) => QUALITE_T[l].pyramide(repPace(102, 500)),
    (l) => QUALITE_T[l].trenteTrente(prog(12, 150), repPace(105, 400)),
    (l) => QUALITE_T[l].vmaDeuxBlocs(prog(5, 600), repPace(105, 400)),
    (l) => QUALITE_T[l].fartlek(prog(8, 300)),
  ]));
  // Allure seuil : la vitesse critique MESURÉE prime sur le pourcentage de VMA estimée.
  const sPace = thresholdPace ?? paceAt(86);
  /**
   * ALLURE SOUS-SEUIL — le principe central de la méthode norvégienne (Bakken,
   * Ingebrigtsen), qui manquait entièrement.
   *
   * La vitesse critique EST le seuil (LT2). Y placer des blocs longs, c'est faire une
   * séance dure là où il faudrait accumuler du volume qualitatif. Bakken travaille
   * 0,4 à 0,8 mmol EN DESSOUS : une allure qu'on peut répéter le lendemain, ce qui
   * permet d'en faire beaucoup plus sur la semaine — et c'est le volume au seuil, pas
   * son intensité, qui déplace le seuil.
   *
   * Traduit en allure : environ 8 s/km plus lent que la vitesse critique. Les blocs
   * LONGS s'y tiennent ; les fractions COURTES peuvent toucher le seuil.
   */
  const subPace = (() => {
    const m = sPace.match(/(\d+)['’](\d{2})/);
    if (!m) return sPace;
    const sec = Number(m[1]) * 60 + Number(m[2]) + 8;
    return `${Math.floor(sec / 60)}'${String(sec % 60).padStart(2, "0")}`;
  })();
  // LE SEUIL BAS, seul permis quand l'effort maximal est interdit (catalogue santé : « le volume facile
  // et le seuil bas ») : les seules variantes SOUS le seuil, en blocs longs à allure tenue.
  // Son allure ne passe jamais devant l'allure seuil de l'appli (86 % de la VMA) : quand la référence est
  // une vitesse critique mesurée, « 8 s/km dessous » pouvait tomber en zone 4 (@HeadCoach, 19/11/2026).
  const seuilBasPace = (() => {
    const sec = (x: string) => { const m = x.match(/(\d+)['’](\d{2})/); return m ? Number(m[1]) * 60 + Number(m[2]) : null; };
    const a = sec(subPace), b = sec(paceAt(86));
    return a != null && b != null && b > a ? paceAt(86) : subPace;
  })();
  const qSeuilBas = quali("Seuil", pickT<(l: Lang) => string>([
    (l) => QUALITE_T[l].seuilLongSous(progMin(13, 2), seuilBasPace),
    (l) => QUALITE_T[l].seuilContinuSous(progMin(21, 1), seuilBasPace),
    (l) => QUALITE_T[l].tempoLongSous(progMin(24, 1), seuilBasPace),
  ]));
  const qSeuil = quali("Seuil", pickT<(l: Lang) => string>([
    (l) => QUALITE_T[l].seuilFractionne(blocs(3, 8).n, blocs(3, 8).m, sPace),
    (l) => QUALITE_T[l].seuilLongSous(progMin(13, 2), subPace),
    (l) => QUALITE_T[l].seuilReference(blocs(2, 10).n, blocs(2, 10).m, sPace),
    (l) => QUALITE_T[l].seuilContinuSous(progMin(21, 1), subPace),
    (l) => QUALITE_T[l].overUnder(blocs(3, 6).n, blocs(3, 6).m, subPace, sPace),
    (l) => QUALITE_T[l].seuilProgressif(progMin(18, 1), subPace, sPace),
    (l) => QUALITE_T[l].tempoLongSous(progMin(24, 1), subPace),
  ]));
  // Le nom de la course est un NOM PROPRE : il n'est jamais traduit. Seul son
  // remplaçant quand l'athlète n'a pas d'objectif l'est (« objectif » / « goal » / …).
  // Allure ramenée à la forme du moment : la séance porte la DISTANCE, pas le nom de l'objectif (« Allure
  // spécifique sub 40 : … à 4'20/km » se contredirait).
  const nomCourse = (l: Lang) => ramenee != null && objective ? `${nLoc(r1(objective.distanceKm), l, Number.isInteger(r1(objective.distanceKm)) ? 0 : 1)} km` : raceShort ?? QUALITE_T[l].objectif;
  const dose = (base: number, repKm: number) => repsAllureCourse(prog(base), repKm, objective?.distanceKm ?? 0, weeklyRef);
  const spec1km = (l: Lang) => QUALITE_T[l].spec1km(nomCourse(l), dose(5, 1) ?? 2, allureCourse ?? "?");
  const qSpec = quali("Spécifique", allureCourse ? pickT<(l: Lang) => string>([
    // Une dose bornée par la course et la semaine (`repsAllureCourse`) ; un format trop gros laisse la place au 1 km.
    spec1km,
    dose(3, 1.5) ? (l) => QUALITE_T[l].spec1500(nomCourse(l), dose(3, 1.5)!, allureCourse) : spec1km,
    dose(2, 2) ? (l) => QUALITE_T[l].spec2km(nomCourse(l), dose(2, 2)!, allureCourse) : spec1km,
    !doseReduite && repsAllureCourse(2, 3, objective?.distanceKm ?? 0, weeklyRef) ? (l) => QUALITE_T[l].spec3km(nomCourse(l), allureCourse) : spec1km,
  ]) : (l) => QUALITE_T[l].specSansAllure);
  const qCote = quali("VMA", pickT<(l: Lang) => string>([
    (l) => QUALITE_T[l].cotesCourtes(prog(8)),
    (l) => QUALITE_T[l].cotesMoyennes(prog(6)),
    // Un antécédent de genou : des montées de 45 s au plus, ni longue côte ni descente travaillée (@HeadCoach, 01/01/2027 ; choix de Pacevo).
    ...(antecedents.includes("genou") ? [] : [
      (l: Lang) => QUALITE_T[l].cotesLongues(prog(4)),
      (l: Lang) => QUALITE_T[l].cotesDescente(prog(4)),
    ]),
  ]));
  // MARATHON, SEMAINES D'AFFÛTAGE (@HeadCoach, 26/12/2026) : un rappel d'allure en répétitions, au plus un cinquième de la
  // semaine et 8 km. « 40 min d'un seul tenant » sortait à dix jours du départ.
  const rappelMaraKm = Math.min(8, weeklyRef * 0.2);
  const qMara = quali("Spécifique", allureCourse && doseAffutage
    ? (l: Lang) => (rappelMaraKm >= 6 ? QUALITE_T[l].spec2km(nomCourse(l), 3, allureCourse) : rappelMaraKm >= 4 ? QUALITE_T[l].spec2km(nomCourse(l), 2, allureCourse) : QUALITE_T[l].spec1km(nomCourse(l), 2, allureCourse))
    : allureCourse && doseReduite ? (l: Lang) => QUALITE_T[l].maraFinish(allureCourse)
    : allureCourse ? pickT<(l: Lang) => string>([
    (l) => QUALITE_T[l].maraBloc20(allureCourse),
    (l) => QUALITE_T[l].maraBloc15(allureCourse),
    (l) => QUALITE_T[l].maraFinish(allureCourse),
    (l) => QUALITE_T[l].maraBlocLong(allureCourse),
  ]) : (l) => QUALITE_T[l].maraSansAllure);
  let menu: QualitySession[];
  if (libGoal === "5k" || libGoal === "10k") menu = [qVMA, qSpec, qSeuil];
  else if (libGoal === "semi") menu = [qSeuil, qSpec, qVMA];
  else if (libGoal === "marathon") menu = [qSeuil, qMara, qVMA];
  else if (libGoal === "trail" || libGoal === "ultra") menu = trailPlat ? [qSeuil, qVMA, qCote] : [qCote, qSeuil, qVMA]; // Un trail presque plat (même seuil que `jourJ`) n'appelle pas de côtes en premier.
  else menu = [qVMA, qSeuil, qSpec];
  // LE DÉNIVELÉ DÉCLARÉ décide de la place des côtes (voir lib/coach/denivele) — AVANT le
  // facteur limitant et la phase : à l'approche de la course, l'objectif garde le dernier mot.
  // Jusqu'au 11/10/2026, la réponse n'atteignait que la relecture IA, qui ne change aucune séance.
  menu = menuSelonDenivele(menu, { vma: qVMA, cote: qCote }, preferenceDenivele(p?.elevation_pref), {
    objectifDenivele: libGoal === "trail" || libGoal === "ultra",
    semainePaire: isoWeek % 2 === 0,
  });
  // LE FACTEUR LIMITANT REMONTE EN TÊTE DE MENU.
  // Sans cela il n'était qu'une phrase de plus dans le briefing : le plan continuait à
  // dérouler l'ordre par défaut de l'objectif. Deux coureurs de même VMA, l'un qui
  // décroche en fin de course et l'autre qui manque de vitesse pure, recevaient la même
  // séance. C'est précisément ce qu'un entraîneur ne fait jamais.
  if (limiter) {
    const wanted = limiter.key === "seuil" ? "Seuil"
      : limiter.key === "vitesse" ? "VMA"
      : limiter.key === "endurance" || limiter.key === "volume" ? "Seuil"   // rien de plus dur qu'un seuil quand l'endurance manque
      : limiter.key === "execution" ? "Spécifique"                          // réapprendre à doser sur une allure connue
      : null;
    if (wanted) {
      const i = menu.findIndex(m => m.type === wanted);
      if (i > 0) menu = [menu[i], ...menu.filter((_, k) => k !== i)];
    }
  }
  // LA PHASE PASSE APRÈS LE FACTEUR LIMITANT, DONC DEVANT LUI. À un mois de la course,
  // l'allure objectif prend la tête du menu — la même règle que la feuille de route, qui
  // annonçait « Allure mara » au-dessus d'une semaine qui posait un seuil (lib/coach/phase).
  // Une course déjà passée (semaines négatives) ne donne pas de phase.
  const phaseSemaine = objective?.raceDate && weeksToRace != null && weeksToRace >= 0 ? phaseDeSemaine(weeksToRace, objective.distanceKm) : null;
  menu = specifiqueEnTete(menu, phaseSemaine);
  // REPRISE APRÈS UNE COURSE : la seule séance de la semaine est un SEUIL, quel que soit
  // l'objectif suivant — ni VMA ni côtes sur des fibres encore abîmées (lib/coach/apresCourse).
  // Même règle pendant la reprise après un ARRÊT (17/11/2026) : sa seule séance de la semaine est
  // le seuil, écrit court. Sans elle, une VMA pouvait être la première séance dure du retour.
  if (repriseCetteSemaine || qualiteReprise != null) menu = [qSeuil, ...menu.filter((m) => m !== qSeuil)];
  // ⚠️ ANTÉCÉDENT QUI INTERDIT L'EFFORT MAXIMAL (cardiaque, covid long, grossesse ; 19/11/2026) : ni VMA
  // (100-105 % de la VMA), ni côtes courtes, ni allure 5 km — le seuil BAS seul, en dernier, comme la
  // reprise : aucun facteur limitant ni aucune phase ne remet la VMA en tête. Le menu d'un 5 ou 10 km
  // commençait par la VMA, et le plancher « objectif court » donnait deux séances : 7 semaines sur 8,
  // un coureur cardiaque recevait de la VMA à 100-105 % sur sa montre (@HeadCoach).
  // Marche de sortie d'un long arrêt : ni VMA ni côtes (toutes deux de type « VMA »), le seuil ou l'allure de course.
  if (marcheSortie) { menu = menu.filter((m) => m.type !== "VMA"); if (!menu.length) menu = [qSeuil]; }
  if (noMaxEffort) menu = [qSeuilBas];
  // ── DOUBLE SEUIL (méthode norvégienne, lib/coach/doubleSessions) ─────────────
  // ⚠️ IL N'ÉTAIT JAMAIS POSÉ. L'éligibilité se calculait et s'affichait dans le profil
  // (« le double seuil reste hors de portée : … »), le texte des séances existait, et le
  // plan n'en produisait aucune — même pour l'athlète qui remplissait toutes les conditions.
  // Désormais : option cochée + éligible (volume, ancienneté, ni douleur ni feu rouge) +
  // allure seuil connue + ni récupération, ni reprise, ni affûtage, ni marche-course → deux
  // journées matin + soir, et les côtes en troisième séance si le budget le permet.
  const enAffutage = weeksToRace != null && weeksToRace >= 0 && weeksToRace <= semainesAffutage(objective?.distanceKm) - 1;
  const etatDoubles = etatDouble({
    optIn: Boolean((p as Record<string, unknown> | null)?.double_sessions),
    optInSeuil: (p as Record<string, unknown> | null)?.double_seuil === true,
    // `robustWeeklyKm` renvoie un objet ({ km, weeksRun, weeksOff }) : le confondre
    // avec un nombre donnait un volume `[object Object]` — donc jamais supérieur au
    // seuil, donc des doubles refusés en silence chez un athlète qui y avait droit.
    weeklyKm: habitudeCourueKm || avg4wkKm,
    runYears, readiness: readyLevel, pains, taper: enAffutage, lang: langAthlete,
    recuperation: recup?.nom ?? null,
  });
  const allureSeuilConnue = /\d+['’]\d{2}/.test(sPace);
  // La récupération d'après-course n'a pas besoin d'être exclue ici : `etatDouble` refuse
  // tout double tant qu'elle dure (phase de reprise comprise) — vérifié par mutation.
  // Ni le double seuil (deux séances au seuil le même jour) quand l'effort maximal est interdit : c'est le
  // seuil BAS, une fois par semaine, qu'autorise le catalogue santé.
  const doubleSeuilActif = !consignes && !aptitudeAttente && etatDoubles.seuilActif && allureSeuilConnue && qBudget >= 1
    && !repriseIntensite && !marcheSortie && !marcheCourse && !noMaxEffort && !sansObjectif;
  const doseDS = doseDoubleSeuil(habitudeCourueKm);
  const qDoubleSeuil: QualitySession = {
    ...quali("Seuil", (l) => seanceDoubleSeuil("soir", sPace, l, doseDS.soir)),
    matin: tr((l) => sansAllureInconnue(seanceDoubleSeuil("matin", sPace, l, doseDS.matin), l, testVma !== "propose")),
  };
  const chosen = doubleSeuilActif
    ? [...Array.from({ length: Math.min(2, qBudget) }, () => qDoubleSeuil), ...(qBudget >= 3 ? [qCote] : [])]
    : menu.slice(0, qBudget);
  // Coché et à sa portée (volume, ancienneté), mais pas cette semaine — récupération,
  // affûtage, feu rouge, douleur ou budget de qualité épuisé : on le dit, sinon l'option
  // paraît morte. L'éligibilité DE FOND se lit sans ces empêchements passagers.
  const seuilAPortee = etatDouble({
    optIn: true, optInSeuil: true, weeklyKm: habitudeCourueKm || avg4wkKm, runYears,
    readiness: "vert", pains: [], taper: false, recuperation: null, lang: langAthlete,
  }).seuilActif;
  const doubleSeuilSuspendu = (p as Record<string, unknown> | null)?.double_seuil === true
    && Boolean((p as Record<string, unknown> | null)?.double_sessions)
    && seuilAPortee && !doubleSeuilActif && allureSeuilConnue;
  // Préférence athlète : remplacer la sortie longue course par du VÉLO (cross-training sans impact, comme beaucoup de pros).
  const longRunNote = bikeLong
    ? `1 SORTIE LONGUE EN VÉLO (cross-training) À LA PLACE de la sortie longue en course — même durée/volume aérobie (FC Z2, allure conversationnelle), SANS impact pour limiter le risque blessure (choix de l'athlète, comme beaucoup de pros). Pas d'allure /km (pilotée à la FC). ${(libGoal === "marathon" || libGoal === "trail" || libGoal === "ultra") ? "Garde au moins 1 sortie longue EN COURSE par mois pour la spécificité (impact, terrain)." : ""}`.trim()
    : `1 sortie longue facile en Z2${(phase.startsWith("SPÉ") || phase.startsWith("AFFÛ") || libGoal === "marathon") && allureCourse ? ` avec un bloc à ${allureCourse}/km` : ""}`;

  // Une FONCTION des séances retenues, pas un texte figé ici : le plan peut encore retirer la séance dure plus
  // bas (reprise d'un long arrêt sans sortie longue, `footingsSeuls`) ; dans ce cas seulement, l'invite dit aussi que la semaine est sans sortie longue (la règle de 6 à 28 jours hors long arrêt n'est pas touchée), et l'invite
  // de l'IA doit alors annoncer la même semaine que le plan, pas une séance au seuil qu'il ne pose pas.
  const structureSemaine = (seances: readonly QualitySession[], sansLongue: boolean) => `${seances.length ? seances.map((s, i) => `• Qualité ${i + 1} : ${s.matin ? `DOUBLE SEUIL — matin : ${s.matin.fr} / soir : ` : ""}${s.desc}`).join("\n") : "• Aucune séance dure ce cycle (récupération) : que du facile + mobilité/renfo léger."}
• ${sansLongue ? "PAS de sortie longue cette semaine (reprise après un arrêt) : uniquement des footings" : longRunNote}.
• 1 renforcement musculaire (peut se greffer après un footing facile, pas un jour à part obligatoire).
• ≥ 1 jour de repos complet.
• Tout le reste = footing FACILE Z2 (~${paceAt(70)}/km), allure conversationnelle.
RÈGLE 80/20 — À COMPRENDRE : c'est une répartition du VOLUME (temps total), PAS du nombre de séances. ${seances.length} séance(s) de qualité COURTE(S) (20–40 min d'effort réel) dans une semaine de plusieurs heures = toujours ~80 % facile. Le piège « presque tout en EF + renfo » SOUS-ENTRAÎNE un coureur qui vise un chrono : refuse-le.${expCapped ? `
⛔ PLAFOND LIÉ AU PASSIF : ${runYears != null && runYears < 1 ? "moins d'un an" : `${runYears} ans`} de course → maximum ${expCap} séance(s) de qualité/semaine, quel que soit l'objectif. Le cardio encaisse déjà, les tendons NON. Ce plafond n'est pas négociable, même si l'athlète se sent bien.` : ""}${easeReasons.length ? `\n⚠️ ALLÈGEMENT ce cycle (${easeReasons.join(" ; ")}) → qualité réduite, priorité récupération. La santé d'abord.` : ""}${daysSinceLast != null && daysSinceLast >= 3 && daysSinceLast <= 8 && !easeReasons.length ? `\nREPRISE : ${daysSinceLast} j de repos SANS perte de forme (3–8 j d'arrêt ne déconditionnent PAS). UN footing de remise en route suffit, PUIS on enchaîne la qualité normalement — ne transforme pas ça en semaine molle entière.` : ""}`;

  // ── PLAN MACRO PÉRIODISÉ — bloc complet jusqu'au jour J (base → dév → spécifique → affûtage) ──
  /** La sortie longue que la feuille de route prévoyait pour la semaine en cours AVANT la borne du
   *  plafond d'un long arrêt, ou `null` si cette borne ne s'y applique pas (voir `longRunReserveKm`). */
  let longuePrevueAvantBorne: number | null = null;
  /** Objectif court : la sortie longue de la semaine en cours SANS la sortie de référence (`sortieLongueCourte`). */
  let longueAvantAllongement: number | null = null;
  /** La sortie longue de la semaine en cours AVANT la borne de `sautSortie`, sur la feuille de route. */
  let longueAvantSaut: number | null = null;
  let routeBorneeSaut = false;
  /** Le texte de la feuille de route pour une semaine sous la règle de reprise après un arrêt. */
  const FOCUS_REPRISE_ARRET = "Reprise après un arrêt : une séance courte au seuil";
  const FOCUS_MARCHE_SORTIE = "Fin de reprise après un arrêt : deux séances au plus, sans VMA";
  const FOCUS_FOOTINGS_SEULS = "Reprise après un arrêt : footings seulement";
  /** Le volume de cette semaine sans le plafond de la course toute fraîche : le motif ne se dit que si elle l'abaisse vraiment. */
  let sansCourseFraicheKm = 0;
  const macroPlan: { week: number; phase: string; volumeKm: number; quality: string[]; longRunKm: number; focus: string }[] = (() => {
    // ⚠️ LA SEMAINE DE COURSE N'EXISTAIT PAS. `weeksToRace` arrondit vers le bas : à 27 jours
    // d'un marathon (cas réel, 28/09/2026), il vaut 3, et la feuille de route
    // s'arrêtait au 18/10 — la course est le 25. Tout était décalé d'une semaine : le
    // volume de « semaine de course » (−45 %) tombait à J−13, et la vraie semaine de course,
    // sans feuille de route, retombait sur un repli à −35 % : l'affûtage REMONTAIT juste
    // avant le départ, avec des footings de 10 km la veille de l'avant-veille.
    // On compte donc les semaines EN INCLUANT celle de la course (J−6 → J = la dernière).
    // Pendant la marche-course, le programme EST la feuille de route : des semaines de VMA
    // et de seuil affichées au-dessus de « 8 × (1 min de course / 2 min de marche) »
    // promettraient un entraînement que l'athlète ne peut pas encore faire.
    if (daysToRace == null || daysToRace < 0 || !vma || marcheCourse) return [];
    const semainesAvecCourse = Math.floor(daysToRace / 7) + 1;
    const W = Math.min(semainesAvecCourse, 26);
    const baseKm = targetFrom(20);
    const menuTypes = (libGoal === "5k" || libGoal === "10k") ? ["VMA", "Allure spé", "Seuil"]
      : libGoal === "marathon" ? ["Seuil", "Allure mara", "VMA"]
      : (libGoal === "trail" || libGoal === "ultra") ? (trailPlat ? ["Seuil", "VMA", "Côtes"] : ["Côtes", "Seuil", "Spécifique"])
      : libGoal === "semi" ? ["Seuil", "Allure spé", "VMA"]
      : ["VMA", "Seuil", "Allure spé"];
    // Point de départ de la sortie longue : ce qu'il court DÉJÀ. Sans cette ancre, le plan
    // prescrivait 9 km à un athlète qui venait d'en courir 26 deux jours plus tôt.
    const lrCurrent = Math.max(longestRecentKm, ...longuesVelo.filter((w) => w.date >= decaleJour(todayStr, -42)).map((w) => w.distance_km), Math.round(baseKm * 0.25));
    // ⚠️ POUR UN 5 OU UN 10 KM, LE PIC DE LA COURSE DEVENAIT UN PLAFOND : 12 km de sortie
    // longue chaque semaine pour un coureur à 70-80 km (cas réel, objectif sub 16 sur 5 km, relevé le
    // 05/11/2026). Les footings étant bornés à 85 % de la sortie longue, le volume ne
    // tenait plus dans la semaine. Le pic de la course reste le MINIMUM exigé (`longRunGap`) ;
    // la sortie longue peut aller jusqu'au quart de l'habitude (Daniels), plafond assumé
    // de 22 km, soit 1 h 30 à 1 h 40 d'endurance pour ces distances.
    const lrPeakCourse = longRunPeakKm(libGoal as RaceGoal, objective?.distanceKm ?? null);
    const lrPeak = lrPeakCourse != null && (objective?.distanceKm ?? 0) <= 15
      ? Math.max(lrPeakCourse, Math.min(22, Math.round(habitudeKm * 0.25)))
      : lrPeakCourse;
    const lrShare = longRunShare(libGoal as RaceGoal, objective?.distanceKm ?? null);
    // ⚠️ ET LA PLUS LONGUE SORTIE FACILE DÉJÀ COURUE (lib/coach/sortieLongueCourte, 21/12/2026) : le pic de 12 km
    // ramenait à 12 un coureur qui venait d'en courir 16 faciles. Pas sous cadre de santé, avec une douleur,
    // après une course ni pendant une reprise : la borne de 30 % de ces semaines reste la dernière.
    const allongementPermis = lrPeak != null && (objective?.distanceKm ?? 0) <= 15
      && !cadre && !pains.length && !recup && !repriseIntensite && !repriseArret;
    const refFacile = allongementPermis ? referenceLongueKm : null;
    const out: { week: number; phase: string; volumeKm: number; quality: string[]; longRunKm: number; focus: string }[] = [];
    let longueDuBloc = 0;   // plus longue sortie planifiée avant l'affûtage
    // La même, telle qu'elle serait SANS le plafond d'un long arrêt (voir `placeSansPlafond`).
    let longueDuBlocSansPlafond = 0;
    // La plus longue sortie courue ou déjà annoncée : chaque semaine s'y compare (`plafondSautKm`).
    let longueAtteinte = longueRecenteKm;
    // Semaines qui commencent pendant la récupération d'après-course : la montée en charge
    // (+6 %/semaine) ne repart qu'APRÈS elles. Sinon elle les comptait comme des semaines de
    // progression, et la feuille de route sautait de 65 à 87 km à la sortie de récupération.
    // Les semaines de reprise après un arrêt non plus : elles sont bornées par Daniels.
    const semainesRecup = Array.from({ length: W }, (_, i) => i)
      .filter((i) => (recup != null && decaleJour(todayStr, 7 * i) < recup.fin) || plafondArretKm(7 * i) < Infinity || plafondCourseFraicheKm(7 * i) < Infinity).length;
    for (let i = 0; i < W; i++) {
      // Semaines PLEINES avant la semaine de course : même sens que `weeksToRace`, donc
      // mêmes seuils de phase qu'avant (0 = semaine de course, 1 = J−13 → J−7…).
      const wkUntil = semainesAvecCourse - 1 - i;
      const ph = phaseDeSemaine(wkUntil, objective?.distanceKm);
      // Semaine de récupération d'après-course ou de reprise après un arrêt : volume déjà
      // réduit, ni progression ni semaine allégée par-dessus.
      const semaineBornee = (recup != null && decaleJour(todayStr, 7 * i) < recup.fin) || plafondArretKm(7 * i) < Infinity;
      // ⚠️ LA COURSE TOUTE FRAÎCHE NE RETIRE PAS L'ALLÈGEMENT (relecture, 26/12/2026) : son plafond peut dépasser la semaine
      // allégée, et le plan montait à 34 km au lieu de 27 après un marathon. Elle ne borne que la sortie longue.
      const longueBornee = semaineBornee || plafondCourseFraicheKm(7 * i) < Infinity;
      let factor: number;
      // L'affûtage DESCEND jusqu'au bout. La semaine de course est la plus légère — et son
      // volume s'entend HORS course : `autoPlan` ne compte pas la course dans la cible
      // (`usedKm`), il répartit ce chiffre entre les footings de J−6 à J−3.
      // Le NOMBRE de semaines d'affûtage dépend de la distance (lib/coach/phase) : trois
      // pour un marathon (72, 55 puis 40 %), deux pour un semi, une seule pour 5 ou 10 km.
      const partTaper = partAffutage(wkUntil, objective?.distanceKm);
      if (partTaper != null) factor = partTaper;
      else {
        // Plafond de montée en charge : +40 % au-dessus du volume de départ… SAUF si
        // l'athlète a DÉJÀ tenu davantage. Un coureur de 20 ans revenu à 40 km après une
        // coupure, mais qui tournait à 77 km/semaine quatre mois plus tôt, était plafonné
        // à 56 km — bien en dessous de ce que son propre passé démontre, et sans qu'aucun
        // écran ne le dise. Le RYTHME de progression (+6 %/semaine) ne bouge pas : seul
        // le toit se lève, et le ratio aigu:chronique continue de piloter le présent.
        const ceilFactor = demonstratedKm && baseKm > 0 ? Math.max(1.4, demonstratedKm / baseKm) : 1.4;
        // Un coureur limité à 5 % par semaine ne lit pas +6 % sur sa feuille de route (22/12/2026).
        factor = Math.min(ceilFactor, 1 + Math.max(0, i - semainesRecup) * Math.min(0.06, progressionMax - 1));
        // UNE SEMAINE ALLÉGÉE SUR QUATRE, SUR UNE SEULE HORLOGE : la semaine 4 du bloc ISO, celle
        // où la dose des qualités baisse déjà (`blockWeek === 3`). L'ancien `(i + 1) % 4` partait
        // d'aujourd'hui : la feuille de route reportait l'allègement à dans trois semaines, chaque
        // jour, et la semaine en cours ne l'était jamais — sous un texte « volume −20 % ».
        // Et jamais la veille de l'affûtage (`allegementDuBloc`) : la semaine suivante l'est déjà.
        if ((i > 0 || allegementMerite) && allegementDuBloc(blockWeek + i, wkUntil, objective?.distanceKm) && !semaineBornee) factor *= 0.8;
      }
      // Après une course courue, chaque semaine de la récupération porte sa part du volume
      // (lib/coach/apresCourse) : la feuille de route dit ce que le plan fera.
      const volumeKm = Math.round(Math.min(baseKm * factor
        * (recupVolume ? facteurVolumeApresCourse({ joursDepuis: recupVolume.joursDepuis + 7 * i, joursTotal: recupVolume.joursTotal }) : 1)
        * partCourseB(i),
        plafondArretKm(7 * i), plafondLongArretKm(7 * i), plafondCourseFraicheKm(7 * i)));
      if (i === 0) sansCourseFraicheKm = Math.min(baseKm * factor * partVolumeAppliquee * partCourseB(0), plafondArretKm(0), plafondLongArretKm(0));
      // La sortie longue se déduit de la DISTANCE VISÉE, plus seulement d'un pourcentage
      // du volume. Le plafond de Daniels (25 %) empêche la sortie longue d'écraser la
      // semaine ; il ne dit pas ce qu'il faut courir pour préparer un marathon. Employé
      // seul, il produisait un pic de 12 km de sortie longue pour une course de 42,2 km.
      // Semaine de course : AUCUNE sortie longue — la course est l'effort long (autoPlan n'en
      // pose pas). La feuille de route annonçait « ~6 km », que le coach IA répétait.
      // Ni en affûtage, ni dans une semaine bornée par une reprise ou par le plafond d'un long arrêt.
      const picSemaine = refFacile != null && ph !== "Affûtage" && wkUntil > 0 && !longueBornee && volumeKm < plafondLongArretKm(7 * i)
        ? picSortieLongueCourte(lrPeak!, refFacile, volumeKm) : lrPeak;
      if (i === 0 && picSemaine !== lrPeak) longueAvantAllongement = longRunForWeek({
        weekIndex: 0, weeksToPeak: Math.max(1, W - 3), current: lrCurrent, peak: lrPeak,
        weeklyKm: volumeKm, share: lrShare, taper: false, semainesAvantCourse: wkUntil, reference: Math.max(lrCurrent, longueDuBloc),
      });
      const longRunPrevuSemaine = wkUntil <= 0 ? 0 : longRunForWeek({
        weekIndex: i, weeksToPeak: Math.max(1, W - 3),
        current: lrCurrent, peak: picSemaine,
        weeklyKm: volumeKm, share: lrShare, taper: ph === "Affûtage",
        // L'affûtage part de la plus longue sortie du bloc (ou, s'il commence tout de suite,
        // de ce que l'athlète court déjà) : il descend EN PENTE, il ne tombe pas à 20 %.
        semainesAvantCourse: wkUntil, reference: Math.max(lrCurrent, longueDuBloc),
      });
      // Semaine de récupération ou de reprise après un arrêt : la MÊME borne que le plan de la
      // semaine, 30 % du volume réduit. Sans elle, la feuille de route annonçait 16 km de
      // sortie longue dans une semaine de 32 km — la moitié du volume (relevé le 05/11/2026).
      // ⚠️ Et toute semaine sous le plafond d'un long arrêt (visa du directeur scientifique, 19/11/2026) :
      // ce plafond baissait le volume de la semaine sans toucher à sa sortie longue — 15 km annoncés
      // dans une semaine de 30 km, alors que le plan de la même semaine en prévoyait 9. Seule la sortie
      // longue est bornée ici : `semaineBornee`, qui retire aussi l'allègement d'une semaine sur quatre,
      // n'est pas élargie — le plafond du long arrêt ne doit que BAISSER un volume.
      // Seulement dans une semaine que ce plafond abaisse : sous le plafond, la feuille de route reste
      // celle d'avant (voir `plafondLongArretMord`).
      const borneeParLeLongArretSeul = !longueBornee && volumeKm >= plafondLongArretKm(7 * i);
      const longueSansSaut = longueBornee || borneeParLeLongArretSeul ? Math.min(longRunPrevuSemaine, Math.round(volumeKm * 0.3)) : longRunPrevuSemaine;
      const longRunKm = Math.min(longueSansSaut, plafondSautKm(longueAtteinte));
      if (longueAtteinte > 0) longueAtteinte = Math.max(longueAtteinte, longRunKm);
      if (i === 0) longueAvantSaut = longueSansSaut;
      if (longRunKm < longueSansSaut) routeBorneeSaut = true;
      if (i === 0 && borneeParLeLongArretSeul) longuePrevueAvantBorne = longRunPrevuSemaine;
      if (ph !== "Affûtage") longueDuBloc = Math.max(longueDuBloc, longRunKm);
      // ⚠️ LA FEUILLE DE ROUTE SANS LE PLAFOND DU LONG ARRÊT, tenue en parallèle pour une seule chose : la place
      // des séances de qualité (double relecture du 20/11/2026). Des semaines plafonnées ont une sortie longue plus
      // courte ; l'affûtage, qui descend depuis la plus longue sortie du bloc, héritait d'une sortie longue plus
      // courte elle aussi, et une semaine d'affûtage NON plafonnée gagnait ainsi une séance de qualité (un ultra à
      // 37 km d'affûtage : 2 qualités au lieu de 1). La place ne dépasse jamais celle de cette feuille de route-là.
      const volumeSansPlafond = Math.round(Math.min(baseKm * factor
        * (recupVolume ? facteurVolumeApresCourse({ joursDepuis: recupVolume.joursDepuis + 7 * i, joursTotal: recupVolume.joursTotal }) : 1)
        * partCourseB(i),
        plafondArretKm(7 * i), plafondCourseFraicheKm(7 * i)));
      const longuePrevueSansPlafond = wkUntil <= 0 ? 0 : longRunForWeek({
        weekIndex: i, weeksToPeak: Math.max(1, W - 3), current: lrCurrent, peak: picSemaine,
        weeklyKm: volumeSansPlafond, share: lrShare, taper: ph === "Affûtage",
        semainesAvantCourse: wkUntil, reference: Math.max(lrCurrent, longueDuBlocSansPlafond),
      });
      const longueSansPlafond = longueBornee ? Math.min(longuePrevueSansPlafond, Math.round(volumeSansPlafond * 0.3)) : longuePrevueSansPlafond;
      if (ph !== "Affûtage") longueDuBlocSansPlafond = Math.max(longueDuBlocSansPlafond, longueSansPlafond);
      const placeSansPlafond = Math.floor((volumeSansPlafond - longueSansPlafond) / 11);
      // Semaine en cours : l'état de forme du jour compte. Semaines suivantes : on planifie
      // sur le budget structurel, sinon un ratio aigu:chronique élevé aujourd'hui viderait
      // toute la feuille de route de sa qualité jusqu'au jour J.
      const qBase = i === 0 ? (qBudget || 1) : structuralQBudget;
      // MÊME PLAFOND QUE LE PLAN HEBDOMADAIRE — sinon la feuille de route promet trois
      // qualités que le planificateur, lui, ramène à deux faute de volume : deux
      // documents contradictoires sous les yeux du même athlète.
      // (~11 km par séance de qualité, échauffement et retour au calme compris.)
      // Les kilomètres que la borne du long arrêt retire à la sortie longue ne font pas de place à une
      // séance de qualité de plus : la place se compte sur la sortie longue d'avant cette borne. Sans
      // cela, un marathonien à 36 km par semaine gagnait une seconde séance de qualité dans une semaine
      // plafonnée (rejoué). Le plan de la semaine fait de même : voir `longRunReserveKm`.
      const roomForQuality = Math.max(1, Math.min(placeSansPlafond, Math.floor((volumeKm - (borneeParLeLongArretSeul ? longRunPrevuSemaine : longueSansSaut)) / 11)));
      const byFrequency = availDaysPerWeek <= 3 ? 1 : availDaysPerWeek <= 5 ? 2 : 3;
      const qn = Math.min(
        ph === "Affûtage" ? (wkUntil <= 1 ? 1 : 2) : ph === "Base" ? Math.min(qBase, 2) : qBase,
        roomForQuality, byFrequency,
      );
      // La priorité dépend de la PHASE. Prendre systématiquement le premier du menu
      // donnait « VMA » à chaque semaine — y compris en phase spécifique, où c'est
      // l'ALLURE DE COURSE qui doit primer.
      const priority = ph === "Base" ? ["VMA", "Seuil"]
        : ph === "Spécifique" || ph === "Affûtage"
          ? [...menuTypes].sort((a, b) => Number(/allure|spécifique|spé/i.test(b)) - Number(/allure|spécifique|spé/i.test(a)))
          : menuTypes;
      // APRÈS UNE COURSE COURUE, LA FEUILLE DE ROUTE DIT CE QUE LE PLAN FERA : aucune qualité
      // tant que la reprise ne tombe pas dans la semaine — sinon elle annonçait « la semaine
      // prochaine : VMA » sous un bandeau qui interdit l'intensité —, puis un seul seuil court
      // jusqu'à la fin de la récupération (lib/coach/apresCourse).
      const debutSemaine = decaleJour(todayStr, 7 * i);
      const sansQualite = (recup != null && decaleJour(debutSemaine, 6) < recup.reprise) || (courseFraiche?.part(7 * i) ?? 1) < 1;
      const enReprise = recup != null && !sansQualite && debutSemaine < recup.fin;
      // L'effort maximal interdit : un seuil, chaque semaine, comme le plan (le menu ne garde que le seuil bas).
      // Aucune intensité (covid long) : aucune qualité annoncée, comme le plan.
      // ⚠️ LA REPRISE APRÈS UN ARRÊT, DANS LA FEUILLE DE ROUTE (avis du directeur scientifique, 23/11/2026). Elle ne
      // connaissait que la récupération d'après-course : en pleine reprise, la semaine suivante annonçait de la VMA.
      // Toute semaine qui COMMENCE avant la fin de la règle porte au plus un seuil ; la semaine de la marche de
      // sortie d'un long arrêt, deux séances au plus, sans VMA ni côtes. La fin de la règle se lit au même endroit
      // que pour le plan : la durée de l'arrêt (6 à 28 jours), `finRegleIntensite` au-delà.
      const arretRegle = repriseIntensite ?? marcheSortie;
      const jourDeReprise = (arretRegle?.joursRepris ?? 0) + 7 * i;
      const finRegleArret = !arretRegle ? 0 : arretRegle.arretJours > ARRET_MAX_JOURS ? finRegleIntensite(arretRegle.arretJours) : arretRegle.arretJours;
      const sousRegleArret = arretRegle != null && jourDeReprise < finRegleArret;
      const marcheArret = arretRegle != null && arretRegle.arretJours > ARRET_MAX_JOURS && !sousRegleArret && jourDeReprise < finRegleArret + MARCHE_SORTIE_JOURS;
      const dureInterdite = departSansDure && i < semainesSansDure(courses, todayStr);
      const quality = sansQualite || sansIntensite || dureInterdite ? [] : enReprise || noMaxEffort || sousRegleArret ? ["Seuil"]
        : marcheArret ? priority.filter((t) => !/VMA|Côte/i.test(t)).slice(0, Math.max(1, qn))
        : priority.slice(0, Math.max(1, qn));
      const focus = sansQualite ? `Récupération après ${recup?.nom ?? `${Math.round(courseFraiche?.km ?? 0)} km`} : footings seulement`
        : enReprise ? `Reprise après ${recup.nom} : une séance courte au seuil`
        // Le focus vu par l'admin dit le cadre de santé, pas « VMA & seuil » (20/11/2026).
        : sansIntensite ? "Endurance facile — cadre de santé"
        : noMaxEffort ? "Endurance + un seuil bas au plus — cadre de santé"
        : dureInterdite ? "Endurance facile : pas de séance dure pour l'instant"
        : sousRegleArret ? FOCUS_REPRISE_ARRET
        : marcheArret ? FOCUS_MARCHE_SORTIE
        : ph === "Base" ? "Volume aérobie + pose de vitesse"
        : ph === "Développement" ? "VMA & seuil — montée en charge"
        : ph === "Spécifique" ? `Allure course${allureCourse ? ` (${allureCourse}/km)` : ""} + endurance spécifique`
        : wkUntil <= 1 ? "Fraîcheur — repos, rappels d'allure" : "Volume −, on garde l'intensité (fraîcheur jour J)";
      // Une course B ou C de la semaine se lit dans la feuille de route, comme dans le plan.
      const cs = courseDeLaSemaine(i);
      // Une course C écartée cette semaine est dite écartée, pas annoncée (13/11/2026).
      const ecarteeIci = i === 0 && cs && cEcartee && cs.priorite === "C" && cs.nom === cEcartee.nom;
      out.push({ week: i + 1, phase: ph, volumeKm, quality, longRunKm, focus: cs ? `${focus} · course ${cs.priorite}${ecarteeIci ? " écartée" : ""} : ${cs.nom}` : focus });
    }
    return out;
  })();

  /**
   * AVERTISSEMENTS SUR L'OBJECTIF — destinés à l'ÉCRAN, pas seulement au prompt de l'IA.
   *
   * Défaut réel : l'app détectait parfaitement qu'un chrono visé était hors de portée
   * (« ce chrono demande une VMA ~19,8 km/h, il est à ~17,6 ») et qu'une préparation
   * marathon plafonnerait à 12 km de sortie longue — mais ces deux constats ne
   * partaient QUE dans le contexte du modèle de langage. L'athlète ne les découvrait
   * qu'en ouvrant une conversation avec le coach. Sur son calendrier, rien.
   */
  // ── LA PENTE DE L'ATHLÈTE ──────────────────────────────────────────────────
  // Le coach savait où il en est ; il ne savait pas s'il MONTE. Le verdict sur
  // l'objectif reposait sur +0,4 %/semaine supposés, identiques pour tout le monde.
  // On mesure ici l'efficacité aérobie (vitesse par battement, sorties faciles) par
  // blocs de 4 semaines, et on ne conclut que si la tendance ressort du bruit.
  const coursesForme = ((formeRes.data ?? []) as { date: string; sport?: string | null; distance_km: number | null; duration_seconds: number | null; avg_hr: number | null; gap_min_km?: number | null; elevation_gain_m?: number | null }[])
    .filter((w) => isRun(w.sport));
  // ⚠️ SANS FC MAX, AUCUNE PENTE (12/11/2026) : on ne sait plus trier les sorties faciles, et
  // mêler séances dures et faciles mesurerait l'intensité, pas le progrès (relecture).
  const tendanceForme = fcMaxEst == null ? null : tendanceEfficacite(efficaciteParBloc(coursesForme, fcMaxEst, now));
  const ameliorationPrevue = ameliorationAttendue(weeksToRace, tendanceForme);

  // ── LE TERRAIN DE LA COURSE ─────────────────────────────────────────────────
  // L'objectif ne transportait que le NOM de la course : un coureur préparant un trail
  // à 1 200 m de D+ recevait le même plan qu'un 10 km sur route. On retrouve la course
  // au catalogue par son nom ET sa date — un nom seul est ambigu, il existe plusieurs
  // « Course de Bondues ». ⚠️ Un dénivelé ABSENT (null) n'est pas un dénivelé NUL : on
  // ne prescrit alors rien, et on le dit.
  // La course est relue au début (`lib/coach/courseCatalogue`) : c'est aussi elle qui dit s'il s'agit d'un trail.
  const terrain = objective
    ? exigenceTerrain(dplusCourse, objective.distanceKm, denivelePartSemaine(coursesForme, now))
    : null;

  // ── NUTRITION DU JOUR DE COURSE ─────────────────────────────────────────────
  // La sortie longue avait son plan ; la course n'avait rien, alors que c'est le seul
  // jour où une erreur d'alimentation coûte des mois de préparation.
  // ⚠️ La température du jour J n'est connue QUE si la course tombe dans la fenêtre de
  // prévision : `historical_weather` est vide sur les 17 211 courses du catalogue.
  const meteoCourse = objective?.raceDate
    ? (weather.days ?? []).find((d) => d.date === objective.raceDate)?.tempMax ?? null
    : null;
  const nutriCourse = objective && vma
    ? planNutritionCourse({
        // Le même socle réel que le tableau de bord (sortie longue 42 j, volume démontré) :
        // la durée de course qui dimensionne gels et boisson ne doit pas différer de
        // celle que l'athlète lit sur sa carte de prédictions.
        dureeSec: predictRaceSec(vma, objective.distanceKm, { sortieLongueKm: longestRecentKm || null, volumeHebdoKm: demonstratedKm }),
        distanceKm: objective.distanceKm,
        poidsKg: num(p?.weight_kg),
        tempC: meteoCourse,
      })
    : null;

  // ── LE COACH SE RELIT ───────────────────────────────────────────────────────
  // Il vérifiait SI l'athlète avait couru le jour prévu, jamais CE QU'IL AVAIT FAIT.
  // On compare ici l'allure facile PRESCRITE à celle réellement tenue sur 90 jours,
  // en GAP quand la montre le donne — sans quoi une semaine en côtes passerait pour
  // une baisse de forme.
  // Sur l'allure NON masquée : à la sensation, la relecture recale encore l'allure de CALCUL (`allureCalcul`), jamais
  // écrite (relecteurs K et L, @HeadCoach, 6e tour ; hors sensation, c'est la même allure).
  const cibleFacileSec = (() => {
    const m = String(easyPaceSansMasque ?? "").match(/(\d+)['’:](\d{2})/);
    return m ? Number(m[1]) * 60 + Number(m[2]) : null;
  })();
  // ⚠️ SANS FC MAX, PAS DE RELECTURE (12/11/2026) : impossible de reconnaître les sorties faciles ;
  // les fractionnés et les courses tireraient l'écart vers le rapide et la correction ACCÉLÉRERAIT
  // l'allure facile prescrite (relecture du repli à 190, qui rendait ce cas inatteignable).
  const relecture = cibleFacileSec == null || fcMaxEst == null ? null : relireExecution(
    coursesForme
      .filter((w) => {
        const km = num(w.distance_km), sec = num(w.duration_seconds), fc = num(w.avg_hr);
        const age = now - new Date(String(w.date).slice(0, 10) + "T12:00:00Z").getTime();
        return km != null && km >= 4 && sec != null && sec > 0 && age <= 90 * 86400000
          && estSortieFacile(fc, fcMaxEst);
      })
      .map((w) => ({
        allureSecKm: num(w.gap_min_km) != null ? num(w.gap_min_km)! * 60 : num(w.duration_seconds)! / num(w.distance_km)!,
        cibleSecKm: cibleFacileSec,
      })),
  );
  // La correction ne s'applique QUE si la relecture a conclu. Sinon l'allure d'origine
  // reste : une cible ajustée sur du bruit serait pire que pas d'ajustement du tout.
  const easyPaceRelu = relecture?.correctionSec
    ? corrigerAllure(easyPaceLisible, relecture.correctionSec) ?? easyPaceLisible
    : easyPaceLisible;
  // ⚠️ LA RELECTURE NE REPASSE PAS AU-DESSUS DU SEUIL 1 MESURÉ. Elle recale la cible sur ce
  // que l'athlète court vraiment : un coureur qui fait ses footings à 4'10 la tirait vers
  // 4'20 quand son test de lactate place le seuil aérobie à 4'20 (relevé par le test).
  const corrigerFacile = (base: string | null) => {
    const relue = relecture?.correctionSec ? corrigerAllure(base, relecture.correctionSec) ?? base : base;
    if (!lactate || !relue) return relue;
    const m = relue.match(/(\d+)['’](\d{2})/);
    const sec = m ? Number(m[1]) * 60 + Number(m[2]) : null;
    return sec != null && sec < allureFacileMaxSec(lactate) ? fmtAllure(allureFacileMaxSec(lactate)) : relue;
  };
  const easyPaceCorrige = (() => {
    if (!lactate || !easyPaceRelu) return easyPaceRelu;
    const m = easyPaceRelu.match(/(\d+)['’](\d{2})/);
    const sec = m ? Number(m[1]) * 60 + Number(m[2]) : null;
    return sec != null && sec < allureFacileMaxSec(lactate) ? fmtAllure(allureFacileMaxSec(lactate)) : easyPaceRelu;
  })();
  /** L'allure des CALCULS : celle qu'on affiche, ou, à la sensation, celle qu'on aurait affichée (jamais écrite). */
  const allureCalcul = sensation ? corrigerFacile(easyPaceSansMasque) : easyPaceCorrige;

  const objectiveWarnings: string[] = (() => {
    const out: string[] = [];
    if (!objective) return out;
    // 1. Le chrono visé est-il atteignable au potentiel actuel ?
    // Sous cadre de santé, aucun verdict de chrono : la course se court comme son cadre le dit (« un gros bloc
    // de VMA » à un coureur cardiaque, @HeadCoach, 20/11/2026).
    if (vma && objective.targetSeconds > 0 && !cadre) {
      // La même règle que l'allure des séances (`allureCourse`) : l'encadré et le plan ne peuvent plus se contredire.
      const usual = partVmaTenable(objective.distanceKm);
      const portee = porteeObjectif(objective, vma);
      const pctVma = portee?.part ?? 0;
      if (portee?.horsDePortee) {
        out.push(`⚠️ CHRONO TRÈS AMBITIEUX : ${objective.targetTime} sur ${frNum(objective.distanceKm, 1)} km demande de tenir ${Math.round(pctVma * 100)} % de ta VMA, alors qu'on tient environ ${Math.round(usual * 100)} % sur cette distance. Au potentiel actuel (VMA ~${frNum(vma, 1)}), la projection est plutôt ${predict(objective.distanceKm, usual * 100)}. Objectif à retravailler, ou gros bloc de VMA d'ici là.`);
      }
    }
    // 2. La préparation atteindra-t-elle une sortie longue à la hauteur de la distance ?
    // ⚠️ SANS FEUILLE DE ROUTE, PAS DE VERDICT. `Math.max(0, ...[])` vaut 0 : sans VMA, le
    // macro-plan est vide et l'encadré annonçait une préparation qui « plafonnera à ~0 km ».
    // Ce 0 n'est pas une mesure, c'est l'absence de plan.
    // ⚠️ ET LA PRÉPARATION COMPREND CE QUI EST DÉJÀ COURU. Le macro-plan ne porte que les
    // semaines à venir : à trois semaines de la course, il ne contient plus que l'affûtage
    // (75 %, 55 % de la plus longue, puis la semaine de course à 0), et un athlète qui venait
    // de courir 30 km lisait que sa préparation « plafonnera à ~22 km ».
    // …ni « augmente la fréquence des sorties pour faire monter le volume » : sous cadre, la distance hors de
    // portée se dit, et se discute avec son médecin (@HeadCoach, 20/11/2026).
    if (macroPlan.length) {
      const plannedPeak = Math.max(longestRecentKm, ...macroPlan.map(w => w.longRunKm));
      const besoin = longRunPeakKm(libGoal as RaceGoal, objective.distanceKm);
      const gap = longRunGap(plannedPeak, besoin, objective.distanceKm, routeBorneeSaut);
      // Sous cadre, un FAIT, et seulement si le plan garde la course (pas sous avis médical, qui la retire, ni en
      // marche-course, qui n'en pose pas).
      if (gap && !(cadre && (cadre.niveau === "sansSeance" || cadre.marcheCourse))) out.push(cadre
        ? `⚠️ DISTANCE : sous son cadre de santé, sa préparation ne l'amènera qu'à une sortie longue de ~${Math.round(plannedPeak)} km${besoin != null ? `, quand une course de ${frNum(objective.distanceKm, 1)} km en demande ~${Math.round(besoin)}` : ` pour une course de ${frNum(objective.distanceKm, 1)} km`}.`
        : gap);
    }
    // 3. L'ÂGE autorise-t-il cette distance ? Un athlète de 18 ans qui vise un marathon
    // ne pourra pas s'inscrire à une épreuve officielle en France (limite Junior : 25 km).
    // On ne le bloque pas — c'est son objectif, son plan est construit — mais le lui
    // taire serait le laisser préparer une course à laquelle il n'a pas accès.
    // Voir lib/coach/ageDistance : la règle vient du règlement fédéral, pas d'une opinion.
    // TOUS les avertissements, pas seulement le plus grave : à 16 ans, un objectif
    // marathon se heurte à la règle fédérale ET à l'avis médical de l'IMMDA. Ce ne
    // sont pas deux formulations du même argument, ce sont deux faits différents.
    for (const a of avertissementsAge({
      age: num(p?.age), distanceKm: objective.distanceKm, lang: langAthlete,
      // Le D+ de l'épreuve n'est pas connu ; en trail, la limite fédérale s'exprime en
      // km effort, donc l'avertissement est PRUDENT (il sous-estime plutôt que d'inventer).
      trail: libGoal === "trail" || libGoal === "ultra",
    })) {
      // Le règlement fédéral encadre l'INSCRIPTION aux épreuves : un défi couru seul n'en
      // a pas. L'avis médical, lui, vaut quelle que soit la façon de courir la distance.
      if (a.niveau === "reglement" && !estOfficielle(objective)) continue;
      out.push(`${a.texte} [source : ${a.sources.join(" ; ")}]`);
    }
    return out;
  })();

  // ── VOLUME DE LA SEMAINE & PHASE DU CYCLE ───────────────────────────────────
  // Sans ça, tout le monde recevait « 1h à 1h30 » de sortie longue, qu'il coure
  // 25 ou 100 km par semaine. Le macro-plan calculait déjà ces chiffres : on les branche.
  // Semaine allégée toutes les 4 semaines : sans objectif de course, on s'ancre sur le
  // numéro de semaine ISO (stable d'un jour à l'autre, contrairement à un compteur maison).
  const taper = weeksToRace != null && weeksToRace >= 0 && weeksToRace <= semainesAffutage(objective?.distanceKm) - 1;
  // La même horloge que la feuille de route et la dose des qualités (semaine 4 du bloc), et
  // jamais par-dessus une récupération ou une reprise, déjà réduites.
  const deload = !taper && semaineAllegeeDuBloc && !recup && !repriseArret;
  const baseKm = targetFrom(15);
  // VOLUME CIBLE déclaré à l'inscription (migration 035, voir lib/coach/volumeCible) : le
  // plan cesse de MONTER au-delà, sans jamais couper sous ce qui est déjà couru.
  // ⚠️ APRÈS UNE COURSE COURUE, LE VOLUME REPART DE LA MOITIÉ (lib/coach/apresCourse) : sans
  // cette réduction, la récupération ne retirait que l'intensité, et le plan conseillait
  // de doubler les footings pour loger 70 km à J+5 d'un marathon. Le macro-plan porte déjà
  // la réduction semaine par semaine ; sans macro-plan, on l'applique ici.
  /** Le volume de la semaine AVANT le volume cible déclaré par le coureur : c'est lui que les plafonds bornent. */
  if (!macroPlan.length) sansCourseFraicheKm = Math.min(baseKm * (taper ? 0.65 : deload ? 0.8 : 1) * partVolumeAppliquee * partCourseB(0), plafondArretKm(0), plafondLongArretKm(0));
  const volumeAvantCibleDeclaree = macroPlan.length ? macroPlan[0].volumeKm : Math.round(Math.min(sansCourseFraicheKm, plafondCourseFraicheKm()));
  const targetKm = volumeAvecCible(volumeAvantCibleDeclaree,
    volumeCible((p as Record<string, unknown> | null)?.target_weekly_km),
    habitudeKm);
  const longRunPrevuFeuille = macroPlan.length ? longueAvantSaut ?? macroPlan[0].longRunKm : taper ? Math.round(targetKm * 0.20) : longuePourTenir(targetKm);
  // L'allongement d'un objectif court (`sortieLongueCourte`) se borne aux 35 % de la semaine que le plan vise
  // vraiment : un volume cible déclaré ou des jours bloqués la font plus petite que la feuille de route.
  const allongee = longueAvantAllongement != null && longRunPrevuFeuille > longueAvantAllongement;
  const longRunPrevu = allongee
    ? Math.max(longueAvantAllongement!, Math.min(longRunPrevuFeuille, Math.floor(Math.round(targetKm * Math.min(1, partBloquee)) * PART_LONGUE_COURTE)))
    : longRunPrevuFeuille;
  // Pendant la récupération, la sortie longue du macro-plan (28 km si l'objectif suivant est
  // un marathon) ne dépasse pas 30 % du volume réduit.
  // Pendant TOUTE reprise après un arrêt, y compris de plus de 28 jours (17/11/2026) : sans cela, le
  // plan posait une sortie longue de 22 km dans une semaine visée à 20 km, après 34 jours sans courir.
  // Et quand le plafond de volume d'un long arrêt ABAISSE la semaine (jusqu'à douze semaines) : la
  // sortie longue d'un objectif ne dépasse pas 30 % de cette semaine plafonnée.
  // ⚠️ SEULEMENT S'IL MORD (tirage de contrôle du 20/11/2026). Un coureur dont la semaine reste SOUS
  // le plafond n'est pas touché par lui : il garde le plan qu'il avait. Bornée dès que le plafond
  // existait, sa sortie longue passait de 16 à 10 km dans une semaine de 32 km que rien n'avait
  // réduite, et le volume ainsi libéré lui ajoutait une séance dure (3 coureurs sur 700).
  // ⚠️ LU SUR LE VOLUME D'AVANT LE VOLUME CIBLE DÉCLARÉ, là où la feuille de route applique la même borne
  // (visa du directeur scientifique, 20/11/2026). Lu sur la cible finale, il valait faux chez un coureur
  // dont le volume cible déclaré tenait la semaine sous le plafond, alors que la feuille de route avait
  // déjà raccourci sa sortie longue : aucune réserve, et la place d'une séance dure de plus.
  const plafondLongArretMord = volumeAvantCibleDeclaree >= plafondLongArretKm();
  const longuePlanSansSaut = recup || repriseIntensite || plafondLongArretMord ? Math.min(longRunPrevu, Math.round(targetKm * 0.3)) : longRunPrevu;
  // La borne de `sautSortie` vient EN DERNIER : la fatigue ou la douleur raccourcit la sortie longue prévue, puis la borne
  // s'applique à ce qui reste. Dans l'autre sens les deux coupes s'ajoutaient (22 km ramenés à 15, puis à 9 pour une gêne
  // à 2/10, et la semaine de 62 à 44 km, relecture du 22/12/2026).
  const plafondSaut = plafondSautKm(longueRecenteKm);
  const longRunPlanned = Math.min(longuePlanSansSaut, plafondSaut);
  // ⚠️ CE QUE CETTE BORNE RETIRE À LA SORTIE LONGUE N'EST PAS RENDU AUX SÉANCES DURES. Le plan compte ses
  // séances de qualité sur le volume qui reste une fois la sortie longue posée (`maxByVolume`,
  // autoPlan) : quand le plafond mord de peu (32 km ramenés à 31) et raccourcit beaucoup la sortie
  // longue (16 km ramenés à 9), il restait plus de volume qu'avant, donc la place d'une séance dure
  // de plus. Ces kilomètres restent réservés tant que la borne ne vient QUE du plafond du long arrêt
  // (la règle d'intensité, elle, borne déjà les séances dures) : ce plafond ne doit jamais en ajouter.
  // ⚠️ Mesurés depuis la sortie longue d'AVANT la borne : avec un objectif, la feuille de route a déjà
  // borné la sienne (`longRunPrevu` en vient), et la différence vaudrait toujours zéro.
  // Ce que retire la borne de `sautSortie` se réserve de même : une sortie longue plus courte n'ajoute pas de séance dure.
  const longRunReserveKm = !recup && !repriseIntensite && plafondLongArretMord ? Math.max(0, (longuePrevueAvantBorne ?? longRunPrevu) - longRunPlanned) : longuePlanSansSaut - longRunPlanned;
  /** Le volume que le plan vise : les sorties sans place (jours bloqués) partent avec leurs kilomètres. */
  const targetKmDuPlan = partBloquee < 1 ? Math.round(targetKm * partBloquee) : targetKm;

  /**
   * LA SORTIE LONGUE RÉPOND AU VERDICT DE FRAÎCHEUR, comme la qualité.
   *
   * Le feu rouge ne retirait jusqu'ici que le bloc d'allure À L'INTÉRIEUR de la sortie
   * longue (autoPlan `canSpice`) : sa DISTANCE, elle, ne bougeait pas. Tant qu'elle
   * valait 25 % du volume, l'oubli restait inoffensif — 9 km. Depuis qu'elle se déduit
   * de la distance visée, il ne l'est plus : le plan proposait 26 km le dimanche à un
   * athlète en ratio aigu:chronique 2,4 et TSB −44, deux jours après une sortie de
   * 26 km, soit 72 % du volume de la semaine dans une seule séance.
   *
   * Les signaux qui déclenchent le rouge (ratio de charge, TSB, douleur) sont
   * PERSISTANTS : ils ne se dissiperont pas d'ici au week-end, la coupe est donc
   * justifiée même pour une séance placée dans 3 jours. L'orange, plus souvent dû à une
   * mauvaise nuit, n'entraîne qu'une réduction légère.
   */
  // La récupération d'après-course a DÉJÀ borné la sortie longue (30 % du volume réduit) :
  // compter son motif ici la raccourcissait une seconde fois.
  // ⚠️ SEULS LES MOTIFS DE FATIGUE RACCOURCISSENT LA SORTIE LONGUE (avis du directeur scientifique, 21/12/2026) : la part
  // d'intensité et le décrochage d'une série retirent déjà une séance de qualité. Raccourcir la sortie FACILE pour un
  // excès de vitesse faisait encore monter la part d'intensité, et le plan l'expliquait par des « signaux de fatigue ».
  // ⚠️ PAS DEUX FOIS LA MÊME PRUDENCE (26/12/2026) : un départ déclaré est déjà réduit à 80 %. Raccourcir en plus la sortie longue
  // parce que l'historique est court (le ratio de charge s'y lit mal pour la même raison) rétrécissait aussi les footings, bornés
  // par elle : 32 km visés, 25 posés, et la semaine suivante repartait de 25. Santé, première année de course, ou cinq sorties et plus (la longue n'y porte pas la semaine) : la coupe reste.
  const departSuffisant = departNonObserve && !departPrudent && runYears != null && runYears >= 1 && partLongueSelonSorties(availDaysPerWeek) > 0.25;
  const coupes = coupeSortieLongue(qb.naturesAllegement).filter((n) => !(departSuffisant && (n === "historique" || n === "regularite" || n === "charge")));
  const motifsAllegement = coupes.filter((n) => n !== "course").length;
  const longRunEase = readyLevel === "rouge" ? 0.6 : readyLevel === "orange" ? 0.8 : motifsAllegement ? 0.85 : 1;
  // ⚠️ LE SOMMEIL ET LA VFC D'AUJOURD'HUI NE RACCOURCISSENT PAS UNE SORTIE LONGUE DANS SIX JOURS
  // (21/12/2026) : ils auront changé d'ici là, et le plan se refait chaque jour. La même coupe est donc
  // aussi calculée SANS eux ; le plan prend celle-ci quand la sortie longue tombe après J+2.
  // Charge, douleur, ressenti et décrochage, qui durent, comptent dans les deux.
  const signauxRecup = new Set<I18nText>(motifsRecup);
  const rougesDurables = redFlags.filter((f) => !signauxRecup.has(f)), orangesDurables = orangeFlags.filter((f) => !signauxRecup.has(f));
  const coupesDurables = coupes.filter((n) => n !== "course" && n !== "vfc" && n !== "sommeil");
  const allegementsDurables = coupesDurables.length;
  const longRunEaseLoin = doubleSignal ? 0.75 : rougesDurables.length ? 0.6 : orangesDurables.length >= 2 ? 0.8 : allegementsDurables ? 0.85 : 1;
  // Une durée maximale donnée par le kinésithérapeute plafonne la sortie longue (et donc les
  // footings, bornés à 85 % d'elle) : la distance que tient cette durée à l'allure facile.
  const kmConsigne = consignes?.dureeMaxMin != null ? kmPourDuree(consignes.dureeMaxMin, allureCalcul) : null;
  const longueAvantSautKm = Math.max(4, Math.round(longuePlanSansSaut * longRunEase));
  const longRunKmBrut = Math.min(longueAvantSautKm, plafondSaut);
  const loinAvantSautKm = Math.max(4, Math.round(longuePlanSansSaut * longRunEaseLoin));
  const loinBrut = Math.min(loinAvantSautKm, plafondSaut);
  // Jamais plus longue que la semaine visée : deux jours libres sur sept donnaient 17 km de sortie longue pour 8 km visés.
  const autresBornes = Math.min(kmConsigne ?? Infinity, partBloquee < 1 ? Math.max(4, targetKmDuPlan) : Infinity);
  const longRunKmBorne = Math.min(longRunKmBrut, autresBornes);
  // ⚠️ PENDANT UNE REPRISE, UNE « SORTIE LONGUE » PLUS COURTE QUE LA SORTIE HABITUELLE N'EN EST
  // PAS UNE (16/11/2026) : le plafond de 30 % du volume réduit annonçait une « sortie longue »
  // de 4 km à une coureuse qui court 9 km par sortie. Le plan ne la pose pas (0 km : il ne
  // nomme « sortie longue » qu'à partir de 4 km) et ses kilomètres restent des footings.
  // La sortie habituelle = la médiane des sorties des huit semaines d'AVANT l'arrêt (les footings
  // courts de la reprise tireraient la médiane vers le bas, et la « sortie longue » reviendrait
  // en cours de reprise) ; inconnue, on ne tranche pas.
  // ⚠️ Sur la RÉUNION de l'historique long et des séances récentes, là où l'arrêt lui-même se lit
  // (`sortiesPourArret`) : `runs` ne porte que les 60 dernières séances, tous sports confondus, et
  // l'historique long s'arrête à 190 jours.
  // ⚠️ SEULEMENT PENDANT LA RÈGLE D'INTENSITÉ, pas pendant tout le plafond d'un long arrêt (double
  // relecture du 19/11/2026) : une sortie longue retirée libère son volume, que le plan offre à une
  // séance dure (`maxByVolume`, autoPlan). Tant que l'intensité est bornée, rien n'en sort ; une
  // fois cette borne passée, retirer la sortie longue ajoutait une séance dure (95 plans sur 2 800
  // tirés au hasard).
  const habituelleKm = repriseIntensite ? sortieHabituelleKm(distancesAvantArret(sortiesPourArret(histRuns, runsDuPlan), repriseIntensite, jourArret)) : null;
  // ⚠️ AU PLANCHER DE DEUX FOOTINGS, LA SEMAINE NE PORTE QUE DES FOOTINGS (avis du directeur scientifique,
  // 23/11/2026). Le motif promet « deux footings courts » ou « un volume déjà petit, non réduit », et le plan
  // posait quand même la séance au seuil que la seconde moitié de la reprise permet (`maxByVolume` vaut
  // toujours au moins 1, autoPlan) : une coureuse à 20 km par semaine, au 12ᵉ jour de reprise après 20 jours
  // d'arrêt, recevait UN seuil et un renforcement pour toute semaine ; à 14 km par semaine, un seuil et une
  // « sortie longue » de 4 km (17 semaines sur 2 000 tirées au hasard). Ni séance dure ni sortie longue :
  // les kilomètres restent des footings égaux. Choix de Pacevo. La règle plus large (toute semaine de reprise
  // trop petite pour porter le seuil ET un footing, même hors plancher) est une suite, dans une PR à part.
  // Le plafond d'un long arrêt replié sur ses 12 km (`longArretAuPlancher`) compte de même ; hors de la règle
  // d'intensité (`repriseIntensite` nul), seul le volume est plafonné.
  const semaineAuPlancher = pauseAuPlancher() != null || longArretAuPlancher;
  // ⚠️ ET HORS DE LA RÈGLE D'INTENSITÉ quand le plafond est celui d'un petit volume (12 km ou moins, `plafondPetitKm`) :
  // une « sortie longue » de 4 km y restait seule dans la semaine, sous un motif « footings seulement » (relecture
  // du 23/11/2026). Ses kilomètres restent des footings ; la séance dure, elle, se décide sur ce que la semaine tient.
  // (Pas sous consignes du kinésithérapeute : la règle des petites semaines n'y vaut pas, et retirer la sortie
  // longue y laissait le seuil seul dans la semaine.)
  const longueRetiree = premiereSortieApresAbsence || (repriseIntensite != null ? (semaineAuPlancher || !sortieLongueTient(longRunKmBorne, habituelleKm)) : longArretAuPlancher && !consignes);
  const longRunKm = longueRetiree ? 0 : longRunKmBorne;
  // ⚠️ RETIRÉE À CAUSE DE LA BORNE DE `sautSortie` SEULE, ses kilomètres sont perdus eux aussi : ils passaient dans des footings
  // de 12 km, chez un coureur dont la plus longue sortie récente en faisait 6 (double relecture du 22/12/2026).
  const effaceeParSaut = longueRetiree && !premiereSortieApresAbsence && !semaineAuPlancher && repriseIntensite != null
    && sortieLongueTient(Math.min(loinAvantSautKm, autresBornes), habituelleKm) && !sortieLongueTient(Math.min(loinBrut, autresBornes), habituelleKm);
  // ⚠️ LU SANS LE SOMMEIL NI LA VFC DU JOUR, où que tombe la sortie longue : lu sur la coupe du jour, une mauvaise nuit
  // réduisait ce retrait et rendait la différence aux footings (jusqu'à 5 km de plus, relectures du 22/12/2026).
  const retireParSautKm = (effaceeParSaut || !longueRetiree) && loinBrut <= autresBornes ? loinAvantSautKm - loinBrut : 0;
  // ⚠️ PENDANT LA REPRISE D'UN ARRÊT DE PLUS DE 28 JOURS, UNE SEMAINE SANS SORTIE LONGUE NE PORTE QUE DES
  // FOOTINGS (double relecture, tirages et visas du directeur scientifique du 20/11/2026). La sortie longue
  // retirée libère son jour, et le plan y posait la séance au seuil que la règle d'intensité permet à partir
  // du 14ᵉ jour : une séance dure là où il n'y en avait pas (26 plans sur 1 500 ciblés), et, pour un coureur
  // à 15-30 km par semaine, des semaines réduites à UNE sortie, au seuil. Une semaine trop petite pour porter
  // une vraie sortie longue ne porte pas non plus de séance dure : elle revient avec la sortie longue (quand
  // celle-ci tient, ou à la fin des quatre semaines de la règle d'intensité).
  // ⚠️ LA CONDITION EST CELLE QUE LA RAISON NOMME, pas « le plafond abaisse la semaine » : le coureur qui
  // reprend prudemment reste juste SOUS son plafond (12 km visés pour 13 km de plafond) et recevait encore
  // un seuil pour unique sortie, là où son jumeau qui force recevait deux footings (visa RENVOYÉ, 20/11/2026).
  // Elle vaut donc à tous les paliers et sans plafond (petit volume), et pendant une pause courte survenue
  // depuis. C'est un choix de Pacevo ; les sources secondaires prêtent à Daniels « allure facile seulement »
  // pendant les paliers réduits. Cette règle ne peut que RETIRER une séance dure.
  // ⚠️ ET TOUTE SEMAINE DE REPRISE TROP PETITE POUR PORTER LA SÉANCE DURE **ET** UN FOOTING (avis du directeur
  // scientifique, 23/11/2026). Le plan pose toujours au moins une séance de qualité quand le budget le permet
  // (`maxByVolume`, autoPlan) : à 24 km par semaine en trois sorties, au 8ᵉ jour de reprise après 14 jours d'arrêt
  // (12 km visés à 50 %), la semaine se réduisait à UN seuil et un renforcement ; après la règle d'intensité, une
  // semaine plafonnée à 12 km portait un seuil et une « sortie longue » de 4 km, sans footing. Le critère compte
  // comme le plan (`lib/coach/coutSeance`) : le volume hors sortie longue doit tenir une séance de qualité plus le
  // plus petit footing du coureur. Il vaut pendant la règle d'intensité, pendant la marche de sortie et tant que la
  // reprise de volume d'un long arrêt dure ; la sortie longue, si elle tient, reste (c'est une sortie facile).
  // Hors champ : les consignes du kinésithérapeute (leur fenêtre de séances décide déjà). Le débutant en marche-course
  // n'a aucune séance dure à retirer, et sa semaine est déjà au plancher.
  const enRepriseArret = repriseIntensite != null || marcheSortie != null || repriseVolumeLongue != null;
  // Et quand la semaine tient UNE séance et un footing mais pas deux (marche de sortie, reprise de volume), le budget
  // est borné à ce qu'elle tient : jamais de séance dure sans footing à côté pendant une reprise.
  // ⚠️ APRÈS UNE LONGUE DOULEUR, OU UN ARRÊT DONT LA REPRISE EST FINIE, AUSSI (22/12/2026) : à 4 sorties, 19 km visés donnaient une VMA et une sortie longue de 5 km,
  // deux sorties sur quatre, 14 km : le volume ne remontait plus (15 km sur 40, deux mois après la douleur). La distance
  // revient avant la vitesse (George 2024) : jusqu'au volume d'avant, une séance dure n'est posée que si TOUTES les autres
  // sorties gardent leur place (`qualitesSansPerdreDeSortie`).
  const petitRetour = !enRepriseArret && !enAffutage && retourVersKm > 0 && targetKmDuPlan < Math.round(retourVersKm);
  /** Le dénivelé ne monte pas : santé fragile, genou (il descend autant qu'il monte), ou volume pas encore revenu après une douleur (@HeadCoach, 01/01/2027). */
  const tientDplus = santeDurable || antecedents.includes("genou") || petitRetour;
  const semaineChiffree = {
    targetKm: targetKmDuPlan, longRunKm, reserveKm: longRunReserveKm, easyPace: allureCalcul, warmMin: warmCool.warm, coolMin: warmCool.cool };
  const qualitesTenables = consignes ? Infinity : enRepriseArret ? qualitesTenablesAvecFooting(semaineChiffree)
    : petitRetour ? qualitesSansPerdreDeSortie({ ...semaineChiffree, sorties: Math.min(availDaysPerWeek, joursDuPlan.length) }) : Infinity;
  const semaineTropPetite = qualitesTenables < 1;
  // LES LIGNES DROITES D'UNE SEMAINE TROP PETITE (avis du directeur scientifique, 26/11/2026) : la règle d'intensité
  // finie (marche de sortie, ou reprise de volume d'un long arrêt encore en cours), une semaine « footings seulement »
  // parce qu'elle est trop petite garde UN footing à lignes droites. Jamais pendant la règle d'intensité (ni donc au
  // plancher d'une reprise de 6 à 28 jours), jamais sous consignes du kinésithérapeute (la règle des petites semaines
  // n'y joue pas : `qualitesTenables` y vaut l'infini) ; les autres gardes (douleur, effort maximal interdit, affûtage,
  // semaine de course) restent dans `varianteFooting`.
  const lignesPermises = semaineTropPetite && repriseIntensite == null;
  // AUCUN FOOTING PLUS LONG QUE LA SORTIE HABITUELLE D'AVANT L'ARRÊT, pendant toute reprise (même avis) : plafonné à son
  // propre volume, un coureur rapide qui courait 3 à 4 km par sortie recevait UN footing de 8 à 11 km. La sortie
  // habituelle se lit par la même fonction que pendant la règle d'intensité, sur l'arrêt en cours ; jamais sous 3 km ;
  // inconnue (sorties sans distance), aucune borne. La sortie longue n'est pas touchée. Arrondie au demi-kilomètre
  // INFÉRIEUR : le plan arrondit ses footings au demi-kilomètre, et 3,3 km y devenaient 3,5 km, au-dessus de la borne.
  const arretEnCours = repriseIntensite ?? marcheSortie ?? repriseVolumeLongue;
  const habituelleRepriseKm = enRepriseArret && !consignes && arretEnCours
    ? sortieHabituelleKm(distancesAvantArret(sortiesPourArret(histRuns, runsDuPlan), arretEnCours, jourArret)) : null;
  // UN JOUR SANS COURSE ENTRE DEUX SORTIES (avis du directeur scientifique, 26/11/2026) : pendant la règle d'intensité
  // d'un arrêt de PLUS de 28 jours. Le plan gardait les premiers créneaux de la semaine : quatre jours de course d'affilée
  // au 9ᵉ jour d'une reprise après 150 jours d'arrêt. Le souffle revient plus vite que la tolérance des os et des tendons à
  // la charge. Une sortie courue HIER compte pour le jour 0 : sans elle, le plan glissant se contredirait d'un jour à l'autre.
  const veille = (() => { const d = new Date(`${todayStr}T12:00:00Z`); d.setUTCDate(d.getUTCDate() - 1); return d.toISOString().slice(0, 10); })();
  // La sortie déjà courue AUJOURD'HUI compte aussi (visa @HeadCoach, 27/11/2026) : couru hier et ce matin, le plan
  // affichait « Repos » au jour 0 et posait une sortie demain, trois jours de course d'affilée.
  const couruHier = joursArret.some((j) => String(j).slice(0, 10) === veille);
  // LA SORTIE LONGUE D'HIER (23/12/2026) : le plan rebâti ce matin ne la voyait plus, et posait une séance dure au lendemain
  // chaque semaine chez un coureur qui court le lundi. Un kilomètre de plus que les autres sorties de ces sept jours, ou la sortie
  // longue que le plan avait posée hier et qui a été courue (23/12/2026) : à petit volume, elle est plus courte que la séance dure.
  const kmLe = (d: string) => Math.max(0, ...coursesLues.filter((w) => jourDe(w) === d).map((w) => w.distance_km ?? 0));
  const longuePoseeHier = coachSessions.some((c) => String(c.date).slice(0, 10) === veille && /^sortie longue$/i.test(String(c.sessionType ?? "")));
  const longueHier = kmLe(veille) >= 1 + Math.max(1, ...[2, 3, 4, 5, 6, 7].map((n) => kmLe(decaleJour(todayStr, -n)))) || (longuePoseeHier && kmLe(veille) > 0);
  const reponseLongue = lireLongueAvancee(((lignesLongue ?? []) as { data?: unknown }[])[0]?.data);
  const longueAvancee = joursDepuisLongueAvancee(reponseLongue, todayStr, kmLe);
  // LES KILOMÈTRES DÉJÀ COURUS DEPUIS LUNDI, aujourd'hui exclu (23/12/2026) : le plan rebâti en milieu de semaine les oubliait.
  const lundiCivil = decaleJour(todayStr, -((new Date(`${todayStr}T12:00:00Z`).getUTCDay() + 6) % 7));
  const cetteSemaine = coursesLues.filter((w) => jourDe(w) >= lundiCivil && jourDe(w) < todayStr);
  const depuisLundi = { sorties: new Set(cetteSemaine.map(jourDe)).size, km: Math.round(cetteSemaine.reduce((t, w) => t + (w.distance_km ?? 0), 0) * 10) / 10 };
  const couruAujourdhui = joursArret.some((j) => String(j).slice(0, 10) === todayStr);
  const espacer = repriseIntensite != null && repriseIntensite.arretJours > ARRET_MAX_JOURS
    ? { hier: couruHier, aujourdhui: couruAujourdhui } : null;
  // LES FOOTINGS D'UNE REPRISE S'ÉTALENT SUR LA SEMAINE (26/11/2026) : pendant une reprise de 6 à 28 jours, le plan
  // posait ses trois footings jeudi, vendredi et samedi, puis trois jours vides, parce qu'il prenait les jours libres dans
  // l'ordre et coupait la fin de la liste. Pour toute reprise que la garde `espacer` ne couvre pas, le plan choisit des
  // jours non consécutifs quand la semaine en laisse (préférence, pas interdiction : aucune sortie retirée). La sortie
  // d'HIER compte pour le jour 0, sinon le plan glissant reposerait une sortie chaque matin ; celle d'aujourd'hui aussi.
  const sortiesPosees = consignes?.seancesMaxSemaine != null ? Math.min(sortiesDuPlan, consignes.seancesMaxSemaine) : sortiesDuPlan;
  // Les jours se fixent sur le nombre de sorties RÉGLÉ : réduit par une absence, il ne retrouvait plus ceux du retour.
  const sortiesReglees = Math.min(availDaysPerWeek, consignes?.seancesMaxSemaine ?? 7);
  const bloquesEtRecents = datesBloquees(lignesBloquees as { data?: unknown }[] | null).concat(absences.flatMap(joursDeLAbsence));
  const etaler = enRepriseArret && !espacer ? { hier: couruHier, aujourdhui: couruAujourdhui } : null;
  const footingMaxKm = habituelleRepriseKm != null ? Math.max(3, Math.floor(habituelleRepriseKm * 2) / 2) : null;
  const footingHabituelKm = footingHabituel(courses, todayStr);
  const footingPlancherKm = enRepriseArret || recup || consignes || retourVersKm >= VOLUME_SANS_DURE_KM ? null
    : plancherFootingPetitVolume({ habitudeKm: robustWeekly?.km ?? null, courses, aujourdhui: todayStr, ordinaireKm: footingMinKm(allureCalcul ?? allureVecue), sortiesVoulues: Number(p?.days_per_week) || null });
  const sansLongueNiDure = repriseIntensite != null && (repriseVolumeLongue != null || semaineAuPlancher || effaceeParSaut) && longueRetiree;
  const footingsSeuls = sansLongueNiDure || semaineTropPetite;
  /** La raison que le motif donne : la sortie longue non posée (ou le plancher, dont le texte suffit) là où cette
   *  règle s'appliquait déjà ; sinon la semaine trop petite. */
  const raisonFootings = sansLongueNiDure ? "footings" as const : "petite" as const;
  // LE MOTIF DIT LA MÊME CHOSE QUE LE PLAN : « une seule séance de qualité par semaine au plus » au-dessus d'une
  // semaine sans séance dure se contredisait. Avant la première séance permise (« aucune séance dure pendant… »),
  // le motif d'origine est déjà juste. Le motif garde sa forme (pause courte ou long arrêt) et son pourcentage ;
  // seule sa fin change.
  const arretMotifDuPlan = arretMotif && footingsSeuls && qualiteReprise?.max === 1
    ? repriseArret && !longArretPlusBas
      ? tr((l) => MOTIF_T[l].repriseArret(nRaw(joursSansCourir(repriseArret), l), habitudeArretInconnue || pauseAuPlancher() ? null : nRaw(Math.round(repriseArret.part * 100), l), false, raisonFootings, arretLong(repriseArret), pauseAuPlancher()))
      : repriseVolumeLongue
        ? tr((l) => MOTIF_T[l].repriseLongArret(nRaw(repriseVolumeLongue.arretJours, l), false, raisonFootings, partLongArretDite(l), volumeAvantInconnu, palierRemonte, null, plancherLongArretDit(l)))
        : arretMotif
    // LA RÈGLE D'INTENSITÉ FINIE, la reprise de volume court encore, et la semaine est trop petite : le motif du
    // plafond dit aussi « footings seulement ». Pendant la marche de sortie, c'est son motif à elle qui le dit.
    : arretMotif && footingsSeuls && !repriseIntensite && !marcheSortie && repriseVolumeLongue
      ? tr((l) => MOTIF_T[l].repriseLongArret(nRaw(repriseVolumeLongue.arretJours, l), false, raisonFootings, partLongArretDite(l), false, palierRemonte, null, plancherLongArretDit(l)))
      : arretMotif;
  const marcheMotifDuPlan = marcheMotif && marcheSortie && footingsSeuls
    ? tr((l) => MOTIF_T[l].sortieReprise(nRaw(marcheSortie.arretJours, l), true)) : marcheMotif;
  // ⚠️ UNE SEMAINE DE FOOTINGS SEULEMENT NE RESTE JAMAIS SANS MOTIF (relecture du 23/11/2026). La règle d'intensité
  // et la marche de sortie finies, la reprise de volume court encore par les dates ; si le volume d'avant l'arrêt
  // est INCONNU, il n'y a ni plafond ni motif de plafond, et la semaine perdait sa séance sans un mot.
  const motifFootingsAjoute = footingsSeuls && !arretMotif && !arretExplique && !marcheMotif && repriseVolumeLongue
    ? tr((l) => MOTIF_T[l].repriseLongArret(nRaw(repriseVolumeLongue.arretJours, l), false, "petite", null, volumeAvantInconnu, false, null, null)) : null;
  const motifPetitRetour = footingsSeuls && petitRetour && qBudget > 0 ? tr((l) => MOTIF_T[l].petitRetour) : null;
  const motifsInfo = [
    ...infoFlags.map((f) => (f === arretMotif && arretMotifDuPlan ? arretMotifDuPlan : f === marcheMotif && marcheMotifDuPlan ? marcheMotifDuPlan : f)),
    ...(motifFootingsAjoute ? [motifFootingsAjoute] : []),
    ...(motifPetitRetour ? [motifPetitRetour] : []),
    // ⚠️ SEULEMENT SI LE VOLUME BAISSE (relecture, 26/12/2026) : vingt-cinq jours après un marathon, « ton volume est réduit » s'affichait sur le même plan que sans lui.
    ...(courseFraiche && !marcheCourse && !aptitudeAttente && courseFraiche.part(0) < 1 ? [tr((l) => COURSE_LONGUE_T[l](nRaw(Math.round(courseFraiche.km), l)))] : []),
  ];
  const readinessBlockArret = arretMotif && arretMotifDuPlan && arretMotifDuPlan !== arretMotif
    ? readinessBlock.split(arretMotif.fr).join(arretMotifDuPlan.fr) : readinessBlock;
  const readinessBlockMarche = marcheMotif && marcheMotifDuPlan && marcheMotifDuPlan !== marcheMotif
    ? readinessBlockArret.split(marcheMotif.fr).join(marcheMotifDuPlan.fr) : readinessBlockArret;
  const readinessBlockDuPlan = !motifFootingsAjoute ? readinessBlockMarche
    : readinessBlockMarche.includes("\n  • À savoir : ") ? `${readinessBlockMarche} ; ${motifFootingsAjoute.fr}` : `${readinessBlockMarche}\n  • À savoir : ${motifFootingsAjoute.fr}`;
  /** Le budget de qualité que le plan applique : celui de l'arbitrage, sauf dans une semaine de footings seulement. */
  const qBudgetDuPlan = footingsSeuls ? 0 : Math.min(qBudget, qualitesTenables);
  /** Les séances que le plan reçoit : celles de l'arbitrage, bornées au budget du plan. */
  const chosenDuPlan = footingsSeuls ? [] : chosen.slice(0, qBudgetDuPlan);
  // LA SEMAINE EN COURS DE LA FEUILLE DE ROUTE DIT CE QUE LE PLAN FAIT (avis du directeur scientifique, 23/11/2026) :
  // elle annonçait encore une séance de qualité et une sortie longue dans une semaine de reprise qui n'en pose pas.
  // Seule la semaine en cours est alignée : on ne prédit pas si la sortie longue tiendra les semaines suivantes.
  const semaineSansQualite = footingsSeuls || (qualiteReprise != null && qualiteReprise.max === 0);
  // La sortie longue allongée, bornée à la semaine réelle (jours bloqués, volume déclaré) : la feuille de route dit la même.
  const macroPlanSemaine = macroPlan.length && (partBloquee < 1 || semaineSansQualite || longueRetiree || qualitesTenables < macroPlan[0].quality.length || longRunPrevu < longRunPrevuFeuille)
    ? [{ ...macroPlan[0],
        volumeKm: partBloquee < 1 ? targetKmDuPlan : macroPlan[0].volumeKm,
        quality: semaineSansQualite ? [] : macroPlan[0].quality.slice(0, Math.max(1, qBudgetDuPlan)),
        longRunKm: longueRetiree ? 0 : Math.min(macroPlan[0].longRunKm, longRunPrevu),
        focus: semaineSansQualite ? macroPlan[0].focus.replace(FOCUS_REPRISE_ARRET, FOCUS_FOOTINGS_SEULS).replace(FOCUS_MARCHE_SORTIE, FOCUS_FOOTINGS_SEULS) : macroPlan[0].focus,
      }, ...macroPlan.slice(1)]
    : macroPlan;
  // Et les semaines SUIVANTES portent les absences déclarées : ni séance dure ni sortie longue annoncées au ski.
  // L'habitude se lit AU DÉPART : au milieu de douze semaines d'absence, les huit dernières sont vides et rien ne bornait plus.
  const habitudeRoute = (absenceEnCours ? robustWeeklyKm(histRuns.filter((w) => String(w.date).slice(0, 10) < absenceEnCours.du), Date.parse(`${decaleJour(absenceEnCours.du, -1)}T12:00:00Z`), 8)?.km : null) ?? habitudeArretKm;
  const macroPlanDuPlan = absences.some((a) => a.au >= todayStr) ? routeAvecAbsences(macroPlanSemaine, {
    // L'absence ENTIÈRE, jours passés compris (sauf ceux où il a couru) : sinon l'arrêt raccourcit chaque jour.
    bloques: [...new Set([...joursBloques, ...absences.flatMap(joursDeLAbsence).filter((d) => d >= todayStr || !joursArret.includes(d))])], aujourdhui: todayStr, joursDispo: availDays, sortiesParSemaine: availDaysPerWeek, habitudeKm: habitudeRoute, hausse: Math.min(0.06, progressionMax - 1),
  }) : macroPlanSemaine;
  const longRunEased = !longueRetiree && longRunKm < longRunPlanned;
  // ── CE QUI A VRAIMENT RACCOURCI LA SORTIE LONGUE (21/12/2026) : « signaux de fatigue » s'affichait sous un verdict
  // vert, faute de motif. Feu rouge ou orange : ses signaux. Sinon : les motifs de fatigue du budget, par nature.
  const texteNature = (n: NatureAllegement): I18nText | null =>
    n === "douleur" ? (pains.length ? tr((l) => MOTIF_T[l].douleur(pains.map((x) => traduireDouleur(x, l)).join(", "))) : null)
    : n === "vfc" ? tr((l) => MOTIF_T[l].vfcBasse)
    : n === "sommeil" ? (dette ? tr((l) => MOTIF_T[l].detteSommeil(dureeLoc(dette.manqueMin, l), nRaw(dette.nuits, l))) : tr((l) => MOTIF_T[l].nuitsMauvaises))
    : n === "charge" ? (load.acr > 1.5 ? tr((l) => MOTIF_T[l].chargeAigue(nLoc(load.acr, l, 1))) : tr((l) => MOTIF_T[l].tsbProfond(nLoc(load.tsb, l), "")))
    : n === "ressenti" ? (rpeAvg != null ? tr((l) => MOTIF_T[l].rpeDuree(nRaw(rpeAvg, l))) : null)
    : n === "plateau" ? tr((l) => MOTIF_T[l].plateau)
    : n === "historique" || n === "regularite" ? tr((l) => MOTIF_T[l].historiqueCourt)
    : n === "kine" ? tr((l) => MOTIF_T[l].cadreKine)
    : null;
  const textesNatures = (ns: readonly NatureAllegement[]) => ns.map(texteNature).filter((t): t is I18nText => t != null);
  const motifsCoupe = readyLevel === "rouge" ? redFlags
    : readyLevel === "orange" ? orangeFlags.filter((f) => !qb.notesAll.includes(f))
    : textesNatures(coupes.filter((n) => n !== "course"));
  const motifsCoupeLoin = rougesDurables.length ? rougesDurables : orangesDurables.length >= 2 ? orangesDurables : textesNatures(coupesDurables);
  // Jamais pendant la reprise d'un arrêt : ses semaines sont dimensionnées sur la distance de près.
  const longueLoinKm = longueRetiree || enRepriseArret ? longRunKm : kmConsigne != null ? Math.min(loinBrut, kmConsigne) : loinBrut;
  // CE QUE LA DOULEUR A CHANGÉ, pour l'écran Santé (« ton coach a retiré… ») : comparé au même
  // athlète SANS douleur, jamais déduit du texte du plan. Relecture du 10/11 : la sortie longue
  // était attribuée à la douleur même quand la fatigue ou la VFC la réduisaient. La douleur
  // n'ajoute qu'UN signal rouge (`MOTIF_T.douleur`) et UN motif d'allègement (« douleur
  // signalée ») : on les retire et on recalcule la même coupe.
  const effetsDouleur = pains.length ? (() => {
    const rougesSansDouleur = redFlags.length - 1;
    const niveauSansDouleur = rougesSansDouleur > 0 ? "rouge" : orangeFlags.length >= 2 || badNight || sommeilSemaine ? "orange" : orangeFlags.length === 1 ? "jaune" : "vert";
    const motifsSansDouleur = coupes.filter((n) => n !== "course" && n !== "douleur").length;
    const coupeSansDouleur = niveauSansDouleur === "rouge" ? 0.6 : niveauSansDouleur === "orange" ? 0.8 : motifsSansDouleur ? 0.85 : 1;
    const longueSansDouleurBrut = Math.min(plafondSaut, Math.max(4, Math.round(longuePlanSansSaut * coupeSansDouleur)));
    const longueSansDouleur = kmConsigne != null ? Math.min(longueSansDouleurBrut, kmConsigne) : longueSansDouleurBrut;
    // La même comparaison pour une sortie longue posée après J+2 (`longueLoin`).
    const coupeLoin = rougesDurables.length > 1 ? 0.6 : orangesDurables.length >= 2 ? 0.8 : allegementsDurables > 1 ? 0.85 : 1;
    const loinSansDouleur = Math.min(Math.max(4, Math.round(longuePlanSansSaut * coupeLoin)), plafondSaut, kmConsigne ?? Infinity);
    return {
      sortieLongueLoin: longueLoinKm > longRunKm && longueLoinKm < loinSansDouleur ? { prevueKm: loinSansDouleur, reduiteKm: longueLoinKm } : null,
      qualiteRetiree: Math.max(0, computeQualityBudget({ ...entreeQualite, pains: [], sansSeanceDure: doubleSignal || tropPetit }).qBudget - qb.qBudget),
      // Une sortie longue retirée par la REPRISE n'est pas une sortie longue réduite par la douleur.
      sortieLongue: !longueRetiree && longRunKm < longueSansDouleur ? { prevueKm: longueSansDouleur, reduiteKm: longRunKm } : null,
      // Fixé par le coach automatique sur le plan RÉEL (lib/coach/footings, `lignesRetireesParDouleur`) :
      // ici on ne sait pas encore combien de footings la semaine portera.
      lignesDroites: false,
    };
  })() : null;

  // ── NUTRITION ET HYDRATATION CHIFFRÉES ───────────────────────────────────────
  // « 30 à 60 g de glucides par heure » est un intervalle de manuel : il ne dit pas
  // à CET athlète quoi emporter samedi. On le calcule sur la durée réelle de sa sortie
  // longue, sa masse et la température prévue ce jour-là.
  // La sortie longue se pose d'abord le dimanche : au-delà de J+2, c'est `longueLoin` que le plan prend.
  const kmAnnonces = (7 - new Date(`${todayStr}T12:00:00Z`).getUTCDay()) % 7 > 2 ? longueLoinKm : longRunKm;
  const longRunMin = vma && kmAnnonces ? Math.round((kmAnnonces / (vma * 0.70)) * 60) : null;
  const weightKg = num(p?.weight_kg);
  // Météo du jour de sortie longue : le prochain samedi ou dimanche de la fenêtre.
  function ctx0Forecast(_km: number): DayWeather | undefined {
    return forecast.find(f => [0, 6].includes(new Date(`${f.date}T12:00:00`).getDay())) ?? forecast[2];
  }
  // ── USURE DES CHAUSSURES ─────────────────────────────────────────────────────
  // Au-delà de ~700-800 km, l'amorti est mort et le risque de blessure grimpe. Le
  // kilométrage n'est alimenté que si les séances sont rattachées à une paire, ce qui
  // n'arrive jamais via la synchronisation : quand UNE SEULE paire active existe pour
  // un terrain, on lui attribue les kilomètres COURUS depuis son achat — c'est ce que
  // l'athlète attend, et c'est vérifiable par lui. Avec plusieurs paires, l'attribution
  // est inconnue : on s'en tient au compteur enregistré et on le dit.
  const shoes = (shoeRes.data ?? []) as { brand: string; model: string; current_km: number | null; km_at_purchase: number | null; max_km: number | null; purchase_date: string; terrain: string | null }[];
  const shoeLines = shoes.map(sh => {
    const soleOfTerrain = shoes.filter(o => (o.terrain ?? "road") === (sh.terrain ?? "road")).length === 1;
    // ⚠️ TOUTES LES COURSES DEPUIS L'ACHAT (22/12/2026) : lues sur 60 activités, 800 km en affichaient 480, et une paire
    // finie passait pour « usure normale ». Si la lecture s'arrête avant l'achat, le chiffre est un minimum, et on le dit.
    const achat = String(sh.purchase_date).slice(0, 10);
    const sincePurchase = historiqueLu
      .filter(w => isRun(w.sport) && String(w.date).slice(0, 10) >= achat)
      .reduce((a, w) => a + (w.distance_km ?? 0), 0);
    const lectureCoupee = soleOfTerrain && historiqueLu.length >= (histRes.error ? 60 : 1000)
      && String(historiqueLu[historiqueLu.length - 1].date).slice(0, 10) >= achat;
    const km = soleOfTerrain
      ? Math.round(Number(sh.km_at_purchase ?? 0) + sincePurchase)
      : Math.round(Number(sh.current_km ?? 0));
    const max = Number(sh.max_km ?? 600);
    const pct = max > 0 ? Math.round((km / max) * 100) : 0;
    const verdict = pct >= 100 ? "⛔ À REMPLACER — l'amorti est mort, chaque sortie supplémentaire augmente le risque"
      : pct >= 85 ? "⚠️ en fin de vie : prévois la paire suivante MAINTENANT et fais la transition progressivement"
      : pct >= 60 ? "usure normale, surveille" : "✅ fraîches";
    return `${sh.brand} ${sh.model} : ${lectureCoupee ? "au moins " : "~"}${km} km / ${max} (${pct} %)${soleOfTerrain ? "" : " [compteur déclaré]"} → ${verdict}`;
  });

  const nutrition = (() => {
    if (!longRunMin || longRunMin < 75) return null;   // en dessous, les réserves suffisent
    const h = longRunMin / 60;
    // 60 g/h au-delà de 2 h30 (glucides multi-transportables), 45 g/h en deçà.
    const carbsPerH = longRunMin >= 150 ? 60 : 45;
    const carbsTotal = Math.round(carbsPerH * Math.max(0, h - 1));   // rien à ingérer la 1re heure
    // Le jour de la sortie longue conditionne l'hydratation.
    const day = ctx0Forecast(longRunKm);
    const t = day?.tempMax ?? null;
    const mlPerH = t == null ? 500 : t >= 30 ? 800 : t >= 25 ? 650 : t >= 20 ? 550 : 450;
    const sodium = t != null && t >= 25 ? 600 : 400;   // mg/L, pertes sudorales accrues
    const preRun = weightKg ? Math.round(weightKg * 1.2) : null;  // ~1-1,5 g glucides/kg avant
    return { longRunMin, carbsPerH, carbsTotal, mlPerH, sodium, preRun, tempC: t };
  })();

  const cycleLabel = taper ? "AFFÛTAGE — volume fortement réduit, on garde l'intensité pour arriver frais"
    : deload ? "SEMAINE ALLÉGÉE (une semaine sur quatre, en fin de bloc) — volume −20 %, c'est là que le corps assimile"
    : "montée en charge normale";

  // ── DISPONIBILITÉS DÉCLARÉES ────────────────────────────────────────────────
  // Sans elles, le plan remplissait 7 jours pour tout le monde. Un athlète qui peut
  // courir 3 fois par semaine recevait un plan inapplicable et décrochait.
  const genderLabel = p?.gender === "female" ? "femme" : p?.gender === "male" ? "homme" : p?.gender ? String(p.gender) : "?";
  // ⚠️ LE PRÉNOM SEUL PART AU MODÈLE (08/11/2026) : le nom complet n'aide en rien le coach
  // (le plan est déterministe, le texte ne fait que s'adresser à l'athlète) et c'est une
  // donnée d'identité de plus envoyée à un tiers avec des données de santé.
  const prenomSeul = String(p?.full_name ?? "").trim().split(/\s+/)[0] || "Athlète";
  // ── LE DOSSIER D'UN COUREUR SOUS CADRE DE SANTÉ (refonte du 20/11/2026) ───────────────────────────────
  // Un AUTRE dossier, en LISTE BLANCHE : le cadre que son plan applique (lib/coach/cadreSante), son profil, sa
  // fraîcheur, sa santé, les FAITS de sa charge et la structure de sa semaine. Ni palette de séances, ni
  // capacités (VMA, zones, chronos, seuils), ni verdict d'objectif, ni analyse de performance : corrigé ligne
  // par ligne, le dossier ordinaire laissait toujours passer une ligne qui poussait vers l'intensité (cinq
  // tours de relecture). Une ligne ajoutée au dossier ordinaire n'arrive donc JAMAIS ici sans être écrite
  // pour le cadre. Le dossier d'un coureur ordinaire, lui, ne change pas d'un octet.
  /** Dit à l'IA, dans les deux textes : ce volume est déclaré, pas mesuré. */
  const declareDit = departNonObserve ? ` · ⚠️ moins de 4 semaines observées : il DÉCLARE ${kmDeclares(p?.km_semaine_declare)} km/sem avant ça, ce n'est PAS une mesure` : "";
  const textCadre = !cadre ? null : (() => {
    const sansSeance = cadre.niveau === "sansSeance";
    const mc = cadre.marcheCourse;
    // La fraîcheur, ÉCRITE pour le cadre : un malaise après la dernière séance (covid long) donne le repos du
    // plan ; la marche-course n'a jamais de « footing » (@HeadCoach, relecteurs, 20/11/2026).
    const regle = sansSeance
      ? "Aucune séance d'endurance n'est prévue tant qu'un médecin ne l'a pas vu : ces signaux ne disent que sa récupération."
      : mc?.bloquee
      ? `Aucune séance de marche-course n'est prévue cette semaine (durée fixée par son kinésithérapeute) : ces signaux ne disent que sa récupération.${malaiseApresEffort ? " Aujourd'hui, repos : il s'est senti nettement plus mal après sa dernière séance (bilan du matin) ; qu'il en parle à son médecin, et sans attendre si cela se répète." : ""}`
      // Le même conseil que le plan, qu'une course tombe aujourd'hui ou non (décision de Cyprien, 20/11/2026) : rien
      // n'est affirmé de ce que le plan fait de la course.
      : malaiseApresEffort
      ? "Aujourd'hui, repos : il s'est senti nettement plus mal après sa dernière séance (bilan du matin). Si une course tombe aujourd'hui, mieux vaut qu'il ne prenne pas le départ — la décision lui appartient ; qu'il en parle à son médecin avant sa prochaine course, et sans attendre si cela se répète."
      : {
          rouge: mc ? "Repos ou marche tranquille aujourd'hui — dis-lui pourquoi, sans dramatiser."
            : "Repos, ou un footing très facile et court, aujourd'hui — dis-lui pourquoi, sans dramatiser.",
          orange: mc ? "Séance de son étape raccourcie (moins de répétitions), ou une marche tranquille. Réévalue demain."
            : "Séance allégée : coupe son volume d'environ un tiers, ou remplace-la par un footing très facile. Réévalue demain.",
          jaune: "La séance prévue peut se faire telle quelle ; si les sensations ne viennent pas dans les 15 premières minutes, raccourcis-la.",
          vert: "Il est frais : la séance prévue se fait telle quelle — la fraîcheur n'autorise jamais à aller au-delà du cadre.",
        }[readyLevel];
    // Les SIGNAUX : des faits (VFC, sommeil, charge, ressenti, douleur). Pas les motifs qui prescrivent (« une
    // seule séance de qualité par semaine », « la qualité est maintenue ») : récupération d'après-course et
    // notes du budget de qualité.
    const prescriptifs = new Set<I18nText>([...(recupMotif ? [recupMotif] : []), ...qb.notesAll]);
    const rougesCadre = redFlags.filter((f) => !prescriptifs.has(f)).map((f) => f.fr);
    const orangesCadre = orangeFlags.filter((f) => !prescriptifs.has(f)).map((f) => f.fr);
    // « À savoir » : des faits écrits pour le cadre — jamais les motifs du dossier ordinaire (le seuil bas d'un
    // antécédent, le programme marche-course qui « s'allonge », la course C qui « remplace une séance de qualité »).
    const reprise = repriseArret ?? repriseIntensite;
    const infoCadre = [
      ...(!sansSeance && reprise ? [`reprise après ${joursSansCourir(reprise)} jours sans courir : son plan réduit le volume pour l'instant`] : []),
      ...(!sansSeance && recup ? [`récupération après ${recup.nom} (J+${recup.joursDepuis}) : ${recup === recupHorsObjectif ? "son plan retire les séances dures" : "son plan réduit le volume"} pour l'instant`] : []),
      ...(bilan && effetDuBilan.allege ? [BILAN_T.fr.motif(bilan.fatigue, bilan.jambes)] : []),
      ...(bilan && effetDuBilan.stressHaut ? [BILAN_T.fr.stress(bilan.stress)] : []),
    ];
    // La SANTÉ : sous avis médical attendu, les seuls NOMS (une précaution qui parle de vélo, de volume ou de
    // sortie longue proposerait l'endurance que le plan retire) ; sinon la précaution écrite pour le cadre.
    const nomsDe = (slugs: unknown, cat: typeof HEALTH_CONDITIONS) => {
      const set = new Set(Array.isArray(slugs) ? slugs.map(String) : []);
      return cat.filter((c) => set.has(c.slug)).map((c) => c.label.fr);
    };
    const noms = [...nomsDe(p?.health_conditions, HEALTH_CONDITIONS), ...nomsDe(p?.injury_zones, INJURY_ZONES)];
    const precautions = sansSeance
      ? (noms.length ? [`Antécédents et blessures déclarés : ${noms.join(", ")} — à évoquer avec le médecin qu'il doit voir.`] : [])
      : [...healthCoachLines(p?.health_conditions, HEALTH_CONDITIONS, true).rules, ...healthCoachLines(p?.injury_zones, INJURY_ZONES, true).rules];
    const zoneFacile = hrZone(0.6, 0.7);
    const facile = cadre.sensation ? "à la sensation, il doit pouvoir parler"
      : `à la conversation${zoneFacile ? ` (FC ~${zoneFacile})` : ""}${easyPaceCorrige ? `, ~${easyPaceCorrige}/km` : ""}`;
    const duree = cadre.kine?.dureeMaxMin != null ? ` — ${cadre.kine.dureeMaxMin} min au plus par sortie` : "";
    // Le nombre de sorties que le plan peut poser : ses disponibilités, bornées par le kiné ; en marche-course,
    // 2 à 3 séances de l'étape (lib/ai/autoPlan), bornées elles aussi par le kiné.
    const maxKine = cadre.kine?.seancesMaxSemaine ?? null;
    const dispoPlan = maxKine != null ? Math.min(sortiesDuPlan, maxKine) : sortiesDuPlan;
    const seancesMc = Math.min(Math.max(2, Math.min(3, dispoPlan || 3)), maxKine ?? Infinity);
    const sorties = mc ? (mc.bloquee ? 0 : seancesMc) : dispoPlan;
    // LE MODE PERTE DE POIDS, tel que le plan le pose (lib/ai/autoPlan `menagerArticulations`) : une part des sorties
    // faciles en vélo, les autres en alternance 2 min de course / 1 min de marche. Pas en marche-course (ce chemin
    // s'arrête avant) ni sans séance (relecteurs, 2e tour).
    const reglesPoids = weightLoss && !sansSeance && !mc ? weightLoss.rules : null;
    const velo = !!reglesPoids && reglesPoids.lowImpactSharePct > 0;
    const alterne = !!reglesPoids && reglesPoids.walkRunAdvised;
    const modePoids = velo || alterne
      ? `• Mode perte de poids : ${velo ? "une partie des sorties faciles en vélo (sans impact)" : ""}${velo && alterne ? ", les autres" : alterne ? "les sorties faciles" : ""}${alterne ? " en alternance course/marche (2 min de course / 1 min de marche)" : ""}, comme son plan les pose.`
      : null;
    // La structure que pose son plan : la séance sous le seuil est CELLE du plan (`chosen`, le budget de qualité).
    // Aucune sortie longue n'est annoncée : le plan n'en pose pas en semaine de course, de reprise ou sous durée
    // maximale, et le dossier ne promet rien qu'il ne pose pas (@HeadCoach).
    const structure = sansSeance
      ? ["• Aucune séance d'endurance : du repos, de la mobilité, de la marche tranquille et un renforcement doux sans saut."]
      : mc && marcheCourse
      ? (mc.bloquee
          ? ["• Aucune séance de marche-course cette semaine (durée fixée par son kinésithérapeute) : un renforcement pour débuter, du repos ailleurs."]
          // La séance EXACTE de son étape, au plus autant de fois que le plan peut la poser.
          : [`• PROGRAMME MARCHE-COURSE, étape ${marcheCourse.etape}/${marcheCourse.total} : ${"continuMin" in marcheCourse.seance
              ? `${marcheCourse.seance.continuMin} min de course continue`
              : `${marcheCourse.seance.reps} × (${marcheCourse.seance.courseMin} min de course / ${marcheCourse.seance.marcheMin} min de marche)`}, au plus ${seancesMc} fois sur 7 jours, ${mc.totalMin} min marche comprise, en évitant deux jours de suite quand ses disponibilités le permettent${duree} ; un renforcement pour débuter ; du repos ailleurs. ${"continuMin" in marcheCourse.seance ? "Ni allure, ni volume en kilomètres : la durée seulement. Encourage la régularité." : "Il ne court pas encore 30 minutes d'affilée : ni allure, ni volume en kilomètres. Encourage la régularité ; la marche fait partie de la séance."}`])
      : [
          ...(cadre.niveau === "seuilBas"
            ? [!chosen.length ? "• Aucune séance sous le seuil ce cycle."
              : cadre.sensation ? "• Au plus une séance sous le seuil cette semaine, en blocs longs, à la sensation."
              : `• Au plus une séance sous le seuil cette semaine : ${chosen[0].desc}`]
            : []),
          `• ${cadre.niveau === "seuilBas" ? "Tout le reste en endurance facile" : "Endurance facile seulement"}, ${facile}${duree}.`,
          ...(modePoids ? [modePoids] : []),
          "• Au moins un jour de repos complet.",
        ];
    const courseSemaine = secondaireActive && !sansSeance && !mc
      ? `\n• Course ${secondaireActive.course.priorite} au calendrier cette semaine : ${secondaireActive.course.nom}, le ${secondaireActive.course.date}.` : "";
    // À la sensation (grossesse) : ses séances passées sans allure ni fréquence cardiaque, que le modèle pourrait citer.
    const seancesPassees = cadre.sensation
      ? runs.slice(0, 5).map((w) => `${String(w.date).slice(5, 10)} ${classifyRun(w, fcMaxEst)} ${r1(w.distance_km ?? 0)}km`)
      : last5;
    const garde = sansSeance
      ? "- Douleur dans la poitrine, malaise ou essoufflement anormal → un médecin sans attendre (15 ou 112 en urgence)."
      : `- ${mc ? "Progression : celle des étapes du programme, rien de plus." : `Progressivité : +${Math.min(10, reglesPoids?.maxWeeklyProgressPct ?? 10)} % de volume par semaine au plus${cadre.intensiteInterdite ? ", plus lentement encore pour une fatigue post-virale" : ""}.`}
- Au moindre signal de douleur → adapter immédiatement, pas de stoïcisme.
- Si VFC sous la base ou sommeil dégradé → alléger la séance du jour.`;
    return `${CADRE_FR.titre}
${lignesCadre(cadre).map((l) => `- ${l}`).join("\n")}

PROFIL
- ${prenomSeul} · ${p?.age ?? "?"} ans · ${genderLabel} · ${num(p?.weight_kg) ?? "?"} kg · ${num(p?.height_cm) ?? "?"} cm
- ANCIENNETÉ en course à pied : ${expLabel ?? "non renseignée"}
- TERRAINS habituels : ${terr.labels.length ? terr.labels.join(" + ") : "non renseignés"}

⚡ FRAÎCHEUR DU JOUR (VFC, sommeil, charge et ressenti — elle peut réduire ce que prévoit le cadre, jamais l'élargir)
${readiness} — ${regle}${rougesCadre.length ? `\n  • Signaux rouges : ${rougesCadre.join(" ; ")}` : ""}${orangesCadre.length ? `\n  • Signaux orange : ${orangesCadre.join(" ; ")}` : ""}${infoCadre.length ? `\n  • À savoir : ${infoCadre.join(" ; ")}` : ""}

SANTÉ & ANTÉCÉDENTS
- Ces consignes règlent la CHARGE d'entraînement, rien d'autre : tu ne poses aucun diagnostic, tu ne prescris ni exercice de soin, ni traitement, ni examen. Toute question médicale → un médecin ou un masseur-kinésithérapeute.
${cadre.avisMedical ? "- Profil ou questionnaire d'aptitude : une situation déclarée demande l'avis d'un médecin avant toute reprise de l'effort.\n" : ""}${precautions.map((r) => `- ${r}\n`).join("")}${healthNotes ? `- 🗣️ Note santé écrite par l'athlète (LIS-LA et tiens-en compte) : « ${healthNotes} »\n` : ""}${weightLoss && !sansSeance ? `${weightCoachBlock(weightLoss.plan, true, !mc)}\n` : ""}
FORME & RÉCUPÉRATION (aujourd'hui)
- État physiologique (dernière VFC face à SA base, zone normale ± 6 %) : ${state}
- VFC (${precisionMetrique(metriqueVfc)}) : ${hrvLatest ?? "?"} ms (base 14j ${hrvBase ?? "?"} ms → ${hrvTrend})
- Sommeil : ${freshSleep ? `${freshSleep.sleep_score ?? "?"}/100 cette nuit${lastSleepMin ? ` (${Math.floor(lastSleepMin / 60)}h${String(lastSleepMin % 60).padStart(2, "0")})` : ""}` : "nuit dernière pas reçue de la montre (n'en conclus rien)"} · moyenne 7j ${sleepAvg ?? "?"}/100

CHARGE (des faits, pas des objectifs)
- Volume : ${Math.round(weekKm)} km COURUS cette semaine · ~${Math.round(avg4wkKm)} km/sem (moy. 4 sem.)${declareDit}${sansSeance || !sorties ? "" : `
- 📆 DISPONIBILITÉS : au plus ${sorties} sortie(s) d'entraînement à pied sur 7 jours${mc ? "" : ", une course au calendrier à part"}${availDays.length < 7 ? `, uniquement les ${availDays.map(d => ["dimanche","lundi","mardi","mercredi","jeudi","vendredi","samedi"][d]).join(", ")}` : ""} — NE DÉPASSE PAS ce nombre.${bloquesPourIA}`}
- Repos : dernière séance il y a ${daysSinceLast ?? "?"} j · ${restDays7} j sans courir sur les 7 derniers
- CTL ${Math.round(load.ctl)} (forme) · ATL ${Math.round(load.atl)} (fatigue) · TSB ${Math.round(load.tsb)} (fraîcheur) · ratio aigu:chronique ${r1(load.acr)}${load.acr > 1.5 ? " ⚠️ élevé (au-dessus de son habitude)" : ""}
- 5 dernières séances : ${seancesPassees.join(" | ") || "aucune"}${pains.length ? `\n- ⚠️ DOULEUR(S) SIGNALÉE(S) par l'athlète (zone précise) : ${pains.join(", ")} → ${sansSeance ? "à montrer au médecin qu'il doit voir." : "ADAPTE les prochaines séances à CETTE zone."}` : ""}${fbNotes.length ? `\n- 🗣️ Notes récentes de l'athlète (ressenti/douleur — LIS-LES et tiens-en compte) : ${fbNotes.map(n => `« ${n} »`).join(" ; ")}` : ""}${lastRpe != null ? `\n- Dernier ressenti d'effort (RPE) : ${lastRpe}/10${rpeAvg != null ? ` · moyenne des 3 derniers : ${rpeAvg}/10` : ""}` : ""}

OBJECTIF DE COURSE
${objLines[0] ?? "• Aucun objectif de course."}${courseSemaine}

STRUCTURE DE SA SEMAINE (ce que pose son plan : tu t'y tiens — jamais plus ; moins si ses sensations le demandent)
${structure.join("\n")}

GARDE-FOUS
${garde}`;
  })();
  const text = textCadre ?? `PROFIL
- ${prenomSeul} · ${p?.age ?? "?"} ans · ${genderLabel} · ${num(p?.weight_kg) ?? "?"} kg · ${num(p?.height_cm) ?? "?"} cm · mode ${p?.mode ?? "?"}
- NIVEAU estimé : ${level}${vma ? ` (VMA ${vma} km/h${vmaIsEst ? " estimée" : ""})` : ""}
- ANCIENNETÉ en course à pied : ${expLabel ?? "non renseignée (reste prudent sur la charge tant que tu ne sais pas)"}
- TERRAINS habituels : ${terr.labels.length ? terr.labels.join(" + ") : "non renseignés"}${elev ? ` · dénivelé : ${elev.label}` : ""} · D+ réalisé cette semaine : ${elevWeek} m
${p?.gender === "female" ? `- SEXE : femme → besoins en FER et disponibilité énergétique à surveiller (RED-S : une charge élevée + apport insuffisant coupe la progression et fragilise l'os) ; densité osseuse à protéger (renforcement + impacts dosés) ; ${cycle ? "cycle suivi (voir plus bas)" : "si elle synchronise son cycle, adapte l'intensité selon la phase"}. Ne calque pas mécaniquement des repères masculins.` : p?.gender === "male" ? "- SEXE : homme → tendance fréquente à partir trop vite en facile et à sur-doser l'intensité ; verrouille la discipline des footings." : ""}

⚡ VERDICT DE FRAÎCHEUR DU JOUR (calculé à partir de la VFC, du sommeil, de la charge et du ressenti — CETTE CONCLUSION S'IMPOSE À TOI, ne la ré-arbitre pas)
${readinessBlockDuPlan}
${nutriCourse ? `
NUTRITION DU JOUR DE COURSE (${nRaw(Math.round(nutriCourse.dureeMin), "fr")} min prévues)
- Glucides : ${nRaw(nutriCourse.glucidesParH, "fr")} g par heure à partir de la ${nRaw(nutriCourse.premierApportMin, "fr")}ᵉ minute — rien avant, les réserves y suffisent. Soit environ ${nRaw(nutriCourse.glucidesTotalG, "fr")} g au total, l'équivalent de ${nRaw(nutriCourse.gels, "fr")} gel(s) de 25 g.${nutriCourse.dureeMin >= 150 ? " Au-delà de 2 h 30, il faut des glucides MULTI-TRANSPORTABLES (glucose + fructose) : au-delà de 60 g/h, l'intestin ne suit pas avec du glucose seul." : ""}
- Boisson : ${nRaw(nutriCourse.mlParH, "fr")} ml par heure, avec ${nRaw(nutriCourse.sodiumMgParL, "fr")} mg de sodium par litre.${nutriCourse.tempConnue ? ` Température prévue le jour J : ${nRaw(Math.round(nutriCourse.tempC ?? 0), "fr")} °C.` : " ⚠️ LA TEMPÉRATURE DU JOUR J EST INCONNUE (elle n'est prévisible qu'à une semaine) : ce chiffre suppose une journée tempérée. DIS-LE-LUI, et rappelle-lui de le réviser à la hausse s'il fait chaud — un plan d'hydratation faux par 30 °C est dangereux, pas seulement inexact."}
${nutriCourse.avantCourseG != null ? `- Avant la course : environ ${nRaw(nutriCourse.avantCourseG, "fr")} g de glucides à charger la veille et au petit-déjeuner (3 h avant le départ).` : "- Poids non renseigné : impossible de chiffrer la charge glucidique d'avant course."}
- ⚠️ RIEN DE TOUT CELA NE S'ESSAIE LE JOUR J. Chaque produit doit avoir été testé en sortie longue, à l'allure de course.
` : ""}${objective ? (terrain ? `
TERRAIN DE LA COURSE (dénivelé du catalogue, pas une estimation)
- ${objective.race} : ${nRaw(terrain.dplusCourse, "fr")} m de D+ sur ${nRaw(objective.distanceKm, "fr")} km, soit ${nRaw(terrain.mParKm, "fr")} m par kilomètre — profil ${terrain.profil}.
- Objectif d'entraînement : environ ${nRaw(terrain.cibleHebdoM, "fr")} m de D+ par semaine avant la course. Le corps doit voir PLUS de dénivelé à l'entraînement que le jour J ; une semaine à l'exact D+ de la course ne prépare pas à l'encaisser d'un seul tenant.
- ${terrain.actuelHebdoM == null ? "Son D+ hebdomadaire actuel n'est pas mesurable (trop peu de sorties avec altitude)." : terrain.manqueHebdoM > 0 ? `Il en fait ${nRaw(terrain.actuelHebdoM, "fr")} m par semaine : il lui en MANQUE ${nRaw(terrain.manqueHebdoM, "fr")}. Construis cette montée progressivement, jamais d'un coup.` : `Il en fait déjà ${nRaw(terrain.actuelHebdoM, "fr")} m par semaine : le terrain est couvert, n'en rajoute pas.`}
` : dplusConnu ? `
TERRAIN DE LA COURSE : ${objective.race} est annoncée à ${nRaw(dplusCourse ?? 0, "fr")} m de D+ — plate ou presque. Aucun travail de côte spécifique n'est justifié ; ne fais pas comme si c'était un trail.
` : `
TERRAIN DE LA COURSE : le dénivelé de ${objective.race} n'est PAS renseigné au catalogue. Ne suppose ni plat ni montagne — demande-lui, ou invite-le à regarder le profil sur le site de l'organisateur.
`) : ""}${relecture ? `
RELECTURE DE L'EXÉCUTION (ce qu'il FAIT, comparé à ce qu'on lui a demandé)
- Sur ${relecture.seances} footings des 90 derniers jours, il tient ${relecture.ecartMedianSec === 0 ? "exactement" : relecture.ecartMedianSec > 0 ? `${nRaw(Math.abs(relecture.ecartMedianSec), "fr")} s/km PLUS LENTEMENT` : `${nRaw(Math.abs(relecture.ecartMedianSec), "fr")} s/km PLUS VITE`} que l'allure prescrite (${nRaw(Math.abs(relecture.ecartPct), "fr")} %), avec une dispersion de ${nRaw(relecture.dispersionSec, "fr")} s/km.
${relecture.correctionSec !== 0
  ? `- L'allure facile a été CORRIGÉE de ${nRaw(relecture.correctionSec, "fr")} s/km en conséquence : ${easyPaceLisible}/km devient ${easyPaceCorrige}/km. Prescris sur cette base.`
  : relecture.motifInaction === "execution_irreguliere"
    ? "- AUCUNE correction : la dispersion dépasse l'écart lui-même. Il est IRRÉGULIER, la cible n'est pas fausse — c'est la régularité qu'il faut lui demander, pas une allure différente."
    : relecture.motifInaction === "ecart_negligeable"
      ? "- AUCUNE correction : il tient ses allures. Dis-le-lui, c'est une information utile et rarement donnée."
      : "- AUCUNE correction : trop peu de séances comparables pour conclure."}
- ⚠️ Aucun ressenti post-séance n'est disponible : un écart ne dit pas SI la cible était trop rapide ou si la séance a été mal exécutée. Ne tranche pas à sa place, demande-lui.
` : ""}${tendanceForme ? `
PENTE RÉELLE DE L'ATHLÈTE (mesurée, pas supposée)
- Son efficacité aérobie — vitesse par battement de cœur sur ses sorties FACILES — évolue de ${tendanceForme.pctParSemaine > 0 ? "+" : ""}${nRaw(tendanceForme.pctParSemaine, "fr")} % par semaine sur ${tendanceForme.semaines} semaines (${tendanceForme.blocs} blocs de 4 semaines, rapport signal/bruit ${nRaw(tendanceForme.signalSurBruit, "fr")}).
- D'ici sa course, l'amélioration à attendre est donc d'environ ${nRaw(Math.round(ameliorationPrevue * 1000) / 10, "fr")} %, et NON les 8 % que promettrait une hypothèse générique. Fonde ton discours là-dessus.
- ⚠️ CE MARQUEUR BAISSE AVEC LA CHALEUR à forme égale : une pente mesurée sur un été est pessimiste. Ne conclus pas à une perte de forme sur ce seul chiffre, et ne le lui annonce pas comme un verdict.
` : `
PENTE RÉELLE DE L'ATHLÈTE : PAS ENCORE MESURABLE (trop peu de sorties faciles avec cardio, ou tendance noyée dans le bruit). Ne prétends donc pas savoir s'il progresse ou s'il stagne.
`}${objectiveWarnings.length ? `
RÉALISME DE L'OBJECTIF (dis-le-lui FRANCHEMENT — ne fais pas comme si le plan préparait la course)
${objectiveWarnings.map((w) => `- ${w}`).join("\n")}
` : ""}
SANTÉ & ANTÉCÉDENTS (contraintes d'entraînement — elles PRIMENT sur l'objectif de performance)
- Ces consignes règlent la CHARGE d'entraînement, rien d'autre : tu ne poses aucun diagnostic, tu ne prescris ni exercice de soin, ni traitement, ni examen. Toute question médicale → un médecin ou un masseur-kinésithérapeute.
${cond.rules.length ? cond.rules.map((r) => `- ${r}`).join("\n")
  : p?.health_declared ? "- Aucune pathologie — l'athlète l'a CONFIRMÉ explicitement, tu peux t'y fier."
  : "- ⚠️ Section santé JAMAIS renseignée (ce n'est pas « rien à signaler », c'est « on ne sait pas ») : reste un cran prudent sur l'intensité et invite-le à la remplir."}
${inj.rules.length ? inj.rules.map((r) => `- ${r}`).join("\n") : p?.health_declared ? "- Aucune zone de blessure récurrente." : ""}
${healthNotes ? `- 🗣️ Note santé écrite par l'athlète (LIS-LA et tiens-en compte) : « ${healthNotes} »` : ""}${noMaxEffort ? "\n- ⛔ EFFORT MAXIMAL INTERDIT au vu de ses antécédents : pas de VMA à 100 %+, pas de test d'effort, pas de sprint all-out. Le développement passe par le volume et le seuil bas." : ""}
${weightLoss ? weightCoachBlock(weightLoss.plan) : ""}

ÂGE & RÉCUPÉRATION
- ${ageRule ?? "Âge non renseigné : applique un espacement prudent de 72 h entre deux séances dures."}
- Espacement MINIMUM entre deux séances dures pour CET athlète : ${hardGapH} h.

PASSIF, TERRAIN & DÉNIVELÉ (leviers d'individualisation — à respecter dans la prescription)
- ${expRule ?? `Ancienneté inconnue : demande-la, et en attendant reste sur une progression prudente (+${Math.round((progressionMax - 1) * 100)} %/sem max).`}
${terr.rules.length ? terr.rules.map((r) => `- ${r}`).join("\n") : "- Terrain habituel inconnu : privilégie des consignes en durée + FC tant que tu ne sais pas sur quelle surface il court."}
${terr.rules.length > 1 ? `- ⚖️ Il alterne PLUSIEURS terrains (${terr.labels.join(", ")}) : c'est un atout anti-blessure, exploite-le. Attribue chaque séance à la surface qui lui convient — les séances CHIFFRÉES à l'allure sur surface dure (route/piste), l'endurance et le long sur terrain souple.` : ""}${terr.paceMeaningless ? `- ⚠️ Au moins un de ses terrains rend l'allure /km NON PERTINENTE (sable, montagne ou neige). Sur ces surfaces : consignes en DURÉE + FRÉQUENCE CARDIAQUE uniquement, jamais d'allure cible. Précise explicitement dans chaque séance sur quelle surface elle doit se faire.` : ""}
${elev ? `- ${elev.rule}` : ""}
${tempRule ? `- MÉTÉO AUJOURD'HUI : ${tempRule}` : ""}${hotDays.length ? `\n- 🔥 CHALEUR ANNONCÉE : ${hotDays.slice(0, 4).map(f => `${f.date.slice(8)}/${f.date.slice(5, 7)} ${Math.round(f.tempMax)}°C`).join(" · ")} → déplace les séances de qualité de ces jours-là tôt le matin, ou échange-les avec un jour plus frais de la semaine. Prévois-le MAINTENANT, pas la veille.` : ""}

CAPACITÉS (tests)
- VMA : ${vma ?? "?"} km/h${vmaIsEst ? ` ⚠️ ESTIMÉE ${vmaSource === "séances" && vmaDesSeancesCoach?.avantReprise ? `depuis son dernier effort d'AVANT sa coupure (séance du ${vmaDesSeancesCoach.avantReprise.date ?? "?"}), moins ${Math.round(BAISSE_APRES_REPRISE * 100)} %, aucun effort mesuré depuis sa reprise` : "depuis ses séances"} (aucun test VMA ${testPerime ? "valable" : "enregistré"}) → ${testVma === "propose" ? "recommande-lui un test VMA pour affiner, et " : `${consigneTest} ; `}reste un cran prudent sur la 1re séance VMA` : ""}${ligneTestVma}${ligneVmaARemesurer} · FC max ${maxHr ?? (fcMaxEst ? `~${fcMaxEst} (${fcMaxSource === "seuil" ? "déduite du seuil mesuré" : "obs."})` : "?")} · FC repos ${restHr ?? "?"} · FC seuil ${ltHr ?? "?"}
- Zones FC : Z2 facile ${hrZone(0.6, 0.7) ?? "?"} · Z4 seuil ${hrZone(0.8, 0.9) ?? "?"}
- Zones allure : ${paceZones ?? (computedPaces ? `(calculées depuis la VMA) ${computedPaces}` : "non renseignées")}
- Chronos théoriques au potentiel actuel (depuis la VMA) : ${predictions ?? "?"}
${bestLine ? `- 🏅 MEILLEURS EFFORTS RÉELS (42 j) : ${bestLine}\n` : ""}${limiter ? `- 🎯 SON FACTEUR LIMITANT, à ce stade, c'est ${limiter.label}. ${limiter.action} C'est LA priorité : une séance qui ne s'adresse pas à ce point précis est une séance de perdue. ${limiters.length > 1 ? `Viennent ensuite : ${limiters.slice(1, 3).map(l => l.label).join(" ; ")}.` : ""}\n` : ""}${noHistory && !coursesLues.length ? `- 🆕 ATHLÈTE SANS HISTORIQUE : aucune séance enregistrée, aucune allure de référence. Cette semaine sert à OBSERVER, pas à performer : footings faciles pilotés à la sensation et à la conversation, aucune intensité, aucun chrono. Demande-lui son passé de coureur, ses éventuelles douleurs, et ${testVma === "propose" ? "propose-lui un test simple (par exemple 6 min à effort maximal régulier) une fois qu'il aura couru trois ou quatre fois sans gêne" : `ne lui propose AUCUN test à fond pour l'instant (${consigneTest})`}. Prescrire du fractionné à quelqu'un dont on ignore tout, c'est le blesser.\n` : ""}${(() => { const d = driftW; if (!d) return ""; const v = Number(d.cardiac_decoupling); const verdict = v < 3 ? "ENDURANCE AÉROBIE SOLIDE — il tiendra son allure jusqu'au bout, tu peux durcir le spécifique" : v < 5 ? "correcte" : v < 8 ? "PERFECTIBLE — il commence à décrocher sur la durée : plus de volume facile et des sorties longues progressives" : "ENDURANCE LIMITANTE — à ce niveau de dérive il explosera en fin de course. C'est SA priorité n°1 : volume facile et sorties longues AVANT toute recherche de vitesse"; return `- 💓 DÉRIVE CARDIAQUE (${String(d.date).slice(5, 10)}) : ${v > 0 ? "+" : ""}${v} % — ${verdict}. C'est le marqueur qui distingue un coureur qui TIENT son allure d'un qui la subit.\n`; })()}${(() => {
  const lines: string[] = [];
  // Cadence : sous 170 pas/min, l'appui est long et la foulée « aérienne » — surcoût
  // d'impact et de temps de contact. On ne juge pas dans l'absolu (elle dépend de la
  // taille et de l'allure), mais un franc déficit se corrige et se corrige vite.
  if (cadence != null && cadence < 170) lines.push(`cadence ${cadence} pas/min (basse) → prescris des GAMMES et 6-8 lignes droites en fin de footing avec consigne de cadence +5 %, 2×/sem. Gain d'économie rapide, et moins d'impact au sol`);
  else if (cadence != null && cadence >= 178) lines.push(`cadence ${cadence} pas/min (bonne) — rien à corriger de ce côté`);
  if (vr != null) {
    lines.push(vr.now >= 9 ? `ratio vertical ${vr.now} % (élevé) → trop d'énergie part vers le HAUT : renforcement excentrique mollets/ischios + éducatifs de projection vers l'avant`
      : vr.now <= 6.5 ? `ratio vertical ${vr.now} % (très économique) — sa foulée est efficace, dis-le-lui`
      : `ratio vertical ${vr.now} % (correct)`);
  }
  return lines.length ? `- 🏃‍♂️ TECHNIQUE DE COURSE (mesurée, pas supposée) : ${lines.join(" · ")}.\n` : "";
})()}${(() => {
  // Sans chrono visé (course A du calendrier : `targetSeconds` à 0), aucun découpage : il
  // s'écrivait « premier km à 0'00 », une allure inventée (@Sparring, 09/11/2026).
  if (!objective || daysToRace == null || daysToRace < 0 || daysToRace > 35 || !(objective.targetSeconds > 0) || !(objective.distanceKm > 0)) return "";
  // s/km visés, ou le départ adouci quand l'objectif dépasse sa forme (`allureDepartSec`).
  const goalSec = departSec ?? objective.targetSeconds / objective.distanceKm;
  const fmt = (sc: number) => `${Math.floor(Math.round(sc) / 60)}'${String((Math.round(sc) % 60)).padStart(2, "0")}`;
  // Négative split : partir 2-3 % au-dessus de l'allure cible et finir en dessous. C'est
  // la stratégie qui produit le plus de records personnels, et la plus dure à tenir sans
  // l'avoir répétée — d'où la simulation à l'entraînement.
  const k1 = fmt(goalSec * 1.025), kMid = fmt(goalSec), kEnd = fmt(goalSec * 0.985);
  return `- 🏁 PLAN DE COURSE (J-${daysToRace}) : ${departSec != null ? `le chrono visé (${objective.targetTime}) demande plus que ce qu'il tient aujourd'hui sur cette distance, il part à une allure plus proche de sa forme : ${kMid}/km` : `cible ${objective.targetTime} sur ${objective.distanceKm} km = ${kMid}/km`}. `
    + `Découpage à lui donner : premier km à ${k1} (JAMAIS plus vite — le km de trop payé au départ coûte le double à l'arrivée), `
    + `corps de course à ${kMid}, dernier tiers à ${kEnd} s'il en a sous le pied. `
    + `Départ en négative split : c'est ce qui produit le plus de records, et ça se RÉPÈTE à l'entraînement — `
    + `${daysToRace > 14 ? "programme une SIMULATION à J-10/J-14 : 60-70 % de la distance à l'allure cible, mêmes chaussures, même petit-déjeuner, même heure." : "la simulation est passée : plus rien de nouveau d'ici le départ, on ne teste plus, on répète."} `
    + `Échauffement le jour J : ${objective.distanceKm <= 10 ? "20 min footing + gammes + 4-5 lignes droites, fini 10 min avant le départ" : "15 min footing léger + 3 lignes droites, on garde le carburant"}.\n`;
})()}${nutrition ? `- 🍫 NUTRITION DE SA SORTIE LONGUE (${Math.round(nutrition.longRunMin / 60)} h ~${kmAnnonces} km${nutrition.tempC != null ? `, ${Math.round(nutrition.tempC)} °C prévus` : ""}) : ${nutrition.preRun ? `${nutrition.preRun} g de glucides 2-3 h avant, ` : ""}puis ${nutrition.carbsPerH} g/h À PARTIR DE LA 1re HEURE (soit ~${nutrition.carbsTotal} g sur la sortie, ~${Math.max(1, Math.round(nutrition.carbsTotal / 25))} gels ou équivalent), et ${nutrition.mlPerH} ml/h de boisson à ~${nutrition.sodium} mg/L de sodium. Donne-lui CES chiffres, pas une fourchette — et rappelle-lui de les TESTER à l'entraînement, jamais le jour J.\n` : ""}${shoeLines.length ? `- 👟 USURE DES CHAUSSURES : ${shoeLines.join(" · ")}\n` : ""}${plateau ? `- 🛑 PLATEAU DÉTECTÉ : sa capacité stagne (${vmaSlopePerWeek} km/h/sem sur ${Math.round((curvePts[curvePts.length - 1].t - curvePts[0].t) / 86400000)} j) ALORS QUE sa charge monte. N'AJOUTE PAS de volume ni de séances : c'est le réflexe qui blesse. CHANGE le stimulus — format de séance inédit, côtes, force, technique de foulée — ou impose une vraie semaine de décharge. Explique-lui pourquoi.\n` : vmaSlopePerWeek != null ? `- 📈 TRAJECTOIRE DE CAPACITÉ : ${vmaSlopePerWeek > 0 ? "+" : ""}${vmaSlopePerWeek} km/h de VMA par semaine sur ses efforts mesurés.\n` : ""}${vrLine ? `- 🦵 ÉCONOMIE DE COURSE (ratio vertical, ${vr!.n} séances) : ${vrLine}\n` : ""}${thresholdPace ? `- 🧊 ALLURE SOUS-SEUIL : ${subPace}/km — c'est ICI que se fait le VOLUME au seuil (méthode norvégienne, Bakken : 0,4 à 0,8 mmol sous le seuil). Une allure qu'il doit pouvoir répéter le lendemain. Les blocs LONGS s'y tiennent ; seules les fractions COURTES touchent le seuil réel. Beaucoup de volume sous-seuil DÉPLACE le seuil ; peu de volume AU seuil ne fait que fatiguer.\n` : ""}${lactate ? `- 🧪 TEST DE LACTATE du ${lactate.date} : seuil 1 (aérobie) ${fmtAllure(lactate.lt1.allureSec)}/km${lactate.lt1.fc ? ` à ${lactate.lt1.fc} bpm` : ""}, seuil 2 ${fmtAllure(lactate.lt2.allureSec)}/km${lactate.lt2.fc ? ` à ${lactate.lt2.fc} bpm` : ""}. Ce sont des seuils MESURÉS : les allures de seuil et de footing en découlent, ne les recalcule pas depuis la VMA.\n` : ""}${thresholdPace ? `- 🎯 ALLURE SEUIL **MESURÉE** : ${thresholdPace}/km (${lactate ? `seuil 2 du test de lactate du ${lactate.date}` : `vitesse critique ${(csMs! * 3.6).toFixed(2)} km/h, ajustée sur ses efforts réels`})${!lactate && pc?.dPrime ? ` · réserve anaérobie D' ${pc.dPrime} m` : ""}. UTILISE CETTE VALEUR pour les séances au seuil plutôt qu'un pourcentage de VMA estimée.\n` : ""}${qeLine ? `- 🔍 EXÉCUTION DE SA DERNIÈRE QUALITÉ : ${qeLine}${faded ? " → il a DÉCROCHÉ : la prochaine série doit être plus courte ou plus lente, pas plus dure. Ne répète pas la même erreur." : fade != null && fade <= -6 ? " → il a ACCÉLÉRÉ en fin de série : il en avait sous le pied, tu peux durcir (allure ou volume, pas les deux)." : ""}\n` : ""}- Repères physio : seuil lactique ~${thresholdPace ?? (vma ? paceAt(86) : "?")}/km · vitesse critique ~${vma ? r1(vma * 0.90) : "?"} km/h (${vma ? paceAt(90) : "?"}/km) · VO2max estimé ~${vo2 ?? "?"} ml/kg/min

FORME & RÉCUPÉRATION (aujourd'hui)
- État physiologique (dernière VFC face à SA base, zone normale ± 6 %) : ${state}
- VFC (${precisionMetrique(metriqueVfc)}) : ${hrvLatest ?? "?"} ms (base 14j ${hrvBase ?? "?"} ms → ${hrvTrend})
- Sommeil : ${freshSleep ? `${freshSleep.sleep_score ?? "?"}/100 cette nuit${lastSleepMin ? ` (${Math.floor(lastSleepMin / 60)}h${String(lastSleepMin % 60).padStart(2, "0")})` : ""}` : "nuit dernière pas reçue de la montre (n'en conclus rien)"} · moyenne 7j ${sleepAvg ?? "?"}/100

CHARGE D'ENTRAÎNEMENT
${demonstratedKm ? `- 📈 CAPACITÉ DÉJÀ DÉMONTRÉE : ${demonstratedKm} km/semaine tenus sur ses meilleures semaines des 6 derniers mois. Son système musculo-tendineux CONNAÎT ce volume — il y reviendra bien plus vite qu'il n'y est monté la première fois. Ne le traite pas comme un débutant sous prétexte que ses dernières semaines sont basses ; mais ne t'en sers pas non plus pour justifier une charge élevée AUJOURD'HUI : c'est la fraîcheur du moment qui en décide.\n` : ""}- Volume : ${Math.round(weekKm)} km COURUS cette semaine${cross.label ? ` (+ ${fmtMinutes(cross.minutes)} d'AUTRES SPORTS, ${cross.tss} TSS = ${cross.sharePct} % de sa charge : ${cross.label}${cross.impactMinutes > 0 ? ` — dont ${fmtMinutes(cross.impactMinutes)} avec impact sur les jambes, qui s'ajoutent à l'usure de la course` : " — sans impact sur les jambes : ça fatigue le cardio, pas les tendons"}. Ça compte dans la charge, mais ce N'EST PAS du volume de course : ne dimensionne AUCUNE séance dessus)` : ""} · ~${Math.round(avg4wkKm)} km/sem (moy. 4 sem.)${declareDit}
${lacune && !absences.some((a) => a.du <= lacune.fin && a.au >= lacune.debut) ? `- ⚠️ TROU DE DONNÉES : ${lacune.jours} jours SANS AUCUNE trace (ni séance, ni nuit, ni VFC) du ${lacune.debut} au ${lacune.fin}. Une coupure, une blessure et une montre non portée produisent exactement ce silence — et appellent des plans OPPOSÉS. Les moyennes qui traversent cette période sont donc peu fiables : DIS-LUI que tu l'as remarqué et DEMANDE-LUI ce qui s'est passé, ne suppose pas.\n` : ""}${cEcartee && secondaire ? `- 🏁 COURSE C ÉCARTÉE : ${secondaire.course.nom} le ${secondaire.course.date} — ${cEcartee.motif === "apres" ? `pendant la récupération de ${cEcartee.courseA ? `« ${cEcartee.courseA} »` : "la course A"}` : "trop près de la course A"}. Elle n'est pas au plan : ne la propose pas.\n` : ""}${secondaireActive ? `- 🏁 COURSE ${secondaireActive.course.priorite} CETTE SEMAINE : ${secondaireActive.course.nom} le ${secondaireActive.course.date}${secondaireActive.course.distanceKm ? ` (${secondaireActive.course.distanceKm} km)` : ""} — ${secondaireActive.course.priorite === "B" ? "course de préparation : deux jours calmes avant, semaine allégée, récupération après" : "course d'entraînement : elle remplace une séance de qualité, sans affûtage"}.\n` : ""}${marcheCourse ? `- 🚶 PROGRAMME MARCHE-COURSE, étape ${marcheCourse.etape}/${marcheCourse.total} : ${"continuMin" in marcheCourse.seance ? `${marcheCourse.seance.continuMin} min de course continue` : `${marcheCourse.seance.reps} × (${marcheCourse.seance.courseMin} min de course / ${marcheCourse.seance.marcheMin} min de marche)`}, trois fois par semaine, ${dureesMarcheCourse(marcheCourse.seance).totalMin} min marche comprise. Il ne court pas encore 30 minutes d'affilée : AUCUNE allure, AUCUN volume en kilomètres, AUCUNE séance de qualité ni test VMA. Encourage la régularité ; la marche fait partie de la séance.` : `- 🎯 VOLUME CIBLE de la semaine à venir : ~${targetKmDuPlan - retireParSautKm} km, ${longRunKm > 0 ? `dont une sortie longue de ~${longRunKm} km` : "SANS sortie longue cette semaine (reprise après un arrêt : des footings seulement)"}. Dimensionne les séances sur CES chiffres, pas sur des durées passe-partout.`}
- 🔄 PHASE DU CYCLE : ${cycleLabel}.
- 📆 DISPONIBILITÉS : ${availDaysPerWeek} séance(s) de course par semaine${availDays.length < 7 ? `, uniquement les ${availDays.map(d => ["dimanche","lundi","mardi","mercredi","jeudi","vendredi","samedi"][d]).join(", ")}` : ""}${declaredDpw ? " (déclaré par l'athlète)" : " (déduit de son niveau et de sa pratique actuelle — demande-lui de le préciser)"}. NE DÉPASSE PAS ce nombre : un plan qu'il ne peut pas suivre ne vaut rien.${bloquesPourIA}
- ⏱️ Dernière séance DURE réellement effectuée : ${lastHardDaysAgo == null ? "aucune trace récente" : lastHardDaysAgo === 0 ? "AUJOURD'HUI ⚠️ → pas de deuxième séance dure aujourd'hui ni demain" : `il y a ${lastHardDaysAgo} j`}${lastHardDaysAgo != null && lastHardDaysAgo * 24 < hardGapH ? ` ⚠️ moins de ${hardGapH} h se sont écoulées : la prochaine qualité doit attendre.` : ""}${qualiteRecente.manquees.length ? `\n- ⏭️ QUALITÉ PRESCRITE ET NON FAITE (7 derniers jours) : ${qualiteRecente.manquees.join(", ")} — elle compte dans la semaine et NE SE RATTRAPE PAS : ne la re-propose pas le lendemain.` : ""}${skippedWeekdays.length ? `\n- 🚫 JOURS SYSTÉMATIQUEMENT RATÉS : ${skippedWeekdays.map(d => ["dimanche","lundi","mardi","mercredi","jeudi","vendredi","samedi"][d]).join(", ")} — prescrits plusieurs fois, jamais courus. Ne t'obstine pas : place-y du repos ou rien, et redistribue ailleurs.` : ""}
- Repos : dernière séance il y a ${daysSinceLast ?? "?"} j · ${restDays7} j sans courir sur les 7 derniers${daysSinceLast != null && daysSinceLast >= 3 ? " ⚠️ reprise après coupure : redémarre en douceur, pas de grosse séance d'emblée" : ""}
- CTL ${Math.round(load.ctl)} (forme) · ATL ${Math.round(load.atl)} (fatigue) · TSB ${Math.round(load.tsb)} (fraîcheur) · ratio aigu:chronique ${r1(load.acr)}${load.acr > 1.5 ? " ⚠️ élevé (au-dessus de son habitude)" : ""}
- Répartition d'intensité 14j : ${hardTimePct != null ? `**${hardTimePct} % du TEMPS passé en Z3+** (mesure réelle par zone FC — c'est CE chiffre qui compte, cible ≤ 20 %)${hardTimePct > 25 ? " ⚠️ trop d'intensité : " + (causeZ3 === "sorties" ? "elle vient surtout de ses sorties rapides, pas de ses footings" : causeZ3 === "qualites" ? "elle vient surtout des séances de qualité de son plan" : "il court ses footings trop vite") : hardTimePct < 8 ? " ⚠️ presque aucune intensité : il ne progressera pas sans qualité" : " ✅ polarisation correcte"}` : `${hardShare ?? "?"} % de SÉANCES qualité (approximation : le temps par zone n'est pas encore remonté par sa montre)`}
- 5 dernières séances : ${last5.join(" | ") || "aucune"}${(() => { const g = workouts.slice(0, 10).filter(w => w.gap_min_km != null && (w.elevation_gain_m ?? 0) > 150); return g.length ? `\n- ⛰️ ALLURE AJUSTÉE AU DÉNIVELÉ (GAP) sur ses sorties vallonnées : ${g.slice(0, 3).map(w => `${String(w.date).slice(5, 10)} ${w.gap_min_km}/km (D+${w.elevation_gain_m})`).join(" · ")} — juge sa performance là-dessus, PAS sur l'allure brute qui ne veut rien dire en montée.` : ""; })()}
${pains.length ? `- ⚠️ DOULEUR(S) SIGNALÉE(S) par l'athlète (zone précise) : ${pains.join(", ")} → ADAPTE les prochaines séances à CETTE zone (voir consigne sécurité).` : ""}${fbNotes.length ? `\n- 🗣️ Notes récentes de l'athlète (ressenti/douleur — LIS-LES et tiens-en compte) : ${fbNotes.map(n => `« ${n} »`).join(" ; ")}` : ""}${lastRpe != null ? `\n- Dernier ressenti d'effort (RPE) : ${lastRpe}/10${rpeAvg != null ? ` · moyenne des 3 derniers : ${rpeAvg}/10${rpeHigh ? " ⚠️ il trouve ses séances dures de façon RÉPÉTÉE — le ressenti précède souvent la VFC, allège avant que ça ne casse" : ""}` : ""}` : ""}

ANALYSE APPROFONDIE (croise tous ces facteurs)
- VO2max estimé : ${vo2 ?? "?"} ml/kg/min${efTrend ? ` · efficacité aérobie ${efTrend}` : ""}
- Tendance VFC (7 j contre les 21 j d'avant) : ${hrvWeekTrend ?? `non lisible (${tendance.recentes} mesure(s) sur 7 j, il en faut ${VFC_RECENTES_MIN} ; ${tendance.reference} avant, il en faut ${VFC_REFERENCE_MIN}) : n'en conclus rien`}
- Monotonie de charge : ${monotony}${monotony > 2 ? " ⚠️ trop uniforme → varie l'intensité (risque surcharge/maladie)" : " (ok)"}
- Forme de course : ${[cadence ? `cadence ${cadence} spm` : null, stride ? `foulée ${stride} m` : null, vosc ? `oscillation ${vosc} cm` : null, gct ? `contact sol ${gct} ms` : null, power ? `puissance ${power} W` : null, decoupling != null ? `dérive cardiaque ${decoupling}%${decoupling > 5 ? " (>5 % → endurance à renforcer)" : ""}` : null].filter(Boolean).join(" · ") || "n/c"}
- Sommeil détaillé : ${[deepPct != null ? `profond ${deepPct}%` : null, remPct != null ? `REM ${remPct}%` : null, sl?.body_battery_end != null ? `énergie ${sl.body_battery_end}/100` : null, sl?.respiration_rate != null ? `respiration ${sl.respiration_rate}/min` : null].filter(Boolean).join(" · ") || "n/c"}
${altLoss > 0 ? `- ⛰️ ALTITUDE : il s'entraîne à ~${Math.round(elevationM!)} m. À cette altitude, la performance aérobie d'un athlète non acclimaté baisse d'environ ${altLoss} % — soit ~${Math.round(altLoss * 2.8)} s/km sur ses allures habituelles. NE CONCLUS PAS à une perte de forme : ses chronos SONT censés être plus lents ici. Juge-le à la FC et au ressenti, et sache que le retour au niveau de la mer lui donnera un gain mécanique de quelques jours.\n` : ""}- Terrain & environnement : ${elevWeek} m D+ cette semaine${avgTemp != null ? ` · ~${avgTemp}°C récemment${avgTemp >= 25 ? " (chaleur → ralentir l'allure, hydrater)" : ""}` : ""}${cycle ? `\n- Cycle menstruel : phase ${cycle} → adapte l'intensité (pousser en folliculaire, prudence en lutéale/prémenstruel)` : ""}

EXÉCUTION & ADHÉRENCE (boucle adaptative — fais ÉVOLUER la suite selon ce qu'il fait VRAIMENT)
- Discipline des footings : ${easyDiscipline}
- Adhérence au plan prescrit : ${adherence}

OBJECTIF DE COURSE
${objLines.length ? objLines.join("\n") : "• Aucun objectif de course → vise une PROGRESSION GLOBALE selon son profil/niveau, ses dernières séances et sa récupération (sommeil/VFC) : base aérobie, développement progressif de la VMA et du seuil, régularité, polarisé 80/20. Ne réclame pas d'objectif."}
• Phase d'entraînement recommandée : ${phase}

STRUCTURE CIBLE DE LA SEMAINE (squelette à RESPECTER — calculé pour CE coureur ; tu ajustes l'ordre des jours et les allures à sa fraîcheur, mais tu tiens le nombre de séances de qualité indiqué, ni moins par excès de prudence, ni plus)
${structureSemaine(chosenDuPlan, footingsSeuls && longueRetiree)}

GARDE-FOUS ANTI-BLESSURE (à respecter ABSOLUMENT — la santé prime sur la performance)
- Progressivité : +${Math.round((progressionMax - 1) * 100)} % de charge/volume maximum par semaine pour CE coureur${retourVersKm > 0 ? " (plus vite seulement pour revenir au volume d'avant son arrêt ou sa douleur, qui a ses propres plafonds)" : ""}.${load.acr > 1.4 ? " ⚠️ Ratio aigu:chronique élevé → prévoir une semaine ALLÉGÉE." : ""}${monotony > 2 ? " ⚠️ Monotonie élevée → varier l'intensité, garantir un vrai jour facile/repos." : ""}
- Jamais 2 séances de qualité d'affilée ; **≥ ${hardGapH} h entre deux séances dures pour CET athlète** (valeur calculée sur son âge) ; ≥ 1 jour de repos/semaine.
- ${pains.length ? `⚠️ DOULEUR SIGNALÉE (${pains.join(", ")}) → ADAPTE la/les prochaine(s) séance(s) à CETTE zone, ne JAMAIS forcer sur une douleur : tendon d'Achille/mollet → supprime vitesse, côtes et pliométrie, footing plat très court ; genou/ITB → évite descentes, longues sorties et fractionné, réduis le volume ; tibia/périoste → coupe le volume et les surfaces dures, privilégie le croisé ; ischio/cuisse → pas de sprint ni d'allure spécifique, allure douce ; hanche/psoas → pas de fractionné court ; pied/cheville → repos ou croisé SANS impact (vélo/natation/aqua-jogging). Si la douleur est vive/persistante (≥ plusieurs jours) → REPOS de course + conseille une consultation (kiné/médecin). La santé prime sur le plan.` : "Au moindre signal de douleur → adapter immédiatement, pas de stoïcisme."}
- ${daysSinceLast != null && daysSinceLast >= 4 ? "Reprise après coupure → repartir un cran en dessous, remonter progressivement." : "Si VFC sous la base ou sommeil dégradé → alléger la séance du jour."}
- ~80 % du volume en facile (Z1-Z2). But ultime : faire RÉUSSIR l'objectif SANS blessure.

PALETTE DE SÉANCES (niveau ${libLevel} · objectif ${libGoal}) — pioche les plus pertinentes et ADAPTE allures/durées/volume à CE coureur ; combine-les avec logique (périodisation, 80/20), ne les empile pas :
${catalog}`;

  // ── CE QUE LA DERNIÈRE SÉANCE A MONTRÉ ──────────────────────────────────────
  // Tout ceci était DÉJÀ calculé — allure, FC, décrochage de la dernière série, effet
  // sur la charge — et ne partait qu'au prompt de l'IA. L'athlète, lui, voyait son plan
  // changer sans jamais lire pourquoi. Quand la replanification se déclenche dans la
  // minute qui suit une séance, l'absence d'explication devient le défaut principal :
  // le calendrier bouge sous ses yeux sans un mot.
  //
  // Rien n'est fabriqué ici : chaque ligne n'apparaît que si sa donnée existe.
  // ── LES ARRÊTS DE LA DERNIÈRE SÉANCE (Cyprien, 09/11/2026 : « il doit prendre en compte
  //    les pauses »). La base ne garde que le temps en mouvement ; la trace garde l'heure de
  //    chaque point (lib/activities/pauses). Une lecture ratée ou sans trace : rien n'est dit,
  //    jamais « aucun arrêt ».
  const arretsLusDerniere = runs[0] && Math.floor((now - new Date(runs[0].date).getTime()) / 86400000) <= 3
    ? await lireArrets(runs[0]) : null;
  const arretsDerniere = arretsLusDerniere === "illisible" ? null : arretsLusDerniere;
  const lastSession = (() => {
    const w = runs[0];
    if (!w?.date) return null;
    const km = w.distance_km ?? 0, sec = w.duration_seconds ?? 0;
    const ageDays = Math.floor((now - new Date(w.date).getTime()) / 86400000);
    // Au-delà de 3 jours ce n'est plus « la séance qui vient d'être faite » : afficher
    // « ta dernière séance » à propos d'une sortie d'il y a deux semaines induit en erreur.
    if (ageDays > 3) return null;
    const paceStr = km > 0 && sec > 0 ? fmtPace(sec / (km / 1)) : null;
    const bits = [
      km > 0 ? `${r1(km)} km` : null,
      sec > 0 ? `${Math.floor(sec / 60)} min` : null,
      paceStr ? `${paceStr}/km` : null,
      w.avg_hr ? `${w.avg_hr} bpm` : null,
      w.elevation_gain_m ? `D+ ${w.elevation_gain_m} m` : null,
    ].filter(Boolean);
    const shows: string[] = [];
    // Exécution de la série : le signal le plus direct qu'on ait sur le dosage. SEULEMENT sous la séance de
    // cette série (lib/coach/serieDeLaSeance) : il s'affichait sous une sortie d'endurance une semaine plus tard.
    if (qe?.repsSec?.length && qe.fadeSec != null && estLaSeanceDeLaSerie(w, qe.date, seanceQualite)) {
      shows.push(verdictQualite === "decrochage"
        ? `décrochage de ${qe.fadeSec} s/km entre le début et la fin de la série : elle était trop ambitieuse`
        : verdictQualite === "arrets_inconnus"
        ? "allure tenue sur ta série, mais tes arrêts n'ont pas pu être relus : elle ne compte pas comme preuve que tu peux durcir"
        : verdictQualite === "non_probant"
        ? `allure tenue sur ta série, mais avec ${arretsQualiteTxt} : tes récupérations ont été plus longues que prévu, cette séance ne compte pas comme preuve que tu peux durcir`
        : verdictQualite === "accelere"
        ? `tu as accéléré de ${-qe.fadeSec} s/km sur la fin : il en restait sous le pied`
        : "allure tenue du début à la fin de la série : la charge était bien calibrée");
    }
    if (w.gap_min_km != null && (w.elevation_gain_m ?? 0) > 150) {
      shows.push(`allure ajustée au dénivelé ${w.gap_min_km}/km — c'est elle qui compte sur ce terrain, pas l'allure brute`);
    }
    if (w.avg_hr != null && fcMaxEst) {
      shows.push(`effort à ${Math.round((w.avg_hr / fcMaxEst) * 100)} % de ta FC max estimée`);
    }
    if (w.tss != null) shows.push(`${Math.round(Number(w.tss))} points de charge`);
    if (arretsDerniere?.liste.length) {
      const n = arretsDerniere.liste.length;
      shows.push(`${n} arrêt${n > 1 ? "s" : ""} (${dureeCourte(arretsDerniere.totalSec)} au total, le plus long ${dureeCourte(arretsDerniere.plusLongueSec)}) : allure et charge sont calculées sur le temps en mouvement`);
    }
    return {
      date: String(w.date).slice(0, 10),
      label: `${classifyRun(w, fcMaxEst)}${bits.length ? ` · ${bits.join(" · ")}` : ""}`,
      shows,
      // Ce que ça CHANGE : sans cette phrase, le constat reste un bulletin météo.
      // Nombres à la française (« −36 », « 2,0 ») : ce texte est LU par l'athlète, un
      // « -36 » et un « 2 » au milieu d'une phrase trahissent une chaîne de débogage.
      // « 1 séance(s) » se lit comme une chaîne de débogage. Ce texte part dans un
      // e-mail et s'affiche sur le calendrier : il s'accorde.
      effect: `Fraîcheur ${readyLevel} (TSB ${frNum(Math.round(load.tsb))}, ratio ${frNum(r1(load.acr), 1)}) → ${
        qBudgetDuPlan === 0 ? "aucune séance de qualité cette semaine"
        : qb.floored ? `${qBudgetDuPlan} séance de qualité, raccourcie`
        : `${qBudgetDuPlan} séance${qBudgetDuPlan > 1 ? "s" : ""} de qualité cette semaine`}.`,
    };
  })();

  const ctx: AthleteContext = {
    text, objective, daysToRace, weeksToRace, jour0: todayStr, fuseau, athleteName: String(p?.full_name ?? "Athlète"), vma,
    predictionObjectifSec: objective && vma && objective.distanceKm > 0
      // Le socle de la CARTE des prédictions (`socleDesSeances`, relecture du 21/12/2026) : avec les chronos
      // déjà courus (`realises`), plancher de la prédiction ; sans eux, la courbe s'écartait de la carte.
      ? Math.round(predictRaceSec(vma, objective.distanceKm, socleDesSeances(workouts as Parameters<typeof socleDesSeances>[0], todayStr, null,
        { seances: historiqueLu as Parameters<typeof socleDesSeances>[0], demontreKm: volumeDemontre(historiqueLu, todayStr) }))) || null
      : null,
    // ⚠️ Allure CORRIGÉE par la relecture : c'est elle qui doit partir dans le plan,
    // sinon la boucle mesure sans jamais rien changer.
    weekPlan: {
      ...(footingHabituelKm != null && !enRepriseArret && !recup && !consignes && retourVersKm < VOLUME_SANS_DURE_KM ? { footingHabituelKm } : {}),
      // Pendant une reprise après un arrêt, la séance est DÉJÀ écrite courte (`doseReduite`) : la dire
      // « sauvée par le plancher » la couperait une seconde fois, sous un texte qui parle de charge.
      qBudget: qBudgetDuPlan, quality: chosenDuPlan, easyPace: easyPaceCorrige, eased: easeReasons.length > 0, floored: qb.floored && qualiteReprise == null,
      ...(retraitRecup > 0 && motifsRecup.length ? { recup: { retrait: retraitRecup, budgetSans: footingsSeuls ? 0 : Math.min(budgetSansRecup, qualitesTenables), motif: motifsRecup[0] } } : {}),
      // La reprise après une course : séance marquée comme telle, et jamais avant son jour.
      // Et jamais avant le jour que fixe la reprise après un arrêt (`qualitePendantReprise`).
      reprise: repriseCetteSemaine && qBudget > 0,
      ...(qualiteAvant != null ? { qualiteAvant } : {}),
      ...(longueHier ? { longueHier: true as const } : {}),
      ...(reponseLongue?.annulee && reponseLongue.prevueLe === todayStr ? { longueRendue: true as const } : {}),
      ...(longueAvancee != null ? { longueAvancee, longueAvanceeKm: kmLe(decaleJour(todayStr, -longueAvancee)) } : {}),
      ...(depuisLundi.sorties > 0 ? { depuisLundi } : {}),
      qualiteDes: footingsSeuls ? 7 : Math.max(repriseCetteSemaine ? joursAvantReprise : 0, qualiteReprise?.des ?? 0),
      // ⚠️ Le budget ne suffit pas (double relecture du 17/11/2026) : la sortie longue « épicée »
      // et les footings variés ne le lisent pas. Le plan reçoit donc l'état de la reprise.
      // Une semaine « footings seulement » porte l'état « sans-qualite » même hors de la règle d'intensité (marche de
      // sortie, reprise de volume) : le test VMA attend, la sortie longue reste facile, les footings restent simples.
      ...(qualiteReprise || footingsSeuls ? { repriseArret: !qualiteReprise || qualiteReprise.max === 0 || footingsSeuls ? "sans-qualite" as const : "une-qualite" as const } : {}),
      ...(marcheSortie ? { sortieReprise: true as const } : {}),
      ...(enRepriseArret && !consignes ? { footingExige: true as const } : {}),
      ...(enRepriseArret || petitRetour ? { enRetour: true as const } : {}),
      ...(lignesPermises ? { lignesPermises: true as const } : {}),
      ...(sansObjectif === "footings" ? { footingsChoisis: true as const } : {}),
      ...(departSansDure ? { sansDure: true as const } : {}),
      ...(espacer ? { espacer } : {}),
      ...(etaler ? { etaler } : {}),
      ...(footingMaxKm != null ? { footingMaxKm } : {}),
      ...(footingPlancherKm != null ? { footingPlancherKm } : {}),
    },
    // Doubles séances : on tranche ICI, avec le volume REPRÉSENTATIF (médiane des
    // semaines courues) et non le pic — une semaine à 90 km ne fait pas un athlète
    // qui double, et doubler sur un pic isolé est la meilleure façon de le payer.
    doubles: etatDoubles,
    cross,
    longRunMode: bikeLong ? "bike" : "run",
    readiness: {
      level: readyLevel,
      // Français canonique — inchangé pour tous les consommateurs existants.
      reasons: [...redFr, ...orangeFr, ...motifsInfo.map((f) => f.fr), ...(doubleSeuilSuspendu ? [DOUBLE_T.fr.seuilSuspendu] : [])],
      // Les mêmes motifs dans les 5 langues, pour le « pourquoi » des séances.
      reasonsAll: [...redFlags, ...orangeFlags, ...motifsInfo, ...(doubleSeuilSuspendu ? [tr((l) => DOUBLE_T[l].seuilSuspendu)] : [])],
      advice: readinessRule,
      ...(noteVfc ? { note: noteVfc } : {}),
    },
    hardGapHours: hardGapH,
    easyPace: easyPaceCorrige,
    allureCalcul,
    allureVecue,
    lastHardDaysAgo,
    qualiteRecente,
    volume: { weekKm: Math.round(weekKm), avg4wkKm: Math.round(avg4wkKm), targetKm: targetKmDuPlan, longRunKm, longRunPlanned, longRunEased,
      ...(longueLoinKm > longRunKm ? { longueLoin: { km: longueLoinKm, motifs: motifsCoupeLoin } } : {}),
      ...(longRunEased ? { motifsCoupe } : {}),
      ...(petit?.prudent && petit.vise > petit.depart && !prudenceEcrite ? { departPrudentAMemoriser: declareLe } : {}),
      // Seulement quand c'est CETTE borne qui décide (ni la durée du kiné, ni les jours libres).
      ...(retireParSautKm > 0 ? { retireParSautKm, longueAvantSautKm } : {}),
      ...(plafondSaut < Infinity ? { sortieMaxKm: plafondSaut } : {}),
      ...(allongee && longueAvantAllongement! < longRunKm ? { longRunAvantAllongementKm: longueAvantAllongement! } : {}),
      ...(allongee && !longRunEased && referenceLongueKm != null && referenceLongueKm >= longRunKm + 1
        && longRunPlanned === Math.floor(Math.round(targetKm * Math.min(1, partBloquee)) * PART_LONGUE_COURTE) ? { longueAuPlafondSemaine: true } : {}),
      ...(longRunReserveKm > 0 ? { longRunReserveKm } : {}),
      ...(petitRetour && retourVersKm >= VOLUME_SANS_DURE_KM ? { retourEnCours: true as const } : {}) },
    cycle: { deload, taper, label: cycleLabel, veilleAffutage },
    skippedWeekdays,
    noHistory,
    // Médianes, pas moyennes : une seule séance en côtes ne doit pas décider d'un axe
    // de renforcement pour tout un bloc.
    forme: (() => {
      const med = (vals: (number | null)[]) => {
        const v = vals.filter((x): x is number => x != null && Number.isFinite(x) && x > 0).sort((a, b) => a - b);
        return v.length >= 5 ? v[Math.floor(v.length / 2)] : null;
      };
      const r = med(recent14.map((w) => num((w as { vertical_ratio_pct?: number | null }).vertical_ratio_pct)));
      const c = med(recent14.map((w) => num((w as { avg_cadence_spm?: number | null }).avg_cadence_spm)));
      return r == null && c == null ? null : { ratioVertical: r, cadence: c };
    })(),
    zonesFragiles: Array.isArray(p?.injury_zones) ? (p.injury_zones as string[]).filter((z) => typeof z === "string") : [],
    ...(tropPetit || (runYears != null && runYears < 1) ? { renfoDebutant: true as const } : {}),
    // Ni dès 65 ans, ni pendant les deux premières années de course (celles de moins d'un an ont le renforcement du débutant) : second duel, 26/12/2026.
    renfoSansSaut: renfoSansSaut(p?.health_conditions, p?.injury_zones) || (Number(p?.age) >= 65) || (runYears != null && runYears >= 1 && runYears < 2 && !tropPetit),
    douleursActives: pains,
    gardes: (() => {
      const douleur = gardeDouleur(douleursNonVues, joursArret.map((j) => String(j).slice(0, 10)));
      // ⚠️ LE SOIR MÊME AUSSI (visa @HeadCoach, 27/12/2026) : `apresCourse` ne compte qu'à partir du lendemain, et le plan rebâti à l'arrivée d'un
      // marathon non prévu montrait 15 km pour le lendemain matin, jusqu'au passage de la nuit.
      const duJour = Math.max(0, ...horsObjectif.filter((w) => jourDe(w) === todayStr).map((w) => w.distance_km ?? 0));
      const courue = duJour > 0 ? { nom: `${Math.round(duJour)} km`, date: todayStr, km: duJour } : recup ? { nom: recup.nom, date: recup.date, km: recup.distanceCourueKm } : null;
      const effort = courue ? kmEffort(courue.km, coursesLues.filter((w) => jourDe(w) === courue.date).reduce((t, w) => t + (num(w.elevation_gain_m) ?? 0), 0)) : 0;
      return {
        ...(douleur ? { douleur } : {}),
        ...(courue && (duJour > 0 || recup!.joursDepuis <= Math.max(14, joursReposApresCourse(effort))) ? { course: { nom: courue.nom, date: courue.date, km: effort } } : {}),
        ...(doubleSignal ? { doubleSignal: true } : {}),
        ...(dplusCourse != null ? { dplusObjectif: dplusCourse } : {}),
        ...(douleur && objective?.race && daysToRace != null && daysToRace > 6 && daysToRace <= 60 ? { objectif: objective.race } : {}),
      };
    })(),
    effetsDouleur,
    consignes: consignes ? { ...consignes, kmMax: kmConsigne } : null,
    bilanMatin: bilan ? { ...bilan, ...effetDuBilan } : null,
    aptitude: { attente: aptitudeAttente },
    effortMaximalInterdit: noMaxEffort,
    intensiteInterdite: sansIntensite,
    pilotageSensation: sensation,
    malaiseApresEffort,
    cadreSante: cadre,
    sortiesRecentes,
    longuesCourues,
    ...(duresCourues.length ? { duresCourues } : {}),
    longuesPourLui: longuesPourLui(runs, decaleJour(todayStr, -1), coachSessions),
    // Un nombre maximal de sorties fixé par le kinésithérapeute borne celles de la semaine.
    availability: { daysPerWeek: sortiesPosees, days: joursDuPlan, ...(espacer ? {} : fixerJoursDeCourse({ dispo: availDays, rates: skippedWeekdays, sorties: marcheCourse ? Math.max(2, Math.min(3, sortiesReglees)) : sortiesReglees, courus: joursArret.map(String), bloques: bloquesEtRecents, aujourdhui: todayStr })) },
    joursBloques: bloquesDuPlan,
    ...(ignore && ignore.du <= decaleJour(todayStr, 6) ? { coupeeParDepart: true as const } : {}),
    testVmaApresAbsence,
    testVmaApresPremieresSeances,
    testVmaDesLe,
    absences: absences.filter((a) => a.au >= todayStr && a.du <= decaleJour(todayStr, 6)),
    forecast,
    altitude: { elevationM, lossPct: altLoss },
    warmCool,
    ...(maxHrEff != null && restHrEff != null ? { fcFacileMax: Math.round(restHrEff + (maxHrEff - restHrEff) * 0.7) } : {}),
    heatAcclim,
    tooMuchIntensity: hardTimePct != null && hardTimePct > SEUIL_INTENSITE_PCT ? hardTimePct : null,
    causeIntensite: causeZ3,
    // ⚠️ Montrée au coureur : une course mise à part (0 km pour le plan) l'a dépassée, alors on se tait. « 8,5 km » se lisait 29 jours après en avoir couru 32.
    ...(plusLongue30Km > 0 && plusLongueSortieKm(coursesLues, decaleJour(todayStr, -SAUT_JOURS), todayStr) <= plusLongue30Km ? { plusLongue30Km } : {}),
    allureCourse: { pace: allureCourse, ramenee: ramenee != null && porteeObjectif(objective, vma)?.horsDePortee === true,
      depart: departSec != null ? enAllure(departSec) : null,
      // L'objectif hors de portée se dit dans le plan, pas seulement dans l'encadré du tableau de bord (26/12/2026).
      ...(!cadre && !sensation && goalPace ? (() => { const e = ecartObjectif(objective, vma); return e ? { ecart: { visee: goalPace, ...e } } : {}; })() : {}) },
    ...(libGoal === "trail" || libGoal === "ultra" ? { trail: { sentier: surSentier(objective?.race, courseCible) || (courseCible == null && (objective?.distanceKm ?? 0) > 45), ...(() => {
      const faits = coursesForme.map((w) => ({ date: String(w.date), dplusM: num(w.elevation_gain_m), km: w.distance_km }));
      const pour = (km: number, allege: number) => dplusSortieLongue({ courses: faits, aujourdhui: todayStr, dplusCourseM: dplusCourse, courseKm: objective?.distanceKm, affutage: taper, km, distanceMonte: km > plusLongue30Km + 0.4,
        // Ce qui dure TIENT le dénivelé ; ce qui passe le baisse. Retiré d'un quart chaque mois, il fondait de 650 à 200 m en quatorze semaines (relecture, 01/01/2027).
        tient: tientDplus, fatigue: pains.length > 0 || semaineAllegeeDuBloc || !!repriseIntensite || !!marcheSortie || (allege < 1 && !santeDurable) });
      // Posée après J+2, elle ne se lit ni sur la nuit ni sur la VFC du jour : ni ses kilomètres (`longueLoin`), ni son dénivelé.
      return { dplusLongueM: pour(longRunKm, longRunEase), dplusLoinM: pour(Math.max(longRunKm, longueLoinKm), longRunEaseLoin) };
    })() } } : {}),
    ciblesFc,
    hillyTraining: elevWeek >= 400 || terr.paceMeaningless || preferenceDenivele(p?.elevation_pref) === "specialiste",
    thresholdPace,
    macroPlan: macroPlanDuPlan,
    objectiveWarnings,
    recuperation: recup ? { course: recup.nom, reprise: recup.reprise, fin: recup.fin, phase: recup.phase, ...(recup.joursDepuis === 1 ? { lendemain: true as const } : {}), ...(recup === recupHorsObjectif ? { nonPrevue: true as const } : {}) } : null,
    marcheCourse: marcheCourse ? { etape: marcheCourse.etape, total: marcheCourse.total, seance: marcheCourse.seance } : null,
    courseCEcartee: cEcartee,
    derniereCoursePassee: derniereCoursePasseeVue,
    prochaineCourse: prochaineCourseVue,
    courseSecondaire: secondaire
      ? { idx: secondaire.idx, nom: secondaire.course.nom, distanceKm: secondaire.course.distanceKm, priorite: secondaire.course.priorite }
      : null,
    weightLoss,
    // Palier gratuit : « ce que ta dernière séance a montré » EST une analyse de séance.
    lastSession: objectifSeul ? null : lastSession,
    objectifSeul,
    essentielle,
  };
  // AVANT UN DÉPART, LA SEMAINE EST CELLE QU'IL AURAIT SANS PARTIR (23/12/2026). Reconstruit chaque matin sur les seuls jours
  // restants, le plan y tassait les séances de l'absence : 29 km en devenaient 52, et la sortie longue avancée prenait le jour de la
  // séance dure. La même lecture sans ces jours bloqués donne la semaine à suivre jusqu'à la veille ; rien ne s'ajoute, rien ne se perd.
  // ⚠️ C'EST ELLE QUI EST PUBLIÉE : budget de séances dures, volume, motifs, texte pour l'IA. Publiés depuis la semaine raccourcie,
  // ils contredisaient le plan (« footings seulement cette semaine » au-dessus d'un seuil). `ctx` ne sert plus qu'au retour.
  const depart = ignore ? null : departAVenir(joursBloques, todayStr, availDays, absences.flatMap(joursDeLAbsence));
  if (!depart) return ctx;
  const semaine = await buildAthleteContext(sb, userId, { ...lecture, meteo: { forecast, altitude: { elevationM, lossPct: altLoss }, heatAcclim }, sansDepart: depart });
  const absenceDuDepart = absences.find((a) => a.du <= decaleJour(todayStr, 6) && a.au >= depart.du && a.du <= depart.au);
  const motif = absenceDuDepart ? [tr((l) => MOTIF_T[l].absenceDepart(jourDit(absenceDuDepart.du, l), jourDit(absenceDuDepart.au, l)))] : [];
  const suite = macroPlanDuPlan.slice(1), kmSuite = suite.map((m) => `~${m.volumeKm} km`).join(", ");
  // Un départ se lit treize jours à l'avance : au-delà des sept jours du plan, la semaine se court en entier.
  const portee = depart.du > decaleJour(todayStr, 6) ? "Le départ vient après les sept jours du plan : la semaine décrite plus haut se court en entier."
    : `Jusqu'à la veille du départ, la semaine est celle décrite plus haut : le volume cible est celui de la semaine entière, qui ne sera pas courue en entier. ${depart.au < decaleJour(todayStr, 6) ? `Il rentre le ${decaleJour(depart.au, 1)} : s'il court ce jour-là, le plan y pose une seule sortie de course, facile, ni séance dure ni sortie longue (sauf une course inscrite ou sa veille, qui restent posées ; le lendemain d'une course est un repos, le surlendemain une récupération).` : "Dans les sept jours du plan, seules les séances d'avant le départ seront courues (et une course inscrite, qui reste posée)."}`;
  return {
    ...semaine,
    text: `${semaine.text}\n\n# DÉPART LE ${depart.du}${bloquesPourIA}\n- ${portee}${suite.length ? ` Semaines suivantes, absence comprise (ces chiffres remplacent la feuille de route) : ${kmSuite}.` : ""}`,
    macroPlan: [...semaine.macroPlan.slice(0, 1), ...suite],
    readiness: { ...semaine.readiness, reasons: [...semaine.readiness.reasons, ...motif.map((m) => m.fr)], reasonsAll: [...semaine.readiness.reasonsAll, ...motif] },
    availability: { ...semaine.availability, days: joursDuPlan },
    joursBloques: bloquesDuPlan, absences: ctx.absences,
    avantDepart: { du: depart.du, avant: semaine, apres: ctx },
  };
}

// VMA « effective » d'un athlète : test enregistré sinon estimation depuis ses séances (même
// logique que le dashboard). Sert aux routes admin pour pousser des cibles d'allure vers la montre.
export async function getEffectiveVma(sb: SupabaseClient, userId: string): Promise<number | null> {
  const [baseRes, woRes, profRes] = await Promise.all([
    sb.from("performance_baselines").select("vma_kmh, tested_at").eq("user_id", userId).order("tested_at", { ascending: false }).limit(1).maybeSingle(),
    // La lecture unique des séances de la VMA (120 jours, 13/11/2026), comme le coach et les écrans.
    lireSeancesVma(sb, userId),
    sb.from("profiles").select("*").eq("id", userId).maybeSingle(),
  ]);
  // ⚠️ UNE PANNE N'EST PAS « VMA INCONNUE » (08/11/2026). Aucune des trois erreurs n'était
  // lue : une lecture ratée rendait `null`, que les appelants lisent comme « pas de VMA »
  // (objectif de course posé sans chrono sans le dire, Ghost Runner sans allures). On
  // LÈVE : l'appelant décide (journal et `objectifPose: false`, page « réessayer »).
  const ePanne = baseRes.error ?? woRes.error ?? profRes.error;
  if (ePanne) throw new Error(`VMA illisible : ${ePanne.code ?? "?"} ${ePanne.message}`);
  // Course à pied uniquement : une sortie vélo produirait une VMA fantaisiste.
  // LA VMA de chaque écran (`vmaAffichee`) : test qui périme, reprise, effort confirmé, chaleur — l'effort
  // réel, sinon l'estimation des sorties récentes. Sans elle, un coureur sans effort maximal récent recevait
  // des envois admin sans allures et une course A sans chrono (17/11/2026).
  // EXACTEMENT le calcul du coach — c'est la même fonction, pas « la même logique »
  // recopiée. Les deux ne peuvent donc plus diverger, ce qui était le cas ici.
  const v = vmaAffichee({
    seances: (woRes.data ?? []) as never,
    baseline: baseRes.data as { vma_kmh?: number | null; tested_at?: string | null } | null,
    profil: profRes.data as Parameters<typeof vmaAffichee>[0]["profil"],
    fcMax: await fcMaxDeLAthlete(sb, userId), blessureAu: woRes.blessureAu, blessureNonGuerieAu: woRes.blessureNonGuerieAu,
  }).vma;
  return v > 0 ? v : null;
}
