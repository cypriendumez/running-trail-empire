/** RENDRE L'ACCÈS HAMMERHEAD : la déconnexion et la suppression du compte passent par ici. */
import type { SupabaseClient } from "@supabase/supabase-js";
import { retirerAcces, type Configuration } from "./oauth";
import { accesValable, type LiaisonHammerhead } from "./synchro";

/**
 * `aReessayer` : Hammerhead est occupé, on GARDE les jetons (les effacer laisserait un accès que personne ne pourrait plus
 * retirer). `aLaMain` : refus durable, la ligne s'efface quand même et l'appelant le journalise et le dit au coureur.
 */
export async function rendreAccesHammerhead(admin: SupabaseClient, conf: Configuration | null, l: LiaisonHammerhead, f: typeof fetch = fetch): Promise<{ etat: "fait" | "aReessayer" | "aLaMain"; status: number }> {
  if (!conf) return { etat: "aLaMain", status: 0 };
  const a = await accesValable(admin, conf, l, f);
  if (!a.ok) return { etat: a.perdu ? "aLaMain" : "aReessayer", status: a.status };
  return retirerAcces(conf, a.acces, f);
}
