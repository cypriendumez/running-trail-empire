export const dynamic = "force-dynamic";
import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { fuseauDuCoureur } from "@/lib/time/fuseauCoureur";
import { aujourdhui, jourCivil, FUSEAU_DEFAUT } from "@/lib/time/fuseau";
import { sportDuGpx, idExterneGpx, parseGPX } from "@/lib/intervals/gpx";
import { jumelleDuFichier } from "@/lib/garmin/csvEnBase";
import { aConsenti } from "@/lib/auth/consentement";
import { journaliserEchec } from "@/lib/journal/echecServeur";

export const runtime = "nodejs";

// Distance entre deux points (le fichier est lu par `parseGPX`, lib/intervals/gpx).
function haversine(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const R = 6371;
  const dLat = (b.lat - a.lat) * Math.PI / 180;
  const dLng = (b.lng - a.lng) * Math.PI / 180;
  const s = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * Math.PI / 180) * Math.cos(b.lat * Math.PI / 180) * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(s), Math.sqrt(1 - s));
}

export async function POST(req: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized", code: "session" }, { status: 401 });
  // Une séance (FC, trace GPS) est une donnée de santé : pas sans accord en vigueur (RGPD art. 9).
  if (!aConsenti(user.app_metadata)) return NextResponse.json({ error: "Accord santé requis.", code: "accord_sante_requis" }, { status: 403 });

  // `code` : la page traduit la cause dans la langue du coureur (`gpx.<code>`, syncI18n).
  // Le texte `error` reste en français pour les journaux.
  const formData = await req.formData().catch(() => null);
  const file = formData?.get("file") as File | null;
  if (!file || typeof file === "string") return NextResponse.json({ error: "No file", code: "sans_fichier" }, { status: 400 });

  const ext = file.name.split(".").pop()?.toLowerCase();
  if (ext !== "gpx") {
    return NextResponse.json({ error: "Seuls les fichiers GPX sont supportés pour l'instant", code: "format" }, { status: 400 });
  }

  const xml = await file.text();
  const { name, points } = parseGPX(xml);

  // Un fichier sans aucun point ni repère n'est pas un GPX (les séances sans trace, en salle,
  // sont refusées juste après : sans heures de passage, ni durée ni date réelles).
  if (points.length === 0 && !xml.includes("<trkpt") && !xml.includes("<wpt")) {
    return NextResponse.json({ error: "Fichier GPX invalide ou vide", code: "invalide" }, { status: 400 });
  }

  // ⚠️ UNE SÉANCE SANS TRACE NI HEURES DE PASSAGE N'EST PAS UNE SÉANCE (08/11/2026). Sans
  // `<trkpt>`, `points[0]` faisait tomber la route ; sans horodatage, la durée devenait 1 s
  // (« minimum pour la contrainte ») et la date celle du jour : une allure de 10 km en 1 s,
  // datée d'aujourd'hui, entrait dans le volume et les records comme une mesure. Un
  // itinéraire préparé (sans heures) n'est pas une activité : on le dit.
  if (points.length < 2) {
    return NextResponse.json({ error: "Ce fichier ne contient pas de trace d'activité (aucun point de passage).", code: "sans_points" }, { status: 400 });
  }
  if (!points[0].time || !points[points.length - 1].time) {
    return NextResponse.json({ error: "Ce fichier n'a pas d'heures de passage : sans durée ni date réelles, la séance fausserait ton volume et tes records. Exporte l'activité enregistrée par ta montre, pas un itinéraire.", code: "sans_heures" }, { status: 400 });
  }

  // Calculate distance
  let distanceKm = 0;
  for (let i = 1; i < points.length; i++) distanceKm += haversine(points[i - 1], points[i]);

  // Calculate elevation gain
  let elevGain = 0;
  // Seulement entre deux points qui ont TOUS LES DEUX une altitude : un point sans `<ele>`
  // valait 0, et le saut de 0 à 300 m comptait 300 m de dénivelé inventé.
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1].ele, b = points[i].ele;
    if (a == null || b == null) continue;
    const diff = b - a;
    if (diff > 0) elevGain += diff;
  }

  // Duration from timestamps
  let durationSec = 0;
  if (points[0].time && points[points.length - 1].time) {
    durationSec = (new Date(points[points.length - 1].time!).getTime() - new Date(points[0].time!).getTime()) / 1000;
  }

  // Date from first timestamp
  const dateStr = points[0].time ? jourCivil(points[0].time, FUSEAU_DEFAUT) : aujourdhui(FUSEAU_DEFAUT);

  // Sans `sport`, une course importée n'entrait pas dans les records (voir lib/intervals/gpx).
  const sport = sportDuGpx(xml, distanceKm, durationSec);
  // Le même fichier importé deux fois doublait la séance, donc le volume de la semaine.
  const externalId = idExterneGpx(points[0]?.time);
  if (externalId) {
    const { data: deja, error: eDeja } = await supabase.from("workouts").select("id")
      .eq("user_id", user.id).eq("external_id", externalId).limit(1).maybeSingle();
    // Sans réponse, on ne sait pas si elle est déjà là : l'insérer pourrait la doubler.
    if (eDeja) return NextResponse.json({ error: "Vérification impossible pour le moment, réessaie dans un instant.", code: "illisible" }, { status: 503 });
    if (deja) return NextResponse.json({ error: "Cette activité est déjà importée.", code: "deja" }, { status: 409 });
  }

  const ligne = {
    user_id: user.id,
    title: name,
    type: name.toLowerCase().includes("trail") ? "trail" : "easy",
    date: dateStr,
    duration_seconds: Math.max(1, Math.round(durationSec)), // minimum 1 pour la contrainte > 0
    distance_km: Math.round(distanceKm * 100) / 100,
    elevation_gain_m: Math.round(elevGain),
    elevation_loss_m: 0,
    source: "manual", // enum: manual|garmin|coros|strava|apple_health|polar
    ...(sport ? { sport } : {}),
    ...(externalId ? { external_id: externalId } : {}),
  };
  // Déjà reprise du fichier Garmin (sans tracé ni dénivelé) : le GPX, plus riche, prend sa ligne au lieu d'en ajouter une.
  const { jumelle, error: eJumelle } = await jumelleDuFichier(supabase, user.id, { date: dateStr, debut: points[0].time ?? null, duration_seconds: ligne.duration_seconds, distance_km: ligne.distance_km, sport }, await fuseauDuCoureur(supabase, user.id));
  if (eJumelle) await journaliserEchec(null, { source: "import-gpx", userId: user.id, url: "/api/intervals/import-gpx", message: `Courses du fichier Garmin illisibles, GPX non importé : ${eJumelle.code ?? "?"} ${eJumelle.message}` });
  if (eJumelle) return NextResponse.json({ error: "Vérification impossible pour le moment, réessaie dans un instant.", code: "illisible" }, { status: 503 });
  const { data, error } = jumelle
    ? await supabase.from("workouts").update({ ...ligne, type: jumelle.type === "trail" ? "trail" : ligne.type, sport: sport ?? "run", avg_pace_min_km: distanceKm > 0 ? Math.min(999, Math.round((ligne.duration_seconds / 60 / distanceKm) * 100) / 100) : null }).eq("id", jumelle.id).eq("user_id", user.id).select().single()
    : await supabase.from("workouts").insert({ ...ligne, created_at: new Date().toISOString() }).select().single();

  // ⚠️ Le message brut de la base partait à l'écran (en anglais), et nulle part ailleurs.
  if (error) {
    if (error.code === "23505") return NextResponse.json({ error: "Cette activité est déjà importée.", code: "deja" }, { status: 409 });
    await journaliserEchec(null, { source: "import-gpx", userId: user.id, url: "/api/intervals/import-gpx", message: `Séance GPX refusée : ${error.code ?? "?"} ${error.message}` });
    return NextResponse.json({ error: "Import refusé par la base.", code: "refus" }, { status: 500 });
  }
  return NextResponse.json({ ok: true, name, distanceKm, elevGain, durationSec, sport, workout: data });
}
