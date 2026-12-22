import { PROGRAMMES, type CleProgramme } from "@/lib/plans/catalogue";
import { PRIX_AFFICHES, euros } from "@/lib/billing/prix";
import type { Acces, LecturePlan } from "@/lib/billing/access";

// ─────────────────────────────────────────────────────────────────────────────
//  DÉMARRER UN PLAN = FIXER L'OBJECTIF DE COURSE DU COACH (15/12/2026).
//
//  ⚠️ DÉFAUT RÉEL. Cyprien, 15/12/2026, sur la page « Plans d'entraînement » : « est-ce que
//  ces plans fonctionnent ? je ne vois pas de bouton lancer ». Un clic sur une carte
//  n'ouvrait qu'un TABLEAU (`genererPlan`), calculé dans le navigateur : rien n'était
//  enregistré, rien n'atteignait le coach. Le plan glissant (`buildWeekPlan`) ne lit pas ce
//  catalogue ; il lit l'objectif de course `race_objective`.
//
//  Démarrer un plan « course » réutilise donc le SEUL mécanisme qui branche une course sur
//  le coach : `POST /api/objective` → `setRaceObjective` (même route que la carte Objectif
//  du tableau de bord). Aucun nouveau stockage. Les quatre plans sans course (débuter,
//  vitesse, blessure, poids) n'ont pas d'objectif à poser : ils restent des repères, et
//  l'écran le dit au lieu de proposer un bouton qui ne ferait rien.
//
//  Fonctions pures : aucun import serveur, utilisables dans le composant client et testées
//  telles quelles (tests/plans-demarrer.test.ts).
// ─────────────────────────────────────────────────────────────────────────────

/** Les plans qui visent une course datée, donc qu'on peut brancher sur le coach. */
export const PLANS_A_DEMARRER: readonly CleProgramme[] = ["km5", "km10", "semi", "marathon", "trail"];

export function peutDemarrer(cle: CleProgramme): boolean {
  return PLANS_A_DEMARRER.includes(cle) && PROGRAMMES[cle].distanceKm != null;
}

const JOUR = /^\d{4}-\d{2}-\d{2}$/;

/** `jour` + `n` jours, en date civile (AAAA-MM-JJ), sans dépendre du fuseau de la machine. */
export function decalerJour(jour: string, n: number): string {
  if (!JOUR.test(jour)) return jour;
  const [a, m, j] = jour.split("-").map(Number);
  const d = new Date(Date.UTC(a, m - 1, j + n));
  return d.toISOString().slice(0, 10);
}

/** La date de course proposée : aujourd'hui (jour civil du coureur) + la durée du plan. */
export function dateCibleParDefaut(aujourdhui: string, semaines: number): string {
  return decalerJour(aujourdhui, Math.max(1, Math.round(semaines)) * 7);
}

/** Secondes → heures, minutes, secondes (pour pré-remplir les cases du chrono). */
export function chronoEnParties(secondes: number | null | undefined): { h: string; m: string; s: string } {
  if (!(Number(secondes) > 0)) return { h: "", m: "", s: "" };
  const t = Math.round(Number(secondes));
  const h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), s = t % 60;
  return { h: h ? String(h) : "", m: String(m), s: s ? String(s) : "" };
}

/** ⚠️ AUCUN PLAFOND : « 90 » minutes valent 1 h 30, pas 59 min. Plafonner changeait en silence
 *  le chrono saisi (240 min pour un marathon partaient en 0:59:00) et le coach l'aurait cru. */
export function partiesEnSecondes(p: { h: string; m: string; s: string }): number {
  const n = (v: string) => { const x = Number(v); return Number.isFinite(x) && x > 0 ? Math.floor(x) : 0; };
  return n(p.h) * 3600 + n(p.m) * 60 + n(p.s);
}

export type ErreurDemarrage = "date" | "chrono" | null;

/**
 * Ce qui empêche d'enregistrer : une date absente, illisible ou déjà passée (la course du
 * jour même ne laisse aucune préparation, le coach la verrait comme un objectif échu le
 * lendemain), ou un chrono absent — la route l'exige, et c'est lui qui donne l'allure.
 */
export function verifierDemarrage(o: { raceDate: string; aujourdhui: string; secondes: number }): ErreurDemarrage {
  if (!JOUR.test(o.raceDate) || o.raceDate <= o.aujourdhui) return "date";
  if (!(o.secondes > 0)) return "chrono";
  return null;
}

