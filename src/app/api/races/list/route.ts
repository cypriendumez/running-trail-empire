import { NextResponse } from "next/server";
import { sansCoursesExclues } from "@/lib/races/chronometrageLien";
import { sansCoursesNextrunExclues } from "@/lib/races/nextrunLien";
import { createAdminClient } from "@/lib/supabase/admin";
import { journaliserEchecUneFois, causeStable } from "@/lib/journal/echecServeur";
import { jourFrance } from "@/lib/races/jourFrance";
import { compacterCourse } from "@/lib/races/compacter";

// Catalogue PUBLIC des courses à venir — colonnes LÉGÈRES (liste + marqueurs carte).
// Les champs lourds (description, time_limits, terrain…) sont chargés au clic via
// /api/races/detail. Service role pour dépasser la limite PostgREST de 1000 lignes.
const RACE_COLS =
  "id,name,type,region,department,city,date,distance_km,elevation_gain_m,difficulty,latitude,longitude,is_itra_certified,itra_points";
// Date annoncée ≠ date confirmée (migration 032) : la liste le signale d'un « ≈ ».
const COLS_032 = ",date_confirmee";

export async function GET() {
  const supabaseAdmin = createAdminClient();
  // ⚠️ LE JOUR EN FRANCE, PAS EN UTC NI CELUI DU SERVEUR. Constaté le 02/09/2026 à
  //    00 h 49 heure de Paris : il était encore le 1er septembre en UTC, et le catalogue
  //    proposait des courses déjà courues. Le serveur, lui, tourne à Washington — s'y
  //    fier reculerait de six heures de plus. Voir `lib/races/jourFrance`.
  const today = jourFrance();
  const allRaces: unknown[] = [];
  const PAGE = 1000;
  let from = 0;
  // ⚠️ Avant la migration 032, la colonne n'existe pas : PostgREST répond 42703 et le
  // catalogue entier tomberait. On retombe alors sur les colonnes d'origine.
  let cols = RACE_COLS + COLS_032;
  while (true) {
    // Courses retirées à la demande de Chronométrage.com ou de NextRun : jamais servies (chronometrageLien, nextrunLien).
    const { data, error } = await sansCoursesNextrunExclues(sansCoursesExclues(supabaseAdmin
      .from("races")
      .select(cols)))
      .gte("date", today)
      .order("date", { ascending: true })
      // ⚠️ UN `range()` SANS ORDRE TOTAL SAUTE DES LIGNES. Constaté pour de vrai sur la
      // maintenance des courses : 2 956 lignes à traiter, 2 291 vues, 665 OUBLIÉES.
      // Sans `order`, Postgres ne garantit rien d'une page à l'autre ; et un tri sur une
      // colonne non unique (la date, partagée par des milliers de courses) ne suffit pas
      // non plus — il faut un départage stable, d'où l'`id`.
      .order("id")
      .range(from, from + PAGE - 1);
    if (error?.code === "42703" && cols !== RACE_COLS) { cols = RACE_COLS; continue; }
    // ⚠️ JAMAIS `error.message` À L'ÉCRAN (16/12/2026) : le texte de Postgres part dans error_logs.
    // Route PUBLIQUE, appelée par chaque visiteur du catalogue : une ligne par cause et par jour.
    if (error) {
      await journaliserEchecUneFois(supabaseAdmin, { source: "catalogue-courses", url: "/api/races/list", message: `Catalogue des courses illisible : ${causeStable(error)}` });
      return NextResponse.json({ error: "Catalogue des courses indisponible. Réessaie dans un instant.", code: "lecture" }, { status: 500 });
    }
    if (!data?.length) break;
    allRaces.push(...data.map((r) => compacterCourse(r as unknown as Record<string, unknown>)));
    if (data.length < PAGE) break;
    from += PAGE;
    if (allRaces.length >= 25000) break;
  }

  return NextResponse.json(
    { races: allRaces },
    {
      headers: {
        // Caché au bord du CDN Vercel : la 1re requête remplit le cache, les suivantes
        // sont servies instantanément (compressé), sans DB ni sérialisation par requête.
        // s-maxage=30 min, sert l'ancienne version pendant la revalidation jusqu'à 24 h.
        //
        // ⚠️ `max-age` AUSSI (22/09/2026) : Vercel retire `s-maxage` de l'en-tête envoyé au
        // navigateur, qui ne recevait que `public` — donc AUCUNE mise en cache côté
        // téléphone : chaque ouverture de l'onglet Courses retéléchargeait ~1 Mo compressé
        // (5,5 Mo de JSON à relire). Trente minutes en cache navigateur, puis revalidation
        // en arrière-plan : le catalogue s'ouvre sans réseau la fois d'après.
        "Cache-Control": "public, max-age=1800, s-maxage=1800, stale-while-revalidate=86400",
      },
    },
  );
}
