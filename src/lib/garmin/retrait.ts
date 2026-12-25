import type { SupabaseClient } from "@supabase/supabase-js";
import { aujourdhui } from "@/lib/time/fuseau";
import { fuseauDuCoureur } from "@/lib/time/fuseauCoureur";
import { accesValable, type LiaisonGarmin } from "./liaison";
import { causeStable, journaliserEchecUneFois } from "@/lib/journal/echecServeur";
import { alignerPlan } from "./plan";
import { occupe, retirerAcces, type Configuration } from "./oauth";

/**
 * Rend à Garmin l'accès d'un coureur (déconnexion, suppression du compte).
 *  · `fait` ; · `aReessayer` : Garmin occupé, on garde les jetons ;
 *  · `reste` : des séances n'ont pas pu quitter le calendrier Garmin, le coureur doit les effacer lui-même ;
 *  · `aLaMain` : refus durable. Réessayer n'y changera rien et ne doit pas bloquer le droit à l'effacement.
 */
export async function rendreAccesGarmin(admin: SupabaseClient, conf: Configuration | null, l: LiaisonGarmin, f: typeof fetch = fetch): Promise<{ etat: "fait" | "aReessayer" | "aLaMain"; status: number; reste?: boolean }> {
  if (!conf) return { etat: "aLaMain", status: 0 };
  const a = await accesValable(admin, conf, l, f);
  if (!a.ok) return { etat: occupe(a.status) ? "aReessayer" : "aLaMain", status: a.status };
  // Après le retrait, plus rien ne pourrait effacer les séances à venir : elles resteraient au poignet, jamais mises
  // à jour. Garmin occupé : on garde tout et on réessaie. Refus durable : le droit de partir passe d'abord, et on le dit.
  const b = await alignerPlan(admin, a.acces, l, [], aujourdhui(await fuseauDuCoureur(admin, l.user_id)), f, "tout");
  const passager = b.echecs.find((e) => occupe(e.status));
  if (passager) return { etat: "aReessayer", status: passager.status };
  const reste = b.echecs.length > 0;
  if (reste) await journaliserEchecUneFois(admin, { source: "garmin-plan", userId: l.user_id, message: `Départ de Garmin, séances restées au calendrier : ${causeStable(b.echecs.map((e) => `${e.quoi} HTTP ${e.status}`).join(", "))}` });
  const r = await retirerAcces(a.acces, f);
  return r.etat === "fait" ? { etat: "fait", status: r.status, reste } : { etat: occupe(r.status) ? "aReessayer" : "aLaMain", status: r.status };
}
