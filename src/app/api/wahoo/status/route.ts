export const dynamic = "force-dynamic";
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { identifiantsDe } from "@/lib/intervals/identifiants";
import { aAccordIA } from "@/lib/auth/consentement";
import { configurationWahoo } from "@/lib/wahoo/oauth";
import { lireLiaison } from "@/lib/wahoo/synchro";
import { socleAbsent } from "@/lib/watch/socle";

/** GET /api/wahoo/status : aucun jeton ni identifiant ne sort. Une lecture ratée répond 503, jamais « non relié ». */
export async function GET() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user || !configurationWahoo()) return NextResponse.json({ disponible: false, reliee: false });
  const admin = createAdminClient(), l = await lireLiaison(admin, user.id);
  if (l.etat === "fermee" || await socleAbsent(admin)) return NextResponse.json({ disponible: false, reliee: false });
  if (l.etat === "illisible") return NextResponse.json({ error: "statut_illisible" }, { status: 503 });
  const { data: profil, error } = await supabase.from("profiles").select("intervals_athlete_id, intervals_api_key").eq("id", user.id).single();
  if (error) return NextResponse.json({ error: "statut_illisible" }, { status: 503 });
  const li = l.etat === "reliee" ? l.liaison : null;
  return NextResponse.json({ disponible: true, reliee: !!li, intervals: !!identifiantsDe(profil), accesPerdu: !!li?.acces_perdu_le, derniereSynchro: li?.derniere_synchro ?? null, iaActive: aAccordIA(user.app_metadata) });
}
