/**
 * LES SOURCES DE COURSES DONT ON COMPTE L'AUDIENCE (partenaires).
 *
 * Pourquoi : Pacevo a promis à Top Chrono (accord du 06/12/2026) un bilan début février 2027 :
 * combien de visites des fiches de LEURS courses, combien de clics vers LEUR site. Rien ne
 * comptait les clics sortants. Le compteur est générique : ajouter un partenaire, c'est
 * ajouter une ligne ci-dessous (préfixe de `races.source_id`, et l'hôte de son site si d'autres
 * courses du catalogue peuvent mener chez elle).
 *
 * ⚠️ AUCUNE DONNÉE PERSONNELLE. On compte par jour, par source et par course : ni adresse,
 * ni compte, ni empreinte, ni appareil (migration 055, table `race_source_stats`).
 *
 * Module PUR : aucune base, aucun secret. Il est importé par la fiche publique.
 */
import { lienTopChrono } from "@/lib/races/topchrono";
import { lienSasDepart } from "@/lib/races/sasdepart";
import { lienCourseTickRace, identifiantDeSource, estHoteTickRace } from "@/lib/races/tickrace";
import { PREFIXE_CHRONOMETRAGE, lienChronometrage, estHoteChronometrage } from "@/lib/races/chronometrageLien";

export type SourceSuivie = {
  /** Clé stockée en base : minuscules, chiffres, tirets (même contrainte que la migration 055). */
  cle: string;
  /** Nom affiché dans le bilan. */
  nom: string;
  /** Préfixe de `races.source_id`. */
  prefixe: string;
  /** La page de la course chez la source, lue dans `source_id` ; `null` si la source n'en donne pas. */
  lienSource: (sourceId: string) => string | null;
  /**
   * Son site, quand une course d'une AUTRE source peut y mener par son bouton d'inscription (TickRace et
   * Chronométrage.com complètent les liens d'inscription du catalogue). Absent : seul le préfixe compte.
   */
  hote?: (hostname: string) => boolean;
};

export const SOURCES_SUIVIES: readonly SourceSuivie[] = [
  { cle: "topchrono", nom: "Top Chrono", prefixe: "topchrono:", lienSource: lienTopChrono },
  { cle: "sasdepart", nom: "Sas Depart", prefixe: "sasdepart:", lienSource: lienSasDepart },
  // Accords du 14/12/2026. Leur bouton d'inscription mène chez eux, y compris sur une course d'une autre
  // source que leur synchro a complétée : elle compte alors pour eux (même règle que leur mention).
  { cle: "tickrace", nom: "TickRace", prefixe: "tickrace:",
    lienSource: (id) => lienCourseTickRace(identifiantDeSource(id)), hote: estHoteTickRace },
  { cle: "chronometrage", nom: "Chronométrage.com", prefixe: PREFIXE_CHRONOMETRAGE,
    lienSource: (id) => lienChronometrage(id), hote: estHoteChronometrage },
  // ⚠️ PAS HelloAsso : leur condition impose un lien DIRECT vers la page d'inscription
  // (`InscriptionHelloAsso`), donc ses clics ne passeraient pas par le compteur. Compter ses
  // vues sans ses clics donnerait un bilan trompeur (« 0 clic »).
];

/** Même contrainte que le `check` de la migration 055. */
export const CLE_SOURCE = /^[a-z0-9-]{2,30}$/;

/** La source suivie d'une course, ou `null` (course d'une source non partenaire : rien n'est compté). */
export function sourceSuivie(sourceId: unknown): SourceSuivie | null {
  if (typeof sourceId !== "string") return null;
  return SOURCES_SUIVIES.find((s) => sourceId.startsWith(s.prefixe)) ?? null;
}

/** La source suivie dont le SITE est celui de cette adresse (http/https), ou `null`. */
export function sourceDuLien(url: unknown): SourceSuivie | null {
  if (typeof url !== "string") return null;
  let u: URL;
  try { u = new URL(url.trim()); } catch { return null; }
  if (u.protocol !== "https:" && u.protocol !== "http:") return null;
  return SOURCES_SUIVIES.find((s) => s.hote?.(u.hostname)) ?? null;
}

/**
 * La source à qui compter une fiche et ses clics : celle de `source_id` d'abord, sinon celle chez qui
 * mène le bouton d'inscription AFFICHÉ (`lienInscription`). Une seule règle pour la vue et le clic.
 */
export function sourceDeLaCourse(sourceId: unknown, urlInscription: unknown): SourceSuivie | null {
  return sourceSuivie(sourceId) ?? sourceDuLien(urlInscription);
}

export const NOM_SOURCE: Record<string, string> = Object.fromEntries(SOURCES_SUIVIES.map((s) => [s.cle, s.nom]));

/** Les deux liens sortants comptés : le bouton d'inscription et la mention « Source : … ». */
export type LienSortant = "inscription" | "source";
export const estLienSortant = (v: unknown): v is LienSortant => v === "inscription" || v === "source";

/** Identifiant de course : un UUID, rien d'autre (jamais une adresse). */
export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Le lien interne qui compte le clic puis redirige. Il ne porte QUE l'identifiant de la course
 * et le type de lien : la destination est relue en base par `/api/courses/sortie`.
 */
export function lienSortie(raceId: string, lien: LienSortant): string {
  return `/api/courses/sortie?race=${encodeURIComponent(raceId)}&lien=${lien}`;
}

// ── Bilan ───────────────────────────────────────────────────────────────────────

export type LigneStat = { day: string; source: string; race_id: string; views: number; clicks: number };
export type BilanMois = { source: string; nom: string; mois: string; vues: number; clics: number; courses: number };

/**
 * Par source et par mois (AAAA-MM) : vues, clics, et nombre de courses distinctes comptées (une ligne
 * n'existe qu'après un incrément).
 * Trié par source puis mois décroissant.
 */
export function agregerParMois(lignes: LigneStat[]): BilanMois[] {
  const acc = new Map<string, { source: string; mois: string; vues: number; clics: number; courses: Set<string> }>();
  for (const l of lignes) {
    const mois = String(l.day ?? "").slice(0, 7);
    if (!/^\d{4}-\d{2}$/.test(mois) || !l.source) continue;
    const k = `${l.source}|${mois}`;
    const a = acc.get(k) ?? { source: l.source, mois, vues: 0, clics: 0, courses: new Set<string>() };
    const v = Math.max(0, Number(l.views) || 0);
    const c = Math.max(0, Number(l.clicks) || 0);
    a.vues += v;
    a.clics += c;
    a.courses.add(String(l.race_id));
    acc.set(k, a);
  }
  return [...acc.values()]
    .map((a) => ({ source: a.source, nom: NOM_SOURCE[a.source] ?? a.source, mois: a.mois, vues: a.vues, clics: a.clics, courses: a.courses.size }))
    .sort((x, y) => x.source.localeCompare(y.source) || y.mois.localeCompare(x.mois));
}
