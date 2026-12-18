export const dynamic = "force-dynamic";
import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { journaliserEchec, causeStable } from "@/lib/journal/echecServeur";
import { prenomSeul } from "@/lib/social/visibilite";
import { verdictGrossierete } from "@/lib/social/moderation";

/**
 * CE QU'UN AVIS MONTRE DE SON AUTEUR (17/12/2026) : la route est PUBLIQUE (aucune session
 * exigée au GET), et `select("*")` livrait à quiconque l'identifiant du compte de chaque auteur
 * et son nom complet. Colonnes NOMMÉES, sans `user_id`, et le prénom seul, comme le Club et les
 * parcours partagés. Les avis déjà enregistrés portent le nom complet : il est coupé à la lecture.
 */
const COLONNES_PUBLIQUES = "route_ref, author_name, rating, comment, created_at";
type AvisPublic = { route_ref: string; author_name: string | null; rating: number; comment: string | null; created_at: string | null };
const avisPublic = (a: AvisPublic): AvisPublic => ({ ...a, author_name: prenomSeul(a.author_name) ?? "Coureur" });

interface ReviewRow { route_ref: string; rating: number }

// GET /api/community/reviews?ref=tr-gr20            → avis détaillés + moyenne
// GET /api/community/reviews?refs=tr-gr20,ru-...     → agrégats (moyenne/nb) par parcours
export async function GET(req: NextRequest) {
  const supabase = await createClient();
  const { searchParams } = new URL(req.url);
  const refs = searchParams.get("refs");
  const ref = searchParams.get("ref");

  // Mode agrégats (pour la grille de cartes)
  if (refs) {
    const list = refs.split(",").map(s => s.trim()).filter(Boolean).slice(0, 600);
    if (list.length === 0) return NextResponse.json({ aggregates: {} });
    const { data, error } = await supabase
      .from("route_reviews")
      .select("route_ref, rating")
      .in("route_ref", list);
    if (error) return NextResponse.json({ aggregates: {} });
    const agg: Record<string, { sum: number; count: number }> = {};
    for (const r of (data ?? []) as ReviewRow[]) {
      const a = (agg[r.route_ref] ??= { sum: 0, count: 0 });
      a.sum += r.rating;
      a.count += 1;
    }
    const aggregates: Record<string, { avg: number; count: number }> = {};
    for (const [k, v] of Object.entries(agg)) {
      aggregates[k] = { avg: Math.round((v.sum / v.count) * 10) / 10, count: v.count };
    }
    return NextResponse.json({ aggregates });
  }

  // Mode détaillé (pour la fiche d'un parcours)
  if (!ref) return NextResponse.json({ reviews: [], avg: 0, count: 0 });
  const { data, error } = await supabase
    .from("route_reviews")
    .select(COLONNES_PUBLIQUES)
    .eq("route_ref", ref)
    .order("created_at", { ascending: false });
  if (error) return NextResponse.json({ reviews: [], avg: 0, count: 0 });
  const reviews = ((data ?? []) as AvisPublic[]).map(avisPublic);
  const count = reviews.length;
  const avg = count ? Math.round((reviews.reduce((s, r) => s + r.rating, 0) / count) * 10) / 10 : 0;
  return NextResponse.json({ reviews, avg, count });
}

// POST /api/community/reviews  → laisser / mettre à jour son avis (1 par parcours)
export async function POST(req: NextRequest) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Non authentifié" }, { status: 401 });

  const { ref, rating, comment } = await req.json();
  if (!ref || !rating) return NextResponse.json({ error: "Parcours et note requis" }, { status: 400 });
  // ⚠️ L'AVIS SUR UN PARCOURS EST PUBLIC (17/12/2026, audit Apple 1.2) : le commentaire passait
  // sans le filtre des grossièretés. Il porte sur les MOTS, jamais sur la note.
  const vAvis = verdictGrossierete(typeof comment === "string" ? comment : "");
  if (!vAvis.propre) {
    return NextResponse.json({ error: vAvis.mot
      ? `Avis refusé : « ${vAvis.mot} » n'a pas sa place ici.`
      : "Avis refusé : il contient une grossièreté.", motif: "grossierete" }, { status: 422 });
  }

  let author = "Coureur";
  const { data: prof } = await supabase.from("profiles").select("full_name").eq("id", user.id).single();
  // Le prénom seul : l'avis est lu par n'importe qui.
  if (prof?.full_name) author = prenomSeul(String(prof.full_name)) ?? author;

  const { data, error } = await supabase
    .from("route_reviews")
    .upsert(
      {
        route_ref: String(ref),
        user_id: user.id,
        author_name: author,
        rating: Math.max(1, Math.min(5, Math.round(Number(rating)))),
        comment: (comment || "").slice(0, 1000),
        created_at: new Date().toISOString(),
      },
      { onConflict: "route_ref,user_id" }
    )
    .select(COLONNES_PUBLIQUES)
    .single();

  // ⚠️ JAMAIS `error.message` À L'ÉCRAN (16/12/2026) : le texte de Postgres part dans error_logs.
  if (error) {
    await journaliserEchec(null, { source: "avis-parcours", userId: user.id, url: "/api/community/reviews", message: `Avis sur un parcours non enregistré : ${causeStable(error)}` });
    return NextResponse.json({ error: "Avis non enregistré. Réessaie dans un instant.", code: "enregistrement" }, { status: 500 });
  }
  return NextResponse.json({ review: avisPublic(data as AvisPublic) });
}
