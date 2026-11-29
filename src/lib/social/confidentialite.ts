import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * COMPTE PUBLIC OU PRIVÉ, COMME SUR STRAVA (Cyprien, 29/11/2026 : « il faut que ce soit
 * facile et simple »).
 *
 *  · Public (par défaut) : tout le monde peut te suivre d'un geste, et voir sur ton
 *    profil ce que tu as publié pour tes abonnés.
 *  · Privé : suivre devient une DEMANDE, que tu acceptes ou refuses ; tant qu'elle
 *    n'est pas acceptée, ton profil ne montre que ton nom et ta photo.
 *
 * Le réglage existait déjà : `profiles.is_private` (migration 021), dans Profil, mais il
 * ne réglait QUE les commentaires. Il commande désormais aussi le suivi, et s'offre dans
 * Paramètres › Confidentialité. La table `follows` portait déjà le statut `pending`,
 * prévu pour ça et jamais utilisé (migration 019) : aucun changement de base.
 */

/** Le statut d'un suivi vu par celui qui suit. */
export type EtatSuivi = "aucun" | "attente" | "suivi";

/** Statut à écrire dans `follows` quand on suit quelqu'un. */
export const statutNouveauSuivi = (cibleEstPrivee: boolean): "pending" | "accepted" =>
  cibleEstPrivee ? "pending" : "accepted";

/** L'état du bouton à partir de la ligne `follows` (ou de son absence). */
export function etatDeStatut(statut: string | null | undefined): EtatSuivi {
  return statut === "accepted" ? "suivi" : statut === "pending" ? "attente" : "aucun";
}

/**
 * Un athlète est-il en compte privé ? La colonne `profiles.is_private` (migration 021,
 * présente en production : vérifié le 29/11/2026).
 *
 * `null` = lecture impossible. ⚠️ Avant la relecture du 29/11, une panne répondait
 * « privé » : rien n'était exposé, mais un compte public s'affichait avec un cadenas et
 * un suivi partait en demande sans que personne ne le sache. Chaque appelant décide
 * désormais : 503 dans les routes, « indisponible » à l'écran — et jamais « public ».
 */
export async function estComptePrive(admin: SupabaseClient, id: string): Promise<boolean | null> {
  const { data, error } = await admin.from("profiles").select("is_private").eq("id", id).maybeSingle();
  if (error) return null;
  if (!data) return true;   // profil absent : on n'expose rien
  return (data as { is_private?: boolean | null }).is_private === true;
}

/**
 * Ce que le visiteur a le droit de voir du profil d'un autre athlète.
 * Soi-même : tout. Public : tout ce qui est publié pour les abonnés si on le suit,
 * les publications publiques sinon. Privé : rien d'autre que le nom et la photo tant
 * que la demande n'est pas acceptée.
 */
export function peutVoirProfil(o: { soiMeme: boolean; prive: boolean; etat: EtatSuivi }): boolean {
  return o.soiMeme || !o.prive || o.etat === "suivi";
}
