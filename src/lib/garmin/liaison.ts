/**
 * LA LIAISON GARMIN D'UN COUREUR, EN BASE (table `garmin_liaisons`, migration 062, serveur seulement).
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { causeStable, journaliserEchecUneFois } from "@/lib/journal/echecServeur";
import { aRenouveler, renouveler, type Configuration } from "./oauth";

export type LiaisonGarmin = {
  user_id: string; garmin_user_id: string; jeton: string; jeton_expire_le: string; renouvellement: string;
  renouvellement_expire_le: string; autorisations: string[] | null; reliee_le: string; derniere_reception: string | null;
  /** Le jour de la dernière FC de repos rangée : un résumé plus ancien ne la remplace pas. */
  fc_repos_le?: string | null;
  /** Quand le coureur a accepté que Pacevo ENVOIE son plan à Garmin. `null` : rien ne part. */
  envoi_accepte_le: string | null;
  /** Quand Garmin a refusé le plan faute d'autorisation du coureur, chez lui (412). Effacé dès qu'une séance passe. */
  envoi_refuse_le?: string | null;
  /** Quand Garmin a refusé notre accès pour de bon : le coureur doit relier son compte à nouveau. */
  acces_perdu_le?: string | null;
  /** La nuit la plus récente dont une mesure a changé depuis le dernier plan. */
  a_recaler_nuit?: string | null;
};
const COLONNES = "user_id, garmin_user_id, jeton, jeton_expire_le, renouvellement, renouvellement_expire_le, autorisations, reliee_le, derniere_reception, envoi_accepte_le, envoi_refuse_le, fc_repos_le, acces_perdu_le, a_recaler_nuit";

/** Table pas encore créée : ce n'est pas une panne, la fonction n'est pas ouverte. */
const tableAbsente = (e: { code?: string | null }) => e.code === "42P01" || e.code === "PGRST205";
export type LectureLiaison = { etat: "reliee"; liaison: LiaisonGarmin } | { etat: "aucune" } | { etat: "fermee" } | { etat: "illisible"; cause: string };

async function lire(admin: SupabaseClient, colonne: "user_id" | "garmin_user_id", valeur: string): Promise<LectureLiaison> {
  const { data, error } = await admin.from("garmin_liaisons").select(COLONNES).eq(colonne, valeur).maybeSingle();
  if (error) return tableAbsente(error) ? { etat: "fermee" } : { etat: "illisible", cause: `${error.code ?? "?"} ${error.message}` };
  return data ? { etat: "reliee", liaison: data as LiaisonGarmin } : { etat: "aucune" };
}
export const lireLiaison = (admin: SupabaseClient, userId: string) => lire(admin, "user_id", userId);
export const lireParIdentifiant = (admin: SupabaseClient, garminUserId: string) => lire(admin, "garmin_user_id", garminUserId);

/**
 * Un accès valable, renouvelé au besoin. Garmin remplace le jeton de renouvellement à chaque fois : le nouveau
 * est écrit AVANT d'être utilisé, et seulement si la ligne porte encore l'ancien (deux passages simultanés).
 */
export async function accesValable(admin: SupabaseClient, conf: Configuration, l: LiaisonGarmin, f: typeof fetch = fetch, maintenant = Date.now()): Promise<{ ok: true; acces: string } | { ok: false; status: number }> {
  if (!aRenouveler(l.jeton_expire_le, maintenant)) return { ok: true, acces: l.jeton };
  const r = await renouveler(conf, l.renouvellement, f, maintenant);
  if (!r.ok) {
    // Un autre passage a pu renouveler entre-temps : la base a alors un accès neuf.
    const relue = await lireLiaison(admin, l.user_id);
    if (relue.etat === "reliee" && relue.liaison.jeton !== l.jeton && !aRenouveler(relue.liaison.jeton_expire_le, maintenant)) return { ok: true, acces: relue.liaison.jeton };
    // Refus durable du renouvellement : l'accès est mort, seul le coureur peut le rouvrir. L'écran le lui dit.
    if (r.code === "refuse" && !l.acces_perdu_le) {
      const { error } = await admin.from("garmin_liaisons").update({ acces_perdu_le: new Date(maintenant).toISOString() }).eq("user_id", l.user_id).eq("renouvellement", l.renouvellement);
      if (error) await journaliserEchecUneFois(admin, { source: "garmin-plan", userId: l.user_id, message: `Accès Garmin perdu, non noté : ${error.code ?? "?"} ${causeStable(error)}` });
    }
    return { ok: false, status: r.status };
  }
  const { error } = await admin.from("garmin_liaisons").update({
    jeton: r.jetons.acces, jeton_expire_le: r.jetons.accesExpireLe, renouvellement: r.jetons.renouvellement, renouvellement_expire_le: r.jetons.renouvellementExpireLe, acces_perdu_le: null,
  }).eq("user_id", l.user_id).eq("renouvellement", l.renouvellement);
  // Non enregistré, l'ancien jeton est peut-être déjà mort : on ne fait pas semblant.
  return error ? { ok: false, status: 503 } : { ok: true, acces: r.jetons.acces };
}
