/**
 * CLIC SORTANT ET VUE D'UNE FICHE COURSE : compter, puis (clic) rediriger vers l'adresse OFFICIELLE lue en base.
 *
 * ⚠️ PAS DE REDIRECTION OUVERTE. La requête ne porte que l'identifiant de la course (UUID), le
 * TYPE de lien (`inscription` ou `source`) et, facultatif, le slug de la fiche (validé, chemin interne
 * `/courses/<slug>`). L'adresse de destination est recalculée ici depuis la ligne de `races`, par les
 * mêmes fonctions que la fiche (`lienInscription`, lien de la source). Un paramètre `url=` est ignoré.
 *
 * ⚠️ UNE PANNE NE BLOQUE JAMAIS LE COUREUR, ET N'EST JAMAIS TUE. Course illisible, introuvable ou sans
 * lien : retour sur la fiche (`/courses/<slug>`) ou sur `/courses`, jamais une page d'erreur JSON. Chaque
 * échec va dans `error_logs` (`journaliser`), passager ou refus décidé par `estErreurTransitoire`.
 *
 * ⚠️ ON NE COMPTE QUE CE QUE LA FICHE NOMME : la source créditée est celle dont la mention est affichée
 * (`mentionsDeLaCourse`), et un clic ne compte que s'il mène sur SON site (`clicVersLaSource`).
 *
 * Logique séparée des routes pour être testée sans base ni réseau (dépendances injectées).
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { lienInscription } from "@/lib/races/liensCourse";
import { estRobot } from "@/lib/visites/empreinte";
import { ligneChronometrageExclue } from "@/lib/races/chronometrageLien";
import { estErreurTransitoire } from "@/lib/cron/transitoire";
import { causeStable } from "@/lib/journal/echecServeur";
import {
  estLienSortant, sourceSuivie, mentionsDeLaCourse, sourceCreditee, clicVersLaSource, slugFicheValide, UUID,
  type LienSortant, type SourceSuivie,
} from "@/lib/races/sourcesSuivies";

export type LigneCourseSortie = {
  id: string;
  name?: string | null;
  city?: string | null;
  registration_url?: string | null;
  inscription_url?: string | null;
  site_officiel?: string | null;
  source_id?: string | null;
  source_date_maj?: string | null;
};

/** Les colonnes lues pour décider de la source et de la destination (vue ET clic). */
export const CHAMPS_SORTIE = "id,name,city,registration_url";
/** Migration 032 : lues seulement si elles existent (même repli que la fiche). */
export const CHAMPS_SORTIE_032 = ",inscription_url,site_officiel,source_id,source_date_maj";

/** Une lecture telle que la rend PostgREST : la ligne, l'erreur, et le STATUT HTTP (passager ou refus). */
export type LectureCourse = { data: LigneCourseSortie | null; error: unknown; status?: number | null };

/** Lit la course (colonnes 032 si elles existent). Ne lève pas : une exception devient `error`. */
export async function lireLigneCourse(admin: SupabaseClient | null, id: string): Promise<LectureCourse> {
  if (!admin) return { data: null, error: { message: "client admin indisponible" }, status: null };
  try {
    const complet = await admin.from("races").select(CHAMPS_SORTIE + CHAMPS_SORTIE_032).eq("id", id).maybeSingle();
    const r = complet.error?.code === "42703"
      ? await admin.from("races").select(CHAMPS_SORTIE).eq("id", id).maybeSingle()
      : complet;
    return { data: (r.data as LigneCourseSortie | null) ?? null, error: r.error ?? null, status: r.status ?? null };
  } catch (e) {
    return { data: null, error: e, status: null };
  }
}

/** La source à créditer de cette ligne : la même règle que la fiche (mentions affichées, bouton). */
export const sourceDeLaLigne = (c: LigneCourseSortie): SourceSuivie | null =>
  sourceCreditee(mentionsDeLaCourse(c), lienInscription(c, c)?.url);

/** Le message d'une lecture ratée, avec sa nature (passager ou refus) : jamais l'identifiant de la course. */
function causeLecture(lu: LectureCourse): string {
  const err = (lu.error ?? {}) as { message?: string | null; code?: string | null };
  return `${estErreurTransitoire(err, lu.status) ? "passager" : "refus"} : ${causeStable(lu.error)}`;
}

const estLocal = (hote: string) => /^(localhost|127\.0\.0\.1)(:|$)/.test(hote);

type Entetes = { get(nom: string): string | null };
type Journal = (message: string, meta?: Record<string, unknown>) => Promise<unknown>;

export type DependancesSortie = {
  /** La course ; ne lève pas en principe (une exception est tout de même rattrapée et journalisée). */
  lireCourse: (id: string) => Promise<LectureCourse>;
  /** Incrémente le compteur ; rend `false` si l'incrément a échoué (déjà journalisé par `compterSource`). */
  compter: (source: string, raceId: string) => Promise<unknown>;
  /** L'éditeur connecté ne se compte pas lui-même. Absent : personne n'est exclu. */
  estEditeur?: () => Promise<boolean>;
  /** Écrit l'échec dans `error_logs` (source « compteur-sources »), sans donnée personnelle. */
  journaliser: Journal;
  /** Courses retirées à la demande de Chronométrage.com ; par défaut `CHRONOMETRAGE_EXCLUES` (tests). */
  exclues?: readonly string[];
};

export type ReponseSortie =
  | { statut: 302; destination: string; compte: boolean; interne: boolean }
  | { statut: 400; message: string };

