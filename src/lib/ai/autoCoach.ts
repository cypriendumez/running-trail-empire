// ─────────────────────────────────────────────────────────────────────────────
//  COACH AUTONOME — « l'IA qui s'occupe de tout »
//  Chaque nuit, pour CHAQUE athlète : on reconstruit son contexte complet (forme,
//  charge, sommeil, VFC, santé, objectif, périodisation) et on republie un plan
//  glissant de 7 jours dans son calendrier + sur sa montre. Aucune intervention
//  du coach n'est requise ; il consulte, il ne pilote pas.
//
//  Déterministe (pas d'appel LLM) → fiable pour un cron qui tourne sans surveillance.
// ─────────────────────────────────────────────────────────────────────────────
import { courueHier, pourquoiPersonnels } from "@/lib/coach/pourquoiPerso";
import { cibleAffichee, DETAIL_MAX } from "@/lib/coach/consignesPlan";
import { coutQualiteKm } from "@/lib/coach/coutSeance";
import { lignesRetireesParDouleur, lignesRetireesParReprise } from "@/lib/coach/footings";
import { duretePrevue, ecartJours, porteeNuitTardive } from "@/lib/coach/recuperation";
import type { SupabaseClient } from "@supabase/supabase-js";
import { buildAthleteContext } from "@/lib/ai/coachContext";
import { buildWeekPlan, apresLongueDeclaree, lendemainDeLongue, kmSortieLonguePosee, consignesSurPlan, avecCourseCEcartee, planALaSensation, CONFIRMED_DAYS, type PlanDay } from "@/lib/ai/autoPlan";
import { TYPE_APTITUDE, lireAptitude, avisAttenduAvecProfil } from "@/lib/health/aptitude";
import { effortMaximalInterdit, pilotageSensation } from "@/lib/health/effortMaximal";
import { effetPose, estDurePosee, estQualitePrescrite, qualitesPosees } from "@/lib/coach/qualiteRecente";
import { recalageDeLaNuit } from "@/lib/coach/planDuMatin";
import { alertesDuCoach, heureDe, marquesDe } from "@/lib/coach/alertesCoach";
import { avecPointDeLaSemaine, TYPE_COURBE_OBJECTIF } from "@/lib/coach/courbeObjectif";
import { pushIntervalsWorkout, supprimerIntervalsWorkout, retirerSeancesCoachDesJours, retirerDefisDesJours, buildWorkoutDescription, motifSansMontre, fcMaxMontre, ensureRunThresholdPace, litMontre } from "@/lib/watch/intervals";
import { avecFcMaxMontre } from "@/lib/coach/fcCible";
import { configurationGarmin } from "@/lib/garmin/oauth";
import { envoyerPlanGarmin } from "@/lib/garmin/plan";
import { seanceGarminDe, testVmaGarmin } from "@/lib/garmin/seance";
import { profilPeut, lectureDuCoach, rappelPremiumPour, COLONNES_ACCES } from "@/lib/billing/access";
import { actualiserRappelPremium, type IssueRappel } from "@/lib/ai/rappelPremiumServeur";
import { identifiantsDe, identifiantsDePaire } from "@/lib/intervals/identifiants";
import { aujourdhui, FUSEAU_DEFAUT, instantDuJour } from "@/lib/time/fuseau";
import { fuseauDuCoureur } from "@/lib/time/fuseauCoureur";
import { estAdmin } from "@/lib/admin/acces";
import { normLang } from "@/lib/i18n/base";
import { relireSemaine } from "@/lib/ai/relectureServeur";
import { accordIADuCompte } from "@/lib/ai/accordIA";
import { appliquerAjustements, TYPE_AJUSTEMENTS, type AjustementApplique } from "@/lib/coach/ajustementApplique";
import { appliquerConseils } from "@/lib/ai/relectureSemaine";
import { programmeMarcheCourse, FENETRE_JOURS as FENETRE_MARCHE_COURSE, type ProgrammeMarcheCourse } from "@/lib/coach/marcheCourse";
import { isRun } from "@/lib/intervals/sport";
import { decaleJour } from "@/lib/streak/compute";
import { reecritureLue, type SeanceEcrite } from "@/lib/coach/planNotifie";
import { journaliserEchec, journaliserEchecUneFois, causeStable } from "@/lib/journal/echecServeur";
import { estErreurTransitoire } from "@/lib/cron/transitoire";
import { estCoupureReseau } from "@/lib/intervals/limite";
import { testVmaAttendLaReprise, testVmaAttendLaDouleur, testVmaAttendLeKine, testVmaAttendUneSortieLibre, testVmaAttendLaCourseAutour } from "@/lib/health/testVmaAEviter";
import { TYPE_TEST_VMA_DEMANDE, jourDeLaDemande, jourVouluDe, demandeEnCours, placerTestVma, testVmaPasAvant, DURES, TEST_VMA_REFAIT, TEST_VMA_MONTRE } from "@/lib/coach/testVmaDemande";

type Admin = SupabaseClient;

// ── SÉANCE « TEST VMA » ───────────────────────────────────────────────────────
// Tant qu'aucune VMA n'a été MESURÉE (aucune ligne performance_baselines), le coach ne
// prescrit RIEN d'autre : une seule séance, le test 6 min, que l'athlète fait quand il
// veut (montre ou téléphone via « Enregistrer »). La distance des 6 min donne sa VMA
// (voir vmaFrom6min) et débloque le plan complet. Le FR est canonique (la montre et
// l'analyse le lisent) ; l'affichage traduit via `i18n`.
const TEST_VMA = {
  fr: { title: "Test VMA (6 min)", subtitle: "Échauffe-toi 15 min en footing facile, puis cours 6 min À FOND (l'allure la plus rapide que tu tiens), sur du plat — une piste est idéale. Retour au calme 10 min. Relève la distance des 6 min : elle donne ta VMA et débloque ton plan.", why: "Ta VMA calibre TOUTES tes allures, tes zones et ton coaching. Une seule séance, et tout le reste s'ajuste à toi. Tant qu'elle n'est pas mesurée, aucune autre séance n'est prescrite.", tags: ["Test", "VMA"] },
  en: { title: "vVO2max test (6 min)", subtitle: "Warm up 15 min easy, then run 6 min ALL OUT (the fastest pace you can hold), on flat ground — a track is ideal. Cool down 10 min. Record the distance of the 6 min: it sets your VMA and unlocks your plan.", why: "Your VMA calibrates ALL your paces, zones and coaching. One session, and everything adjusts to you. Until it's measured, no other session is prescribed.", tags: ["Test", "VMA"] },
  de: { title: "VMA-Test (6 Min)", subtitle: "15 Min locker einlaufen, dann 6 Min VOLL (schnellstes haltbares Tempo), flach — eine Bahn ist ideal. 10 Min auslaufen. Notiere die Distanz der 6 Min: Sie ergibt deine VMA und schaltet deinen Plan frei.", why: "Deine VMA kalibriert ALLE Paces, Zonen und das Coaching. Eine Einheit, und alles passt sich dir an. Bis sie gemessen ist, wird keine andere Einheit vorgegeben.", tags: ["Test", "VMA"] },
  es: { title: "Test de VMA (6 min)", subtitle: "Calienta 15 min suave, luego corre 6 min A TOPE (el ritmo más rápido que aguantes), en llano — una pista es ideal. Vuelta a la calma 10 min. Anota la distancia de los 6 min: da tu VMA y desbloquea tu plan.", why: "Tu VMA calibra TODOS tus ritmos, zonas y el coaching. Una sesión, y todo se ajusta a ti. Hasta medirla, no se prescribe ninguna otra sesión.", tags: ["Test", "VMA"] },
  pt: { title: "Teste de VMA (6 min)", subtitle: "Aquece 15 min leve, depois corre 6 min NO MÁXIMO (o ritmo mais rápido que aguentas), em plano — uma pista é ideal. Volta à calma 10 min. Regista a distância dos 6 min: dá a tua VMA e desbloqueia o teu plano.", why: "A tua VMA calibra TODOS os teus ritmos, zonas e o coaching. Uma sessão, e tudo se ajusta a ti. Até ser medida, nenhuma outra sessão é prescrita.", tags: ["Test", "VMA"] },
} as const;

/**
 * EN ATTENDANT LE TEST (29/12/2026) : quand le test est repoussé (fatigue du jour, lendemain d'une séance dure), les jours d'ici là
 * restaient VIDES au calendrier, sans explication. ⚠️ Du repos, JAMAIS un footing proposé (relecture du 30/12/2026) : couru un peu vite, il
 * compte comme une séance dure et repousse le test au lendemain, chaque jour ; et une nuit rouge reçue après 5 h ne réécrit pas la ligne.
 * Ni « demain » ni date dans le texte : le test peut encore bouger.
 */
const EN_ATTENDANT_TEST = {
  fr: { title: "Repos", subtitle: "Repos, pour retrouver de bonnes jambes.", why: "Le test VMA se court reposé. Ton coach te le garde pour un jour où tu es en forme.", tags: ["Repos"] },
  en: { title: "Rest", subtitle: "Rest, to get your legs fresh again.", why: "The vVO2max test needs fresh legs. Your coach is saving it for a day when you're in good shape.", tags: ["Rest"] },
  de: { title: "Ruhe", subtitle: "Ruhe, damit deine Beine wieder frisch werden.", why: "Den vVO2max-Test läufst du ausgeruht. Dein Coach hebt ihn für einen Tag auf, an dem du fit bist.", tags: ["Ruhe"] },
  es: { title: "Descanso", subtitle: "Descanso, para recuperar las piernas.", why: "El test de VAM se corre descansado. Tu entrenador te lo guarda para un día en que estés en forma.", tags: ["Descanso"] },
  pt: { title: "Descanso", subtitle: "Descanso, para recuperares as pernas.", why: "O teste de VAM corre-se descansado. O teu treinador guarda-o para um dia em que estejas em forma.", tags: ["Descanso"] },
} as const;

/** Fenêtre retirée de la montre à la fin de l'essai : le plan envoie au plus ses jours confirmés, dans 7 jours. */
export const JOURS_RETRAIT_MONTRE = 13;

/**
 * Un échec d'envoi ou de suppression sur la montre que la passe suivante réparera seule.
 *  · PAR LE STATUT : 429, 408, 502, 503, 504 (`estErreurTransitoire`) ;
 *  · une COUPURE : intervals.icu n'a pas répondu (`coupure`, posé par `estCoupureReseau`).
 * Tout le reste se journalise : 401, 403 (accès retiré), 400 (séance refusée), réponse
 * inattendue, et toute exception qui n'est pas une coupure, c'est-à-dire une erreur de code
 * (relecture du 02/12/2026 : « sans statut = passager » la rendait muette à chaque passe).
 */

export function echecMontrePassager(r: { error?: string | null; status?: number | null; coupure?: boolean }): boolean {
  if (r.coupure) return true;
  if (r.status == null || r.status === 0) return false;
  return estErreurTransitoire(r.error ?? null, r.status);
}

/**
 * Le programme marche-course de l'athlète, lu avant le verrou du test VMA : la réponse
 * « pas encore » à « Peux-tu courir 30 min sans t'arrêter ? » et ses sorties récentes, avec
 * la même règle que le contexte du coach. Colonne absente ou illisible : aucun programme
 * (on ne déduit pas un débutant d'une panne). Sorties illisibles : la première étape —
 * la réponse suffit à écarter un effort maximal.
 */
async function marcheCourseDe(admin: Admin, userId: string): Promise<ProgrammeMarcheCourse | null> {
  const { data: profil, error } = await admin.from("profiles").select("peut_courir_30min").eq("id", userId).maybeSingle();
  if (error || (profil as { peut_courir_30min?: boolean | null } | null)?.peut_courir_30min !== false) return null;
  const jour = aujourdhui(await fuseauDuCoureur(admin as unknown as SupabaseClient, userId));
  const { data: seances, error: eSeances } = await admin.from("workouts").select("date, sport").eq("user_id", userId)
    .gte("date", decaleJour(jour, -FENETRE_MARCHE_COURSE)).order("date", { ascending: false }).limit(200);
  // Une ligne au journal (une fois par jour : ce chemin repasse toutes les 2 min), plus la
  // seule console (relecture du 09/11/2026) : le repli sur la première étape reste voulu.
  if (eSeances) await journaliserEchecUneFois(admin, { source: "coach-auto", userId, message: `Sorties illisibles pour la marche-course, première étape par défaut : ${eSeances.code ?? "?"} ${causeStable(eSeances.message)}` });
  const joursCourus = ((seances ?? []) as { date: string; sport?: string | null }[])
    .filter((w) => isRun(w.sport)).map((w) => String(w.date).slice(0, 10));
  return programmeMarcheCourse({ peutCourir30: false, joursCourus, aujourdhui: jour });
}

/** Ce que l'état du coach dit d'UN plan (affiché au calendrier, au tableau de bord et dans Santé) : faux dès que le test l'a remplacé. */
const DU_PLAN_EFFACE = ["readiness", "reasons", "advice", "qBudget", "sansDure", "qualityFloored", "plannedQuality", "nextWeekQuality", "prochaineQualite", "qualiteManquee",
  "targetKm", "semaineCoupee", "longRunKm", "recuperation", "marcheCourse", "douleurEffets", "consignes", "cross", "lastSession", "nuitRecalee"] as const;

/** Une séance prévue dure. Un « Test » ne compte pas : il s'affiche chaque jour, et un footing couru à sa place n'est pas une séance dure. */
const prevueDure = (l: { data?: unknown }) => { const t = String((l.data as { sessionType?: string } | null)?.sessionType ?? ""); return t !== "Test" && DURES.has(t); };

/**
 * ⚠️ JAMAIS DE TEST LE LENDEMAIN D'UNE SÉANCE DURE (@HeadCoach, 24/12/2026). Le test du départ ne regardait pas la veille : quand un
 * vrai plan le précède (consignes du kiné finies, douleur ou reprise passée), « 6 min À FOND » tombait au lendemain d'une VMA ou
 * d'une sortie longue. Les jours durs COURUS, hier et aujourd'hui : reconnus à la fréquence cardiaque, prévus comme tels par le
 * plan, ou sortie longue faite sans plan (`sortiesLonguesCourues`). Plan illisible : dans le doute, une sortie courue est dure.
 */
