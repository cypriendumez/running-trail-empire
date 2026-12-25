export const dynamic = "force-dynamic";
import { aConsenti } from "@/lib/auth/consentement";
import { identifiantsDe } from "@/lib/intervals/identifiants";
import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { etatsEgaux } from "@/lib/intervals/oauth";
import { journaliserEchec } from "@/lib/journal/echecServeur";
import {
  CHEMIN_COOKIE, COOKIE_ETAT, PAGE_RETOUR, adresseRetour, configurationPolar, echangerCode, enregistrerUtilisateur,
  lireCookie, supprimerUtilisateur,
} from "@/lib/polar/oauth";

/**
 * GET /api/polar/oauth/callback?code=…&state=… (ou ?error=access_denied)
 * L'adresse de retour déclarée chez Polar : https://pacevo.fr/api/polar/oauth/callback
 *
 * L'ORDRE COMPTE (le même que pour intervals.icu) :
 *  1. le `state` reçu doit être celui du cookie, AVANT tout échange : sinon un tiers peut faire
 *     relier le compte Pacevo d'un coureur à SON compte Polar, et les séances d'un inconnu entrent
 *     dans le plan du coureur sans que rien ne le signale ;
 *  2. le cookie est effacé à chaque sortie : un `state` ne sert qu'une fois ;
 *  3. on revient toujours sur une page fixe.
 * Ni le code, ni le secret, ni le jeton ne vont dans un journal ni dans une adresse.
 */
export async function GET(req: NextRequest) {
  const url = new URL(req.url);
  const attendu = lireCookie(req.cookies.get(COOKIE_ETAT)?.value);
  const sortie = (statut: string) => {
    const page = new URL(PAGE_RETOUR, url.origin);
    page.searchParams.set("polar", statut);
    const res = NextResponse.redirect(page, 303);
    res.cookies.set(COOKIE_ETAT, "", { path: CHEMIN_COOKIE, maxAge: 0 });
    return res;
  };

  // Le coureur a refusé sur l'écran de Polar (ou Polar signale une erreur) : rien n'est enregistré.
  if (url.searchParams.get("error")) return sortie(url.searchParams.get("error") === "access_denied" ? "refuse" : "erreur");

  const code = url.searchParams.get("code") ?? "";
  const etat = url.searchParams.get("state") ?? "";
  if (!attendu || !code || !etatsEgaux(etat, attendu)) return sortie("invalide");

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) {
    const res = NextResponse.redirect(new URL("/login", url.origin), 303);
    res.cookies.set(COOKIE_ETAT, "", { path: CHEMIN_COOKIE, maxAge: 0 });
    return res;
  }
  if (!aConsenti(user.app_metadata)) return sortie("erreur");

  const conf = configurationPolar();
  if (!conf) return sortie("indisponible");
  const admin = createAdminClient();
  // Une seule source par coureur, recontrôlée au retour : il a pu relier intervals.icu entre-temps.
  const { data: profil, error: eProfil } = await supabase.from("profiles").select("intervals_athlete_id, intervals_api_key").eq("id", user.id).single();
  if (eProfil) return sortie("indisponible");
  if (identifiantsDe(profil)) return sortie("intervals");
  const journal = (message: string) => journaliserEchec(admin, { source: "polar-oauth", userId: user.id, url: "/api/polar/oauth/callback", message });

  const r = await echangerCode({ ...conf, code, redirectUri: adresseRetour(url.origin) });
  if (!r.ok) {
    await journal(`Échange du code Polar refusé (${r.code}, HTTP ${r.status})`);
    return sortie(r.code === "indisponible" ? "indisponible" : "erreur");
  }

  const e = await enregistrerUtilisateur({ jeton: r.jeton, memberId: user.id, polarUserId: r.polarUserId });
  if (!e.ok) {
    await journal(`Enregistrement chez Polar refusé (${e.code}, HTTP ${e.status})`);
    return sortie(e.code === "consentement" ? "consentement" : e.code === "indisponible" ? "indisponible" : "erreur");
  }

  // Le jeton va dans une table que seul le serveur lit (migration 061) : jamais dans `profiles`.
  // `derniere_synchro` repart de zéro : une nouvelle autorisation relit tout de suite.
  const { error } = await admin.from("polar_liaisons").upsert(
    { user_id: user.id, polar_user_id: r.polarUserId, jeton: r.jeton, reliee_le: new Date().toISOString(), derniere_synchro: null },
    { onConflict: "user_id" },
  );
  // 23505 : ce compte Polar est déjà relié à un AUTRE compte Pacevo (index unique de la migration 061).
  // On ne supprime surtout pas l'utilisateur chez Polar : cela couperait l'accès de l'autre compte.
  if (error?.code === "23505") {
    await journal("Compte Polar déjà relié à un autre compte Pacevo");
    return sortie("dejaRelie");
  }
  if (error) {
    await journal(`Jeton Polar reçu mais non enregistré : ${error.code ?? "?"} ${error.message}`);
    // Sans ligne chez nous, l'accès ouvert chez Polar ne servirait à rien et personne ne pourrait
    // le retirer depuis Pacevo : on le rend tout de suite.
    const rendu = await supprimerUtilisateur({ jeton: r.jeton, polarUserId: r.polarUserId });
    if (rendu.etat !== "fait") await journal(`Accès Polar ${r.polarUserId} ouvert mais non enregistré ni rendu (HTTP ${rendu.status}) : à retirer à la main dans l'outil AccessLink`);
    return sortie("erreur");
  }
  return sortie("ok");
}
