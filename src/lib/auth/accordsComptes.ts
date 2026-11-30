import type { SupabaseClient } from "@supabase/supabase-js";
import { aConsenti } from "@/lib/auth/consentement";

/**
 * LES COMPTES QUI ONT UN ACCORD SANTÉ EN VIGUEUR — pour les tâches qui tournent SANS le
 * coureur (synchronisation périodique, coach de nuit).
 *
 * ⚠️ AUDIT RGPD DU 30/11/2026 (I1) : la porte de l'accord n'existait que pour les PAGES
 * (`dashboard/layout`, `onboarding/layout`). Les tâches de fond importaient et analysaient
 * chaque nuit les données de santé de tout compte relié ou inscrit, accord enregistré ou
 * non : un compte d'avant le 11/10/2026 qui ne revenait jamais sur le site était traité
 * sans accord démontrable (RGPD art. 7(1) et 9(2)(a)). Elles ne traitent plus que les
 * comptes dont `aConsenti` est vrai ; les autres reprennent dès qu'ils ont répondu sur
 * `/consentement` (la page les y mène à leur prochaine visite).
 *
 * L'accord vit dans `app_metadata` (Auth), pas dans `profiles` : on le lit par l'API
 * d'administration, une page de 1 000 comptes à la fois.
 *
 * ⚠️ SANS RÉPONSE, ON NE TRAITE PERSONNE (`{ ok: false }`) : « je n'ai pas pu vérifier
 * l'accord » ne vaut pas accord. La tâche suivante réessaie ; l'appelant journalise.
 */
export type AccordsComptes = { ok: true; ids: Set<string> } | { ok: false; error: string };

const PAR_PAGE = 1000;

export async function comptesAvecAccord(admin: SupabaseClient): Promise<AccordsComptes> {
  const ids = new Set<string>();
  for (let page = 1; page <= 100; page++) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: PAR_PAGE });
    if (error) return { ok: false, error: error.message };
    const comptes = data?.users ?? [];
    for (const u of comptes) if (aConsenti(u.app_metadata)) ids.add(u.id);
    if (comptes.length < PAR_PAGE) return { ok: true, ids };
  }
  // 100 000 comptes lus sans atteindre la fin : on ne prétend pas avoir tout vu.
  return { ok: false, error: "liste des comptes non terminée (plus de 100 pages)" };
}

/** Partage une liste de profils entre ceux qui ont un accord en vigueur et ceux à sauter. */
export function separerParAccord<T extends { id: string }>(profils: T[], avecAccord: Set<string>): { traites: T[]; sautes: number } {
  const traites = profils.filter((p) => avecAccord.has(p.id));
  return { traites, sautes: profils.length - traites.length };
}

/** Le message (stable, sans nombre : le journal dédoublonne sur lui) des comptes sautés. */
export const MESSAGE_SANS_ACCORD = "Comptes sautés : aucun accord santé en vigueur (RGPD art. 9), en attente de /consentement";
