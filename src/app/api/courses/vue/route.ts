export const dynamic = "force-dynamic";
import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { estAdmin } from "@/lib/admin/acces";
import { estRobot } from "@/lib/visites/empreinte";
import { compterSource } from "@/lib/races/compteurSources";
import { UUID } from "@/lib/races/sourcesSuivies";
import { sourceDeLaLigne, CHAMPS_SORTIE, CHAMPS_SORTIE_032, type LigneCourseSortie } from "@/lib/races/sortieCourse";
import { journaliserEchecUneFois, causeStable } from "@/lib/journal/echecServeur";

/**
 * POST /api/courses/vue — une fiche de course d'une source partenaire a été vue (balise
 * `sendBeacon` de `CompteurVueSource`). La fiche est servie en cache (ISR, 1 h) : la compter
 * pendant son rendu serveur ne compterait qu'un rendu par heure, pas les visites.
 *
 * Répond TOUJOURS 204 : personne ne lit la réponse d'une balise.
 * La SOURCE n'est pas crue sur parole : on relit la course en base (`source_id` et liens d'inscription,
 * même règle que la fiche et le clic : `sourceDeLaLigne`).
 * Aucune donnée personnelle : seule la course est transmise, seul un compteur est écrit.
 */
const CORPS_MAX = 512;
const rien = () => new NextResponse(null, { status: 204, headers: { "Cache-Control": "no-store" } });

export async function POST(req: Request) {
  try {
    const annonce = Number(req.headers.get("content-length") ?? 0);
    if (Number.isFinite(annonce) && annonce > CORPS_MAX) return rien();
    const brut = await req.text();
    if (brut.length > CORPS_MAX) return rien();
    if (estRobot(req.headers.get("user-agent"))) return rien();
    if (/^(localhost|127\.0\.0\.1)(:|$)/.test(req.headers.get("host") ?? "")) return rien();
    const body = (JSON.parse(brut || "{}") ?? {}) as Record<string, unknown>;
    const race = typeof body.race === "string" ? body.race.toLowerCase() : "";
    if (!UUID.test(race)) return rien();

    const { data: { user } } = await (await createClient()).auth.getUser();
    if (user && estAdmin(user.email)) return rien();

    const admin = createAdminClient();
    const complet = await admin.from("races").select(CHAMPS_SORTIE + CHAMPS_SORTIE_032).eq("id", race).maybeSingle();
    const { data, error } = complet.error?.code === "42703"
      ? await admin.from("races").select(CHAMPS_SORTIE).eq("id", race).maybeSingle()
      : complet;
    if (error) {
      await journaliserEchecUneFois(admin, { source: "compteur-sources", message: `Vue : course illisible : ${causeStable(error)}`, url: "/api/courses/vue" });
      return rien();
    }
    const ligne = (data as LigneCourseSortie | null) ?? null;
    const source = ligne ? sourceDeLaLigne(ligne) : null;
    if (!ligne || !source) return rien();
    await compterSource(admin, { source: source.cle, raceId: String(ligne.id), type: "vue", url: "/api/courses/vue" });
  } catch { /* une balise ne fait jamais tomber une page */ }
  return rien();
}
