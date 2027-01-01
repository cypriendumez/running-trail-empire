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
import { longueDeclaree, KM_DECLARE_MAX, kmDeclares } from "@/lib/coach/volumeDeclare";
import { ageEntier, estMajeur } from "@/lib/legal/age";

export type EtapeReponses = "profile" | "training" | "health";

export type Reponses = {
  age: string; height_cm: string; weight_kg: string;
  gender: "" | "male" | "female" | "other";
  running_years: number | null;
  peut_courir_30min: "" | "oui" | "non";
  main_terrains: string[];
  elevation_pref: "" | "evite" | "modere" | "aime" | "specialiste";
  health_conditions: string[]; injury_zones: string[]; health_notes: string;
  days_per_week: number | null; available_days: number[];
  /** Kilomètres courus par semaine en ce moment ; `km_inconnu` : « Je ne sais pas ». */
  km_semaine: string; km_inconnu: boolean;
  /** Sa plus longue sortie du dernier mois, en km ; `longue_inconnue` : « Je ne sais pas ». */
  longue_sortie: string; longue_inconnue: boolean;
};

/** Lues une par une : jamais `*`, qui ramènerait la clé de la montre dans le navigateur.
 *  `peut_courir_30min`, ajoutée à la main, se lit et s'écrit à part (page de l'inscription). */
export const COLONNES_REPRISE = "onboarding_completed,age,height_cm,weight_kg,gender,running_years,main_terrains,elevation_pref,health_conditions,injury_zones,health_notes,health_declared,days_per_week,available_days";

/**
 * BORNES DE SAISIE de la taille et du poids (23/12/2026) : ce que la base accepte, à moins d'un kilo près pour le poids
 * (`001_initial_schema` : 100 < cm < 250, 30 < kg < 300), pour ne refuser personne qu'elle prendrait
 * (un adulte de 1,10 m existe) tout en arrêtant une faute de frappe (« 17 » pour 175 cm, un zéro de trop).
 * Hors de ces limites la base refuse TOUTE l'écriture : sans ce contrôle, « Continuer » passait, le
 * brouillon échouait sans rien dire, et la personne ne lisait « Erreur lors de la sauvegarde » qu'à
 * « Terminer », trois écrans plus loin.
 */
export const BORNES_MESURE = { taille: { min: 101, max: 249 }, poids: { min: 31, max: 299 } } as const;

/** La question des kilomètres n'est pas posée à qui ne court pas encore 30 minutes : son programme ne dépend pas d'un volume. */
export const kmDemandes = (r: Pick<Reponses, "running_years" | "peut_courir_30min">): boolean => !(r.running_years === 0 && r.peut_courir_30min === "non");
/** Le nombre tapé, arrondi, ou `null` s'il ne se lit pas. La saisie n'est jamais filtrée : « 12,5 » devenait 125 et « 10-15 », 101. */
export function kmSaisis(texte: string): number | null {
  const n = nombreSaisi(texte);
  return n == null || n < 0 || n > KM_DECLARE_MAX ? null : kmDeclares(Math.round(n));
}
/** Sa plus longue sortie ne se demande qu'à qui vient de dire qu'il court. */
export const longueDemandee = (r: Reponses): boolean => kmDemandes(r) && !r.km_inconnu && (kmSaisis(r.km_semaine) ?? 0) > 0;
/** Entre 1 et 100 km, arrondie, ou `null` si elle ne se lit pas. */
export const longueSaisie = (texte: string): number | null => longueDeclaree(kmSaisis(texte));
/** Ce qui s'enregistre : un entier de 0 à 200, ou `null`. La date dit jusqu'à quand il vaut ; sans nombre, elle dit « Je ne sais pas » ; absente, la question n'a pas eu de réponse. */
export function kmAEnregistrer(r: Reponses, jour: string): { km_semaine_declare: number | null; km_semaine_declare_le: string | null; longue_declaree_km: number | null } {
  const km = kmDemandes(r) && !r.km_inconnu ? kmSaisis(r.km_semaine) : null;
  return { km_semaine_declare: km, km_semaine_declare_le: km != null || (kmDemandes(r) && r.km_inconnu) ? jour : null, longue_declaree_km: longueDemandee(r) && !r.longue_inconnue ? longueSaisie(r.longue_sortie) : null };
}

/** Un nombre saisi, virgule ou point, ou `null` si ce n'en est pas un. */
export function nombreSaisi(valeur: string): number | null {
  const v = String(valeur ?? "").trim().replace(",", ".");
  // « 72, » : la virgule est tapée, le chiffre pas encore. C'est 72, pas une faute.
  if (!/^\d+(\.\d*)?$/.test(v)) return null;
  return Number(v);
}

export function mesureValide(valeur: string, bornes: { min: number; max: number }): boolean {
  const n = nombreSaisi(valeur);
  return n != null && n >= bornes.min && n <= bornes.max;
}

/** Le plus petit nombre de séances par semaine que propose l'inscription. */
export const SEANCES_MIN = 2;

/**
 * ASSEZ DE JOURS POUR LES SÉANCES CHOISIES (24/12/2026). « 5 séances par semaine » avec deux jours cochés
 * passait « Continuer » : le plan ne place rien hors des jours cochés, donc deux séances au lieu de cinq
 * (au mieux une note dans le « pourquoi » d'un jour). Aucun jour coché était pire : le coach lit une liste
 * vide comme « tous les jours ».
 *
 * Au plus petit choix ({@link SEANCES_MIN}), un seul jour suffit : on ne peut pas « choisir moins de
 * séances », et la personne qui n'a qu'un jour ne doit pas en cocher un second où elle ne peut pas courir.
 */
