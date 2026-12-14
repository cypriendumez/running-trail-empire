export const dynamic = "force-dynamic";
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { accesSeance, assurerPost, extraireMentions, fichesDe, notifierSocial, socialDesSeances, SOCIAL_VIDE, visibilitePostDe } from "@/lib/social/seances";
import { canComment, cleanBody, MAX_COMMENT } from "@/lib/social/feed";
import { verdictGrossierete } from "@/lib/social/moderation";
import { bloquesPour } from "@/lib/social/blocages";
import { estUuid } from "@/lib/social/amisLiens";
import { autoriserPartage } from "@/lib/auth/limiteur";

/**
 * LIKES, COMMENTAIRES ET @MENTIONS SOUS UNE SÉANCE (07/12/2026).
 *
 * GET  ?workoutId=…  → likes, aimeurs, commentaires.
 * POST { workoutId, action: "aimer" | "commenter" | "masquer" | "montrer", texte? }
 *
 * ⚠️ TOUT PASSE PAR `accesSeance` AVANT LA MOINDRE ÉCRITURE : on n'aime ni ne commente ce
 * qu'on n'a pas le droit de voir, et une séance invisible répond 404 (pas 403, qui en
 * trahirait l'existence). Les écritures passent par le client admin APRÈS ce contrôle,
 * parce que la séance d'un autre n'a souvent pas encore de ligne `activity_posts`.
 * Les compteurs ne sont jamais touchés ici : ce sont les déclencheurs de la base.
 */
const MAX_MENTIONS = 5;

export async function GET(req: Request) {
  const sb = await createClient();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) return NextResponse.json({ error: "Non authentifié" }, { status: 401 });
  const workoutId = new URL(req.url).searchParams.get("workoutId");
  if (!estUuid(workoutId)) return NextResponse.json({ error: "Séance manquante" }, { status: 400 });

  const admin = createAdminClient();
  const acces = await accesSeance(admin, user.id, workoutId);
  if (!acces.ok) return NextResponse.json({ error: acces.statut === 404 ? "Séance introuvable" : "Réessaie dans un instant." }, { status: acces.statut });
  const social = await socialDesSeances(admin, user.id, [workoutId]);
  if (social === null) return NextResponse.json({ error: "Réessaie dans un instant." }, { status: 503 });
  const s = social.get(workoutId) ?? SOCIAL_VIDE;
  if (!s.postId) return NextResponse.json({ social: s, commentaires: [] });

  const [{ data, error }, bloques] = await Promise.all([
    admin.from("post_comments").select("id, user_id, body, created_at").eq("post_id", s.postId).order("created_at", { ascending: true }).limit(200),
    bloquesPour(admin, user.id),
  ]);
  // Une panne n'est pas « aucun commentaire ».
  if (error || bloques === null) return NextResponse.json({ error: "Commentaires momentanément illisibles." }, { status: 503 });
  const lignes = ((data ?? []) as { id: string; user_id: string; body: string; created_at: string }[])
    .filter((c) => !bloques.has(String(c.user_id)));
  const fiches = await fichesDe(admin, lignes.map((c) => String(c.user_id)));
  if (fiches === null) return NextResponse.json({ error: "Commentaires momentanément illisibles." }, { status: 503 });
  return NextResponse.json({
    social: s,
    commentaires: lignes.map((c) => ({
      id: c.id, texte: c.body, at: c.created_at,
      auteur: fiches.get(String(c.user_id)) ?? { id: String(c.user_id), nom: "Athlète", avatar: null },
      mien: String(c.user_id) === user.id,
    })),
  });
}

