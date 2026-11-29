/**
 * L'ALTITUDE D'UN TRACÉ — échantillonnage, dénivelé honnête, et un échec qui se dit.
 *
 * ── LA SOURCE : IGN RGE ALTI (28/11/2026) ─────────────────────────────────────────────
 * Cyprien : « Autour de la Citadelle » (Lille) affichait 138 m de D+ ; « il y a maximum 50 m ».
 * L'altitude venait d'open-meteo (Copernicus GLO-90, ~90 m, un modèle de SURFACE : la cime des
 * arbres du bois de la Citadelle comptait comme du relief) : 15 → 41 m, D+ 150 à 164 m. Le RGE
 * ALTI de l'IGN est le relief du SOL, au mètre : 17 → 21,6 m. Et l'offre gratuite d'open-meteo
 * est réservée à un usage NON commercial ; le RGE ALTI est sous Licence Ouverte 2.0 (réutilisation
 * commerciale permise, source citée : mentions légales et data/LICENCE.md).
 * Hors de France (pas de couverture : -99999), l'altitude est dite indisponible.
 *
 * ── LA MÉTHODE, LA MÊME PARTOUT ─────────────────────────────────────────────────────
 * La carte et le catalogue (scripts/parcours-denivele-remesurer.ts) mesurent avec CES fonctions :
 * un point tous les `PAS_CIBLE_M` le long du tracé, et une montée ne compte que si elle dépasse
 * `SEUIL_M` depuis le dernier creux (hystérésis, la méthode des GPS de randonnée). Deux méthodes
 * différentes donnaient deux D+ pour le même parcours, la fiche et la carte se contredisaient.
 *
 * ── DÉFAUTS DÉJÀ CORRIGÉS (22/09/2026) ──────────────────────────────────────────────
 * Le bruit additionné comme des côtes (→ hystérésis) ; un nombre fixe de points quelle que soit
 * la longueur (→ un pas en mètres) ; un échec de lecture rendu en zéros (→ `null`, et l'écran
 * dit « altitude indisponible »).
 *
 * Tout est pur sauf `chargerProfil` ; `tests/trace.test.ts` rejoue des profils connus.
 */

import { estErreurTransitoire } from "@/lib/cron/transitoire";

export type Point = { lat: number; lng: number };

/** Le pas visé entre deux mesures d'altitude, en mètres (RGE ALTI : une maille de 1 à 5 m). */
export const PAS_CIBLE_M = 10;
/** Plafond de points : la limite d'une requête de l'IGN (5 000), soit 50 km au pas cible. */
export const POINTS_MAX = 5000;
/** Une montée compte à partir de ce cumul, en mètres (talus, ponts, ±1 m du modèle). */
export const SEUIL_M = 3;
/** Au-delà d'un point sur dix sans altitude (frontière, mer), le dénivelé n'est pas connu. */
export const PART_MANQUANTE_MAX = 0.1;
/** Un trou plus long que ça (30 m au pas cible) cache peut-être une côte : le dénivelé n'est pas connu. */
export const TROU_MAX_POINTS = 3;
/** Un trou plus long est accepté si ses deux bords sont à cette altitude au plus : le niveau de la mer (voir `deniveleMesure`). */
export const BORD_DE_MER_MAX_M = 10;
/** …et seulement jusqu'à 400 m (40 points) : une jetée, une plage, un estran. Au-delà, le « trou en mer » peut
 *  cacher une falaise (points posés au-dessus du fond marin) entre deux plages : la montée disparaîtrait. */
export const TROU_COTIER_MAX_POINTS = 40;
/**
 * Lissage par MÉDIANE sur 2 × LISSAGE + 1 points (≈ 50 m) avant de compter le dénivelé. Au mètre
 * près, le relief du sol voit ce qu'un coureur ne monte pas : le fond de la rivière sous un pont, un
 * fossé, une digue, le pied d'un mur. Mesuré le 28/11/2026 sur 30 parcours : la médiane efface ces
 * pics d'un ou deux points (« Entre calanques et collines » 305 → 249 m, une boucle le long de
 * l'eau 1 215 → 763 m) et laisse la montagne intacte (Col de la Crèche 627 → 615 m, Lac du Vallon
 * 1 409 → 1 392 m). Limite connue : un long TUNNEL reste une bosse (le sol passe par-dessus).
 */
export const LISSAGE = 2;

/** La médiane glissante, fenêtre 2k+1 CENTRÉE (resserrée aux extrémités : le départ et l'arrivée
 *  gardent leur altitude, sinon une montée régulière perdait ses deux bouts). */
