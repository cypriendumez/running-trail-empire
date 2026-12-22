// ─────────────────────────────────────────────────────────────────────────────
//  LA SORTIE LONGUE À VÉLO TIENT LA PLACE DE CELLE QU'ELLE REMPLACE (23/12/2026).
//
//  ⚠️ LE DÉFAUT (trouvé par @HeadCoach). « Sorties longues : En vélo » remplace une course par du vélo : le plan
//  retire ses kilomètres du volume à courir, mais l'habitude, elle, ne lisait que la course. La semaine suivante
//  partait donc de plus bas, et ainsi de suite : 60 km par semaine tombaient à 22 en seize semaines, plan suivi à la
//  lettre.
//
//  LA RÈGLE. Le plan note sur sa sortie à vélo les kilomètres qu'elle remplace (`veloLong`). S'il a roulé ce jour-là,
//  ces kilomètres-là, et pas un de plus, comptent pour DIMENSIONNER les semaines suivantes : elles valent celles de
//  son jumeau qui court sa sortie longue, reprise, douleur et récupération comprises. Rien n'est affiché comme couru.
//
//  ⚠️ JAMAIS LE VÉLO FAIT DE LUI-MÊME. Une première version comptait la plus longue sortie à vélo de chaque semaine :
//  60 km courus plus deux heures de vélo donnaient 65 km de COURSE au lieu de 48, un blessé qui compense à vélo voyait
//  son volume remonter, et la première semaine d'une reprise passait de 30 à 41 km (relecture du 23/12/2026).
// ─────────────────────────────────────────────────────────────────────────────
import { asSport, isRun } from "@/lib/intervals/sport";
import { ecartJours } from "@/lib/streak/compute";

/** Ce que le plan note sur sa sortie longue à vélo : les kilomètres remplacés, et la durée du corps, en minutes. */
export type VeloLong = { km: number; min: number };
export type LonguePrescrite = { date: string } & VeloLong;
export type SortieLue = { date: string; sport?: string | null; distance_km?: number | null; duration_seconds?: number | null };

/** Deux sorties longues à moins de cinq jours : la même, déplacée par une replanification. */
const ECART_MIN_JOURS = 5;
const jour = (w: { date: string }) => String(w.date).slice(0, 10);

/** Relit une séance enregistrée ; une note absente ou abîmée ne vaut rien. */
export function lireLonguePrescrite(data: unknown): LonguePrescrite | null {
  const d = (data ?? {}) as { date?: unknown; veloLong?: { km?: unknown; min?: unknown } | null };
  const date = String(d.date ?? "").slice(0, 10), km = Number(d.veloLong?.km), min = Number(d.veloLong?.min);
  return /^\d{4}-\d{2}-\d{2}$/.test(date) && km > 0 && km <= 60 && min > 0 ? { date, km, min } : null;
}

/** Les sorties longues demandées à vélo ET faites, en kilomètres remplacés. */
export function longuesAVelo(prescrites: readonly LonguePrescrite[], historique: readonly SortieLue[]): { date: string; distance_km: number }[] {
  const velos = historique.filter((w) => asSport(w.sport) === "bike" && (w.duration_seconds ?? 0) > 0);
  const gardees: { date: string; distance_km: number }[] = [];
  for (const p of [...prescrites].sort((a, b) => b.date.localeCompare(a.date))) {
    if (gardees.some((g) => Math.abs(ecartJours(g.date, p.date)) < ECART_MIN_JOURS)) continue;
    // La veille ou le lendemain compte : on décale souvent sa sortie d'un jour dans le week-end.
    const roule = Math.max(0, ...velos.filter((w) => Math.abs(ecartJours(jour(w), p.date)) <= 1).map((w) => (w.duration_seconds ?? 0) / 60));
    if (!(roule > 0)) continue;
    // Il a couru sa sortie longue quand même, cette semaine-là : le vélo s'y ajoute, il ne la remplace pas.
    if (historique.some((w) => isRun(w.sport) && Math.abs(ecartJours(jour(w), p.date)) <= 3 && (w.distance_km ?? 0) >= p.km)) continue;
    gardees.push({ date: p.date, distance_km: Math.round(p.km * Math.min(1, roule / p.min) * 10) / 10 });
  }
  return gardees;
}
