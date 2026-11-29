import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * COMPTE PUBLIC OU PRIVÉ, COMME SUR STRAVA (Cyprien, 29/11/2026 : « il faut que ce soit
 * facile et simple »).
 *
 *  · Public (par défaut) : tout le monde peut te suivre d'un geste, et voir sur ton
 *    profil ce que tu as publié pour tes abonnés.
 *  · Privé : suivre devient une DEMANDE, que tu acceptes ou refuses ; tant qu'elle
 *    n'est pas acceptée, ton profil ne montre que ton nom et ta photo.
 *
 * Le réglage existait déjà : `profiles.is_private` (migration 021), dans Profil, mais il
 * ne réglait QUE les commentaires. Il commande désormais aussi le suivi, et s'offre dans
 * Paramètres › Confidentialité. La table `follows` portait déjà le statut `pending`,
 * prévu pour ça et jamais utilisé (migration 019) : aucun changement de base.
 */

/** Le statut d'un suivi vu par celui qui suit. */
export type EtatSuivi = "aucun" | "attente" | "suivi";

/** Statut à écrire dans `follows` quand on suit quelqu'un. */
export const statutNouveauSuivi = (cibleEstPrivee: boolean): "pending" | "accepted" =>
  cibleEstPrivee ? "pending" : "accepted";

/** L'état du bouton à partir de la ligne `follows` (ou de son absence). */
export function etatDeStatut(statut: string | null | undefined): EtatSuivi {
  return statut === "accepted" ? "suivi" : statut === "pending" ? "attente" : "aucun";
}

/**
 * Un athlète est-il en compte privé ? La colonne `profiles.is_private` (migration 021,
 * présente en production : vérifié le 29/11/2026).
 *
 * `null` = lecture impossible. ⚠️ Avant la relecture du 29/11, une panne répondait
 * « privé » : rien n'était exposé, mais un compte public s'affichait avec un cadenas et
 * un suivi partait en demande sans que personne ne le sache. Chaque appelant décide
 * désormais : 503 dans les routes, « indisponible » à l'écran — et jamais « public ».
 */
export async function estComptePrive(admin: SupabaseClient, id: string): Promise<boolean | null> {
  const { data, error } = await admin.from("profiles").select("is_private").eq("id", id).maybeSingle();
  if (error) return null;
  if (!data) return true;   // profil absent : on n'expose rien
  return (data as { is_private?: boolean | null }).is_private === true;
}

/**
 * Ce que le visiteur a le droit de voir du profil d'un autre athlète.
 * Soi-même : tout. Public : tout ce qui est publié pour les abonnés si on le suit,
 * les publications publiques sinon. Privé : rien d'autre que le nom et la photo tant
 * que la demande n'est pas acceptée.
 */
export function peutVoirProfil(o: { soiMeme: boolean; prive: boolean; etat: EtatSuivi }): boolean {
  return o.soiMeme || !o.prive || o.etat === "suivi";
}

/**
 * QUI VOIT MES ACTIVITÉS (29/11/2026, Cyprien : « sur Strava, quand on clique sur le
 * profil, on voit ses activités quand il est en public : exactement la même chose »).
 *
 * Réglage `activitesVisibles` des préférences (`notifications`, type `user_settings`) :
 *  · « tous »    : quiconque peut voir le profil voit les activités (défaut, comme Strava,
 *                  choix de Cyprien : un compte privé reste réservé à ses abonnés acceptés) ;
 *  · « abonnes » : seulement les abonnés acceptés ;
 *  · « moi »     : personne d'autre.
 * Seuls sortent date, titre, sport, distance, durée, dénivelé et allure : jamais la FC,
 * le tracé GPS, les notes ni le ressenti.
 */
export type VisibiliteActivites = "tous" | "abonnes" | "moi";
export const VISIBILITES_ACTIVITES: readonly VisibiliteActivites[] = ["tous", "abonnes", "moi"];
export const estVisibiliteActivites = (v: unknown): v is VisibiliteActivites =>
  typeof v === "string" && (VISIBILITES_ACTIVITES as readonly string[]).includes(v);

/** Le réglage d'un athlète ; `null` = lecture impossible (on ne montre alors rien). */
export async function lireVisibiliteActivites(admin: SupabaseClient, id: string): Promise<VisibiliteActivites | null> {
  const { data, error } = await admin.from("notifications")
    .select("data").eq("user_id", id).eq("type", "user_settings").maybeSingle();
  if (error) return null;
  const v = ((data as { data?: Record<string, unknown> } | null)?.data ?? {}).activitesVisibles;
  return estVisibiliteActivites(v) ? v : "tous";
}

