/**
 * AJOUTER DES AMIS — les fonctions pures derrière le QR code, les contacts et l'invitation.
 *
 * Rien ici ne touche au réseau ni au DOM : tout se teste avec des chaînes, y compris
 * les entrées absurdes (`tests/amis.crash.test.ts`).
 */

/** Clé locale où la page publique /amis/<id> dépose l'intention de suivre avant la connexion. */
export const CLE_SUIVRE = "pacevo.suivre";

/**
 * Le jeton d'invitation (`?c=`, voir `jetonInvitation.ts`, serveur) : 22 caractères base64url.
 * Il permet au lien PARTAGÉ par un coureur masqué de mener à lui (16/12/2026).
 */
export const JETON = /^[A-Za-z0-9_-]{22}$/;
export const estJeton = (v: unknown): v is string => typeof v === "string" && JETON.test(v);
const avecJeton = (chemin: string, jeton?: string | null) => (estJeton(jeton) ? `${chemin}?c=${jeton}` : chemin);

/** Le profil d'un athlète dans l'application : là où mènent le QR code et le lien partagé. */
export const cheminProfil = (id: string, jeton?: string | null) => avecJeton(`/dashboard/athletes/${id}`, jeton);

/** Un identifiant Supabase : un UUID, et rien d'autre. */
export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const estUuid = (v: unknown): v is string => typeof v === "string" && UUID.test(v);

/**
 * Le lien qu'encode le QR code d'un athlète : `/amis/<id>` sur le domaine public.
 *
 * ⚠️ UNE PAGE PUBLIQUE, PAS `/dashboard/…` : l'ami qui scanne n'est pas forcément
 * connecté, et le tableau de bord le renverrait vers /login en PERDANT le lien. La
 * page `/amis/<id>` reste lisible sans compte et garde l'intention jusqu'à la connexion.
 */
export function lienAmi(origine: string, id: string, jeton?: string | null): string {
  return avecJeton(`${origine.replace(/\/+$/, "")}/amis/${id}`, jeton);
}

/**
 * L'identifiant d'athlète porté par un lien scanné — ou `null` pour tout ce qui n'est
 * pas un lien Pacevo vers un athlète. Un QR code d'un autre service (une affiche, une
 * carte de visite) ne doit jamais devenir une navigation.
 */
export function idDepuisLien(texte: unknown, origine?: string): string | null {
  return invitationDepuisLien(texte, origine)?.id ?? null;
}

/** L'athlète ET le jeton d'un lien d'invitation (le jeton : `null` s'il manque ou n'en a pas la forme). */
export function invitationDepuisLien(texte: unknown, origine?: string): { id: string; jeton: string | null } | null {
  if (typeof texte !== "string" || texte.length > 300) return null;
  let url: URL;
  try { url = new URL(texte.trim()); } catch { return null; }
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  if (origine && url.origin !== origine) return null;
  const m = url.pathname.match(/^\/amis\/([^/]+)\/?$/);
  if (!m || !estUuid(m[1])) return null;
  const c = url.searchParams.get("c");
  return { id: m[1].toLowerCase(), jeton: estJeton(c) ? c : null };
}

/**
 * L'intention retenue avant la connexion (`CLE_SUIVRE`) : « <id> » ou « <id>.<jeton> ».
 * Le jeton doit traverser l'inscription, sinon le lien d'un coureur masqué ne mènerait plus
 * à lui une fois l'ami inscrit.
 */
export const intentionDe = (id: string, jeton?: string | null) => (estJeton(jeton) ? `${id}.${jeton}` : id);
export function lireIntention(v: unknown): { id: string; jeton: string | null } | null {
  if (typeof v !== "string") return null;
  const [id, jeton, ...reste] = v.split(".");
  if (reste.length || !estUuid(id)) return null;
  return { id: id.toLowerCase(), jeton: estJeton(jeton) ? jeton : null };
}

