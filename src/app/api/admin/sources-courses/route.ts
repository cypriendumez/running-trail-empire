export const dynamic = "force-dynamic";
import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { verdictAdmin } from "@/lib/admin/acces";
import { lireBilanSources } from "@/lib/races/bilanSources";

/**
 * GET /api/admin/sources-courses?depuis=AAAA-MM-JJ — vues des fiches et clics sortants, par
 * source partenaire et par mois (bilan promis à Top Chrono). Aucune donnée personnelle n'existe
 * dans la table lue (migration 055).
 *
 * ⚠️ Le contrôle d'accès est refait ici : le layout `/admin` protège les PAGES, pas les routes.
 */
export async function GET(req: Request) {
  const acces = await verdictAdmin();
  if (!acces.ok) {
    return acces.motif === "indisponible"
      ? NextResponse.json({ error: "Session invérifiable : le service d'authentification n'a pas répondu. Réessaie dans un instant." }, { status: 503 })
      : NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  const depuis = new URL(req.url).searchParams.get("depuis");
  const bilan = await lireBilanSources(createAdminClient(), { depuis: depuis && /^\d{4}-\d{2}-\d{2}$/.test(depuis) ? depuis : undefined });
  if (!bilan.ok) return NextResponse.json({ error: bilan.erreur }, { status: 500 });
  return NextResponse.json(bilan, { headers: { "Cache-Control": "no-store" } });
}
