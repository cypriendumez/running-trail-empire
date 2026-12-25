/**
 * LES SÉANCES D'UN COUREUR WAHOO : lecture, rangement, plan à revoir.
 *
 * Deux entrées, un seul chemin (`synchroniserWahoo`) : l'alerte (« une séance vient d'arriver ») et la lecture des 30
 * derniers jours (bouton, passage périodique), qui rattrape toute alerte manquée. L'alerte ne sert que de SIGNAL : elle
 * n'est pas signée, les chiffres sont donc toujours relus chez Wahoo avec l'accès du coureur.
 *
 * Supabase RETOURNE ses erreurs : chacune est lue.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import type { replanIfFresh } from "@/lib/intervals/syncAndCoach";
import { PREFIXE_WAHOO } from "@/lib/intervals/workoutRow";
import { causeStable, journaliserEchecUneFois } from "@/lib/journal/echecServeur";
import { fuseauDuCoureur } from "@/lib/time/fuseauCoureur";
import { rangerSeances } from "@/lib/watch/rangerSeances";
import { recalerApres, recevablePour } from "@/lib/watch/recalerApres";
import { finirEffacement } from "./effacement";
import { appel, aRenouveler, idWahoo, occupe, renouveler, type Configuration } from "./oauth";
import { aGarder, ligneSeance, type SeanceWahoo } from "./seances";

export type LiaisonWahoo = {
  user_id: string; wahoo_user_id: string; jeton: string; jeton_expire_le: string; renouvellement: string; reliee_le: string;
  derniere_synchro: string | null; acces_perdu_le: string | null; a_recaler_depuis: string | null; a_effacer_depuis: string | null;
};
const COLONNES = "user_id, wahoo_user_id, jeton, jeton_expire_le, renouvellement, reliee_le, derniere_synchro, acces_perdu_le, a_recaler_depuis, a_effacer_depuis";
export const ESPACE_MANUEL_MS = 60_000;
const JOURS_LUS = 30, PAR_PAGE = 50, PAGES_MAX = 6;
/** L'heure de Wahoo et la nôtre peuvent différer : on relit une heure de plus. */
const RECOUVREMENT_MS = 3600_000;
/** Accès retiré chez Wahoo : une semaine pour relier à nouveau, puis ses séances s'effacent (contrat d'API). L'écran le dit. */
export const DELAI_EFFACEMENT_MS = 7 * 86_400_000;

type Erreur = { code?: string | null; message: string };
const cause = (e: Erreur) => `${e.code ?? "?"} ${causeStable(e)}`;
/** Table pas encore créée : ce n'est pas une panne, la fonction n'est pas ouverte. */
const tableAbsente = (e: Erreur) => e.code === "42P01" || e.code === "PGRST205";
const MARQUE = { table: "wahoo_liaisons", nom: "Wahoo", source: "wahoo" } as const;
export const recevable = (admin: SupabaseClient, userId: string) => recevablePour(admin, userId, MARQUE);
export const recalerApresWahoo = (admin: SupabaseClient, userId: string, o: { replan?: typeof replanIfFresh } = {}) => recalerApres(admin, userId, MARQUE, o);
const journal = (admin: SupabaseClient, userId: string | null, message: string) => journaliserEchecUneFois(admin, { source: "wahoo", userId, message });

export type LectureLiaison = { etat: "reliee"; liaison: LiaisonWahoo } | { etat: "aucune" } | { etat: "fermee" } | { etat: "illisible"; cause: string };
/** Une liaison en cours d'effacement n'est plus une liaison : le passage périodique finit le travail. */
export async function lireLiaison(admin: SupabaseClient, valeur: string, colonne: "user_id" | "wahoo_user_id" = "user_id"): Promise<LectureLiaison> {
  const { data, error } = await admin.from("wahoo_liaisons").select(COLONNES).eq(colonne, valeur).maybeSingle();
  if (error) return tableAbsente(error) ? { etat: "fermee" } : { etat: "illisible", cause: `${error.code ?? "?"} ${error.message}` };
  const l = data as LiaisonWahoo | null;
  return l && !l.a_effacer_depuis ? { etat: "reliee", liaison: l } : { etat: "aucune" };
}