/**
 * OÙ MÈNE /amis/<id> (16/12/2026). Sans compte (ou identifiant invalide) : la page publique,
 * qui retient l'intention. Connecté avec un compte prêt : tout droit sur le profil. Connecté
 * mais sans accord santé ou questionnaire inachevé (ou profil illisible) : le tableau de bord
 * le renverrait vers /consentement ou /onboarding, qu'aucun `?c=` ne traverse. On RETIENT donc
 * l'intention (id et jeton vérifié) AVANT d'y aller : `ReprendreInvitation` la reprend à la fin.
 */
export type PorteInvitation = "page" | "profil" | "retenir";
export function porteInvitation(o: { connecte: boolean; idValide: boolean; consenti: boolean; profilIncomplet: boolean }): PorteInvitation {
  if (!o.connecte || !o.idValide) return "page";
  return o.consenti && !o.profilIncomplet ? "profil" : "retenir";
}

/**
 * Les adresses e-mail à comparer aux comptes — nettoyées, dédoublonnées, bornées.
 *
 * ⚠️ BORNÉES (100) : le sélecteur de contacts peut renvoyer un carnet entier ; sans
 * plafond, la requête `.in("email", …)` deviendrait un moyen d'énumérer les inscrits par
 * paquets de milliers. Cent adresses couvrent un carnet d'amis, pas un annuaire.
 */
export const CONTACTS_MAX = 100;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function normaliserEmails(entree: unknown): string[] {
  if (!Array.isArray(entree)) return [];
  const vus = new Set<string>();
  for (const v of entree) {
    if (typeof v !== "string") continue;
    const e = v.trim().toLowerCase();
    if (e.length > 254 || !EMAIL.test(e)) continue;
    vus.add(e);
    if (vus.size >= CONTACTS_MAX) break;
  }
  return [...vus];
}

/**
 * Un chemin de retour après connexion (`/login?next=…`) n'est accepté que s'il reste
 * SUR le site : un chemin absolu, sans `//` (qui ferait une adresse externe dans un
 * navigateur) ni schéma. Tout le reste retombe sur le tableau de bord.
 */
export function cheminSur(next: unknown, defaut = "/dashboard"): string {
  if (typeof next !== "string" || next.length > 500) return defaut;
  if (!next.startsWith("/") || next.startsWith("//") || /[\\\s]/.test(next) || /^\/[^/]*:/.test(next.split("?")[0])) return defaut;
  return next;
}

/**
 * Un lien de profil Pacevo (`…/amis/<id>`) ou un identifiant collé dans la barre de
 * recherche : l'identifiant, en minuscules ; `null` pour un nom ordinaire.
 */
export function lienColle(texte: unknown): string | null {
  return invitationColle(texte)?.id ?? null;
}

/**
 * CE QU'AFFICHE UN LIEN COLLÉ DANS LA RECHERCHE (relecture du 16/12/2026). Tout lien partagé
 * porte désormais `?c=`, celui d'un coureur VISIBLE aussi : on cherche donc d'abord
 * l'identifiant dans l'annuaire, et sa carte (avec Suivre) s'affiche (« liste »). On ne propose
 * « ouvrir le profil » (« ouvrir ») que si l'annuaire ne le trouve pas ET que le lien porte un
 * jeton : c'est le coureur masqué, dont le profil revérifie le jeton. Pendant la lecture
 * (`athletes === null`) ou une panne, la liste garde la main (squelette, message de panne).
 */
export type VueLienColle = "moi" | "ouvrir" | "liste";
export function vueLienColle(o: { colle: string | null; jeton: string | null; moi: string; athletes: readonly { id: string }[] | null; panne: boolean }): VueLienColle {
  if (o.colle === null) return "liste";
  if (o.colle === o.moi) return "moi";
  if (!o.jeton || o.panne || o.athletes === null) return "liste";
  return o.athletes.some((a) => a.id === o.colle) ? "liste" : "ouvrir";
}

/** Comme `lienColle`, avec le jeton d'invitation porté par le lien collé (`null` sinon). */
export function invitationColle(texte: unknown): { id: string; jeton: string | null } | null {
  if (typeof texte !== "string" || texte.length > 300) return null;
  const t = texte.trim();
  if (estUuid(t)) return { id: t.toLowerCase(), jeton: null };
  return /^https?:\/\//i.test(t) ? invitationDepuisLien(t) : null;
}

