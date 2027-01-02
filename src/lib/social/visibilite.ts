import type { SupabaseClient } from "@supabase/supabase-js";
import { EMAIL_DEMO } from "@/lib/brand/compteDemo";
import { causeStable, journaliserEchecUneFois } from "@/lib/journal/echecServeur";
import { comptesAvecAccord } from "@/lib/auth/accordsComptes";
import { bloqueEntre } from "./blocages";
import type { EtatSuivi } from "./confidentialite";
import type { ProfilVu } from "@/components/social/ProfilAthlete";

/**
 * Parmi `ids`, les athlètes sans accord santé en vigueur : rien d'eux ne se montre à un autre.
 * `null` = accord illisible (l'appelant ne montre alors personne).
 */
export async function athletesSansAccord(admin: SupabaseClient, ids: readonly string[]): Promise<Set<string> | null> {
  if (!ids.length) return new Set();
  const accords = await comptesAvecAccord(admin, [...ids]);
  if (!accords.ok) {
    await journaliserEchecUneFois(admin, { source: "visibilite", message: `accords santé ${accords.passager ? "injoignables" : "illisibles"}, athlètes masqués : ${causeStable(accords.error)}`, url: "lib/social/visibilite" });
    return null;
  }
  return new Set(ids.filter((id) => !accords.ids.has(id)));
}

/**
 * Les athlètes qui ont décoché « visible dans la communauté » (Paramètres), et, parmi `aMontrer`,
 * ceux qui n'ont pas d'accord santé en vigueur (02/01/2027).
 *
 * `aMontrer` = les AUTRES athlètes que l'appelant s'apprête à montrer. Obligatoire, pour qu'aucun
 * nouvel appelant n'oublie l'accord : il se lit compte par compte, jamais pour tous les inscrits.
 *
 * ⚠️ À LIRE AVEC LE CLIENT ADMIN, JAMAIS AVEC CELUI DE L'ATHLÈTE CONNECTÉ. Le réglage
 * vit dans `notifications` (type `user_settings`), dont la politique `notifs_all_own`
 * ne laisse voir à chacun QUE ses propres lignes. Lu avec la session de l'athlète, cet
 * ensemble ne contenait donc au mieux que lui-même : la case décochée par quelqu'un
 * d'autre n'avait AUCUN effet, il apparaissait quand même dans les suggestions, la
 * recherche et — désormais — l'appariement des contacts. Constaté le 22/09/2026 en
 * relisant la politique (migration 001, ligne 397), pas en le voyant : avec un seul
 * inscrit, une liste « complète » ressemble à une liste juste.
 */
export async function athletesMasques(admin: SupabaseClient, aMontrer: readonly string[]): Promise<Set<string>> {
  const [{ data, error }, demo, sansAccord] = await Promise.all([
    admin.from("notifications").select("user_id, data").eq("type", "user_settings"),
    // Le compte de démonstration (examinateur d'Apple) n'est pas un coureur : toujours masqué (23/12/2026).
    // Lecture en échec : on n'en fait pas une panne de l'annuaire, aucune donnée réelle n'est exposée.
    admin.from("profiles").select("id").eq("email", EMAIL_DEMO),
    athletesSansAccord(admin, aMontrer),
  ]);
  // Une lecture en échec ne doit pas EXPOSER : on masque tout le monde plutôt que personne.
  if (error || sansAccord === null) return new Set(["*"]);
  const masques = new Set<string>(sansAccord);
  if (demo.error) await journaliserEchecUneFois(admin, { source: "compte-demo", message: `compte démo non masqué, lecture en échec : ${causeStable(demo.error)}` });
  else for (const p of (demo.data ?? []) as { id?: string }[]) if (p.id) masques.add(p.id);
  for (const row of data ?? []) {
    const settings = (row as { data?: Record<string, unknown> }).data ?? {};
    if (settings.communityVisible === false) masques.add(String((row as { user_id: string }).user_id));
  }
  return masques;
}

/** Vrai si l'athlète est masqué — ou si la liste n'a pas pu être lue (`*`). */
export const estMasque = (masques: Set<string>, id: string) => masques.has("*") || masques.has(id);

/**
 * Un AUTRE athlète existe-t-il pour les autres ? Inscription achevée ET pas masqué.
 * `null` = lecture impossible (la route le dit : panne ≠ introuvable).
 *
 * ⚠️ NÉ D'UNE FUITE TROUVÉE EN RELECTURE (29/11/2026) : la page profil écartait masqués
 * et inachevés, mais `/api/social/feed?auteur=` et `POST /api/social/follow` non. Un
 * identifiant suffisait à lire les publications d'un athlète qui s'était masqué, ou à
 * s'abonner à lui. Une seule règle, appelée par les trois.
 */
export async function athleteAccessible(admin: SupabaseClient, id: string, visiteur?: string, o?: { parLien?: boolean; memeSansAccord?: boolean }): Promise<boolean | null> {
  const [{ data, error }, masques, bloque] = await Promise.all([
    admin.from("athletes_publics").select("onboarding_completed").eq("id", id).maybeSingle(),
    // `memeSansAccord` : bloquer ou signaler. Ses messages et commentaires restent visibles, il faut
    // pouvoir s'en protéger ; ces deux routes ne montrent rien de lui.
    athletesMasques(admin, o?.memeSansAccord ? [] : [id]),
    // 29/11/2026 : un blocage, dans un sens ou dans l'autre, efface aussi l'athlète.
    visiteur ? bloqueEntre(admin, id, visiteur) : Promise.resolve(false),
  ]);
  if (error || bloque === null) return null;
  if (!data || (data as { onboarding_completed?: boolean | null }).onboarding_completed !== true) return false;
  if (bloque) return false;
  // Le lien PARTAGÉ par l'athlète (jeton vérifié, `jetonInvitation.ts`) passe le masquage, et
  // lui seul : ni l'inscription inachevée, ni un blocage. Masqué ou non, il mène à lui : la
  // liste des masqués n'a alors pas d'importance (même illisible).
  if (o?.parLien) return true;
  // Liste illisible : une panne, pas « introuvable ».
  if (masques.has("*")) return null;
  return !estMasque(masques, id);
}