export async function POST(req: Request) {
  const sb = await createClient();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) return NextResponse.json({ error: "Non authentifié" }, { status: 401 });
  const raw = await req.json().catch(() => ({})) as Record<string, unknown>;
  const workoutId = typeof raw.workoutId === "string" ? raw.workoutId : "";
  if (!estUuid(workoutId)) return NextResponse.json({ error: "Séance manquante" }, { status: 400 });
  const action = raw.action;

  const admin = createAdminClient();
  const acces = await accesSeance(admin, user.id, workoutId);
  if (!acces.ok) return NextResponse.json({ error: acces.statut === 404 ? "Séance introuvable" : "Réessaie dans un instant." }, { status: acces.statut });

  // ── MASQUER / MONTRER : l'auteur seul ──────────────────────────────────────
  if (action === "masquer" || action === "montrer") {
    if (!acces.soiMeme) return NextResponse.json({ error: "Séance introuvable" }, { status: 404 });
    // Une publication écrite garde la visibilité choisie en la publiant : « montrer » la
    // remettrait en « abonnés » (une publique rétrogradée sans le vouloir).
    if (acces.post && !acces.post.vide) return NextResponse.json({ error: "Séance publiée dans le Club : change sa visibilité depuis ta publication.", motif: "publiee" }, { status: 409 });
    // Montrer = revenir à la règle du réglage « Mes activités visibles par », que
    // `accesSeance` relit à chaque fois : la ligne ne porte que « masquée » ou non.
    const visibility: "followers" | "private" = action === "montrer" ? "followers" : "private";
    const postId = await assurerPost(admin, workoutId, user.id, visibility);
    if (!postId) return NextResponse.json({ error: "Réessaie dans un instant." }, { status: 503 });
    const { error } = await admin.from("activity_posts").update({ visibility }).eq("id", postId).eq("user_id", user.id);
    if (error) return NextResponse.json({ error: "Réessaie dans un instant." }, { status: 503 });
    return NextResponse.json({ masquee: visibility === "private" });
  }

  const visibiliteNeuve = visibilitePostDe(acces.reglage);

  // ── AIMER (bascule) ─────────────────────────────────────────────────────────
  if (action === "aimer") {
    // Comme sur Strava : on n'aime pas sa propre séance (et la ligue ne se l'offre pas).
    if (acces.soiMeme) return NextResponse.json({ error: "Tu ne peux pas aimer ta propre séance." }, { status: 400 });
    const postId = acces.post?.id ?? await assurerPost(admin, workoutId, acces.auteur, VISIBILITE_AUTO);
    if (!postId) return NextResponse.json({ error: "Réessaie dans un instant." }, { status: 503 });
    const { data: deja, error: eD } = await admin.from("post_kudos").select("post_id").eq("post_id", postId).eq("user_id", user.id).maybeSingle();
    if (eD) return NextResponse.json({ error: "Réessaie dans un instant." }, { status: 503 });
    if (deja) {
      const { error } = await admin.from("post_kudos").delete().eq("post_id", postId).eq("user_id", user.id);
      if (error) return NextResponse.json({ error: "Impossible de retirer le j'aime." }, { status: 503 });
      return NextResponse.json({ aime: false });
    }
    const { error } = await admin.from("post_kudos").insert({ post_id: postId, user_id: user.id });
    // Double clic : la clé primaire (post_id, user_id) refuse le doublon, le like existe.
    if (error && error.code !== "23505") return NextResponse.json({ error: "J'aime refusé, réessaie." }, { status: 503 });
    // Un like retiré puis remis ne renotifie pas : une notification par aimeur et par séance.
    if (!error) {
      const { data: dejaNotifie, error: eN } = await admin.from("notifications").select("id").eq("user_id", acces.auteur).eq("type", "social")
        .eq("data->>genre", "aime").eq("data->>de", user.id).eq("data->>workout_id", workoutId).limit(1);
      if (!eN && !dejaNotifie?.length) await notifierSocial(admin, { destinataires: [acces.auteur], de: user.id, genre: "aime", workoutId });
    }
    return NextResponse.json({ aime: true });
  }

  // ── COMMENTER (avec @mentions) ──────────────────────────────────────────────
  if (action === "commenter") {
    const texte = cleanBody(raw.texte, MAX_COMMENT);
    if (!texte) return NextResponse.json({ error: "Commentaire vide" }, { status: 400 });
    const v = verdictGrossierete(texte);
    if (!v.propre) {
      return NextResponse.json({ error: v.mot ? `Commentaire refusé : « ${v.mot} » n'a pas sa place ici.` : "Commentaire refusé : il contient une grossièreté.", motif: "grossierete" }, { status: 422 });
    }
    // Compte privé : seuls les amis (suivi dans les deux sens) commentent. Même règle que le Club.
    const autorise = canComment(
      { id: acces.post?.id ?? "", user_id: acces.auteur, visibility: acces.post && (!acces.post.vide || acces.post.visibility === "private") ? acces.post.visibility : visibiliteNeuve } as Parameters<typeof canComment>[0],
      user.id, acces.prive, { suit: acces.suit, estSuivi: acces.estSuivi },
    );
    if (!autorise) return NextResponse.json({ error: "Ce compte est privé : seuls ses amis peuvent commenter.", motif: "compte_prive" }, { status: 403 });
    // Une rafale de commentaires (script, doigt coincé) inonderait les notifications de
    // l'auteur et des mentionnés : 10 par minute et par athlète, compteur partagé en base.
    // Après les refus (vide, grossier, compte privé) : seul un commentaire qui part compte.
    if (!(await autoriserPartage(admin, `commentaire:${user.id}`, COMMENTAIRES_PAR_MINUTE, 60_000))) {
      return NextResponse.json({ error: "Doucement : trop de commentaires d'affilée. Réessaie dans une minute.", motif: "debit" }, { status: 429 });
    }

    const postId = acces.post?.id ?? await assurerPost(admin, workoutId, acces.auteur, VISIBILITE_AUTO);
    if (!postId) return NextResponse.json({ error: "Réessaie dans un instant." }, { status: 503 });
    const { data: c, error } = await admin.from("post_comments").insert({ post_id: postId, user_id: user.id, body: texte }).select("id, created_at").single();
    if (error || !c) return NextResponse.json({ error: "Commentaire refusé, réessaie." }, { status: 503 });

    // Mentions : uniquement des gens liés à l'auteur du commentaire (suivi accepté dans un
    // sens ou l'autre), non bloqués, et qui VOIENT la séance — sinon la notification
    // révélerait une séance qu'ils n'ont pas le droit de voir.
    const mentionnes = await mentionnesDe(admin, user.id, texte);
    const verifies: string[] = [];
    for (const id of mentionnes.slice(0, MAX_MENTIONS)) {
      if (id === acces.auteur) { verifies.push(id); continue; }
      const a = await accesSeance(admin, id, workoutId);
      if (a.ok) verifies.push(id);
    }
    await notifierSocial(admin, { destinataires: verifies, de: user.id, genre: "mentionne", workoutId, extrait: texte });
    await notifierSocial(admin, { destinataires: [acces.auteur].filter((id) => !verifies.includes(id)), de: user.id, genre: "commente", workoutId, extrait: texte });
    const fiches = await fichesDe(admin, [user.id]);
    return NextResponse.json({
      commentaire: { id: (c as { id: string }).id, texte, at: (c as { created_at: string }).created_at, auteur: fiches?.get(user.id) ?? { id: user.id, nom: "Moi", avatar: null }, mien: true },
    });
  }

  // ── SUPPRIMER UN COMMENTAIRE : le sien, ou n'importe lequel sous SA séance ────
  if (action === "supprimerCommentaire") {
    const commentId = typeof raw.commentId === "string" ? raw.commentId : "";
    if (!estUuid(commentId) || !acces.post) return NextResponse.json({ error: "Commentaire introuvable" }, { status: 404 });
    const { data: c, error: eC } = await admin.from("post_comments").select("id, user_id").eq("id", commentId).eq("post_id", acces.post.id).maybeSingle();
    if (eC) return NextResponse.json({ error: "Réessaie dans un instant." }, { status: 503 });
    if (!c || (String((c as { user_id: string }).user_id) !== user.id && !acces.soiMeme)) return NextResponse.json({ error: "Commentaire introuvable" }, { status: 404 });
    const { error } = await admin.from("post_comments").delete().eq("id", commentId).eq("post_id", acces.post.id);
    if (error) return NextResponse.json({ error: "Suppression impossible, réessaie." }, { status: 503 });
    return NextResponse.json({ supprime: true });
  }

  return NextResponse.json({ error: "Action inconnue" }, { status: 400 });
}

