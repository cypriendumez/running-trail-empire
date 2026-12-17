export const dynamic = "force-dynamic";
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getEffectiveVma } from "@/lib/ai/coachContext";
import { journaliserEchec, causeStable } from "@/lib/journal/echecServeur";
import { createAdminClient } from "@/lib/supabase/admin";
import { accordIADuCompte } from "@/lib/ai/accordIA";
import { estAdmin, appareilRefuse } from "@/lib/admin/acces";
import { COLONNES_VFC, precisionMetrique, serieVfc } from "@/lib/health/vfc";

const GEMINI_API_KEY = process.env.GEMINI_API_KEY;
const GEMINI_URL = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent`; // clé dans l'en-tête `x-goog-api-key`, jamais dans l'URL

// POST /api/admin/coach-analyze {user_id} — analyse IA d'un client + séance proposée.
export async function POST(req: Request) {
  const sb = await createClient();
  const { data: { user } } = await sb.auth.getUser();
  if (!user || !estAdmin(user?.email) || await appareilRefuse(user.id)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const { user_id } = await req.json() as { user_id: string };
  if (!user_id) return NextResponse.json({ error: "user_id requis" }, { status: 400 });

  const admin = createAdminClient();
  // Un outil de l'admin n'envoie pas non plus le dossier d'un coureur à Gemini sans son accord IA (06/12/2026).
  if (!(await accordIADuCompte(admin, user_id))) {
    return NextResponse.json({ error: "Ce coureur n'a pas donné son accord pour les textes rédigés par IA : rien n'est envoyé à Gemini." }, { status: 409 });
  }
  const [profileRes, workoutsRes, hrvRes, sleepRes, baselineRes, planRes, memoRes] = await Promise.all([
    admin.from("profiles").select("age,weight_kg,height_cm").eq("id", user_id).single(),
    admin.from("workouts").select("type,date,distance_km,elevation_gain_m,duration_seconds,avg_hr,max_hr,avg_pace_min_km,avg_cadence_spm,tss,stride_length_m").eq("user_id", user_id).order("date", { ascending: false }).limit(25),
    admin.from("hrv_data").select(COLONNES_VFC).eq("user_id", user_id).order("date", { ascending: false }).limit(14),
    admin.from("sleep_data").select("total_sleep_min,sleep_score,body_battery_end").eq("user_id", user_id).order("date", { ascending: false }).limit(1).single(),
    admin.from("performance_baselines").select("max_hr,resting_hr").eq("user_id", user_id).order("tested_at", { ascending: false }).limit(1).single(),
    admin.from("training_plans").select("race_date, goal:name").eq("user_id", user_id).eq("is_active", true).order("created_at", { ascending: false }).limit(1).maybeSingle(),
    admin.from("notifications").select("data,created_at").eq("user_id", user_id).eq("type", "session_ai_analysis").order("created_at", { ascending: false }).limit(3),
  ]);

  // La dernière VFC dans LA mesure de l'athlète, état face à SA base (lib/health/vfc).
  const serie = serieVfc((hrvRes.data ?? []) as { date: string; rmssd: number | null; sdnn: number | null }[]);
  const hrv = serie.lignes[0] ?? null;
  // LA VMA DE PARTOUT (`getEffectiveVma`, 16/12/2026), pas `vma_kmh` brut : un test périmé, ou « à remesurer »
  // après une coupure, ne part plus à l'IA comme une mesure. `undefined` = lecture en panne (dite telle).
  const vmaEff = await getEffectiveVma(admin, user_id).catch(async (e: unknown) => { await journaliserEchec(admin, { source: "admin-vma", userId: user_id, message: `VMA illisible : ${causeStable(e)}` }); return undefined; });
  const p = profileRes.data, w = workoutsRes.data ?? [], sleep = sleepRes.data, base = baselineRes.data, plan = planRes.data;
  const recent = w.filter((x) => new Date(x.date).getTime() > Date.now() - 14 * 86400000);
  const weekKm = w.filter((x) => new Date(x.date).getTime() > Date.now() - 7 * 86400000).reduce((s, x) => s + (x.distance_km ?? 0), 0);
  const km14 = recent.reduce((s, x) => s + (x.distance_km ?? 0), 0);
  const fmtP = (pace?: number) => (pace ? `${Math.floor(pace)}'${String(Math.round((pace % 1) * 60)).padStart(2, "0")}` : "?");
  const sessionsTxt = recent.map((x) => `${x.date} · ${x.type ?? "séance"} : ${x.distance_km ?? "?"} km, allure ${fmtP(x.avg_pace_min_km)}/km, FC ${x.avg_hr ?? "?"}/${x.max_hr ?? "?"}, cadence ${x.avg_cadence_spm ?? "?"} spm, foulée ${x.stride_length_m ?? "?"} m, charge ${x.tss ?? "?"}, D+${x.elevation_gain_m ?? "?"} m`).join("\n  ") || "aucune séance récente";
  const tss14 = recent.reduce((s, x) => s + (x.tss ?? 0), 0);
  const daysToRace = plan?.race_date ? Math.ceil((new Date(plan.race_date).getTime() - Date.now()) / 86400000) : null;
  const memo = (memoRes.data ?? []) as { data?: { date?: string; analysis?: string } }[];
  const memoTxt = memo.length ? memo.map((m) => `- ${m.data?.date ?? "?"} : ${(m.data?.analysis ?? "").replace(/\s+/g, " ").slice(0, 280)}`).join("\n  ") : "aucune pour l'instant";

  // Une IA qui rédige un BROUILLON pour l'éditeur, jamais « le coach » (audit juridique du
  // 30/11/2026). Rien ici n'est écrit chez le coureur : la réponse revient à l'écran admin.
  // ⚠️ NI PRÉNOM NI NOM D'ACTIVITÉ À L'IA (audit App Store, 17/12/2026) : « l'athlète » suffit à
  // l'invite, et le nom libre d'une sortie (« footing avec Julie », « kiné genou ») peut nommer
  // un tiers ou dire la santé. Seul le TYPE de séance part.
  const athlete = "l'athlète";
  const prompt = `Tu es une IA (Gemini, de Google) qui rédige un BROUILLON PRÉCIS pour l'éditeur de Pacevo, à propos de ${athlete}. Tu n'écris jamais au nom d'un humain : ne te présente jamais comme son coach ni comme une personne. Analyse sa charge des 2 dernières semaines et prescris LA séance optimale pour aujourd'hui.

PROFIL : ${p?.age ?? "?"} ans · ${p?.weight_kg ?? "?"} kg · VMA ${(vmaEff === undefined ? "illisible" : vmaEff == null ? "inconnue (à mesurer : aucun test valable ni effort retenu)" : `${vmaEff} km/h`)} · FC max ${base?.max_hr ?? "?"} · FC repos ${base?.resting_hr ?? "?"}
RÉCUPÉRATION : VFC ${hrv ? `${hrv.hrv_ms} ms, ${precisionMetrique(serie.metrique)}, le ${hrv.date} (${hrv.physiological_state} face à sa base)` : "non synchronisée"} · sommeil ${sleep?.sleep_score ?? "non synchronisé"}
CHARGE : ${weekKm.toFixed(0)} km / 7 j · ${km14.toFixed(0)} km / 14 j · ${recent.length} séances · charge cumulée ${tss14.toFixed(0)} TSS / 14 j
COURSE CIBLE : ${daysToRace != null ? `J-${daysToRace}` : "aucune"} ${plan?.goal ? `(objectif : ${plan.goal})` : ""}

SÉANCES DES 14 DERNIERS JOURS :
  ${sessionsTxt}

MÉMOIRE COACH (analyses détaillées de séances déjà envoyées à l'IA — tiens-en compte) :
  ${memoTxt}

CONSIGNES (sois précis et chiffré) :
- Déduis les allures cibles depuis la VMA (endurance ~65-75 % VMA, seuil ~85-90 %, VMA ~100-105 %) et donne-les en min/km.
- Analyse la distribution d'intensité (idéal polarisé 80/20), la progression du volume, et les signaux de fatigue (FC élevée à allure facile, baisse de cadence).
- Adapte la séance à la charge récente et à l'objectif. Si VFC/sommeil non dispo, base-toi sur la charge et les FC.

Réponds UNIQUEMENT en JSON valide :
{"analysis":"3-4 phrases PRÉCISES : charge, distribution d'intensité, fatigue éventuelle, point clé","session":{"title":"nom court","subtitle":"détail chiffré : zone + allure cible en min/km + distance/durée","tags":["2-3 tags courts ex Z2, 12 km, seuil"],"why":"justification précise liée à ses données"}}`;

  try {
    const res = await fetch(GEMINI_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": GEMINI_API_KEY ?? "" },
      body: JSON.stringify({ contents: [{ role: "user", parts: [{ text: prompt }] }], generationConfig: { temperature: 0.7, maxOutputTokens: 800, responseMimeType: "application/json", thinkingConfig: { thinkingBudget: 0 } } }),
    });
    if (!res.ok) return NextResponse.json({ error: res.status === 429 ? "Quota IA atteint" : `IA indisponible (${res.status})` }, { status: 502 });
    const data = await res.json();
    const text = data.candidates?.[0]?.content?.parts?.[0]?.text ?? "";
    const m = text.match(/\{[\s\S]*\}/);
    if (!m) return NextResponse.json({ error: "Réponse IA illisible" }, { status: 502 });
    const parsed = JSON.parse(m[0]);
    return NextResponse.json({
      analysis: String(parsed.analysis ?? "").slice(0, 400),
      session: {
        title: String(parsed.session?.title ?? "").slice(0, 60),
        subtitle: String(parsed.session?.subtitle ?? "").slice(0, 120),
        tags: Array.isArray(parsed.session?.tags) ? parsed.session.tags.slice(0, 3).map((t: unknown) => String(t).slice(0, 16)) : [],
        why: String(parsed.session?.why ?? "").slice(0, 160),
      },
    });
  } catch (e) {
    return NextResponse.json({ error: `Erreur IA: ${(e as Error).message}` }, { status: 502 });
  }
}