async function modifier(admin: SupabaseClient, userId: string, champs: Partial<LiaisonWahoo>, quoi: string): Promise<boolean> {
  const { error } = await admin.from("wahoo_liaisons").update(champs).eq("user_id", userId);
  if (error) await journal(admin, userId, `${quoi} : ${cause(error)}`);
  return !error;
}

/** Un accès valable, renouvelé au besoin. Le nouveau jeton est écrit AVANT d'être utilisé (Wahoo tue l'ancien au premier appel), et seulement si la ligne porte encore l'ancien. */
export async function accesValable(admin: SupabaseClient, conf: Configuration, l: LiaisonWahoo, f: typeof fetch = fetch, maintenant = Date.now()): Promise<{ ok: true; acces: string } | { ok: false; status: number; perdu: boolean }> {
  if (!aRenouveler(l.jeton_expire_le, maintenant)) return { ok: true, acces: l.jeton };
  const r = await renouveler(conf, l.renouvellement, f, maintenant);
  if (!r.ok) {
    // Un autre passage a pu renouveler entre-temps : la base a alors un accès neuf.
    const relue = await lireLiaison(admin, l.user_id);
    if (relue.etat === "reliee" && relue.liaison.jeton !== l.jeton && !aRenouveler(relue.liaison.jeton_expire_le, maintenant)) return { ok: true, acces: relue.liaison.jeton };
    // Ni refus du coureur ni panne passagère : notre réglage est en cause, et personne d'autre ne peut le voir.
    if (r.code === "reponse_invalide") await journal(admin, l.user_id, `Renouvellement Wahoo refusé pour une autre raison que l'accès du coureur (HTTP ${r.status}) : réglages à vérifier`);
    return { ok: false, status: r.status, perdu: r.code === "refuse" };
  }
  const { error } = await admin.from("wahoo_liaisons").update({ jeton: r.jetons.acces, jeton_expire_le: r.jetons.accesExpireLe, renouvellement: r.jetons.renouvellement, acces_perdu_le: null })
    .eq("user_id", l.user_id).eq("renouvellement", l.renouvellement);
  // Non enregistré, on ne fait pas semblant : l'ancien reste bon tant que le nouveau n'a pas servi.
  return error ? { ok: false, status: 503, perdu: false } : { ok: true, acces: r.jetons.acces };
}

/** Les séances des 30 derniers jours, de la plus récente à la plus ancienne (ordre garanti par Wahoo). */
export async function listerSeances(acces: string, f: typeof fetch = fetch, maintenant = Date.now()): Promise<{ ok: true; seances: SeanceWahoo[] } | { ok: false; status: number }> {
  const depuis = maintenant - JOURS_LUS * 86_400_000, seances: SeanceWahoo[] = [];
  for (let page = 1; page <= PAGES_MAX; page++) {
    const r = await appel(acces, `/v1/workouts?page=${page}&per_page=${PAR_PAGE}`, f);
    if (r.status !== 200) return { ok: false, status: r.status };
    const lues = (r.corps as { workouts?: unknown }).workouts;
    // Une réponse illisible n'est pas « aucune séance ».
    if (!Array.isArray(lues)) return { ok: false, status: 502 };
    for (const s of lues as SeanceWahoo[]) if (s && Date.parse(String(s.starts ?? "")) >= depuis) seances.push(s);
    if (lues.length < PAR_PAGE || Date.parse(String((lues.at(-1) as SeanceWahoo)?.starts ?? "")) < depuis) break;
  }
  return { ok: true, seances };
}

