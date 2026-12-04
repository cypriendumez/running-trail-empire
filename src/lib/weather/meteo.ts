// ─────────────────────────────────────────────────────────────────────────────
//  MÉTÉO RÉELLE — MET Norway (institut météorologique norvégien), depuis le 28/11/2026
//
//  ⚠️ POURQUOI PAS OPEN-METEO. Son offre gratuite est réservée à un usage NON commercial ;
//  une application vendue par abonnement en est un (open-meteo.com/en/terms, relu le
//  28/11/2026). Cyprien a choisi la source gratuite ET permise : MET Norway, données sous
//  licence NLOD 2.0 / CC BY 4.0 (réutilisation commerciale permise, source citée :
//  « Données météo : MET Norway », mentions légales). Conditions : un User-Agent qui nous
//  identifie, des appels depuis NOTRE serveur (pas le navigateur), des coordonnées à 4
//  décimales au plus, et le respect de son cache (`Expires`).
//
//  Ce que MET Norway ne donne pas : l'ARCHIVE (températures passées) hors de Norvège, et la
//  qualité de l'air hors de Norvège. Les deux sont donc dites inconnues — jamais inventées.
//
//  Pourquoi ne pas se fier à la température de la montre : sur une Garmin, le
//  capteur est au CONTACT DU POIGNET. Il mesure donc un mélange d'air ambiant et
//  de chaleur corporelle. Constaté le 7 août 2026 sur des données réelles : une
//  sortie de 18h30 rapportée plus chaude qu'une randonnée de 11h33 le même jour,
//  et jusqu'à 3 °C d'écart avec la température relevée à la même heure et au même
//  endroit. Prescrire des allures là-dessus, c'est se tromper de plusieurs degrés.
//
//  ⚠️ Depuis le 07/11/2026, la valeur de la montre n'est PLUS DU TOUT enregistrée, même en
//  dernier recours (12 °C trop haut en hiver chez Cyprien) : voir lib/weather/temperatureSeances.
// ─────────────────────────────────────────────────────────────────────────────
import type { Lang } from "@/lib/i18n/translations";
import { FUSEAU_DEFAUT } from "@/lib/time/fuseau";
import { estErreurTransitoire } from "@/lib/cron/transitoire";
import { UA_PACEVOBOT } from "@/lib/races/robot";
import { METEO_T } from "@/lib/weather/meteoI18n";

/** Prévisions de MET Norway (Locationforecast 2.0, variante complète : humidité, ressenti). */
export const URL_MET = "https://api.met.no/weatherapi/locationforecast/2.0/complete";
/** Le User-Agent exigé par MET Norway (l'application et un moyen de la joindre, sinon 403) :
 *  celui de PacevoBot, l'identité unique de nos appels sortants (tests/legalite). */
export const UA_MET = UA_PACEVOBOT;

/**
 * Altitude du lieu d'entraînement, renvoyée par MET Norway avec les prévisions (relief de son
 * modèle, au point demandé). Elle change réellement la donne : au-delà de ~500 m, la performance
 * aérobie se dégrade d'environ 6 % par 1 000 m de plus. Sans elle, le coach juge des
 * allures d'altitude à l'aune du niveau de la mer et conclut à une perte de forme là
 * où l'athlète est simplement en montagne.
 */
export type DayWeather = {
  date: string;        // AAAA-MM-JJ
  tempMax: number;     // °C
  tempMin: number;
  /** Température ressentie max — c'est elle qui compte pour l'effort, pas l'air sec. */
  feelsMax: number | null;
  humidity: number | null;
  precipMm: number | null;
  /** Vent maximal du jour (km/h). Un vent de face coûte souvent plus qu'une forte chaleur. */
  windMaxKmh: number | null;
};

const num = (v: unknown) => (typeof v === "number" && isFinite(v) ? v : null);

/** Prévisions jour par jour pour les 7 prochains jours à une position donnée. */
export type WeekForecast = {
  days: DayWeather[]; elevationM: number | null;
  /** La lecture a ÉCHOUÉ (≠ « pas de prévision ») : statut, passager ou refus (403 = User-Agent
   *  refusé, à corriger). Les appelants serveur le journalisent (`lib/weather/meteoServeur`). */
  echec?: EchecMeteo;
};
export type EchecMeteo = { statut: number | null; passager: boolean; cause: string };
function echecDe(statut: number | null, e?: unknown): EchecMeteo {
  const cause = statut != null ? `MET Norway : statut ${statut}` : `MET Norway : ${e instanceof Error ? e.name + " " + e.message : "réponse illisible"}`.slice(0, 160);
  return { statut, passager: estErreurTransitoire(statut == null ? cause : null, statut), cause };
}

