import { APPLE } from "@/lib/appleSante/origines";
import { recevoirSeances } from "@/lib/appleSante/recevoir";

export const dynamic = "force-dynamic";
export const maxDuration = 300; // première liaison : jusqu'à 300 séances écrites une par une

/** Apple Santé, lu par l'appli iPhone. Session, accord santé et compte relié sont contrôlés dans `recevoirSeances`. */
export const POST = (req: Request) => recevoirSeances(req, APPLE);
