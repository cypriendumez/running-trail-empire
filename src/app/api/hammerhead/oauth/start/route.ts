export const dynamic = "force-dynamic";
import { NextResponse } from "next/server";
import { aConsenti } from "@/lib/auth/consentement";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { nouvelEtat } from "@/lib/intervals/oauth";
import { identifiantsDe } from "@/lib/intervals/identifiants";
import { CHEMIN_COOKIE, COOKIE_ETAT, DUREE_COOKIE_S, PAGE_RETOUR, adresseRetour, configurationHammerhead, urlAutorisation } from "@/lib/hammerhead/oauth";
import { lireLiaison } from "@/lib/hammerhead/synchro";
import { socleAbsent } from "@/lib/watch/socle";

/**
 * GET /api/hammerhead/oauth/start : pose un `state` dans un cookie httpOnly et envoie le coureur chez Hammerhead.
 * `SameSite=Lax` : le retour arrive d'un autre site. Relié à intervals.icu, on ne part pas : ses sorties compteraient deux fois.
 */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const sortie = (statut: string) => {
    const page = new URL(PAGE_RETOUR, url.origin);
    page.searchParams.set("hammerhead", statut);
    return NextResponse.redirect(page, 303);
  };
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.redirect(new URL("/login", url.origin), 303);
  if (!aConsenti(user.app_metadata)) return NextResponse.redirect(new URL("/consentement", url.origin), 303);
  const conf = configurationHammerhead();
  if (!conf) return sortie("indisponible");
  // La table doit exister AVANT d'envoyer le coureur : sinon il autorise, et rien ne s'enregistre.
  const admin = createAdminClient(), l = await lireLiaison(admin, user.id);
  if (l.etat === "fermee" || l.etat === "illisible" || await socleAbsent(admin)) return sortie("indisponible");
  const { data: profil, error } = await supabase.from("profiles").select("intervals_athlete_id, intervals_api_key").eq("id", user.id).single();
  if (error) return sortie("indisponible");
  if (identifiantsDe(profil)) return sortie("intervals");
  const etat = nouvelEtat();
  const res = NextResponse.redirect(urlAutorisation({ clientId: conf.clientId, redirectUri: adresseRetour(url.origin), etat }), 303);
  res.cookies.set(COOKIE_ETAT, etat, { httpOnly: true, secure: url.protocol === "https:", sameSite: "lax", path: CHEMIN_COOKIE, maxAge: DUREE_COOKIE_S });
  return res;
}
