import { jourLocal, ecartJours } from "@/lib/streak/compute";

// ─────────────────────────────────────────────────────────────────────────────
//  VOLUME DE RÉFÉRENCE & SORTIE LONGUE — calculs purs, donc testables.
//
//  Extrait de coachContext pour être figé par des tests : ces deux nombres pilotent
//  TOUTES les séances prescrites. Quand ils sont faux, rien ne plante — le plan est
//  simplement dimensionné pour quelqu'un d'autre, et personne ne s'en aperçoit.
// ─────────────────────────────────────────────────────────────────────────────

export type RunLike = { date: string; distance_km?: number | null };

/**
 * Volume hebdomadaire REPRÉSENTATIF, en km — médiane des semaines réellement courues.
 *
 * DÉFAUT RÉEL CORRIGÉ. La référence était `kmIn(28) / 4`, une moyenne sur 28 jours.
 * Relevé en production : un athlète rentrant de trois semaines et demie sans courir,
 * puis enchaînant 62 km en une semaine, était décrit par une « moyenne 4 semaines » de
 * 23 km/sem — un chiffre qui ne correspondait à AUCUNE de ses semaines. Ni les 62 km
 * courus, ni les 0 km de la coupure. Le plan marathon qui en découlait plafonnait à
 * 49 km/semaine avec une sortie longue de 12 km, et lui prescrivait 9 km de sortie
 * longue deux jours après qu'il en eut couru 26.
 *
 * La médiane des semaines NON NULLES répond aux deux biais à la fois : la coupure
 * n'écrase plus la référence (les semaines à zéro sont écartées), et un pic de vacances
 * ne la gonfle pas (une médiane ignore l'extrême). On ne prend PAS la moyenne des
 * semaines non nulles : elle resterait sensible au pic.
 *
 * Garde-fou : il faut au moins 3 semaines courues pour qu'une médiane veuille dire
 * quelque chose. En dessous, on renvoie `null` et l'appelant garde son ancien calcul —
 * mieux vaut une référence imparfaite qu'un niveau déduit de deux points.
 *
 * Les semaines à zéro écartées sont renvoyées : une coupure de 3 semaines change la
 * prescription (reprise progressive), elle doit rester visible, pas être gommée.
 */
export function robustWeeklyKm(
  runs: RunLike[],
  now = Date.now(),
  weeks = 8,
  recuperations: readonly { du: string; au: string }[] = [],
): { km: number; weeksRun: number; weeksOff: number } | null {
  // ⚠️ SEMAINES DE CALENDRIER, PAS TRANCHES DE 168 HEURES. L'ancien découpage était
  //    ancré sur l'heure exacte de l'appel : une séance vieille de sept jours changeait
  //    de case selon le moment de la journée, et la médiane avec elle. Le tableau de
  //    bord comparait alors une semaine en cours comptée en jours de calendrier à une
  //    référence découpée autrement — deux règles pour un seul écart affiché.
  const aujourdhui = jourLocal(new Date(now));
  const buckets = new Array(weeks).fill(0);
  // Kilomètres par JOUR : c'est cette granularité qui rend la fenêtre glissante possible.
  const parJour = new Array(weeks * 7).fill(0);
  for (const r of runs) {
    const jour = String(r.date ?? "").slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(jour)) continue;
    const ageDays = ecartJours(jour, aujourdhui);
    if (!Number.isFinite(ageDays) || ageDays < 0 || ageDays >= weeks * 7) continue;
    const km = Math.max(0, r.distance_km ?? 0);
    buckets[Math.floor(ageDays / 7)] += km;
    parJour[ageDays] += km;
  }
  // Une semaine « courue » demande un minimum réel : 2 km, c'est un test de chaussures,
  // pas une semaine d'entraînement, et l'inclure tirerait la médiane vers le bas.
  // Les semaines COURUES et les semaines de coupure gardent leur définition d'origine
  // (tranches calendaires) : ce sont elles qui disent « il a coupé trois semaines ».
  const run = buckets.filter((k) => k >= 2);
  const off = buckets.length - run.length;
  if (run.length < 3) return null;

  // ⚠️ LE VOLUME SE MESURE SUR DES FENÊTRES GLISSANTES DE 7 JOURS, pas sur des tranches
  // figées. Avec des tranches, avancer l'ancre d'un seul jour redécoupe TOUTES les
  // semaines : une grosse sortie change de case et la médiane bascule. Mesuré sur un
  // compte réel — elle sautait de 25,8 km d'un jour à l'autre et oscillait entre 34 et
  // 71 km sur trois semaines, donc la taille des footings prescrits avec elle. En
  // glissant : 10,6 km de saut maximal, et une courbe qui suit la progression.
  const sommes: number[] = [];
  for (let d = 0; d + 7 <= parJour.length; d++) {
    let somme = 0;
    for (let k = 0; k < 7; k++) somme += parJour[d + k];
    if (somme >= 2) sommes.push(somme);
  }
  // Une poignée de fenêtres ne fait pas une médiane : deux semaines de matière minimum.
  if (sommes.length < 14) return null;
  // ⚠️ UNE SEMAINE DE RÉCUPÉRATION NE DIT RIEN DE L'HABITUDE (visa refusé, 26/12/2026) : 32 km une fois par mois, et le plan, qui réduisait
  // vingt jours, prenait ces petites semaines pour la nouvelle habitude : 66 km par semaine descendaient à 11-35, sans jamais remonter.
  // Les fenêtres qui touchent une récupération sont donc remplacées par les plus récentes d'avant, jusqu'à six mois en arrière.
  // ⚠️ DEUX SEMAINES LUES SUFFISENT (cinq fenêtres entières), plus trois (27/12/2026) : montre reliée deux semaines avant un marathon, 60 km par
  // semaine, et les semaines réduites par le plan redevenaient l'habitude : 25 km pendant seize semaines, contre 63 avec trois semaines lues.
  if (recuperations.length) {
    const libres = fenetresHorsRecuperation(runs, aujourdhui, weeks * 7 - 6, recuperations);
    if (libres.length >= FENETRES_LIBRES_MIN) sommes.splice(0, sommes.length, ...libres);
  }
  sommes.sort((a, b) => a - b);
  const mid = Math.floor(sommes.length / 2);
  const km = sommes.length % 2 ? sommes[mid] : (sommes[mid - 1] + sommes[mid]) / 2;
  return { km: Math.round(km * 10) / 10, weeksRun: run.length, weeksOff: off };
}

