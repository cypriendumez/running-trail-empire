export const dynamic = "force-dynamic";
export const maxDuration = 60;
import { NextResponse } from "next/server";
import { revalidateTag } from "next/cache";
import { createAdminClient } from "@/lib/supabase/admin";
import { jourFrance } from "@/lib/races/jourFrance";
import { PAGES_SASDEPART } from "@/lib/races/sasdepartReleve";
import { synchroniserPage, type BilanPage } from "@/lib/races/sasdepartSynchro";
import { journaliserEchec, journaliserEchecUneFois } from "@/lib/journal/echecServeur";

/**
 * MISE À JOUR QUOTIDIENNE SAS DEPART (accord du 30/11/2026), par TRANCHES de 5 pages départementales :
 * `?tranche=0` … `?tranche=19` couvrent les 99 pages départementales. Déclenchée chaque jour par
 * `.github/workflows/sasdepart.yml`, qui appelle les 20 tranches l'une après l'autre : chaque page est
 * donc lue UNE fois par jour, avec ~4 s entre deux pages (condition de Sas Depart). Logique dans
 * `lib/races/sasdepartSynchro`.
 * Réponses : 200 avec le bilan ; 500 si une page a échoué pour une raison qui ne passera pas seule
 * (forme de page changée, refus de la base) ; un incident passager est journalisé une fois par jour.
 */
const PAGES_PAR_TRANCHE = 5;
const TRANCHES = Math.ceil(PAGES_SASDEPART.length / PAGES_PAR_TRANCHE);
const PAUSE_MS = 4000;
/** Budget d'un appel (maxDuration 60 s) : au-delà, les pages restantes attendent le lendemain. */
const BUDGET_MS = 40_000;

export async function GET(req: Request) {
  const attendu = process.env.CRON_SECRET;
  if (!attendu || req.headers.get("authorization") !== `Bearer ${attendu}`) {
    return NextResponse.json({ error: "Non autorisé" }, { status: 401 });
  }
  const tranche = Number(new URL(req.url).searchParams.get("tranche"));
  if (!Number.isInteger(tranche) || tranche < 0 || tranche >= TRANCHES) {
    return NextResponse.json({ error: `tranche attendue de 0 à ${TRANCHES - 1}` }, { status: 400 });
  }
  const pages = PAGES_SASDEPART.slice(tranche * PAGES_PAR_TRANCHE, (tranche + 1) * PAGES_PAR_TRANCHE);
  const admin = createAdminClient();
  const aujourdhui = jourFrance();
  const bilans: BilanPage[] = [];
  const debut = Date.now();
  for (const [i, page] of pages.entries()) {
    if (Date.now() - debut > BUDGET_MS) {
      bilans.push({ page, lues: 0, ajoutees: 0, misesAJour: 0, retirees: 0, gardees: 0, passager: true, erreur: "reportée au lendemain (budget de temps)" });
      continue;
    }
    if (i) await new Promise((r) => setTimeout(r, PAUSE_MS));
    const b = await synchroniserPage(admin, page, aujourdhui, new Date().toISOString(), undefined, undefined, debut + BUDGET_MS);
    bilans.push(b);
    if (b.erreur) {
      const e = { source: "sasdepart", url: `/api/cron/sasdepart?tranche=${tranche}`, message: `${page} : ${b.erreur}`.slice(0, 500) };
      if (b.passager || b.retraitSuspendu) await journaliserEchecUneFois(admin, e); else await journaliserEchec(admin, e);
    }
  }
  if (bilans.some((b) => b.ajoutees || b.misesAJour || b.retirees)) revalidateTag("catalogue", "max");
  const grave = bilans.some((b) => b.erreur && !b.passager && !b.retraitSuspendu);
  return NextResponse.json({ ok: !grave, tranche, bilans }, { status: grave ? 500 : 200 });
}
