export const dynamic = "force-dynamic";
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { estAdmin, appareilRefuse } from "@/lib/admin/acces";
import { deciderPhoto, estDecisionPhoto } from "@/lib/moderation/filePhotos";

/**
 * POST { cle, decision: "validee" | "refusee" } → l'éditeur valide ou refuse la photo d'un
 * coureur (02/01/2027, règle Apple 1.2). Le contrôle d'accès est REFAIT ici : une route d'API
 * s'appelle directement, sans passer par la page.
 */
export async function POST(req: Request) {
  const { data: { user } } = await (await createClient()).auth.getUser();
  if (!user || !estAdmin(user?.email) || await appareilRefuse(user.id)) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }
  const { cle, decision } = (await req.json().catch(() => ({}))) as { cle?: unknown; decision?: unknown };
  if (typeof cle !== "string" || !cle || cle.length > 600 || !estDecisionPhoto(decision)) {
    return NextResponse.json({ ok: false, error: "cle et decision (validee | refusee) attendues" }, { status: 400 });
  }
  const r = await deciderPhoto(createAdminClient(), { editeur: user.id, cle, decision });
  return r.ok ? NextResponse.json({ ok: true }) : NextResponse.json({ ok: false, error: r.error }, { status: r.status });
}
