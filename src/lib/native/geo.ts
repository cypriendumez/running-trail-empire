// ─────────────────────────────────────────────────────────────────────────────
//  Couche GPS unifiée — web ↔ app native (Capacitor).
//  - WEB : navigator.geolocation (fonctionne écran ALLUMÉ — limite du navigateur).
//  - APP NATIVE : plugin background-geolocation → suivi en ARRIÈRE-PLAN, écran éteint,
//    téléphone dans la poche, exactement comme Strava.
//  AUCUN import de package Capacitor ici → le build web reste 100 % intact. La version
//  native lit le plugin injecté dans window.Capacitor (présent uniquement dans l'app).
// ─────────────────────────────────────────────────────────────────────────────

import { classerErreurGps, type ErreurGps } from "@/lib/enregistrer/gps";

export type GeoPoint = { lat: number; lng: number; accuracy: number | null; speed: number | null; time: number };

type CapPlugins = {
  isNativePlatform?: () => boolean;
  Plugins?: {
    // ⚠️ `addWatcher` est une méthode « à rappel » : le pont d'iOS et d'Android rend l'identifiant
    // TOUT DE SUITE, une chaîne, pas une promesse (`nativeCallback`, Capacitor 8.5.3, lu le
    // 22/12/2026). Un `.then` dessus lève une erreur : la météo de l'appli restait muette. Toujours
    // passer par `Promise.resolve(…)` ou `await`.
    BackgroundGeolocation?: {
      addWatcher: (
        opts: { backgroundMessage?: string; backgroundTitle?: string; requestPermissions?: boolean; stale?: boolean; distanceFilter?: number },
        cb: (loc: { latitude: number; longitude: number; accuracy?: number; speed?: number; time?: number } | null, err?: { code?: string; message?: string }) => void,
      ) => string | Promise<string>;
      removeWatcher: (opts: { id: string }) => Promise<void>;
    };
  };
};
const cap = (): CapPlugins | undefined => (typeof window !== "undefined" ? (window as unknown as { Capacitor?: CapPlugins }).Capacitor : undefined);

/** Tourne-t-on dans l'app native (Capacitor) plutôt que dans un navigateur web ? */
export const isNativeApp = (): boolean => !!cap()?.isNativePlatform?.();

/**
 * L'appli avec son module de GPS en arrière-plan (`@capacitor-community/background-geolocation`,
 * déclaré dans `appli/package.json` le 03/12/2026). Une ancienne construction de l'appli, sans le
 * module, retombe sur le GPS du navigateur.
 */
export const gpsNatifDisponible = (): boolean => isNativeApp() && !!cap()?.Plugins?.BackgroundGeolocation;

/**
 * Démarre le suivi GPS de la course. Renvoie une fonction d'arrêt.
 * En app native → enregistre en arrière-plan (écran éteint). En web → écran allumé requis.
 */
export async function startRunTracking(onPoint: (p: GeoPoint) => void, onError?: (e: ErreurGps) => void): Promise<() => void> {
  const BG = cap()?.Plugins?.BackgroundGeolocation;
  // ── App native : géolocalisation en arrière-plan (comme Strava) ──
  if (isNativeApp() && BG) {
    // `backgroundMessage` = suivi en arrière-plan (pilule bleue sur iPhone, notification sur
    // Android). Sur iPhone, le module demandait alors « Toujours » : corrigé dans l'appli pour ne
    // demander que « Pendant l'utilisation », qui suffit (appli/scripts/gps-pendant-utilisation.cjs).
    const id = await BG.addWatcher(
      {
        backgroundMessage: "Enregistrement de ta course en cours…",
        backgroundTitle: "Pacevo",
        requestPermissions: true,
        stale: false,
        // ⚠️ 0, PAS 5 : filtré à 5 m, le GPS se tait à l'arrêt, et le silence passait pour un signal perdu
        // (21/12/2026). La puce tourne de toute façon : seuls les points livrés changent.
        distanceFilter: 0,
      },
      (loc, err) => {
        // L'erreur est CLASSÉE (refus, indisponible, délai) : l'écran dit la vraie raison (16/12/2026).
        if (err) { onError?.(classerErreurGps(err)); return; }
        if (loc) onPoint({ lat: loc.latitude, lng: loc.longitude, accuracy: loc.accuracy ?? null, speed: loc.speed ?? null, time: loc.time ?? Date.now() });
      },
    );
    return () => { BG.removeWatcher({ id }).catch(() => undefined); };
  }
  // ── Web : navigateur (écran allumé) ──
  if (typeof navigator !== "undefined" && navigator.geolocation) {
    const wid = navigator.geolocation.watchPosition(
      (pos) => onPoint({ lat: pos.coords.latitude, lng: pos.coords.longitude, accuracy: pos.coords.accuracy ?? null, speed: pos.coords.speed ?? null, time: pos.timestamp }),
      (e) => onError?.(classerErreurGps(e)),
      { enableHighAccuracy: true, maximumAge: 1000, timeout: 15000 },
    );
    return () => navigator.geolocation.clearWatch(wid);
  }
  onError?.("indisponible");
  return () => undefined;
}