/** Onze jours de suite, de la première séance lue à la veille de la récupération : deux semaines lues les donnent quels que soient ses jours de course (à sept, un coureur
 *  du mardi au dimanche restait à 25 km). Choix de Pacevo. */
const FENETRES_LIBRES_MIN = 5;

/** Les `combien` fenêtres courues de sept jours les plus récentes, sur 26 semaines, dont aucun jour ne tombe dans une récupération. */
function fenetresHorsRecuperation(runs: RunLike[], aujourdhui: string, combien: number, recuperations: readonly { du: string; au: string }[]): number[] {
  const n = 26 * 7, parJour = new Array(n).fill(0), exclu = new Array(n).fill(false);
  for (const r of runs) {
    const jour = String(r.date ?? "").slice(0, 10), age = /^\d{4}-\d{2}-\d{2}$/.test(jour) ? ecartJours(jour, aujourdhui) : Number.NaN;
    if (age >= 0 && age < n) parJour[age] += Math.max(0, r.distance_km ?? 0);
  }
  for (const r of recuperations) for (let a = Math.max(0, ecartJours(r.au, aujourdhui)); a <= Math.min(n - 1, ecartJours(r.du, aujourdhui)); a++) exclu[a] = true;
  // Une fenêtre qui commence avant la première séance lue ne compte que quelques jours : elle tirait la médiane vers le bas (relecture, 27/12/2026).
  let premiere = n - 1;
  while (premiere >= 0 && parJour[premiere] <= 0) premiere--;
  const sommes: number[] = [];
  for (let d = 0; d + 7 <= premiere + 1 && sommes.length < combien; d++) {
    if (exclu.slice(d, d + 7).some(Boolean)) continue;
    const somme = parJour.slice(d, d + 7).reduce((t, k) => t + k, 0);
    if (somme >= 2) sommes.push(somme);
  }
  return sommes;
}

