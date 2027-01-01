// ─────────────────────────────────────────────────────────────────────────────
//  SYNCHRONISATION intervals.icu → base Pacevo
//  Extrait du webhook pour être réutilisable : le webhook n'est pas le seul
//  déclencheur (l'ouverture de l'app et le cron quotidien s'en servent aussi).
// ─────────────────────────────────────────────────────────────────────────────
import { fetchIntervals } from "./limite";
import { lireListe } from "./echecSynchro";
import type { SupabaseClient } from "@supabase/supabase-js";
import { reserveTelephone, sansVides } from "@/lib/enregistrer/dejaMontre";
import { lireDuTelephone } from "@/lib/enregistrer/traceMontre";
import { buildWorkoutRow, makeMatcher } from "./workoutRow";
import { ligneSommeil, ligneVfc, type IcuWellness } from "./wellnessRow";
import { roleOf, sportOf } from "./sport";
import { enteteIntervals } from "@/lib/intervals/auth";
import { temperaturesAir, positionHabituelle, enInterieur } from "@/lib/weather/temperatureSeances";
import { fusionnerMetriquesGarmin, aDesMetriques } from "./metriquesGarmin";

const BASE = "https://intervals.icu/api/v1";

function authHeader(apiKey: string) {
  return {
    Authorization: enteteIntervals(apiKey),
    "Content-Type": "application/json",
  };
}

