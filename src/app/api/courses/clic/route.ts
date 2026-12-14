export const dynamic = "force-dynamic";
import { recevoirBalise } from "@/lib/races/baliseServeur";

/**
 * POST /api/courses/clic — le bouton d'inscription d'une fiche a été cliqué (balise de
 * `CompteurVueSource`). Compte seulement, répond toujours 204 : le bouton garde son lien DIRECT,
 * la navigation ne passe jamais par ici. Compté seulement si le bouton mène sur le site de la source.
 */
export async function POST(req: Request) {
  return recevoirBalise("clic", req);
}
