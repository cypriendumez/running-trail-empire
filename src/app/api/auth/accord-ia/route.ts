export const dynamic = "force-dynamic";
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { aConsenti, champsAccordIA, recoitGarminDirect, recoitWahooDirect } from "@/lib/auth/consentement";
import { textesIAEnPause } from "@/lib/ai/pauseIA";
import { journaliserEchec } from "@/lib/journal/echecServeur";

/**
 * ENREGISTRE LA RÉPONSE DU COMPTE CONNECTÉ À « TEXTES RÉDIGÉS PAR IA » : oui ou non, et le
 * retrait d'un oui (`accord: false`), aussi simple que l'accord (RGPD art. 7(3)).
 *
 * Seulement pour SOI (le compte de la session, jamais un identifiant reçu), seulement sur un
 * booléen strict, et seulement pour un compte qui a l'accord santé : sans lui, aucune donnée
 * de santé n'est traitée, a fortiori envoyée. L'écriture passe par l'API d'administration
 * (`app_metadata` n'est pas modifiable par la personne), et son `error` est lu.
 */
export async function POST(req: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ ok: false, error: "non_connecte" }, { status: 401 });
  if (!aConsenti(user.app_metadata)) return NextResponse.json({ ok: false, error: "accord_sante_requis" }, { status: 403 });

  const corps = (await req.json().catch(() => ({}))) as { accord?: unknown };
  if (typeof corps.accord !== "boolean") return NextResponse.json({ ok: false, error: "reponse_requise" }, { status: 400 });

  // Séances reçues en direct de Garmin : les textes IA restent fermés, on le dit au lieu d'enregistrer un oui sans effet.
  if (corps.accord && recoitGarminDirect(user.app_metadata)) return NextResponse.json({ ok: false, error: "ia_garmin" }, { status: 409 });
  if (corps.accord && recoitWahooDirect(user.app_metadata)) return NextResponse.json({ ok: false, error: "ia_wahoo" }, { status: 409 });
  // Pendant la pause, pas de nouvel oui : il porterait sur un fournisseur qui va changer. Un non passe toujours.
  if (corps.accord && textesIAEnPause()) return NextResponse.json({ ok: false, error: "ia_pause" }, { status: 409 });

  const { error } = await createAdminClient().auth.admin.updateUserById(user.id, { app_metadata: champsAccordIA(corps.accord) });
  if (error) {
    await journaliserEchec(null, { source: "accord-ia", userId: user.id, url: "/api/auth/accord-ia", message: `réponse non enregistrée : ${error.message}` });
    return NextResponse.json({ ok: false, error: "enregistrement_impossible" }, { status: 500 });
  }
  return NextResponse.json({ ok: true, accord: corps.accord });
}
