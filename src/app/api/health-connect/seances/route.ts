import { HEALTH_CONNECT } from "@/lib/appleSante/origines";
import { recevoirSeances } from "@/lib/appleSante/recevoir";

export const dynamic = "force-dynamic";
export const maxDuration = 300; // première liaison : jusqu'à 300 séances écrites une par une

/** Health Connect, lu par l'appli Android. Session, accord santé et compte relié sont contrôlés dans `recevoirSeances`. */
export const POST = (req: Request) => recevoirSeances(req, HEALTH_CONNECT);
