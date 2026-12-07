import type { SupabaseClient } from "@supabase/supabase-js";
import { lignesVersMsgs, NB_CHARGES, TYPES_MESSAGES, TYPES_RECUS, type Msg } from "./conversation";

/**
 * Les messages d'un athlète : les PLUS RÉCENTS, remis dans l'ordre chronologique.
 *
 * ⚠️ L'ANCIENNE PAGE LISAIT LES 200 PLUS ANCIENS (`ascending: true` + `limit(200)`) : passé
 * 200 messages, plus aucun nouveau message n'apparaissait — ni du coach, ni des amis.
 *
 * Marque ensuite les messages reçus comme lus (la pastille du menu s'éteint) ; chaque message
 * garde son état « non lu » d'AVANT, pour que l'écran montre quelle conversation est nouvelle.
 * Une lecture en échec rend `{ erreur }` : l'appelant ne doit pas afficher une boîte vide comme
 * si l'athlète n'avait aucun message.
 */
export async function chargerMessages(
  sb: SupabaseClient, admin: SupabaseClient, userId: string,
): Promise<{ msgs: Msg[]; erreur?: string }> {
  const { data, error } = await sb.from("notifications")
    .select("id, type, data, created_at, read")
    .eq("user_id", userId).in("type", [...TYPES_MESSAGES])
    .order("created_at", { ascending: false }).limit(NB_CHARGES);
  if (error) return { msgs: [], erreur: error.message };
  const msgs = lignesVersMsgs(data);
  if (msgs.some((m) => m.nonLu)) {
    const { error: eLu } = await admin.from("notifications").update({ read: true })
      .eq("user_id", userId).in("type", [...TYPES_RECUS]).eq("read", false);
    if (eLu) console.error("[messages] marquage « lu » impossible :", eLu.message);
  }
  return { msgs };
}
