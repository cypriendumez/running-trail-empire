export const dynamic = "force-dynamic";
import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { runLeagueUpdate } from "@/lib/leagues/engine";

export const runtime = "nodejs";
// Vercel Hobby coupe à 10 s par défaut : le calcul lit toutes les séances de 5 semaines.
export const maxDuration = 60;

// GET /api/cron/leagues — génère/rafraîchit le classement de la semaine. Protégé par CRON_SECRET.
export async function GET(req: Request) {
  const secret = req.headers.get("authorization")?.replace("Bearer ", "");
  // Sans CRON_SECRET configuré, « undefined === undefined » ouvrirait la route à tous.
  if (!process.env.CRON_SECRET || secret !== process.env.CRON_SECRET) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const res = await runLeagueUpdate(createAdminClient());
  return NextResponse.json(res, { status: res.ok ? 200 : 500 });
}
