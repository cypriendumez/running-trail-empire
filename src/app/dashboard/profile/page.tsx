export const dynamic = "force-dynamic";
import { createClient } from "@/lib/supabase/server";
import { ProfileSettings } from "@/components/profile/ProfileSettings";
import { indexLeger } from "@/lib/shop/indexLeger";
import { stripProfileSecrets } from "@/lib/profile/safe";
import { TYPE_ETAT_ABO, litEtatAbo } from "@/lib/billing/etatAbonnement";
import { effectiveVma } from "@/lib/running/fitness";
import { fcMaxDeLAthlete } from "@/lib/coach/fcMaxServeur";
import { isRun } from "@/lib/intervals/sport";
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

  const now = new Date();
  const yearStart = `${now.getFullYear()}-01-01`;
  const monthStart = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-01`;

  const [
    { data: profile, error: eProfil },
    { data: baseline, error: eBaseline },
    { data: shoes },
    { data: workoutsYear },
    { data: workoutsMonth },
    { data: goals },
    { data: recentWk, error: eRecentWk },
    { data: ligneAbo },
    fcMaxCommune,
  ] = await Promise.all([
    supabase.from("profiles").select("*").eq("id", user!.id).single(),
    supabase.from("performance_baselines").select("*").eq("user_id", user!.id).order("tested_at", { ascending: false }).limit(1).single(),
    supabase.from("shoes").select("*").eq("user_id", user!.id).eq("is_active", true),
    supabase.from("workouts").select("distance_km, date, type, sport").eq("user_id", user!.id).gte("date", yearStart),
    supabase.from("workouts").select("distance_km, date, type, sport").eq("user_id", user!.id).gte("date", monthStart),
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
  const pannes = await signalerLectures("profil", user!.id, [["seances", { error: eRecentWk }], ["profil", { error: eProfil }], ["repere", { error: eBaseline }]]);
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

  // ── STATISTIQUES PAR SPORT ────────────────────────────────────────────────────
  // Additionner course, vélo et randonnée dans un même total n'a pas de sens sportif :
  // 62 km à vélo n'est pas « la plus longue sortie » d'un coureur, et le compteur
  // annuel gonflait d'autant. Le trail reste de la COURSE (sport `run`), mais on le
  // distingue de la route car l'effort n'est pas comparable.
  type WkRow = { distance_km?: number | null; type?: string | null; sport?: string | null };
  const km = (rows: WkRow[]) => rows.reduce((s, w) => s + Number(w.distance_km ?? 0), 0);
  const isTrailRun = (w: WkRow) => isRun(w.sport) && /trail/i.test(String(w.type ?? ""));
  const splitOf = (rows: WkRow[]) => ({
    road: km(rows.filter(w => isRun(w.sport) && !isTrailRun(w))),
    trail: km(rows.filter(isTrailRun)),
    bike: km(rows.filter(w => w.sport === "bike")),
    hike: km(rows.filter(w => w.sport === "hike" || w.sport === "walk")),
  });
  const yearRows = (workoutsYear ?? []) as WkRow[];
  const monthRows = (workoutsMonth ?? []) as WkRow[];
  const runsYear = yearRows.filter(w => isRun(w.sport));

  // Les compteurs mis en avant restent ceux de la COURSE — c'est une application de
  // course à pied, et c'est le chiffre que le coach utilise.
  const kmYear = km(runsYear);
  const kmMonth = km(monthRows.filter(w => isRun(w.sport)));
  const sessionsMonth = monthRows.filter(w => isRun(w.sport)).length;
  const longestRun = Math.max(0, ...runsYear.map(w => Number(w.distance_km ?? 0)));
  const bySport = { year: splitOf(yearRows), month: splitOf(monthRows) };

  // Streak calc: consecutive days with workout ending today
  const dates = new Set((workoutsYear ?? []).map((w: Record<string, unknown>) => String(w.date).slice(0, 10)));
  let streak = 0;
  const d = new Date();
  while (dates.has(d.toISOString().slice(0, 10))) {
    streak++;
    d.setDate(d.getDate() - 1);
  }

  // Une panne est DITE au coureur (12/11/2026) : sa VMA ou ses zones retomberaient sans un mot.
  return (
    <>
    <div className="mx-auto max-w-3xl"><BandeauPanne lectures={pannes} lang={await langueEcran((profile as { preferred_language?: string } | null)?.preferred_language)} /></div>
    <ProfileSettings
      profile={stripProfileSecrets(profile)}
      baseline={baseline}
      shoes={shoes ?? []}
      goals={goals ?? []}
      stats={{ kmYear, kmMonth, sessionsMonth, longestRun, streak, bySport }}
      fitness={{ estimatedVma, vmaSource, testVmaExclu, fcMax: fcMaxZones, fcMaxPanne, garminVo2max: Number((profile as { garmin_vo2max?: number | null } | null)?.garmin_vo2max) || null, garmin: ((profile as { garmin_metrics?: Record<string, number | null> | null } | null)?.garmin_metrics) ?? null }}
      userId={user!.id}
      catalogue={indexLeger()}
      etatAbo={litEtatAbo((ligneAbo as { data?: unknown } | null)?.data ?? null)}
    />
    </>
  );
}
