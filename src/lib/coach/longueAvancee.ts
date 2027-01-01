// ─────────────────────────────────────────────────────────────────────
//  « C'ÉTAIT TA SORTIE LONGUE ? » (27/12/2026)
//
//  Un coureur dont la sortie longue est fixée au dimanche la court le samedi : le plan lui en reposait une le lendemain.
//  Trois essais ont voulu le DEVINER à partir des kilomètres, tous refusés en relecture : un seuil strict rate 11,9 km courus
//  pour 12 annoncés, un seuil souple retire la sortie longue d'un coureur qui a seulement allongé son footing. On le lui
//  DEMANDE donc. Sans son « oui », le plan ne change pas ; le seuil d'ici ne décide que d'afficher la question.
//
//  Une ligne par compte dans `notifications` : { date, longue, prevueLe }, et `annulee` quand un « oui » a été repris.
// ─────────────────────────────────────────────────────────────────────
import { decaleJour } from "@/lib/streak/compute";
import { oneSessionPerSlot, slotKey } from "@/lib/coach/sessions";
import { kmPrevu, type PrescriptionJour } from "@/lib/coach/prevuRealise";

export const TYPE_LONGUE_AVANCEE = "longue_avancee";

export type LongueAvancee = { /** Le jour de la sortie. */ date: string; longue: boolean; /** Le jour où le plan avait mis la sortie longue. */ prevueLe: string; /** Un « oui » repris : la question peut revenir, et le coach remet la sortie longue. */ annulee?: true };
export type QuestionLongue = { date: string; km: number; prevueLe: string; prevueKm: number };

const JOUR = /^\d{4}-\d{2}-\d{2}$/;

/** La réponse enregistrée, ou null si la ligne est absente ou abîmée. */
export function lireLongueAvancee(data: unknown): LongueAvancee | null {
  const d = (data ?? null) as Partial<LongueAvancee> | null;
  if (!d || typeof d.date !== "string" || !JOUR.test(d.date) || typeof d.prevueLe !== "string" || !JOUR.test(d.prevueLe) || typeof d.longue !== "boolean") return null;
  return { date: d.date, longue: d.longue, prevueLe: d.prevueLe, ...(d.annulee === true && !d.longue ? { annulee: true as const } : {}) };
}

/** Il y a combien de jours (0 à 5) le coureur a couru la sortie longue qu'il a déclarée ; null sinon, ou si la séance n'existe plus. */
export function joursDepuisLongueAvancee(r: LongueAvancee | null, today: string, kmLe: (jour: string) => number): number | null {
  if (!r?.longue || !(kmLe(r.date) > 0)) return null;
  const n = [0, 1, 2, 3, 4, 5].find((k) => decaleJour(today, -k) === r.date);
  return n ?? null;
}

/**
 * La question à poser, ou null. La sortie de `date` (aujourd'hui ou hier) précède d'un jour une sortie longue prévue et pas
 * encore courue, elle en vaut au moins 80 %, et elle dépasse de plus de 10 % ce que le plan posait ce jour-là.
 * `prescriptions` : une seule ligne par jour et par moment, la plus récente (`seancesDuPlan`).
 */
export function questionLongue(o: { today: string; kmLe: (jour: string) => number; /** Une course enregistrée ce jour-là, même à 0 km (tapis, distance perdue). Absent : lu sur les kilomètres. */ couruLe?: (jour: string) => boolean; prescriptions: (PrescriptionJour & { date?: unknown })[]; reponse: LongueAvancee | null }): QuestionLongue | null {
  const du = (jour: string) => o.prescriptions.filter((p) => String(p.date ?? "").slice(0, 10) === jour);
  const estLongue = (p: PrescriptionJour) => /^sortie longue$/i.test(String(p.sessionType ?? ""));
  for (const date of [o.today, decaleJour(o.today, -1)]) {
    const prevueLe = decaleJour(date, 1), km = o.kmLe(date);
    if (!(km > 0) || (o.reponse?.date === date && !o.reponse.annulee) || o.kmLe(prevueLe) > 0 || o.couruLe?.(prevueLe)) continue;
    if (du(date).some((p) => estLongue(p) || /^course$/i.test(String(p.sessionType ?? "")))) continue;
    const prevueKm = Math.max(0, ...du(prevueLe).filter(estLongue).map((p) => kmPrevu(p) ?? 0));
    const poseKm = Math.max(0, ...du(date).map((p) => kmPrevu(p) ?? 0));
    if (prevueKm > 0 && km >= 0.8 * prevueKm && km > 1.1 * poseKm) return { date, km: Math.round(km * 10) / 10, prevueLe, prevueKm };
  }
  return null;
}

/**
 * Ce que l'accueil montre : la question, ou la réponse encore d'actualité (avec « Annuler »), ou rien.
 * · `gardee` (28/12/2026) : un « non » cliqué par erreur était définitif. Il s'annule tant que la question se poserait encore.
 * · `courue` : une course est déjà enregistrée le jour prévu, même à 0 km. Le coach ne change plus cette journée : l'écran n'annonce rien.
 */
export type EtatLongue = { etat: "question"; date: string; km: number; prevueLe: string } | { etat: "notee"; date: string; prevueLe: string; retiree: boolean; courue?: true } | { etat: "gardee"; date: string; prevueLe: string };

export function etatLongueAvancee(o: Parameters<typeof questionLongue>[0]): EtatLongue | null {
  const r = o.reponse;
  if (r?.longue && r.prevueLe >= o.today && joursDepuisLongueAvancee(r, o.today, o.kmLe) != null) {
    const encorePosee = o.prescriptions.some((p) => String(p.date ?? "").slice(0, 10) === r.prevueLe && /^sortie longue$/i.test(String(p.sessionType ?? "")));
    return { etat: "notee", date: r.date, prevueLe: r.prevueLe, retiree: !encorePosee, ...(o.kmLe(r.prevueLe) > 0 || o.couruLe?.(r.prevueLe) ? { courue: true as const } : {}) };
  }
  if (r && !r.longue && !r.annulee && questionLongue({ ...o, reponse: null })?.date === r.date) return { etat: "gardee", date: r.date, prevueLe: r.prevueLe };
  const q = questionLongue(o);
  return q && { etat: "question", date: q.date, km: q.km, prevueLe: q.prevueLe };
}

/** La plus longue sortie de COURSE d'un jour, en kilomètres (0 sans course) : la même lecture que le coach. */
export const kmParJour = (seances: { date?: unknown; sport?: string | null; distance_km?: number | null }[], estCourse: (sport: string | null | undefined) => boolean) =>
  (jour: string) => Math.max(0, ...seances.filter((s) => estCourse(s.sport) && String(s.date ?? "").slice(0, 10) === jour).map((s) => Number(s.distance_km) || 0));

/** Une course enregistrée ce jour-là, quelle que soit sa distance : la même lecture que le coach (`sortiesRecentes`). */
export const couruParJour = (seances: { date?: unknown; sport?: string | null }[], estCourse: (sport: string | null | undefined) => boolean) =>
  (jour: string) => seances.some((s) => estCourse(s.sport) && String(s.date ?? "").slice(0, 10) === jour);

/** Les séances du plan, une par créneau, la plus récente. `lignes` : `coach_session`, triées par `created_at` DÉCROISSANT. */
export const seancesDuPlan = (lignes: unknown): PrescriptionJour[] =>
  oneSessionPerSlot((lignes ?? []) as { data: PrescriptionJour & { moment?: unknown } }[], (r) => slotKey(r.data)).map((r) => r.data);