/**
 * CAPACITÉ DÉMONTRÉE — le volume hebdomadaire que l'athlète a DÉJÀ tenu, en km.
 *
 * DÉFAUT RÉEL CORRIGÉ. Le coach ne regardait que les 8 dernières semaines (et ne
 * chargeait même que 60 séances, soit ~10 à 13 semaines). Un athlète de 20 ans qui
 * tournait à 71-80 km/semaine quatre mois plus tôt était donc décrit comme un coureur
 * à 31 km/semaine, et son plan marathon plafonné en conséquence. Or un système
 * musculo-tendineux qui a encaissé 80 km/semaine y revient BEAUCOUP plus vite qu'il n'y
 * est monté la première fois : ignorer cet historique, c'est le faire repartir de zéro.
 *
 * Médiane des 4 MEILLEURES semaines sur la fenêtre (26 semaines par défaut) : une seule
 * semaine exceptionnelle ne suffit pas à « démontrer » une capacité, quatre oui.
 *
 * ⚠️ Ce nombre relève le PLAFOND de la montée en charge, jamais la cible immédiate.
 * Avoir tenu 80 km il y a quatre mois ne dit rien de ce qu'on encaisse cette semaine —
 * c'est le ratio aigu:chronique et la VFC qui en décident, et eux ne regardent que le
 * présent.
 */
export function demonstratedWeeklyKm(runs: RunLike[], now = Date.now(), weeks = 26): number | null {
  // Mêmes semaines de calendrier que `robustWeeklyKm` : ces deux nombres sont lus côte
  // à côte par le coach (« tu tiens 58 km, tu as déjà tenu 80 »). Les découper
  // autrement l'un que l'autre les rendrait incomparables.
  const aujourdhui = jourLocal(new Date(now));
  const buckets = new Array(weeks).fill(0);
  for (const r of runs) {
    const jour = String(r.date ?? "").slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(jour)) continue;
    const ageDays = ecartJours(jour, aujourdhui);
    if (!Number.isFinite(ageDays) || ageDays < 0 || ageDays >= weeks * 7) continue;
    buckets[Math.floor(ageDays / 7)] += Math.max(0, r.distance_km ?? 0);
  }
  const top = buckets.filter((k) => k >= 2).sort((a, b) => b - a).slice(0, 4);
  if (top.length < 4) return null; // moins de 4 semaines réelles : rien n'est « démontré »
  const med = (top[1] + top[2]) / 2; // médiane des 4 meilleures
  return Math.round(med);
}

// ── Sortie longue ────────────────────────────────────────────────────────────

export type RaceGoal = "5k" | "10k" | "semi" | "marathon" | "trail" | "ultra" | "general";

/**
 * Plus longue sortie à atteindre AU PIC de préparation, en km, selon la distance visée.
 *
 * DÉFAUT RÉEL CORRIGÉ. La sortie longue valait `volume hebdo × 25 %` — le plafond de
 * Daniels — et rien d'autre. Or ce plafond sert à empêcher la sortie longue d'écraser
 * la semaine ; il ne DIT PAS ce qu'il faut courir pour une distance donnée. Appliqué
 * seul à un coureur de 49 km/semaine, il produisait une sortie longue maximale de 12 km
 * pour un marathon : 28 % de la distance de course. Le mur est garanti au 25ᵉ km, et
 * aucun écran ne le signalait.
 *
 * Repères retenus (pratique courante en préparation, pas une invention) :
 *   · 5-10 km   → la sortie longue dépasse la course : l'endurance de base porte le chrono ;
 *   · semi      → ~90 % de la distance ;
 *   · marathon  → ~75 %, plafonné à 32 km (au-delà, le coût de récupération dépasse
 *                 le bénéfice pour un amateur — c'est un consensus, pas une timidité) ;
 *   · ultra     → on ne court jamais la distance : 50 % plafonné à 40 km, le reste se
 *                 construit par le D+ et les week-ends chocs.
 */
export function longRunPeakKm(goal: RaceGoal, raceKm: number | null): number | null {
  if (!raceKm || raceKm <= 0) return null;
  if (goal === "ultra" || raceKm > 45) return Math.min(40, Math.round(raceKm * 0.5));
  if (raceKm > 25) return Math.min(32, Math.round(raceKm * 0.75));
  if (raceKm > 15) return Math.round(raceKm * 0.9);
  return Math.max(12, Math.round(raceKm * 1.5));
}

/**
 * Part du volume hebdomadaire que la sortie longue a le droit d'occuper.
 *
 * Les 25 % de Daniels visent des coureurs à gros volume : à 120 km/semaine, 25 % font
 * déjà 30 km. Chez un amateur à 50 km/semaine, s'y tenir interdit toute préparation
 * marathon sérieuse. La pratique admet 30 à 35 % sur les distances longues — la
 * contrainte devient alors le TEMPS passé debout, pas le pourcentage.
 */
export function longRunShare(goal: RaceGoal, raceKm: number | null): number {
  if (goal === "ultra" || (raceKm ?? 0) > 45) return 0.35;
  if ((raceKm ?? 0) > 25) return 0.35;
  if ((raceKm ?? 0) > 15) return 0.30;
  return 0.25;
}

