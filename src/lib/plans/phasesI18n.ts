import type { Lang } from "@/lib/i18n/translations";

/**
 * NOMS DES PHASES D'UN PLAN, À L'AFFICHAGE SEULEMENT.
 *
 * La phase reste stockée et calculée en FRANÇAIS (`SemainePlan.phase` du catalogue,
 * `phaseDeSemaine` du coach, `auto_coach_state.phase`) : c'est une clé, comparée telle
 * quelle par le coach. On ne traduit qu'au moment de l'écrire à l'écran. Rien ici ne
 * touche le texte envoyé à la montre (`src/lib/watch/intervals.ts`).
 *
 * ⚠️ AVANT (16/12/2026) : le calendrier écrivait `state.phase` brut, « Phase Spécifique »
 * chez un coureur anglais ou allemand. La page Plans avait sa propre table ; c'est
 * désormais la même, pour que les deux écrans disent le même mot.
 */
export type NomPhase = "Reprise" | "Base" | "Développement" | "Spécifique" | "Affûtage";

export const PHASES_I18N: Record<Lang, Record<NomPhase, string>> = {
  fr: { "Reprise": "Reprise", "Base": "Base", "Développement": "Développement", "Spécifique": "Spécifique", "Affûtage": "Affûtage" },
  en: { "Reprise": "Return", "Base": "Base", "Développement": "Build", "Spécifique": "Specific", "Affûtage": "Taper" },
  de: { "Reprise": "Wiedereinstieg", "Base": "Grundlage", "Développement": "Aufbau", "Spécifique": "Spezifisch", "Affûtage": "Tapering" },
  es: { "Reprise": "Retorno", "Base": "Base", "Développement": "Desarrollo", "Spécifique": "Específico", "Affûtage": "Afinamiento" },
  pt: { "Reprise": "Retorno", "Base": "Base", "Développement": "Desenvolvimento", "Spécifique": "Específico", "Affûtage": "Afinamento" },
};

/** Le nom d'une phase dans la langue du coureur. Une phase inconnue est rendue telle quelle. */
export function nomPhase(phase: string, lang: Lang | string): string {
  const table = PHASES_I18N[lang as Lang] ?? PHASES_I18N.fr;
  // `auto_coach_state` a pu écrire « affûtage » en minuscules (cf. autoPlan, renforcement).
  const cle = (Object.keys(table) as NomPhase[]).find((k) => k.toLowerCase() === phase.trim().toLowerCase());
  return cle ? table[cle] : phase;
}
