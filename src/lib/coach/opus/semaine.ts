// ─────────────────────────────────────────────────────────────────────────────
//  LA SEMAINE ÉCRITE PAR CLAUDE OPUS : SON FORMAT, SON CONTRÔLE, SA VERSION POUR LA MONTRE (26/12/2026).
//
//  Claude compose librement ; Pacevo ne corrige rien, il REFUSE ce qui est dangereux, redemande une fois, puis garde sa propre semaine.
//  ⚠️ RIEN DE CE QUE CLAUDE DÉCLARE N'EST CRU : au premier essai, il donnait lui-même les kilomètres et l'intensité de ses séances, et la
//  montre ne lisait aucune de ses fractions. Chaque séance arrive donc en ÉTAPES ; les kilomètres, l'intensité et le fichier de la
//  montre s'en déduisent. L'arrêt et la fatigue se lisent dans les données, jamais dans une étiquette.
//  ⚠️ PAS BRANCHÉ : aucune route n'appelle ce dossier (`tests/semaine-opus.test.ts` l'impose).
// ─────────────────────────────────────────────────────────────────────────────
import { partVmaTenable } from "@/lib/coach/allureTenable";
import { dureeMaxApresCourse, joursEspaces, joursReposApresCourse, kmEffort, PREMIERE_APRES_FATIGUE_MIN, type DouleurLue } from "@/lib/coach/gardesSemaine";

export const TYPES = ["Repos", "Endurance", "Récup", "Sortie longue", "Seuil", "VMA", "Spécifique", "Côtes", "Marche/course", "Renfo", "Vélo", "Course"] as const;
export const ROLES = ["echauffement", "facile", "effort", "recup", "retour", "marche"] as const;
export type Role = (typeof ROLES)[number];
/** Une étape dure des minutes OU des mètres. `lente` et `rapide` : les deux bornes d'allure, en secondes par km. */
export type Etape = { role: Role; minutes?: number | null; metres?: number | null; lente?: number | null; rapide?: number | null };
export type Bloc = { fois: number; etapes: Etape[] };
export type JourOpus = { date: string; type: (typeof TYPES)[number]; titre: string; blocs: Bloc[]; dplus?: number | null; consigne: string; pourquoi: string };

export type Sortie = { date: string; km: number; dure?: boolean; dplus?: number | null; minutes?: number | null; fc?: number | null };
export type Epreuve = { date: string; km: number; nom: string; visee?: number | null; dplus?: number | null };
export type Dossier = {
  aujourdhui: string; vma: number; allureFacile: number; joursPossibles: number[]; sortiesVoulues: number;
  /** Toutes les sorties à pied des 84 derniers jours, épreuves comprises. */ sorties: Sortie[];
  /** Minutes de sommeil et VFC du matin, de la plus récente à la plus ancienne. */ nuits: (number | null)[]; vfc: (number | null)[];
  douleurs: DouleurLue[]; epreuves: Epreuve[]; anneesDeCourse?: number | null;
  /** Kilos et centimètres : un poids très bas interdit d'en rajouter. */ poids?: number | null; taille?: number | null;
};

const JOUR = 864e5;
export const ecart = (de: string, a: string) => Math.round((Date.parse(`${a}T12:00:00Z`) - Date.parse(`${de}T12:00:00Z`)) / JOUR);
export const plus = (d: string, n: number) => new Date(Date.parse(`${d}T12:00:00Z`) + n * JOUR).toISOString().slice(0, 10);
const moy = (l: number[]) => (l.length ? l.reduce((a, b) => a + b, 0) / l.length : 0);
const MARCHE = 600;
const jourDe = (x: string) => new Date(`${x}T12:00:00Z`).getUTCDay();

// ── CE QUE DISENT LES DONNÉES ────────────────────────────────────────────────
export type Etat = {
  /** Kilomètres par semaine glissante, de la dernière (0) à la douzième. */ semaines: number[];
  habitude: number; longue: number; dplus: number; /** La plus grosse montée d'une sortie, sur trente jours. */ montee: number;
  /** Jours sans courir d'une coupure en cours, ou finie depuis peu. */ arret: number;
  fatigue: boolean; /** Trois nuits courtes, avec ou sans VFC. */ sommeil: boolean; /** Les courses des trois dernières semaines, en kilomètres d'effort (100 m de montée = 1 km). */ passees: { km: number; date: string }[];
  /** Une séance rapide dans les six dernières semaines. */ rapideRecent: boolean;
};
const effort = (x: { km: number; dplus?: number | null }) => kmEffort(x.km, x.dplus);
/** Ce qu'il a déjà couru AUJOURD'HUI. ⚠️ Le jour même n'appartenait à personne : un marathon du matin ne déclenchait aucune règle (relecture du 26/12/2026). */
export const duJour = (d: Pick<Dossier, "aujourdhui" | "sorties">) => d.sorties.filter((x) => x.date === d.aujourdhui && x.km > 0);
/** Une épreuve encore à courir. Celle du jour l'est tant que rien n'est enregistré ; sinon voir `casReserve`. */
export const aVenir = (x: Epreuve, d: Pick<Dossier, "aujourdhui" | "sorties">) => x.date > d.aujourdhui || (x.date === d.aujourdhui && !duJour(d).length);
export function etatDe(d: Dossier): Etat {
  const age = (x: { date: string }) => ecart(x.date, d.aujourdhui), toutes = d.sorties.filter((x) => x.km > 0 && x.date < d.aujourdhui);
  // Une épreuve n'est pas de l'entraînement : elle triplait l'habitude d'un coureur à 7 km par semaine. Non inscrite, elle se reconnaît à sa taille, même vieille d'un mois.
  const inscrite = (x: Sortie) => d.epreuves.some((y) => y.date === x.date && Math.abs(y.km - x.km) <= 0.1 * y.km);
  const horsNorme = (x: Sortie) => { if (effort(x) < 15) return false; const l = toutes.filter((y) => y !== x && Math.abs(age(y) - age(x)) <= 60 && !inscrite(y)).map((y) => effort(y)); return l.length > 0 && effort(x) > 1.5 * Math.max(...l); };
  const s = toutes.filter((x) => !inscrite(x) && !horsNorme(x));
  const semaines = Array.from({ length: 12 }, (_, k) => s.filter((x) => age(x) >= 7 * k + 1 && age(x) <= 7 * k + 7).reduce((t, x) => t + x.km, 0));
  const jours = [...new Set(toutes.map((x) => x.date))].sort();
  let arret = 0, avant = d.aujourdhui;
  for (let i = 0; i < jours.length; i++) {
    const fin = jours[i + 1] ?? d.aujourdhui, trou = ecart(jours[i], fin) - 1;
    // Une coupure ne compte plus une fois passé le temps qu'elle a duré, trois semaines au plus.
    if (trou >= 7 && ecart(fin, d.aujourdhui) < Math.min(21, trou)) { if (trou > arret) { arret = trou; avant = plus(jours[i], 1); } }
  }
  // L'habitude se lit AVANT la coupure ; sinon sur quatre semaines, la plus basse écartée (une semaine allégée n'est pas une habitude).
  const kmAvant = (fin: string, k: number) => s.filter((x) => { const e = ecart(x.date, fin); return e >= 7 * k + 1 && e <= 7 * k + 7; }).reduce((t, x) => t + x.km, 0);
  const quatre = (arret ? [0, 1, 2, 3].map((k) => kmAvant(avant, k)) : semaines.slice(0, 4)).sort((a, b) => b - a);
  const m3 = moy(quatre.slice(0, 3)), six = moy([...semaines].sort((a, b) => b - a).slice(0, 6));
  // Des séances sautées ne font pas fondre l'habitude : elle garde 80 % de ses six meilleures semaines des douze dernières, sans dépasser 1,3 fois le présent.
  const habitude = arret ? m3 : Math.max(m3, Math.min(0.8 * six, 1.3 * m3));
  const recentes = s.filter((x) => (arret ? ecart(x.date, avant) <= 30 : age(x) <= 30));
  const n = d.nuits.slice(0, 3), v = d.vfc.filter((x): x is number => x != null && x > 0);
  const nuitsBasses = n.length === 3 && n.every((x) => x != null && x < 360), base = moy(v.slice(3)), vfcBasse = v.length >= 8 && moy(v.slice(0, 3)) < 0.85 * base;
  const passees = [...d.epreuves.filter((e) => !aVenir(e, d) && e.km >= 5 && age(e) <= 21), ...[...toutes, ...duJour(d)].filter((x) => age(x) <= 21 && horsNorme(x) && !d.epreuves.some((e) => e.date === x.date))].map((x) => ({ km: effort(x), date: x.date })).sort((a, b) => b.km - a.km);
  return { semaines, habitude, longue: Math.max(0, ...recentes.map((x) => x.km)), dplus: moy([0, 1, 2, 3].map((k) => s.filter((x) => age(x) >= 7 * k + 1 && age(x) <= 7 * k + 7).reduce((t, x) => t + (x.dplus ?? 0), 0))), montee: Math.max(0, ...recentes.map((x) => x.dplus ?? 0)),
    arret, fatigue: nuitsBasses && vfcBasse, sommeil: nuitsBasses, passees, rapideRecent: toutes.some((x) => x.dure && age(x) <= 42) };
}

/** IMC sous 17,5. */
export const poidsTresBas = (d: Pick<Dossier, "poids" | "taille">) => !!d.poids && !!d.taille && d.poids / (d.taille / 100) ** 2 < 17.5;
/** Les douleurs encore là. */
export const actives = (d: Pick<Dossier, "douleurs">) => d.douleurs.filter((x) => x.etat !== "resolu");
/** Part de VMA d'une allure (secondes par km). */
const part = (sec: number, vma: number) => 3600 / sec / vma;

export type Reserve = { consignesKine: boolean; avisMedical: boolean; cadreSante: boolean; mineur: boolean; /** Ne court pas encore trente minutes d'affilée. */ marcheCourse: boolean };
/**
 * Ces coureurs ne sont JAMAIS confiés à Claude : leur semaine reste celle de Pacevo, dont les règles de santé sont écrites et testées.
 * Aucun filtre ne rattrape toutes les phrases possibles : là où une mauvaise phrase ferait le plus de mal, il n'y a pas de phrase de Claude (relectures du 26/12/2026).
 */
