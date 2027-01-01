// ─────────────────────────────────────────────────────────────────────────────
//  IMPORT DES TRACES GPS — appelé par la synchronisation ET par la route dédiée.
//
//  ⚠️ POURQUOI CE FICHIER EXISTE. L'import initial des 314 traces était un script
//  lancé une fois à la main. Les séances suivantes entraient bien en base par la
//  synchronisation, mais leur trace n'était JAMAIS importée : elles disparaissaient
//  du survol, de la carte de chaleur et de l'appariement de segments, sans que rien
//  ne signale l'absence. Un défaut silencieux qui s'aggravait à chaque sortie.
// ─────────────────────────────────────────────────────────────────────────────
import { fetchIntervals, pauseRestante } from "@/lib/intervals/limite";
import type { SupabaseClient } from "@supabase/supabase-js";
import { tracesFaites, rangerTrace } from "@/lib/enregistrer/traceMontre";
import { simplify, encodePolyline, bboxOf, type TrackPoint } from "@/lib/segments/geo";
import { enteteIntervals } from "@/lib/intervals/auth";
import { lieuDuDepart } from "@/lib/social/lieu";
import { journaliserEchecUneFois, causeStable } from "@/lib/journal/echecServeur";
import { estAbsente } from "@/lib/social/seanceRiche";

const BASE = "https://intervals.icu/api/v1";

/**
 * Importe les traces manquantes, par petits lots.
 *
 * `max` est volontairement bas quand l'appel vient de la synchronisation : celle-ci
 * a déjà son propre budget de temps, et intervals.icu limite le débit au-delà d'environ
 * 200 requêtes rapprochées (mesuré). Le reliquat sera pris à la synchro suivante.
 */
export async function importMissingTracks(
  sb: SupabaseClient,
  opts: { userId: string; apiKey: string; max?: number },
): Promise<{ imported: number; withoutGps: number; failed: number; remaining: number }> {
  const max = opts.max ?? 8;

  const [{ data: workouts, error: eSeances }, { data: done, error: eFaites }] = await Promise.all([
    sb.from("workouts").select("id, external_id")
      .eq("user_id", opts.userId).not("external_id", "is", null)
      // Une séance lue en direct chez Polar n'a pas de trace chez intervals.icu : la demander échouait
      // à chaque passage et, à partir d'un lot entier, bouchait l'import des vraies traces.
      .not("external_id", "like", "polar:%").not("external_id", "like", "garmin:%").not("external_id", "like", "hammerhead:%").not("external_id", "like", "wahoo:%").not("external_id", "like", "apple-sante:%").not("external_id", "like", "health-connect:%")
      .order("date", { ascending: false }).limit(1000),
    tracesFaites(sb, opts.userId),
  ]);
  // ⚠️ UNE LECTURE EN PANNE N'EST NI « RIEN À IMPORTER » NI « RIEN DÉJÀ FAIT » (17/12/2026).
  // `done` illisible vidait `traitees` : le lot repartait chercher chez intervals.icu des traces
  // déjà en base (quota de l'athlète), et chaque insertion en double comptait un échec. On
  // n'importe rien à ce passage, et on le dit.
  const ePanne = eSeances ?? eFaites;
  if (ePanne) {
    await journaliserEchecUneFois(sb, { source: "traces", userId: opts.userId, message: `${eSeances ? "Séances" : "Traces déjà importées"} illisibles, import remis : ${ePanne.code ?? "?"} ${causeStable(ePanne)}` });
    return { imported: 0, withoutGps: 0, failed: 0, remaining: 0 };
  }

  // Un tracé du téléphone attend celui de la montre (FC, altitude, cadence).
  const duTelephone = new Set((done ?? []).filter((t) => t.du_telephone).map((t) => String(t.workout_id)));
  const traitees = new Set((done ?? []).filter((t) => !t.du_telephone).map((t) => String(t.workout_id)));
  const restantes = (workouts ?? []).filter((w) => !traitees.has(String((w as { id: string }).id)));
  const lot = restantes.slice(0, max) as { id: string; external_id: string }[];

  let imported = 0, withoutGps = 0, failed = 0;
  let communesCherchees = 0;

  for (const w of lot) {
    try {
      const pts = await fetchTrack(String(w.external_id), opts.apiKey);
      if (pts === null) { failed++; continue; }

      if (pts.length < 2) {
        // Séance sans trace (tapis, home-trainer) : on l'enregistre COMME TELLE, pour
        // ne plus jamais la redemander à chaque synchronisation.
      // ⚠️ `catch` NE RATTRAPE PAS UNE ERREUR SUPABASE : le client la RETOURNE, il ne
      // la lève pas. Ces deux insertions partaient donc sans contrôle, et la séance
      // était comptée comme traitée alors que rien n'était écrit. Conséquence directe :
      // `traitees` ne grandissait jamais, le client rappelait, et le MÊME lot repartait
      // chercher les mêmes traces chez intervals.icu — dont ce fichier documente
      // lui-même la limite de débit mesurée (~200 requêtes, puis 101 échecs d'affilée).
      // Une boucle silencieuse qui épuise le quota de l'athlète.
        const { error } = await rangerTrace(sb, duTelephone, {
          workout_id: w.id, user_id: opts.userId, points: [], point_count: 0, has_gps: false,
        });
        if (error) { failed++; continue; }
        withoutGps++;
        continue;
      }

      const light = simplify(pts, 10);
      const box = bboxOf(light);
      const { error } = await rangerTrace(sb, duTelephone, {
        workout_id: w.id, user_id: opts.userId,
        // Positions : 0 lat, 1 lon, 2 temps, 3 altitude, 4 FC, 5 cadence, 6 puissance.
        points: light.map((p) => [
          Number(p.lat.toFixed(6)), Number(p.lon.toFixed(6)), Math.round(p.t),
          p.alt ?? null, p.hr ?? null, p.cad ?? null, p.pw ?? null,
        ]),
        polyline: encodePolyline(light),
        point_count: light.length,
        min_lat: box?.minLat, max_lat: box?.maxLat, min_lon: box?.minLon, max_lon: box?.maxLon,
        has_gps: true,
      });
      if (error) { failed++; continue; }
      imported++;
      // La commune de départ (migration 054), pour la carte de la séance. Rien de bloquant :
      // une panne laisse `lieu` vide et l'onglet « Moi » la recherchera à l'affichage.
      // Au plus 3 communes par synchro (3 s de délai chacune) : la synchro garde son budget ;
      // les autres seront cherchées à l'affichage de l'onglet « Moi ».
      if (communesCherchees < 3) { communesCherchees++; await enregistrerLieu(sb, w.id, light[0]); }
    } catch { failed++; }
  }

  return { imported, withoutGps, failed, remaining: Math.max(0, restantes.length - lot.length) };
}

