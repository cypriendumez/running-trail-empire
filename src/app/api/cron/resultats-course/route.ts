export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 60;
/**
 * GET /api/cron/resultats-course — « tes résultats sont en ligne », quelques jours après la
 * course visée (lib/notify/resultatsCourse). Appelée chaque matin par
 * `.github/workflows/resultats-course.yml`.
 *
 * Tous les jours, et c'est voulu : entre J+2 et J+10, l'athlète reçoit l'e-mail le PREMIER
 * matin où le classement de son édition est connu — une seule fois (envoi mémorisé).
 * `?blanc=1` parcourt tout le chemin sans rien envoyer ni mémoriser.
 */
import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { lireTousLesObjectifs } from "@/lib/coach/lireObjectifs";
import { courseATraiter, envoyerResultatsCourse, type EnvoiResultats, type Objectif } from "@/lib/notify/resultatsCourse";
import { jourFrance } from "@/lib/races/jourFrance";
import { plusRecentParCoureur } from "@/lib/coach/objectifRecent";
import { causeStable, journaliserEchecUneFois } from "@/lib/journal/echecServeur";

export async function GET(req: Request) {
  const secret = req.headers.get("authorization")?.replace("Bearer ", "");
  if (process.env.CRON_SECRET && secret !== process.env.CRON_SECRET) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const blanc = new URL(req.url).searchParams.get("blanc") === "1";
  const aujourdhui = jourFrance();
  const admin = createAdminClient();
  // Seuls les athlètes dont la course visée tombe dans la fenêtre : inutile de lire les autres.
  // TOUS les objectifs, page par page : la borne de 5 000 lignes oubliait les suivants (06/12/2026).
  const { data, error } = await lireTousLesObjectifs<{ user_id: string; data: Objectif & { precedente?: Objectif }; created_at: string | null }>(
    admin, "user_id, data, created_at");
  if (error) {
    await journaliserEchecUneFois(admin, { source: "resultats-course", url: "/api/cron/resultats-course", message: `Objectifs illisibles, aucun e-mail : ${causeStable(error)}` });
    return NextResponse.json({ error: "objectifs_illisibles" }, { status: 500 });
  }
  // Un objectif par coureur : deux lignes envoyaient deux fois (lib/coach/objectifRecent).
  const concernes = plusRecentParCoureur(data)
    // La course de l'objectif OU celle qu'il vient de remplacer : même règle que l'envoi.
    .filter((r) => courseATraiter(r.data, aujourdhui));

  // ⚠️ DES COMPTES, JAMAIS UN IDENTIFIANT DE COUREUR (25/12/2026) : GitHub Actions affiche cette réponse, et ses journaux
  // sont PUBLICS. Le motif d'une panne va dans `error_logs`, seul leur nombre sort.
  let envoyes = 0, echecs = 0;
  for (const r of concernes) {
    const e = await envoyerResultatsCourse(admin, { userId: r.user_id, aujourdhui, blanc })
      .catch(async (x: unknown): Promise<EnvoiResultats> => {
        await journaliserEchecUneFois(admin, { source: "resultats-course", url: "/api/cron/resultats-course", message: `Envoi des résultats en exception : ${causeStable(x)}` });
        return { sent: false, echec: true };
      });
    if (e.sent) envoyes++;
    if (e.echec) echecs++;
  }
  return NextResponse.json({ ok: true, blanc, aujourdhui, objectifs: data?.length ?? 0, dansLaFenetre: concernes.length, envoyes, echecs });
}
