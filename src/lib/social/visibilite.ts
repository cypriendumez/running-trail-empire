import type { SupabaseClient } from "@supabase/supabase-js";
import { bloqueEntre } from "./blocages";

/**
 * Les athlètes qui ont décoché « visible dans la communauté » (Paramètres).
 *
 * ⚠️ À LIRE AVEC LE CLIENT ADMIN, JAMAIS AVEC CELUI DE L'ATHLÈTE CONNECTÉ. Le réglage
 * vit dans `notifications` (type `user_settings`), dont la politique `notifs_all_own`
 * ne laisse voir à chacun QUE ses propres lignes. Lu avec la session de l'athlète, cet
 * ensemble ne contenait donc au mieux que lui-même : la case décochée par quelqu'un
 * d'autre n'avait AUCUN effet, il apparaissait quand même dans les suggestions, la
 * recherche et — désormais — l'appariement des contacts. Constaté le 22/09/2026 en
 * relisant la politique (migration 001, ligne 397), pas en le voyant : avec un seul
 * inscrit, une liste « complète » ressemble à une liste juste.
 */
export async function athletesMasques(admin: SupabaseClient): Promise<Set<string>> {
  const { data, error } = await admin.from("notifications").select("user_id, data").eq("type", "user_settings");
  // Une lecture en échec ne doit pas EXPOSER : on masque tout le monde plutôt que personne.
  if (error) return new Set(["*"]);
  const masques = new Set<string>();
  for (const row of data ?? []) {
    const settings = (row as { data?: Record<string, unknown> }).data ?? {};
    if (settings.communityVisible === false) masques.add(String((row as { user_id: string }).user_id));
  }
  return masques;
}

/** Vrai si l'athlète est masqué — ou si la liste n'a pas pu être lue (`*`). */
export const estMasque = (masques: Set<string>, id: string) => masques.has("*") || masques.has(id);

/**
 * Un AUTRE athlète existe-t-il pour les autres ? Inscription achevée ET pas masqué.
 * `null` = lecture impossible (la route le dit : panne ≠ introuvable).
 *
 * ⚠️ NÉ D'UNE FUITE TROUVÉE EN RELECTURE (29/11/2026) : la page profil écartait masqués
 * et inachevés, mais `/api/social/feed?auteur=` et `POST /api/social/follow` non. Un
 * identifiant suffisait à lire les publications d'un athlète qui s'était masqué, ou à
 * s'abonner à lui. Une seule règle, appelée par les trois.
 */
export async function athleteAccessible(admin: SupabaseClient, id: string, visiteur?: string): Promise<boolean | null> {
  const [{ data, error }, masques, bloque] = await Promise.all([
    admin.from("athletes_publics").select("onboarding_completed").eq("id", id).maybeSingle(),
    athletesMasques(admin),
    // 29/11/2026 : un blocage, dans un sens ou dans l'autre, efface aussi l'athlète.
    visiteur ? bloqueEntre(admin, id, visiteur) : Promise.resolve(false),
  ]);
  if (error || bloque === null) return null;
  if (!data || (data as { onboarding_completed?: boolean | null }).onboarding_completed !== true) return false;
  if (bloque) return false;
  return !estMasque(masques, id);
}

/**
 * Un membre d'une ligue apparaît-il SANS nom ni photo pour le visiteur ? Oui s'il a décoché
 * « profil visible dans les ligues » OU « visible dans la communauté » (relecture du 16/12/2026 :
 * ce second réglage n'était pas lu par les ligues), s'il y a un blocage entre eux, ou si l'une des
 * lectures a échoué (`null`, ou `*` pour les masqués) : jamais exposer sur une panne.
 */
export function membreAnonyme(o: {
  id: string;
  reglages: Map<string, Record<string, unknown>> | null;
  bloques: Set<string> | null;
  masques: Set<string>;
}): boolean {
  return o.reglages === null || o.reglages.get(o.id)?.leaguePublic === false
    || o.bloques === null || o.bloques.has(o.id) || estMasque(o.masques, o.id);
}

export { bloquesPour } from "./blocages";
