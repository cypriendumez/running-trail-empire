export const dynamic = "force-dynamic";
export const maxDuration = 60;
import { NextResponse, after } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { configurationHammerhead, signatureValide } from "@/lib/hammerhead/oauth";
import { traiterAlerte } from "@/lib/hammerhead/synchro";
import { causeStable, journaliserEchecUneFois } from "@/lib/journal/echecServeur";

/**
 * POST /api/hammerhead/alertes : « une sortie vient d'arriver ». L'en-tête `X-Hmac-Signature` signe le corps BRUT : il se
 * vérifie avant toute lecture. Le travail se fait après la réponse ; ce qui échoue est repris par la lecture de la liste,
 * car Hammerhead ignore notre réponse et ne renvoie jamais une alerte.
 */
export async function POST(req: Request) {
  const conf = configurationHammerhead();
  if (!conf) return NextResponse.json({ error: "non_configure" }, { status: 503 });
  const brut = await req.text();
  if (!signatureValide(brut, req.headers.get("x-hmac-signature"), conf.secretAlertes)) return NextResponse.json({ error: "refuse" }, { status: 401 });
  let corps: unknown;
  try { corps = JSON.parse(brut); } catch { return NextResponse.json({ error: "corps_illisible" }, { status: 400 }); }
  after(async () => {
    const admin = createAdminClient();
    try { await traiterAlerte(admin, conf, corps); }
    catch (e) { await journaliserEchecUneFois(admin, { source: "hammerhead", url: "/api/hammerhead/alertes", message: `Alerte Hammerhead en exception : ${causeStable(e)}` }); }
  });
  return NextResponse.json({ ok: true });
}
