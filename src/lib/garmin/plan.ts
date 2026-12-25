/**
 * LE PLAN DANS LE CALENDRIER GARMIN DU COUREUR (25/12/2026).
 *
 * Garmin ne garde aucun identifiant à nous : la table `garmin_seances` dit ce que PACEVO y a posé, et on ne
 * touche à rien d'autre. Une séance inchangée ne coûte aucun appel (l'accès « Starter » est très limité).
 *
 * ⚠️ RIEN NE PART SANS `envoi_accepte_le` : l'envoi vers Garmin demande un accord à part (contrat Garmin).
 */
import { createHash } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { accordDuCompte } from "@/lib/auth/accordsComptes";
import { estErreurTransitoire } from "@/lib/cron/transitoire";
import { causeStable, journaliserEchecUneFois } from "@/lib/journal/echecServeur";
import { accesValable, lireLiaison, type LiaisonGarmin } from "./liaison";
import { configurationGarmin, occupe, type Configuration } from "./oauth";
import type { SeanceGarmin } from "./seance";

const CREER = "https://apis.garmin.com/workoutportal/workout/v2";
const SEANCE = "https://apis.garmin.com/training-api/workout/v2";
const AGENDA = "https://apis.garmin.com/training-api/schedule";

/** `defi` : le défi que le coureur s'envoie lui-même. Il vit à côté de la séance du coach, qui n'y touche pas. */
export type SeanceVoulue = { date: string; creneau?: "matin" | "soir" | "defi" | null; seance: SeanceGarmin };
/**
 * Ce que l'alignement a le droit de retirer. `plan` : les séances du coach, jamais un défi. `tout` : le défi aussi
 * (accord retiré, départ, plan à la sensation). `defi` : les défis seuls (avis médical attendu). `jours` : les séances
 * du coach de ces jours-là, même devenus repos. Ce que `voulues` remplace s'en va dans tous les cas.
 */
export type Portee = "plan" | "tout" | "defi" | { jours: string[] };
type Posee = { date: string; creneau: string; workout_id: string; schedule_id: string | null; empreinte: string };
/** `passager` : réessayer peut suffire. `reste` : une séance de Pacevo est peut-être encore chez Garmin. */
export type EchecEnvoi = { status: number; quoi: string; passager: boolean; reste: boolean };
/** `envoyees` : en place chez Garmin, `posees` comprises (celles que CE passage y a mises). */
export type BilanEnvoi = { envoyees: number; posees: number; retirees: number; echecs: EchecEnvoi[] };
type ErreurBase = { code?: string | null; message: string };

const cle = (date: string, creneau: string) => `${date}#${creneau}`;
/** Le compte Garmin entre dans l'empreinte : relié à un autre compte, tout est à reposer. */
const empreinte = (l: LiaisonGarmin, s: SeanceGarmin) => createHash("sha256").update(`${l.garmin_user_id}\n${JSON.stringify(s)}`).digest("hex");
const idDe = (v: unknown): string | null => (typeof v === "number" && Number.isSafeInteger(v) && v > 0) || (typeof v === "string" && /^\d{1,24}$/.test(v)) ? String(v) : null;

async function appel(acces: string, methode: "POST" | "DELETE", url: string, f: typeof fetch, corps?: unknown): Promise<{ status: number; corps: unknown }> {
  try {
    const res = await f(url, {
      method: methode, cache: "no-store", signal: AbortSignal.timeout(10_000),
      headers: { Authorization: `Bearer ${acces}`, Accept: "application/json", ...(corps ? { "Content-Type": "application/json" } : {}) },
      ...(corps ? { body: JSON.stringify(corps) } : {}),
    });
    return { status: res.status, corps: res.ok ? await res.json().catch(() => null) : null };
  } catch {
    return { status: 503, corps: null };
  }
}
const reussi = (s: number) => s >= 200 && s < 300;
const refusGarmin = (status: number, quoi: string, reste = false): EchecEnvoi => ({ status, quoi, passager: occupe(status), reste });
/** Un refus de NOTRE base n'est pas une panne de Garmin : durable, il se journalise et ne retient pas un départ. */
const refusBase = (e: ErreurBase, statut: number | undefined, quoi: string, reste = false): EchecEnvoi =>
  ({ status: statut ?? 0, quoi: `${quoi} (${e.code ?? "?"})`, passager: estErreurTransitoire(e, statut), reste });