export function defautJours(seances: number | null, jours: readonly number[]): "aucun" | "trop-peu" | null {
  const n = new Set(jours).size;
  if (n === 0) return "aucun";
  if (seances == null || seances <= SEANCES_MIN) return null;
  return n < seances ? "trop-peu" : null;
}
export const joursSuffisants = (seances: number | null, jours: readonly number[]): boolean => defautJours(seances, jours) == null;

/**
 * LES REFUS À MONTRER : ce qui a été refusé au dernier « Continuer » ET qui est encore faux, avec son
 * libellé d'AUJOURD'HUI. Comparer les libellés effaçait la phrase des jours dès qu'on changeait le nombre
 * de séances (elle le cite) alors qu'il manquait toujours des jours (trois relectures, 24/12/2026).
 * Rien de nouveau n'apparaît avant le « Continuer » suivant : seuls les identifiants refusés comptent.
 */
export function refusEncoreVrais<M extends { id: string }>(refuses: readonly { id: string }[], manquants: readonly M[]): M[] {
  return manquants.filter((m) => refuses.some((r) => r.id === m.id));
}

/** La taille en centimètres entiers, ou `null` : facultative, une case vide n'invente rien. */
export const tailleSaisie = (v: string): number | null => {
  const n = nombreSaisi(v);
  return n == null ? null : Math.round(n);
};

/**
 * Taille, poids et genre à « Terminer ». Facultatifs, ils peuvent être VIDES parce que la relecture a
 * échoué, pas parce que le coureur les a retirés : sans reprise réussie, une case vide n'efface rien.
 */
export function mesuresAEnregistrer(r: Pick<Reponses, "height_cm" | "weight_kg" | "gender">, repris: boolean): { height_cm?: number | null; weight_kg?: number | null; gender?: Exclude<Reponses["gender"], ""> | null } {
  const tout = { height_cm: tailleSaisie(r.height_cm), weight_kg: nombreSaisi(r.weight_kg), gender: r.gender || null };
  return repris ? tout : Object.fromEntries(Object.entries(tout).filter(([, v]) => v != null));
}

/** Ce que « Continuer » enregistre, étape par étape. */
export function brouillon(etape: EtapeReponses, r: Reponses): Record<string, unknown> {
  if (etape === "profile") return {
    age: ageEntier(r.age), height_cm: tailleSaisie(r.height_cm), weight_kg: nombreSaisi(r.weight_kg),
    gender: r.gender || null,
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
 * Les kilômètres absents ramènent à l'Entraînement (brouillon d'avant la question, coupure) ; `kmIllisibles` : la lecture a échoué, on n'en sait rien.
 */
export function reprendre(ligne: Record<string, unknown> | null | undefined, kmIllisibles = false): { reponses: Reponses; rienASignaler: boolean; etape: EtapeReponses } | null {
  if (!ligne || ligne.onboarding_completed === true) return null;
  if (ligne.age == null && ligne.gender == null) return null;
  const jours = Array.isArray(ligne.available_days) ? ligne.available_days.filter((j): j is number => Number.isInteger(j) && j >= 0 && j <= 6) : [];
  const reponses: Reponses = {
    age: texte(ligne.age), height_cm: texte(ligne.height_cm), weight_kg: texte(ligne.weight_kg),
    gender: parmi(ligne.gender, ["male", "female", "other"] as const),
    running_years: nombre(ligne.running_years),
    peut_courir_30min: ligne.peut_courir_30min === true ? "oui" : ligne.peut_courir_30min === false ? "non" : "",
    main_terrains: liste(ligne.main_terrains),
    elevation_pref: parmi(ligne.elevation_pref, ["evite", "modere", "aime", "specialiste"] as const),
    health_conditions: liste(ligne.health_conditions), injury_zones: liste(ligne.injury_zones),
    health_notes: texte(ligne.health_notes),
    days_per_week: nombre(ligne.days_per_week),
    // Le défaut de la base est une liste vide : la question n'a pas encore été vue, tous les jours restent cochés.
    available_days: jours.length ? jours : [0, 1, 2, 3, 4, 5, 6],
    km_semaine: texte(ligne.km_semaine_declare), km_inconnu: ligne.km_semaine_declare == null && !!ligne.km_semaine_declare_le,
    // Les deux réponses partent ensemble : des kilomètres sans plus longue sortie, c'est « Je ne sais pas ».
    longue_sortie: texte(ligne.longue_declaree_km), longue_inconnue: ligne.longue_declaree_km == null && Number(ligne.km_semaine_declare) > 0,
  };
  // « Rien à signaler » n'est repris que s'il a été DIT : `health_declared` sans aucune entrée.
  const rienASignaler = ligne.health_declared === true && !reponses.health_conditions.length && !reponses.injury_zones.length;
  // La première étape à laquelle il manque une réponse. Au plus loin, la Santé : le questionnaire
  // d'aptitude s'y redemande toujours.
  const r = reponses;
  const etape: EtapeReponses = !estMajeur(r.age) ? "profile"
    : r.running_years == null || (r.running_years === 0 && !r.peut_courir_30min) || r.days_per_week == null
      || (!kmIllisibles && kmDemandes(r) && !r.km_semaine && !r.km_inconnu) || !joursSuffisants(r.days_per_week, r.available_days) || !r.main_terrains.length || !r.elevation_pref ? "training" : "health";
  return { reponses, rienASignaler, etape };
}
