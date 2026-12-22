/**
 * UNE ABSENCE SUR PLUSIEURS JOURS (22/12/2026, Cyprien : « je pars au ski du 26 au 2, je ne peux pas courir ; il faut
 * que le coach adapte ses séances et son plan par rapport à ça et par rapport à l'objectif »).
 *
 * Elle s'enregistre comme UN JOUR BLOQUÉ PAR DATE (`lib/coach/joursBloques`), qui porte en plus la période et son
 * motif : tout ce qui respecte déjà un jour bloqué (plan, test VMA, ajustements, montre) la respecte sans rien savoir
 * d'elle. Ce module ajoute ce qu'un jour isolé n'a pas : le RETOUR (de 6 jours sans courir et plus, la règle de reprise
 * de `lib/coach/repriseArret`), les semaines à venir de la feuille de route, et l'effet sur la course préparée.
 *
 * Module PUR, lu aussi par le navigateur (aperçu avant d'enregistrer) : aucun import serveur.
 */
import { decaleJour } from "@/lib/streak/compute";
import { ecartJours } from "@/lib/coach/recuperation";
import { jourBlocable, joursLibres, partDesJoursLibres } from "@/lib/coach/joursBloques";
import { ARRET_MAX_JOURS, ARRET_MIN_JOURS, dureeRepriseLongue, partApresArret, partApresLongArret, premierJourDeQualite } from "@/lib/coach/repriseArret";

export const MOTIFS_ABSENCE = ["ski", "vacances", "deplacement", "autre"] as const;
export type MotifAbsence = (typeof MOTIFS_ABSENCE)[number];
/** Au-delà, ce n'est plus une absence à préparer : la date de retour ne se connaît pas. */
export const ABSENCE_MAX_JOURS = 90;
/** Jours passés relus par le coach : au retour, l'arrêt s'explique par l'absence, pas par une montre muette. */
export const ABSENCE_RELUE_JOURS = 35;

export type Absence = { id: string; du: string; au: string; motif: MotifAbsence };
export type CodeAbsence = "date_invalide" | "date_passee" | "date_lointaine" | "absence_ordre" | "absence_longue";

const motifDe = (m: unknown): MotifAbsence => MOTIFS_ABSENCE.find((x) => x === m) ?? "autre";
const joursEntre = (du: string, au: string) => (ecartJours(au, du) ?? 0) + 1;

/** La demande du coureur, si elle peut être enregistrée ; sinon le code d'erreur à montrer. */
export function lireAbsence(d: { du?: unknown; au?: unknown; motif?: unknown }, aujourdhui: string): { du: string; au: string; motif: MotifAbsence; dates: string[] } | { code: CodeAbsence } {
  const du = jourBlocable(d.du, aujourdhui), au = jourBlocable(d.au, aujourdhui);
  if ("code" in du) return du;
  if ("code" in au) return au.code === "date_passee" ? { code: "absence_ordre" } : au;
  if (au.date < du.date) return { code: "absence_ordre" };
  const n = joursEntre(du.date, au.date);
  if (n > ABSENCE_MAX_JOURS) return { code: "absence_longue" };
  return { du: du.date, au: au.date, motif: motifDe(d.motif), dates: Array.from({ length: n }, (_, i) => decaleJour(du.date, i)) };
}

/** Les absences lues dans les lignes `jour_bloque` (une par jour), sans doublon, dans l'ordre. ⚠️ Lire TOUTES les lignes
 *  ensemble : la fin est le dernier jour encore enregistré, un retour anticipé retire les jours qui restaient. */
export function absencesDe(lignes: readonly { data?: unknown }[] | null | undefined): Absence[] {
  const vues = new Map<string, Absence>(), dernier = new Map<string, string>();
  for (const l of lignes ?? []) {
    const d = (l.data ?? {}) as { date?: unknown; absence?: unknown; du?: unknown; au?: unknown; motif?: unknown };
    const id = typeof d.absence === "string" ? d.absence : "", du = String(d.du ?? ""), au = String(d.au ?? "");
    if (id && /^\d{4}-\d{2}-\d{2}$/.test(du) && /^\d{4}-\d{2}-\d{2}$/.test(au)) {
      vues.set(id, { id, du, au, motif: motifDe(d.motif) });
      const jour = typeof d.date === "string" ? d.date.slice(0, 10) : au;
      if (jour > (dernier.get(id) ?? "")) dernier.set(id, jour);
    }
  }
  return [...vues.values()].map((a) => ({ ...a, au: dernier.get(a.id)! < a.au ? dernier.get(a.id)! : a.au })).sort((a, b) => a.du.localeCompare(b.du));
}

