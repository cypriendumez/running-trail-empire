export const dynamic = "force-dynamic";
export const maxDuration = 60;
import { NextResponse, after } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { configurationWahoo, jetonAlerteValide } from "@/lib/wahoo/oauth";
import { traiterAlerte } from "@/lib/wahoo/synchro";
import { causeStable, journaliserEchecUneFois } from "@/lib/journal/echecServeur";

/**
 * POST /api/wahoo/alertes : « une sortie vient d'arriver ». Wahoo ne signe rien : il répète dans le corps le mot
 * convenu, comparé avant tout travail. Les chiffres reçus ne sont pas utilisés, la séance est relue chez Wahoo. Le travail
 * se fait après la réponse ; ce qui échoue est repris par la lecture de la liste.
 */
export async function POST(req: Request) {
  const conf = configurationWahoo();
  if (!conf) return NextResponse.json({ error: "non_configure" }, { status: 503 });
  const corps = (await req.json().catch(() => null)) as { webhook_token?: unknown } | null;
  if (!jetonAlerteValide(corps?.webhook_token, conf.jetonAlertes)) return NextResponse.json({ error: "refuse" }, { status: 401 });
  after(async () => {
    const admin = createAdminClient();
    try { await traiterAlerte(admin, conf, corps); }
    catch (e) { await journaliserEchecUneFois(admin, { source: "wahoo", url: "/api/wahoo/alertes", message: `Alerte Wahoo en exception : ${causeStable(e)}` }); }
  });
  return NextResponse.json({ ok: true });
}
