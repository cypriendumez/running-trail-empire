/**
 * UN SEUL PLAN À LA FOIS PAR COUREUR, QUELLE QUE SOIT LA MARQUE (25/12/2026).
 *
 * Garmin et Hammerhead gardaient chacun leur place (`recalage_pris_le`) : un coureur relié aux deux, qui rentre d'une sortie
 * à vélo avec sa montre et son compteur, lançait deux coachs ensemble, et son calendrier se remplissait en double. La place
 * se prend ici, par coureur (`plans_en_cours`, migration 064). Prise : l'appelant laisse sa marque « plan à revoir », le
 * passage suivant revient.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { causeStable, journaliserEchecUneFois } from "@/lib/journal/echecServeur";

/** Une place prise depuis plus longtemps que ça est morte avec sa fonction (coupée à 60 s). */
const PLACE_MORTE_MS = 2 * 60_000;

export async function planSeul<T>(admin: SupabaseClient, userId: string, construire: () => Promise<T>): Promise<{ pris: true; r: T } | { pris: false }> {
  const journal = (quoi: string, e: { code?: string | null; message: string }) =>
    journaliserEchecUneFois(admin, { source: "coach-auto", userId, message: `${quoi} : ${e.code ?? "?"} ${causeStable(e)}` });
  const prisLe = new Date().toISOString();
  const { error: ePrise } = await admin.from("plans_en_cours").insert({ user_id: userId, pris_le: prisLe });
  if (ePrise && ePrise.code !== "23505") { await journal("Place du plan illisible, plan remis", ePrise); return { pris: false }; }
  if (ePrise) {
    const { data, error } = await admin.from("plans_en_cours").update({ pris_le: prisLe }).eq("user_id", userId)
      .lt("pris_le", new Date(Date.now() - PLACE_MORTE_MS).toISOString()).select("user_id");
    if (error) { await journal("Place du plan illisible, plan remis", error); return { pris: false }; }
    if (!data?.length) return { pris: false };
  }
  try { return { pris: true, r: await construire() }; }
  finally {
    // Seulement la sienne : reprise entre-temps, elle est à un autre.
    const { error } = await admin.from("plans_en_cours").delete().eq("user_id", userId).eq("pris_le", prisLe);
    if (error) await journal("Place du plan non rendue", error);
  }
}