/** Chaque jour de l'absence, bornes comprises. */
export const joursDeLAbsence = (a: { du: string; au: string }): string[] => Array.from({ length: Math.max(0, joursEntre(a.du, a.au)) }, (_, i) => decaleJour(a.du, i));

/** Les mêmes courses, comme si les jours d'absence n'avaient pas existé : celles d'avant se rapprochent d'autant. */
export function sansJoursAbsents<T extends { date: string }>(courses: readonly T[], absents: readonly string[]): T[] {
  const jours = [...new Set(absents)];
  return courses.map((c) => { const d = String(c.date).slice(0, 10); return { ...c, date: decaleJour(d, jours.filter((x) => x > d).length) }; });
}

/** Le plus de kilomètres RÉELLEMENT courus sur sept jours de suite depuis `depuis`. */
export function plusGrosseSemaine(courses: readonly { date: string; distance_km?: number | null }[], depuis: string): number {
  const c = courses.map((w) => ({ jour: String(w.date).slice(0, 10), km: Math.max(0, w.distance_km ?? 0) })).filter((w) => w.jour >= depuis);
  return Math.max(0, ...c.map((a) => { const fin = decaleJour(a.jour, 6); return c.reduce((t, b) => t + (b.jour >= a.jour && b.jour <= fin ? b.km : 0), 0); }));
}

/** Le premier jour où l'on peut recourir, quand AUJOURD'HUI est bloqué ; sinon `null`. */
export function jourDeRetour(bloques: readonly string[], aujourdhui: string): string | null {
  const b = new Set(bloques);
  if (!b.has(aujourdhui)) return null;
  let j = aujourdhui;
  while (b.has(j)) j = decaleJour(j, 1);
  return j;
}

/** Les suites d'au moins 6 jours bloqués : les seules qui demandent une reprise. */
function arretsPrevus(bloques: readonly string[]): { retour: string; jours: number }[] {
  const out: { retour: string; jours: number }[] = [];
  let n = 0;
  const tri = [...new Set(bloques)].sort();
  tri.forEach((d, i) => {
    n++;
    const suivant = decaleJour(d, 1);
    if (tri[i + 1] === suivant) return;
    if (n >= ARRET_MIN_JOURS) out.push({ retour: suivant, jours: n });
    n = 0;
  });
  return out;
}

/** Durée de la reprise après `jours` jours sans courir (0 : rien n'est perdu). */
export const dureeReprise = (jours: number) => (jours < ARRET_MIN_JOURS ? 0 : jours > ARRET_MAX_JOURS ? dureeRepriseLongue(jours) : jours);

export type EffetAbsence = {
  jours: number;
  /** Premier jour où l'on recourt. */
  retour: string;
  /** Dernier jour de la reprise progressive, `null` si l'absence est trop courte pour en demander une. */
  repriseJusquAu: string | null;
  /** La course préparée, si elle vient après le début de l'absence. */
  course: { nom: string; date: string; joursApresRetour: number; etat: "pendant" | "reprise" | "prete" } | null;
};

/** Ce que l'absence change, dit AVANT de l'enregistrer puis sur le calendrier. */
export function effetAbsence(seule: { du: string; au: string }, course: { nom: string; date: string } | null, autres: readonly { du: string; au: string }[] = []): EffetAbsence {
  // Deux absences accolées n'en font qu'une pour les jambes : cinq jours puis cinq jours font dix jours sans courir.
  const a = { du: seule.du, au: seule.au };
  for (let i = 0; i < autres.length; i++) for (const b of autres) {
    if (decaleJour(b.au, 1) === a.du) a.du = b.du;
    if (decaleJour(a.au, 1) === b.du) a.au = b.au;
  }
  const jours = joursEntre(a.du, a.au), retour = decaleJour(a.au, 1), duree = dureeReprise(jours);
  const repriseJusquAu = duree ? decaleJour(retour, duree - 1) : null;
  const vue = course && course.date >= a.du ? course : null;
  return {
    jours, retour, repriseJusquAu,
    course: vue && {
      nom: vue.nom, date: vue.date, joursApresRetour: ecartJours(vue.date, retour) ?? 0,
      etat: vue.date <= a.au ? "pendant" : repriseJusquAu && vue.date <= repriseJusquAu ? "reprise" : "prete",
    },
  };
}

