export const dynamic = "force-dynamic";
import { NextResponse } from "next/server";
import { aConsenti } from "@/lib/auth/consentement";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { nouvelEtat } from "@/lib/intervals/oauth";
import { identifiantsDe } from "@/lib/intervals/identifiants";
import { CHEMIN_COOKIE, COOKIE_ETAT, DUREE_COOKIE_S, PAGE_RETOUR, adresseRetour, configurationGarmin, nouveauVerificateur, urlAutorisation, valeurCookie } from "@/lib/garmin/oauth";
import { lireLiaison } from "@/lib/garmin/liaison";
import { socleAbsent } from "@/lib/watch/socle";

/**
 * GET /api/garmin/oauth/start : même déroulé que Polar (`api/polar/oauth/start`), avec le secret PKCE en
 * plus dans le cookie httpOnly. Une seule source par coureur : relié à intervals.icu, on ne part pas.
 */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const sortie = (statut: string) => {
    const page = new URL(PAGE_RETOUR, url.origin);
    page.searchParams.set("garmin", statut);
    return NextResponse.redirect(page, 303);
  };
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.redirect(new URL("/login", url.origin), 303);
  if (!aConsenti(user.app_metadata)) return NextResponse.redirect(new URL("/consentement", url.origin), 303);
  const conf = configurationGarmin();
  if (!conf) return sortie("indisponible");
  const admin = createAdminClient(), liaison = await lireLiaison(admin, user.id);
  if (liaison.etat === "fermee" || liaison.etat === "illisible" || await socleAbsent(admin)) return sortie("indisponible");
  const { data: profil, error } = await supabase.from("profiles").select("intervals_athlete_id, intervals_api_key").eq("id", user.id).single();
  if (error) return sortie("indisponible");
  if (identifiantsDe(profil)) return sortie("intervals");

  const etat = nouvelEtat(), verificateur = nouveauVerificateur();
  const res = NextResponse.redirect(urlAutorisation({ clientId: conf.clientId, redirectUri: adresseRetour(url.origin), etat, verificateur }), 303);
  res.cookies.set(COOKIE_ETAT, valeurCookie(etat, verificateur), { httpOnly: true, secure: url.protocol === "https:", sameSite: "lax", path: CHEMIN_COOKIE, maxAge: DUREE_COOKIE_S });
  return res;
}
