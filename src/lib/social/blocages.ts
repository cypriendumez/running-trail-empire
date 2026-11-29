import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * COMPTES BLOQUÉS — la table `blocages` (migration 045, à exécuter à la main).
 *
 * ⚠️ Première version (même jour) : une liste dans les préférences, relue puis réécrite
 * en entier. Deux relectures l'ont refusée : deux enregistrements croisés s'écrasaient
 * (un blocage pouvait disparaître sans signal), et rien en base n'empêchait un compte
 * bloqué de recréer l'abonnement. Une ligne par blocage : insérer ou retirer est
 * atomique, et la base refuse l'abonnement (déclencheur) et les publications (RLS).
 *
 * Tant que la migration n'est pas passée, la table n'existe pas : AUCUN blocage ne peut
 * exister, donc les lectures répondent « personne » (c'est exact), et l'écriture dit
 * que la fonction n'est pas encore disponible. Toute AUTRE erreur est une panne (`null`).
 */

/** La table n'existe pas encore (migration 045 pas exécutée). */
export function tableBlocagesAbsente(e: { code?: string | null; message?: string | null } | null | undefined): boolean {
  if (!e) return false;
  return e.code === "42P01" || e.code === "PGRST205" || (/blocages/.test(e.message ?? "") && /does not exist|schema cache|introuvable/i.test(e.message ?? ""));
}

type Ligne = { bloqueur: string; bloque: string };

/** Les athlètes à écarter des listes de `moi` : ceux qu'il a bloqués et ceux qui l'ont bloqué. `null` = panne. */
export async function bloquesPour(admin: SupabaseClient, moi: string): Promise<Set<string> | null> {
  const { data, error } = await admin.from("blocages").select("bloqueur, bloque").or(`bloqueur.eq.${moi},bloque.eq.${moi}`);
  if (error) return tableBlocagesAbsente(error) ? new Set() : null;
  const out = new Set<string>();
  for (const l of (data ?? []) as Ligne[]) out.add(l.bloqueur === moi ? l.bloque : l.bloqueur);
  return out;
}

/** Le sens du blocage entre moi et un autre : qui a bloqué qui. `null` = panne. */
export async function blocageAvec(admin: SupabaseClient, moi: string, autre: string): Promise<{ jeLaiBloque: boolean; ilMaBloque: boolean } | null> {
  const { data, error } = await admin.from("blocages").select("bloqueur, bloque")
    .or(`and(bloqueur.eq.${moi},bloque.eq.${autre}),and(bloqueur.eq.${autre},bloque.eq.${moi})`);
  if (error) return tableBlocagesAbsente(error) ? { jeLaiBloque: false, ilMaBloque: false } : null;
  const lignes = (data ?? []) as Ligne[];
  return { jeLaiBloque: lignes.some((l) => l.bloqueur === moi), ilMaBloque: lignes.some((l) => l.bloqueur === autre) };
}

/** Un blocage dans un sens ou dans l'autre ? `null` = panne. */
export async function bloqueEntre(admin: SupabaseClient, a: string, b: string): Promise<boolean | null> {
  const r = await blocageAvec(admin, a, b);
  return r === null ? null : r.jeLaiBloque || r.ilMaBloque;
}
