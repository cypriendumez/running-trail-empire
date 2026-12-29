export const dynamic = "force-dynamic";
import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { repondreLongue } from "@/lib/coach/repondreLongue";
import { aujourdhui, fuseauOuDefaut } from "@/lib/time/fuseau";

// ─────────────────────────────────────────────────────────────────────
//  « C'ÉTAIT TA SORTIE LONGUE ? » — 27/12/2026, `lib/coach/longueAvancee`.
//
//  POST { date, longue } : la réponse est enregistrée (une ligne par compte), puis le plan est rebâti. « Annuler » envoie
//  `longue: null` et retire la réponse, « oui » ou « non ». Le navigateur n'envoie que sa réponse : la question est RECALCULÉE ici, et une date qui n'en a pas est
//  refusée (409). Un « non » ne change pas le plan : il n'est pas rebâti.
// ─────────────────────────────────────────────────────────────────────
export async function POST(req: Request) {
  const sb = await createClient();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) return NextResponse.json({ error: "Non authentifié" }, { status: 401 });
  const corps = (await req.json().catch(() => null)) as { date?: unknown; longue?: unknown } | null;
  if (typeof corps?.date !== "string" || (typeof corps.longue !== "boolean" && corps.longue !== null)) return NextResponse.json({ error: "reponse_invalide" }, { status: 400 });

  const admin = createAdminClient();
  // Le jour du COUREUR (cookie du navigateur), le même que celui de l'accueil.
  const today = aujourdhui(fuseauOuDefaut(decodeURIComponent((await cookies()).get("pacevo_tz")?.value ?? "")));
  const r = await repondreLongue(admin, { userId: user.id, today, date: corps.date, longue: corps.longue });
  return NextResponse.json(r.corps, { status: r.status });
}
