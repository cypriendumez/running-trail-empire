// ─────────────────────────────────────────────────────────────────────────────
//  LA SORTIE LONGUE À VÉLO COMPTE DANS L'HABITUDE (23/12/2026).
//
//  ⚠️ LE DÉFAUT (trouvé par @HeadCoach). « Sorties longues : En vélo » remplace une course par du vélo : le plan
//  retire ses kilomètres du volume à courir, mais l'habitude, elle, ne lisait que la course. La semaine suivante
//  partait donc de plus bas, et ainsi de suite : 60 km par semaine tombaient à 22 en seize semaines, plan suivi à la
//  lettre.
//
//  LA RÈGLE. Quand ce réglage est choisi, et seulement alors, la plus longue sortie à vélo de chaque semaine tient
//  la place de la sortie longue pour DIMENSIONNER la semaine suivante. Elle n'est jamais affichée comme courue.
//
//  ⚠️ TROIS BORNES, sans lesquelles le vélo fabriquerait des kilomètres :
//   · une seule sortie par semaine (un cycliste qui roule tous les jours ne devient pas un coureur à 100 km) ;
//   · au plus la moitié de ce qu'il a COURU autour d'elle, soit un tiers de la semaine : sans course, rien ;
//   · la durée se convertit à SON allure de course récente. Sans durée ou sans allure, rien n'est compté.
// ─────────────────────────────────────────────────────────────────────────────
import { asSport, isRun } from "@/lib/intervals/sport";
import { ecartJours } from "@/lib/streak/compute";

export type SortieLue = { date: string; sport?: string | null; distance_km?: number | null; duration_seconds?: number | null };

/** Sous une demi-heure, ce n'est pas une sortie longue : un trajet, un échauffement. */
export const VELO_MIN_SEC = 30 * 60;
/** Part de la course de la semaine que la sortie à vélo peut représenter, au plus. */
export const PART_VELO_MAX = 0.5;
/** Jours entre deux sorties à vélo comptées : la longue du samedi, puis celle du dimanche d'après ou d'avant. */
const ECART_MIN_JOURS = 6;

const jour = (w: { date: string }) => String(w.date).slice(0, 10);

/**
 * Les sorties longues à vélo, traduites en kilomètres de course équivalents. `echauffementMin` : l'échauffement et le
 * retour au calme que le plan ajoute à la durée de la sortie longue ; les compter gonflerait la semaine suivante.
 */
export function longuesAVelo(historique: readonly SortieLue[], echauffementMin: number): { date: string; distance_km: number }[] {
  const courues = historique.filter((w) => isRun(w.sport) && (w.distance_km ?? 0) > 0);
  const velos = historique.filter((w) => asSport(w.sport) === "bike" && (w.duration_seconds ?? 0) >= VELO_MIN_SEC)
    .sort((a, b) => (b.duration_seconds ?? 0) - (a.duration_seconds ?? 0) || jour(b).localeCompare(jour(a)));
  const gardees: SortieLue[] = [];
  for (const v of velos) if (gardees.every((g) => Math.abs(ecartJours(jour(g), jour(v))) >= ECART_MIN_JOURS)) gardees.push(v);
  return gardees.flatMap((v) => {
    /** Kilomètres et secondes courus de `avant` jours plus tôt à `apres` jours plus tard. */
    const autour = (avant: number, apres: number) => courues.filter((w) => { const e = ecartJours(jour(w), jour(v)); return e <= avant && e >= -apres; });
    const km = (l: SortieLue[]) => l.reduce((t, w) => t + (w.distance_km ?? 0), 0);
    // Les sept jours qui finissent sur elle, ou centrés sur elle : la sortie d'hier n'a encore rien après elle.
    const semaineKm = Math.max(km(autour(6, 0)), km(autour(3, 3)));
    const recentes = autour(28, 3).filter((w) => (w.duration_seconds ?? 0) > 0);
    const recentesKm = km(recentes);
    if (!(semaineKm > 0) || !(recentesKm > 0)) return [];
    const secParKm = recentes.reduce((t, w) => t + (w.duration_seconds ?? 0), 0) / recentesKm;
    if (!(secParKm >= 150 && secParKm <= 900)) return [];
    const corpsSec = Math.max(0, (v.duration_seconds ?? 0) - echauffementMin * 60);
    const equivalent = Math.min(corpsSec / secParKm, semaineKm * PART_VELO_MAX);
    return equivalent > 0 ? [{ date: jour(v), distance_km: Math.round(equivalent * 10) / 10 }] : [];
  });
}