/** Perte de performance aérobie liée à l'altitude, en %. Nulle jusqu'à ~500 m, puis
 *  ~6 % par 1 000 m — ordre de grandeur consensuel pour un athlète non acclimaté. */
export function altitudeLossPct(elevationM: number | null): number {
  if (elevationM == null || elevationM <= 500) return 0;
  return Math.round(((elevationM - 500) / 1000) * 6 * 10) / 10;
}

type MetPas = {
  time?: string;
  data?: {
    instant?: { details?: { air_temperature?: number; apparent_air_temperature?: number; relative_humidity?: number; wind_speed?: number } };
    next_1_hours?: { details?: { precipitation_amount?: number } };
    next_6_hours?: { details?: { air_temperature_max?: number; air_temperature_min?: number; precipitation_amount?: number } };
  };
};
export type ReponseMet = { geometry?: { coordinates?: number[] }; properties?: { timeseries?: MetPas[] } };

/** Jours de prévision rendus (comme avant : la semaine du plan). */
export const JOURS_PREVISION = 7;

/**
 * Les prévisions JOUR PAR JOUR tirées de la série de MET Norway (heure par heure sur ~2,5 jours,
 * puis toutes les 6 h, en UTC). Pur : rejoué par les tests.
 *
 * - Le jour est celui du COUREUR, dans son fuseau (`fuseau`, Paris par défaut comme le jour du
 *   coach `todayStr`) : MET Norway ne rend que l'UTC, et le plan cherche le jour par sa date.
 * - Humidité : la moyenne des heures de JOUR (9 h-20 h, quand la série en a), pas de la nuit,
 *   plus humide, qui ferait passer trop de journées pour « lourdes ».
 * - Max et min : les températures instantanées ET les extrêmes des pas de 6 h.
 * - Pluie : chaque pas compte UNE fois, selon l'écart avec le pas suivant (1 h ou 6 h).
 * - Le jour en cours ne couvre que les heures À VENIR ; un dernier jour à moins de 4 pas
 *   (série coupée à minuit) est écarté plutôt que présenté comme une journée entière.
 */
export function joursDepuisMet(j: ReponseMet, fuseau: string = FUSEAU_DEFAUT): DayWeather[] {
  const pas = (j.properties?.timeseries ?? []).filter((x) => typeof x.time === "string" && !Number.isNaN(Date.parse(x.time!)));
  const heureLocale = (t: number) => {
    try {
      const parts = new Intl.DateTimeFormat("en-CA", { timeZone: fuseau, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hourCycle: "h23" }).formatToParts(new Date(t));
      const v = (k: string) => parts.find((x) => x.type === k)?.value ?? "";
      return { date: `${v("year")}-${v("month")}-${v("day")}`, heure: Number(v("hour")) };
    } catch { return { date: new Date(t).toISOString().slice(0, 10), heure: new Date(t).getUTCHours() }; }
  };
  type Acc = { max: number[]; min: number[]; ressenti: number[]; hum: number[]; humJour: number[]; vent: number[]; pluie: number | null; n: number };
  const parJour = new Map<string, Acc>();
  pas.forEach((x, i) => {
    const t = Date.parse(x.time!);
    const { date, heure } = heureLocale(t);
    const a = parJour.get(date) ?? { max: [], min: [], ressenti: [], hum: [], humJour: [], vent: [], pluie: null, n: 0 };
    const inst = x.data?.instant?.details ?? {};
    const t2 = num(inst.air_temperature);
    if (t2 != null) { a.max.push(t2); a.min.push(t2); }
    const ext = x.data?.next_6_hours?.details ?? {};
    const tmax = num(ext.air_temperature_max), tmin = num(ext.air_temperature_min);
    if (tmax != null) a.max.push(tmax);
    if (tmin != null) a.min.push(tmin);
    const r = num(inst.apparent_air_temperature); if (r != null) a.ressenti.push(r);
    const h = num(inst.relative_humidity); if (h != null) { a.hum.push(h); if (heure >= 9 && heure <= 20) a.humJour.push(h); }
    const v = num(inst.wind_speed); if (v != null) a.vent.push(v * 3.6);
    const suivant = pas[i + 1] ? Date.parse(pas[i + 1].time!) : null;
    const ecartH = suivant != null ? Math.round((suivant - t) / 3600_000) : null;
    const mm = ecartH === 1 ? num(x.data?.next_1_hours?.details?.precipitation_amount)
      : ecartH === 6 ? num(ext.precipitation_amount) : null;
    if (mm != null) a.pluie = (a.pluie ?? 0) + mm;
    a.n++;
    parJour.set(date, a);
  });
  const dates = [...parJour.keys()].sort();
  return dates
    .filter((d, k) => k === 0 || parJour.get(d)!.n >= 4)
    .filter((d) => parJour.get(d)!.max.length > 0)
    .slice(0, JOURS_PREVISION)
    .map((date) => {
      const a = parJour.get(date)!;
      const moy = (l: number[]) => (l.length ? Math.round(l.reduce((x, y) => x + y, 0) / l.length) : null);
      return {
        date,
        tempMax: Math.round(Math.max(...a.max) * 10) / 10,
        tempMin: Math.round(Math.min(...a.min) * 10) / 10,
        feelsMax: a.ressenti.length ? Math.round(Math.max(...a.ressenti) * 10) / 10 : null,
        humidity: moy(a.humJour.length ? a.humJour : a.hum),
        precipMm: a.pluie == null ? null : Math.round(a.pluie * 10) / 10,
        windMaxKmh: a.vent.length ? Math.round(Math.max(...a.vent) * 10) / 10 : null,
      };
    });
}