/**
 * Le corps envoyé à `POST /api/objective`, au format exact qu'elle attend
 * (`{race, distanceKm, targetTime "h:m:s", raceDate, officielle}`).
 * Un nom saisi = une course officielle ; aucun nom = un défi personnel, qui reçoit un nom
 * lisible (il s'affiche au tableau de bord, au calendrier et sur la montre).
 */
export function corpsObjectif(o: {
  cle: CleProgramme; nom: string; nomParDefaut: string; raceDate: string; secondes: number;
}): { race: string; distanceKm: number; targetTime: string; raceDate: string; officielle: boolean } {
  const distanceKm = PROGRAMMES[o.cle].distanceKm;
  if (distanceKm == null) throw new Error(`le plan « ${o.cle} » ne vise aucune course`);
  const nom = o.nom.trim().slice(0, 80);
  const t = Math.round(o.secondes);
  const h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), s = t % 60;
  return {
    race: nom || o.nomParDefaut.slice(0, 80),
    distanceKm,
    targetTime: `${h}:${m}:${s}`,
    raceDate: o.raceDate,
    officielle: nom.length > 0,
  };
}

// ─────────────────────────────────────────────────────────────────────────────
//  CE QUE FAIT LA FORMULE DU COUREUR, DIT SOUS LE BOUTON (15/12/2026).
//
//  Cyprien : « tout le monde peut avoir accès aux plans même sans abonnement. Sans
//  abonnement : pas spécifique du tout, il met son objectif et on lui crée des séances
//  faisables. Avec l'abonnement : des séances bien plus spécifiques, qui analysent ses
//  anciennes séances, son sommeil… ». Le moteur fait déjà cette différence
//  (`lectureDuCoach` → `buildAthleteContext({ objectifSeul | essentielle })`) ; l'écran,
//  lui, promettait à tous un plan « ajusté chaque jour à ta forme ».
//
//  ⚠️ LES PRIX VIENNENT DE `lib/billing/prix`, jamais d'un nombre recopié dans un libellé.
// ─────────────────────────────────────────────────────────────────────────────

/** La formule vue par l'écran des plans : ce que lit son plan, et l'essai restant. */
export type FormulePlan = { lecture: LecturePlan; etat: Acces; joursEssai: number | null };

/** Les libellés utilisés (sous-ensemble de `PlansDict`, `app/dashboard/plans/plansI18n`). */
export type TextesFormule = Record<
  "formuleObjectif" | "formuleEssentielle" | "formuleComplete" | "formuleEssai" | "ajoutGratuit" | "ajoutStarter" | "ajoutEssai", string>;

/**
 * La phrase « ce que fait ta formule » et, s'il y a lieu, « ce que l'abonnement ajoute ».
 * `ajout` est `null` pour Premium : il n'y a rien au-dessus.
 *
 * ⚠️ `avecPrix: false` DANS L'APPLI DES STORES (22/12/2026, audit App Store, règle 3.1.1) : ces prix sont
 * ceux du SITE ; l'écran d'achat de l'appli affiche ceux d'Apple. Les parenthèses de prix s'en vont.
 */
export function textesFormule(f: FormulePlan, t: TextesFormule, lang: string, avecPrix = true): { lit: string; ajout: string | null } {
  const v = {
    starter: euros(PRIX_AFFICHES.starter.mois, lang),
    premium: euros(PRIX_AFFICHES.premium.mois, lang),
    n: String(f.joursEssai ?? ""),
  };
  const r = (g: string) => (avecPrix ? g : g.replace(/ \(\{(?:starter|premium)\}[^)]*\)/g, "")).replace(/\{(\w+)\}/g, (_, k: keyof typeof v) => v[k] ?? "");
  if (f.lecture === "objectif") return { lit: r(t.formuleObjectif), ajout: r(t.ajoutGratuit) };
  if (f.lecture === "essentielle") return { lit: r(t.formuleEssentielle), ajout: r(t.ajoutStarter) };
  // Lecture complète : l'essai le dit (et dit ce qui suit), Premium n'a rien à ajouter.
  if (f.etat === "essai" && f.joursEssai != null) return { lit: r(t.formuleEssai), ajout: r(t.ajoutEssai) };
  return { lit: r(t.formuleComplete), ajout: null };
}
