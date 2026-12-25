export const dynamic = "force-dynamic";
import { NextResponse, type NextRequest } from "next/server";
import { aConsenti } from "@/lib/auth/consentement";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { etatsEgaux } from "@/lib/intervals/oauth";
import { identifiantsDe } from "@/lib/intervals/identifiants";
import { journaliserEchec } from "@/lib/journal/echecServeur";
import { CHEMIN_COOKIE, COOKIE_ETAT, PAGE_RETOUR, adresseRetour, configurationHammerhead, echangerCode, lireCookie, occupe, retirerAcces } from "@/lib/hammerhead/oauth";
import { lireLiaison, listerSorties } from "@/lib/hammerhead/synchro";

/**
 * GET /api/hammerhead/oauth/callback?code=…&state=… (ou ?error=access_denied)
 * Le `state` se compare à celui du cookie AVANT tout échange : sinon un tiers ferait relier le compte d'un coureur à SON
 * compte Hammerhead. Le cookie est effacé à chaque sortie. Ni code, ni secret, ni jeton dans un journal ou une adresse.
 */
export async function GET(req: NextRequest) {
  const url = new URL(req.url), q = url.searchParams;
  const attendu = lireCookie(req.cookies.get(COOKIE_ETAT)?.value);
  const vers = (page: URL) => {
    const res = NextResponse.redirect(page, 303);
    res.cookies.set(COOKIE_ETAT, "", { path: CHEMIN_COOKIE, maxAge: 0 });
    return res;
  };
  const sortie = (statut: string) => {
    const page = new URL(PAGE_RETOUR, url.origin);
    page.searchParams.set("hammerhead", statut);
    return vers(page);
  };
  if (q.get("error")) return sortie(q.get("error") === "access_denied" ? "refuse" : "erreur");
  const code = q.get("code") ?? "";
  if (!attendu || !code || !etatsEgaux(q.get("state") ?? "", attendu)) return sortie("invalide");

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return vers(new URL("/login", url.origin));
  if (!aConsenti(user.app_metadata)) return sortie("erreur");
  const conf = configurationHammerhead();
  if (!conf) return sortie("indisponible");
  const { data: profil, error: eProfil } = await supabase.from("profiles").select("intervals_athlete_id, intervals_api_key").eq("id", user.id).single();
  if (eProfil) return sortie("indisponible");
  if (identifiantsDe(profil)) return sortie("intervals");

  const admin = createAdminClient();
  const journal = (message: string) => journaliserEchec(admin, { source: "hammerhead", userId: user.id, url: "/api/hammerhead/oauth/callback", message });
  const r = await echangerCode(conf, { code, redirectUri: adresseRetour(url.origin) });
  if (!r.ok) {
    await journal(`Échange du code Hammerhead refusé (${r.code}, HTTP ${r.status})`);
    return sortie(r.code === "indisponible" ? "indisponible" : "erreur");
  }
  const { jetons, compte } = r;
  /** Un accès ouvert que rien ne suit chez nous : on le rend tout de suite. */
  const rendre = async () => {
    const x = await retirerAcces(conf, jetons.acces);
    if (x.etat !== "fait") await journal(`Accès Hammerhead ${compte ?? "?"} ouvert, non enregistré ni rendu (HTTP ${x.status}) : à retirer à la main`);
  };
  if (!compte) { await journal("Hammerhead n'a pas donné l'identifiant du compte"); await rendre(); return sortie("erreur"); }

  // Déjà relié à un AUTRE compte Pacevo : ne rien rendre, cela couperait l'accès de cet autre compte.
  const autre = await lireLiaison(admin, compte, "hammerhead_user_id");
  if (autre.etat === "illisible" || autre.etat === "fermee") { await rendre(); return sortie("indisponible"); }
  if (autre.etat === "reliee" && autre.liaison.user_id !== user.id) return sortie("dejaRelie");

  // Le coureur peut décocher le droit de lire ses sorties sur l'écran de Hammerhead : sans lui, « relié » serait faux.
  const essai = await listerSorties(jetons.acces);
  if (!essai.ok && !occupe(essai.status)) {
    await journal(`Lecture des sorties refusée à la liaison (HTTP ${essai.status})`);
    if (autre.etat !== "reliee") await rendre();
    return sortie("sansSorties");
  }

  const { error } = await admin.from("hammerhead_liaisons").upsert({
    user_id: user.id, hammerhead_user_id: compte, jeton: jetons.acces, jeton_expire_le: jetons.accesExpireLe, renouvellement: jetons.renouvellement,
    reliee_le: new Date().toISOString(), derniere_synchro: null, acces_perdu_le: null,
  }, { onConflict: "user_id" });
  if (error?.code === "23505") return sortie("dejaRelie");
  if (error) {
    await journal(`Jeton Hammerhead reçu mais non enregistré : ${error.code ?? "?"} ${error.message}`);
    await rendre();
    return sortie("erreur");
  }
  return sortie("ok");
}
