/**
 * Les listes du signalement d'une réponse de l'IA, partagées par le bouton (navigateur), la route et
 * les tests. ⚠️ Alignées sur les `check` de la migration 052 : une valeur ajoutée ici sans la
 * migration serait refusée par la base (tests/signalement-ia.test.ts compare les deux).
 */
export const FONCTIONS_IA = ["analyse_seance", "bilan", "avis_coach", "cours", "assistant", "seance_du_jour"] as const;
export type FonctionIa = (typeof FONCTIONS_IA)[number];
export const MOTIFS_IA = ["dangereux", "faux", "offensant", "autre"] as const;
export type MotifIa = (typeof MOTIFS_IA)[number];
/** Le texte de l'IA gardé avec le signalement : au plus 4 000 caractères (contrainte de 052). */
export const EXTRAIT_IA_MAX = 4000;

export const estFonctionIa = (v: unknown): v is FonctionIa => typeof v === "string" && (FONCTIONS_IA as readonly string[]).includes(v);
export const estMotifIa = (v: unknown): v is MotifIa => typeof v === "string" && (MOTIFS_IA as readonly string[]).includes(v);
