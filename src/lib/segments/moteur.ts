// ─────────────────────────────────────────────────────────────────────────────
//  LE MOTEUR DES SEGMENTS (25/12/2026) : trouver les portions qu'un coureur répète, et dire
//  s'il y est VRAIMENT passé. Fonctions pures, sans réseau ni base.
//
//  Il remplace deux fonctions qui répondaient chacune à leur façon à la question « cette
//  trace parcourt-elle la portion ? » et se contredisaient (relecture de @Architect) :
//   · une rue parallèle à 100 m recevait un chrono : seules les extrémités et la longueur
//     étaient comparées ;
//   · une boucle avant la portion faisait perdre le passage ;
//   · seules les 8 plus longues traces étaient découpées : 60 footings identiques et 8 sorties
//     longues ailleurs ne donnaient aucun segment.
//  Ici, `passages` est la SEULE réponse, pour la détection comme pour le chrono.
// ─────────────────────────────────────────────────────────────────────────────
import { haversine, type TrackPoint } from "./geo";

export type Point = { lat: number; lon: number };

/** Longueur visée d'un segment, en mètres. */
export const LONGUEUR_M = 1000;
/** Séances différentes nécessaires pour qu'une portion devienne un segment. */
export const PASSAGES_MIN = 3;
export const SEGMENTS_MAX = 12;
/** Écart accepté avec le tracé, en mètres : deux GPS d'une même rue s'écartent de 10 à 20 m chacun. */
export const COULOIR_M = 35;
/** Écart accepté entre la distance courue et celle du segment. */
export const TOLERANCE = 0.15;
/** Mètres écartés au début et à la fin de chaque sortie : le plus souvent, la porte du domicile. */
export const ABORDS_M = 200;

const PAS_TRACE = 15;       // une trace est complétée pour avoir un point tous les 15 m au plus
const TROU_MAX = 150;       // au-delà, le GPS a perdu le signal : on n'invente pas le chemin
const PAS_MODELE = 25;      // les repères d'un segment, tous les 25 m
const PAS_DEPARTS = 250;    // un départ possible tous les 250 m de chaque sortie
const AVANCE_MAX = 100;     // d'un repère au suivant (25 m), un détour de plus de 75 m sort du segment
const CORDE_MIN = 250;      // une portion qui revient sur elle-même n'a ni départ ni arrivée distincts
const RECOUVREMENT_MAX = 0.25;

const M_PAR_DEGRE = 111_195;
/** Distance courte (moins de quelques km), bien plus rapide que `haversine`. */
function ecart(a: Point, b: Point): number {
  const dLat = (a.lat - b.lat) * M_PAR_DEGRE;
  const dLon = (a.lon - b.lon) * M_PAR_DEGRE * Math.cos((a.lat * Math.PI) / 180);
  return Math.sqrt(dLat * dLat + dLon * dLon);
}

// Mailles de 67 m sur 56 à 133 m (jusqu'à 65° de latitude) : une maille et ses huit voisines
// couvrent toujours le couloir.
const MAILLE_LAT = 0.0006, MAILLE_LON = 0.0012;
const maille = (i: number, j: number) => (i + 200_000) * 1_000_000 + (j + 400_000);
function voisines(p: Point): number[] {
  const i = Math.round(p.lat / MAILLE_LAT), j = Math.round(p.lon / MAILLE_LON), out: number[] = [];
  for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) out.push(maille(i + a, j + b));
  return out;
}

export type Trace = {
  points: TrackPoint[];
  /** Mètres parcourus depuis le départ, point par point. */
  cumul: number[];
  mailles: Map<number, number[]>;
};

/** Complète une trace (points espacés, montre en mode économe) et l'indexe. */
export function preparer(brut: TrackPoint[]): Trace {
  const points: TrackPoint[] = [], cumul: number[] = [];
  for (const p of brut) {
    const a = points[points.length - 1];
    if (!a) { points.push(p); cumul.push(0); continue; }
    const d = haversine(a.lat, a.lon, p.lat, p.lon), base = cumul[cumul.length - 1];
    if (d > PAS_TRACE && d <= TROU_MAX) {
      const n = Math.ceil(d / PAS_TRACE);
      for (let k = 1; k < n; k++) {
        const f = k / n;
        points.push({ lat: a.lat + (p.lat - a.lat) * f, lon: a.lon + (p.lon - a.lon) * f, t: a.t + (p.t - a.t) * f });
        cumul.push(base + d * f);
      }
    }
    points.push(p); cumul.push(base + d);
  }
  const mailles = new Map<number, number[]>();
  points.forEach((p, i) => {
    const k = maille(Math.round(p.lat / MAILLE_LAT), Math.round(p.lon / MAILLE_LON));
    const l = mailles.get(k);
    if (l) l.push(i); else mailles.set(k, [i]);
  });
  return { points, cumul, mailles };
}