type SemaineRoute = { volumeKm: number; quality: string[]; longRunKm: number; focus: string };

/**
 * LA FEUILLE DE ROUTE AVEC LES ABSENCES À VENIR. La semaine en cours (indice 0) est déjà juste (`coachContext`) ; les
 * suivantes annonçaient une VMA et une sortie longue en plein séjour au ski, puis un volume plein au retour. Ne fait
 * que RETIRER : ni un kilomètre ni une séance de plus que la feuille de route d'avant.
 */
export function routeAvecAbsences<T extends SemaineRoute>(route: readonly T[], o: {
  bloques: readonly string[]; aujourdhui: string; joursDispo: readonly number[]; sortiesParSemaine: number; habitudeKm: number;
}): T[] {
  // Un retour déjà passé est l'affaire de `coachContext` (l'arrêt lu dans les courses).
  const arrets = arretsPrevus(o.bloques).filter((a) => a.retour > o.aujourdhui);
  return route.map((s, i) => {
    // Une semaine en cours entièrement bloquée n'annonce ni séance dure ni sortie longue.
    if (i === 0) return s.volumeKm > 0 ? s : { ...s, quality: [], longRunKm: 0 };
    const debut = decaleJour(o.aujourdhui, 7 * i), fin = decaleJour(debut, 6);
    const libres = joursLibres(o.joursDispo, o.bloques, debut).length;
    const part = partDesJoursLibres(o.sortiesParSemaine, o.joursDispo.length, libres);
    const nBloques = o.bloques.filter((d) => d >= debut && d <= fin).length;
    const arret = arrets.find((a) => a.retour <= fin && debut < decaleJour(a.retour, dureeReprise(a.jours)));
    // Après la reprise, la montée repart de l'habitude (+6 % par semaine, comme sans absence), pas de là où elle en
    // serait sans l'arrêt : 38 puis 68 km d'une semaine à l'autre, sinon.
    const fini = arrets.filter((a) => decaleJour(a.retour, dureeReprise(a.jours)) <= debut).at(-1);
    if (!arret && fini && o.habitudeKm > 0) {
      const semaines = Math.floor((ecartJours(debut, decaleJour(fini.retour, dureeReprise(fini.jours))) ?? 0) / 7);
      const toit = Math.round(o.habitudeKm * (1 + 0.06 * semaines));
      if (toit < s.volumeKm) s = { ...s, longRunKm: Math.round(s.longRunKm * toit / s.volumeKm), volumeKm: toit };
    }
    if (!nBloques && !arret) return s;
    let volumeKm = s.volumeKm, quality = s.quality;
    if (arret) {
      const repris = Math.max(0, ecartJours(debut, arret.retour) ?? 0);
      const r = { arretJours: arret.jours, joursRepris: repris };
      if (o.habitudeKm > 0) volumeKm = Math.min(volumeKm, Math.round(o.habitudeKm * (arret.jours > ARRET_MAX_JOURS ? partApresLongArret(r) : partApresArret(r))));
      // Une séance courte au seuil, et seulement si la semaine atteint le jour où la règle de reprise la permet.
      quality = quality.length && decaleJour(arret.retour, premierJourDeQualite(arret.jours)) <= fin ? ["Seuil"] : [];
    }
    volumeKm = Math.round(volumeKm * part);
    // Une séance dure ne reste jamais seule dans la semaine : il faut un footing à côté.
    quality = quality.slice(0, Math.max(0, Math.min(o.sortiesParSemaine, libres) - 1));
    const longRunKm = volumeKm < s.volumeKm ? Math.min(s.longRunKm, Math.round(volumeKm * 0.3)) : s.longRunKm;
    const note = nBloques ? `${nBloques} jour(s) d'absence, sans course` : "reprise progressive après l'absence";
    return { ...s, volumeKm, quality, longRunKm, focus: `${s.focus} · ${note}` };
  });
}
