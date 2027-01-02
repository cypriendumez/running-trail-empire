export const dynamic = "force-dynamic";
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getEffectiveVma } from "@/lib/ai/coachContext";
import { journaliserEchec, journaliserEchecUneFois, causeStable } from "@/lib/journal/echecServeur";
import { createAdminClient } from "@/lib/supabase/admin";
import { estAdmin, appareilRefuse } from "@/lib/admin/acces";
import { refusLectureSante } from "@/lib/admin/lectureSante";
import { COLONNES_VFC, serieVfc } from "@/lib/health/vfc";


// POST /api/admin/client-detail {user_id} — TOUTES les données récentes d'un client.
export async function POST(req: Request) {
  const sb = await createClient();
  const { data: { user } } = await sb.auth.getUser();
  if (!user || !estAdmin(user?.email) || await appareilRefuse(user.id)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const { user_id } = await req.json() as { user_id: string };
  if (!user_id) return NextResponse.json({ error: "user_id requis" }, { status: 400 });

  const admin = createAdminClient();
  // L'accord du coureur, avant toute lecture de ses données (lib/admin/lectureSante).
  const refus = await refusLectureSante(admin, user_id, "/api/admin/client-detail");
  if (refus) return refus;
  const [profile, workouts, hrv, sleep, baseline, plan, vma] = await Promise.all([
    admin.from("profiles").select("full_name,age,weight_kg,height_cm,gender,league,discipline_score,subscription_tier").eq("id", user_id).single(),
    admin.from("workouts").select("title,type,date,distance_km,elevation_gain_m,duration_seconds,avg_hr,max_hr,avg_pace_min_km,avg_cadence_spm,training_effect").eq("user_id", user_id).gte("date", new Date(Date.now() - 60 * 86400000).toISOString().split("T")[0]).order("date", { ascending: false }).limit(120),
    admin.from("hrv_data").select(COLONNES_VFC).eq("user_id", user_id).order("date", { ascending: false }).limit(14),
    admin.from("sleep_data").select("date,total_sleep_min,sleep_score,body_battery_end,deep_sleep_min,rem_sleep_min").eq("user_id", user_id).order("date", { ascending: false }).limit(14),
    admin.from("performance_baselines").select("ftp_watts,max_hr,resting_hr").eq("user_id", user_id).order("tested_at", { ascending: false }).limit(1).maybeSingle(),
    admin.from("training_plans").select("race_date, goal:name").eq("user_id", user_id).eq("is_active", true).order("created_at", { ascending: false }).limit(1).maybeSingle(),
    // LA VMA DE PARTOUT (`getEffectiveVma`, 16/12/2026), pas `vma_kmh` brut : un test périmé, ou « à remesurer »
    // après une coupure, ne part plus à l'IA comme une mesure. `undefined` = lecture en panne (dite telle).
    getEffectiveVma(admin, user_id).catch(async (e: unknown) => { await journaliserEchec(admin, { source: "admin-vma", userId: user_id, message: `VMA illisible : ${causeStable(e)}` }); return undefined; }),
  ]);

  // UNE LECTURE EN PANNE N'EST PAS « RIEN » (02/01/2027) : « Aucune séance » s'affichait pour un coureur qui en a. Chaque partie
  // illisible est nommée, l'écran le dit, et la panne est journalisée.
  const pannes = Object.entries({ profile, workouts, hrv, sleep, baseline, plan }).filter(([, r]) => r.error).map(([partie]) => partie);
  const cause = [profile, workouts, hrv, sleep, baseline, plan].find((r) => r.error)?.error;
  if (cause) await journaliserEchecUneFois(admin, { source: "lecture-editeur", userId: user_id, url: "/api/admin/client-detail", message: `Fiche incomplète (${pannes.join(", ")}) : ${causeStable(cause)}` });

  // UNE mesure de VFC, état face à SA base (lib/health/vfc).
  const vfc = serieVfc((hrv.data ?? []) as { date: string; rmssd: number | null; sdnn: number | null }[]);
  return NextResponse.json({
    profile: profile.data ?? null,
    workouts: workouts.data ?? [],
    hrv: vfc.lignes.map((l) => ({ date: l.date, hrv_ms: l.hrv_ms, physiological_state: l.physiological_state })),
    hrvMetrique: vfc.metrique,
    sleep: sleep.data ?? [],
    baseline: baseline.data ?? null,
    vma: vma ?? null, vmaPanne: vma === undefined,
    plan: plan.data ?? null,
    pannes,
  });
}
