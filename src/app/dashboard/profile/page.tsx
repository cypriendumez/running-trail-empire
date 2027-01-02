export const dynamic = "force-dynamic";
import { sansChronoDe } from "@/lib/health/testVmaAEviter";
import { cookies } from "next/headers";
import { createClient } from "@/lib/supabase/server";
import { aujourdhui, fuseauOuDefaut, repereDuJourCoureur } from "@/lib/time/fuseau";
import { statsDuProfil, statsInconnues, avancementObjectifs, premierJourALire, type SeanceProfil } from "@/lib/profile/statsProfil";
import { chargePourLaCarte, type SeanceCharge } from "@/lib/dashboard/charge";
import { objectifEnCours } from "@/lib/coach/prochaineCourse";
import { photoProfilEnCours } from "@/lib/moderation/photosControle";
import { urlPiece } from "@/lib/messages/piecesJointes";
import { ProfileSettings } from "@/components/profile/ProfileSettings";
import { indexLeger } from "@/lib/shop/indexLeger";
import { stripProfileSecrets } from "@/lib/profile/safe";
import { TYPE_ETAT_ABO, litEtatAbo } from "@/lib/billing/etatAbonnement";
import { testValable } from "@/lib/running/fitness";
import { fcMaxDeLAthlete } from "@/lib/coach/fcMaxServeur";
import { vmaAffichee } from "@/lib/dashboard/vmaAffichee";
import { signalerLectures } from "@/lib/dashboard/lecturesServeur";
import { BandeauPanne } from "@/components/dashboard/BandeauPanne";
import { langueEcran } from "@/lib/i18n/serverLang";
import { lireSeancesVma } from "@/lib/dashboard/seancesVma";
import { lecturesSante, testVmaAEviterDe, modeRemesureDe } from "@/lib/health/testVmaAEviter";
import { choixSansObjectif } from "@/lib/coach/joursBloques";
import { TYPE_TEST_VMA_DEMANDE, jourDeLaDemande, jourVouluDe } from "@/lib/coach/testVmaDemande";
import { metadataTitre } from "@/lib/i18n/titresPages";

export const generateMetadata = metadataTitre("monProfil");

