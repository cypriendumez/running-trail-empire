import type { SupabaseClient } from "@supabase/supabase-js";
import { estAdmin } from "@/lib/admin/acces";
import { journaliserEchec, causeStable } from "@/lib/journal/echecServeur";
import { SEAU_PJ, urlPiece } from "@/lib/messages/piecesJointes";
import { assurerPost } from "@/lib/social/seances";
import { TYPE_AVIS, litAvis } from "@/lib/avis/store";
import { tableSignalementsAbsente } from "./signaler";
import { contenuVise, estTypeContenu, type TypeContenu } from "./signalementTypes";

/**
 * CE QUE L'ÉDITEUR FAIT D'UN SIGNALEMENT (17/12/2026, audit Apple 1.2).
 *
 * Apple exige que l'éditeur puisse RETIRER le contenu et ÉCARTER son auteur. /admin/signalements
 * ne savait que marquer « traité » : le contenu restait en ligne. Deux gestes, client service
 * role, chaque écriture lue (Supabase RETOURNE ses erreurs) :
 *
 *  · RETIRER le contenu signalé. Une publication, un commentaire, un message, un club, un défi,
 *    une photo : supprimés. Un avis : DÉPUBLIÉ (son texte reste intact, comme la modération de
 *    /admin/avis : directive UE 2019/2161). Une séance : ses textes écrits par l'athlète (titre,
 *    description) effacés et la séance masquée aux autres — l'entraînement lui-même reste, c'est
 *    la donnée du coureur, pas un contenu. Un profil : sa photo retirée (le nom se traite par la
 *    suspension).
 *  · SUSPENDRE l'auteur : bannissement par l'API d'administration de Supabase Auth
 *    (`ban_duration`) — il ne peut plus se connecter ni rafraîchir sa session. Jamais un compte
 *    éditeur, jamais soi-même.
 *
 * Chaque geste réussi marque le signalement « traité » et s'écrit au journal (`error_logs`,
 * source « moderation ») : qui, quoi, quand. Un contenu déjà parti n'est pas une erreur.
 */
export type ActionEditeur = "retirer" | "suspendre";
export const estActionEditeur = (v: unknown): v is ActionEditeur => v === "retirer" || v === "suspendre";

export type ResultatAction = { ok: true; detail: string } | { ok: false; status: number; error: string };

/** La suspension : cent ans (Supabase n'a pas de « pour toujours » ; `none` la lève). */
export const DUREE_SUSPENSION = "876000h";

const ko = (status: number, error: string): ResultatAction => ({ ok: false, status, error });
const URL_ROUTE = "/api/admin/signalements/action";

