export const dynamic = "force-dynamic";
import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { estAdmin } from "@/lib/admin/acces";
import { compterSource } from "@/lib/races/compteurSources";
import { traiterSortie, type LigneCourseSortie } from "@/lib/races/sortieCourse";

/**
 * GET /api/courses/sortie?race=<uuid>&lien=inscription|source — compte le clic vers le site de la
 * source (partenaire), puis redirige (302) vers l'adresse OFFICIELLE de la course LUE EN BASE.
 * Jamais une adresse passée en paramètre : pas de redirection ouverte (lib/races/sortieCourse).
 * Publique, comme la fiche. Aucune donnée personnelle n'est lue pour être écrite.
 */
const CHAMPS = "id,name,city,registration_url";
// Migration 032 : colonnes lues seulement si elles existent (même repli que la fiche).
const CHAMPS_032 = ",inscription_url,site_officiel,source_id";

export async function GET(req: Request) {
  const admin = createAdminClient();
  const url = new URL(req.url);
  const r = await traiterSortie(url.searchParams, req.headers, {
    lireCourse: async (id) => {
      const complet = await admin.from("races").select(CHAMPS + CHAMPS_032).eq("id", id).maybeSingle();
      const { data, error } = complet.error?.code === "42703"
        ? await admin.from("races").select(CHAMPS).eq("id", id).maybeSingle()
        : complet;
      if (error) throw new Error(error.message);
      return (data as LigneCourseSortie | null) ?? null;
    },
    compter: (source, raceId) => compterSource(admin, { source, raceId, type: "clic", url: "/api/courses/sortie" }),
    estEditeur: async () => {
      const { data: { user } } = await (await createClient()).auth.getUser();
      return !!user && estAdmin(user.email);
    },
  });
  const entetes = { "Cache-Control": "no-store", "X-Robots-Tag": "noindex, nofollow" };
  if (r.statut === 302) return NextResponse.redirect(r.destination, { status: 302, headers: entetes });
  return NextResponse.json({ error: r.message }, { status: r.statut, headers: entetes });
}
