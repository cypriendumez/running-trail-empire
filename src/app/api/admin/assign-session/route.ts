export const dynamic = "force-dynamic";
import { pilotageSensation } from "@/lib/health/effortMaximal";
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { pushIntervalsWorkout, buildWorkoutDescription, fcMaxMontre, ensureRunThresholdPace, litMontre } from "@/lib/watch/intervals";
import { avecFcMaxMontre } from "@/lib/coach/fcCible";
import { ciblesFcPour } from "@/lib/coach/ciblesFcServeur";
import { getEffectiveVma } from "@/lib/ai/coachContext";
import { estAdmin, appareilRefuse } from "@/lib/admin/acces";
import { refusEnvoiSuspendu } from "@/lib/admin/envoiSuspendu";
import { identifiantsDe } from "@/lib/intervals/identifiants";
import { envoyerSeancesEditeur } from "@/lib/garmin/envoiDirect";
import { aujourdhui, FUSEAU_DEFAUT } from "@/lib/time/fuseau";
import { mentionPlanIa } from "@/lib/ai/mentionIa";


// POST /api/admin/assign-session — le coach pousse la « séance du jour » à un client.
// Stockée comme notification (type=coach_session) → lue par le dashboard du client.
export async function POST(req: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user || !estAdmin(user?.email) || await appareilRefuse(user.id)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const { user_id, title, subtitle, tags, why, ia } = await req.json() as {
    user_id: string; title: string; subtitle?: string; tags?: string[]; why?: string; ia?: boolean;
  };
  if (!user_id || !title?.trim()) return NextResponse.json({ error: "user_id et title requis" }, { status: 400 });

  const today = aujourdhui(FUSEAU_DEFAUT);
  const admin = createAdminClient();
  // Course suspendue en attendant un avis : rien n'est effacé, publié ni envoyé (lib/admin/envoiSuspendu).
  const refus = await refusEnvoiSuspendu(admin, user_id, "/api/admin/assign-session");
  if (refus) return refus;
  // `ia: true` = séance PROPOSÉE par le modèle : mention dans la langue du coureur, comme
  // `publish-plan` (règlement IA, art. 50). Langue illisible → français, jamais sans mention.
  let marqueIa: { ia: true; mention: string } | null = null;
  if (ia === true) {
    const { data: pl } = await admin.from("profiles").select("preferred_language").eq("id", user_id).maybeSingle();
    marqueIa = { ia: true, mention: mentionPlanIa((pl as { preferred_language?: string | null } | null)?.preferred_language) };
  }
  const { error } = await admin.from("notifications").insert({
    user_id,
    type: "coach_session",
    title: title.trim(),
    body: subtitle ?? "",
    data: {
      from: "coach",
      date: today,
      subtitle: subtitle ?? "",
      tags: Array.isArray(tags) ? tags.slice(0, 4).map((t) => String(t).slice(0, 16)) : [],
      why: why ?? "",
      ...(marqueIa ?? {}),
    },
  });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  // ── Pousse aussi la séance sur la montre Garmin du client (cible FC selon le type) ──
  let watchSent = false;
  try {
    const { data: prof } = await admin.from("profiles").select("*").eq("id", user_id).single();
    // ⚠️ AUCUN REPLI SUR LES VARIABLES D'ENVIRONNEMENT — voir `lib/intervals/identifiants`.
    // Le `|| process.env.INTERVALS_ICU_*` qui était ici donnait le compte de l'ÉDITEUR à
    // tout athlète qui n'a pas branché sa montre : ses séances partaient sur le poignet
    // de l'éditeur, et il lisait les sorties de l'éditeur comme les siennes.
    const ids = identifiantsDe(prof);
    const athleteId = ids?.athleteId;
    const apiKey = ids?.apiKey;
    const warmMin = (prof?.warmup_min as number | null | undefined) ?? null;
    const coolMin = (prof?.cooldown_min as number | null | undefined) ?? null;
    if (athleteId && apiKey) {
      // Objectif du client (affiché sur son dashboard) → la séance s'appelle « Prépa <objectif> » sur la montre.
      const { data: objRow } = await admin.from("notifications").select("data").eq("user_id", user_id).eq("type", "race_objective").order("created_at", { ascending: false }).limit(1).maybeSingle();
      const objectiveRace = ((objRow?.data as { race?: string } | undefined)?.race) || null;
      const vma = await getEffectiveVma(admin, user_id);
      await ensureRunThresholdPace({ athleteId, apiKey, vmaKmh: vma }); // pour que Garmin transmette l'allure
      const sessionType = `${title} ${(Array.isArray(tags) ? tags.join(" ") : "")}`;
      // À la sensation (grossesse, 20/11/2026) : rien sur la montre.
      const built = pilotageSensation((prof as Record<string, unknown> | null)?.health_conditions) ? null : buildWorkoutDescription(title, subtitle ?? "", sessionType, objectiveRace, vma, warmMin, coolMin, await litMontre({ athleteId, apiKey }), avecFcMaxMontre(await ciblesFcPour(admin, user_id), await fcMaxMontre({ athleteId, apiKey })));
      if (built) {
        const r = await pushIntervalsWorkout({ athleteId, apiKey, userId: user_id, name: built.name, date: today, description: built.description, sport: built.sport });
        watchSent = r.ok;
      }
    } else {
      // Sans intervals.icu : le compte Garmin relié en direct, s'il y en a un.
      const type = `${title} ${(Array.isArray(tags) ? tags.join(" ") : "")}`;
      watchSent = ((await envoyerSeancesEditeur(admin, user_id, prof, [{ date: today, title, detail: subtitle ?? "", type }], today, { jours: [today] })) ?? 0) > 0;
    }
  } catch { /* best effort */ }

  return NextResponse.json({ ok: true, watchSent });
}