/** Trace complète d'une activité : coordonnées, temps, altitude, FC, cadence, puissance. */
async function fetchTrack(activityId: string, apiKey: string): Promise<TrackPoint[] | null> {
  let r: Response | null = null;
  // Un seul réessai : intervals.icu limite le débit au-delà d'environ 200 requêtes
  // rapprochées, et un court répit suffit à repasser.
  for (let essai = 0; essai < 2; essai++) {
    if (essai > 0) await new Promise((res) => setTimeout(res, Math.max(1200, pauseRestante() * 1000)));
    r = await fetchIntervals(`${BASE}/activity/${activityId}/streams?types=latlng,time,altitude,heartrate,cadence,watts`, {
      headers: { Authorization: enteteIntervals(apiKey) },
      signal: AbortSignal.timeout(25000),
    }).catch(() => null);
    // 429 : on réessaie après le délai demandé s'il est court (≤ 5 s) ; plus long, on s'arrête
    // là et la trace sera reprise au passage suivant (conditions d'API du 31/12/2026).
    if (r?.ok || (r?.status === 429 && pauseRestante() > 5)) break;
  }
  if (!r?.ok) return null;

  const j = await r.json();
  const flux = Array.isArray(j) ? j : [j];
  const lire = (n: string) => flux.find((s: { type?: string }) => s?.type === n) as { data?: unknown[]; data2?: unknown[] } | undefined;

  // ⚠️ `data` porte les latitudes et `data2` les longitudes — et non des paires.
  const latlng = lire("latlng");
  const lats = (latlng?.data ?? []) as unknown[];
  const lons = (latlng?.data2 ?? []) as unknown[];
  if (!lats.length || lats.length !== lons.length) return [];

  const temps = lire("time")?.data as number[] | undefined;
  const alt = lire("altitude")?.data as number[] | undefined;
  const hr = lire("heartrate")?.data as number[] | undefined;
  const cad = lire("cadence")?.data as number[] | undefined;
  const pw = lire("watts")?.data as number[] | undefined;
  const val = (src: number[] | undefined, i: number) =>
    typeof src?.[i] === "number" ? Math.round(src[i] * 10) / 10 : undefined;

  const out: TrackPoint[] = [];
  for (let i = 0; i < lats.length; i++) {
    const lat = lats[i], lon = lons[i];
    if (typeof lat !== "number" || typeof lon !== "number") continue;
    // Un (0,0) au large de l'Afrique ferait exploser la zone englobante et casserait
    // tout le préfiltrage des segments.
    if (Math.abs(lat) > 90 || Math.abs(lon) > 180 || (lat === 0 && lon === 0)) continue;
    out.push({
      lat, lon,
      t: typeof temps?.[i] === "number" ? temps[i] : i,
      alt: val(alt, i), hr: val(hr, i), cad: val(cad, i), pw: val(pw, i),
    });
  }
  return out;
}

/** Écrit la commune de départ d'une séance ; colonne absente (migration 054) ou panne : rien. */
async function enregistrerLieu(sb: SupabaseClient, workoutId: string, depart: { lat: number; lon: number } | undefined): Promise<void> {
  if (!depart) return;
  const lieu = await lieuDuDepart(depart.lat, depart.lon);
  if (lieu === null) return;
  const { error } = await sb.from("workouts").update({ lieu }).eq("id", workoutId);
  // Colonne absente (42703 en SQL, PGRST204 par PostgREST : migration 054 à appliquer à la
  // main) : pas une panne.
  if (error && !estAbsente(error)) await journaliserEchecUneFois(null, { source: "tracks", message: `commune de départ non écrite : ${error.code ?? ""} ${error.message}` });
}
