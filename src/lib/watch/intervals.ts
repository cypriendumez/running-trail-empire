// ─────────────────────────────────────────────────────────────────────────────
//  Pousser une séance structurée vers la montre d'un client (via intervals.icu).
//  On cible des ZONES de fréquence cardiaque : elles s'exportent nativement vers
//  Garmin (pas besoin d'allure seuil) → le client reçoit la séance sans rien faire.
// ─────────────────────────────────────────────────────────────────────────────
import { estCoupureReseau, fetchIntervals } from "@/lib/intervals/limite";
import { MARCHE_ENCADRANTE_MIN } from "@/lib/coach/marcheCourse";
import { enteteIntervals } from "@/lib/intervals/auth";
import { titreMontre } from "@/lib/watch/titreMontre";
import { LIMITE_NOM_MONTRE } from "@/lib/utils/activityName";
import { plageEnPctMax, type CiblesFc, type PlageFc } from "@/lib/coach/fcCible";

const BASE = "https://intervals.icu/api/v1";

/**
 * LES PLATEFORMES QUI REÇOIVENT UNE SÉANCE, et le champ intervals.icu qui le dit.
 *
 * ⚠️ RELEVÉ SUR L'API D'UN COMPTE RÉEL LE 21/08/2026 — pas sur le forum, pas de mémoire.
 * Les champs `*_upload_workouts` existent pour : garmin, coros, suunto, wahoo, zepp
 * (Amazfit), huawei et zwift. Polar n'en a AUCUN, Strava non plus (c'est un journal, pas
 * une montre), Apple non plus (aucun champ, nulle part : ses données passent par une
 * application passerelle).
 *
 * ⚠️ POUR POLAR, LA CAUSE EST CHEZ POLAR — revérifié le 23/08/2026 sur SA documentation,
 * pas sur celle d'intervals.icu. Son API la plus récente (AccessLink Dynamic API v4) est
 * intégralement en LECTURE SEULE : toutes les portées se terminent par `:read`, et le
 * `training_targets:read` permet de LIRE une séance planifiée, jamais d'en créer une.
 * Aucune passerelle tierce ne peut donc exister, contrairement à Apple où WorkoutKit est
 * une API ouverte. Inutile de re-tester tant que Polar n'a pas publié d'API d'écriture.
 *
 * Trois destinations MANQUAIENT — Amazfit, Huawei et Zwift. Elles ne provoquaient pas
 * d'erreur : le porteur d'une Amazfit voyait simplement « aucune montre détectée » et
 * n'a jamais reçu son plan au poignet, alors qu'intervals.icu savait le lui envoyer.
 *
 * ⚠️ LE PRÉFIXE N'EST PAS UNIFORME : Garmin est `icu_garmin_*`, les autres n'ont pas ce
 * préfixe. Recopier le mauvais donne `undefined`, donc « pas prête », SANS erreur.
 *
 * ⚠️ ET `*_last_upload` N'EXISTE PAS PARTOUT : seuls Garmin, Suunto et Coros l'exposent.
 * La table annonçait `wahoo_last_upload`, un champ qui n'existe pas — la lecture rendait
 * `undefined` en silence. `null` dit la même chose, mais honnêtement.
 *
 * Cette table est la SOURCE UNIQUE : `/api/watch/status` l'importe, et la construction
 * de séance s'en sert pour savoir si la montre supporte les métriques mixtes.
 */
export const DESTINATIONS_MONTRE = [
  { nom: "Garmin", actif: "icu_garmin_upload_workouts", dernier: "icu_garmin_last_upload" },
  { nom: "Coros", actif: "coros_upload_workouts", dernier: "coros_last_upload" },
  { nom: "Suunto", actif: "suunto_upload_workouts", dernier: "suunto_last_upload" },
  { nom: "Wahoo", actif: "wahoo_upload_workouts", dernier: null },
  { nom: "Amazfit", actif: "zepp_upload_workouts", dernier: null },
  { nom: "Huawei", actif: "huawei_upload_workouts", dernier: null },
  // ⚠️ `montre: false` — Zwift REÇOIT la séance mais ne se porte pas au poignet. Sans ce
  // drapeau, `/api/watch/status` allumerait une pastille verte « ta montre est prête » à
  // quelqu'un qui n'a pas de montre du tout. Il est dans la table pour que la page puisse
  // l'annoncer honnêtement, sur une ligne à part — pas pour être pris pour une montre.
  { nom: "Zwift", actif: "zwift_upload_workouts", dernier: null, montre: false },
] as const satisfies readonly { nom: string; actif: string; dernier: string | null; montre?: boolean }[];

/**
 * CE QU'ON LIT, QUAND RIEN NE PEUT RECEVOIR.
 *
 * ⚠️ Une seule réponse existait pour deux situations opposées : « pastille orange,
 * configure ta montre ». Elle est juste pour quelqu'un qui n'a rien branché. Elle est
 * FAUSSE, et vexante, pour un porteur d'Apple Watch qui a payé HealthFit, installé la
 * passerelle, et dont les séances arrivent parfaitement — on lui demandait de faire une
 * chose déjà faite, et impossible : Apple n'a AUCUN champ d'envoi chez intervals.icu
 * (vérifié sur l'API le 21/08/2026). Même chose pour Polar et Strava, qui lisent sans
 * jamais pouvoir recevoir.
 *
 * On regarde donc ce qui ARRIVE. `device_name` est le modèle tel que la montre le
 * déclare (« Garmin Forerunner 165 », « Apple Watch »), `source` le canal d'entrée
 * (« GARMIN_CONNECT »). On ne traduit pas les codes source avec une table maison — on
 * les rend lisibles, ce qui évite d'inventer un nom pour un canal qu'on ne connaît pas.
 */
export type Lecture = { appareil: string | null; source: string | null; date: string | null };

export function lectureDe(activites: readonly Record<string, unknown>[]): Lecture | null {
  for (const a of activites ?? []) {
    const brut = typeof a.device_name === "string" ? a.device_name.trim() : "";
    const appareil = brut || null;
    const src = typeof a.source === "string" ? a.source.trim() : "";
    const source = src
      ? src.replace(/_/g, " ").toLowerCase().replace(/\b\p{L}/gu, (c) => c.toUpperCase())
      : null;
    const d = typeof a.start_date_local === "string" ? a.start_date_local.slice(0, 10) : null;
    // La première activité qui dit d'où elle vient suffit : les suivantes n'ajoutent rien.
    if (appareil || source) return { appareil, source, date: d };
  }
  return null;
}

/**
 * L'ATHLÈTE COURT-IL EN APPLE WATCH ?
 *
 * On ne peut pas le savoir par les réglages : Apple n'a AUCUN champ chez intervals.icu,
 * dans aucun sens. La seule trace est le nom de l'appareil déclaré par les activités —
 * une Apple Watch s'annonce « Apple Watch », « Apple Watch Series 9 », etc.
 *
 * Pourquoi le distinguer des autres montres qui ne reçoivent pas : parce que pour elle,
 * il EXISTE une solution. Polar ne peut pas recevoir de séance, point final — son API ne
 * le permet pas. Une Apple Watch, si : « Intervals Companion » (application iOS tierce,
 * forum intervals.icu sujet 124208) convertit les séances planifiées et les envoie à la
 * montre depuis sa version 3. Dire à un porteur d'Apple Watch « cette montre ne peut pas
 * recevoir » serait donc exact hier et faux aujourd'hui : on lui indique le chemin.
 *
 * ⚠️ Ce n'est PAS équivalent à Garmin, et l'app ne doit pas le laisser croire : le chemin
 * passe par une troisième application, que l'athlète doit installer lui-même, et que ni
 * Pacevo ni intervals.icu ne contrôlent.
 */
export function estAppleWatch(l: Lecture | null | undefined): boolean {
  return /apple/i.test(l?.appareil ?? "");
}

/**
 * LES DONNÉES ARRIVENT-ELLES PAR « INTERVALS COMPANION » ? (12/10/2026)
 *
 * ⚠️ `estAppleWatch` ne suffisait pas : une séance envoyée par l'app iPhone Intervals
 * Companion arrive avec l'appareil « Intervals Companion » (relevé sur le forum
 * intervals.icu, sujet 124208, message du 03/08/2026), sans le mot « Apple ». Le porteur
 * d'Apple Watch qui avait TOUT branché lisait alors « cette montre ne peut pas recevoir de
 * séance planifiée » — faux : l'app envoie le plan à la montre.
 */
export function viaCompanion(l: Lecture | null | undefined): boolean {
  return /companion/i.test(l?.appareil ?? "") || /companion/i.test(l?.source ?? "");
}

/** Le message à montrer quand on LIT sans pouvoir envoyer (clé du dictionnaire Ghost Runner). */
export function messageLecture(l: Lecture | null | undefined): "acc.companion" | "acc.apple" | "acc.readonly" {
  // Companion d'abord : l'app est déjà là, il reste un réglage à activer — pas une app à installer.
  if (viaCompanion(l)) return "acc.companion";
  return estAppleWatch(l) ? "acc.apple" : "acc.readonly";
}

/**
 * La première MONTRE prête à recevoir, ou `null`. Pure — testable sans réseau.
 *
 * ⚠️ Les destinations marquées `montre: false` sont sautées : elles reçoivent la séance
 * sans se porter au poignet. Les inclure ferait répondre « ta montre est prête » à
 * quelqu'un qui n'en a pas.
 */
export function montreDe(athlete: Record<string, unknown>): { nom: string; dernier: string | null } | null {
  for (const d of DESTINATIONS_MONTRE) {
    if ((d as { montre?: boolean }).montre === false) continue;
    if (athlete[d.actif]) return { nom: d.nom, dernier: d.dernier ? ((athlete[d.dernier] as string | null) ?? null) : null };
  }
  return null;
}

/**
 * ⚠️ SEULE GARMIN INTERPRÈTE CORRECTEMENT UNE SÉANCE À MÉTRIQUES MIXTES.
 *
 * Nos séances de course s'écrivent « échauffement en zone FC → corps à l'allure → retour
 * au calme en zone FC ». C'est un mélange de deux métriques directrices, et intervals.icu
 * n'en exporte QU'UNE : les blocs portant l'autre partent SANS AUCUNE cible. Documenté sur
 * leur forum en avril-mai 2026 (« Coros Integration: Mixed Pace & HR Intervals »), toujours
 * sans correctif à la clôture du fil le 15/05/2026 — un bloc d'allure y arrive « not set ».
 *
 * Sur une COROS, c'est donc le CORPS de séance qui perd sa cible : le seul bloc qui compte.
 * On émet alors tout en ALLURE, y compris l'échauffement, pour qu'il n'y ait plus rien à
 * choisir. Sur Garmin on ne touche à rien : le pilotage FC de l'échauffement y fonctionne
 * et il est meilleur (on monte en température par le cœur, pas en visant un chrono).
 */
