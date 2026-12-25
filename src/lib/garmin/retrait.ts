import type { SupabaseClient } from "@supabase/supabase-js";
import { accesValable, type LiaisonGarmin } from "./liaison";
import { occupe, retirerAcces, type Configuration } from "./oauth";

/**
 * Rend à Garmin l'accès d'un coureur (déconnexion, suppression du compte).
 *  · `fait` ; · `aReessayer` : Garmin occupé, on garde les jetons ;
 *  · `aLaMain` : refus durable. Réessayer n'y changera rien et ne doit pas bloquer le droit à l'effacement.
 */
export async function rendreAccesGarmin(admin: SupabaseClient, conf: Configuration | null, l: LiaisonGarmin, f: typeof fetch = fetch): Promise<{ etat: "fait" | "aReessayer" | "aLaMain"; status: number }> {
  if (!conf) return { etat: "aLaMain", status: 0 };
  const a = await accesValable(admin, conf, l, f);
  if (!a.ok) return { etat: occupe(a.status) ? "aReessayer" : "aLaMain", status: a.status };
  const r = await retirerAcces(a.acces, f);
  return r.etat === "fait" ? { etat: "fait", status: r.status } : { etat: occupe(r.status) ? "aReessayer" : "aLaMain", status: r.status };
}
