// ─────────────────────────────────────────────────────────────────────────────
//  REPLANIFIER APRÈS UN GESTE DU COUREUR — sans échec muet.
//
//  ⚠️ LE DÉFAUT (audit de nuit du 17/12/2026). Cinq routes (douleur « ça va mieux / c'est
//  passé », VMA saisie, ajustement appliqué, génération du plan, priorité d'une course)
//  lisaient les identifiants de montre ainsi :
//
//      const { data: creds } = await admin.from("profiles").select("intervals_athlete_id, intervals_api_key")…
//      await autoCoachForUser(admin, { …, apiKey: creds?.intervals_api_key ?? null }).catch(() => {});
//
//  Supabase RETOURNE ses erreurs : une lecture en panne donnait `creds = null`, donc un plan
//  reconstruit « sans montre ». Le calendrier changeait, la montre non : un coureur qui venait
//  de déclarer une douleur gardait au poignet la séance dure d'avant. Et l'exception de la
//  replanification partait dans la console (ou nulle part), que personne ne lit.
//
//  LA RÈGLE (celle de `lib/coach/objective.ts`) : identifiants illisibles → on NE replanifie
//  PAS (le plan en place reste, le passage suivant ou le cron de nuit reconstruira) et on
//  journalise. Exception de la replanification → journalisée. Le geste du coureur, lui, est
//  déjà enregistré : la route répond toujours son succès.
// ─────────────────────────────────────────────────────────────────────────────
import type { SupabaseClient } from "@supabase/supabase-js";
import { autoCoachForUser, type AutoResult } from "@/lib/ai/autoCoach";
import { journaliserEchec, causeStable } from "@/lib/journal/echecServeur";

export type DependancesReplanification = { autoCoach: typeof autoCoachForUser };

export type OptionsReplanification = {
  userId: string;
  /** Source dans `error_logs` (« douleur », « vma »…), 24 caractères au plus. */
  source: string;
  /** La route, affichée par /admin › Bugs. */
  url: string;
  /** Le geste qui déclenche la replanification, pour le message du journal. */
  apres: string;
  /** Prévenir par e-mail (voir `autoCoachForUser`). */
  notify?: boolean;
};

/** Motifs propres à cet utilitaire (le plan en place reste dans les deux cas). */
export const IDENTIFIANTS_ILLISIBLES = "identifiants illisibles";
export const REPLANIFICATION_EN_ECHEC = "replanification en échec";

export async function replanifierApresAction(
  admin: SupabaseClient,
  o: OptionsReplanification,
  deps: DependancesReplanification = { autoCoach: autoCoachForUser },
): Promise<AutoResult> {
  const journal = (message: string) => journaliserEchec(admin, { source: o.source, userId: o.userId, url: o.url, message });
  try {
    const { data: creds, error: eCreds } = await admin.from("profiles")
      .select("intervals_athlete_id, intervals_api_key").eq("id", o.userId).maybeSingle();
    if (eCreds) {
      await journal(`Replanification non lancée après ${o.apres}, identifiants de montre illisibles : ${eCreds.code ?? "?"} ${causeStable(eCreds)}`);
      return { processed: false, reason: IDENTIFIANTS_ILLISIBLES };
    }
    const c = (creds ?? null) as { intervals_athlete_id?: string | null; intervals_api_key?: string | null } | null;
    return await deps.autoCoach(admin, {
      userId: o.userId,
      athleteId: c?.intervals_athlete_id ?? null,
      apiKey: c?.intervals_api_key ?? null,
      ...(o.notify !== undefined ? { notify: o.notify } : {}),
    });
  } catch (e) {
    await journal(`Replanification en échec après ${o.apres} : ${causeStable(e)}`);
    return { processed: false, reason: REPLANIFICATION_EN_ECHEC };
  }
}
