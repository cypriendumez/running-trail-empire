/**
 * LES SORTIES D'UN COUREUR HAMMERHEAD : lecture, rangement, plan à revoir.
 *
 * Deux entrées, un seul chemin (`synchroniserHammerhead`) :
 *  · l'alerte, quand le compteur vient d'envoyer une sortie. Hammerhead ignore notre réponse et ne la renvoie JAMAIS ;
 *  · la lecture de la liste des 30 derniers jours (bouton, passage périodique), qui rattrape donc
 *    toute alerte manquée. Une sortie traitée est notée dans `hammerhead_vues` : son fichier n'est pas retéléchargé.
 *
 * Supabase RETOURNE ses erreurs : chacune est lue.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { accordDuCompte } from "@/lib/auth/accordsComptes";
import { identifiantsDe } from "@/lib/intervals/identifiants";
import { replanIfFresh } from "@/lib/intervals/syncAndCoach";
import { PREFIXE_HAMMERHEAD } from "@/lib/intervals/workoutRow";
import { causeStable, journaliserEchecUneFois } from "@/lib/journal/echecServeur";
import { fuseauDuCoureur } from "@/lib/time/fuseauCoureur";
import { completerChargeVelo } from "@/lib/coach/chargeVelo";
import { planSeul } from "@/lib/coach/planUnique";
import { rangerSeances } from "@/lib/watch/rangerSeances";
import { lireFit } from "./fit";
import { activiteValable, aRenouveler, BASE_API, compteValable, occupe, renouveler, type Configuration } from "./oauth";
import { ligneSortie } from "./sorties";

export type LiaisonHammerhead = {
  user_id: string; hammerhead_user_id: string; jeton: string; jeton_expire_le: string; renouvellement: string;
  reliee_le: string; derniere_synchro: string | null; acces_perdu_le: string | null; a_recaler_depuis: string | null;
};
const COLONNES = "user_id, hammerhead_user_id, jeton, jeton_expire_le, renouvellement, reliee_le, derniere_synchro, acces_perdu_le, a_recaler_depuis";
export const ESPACE_MANUEL_MS = 60_000;
const JOURS_LUS = 30;
/** Deux appels par sortie, un fichier à lire : le reste attend le passage suivant. */
const SORTIES_PAR_PASSAGE = 8;
const PANNES_MAX = 3;
/** Une sortie d'une journée entière pèse moins de 5 Mo. */
const FICHIER_MAX = 20 * 1024 * 1024;

type Erreur = { code?: string | null; message: string };
const cause = (e: Erreur) => `${e.code ?? "?"} ${causeStable(e)}`;
/** Table pas encore créée : ce n'est pas une panne, la fonction n'est pas ouverte. */
const tableAbsente = (e: Erreur) => e.code === "42P01" || e.code === "PGRST205";
export type LectureLiaison = { etat: "reliee"; liaison: LiaisonHammerhead } | { etat: "aucune" } | { etat: "fermee" } | { etat: "illisible"; cause: string };

export async function lireLiaison(admin: SupabaseClient, valeur: string, colonne: "user_id" | "hammerhead_user_id" = "user_id"): Promise<LectureLiaison> {
  const { data, error } = await admin.from("hammerhead_liaisons").select(COLONNES).eq(colonne, valeur).maybeSingle();
  if (error) return tableAbsente(error) ? { etat: "fermee" } : { etat: "illisible", cause: `${error.code ?? "?"} ${error.message}` };
  return data ? { etat: "reliee", liaison: data as LiaisonHammerhead } : { etat: "aucune" };
}

const journal = (admin: SupabaseClient, userId: string | null, message: string) => journaliserEchecUneFois(admin, { source: "hammerhead", userId, message });

async function modifier(admin: SupabaseClient, userId: string, champs: Partial<LiaisonHammerhead>, quoi: string): Promise<boolean> {
  const { error } = await admin.from("hammerhead_liaisons").update(champs).eq("user_id", userId);
  if (error) await journal(admin, userId, `${quoi} : ${cause(error)}`);
  return !error;
}

