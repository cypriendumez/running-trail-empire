/**
 * LECTURE DU BILAN PAR SOURCE (serveur, administration seulement).
 *
 * ⚠️ PostgREST plafonne à 1 000 lignes par requête, en silence : on pagine, avec une borne
 * haute, et la réponse DIT quand elle est tronquée au lieu d'afficher un total plausible et faux.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { agregerParMois, type BilanMois, type LigneStat } from "@/lib/races/sourcesSuivies";

const PAS = 1000;
const LIGNES_MAX = 100_000;

export type Bilan =
  | { ok: true; lignes: BilanMois[]; lues: number; tronque: boolean }
  | { ok: false; erreur: string };

export async function lireBilanSources(admin: SupabaseClient, opts: { depuis?: string } = {}): Promise<Bilan> {
  const brut: LigneStat[] = [];
  for (let debut = 0; debut < LIGNES_MAX; debut += PAS) {
    let q = admin.from("race_source_stats").select("day, source, race_id, views, clicks");
    if (opts.depuis) q = q.gte("day", opts.depuis);
    const { data, error } = await q
      .order("day", { ascending: true }).order("source", { ascending: true }).order("race_id", { ascending: true })
      .range(debut, debut + PAS - 1);
    // Table absente (migration 055 pas encore passée) ou panne : le dire, jamais « 0 visite ».
    if (error) return { ok: false, erreur: error.message };
    const lot = (data ?? []) as LigneStat[];
    brut.push(...lot);
    if (lot.length < PAS) break;
  }
  return { ok: true, lignes: agregerParMois(brut), lues: brut.length, tronque: brut.length >= LIGNES_MAX };
}
