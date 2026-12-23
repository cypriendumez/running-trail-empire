/**
 * LES JOURS OÙ IL COURT, FIXÉS POUR LA SEMAINE (23/12/2026).
 *
 * ⚠️ DÉFAUT RÉEL. Le plan de sept jours est rebâti chaque matin et prenait les premiers jours libres : une sortie tombait
 * donc AUJOURD'HUI, tous les matins. Rejoué jour après jour, un coureur réglé sur trois sorties, libre toute la semaine,
 * courait sept jours sur sept, et ses 30 km par semaine en devenaient 148 en seize semaines.
 *
 * Les jours se choisissent par jour de la SEMAINE, jamais par rang depuis aujourd'hui : le plan de demain retrouve les mêmes.
 * Quatre essais de compter les sorties passées ont échoué (chaque exception déplaçait le défaut) : ici, rien n'est compté.
 */
import { decaleJour } from "@/lib/streak/compute";

/** Semaines où se lisent ses jours habituels. */
const SEMAINES_LUES = 6;
/** Deux jours de course qui se suivent coûtent autant que la moitié d'une habitude. Choix de Pacevo. */
const COUT_VOISINS = 0.5;
/** Et courir le lendemain de la sortie longue, un peu plus. */
const COUT_LENDEMAIN = 0.75;
/** Jours bloqués d'affilée à partir desquels le premier jour libre reçoit une sortie. Choix de Pacevo. */
const ABSENCE_MIN_JOURS = 5;
const jourSemaine = (d: string) => new Date(`${d}T12:00:00Z`).getUTCDay();
/** Du lundi au dimanche. */
const rangLundi = (d: number) => (d + 6) % 7;

export type JoursDeCourse = {
  /** Jours de la semaine (0 = dimanche) où une sortie peut se poser, dans les sept jours qui partent d'aujourd'hui. */
  courir: number[];
  /** Celui de la sortie longue dans ces sept jours, déplacé si le sien est bloqué ; nul si elle n'y tombe pas. */
  longue: number | null;
};

/** Le jour de la sortie longue : dimanche, sinon samedi, sinon le dernier jour de la semaine suivi d'un jour sans course. */
export function jourDeLongue(dispo: readonly number[]): number | null {
  if (!dispo.length) return null;
  if (dispo.includes(0)) return 0;
  if (dispo.includes(6)) return 6;
  const tri = [...dispo].sort((a, b) => rangLundi(b) - rangLundi(a));
  return tri.find((d) => !dispo.includes((d + 1) % 7)) ?? tri[0];
}

/** Reste-t-il un jour pour une séance dure : ni la veille ni le lendemain de la sortie longue. */
const placePourDure = (jours: readonly number[], longue: number) => jours.some((d) => d !== longue && d !== (longue + 1) % 7 && d !== (longue + 6) % 7);

/**
 * @param dispo   jours de la semaine déclarés libres
 * @param rates   jours qu'il rate toujours : pris seulement s'il n'en reste pas assez
 * @param sorties sorties par semaine
 * @param courus  dates déjà courues
 * @param bloques dates sans course, passées comprises
 */
export function joursDeCourse(o: { dispo: readonly number[]; rates?: readonly number[]; sorties: number; courus: readonly string[]; bloques?: readonly string[]; aujourdhui: string }): JoursDeCourse {
  const tous = [...new Set(o.dispo)], tenus = tous.filter((d) => !o.rates?.includes(d));
  // Jamais sept jours sur sept.
  const n = Math.max(1, Math.min(6, Math.round(o.sorties))), libres = tenus.length >= Math.min(n, tous.length) ? tenus : tous;
  const prevue = jourDeLongue(libres);
  if (prevue == null) return { courir: [], longue: null };
  // Ses jours habituels, celui d'aujourd'hui exclu : la sortie de ce matin ne doit pas changer les jours de la semaine.
  const debut = decaleJour(o.aujourdhui, -7 * SEMAINES_LUES), vus = new Array<number>(7).fill(0);
  for (const d of new Set(o.courus.map((x) => String(x).slice(0, 10)))) if (d >= debut && d < o.aujourdhui) vus[jourSemaine(d)] += 1 / SEMAINES_LUES;
  /** Les meilleurs jours autour de cette sortie longue ; avec `place`, seulement ceux qui gardent un jour pour une séance dure. */
  const choisis = (longue: number, place: boolean): number[] | null => {
    // Le lendemain de la sortie longue reste un repos (`COUT_LENDEMAIN`), sauf s'il en a l'habitude ou s'il faut ce jour-là.
    const candidats = libres.filter((d) => d !== longue).sort((a, b) => rangLundi(a) - rangLundi(b));
    const note = (s: readonly number[]) => s.reduce((t, d) => t + vus[d] - (s.includes((d + 1) % 7) ? (d === longue ? COUT_LENDEMAIN : COUT_VOISINS) : 0), 0);
    let courir: number[] | null = null, meilleure = -Infinity;
    const essaie = (i: number, pris: number[]) => {
      if (pris.length === Math.min(n, candidats.length + 1)) {
        const v = note(pris);
        if (v > meilleure + 1e-9 && (!place || placePourDure(pris, longue))) { meilleure = v; courir = pris; }
        return;
      }
      for (let k = i; k < candidats.length; k++) essaie(k + 1, [...pris, candidats[k]]);
    };
    essaie(0, [longue]);
    return courir;
  };
  let longue = prevue, courir = choisis(prevue, false) ?? [prevue];
  // UN JOUR POUR LA SÉANCE DURE (relecture du 24/12/2026). Samedi, dimanche, lundi : la sortie longue du dimanche touchait ses
  // deux autres jours, et la séance dure n'avait plus de place, douze semaines sur douze, à 35 comme à 60 km. À partir de trois
  // sorties, on garde donc un jour qui n'est ni la veille ni le lendemain de la sortie longue : d'abord en changeant un jour de
  // footing, sinon en changeant le jour de la sortie longue (samedi, dimanche, puis le plus tard dans la semaine).
  if (courir.length >= 3 && !placePourDure(courir, longue)) {
    const autres = [prevue, ...[6, 0, ...[...libres].sort((a, b) => rangLundi(b) - rangLundi(a))].filter((d) => d !== prevue && libres.includes(d))];
    for (const l of autres) { const s = choisis(l, true); if (s) { longue = l; courir = s; break; } }
  }
  return remplace(courir, libres, longue, o.bloques ?? [], o.courus, o.aujourdhui);
}