export function metriquesMixtesSupportees(montre: string | null): boolean {
  return montre === "Garmin";
}

/**
 * La FC max de COURSE réglée dans intervals.icu — celle qu'il applique aux cibles « % HR ».
 * `null` si illisible : les étapes repartent alors en zones, jamais sur une FC max supposée.
 */
export async function fcMaxMontre(opts: { athleteId: string; apiKey: string }): Promise<number | null> {
  return (await lireFcMaxMontre(opts)).max;
}

/** La même, en disant si elle a pu être LUE : « pas réglée » et « intervals.icu n'a pas répondu » ne s'expliquent pas pareil au coureur. */
export async function lireFcMaxMontre(opts: { athleteId: string; apiKey: string }): Promise<{ max: number | null; lue: boolean }> {
  try {
    const res = await fetchIntervals(`${BASE}/athlete/${opts.athleteId}`, { headers: authHeader(opts.apiKey), cache: "no-store" });
    if (!res.ok) return { max: null, lue: false };
    const a = (await res.json()) as { sportSettings?: { types?: string[]; max_hr?: number | null }[] };
    const course = (a.sportSettings ?? []).find((x) => (x.types ?? []).includes("Run"));
    const m = Number(course?.max_hr);
    return { max: Number.isFinite(m) && m > 100 && m < 240 ? m : null, lue: true };
  } catch {
    return { max: null, lue: false };
  }
}

/** État de la montre du client, lu sur l'API. `null` si indéterminable. */
export async function litMontre(opts: { athleteId: string; apiKey: string }): Promise<string | null> {
  try {
    const res = await fetchIntervals(`${BASE}/athlete/${opts.athleteId}`, { headers: authHeader(opts.apiKey), cache: "no-store" });
    if (!res.ok) return null;
    return montreDe(await res.json())?.nom ?? null;
  } catch { return null; }
}

function authHeader(apiKey: string) {
  return {
    Authorization: enteteIntervals(apiKey),
    "Content-Type": "application/json",
  };
}

// Durée par défaut (minutes) selon le type de séance, si non précisée.
export function durationForType(type: string): number {
  const s = (type || "").toLowerCase();
  if (/long/.test(s)) return 90;
  if (/récup|recup/.test(s)) return 30;
  if (/spéci|specif|allure|objectif/.test(s)) return 55;
  if (/seuil|tempo/.test(s)) return 55;
  if (/vma|fractionn|interval|piste|côte|cote|fartlek/.test(s)) return 50;
  return 50; // endurance par défaut
}

// %VMA cible par zone (cohérent avec coachContext : Z1 60 %, Z2 70 %, seuil 86 %, VMA 100 %).
const ZONE_VMA_PCT: Record<number, number> = { 1: 0.60, 2: 0.70, 3: 0.80, 4: 0.86, 5: 1.00 };
const fmtPace = (secPerKm: number) => `${Math.floor(Math.round(secPerKm) / 60)}:${String((Math.round(secPerKm) % 60)).padStart(2, "0")}`;

// Plage d'allure « mm:ss-mm:ss » pour une zone, calculée depuis la VMA (bande ± selon l'intensité).
function zonePaceRange(vmaKmh: number, zone: number): string | null {
  const pct = ZONE_VMA_PCT[zone];
  if (!pct || !(vmaKmh > 0)) return null;
  const centerSec = 3600 / (vmaKmh * pct);             // s/km
  const band = fourchetteAllure(zone);                  // footing facile = plus de tolérance
  return `${fmtPace(Math.max(120, centerSec - band))}-${fmtPace(centerSec + band)}`;
}

// Une étape : ALLURE cible avec libellé d'intensité. Priorité à l'allure EXPLICITE prescrite par le
// coach (paceSec → colle exactement à ce qu'affiche le calendrier client), sinon l'allure de la zone
// calculée depuis la VMA, sinon repli cible FC. Garmin n'alerte que sur UNE cible/étape → l'allure.
/**
 * Durée d'une étape : des MINUTES (« 40m »), ou une DISTANCE déjà écrite (« 16km »).
 * ⚠️ Chez intervals.icu, « m » veut dire MINUTES : une distance s'écrit en « km ».
 */
const dureeEtape = (dur: number | string) => (typeof dur === "string" ? dur : `${Math.max(1, Math.round(dur))}m`);
/** Distance d'une étape au format intervals.icu (« 4km », « 12.5km »). */
const kmEtape = (km: number) => `${Math.round(km * 10) / 10}km`;

function zoneStep(durMin: number | string, zone: number, vmaKmh: number | null, label: string, paceSec?: number | null, hrOnly?: boolean): string {
  const d = dureeEtape(durMin);
  // Échauffement / retour au calme : pilotés à la FRÉQUENCE CARDIAQUE (jamais à l'allure)
  // → on monte/descend en température par la FC, pas en visant un chrono.
  if (hrOnly) return `- ${d} Z${zone} HR ${label}`;
  let range: string | null = null;
  if (paceSec && paceSec > 0) range = `${fmtPace(Math.max(120, paceSec - fourchetteAllure(zone)))}-${fmtPace(paceSec + fourchetteAllure(zone))}`;
  else if (vmaKmh) range = zonePaceRange(vmaKmh, zone);
  return range ? `- ${d} ${range} pace ${label}` : `- ${d} Z${zone} HR ${label}`;
}

/**
 * LA FOURCHETTE D'ALLURE QUE LA MONTRE AFFICHE autour d'une cible (± s/km). L'analyse d'une
 * séance juge « dans la cible » avec la MÊME fourchette que l'athlète voyait au poignet.
 *
 * ⚠️ DEUX LARGEURS (07/11/2026 : mieux vaut 10 s d'écart, 3'45 à 3'55 par exemple, que 3'40 à 4'00).
 * Une seule fourchette de ±8 s donnait 16 s d'écart à TOUTES les séances : sur une répétition au
 * seuil ou à l'allure spécifique, c'est trop lâche pour se caler. Les séances de QUALITÉ (zone 3
 * et plus : tempo, seuil, spécifique, VMA, répétitions) passent à ±5 s, soit 10 s d'écart.
 * L'ENDURANCE (footing, sortie longue, allure douce) garde ±8 s : l'allure instantanée du GPS
 * varie de 10 à 15 s/km (virages, arbres, immeubles), et une fourchette de 10 s ferait sonner
 * la montre sans arrêt sur une séance dont le seul but est de rester facile.
 */
export const FOURCHETTE_QUALITE_SEC = 5;
export const FOURCHETTE_ENDURANCE_SEC = 8;
/** La fourchette d'une zone : qualité (≥ 3) ou endurance. */
export const fourchetteAllure = (zone: number): number => (zone >= 3 ? FOURCHETTE_QUALITE_SEC : FOURCHETTE_ENDURANCE_SEC);

/** Allure la plus lente qu'on lit comme une allure (20'00/km) : la marche rapide d'un débutant. */
export const ALLURE_MAX_SEC = 1200;

// Extrait l'allure prescrite d'un texte de séance : « 4'20/km », « 4:20/km », « à 4'20 ».
//
// ⚠️ MINUTES SUR UN OU DEUX CHIFFRES, ET PLUS DE « h » (17/12/2026). Un seul chiffre de
// minutes lisait « 13'11/km » (coureur lent, marche-course) comme 3'11/km : la montre lui
// demandait d'aller quatre fois plus vite. Et « h » comme séparateur prenait l'objectif
// « marathon à 3h30 » pour une allure de 3'30/km. Le garde-fou haut passe de 10'00 à
// 20'00/km pour que ces coureurs gardent leur allure au lieu de la perdre.
export function parsePaceSec(text: string): number | null {
  const t = (text || "").toLowerCase();
  const m = t.match(/(?<!\d)(\d{1,2})\s*['’:]\s*(\d{2})\s*\/?\s*km/) || t.match(/[àa]\s*(\d{1,2})\s*['’:]\s*(\d{2})(?!\d)/);
  if (!m) return null;
  const sec = (+m[1]) * 60 + (+m[2]);
  return sec >= 150 && sec <= ALLURE_MAX_SEC && +m[2] < 60 ? sec : null; // garde-fou : 2'30–20'00/km
}

// ── FRACTIONNÉ RÉEL POUR LA MONTRE ──────────────────────────────────────────
// Sans ça, « 12×400 m récup 45 s » partait sur la montre comme un unique bloc de
// 10 min à l'allure VMA : l'athlète n'avait ni le décompte des répétitions, ni les
// bips de récupération — c'est-à-dire l'essentiel de ce qui rend une séance de
// fractionné suivable en courant.
//
// On lit nos PROPRES libellés (générés par le menu de qualité), dont le format est
// stable : « N×DISTANCE à ALLURE, récup DURÉE » ou « N×DURÉE à ALLURE, récup DURÉE ».
export type RepBlock = {
  reps: number; workSec: number; recSec: number; paceSec: number | null;
  /** Alternance interne à chaque répétition (over-under). Sans elle, la montre envoyait
   *  un bloc UNIFORME à l'allure sous-seuil : l'athlète ne touchait jamais le seuil, et
   *  le format perdait exactement ce qui en fait l'intérêt. */
  alt?: { aSec: number; aPaceSec: number; bSec: number; bPaceSec: number };
  /** Efforts de durées DIFFÉRENTES (pyramide « 200-400-…-200 m ») : remplace `reps × workSec`.
   *  Chaque récup vaut alors `recSec`, ou la durée de l'effort qui précède si `recEgalEffort`. */
  serie?: number[];
  recEgalEffort?: boolean;
  /** Blocs de répétitions « 2×(6×300 m) » : `n` blocs de `reps` efforts, `recSec` entre deux blocs. */
  blocs?: { n: number; recSec: number };
  /** « À la sensation » : aucune cible d'allure, l'effort se pilote au cœur. */
  sensation?: boolean;
};

const secDe = (n: number, u: string) => (/min|mn/.test(u) ? n * 60 : n);

/**
 * Alternance « en alternant N min à ~A/km … / M min à ~B/km ».
 * Format produit par le menu de qualité, donc stable et sûr à analyser.
 */
