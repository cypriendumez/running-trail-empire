/**
 * LES PHOTOS DU CLUB (07/12/2026). Défaut constaté : l'envoi d'une photo renvoie une adresse
 * de l'application (`/api/messages/piece?c=…`, seau PRIVÉ), mais la publication n'acceptait que
 * les adresses du stockage PUBLIC : la photo était retirée sans un mot, et la publication partait
 * sans elle. Et même enregistrée, seul son auteur aurait pu l'ouvrir.
 *
 * Deux règles, ici, testées :
 *  - une publication ne porte que des photos déposées par SON auteur (jamais un fichier d'autrui,
 *    jamais une adresse extérieure : pixel espion, image changée après coup) ;
 *  - un lecteur ouvre une photo du Club s'il voit une publication qui la porte : mêmes règles que
 *    le fil (`canSee`), blocages compris.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { cheminDeUrl, urlPiece } from "@/lib/messages/piecesJointes";
import { canSee, type Visibility } from "@/lib/social/feed";
import { bloqueEntre } from "@/lib/social/blocages";

export const MAX_PHOTOS_CLUB = 4;

/** Les photos qu'une publication de `auteur` peut porter : les siennes, des images, 4 au plus. */
export function photosDePublication(input: unknown, auteur: string): string[] {
  if (!Array.isArray(input) || !auteur) return [];
  const vues = new Set<string>();
  for (const u of input) {
    const chemin = cheminDeUrl(typeof u === "string" ? u.trim() : u);
    if (!chemin || !chemin.startsWith(`${auteur}/`) || chemin.endsWith(".pdf")) continue;
    vues.add(urlPiece(chemin));
    if (vues.size >= MAX_PHOTOS_CLUB) break;
  }
  return [...vues];
}

/**
 * Le lecteur voit-il une publication du Club qui porte ce fichier ? `null` = on ne sait pas
 * (base illisible) : l'appelant refuse.
 */
export async function photoVueDansClub(admin: SupabaseClient, lecteur: string, chemin: string): Promise<boolean | null> {
  const auteur = chemin.split("/")[0];
  if (!auteur || auteur === lecteur) return auteur === lecteur;
  const { data, error } = await admin.from("activity_posts").select("id, user_id, visibility, created_at")
    .eq("user_id", auteur).contains("photo_urls", [urlPiece(chemin)]).neq("visibility", "private").limit(5);
  if (error) return null;
  const posts = (data ?? []) as { id: string; user_id: string; visibility: Visibility; created_at: string }[];
  if (!posts.length) return false;
  let suivis = new Set<string>();
  if (!posts.some((p) => p.visibility === "public")) {
    const { data: f, error: eF } = await admin.from("follows").select("following_id")
      .eq("follower_id", lecteur).eq("following_id", auteur).eq("status", "accepted").limit(1);
    if (eF) return null;
    suivis = new Set(((f ?? []) as { following_id: string }[]).map((x) => String(x.following_id)));
  }
  if (!posts.some((p) => canSee({ ...p, user_id: String(p.user_id) }, lecteur, suivis))) return false;
  const bloque = await bloqueEntre(admin, auteur, lecteur);
  if (bloque === null) return null;
  return !bloque;
}
