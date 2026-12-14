/**
 * RÉCEPTION D'UNE BALISE DU COMPTEUR (serveur) : `POST /api/courses/vue` et `POST /api/courses/clic`.
 *
 * Répond TOUJOURS 204 : personne ne lit la réponse d'une balise, et le bouton d'inscription n'en dépend
 * pas (son `href` est direct). Mais un échec n'est jamais tu : `traiterBalise` journalise chaque panne
 * dans `error_logs`, et une exception imprévue ici aussi. Le client admin est créé dans un `try`.
 * Aucune donnée personnelle : seule la course est transmise, seul un compteur est écrit.
 */
import { NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { estAdmin } from "@/lib/admin/acces";
import { compterSource } from "@/lib/races/compteurSources";
import { traiterBalise, lireLigneCourse, CORPS_VUE_MAX } from "@/lib/races/sortieCourse";
import { journaliserEchecUneFois, causeStable } from "@/lib/journal/echecServeur";

const rien = () => new NextResponse(null, { status: 204, headers: { "Cache-Control": "no-store" } });

export async function recevoirBalise(type: "vue" | "clic", req: Request): Promise<NextResponse> {
  const url = `/api/courses/${type}`;
  let admin: SupabaseClient | null = null;
  const journaliser = (message: string, meta?: Record<string, unknown>) =>
    journaliserEchecUneFois(admin, { source: "compteur-sources", message, url, meta });
  try {
    const annonce = Number(req.headers.get("content-length") ?? 0);
    if (Number.isFinite(annonce) && annonce > CORPS_VUE_MAX) return rien();
    const brut = await req.text();
    try { admin = createAdminClient(); } catch (e) { console.error("[compteur-sources] client admin indisponible :", causeStable(e)); }
    await traiterBalise(type, brut, req.headers, {
      lireCourse: (id) => lireLigneCourse(admin, id),
      compter: (source, raceId) => (admin ? compterSource(admin, { source, raceId, type, url }) : Promise.resolve(false)),
      estEditeur: async () => {
        const { data: { user } } = await (await createClient()).auth.getUser();
        return !!user && estAdmin(user.email);
      },
      journaliser,
    });
  } catch (e) {
    await journaliser(`${type === "vue" ? "Vue" : "Clic"} en exception : ${causeStable(e)}`);
  }
  return rien();
}