/** Efface ce qu'on vient de créer et que rien ne suit : deux essais, puis c'est dit. */
async function defaire(acces: string, urls: string[], f: typeof fetch): Promise<number | null> {
  let rate: number | null = null;
  for (const url of urls) {
    let s = (await appel(acces, "DELETE", url, f)).status;
    if (!reussi(s) && s !== 404) s = (await appel(acces, "DELETE", url, f)).status;
    if (!reussi(s) && s !== 404) rate = s;
  }
  return rate;
}
/** Une séance refusée (400), ou retirée entre-temps par un autre passage (404), ne dit rien des suivantes ; tout autre refus les concerne toutes, on s'arrête là. */
const arrete = (s: number) => s !== 400 && s !== 404;

/** Retire UNE séance posée par Pacevo : l'agenda, la séance, puis notre ligne. 404 : le coureur l'a déjà effacée. */
async function retirer(admin: SupabaseClient, acces: string, userId: string, p: Posee, f: typeof fetch): Promise<EchecEnvoi | null> {
  if (p.schedule_id) {
    const a = await appel(acces, "DELETE", `${AGENDA}/${p.schedule_id}`, f);
    if (!reussi(a.status) && a.status !== 404) return refusGarmin(a.status, "séance non retirée de l'agenda", true);
  }
  const r = await appel(acces, "DELETE", `${SEANCE}/${p.workout_id}`, f);
  if (!reussi(r.status) && r.status !== 404) {
    // Sortie de l'agenda mais encore dans la liste : « à refaire », sinon on la croirait toujours en place.
    if (p.schedule_id) {
      const { error } = await admin.from("garmin_seances").update({ schedule_id: null }).eq("user_id", userId).eq("workout_id", p.workout_id);
      if (error) await journaliserEchecUneFois(admin, { source: "garmin-plan", userId, message: `Séance sortie de l'agenda Garmin, non notée : ${error.code ?? "?"} ${causeStable(error)}` });
    }
    return refusGarmin(r.status, "séance non retirée", true);
  }
  // ⚠️ PAR `workout_id` : un autre passage a pu poser sa séance sur ce créneau entre-temps. Effacer SA ligne la
  // laisserait au poignet pour toujours, à côté de la nôtre.
  const { error, status } = await admin.from("garmin_seances").delete().eq("user_id", userId).eq("workout_id", p.workout_id);
  return error ? refusBase(error, status, "retrait non noté") : null;
}