/** Un footing ne dépasse pas cette part de la sortie longue : au-delà, ce serait une seconde sortie longue. */
export const PART_FOOTING_DE_LA_LONGUE = 0.85;

/**
 * LA PART QU'IL FAUT À LA SORTIE LONGUE POUR QUE LA SEMAINE TIENNE dans `sorties` sorties.
 *
 * ⚠️ DÉFAUT RÉEL (22/12/2026). À 25 % de sortie longue et des footings bornés à 85 % d'elle, trois sorties ne portent que
 * 68 % des kilomètres visés. La semaine suivante repartait de ce manque : un coureur à 30 km en trois sorties, sans
 * douleur et plan suivi, tombait à 16 km en huit semaines. À cinq sorties et plus, 25 % suffisent.
 * ⚠️ UNE SEULE SORTIE NE PORTE PAS LA SEMAINE (vrais plans rejoués, 22/12/2026) : sept séances déclarées mais un seul jour
 * libre donnaient une sortie de 28 km au lieu de 14. Il n'y a alors aucun footing à allonger : 25 %, la règle d'avant.
 */
export function partLongueSelonSorties(sorties: number): number {
  const n = Math.floor(sorties);
  return n >= 2 ? Math.max(0.25, 1 / (1 + PART_FOOTING_DE_LA_LONGUE * (n - 1))) : 0.25;
}

/** Choix de prudence de Pacevo, pas une valeur publiée. À 1,5, la dernière longue d'avant une douleur passait pour une exception. */
const ECART_SORTIE_A_PART = 2;

/**
 * LA SORTIE LONGUE HABITUELLE : la plus longue de `semaines` semaines, sauf une sortie à part (plus du double de la plus
 * longue des autres semaines). Un ultra de 66 km, couru une fois, levait la limite de 10 % pendant six semaines.
 * ⚠️ PAS LA MÉDIANE (relecture du 22/12/2026) : les semaines réduites d'une reprise la dominaient, et 30 km en trois sorties
 * restaient à 19 km dix semaines après une douleur.
 * Limite connue : deux sorties très longues de taille proche ne s'écartent pas l'une l'autre.
 */
export function longueHabituelleKm(courses: readonly { date: string; distance_km?: number | null }[], jour: string, semaines = 6): number {
  const t0 = Date.parse(`${jour}T12:00:00Z`), max = new Array<number>(semaines).fill(0);
  for (const c of courses) {
    const i = Math.floor((t0 - Date.parse(`${String(c.date).slice(0, 10)}T12:00:00Z`)) / (7 * 86400000));
    if (i >= 0 && i < semaines) max[i] = Math.max(max[i], c.distance_km ?? 0);
  }
  const courues = max.filter((km) => km > 0).sort((a, b) => b - a);
  while (courues.length > 1 && courues[0] > ECART_SORTIE_A_PART * courues[1]) courues.shift();
  return courues[0] ?? 0;
}

/**
 * Sortie longue de la semaine `i` d'un macro-plan : progression bornée des DEUX côtés.
 *
 * Passer de 9 à 32 km parce que le marathon l'exige serait remplacer un défaut par un
 * autre bien pire — la blessure. On monte donc de 2 km par semaine au maximum, sans
 * jamais dépasser la part autorisée du volume hebdomadaire ni le pic visé, et on
 * redescend en affûtage.
 *
 * @param current  plus longue sortie réellement courue récemment (point de départ honnête)
 * @param peak     cible au pic (longRunPeakKm) — `null` si aucun objectif de course
 * @param weeksToPeak semaines disponibles avant l'affûtage
 */
