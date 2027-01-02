import { profilPeut, type ProfilAcces } from "@/lib/billing/access";
import { aAccordIA, aConsenti } from "@/lib/auth/consentement";
import { textesIAEnPause } from "@/lib/ai/pauseIA";
import { isRun } from "@/lib/intervals/sport";

/**
 * L'ANALYSE LANCÉE D'OFFICE (Premium et essai, 21/12/2026).
 *
 * Premium paie « l'analyse de chaque séance » : elle part désormais sans bouton, dès que la
 * séance arrive (`lib/ai/analyseServeur` sans l'appli, AutoSync avec elle), ou à l'ouverture d'une
 * séance pas encore analysée.
 * Starter garde le bouton (analyse essentielle, à la demande).
 *
 * Toujours par `analyserSeance` : l'accord IA, le plafond du jour et la mémoire (une séance n'est
 * payée qu'une fois) y restent vérifiés, que l'appel vienne du coureur ou du serveur.
 * Ce module ne décide que de DEMANDER. Sans l'un des deux accords, rien ne part.
 */
export function analyseAutoPermise(profil: ProfilAcces | null | undefined, appMetadata: Record<string, unknown> | null | undefined): boolean {
  return !textesIAEnPause() && !!profil && profilPeut(profil, "analyse_complete") && aConsenti(appMetadata) && aAccordIA(appMetadata);
}

/** Au plus deux séances par synchro : un premier import de six semaines ne déclenche pas six semaines d'appels. */
export const ANALYSES_AUTO_MAX = 2;

/** Les séances de course tout juste insérées à faire analyser, les plus récentes d'abord. */
export function aAnalyserDOffice(inserees: readonly { id: unknown; sport?: string | null; date?: string | null }[]): string[] {
  return [...inserees].filter((s) => s.id && isRun(s.sport ?? null))
    .sort((a, b) => String(b.date ?? "").localeCompare(String(a.date ?? "")))
    .slice(0, ANALYSES_AUTO_MAX).map((s) => String(s.id));
}
