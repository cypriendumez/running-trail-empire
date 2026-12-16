// ─────────────────────────────────────────────────────────────────────────────
//  LA LECTURE DES SÉANCES DE LA VMA — une seule, pour le coach et chaque écran (13/11/2026).
//
//  Les séances des `JOURS_VMA` derniers jours, TOUS SPORTS (l'acclimatation à la chaleur compte aussi
//  le vélo), sans plafond en nombre autre qu'un garde-fou. `effortDesSeances` garde ensuite la course à
//  pied et la fenêtre exacte. Avant : les 60 dernières séances — 7 semaines de courses seulement chez
//  un coureur qui fait aussi du vélo.
//
//  16/12/2026 (règle VMA validée par Cyprien) : la même lecture rend aussi le jour de la DERNIÈRE
//  BLESSURE DÉCLARÉE (`pain_report`, douleur de 4/10 ou plus déclarée dans Santé) : un test ou un effort
//  d'avant ne dit plus la VMA du retour. La lire ici, et pas écran par écran, garde UNE seule chaîne :
//  le coach et chaque écran voient la même blessure. Une lecture en panne est une PANNE (`error`),
//  jamais « aucune blessure ».
// ─────────────────────────────────────────────────────────────────────────────
import type { SupabaseClient } from "@supabase/supabase-js";
import { debutFenetreVma, PLAFOND_SEANCES_VMA } from "@/lib/dashboard/vmaAffichee";
import { repereDuJourCoureur } from "@/lib/time/fuseau";

export const COLONNES_SEANCES_VMA = "date,type,sport,distance_km,duration_seconds,avg_hr,max_hr,weather_temp_c,elevation_gain_m,elevation_loss_m";

type Erreur = { code?: string; message: string };

/** Le jour (AAAA-MM-JJ) de la déclaration de douleur la plus récente, `null` sans déclaration lisible. */
export function derniereBlessureDeclaree(lignes: readonly { data?: unknown }[] | null | undefined): string | null {
  let dernier: string | null = null;
  for (const l of lignes ?? []) {
    const d = String((l?.data as { date?: unknown } | null)?.date ?? "").slice(0, 10);
    if (/^\d{4}-\d{2}-\d{2}$/.test(d) && (dernier == null || d > dernier)) dernier = d;
  }
  return dernier;
}

/** La dernière blessure déclarée, lue seule (écrans qui lisent leurs séances eux-mêmes : Jour J, bilan). */
export async function lireDerniereBlessure(sb: SupabaseClient, userId: string, maintenant = repereDuJourCoureur()):
  Promise<{ blessureAu: string | null; error: Erreur | null }> {
  // Les déclarations des 121 derniers jours : au-delà, tout effort et tout test valable leur est postérieur.
  const r = await sb.from("notifications").select("data").eq("user_id", userId).eq("type", "pain_report")
    .gte("created_at", debutFenetreVma(maintenant)).order("created_at", { ascending: false }).limit(50);
  return r.error ? { blessureAu: null, error: r.error as Erreur } : { blessureAu: derniereBlessureDeclaree(r.data as { data?: unknown }[] | null), error: null };
}

export async function lireSeancesVma(sb: SupabaseClient, userId: string, maintenant = repereDuJourCoureur()):
  Promise<{ data: unknown[] | null; error: Erreur | null; blessureAu: string | null }> {
  const [seances, blessure] = await Promise.all([
    sb.from("workouts").select(COLONNES_SEANCES_VMA).eq("user_id", userId)
      .gte("date", debutFenetreVma(maintenant)).order("date", { ascending: false }).limit(PLAFOND_SEANCES_VMA),
    lireDerniereBlessure(sb, userId, maintenant),
  ]);
  return { data: seances.data as unknown[] | null, error: (seances.error ?? blessure.error ?? null) as Erreur | null, blessureAu: blessure.blessureAu };
}
