export const dynamic = "force-dynamic";
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { journaliserEchec } from "@/lib/journal/echecServeur";
import { supprimerUtilisateur } from "@/lib/polar/oauth";
import { lireLiaison } from "@/lib/polar/synchro";

/**
 * POST /api/polar/deconnexion
 * Le coureur retire l'accès de Pacevo à son compte Polar (contrat AccessLink, §3.3) :
 *  1. Polar supprime l'utilisateur, ce qui révoque le jeton ;
 *  2. seulement ensuite, la ligne (et le jeton) est effacée chez nous.
 * Si Polar est injoignable, on GARDE la ligne et on répond 503 : effacer d'abord laisserait chez
 * Polar un accès que plus personne ne pourrait retirer. Les séances déjà reçues restent au coureur.
 */
export async function POST() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "non_authentifie" }, { status: 401 });

  const admin = createAdminClient();
  const l = await lireLiaison(admin, user.id);
  if (l.etat === "illisible") await journaliserEchec(admin, { source: "polar-oauth", userId: user.id, url: "/api/polar/deconnexion", message: `Liaison Polar illisible : ${l.cause}` });
  if (l.etat === "illisible") return NextResponse.json({ error: "liaison_illisible" }, { status: 503 });
  if (l.etat !== "reliee") return NextResponse.json({ ok: true });

  const r = await supprimerUtilisateur({ jeton: l.liaison.jeton, polarUserId: l.liaison.polar_user_id });
  // 403 : Polar refuse sans dire que l'accès a disparu. Le coureur a demandé le retrait : on cesse de
  // lire (ligne et jeton effacés, contrat §3.3) et on l'écrit, pour finir chez Polar à la main.
  if (r.etat !== "fait" && r.status !== 403) return NextResponse.json({ error: "polar_indisponible" }, { status: 503 });
  if (r.etat !== "fait") await journaliserEchec(admin, { source: "polar-oauth", userId: user.id, url: "/api/polar/deconnexion", message: `Retrait demandé, Polar répond 403 pour l'utilisateur ${l.liaison.polar_user_id} : jeton effacé chez Pacevo, désinscription à vérifier dans l'outil AccessLink` });

  const { error } = await admin.from("polar_liaisons").delete().eq("user_id", user.id);
  if (error) {
    await journaliserEchec(admin, { source: "polar-oauth", userId: user.id, url: "/api/polar/deconnexion", message: `Accès Polar retiré mais ligne non effacée : ${error.code ?? "?"} ${error.message}` });
    return NextResponse.json({ error: "effacement_impossible" }, { status: 500 });
  }
  return NextResponse.json({ ok: true });
}