export function parseAlternation(text: string): RepBlock["alt"] | null {
  const t = (text || "").replace(/\u00a0/g, " ").toLowerCase();
  const m = t.match(/alternant\s+(\d{1,2})\s*(min|s)\b[^/]*?(\d)\s*['’:](\d{2})\s*\/\s*km[^/]*\/\s*(\d{1,2})\s*(min|s)\b[^,.]*?(\d)\s*['’:](\d{2})\s*\/\s*km/);
  if (!m) return null;
  const dur = (n: string, u: string) => (u === "min" ? Number(n) * 60 : Number(n));
  const pace = (a: string, b: string) => Number(a) * 60 + Number(b);
  const alt = { aSec: dur(m[1], m[2]), aPaceSec: pace(m[3], m[4]), bSec: dur(m[5], m[6]), bPaceSec: pace(m[7], m[8]) };
  const ok = [alt.aSec, alt.bSec].every((x) => x >= 15 && x <= 900)
    && [alt.aPaceSec, alt.bPaceSec].every((x) => x >= 120 && x <= 600);
  return ok ? alt : null;
}

export function parseReps(text: string, fallbackPaceSec: number | null): RepBlock | null {
  const t = (text || "").replace(/ /g, " ").toLowerCase();
  // « À LA SENSATION » (fartlek « sans montre ») : aucune allure, ni lue ni déduite de la VMA.
  // L'allure VMA y partait quand même, sur une séance dont le texte dit de ne pas regarder la montre.
  const sensation = /[àa] la sensation/.test(t);
  const paceSec = sensation ? null : (parsePaceSec(text) ?? fallbackPaceSec);
  // Durée d'un effort. Une distance n'est convertie que si l'on connaît l'allure :
  // envoyer une distance en pas de temps sans allure donnerait n'importe quoi.
  const effortSec = (val: number, unit: string): number | null => {
    let s: number;
    if (unit === "min" || unit === "mn") s = val * 60;
    else if (unit === "s" || unit === '"') s = val;
    else if (unit === "km") { if (!paceSec) return null; s = val * paceSec; }
    else { if (!paceSec) return null; s = (val / 1000) * paceSec; }  // mètres
    s = Math.round(s);
    return s >= 15 && s <= 30 * 60 ? s : null;
  };
  // Récupération : « récup 45 s », « récup 1 min 30 », « récup 2 min ». Une récup
  // décrite sans durée (« récup descente trottinée ») retombe sur une valeur sûre.
  const recupLue = (): number | null => {
    const r = t.match(/r[ée]cup[^.]{0,24}?(\d{1,3})\s*(min|mn|s\b)(?:\s*(\d{1,2}))?/);
    if (!r) return null;
    const n = Number(r[1]);
    const sec = /min|mn/.test(r[2]) ? n * 60 + (r[3] ? Number(r[3]) : 0) : n;
    return Math.min(600, Math.max(15, sec));
  };
  const recDefaut = (workSec: number) => Math.min(180, Math.max(45, Math.round(workSec * 0.6)));

  // ── PYRAMIDE « 200-400-600-800-600-400-200 m » ─────────────────────────────
  // Lue comme rien du tout jusqu'au 17/12/2026 : la montre recevait 10 min CONTINUES à
  // 105 % de la VMA, une séance impossible à tenir.
  const pyr = t.match(/(?<![\d/-])(\d{2,4}(?:\s*-\s*\d{2,4}){2,})\s*m\b/);
  if (pyr) {
    const serie = pyr[1].split("-").map((x) => effortSec(Number(x.trim()), "m"));
    if (serie.some((x) => x === null)) return null;
    const s = serie as number[];
    const recEgalEffort = /r[ée]cup\s*=\s*(?:le\s+)?temps/.test(t);
    const recSec = recupLue() ?? recDefaut(Math.max(...s));
    return { reps: s.length, workSec: Math.max(...s), recSec, paceSec, serie: s, ...(recEgalEffort ? { recEgalEffort } : {}), ...(sensation ? { sensation } : {}) };
  }

  // ── BLOCS « 2×(6×300 m) …, récup 45 s, 3 min entre blocs » ─────────────────
  // Seuls les 6 efforts du premier bloc partaient, sans la récup entre les blocs.
  const bl = t.match(/(\d{1,2})\s*[×x]\s*\(\s*(\d{1,2})\s*[×x]\s*(\d{1,4}(?:[.,]\d+)?)\s*(m|km|min|mn|s)\b\s*\)/);
  if (bl) {
    const n = Number(bl[1]), reps = Number(bl[2]);
    const workSec = effortSec(Number(bl[3].replace(",", ".")), bl[4]);
    if (!(n >= 2 && n <= 6 && reps >= 2 && reps <= 30) || workSec === null) return null;
    const eb = t.match(/(\d{1,2})\s*(min|mn)\s*(?:de récup\w*\s*)?entre\s+(?:les\s+|deux\s+)?blocs/);
    const recBloc = eb ? Math.min(600, Math.max(60, Number(eb[1]) * 60)) : 180;
    return { reps, workSec, recSec: recupLue() ?? recDefaut(workSec), paceSec, blocs: { n, recSec: recBloc }, ...(sensation ? { sensation } : {}) };
  }

  // ── PAIRES « 12×(30 s vif / 30 s trottiné) » ───────────────────────────────
  // Le 30/30 partait lui aussi en bloc continu : ni décompte, ni bip de récupération.
  const pr = t.match(/(\d{1,2})\s*[×x]\s*\(\s*(\d{1,3})\s*(min|mn|s)\b[^/)]*\/\s*(\d{1,3})\s*(min|mn|s)\b[^)]*\)/);
  if (pr) {
    const reps = Number(pr[1]);
    const workSec = secDe(Number(pr[2]), pr[3]);
    const recSec = secDe(Number(pr[4]), pr[5]);
    if (!(reps >= 2 && reps <= 40) || workSec < 10 || workSec > 30 * 60 || recSec < 10 || recSec > 600) return null;
    return { reps, workSec, recSec, paceSec, ...(sensation ? { sensation } : {}) };
  }

  // N × valeur unité   (× ou x, avec ou sans espaces)
  const m = t.match(/(\d{1,2})\s*[×x]\s*(\d{1,4}(?:[.,]\d+)?)\s*(m\b|km\b|min\b|mn\b|s\b|")/);
  if (!m) return null;
  const reps = Number(m[1]);
  const val = Number(String(m[2]).replace(",", "."));
  const unit = m[3].trim();
  if (!(reps >= 2 && reps <= 30) || !(val > 0)) return null;
  const workSec = effortSec(val, unit);
  if (workSec === null) return null;

  // Sans le mot « récup », la récup se lit après la barre : « 8×1 min vif / 1 min facile »
  // (fartlek). Elle partait à 45 s, valeur par défaut, au lieu de la minute écrite.
  const apresBarre = t.slice((m.index ?? 0) + m[0].length).match(/^[^/,.→]{0,30}\/\s*(\d{1,3})\s*(min|mn|s)\b/);
  const recSec = recupLue()
    ?? (apresBarre ? Math.min(600, Math.max(15, secDe(Number(apresBarre[1]), apresBarre[2]))) : null)
    ?? recDefaut(workSec);
  return { reps, workSec, recSec, paceSec, alt: parseAlternation(text) ?? undefined, ...(sensation ? { sensation } : {}) };
}

/**
 * Les EFFORTS d'un bloc de répétitions, dans l'ordre, avec la récup qui suit chacun
 * (`null` après le dernier : le retour au calme enchaîne). Source unique de `repSteps` et
 * des tests, qui comptent ce que la montre reçoit.
 */
export function effortsDe(b: RepBlock): { sec: number; label: string; recApres: number | null; recLabel: string }[] {
  const out: { sec: number; label: string; recApres: number | null; recLabel: string }[] = [];
  if (b.serie?.length) {
    b.serie.forEach((sec, i) => out.push({
      sec, label: `Effort ${i + 1}/${b.serie!.length}`,
      recApres: i < b.serie!.length - 1 ? (b.recEgalEffort ? sec : b.recSec) : null, recLabel: "Récup",
    }));
    return out;
  }
  const nb = b.blocs?.n ?? 1;
  for (let k = 1; k <= nb; k++) {
    for (let i = 1; i <= b.reps; i++) {
      const finBloc = i === b.reps;
      out.push({
        sec: b.workSec,
        label: nb > 1 ? `Effort ${i}/${b.reps} bloc ${k}/${nb}` : `Effort ${i}/${b.reps}`,
        recApres: !finBloc ? b.recSec : k < nb ? b.blocs!.recSec : null,
        recLabel: !finBloc ? "Récup" : "Récup entre blocs",
      });
    }
  }
  return out;
}

/**
 * Étapes répétées, ÉCRITES UNE PAR UNE.
 *
 * intervals.icu n'interprète AUCUNE syntaxe de répétition : testé le 7 août 2026
 * contre leur parseur avec `12x` seul, indenté, précédé d'un tiret, et en blocs
 * nommés — les quatre formes donnent 4 étapes au lieu de 26, la ligne de répétition
 * étant purement ignorée. Résultat : l'athlète recevait UNE seule répétition de 70 s.
 * Les répétitions explicites produisent bien 26 étapes et 48 min, vérifié.
 *
 * Elles sont numérotées (« Effort 3/12 ») : sur la montre, savoir où l'on en est
 * pendant un fractionné vaut largement les quelques lignes supplémentaires.
 */
function repSteps(b: RepBlock, vmaKmh: number | null, zone: number, hill?: boolean, recupPace?: string | null): string {
  const fmt = (sec: number) => (sec % 60 === 0 ? `${sec / 60}m` : `${sec}s`);
  // En côte, une allure au km n'a aucun sens : on pilote à la fréquence cardiaque.
  const range = hill ? `Z${zone} HR` : b.paceSec
    ? `${fmtPace(Math.max(120, b.paceSec - fourchetteAllure(zone)))}-${fmtPace(b.paceSec + fourchetteAllure(zone))} pace`
    : (vmaKmh ? `${zonePaceRange(vmaKmh, zone)} pace` : `Z${zone} HR`);
  const out: string[] = [];
  const rangeAt = (sec: number) => `${fmtPace(Math.max(120, sec - FOURCHETTE_QUALITE_SEC))}-${fmtPace(sec + FOURCHETTE_QUALITE_SEC)} pace`;
  const simple = !b.serie?.length && !b.blocs;
  for (const [idx, e] of effortsDe(b).entries()) {
    if (simple && b.alt && !hill) {
      // Over-under : on déroule l'alternance À L'INTÉRIEUR de la répétition. Un bloc
      // uniforme à l'allure la plus lente aurait supprimé tout l'intérêt du format.
      const i = idx + 1;
      const cycles = Math.max(1, Math.round(b.workSec / (b.alt.aSec + b.alt.bSec)));
      for (let c = 1; c <= cycles; c++) {
        out.push(`- ${fmt(b.alt.aSec)} ${rangeAt(b.alt.aPaceSec)} Sous-seuil ${i}/${b.reps}`);
        out.push(`- ${fmt(b.alt.bSec)} ${rangeAt(b.alt.bPaceSec)} Au seuil ${i}/${b.reps}`);
      }
    } else {
      out.push(`- ${fmt(e.sec)} ${range} ${e.label}`);
    }
    // Pas de récupération après la dernière : le retour au calme enchaîne.
    // La RÉCUP suit la même métrique que le reste de la séance. En FC au milieu de blocs
    // d'allure, elle recréait le mélange que `toutEnAllure` cherche à supprimer — et ce
    // sont justement les séances de qualité, où perdre la cible d'allure coûte le plus.
    if (e.recApres !== null) out.push(`- ${fmt(e.recApres)} ${recupPace ?? "Z1 HR"} ${e.recLabel}`);
  }
  return out.join("\n");
}

// Étapes intervals.icu selon le type de séance. Allure prescrite (mainPaceSec) > allure de zone (VMA)
// > repli cible FC. mainPaceSec s'applique à l'étape PRINCIPALE. null = pas de séance montre.
/**
 * Bornes de l'échauffement et du retour au calme, réglage du profil.
 * Exporté pour que le PLAN écrive dans son texte exactement les durées que la MONTRE
 * appliquera : sans cela le site annonçait « échauffement 10 min » et la montre en
 * envoyait 15 — deux séances différentes pour le même jour.
 */
export function warmCoolMin(warmMin?: number | null, coolMin?: number | null): { warm: number; cool: number } {
  return {
    warm: Math.min(30, Math.max(5, Math.round(warmMin ?? 15))),
    cool: Math.min(30, Math.max(5, Math.round(coolMin ?? 10))),
  };
}

/**
 * Les étapes d'une séance du programme marche-course, lues dans son texte français
 * (`PLAN_T.fr.mcAlternance` / `mcContinu`) : marche d'encadrement, puis chaque course et
 * chaque marche, numérotées. La course se pilote à la fréquence cardiaque (Z2), la marche
 * en Z1 : un débutant n'a pas d'allure à tenir. `null` si le texte n'a pas cette forme.
 */
export function etapesMarcheCourse(detail: string): string | null {
  const t = (detail || "").replace(/\u00a0/g, " ").toLowerCase();
  const marche = (min: number, label: string) => `- ${min}m Z1 HR ${label}`;
  const encadrement = MARCHE_ENCADRANTE_MIN;
  const alt = t.match(/(\d{1,2})\s*[×x]\s*\(\s*(\d{1,2})\s*min de course[^/)]*\/\s*(\d{1,2})\s*min de marche\s*\)/);
  if (alt) {
    const [n, c, m] = [Number(alt[1]), Number(alt[2]), Number(alt[3])];
    if (!(n >= 1 && n <= 20 && c >= 1 && c <= 30 && m >= 1 && m <= 10)) return null;
    const out = [marche(encadrement, "Marche active")];
    for (let i = 1; i <= n; i++) {
      out.push(`- ${c}m Z2 HR Course ${i}/${n}`);
      if (i < n) out.push(marche(m, `Marche ${i}/${n - 1}`));
    }
    out.push(marche(encadrement, "Marche pour finir"));
    return out.join("\n");
  }
  const continu = t.match(/(\d{1,3})\s*min de course continue/);
  if (continu) {
    const min = Number(continu[1]);
    if (!(min >= 5 && min <= 60)) return null;
    return [marche(encadrement, "Marche active"), `- ${min}m Z2 HR Course continue`, marche(encadrement, "Marche pour finir")].join("\n");
  }
  return null;
}

