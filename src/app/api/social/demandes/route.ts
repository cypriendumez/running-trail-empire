export const dynamic = "force-dynamic";
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { estUuid } from "@/lib/social/amisLiens";
import { journaliserEchec } from "@/lib/journal/echecServeur";
import { etatDeStatut } from "@/lib/social/confidentialite";
import { athletesSansAccord } from "@/lib/social/visibilite";

/**
 * LES DEMANDES D'ABONNEMENT D'UN COMPTE PRIVÉ (voir `lib/social/confidentialite`).
 *
 * GET → les athlètes qui demandent à me suivre.
 * POST { followerId, accepter } → accepter (statut `accepted`) ou refuser (ligne retirée).
 *
 * ⚠️ LE CLIENT ADMIN EST NÉCESSAIRE POUR RÉPONDRE, ET C'EST POUR ÇA QU'ON FILTRE À LA
 * MAIN : la politique `follows_ecriture` ne laisse écrire que celui qui SUIT. Chaque
 * écriture porte donc `following_id = moi` : on ne répond qu'aux demandes qui me visent.
 */
export async function GET() {
  const sb = await createClient();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) return NextResponse.json({ error: "Non authentifié" }, { status: 401 });

  // Lisible par la cible (`follows_lecture` : follower OU following).
  const { data: lignes, error } = await sb.from("follows")
    .select("follower_id, created_at").eq("following_id", user.id).eq("status", "pending")
    .order("created_at", { ascending: false }).limit(50);
  if (error) {
    await journaliserEchec(createAdminClient(), { source: "demandes", userId: user.id, message: `Demandes illisibles (${error.code ?? "?"}) : ${error.message}` });
    return NextResponse.json({ error: "Demandes momentanément indisponibles" }, { status: 503 });
  }
  const ids = (lignes ?? []).map((l) => String((l as { follower_id: string }).follower_id));
  if (!ids.length) return NextResponse.json({ demandes: [] });

  const [{ data: athletes, error: eA }, { data: mesSuivis, error: eS }] = await Promise.all([
    sb.from("athletes_publics").select("id, full_name, avatar_url, league").in("id", ids),
    // Est-ce que JE suis déjà chacun d'eux ? Pour proposer « Suivre en retour » après
    // l'acceptation (16/12/2026) : la messagerie ne s'ouvre qu'entre abonnés mutuels.
    sb.from("follows").select("following_id, status").eq("follower_id", user.id).in("following_id", ids),
  ]);
  if (eA || eS) {
    await journaliserEchec(createAdminClient(), { source: "demandes", userId: user.id, message: `Demandeurs illisibles (${(eA ?? eS)?.code ?? "?"}) : ${(eA ?? eS)?.message}` });
    return NextResponse.json({ error: "Demandes momentanément indisponibles" }, { status: 503 });
  }
  // Sans accord santé (ou accord illisible), la ligue du demandeur, tirée de ses séances, ne sort pas.
  const sansAccord = await athletesSansAccord(createAdminClient(), ids);
  const parId = new Map((athletes ?? []).map((a) => {
    const id = String((a as { id: string }).id);
    return [id, sansAccord === null || sansAccord.has(id) ? { ...a, league: null } : a];
  }));
  const statuts = new Map((mesSuivis ?? []).map((f) => [String((f as { following_id: string }).following_id), String((f as { status: string }).status)]));
  return NextResponse.json({
    demandes: ids.map((id) => ({ ...(parId.get(id) ?? { id, full_name: null, avatar_url: null, league: null }), etat: etatDeStatut(statuts.get(id)) })),
  });
}

export async function POST(req: Request) {
  const sb = await createClient();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) return NextResponse.json({ error: "Non authentifié" }, { status: 401 });
  const { followerId, accepter } = await req.json().catch(() => ({})) as { followerId?: unknown; accepter?: unknown };
  if (!estUuid(followerId) || typeof accepter !== "boolean") return NextResponse.json({ error: "Demande invalide" }, { status: 400 });

  const admin = createAdminClient();
  const cible = admin.from("follows");
  const { data, error } = accepter
    ? await cible.update({ status: "accepted" }).eq("follower_id", followerId).eq("following_id", user.id).eq("status", "pending").select("follower_id")
    : await cible.delete().eq("follower_id", followerId).eq("following_id", user.id).eq("status", "pending").select("follower_id");
  if (error) {
    await journaliserEchec(admin, { source: "demandes", userId: user.id, message: `Réponse à une demande non enregistrée (${error.code ?? "?"}) : ${error.message}` });
    return NextResponse.json({ error: "Réponse non enregistrée, réessaie." }, { status: 500 });
  }
  // Aucune ligne touchée : la demande a été annulée entre-temps, ou n'existait pas.
  if (!data?.length) return NextResponse.json({ error: "Cette demande n'existe plus." }, { status: 404 });
  return NextResponse.json({ ok: true });
}
