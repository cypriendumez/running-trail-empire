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
import { placeSeule } from "@/lib/coach/placeSeule";
import { aujourdhui, fuseauOuDefaut } from "@/lib/time/fuseau";
import { porteeNuitTardive } from "@/lib/coach/recuperation";
import { heureDe } from "@/lib/coach/alertesCoach";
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
 * Garmin en direct (25/12/2026). `nuitRecue` : le jour dont le sommeil ou la VFC vient de CHANGER en base. Garmin envoie
 * les deux séparément et les corrige : chaque changement revoit la journée, sans attendre 10 minutes. Pas de boucle :
 * `rangerSante` ne le signale que si la valeur diffère de celle déjà là.
 */
type RecalageDirect = { nuitRecue?: string | null };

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
  opts: { userId: string; athleteId?: string | null; apiKey?: string | null; fresh: number } & RecalageDirect,
): Promise<{ replanned: boolean; skipped: SyncReport["skipped"]; emailed?: boolean; emailSkipped?: string }> {
  if (opts.fresh <= 0) return replanSiNuitArrivee(admin, opts);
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
    const r = await autoCoachForUser(admin, { userId: opts.userId, athleteId: opts.athleteId, apiKey: opts.apiKey, notify: true, alertes: true });
    return { replanned: !!r.processed, skipped: r.processed ? null : "erreur", emailed: r.emailed, emailSkipped: r.emailSkipped };
  } catch (e) {
    // Le plan sera de toute façon recalculé au passage suivant : on ne fait pas échouer
    // la synchronisation pour une replanification. Mais l'exception va au journal.
    await journaliserEchecUneFois(admin, { source: "coach-auto", userId: opts.userId, message: `Replanification après une séance en exception : ${causeStable(e)}` });
    return { replanned: false, skipped: "erreur" };
  }
}

/**
 * LE PLAN DU MATIN (Premium et essai, 21/12/2026). Le passage de nuit bâtit la journée vers 5 h,
 * mais la VFC et le sommeil de la nuit n'arrivent souvent qu'à 9 h-10 h : la séance du jour était
 * décidée sur la nuit d'avant, et rien ne la recalait sans une nouvelle séance importée.
 *
 * `autoCoachForUser` note dans son état `nuitAttendue` (le jour dont il n'avait ni VFC ni sommeil,
 * plan complet, rien encore couru ce jour-là). Dès qu'une mesure de cette nuit est en base, on
 * replanifie UNE fois : le passage réécrit l'état sans `nuitAttendue`, donc pas de boucle. Une
 * lecture en panne ne replanifie pas (le jour 0 reste tel quel) et se journalise.
 */
