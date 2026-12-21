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
    BackgroundGeolocation?: {
      addWatcher: (
        opts: { backgroundMessage?: string; backgroundTitle?: string; requestPermissions?: boolean; stale?: boolean; distanceFilter?: number },
        cb: (loc: { latitude: number; longitude: number; accuracy?: number; speed?: number; time?: number } | null, err?: { code?: string; message?: string }) => void,
      ) => Promise<string>;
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

export type PositionUneFois = { ok: true; lat: number; lng: number } | { ok: false; refus: boolean };

/**
 * Une seule position, pour la météo de l'accueil (06/12/2026, vidéo de Cyprien sur iPhone).
 * Dans l'appli, `navigator.geolocation` passe par la fenêtre web : iOS y oublie l'accord à chaque
 * lancement et redemande « pacevo.fr souhaite utiliser votre position ». Le module natif, lui,
 * demande UNE fois pour l'appli, comme toute appli iPhone. Sans `backgroundMessage`, il ne suit
 * qu'au premier plan (aucune icône de suivi), et on l'arrête dès la première position.
 * Hors de l'appli (ou ancienne construction sans le module) : le navigateur, comme avant.
 */
export function positionUneFois(delaiMs = 8000): Promise<PositionUneFois> {
  const BG = cap()?.Plugins?.BackgroundGeolocation;
  if (isNativeApp() && BG) {
    return new Promise((resolve) => {
      let fini = false, id: string | null = null;
      const finir = (r: PositionUneFois) => {
        if (fini) return;
        fini = true;
        if (id) BG.removeWatcher({ id }).catch(() => undefined);
        resolve(r);
      };
      const minuterie = setTimeout(() => finir({ ok: false, refus: false }), delaiMs);
      BG.addWatcher({ requestPermissions: true, stale: true }, (loc, err) => {
        if (err) { clearTimeout(minuterie); finir({ ok: false, refus: err.code === "NOT_AUTHORIZED" }); return; }
        if (loc) { clearTimeout(minuterie); finir({ ok: true, lat: loc.latitude, lng: loc.longitude }); }
      }).then((wid) => { id = wid; if (fini) BG.removeWatcher({ id: wid }).catch(() => undefined); })
        .catch(() => { clearTimeout(minuterie); finir({ ok: false, refus: false }); });
    });
  }
  if (typeof navigator === "undefined" || !navigator.geolocation) return Promise.resolve({ ok: false, refus: false });
  return new Promise((resolve) => {
    navigator.geolocation.getCurrentPosition(
      (pos) => resolve({ ok: true, lat: pos.coords.latitude, lng: pos.coords.longitude }),
      (e) => resolve({ ok: false, refus: e?.code === 1 }),
      { timeout: delaiMs, maximumAge: 600000 },
    );
  });
}
