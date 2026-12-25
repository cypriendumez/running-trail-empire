// ─────────────────────────────────────────────────────────────────────────────
//  LES DONNÉES DU BILAN DE LA SEMAINE — lues d'UNE seule façon.
//
//  Deux lecteurs : la carte du tableau de bord (route `ai/bilan`, à la demande) et l'e-mail
//  du lundi (`lib/notify/planSemaine`, Cyprien, 30/10/2026 : « bilan par e-mail chaque
//  lundi »). Deux lectures écrites séparément divergeraient, et l'athlète lirait deux
//  bilans différents de la même semaine selon l'endroit.
//
//  ⚠️ AUCUN MODÈLE ICI : des requêtes et des calculs (`faitsDuBilan`). Ce qui coûte — la
//  rédaction — reste dans la route, derrière le plafond du jour.
// ─────────────────────────────────────────────────────────────────────────────
import type { SupabaseClient } from "@supabase/supabase-js";
import { faitsDuBilan, type FaitsBilan } from "@/lib/ai/bilanSemaine";
import { decaleJour } from "@/lib/streak/compute";
import { objectifEnCours } from "@/lib/coach/prochaineCourse";
import { vmaAffichee } from "@/lib/dashboard/vmaAffichee";
import { predictRaceSec } from "@/lib/running/fitness";
import { socleDesSeances } from "@/lib/dashboard/forme";
import { serieVfc, COLONNES_VFC } from "@/lib/health/vfc";
import { fcMaxConnue, picFcObserve, seuilMesure } from "@/lib/coach/fcCible";
import { signalerLectures } from "@/lib/dashboard/lecturesServeur";
import { lireLigneAptitude, sansChronoDe } from "@/lib/health/testVmaAEviter";
import { lireDerniereBlessure } from "@/lib/dashboard/seancesVma";

/** La ligne où le bilan rédigé est mémorisé (une par athlète, avec l'empreinte de ses faits). */
export const TYPE_BILAN = "ai_bilan";
const COLS = "date,type,sport,distance_km,duration_seconds,avg_hr,max_hr,elevation_gain_m,elevation_loss_m,hr_zone_seconds,cardiac_decoupling,weather_temp_c";

/**
 * Les faits de la semaine de sept jours qui finit le jour civil `jour` (AAAA-MM-JJ).
 * `null` si les séances sont illisibles : pas de bilan plutôt qu'un bilan vide.
 */
