export const dynamic = "force-dynamic";
import { inviteSeanceDuJour } from "@/lib/ai/missionSeance";
import { TYPE_APTITUDE, lireAptitude, avisAttenduAvecProfil } from "@/lib/health/aptitude";
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { exigeAcces } from "@/lib/billing/guard";
import { COLONNES_ACCES, profilPeut, lectureDuCoach } from "@/lib/billing/access";
import { createAdminClient } from "@/lib/supabase/admin";
import { buildAthleteContext } from "@/lib/ai/coachContext";
import { COLONNES_VFC, serieVfc } from "@/lib/health/vfc";
import { generateContent } from "@/lib/ai/gemini";
import { refusSansAccordIA } from "@/lib/ai/accordIA";
import { textesIAEnPause } from "@/lib/ai/pauseIA";
import { journaliserEchec, journaliserEchecUneFois, causeStable } from "@/lib/journal/echecServeur";
import {
  SESSION_CACHE_TYPE, PROFILE_FINGERPRINT_COLUMNS, fingerprint, isCacheUsable,
  type SessionSignals, type AiSession,
} from "@/lib/ai/sessionCache";
import { cookies } from "next/headers";
import { langueDuCompte } from "@/lib/i18n/serverLang";
import { aujourdhui, fuseauOuDefaut, formatDateCivile } from "@/lib/time/fuseau";

/**
 * Séance-clé du jour proposée par l'IA.
 *
 * Déroulé en deux temps, et l'ordre compte : on lit d'ABORD les signaux qui décident
 * la séance (7 petites requêtes indexées) et on rend la réponse mémorisée si rien n'a
 * bougé. Le contexte coach complet n'est construit qu'en cas de besoin réel — il coûte
 * une quinzaine de requêtes ET un appel à l'API météo, tout ça pour alimenter un
 * appel Gemini qu'on cherche justement à éviter.
 */
