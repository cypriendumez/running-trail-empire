export const dynamic = "force-dynamic";
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { estAdmin, appareilRefuse } from "@/lib/admin/acces";
import { lireSignalements } from "@/lib/moderation/lireSignalements";
import { estUuid } from "@/lib/social/amisLiens";
import { journaliserEchec } from "@/lib/journal/echecServeur";

/**
 * LA FILE DES SIGNALEMENTS (30/11/2026, audit des stores B1).
 * GET → la file ; POST { id, statut: "traite" | "nouveau" } → marque traité (ou rouvre).
 *
 * ⚠️ Le contrôle d'accès est REFAIT ici : le layout `/admin` protège les pages, une route
 * d'API s'appelle directement.
 */
export async function GET() {
  const sb = await createClient();
  const { data: { user } } = await sb.auth.getUser();
  if (!user || !estAdmin(user?.email) || await appareilRefuse(user.id)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const r = await lireSignalements(createAdminClient());
  // Une panne n'est pas « aucun signalement » : un contenu signalé resterait en ligne sans
  // que personne le sache.
  if (!r.ok) return NextResponse.json({ ok: false, raison: r.raison }, { status: 503 });
  return NextResponse.json({ ok: true, signalements: r.lignes });
}

export async function POST(req: Request) {
  const sb = await createClient();
  const { data: { user } } = await sb.auth.getUser();
  if (!user || !estAdmin(user?.email) || await appareilRefuse(user.id)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const { id, statut } = (await req.json().catch(() => ({}))) as { id?: unknown; statut?: unknown };
  if (!estUuid(id) || (statut !== "traite" && statut !== "nouveau")) {
    return NextResponse.json({ ok: false, error: "id et statut (traite | nouveau) attendus" }, { status: 400 });
  }
  const admin = createAdminClient();
  const traiteAt = statut === "traite" ? new Date().toISOString() : null;
  const { data, error } = await admin.from("signalements").update({ statut, traite_at: traiteAt }).eq("id", id).select("id");
  if (error) {
    await journaliserEchec(admin, { source: "signalement", userId: user.id, url: "/api/admin/signalements", message: `Statut non enregistré (${error.code ?? "?"}) : ${error.message}` });
    return NextResponse.json({ ok: false, error: "Non enregistré, réessaie." }, { status: 500 });
  }
  // Rien de modifié = identifiant inconnu : on ne répond pas « c'est fait ».
  if (!(data ?? []).length) return NextResponse.json({ ok: false, error: "Signalement introuvable" }, { status: 404 });
  return NextResponse.json({ ok: true, statut, traiteAt });
}
