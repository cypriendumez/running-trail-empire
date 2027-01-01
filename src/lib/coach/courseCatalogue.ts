// ─────────────────────────────────────────────────────────────────────────────
//  LA COURSE VISÉE, TELLE QUE LE CATALOGUE LA CONNAÎT (01/01/2027)
//
//  ⚠️ UN TRAIL N'ÉTAIT RECONNU QU'À SON NOM : 42 km et 2 500 m de dénivelé sans le mot « trail » dans le titre étaient préparés comme
//  un marathon sur route (seuil, derniers kilomètres accélérés, aucune côte), alors que le catalogue portait le dénivelé.
//  Le nom suffit toujours ; sinon 30 m de montée par kilomètre (`MONTAGNEUX_M_PAR_KM`), ou un type trail à partir de 30 km.
//  ⚠️ `terrain` est vide sur les 8 235 courses à venir (lu en base le 01/01/2027) : on ne s'y fie pas. Et `trail_s` range aussi des
//  foulées de village et des cross : en dessous de 30 km, le type seul ne change pas une préparation.
//
//  ⚠️ NOM + DATE NE SUFFISENT PAS pour la retrouver : une épreuve publie plusieurs distances le même jour. Deux lignes restantes : on ne
//  choisit pas, la course reste inconnue. Un dénivelé absent n'est pas un dénivelé nul, et la colonne a 0 par défaut : 0 ne mesure rien.
// ─────────────────────────────────────────────────────────────────────────────
import type { SupabaseClient } from "@supabase/supabase-js";
import { causeStable, journaliserEchecUneFois } from "@/lib/journal/echecServeur";
import { MONTAGNEUX_M_PAR_KM } from "@/lib/coach/terrain";

export type CourseCatalogue = { elevation_gain_m: number | null; type: string | null; distance_km: number | null };

const NOM_TRAIL = /trail|utmb|ultra|vertical|\bkv\b|montagne/i;

/** La ligne du catalogue, ou `null` si elle est absente, ambiguë ou illisible. */
export async function courseAuCatalogue(sb: SupabaseClient, o: { race?: string | null; raceDate?: string | null; distanceKm?: number | null }): Promise<CourseCatalogue | null> {
  const km = Number(o.distanceKm);
  if (!o.race || !o.raceDate || !(km > 0)) return null;
  const { data, error } = await sb.from("races").select("elevation_gain_m, type, distance_km")
    .ilike("name", o.race).eq("date", o.raceDate).gte("distance_km", km - 0.5).lte("distance_km", km + 0.5).limit(2);
  // Illisible n'est pas absente : ce matin-là, un trail reconnu à son seul dénivelé se préparerait comme une route.
  if (error) await journaliserEchecUneFois(null, { source: "coach", message: `catalogue des courses illisible : ${causeStable(error)}` });
  return !error && Array.isArray(data) && data.length === 1 ? data[0] as CourseCatalogue : null;
}

const typeTrail = (c: CourseCatalogue | null): boolean => /^(trail|ultra)/.test(String(c?.type ?? ""));

/** Se prépare-t-elle comme un trail ? Au-delà de 45 km, toujours. */
export function estTrail(nom: string | null | undefined, distanceKm: number | null | undefined, c: CourseCatalogue | null): boolean {
  const km = Number(distanceKm) || 0, dplus = c?.elevation_gain_m;
  return NOM_TRAIL.test(nom ?? "") || km > 45
    || (km >= 30 && typeTrail(c))
    || (km > 0 && dplus != null && Number(dplus) / km >= MONTAGNEUX_M_PAR_KM);
}

/** Court-on sur sentier ? Une route qui monte se prépare avec du dénivelé, pas avec des chemins. */
export const surSentier = (nom: string | null | undefined, c: CourseCatalogue | null): boolean => NOM_TRAIL.test(nom ?? "") || typeTrail(c);