/** Un tracé de segment réduit à un repère tous les 25 m, arrivée comprise. */
export function modeleDe(points: Point[]): { reperes: Point[]; distance: number } {
  const { points: pts, cumul } = preparer(points.map((p) => ({ lat: p.lat, lon: p.lon, t: 0 })));
  const reperes: Point[] = [];
  let prochain = 0;
  pts.forEach((p, i) => { if (cumul[i] >= prochain) { reperes.push({ lat: p.lat, lon: p.lon }); prochain = cumul[i] + PAS_MODELE; } });
  const fin = pts[pts.length - 1];
  if (fin && ecart(reperes[reperes.length - 1], fin) > 5) reperes.push({ lat: fin.lat, lon: fin.lon });
  return { reperes, distance: cumul[cumul.length - 1] ?? 0 };
}

export type Passage = { debut: number; fin: number; secondes: number };

/** À partir de `i`, le point le plus proche du repère avant de ressortir du couloir. */
function auPlusPres(t: Trace, i: number, repere: Point): number {
  let mieux = i, d = ecart(t.points[i], repere);
  for (let j = i + 1; j < t.points.length; j++) {
    const e = ecart(t.points[j], repere);
    if (e > COULOIR_M) break;
    if (e < d) { d = e; mieux = j; }
    // Passé le plus proche, un demi-tour sur place ne doit pas emmener le repère plus loin.
    else if (t.cumul[j] - t.cumul[mieux] > COULOIR_M) break;
  }
  return mieux;
}

/**
 * Tous les passages d'une trace sur un segment, dans le bon sens.
 *
 * Un passage suit le tracé D'UN BOUT À L'AUTRE : chaque repère est atteint à moins de 35 m, dans
 * l'ordre, et la distance courue est la bonne. Chaque arrivée au départ est essayée : passer une
 * première fois sans continuer ne fait pas perdre le vrai passage qui suit, et piétiner au départ
 * (récupération, étirements) ne s'ajoute pas au temps : de deux départs pour une même arrivée, on
 * garde le plus court.
 */
export function passages(t: Trace, reperes: Point[], distance: number): Passage[] {
  if (reperes.length < 2 || distance <= 0) return [];
  const proches = voisines(reperes[0]).flatMap((k) => t.mailles.get(k) ?? [])
    .filter((i) => ecart(t.points[i], reperes[0]) <= COULOIR_M).sort((a, b) => a - b);
  const out: Passage[] = [];
  let traite = -1;
  for (const i of proches) {
    if (i <= traite) continue;
    const debut = auPlusPres(t, i, reperes[0]);
    traite = Math.max(i, debut);
    let p = debut, suivi = true;
    for (let k = 1; k < reperes.length && suivi; k++) {
      let q = p;
      while (q < t.points.length && t.cumul[q] - t.cumul[p] <= AVANCE_MAX && ecart(t.points[q], reperes[k]) > COULOIR_M) q++;
      suivi = q < t.points.length && t.cumul[q] - t.cumul[p] <= AVANCE_MAX;
      if (suivi) p = k === reperes.length - 1 || q > p ? auPlusPres(t, q, reperes[k]) : q;
    }
    if (!suivi || p <= debut) continue;
    const parcouru = t.cumul[p] - t.cumul[debut];
    if (Math.abs(parcouru - distance) / distance > TOLERANCE) continue;
    const passage = { debut, fin: p, secondes: Math.round(t.points[p].t - t.points[debut].t) }, avant = out[out.length - 1];
    if (!avant || debut >= avant.fin) out.push(passage);
    else if (parcouru < t.cumul[avant.fin] - t.cumul[avant.debut]) out[out.length - 1] = passage;
  }
  return out;
}

