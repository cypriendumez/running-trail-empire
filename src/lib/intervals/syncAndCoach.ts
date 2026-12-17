// ─────────────────────────────────────────────────────────────────────────────
//  CHAÎNE UNIQUE : synchronisation → analyses → traces → replanification → montre.
//
//  Elle existait en DEUX exemplaires qui ne faisaient pas la même chose :
//
//    • /api/intervals/sync (navigateur) : importait les traces GPS, et protégeait la
//      replanification par un garde-fou de 10 min.
//    • /api/cron/sync-all (serveur)     : n'importait AUCUNE trace, et republiait sans
//      aucun garde-fou.
//
//  Conséquence, invisible tant que le cron ne passait qu'une fois par nuit : un athlète
//  qui n'ouvre jamais l'application n'avait jamais de trace GPS — donc ni survol, ni
//  carte de chaleur, ni appariement de segments — et rien ne le signalait. En passant
//  le balayage à toutes les 10 minutes, ce même écart aurait produit des dizaines de
//  republications par heure sur le chemin sans garde-fou, chacune poussant cinq séances
//  sur la montre.
//
//  Tout ce qui suit l'écriture des séances vit donc ICI, une fois.
// ─────────────────────────────────────────────────────────────────────────────
import type { SupabaseClient } from "@supabase/supabase-js";
import { syncIntervalsForUser } from "./syncUser";
import { journaliserRefus, type CanalSynchro } from "./refusSynchro";
import { journaliserEchecUneFois, causeStable } from "@/lib/journal/echecServeur";

/** Jamais deux republications à moins de 10 min : chacune réécrit le calendrier ET
 *  pousse cinq séances sur la montre. */
export const REPLAN_MIN_INTERVAL_MS = 10 * 60_000;

/** Traces importées par passage. Borné : une trace manquante ne doit jamais faire
 *  échouer une synchronisation, et le reliquat est repris au passage suivant. */
const TRACKS_PER_PASS = 8;

export type SyncReport = {
  /** Séances RÉELLEMENT nouvelles (les mises à jour ne comptent pas : la synchro
   *  rafraîchit les derniers jours à chaque passage, ce qui produirait un « du neuf »
   *  permanent et ferait republier le plan en boucle). */
  fresh: number;
  replanned: boolean;
  /** Pourquoi on n'a PAS republié — jamais un silence : c'est ce silence qui a masqué
   *  pendant des mois le fait que ce chemin n'enregistrait rien. */
  skipped: "rien de neuf" | "republié il y a moins de 10 min" | "erreur" | null;
  tracks: { imported: number; withoutGps: number; failed: number; remaining: number };
  /** Écritures refusées par la base à ce passage — journalisées dans `error_logs` — et
   *  incidents passagers, que le passage suivant reprend (comptés, pas journalisés). */
  refus: number;
  passagers: number;
  error?: string;
  /** Le statut HTTP d'intervals.icu quand il y en a un : c'est lui qui dit si réessayer a un
   *  sens (429, 503…) ou non (401, 403 : accès retiré), pas le texte. */
  status?: number | null;
};

export type Synchro = {
  fresh: number;
  refus: number;
  passagers: number;
  error?: string;
  /** Statut HTTP d'intervals.icu quand c'est lui qui a refusé ; `null` pour une coupure réseau. */
  status?: number | null;
};

/**
 * PREMIÈRE MOITIÉ de la chaîne : importer, puis journaliser les refus d'écriture sous le nom
 * de la route appelante (`canal`), celle que /admin › Bugs affiche.
 *
 * L'alerte d'intervals.icu (webhook) n'attend QU'ELLE : son issue décide de la réponse
 * (une alerte non acquittée est renvoyée), et elle doit tenir en quelques secondes. La
 * seconde moitié part après la réponse.
 *
 * Ne lève jamais : une coupure réseau devient une erreur sans statut, que
 * `estErreurTransitoire` reconnaît comme passagère.
 */
