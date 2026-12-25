/**
 * LE TRACÉ D'UNE COURSE FAITE AU TÉLÉPHONE, RANGÉ COMME CELUI D'UNE MONTRE (21/12/2026).
 *
 * ⚠️ IL ÉTAIT ENREGISTRÉ ET JAMAIS RELU. La route l'écrivait dans `workouts.notes` (« [GPS]… »,
 * « carte plus tard »), que rien ne lit : la page de la séance n'avait ni carte, ni allure par
 * kilomètre. Il va désormais AUSSI dans `activity_tracks`, comme une séance importée.
 *
 * ⚠️ SANS L'HEURE DE CHAQUE POINT, ON N'ÉCRIT RIEN : les kilomètres et les arrêts se calculent
 * dessus, un temps inventé donnerait de fausses allures (courses gardées par une ancienne version).
 */
import { chargerProfil } from "@/lib/trail/altitude";
import { simplify, encodePolyline, bboxOf, type TrackPoint } from "@/lib/segments/geo";

/** Au-delà, le corps de la requête n'est pas une course (24 h à un point par seconde). */
export const POINTS_RECUS_MAX = 86_400;

/** Les points horodatés (secondes depuis le premier), ou `null` si le tracé n'est pas exploitable. */
export function pointsHorodates(track: unknown, temps: unknown): TrackPoint[] | null {
  if (!Array.isArray(track) || !Array.isArray(temps) || track.length !== temps.length || track.length < 2 || track.length > POINTS_RECUS_MAX) return null;
  const out: TrackPoint[] = [];
  let zero: number | null = null;
  for (let i = 0; i < track.length; i++) {
    const p = track[i] as unknown, t = temps[i] as unknown;
    if (!Array.isArray(p) || typeof p[0] !== "number" || typeof p[1] !== "number" || typeof t !== "number") return null;
    const [lat, lon] = p as [number, number];
    if (!(Math.abs(lat) <= 90) || !(Math.abs(lon) <= 180) || !Number.isFinite(t)) return null;
    zero ??= t;
    const rel = t - zero;
    if (out.length && rel < out[out.length - 1].t) continue; // un point livré en retard
    out.push({ lat, lon, t: rel });
  }
  return out.length >= 2 ? out : null;
}

/** L'enregistrement attend l'IGN au plus ce temps : la course compte plus que son dénivelé. */
export const DELAI_ALTITUDE_MS = 8000;

/**
 * LE DÉNIVELÉ D'UNE COURSE FAITE AU TÉLÉPHONE (21/12/2026) : le relief du sol de l'IGN sous le tracé,
 * la mesure des parcours du catalogue. L'altitude du GPS d'un téléphone se trompe de dizaines de
 * mètres. Hors de France ou IGN en panne : `null`, donc « non mesuré », jamais zéro.
 */
export async function reliefDuTrace(pts: TrackPoint[], f: typeof fetch = fetch): Promise<{ pts: TrackPoint[]; gain: number; perte: number } | null> {
  const legers = simplify(pts, 10);
  const profil = await chargerProfil(legers.map((p) => ({ lat: p.lat, lng: p.lon })), { fetch: f, signal: AbortSignal.timeout(DELAI_ALTITUDE_MS), pauseMs: 800 });
  if (!profil) return null;
  return { pts: legers.map((p, i) => ({ ...p, alt: Math.round(profil.altitudes[i] * 10) / 10 })), gain: profil.gain, perte: profil.perte };
}

/** La ligne `activity_tracks`, au format de `lib/intervals/tracks` (position 3 : altitude ; 4 à 6 : FC, cadence, puissance, absentes). */
export function ligneTrace(workoutId: string, userId: string, pts: TrackPoint[]) {
  const light = simplify(pts, 10);
  const box = bboxOf(light);
  return {
    workout_id: workoutId, user_id: userId,
    points: light.map((p) => [Number(p.lat.toFixed(6)), Number(p.lon.toFixed(6)), Math.round(p.t), p.alt ?? null, null, null, null]),
    polyline: encodePolyline(light), point_count: light.length,
    min_lat: box?.minLat, max_lat: box?.maxLat, min_lon: box?.minLon, max_lon: box?.maxLon,
    has_gps: true,
  };
}