/** Retire le contenu `contenuId` de type `type`. `deja` : il n'existait plus. */
export async function retirerContenu(admin: SupabaseClient, type: TypeContenu, contenuId: string): Promise<{ ok: true; deja: boolean } | { ok: false; cause: string }> {
  const supprimer = async (table: string, filtres: Record<string, string> = {}) => {
    let q = admin.from(table).delete().eq("id", contenuId);
    for (const [c, v] of Object.entries(filtres)) q = q.eq(c, v);
    const { data, error } = await q.select("id");
    if (error) return { ok: false as const, cause: `${table} : ${causeStable(error)}` };
    return { ok: true as const, deja: !(data ?? []).length };
  };
  switch (type) {
    case "post": return supprimer("activity_posts");
    case "commentaire": return supprimer("post_comments");
    case "message": return supprimer("notifications", { type: "athlete_message" });
    case "club": return supprimer("clubs");
    case "defi": return supprimer("challenges");
    case "profil": {
      const { data, error } = await admin.from("profiles").update({ avatar_url: null }).eq("id", contenuId).select("id");
      if (error) return { ok: false, cause: `profiles : ${causeStable(error)}` };
      return { ok: true, deja: !(data ?? []).length };
    }
    case "avis": {
      const { data: ligne, error: eL } = await admin.from("notifications").select("data").eq("id", contenuId).eq("type", TYPE_AVIS).maybeSingle();
      if (eL) return { ok: false, cause: `avis illisible : ${causeStable(eL)}` };
      const avis = litAvis((ligne as { data?: unknown } | null)?.data ?? null);
      if (!avis || !avis.publie) return { ok: true, deja: true };
      // Dépublié, PAS réécrit : le texte de l'athlète reste tel qu'il l'a écrit.
      const { error } = await admin.from("notifications").update({ data: { ...avis, publie: false } }).eq("id", contenuId).eq("type", TYPE_AVIS);
      if (error) return { ok: false, cause: `avis : ${causeStable(error)}` };
      return { ok: true, deja: false };
    }
    case "seance": {
      const { data: w, error: eW } = await admin.from("workouts").select("user_id").eq("id", contenuId).maybeSingle();
      if (eW) return { ok: false, cause: `séance illisible : ${causeStable(eW)}` };
      if (!w) return { ok: true, deja: true };
      const { error: eT } = await admin.from("workouts").update({ title_custom: null, description: null }).eq("id", contenuId);
      // Colonnes absentes (migration pas passée) : il n'y a pas de texte à effacer, on masque quand même.
      if (eT && eT.code !== "42703") return { ok: false, cause: `séance : ${causeStable(eT)}` };
      const postId = await assurerPost(admin, contenuId, String((w as { user_id: string }).user_id), "private");
      if (!postId) return { ok: false, cause: "séance : ligne sociale illisible" };
      const { error: eV } = await admin.from("activity_posts").update({ visibility: "private" }).eq("id", postId);
      if (eV) return { ok: false, cause: `séance non masquée : ${causeStable(eV)}` };
      return { ok: true, deja: false };
    }
    case "photo": {
      const { data, error } = await admin.from("seance_photos").delete().eq("id", contenuId).select("chemin, user_id");
      if (error) return { ok: false, cause: `seance_photos : ${causeStable(error)}` };
      const lignes = (data ?? []) as { chemin: string; user_id: string }[];
      if (!lignes.length) return { ok: true, deja: true };
      // Le fichier aussi, s'il ne sert plus ailleurs (même règle que le retrait par l'auteur).
      // Un doute (lecture en panne) le garde : la photo n'est de toute façon plus servie.
      for (const { chemin, user_id } of lignes) {
        const [encore, club, messages] = await Promise.all([
          admin.from("seance_photos").select("id").eq("chemin", chemin).limit(1),
          admin.from("activity_posts").select("id").eq("user_id", user_id).contains("photo_urls", [urlPiece(chemin)]).limit(1),
          admin.from("notifications").select("id").contains("data", { attachments: [{ url: urlPiece(chemin) }] }).limit(1),
        ]);
        if (encore.error || club.error || messages.error) continue;
        if ((encore.data ?? []).length || (club.data ?? []).length || (messages.data ?? []).length) continue;
        const { error: eS } = await admin.storage.from(SEAU_PJ).remove([chemin]);
        if (eS) await journaliserEchec(admin, { source: "moderation", url: URL_ROUTE, message: `Photo retirée, fichier non supprimé : ${causeStable(eS)}` });
      }
      return { ok: true, deja: false };
    }
  }
}

/** Suspend (bannit) le compte `auteur`. Jamais un éditeur, jamais soi-même. */
export async function suspendreAuteur(admin: SupabaseClient, auteur: string, editeur: string): Promise<{ ok: true } | { ok: false; status: number; cause: string }> {
  if (auteur === editeur) return { ok: false, status: 400, cause: "On ne se suspend pas soi-même." };
  const { data, error } = await admin.auth.admin.getUserById(auteur);
  if (error && /not.?found/i.test(error.message ?? "")) return { ok: false, status: 404, cause: "Compte introuvable (déjà supprimé ?)." };
  if (error) return { ok: false, status: 503, cause: `compte illisible : ${causeStable(error)}` };
  if (!data?.user) return { ok: false, status: 404, cause: "Compte introuvable (déjà supprimé ?)." };
  if (estAdmin(data.user.email)) return { ok: false, status: 400, cause: "On ne suspend pas un compte éditeur." };
  const { error: eBan } = await admin.auth.admin.updateUserById(auteur, { ban_duration: DUREE_SUSPENSION });
  if (eBan) return { ok: false, status: 500, cause: `suspension refusée : ${causeStable(eBan)}` };
  return { ok: true };
}

