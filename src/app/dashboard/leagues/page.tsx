export const dynamic = "force-dynamic";
import { cookies } from "next/headers";
import { fuseauOuDefaut } from "@/lib/time/fuseau";
import { isRun } from "@/lib/intervals/sport";
import { aConsenti } from "@/lib/auth/consentement";
import { createClient } from "@/lib/supabase/server";
import { lireReglages } from "@/lib/social/confidentialite";
import { bloquesPour } from "@/lib/social/blocages";
import { athletesMasques, membreAnonyme, nomDansLigue } from "@/lib/social/visibilite";
import { amisMutuels, type Lien } from "@/lib/social/amis";
import { createAdminClient } from "@/lib/supabase/admin";
import { LeaguesHub } from "@/components/gamification/LeaguesHub";
import { journaliserEchecUneFois, causeStable } from "@/lib/journal/echecServeur";
import { lireActions, pointsDesActions, BAREME, PLAFOND_ACTIONS } from "@/lib/leagues/actions";
import { palierDesSeances, weekBounds, detailDeLaSemaine, cibleDeLaSemaine, scoreTotal, scoresEnDirect, classer, SEMAINES_PALIER, SEUILS_PALIER, PALIERS } from "@/lib/leagues/engine";
import { oneSessionPerSlot, slotKey } from "@/lib/coach/sessions";
import { computeStreak, coursesDeLObjectif, jourLocal, decaleJour, type StreakWorkout, type StreakPrescription } from "@/lib/streak/compute";
import { lecturesEnEchec } from "@/lib/dashboard/lectures";
import { estCompteDemo } from "@/lib/brand/compteDemo";
import { metadataTitre } from "@/lib/i18n/titresPages";

export const generateMetadata = metadataTitre("ligues");

