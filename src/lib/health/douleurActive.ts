// ─────────────────────────────────────────────────────────────────────────────
//  UNE DOULEUR EST-ELLE ACTIVE ? Pour les écrans qui n'ont pas le contexte du coach (Profil), avec les
//  MÊMES lectures et les MÊMES règles que lui (`buildAthleteContext`) : déclarations du schéma corporel
//  (`actives` : 14 jours, « c'est passé ») et douleurs cochées après une séance (`douleursDeSeance`).
//  Né de la relecture du 16/12/2026 : le Profil invitait à refaire le test VMA à fond pendant une douleur.
//  Une lecture en panne rend `error` ET `active: true` : aucun test n'est proposé (jamais « pas de douleur »).
// ─────────────────────────────────────────────────────────────────────────────
import type { SupabaseClient } from "@supabase/supabase-js";
import { actives, PEREMPTION_JOURS } from "@/lib/health/douleurs";
import { douleursDeSeance } from "@/lib/health/douleursSeance";
import { aujourdhui, FUSEAU_DEFAUT } from "@/lib/time/fuseau";

type Erreur = { code?: string; message: string };

/** `jour` : le jour du coureur (passé par les tests à date figée), aujourd'hui par défaut. */
export async function lireDouleurActive(sb: SupabaseClient, userId: string, jour: string = aujourdhui(FUSEAU_DEFAUT)):
  Promise<{ active: boolean; error: Erreur | null }> {
  const [declarees, ressentis] = await Promise.all([
    sb.from("notifications").select("data").eq("user_id", userId).eq("type", "pain_report").order("created_at", { ascending: false }).limit(10),
    sb.from("notifications").select("data").eq("user_id", userId).eq("type", "session_feedback")
      .gte("created_at", new Date(Date.now() - (PEREMPTION_JOURS + 1) * 86400000).toISOString())
      .order("created_at", { ascending: false }).limit(60),
  ]);
  const error = (declarees.error ?? ressentis.error ?? null) as Erreur | null;
  // En panne, on ne sait pas : compté comme une douleur active (aucune invitation au test), et l'erreur est rendue.
  if (error) return { active: true, error };
  const d = actives(((declarees.data ?? []) as { data?: unknown }[]).map((r) => (r.data ?? {}) as Parameters<typeof actives>[0][number]), jour);
  const s = douleursDeSeance(((ressentis.data ?? []) as { data?: Record<string, unknown> | null }[]).map((r) => r.data ?? {}) as Parameters<typeof douleursDeSeance>[0], jour);
  return { active: d.length > 0 || s.length > 0, error: null };
}