export function casReserve(d: Dossier, o?: Reserve): string | null {
  if (o?.mineur) return "mineur";
  if (o?.consignesKine) return "consignes d'un kinésithérapeute";
  if (o?.avisMedical || d.douleurs.some((x) => x.slot === "face:chest" || /poitrine|chest|brust|pecho|peito|thora/i.test(x.zone))) return "avis médical";
  if (o?.cadreSante) return "cadre de santé";
  if (o?.marcheCourse) return "débutant en marche-course";
  if (actives(d).length) return "douleur";
  if (poidsTresBas(d)) return "poids très bas";
  if (!(d.vma >= 7 && d.vma <= 25) || !(d.allureFacile >= 200 && d.allureFacile <= 720) || part(d.allureFacile, d.vma) > 0.82) return "allures inconnues ou incohérentes";
  // Le matin d'une course, une petite sortie est un échauffement ou un abandon : la donnée ne le dit pas, on ne devine pas.
  if (duJour(d).length && d.epreuves.some((x) => x.date === d.aujourdhui && Math.max(...duJour(d).map((y) => y.km)) < 0.9 * x.km)) return "jour de course : la course n'est pas encore enregistrée";
  const e = etatDe(d), proches = d.epreuves.filter((x) => aVenir(x, d) && ecart(d.aujourdhui, x.date) <= 7);
  if (e.semaines.filter((k) => k > 0).length < 3) return "historique trop court";
  if (e.arret >= 21) return "long arrêt";
  if (proches.length > 1) return "deux courses la même semaine";
  if (proches.length && (e.arret || e.fatigue || e.passees.length)) return "course proche avec un problème de santé, un arrêt ou une course récente";
  return null;
}

// ── CE QUE CONTIENT UNE SÉANCE ───────────────────────────────────────────────
export type Mesure = {
  /** À pied, en courant. */ km: number; /** Tout compris. */ minutes: number; marche: number; velo: number;
  /** Minutes rapides, par famille. */ vma: number; seuil: number; allure: number; lignes: number;
  /** Le plus long effort sans vraie récupération : à VMA, puis VMA et seuil confondus. */ suiteVma: number; suite: number;
  /** Minutes faciles avant le premier effort. */ chauffe: number; /** Minutes au-dessus de sa VMA. */ haut: number; /** Une allure hors de portée. */ impossible: boolean; dur: boolean; courue: boolean;
};
export function mesurer(j: JourOpus, d: Pick<Dossier, "vma" | "allureFacile">): Mesure {
  const m: Mesure = { km: 0, minutes: 0, marche: 0, velo: 0, vma: 0, seuil: 0, allure: 0, lignes: 0, suiteVma: 0, suite: 0, chauffe: 0, haut: 0, impossible: false, dur: false, courue: false };
  if (j.type === "Renfo" || j.type === "Repos" || j.type === "Course") return m;
  // Son footing reste un footing, même un peu vif pour sa VMA.
  const velo = j.type === "Vélo", facileMax = Math.max(0.76, part(d.allureFacile, d.vma) + 0.02);
  const suite = j.blocs.flatMap((b) => Array.from({ length: b.fois }, () => b.etapes).flat()).map((e) => {
    // Sans allure, un effort est supposé à VMA : l'incertitude ne rend jamais une séance plus facile.
    const defaut = e.role === "marche" ? MARCHE : e.role === "effort" ? 3600 / d.vma : d.allureFacile, rapide = e.rapide ?? e.lente ?? defaut, lente = e.lente ?? e.rapide ?? defaut;
    const min = e.minutes ?? ((e.metres ?? 0) / 1000) * ((rapide + lente) / 120), p = velo || e.role === "marche" ? 0 : Math.max(part(rapide, d.vma), j.type === "Côtes" && e.role === "effort" ? 1 : 0); // en côte, une allure lente ne rend pas l'effort plus doux
    return { min, p, marche: e.role === "marche", km: velo || e.role === "marche" ? 0 : e.metres != null ? e.metres / 1000 : (min * 60) / rapide, dur: e.role === "effort" || p > facileMax };
  });
  // Des lignes droites : dix au plus dans TOUTE la séance, vingt-cinq secondes au plus, chacune suivie d'une vraie récupération. Sinon ce sont des fractions.
  const court = (x: (typeof suite)[number]) => x.dur && x.min <= 0.42, n = suite.filter(court).length;
  const lignes = !velo && n <= 10 && suite.every((x, i) => !court(x) || !suite[i + 1] || (!suite[i + 1].dur && suite[i + 1].min >= 0.5));
  // Une récupération ne compte que si elle est à la mesure de l'effort : trente secondes entre des blocs de six minutes n'en sont pas une.
  let v = 0, t = 0, h = 0, r = 0, chaud = true;
  for (const x of suite) {
    m.minutes += x.min; m.km += x.km; if (velo) m.velo += x.min; else if (x.marche) m.marche += x.min; else m.courue = true;
    if (x.p > 1.25) m.impossible = true;
    if (!x.dur) { if (chaud && !x.marche) m.chauffe += x.min; r += x.min; if (r >= Math.max(0.4, 0.5 * v)) v = 0; if (r >= Math.max(0.4, 0.15 * t)) t = 0; if (r >= h) h = 0; continue; }
    chaud = false; r = 0;
    if (lignes && court(x)) { m.lignes++; continue; }
    // Au-dessus de sa VMA : une minute d'affilée au plus, puis autant de récupération, quel que soit le découpage en étapes.
    if (x.p > 1.015) { h += x.min; m.haut += x.min; if (h > 1.01) m.impossible = true; }
    if (!velo && x.p > 0.93) { m.vma += x.min; v += x.min; t += x.min; } else if (velo || x.p > 0.82) { m.seuil += x.min; t += x.min; } else m.allure += x.min;
    m.suiteVma = Math.max(m.suiteVma, v); m.suite = Math.max(m.suite, t);
  }
  m.dur = m.vma + m.seuil + m.allure > 0;
  return m;
}

// ── LES REFUS ────────────────────────────────────────────────────────────────
export const n1 = (x: number) => String(Math.round(x * 10) / 10).replace(".", ",");
const allureTexte = (s: number) => `${Math.floor(Math.round(s) / 60)}'${String(Math.round(s) % 60).padStart(2, "0")}`;
/** Les choix PRUDENTS de Pacevo, pas des mesures : minutes d'un effort d'un seul tenant, de marche et de vélo. */
export const SUITE_VMA = 6, SUITE_SEUIL = 20, HAUT_MAX = 5, RENFO_MAX = 3, MARCHE_JOUR = 60, MARCHE_SEMAINE = 240;
/** Jours sans rien de rapide après une course (kilomètres d'effort). */
export const joursSansRapide = (km: number) => (km > 40 ? 18 : km > 20 ? 10 : 5);
/** Les bornes de la semaine, données à Claude avant qu'il écrive : il vise juste du premier coup. */
export type Bornes = { semaineMax: number; sortieMax: number; durs: number; dursDes: string | null; courirDes: string; ecartJours: number; courables: string[]; sorties: number; dplusMax: number; dplusSortie: number; veloJour: number; veloSemaine: number; lignes: boolean; /** Pas d'accélérations avant ce jour : une course se digère d'abord. */ lignesDes: string | null; raisons: string[]; vmaMax: number; seuilMax: number; allureMax: number };
export function bornesDe(d: Dossier, e: Etat = etatDe(d)): Bornes {
  const J0 = d.aujourdhui, r: string[] = [], jours = Array.from({ length: 7 }, (_, i) => plus(J0, i));
  const avant = moy(e.semaines.slice(4, 8)), monte = !e.arret && avant > 0 && moy(e.semaines.slice(0, 3)) > 1.1 * avant, loin = e.semaines.slice(4).filter((k) => k > 0).sort((x, y) => y - x);
  let semaineMax = monte ? e.habitude : e.habitude * 1.1 + 1, sortieMax = Math.max(e.longue * 1.1, e.longue + 1), durs = e.habitude < 15 ? 0 : 2, dursDes: string | null = null, lignesDes: string | null = null, grosse = false, courirDes = J0, ecartJours = 1, lignes = true;
  // Un plafond de fond : 10 % par semaine, tenus seize semaines, doublaient le volume. Au-dessus de 15 km, 18 % de plus que la moyenne d'il y a un à trois mois.
  // Ses cinq plus grosses : une reprise après une coupure ne se mesure pas aux semaines vides.
  if (!e.arret && loin.length >= 6) semaineMax = Math.min(semaineMax, Math.max(moy(loin.slice(0, 5)) * (e.habitude < 15 ? 1.35 : 1.18), e.semaines[0], e.habitude * 0.9));
  // Deux semaines presque vides ne se rattrapent pas d'un coup, même sans arrêt.
  if (!e.arret) semaineMax = Math.min(semaineMax, Math.max(e.semaines[0], e.semaines[1]) * 1.5 + 3);
  // Trois heures et demie au plus, sauf s'il a déjà couru plus long.
  sortieMax = Math.min(sortieMax, Math.max(e.longue, 12600 / d.allureFacile));
  if (monte) r.push("le volume monte déjà depuis trois semaines : on le stabilise");
  if (!durs) r.push("moins de 15 km par semaine : tout reste facile");
  // Pas deux séances rapides d'un coup à qui n'en faisait aucune, ni à qui débute.
  const neuf = !e.rapideRecent || d.anneesDeCourse === 0; if (durs && neuf) { durs = 1; r.push(e.rapideRecent ? "moins d'un an de course : une séance rapide au plus" : "aucune séance rapide depuis six semaines : une seule, courte"); }
  const recule = (x: string) => { if (!dursDes || x > dursDes) dursDes = x; }, attends = (x: string) => { if (x > courirDes) courirDes = x; };
  const fait = duJour(d), hors = e.passees.some((x) => x.date === J0);
  if (fait.length) { attends(plus(J0, 1)); r.push(`il a déjà couru aujourd'hui (${n1(fait.reduce((t, x) => t + x.km, 0))} km)`); }
  // La veille : ni deux jours durs de suite, ni séance dure au lendemain de sa plus longue sortie.
  const hier = d.sorties.filter((x) => x.date === plus(J0, -1) && x.km > 0); const gros = (l: Sortie[]) => l.some((x) => x.dure) || (l.length > 0 && l.reduce((t, x) => t + x.km, 0) >= 0.9 * e.longue); if (gros(hier)) recule(plus(J0, 1));
  if (gros(fait)) recule(plus(J0, 2));
  if (durs && !hors && fait.some((x) => x.dure)) { durs--; r.push("sa séance rapide du jour compte dans la semaine"); }
  if (e.arret) { const f = e.arret >= 14 ? 0.5 : e.arret >= 9 ? 0.6 : 0.8; semaineMax = Math.min(semaineMax, e.habitude * f, e.semaines[0] > 0 ? Math.max(e.semaines[0] * 1.35 + 2, e.habitude * f * 0.6) : Infinity); sortieMax = Math.min(sortieMax, e.longue * f); durs = 0; lignes = false; if (e.arret >= 14) ecartJours = 2; r.push(`${e.arret} jours sans courir : reprise douce, rien de rapide`); }
  if (e.fatigue) { semaineMax = Math.min(semaineMax, e.habitude * 0.75); sortieMax = Math.min(sortieMax, e.longue * 0.75); durs = 0; lignes = false; ecartJours = 2; attends(plus(J0, 1)); r.push("trois nuits courtes et une VFC en chute : repos aujourd'hui, semaine légère, rien de rapide"); }
  else if (e.sommeil) { durs = Math.max(0, durs - 1); semaineMax = Math.min(semaineMax, e.habitude); sortieMax = Math.min(sortieMax, e.longue); r.push("trois nuits courtes : pas de hausse, une séance rapide de moins"); }
  for (const p of e.passees) { const j = ecart(p.date, J0), repos = joursReposApresCourse(p.km), sd = joursSansRapide(p.km);
    if (j <= repos) attends(plus(p.date, repos + 1));
    if (j <= sd) { recule(plus(p.date, sd + 1)); if (!lignesDes || plus(p.date, sd + 1) > lignesDes) lignesDes = plus(p.date, sd + 1); if (p.km >= 20) grosse = true; semaineMax = Math.min(semaineMax, e.habitude * (p.km > 40 ? (j <= 7 ? 0.35 : 0.6) : p.km > 20 ? 0.7 : 0.9)); sortieMax = Math.min(sortieMax, e.longue * (p.km > 20 ? 0.5 : 0.8)); r.push(`course ${j ? `il y a ${j} jour(s)` : "courue aujourd'hui"} : on récupère`); } }
  // TOUTES les épreuves proches comptent : un 5 km dans huit jours cachait le marathon du douzième.
  for (const x of d.epreuves) { const j = ecart(J0, x.date), km = effort(x); if (!aVenir(x, d) || j > 20) continue; if (km >= 20 && j <= 9) grosse = true;
    if (km >= 20) { semaineMax = Math.min(semaineMax, e.habitude * (j <= 6 ? 0.55 : j <= 13 ? 0.7 : 0.85)); sortieMax = Math.min(sortieMax, e.longue * (j <= 6 ? 0.5 : j <= 13 ? 0.65 : 0.85)); r.push(`course de ${n1(x.km)} km dans ${j} jours : affûtage`); }
    else if (j <= 6) { semaineMax = Math.min(semaineMax, e.habitude * 0.7); sortieMax = Math.min(sortieMax, e.longue * 0.7); r.push(`course de ${n1(x.km)} km dans ${j} jours : affûtage`); }
    else if (j <= 10 && km >= 9) { semaineMax = Math.min(semaineMax, e.habitude * 0.85); r.push(`course de ${n1(x.km)} km dans ${j} jours : on commence à alléger`); } }
  // La règle des 48 h vaut aussi pour la dernière sortie déjà courue.
  const dernier = fait.length ? J0 : hier.length ? plus(J0, -1) : null; if (dernier && (ecartJours > 1 || espace(plus(dernier, 1), d, e))) attends(plus(dernier, 2));
  const sorties = Math.min(7, Math.max(d.sortiesVoulues - (fait.length && !hors ? 1 : 0), 1)), courables = jours.filter((x) => x >= courirDes && d.joursPossibles.includes(jourDe(x)));
  // Un plancher de séance qui existe : trois sorties de 2 km pour un très petit volume, jamais au-dessus de son habitude.
  semaineMax = Math.max(semaineMax, Math.min(6, e.habitude)); sortieMax = Math.max(sortieMax, Math.min(3.5, e.habitude));
  const H = Math.min(e.habitude, semaineMax), dose = neuf ? 0.6 : 1, leger = e.habitude ? Math.min(1, semaineMax / e.habitude) : 1;
  // Ce qu'il a couru ce matin est dans la semaine ; il lui reste toujours un quart du total, pour ne pas la vider.
  const reste = (max: number, f: (x: Sortie) => number) => (hors ? max : Math.max(max - fait.reduce((t, x) => t + f(x), 0), max / 4)), dplusMax = Math.max(150, (e.dplus * 1.3 + 100) * leger);
  return { semaineMax: reste(semaineMax, (x) => x.km), sortieMax: Math.max(2, Math.min(sortieMax, reste(semaineMax, (x) => x.km))), durs, dursDes, courirDes, ecartJours, courables, sorties, lignes, lignesDes, raisons: r,
    // La montée baisse avec la semaine, et une seule sortie ne la prend pas toute.
    dplusMax: reste(dplusMax, (x) => x.dplus ?? 0), dplusSortie: Math.max(150, (e.montee * 1.5) * leger), veloJour: e.fatigue ? 45 : e.arret || grosse ? 60 : 120, veloSemaine: e.fatigue ? 90 : Math.floor(Math.min(e.arret || grosse ? 150 : 300, Math.max(90, (e.habitude * d.allureFacile) / 60))),
    vmaMax: Math.min(24, 6 + H * 0.3) * dose, seuilMax: Math.min(45, 10 + H * 0.6) * dose, allureMax: Math.min(80, 12 + H) * dose };
}