export default async function LeaguesPage() {
  const supabase = await createClient();
  // ⚠️ UNE SEULE LECTURE DU JOUR POUR TOUTE LA PAGE, et dans le fuseau de l'athlète.
  // Rendue aux États-Unis, cette page datait la veille entre minuit et 6 h heure de
  // Paris. Et deux lectures séparées pourraient tomber de part et d'autre de minuit :
  // la fenêtre des 120 jours et le classement du jour ne diraient alors pas pareil.
  const fuseauAthlete = fuseauOuDefaut(decodeURIComponent((await cookies()).get("pacevo_tz")?.value ?? ""));
  const aujourdhuiAthlete = jourLocal(new Date(), fuseauAthlete);
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return null;
  // La redirection du layout n'empêche pas cette page de se calculer : sans accord santé, rien n'est lu.
  if (!aConsenti(user.app_metadata)) return null;

  // L'année, le mois et la semaine se lisent sur le jour DU COUREUR, pas sur l'horloge du
  // serveur (UTC) : le 1er janvier à 0 h 30 à Paris, la page montrait encore l'année passée.
  const yearStart = `${aujourdhuiAthlete.slice(0, 4)}-01-01`;
  // La semaine aussi (relecture du 07/12/2026) : `weekBounds()` sans argument prenait le lundi
  // UTC, et le lundi entre 0 h et 1 h à Paris la carte « Ta semaine » montrait encore la semaine
  // finie pendant que les défis repartaient de zéro. Les dates des séances sont des jours locaux.
  const maintenantAthlete = new Date(`${aujourdhuiAthlete}T12:00:00Z`);
  const { weekStart } = weekBounds(maintenantAthlete);
  const admin = createAdminClient();

  /** Les séances de l'année, page par page : PostgREST tronque une réponse à 1000 lignes
   *  SANS erreur, et un coureur à trois activités par jour y arrive en septembre. */
  async function seancesDeLAnnee() {
    const lignes: Record<string, unknown>[] = [];
    for (let page = 0; ; page++) {
      const r = await supabase.from("workouts")
        .select("id, date, distance_km, duration_seconds, elevation_gain_m, type, sport, avg_pace_min_km, tss, training_effect")
        .eq("user_id", user!.id).gte("date", yearStart)
        .order("date", { ascending: false }).order("id", { ascending: true })
        .range(page * 1000, page * 1000 + 999);
      if (r.error) return { data: null, error: r.error };
      lignes.push(...(r.data ?? []));
      if ((r.data ?? []).length < 1000) return { data: lignes, error: null };
    }
  }

  const [
    profileRes,
    adhesionRes,
    workoutsRes,
    streakPlanRes,
    { data: streakFeedback },
    { data: objectifSerie },
  ] = await Promise.all([
    supabase.from("profiles").select("full_name, avatar_url, discipline_score, league").eq("id", user.id).single(),

    // ⚠️ LE CLASSEMENT ÉTAIT INVISIBLE POUR TOUT LE MONDE (audit du 07/12/2026) : `leagues` et
    // `league_members` n'ont, en base, qu'une politique RESTRICTIVE (exigence MFA) et aucune
    // politique qui autorise la lecture : le client du coureur recevait `[]`, sans erreur.
    // Lu ici par le serveur, et borné à SA ligne de la semaine en cours (jamais une semaine
    // passée affichée comme l'actuelle).
    admin.from("league_members")
      .select("score, rank, league_id, leagues!inner(id, tier, week_start, week_end)")
      .eq("user_id", user.id).eq("leagues.week_start", weekStart)
      .limit(6),

    seancesDeLAnnee(),

    // Prescriptions et ressentis : LA SÉRIE se juge sur le plan, pas sur la course brute.
    // Triées par created_at décroissant — `oneSessionPerSlot` garde la première vue de
    // chaque créneau, donc la décision la plus récente.
    supabase.from("notifications").select("created_at, data")
      .eq("user_id", user.id).eq("type", "coach_session")
      .gte("data->>date", decaleJour(aujourdhuiAthlete, -119))
      .order("created_at", { ascending: false }).limit(600),
    supabase.from("notifications").select("data")
      .eq("user_id", user.id).eq("type", "session_feedback")
      .order("created_at", { ascending: false }).limit(200),
    // L'objectif et la course qu'il a remplacée : le lendemain d'une course courue, la série
    // est protégée, ici comme sur le tableau de bord.
    supabase.from("notifications").select("data").eq("user_id", user.id).eq("type", "race_objective").order("created_at", { ascending: false }).limit(1).maybeSingle(),
  ]);

  /**
   * ⚠️ DES ZÉROS NE SONT PAS UN CLASSEMENT.
   *
   * Cette page bâtit les statistiques de l'athlète — kilomètres, séances, dénivelé,
   * records — à partir de `workouts`. Sans contrôle, un échec de lecture rendait `[]`
   * et l'écran affichait « 0 km · 0 séance » à quelqu'un qui court depuis des mois.
   * Sur une page de progression, c'est le message le plus décourageant possible, et il
   * est faux.
   */
  const profile = profileRes.data;
  const workouts = workoutsRes.data;
  const streakPlan = streakPlanRes.data;
  // Plan illisible : la série n'est pas « 0 j », elle est inconnue.
  const serieEnPanne = Boolean(streakPlanRes.error || workoutsRes.error);
  if (streakPlanRes.error) await journaliserEchecUneFois(null, { source: "ligues", message: `serie: ${causeStable(streakPlanRes.error)}`, userId: user.id, url: "/dashboard/leagues" });
  if (adhesionRes.error) await journaliserEchecUneFois(null, { source: "ligues", message: `classement: ${causeStable(adhesionRes.error)}`, userId: user.id, url: "/dashboard/leagues" });
  const adhesions = adhesionRes.data;
  const statsEnPanne = lecturesEnEchec([["profil", profileRes], ["seances", workoutsRes]]).length > 0;
  if (statsEnPanne) console.error("[ligues] statistiques illisibles");

  // ── Le palier, lu sur les séances comme le moteur (`runLeagueUpdate`) le calcule : la carte
  //    ne dépend pas du passage de la tâche planifiée, et dit au coureur où il en est.
  //    Lecture en échec : pas de palier inventé, la carte retombe sur la ligue enregistrée.
  //    La lecture couvre aussi la semaine EN COURS : elle n'entre pas dans le palier, mais son
  //    score se montre tout de suite (la carte disait « — » à qui avait couru le matin même).
  const palierRes = await supabase.from("workouts").select("date, sport, distance_km, elevation_gain_m")
    .eq("user_id", user.id).gte("date", decaleJour(weekStart, -7 * SEMAINES_PALIER));
  const coursesPalier = (palierRes.data ?? []).filter((w) => isRun(w.sport));
  // Les points d'actions (plan suivi, ressentis, parcours, Club, avis), lus par la MÊME fonction
  // que le calcul de nuit, bornés au coureur. Lecture en échec : pas de palier plutôt qu'un
  // palier faux (sans ses points, il serait sous-estimé).
  const { actions: actionsLues, erreur: eActions } = await lireActions(admin, [user.id], decaleJour(weekStart, -7 * SEMAINES_PALIER), aujourdhuiAthlete, fuseauAthlete);
  if (eActions) await journaliserEchecUneFois(null, { source: "ligues", message: `actions: ${eActions.split(":")[0]}`, userId: user.id, url: "/dashboard/leagues" });
  const mesActions = actionsLues.get(user.id) ?? [];
  const palierLu = palierRes.error || eActions ? null : palierDesSeances(coursesPalier, maintenantAthlete, mesActions);
  if (palierRes.error) await journaliserEchecUneFois(null, { source: "ligues", message: `palier: ${causeStable(palierRes.error)}`, userId: user.id, url: "/dashboard/leagues" });
  const suivant = palierLu ? PALIERS[PALIERS.indexOf(palierLu.palier) + 1] ?? null : null;
  const palier = palierLu ? {
    ...palierLu,
    seuilSuivant: suivant ? SEUILS_PALIER[suivant] : null,
    seuilActuel: SEUILS_PALIER[palierLu.palier],
    semaine: detailDeLaSemaine(coursesPalier, weekStart),
    actions: pointsDesActions(mesActions, weekStart),
    cible: cibleDeLaSemaine(palierLu.semaines, palierLu.palier),
  } : null;

  // ⚠️ Un coureur qui change de palier en cours de semaine a eu deux lignes la même semaine
  // (relecture du 07/12/2026) : `limit(1)` en prenait une au hasard, et la carte pouvait
  // dire « Argent » au-dessus du classement Bronze. On prend la ligue de la semaine dont le
  // palier est celui affiché ; à défaut, une autre de CETTE semaine — jamais une semaine passée.
  const listeAdhesions = (adhesions ?? []) as Record<string, unknown>[];
  const ligueDe = (a: Record<string, unknown>) => (a.leagues ?? {}) as { tier?: string; week_start?: string };
  const deLaSemaine = listeAdhesions.filter((a) => ligueDe(a).week_start === weekStart);
  let myMembership = deLaSemaine.find((a) => ligueDe(a).tier === palier?.palier) ?? deLaSemaine[0] ?? null;

  // Les membres de SA ligue, lus par le serveur (voir plus haut : aucune politique de lecture
  // côté coureur). Les noms aussi : `profiles` n'est lisible que pour soi-même, et chaque
  // autre membre s'affichait « Coureur ».
  let leagueMembers: Record<string, unknown>[] = [];
  const compteDemo = estCompteDemo(user.email);
  let totalMembres = 0;
  let classementEnPanne = Boolean(adhesionRes.error);
  // Le classement se recalcule EN DIRECT avec la formule de la carte (voir `scoresEnDirect`) ;
  // faux = scores de la nuit, et l'écran le dit.
  let classementEnDirect = false;
  const leagueId = (myMembership as Record<string, unknown> | null)?.league_id as string | null;
  if (leagueId) {
    const { data, error, count } = await admin
      .from("league_members")
      .select("score, rank, user_id", { count: "exact" })
      .eq("league_id", leagueId)
      .order("score", { ascending: false })
      .limit(200);
    if (error) {
      classementEnPanne = true;
      await journaliserEchecUneFois(null, { source: "ligues", message: `membres: ${causeStable(error)}`, userId: user.id, url: "/dashboard/leagues" });
    }
    totalMembres = count ?? (data ?? []).length;
    let accordsLus = true;
    let lignes = (data ?? []) as { score: number; rank: number | null; user_id: string }[];
    // ⚠️ MÊME CHIFFRE QUE LA CARTE « TA SEMAINE » (constat du 16/12/2026 : 33,7 pts sur la carte,
    // « 3 » dans le classement). Mon score est exactement celui de la carte (mêmes séances, mêmes
    // actions) ; celui des autres, la même formule sur leurs séances de la semaine.
    if (!error && lignes.length) {
      const { accords, scores: direct } = await scoresEnDirect(admin, lignes.map((m) => m.user_id), weekStart, aujourdhuiAthlete, fuseauAthlete);
      // Plus d'accord santé en vigueur : ni score, ni place, ni nom, même si les scores en direct
      // sont en panne. Accord illisible (`null`) : le classement de la nuit, mais
      // tous anonymes (plus bas), puisqu'on ne sait plus qui a encore le sien.
      accordsLus = accords !== null;
      if (accords) {
        const presents = lignes.filter((m) => accords.has(m.user_id));
        totalMembres -= lignes.length - presents.length;
        lignes = presents.length < lignes.length ? classer(presents) : presents;
      }
      if (direct === null) await journaliserEchecUneFois(null, { source: "ligues", message: "classement en direct: lecture en échec, scores de la nuit", userId: user.id, url: "/dashboard/leagues" });
      else {
        const monScore = palierRes.error || eActions ? direct.get(user.id) ?? 0 : scoreTotal(coursesPalier, mesActions, weekStart);
        lignes = classer(lignes.map((m) => ({ ...m, score: m.user_id === user.id ? monScore : direct.get(m.user_id) ?? 0 })));
        classementEnDirect = true;
        const moi = lignes.find((m) => m.user_id === user.id);
        if (moi && myMembership) myMembership = { ...myMembership, score: moi.score, rank: moi.rank };
      }
    }
    const autres = lignes.map((m) => m.user_id).filter((id) => id !== user.id);
    const { data: noms, error: eNoms } = autres.length
      ? await admin.from("profiles").select("id, full_name, avatar_url").in("id", autres)
      : { data: [], error: null };
    // Noms illisibles : chacun reste anonyme, la place et le score restent justes.
    if (eNoms) await journaliserEchecUneFois(null, { source: "ligues", message: `noms: ${causeStable(eNoms)}`, userId: user.id, url: "/dashboard/leagues" });
    const nomDe = new Map(((noms ?? []) as { id: string; full_name: string | null; avatar_url: string | null }[]).map((p) => [p.id, p]));
    leagueMembers = lignes.map((m) => ({ ...m, profiles: m.user_id === user.id ? null : { full_name: nomDe.get(m.user_id)?.full_name ?? null, avatar_url: nomDe.get(m.user_id)?.avatar_url ?? null } }));
    // ⚠️ « PROFIL VISIBLE DANS LES LIGUES » N'ÉTAIT LU NULLE PART (trouvé le 29/11/2026) :
    // l'interrupteur s'enregistrait et ne changeait rien. Un membre qui l'a décoché garde
    // sa place et son score, mais apparaît sans nom ni photo — sauf pour lui-même.
    // Préférences illisibles : tout le monde anonyme plutôt que personne (jamais exposer).
    const ids = leagueMembers.map((m) => String(m.user_id)).filter((id) => id !== user.id);
    const reglages = await lireReglages(admin, ids);
    if (reglages === null) await journaliserEchecUneFois(null, { source: "ligues", message: "reglages: illisibles, membres anonymes", userId: user.id, url: "/dashboard/leagues" });
    // Un blocage, dans un sens ou dans l'autre, cache aussi le nom et la photo : le classement
    // était vide jusqu'au 07/12/2026, il ne doit pas rouvrir ce que le blocage ferme ailleurs.
    // Blocages illisibles : tout le monde anonyme (jamais exposer).
    const bloques = await bloquesPour(admin, user.id);
    // ⚠️ MASQUÉ DE LA COMMUNAUTÉ (relecture du 16/12/2026) : « visible dans la communauté »
    // décoché cachait l'athlète partout (recherche, suggestions, invitation), sauf ici, où seul
    // `leaguePublic` comptait. Masqué = anonyme, même si `leaguePublic` est vrai. Réglages
    // illisibles : `*`, tout le monde anonyme (jamais exposer).
    // L'accord santé des membres est lu plus haut (`scoresEnDirect`) ; illisible : tous anonymes aussi.
    const masques = accordsLus ? await athletesMasques(admin, []) : new Set(["*"]);
    // ⚠️ ET L'IDENTIFIANT AUSSI (relecture du 29/11/2026) : retirer le nom en laissant
    // `user_id` dans la page ne cachait rien, l'identifiant ouvre le profil. Un membre
    // anonyme reçoit un identifiant neutre, propre à cette page.
    // ⚠️ LE PRÉNOM SEUL POUR UN INCONNU (17/12/2026) : sans réglage choisi, un membre
    // apparaissait avec son nom complet à tout le classement. Nom complet pour un ami (suivi
    // réciproque) ou pour qui a choisi « visible » ; liens illisibles : personne n'est ami.
    const { data: liens, error: eLiens } = await admin.from("follows").select("follower_id,following_id,status")
      .or(`follower_id.eq.${user.id},following_id.eq.${user.id}`);
    if (eLiens) await journaliserEchecUneFois(null, { source: "ligues", message: `amis: ${causeStable(eLiens)}, prenoms seuls`, userId: user.id, url: "/dashboard/leagues" });
    const amis = new Set(eLiens ? [] : amisMutuels(user.id, (liens ?? []) as Lien[]));
    const avecNomVu = (m: Record<string, unknown>, id: string) => {
      const fiche = m.profiles as { full_name: string | null; avatar_url: string | null } | null;
      return fiche ? { ...m, profiles: { ...fiche, full_name: nomDansLigue({ id, nom: fiche.full_name, reglages, amis }) } } : m;
    };
    leagueMembers = leagueMembers.map((m, i) => {
      const id = String(m.user_id);
      if (id === user.id) return m;
      const cache = membreAnonyme({ id, reglages, bloques, masques });
      return cache ? { ...m, user_id: `anonyme-${i}`, profiles: { full_name: null, avatar_url: null } } : avecNomVu(m, id);
    });
  }

  // ── Métriques réelles (année en cours) ──
  // Badges et classements de COURSE : une sortie vélo de 60 km décrochait le badge
  // « sortie longue ≥ 20 km » et gonflait le record de distance. Le vélo reste visible
  // ailleurs, mais il ne concourt pas dans une ligue de course à pied.
  const allWorkouts = (workouts ?? []).filter((w) => isRun((w as { sport?: string | null }).sport));
  const num = (v: unknown) => Number(v ?? 0);
  const totalKm = allWorkouts.reduce((s, w) => s + num(w.distance_km), 0);
  const totalElev = allWorkouts.reduce((s, w) => s + num(w.elevation_gain_m), 0);
  const sessions = allWorkouts.length;
  const maxRun = Math.max(0, ...allWorkouts.map((w) => num(w.distance_km)));
  // Le trail est un TYPE de course, pas la randonnée : `allWorkouts` ne contient déjà
  // plus que de la course à pied, le filtre de type suffit.
  const isTrail = (w: { type?: unknown }) => String(w.type ?? "").toLowerCase().includes("trail");
  const trailWorkouts = allWorkouts.filter(isTrail);
  const trailKm = trailWorkouts.reduce((s, w) => s + num(w.distance_km), 0);
  const longRuns = allWorkouts.filter((w) => num(w.distance_km) >= 20).length;
  // ⚠️ L'ALLURE D'UNE VRAIE SORTIE : au moins 3 km et 10 minutes, et recalculée sur la durée et
  // la distance (audit du 07/12/2026). Une ligne droite de 300 m ou un saut du GPS décrochait
  // « Vitesse pure » et devenait le record d'allure de l'année.
  const allureDe = (w: { distance_km?: unknown; duration_seconds?: unknown }) => {
    const km = num(w.distance_km), s = num(w.duration_seconds);
    return km >= 3 && s >= 600 ? s / 60 / km : 0;
  };
  const paces = allWorkouts.map(allureDe).filter((p) => p > 2.5 && p < 12);
  const bestPace = paces.length ? Math.min(...paces) : 0; // min/km — plus bas = plus rapide

  // Jours DIFFÉRENTS courus dans l'année — une somme, pas une chaîne : elle ne pousse
  // personne à enchaîner. Le décompte de jours consécutifs COURUS qui vivait ici a été
  // retiré : il alimentait sept badges et calculait « aujourd'hui » en UTC
  // (`toISOString()`), donc un cran à côté passé minuit à l'est de Greenwich.
  const dates = new Set(allWorkouts.map((w) => String(w.date).slice(0, 10)));
  const distinctDays = dates.size;

  // Volume mensuel
  const byMonth: Record<string, number> = {};
  allWorkouts.forEach((w) => { const m = String(w.date).slice(0, 7); byMonth[m] = (byMonth[m] ?? 0) + num(w.distance_km); });
  const maxMonthKm = Math.max(0, ...Object.values(byMonth));
  const activeMonths = Object.keys(byMonth).length;
  const subMarathon = allWorkouts.some((w) => num(w.distance_km) >= 42 && num(w.duration_seconds) > 0 && num(w.duration_seconds) <= 14400);
  const totalHours = allWorkouts.reduce((s, w) => s + num(w.duration_seconds), 0) / 3600;
  const marathonCount = allWorkouts.filter((w) => num(w.distance_km) >= 42).length;
  const maxElevRun = Math.max(0, ...allWorkouts.map((w) => num(w.elevation_gain_m)));
  // Plus gros volume sur 7 jours glissants
  const kmByDay: Record<string, number> = {};
  allWorkouts.forEach((w) => { const k = String(w.date).slice(0, 10); kmByDay[k] = (kmByDay[k] ?? 0) + num(w.distance_km); });
  // Par jours civils (`decaleJour`), pas par heures : `new Date(jour + "T00:00:00")` dépend du
  // fuseau de la machine, et décalait d'un jour hors d'UTC.
  let bigWeek = 0;
  for (const day of Object.keys(kmByDay)) {
    let s = 0; for (let k = 0; k < 7; k++) s += kmByDay[decaleJour(day, -k)] ?? 0;
    bigWeek = Math.max(bigWeek, s);
  }

  // ── Métriques avancées (nouveaux badges & records personnels) ──
  const dow = (s: unknown) => new Date(String(s).slice(0, 10) + "T12:00:00Z").getUTCDay();
  const weekendRuns = allWorkouts.filter((w) => { const g = dow(w.date); return g === 0 || g === 6; }).length;
  const runsPerDay: Record<string, number> = {};
  allWorkouts.forEach((w) => { const k = String(w.date).slice(0, 10); runsPerDay[k] = (runsPerDay[k] ?? 0) + 1; });
  const doubleDays = Object.values(runsPerDay).filter((n) => n >= 2).length;
  const maxRunSec = Math.max(0, ...allWorkouts.map((w) => num(w.duration_seconds)));
  // Une semaine = du lundi au dimanche (l'ancienne clé coupait le dimanche : une sortie du
  // dimanche comptait pour la semaine suivante, et l'année pouvait atteindre 53 « sur 52 »).
  const lundiDe = (s: unknown) => { const j = String(s).slice(0, 10); const g = new Date(`${j}T12:00:00Z`).getUTCDay(); return decaleJour(j, -((g + 6) % 7)); };
  const weeksActive = new Set(allWorkouts.map((w) => lundiDe(w.date))).size;
  // Le dénominateur : les semaines DÉJÀ entamées cette année, pas un « 52 » fixe.
  const semainesEntamees = new Set(Array.from({ length: 372 }, (_, k) => decaleJour(yearStart, k)).filter((j) => j <= aujourdhuiAthlete && j.startsWith(yearStart.slice(0, 4))).map(lundiDe)).size;
  const monthsOver100 = Object.values(byMonth).filter((k) => k >= 100).length;
  const monthSet = new Set(allWorkouts.map((w) => Number(String(w.date).slice(5, 7))));
  const winterRun = [12, 1, 2].some((m) => monthSet.has(m));
  const allSeasons = [12, 1, 2].some((m) => monthSet.has(m)) && [3, 4, 5].some((m) => monthSet.has(m)) && [6, 7, 8].some((m) => monthSet.has(m)) && [9, 10, 11].some((m) => monthSet.has(m));
  const fastRuns = paces.filter((p) => p <= 5).length;
  // ── SÉRIE — jours consécutifs EN ACCORD AVEC LE PLAN ────────────────────────
  // Le décompte précédent comptait les jours COURUS d'affilée, et deux badges
  // « légendaires » récompensaient 50 puis 100 jours consécutifs de course. Dans une
  // application qui prescrit deux journées sans course par semaine (vérifié sur le
  // compte de production : Repos + Renfo), ces badges n'étaient atteignables qu'en
  // désobéissant au coach sept à quatorze semaines de suite. On mesure désormais la
  // même chose que la carte du tableau de bord : une seule définition de « série »
  // dans toute l'application, et elle récompense la régularité, pas l'entêtement.
  const serie = computeStreak({
    // `workouts` BRUT, pas `allWorkouts` : ce dernier est filtré aux seules courses.
    // L'utiliser ici ferait casser la série par une journée de vélo sur cette page
    // pendant qu'elle la tiendrait sur le tableau de bord — deux réponses différentes
    // à la même question, dans la même application.
    workouts: (workouts ?? []) as unknown as StreakWorkout[],
    prescriptions: oneSessionPerSlot(
      (streakPlan ?? []) as { data: StreakPrescription }[],
      (r) => slotKey(r.data as { date?: unknown; moment?: unknown }),
    ).map((r) => r.data),
    feedbacks: ((streakFeedback ?? []) as { data: { date?: unknown; pain?: unknown } }[]).map((r) => r.data),
    courses: coursesDeLObjectif((objectifSerie?.data ?? null) as Parameters<typeof coursesDeLObjectif>[0]),
    today: aujourdhuiAthlete,
  });
  const longestStreak = serie.best;

  type Rarity = "common" | "rare" | "epic" | "legendary";
  const badge = (id: string, name: string, icon: string, rarity: Rarity, description: string, unlocked: boolean, progress: number, max: number) =>
    // Arrondi VERS LE BAS : 20,6 km sur 21 s'affichait « 21/21 » sur un badge encore verrouillé.
    ({ id, name, icon, rarity, description, unlocked, progress: Math.floor(Math.min(Math.max(progress, 0), max)), max });

  const computedBadges = [
    // Distances (sortie unique)
    badge("first_run", "Premier pas", "👟", "common", "Enregistrer ta première séance", sessions > 0, Math.min(sessions, 1), 1),
    badge("run_5k", "Premier 5 km", "🏃", "common", "Courir 5 km en une séance", maxRun >= 5, maxRun, 5),
    badge("run_10k", "Premier 10 km", "🎽", "common", "Courir 10 km en une séance", maxRun >= 10, maxRun, 10),
    badge("half", "Semi-marathon", "🏅", "rare", "Boucler 21 km en une séance", maxRun >= 21, maxRun, 21),
    badge("marathon", "Marathon", "🎖️", "epic", "Boucler 42 km en une séance", maxRun >= 42, maxRun, 42),
    badge("ultra_50", "Ultra 50K", "💎", "legendary", "Courir 50 km en une seule sortie", maxRun >= 50, maxRun, 50),
    badge("ultra_100", "Centurion", "👑", "legendary", "Courir 100 km en une seule sortie", maxRun >= 100, maxRun, 100),
    // Volume annuel
    badge("km_100", "100 km / an", "💯", "common", "Cumuler 100 km sur l'année", totalKm >= 100, totalKm, 100),
    badge("km_500", "500 km / an", "🚀", "rare", "Cumuler 500 km sur l'année", totalKm >= 500, totalKm, 500),
    badge("km_1000", "1000 km / an", "⭐", "epic", "Cumuler 1000 km sur l'année", totalKm >= 1000, totalKm, 1000),
    badge("km_2000", "2000 km / an", "🌟", "legendary", "Cumuler 2000 km sur l'année", totalKm >= 2000, totalKm, 2000),
    // Volume mensuel
    badge("month_100", "100 km en un mois", "💪", "epic", "Courir 100 km sur un seul mois", maxMonthKm >= 100, maxMonthKm, 100),
    badge("month_200", "Machine de guerre", "🔱", "legendary", "Courir 200 km sur un seul mois", maxMonthKm >= 200, maxMonthKm, 200),
    // ── Régularité / séries — mesurées SUR LE PLAN, jamais sur des jours de course
    //    enchaînés. Un jour de repos prescrit et respecté fait avancer ces badges au
    //    même titre qu'une séance : c'est la seule façon qu'ils soient atteignables
    //    sans désobéir au coach. Le record (`longestStreak`) sert de progression, pour
    //    qu'une série passée reste acquise.
    badge("plan_streak_3", "Sur la lancée", "✨", "common", "Trois jours d'affilée en accord avec ton plan", longestStreak >= 3, longestStreak, 3),
    badge("plan_streak_7", "Une semaine pleine", "🔥", "rare", "Sept jours d'affilée en accord avec ton plan — repos prescrits compris", longestStreak >= 7, longestStreak, 7),
    badge("plan_streak_14", "Deux semaines", "⚡", "epic", "Quatorze jours d'affilée en accord avec ton plan", longestStreak >= 14, longestStreak, 14),
    badge("days_50", "Habitué", "📆", "rare", "Courir 50 jours différents dans l'année", distinctDays >= 50, distinctDays, 50),
    badge("days_100", "Centaine de jours", "🗓️", "epic", "Courir 100 jours différents dans l'année", distinctDays >= 100, distinctDays, 100),
    // Séances
    badge("sessions_25", "Assidu", "🎯", "common", "Compléter 25 séances", sessions >= 25, sessions, 25),
    badge("sessions_100", "Centurion de l'effort", "🏆", "epic", "Compléter 100 séances", sessions >= 100, sessions, 100),
    // Trail / dénivelé
    badge("first_trail", "Baptême du trail", "⛰️", "common", "Compléter ta première sortie trail", trailWorkouts.length > 0, Math.min(trailWorkouts.length, 1), 1),
    badge("trail_100", "Traileur", "🏔️", "rare", "Cumuler 100 km de trail", trailKm >= 100, trailKm, 100),
    badge("vert_1000", "Grimpeur", "🧗", "epic", "1000 m de D+ sur une seule sortie", Math.max(0, ...allWorkouts.map((w) => num(w.elevation_gain_m))) >= 1000, Math.max(0, ...allWorkouts.map((w) => num(w.elevation_gain_m))), 1000),
    badge("everest", "Everesting", "🗻", "legendary", "Cumuler 8848 m de D+ (l'Everest !)", totalElev >= 8848, totalElev, 8848),
    // Vitesse
    badge("speed_5", "Sous les 5'/km", "⚡", "rare", "Tenir une allure < 5:00/km sur une sortie", bestPace > 0 && bestPace <= 5, bestPace > 0 && bestPace <= 5 ? 1 : 0, 1),
    badge("speed_430", "Foudre", "🚀", "epic", "Tenir une allure < 4:30/km sur une sortie", bestPace > 0 && bestPace <= 4.5, bestPace > 0 && bestPace <= 4.5 ? 1 : 0, 1),
    badge("sub4_marathon", "Marathon Sub 4h", "🏅", "epic", "Finir un marathon en moins de 4 heures", subMarathon, subMarathon ? 1 : 0, 1),
    // Endurance / saison
    badge("long_runner", "Roi de la sortie longue", "🦵", "rare", "5 sorties d'au moins 20 km", longRuns >= 5, longRuns, 5),
    badge("seasoned", "Coureur de l'année", "📅", "epic", "Être actif sur 6 mois différents", activeMonths >= 6, activeMonths, 6),
    // Distances intermédiaires
    badge("run_15k", "15 km", "🥈", "common", "Courir 15 km en une séance", maxRun >= 15, maxRun, 15),
    badge("run_30k", "30 km", "🥇", "rare", "Courir 30 km en une séance", maxRun >= 30, maxRun, 30),
    badge("marathon_x3", "Triple marathon", "🏛️", "legendary", "Boucler 3 sorties d'au moins 42 km", marathonCount >= 3, marathonCount, 3),
    // Volume
    badge("km_3000", "3000 km / an", "🌠", "legendary", "Cumuler 3000 km sur l'année", totalKm >= 3000, totalKm, 3000),
    badge("month_150", "150 km en un mois", "🦾", "legendary", "Courir 150 km sur un seul mois", maxMonthKm >= 150, maxMonthKm, 150),
    badge("bigweek_100", "Grosse semaine", "🌪️", "epic", "100 km sur 7 jours glissants", bigWeek >= 100, bigWeek, 100),
    badge("hours_100", "100 heures", "⏱️", "epic", "Cumuler 100 h de course sur l'année", totalHours >= 100, totalHours, 100),
    badge("sessions_50", "50 séances", "📋", "common", "Compléter 50 séances", sessions >= 50, sessions, 50),
    badge("sessions_250", "250 séances", "🏵️", "legendary", "Compléter 250 séances", sessions >= 250, sessions, 250),
    badge("days_200", "200 jours courus", "🗓️", "legendary", "Courir 200 jours différents dans l'année", distinctDays >= 200, distinctDays, 200),
    badge("long_10", "Roi des sorties longues", "🦿", "epic", "10 sorties d'au moins 20 km", longRuns >= 10, longRuns, 10),
    // Trail / dénivelé
    badge("vert_500", "Première grimpe", "🥾", "rare", "500 m de D+ sur une seule sortie", maxElevRun >= 500, maxElevRun, 500),
    badge("trail_500", "Maître du trail", "🌲", "epic", "Cumuler 500 km de trail", trailKm >= 500, trailKm, 500),
    badge("elev_20k", "Deux Everest", "🏔️", "legendary", "Cumuler 20 000 m de D+", totalElev >= 20000, totalElev, 20000),
    // Vitesse
    badge("speed_4", "Vitesse pure", "💨", "legendary", "Tenir une allure < 4:00/km sur une sortie", bestPace > 0 && bestPace <= 4, bestPace > 0 && bestPace <= 4 ? 1 : 0, 1),

    // ════════ NOUVEAUX BADGES ════════
    // Distances (sortie unique)
    badge("run_25k", "25 km", "📏", "rare", "Courir 25 km en une séance", maxRun >= 25, maxRun, 25),
    badge("run_60k", "60 km", "🥵", "legendary", "Courir 60 km en une seule sortie", maxRun >= 60, maxRun, 60),
    badge("run_80k", "80 km", "🫀", "legendary", "Courir 80 km en une seule sortie", maxRun >= 80, maxRun, 80),
    badge("miles_100", "100 miles", "🦅", "legendary", "Courir 161 km (100 miles) en une sortie", maxRun >= 161, maxRun, 161),
    // Volume annuel
    badge("km_250", "250 km / an", "🧭", "common", "Cumuler 250 km sur l'année", totalKm >= 250, totalKm, 250),
    badge("km_750", "750 km / an", "🚄", "rare", "Cumuler 750 km sur l'année", totalKm >= 750, totalKm, 750),
    badge("km_1500", "1500 km / an", "✈️", "epic", "Cumuler 1500 km sur l'année", totalKm >= 1500, totalKm, 1500),
    badge("tdf", "Tour de France", "🚲", "legendary", "Cumuler 3500 km sur l'année (un Tour de France !)", totalKm >= 3500, totalKm, 3500),
    // Volume mensuel
    badge("month_50", "50 km en un mois", "📈", "common", "Courir 50 km sur un seul mois", maxMonthKm >= 50, maxMonthKm, 50),
    badge("month_300", "300 km en un mois", "☄️", "legendary", "Courir 300 km sur un seul mois", maxMonthKm >= 300, maxMonthKm, 300),
    badge("months100_6", "Six mois à 100", "📚", "legendary", "6 mois différents à plus de 100 km", monthsOver100 >= 6, monthsOver100, 6),
    // Régularité / séries
    badge("plan_streak_30", "30 jours en accord", "🧊", "epic", "Trente jours d'affilée en accord avec ton plan — jours de repos prescrits compris", longestStreak >= 30, longestStreak, 30),
    badge("plan_streak_90", "90 jours en accord", "💠", "legendary", "Quatre-vingt-dix jours d'affilée en accord avec ton plan", longestStreak >= 90, longestStreak, 90),
    badge("weeks_10", "10 semaines actives", "📊", "rare", "Courir sur 10 semaines différentes", weeksActive >= 10, weeksActive, 10),
    badge("weeks_26", "Demi-saison", "🌗", "epic", "Courir sur 26 semaines différentes", weeksActive >= 26, weeksActive, 26),
    badge("weeks_52", "Toute l'année", "♾️", "legendary", "Courir sur 52 semaines différentes", weeksActive >= 52, weeksActive, 52),
    badge("days_150", "150 jours courus", "🧮", "legendary", "Courir 150 jours différents dans l'année", distinctDays >= 150, distinctDays, 150),
    // Séances
    badge("sessions_500", "500 séances", "🏟️", "legendary", "Compléter 500 séances", sessions >= 500, sessions, 500),
    // Trail / dénivelé
    badge("vert_2000", "Ascension", "🪜", "legendary", "2000 m de D+ sur une seule sortie", maxElevRun >= 2000, maxElevRun, 2000),
    badge("vert_3000", "Mur vertical", "🧗‍♂️", "legendary", "3000 m de D+ sur une seule sortie", maxElevRun >= 3000, maxElevRun, 3000),
    badge("trail_250", "Traileur confirmé", "🌳", "epic", "Cumuler 250 km de trail", trailKm >= 250, trailKm, 250),
    badge("elev_30k", "Toit du monde ×3", "🛰️", "legendary", "Cumuler 30 000 m de D+", totalElev >= 30000, totalElev, 30000),
    // Vitesse
    badge("speed_345", "Sprinteur", "🏎️", "legendary", "Tenir une allure < 3:45/km sur une sortie", bestPace > 0 && bestPace <= 3.75, bestPace > 0 && bestPace <= 3.75 ? 1 : 0, 1),
    badge("fast_10", "Métronome rapide", "🎼", "rare", "10 sorties sous les 5:00/km", fastRuns >= 10, fastRuns, 10),
    // Temps / endurance
    badge("hours_50", "50 heures", "🕐", "rare", "Cumuler 50 h de course sur l'année", totalHours >= 50, totalHours, 50),
    badge("hours_200", "200 heures", "🕰️", "legendary", "Cumuler 200 h de course sur l'année", totalHours >= 200, totalHours, 200),
    badge("long_3h", "Endurance 3 h", "⌛", "epic", "Une sortie d'au moins 3 heures", maxRunSec >= 10800, maxRunSec, 10800),
    badge("long_6h", "Ultra-endurance", "🌒", "legendary", "Une sortie d'au moins 6 heures", maxRunSec >= 21600, maxRunSec, 21600),
    // Comportement / fun
    badge("weekend_10", "Guerrier du week-end", "🛡️", "common", "10 sorties un samedi ou un dimanche", weekendRuns >= 10, weekendRuns, 10),
    badge("double_1", "Double ration", "🍱", "rare", "Faire 2 séances dans la même journée", doubleDays >= 1, doubleDays, 1),
    badge("double_10", "Bi-quotidien", "🔂", "epic", "10 journées avec 2 séances", doubleDays >= 10, doubleDays, 10),
    badge("four_seasons", "Quatre saisons", "🍂", "epic", "Courir au moins une fois à chaque saison", allSeasons, allSeasons ? 1 : 0, 1),
    badge("winter", "Coureur d'hiver", "❄️", "rare", "Courir en décembre, janvier ou février", winterRun, winterRun ? 1 : 0, 1),
    badge("marathon_x5", "Collectionneur de marathons", "🏛️", "legendary", "Boucler 5 sorties d'au moins 42 km", marathonCount >= 5, marathonCount, 5),
  ];

  // Les défis collectifs (`team_challenges`) ont été retirés de cette page le 07/12/2026 : aucune
  // politique ne permettait de les lire ni de s'y inscrire, et rien ne comptait leurs kilomètres.

  // ── Défis à suivi automatique : objectifs réels calculés sur tes données ──
  // ⚠️ « CETTE SEMAINE » = du lundi au dimanche DU COUREUR (audit du 07/12/2026) : les défis
  // comptaient 7 jours glissants tout en affichant les jours restants jusqu'à dimanche, et le
  // « Guerrier du week-end » était acquis le lundi grâce au week-end précédent.
  const lundiCourant = lundiDe(aujourdhuiAthlete);
  const finDeMois = (() => { const [y, m] = aujourdhuiAthlete.split("-").map(Number); return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10); })();
  const joursJusqua = (fin: string) => Math.max(1, Math.round((Date.parse(`${fin}T12:00:00Z`) - Date.parse(`${aujourdhuiAthlete}T12:00:00Z`)) / 86400000) + 1);
  const monthStart = `${aujourdhuiAthlete.slice(0, 7)}-01`;
  const monthWk = allWorkouts.filter((w) => String(w.date).slice(0, 10) >= monthStart);
  const monthKm = monthWk.reduce((s, w) => s + num(w.distance_km), 0);
  const monthElev = monthWk.reduce((s, w) => s + num(w.elevation_gain_m), 0);
  const monthLongest = Math.max(0, ...monthWk.map((w) => num(w.distance_km)));
  const weekWk = allWorkouts.filter((w) => { const j = String(w.date).slice(0, 10); return j >= lundiCourant && j <= aujourdhuiAthlete; });
  const weekKm = weekWk.reduce((s, w) => s + num(w.distance_km), 0);
  const daysToMonthEnd = joursJusqua(finDeMois);
  const daysToSunday = joursJusqua(decaleJour(lundiCourant, 6));
  const maxWeekRun = Math.max(0, ...weekWk.map((w) => num(w.distance_km)));
  const weekElev = weekWk.reduce((s, w) => s + num(w.elevation_gain_m), 0);
  const monthTrailKm = monthWk.filter(isTrail).reduce((s, w) => s + num(w.distance_km), 0);
  const monthDistinctDays = new Set(monthWk.map((w) => String(w.date).slice(0, 10))).size;
  const daysToYearEnd = joursJusqua(`${aujourdhuiAthlete.slice(0, 4)}-12-31`);
  const weekendThisWeek = (weekWk.some((w) => dow(w.date) === 6) ? 1 : 0) + (weekWk.some((w) => dow(w.date) === 0) ? 1 : 0);
  const weekFast = weekWk.map(allureDe).filter((p) => p > 2.5 && p <= 5).length;
  const monthMarathon = monthWk.some((w) => num(w.distance_km) >= 42) ? 1 : 0;

  const autoChallenges = [
    { id: "w_sessions", icon: "🔥", name: "Semaine active", desc: "4 séances cette semaine (lundi → dimanche)", current: weekWk.length, target: 4, unit: "séances", daysLeft: daysToSunday, period: "semaine" },
    { id: "w_km", icon: "🏃", name: "30 km cette semaine", desc: "Cumuler 30 km cette semaine (lundi → dimanche)", current: Math.round(weekKm), target: 30, unit: "km", daysLeft: daysToSunday, period: "semaine" },
    { id: "m_km", icon: "📅", name: "100 km ce mois", desc: "Cumuler 100 km de course sur le mois", current: Math.round(monthKm), target: 100, unit: "km", daysLeft: daysToMonthEnd, period: "mois" },
    { id: "m_sessions", icon: "🎯", name: "Régularité du mois", desc: "12 séances dans le mois", current: monthWk.length, target: 12, unit: "séances", daysLeft: daysToMonthEnd, period: "mois" },
    { id: "m_long", icon: "🦵", name: "Sortie longue", desc: "Une sortie d'au moins 15 km ce mois", current: Math.round(monthLongest), target: 15, unit: "km", daysLeft: daysToMonthEnd, period: "mois" },
    { id: "m_elev", icon: "⛰️", name: "Grimpeur du mois", desc: "2000 m de D+ cumulés ce mois", current: Math.round(monthElev), target: 2000, unit: "m D+", daysLeft: daysToMonthEnd, period: "mois" },
    { id: "w_long", icon: "🏞️", name: "Sortie longue de la semaine", desc: "Une sortie d'au moins 10 km cette semaine", current: Math.round(maxWeekRun), target: 10, unit: "km", daysLeft: daysToSunday, period: "semaine" },
    { id: "w_elev", icon: "🧗", name: "Grimpe de la semaine", desc: "500 m de D+ cette semaine", current: Math.round(weekElev), target: 500, unit: "m D+", daysLeft: daysToSunday, period: "semaine" },
    { id: "m_days", icon: "📆", name: "Assiduité du mois", desc: "Courir 15 jours différents ce mois", current: monthDistinctDays, target: 15, unit: "jours", daysLeft: daysToMonthEnd, period: "mois" },
    { id: "m_trail", icon: "🌲", name: "Trail du mois", desc: "20 km de trail ce mois", current: Math.round(monthTrailKm), target: 20, unit: "km", daysLeft: daysToMonthEnd, period: "mois" },
    { id: "m_long25", icon: "🏔️", name: "Prépa longue distance", desc: "Une sortie d'au moins 25 km ce mois", current: Math.round(monthLongest), target: 25, unit: "km", daysLeft: daysToMonthEnd, period: "mois" },
    { id: "y_km", icon: "🗓️", name: "Cap de l'année", desc: "1000 km sur l'année", current: Math.round(totalKm), target: 1000, unit: "km", daysLeft: daysToYearEnd, period: "année" },
    // ════════ NOUVEAUX DÉFIS ════════
    { id: "w_weekend", icon: "🛡️", name: "Guerrier du week-end", desc: "Courir samedi ET dimanche", current: weekendThisWeek, target: 2, unit: "jours", daysLeft: daysToSunday, period: "semaine" },
    { id: "w_sessions5", icon: "💥", name: "Grosse semaine", desc: "5 séances cette semaine (lundi → dimanche)", current: weekWk.length, target: 5, unit: "séances", daysLeft: daysToSunday, period: "semaine" },
    { id: "w_km50", icon: "🚀", name: "50 km cette semaine", desc: "Cumuler 50 km cette semaine (lundi → dimanche)", current: Math.round(weekKm), target: 50, unit: "km", daysLeft: daysToSunday, period: "semaine" },
    { id: "w_fast", icon: "⚡", name: "Séance rapide", desc: "Une sortie sous 5:00/km cette semaine", current: weekFast > 0 ? 1 : 0, target: 1, unit: "sortie", daysLeft: daysToSunday, period: "semaine" },
    { id: "m_km200", icon: "🔥", name: "200 km ce mois", desc: "Cumuler 200 km de course sur le mois", current: Math.round(monthKm), target: 200, unit: "km", daysLeft: daysToMonthEnd, period: "mois" },
    { id: "m_long30", icon: "🦵", name: "Sortie très longue", desc: "Une sortie d'au moins 30 km ce mois", current: Math.round(monthLongest), target: 30, unit: "km", daysLeft: daysToMonthEnd, period: "mois" },
    { id: "m_elev3000", icon: "🏔️", name: "Montagne du mois", desc: "3000 m de D+ cumulés ce mois", current: Math.round(monthElev), target: 3000, unit: "m D+", daysLeft: daysToMonthEnd, period: "mois" },
    { id: "m_marathon", icon: "🎖️", name: "Marathon du mois", desc: "Une sortie d'au moins 42 km ce mois", current: monthMarathon, target: 1, unit: "sortie", daysLeft: daysToMonthEnd, period: "mois" },
    { id: "m_trail50", icon: "🌲", name: "Traileur du mois", desc: "50 km de trail ce mois", current: Math.round(monthTrailKm), target: 50, unit: "km", daysLeft: daysToMonthEnd, period: "mois" },
    { id: "m_days20", icon: "📆", name: "Régularité béton", desc: "Courir 20 jours différents ce mois", current: monthDistinctDays, target: 20, unit: "jours", daysLeft: daysToMonthEnd, period: "mois" },
  ];

  const records = {
    longestRun: Math.round(maxRun * 10) / 10,
    bestPace,
    biggestWeek: Math.round(bigWeek),
    biggestMonth: Math.round(maxMonthKm),
    longestStreak,
    maxElevRun: Math.round(maxElevRun),
    totalHours: Math.round(totalHours),
    weeksActive,
    weeksElapsed: semainesEntamees,
    // Plan illisible : la meilleure série est inconnue, pas « 0 j ».
    longestStreakConnu: !serieEnPanne,
  };

  return (
    <LeaguesHub
      enPanne={statsEnPanne}
      palier={palier}
      userId={user.id}
      profile={profile as Record<string, unknown>}
      myMembership={(compteDemo ? null : myMembership) as Record<string, unknown> | null}
      leagueMembers={compteDemo ? [] : leagueMembers}
      computedBadges={computedBadges}
      seuils={SEUILS_PALIER}
      bareme={BAREME}
      plafondActions={PLAFOND_ACTIONS}
      totalMembres={compteDemo ? 0 : totalMembres}
      compteDemo={compteDemo}
      classementEnPanne={classementEnPanne}
      classementEnDirect={classementEnDirect}
      autoChallenges={autoChallenges}
      stats={{ totalKm: Math.round(totalKm), streak: serieEnPanne ? null : serie.current, sessions: allWorkouts.length, elevation: Math.round(totalElev) }}
      records={records}
    />
  );
}
