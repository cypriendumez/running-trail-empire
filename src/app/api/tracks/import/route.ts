export const dynamic = "force-dynamic";
import { fetchIntervals, pauseRestante } from "@/lib/intervals/limite";
import { NextResponse } from "next/server";
import { identifiantsDe } from "@/lib/intervals/identifiants";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { simplify, encodePolyline, bboxOf, type TrackPoint } from "@/lib/segments/geo";
import { enteteIntervals } from "@/lib/intervals/auth";

const BASE = "https://intervals.icu/api/v1";

/**
 * IMPORT DES TRACES GPS — le préalable aux segments et au survol 3D.
 *
 * intervals.icu n'expose aucune coordonnée sur l'activité : tout est dans les FLUX,
 * et sous une forme contre-intuitive — `data` porte les latitudes, `data2` les
 * longitudes (et non des paires). Ce piège est déjà documenté dans
 * src/lib/intervals/location.ts, qui ne prenait que le premier point.
 *
 * Traitement PAR LOTS et non en une fois : 314 séances = 314 appels réseau, ce qui
 * dépasserait largement le temps d'exécution d'une fonction serverless. Chaque appel
 * traite un lot et renvoie ce qu'il reste à faire, le client rappelle jusqu'à zéro.
 */
const LOT = 15;

export async function POST() {
  const sb = await createClient();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) return NextResponse.json({ error: "Non authentifié" }, { status: 401 });

  const { data: profile, error: eProfil } = await sb.from("profiles")
    .select("intervals_api_key, intervals_athlete_id").eq("id", user.id).maybeSingle();
  // Une panne n'est pas « montre non connectée » (audit du 08/11/2026).
  if (eProfil) return NextResponse.json({ error: "Profil momentanément illisible, réessaie dans un instant." }, { status: 503 });
  // `identifiantsDe` : une clé API collée ne relie plus la montre à partir du 31/12/2026.
  // Sans lui, une clé coupée passait ce contrôle et chaque trace « échouait » sans un mot.
  // La clé ne quitte JAMAIS le serveur : elle sert ici et n'apparaît dans aucune réponse.
  const apiKey = identifiantsDe(profile)?.apiKey;
  if (!apiKey) {
    return NextResponse.json({ error: "Connecte d'abord ta montre dans Sync Montre." }, { status: 400 });
  }

  const admin = createAdminClient();

  // Séances déjà traitées — succès comme absence de trace. Sans mémoriser les
  // secondes, on rappellerait indéfiniment intervals.icu pour des séances de tapis
  // qui n'auront jamais de coordonnées.
  //
  // ⚠️ LES DEUX LECTURES SONT LUES (audit du 08/11/2026). Séances illisibles : la réponse
  // disait « 0 restante », import terminé. Traces illisibles : tout le lot repartait chez
  // intervals.icu, dont le débit est limité. Et PostgREST rend 1 000 lignes au plus : au-delà,
  // des traces faites passaient pour à faire ; elles sont lues par pages, dans un ordre total.
  const { data: workouts, error: eSeances } = await sb.from("workouts").select("id, external_id, date")
    .eq("user_id", user.id).not("external_id", "is", null).not("external_id", "like", "polar:%").not("external_id", "like", "garmin:%").not("external_id", "like", "hammerhead:%").not("external_id", "like", "wahoo:%").not("external_id", "like", "apple-sante:%").not("external_id", "like", "health-connect:%")
    .order("date", { ascending: false }).limit(1000);
  if (eSeances) return NextResponse.json({ error: "Séances momentanément illisibles, réessaie dans un instant." }, { status: 503 });
  const done: { workout_id: string }[] = [];
  for (let page = 0; page < 50; page++) {
    const { data: lot, error: eTraces } = await admin.from("activity_tracks").select("workout_id")
      .eq("user_id", user.id).order("workout_id").range(page * 1000, page * 1000 + 999);
    if (eTraces) return NextResponse.json({ error: "Traces momentanément illisibles, réessaie dans un instant." }, { status: 503 });
    done.push(...((lot ?? []) as { workout_id: string }[]));
    if ((lot ?? []).length < 1000) break;
  }

  const traitees = new Set(done.map((t) => String(t.workout_id)));
  const restantes = (workouts ?? []).filter((w) => !traitees.has(String((w as { id: string }).id)));
  const lot = restantes.slice(0, LOT);

  let importees = 0, sansGps = 0, echecs = 0;

  for (const w of lot as { id: string; external_id: string }[]) {
    try {
      const points = await fetchTrack(String(w.external_id).replace(/^i/, "i"), apiKey);
      if (!points) { echecs++; continue; }

      if (points.length < 2) {
        // Séance sans trace (tapis, home-trainer) : on l'ENREGISTRE comme telle,
        // pour ne plus jamais la redemander.
      // ⚠️ `catch` NE RATTRAPE PAS UNE ERREUR SUPABASE : le client la RETOURNE, il ne
      // la lève pas. Ces deux insertions partaient donc sans contrôle, et la séance
      // était comptée comme traitée alors que rien n'était écrit. Conséquence directe :
      // `traitees` ne grandissait jamais, le client rappelait, et le MÊME lot repartait
      // chercher les mêmes traces chez intervals.icu — dont ce fichier documente
      // lui-même la limite de débit mesurée (~200 requêtes, puis 101 échecs d'affilée).
      // Une boucle silencieuse qui épuise le quota de l'athlète.
        const { error } = await admin.from("activity_tracks").insert({
          workout_id: w.id, user_id: user.id, points: [], point_count: 0, has_gps: false,
        });
        if (error) { echecs++; continue; }
        sansGps++;
        continue;
      }

      const light = simplify(points, 10);
      const box = bboxOf(light);
      const { error } = await admin.from("activity_tracks").insert({
        workout_id: w.id, user_id: user.id,
        points: light.map((p) => [Number(p.lat.toFixed(6)), Number(p.lon.toFixed(6)), Math.round(p.t)]),
        polyline: encodePolyline(light),
        point_count: light.length,
        min_lat: box?.minLat, max_lat: box?.maxLat, min_lon: box?.minLon, max_lon: box?.maxLon,
        has_gps: true,
      });
      if (error) { echecs++; continue; }
      importees++;
    } catch { echecs++; }
  }

  return NextResponse.json({
    importees, sansGps, echecs,
    // Le client rappelle tant que ce nombre n'est pas nul : c'est ce qui rend
    // l'import de 314 traces possible sans jamais dépasser le temps d'exécution.
    restantes: Math.max(0, restantes.length - lot.length),
    total: (workouts ?? []).length,
  });
}