/**
 * Une sortie dont le jour est bloqué passe au jour libre le plus proche DE LA MÊME SEMAINE (du lundi au dimanche) ; la longue,
 * d'abord avant. Jamais une semaine à plus de sorties que réglé, jamais de rattrapage d'une longue absence. Sans place, elle est perdue.
 * Au retour d'une absence, la sortie suivante de la semaine avance au premier jour libre : sinon le motif promettait des footings
 * au-dessus de sept jours vides.
 */
function remplace(base: readonly number[], libres: readonly number[], longue: number, bloques: readonly string[], courus: readonly string[], aujourdhui: string): JoursDeCourse {
  // Bloqué mais couru quand même : la sortie est faite, rien ne la remplace.
  const faits = new Set(courus.map((d) => String(d).slice(0, 10))), non = new Set(bloques.filter((d) => !faits.has(d))), pris = new Set<string>();
  /** Ce jour suit-il une absence ? Les jours où il ne court jamais, entre les deux, ne comptent pas. */
  const absenceAvant = (d: string) => {
    let x = decaleJour(d, -1), n = 0;
    while (!non.has(x) && !libres.includes(jourSemaine(x)) && x > decaleJour(d, -7)) x = decaleJour(x, -1);
    for (; non.has(x) && n < ABSENCE_MIN_JOURS; x = decaleJour(x, -1)) n++;
    return n >= ABSENCE_MIN_JOURS;
  };
  const longues: string[] = [];
  const lundi = decaleJour(aujourdhui, -rangLundi(jourSemaine(aujourdhui)));
  for (const semaine of [lundi, decaleJour(lundi, 7)]) {
    const jours = [0, 1, 2, 3, 4, 5, 6].map((k) => decaleJour(semaine, k)), prevus = jours.filter((d) => base.includes(jourSemaine(d)));
    for (const d of prevus) if (!non.has(d)) { pris.add(d); if (jourSemaine(d) === longue) longues.push(d); }
    const proche = (d: string, sens: number, dejaPris: boolean) => [1, 2, 3, 4, 5, 6].flatMap((k) => [decaleJour(d, sens * k), decaleJour(d, -sens * k)])
      // Un jour passé ne compte que s'il a couru : bloqué au dernier moment, le remplacement cherche plus loin.
      .find((x) => jours.includes(x) && !non.has(x) && (dejaPris || !pris.has(x)) && libres.includes(jourSemaine(x)) && (x >= aujourdhui || faits.has(x)));
    // LA LONGUE D'ABORD : elle prend le jour le plus proche, même s'il porte déjà une sortie (cherchée plus loin, elle tombait le
    // lundi, au lendemain de la précédente). La sortie ainsi délogée se replace ensuite comme les autres.
    const aReplacer = prevus.filter((d) => non.has(d)), saLongue = aReplacer.find((d) => jourSemaine(d) === longue);
    if (saLongue) {
      const vers = proche(saLongue, -1, true);
      if (vers) { longues.push(vers); if (!pris.has(vers)) { pris.add(vers); aReplacer.splice(aReplacer.indexOf(saLongue), 1); } }
    }
    for (const d of aReplacer) { const vers = proche(d, jourSemaine(d) === longue ? -1 : 1, false); if (vers) pris.add(vers); }
    const retour = jours.find((d) => !non.has(d) && libres.includes(jourSemaine(d)) && absenceAvant(d));
    if (retour && !pris.has(retour)) {
      const suite = jours.filter((d) => d > retour && pris.has(d)), avancee = suite.find((d) => jourSemaine(d) !== longue);
      if (avancee) pris.delete(avancee);
      if (avancee || !suite.length) pris.add(retour);
    }
  }
  const fin = decaleJour(aujourdhui, 6);
  const dedans = (d: string) => d >= aujourdhui && d <= fin, sienne = longues.find(dedans);
  return { courir: [...pris].filter(dedans).map(jourSemaine), longue: sienne ? jourSemaine(sienne) : null };
}