/**
 * Une étape pilotée en battements, écrite comme intervals.icu la comprend :
 * « - Endurance facile 40m 67.5-72.2% HR ». Le libellé AVANT la durée devient le texte que la
 * montre affiche (après la cible, intervals.icu l'ignore) ; les battements en % de la FC max
 * que la montre applique (`plageEnPctMax`) — « 143-153bpm » arrivait sans aucune cible.
 */
const etapeBpm = (durMin: number | string, pl: PlageFc, label: string, max: number) =>
  `- ${label} ${dureeEtape(durMin)} ${plageEnPctMax(pl, max)}`;

/**
 * SEUIL PROGRESSIF « 24 min en partant à ~4'30/km et en accélérant tous les 6 min pour finir
 * à ~4'10/km » : un palier par tranche, de l'allure de départ à celle d'arrivée. Envoyé jusqu'ici
 * en un bloc uniforme à l'allure de DÉPART : la progression, qui est toute la séance, manquait.
 */
export function paliersProgressifs(corps: string): string | null {
  const m = (corps || "").toLowerCase().match(/(\d{1,3})\s*min en partant à\s*~?\s*(\d{1,2})\s*['’:]\s*(\d{2})\s*\/\s*km.*?tous les\s*(\d{1,2})\s*min.*?finir à\s*~?\s*(\d{1,2})\s*['’:]\s*(\d{2})\s*\/\s*km/);
  if (!m) return null;
  const total = Number(m[1]), pas = Number(m[4]);
  const depart = Number(m[2]) * 60 + Number(m[3]), arrivee = Number(m[5]) * 60 + Number(m[6]);
  const n = Math.round(total / pas);
  if (!(n >= 2 && n <= 10) || n * pas !== total || !(depart >= 150 && arrivee >= 150 && depart <= ALLURE_MAX_SEC)) return null;
  const out: string[] = [];
  for (let i = 0; i < n; i++) {
    const allure = Math.round(depart + ((arrivee - depart) * i) / (n - 1));
    out.push(`- ${pas}m ${fmtPace(Math.max(120, allure - FOURCHETTE_QUALITE_SEC))}-${fmtPace(allure + FOURCHETTE_QUALITE_SEC)} pace Palier ${i + 1}/${n}`);
  }
  return out.join("\n");
}

/**
 * POURQUOI UNE SÉANCE COURABLE NE PART PAS SUR LA MONTRE (17/12/2026, relecture @HeadCoach).
 *
 * · « à la sensation » (fartlek « sans montre ») : aucune cible n'est juste. Une allure
 *   contredit le texte ; une FC non plus — le cœur n'atteint pas la Z5 en 60 s et ne
 *   redescend pas en Z1 en 60 s, la montre sonnerait sans arrêt. Et une étape SANS cible
 *   n'est pas un format éprouvé chez intervals.icu (`montres.crash` l'interdit). Même
 *   réponse que pour la grossesse (« à la sensation », 20/11/2026) : rien de structuré.
 * · « fractions illisibles » : une séance VMA dont on ne sait pas lire les répétitions.
 *   Le repli était un bloc CONTINU de 10 min à l'allure VMA, puis en Z5 — 10 min au-delà de
 *   90 % de la FC max, que personne ne prescrit. On n'invente pas de séance : rien ne part,
 *   et l'appelant le JOURNALISE (c'est un texte du plan que la conversion ne sait pas lire).
 */
export type MotifSansMontre = "sensation" | "fractions illisibles";
function raisonSansMontre(typeMin: string, detail: string, reps: RepBlock | null): MotifSansMontre | null {
  const s = typeMin.toLowerCase();
  const t = (detail || "").replace(/\u00a0/g, " ").toLowerCase();
  if (/repos|rest|renfo|muscu|gainage|force|ppg|marche\/course|vélo|velo|bike|cycl|home ?trainer|\bride\b/.test(s) || /^\s*course\b/.test(s)) return null;
  if (/[àa] la sensation/.test(t)) return "sensation";
  if (/récup|recup|long|endurance|footing|fond|easy/.test(s)) return null;
  const vma = !/spéci|specif|allure|objectif|seuil|tempo/.test(s) && /vma|fractionn|interval|piste|fartlek|30\/30/.test(s);
  const enCote = /c[ôo]te|mont[ée]e|hill/.test(`${s} ${t}`);
  return vma && !reps && !enCote ? "fractions illisibles" : null;
}
/** Le motif, lu comme `buildWorkoutDescription` lit la séance — pour que l'appelant le journalise. */
export function motifSansMontre(title: string, detail: string, type: string): MotifSansMontre | null {
  return raisonSansMontre(type, detail, parseReps(detail, parsePaceSec(`${title} ${detail}`)));
}