export async function replanSiNuitArrivee(
  admin: SupabaseClient,
  opts: { userId: string; athleteId?: string | null; apiKey?: string | null; maintenant?: Date } & RecalageDirect,
): Promise<{ replanned: boolean; skipped: SyncReport["skipped"]; emailed?: boolean; emailSkipped?: string }> {
  try {
    const { data: st, error: eSt } = await admin.from("notifications").select("id, data")
      .eq("user_id", opts.userId).eq("type", "auto_coach_state").maybeSingle();
    if (eSt) {
      await journaliserEchecUneFois(admin, { source: "coach-auto", userId: opts.userId, message: `Dernier passage du coach illisible, plan du matin remis : ${eSt.code ?? "?"} ${causeStable(eSt)}` });
      return { replanned: false, skipped: "erreur" };
    }
    const etat = (st?.data ?? null) as { at?: string; premium?: unknown; nuitAttendue?: unknown; jourPlan?: unknown; fuseau?: unknown } | null;
    // La séance changée pendant les heures calmes s'annonce ici, si ce passage ne refait pas le plan
    // (s'il le refait, `alertesDuCoach` s'en charge). Elle ne lève pas et ne change pas l'issue.
    const sansRecalage = async (skipped: SyncReport["skipped"]) => {
      if ((etat as { seanceEnAttente?: unknown } | null)?.seanceEnAttente) {
        const { envoyerSeanceEnAttente } = await import("@/lib/coach/alertesCoach");
        await envoyerSeanceEnAttente(admin, { userId: opts.userId, ligneId: (st as { id: string }).id, etat, maintenant });
      }
      return { replanned: false, skipped };
    };
    // Premium et essai seulement ; et la nuit d'AUJOURD'HUI, chez le coureur. Deux cas :
    //  · `nuitAttendue` : le plan d'aujourd'hui a été bâti sans elle (passage de nuit vers 5 h à Paris) ;
    //  · `jourPlan` dépassé : à l'ouest de Paris, ce passage tombe la VEILLE au soir (23 h 30 aux
    //    Antilles) ; aucun plan n'a encore été décidé pour aujourd'hui, la nuit qui arrive le déclenche.
    const maintenant = opts.maintenant ?? new Date();
    const jour = aujourdhui(fuseauOuDefaut(etat?.fuseau), maintenant);
    const marque = etat?.nuitAttendue === jour ? "nuitAttendue" as const
      : typeof etat?.jourPlan === "string" && etat.jourPlan < jour ? "jourPlan" as const : null;
    const recue = opts.nuitRecue === jour;
    if ((!marque && !recue) || etat?.premium !== true) return await sansRecalage("rien de neuf");
    // Après 20 h chez lui, aujourd'hui ne bouge plus : la nuit comptera dans les trois dernières, demain.
    if (porteeNuitTardive(heureDe(maintenant, fuseauOuDefaut(etat?.fuseau))) === "demain") return await sansRecalage("rien de neuf");
    if (!recue && etat.at && maintenant.getTime() - new Date(etat.at).getTime() <= REPLAN_MIN_INTERVAL_MS) {
      return await sansRecalage("republié il y a moins de 10 min");
    }
    const [vfc, nuit] = await Promise.all([
      admin.from("hrv_data").select("date").eq("user_id", opts.userId).eq("date", jour).limit(1),
      admin.from("sleep_data").select("date").eq("user_id", opts.userId).eq("date", jour).limit(1),
    ]);
    const ePanne = vfc.error ?? nuit.error;
    if (ePanne) {
      await journaliserEchecUneFois(admin, { source: "coach-auto", userId: opts.userId, message: `Nuit illisible, plan du matin remis : ${ePanne.code ?? "?"} ${causeStable(ePanne)}` });
      return { replanned: false, skipped: "erreur" };
    }
    if (!(vfc.data?.length || nuit.data?.length)) return await sansRecalage("rien de neuf");
    // ⚠️ UNE SEULE TENTATIVE PAR NUIT (relecture du 21/12/2026). `nuitAttendue` n'était effacée que
    // si le coach réécrivait l'état ; un passage sans écriture (essai expiré dans la journée, contexte
    // illisible) laissait la marque, et chaque synchro (toutes les 2 min) rebâtissait un contexte
    // complet. On retire donc la marque AVANT d'appeler le coach ; si on ne peut pas l'écrire, on n'appelle pas.
    // ⚠️ RÉSERVATION ATOMIQUE (relecture du 21/12/2026) : l'écriture n'aboutit que si la marque est
    // ENCORE là. Deux synchros simultanées ne recalent donc pas deux fois, et un état réécrit entre-temps
    // par un autre passage (qui n'a plus la marque) n'est pas écrasé par cette copie plus ancienne.
    const sansMarque: Record<string, unknown> = { ...(st!.data as Record<string, unknown>), jourPlan: jour };
    delete sansMarque.nuitAttendue;
    const { data: reserve, error: eMarque } = marque ? await admin.from("notifications").update({ data: sansMarque })
      .eq("id", (st as { id: string }).id).eq(`data->>${marque}`, String(etat[marque])).select("id") : { data: [{}], error: null };
    if (!eMarque && !reserve?.length && !recue) return { replanned: false, skipped: "rien de neuf" };
    if (eMarque) {
      await journaliserEchecUneFois(admin, { source: "coach-auto", userId: opts.userId, message: `Plan du matin non marqué, recalage remis : ${eMarque.code ?? "?"} ${causeStable(eMarque)}` });
      return { replanned: false, skipped: "erreur" };
    }
    const { autoCoachForUser } = await import("@/lib/ai/autoCoach");
    // Sans e-mail : la nuit n'est pas une nouvelle séance. Le calendrier dit pourquoi la journée a bougé.
    const r = await autoCoachForUser(admin, { userId: opts.userId, athleteId: opts.athleteId, apiKey: opts.apiKey, parLaNuit: true, alertes: true });
    return { replanned: !!r.processed, skipped: r.processed ? null : "erreur" };
  } catch (e) {
    await journaliserEchecUneFois(admin, { source: "coach-auto", userId: opts.userId, message: `Plan du matin en exception : ${causeStable(e)}` });
    return { replanned: false, skipped: "erreur" };
  }
}

