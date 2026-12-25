export const dynamic = "force-dynamic";
import { NextResponse, type NextRequest } from "next/server";
import { aConsenti, champsWahooDirect, recoitWahooDirect, WAHOO_DIRECT_EFFACE } from "@/lib/auth/consentement";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { etatsEgaux } from "@/lib/intervals/oauth";
import { identifiantsDe } from "@/lib/intervals/identifiants";
import { journaliserEchec } from "@/lib/journal/echecServeur";
import { CHEMIN_COOKIE, COOKIE_ETAT, PAGE_RETOUR, adresseRetour, configurationWahoo, echangerCode, lireCompte, lireCookie, occupe, retirerAcces } from "@/lib/wahoo/oauth";
import { finirEffacement } from "@/lib/wahoo/effacement";
import { rendreAccesWahoo } from "@/lib/wahoo/retrait";
import { lireLiaison, listerSeances, type LiaisonWahoo } from "@/lib/wahoo/synchro";

/**
 * GET /api/wahoo/oauth/callback?code=…&state=… (ou ?error=access_denied)
 * Le `state` se compare à celui du cookie AVANT tout échange : sinon un tiers ferait relier le compte d'un coureur à SON
 * compte Wahoo. Le cookie est effacé à chaque sortie. Ni code, ni secret, ni jeton dans un journal ou une adresse.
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
    page.searchParams.set("wahoo", statut);
    return vers(page);
  };
  if (q.get("error")) return sortie(q.get("error") === "access_denied" ? "refuse" : "erreur");
  const code = q.get("code") ?? "";
  if (!attendu || !code || !etatsEgaux(q.get("state") ?? "", attendu)) return sortie("invalide");

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return vers(new URL("/login", url.origin));
  if (!aConsenti(user.app_metadata)) return sortie("erreur");
  const conf = configurationWahoo();
  if (!conf) return sortie("indisponible");
  const { data: profil, error: eProfil } = await supabase.from("profiles").select("intervals_athlete_id, intervals_api_key").eq("id", user.id).single();
  if (eProfil) return sortie("indisponible");
  if (identifiantsDe(profil)) return sortie("intervals");

  const admin = createAdminClient();
  const journal = (message: string) => journaliserEchec(admin, { source: "wahoo", userId: user.id, url: "/api/wahoo/oauth/callback", message });
  const r = await echangerCode(conf, { code, redirectUri: adresseRetour(url.origin) });
  if (!r.ok) {
    await journal(`Échange du code Wahoo refusé (${r.code}, HTTP ${r.status})`);
    return sortie(r.code === "indisponible" ? "indisponible" : "erreur");
  }
  const { jetons } = r;
  /** Un accès ouvert que rien ne suit chez nous : on le rend tout de suite. */
  const rendre = async () => {
    const x = await retirerAcces(jetons.acces);
    if (x.etat !== "fait") await journal(`Accès Wahoo ouvert, non enregistré ni rendu (HTTP ${x.status}) : à retirer à la main`);
  };
  const { id: compte, status: sCompte } = await lireCompte(jetons.acces);
  if (!compte) { await journal(`Identifiant du compte Wahoo illisible (HTTP ${sCompte})`); await rendre(); return sortie(occupe(sCompte) ? "indisponible" : "erreur"); }

  // Déjà relié à un AUTRE compte Pacevo : ne rien rendre, cela couperait l'accès de cet autre compte.
  const autre = await lireLiaison(admin, compte, "wahoo_user_id");
  if (autre.etat === "illisible" || autre.etat === "fermee") { await rendre(); return sortie("indisponible"); }
  if (autre.etat === "reliee" && autre.liaison.user_id !== user.id) return sortie("dejaRelie");

  // Le coureur peut décocher le droit de lire ses séances sur l'écran de Wahoo : sans lui, « relié » serait faux.
  const essai = await listerSeances(jetons.acces);
  if (!essai.ok && !occupe(essai.status)) {
    await journal(`Lecture des séances refusée à la liaison (HTTP ${essai.status})`);
    if (autre.etat !== "reliee") await rendre();
    return sortie("sansSorties");
  }

  // Un effacement dû, ou un AUTRE compte Wahoo relié jusque-là : ses séances partent d'abord. Écraser la ligne ferait oublier
  // qu'elles restent à effacer. Avant le marqueur IA, que la fin d'un effacement retire.
  const { data: ancienne, error: eAncienne } = await admin.from("wahoo_liaisons").select("*").eq("user_id", user.id).maybeSingle();
  if (eAncienne) { await journal(`Liaison Wahoo illisible : ${eAncienne.code ?? "?"} ${eAncienne.message}`); if (autre.etat !== "reliee") await rendre(); return sortie("indisponible"); }
  const avant = ancienne as LiaisonWahoo | null, aVider = !!avant && (!!avant.a_effacer_depuis || avant.wahoo_user_id !== compte);
  if (avant && aVider) {
    const rendu = avant.a_effacer_depuis ? "fait" : (await rendreAccesWahoo(admin, conf, avant)).etat;
    if (rendu === "aLaMain") await journal("Ancien compte Wahoo remplacé, accès à retirer à la main");
    if (rendu === "aReessayer" || !(await finirEffacement(admin, user.id))) { await rendre(); return sortie("indisponible"); }
  }

  // AVANT la liaison : dès qu'elle existe, des séances peuvent arriver, et aucune ne doit partir chez Gemini.
  const dejaMarque = !aVider && recoitWahooDirect(user.app_metadata);
  const { error: eMarque } = await admin.auth.admin.updateUserById(user.id, { app_metadata: champsWahooDirect() });
  if (eMarque) { await journal(`Marqueur Wahoo non enregistré : ${eMarque.message}`); if (autre.etat !== "reliee") await rendre(); return sortie("indisponible"); }
  const demarquer = async () => {
    if (dejaMarque) return;
    const { error: e } = await admin.auth.admin.updateUserById(user.id, { app_metadata: WAHOO_DIRECT_EFFACE });
    if (e) await journal(`Marqueur Wahoo non retiré : ${e.message}`);
  };

  const { error } = await admin.from("wahoo_liaisons").upsert({
    user_id: user.id, wahoo_user_id: compte, jeton: jetons.acces, jeton_expire_le: jetons.accesExpireLe, renouvellement: jetons.renouvellement,
    reliee_le: new Date().toISOString(), derniere_synchro: null, acces_perdu_le: null, a_effacer_depuis: null,
  }, { onConflict: "user_id" });
  if (error?.code === "23505") { await demarquer(); return sortie("dejaRelie"); }
  if (error) {
    await journal(`Jeton Wahoo reçu mais non enregistré : ${error.code ?? "?"} ${error.message}`);
    await rendre();
    await demarquer();
    return sortie("erreur");
  }
  return sortie("ok");
}
