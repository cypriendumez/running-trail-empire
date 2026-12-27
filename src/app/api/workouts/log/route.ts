export const dynamic = "force-dynamic";
export const maxDuration = 30; // la mesure du dénivelé attend l'IGN jusqu'à 8 s
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { fuseauDuCoureur } from "@/lib/time/fuseauCoureur";
import { aujourdhui, FUSEAU_DEFAUT } from "@/lib/time/fuseau";
import { jumelleDuFichier } from "@/lib/garmin/csvEnBase";
import { echantillonnerTrace } from "@/lib/enregistrer/gps";
import { PROFILS_SPORT, sportEnregistre } from "@/lib/enregistrer/sports";
import { debutTelephone, joursVoisins, memeSortie, type Creneau } from "@/lib/enregistrer/dejaMontre";
import { colonneAbsente, couvre, refusDeMarque } from "@/lib/enregistrer/traceMontre";
import { ligneTrace, pointsHorodates, reliefDuTrace } from "@/lib/enregistrer/trace";
import { journaliserEchec, causeStable } from "@/lib/journal/echecServeur";

// POST /api/workouts/log — enregistre une course faite au TÉLÉPHONE (GPS, sans montre),
// façon Strava : distance, durée, allure, D+, FC + tracé GPS → apparaît dans l'historique.
export async function POST(req: Request) {
  const sb = await createClient();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const b = await req.json().catch(() => ({}));
  const distance_km = Number(b.distanceKm) || 0;
  const duration_seconds = Math.round(Number(b.durationSeconds) || 0);
  if (!(distance_km > 0.1) || !(duration_seconds > 30)) {
    return NextResponse.json({ error: "Course trop courte pour être enregistrée.", code: "trop_courte" }, { status: 400 });
  }
  // ⚠️ UNE MOYENNE IMPOSSIBLE N'EST PAS UNE COURSE (16/12/2026) : un trajet en voiture ou un
  // saut GPS donnait « 40 km en 30 min » dans l'historique, puis dans la charge et la VMA estimée.
  // La limite est celle du SPORT choisi (21/12/2026) : 40 km/h à vélo est une vraie sortie.
  const profil = PROFILS_SPORT[sportEnregistre(b.sport)];
  if (distance_km / (duration_seconds / 3600) > profil.moyenneMaxKmh) {
    return NextResponse.json({ error: "Distance incohérente avec la durée : séance non enregistrée.", code: "incoherente" }, { status: 422 });
  }
  const date = typeof b.date === "string" && /^\d{4}-\d{2}-\d{2}/.test(b.date) ? b.date.slice(0, 10) : aujourdhui(FUSEAU_DEFAUT);

  // Copie de secours du tracé dans `notes` ; celui que lisent les écrans va dans `activity_tracks`, plus bas.
  let notes: string | null = null;
  if (Array.isArray(b.track) && b.track.length > 1) {
    const pts = b.track
      .filter((p: unknown): p is [number, number] => Array.isArray(p) && p.length === 2 && Number.isFinite(p[0]) && Number.isFinite(p[1]))
      .map((p: [number, number]) => [Math.round(p[0] * 1e5) / 1e5, Math.round(p[1] * 1e5) / 1e5]);
    // Sous-échantillonné sur TOUTE la course (premier et dernier points gardés) : `slice(0, 500)`
    // coupait le tracé d'une heure au bout de huit minutes.
    if (pts.length > 1) notes = "[GPS]" + JSON.stringify(echantillonnerTrace(pts));
  }

  const row = {
    user_id: user.id,
    title: (typeof b.title === "string" && b.title.trim()) ? b.title.slice(0, 100) : "Course (téléphone)",
    // Le sport tient le vélo, la marche et la rando hors du volume de course et de la VMA (`isRun`).
    type: profil.type,
    sport: profil.sport,
    date,
    duration_seconds,
    distance_km: Math.round(distance_km * 100) / 100,
    // Mesuré ensuite sous le tracé (`garderTrace`). ⚠️ Le téléphone envoyait ici le dénivelé PRÉVU au
    // réglage de la séance, enregistré comme s'il avait été couru (21/12/2026) : on ne le lit plus.
    elevation_gain_m: null,
    elevation_loss_m: null,
    avg_pace_min_km: Math.round((duration_seconds / 60 / distance_km) * 100) / 100,
    avg_hr: b.avgHr != null ? Math.round(Number(b.avgHr)) : null,
    max_hr: b.maxHr != null ? Math.round(Number(b.maxHr)) : null,
    source: "phone_gps",
    notes,
  };

  // ⚠️ DÉJÀ REÇUE DE LA MONTRE (25/12/2026) : si les horaires se recouvrent, c'est la même course (`dejaMontre`). Sa séance
  // fait foi, le téléphone n'ajoute que ce qui lui manque. Cette lecture dit aussi si `debut` existe (064 ou 065).
  const debut = debutTelephone(b.debut);
  const jour = await sb.from("workouts").select("id, sport, duration_seconds, debut, distance_km, elevation_gain_m")
    .eq("user_id", user.id).in("date", joursVoisins([date])).not("external_id", "is", null).not("debut", "is", null);
  const aDebut = !jour.error;
  if (jour.error && !colonneAbsente(jour.error)) await journaliserEchec(createAdminClient(), { source: "workouts/log", userId: user.id, url: "/api/workouts/log", message: `Séances de la montre illisibles, doublon non vérifié : ${causeStable(jour.error)}` });

  // ⚠️ UN RENVOI N'EST PAS UNE DEUXIÈME COURSE (21/12/2026) : si le réseau coupe après l'écriture
  // mais avant la réponse, le téléphone garde la course et la renvoie. Même jour, même durée à la
  // seconde, même distance : c'est elle. Une lecture en panne ne bloque pas l'enregistrement.
  // La source se compare ICI : filtrée par la base, « phone_gps » la ferait échouer sans la migration 030.
  const deja = await sb.from("workouts").select("id, source").eq("user_id", user.id).eq("date", date)
    .eq("duration_seconds", duration_seconds).eq("distance_km", row.distance_km).limit(10);
  const meme = (deja.data ?? []).find((w) => w.source === "phone_gps" || w.source === "manual");
  if (meme) {
    await garderTrace(sb, String(meme.id), user.id, b);
    return NextResponse.json({ ok: true, id: meme.id });
  }

  const jumelle = memeSortie((jour.data ?? []) as SeanceMontre[], { debut, duration_seconds, sport: row.sport, distance_km: row.distance_km });
  const montre = jumelle && !(await refusDeMarque(sb)) ? jumelle : null;
  if (montre) {
    if (montre.distance_km == null) {
      const { error: eKm } = await sb.from("workouts").update({ distance_km: row.distance_km, avg_pace_min_km: row.avg_pace_min_km }).eq("id", montre.id).eq("user_id", user.id);
      if (eKm) await journaliserEchec(createAdminClient(), { source: "workouts/log", userId: user.id, url: "/api/workouts/log", message: `Distance non ajoutée à la séance de la montre : ${causeStable(eKm)}` });
    }
    await garderTrace(sb, montre.id, user.id, b, montre);
    return NextResponse.json({ ok: true, id: montre.id });
  }
  // La même course, reprise du fichier Garmin avant que le téléphone n'envoie la sienne : on y ajoute le tracé.
  const fichier = await jumelleDuFichier(sb, user.id, { ...row, debut }, await fuseauDuCoureur(sb, user.id));
  if (fichier.error) await journaliserEchec(createAdminClient(), { source: "workouts/log", userId: user.id, url: "/api/workouts/log", message: `Courses du fichier Garmin illisibles, doublon non vérifié : ${causeStable(fichier.error)}` });
  if (fichier.jumelle) {
    await garderTrace(sb, fichier.jumelle.id, user.id, b);
    return NextResponse.json({ ok: true, id: fichier.jumelle.id });
  }
  if (aDebut && debut) Object.assign(row, { debut });

  const tentative = await sb.from("workouts").insert(row).select("id").single();
  let { data, error } = tentative;
  /**
   * ⚠️ FILET TANT QUE LA MIGRATION 030 N'EST PAS PASSÉE. L'énumération `wearable_source`
   * de la 001 ne connaît pas « phone_gps » : jusqu'au 22/09/2026, CHAQUE course du
   * téléphone finissait ici en 500, et la file hors-ligne réessayait trois fois la même
   * erreur avant d'abandonner. Plutôt que de perdre la sortie, on l'enregistre en
   * « manual » (les notes gardent « [GPS] » + la trace) et on JOURNALISE le repli :
   * une course sauvée sous une mauvaise étiquette doit se voir dans le panneau Bugs,
   * pas rester un secret.
   */
  if (tentative.error && /wearable_source/.test(tentative.error.message)) {
    const repli = await sb.from("workouts").insert({ ...row, source: "manual" }).select("id").single();
    data = repli.data; error = repli.error;
    if (!error) {
      // `journaliserEchec` lit l'erreur de son écriture et ne lève jamais.
      await journaliserEchec(createAdminClient(), {
        source: "workouts/log", userId: user.id, url: "/api/workouts/log",
        message: "Repli source=manual : l'énumération wearable_source n'a pas « phone_gps » (migration 030 à passer)",
        meta: { workout_id: data?.id ?? null },
      });
    }
  }
  if (error) {
    // ⚠️ L'ÉCHEC ÉTAIT MUET (16/12/2026) : la course partait dans la file du téléphone, mais
    // personne ne voyait dans /admin que l'écriture échouait. Et le message brut de la base
    // ne regarde pas le coureur.
    await journaliserEchec(createAdminClient(), { source: "workouts/log", userId: user.id, url: "/api/workouts/log", message: causeStable(error) });
    return NextResponse.json({ error: "Enregistrement momentanément impossible.", code: "panne" }, { status: 500 });
  }
  if (data?.id) await garderTrace(sb, String(data.id), user.id, b);
  return NextResponse.json({ ok: true, id: data?.id });
}