export async function synchroniser(
  admin: SupabaseClient,
  opts: { userId: string; athleteId: string; apiKey: string; days?: number; canal: CanalSynchro },
): Promise<Synchro> {
  try {
    const { synced, error, status, failures } = await syncIntervalsForUser(admin, opts);
    if (error) return { fresh: 0, refus: 0, passagers: 0, error, status: status ?? null };
    // Les refus d'écriture partent au journal AVANT la suite : rien de ce qui vient après
    // (traces, replanification) ne doit pouvoir les emporter.
    const { refus, passagers } = await journaliserRefus(admin, { userId: opts.userId, canal: opts.canal, failures });
    return { fresh: synced, refus, passagers };
  } catch (e) {
    return { fresh: 0, refus: 0, passagers: 0, error: e instanceof Error ? e.message : String(e), status: null };
  }
}

/** Importe les traces GPS manquantes. Best-effort : jamais bloquant. */
export async function importTracksBestEffort(
  admin: SupabaseClient,
  opts: { userId: string; apiKey: string; max?: number },
): Promise<SyncReport["tracks"]> {
  try {
    const { importMissingTracks } = await import("./tracks");
    return await importMissingTracks(admin, { userId: opts.userId, apiKey: opts.apiKey, max: opts.max ?? TRACKS_PER_PASS });
  } catch (e) {
    // Jamais bloquant, mais plus muet (17/12/2026) : une ligne par jour et par compte.
    await journaliserEchecUneFois(admin, { source: "traces", userId: opts.userId, message: `Import des traces en exception : ${causeStable(e)}` });
    return { imported: 0, withoutGps: 0, failed: 0, remaining: 0 };
  }
}

/**
 * Republie le plan SI et SEULEMENT SI une séance inédite vient d'arriver, et pas plus
 * d'une fois par tranche de 10 minutes.
 *
 * Le garde-fou lit l'horodatage du dernier passage du coach (`auto_coach_state.at`) :
 * c'est la même source que celle affichée à l'athlète, donc les deux ne peuvent pas
 * diverger.
 */
export async function replanIfFresh(
  admin: SupabaseClient,
  opts: { userId: string; athleteId?: string | null; apiKey?: string | null; fresh: number },
): Promise<{ replanned: boolean; skipped: SyncReport["skipped"]; emailed?: boolean; emailSkipped?: string }> {
  if (opts.fresh <= 0) return { replanned: false, skipped: "rien de neuf" };
  try {
    const { data: st, error: eSt } = await admin.from("notifications").select("data")
      .eq("user_id", opts.userId).eq("type", "auto_coach_state").maybeSingle();
    // ⚠️ L'HORODATAGE ILLISIBLE N'EST PAS « JAMAIS REPUBLIÉ » (17/12/2026). L'`error` n'était
    // pas lu : `lastAt` manquait, le garde des 10 minutes sautait, et des alertes rapprochées
    // replanifiaient (et poussaient à la montre) à chaque passage. Comme `objective.ts` : on ne
    // replanifie pas sur une lecture en panne ; le passage de nuit reconstruit le plan.
    if (eSt) {
      await journaliserEchecUneFois(admin, { source: "coach-auto", userId: opts.userId, message: `Dernier passage du coach illisible, replanification remise : ${eSt.code ?? "?"} ${causeStable(eSt)}` });
      return { replanned: false, skipped: "erreur" };
    }
    const lastAt = (st?.data as { at?: string } | null)?.at;
    if (lastAt && Date.now() - new Date(lastAt).getTime() <= REPLAN_MIN_INTERVAL_MS) {
      return { replanned: false, skipped: "republié il y a moins de 10 min" };
    }
    const { autoCoachForUser } = await import("@/lib/ai/autoCoach");
    // `notify` : on n'arrive ici QUE parce qu'une séance inédite vient d'être importée.
    // C'est exactement le moment où l'athlète attend une nouvelle — et le seul. Le filet
    // de nuit, lui, appelle `autoCoachForUser` sans ce drapeau.
    const r = await autoCoachForUser(admin, { userId: opts.userId, athleteId: opts.athleteId, apiKey: opts.apiKey, notify: true });
    return { replanned: !!r.processed, skipped: r.processed ? null : "erreur", emailed: r.emailed, emailSkipped: r.emailSkipped };
  } catch (e) {
    // Le plan sera de toute façon recalculé au passage suivant : on ne fait pas échouer
    // la synchronisation pour une replanification. Mais l'exception va au journal.
    await journaliserEchecUneFois(admin, { source: "coach-auto", userId: opts.userId, message: `Replanification après une séance en exception : ${causeStable(e)}` });
    return { replanned: false, skipped: "erreur" };
  }
}

