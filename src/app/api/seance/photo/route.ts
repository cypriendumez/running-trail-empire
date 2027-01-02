export const dynamic = "force-dynamic";
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { SEAU_PJ, cheminValide } from "@/lib/messages/piecesJointes";
import { estUuid } from "@/lib/social/amisLiens";
import { accesSeance } from "@/lib/social/seances";
import { estAdmin, appareilRefuse } from "@/lib/admin/acces";
import { photoValidee } from "@/lib/moderation/photosControle";

/**
 * GET /api/seance/photo?id=<uuid> — une photo jointe à une séance (07/12/2026).
 *
 * Le fichier vit dans le seau PRIVÉ `pieces-jointes` et TRANSITE PAR LE SERVEUR : il n'est
 * servi qu'à qui voit la séance, par le même contrôle que le fil et la page de la séance
 * (`accesSeance` : blocage, compte privé, réglage, séance masquée…). Tout autre appel : 404,
 * sans dire si la photo existe.
 */
const introuvable = () => NextResponse.json({ error: "Photo introuvable" }, { status: 404, headers: { "Cache-Control": "no-store" } });

export async function GET(req: Request) {
  const sb = await createClient();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) return NextResponse.json({ error: "Non authentifié" }, { status: 401 });
  const id = new URL(req.url).searchParams.get("id");
  if (!estUuid(id)) return introuvable();

  const admin = createAdminClient();
  const { data: photo, error } = await admin.from("seance_photos").select("workout_id, chemin, user_id").eq("id", id).maybeSingle();
  if (error) return NextResponse.json({ error: "Réessaie dans un instant." }, { status: 503 });
  // Le fichier est celui de l'auteur de la photo : une ligne écrite à la main ne sert pas celui d'un autre.
  if (!photo || !cheminValide(photo.chemin) || !photo.chemin.startsWith(`${photo.user_id}/`)) return introuvable();
  // L'éditeur (compte admin ET appareil de confiance) voit une photo SIGNALÉE pour la juger
  // depuis /admin/signalements (17/12/2026, audit Apple 1.2) ; tout autre lecteur passe par
  // les règles du fil.
  const editeur = estAdmin(user.email) && !(await appareilRefuse(user.id));
  const acces = editeur ? { ok: true as const } : await accesSeance(admin, user.id, String(photo.workout_id));
  if (!acces.ok) return acces.statut === 404 ? introuvable() : NextResponse.json({ error: "Réessaie dans un instant." }, { status: 503 });

  // Pas encore validée par l'éditeur, ou refusée : son auteur seul la voit (02/01/2027).
  if (!editeur && String(photo.user_id) !== user.id) {
    const validee = await photoValidee(admin, photo.chemin);
    if (validee === null) return NextResponse.json({ error: "Réessaie dans un instant." }, { status: 503 });
    if (!validee) return introuvable();
  }

  const { data: fichier, error: eF } = await admin.storage.from(SEAU_PJ).download(String(photo.chemin));
  if (eF || !fichier) return introuvable();
  return new NextResponse(fichier.stream(), {
    headers: {
      "Content-Type": fichier.type || "application/octet-stream",
      // Privé (la visibilité peut changer : blocage, séance masquée) mais réutilisable un
      // court instant par CE navigateur, pour que le fil ne recharge pas chaque photo.
      "Cache-Control": "private, max-age=300",
      "X-Content-Type-Options": "nosniff",
      "Content-Disposition": `inline; filename="photo"`,
    },
  });
}