/** Aligne le calendrier Garmin sur `voulues`, à partir du jour `depuis`. Les jours d'avant ne bougent pas. */
export async function alignerPlan(admin: SupabaseClient, acces: string, l: LiaisonGarmin, voulues: SeanceVoulue[], depuis: string, f: typeof fetch = fetch, portee: Portee = "plan"): Promise<BilanEnvoi> {
  const bilan: BilanEnvoi = { envoyees: 0, posees: 0, retirees: 0, echecs: [] };
  const rate = (e: EchecEnvoi) => { bilan.echecs.push(e); return bilan; };
  const { data, error, status: sLecture } = await admin.from("garmin_seances").select("date, creneau, workout_id, schedule_id, empreinte").eq("user_id", l.user_id).gte("date", depuis);
  // Liste illisible = on n'envoie pas : lue comme vide, chaque séance serait doublée au poignet.
  if (error) return rate(refusBase(error, sLecture, "lecture des séances posées", true));
  const cibles = new Map(voulues.filter((v) => v.date >= depuis).map((v) => [cle(v.date, v.creneau ?? ""), v]));
  const concernee = (date: string, creneau: string) => portee === "tout" ? true : portee === "defi" ? creneau === "defi"
    : creneau !== "defi" && (portee === "plan" || portee.jours.includes(date));
  const posees = new Map(((data ?? []) as Posee[]).map((p) => [cle(String(p.date).slice(0, 10), p.creneau), p] as const)
    .filter(([k, p]) => cibles.has(k) || concernee(String(p.date).slice(0, 10), p.creneau)));

  // Les retraits D'ABORD : un jour devenu repos passe avant une séance à ajouter.
  for (const [k, p] of posees) {
    const v = cibles.get(k);
    if (v && p.schedule_id && p.empreinte === empreinte(l, v.seance)) { cibles.delete(k); bilan.envoyees++; continue; }
    const echec = await retirer(admin, acces, l.user_id, p, f);
    if (!echec) { bilan.retirees++; continue; }
    // L'ancienne est restée : ne pas poser la nouvelle par-dessus, la montre en aurait deux.
    cibles.delete(k);
    rate(echec);
    if (arrete(echec.status)) return bilan;
  }

  for (const v of cibles.values()) {
    const c = await appel(acces, "POST", CREER, f, v.seance);
    const id = idDe((c.corps as { workoutId?: unknown } | null)?.workoutId);
    if (!reussi(c.status) || !id) {
      rate(refusGarmin(reussi(c.status) ? 502 : c.status, "séance non créée"));
      if (arrete(c.status)) return bilan;
      continue;
    }
    // Notée AVANT d'être mise à l'agenda : sinon une panne ici laisserait une séance que plus rien ne saurait retirer.
    const ligne = { user_id: l.user_id, date: v.date, creneau: v.creneau ?? "", workout_id: id, schedule_id: null, empreinte: empreinte(l, v.seance) };
    const orpheline = (status: number | null) => { if (status != null) bilan.echecs.push({ ...refusGarmin(status, "séance créée puis non effacée", true), passager: false }); };
    const { error: eNote, status: sNote } = await admin.from("garmin_seances").insert(ligne);
    if (eNote) {
      orpheline(await defaire(acces, [`${SEANCE}/${id}`], f));
      // 23505 : un autre passage vient de poser ce jour. Le sien reste.
      if (eNote.code === "23505") {
        const { data: autre, error: eAutre } = await admin.from("garmin_seances").select("empreinte").eq("user_id", l.user_id).eq("date", v.date).eq("creneau", v.creneau ?? "");
        if (eAutre) return rate(refusBase(eAutre, undefined, "séance déjà posée illisible"));
        if ((autre as { empreinte: string }[] | null)?.[0]?.empreinte === ligne.empreinte) bilan.envoyees++;
        continue;
      }
      return rate(refusBase(eNote, sNote, "séance non notée"));
    }
    // ⚠️ L'ACCORD, RELU ICI, une fois la ligne écrite. Retiré avant : on défait. Retiré après : le retrait voit la ligne et
    // l'efface. Dans les deux ordres, rien ne reste au poignet d'un coureur qui vient de dire non.
    const relue = await lireLiaison(admin, l.user_id);
    if (relue.etat === "illisible") return rate({ status: 503, quoi: "accord d'envoi illisible", passager: true, reste: false });
    if (relue.etat !== "reliee" || !relue.liaison.envoi_accepte_le) {
      const echec = await retirer(admin, acces, l.user_id, { date: v.date, creneau: v.creneau ?? "", workout_id: id, schedule_id: null, empreinte: ligne.empreinte }, f);
      if (echec) rate(echec);
      return bilan;
    }
    const a = await appel(acces, "POST", `${AGENDA}/`, f, { workoutId: Number(id), date: v.date });
    const idAgenda = idDe(a.corps) ?? idDe((a.corps as { scheduleId?: unknown } | null)?.scheduleId);
    if (!reussi(a.status) || !idAgenda) {
      // Sans numéro d'agenda, la ligne reste « à refaire » : le passage suivant retire et repose.
      rate(refusGarmin(reussi(a.status) ? 502 : a.status, "séance non mise à l'agenda"));
      if (arrete(a.status)) return bilan;
      continue;
    }
    const { data: notee, error: eAgenda, status: sAgenda } = await admin.from("garmin_seances").update({ schedule_id: idAgenda }).eq("user_id", l.user_id).eq("date", v.date).eq("creneau", v.creneau ?? "").eq("workout_id", id).select("workout_id");
    if (eAgenda) return rate(refusBase(eAgenda, sAgenda, "agenda non noté"));
    if (!notee?.length) {
      // Un autre passage a retiré cette séance pendant qu'on la mettait à l'agenda : la sienne fait foi.
      orpheline(await defaire(acces, [`${AGENDA}/${idAgenda}`, `${SEANCE}/${id}`], f));
      continue;
    }
    bilan.envoyees++; bilan.posees++;
  }
  return bilan;
}

