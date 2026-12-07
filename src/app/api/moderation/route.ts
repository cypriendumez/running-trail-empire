export const dynamic = "force-dynamic";
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { verdictGrossierete } from "@/lib/social/moderation";

/**
 * POST /api/moderation — CE TEXTE PASSE-T-IL LE FILTRE ? (03/12/2026)
 *
 * Le nom et la présentation du profil s'écrivent dans `profiles` depuis le navigateur (pas de
 * route serveur). Apple veut un filtre sur tout contenu que les autres lisent (règle 1.2) ;
 * mais appeler le filtre dans la page envoyait au navigateur toute la liste des grossièretés
 * (`tests/chiffres.test.ts`, « la liste de grossièretés ne part pas dans le navigateur »).
 * La page demande donc ici, avant d'enregistrer, et ne reçoit qu'un booléen : ni la liste,
 * ni le mot fautif.
 *
 * Limite connue : l'écriture elle-même part encore du navigateur ; un client modifié peut
 * sauter cette question. Seule une fonction de la base rendrait le contrôle étanche.
 */
export async function POST(req: Request) {
  const sb = await createClient();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) return NextResponse.json({ error: "Non authentifié" }, { status: 401 });

  const body = await req.json().catch(() => ({})) as { texte?: unknown };
  if (typeof body.texte !== "string" || body.texte.length > 5000) {
    return NextResponse.json({ error: "Texte invalide" }, { status: 400 });
  }
  return NextResponse.json({ propre: verdictGrossierete(body.texte).propre });
}
