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
import { formatDateCivile } from "@/lib/time/fuseau";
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

/** Une date d'absence, telle qu'on la lit : l'année si ce n'est pas celle en cours, et « 1er » en français. */
export function dateAbsence(d: string, lang: string, aujourdhui: string): string {
  const texte = formatDateCivile(d, lang, { day: "numeric", month: "long", ...(d.slice(0, 4) === aujourdhui.slice(0, 4) ? {} : { year: "numeric" as const }) });
  return lang === "fr" ? texte.replace(/^1 /, "1er ") : texte;
}

/** Le premier jour où l'on peut recourir, quand AUJOURD'HUI est bloqué ; sinon `null`. */
export function jourDeRetour(bloques: readonly string[], aujourdhui: string): string | null {
  const b = new Set(bloques);
  if (!b.has(aujourdhui)) return null;
  let j = aujourdhui;
  while (b.has(j)) j = decaleJour(j, 1);
  return j;
}

/** Sur les 14 jours d'avant `jour`, 6 jours perdus ou plus en plusieurs fois (une sortie au milieu du séjour, deux
 *  départs rapprochés), et AUCUNE sortie depuis le dernier : pas de séance dure avant une première sortie facile.
 *  L'arrêt d'un seul tenant, lui, se lit dans `lib/coach/repriseArret` ; ici, chaque sortie isolée remettait son compteur
 *  à zéro et une VMA tombait le jour du retour (rejoué le 22/12/2026 : ski de huit jours, une sortie au quatrième). */
export function perdusSansSortieDepuis(absents: readonly string[], courus: readonly string[], jour: string): boolean {
  const perdus = [...new Set(absents)].filter((d) => d < jour && d >= decaleJour(jour, -14) && !courus.includes(d)).sort();
  return perdus.length >= ARRET_MIN_JOURS && !courus.some((d) => d > perdus[perdus.length - 1] && d <= jour);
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
  /** Sans reprise progressive : « facile » = trop de jours perdus en plusieurs fois, une sortie facile passe avant toute
   *  séance dure ; « avant » = absence à venir qui frôle les 6 jours, tout dépend de la dernière sortie d'avant. */
  nuance: "facile" | "avant" | null;
  /** La course préparée, si elle vient après le début de l'absence. */
  course: { nom: string; date: string; joursApresRetour: number; etat: "pendant" | "reprise" | "prete" } | null;
};

/** Sous ce nombre de jours bloqués, six jours sans courir sont le rythme du coureur, pas une absence. */
const BLOQUES_QUI_ARRETENT = 4;

/**
 * LE JOUR OÙ IL RECOURRA après des jours bloqués : le premier ni bloqué ni hors de ses jours disponibles (de retour le 2,
 * premier jour de course le 3 : lu le 2, l'arrêt valait 5 jours, et une séance dure attendait le 3, sixième jour sans courir).
 * ⚠️ `null` sous quatre jours bloqués depuis la dernière sortie (22/12/2026) : pour qui ne court que le week-end, bloquer un
 * mardi faisait lire six jours « d'arrêt » au samedi, et retirait sa séance dure et sa sortie longue.
 */
export function jourDeRecourse(retour: string, bloques: readonly string[], courus: readonly string[], dispo: readonly number[] | null): string | null {
  const derniere = courus.filter((d) => d < retour).sort().at(-1);
  if (new Set(bloques.filter((d) => d < retour && d >= decaleJour(retour, -ABSENCE_MAX_JOURS) && (!derniere || d > derniere))).size < BLOQUES_QUI_ARRETENT) return null;
  for (let i = 0; i < 7; i++) {
    const d = decaleJour(retour, i);
    if (!bloques.includes(d) && (!dispo?.length || dispo.includes(new Date(`${d}T12:00:00Z`).getUTCDay()))) return d;
  }
  return retour;
}

/**
 * LE RETOUR D'UNE ABSENCE À VENIR, DANS LES SEPT JOURS DU PLAN, QUI DEMANDE UNE REPRISE (22/12/2026) : son rang, ou
 * `undefined`. ⚠️ Compte les jours SANS COURIR, comme la règle du jour même, pas les seuls jours déclarés : couru hier,
 * pas disponible aujourd'hui, absent cinq jours dès demain, il reprenait au sixième jour par une sortie longue. On suppose
 * qu'il court chaque jour où il le peut d'ici là.
 */