const REMIS: ReadonlySet<SyncReport["skipped"]> = new Set(["erreur", "republié il y a moins de 10 min"]);

/** Un recalage pris depuis plus longtemps que ça est mort avec sa fonction (coupée à 60 s) : un autre peut le reprendre. */
const RECALAGE_MORT_MS = 2 * 60_000;
type Marque = { a_recaler_depuis: string | null; a_recaler_seance: boolean; a_recaler_nuit: string | null };
const MARQUE = "a_recaler_depuis, a_recaler_seance, a_recaler_nuit";

/**
 * Refait le plan d'un coureur Garmin tant que sa marque (`garmin_liaisons.a_recaler_*`) est là.
 *  · UN SEUL PASSAGE À LA FOIS (`recalage_pris_le`) : deux coachs en même temps doubleraient le calendrier ;
 *  · la marque ne s'efface qu'une fois le plan refait, et seulement si elle n'a pas changé : une nuit arrivée PENDANT le
 *    calcul la renouvelle, et le passage en cours recommence une fois. Elle rend la place dans la MÊME écriture ;
 *  · plan remis (10 minutes, panne) : la marque reste, `passageGarmin` reviendra.
 */
export async function recalerApresGarmin(admin: SupabaseClient, userId: string, o: { seance?: typeof replanIfFresh; nuit?: typeof replanSiNuitArrivee } = {}): Promise<boolean> {
  const surSeance = o.seance ?? replanIfFresh, surNuit = o.nuit ?? replanSiNuitArrivee;
  const journal = (quoi: string, e: { code?: string | null; message: string }) => journaliserEchecUneFois(admin, { source: "garmin-alertes", userId, message: `${quoi} : ${e.code ?? "?"} ${causeStable(e)}` });
  const prisLe = new Date().toISOString();
  const { data: prise, error: ePrise } = await admin.from("garmin_liaisons").update({ recalage_pris_le: prisLe }).eq("user_id", userId).not("a_recaler_depuis", "is", null)
    .or(`recalage_pris_le.is.null,recalage_pris_le.lt."${new Date(Date.now() - RECALAGE_MORT_MS).toISOString()}"`).select(MARQUE);
  if (ePrise) { await journal("Plan à revoir illisible", ePrise); return false; }
  // Rien à revoir, ou un autre passage s'en occupe : il verra que la marque a changé.
  let m = (prise as Marque[] | null)?.[0] ?? null, refait = false, rendue = false;
  if (!m) return false;
  try {
    for (let tour = 0; tour < 2 && m?.a_recaler_depuis; tour++) {
      const { a_recaler_seance: parSeance, a_recaler_nuit: parNuit }: Marque = m;
      const p = await placeSeule(admin, userId, "plan", async () => {
        const seance = parSeance ? await surSeance(admin, { userId, fresh: 1 }) : null;
        return { seance, nuit: !seance?.replanned && parNuit ? await surNuit(admin, { userId, nuitRecue: String(parNuit).slice(0, 10) }) : null };
      });
      // Un plan se construit déjà pour ce coureur (Hammerhead) : la marque reste, `passageGarmin` reviendra.
      if (!p.pris) break;
      const { seance, nuit } = p.r;
      refait = refait || seance?.replanned === true || nuit?.replanned === true;
      if (REMIS.has(seance?.skipped ?? null) || REMIS.has(nuit?.skipped ?? null)) break;
      const { data: efface, error: eEfface } = await admin.from("garmin_liaisons").update({ a_recaler_depuis: null, a_recaler_seance: false, a_recaler_nuit: null, recalage_pris_le: null })
        .eq("user_id", userId).eq("a_recaler_depuis", m.a_recaler_depuis).select("user_id");
      if (eEfface) { await journal("Plan revu, marque non effacée", eEfface); break; }
      if (efface?.length) { rendue = true; break; }
      const { data: relue, error: eRelue } = await admin.from("garmin_liaisons").select(MARQUE).eq("user_id", userId).maybeSingle();
      if (eRelue) { await journal("Plan à revoir illisible", eRelue); break; }
      m = relue as Marque | null;
    }
  } finally {
    if (!rendue) {
      const { error } = await admin.from("garmin_liaisons").update({ recalage_pris_le: null }).eq("user_id", userId).eq("recalage_pris_le", prisLe);
      if (error) await journal("Recalage non rendu", error);
    }
  }
  return refait;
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