/** Le geste de l'éditeur sur le signalement `id` : relit la ligne, agit, marque traité, journalise. */
export async function agirSurSignalement(admin: SupabaseClient, o: { editeur: string; id: string; action: ActionEditeur }): Promise<ResultatAction> {
  const { data: s, error: eS } = await admin.from("signalements").select("id, type_contenu, contenu_id, auteur_id, precisions").eq("id", o.id).maybeSingle();
  if (eS) return tableSignalementsAbsente(eS) ? ko(503, "Table signalements absente : migration 048 à exécuter.") : ko(503, "Signalement illisible, réessaie.");
  if (!s) return ko(404, "Signalement introuvable");
  const ligne = s as { type_contenu: unknown; contenu_id: string; auteur_id: string | null; precisions?: string | null };
  if (!estTypeContenu(ligne.type_contenu)) return ko(400, "Type de contenu inconnu");
  // Signalement de repli (avant 059) : on vise la séance, la photo ou l'avis nommé, pas le profil.
  const vise = contenuVise(ligne.type_contenu, ligne.contenu_id, ligne.precisions);
  const type = vise.type;

  let detail: string;
  if (o.action === "retirer") {
    const r = await retirerContenu(admin, type, vise.id);
    if (!r.ok) {
      await journaliserEchec(admin, { source: "moderation", userId: o.editeur, url: URL_ROUTE, message: `Contenu NON retiré (${type}) : ${r.cause}`, meta: { signalement: o.id } });
      return ko(500, "Contenu non retiré, réessaie (l'échec est au journal).");
    }
    detail = r.deja ? "Contenu déjà disparu." : type === "avis" ? "Avis dépublié." : type === "seance" ? "Textes de la séance effacés, séance masquée." : type === "profil" ? "Photo de profil retirée." : "Contenu supprimé.";
  } else {
    if (!ligne.auteur_id) return ko(400, "Auteur inconnu : rien à suspendre.");
    const r = await suspendreAuteur(admin, ligne.auteur_id, o.editeur);
    if (!r.ok) {
      if (r.status >= 500) await journaliserEchec(admin, { source: "moderation", userId: o.editeur, url: URL_ROUTE, message: `Auteur NON suspendu : ${r.cause}`, meta: { signalement: o.id } });
      return ko(r.status, r.cause);
    }
    detail = "Auteur suspendu : il ne peut plus se connecter.";
  }

  // Le geste est fait : il s'écrit au journal, PUIS le signalement sort de la file.
  await journaliserEchec(admin, {
    source: "moderation", userId: o.editeur, url: URL_ROUTE,
    message: o.action === "retirer" ? `Éditeur : contenu retiré (${type})` : "Éditeur : auteur suspendu",
    meta: { signalement: o.id, type, contenu: vise.id, auteur: ligne.auteur_id },
  });
  const { error: eT } = await admin.from("signalements").update({ statut: "traite", traite_at: new Date().toISOString() }).eq("id", o.id);
  if (eT) {
    await journaliserEchec(admin, { source: "moderation", userId: o.editeur, url: URL_ROUTE, message: `Signalement non marqué traité : ${causeStable(eT)}`, meta: { signalement: o.id } });
    return { ok: true, detail: `${detail} (Le signalement n'a pas pu être marqué traité : le faire à la main.)` };
  }
  return { ok: true, detail };
}