/**
 * CE QU'UN AUTRE ATHLÈTE VOIT D'UN ATHLÈTE (16/12/2026, décision de Cyprien : « le lien doit
 * VRAIMENT mener au coureur qui l'a partagé, sinon il ne sert à rien »).
 *  · « complet » : la règle habituelle (compte privé, réglages d'activités) s'applique ensuite ;
 *  · « lien »    : athlète MASQUÉ, ouvert par SON lien (jeton vérifié) : prénom, photo et de quoi
 *                  le suivre (ou lui envoyer la demande, compte privé). Rien d'autre : ni ligue,
 *                  ni compteurs, ni activités, ni photos, même pour un abonné ;
 *  · « aucun »   : introuvable (inscription inachevée, ou masqué sans son lien).
 * Masqué reste masqué PARTOUT ailleurs : recherche, suggestions, contacts, ligues, fil.
 */
export type AccesAthlete = "complet" | "lien" | "aucun";
export function accesAthlete(o: { soiMeme: boolean; inscrit: boolean; masque: boolean; parLien: boolean }): AccesAthlete {
  if (o.soiMeme) return "complet";
  if (!o.inscrit) return "aucun";
  if (!o.masque) return "complet";
  return o.parLien ? "lien" : "aucun";
}

/** Le prénom seul, comme sur la page d'invitation : un lien partagé ne livre pas le nom complet. */
export const prenomSeul = (nom: string | null | undefined): string | null => nom?.trim().split(/\s+/)[0] || null;

/**
 * LE PROFIL D'UN MASQUÉ OUVERT PAR SON LIEN, construit ici et nulle part ailleurs : prénom,
 * photo, état du bouton, privé ou non (pour dire « demande »). Ni ligue, ni compteurs, ni
 * activités, ni photos : tout le reste est `null` ou absent, quoi qu'on passe en entrée.
 */
export function profilParLien(o: { id: string; nom: string | null; avatar: string | null; prive: boolean; etat: EtatSuivi; bloque: boolean; jeton: string | null }): ProfilVu {
  return {
    id: o.id, nom: prenomSeul(o.nom), avatar: o.avatar, ligue: null,
    abonnes: null, abonnements: null, nbActivites: null,
    prive: o.prive, etat: o.etat, soiMeme: false, visible: false,
    activitesCachees: o.bloque ? "bloque" : "masque", bloque: o.bloque,
    parLien: true, jeton: o.jeton,
  };
}

/**
 * Un athlète figure-t-il dans l'ANNUAIRE de `moi` (recherche, suggestions, lien collé sans
 * jeton) ? Ni masqué (ni liste illisible « * »), ni moi-même, ni bloqué dans un sens ou l'autre.
 * Le jeton d'invitation n'entre JAMAIS ici : masqué reste introuvable par la recherche.
 */
export const dansAnnuaire = (masques: Set<string>, bloques: Set<string>, moi: string) =>
  (a: { id: string }) => !estMasque(masques, a.id) && a.id !== moi && !bloques.has(a.id);

/**
 * Un membre d'une ligue apparaît-il SANS nom ni photo pour le visiteur ? Oui s'il a décoché
 * « profil visible dans les ligues » OU « visible dans la communauté » (relecture du 16/12/2026 :
 * ce second réglage n'était pas lu par les ligues), s'il y a un blocage entre eux, ou si l'une des
 * lectures a échoué (`null`, ou `*` pour les masqués) : jamais exposer sur une panne.
 */
export function membreAnonyme(o: {
  id: string;
  reglages: Map<string, Record<string, unknown>> | null;
  bloques: Set<string> | null;
  masques: Set<string>;
}): boolean {
  return o.reglages === null || o.reglages.get(o.id)?.leaguePublic === false
    || o.bloques === null || o.bloques.has(o.id) || estMasque(o.masques, o.id);
}

/**
 * LE NOM D'UN MEMBRE DE LIGUE (non anonyme) VU PAR UN AUTRE (17/12/2026). Le réglage « profil
 * visible dans les ligues » vaut « visible » tant qu'il n'a jamais été touché (Paramètres,
 * `b("leaguePublic", true)`) : un inscrit qui n'a rien choisi apparaissait avec son NOM COMPLET
 * dans le classement de dizaines d'inconnus. Le nom complet reste pour un ami (suivi réciproque)
 * ou pour qui a choisi « visible » lui-même ; tout autre voit le prénom seul.
 */
export function nomDansLigue(o: {
  id: string;
  nom: string | null;
  reglages: Map<string, Record<string, unknown>> | null;
  amis: Set<string>;
}): string | null {
  if (o.amis.has(o.id) || o.reglages?.get(o.id)?.leaguePublic === true) return o.nom;
  return prenomSeul(o.nom);
}

export { bloquesPour } from "./blocages";
