// ─────────────────────────────────────────────────────────────────────────────
//  LA VRAIE TEMPÉRATURE DE L'AIR D'UNE SÉANCE — jamais celle de la montre.
//
//  ⚠️ LE CAPTEUR DE LA MONTRE MENT (Cyprien, 07/11/2026 : « ne prends surtout pas la
//  température Garmin ou Coros, elle est au moins 12 degrés au-dessus ; prends la vraie
//  météo de la personne à l'endroit où elle court »). Il est au contact du poignet : il
//  mesure un mélange d'air et de chaleur du corps. Relevé sur son compte, à Lille et Rouen :
//  15-16 °C de moyenne en décembre et janvier, 11 à 21 °C le matin de séances d'hiver.
//  intervals.icu n'ajoute aucune météo (`has_weather: false`). Cette valeur alimentait la
//  correction de chaleur de la VMA et de l'allure facile, l'acclimatation, l'analyse et le
//  bilan de séance : elle n'est plus enregistrée.
//
//  On demandait à Open-Meteo la température à 2 m, à l'heure du MILIEU de la séance. Depuis le
//  28/11/2026, c'est fini : son offre gratuite (prévisions passées et archive) est réservée à un
//  usage NON commercial, et MET Norway, retenu par Cyprien pour la météo, n'a pas d'archive hors
//  de Norvège. La température d'une NOUVELLE séance est donc inconnue : rien n'est écrit (les
//  séances déjà mesurées gardent leur valeur, `buildWorkoutRow` n'écrit que ce qu'on lui donne).
//  Une température absente vaut mieux qu'une température fausse.
// ─────────────────────────────────────────────────────────────────────────────

export type SeanceAMesurer = {
  /** Identifiant libre, rendu tel quel dans la réponse. */
  cle: string;
  lat: number;
  lon: number;
  /** Heure de départ LOCALE, « AAAA-MM-JJTHH:MM(:SS) » (champ `start_date_local` d'intervals.icu). */
  debutLocal: string;
  dureeSec?: number | null;
};

/** L'heure locale du milieu de la séance, « AAAA-MM-JJTHH:00 ». */
export function heureMilieu(debutLocal: string, dureeSec?: number | null): string | null {
  const m = String(debutLocal ?? "").match(/^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2})/);
  if (!m) return null;
  // Arithmétique « naïve » sur l'heure locale : on ajoute la demi-durée sans changer de fuseau.
  const t = Date.parse(`${m[1]}T${m[2]}:${m[3]}:00Z`);
  if (Number.isNaN(t)) return null;
  const demi = Number.isFinite(Number(dureeSec)) && Number(dureeSec) > 0 ? Math.min(Number(dureeSec), 12 * 3600) / 2 : 0;
  return new Date(t + demi * 1000).toISOString().slice(0, 13) + ":00";
}

/**
 * La température de l'air au milieu de chaque séance : AUCUNE source permise aujourd'hui (voir
 * l'en-tête). Rend une carte vide, sans appel réseau ; la signature reste, pour brancher un
 * jour une archive sous licence commerciale (ERA5, Météo-France) sans toucher aux appelants.
 */
export async function temperaturesAir(_seances: readonly SeanceAMesurer[], _maintenant = Date.now()): Promise<Map<string, number>> {
  return new Map<string, number>();
}

type Lecteur = { from: (t: string) => any }; // eslint-disable-line @typescript-eslint/no-explicit-any

/**
 * Là où l'athlète court : le centre de sa dernière trace GPS, sinon la dernière position
 * connue de son profil. `null` si on ne sait pas — et alors aucune température.
 */
export async function positionHabituelle(sb: Lecteur, userId: string): Promise<{ lat: number; lon: number } | null> {
  try {
    const { data, error } = await sb.from("activity_tracks").select("min_lat,max_lat,min_lon,max_lon")
      .eq("user_id", userId).eq("has_gps", true).order("fetched_at", { ascending: false }).limit(1).maybeSingle();
    const t = (error ? null : data) as { min_lat?: unknown; max_lat?: unknown; min_lon?: unknown; max_lon?: unknown } | null;
    const lat = (Number(t?.min_lat) + Number(t?.max_lat)) / 2, lon = (Number(t?.min_lon) + Number(t?.max_lon)) / 2;
    if (t && Number.isFinite(lat) && Number.isFinite(lon)) return { lat, lon };
    const { data: p, error: e2 } = await sb.from("profiles").select("last_lat,last_lon").eq("id", userId).maybeSingle();
    const plat = Number((p as { last_lat?: unknown } | null)?.last_lat), plon = Number((p as { last_lon?: unknown } | null)?.last_lon);
    return !e2 && p && Number.isFinite(plat) && Number.isFinite(plon) && (plat !== 0 || plon !== 0) ? { lat: plat, lon: plon } : null;
  } catch {
    return null;
  }
}

/** Une séance en intérieur (tapis, home-trainer, virtuel) n'a pas de température d'air qui compte. */
export const enInterieur = (type: unknown): boolean => /virtual|treadmill|indoor|trainer/i.test(String(type ?? ""));