/** Un accès valable, renouvelé au besoin. Le nouveau jeton est écrit AVANT d'être utilisé, et seulement si la ligne porte encore l'ancien. */
export async function accesValable(admin: SupabaseClient, conf: Configuration, l: LiaisonHammerhead, f: typeof fetch = fetch, maintenant = Date.now()): Promise<{ ok: true; acces: string } | { ok: false; status: number; perdu: boolean }> {
  if (!aRenouveler(l.jeton_expire_le, maintenant)) return { ok: true, acces: l.jeton };
  const r = await renouveler(conf, l.renouvellement, f, maintenant);
  if (!r.ok) {
    // Un autre passage a pu renouveler entre-temps : la base a alors un accès neuf.
    const relue = await lireLiaison(admin, l.user_id);
    if (relue.etat === "reliee" && relue.liaison.jeton !== l.jeton && !aRenouveler(relue.liaison.jeton_expire_le, maintenant)) return { ok: true, acces: relue.liaison.jeton };
    return { ok: false, status: r.status, perdu: r.code === "refuse" };
  }
  const { error } = await admin.from("hammerhead_liaisons").update({ jeton: r.jetons.acces, jeton_expire_le: r.jetons.accesExpireLe, renouvellement: r.jetons.renouvellement, acces_perdu_le: null })
    .eq("user_id", l.user_id).eq("renouvellement", l.renouvellement);
  // Non enregistré, l'ancien jeton est peut-être déjà mort : on ne fait pas semblant.
  return error ? { ok: false, status: 503, perdu: false } : { ok: true, acces: r.jetons.acces };
}

async function appel(acces: string, chemin: string, f: typeof fetch): Promise<{ status: number; res: Response | null }> {
  try {
    const res = await f(`${BASE_API}${chemin}`, { headers: { Authorization: `Bearer ${acces}` }, cache: "no-store", signal: AbortSignal.timeout(15_000) });
    return { status: res.status, res: res.ok ? res : null };
  } catch { return { status: 503, res: null }; }
}

/** Les identifiants des sorties récentes. Lit toutes les pages annoncées : la documentation ne dit pas dans quel ordre elles viennent. */
export async function listerSorties(acces: string, f: typeof fetch = fetch, maintenant = Date.now()): Promise<{ ok: true; ids: string[] } | { ok: false; status: number }> {
  const depuis = new Date(maintenant - JOURS_LUS * 86_400_000).toISOString().slice(0, 10), ids: string[] = [];
  for (let page = 1; page <= 10; page++) {
    const r = await appel(acces, `/activities?page=${page}&perPage=100&startDate=${depuis}`, f);
    if (!r.res) return { ok: false, status: r.status };
    const c = (await r.res.json().catch(() => null)) as { data?: unknown; totalPages?: unknown } | null;
    // Une réponse illisible n'est pas « aucune sortie ».
    if (!Array.isArray(c?.data)) return { ok: false, status: 502 };
    for (const a of c.data as { id?: unknown }[]) if (activiteValable(a?.id)) ids.push(a.id);
    if (!(typeof c.totalPages === "number" && page < c.totalPages)) break;
  }
  return { ok: true, ids: [...new Set(ids)] };
}

/** Fichier absent (404) : peut-être pas encore prêt. On le redemande pendant deux jours, puis on n'insiste plus. */
const ATTENTE_FICHIER_MS = 2 * 86_400_000;
type Lecture = { etat: "ligne"; ligne: Record<string, unknown> } | { etat: "illisible" } | { etat: "disparue" } | { etat: "sansFichier"; creee: number } | { etat: "echec"; status: number };
async function lireSortie(acces: string, id: string, userId: string, fuseau: string, f: typeof fetch): Promise<Lecture> {
  const d = await appel(acces, `/activities/${encodeURIComponent(id)}`, f);
  if (!d.res) return d.status === 404 ? { etat: "disparue" } : { etat: "echec", status: d.status };
  const detail = (await d.res.json().catch(() => null)) as { activityType?: unknown; createdAt?: unknown } | null;
  if (!detail) return { etat: "echec", status: 502 };
  const r = await appel(acces, `/activities/${encodeURIComponent(id)}/file`, f);
  if (!r.res) return r.status === 404 ? { etat: "sansFichier", creee: Date.parse(String(detail.createdAt)) } : { etat: "echec", status: r.status };
  if (Number(r.res.headers.get("content-length") ?? 0) > FICHIER_MAX) return { etat: "illisible" };
  const octets = await r.res.arrayBuffer().catch(() => null);
  // Coupé en route : à reprendre. Reçu en entier mais illisible : le relire n'y changerait rien.
  if (!octets) return { etat: "echec", status: 503 };
  const resume = lireFit(new Uint8Array(octets));
  const ligne = resume ? ligneSortie(id, detail.activityType, resume, userId, fuseau) : null;
  return ligne ? { etat: "ligne", ligne } : { etat: "illisible" };
}

