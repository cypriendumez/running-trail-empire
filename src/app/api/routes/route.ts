export const dynamic = "force-dynamic";
import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { journaliserEchec, causeStable } from "@/lib/journal/echecServeur";

export async function GET() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ routes: [] });

  // Les FAVORIS d'abord, puis les plus récents. C'est tout l'objet du cœur : le
  // parcours qu'on refait chaque semaine descendait d'un cran à chaque nouveau tracé,
  // jusqu'à se perdre sous les essais abandonnés.
  const { data, error } = await supabase
    .from("user_routes")
    .select("*")
    .eq("user_id", user.id)
    .order("is_favorite", { ascending: false })
    .order("created_at", { ascending: false });

  if (error) {
    // Migration 024 en retard : `is_favorite` n'existe pas encore et PostgREST rejette
    // le tri entier. On retombe sur l'ordre chronologique plutôt que de renvoyer une
    // liste VIDE — l'athlète perdrait l'accès à tous ses parcours pour une colonne.
    const repli = await supabase.from("user_routes").select("*")
      .eq("user_id", user.id).order("created_at", { ascending: false });
    // ⚠️ Si le repli échoue aussi, ce n'est pas « aucun parcours » (08/11/2026) : l'écran
    // basculait en silence sur la copie du navigateur, et l'athlète croyait les avoir perdus.
    if (repli.error) return NextResponse.json({ error: "Parcours momentanément illisibles." }, { status: 503 });
    return NextResponse.json({ routes: repli.data ?? [] });
  }
  return NextResponse.json({ routes: data ?? [] });
}

export async function POST(req: NextRequest) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Non authentifié" }, { status: 401 });

  const body = await req.json();
  const { name, coordinates, distance_km, elevation_gain_m, duration_min, difficulty } = body;

  if (!name || !coordinates?.length) {
    return NextResponse.json({ error: "Nom et coordonnées requis" }, { status: 400 });
  }

  const { data, error } = await supabase
    .from("user_routes")
    .insert({
      user_id: user.id,
      name,
      coordinates,         // [[lng,lat], ...]
      distance_km: Math.round(distance_km * 100) / 100,
      // ⚠️ `Math.round(null)` vaut 0 : un parcours dont l'altitude n'a pas pu être lue
      // serait enregistré « plat » et relu comme tel. On garde le trou.
      elevation_gain_m: typeof elevation_gain_m === "number" && Number.isFinite(elevation_gain_m) ? Math.round(elevation_gain_m) : null,
      // Même règle pour la durée et la difficulté : sans relief connu (hors de France, l'altitude
      // de l'IGN manque), elles ne sont pas estimées, et `difficulty || "green"` rendait « facile »
      // un parcours de montagne (relecture du 28/11/2026 ; colonnes rendues facultatives par 043).
      duration_min: typeof duration_min === "number" && Number.isFinite(duration_min) ? Math.round(duration_min) : null,
      difficulty: ["green", "blue", "red", "black"].includes(difficulty) ? difficulty : null,
      created_at: new Date().toISOString(),
    })
    .select()
    .single();

  // ⚠️ JAMAIS `error.message` À L'ÉCRAN (16/12/2026) : le texte de Postgres part dans error_logs.
  if (error) {
    await journaliserEchec(null, { source: "parcours", userId: user.id, url: "/api/routes", message: `Parcours non enregistré : ${causeStable(error)}` });
    return NextResponse.json({ error: "Parcours non enregistré. Réessaie dans un instant.", code: "enregistrement" }, { status: 500 });
  }
  return NextResponse.json({ route: data });
}

/**
 * PATCH { id, isFavorite } → met ou retire le cœur.
 *
 * On IMPOSE la valeur au lieu de basculer côté serveur : deux clics rapides sur le
 * cœur, ou deux onglets ouverts, et une bascule aveugle laisserait l'affichage et la
 * base en désaccord — un cœur plein à l'écran, un parcours non favori en base, sans
 * que rien ne le signale.
 */
export async function PATCH(req: NextRequest) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Non authentifié" }, { status: 401 });

  const body = await req.json().catch(() => ({})) as { id?: string; isFavorite?: boolean; elevationGainM?: number };
  const id = typeof body.id === "string" ? body.id : "";
  if (!id) return NextResponse.json({ error: "id requis" }, { status: 400 });

  /**
   * ── LE D+ D'UN PARCOURS ENREGISTRÉ, REMESURÉ À L'OUVERTURE (crash-test du 06/12/2026) ──
   * « La cavée aux coqs » affichait +197 m dans « Mes parcours » et 137 m une fois ouvert : le
   * chiffre de la liste datait de l'ancienne mesure d'altitude (modèle de surface). La Carte
   * renvoie ici la mesure IGN du même tracé, qui remplace l'ancienne.
   */
  if (body.elevationGainM !== undefined) {
    const dp = body.elevationGainM;
    if (typeof dp !== "number" || !Number.isFinite(dp) || dp < 0 || dp > 20000) {
      return NextResponse.json({ error: "elevationGainM invalide" }, { status: 400 });
    }
    const { data, error } = await supabase
      .from("user_routes")
      .update({ elevation_gain_m: Math.round(dp) })
      .eq("id", id).eq("user_id", user.id)
      .select("id, elevation_gain_m").maybeSingle();
    if (error) return NextResponse.json({ error: "Mise à jour impossible" }, { status: 500 });
    if (!data) return NextResponse.json({ error: "Parcours introuvable" }, { status: 404 });
    return NextResponse.json({ ok: true, route: data });
  }

  if (typeof body.isFavorite !== "boolean") return NextResponse.json({ error: "isFavorite requis" }, { status: 400 });

  // `eq("user_id")` en plus de l'identifiant : la RLS protège déjà, mais une requête
  // qui ne dit pas à qui appartient la ligne finirait par être copiée ailleurs sans
  // cette protection. On l'écrit ici pour qu'elle voyage avec le code.
  const { data, error } = await supabase
    .from("user_routes")
    .update({ is_favorite: body.isFavorite })
    .eq("id", id).eq("user_id", user.id)
    .select("id, is_favorite").maybeSingle();

  if (error) {
    // Migration 024 en retard : on le DIT, plutôt que de répondre « ok » à un cœur qui
    // n'a rien enregistré. Un succès mensonger est pire qu'une erreur affichée.
    return NextResponse.json({ error: "Favoris indisponibles : migration 024 à appliquer." }, { status: 503 });
  }
  if (!data) return NextResponse.json({ error: "Parcours introuvable" }, { status: 404 });
  return NextResponse.json({ ok: true, route: data });
}

export async function DELETE(req: NextRequest) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Non authentifié" }, { status: 401 });

  const { searchParams } = new URL(req.url);
  const id = searchParams.get("id");
  if (!id) return NextResponse.json({ error: "id requis" }, { status: 400 });
  // Un id qui n'est pas un UUID (parcours du repli local, `Date.now()`) n'a jamais été en
  // base : Postgres le rejetterait et la route répondait 500, comme une panne.
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) {
    return NextResponse.json({ error: "Parcours inconnu" }, { status: 404 });
  }

  const { error } = await supabase
    .from("user_routes")
    .delete()
    .eq("id", id)
    .eq("user_id", user.id);

  if (error) {
    await journaliserEchec(null, { source: "parcours", userId: user.id, url: "/api/routes", message: `Parcours non supprimé : ${causeStable(error)}` });
    return NextResponse.json({ error: "Parcours non supprimé. Réessaie dans un instant.", code: "suppression" }, { status: 500 });
  }
  return NextResponse.json({ ok: true });
}
