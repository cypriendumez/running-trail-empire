export const dynamic = "force-dynamic";
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { bloqueEntre, bloquesPour } from "@/lib/social/blocages";
import { cleanBody, canComment, MAX_COMMENT } from "@/lib/social/feed";
import { verdictGrossierete } from "@/lib/social/moderation";
import { estLigneDeSeance } from "@/lib/social/seances";

/**
 * Encouragements et commentaires.
 *
 * Les compteurs affichés (`kudos_count`, `comments_count`) ne sont JAMAIS mis à jour
 * ici : ils le sont par trigger PostgreSQL (migration 019). Une route qui oublie de
 * décrémenter laisse un compteur faux à l'écran pour toujours — un chiffre plausible
 * et faux, précisément ce que ce projet traque.
 */
export async function POST(req: Request) {
  const sb = await createClient();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) return NextResponse.json({ error: "Non authentifié" }, { status: 401 });

  const raw = await req.json().catch(() => ({})) as Record<string, unknown>;
  const postId = typeof raw.postId === "string" ? raw.postId : "";
  if (!postId) return NextResponse.json({ error: "Publication manquante" }, { status: 400 });

  // On vérifie que la publication est VISIBLE par le lecteur avant toute écriture.
  // La RLS filtre déjà la lecture, donc une publication invisible remonte `null` :
  // encourager ce qu'on n'a pas le droit de voir devient impossible.
  const { data: post } = await sb.from("activity_posts").select("id, user_id, visibility, created_at, body, photo_urls").eq("id", postId).maybeSingle();
  // Une ligne VIDE est le social d'une séance partagée d'office (07/12/2026) : elle se lit et
  // s'écrit par `/api/social/seance`, qui applique le réglage COURANT de l'athlète.
  if (!post || estLigneDeSeance(post)) return NextResponse.json({ error: "Publication introuvable" }, { status: 404 });
  // 29/11/2026 : entre deux comptes bloqués, ni commentaire ni encouragement (relecture :
  // un compte bloqué pouvait encore commenter les publications publiques de l'autre).
  if (String((post as { user_id: string }).user_id) !== user.id) {
    const bloque = await bloqueEntre(createAdminClient(), String((post as { user_id: string }).user_id), user.id);
    if (bloque === null) return NextResponse.json({ error: "Réessaie dans un instant." }, { status: 503 });
    if (bloque) return NextResponse.json({ error: "Publication introuvable" }, { status: 404 });
  }

  if (raw.action === "comment") {
    const body = cleanBody(raw.body, MAX_COMMENT);
    if (!body) return NextResponse.json({ error: "Commentaire vide" }, { status: 400 });

    // ── GROSSIÈRETÉS ───────────────────────────────────────────────────────────
    // Refusé AVANT toute écriture, et avec le mot en cause : un refus sans motif se
    // lit comme une panne, et l'auteur réessaie à l'identique.
    // ⚠️ `premierGrosMot` NOMME le mot mais ne rattrape pas les lettres espacées
    // (« m e r d e ») : seul `contientGrosMot` les recolle. La porte doit donc être
    // `verdictGrossierete`, qui combine les deux — mesuré, le contournement passait.
    const v = verdictGrossierete(body);
    if (!v.propre) {
      return NextResponse.json(
        { error: v.mot
            ? `Commentaire refusé : « ${v.mot} » n'a pas sa place ici.`
            : "Commentaire refusé : il contient une grossièreté.", motif: "grossierete" },
        { status: 422 },
      );
    }

    // ── QUI A LE DROIT DE COMMENTER ────────────────────────────────────────────
    // Voir et commenter sont deux droits distincts. Compte public : n'importe qui.
    // Compte privé : uniquement les amis, c'est-à-dire un suivi dans les DEUX sens.
    const auteurId = String((post as { user_id: string }).user_id);
    const [{ data: auteur, error: eAuteur }, { data: jeSuis, error: eSuis }, { data: ilMeSuit, error: eSuit }] = await Promise.all([
      // `athletes_publics` et non `profiles` : la RLS de `profiles` ne laisse lire
      // que sa propre ligne, si bien que le drapeau d'un AUTRE athlète revenait
      // toujours nul — et le repli « compte public » s'appliquait à tout le monde.
      // La règle privée n'aurait donc jamais mordu, en silence.
      sb.from("athletes_publics").select("is_private").eq("id", auteurId).maybeSingle(),
      sb.from("follows").select("following_id").eq("follower_id", user.id).eq("following_id", auteurId).eq("status", "accepted").maybeSingle(),
      sb.from("follows").select("following_id").eq("follower_id", auteurId).eq("following_id", user.id).eq("status", "accepted").maybeSingle(),
    ]);
    // Migration 021 en retard : PostgREST renvoie 42703 et `auteur` vaut null. On
    // retombe alors sur « compte public », c'est-à-dire le comportement d'avant —
    // jamais sur un refus général qui bloquerait toute la messagerie sociale.
    // ⚠️ MAIS SEULEMENT POUR 42703 (08/11/2026). Toute autre panne retombait aussi sur « compte
    // public » : un hoquet de la base ouvrait les commentaires d'un compte PRIVÉ à n'importe
    // qui. Et une lecture des suivis ratée faisait refuser un ami. Dans le doute, on ne
    // décide pas : 503, réessayable.
    if ((eAuteur && eAuteur.code !== "42703") || eSuis || eSuit) {
      return NextResponse.json({ error: "Commentaire momentanément impossible, réessaie dans un instant." }, { status: 503 });
    }
    const auteurPrive = Boolean((auteur as { is_private?: boolean } | null)?.is_private);
    const autorise = canComment(
      post as Parameters<typeof canComment>[0], user.id, auteurPrive,
      { suit: !!jeSuis, estSuivi: !!ilMeSuit },
    );
    if (!autorise) {
      return NextResponse.json(
        { error: "Ce compte est privé : seuls ses amis peuvent commenter.", motif: "compte_prive" },
        { status: 403 },
      );
    }

    const { data, error } = await sb.from("post_comments")
      .insert({ post_id: postId, user_id: user.id, body })
      .select("id, body, created_at").single();
    if (error) return NextResponse.json({ error: "Commentaire refusé" }, { status: 500 });
    return NextResponse.json({ comment: data });
  }

  // Encouragement : bascule. La clé primaire (post_id, user_id) rend le double
  // encouragement impossible en base — on n'a pas à s'en remettre au client.
  const { data: existing } = await sb.from("post_kudos")
    .select("post_id").eq("post_id", postId).eq("user_id", user.id).maybeSingle();
  if (existing) {
    // Même asymétrie que pour le suivi : l'ajout vérifiait, le retrait non. Le bouton
    // basculait sur un retrait qui n'avait pas eu lieu, et l'encouragement revenait au
    // rechargement — le genre de « bug fantôme » qu'on ne sait pas reproduire.
    const { error } = await sb.from("post_kudos").delete()
      .eq("post_id", postId).eq("user_id", user.id);
    if (error) return NextResponse.json({ error: "Impossible de retirer l'encouragement" }, { status: 500 });
    return NextResponse.json({ kudoed: false });
  }
  const { error } = await sb.from("post_kudos").insert({ post_id: postId, user_id: user.id });
  if (error) return NextResponse.json({ error: "Encouragement refusé" }, { status: 500 });
  return NextResponse.json({ kudoed: true });
}

