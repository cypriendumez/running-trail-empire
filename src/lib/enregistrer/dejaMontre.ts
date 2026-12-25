/**
 * LE TÉLÉPHONE ET LA MONTRE ONT SUIVI LA MÊME COURSE : elle ne compte qu'une fois, dans les deux ordres (25/12/2026). Pur.
 *
 * ⚠️ PERDRE UNE COURSE EST PIRE QUE LA COMPTER DEUX FOIS. Même jour, même sport, durée et distance proches ne prouvent rien :
 * un aller et son retour se ressemblent, et l'un des deux disparaissait (relectures du 25/12/2026). La seule preuve est
 * l'HEURE : on ne court pas deux fois en même temps. Sans les deux heures de départ (`workouts.debut`, migrations 064 et 065), on ne
 * réunit rien : deux séances, comme avant.
 */
import { memeDuree } from "@/lib/intervals/workoutRow";

export type Creneau = { debut?: string | null; duration_seconds?: number | null; sport?: string | null; distance_km?: number | string | null };

/**
 * Le temps commun (s) de deux enregistrements de la même sortie ; 0 : deux sorties ; `null` : on ne sait pas.
 * Les durées sont celles de la base (temps en mouvement), dans les deux ordres : le temps total faisait dépendre le résultat de
 * l'ordre d'arrivée, et une montre oubliée en pause avalait la course du soir.
 * La moitié du plus court suffit : une pause coupée par un seul appareil raccourcit sa durée.
 * ⚠️ Même heure, mais une montre morte à mi-course ou une appli tuée : réunir jetait la moitié des kilomètres. Il faut aussi la
 * même DISTANCE (15 %), ou la même durée quand un appareil n'a pas de distance. Sinon, deux séances.
 */
export function tempsCommun(a: Creneau, b: Creneau): number | null {
  const da = Date.parse(a.debut ?? ""), db = Date.parse(b.debut ?? ""), la = a.duration_seconds ?? 0, lb = b.duration_seconds ?? 0;
  if (!Number.isFinite(da) || !Number.isFinite(db) || !(la > 0) || !(lb > 0)) return null;
  const commun = Math.min(da / 1000 + la, db / 1000 + lb) - Math.max(da, db) / 1000;
  const ka = Number(a.distance_km), kb = Number(b.distance_km);
  const entiere = ka > 0 && kb > 0 ? Math.abs(ka - kb) <= 0.15 * Math.max(ka, kb) : memeDuree(la, lb);
  return a.sport === b.sport && entiere && commun * 2 >= Math.min(la, lb) ? commun : 0;
}

/** La sortie de la liste enregistrée en même temps que `c` (la plus en commun), ou `null`. */
export function memeSortie<W extends Creneau>(liste: readonly W[], c: Creneau): W | null {
  let choix: W | null = null, max = 0;
  for (const w of liste) { const t = tempsCommun(w, c) ?? 0; if (t > max) { max = t; choix = w; } }
  return choix;
}

/** L'heure de départ envoyée par le téléphone (ms), ou `null` : absente, illisible, future ou vieille de plus d'un an. */
export function debutTelephone(v: unknown, maintenant = Date.now()): string | null {
  return typeof v === "number" && v > maintenant - 366 * 86_400_000 && v <= maintenant ? new Date(v).toISOString() : null;
}

/** L'heure de départ d'une activité d'intervals.icu (`start_date`, en UTC), ou `null`. */
export function debutActivite(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const t = Date.parse(/(Z|[+-]\d\d:?\d\d)$/.test(v) ? v : `${v}Z`);
  return Number.isFinite(t) ? new Date(t).toISOString() : null;
}

/** Le jour et ses voisins : départ autour de minuit, ou appareils réglés sur deux fuseaux. L'heure tranche ensuite. */
export function joursVoisins(jours: readonly string[]): string[] {
  return [...new Set(jours.flatMap((j) => [-1, 0, 1].map((n) => new Date(Date.parse(`${j}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10))))];
}

export type LigneTelephone = Creneau & { id: string };

/** La montre reprend une ligne du téléphone, chaque ligne une seule fois. */
export function reserveTelephone(lignes: readonly LigneTelephone[]) {
  const libres = [...lignes];
  return (c: Creneau): string | undefined => {
    const w = memeSortie(libres, c);
    if (w) libres.splice(libres.indexOf(w), 1);
    return w?.id;
  };
}

const MESURES = ["distance_km", "avg_pace_min_km", "elevation_gain_m", "elevation_loss_m", "avg_hr", "max_hr"];
/** Une montre sans GPS ni ceinture n'efface pas ce que le téléphone a mesuré : à la mise à jour, un vide ne s'écrit pas. */
export function sansVides(ligne: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(Object.entries(ligne).filter(([k, v]) => v != null || !MESURES.includes(k)));
}
