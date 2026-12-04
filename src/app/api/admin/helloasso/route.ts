export const dynamic = "force-dynamic";
export const maxDuration = 60;
import { NextResponse } from "next/server";
import { revalidateTag } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { estAdmin, appareilRefuse } from "@/lib/admin/acces";
import { jourFrance } from "@/lib/races/jourFrance";
import { listerConnexions, evenementsDeConnexion, activerConnexion, revoquerConnexion } from "@/lib/races/helloassoConnexions";

/**
 * CONNEXIONS HELLOASSO — l'écran de Cyprien (30/11/2026).
 *
 * GET            → les connexions (sans aucun secret : ID masqué « …a1b2 »).
 * GET ?id=…      → les événements de cette association, lus EN DIRECT chez HelloAsso (rien n'est écrit).
 * POST { id, action: "activer" | "revoquer" }
 *   « activer »  : publie les courses (dédoublonnées par source_id) et passe la connexion en « active » ;
 *   « revoquer » : efface le secret chiffré, statut « revoquee », retire les courses de cette source.
 *
 * ⚠️ Admin ET appareil de confiance en tête de chaque méthode (le layout /admin ne protège pas les API).
 */
export async function GET(req: Request) {
  const sb = await createClient();
  const { data: { user } } = await sb.auth.getUser();
  if (!user || !estAdmin(user?.email) || await appareilRefuse(user.id)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const admin = createAdminClient();
  const id = new URL(req.url).searchParams.get("id");
  if (!id) {
    const r = await listerConnexions(admin);
    return r.ok ? NextResponse.json({ ok: true, connexions: r.connexions }) : NextResponse.json({ ok: false, error: r.erreur }, { status: 503 });
  }
  const r = await evenementsDeConnexion(admin, id, jourFrance(), new Date().toISOString());
  return r.ok ? NextResponse.json({ ok: true, evenements: r.evenements, complete: r.complete, tronquee: r.tronquee, detailsManquants: r.detailsManquants }) : NextResponse.json({ ok: false, error: r.erreur }, { status: r.statut });
}

export async function POST(req: Request) {
  const sb = await createClient();
  const { data: { user } } = await sb.auth.getUser();
  if (!user || !estAdmin(user?.email) || await appareilRefuse(user.id)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const corps = (await req.json().catch(() => ({}))) as { id?: unknown; action?: unknown };
  const id = typeof corps.id === "string" ? corps.id : "";
  const action = corps.action === "activer" || corps.action === "revoquer" ? corps.action : null;
  if (!id || !action) return NextResponse.json({ ok: false, error: "id et action (activer ou revoquer) attendus" }, { status: 400 });

  const admin = createAdminClient();
  if (action === "revoquer") {
    const r = await revoquerConnexion(admin, id);
    if (!r.ok) return NextResponse.json({ ok: false, error: r.erreur }, { status: r.statut });
    if (r.retirees) revalidateTag("catalogue", "max");
    return NextResponse.json({ ok: true, statut: "revoquee", retirees: r.retirees });
  }
  const r = await activerConnexion(admin, id, jourFrance(), new Date().toISOString());
  if (!r.ok) return NextResponse.json({ ok: false, error: r.erreur }, { status: r.statut });
  revalidateTag("catalogue", "max");
  return NextResponse.json({ ok: true, statut: "active", bilan: r.bilan, aConfirmer: r.aConfirmer });
}