/**
 * Le point d'entrée du coach. `voulues` vide : on retire tout ce qui reste à venir. Non relié, ou fonction
 * fermée : `null`, sans un appel. Les refus durables se journalisent, un incident passager non.
 */
export async function envoyerPlanGarmin(admin: SupabaseClient, userId: string, voulues: SeanceVoulue[], depuis: string,
  o: { conf?: Configuration | null; f?: typeof fetch; maintenant?: number; portee?: Portee } = {}): Promise<BilanEnvoi | null> {
  const conf = o.conf === undefined ? configurationGarmin() : o.conf;
  if (!conf) return null;
  const journal = (message: string) => journaliserEchecUneFois(admin, { source: "garmin-plan", userId, message });
  const l = await lireLiaison(admin, userId);
  if (l.etat === "illisible") { await journal(`Liaison Garmin illisible, plan non envoyé : ${causeStable(l.cause)}`); return null; }
  if (l.etat !== "reliee") return null;
  const a = await accesValable(admin, conf, l.liaison, o.f, o.maintenant);
  if (!a.ok) {
    if (!occupe(a.status)) await journal(`Plan non envoyé : accès Garmin refusé (${a.status})`);
    return { envoyees: 0, posees: 0, retirees: 0, echecs: [refusGarmin(a.status, "accès", true)] };
  }
  let accord = !!l.liaison.envoi_accepte_le;
  // Le plan est une donnée de santé : l'accord santé se relit au moment d'envoyer. Illisible, rien ne part ; absent, tout s'en va.
  if (accord && voulues.length) {
    const sante = await accordDuCompte(admin, userId);
    if (sante.etat === "panne") {
      if (!sante.passager) await journal(`Accord santé illisible, plan non envoyé à Garmin : ${causeStable(sante.error)}`);
      return { envoyees: 0, posees: 0, retirees: 0, echecs: [{ status: 503, quoi: "accord santé illisible", passager: sante.passager, reste: false }] };
    }
    accord = sante.etat === "accord";
  }
  // Accord absent ou retiré : ce qui restait à venir s'en va, rien de neuf ne part.
  const bilan = await alignerPlan(admin, a.acces, l.liaison, accord ? voulues : [], depuis, o.f, accord ? o.portee : "tout");
  // 412 : l'autorisation manque chez Garmin, seul le coureur peut la donner. 401 : l'accès n'y existe plus. L'écran le lui dit.
  const refuse = bilan.echecs.some((e) => e.status === 412), perdu = bilan.echecs.some((e) => e.status === 401);
  const maintenant = new Date(o.maintenant ?? Date.now()).toISOString(), suite: Record<string, string | null> = {};
  if (refuse && !l.liaison.envoi_refuse_le) suite.envoi_refuse_le = maintenant;
  if (perdu && !l.liaison.acces_perdu_le) suite.acces_perdu_le = maintenant;
  if (!refuse && bilan.posees > 0 && l.liaison.envoi_refuse_le) suite.envoi_refuse_le = null;
  if (!perdu && bilan.posees > 0 && l.liaison.acces_perdu_le) suite.acces_perdu_le = null;
  if (Object.keys(suite).length) {
    const { error } = await admin.from("garmin_liaisons").update(suite).eq("user_id", userId);
    if (error) await journal(`Refus d'envoi non noté : ${error.code ?? "?"} ${causeStable(error)}`);
  }
  for (const e of bilan.echecs) if (!e.passager) await journal(`Plan Garmin, ${e.quoi} : HTTP ${e.status}`);
  return bilan;
}
