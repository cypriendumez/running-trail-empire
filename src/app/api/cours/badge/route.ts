export const dynamic = "force-dynamic";
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getAccountLang } from "@/lib/i18n/serverLang";
import type { Lang } from "@/lib/i18n/translations";
import { scoreBadgeValide } from "@/lib/cours/badge";
import { journaliserEchec, causeStable } from "@/lib/journal/echecServeur";

// Le texte de la notification était écrit en français pour toutes les langues (06/12/2026).
const BADGE: Record<Lang, { title: string; body: (pct: number, score: number, total: number) => string }> = {
  fr: { title: "Badge débloqué : Expert du cours", body: (p, s, t) => `Quiz complet réussi à ${p} % (${s}/${t}).` },
  en: { title: "Badge unlocked: Course expert", body: (p, s, t) => `Full quiz passed with ${p}% (${s}/${t}).` },
  de: { title: "Abzeichen freigeschaltet: Kurs-Experte", body: (p, s, t) => `Komplettes Quiz mit ${p} % bestanden (${s}/${t}).` },
  es: { title: "Insignia desbloqueada: Experto del curso", body: (p, s, t) => `Cuestionario completo superado con un ${p} % (${s}/${t}).` },
  pt: { title: "Distintivo desbloqueado: Especialista do curso", body: (p, s, t) => `Questionário completo concluído com ${p} % (${s}/${t}).` },
};

// 🏅 Badge « Expert du cours » — quiz Complet réussi à ≥ 90 %.
// Stocké comme notification (type=badge) : visible dans la cloche, idempotent.
export async function POST(req: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const corps = await req.json().catch(() => null) as { score?: unknown; total?: unknown } | null;
  const score = corps?.score, total = corps?.total;
  if (!scoreBadgeValide(score, total)) {
    return NextResponse.json({ error: "Score insuffisant pour le badge (≥ 90 % du quiz Complet)." }, { status: 400 });
  }

  // Déjà débloqué ? (idempotent)
  const { data: existing, error: eLu } = await supabase
    .from("notifications").select("id").eq("user_id", user.id).eq("type", "badge")
    .eq("data->>key", "cours_expert").limit(1).maybeSingle();
  // Une panne de lecture n'est pas « pas encore de badge » : on écrirait un doublon (16/12/2026).
  if (eLu) return NextResponse.json({ error: "Lecture momentanément impossible" }, { status: 503 });
  if (existing) return NextResponse.json({ ok: true, already: true });
  const s = score as number, t = total as number;

  const lang = await getAccountLang(supabase, user.id);
  const { error } = await supabase.from("notifications").insert({
    user_id: user.id,
    type: "badge",
    title: BADGE[lang].title,
    body: BADGE[lang].body(Math.round((s / t) * 100), s, t),
    data: { key: "cours_expert", score: s, total: t, ts: new Date().toISOString() },
  });
  if (error) {
    await journaliserEchec(null, { source: "cours-badge", userId: user.id, url: "/api/cours/badge", message: causeStable(error) });
    return NextResponse.json({ error: "Badge momentanément impossible à enregistrer" }, { status: 500 });
  }
  return NextResponse.json({ ok: true, already: false });
}
