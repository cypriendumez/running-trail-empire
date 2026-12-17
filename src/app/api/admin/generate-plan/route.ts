export const dynamic = "force-dynamic";
import { fetchIntervals } from "@/lib/intervals/limite";
import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { buildAthleteContext } from "@/lib/ai/coachContext";
import { contexteSansPrenom } from "@/lib/ai/sansPrenom";
import { getEffectiveVma } from "@/lib/ai/coachContext";
import { journaliserEchec, causeStable } from "@/lib/journal/echecServeur";
import { createAdminClient } from "@/lib/supabase/admin";
import { accordIADuCompte } from "@/lib/ai/accordIA";
import { estAdmin, appareilRefuse } from "@/lib/admin/acces";
import { serieVfc } from "@/lib/health/vfc";
import { enteteIntervals } from "@/lib/intervals/auth";
import { mentionPlanIaEnvoye } from "@/lib/ai/mentionIa";

const GEMINI_KEY = process.env.GEMINI_API_KEY;
// gemini-2.5-flash = free tier, gemini-2.5-flash = requires billing
const GEMINI_URL = (model: string = "gemini-2.5-flash") =>
  `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`; // clé dans l'en-tête `x-goog-api-key`, jamais dans l'URL
const ICU_BASE = "https://intervals.icu/api/v1";

function icuAuth(apiKey: string) {
  return enteteIntervals(apiKey);
}

