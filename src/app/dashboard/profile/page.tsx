export const dynamic = "force-dynamic";
import { cookies } from "next/headers";
import { createClient } from "@/lib/supabase/server";
import { aujourdhui, fuseauOuDefaut } from "@/lib/time/fuseau";
import { statsDuProfil, statsInconnues, avancementObjectifs, premierJourALire, type SeanceProfil } from "@/lib/profile/statsProfil";
import { ProfileSettings } from "@/components/profile/ProfileSettings";
import { indexLeger } from "@/lib/shop/indexLeger";
import { stripProfileSecrets } from "@/lib/profile/safe";
import { TYPE_ETAT_ABO, litEtatAbo } from "@/lib/billing/etatAbonnement";
import { effectiveVma } from "@/lib/running/fitness";
import { fcMaxDeLAthlete } from "@/lib/coach/fcMaxServeur";
import { vmaDesSeances } from "@/lib/dashboard/vmaAffichee";
import { signalerLectures } from "@/lib/dashboard/lecturesServeur";
import { BandeauPanne } from "@/components/dashboard/BandeauPanne";
import { langueEcran } from "@/lib/i18n/serverLang";
import { lireSeancesVma } from "@/lib/dashboard/seancesVma";
import { testVmaAEviter } from "@/lib/health/testVmaAEviter";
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
    { data: recentWk, error: eRecentWk },
    { data: ligneAbo },
    fcMaxCommune,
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
  ]);

  // Une panne n'est pas « aucune donnée » (12/11/2026) : la VMA et les zones retomberaient en silence.
  // « Aucun test » (PGRST116 d'un `.single()` sans ligne) n'est pas une panne.
  const pannes = await signalerLectures("profil", user!.id, [["seances", { error: eRecentWk }], ["seances", { error: eSeances }], ["objectif", { error: eObjectifs }], ["profil", { error: eProfil }], ["repere", { error: eBaseline }]]);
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
  const paceCurveBest = ((profile as { pace_curve?: { best?: { m: number; sec: number }[] } | null } | null)?.pace_curve)?.best;
  // MÊME calcul que le coach (lib/running/fitness → effectiveVma). Cette chaîne-ci
  // ignorait la VO2max de la montre : le profil affichait une VMA que le plan ne
  // partageait pas. `vmaSource` dit laquelle des sources a gagné.
  // Le test VMA (6 min à fond) n'est pas proposé à qui en est exempté : la règle du bandeau du test.
  const testVmaExclu = await testVmaAEviter(supabase, user!.id);
  const { vma: estimatedVma, source: vmaSource } = effectiveVma({
    paceCurveBest,
    garminVo2: Number((profile as { garmin_vo2max?: number | null } | null)?.garmin_vo2max) || null,
    // LA VMA « séances » (`vmaDesSeances`, 17/11/2026 : l'effort réel, sinon l'estimation) : celle du coach et de chaque écran —
    // les courses des 120 derniers jours (`lireSeancesVma`, 13/11/2026), FC max commune, chaleur.
    fromRuns: vmaDesSeances(rw, fcMaxCommune)?.vma ?? null,
  });

  // ── STATISTIQUES : course mise en avant, répartition par sport, série (`lib/profile/statsProfil`).
  const seances = seancesLues ?? [];
  // ⚠️ SÉANCES ILLISIBLES : des tirets, pas « 0 km, 0 séance, 0 jour » sous le bandeau de panne
  // (relecture du 16/12/2026). Les objectifs gardent leur valeur enregistrée.
  const stats = eSeances ? statsInconnues() : statsDuProfil(seances, jour);
  // Les objectifs « km par semaine / par mois » avancent avec les séances (ils restaient à 0 %).
  const objectifs = eSeances ? (goals ?? []) : avancementObjectifs(goals ?? [], seances, jour);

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
      fitness={{ estimatedVma, vmaSource, testVmaExclu, fcMax: fcMaxZones, fcMaxPanne, garminVo2max: Number((profile as { garmin_vo2max?: number | null } | null)?.garmin_vo2max) || null, garmin: ((profile as { garmin_metrics?: Record<string, number | null> | null } | null)?.garmin_metrics) ?? null }}
      userId={user!.id}
      catalogue={indexLeger()}
      etatAbo={litEtatAbo((ligneAbo as { data?: unknown } | null)?.data ?? null)}
    />
    </>
  );
}
