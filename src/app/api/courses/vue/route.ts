export const dynamic = "force-dynamic";
import { recevoirBalise } from "@/lib/races/baliseServeur";

/**
 * POST /api/courses/vue — une fiche de course d'une source partenaire a été vue (balise de
 * `CompteurVueSource`). La fiche est servie en cache (ISR, 1 h) : la compter pendant son rendu
 * serveur ne compterait qu'un rendu par heure, pas les visites. Répond toujours 204.
 */
export async function POST(req: Request) {
  return recevoirBalise("vue", req);
}
