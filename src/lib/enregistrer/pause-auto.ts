/**
 * LA PAUSE AUTOMATIQUE D'UNE COURSE ENREGISTRÉE AU TÉLÉPHONE (21/12/2026).
 *
 * Au feu rouge, la distance s'arrêtait et le chrono continuait : l'allure moyenne baissait sans que
 * le coureur ait ralenti. Module PUR, éprouvé par `tests/pause-auto.crash.test.ts`.
 *
 * On ne sait qu'on est arrêté qu'au bout de quelques secondes : la pause est donc datée du DÉBUT de
 * l'arrêt, et la reprise du dernier instant immobile. L'écran retire ou rend ces secondes au chrono.
 *
 * ⚠️ SANS POINT GPS, PAS DE PAUSE : un signal perdu n'est pas un arrêt (tunnel, sous-bois).
 */
import { haversineM, PRECISION_MAX_M, VITESSE_MAX_MPS, type PointGps } from "./gps";

/** Arrêt confirmé quand la puce mesure la vitesse. */
export const ARRET_VITESSE_MS = 6_000;
/** La puce mesure la vitesse en course et se tait à l'arrêt (iPhone) : la position confirme. */
export const ARRET_MUET_MS = 15_000;
/** Aucune vitesse, jamais : seule la position distingue un marcheur lent d'un arrêt, il faut du recul. */
export const ARRET_POSITION_MS = 40_000;
/** Resté dans ce rayon : immobile. Un marcheur à 1,4 km/h en sort en 40 s. */
export const RAYON_ARRET_M = 15;
/** Sous cette vitesse mesurée (1 km/h), on ne marche plus. ⚠️ 0,5 coupait un trailer en montée raide. */
export const VITESSE_IMMOBILE_MPS = 0.3;
/** Sans vitesse, il faut s'éloigner d'autant pour être reparti : la dérive d'un GPS moyen dépasse 15 m. */
export const RAYON_REPRISE_M = 30;
/** À cette vitesse (3,6 km/h) ou plus, on est reparti. */
export const VITESSE_REPRISE_MPS = 1;
/** Un trou plus long que ça entre deux points : la vitesse ne prouve plus un arrêt CONTINU. */
const TROU_MS = 10_000;
/** Au-delà, même la position ne prouve plus rien. */
const TROU_MAX_MS = 60_000;

type Lieu = { lat: number; lng: number; t: number };
export type EtatPauseAuto = {
  enPause: boolean;
  /** Points reçus depuis le début de l'arrêt supposé (le premier est l'ancre). */
  lieux: Lieu[];
  /** Tous les points depuis l'ancre portent une vitesse nulle, sans trou. */
  lent: boolean;
  /** Dernier point où la puce a mesuré un mouvement, sans trou depuis : l'arrêt commence là. */
  roule: Lieu | null;
  /** Cette puce mesure la vitesse (certains téléphones envoient toujours 0 ou rien). */
  mesure: boolean;
  /** Le coureur s'est déjà mis en route : on n'arrête pas un chrono qui attend le départ. */
  parti: boolean;
  dernier: number | null;
  /** Dernier instant immobile, pendant la pause. */
  calme: number;
  reprises: number;
  /** Horloge du téléphone moins horloge du GPS (ms) : elles diffèrent parfois de plusieurs secondes. */
  ecart: number | null;
};
export const PAUSE_AUTO_INITIALE: EtatPauseAuto = { enPause: false, lieux: [], lent: true, roule: null, mesure: false, parti: false, dernier: null, calme: 0, reprises: 0, ecart: null };
/** `a` : instant de l'arrêt ou de la reprise, à l'horloge du téléphone (ms). */
/** Repartir de zéro sans oublier ce qu'on sait du téléphone (écart d'horloge, puce). */
export const pauseAutoRemise = (e: EtatPauseAuto): EtatPauseAuto => ({ ...PAUSE_AUTO_INITIALE, ecart: e.ecart, mesure: e.mesure });
export type EvenementPause = { type: "pause" | "reprise"; a: number };

const m = (a: Lieu, b: Lieu) => haversineM(a.lat, a.lng, b.lat, b.lng);

