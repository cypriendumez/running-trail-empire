/** RENDRE L'ACCÈS WAHOO : la déconnexion et la suppression du compte passent par ici. */
import type { SupabaseClient } from "@supabase/supabase-js";
import { retirerAcces, type Configuration } from "./oauth";
import { accesValable, type LiaisonWahoo } from "./synchro";

/**
 * `aReessayer` : Wahoo est occupé, on GARDE les jetons (les effacer laisserait un accès que personne ne pourrait plus
 * retirer). `aLaMain` : refus durable, tout s'efface quand même et l'appelant le journalise et le dit au coureur.
 */
export async function rendreAccesWahoo(admin: SupabaseClient, conf: Configuration | null, l: LiaisonWahoo, f: typeof fetch = fetch): Promise<{ etat: "fait" | "aReessayer" | "aLaMain"; status: number }> {
  if (!conf) return { etat: "aLaMain", status: 0 };
  const a = await accesValable(admin, conf, l, f);
  // Réglages refusés par Wahoo (4xx) : réessayer n'y changerait rien, et bloquerait le droit à l'effacement.
  if (!a.ok) return { etat: a.perdu || (a.status >= 400 && a.status < 500 && a.status !== 429 && a.status !== 408) ? "aLaMain" : "aReessayer", status: a.status };
  return retirerAcces(a.acces, f);
}