/**
 * ⚠️ RÉPONSE PÉRIMÉE DU CACHE (02/12/2026 : la puce affichait 5 °C à Rouen à midi, MET Norway
 * en donnait 10,3). `next: { revalidate }` est un « stale-while-revalidate » : passé les 30 min,
 * Next rend ENCORE l'ancienne réponse (celle du matin, voire de la veille si personne n'a
 * demandé ce lieu depuis) et ne la rafraîchit qu'en arrière-plan. Le premier pas de la série dit
 * son âge : plus vieux que deux heures, on redemande à MET Norway sans cache. Si ce second appel
 * échoue, la série gardée reste une vraie prévision ; on y lit l'heure qu'il est, pas son début.
 */
export const SERIE_PERIMEE_MS = 2 * 3600_000;

const debutSerie = (j: ReponseMet) => Date.parse(j.properties?.timeseries?.[0]?.time ?? "");

/** La série de MET Norway (cache de 30 min respecté, réponse périmée écartée), ou l'échec. */
async function lireMet(lat: number, lon: number, f: typeof fetch, maintenant: number): Promise<{ j: ReponseMet; echec?: undefined } | { j?: undefined; echec: EchecMeteo }> {
  // 3 décimales (~100 m) : la limite de MET Norway est 4, et une position plus fine ne sert à rien.
  const url = `${URL_MET}?lat=${lat.toFixed(3)}&lon=${lon.toFixed(3)}`;
  const appel = (cache: Pick<RequestInit, "cache"> | { next: { revalidate: number } }) =>
    f(url, { headers: { "User-Agent": UA_MET }, signal: AbortSignal.timeout(8000), ...cache } as RequestInit);
  try {
    // Cache de 30 min (MET Norway demande de respecter son `Expires`, souvent ~30 min).
    const r = await appel({ next: { revalidate: 1800 } });
    if (!r.ok) return { echec: echecDe(r.status) };
    const j = await r.json() as ReponseMet;
    if (!(debutSerie(j) < maintenant - SERIE_PERIMEE_MS)) return { j };
    try {
      const frais = await appel({ cache: "no-store" });
      if (frais.ok) return { j: await frais.json() as ReponseMet };
    } catch { /* la série gardée reste une prévision réelle */ }
    return { j };
  } catch (e) { return { echec: echecDe(null, e) }; }
}

/** Prévisions à 7 jours ET altitude du lieu, en UNE requête à MET Norway (depuis le serveur ;
 *  deux si le cache rend une série périmée). */
export async function forecastWithElevation(lat: number, lon: number, opts: { fetch?: typeof fetch; fuseau?: string; maintenant?: number } = {}): Promise<WeekForecast> {
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) return { days: [], elevationM: null };
  const { j, echec } = await lireMet(lat, lon, opts.fetch ?? fetch, opts.maintenant ?? Date.now());
  if (!j) return { days: [], elevationM: null, echec };
  return { days: joursDepuisMet(j, opts.fuseau), elevationM: num(j.geometry?.coordinates?.[2]) };
}

/** Prévisions seules — conservé pour les appelants qui n'ont pas besoin de l'altitude. */
export async function forecastWeek(lat: number, lon: number): Promise<DayWeather[]> {
  return (await forecastWithElevation(lat, lon)).days;
}

/** L'écart maximal entre « maintenant » et le pas de la série qu'on lit pour la puce. */
const ECART_PAS_MAX_MS = 90 * 60_000;