/** `illisibles` : terminées mais sans durée ou sans date, donc non enregistrées. */
export type RapportWahoo = { etat: "ok" | "espace" | "aRelier" | "indisponible"; fresh: number; refus: number; illisibles: number };

/** `alerte` : une séance précise. L'appelant a vérifié l'accord santé et l'absence d'intervals.icu (`recevable`). */
export async function synchroniserWahoo(admin: SupabaseClient, conf: Configuration, l: LiaisonWahoo, o: { espaceMs?: number; alerte?: string; maintenant?: number; f?: typeof fetch } = {}): Promise<RapportWahoo> {
  const f = o.f ?? fetch, maintenant = o.maintenant ?? Date.now(), r: RapportWahoo = { etat: "ok", fresh: 0, refus: 0, illisibles: 0 };
  const dernier = l.derniere_synchro ? Date.parse(l.derniere_synchro) : NaN;
  if (o.espaceMs && maintenant - dernier < o.espaceMs) return { ...r, etat: "espace" };
  let jeton = l.jeton;
  const perdu = async (status: number): Promise<RapportWahoo> => {
    await journal(admin, l.user_id, `Wahoo refuse l'accès (HTTP ${status})`);
    // Seulement si la base porte encore l'accès refusé, et sans repousser une date déjà notée : elle compte les 7 jours.
    const { error } = await admin.from("wahoo_liaisons").update({ acces_perdu_le: l.acces_perdu_le ?? new Date(maintenant).toISOString() }).eq("user_id", l.user_id).eq("jeton", jeton);
    if (error) await journal(admin, l.user_id, `Accès Wahoo perdu, non noté : ${cause(error)}`);
    return { ...r, etat: "aRelier" };
  };
  const echec = async (status: number): Promise<RapportWahoo> => {
    if (status === 401 || status === 403) return perdu(status);
    if (!occupe(status)) await journal(admin, l.user_id, `Lecture des séances Wahoo refusée (HTTP ${status})`);
    return { ...r, etat: "indisponible" };
  };

  const a = await accesValable(admin, conf, l, f, maintenant);
  if (!a.ok) return a.perdu ? perdu(a.status) : { ...r, etat: "indisponible" };
  jeton = a.acces;

  let seances: SeanceWahoo[];
  if (o.alerte) {
    const x = await appel(a.acces, `/v1/workouts/${o.alerte}`, f);
    // Effacée depuis l'alerte : rien à ranger.
    if (x.status === 404) return r;
    if (x.status !== 200) return echec(x.status);
    seances = [x.corps as SeanceWahoo];
  } else {
    const lues = await listerSeances(a.acces, f, maintenant);
    if (!lues.ok) return echec(lues.status);
    // Déjà rangée et pas modifiée depuis la dernière lecture complète : inutile de la réécrire toutes les 6 heures.
    seances = lues.seances.filter((s) => { const maj = Date.parse(String(s.workout_summary?.updated_at ?? "")); return !(Number.isFinite(dernier) && maj < dernier - RECOUVREMENT_MS); });
  }

  const faites = seances.filter(aGarder), fuseau = faites.length ? await fuseauDuCoureur(admin, l.user_id) : "";
  const lignes = faites.map((s) => ligneSeance(s, l.user_id, fuseau)).filter((x) => x != null);
  r.illisibles = faites.length - lignes.length;
  if (r.illisibles) await journal(admin, l.user_id, "Une séance Wahoo est arrivée sans durée ou sans date : non enregistrée");
  if (lignes.length) {
    const g = await rangerSeances(admin, { userId: l.user_id, lignes, prefixe: PREFIXE_WAHOO, source: "wahoo", marque: "Wahoo", uneParUne: true });
    // Le coureur a retiré l'accès pendant la lecture : ce qui vient d'être écrit s'efface aussi.
    const relue = await lireLiaison(admin, l.user_id);
    if (relue.etat === "aucune") { await finirEffacement(admin, l.user_id); return { ...r, etat: "aRelier" }; }
    if (g.error) { await journal(admin, l.user_id, causeStable(g.error)); return { ...r, etat: "indisponible" }; }
    r.fresh = g.fresh; r.refus = g.refus;
    if (g.fresh) await modifier(admin, l.user_id, { a_recaler_depuis: new Date(maintenant).toISOString() }, "Plan à revoir non noté");
  }
  // Refusée par la base : l'heure ne s'écrit pas, la lecture suivante la reprend.
  if (o.alerte ? l.acces_perdu_le : true) await modifier(admin, l.user_id, { ...(!o.alerte && !r.refus ? { derniere_synchro: new Date(maintenant).toISOString() } : {}), acces_perdu_le: null }, "Heure de lecture Wahoo non notée");
  return r;
}