export function stepsForType(type: string, durationMin: number, vmaKmh?: number | null, mainPaceSec?: number | null, warmMin?: number | null, coolMin?: number | null, reps?: RepBlock | null, rawDetail?: string, toutEnAllure?: boolean, ciblesFc?: CiblesFc | null): string | null {
  const s = (type || "").toLowerCase();
  // ⚠️ BORNÉ EN HAUT AUSSI. `durationForType` plafonne à 90 min, mais la durée peut venir
  // du TEXTE de la séance (`parseDurationMin`), qui est de la prose : « 600 min » y passait
  // sans broncher et produisait une étape unique de 9 h 35 sur la montre. Aucune erreur —
  // juste une prescription intenable. 300 min est la limite que les crash-tests du projet
  // appliquent déjà à toute étape.
  const d = Math.min(300, Math.max(15, Math.round(durationMin)));
  const v = vmaKmh ?? null;
  const p = mainPaceSec ?? null;
  // Durées d'échauffement / retour au calme = réglage du profil de l'athlète (5–30 min), repli 15 / 10.
  // Échauffement & retour au calme toujours pilotés à la FRÉQUENCE CARDIAQUE Z1 (doux) ; seul le corps vise l'allure.
  const { warm, cool } = warmCoolMin(warmMin, coolMin);
  /**
   * Échauffement et retour au calme : FC sur Garmin, ALLURE partout ailleurs.
   *
   * `hrOnly` produit une cible FC ; en le désactivant, `zoneStep` calcule une plage
   * d'allure depuis la VMA. Si la VMA manque, on dérive l'allure douce du corps de séance
   * (+60 s/km) : sans ce repli, `zoneStep` retomberait sur la FC et on recréerait
   * exactement le mélange qu'on cherche à éviter.
   */
  /**
   * ⚠️ LES CÔTES RESTENT EN FC, MÊME SUR UNE COROS. Une allure au km n'a aucun sens en
   * montée : le corps de séance y est piloté à la fréquence cardiaque (voir `repSteps`).
   * Passer l'échauffement à l'allure y RECRÉERAIT le mélange qu'on cherche à supprimer,
   * juste dans l'autre sens. L'homogénéité s'obtient ici en restant en FC de bout en bout.
   */
  const enCote = /c[ôo]te|mont[ée]e|hill/.test(`${s} ${(rawDetail || "").toLowerCase()}`);
  const douxHr = !toutEnAllure || enCote;
  const alluredouce = toutEnAllure && !v && p ? p + 60 : null;
  /**
   * ⚠️ DES BATTEMENTS, PLUS DES « ZONES » (07/11/2026). « Z1 HR » renvoyait aux zones réglées
   * dans intervals.icu, larges d'une vingtaine de battements : la montre ne sonnait qu'au
   * bout du compte. Quand les cibles de l'athlète sont MESURÉES (`ciblesFcAthlete`), les
   * étapes douces partent en fenêtre de 10 bpm, et le corps d'un footing aussi.
   * Seulement là où la FC est déjà la cible (Garmin, métriques mixtes) : ailleurs, la séance
   * reste en allure de bout en bout — mêler les deux y vide une étape sur deux.
   */
  const fc = !toutEnAllure && ciblesFc?.maxMontre ? ciblesFc : null;
  const maxFc = fc?.maxMontre ?? 0;
  const echauffement = (label: string, min: number) => fc ? etapeBpm(min, fc.recup, label, maxFc) : zoneStep(min, 1, v, label, alluredouce, douxHr);
  /**
   * La plage d'allure douce, réutilisée pour les RÉCUPS entre répétitions.
   * On la relit sur l'étape d'échauffement plutôt que de recalculer : deux formules pour
   * une même notion finissent par diverger, et une récup plus rapide que l'échauffement
   * serait une prescription absurde. `null` en mode Garmin → la récup reste en FC.
   */
  const recupPace = toutEnAllure && !enCote
    ? (echauffement("x", 1).match(/\d+:\d+-\d+:\d+ pace/)?.[0] ?? null)
    : fc ? plageEnPctMax(fc.recup, maxFc) : null;
  /**
   * Durée du CORPS de séance, lue dans le texte du plan (« → Corps : … »).
   *
   * Sans elle, `parseDurationMin` renvoyait la PREMIÈRE durée du texte — celle de
   * l'échauffement — et on lui soustrayait encore l'échauffement et le retour au calme.
   * Résultat constaté : le site annonçait 25 min de récupération et la montre en
   * envoyait 10 ; une sortie longue de 1 h 02 arrivait à 37 min. Le corps est désormais
   * lu tel qu'il est écrit, ce qui garantit que les deux affichages coïncident.
   */
  const corpsTete = (() => {
    const seg = (rawDetail || "").replace(/\u00a0/g, " ").toLowerCase().split(/corps[^:]*:/)[1];
    return seg ? seg.split(/→|\n/)[0] : null;
  })();
  const bodyMin = (() => {
    const head = corpsTete;
    if (!head) return null;
    const h = head.match(/(\d+)\s*h\s*(\d{1,2})?/);
    const n = h ? Number(h[1]) * 60 + (h[2] ? Number(h[2]) : 0)
      : Number(head.match(/(\d{1,3})\s*min/)?.[1] ?? 0);
    return n >= 5 && n <= 300 ? n : null;
  })();

  if (/repos|rest/.test(s)) return null;
  if (/renfo|muscu|gainage|force|ppg/.test(s)) return null; // pas une course
  /**
   * ⚠️ LE JOUR DE COURSE N'EST PAS UN ENTRAÎNEMENT (17/12/2026). Il tombait dans la branche
   * par défaut et partait en « footing » de 15 min, ou en « seuil » de 10 min pour une course
   * objectif : au départ d'un marathon, la montre proposait une séance d'entraînement.
   * Rien n'est envoyé ; l'appelant nettoie le jour (la séance d'hier ne doit pas y rester).
   * Le TYPE commence par « Course » (autoPlan) : un mot « course » plus loin (« Récup Veille
   * de course », « Marche/course ») ne compte pas.
   */
  if (/^\s*course\b/.test(s)) return null;
  // « À la sensation » ou fractions VMA illisibles : rien de structuré (voir `motifSansMontre`).
  if (raisonSansMontre(s, rawDetail ?? "", reps ?? null)) return null;
  // MARCHE/COURSE (programme des débutants complets) : chaque bascule entre course et
  // marche est une étape que la montre annonce. Sans elle, le débutant recevait un footing
  // continu de la durée totale — exactement ce qu'il ne peut pas encore faire.
  if (/marche\/course/.test(s)) return etapesMarcheCourse(rawDetail ?? "");
  if (/vélo|velo|bike|cycl|home ?trainer|\bride\b/.test(s)) {
    // Vélo (cross-training) : tout piloté à la FRÉQUENCE CARDIAQUE (pas d'allure course à vélo).
    // ⚠️ SORTIE LONGUE À VÉLO : LA DURÉE ÉCRITE EST CELLE DU CORPS (23/12/2026). Prise pour toute la séance, « 1h31 » donnait
    // 61 min à la montre, et « 43 min » en donnait 15 (la première durée du texte est celle de l'échauffement). « à la sensation » : le même texte, grossesse (`lib/coach/sensation`).
    const corpsVelo = (rawDetail ?? "").match(/→ (?:(\d{1,2})h(\d{2})|(\d{1,3}) min) (?:en FC Z2|à la sensation)/);
    const main = corpsVelo ? (corpsVelo[3] ? Number(corpsVelo[3]) : Number(corpsVelo[1]) * 60 + Number(corpsVelo[2])) : Math.max(15, d - warm - cool);
    return [zoneStep(warm, 1, v, "Échauffement", null, true), zoneStep(main, 2, v, "Vélo endurance", null, true), zoneStep(cool, 1, v, "Retour au calme", null, true)].join("\n");
  }
  if (/récup|recup/.test(s)) {
    /**
     * ⚠️ VEILLE ET AVANT-VEILLE DE COURSE : LA DURÉE DU TEXTE EST CELLE DE TOUTE LA SÉANCE
     * (17/12/2026). « 20 min de footing très facile FC Z1 + 3 lignes droites de 80 m » n'a
     * ni échauffement ni retour au calme : on lui ajoutait ceux du profil (15 + 10) autour
     * d'un corps de 10 min, et la montre proposait 35 min la veille d'une course, sans les
     * lignes droites. Ici : un footing de la durée écrite, les lignes droites À LA FIN, en
     * distance et sans cible d'allure (le texte n'en chiffre aucune), séparées d'une minute
     * de trot. Le tout tient dans la durée écrite (≈ 20 s par ligne droite comptées).
     */
    const footing = (rawDetail || "").replace(/ /g, " ").match(/^\s*(\d{1,3})\s*min de footing\b/i);
    const totalMin = footing ? Number(footing[1]) : 0;
    if (!corpsTete && totalMin >= 10 && totalMin <= 90) {
      const libelle = /très facile/i.test(rawDetail || "") ? "Footing très facile" : "Footing facile";
      // La zone du TEXTE : « FC Z1 » (veille) en récupération, « FC Z1-Z2 » (avant-veille) en endurance
      // facile, comme la branche des footings (relecture @HeadCoach, 17/12/2026).
      const enZ2 = /\bZ1\s*-\s*Z2\b/i.test(rawDetail || "");
      const doux = (min: number, label: string) => enZ2
        ? (fc ? etapeBpm(min, fc.endurance, label, maxFc) : zoneStep(min, 2, v, label, null, true))
        : (fc ? etapeBpm(min, fc.recup, label, maxFc) : zoneStep(min, 1, v, label, null, true));
      const ld = (rawDetail || "").match(/(\d{1,2})\s*lignes?\s+droites?\s+de\s+(\d{2,3})\s*m\b/i);
      const n = ld ? Math.min(10, Number(ld[1])) : 0;
      if (!n) return doux(totalMin, libelle);
      const metres = Number(ld![2]);
      const footingMin = Math.max(5, totalMin - n - Math.ceil((n * 20) / 60));
      const lignes: string[] = [];
      for (let i = 1; i <= n; i++) {
        // Distance en MÈTRES au format documenté d'intervals.icu : « For meters, use `mtr` » (« 500mtr »),
        // forum.intervals.icu/t/workout-builder-syntax-quick-guide/123701, § 2 « Duration and distance »
        // (vérifié le 17/12/2026). « 0.08km » n'était écrit nulle part ailleurs ni prouvé.
        lignes.push(`- ${metres}mtr Ligne droite ${i}/${n} allure de course`);
        lignes.push(doux(1, "Trot"));
      }
      return [doux(footingMin, libelle), ...lignes].join("\n");
    }
    const main = bodyMin ?? Math.max(10, d - warm - cool);
    // Récupération : pilotée à la FRÉQUENCE CARDIAQUE, comme l'annonce son propre texte
    // (« Z1 très facile »). Y mettre une cible d'allure transformait une séance de
    // récupération en séance à chrono — exactement ce qu'elle ne doit pas être.
    if (fc) return [etapeBpm(warm, fc.recup, "Échauffement", maxFc), etapeBpm(main, fc.recup, "Récup", maxFc), etapeBpm(cool, fc.recup, "Retour au calme", maxFc)].join("\n");
    return [zoneStep(warm, 1, v, "Échauffement", null, true), zoneStep(main, 1, v, "Récup", null, true), zoneStep(cool, 1, v, "Retour au calme", null, true)].join("\n");
  }
  if (/long|endurance|footing|fond|easy/.test(s)) {
    /**
     * LE BLOC DE FIN D'UNE SORTIE LONGUE (17/12/2026). « …, puis 4 km à 4'50/km sur jambes
     * fatiguées » (spécifique) et « dont les 3 derniers kilomètres accélérés » (progressive)
     * disparaissaient : la montre ne gardait que l'endurance, et le seul passage qui faisait
     * de la séance une séance spécifique n'existait pas au poignet.
     */
    const tete = corpsTete ?? "";
    const spec = tete.match(/puis\s+(\d+(?:[.,]\d+)?)\s*km\s*à\s*~?\s*(\d{1,2})\s*['’:]\s*(\d{2})\s*\/\s*km/);
    const prog = tete.match(/dont les\s+(\d+(?:[.,]\d+)?)\s+derniers kilom[eè]tres\s+acc[ée]l[ée]r[ée]s(?:\s*à\s*~?\s*(\d{1,2})\s*['’:]\s*(\d{2})\s*\/\s*km)?/);
    // L'allure d'ENDURANCE est celle écrite avant le bloc : sans elle, la première allure du
    // texte (« 4'50/km », celle du bloc) devenait la cible de toute la sortie.
    const pZ2 = spec || prog ? parsePaceSec(tete.split(/puis|dont/)[0]) : p;
    // ⚠️ CORPS EN KILOMÈTRES SANS DURÉE (« ~16 km », allure inconnue) : 15 min partaient sur la
    // montre — la durée de l'échauffement, lue comme celle de la séance. La distance part telle quelle.
    const kmCorps = Number(tete.match(/^\s*~?\s*(\d+(?:[.,]\d+)?)\s*km/)?.[1]?.replace(",", ".") ?? 0);
    let main: number | string = bodyMin ?? (kmCorps > 0 ? kmEtape(kmCorps) : Math.max(15, d - warm - cool));
    const fin: string[] = [];
    // Le bloc part en MINUTES quand son allure est connue (format éprouvé des autres étapes),
    // en distance sinon : une durée sans allure serait inventée.
    const duree = (km: number, allure: number | null): number | string => (allure ? (km * allure) / 60 : kmEtape(km));
    if (spec) {
      const km = Number(spec[1].replace(",", "."));
      const allure = Number(spec[2]) * 60 + Number(spec[3]);
      fin.push(zoneStep(duree(km, allure), 4, v, "Allure spécifique", allure));
    } else if (prog) {
      const km = Number(prog[1].replace(",", "."));
      const pFin = prog[2] ? Number(prog[2]) * 60 + Number(prog[3]) : null;
      // Les derniers km sont DANS le corps : on les retire de l'endurance (au temps de l'allure
      // d'endurance, ou en distance si le corps est en distance).
      const pEnd = pZ2 ?? (v ? 3600 / (v * ZONE_VMA_PCT[2]) : null);
      if (typeof main === "number" && bodyMin && pEnd) main = Math.max(5, bodyMin - (km * pEnd) / 60);
      else if (typeof main === "string" && kmCorps > km) main = kmEtape(kmCorps - km);
      const pZ3 = pFin ?? (v ? 3600 / (v * ZONE_VMA_PCT[3]) : null);
      fin.push(zoneStep(duree(km, pZ3), 3, v, "Fin accélérée", pFin));
    }
    // Footing et sortie longue : le corps à la FC quand on la connaît — l'endurance se règle
    // au cœur, pas au chrono ; l'allure prescrite reste dans la note de la séance.
    const corps = fc ? etapeBpm(main, fc.endurance, "Endurance facile", maxFc) : zoneStep(main, 2, v, "Endurance facile", pZ2);
    return [echauffement("Échauffement", warm), corps, ...fin, echauffement("Retour au calme", cool)].join("\n");
  }
  // Durée explicitement annoncée pour le CORPS de séance : sans ça, « 25 min d'un bloc »
  // se retrouvait amputé de l'échauffement et arrivait à 10 min sur la montre.

  const quality0 = /spéci|specif|allure|objectif|seuil|tempo/.test(s) ? 4
    : /vma|fractionn|interval|piste|côte|cote|fartlek|30\/30/.test(s) ? 5 : 0;
  // ⚠️ UN SEUIL BAS (« SOUS-seuil ») SANS ALLURE CONNUE se pilotait en Z4 de FC — le seuil. C'est le cas
  // d'un coureur dont l'effort maximal est interdit et dont la VMA manque (« au ressenti ») : son catalogue
  // santé dit « reste en Z1-Z3 » (@HeadCoach, 19/11/2026). Zone 3, sans chrono. Avec une allure, rien ne change.
  const quality = quality0 === 4 && !p && /sous-seuil/i.test(rawDetail || "") ? 3 : quality0;
  if (quality) {
    // Vraies répétitions quand le libellé en contient ; sinon bloc continu (seuil continu…).
    // Le mot « côte » est dans le LIBELLÉ de la séance, pas dans son type (« VMA »).
    const hill = enCote;
    const block = reps ? repSteps(reps, v, quality, hill, recupPace) : (!hill ? paliersProgressifs(corpsTete ?? "") : null);
    const main = Math.max(10, d - warm - cool);
    return [
      echauffement("Échauffement", warm),
      // Bloc continu : en CÔTE on pilote à la fréquence cardiaque, jamais à l'allure —
      // une allure au km ne veut rien dire en montée. Les répétitions le faisaient déjà,
      // le bloc continu, non : le drapeau `hill` ne lui était pas transmis.
      // Une VMA n'arrive JAMAIS ici en bloc continu : `raisonSansMontre` l'a écartée plus haut.
      block ?? zoneStep(bodyMin ?? main, quality, v, quality === 5 ? "VMA" : quality === 3 ? "Seuil bas" : "Seuil", hill ? null : p, hill),
      echauffement("Retour au calme", cool),
    ].join("\n");
  }
  const main = Math.max(15, d - warm - cool);
  const corps = fc ? etapeBpm(main, fc.endurance, "Endurance facile", maxFc) : zoneStep(main, 2, v, "Endurance facile", p);
  return [echauffement("Échauffement", warm), corps, echauffement("Retour au calme", cool)].join("\n");
}

export type Creneau = "matin" | "soir";

/**
 * L'IDENTIFIANT D'UNE SÉANCE COACH chez intervals.icu (`external_id`).
 *
 * ⚠️ LE CRÉNEAU EN FAIT PARTIE (17/12/2026). Un jour à deux séances (double seuil, footing du
 * matin) poussait matin puis soir sous le MÊME identifiant : le soir supprimait le matin, et
 * chaque passe recommençait. La montre n'avait que la séance du soir, recréée sans fin.
 * Une séance unique garde l'identifiant historique : rien ne bouge pour les autres jours.
 */
export function idSeanceCoach(userId: string, date: string, creneau?: Creneau | null): string {
  return creneau ? `rte-coach-${userId}-${date}-${creneau}` : `rte-coach-${userId}-${date}`;
}
/** L'IDENTIFIANT D'UN DÉFI envoyé depuis « Enregistrer » (`/api/watch/push`), distinct de celui d'une séance du coach. */
export const idDefi = (userId: string, date: string): string => `rte-objective-${userId}-${date}`;
const TOUS_CRENEAUX = [null, "matin", "soir"] as const;

// Crée (en remplaçant l'éventuelle séance coach déjà présente) une séance dans le
// calendrier intervals.icu du client → synchronisée sur sa montre.
export async function pushIntervalsWorkout(opts: {
  athleteId: string; apiKey: string; userId: string;
  name: string; date: string; description: string; sport?: "Run" | "Ride";
  /** Créneau d'un jour à deux séances. Absent : séance unique du jour. */
  creneau?: Creneau | null;
}): Promise<{ ok: boolean; eventId?: number; error?: string; unchanged?: boolean; status?: number | null; coupure?: boolean }> {
  const { athleteId, apiKey, userId, name, date, description, sport } = opts;
  const creneau = opts.creneau ?? null;
  const extId = idSeanceCoach(userId, date, creneau);
  /**
   * Les identifiants PÉRIMÉS du même jour, à retirer : la séance unique d'hier quand le jour
   * devient double (sinon elle s'ajoute au matin et au soir), le matin et le soir quand il
   * redevient simple. Jamais l'autre créneau d'un jour double : ce serait le défaut corrigé.
   */
  const perimes = new Set<string>(creneau
    ? [idSeanceCoach(userId, date)]
    : TOUS_CRENEAUX.filter((c) => c).map((c) => idSeanceCoach(userId, date, c)));
  const event = {
    category: "WORKOUT",
    start_date_local: `${date}T00:00:00`,
    type: sport ?? "Run",
    name: name.slice(0, 90),
    description,
    external_id: extId,
  };
  try {
    let mine: { id: number; name?: string; description?: string; updated?: string }[] = [];
    let anciennes: { id: number }[] = [];
    let garder: { id: number } | null = null;
    const existRes = await fetchIntervals(`${BASE}/athlete/${athleteId}/events?oldest=${date}&newest=${date}`, { headers: authHeader(apiKey) });
    // ⚠️ LISTE ILLISIBLE = ON N'ENVOIE PAS. Lue comme vide, elle faisait sauter la suppression
    // de l'ancienne séance, et le POST la doublait sur la montre (relecture du 02/12/2026).
    // La passe suivante renverra.
    if (!existRes.ok) return { ok: false, error: `HTTP ${existRes.status} à la lecture des séances du jour`, status: existRes.status };
    {
      const existing = (await existRes.json().catch(() => null)) as { id: number; external_id?: string; name?: string; description?: string; updated?: string }[] | null;
      if (!Array.isArray(existing)) return { ok: false, error: "réponse inattendue à la lecture des séances du jour", status: existRes.status };
      // On ne touche QUE la séance coach du jour : elle n'écrase jamais un défi Ghost
      // Runner, et vice-versa (ils coexistent sur le calendrier).
      mine = existing.filter((e) => e.external_id === extId);
      anciennes = existing.filter((e) => !!e.external_id && perimes.has(e.external_id));
      // Séance inchangée → on ne réécrit RIEN. Le plan est recalculé plusieurs fois par
      // jour et retombe presque toujours sur la même séance ; toute écriture relance une
      // synchronisation Garmin inutile. Ne pas toucher est ici la bonne action.
      // Séance inchangée → on ne réécrit RIEN. Le plan est recalculé plusieurs fois par
      // jour et retombe presque toujours sur la même séance ; toute écriture relance une
      // synchronisation Garmin inutile.
      //
      // SAUF une fois par jour. Ce court-circuit avait un effet pervers : si Garmin se
      // désynchronise (constaté — une modification poussée par PUT n'était jamais
      // parvenue à la montre, qui affichait encore la version du matin), l'application
      // ne pouvait PLUS JAMAIS réparer, puisqu'elle considérait tout conforme. Une
      // recréation quotidienne garantit que la montre finit toujours par recevoir la
      // bonne version, sans revenir au va-et-vient permanent d'origine.
      const same = mine.find((e) => e.name === event.name && e.description === description);
      const staleH = same?.updated ? (Date.now() - new Date(same.updated).getTime()) / 3600_000 : Infinity;
      garder = same && staleH < 20 ? same : null;
      if (garder && !anciennes.length) return { ok: true, eventId: garder.id, unchanged: true };
    }

    // RECRÉATION UNIQUEMENT SI LA SÉANCE A CHANGÉ.
    //
    // Deux écueils opposés, et il a fallu les deux pour trouver l'équilibre.
    // · Supprimer-recréer à CHAQUE republication (le comportement d'origine) demandait à
    //   intervals.icu de retirer l'entraînement de Garmin puis d'en pousser un neuf,
    //   plusieurs fois par jour : la montre se retrouvait régulièrement sans séance.
    // · Mettre à jour en place (PUT) supprime cette instabilité, mais l'API ne dit NULLE
    //   PART si une modification est réellement renvoyée vers Garmin — aucun champ ne
    //   l'expose, seul `push_errors` existe et reste nul. Impossible à vérifier de
    //   l'extérieur, et une séance modifiée qui n'arrive pas sur la montre est pire
    //   qu'une séance recréée.
    // On recrée donc, mais SEULEMENT quand le contenu diffère — cas devenu rare depuis
    // que les séances identiques sont court-circuitées plus haut. La création, elle, est
    // le chemin dont on sait qu'il pousse vers Garmin.
    // La séance du jour est à jour : seules les séances PÉRIMÉES partent, sans rien recréer.
    const aRetirer = [...(garder ? [] : mine), ...anciennes];
    if (aRetirer.length) {
      // ⚠️ Un DELETE refusé (429 compris) est une RÉPONSE, pas une exception : le `.catch`
      // seul ne le voyait pas. On ne recrée pas par-dessus une ancienne séance restée en
      // place : la montre en aurait deux (relecture du 02/12/2026).
      const suppr = await Promise.all(aRetirer.map((e) =>
        fetchIntervals(`${BASE}/athlete/${athleteId}/events/${e.id}`, { method: "DELETE", headers: authHeader(apiKey) }).then((r) => r.status).catch(() => 0)));
      const rate = suppr.find((st) => !(st >= 200 && st < 300) && st !== 404);
      if (rate !== undefined) return { ok: false, error: `HTTP ${rate || "réseau"} à la suppression de l'ancienne séance`, status: rate || null, coupure: rate === 0 };
    }
    if (garder) return { ok: true, eventId: garder.id, unchanged: true };

    const res = await fetchIntervals(`${BASE}/athlete/${athleteId}/events`, { method: "POST", headers: authHeader(apiKey), body: JSON.stringify(event) });
    if (!res.ok) return { ok: false, error: `HTTP ${res.status}`, status: res.status };
    const created = await res.json().catch(() => ({}));
    return { ok: true, eventId: (created as { id?: number })?.id };
  } catch (e) {
    // Coupure (aucune réponse) : passagère. Toute autre exception est une erreur de code :
    // durable, elle se journalise (`coupure: false`).
    return { ok: false, error: (e as Error)?.message ?? String(e), status: null, coupure: estCoupureReseau(e) };
  }
}

/**
 * RETIRE la séance coach d'un jour donné du calendrier intervals.icu.
 *
 * ⚠️ CETTE FONCTION MANQUAIT, ET ÇA SE VOYAIT AU POIGNET. Le coach ne pousse que les
 * jours qui portent une séance COURABLE : un jour devenu « Repos » ou « Renforcement »
 * ne produit aucun entraînement, la boucle faisait `continue`, et l'ancienne séance —
 * poussée la veille, quand ce jour portait encore un footing — RESTAIT sur la montre.
 *
 * Constaté le 31/08/2026 sur le compte de Cyprien : son plan disait « Repos » les 2 et
 * 3 septembre, sa montre affichait « Footing » ces deux jours-là, et le 1er septembre
 * annonçait une séance au seuil alors que le plan prescrivait du renforcement. Trois
 * jours sur quatre faux, sans la moindre erreur nulle part.
 *
 * C'est le pire cas possible pour un coureur : il suit ce que dit sa montre, donc il
 * court un jour où le coach avait décidé qu'il devait récupérer — exactement l'inverse
 * de ce que l'application prétend faire.
 *
 * ⚠️ ON NE SUPPRIME QUE NOTRE PROPRE SÉANCE, reconnue à son `external_id`. Un défi Ghost
 * Runner ou une séance ajoutée à la main par l'athlète le même jour ne doit pas partir
 * avec — c'est le même garde-fou que pour l'écriture.
 */
export async function supprimerIntervalsWorkout(opts: {
  athleteId: string; apiKey: string; userId: string; date: string;
  /**
   * Créneau d'un jour à deux séances : seule CETTE séance part (le soir devenu renforcement
   * ne retire pas le footing du matin). Absent : toutes les séances coach du jour, créneaux
   * compris — un jour devenu repos ne garde ni son matin ni son soir.
   */
  creneau?: Creneau | null;
}): Promise<{ ok: boolean; supprimees: number; error?: string; status?: number | null; coupure?: boolean }> {
  const { athleteId, apiKey, userId, date } = opts;
  const cibles = new Set<string>(opts.creneau
    ? [idSeanceCoach(userId, date, opts.creneau)]
    : TOUS_CRENEAUX.map((c) => idSeanceCoach(userId, date, c)));
  try {
    const res = await fetchIntervals(`${BASE}/athlete/${athleteId}/events?oldest=${date}&newest=${date}`, { headers: authHeader(apiKey) });
    if (!res.ok) return { ok: false, supprimees: 0, error: `HTTP ${res.status}`, status: res.status };
    // Corps illisible : une réponse reçue, donc avec son statut (pas une coupure).
    const existing = await res.json().catch(() => null);
    if (!Array.isArray(existing)) return { ok: false, supprimees: 0, error: "réponse inattendue", status: res.status };
    const miennes = (existing as { id: number; external_id?: string }[]).filter((e) => !!e.external_id && cibles.has(e.external_id));
    if (!miennes.length) return { ok: true, supprimees: 0 };
    // Seules les suppressions RÉUSSIES comptent (un 429 est une réponse, pas une exception :
    // relecture du 02/12/2026). Une séance restée sur la montre doit se dire.
    const suppr = await Promise.all(miennes.map((e) =>
      fetchIntervals(`${BASE}/athlete/${athleteId}/events/${e.id}`, { method: "DELETE", headers: authHeader(apiKey) }).then((r) => r.status).catch(() => 0)));
    const faites = suppr.filter((st) => (st >= 200 && st < 300) || st === 404).length;
    const rate = suppr.find((st) => !(st >= 200 && st < 300) && st !== 404);
    if (rate !== undefined) return { ok: false, supprimees: faites, error: `HTTP ${rate || "réseau"} à la suppression`, status: rate || null, coupure: rate === 0 };
    return { ok: true, supprimees: faites };
  } catch (e) {
    // Coupure : passagère ; toute autre exception (erreur de code) : durable, journalisée.
    return { ok: false, supprimees: 0, error: (e as Error)?.message ?? String(e), status: null, coupure: estCoupureReseau(e) };
  }
}

/**
 * RETIRE DE LA MONTRE TOUTES LES SÉANCES DU COACH ENTRE DEUX DATES (20/12/2026).
 *
 * ⚠️ À LA FIN DE L'ESSAI, LES SÉANCES DÉJÀ ENVOYÉES RESTAIENT SUR LA MONTRE. Le bloc qui envoie et nettoie
 * ne tourne que pour un plan complet (abonné ou essai) : passé en gratuit, le coureur gardait au poignet
 * les jours confirmés de son dernier plan payant, pendant que son calendrier, recalculé sur son seul
 * objectif, disait autre chose. La page tarifs promet pourtant que l'envoi sur la montre s'arrête.
 * Une seule lecture pour toute la période ; seules les séances dont l'`external_id` est celui du coach
 * POUR CE COUREUR (`idSeanceCoach`) partent : jamais une séance qu'il a posée lui-même.
 */
export async function retirerSeancesCoachDesJours(opts: PeriodeMontre): Promise<Retrait> {
  return retirerDesJours(opts, idSeanceCoach(opts.userId, ""));
}

/**
 * RETIRE DE LA MONTRE LES DÉFIS DU COUREUR ENTRE DEUX DATES (24/12/2026). Le coach n'y touche jamais, sauf quand l'avis
 * d'un médecin est attendu ou que le plan se court à la sensation : un défi envoyé avant la déclaration gardait sa cible au poignet, alors que l'appli n'en montre plus.
 */
export async function retirerDefisDesJours(opts: PeriodeMontre): Promise<Retrait> {
  return retirerDesJours(opts, idDefi(opts.userId, ""));
}

type PeriodeMontre = { athleteId: string; apiKey: string; userId: string; oldest: string; newest: string };
type Retrait = { ok: boolean; supprimees: number; error?: string; status?: number | null; coupure?: boolean };

async function retirerDesJours(opts: PeriodeMontre, prefixe: string): Promise<Retrait> {
  const { athleteId, apiKey, oldest, newest } = opts;
  try {
    const res = await fetchIntervals(`${BASE}/athlete/${athleteId}/events?oldest=${oldest}&newest=${newest}`, { headers: authHeader(apiKey) });
    if (!res.ok) return { ok: false, supprimees: 0, error: `HTTP ${res.status}`, status: res.status };
    const existing = await res.json().catch(() => null);
    if (!Array.isArray(existing)) return { ok: false, supprimees: 0, error: "réponse inattendue", status: res.status };
    const miennes = (existing as { id: number; external_id?: string }[]).filter((e) => typeof e.external_id === "string" && e.external_id.startsWith(prefixe));
    if (!miennes.length) return { ok: true, supprimees: 0 };
    const suppr = await Promise.all(miennes.map((e) =>
      fetchIntervals(`${BASE}/athlete/${athleteId}/events/${e.id}`, { method: "DELETE", headers: authHeader(apiKey) }).then((r) => r.status).catch(() => 0)));
    const faites = suppr.filter((st) => (st >= 200 && st < 300) || st === 404).length;
    const rate = suppr.find((st) => !(st >= 200 && st < 300) && st !== 404);
    if (rate !== undefined) return { ok: false, supprimees: faites, error: `HTTP ${rate || "réseau"} à la suppression`, status: rate || null, coupure: rate === 0 };
    return { ok: true, supprimees: faites };
  } catch (e) {
    return { ok: false, supprimees: 0, error: (e as Error)?.message ?? String(e), status: null, coupure: estCoupureReseau(e) };
  }
}

// Extrait une durée (minutes) d'un texte de séance : « 40 min », « 1h00 », « 1h30 », « 45' ».
export function parseDurationMin(text: string): number | null {
  const t = (text || "").toLowerCase();
  const h = t.match(/(\d+)\s*h(?:\s*(\d{1,2}))?/);   // 1h, 1h00, 1h30
  if (h) return parseInt(h[1], 10) * 60 + (h[2] ? parseInt(h[2], 10) : 0);
  const m = t.match(/(\d+)\s*(?:min|')/);            // 40 min, 45min, 45'
  if (m) return parseInt(m[1], 10);
  return null;
}

// Construit la description d'une séance (note + étapes) selon son type ET sa vraie durée.
// objectiveRace : si le client a un objectif (ex. « Marathon de Paris 2027 »), la séance
// s'affiche sur la montre « Prépa Marathon de Paris 2027 — <séance> ».
export function buildWorkoutDescription(
  title: string, detail: string, type: string, objectiveRace?: string | null, vmaKmh?: number | null,
  warmMin?: number | null, coolMin?: number | null,
  /**
   * Montre destinataire, telle que `litMontre` la renvoie. Sert UNIQUEMENT à savoir si les
   * métriques mixtes passeront : Garmin oui, le reste non (voir `metriquesMixtesSupportees`).
   * `null`/absent ⇒ on garde le comportement Garmin, le seul qui soit prouvé en production.
   */
  montre?: string | null,
  /** Cibles de FC MESURÉES de l'athlète (`ciblesFcAthlete`) ; absentes → zones d'intervals.icu. */
  ciblesFc?: CiblesFc | null,
  /** Créneau d'un jour à deux séances : il entre dans le nom, DANS la limite de 32 octets. */
  creneau?: "matin" | "soir" | null,
): { name: string; description: string; sport: "Run" | "Ride" } | null {
  const dur = parseDurationMin(`${title} ${detail} ${type}`) ?? durationForType(type);
  const mainPaceSec = parsePaceSec(`${title} ${detail}`);
  // Répétitions détectées dans le libellé de la séance (« 12×400 m … récup 45 s »).
  const reps = parseReps(detail, mainPaceSec);
  // ⚠️ MONTRE INCONNUE → TOUT-ALLURE. Ce repli a été RETOURNÉ le 21/08/2026, sur décision
  // de Cyprien, et il vaut la peine de dire pourquoi il était dans l'autre sens.
  //
  // Il traitait une montre inconnue comme une Garmin, au nom de « ne jamais dégrader ce
  // qui marche ». Le raisonnement protégeait la majorité en cassant les autres : quand
  // la détection échoue, un porteur de Coros recevait une séance dont l'échauffement et
  // les récups n'avaient AUCUNE cible — intervals.icu n'exportant qu'une métrique, les
  // blocs en FC arrivaient nus. Il voyait « 8 min » et devait deviner l'intensité.
  //
  // Le tout-allure, lui, fonctionne PARTOUT, Garmin comprise. Ce qu'il coûte à un Garmin
  // ce jour-là : un échauffement prescrit en allure plutôt qu'en fréquence cardiaque —
  // moins fin, jamais vide. Une prescription moins raffinée vaut mieux qu'une
  // prescription absente, et c'est le seul choix qui ne dépend pas d'un pari sur la
  // marque qu'on n'a pas réussi à lire.
  //
  // Effet de bord bienvenu : `metriquesMixtesSupportees(null)` rend `false`, et la
  // construction dit maintenant la même chose. Les deux fonctions ne divergent plus.
  const toutEnAllure = !metriquesMixtesSupportees(montre ?? null);
  // L'ÉCHAUFFEMENT ET LE RETOUR AU CALME QUE LE TEXTE ANNONCE (prose française canonique),
  // le réglage du profil sinon. Le plan les ajuste à la séance — un footing de 24 min n'en
  // contient pas 25 (autoPlan, `decoupe`) — et une qualité annonce 5 min d'échauffement de
  // plus : avec le seul réglage du profil, l'écran et la montre décrivaient deux séances.
  const eTexte = Number(detail.match(/Échauffement (\d{1,2}) min/)?.[1]);
  const kTexte = Number(detail.match(/Retour au calme (\d{1,2}) min/)?.[1]);
  const steps = stepsForType(type, dur, vmaKmh, mainPaceSec,
    eTexte > 0 ? eTexte : warmMin, kTexte > 0 ? kTexte : coolMin, reps, detail, toutEnAllure, ciblesFc);
  if (!steps) return null;
  // Séance vélo (cross-training) → exporte un workout "Ride" sur la montre (sinon "Run").
  const isBike = /vélo|velo|bike|cycl|home ?trainer|\bride\b/i.test(`${title} ${type}`);
  const sport: "Run" | "Ride" = isBike ? "Ride" : "Run";
  // Le nom et la note seulement : les étapes se lisent toujours dans le vrai titre.
  const titre = titreMontre(title, type);
  const nom = nomSeanceMontre(isBike ? "🚴" : "🏃", titre || type, objectiveRace, creneau);
  // L'objectif qui n'a pas tenu dans le nom reste lisible en tête de la description.
  const objectif = objectiveRace?.trim();
  const prepa = objectif && !nom.includes(`Prépa ${objectif}`) ? `Prépa ${objectif}` : "";
  // Un essai de reprise se fait SOUS CONDITION : en fin de texte, elle tombait à la coupe et la montre ne montrait que la séance (26/12/2026).
  const condition = detail.match(/À faire seulement si[^.]*\.\s*Arrête-toi[^.]*\./)?.[0] ?? "";
  const note = [condition, prepa, titre, condition ? detail.replace(condition, "") : detail].map((x) => (x || "").trim()).filter(Boolean).join(" · ").slice(0, 180);
  return { name: nom, description: `${note}\n\n${steps}`, sport };
}

const octets = (s: string) => new TextEncoder().encode(s).length;

/**
 * Nom de la séance sur la montre : la SÉANCE d'abord, l'objectif ensuite et seulement
 * s'il tient en entier.
 *
 * ⚠️ Garmin coupe le nom à 32 OCTETS UTF-8 (`LIMITE_NOM_MONTRE`). L'ancien nom,
 * « 🏃 Prépa sub 16 min — Footing en endurance », arrivait en « 🏃 Prépa sub 16 min —
 * Footi » : l'objectif, le même tous les jours, mangeait la place, et la seule
 * information du jour — quelle séance — était coupée, sur la montre puis dans
 * l'historique (fil d'activités, constaté le 05/12/2026).
 */
export function nomSeanceMontre(icone: string, seance: string, objectif?: string | null,
  creneau?: "matin" | "soir" | null): string {
  const titre = seance.trim() || "Séance";
  // Le CRÉNEAU d'un jour à deux séances entre dans le nom (deux séances le même jour ne se
  // distinguent pas autrement dans une liste à 6 h du matin) — et sa place est RÉSERVÉE
  // avant la coupe : ajouté après, il refaisait passer le nom au-delà des 32 octets
  // (relecture du 05/12/2026). Inutile quand le titre le dit déjà (« Double seuil · matin »).
  const suffixe = creneau && !new RegExp(`\\b${creneau}\\b`, "iu").test(titre) ? ` — ${creneau}` : "";
  const place = LIMITE_NOM_MONTRE - octets(suffixe);
  const base = `${icone} ${titre}`;
  if (objectif?.trim()) {
    const complet = `${base}${suffixe} · Prépa ${objectif.trim()}`;
    if (octets(complet) <= LIMITE_NOM_MONTRE) return complet;
  }
  if (octets(base) <= place) return base + suffixe;
  // Séance trop longue à elle seule (« Sortie longue avec bloc spécifique ») : on coupe
  // à la fin d'un MOT, jamais au milieu d'un mot ni d'un caractère.
  let nom = "";
  for (const mot of base.split(" ")) {
    const essai = nom ? `${nom} ${mot}` : mot;
    if (octets(essai) > place) break;
    nom = essai;
  }
  // Ni séparateur orphelin ni parenthèse ouverte jamais fermée (« Volume sans impact (vélo »).
  nom = nom.replace(/\s*\([^)]*$/u, "").replace(/\s+(?:de|du|des|à|au|en|avec|et|ou)$/u, "").replace(/\s*[-–—·+]\s*$/u, "");
  if (!nom) {
    // Un seul « mot » trop long : coupe au dernier CARACTÈRE entier (un emoji fait 4 octets).
    for (const c of base) { if (octets(nom + c) > place) break; nom += c; }
  }
  return nom + suffixe;
}

// intervals.icu n'envoie l'allure cible à Garmin QUE si une « allure seuil de course » est définie.
// On la renseigne depuis la VMA (≈ 88 % VMA) si elle est absente — sinon les séances « allure »
// arrivent sur la montre SANS allure. Best-effort, idempotent (n'écrase jamais une valeur existante).
//
// ⚠️ LE RÉSULTAT EST RENDU, PLUS JETÉ (17/12/2026). Le PUT partait sans que sa réponse soit lue
// (`.catch(() => undefined)`, aucun `res.ok`) : un refus laissait toutes les séances « allure »
// arriver sans allure, en silence. Ce module est aussi chargé par le navigateur (Ghost Runner) :
// il ne peut pas écrire `error_logs` lui-même, c'est l'appelant serveur qui journalise.
export type ReglageSeuil = { ok: boolean; status?: number | null; error?: string | null; coupure?: boolean };
export async function ensureRunThresholdPace(opts: { athleteId: string; apiKey: string; vmaKmh?: number | null }): Promise<ReglageSeuil> {
  const { athleteId, apiKey, vmaKmh } = opts;
  if (!(vmaKmh && vmaKmh > 0)) return { ok: true };
  try {
    const ssRes = await fetchIntervals(`${BASE}/athlete/${athleteId}/sport-settings`, { headers: authHeader(apiKey) });
    if (!ssRes.ok) return { ok: false, status: ssRes.status, error: `lecture des réglages : ${ssRes.status}` };
    const settings = (await ssRes.json()) as { id: number; types?: string[]; threshold_pace?: number | null }[];
    const run = settings.find((s) => (s.types ?? []).some((t) => /Run/i.test(String(t))));
    if (!run || (run.threshold_pace != null && run.threshold_pace > 0)) return { ok: true }; // déjà défini → on n'écrase pas
    const thrMps = (vmaKmh * 0.88) / 3.6; // allure seuil ≈ 88 % VMA, en m/s
    const put = await fetchIntervals(`${BASE}/athlete/${athleteId}/sport-settings/${run.id}`, {
      method: "PUT", headers: authHeader(apiKey),
      body: JSON.stringify({ threshold_pace: Math.round(thrMps * 1000) / 1000 }),
    });
    return put.ok ? { ok: true } : { ok: false, status: put.status, error: `écriture de l'allure seuil : ${put.status}` };
  } catch (e) {
    // Best effort : la séance part même si le réglage échoue.
    return { ok: false, status: null, coupure: estCoupureReseau(e), error: e instanceof Error ? e.message : String(e) };
  }
}
