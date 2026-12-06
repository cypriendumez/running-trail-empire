export const dynamic = "force-dynamic";
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { estAdmin } from "@/lib/admin/acces";

// GET /api/messages/poll → nombre de messages non lus pertinents pour l'utilisateur (coach ou client).
export async function GET() {
  const sb = await createClient();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) return NextResponse.json({ count: 0, role: "none" });

  if (estAdmin(user.email)) {
    const { count } = await createAdminClient().from("notifications")
      .select("id", { count: "exact", head: true }).eq("type", "client_message").eq("read", false);
    return NextResponse.json({ count: count ?? 0, role: "coach" });
  }
  // ⚠️ LES MESSAGES DES AMIS COMPTENT AUSSI (06/12/2026) : seul `coach_message` était compté,
  // un message d'un ami n'arrivait jamais en alerte — il fallait ouvrir la messagerie au hasard.
  const { count } = await sb.from("notifications")
    .select("id", { count: "exact", head: true }).eq("user_id", user.id).in("type", ["coach_message", "athlete_message"]).eq("read", false);
  return NextResponse.json({ count: count ?? 0, role: "client" });
}
