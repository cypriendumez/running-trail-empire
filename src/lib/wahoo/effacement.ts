/**
 * EFFACER CE QUI VIENT DE WAHOO. Son contrat d'API (relu le 25/12/2026) l'exige dès que le coureur retire l'accès, dans
 * Pacevo ou chez Wahoo : contrairement aux autres marques, les séances déjà reçues ne restent pas.
 *
 * Reprenable : la ligne de liaison porte `a_effacer_depuis` et ne part qu'en DERNIER. Une étape ratée se refait au
 * passage périodique, sinon des séances resteraient sans que plus rien ne le sache.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { placeSeule } from "@/lib/coach/placeSeule";
import { WAHOO_DIRECT_EFFACE } from "@/lib/auth/consentement";
import { PREFIXE_WAHOO } from "@/lib/intervals/workoutRow";
import { causeStable, journaliserEchecUneFois } from "@/lib/journal/echecServeur";

type Reponse = { error: { code?: string | null; message: string } | null };
/** Ce que Wahoo a écrit et que l'autre marque ne donne peut-être pas : remis à vide, jamais laissé sous son nom. */
const VIDE = { distance_km: null, avg_hr: null, max_hr: null, avg_power_watts: null, max_power_watts: null, avg_pace_min_km: null, avg_cadence_spm: null, elevation_gain_m: null, elevation_loss_m: null, tss: null };

/** `true` : plus rien ne reste. `false` : c'est journalisé, et le passage périodique recommencera. */
export async function finirEffacement(admin: SupabaseClient, userId: string): Promise<boolean> {
  const rate = async (quoi: string, e: { code?: string | null; message: string }) => {
    await journaliserEchecUneFois(admin, { source: "wahoo", userId, message: `Effacement Wahoo arrêté (${quoi}) : ${e.code ?? "?"} ${causeStable(e)}` });
    return false;
  };
  const note = await admin.from("wahoo_liaisons").update({ a_effacer_depuis: new Date().toISOString() }).eq("user_id", userId).is("a_effacer_depuis", null);
  if (note.error) return rate("marque", note.error);

  // La même place que le rangement : aucune sortie d'une autre marque ne s'accroche à une séance qui s'en va.
  const place = await placeSeule(admin, userId, "rangement", async () => {
    // La même sortie, vue aussi par Garmin ou Hammerhead, avait été écartée au profit de celle de Wahoo : elle reprend sa place.
    const voisines = await admin.from("seances_jumelles").select("external_id, workout_id, ligne").eq("user_id", userId).neq("marque", PREFIXE_WAHOO);
    if (voisines.error) return rate("séances jumelles", voisines.error);
    for (const v of (voisines.data ?? []) as { external_id: string; workout_id: string; ligne: Record<string, unknown> }[]) {
      const pris = await admin.from("workouts").update({ ...VIDE, ...v.ligne }).eq("id", v.workout_id).eq("user_id", userId).like("external_id", `${PREFIXE_WAHOO}%`).select("id");
      if (pris.error) return rate("séance rendue à une autre marque", pris.error);
      if (!pris.data?.length) continue;
      const oubli = await admin.from("seances_jumelles").delete().eq("user_id", userId).eq("external_id", v.external_id);
      if (oubli.error) return rate("jumelle rendue", oubli.error);
    }
    const etapes: [string, () => PromiseLike<Reponse>][] = [
      ["jumelles Wahoo", () => admin.from("seances_jumelles").delete().eq("user_id", userId).eq("marque", PREFIXE_WAHOO)],
      ["séances", () => admin.from("workouts").delete().eq("user_id", userId).like("external_id", `${PREFIXE_WAHOO}%`)],
    ];
    for (const [quoi, faire] of etapes) { const { error } = await faire(); if (error) return rate(quoi, error); }
    return true;
  }, 4000);
  if (!place.pris || !place.r) return false;

  // Seulement si le coureur n'a pas relié de nouveau entre-temps.
  const fin = await admin.from("wahoo_liaisons").delete().eq("user_id", userId).not("a_effacer_depuis", "is", null).select("user_id");
  if (fin.error) return rate("liaison", fin.error);
  // Plus aucune donnée Wahoo : les textes écrits par l'IA peuvent se rouvrir, si le coureur les avait acceptés. Raté, ils
  // restent fermés : c'est le sens prudent, et c'est journalisé.
  if (fin.data?.length) {
    const { error } = await admin.auth.admin.updateUserById(userId, { app_metadata: WAHOO_DIRECT_EFFACE });
    if (error) await rate("marqueur du compte, textes IA restés fermés", error);
  }
  return true;
}