/** Un point de plus, reçu à `recuA` (horloge du téléphone). */
export function suivrePauseAuto(e: EtatPauseAuto, p: PointGps, recuA: number, pointeMps = VITESSE_MAX_MPS): { etat: EtatPauseAuto; evenement: EvenementPause | null } {
  if (![p.lat, p.lng, p.time].every(Number.isFinite) || (p.accuracy != null && p.accuracy > PRECISION_MAX_M)
    || (e.dernier != null && p.time <= e.dernier)) return { etat: e, evenement: null };
  const ici: Lieu = { lat: p.lat, lng: p.lng, t: p.time };
  // Le plus petit retard observé : un paquet de points livré en retard ne dérègle pas l'horloge.
  const ecart = Math.min(e.ecart ?? Infinity, recuA - p.time);
  const lue = typeof p.speed === "number" && Number.isFinite(p.speed) && p.speed >= 0 && p.speed <= pointeMps ? p.speed : null;
  const mesure = e.mesure || (lue ?? 0) >= VITESSE_REPRISE_MPS;
  const v = mesure ? lue : null; // un « 0 » d'une puce qui n'a jamais rien mesuré ne dit rien
  const lent = v != null && v < VITESSE_IMMOBILE_MPS;
  const trou = e.dernier == null ? 0 : p.time - e.dernier;
  const roule = v != null && !lent ? ici : trou > TROU_MS ? null : e.roule;
  const base = { ...e, mesure, ecart, roule, dernier: p.time };
  const ancre = e.lieux[0];

  if (e.enPause) {
    const d = m(ancre, ici);
    const loin = d > RAYON_REPRISE_M;
    const reprises = !lent && (loin || (v ?? 0) >= VITESSE_REPRISE_MPS) ? e.reprises + 1 : 0;
    // ⚠️ La dérive d'un GPS arrêté dépasse vite 5 m : trop serré, ce rayon rendait des dizaines de secondes d'arrêt.
    const calme = reprises === 0 && (lent || ((v ?? 0) < 0.7 && d < (mesure ? RAYON_ARRET_M : 10))) ? p.time : e.calme;
    if (reprises < 2) return { etat: { ...base, reprises, calme }, evenement: null };
    return {
      etat: { ...PAUSE_AUTO_INITIALE, mesure, ecart, parti: true, dernier: p.time, lieux: [{ ...ici, t: e.calme }] }, // une dérive prise pour un départ : l'arrêt suivant repart de là
      evenement: { type: "reprise", a: e.calme + ecart },
    };
  }

  const d = ancre ? m(ancre, ici) : 0;
  if (!ancre || d > RAYON_ARRET_M || trou > TROU_MAX_MS || (v != null && !lent)) {
    return { etat: { ...base, lieux: [ici], lent: true, parti: e.parti || d > RAYON_ARRET_M || (v ?? 0) >= VITESSE_REPRISE_MPS }, evenement: null };
  }
  const lieux = [...e.lieux, ici], toutLent = e.lent && lent && trou <= TROU_MS;
  // Sans vitesse, l'ancre date d'AVANT l'arrêt : il commence au premier point resté près d'ici.
  let i = lieux.length - 1;
  if (toutLent) i = 0; else while (i > 0 && m(lieux[i - 1], ici) < 8) i--;
  if (!e.parti || p.time - ancre.t < (toutLent ? ARRET_VITESSE_MS : mesure ? ARRET_MUET_MS : ARRET_POSITION_MS)) {
    return { etat: { ...base, lieux, lent: toutLent }, evenement: null };
  }
  return {
    etat: { ...base, enPause: true, lieux: [ici], lent: true, calme: p.time, reprises: 0 },
    evenement: { type: "pause", a: (roule && m(roule, ici) < 2 * RAYON_ARRET_M ? roule.t : lieux[i].t) + ecart },
  };
}

/** Le réglage du coureur, gardé sur le téléphone. Allumée par défaut. */
export const CLE_PAUSE_AUTO = "pacevo_pause_auto";
export const pauseAutoVoulue = (st: Pick<Storage, "getItem"> | null): boolean => { try { return st?.getItem(CLE_PAUSE_AUTO) !== "non"; } catch { return true; } };