export function lisser(z: number[], k = LISSAGE): number[] {
  if (k <= 0) return z.slice();
  return z.map((_, i) => {
    const r = Math.min(k, i, z.length - 1 - i);
    const w = z.slice(i - r, i + r + 1).sort((a, b) => a - b);
    return w[r];
  });
}
/** Le service de calcul altimétrique de la Géoplateforme (IGN), 5 requêtes par seconde par adresse. */
export const URL_ALTI_IGN = "https://data.geopf.fr/altimetrie/1.0/calcul/alti/rest/elevation.json";

const R_TERRE_KM = 6371;

export function haversineKm(a: Point, b: Point): number {
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const s = Math.sin(dLat / 2) ** 2 +
    Math.cos((a.lat * Math.PI) / 180) * Math.cos((b.lat * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
  return R_TERRE_KM * 2 * Math.atan2(Math.sqrt(s), Math.sqrt(1 - s));
}

export function distanceKm(pts: Point[]): number {
  let d = 0;
  for (let i = 1; i < pts.length; i++) d += haversineKm(pts[i - 1], pts[i]);
  return d;
}

/**
 * Des points RÉGULIÈREMENT espacés le long du tracé (interpolés entre ses sommets), un tous les
 * ~`pasM`, extrémités comprises, au plus `max`. Un tracé simplifié (91 sommets pour les 5,4 km
 * de la Citadelle) ne garde que ses virages : mesurer ses seuls sommets sauterait les bosses des
 * longues lignes droites. Rend aussi la distance (m) de chaque point depuis le départ.
 */
export function echantillonner(pts: Point[], pasM = PAS_CIBLE_M, max = POINTS_MAX): { points: Point[]; abscisses: number[] } {
  if (pts.length === 0) return { points: [], abscisses: [] };
  const cumul = [0];
  for (let i = 1; i < pts.length; i++) cumul.push(cumul[i - 1] + haversineKm(pts[i - 1], pts[i]) * 1000);
  const total = cumul[cumul.length - 1];
  if (pts.length === 1 || total === 0) return { points: [pts[0]], abscisses: [0] };
  const n = Math.min(max, Math.max(2, Math.ceil(total / pasM) + 1));
  const points: Point[] = [], abscisses: number[] = [];
  let j = 1;
  for (let k = 0; k < n; k++) {
    const x = (k * total) / (n - 1);
    while (j < pts.length - 1 && cumul[j] < x) j++;
    const a = pts[j - 1], b = pts[j], l = cumul[j] - cumul[j - 1];
    const t = l > 0 ? Math.min(1, Math.max(0, (x - cumul[j - 1]) / l)) : 0;
    points.push({ lat: a.lat + (b.lat - a.lat) * t, lng: a.lng + (b.lng - a.lng) * t });
    abscisses.push(x);
  }
  return { points, abscisses };
}

/**
 * L'altitude de chaque sommet du tracé, interpolée entre les deux mesures qui l'encadrent (par
 * la distance parcourue) : de quoi dessiner le profil et exporter le GPX point par point.
 */
export function altitudesAuxSommets(pts: Point[], abscisses: number[], mesures: number[]): number[] {
  if (pts.length === 0 || abscisses.length === 0 || abscisses.length !== mesures.length) return [];
  const out: number[] = [];
  let x = 0, k = 0;
  for (let i = 0; i < pts.length; i++) {
    if (i > 0) x += haversineKm(pts[i - 1], pts[i]) * 1000;
    while (k < abscisses.length - 2 && abscisses[k + 1] < x) k++;
    const x0 = abscisses[k], x1 = abscisses[Math.min(k + 1, abscisses.length - 1)];
    const z0 = mesures[k], z1 = mesures[Math.min(k + 1, mesures.length - 1)];
    const t = x1 > x0 ? Math.min(1, Math.max(0, (x - x0) / (x1 - x0))) : 0;
    out.push(z0 + (z1 - z0) * t);
  }
  return out;
}

/**
 * Dénivelé positif et négatif avec hystérésis : on ne valide une montée que lorsqu'elle
 * dépasse `seuil` depuis le dernier point bas, et réciproquement. Le bruit de ±2 m du
 * modèle d'altitude ne franchit jamais le seuil ; une vraie côte, si.
 */
export function denivele(elevs: number[], seuil = SEUIL_M): { gain: number; perte: number } {
  if (elevs.length < 2) return { gain: 0, perte: 0 };
  let gain = 0, perte = 0;
  let ref = elevs[0];   // dernier point de retournement CONFIRMÉ
  let ext = elevs[0];   // extremum atteint depuis `ref`, dans le sens courant
  let bas = elevs[0], haut = elevs[0]; // utilisés tant que le sens est inconnu
  let sens: 0 | 1 | -1 = 0;
  for (let i = 1; i < elevs.length; i++) {
    const x = elevs[i];
    if (sens === 0) {
      // Tant qu'on n'a pas franchi le seuil, on ne sait pas si ça monte ou descend :
      // on suit les deux extrêmes, et c'est le premier franchissement qui tranche.
      bas = Math.min(bas, x); haut = Math.max(haut, x);
      if (haut - bas >= seuil) {
        if (x >= haut - 1e-9) { sens = 1; ref = bas; ext = haut; }
        else { sens = -1; ref = haut; ext = bas; }
      }
      continue;
    }
    if (sens === 1) {
      if (x >= ext) { ext = x; continue; }
      // Retournement confirmé seulement si la redescente dépasse le seuil.
      if (ext - x >= seuil) { gain += ext - ref; ref = ext; ext = x; sens = -1; }
      continue;
    }
    if (x <= ext) { ext = x; continue; }
    if (x - ext >= seuil) { perte += ref - ext; ref = ext; ext = x; sens = 1; }
  }
  // La dernière montée (ou descente) en cours compte aussi, si elle dépasse le seuil.
  if (sens === 1 && ext - ref >= seuil) gain += ext - ref;
  if (sens === -1 && ref - ext >= seuil) perte += ref - ext;
  return { gain: Math.round(gain), perte: Math.round(perte) };
}

/**
 * Le dénivelé d'altitudes dont certaines manquent (`null` : hors couverture), ou `null` si plus
 * d'un point sur dix manque — calculé sur le reste, il serait sous-estimé et affiché comme mesuré.
 */
export function deniveleMesure(z: (number | null)[], seuil = SEUIL_M): { gain: number; perte: number; min: number; max: number } | null {
  const e = z.filter((v): v is number => typeof v === "number" && Number.isFinite(v));
  if (e.length < 2 || e.length < (1 - PART_MANQUANTE_MAX) * z.length) return null;
  // Des trous ISOLÉS seulement (relecture du 28/11/2026) : un bloc continu sans altitude (une
  // frontière, un bord de dalle) recollerait ses deux bords et sauterait la côte du milieu.
  // Exception (audit du 28/11/2026) : un trou dont les DEUX bords sont au niveau de la mer (plage,
  // jetée, estran, bac sur un estuaire). Le tracé passe au-dessus de l'eau ou du sable, là où l'IGN ne
  // donne pas d'altitude : il n'y a aucune côte à sauter. Sans elle, 26 sentiers du littoral (Corse,
  // Bretagne, Cotentin) gardaient un dénivelé d'origine inconnue, faute d'une jetée de 40 m.
  const valide = (v: number | null | undefined): v is number => typeof v === "number" && Number.isFinite(v);
  for (let i = 0; i < z.length; ) {
    if (valide(z[i])) { i++; continue; }
    const debut = i;
    while (i < z.length && !valide(z[i])) i++;
    if (i - debut <= TROU_MAX_POINTS) continue;
    if (i - debut > TROU_COTIER_MAX_POINTS) return null;
    const avant = debut > 0 ? z[debut - 1] : null, apres = i < z.length ? z[i] : null;
    const auNiveauDeLaMer = (b: number | null | undefined) => b == null || (valide(b) && b <= BORD_DE_MER_MAX_M);
    if (!(auNiveauDeLaMer(avant) && auNiveauDeLaMer(apres))) return null;
  }
  // Min et max du profil LISSÉ, comme le dénivelé : un point isolé aberrant (bord de falaise, pied de
  // mur) ne fait plus un « 591 m » sur une balade de bord de mer (audit du 28/11/2026).
  const l = lisser(e);
  return { ...denivele(l, seuil), min: Math.round(Math.min(...l)), max: Math.round(Math.max(...l)) };
}

/** Sous ce niveau, le point est EN MER (audit du 28/11/2026 : des sentiers littoraux descendaient à
 *  −410 m, −748 m, avec des pentes de 845 % : le relief marin sous un tracé posé au bord de la falaise).
 *  Aucun sentier de France ne descend si bas (les polders les plus bas sont vers −2 m). */
export const ALTITUDE_MIN_TERRE_M = -10;

/** Une altitude lue à l'IGN : `null` hors couverture (-99999), sinon le nombre. */
export function altitudeIgn(v: unknown): number | null | undefined {
  if (typeof v !== "number" || !Number.isFinite(v)) return undefined; // réponse illisible
  return v < ALTITUDE_MIN_TERRE_M ? null : v; // -99999 (hors couverture) ou en mer : pas une altitude du sentier
}

/**
 * Lit à l'IGN l'altitude de points (au plus `POINTS_MAX` par requête), avec UN nouvel essai après
 * une pause pour un refus passager (429, 503). `null` si la lecture échoue ou si la réponse est
 * incomplète ; une altitude hors couverture vaut `null` dans le tableau rendu.
 */
export async function lireAltitudesIgn(
  points: Point[],
  opts: { fetch?: typeof fetch; signal?: AbortSignal; reessai?: boolean; pauseMs?: number } = {},
): Promise<(number | null)[] | null> {
  const f = opts.fetch ?? fetch;
  const out: (number | null)[] = [];
  for (let d = 0; d < points.length; d += POINTS_MAX) {
    const lot = points.slice(d, d + POINTS_MAX);
    const corps = JSON.stringify({
      lon: lot.map((p) => p.lng.toFixed(6)).join("|"), lat: lot.map((p) => p.lat.toFixed(6)).join("|"),
      resource: "ign_rge_alti_wld", delimiter: "|", zonly: "true",
    });
    const lire = () => f(URL_ALTI_IGN, { method: "POST", headers: { "Content-Type": "application/json" }, body: corps, signal: opts.signal });
    try {
      let r: Response;
      // Une coupure réseau (pas un abandon) mérite le même unique nouvel essai qu'un refus passager.
      try { r = await lire(); }
      catch (e) {
        if (opts.signal?.aborted || !(opts.reessai ?? true)) throw e;
        await pause(opts.pauseMs ?? 1500, opts.signal);
        r = await lire();
      }
      // ⚠️ UN REFUS PASSAGER N'EST PAS UNE ALTITUDE INCONNUE (crash-test du 27/11/2026) : un seul
      // nouvel essai, après une pause, pour un statut passager (408, 429, 502, 503, 504 :
      // `estErreurTransitoire`, la règle du projet). Un refus définitif (400) n'est pas réessayé.
      if (estErreurTransitoire(null, r.status) && (opts.reessai ?? true)) {
        await pause(opts.pauseMs ?? 1500, opts.signal);
        r = await lire();
      }
      if (!r.ok) return null;
      const j = await r.json() as { elevations?: unknown };
      // ⚠️ ON VÉRIFIE LE TYPE BRUT : `Number(null)` vaut 0, un tableau de `null` passait pour un
      // profil au niveau de la mer. Un paquet incomplet fausserait l'alignement : tout est refusé.
      const e = Array.isArray(j.elevations) ? j.elevations.map(altitudeIgn) : null;
      if (!e || e.length !== lot.length || e.some((v) => v === undefined)) return null;
      out.push(...(e as (number | null)[]));
    } catch { return null; }
  }
  return out;
}

export type Profil = { altitudes: number[]; gain: number; perte: number; min: number; max: number };

/** Une pause qu'un abandon interrompt (le tracé a changé entre-temps). */
function pause(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((ok, ko) => {
    const t = setTimeout(ok, ms);
    signal?.addEventListener("abort", () => { clearTimeout(t); ko(new Error("abandon")); }, { once: true });
  });
}

/**
 * Le profil complet d'un tracé, mesuré à l'IGN — ou `null` si la lecture échoue ou si l'altitude
 * manque sur plus d'un point sur dix (hors de France).
 *
 * ⚠️ `null`, JAMAIS DES ZÉROS : un profil plat inventé se lit comme un fait sur l'écran (D+ 0 m,
 * difficulté facile, durée sans pénalité de montée). L'interface dit « altitude indisponible ».
 */
export async function chargerProfil(
  pts: Point[],
  opts: { fetch?: typeof fetch; signal?: AbortSignal; pasM?: number; max?: number; reessai?: boolean; pauseMs?: number } = {},
): Promise<Profil | null> {
  if (pts.length < 2) return null;
  const { points, abscisses } = echantillonner(pts, opts.pasM ?? PAS_CIBLE_M, opts.max ?? POINTS_MAX);
  const z = await lireAltitudesIgn(points, opts);
  if (!z) return null;
  const d = deniveleMesure(z);
  if (!d) return null;
  // Les trous isolés (au plus un point sur dix) prennent l'altitude mesurée la plus proche avant
  // eux, pour le dessin seulement : le D+ est calculé sans eux.
  const pleines: number[] = [];
  let derniere = z.find((v): v is number => v != null)!;
  for (const v of z) { if (v != null) derniere = v; pleines.push(derniere); }
  const altitudes = altitudesAuxSommets(pts, abscisses, pleines);
  if (altitudes.length !== pts.length) return null;
  return { altitudes, gain: d.gain, perte: d.perte, min: d.min, max: d.max };
}

/**
 * Le profil OSRM qui correspond à l'activité.
 *
 * ⚠️ TOUT PASSAIT PAR `foot`, VÉLO COMPRIS : l'itinéraire d'un parcours à vélo suivait
 * les sentiers piétons, donc une distance et un temps qui ne correspondaient à rien de
 * roulable. Le serveur public OSRM n'expose que `foot`, `bike` et `car`.
 */
export function profilOsrm(activite: string): "foot" | "bike" {
  return activite === "velo" || activite === "vtt" || activite === "bike" ? "bike" : "foot";
}