export default async function ProfilePage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();

  // ⚠️ LE JOUR DU COUREUR, PAS L'HORLOGE DU SERVEUR (crash test du 16/12/2026) : l'année et le
  // mois se lisaient en UTC (`getFullYear()`), et le 1er janvier entre 0 h et 1 h à Paris le
  // profil montrait encore l'année finie. Même cookie que le tableau de bord et les ligues.
  const jour = aujourdhui(fuseauOuDefaut(decodeURIComponent((await cookies()).get("pacevo_tz")?.value ?? "")));
  const depuis = premierJourALire(jour);

  /** Les séances depuis `depuis`, page par page : PostgREST tronque à 1000 lignes SANS erreur.
   *  L'erreur est LUE : une panne ne doit pas s'afficher « 0 km cette année ». */
  async function seancesDuProfil(): Promise<{ data: SeanceProfil[] | null; error: { code?: string; message: string } | null }> {
    const lignes: SeanceProfil[] = [];
    for (let page = 0; ; page++) {
      const r = await supabase.from("workouts").select("id, distance_km, date, type, sport")
        .eq("user_id", user!.id).gte("date", depuis)
        .order("date", { ascending: false }).order("id", { ascending: true })
        .range(page * 1000, page * 1000 + 999);
      if (r.error) return { data: null, error: r.error };
      lignes.push(...((r.data ?? []) as SeanceProfil[]));
      if ((r.data ?? []).length < 1000) return { data: lignes, error: null };
    }
  }

  const [
    { data: profile, error: eProfil },
    { data: baseline, error: eBaseline },
    { data: shoes },
    { data: seancesLues, error: eSeances },
    { data: goals, error: eObjectifs },
    { data: recentWk, error: eRecentWk, blessureAu, blessureNonGuerieAu },
    { data: ligneAbo },
    fcMaxCommune,
    { data: seancesCharge, error: eCharge },
    { data: ligneObjectif, error: eObjectifCourse },
    { data: planActif, error: ePlanActif },
  ] = await Promise.all([
    supabase.from("profiles").select("*").eq("id", user!.id).single(),
    supabase.from("performance_baselines").select("*").eq("user_id", user!.id).order("tested_at", { ascending: false }).limit(1).single(),
    supabase.from("shoes").select("*").eq("user_id", user!.id).eq("is_active", true),
    seancesDuProfil(),
    supabase.from("user_goals").select("*").eq("user_id", user!.id).order("created_at", { ascending: false }),
    // La lecture unique des séances de la VMA (120 jours, sans plafond de 150 : 13/11/2026).
    lireSeancesVma(supabase, user!.id),
    // État de l'abonnement écrit par le webhook Stripe : date de prélèvement, résiliation
    // en cours, échec de paiement. Sans lui, l'écran ne peut répondre à aucune des trois
    // questions que se pose un abonné (cf. `lib/billing/etatAbonnement`).
    supabase.from("notifications").select("data").eq("user_id", user!.id).eq("type", TYPE_ETAT_ABO).maybeSingle(),
    // La FC max COMMUNE (12/11/2026) : elle trie les efforts de la VMA et cale les zones affichées.
    fcMaxDeLAthlete(supabase, user!.id),
    // La charge de la carte « État d'entraînement » : la même lecture que l'accueil (tous sports, sans borne de date).
    supabase.from("workouts").select("date,tss,type,duration_seconds")
      .eq("user_id", user!.id).order("date", { ascending: false }).limit(1000),
    supabase.from("notifications").select("data").eq("user_id", user!.id).eq("type", "race_objective").order("created_at", { ascending: false }).limit(1).maybeSingle(),
    // Le repli de l'accueil : la course du plan actif, quand aucun objectif n'est en cours.
    supabase.from("training_plans").select("race_date").eq("user_id", user!.id).eq("is_active", true).order("created_at", { ascending: false }).limit(1).maybeSingle(),
  ]);

  // Une panne n'est pas « aucune donnée » (12/11/2026) : la VMA et les zones retomberaient en silence.
  // « Aucun test » (PGRST116 d'un `.single()` sans ligne) n'est pas une panne.
  const pannes = await signalerLectures("profil", user!.id, [["seances", { error: eRecentWk }], ["seances", { error: eSeances }], ["objectif", { error: eObjectifs }], ["profil", { error: eProfil }], ["repere", { error: eBaseline }], ["seances", { error: eCharge }], ["objectif", { error: eObjectifCourse ?? ePlanActif }]]);
  // VMA estimée depuis les meilleurs efforts SOUTENUS (FC élevée) + FC max observée.
  const rw = (recentWk ?? []) as { date?: string; weather_temp_c?: number | null; distance_km?: number | null; duration_seconds?: number | null; type?: string | null; sport?: string | null; avg_hr?: number | null; max_hr?: number | null }[];
  // Les ZONES affichées, elles, ne prennent qu'une vraie FC max : la commune ; sans elle, pas de
  // zones (l'écran le dit). En cas de PANNE seulement, la FC du test déjà lue, sinon rien.
  const fcMaxZones = fcMaxCommune !== undefined ? fcMaxCommune : (Number((baseline as { max_hr?: number } | null)?.max_hr) || null);
  // Une panne de lecture n'est pas « FC max inconnue » : l'écran le dit autrement.
  const fcMaxPanne = fcMaxCommune === undefined && fcMaxZones == null;
  // MÊME ORDRE DE FIABILITÉ QUE LE COACH : meilleurs efforts mesurés d'abord, et
  // course à pied uniquement. Sans cela le profil affichait une VMA que le plan
  // d'entraînement contredisait — et une sortie vélo pouvait la produire.
  // MÊME calcul que le coach (lib/running/fitness → effectiveVma). Cette chaîne-ci
  // ignorait la VO2max de la montre : le profil affichait une VMA que le plan ne
  // partageait pas. `vmaSource` dit laquelle des sources a gagné.
  // Le test VMA (6 min à fond) n'est pas proposé à qui en est exempté : la règle du bandeau du test.
  // ⚠️ LA DOULEUR ACTIVE EST DANS LA RÈGLE (16/12/2026) : `testVmaAEviterDe` l'écarte déjà ; `douleurActive`
  // ne sert qu'à dire POURQUOI (« un nouveau test te sera proposé quand la douleur sera passée »). Lecture en
  // panne : journalisée, et aucune invitation (on ne suppose pas « pas de douleur »).
  const lectSante = await lecturesSante(supabase, user!.id);
  const testVmaExclu = testVmaAEviterDe(...lectSante, { jour });
  const douleur = lectSante[3];
  if (lectSante[0].error) await signalerLectures("profil", user!.id, [["aptitude", { error: lectSante[0].error as never }]]);
  // Demander un test : la course proche n'interdit que le jour du test, pas la demande (21/12/2026).
  const testDemandeExclu = testVmaAEviterDe(...lectSante, { course: false, jour });
  if (douleur.error) await signalerLectures("profil", user!.id, [["donnees", { error: douleur.error as never }]]);
  if (lectSante[4].error) await signalerLectures("profil", user!.id, [["consignes-kine", { error: lectSante[4].error as never }]]);
  const douleurActive = douleur.active || douleur.error != null;
  // LA VMA du coach et de chaque écran (`vmaAffichee`, 16/12/2026 : reprise, effort confirmé), HORS test : le
  // composant lit le test lui-même (il peut être saisi ici sans recharger), mais ne le retient que s'il n'est
  // pas périmé (`testPerime`, même règle que `effectiveVma`).
  const horsTest = vmaAffichee({ seances: rw as never, baseline: null, profil: profile as Parameters<typeof vmaAffichee>[0]["profil"], fcMax: fcMaxCommune, blessureAu, blessureNonGuerieAu });
  const estimatedVma = horsTest.vma || null;
  const vmaSource = horsTest.source?.type === "seances" || horsTest.source?.type === "estimee" || horsTest.source?.type === "avantReprise" ? "séances" as const
    : horsTest.source?.type === "courbe" ? "courbe" as const : horsTest.source?.type === "vo2max" ? "vo2max" as const : null;
  const testPerime = Number((baseline as { vma_kmh?: number } | null)?.vma_kmh) > 0
    ? testValable((baseline as { tested_at?: string | null } | null)?.tested_at, repereDuJourCoureur(), horsTest.reprise) : null;
  const aRemesurer = horsTest.source?.type === "aRemesurer";
  // Le test VMA redemandé (`lib/coach/testVmaDemande`, 20/12/2026) et le jour où le coach l'a posé. Lecture en
  // panne : signalée, et le bloc montre le bouton comme sans demande (le serveur remplace une demande existante).
  // Le jour posé avant aujourd'hui (`passeLe`) : le coach n'en repose pas d'autre, la demande attend la saisie.
  const demandeRes = await supabase.from("notifications").select("data").eq("user_id", user!.id).eq("type", TYPE_TEST_VMA_DEMANDE).order("created_at", { ascending: false }).limit(1).maybeSingle();
  const demandeLe = jourDeLaDemande(demandeRes.data as { data?: unknown } | null);
  const testsRes = demandeLe
    ? await supabase.from("notifications").select("data").eq("user_id", user!.id).eq("type", "coach_session").eq("data->>sessionType", "Test").gte("data->>date", demandeLe).order("data->>date", { ascending: true }).limit(5)
    : { data: [], error: null };
  if (demandeRes.error || testsRes.error) await signalerLectures("profil", user!.id, [["donnees", { error: (demandeRes.error ?? testsRes.error) as never }]]);
  // Ce qu'il veut sans objectif. En panne : question masquée, jamais « le coach décide » affiché à sa place.
  const reglagesRes = await supabase.from("notifications").select("data").eq("user_id", user!.id).eq("type", "user_settings").order("created_at", { ascending: false }).limit(1).maybeSingle();
  if (reglagesRes.error) await signalerLectures("profil", user!.id, [["donnees", { error: reglagesRes.error as never }]]);
  const joursTest = ((testsRes.data ?? []) as { data?: { date?: string } }[]).map((l) => String(l.data?.date ?? "").slice(0, 10)).filter(Boolean);
  const testDemande = {
    demandeLe,
    jourVoulu: jourVouluDe(demandeRes.data as { data?: unknown } | null),
    aujourdhui: jour,
    prevuLe: joursTest.find((d) => d >= jour) ?? null,
    passeLe: joursTest.filter((d) => d < jour).pop() ?? null,
  };

  // ── STATISTIQUES : course mise en avant, répartition par sport, série (`lib/profile/statsProfil`).
  const seances = seancesLues ?? [];
  // ⚠️ SÉANCES ILLISIBLES : des tirets, pas « 0 km, 0 séance, 0 jour » sous le bandeau de panne
  // (relecture du 16/12/2026). Les objectifs gardent leur valeur enregistrée.
  const stats = eSeances ? statsInconnues() : statsDuProfil(seances, jour);
  // Les objectifs « km par semaine / par mois » avancent avec les séances (ils restaient à 0 %).
  const objectifs = eSeances ? (goals ?? []) : avancementObjectifs(goals ?? [], seances, jour);

  const photo = await photoProfilEnCours(supabase, user!.id);
  // Une panne est DITE au coureur (12/11/2026) : sa VMA ou ses zones retomberaient sans un mot.
  return (
    <>
    <div className="mx-auto max-w-3xl"><BandeauPanne lectures={pannes} lang={await langueEcran((profile as { preferred_language?: string } | null)?.preferred_language)} /></div>
    <ProfileSettings
      profile={stripProfileSecrets(profile)}
      baseline={baseline}
      shoes={shoes ?? []}
      goals={objectifs}
      stats={stats}
      fitness={{ estimatedVma, vmaSource, testVmaExclu, testDemandeExclu, testDemande, testPerime, aRemesurer, douleurActive, remesure: modeRemesureDe(...lectSante, { jour }), sansChrono: sansChronoDe(lectSante[0], lectSante[2]), fcMax: fcMaxZones, fcMaxPanne, garminVo2max: Number((profile as { garmin_vo2max?: number | null } | null)?.garmin_vo2max) || null, garmin: ((profile as { garmin_metrics?: Record<string, number | null> | null } | null)?.garmin_metrics) ?? null }}
      userId={user!.id}
      photoEnCours={photo ? { url: urlPiece(photo.chemin), statut: photo.statut } : null}
      sansObjectif={reglagesRes.error ? "illisible" : choixSansObjectif(reglagesRes.data?.data)}
      catalogue={indexLeger()}
      charge={{
        // En panne (séances, objectif ou plan) : `null`, la carte ne s'affiche pas et le bandeau le dit. Sans la date
        // de course, elle pourrait dire « la forme s'érode » en plein affûtage.
        seances: eCharge || eObjectifCourse || ePlanActif ? null : chargePourLaCarte((seancesCharge ?? []) as SeanceCharge[], jour),
        // La même règle que l'accueil (`BentoDashboard`) : l'objectif en cours, sinon la course du plan actif.
        raceDate: String(objectifEnCours((ligneObjectif as { data?: { raceDate?: unknown } } | null)?.data ?? null, jour)?.raceDate ?? (planActif as { race_date?: string | null } | null)?.race_date ?? "").slice(0, 10) || null,
        aujourdhui: jour,
      }}
      etatAbo={litEtatAbo((ligneAbo as { data?: unknown } | null)?.data ?? null)}
    />
    </>
  );
}
