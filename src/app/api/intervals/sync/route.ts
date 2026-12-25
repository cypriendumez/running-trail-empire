export const dynamic = "force-dynamic";
import { analyseAutoPermise, aAnalyserDOffice } from "@/lib/ai/analyseAuto";
import { COLONNES_ACCES, type ProfilAcces } from "@/lib/billing/access";
import { fetchIntervals, pauseRestante, PAUSE_PAR_DEFAUT_S, estCoupureReseau } from "@/lib/intervals/limite";
import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { debutActivite, reserveTelephone, sansVides } from "@/lib/enregistrer/dejaMontre";
import { lireDuTelephone } from "@/lib/enregistrer/traceMontre";
import { buildWorkoutRow, reservePolar, PREFIXE_POLAR } from "@/lib/intervals/workoutRow";
import { ligneSommeil, ligneVfc, type IcuWellness } from "@/lib/intervals/wellnessRow";
import { roleOf, sportOf } from "@/lib/intervals/sport";
import { identifiantsDe } from "@/lib/intervals/identifiants";
import { enteteIntervals } from "@/lib/intervals/auth";
import { temperaturesAir, positionHabituelle, enInterieur } from "@/lib/weather/temperatureSeances";
import { fusionnerMetriquesGarmin, aDesMetriques } from "@/lib/intervals/metriquesGarmin";
import { aConsenti } from "@/lib/auth/consentement";
import { classerRefusIntervals, lireListe, plageSynchro, type CodeEchecSynchro } from "@/lib/intervals/echecSynchro";
import { journaliserEchecUneFois } from "@/lib/journal/echecServeur";

const BASE = "https://intervals.icu/api/v1";

function authHeader(apiKey: string) {
  return {
    Authorization: enteteIntervals(apiKey),
    "Content-Type": "application/json",
  };
}

