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
import { causeStable, journaliserEchecUneFois } from "@/lib/journal/echecServeur";
import { accesValable, lireLiaison, type LiaisonGarmin } from "./liaison";
import { configurationGarmin, occupe, type Configuration } from "./oauth";
import type { SeanceGarmin } from "./seance";

const CREER = "https://apis.garmin.com/workoutportal/workout/v2";
const SEANCE = "https://apis.garmin.com/training-api/workout/v2";
const AGENDA = "https://apis.garmin.com/training-api/schedule";

export type SeanceVoulue = { date: string; creneau?: "matin" | "soir" | null; seance: SeanceGarmin };
type Posee = { date: string; creneau: string; workout_id: string; schedule_id: string | null; empreinte: string };
export type BilanEnvoi = { envoyees: number; retirees: number; echecs: { status: number; quoi: string }[] };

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
/** Une séance refusée (400) ne dit rien des suivantes ; tout autre refus les concerne toutes, on s'arrête là. */
const arrete = (s: number) => s !== 400;

/** Retire UNE séance posée par Pacevo : l'agenda, la séance, puis notre ligne. 404 : le coureur l'a déjà effacée. */
async function retirer(admin: SupabaseClient, acces: string, userId: string, p: Posee, f: typeof fetch): Promise<number | null> {
  for (const url of [...(p.schedule_id ? [`${AGENDA}/${p.schedule_id}`] : []), `${SEANCE}/${p.workout_id}`]) {
    const r = await appel(acces, "DELETE", url, f);
    if (!reussi(r.status) && r.status !== 404) return r.status;
  }
  const { error } = await admin.from("garmin_seances").delete().eq("user_id", userId).eq("date", p.date).eq("creneau", p.creneau);
  return error ? 503 : null;
}

/** Aligne le calendrier Garmin sur `voulues`, à partir du jour `depuis`. Les jours d'avant ne bougent pas. */
export async function alignerPlan(admin: SupabaseClient, acces: string, l: LiaisonGarmin, voulues: SeanceVoulue[], depuis: string, f: typeof fetch = fetch): Promise<BilanEnvoi> {
  const bilan: BilanEnvoi = { envoyees: 0, retirees: 0, echecs: [] };
  const rate = (status: number, quoi: string) => { bilan.echecs.push({ status, quoi }); return bilan; };
  const { data, error } = await admin.from("garmin_seances").select("date, creneau, workout_id, schedule_id, empreinte").eq("user_id", l.user_id).gte("date", depuis);
  // Liste illisible = on n'envoie pas : lue comme vide, chaque séance serait doublée au poignet.
  if (error) return rate(503, `lecture des séances posées (${error.code ?? "?"})`);
  const posees = new Map(((data ?? []) as Posee[]).map((p) => [cle(String(p.date).slice(0, 10), p.creneau), p]));
  const cibles = new Map(voulues.filter((v) => v.date >= depuis).map((v) => [cle(v.date, v.creneau ?? ""), v]));

  // Les retraits D'ABORD : un jour devenu repos passe avant une séance à ajouter.
  for (const [k, p] of posees) {
    const v = cibles.get(k);
    if (v && p.schedule_id && p.empreinte === empreinte(l, v.seance)) { cibles.delete(k); bilan.envoyees++; continue; }
    const statut = await retirer(admin, acces, l.user_id, p, f);
    if (statut == null) { bilan.retirees++; continue; }
    // L'ancienne est restée : ne pas poser la nouvelle par-dessus, la montre en aurait deux.
    cibles.delete(k);
    rate(statut, "séance non retirée");
    if (arrete(statut)) return bilan;
  }

  for (const v of cibles.values()) {
    const c = await appel(acces, "POST", CREER, f, v.seance);
    const id = idDe((c.corps as { workoutId?: unknown } | null)?.workoutId);
    if (!reussi(c.status) || !id) {
      rate(reussi(c.status) ? 502 : c.status, "séance non créée");
      if (arrete(c.status)) return bilan;
      continue;
    }
    // Notée AVANT d'être mise à l'agenda : sinon une panne ici laisserait une séance que plus rien ne saurait retirer.
    const ligne = { user_id: l.user_id, date: v.date, creneau: v.creneau ?? "", workout_id: id, schedule_id: null, empreinte: empreinte(l, v.seance) };
    const { error: eNote } = await admin.from("garmin_seances").insert(ligne);
    if (eNote) {
      await appel(acces, "DELETE", `${SEANCE}/${id}`, f);
      // 23505 : un autre passage vient de poser ce jour. Le sien reste.
      if (eNote.code === "23505") continue;
      return rate(503, `séance non notée (${eNote.code ?? "?"})`);
    }
    const a = await appel(acces, "POST", `${AGENDA}/`, f, { workoutId: Number(id), date: v.date });
    const idAgenda = idDe(a.corps) ?? idDe((a.corps as { scheduleId?: unknown } | null)?.scheduleId);
    if (!reussi(a.status) || !idAgenda) {
      // Sans numéro d'agenda, la ligne reste « à refaire » : le passage suivant retire et repose.
      rate(reussi(a.status) ? 502 : a.status, "séance non mise à l'agenda");
      if (arrete(a.status)) return bilan;
      continue;
    }
    const { error: eAgenda } = await admin.from("garmin_seances").update({ schedule_id: idAgenda }).eq("user_id", l.user_id).eq("date", v.date).eq("creneau", v.creneau ?? "").eq("workout_id", id);
    if (eAgenda) return rate(503, `agenda non noté (${eAgenda.code ?? "?"})`);
    bilan.envoyees++;
  }
  return bilan;
}

/**
 * Le point d'entrée du coach. `voulues` vide : on retire tout ce qui reste à venir. Non relié, ou fonction
 * fermée : `null`, sans un appel. Les refus durables se journalisent, un incident passager non.
 */
export async function envoyerPlanGarmin(admin: SupabaseClient, userId: string, voulues: SeanceVoulue[], depuis: string,
  o: { conf?: Configuration | null; f?: typeof fetch; maintenant?: number } = {}): Promise<BilanEnvoi | null> {
  const conf = o.conf === undefined ? configurationGarmin() : o.conf;
  if (!conf) return null;
  const journal = (message: string) => journaliserEchecUneFois(admin, { source: "garmin-plan", userId, message });
  const l = await lireLiaison(admin, userId);
  if (l.etat === "illisible") { await journal(`Liaison Garmin illisible, plan non envoyé : ${causeStable(l.cause)}`); return null; }
  if (l.etat !== "reliee") return null;
  const a = await accesValable(admin, conf, l.liaison, o.f, o.maintenant);
  if (!a.ok) {
    if (!occupe(a.status)) await journal(`Plan non envoyé : accès Garmin refusé (${a.status})`);
    return { envoyees: 0, retirees: 0, echecs: [{ status: a.status, quoi: "accès" }] };
  }
  // Accord absent ou retiré : ce qui restait à venir s'en va, rien de neuf ne part.
  const bilan = await alignerPlan(admin, a.acces, l.liaison, l.liaison.envoi_accepte_le ? voulues : [], depuis, o.f);
  for (const e of bilan.echecs) if (!occupe(e.status)) await journal(`Plan Garmin, ${e.quoi} : HTTP ${e.status}`);
  return bilan;
}
