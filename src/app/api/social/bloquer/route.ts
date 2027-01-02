export const dynamic = "force-dynamic";
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { estUuid } from "@/lib/social/amisLiens";
import { tableBlocagesAbsente } from "@/lib/social/blocages";
import { athleteAccessible, athletesMasques, estMasque } from "@/lib/social/visibilite";
import { journaliserEchec } from "@/lib/journal/echecServeur";

/**
 * COMPTES BLOQUÉS (29/11/2026, Strava : « Comptes bloqués »), table `blocages` (045).
 *
 * GET → mes comptes bloqués ; POST { athleteId, bloquer } → bloque ou débloque.
 * Bloquer = UNE ligne insérée (atomique, plus de liste réécrite qui s'écrasait), puis
 * les abonnements coupés dans les deux sens (demandes comprises) : sans ça, l'athlète
 * bloqué continuerait de recevoir mes activités. La base refuse ensuite tout nouvel
 * abonnement entre les deux comptes (déclencheur de 045).
 */
const PAS_ENCORE = "Le blocage est momentanément indisponible : réessaie plus tard.";

export async function GET() {
  const sb = await createClient();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) return NextResponse.json({ error: "Non authentifié" }, { status: 401 });
  const admin = createAdminClient();
  const { data, error } = await admin.from("blocages").select("bloque, created_at").eq("bloqueur", user.id).order("created_at", { ascending: false }).limit(500);
  if (error) {
    if (tableBlocagesAbsente(error)) return NextResponse.json({ bloques: [] });
    return NextResponse.json({ error: "Liste momentanément indisponible" }, { status: 503 });
  }
  const ids = (data ?? []).map((l) => String((l as { bloque: string }).bloque));
  if (!ids.length) return NextResponse.json({ bloques: [] });
  const [{ data: profils, error: eP }, masques] = await Promise.all([
    admin.from("athletes_publics").select("id, full_name, avatar_url").in("id", ids),
    athletesMasques(admin, ids),
  ]);
  // Masqués ou accords illisibles (`*`) : une panne, pas une liste de comptes sans nom.
  if (eP || masques.has("*")) return NextResponse.json({ error: "Liste momentanément indisponible" }, { status: 503 });
  const parId = new Map((profils ?? []).map((p) => [String((p as { id: string }).id), p as { id: string; full_name: string | null; avatar_url: string | null }]));
  // Un athlète masqué depuis reste débloquable, mais sans son nom ni sa photo : bloquer
  // ne doit pas servir à lire l'identité de quelqu'un qui s'est retiré de la communauté.
  return NextResponse.json({
    bloques: ids.map((id) => {
      const p = parId.get(id);
      return p && !estMasque(masques, id) ? { id, full_name: p.full_name, avatar_url: p.avatar_url } : { id, full_name: null, avatar_url: null };
    }),
  });
}

export async function POST(req: Request) {
  const sb = await createClient();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) return NextResponse.json({ error: "Non authentifié" }, { status: 401 });
  const { athleteId, bloquer } = await req.json().catch(() => ({})) as { athleteId?: unknown; bloquer?: unknown };
  if (!estUuid(athleteId) || typeof bloquer !== "boolean") return NextResponse.json({ error: "Demande invalide" }, { status: 400 });
  const cible = athleteId.toLowerCase();
  if (cible === user.id) return NextResponse.json({ error: "On ne se bloque pas soi-même" }, { status: 400 });
  const admin = createAdminClient();

  if (!bloquer) {
    // Débloquer reste toujours possible, même si l'athlète s'est masqué depuis.
    const { error } = await admin.from("blocages").delete().eq("bloqueur", user.id).eq("bloque", cible);
    if (error) {
      if (tableBlocagesAbsente(error)) return NextResponse.json({ ok: true, bloque: false });
      await journaliserEchec(admin, { source: "bloquer", userId: user.id, message: `Déblocage non enregistré (${error.code ?? "?"}) : ${error.message}` });
      return NextResponse.json({ error: "Non enregistré, réessaie." }, { status: 500 });
    }
    return NextResponse.json({ ok: true, bloque: false });
  }

  // On ne bloque que quelqu'un qu'on peut voir : un identifiant deviné ne doit rien
  // apprendre (ni existence, ni nom dans la liste des comptes bloqués).
  const accessible = await athleteAccessible(admin, cible, undefined, { memeSansAccord: true });
  if (accessible === null) return NextResponse.json({ error: "Réessaie dans un instant." }, { status: 503 });
  if (!accessible) return NextResponse.json({ error: "Athlète introuvable" }, { status: 404 });

  const { error: eBloc } = await admin.from("blocages").upsert({ bloqueur: user.id, bloque: cible }, { onConflict: "bloqueur,bloque", ignoreDuplicates: true });
  if (eBloc) {
    if (tableBlocagesAbsente(eBloc)) return NextResponse.json({ error: PAS_ENCORE }, { status: 503 });
    await journaliserEchec(admin, { source: "bloquer", userId: user.id, message: `Blocage non enregistré (${eBloc.code ?? "?"}) : ${eBloc.message}` });
    return NextResponse.json({ error: "Non enregistré, réessaie." }, { status: 500 });
  }
  const { error: eSuivis } = await admin.from("follows").delete()
    .or(`and(follower_id.eq.${user.id},following_id.eq.${cible}),and(follower_id.eq.${cible},following_id.eq.${user.id})`);
  if (eSuivis) {
    // Le blocage est écrit (il efface déjà l'autre partout) ; les abonnements restants
    // se disent et se journalisent, jamais en silence.
    await journaliserEchec(admin, { source: "bloquer", userId: user.id, message: `Abonnements non retirés au blocage (${eSuivis.code ?? "?"}) : ${eSuivis.message}` });
    return NextResponse.json({ error: "Bloqué, mais les abonnements n'ont pas pu être retirés. Réessaie." }, { status: 500 });
  }
  return NextResponse.json({ ok: true, bloque: true });
}