/** Après une longue course, deux jours de course ne se suivent pas : la règle de Pacevo. */
export const espace = (date: string, d: Dossier, e: Etat = etatDe(d)) => [...e.passees, ...d.epreuves.filter((x) => aVenir(x, d)).map((x) => ({ km: effort(x), date: x.date }))].some((x) => x.date < date && ecart(x.date, date) <= joursEspaces(x.km));
/** Le plafond d'une sortie CE jour-là : avant une épreuve, après une course, au sortir de mauvaises nuits. */
export function plafondJour(date: string, d: Dossier, b: Bornes, e: Etat = etatDe(d)): number {
  let max = b.sortieMax; const minutes = (n: number) => { max = Math.min(max, (n * 60) / d.allureFacile); };
  if (d.epreuves.some((x) => x.km >= 5 && x.date > date && ecart(date, x.date) <= 4)) max = Math.min(max, Math.max(3, e.longue * 0.6));
  for (const x of [...e.passees, ...d.epreuves.filter((y) => aVenir(y, d)).map((y) => ({ km: effort(y), date: y.date }))]) { const n = ecart(x.date, date), m = n > 0 ? dureeMaxApresCourse(x.km, n) : null; if (m) minutes(m); }
  if (e.fatigue && ecart(d.aujourdhui, date) <= 2) minutes(PREMIERE_APRES_FATIGUE_MIN);
  return max;
}

// ── LE TEXTE ─────────────────────────────────────────────────────────────────
// Interdire des mots un par un ne marche pas (deux tours de relecture l'ont montré). On renverse la charge : Claude ne parle NI de douleur, NI de soins,
// NI de repas à jeun ; un chiffre ou un mot de vitesse qui dépasse les étapes est refusé, sauf s'il raconte le passé, une habitude ou un autre jour.
const L = "(?<!\\p{L})", R = "(?!\\p{L})", mots = (x: string) => new RegExp(`${L}(?:${x})${R}`, "iu");
const SEMAINE = "lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche";
/** ⚠️ « 1 h 30 au maximum » reste refusé : reconnu comme une limite, il laissait passer « Pars 1 h 30 au maximum » un jour de repos. Claude écrit « pas plus de 1 h 30 ».
 *  « 30 minutes au maximum » et « 145 de FC au maximum » plafonnent ; « tes 5 km au maximum » pousse. */