/**
 * Trace complète d'une activité : coordonnées + temps écoulé, ou null si l'API échoue.
 *
 * ⚠️ INTERVALS.ICU LIMITE LE DÉBIT, et c'est mesuré, pas supposé : lors de l'import
 * initial des 314 traces, tout s'est bien passé jusqu'à ~200 requêtes rapprochées,
 * puis 101 échecs D'AFFILÉE — alors que la même activité répondait HTTP 200 quelques
 * minutes plus tard, au repos. Sans ce court répit, un athlète au gros historique
 * verrait un tiers de ses traces manquer, en silence et sans explication.
 */
async function fetchTrack(activityId: string, apiKey: string): Promise<TrackPoint[] | null> {
  let r: Response | null = null;
  for (let essai = 0; essai < 2; essai++) {
    if (essai > 0) await new Promise((res) => setTimeout(res, Math.max(1200, pauseRestante() * 1000)));
    r = await fetchIntervals(`${BASE}/activity/${activityId}/streams?types=latlng,time`, {
      headers: { Authorization: enteteIntervals(apiKey) },
      signal: AbortSignal.timeout(20000),
    }).catch(() => null);
    // 429 : réessai après le délai demandé s'il est court (≤ 5 s), sinon on s'arrête là.
    if (r?.ok || (r?.status === 429 && pauseRestante() > 5)) break;
  }
  if (!r?.ok) return null;
  const j = await r.json();
  const flux = Array.isArray(j) ? j : [j];
  const latlng = flux.find((s) => s?.type === "latlng");
  const temps = flux.find((s) => s?.type === "time");

  const lats: unknown[] = latlng?.data ?? [];
  const lons: unknown[] = latlng?.data2 ?? [];
  if (!lats.length || lats.length !== lons.length) return [];

  const out: TrackPoint[] = [];
  for (let i = 0; i < lats.length; i++) {
    const lat = lats[i], lon = lons[i];
    if (typeof lat !== "number" || typeof lon !== "number") continue;
    // Garde-fous sur les coordonnées aberrantes : un (0,0) au large de l'Afrique
    // ferait exploser la zone englobante et casserait tout le préfiltrage.
    if (Math.abs(lat) > 90 || Math.abs(lon) > 180) continue;
    if (lat === 0 && lon === 0) continue;
    // À défaut de flux temporel, on retombe sur l'indice : les montres échantillonnent
    // à 1 Hz. C'est une HYPOTHÈSE, mais elle ne sert qu'à ordonner les points — les
    // chronos de segment, eux, sont rejetés si le temps est nul (voir lib/segments/mesSegments).
    const t = typeof temps?.data?.[i] === "number" ? temps.data[i] : i;
    out.push({ lat, lon, t });
  }
  return out;
}