/**
 * La température de l'air MAINTENANT, ou `null`. Pour la puce météo. C'est le pas de la série
 * le plus PROCHE de l'heure qu'il est, pas le premier : une série gardée en cache commence
 * plus tôt (le premier pas d'une réponse de 7 h donnait la température de 7 h à midi).
 * Aucun pas à moins d'1 h 30 : `null`, jamais une température d'une autre heure.
 */
export async function temperatureActuelle(lat: number, lon: number, opts: { fetch?: typeof fetch; maintenant?: number } = {}): Promise<{ temp: number | null; echec?: EchecMeteo }> {
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) return { temp: null };
  const maintenant = opts.maintenant ?? Date.now();
  const { j, echec } = await lireMet(lat, lon, opts.fetch ?? fetch, maintenant);
  if (!j) return { temp: null, echec };
  let meilleur: { ecart: number; temp: number } | null = null;
  for (const x of j.properties?.timeseries ?? []) {
    const ecart = Math.abs(Date.parse(x.time ?? "") - maintenant);
    const temp = num(x.data?.instant?.details?.air_temperature);
    if (temp != null && ecart <= ECART_PAS_MAX_MS && (!meilleur || ecart < meilleur.ecart)) meilleur = { ecart, temp };
  }
  return { temp: meilleur?.temp ?? null };
}

/**
 * Consigne d'entraînement pour une température donnée.
 * Seuils issus de la littérature sur la performance en chaleur : la dégradation
 * devient nette au-delà de 20 °C et s'accélère au-delà de 25 °C.
 */
export function heatAdvice(tempC: number, humidity: number | null, lang: Lang = "fr"): { penaltySecPerKm: number; note: string } {
  // Une langue inconnue retombe sur le FRANÇAIS, jamais sur une note vide : une consigne
  // de canicule qui disparaît parce que la langue n'est pas reconnue est pire qu'une
  // consigne dans la mauvaise langue.
  const T = METEO_T[lang] ?? METEO_T.fr;
  const humid = humidity != null && humidity >= 70;
  const t = String(Math.round(tempC));
  if (tempC >= 30) return { penaltySecPerKm: humid ? 60 : 45, note: T.chaleurExtreme(t, humid) };
  if (tempC >= 25) return { penaltySecPerKm: humid ? 40 : 25, note: T.chaleurForte(t, humid) };
  if (tempC >= 20) return { penaltySecPerKm: 10, note: T.chaleurLegere(t) };
  if (tempC >= 5) return { penaltySecPerKm: 0, note: T.ideal(t) };
  if (tempC >= 0) return { penaltySecPerKm: 0, note: T.frais(t) };
  return { penaltySecPerKm: 0, note: T.froid(t) };
}

/**
 * Consigne d'entraînement pour le VENT.
 *
 * Facteur systématiquement sous-estimé : à 25 km/h de face, le surcoût énergétique
 * dépasse celui d'une journée à 27 °C. Sur un aller-retour, le retour vent dans le dos
 * ne rend JAMAIS ce que l'aller a coûté — la pénalité est donc nette, pas nulle.
 * On raisonne sur environ la moitié du parcours face au vent, d'où le coefficient.
 */
export function windAdvice(windKmh: number | null, lang: Lang = "fr"): { penaltySecPerKm: number; note: string } {
  const T = METEO_T[lang] ?? METEO_T.fr;
  if (windKmh == null || windKmh < 20) return { penaltySecPerKm: 0, note: "" };
  const v = String(Math.round(windKmh));
  if (windKmh >= 45) return { penaltySecPerKm: 25, note: T.ventFort(v) };
  if (windKmh >= 35) return { penaltySecPerKm: 18, note: T.ventModere(v) };
  return { penaltySecPerKm: 10, note: T.ventLeger(v) };
}

/**
 * ACCLIMATATION À LA CHALEUR.
 *
 * L'adaptation (expansion du volume plasmatique, sudation plus précoce et plus diluée)
 * s'installe en 10 à 14 jours d'exposition répétée et récupère l'essentiel — mais pas
 * la totalité — de la performance perdue. Appliquer la même pénalité au premier et au
 * quinzième jour de canicule fait donc courir trop lentement un athlète déjà adapté.
 *
 * On compte les JOURS D'ENTRAÎNEMENT réellement passés dans la chaleur, pas les jours
 * calendaires : rester au frais deux semaines pendant une canicule n'acclimate personne.
 */
export function heatAcclimation(hotTrainingDays: number): { factor: number; label: string } {
  if (hotTrainingDays >= 12) return { factor: 0.55, label: "bien acclimaté" };
  if (hotTrainingDays >= 8) return { factor: 0.7, label: "acclimatation avancée" };
  if (hotTrainingDays >= 4) return { factor: 0.85, label: "acclimatation en cours" };
  return { factor: 1, label: "non acclimaté" };
}