/** L'alerte de Wahoo, mot convenu déjà vérifié. */
export async function traiterAlerte(admin: SupabaseClient, conf: Configuration, corps: unknown, o: { f?: typeof fetch; maintenant?: number; replan?: typeof replanIfFresh } = {}): Promise<void> {
  const c = (corps ?? {}) as { event_type?: unknown; user?: { id?: unknown } | null; workout_summary?: { workout?: { id?: unknown } | null } | null };
  const compte = idWahoo(c.user?.id), seance = idWahoo(c.workout_summary?.workout?.id);
  if (c.event_type !== "workout_summary" || !compte || !seance) return;
  const l = await lireLiaison(admin, compte, "wahoo_user_id");
  if (l.etat === "illisible") { await journal(admin, null, `Liaison Wahoo illisible à la réception : ${causeStable(l.cause)}`); return; }
  if (l.etat !== "reliee" || await recevable(admin, l.liaison.user_id) !== "oui") return;
  await synchroniserWahoo(admin, conf, l.liaison, { alerte: seance, f: o.f, maintenant: o.maintenant });
  await recalerApresWahoo(admin, l.liaison.user_id, { replan: o.replan });
}

/** Le passage périodique : finit les effacements, relit les coureurs les plus anciennement lus (toutes les 6 heures), refait les plans qui attendent. */
export async function passageWahoo(admin: SupabaseClient, conf: Configuration, jusquA: number, o: { f?: typeof fetch; maintenant?: () => number; replan?: typeof replanIfFresh } = {}): Promise<number> {
  const heure = o.maintenant ?? Date.now;
  const { data, error } = await admin.from("wahoo_liaisons").select(COLONNES).order("derniere_synchro", { ascending: true, nullsFirst: true }).limit(200);
  if (error) { if (!tableAbsente(error)) await journal(admin, null, `Liaisons Wahoo illisibles : ${cause(error)}`); return 0; }
  const seuil = heure() - 6 * 3600_000;
  let vus = 0;
  for (const l of (data ?? []) as LiaisonWahoo[]) {
    const aEffacer = !!l.a_effacer_depuis || (!!l.acces_perdu_le && heure() - Date.parse(l.acces_perdu_le) > DELAI_EFFACEMENT_MS);
    const aLire = !l.acces_perdu_le && !(l.derniere_synchro && Date.parse(l.derniere_synchro) > seuil);
    if (!aEffacer && !aLire && !l.a_recaler_depuis) continue;
    if (heure() >= jusquA) break;
    vus++;
    // Une panne chez l'un n'arrête pas les autres.
    try {
      if (aEffacer) { await finirEffacement(admin, l.user_id); continue; }
      if (await recevable(admin, l.user_id) !== "oui") continue;
      if (aLire) await synchroniserWahoo(admin, conf, l, { f: o.f, maintenant: heure() });
      await recalerApresWahoo(admin, l.user_id, { replan: o.replan });
    } catch (e) { await journal(admin, l.user_id, `Passage Wahoo en exception : ${causeStable(e)}`); }
  }
  return vus;
}
