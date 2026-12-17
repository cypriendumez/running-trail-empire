// ─────────────────────────────────────────────────────────────────────────────
//  POSITION D'ENTRAÎNEMENT
//  intervals.icu n'expose aucune latitude/longitude sur l'activité elle-même :
//  ni dans la liste, ni dans le détail. Les coordonnées ne vivent que dans le
//  FLUX `latlng`, et sous une forme peu évidente — `data` contient les latitudes,
//  `data2` les longitudes (et non des paires [lat, lon] comme on s'y attendrait).
// ─────────────────────────────────────────────────────────────────────────────
import { fetchIntervals } from "@/lib/intervals/limite";
import type { SupabaseClient } from "@supabase/supabase-js";
import { enteteIntervals } from "@/lib/intervals/auth";
import { journaliserEchecUneFois, causeStable } from "@/lib/journal/echecServeur";

const BASE = "https://intervals.icu/api/v1";

/** Point de départ d'une activité, ou null si elle n'a pas de trace GPS (tapis, intérieur). */
export async function activityStartPoint(
  activityId: string, apiKey: string,
): Promise<{ lat: number; lon: number } | null> {
  try {
    const r = await fetchIntervals(`${BASE}/activity/${activityId}/streams?types=latlng`, {
      headers: { Authorization: enteteIntervals(apiKey) },
      signal: AbortSignal.timeout(15000),
    });
    if (!r.ok) return null;
    const j = await r.json();
    const stream = (Array.isArray(j) ? j : [j]).find((s) => s?.type === "latlng");
    const lat = stream?.data?.[0];
    const lon = stream?.data2?.[0];
    if (typeof lat !== "number" || typeof lon !== "number") return null;
    if (Math.abs(lat) > 90 || Math.abs(lon) > 180) return null;
    return { lat, lon };
  } catch { return null; }
}

/**
 * Rafraîchit la position connue de l'athlète depuis sa dernière séance GPS.
 * Best-effort et peu fréquent : on ne le fait que si la position stockée date de
 * plus de 24 h, pour ne pas ajouter un appel réseau à chaque synchronisation.
 */
export async function refreshAthleteLocation(
  admin: SupabaseClient,
  opts: { userId: string; apiKey: string; activityId: string; lastLocAt?: string | null },
): Promise<{ lat: number; lon: number } | null> {
  if (opts.lastLocAt && Date.now() - new Date(opts.lastLocAt).getTime() < 24 * 3600_000) return null;
  const pt = await activityStartPoint(opts.activityId, opts.apiKey);
  if (!pt) return null;
  // Best effort (colonnes de la migration 013, appliquée à la main), mais plus muet (17/12/2026) :
  // `.then(() => {}, () => {})` jetait l'`error` RETOURNÉ et la position restait figée sans
  // que personne le sache. Une ligne par jour et par CAUSE (`userId` en `meta`) : une colonne
  // absente touche tous les comptes, une ligne par compte noierait le journal.
  const { error } = await admin.from("profiles")
    .update({ last_lat: pt.lat, last_lon: pt.lon, last_loc_at: new Date().toISOString() })
    .eq("id", opts.userId);
  if (error) await journaliserEchecUneFois(admin, { source: "position", message: `Position d'entraînement non enregistrée : ${error.code ?? "?"} ${causeStable(error)}`, meta: { userId: opts.userId } });
  return pt;
}
