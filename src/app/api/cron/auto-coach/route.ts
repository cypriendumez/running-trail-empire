export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 60;
import { NextResponse } from "next/server";
import { identifiantsDe } from "@/lib/intervals/identifiants";
import { createAdminClient } from "@/lib/supabase/admin";
import { autoCoachForUser } from "@/lib/ai/autoCoach";
import { causeStable, journaliserEchecUneFois } from "@/lib/journal/echecServeur";
import { comptesAvecAccord, separerParAccord, MESSAGE_SANS_ACCORD } from "@/lib/auth/accordsComptes";

/** Les raisons qui décrivent un compte, pas une panne : rien à journaliser. */
const ETATS_NORMAUX = new Set(["essai_expire"]);

type AutoSummary = { userId: string; processed: boolean; days?: number; pushed?: number; reason?: string };

// GET /api/cron/auto-coach
// Coach AUTONOME : republie chaque nuit un plan glissant de 7 jours pour CHAQUE athlète,
// recalculé sur sa forme du moment (VFC, sommeil, charge, santé, objectif, périodisation).
// Sécurisé par CRON_SECRET (Bearer). Sans la variable, ouvert UNIQUEMENT en `next dev` ;
// ailleurs, porte fermée : « ouvert si absent » valait aussi en production (audit du 24/10/2026).
export async function GET(req: Request) {
  const secret = req.headers.get("authorization")?.replace("Bearer ", "");
  const attendu = process.env.CRON_SECRET;
  const ouvertEnDev = !attendu && process.env.NODE_ENV === "development";
  if (!ouvertEnDev && (!attendu || secret !== attendu)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const admin = createAdminClient();
  // TOUS les athlètes ayant terminé leur inscription — la montre n'étant plus obligatoire,
  // un client sans Garmin doit lui aussi recevoir son plan dans son calendrier.
  const { data: profiles, error } = await admin
    .from("profiles")
    .select("id, intervals_athlete_id, intervals_api_key")
    .eq("onboarding_completed", true);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  // ⚠️ PAS DE PLAN BÂTI SUR DES DONNÉES DE SANTÉ SANS ACCORD EN VIGUEUR (audit RGPD du
  // 30/11/2026) : un compte sans accord, ou avec l'ancienne case unique, est sauté jusqu'à ce
  // qu'il réponde sur `/consentement`. L'accord est lu compte par compte, pour les seuls
  // comptes inscrits (`lib/auth/accordsComptes`). Une lecture en panne : personne ce soir.
  // Journalisé même quand c'est passager : ce filet ne passe qu'une fois par nuit, et Vercel
  // ne le relance pas — une nuit perdue doit se voir dans /admin.
  const accords = await comptesAvecAccord(admin, (profiles ?? []).map((p) => p.id as string));
  if (!accords.ok) {
    await journaliserEchecUneFois(admin, { source: "coach-nuit", url: "/api/cron/auto-coach", message: `Accords santé ${accords.passager ? "injoignables" : "illisibles"}, aucun plan republié : ${causeStable(accords.error)}` });
    return NextResponse.json({ error: "accords_illisibles" }, { status: accords.passager ? 503 : 500 });
  }
  const { traites, sautes: sansAccord } = separerParAccord(profiles ?? [], accords.ids);
  if (sansAccord) {
    console.log(`[cron/auto-coach] ${sansAccord} compte(s) sauté(s) : aucun accord santé en vigueur`);
    await journaliserEchecUneFois(admin, { source: "coach-nuit", url: "/api/cron/auto-coach", message: MESSAGE_SANS_ACCORD, meta: { comptes: sansAccord } });
  }

  const results: AutoSummary[] = [];
  for (const p of traites) {
    // Montre reliée au sens de `identifiantsDe` : une clé API collée ne l'est plus à partir du
    // 31/12/2026. Le plan est alors bâti comme pour un coureur sans montre, rien n'est envoyé.
    const ids = identifiantsDe(p);
    const r = await autoCoachForUser(admin, {
      userId: p.id as string,
      athleteId: ids?.athleteId ?? null,
      apiKey: ids?.apiKey ?? null,
    }).catch((e) => ({ processed: false, reason: String((e as Error).message) }));
    results.push({ userId: p.id as string, ...r });
    // ⚠️ LE FILET DE NUIT NE SE TAISAIT PAS SEULEMENT, IL N'ÉTAIT VU PAR PERSONNE (08/11/2026) :
    // cron Vercel, sans workflow ni navigateur, qui répondait `ok` même si tous les plans
    // échouaient. Un échec qui n'est pas un état normal du compte part au journal, une fois
    // par jour et par cause.
    if (!r.processed && r.reason && !ETATS_NORMAUX.has(r.reason)) {
      await journaliserEchecUneFois(admin, { source: "coach-nuit", userId: p.id as string, url: "/api/cron/auto-coach", message: `Plan non republié : ${r.reason}` });
    }
  }

  const updated = results.filter((r) => r.processed).length;
  const echecs = results.filter((r) => !r.processed && r.reason && !ETATS_NORMAUX.has(r.reason)).length;
  return NextResponse.json({ ok: true, athletes: results.length, sans_accord: sansAccord, updated, echecs, results });
}
