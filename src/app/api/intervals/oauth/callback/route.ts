export const dynamic = "force-dynamic";
import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { secretOAuth } from "@/lib/intervals/auth";
import { sansAdresse } from "@/lib/journal/sansAdresse";
import { TYPE_MONTRE_DELIEE, faireDeLaPlace } from "@/lib/intervals/liaisonUnique";
import { retirerSeancesCoachDesJours } from "@/lib/watch/intervals";
import {
  CHEMIN_COOKIE, COOKIE_ETAT, PAGE_RETOUR, codeManquantes, configurationOAuth, echangerCode,
  etatsEgaux, lireCookie,
} from "@/lib/intervals/oauth";

/**
 * GET /api/intervals/oauth/callback?code=…&state=… (ou ?error=access_denied)
 * L'adresse de retour déclarée chez intervals.icu : https://pacevo.fr/api/intervals/oauth/callback
 *
 * L'ORDRE COMPTE :
 *  1. le `state` reçu doit être celui du cookie posé au départ, AVANT tout échange de code.
 *     Sans ce contrôle, un tiers pourrait faire ouvrir à un athlète une adresse de retour
 *     portant SON propre code : le compte Pacevo de l'athlète serait relié au compte
 *     intervals.icu du tiers — ses séances partiraient sur la montre d'un inconnu, les
 *     sorties d'un inconnu entreraient dans son plan, et rien ne le signalerait ;
 *  2. le cookie est effacé à CHAQUE sortie : un `state` ne sert qu'une fois ;
 *  3. on revient toujours sur une page FIXE (`PAGE_RETOUR`), jamais sur une adresse lue
 *     dans l'URL (pas de redirection ouverte) ;
 *  4. UN COMPTE INTERVALS.ICU NE SERT QU'UN COMPTE PACEVO (24/12/2026, `lib/intervals/liaisonUnique`) :
 *     une fois le lien écrit, les AUTRES comptes Pacevo reliés au même compte intervals.icu sont
 *     détachés et prévenus, et leurs séances quittent le calendrier. Le retour le dit (`deplace=1`).
 */
export async function GET(req: NextRequest) {
  const url = new URL(req.url);
  const lu = lireCookie(req.cookies.get(COOKIE_ETAT)?.value);

  const sortie = (statut: string, manque?: string, deplace = false) => {
    const page = new URL(PAGE_RETOUR, url.origin);
    page.searchParams.set("intervals", statut);
    if (manque) page.searchParams.set("manque", manque);
    // Un drapeau, jamais un nom ni un identifiant : l'adresse reste dans l'historique du navigateur.
    if (deplace) page.searchParams.set("deplace", "1");
    if (lu?.retour === "inscription") page.searchParams.set("depuis", "inscription");
    if (lu?.marque) page.searchParams.set("marque", lu.marque);
    const res = NextResponse.redirect(page, 303);
    res.cookies.set(COOKIE_ETAT, "", { path: CHEMIN_COOKIE, maxAge: 0 });
    return res;
  };

  // L'athlète a refusé sur l'écran d'intervals.icu : rien n'est enregistré.
  if (url.searchParams.get("error")) return sortie("refuse");

  const code = url.searchParams.get("code") ?? "";
  const etat = url.searchParams.get("state") ?? "";
  if (!lu || !code || !etatsEgaux(etat, lu.etat)) return sortie("invalide");

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.redirect(new URL("/login", url.origin), 303);

  const conf = configurationOAuth();
  if (!conf) return sortie("indisponible");

  const r = await echangerCode({ ...conf, code });
  if (!r.ok) {
    await journaliser(user.id, `échange du code refusé (${r.code}, HTTP ${r.status})`, { cause: r.code, status: r.status });
    return sortie(r.code === "indisponible" ? "indisponible" : "erreur");
  }

  // Même écriture que la clé API, avec la session de l'athlète (RLS) : le jeton prend la
  // place de la clé, précédé de « oauth: » (voir `lib/intervals/auth`).
  const { error } = await supabase
    .from("profiles")
    .update({ intervals_athlete_id: r.athleteId, intervals_api_key: secretOAuth(r.jeton) })
    .eq("id", user.id);
  if (error) {
    await journaliser(user.id, `jeton reçu mais non enregistré : ${error.message}`, { db: error.code ?? null });
    return sortie("erreur");
  }

  // Ce compte Pacevo est relié : la trace d'un ancien détachement n'a plus rien à lui dire.
  const { error: eTrace } = await supabase.from("notifications").delete().eq("user_id", user.id).eq("type", TYPE_MONTRE_DELIEE);
  if (eTrace) await journaliser(user.id, "trace de détachement non effacée après une nouvelle liaison", { db: eTrace.code ?? null });

  // APRÈS l'écriture réussie, jamais avant : sinon un échec ci-dessus laisserait l'ancien compte
  // sans montre et celui-ci sans lien. Le client de service est obligatoire (profil d'un AUTRE compte).
  // Les autres comptes Pacevo sont détachés, et leurs séances quittent le calendrier intervals.icu.
  const place = await faireDeLaPlace(createAdminClient(), { athleteId: r.athleteId, userId: user.id, apiKey: secretOAuth(r.jeton) }, retirerSeancesCoachDesJours);
  for (const l of place.journal) await journaliser(user.id, l.message, l.meta);

  return r.manquantes.length ? sortie("partiel", codeManquantes(r.manquantes), place.deplace) : sortie("ok", undefined, place.deplace);
}

/** Au journal de /admin › Bugs. Jamais le code, le secret ni le jeton : seulement la cause. */
async function journaliser(userId: string, message: string, meta: Record<string, unknown>): Promise<void> {
  try {
    const { error } = await createAdminClient().from("error_logs").insert({
      user_id: userId, source: "intervals-oauth", message: sansAdresse(message).slice(0, 2000),
      url: "/api/intervals/oauth/callback", meta: sansAdresse(meta),
    });
    if (error) console.error("[intervals-oauth] journal non écrit :", error.message);
  } catch (e) {
    console.error("[intervals-oauth] journal non écrit :", e instanceof Error ? e.message : String(e));
  }
}
