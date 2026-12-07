// ─────────────────────────────────────────────────────────────────────────────
//  POINTS D'ACTIONS DE LA LIGUE (07/12/2026, demande de Cyprien)
//
//  Courir reste le cœur du score (`weeklyScore`). On y ajoute des points pour ce qui fait
//  revenir dans l'application et sert l'entraînement : suivre son plan (REPOS COMPRIS : la
//  ligue ne pousse plus à courir un jour de repos), dire son ressenti, créer un parcours,
//  partager une séance, encourager les autres, suivre un coureur, donner son avis.
//
//  ⚠️ CHAQUE ACTION EST LUE DANS UNE TABLE QUE L'APPLICATION ÉCRIT VRAIMENT (vérifié en base
//  et dans le code le 07/12/2026). Partager un parcours avec la communauté et noter un
//  parcours ont une route d'API mais AUCUN écran : ils ne rapportent rien tant qu'on ne peut
//  pas les faire.
//
//  Garde-fous : un maximum par action et par semaine, et un plafond hebdomadaire de toutes
//  les actions réunies, pour que la ligue reste une ligue de course.
// ─────────────────────────────────────────────────────────────────────────────
import type { SupabaseClient } from "@supabase/supabase-js";
import { oneSessionPerSlot, slotKey } from "@/lib/coach/sessions";
import { computeStreak, coursesDeLObjectif, type StreakWorkout, type StreakPrescription } from "@/lib/streak/compute";
import { jourCivil, FUSEAU_DEFAUT } from "@/lib/time/fuseau";
import { plusRecentParCoureur } from "@/lib/coach/objectifRecent";

export type CleAction = "plan" | "ressenti" | "parcours" | "publication" | "encouragement" | "ami" | "avisAppli";

/** Points par action, et nombre d'actions comptées au plus par semaine. */
export const BAREME: Record<CleAction, { pts: number; max: number }> = {
  plan: { pts: 3, max: 7 },          // jour en accord avec le plan : séance faite OU repos respecté
  ressenti: { pts: 2, max: 7 },      // ressenti d'une VRAIE séance du coureur, un par jour
  parcours: { pts: 10, max: 2 },     // parcours créé d'au moins 1 km
  publication: { pts: 3, max: 3 },   // séance publiée au Club
  encouragement: { pts: 1, max: 5 }, // bravo ou commentaire sur la séance d'un AUTRE
  ami: { pts: 2, max: 3 },           // suivre un coureur (chacun une seule fois)
  avisAppli: { pts: 20, max: 1 },    // avis sur Pacevo : une fois (la semaine où il est écrit)
};

/** Toutes actions réunies, une semaine ne rapporte pas plus que ça. */
export const PLAFOND_ACTIONS = 40;

export const ORDRE_ACTIONS: CleAction[] = ["plan", "ressenti", "parcours", "publication", "encouragement", "ami", "avisAppli"];

/** Actions dont on ne compte qu'UNE par jour (deux ressentis le même jour = un). */
const UNE_PAR_JOUR: ReadonlySet<CleAction> = new Set(["plan", "ressenti"]);

export type Action = { cle: CleAction; jour: string };

export type PointsActions = {
  lignes: { cle: CleAction; n: number; pts: number }[];
  /** Somme avant plafond. */
  brut: number;
  /** Ce qui entre dans le score : `min(brut, PLAFOND_ACTIONS)`. */
  total: number;
};

function decaler(iso: string, jours: number): string {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + jours);
  return d.toISOString().slice(0, 10);
}

/** Les points d'actions de la semaine qui commence le lundi `debut` (AAAA-MM-JJ). */
export function pointsDesActions(actions: readonly Action[], debut: string): PointsActions {
  const fin = decaler(debut, 7);
  const compte = new Map<CleAction, Set<string> | number>();
  for (const a of actions) {
    const j = String(a.jour).slice(0, 10);
    if (j < debut || j >= fin || !(a.cle in BAREME)) continue;
    if (UNE_PAR_JOUR.has(a.cle)) {
      const s = (compte.get(a.cle) as Set<string> | undefined) ?? new Set<string>();
      s.add(j); compte.set(a.cle, s);
    } else compte.set(a.cle, ((compte.get(a.cle) as number | undefined) ?? 0) + 1);
  }
  const lignes = ORDRE_ACTIONS.flatMap((cle) => {
    const c = compte.get(cle);
    const brut = c instanceof Set ? c.size : c ?? 0;
    const n = Math.min(brut, BAREME[cle].max);
    return n > 0 ? [{ cle, n, pts: n * BAREME[cle].pts }] : [];
  });
  const brut = lignes.reduce((a, l) => a + l.pts, 0);
  return { lignes, brut, total: Math.min(brut, PLAFOND_ACTIONS) };
}

type Ligne = Record<string, unknown>;

