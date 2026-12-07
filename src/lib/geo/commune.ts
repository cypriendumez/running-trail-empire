/**
 * LA COMMUNE D'UN POINT, PAR L'API GÉO DE L'ÉTAT (03/12/2026).
 *
 * La puce météo affichait la ville en appelant BigDataCloud DEPUIS LE NAVIGATEUR : la position du
 * coureur et son adresse IP partaient chez une société australienne, hors de l'Union européenne,
 * sans que la politique de confidentialité le dise (relecture de @Trésorier). Choix de Claude, à la
 * demande de Cyprien (« ce qui te semble le mieux »), le 03/12/2026 : la ville vient maintenant de l'API Découpage administratif (« API Géo »)
 * de la DINUM, appelée par NOTRE serveur avec la position déjà arrondie (≈ 1 km) : le service ne
 * voit ni l'adresse IP ni l'identité du coureur. Accès ouvert, sans clé, données ouvertes, 50
 * appels par seconde et par adresse IP (fiche data.gouv.fr lue le 03/12/2026).
 *
 * Couverture : la France (métropole, DROM et COM). Ailleurs, ou en mer, l'API répond une liste
 * vide : PAS de ville (la puce garde la température seule), et ce n'est pas une panne. Une
 * panne, elle, se rend dans `echec` pour être journalisée (`communeServeur`).
 */
import { UA_PACEVOBOT } from "@/lib/races/robot";
import { estErreurTransitoire } from "@/lib/cron/transitoire";

export const URL_API_GEO_COMMUNES = "https://geo.api.gouv.fr/communes";

export type EchecCommune = { statut: number | null; passager: boolean; cause: string };

export async function communeDuPoint(
  lat: number,
  lon: number,
  opts: { fetch?: typeof fetch; delaiMs?: number } = {},
): Promise<{ nom: string | null; echec?: EchecCommune }> {
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) return { nom: null };
  const f = opts.fetch ?? fetch;
  const url = `${URL_API_GEO_COMMUNES}?lat=${lat}&lon=${lon}&fields=nom&format=json`;
  let r: Response;
  try {
    r = await f(url, { headers: { "User-Agent": UA_PACEVOBOT }, signal: AbortSignal.timeout(opts.delaiMs ?? 5000) });
  } catch (e) {
    const cause = `API Géo : ${e instanceof Error ? `${e.name} ${e.message}` : "réseau"}`.slice(0, 160);
    return { nom: null, echec: { statut: null, passager: estErreurTransitoire(cause, null), cause } };
  }
  if (!r.ok) {
    return { nom: null, echec: { statut: r.status, passager: estErreurTransitoire(null, r.status), cause: `API Géo : statut ${r.status}` } };
  }
  let j: unknown;
  try { j = await r.json(); } catch { j = undefined; }
  if (!Array.isArray(j)) {
    return { nom: null, echec: { statut: r.status, passager: false, cause: "API Géo : réponse illisible" } };
  }
  const nom = (j[0] as { nom?: unknown } | undefined)?.nom;
  return { nom: typeof nom === "string" && nom.trim() ? nom.trim() : null };
}
