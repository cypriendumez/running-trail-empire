export const dynamic = "force-dynamic";
import { NextResponse } from "next/server";
import { analyserSeancesArrivees } from "@/lib/ai/analyseServeur";
import { identifiantsDe } from "@/lib/intervals/identifiants";
import { createAdminClient } from "@/lib/supabase/admin";
import { syncAndCoachForUser, shardForPass } from "@/lib/intervals/syncAndCoach";
import { configurationGarmin } from "@/lib/garmin/oauth";
import { passageGarmin } from "@/lib/garmin/passage";
import { configurationHammerhead } from "@/lib/hammerhead/oauth";
import { passageHammerhead } from "@/lib/hammerhead/synchro";
import { configurationWahoo } from "@/lib/wahoo/oauth";
import { effacementsWahoo, passageWahoo } from "@/lib/wahoo/synchro";
import { envoyerRappelsReconduction } from "@/lib/billing/reconduction";
import { causeStable, journaliserEchecUneFois } from "@/lib/journal/echecServeur";
import { comptesAvecAccord, separerParAccord, MESSAGE_SANS_ACCORD } from "@/lib/auth/accordsComptes";
import { estErreurTransitoire } from "@/lib/cron/transitoire";

export const runtime = "nodejs";
export const maxDuration = 60; // 60s timeout (Vercel hobby = 10s, pro = 60s)

/**
 * GET /api/cron/sync-all — BALAYAGE PÉRIODIQUE, authentifié par CRON_SECRET.
 *
 * C'est le SEUL chemin qui fonctionne quand l'athlète n'ouvre pas l'application.
 * Le sondage côté navigateur (`AutoSync`) ne tourne que tant qu'un onglet est ouvert :
 * un athlète qui termine sa séance à 18 h et ne rouvre pas l'app attendait jusqu'au
 * passage de nuit pour voir son plan et recevoir ses séances sur sa montre.
 *
 * ⚠️ FRÉQUENCE RÉELLE : le commentaire d'origine annonçait « every 30 minutes ». C'était
 * FAUX — `vercel.json` déclarait `0 3 * * *`, soit UNE FOIS PAR JOUR, parce que le plan
 * Vercel Hobby plafonne les tâches planifiées à une exécution quotidienne (vérifié :
 * l'équipe `cyprien-dumez-s-projects` est en `hobby`). La cadence réelle vient donc d'un
 * déclencheur externe (voir .github/workflows/sync-coach.yml) ; le cron Vercel reste en
 * filet de nuit. Ne remets pas une planification infra-journalière dans vercel.json :
 * en Hobby, Vercel la ramène silencieusement à une exécution par jour.
 */
const EVERY_MINUTES = 10;  // cadence du déclencheur externe — sert au découpage en tranches
const PER_PASS = 25;       // athlètes traités par passage (intervals.icu : ~200 requêtes)

