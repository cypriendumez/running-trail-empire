// ─────────────────────────────────────────────────────────────────────────────
//  LE FUSEAU DU COUREUR, CONNU DU SERVEUR (21/12/2026)
//
//  Le fuseau n'existait que dans le cookie `pacevo_tz`, donc seulement quand le coureur est devant
//  l'écran. Le coach de nuit, les alertes d'intervals.icu et les notifications tournent SANS lui :
//  ils comptaient tout à l'heure de Paris. À La Réunion (+3 h l'hiver) une notification pouvait partir
//  à minuit ; aux Antilles (−5 h l'hiver), le « jour » du plan changeait à 19 h.
//
//  Le navigateur le dépose par `/api/fuseau`, dans une ligne `notifications` de type
//  `fuseau_coureur` (le fourre-tout typé du projet : aucune migration). Jamais vu : Paris.
// ─────────────────────────────────────────────────────────────────────────────
import type { SupabaseClient } from "@supabase/supabase-js";
import { FUSEAU_DEFAUT, fuseauOuDefaut, fuseauValide } from "./fuseau";
import { causeStable, journaliserEchecUneFois } from "@/lib/journal/echecServeur";

export const TYPE_FUSEAU = "fuseau_coureur";

const lireLigne = (sb: SupabaseClient, userId: string) => sb.from("notifications").select("id, data")
  .eq("user_id", userId).eq("type", TYPE_FUSEAU).order("created_at", { ascending: false }).limit(1).maybeSingle();

/** Le fuseau du coureur ; Paris s'il est inconnu, ou si la lecture est en panne (et elle se journalise). */
export async function fuseauDuCoureur(sb: SupabaseClient, userId: string): Promise<string> {
  const { data, error } = await lireLigne(sb, userId);
  if (error) {
    await journaliserEchecUneFois(null, { source: "fuseau", userId, message: `Fuseau du coureur illisible, heure de Paris : ${error.code ?? "?"} ${causeStable(error)}` });
    return FUSEAU_DEFAUT;
  }
  return fuseauOuDefaut((data as { data?: { tz?: unknown } } | null)?.data?.tz);
}

/** Retient le fuseau du navigateur ; n'écrit que s'il a changé. */
export async function retenirFuseau(sb: SupabaseClient, userId: string, tz: unknown): Promise<"invalide" | "inchange" | "ecrit" | "echec"> {
  if (typeof tz !== "string" || !fuseauValide(tz)) return "invalide";
  const { data, error } = await lireLigne(sb, userId);
  const ligne = data as { id?: string; data?: { tz?: unknown } } | null;
  if (!error && ligne?.data?.tz === tz) return "inchange";
  // Illisible : on n'insère pas à l'aveugle (une seconde ligne à chaque panne) ; la prochaine visite réessaie.
  const { error: eEcriture } = error ? { error } : ligne?.id
    ? await sb.from("notifications").update({ data: { tz } }).eq("id", ligne.id).eq("user_id", userId)
    : await sb.from("notifications").insert({ user_id: userId, type: TYPE_FUSEAU, title: "fuseau", body: "", read: true, data: { tz } });
  if (!eEcriture) return "ecrit";
  await journaliserEchecUneFois(null, { source: "fuseau", userId, url: "/api/fuseau", message: `Fuseau du coureur non enregistré : ${eEcriture.code ?? "?"} ${causeStable(eEcriture)}` });
  return "echec";
}
