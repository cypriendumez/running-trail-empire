/**
 * TOUS LES OBJECTIFS DE COURSE, PAGE PAR PAGE (06/12/2026).
 *
 * Les tâches quotidiennes lisaient `race_objective` avec une borne (`limit(200)` pour l'heure de
 * départ, `limit(5000)` pour les résultats) : au-delà, des coureurs n'étaient jamais traités, sans
 * un mot. PostgREST rend au plus 1 000 lignes par requête : on lit par pages, triées par `id` (ordre
 * stable), jusqu'à une page incomplète. Une page en échec arrête tout et RENVOIE l'erreur : une
 * lecture partielle ne passe jamais pour la liste complète.
 *
 * ⚠️ SERVEUR SEULEMENT (client admin).
 */
import type { SupabaseClient } from "@supabase/supabase-js";

export const TAILLE_PAGE = 1000;
/** Garde-fou : 200 pages = 200 000 objectifs. Atteint, c'est une erreur, pas une fin de liste. */
export const PAGES_MAX = 200;

export async function lireTousLesObjectifs<T>(
  admin: SupabaseClient,
  colonnes: string,
): Promise<{ data: T[]; error: { message: string } | null }> {
  const tout: T[] = [];
  for (let page = 0; page < PAGES_MAX; page++) {
    const de = page * TAILLE_PAGE;
    const { data, error } = await admin.from("notifications").select(colonnes)
      .eq("type", "race_objective").order("id").range(de, de + TAILLE_PAGE - 1);
    if (error) return { data: tout, error };
    const lignes = (data ?? []) as T[];
    tout.push(...lignes);
    if (lignes.length < TAILLE_PAGE) return { data: tout, error: null };
  }
  return { data: tout, error: { message: `plus de ${PAGES_MAX * TAILLE_PAGE} objectifs : lecture arrêtée` } };
}
