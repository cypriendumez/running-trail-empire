export const dynamic = "force-dynamic";
import { NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { estAdmin } from "@/lib/admin/acces";
import { compterSource } from "@/lib/races/compteurSources";
import { traiterVue, lireLigneCourse, CORPS_VUE_MAX } from "@/lib/races/sortieCourse";
import { journaliserEchecUneFois, causeStable } from "@/lib/journal/echecServeur";

/**
 * POST /api/courses/vue — une fiche de course d'une source partenaire a été vue (balise
 * `sendBeacon` de `CompteurVueSource`). La fiche est servie en cache (ISR, 1 h) : la compter
 * pendant son rendu serveur ne compterait qu'un rendu par heure, pas les visites.
 *
 * Répond TOUJOURS 204 : personne ne lit la réponse d'une balise. Mais un échec n'est jamais tu :
 * `traiterVue` (lib/races/sortieCourse) journalise chaque panne dans `error_logs`, et une exception
 * imprévue ici aussi. La source est relue en base, avec la règle des mentions de la fiche.
 * Aucune donnée personnelle : seule la course est transmise, seul un compteur est écrit.
 */
const rien = () => new NextResponse(null, { status: 204, headers: { "Cache-Control": "no-store" } });

export async function POST(req: Request) {
  let admin: SupabaseClient | null = null;
  const journaliser = (message: string, meta?: Record<string, unknown>) =>
    journaliserEchecUneFois(admin, { source: "compteur-sources", message, url: "/api/courses/vue", meta });
  try {
    const annonce = Number(req.headers.get("content-length") ?? 0);
    if (Number.isFinite(annonce) && annonce > CORPS_VUE_MAX) return rien();
    const brut = await req.text();
    try { admin = createAdminClient(); } catch (e) { console.error("[compteur-sources] client admin indisponible :", causeStable(e)); }
    await traiterVue(brut, req.headers, {
      lireCourse: (id) => lireLigneCourse(admin, id),
      compter: (source, raceId) => (admin ? compterSource(admin, { source, raceId, type: "vue", url: "/api/courses/vue" }) : Promise.resolve(false)),
      estEditeur: async () => {
        const { data: { user } } = await (await createClient()).auth.getUser();
        return !!user && estAdmin(user.email);
      },
      journaliser,
    });
  } catch (e) {
    await journaliser(`Vue en exception : ${causeStable(e)}`);
  }
  return rien();
}
