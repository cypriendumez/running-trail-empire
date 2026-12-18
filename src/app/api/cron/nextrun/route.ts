export const dynamic = "force-dynamic";
export const maxDuration = 60;
import { NextResponse } from "next/server";
import { revalidateTag } from "next/cache";
import { createAdminClient } from "@/lib/supabase/admin";
import { jourFrance } from "@/lib/races/jourFrance";
import { synchroniserNextrun } from "@/lib/races/nextrunSynchro";
import { journaliserEchec, journaliserEchecUneFois } from "@/lib/journal/echecServeur";

/**
 * MISE À JOUR QUOTIDIENNE NEXTRUN (accord écrit du 17/12/2026), déclenchée une fois par jour par
 * `.github/workflows/nextrun.yml`. Logique et garde-fous dans `lib/races/nextrunSynchro`.
 * Réponses : 200 avec le bilan ; 500 si l'échec ne passera pas seul (forme de page changée, refus de
 * la base, seuil dépassé) ; un incident passager est journalisé une fois par jour et répond 200.
 */
const BUDGET_MS = 40_000;

export async function GET(req: Request) {
  const attendu = process.env.CRON_SECRET;
  if (!attendu || req.headers.get("authorization") !== `Bearer ${attendu}`) {
    return NextResponse.json({ error: "Non autorisé" }, { status: 401 });
  }
  const admin = createAdminClient();
  const b = await synchroniserNextrun(admin, jourFrance(), new Date().toISOString(),
    { ecrire: true, maxFiches: 15, pauseMs: 1500, limite: Date.now() + BUDGET_MS });
  if (b.erreur) {
    const e = { source: "nextrun", url: "/api/cron/nextrun", message: b.erreur.slice(0, 500) };
    if (b.passager) await journaliserEchecUneFois(admin, e); else await journaliserEchec(admin, e);
  }
  // Ce qui n'empêche pas le passage (mémoire des examens absente, retrait refusé par une clé
  // étrangère…) : journalisé, une fois par jour, sans faire rougir la tâche.
  for (const m of b.avertissements) {
    await journaliserEchecUneFois(admin, { source: "nextrun", url: "/api/cron/nextrun", message: m.slice(0, 500) });
  }
  if (b.ajoutees || b.enrichies.length || b.retirees || b.liensARetirer) revalidateTag("catalogue", "max");
  const grave = !!b.erreur && !b.passager;
  // Le bilan sans les lignes elles-mêmes : le journal de GitHub Actions est public.
  const { nouvelles, enrichies, doublons, examines, ecartees, incompletes, ...resume } = b;
  return NextResponse.json({ ok: !grave, ...resume, nouvelles: nouvelles.length, enrichies: enrichies.length, doublons: doublons.length,
    examines: examines.length, ecartees: ecartees.length, incompletes: incompletes.length }, { status: grave ? 500 : 200 });
}