async function joursDurs(admin: Admin, userId: string, jour: string, ctx: { lastHardDaysAgo?: number | null; sortiesRecentes?: readonly string[]; longuesCourues?: readonly string[]; longuesPourLui?: readonly string[] }): Promise<Set<string>> {
  const { data, error } = await admin.from("notifications").select("data")
    .eq("user_id", userId).eq("type", "coach_session").gte("data->>date", decaleJour(jour, -1)).lte("data->>date", jour);
  if (error) await journaliserEchecUneFois(admin, { source: "coach-auto", userId, message: `Séances d'hier illisibles avant le test VMA : ${error.code ?? "?"} ${causeStable(error.message)}` });
  const prevus = error ? [decaleJour(jour, -1), jour] : ((data ?? []) as { data?: { date?: string } }[]).filter(prevueDure).map((l) => String(l.data?.date ?? "").slice(0, 10));
  const dures = new Set([...prevus.filter((d) => ctx.sortiesRecentes?.includes(d)), ...(ctx.longuesCourues ?? []), ...(ctx.longuesPourLui ?? [])]);
  if (ctx.lastHardDaysAgo === 0 || ctx.lastHardDaysAgo === 1) dures.add(decaleJour(jour, -ctx.lastHardDaysAgo));
  return dures;
}

/** `premierJourSaute` : le premier jour libre ne porte pas le test (lendemain d'une séance dure, ou fatigue du jour). `dureGardee` : la séance
 *  dure prévue ce soir reste (passage après 14 h) ; jamais au lendemain d'une autre, ni un jour bloqué. */
type PlaceDuTest = { libreDes: string; premierJourSaute: boolean; jourTest: string; dureGardee: boolean };
/** LE JOUR OÙ LE TEST DU DÉPART SE POSERAIT, calculé une seule fois : les verrous (course, absence) se lisent sur CE jour. */
async function placeDuTest(admin: Admin, userId: string, jour: string, ctx: Parameters<typeof joursDurs>[3] & { joursBloques?: readonly string[] }, o: { sauteAujourdhui: boolean; dureAujourdhui: boolean }): Promise<PlaceDuTest> {
  const dures = await joursDurs(admin, userId, jour, ctx);
  // Une séance dure gardée ce soir compte comme courue : pas de test demain.
  const dureGardee = o.dureAujourdhui && !dures.has(decaleJour(jour, -1)) && !ctx.joursBloques?.includes(jour);
  if (dureGardee) dures.add(jour);
  // ⚠️ LE JOUR 0 GELÉ VAUT AUSSI POUR LE TEST (relecture du headcoach, 16/12/2026). Le test effaçait et
  // réécrivait AUJOURD'HUI même quand une séance y était déjà enregistrée : la prescription courue
  // disparaissait, et un « 6 min À FOND » tombait le soir d'une sortie. Séance enregistrée aujourd'hui,
  // ou lecture en panne (dans le doute) : on ne touche qu'à partir de DEMAIN, et le test s'y pose.
  const { data: doneToday, error: eDone } = await admin.from("workouts")
    .select("id").eq("user_id", userId).eq("date", jour).limit(1);
  if (eDone) await journaliserEchecUneFois(admin, { source: "coach-auto", userId, message: `Séances du jour illisibles, test VMA reporté à demain : ${eDone.code ?? "?"} ${causeStable(eDone.message)}` });
  // Le test attend le premier jour que le coureur n'a pas bloqué, qui ne suit pas une séance dure, et qui n'est pas un jour de fatigue.
  const libreDes = eDone != null || (doneToday?.length ?? 0) > 0 ? decaleJour(jour, 1) : jour;
  let jourTest = libreDes;
  const saute = (d: string) => dures.has(decaleJour(d, -1)) || (o.sauteAujourdhui && d === jour);
  while (ctx.joursBloques?.includes(jourTest) || saute(jourTest)) jourTest = decaleJour(jourTest, 1);
  return { libreDes, premierJourSaute: saute(libreDes), jourTest, dureGardee };
}

/**
 * LA FATIGUE DU JOUR (29/12/2026) : le test du départ ne la lisait pas, « 6 min À FOND » restait au matin d'une nuit de 4 h 50. Mêmes
 * signaux que le test redemandé (`placerTestVma`) : forme orange ou rouge, ou bilan du matin franc.
 *  · `depuis` = aujourd'hui : le test passe au lendemain ;
 *  · dès le deuxième jour de suite : le coureur reçoit son plan, allégé, et le test attend. Reposé chaque matin au lendemain, il
 *    laissait sans aucune séance celui qui dort peu ou dont la charge reste haute.
 * `actif` se lit sur les écrans (le bandeau dit pourquoi le test attend) ; les dates, au passage suivant.
 */
export type FatigueTest = { depuis: string; le: string; actif: boolean };
export function fatigueDuTest(prec: unknown, jour: string, ctx: { readiness?: { level: string } | null; bilanMatin?: { allege?: boolean } | null }): FatigueTest | null {
  const p = prec as Partial<FatigueTest> | null | undefined;
  const suite = typeof p?.depuis === "string" && typeof p.le === "string" && p.le >= decaleJour(jour, -1) && p.le <= jour ? { depuis: p.depuis, le: p.le } : null;
  if (["orange", "rouge"].includes(ctx.readiness?.level ?? "") || ctx.bilanMatin?.allege) return { depuis: suite?.depuis ?? jour, le: jour, actif: true };
  // Avant l'arrivée de la nuit (vers 5 h), rien ne dit encore la fatigue : le souvenir de la veille reste, sinon le compte repartait de zéro.
  return suite ? { ...suite, actif: false } : null;
}

/** La VFC ou le sommeil de CE jour est-il en base ? */
async function nuitDuJour(admin: Admin, userId: string, jour: string) {
  const [vfc, sommeil] = await Promise.all([
    admin.from("hrv_data").select("date").eq("user_id", userId).eq("date", jour).limit(1),
    admin.from("sleep_data").select("date").eq("user_id", userId).eq("date", jour).limit(1),
  ]);
  const error = vfc.error ?? sommeil.error;
  if (error) await journaliserEchecUneFois(admin, { source: "coach-auto", userId, message: `Nuit du jour illisible avant le test VMA : ${error.code ?? "?"} ${causeStable(error.message)}` });
  return { recue: !!(vfc.data?.length || sommeil.data?.length), error };
}

/**
 * Prescrit UNIQUEMENT le test VMA : purge le plan à venir, pose la séance test du jour (demain si
 * une séance est déjà enregistrée aujourd'hui ; jamais le lendemain d'une séance dure),
 * la pousse sur la montre (séance libre, sans allure cible — c'est un effort maximal).
 */
async function prescrireTestVma(admin: Admin, opts: { userId: string; athleteId?: string | null; apiKey?: string | null; pushToWatch?: boolean; jour: string; joursBloques?: readonly string[]; place: PlaceDuTest; fatigue: FatigueTest | null; premium: boolean; fuseau: string }): Promise<AutoResult> {
  const { userId } = opts;
  const today = opts.jour;
  const T = TEST_VMA.fr;

  // Le test se pose AUJOURD'HUI et remplace tout le plan à venir : tant que la VMA n'est
  // pas mesurée, il ne doit exister aucune autre séance. Même règle que la purge du plan
  // normal — si elle échoue en silence, la séance test s'empilerait sur d'anciennes.
  // La même séance test, reposée chaque jour à la date du jour, ne réannonce rien : on
  // la compare à la DERNIÈRE séance écrite, quelle que soit sa date (comparer jour à jour
  // verrait un plan « nouveau » chaque matin). Déjà annoncée et lue → réécrite lue.
  // Les lignes « en attendant le test » ne comptent pas : écrites après lui, elles le feraient passer pour nouveau chaque matin.
  const { data: dernieres, error: eAvant } = await admin.from("notifications").select("title, body, read, data")
    .eq("user_id", userId).eq("type", "coach_session").order("created_at", { ascending: false }).limit(12);
  const derniere = (dernieres ?? []).find((l) => (l.data as { attenteTest?: boolean } | null)?.attenteTest !== true);
  const lue = !eAvant && derniere != null && (derniere.data as { testVma?: boolean } | null)?.testVma === true
    && derniere.read === true && derniere.title === T.title.slice(0, 80) && derniere.body === T.subtitle.slice(0, 200);
  // Le jour du test et le premier jour qu'il peut toucher : décidés une seule fois, avant d'entrer ici (`placeDuTest`).
  const { libreDes, premierJourSaute, jourTest, dureGardee } = opts.place;
  // AVANT la purge : le plan qu'elle va effacer, pour le remettre si le test est refusé (même règle
  // que le plan normal). Illisible : on ne purge pas — un calendrier vide serait pire que l'ancien plan.
  const { data: lignesLues, error: eLecture } = await admin.from("notifications").select("title, body, read, data")
    .eq("user_id", userId).eq("type", "coach_session").gte("data->>date", libreDes);
  if (eLecture) {
    await journaliserEchecUneFois(admin, { source: "coach-auto", userId, message: `Test VMA non posé, plan à venir illisible : ${eLecture.code ?? "?"} ${causeStable(eLecture.message)}` });
    return { processed: false, reason: `lecture test vma: ${eLecture.message}` };
  }
  // Le lendemain d'une séance dure (ou le jour de fatigue) garde la séance que le plan y avait mise, sauf un test, une autre séance dure, ou si le coureur a bloqué ce jour.
  const dateDe = (l: { data: unknown }) => String((l.data as { date?: string } | null)?.date ?? "").slice(0, 10);
  // Une ligne « en attendant le test » n'est pas une séance du plan : elle se réécrit à chaque passage.
  const garde = premierJourSaute && !opts.joursBloques?.includes(libreDes)
    && (lignesLues ?? []).some((l) => dateDe(l) === libreDes && (l.data as { attenteTest?: boolean } | null)?.attenteTest !== true)
    && !(lignesLues ?? []).some((l) => dateDe(l) === libreDes && ((prevueDure(l) && !(dureGardee && libreDes === today)) || (l.data as { sessionType?: string } | null)?.sessionType === "Test"));
  const depuis = garde ? decaleJour(libreDes, 1) : libreDes;
  const lignesAvant = (lignesLues ?? []).filter((l) => dateDe(l) >= depuis);
  const { error: ePurge } = await admin.from("notifications").delete()
    .eq("user_id", userId).eq("type", "coach_session").gte("data->>date", depuis);
  // ⚠️ Ces deux échecs ne se voyaient qu'au passage du cron de nuit (relecture du 09/11/2026) :
  // les déclencheurs de jour (synchro, Santé, VMA…) ignorent `processed: false`. Journalisés ici,
  // une fois par jour et par cause.
  if (ePurge) {
    await journaliserEchecUneFois(admin, { source: "coach-auto", userId, message: `Test VMA non posé, plan à venir non purgé : ${ePurge.code ?? "?"} ${causeStable(ePurge.message)}` });
    return { processed: false, reason: `purge test vma: ${ePurge.message}` };
  }

  const { error } = await admin.from("notifications").insert({
    user_id: userId, type: "coach_session", title: T.title.slice(0, 80), body: T.subtitle.slice(0, 200), read: lue,
    data: {
      from: "coach-auto", date: jourTest, sessionType: "Test", subtitle: T.subtitle.slice(0, 500),
      why: T.why.slice(0, 400), feel: "", tags: [...T.tags], confirmed: true, testVma: true,
      i18n: Object.fromEntries((["en", "de", "es", "pt"] as const).map((l) => [l, {
        title: TEST_VMA[l].title.slice(0, 80), subtitle: TEST_VMA[l].subtitle.slice(0, 500),
        why: TEST_VMA[l].why.slice(0, 400), tags: [...TEST_VMA[l].tags],
      }])),
    },
  });
  if (error) {
    // La purge est faite : on remet le plan relu juste avant, sinon le calendrier reste VIDE.
    let restaure = false;
    if (lignesAvant?.length) {
      const { error: eRetour } = await admin.from("notifications").insert(lignesAvant.map((l) => ({
        user_id: userId, type: "coach_session", title: l.title, body: l.body, read: l.read, data: l.data,
      })));
      restaure = !eRetour;
    }
    await journaliserEchecUneFois(admin, { source: "coach-auto", userId, message: `Test VMA non écrit : ${error.code ?? "?"} ${causeStable(error.message)}`,
      // L'issue pour le calendrier, hors du message : il reste stable pour le dédoublonnage.
      meta: { planPrecedent: restaure ? "remis" : lignesAvant?.length ? "NON remis, calendrier vide" : "aucun" } });
    return { processed: false, reason: error.message };
  }

  // Aucun jour vide avant le test : une ligne de repos là où le plan n'a rien laissé. Un jour bloqué par le coureur reste le sien. Écrite lue :
  // elle ne s'annonce pas.
  const vides: string[] = [];
  for (let d = depuis; d < jourTest; d = decaleJour(d, 1)) if (!opts.joursBloques?.includes(d)) vides.push(d);
  if (vides.length) {
    const { title, ...fr } = EN_ATTENDANT_TEST.fr;
    const { error: eRepos } = await admin.from("notifications").insert(vides.map((date) => ({
      user_id: userId, type: "coach_session", title, body: fr.subtitle, read: true,
      data: { from: "coach-auto", date, sessionType: "Repos", ...fr, feel: "", confirmed: true, attenteTest: true, i18n: { en: EN_ATTENDANT_TEST.en, de: EN_ATTENDANT_TEST.de, es: EN_ATTENDANT_TEST.es, pt: EN_ATTENDANT_TEST.pt } },
    })));
    if (eRepos) await journaliserEchecUneFois(admin, { source: "coach-auto", userId, message: `Test VMA posé, jours d'attente laissés vides : ${eRepos.code ?? "?"} ${causeStable(eRepos.message)}` });
  }

  // ⚠️ LE TEST EST POSÉ : L'ÉTAT NE DIT PLUS « À ÉVITER » (22/12/2026). Ce chemin ne réécrit pas `auto_coach_state` : le
  // drapeau d'un passage précédent (absence, reprise, douleur, course) y restait, les écrans cachaient la saisie du test
  // pourtant au calendrier, et sans VMA enregistrée, plus aucun passage ne venait l'effacer.
  const { data: etat, error: eEtat } = await admin.from("notifications").select("id, data").eq("user_id", userId).eq("type", "auto_coach_state").maybeSingle();
  const donnees = (etat as { data?: Record<string, unknown> } | null)?.data;
  // ⚠️ NI CE QUI DÉCRIVAIT LE PLAN QU'IL VIENT D'EFFACER (relecture du 23/12/2026) : consignes du kiné levées, le calendrier
  // disait encore « aucune séance de qualité cette semaine » au-dessus du test, et jusqu'à ce que le test soit saisi.
  // Le reste (dates d'envoi, marques des alertes, montre à nettoyer) est la mémoire du coach : gardé.
  // ⚠️ ET LA NUIT QUI ARRIVE APRÈS (29/12/2026) : `replanSiNuitArrivee` ne relance que si l'état le demande. Ce chemin ne le demandait
  // pas : le test posé vers 5 h restait au matin d'une nuit courte reçue à 9 h. Mêmes champs que le plan complet, Premium et essai.
  let nuitAttendue = false;
  if (opts.premium && jourTest === today) {
    const nuit = await nuitDuJour(admin, userId, today);
    nuitAttendue = !nuit.error && !nuit.recue;
  }
  const duTest = { premium: opts.premium, jourPlan: today, fuseau: opts.fuseau, ...(nuitAttendue ? { nuitAttendue: today } : {}), ...(opts.fatigue ? { testFatigue: opts.fatigue } : {}),
    // Posé un autre jour, QUELLE QUE SOIT la raison (une activité du jour faisait oublier la séance dure de la veille) : le bandeau dit que le test attend, au lieu de « fais-le quand tu veux ».
    ...(jourTest > today ? { testPoseLe: jourTest } : {}) };
  if (!eEtat && donnees) {
    const gardees = Object.fromEntries(Object.entries(donnees).filter(([c]) => !(DU_PLAN_EFFACE as readonly string[]).includes(c) && c !== "nuitAttendue" && c !== "testFatigue" && c !== "testPoseLe"));
    const { error: eEfface } = await admin.from("notifications").update({ data: { ...gardees, testApresAbsence: false, repriseArret: null, douleurActive: false, courseProche: false, sortiesKineAtteintes: false, ...duTest } }).eq("id", (etat as { id: string }).id).eq("user_id", userId);
    if (eEfface) await journaliserEchecUneFois(admin, { source: "coach-auto", userId, message: `Test VMA posé, mais l'état du coach le cache encore : ${eEfface.code ?? "?"} ${causeStable(eEfface.message)}` });
  }
  // ⚠️ PREMIER PASSAGE (27/12/2026, zéro kilomètre déclaré) : sans état, `testVmaAEviterDe` croit que le coach n'est pas passé et cache la
  // saisie du test qu'on vient de poser. Depuis le 29/12/2026, tous l'ont : la nuit et la fatigue s'y lisent. Sans `at`, qui
  // retiendrait la replanification après la saisie.
  if (!eEtat && !etat) {
    const { error: eNote } = await admin.from("notifications").insert({ user_id: userId, type: "auto_coach_state", title: "auto-coach", body: "", data: duTest });
    // 23505 : un autre premier passage, au même moment, vient de l'écrire.
    if (eNote && eNote.code !== "23505") await journaliserEchecUneFois(admin, { source: "coach-auto", userId, message: `Test VMA posé, passage du coach non noté (saisie peut-être cachée) : ${eNote.code ?? "?"} ${causeStable(eNote.message)}` });
  }
  if (eEtat) await journaliserEchecUneFois(admin, { source: "coach-auto", userId, message: `Test VMA posé, état du coach illisible : ${eEtat.code ?? "?"} ${causeStable(eEtat.message)}` });

  let pushed = 0;
  // Montre : seulement pour un accès complet. Un compte gratuit voit le test dans l'app et
  // le fait au téléphone (« Enregistrer ») — même règle que son plan bâti sur l'objectif,
  // qui ne pousse rien sur la montre.
  const ids = opts.pushToWatch ? identifiantsDePaire(opts.athleteId, opts.apiKey) : null;
  if (ids?.athleteId && ids.apiKey) {
    try {
      // L'envoi ne nettoie que SA date : le test avait pu partir sur un jour bloqué depuis, et le plan qu'il remplace
      // (celui d'une reprise, au retour d'une absence) restait sur la montre alors que le calendrier l'avait effacé.
      for (const [oldest, newest] of [[depuis, decaleJour(jourTest, -1)], [decaleJour(jourTest, 1), decaleJour(jourTest, 7)]]) {
        if (oldest > newest) continue;
        const v = await retirerSeancesCoachDesJours({ athleteId: ids.athleteId, apiKey: ids.apiKey, userId, oldest, newest });
        if (!v.ok && !echecMontrePassager(v)) await journaliserEchecUneFois(admin, { source: "montre-envoi", userId, message: `Séances remplacées par le test VMA non retirées de la montre : ${String(v.error ?? "?").slice(0, 160)}` });
      }
      const r = await pushIntervalsWorkout({
        athleteId: ids.athleteId, apiKey: ids.apiKey, userId, name: T.title, date: jourTest,
        description: "Échauffement 15 min très facile (Z1).\n6 min À FOND — allure la plus rapide tenable, terrain plat.\nRetour au calme 10 min.\nRelève la distance des 6 min dans Pacevo : elle fixe ta VMA.",
        sport: "Run",
      });
      if (r.ok) pushed = 1;
      // Même règle que le plan : un refus durable se voit dans /admin, un incident passager non.
      else if (!echecMontrePassager(r)) {
        await journaliserEchecUneFois(admin, { source: "montre-envoi", userId, message: `Test VMA non envoyé à la montre : ${String(r.error ?? "?").slice(0, 160)}` });
      }
    } catch { /* best effort : la séance reste dans le calendrier même si la montre est injoignable */ }
  }
  // Garmin en direct : même test, et le plan qu'il remplace s'en va.
  const test = opts.pushToWatch && !identifiantsDePaire(opts.athleteId, opts.apiKey) ? testVmaGarmin(T.title) : null;
  const g = await envoyerPlanGarmin(admin as unknown as SupabaseClient, userId, test ? [{ date: jourTest, seance: test }] : [], depuis);
  if (g) pushed += g.envoyees;
  return { processed: true, days: 1, pushed, reason: "attente_test_vma", emailed: false, emailSkipped: "test vma requis avant tout plan" };
}
export type AutoResult = {
  processed: boolean; days?: number; pushed?: number; reason?: string;
  /** E-mail « ton plan est à jour » : envoyé, ou motif de non-envoi. Jamais silencieux. */
  emailed?: boolean; emailSkipped?: string;
  /** Rappel « Premium aurait changé ton plan » (Starter seulement) : recalculé, inchangé ou en échec. */
  rappelPremium?: IssueRappel;
};