/** Le visiteur voit-il les activités ? Il faut d'abord voir le profil (compte privé). */
export function peutVoirActivites(o: { soiMeme: boolean; prive: boolean; etat: EtatSuivi; reglage: VisibiliteActivites }): boolean {
  if (o.soiMeme) return true;
  if (!peutVoirProfil(o)) return false;
  return o.reglage === "tous" || (o.reglage === "abonnes" && o.etat === "suivi");
}

/** Les SEULES colonnes d'une séance montrées à un autre athlète. Énumérées, jamais `*`. */
export const COLONNES_ACTIVITE_PUBLIQUE = "id, title, type, sport, date, distance_km, duration_seconds, elevation_gain_m";

// ── CONTRÔLES DE CONFIDENTIALITÉ, FAÇON STRAVA (29/11/2026) ──────────────────
// Cyprien : « c'est un paramètre majeur, affiche-le là où les gens le voient, fais
// quelque chose de très similaire à Strava, voire mieux ». Tout vit dans les
// préférences (`notifications`, type `user_settings`) : aucune table à créer.

/** Les détails qu'un athlète peut masquer sur ses activités (Strava : « Détails masqués »). */
export type DetailMasquable = "titre" | "duree" | "allure" | "denivele";
export const DETAILS_MASQUABLES: readonly DetailMasquable[] = ["titre", "duree", "allure", "denivele"];
export function normaliserDetails(v: unknown): DetailMasquable[] {
  if (!Array.isArray(v)) return [];
  return DETAILS_MASQUABLES.filter((d) => v.includes(d));
}

/**
 * Une activité telle qu'un AUTRE athlète la reçoit : les détails masqués sont retirés
 * AVANT de quitter le serveur (jamais cachés seulement à l'écran). La durée masquée
 * emporte l'allure (elle s'en déduirait) ; le titre masqué devient vide (l'écran écrit
 * alors le sport).
 */
export function appliquerDetailsMasques<A extends { title?: string | null; duration_seconds?: number | null; elevation_gain_m?: number | null }>(
  a: A, masques: readonly DetailMasquable[],
): A & { sans_allure?: true } {
  const out: A & { sans_allure?: true } = { ...a };
  if (masques.includes("titre")) out.title = null;
  if (masques.includes("duree")) out.duration_seconds = null;
  if (masques.includes("denivele")) out.elevation_gain_m = null;
  if (masques.includes("allure") || masques.includes("duree")) out.sans_allure = true;
  return out;
}

/** Les comptes bloqués d'un athlète : des UUID, dédoublonnés, 200 au plus. */
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const BLOQUES_MAX = 200;
export function normaliserBloques(v: unknown): string[] {
  if (!Array.isArray(v)) return [];
  const vus = new Set<string>();
  for (const x of v) if (typeof x === "string" && UUID_RE.test(x)) vus.add(x.toLowerCase());
  return [...vus].slice(0, BLOQUES_MAX);
}

/** Les préférences de plusieurs athlètes en UNE lecture ; `null` = lecture impossible. */
export async function lireReglages(admin: SupabaseClient, ids: string[]): Promise<Map<string, Record<string, unknown>> | null> {
  if (!ids.length) return new Map();
  const { data, error } = await admin.from("notifications").select("user_id, data").eq("type", "user_settings").in("user_id", ids);
  if (error) return null;
  const m = new Map<string, Record<string, unknown>>();
  for (const r of data ?? []) m.set(String((r as { user_id: string }).user_id), ((r as { data?: Record<string, unknown> }).data ?? {}));
  return m;
}

/** A et B se sont-ils bloqués (dans un sens ou dans l'autre) ? */
export function blocageEntre(reglages: Map<string, Record<string, unknown>>, a: string, b: string): boolean {
  return normaliserBloques(reglages.get(a)?.bloques).includes(b.toLowerCase())
    || normaliserBloques(reglages.get(b)?.bloques).includes(a.toLowerCase());
}

/** La visibilité des activités lue dans des préférences déjà chargées (défaut « tous »). */
export const visibiliteDe = (r: Record<string, unknown> | undefined): VisibiliteActivites =>
  estVisibiliteActivites(r?.activitesVisibles) ? r.activitesVisibles : "tous";