export type RapportHammerhead = {
  etat: "ok" | "espace" | "aRelier" | "indisponible";
  /** Sorties RÉELLEMENT nouvelles. `restantes` : trouvées mais remises au passage suivant. */
  fresh: number; refus: number; illisibles: number; restantes: number;
};

/**
 * `alerte` : une sortie précise, relue même si elle est déjà notée (Hammerhead permet un renvoi à la main).
 * L'appelant a vérifié l'accord santé et l'absence d'intervals.icu (`recevable`).
 */
export async function synchroniserHammerhead(admin: SupabaseClient, conf: Configuration, l: LiaisonHammerhead,
  o: { espaceMs?: number; alerte?: string; jusquA?: number; maintenant?: number; f?: typeof fetch } = {}): Promise<RapportHammerhead> {
  const f = o.f ?? fetch, maintenant = o.maintenant ?? Date.now(), r: RapportHammerhead = { etat: "ok", fresh: 0, refus: 0, illisibles: 0, restantes: 0 };
  const dernier = l.derniere_synchro ? Date.parse(l.derniere_synchro) : NaN;
  if (o.espaceMs && maintenant - dernier < o.espaceMs) return { ...r, etat: "espace" };
  let jeton = l.jeton;
  const perdu = async (status: number): Promise<RapportHammerhead> => {
    await journal(admin, l.user_id, `Hammerhead refuse l'accès (HTTP ${status})`);
    // Seulement si la base porte encore l'accès refusé : deux alertes ensemble, l'une renouvelle, l'autre se voit refuser
    // l'ancien. Sans cette condition, l'écran disait « accès perdu » pour de bon alors qu'il marchait.
    const { error } = await admin.from("hammerhead_liaisons").update({ acces_perdu_le: new Date(maintenant).toISOString() }).eq("user_id", l.user_id).eq("jeton", jeton);
    if (error) await journal(admin, l.user_id, `Accès Hammerhead perdu, non noté : ${cause(error)}`);
    return { ...r, etat: "aRelier" };
  };
  /** 401, 403 : l'accès ou le droit de lire n'existe plus, seul le coureur peut le rouvrir. Le reste : plus tard. */
  const echec = async (status: number): Promise<RapportHammerhead> => {
    if (status === 401 || status === 403) return perdu(status);
    if (!occupe(status)) await journal(admin, l.user_id, `Lecture des sorties Hammerhead refusée (HTTP ${status})`);
    return { ...r, etat: "indisponible" };
  };

  const a = await accesValable(admin, conf, l, f, maintenant);
  if (!a.ok) return a.perdu ? perdu(a.status) : { ...r, etat: "indisponible" };

  jeton = a.acces;

  let aFaire: string[], liste = false;
  if (o.alerte) aFaire = [o.alerte];
  else {
    const lus = await listerSorties(a.acces, f, maintenant);
    if (!lus.ok) return echec(lus.status);
    const { data, error } = lus.ids.length ? await admin.from("hammerhead_vues").select("activite_id").eq("user_id", l.user_id).in("activite_id", lus.ids) : { data: [], error: null };
    if (error) { await journal(admin, l.user_id, `Sorties déjà lues illisibles : ${cause(error)}`); return { ...r, etat: "indisponible" }; }
    const vues = new Set(((data ?? []) as { activite_id: string }[]).map((v) => v.activite_id));
    aFaire = lus.ids.filter((id) => !vues.has(id));
    liste = true;
  }

  const fuseau = aFaire.length ? await fuseauDuCoureur(admin, l.user_id) : "";
  let arret: number | null = null, traitees = 0, pannes = 0, attente = 0;
  for (const id of aFaire.slice(0, SORTIES_PAR_PASSAGE)) {
    if (o.jusquA && Date.now() >= o.jusquA) break;
    const s = await lireSortie(a.acces, id, l.user_id, fuseau, f);
    if (s.etat === "echec") {
      // Accès refusé ou trop d'appels : les suivantes auraient la même réponse.
      if (s.status === 429 || s.status === 401 || s.status === 403) { arret = s.status; break; }
      // Panne : peut-être CETTE sortie seule. Pas notée, on passe à la suivante ; à la troisième, c'est Hammerhead qui est en panne.
      if (occupe(s.status)) { if (++pannes >= PANNES_MAX) { arret = s.status; break; } continue; }
      r.illisibles++;
      await journal(admin, l.user_id, `Une sortie Hammerhead est refusée (HTTP ${s.status})`);
    } else if (s.etat === "illisible") {
      r.illisibles++;
      await journal(admin, l.user_id, "Une sortie Hammerhead a un fichier illisible ou sans durée : non enregistrée");
    } else if ((s.etat === "disparue" || s.etat === "sansFichier") && o.alerte) {
      // Alerte arrivée avant que le fichier soit prêt : pas notée « vue », la liste la reprendra.
      break;
    } else if (s.etat === "sansFichier") {
      // Pas notée « vue » tant qu'elle est récente, et pas comptée comme restante : la prochaine lecture la retrouve.
      if (maintenant - s.creee < ATTENTE_FICHIER_MS) { attente++; continue; }
      r.illisibles++;
      await journal(admin, l.user_id, "Une sortie Hammerhead n'a pas de fichier : non enregistrée");
    } else if (s.etat === "ligne") {
      await completerChargeVelo(admin, l.user_id, [s.ligne]);
      const g = await rangerSeances(admin, { userId: l.user_id, lignes: [s.ligne], prefixe: PREFIXE_HAMMERHEAD, source: "hammerhead", marque: "Hammerhead", uneParUne: true });
      if (g.error) { await journal(admin, l.user_id, causeStable(g.error)); return { ...r, etat: "indisponible" }; }
      r.fresh += g.fresh;
      // Refusée par la base : pas notée « vue », le passage suivant la reprend.
      if (g.refus) { r.refus += g.refus; traitees++; continue; }
      // Le plan est à revoir : écrit avant de noter la sortie. Si cette écriture manque, le passage de nuit refait le plan.
      if (g.fresh && !(await modifier(admin, l.user_id, { a_recaler_depuis: new Date(maintenant).toISOString() }, "Plan à revoir non noté"))) continue;
    }
    traitees++;
    const { error } = await admin.from("hammerhead_vues").upsert({ user_id: l.user_id, activite_id: id }, { onConflict: "user_id,activite_id" });
    if (error) await journal(admin, l.user_id, `Sortie Hammerhead lue mais non notée : ${cause(error)}`);
  }
  r.restantes = aFaire.length - traitees - attente;
  if (arret == null && pannes && !traitees) arret = 503;
  if (arret != null) return { ...(await echec(arret)), fresh: r.fresh, refus: r.refus, illisibles: r.illisibles, restantes: r.restantes };
  // Une sortie lue après une alerte prouve l'accès : la mention « perdu » s'en va aussi par ce chemin.
  if (!liste && traitees) await modifier(admin, l.user_id, { acces_perdu_le: null }, "Accès Hammerhead retrouvé, non noté");
  // L'heure ne s'écrit que si la liste est épuisée : sinon le passage suivant doit pouvoir finir tout de suite.
  if (liste && (r.restantes === 0 || l.acces_perdu_le)) await modifier(admin, l.user_id, { ...(r.restantes === 0 ? { derniere_synchro: new Date(maintenant).toISOString() } : {}), acces_perdu_le: null }, "Heure de lecture Hammerhead non notée");
  return r;
}