export type Portion = { points: Point[]; reperes: Point[]; distance: number };
export type Garde = { reperes: Point[]; distance: number };

/** Un segment connu garde sa place tant qu'un autre n'est pas nettement plus couru : sinon son record changerait d'adresse à chaque sortie. */
const AVANTAGE_CONNU = 1.25;

/** Part de `a` qui longe déjà `b`, quel que soit le sens. */
const recouvre = (a: Point[], b: Point[]) =>
  a.filter((p) => b.some((q) => ecart(p, q) <= COULOIR_M)).length / a.length;

/**
 * Les portions les plus courues, dans au moins trois séances chacune.
 *
 * `connus` : les segments que le coureur a déjà. Ils concourent AVEC les nouveaux : gardés d'office,
 * ils auraient occupé les douze places pour un an, et un coureur qui déménage n'aurait jamais vu ses
 * nouveaux parcours (deux relecteurs, 25/12/2026). `restent` : les indices de ceux qui demeurent.
 */
export function detecter(traces: Trace[], connus: Garde[] = [], max = SEGMENTS_MAX): { restent: number[]; nouveaux: Portion[] } {
  if (traces.length < PASSAGES_MIN) return { restent: [], nouveaux: [] };
  const visites = new Map<number, Set<number>>();
  traces.forEach((t, n) => { for (const k of t.mailles.keys()) { const s = visites.get(k); if (s) s.add(n); else visites.set(k, new Set([n])); } });
  const passeesPres = (p: Point) => { const s = new Set<number>(); for (const k of voisines(p)) for (const n of visites.get(k) ?? []) s.add(n); return s; };

  const vus = new Set<string>(), candidats: (Portion & { poids: number })[] = [];
  const arrondi = (p: Point) => `${Math.round(p.lat / 0.001)}:${Math.round(p.lon / 0.0015)}`;
  for (const t of traces) {
    const total = t.cumul[t.cumul.length - 1] ?? 0;
    let i = 0, j = 0;
    for (let depart = ABORDS_M; depart + LONGUEUR_M <= total - ABORDS_M; depart += PAS_DEPARTS) {
      while (t.cumul[i] < depart) i++;
      while (t.cumul[j] < depart + LONGUEUR_M) j++;
      const a = t.points[i], b = t.points[j];
      if (ecart(a, b) < CORDE_MIN) continue;
      const milieu = t.points[(i + j) >> 1];
      const cle = `${arrondi(a)}|${arrondi(milieu)}|${arrondi(b)}`;
      if (vus.has(cle)) continue;
      vus.add(cle);
      const auMilieu = passeesPres(milieu), aLaFin = passeesPres(b);
      const possibles = [...passeesPres(a)].filter((n) => auMilieu.has(n) && aLaFin.has(n));
      if (possibles.length < PASSAGES_MIN) continue;
      const points = t.points.slice(i, j + 1).map((p) => ({ lat: p.lat, lon: p.lon }));
      const { reperes, distance } = modeleDe(points);
      const fois = possibles.filter((n) => passages(traces[n], reperes, distance).length > 0).length;
      if (fois >= PASSAGES_MIN) candidats.push({ points, reperes, distance, poids: fois });
    }
  }
  const enLice: { reperes: Point[]; poids: number; connu?: number; portion?: Portion }[] = connus.map((c, connu) => {
    const fois = traces.filter((t) => passages(t, c.reperes, c.distance).length > 0).length;
    return { reperes: c.reperes, poids: fois >= PASSAGES_MIN ? fois * AVANTAGE_CONNU : 0, connu };
  }).filter((c) => c.poids > 0);
  for (const { poids, ...portion } of candidats) enLice.push({ reperes: portion.reperes, poids, portion });
  enLice.sort((x, y) => y.poids - x.poids);
  const pris: typeof enLice = [];
  for (const c of enLice) {
    if (pris.length >= max) break;
    if (!pris.some((r) => recouvre(c.reperes, r.reperes) > RECOUVREMENT_MAX)) pris.push(c);
  }
  return {
    restent: pris.flatMap((c) => (c.connu === undefined ? [] : [c.connu])),
    nouveaux: pris.flatMap((c) => (c.portion ? [c.portion] : [])),
  };
}
