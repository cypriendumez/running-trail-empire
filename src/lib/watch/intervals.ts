// ─────────────────────────────────────────────────────────────────────────────
//  Pousser une séance structurée vers la montre d'un client (via intervals.icu).
//  On cible des ZONES de fréquence cardiaque : elles s'exportent nativement vers
//  Garmin (pas besoin d'allure seuil) → le client reçoit la séance sans rien faire.
// ─────────────────────────────────────────────────────────────────────────────
import { estCoupureReseau, fetchIntervals } from "@/lib/intervals/limite";
import { MARCHE_ENCADRANTE_MIN } from "@/lib/coach/marcheCourse";
import { enteteIntervals } from "@/lib/intervals/auth";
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
  try {
    const res = await fetchIntervals(`${BASE}/athlete/${opts.athleteId}`, { headers: authHeader(opts.apiKey), cache: "no-store" });
    if (!res.ok) return null;
    const a = (await res.json()) as { sportSettings?: { types?: string[]; max_hr?: number | null }[] };
    const course = (a.sportSettings ?? []).find((x) => (x.types ?? []).includes("Run"));
    const m = Number(course?.max_hr);
    return Number.isFinite(m) && m > 100 && m < 240 ? m : null;
  } catch {
    return null;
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
function zoneStep(durMin: number, zone: number, vmaKmh: number | null, label: string, paceSec?: number | null, hrOnly?: boolean): string {
  const d = Math.max(1, Math.round(durMin));
  // Échauffement / retour au calme : pilotés à la FRÉQUENCE CARDIAQUE (jamais à l'allure)
  // → on monte/descend en température par la FC, pas en visant un chrono.
  if (hrOnly) return `- ${d}m Z${zone} HR ${label}`;
  let range: string | null = null;
  if (paceSec && paceSec > 0) range = `${fmtPace(Math.max(120, paceSec - fourchetteAllure(zone)))}-${fmtPace(paceSec + fourchetteAllure(zone))}`;
  else if (vmaKmh) range = zonePaceRange(vmaKmh, zone);
  return range ? `- ${d}m ${range} pace ${label}` : `- ${d}m Z${zone} HR ${label}`;
}

/**
 * LA FOURCHETTE D'ALLURE QUE LA MONTRE AFFICHE autour d'une cible (± s/km). L'analyse d'une
 * séance juge « dans la cible » avec la MÊME fourchette que l'athlète voyait au poignet.
 *
 * ⚠️ DEUX LARGEURS (07/11/2026, Cyprien : « je préférerais 3'45 à 3'55 plutôt que 3'40 à 4'00 »).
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

// Extrait l'allure prescrite d'un texte de séance : « 4'20/km », « 4:20/km », « à 4'20 ».
export function parsePaceSec(text: string): number | null {
  const t = (text || "").toLowerCase();
  const m = t.match(/(\d)\s*['’h:]\s*(\d{2})\s*\/?\s*km/) || t.match(/[àa]\s*(\d)\s*['’h:]\s*(\d{2})/);
  if (!m) return null;
  const sec = (+m[1]) * 60 + (+m[2]);
  return sec >= 150 && sec <= 600 ? sec : null; // garde-fou : 2'30–10'00/km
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
};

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
  const t = (text || "").replace(/\u00a0/g, " ").toLowerCase();
  // N × valeur unité   (× ou x, avec ou sans espaces)
  const m = t.match(/(\d{1,2})\s*[×x]\s*(\d{1,4}(?:[.,]\d+)?)\s*(m\b|km\b|min\b|mn\b|s\b|")/);
  if (!m) return null;
  const reps = Number(m[1]);
  const val = Number(String(m[2]).replace(",", "."));
  const unit = m[3].trim();
  if (!(reps >= 2 && reps <= 30) || !(val > 0)) return null;

  const paceSec = parsePaceSec(text) ?? fallbackPaceSec;

  // Durée d'un effort. Une distance n'est convertie que si l'on connaît l'allure :
  // envoyer une distance en pas de temps sans allure donnerait n'importe quoi.
  let workSec: number;
  if (unit === "min" || unit === "mn") workSec = val * 60;
  else if (unit === "s" || unit === '"') workSec = val;
  else if (unit === "km") { if (!paceSec) return null; workSec = val * paceSec; }
  else { if (!paceSec) return null; workSec = (val / 1000) * paceSec; }  // mètres
  workSec = Math.round(workSec);
  if (workSec < 15 || workSec > 30 * 60) return null;

  // Récupération : « récup 45 s », « récup 1 min 30 », « récup 2 min ». Une récup
  // décrite sans durée (« récup descente trottinée ») retombe sur une valeur sûre.
  let recSec = Math.min(180, Math.max(45, Math.round(workSec * 0.6)));
  const r = t.match(/r[ée]cup[^.]{0,24}?(\d{1,3})\s*(min|mn|s\b)(?:\s*(\d{1,2}))?/);
  if (r) {
    const n = Number(r[1]);
    recSec = /min|mn/.test(r[2]) ? n * 60 + (r[3] ? Number(r[3]) : 0) : n;
    recSec = Math.min(600, Math.max(15, recSec));
  }
  return { reps, workSec, recSec, paceSec, alt: parseAlternation(text) ?? undefined };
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
  for (let i = 1; i <= b.reps; i++) {
    if (b.alt && !hill) {
      // Over-under : on déroule l'alternance À L'INTÉRIEUR de la répétition. Un bloc
      // uniforme à l'allure la plus lente aurait supprimé tout l'intérêt du format.
      const cycles = Math.max(1, Math.round(b.workSec / (b.alt.aSec + b.alt.bSec)));
      for (let c = 1; c <= cycles; c++) {
        out.push(`- ${fmt(b.alt.aSec)} ${rangeAt(b.alt.aPaceSec)} Sous-seuil ${i}/${b.reps}`);
        out.push(`- ${fmt(b.alt.bSec)} ${rangeAt(b.alt.bPaceSec)} Au seuil ${i}/${b.reps}`);
      }
    } else {
      out.push(`- ${fmt(b.workSec)} ${range} Effort ${i}/${b.reps}`);
    }
    // Pas de récupération après la dernière : le retour au calme enchaîne.
    // La RÉCUP suit la même métrique que le reste de la séance. En FC au milieu de blocs
    // d'allure, elle recréait le mélange que `toutEnAllure` cherche à supprimer — et ce
    // sont justement les séances de qualité, où perdre la cible d'allure coûte le plus.
    if (i < b.reps) out.push(`- ${fmt(b.recSec)} ${recupPace ?? "Z1 HR"} Récup`);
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
const etapeBpm = (durMin: number, pl: PlageFc, label: string, max: number) =>
  `- ${label} ${Math.max(1, Math.round(durMin))}m ${plageEnPctMax(pl, max)}`;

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
  const bodyMin = (() => {
    const seg = (rawDetail || "").toLowerCase().split(/corps[^:]*:/)[1];
    if (!seg) return null;
    const head = seg.split(/→|\n/)[0];
    const h = head.match(/(\d+)\s*h\s*(\d{1,2})?/);
    const n = h ? Number(h[1]) * 60 + (h[2] ? Number(h[2]) : 0)
      : Number(head.match(/(\d{1,3})\s*min/)?.[1] ?? 0);
    return n >= 5 && n <= 300 ? n : null;
  })();

  if (/repos|rest/.test(s)) return null;
  if (/renfo|muscu|gainage|force|ppg/.test(s)) return null; // pas une course
  // MARCHE/COURSE (programme des débutants complets) : chaque bascule entre course et
  // marche est une étape que la montre annonce. Sans elle, le débutant recevait un footing
  // continu de la durée totale — exactement ce qu'il ne peut pas encore faire.
  if (/marche\/course/.test(s)) return etapesMarcheCourse(rawDetail ?? "");
  if (/vélo|velo|bike|cycl|home ?trainer|\bride\b/.test(s)) {
    // Vélo (cross-training) : tout piloté à la FRÉQUENCE CARDIAQUE (pas d'allure course à vélo).
    const main = Math.max(15, d - warm - cool);
    return [zoneStep(warm, 1, v, "Échauffement", null, true), zoneStep(main, 2, v, "Vélo endurance", null, true), zoneStep(cool, 1, v, "Retour au calme", null, true)].join("\n");
  }
  if (/récup|recup/.test(s)) {
    const main = bodyMin ?? Math.max(10, d - warm - cool);
    // Récupération : pilotée à la FRÉQUENCE CARDIAQUE, comme l'annonce son propre texte
    // (« Z1 très facile »). Y mettre une cible d'allure transformait une séance de
    // récupération en séance à chrono — exactement ce qu'elle ne doit pas être.
    if (fc) return [etapeBpm(warm, fc.recup, "Échauffement", maxFc), etapeBpm(main, fc.recup, "Récup", maxFc), etapeBpm(cool, fc.recup, "Retour au calme", maxFc)].join("\n");
    return [zoneStep(warm, 1, v, "Échauffement", null, true), zoneStep(main, 1, v, "Récup", null, true), zoneStep(cool, 1, v, "Retour au calme", null, true)].join("\n");
  }
  if (/long|endurance|footing|fond|easy/.test(s)) {
    const main = bodyMin ?? Math.max(15, d - warm - cool);
    // Footing et sortie longue : le corps à la FC quand on la connaît — l'endurance se règle
    // au cœur, pas au chrono ; l'allure prescrite reste dans la note de la séance.
    const corps = fc ? etapeBpm(main, fc.endurance, "Endurance facile", maxFc) : zoneStep(main, 2, v, "Endurance facile", p);
    return [echauffement("Échauffement", warm), corps, echauffement("Retour au calme", cool)].join("\n");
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
    const block = reps ? repSteps(reps, v, quality, hill, recupPace) : null;
    const main = Math.max(10, d - warm - cool);
    return [
      echauffement("Échauffement", warm),
      // Bloc continu : en CÔTE on pilote à la fréquence cardiaque, jamais à l'allure —
      // une allure au km ne veut rien dire en montée. Les répétitions le faisaient déjà,
      // le bloc continu, non : le drapeau `hill` ne lui était pas transmis.
      block ?? zoneStep(bodyMin ?? main, quality, v, quality === 5 ? "VMA" : quality === 3 ? "Seuil bas" : "Seuil", hill ? null : p, hill),
      echauffement("Retour au calme", cool),
    ].join("\n");
  }
  const main = Math.max(15, d - warm - cool);
  const corps = fc ? etapeBpm(main, fc.endurance, "Endurance facile", maxFc) : zoneStep(main, 2, v, "Endurance facile", p);
  return [echauffement("Échauffement", warm), corps, echauffement("Retour au calme", cool)].join("\n");
}

// Crée (en remplaçant l'éventuelle séance coach déjà présente) une séance dans le
// calendrier intervals.icu du client → synchronisée sur sa montre.
export async function pushIntervalsWorkout(opts: {
  athleteId: string; apiKey: string; userId: string;
  name: string; date: string; description: string; sport?: "Run" | "Ride";
}): Promise<{ ok: boolean; eventId?: number; error?: string; unchanged?: boolean; status?: number | null; coupure?: boolean }> {
  const { athleteId, apiKey, userId, name, date, description, sport } = opts;
  const extId = `rte-coach-${userId}-${date}`;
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
      if (same && staleH < 20) return { ok: true, eventId: same.id, unchanged: true };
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
    if (mine.length) {
      // ⚠️ Un DELETE refusé (429 compris) est une RÉPONSE, pas une exception : le `.catch`
      // seul ne le voyait pas. On ne recrée pas par-dessus une ancienne séance restée en
      // place : la montre en aurait deux (relecture du 02/12/2026).
      const suppr = await Promise.all(mine.map((e) =>
        fetchIntervals(`${BASE}/athlete/${athleteId}/events/${e.id}`, { method: "DELETE", headers: authHeader(apiKey) }).then((r) => r.status).catch(() => 0)));
      const rate = suppr.find((st) => !(st >= 200 && st < 300) && st !== 404);
      if (rate !== undefined) return { ok: false, error: `HTTP ${rate || "réseau"} à la suppression de l'ancienne séance`, status: rate || null, coupure: rate === 0 };
    }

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
}): Promise<{ ok: boolean; supprimees: number; error?: string; status?: number | null; coupure?: boolean }> {
  const { athleteId, apiKey, userId, date } = opts;
  const extId = `rte-coach-${userId}-${date}`;
  try {
    const res = await fetchIntervals(`${BASE}/athlete/${athleteId}/events?oldest=${date}&newest=${date}`, { headers: authHeader(apiKey) });
    if (!res.ok) return { ok: false, supprimees: 0, error: `HTTP ${res.status}`, status: res.status };
    // Corps illisible : une réponse reçue, donc avec son statut (pas une coupure).
    const existing = await res.json().catch(() => null);
    if (!Array.isArray(existing)) return { ok: false, supprimees: 0, error: "réponse inattendue", status: res.status };
    const miennes = (existing as { id: number; external_id?: string }[]).filter((e) => e.external_id === extId);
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
  const nom = nomSeanceMontre(isBike ? "🚴" : "🏃", title || type, objectiveRace, creneau);
  // L'objectif qui n'a pas tenu dans le nom reste lisible en tête de la description.
  const objectif = objectiveRace?.trim();
  const prepa = objectif && !nom.includes(`Prépa ${objectif}`) ? `Prépa ${objectif}` : "";
  const note = [prepa, title, detail].map((x) => (x || "").trim()).filter(Boolean).join(" · ").slice(0, 180);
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
