export const dynamic = "force-dynamic";
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { analyserSeance } from "@/lib/ai/analyserSeance";

/**
 * POST { workoutId } : l'analyse d'une séance, demandée par le coureur connecté. La porte est ici
 * (session, identifiant) ; l'analyse, ses accords, son plafond et sa mémoire sont dans
 * `lib/ai/analyserSeance`, partagée avec le serveur (`lib/ai/analyseServeur`).
 */
export async function POST(req: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await req.json().catch(() => ({}));
  const workoutId = String((body as { workoutId?: unknown })?.workoutId ?? "").trim();
  if (!workoutId) return NextResponse.json({ error: "workoutId manquant" }, { status: 400 });
  // Un identifiant qui n'est pas un UUID faisait échouer la requête Postgres : 500 « Séance
  // illisible », comme une panne (15/12/2026). C'est une demande invalide : 400.
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(workoutId)) return NextResponse.json({ error: "workoutId invalide" }, { status: 400 });

  return analyserSeance({ supabase, user, workoutId });
}
