export const dynamic = "force-dynamic";
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { canSee, type Post } from "@/lib/social/feed";
import { estLigneDeSeance } from "@/lib/social/seances";
import { createAdminClient } from "@/lib/supabase/admin";
import { journaliserEchec, causeStable } from "@/lib/journal/echecServeur";
import { estUuid } from "@/lib/social/amisLiens";
import { appliquerDetailsMasques, DETAILS_MASQUABLES, estComptePrive, etatDeStatut, lireReglages, normaliserDetails, peutVoirProfil } from "@/lib/social/confidentialite";
import { bloquesPour } from "@/lib/social/blocages";
import { avecPhotosValidees } from "@/lib/social/photosClub";
import { athletesSansAccord, athleteAccessible, athletesMasques, estMasque } from "@/lib/social/visibilite";

/**
 * Fil d'actualité : ses propres publications et celles des athlètes suivis.
 *
 * La visibilité est appliquée DEUX FOIS — par les politiques RLS de PostgreSQL, qui
 * sont la vraie barrière, puis par `canSee` ici. Ce n'est pas de la redondance
 * inutile : une erreur de politique ne provoque aucun plantage, elle affiche
 * simplement la sortie de quelqu'un à qui ne devait pas la voir. Le second filtre
 * rend ce défaut visible en test au lieu d'en production.
 */