// GET /api/intervals/sync?days=14
export async function GET(req: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  // Chaque échec porte une CAUSE stable (`code`), que la page traduit dans la langue du
  // coureur avec ce qu'il peut faire (lib/intervals/echecSynchro). `error` reste en français
  // pour les journaux et les anciens appelants.
  const echec = (code: CodeEchecSynchro, error: string, status: number) =>
    NextResponse.json({ error, code }, { status });

  // ⚠️ PAS DE DONNÉES DE SANTÉ SANS ACCORD EN VIGUEUR (RGPD art. 9). La porte n'existait que
  // pour les pages (`dashboard/layout`) et les tâches de fond (`lib/auth/accordsComptes`) :
  // cette route importait FC, VFC et sommeil pour tout compte connecté qui l'appelait — un
  // onglet resté ouvert après la montée de version de l'accord, ou un appel direct.
  if (!aConsenti(user.app_metadata)) return echec("accord_sante_requis", "Accord santé requis avant toute synchronisation.", 403);

  const url = new URL(req.url);
  const plage = plageSynchro(url.searchParams);
  if (!plage) return echec("periode_invalide", "Période de synchronisation illisible.", 400);
  const { oldest, newest } = plage;

  // Load credentials: user profile first, then global env vars
  const { data: profile, error: eProfil } = await supabase
    .from("profiles")
    .select(`intervals_athlete_id, intervals_api_key, last_loc_at, pace_curve, ${COLONNES_ACCES}`)
    .eq("id", user.id)
    .single();
  // ⚠️ UNE PANNE N'EST PAS « PAS DE MONTRE » (08/11/2026) : sans cette lecture, la suite
  // répondait `configured: false` et l'onglet Sync demandait de brancher une montre déjà
  // branchée. Réessayer peut réussir : 503.
  if (eProfil) return NextResponse.json({ error: "Profil momentanément illisible, réessaie dans un moment." }, { status: 503 });

  // ⚠️ AUCUN REPLI SUR LES VARIABLES D'ENVIRONNEMENT — voir `lib/intervals/identifiants`.
  // Le `|| process.env.INTERVALS_ICU_*` qui était ici donnait le compte de l'ÉDITEUR à
  // tout athlète qui n'a pas branché sa montre : ses séances partaient sur le poignet
  // de l'éditeur, et il lisait les sorties de l'éditeur comme les siennes.
  const ids = identifiantsDe(profile);
  const ATHLETE_ID = ids?.athleteId;
  const API_KEY = ids?.apiKey;

  if (!ATHLETE_ID || !API_KEY) {
    // ⚠️ PAS DE MONTRE N'EST PAS UNE PANNE. Cette route renvoyait 503 — « service
    // indisponible » — pour un athlète qui n'a simplement jamais branché sa montre,
    // c'est-à-dire la majorité au lancement. `AutoSync` l'appelant à chaque affichage du
    // tableau de bord, ce faux 503 remontait dans le journal des bugs comme un défaut de
    // production. Un état de compte normal se répond 200 avec un drapeau, pas par un
    // code d'erreur serveur. Les appelants lisent `configured`/`synced`.
    return NextResponse.json({ ok: false, configured: false, reason: "non_configuré", synced: { workouts: 0, hrv: 0, sleep: 0 } });
  }

  // ── Fetch ICU data + existing DB workouts in parallel ──────
  // ⚠️ UNE COUPURE N'EST PAS UNE 500. `fetch` LÈVE quand intervals.icu ne répond pas : la
  // route tombait, et la page affichait le HTML d'erreur de Next. Le délai borné laisse aussi
  // le temps de répondre avant que Vercel ne coupe la fonction (une 504 en HTML).
  const lireIcu = (chemin: string) => fetchIntervals(`${BASE}/athlete/${ATHLETE_ID}/${chemin}?oldest=${oldest}&newest=${newest}`, {
    headers: authHeader(API_KEY), signal: AbortSignal.timeout(20_000),
  });
  let activitiesRes: Response, wellnessRes: Response;
  try {
    [activitiesRes, wellnessRes] = await Promise.all([lireIcu("activities"), lireIcu("wellness")]);
  } catch (e) {
    // Une COUPURE (délai dépassé, connexion refusée) est passagère : console seulement, le
    // passage suivant réessaie. Toute autre exception est un défaut de Pacevo : elle se
    // journalise, sinon la synchro raterait à chaque clic sans que personne le voie.
    if (estCoupureReseau(e)) {
      console.warn("[intervals/sync] intervals.icu injoignable");
      return echec("injoignable", "Intervals.icu ne répond pas pour le moment.", 503);
    }
    await journaliserEchecUneFois(null, {
      source: "synchro", userId: user.id, url: "/api/intervals/sync",
      message: `Appel à intervals.icu en échec : ${e instanceof Error ? `${e.name} ${e.message}` : String(e)}`,
    });
    return echec("serveur", "La synchronisation n'a pas abouti.", 500);
  }
  const existingWorkoutsResult = await supabase.from("workouts").select("id, date, title, external_id, duration_seconds, sport, distance_km")
    .eq("user_id", user.id).gte("date", oldest).lte("date", newest);

  // 429 (reçu, ou rendu par `fetchIntervals` pendant une pause) : on transmet le délai au
  // navigateur, qui attend avant de relancer (components/AutoSync).
  if (activitiesRes.status === 429) {
    const attente = pauseRestante() || PAUSE_PAR_DEFAUT_S;
    return NextResponse.json({ error: "Intervals.icu demande d'attendre avant la prochaine synchronisation.", retryAfter: attente }, { status: 429, headers: { "Retry-After": String(attente) } });
  }
  if (!activitiesRes.ok) {
    // ⚠️ UN ACCÈS RETIRÉ SE DIT ET SE JOURNALISE (16/12/2026). Le corps brut d'intervals.icu
    // (souvent du HTML) partait à l'écran, et rien n'atteignait `error_logs` : AutoSync,
    // l'appelant le plus fréquent, ne lit pas les erreurs. Un refus durable (401/403, 404, 500)
    // part au journal une fois par jour ; un incident passager (502/503/504) non :
    // `estErreurTransitoire` tranche sur le STATUT (lib/intervals/echecSynchro).
    const { code, passager } = classerRefusIntervals(activitiesRes.status);
    if (!passager) {
      await journaliserEchecUneFois(null, {
        source: "synchro", userId: user.id, url: "/api/intervals/sync",
        message: `Synchronisation refusée par intervals.icu (HTTP ${activitiesRes.status})`,
      });
    }
    return echec(code, code === "acces_retire"
      ? "Intervals.icu refuse l'accès : autorise de nouveau Pacevo."
      : `Intervals.icu a répondu une erreur (HTTP ${activitiesRes.status}).`, passager ? 503 : 502);
  }

  // ⚠️ UNE RÉPONSE ILLISIBLE N'EST PAS « 0 SÉANCE », ET NE FAIT PAS TOMBER LA ROUTE.
  // `res.json()` levait sur une page HTML ou un JSON tronqué : 500 de Next.
  const lues = await lireListe<IntervalsActivity>(activitiesRes);
  if (!lues) {
    await journaliserEchecUneFois(null, { source: "synchro", userId: user.id, url: "/api/intervals/sync", message: "Réponse d'intervals.icu illisible (activités)" });
    return echec("reponse_illisible", "Intervals.icu a renvoyé une réponse illisible.", 502);
  }
  const activities: IntervalsActivity[] = lues;
  let synced = { workouts: 0, hrv: 0, sleep: 0 };
  const syncErrors: string[] = [];
  // ⚠️ UN BIEN-ÊTRE REFUSÉ N'EST PAS « AUCUNE MESURE ». Un 4xx/5xx d'intervals.icu donnait
  // une liste vide sans un mot : ni VFC ni sommeil importés, et le coach lisait « pas de
  // mesure ». On continue avec les séances, mais on le dit.
  const wellnessLu = wellnessRes.ok ? await lireListe<IntervalsWellness>(wellnessRes) : null;
  const wellness: IntervalsWellness[] = wellnessLu ?? [];
  if (!wellnessRes.ok) syncErrors.push(`Bien-être intervals.icu : HTTP ${wellnessRes.status}`);
  else if (!wellnessLu) syncErrors.push("Bien-être intervals.icu : réponse illisible");
  let freshWorkouts = 0;   // insertions uniquement (cf. plus bas)
  // Les séances insérées à ce passage : l'analyse Premium part d'office sur elles (lib/ai/analyseAuto).
  const inserees: { id: unknown; sport?: string | null; date?: string | null }[] = [];

  // ── Sync activities → workouts ──────────────────────────────
  const validActivities = activities.filter(a => a.type && a.start_date_local);

  if (validActivities.length > 0) {
    // Repli si la migration 015 n'est pas encore appliquée : PostgREST rejette le
    // select entier pour une seule colonne inconnue (42703).
    // ⚠️ SANS LES SÉANCES DÉJÀ EN BASE, ON NE SAIT PAS LESQUELLES SONT NOUVELLES. Si le repli
    // échoue aussi, `[]` faisait de chaque activité une insertion : des doublons, et un
    // « du neuf » qui republiait le plan. On s'arrête et on le dit.
    let existingRows: unknown[] = existingWorkoutsResult.data ?? [];
    if (existingWorkoutsResult.error) {
      const repli = await supabase.from("workouts").select("id, date, title")
        .eq("user_id", user.id).gte("date", oldest).lte("date", newest);
      if (repli.error) return NextResponse.json({ error: "Tes séances sont momentanément illisibles, réessaie dans un moment." }, { status: 503 });
      existingRows = repli.data ?? [];
    }

    // L'identifiant d'origine prime sur (date, titre) : deux sorties le même jour
    // portent le même titre automatique Garmin et se confondaient.
    const byExt = new Map<string, string>();
    const existingMap = new Map<string, string>();
    for (const w of existingRows as { id: string; date: string; title: string; external_id?: string | null }[]) {
      if (w.external_id) byExt.set(w.external_id, w.id);
      // Une ligne Polar ne s'apparie JAMAIS par son titre (« Course à pied ») : seulement par
      // `reservePolar`, qui ne la cède qu'une fois. Sinon deux activités écrivaient la même ligne.
      if (!w.external_id?.startsWith(PREFIXE_POLAR)) existingMap.set(`${w.date}__${w.title}`, w.id);
    }
    // Une séance déjà lue en direct chez Polar est REPRISE par l'activité d'intervals.icu de même
    // jour et de même durée, au lieu d'être comptée deux fois (`reservePolar`).
    const polarDirect = reservePolar(existingRows as Parameters<typeof reservePolar>[0]);
    // La même course, enregistrée d'abord par le téléphone : la montre reprend sa ligne (`dejaMontre`).
    const telephone = await lireDuTelephone(supabase, user.id, [...new Set(validActivities.map((a) => a.start_date_local!.split("T")[0]))]);
    const duTelephone = reserveTelephone(telephone.lignes);
    const reprises: { id: string; payload: Record<string, unknown> }[] = [];

    // Migration 054 (montre) peut-être pas encore passée : sans la colonne, on ne l'écrit pas.
    const hasAppareil = !(await supabase.from("workouts").select("appareil").limit(1)).error;
    const toInsert: Record<string, unknown>[] = [];
    const toUpdate: { id: string; payload: Record<string, unknown> }[] = [];
    const ri = (v: number | null | undefined) => v != null ? Math.round(v) : null;

    // La VRAIE température de l'air de chaque séance (jamais le capteur de la montre).
    const position = await positionHabituelle(supabase, user.id);
    const tempsAir = position ? await temperaturesAir(validActivities
      .filter((a) => !enInterieur(a.type))
      .map((a) => ({ cle: String(a.id), lat: position.lat, lon: position.lon, debutLocal: String(a.start_date_local), dureeSec: a.moving_time ?? a.elapsed_time ?? null })))
      : new Map<string, number>();

    for (const act of validActivities) {
      const workoutType = roleOf(act.type);
      const date = act.start_date_local!.split("T")[0];
      const title = act.name ?? workoutType;

      // Construction PARTAGÉE et testée : voir lib/intervals/workoutRow.
      const payload = buildWorkoutRow(act, { userId: user.id, type: workoutType, hasAppareil, hasDebut: telephone.connu, tempAir: tempsAir.get(String(act.id)) ?? null });

      const existingId = byExt.get(String(act.id)) ?? existingMap.get(`${date}__${title}`) ?? polarDirect(date, { durees: [act.moving_time, act.elapsed_time], sport: sportOf(act.type), km: act.distance ? act.distance / 1000 : null });
      const reprise = existingId ? undefined : duTelephone({ debut: debutActivite(act.start_date), duration_seconds: Math.max(act.elapsed_time ?? 0, act.moving_time ?? 0), sport: sportOf(act.type), distance_km: act.distance ? act.distance / 1000 : null });
      if (existingId) toUpdate.push({ id: existingId, payload });
      else if (reprise) reprises.push({ id: reprise, payload });
      else toInsert.push(payload);
    }

    // Séances RÉELLEMENT nouvelles (les mises à jour ne comptent pas : la sync
    // rafraîchit les 3 derniers jours à chaque sondage, ce qui produirait un
    // « du neuf » permanent et ferait republier le plan toutes les 2 minutes).
    freshWorkouts += toInsert.length;

    // Migration 015 en retard : PostgREST refuse l'écriture ENTIÈRE si `sport` n'existe
    // pas encore (42703). On sonde une fois et on retire la colonne partout plutôt que
    // de laisser la synchronisation échouer en bloc — le sport sera renseigné au premier
    // passage suivant l'application de la migration.
    {
      const probe = await supabase.from("workouts").select("sport, external_id, vertical_ratio_pct, hrr_bpm").limit(1);
      if (probe.error?.code === "42703") {
        for (const p of toInsert) { delete p.sport; delete p.external_id; delete p.vertical_ratio_pct; delete p.hrr_bpm; }
        for (const u of toUpdate) { delete u.payload.sport; delete u.payload.external_id; delete u.payload.vertical_ratio_pct; delete u.payload.hrr_bpm; }
      }
    }

    // Batch insert
    if (toInsert.length > 0) {
      const { data: lignesInserees, error } = await supabase.from("workouts").insert(toInsert).select("id, sport, date");
      if (!error) {
        inserees.push(...((lignesInserees ?? []) as typeof inserees));
        synced.workouts += toInsert.length;
      } else {
        // Le lot est repris séance par séance : c'est la cause de CHAQUE refus qui compte.
        for (const p of toInsert) {
          const { data: ligneInseree, error: eInsert } = await supabase.from("workouts").insert(p).select("id, sport, date");
          if (!eInsert) inserees.push(...((ligneInseree ?? []) as typeof inserees));
          let e2: { code?: string; message: string } | null = eInsert;
          // ⚠️ 23505 : la séance EXISTE déjà (index unique user_id, external_id). Deux
          // synchronisations se sont croisées — double clic sur « Synchroniser », la page et
          // AutoSync, ou l'alerte d'intervals.icu. Ce n'est ni un refus ni une nouveauté : on
          // met à jour la ligne existante, comme `syncUser`. Sans cela, l'écran affichait une
          // « erreur » et le journal un faux refus à chaque croisement.
          if (e2?.code === "23505" && p.external_id) {
            // `.select("id")` : une mise à jour qui ne touche AUCUNE ligne (RLS, ligne effacée
            // entre-temps) ne renvoie pas d'erreur. Sans lignes rendues, rien n'est synchronisé.
            const { data: majDejaLa, error: eDejaLa } = await supabase.from("workouts").update(sansVides(p))
              .eq("user_id", user.id).eq("external_id", String(p.external_id)).select("id");
            if (!eDejaLa && (majDejaLa?.length ?? 0) > 0) { freshWorkouts--; synced.workouts++; continue; }
            e2 = eDejaLa ?? { code: "0_ligne", message: "doublon introuvable : aucune ligne mise à jour" };
          }
          if (!e2) synced.workouts++;
          // Une séance refusée n'est pas « du neuf » : elle ne doit pas republier le plan.
          else { freshWorkouts--; syncErrors.push(`${p.date} « ${p.title} » : ${e2.code ?? "?"} ${e2.message}`); }
        }
      }
    }

    for (const { id, payload } of reprises) {
      // `external_id` encore vide : deux synchros croisées n'en font qu'une nouveauté. Comptée APRÈS l'écriture.
      const { data: prise, error: eReprise } = await supabase.from("workouts").update(sansVides(payload)).eq("id", id).is("external_id", null).select("id, sport, date");
      // 23505 : l'activité a déjà sa ligne (heure corrigée, autre passage). On la met à jour, celle du téléphone reste.
      const { error } = eReprise?.code === "23505" ? await supabase.from("workouts").update(sansVides(payload)).eq("user_id", user.id).eq("external_id", String(payload.external_id)) : { error: eReprise };
      if (error) syncErrors.push(`${String(payload.date ?? "?")} « ${String(payload.title ?? "?")} » : ${error.code ?? "?"} ${error.message}`);
      else if (prise?.length) { freshWorkouts++; synced.workouts++; inserees.push(...(prise as typeof inserees)); }
    }

    // Parallel updates (20 concurrent)
    for (let i = 0; i < toUpdate.length; i += 20) {
      // ⚠️ LE REFUS D'UNE MISE À JOUR SE DIT, comme celui d'une insertion : une séance
      // refusée n'était jamais rafraîchie, sans trace nulle part.
      await Promise.all(toUpdate.slice(i, i + 20).map(({ id, payload }) =>
        supabase.from("workouts").update(sansVides(payload)).eq("id", id)
          .then(({ error }) => {
            if (!error) synced.workouts++;
            else syncErrors.push(`${String(payload.date ?? "?")} « ${String(payload.title ?? "?")} » : ${error.code ?? "?"} ${error.message}`);
          })
      ));
    }
  }

  // ── Sync wellness → 2 batch upserts (HRV + sleep) ──────────
  const validWellness = wellness.filter(d => d.id);

  // Lignes construites par `lib/intervals/wellnessRow`, PARTAGÉ avec le webhook et le
  // cron. ⚠️ Ces écritures partent en LOT : avec l'ancien filtre `!== undefined`, un
  // seul jour sans montre (`hrv: null`, `sleepSecs: null`) glissait une ligne interdite
  // dans le lot et faisait refuser TOUTE la période. Un jour sans mesure ne produit plus
  // de ligne, et un jour avec la seule SDNN (Apple Watch) n'est plus jeté.
  const hrvRows = validWellness
    .map(d => ligneVfc(user.id, d))
    .filter((l): l is NonNullable<typeof l> => l != null)
    .map(l => ({ ...l, notes: "Synced from Intervals.icu" }));

  const sleepRows = validWellness
    .map(d => ligneSommeil(user.id, d))
    .filter((l): l is NonNullable<typeof l> => l != null);

  // Métriques RICHES Garmin (montre) → profil. ⚠️ Le wellness le PLUS RÉCENT est souvent incomplet
  // (la FC repos / VFC se mesurent la nuit) → pour CHAQUE champ on prend la dernière valeur NON nulle.
  // Historique LONG (180 j) dédié : la fenêtre de sync est trop courte pour une vraie tendance VO2max
  // (Garmin ne met à jour la VO2max que ~1×/semaine) et le wellness récent manque souvent la FC repos.
  let histWell: IntervalsWellness[] = validWellness;
  try {
    const histOldest = new Date(Date.now() - 365 * 86400000).toISOString().slice(0, 10);
    const hr = await fetchIntervals(`${BASE}/athlete/${ATHLETE_ID}/wellness?oldest=${histOldest}&newest=${newest}`, { headers: authHeader(API_KEY) });
    if (hr.ok) { const j = await hr.json(); if (Array.isArray(j) && j.length) histWell = (j as IntervalsWellness[]).filter(d => d.id); }
  } catch { /* on garde la fenêtre courte en repli */ }
  const wDesc = [...histWell].sort((a, b) => b.id.localeCompare(a.id)); // plus récent d'abord
  const latestNum = (k: keyof IntervalsWellness): number | null => {
    for (const w of wDesc) { const v = w[k]; if (typeof v === "number" && !Number.isNaN(v)) return v; }
    return null;
  };
  const latestVo2 = latestNum("vo2max");
  const ctlV = latestNum("ctl"), atlV = latestNum("atl"), rampV = latestNum("rampRate");
  const lastRun = (activities as unknown as Array<Record<string, unknown>>).find(a => /run/i.test(String(a.type ?? "")));
  const tpMps = Number(lastRun?.threshold_pace) || 0;
  // Historique VO2max (pour le graphique de tendance), ordre chronologique, ~120 derniers points.
  const vo2maxHistory = wDesc
    .filter(w => typeof w.vo2max === "number" && (w.vo2max as number) > 0)
    .map(w => ({ date: w.id, v: Math.round((w.vo2max as number) * 10) / 10 }))
    .reverse()
    .slice(-120);
  const garminMetrics = {
    vo2max: latestVo2,
    restingHR: latestNum("restingHR"),
    lthr: Number(lastRun?.lthr) || null,
    // La FC max de course appliquée à la séance (réglage intervals.icu, porté par chaque séance
    // Garmin) : la « FC max de la montre » que le coach préfère au pic historique (fcCible).
    maxHR: Number(lastRun?.athlete_max_hr) || null,
    thresholdPaceSecPerKm: tpMps > 0 ? Math.round(1000 / tpMps) : null,
    ctl: ctlV != null ? Math.round(ctlV) : null,
    atl: atlV != null ? Math.round(atlV) : null,
    rampRate: rampV != null ? Math.round(rampV * 10) / 10 : null,
    vo2maxHistory,
    updatedAt: new Date().toISOString(),
  };
  // Même fusion que la synchro serveur (lib/intervals/metriquesGarmin) : si l'historique
  // d'un an n'a pas pu être lu, la fenêtre courte ne doit pas écraser la courbe connue.
  let metriquesAEcrire: ReturnType<typeof fusionnerMetriquesGarmin> | null = null;
  let vo2AEcrire: number | null = null;
  if (aDesMetriques(garminMetrics)) {
    const { data: actuel, error: eMetriques } = await supabase.from("profiles")
      .select("garmin_vo2max, garmin_metrics").eq("id", user.id).maybeSingle();
    if (eMetriques) syncErrors.push(`Métriques montre illisibles : ${eMetriques.code ?? "?"} ${eMetriques.message}`);
    else {
      metriquesAEcrire = fusionnerMetriquesGarmin((actuel as { garmin_metrics?: unknown } | null)?.garmin_metrics, garminMetrics);
      vo2AEcrire = metriquesAEcrire.vo2max;
    }
  }

  await Promise.all([
    // ⚠️ LE RÉSULTAT EST LU. `.then(() => synced.hrv = n)` comptait le lot comme écrit
    // QUEL QUE SOIT le retour : l'écran annonçait « 3 VFC » pendant que la base refusait
    // les trois. Un refus part maintenant dans `errors`, et le compteur reste à 0.
    hrvRows.length > 0
      ? supabase.from("hrv_data").upsert(hrvRows, { onConflict: "user_id,date" })
          .then(({ error }) => {
            if (error) syncErrors.push(`VFC : ${error.code ?? "?"} ${error.message}`);
            else synced.hrv = hrvRows.length;
          })
      : Promise.resolve(),
    sleepRows.length > 0
      ? supabase.from("sleep_data").upsert(sleepRows, { onConflict: "user_id,date" })
          .then(({ error }) => {
            if (error) syncErrors.push(`Sommeil : ${error.code ?? "?"} ${error.message}`);
            else synced.sleep = sleepRows.length;
          })
      : Promise.resolve(),
    // Colonnes ajoutées à la main, chacune dans son `update` : un refus n'empêche pas la
    // synchro, mais il part dans `errors` au lieu de disparaître.
    vo2AEcrire != null
      ? supabase.from("profiles").update({ garmin_vo2max: vo2AEcrire }).eq("id", user.id)
          .then(({ error }) => { if (error) syncErrors.push(`VO2max montre : ${error.code ?? "?"} ${error.message}`); })
      : Promise.resolve(),
    metriquesAEcrire
      ? supabase.from("profiles").update({ garmin_metrics: metriquesAEcrire }).eq("id", user.id)
          .then(({ error }) => { if (error) syncErrors.push(`Métriques montre : ${error.code ?? "?"} ${error.message}`); })
      : Promise.resolve(),
  ]);

  // ── COACH INSTANTANÉ ──────────────────────────────────────────────────────
  // Dès qu'une séance vient d'être importée, on republie le plan des 7 jours dans la
  // foulée. AutoSync appelle cette route au chargement, au retour sur l'onglet et
  // toutes les 2 min : le plan reflète donc la dernière sortie en quelques minutes,
  // sans attendre le cron de la nuit. Best-effort — un échec ici ne casse pas la sync.
  // Position d'entraînement : rafraîchie au maximum une fois par jour depuis la
  // dernière course avec trace GPS. Sert à interroger la météo RÉELLE (la température
  // de la montre est mesurée au poignet, donc peu fiable).
  //
  // Volontairement PAS conditionné à `freshWorkouts` : sinon un athlète qui ne court
  // pas pendant quelques jours n'aurait jamais de position, donc jamais de météo —
  // alors que c'est précisément quand il ne court pas qu'on prépare ses prochains jours.
  {
    try {
      const lastRun = validActivities.find((a) => /run/i.test(String(a.type ?? "")) && a.id);
      if (lastRun?.id) {
        const { refreshAthleteLocation } = await import("@/lib/intervals/location");
        const { createAdminClient: adminFn } = await import("@/lib/supabase/admin");
        await refreshAthleteLocation(adminFn(), {
          userId: user.id, apiKey: API_KEY, activityId: String(lastRun.id),
          lastLocAt: (profile as { last_loc_at?: string | null } | null)?.last_loc_at ?? null,
        });
      }
    } catch { /* best-effort : la synchro n'échoue pas pour une position */ }
  }

  // Performance MESURÉE : courbe d'allure (meilleurs efforts + vitesse critique) et
  // exécution de la dernière séance de qualité. Deux appels réseau supplémentaires,
  // donc au plus une fois par jour.
  {
    try {
      const { refreshPerformance } = await import("@/lib/intervals/performance");
      const prevCurve = ((profile as { pace_curve?: import("@/lib/intervals/performance").PaceCurve | null } | null)?.pace_curve) ?? null;
      const { createAdminClient: adminFn2 } = await import("@/lib/supabase/admin");
      // Dernière séance dure identifiable : intensité élevée ou charge importante.
      const lastQ = validActivities.find((a) =>
        /run/i.test(String(a.type ?? "")) && a.id &&
        ((a.icu_intensity ?? 0) >= 85 || (a.icu_training_load ?? 0) >= 60));
      await refreshPerformance(adminFn2(), {
        userId: user.id, athleteId: ATHLETE_ID, apiKey: API_KEY,
        lastQualityId: lastQ?.id ? String(lastQ.id) : null,
        lastQualityDate: lastQ?.start_date_local ? String(lastQ.start_date_local).slice(0, 10) : null,
        storedAt: prevCurve?.at ?? null,
        previous: prevCurve,
      });
    } catch { /* best-effort : la synchro n'échoue pas pour une analyse */ }
  }

  // ── TRACES GPS ──────────────────────────────────────────────────────────────
  // ⚠️ SANS CE BLOC, LES NOUVELLES SÉANCES N'ONT JAMAIS DE TRACE. L'import initial
  // était un script lancé une fois à la main : les sorties synchronisées ensuite
  // entraient bien en base, mais disparaissaient du survol, de la carte de chaleur et
  // de l'appariement de segments — sans que rien ne le signale. Constaté sur deux
  // sorties (13 et 14 août) absentes du sélecteur de survol.
  //
  // Best-effort et borné : une trace manquante ne doit jamais faire échouer une
  // synchronisation, et le reliquat est repris à la synchro suivante.
  // Traces GPS + replanification : chaîne PARTAGÉE avec le balayage serveur
  // (lib/intervals/syncAndCoach). Les deux chemins en avaient leur propre version, et
  // celle du cron n'importait aucune trace ni ne respectait le garde-fou de 10 min.
  const { createAdminClient } = await import("@/lib/supabase/admin");
  const { importTracksBestEffort, replanIfFresh } = await import("@/lib/intervals/syncAndCoach");
  const admin = createAdminClient();
  // ⚠️ LES REFUS PARTENT AU JOURNAL, comme ceux du webhook et du cron. Ils n'allaient que
  // dans `errors`, que seul l'onglet Sync affiche : AutoSync — l'appelant de loin le plus
  // fréquent — ne les lit pas, et /admin › Bugs ne les voyait jamais.
  if (syncErrors.length) {
    const { journaliserRefus } = await import("@/lib/intervals/refusSynchro");
    await journaliserRefus(admin, { userId: user.id, canal: "navigateur", failures: syncErrors });
  }
  const tracks = await importTracksBestEffort(admin, { userId: user.id, apiKey: API_KEY });
  const { replanned, skipped } = await replanIfFresh(admin, {
    userId: user.id, athleteId: ATHLETE_ID, apiKey: API_KEY, fresh: freshWorkouts,
  });

  return NextResponse.json({
    synced,
    freshWorkouts,
    tracks,
    replanned,
    replanSkipped: skipped,
    // Premium et essai, avec l'accord IA : AutoSync demande l'analyse de ces séances sans attendre un geste.
    aAnalyser: analyseAutoPermise(profile as ProfilAcces, user.app_metadata) ? aAnalyserDOffice(inserees) : [],
    period: { oldest, newest },
    fetched: { activities: activities.length, wellness: wellness.length },
    valid_activities: validActivities.length,
    errors: syncErrors.slice(0, 5),
  });
}

