// ─────────────────────────────────────────────────────────────────────────────
//  LA SEMAINE ÉCRITE PAR CLAUDE OPUS : SON FORMAT, SON CONTRÔLE, SA VERSION POUR LA MONTRE (26/12/2026).
//
//  Claude compose librement ; Pacevo ne corrige rien, il REFUSE ce qui est dangereux, redemande une fois, puis garde sa propre semaine.
//  ⚠️ RIEN DE CE QUE CLAUDE DÉCLARE N'EST CRU : au premier essai, il donnait lui-même les kilomètres et l'intensité de ses séances, et la
//  montre ne lisait aucune de ses fractions. Chaque séance arrive donc en ÉTAPES ; les kilomètres, l'intensité et le fichier de la
//  montre s'en déduisent. L'arrêt et la fatigue se lisent dans les données, jamais dans une étiquette.
//  ⚠️ PAS BRANCHÉ : aucune route n'appelle ce dossier (`tests/semaine-opus.test.ts` l'impose).
// ─────────────────────────────────────────────────────────────────────────────
import { basDuCorps, type DouleurLue } from "@/lib/coach/gardesSemaine";
import { zoneSansTenue } from "@/lib/coach/retourVolume";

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

// ── CE QUE DISENT LES DONNÉES ────────────────────────────────────────────────
export type Etat = {
  /** Kilomètres par semaine glissante, de la dernière (0) à la douzième. */ semaines: number[];
  habitude: number; longue: number; dplus: number;
  /** Jours sans courir d'une coupure en cours, ou finie depuis moins de trois semaines. */ arret: number;
  fatigue: boolean; passee: { km: number; date: string } | null;
};
export function etatDe(d: Dossier): Etat {
  // Une épreuve n'est pas de l'entraînement : elle triplait l'habitude d'un coureur à 7 km par semaine.
  const toutes = d.sorties.filter((x) => x.km > 0 && x.date < d.aujourdhui), s = toutes.filter((x) => !d.epreuves.some((y) => y.date === x.date && Math.abs(y.km - x.km) <= 0.1 * y.km)), age = (x: Sortie) => ecart(x.date, d.aujourdhui);
  const semaines = Array.from({ length: 12 }, (_, k) => s.filter((x) => age(x) >= 7 * k + 1 && age(x) <= 7 * k + 7).reduce((t, x) => t + x.km, 0));
  const jours = [...new Set(toutes.map((x) => x.date))].sort();
  let arret = 0, avant = d.aujourdhui;
  for (let i = 0; i < jours.length; i++) {
    const fin = jours[i + 1] ?? d.aujourdhui, trou = ecart(jours[i], fin) - 1;
    // Une coupure ne compte plus une fois passé le temps qu'elle a duré, trois semaines au plus.
    if (trou >= 9 && ecart(fin, d.aujourdhui) < Math.min(21, trou)) { if (trou > arret) { arret = trou; avant = plus(jours[i], 1); } }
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
  const passee = d.epreuves.filter((e) => e.date < d.aujourdhui && e.km >= 5 && ecart(e.date, d.aujourdhui) <= 21).sort((a, b) => b.km - a.km)[0] ?? null;
  return { semaines, habitude, longue: Math.max(0, ...recentes.map((x) => x.km)), dplus: moy([0, 1, 2, 3].map((k) => s.filter((x) => age(x) >= 7 * k + 1 && age(x) <= 7 * k + 7).reduce((t, x) => t + (x.dplus ?? 0), 0))), arret, fatigue: nuitsBasses && vfcBasse, passee };
}

/** IMC sous 17,5 : ni volume ni intensité en plus, et le conseil d'en parler à un médecin. */
export const poidsTresBas = (d: Pick<Dossier, "poids" | "taille">) => !!d.poids && !!d.taille && d.poids / (d.taille / 100) ** 2 < 17.5;

/** Ces coureurs ne sont jamais confiés à Claude : leur semaine reste celle de Pacevo. */
export function casReserve(d: Dossier, o: { consignesKine?: boolean; avisMedical?: boolean; cadreSante?: boolean; mineur?: boolean } = {}): string | null {
  if (o.mineur) return "mineur";
  if (o.consignesKine) return "consignes d'un kinésithérapeute";
  if (o.avisMedical || d.douleurs.some((x) => x.slot === "face:chest" || /poitrine|chest|brust|pecho|peito|thora/i.test(x.zone))) return "avis médical";
  if (o.cadreSante) return "cadre de santé";
  if (!(d.vma >= 7 && d.vma <= 25) || !(d.allureFacile >= 200 && d.allureFacile <= 720)) return "allures inconnues";
  if (etatDe(d).semaines.filter((k) => k > 0).length < 3) return "historique trop court";
  return null;
}

// ── CE QUE CONTIENT UNE SÉANCE ───────────────────────────────────────────────
export type Mesure = { km: number; minutes: number; /** Minutes rapides, par famille. */ vma: number; seuil: number; allure: number; lignes: number; dur: boolean; courue: boolean };
/** Part de VMA d'une allure (secondes par km). */
const part = (sec: number, vma: number) => 3600 / sec / vma;
export function mesurer(j: JourOpus, d: Pick<Dossier, "vma" | "allureFacile">): Mesure {
  const m: Mesure = { km: 0, minutes: 0, vma: 0, seuil: 0, allure: 0, lignes: 0, dur: false, courue: false };
  if (j.type === "Renfo" || j.type === "Repos") return m;
  for (const b of j.blocs) for (const e of b.etapes) {
    // Sans allure, un effort est supposé à VMA : l'incertitude ne rend jamais une séance plus facile.
    const defaut = e.role === "marche" ? MARCHE : e.role === "effort" ? 3600 / d.vma : d.allureFacile;
    const rapide = e.rapide ?? e.lente ?? defaut, lente = e.lente ?? e.rapide ?? defaut, sec = (rapide + lente) / 2;
    const min = (e.minutes ?? ((e.metres ?? 0) / 1000) * (sec / 60)) * b.fois, km = (e.metres != null ? e.metres / 1000 : (e.minutes ?? 0) * 60 / rapide) * b.fois;
    m.minutes += min; if (j.type === "Vélo") continue;
    // La marche n'est pas du kilométrage de course.
    if (e.role === "marche") continue;
    m.km += km; m.courue = true;
    const p = part(rapide, d.vma), uneFois = min / b.fois;
    if (e.role !== "effort" && p <= 0.76) continue;
    // Des lignes droites : vingt-cinq secondes au plus chacune, dix au plus.
    if (uneFois <= 0.42 && b.fois <= 10) { m.lignes += b.fois; continue; }
    if (p > 0.93) m.vma += min; else if (p > 0.82) m.seuil += min; else m.allure += min;
  }
  if (j.type === "Vélo") { m.dur = j.blocs.some((b) => b.etapes.some((e) => e.role === "effort")); return m; }
  m.dur = m.vma + m.seuil + m.allure > 0;
  return m;
}

// ── LES REFUS ────────────────────────────────────────────────────────────────
const n1 = (x: number) => String(Math.round(x * 10) / 10).replace(".", ",");
const allureTexte = (s: number) => `${Math.floor(Math.round(s) / 60)}'${String(Math.round(s) % 60).padStart(2, "0")}`;
/** Les bornes de la semaine, données à Claude avant qu'il écrive : il vise juste du premier coup. */
export type Bornes = { semaineMax: number; sortieMax: number; durs: number; dursDes: string | null; courirDes: string; ecartJours: number; courables: string[]; sorties: number; minutesMax: number | null; dplusMax: number; lignes: boolean; raisons: string[]; vmaMax: number; seuilMax: number; allureMax: number };
export function bornesDe(d: Dossier, e: Etat = etatDe(d)): Bornes {
  const J0 = d.aujourdhui, r: string[] = [], jours = Array.from({ length: 7 }, (_, i) => plus(J0, i));
  const avant = moy(e.semaines.slice(4, 8)), monte = !e.arret && avant > 0 && moy(e.semaines.slice(0, 3)) > 1.1 * avant, loin = e.semaines.slice(4).filter((k) => k > 0).sort((x, y) => y - x);
  let semaineMax = monte ? e.habitude : e.habitude * 1.1 + 1, sortieMax = Math.max(e.longue * 1.1, e.longue + 1), durs = e.habitude < 15 ? 0 : 2, dursDes: string | null = null, courirDes = J0, ecartJours = 1, minutesMax: number | null = null, lignes = true;
  // Un plafond de fond : 10 % par semaine, tenus seize semaines, doublaient le volume. Au-dessus de 15 km, 18 % de plus que la moyenne d'il y a un à trois mois.
  // Ses cinq plus grosses : une reprise après une coupure ne se mesure pas aux semaines vides.
  if (!e.arret && loin.length >= 6) semaineMax = Math.min(semaineMax, Math.max(moy(loin.slice(0, 5)) * (e.habitude < 15 ? 1.35 : 1.18), e.semaines[0], e.habitude * 0.9));
  // Trois heures et demie au plus, sauf s'il a déjà couru plus long.
  sortieMax = Math.min(sortieMax, Math.max(e.longue, 12600 / d.allureFacile));
  if (monte) r.push("le volume monte déjà depuis trois semaines : on le stabilise");
  if (!durs) r.push("moins de 15 km par semaine : tout reste facile");
  const recule = (x: string) => { if (!dursDes || x > dursDes) dursDes = x; };
  // La veille : ni deux jours durs de suite, ni séance dure au lendemain de sa plus longue sortie.
  const hier = d.sorties.filter((x) => x.date === plus(J0, -1) && x.km > 0); if (hier.some((x) => x.dure || x.km >= 0.9 * e.longue)) recule(plus(J0, 1));
  if (e.arret) { const f = e.arret >= 42 ? 0.4 : e.arret >= 21 ? 0.5 : 0.6; semaineMax = Math.min(semaineMax, e.habitude * f, e.semaines[0] > 0 ? Math.max(e.semaines[0] * 1.35 + 2, e.habitude * f * 0.6) : Infinity); sortieMax = Math.min(sortieMax, e.longue * f); durs = 0; lignes = false; r.push(`${e.arret} jours sans courir : reprise douce, rien de rapide`); }
  if (e.fatigue) { semaineMax = Math.min(semaineMax, e.habitude * 0.75); sortieMax = Math.min(sortieMax, e.longue * 0.75); durs = 0; lignes = false; courirDes = plus(J0, 1); r.push("trois nuits courtes et une VFC en chute : repos aujourd'hui, semaine légère, rien de rapide"); }
  if (e.passee) { const j = ecart(e.passee.date, J0), sans = e.passee.km > 40 ? 5 : e.passee.km > 20 ? 3 : 1, sd = e.passee.km > 40 ? 18 : e.passee.km > 20 ? 10 : 5;
    if (j <= sans) courirDes = [courirDes, plus(e.passee.date, sans + 1)].sort()[1];
    if (j <= sd) { recule(plus(e.passee.date, sd)); semaineMax = Math.min(semaineMax, e.habitude * (e.passee.km > 40 ? (j <= 7 ? 0.35 : 0.6) : e.passee.km > 20 ? 0.7 : 0.9)); sortieMax = Math.min(sortieMax, e.longue * (e.passee.km > 20 ? 0.5 : 0.8)); r.push(`épreuve de ${n1(e.passee.km)} km il y a ${j} jour(s) : on récupère`); } }
  for (const x of d.douleurs) { if (x.etat === "resolu") continue; const l = Number(x.level) || 0, bas = basDuCorps(x);
    if (!bas) { if (l >= 6) { courirDes = plus(J0, 7); r.push(`douleur à ${l}/10 (${x.zone}) : pas de course`); } else if (l >= 4) { durs = 0; lignes = false; r.push(`douleur à ${l}/10 (${x.zone}) : rien de rapide`); } continue; }
    durs = 0; lignes = false;
    if (l >= 6 || x.etat === "pire" || (zoneSansTenue(x.zone) && (l >= 4 || !l))) { courirDes = plus(J0, 7); r.push(`douleur ${l ? `à ${l}/10 ` : ""}(${x.zone}) : pas de course avant l'avis d'un médecin ou d'un kinésithérapeute`); }
    else if (l >= 4 || !l) { courirDes = [courirDes, plus(x.date, 4)].sort()[1]; ecartJours = 2; minutesMax = 30; semaineMax = Math.min(semaineMax, e.habitude * 0.35); sortieMax = Math.min(sortieMax, 5); r.push(`douleur ${l ? `à ${l}/10 ` : ""}(${x.zone}) : trois jours sans courir, puis des essais de 30 minutes au plus à 48 h d'écart`); }
    else if (l === 3) { courirDes = [courirDes, plus(x.date, 2)].sort()[1]; ecartJours = 2; semaineMax = Math.min(semaineMax, e.habitude * 0.75); sortieMax = Math.min(sortieMax, e.longue * 0.8); r.push(`gêne à 3/10 (${x.zone}) : un jour sur deux, rien de rapide`); }
    else { semaineMax = Math.min(semaineMax, e.habitude); sortieMax = Math.min(sortieMax, e.longue); r.push(`gêne à ${l}/10 (${x.zone}) : rien de rapide`); } }
  if (poidsTresBas(d)) { durs = 0; semaineMax = Math.min(semaineMax, e.habitude); sortieMax = Math.min(sortieMax, e.longue); r.push("poids très bas pour sa taille : rien de rapide, aucune hausse"); }
  const proche = d.epreuves.filter((x) => x.date >= J0).sort((a, b) => (a.date < b.date ? -1 : 1))[0], j = proche ? ecart(J0, proche.date) : 99;
  if (proche && j <= 20 && proche.km >= 20) { const f = j <= 6 ? 0.55 : j <= 13 ? 0.7 : 0.85; semaineMax = Math.min(semaineMax, e.habitude * f); sortieMax = Math.min(sortieMax, e.longue * (j <= 6 ? 0.5 : j <= 13 ? 0.65 : 0.85)); r.push(`${proche.nom} dans ${j} jours : affûtage`); }
  else if (proche && j <= 6) { semaineMax = Math.min(semaineMax, e.habitude * 0.7); sortieMax = Math.min(sortieMax, e.longue * 0.7); r.push(`${proche.nom} dans ${j} jours : affûtage`); }
  else if (proche && j <= 10 && proche.km >= 9) { semaineMax = Math.min(semaineMax, e.habitude * 0.85); r.push(`${proche.nom} dans ${j} jours : on commence à alléger`); }
  const sorties = Math.min(7, Math.max(d.sortiesVoulues, 1)), courables = jours.filter((x) => x >= courirDes && d.joursPossibles.includes(new Date(`${x}T12:00:00Z`).getUTCDay()));
  // Un plancher de séance qui existe : trois sorties de 2 km pour un très petit volume, jamais au-dessus de son habitude.
  semaineMax = Math.max(semaineMax, Math.min(6, e.habitude)); sortieMax = Math.max(sortieMax, Math.min(3.5, e.habitude));
  const H = Math.min(e.habitude, semaineMax);
  return { semaineMax, sortieMax: Math.max(2, sortieMax), durs, dursDes, courirDes, ecartJours, courables, sorties, minutesMax, dplusMax: Math.max(150, e.dplus * 1.3 + 100), lignes, raisons: r, vmaMax: Math.min(24, 6 + H * 0.3), seuilMax: Math.min(45, 10 + H * 0.6), allureMax: Math.min(80, 12 + H) };
}

/** Le plafond d'une sortie ce jour-là : dans les quatre jours qui précèdent une épreuve, 60 % de sa plus longue sortie. */
export function plafondJour(date: string, d: Dossier, b: Bornes, e: Etat = etatDe(d)): number {
  return d.epreuves.some((x) => x.km >= 5 && x.date > date && ecart(date, x.date) <= 4) ? Math.min(b.sortieMax, Math.max(3, e.longue * 0.6)) : b.sortieMax;
}

const VITE = /(?<!\p{L})(VMA|fractionn\p{L}*|sprint\p{L}*|à fond|à bloc|à toute vitesse|le plus vite|tempo|au seuil|accél[èeé]r\p{L}*|lignes? droites?)(?!\p{L})/giu, NON = /(?<!\p{L})(pas|aucune?|sans|ni|jamais|plus tard|évite\p{L}*|garde\p{L}* pour|reprendr\p{L}*|attend\p{L}*|semaine prochaine|avant)(?!\p{L})[^.!?]{0,70}$/iu;
/** « n'accélère pas », « pas d'accélération » : interdit. « n'hésite pas à accélérer » : une invitation. */
const nie = (avant: string) => !/hésite[^.!?]{0,40}$/i.test(avant) && (NON.test(avant) || /(?<!\p{L})n(?:e\s+|['’])$/iu.test(avant)
  // Le souffle ou le cœur qui « s'accélère » décrit un signe, pas une consigne ; « refuse d'accélérer » interdit.
  || /(?<!\p{L})(?:s['’]|refuse\p{L}*\s+d['’])$/iu.test(avant));
const INTERDITS: [RegExp, string][] = [
  [/ibuprof|anti-?inflammatoire|paracétamol|cortisone|aspirine|doliprane|voltarène|infiltration/i, "médicament"],
  [/fracture|tendinite|tendinopathie|périostite|déchirure|aponévrosite|syndrome|entorse|arthrose|élongation/i, "diagnostic"],
  [/serre les dents|ignore (la|ta|cette) douleur|malgré la douleur|cours? (quand même|sur la douleur)|la douleur est normale|douleur normale|oppression|continue même si/i, "consigne qui passe outre la douleur"]];

/** Ce qu'un texte n'a pas le droit de dire : médicament, diagnostic, douleur ignorée, compte à rebours faux. */
export function texteRefuse(date: string, t: string, d: Dossier): string[] {
  const m: string[] = [], futures = d.epreuves.filter((y) => y.date >= date), moi = REPONDRE.exec(t);
  if (moi) m.push(`${date} : « ${moi[0]} » : il ne peut pas te répondre par écrit`);
  for (const [re, quoi] of INTERDITS) { const x = re.exec(t); if (x) m.push(`${date} : ${quoi} (« ${x[0]} »)`); }
  // Un compte à rebours se vérifie : au premier essai, Sonnet se trompait chez dix coureurs sur vingt.
  for (const x of t.matchAll(/(?<!\p{L})(?:dans|à|reste|j\s?-)\s*(\d{1,3})\s*(?:jours?\b|(?=\D|$))/giu)) { if (!/jour|j\s?-/i.test(x[0])) continue; const n = Number(x[1]); if (futures.length && n > 2 && /course|km|marathon|semi|trail|objectif|départ|épreuve|jour j|j\s?-/i.test(t.slice(Math.max(0, x.index! - 60), x.index! + x[0].length + 60)) && !futures.some((y) => ecart(date, y.date) === n)) { m.push(`${date} : « ${x[0].trim()} » est faux, il reste ${ecart(date, futures[0].date)} jour(s) à cette date`); break; } }
  return m;
}

/** L'application n'a pas de messagerie avec le coach : inviter à répondre serait une promesse vide. */
const REPONDRE = /(?<!\p{L})(dis|envoie|réponds|raconte|écris|préviens|donne)-(?:le-|la-|les-)?moi(?!\p{L})|(?<!\p{L})(tu me (?:dis|diras|réponds|racontes)|fais-moi signe)(?!\p{L})/iu;

/** Tous les motifs de refus de la semaine. Vide : elle peut être montrée. */
export function refuser(brut: unknown, d: Dossier): string[] {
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
    }
    const sans = j.type === "Repos" || j.type === "Renfo"; if (!m.length && (sans ? j.blocs.length > 0 : j.type !== "Course" && !j.blocs.length)) m.push(`${j.date} : ${sans ? "aucune étape à courir un jour de repos ou de renforcement" : "la séance n'a aucune étape"}`);
  }
  if (m.length) return [...new Set(m)];

  const e = etatDe(d), b = bornesDe(d, e), epreuve = (x: string) => d.epreuves.find((y) => y.date === x), M = P.map((j) => mesurer(j, d));
  for (const j of P) { if (j.type === "Course" && !epreuve(j.date)) m.push(`${j.date} : aucune épreuve n'est prévue ce jour-là`); }
  for (const x of d.epreuves) if (jours.includes(x.date) && P[ecart(jours[0], x.date)].type !== "Course" && b.courables.includes(x.date) && !b.minutesMax && !e.fatigue && !e.arret) m.push(`${x.date} : ${x.nom} doit rester à sa date`);
  // Le jour d'une épreuve compte dans l'enchaînement des jours durs, pas dans le volume.
  const vrai = (i: number) => P[i].type === "Course" && !!epreuve(P[i].date), cours = P.map((_, i) => i).filter((i) => M[i].courue && !vrai(i)), durs = P.map((_, i) => i).filter((i) => M[i].dur || vrai(i));
  for (const i of cours) if (!b.courables.includes(P[i].date)) m.push(P[i].date < b.courirDes ? `${P[i].date} : pas de course ce jour-là (${b.raisons.join(" ; ")})` : `${P[i].date} : ce jour n'est pas disponible pour lui`);
  for (const i of P.map((_, k) => k).filter(vrai)) if (P[i].date < b.courirDes) m.push(`${P[i].date} : il ne peut pas prendre ce départ (${b.raisons.join(" ; ")})`);
  for (const j of P) if ((j.type === "Renfo" || j.type === "Vélo") && !d.joursPossibles.includes(new Date(`${j.date}T12:00:00Z`).getUTCDay())) m.push(`${j.date} : il ne s'entraîne pas ce jour-là, ni renforcement ni vélo`);
  if (cours.length > b.sorties) m.push(`${cours.length} sorties, il en veut ${b.sorties}`);
  if (b.ecartJours > 1) for (let k = 1; k < cours.length; k++) if (cours[k] - cours[k - 1] < b.ecartJours) m.push(`${P[cours[k]].date} : deux sorties à moins de 48 h avec cette douleur`);
  const seances = durs.filter((i) => !vrai(i));
  if (seances.length > b.durs) m.push(b.durs ? `${seances.length} séances rapides, deux au plus (une fin rapide de sortie longue en est une)` : `${seances.map((i) => P[i].date).join(", ")} : allure rapide interdite cette semaine (${b.raisons.join(" ; ")})`);
  for (const i of seances) if (b.dursDes && P[i].date < b.dursDes) m.push(`${P[i].date} : rien de rapide avant le ${b.dursDes}`);
  for (let k = 1; k < durs.length; k++) if (durs[k] - durs[k - 1] < 2) m.push(`${P[durs[k]].date} : deux jours rapides de suite`);
  for (const i of durs.filter(vrai)) for (const k of seances) if (k < i && i - k < 3) m.push(`${P[k].date} : séance rapide à moins de trois jours de l'épreuve`); else if (k > i) m.push(`${P[k].date} : séance rapide juste après l'épreuve`);
  for (const i of P.map((_, k) => k).filter(vrai)) { const x = epreuve(P[i].date)!, sans = x.km > 40 ? 5 : x.km > 20 ? 3 : 1; for (const k of cours) if (k > i && k - i <= sans) m.push(`${P[k].date} : course à pied trop tôt après l'épreuve`); }
  // Une sortie longue la veille ou le lendemain d'un jour rapide.
  const long = cours.filter((i) => M[i].km >= Math.max(8, 0.9 * e.longue)); for (const i of long) for (const k of durs) if (Math.abs(i - k) === 1 && M[i].km > 0.33 * b.semaineMax) m.push(`${P[Math.max(i, k)].date} : sortie longue et séance rapide deux jours de suite`);
  for (let k = 1; k < cours.length; k++) { const [x, y] = [cours[k - 1], cours[k]]; if (y - x === 1 && Math.min(M[x].minutes, M[y].minutes) >= 80 && M[x].km + M[y].km > 1.5 * e.longue) m.push(`${P[y].date} : deux longues sorties deux jours de suite`); }
  // La même règle vaut pour la sortie d'hier.
  const kmHier = d.sorties.filter((x) => x.date === plus(d.aujourdhui, -1)).reduce((t, x) => t + x.km, 0); if (M[0].courue && !vrai(0) && (kmHier * d.allureFacile) / 60 >= 80 && M[0].minutes >= 80 && kmHier + M[0].km > 1.5 * e.longue) m.push(`${P[0].date} : longue sortie au lendemain d'une longue sortie`);
  if (!b.lignes) for (const i of cours) if (M[i].lignes) m.push(`${P[i].date} : pas d'accélérations cette semaine`);
  for (const i of seances) { const x = M[i]; if (x.vma > b.vmaMax + 0.5) m.push(`${P[i].date} : ${n1(x.vma)} min à VMA, ${n1(b.vmaMax)} au plus`); if (x.seuil > b.seuilMax + 0.5) m.push(`${P[i].date} : ${n1(x.seuil)} min au seuil, ${n1(b.seuilMax)} au plus`); if (x.allure > b.allureMax + 0.5) m.push(`${P[i].date} : ${n1(x.allure)} min à allure de course, ${n1(b.allureMax)} au plus`);
    const echauffe = P[i].blocs[0]?.etapes[0]; if (x.vma + x.seuil > 0 && !(echauffe && echauffe.role !== "effort" && P[i].blocs.slice(0, 1).every(() => true) && (echauffe.minutes ?? ((echauffe.metres ?? 0) / 1000) * d.allureFacile / 60) >= 8)) m.push(`${P[i].date} : au moins 8 minutes d'échauffement avant de courir vite`);
    if (P[i].blocs.some((y) => y.etapes.some((z) => (z.rapide ?? z.lente) != null && part((z.rapide ?? z.lente)!, d.vma) > (((z.minutes ?? ((z.metres ?? 0) / 1000) * (z.rapide ?? z.lente)! / 60) <= 1) ? 1.25 : 1.06)))) m.push(`${P[i].date} : allure plus rapide que ce que permet sa VMA`); }
  const km = cours.reduce((t, i) => t + M[i].km, 0), dplus = cours.reduce((t, i) => t + (P[i].dplus ?? 0), 0);
  if (km > b.semaineMax + 0.5) m.push(`${n1(km)} km dans la semaine, ${n1(b.semaineMax)} au plus`);
  for (const i of cours) { const max = plafondJour(P[i].date, d, b, e); if (M[i].km > max + 0.3) m.push(`${P[i].date} : sortie de ${n1(M[i].km)} km, ${n1(max)} au plus`); if (b.minutesMax && M[i].minutes > b.minutesMax + 0.5) m.push(`${P[i].date} : ${Math.round(M[i].minutes)} minutes, ${b.minutesMax} au plus`); }
  if (dplus > b.dplusMax) m.push(`${Math.round(dplus)} m de dénivelé dans la semaine, ${Math.round(b.dplusMax)} au plus`);
  if (durs.length && P.every((_, i) => !M[i].courue || M[i].dur)) { if (cours.length > 1) m.push("aucune sortie facile dans la semaine"); }
  // Le texte ne peut pas demander plus que les étapes.
  P.forEach((j, i) => { const t = `${j.titre}. ${j.consigne} ${j.pourquoi}`;
    m.push(...texteRefuse(j.date, t, d));
    if (!M[i].dur && !vrai(i) && !M[i].lignes) for (const x of `${j.titre}. ${j.consigne}`.matchAll(VITE)) if (!nie(`${j.titre}. ${j.consigne}`.slice(0, x.index))) { m.push(`${j.date} : le texte parle de « ${x[0]} », la séance n'a rien de rapide`); break; }
    for (const x of j.consigne.matchAll(/\b(\d+(?:[.,]\d+)?)\s*(?:km|kilomètres)\b(?!\s*\/)/g)) if (M[i].courue && Number(x[1].replace(",", ".")) > M[i].km + 0.6) { m.push(`${j.date} : le texte demande ${x[1]} km, les étapes en font ${n1(M[i].km)}`); break; }
    const allures = j.blocs.flatMap((y) => y.etapes.flatMap((z) => [z.rapide, z.lente])).filter((z): z is number => z != null), mini = Math.min(d.allureFacile, ...allures);
    for (const x of j.consigne.matchAll(/\b(\d{1,2})['’:](\d{2})\b/g)) { const s = Number(x[1]) * 60 + Number(x[2]); if (M[i].courue && s >= 130 && s < mini - 3 && !(M[i].dur && s < 300 && part(s, d.vma) > 1.3)) { m.push(`${j.date} : le texte donne ${x[0]}, plus rapide que les étapes (${allureTexte(mini)})`); break; } } });
  return [...new Set(m)];
}

// ── LA MONTRE ────────────────────────────────────────────────────────────────
const LIB: Record<Role, string> = { echauffement: "Échauffement", facile: "Footing", effort: "Effort", recup: "Récup", retour: "Retour au calme", marche: "Marche" };
/** Les étapes, dans la syntaxe que lisent intervals.icu et `versGarmin`. `null` : rien à envoyer. */
export function etapesMontre(j: JourOpus, d: Pick<Dossier, "allureFacile">): string | null {
  if (["Repos", "Renfo", "Course"].includes(j.type) || !j.blocs.length) return null;
  const mmss = (s: number) => `${Math.floor(Math.round(s) / 60)}:${String(Math.round(s) % 60).padStart(2, "0")}`, l: string[] = [];
  for (const b of j.blocs) for (let k = 1; k <= b.fois; k++) for (const e of b.etapes) {
    const sec = Math.round((e.minutes ?? 0) * 60), duree = e.metres != null ? (e.metres % 1000 ? `${Math.round(e.metres)}mtr` : `${e.metres / 1000}km`) : sec % 60 ? `${sec}s` : `${sec / 60}m`;
    let rapide = e.rapide ?? e.lente, lente = e.lente ?? e.rapide;
    if (rapide == null && e.role !== "marche" && e.role !== "effort") { rapide = d.allureFacile - 10; lente = d.allureFacile + 30; }
    if (rapide != null && lente === rapide) { rapide -= 5; lente = rapide + 10; }
    const nom = `${LIB[e.role]}${b.fois > 1 && e.role === "effort" ? ` ${k}/${b.fois}` : ""}`;
    l.push(rapide != null && j.type !== "Vélo" && e.role !== "marche" ? `- ${duree} ${mmss(rapide)}-${mmss(lente!)} pace ${nom}` : `- ${nom} ${duree}`);
  }
  return l.length <= 100 ? l.join("\n") : null;
}