export function longRunForWeek(args: {
  weekIndex: number; weeksToPeak: number;
  current: number; peak: number | null;
  weeklyKm: number; share: number; taper: boolean;
  /** Semaines PLEINES avant la semaine de course (0 = semaine de course). */
  semainesAvantCourse?: number | null;
  /** La plus longue sortie du bloc, avant l'affûtage — ce dont l'affûtage part. */
  reference?: number | null;
}): number {
  const { weekIndex, weeksToPeak, current, peak, weeklyKm, share, taper, semainesAvantCourse, reference } = args;

  if (taper) {
    // ⚠️ L'AFFÛTAGE COUPAIT LA SORTIE LONGUE À 20 % DU VOLUME DÈS J−20. Cas réel (prépa
    // marathon, 28/09/2026) : 10 km à J−20 et 8 km à J−13 pour un bloc culminant à
    // 26 km — bien en dessous de tous les plans de référence (Higdon ≈ 60 % puis 40 % de la
    // plus longue, Pfitzinger ≈ 85 % puis 65 %). On garde la sortie longue en DÉCRUE, depuis
    // la plus longue du bloc : 75 % à J−20, 55 % à J−13 — sans jamais dépasser la moitié du
    // volume de la semaine, ni le pic visé. La semaine de course, elle, n'en a pas (autoPlan).
    const part = semainesAvantCourse == null ? null : semainesAvantCourse >= 2 ? 0.75 : semainesAvantCourse === 1 ? 0.55 : null;
    if (part != null && reference != null && reference > 0) {
      return Math.max(1, Math.round(Math.min(reference * part, weeklyKm * 0.5, peak ?? Infinity)));
    }
    // Semaine de course, ou appel sans référence : on coupe pour de bon.
    return Math.max(1, Math.round(Math.min(weeklyKm * 0.20, peak ?? Infinity)));
  }

  // Sans objectif de course, rien ne dit quelle distance viser : on s'en tient à la part
  // du volume, comme avant. On n'invente pas un pic qui n'a pas de raison d'être.
  if (peak == null) return Math.max(1, Math.round(weeklyKm * share));

  // 1. Progression vers le pic, bornée à +2 km par semaine au-dessus de la plus longue
  //    sortie réellement courue.
  //
  //    L'incrément se compte en `weekIndex` et NON en `weekIndex + 1` : la semaine 0 est
  //    la semaine en cours, on n'y a encore rien progressé. Avec `+1`, la borne partait
  //    déjà à +2 km et la rampe linéaire passait dessous sans jamais la toucher — un
  //    garde-fou qui ne se déclenchait jamais (relevé par le test : bond de 13 à 16 km).
  const progress = Math.min(1, weekIndex / Math.max(1, weeksToPeak));
  const wanted = Math.min(
    current + (peak - current) * progress,
    current + 2 * weekIndex,
    peak,
  );

  // 2. Garde-fou dur : au-delà de la MOITIÉ du volume hebdomadaire, la sortie longue
  //    déséquilibre la semaine et blesse. On ne descend cependant jamais sous ce que
  //    l'athlète COURT DÉJÀ — prescrire 9 km à quelqu'un qui vient d'en courir 26 était
  //    le défaut d'origine, le corriger par un plafond l'aurait réintroduit.
  //
  //    `byVolume` n'est délibérément PAS utilisé comme plancher : un coureur à 70 km/semaine
  //    dont la plus longue sortie est de 10 km ne doit pas sauter à 24 km sous prétexte que
  //    son volume le permettrait. C'est la durée d'UNE sortie qui blesse, pas le ratio.
  //
  //    Quand ce plafond mord — volume trop bas pour la distance visée — `longRunGap` le
  //    signale au lieu de le taire.
  const ceiling = Math.max(weeklyKm * 0.5, current);
  return Math.max(1, Math.round(Math.min(wanted, ceiling)));
}

/**
 * L'écart entre ce que la préparation atteindra et ce que la course demande.
 *
 * C'est le point le plus important de ce fichier : quand la montée en charge ne suffit
 * pas à préparer la distance visée, on le DIT au lieu de prescrire une sortie longue de
 * 12 km pour un marathon en laissant croire que c'est la bonne.
 */
export function longRunGap(peakPlanned: number, peakNeeded: number | null, raceKm: number | null, parSaut = false): string | null {
  if (peakNeeded == null || raceKm == null) return null;
  // Une sortie longue « planifiée » à 0 km n'est pas un plan trop court : c'est l'absence de
  // plan (course passée, VMA inconnue). On ne fabrique pas un « plafonnera à ~0 km ».
  if (!(peakPlanned > 0)) return null;
  if (peakPlanned >= peakNeeded * 0.85) return null;
  const km = raceKm.toLocaleString("fr-FR", { maximumFractionDigits: 1 });
  return `⚠️ PRÉPARATION INSUFFISANTE POUR LA DISTANCE : au rythme de progression actuel, la plus longue sortie de la préparation plafonnera à ~${peakPlanned} km pour une course de ${km} km (il en faudrait ~${peakNeeded}). Dis-le-lui clairement et propose l'un des deux : ${parSaut ? "se donner plus de semaines, car une sortie ne s'allonge que peu à la fois (blessures)," : "augmenter la fréquence des sorties pour faire monter le volume,"} ou viser une distance plus courte cette fois-ci. Ne fais pas comme si le plan préparait la course.`;
}
