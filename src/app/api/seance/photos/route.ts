export const dynamic = "force-dynamic";
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { SEAU_PJ, cheminDeUrl, urlPiece } from "@/lib/messages/piecesJointes";
import { prevenirPhotoAControler } from "@/lib/moderation/filePhotos";
import { estUuid } from "@/lib/social/amisLiens";
import { estAbsente, MAX_PHOTOS_SEANCE } from "@/lib/social/seanceRiche";
import { journaliserEchec, journaliserEchecUneFois } from "@/lib/journal/echecServeur";

/**
 * Les photos d'une séance, par son AUTEUR seul (07/12/2026).
 *  POST   { workoutId, url } → joint une photo déjà déposée par /api/upload (son adresse
 *         `/api/messages/piece?c=<moi>/<uuid>.<ext>`) à SA séance ;
 *  DELETE ?id=<uuid>         → retire une de SES photos (la ligne, puis le fichier).
 * Les écritures passent par le client de SESSION : la RLS (migration 054) refuse toute
 * photo sur la séance d'un autre, en plus des contrôles ci-dessous.
 */
const panne = async (userId: string, quoi: string, e: { code?: string; message?: string }) => {
  await journaliserEchecUneFois(null, { source: "seance-photos", userId, message: `${quoi} : ${e.code ?? ""} ${e.message ?? ""}`.slice(0, 300), url: "/api/seance/photos" });
  return NextResponse.json({ error: "Réessaie dans un instant." }, { status: 503 });
};
const indisponible = () => NextResponse.json({ error: "Photos indisponibles pour le moment.", motif: "migration" }, { status: 503 });

export async function POST(req: Request) {
  const sb = await createClient();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) return NextResponse.json({ error: "Non authentifié" }, { status: 401 });
  const raw = await req.json().catch(() => ({})) as Record<string, unknown>;
  const workoutId = raw.workoutId;
  if (!estUuid(workoutId)) return NextResponse.json({ error: "Séance manquante" }, { status: 400 });
  // Seule une photo déposée par CE compte (chemin « <moi>/… ») : jamais le fichier d'un autre.
  const chemin = cheminDeUrl(raw.url);
  if (!chemin || !chemin.startsWith(`${user.id}/`) || chemin.endsWith(".pdf")) {
    return NextResponse.json({ error: "Photo refusée" }, { status: 400 });
  }

  const { data: w, error: eW } = await sb.from("workouts").select("id").eq("id", workoutId).eq("user_id", user.id).maybeSingle();
  if (eW) return panne(user.id, "séance illisible", eW);
  if (!w) return NextResponse.json({ error: "Séance introuvable" }, { status: 404 });

  const { count, error: eC } = await sb.from("seance_photos").select("id", { count: "exact", head: true }).eq("workout_id", workoutId);
  if (estAbsente(eC)) return indisponible();
  if (eC) return panne(user.id, "compte des photos", eC);
  if ((count ?? 0) >= MAX_PHOTOS_SEANCE) {
    return NextResponse.json({ error: `${MAX_PHOTOS_SEANCE} photos au plus par séance.`, motif: "plein" }, { status: 409 });
  }

  const { data, error } = await sb.from("seance_photos").insert({ workout_id: workoutId, user_id: user.id, chemin }).select("id").single();
  if (estAbsente(error)) return indisponible();
  if (error?.code === "23505") return NextResponse.json({ error: "Photo déjà jointe.", motif: "doublon" }, { status: 409 });
  if (error || !data) return panne(user.id, "photo non enregistrée", error ?? { message: "aucune ligne" });
  await prevenirPhotoAControler(createAdminClient(), user.id, [chemin]);
  return NextResponse.json({ id: String(data.id) });
}

export async function DELETE(req: Request) {
  const sb = await createClient();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) return NextResponse.json({ error: "Non authentifié" }, { status: 401 });
  const id = new URL(req.url).searchParams.get("id");
  if (!estUuid(id)) return NextResponse.json({ error: "Photo introuvable" }, { status: 404 });

  const { data, error } = await sb.from("seance_photos").delete().eq("id", id).eq("user_id", user.id).select("chemin");
  if (estAbsente(error)) return indisponible();
  if (error) return panne(user.id, "photo non retirée", error);
  const chemins = ((data ?? []) as { chemin: string }[]).map((r) => String(r.chemin));
  if (!chemins.length) return NextResponse.json({ error: "Photo introuvable" }, { status: 404 });
  // Le fichier aussi (RGPD : une photo retirée ne reste pas stockée). Un échec ici ne remet
  // pas la photo en ligne (la ligne est partie) : on le journalise, sans le cacher.
  const admin = createAdminClient();
  // Le même fichier peut servir ailleurs (une autre séance, une publication du Club, un
  // message) : on ne le supprime que si plus rien ne le porte. Doute (lecture en panne) :
  // on le garde, un fichier de trop vaut mieux qu'une image cassée ailleurs.
  const aSupprimer: string[] = [];
  for (const c of chemins) {
    const [encore, club, messages] = await Promise.all([
      admin.from("seance_photos").select("id").eq("chemin", c).limit(1),
      admin.from("activity_posts").select("id").eq("user_id", user.id).contains("photo_urls", [urlPiece(c)]).limit(1),
      admin.from("notifications").select("id").contains("data", { attachments: [{ url: urlPiece(c) }] }).limit(1),
    ]);
    if (encore.error || club.error || messages.error) continue;
    if (!(encore.data ?? []).length && !(club.data ?? []).length && !(messages.data ?? []).length) aSupprimer.push(c);
  }
  const { error: eS } = aSupprimer.length ? await admin.storage.from(SEAU_PJ).remove(aSupprimer) : { error: null };
  if (eS) await journaliserEchec(admin, { source: "seance-photos", userId: user.id, message: `fichier non supprimé : ${eS.message}`, url: "/api/seance/photos" });
  return NextResponse.json({ ok: true });
}