// ─── Helpers ────────────────────────────────────────────────

// L'état physiologique ne se tranche plus ici. `derivePhysiologicalState` le décidait sur
// des seuils ABSOLUS (< 50 ms ou SDNN < 40 → récupération, > 80 → compétition) — et une
// SDNN à `null` passait pour « < 40 » : 14 des 16 jours « récupération » d'un coureur
// dépassaient 50 ms, jusqu'à 106. L'état se calcule à la lecture, face à la base de
// l'athlète dans SA mesure : voir `lib/health/vfc`.

// Le rôle de la séance vient de `lib/intervals/sport` — table UNIQUE (`roleOf`).

// ─── Intervals.icu Types (partial) ─────────────────────────

interface IntervalsActivity {
  id: string;
  name?: string;
  type?: string;
  start_date_local?: string;
  start_date?: string;
  moving_time?: number;
  elapsed_time?: number;
  distance?: number;
  total_elevation_gain?: number;
  total_elevation_loss?: number;
  average_heartrate?: number;
  max_heartrate?: number;
  average_speed?: number;
  average_watts?: number;
  max_watts?: number;
  average_cadence?: number;
  icu_tss?: number;
  icu_training_load?: number;
  trimp?: number;
  icu_intensity?: number;
  average_stride?: number;
  aerobic_te?: number;
  anaerobic_te?: number;
  avg_vertical_oscillation?: number;
  avg_ground_contact_time?: number;
  avg_stride_length?: number;
  decoupling?: number;
  average_vertical_oscillation?: number; average_vertical_ratio?: number;
  icu_hrr?: { hrr?: number } | null;
  average_temp?: number;
  gap?: number;
  icu_hr_zone_times?: number[];
  pace_z1?: number;
  pace_z2?: number;
  pace_z3?: number;
  pace_z4?: number;
  pace_z5?: number;
}

// `| null` : un jour sans mesure arrive avec le champ À null, pas sans champ.
type IntervalsWellness = IcuWellness & {
  id: string;
  vo2max?: number | null;
  restingHR?: number | null;
  ctl?: number | null;
  atl?: number | null;
  rampRate?: number | null;
};
