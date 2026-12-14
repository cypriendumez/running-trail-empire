/**
 * INCRÉMENT DU COMPTEUR PAR SOURCE (serveur uniquement : clé de service).
 *
 * Une seule écriture : la fonction SQL `compter_source_course` (migration 055, `security definer`,
 * exécutable par le seul rôle de service), qui ajoute 1 à la ligne (jour, source, course).
 * Elle ne reçoit QUE la source, l'identifiant de la course et le type : aucune donnée personnelle.
 *
 * Ne lève JAMAIS : un comptage manqué ne doit ni faire tomber une fiche ni bloquer une
 * redirection. Mais il n'est pas tu : `error_logs`, une ligne par jour et par cause.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { journaliserEchecUneFois, causeStable } from "@/lib/journal/echecServeur";
import { CLE_SOURCE, UUID } from "@/lib/races/sourcesSuivies";

export type Evenement = "vue" | "clic";

export async function compterSource(
  admin: SupabaseClient,
  e: { source: string; raceId: string; type: Evenement; url: string },
): Promise<boolean> {
  if (!CLE_SOURCE.test(e.source) || !UUID.test(e.raceId)) return false;
  try {
    const { error } = await admin.rpc("compter_source_course", { p_source: e.source, p_race: e.raceId, p_type: e.type });
    if (!error) return true;
    await journaliserEchecUneFois(admin, {
      source: "compteur-sources",
      message: `Comptage ${e.type} non enregistré : ${causeStable(error)}`,
      url: e.url,
      meta: { source: e.source, type: e.type, code: (error as { code?: string }).code ?? null },
    });
  } catch (err) {
    await journaliserEchecUneFois(admin, {
      source: "compteur-sources",
      message: `Comptage ${e.type} en exception : ${causeStable(err)}`,
      url: e.url,
      meta: { source: e.source, type: e.type },
    });
  }
  return false;
}