export async function GET(req: Request) {
  const sb = await createClient();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) return NextResponse.json({ error: "Non authentifié" }, { status: 401 });

  const url = new URL(req.url);
  const limit = Math.min(50, Number(url.searchParams.get("limit") ?? 20));
  const clubId = url.searchParams.get("club") || null;
  // `?auteur=<id>` : les publications d'UN athlète, pour son profil (29/11/2026).
  const auteur = url.searchParams.get("auteur");
  if (auteur !== null && !estUuid(auteur)) return NextResponse.json({ error: "Identifiant invalide" }, { status: 400 });

  const { data: following, error: eSuivis } = await sb.from("follows")
    .select("following_id").eq("follower_id", user.id).eq("status", "accepted");
  // ⚠️ Une panne n'est ni « tu ne suis personne » ni « compte privé » (relecture du 29/11).
  if (eSuivis) return NextResponse.json({ error: "Fil indisponible" }, { status: 503 });
  const followingIds = new Set((following ?? []).map((f) => String((f as { following_id: string }).following_id)));

  let authors = [user.id, ...followingIds];

  if (auteur) {
    // ⚠️ UN COMPTE PRIVÉ NE MONTRE RIEN À QUI N'EST PAS ABONNÉ ACCEPTÉ, pas même ses
    // publications « publiques » : c'est ce que promet le réglage. Lecture du réglage
    // en échec = privé (jamais exposer par panne).
    const soiMeme = auteur === user.id;
    // Masqué ou inscription inachevée : il n'existe pas pour les autres (comme sa page).
    if (!soiMeme) {
      const accessible = await athleteAccessible(createAdminClient(), auteur, user.id);
      if (accessible === null) return NextResponse.json({ error: "Fil indisponible" }, { status: 503 });
      if (!accessible) return NextResponse.json({ error: "Athlète introuvable" }, { status: 404 });
    }
    const prive = soiMeme ? false : await estComptePrive(createAdminClient(), auteur);
    if (prive === null) return NextResponse.json({ error: "Fil indisponible" }, { status: 503 });
    const etat = etatDeStatut(followingIds.has(auteur) ? "accepted" : null);
    if (!peutVoirProfil({ soiMeme, prive, etat })) return NextResponse.json({ posts: [], followingCount: followingIds.size, prive: true });
    authors = [auteur];
  }

  // ── Filtre par club ─────────────────────────────────────────────────────────
  // On restreint aux MEMBRES du club, et on n'y inclut l'utilisateur que s'il en est
  // lui-même membre : voir ses propres sorties dans le fil d'un club qu'on ne suit
  // pas laisserait croire qu'on y a publié.
  if (clubId) {
    const { data: membres, error: errMembres } = await sb.from("club_members")
      .select("user_id").eq("club_id", clubId);
    if (errMembres) return NextResponse.json({ error: "Club indisponible" }, { status: 400 });
    // Un membre qui s'est masqué de la communauté n'apparaît pas non plus dans le fil
    // de son club (relecture du 29/11/2026) ; liste des masqués illisible = personne.
    // L'accord santé des auteurs se lit plus bas, pour tous les fils.
    const masques = await athletesMasques(createAdminClient(), []);
    authors = (membres ?? []).map((m) => String((m as { user_id: string }).user_id)).filter((id) => id === user.id || !estMasque(masques, id));
    // Un club sans membre visible ne doit pas retomber sur le fil général : mieux
    // vaut un fil vide, qui dit la vérité, qu'un fil qui montre autre chose.
    if (!authors.length) return NextResponse.json({ posts: [], followingCount: followingIds.size, clubId });
  }
  const { data: rows, error } = await sb.from("activity_posts")
    // ⚠️ La contrainte de clé étrangère est NOMMÉE explicitement, et ce n'est pas
    // du zèle : `profiles` est atteignable depuis `activity_posts` par DEUX chemins
    // (la clé `user_id`, et un lien plusieurs-à-plusieurs via `post_kudos`).
    // Sans la lever, PostgREST refuse de choisir et répond 300 (PGRST201) — le fil
    // entier restait vide, sans la moindre erreur visible côté athlète.
    .select(`id, user_id, title, body, photo_urls, visibility, kudos_count, comments_count, created_at,
             author:profiles!activity_posts_user_id_fkey(id, full_name, avatar_url),
             workout:workouts!activity_posts_workout_id_fkey(id, title, type, sport, date, distance_km, duration_seconds, elevation_gain_m)`)
    .in("user_id", authors)
    .order("created_at", { ascending: false })
    .limit(limit);

  // ⚠️ PLUS DE `detail: error.message` (16/12/2026) : le texte de Postgres partait au navigateur.
  if (error) {
    await journaliserEchec(null, { source: "fil", userId: user.id, url: "/api/social/feed", message: `Fil d'actualité illisible : ${causeStable(error)}` });
    return NextResponse.json({ error: "Fil indisponible", code: "lecture" }, { status: 500 });
  }

  // 29/11/2026 (relecture) : les auteurs bloqués (dans les deux sens) disparaissent du
  // fil, club compris ; et les détails masqués d'un autre athlète sont retirés ICI, avant
  // l'envoi, comme sur son profil. Préférences illisibles : on retire tout ce qui peut
  // l'être plutôt que de le laisser passer.
  const admin = createAdminClient();
  const auteursAutres = [...new Set(((rows ?? []) as { user_id: string }[]).map((r) => String(r.user_id)).filter((id) => id !== user.id))];
  const [bloques, reglages, sansAccord] = await Promise.all([bloquesPour(admin, user.id), lireReglages(admin, auteursAutres), athletesSansAccord(admin, auteursAutres)]);
  if (bloques === null || sansAccord === null) return NextResponse.json({ error: "Fil indisponible" }, { status: 503 });
  const visibles = ((rows ?? []) as unknown as (Post & Record<string, unknown>)[])
    // Les lignes VIDES sont le social des séances partagées d'office (07/12/2026) : ce ne
    // sont pas des publications, et elles suivent le réglage courant ailleurs (onglet Amis).
    .filter((p) => !estLigneDeSeance(p) && canSee(p, user.id, followingIds) && !bloques.has(String(p.user_id)) && !sansAccord.has(String(p.user_id)))
    .map((p) => {
      const w = (p as { workout?: { title?: string | null; duration_seconds?: number | null; elevation_gain_m?: number | null } | null }).workout;
      if (!w || p.user_id === user.id) return p;
      const masques = reglages === null ? DETAILS_MASQUABLES : normaliserDetails(reglages.get(String(p.user_id))?.detailsMasques);
      return { ...p, workout: appliquerDetailsMasques(w, masques) };
    });

  // Les photos des autres : validées par l'éditeur, ou absentes (02/01/2027, règle Apple 1.2).
  const posts = await avecPhotosValidees(admin, user.id, visibles);
  if (posts === null) return NextResponse.json({ error: "Fil indisponible" }, { status: 503 });

  // Quelles publications ai-je déjà encouragées ? Une seule requête pour tout le
  // fil : interroger post par post aurait multiplié les allers-retours par 20.
  const ids = posts.map((p) => p.id);
  const { data: mine } = ids.length
    ? await sb.from("post_kudos").select("post_id").eq("user_id", user.id).in("post_id", ids)
    : { data: [] };
  const kudoed = new Set((mine ?? []).map((k) => String((k as { post_id: string }).post_id)));

  return NextResponse.json({
    posts: posts.map((p) => ({ ...p, kudoed: kudoed.has(p.id), mine: p.user_id === user.id })),
    // Le fil vide a deux causes très différentes, et l'écran doit savoir laquelle :
    // « tu ne suis personne » appelle l'annuaire, « personne n'a rien publié »
    // appelle la publication. Confondre les deux, c'est un cul-de-sac pour l'athlète.
    followingCount: followingIds.size,
    clubId,
  });
}