export async function faitsDeLaSemaine(sb: SupabaseClient, userId: string, jour: string): Promise<FaitsBilan | null> {
  const [seancesRes, sommeilRes, vfcRes, objRes, etatRes, baseRes, profilRes, blessureRes, prescritsRes, aptRes, antecedentsRes] = await Promise.all([
    // Six mois : la tendance d'efficacité se lit sur des blocs de quatre semaines.
    sb.from("workouts").select(COLS).eq("user_id", userId).gte("date", decaleJour(jour, -182)).lte("date", jour).order("date", { ascending: false }),
    sb.from("sleep_data").select("date,sleep_score").eq("user_id", userId).gte("date", decaleJour(jour, -27)).lte("date", jour),
    sb.from("hrv_data").select(COLONNES_VFC).eq("user_id", userId).gte("date", decaleJour(jour, -34)).lte("date", jour),
    sb.from("notifications").select("data").eq("user_id", userId).eq("type", "race_objective").order("created_at", { ascending: false }).limit(1).maybeSingle(),
    sb.from("notifications").select("data").eq("user_id", userId).eq("type", "auto_coach_state").maybeSingle(),
    sb.from("performance_baselines").select("vma_kmh,max_hr,lt_hr,tested_at").eq("user_id", userId).order("tested_at", { ascending: false }).limit(1).maybeSingle(),
    sb.from("profiles").select("garmin_vo2max,pace_curve,max_hr,garmin_metrics").eq("id", userId).maybeSingle(),
    // La dernière blessure déclarée borne la VMA (16/12/2026), comme sur chaque écran.
    lireDerniereBlessure(sb, userId),
    // Ce que le coach avait prescrit sur les sept jours (prévu contre réalisé, 20/12/2026) : une ou deux séances
    // par jour (créneaux matin / soir), toutes gardées.
    sb.from("notifications").select("data").eq("user_id", userId).eq("type", "coach_session")
      .gte("data->>date", decaleJour(jour, -6)).lte("data->>date", jour).order("created_at", { ascending: true }),
    // L'avis d'un médecin est-il attendu ? Alors ni temps visé ni prédiction, ici comme dans l'e-mail (24/12/2026).
    lireLigneAptitude(sb, userId),
    sb.from("profiles").select("health_conditions").eq("id", userId).maybeSingle(),
  ]);
  if (seancesRes.error) {
    await signalerLectures("bilan", userId, [["seances", seancesRes]]);
    return null;
  }
  // Le prévu illisible ne bloque pas le bilan (il le dit inconnu), mais la panne va au journal.
  if (prescritsRes.error) await signalerLectures("bilan", userId, [["prescrits", prescritsRes]]);
  if (aptRes.error || antecedentsRes.error) await signalerLectures("bilan", userId, [["aptitude", { error: aptRes.error as never }], ["sante", antecedentsRes]]);
  const seances = (seancesRes.data ?? []) as unknown as (Parameters<typeof faitsDuBilan>[0]["seances"][number] & { max_hr?: number | null; type?: string | null; weather_temp_c?: number | null })[];

  type Course = { race?: string; raceDate?: string; distanceKm?: number };
  const objBrut = objRes.data?.data as (Course & { targetSeconds?: number; precedente?: Course | null }) | null;
  const objectif = objectifEnCours(objBrut as { race: string; raceDate: string; distanceKm: number; targetSeconds: number } | null, jour);
  const recup = (etatRes.data?.data as { recuperation?: { course?: string; reprise?: string } | null } | null)?.recuperation;
  // ⚠️ LA MÊME FC MAX QUE LE COACH (`fcMaxConnue`, lib/coach/fcCible, 12/11/2026) : la plus haute
  // entre la déclarée (test, profil, sinon montre) et le pic réellement atteint (> 150), sinon le
  // seuil mesuré ÷ 0,92, sinon inconnue — jamais l'âge. C'était « test, sinon pic > 120 » : un
  // coureur lisait une pente ici et une autre (ou aucune) côté coach.
  // ⚠️ Une panne n'est pas « FC max inconnue » (12/11/2026) : sans ces deux lectures, pas de bilan
  // plutôt qu'un bilan qui affirmerait ne pas connaître la FC max (même règle que les séances).
  // La blessure déclarée aussi (16/12/2026) : une panne n'est pas « aucune blessure ».
  if (baseRes.error || profilRes.error || blessureRes.error) {
    await signalerLectures("bilan", userId, [["repere", baseRes], ["profil", profilRes], ["seances", blessureRes]]);
    return null;
  }
  const base = baseRes.data as { max_hr?: number | null; lt_hr?: number | null } | null;
  const prof = profilRes.data as { max_hr?: number | null; garmin_metrics?: Record<string, unknown> | null } | null;
  const gm = prof?.garmin_metrics ?? null;
  const fcMax = fcMaxConnue({
    declaree: Number(base?.max_hr) || Number(prof?.max_hr) || null, montre: gm?.maxHR,
    observee: picFcObserve(seances, jour), seuil: seuilMesure(base?.lt_hr, gm?.lthr),
  }).max;
  // La VMA et la prédiction : le MÊME calcul que la carte du tableau de bord (40 dernières séances),
  // efforts triés avec la MÊME FC max (12/11/2026).
  const { vma } = vmaAffichee({
    seances: seances as Parameters<typeof vmaAffichee>[0]["seances"],
    baseline: baseRes.data as { vma_kmh?: number | null; tested_at?: string | null } | null,
    profil: profilRes.data as Parameters<typeof vmaAffichee>[0]["profil"],
    fcMax, blessureAu: blessureRes.blessureAu, blessureNonGuerieAu: blessureRes.blessureNonGuerieAu,
  });

  return faitsDuBilan({
    aujourdhui: jour,
    seances,
    sommeil: (sommeilRes.data ?? []) as { date: string; sleep_score?: number | null }[],
    vfc: serieVfc((vfcRes.data ?? []) as { date: string; rmssd?: number | null; sdnn?: number | null }[]).lignes as { date: string; hrv_ms?: number | null }[],
    fcMax,
    sansChrono: sansChronoDe(aptRes, antecedentsRes) != null,
    objectif: objectif ? {
      nom: objectif.race, date: objectif.raceDate, distanceKm: objectif.distanceKm, viseSec: objectif.targetSeconds,
      predictionSec: vma > 0 ? predictRaceSec(vma, objectif.distanceKm, socleDesSeances(seances as Parameters<typeof socleDesSeances>[0], jour)) : null,
    } : null,
    recuperation: recup?.course && recup.reprise ? { course: recup.course, reprise: recup.reprise } : null,
    // L'objectif et la course qu'il a remplacée : celle COURUE cette semaine sera nommée.
    // Une lecture en panne : le prévu est dit inconnu, jamais « rien de prévu ».
    prescrits: prescritsRes.error ? null : ((prescritsRes.data ?? []) as { data?: Record<string, unknown> | null }[])
      .map((r) => r.data ?? {}).filter((d) => typeof d.date === "string")
      .map((d) => ({ date: String(d.date), sessionType: (d.sessionType as string | undefined) ?? null, tags: Array.isArray(d.tags) ? d.tags : null, title: (d.title as string | undefined) ?? null })),
    courses: [objBrut, objBrut?.precedente].filter((c): c is Course => !!c?.race && !!c.raceDate)
      .map((c) => ({ nom: String(c.race), date: String(c.raceDate), distanceKm: Number(c.distanceKm) || 0 })),
  });
}
