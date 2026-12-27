/**
 * UNE COURSE DU FICHIER GARMIN ET UNE COURSE D'AILLEURS : LA MÊME ? (26/12/2026)
 *
 * ⚠️ L'HEURE DE DÉPART DÉCIDE. Le même 10 km couru à 7 h puis à 18 h a la même distance et la même durée : sans l'heure, la course
 * du soir disparaissait dans celle du matin. À l'inverse, un GPX compte les pauses et le fichier non : à la même heure et à
 * distance proche, c'est la même course, même si les durées diffèrent. Perdre une course est pire que la compter deux fois.
 * L'heure du fichier est LOCALE (elle est dans `external_id`) ; les autres sont des instants, ramenés au fuseau du coureur.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { joursVoisins } from "@/lib/enregistrer/dejaMontre";
import { ecartMemeSortie } from "@/lib/intervals/workoutRow";
import { fuseauOuDefaut } from "@/lib/time/fuseau";
import { autreUnite, departDuFichier, memeDepart, PREFIXE_CSV_GARMIN } from "./csv";

export type Repere = { external_id?: string | null; debut?: string | null; sport: string | null; duration_seconds: number | null; distance_km: number | string | null };

/** L'heure locale de départ, en secondes comparables entre elles ; `null` : inconnue. */
export function departLocal(w: Pick<Repere, "external_id" | "debut">, fuseau: string): number | null {
  if (w.external_id?.startsWith(PREFIXE_CSV_GARMIN)) return departDuFichier(w.external_id);
  const t = Date.parse(w.debut ?? (w.external_id?.startsWith("gpx:") ? w.external_id.slice(4) : ""));
  if (Number.isNaN(t)) return null;
  const local = new Date(t).toLocaleString("sv-SE", { timeZone: fuseauOuDefaut(fuseau) }).replace(" ", "T");
  return Date.parse(`${local}Z`) / 1000;
}

/** À quel point les deux se ressemblent (petit = proche), ou `null` si ce sont deux courses. Une ligne ancienne sans sport se compare quand même. */
export function memeCourse(fichier: Repere, autre: Repere, fuseau: string): number | null {
  if ((autre.sport ?? "run") !== "run") return null;
  const kmF = Number(fichier.distance_km), kmA = Number(autre.distance_km), sF = Number(fichier.duration_seconds), sA = Number(autre.duration_seconds);
  const dF = departLocal(fichier, fuseau), dA = departLocal(autre, fuseau);
  if (dF != null && dA != null) {
    const d = memeDepart({ depart: dF, secondes: sF, km: kmF }, { depart: dA, secondes: sA, km: kmA });
    if (d != null) return d;
    // Couru en voyage : même chrono à deux secondes, même distance à 20 m, et un décalage d'heures rondes. Un chrono rond
    // (1 h de tapis matin et soir) ne prouve rien.
    const e = Math.abs(dF - dA), reste = e % 3600;
    return e <= 14 * 3600 && Math.min(reste, 3600 - reste) <= 60 && sF % 60 !== 0 && Math.abs(sF - sA) <= 2 && Math.abs(kmF - kmA) <= 0.02 ? e : null;
  }
  // Les séances d'avant la colonne `debut` n'ont pas d'heure : seule la ressemblance reste, et elle passe APRÈS toute heure prouvée.
  const e = ecartMemeSortie({ ...autre, sport: "run" }, { durees: [sF], sport: "run", km: kmF });
  if (e != null) return 100_000 + e;
  return autreUnite(kmF, kmA) && sA > 0 && Math.abs(sF - sA) <= 0.02 * Math.max(sF, sA) ? 100_000 + Math.abs(sF - sA) : null;
}

export type LigneCsvEnBase = { id: string; type: string | null; sport: string | null; duration_seconds: number; distance_km: number | null; elevation_gain_m: number | null };

/** La ligne du fichier que rejoint une course apportée ENSUITE par un GPX ou par le téléphone. Sans heure de départ, aucune : on ne devine pas. */
export async function jumelleDuFichier(sb: SupabaseClient, userId: string, s: { date: string; debut: string | null; duration_seconds: number; distance_km: number; sport: string | null }, fuseau: string): Promise<{ jumelle: LigneCsvEnBase | null; error: { code?: string | null; message: string } | null }> {
  if (!s.debut) return { jumelle: null, error: null };
  const { data, error } = await sb.from("workouts").select("id, external_id, type, sport, duration_seconds, distance_km, elevation_gain_m").eq("user_id", userId).in("date", joursVoisins([s.date])).eq("source", "garmin");
  if (error) return { jumelle: null, error };
  const proches = ((data ?? []) as (LigneCsvEnBase & { external_id: string | null })[]).filter((w) => w.external_id?.startsWith(PREFIXE_CSV_GARMIN))
    .map((w) => ({ w, ecart: memeCourse(w, { ...s, external_id: null }, fuseau) }))
    .filter((x): x is typeof x & { ecart: number } => x.ecart != null).sort((a, b) => a.ecart - b.ecart);
  return { jumelle: proches[0]?.w ?? null, error: null };
}
