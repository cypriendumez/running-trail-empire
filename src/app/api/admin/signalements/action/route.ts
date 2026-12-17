export const dynamic = "force-dynamic";
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { denyIfNotAdmin } from "@/lib/api/adminGuard";
import { estUuid } from "@/lib/social/amisLiens";
import { agirSurSignalement, estActionEditeur } from "@/lib/moderation/actionsEditeur";

/**
 * POST { id, action: "retirer" | "suspendre" } → l'éditeur retire le contenu signalé, ou
 * suspend son auteur (17/12/2026, audit Apple 1.2). Logique et raisons :
 * `lib/moderation/actionsEditeur.ts`.
 *
 * ⚠️ Le contrôle d'accès est REFAIT ici (compte éditeur ET appareil de confiance) : le layout
 * `/admin` protège les pages, une route d'API s'appelle directement.
 */
export async function POST(req: Request) {
  if (await denyIfNotAdmin(req)) return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  const { data: { user } } = await (await createClient()).auth.getUser();
  if (!user) return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  const { id, action } = (await req.json().catch(() => ({}))) as { id?: unknown; action?: unknown };
  if (!estUuid(id) || !estActionEditeur(action)) {
    return NextResponse.json({ ok: false, error: "id et action (retirer | suspendre) attendus" }, { status: 400 });
  }
  const r = await agirSurSignalement(createAdminClient(), { editeur: user.id, id, action });
  if (!r.ok) return NextResponse.json({ ok: false, error: r.error }, { status: r.status });
  return NextResponse.json({ ok: true, detail: r.detail });
}