export function retourAMenager(o: { aujourdhui: string; bloques: readonly string[]; absents: readonly string[]; courus: readonly string[]; dispo: readonly number[] | null }): number | undefined {
  const bloque = new Set(o.bloques);
  const courable = (d: string) => !bloque.has(d) && (!o.dispo?.length || o.dispo.includes(new Date(`${d}T12:00:00Z`).getUTCDay()));
  let derniere = o.courus.filter((d) => d <= o.aujourdhui).sort().at(-1) ?? null;
  for (let i = 0; i <= 6; i++) {
    const jour = decaleJour(o.aujourdhui, i);
    if (!courable(jour)) continue;
    const perdus = [...bloque].filter((d) => d < jour && (!derniere || d > derniere));
    if (i > 0 && perdus.some((d) => d >= o.aujourdhui)) {
      const arret = derniere ? joursEntre(decaleJour(derniere, 1), decaleJour(jour, -1)) : 0;
      if ((arret >= ARRET_MIN_JOURS && perdus.length >= BLOQUES_QUI_ARRETENT) || perdusSansSortieDepuis(o.absents, o.courus, jour)) return i;
    }
    derniere = jour;
  }
  return undefined;
}

/**
 * Ce que l'absence change, dit AVANT de l'enregistrer puis sur le calendrier.
 * ⚠️ LES MÊMES ENTRÉES QUE LE COACH (22/12/2026), sinon l'écran promet autre chose que le plan : `autres` = toutes les
 * autres absences, FINIES comprises, et les jours bloqués un par un ; `vu.courus` = les jours courus. Dès que l'absence
 * touche aujourd'hui, l'arrêt se compte depuis la dernière sortie, pas depuis le premier jour déclaré. `courus` nul : la
 * lecture a échoué ; vide : aucune sortie connue, donc aucune reprise (le coach n'a pas d'arrêt à lire). `dispo` : ses jours.
 */
export function effetAbsence(seule: { du: string; au: string }, course: { nom: string; date: string } | null, autres: readonly { du: string; au: string }[] = [], vu: { aujourdhui: string; courus: readonly string[] | null; absents: readonly string[]; dispo?: readonly number[] | null } | null = null): EffetAbsence {
  // Deux absences accolées n'en font qu'une pour les jambes : cinq jours puis cinq jours font dix jours sans courir.
  const a = { du: seule.du, au: seule.au };
  for (let i = 0; i < autres.length; i++) for (const b of autres) {
    if (decaleJour(b.au, 1) === a.du) a.du = b.du;
    if (decaleJour(a.au, 1) === b.du) a.au = b.au;
  }
  const courus = (vu?.courus ?? []).filter((d) => d <= vu!.aujourdhui).sort(), encours = !!vu && a.du <= vu.aujourdhui;
  const derniere = encours ? courus.filter((d) => d <= a.au).at(-1) : null;
  if (derniere) a.du = decaleJour(derniere, 1);
  const retour = decaleJour(a.au, 1);
  // Absence à venir : on suppose qu'il court d'ici là (sinon la nuance « avant » le dit).
  const recourse = jourDeRecourse(retour, [...autres, seule].flatMap(joursDeLAbsence), encours ? courus : [...courus, decaleJour(a.du, -1)], vu?.dispo ?? null) ?? retour;
  const duree = vu?.courus && !courus.length ? 0 : dureeReprise(joursEntre(a.du, decaleJour(recourse, -1)));
  // Les jours dits s'arrêtent à la date de retour dite ; la règle, elle, se lit au jour où il recourra.
  const jours = joursEntre(a.du, a.au), repriseJusquAu = duree ? decaleJour(recourse, duree - 1) : null;
  // Déjà à l'arrêt, et presque plus un jour pour courir avant de partir.
  const dejaArrete = !!vu && courus.length > 0 && seule.du <= decaleJour(vu.aujourdhui, 2) && joursEntre(decaleJour(courus.at(-1)!, 1), a.au) >= ARRET_MIN_JOURS;
  const vue = course && course.date >= seule.du ? course : null;
  const nuance = repriseJusquAu || !vu ? null
    : perdusSansSortieDepuis([...vu.absents, ...joursDeLAbsence(seule)], courus, retour) ? "facile" as const
    : seule.du > vu.aujourdhui && (jours >= 3 || dejaArrete) ? "avant" as const : null;
  return {
    jours, retour, repriseJusquAu, nuance,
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
  /** Hausse par semaine de CE coureur (0,05 pour un antécédent au tibia) ; 0,06 par défaut. */
  hausse?: number;
}): T[] {
  // Un retour déjà passé est l'affaire de `coachContext` (l'arrêt lu dans les courses).
  const arrets = arretsPrevus(o.bloques).filter((a) => a.retour > o.aujourdhui);
  return route.map((s, i) => {
    // Une semaine en cours entièrement bloquée n'annonce ni séance dure ni sortie longue.
    if (i === 0) return s.volumeKm > 0 ? { ...s, longRunKm: Math.min(s.longRunKm, s.volumeKm) } : { ...s, quality: [], longRunKm: 0 };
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
      const toit = Math.round(o.habitudeKm * (1 + (o.hausse ?? 0.06) * semaines));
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
