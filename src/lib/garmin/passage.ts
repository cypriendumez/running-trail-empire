/**
 * LE PASSAGE PÉRIODIQUE DE GARMIN EN DIRECT (`sync-all`, toutes les 30 min environ) : ce qu'une alerte n'a pas pu finir.
 *  · les nuits et VFC mises de côté, dont l'heure est venue (Garmin ne promet pas de les renvoyer) ;
 *  · les plans restés à revoir (garde des 10 minutes, panne, coupure) ;
 *  · l'effacement du suivi des nuits au bout de dix jours.
 * Coureur par coureur : une panne chez l'un n'arrête pas les autres, et le temps se vérifie avant chacun.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { recalerApresGarmin } from "@/lib/intervals/syncAndCoach";
import { causeStable, journaliserEchecUneFois } from "@/lib/journal/echecServeur";
import { marquerARecaler, recevable } from "./alertes";
import { coureursEnAttente, purgerNuits, rangerSante } from "./rangerSante";

/** Le passage de nuit a refait le plan depuis : une marque plus vieille n'apprend plus rien. */
const MARQUE_PERIMEE_MS = 24 * 3600_000;

export async function passageGarmin(admin: SupabaseClient, jusquA: number, o: { maintenant?: () => number; recaler?: typeof recalerApresGarmin } = {}): Promise<{ vus: number; reportes: number }> {
  const heure = o.maintenant ?? Date.now, recaler = o.recaler ?? recalerApresGarmin, debut = heure();
  const journal = (userId: string | null, message: string) => journaliserEchecUneFois(admin, { source: "garmin-alertes", userId, url: "/api/cron/sync-all", message });
  const ePurge = await purgerNuits(admin, debut);
  if (ePurge) await journal(null, `Vieux suivi des nuits Garmin non effacé : ${ePurge.code ?? "?"} ${causeStable(ePurge)}`);
  const { error: ePerimees } = await admin.from("garmin_liaisons").update({ a_recaler_depuis: null, a_recaler_seance: false, a_recaler_nuit: null }).lt("a_recaler_depuis", new Date(debut - MARQUE_PERIMEE_MS).toISOString());
  if (ePerimees) await journal(null, `Vieilles marques Garmin non effacées : ${ePerimees.code ?? "?"} ${causeStable(ePerimees)}`);

  const attente = await coureursEnAttente(admin, debut);
  if (attente.erreur) await journal(null, `Nuits Garmin en attente illisibles : ${attente.erreur.code ?? "?"} ${causeStable(attente.erreur)}`);
  const { data: marques, error: eMarques } = await admin.from("garmin_liaisons").select("user_id").not("a_recaler_depuis", "is", null).order("a_recaler_depuis", { ascending: true }).limit(200);
  if (eMarques) await journal(null, `Plans Garmin à revoir illisibles : ${eMarques.code ?? "?"} ${causeStable(eMarques)}`);

  // Les plans à revoir d'abord, du plus ancien au plus récent ; puis les nuits en attente.
  const aVoir = [...new Set([...((marques ?? []) as { user_id: string }[]).map((m) => m.user_id), ...attente.userIds])];
  const enAttente = new Set(attente.userIds);
  let vus = 0;
  for (const userId of aVoir) {
    if (heure() >= jusquA) break;
    vus++;
    try {
      if (await recevable(admin, userId, journal) !== "oui") continue;
      if (enAttente.has(userId)) {
        const s = await rangerSante(admin, userId, { sommeils: [], vfc: [], resumes: [], mesures: [] }, heure());
        for (const e of s.erreurs) await journal(userId, `Santé Garmin, ${causeStable(e)}`);
        if (s.nuits.length) {
          const eMarque = await marquerARecaler(admin, userId, { seance: false, nuits: s.nuits }, heure());
          if (eMarque) await journal(userId, `Nuit Garmin reprise, plan non marqué à revoir : ${causeStable(eMarque)}`);
        }
      }
      await recaler(admin, userId);
    } catch (e) { await journal(userId, `Passage Garmin en exception : ${causeStable(e)}`); }
  }
  const reportes = aVoir.length - vus;
  // Une nuit en attente ne vit que deux jours : si le temps manque à chaque passage, ça doit se voir.
  if (reportes) await journal(null, "Passage Garmin sans le temps de voir tous les coureurs");
  return { vus, reportes };
}
