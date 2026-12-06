/**
 * QUI PEUT ÉCRIRE À QUI.
 *
 * ⚠️ SUIVRE QUELQU'UN N'EST PAS ÊTRE SON AMI. Dans ce produit, `follows` est un lien à
 * SENS UNIQUE, posé directement en « accepted » : personne n'accepte rien, on suit qui
 * on veut. Autoriser à écrire à quiconque on suit reviendrait donc à ouvrir une boîte
 * de réception à n'importe qui — il suffirait de suivre un athlète pour lui écrire.
 *
 * La règle retenue est le SUIVI RÉCIPROQUE : je te suis ET tu me suis. Chacun des deux
 * a posé son lien, donc chacun a consenti. C'est la seule lecture du graphe existant qui
 * porte un consentement mutuel sans inventer de table d'invitations.
 *
 * ⚠️ ET ELLE SE VÉRIFIE AU MOMENT DE L'ENVOI, PAS À L'AFFICHAGE. Masquer un destinataire
 * dans une liste n'empêche personne d'appeler la route à la main.
 */

/**
 * ⚠️ `status` (29/11/2026) : depuis le compte privé, une ligne peut être une DEMANDE
 * (`pending`). Une demande n'est pas un consentement : elle ne fait pas un ami et
 * n'ouvre pas la messagerie (trouvé en relecture : A demandait à suivre B, privé, que
 * B suivait déjà, et pouvait aussitôt lui écrire). Lu absent = ancien appelant qui
 * filtrait déjà `accepted` en base.
 */
export type Lien = { follower_id: string; following_id: string; status?: string | null };

/** Les athlètes que `moi` suit ET qui suivent `moi`. */
export function amisMutuels(moi: string, liens: Lien[]): string[] {
  if (!moi) return [];
  const jeSuis = new Set<string>();
  const meSuivent = new Set<string>();
  for (const l of liens) {
    if (!l?.follower_id || !l?.following_id) continue;
    // ⚠️ UN LIEN VERS SOI-MÊME NE FAIT PAS UN AMI. La base porte une contrainte, mais
    // une ligne héritée ou une lecture élargie ne doit pas rendre quelqu'un « ami de
    // lui-même » et lui ouvrir une conversation avec son propre reflet.
    if (l.follower_id === l.following_id) continue;
    if (l.status !== undefined && l.status !== "accepted") continue;
    if (l.follower_id === moi) jeSuis.add(l.following_id);
    if (l.following_id === moi) meSuivent.add(l.follower_id);
  }
  return [...jeSuis].filter((id) => meSuivent.has(id)).sort();
}

/** `moi` a-t-il le droit d'écrire à `cible` ? */
export function peutEcrire(moi: string, cible: string, liens: Lien[]): boolean {
  if (!moi || !cible || moi === cible) return false;
  return amisMutuels(moi, liens).includes(cible);
}

/** Une personne de MON réseau : elle me suit, ou je la suis (ou j'ai demandé à la suivre). */
export type Proche = { id: string; ilMeSuit: boolean; jeSuis: "accepted" | "pending" | null; ami: boolean };

/**
 * MES ABONNÉS ET MES ABONNEMENTS, pour la recherche de la messagerie (Cyprien, 06/12/2026 :
 * « taper dans la barre de recherche l'un de mes abonnés comme sur Strava ou Instagram,
 * puis lui écrire »).
 *
 * ⚠️ CETTE LISTE NE DONNE AUCUN DROIT D'ÉCRIRE. Elle sert à TROUVER quelqu'un ; écrire
 * reste réservé aux amis (`peutEcrire`, suivi réciproque). Un abonné que je ne suis pas
 * encore se voit proposer « Suivre en retour » : le lien réciproque se pose alors, et la
 * conversation s'ouvre — chacun des deux a consenti, comme avant.
 * Une DEMANDE qu'il m'a faite (compte privé, `pending`) n'est pas un abonnement.
 */
export function procheDe(moi: string, liens: Lien[]): Proche[] {
  if (!moi) return [];
  const amis = new Set(amisMutuels(moi, liens));
  const parId = new Map<string, Proche>();
  const fiche = (id: string) => parId.get(id) ?? (parId.set(id, { id, ilMeSuit: false, jeSuis: null, ami: amis.has(id) }), parId.get(id)!);
  for (const l of liens) {
    if (!l?.follower_id || !l?.following_id || l.follower_id === l.following_id) continue;
    // Même lecture que `amisMutuels` : un statut absent = ancien appelant filtré en base.
    const accepte = l.status === undefined || l.status === "accepted";
    if (l.follower_id === moi) {
      if (accepte) fiche(l.following_id).jeSuis = "accepted";
      else if (l.status === "pending") fiche(l.following_id).jeSuis = "pending";
    } else if (l.following_id === moi && accepte) {
      fiche(l.follower_id).ilMeSuit = true;
    }
  }
  return [...parId.values()].sort((a, b) => a.id.localeCompare(b.id));
}