/** La destination d'un lien, recalculée depuis la ligne en base ; `null` si la course n'en a pas. */
export function destinationSortie(c: LigneCourseSortie, lien: LienSortant): string | null {
  const brut = lien === "source"
    ? (() => { const s = sourceSuivie(c.source_id); return s && c.source_id ? s.lienSource(c.source_id) : null; })()
    : lienInscription(c, c)?.url ?? null;
  // Dernier verrou : une adresse web absolue en http(s), rien d'autre (ni `javascript:`, ni chemin relatif).
  if (!brut) return null;
  try {
    const u = new URL(brut);
    return u.protocol === "https:" || u.protocol === "http:" ? u.toString() : null;
  } catch { return null; }
}

/** Le retour du coureur sur pacevo.fr : la fiche si son slug est valide pour cette course, sinon `/courses`. */
export function repliSortie(slug: unknown, raceId: string): string {
  return slugFicheValide(slug, raceId) ? `/courses/${slug}` : "/courses";
}

/** Rattrape une exception d'une dépendance, la journalise, et rend `defaut`. */
async function sansPanne<T>(f: () => Promise<T>, defaut: T, journaliser: Journal, quoi: string): Promise<T> {
  try { return await f(); } catch (e) {
    try { await journaliser(`${quoi} : ${causeStable(e)}`); } catch { /* le journal ne fait rien tomber */ }
    return defaut;
  }
}

export async function traiterSortie(params: URLSearchParams, entetes: Entetes, deps: DependancesSortie): Promise<ReponseSortie> {
  const race = params.get("race") ?? "";
  const lienDemande = params.get("lien") ?? "inscription";
  if (!UUID.test(race) || !estLienSortant(lienDemande)) return { statut: 400, message: "Lien invalide." };
  const id = race.toLowerCase();
  const repli = (vers: string): ReponseSortie => ({ statut: 302, destination: vers, compte: false, interne: true });
  const versFiche = repliSortie(params.get("slug"), id);

  const lu = await sansPanne(() => deps.lireCourse(id), { data: null, error: { message: "lecture en exception" }, status: null } as LectureCourse,
    deps.journaliser, "Sortie : lecture en exception");
  if (lu.error) {
    await sansPanne(() => deps.journaliser(`Sortie : course illisible (${causeLecture(lu)})`, { statut: lu.status ?? null }), null, deps.journaliser, "Sortie : journal");
    return repli(versFiche);
  }
  const course = lu.data;
  if (!course) return repli(versFiche);
  // Course retirée à la demande de Chronométrage.com : ni comptée, ni proposée.
  if (ligneChronometrageExclue(course, deps.exclues)) return repli("/courses");

  const destination = destinationSortie(course, lienDemande);
  if (!destination) return repli(versFiche);

  const source = sourceDeLaLigne(course);
  let compte = false;
  if (clicVersLaSource(source, destination) && !estRobot(entetes.get("user-agent")) && !estLocal(entetes.get("host") ?? "")) {
    // Dans le doute (session illisible), on ne compte pas : un clic de l'éditeur gonflerait le bilan.
    const editeur = deps.estEditeur
      ? await sansPanne(deps.estEditeur, true, deps.journaliser, "Sortie : session illisible")
      : false;
    if (!editeur) {
      const r = await sansPanne(() => deps.compter(source!.cle, course.id), false, deps.journaliser, "Sortie : comptage en exception");
      compte = r !== false;
    }
  }
  return { statut: 302, destination, compte, interne: false };
}

// ── Vue d'une fiche ─────────────────────────────────────────────────────────────

/** Taille maximale du corps de la balise (`{"race":"<uuid>"}`). */
export const CORPS_VUE_MAX = 512;

export type DependancesVue = {
  lireCourse: (id: string) => Promise<LectureCourse>;
  compter: (source: string, raceId: string) => Promise<unknown>;
  estEditeur: () => Promise<boolean>;
  journaliser: Journal;
  exclues?: readonly string[];
};

export type ResultatVue = { compte: boolean; raison: string };

/**
 * La balise de vue (`CompteurVueSource`) : ne lève JAMAIS (la route répond toujours 204). La source n'est
 * pas crue sur parole : la course est relue en base, et la règle est celle de la fiche (`sourceDeLaLigne`).
 */
export async function traiterVue(brut: string, entetes: Entetes, deps: DependancesVue): Promise<ResultatVue> {
  const non = (raison: string): ResultatVue => ({ compte: false, raison });
  if (typeof brut !== "string" || brut.length > CORPS_VUE_MAX) return non("corps trop long");
  if (estRobot(entetes.get("user-agent"))) return non("robot");
  if (estLocal(entetes.get("host") ?? "")) return non("local");
  let race = "";
  try {
    const body = (JSON.parse(brut || "{}") ?? {}) as Record<string, unknown>;
    race = typeof body.race === "string" ? body.race.toLowerCase() : "";
  } catch { return non("corps illisible"); }
  if (!UUID.test(race)) return non("identifiant invalide");

  if (await sansPanne(deps.estEditeur, true, deps.journaliser, "Vue : session illisible")) return non("éditeur");

  const lu = await sansPanne(() => deps.lireCourse(race), { data: null, error: { message: "lecture en exception" }, status: null } as LectureCourse,
    deps.journaliser, "Vue : lecture en exception");
  if (lu.error) {
    await sansPanne(() => deps.journaliser(`Vue : course illisible (${causeLecture(lu)})`, { statut: lu.status ?? null }), null, deps.journaliser, "Vue : journal");
    return non("course illisible");
  }
  const course = lu.data;
  if (!course) return non("course inconnue");
  if (ligneChronometrageExclue(course, deps.exclues)) return non("course exclue");
  const source = sourceDeLaLigne(course);
  if (!source) return non("aucune mention");
  const r = await sansPanne(() => deps.compter(source.cle, course.id), false, deps.journaliser, "Vue : comptage en exception");
  return r === false ? non("comptage échoué") : { compte: true, raison: source.cle };
}
