export const dynamic = "force-dynamic";
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { identifiantsDe } from "@/lib/intervals/identifiants";
import { aAccordIA } from "@/lib/auth/consentement";
import { COLONNES_ACCES, profilPeut } from "@/lib/billing/access";
import { configurationGarmin } from "@/lib/garmin/oauth";
import { lireLiaison } from "@/lib/garmin/liaison";
import { socleAbsent } from "@/lib/watch/socle";

/** GET /api/garmin/status : l'état de la liaison, sans jeton ni identifiant Garmin. Lecture ratée : 503, jamais « non relié ». */
export async function GET() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user || !configurationGarmin()) return NextResponse.json({ disponible: false, reliee: false });
  const admin = createAdminClient(), l = await lireLiaison(admin, user.id);
  if (l.etat === "fermee" || await socleAbsent(admin)) return NextResponse.json({ disponible: false, reliee: false });
  if (l.etat === "illisible") return NextResponse.json({ error: "statut_illisible" }, { status: 503 });
  const { data: profil, error } = await supabase.from("profiles").select(`intervals_athlete_id, intervals_api_key, ${COLONNES_ACCES}`).eq("id", user.id).single();
  if (error) return NextResponse.json({ error: "statut_illisible" }, { status: 503 });
  const li = l.etat === "reliee" ? l.liaison : null;
  return NextResponse.json({
    disponible: true, reliee: !!li, intervals: !!identifiantsDe(profil), relieeLe: li?.reliee_le ?? null, derniereReception: li?.derniere_reception ?? null,
    envoiAccepte: !!li?.envoi_accepte_le, envoiRefuse: !!li?.envoi_accepte_le && !!li.envoi_refuse_le,
    accesPerdu: !!li?.acces_perdu_le,
    // L'écran ne propose pas l'envoi à un compte gratuit, et ne prévient de la fin des textes IA que celui qui en a.
    envoiCompris: profilPeut(profil, "plan"), iaActive: aAccordIA(user.app_metadata),
    // `null` : Garmin ne nous l'a pas dit. L'écran n'affirme alors rien.
    seances: li?.autorisations ? li.autorisations.includes("ACTIVITY_EXPORT") : null,
  });
}
