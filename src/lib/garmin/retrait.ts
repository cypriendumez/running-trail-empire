import type { SupabaseClient } from "@supabase/supabase-js";
import { aujourdhui } from "@/lib/time/fuseau";
import { fuseauDuCoureur } from "@/lib/time/fuseauCoureur";
import { accesValable, type LiaisonGarmin } from "./liaison";
import { estErreurTransitoire } from "@/lib/cron/transitoire";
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
  // L'ENVOI S'ARRÊTE D'ABORD, en base : un plan en train de partir relit cet accord avant chaque séance, et rien n'est reposé derrière nous.
  const { error: eAccord, status: sAccord } = await admin.from("garmin_liaisons").update({ envoi_accepte_le: null }).eq("user_id", l.user_id);
  if (eAccord) {
    if (estErreurTransitoire(eAccord, sAccord)) return { etat: "aReessayer", status: 503 };
    await journaliserEchecUneFois(admin, { source: "garmin-plan", userId: l.user_id, message: `Départ de Garmin, accord d'envoi non coupé : ${eAccord.code ?? "?"} ${causeStable(eAccord)}` });
  }
  if (!a.ok) return { etat: occupe(a.status) ? "aReessayer" : "aLaMain", status: a.status };
  // Après le retrait, plus rien ne pourrait effacer les séances à venir : elles resteraient au poignet, jamais mises
  // à jour. Garmin occupé : on garde tout et on réessaie. Refus durable : le droit de partir passe d'abord, et on le dit.
  const b = await alignerPlan(admin, a.acces, l, [], aujourdhui(await fuseauDuCoureur(admin, l.user_id)), f, "tout");
  const passager = b.echecs.find((e) => e.passager);
  if (passager) return { etat: "aReessayer", status: passager.status };
  const reste = b.echecs.some((e) => e.reste);
  if (reste) await journaliserEchecUneFois(admin, { source: "garmin-plan", userId: l.user_id, message: `Départ de Garmin, séances restées au calendrier : ${causeStable(b.echecs.map((e) => `${e.quoi} HTTP ${e.status}`).join(", "))}` });
  const r = await retirerAcces(a.acces, f);
  return { etat: r.etat === "fait" ? "fait" : occupe(r.status) ? "aReessayer" : "aLaMain", status: r.status, reste };
}
