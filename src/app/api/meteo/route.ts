export const dynamic = "force-dynamic";
import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { temperatureServeur } from "@/lib/weather/meteoServeur";
import { arrondiPosition } from "@/lib/geo/arrondi";

/**
 * LA TEMPÉRATURE DU MOMENT, pour la puce météo du tableau de bord (28/11/2026).
 *
 * La puce interrogeait open-meteo depuis le navigateur ; son offre gratuite est réservée à un
 * usage non commercial. MET Norway (gratuit, usage commercial permis) demande des appels depuis
 * NOTRE serveur, avec un User-Agent qui nous identifie : d'où ce relais. Réservé aux comptes
 * connectés (la puce n'existe que dans le tableau de bord). La position est arrondie (~1 km)
 * avant tout appel, et n'est ni stockée ni journalisée.
 */
export async function GET(req: NextRequest) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Non authentifié" }, { status: 401 });

  const lat = Number(req.nextUrl.searchParams.get("lat")), lon = Number(req.nextUrl.searchParams.get("lon"));
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) {
    return NextResponse.json({ error: "Position invalide" }, { status: 400 });
  }
  // Une panne ou un refus de MET Norway est journalisé (error_logs) par `temperatureServeur`.
  const temp = await temperatureServeur(arrondiPosition(lat), arrondiPosition(lon), { userId: user.id, url: "/api/meteo" });
  // Pas de température : on le dit (503), la puce ne s'affiche pas. Jamais une valeur par défaut.
  if (temp == null) return NextResponse.json({ error: "Météo indisponible" }, { status: 503 });
  return NextResponse.json({ temp: Math.round(temp), source: "MET Norway" }, { headers: { "Cache-Control": "private, max-age=900" } });
}
