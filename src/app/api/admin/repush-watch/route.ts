export const dynamic = "force-dynamic";
import { pilotageSensation } from "@/lib/health/effortMaximal";
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { pushIntervalsWorkout, buildWorkoutDescription, fcMaxMontre, ensureRunThresholdPace, litMontre } from "@/lib/watch/intervals";
import { avecFcMaxMontre } from "@/lib/coach/fcCible";
import { ciblesFcPour } from "@/lib/coach/ciblesFcServeur";
import { getEffectiveVma } from "@/lib/ai/coachContext";
import { oneSessionPerSlot, slotKey } from "@/lib/coach/sessions";
import { estAdmin, appareilRefuse } from "@/lib/admin/acces";
import { refusEnvoiSuspendu } from "@/lib/admin/envoiSuspendu";
import { identifiantsDe } from "@/lib/intervals/identifiants";
import { causeStable, journaliserEchecUneFois } from "@/lib/journal/echecServeur";
import { envoyerSeancesEditeur } from "@/lib/garmin/envoiDirect";
import { aujourdhui, FUSEAU_DEFAUT } from "@/lib/time/fuseau";


// POST /api/admin/repush-watch {user_id}
// → re-pousse sur la montre TOUTES les séances coach à venir DÉJÀ stockées (sans rien régénérer),
//   avec le code actuel : échauffement & retour au calme en FC Z1 (durées du profil), corps à l'allure.
//   Remplace chaque séance existante (même external_id rte-coach-<user>-<date>).
export async function POST(req: Request) {
  const sb = await createClient();
  const { data: { user } } = await sb.auth.getUser();
  if (!user || !estAdmin(user?.email) || await appareilRefuse(user.id)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const { user_id } = (await req.json()) as { user_id?: string };
  if (!user_id) return NextResponse.json({ error: "user_id requis" }, { status: 400 });

  const admin = createAdminClient();
  // Course suspendue en attendant un avis : rien n'est effacé, publié ni envoyé (lib/admin/envoiSuspendu).
  const refus = await refusEnvoiSuspendu(admin, user_id, "/api/admin/repush-watch");
  if (refus) return refus;
  const today = aujourdhui(FUSEAU_DEFAUT);

  // Identifiants montre + durées d'échauffement / retour au calme du client.
  const { data: prof, error: eProf } = await admin.from("profiles").select("*").eq("id", user_id).single();
  // ⚠️ AUCUN REPLI SUR LES VARIABLES D'ENVIRONNEMENT — voir `lib/intervals/identifiants`.
  // Le `|| process.env.INTERVALS_ICU_*` qui était ici donnait le compte de l'ÉDITEUR à
  // tout athlète qui n'a pas branché sa montre : ses séances partaient sur le poignet
  // de l'éditeur, et il lisait les sorties de l'éditeur comme les siennes.
  const ids = identifiantsDe(prof);
  const athleteId = ids?.athleteId;
  const apiKey = ids?.apiKey;
  const warmMin = (prof?.warmup_min as number | null | undefined) ?? null;
  const coolMin = (prof?.cooldown_min as number | null | undefined) ?? null;

  // Séances coach à venir (≥ aujourd'hui), une par date (la plus récente) → même plan que le calendrier.
  const { data: rows, error: eRows } = await admin.from("notifications")
    .select("id, title, data, created_at")
    .eq("user_id", user_id).eq("type", "coach_session")
    .order("created_at", { ascending: false }).limit(200);
  // ⚠️ Une liste illisible n'est pas une liste vide : chez Garmin, l'envoi ALIGNE, et rien à venir voudrait dire « tout retirer ».
  if (eProf || eRows) {
    await journaliserEchecUneFois(admin, { source: "admin", userId: user_id, url: "/api/admin/repush-watch", message: `Plan ou profil illisible, rien renvoyé : ${causeStable(eProf ?? eRows)}` });
    return NextResponse.json({ error: "Lecture impossible pour le moment : rien n'a été renvoyé ni retiré. Réessaie dans un instant." }, { status: 503 });
  }
  const dateOf = (r: { data: unknown }) => String((r.data as { date?: string } | null)?.date ?? "").slice(0, 10);
  const future = (rows ?? []).filter((r) => dateOf(r) >= today);
  const sessions = oneSessionPerSlot(future, (r) => slotKey(r.data as { date?: unknown; moment?: unknown } | null));
  if (!athleteId || !apiKey) {
    // Sans intervals.icu : le compte Garmin relié en direct, s'il y en a un.
    const pushed = await envoyerSeancesEditeur(admin, user_id, prof, sessions.map((r) => {
      const d = (r.data ?? {}) as { sessionType?: string; subtitle?: string; moment?: string };
      return { date: dateOf(r), title: r.title || d.sessionType || "Séance", detail: d.subtitle || "", type: `${d.sessionType || ""} ${r.title || ""}`, test: d.sessionType === "Test", moment: d.moment === "matin" || d.moment === "soir" ? d.moment : null };
    }), today, "plan");
    if (pushed === null) return NextResponse.json({ error: "Aucune montre connectée pour ce client" }, { status: 400 });
    return NextResponse.json({ ok: true, pushed, total: sessions.length });
  }
  if (sessions.length === 0) return NextResponse.json({ ok: true, pushed: 0, total: 0 });

  // Objectif (nom de course) + VMA pour les allures.
  const { data: objRow } = await admin.from("notifications").select("data").eq("user_id", user_id).eq("type", "race_objective").order("created_at", { ascending: false }).limit(1).maybeSingle();
  const objectiveRace = ((objRow?.data as { race?: string } | undefined)?.race) || null;
  const vma = await getEffectiveVma(admin, user_id);
  await ensureRunThresholdPace({ athleteId, apiKey, vmaKmh: vma }); // pour que Garmin transmette l'allure du corps

  // Détection UNE fois : les séances repoussées partent en parallèle, un appel chacune
  // ferait autant de requêtes que de séances pour une réponse qui ne change pas.
  const montre = await litMontre({ athleteId, apiKey });
  const ciblesFc = avecFcMaxMontre(await ciblesFcPour(admin, user_id), await fcMaxMontre({ athleteId, apiKey }));
  const results = await Promise.all(sessions.map(async (r) => {
    const d = (r.data ?? {}) as { date?: string; sessionType?: string; subtitle?: string; moment?: string };
    const date = String(d.date ?? "").slice(0, 10);
    if (!date) return false;
    // À la sensation (grossesse, 20/11/2026) : rien sur la montre.
    const built = pilotageSensation((prof as Record<string, unknown> | null)?.health_conditions) ? null : buildWorkoutDescription(
      r.title || d.sessionType || "Séance", d.subtitle || "",
      `${d.sessionType || ""} ${r.title || ""}`, objectiveRace, vma, warmMin, coolMin, montre, ciblesFc,
    );
    if (!built) return false; // repos / renfo : pas de séance montre
    // Le créneau d'un jour à deux séances entre dans l'identifiant : sans lui, le soir effaçait le matin.
    const creneau = d.moment === "matin" || d.moment === "soir" ? d.moment : null;
    const res = await pushIntervalsWorkout({ athleteId, apiKey, userId: user_id, name: built.name, date, description: built.description, sport: built.sport, creneau });
    return res.ok;
  }));

  return NextResponse.json({ ok: true, pushed: results.filter(Boolean).length, total: sessions.length });
}
