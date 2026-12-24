export const dynamic = "force-dynamic";
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { identifiantsDe } from "@/lib/intervals/identifiants";
import { configurationPolar } from "@/lib/polar/oauth";
import { lireLiaison } from "@/lib/polar/synchro";

/**
 * GET /api/polar/status
 * « Ce coureur peut-il relier Polar, et l'a-t-il fait ? » Aucun jeton, aucun identifiant Polar ne sort.
 *  · `disponible` : le client Polar est configuré ET la table existe. Sinon le bouton n'est pas proposé.
 *  · `intervals` : relié à intervals.icu. Les séances arrivent déjà par là : Polar direct est en pause.
 * Une lecture ratée répond 503, jamais « non relié ».
 */
export async function GET() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ disponible: false, reliee: false });
  if (!configurationPolar()) return NextResponse.json({ disponible: false, reliee: false });

  const l = await lireLiaison(createAdminClient(), user.id);
  if (l.etat === "fermee") return NextResponse.json({ disponible: false, reliee: false });
  if (l.etat === "illisible") return NextResponse.json({ error: "statut_illisible" }, { status: 503 });

  const { data: profil, error } = await supabase.from("profiles").select("intervals_athlete_id, intervals_api_key").eq("id", user.id).single();
  if (error) return NextResponse.json({ error: "statut_illisible" }, { status: 503 });

  return NextResponse.json({
    disponible: true,
    reliee: l.etat === "reliee",
    intervals: !!identifiantsDe(profil),
    relieeLe: l.etat === "reliee" ? l.liaison.reliee_le : null,
    derniereSynchro: l.etat === "reliee" ? l.liaison.derniere_synchro : null,
  });
}
