export const dynamic = "force-dynamic";
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { estAdmin, appareilRefuse } from "@/lib/admin/acces";
import { lireSignalements, lireSignalementsIa } from "@/lib/moderation/lireSignalements";
import { estUuid } from "@/lib/social/amisLiens";
import { journaliserEchec } from "@/lib/journal/echecServeur";

/**
 * LA FILE DES SIGNALEMENTS (30/11/2026, audit des stores B1).
 * GET → la file ; POST { id, statut: "traite" | "nouveau", table?: "ia" } → marque traité (ou rouvre).
 * `table: "ia"` vise les réponses de l'IA signalées (`signalements_ia`, migration 052, 03/12/2026).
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
  const admin = createAdminClient();
  const [r, ia] = await Promise.all([lireSignalements(admin), lireSignalementsIa(admin)]);
  // Une panne n'est pas « aucun signalement » : un contenu signalé resterait en ligne sans
  // que personne le sache.
  if (!r.ok) return NextResponse.json({ ok: false, raison: r.raison }, { status: 503 });
  // La file de l'IA a sa propre raison : sa table (052) peut manquer sans gêner l'autre file.
  return NextResponse.json({ ok: true, signalements: r.lignes, signalementsIa: ia.ok ? ia.lignes : null, raisonIa: ia.ok ? null : ia.raison });
}

export async function POST(req: Request) {
  const sb = await createClient();
  const { data: { user } } = await sb.auth.getUser();
  if (!user || !estAdmin(user?.email) || await appareilRefuse(user.id)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const { id, statut, table: quelle } = (await req.json().catch(() => ({}))) as { id?: unknown; statut?: unknown; table?: unknown };
  if (!estUuid(id) || (statut !== "traite" && statut !== "nouveau") || (quelle !== undefined && quelle !== "ia")) {
    return NextResponse.json({ ok: false, error: "id, statut (traite | nouveau) et table (ia ou rien) attendus" }, { status: 400 });
  }
  const table = quelle === "ia" ? "signalements_ia" : "signalements";
  const admin = createAdminClient();
  const traiteAt = statut === "traite" ? new Date().toISOString() : null;
  const { data, error } = await admin.from(table).update({ statut, traite_at: traiteAt }).eq("id", id).select("id");
  if (error) {
    await journaliserEchec(admin, { source: "signalement", userId: user.id, url: "/api/admin/signalements", message: `Statut non enregistré dans ${table} (${error.code ?? "?"}) : ${error.message}` });
    return NextResponse.json({ ok: false, error: "Non enregistré, réessaie." }, { status: 500 });
  }
  // Rien de modifié = identifiant inconnu : on ne répond pas « c'est fait ».
  if (!(data ?? []).length) return NextResponse.json({ ok: false, error: "Signalement introuvable" }, { status: 404 });
  return NextResponse.json({ ok: true, statut, traiteAt });
}
