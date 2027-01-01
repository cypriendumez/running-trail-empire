/**
 * LE SOCLE COMMUN DES LIAISONS DIRECTES (migration 064 : jumelles, place réservée, heure de départ).
 * Sans lui, une marque dont la table existe se laisserait relier, puis chaque séance serait refusée. Tant qu'il manque,
 * la liaison n'est proposée nulle part. Une panne n'est pas une absence : elle répond `false`, la suite la dira.
 */
import type { SupabaseClient } from "@supabase/supabase-js";

const ABSENT = new Set(["42P01", "PGRST205", "42703", "PGRST204"]);
export async function socleAbsent(admin: SupabaseClient): Promise<boolean> {
  const lectures = await Promise.all([
    admin.from("seances_jumelles").select("user_id").limit(1), admin.from("travaux_en_cours").select("user_id").limit(1), admin.from("workouts").select("debut").limit(1),
  ]);
  return lectures.some(({ error }) => !!error && ABSENT.has(error.code ?? ""));
}
