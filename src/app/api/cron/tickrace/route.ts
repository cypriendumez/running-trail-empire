export const dynamic = "force-dynamic";
export const maxDuration = 60;
import { NextResponse } from "next/server";
import { revalidateTag } from "next/cache";
import { createAdminClient } from "@/lib/supabase/admin";
import { jourFrance } from "@/lib/races/jourFrance";
import { relireTickRace } from "@/lib/races/tickraceSynchro";
import { FIN_ESSAI_TICKRACE } from "@/lib/races/tickrace";
import { journaliserEchec, journaliserEchecUneFois } from "@/lib/journal/echecServeur";

/**
 * RELECTURE QUOTIDIENNE DE LA LISTE TICKRACE (accord écrit du 14/12/2026, essai jusqu'au 14/06/2027).
 * Déclenchée chaque jour par `.github/workflows/tickrace.yml`. Une seule requête chez TickRace :
 * leur fichier llms-full.txt. Logique et garde-fous dans `lib/races/tickraceSynchro`.
 * Réponses : 200 avec le bilan ; 500 si la liste est refusée (vide, tronquée, forme changée), si la
 * base refuse une écriture ou si le seuil de retraits est dépassé ; un incident passager (réseau,
 * 503…) est journalisé une fois par jour et répond 200 : le passage du lendemain rattrape.
 */
export async function GET(req: Request) {
  const attendu = process.env.CRON_SECRET;
  if (!attendu || req.headers.get("authorization") !== `Bearer ${attendu}`) {
    return NextResponse.json({ error: "Non autorisé" }, { status: 401 });
  }
  const admin = createAdminClient();
  const aujourdhui = jourFrance();
  const bilan = await relireTickRace(admin, { aujourdhui, maintenant: new Date().toISOString(), ecrire: true });
  if (bilan.erreur) {
    const e = { source: "tickrace", url: "/api/cron/tickrace", message: bilan.erreur.slice(0, 500) };
    if (bilan.passager) await journaliserEchecUneFois(admin, e); else await journaliserEchec(admin, e);
  }
  // Une course sortie de la liste que la base refuse de supprimer : signalée une fois par jour, sans bloquer.
  for (const m of "nonRetirees" in bilan ? bilan.nonRetirees : []) {
    await journaliserEchecUneFois(admin, { source: "tickrace", url: "/api/cron/tickrace", message: `course sortie de TickRace, suppression refusée : ${m}` });
  }
  if ("essaiTermine" in bilan && bilan.essaiTermine) {
    // Fin de l'essai de 6 mois : plus rien n'est ajouté. Rappel une fois par jour dans le journal.
    await journaliserEchecUneFois(admin, { source: "tickrace", url: "/api/cron/tickrace",
      message: `Essai TickRace terminé le ${FIN_ESSAI_TICKRACE} : plus aucun ajout. Prolonger l'accord par écrit, puis FIN_ESSAI_TICKRACE (lib/races/tickrace).` });
  }
  if ("nouvelles" in bilan && (bilan.nouvelles || bilan.liensCompletes || bilan.misesAJour || bilan.retirees || bilan.liensRetires)) {
    revalidateTag("catalogue", "max");
  }
  const grave = !!bilan.erreur && !bilan.passager;
  return NextResponse.json({ ok: !grave, ...bilan }, { status: grave ? 500 : 200 });
}
