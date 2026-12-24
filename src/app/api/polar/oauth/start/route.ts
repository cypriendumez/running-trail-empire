export const dynamic = "force-dynamic";
import { NextResponse } from "next/server";
import { aConsenti } from "@/lib/auth/consentement";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { nouvelEtat } from "@/lib/intervals/oauth";
import { identifiantsDe } from "@/lib/intervals/identifiants";
import { CHEMIN_COOKIE, COOKIE_ETAT, DUREE_COOKIE_S, PAGE_RETOUR, adresseRetour, configurationPolar, urlAutorisation } from "@/lib/polar/oauth";
import { lireLiaison } from "@/lib/polar/synchro";

/**
 * GET /api/polar/oauth/start
 * Le bouton « Relier mon compte Polar » : on pose un `state` dans un cookie httpOnly, puis on envoie
 * le coureur sur l'écran d'autorisation de Polar Flow.
 *
 * ⚠️ `SameSite=Lax`, pas `Strict` : le retour arrive DE Polar, un autre site.
 * ⚠️ L'adresse de retour se calcule sur l'origine de la requête : c'est là que le cookie est posé.
 * En production, https://pacevo.fr, l'adresse déclarée chez Polar.
 * ⚠️ UNE SEULE SOURCE PAR COUREUR : relié à intervals.icu, il reçoit déjà ses séances Polar par là ;
 * les lire aussi ici les compterait deux fois (volume doublé, plan faussé). On ne part pas.
 */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const sortie = (statut: string) => {
    const page = new URL(PAGE_RETOUR, url.origin);
    page.searchParams.set("polar", statut);
    return NextResponse.redirect(page, 303);
  };

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.redirect(new URL("/login", url.origin), 303);
  // Pas de collecte de données de santé sans l'accord en vigueur : le tableau de bord le redemande.
  if (!aConsenti(user.app_metadata)) return NextResponse.redirect(new URL("/consentement", url.origin), 303);

  const conf = configurationPolar();
  if (!conf) return sortie("indisponible");
  // La table doit exister AVANT d'envoyer le coureur chez Polar : sinon il autorise, et rien ne s'enregistre.
  const liaison = await lireLiaison(createAdminClient(), user.id);
  if (liaison.etat === "fermee" || liaison.etat === "illisible") return sortie("indisponible");

  const { data: profil, error } = await supabase.from("profiles").select("intervals_athlete_id, intervals_api_key").eq("id", user.id).single();
  if (error) return sortie("indisponible");
  if (identifiantsDe(profil)) return sortie("intervals");

  const etat = nouvelEtat();
  const res = NextResponse.redirect(urlAutorisation({ clientId: conf.clientId, redirectUri: adresseRetour(url.origin), etat }), 303);
  res.cookies.set(COOKIE_ETAT, etat, { httpOnly: true, secure: url.protocol === "https:", sameSite: "lax", path: CHEMIN_COOKIE, maxAge: DUREE_COOKIE_S });
  return res;
}