/** Le temps laissé quand iOS pose peut-être sa question. */
const DELAI_AVEC_QUESTION_MS = 45_000;
/**
 * iOS a-t-il déjà répondu DEPUIS L'OUVERTURE de l'appli ? En mémoire seulement : après « Autoriser
 * une fois », iOS repose sa question au lancement suivant, un accord gardé sur le téléphone mentirait.
 */
let questionReglee = false;

export type PositionUneFois = { ok: true; lat: number; lng: number } | { ok: false; refus: boolean };

/**
 * Une seule position, pour la météo de l'accueil (06/12/2026, vidéo de Cyprien sur iPhone).
 * Dans l'appli, `navigator.geolocation` passe par la fenêtre web : iOS y oublie l'accord à chaque
 * lancement et redemande « pacevo.fr souhaite utiliser votre position ». Le module natif, lui,
 * demande UNE fois pour l'appli, comme toute appli iPhone. Sans `backgroundMessage`, il ne suit
 * qu'au premier plan (aucune icône de suivi), et on l'arrête dès la première position.
 * Hors de l'appli (ou ancienne construction sans le module) : le navigateur, comme avant.
 */
export function positionUneFois(delaiMs = 8000, { demander = true, ageMaxMs = 600_000 }: { demander?: boolean; ageMaxMs?: number } = {}): Promise<PositionUneFois> {
  const BG = cap()?.Plugins?.BackgroundGeolocation;
  if (isNativeApp() && BG) {
    // La première fois, iOS pose sa question par-dessus la page : le délai ne doit pas courir
    // pendant que le coureur la lit (le navigateur, lui, ne compte qu'après la réponse).
    const delai = questionReglee || !demander ? delaiMs : Math.max(delaiMs, DELAI_AVEC_QUESTION_MS);
    return new Promise((resolve) => {
      let fini = false, id: string | null = null;
      const finir = (r: PositionUneFois) => {
        if (fini) return;
        fini = true;
        if (id) BG.removeWatcher({ id }).catch(() => undefined);
        resolve(r);
      };
      // Un délai épuisé règle la question aussi : une seconde demande n'attend pas encore 45 s.
      const minuterie = setTimeout(() => { if (demander) questionReglee = true; finir({ ok: false, refus: false }); }, delai);
      Promise.resolve(BG.addWatcher({ requestPermissions: demander, stale: true }, (loc, err) => {
        questionReglee = true;
        if (err) { clearTimeout(minuterie); finir({ ok: false, refus: err.code === "NOT_AUTHORIZED" }); return; }
        // `stale: true` laisse passer la dernière position connue, de n'importe quel âge : hier à Rouen
        // ne doit pas passer pour maintenant à Lille. Trop vieille, on attend la suivante.
        if (loc && loc.time != null && Date.now() - loc.time > Math.max(ageMaxMs, 5000)) return;
        if (loc) { clearTimeout(minuterie); finir({ ok: true, lat: loc.latitude, lng: loc.longitude }); }
      })).then((wid) => { id = wid; if (fini) BG.removeWatcher({ id: wid }).catch(() => undefined); })
        .catch(() => { clearTimeout(minuterie); finir({ ok: false, refus: false }); });
    });
  }
  if (typeof navigator === "undefined" || !navigator.geolocation) return Promise.resolve({ ok: false, refus: false });
  return new Promise((resolve) => {
    navigator.geolocation.getCurrentPosition(
      (pos) => resolve({ ok: true, lat: pos.coords.latitude, lng: pos.coords.longitude }),
      (e) => resolve({ ok: false, refus: e?.code === 1 }),
      { timeout: delaiMs, maximumAge: ageMaxMs },
    );
  });
}

