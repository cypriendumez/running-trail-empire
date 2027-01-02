export const dynamic = "force-dynamic";
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { amisMutuels, procheDe, type Lien } from "@/lib/social/amis";
import { bloquesPour } from "@/lib/social/blocages";
import { athletesMasques, estMasque } from "@/lib/social/visibilite";
import { stripProfileSecrets } from "@/lib/profile/safe";

/**
 * GET → `amis` : les athlètes avec qui on peut échanger (ceux qu'on suit ET qui nous suivent) ;
 *       `reseau` : TOUS mes abonnés et abonnements, pour la recherche de la messagerie
 *       (06/12/2026), chacun avec ce qui le lie à moi.
 *
 * ⚠️ ON NE REND QUE LE NOM, L'AVATAR ET L'IDENTIFIANT. Une liste de contacts n'a aucune raison
 * de transporter l'e-mail, la clé de montre ou le poids de quelqu'un — et
 * `stripProfileSecrets` existe précisément parce qu'une fuite de ce genre a déjà eu lieu.
 * Le réseau ne sort que des gens DÉJÀ liés à moi : rien d'un annuaire.
 */
export async function GET() {
  const sb = await createClient();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) return NextResponse.json({ error: "Non authentifié" }, { status: 401 });
  const admin = createAdminClient();
  // Les deux sens en une seule lecture, demandes comprises : « Demande envoyée » n'est ni
  // « suivi » ni « rien ». `amisMutuels` ne compte que les liens acceptés.
  const [{ data, error }, bloques] = await Promise.all([
    admin.from("follows").select("follower_id,following_id,status")
      .or(`follower_id.eq.${user.id},following_id.eq.${user.id}`),
    bloquesPour(admin, user.id),
  ]);
  if (error || bloques === null) return NextResponse.json({ error: "Lecture impossible" }, { status: 500 });
  const liens = (data ?? []) as Lien[];
  // Un athlète bloqué (dans un sens ou l'autre) ne se cherche pas et ne s'écrit pas ici.
  const proches = procheDe(user.id, liens).filter((p) => !bloques.has(p.id));
  const idsAmis = new Set(amisMutuels(user.id, liens).filter((id) => !bloques.has(id)));
  if (proches.length === 0) return NextResponse.json({ amis: [], reseau: [] });

  const [{ data: profils, error: eProfils }, masques] = await Promise.all([
    admin.from("profiles").select("id, full_name, avatar_url, onboarding_completed").in("id", proches.map((p) => p.id)),
    // Un ami reste joignable quoi qu'il en soit (plus bas) : seuls les autres se vérifient.
    athletesMasques(admin, proches.map((p) => p.id).filter((id) => !idsAmis.has(id))),
  ]);
  // Sans les noms, la recherche ne trouverait personne : on le dit au lieu d'une liste vide.
  // Masqués ou accords illisibles (`*`) : pareil.
  if (eProfils || masques.has("*")) return NextResponse.json({ error: "Lecture impossible" }, { status: 500 });
  // ⚠️ MÊME RÈGLE QUE TOUTE LISTE D'ATHLÈTES (relecture du 06/12/2026) : un athlète MASQUÉ de la
  // communauté ou inscrit à moitié ne se TROUVE pas par son nom — sauf un ami, avec qui la
  // conversation existe déjà.
  const trouvable = new Set((profils ?? [])
    .filter((p) => (p as { onboarding_completed?: boolean | null }).onboarding_completed === true && !estMasque(masques, String(p.id)))
    .map((p) => String(p.id)));
  const fiches = new Map((profils ?? []).map((p) => {
    const net = stripProfileSecrets(p as Record<string, unknown>) as { id: string; full_name?: string; avatar_url?: string };
    return [String(net.id), { id: net.id, nom: net.full_name || "Athlète", avatar: net.avatar_url ?? null }] as const;
  }));
  const amis = [...idsAmis].map((id) => fiches.get(id)).filter((a) => !!a);
  const reseau = proches.flatMap((p) => {
    const f = fiches.get(p.id);
    if (!idsAmis.has(p.id) && !trouvable.has(p.id)) return [];
    return f ? [{ ...f, ilMeSuit: p.ilMeSuit, jeSuis: p.jeSuis, ami: idsAmis.has(p.id) }] : [];
  });
  return NextResponse.json({ amis, reseau });
}