/**
 * Lit les actions de `ids` depuis le jour `depuis` (inclus), jusqu'à `aujourdhui`.
 * Les actions horodatées (`created_at`, UTC) sont rangées au jour civil du fuseau `tz` : sans
 * ça, une séance publiée lundi à 0 h 30 à Paris tombait dans la semaine précédente.
 * `null` si UNE lecture échoue : des points manquants feraient redescendre des coureurs,
 * on ne calcule rien plutôt que faux (même règle que les séances dans `runLeagueUpdate`).
 */
export async function lireActions(
  admin: SupabaseClient, ids: readonly string[], depuis: string, aujourdhui: string, tz: string = FUSEAU_DEFAUT,
): Promise<{ actions: Map<string, Action[]>; erreur: string | null }> {
  const actions = new Map<string, Action[]>(ids.map((id) => [id, []]));
  if (!ids.length) return { actions, erreur: null };
  /** `jour` : un jour civil « AAAA-MM-JJ » tel quel. Jamais un jour à venir. */
  const ajoute = (id: unknown, cle: CleAction, jour: unknown) => {
    const j = String(jour ?? "").slice(0, 10);
    const l = actions.get(String(id));
    if (l && /^\d{4}-\d{2}-\d{2}$/.test(j) && j <= aujourdhui) l.push({ cle, jour: j });
  };
  /** `ts` : un horodatage, rangé au jour civil du coureur. */
  const ajouteTs = (id: unknown, cle: CleAction, ts: unknown) => ajoute(id, cle, ts ? jourCivil(String(ts), tz) : "");
  const depuisTs = `${depuis}T00:00:00Z`;

  /** Toutes les lignes d'une lecture, page par page (PostgREST tronque à 1000 SANS erreur). */
  async function toutes(nom: string, lire: (de: number, a: number) => PromiseLike<{ data: unknown; error: { message: string } | null }>): Promise<Ligne[] | string> {
    const out: Ligne[] = [];
    for (let page = 0; ; page++) {
      const { data, error } = await lire(page * 1000, page * 1000 + 999);
      if (error) return `${nom}: ${error.message}`;
      const lignes = (data ?? []) as Ligne[];
      out.push(...lignes);
      if (lignes.length < 1000) return out;
    }
  }

  const lectures = await Promise.all([
    toutes("ressentis", (a, b) => admin.from("notifications").select("id, user_id, created_at, data").in("user_id", ids).eq("type", "session_feedback").gte("created_at", decaler(depuis, -2) + "T00:00:00Z").order("id").range(a, b)),
    toutes("parcours", (a, b) => admin.from("user_routes").select("id, user_id, created_at, distance_km").in("user_id", ids).gte("created_at", depuisTs).order("id").range(a, b)),
    toutes("publications", (a, b) => admin.from("activity_posts").select("id, user_id, created_at, body, photo_urls").in("user_id", ids).gte("created_at", depuisTs).order("id").range(a, b)),
    toutes("bravos", (a, b) => admin.from("post_kudos").select("post_id, user_id, created_at, post:activity_posts!post_kudos_post_id_fkey(user_id)").in("user_id", ids).gte("created_at", depuisTs).order("post_id").order("user_id").range(a, b)),
    toutes("commentaires", (a, b) => admin.from("post_comments").select("id, user_id, created_at, post:activity_posts!post_comments_post_id_fkey(user_id)").in("user_id", ids).gte("created_at", depuisTs).order("id").range(a, b)),
    toutes("suivis", (a, b) => admin.from("follows").select("follower_id, following_id, created_at").in("follower_id", ids).eq("status", "accepted").gte("created_at", depuisTs).order("follower_id").order("following_id").range(a, b)),
    toutes("avis", (a, b) => admin.from("notifications").select("id, user_id, created_at").in("user_id", ids).eq("type", "avis").gte("created_at", depuisTs).order("id").range(a, b)),
    // Pour les jours en accord avec le plan : prescriptions (la plus récente d'abord), objectif,
    // et TOUTES les activités (vélo compris) avec 28 jours d'historique pour la charge.
    toutes("plan", (a, b) => admin.from("notifications").select("id, user_id, created_at, data").in("user_id", ids).eq("type", "coach_session").gte("data->>date", depuis).order("created_at", { ascending: false }).order("id").range(a, b)),
    toutes("objectifs", (a, b) => admin.from("notifications").select("id, user_id, created_at, data").in("user_id", ids).eq("type", "race_objective").order("created_at", { ascending: false }).order("id").range(a, b)),
    toutes("activites", (a, b) => admin.from("workouts").select("id, user_id, date, sport, type, duration_seconds, distance_km, tss, training_effect").in("user_id", ids).gte("date", decaler(depuis, -28)).order("id").range(a, b)),
  ]);
  const panne = lectures.find((l): l is string => typeof l === "string");
  if (panne) return { actions, erreur: panne };
  const [ressentis, parcours, publications, bravos, commentaires, suivis, avis, plan, objectifs, activites] = lectures as Ligne[][];

  const donnees = (r: Ligne) => (r.data ?? {}) as Record<string, unknown>;
  // Un ressenti ne compte que s'il porte sur une VRAIE séance du coureur : `/api/feedback`
  // accepte une date seule, et sept ressentis inventés rapportaient 14 points sans courir.
  // Il se range au jour de LA SÉANCE (lu chez nous), pas à la date envoyée par le navigateur.
  const seancesDe = new Map(activites.map((w) => [`${w.user_id}|${w.id}`, w.date]));
  const ressentisVrais: Ligne[] = [];
  for (const r of ressentis) {
    const d = donnees(r);
    const jourSeance = d.workout_id ? seancesDe.get(`${r.user_id}|${d.workout_id}`) : undefined;
    if (!jourSeance) continue;
    ajoute(r.user_id, "ressenti", jourSeance);
    ressentisVrais.push({ ...r, data: { ...d, date: jourSeance } });
  }
  // Un tracé de quelques mètres n'est pas un parcours.
  for (const r of parcours) if (Number(r.distance_km) >= 1) ajouteTs(r.user_id, "parcours", r.created_at);
  // Depuis le 07/12/2026, chaque séance est partagée d'office et reçoit une ligne
  // `activity_posts` VIDE au premier like : seule une publication écrite (un mot ou une photo)
  // est une action du coureur. Sinon, être aimé rapporterait des points de publication.
  for (const r of publications) {
    const ecrite = String(r.body ?? "").trim() !== "" || (Array.isArray(r.photo_urls) && r.photo_urls.length > 0);
    if (ecrite) ajouteTs(r.user_id, "publication", r.created_at);
  }
  // Encourager, c'est encourager un AUTRE : se féliciter soi-même ne rapporte rien.
  for (const r of [...bravos, ...commentaires]) {
    const auteur = (r.post as { user_id?: string } | null)?.user_id;
    if (auteur && auteur !== r.user_id) ajouteTs(r.user_id, "encouragement", r.created_at);
  }
  // Seuls les suivis ACCEPTÉS (une demande à un compte privé en attente ne compte pas).
  // Une paire suiveur → suivi ne compte qu'une fois. Ne plus suivre SUPPRIME la ligne
  // (`/api/social/follow`) : les points d'un suivi retiré disparaissent avec lui.
  const dejaSuivis = new Set<string>();
  for (const r of suivis) {
    const k = `${r.follower_id}|${r.following_id}`;
    if (r.following_id === r.follower_id || dejaSuivis.has(k)) continue;
    dejaSuivis.add(k);
    ajouteTs(r.follower_id, "ami", r.created_at);
  }
  for (const r of avis) ajouteTs(r.user_id, "avisAppli", r.created_at);

  // Jours en accord avec le plan : la MÊME règle que la série du tableau de bord (`computeStreak`).
  const parUser = <T,>(lignes: Ligne[], cle = "user_id") => {
    const m = new Map<string, T[]>();
    for (const r of lignes) { const k = String(r[cle]); m.set(k, [...(m.get(k) ?? []), r as T]); }
    return m;
  };
  const planPar = parUser<Ligne>(plan), objPar = new Map(plusRecentParCoureur(objectifs as (Ligne & { user_id: string; created_at: string })[]).map((r) => [String(r.user_id), r])), actPar = parUser<StreakWorkout>(activites), resPar = parUser<Ligne>(ressentisVrais);
  for (const id of ids) {
    const prescriptions = oneSessionPerSlot(planPar.get(id) ?? [], (r) => slotKey(donnees(r) as { date?: unknown; moment?: unknown })).map((r) => donnees(r) as StreakPrescription);
    if (!prescriptions.length) continue;
    // ⚠️ Seules les douleurs déclarées sur une VRAIE séance « protègent » un jour de plan ici :
    // `/api/feedback` accepte une douleur à n'importe quelle date, sans séance, et trois envois
    // couvraient une semaine (21 points sans courir). La série du tableau de bord, elle, les
    // garde toutes : elle ne rapporte rien.
    const serie = computeStreak({
      workouts: actPar.get(id) ?? [],
      prescriptions,
      feedbacks: (resPar.get(id) ?? []).map((r) => donnees(r) as { date?: unknown; pain?: unknown }),
      courses: coursesDeLObjectif((objPar.get(id) ? donnees(objPar.get(id)!) : null) as Parameters<typeof coursesDeLObjectif>[0]),
      today: aujourdhui,
    });
    // « Protégé » compte aussi : ne pas courir avec une douleur déclarée était le bon choix.
    for (const d of serie.days) if (d.date >= depuis && (d.verdict === "tenu" || d.verdict === "protege")) ajoute(id, "plan", d.date);
  }
  return { actions, erreur: null };
}
