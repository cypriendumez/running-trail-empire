/**
 * CLIC SORTANT D'UNE FICHE COURSE : compter, puis rediriger vers l'adresse OFFICIELLE lue en base.
 *
 * ⚠️ PAS DE REDIRECTION OUVERTE. La requête ne porte que l'identifiant de la course (UUID) et le
 * TYPE de lien (`inscription` ou `source`). L'adresse de destination est recalculée ici depuis la
 * ligne de `races`, par les mêmes fonctions que la fiche (`lienInscription`, lien de la source).
 * Un paramètre `url=` éventuel est ignoré : il n'est jamais lu.
 *
 * ⚠️ UN COMPTAGE MANQUÉ N'EMPÊCHE JAMAIS LA REDIRECTION : le coureur va s'inscrire, c'est ce qui
 * compte. L'échec est journalisé par `compterSource` (error_logs).
 *
 * Logique séparée de la route pour être testée sans base ni réseau (dépendances injectées).
 */
import { lienInscription } from "@/lib/races/liensCourse";
import { estRobot } from "@/lib/visites/empreinte";
import { estLienSortant, sourceSuivie, sourceDeLaCourse, UUID, type LienSortant, type SourceSuivie } from "@/lib/races/sourcesSuivies";

export type LigneCourseSortie = {
  id: string;
  name?: string | null;
  city?: string | null;
  registration_url?: string | null;
  inscription_url?: string | null;
  site_officiel?: string | null;
  source_id?: string | null;
};

/** Les colonnes lues pour décider de la source et de la destination (vue ET clic). */
export const CHAMPS_SORTIE = "id,name,city,registration_url";
/** Migration 032 : lues seulement si elles existent (même repli que la fiche). */
export const CHAMPS_SORTIE_032 = ",inscription_url,site_officiel,source_id";

/** La source à qui compter cette course : la même règle que la fiche (`sourceDeLaCourse`). */
export const sourceDeLaLigne = (c: LigneCourseSortie): SourceSuivie | null =>
  sourceDeLaCourse(c.source_id, lienInscription(c, c)?.url);

export type DependancesSortie = {
  /** La course, `null` si elle n'existe pas ; lève si la base ne répond pas. */
  lireCourse: (id: string) => Promise<LigneCourseSortie | null>;
  /** Incrémente le compteur ; ne lève pas (voir `compterSource`). */
  compter: (source: string, raceId: string) => Promise<unknown>;
  /** L'éditeur connecté ne se compte pas lui-même. Absent : personne n'est exclu. */
  estEditeur?: () => Promise<boolean>;
};

export type ReponseSortie =
  | { statut: 302; destination: string; compte: boolean }
  | { statut: 400 | 404 | 503; message: string };

/** La destination d'un lien, recalculée depuis la ligne en base ; `null` si la course n'en a pas. */
export function destinationSortie(c: LigneCourseSortie, lien: LienSortant): string | null {
  const brut = lien === "source"
    ? (() => { const s = sourceSuivie(c.source_id); return s && c.source_id ? s.lienSource(c.source_id) : null; })()
    : lienInscription(c, c)?.url ?? null;
  // Dernier verrou : une adresse web absolue en http(s), rien d'autre (ni `javascript:`, ni chemin relatif).
  if (!brut) return null;
  try {
    const u = new URL(brut);
    return u.protocol === "https:" || u.protocol === "http:" ? u.toString() : null;
  } catch { return null; }
}

export async function traiterSortie(
  params: URLSearchParams,
  entetes: { get(nom: string): string | null },
  deps: DependancesSortie,
): Promise<ReponseSortie> {
  const race = params.get("race") ?? "";
  const lienDemande = params.get("lien") ?? "inscription";
  if (!UUID.test(race) || !estLienSortant(lienDemande)) return { statut: 400, message: "Lien invalide." };

  let course: LigneCourseSortie | null;
  try { course = await deps.lireCourse(race.toLowerCase()); } catch { return { statut: 503, message: "Course momentanément illisible." }; }
  if (!course) return { statut: 404, message: "Course inconnue." };

  const destination = destinationSortie(course, lienDemande);
  if (!destination) return { statut: 404, message: "Aucun lien pour cette course." };

  const source = sourceDeLaLigne(course);
  let compte = false;
  try {
    const hote = entetes.get("host") ?? "";
    const local = /^(localhost|127\.0\.0\.1)(:|$)/.test(hote);
    if (source && !estRobot(entetes.get("user-agent")) && !local && !(deps.estEditeur && await deps.estEditeur())) {
      await deps.compter(source.cle, course.id);
      compte = true;
    }
  } catch { /* le comptage ne bloque jamais la redirection */ }
  return { statut: 302, destination, compte };
}
