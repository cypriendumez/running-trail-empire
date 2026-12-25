export const dynamic = "force-dynamic";
export const maxDuration = 60;
import { NextResponse, after } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { configurationGarmin } from "@/lib/garmin/oauth";
import { traiterAlertes } from "@/lib/garmin/alertes";
import { secretValide } from "@/lib/intervals/webhook";
import { recalerApresGarmin } from "@/lib/intervals/syncAndCoach";
import { causeStable, journaliserEchecUneFois } from "@/lib/journal/echecServeur";

/**
 * POST /api/garmin/alertes/<clé> : les séances et la santé que Garmin envoie. Garmin ne signe pas ses envois : c'est la
 * clé de l'adresse (`GARMIN_ALERTES_CLE`, connue de Garmin et de Vercel seuls) qui les authentifie. Sans elle,
 * n'importe qui glisserait de fausses séances dans le plan d'un coureur.
 * 200 = rangé, ne pas renvoyer. 503 = pas rangé, Garmin renverra.
 */
export async function POST(req: Request, { params }: { params: Promise<{ cle: string }> }) {
  const conf = configurationGarmin();
  if (!conf) return NextResponse.json({ error: "non_configure" }, { status: 503 });
  if (!secretValide((await params).cle, conf.cleAlertes)) return NextResponse.json({ error: "refuse" }, { status: 404 });
  const corps: unknown = await req.json().catch(() => undefined);
  if (!corps || typeof corps !== "object") return NextResponse.json({ error: "corps_illisible" }, { status: 400 });

  const admin = createAdminClient();
  const bilan = await traiterAlertes(admin, corps);
  if (bilan.nouvelles.length) after(async () => {
    for (const userId of bilan.nouvelles) {
      try { await recalerApresGarmin(admin, userId); }
      catch (e) { await journaliserEchecUneFois(admin, { source: "garmin-alertes", userId, message: `Plan non refait après un envoi de Garmin : ${causeStable(e)}` }); }
    }
  });
  return bilan.aRenvoyer ? NextResponse.json({ error: "a_renvoyer" }, { status: 503 }) : NextResponse.json({ ok: true });
}