/** Importe activités + wellness des `days` derniers jours. Renvoie le nb d'activités enregistrées. */
export async function syncIntervalsForUser(
  admin: SupabaseClient,
  opts: { userId: string; athleteId: string; apiKey: string; days?: number },
): Promise<{ synced: number; error?: string; status?: number; failures?: string[] }> {
  const { userId, athleteId, apiKey } = opts;
  const days = opts.days ?? 7;
  const profile = { id: userId, intervals_api_key: apiKey };

  // Sync last 7 days to catch the new activity
  const oldest = new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString().split("T")[0];
  // ⚠️ `newest` est un jour LOCAL pour intervals.icu, et ce serveur compte en UTC. Une sortie
  // courue à 0 h 30 à Paris (22 h 30 UTC la veille) porte le jour suivant : elle tombait hors
  // de la fenêtre jusqu'à 2 h du matin. L'alerte d'intervals.icu arrive, elle, dans la minute :
  // sans ce jour de marge, elle ne rapportait rien. Aucune activité n'étant datée dans le
  // futur, demander jusqu'au lendemain UTC ne coûte rien.
  const newest = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString().split("T")[0];

  // `fetchIntervals` respecte la pause d'un 429 (lib/intervals/limite) : pendant la pause, il
  // rend un 429 sans appeler intervals.icu, que la ligne `!activitiesRes.ok` remonte tel quel.
  const [activitiesRes, wellnessRes] = await Promise.all([
    fetchIntervals(`${BASE}/athlete/${athleteId}/activities?oldest=${oldest}&newest=${newest}`, {
      headers: authHeader(profile.intervals_api_key),
    }),
    fetchIntervals(`${BASE}/athlete/${athleteId}/wellness?oldest=${oldest}&newest=${newest}`, {
      headers: authHeader(profile.intervals_api_key),
    }),
  ]);

  if (!activitiesRes.ok) {
    // Le statut accompagne l'erreur : c'est lui qui dit si réessayer a un sens (429, 503…)
    // ou non (401, 403 : autorisation retirée), pas le texte.
    return { synced: 0, error: `Intervals.icu ${activitiesRes.status}`, status: activitiesRes.status };
  }

  // ⚠️ UNE RÉPONSE ILLISIBLE (page HTML, JSON tronqué, objet au lieu d'une liste) faisait
  // lever `res.json()` ou `.map` : un bien-être abîmé emportait aussi les séances. Les
  // séances illisibles arrêtent la synchro, avec une cause lisible ; le bien-être illisible
  // est dit dans `failures`, et les séances passent quand même.
  const [lues, wellnessLu] = await Promise.all([
    lireListe<IntervalsActivity>(activitiesRes),
    wellnessRes.ok ? lireListe<IntervalsWellness>(wellnessRes) : Promise.resolve(null),
  ]);
  // 502 : une réponse tronquée est PASSAGÈRE (estErreurTransitoire), comme une 502 reçue.
  if (!lues) return { synced: 0, error: "Réponse d'intervals.icu illisible (activités)", status: 502 };
  const activities: IntervalsActivity[] = lues;
  const wellness: IntervalsWellness[] = wellnessLu ?? [];

  let synced = 0;
  const failures: string[] = [];
  if (wellnessRes.ok && !wellnessLu) failures.push("Bien-être intervals.icu : réponse illisible");
  // ⚠️ UN BIEN-ÊTRE REFUSÉ N'EST PAS « AUCUNE MESURE » (08/11/2026) : un 4xx/5xx donnait une
  // liste vide sans un mot, et le coach lisait « pas de VFC ». Un 502/503/504 est compté
  // comme passager par `journaliserRefus` ; un 401/403 (accès retiré) part au journal.
  if (!wellnessRes.ok) failures.push(`Bien-être intervals.icu : HTTP ${wellnessRes.status}`);

  // ── ÉCRITURE DES SÉANCES ────────────────────────────────────────────────────
  // On n'utilise PLUS `upsert(..., { onConflict: "user_id,date,title" })` : cette
  // contrainte n'existe pas en base. Postgres répondait 42P10, et comme le code ne
  // testait que `if (!error) synced++`, l'échec était compté comme « rien à faire ».
  // Ce chemin (webhook + cron) n'a donc jamais enregistré une seule séance, et le
  // coach n'était jamais déclenché : la replanification instantanée ne partait pas.
  //
  // On lit d'abord l'existant et on choisit explicitement insertion ou mise à jour,
  // comme le fait déjà le chemin appelé depuis le navigateur.
  // Les colonnes entières (cadence, dénivelé, FC, puissance…) sont des smallint :
  // y écrire un flottant fait échouer TOUTE la ligne (22P02). C'est ce qui se passait
  // ici — `average_cadence * 2` donnait 176.54 — pendant que le chemin navigateur,
  // lui, arrondissait. Deuxième raison, indépendante du ON CONFLICT, pour laquelle ce
  // module n'a jamais rien enregistré.
  const ri = (v: number | null | undefined) => (v != null ? Math.round(v) : null);

  const dates = [...new Set(activities.map(a => a.start_date_local?.split("T")[0]).filter(Boolean))] as string[];
  // ⚠️ SANS LES SÉANCES DÉJÀ EN BASE, ON NE SAIT PAS LESQUELLES SONT NOUVELLES (16/12/2026).
  // L'erreur n'était pas lue : une lecture ratée donnait `[]`, chaque activité devenait une
  // insertion — un doublon pour toute ligne historique sans identifiant d'origine, et un
  // « du neuf » qui republiait le plan. On s'arrête, comme la route du navigateur, avec un
  // statut 503 : `estErreurTransitoire` le classe passager, le passage suivant réessaie.
  let existing: unknown[] = [];
  if (dates.length) {
    const lu = await admin.from("workouts").select("id, date, title, external_id, duration_seconds, sport, distance_km").eq("user_id", userId).in("date", dates);
    if (lu.error) return { synced: 0, error: `Séances en base illisibles : ${lu.error.code ?? "?"} ${lu.error.message}`, status: lu.status || 503 };
    existing = lu.data ?? [];
  }
  // Appariement. L'identifiant d'origine est exact ; (date, titre) ne l'est pas, car
  // Garmin nomme les sorties d'après la ville et deux séances le même jour partagent
  // le même titre. On ne s'en sert donc QUE pour les lignes historiques encore sans
  // identifiant, et une ligne ne peut être revendiquée qu'UNE seule fois : la seconde
  // activité du jour crée sa propre ligne au lieu d'écraser la première.
  const match = makeMatcher(existing as Parameters<typeof makeMatcher>[0]);
  // La même course, enregistrée d'abord par le téléphone : la montre reprend sa ligne (`dejaMontre`).
  const telephone = await lireDuTelephone(admin, userId, dates);
  const duTelephone = reserveTelephone(telephone.lignes);

  // Colonnes issues de migrations éventuellement non appliquées : PostgREST rejette
  // l'écriture ENTIÈRE si l'une d'elles manque (42703). On sonde une fois.
  const probe = await admin.from("workouts").select("sport, external_id, vertical_ratio_pct, hrr_bpm").limit(1);
  const hasNewCols = probe.error?.code !== "42703";
  // Migration 054 (montre, commune) peut-être pas encore passée : même sonde.
  const hasAppareil = !(await admin.from("workouts").select("appareil").limit(1)).error;

  // La VRAIE température de l'air de chaque séance, là où l'athlète court (jamais le capteur
  // de la montre). Aucune source permise aujourd'hui : vide (voir lib/weather/temperatureSeances).
  const position = await positionHabituelle(admin, userId);
  const tempsAir = position ? await temperaturesAir(activities
    .filter((a) => a.start_date_local && !enInterieur(a.type))
    .map((a) => ({ cle: String(a.id), lat: position.lat, lon: position.lon, debutLocal: String(a.start_date_local), dureeSec: a.moving_time ?? a.elapsed_time ?? null })))
    : new Map<string, number>();

  for (const act of activities) {
    if (!act.type || !act.start_date_local) continue;
    const workoutType = roleOf(act.type);
    const date = act.start_date_local.split("T")[0];
    const title = act.name ?? workoutType;
    // Construction PARTAGÉE avec l'autre chemin de synchronisation, et testée contre des
    // activités réelles : c'est ici que se logeaient l'arrondi manquant et les noms de
    // champs inexistants.
    const payload = buildWorkoutRow(act, { userId, type: workoutType, hasNewCols, hasAppareil, hasDebut: telephone.connu, tempAir: tempsAir.get(String(act.id)) ?? null });

    const id = match({ id: act.id, date, title, reperes: { durees: [act.moving_time, act.elapsed_time], sport: sportOf(act.type), km: act.distance ? act.distance / 1000 : null, depart: act.start_date_local } });
    const reprise = id ? undefined : duTelephone(payload);
    if (reprise) {
      // Elle arrive de la montre MAINTENANT : avec la date d'envoi du téléphone, l'analyse d'office la croyait trop ancienne.
      const arrivee = { ...sansVides(payload), created_at: new Date().toISOString() };
      // `external_id` encore vide : deux synchros croisées n'en font qu'une nouveauté.
      const { data: prise, error: eReprise } = await admin.from("workouts").update(arrivee).eq("id", reprise).is("external_id", null).select("id");
      // 23505 : l'activité a déjà sa ligne (heure corrigée, autre passage). On la met à jour, celle du téléphone reste.
      const { error: eDejaLa } = eReprise?.code === "23505" ? await admin.from("workouts").update(sansVides(payload)).eq("user_id", userId).eq("external_id", String(payload.external_id)) : { error: eReprise };
      if (eDejaLa) failures.push(`${date} « ${title} » : ${eDejaLa.code ?? "?"} ${eDejaLa.message}`);
      // Du neuf pour le plan : l'enregistrement du téléphone ne l'avait pas revu.
      else if (prise?.length) synced++;
      continue;
    }
    const { error: eEcriture } = id
      ? await admin.from("workouts").update(sansVides(payload)).eq("id", id)
      : await admin.from("workouts").insert(payload);
    let error = eEcriture;
    // ⚠️ 23505 : la séance EXISTE déjà — index unique (user_id, external_id). Deux cas réels :
    // un autre passage vient de l'écrire (l'alerte d'intervals.icu et le sondage du navigateur
    // se croisent), ou elle a changé de JOUR (heure corrigée autour de minuit) et la lecture,
    // bornée aux jours de la fenêtre, ne l'a pas vue. On met donc à jour la ligne existante :
    // ce n'est ni une nouveauté (pas de replanification), ni un refus (rien au journal).
    if (error?.code === "23505" && !id && payload.external_id) {
      const { error: eDejaLa } = await admin.from("workouts").update(sansVides(payload))
        .eq("user_id", userId).eq("external_id", String(payload.external_id));
      if (!eDejaLa) continue;
      error = eDejaLa;
    }
    // Ne JAMAIS avaler une erreur d'écriture : c'est précisément ce qui a masqué
    // pendant des mois le fait que ce chemin n'enregistrait rien du tout.
    if (error) { failures.push(`${date} « ${title} » : ${error.code ?? "?"} ${error.message}`); continue; }
    // Seules les VRAIES nouveautés déclenchent une replanification.
    if (!id) synced++;
  }

  // VFC et sommeil : lignes construites par `lib/intervals/wellnessRow`, PARTAGÉ avec la
  // route du navigateur. Un jour SANS mesure arrive avec `hrv: null` (pas sans champ) et
  // ne produit plus de ligne ; un jour avec la SEULE SDNN (Apple Watch) n'est plus jeté.
  for (const day of wellness) {
    const vfc = ligneVfc(profile.id, day);
    if (vfc) {
      // ⚠️ MÊME RÈGLE QUE POUR LES SÉANCES, plus haut : ne jamais avaler une erreur
      // d'écriture. Un refus sur la VFC ou le sommeil laissait le coach raisonner sur une
      // fenêtre de bien-être vide — et « pas de VFC » se lit comme « aucune mesure »,
      // jamais comme « écriture refusée ».
      const { error: eHrv } = await admin.from("hrv_data").upsert(vfc, { onConflict: "user_id,date" });
      if (eHrv) failures.push(`VFC du ${vfc.date} : ${eHrv.code ?? "?"} ${eHrv.message}`);
    }
    const nuit = ligneSommeil(profile.id, day);
    if (nuit) {
      const { error: eSommeil } = await admin.from("sleep_data").upsert(nuit, { onConflict: "user_id,date" });
      if (eSommeil) failures.push(`sommeil du ${nuit.date} : ${eSommeil.code ?? "?"} ${eSommeil.message}`);
    }
  }

  // Métriques RICHES Garmin → profil. Dernière valeur NON nulle par champ (le wellness du jour est
  // souvent incomplet : FC repos/VFC mesurées la nuit) + historique VO2max pour le graphique.
  const wDesc = wellness.filter(d => d.id).sort((a, b) => b.id.localeCompare(a.id));
  const wLatest = (k: keyof IntervalsWellness): number | null => {
    for (const w of wDesc) { const v = w[k]; if (typeof v === "number" && !Number.isNaN(v)) return v; }
    return null;
  };
  const latestVo2 = wLatest("vo2max");
  const lastRunAct = (activities as unknown as Array<Record<string, unknown>>).find(a => /run/i.test(String(a.type ?? "")));
  const tpMps = Number(lastRunAct?.threshold_pace) || 0;
  const ctlV = wLatest("ctl"), atlV = wLatest("atl"), rampV = wLatest("rampRate");
  const gm = {
    vo2max: latestVo2,
    restingHR: wLatest("restingHR"),
    lthr: Number(lastRunAct?.lthr) || null,
    // La FC max de course appliquée à la séance (réglage intervals.icu, porté par chaque séance
    // Garmin) : la « FC max de la montre » que le coach préfère au pic historique (fcCible).
    maxHR: Number(lastRunAct?.athlete_max_hr) || null,
    thresholdPaceSecPerKm: tpMps > 0 ? Math.round(1000 / tpMps) : null,
    ctl: ctlV != null ? Math.round(ctlV) : null,
    atl: atlV != null ? Math.round(atlV) : null,
    rampRate: rampV != null ? Math.round(rampV * 10) / 10 : null,
    vo2maxHistory: wDesc.filter(w => typeof w.vo2max === "number" && (w.vo2max as number) > 0)
      .map(w => ({ date: w.id, v: Math.round((w.vo2max as number) * 10) / 10 })).reverse().slice(-120),
    updatedAt: new Date().toISOString(),
  };
  // ⚠️ FUSIONNER, PAS ÉCRASER (lib/intervals/metriquesGarmin). La fenêtre du cron est d'un
  // jour : sans fusion, `garmin_vo2max: null` effaçait la VO2max mesurée et l'historique
  // d'un an devenait un seul point. Et plus d'erreur avalée : la lecture et les deux
  // écritures (colonnes ajoutées à la main, chacune dans son `update`) vont dans `failures`.
  if (aDesMetriques(gm)) {
    const { data: actuel, error: eLecture } = await admin.from("profiles")
      .select("garmin_vo2max, garmin_metrics").eq("id", profile.id).maybeSingle();
    if (eLecture) {
      // Sans l'existant, écrire reviendrait à écraser : on n'écrit rien.
      failures.push(`métriques montre illisibles : ${eLecture.code ?? "?"} ${eLecture.message}`);
    } else {
      const fusion = fusionnerMetriquesGarmin((actuel as { garmin_metrics?: unknown } | null)?.garmin_metrics, gm);
      // Une VO2max connue de la seule colonne (profil d'avant `garmin_metrics`) reste la
      // même des deux côtés : la colonne et les métriques ne doivent pas diverger.
      fusion.vo2max ??= (actuel as { garmin_vo2max?: number | null } | null)?.garmin_vo2max ?? null;
      if (fusion.vo2max != null) {
        const { error: eVo2 } = await admin.from("profiles").update({ garmin_vo2max: fusion.vo2max }).eq("id", profile.id);
        if (eVo2) failures.push(`VO2max montre : ${eVo2.code ?? "?"} ${eVo2.message}`);
      }
      const { error: eMetriques } = await admin.from("profiles").update({ garmin_metrics: fusion }).eq("id", profile.id);
      if (eMetriques) failures.push(`métriques montre : ${eMetriques.code ?? "?"} ${eMetriques.message}`);
    }
  }

  // ── ANALYSES MESURÉES ───────────────────────────────────────────────────────
  // Courbe d'allure (meilleurs efforts + vitesse critique), exécution de la dernière
  // série, et position GPS pour la météo réelle.
  //
  // Elles ne vivaient que dans la route appelée depuis le navigateur : le coach
  // autonome (cron, webhook) ne les rafraîchissait donc JAMAIS, et l'athlète devait
  // ouvrir l'application pour que ses allures soient recalculées sur des données à
  // jour. C'est précisément ce qu'il ne doit pas avoir à faire.
  //
  // Best-effort et fortement espacées (20 h / 24 h) : quelques appels réseau de plus,
  // jamais à chaque synchronisation.
  try {
    const { data: prof } = await admin.from("profiles")
      .select("pace_curve, last_loc_at").eq("id", userId).maybeSingle();
    const stored = (prof as { pace_curve?: import("./performance").PaceCurve | null } | null)?.pace_curve ?? null;

    const lastQ = activities.find((a) =>
      /run/i.test(String(a.type ?? "")) && a.id &&
      ((a.icu_intensity ?? 0) >= 85 || (a.icu_training_load ?? 0) >= 60));

    const { refreshPerformance } = await import("./performance");
    await refreshPerformance(admin, {
      userId, athleteId, apiKey,
      lastQualityId: lastQ?.id ? String(lastQ.id) : null,
      lastQualityDate: lastQ?.start_date_local ? String(lastQ.start_date_local).slice(0, 10) : null,
      storedAt: stored?.at ?? null,
      previous: stored,
    });

    const lastGps = activities.find((a) => a.id && /run|ride|hike|walk/i.test(String(a.type ?? "")));
    if (lastGps?.id) {
      const { refreshAthleteLocation } = await import("./location");
      await refreshAthleteLocation(admin, {
        userId, apiKey, activityId: String(lastGps.id),
        lastLocAt: (prof as { last_loc_at?: string | null } | null)?.last_loc_at ?? null,
      });
    }
  } catch { /* best-effort : une analyse ne fait jamais échouer la synchronisation */ }

  return { synced, ...(failures.length ? { failures } : {}) };
}

// ── Helpers ──────────────────────────────────────────────────────────────────

interface IntervalsActivity {
  id: string; name?: string; type?: string; start_date_local?: string; start_date?: string;
  moving_time?: number; elapsed_time?: number; distance?: number;
  total_elevation_gain?: number; total_elevation_loss?: number;
  average_heartrate?: number; max_heartrate?: number; average_speed?: number;
  average_watts?: number; average_cadence?: number; icu_tss?: number;
  aerobic_te?: number; avg_vertical_oscillation?: number;
  avg_ground_contact_time?: number; avg_stride_length?: number; decoupling?: number;
  average_vertical_oscillation?: number; average_vertical_ratio?: number;
  icu_hrr?: { hrr?: number } | null; average_stride?: number;
  average_temp?: number; gap?: number; icu_hr_zone_times?: number[]; icu_intensity?: number;
  icu_training_load?: number;
}
// `| null` : un jour sans mesure arrive avec le champ À null, pas sans champ.
type IntervalsWellness = IcuWellness & {
  id: string; vo2max?: number | null;
  restingHR?: number | null; ctl?: number | null; atl?: number | null; rampRate?: number | null;
};
