export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 60;
import { NextResponse } from "next/server";
import { identifiantsDe } from "@/lib/intervals/identifiants";
import { createAdminClient } from "@/lib/supabase/admin";
import { autoCoachForUser } from "@/lib/ai/autoCoach";
import { causeStable, journaliserEchecUneFois } from "@/lib/journal/echecServeur";
import { aTraiterCetteNuit, BUDGET_NUIT_MS, debutDeNuit, enLots, IDS_PAR_LECTURE, LOT_NUIT, lotPeutDemarrer } from "@/lib/cron/coachNuit";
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

  // ── EN LOTS, AVEC REPRISE (21/12/2026, lib/cron/coachNuit) ─────────────────────
  // Déjà republiés cette nuit : sautés (c'est la reprise des relances). État illisible : on
  // traite tout le monde dans le budget, comme avant, et on le dit au journal.
  // Seulement les comptes AVEC accord (`traites`) : rien n'est lu d'un compte sans accord santé, pas même
  // l'heure de son dernier plan. Par paquets d'identifiants : une URL de 500 UUID dépasserait la limite.
  const debut = debutDeNuit(new Date());
  const dejaFaits = new Set<string>();
  let eFaits: { message: string } | null = null;
  for (const paquet of enLots(traites.map((p) => String(p.id)), IDS_PAR_LECTURE)) {
    const { data, error } = await admin.from("notifications").select("user_id")
      .eq("type", "auto_coach_state").in("user_id", paquet).gte("data->>at", debut);
    if (error) { eFaits = error; dejaFaits.clear(); break; }
    for (const l of data ?? []) dejaFaits.add(String(l.user_id));
  }
  if (eFaits) await journaliserEchecUneFois(admin, { source: "coach-nuit", url: "/api/cron/auto-coach", message: `Passages de la nuit illisibles, reprise impossible : ${causeStable(eFaits)}` });
  const aFaire = aTraiterCetteNuit(traites, dejaFaits);
  const debutPassage = Date.now();
  const limite = debutPassage + BUDGET_NUIT_MS;
  let restants = 0;

  const results: AutoSummary[] = [];
  let dureeLot = 0;
  for (const lot of enLots(aFaire, LOT_NUIT)) {
    // Plus le temps de finir un lot (le budget, ou deux fois la durée du lot précédent avant la coupure
    // à 60 s) : les relances (coach-nuit.yml) reprendront ces coureurs. Un lot coupé par Vercel
    // laisserait un plan purgé et pas encore réécrit (relecture du 21/12/2026).
    if (!lotPeutDemarrer(Date.now(), limite, debutPassage, dureeLot)) { restants += lot.length; continue; }
    const t0 = Date.now();
    await Promise.all(lot.map((p) => traiter(p)));
    dureeLot = Date.now() - t0;
  }

  async function traiter(p: (typeof traites)[number]) {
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
  return NextResponse.json({ ok: true, athletes: results.length, deja: dejaFaits.size, restants, sans_accord: sansAccord, updated, echecs, results });
}