type SeanceMontre = Creneau & { id: string; elevation_gain_m?: number | null };

/** Range le tracé là où les écrans le lisent. La course est déjà enregistrée : un échec se journalise, il ne la refuse pas. */
async function garderTrace(sb: Awaited<ReturnType<typeof createClient>>, workoutId: string, userId: string, b: { track?: unknown; temps?: unknown }, montre?: SeanceMontre) {
  const pts = pointsHorodates(b.track, b.temps);
  if (!pts) return;
  const relief = await reliefDuTrace(pts);
  // Le dénivelé de la montre, même nul, reste le sien.
  if (relief && montre?.elevation_gain_m == null) {
    const { error: e } = await sb.from("workouts").update({ elevation_gain_m: relief.gain, elevation_loss_m: relief.perte }).eq("id", workoutId).eq("user_id", userId);
    if (e) await journaliserEchec(createAdminClient(), { source: "workouts/log", userId, url: "/api/workouts/log", message: `Dénivelé non enregistré : ${causeStable(e)}`, meta: { workout_id: workoutId } });
  }
  const trace = ligneTrace(workoutId, userId, relief?.pts ?? pts);
  const refus = async (e: { message: string }) => journaliserEchec(createAdminClient(), { source: "workouts/log", userId, url: "/api/workouts/log", message: `Tracé non enregistré : ${causeStable(e)}`, meta: { workout_id: workoutId } });
  if (montre) {
    // La montre a déjà rangé une ligne vide (pas de GPS) ou un bout du parcours : le tracé entier du téléphone le remplace.
    const lu = await sb.from("activity_tracks").select("points").eq("workout_id", workoutId).maybeSingle();
    if (lu.error) await refus(lu.error);
    else if (lu.data && !couvre(lu.data.points, trace.points)) {
      const { error: eBout } = await sb.from("activity_tracks").update(trace).eq("workout_id", workoutId);
      if (eBout) await refus(eBout);
      return;
    }
  }
  // Marqué : le tracé de la montre, avec sa FC, le remplacera s'il couvre le parcours. Le sien n'est jamais remplacé.
  const { error: eMarque } = await sb.from("activity_tracks").upsert(
    { ...trace, du_telephone: true },
    { onConflict: "workout_id", ignoreDuplicates: montre != null });
  if (!colonneAbsente(eMarque)) { if (eMarque) await refus(eMarque); return; }
  // La 065 n'est pas passée : réécrit sans la marque. ⚠️ Sonder la colonne avant d'écrire perdait le tracé si la sonde tombait en panne.
  const { error } = await sb.from("activity_tracks").upsert(trace, { onConflict: "workout_id", ignoreDuplicates: montre != null });
  if (error) await refus(error);
}
