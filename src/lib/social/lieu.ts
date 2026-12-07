/**
 * LA COMMUNE DE DÉPART D'UNE SÉANCE (07/12/2026), affichée sous le nom de l'athlète comme sur
 * Strava (« Lambersart, France »). Choix de Cyprien : la commune, rien de plus précis.
 *
 * La position part ARRONDIE (≈ 1 km, `arrondiPosition`) vers l'API Géo de l'État, appelée par
 * notre serveur : le service ne voit ni l'identité du coureur ni son adresse IP.
 *   - une commune trouvée → son nom ;
 *   - aucune commune (hors de France, en mer) → "" : on ne cherchera plus, et rien ne s'affiche ;
 *   - une panne → null : on ne note rien, on réessaiera plus tard.
 */
import { communeDuPoint } from "@/lib/geo/commune";
import { arrondiPosition } from "@/lib/geo/arrondi";

export async function lieuDuDepart(lat: number, lon: number, opts: { fetch?: typeof fetch } = {}): Promise<string | null> {
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return "";
  const r = await communeDuPoint(arrondiPosition(lat), arrondiPosition(lon), { fetch: opts.fetch, delaiMs: 3000 });
  if (r.echec) return null;
  return (r.nom ?? "").slice(0, 80);
}

/** « Lambersart, France » ; rien si la commune est inconnue. L'API ne couvre que la France. */
export const lieuAffiche = (lieu: string | null | undefined): string | null =>
  typeof lieu === "string" && lieu.trim() ? `${lieu.trim()}, France` : null;
