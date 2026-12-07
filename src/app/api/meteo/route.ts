export const dynamic = "force-dynamic";
import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { communeServeur, temperatureServeur } from "@/lib/weather/meteoServeur";
import { arrondiPosition } from "@/lib/geo/arrondi";

/**
 * LA TEMPÉRATURE DU MOMENT, pour la puce météo du tableau de bord (28/11/2026).
 *
 * La puce interrogeait open-meteo depuis le navigateur ; son offre gratuite est réservée à un
 * usage non commercial. MET Norway (gratuit, usage commercial permis) demande des appels depuis
 * NOTRE serveur, avec un User-Agent qui nous identifie : d'où ce relais. Réservé aux comptes
 * connectés (la puce n'existe que dans le tableau de bord). La position est arrondie (~1 km)
 * avant tout appel, et n'est ni stockée ni journalisée.
 *
 * LA VILLE (03/12/2026) : elle venait de BigDataCloud, appelé depuis le navigateur (position et
 * adresse IP chez une société australienne). Elle vient maintenant de l'API Géo de l'État, appelée
 * ICI avec la même position arrondie (`src/lib/geo/commune.ts`) ; hors de France, pas de ville.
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
  const [temp, ville] = await Promise.all([
    temperatureServeur(arrondiPosition(lat), arrondiPosition(lon), { userId: user.id, url: "/api/meteo" }),
    communeServeur(arrondiPosition(lat), arrondiPosition(lon), { userId: user.id, url: "/api/meteo" }),
  ]);
  // Pas de température : on le dit (503), la puce ne s'affiche pas. Jamais une valeur par défaut.
  if (temp == null) return NextResponse.json({ error: "Météo indisponible" }, { status: 503 });
  // Sans ville, la réponse n'est PAS gardée par le navigateur : elle collait 15 min à la puce
  // après une simple panne passagère de l'API Géo (07/12/2026), le rechargement suivant réessaie.
  return NextResponse.json({ temp: Math.round(temp), ville, source: "MET Norway" },
    { headers: { "Cache-Control": ville ? "private, max-age=900" : "no-store" } });
}
