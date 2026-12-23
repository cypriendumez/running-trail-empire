// ─────────────────────────────────────────────────────────────────────────────
//  LA SORTIE LONGUE À VÉLO TIENT LA PLACE DE CELLE QU'ELLE REMPLACE (23/12/2026).
//
//  ⚠️ LE DÉFAUT (trouvé par @HeadCoach). « Sorties longues : En vélo » remplace une course par du vélo : le plan
//  retire ses kilomètres du volume à courir, mais l'habitude, elle, ne lisait que la course. La semaine suivante
//  partait donc de plus bas, et ainsi de suite : 60 km par semaine tombaient à 22 en seize semaines, plan suivi à la
//  lettre.
//
//  LA RÈGLE. Le plan note sur sa sortie à vélo les kilomètres qu'elle remplace (`veloLong`). S'il a roulé ce jour-là,
//  ces kilomètres-là, et pas un de plus, comptent pour DIMENSIONNER les semaines suivantes : elles se calculent
//  comme si la sortie longue avait été courue, reprise, douleur et récupération comprises. Rien n'est affiché comme couru.
//
//  ⚠️ JAMAIS LE VÉLO FAIT DE LUI-MÊME. Une première version comptait la plus longue sortie à vélo de chaque semaine :
//  60 km courus plus deux heures de vélo donnaient 65 km de COURSE au lieu de 48, un blessé qui compense à vélo voyait
//  son volume remonter, et la première semaine d'une reprise passait de 30 à 41 km (relecture du 23/12/2026).
// ─────────────────────────────────────────────────────────────────────────────
import { asSport, isRun } from "@/lib/intervals/sport";
import { ecartJours } from "@/lib/streak/compute";
import { kmPrevu } from "@/lib/coach/prevuRealise";

/** Ce que le plan note sur sa sortie longue à vélo : les kilomètres remplacés, et la durée du corps, en minutes. */
export type VeloLong = { km: number; min: number };
/** Une séance passée du plan, telle qu'enregistrée. */
export type SeancePrescrite = { date?: unknown; sessionType?: unknown; tags?: unknown; veloLong?: unknown };
export type SortieLue = { date: string; sport?: string | null; distance_km?: number | null; duration_seconds?: number | null };

/** Deux sorties longues à moins de cinq jours : la même, déplacée par une replanification. */
const ECART_MIN_JOURS = 5;
const jour = (w: { date: string }) => String(w.date).slice(0, 10);

/** La note d'une séance enregistrée, ou `null` : absente, abîmée, ou séance devenue autre chose que du vélo (repos du kiné). */
export function lireLonguePrescrite(p: SeancePrescrite | null | undefined): ({ date: string } & VeloLong) | null {
  const v = (p?.veloLong ?? null) as { km?: unknown; min?: unknown } | null;
  const date = String(p?.date ?? "").slice(0, 10), km = Number(v?.km), min = Number(v?.min);
  return /^v[ée]lo/i.test(String(p?.sessionType ?? "")) && /^\d{4}-\d{2}-\d{2}$/.test(date) && km > 0 && min > 0 ? { date, km, min } : null;
}

/**
 * Cette course est-elle une sortie longue faite EN PLUS du vélo ? ⚠️ JAMAIS SUR SA SEULE DISTANCE (relecture du
 * 23/12/2026) : après une semaine allégée, la sortie longue vaut 14 km et un footing du plan 14,5. Il passait pour elle,
 * le vélo fait ne comptait plus, et le volume fondait encore (60 km par semaine, cinq jours libres : 44 → 26).
 * On la compare donc à ce que le plan demandait : ce jour-là, et le plus long footing de la semaine.
 */
function longueCourueEnPlus(w: SortieLue, longueKm: number, plan: readonly SeancePrescrite[]): boolean {
  const km = w.distance_km ?? 0;
  // Un peu plus court que prévu reste une sortie longue : à 14,6 km pour 15, elle comptait en plus du vélo (44 → 65 km par semaine).
  if (!isRun(w.sport) || km < 0.85 * longueKm) return false;
  const duJour = plan.filter((p) => String(p.date ?? "").slice(0, 10) === jour(w) && !/repos|rest|renfo|v[ée]lo/i.test(String(p.sessionType ?? "")));
  const prevus = duJour.map((p) => kmPrevu(p as never));
  // Une séance de qualité n'écrit pas toujours ses kilomètres : elle ne dit rien.
  if (prevus.some((n) => n == null)) return false;
  if (prevus.length) return km >= 1.25 * Math.max(...prevus.map(Number));
  return km > Math.max(0, ...plan.filter((p) => Math.abs(ecartJours(String(p.date ?? "").slice(0, 10), jour(w)) ?? 99) <= 6).map((p) => kmPrevu(p as never) ?? 0));
}

/** Les sorties longues demandées à vélo ET faites, en kilomètres remplacés. `plan` : les séances passées, enregistrées. */
export function longuesAVelo(plan: readonly SeancePrescrite[], historique: readonly SortieLue[]): { date: string; distance_km: number }[] {
  const velos = historique.filter((w) => asSport(w.sport) === "bike" && (w.duration_seconds ?? 0) > 0);
  const notes = plan.map(lireLonguePrescrite).filter((p) => p != null).sort((a, b) => b.date.localeCompare(a.date));
  const gardees: { date: string; distance_km: number }[] = [];
  for (const p of notes) {
    if (gardees.some((g) => Math.abs(ecartJours(g.date, p.date) ?? 99) < ECART_MIN_JOURS)) continue;
    // Le jour dit, ou le lendemain. ⚠️ Pas la veille : la séance du lendemain est réécrite chaque matin, ses kilomètres
    // changeraient après coup, et le plan la redemande de toute façon. Celui qui roule TOUJOURS la veille n'est donc pas compté.
    const roule = Math.max(0, ...velos.filter((w) => { const e = ecartJours(jour(w), p.date); return e != null && Math.abs(e) <= 1 && jour(w) >= p.date; }).map((w) => (w.duration_seconds ?? 0) / 60));
    if (!(roule > 0)) continue;
    if (historique.some((w) => Math.abs(ecartJours(jour(w), p.date) ?? 99) <= 3 && longueCourueEnPlus(w, p.km, plan))) continue;
    gardees.push({ date: p.date, distance_km: Math.round(p.km * Math.min(1, roule / p.min) * 10) / 10 });
  }
  return gardees;
}
