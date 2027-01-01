export const dynamic = "force-dynamic";
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { COLONNES_ACCES, profilPeut } from "@/lib/billing/access";
import { identifiantsDe } from "@/lib/intervals/identifiants";
import { configurationOAuth } from "@/lib/intervals/oauth";
import { premierImportDu } from "@/lib/intervals/premierImport";

/**
 * GET /api/intervals/status
 * « Cet athlète a-t-il branché intervals.icu ? » — rien d'autre. Aucune clé ne sort.
 *
 * ⚠️ CETTE ROUTE RÉPONDAIT OUI POUR TOUT LE MONDE. Elle acceptait, à défaut d'identifiants
 * au profil, ceux des variables d'environnement — c'est-à-dire le compte intervals.icu de
 * l'ÉDITEUR — et renvoyait alors `configured: true`. Trois écrans s'y fient :
 * `components/AutoSync.tsx` lance la synchronisation automatique sur cette seule réponse,
 * l'onboarding coche l'étape « montre connectée », et l'onglet Sync affiche « connecté ».
 *
 * Le résultat, constaté en base le 23/08/2026 : le second compte de l'application, qui
 * n'a JAMAIS saisi d'identifiants, portait trois séances de l'éditeur dans sa table
 * `workouts` (`i178186948`, `i178009874`, `i177841573`). AutoSync avait lu ce `true` et
 * importé les sorties de quelqu'un d'autre, sans une seule erreur nulle part.
 *
 * `createAdminClient` a disparu avec le repli : la question porte sur l'utilisateur
 * connecté, elle se répond avec sa propre session.
 */
export async function GET() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();

  // Personne de connecté = personne dont on puisse décrire la configuration. Répondre
  // « configuré » d'après l'environnement revenait à parler du compte de l'éditeur à un
  // visiteur anonyme.
  if (!user) return NextResponse.json({ configured: false, source: null });

  const { data: profile, error } = await supabase
    .from("profiles")
    .select(`intervals_athlete_id, intervals_api_key, ${COLONNES_ACCES}`)
    .eq("id", user.id)
    .single();
  // ⚠️ UNE PANNE N'EST PAS « NON CONFIGURÉ » (08/11/2026). L'erreur n'était pas lue : une
  // lecture ratée répondait `configured: false`, qu'AutoSync garde en cache pour toute la
  // visite (plus aucune synchronisation) et que l'onglet Sync affichait « Non configuré »
  // à un athlète dont la montre est branchée. Réessayer peut réussir : 503.
  if (error) return NextResponse.json({ error: "statut_illisible" }, { status: 503 });

  const configured = !!identifiantsDe(profile);

  // `premierImport` : la montre est reliée et aucune séance de montre n'est en base. AutoSync
  // importe alors l'historique de lui-même, au lieu de laisser l'athlète devant une liste
  // vide et un bouton « Synchroniser » (09/11/2026). Compté seulement pour qui a une montre,
  // et l'erreur est LUE : un compte illisible répond `null`, pas « rien en base ».
  const seances = configured
    ? await supabase.from("workouts").select("id", { count: "exact", head: true })
        .eq("user_id", user.id).not("external_id", "is", null).not("external_id", "like", "polar:%").not("external_id", "like", "garmin:%").not("external_id", "like", "hammerhead:%").not("external_id", "like", "wahoo:%").not("external_id", "like", "apple-sante:%").not("external_id", "like", "health-connect:%")
    : null;
  const premierImport = premierImportDu(configured, seances);

  // `derniereSeance` : QUAND la dernière séance de montre est arrivée chez Pacevo (16/12/2026).
  // Un débutant ne savait pas si « connecté » voulait dire « ça marche » : la page n'affichait
  // une heure qu'après un clic sur « Synchroniser » dans la même visite. `created_at` est
  // l'heure d'arrivée réelle de la ligne (une mise à jour ne la change pas), `date` le jour de
  // la sortie. Aucune séance : `null`. Lecture ratée : `"illisible"`, jamais « aucune ».
  let derniereSeance: { recueLe: string; date: string } | null | "illisible" = null;
  if (configured) {
    const { data: d, error: eDerniere } = await supabase.from("workouts").select("created_at, date")
      .eq("user_id", user.id).not("external_id", "is", null).not("external_id", "like", "polar:%").not("external_id", "like", "garmin:%").not("external_id", "like", "hammerhead:%").not("external_id", "like", "wahoo:%").not("external_id", "like", "apple-sante:%").not("external_id", "like", "health-connect:%")
      // Un fichier GPX déposé à la main n'est pas une séance venue de la montre (« Montre reliée » serait faux).
      .not("external_id", "like", "gpx:%")
      .order("created_at", { ascending: false }).limit(1).maybeSingle();
    derniereSeance = eDerniere ? "illisible" : d?.created_at ? { recueLe: String(d.created_at), date: String(d.date) } : null;
  }

  // `oauth` : le bouton « Autoriser Pacevo sur intervals.icu » peut-il être proposé ? Seulement
  // quand l'identifiant ET le secret de l'application sont dans l'environnement — sinon il
  // mènerait à une erreur. Un booléen : rien de l'application ne sort.
  return NextResponse.json({ configured, source: configured ? "profile" : null, oauth: !!configurationOAuth(), derniereSeance, premierImport, envoiCompris: profilPeut(profile, "plan") });
}
