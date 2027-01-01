export const dynamic = "force-dynamic";
import { lireLigneAptitude, sansChronoDe } from "@/lib/health/testVmaAEviter";
import { cookies } from "next/headers";
import { createClient } from "@/lib/supabase/server";
import { PIC_FC_JOURS, referencesAthlete } from "@/lib/coach/fcCible";
import { avecSaison, fcDesFootings, lireFootingsFc, lireSaison } from "@/lib/coach/ciblesFcServeur";
import { GhostRunner } from "@/components/ghost-runner/GhostRunner";
import { stripProfileSecrets } from "@/lib/profile/safe";
import { oneSessionPerSlot } from "@/lib/coach/sessions";
import { getEffectiveVma } from "@/lib/ai/coachContext";
import { aujourdhui, FUSEAU_DEFAUT, fuseauOuDefaut, repereDuJourCoureur } from "@/lib/time/fuseau";
import { signalerLectures } from "@/lib/dashboard/lecturesServeur";
import { BandeauPanne } from "@/components/dashboard/BandeauPanne";
import { langueEcran } from "@/lib/i18n/serverLang";
import { parcoursDates, MAX_PARCOURS } from "@/lib/courses/mesParcours";
import { identifiantsDe } from "@/lib/intervals/identifiants";
import { testVmaAEviter, testAttendLeReposDe } from "@/lib/health/testVmaAEviter";
import { pilotageSensation } from "@/lib/health/effortMaximal";
import { socleDesSeances } from "@/lib/dashboard/forme";
import { decaleJour } from "@/lib/streak/compute";
import { profilPeut } from "@/lib/billing/access";
import { metadataTitre } from "@/lib/i18n/titresPages";

// « Enregistrer » dans la navigation depuis le 21/09/2026 (Cyprien), comme l'onglet du
// téléphone : c'est l'écran qui enregistre une course. Le nom « Ghost Runner » reste sur
// la vitrine, où il désigne la fonctionnalité (coach vocal).
export const generateMetadata = metadataTitre("enregistrer");

