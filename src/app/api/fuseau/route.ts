export const dynamic = "force-dynamic";
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { retenirFuseau } from "@/lib/time/fuseauCoureur";

/** POST { tz } : le fuseau du navigateur, retenu pour les tâches qui tournent sans le coureur (lib/time/fuseauCoureur). */
export async function POST(req: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Non authentifié" }, { status: 401 });
  const corps = await req.json().catch(() => null) as { tz?: unknown } | null;
  const issue = await retenirFuseau(supabase, user.id, corps?.tz);
  if (issue === "invalide") return NextResponse.json({ error: "Fuseau inconnu" }, { status: 400 });
  if (issue === "echec") return NextResponse.json({ error: "Fuseau non enregistré" }, { status: 500 });
  return NextResponse.json({ ok: true });
}