/**
 * La position si elle est DÉJÀ autorisée, sans jamais faire surgir de question. Dans l'appli,
 * l'autorisation du navigateur (`permissions.query`) ne dit rien de celle du module natif : on
 * l'interroge sans `requestPermissions`.
 */
export async function positionSansDemander(delaiMs = 8000, ageMaxMs = 600_000): Promise<PositionUneFois> {
  if (!gpsNatifDisponible()) {
    if (typeof navigator === "undefined" || !navigator.geolocation || !navigator.permissions?.query) return { ok: false, refus: false };
    try {
      if ((await navigator.permissions.query({ name: "geolocation" as PermissionName })).state !== "granted") return { ok: false, refus: false };
    } catch { return { ok: false, refus: false }; }
  }
  return positionUneFois(delaiMs, { demander: false, ageMaxMs });
}

/**
 * LA POSITION, DEMANDÉE UNE SEULE FOIS DANS L'APPLI (22/12/2026, audit App Store).
 *
 * Même contrat que `navigator.geolocation`, pour les écrans qui l'appelaient directement (carte
 * d'Enregistrer, Tracer, Parcours, Courses « autour de moi »). Dans l'appli, la fenêtre web repose
 * à CHAQUE lancement « pacevo.fr souhaite utiliser votre position », en plus de la demande d'iOS :
 * tout passe donc par le module natif, au premier plan (sans `backgroundMessage`).
 * `undefined` : aucun moyen de se placer.
 */
export type Localisateur = Pick<Geolocation, "getCurrentPosition" | "watchPosition" | "clearWatch">;
export function localisateur(): Localisateur | undefined {
  const BG = cap()?.Plugins?.BackgroundGeolocation;
  if (!isNativeApp() || !BG) return typeof navigator !== "undefined" ? navigator.geolocation : undefined;
  const erreur = (code: 1 | 2 | 3) => ({ code, message: "", PERMISSION_DENIED: 1, POSITION_UNAVAILABLE: 2, TIMEOUT: 3 }) as GeolocationPositionError;
  const position = (l: { latitude: number; longitude: number; accuracy?: number; speed?: number; time?: number }) => ({
    coords: { latitude: l.latitude, longitude: l.longitude, accuracy: l.accuracy ?? NaN, speed: l.speed ?? null, altitude: null, altitudeAccuracy: null, heading: null },
    timestamp: l.time ?? Date.now(),
  }) as GeolocationPosition;
  return {
    getCurrentPosition(ok, ko, o) {
      const debut = Date.now(), delai = o?.timeout ?? 15000;
      void positionUneFois(delai, { ageMaxMs: o?.maximumAge ?? 0 }).then((p) => {
        if (p.ok) ok(position({ latitude: p.lat, longitude: p.lng }));
        else ko?.(erreur(p.refus ? 1 : Date.now() - debut >= delai ? 3 : 2));
      });
    },
    watchPosition(ok, ko) {
      const n = ++dernierSuivi;
      const s: { id: string | null; fini: boolean } = { id: null, fini: false };
      suivisNatifs.set(n, s);
      Promise.resolve(BG.addWatcher({ requestPermissions: true, stale: false, distanceFilter: 0 }, (loc, err) => {
        questionReglee = true;
        if (s.fini) return;
        if (err) ko?.(erreur(err.code === "NOT_AUTHORIZED" ? 1 : 2));
        else if (loc) ok(position(loc));
      })).then((id) => { s.id = id; if (s.fini) BG.removeWatcher({ id }).catch(() => undefined); })
        .catch(() => { if (!s.fini) ko?.(erreur(2)); });
      return n;
    },
    clearWatch(n) {
      const s = suivisNatifs.get(n);
      if (!s) return;
      s.fini = true;
      suivisNatifs.delete(n);
      if (s.id) BG.removeWatcher({ id: s.id }).catch(() => undefined);
    },
  };
}
// Hors de la fonction : un suivi ouvert par un appel est arrêté par un autre (`clearWatch`).
let dernierSuivi = 0;
const suivisNatifs = new Map<number, { id: string | null; fini: boolean }>();