/** Peut-on ranger des données de santé pour ce compte ? Jamais sans l'accord en vigueur, jamais en double d'intervals.icu. */
export async function recevable(admin: SupabaseClient, userId: string): Promise<"oui" | "non" | "panne"> {
  const accord = await accordDuCompte(admin, userId);
  if (accord.etat !== "accord") return accord.etat === "panne" ? "panne" : "non";
  const { data, error } = await admin.from("profiles").select("intervals_athlete_id, intervals_api_key").eq("id", userId).maybeSingle();
  if (error) { await journal(admin, userId, `Profil illisible, sortie Hammerhead remise : ${cause(error)}`); return "panne"; }
  return identifiantsDe(data) ? "non" : "oui";
}

/** Un recalage pris depuis plus longtemps que ça est mort avec sa fonction (coupée à 60 s). */
const RECALAGE_MORT_MS = 2 * 60_000;
/**
 * Refait le plan si une sortie l'attend. UN SEUL PASSAGE À LA FOIS par coureur (`recalage_pris_le`) : le compteur envoie
 * souvent plusieurs sorties d'un coup, et deux coachs ensemble doubleraient le calendrier. La marque ne part que si le plan
 * est vraiment refait et qu'aucune autre sortie n'est arrivée depuis.
 */
export async function recalerApresHammerhead(admin: SupabaseClient, userId: string, o: { replan?: typeof replanIfFresh } = {}): Promise<boolean> {
  const prisLe = new Date().toISOString();
  const { data, error } = await admin.from("hammerhead_liaisons").update({ recalage_pris_le: prisLe }).eq("user_id", userId).not("a_recaler_depuis", "is", null)
    .or(`recalage_pris_le.is.null,recalage_pris_le.lt."${new Date(Date.now() - RECALAGE_MORT_MS).toISOString()}"`).select("a_recaler_depuis");
  if (error) { await journal(admin, userId, `Plan à revoir illisible : ${cause(error)}`); return false; }
  const depuis = (data as { a_recaler_depuis: string | null }[] | null)?.[0]?.a_recaler_depuis;
  if (!depuis) return false;
  try {
    // Au-delà d'un jour, le passage de nuit a refait le plan avec cette sortie : il n'y a plus rien à revoir.
    const perimee = Date.now() - Date.parse(depuis) > 24 * 3600_000;
    if (!perimee) {
      // Un plan se construit déjà pour ce coureur (Garmin) : la marque reste, le passage suivant revient.
      const p = await planSeul(admin, userId, () => (o.replan ?? replanIfFresh)(admin, { userId, fresh: 1 }));
      if (!p.pris || !p.r.replanned) return false;
    }
    const { error: eMarque } = await admin.from("hammerhead_liaisons").update({ a_recaler_depuis: null }).eq("user_id", userId).eq("a_recaler_depuis", depuis);
    if (eMarque) await journal(admin, userId, `Plan revu, marque non effacée : ${cause(eMarque)}`);
    return !perimee;
  } finally {
    const { error: eRendu } = await admin.from("hammerhead_liaisons").update({ recalage_pris_le: null }).eq("user_id", userId).eq("recalage_pris_le", prisLe);
    if (eRendu) await journal(admin, userId, `Recalage non rendu : ${cause(eRendu)}`);
  }
}

