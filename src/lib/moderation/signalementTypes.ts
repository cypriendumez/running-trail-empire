/**
 * SIGNALER UN CONTENU — ce qui se signale et pourquoi (30/11/2026).
 *
 * Né de l'audit des stores du 30/11/2026 (B1) : posts, commentaires, messages, clubs, défis
 * et profils publics n'avaient aucun bouton « Signaler ». Apple 1.2 exige « a mechanism to
 * report offensive content and timely responses », Google Play (contenus des utilisateurs)
 * « an in-app system for reporting ». Le blocage existait (045), le signalement non.
 *
 * Fichier SANS dépendance serveur : le bouton (composant client) l'importe. Les mêmes listes
 * se retrouvent dans les `check` de la migration 048 ; un test vérifie qu'elles concordent.
 */

/**
 * Les contenus écrits par les inscrits et vus par d'autres. `seance`, `photo` et `avis`
 * (17/12/2026, audit Apple 1.2) : le fil des séances d'amis, la visionneuse de photos et les
 * avis publiés sur /avis n'avaient aucun bouton « Signaler ». Ils exigent la migration 059
 * (contrainte élargie) ; d'ici là, `signaler.ts` les range sous le profil de leur auteur.
 */
export const TYPES_CONTENU = ["post", "commentaire", "message", "club", "defi", "profil", "seance", "photo", "avis"] as const;
/** Les types que la contrainte de la migration 048 connaît déjà (avant 059). */
export const TYPES_CONTENU_048 = ["post", "commentaire", "message", "club", "defi", "profil"] as const;
export type TypeContenu = (typeof TYPES_CONTENU)[number];

/** Une liste COURTE : au-delà de six choix, on ne lit plus, on clique au hasard. */
export const MOTIFS = ["harcelement", "haine", "sexuel", "violence", "spam", "autre"] as const;
export type Motif = (typeof MOTIFS)[number];

/** Le texte libre est borné : c'est un complément, pas une seconde messagerie. */
export const PRECISIONS_MAX = 500;

export const estTypeContenu = (v: unknown): v is TypeContenu => typeof v === "string" && (TYPES_CONTENU as readonly string[]).includes(v);
export const estMotif = (v: unknown): v is Motif => typeof v === "string" && (MOTIFS as readonly string[]).includes(v);

/**
 * Le contenu VRAIMENT visé par un signalement. Avant la migration 059, une séance, une photo
 * ou un avis est rangé sous le profil de son auteur, le contenu nommé en tête des précisions
 * (« [seance <id>] … ») : « Retirer » doit viser CE contenu, pas la photo de profil.
 */
export function contenuVise(type: TypeContenu, contenuId: string, precisions: string | null | undefined): { type: TypeContenu; id: string } {
  const m = type === "profil" ? /^\[(seance|photo|avis) ([0-9a-f-]{36})\]/.exec(precisions ?? "") : null;
  return m ? { type: m[1] as TypeContenu, id: m[2] } : { type, id: contenuId };
}
