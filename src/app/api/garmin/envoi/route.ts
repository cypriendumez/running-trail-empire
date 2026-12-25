export const dynamic = "force-dynamic";
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { journaliserEchec } from "@/lib/journal/echecServeur";
import { aConsenti } from "@/lib/auth/consentement";
import { aujourdhui } from "@/lib/time/fuseau";
import { fuseauDuCoureur } from "@/lib/time/fuseauCoureur";
import { envoyerPlanGarmin } from "@/lib/garmin/plan";
import { lireLiaison } from "@/lib/garmin/liaison";

/**
 * POST /api/garmin/envoi { accepte: true | false } : l'accord, À PART, pour que Pacevo pose le plan dans le
 * calendrier Garmin. Refusé ou retiré, les séances à venir sont enlevées. Le plan part au passage suivant du coach.
 */
export async function POST(req: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "non_authentifie" }, { status: 401 });
  const accepte = ((await req.json().catch(() => null)) as { accepte?: unknown } | null)?.accepte;
  if (typeof accepte !== "boolean") return NextResponse.json({ error: "demande_invalide" }, { status: 400 });
  // Le plan est une donnée de santé : pas d'envoi sans l'accord santé en vigueur. Le retrait, lui, passe toujours.
  if (accepte && !aConsenti(user.app_metadata)) return NextResponse.json({ error: "consentement_requis" }, { status: 403 });
  const admin = createAdminClient();
  const l = await lireLiaison(admin, user.id);
  if (l.etat === "illisible") return NextResponse.json({ error: "liaison_illisible" }, { status: 503 });
  if (l.etat !== "reliee") return NextResponse.json({ error: "non_relie" }, { status: 409 });
  const { error } = await admin.from("garmin_liaisons").update({ envoi_accepte_le: accepte ? new Date().toISOString() : null, envoi_refuse_le: null }).eq("user_id", user.id);
  if (error) {
    await journaliserEchec(admin, { source: "garmin-plan", userId: user.id, url: "/api/garmin/envoi", message: `Accord d'envoi non enregistré : ${error.code ?? "?"} ${error.message}` });
    return NextResponse.json({ error: "non_enregistre" }, { status: 500 });
  }
  if (accepte) return NextResponse.json({ ok: true, accepte: true });
  const g = await envoyerPlanGarmin(admin, user.id, [], aujourdhui(await fuseauDuCoureur(admin, user.id)));
  // L'accord est bien retiré ; dire s'il reste des séances au poignet (le coach réessaiera à son prochain passage).
  return NextResponse.json({ ok: true, accepte: false, resteAuPoignet: !g || g.echecs.length > 0 });
}