/** L'alerte de Hammerhead, signature déjà vérifiée. */
export async function traiterAlerte(admin: SupabaseClient, conf: Configuration, corps: unknown, o: { f?: typeof fetch; maintenant?: number; replan?: typeof replanIfFresh } = {}): Promise<void> {
  const c = (corps ?? {}) as { activityId?: unknown; userId?: unknown };
  if (!activiteValable(c.activityId) || !compteValable(c.userId)) return;
  const l = await lireLiaison(admin, c.userId, "hammerhead_user_id");
  if (l.etat === "illisible") { await journal(admin, null, `Liaison Hammerhead illisible à la réception : ${causeStable(l.cause)}`); return; }
  if (l.etat !== "reliee" || await recevable(admin, l.liaison.user_id) !== "oui") return;
  await synchroniserHammerhead(admin, conf, l.liaison, { alerte: c.activityId, f: o.f, maintenant: o.maintenant });
  await recalerApresHammerhead(admin, l.liaison.user_id, { replan: o.replan });
}

/** Le passage périodique : relit la liste des coureurs les plus anciennement lus (toutes les 6 heures), et refait les plans qui attendent. */
export async function passageHammerhead(admin: SupabaseClient, conf: Configuration, jusquA: number, o: { f?: typeof fetch; maintenant?: () => number; replan?: typeof replanIfFresh } = {}): Promise<number> {
  const heure = o.maintenant ?? Date.now;
  const { data, error } = await admin.from("hammerhead_liaisons").select(COLONNES).order("derniere_synchro", { ascending: true, nullsFirst: true }).limit(200);
  if (error) { if (!tableAbsente(error)) await journal(admin, null, `Liaisons Hammerhead illisibles : ${cause(error)}`); return 0; }
  const seuil = heure() - 6 * 3600_000;
  let vus = 0;
  for (const l of (data ?? []) as LiaisonHammerhead[]) {
    const aLire = !l.acces_perdu_le && !(l.derniere_synchro && Date.parse(l.derniere_synchro) > seuil);
    if (!aLire && !l.a_recaler_depuis) continue;
    if (heure() >= jusquA) break;
    vus++;
    // Une panne chez l'un n'arrête pas les autres.
    try {
      if (await recevable(admin, l.user_id) !== "oui") continue;
      if (aLire) await synchroniserHammerhead(admin, conf, l, { jusquA, f: o.f, maintenant: heure() });
      await recalerApresHammerhead(admin, l.user_id, { replan: o.replan });
    } catch (e) { await journal(admin, l.user_id, `Passage Hammerhead en exception : ${causeStable(e)}`); }
  }
  return vus;
}