export async function POST() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  // ── VERROU D'ABONNEMENT ──────────────────────────────────────────────────
  // Cette route fait PARLER un modèle : c'est exactement ce que la formule Complet
  // facture, parce que c'est la seule partie du produit dont le coût grandit avec
  // le nombre d'athlètes. Masquer le bouton côté interface ne suffirait pas — la
  // route resterait appelable à la main, et c'est l'appel qui coûte.
  // Ce premier contrôle ne COMPTE rien : la séance mémorisée se ressert sans coûter d'échange.
  // Textes IA en pause (lib/ai/pauseIA) : dit AVANT l'abonnement et le compteur du jour. Rien à débloquer, rien à décompter.
  const pause = textesIAEnPause() ? refusSansAccordIA(user.app_metadata) : null;
  if (pause) return pause;

  const refus = await exigeAcces(supabase, user.id, "ia", { compter: false });
  if (refus) return refus.reponse;

  // Aucune donnée vers Gemini sans l'accord santé ET l'accord IA (lib/ai/accordIA, 06/12/2026).
  const sansAccord = refusSansAccordIA(user.app_metadata);
  if (sansAccord) return sansAccord;

  // ⚠️ AVIS MÉDICAL ATTENDU (questionnaire d'aptitude, Santé lot 3) : aucune séance proposée par le
  // modèle — il pourrait prescrire de l'intensité à un coureur qui a signalé un symptôme cardiaque.
  // Lecture en panne : même refus (dans le doute, rien).
  // Avec le profil : « Antécédent cardiaque » ou « Hypertension » déclarée vaut une situation cochée (23/12/2026).
  const [{ data: lignesApt, error: eApt }, { data: profilSante, error: eSante }] = await Promise.all([
    supabase.from("notifications").select("data")
      .eq("user_id", user.id).eq("type", TYPE_APTITUDE).order("created_at", { ascending: false }).limit(1),
    supabase.from("profiles").select("health_conditions").eq("id", user.id).maybeSingle(),
  ]);
  if (eApt || eSante) await journaliserEchecUneFois(null, { source: "seance-ia", userId: user.id, url: "/api/ai/session", message: `Santé illisible, aucune séance proposée : ${eApt ? "questionnaire" : "profil"} (${(eApt ?? eSante)?.code ?? "?"})` });
  if (eApt || eSante || avisAttenduAvecProfil(lireAptitude(((lignesApt ?? []) as { data?: unknown }[])[0]?.data), (profilSante as { health_conditions?: unknown } | null)?.health_conditions)) {
    return NextResponse.json({ session: null, motif: "aptitude" });
  }

  // Le jour CIVIL du coureur (cookie `pacevo_tz`, comme le tableau de bord), pas l'horloge UTC du
  // serveur : à 0 h 30 à Paris, l'invite disait encore « mardi » pour la séance de mercredi.
  const day = aujourdhui(fuseauOuDefaut(decodeURIComponent((await cookies()).get("pacevo_tz")?.value ?? "")));
  // La langue du compte : la séance est écrite dans cette langue, et entre dans l'empreinte du cache.
  const { lang, profilLu } = await langueDuCompte(supabase, user.id);

  // ── 1. Signaux + entrée mémorisée, en parallèle ───────────────────────────────
  const [profileRow, workoutRow, hrvRow, sleepRow, objectiveRow, baselineRow, cacheRow, accesRow] = await Promise.all([
    supabase.from("profiles").select(PROFILE_FINGERPRINT_COLUMNS.join(",")).eq("id", user.id).maybeSingle(),
    // `count: exact` + la dernière date : une séance importée fait bouger l'un des deux au
    // moins. Une simple RETOUCHE d'une séance déjà là (même date, même compte) ne périme
    // rien — c'est assumé : elle ne change pas la charge sur laquelle se cale le conseil.
    supabase.from("workouts").select("date", { count: "exact" }).eq("user_id", user.id).order("date", { ascending: false }).limit(1),
    // 14 lignes et non une : la DERNIÈRE mesure n'a de sens que dans LA mesure de l'athlète
    // (rMSSD, ou SDNN d'Apple Watch) — celle que lira le coach (lib/health/vfc).
    supabase.from("hrv_data").select(COLONNES_VFC).eq("user_id", user.id).order("date", { ascending: false }).limit(14),
    supabase.from("sleep_data").select("date,sleep_score").eq("user_id", user.id).order("date", { ascending: false }).limit(1).maybeSingle(),
    supabase.from("notifications").select("data").eq("user_id", user.id).eq("type", "race_objective").order("created_at", { ascending: false }).limit(1).maybeSingle(),
    supabase.from("performance_baselines").select("tested_at").eq("user_id", user.id).order("tested_at", { ascending: false }).limit(1).maybeSingle(),
    // Volontairement `limit(1)` et non `maybeSingle()` : deux appareils qui ouvrent le
    // tableau de bord en même temps peuvent insérer deux lignes avant que l'une soit
    // visible de l'autre. `maybeSingle()` échouerait alors DÉFINITIVEMENT sur « plusieurs
    // lignes », et le cache serait cassé pour de bon. Là, on garde simplement la plus
    // récente et la mise à jour suivante réécrit celle-là.
    supabase.from("notifications").select("id,data").eq("user_id", user.id).eq("type", SESSION_CACHE_TYPE)
      .order("created_at", { ascending: false }).limit(1),
    // Le palier, dans le MÊME lot que le reste : pas un aller-retour de plus.
    supabase.from("profiles").select(COLONNES_ACCES).eq("id", user.id).maybeSingle(),
  ]);
  const acces = accesRow.data as Parameters<typeof profilPeut>[0];
  const cached = (cacheRow.data?.[0] ?? null) as { id?: string; data?: unknown } | null;

  const derniereVfc = serieVfc((hrvRow.data ?? []) as { date: string; rmssd: number | null; sdnn: number | null }[]).lignes[0] ?? null;
  const signals: SessionSignals = {
    day,
    lastWorkoutDate: (workoutRow.data?.[0] as { date?: string } | undefined)?.date ?? null,
    workoutCount: workoutRow.count ?? 0,
    lastHrvDate: derniereVfc?.date ?? null,
    lastHrvMs: derniereVfc?.hrv_ms ?? null,
    lastSleepDate: (sleepRow.data as { date?: string } | null)?.date ?? null,
    lastSleepScore: (sleepRow.data as { sleep_score?: number } | null)?.sleep_score ?? null,
    objective: (objectiveRow.data as { data?: unknown } | null)?.data ?? null,
    baselineTestedAt: (baselineRow.data as { tested_at?: string } | null)?.tested_at ?? null,
    profile: (profileRow.data as Record<string, unknown> | null) ?? null,
    lang,
  };
  const fp = fingerprint(signals);

  const entry = cached?.data as { day?: string; fp?: string; session?: AiSession } | null | undefined;
  if (isCacheUsable(entry, day, fp)) {
    return NextResponse.json({ session: entry.session, cached: true });
  }

  // ── 2. Rien de mémorisé d'utilisable : on paie l'appel ────────────────────────
  // ⚠️ L'ÉCHANGE EST DÉCOMPTÉ ICI, PAS AVANT LA MÉMOIRE (25/12/2026) : chaque ouverture du tableau de
  // bord en retirait un, même pour resservir une séance déjà écrite.
  const plafond = await exigeAcces(supabase, user.id, "ia");
  if (plafond) return plafond.reponse;
  // La MÊME lecture que le plan (`lectureDuCoach`) : Starter ne lit ni la VFC, ni la dérive
  // cardiaque, ni la foulée — une séance du jour tirée de signaux que son plan ignore le
  // contredirait.
  // Le contexte refuse de se bâtir sur des douleurs illisibles (relecture du 10/11/2026) : la
  // cause part dans `error_logs` et l'écran reçoit une erreur, jamais une séance dure inventée.
  let ctx: Awaited<ReturnType<typeof buildAthleteContext>>;
  try {
    ctx = await buildAthleteContext(supabase, user.id, lectureDuCoach(acces));
  } catch (e) {
    await journaliserEchecUneFois(null, { source: "seance-ia", userId: user.id, url: "/api/ai/session", message: `Contexte du coach impossible : ${causeStable(e)}` });
    return NextResponse.json({ error: "Séance du jour indisponible pour le moment, réessaie dans un instant." }, { status: 503 });
  }
  // Le nom du jour, écrit en français comme le reste de l'invite, mais du jour CIVIL du coureur.
  const jour = formatDateCivile(day, "fr", { weekday: "long" });

  const prompt = inviteSeanceDuJour(ctx, jour, lang);

  try {
    // Passe par la chaîne de repli commune : la route appelait `gemini-2.5-flash` en dur,
    // donc sans bascule vers `flash-lite`. Les quotas étant comptés PAR MODÈLE, elle se
    // privait de la moitié de la capacité disponible dès que le premier modèle saturait.
    const res = await generateContent(
      [{ role: "user", parts: [{ text: prompt }] }],
      {
        temperature: 0.8,
        // ⚠️ « Analyses longues et détaillées » était annoncé sous Premium dans les cinq
        // langues, et n'existait NULLE PART dans le code : les deux formules payantes
        // recevaient exactement la même analyse. C'est ici que la promesse devient vraie.
        // La longueur du texte est le seul levier honnête — on ne dégrade pas la
        // PERTINENCE d'une analyse selon ce qu'on paie, on en donne plus ou moins.
        maxOutputTokens: profilPeut(acces, "analyse_complete") ? 600 : 380,
        responseMimeType: "application/json",
        thinkingConfig: { thinkingBudget: 0 },
      },
    );
    if (!res.ok) {
      return NextResponse.json(
        { error: res.status === 429 ? "Quota IA atteint" : `IA indisponible (${res.status})` },
        { status: 502 },
      );
    }
    const m = res.text.match(/\{[\s\S]*\}/);
    if (!m) return NextResponse.json({ error: "Réponse IA illisible" }, { status: 502 });
    const parsed = JSON.parse(m[0]);
    if (!parsed.title || !Array.isArray(parsed.tags)) return NextResponse.json({ error: "Format IA invalide" }, { status: 502 });
    const session: AiSession = {
      title: String(parsed.title).slice(0, 60),
      subtitle: String(parsed.subtitle ?? "").slice(0, 140),
      tags: parsed.tags.slice(0, 3).map((t: unknown) => String(t).slice(0, 16)),
      why: String(parsed.why ?? "").slice(0, 170),
    };

    // ── 3. Mémorisation (une seule ligne par athlète, réécrite) ─────────────────
    // `read: true` : cette ligne est de l'état, pas une notification. La cloche ne
    // compte que les `coach_message` non lus, mais autant ne pas compter dessus.
    const payload = { day, fp, session, at: new Date().toISOString() };
    const admin = createAdminClient();
    const existingId = cached?.id;
    // ⚠️ CETTE LIGNE EST UN CACHE, ET UN CACHE QUI NE S'ÉCRIT PAS COÛTE CHER ICI. Son
    // échec n'était pas lu : la séance est rendue à l'athlète, rien n'est mémorisé, et
    // le prochain affichage du tableau de bord repart interroger Gemini. Le quota
    // gratuit ne tolère que vingt requêtes par jour — quelques rafraîchissements de
    // page suffisent à l'épuiser, pour toute l'application.
    // Profil illisible (`profilLu: false`) : la langue est un repli de passage, la séance n'est pas
    // mémorisée — elle aurait été resservie toute la journée dans la mauvaise langue.
    const { error: eCache } = !profilLu ? { error: null } : existingId
      ? await admin.from("notifications").update({ data: payload }).eq("id", existingId)
      : await admin.from("notifications").insert({
          user_id: user.id, type: SESSION_CACHE_TYPE, title: "Séance IA du jour", body: "", read: true, data: payload,
        });
    // La réponse est `ok` : sans journal, ce coût caché (quota Gemini repayé) n'existait pour personne.
    if (eCache) {
      console.error("[séance IA] cache non écrit, la séance sera regénérée :", eCache.message);
      await journaliserEchec(admin, { source: "seance-ia", userId: user.id, url: "/api/ai/session", message: `Cache de la séance IA non écrit, quota repayé au prochain affichage : ${eCache.code ?? "?"} ${causeStable(eCache)}` });
    }

    return NextResponse.json({ session });
  } catch (e) {
    // ⚠️ JAMAIS le message brut de Gemini À L'ÉCRAN (16/12/2026) : il part dans error_logs.
    // Une ligne par cause et par jour : un quota épuisé repasse à chaque affichage du tableau de bord.
    await journaliserEchecUneFois(null, { source: "seance-ia", userId: user.id, url: "/api/ai/session", message: `Séance IA non générée : ${causeStable(e)}` });
    return NextResponse.json({ error: "Séance du jour indisponible pour le moment. Réessaie dans un instant.", code: "lecture" }, { status: 502 });
  }
}