export async function autoCoachForUser(
  admin: Admin,
  opts: {
    userId: string; athleteId?: string | null; apiKey?: string | null;
    /** Prévenir l'athlète par e-mail. VRAI uniquement quand la republication est
     *  déclenchée par une séance RÉELLEMENT nouvelle. Le filet de nuit, lui, repasse
     *  à 3 h 30 sans qu'il se soit rien produit : écrire à cette heure-là pour dire
     *  « ton plan est à jour » serait du bruit, et du bruit qui réveille. */
    notify?: boolean;
    /** Passage déclenché par l'arrivée de la VFC ou du sommeil de la nuit (plan du matin,
     *  `replanSiNuitArrivee`) : l'état garde ce que la nuit a changé à la journée. */
    parLaNuit?: boolean;
    /** Les alertes sur le téléphone (lib/coach/alertesCoach) : VRAI seulement pour les passages
     *  AUTOMATIQUES (`replanIfFresh`, `replanSiNuitArrivee`). PAS `notify` : `replanifierApresAction`
     *  le pose aussi après une action du coureur (VMA, lactate), qui a déjà le changement sous les yeux. */
    alertes?: boolean;
  },
): Promise<AutoResult> {
  const { userId } = opts;

  // 1) Contexte complet de l'athlète → squelette de semaine personnalisé.
  // ── VERROU D'ABONNEMENT ─────────────────────────────────────────────────────
  //  Posé ICI, et pas dans les routes : `autoCoachForUser` a QUATRE appelants
  //  (la génération manuelle, le webhook intervals.icu, le cron de nuit et la chaîne
  //  de synchronisation). Garder chacun aurait laissé exactement la même occasion
  //  d'en oublier un — et un seul oubli suffit à republier gratuitement un plan.
  //
  //  Un compte en consultation garde tout ce qu'il a déjà : historique, courses,
  //  trophées, série, et le plan qui était en place. Il ne reçoit simplement plus de
  //  NOUVELLE prescription. On ne détruit rien, on cesse de produire.
  const { data: profilAcces, error: eAcces } = await admin.from("profiles").select(`${COLONNES_ACCES}, email, preferred_language, health_conditions`).eq("id", userId).maybeSingle();
  // ⚠️ UNE PANNE N'EST NI « COMPTE GRATUIT » NI « PAS LE FONDATEUR » (08/11/2026) : sans ce
  // profil, la formule tombait au plus bas et la suite prescrivait le test VMA. On ne touche
  // à rien : le plan en place reste, le passage suivant réessaie.
  if (eAcces) {
    // Une fois par jour et par athlète : cette fonction tourne à chaque synchro (2 min).
    await journaliserEchecUneFois(admin, { source: "coach-auto", userId, message: `Profil illisible, plan laissé en place : ${eAcces.code ?? "?"} ${eAcces.message}` });
    return { processed: false, reason: "profil illisible" };
  }
  const acces = profilAcces as Parameters<typeof profilPeut>[0];
  const planComplet = profilPeut(acces, "plan");
  // Premium et essai (`plan_ia`) : le plan du matin et la courbe de l'objectif leur sont réservés.
  // ⚠️ PAS `planComplet` : Starter a lui aussi « plan » (relecture du 21/12/2026).
  const premium = planComplet && profilPeut(acces, "plan_ia");
  // ⚠️ LE PALIER GRATUIT REÇOIT SEPT JOURS, BÂTIS SUR SON OBJECTIF SEUL (Cyprien,
  // 22/10/2026). Avant, il recevait un aperçu de deux jours tiré de TOUTES ses mesures —
  // exactement l'inverse de ce qui se vend : le gratuit profitait de l'analyse du sommeil
  // et de la VFC, et n'avait pas de quoi organiser une semaine. Désormais le contexte ne
  // lit, pour lui, que l'objectif, le déclaré et le volume couru (`objectifSeul`) ; rien
  // ne part sur la montre et aucun modèle ne relit le plan. Starter lit l'essentiel
  // (`essentielle`, 30/10/2026) : ni VFC, ni dérive cardiaque, ni foulée — Premium lit tout.
  const { objectifSeul, essentielle } = lectureDuCoach(acces);
  if (!planComplet && !objectifSeul) {
    return { processed: false, reason: "essai_expire" };
  }

  // ── VERROU « TEST VMA » ─────────────────────────────────────────────────────
  //  Une VMA calibre TOUTES les allures, zones et décisions du coach. Tant qu'elle n'a
  //  pas été MESURÉE, prescrire un plan reviendrait à deviner l'intensité de chaque séance
  //  — l'exact contraire de ce que ce produit promet. La VMA n'est donc plus demandée à
  //  l'inscription (elle « faisait IA » et bloquait 100 % des inscrits sur un chiffre qu'ils
  //  n'ont pas) : la PREMIÈRE prescription du coach est le test lui-même, que l'athlète fait
  //  quand il veut, montre ou téléphone. Rien d'autre n'est proposé avant.
  //
  //  Signal de mesure = une ligne `performance_baselines` avec `vma_kmh > 0` — EXACTEMENT
  //  ce que `effectiveVma` (fitness.ts) lit pour rendre la source « test ». On lit la même
  //  colonne, de la même façon (le tri par `tested_at`, comme coachContext) : aucune 5ᵉ
  //  chaîne de VMA, un seul signal partagé. Comme `vma_kmh` est NOT NULL en base, « une
  //  ligne existe » ⟺ « une VMA est mesurée ».
  const { data: baseVma, error: eBase } = await admin.from("performance_baselines")
    .select("vma_kmh, tested_at").eq("user_id", userId).order("tested_at", { ascending: false }).limit(1).maybeSingle();
  // ⚠️ UNE LECTURE RATÉE N'EST PAS « AUCUNE VMA MESURÉE » (08/11/2026). Elle l'était : le coach
  // SUPPRIMAIT alors tout le plan à venir et prescrivait un test VMA (montre comprise) à un
  // coureur dont la VMA est mesurée, sur un simple hoquet de la base, en répondant « traité ».
  if (eBase) {
    await journaliserEchecUneFois(admin, { source: "coach-auto", userId, message: `VMA illisible, plan laissé en place : ${eBase.code ?? "?"} ${eBase.message}` });
    return { processed: false, reason: "vma illisible" };
  }
  const vmaMesuree = Number((baseVma as { vma_kmh?: number } | null)?.vma_kmh) > 0;
  // Le FONDATEUR (compte admin) n'est pas soumis au test : sa VMA a toujours été estimée
  // depuis sa courbe d'allure/VO2max, il pilote l'app et n'a pas à passer par le test 6 min.
  // `estAdmin` lit ADMIN_EMAILS côté serveur (repli : le propriétaire historique).
  const estFondateur = estAdmin((profilAcces as { email?: string } | null)?.email);
  // ⚠️ LE QUESTIONNAIRE D'APTITUDE PASSE AVANT LE TEST VMA (relecture du 10/11/2026). Le test
  // (« 6 min À FOND ») était posé ICI, avant le plan : un inscrit qui venait de cocher « douleur
  // dans la poitrine » recevait l'effort le plus dur de l'appli, montre comprise. Tant que l'avis
  // d'un médecin est attendu, pas de test : le plan sans intensité ; le test viendra après l'avis.
  const { data: lignesApt, error: eApt } = await admin.from("notifications").select("data")
    .eq("user_id", userId).eq("type", TYPE_APTITUDE).order("created_at", { ascending: false }).limit(1);
  if (eApt) {
    await journaliserEchecUneFois(admin, { source: "coach-auto", userId, message: `Questionnaire d'aptitude illisible, plan laissé en place : ${eApt.code ?? "?"} ${eApt.message}` });
    return { processed: false, reason: "aptitude illisible" };
  }
  const avisMedicalAttendu = avisAttenduAvecProfil(lireAptitude(((lignesApt ?? []) as { data?: unknown }[])[0]?.data),
    (profilAcces as { health_conditions?: unknown } | null)?.health_conditions);
  // ⚠️ NI POUR UN ANTÉCÉDENT QUI INTERDIT L'EFFORT MAXIMAL (cardiaque, covid long, grossesse ; 19/11/2026) :
  // le test est un effort maximal. Comme le fondateur, il reçoit son plan sans test : allures au ressenti
  // tant que la VMA manque, une qualité au plus (le seuil bas). Seul un avis médical lèverait l'interdit,
  // et Pacevo ne le recueille pas pour ces antécédents.
  const effortMaxInterdit = effortMaximalInterdit((profilAcces as { health_conditions?: unknown } | null)?.health_conditions);
  let testVmaDu = false;
  if (!vmaMesuree && !estFondateur && !avisMedicalAttendu && !effortMaxInterdit) {
    // ⚠️ SAUF EN MARCHE-COURSE. « Cours 6 minutes À FOND » était le premier effort de
    // coureur d'une personne qui ne court pas encore 30 minutes d'affilée (Cyprien,
    // 05/11/2026). Son programme ne dépend d'aucune allure : il démarre sans test, et le
    // test revient à la dernière étape franchie (`lib/coach/marcheCourse`).
    // ⚠️ NI PENDANT UNE REPRISE APRÈS UN ARRÊT (23/11/2026) : la décision attend le contexte, plus bas.
    if (!(await marcheCourseDe(admin, userId))) testVmaDu = true;
  }

  // Le contexte qui plante perdait sa CAUSE : le journal de nuit ne disait que « ctx_failed »
  // (relecture du 09/11/2026). Elle part au journal, une fois par jour et par cause.
  let causeCtx = "";
  const ctx = await buildAthleteContext(admin as unknown as Parameters<typeof buildAthleteContext>[0], userId, { objectifSeul, essentielle })
    .catch((e) => { causeCtx = causeStable(e); return null; });
  // Lu au profil : le contexte peut manquer, et une grossesse tout juste déclarée garderait ses allures au poignet.
  const aLaSensation = pilotageSensation((profilAcces as { health_conditions?: unknown } | null)?.health_conditions);
  // Avis d'un médecin attendu ou course à la sensation, et ce passage ne pourra pas écrire un plan sans intensité : l'ancien quitte la montre Garmin.
  const retirerSiAvis = async (jour: string) => { if (avisMedicalAttendu || aLaSensation) await envoyerPlanGarmin(admin as unknown as SupabaseClient, userId, [], jour, { portee: "tout" }); };
  if (!ctx) {
    await retirerSiAvis(aujourdhui(FUSEAU_DEFAUT));
    await journaliserEchecUneFois(admin, { source: "coach-auto", userId, message: `Contexte du coach impossible, plan laissé en place : ${causeCtx || "contexte vide"}` });
    return { processed: false, reason: "ctx_failed" };
  }
  // LA PRUDENCE DU DÉPART DÉCLARÉ S'ÉCRIT (26/12/2026) : relue dans des lignes que le coureur peut retirer (consignes du kiné) ou
  // corriger (questionnaire), elle tombait avec elles et le plan passait de 15 à 48 km le jour même.
  if (ctx.volume.departPrudentAMemoriser) {
    const { error: ePrudence } = await admin.from("profiles").update({ km_semaine_prudent_le: ctx.volume.departPrudentAMemoriser }).eq("id", userId);
    if (ePrudence) await journaliserEchecUneFois(admin, { source: "coach-auto", userId, message: `Prudence du départ non enregistrée : ${ePrudence.code ?? "?"} ${causeStable(ePrudence.message)}` });
  }
  // ⚠️ PAS DE TEST « 6 MIN À FOND » PENDANT UNE REPRISE APRÈS UN ARRÊT (avis du directeur scientifique, 23/11/2026).
  // Le test se prescrivait AVANT que le contexte soit bâti : un coureur sans VMA mesurée qui revenait de trois mois
  // d'arrêt recevait un effort maximal le jour même, là où son plan lui interdit toute séance dure. Tant que la
  // règle de reprise ou sa marche de sortie dure (`testVmaAttendLaReprise`), il reçoit son plan, aux allures au
  // ressenti ; le test revient ensuite. Contexte illisible : dans le doute, pas d'effort maximal (retour ci-dessus).
  // ⚠️ NI SUR UNE DOULEUR ACTIVE (relecture du 16/12/2026) : le test attend qu'elle soit passée (`testVmaAttendLaDouleur`).
  // ⚠️ NI DANS LES 10 JOURS QUI PRÉCÈDENT UNE COURSE, NI PENDANT SA RÉCUPÉRATION (17/12/2026) : le test tombait
  // deux jours avant une course. Lu au jour du coureur ET au lendemain, où le test se pose si une séance est
  // déjà enregistrée aujourd'hui (`prescrireTestVma`).
  // ⚠️ NI CONTRE LES CONSIGNES DE SON KINÉ (23/12/2026) : « sans intensité » ou une durée maximale (`testVmaAttendLeKine`),
  // ni au-delà du nombre de sorties qu'il a fixé (`testVmaAttendUneSortieLibre`).
  // Ni dans les jours qui suivent la fin de ces consignes (`testVmaDesLe`, 24/12/2026) : la première séance dure n'est pas un test.
  // ⚠️ NI PENDANT UNE ABSENCE OU À SON RETOUR (22/12/2026) : voir `testVmaAttendLAbsence`.
  const jourCoureur = ctx.jour0 ?? aujourdhui(FUSEAU_DEFAUT);
  // AVIS D'UN MÉDECIN ATTENDU : LE DÉFI DÉJÀ ENVOYÉ QUITTE LA MONTRE (24/12/2026). Les séances du coach partent plus bas ; un
  // défi d'« Enregistrer » gardait son allure au poignet. Toutes formules ; un raté est repris au passage suivant.
  // Même règle À LA SENSATION : `/api/watch/push` n'envoie plus aucune cible, l'ancienne ne reste pas.
  const idsDefi = avisMedicalAttendu || ctx.pilotageSensation ? identifiantsDePaire(opts.athleteId, opts.apiKey) : null;
  if (idsDefi) {
    // LES SÉANCES DU COACH AUSSI, sur la même période : la boucle de la montre, plus bas, saute aujourd'hui dès qu'une activité y
    // est enregistrée, et s'arrête à cinq jours quand un plan publié dans /admin en envoie davantage. Calendrier non réécrit ici.
    const s = await retirerSeancesCoachDesJours({ athleteId: idsDefi.athleteId, apiKey: idsDefi.apiKey, userId, oldest: jourCoureur, newest: decaleJour(jourCoureur, JOURS_RETRAIT_MONTRE) });
    if (!s.ok && !echecMontrePassager(s)) {
      await journaliserEchecUneFois(admin, { source: "montre-envoi", userId, message: `Séances du coach non retirées de la montre : ${String(s.error ?? "?").slice(0, 160)}` });
    }
    const r = await retirerDefisDesJours({ athleteId: idsDefi.athleteId, apiKey: idsDefi.apiKey, userId, oldest: jourCoureur, newest: decaleJour(jourCoureur, JOURS_RETRAIT_MONTRE) });
    if (!r.ok && !echecMontrePassager(r)) {
      await journaliserEchecUneFois(admin, { source: "montre-envoi", userId, message: `Défi non retiré de la montre : ${String(r.error ?? "?").slice(0, 160)}` });
    }
  }
  // Même retrait pour un compte Garmin relié en direct.
  // Avis attendu : le défi seul. Les séances du coach se remplacent au bloc 3 ter : tout retirer
  // ici ferait effacer et reposer la semaine à chaque passage, et un refus entre les deux viderait la montre.
  if (avisMedicalAttendu || ctx.pilotageSensation) await envoyerPlanGarmin(admin as unknown as SupabaseClient, userId, [], jourCoureur, { portee: ctx.pilotageSensation ? "tout" : "defi" });
  const courseProche = testVmaAttendLaCourseAutour(ctx, jourCoureur);
  // Séance dure hier ou aujourd'hui, jours bloqués : le test peut se poser plus loin que demain. Ce jour-là aussi se vérifie : trop
  // près d'une course, ou au-delà des sept jours connus du plan (absence), il attend, et le coureur reçoit son plan (24/12/2026).
  // La fatigue du jour (`fatigueDuTest`) : demain le premier jour, le plan allégé dès le deuxième.
  let fatigue: FatigueTest | null = null;
  if (testVmaDu) {
    const { data: etatPrec, error: eEtatPrec } = await admin.from("notifications").select("data").eq("user_id", userId).eq("type", "auto_coach_state").maybeSingle();
    if (eEtatPrec) {
      await journaliserEchecUneFois(admin, { source: "coach-auto", userId, message: `Fatigue d'hier illisible avant le test VMA, plan laissé en place : ${eEtatPrec.code ?? "?"} ${causeStable(eEtatPrec.message)}` });
      return { processed: false, reason: "état du coach illisible" };
    }
    fatigue = fatigueDuTest((etatPrec?.data as { testFatigue?: unknown } | null)?.testFatigue, jourCoureur, ctx);
  }
  let fatigueQuiDure = !!fatigue?.actif && fatigue.depuis < jourCoureur;
  // Après plusieurs jours de fatigue, il faut un signe du matin pour rendre le test (nuit reçue ou bilan) : vers 5 h, l'absence de signe
  // effaçait le plan et reposait « 6 min à fond », qui restait si la nuit n'arrivait jamais. Un jour de prudence, pas plus.
  if (fatigue && !fatigue.actif && fatigue.depuis < fatigue.le && !ctx.bilanMatin && !(await nuitDuJour(admin, userId, jourCoureur)).recue) {
    fatigueQuiDure = true; fatigue = { ...fatigue, actif: true };
  }
  // APRÈS 14 H, LA JOURNÉE NE SE DURCIT PLUS (`porteeNuitTardive`), QUEL QUE SOIT LE PASSAGE : une bonne nuit reçue à 15 h, ou un bilan à 16 h,
  // remplaçait le footing ou le repos du jour par le test. S'il n'était pas prévu aujourd'hui, la séance du jour reste et le test se pose
  // au lendemain, dès ce passage : loin de Paris, celui de la nuit tombe toujours l'après-midi ou le soir (@HeadCoach), « la prochaine fois »
  // n'arrivait jamais. Aucune séance à venir (inscription l'après-midi) : le test se pose aujourd'hui, comme avant.
  let resteDuJour: "dure" | "facile" | null = null;
  if (testVmaDu && !fatigue?.actif && porteeNuitTardive(heureDe(new Date(), ctx.fuseau ?? FUSEAU_DEFAUT)) !== "libre") {
    const { data: prevues, error: ePrevues } = await admin.from("notifications").select("data").eq("user_id", userId).eq("type", "coach_session").gte("data->>date", jourCoureur);
    if (ePrevues) {
      await journaliserEchecUneFois(admin, { source: "coach-auto", userId, message: `Séances prévues illisibles avant le test VMA, plan laissé en place : ${ePrevues.code ?? "?"} ${causeStable(ePrevues.message)}` });
      return { processed: false, reason: "séances prévues illisibles" };
    }
    const lignes = (prevues ?? []) as { data?: { date?: string; sessionType?: string } }[];
    const duJour = lignes.filter((l) => String(l.data?.date ?? "").slice(0, 10) === jourCoureur);
    if (lignes.length && !duJour.some((l) => l.data?.sessionType === "Test")) {
      resteDuJour = duJour.some(prevueDure) ? "dure" : "facile";
      // L'écran ne change pas d'avis dans la journée. `depuis` = `le` : la bonne nuit est lue, demain matin n'attend pas un signe de plus.
      if (fatigue) fatigue = { depuis: fatigue.le, le: fatigue.le, actif: true };
    }
  }
  const place = testVmaDu ? await placeDuTest(admin, userId, jourCoureur, ctx, { sauteAujourdhui: !!fatigue?.actif || resteDuJour != null, dureAujourdhui: resteDuJour === "dure" }) : null;
  const courseAuTest = !courseProche && testVmaAttendLaCourseAutour(ctx, jourCoureur, place?.jourTest);
  const absenceAuTest = place != null && place.jourTest > decaleJour(jourCoureur, 6);
  const sortiesKineAtteintes = testVmaAttendUneSortieLibre(ctx, jourCoureur);
  // « C'était ma sortie longue » (28/12/2026) : ni le lendemain ni le surlendemain. Le coureur reçoit son plan, le test attend.
  const longueAuTest = place != null && place.jourTest < (testVmaPasAvant(null, ctx.weekPlan.longueAvancee, jourCoureur) ?? "");
  if (testVmaDu && !testVmaAttendLaReprise(ctx.weekPlan) && !testVmaAttendLaDouleur(ctx) && !testVmaAttendLeKine(ctx) && !ctx.testVmaDesLe && !sortiesKineAtteintes && !ctx.testVmaApresAbsence && !ctx.testVmaApresPremieresSeances && !fatigueQuiDure && place && !longueAuTest && !absenceAuTest && !courseAuTest && !courseProche) {
    return prescrireTestVma(admin, { userId, athleteId: opts.athleteId, apiKey: opts.apiKey, pushToWatch: planComplet, jour: jourCoureur, joursBloques: ctx.joursBloques, place, fatigue, premium, fuseau: ctx.fuseau ?? FUSEAU_DEFAUT });
  }

  // ⚠️ LE TEST QU'IL VIENT DE COURIR EST UNE SORTIE (relecture du 23/12/2026) : il remplissait le compte du kiné, et le bandeau
  // où saisir sa distance disparaissait. Le coach n'en repose pas, mais l'écran reste ouvert à la saisie. Illisible : prudence.
  // Même chose quand le test couru aujourd'hui, séance dure, renvoie le suivant après une absence ou trop près d'une course (@HeadCoach, 24/12/2026).
  let testASaisir = false;
  if (testVmaDu && (sortiesKineAtteintes || absenceAuTest || courseAuTest)) {
    const { data: posesRecemment, error: ePoses } = await admin.from("notifications").select("data").eq("user_id", userId).eq("type", "coach_session")
      .eq("data->>sessionType", "Test").gte("data->>date", decaleJour(jourCoureur, -6)).lte("data->>date", jourCoureur).limit(7);
    if (ePoses) await journaliserEchecUneFois(admin, { source: "coach-auto", userId, message: `Test VMA couru illisible, saisie laissée fermée : ${ePoses.code ?? "?"} ${causeStable(ePoses.message)}` });
    testASaisir = ((posesRecemment ?? []) as { data?: { date?: string } }[]).some((l) => (ctx.sortiesRecentes ?? []).includes(String(l.data?.date ?? "").slice(0, 10)));
  }

  // L'instant est retenu : le rappel Premium bâtit le plan complet pour le MÊME jour.
  const maintenant = new Date();
  // Le JOUR du plan est celui du coureur (son fuseau), pas celui du serveur : en UTC, entre minuit et
  // 1 h heure de Paris, le serveur est encore la veille, et le plan commençait la veille (16/11/2026).
  const jourPlan = instantDuJour(ctx.jour0 ?? aujourdhui(FUSEAU_DEFAUT, maintenant));
  const semaineMoteur = buildWeekPlan(ctx, jourPlan);
  const today = semaineMoteur[0].date;

  // ── LA SÉANCE DÉJÀ COURUE NE SE RÉÉCRIT PAS ─────────────────────────────────
  // L'effacement portait sur « date >= aujourd'hui ». Tant que le plan n'était
  // republié qu'à 3 h 30, personne ne s'en apercevait. En replanifiant JUSTE APRÈS
  // une séance, la prescription du jour est réécrite dans la seconde qui suit son
  // exécution : l'athlète qui vient de faire sa séance au seuil voit sa journée se
  // transformer en « Récupération » — parce que le verdict de fraîcheur, lui, tient
  // désormais compte de l'effort qu'il vient de fournir. On lui réécrit son passé.
  //
  // Dès qu'une séance est enregistrée aujourd'hui, le jour 0 est donc GELÉ : on ne
  // touche qu'à partir de demain. Le suivi d'adhérence (prescrit vs réalisé) en
  // dépend aussi — comparer le réalisé à une prescription réécrite après coup ne
  // mesure plus rien.
  // ⚠️ UNE LECTURE EN PANNE N'EST PAS « RIEN COURU AUJOURD'HUI » (relecture du 16/12/2026) : son
  // erreur n'était pas lue, et une panne DÉGELAIT le jour 0 — la séance déjà courue était réécrite.
  // Dans le doute, le jour 0 reste gelé (on ne touche qu'à partir de demain), et on journalise.
  const { data: doneToday, error: eDone } = await admin.from("workouts")
    .select("id").eq("user_id", userId).eq("date", today).limit(1);
  if (eDone) await journaliserEchecUneFois(admin, { source: "coach-auto", userId, message: `Séances du jour illisibles, jour 0 laissé gelé : ${eDone.code ?? "?"} ${causeStable(eDone.message)}` });
  // LA NUIT ARRIVÉE TARD (21/12/2026, `porteeNuitTardive`) : après 14 h, la journée est entamée, la
  // séance du jour ne se recale que si elle devient PLUS FACILE. Sinon le jour 0 reste tel quel ; la
  // suite de la semaine, elle, lit la nuit. Prescription du jour illisible : dans le doute, elle reste.
  let nuitTropTard = false;
  if (opts.parLaNuit && porteeNuitTardive(heureDe(maintenant, ctx.fuseau ?? FUSEAU_DEFAUT)) !== "libre") {
    const { data: prevue, error: ePrevue } = await admin.from("notifications").select("title, data")
      .eq("user_id", userId).eq("type", "coach_session").eq("data->>date", today);
    if (ePrevue) await journaliserEchecUneFois(admin, { source: "coach-auto", userId, message: `Séance du jour illisible, laissée telle quelle : ${ePrevue.code ?? "?"} ${causeStable(ePrevue.message)}` });
    const dure = (l: { type?: string | null; title?: string | null }[]) => Math.max(0, ...l.map(duretePrevue));
    const avant = dure(((prevue ?? []) as { title?: string | null; data?: { sessionType?: string } | null }[]).map((l) => ({ type: l.data?.sessionType, title: l.title })));
    nuitTropTard = ePrevue != null || dure(semaineMoteur.filter((d) => d.date === today)) >= avant;
  }
  const longueLoinPosee = semaineMoteur.some((d) => d.type === "Sortie longue" && d.date > decaleJour(today, 2));
  // LA SORTIE LONGUE DU JOUR, DÉCLARÉE FAITE LA VEILLE (28/12/2026) : une marche ou un vélo enregistré aujourd'hui gelait la journée, et la
  // sortie longue y restait alors que l'accueil venait d'annoncer un jour plus facile. Sans course aujourd'hui, elle se remplace.
  // Et l'inverse : « Annuler » la rend, sinon elle était perdue pendant que l'écran disait le plan à jour. Seulement si le plan la porte
  // encore : jour bloqué entre-temps, la journée se réécrivait à chaque passage.
  let longueACorriger = false;
  if ((ctx.weekPlan.longueAvancee === 1 || ctx.weekPlan.longueRendue) && !eDone && (doneToday?.length ?? 0) > 0 && !(ctx.sortiesRecentes ?? []).includes(today)) {
    const { data: posee, error: ePosee } = await admin.from("notifications").select("id").eq("user_id", userId).eq("type", "coach_session")
      .eq("data->>date", today).eq("data->>sessionType", "Sortie longue").limit(1);
    if (ePosee) await journaliserEchecUneFois(admin, { source: "coach-auto", userId, message: `Sortie longue du jour illisible, laissée telle quelle : ${ePosee.code ?? "?"} ${causeStable(ePosee.message)}` });
    else if (!ctx.weekPlan.longueRendue) longueACorriger = (posee?.length ?? 0) > 0;
    else longueACorriger = !posee?.length && semaineMoteur.some((d) => d.date === today && d.type === "Sortie longue");
  }
  const dayZeroFrozen = eDone != null || ((doneToday?.length ?? 0) > 0 && !longueACorriger) || nuitTropTard;
  const from = dayZeroFrozen ? decaleJour(today, 1) : today; // par DATE : le jour 0 peut porter deux séances

  // ── LE PLAN DU MATIN (Premium et essai, 21/12/2026) ─────────────────────────
  // Bâti vers 5 h, le plan n'a souvent ni la VFC ni le sommeil de la nuit (arrivés à 9 h-10 h).
  // On le note : `replanSiNuitArrivee` (lib/intervals/syncAndCoach) recale la journée UNE fois
  // dès qu'une mesure de cette nuit est en base. Jour déjà couru (gelé) : rien à recaler. Une
  // lecture en panne ne note rien (pas de replanification sur une donnée qu'on n'a pas lue).
  let nuitAttendue: string | null = null;
  if (premium && !dayZeroFrozen) {
    const [vfcNuit, sommeilNuit] = await Promise.all([
      admin.from("hrv_data").select("date").eq("user_id", userId).eq("date", today).limit(1),
      admin.from("sleep_data").select("date").eq("user_id", userId).eq("date", today).limit(1),
    ]);
    const eNuit = vfcNuit.error ?? sommeilNuit.error;
    if (eNuit) await journaliserEchecUneFois(admin, { source: "coach-auto", userId, message: `Nuit du jour illisible, plan du matin non prévu : ${eNuit.code ?? "?"} ${causeStable(eNuit.message)}` });
    else if (!vfcNuit.data?.length && !sommeilNuit.data?.length) nuitAttendue = today;
  }

  // ── LES AJUSTEMENTS QUE L'ATHLÈTE A APPLIQUÉS (« Un avis sur ma semaine », Premium) ──
  // Le plan vient d'être reconstruit de zéro : ce que l'athlète a accepté d'un geste est
  // réappliqué ICI, à chaque passage, avec les garde-fous du moteur (voir
  // lib/coach/ajustementApplique). Sans ça, la séance déplacée reviendrait à sa place dix
  // minutes plus tard — et sur la montre avec elle.
  const { data: ligneAjustements, error: eAjust } = await admin.from("notifications").select("id, data")
    .eq("user_id", userId).eq("type", TYPE_AJUSTEMENTS).maybeSingle();
  if (eAjust) console.error("[coach-auto] ajustements illisibles, plan publié sans eux :", eAjust.message);
  const ajustementsEnregistres = ((ligneAjustements?.data ?? null) as { ajustements?: AjustementApplique[] } | null)?.ajustements ?? [];
  const ajusteBrut = appliquerAjustements(semaineMoteur, ajustementsEnregistres, {
    from, qBudget: ctx.weekPlan.qBudget,
    // Les jours où il court vraiment : déclarés, moins ceux qu'il rate systématiquement.
    joursCourables: ctx.availability.days.filter((d) => !ctx.skippedWeekdays.includes(d)),
    warm: ctx.warmCool.warm, cool: ctx.warmCool.cool,
  });
  // Après une sortie longue déclarée, « décaler » pouvait ramener une séance dure au surlendemain (28/12/2026).
  const ajuste = { ...ajusteBrut, week: apresLongueDeclaree(ctx, ajusteBrut.week, jourPlan) };
  for (const e of ajuste.ecartes) console.warn("[coach-auto] ajustement écarté :", e.ajustement.action, e.ajustement.date, "—", e.motif);
  if (ligneAjustements?.id && ajuste.gardes.length !== ajustementsEnregistres.length) {
    const { error: eElague } = await admin.from("notifications").update({ data: { ajustements: ajuste.gardes } }).eq("id", ligneAjustements.id);
    if (eElague) console.error("[coach-auto] ajustements non élagués :", eElague.message);
  }
  // Les ajustements (« décaler », « échanger ») réécrivent la semaine APRÈS le moteur : les
  // consignes du kinésithérapeute sont réappliquées sur le résultat (relecture du 10/11/2026).
  // Puis le message d'une course C écartée, EN DERNIER : un ajustement peut l'avoir effacé (« alléger »)
  // ou déplacé (« décaler », « échanger ») (relecture du 13/11/2026). La relecture Premium qui suit
  // ajoute au « pourquoi » sans le remplacer.
  // Et, pour une coureuse à la sensation, plus aucune zone de FC dans les jours ainsi réécrits (`planALaSensation`).
  const semaineBatie = planALaSensation(ctx, avecCourseCEcartee(ctx, consignesSurPlan(ctx, ajuste.week, jourPlan), jourPlan));

  // ── LE TEST VMA DEMANDÉ PAR LE COUREUR (20/12/2026, `lib/coach/testVmaDemande`) ──────────────
  // À la place de la séance VMA de la semaine bâtie, sans vider le plan. Les interdits du test du départ sont relus
  // ici à chaque passage (avis médical, antécédent, marche-course, reprise, douleur ; la course proche, jour par
  // jour, dans `placerTestVma`). Demande servie (un test enregistré depuis) ou trop ancienne : elle est retirée.
  // Lecture en panne : pas de test cette fois (un effort maximal ne se pose pas dans le doute), et on journalise.
  let testPose: string | null = null;
  let semaineAvecTest = semaineBatie;
  const { data: ligneDemande, error: eDemande } = await admin.from("notifications").select("id, data")
    .eq("user_id", userId).eq("type", TYPE_TEST_VMA_DEMANDE).order("created_at", { ascending: false }).limit(1).maybeSingle();
  if (eDemande) {
    await journaliserEchecUneFois(admin, { source: "coach-auto", userId, message: `Demande de test VMA illisible, pas de test cette fois : ${eDemande.code ?? "?"} ${causeStable(eDemande.message)}` });
  } else if (ligneDemande) {
    const demandeLe = jourDeLaDemande(ligneDemande);
    const dernierTestLe = (baseVma as { tested_at?: string | null } | null)?.tested_at ?? null;
    if (!demandeEnCours(demandeLe, dernierTestLe, today)) {
      const { error: eRetrait } = await admin.from("notifications").delete().eq("id", (ligneDemande as { id: string }).id);
      if (eRetrait) await journaliserEchecUneFois(admin, { source: "coach-auto", userId, message: `Demande de test VMA servie non retirée : ${eRetrait.code ?? "?"} ${causeStable(eRetrait.message)}` });
    } else if (!avisMedicalAttendu && !effortMaxInterdit && !ctx.pilotageSensation && !ctx.marcheCourse
      && !testVmaAttendLaReprise(ctx.weekPlan) && !testVmaAttendLaDouleur(ctx)
      // Demandé avant la douleur, il se posait pendant que le Profil disait « pas de test pour l'instant » (relecture, 27/12/2026).
      && !ctx.testVmaApresPremieresSeances
      // ⚠️ NI UNE SEMAINE SANS INTENSITÉ VOULUE (relecture du 20/12/2026) : consignes du kiné, ou budget de qualité à
      // zéro (sans historique, fatigue, VFC, ressenti…). La règle de `qualiteAEviterDe` : on ne pousse pas l'intensité.
      // Un nombre de sorties SEUL ne l'interdit pas (23/12/2026) : le Profil acceptait la demande et rien ne venait jamais. Le
      // test prend alors la place de la séance VMA elle-même, sans échange de jours (`sansEchange`) : le compte ne bouge pas.
      && !testVmaAttendLeKine(ctx) && (ctx.weekPlan.qBudget ?? 0) > 0 && !ctx.cycle.taper) {
      // Le jour où le test est déjà posé, gardé s'il convient encore (sinon il reculerait chaque jour). Illisible :
      // on cherche un jour comme la première fois.
      // ⚠️ UN JOUR DE TEST DÉJÀ PASSÉ DEPUIS LA DEMANDE (relecture du 20/12/2026) : le coureur a couru son test sans
      // saisir la distance, ou l'a sauté. Le reposer donnait un second « 6 min à fond » dès le lendemain du premier,
      // puis chaque semaine. Le coach n'en pose plus : la demande attend la saisie (Profil), ou son annulation, qui
      // permet d'en redemander un. Lecture en panne : pas de test (un effort maximal ne se pose pas dans le doute).
      const { data: testsPoses, error: eDejaPose } = await admin.from("notifications").select("data")
        .eq("user_id", userId).eq("type", "coach_session").eq("data->>sessionType", "Test").gte("data->>date", demandeLe!)
        .order("data->>date", { ascending: true }).limit(5);
      if (eDejaPose) {
        await journaliserEchecUneFois(admin, { source: "coach-auto", userId, message: `Jour du test VMA demandé illisible, pas de test cette fois : ${eDejaPose.code ?? "?"} ${causeStable(eDejaPose.message)}` });
      } else {
        const jours = ((testsPoses ?? []) as { data?: { date?: string } }[]).map((l) => String(l.data?.date ?? "").slice(0, 10));
        if (!jours.some((d) => d < from)) {
          // Le jour choisi par le coureur, s'il en a donné un (Profil, 21/12/2026).
          const place = placerTestVma(semaineBatie, from, ctx, TEST_VMA_REFAIT, jours.find((d) => d >= from) ?? null, { jourVoulu: jourVouluDe(ligneDemande), joursBloques: ctx.joursBloques, pasAvant: testVmaPasAvant(ctx.testVmaDesLe, ctx.weekPlan.longueAvancee, today), sansEchange: ctx.consignes?.seancesMaxSemaine != null, joursDurs: await joursDurs(admin, userId, today, ctx) });
          semaineAvecTest = place.semaine;
          testPose = place.date;
        }
      }
    }
  }
  // Une longue sortie courue hier ou aujourd'hui, prévue ou non : rien de dur le lendemain (28/12/2026). Après la pose du test, qui
  // échange sa place avec la VMA de la semaine : retirée avant, la VMA emportait le test demandé pour un autre jour.
  const week = lendemainDeLongue(ctx, semaineAvecTest, (ctx.longuesPourLui ?? []).filter((d) => decaleJour(d, 1) >= from));

  // ── LE COACH AVANCÉ (Premium, et l'essai qui le montre) ─────────────────────
  // Le modèle relit les séances CLÉS et ajoute à leur « pourquoi » un conseil d'exécution
  // personnalisé — sans jamais toucher à la séance (voir lib/ai/relectureSemaine). Aucun
  // onglet, aucune question à poser : c'est le même plan, mieux expliqué. Starter garde le
  // moteur seul. Best effort : une panne ou un délai dépassé donne le plan sans conseil.
  const coachAvance = planComplet && profilPeut(acces, "plan_ia");
  const langue = normLang(String((profilAcces as { preferred_language?: string } | null)?.preferred_language ?? "fr"));
  // ⚠️ LA RELECTURE ENVOIE TOUT LE DOSSIER DU COACH À GEMINI (antécédents, douleurs, note santé,
  // VFC, sommeil) : seulement avec l'accord IA du coureur, relu dans Auth (06/12/2026). Sans lui,
  // le plan part tel que le moteur l'a construit, sans conseil rédigé.
  const relecture = coachAvance && await accordIADuCompte(admin as unknown as SupabaseClient, userId)
    ? await relireSemaine(admin as unknown as SupabaseClient, { userId, ctx, week, from, lang: langue })
    : null;
  // Le message d'une course C écartée est EN TÊTE du « pourquoi » : `composerPourquoi` garde le début et
  // coupe la fin du motif pour loger un conseil, puis l'écriture coupe à 700 (relectures du 16/11/2026).
  // Il est reposé après les conseils par précaution (`avecCourseCEcartee` est idempotente).
  // Les phrases génériques cèdent la place à celles de SA semaine, sur le plan fini (lib/coach/pourquoiPerso) ; `week` lui-même sert encore.
  const semaineCoach: PlanDay[] = pourquoiPersonnels(ctx, relecture?.conseils.length
    ? planALaSensation(ctx, avecCourseCEcartee(ctx, appliquerConseils(week, relecture.conseils), jourPlan))
        // Le jour du test ne reçoit aucun conseil rédigé : c'est un effort maximal libre, sans allure.
        .map((d) => (testPose && d.date === testPose ? week.find((w) => w.date === testPose) ?? d : d))
    : week, courueHier(ctx, from), from);

  // 2) Remplace le plan à venir. On n'efface QUE le futur : l'historique des séances
  //    déjà passées reste intact pour le suivi d'adhérence.
  // ⚠️ SI CETTE PURGE ÉCHOUE EN SILENCE, LE NOUVEAU PLAN S'AJOUTE À L'ANCIEN. Les
  // écrans dédoublonnent par date (`oneSessionPerDate`) et masqueraient donc le
  // problème, mais la montre, elle, reçoit ce qui est en base : l'athlète se
  // retrouverait avec deux séances contradictoires pour le même jour.
  // AVANT la purge : le plan qu'elle va effacer. Sans lui, impossible de savoir si la
  // réécriture change quelque chose — et la cloche annonçait « Plan mis à jour » chaque
  // nuit (lib/coach/planNotifie). Illisible : on annonce, plutôt que de taire un changement.
  const { data: lignesAvant, error: eAvant } = await admin.from("notifications").select("title, body, read, data")
    .eq("user_id", userId).eq("type", "coach_session").gte("data->>date", from);
  if (eAvant) console.error("[coach-auto] plan précédent illisible, la réécriture sera annoncée :", eAvant.message);
  const planAvant: SeanceEcrite[] | null = eAvant ? null : (lignesAvant ?? []).map((l) => {
    const dl = (l.data ?? {}) as { date?: string; moment?: string };
    return { date: String(dl.date ?? ""), moment: dl.moment ?? null, title: String(l.title ?? ""), body: (l.body as string | null) ?? null, read: l.read === true };
  });
  const { error: ePurge } = await admin.from("notifications").delete()
    .eq("user_id", userId).eq("type", "coach_session").gte("data->>date", from);
  if (ePurge) {
    console.error("[coach-auto] plan à venir non purgé, republication abandonnée :", ePurge.message);
    await journaliserEchec(admin, { source: "coach-auto", userId, message: `Plan à venir non purgé, republication abandonnée : ${ePurge.code ?? "?"} ${ePurge.message}` });
    await retirerSiAvis(jourCoureur);
    return { processed: false, days: 0, pushed: 0, emailed: false, emailSkipped: "purge impossible" };
  }

  const aEcrire = semaineCoach.filter((d: PlanDay) => d.date >= from);
  // Plan du matin : la séance du jour avant et après la nuit. Plan précédent illisible : on ne dit rien.
  const nuitRecalee = opts.parLaNuit && !dayZeroFrozen && planAvant
    ? recalageDeLaNuit(today, planAvant, aEcrire.map((d) => ({ date: d.date, title: d.title.slice(0, 80) })), ctx.readiness.level)
    : null;
  // Lues si rien n'a changé et que tout était déjà lu : pas de « Plan mis à jour » à vide.
  const lue = planAvant != null && reecritureLue(planAvant, aEcrire.map((d) => ({
    date: d.date, moment: d.moment ?? null, title: d.title.slice(0, 80), body: d.detail.slice(0, 200),
  })));
  const rows = aEcrire.map((d: PlanDay) => ({
    user_id: userId,
    type: "coach_session",
    read: lue,
    // ⚠️ `title` et `body` restent en FRANÇAIS : ce sont les champs canoniques, ceux
    // que la montre analyse et que l'IA relit. La version lue par l'athlète est dans
    // `data.i18n`, et l'écran choisit la sienne. Voir lib/ai/planI18n.ts.
    title: d.title.slice(0, 80),
    body: d.detail.slice(0, 200),
    data: {
      from: "coach-auto",
      date: d.date,
      sessionType: d.type,
      subtitle: d.detail.slice(0, DETAIL_MAX),
      // 700 (POURQUOI_MAX de lib/coach/consignesPlan) et non plus 400 : le motif du moteur (≤ 400) PLUS l'étiquette IA et le conseil
      // (≤ 240), composés par `composerPourquoi` qui garde le total sous cette borne.
      why: d.why.slice(0, 700),
      feel: "",
      tags: d.tags.slice(0, 4),
      confirmed: d.confirmed,
      ...(d.veloLong ? { veloLong: d.veloLong } : {}),
      // Le même jour dans les autres langues — mêmes troncatures que le français, sinon
      // une langue afficherait une phrase coupée là où une autre la termine.
      // Le français n'y est pas : il est déjà au-dessus (une seule vérité).
      ...(d.i18n ? { i18n: Object.fromEntries(Object.entries(d.i18n).map(([lang, t]) => [lang, {
        title: t.title.slice(0, 80),
        subtitle: t.detail.slice(0, DETAIL_MAX),
        why: t.why.slice(0, 700),
        tags: t.tags.slice(0, 4),
      }])) } : {}),
      // Créneau de la journée. SANS lui, la déduplication des écrans (qui porte sur
      // `date#moment`) confondrait les deux séances d'un jour doublé et n'en garderait
      // qu'une — celle qui a été écrite en dernier, au hasard de l'insertion.
      ...(d.moment ? { moment: d.moment } : {}),
    },
  }));
  const { error } = await admin.from("notifications").insert(rows);
  if (error) {
    // ⚠️ LA PURGE EST DÉJÀ FAITE (08/11/2026). Rendre `processed: false` laissait l'athlète
    // avec un calendrier VIDE jusqu'au cron de la nuit — et ses appelants (VMA, test de
    // lactate, priorité d'une course) ignorent ce résultat. On remet le plan précédent,
    // relu juste avant la purge, et on journalise.
    let restaure = false;
    if (lignesAvant?.length) {
      const { error: eRetour } = await admin.from("notifications").insert(lignesAvant.map((l) => ({
        user_id: userId, type: "coach_session", title: l.title, body: l.body, read: l.read, data: l.data,
      })));
      restaure = !eRetour;
    }
    await journaliserEchec(admin, {
      source: "coach-auto", userId,
      message: `Nouveau plan refusé (${error.code ?? "?"} ${error.message}) : ${restaure ? "plan précédent remis" : planAvant == null ? "plan précédent illisible, calendrier vide" : lignesAvant?.length ? "plan précédent NON remis, calendrier vide" : "aucun plan précédent"}`,
    });
    await retirerSiAvis(jourCoureur);
    return { processed: false, reason: error.message };
  }

  // 3) Montre : SEULEMENT les jours confirmés. Pousser du prévisionnel encombrerait
  //    Garmin de séances qui vont changer avant d'être courues.
  let pushed = 0;
  // ⚠️ AUCUN REPLI SUR LES VARIABLES D'ENVIRONNEMENT — voir `lib/intervals/identifiants`.
  // C'EST ICI que le défaut se voyait le mieux : le `|| process.env.INTERVALS_ICU_*`
  // faisait pousser le plan de CHAQUE athlète sans montre branchée dans le calendrier
  // intervals.icu de l'éditeur. Relevé le 23/08/2026 sur son compte : deux séances pour
  // le 23/08, `rte-coach-ef60cb0c-…` (la sienne) et `rte-coach-19ab4adf-…` (celle d'un
  // autre inscrit). L'`external_id` porte l'identifiant de l'athlète, donc elles ne
  // s'écrasaient pas — elles s'EMPILAIENT sur le poignet de l'éditeur, pendant que le
  // client, lui, ne recevait rien et voyait « plan poussé sur ta montre ».
  const ids = identifiantsDePaire(opts.athleteId, opts.apiKey);
  const athleteId = ids?.athleteId;
  const apiKey = ids?.apiKey;
  if (athleteId && apiKey && planComplet) {
    try {
      // L'objectif du CONTEXTE, pas la ligne brute : elle survit à la course, et chaque
      // séance envoyée après un marathon s'intitulait encore « Prépa Marathon …
      // — Footing ». Le contexte, lui, écarte un objectif passé.
      const objectiveRace = ctx.objective?.race || null;
      const { data: prof } = await admin.from("profiles").select("*").eq("id", userId).maybeSingle();
      const warmMin = (prof?.warmup_min as number | null | undefined) ?? null;
      const coolMin = (prof?.cooldown_min as number | null | undefined) ?? null;
      // Un refus durable du réglage (séances « allure » sans allure sur la montre) se journalise.
      const seuil = await ensureRunThresholdPace({ athleteId, apiKey, vmaKmh: ctx.vma });
      if (!seuil.ok && !echecMontrePassager(seuil)) {
        await journaliserEchecUneFois(admin, { source: "montre-envoi", userId, message: `Allure seuil non réglée chez intervals.icu : ${causeStable(seuil.error ?? "?")}` });
      }
      // UNE seule lecture pour toute la semaine : la montre ne change pas entre deux jours
      // du même plan, et un appel par jour ferait sept requêtes pour une seule réponse.
      const montre = await litMontre({ athleteId, apiKey });
      // Les battements partent en % de la FC max que la montre applique (lib/coach/fcCible).
      const ciblesFc = avecFcMaxMontre(ctx.ciblesFc, await fcMaxMontre({ athleteId, apiKey }));
      // Même règle que pour le calendrier : on ne pousse pas sur la montre une séance
      // pour un jour déjà couru. Elle y remplacerait, après coup, celle qui a servi.
      // ⚠️ CONFIRMED_DAYS compte des JOURS, pas des entrées. `slice(0, 5)` était juste
      // tant qu'il y avait une séance par jour ; avec un jour doublé, il aurait poussé
      // quatre jours au lieu de cinq — en silence, et seulement pour les athlètes qui
      // doublent. On sélectionne donc les dates, puis toutes leurs séances.
      const datesConfirmees = [...new Set(week.map((x) => x.date))].sort().slice(0, CONFIRMED_DAYS);
      for (const d of week.filter((x) => x.date >= from && datesConfirmees.includes(x.date))) {
        // À LA SENSATION (grossesse, décision de Cyprien du 20/11/2026) : rien sur la montre — une séance sans
        // cible n'est pas un format éprouvé chez intervals.icu, et toute cible (allure, FC) est écartée. Le
        // chemin « jour sans séance courable » retire aussi ce que le coach y avait posé avant.
        // Le test demandé part comme le test du départ : une séance libre, sans allure cible.
        // La sensation d'abord : rien sur la montre d'une coureuse enceinte, pas même un test (jamais posé pour elle).
        const built = ctx.pilotageSensation ? null : d.type === "Test" ? { name: d.title, description: TEST_VMA_MONTRE, sport: "Run" as const }
          : buildWorkoutDescription(d.title, d.detail, `${d.type} ${d.tags.join(" ")}`, objectiveRace, ctx.vma, warmMin, coolMin, montre, ciblesFc, d.moment);
        // ⚠️ UN JOUR SANS SÉANCE COURABLE DOIT ÊTRE NETTOYÉ, PAS IGNORÉ. `continue` seul
        // laissait sur la montre la séance poussée la veille, quand ce jour portait encore
        // un footing. Résultat constaté le 31/08/2026 : plan « Repos », montre « Footing ».
        // Le coureur suit sa montre — il court un jour de récupération prescrit.
        if (!built) {
          const s = await supprimerIntervalsWorkout({ athleteId, apiKey, userId, date: d.date, creneau: d.moment });
          // ⚠️ Une suppression ratée laisse la séance d'hier sur la montre un jour de repos :
          // elle se journalise, sauf un incident passager (429, panne) que la passe suivante
          // réparera (relecture du 02/12/2026 : le résultat était jeté).
          if (!s.ok && !echecMontrePassager(s)) {
            // Message STABLE (sans la date, qui va en `meta`) : une ligne par cause et par jour,
            // pas une par jour du plan (un accès retiré en écrivait jusqu'à cinq).
            await journaliserEchecUneFois(admin, { source: "montre-envoi", userId, message: `Séance non retirée de la montre (jour sans séance) : ${String(s.error ?? "?").slice(0, 160)}`, meta: { date: d.date } });
          }
          // Une séance VMA dont la conversion ne lit pas les fractions ne part pas (aucune cible
          // inventée) : c'est un texte du plan à corriger, il se voit dans /admin (17/12/2026).
          if (!ctx.pilotageSensation && motifSansMontre(d.title, d.detail, `${d.type} ${d.tags.join(" ")}`) === "fractions illisibles") {
            await journaliserEchecUneFois(admin, { source: "montre-envoi", userId, message: "Séance non envoyée à la montre : fractions VMA illisibles", meta: { date: d.date, titre: d.title } });
          }
          continue;
        }
        // Le créneau (`d.moment`) entre dans le NOM, construit par `nomSeanceMontre` : deux
        // séances le même jour ne se distinguent pas autrement dans une liste à 6 h du matin.
        // ⚠️ Jamais ajouté APRÈS coup : le nom repasserait au-delà des 32 octets de Garmin.
        // Le créneau entre aussi dans l'IDENTIFIANT : sans lui, le soir effaçait le matin (17/12/2026).
        const r = await pushIntervalsWorkout({ athleteId, apiKey, userId, name: built.name, date: d.date, description: built.description, sport: built.sport, creneau: d.moment });
        if (r.ok) pushed++;
        // Un envoi raté durablement laisse la montre sur l'ancienne séance : il se journalise
        // (un 429 ou une panne passagère, non : la passe suivante renvoie).
        else if (!echecMontrePassager(r)) {
          await journaliserEchecUneFois(admin, { source: "montre-envoi", userId, message: `Séance non envoyée à la montre : ${String(r.error ?? "?").slice(0, 160)}`, meta: { date: d.date } });
        }
      }
    } catch (e) {
      // Le calendrier reste publié même si la montre est injoignable : on ne fait pas échouer
      // le plan. Mais l'exception n'est plus avalée (17/12/2026) : une réponse mal formée ou
      // une erreur de code laissait la montre sur l'ancienne semaine sans que personne le
      // sache. Une simple coupure réseau, que la passe suivante réparera, n'est pas écrite.
      if (!estCoupureReseau(e)) {
        await journaliserEchecUneFois(admin, { source: "montre-envoi", userId, message: `Semaine non envoyée à la montre : ${causeStable(e)}` });
      }
    }
  }

  // 3 ter) GARMIN EN DIRECT. Appelé à chaque passage : hors formule payante, à la sensation, ou une fois passé à
  //  intervals.icu, la liste est vide et ce qui restait à venir quitte la montre. Non relié : aucun appel.
  {
    const dates = [...new Set(week.map((x) => x.date))].sort().slice(0, CONFIRMED_DAYS);
    const jours = ids || !planComplet || ctx.pilotageSensation ? [] : week.filter((x) => x.date >= from && dates.includes(x.date));
    let warmMin: number | null = null, coolMin: number | null = null, laisser = false;
    if (jours.length && configurationGarmin()) {
      const { data: p, error: eReglages } = await admin.from("profiles").select("warmup_min, cooldown_min, intervals_athlete_id, intervals_api_key").eq("id", userId).maybeSingle();
      // Illisible : on ne sait pas s'il est passé à intervals.icu, qui enverrait les mêmes séances. On ne touche à rien.
      if (eReglages) { laisser = true; await journaliserEchecUneFois(admin, { source: "garmin-plan", userId, message: `Profil illisible, plan non envoyé à Garmin : ${eReglages.code ?? "?"} ${causeStable(eReglages.message)}` }); }
      if (identifiantsDe(p as Parameters<typeof identifiantsDe>[0])) laisser = true;
      warmMin = (p?.warmup_min as number | null | undefined) ?? null;
      coolMin = (p?.cooldown_min as number | null | undefined) ?? null;
    }
    const illisibles: string[] = [];
    const voulues = jours.flatMap((d) => {
      const seance = d.type === "Test" ? testVmaGarmin(d.title) : seanceGarminDe({ title: d.title, detail: d.detail, type: `${d.type} ${d.tags.join(" ")}`, moment: d.moment },
        { objectif: ctx.objective?.race || null, vma: ctx.vma, warmMin, coolMin, ciblesFc: ctx.ciblesFc, siIllisible: () => illisibles.push(d.title) });
      return seance ? [{ date: d.date, creneau: d.moment, seance }] : [];
    });
    if (laisser) await retirerSiAvis(jourCoureur);
    // Avis attendu, ou plus rien à envoyer, avec un jour déjà figé : la séance d'aujourd'hui quitte aussi la montre.
    const g = laisser ? null : await envoyerPlanGarmin(admin as unknown as SupabaseClient, userId, voulues, avisMedicalAttendu || !jours.length ? jourCoureur : from);
    if (g && illisibles.length) await journaliserEchecUneFois(admin, { source: "garmin-plan", userId, message: `Séance non envoyée à Garmin, étapes illisibles : ${causeStable(illisibles[0])}` });
    if (g) pushed += g.envoyees;
  }

  // 3 bis) FIN DE L'ESSAI : RETIRER CE QUE LE PLAN PAYANT AVAIT MIS SUR LA MONTRE (20/12/2026).
  //  Le bloc ci-dessus ne tourne que pour un plan complet : passé en gratuit, le coureur gardait au poignet
  //  les jours confirmés de son dernier plan payant, en contradiction avec son nouveau calendrier (et avec
  //  la page tarifs : « ce qui s'arrête : l'envoi sur la montre »). On ne le fait qu'une fois : quand le
  //  passage précédent avait envoyé des séances, ou qu'un retrait précédent a échoué.
  let montreARetirer = false;
  if (athleteId && apiKey && !planComplet) {
    const { data: etatPrec, error: eEtatPrec } = await admin.from("notifications").select("data")
      .eq("user_id", userId).eq("type", "auto_coach_state").maybeSingle();
    const prec = (etatPrec?.data ?? null) as { pushed?: unknown; montreARetirer?: unknown; planComplet?: unknown } | null;
    // Lecture en panne : on retente au passage suivant plutôt que de laisser la montre en l'état.
    // `planComplet` du passage précédent : même un dernier passage payant aux envois tous ratés (429) a pu laisser
    // des séances des passages d'avant. `pushed` reste lu pour les états écrits avant ce champ.
    const aRetirer = !!eEtatPrec || prec?.planComplet === true || Number(prec?.pushed) > 0 || prec?.montreARetirer === true;
    if (aRetirer) {
      const r = await retirerSeancesCoachDesJours({ athleteId, apiKey, userId, oldest: today, newest: decaleJour(today, JOURS_RETRAIT_MONTRE) });
      if (!r.ok) {
        montreARetirer = true;
        if (!echecMontrePassager(r)) {
          await journaliserEchecUneFois(admin, { source: "montre-envoi", userId, message: `Séances du plan payant non retirées de la montre (fin d'essai) : ${String(r.error ?? "?").slice(0, 160)}` });
        }
      }
    }
  }

  // 4) PRÉVENIR L'ATHLÈTE — sinon la replanification instantanée ne sert à rien.
  //
  // Le plan est prêt bien avant qu'il pense à ouvrir l'application : sans un mot, on a
  // résolu un problème que personne ne voit. L'envoi est encadré par trois règles
  // (consentement, rythme, rien d'inventé) : voir lib/notify/planReady.
  //
  // On lit l'état PRÉCÉDENT avant de l'écraser : c'est lui qui porte la date du dernier
  // e-mail, ce qui évite une colonne dédiée en base.
  // Le budget est un plafond : ce que le coureur lit est ce que la semaine porte vraiment.
  // Jour 0 gelé : la séance d'aujourd'hui est celle DÉJÀ ÉCRITE au calendrier, hors de `from`. L'oublier faisait dire « pas de
  // séance de qualité » au-dessus d'une VMA du jour (relecture du 23/12/2026). Illisible : la phrase n'est pas réécrite.
  // `poseesLues` : les séances dures que le calendrier porte, jour gelé compris ; `null` si la séance du jour est illisible.
  const aVenirPosees = week.filter((d: PlanDay) => d.date >= from).map((d) => ({ date: d.date, sessionType: d.type, tags: d.tags as readonly unknown[] }));
  let poseesLues: { date: string; sessionType?: string | null; tags?: readonly unknown[] | null }[] | null = aVenirPosees;
  if (dayZeroFrozen) {
    const { data: duJour, error: eDuJour } = await admin.from("notifications").select("data")
      .eq("user_id", userId).eq("type", "coach_session").eq("data->>date", today);
    if (eDuJour) await journaliserEchecUneFois(admin, { source: "coach-auto", userId, message: `Séance du jour illisible, phrase du coach laissée telle quelle : ${eDuJour.code ?? "?"} ${causeStable(eDuJour.message)}` });
    poseesLues = eDuJour ? null : [...((duJour ?? []) as { data?: { sessionType?: string | null; tags?: readonly unknown[] | null } }[]).map((l) => ({ date: today, sessionType: l.data?.sessionType, tags: l.data?.tags })), ...aVenirPosees];
  }
  // Un test VMA est un effort maximal : la phrase ne dit pas « pas de séance de qualité » au-dessus de lui.
  const duresPosees = poseesLues ? poseesLues.filter(estDurePosee).length : Infinity;
  const { data: prevState, error: ePrevState } = await admin.from("notifications").select("id, data")
    .eq("user_id", userId).eq("type", "auto_coach_state").maybeSingle();
  if (ePrevState) await journaliserEchecUneFois(admin, { source: "coach-auto", userId, message: `État précédent illisible, alertes du coach remises : ${ePrevState.code ?? "?"} ${causeStable(ePrevState)}` });
  const lastEmailAt = (prevState?.data as { lastPlanEmailAt?: string } | null)?.lastPlanEmailAt ?? null;
  let emailed = false;
  // ⚠️ L'e-mail « ton plan est à jour » part APRÈS UNE SÉANCE et dit ce qu'elle a montré
  // et ce qu'elle change : c'est le coach adaptatif. Le plan gratuit ne lit pas les séances,
  // il n'a donc rien de tel à annoncer.
  let emailSkipped: string | undefined = objectifSeul
    ? "plan gratuit (objectif seul)"
    : opts.notify ? undefined : "replanification sans séance nouvelle";
  if (opts.notify && planComplet) {
    const { sendPlanReadyEmail } = await import("@/lib/notify/planReady");
    const r = await sendPlanReadyEmail(admin, {
      userId,
      lastSession: ctx.lastSession ? { ...ctx.lastSession, effect: effetPose(ctx.lastSession.effect, duresPosees), shows: ctx.lastSession.shows.slice(0, 4) } : null,
      // Ce qui reste À VENIR : une séance déjà courue n'a rien à faire dans un e-mail
      // qui annonce la suite.
      // `type` et `detail` restent français (ils sont filtrés par mots-clés) ; `i18n`
      // permet à l'e-mail d'écrire le NOM des séances dans la langue de l'athlète.
      days: week.filter((d) => d.date >= from).map((d) => ({
        date: d.date, type: d.type, title: d.title, detail: d.detail,
        ...(d.i18n ? { i18n: Object.fromEntries(Object.entries(d.i18n).map(([l, t]) => [l, { title: t.title }])) } : {}),
      })),
      objective: ctx.objective ? { race: ctx.objective.race, daysToRace: ctx.daysToRace } : null,
      lastEmailAt,
    }).catch(() => ({ sent: false, skipped: "erreur inattendue" }));
    emailed = r.sent;
    emailSkipped = r.skipped;
  }

  // 5) Trace du dernier passage + POURQUOI le plan ressemble à ça.
  //
  // Défaut réel corrigé ici : un athlète venait de basculer son objectif d'un 10 km vers
  // un marathon et voyait sept footings identiques dans son calendrier. Il en a conclu que
  // le coach avait ignoré son changement. En réalité le macro-plan ÉTAIT devenu spécifique
  // marathon (Seuil + Allure mara), mais aucune qualité n'était posée cette semaine-là
  // parce que son ratio aigu:chronique était à 2,4 et son TSB à −44 — une fatigue bien
  // réelle. L'application savait tout cela et n'en disait rien nulle part.
  //
  // On sérialise donc l'explication À L'INSTANT où le plan est construit, avec le même
  // contexte : le calendrier ne peut alors plus afficher une raison qui contredit le plan.
  // 4 ter) LES ALERTES DU COACH SUR LE TÉLÉPHONE (Premium et essai, lib/coach/alertesCoach) :
  // séance du jour changée, charge qui monte trop vite. Passages AUTOMATIQUES seulement (`alertes`,
  // posé par la synchro et le plan du matin) : après une action du coureur, il voit déjà le changement.
  // Les marques (dernière séance annoncée, dernière alerte de charge) sont recopiées à chaque passage.
  // ⚠️ État précédent illisible : pas d'alerte, ses marques anti-répétition sont inconnues.
  const marquesAlertes = premium && !dayZeroFrozen && opts.alertes === true && !ePrevState
    ? await alertesDuCoach(admin, {
        userId, jour: today, fuseau: ctx.fuseau, etatAvant: prevState?.data, typesDuJour: aEcrire.filter((d) => d.date === today).map((d) => d.type),
        changeDuJour: planAvant ? recalageDeLaNuit(today, planAvant, aEcrire.map((d) => ({ date: d.date, title: d.title.slice(0, 80) })), ctx.readiness.level) : null,
      }).catch(async (e: unknown) => {
        await journaliserEchecUneFois(admin, { source: "alertes-coach", userId, message: `Alertes du coach non envoyées (exception) : ${causeStable(e)}` });
        return marquesDe(prevState?.data);
      })
    : marquesDe(prevState?.data);

  // La même lecture que les textes du plan, depuis aujourd'hui : comptée depuis le lendemain d'un jour gelé, un départ à J+7 coupait une semaine entière.
  const semaineCoupee = !!ctx.coupeeParDepart;
  const stateData = {
    at: new Date().toISOString(), days: rows.length, pushed,
    // Les alertes déjà envoyées : la même ne repart pas (lib/coach/alertesCoach).
    ...marquesAlertes,
    // Un retrait de fin d'essai raté se retente au passage suivant (3 bis).
    ...(montreARetirer ? { montreARetirer: true } : {}),
    // Lu par le passage suivant : un plan complet a pu envoyer sur la montre (3 bis).
    planComplet,
    // Lu par le plan du matin (`replanSiNuitArrivee`) : Premium et essai seulement.
    premium,
    // Le jour que ce plan décide, et le fuseau du coureur : à l'ouest de Paris, le passage de nuit tombe
    // la veille au soir ; c'est ce jour dépassé qui déclenche alors le plan du matin.
    jourPlan: today, fuseau: ctx.fuseau ?? FUSEAU_DEFAUT,
    // Le jour dont la nuit n'était pas encore arrivée (plan du matin, `replanSiNuitArrivee`).
    ...(nuitAttendue ? { nuitAttendue } : {}),
    // Ce que la nuit a changé à la journée : le tableau de bord le dit (« ta nuit a changé ta séance »).
    ...(nuitRecalee ? { nuitRecalee } : {}),
    readiness: ctx.readiness.level,
    reasons: [...ctx.readiness.reasons.slice(0, 4), ...(ctx.readiness.note ? [ctx.readiness.note.fr] : [])],
    // La récupération d'après-course, STRUCTURÉE (course, date de reprise) : le tableau de
    // bord la rappelle dans la langue de l'athlète au lieu d'y promettre une séance de qualité.
    recuperation: ctx.recuperation ?? null,
    // Le tableau de bord tait le bandeau « Fais ton test VMA » tant que le programme dure.
    marcheCourse: ctx.marcheCourse ? { etape: ctx.marcheCourse.etape, total: ctx.marcheCourse.total } : null,
    // Et pendant une reprise après un arrêt, marche de sortie comprise (`lib/health/testVmaAEviter`).
    repriseArret: testVmaAttendLaReprise(ctx.weekPlan) ? ctx.weekPlan.repriseArret ?? "sortie" : null,
    // Relu par la règle commune (`testVmaAEviterDe`) : pas d'invitation au test tant qu'une douleur est active.
    douleurActive: testVmaAttendLaDouleur(ctx),
    // Et près d'une course, ou pendant la récupération qui la suit (`testVmaAttendLaCourse`).
    courseProche: courseProche || (courseAuTest && !testASaisir),
    // Et tant que le nombre de sorties fixé par le kiné est atteint (`testVmaAttendUneSortieLibre`).
    ...(sortiesKineAtteintes && !testASaisir ? { sortiesKineAtteintes: true } : {}),
    // Et pendant une absence, tant que le retour demande une reprise (`testVmaAttendLAbsence`).
    // Et chez qui a déclaré ne pas courir, avant ses premières séances : le coach ne posait pas le test, l'accueil y invitait (26/12/2026).
    ...(ctx.testVmaApresAbsence || ctx.testVmaApresPremieresSeances || longueAuTest || (absenceAuTest && !testASaisir) ? { testApresAbsence: true } : {}),
    // Le test attend un jour plus reposé (`fatigueDuTest`) : la saisie reste ouverte, et le bandeau dit pourquoi.
    ...(fatigue ? { testFatigue: fatigue } : {}),
    advice: ctx.readiness.advice.slice(0, 400),
    qBudget: ctx.weekPlan.qBudget,
    // Le calendrier ne dit pas « il reprend dès que la fatigue redescend » : ce n'est pas la fatigue.
    ...(ctx.weekPlan.sansDure ? { sansDure: true } : {}),
    // La dernière qualité n'a survécu que grâce au plancher « préparation en cours » :
    // le bandeau doit le dire, sinon l'athlète voit une séance allégée sans savoir
    // qu'elle a failli disparaître, ni pourquoi elle est raccourcie.
    qualityFloored: ctx.weekPlan.floored,
    // Sport pratiqué hors course : c'est souvent LUI qui explique un allègement, et
    // l'athlète n'avait aucun moyen de le savoir (le calendrier ne montre que la course).
    cross: ctx.cross.label ? { label: ctx.cross.label, minutes: ctx.cross.minutes, tss: ctx.cross.tss, sharePct: ctx.cross.sharePct } : null,
    // CE QUE LA DERNIÈRE SÉANCE A MONTRÉ. Depuis que le plan est republié dans la minute
    // qui suit une séance, l'athlète voit son calendrier bouger : il doit lire pourquoi,
    // sans avoir à ouvrir une page d'analyse.
    lastSession: ctx.lastSession
      ? { ...ctx.lastSession, effect: effetPose(ctx.lastSession.effect, duresPosees), shows: ctx.lastSession.shows.slice(0, 4) }
      : null,
    // Le jour 0 a-t-il été gelé parce qu'une séance y était déjà enregistrée ?
    dayZeroFrozen,
    // CE QUE LA DOULEUR A CHANGÉ et LES CONSIGNES DU KINÉ appliquées (Santé, 10/11/2026) :
    // l'écran Santé les montre au coureur, sans relire le texte du plan.
    douleurEffets: ctx.effetsDouleur ? {
      ...ctx.effetsDouleur,
      ...(longueLoinPosee && ctx.volume.longueLoin ? { sortieLongue: ctx.effetsDouleur.sortieLongueLoin ?? null } : {}),
      lignesDroites: (() => {
        const footings = week.filter((d: PlanDay) => d.date >= from && d.type === "Endurance");
        // Le footing qui aurait porté les lignes droites est le DEUXIÈME : pendant une reprise après un
        // arrêt, la reprise les a déjà retirées s'il tombe avant le premier jour où une séance dure est permise.
        const deuxieme = footings[1]?.date;
        return lignesRetireesParDouleur(footings.length,
          { taper: ctx.cycle.taper, semaineCourse: week.some((d: PlanDay) => d.type === "Course"), sansHistorique: ctx.noHistory,
            effortMax: !!ctx.effortMaximalInterdit || !!ctx.weekPlan.footingsChoisis || !!ctx.weekPlan.sansDure,
            lignesPermises: !!ctx.weekPlan.lignesPermises,
            lendemainLongue: footings.length === 1 && ((!!ctx.weekPlan.longueHier && footings[0].date === today) || week.some((d: PlanDay) => d.type === "Sortie longue" && ecartJours(footings[0].date, d.date) === 1)),
            reprise: lignesRetireesParReprise({ reprise: !!ctx.weekPlan.repriseArret, qualiteDes: ctx.weekPlan.qualiteDes ?? 0,
              deuxiemeFootingJour: deuxieme == null ? null : ecartJours(deuxieme, today) }) });
      })(),
    } : null,
    consignes: ctx.consignes ?? null,
    // L'objectif tel qu'il a RÉELLEMENT été pris en compte : c'est ce qui permet à
    // l'athlète de vérifier que son changement a bien été enregistré.
    objective: ctx.objective ? { race: ctx.objective.race, raceDate: ctx.objective.raceDate, distanceKm: ctx.objective.distanceKm } : null,
    daysToRace: ctx.daysToRace,
    // Heure de départ saisie par l'athlète — absente du catalogue, les agrégateurs ne la
    // publient pas. On la fait suivre jusqu'au calendrier, où elle sert vraiment.
    heureDepart: ctx.objective?.heureDepart ?? null,
    phase: ctx.macroPlan[0]?.phase ?? null,
    // LA SÉANCE MANQUÉE NE SE RATTRAPE PLUS (lib/coach/qualiteRecente). Sans une ligne pour
    // le dire, l'athlète la verrait simplement disparaître — et croirait le coach en panne,
    // exactement comme il le croyait quand elle revenait chaque matin.
    qualiteManquee: ctx.qualiteRecente?.manquees ?? [],
    // Mémoire du coach avancé : réutilisée tant que les séances relues ne changent pas.
    ...(relecture ? { relecture } : {}),
    prochaineQualite: week.find((d: PlanDay) => d.date >= from && estQualitePrescrite({ sessionType: d.type, tags: d.tags }))?.date ?? null,
    // Ce que la semaine porte VRAIMENT, pas la feuille de route : elle annonçait « VMA » le lendemain d'une VMA déjà courue,
    // sous une phrase qui disait « pas de séance de qualité » (23/12/2026). Séance du jour illisible : les jours à venir seuls.
    plannedQuality: qualitesPosees(poseesLues ?? aVenirPosees),
    nextWeekQuality: ctx.macroPlan[1]?.quality ?? [],
    // Un départ coupe la semaine : une cible à 0 veut dire « rien à courir », pas « cible inconnue » (l'accueil se repliait sur 50 km).
    semaineCoupee,
    // Avec une douleur, après une longue course non prévue (48 km annoncés au-dessus de six jours de repos) ou sous la borne de `sautSortie`, la cible
    // affichée est ce que le plan pose, jamais plus.
    targetKm: cibleAffichee(week, { targetKm: ctx.volume.targetKm, douleur: !!ctx.effetsDouleur || !!ctx.recuperation?.nonPrevue || ctx.gardes?.course?.date === jourCoureur, retireParSautKm: ctx.volume.retireParSautKm, sortieMaxKm: ctx.volume.sortieMaxKm,
      avantDepart: semaineCoupee, allegee: ctx.weekPlan.longueAvancee != null || week !== semaineAvecTest,
      allureFacile: ctx.allureCalcul ?? ctx.easyPace ?? ctx.allureVecue ?? null, kmDure: coutQualiteKm(ctx.allureCalcul ?? ctx.easyPace, ctx.warmCool.warm, ctx.warmCool.cool) }),
    // Celle que le plan a posée : loin d'aujourd'hui, le sommeil et la VFC ne la raccourcissent pas.
    // Et sa distance se lit sur la séance posée : le plan peut l'arrêter plus court que le contexte (garde du footing).
    // Aucune sortie longue au calendrier (semaine de course, jours bloqués) : la ligne n'en annonce pas (relecture du 23/12/2026).
    // Sa distance aussi : courue le jour gelé, elle se lit sur la séance écrite, pas sur un « aujourd'hui » recalculé.
    longRunKm: !(poseesLues ?? aVenirPosees).some((x) => x.sessionType === "Sortie longue") ? 0
      : kmSortieLonguePosee((poseesLues ?? aVenirPosees).map((x) => ({ type: String(x.sessionType ?? ""), tags: (x.tags ?? []).map(String) })) as unknown as PlanDay[]) ?? (longueLoinPosee ? ctx.volume.longueLoin?.km ?? ctx.volume.longRunKm : ctx.volume.longRunKm),
    // Avertissements de réalisme : ils ne vivaient que dans le prompt de l'IA, donc
    // l'athlète ne les voyait jamais sur son calendrier.
    warnings: ctx.objectiveWarnings.slice(0, 3),
    // Date du dernier e-mail RÉELLEMENT parti — c'est elle qui espace les envois. Elle
    // est reportée telle quelle quand rien n'a été envoyé : l'écraser remettrait le
    // compteur à zéro et autoriserait un e-mail toutes les dix minutes.
    lastPlanEmailAt: emailed ? new Date().toISOString() : lastEmailAt,
  };
  /**
   * ⚠️ CET ÉCHEC-LÀ ENVOIE DES E-MAILS EN BOUCLE.
   *
   * Le commentaire ci-dessus dit ce que porte `lastPlanEmailAt` : c'est lui qui espace
   * les envois. L'écriture n'était pas contrôlée — si elle échoue, la date n'avance
   * pas, et la synchronisation suivante (toutes les dix minutes) croit qu'aucun e-mail
   * n'est parti. Elle en renvoie un. Puis un autre. L'athlète reçoit son « plan à jour »
   * six fois par heure, et se désabonne — ou signale l'expéditeur, ce qui abîme la
   * réputation du domaine pour tous les autres.
   */
  const { error: eEtat } = prevState?.id
    ? await admin.from("notifications").update({ data: stateData }).eq("id", prevState.id)
    : await admin.from("notifications").insert({ user_id: userId, type: "auto_coach_state", title: "auto-coach", body: "", data: stateData });
  if (eEtat) {
    console.error("[coach-auto] état non enregistré (risque d'e-mails répétés) :", eEtat.message);
    // Au journal (21/12/2026) : l'état porte aussi les marques des alertes du téléphone.
    await journaliserEchecUneFois(admin, { source: "coach-auto", userId, message: `État du coach non enregistré (e-mails et alertes peuvent se répéter) : ${eEtat.code ?? "?"} ${causeStable(eEtat)}` });
  }

  // 5 bis) LA COURBE DE L'OBJECTIF (Premium et essai, lib/coach/courbeObjectif) : un point par semaine,
  // dans sa propre ligne. Lecture ratée : on n'écrit rien (écrire sans l'historique l'effacerait).
  if (premium && ctx.objective && ctx.predictionObjectifSec) {
    await noterPointObjectif(admin, userId, { race: ctx.objective.race, distanceKm: ctx.objective.distanceKm, jour: today, sec: ctx.predictionObjectifSec });
  }

  // 6) CE QUE PREMIUM AURAIT CHANGÉ — pour un plan bâti sur la lecture essentielle seulement.
  // Le même moteur sur le contexte complet, aucun modèle ; recalculé seulement quand ses
  // entrées changent (voir lib/ai/rappelPremiumServeur). Après la publication : le plan de
  // l'athlète ne doit jamais attendre un rappel commercial.
  const rappelPremium = rappelPremiumPour(acces)
    ? await actualiserRappelPremium(admin, { userId, ctx, semaine: semaineMoteur, affichee: semaineCoach, depuis: from, maintenant })
    : undefined;

  return { processed: true, days: rows.length, pushed, emailed, emailSkipped, ...(rappelPremium ? { rappelPremium } : {}) };
}