export default async function GhostRunnerPage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();

  const todayStr = aujourdhui(FUSEAU_DEFAUT);
  const [profileRes, baselineRes, coachRes, effectiveVma, contactRes, traceRes, parcoursRes, aptRes] = await Promise.all([
    supabase.from("profiles").select("*").eq("id", user!.id).single(),
    supabase
      .from("performance_baselines")
      .select("*")
      .eq("user_id", user!.id)
      .order("tested_at", { ascending: false })
      .limit(1)
      .single(),
    // Séances prescrites par le coach → faisables ici si pas de montre.
    supabase.from("notifications").select("title,body,data,created_at")
      .eq("user_id", user!.id).eq("type", "coach_session")
      .order("created_at", { ascending: false }).limit(20),
    // VMA EFFECTIVE — exactement celle du coach et du profil. `performance_baselines`
    // est vide pour la plupart des athlètes (aucun test enregistré) : le Ghost Runner
    // retombait alors sur 16 km/h CODÉ EN DUR, soit une troisième VMA dans l'application
    // et des allures de défi ~10 % trop lentes.
    getEffectiveVma(supabase, user!.id),
    // Le contact d'urgence (Santé › Sécurité) : c'est à lui que part le lien de suivi au
    // départ, et le message si un choc reste sans réponse. Lu ici, dans la même vague.
    supabase.from("notifications").select("data").eq("user_id", user!.id).eq("type", "user_settings").maybeSingle(),
    // ⚠️ OÙ OUVRIR LA CARTE AVANT D'AVOIR LE GPS. Elle s'ouvrait sur la France entière au
    // zoom 5 : un rectangle bleu qui ne dit rien de personne, et qui reste tel quel tant
    // que la permission de localisation n'est pas accordée (Cyprien, 23/09/2026, capture
    // à l'appui : « ça rend pas »). L'emprise de la dernière trace importée donne son
    // quartier tout de suite — c'est un CADRAGE, jamais un point bleu.
    supabase.from("activity_tracks")
      .select("min_lat,max_lat,min_lon,max_lon")
      .eq("user_id", user!.id).eq("has_gps", true)
      .order("fetched_at", { ascending: false }).limit(1).maybeSingle(),
    // « Mes parcours » (27/11/2026) : ses dernières traces, en bleu sous sa position —
    // sa propre carte de chaleur, comme celle de Strava. Allégées avant l'envoi.
    supabase.from("activity_tracks")
      .select("polyline, workout_id")
      .eq("user_id", user!.id).eq("has_gps", true).not("polyline", "is", null)
      .order("fetched_at", { ascending: false }).limit(MAX_PARCOURS),
    // L'avis d'un médecin est-il attendu ? Le coach ne donne alors ni allure ni zone : cet écran non plus (24/12/2026).
    lireLigneAptitude(supabase, user!.id),
  ]);
  // La date de chaque sortie (« 30 derniers jours »), lue à part : une jointure qui
  // échouerait ferait perdre TOUTES les traces ; ici, sans dates, elles restent dans « Toutes ».
  const lignesParcours = (parcoursRes.data ?? []) as { polyline: string | null; workout_id: string }[];
  const datesRes = lignesParcours.length
    ? await supabase.from("workouts").select("id, date").eq("user_id", user!.id).in("id", lignesParcours.map((r) => r.workout_id))
    : { data: [] as { id: string; date: string | null }[], error: null };
  const dateDe = new Map(((datesRes.data ?? []) as { id: string; date: string | null }[]).map((w) => [w.id, w.date]));
  const mesParcours = parcoursDates(lignesParcours.map((r) => ({ polyline: r.polyline, date: dateDe.get(r.workout_id) ?? null })));
  // Le centre de la dernière trace — rendu seulement si les QUATRE bornes sont des
  // nombres finis : une seule valeur manquante produirait un NaN, et Leaflet s'ouvrirait
  // sur une carte vide sans lever la moindre erreur.
  const emprise = traceRes.data as { min_lat: number | null; max_lat: number | null; min_lon: number | null; max_lon: number | null } | null;
  const bornes = [emprise?.min_lat, emprise?.max_lat, emprise?.min_lon, emprise?.max_lon];
  const centreInitial: [number, number] | null = bornes.every((v) => typeof v === "number" && Number.isFinite(v))
    ? [((emprise!.min_lat! + emprise!.max_lat!) / 2), ((emprise!.min_lon! + emprise!.max_lon!) / 2)]
    : null;

  const reglages = ((contactRes.data?.data ?? {}) as Record<string, unknown>);
  const contact = {
    nom: typeof reglages.contactUrgenceNom === "string" ? reglages.contactUrgenceNom : "",
    tel: typeof reglages.contactUrgenceTel === "string" ? reglages.contactUrgenceTel : "",
  };

  // Même source de vérité que le Calendrier : UNE séance par date (la plus récente), puis on ne
  // garde que les séances COURABLES (pas repos/renfo) à venir, les 6 prochaines.
  const coachSessions = oneSessionPerSlot(
    ((coachRes.data ?? []) as { title: string; body: string; data: { date?: string; subtitle?: string; tags?: string[]; i18n?: Record<string, { title?: string; subtitle?: string }>; ia?: boolean } }[])
      // Le texte reste FRANÇAIS : `applyCoachSession` l'analyse pour régler le défi.
      // `i18n` l'accompagne et ne sert qu'à l'affichage.
      // `ia` : séance proposée par IA et publiée par l'éditeur, la liste le dit (règlement IA, art. 50).
      .map((r) => ({ title: r.title || "Séance", detail: r.data?.subtitle || r.body || "", date: String(r.data?.date ?? "").slice(0, 10), tags: Array.isArray(r.data?.tags) ? r.data.tags : [], i18n: r.data?.i18n, ia: r.data?.ia === true })),
    (s) => s.date,
  )
    .filter((s) => s.date && s.date >= todayStr)
    .filter((s) => !/repos|renfo|muscu|gainage|force|ppg|\brest\b|vélo|velo|bike|cycl/i.test(`${s.title} ${s.detail}`))
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(0, 6);

  // FC max réellement ENREGISTRÉE : une mesure vaut mieux que la baseline (vide chez
  // qui n'a pas passé de test) et mieux qu'une formule sur l'âge. Le seuil de 150
  // écarte les séances où le capteur a décroché plutôt que battu un record.
  // Les deux lectures ci-dessous ne dépendent que de l'identifiant : en UNE vague, pas
  // deux attentes de plus avant le premier octet (22/09/2026).
  const [{ data: fcRows, error: ePic }, { data: recentes, error: eRecentes }, { data: seancesSocle, error: eSocle }, saison] = await Promise.all([
    // ⚠️ LES SIX DERNIERS MOIS (`PIC_FC_JOURS`, 12/11/2026), comme le coach : le pic de TOUT
    // l'historique relevait les zones d'un pic d'été vieux d'un an — des cibles trop hautes.
    supabase.from("workouts")
      .select("max_hr").eq("user_id", user!.id).gt("max_hr", 150)
      .gte("date", new Date(repereDuJourCoureur() - PIC_FC_JOURS * 86400000).toISOString().slice(0, 10))
      .order("max_hr", { ascending: false }).limit(1),
    // LA lecture du coach et de la montre : course seulement, 60 jours. L'écran dit « tes footings récents » :
    // les 60 dernières séances tous sports comptaient un vélo ou une sortie de l'an dernier (23/12/2026).
    lireFootingsFc(supabase, user!.id),
    // ⚠️ LE SOCLE D'ENDURANCE (06/12/2026) : les objectifs du haut sont SES temps prédits, par la
    // même prédiction que la carte « Vitesse & prédictions » (`predictRaceSec` avec ce socle).
    // Ils étaient écrits en dur (« sub 20 », « sub 3h30 ») : les mêmes pour tout le monde.
    supabase.from("workouts")
      .select("date, sport, distance_km, duration_seconds")
      .eq("user_id", user!.id).gte("date", decaleJour(todayStr, -182))
      .order("date", { ascending: false }),
    // La saison (pics de FC, air froid), dans la même vague : la page n'attend pas un tour de plus.
    lireSaison(supabase, user!.id, profileRes.data, { url: "/dashboard/ghost-runner", delaiMeteoMs: 3000 }),
  ]);
  // ⚠️ Une panne n'est pas « aucun pic » (relecture du 12/11/2026) : elle est journalisée. Sans le
  // pic, la FC max retombe sur la déclarée (ou rien) — plus basse, donc prudente, mais plus muette.
  // Le profil et le test de référence portent la FC max déclarée, le seuil et la VMA : leur panne compte
  // aussi. La porte commune (`signalerLectures`) écarte « aucun test » (PGRST116) et journalise une fois par jour.
  const pannes = await signalerLectures("ghost-runner", user!.id, [["pic", { error: ePic }], ["footings", { error: eRecentes }], ["seances", { error: eSocle }],
    ["profil", profileRes], ["repere", baselineRes], ["parcours", { error: parcoursRes.error ?? datesRes.error }]]);
  if (aptRes.error) pannes.push(...await signalerLectures("ghost-runner", user!.id, [["aptitude", { error: aptRes.error as never }]]));
  const fcMaxObservee = (fcRows?.[0] as { max_hr?: number } | undefined)?.max_hr ?? null;

  // FC de ses FOOTINGS réels : la cible d'endurance suit l'athlète quand il court plus
  // facile que la théorie (et seulement dans ce sens — voir `cibleEndurance`).
  const fcFootings = fcDesFootings((recentes ?? []) as Parameters<typeof fcDesFootings>[0]);

  // Les MÊMES références que la montre, l'échelle des zones sur la vraie FC max, la cible à la saison (23/12/2026).
  const refsFc = referencesAthlete(profileRes.data, baselineRes.data, fcMaxObservee);
  const refsSaison = avecSaison(refsFc, saison.pics, saison.froid);
  // ⚠️ UNE LECTURE EN PANNE NE DEVIENT PAS UNE CIBLE SUR LA MONTRE : footings illisibles, elle montait de 29 bpm ; pics de saison illisibles, de 9 en hiver.
  // Comme `ciblesFcPour`, qui rend `null`. « Aucun test » (PGRST116) n'est pas une panne.
  // À LA SENSATION (20/11/2026) : le plan ne donne ni allure ni FC et n'envoie rien à la montre ; Enregistrer
  // affichait pourtant une cible cardiaque et l'envoyait (23/12/2026). L'écran part alors sans rien à tenir.
  // Profil illisible : on ne sait pas. L'écran ne montre alors aucune cible (la route, elle, répond 503).
  const sensation = profileRes.error ? "inconnu" as const : pilotageSensation((profileRes.data as { health_conditions?: unknown } | null)?.health_conditions);
  const sansChrono = sansChronoDe(aptRes, profileRes);
  const cibleFiable = !(ePic || eRecentes || !saison.pics || profileRes.error || (baselineRes.error && baselineRes.error.code !== "PGRST116"));

  /**
   * VMA INCONNUE : QUE MONTRER À LA PLACE DES ZONES ? (Cyprien, 29/11/2026)
   * · montre reliée (identifiants intervals.icu À LUI, `identifiantsDe`) → le bloc du test VMA, pour
   *   débloquer ses zones ;
   * · pas de montre → rien : on ne pousse pas un coureur sans montre vers un test.
   * Jamais pour un coureur à qui l'effort maximal est déconseillé (`testVmaAEviter` : avis médical,
   * antécédent, marche-course, reprise, lecture en panne) — la règle du bandeau du tableau de bord.
   * La règle n'est lue que si elle peut servir (VMA inconnue ET montre reliée).
   * ⚠️ « VMA connue » = un test OU une VMA tirée de ses vraies séances (`effectiveVma`) : ici, ce qui
   * compte est d'avoir des allures VRAIES à afficher. Le bandeau du tableau de bord, lui, regarde le seul
   * test (il débloque le plan complet du coach) : il peut donc encore proposer le test quand ces zones-ci
   * s'affichent. « Montre reliée » = identifiants intervals.icu présents, pas forcément des données reçues.
   */
  // 16/12/2026 : `getEffectiveVma` seul (un test périmé ne compte plus comme « VMA connue »).
  const vmaConnue = effectiveVma != null;
  const montreReliee = identifiantsDe(profileRes.data as never) != null;
  // ⚠️ LE BANDEAU « PREMIER PAS » N'EST PAS POUR UN TEST PÉRIMÉ (17/12/2026). Il dit « c'est la seule
  // séance pour l'instant, ton plan se débloque » : vu sur pacevo.fr chez un coureur au plan complet, à
  // 2 jours de sa course. La même règle que le tableau de bord (`vmaMesuree`) : un test déjà enregistré,
  // même ancien, ferme ce bandeau (une ligne `performance_baselines` datée) ; la remesure passe par la tuile « VMA à remesurer » et le coach.
  // Présence d'une ligne de test (sa date), sans en lire la VMA brute (tests/vma-regle-reprise : la valeur
  // ne se lit qu'à travers `getEffectiveVma`, qui la dit ici « à remesurer »).
  const testDejaFait = !!(baselineRes.data as { tested_at?: string | null } | null)?.tested_at;
  let proposerTestVma = false, testAttend = false;
  if (!vmaConnue && montreReliee && !testDejaFait) {
    // Le jour du COUREUR (cookie du navigateur) : une consigne du kiné vaut jusqu'au soir de son dernier jour, chez lui.
    const jourCoureur = aujourdhui(fuseauOuDefaut(decodeURIComponent((await cookies()).get("pacevo_tz")?.value ?? "")));
    proposerTestVma = !(await testVmaAEviter(supabase, user!.id, jourCoureur).catch((e) => {
      console.error("[ghost-runner] règle du test VMA illisible :", e instanceof Error ? e.message : String(e));
      return true; // dans le doute, on ne pousse pas un effort maximal
    }));
    if (proposerTestVma) {
      const etatCoach = await supabase.from("notifications").select("data").eq("user_id", user!.id).eq("type", "auto_coach_state").maybeSingle();
      if (etatCoach.error) console.error("[ghost-runner] état du coach illisible :", etatCoach.error.message);
      testAttend = testAttendLeReposDe(etatCoach, jourCoureur);
    }
  }

  return (
    <div className="max-w-4xl mx-auto">
      {/* Une panne est DITE au coureur (12/11/2026) : ses zones et allures en dépendent. */}
      <BandeauPanne lectures={pannes} lang={await langueEcran((profileRes.data as { preferred_language?: string } | null)?.preferred_language)} />
      <GhostRunner contact={contact} centreInitial={centreInitial} profile={stripProfileSecrets(profileRes.data)} effectiveVma={effectiveVma}
        refsFc={refsFc} refsSaison={refsSaison} cibleFiable={cibleFiable} fcFootings={eRecentes ? null : fcFootings}
        socle={eSocle ? null : socleDesSeances((seancesSocle ?? []) as Parameters<typeof socleDesSeances>[0], todayStr)} coachSessions={coachSessions} mesParcours={mesParcours}
        proposerTestVma={proposerTestVma} testAttend={testAttend} sensation={sensation} sansChrono={sansChrono} envoiMontre={profilPeut(profileRes.data, "plan")} />
    </div>
  );
}