export async function GET(req: Request) {
  const debut = Date.now();
  // ⚠️ `!attendu` d'abord : sans la variable, `undefined !== undefined` laissait passer une
  // requête SANS en-tête (audit du 24/10/2026). Secret absent = porte fermée.
  const secret = req.headers.get("authorization")?.replace("Bearer ", "");
  const attendu = process.env.CRON_SECRET;
  if (!attendu || secret !== attendu) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const admin = createAdminClient();

  // Une activité peut arriver à N'IMPORTE QUELLE heure (séance de nuit, décalage
  // horaire, import différé). On ne filtre donc PAS sur une plage horaire : le seul
  // critère est « cet athlète a des identifiants intervals.icu ».
  const { data: profiles, error } = await admin
    .from("profiles")
    .select("id, intervals_athlete_id, intervals_api_key")
    .not("intervals_athlete_id", "is", null)
    .not("intervals_api_key", "is", null);

  if (error) {
    console.error("[cron/sync-all] DB error:", error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  // ⚠️ PAS DE DONNÉES DE SANTÉ SANS ACCORD EN VIGUEUR (audit RGPD du 30/11/2026) : un compte
  // sans accord, ou avec l'ancienne case unique, est sauté jusqu'à ce qu'il réponde sur
  // `/consentement`. L'accord n'est lu QUE pour les comptes de la tranche (au plus PER_PASS
  // lectures, voir `lib/auth/accordsComptes`). Une lecture en panne : personne n'est
  // synchronisé ce passage-là, mais le rappel de reconduction (plus bas, sans donnée de
  // santé) part quand même.
  // `identifiantsDe` (et non les colonnes brutes) : une clé API collée n'est plus un lien
  // à partir du 31/12/2026 (conditions d'intervals.icu) ; la synchroniser donnerait un 401
  // journalisé chaque nuit pour un coureur qui doit simplement « Autoriser Pacevo ».
  const relies = (profiles ?? []).filter((p) => identifiantsDe(p) !== null);
  // Tranche déduite de l'horloge : aucun curseur en base, donc aucun état à corrompre.
  const { batch: tranche, shard, shards } = shardForPass(relies, { perPass: PER_PASS, everyMinutes: EVERY_MINUTES });
  const accords = await comptesAvecAccord(admin, tranche.map((p) => p.id));
  if (!accords.ok) {
    // Un incident passager (Auth débordé) se résorbe au passage suivant : console seulement.
    // Un refus durable va au journal, une fois par jour.
    if (accords.passager) console.warn("[cron/sync-all] accords santé injoignables, aucun compte synchronisé :", accords.error);
    else await journaliserEchecUneFois(admin, { source: "sync-cron", url: "/api/cron/sync-all", message: `Accords santé illisibles, aucun compte synchronisé : ${causeStable(accords.error)}` });
  }
  const { traites: batch, sautes: sansAccord } = separerParAccord(tranche, accords.ok ? accords.ids : new Set<string>());
  if (accords.ok && sansAccord) {
    console.log(`[cron/sync-all] ${sansAccord} compte(s) sauté(s) : aucun accord santé en vigueur`);
    await journaliserEchecUneFois(admin, { source: "sync-cron", url: "/api/cron/sync-all", message: MESSAGE_SANS_ACCORD, meta: { comptes: sansAccord } });
  }

  const days = 1; // 24 h suffisent pour un balayage fréquent ; le filet de nuit ratisse plus large
  const results: { userId: string; ok: boolean; workouts?: number; coached?: boolean; skipped?: string | null; refus?: number; passagers?: number; error?: string }[] = [];

  let limiteAtteinte = 0;
  for (const profile of batch) {
    try {
      // Chaîne PARTAGÉE (lib/intervals/syncAndCoach) : import, analyses, traces GPS,
      // republication sous garde-fou, poussée montre. Ce cron en avait sa propre
      // version, sans les traces et sans garde-fou anti-rafale.
      const r = await syncAndCoachForUser(admin, {
        userId: profile.id,
        athleteId: profile.intervals_athlete_id as string,
        apiKey: profile.intervals_api_key as string,
        days,
      });
      // `refus` : écritures refusées par la base, déjà journalisées dans `error_logs` par la
      // chaîne. Répétées ici pour qu'on les lise aussi dans le compte rendu de l'exécution.
      results.push({ userId: profile.id, ok: !r.error, workouts: r.fresh, coached: r.replanned, skipped: r.skipped, refus: r.refus, passagers: r.passagers, error: r.error });
      // ⚠️ L'ÉCHEC D'UN ATHLÈTE N'ALLAIT QUE DANS LE CORPS DE LA RÉPONSE (08/11/2026), que le
      // workflow ne lit pas : un accès intervals.icu retiré laissait son plan figé sans que
      // personne le sache. Un refus durable (pas un incident passager) part au journal, une
      // fois par jour et par cause.
      if (r.error && !estErreurTransitoire(r.error, r.status ?? null)) {
        await journaliserEchecUneFois(admin, { source: "sync-cron", userId: profile.id, url: "/api/cron/sync-all", message: `Synchronisation refusée : ${r.error}` });
      }
      // 429 : intervals.icu demande de ralentir. On n'enchaîne PAS les coureurs suivants
      // (conditions d'API du 31/12/2026 : « back off », pas de sondage en masse) : ils seront
      // repris à la prochaine exécution.
      if (r.status === 429) { limiteAtteinte = batch.length - results.length; break; }
    } catch (err) {
      results.push({ userId: profile.id, ok: false, error: String(err) });
      await journaliserEchecUneFois(admin, { source: "sync-cron", userId: profile.id, url: "/api/cron/sync-all", message: `Synchronisation en exception : ${err instanceof Error ? err.message : String(err)}` });
    }
  }

  const total = results.reduce((a, r) => a + (r.workouts ?? 0), 0);
  const coached = results.filter((r) => r.coached).length;
  const refus = results.reduce((a, r) => a + (r.refus ?? 0), 0);
  console.log(`[cron/sync-all] tranche ${shard + 1}/${shards} · ${results.length} athlète(s) · ${total} séance(s) inédite(s) · ${coached} replanification(s) · ${refus} refus d'écriture${limiteAtteinte ? ` · limite d'intervals.icu atteinte, ${limiteAtteinte} athlète(s) remis à la prochaine exécution` : ""}`);

  // Le rappel légal avant reconduction des abonnements ANNUELS (art. L215-1) se greffe ici :
  // c'est la seule tâche qui tourne chaque jour, et le rappel est idempotent (une échéance
  // n'est annoncée qu'une fois, cf. `lib/billing/reconduction`). Il ne lève jamais.
  const reconduction = await envoyerRappelsReconduction(admin);

  // Wahoo : effacer ce qu'un coureur a repris passe avant les lectures, et ne dépend ni de nos clés ni du temps restant.
  try { await effacementsWahoo(admin, configurationWahoo()); }
  catch (e) { await journaliserEchecUneFois(admin, { source: "wahoo", url: "/api/cron/sync-all", message: `Effacements Wahoo interrompus : ${causeStable(e)}` }); }

  // Garmin en direct : nuits mises de côté et plans restés à revoir. Après le rappel légal, qui n'attend personne.
  // Aucun coureur n'est commencé après 40 s : refaire un plan prend plusieurs secondes, et tout s'arrête à 60.
  if (configurationGarmin()) {
    try { await passageGarmin(admin, debut + 40_000); }
    catch (e) { await journaliserEchecUneFois(admin, { source: "garmin-alertes", url: "/api/cron/sync-all", message: `Passage Garmin interrompu : ${causeStable(e)}` }); }
  }
  // Hammerhead en direct : alertes manquées et plans restés à revoir, dans la même limite de temps.
  const hammerhead = configurationHammerhead();
  if (hammerhead) {
    try { await passageHammerhead(admin, hammerhead, debut + 40_000); }
    catch (e) { await journaliserEchecUneFois(admin, { source: "hammerhead", url: "/api/cron/sync-all", message: `Passage Hammerhead interrompu : ${causeStable(e)}` }); }
  }
  // Wahoo en direct : de même.
  const wahoo = configurationWahoo();
  if (wahoo) {
    try { await passageWahoo(admin, wahoo, debut + 40_000); }
    catch (e) { await journaliserEchecUneFois(admin, { source: "wahoo", url: "/api/cron/sync-all", message: `Passage Wahoo interrompu : ${causeStable(e)}` }); }
  }

  // Les analyses Premium, EN DERNIER : ni la synchro d'un autre coureur ni le rappel légal ne les
  // attendent. Les séances tout juste arrivées d'abord ; puis les rattrapages (alerte sans le temps
  // d'analyser, onglet fermé). Ce qui ne tient pas dans la minute attend le passage suivant.
  let analyses = 0;
  for (const r of results.filter((x) => x.ok).sort((a, b) => (b.workouts ?? 0) - (a.workouts ?? 0))) {
    if (Date.now() - debut > 32_000) break;
    analyses += await analyserSeancesArrivees(admin, { userId: r.userId, nouvelles: (r.workouts ?? 0) > 0, jusquA: debut + 52_000 });
  }

  // Accords illisibles : la tâche a échoué pour la synchro, on le dit par le statut (le
  // workflow le voit), après le rappel de reconduction.
  return NextResponse.json({
    ok: accords.ok, ...(accords.ok ? {} : { error: "accords_illisibles" }),
    shard: shard + 1, shards, eligible: relies.length, sans_accord: accords.ok ? sansAccord : null,
    users: results.length, total_activities: total, replanned: coached, refus,
    echecs: results.filter((r) => !r.ok).length, limite_atteinte: limiteAtteinte, analyses, results, reconduction,
  }, { status: accords.ok ? 200 : accords.passager ? 503 : 500 });
}

// ── Helpers ──────────────────────────────────────────────────────────────────

// Le rôle de la séance vient de `lib/intervals/sport` — table UNIQUE. Trois copies
// vivaient ici, dans /api/intervals/sync et dans syncUser, et divergeaient déjà.

// Classe la séance par intensité RÉELLE (FC) + distance + dénivelé → type canonique juste,
// au lieu de tout marquer « easy ». Préserve le trail. enum workouts.type valide.
