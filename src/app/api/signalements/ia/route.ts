export const dynamic = "force-dynamic";
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { autoriserPartage } from "@/lib/auth/limiteur";
import { SIGNALEMENTS_IA_PAR_HEURE, prevenirEditeurIa, signalerIa } from "@/lib/moderation/signalementIa";

/**
 * POST { fonction, motif, extrait, precisions? } → signale une réponse de l'IA (Google Play : contenu
 * généré par l'IA). Table `signalements_ia` (migration 052). Logique et raisons :
 * `lib/moderation/signalementIa.ts`.
 */
export async function POST(req: Request) {
  const sb = await createClient();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) return NextResponse.json({ ok: false, code: "non_authentifie", error: "Non authentifié" }, { status: 401 });
  const admin = createAdminClient();
  const corps = await req.json().catch(() => null);
  const r = await signalerIa({
    sb, admin, userId: user.id,
    autoriser: (cle) => autoriserPartage(admin, cle, SIGNALEMENTS_IA_PAR_HEURE, 60 * 60_000),
    prevenir: (s) => prevenirEditeurIa(admin, user.id, s),
  }, corps);
  return NextResponse.json(r.body, { status: r.status });
}