export async function POST(req: NextRequest) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user || !estAdmin(user?.email) || await appareilRefuse(user.id)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { user_id, sessions = 5, planType = "semaine", coachNote = "" } = await req.json().catch(() => ({}));
  if (!user_id) return NextResponse.json({ error: "user_id requis" }, { status: 400 });
  if (!GEMINI_KEY) return NextResponse.json({ error: "GEMINI_API_KEY manquant dans Railway" }, { status: 503 });

  const admin = createAdminClient();
  // Un outil de l'admin n'envoie pas non plus le dossier d'un coureur à Gemini sans son accord IA (06/12/2026).
  if (!(await accordIADuCompte(admin, user_id))) {
    return NextResponse.json({ error: "Ce coureur n'a pas donné son accord pour les textes rédigés par IA : rien n'est envoyé à Gemini." }, { status: 409 });
  }

  // Fetch profile + baseline from Supabase
  const [profileRes, baselineRes, objRes] = await Promise.all([
    admin.from("profiles").select("*").eq("id", user_id).single(),
    admin.from("performance_baselines").select("*").eq("user_id", user_id).order("tested_at", { ascending: false }).limit(1).single(),
    admin.from("notifications").select("data").eq("user_id", user_id).eq("type", "race_objective").order("created_at", { ascending: false }).limit(1).maybeSingle(),
  ]);

  const profile = profileRes.data;
  const baseline = baselineRes.data;
  // LA VMA DE PARTOUT (`getEffectiveVma`, 16/12/2026), pas `vma_kmh` brut : un test périmé, ou « à remesurer »
  // après une coupure, ne part plus à l'IA comme une mesure. `undefined` = lecture en panne (dite telle).
  const vmaEff = await getEffectiveVma(admin, user_id).catch(async (e: unknown) => { await journaliserEchec(admin, { source: "admin-vma", userId: user_id, message: `VMA illisible : ${causeStable(e)}` }); return undefined; });
  const objective = objRes.data?.data as { race?: string; distanceKm?: number; raceDate?: string; targetTime?: string; targetPace?: string } | null;
  const daysToRace = objective?.raceDate ? Math.ceil((new Date(objective.raceDate + "T00:00:00").getTime() - Date.now()) / 86400000) : null;
  const objTxt = objective
    ? `${objective.race} — ${objective.distanceKm} km le ${objective.raceDate} (J-${daysToRace}), temps visé ${objective.targetTime}, allure cible ${objective.targetPace}`
    : "aucun objectif de course → viser une PROGRESSION GLOBALE selon profil, historique et récupération";

  // ── Fetch directly from Intervals.icu if credentials available ──
  const athleteId = profile?.intervals_athlete_id;
  const apiKey = profile?.intervals_api_key;

  let icuActivities: unknown[] = [];
  let icuWellness: unknown[] = [];
  let icuSource = false;

  if (athleteId && apiKey) {
    const oldest = new Date(Date.now() - 90 * 24 * 60 * 60 * 1000).toISOString().split("T")[0];
    const newest = new Date().toISOString().split("T")[0];

    const [actRes, wellRes] = await Promise.all([
      fetchIntervals(`${ICU_BASE}/athlete/${athleteId}/activities?oldest=${oldest}&newest=${newest}`, {
        headers: { Authorization: icuAuth(apiKey) },
      }),
      fetchIntervals(`${ICU_BASE}/athlete/${athleteId}/wellness?oldest=${oldest}&newest=${newest}`, {
        headers: { Authorization: icuAuth(apiKey) },
      }),
    ]);

    if (actRes.ok) {
      const all: unknown[] = await actRes.json();
      // Keep only last N sessions
      icuActivities = all.slice(0, sessions).map((a: any) => ({
        date: a.start_date_local?.split("T")[0],
        type: a.type,
        distance_km: a.distance ? +(a.distance / 1000).toFixed(2) : null,
        duration_min: a.moving_time ? Math.round(a.moving_time / 60) : null,
        elevation_m: a.total_elevation_gain ?? null,
        avg_hr: a.average_heartrate ?? null,
        max_hr: a.max_heartrate ?? null,
        avg_pace_min_km: a.average_speed ? +(60 / (a.average_speed * 3.6)).toFixed(2) : null,
        tss: a.icu_tss ?? null,
        training_effect: a.aerobic_te ?? null,
        cadence: a.average_cadence ? Math.round(a.average_cadence * 2) : null,
        power_avg: a.average_watts ?? null,
        vertical_osc: a.avg_vertical_oscillation ?? null,
        ground_contact: a.avg_ground_contact_time ?? null,
      }));
      icuSource = true;
    }

    if (wellRes.ok) {
      const wellAll: unknown[] = await wellRes.json();
      icuWellness = wellAll.slice(0, sessions * 2).map((w: any) => ({
        date: w.id,
        hrv: w.hrv ?? null,
        hrv_sdnn: w.hrvSDNN ?? null,
        sleep_hours: w.sleepSecs ? +(w.sleepSecs / 3600).toFixed(1) : null,
        sleep_score: w.sleepScore ?? null,
        // Noms du modèle `Wellness` de l'API : ni `avgSpo2` ni Body Battery n'y existent (12/10/2026).
        spo2: w.spO2 ?? null,
        resting_hr: w.restingHR ?? null,
        form: w.form ?? null,
        fatigue: w.atl ?? null,
        fitness: w.ctl ?? null,
      }));
    }
  }

  // Fallback: Supabase data if no Intervals.icu
  let fallbackWorkouts: unknown[] = [];
  let fallbackHrv: unknown[] = [];
  let fallbackSleep: unknown[] = [];

  if (!icuSource) {
    const [wRes, hRes, sRes] = await Promise.all([
      admin.from("workouts").select("*").eq("user_id", user_id).order("date", { ascending: false }).limit(sessions),
      admin.from("hrv_data").select("*").eq("user_id", user_id).order("date", { ascending: false }).limit(sessions * 2),
      admin.from("sleep_data").select("*").eq("user_id", user_id).order("date", { ascending: false }).limit(sessions * 2),
    ]);
    fallbackWorkouts = (wRes.data ?? []).map((w: any) => ({
      date: w.date, type: w.type,
      distance_km: w.distance_km,
      duration_min: Math.round((w.duration_seconds ?? 0) / 60),
      elevation_m: w.elevation_gain_m,
      avg_hr: w.avg_hr, tss: w.tss,
    }));
    // UNE mesure de VFC, état face à SA base (lib/health/vfc) — jamais `hrv_ms` brut.
    const serie = serieVfc((hRes.data ?? []) as { date: string; rmssd: number | null; sdnn: number | null }[]);
    fallbackHrv = serie.lignes.map((h) => ({ date: h.date, hrv: h.hrv_ms, mesure: serie.metrique, state: h.physiological_state }));
    fallbackSleep = (sRes.data ?? []).map((s: any) => ({ date: s.date, sleep_hours: s.total_sleep_min ? +(s.total_sleep_min / 60).toFixed(1) : null, score: s.sleep_score, body_battery: s.body_battery_end }));
  }

  const recentDates = (icuSource ? icuActivities : fallbackWorkouts).map((a) => (a as { date?: string }).date).filter((d): d is string => !!d).sort().reverse();
  const daysSinceLast = recentDates[0] ? Math.floor((Date.now() - new Date(recentDates[0]).getTime()) / 86400000) : null;
  const restDays7 = Math.max(0, 7 - new Set(recentDates.filter((d) => Date.now() - new Date(d).getTime() <= 7 * 86400000)).size);

  // ⚠️ NI PRÉNOM NI NOM D'ACTIVITÉ À L'IA (audit App Store, 17/12/2026) : « l'athlète » suffit à
  // l'invite, et le nom libre d'une sortie (« footing avec Julie », « kiné genou ») peut nommer
  // un tiers ou dire la santé. Seul le TYPE de séance part.
  const athleteData = {
    data_source: icuSource ? "intervals.icu (temps réel)" : "supabase (synchronisé)",
    objectif_course: objTxt,
    repos: { jours_depuis_derniere_seance: daysSinceLast, jours_sans_courir_7j: restDays7 },
    profile: {
      age: profile?.age,
      gender: profile?.gender,
      weight_kg: profile?.weight_kg,
      mode: profile?.mode,
      vma_kmh: vmaEff === undefined ? "illisible" : vmaEff,
      max_hr: baseline?.max_hr,
      resting_hr: baseline?.resting_hr,
    },
    sessions_count: icuSource ? icuActivities.length : fallbackWorkouts.length,
    activities: icuSource ? icuActivities : fallbackWorkouts,
    wellness: icuSource ? icuWellness : [...fallbackHrv, ...fallbackSleep],
  };

  // Cerveau coach complet (tendances, forme de course, sommeil, cycle, palette de séances).
  const ctx = await buildAthleteContext(admin as unknown as Parameters<typeof buildAthleteContext>[0], user_id).catch(() => null);

  // AVANT le premier appel à Gemini (relecteur K, 6e tour : l'analyse consommait du quota pour rien).
  // Coureur sous cadre de santé (lib/coach/cadreSante, 20/11/2026) : cette invite prescrit de la qualité (« un
  // objectif chrono EXIGE de la qualité », « ne propose JAMAIS une semaine quasi 100 % footing »). Pas de plan
  // rédigé par l'IA : le plan du coach, qui applique le cadre, s'applique.
  // Contexte illisible : on ne sait pas s'il a un cadre — dans le doute, rien (@HeadCoach, 20/11/2026).
  if (!ctx) return NextResponse.json({ error: "Contexte du coureur illisible : pas de plan rédigé par l'IA, réessaie dans un instant." }, { status: 503 });
  if (ctx.cadreSante) return NextResponse.json({ error: "Coureur sous cadre de santé : pas de plan rédigé par l'IA, le plan du coach s'applique." }, { status: 409 });

  // Step 1 — Gemini Flash: analysis
  const analysisRes = await fetch(GEMINI_URL("gemini-2.5-flash"), {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": GEMINI_KEY ?? "" },
    body: JSON.stringify({
      contents: [{ role: "user", parts: [{ text: `Analyse les données d'entraînement de cet athlète (source: ${athleteData.data_source}) et génère un rapport JSON.\n\nDONNÉES COMPLÈTES:\n${JSON.stringify(athleteData, null, 2)}\n\nRéponds UNIQUEMENT en JSON valide:\n{"summary":"Synthèse 2 phrases précises avec chiffres","training_load":"low|moderate|high|very_high","recovery_status":"recovered|adequate|fatigued|overreached","hrv_trend":"improving|stable|declining","fitness_trend":"improving|stable|declining","strengths":["point fort précis"],"areas_to_improve":["point précis"],"risk_flags":[],"next_week_recommendation":"recommandation précise"}` }] }],
      generationConfig: { temperature: 0.2, maxOutputTokens: 1200, responseMimeType: "application/json" },
    }),
  });

  if (!analysisRes.ok) {
    const errText = await analysisRes.text();
    return NextResponse.json({ error: `Gemini error ${analysisRes.status}: ${errText.slice(0, 300)}` }, { status: 502 });
  }

  const analysisData = await analysisRes.json();
  const rawText = analysisData.candidates?.[0]?.content?.parts?.[0]?.text ?? "{}";
  let analysis: Record<string, unknown> = {};
  try { analysis = JSON.parse(rawText); } catch { const m = rawText.match(/\{[\s\S]*\}/); if (m) try { analysis = JSON.parse(m[0]); } catch {} }

  // Step 2 — Gemini: coaching plan
  const planRes = await fetch(GEMINI_URL("gemini-2.5-flash"), {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": GEMINI_KEY ?? "" },
    body: JSON.stringify({
      contents: [{ role: "user", parts: [{ text: `Tu es une IA (Gemini, de Google) qui rédige un BROUILLON de plan "${planType}" pour l'athlète, que l'éditeur de Pacevo enverra. Tu n'écris jamais au nom d'un humain : ne te présente jamais comme un coach, un entraîneur ou une personne. Tu appliques les connaissances d'un entraîneur de trail chevronné.\n\nANALYSE (basée sur données ${athleteData.data_source}):\n${JSON.stringify(analysis, null, 2)}\n\nPROFIL:\n- VMA: ${(vmaEff === undefined ? "illisible" : vmaEff == null ? "inconnue (à mesurer : aucun test valable ni effort retenu)" : `${vmaEff} km/h`)} | FC max: ${baseline?.max_hr ?? "?"}bpm | FC repos: ${baseline?.resting_hr ?? "?"}bpm | Mode: ${profile?.mode}${coachNote ? `\n\nNOTE DE L'ÉDITEUR: ${coachNote}` : ""}\n\n🎯 OBJECTIF: ${objTxt}\n→ S'il y a une course cible : ajuste CHAQUE séance vers elle (allure/distance spécifiques, terrain) et affûtage si elle approche. SINON : progression GLOBALE (base aérobie + VMA/seuil progressifs) selon le profil, l'historique et la récupération.\n→ RESPECTE la « STRUCTURE CIBLE DE LA SEMAINE » du contexte (le NOMBRE de séances de qualité indiqué). Le 80/20 est une répartition du VOLUME (temps), PAS du nombre de séances : un objectif chrono garde ≥ 2 séances de qualité spécifique/semaine (VMA + seuil/allure objectif). Ne propose JAMAIS une semaine quasi 100 % footing — ça sous-entraîne. 3-8 j sans courir ≠ désentraînement : 1 footing de reprise puis on enchaîne la qualité.\n\n⏸️ REPOS RÉCENT: ${daysSinceLast ?? "?"} j depuis la dernière séance, ${restDays7} j sans courir sur 7j${daysSinceLast != null && daysSinceLast >= 3 ? " → REPRISE progressive, pas de grosse séance d'emblée" : ""}.${ctx ? `\n\nCONTEXTE APPROFONDI (analyse-le pour personnaliser, pioche dans la palette) :\n${contexteSansPrenom(ctx.text)}` : ""}\n\nSTRUCTURE OBLIGATOIRE:\n**Bilan** : 2-3 phrases sur les séances analysées (cite des chiffres réels)\n**Plan semaine — "${planType}"** :\n- Lundi : [type] [durée] [intensité] [allure/FC cible]\n- Mardi : ...\n- (tous les jours)\n**Point clé** : 1 conseil technique prioritaire\n\nTon : direct et exigeant, sans jamais te faire passer pour une personne ni pour un coach. 300 mots max.` }] }],
      generationConfig: { temperature: 0.6, maxOutputTokens: 1200 },
    }),
  });

  const planData = await planRes.json();
  const brouillon = String(planData.candidates?.[0]?.content?.parts?.[0]?.text ?? "").trim();
  // ⚠️ L'INVITE DEMANDAIT DE TAIRE L'IA (audit juridique du 30/11/2026), et ce plan est fait
  // pour partir chez le coureur par e-mail (`send-email`). Il porte désormais la mention
  // « proposé par IA, envoyé par l'éditeur », dans la MÊME langue que le plan : l'invite est
  // en français et le plan revient en français (relecture du 30/11/2026 : une mention
  // allemande sous un plan français). Rien n'impose sa lecture avant l'envoi : la mention
  // n'affirme donc aucune relecture.
  const plan = brouillon ? `${brouillon}\n\n— ${mentionPlanIaEnvoye("fr")}` : "";

  return NextResponse.json({
    gemini: analysis,
    plan,
    sessions_analyzed: athleteData.sessions_count,
    data_source: athleteData.data_source,
    icu_connected: icuSource,
    raw_activities: athleteData.activities,
    raw_wellness: icuSource ? icuWellness.slice(0, 7) : [],
  });
}
