/**
 * L'ALLURE EN DIRECT D'UNE COURSE ENREGISTRÉE AU TÉLÉPHONE (21/12/2026).
 *
 * Cyprien : « je viens de voir mon allure en direct, est-ce que ça va mettre la bonne chose ? »
 * Module PUR, éprouvé par `tests/allure-directe.crash.test.ts` sur une sortie simulée.
 *
 * ⚠️ TROIS DÉFAUTS DE L'ANCIEN CALCUL (la vitesse du dernier point, seule) :
 *  · ELLE SAUTAIT à chaque seconde : un point GPS isolé se trompe de plusieurs dizaines de
 *    secondes au kilomètre, et l'écran virait du vert à l'orange sans que le coureur ait changé ;
 *  · ELLE SE FIGEAIT à l'arrêt : au feu rouge, l'écran gardait « 5:00 /km » ;
 *  · L'ANNONCE DU KILOMÈTRE lisait cette allure-là, celle de l'instant où il s'achevait, au lieu
 *    de l'allure tenue sur le kilomètre.
 *
 * Ici : la moyenne des vitesses mesurées par la puce GPS (effet Doppler, bien plus juste que la
 * différence de deux positions) sur les dernières secondes ; à défaut, la distance retenue sur
 * une fenêtre plus longue. Sans mesure récente, `null` : l'écran montre « — », pas un vieux chiffre.
 */
import type { Pas, PointGps } from "./gps";
import { PRECISION_MAX_M, VITESSE_MAX_MPS } from "./gps";

/** Fenêtre de moyenne quand le téléphone donne la vitesse. */
export const FENETRE_VITESSE_MS = 10_000;
/** Fenêtre quand il ne la donne pas : deux positions se trompent davantage, il faut plus de recul. */
export const FENETRE_DISTANCE_MS = 25_000;
/** Sous cette vitesse (1,8 km/h), on est à l'arrêt : une allure n'a plus de sens. */
export const VITESSE_ARRET_MPS = 0.5;

type Mesure = { t: number; v: number };
type Ancre = { t: number; m: number };
export type EtatAllure = { vitesses: Mesure[]; ancres: Ancre[]; metres: number; dernier: number | null };
export const ALLURE_INITIALE: EtatAllure = { vitesses: [], ancres: [], metres: 0, dernier: null };

/** Un point de plus, avec le verdict du filtre de distance (`avancerGps`). */
export function suivreAllure(e: EtatAllure, p: PointGps, pas: Pas, pointeMps = VITESSE_MAX_MPS): EtatAllure {
  // Un point imprécis, absurde ou en retard ne dit rien de l'allure.
  if (pas.motif === "imprecis" || pas.motif === "saut" || pas.motif === "horloge") return e;
  // La position a sauté (tunnel, véhicule) : les mesures d'avant ne parlent plus d'ici.
  const base = pas.motif === "reancre" || pas.motif === "premier" ? { ...ALLURE_INITIALE, metres: e.metres } : e;
  const metres = base.metres + pas.metres;
  const v = typeof p.speed === "number" && Number.isFinite(p.speed) && p.speed >= 0 && p.speed <= pointeMps
    && (p.accuracy == null || p.accuracy <= PRECISION_MAX_M) ? p.speed : null;
  return {
    metres,
    dernier: p.time,
    vitesses: (v == null ? base.vitesses : [...base.vitesses, { t: p.time, v }]).filter((x) => p.time - x.t < FENETRE_VITESSE_MS),
    ancres: (pas.motif === "derive" ? base.ancres : [...base.ancres, { t: p.time, m: metres }]).filter((x) => p.time - x.t <= FENETRE_DISTANCE_MS),
  };
}

/** La vitesse à afficher (m/s), ou `null` si rien de récent ne la mesure ou si l'on est à l'arrêt. */
export function vitesseDirecte(e: EtatAllure, maintenant: number): number | null {
  if (e.dernier == null || maintenant - e.dernier > FENETRE_VITESSE_MS) return null;
  let v: number | null = null;
  const recentes = e.vitesses.filter((x) => maintenant - x.t < FENETRE_VITESSE_MS);
  // Que des « 0 » : à l'arrêt, ou un téléphone qui ne mesure pas sa vitesse. La distance tranche.
  if (recentes.length >= 3 && recentes.some((x) => x.v > 0)) v = recentes.reduce((s, x) => s + x.v, 0) / recentes.length;
  else if (e.ancres.length >= 2) {
    const a = e.ancres[0], b = e.ancres[e.ancres.length - 1];
    const dt = (b.t - a.t) / 1000;
    // Plus rien de retenu depuis 10 s alors que les points arrivent : le coureur s'est arrêté.
    if (dt >= 5 && maintenant - b.t <= FENETRE_VITESSE_MS) v = (b.m - a.m) / dt;
  }
  return v != null && v > VITESSE_ARRET_MPS ? v : null;
}

/** m/s → min/km (0 = pas d'allure à montrer, la convention de l'écran). */
export const allureMinKm = (v: number | null): number => (v != null && v > 0 ? 1000 / v / 60 : 0);

/**
 * L'allure TENUE sur les derniers kilomètres entiers franchis (min/km), à partir du chrono au
 * passage précédent. Le franchissement tombe entre deux points : on ramène le temps à la distance
 * réellement parcourue depuis ce passage.
 */
export function allureDuKm(passage: { km: number; sec: number }, km: number, sec: number): number {
  const d = km - passage.km;
  return d > 0 && sec > passage.sec ? (sec - passage.sec) / 60 / d : 0;
}
