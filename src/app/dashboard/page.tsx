import { recalageDuJour } from "@/lib/coach/planDuMatin";
import { courbePourObjectif, TYPE_COURBE_OBJECTIF } from "@/lib/coach/courbeObjectif";
import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { fuseauOuDefaut } from "@/lib/time/fuseau";
import { cleApiCoupee, jourCoupure } from "@/lib/intervals/auth";
import { createClient } from "@/lib/supabase/server";
import type { AnalyseMemorisee } from "@/lib/dashboard/derniereAnalyse";
import { BentoDashboard } from "@/components/dashboard/BentoDashboard";
import { TYPE_APTITUDE } from "@/lib/health/aptitude";
import { remesureSelonCadre } from "@/lib/coach/remesureVma";
import { testVmaAEviterDe, testAttendLeReposDe, avisMedicalEnAttenteDe, santeIllisibleDe, modeRemesureDe, effortDurExcluPour, lireConsignesKine } from "@/lib/health/testVmaAEviter";
import { lireDouleurActive } from "@/lib/health/douleurActive";
import { TestVmaBanner } from "@/components/dashboard/TestVmaBanner";
import { InviteAvis } from "@/components/dashboard/InviteAvis";
import { momentFavorable } from "@/lib/avis/invite";
import { TYPE_AVIS } from "@/lib/avis/store";
import { stripProfileSecrets } from "@/lib/profile/safe";
import type { Objective } from "@/components/dashboard/ObjectiveCard";
import { objectifEnCours } from "@/lib/coach/prochaineCourse";
import { loadRisk } from "@/lib/running/fitness";
import { vmaAffichee } from "@/lib/dashboard/vmaAffichee";
import { fcMaxDeLAthlete } from "@/lib/coach/fcMaxServeur";
import { validerRecordDeclare, type RecordDeclare } from "@/lib/dashboard/records";
import { oneSessionPerSlot, slotKey } from "@/lib/coach/sessions";
import { TYPE_LONGUE_AVANCEE, couruParJour, etatLongueAvancee, kmParJour, lireLongueAvancee, seancesDuPlan } from "@/lib/coach/longueAvancee";
import { isRun } from "@/lib/intervals/sport";
import { seancesSansRessenti } from "@/lib/dashboard/ressenti";
import { chargePourLaCarte } from "@/lib/dashboard/charge";
import { volumeDemontre, volumePourLaCarte, type SeanceKm } from "@/lib/dashboard/semaines";
import { computeStreak, coursesDeLObjectif, jourLocal, decaleJour, type StreakWorkout, type StreakPrescription } from "@/lib/streak/compute";
import { accesDe, peut } from "@/lib/billing/access";
import { estAdmin } from "@/lib/admin/acces";
import { serieVfc } from "@/lib/health/vfc";
import { mesuresArretees } from "@/lib/health/mesureArretee";
import type { HRVData } from "@/types";
import { signalerLectures } from "@/lib/dashboard/lecturesServeur";
import { lireSeancesVma } from "@/lib/dashboard/seancesVma";
import { AccordIA } from "@/components/auth/AccordIA";
import { etatAccordIA } from "@/lib/auth/consentement";
import { textesIAEnPause } from "@/lib/ai/pauseIA";
import { metadataTitre } from "@/lib/i18n/titresPages";

export const dynamic = "force-dynamic";
export const generateMetadata = metadataTitre("tableau");

