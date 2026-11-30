export const dynamic = "force-dynamic";
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { autoriserPartage } from "@/lib/auth/limiteur";
import { SIGNALEMENTS_PAR_HEURE, prevenirEditeur, signaler } from "@/lib/moderation/signaler";

/**
 * POST { type, id, motif, precisions? } → signale un contenu d'un autre inscrit (publication,
 * commentaire, message reçu, club, défi, profil). Table `signalements` (migration 048).
 * Toute la logique, et ses raisons : `lib/moderation/signaler.ts`.
 */
export async function POST(req: Request) {
  const sb = await createClient();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) return NextResponse.json({ ok: false, code: "non_authentifie", error: "Non authentifié" }, { status: 401 });
  const admin = createAdminClient();
  const corps = await req.json().catch(() => null);
  const r = await signaler({
    sb, admin, userId: user.id,
    autoriser: (cle) => autoriserPartage(admin, cle, SIGNALEMENTS_PAR_HEURE, 60 * 60_000),
    prevenir: (s) => prevenirEditeur(admin, user.id, s),
  }, corps);
  return NextResponse.json(r.body, { status: r.status });
}
