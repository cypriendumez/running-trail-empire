/**
 * VUE ET CLIC D'UNE FICHE COURSE : compter, et rien d'autre (routes `POST /api/courses/vue` et
 * `POST /api/courses/clic`, appelées par la balise de `CompteurVueSource`).
 *
 * ⚠️ LE COMPTEUR NE TOUCHE JAMAIS À LA NAVIGATION. Le bouton « S'inscrire » de la fiche garde son `href`
 * DIRECT vers le site d'inscription : la balise part à côté. Une base en panne, un client admin qui lève,
 * une route qui tombe : l'inscription n'en sait rien. Mais rien n'est tu : chaque échec va dans
 * `error_logs` (`journaliser`), passager ou refus décidé par `estErreurTransitoire(erreur, statut)`.
 *
 * ⚠️ ON NE COMPTE QUE CE QUE LA FICHE NOMME : la source créditée est celle dont la mention est affichée
 * (`mentionsDeLaCourse`), et un clic ne compte que si le bouton mène sur SON site (`clicVersLaSource`).
 * La source et la destination sont relues en base : le corps de la balise ne porte que la course.
 *
 * Logique séparée des routes pour être testée sans base ni réseau (dépendances injectées).
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { lienInscription } from "@/lib/races/liensCourse";
import { estRobot } from "@/lib/visites/empreinte";
import { ligneChronometrageExclue } from "@/lib/races/chronometrageLien";
import { ligneNextrunExclue } from "@/lib/races/nextrunLien";
import { estErreurTransitoire } from "@/lib/cron/transitoire";
import { causeStable } from "@/lib/journal/echecServeur";
import { mentionsDeLaCourse, sourceCreditee, clicVersLaSource, UUID, type SourceSuivie } from "@/lib/races/sourcesSuivies";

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

/** Développement local et aperçus Vercel (`*.vercel.app`) : jamais comptés, seul pacevo.fr compte. */
export const estLocal = (hote: string) =>
  /^(localhost|127\.0\.0\.1)(:|$)/.test(hote) || /(^|\.)vercel\.app(:\d+)?$/i.test(hote);

type Entetes = { get(nom: string): string | null };
type Journal = (message: string, meta?: Record<string, unknown>) => Promise<unknown>;

/** L'adresse du bouton d'inscription, recalculée depuis la ligne en base ; `null` si la course n'en a pas. */
export function destinationInscription(c: LigneCourseSortie): string | null {
  const brut = lienInscription(c, c)?.url ?? null;
  // Une adresse web absolue en http(s), rien d'autre (ni `javascript:`, ni chemin relatif).
  if (!brut) return null;
  try {
    const u = new URL(brut);
    return u.protocol === "https:" || u.protocol === "http:" ? u.toString() : null;
  } catch { return null; }
}

/** Rattrape une exception d'une dépendance, la journalise, et rend `defaut`. */
async function sansPanne<T>(f: () => Promise<T>, defaut: T, journaliser: Journal, quoi: string): Promise<T> {
  try { return await f(); } catch (e) {
    try { await journaliser(`${quoi} : ${causeStable(e)}`); } catch { /* le journal ne fait rien tomber */ }
    return defaut;
  }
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
  /** Liste d'exclusion NextRun (tests) ; par défaut `NEXTRUN_EXCLUES`. */
  exclusNextrun?: readonly string[];
};

export type ResultatVue = { compte: boolean; raison: string };

/**
 * Une balise (vue de la fiche, ou clic sur son bouton d'inscription) : ne lève JAMAIS (la route répond
 * toujours 204). La course est relue en base ; la règle est celle de la fiche (`sourceDeLaLigne`) ; un
 * clic ne compte que si la destination du bouton est le site de la source créditée.
 */
export async function traiterBalise(type: "vue" | "clic", brut: string, entetes: Entetes, deps: DependancesVue): Promise<ResultatVue> {
  const quoi = type === "vue" ? "Vue" : "Clic";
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

  // Dans le doute (session illisible), on ne compte pas : l'éditeur gonflerait le bilan.
  if (await sansPanne(deps.estEditeur, true, deps.journaliser, `${quoi} : session illisible`)) return non("éditeur");

  const lu = await sansPanne(() => deps.lireCourse(race), { data: null, error: { message: "lecture en exception" }, status: null } as LectureCourse,
    deps.journaliser, `${quoi} : lecture en exception`);
  if (lu.error) {
    await sansPanne(() => deps.journaliser(`${quoi} : course illisible (${causeLecture(lu)})`, { statut: lu.status ?? null }), null, deps.journaliser, `${quoi} : journal`);
    return non("course illisible");
  }
  const course = lu.data;
  if (!course) return non("course inconnue");
  // Course retirée à la demande de Chronométrage.com : ni vue, ni clic.
  if (ligneChronometrageExclue(course, deps.exclues)) return non("course exclue");
  // Course retirée à la demande de NextRun : ni vue, ni clic non plus.
  if (ligneNextrunExclue(course, deps.exclusNextrun)) return non("course exclue");
  const source = sourceDeLaLigne(course);
  if (!source) return non("aucune mention");
  if (type === "clic" && !clicVersLaSource(source, destinationInscription(course))) return non("hors du site de la source");
  const r = await sansPanne(() => deps.compter(source.cle, course.id), false, deps.journaliser, `${quoi} : comptage en exception`);
  return r === false ? non("comptage échoué") : { compte: true, raison: source.cle };
}

export const traiterVue = (brut: string, entetes: Entetes, deps: DependancesVue) => traiterBalise("vue", brut, entetes, deps);
export const traiterClic = (brut: string, entetes: Entetes, deps: DependancesVue) => traiterBalise("clic", brut, entetes, deps);
