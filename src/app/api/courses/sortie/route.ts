export const dynamic = "force-dynamic";
import { NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { estAdmin } from "@/lib/admin/acces";
import { compterSource } from "@/lib/races/compteurSources";
import { traiterSortie, lireLigneCourse } from "@/lib/races/sortieCourse";
import { journaliserEchecUneFois, causeStable } from "@/lib/journal/echecServeur";

/**
 * GET /api/courses/sortie?race=<uuid>&lien=inscription|source[&slug=<fiche>] — compte le clic vers le site
 * de la source (partenaire), puis redirige (302) vers l'adresse OFFICIELLE de la course LUE EN BASE.
 * Jamais une adresse passée en paramètre : pas de redirection ouverte (lib/races/sortieCourse).
 * Une panne renvoie le coureur sur la fiche ou sur /courses (même origine), jamais sur une erreur JSON.
 * Publique, comme la fiche. Aucune donnée personnelle n'est lue pour être écrite.
 */
const ENTETES = { "Cache-Control": "no-store", "X-Robots-Tag": "noindex, nofollow" };

export async function GET(req: Request) {
  const url = new URL(req.url);
  let admin: SupabaseClient | null = null;
  try { admin = createAdminClient(); } catch (e) { console.error("[compteur-sources] client admin indisponible :", causeStable(e)); }
  const journaliser = (message: string, meta?: Record<string, unknown>) =>
    journaliserEchecUneFois(admin, { source: "compteur-sources", message, url: "/api/courses/sortie", meta });
  try {
    const r = await traiterSortie(url.searchParams, req.headers, {
      lireCourse: (id) => lireLigneCourse(admin, id),
      compter: (source, raceId) => (admin ? compterSource(admin, { source, raceId, type: "clic", url: "/api/courses/sortie" }) : Promise.resolve(false)),
      estEditeur: async () => {
        const { data: { user } } = await (await createClient()).auth.getUser();
        return !!user && estAdmin(user.email);
      },
      journaliser,
    });
    if (r.statut === 302) {
      // Un retour interne reste sur NOTRE origine : `new URL(chemin, origine)`, chemin validé par `repliSortie`.
      const vers = r.interne ? new URL(r.destination, url.origin) : r.destination;
      return NextResponse.redirect(vers, { status: 302, headers: ENTETES });
    }
    return NextResponse.json({ error: r.message }, { status: r.statut, headers: ENTETES });
  } catch (e) {
    await journaliser(`Sortie en exception : ${causeStable(e)}`);
    return NextResponse.redirect(new URL("/courses", url.origin), { status: 302, headers: ENTETES });
  }
}