/** Écrit le point de la semaine de la courbe de l'objectif ; jamais bloquant, jamais muet. */
async function noterPointObjectif(admin: Admin, userId: string, o: { race: string; distanceKm: number; jour: string; sec: number }) {
  const { data: ligne, error: eLu } = await admin.from("notifications").select("id, data")
    .eq("user_id", userId).eq("type", TYPE_COURBE_OBJECTIF).maybeSingle();
  if (eLu) {
    await journaliserEchecUneFois(admin, { source: "coach-auto", userId, message: `Courbe de l'objectif illisible, point de la semaine non noté : ${eLu.code ?? "?"} ${causeStable(eLu.message)}` });
    return;
  }
  const courbe = avecPointDeLaSemaine(ligne?.data ?? null, o);
  if (!courbe) return;
  const { error } = ligne?.id
    ? await admin.from("notifications").update({ data: courbe }).eq("id", ligne.id)
    : await admin.from("notifications").insert({ user_id: userId, type: TYPE_COURBE_OBJECTIF, title: "courbe-objectif", body: "", read: true, data: courbe });
  if (error) await journaliserEchecUneFois(admin, { source: "coach-auto", userId, message: `Courbe de l'objectif non enregistrée : ${error.code ?? "?"} ${causeStable(error.message)}` });
}