/** GET ?postId=… → commentaires d'une publication. */
export async function GET(req: Request) {
  const sb = await createClient();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) return NextResponse.json({ error: "Non authentifié" }, { status: 401 });

  const postId = new URL(req.url).searchParams.get("postId");
  if (!postId) return NextResponse.json({ error: "Publication manquante" }, { status: 400 });

  // La publication d'un compte bloqué (dans un sens ou dans l'autre) : ses commentaires
  // ne se lisent pas plus qu'elle (relecture du 29/11/2026).
  const { data: post, error: ePost } = await sb.from("activity_posts").select("user_id, body, photo_urls").eq("id", postId).maybeSingle();
  if (ePost) return NextResponse.json({ error: "Commentaires momentanément illisibles." }, { status: 503 });
  if (!post || estLigneDeSeance(post)) return NextResponse.json({ error: "Publication introuvable" }, { status: 404 });
  const { data, error } = await sb.from("post_comments")
    // Contrainte nommée pour la même raison que dans le fil : sans elle, PostgREST
    // hésite entre plusieurs chemins vers `profiles` et répond 300.
    .select("id, body, created_at, author:profiles!post_comments_user_id_fkey(id, full_name, avatar_url)")
    .eq("post_id", postId).order("created_at", { ascending: true }).limit(100);
  // Une panne n'est pas « aucun commentaire » (08/11/2026).
  if (error) return NextResponse.json({ error: "Commentaires momentanément illisibles." }, { status: 503 });
  // 29/11/2026 (relecture) : les commentaires d'un compte bloqué (dans un sens ou dans
  // l'autre) disparaissent, même sous la publication d'un tiers.
  const bloques = await bloquesPour(createAdminClient(), user.id);
  if (bloques === null) return NextResponse.json({ error: "Commentaires momentanément illisibles." }, { status: 503 });
  if (bloques.has(String((post as { user_id: string }).user_id))) return NextResponse.json({ error: "Publication introuvable" }, { status: 404 });
  const visibles = (data ?? []).filter((c) => {
    const auteur = (c as { author?: { id?: string } | { id?: string }[] | null }).author;
    const id = Array.isArray(auteur) ? auteur[0]?.id : auteur?.id;
    return !id || !bloques.has(String(id));
  });

  // `mine` : l'écran n'offre « Signaler » que sur les commentaires des autres (30/11/2026).
  return NextResponse.json({
    comments: visibles.map((c) => {
      const auteur = (c as { author?: { id?: string } | { id?: string }[] | null }).author;
      const id = Array.isArray(auteur) ? auteur[0]?.id : auteur?.id;
      return { ...c, mine: id === user.id };
    }),
  });
}
