import type { SupabaseClient } from "@supabase/supabase-js";
import { aConsenti } from "@/lib/auth/consentement";
import { estErreurTransitoire } from "@/lib/cron/transitoire";

/**
 * L'ACCORD SANTÉ D'UN COMPTE, LU AVANT TOUT TRAITEMENT SANS LE COUREUR (synchronisation
 * périodique, coach de nuit, alertes d'intervals.icu).
 *
 * ⚠️ AUDIT RGPD DU 30/11/2026 (I1) : la porte de l'accord n'existait que pour les PAGES
 * (`dashboard/layout`, `onboarding/layout`). Les tâches de fond importaient et analysaient
 * les données de santé de tout compte relié ou inscrit, accord enregistré ou non : un compte
 * d'avant le 11/10/2026 qui ne revenait jamais sur le site était traité sans accord
 * démontrable (RGPD art. 7(1) et 9(2)(a)). Elles ne traitent plus que les comptes dont
 * `aConsenti` est vrai ; les autres reprennent dès qu'ils ont répondu sur `/consentement`.
 *
 * L'accord vit dans `app_metadata` (Auth), pas dans `profiles` : on le lit par l'API
 * d'administration, COMPTE PAR COMPTE (`getUserById`), et seulement pour les comptes qu'on
 * s'apprête à traiter. (Première version : toute la liste `listUsers` à chaque passage de la
 * synchro, soit tous les comptes d'Auth pour 25 traités — relecture du 30/11/2026.)
 *
 * ⚠️ SANS RÉPONSE, ON NE TRAITE PAS : « je n'ai pas pu vérifier l'accord » ne vaut pas
 * accord. `passager` (estErreurTransitoire, avec l'erreur ET son statut) dit si réessayer
 * peut réussir : l'appelant en tire sa réponse (503 pour qu'on le relance) et décide de
 * journaliser (un refus durable) ou non (un incident qui passera).
 */
export type AccordDuCompte =
  | { etat: "accord" }
  | { etat: "sans_accord" }
  | { etat: "panne"; error: string; passager: boolean };

export async function accordDuCompte(admin: SupabaseClient, userId: string): Promise<AccordDuCompte> {
  try {
    const { data, error } = await admin.auth.admin.getUserById(userId);
    if (error) {
      const statut = (error as { status?: number }).status ?? null;
      // Compte effacé d'Auth (profil orphelin) : pas de compte, donc pas d'accord.
      if (statut === 404) return { etat: "sans_accord" };
      return { etat: "panne", error: error.message, passager: estErreurTransitoire({ message: error.message, code: (error as { code?: string }).code ?? null }, statut) };
    }
    return aConsenti(data?.user?.app_metadata) ? { etat: "accord" } : { etat: "sans_accord" };
  } catch (e) {
    // Exception (identifiant mal formé, coupure réseau) : jamais un accord.
    const message = e instanceof Error ? e.message : String(e);
    return { etat: "panne", error: message, passager: estErreurTransitoire(message, null) };
  }
}

export type AccordsComptes =
  | { ok: true; ids: Set<string> }
  | { ok: false; error: string; passager: boolean };

/** Lectures simultanées au plus : l'API d'administration d'Auth n'a pas à encaisser une rafale. */
const EN_PARALLELE = 5;

/**
 * Les comptes, parmi `userIds`, qui ont un accord en vigueur. Une seule panne de lecture et
 * PERSONNE n'est retenu (`ok: false`) : la tâche ne traite aucun compte ce passage-là,
 * le suivant réessaie. `passager` est faux dès qu'une des pannes est un refus durable.
 */
export async function comptesAvecAccord(admin: SupabaseClient, userIds: string[]): Promise<AccordsComptes> {
  const ids = new Set<string>();
  const pannes: { error: string; passager: boolean }[] = [];
  const uniques = [...new Set(userIds)];
  for (let i = 0; i < uniques.length; i += EN_PARALLELE) {
    const tranche = uniques.slice(i, i + EN_PARALLELE);
    const lus = await Promise.all(tranche.map((id) => accordDuCompte(admin, id)));
    lus.forEach((a, k) => {
      if (a.etat === "accord") ids.add(tranche[k]);
      else if (a.etat === "panne") pannes.push(a);
    });
  }
  if (pannes.length) {
    return { ok: false, error: pannes[0].error, passager: pannes.every((p) => p.passager) };
  }
  return { ok: true, ids };
}

/** Partage une liste de profils entre ceux qui ont un accord en vigueur et ceux à sauter. */
export function separerParAccord<T extends { id: string }>(profils: T[], avecAccord: Set<string>): { traites: T[]; sautes: number } {
  const traites = profils.filter((p) => avecAccord.has(p.id));
  return { traites, sautes: profils.length - traites.length };
}

/** Le message (stable, sans nombre : le journal dédoublonne sur lui) des comptes sautés. */
export const MESSAGE_SANS_ACCORD = "Comptes sautés : aucun accord santé en vigueur (RGPD art. 9), en attente de /consentement";