/**
 * SECONDE MOITIÉ : traces GPS manquantes, puis replanification si une séance inédite est
 * arrivée. Ni l'une ni l'autre ne lève (best-effort, garde-fou des 10 minutes).
 */
export async function poursuivre(
  admin: SupabaseClient,
  opts: { userId: string; athleteId: string; apiKey: string },
  fresh: number,
): Promise<Pick<SyncReport, "tracks" | "replanned" | "skipped">> {
  const tracks = await importTracksBestEffort(admin, { userId: opts.userId, apiKey: opts.apiKey });
  const { replanned, skipped } = await replanIfFresh(admin, {
    userId: opts.userId, athleteId: opts.athleteId, apiKey: opts.apiKey, fresh,
  });
  return { tracks, replanned, skipped };
}

/**
 * Chaîne complète, côté SERVEUR (client admin) : c'est celle du balayage périodique,
 * le seul chemin qui fonctionne quand l'athlète n'ouvre pas l'application.
 */
export async function syncAndCoachForUser(
  admin: SupabaseClient,
  opts: { userId: string; athleteId: string; apiKey: string; days?: number },
): Promise<SyncReport> {
  const s = await synchroniser(admin, { ...opts, canal: "cron" });
  if (s.error) {
    return { fresh: 0, replanned: false, skipped: "erreur", tracks: { imported: 0, withoutGps: 0, failed: 0, remaining: 0 }, refus: 0, passagers: 0, error: s.error, status: s.status ?? null };
  }
  const suite = await poursuivre(admin, opts, s.fresh);
  return { fresh: s.fresh, ...suite, refus: s.refus, passagers: s.passagers };
}

/**
 * Quels athlètes traiter à ce passage.
 *
 * intervals.icu limite le débit à ~200 requêtes : un balayage toutes les 10 minutes ne
 * peut pas réveiller tout le monde à chaque fois dès que la base grossit. On découpe la
 * liste en tranches et on en traite une par passage — SANS curseur en base, donc sans
 * état à corrompre : la tranche se déduit de l'horloge. Tout le monde est vu au moins
 * une fois par heure tant qu'il y a moins de `perPass × 6` athlètes.
 *
 * Trier par identifiant garantit un ordre stable : sans cela, deux passages pourraient
 * traiter deux fois le même athlète et jamais un autre.
 */
export function shardForPass<T extends { id: string }>(
  athletes: T[],
  opts: { perPass: number; everyMinutes: number; now?: number },
): { batch: T[]; shard: number; shards: number } {
  const sorted = [...athletes].sort((a, b) => a.id.localeCompare(b.id));
  const perPass = Math.max(1, opts.perPass);
  const shards = Math.max(1, Math.ceil(sorted.length / perPass));
  const minutes = Math.floor((opts.now ?? Date.now()) / 60_000);
  const shard = Math.floor(minutes / Math.max(1, opts.everyMinutes)) % shards;
  return { batch: sorted.slice(shard * perPass, shard * perPass + perPass), shard, shards };
}