export default async function DashboardPage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  // ── Fenêtre de LA SÉRIE ─────────────────────────────────────────────────────
  // Deux requêtes DÉDIÉES et volontairement maigres. Les requêtes existantes sont
  // plafonnées à 40 lignes : côté prescriptions, l'auto-coach en accumule ~1 par
  // jour écoulé + 7 à venir, donc 40 lignes ne couvrent qu'un mois — la série se
  // serait tue au-delà, sans que rien ne l'indique. On charge donc explicitement la
  // fenêtre d'observation, en ne demandant que les colonnes réellement lues.
  // ⚠️ LE FUSEAU DE L'ATHLÈTE, PAS CELUI DU SERVEUR. Cette page est rendue à iad1
  // (États-Unis) : sans ce paramètre, `jourLocal` répondait la VEILLE entre minuit et
  // 6 h heure de Paris, et la flamme de série se calculait sur le mauvais jour.
  const fuseauAthlete = fuseauOuDefaut(decodeURIComponent((await cookies()).get("pacevo_tz")?.value ?? ""));
  const streakToday = jourLocal(new Date(), fuseauAthlete);
  const streakFrom = decaleJour(streakToday, -119);

  // ⚠️ LE JOUR DE L'ATHLÈTE (06/11/2026). C'était `aujourdhui(FUSEAU_DEFAUT)`, le jour de
  // PARIS : pour un coureur d'un autre fuseau, entre minuit à Paris et minuit chez lui, la
  // séance de demain s'affichait comme « Séance du jour ». Le même jour que la série.
  const today = streakToday;

  const [profileRes, hrvRes, workoutsRes, planRes, sleepRes, coachRes, feedbackRes, objRes, baseRes, prRes, chargeRes, streakWkRes, streakPlanRes, avisRes, nbSeancesRes, premiereRes, declaresRes, garageRes, etatCoachRes, analysesRes, fcMaxVma, seancesVmaRes, courbeRes, nuitsRes, longueRes] = await Promise.all([
    supabase.from("profiles").select("*").eq("id", user!.id).single(),
    supabase.from("hrv_data").select("*").eq("user_id", user!.id).order("date", { ascending: false }).limit(14),
    supabase.from("workouts").select("*").eq("user_id", user!.id).order("date", { ascending: false }).limit(40),
    supabase.from("training_plans").select("*").eq("user_id", user!.id).eq("is_active", true).order("created_at", { ascending: false }).limit(1).maybeSingle(),
    supabase.from("sleep_data").select("total_sleep_min,sleep_score,body_battery_end,deep_sleep_min,rem_sleep_min,date").eq("user_id", user!.id).order("date", { ascending: false }).limit(1).single(),
    // ⚠️ ON NE RAMÈNE QUE LES SÉANCES À VENIR. Cette lecture rapportait les 40
    // dernières séances — 110 Ko mesurés, la plus grosse de la page — pour n'en garder
    // ENSUITE qu'une seule : la prochaine. Le filtre est le même, il se fait juste du
    // bon côté. La série, elle, a sa propre requête (`streakPlanRes`) et n'est pas
    // touchée : c'est elle qui a besoin du passé.
    supabase.from("notifications").select("title,body,data,created_at").eq("user_id", user!.id).eq("type", "coach_session").gte("data->>date", today).order("created_at", { ascending: false }).limit(40),
    supabase.from("notifications").select("data").eq("user_id", user!.id).eq("type", "session_feedback").order("created_at", { ascending: false }).limit(60),
    supabase.from("notifications").select("data").eq("user_id", user!.id).eq("type", "race_objective").order("created_at", { ascending: false }).limit(1).maybeSingle(),
    supabase.from("performance_baselines").select("vma_kmh,max_hr,tested_at").eq("user_id", user!.id).order("tested_at", { ascending: false }).limit(1).single(),
    // La ligue et le compte des nouveaux inscrits de la semaine ne sont plus lus (09/11/2026) :
    // ils ne servaient qu'aux cartes « Badges » et « Communauté », retirées du tableau de bord.
    // ── RECORDS PAR DISTANCE — requête DÉDIÉE, sur TOUT l'historique ──────────────
    // La liste principale est plafonnée à 40 activités, soit ici deux mois seulement.
    // La carte « Records personnels » se calculait dessus et annonçait donc, avec le
    // badge RP, le meilleur temps des DEUX DERNIERS MOIS. Constaté sur des données
    // réelles : 25:48 affiché au 5 km alors que le vrai record est 16:07, et 41:20 au
    // 10 km alors que le vrai est 33:58 — près de huit minutes d'écart, sur une carte
    // qui dit « record ». On charge donc les seules séances candidates, sur toute la
    // durée du compte : filtrées à la COURSE À PIED (un tour de vélo de 21 km serait
    // sinon devenu un record du semi-marathon) et bornées aux quatre distances.
    supabase.from("workouts").select("date,distance_km,duration_seconds")
      .eq("user_id", user!.id).eq("sport", "run").gt("duration_seconds", 0)
      .or("and(distance_km.gte.4.7,distance_km.lte.5.4),and(distance_km.gte.9.4,distance_km.lte.10.6),and(distance_km.gte.20,distance_km.lte.22),and(distance_km.gte.40.5,distance_km.lte.43.5)")
      .order("duration_seconds", { ascending: true }).limit(400),
    // ── CHARGE (CTL/ATL/TSB) — requête DÉDIÉE, au moins une année de mise en route
    // Le modèle est une moyenne mobile exponentielle de constante 42 jours. Alimentée
    // sur 42 jours seulement et amorcée à une valeur arbitraire, elle N'A PAS CONVERGÉ :
    // l'amorce pèse encore (1−1/42)^42 ≈ 36 % du résultat. Mesuré sur ce compte, les
    // 40 points d'amorce écrits en dur apportaient 14,5 des 53,7 de « Forme » affichés,
    // et la « Fraîcheur » sortait à −3,6 au lieu de −10,8 — assez pour faire basculer
    // le verdict de « charge lourde » à « charge équilibrée ».
    // Une année d'historique rend l'amorce négligeable : (1−1/42)^365 ≈ 0,015 %.
    // Sans borne de date, comme le coach : les séances d'avant un long arrêt disent que ce coureur reprend (22/12/2026).
    // Tous sports confondus, volontairement : un tour de vélo fatigue aussi.
    supabase.from("workouts").select("date,tss,type,duration_seconds,sport,distance_km")
      .eq("user_id", user!.id).order("date", { ascending: false }).limit(1000),
    supabase.from("workouts").select("date,sport,type,duration_seconds,distance_km,tss,training_effect")
      .eq("user_id", user!.id).gte("date", streakFrom).order("date", { ascending: false }).limit(500),
    // Trié par created_at DÉCROISSANT : `oneSessionPerSlot` garde la première vue de
    // chaque créneau, donc la décision la PLUS RÉCENTE. Trier par date casserait la
    // déduplication en silence (on garderait une prescription périmée).
    supabase.from("notifications").select("created_at,data")
      .eq("user_id", user!.id).eq("type", "coach_session").gte("data->>date", streakFrom)
      .order("created_at", { ascending: false }).limit(600),
    // L'invitation à laisser un avis (voir plus bas) : ces deux lectures faisaient une
    // TROISIÈME vague après celle-ci, alors qu'elles ne dépendent que de l'identifiant.
    // Une vague de moins = un aller-retour de moins avant le premier octet (22/09/2026).
    supabase.from("notifications").select("id").eq("user_id", user!.id).eq("type", TYPE_AVIS).limit(1),
    supabase.from("workouts").select("id", { count: "exact", head: true }).eq("user_id", user!.id),
    // ⚠️ LA PROFONDEUR RÉELLE DE L'HISTORIQUE. « Record personnel » sous-entend « de
    // toujours » : sans cette date, la carte affirme un record sur une base dont
    // personne ne connaît le début. Celle d'un coureur commençait le 03/07/2025, et son
    // semi de 2024 n'y était pas : la carte affichait un record plus lent que le vrai.
    supabase.from("workouts").select("date")
      .eq("user_id", user!.id).order("date", { ascending: true }).limit(1).maybeSingle(),
    // Records DÉCLARÉS par l'athlète — ce qu'il a couru avant l'historique de sa montre
    // (lib/dashboard/records, `RecordDeclare`). Quatre lignes au plus.
    supabase.from("notifications").select("data").eq("user_id", user!.id).eq("type", "record_declare").limit(8),
    // Les paires du Garage, pour « quelles chaussures as-tu portées ? » dans le ressenti.
    supabase.from("shoes").select("id, brand, model, current_km, max_km").eq("user_id", user!.id).eq("is_active", true).limit(12),
    // La décision du coach pour la semaine (la même que lit le calendrier) : la phrase du
    // jour ne doit jamais promettre une séance que le plan ne contient pas.
    supabase.from("notifications").select("data").eq("user_id", user!.id).eq("type", "auto_coach_state").maybeSingle(),
    // Les analyses de séance MÉMORISÉES (`/api/ai/analyse-seance`) : la carte « Analyse IA »
    // les lit, elle n'en déclenche aucune — chaque analyse est un appel payant au modèle.
    supabase.from("notifications").select("body,data").eq("user_id", user!.id).eq("type", "seance_analyse").order("created_at", { ascending: false }).limit(20),
    // La FC max COMMUNE trie les efforts de la VMA (12/11/2026), comme partout.
    fcMaxDeLAthlete(supabase, user!.id),
    // Les séances de LA VMA : la lecture unique du coach et des écrans (120 jours, 13/11/2026).
    lireSeancesVma(supabase, user!.id),
    // La courbe du chrono prédit (Premium, lib/coach/courbeObjectif) : écrite par le coach, lue ici.
    supabase.from("notifications").select("data").eq("user_id", user!.id).eq("type", TYPE_COURBE_OBJECTIF).maybeSingle(),
    // Les dates des dernières nuits : la montre a-t-elle cessé d'envoyer le sommeil ? (lib/health/mesureArretee)
    supabase.from("sleep_data").select("date").eq("user_id", user!.id).not("total_sleep_min", "is", null).order("date", { ascending: false }).limit(14),
    // Sa réponse à « C'était ta sortie longue ? » (lib/coach/longueAvancee).
    supabase.from("notifications").select("data").eq("user_id", user!.id).eq("type", TYPE_LONGUE_AVANCEE).order("created_at", { ascending: false }).limit(1),
  ]);
  // Illisible : pas de carte (jamais une courbe vide présentée comme « rien noté »).
  if (courbeRes.error) console.error("[accueil] courbe de l'objectif illisible :", courbeRes.error.message);
  if (nuitsRes.error) console.error("[accueil] dates des nuits illisibles :", nuitsRes.error.message);
  if (garageRes.error) console.error("[accueil] garage illisible :", garageRes.error.message);
  if (declaresRes.error) console.error("[accueil] records déclarés illisibles :", declaresRes.error.message);
  const recordsDeclares = ((declaresRes.data ?? []) as { data: unknown }[])
    .map((r) => validerRecordDeclare(r.data, "9999-12-31"))
    .filter((r): r is RecordDeclare => r != null);
  // VFC : UNE seule mesure par athlète (rMSSD, ou la SDNN d'une Apple Watch en réglages
  // par défaut) et l'état face à SA base — jamais `hrv_ms` brut (lib/health/vfc).
  const vfc = serieVfc((hrvRes.data ?? []) as HRVData[]);

  // L'état d'abonnement se déduit du profil déjà chargé : `created_at` donne l'essai,
  // `subscription_tier` la formule. Aucune requête de plus.
  const acces = accesDe(profileRes.data as { created_at?: string | null; subscription_tier?: string | null } | null);

  // La série est calculée À LA LECTURE, jamais stockée : une séance qui arrive avec
  // deux jours de retard répare la journée au lieu de la perdre. Voir lib/streak.
  const streak = computeStreak({
    workouts: (streakWkRes.data ?? []) as StreakWorkout[],
    prescriptions: oneSessionPerSlot(
      (streakPlanRes.data ?? []) as { data: StreakPrescription }[],
      (r) => slotKey(r.data as { date?: unknown; moment?: unknown }),
    ).map((r) => r.data),
    feedbacks: ((feedbackRes.data ?? []) as { data: { date?: unknown; pain?: unknown } }[]).map((r) => r.data),
    // Le lendemain d'une course courue est protégé : l'objectif et la course qu'il a remplacée.
    courses: coursesDeLObjectif((objRes.data?.data ?? null) as Parameters<typeof coursesDeLObjectif>[0]),
    today: streakToday,
  });

  // ⚠️ UNE COURSE PASSÉE N'EST PLUS L'OBJECTIF. Cinq jours après un marathon, la
  // carte proposait « Modifier mon objectif » prérempli avec la course, son chrono et sa date, et
  // la carte de forme jugeait encore la vitesse contre ce chrono. La course passée reste
  // nommée — « c'est derrière toi » — mais le formulaire s'ouvre vide, sur la suivante.
  // Jour de l'ATHLÈTE (cookie de fuseau), le même que celui de la série.
  const objectifEnregistre = (objRes.data?.data ?? null) as Objective | null;
  const objective = objectifEnCours(objectifEnregistre, streakToday);
  // ⚠️ LA PHRASE DU JOUR SUIT LE PLAN (lib/dashboard/discipline › phraseDuJour). Une
  // récupération n'est rappelée que tant que sa date de reprise est à venir : l'état du
  // coach peut dater, si aucune séance n'a été synchronisée depuis.
  const etatCoach = (etatCoachRes.data?.data ?? null) as { qBudget?: unknown; recuperation?: { course?: unknown; reprise?: unknown } | null; marcheCourse?: { etape?: unknown } | null } | null;
  // Programme marche-course en cours (lib/coach/marcheCourse) : pas de test VMA à réclamer,
  // le coach n'en prescrit pas tant que l'athlète ne court pas 30 minutes d'affilée.
  const enMarcheCourse = typeof etatCoach?.marcheCourse?.etape === "number";
  const recupCoach = etatCoach?.recuperation;
  // Le plan du matin (Premium) : ce que la nuit a changé à la journée, aujourd'hui seulement.
  const nuitRecalee = recalageDuJour(etatCoach, streakToday);
  // Premium et essai seulement : hors formule, le coach ne note plus de point, et une courbe figée
  // passerait pour une prédiction à jour (relecture du 21/12/2026).
  const courbeObjectif = courbeRes.error || !peut(acces.etat, "plan_ia") ? null : courbePourObjectif(courbeRes.data?.data, objective);
  const planCoach = etatCoach ? {
    qBudget: typeof etatCoach.qBudget === "number" ? etatCoach.qBudget : null,
    recuperation: recupCoach && typeof recupCoach.course === "string" && typeof recupCoach.reprise === "string" && recupCoach.reprise > streakToday
      ? { course: recupCoach.course, reprise: recupCoach.reprise } : null,
  } : null;
  const derniereCourse = objectifEnregistre && !objective
    ? { race: objectifEnregistre.race, raceDate: objectifEnregistre.raceDate }
    : null;

  // VMA actuelle (test sinon estimée) + risque de charge (déload proactif).
  const wks = (workoutsRes.data ?? []) as { date: string; type?: string | null; distance_km?: number | null; duration_seconds?: number | null; avg_hr?: number | null; max_hr?: number | null; tss?: number | null }[];
  // VMA et sa source : le module partagé avec la page détaillée (lib/dashboard/vmaAffichee),
  // lui-même branché sur `effectiveVma` — une seule chaîne de VMA dans toute l'application.
  const { vma: currentVma, source: sourceVma, testPerime: testVmaPerime } = vmaAffichee({
    seances: (seancesVmaRes.data ?? []) as Parameters<typeof vmaAffichee>[0]["seances"],
    baseline: baseRes.data as { vma_kmh?: number | null; tested_at?: string | null } | null,
    profil: profileRes.data as Parameters<typeof vmaAffichee>[0]["profil"],
    fcMax: fcMaxVma, blessureAu: seancesVmaRes.blessureAu, blessureNonGuerieAu: seancesVmaRes.blessureNonGuerieAu,
  });
  // Sur l'historique de charge des 1 000 dernières séances (pas les 40 dernières séances) et au jour de
  // l'athlète (pas celui de Paris) : la même série que la carte Charge & affûtage.
  const risk = loadRisk((chargeRes.data ?? []) as { date: string; type?: string | null; duration_seconds?: number | null; tss?: number | null }[], streakToday);

  // Prochaine séance prescrite par le coach (aujourd'hui ou à venir) → prioritaire sur l'IA/l'algo.
  type CoachText = { title?: string; subtitle?: string; tags?: string[]; why?: string };
  type CoachRow = { title: string; body: string; data: { date?: string; subtitle?: string; tags?: string[]; why?: string; i18n?: Record<string, CoachText>; ia?: boolean } };
  const cn = oneSessionPerSlot((coachRes.data ?? []) as CoachRow[], (r) => slotKey(r.data))
    .filter((r) => (r.data?.date ?? "") >= today)
    .sort((a, b) => (a.data?.date ?? "").localeCompare(b.data?.date ?? ""))[0];
  const coachSession = cn
    // Le français reste ici ; `i18n` voyage à côté et c'est le composant client qui
    // choisit la langue (le sélecteur est instantané, il ne recharge pas la page).
    // `date` : la carte verte dit « Séance du jour » seulement si c'est bien celle du jour.
    // `ia` : séance proposée par IA et publiée par l'éditeur, la carte le dit (règlement IA, art. 50).
    ? { title: cn.title, subtitle: cn.data.subtitle || cn.body || "", tags: cn.data.tags ?? [], why: cn.data.why ?? "", i18n: cn.data.i18n, date: cn.data.date ?? null, ia: cn.data.ia === true }
    : null;

  // « C'était ta sortie longue ? » (lib/coach/longueAvancee). Une des trois lectures en panne : aucune question, plutôt
  // qu'une question à laquelle il a déjà répondu.
  if (longueRes.error) console.error("[accueil] réponse sur la sortie longue illisible :", longueRes.error.message);
  const longueAvancee = longueRes.error || workoutsRes.error || streakPlanRes.error ? null : etatLongueAvancee({
    today: streakToday, kmLe: kmParJour((workoutsRes.data ?? []) as Parameters<typeof kmParJour>[0], isRun), couruLe: couruParJour((workoutsRes.data ?? []) as Parameters<typeof couruParJour>[0], isRun),
    prescriptions: seancesDuPlan(streakPlanRes.data),
    reponse: lireLongueAvancee(((longueRes.data ?? []) as { data?: unknown }[])[0]?.data),
  });

  // Ressenti demandé pour CHAQUE séance récente (≤ 4 j) qui n'en a pas — désignée par son
  // identifiant, jamais par sa seule date (lib/dashboard/ressenti).
  const fourDaysAgo = new Date(Date.now() - 4 * 86400000).toISOString().split("T")[0];
  // ⚠️ RESSENTIS ILLISIBLES = AUCUNE QUESTION (relecture du 20/12/2026) : `?? []` les aurait lus comme « jamais
  // donnés », et le questionnaire aurait redemandé chaque séance déjà notée. La panne est signalée plus bas.
  const seancesRessenti = feedbackRes.error ? [] : seancesSansRessenti(
    (workoutsRes.data ?? []) as Record<string, unknown>[],
    ((feedbackRes.data ?? []) as { data: { date?: string; workout_id?: string } | null }[]).map((r) => r.data),
    fourDaysAgo,
  );
  // ⚠️ TOUJOURS UN OBJET, même sans séance à noter (20/12/2026) : le questionnaire rafraîchit la page après
  // chaque réponse. Rendre `null` ici démontait le composant à ce rafraîchissement, et la carte « merci »
  // disparaissait aussitôt. Sans séance ni réponse, le composant ne rend rien.
  const ressenti = {
    seances: seancesRessenti,
    chaussures: ((garageRes.data ?? []) as { id: string; brand: string; model: string; current_km: number | null; max_km: number | null }[])
      .map((c) => ({ id: c.id, nom: `${c.brand} ${c.model}`.trim(), km: Number(c.current_km) || 0, maxKm: Number(c.max_km) || 0 })),
  };

  /**
   * ⚠️ UNE LECTURE EN PANNE NE DOIT PAS SE LIRE COMME « TU N'AS RIEN COURU ».
   *
   * Aucune des quinze lectures de cette page ne regardait son erreur. Si `workouts`
   * ne répond pas, `?? []` prend le relais et l'athlète voit zéro kilomètre, zéro
   * séance, aucune VMA — l'écran d'un compte vide, alors que ses données sont
   * intactes. C'est le pire message possible : il donne à croire qu'on les a perdues.
   *
   * ⚠️ ET `PGRST116` N'EST PAS UNE PANNE. Mesuré : `.single()` sur zéro ligne REND une
   * erreur portant ce code — c'est le cas normal d'un athlète qui n'a pas encore de
   * plan, de ligue ou de nuit enregistrée. Le confondre avec une panne afficherait un
   * avertissement permanent à tout nouvel inscrit, et on n'y croirait plus le jour où
   * il compte.
   */
  // Des identifiants STABLES, pas des libellés : cette page est rendue côté serveur et
  // n'a pas de dictionnaire. C'est le composant client, qui connaît la langue, qui les
  // traduit. La distinction panne / absence vit dans `lib/dashboard/lectures`, où elle
  // est éprouvable — c'est là que le projet range ses calculs affichés.
  // 12/11/2026 : les lectures de LA VMA (ses séances des 120 derniers jours, le test de référence) en font partie, et la
  // panne part dans error_logs (signalerLectures), plus seulement dans les journaux du serveur.
  const donneesIncompletes = await signalerLectures("dashboard", user!.id, [
    ["profil", profileRes], ["seances", workoutsRes],
    ["charge", chargeRes], ["records", prRes],
    ["vma", seancesVmaRes], ["repere", baseRes],
    // Les ressentis déjà donnés : en panne, le questionnaire se tait (voir `seancesRessenti`).
    ["seances", feedbackRes],
  ]);

  // VMA MESURÉE ? = une ligne performance_baselines avec vma_kmh > 0 (même signal que le
  // verrou du coach et effectiveVma). Tant qu'elle manque, le coach ne prescrit que le test
  // VMA : le bandeau donne le moyen de saisir le résultat et de débloquer le plan complet.
  // Le FONDATEUR (admin) en est exempté — même règle que le verrou du coach (autoCoach.ts).
  const estFondateur = estAdmin((profileRes.data as { email?: string } | null)?.email);
  const vmaMesuree = (Number((baseRes.data as { vma_kmh?: number } | null)?.vma_kmh) || 0) > 0;
  // ⚠️ PAS DE BANDEAU « FAIS TON TEST VMA » (6 min à fond) TANT QUE L'AVIS D'UN MÉDECIN EST ATTENDU
  // (questionnaire d'aptitude, relecture du 10/11/2026) — ni sur une lecture en panne : dans le
  // doute, on ne pousse pas un effort maximal. Le coach, lui, ne prescrit pas le test non plus.
  const { data: lignesApt, error: eApt } = await supabase.from("notifications").select("data")
    .eq("user_id", user!.id).eq("type", TYPE_APTITUDE).order("created_at", { ascending: false }).limit(1);
  if (eApt) console.error("[tableau de bord] questionnaire d'aptitude illisible :", eApt.message);
  // LA règle partagée (`testVmaAEviterDe`) : elle protège aussi quand l'état du coach est illisible,
  // ce que la copie d'ici ignorait (un coureur en marche-course aurait vu « 6 min À FOND »).
  // Le profil (déjà lu, `select("*")`) porte les antécédents qui interdisent l'effort maximal (19/11/2026).
  // Une douleur ACTIVE l'écarte aussi (16/12/2026), lue avec les règles du coach ; en panne, pas d'invitation.
  const douleurRes = await lireDouleurActive(supabase, user!.id).catch((e: unknown) => ({ active: true, error: e }));
  if (douleurRes.error) await signalerLectures("dashboard", user!.id, [["donnees", { error: douleurRes.error as never }]]);
  // Les consignes du kiné (« sans intensité », durée maximale) aussi (23/12/2026), au jour du coureur.
  const consignesRes = await lireConsignesKine(supabase, user!.id);
  if (consignesRes.error) await signalerLectures("dashboard", user!.id, [["consignes-kine", consignesRes as { error: never }]]);
  const sansTestVma = testVmaAEviterDe({ data: lignesApt, error: eApt }, etatCoachRes, profileRes, douleurRes, consignesRes, { jour: streakToday });
  // Ce que la tuile VMA dit de la remesure suit la même décision (lib/coach/remesureVma, 16/12/2026).
  // « Sauf si tu fais mieux » ne se dit pas à qui un cadre de santé écarte l'effort dur : la règle des fiches (23/12/2026).
  // Profil illisible : les antécédents aussi, donc la même prudence que les fiches.
  const effortDurExclu = !!profileRes.error || effortDurExcluPour({ data: lignesApt, error: eApt }, etatCoachRes, douleurRes, consignesRes, streakToday, profileRes);
  const remesureVma = remesureSelonCadre(modeRemesureDe({ data: lignesApt, error: eApt }, etatCoachRes, profileRes, douleurRes, consignesRes, { jour: streakToday }), effortDurExclu);
  // ⚠️ « PAS DE COURSE » N'EST PAS « PAS DE TEST » : la carte « Avis médical attendu » ne vaut que pour
  // l'avis d'un médecin (ou un questionnaire illisible). Un coureur en marche-course court, en alternance.
  const avisMedicalAttendu = avisMedicalEnAttenteDe({ data: lignesApt, error: eApt }, profileRes);

  /**
   * INVITER À DONNER SON AVIS — et seulement quand c'est mérité.
   *
   * ⚠️ PORTE INVERSÉE : `/api/avis` n'accepte que les comptes, et `/avis` n'était lié que
   * depuis les pages PUBLIQUES. Les seules personnes autorisées à écrire ne voyaient
   * jamais le lien — ce qui explique à lui seul les zéro avis en base.
   *
   * Deux conditions, lues ici plutôt que devinées côté client :
   *  · l'athlète n'a pas DÉJÀ écrit un avis (un compte = un avis) ;
   *  · il a réellement utilisé le produit. Réclamer un avis à un inscrit du jour ne
   *    produit rien d'utile, et la directive (UE) 2019/2161 n'admet que des avis
   *    d'utilisateurs réels — un avis sollicité trop tôt n'en est pas un.
   */
  const SEANCES_AVANT_INVITE = 5;
  // …et au BON MOMENT (09/11/2026) : juste après une séance du plan faite aujourd'hui ou
  // hier. C'est là que les grandes applications demandent, jamais à froid.
  const inviterAvis = (avisRes.data?.length ?? 0) === 0 && (nbSeancesRes.count ?? 0) >= SEANCES_AVANT_INVITE
    && momentFavorable(streak.days, decaleJour(streakToday, -1));

  // Le bilan du matin n'a PAS de carte sur le tableau de bord : Cyprien l'a retirée le 10/11/2026
  // (« vraiment nul » en tête de page). Il se remplit dans Santé › Récupération.

  const etatIA = etatAccordIA(user.app_metadata);

  return (
    <>
    {/* ⚠️ LA DEMANDE D'AVIS NE PASSE PLUS AVANT LA SÉANCE DU JOUR. Posée en tête, elle
        occupait 92 px au-dessus de « Bonjour » et repoussait d'autant la carte verte —
        la seule chose sur laquelle on agit en ouvrant l'application (Cyprien, 23/09/2026 :
        « quand j'ouvre l'application on voit toute la page verte »). On demande un avis
        APRÈS avoir rendu service, pas avant. */}
    <TestVmaBanner measured={vmaMesuree || estFondateur || enMarcheCourse || sansTestVma} attend={testAttendLeReposDe(etatCoachRes, streakToday)} />
    <BentoDashboard
      etatIA={etatIA}
      donneesIncompletes={donneesIncompletes}
      profile={stripProfileSecrets(profileRes.data)}
      hrv={vfc.lignes}
      metriqueVfc={vfc.metrique}
      workouts={workoutsRes.data ?? []}
      seancesChronos={seancesVmaRes.error ? null : (seancesVmaRes.data ?? []) as { date: string; sport?: string | null; distance_km?: number | null; duration_seconds?: number | null }[]}
      plan={planRes.data}
      prWorkouts={prRes.data ?? []}
      premiereSeance={(premiereRes.data as { date?: string } | null)?.date ?? null}
      recordsDeclares={recordsDeclares}
      volumeHistory={volumePourLaCarte((chargeRes.data ?? []) as SeanceKm[], streakToday)}
      volumeDemontreKm={volumeDemontre((chargeRes.data ?? []) as SeanceKm[], streakToday)}
      chargeHistory={chargePourLaCarte(chargeRes.data ?? [], streakToday).map(({ date, tss, type, duration_seconds }) => ({ date, tss, type, duration_seconds }))}
      sleep={sleepRes.data ?? null}
      coachSession={coachSession}
      longueAvancee={longueAvancee}
      ressenti={ressenti}
      objective={objective}
      derniereCourse={derniereCourse}
      planCoach={planCoach}
      nuitRecalee={nuitRecalee}
      courbeObjectif={courbeObjectif}
      cibleVolumeKm={typeof (etatCoach as { targetKm?: unknown } | null)?.targetKm === "number" ? (etatCoach as { targetKm: number }).targetKm : null}
      semaineCoupee={(etatCoach as { semaineCoupee?: unknown } | null)?.semaineCoupee === true}
      analyses={(analysesRes.data ?? []) as AnalyseMemorisee[]}
      mesureArretee={hrvRes.error || nuitsRes.error ? null : mesuresArretees(
        ((hrvRes.data ?? []) as { date?: string }[]).map((h) => h.date), ((nuitsRes.data ?? []) as { date?: string }[]).map((n) => n.date), streakToday)}
      montreReliee={!!(profileRes.data as { intervals_api_key?: string | null } | null)?.intervals_api_key && !cleApiCoupee((profileRes.data as { intervals_api_key?: string | null } | null)?.intervals_api_key, jourCoupure())}
      currentVma={currentVma}
      sourceVma={sourceVma}
      testVmaPerime={testVmaPerime ? { date: testVmaPerime.date, raison: testVmaPerime.raison } : null}
      remesureVma={remesureVma}
      effortDurExclu={effortDurExclu}
      loadRisk={risk}
      streak={streak}
      acces={acces}
      jourAujourdhui={streakToday}
      sansCourse={avisMedicalAttendu}
      santeIllisible={santeIllisibleDe({ data: lignesApt, error: eApt }, profileRes)}
    />
    {/* L'accord « textes rédigés par IA », demandé UNE fois à qui n'a jamais répondu (06/12/2026) :
        sous la séance du jour, jamais avant. Sans réponse, aucun texte n'est rédigé par IA. Pas à un compte
        dont la formule n'a pas de texte IA : la question ne lui servirait à rien. */}
    {etatIA === "inconnu" && !textesIAEnPause() && peut(acces.etat, "ia") && <div className="mt-5"><AccordIA etat={etatIA} variante="question" /></div>}
    <InviteAvis afficher={inviterAvis} />
    </>
  );
}