/**
 * ⚠️ LA LIGNE CRÉÉE D'OFFICE NE PORTE AUCUNE RÈGLE DE VISIBILITÉ (relecture du 07/12/2026).
 * Écrire ici une copie du réglage (« public ») la figeait : passé ensuite en « moi seul »,
 * l'athlète restait lisible par le fil du Club et `/api/social/interact`, qui lisent cette
 * copie. La ligne vaut donc « followers » (ou « private » si masquée), ces deux routes
 * IGNORENT les lignes vides (sans texte ni photo), et seule `accesSeance` décide, sur le
 * réglage COURANT.
 */
const VISIBILITE_AUTO = "followers" as const;
const COMMENTAIRES_PAR_MINUTE = 10;

/** Les gens que `moi` peut mentionner, retrouvés dans le texte. */
async function mentionnesDe(admin: ReturnType<typeof createAdminClient>, moi: string, texte: string): Promise<string[]> {
  if (!texte.includes("@")) return [];
  const [{ data, error }, bloques] = await Promise.all([
    admin.from("follows").select("follower_id, following_id").eq("status", "accepted").or(`follower_id.eq.${moi},following_id.eq.${moi}`),
    bloquesPour(admin, moi),
  ]);
  if (error || bloques === null) return [];
  const ids = [...new Set((data ?? []).map((l) => {
    const r = l as { follower_id: string; following_id: string };
    return String(r.follower_id) === moi ? String(r.following_id) : String(r.follower_id);
  }))].filter((id) => id !== moi && !bloques.has(id));
  const fiches = await fichesDe(admin, ids);
  if (fiches === null) return [];
  return extraireMentions(texte, [...fiches.values()]);
}
