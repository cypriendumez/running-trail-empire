/**
 * LA MENTION DE SOURCE D'UNE FICHE DE COURSE (29/11/2026, verdict @Trésorier).
 *
 * Licence Ouverte et CGU DATAtourisme (art. 65) : citer le CRÉATEUR de chaque fiche (l'office
 * de tourisme) et la DATE de sa dernière mise à jour — pas seulement « DATAtourisme ». Les deux
 * champs viennent de la migration 046 ; ils valent aussi pour une course dont seule la DATE a
 * été reprise de DATAtourisme. Module pur, sans dépendance : il sert aussi côté navigateur.
 */
export type MentionSource = { createur: string | null; maj: string | null };

/** « 2026-09-01 » → « 01/09/2026 » (une date du calendrier, sans fuseau) ; `null` sinon. */
export const dateCourte = (iso: unknown) => {
  const m = String(iso ?? "").match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : null;
};

/** La mention à afficher, ou `null` si la fiche ne doit rien à DATAtourisme. */
export function mentionDATAtourisme(c: { organization?: string | null; source_createur?: string | null; source_date_maj?: string | null } | null | undefined): MentionSource | null {
  if (!c) return null;
  const createur = String(c.source_createur ?? "").trim() || null;
  if (!createur && c.organization !== "DATAtourisme") return null;
  return { createur, maj: dateCourte(c.source_date_maj) };
}
