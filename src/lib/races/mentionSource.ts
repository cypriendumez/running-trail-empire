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

/**
 * LES SOURCES QUI REMPLISSENT ELLES-MÊMES `source_createur` (19/12/2026). Leur importeur y écrit
 * LEUR nom (« NextRun », « Chronométrage.com »…), ou le nom de l'organisateur qui a proposé sa course.
 * Ce champ ne venait jusque-là que de DATAtourisme : la fiche d'une course NextRun disait donc
 * « Données : NextRun, via DATAtourisme », ce qui est faux (aucune de ces courses ne passe par
 * DATAtourisme) et nous fait mentir à nos partenaires. Tant que `source_createur` vaut le nom de la
 * source elle-même, la mention DATAtourisme n'est pas due. Si une reprise de date DATAtourisme
 * (`scripts/datatourisme-dates.ts`) y a écrit un office de tourisme, la mention revient.
 */
const CREATEUR_PROPRE: readonly [prefixe: string, nom: string | null][] = [
  ["nextrun:", "NextRun"], ["chronometrage:", "Chronométrage.com"], ["tickrace:", "TickRace"],
  ["topchrono:", "Top Chrono"], ["sasdepart:", "Sas Depart"], ["helloasso:", "HelloAsso"],
  ["ikinoa:", "Ikinoa"],
  // Course proposée par son organisateur : le créateur est l'organisateur (`organization`).
  ["org:", null],
];

const norme = (x: unknown) => String(x ?? "").trim().toLowerCase();

/** Vrai si `source_createur` est le nom que la source de la course y a écrit elle-même. */
export function createurPropreALaSource(c: { source_id?: string | null; organization?: string | null; source_createur?: string | null }): boolean {
  const id = String(c.source_id ?? "");
  const createur = norme(c.source_createur);
  if (!createur) return false;
  return CREATEUR_PROPRE.some(([prefixe, nom]) => id.startsWith(prefixe) && createur === norme(nom ?? c.organization));
}

/** La mention à afficher, ou `null` si la fiche ne doit rien à DATAtourisme. */
export function mentionDATAtourisme(c: { organization?: string | null; source_createur?: string | null; source_date_maj?: string | null; source_id?: string | null } | null | undefined): MentionSource | null {
  if (!c) return null;
  if (createurPropreALaSource(c)) return null;
  const createur = String(c.source_createur ?? "").trim() || null;
  if (!createur && c.organization !== "DATAtourisme") return null;
  return { createur, maj: dateCourte(c.source_date_maj) };
}
