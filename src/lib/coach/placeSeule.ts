/**
 * UN SEUL TRAVAIL À LA FOIS PAR COUREUR, POUR GARMIN ET HAMMERHEAD (25/12/2026), table `travaux_en_cours` (migration 064).
 *
 *  · « plan » : chaque marque gardait sa propre place (`recalage_pris_le`) ; relié aux deux, un coureur lançait deux coachs
 *    ensemble. Prise : l'appelant laisse sa marque « plan à revoir », le passage suivant revient.
 *  · « rangement » : la même sortie reçue des deux au même instant entrait deux fois, chacune lisant la base avant que
 *    l'autre écrive. On attend un peu, puis on refuse : la sortie est renvoyée ou relue.
 * Polar, le passage de nuit et les actions du coureur ne prennent PAS cette place.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { causeStable, journaliserEchecUneFois } from "@/lib/journal/echecServeur";

/** Une place prise depuis plus longtemps que ça est morte avec sa fonction (coupée à 60 s). */
const PLACE_MORTE_MS = 2 * 60_000;

export async function placeSeule<T>(admin: SupabaseClient, userId: string, travail: "plan" | "rangement", faire: () => Promise<T>, attendreMs = 0): Promise<{ pris: true; r: T } | { pris: false }> {
  const journal = (quoi: string, e: { code?: string | null; message: string }) =>
    journaliserEchecUneFois(admin, { source: "coach-auto", userId, message: `${quoi} (${travail}) : ${e.code ?? "?"} ${causeStable(e)}` });
  const limite = Date.now() + attendreMs;
  let prisLe = "";
  for (let pause = 50; ; pause = Math.min(pause * 2, 800)) {
    prisLe = new Date().toISOString();
    const { error: ePrise } = await admin.from("travaux_en_cours").insert({ user_id: userId, travail, pris_le: prisLe });
    if (!ePrise) break;
    if (ePrise.code !== "23505") { await journal("Place illisible, remis à plus tard", ePrise); return { pris: false }; }
    const { data, error } = await admin.from("travaux_en_cours").update({ pris_le: prisLe }).eq("user_id", userId).eq("travail", travail)
      .lt("pris_le", new Date(Date.now() - PLACE_MORTE_MS).toISOString()).select("user_id");
    if (error) { await journal("Place illisible, remis à plus tard", error); return { pris: false }; }
    if (data?.length) break;
    if (Date.now() >= limite) return { pris: false };
    await new Promise((ok) => setTimeout(ok, pause));
  }
  try { return { pris: true, r: await faire() }; }
  finally {
    // Seulement la sienne : reprise entre-temps, elle est à un autre.
    const { error } = await admin.from("travaux_en_cours").delete().eq("user_id", userId).eq("travail", travail).eq("pris_le", prisLe);
    if (error) await journal("Place non rendue", error);
  }
}
