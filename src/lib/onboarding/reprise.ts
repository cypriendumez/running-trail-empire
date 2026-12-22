/**
 * LE QUESTIONNAIRE SE REPREND LÀ OÙ ON L'A LAISSÉ (22/12/2026).
 *
 * Les réponses ne vivaient qu'en mémoire jusqu'à « Terminer » : un téléphone qui recharge
 * l'onglet, un appel, un retour en arrière, et tout était à refaire. Chaque « Continuer »
 * enregistre désormais les réponses de SON étape sur le profil ; à la réouverture, on les relit.
 *
 * ⚠️ RIEN NE VA DANS LE NAVIGATEUR : ce sont des données de santé (RGPD, art. 9). Elles vont sur
 * le profil du coureur, qui a déjà donné son accord (le layout l'exige), et nulle part ailleurs.
 * ⚠️ `onboarding_completed` n'est jamais écrit ici : seul « Terminer » ouvre l'application.
 * ⚠️ Le questionnaire d'aptitude n'est PAS repris : il est écrit une fois, à la fin, et se
 * redemande. Une réponse perdue ne doit jamais passer pour « aucune situation ».
 *
 * Sans écran ni réseau, pour être passé au crible (tests/inscription-reprise.test.ts).
 */
import { ageEntier, estMajeur } from "@/lib/legal/age";

export type EtapeReponses = "profile" | "training" | "health";

export type Reponses = {
  age: string; height_cm: string; weight_kg: string;
  gender: "" | "male" | "female" | "other";
  is_female_cycle_sync: boolean;
  running_years: number | null;
  peut_courir_30min: "" | "oui" | "non";
  main_terrains: string[];
  elevation_pref: "" | "evite" | "modere" | "aime" | "specialiste";
  health_conditions: string[]; injury_zones: string[]; health_notes: string;
  days_per_week: number | null; available_days: number[];
};

/** Lues une par une : jamais `*`, qui ramènerait la clé de la montre dans le navigateur.
 *  `peut_courir_30min`, ajoutée à la main, se lit et s'écrit à part (page de l'inscription). */
export const COLONNES_REPRISE = "onboarding_completed,age,height_cm,weight_kg,gender,is_female_cycle_sync,running_years,main_terrains,elevation_pref,health_conditions,injury_zones,health_notes,health_declared,days_per_week,available_days";

/** Ce que « Continuer » enregistre, étape par étape. */
export function brouillon(etape: EtapeReponses, r: Reponses): Record<string, unknown> {
  if (etape === "profile") return {
    age: ageEntier(r.age), height_cm: parseInt(r.height_cm), weight_kg: parseFloat(r.weight_kg),
    gender: r.gender || null, is_female_cycle_sync: r.is_female_cycle_sync,
  };
  if (etape === "training") return {
    running_years: r.running_years, days_per_week: r.days_per_week, available_days: r.available_days,
    main_terrains: r.main_terrains, main_terrain: r.main_terrains[0] ?? null, elevation_pref: r.elevation_pref || null,
    // Plus d'un an de pratique : la question n'est pas posée, une ancienne réponse s'efface.
    peut_courir_30min: r.running_years === 0 && r.peut_courir_30min ? r.peut_courir_30min === "oui" : null,
  };
  return {
    health_conditions: r.health_conditions, injury_zones: r.injury_zones,
    health_notes: r.health_notes.trim() || null, health_declared: true,
  };
}

const texte = (v: unknown) => (typeof v === "number" || (typeof v === "string" && v.trim()) ? String(v) : "");
const nombre = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);
const liste = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);
const parmi = <T extends string>(v: unknown, permis: readonly T[]): T | "" => (permis.includes(v as T) ? (v as T) : "");

/**
 * Les réponses déjà données, ou `null` s'il n'y a rien à reprendre (première visite, ou
 * questionnaire déjà terminé). Une réponse absente reste VIDE : rien n'est inventé.
 */
export function reprendre(ligne: Record<string, unknown> | null | undefined): { reponses: Reponses; rienASignaler: boolean; etape: EtapeReponses } | null {
  if (!ligne || ligne.onboarding_completed === true) return null;
  if (ligne.age == null && ligne.gender == null) return null;
  const jours = Array.isArray(ligne.available_days) ? ligne.available_days.filter((j): j is number => Number.isInteger(j) && j >= 0 && j <= 6) : [];
  const reponses: Reponses = {
    age: texte(ligne.age), height_cm: texte(ligne.height_cm), weight_kg: texte(ligne.weight_kg),
    gender: parmi(ligne.gender, ["male", "female", "other"] as const),
    is_female_cycle_sync: ligne.is_female_cycle_sync === true,
    running_years: nombre(ligne.running_years),
    peut_courir_30min: ligne.peut_courir_30min === true ? "oui" : ligne.peut_courir_30min === false ? "non" : "",
    main_terrains: liste(ligne.main_terrains),
    elevation_pref: parmi(ligne.elevation_pref, ["evite", "modere", "aime", "specialiste"] as const),
    health_conditions: liste(ligne.health_conditions), injury_zones: liste(ligne.injury_zones),
    health_notes: texte(ligne.health_notes),
    days_per_week: nombre(ligne.days_per_week),
    // Le défaut de la base est une liste vide : la question n'a pas encore été vue, tous les jours restent cochés.
    available_days: jours.length ? jours : [0, 1, 2, 3, 4, 5, 6],
  };
  // « Rien à signaler » n'est repris que s'il a été DIT : `health_declared` sans aucune entrée.
  const rienASignaler = ligne.health_declared === true && !reponses.health_conditions.length && !reponses.injury_zones.length;
  // La première étape à laquelle il manque une réponse. Au plus loin, la Santé : le questionnaire
  // d'aptitude s'y redemande toujours.
  const r = reponses;
  const etape: EtapeReponses = !estMajeur(r.age) || !r.height_cm || !r.weight_kg || !r.gender ? "profile"
    : r.running_years == null || (r.running_years === 0 && !r.peut_courir_30min) || r.days_per_week == null
      || !r.main_terrains.length || !r.elevation_pref ? "training" : "health";
  return { reponses, rienASignaler, etape };
}
