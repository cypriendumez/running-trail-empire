export const dynamic = "force-dynamic";
import { NextResponse, type NextRequest } from "next/server";
import { aConsenti, champsGarminDirect, GARMIN_DIRECT_EFFACE, recoitGarminDirect } from "@/lib/auth/consentement";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { etatsEgaux } from "@/lib/intervals/oauth";
import { identifiantsDe } from "@/lib/intervals/identifiants";
import { journaliserEchec } from "@/lib/journal/echecServeur";
import { CHEMIN_COOKIE, COOKIE_ETAT, PAGE_RETOUR, adresseRetour, configurationGarmin, echangerCode, lireAutorisations, lireCookie, lireIdentifiant, occupe, retirerAcces } from "@/lib/garmin/oauth";

/**
 * GET /api/garmin/oauth/callback : l'adresse de retour déclarée chez Garmin.
 * Le `state` est contrôlé AVANT tout échange (sinon un tiers relie le compte d'un coureur à SON Garmin), le
 * cookie ne sert qu'une fois, et ni code ni jeton ne vont dans un journal.
 */
export async function GET(req: NextRequest) {
  const url = new URL(req.url);
  const cookie = lireCookie(req.cookies.get(COOKIE_ETAT)?.value);
  const finir = (page: URL) => {
    const res = NextResponse.redirect(page, 303);
    res.cookies.set(COOKIE_ETAT, "", { path: CHEMIN_COOKIE, maxAge: 0 });
    return res;
  };
  const sortie = (statut: string) => {
    const page = new URL(PAGE_RETOUR, url.origin);
    page.searchParams.set("garmin", statut);
    return finir(page);
  };
  if (url.searchParams.get("error")) return sortie(url.searchParams.get("error") === "access_denied" ? "refuse" : "erreur");
  const code = url.searchParams.get("code") ?? "";
  if (!cookie || !code || !etatsEgaux(url.searchParams.get("state") ?? "", cookie.etat)) return sortie("invalide");

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return finir(new URL("/login", url.origin));
  if (!aConsenti(user.app_metadata)) return sortie("erreur");
  const conf = configurationGarmin();
  if (!conf) return sortie("indisponible");
  // Une seule source par coureur, recontrôlée au retour : il a pu relier intervals.icu entre-temps.
  const { data: profil, error: eProfil } = await supabase.from("profiles").select("intervals_athlete_id, intervals_api_key").eq("id", user.id).single();
  if (eProfil) return sortie("indisponible");
  if (identifiantsDe(profil)) return sortie("intervals");

  const admin = createAdminClient();
  const journal = (message: string) => journaliserEchec(admin, { source: "garmin-oauth", userId: user.id, url: "/api/garmin/oauth/callback", message });
  const r = await echangerCode(conf, { code, verificateur: cookie.verificateur, redirectUri: adresseRetour(url.origin) });
  if (!r.ok) {
    await journal(`Échange du code Garmin refusé (${r.code}, HTTP ${r.status})`);
    return sortie(r.code === "indisponible" ? "indisponible" : "erreur");
  }
  // L'accès est ouvert chez Garmin : si la suite échoue, on le rend, sinon personne ne pourrait le retirer.
  const rendre = async () => {
    const rendu = await retirerAcces(r.jetons.acces);
    if (rendu.etat !== "fait") await journal(`Accès Garmin ouvert mais non enregistré ni rendu (HTTP ${rendu.status})`);
  };
  const id = await lireIdentifiant(r.jetons.acces);
  if (!id.ok) {
    await journal(`Identifiant Garmin illisible (HTTP ${id.status})`);
    await rendre();
    return sortie(occupe(id.status) ? "indisponible" : "erreur");
  }
  const autorisations = await lireAutorisations(r.jetons.acces);
  // AVANT la liaison : dès qu'elle existe, des séances peuvent arriver, et aucune ne doit partir chez Gemini.
  const dejaMarque = recoitGarminDirect(user.app_metadata);
  const { error: eMarque } = await admin.auth.admin.updateUserById(user.id, { app_metadata: champsGarminDirect() });
  if (eMarque) {
    await journal(`Marqueur Garmin non enregistré : ${eMarque.message}`);
    await rendre();
    return sortie("indisponible");
  }
  // Liaison refusée par la base : sans séance Garmin, les textes IA de ce compte n'ont pas à rester fermés.
  const demarquer = async () => {
    if (dejaMarque) return;
    const { error: e } = await admin.auth.admin.updateUserById(user.id, { app_metadata: GARMIN_DIRECT_EFFACE });
    if (e) await journal(`Marqueur Garmin non retiré : ${e.message}`);
  };
  const { error } = await admin.from("garmin_liaisons").upsert({
    user_id: user.id, garmin_user_id: id.id, jeton: r.jetons.acces, jeton_expire_le: r.jetons.accesExpireLe,
    renouvellement: r.jetons.renouvellement, renouvellement_expire_le: r.jetons.renouvellementExpireLe,
    autorisations, reliee_le: new Date().toISOString(), derniere_reception: null, envoi_accepte_le: null, envoi_refuse_le: null, fc_repos_le: null, acces_perdu_le: null,
  }, { onConflict: "user_id" });
  // 23505 : ce compte Garmin sert déjà un AUTRE compte Pacevo. Rendre l'accès couperait cet autre compte.
  if (error?.code === "23505") {
    await demarquer();
    await journal("Compte Garmin déjà relié à un autre compte Pacevo");
    return sortie("dejaRelie");
  }
  if (error) {
    await journal(`Jetons Garmin reçus mais non enregistrés : ${error.code ?? "?"} ${error.message}`);
    await rendre();
    await demarquer();
    return sortie("erreur");
  }
  // Relié, mais la case « activités » est décochée : dire « relié » laisserait attendre des séances qui ne viendront pas.
  return sortie(autorisations && !autorisations.includes("ACTIVITY_EXPORT") ? "sansSeances" : "ok");
}