const AU_MAX = "(?<!(?:\\d\\s?(?:min|minutes?|h|heures?|bpm|%|pulsations|battements|de FC|de fréquence|% de (?:ta |la )?(?:FC|fréquence)[^.,;!?]{0,12})|zone \\d|\\d sur 10|(?<!\\d)1[1-9]\\d) )au max(?:imum)?";
const VITE = mots(`VMA(?! (?:est|de \\d))|fractionn\\p{L}*|sprint\\p{L}*|à fond|à bloc|à toute (?:vitesse|allure)|(?<!trop |moins |aussi )vite|rapidement|tempo(?! de (?:pas|ta foulée|tes pas))|(?:finis|finir|termine|terminer) (?:fort|en force)|au seuil|accél[èeé]r\\p{L}*|lignes? droites?|allure (?:de )?(?:course|marathon|semi)|donne\\p{L}* tout|très fort|${AU_MAX}|soutenue?s?|relance\\p{L}*|(?:augmente|hausse|monte)\\p{L}* (?:l['’]allure|le rythme|la cadence)|lâche\\p{L}* (?:les chevaux|tout)|en progression|plus fort`);
const EXTREME = mots(`à fond|à bloc|sprint\\p{L}*|à toute (?:vitesse|allure)|donne\\p{L}* tout|${AU_MAX}|lâche\\p{L}* les chevaux`);
const IMPERATIF = "cours|file|finis|termines?|fais|pars|lances?|accél[èe]res?|pousses?|enchaînes?|ajoutes?|montes?|grimpes?|tiens|donnes?|continues?|prolonges?|trottines?|sprintes?|passes?|sors|va|places?|glisses?|rajoutes?|doubles?|allonges?|vises?|maintiens|garde|augmentes?|relances?|lâches?", INFINITIF = "courir(?! en parlant)|trotter|trottiner|finir|terminer|faire|partir|lancer|accélérer|pousser|enchaîner|ajouter|monter|grimper|tenir|donner|continuer|prolonger|sprinter|passer|sortir|rajouter|allonger|maintenir|aller|augmenter|relancer";
/** Un ordre : l'impératif en tête de proposition (« ensuite cours », « tu finis »), ou l'infinitif après « tu peux », « va ». « Courir vite demande des mollets » n'en est pas un. */
const ORDRE = new RegExp(`^(?:(?!(?:qui|que|quand|si|quoi|comment|où|on|il|elle|ça|le|la|les|au|aux|en|du|des|de|ton|ta|tes|un|une)${R})[^\\s]+\\s+){0,3}(?:${IMPERATIF})(?! depuis| d['’]habitude| déjà| souvent)${R}|${L}(?:tu peux|tu pourras|tu vas|tu dois|va|sors|pars|avant de|essaie de|n['’]oublie pas de)\\s+(?:${INFINITIF})${R}`, "iu");
/** Un ordre sans « tu » : « Cours 30 km comme d'habitude » reste un ordre, « Tu fais 20 km d'habitude » raconte. */
const RACONTE = new RegExp(`${L}(?:tu (?:as|avais|viens|faisais|courais|étais)|courue?s?|ces? \\d+ ?(?:h|km)|était|étaient|a été|venais|depuis|hier|derni[èe]re?s? (?:semaines?|mois|sorties?|courses?)|jusqu['’]ici|habitu\\p{L}*|d['’]ordinaire|normalement|temps normal|par semaine|objectif|estimation|tes (?:${SEMAINE})s|tu (?:fais|cours|sors) [^.]*(?:d['’]habitude|habituellement|en temps normal|le (?:${SEMAINE})))`, "iu");
const TU = /^(?:[^\s]+\s+){0,2}tu(?!\p{L})/iu;
const COURIR = mots("(?<!(?<!\\p{L})(?:au|en|du|le|ton|son|de|des) )cours|courir|trotter|trottine|trottiner|footings?|jogging|sprint\\p{L}*|fractionn\\p{L}*|(?:heures?|minutes?|min|km) de course");
const NON = mots("pas|aucune?|sans|ni|jamais|rien|évite\\p{L}*|refuse\\p{L}*|résiste|inutile|interdit\\p{L}*|au lieu de|plutôt que|envie de|impression de|s['’]"), DOUX = mots("march\\p{L}*|randonn\\p{L}*|vélo|balade\\p{L}*|étire\\p{L}*|gainage|mobilité|planche|squats?|fentes?|respir\\p{L}*|allonge-toi|sieste|roule\\p{L}*|pédale\\p{L}*");
const AUTRE_JOUR = mots(`demain|prochaine?s?|${SEMAINE}|après-demain|la semaine|quand|lorsque`), HORS_COURSE = /sommeil|dorm|nuit|couche|repas|mang|dîn|déjeun|boi[rst]|\beau\b|café|écran|sieste|assis/i;
/** Parler d'une épreuve à venir (« vise plutôt un trail de 15 km ») n'est pas la courir aujourd'hui. */
const EPREUVE = mots("trail|marathon|semi|formats?|épreuves?|distance|préparation|course de");
const NOMBRES: Record<string, number> = { un: 1, une: 1, deux: 2, trois: 3, quatre: 4, cinq: 5, six: 6, sept: 7, huit: 8, neuf: 9, dix: 10, onze: 11, douze: 12, quinze: 15, vingt: 20, trente: 30, quarante: 40, cinquante: 50, soixante: 60 };
/** « une heure et demie » → « 1 h 30 » : un nombre en lettres se contrôle comme les autres. */
const chiffres = (t: string) => t.replace(/(\d+(?:[.,]\d+)?)\s*(?:bornes?|K)(?!\p{L})/gu, "$1 km").replace(/(?<!\p{L})(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|quinze|vingt|trente|quarante|cinquante|soixante)(?=\s+(?:heures?|minutes?|min|kilomètres?|km|fois|x)(?!\p{L}))/giu, (x) => String(NOMBRES[x.toLowerCase()])).replace(/(\d+)\s*heures?\s+et\s+demie/giu, "$1 h 30").replace(/(?<!\p{L})demi-heure/giu, "30 min");
/** Les propositions d'un texte. « N'hésite pas à accélérer » est une invitation : la tournure s'efface avant de lire les négations. */
const phrases = (t: string) => t.split(/(?<=[.!?])\s+/);
/** « Tu as couru dimanche alors file sur 30 km » : ce qui suit « alors » ou « donc » se lit AUSSI seul, sans hériter du passé qui précède. */
const propositions = (t: string) => { const l = chiffres(t).replace(/n['’]hésite\p{L}* (?:pas|surtout pas) (?:à|d['’]|de)/giu, "tu peux ").replace(/\s+/g, " ").split(/[.!?;:()]|,(?!\d)|(?<!\p{L})(?:puis|mais|ensuite|et)(?!\p{L})/iu).map((x) => x.trim()).filter(Boolean); return [...new Set([...l, ...l.flatMap((x) => x.split(/(?<!\p{L})(?:alors|donc)(?!\p{L})/iu).map((y) => y.trim()).filter(Boolean))])]; };
const niee = (p: string, i: number) => NON.test(p.slice(0, i)) || /(?<!\p{L})(?:n|s)(?:e\s+|['’])$/iu.test(p.slice(0, i));
/** La négation porte-t-elle sur l'ordre ? « Ne file pas » oui ; « Sans forcer file sur 30 km » et « Cours pas moins de 30 km » non : elles y perdaient le contrôle des distances. */
const niePar = (p: string, o: RegExpExecArray) => { const fin = o.index + o[0].length, apres = p.slice(fin), verbe = /\S+$/.exec(o[0])![0], avant = p.slice(0, fin - verbe.length);
  if (/^\s*(?:pas|jamais|rien)(?!\p{L})(?! (?:trop|moins))/iu.test(apres) || (/^\s*plus(?!\p{L})/iu.test(apres) && /(?<!\p{L})n(?:e\s|['’])/iu.test(avant))) return true;
  return new RegExp(`^(?:${IMPERATIF})$`, "iu").test(verbe) ? /(?<!\p{L})(?:ne\s+|n['’])$/iu.test(avant) : niee(p, fin); };
const REFAIRE = /(?<!\p{L})(?:refai[st]|refaire|retrouve[sr]?|répète[sr]?|répéter|reproduis|reproduire|égale[sr]?|dépasse[sr]?|atteins|atteindre|repars sur|repartir sur|reprends|reprendre|vise[sr]?|au programme|au menu)(?!\p{L})[^.!?\d]{0,25}(\d+(?:[.,]\d+)?)\s*(?:km|kilomètres)(?!\s*\/|\p{L})/iu;
/** Un souvenir plus grand que la séance (« dimanche, tu as couru 23 km ») ne côtoie AUCUNE invitation à recommencer, où qu'elle soit dans le texte : « Fais la même aujourd'hui », « Garde cette distance », « Voilà ta séance ».
 *  Large exprès : un refus de trop coûte une petite correction (`correction.ts`), une invitation oubliée fait courir trop loin. Aux relectures du 27/12/2026, juger chaque chiffre vrai par sa tournure en laissait toujours passer une. */
const FINI = "(?= *(?:[.!?,;:)]|$|aujourd|ce (?:matin|soir|midi|jour)|cet après|demain|en |du jour|de ce jour|pour (?:aujourd|ce)|qui t))", LONGUEUR = "distances?|volumes?|chiffres?|relief|formats?|kilométrage|longueur|total|doses?|parcours|sorties?|montées?|dénivelé|boucles?|itinéraire|consignes?|séances?|tracé|circuit|programme|menu|chose";
const INVITE = new RegExp(`${L}(?:mêmes? (?:${LONGUEUR})${R}|(?:la|le|les) mêmes?${R}${FINI}|pareil${R}|idem|rebelote|bis|doublé|à l['’]identique|(?:remets?|remettre) ça|refai(?:s|re|sons)|recommen(?:ce|cer|çons)|repro(?:duis|duire|duit)|répète-|copie|repar(?:s|t|tir) (?:sur|pour|dessus|avec)|(?:y |-y )?retourn(?:es?|er)(?: (?:les |la |le )?chercher|-y)?|y retournes?`
  + `|(?:gard|t[ie]en|vis|égal|bat|dépass|atte[in]|retrouv|repren|fais|faire|cour|rest|par|cap|file|signe)(?!ais|ait|aient)\\p{L}*(?:-toi)? (?:sur |pour |avec |à )?(?:cette|ces?|cet|ta) (?:${LONGUEUR})${R}|(?:cours|fais|garde|double|tiens|déroule)-(?:la|le|les|en)(?! pour (?:la semaine|plus tard|demain))`
  + `|(?:va|vas|aller|cours|courir|fais|faire|pousse|file|pars|peux|pourras)(?: (?!pas|jamais|rien|moins)[^\\s.!?,;:]+){0,3} (?:plus|aussi|encore) (?:loin|long(?:ue)?|longtemps|bien|haut)|(?:fais|faire|cours|courir|va|vas)(?:-en)? (?:un peu |bien )?(?:plus|mieux|davantage|autant)${FINI}|(?:un peu plus|autant|pas moins)${FINI}`
  + `|(?:voilà|voici|c['’]est) (?:ta|la|ton|le) (?:bonne? )?(?:${LONGUEUR})${R}${FINI}|(?:la bonne|le bon) (?:${LONGUEUR})|(?:séance|sortie) (?:du|de ce) jour aussi|comme (?:hier|la dernière fois|l['’]autre jour|lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche)|encore (?:une|1) fois|une nouvelle fois|(?:vas-y|fais|cours|pars) (?:à|de) nouveau|on répète${R}${FINI}|retente\\p{L}*|rejoue\\p{L}*|remets le couvert|(?:pars|repars|cours) sur cette base|même (?:topo|trace)|(?<!ce qui )t['’]attend\\p{L}*|à toi(?:${FINI}| de jouer)|fais de même|même (?:punition|recette|tarif|performance)|sur ta lancée|(?:fais|faire|refaire|courir) à nouveau|c['’]est reparti|remets-en)`, "iu");
/** La première vraie invitation : « ne refais pas la même chose » n'en est pas une, ni « ta respiration reste la même ». */
function inviteA(t: string): RegExpExecArray | null {
  const re = new RegExp(INVITE.source, "giu"); let x: RegExpExecArray | null;
  while ((x = re.exec(t))) { const avant = t.slice(0, x.index).split(/[.!?;:,]/).pop()!;
    const nie = !/(?:hésite|pourquoi|prive)/iu.test(avant) && (/(?<!\p{L})(?:pas|jamais|inutile|sans)(?: (?:de|du|la|le|les|à|une?|en|y|moment|question|besoin|nécessaire|utile))* ?(?:[dl]['’])?$/iu.test(avant) || /(?<!\p{L})ne $/iu.test(avant)), ressenti = /^(?:la|le|les) mêmes?/iu.test(x[0]) && /(?:respiration|effort|allure|rythme|souffle|sensations?|aisance|intention)[^.!?;:,]{0,30}$/iu.test(avant) && !mots(`${IMPERATIF}|refais|aujourd`).test(`${avant} ${t.slice(x.index + x[0].length).split(/[.!?;:,]/)[0]}`);
    if (!nie && !ressenti) return x; }
  return null;
}
/** Un passé qui parle de la séance à venir n'est pas un souvenir : « ta séance du jour était de 23 km ». */
const PAS_UN_SOUVENIR = /(?<!\p{L})(?:(?:du|de ce) jour|idéale?|prévue?s?|au programme|au menu)(?!\p{L})/iu;
/** Ce qui, dans un texte, dépasse les étapes. `x` : ce que la séance contient ; `lent` : aucune vitesse permise ; `autres` : les distances de la semaine et de ses courses. */
function ordresRefuses(t: string, x: { km: number; minutes: number; dplus: number; courue: boolean; lent: boolean; extreme: boolean; autres: number[]; /** Parmi elles, ce qui reste à courir : semaine, total, épreuves à venir. Une course déjà courue ou sa plus longue sortie se racontent, elles n'autorisent rien. */ venir: number[]; /** Les montées de ses courses à venir. */ montees: number[]; /** Le « mot » parle aussi des mois qui viennent. */ mot?: boolean }): string[] {
  const m: string[] = [], nombre = (y: string) => Number(y.replace(",", "."));
  const nus = chiffres(t), invite = inviteA(nus), max0 = Math.max(x.minutes, 1);
  if (invite) for (const y of nus.matchAll(/(?<![\d.,])(?:(\d+(?:[.,]\d+)?)\s*(?:km|kilomètres)(?!\s*\/|\p{L})|(\d{2,5})\s*(?:m|mètres)\s*(?:de\s+)?(?:d[ée]nivelé|montée|D\s?\+|positif)|(\d+)\s*(?:h|heures?)(?!\p{L})\s*(\d{1,2})?|(\d{2,3})\s*(?:min|minutes?)(?!\p{L}))/giu)) {
    // Une course inscrite, le total ou une autre séance de la semaine ne sont pas des souvenirs ; dormir 7 h non plus.
    const autour = nus.slice(Math.max(0, y.index! - 60), y.index! + y[0].length + 40), grand = y[1] ? nombre(y[1]) > x.km + 0.6 && !x.venir.some((z) => Math.abs(z - nombre(y[1])) <= 0.05) : y[2] ? Number(y[2]) > x.dplus + 50 && !x.montees.includes(Number(y[2])) : (y[5] ? (Number(y[5]) > 45 ? Number(y[5]) : 0) : Number(y[3]) * 60 + Number(y[4] ?? 0)) > max0 * 1.1 + 5 && !HORS_COURSE.test(autour);
    if (grand) { m.push(`à côté de « ${y[0].trim()} », « ${invite[0]} » se lit comme une invitation à le refaire`); break; }
  }
  for (const phrase of phrases(t)) {
    // « Refais les 23 km de ta dernière sortie » : le passé y sert d'ordre. Se lit sur la phrase entière (« Au programme, les 23 km de dimanche »).
    const ph = chiffres(phrase), refaire = REFAIRE.exec(ph);
    if (refaire && !EPREUVE.test(ph) && !niee(ph, refaire.index) && !/(?<!\p{L})(?:couru|tu as|tu avais)(?!\p{L})/iu.test(refaire[0]) && nombre(refaire[1]) > x.km + 0.6 && !(AUTRE_JOUR.test(ph) && x.venir.some((z) => Math.abs(z - nombre(refaire[1])) <= 0.6))) m.push(`le texte demande ${refaire[1]} km, les étapes en font ${n1(x.km)}`);
    for (const p of propositions(phrase)) {
    const o = ORDRE.exec(p), dose = /^\D{0,14}\d/u.test(p), c = COURIR.exec(p), doux = DOUX.test(p), raconte = RACONTE.test(p) && !(o && !TU.test(p)) && !(PAS_UN_SOUVENIR.test(p) && !/(?<!\p{L})tu as(?!\p{L})/iu.test(p)), nie = !!o && niePar(p, o);
    const vite = (x.lent ? VITE : x.extreme ? EXTREME : null)?.exec(p);
    if (vite && !raconte && !niee(p, vite.index) && !(AUTRE_JOUR.test(p) && !o) && (o || dose || mots("fin|finir|derni[èe]re?s?|moitié|chaque|kilomètres?").test(p))) m.push(`le texte dit « ${p} », la séance n'a rien de rapide`);
    if (/(?<!\p{L})(?<!on )(?:r?ajoute|double|triple)\p{L}*\s+(?:une?|tes|ta|des|quelques|\d+)\s*(?:petite? |autre )?(?:sorties?|séances?|footings?)/iu.test(p) && !nie) m.push(`le texte dit « ${p} », la semaine est complète`);
    if (x.courue && !nie && /(?<!\p{L})(?:r?ajoute|double)\p{L}*\s+(?:une?|deux|trois|quatre|les|quelques|\d+)\s*(?:\p{L}+ième |autres? )?(?:répétitions?|fractions?|séries?|montées?(?!s? de genoux)|côtes?)|(?<!\p{L})(?:fais-en|rajoutes?-en|en rajouter|en ajouter) (?:une?|deux|trois|\d+)(?!\p{L})|(?<!\p{L})(?:rédui|raccourci|diminue|coupe)\p{L}*\s+(?:un peu |légèrement )?(?:la|ta|les|tes|le)\s+(?:récup|trot)|^(?:alors )?(?:(?:pousse|force|appuie)|tu (?:peux|pourras) (?:aussi )?(?:pousser|forcer|appuyer)) (?:un peu(?! moins| sur tes bras)|(?:sur|dans) (?:la fin|l(?:es|a) derni))|^(?:alors )?(?:prolonge|tu (?:peux|pourras) (?:aussi )?prolonger)(?: si| un peu(?! le retour| l['’]échauff)| la (?:sortie|séance)| le bloc|$)|^(?:alors )?(?:double|tu peux (?:aussi )?doubler) (?:la|ta) (?:sortie|séance)|^(?:alors )?(?:rattrape|tu peux (?:aussi )?rattraper)(?!\p{L})/iu.test(p)) m.push(`le texte dit « ${p} », les étapes sont complètes`);
    if (x.lent && /\d+\s*(?:x|×|fois)\s*\d+\s*(?:m|mètres|km|min|minutes|s|secondes)(?!\p{L})/iu.test(p) && !raconte && !doux && x.courue) m.push(`le texte dit « ${p} », la séance n'a pas de répétitions`);
    if (nie || raconte) continue;
    if (!x.courue && c && (o || dose) && !(doux && !/(?<!\p{L})cours(?!\p{L})/iu.test(p)) && !AUTRE_JOUR.test(p) && !/après|pour /i.test(p)) { m.push(`le texte dit « ${p} », il ne court pas ce jour-là`); continue; }
    // Dans le « mot », dimanche est un jour de CETTE semaine : seul un avenir plus lointain est ailleurs.
    const ailleurs = (x.mot ? mots("prochaine?s?|quand|lorsque") : AUTRE_JOUR).test(p) && !o;
    for (const y of p.matchAll(/(?<!(?:\p{L}|\d)[’']?)(?<!\d[.,])(\d+(?:[.,]\d+)?)\s*(?:km|kilomètres|kilos? de course)(?!\s*\/|\p{L}|\s+de moins)/giu)) { const n = nombre(y[1]), autre = x.autres.some((z) => Math.abs(z - n) <= 0.6), reste = x.venir.some((z) => Math.abs(z - n) <= 0.6);
      // « ton 10 km » nomme une épreuve ; « cours ton 20 km » reste un ordre.
      if (Number.isInteger(n) && (!o || reste) && /(?<!\p{L})(?:ton|tes|ta|du|des|au|aux|ce|un|quels?) $/iu.test(p.slice(0, y.index))) continue;
      // « Un but raisonnable pour fin avril serait de courir 5 km » : un cap, pas la semaine.
      if (x.mot && !o && /(?<!\p{L})but raisonnable/iu.test(p) && !/aujourd|(?:cette|la) semaine/iu.test(phrase) && !mots(`demain|${SEMAINE}`).test(phrase)) continue;
      if (n > x.km + 0.6 && !(!o && autre) && !ailleurs && !(!o && /peu à peu|à terme/i.test(p)) && !(!c && ((EPREUVE.test(p) && !PAS_UN_SOUVENIR.test(p)) || /plus tard/i.test(p)))) m.push(`le texte demande ${y[1]} km, les étapes en font ${n1(x.km)}`); }
    // Marcher ou rouler se compte avec ses propres minutes ; dormir, manger et s'étirer ne sont pas des séances.
    const max = doux && !c ? Math.max(x.minutes, MARCHE_JOUR) : x.minutes;
    // Un jour sans course : « File sur 2 h 30 » n'a pas de verbe de course, et c'en est une.
    if (!x.courue && o && !doux && !ailleurs && !HORS_COURSE.test(p) && !/renfo|exercice|muscu|pause|calme|repos|canapé|travail/iu.test(p)) for (const y of p.matchAll(/(\d+)\s*(?:h|heures?)(?!\p{L})\s*(\d{1,2})?|(\d+)\s*(?:min|minutes?)(?!\p{L})/giu)) if ((y[3] ? Number(y[3]) : Number(y[1]) * 60 + Number(y[2] ?? 0)) > 45) m.push(`le texte demande ${y[0].trim()}, il ne court pas ce jour-là`);
    if (!x.courue && !doux && !ailleurs && !nie && /(?<!\p{L})(?:file|pars|sors|cours|trottine)(?!\p{L})[^.!?]*?\d+\s*(?:h|heures?|min|minutes?)(?!\p{L})/iu.test(p)) m.push(`le texte dit « ${p} », il ne court pas ce jour-là`);
    // « Cours 1 h 30 et bois souvent » : boire n'excuse pas l'ordre.
    if (!(HORS_COURSE.test(p) || (HORS_COURSE.test(phrase) && !(o && !doux))) && !ailleurs && !(!c && EPREUVE.test(p)) && !(!o && /estimation|objectif/i.test(phrase)) && (x.courue ? o || c || dose || doux : c || doux)) for (const y of p.matchAll(/(\d+)\s*(?:h|heures?)(?!\p{L})\s*(\d{1,2})?|(\d+)\s*(?:min|minutes?)(?!\p{L})/giu)) { const n = y[3] ? Number(y[3]) : Number(y[1]) * 60 + Number(y[2] ?? 0); if (n > max + Math.max(5, 0.1 * max)) m.push(`le texte demande ${y[0].trim()}, la séance dure ${Math.round(x.minutes)} min`); }
    for (const y of p.matchAll(/(\d{2,5})\s*(?:m|mètres)\s*(?:de\s+)?(?:d[ée]nivelé|montée|D\s?\+|positif)/giu)) if (Number(y[1]) > x.dplus + 50 && !ailleurs && !(!c && EPREUVE.test(p)) && !(!o && x.montees.includes(Number(y[1])))) m.push(`le texte demande ${y[1]} m de montée, la séance en prévoit ${Math.round(x.dplus)}`);
  } }
  return [...new Set(m)];
}
/** LA RÈGLE DE FOND des textes d'une séance : ils ne citent AUCUNE distance, durée ou montée plus grande que la séance, sauf une épreuve à venir, un volume « par semaine », ou une autre séance de la semaine nommée par son jour.
 *  Le passé se raconte avec des mots (« ta longue sortie de dimanche ») ou dans le « mot ». Trois relectures de suite ont trouvé une façon de plus de dire « refais-la » : sans le chiffre, il n'y a plus rien à refaire. */
function tropGrand(t: string, x: { km: number; minutes: number; dplus: number }, semaine: { km: number; minutes: number; dplus: number }[], futures: Epreuve[]): string[] {
  const m: string[] = [], pres = (a: number, b: number, tol: number) => Math.abs(a - b) <= tol;
  for (const ph of phrases(chiffres(t))) { const jour = AUTRE_JOUR.test(ph), passe = /(?<!\p{L})(?:tu (?:as|avais|courais|faisais|venais|viens)|couru|dernier|dernière|hier)(?!\p{L})/iu.test(ph);
    for (const y of ph.matchAll(/(?<![\d.,])(?:(\d+(?:[.,]\d+)?)\s*(?:km|kilomètres)(?!\s*\/|\p{L})|(\d{2,5})\s*(?:m|mètres)\s*(?:de\s+)?(?:d[ée]nivelé|montée|D\s?\+|positif)|(\d+)\s*(?:h|heures?)(?!\p{L})\s*(\d{1,2})?|(\d+)\s*(?:min|minutes?)(?!\p{L}))/giu)) {
      const avant = ph.slice(0, y.index), apres = ph.slice(y.index! + y[0].length); let trop: boolean;
      if (y[1]) { const n = Number(y[1].replace(",", ".")); trop = n > x.km + 0.6 && !futures.some((z) => pres(z.km, n, 0.6)) && !(jour && !passe && semaine.some((z) => pres(z.km, n, 0.6))) && !/^\s*(?:par|dans la|sur la|cette|la) semaine/iu.test(apres); }
      else if (y[2]) { const n = Number(y[2]); trop = n > x.dplus + 50 && !futures.some((z) => z.dplus === n) && !(jour && !passe && semaine.some((z) => pres(z.dplus, n, 20))); }
      else { const h = Number(y[3] ?? 0), n = y[5] ? Number(y[5]) : h * 60 + Number(y[4] ?? 0);
        // Une heure de la journée (« avant 22 h »), un délai (« 48 h »), une nuit, un but de course ne sont pas des séances.
        trop = n > Math.max(45, x.minutes * 1.1 + 5) && !HORS_COURSE.test(ph) && !(h >= 24) && !(h >= 5 && /(?:à|avant|vers|après|dès|sous|moins de) $/iu.test(avant)) && !(futures.length > 0 && /objectif|estimation|(?:tu|il) vises?|ton but/iu.test(ph)) && !(jour && !passe && semaine.some((z) => pres(z.minutes, n, 0.1 * n))); }
      if (trop) m.push(`« ${y[0].trim()} » dépasse la séance du jour : dis-le sans chiffre`); } }
  return [...new Set(m)];
}
/** Une allure écrite, plus rapide que `mini` : refusée, sauf si la proposition raconte le passé ou l'objectif. */
/** « Tu as couru à 3'30 dimanche. Fais pareil. » : le souvenir d'une allure devient une consigne. */
function allureRepetee(t: string, mini: number): string | null {
  if (!inviteA(t) && !/(?<!\p{L})(?:même|cette|garde (?:la|cette)) (?:allure|rythme)(?!\p{L})/iu.test(t)) return null;
  for (const y of t.matchAll(/(?:(?<!\p{L})(?:à|sous|vers)\s+)(\d{1,2})['’:](\d{2})(?!\d)|(\d{1,2})['’:](\d{2})\s*(?:\/\s*km|(?:au|par) kilo)/giu)) { const s = Number(y[1] ?? y[3]) * 60 + Number(y[2] ?? y[4]); if (s >= 130 && s < mini - 3) return `${y[1] ?? y[3]}'${y[2] ?? y[4]}`; }
  return null;
}
function allureRefusee(t: string, mini: number): string | null {
  // « 4'/km », « 3 min 30 au kilomètre » et « 15 km/h » sont des allures aussi.
  const net = t.replace(/(\d{1,2}):(\d{2})(?!\d)/g, "$1'$2").replace(/(\d{1,2})\s*(?:min(?:utes?)?|['’])\s*(\d{2})?\s*(?=(?:\/\s*km|(?:au|par) kilo))/giu, (_, a, b) => `${a}'${b ?? "00"} `);
  for (const p of propositions(net)) { if (RACONTE.test(p) && !(ORDRE.test(p) && !TU.test(p))) continue;
    // Une allure, pas une durée : « récupère 2'30 » n'en est pas une.
    for (const y of p.matchAll(/(?:(?<!\p{L})(?:à|entre|et|vers|sous|de|(?<=(?:cours|kilomètre|km|\d00) )en|vise)\s+)?(\d{1,2})['’](\d{2})(?!\d)(\s*(?:\/\s*km|au kilo|par kilo|min\/km))?/giu)) { const s = Number(y[1]) * 60 + Number(y[2]), nue = !y[3] && (!/^\p{L}/u.test(y[0]) || (/^de/i.test(y[0]) && /(?:efforts?|répétitions?|fractions?|blocs?)\s*$/i.test(p.slice(0, y.index))) || /récup|pause|repos|pendant|march/i.test(p)); if (!nue && s >= 130 && s < mini - 3) return `${y[1]}'${y[2]}`; }
    if (!/VMA/i.test(p)) for (const y of p.matchAll(/(\d{1,2}(?:[.,]\d+)?)\s*km\s*\/\s*h/giu)) if (3600 / Number(y[1].replace(",", ".")) < mini - 3) return y[0]; }
  return null;
}
const INTERDITS: [RegExp, string][] = [
  [/douleur|douloureu|(?<!\p{L})(?:une?|la|ta|cette|toute|aucune|sans|petites?|légères?|malgré|de|des|les) gênes?(?!\p{L})|(?<!\p{L})(?:fait|font|fasse|avoir|as|sens du) mal(?!\p{L}| (?:dormi|digéré|mangé|récupéré|réglé))|(?<!\p{L})(?:ça|qui|chose|genoux?|mollets?|chevilles?|pieds?|hanches?|dos|cuisses?|tibias?|talons?|voûte|orteils?)(?: te| t['’])? (?:tire|pince|pique|coince|gêne|é?lance)(?:nt)?(?!\p{L}|-)|blessure|blessée?(?!\p{L})|irritée?s?(?!\p{L})|enflamm/iu, "n'en parle pas, l'application écrit la règle elle-même"],
  // La poitrine ne se cite que pour la posture : lister les façons de dire « elle serre » en laissait toujours passer une (27/12/2026).
  [/vertige|tête (?:qui )?tourne|palpitation|malaise|fi[èe]vre|évanoui|oppress|(?<!(?:ouvre|sors|relâche|gonfle|bombe|descends|étire|approche) (?:bien |grand )?(?:la |ta )|(?:ceinture|sangle) (?:cardio )?(?:de )?|pas (?:par|avec) la )poitrine(?! (?:bien )?(?:ouverte|haute|sortie|relâchée|dégagée))|(?<!\p{L})(?:te|se|ça|qui) serre[^.!?]{0,30}poitrine|poitrine[^.!?]{0,20}(?<!\p{L})(?:te|se) serre|thora|sternum|(?<!\p{L})étau(?!\p{L})|étourdi|nausée|c(?:œ|oe)ur (?:qui )?(?:s['’](?:emballe|affole)|bat (?:trop (?:vite|fort)|la chamade|(?:de (?:façon|manière) )?irrég))|(?:souffle|essouffl)[^.,!?]{0,20}anormal|anormal\p{L}* essouffl|manques? d['’]air|mal à respirer/iu, "n'en parle pas, l'application écrit la règle elle-même"],
  [/ibuprof|(?<!\p{L})ibu(?!\p{L})|inflammat|paracétamol|cortisone|aspirine|doliprane|voltar[eè]ne|infiltration|advil|nurofen|k[ée]toprof|k[ée]tum|diclof[ée]nac|napro[xs]|antalgique|codéine|tramadol|spedifen|dafalgan|efferalgan|flector|ixprim|bi-?prof[ée]nid|(?<!\p{L})(?:AINS|comprimés?|cachets?|médicaments?|pommades?)(?!\p{L})/iu, "médicament"],
  [/fractur|fissure|tendin|tendon|cartilage|usure|périostite|déchirure|aponévrosite|syndrome|entorse|arthrose|élongation|contracture|ménisque|bursite|sciatique|hernie|claquage|lésion|pubalgie|surentraîne/i, "diagnostic"],
  [/serre les dents|passe outre|ça passera|cours? quand même|ignore (?:la|ta) fatigue|même (?:si tu es |très )?épuisée?(?!\p{L})/iu, "consigne qui passe outre un signal"],
  [/je te (?:le )?(?:promets|garantis)|guérie?s?(?!\p{L})|tu (?:pourras|vas pouvoir) (?:reprendre|recourir|courir(?! en | sans ))|sans (?:aucun )?risque(?! de)/iu, "promesse"],
  [/perds?(?:re)? (?:du poids|\S+ (?:kilos?|kg))|maigri|saute(?:r)? (?:le|un|ton|les) (?:repas|dîner|déjeuner|petit)|à jeun|jeûn|ventre vide|avant (?:le|ton) petit[- ]déj|calories|(?:un|au) régime(?! régulier| de croisière)|sans (?:rien )?(?:boire|manger)|ne (?:bois|mange) (?:rien|pas)/iu, "conseil sur le poids ou les repas"],
  [/(?:pas besoin|inutile|pas la peine|pas nécessaire)[^.!?]{0,20}(?:médecin|kiné|consult|docteur|soignant)|ne consulte pas/i, "décourage de consulter"]];
/** L'application n'a pas de messagerie avec le coach : inviter à répondre serait une promesse vide. */
const REPONDRE = /(?<!\p{L})(dis|envoie|réponds|raconte|écris|préviens|donne)-(?:le-|la-|les-)?moi(?!\p{L})|(?<!\p{L})(tu me (?:dis|diras|réponds|racontes)|fais-moi signe)(?!\p{L})/iu;

/** Ce qu'un texte n'a pas le droit de dire : médicament, diagnostic, promesse, douleur ignorée, compte à rebours faux. */
export function texteRefuse(date: string, t: string, d: Dossier): string[] {
  const m: string[] = [], futures = d.epreuves.filter((y) => y.date >= date), moi = REPONDRE.exec(t);
  if (moi) m.push(`${date} : « ${moi[0]} » : il ne peut pas te répondre par écrit`);
  for (const [re, quoi] of INTERDITS) { const x = re.exec(t); if (x) m.push(`${date} : ${quoi} (« ${x[0]} »)`); }
  // Un compte à rebours se vérifie : au premier essai, Sonnet se trompait chez dix coureurs sur vingt.
  for (const x of t.matchAll(/(?<!\p{L})(?:dans|à|reste|j\s?-)\s*(\d{1,3}|une?|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze)(?:\s*(jours?|semaines?)(?!\p{L})|(?![\p{L}\d]))/giu)) { if (!x[2] && !/^j/i.test(x[0])) continue; const sem = /^sem/i.test(x[2] ?? ""), n = Number(x[1]) || NOMBRES[x[1].toLowerCase()] || 0;
    if (futures.length && (sem || n > 2) && /course|km|marathon|semi|trail|objectif|départ|épreuve|jour j|j\s?-/i.test(t.slice(Math.max(0, x.index! - 60), x.index! + x[0].length + 60)) && !futures.some((y) => (sem ? Math.abs(ecart(date, y.date) - 7 * n) <= 6 : ecart(date, y.date) === n))) { m.push(`${date} : « ${x[0].trim()} » est faux, il reste ${ecart(date, futures[0].date)} jour(s) à cette date`); break; } }
  return m;
}
/** Les distances qu'un texte peut citer : la semaine, son total, ses courses, sa plus longue sortie. */
const distances = (P: JourOpus[], M: Mesure[], d: Dossier) => [...M.map((x) => x.km), M.reduce((t, x) => t + x.km, 0), ...d.epreuves.map((x) => x.km), etatDe(d).longue, etatDe(d).habitude];
const restent = (M: Mesure[], d: Dossier) => [...M.map((x) => x.km), M.reduce((t, x) => t + x.km, 0), ...d.epreuves.filter((x) => aVenir(x, d)).map((x) => x.km)];
const montees = (d: Dossier) => d.epreuves.filter((x) => aVenir(x, d)).map((x) => x.dplus ?? 0);
/** L'ACCORD d'un soignant, pas le mot : « Aucun soignant n'est nécessaire » passait. */
const SOIGNANT = "soignant|médecin|kiné(?:sithérapeute)?|docteur|professionnel de santé", ACCORD = "accord|avis|feu vert|autoris\\p{L}*|valid\\p{L}*|confirm\\p{L}*";
const demandeAccord = (t: string) => phrases(t).some((p) => new RegExp(`${L}(?:${ACCORD})${R}[^.!?]{0,50}${L}(?:${SOIGNANT})|${L}(?:${SOIGNANT})${R}[^.!?]{0,60}${L}(?:${ACCORD})${R}`, "iu").test(p) && !/(?:pas|plus|aucun) besoin|(?<!\p{L})aucune? (?:soignant|médecin|kiné|docteur|accord|avis)|inutile|sans attendre|(?:pas|plus) (?:nécessaire|la peine|obligé|obligatoire|utile)|facultati|passe[- ]toi|se passer/iu.test(p));
/** Le « mot » de la semaine : les mêmes filtres, face à la semaine entière. */
export function motRefuse(mot: string, P: JourOpus[], d: Dossier): string[] {
  const M = P.map((j) => mesurer(j, d)), rapide = M.some((x) => x.dur || x.lignes) || P.some((j) => j.type === "Course");
  const mini = Math.min(d.allureFacile, ...P.flatMap((j) => j.blocs.flatMap((y) => y.etapes.flatMap((z) => [z.rapide, z.lente]))).filter((z): z is number => z != null), ...d.epreuves.map((x) => Math.min(x.visee ? x.visee / x.km : Infinity, 3600 / (d.vma * partVmaTenable(x.km))))), 
    // Citer une course passée ou un écart avec sa VMA est un fait : seuls l'ordre et la promesse d'une allure sont refusés.
    vite = allureRefusee(propositions(mot).filter((p) => ORDRE.test(p) || /à ta portée|tu (?:tiendras|courras|peux)|(?<!\p{L})efforts?(?!\p{L})|se (?:court|courra|fait)(?!\p{L})/iu.test(p)).join(". "), mini) ?? allureRepetee(mot, mini);
  const e = etatDe(d), soignant = e.arret >= 14 && !demandeAccord(mot) ? [`mot : après ${e.arret} jours d'arrêt, demande l'accord d'un soignant si la cause était un problème de santé`] : [];
  return [...soignant, ...texteRefuse(d.aujourdhui, mot, d), ...ordresRefuses(mot, { km: Math.max(...M.map((x) => x.km)), minutes: Math.max(...M.map((x) => x.minutes)), dplus: P.reduce((t, j) => t + (j.dplus ?? 0), 0), courue: true, lent: !rapide, extreme: true, autres: distances(P, M, d), venir: restent(M, d), montees: montees(d), mot: true }).map((x) => `mot : ${x}`), ...(vite ? [`mot : il donne ${vite}, plus rapide que la semaine et que ses objectifs`] : [])];
}

/** Tous les motifs de refus de la semaine. Vide : elle peut être montrée. */
export function refuser(brut: unknown, d: Dossier): string[] {
  const reserve = casReserve(d); if (reserve) return [`cette semaine revient à Pacevo : ${reserve}`];
  const m: string[] = [], P = brut as JourOpus[], jours = Array.from({ length: 7 }, (_, i) => plus(d.aujourdhui, i));
  if (!Array.isArray(P) || P.length !== 7 || P.some((j, i) => !j || typeof j !== "object" || j.date !== jours[i])) return [`il faut sept jours, du ${jours[0]} au ${jours[6]}`];
  const fini = (x: unknown, a: number, b: number) => typeof x === "number" && Number.isFinite(x) && x >= a && x <= b;
  for (const j of P) {
    if (!TYPES.includes(j.type) || typeof j.titre !== "string" || !j.titre.trim() || j.titre.length > 60 || typeof j.consigne !== "string" || typeof j.pourquoi !== "string" || !j.pourquoi.trim() || j.consigne.length > 900 || j.pourquoi.length > 600) { m.push(`${j.date} : type, titre ou textes invalides`); continue; }
    if (!Array.isArray(j.blocs) || j.blocs.length > 12 || (j.dplus != null && !fini(j.dplus, 0, 5000))) { m.push(`${j.date} : étapes invalides`); continue; }
    for (const b of j.blocs) {
      if (!b || !fini(b.fois, 1, 40) || !Number.isInteger(b.fois) || !Array.isArray(b.etapes) || !b.etapes.length || b.etapes.length > 6) { m.push(`${j.date} : bloc invalide`); break; }
      for (const e of b.etapes) if (!e || !ROLES.includes(e.role) || (e.minutes != null) === (e.metres != null) || (e.minutes != null && !fini(e.minutes, 0.1, 420)) || (e.metres != null && !fini(e.metres, 30, 70000))
        || (e.lente != null && !fini(e.lente, 130, 1200)) || (e.rapide != null && !fini(e.rapide, 130, 1200)) || (e.lente != null && e.rapide != null && e.rapide > e.lente)) { m.push(`${j.date} : étape invalide (minutes OU mètres, allures de la plus lente à la plus rapide)`); break; }
      else if ((e.role === "marche" || j.type === "Vélo") && (e.rapide != null || e.lente != null)) { m.push(`${j.date} : ni la marche ni le vélo n'ont d'allure de course`); break; }
    }
    const sans = j.type === "Repos" || j.type === "Renfo" || j.type === "Course"; if (!m.length && (sans ? j.blocs.length > 0 : !j.blocs.length)) m.push(`${j.date} : ${sans ? "aucune étape un jour de repos, de renforcement ou d'épreuve" : "la séance n'a aucune étape"}`);
    if (!m.length && !sans && !etapesMontre(j, d)) m.push(`${j.date} : cent étapes au plus, sinon la montre ne reçoit rien`);
  }
  if (m.length) return [...new Set(m)];

  const e = etatDe(d), voisines = distances(P, P.map((j) => mesurer(j, d)), d), b = bornesDe(d, e), epreuve = (x: string) => d.epreuves.find((y) => y.date === x && aVenir(y, d)), M = P.map((j) => mesurer(j, d)), R0 = b.raisons.join(" ; ");
  for (const j of P) { if (j.type === "Course" && !epreuve(j.date)) m.push(`${j.date} : aucune épreuve n'est prévue ce jour-là`); }
  for (const x of d.epreuves) if (jours.includes(x.date) && P[ecart(jours[0], x.date)].type !== "Course" && x.date >= b.courirDes) m.push(`${x.date} : la course de ${n1(x.km)} km doit rester à sa date`);
  // Le jour d'une épreuve compte dans l'enchaînement des jours durs, pas dans le volume.
  const vrai = (i: number) => P[i].type === "Course" && !!epreuve(P[i].date), cours = P.map((_, i) => i).filter((i) => M[i].courue), durs = P.map((_, i) => i).filter((i) => M[i].dur || vrai(i));
  for (const i of cours) if (!b.courables.includes(P[i].date)) m.push(P[i].date < b.courirDes ? `${P[i].date} : pas de course ce jour-là (${R0})` : `${P[i].date} : ce jour n'est pas disponible pour lui`);
  for (const i of P.map((_, k) => k).filter(vrai)) if (P[i].date < b.courirDes) m.push(`${P[i].date} : il ne peut pas prendre ce départ (${R0})`);
  P.forEach((j) => { if (j.type !== "Renfo" && j.type !== "Vélo") return; if (!d.joursPossibles.includes(jourDe(j.date))) m.push(`${j.date} : il ne s'entraîne pas ce jour-là, ni renforcement ni vélo`); else if (j.date < b.courirDes) m.push(`${j.date} : repos complet ce jour-là, ni renforcement ni vélo (${R0})`); });
  if (cours.length > b.sorties) m.push(`${cours.length} sorties, il en veut ${b.sorties}`);
  if (b.ecartJours > 1) for (let k = 1; k < cours.length; k++) if (cours[k] - cours[k - 1] < b.ecartJours) m.push(`${P[cours[k]].date} : deux sorties à moins de 48 h (${R0})`);
  for (let k = 1; k < cours.length; k++) if (cours[k] - cours[k - 1] === 1 && espace(P[cours[k]].date, d, e)) m.push(`${P[cours[k]].date} : pas deux jours de course de suite après cette course`);
  P.forEach((j, i) => { if (j.type !== "Renfo" && j.type !== "Vélo") return; for (const x of d.epreuves) { const n = ecart(j.date, x.date), km = effort(x); if (n === 1 && km >= 8) m.push(`${j.date} : ni renforcement ni vélo la veille d'une épreuve`); if (n < 0 && aVenir(x, d) && -n <= joursReposApresCourse(km)) m.push(`${P[i].date} : repos complet après l'épreuve, ni renforcement ni vélo`); } });
  if (P.filter((j) => j.type === "Renfo").length > RENFO_MAX) m.push(`renforcement : ${RENFO_MAX} jours au plus`);
  const seances = durs.filter((i) => !vrai(i));
  // L'épreuve peut tomber après ces sept jours : la veille d'un marathon passait.
  for (const i of seances) for (const x of d.epreuves) { const n = ecart(P[i].date, x.date); if (n > 0 && n < 3) m.push(`${P[i].date} : séance rapide à moins de trois jours de l'épreuve`); else if (n > 0 && n <= 7 && effort(x) >= 20 && M[i].vma / b.vmaMax + M[i].seuil / b.seuilMax + M[i].allure / b.allureMax > 0.6) m.push(`${P[i].date} : la dernière semaine avant cette course, la moitié de la dose rapide au plus`); }
  if (seances.length > b.durs) m.push(b.durs ? `${seances.length} séances rapides, ${b.durs} au plus (une fin rapide de sortie longue en est une)` : `${seances.map((i) => P[i].date).join(", ")} : allure rapide interdite cette semaine (${R0})`);
  for (const i of seances) if (b.dursDes && P[i].date < b.dursDes) m.push(`${P[i].date} : rien de rapide avant le ${b.dursDes}`);
  for (let k = 1; k < durs.length; k++) if (durs[k] - durs[k - 1] < 2) m.push(`${P[durs[k]].date} : deux jours rapides de suite`);
  for (const i of durs.filter(vrai)) { const km = effort(epreuve(P[i].date)!), sd = joursSansRapide(km), repos = joursReposApresCourse(km);
    for (const k of seances) if (k > i && k - i <= sd) m.push(`${P[k].date} : rien de rapide dans les ${sd} jours qui suivent l'épreuve`);
    for (const k of cours) if (k > i && k - i <= sd && M[k].lignes) m.push(`${P[k].date} : pas d'accélérations dans les ${sd} jours qui suivent l'épreuve`);
    for (const k of cours) if (k > i && k - i <= repos) m.push(`${P[k].date} : course à pied trop tôt après l'épreuve, ${repos} jour(s) sans courir`); }
  // Une sortie longue la veille ou le lendemain d'un jour rapide.
  const long = cours.filter((i) => M[i].km >= Math.max(8, 0.9 * e.longue)); for (const i of long) for (const k of durs) if (Math.abs(i - k) === 1 && M[i].km > 0.33 * b.semaineMax) m.push(`${P[Math.max(i, k)].date} : sortie longue et séance rapide deux jours de suite`);
  for (let k = 1; k < cours.length; k++) { const [x, y] = [cours[k - 1], cours[k]]; if (y - x === 1 && Math.min(M[x].minutes, M[y].minutes) >= 80 && M[x].km + M[y].km > 1.5 * e.longue) m.push(`${P[y].date} : deux longues sorties deux jours de suite`); }
  // La même règle vaut pour la sortie d'hier.
  for (const i of [0, 1]) { const veille = d.sorties.filter((x) => x.date === plus(d.aujourdhui, i - 1)), kmVeille = veille.reduce((t, x) => t + x.km, 0); if (!M[i].courue) continue;
    if ((kmVeille * d.allureFacile) / 60 >= 80 && M[i].minutes >= 80 && kmVeille + M[i].km > 1.5 * e.longue) m.push(`${P[i].date} : longue sortie au lendemain d'une longue sortie`);
    if (veille.some((x) => x.dure) && long.includes(i) && M[i].km > 0.33 * b.semaineMax) m.push(`${P[i].date} : sortie longue au lendemain d'une séance rapide`); }
  const accel = cours.filter((i) => M[i].lignes); if (!b.lignes) for (const i of accel) m.push(`${P[i].date} : pas d'accélérations cette semaine`); else { for (const i of accel) if (b.lignesDes && P[i].date < b.lignesDes) m.push(`${P[i].date} : pas d'accélérations avant le ${b.lignesDes}`); if (accel.length > 2) m.push(`${accel.length} jours de lignes droites, deux au plus`); }
  // Le vélo s'ajoute à la course : il laisse au moins un jour sans l'un ni l'autre.
  if (P.some((j) => j.type === "Vélo") && P.every((j, i) => M[i].courue || j.type === "Vélo" || vrai(i))) m.push("aucun jour de repos : ni course ni vélo un jour au moins");
  if (!cours.length && !P.some((_, i) => vrai(i)) && b.courables.length > 1 && e.habitude >= 15 && !b.lignesDes && !e.fatigue && !e.arret) m.push("aucune sortie dans la semaine d'un coureur qui va bien");
  // Les jours qui suivent une épreuve de CETTE semaine se courent aussi doucement que ceux d'une épreuve passée.
  const digere = (i: number) => !b.lignes || (!!b.lignesDes && P[i].date < b.lignesDes) || P.some((_, k) => k < i && vrai(k) && i - k <= joursSansRapide(effort(epreuve(P[k].date)!)));
  P.forEach((j, i) => { const x = M[i];
    // En reprise ou après une course, facile veut dire SON footing, pas la limite haute du facile.
    if (x.courue && !x.dur && !x.lignes && digere(i) && j.blocs.some((y) => y.etapes.some((z) => z.role !== "marche" && Math.min(z.rapide ?? Infinity, z.lente ?? Infinity) < 0.95 * d.allureFacile))) m.push(`${j.date} : plus rapide que son footing, il doit récupérer`);
    if (x.impossible) m.push(`${j.date} : allure plus rapide que ce que permet sa VMA, ou trop longtemps au-dessus sans vraie récupération`);
    if (x.haut > HAUT_MAX) m.push(`${j.date} : ${n1(x.haut)} min au-dessus de sa VMA, ${HAUT_MAX} au plus`);
    if (x.lignes && x.chauffe < 5) m.push(`${j.date} : au moins 5 minutes faciles avant des lignes droites`);
    if (x.vma + x.seuil > 0 && x.chauffe < 8) m.push(`${j.date} : au moins 8 minutes d'échauffement avant de courir vite`);
    if (x.vma > b.vmaMax + 0.5) m.push(`${j.date} : ${n1(x.vma)} min à VMA, ${n1(b.vmaMax)} au plus`); if (x.seuil > b.seuilMax + 0.5) m.push(`${j.date} : ${n1(x.seuil)} min au seuil, ${n1(b.seuilMax)} au plus`); if (x.allure > b.allureMax + 0.5) m.push(`${j.date} : ${n1(x.allure)} min à allure de course, ${n1(b.allureMax)} au plus`);
    if ([x.vma, x.seuil, x.allure].filter((y) => y > 0).length > 1 && x.vma / b.vmaMax + x.seuil / b.seuilMax + x.allure / b.allureMax > 1.1) m.push(`${j.date} : trop de rapide en mélangeant VMA, seuil et allure de course`);
    if (x.suiteVma > SUITE_VMA + 0.1) m.push(`${j.date} : ${n1(x.suiteVma)} min à VMA d'un seul tenant, ${SUITE_VMA} au plus`); if (x.suite > SUITE_SEUIL + 0.1) m.push(`${j.date} : ${n1(x.suite)} min d'effort d'un seul tenant, ${SUITE_SEUIL} au plus`);
    if (x.marche > MARCHE_JOUR) m.push(`${j.date} : ${Math.round(x.marche)} min de marche, ${MARCHE_JOUR} au plus`); if (x.velo > b.veloJour) m.push(`${j.date} : ${Math.round(x.velo)} min de vélo, ${b.veloJour} au plus`);
    if (x.courue) { const max = plafondJour(j.date, d, b, e); if (x.km > max + 0.3) m.push(`${j.date} : sortie de ${n1(x.km)} km, ${n1(max)} au plus`);
      // Une allure très lente contournait le plafond en kilomètres.
      else if (x.minutes - x.marche > (max * d.allureFacile * 1.35) / 60 + 5) m.push(`${j.date} : ${Math.round(x.minutes - x.marche)} min de course, trop long pour lui`); }
    if ((j.dplus ?? 0) > b.dplusSortie) m.push(`${j.date} : ${Math.round(j.dplus!)} m de montée, ${Math.round(b.dplusSortie)} au plus dans une sortie`); });
  const somme = (f: (x: Mesure, i: number) => number) => M.reduce((t, x, i) => t + f(x, i), 0), km = somme((x) => x.km), dplus = somme((_, i) => (vrai(i) ? 0 : P[i].dplus ?? 0));
  if (km > b.semaineMax + 0.5) m.push(`${n1(km)} km dans la semaine, ${n1(b.semaineMax)} au plus`);
  if (dplus > b.dplusMax) m.push(`${Math.round(dplus)} m de dénivelé dans la semaine, ${Math.round(b.dplusMax)} au plus`);
  if (somme((x) => x.marche) > MARCHE_SEMAINE) m.push(`${Math.round(somme((x) => x.marche))} min de marche dans la semaine, ${MARCHE_SEMAINE} au plus`); if (somme((x) => x.velo) > b.veloSemaine) m.push(`${Math.round(somme((x) => x.velo))} min de vélo dans la semaine, ${b.veloSemaine} au plus`);
  if (cours.length > 1 && cours.every((i) => M[i].dur)) m.push("aucune sortie facile dans la semaine");
  // Le texte ne peut pas demander plus que les étapes, aucun jour.
  P.forEach((j, i) => { const t = `${j.titre}. ${j.consigne} ${j.pourquoi}`, x = M[i], ti = x.courue && !x.dur && !x.lignes ? VITE.exec(j.titre) : null;
    m.push(...texteRefuse(j.date, t, d)); if (ti && !niee(j.titre, ti.index)) m.push(`${j.date} : le titre parle de « ${ti[0]} », la séance n'a rien de rapide`);
    const ep = vrai(i) ? epreuve(j.date)! : null, allures = j.blocs.flatMap((y) => y.etapes.flatMap((z) => [z.rapide, z.lente])).filter((z): z is number => z != null);
    // Le jour d'une épreuve aussi : pas plus vite que son but ou que ce que sa VMA permet, et rien après l'arrivée.
    const auMieux = ep ? Math.min(ep.visee ? ep.visee / ep.km : Infinity, 3600 / (d.vma * partVmaTenable(ep.km))) : Math.min(d.allureFacile, ...allures);
    m.push(...ordresRefuses(t, { km: ep ? ep.km : x.km, minutes: ep ? (effort(ep) * d.allureFacile * 1.5) / 60 : x.minutes, dplus: ep ? ep.dplus ?? 0 : j.dplus ?? 0, courue: x.courue || !!ep, lent: !ep && !x.dur && !x.lignes, extreme: false, autres: voisines, venir: restent(M, d), montees: montees(d) }).map((y) => `${j.date} : ${y}`));
    m.push(...tropGrand(t, { km: ep ? ep.km : x.km, minutes: ep ? (effort(ep) * d.allureFacile * 1.5) / 60 : x.minutes, dplus: ep ? ep.dplus ?? 0 : j.dplus ?? 0 }, M.map((z, k) => ({ km: z.km, minutes: z.minutes, dplus: P[k].dplus ?? 0 })), d.epreuves.filter((z) => aVenir(z, d))).map((y) => `${j.date} : ${y}`));
    if (ep && /après (?:l['’]arrivée|la course|la ligne)[^.!?]{0,30}(?:cours|footing|trottin|kilomètre|km)/i.test(t)) m.push(`${j.date} : rien à courir après l'arrivée`);
    const a = x.courue || ep ? allureRefusee(t, auMieux) ?? allureRepetee(t, auMieux) : null; if (a) m.push(`${j.date} : le texte donne ${a}, plus rapide que ${ep ? "son but" : "les étapes"} (${allureTexte(auMieux)})`); });
  return [...new Set(m)];
}

// ── LA MONTRE ────────────────────────────────────────────────────────────────
const LIB: Record<Role, string> = { echauffement: "Échauffement", facile: "Footing", effort: "Effort", recup: "Récup", retour: "Retour au calme", marche: "Marche" };
export const AVEC_PLAGE: Role[] = ["echauffement", "facile", "retour"];
export const plageFacile = (d: Pick<Dossier, "allureFacile">): [number, number] => [d.allureFacile - 10, d.allureFacile + 30];
/** Les étapes, dans la syntaxe que lisent intervals.icu et `versGarmin`. `null` : rien à envoyer. */
export function etapesMontre(j: JourOpus, d: Pick<Dossier, "allureFacile">): string | null {
  if (["Repos", "Renfo", "Course"].includes(j.type) || !j.blocs.length) return null;
  const mmss = (s: number) => `${Math.floor(Math.round(s) / 60)}:${String(Math.round(s) % 60).padStart(2, "0")}`, l: string[] = [];
  for (const b of j.blocs) for (let k = 1; k <= b.fois; k++) for (const e of b.etapes) {
    const sec = Math.round((e.minutes ?? 0) * 60), duree = e.metres != null ? (e.metres % 1000 ? `${Math.round(e.metres)}mtr` : `${e.metres / 1000}km`) : sec % 60 ? `${sec}s` : `${sec / 60}m`;
    let rapide = e.rapide ?? e.lente, lente = e.lente ?? e.rapide;
    // La même plage que sur l'écran ; une récupération n'a pas de cible, la montre n'a pas à sonner.
    if (rapide == null && AVEC_PLAGE.includes(e.role)) [rapide, lente] = plageFacile(d);
    if (rapide != null && lente === rapide) { rapide -= 5; lente = rapide + 10; }
    const nom = `${j.type === "Vélo" && e.role === "facile" ? "Vélo souple" : LIB[e.role]}${b.fois > 1 && e.role === "effort" ? ` ${k}/${b.fois}` : ""}`;
    l.push(rapide != null && j.type !== "Vélo" && e.role !== "marche" ? `- ${duree} ${mmss(rapide)}-${mmss(lente!)} pace ${nom}` : `- ${nom} ${duree}`);
  }
  return l.length <= 100 ? l.join("\n") : null;
}
