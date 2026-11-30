/**
 * MISE À JOUR QUOTIDIENNE DES COURSES SAS DEPART (accord écrit du 30/11/2026, CC BY 4.0).
 *
 * Conditions de l'accord tenues ici :
 *   - chaque page est relue AU PLUS UNE FOIS PAR JOUR, lentement (une page toutes les ~4 s), par
 *     PacevoBot qui respecte robots.txt (`lirePoliment`) ;
 *   - mêmes règles de tri que l'import (`sasdepartReleve`) : annuaires écartés, dates estimées gardées.
 *
 * ⚠️ PRUDENTE PAR CONCEPTION (double relecture du 01/12/2026, deux ÉCHOUE sur la 1re version, qui
 * réécrivait chaque jour nom, ville, date et liens de 4 700 courses) :
 *   - AJOUTE les courses nouvelles (absentes du catalogue, par source ou par date + lieu + distance) ;
 *   - sur une course DÉJÀ reprise, ne change que :
 *       · JAMAIS sa date (2e double relecture, 01/12/2026) : `races-liens` et la veille la corrigent
 *         d'après la page de l'organisateur sans toucher `date_confirmee`, et `races-maintenance`
 *         reporte les courses passées ; suivre Sas Depart aurait créé des allers-retours et pu
 *         déplacer l'historique d'un coureur. La date d'une course reprise vit sa vie chez nous ;
 *       · ses LIENS d'inscription, colonne par colonne, et seulement s'ils MANQUENT — jamais
 *         remplacés, jamais effacés (la veille, finishers, HelloAsso en posent aussi) ;
 *       · la date du relevé (`source_date_maj`), en une seule écriture par page : elle alimente la
 *         mention « relevé du … » exigée par l'accord.
 *     Nom, ville, type, distance, dénivelé, position : JAMAIS (corrections à la main, @Dossard).
 *   - RETIRE une course À VENIR disparue de la page, seulement si :
 *       · la page a été lue à au moins 80 % de ses courses connues (sinon elle a changé de forme) ;
 *       · il y a au plus 3 disparitions sur la page ce jour-là (au-delà : rien, journalisé) ;
 *       · aucun coureur ne s'en sert : favori, plan, séance, résultat (par identifiant) ET objectif
 *         ou course prévue (par NOM + DATE : `race_objective`, `planned_race` ne gardent pas l'id).
 * Les courses passées ne sont jamais retirées (historique des coureurs).
 * ⚠️ UNE PAGE DÉJÀ RELUE AUJOURD'HUI N'EST PAS RELUE (`source_date_maj` du jour) : « au plus une fois
 * par jour » tient même si le job est relancé à la main dans GitHub.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { lirePoliment } from "./lecturePolie";
import { releverPage, lignesSasDepart, type Ecarts } from "./sasdepartReleve";
import { estErreurTransitoire } from "@/lib/cron/transitoire";

export const SEUIL_LECTURE = 0.8;
export const MAX_RETRAITS_PAR_PAGE = 3;

export type BilanPage = { page: string; lues: number; ajoutees: number; misesAJour: number; retirees: number; gardees: number;
  ecarts?: Ecarts; erreur?: string; passager?: boolean; retraitSuspendu?: boolean; dejaLue?: boolean };

const norme = (s: unknown) => String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");
const cleLieu = (d: unknown, c: unknown, k: unknown) => `${d}|${norme(c)}|${Math.round(Number(k))}`;
const cleNom = (d: unknown, dep: unknown, n: unknown) => `${d}|${norme(dep)}|${norme(n).replace(/\d{4}$/, "")}`;
const cleObjectif = (n: unknown, d: unknown) => `${norme(n)}|${String(d ?? "").slice(0, 10)}`;

/** Centre de la commune (API Géo de l'État, Licence Ouverte), `null` si introuvable : jamais inventé. */
export async function centreCommune(ville: string, codeDep: string, f: typeof fetch = fetch): Promise<{ latitude: number; longitude: number } | null> {
  try {
    const r = await f(`https://geo.api.gouv.fr/communes?nom=${encodeURIComponent(ville)}&codeDepartement=${codeDep}&fields=nom,centre&limit=5`,
      { signal: AbortSignal.timeout(8000) });
    if (!r.ok) return null;
    const cs = (await r.json()) as { nom: string; centre?: { coordinates?: [number, number] } }[];
    const co = cs.find((x) => norme(x.nom) === norme(ville))?.centre?.coordinates;
    return co ? { latitude: co[1], longitude: co[0] } : null;
  } catch { return null; }
}

/** Lots de 100 identifiants : une liste trop longue dépasse la longueur d'adresse acceptée par PostgREST. */
export const LOT = 100;
const lots = <T,>(xs: T[]) => Array.from({ length: Math.ceil(xs.length / LOT) }, (_, i) => xs.slice(i * LOT, (i + 1) * LOT));
/** PostgREST plafonne une réponse à 1 000 lignes, SANS erreur : on lit page par page. */
export const PAGE_LECTURE = 1000;

type Existante = { id: string; source_id: string; date: string | null; name: string | null; registration_url: string | null;
  inscription_url: string | null; source_date_maj: string | null };

/**
 * Les courses dont un coureur se sert, parmi `courses` : par identifiant (plans, séances, résultats,
 * favoris) et par nom + date (objectif, courses prévues). `null` si une lecture échoue : dans le doute,
 * l'appelant ne retire ni ne modifie rien.
 */
export async function coursesUtilisees(admin: SupabaseClient, courses: Pick<Existante, "id" | "name" | "date">[]): Promise<Set<string> | null> {
  const utilisees = new Set<string>();
  if (!courses.length) return utilisees;
  for (const ids of lots(courses.map((c) => c.id))) {
    for (const table of ["training_plans", "ghost_runner_sessions", "race_results"]) {
      const { data, error } = await admin.from(table).select("race_id").in("race_id", ids);
      if (error) return null;
      for (const r of data ?? []) utilisees.add(String((r as { race_id: unknown }).race_id));
    }
    const { data: favoris, error: eFav } = await admin.from("notifications").select("data").eq("type", "race_favori").in("data->>raceId", ids);
    if (eFav) return null;
    for (const r of favoris ?? []) utilisees.add(String((r as { data?: { raceId?: unknown } }).data?.raceId));
  }
  const visees = new Set<string>();
  for (let de = 0; ; de += PAGE_LECTURE) {
    const { data: objectifs, error: eObj } = await admin.from("notifications").select("id, data")
      .in("type", ["race_objective", "planned_race"]).order("id").range(de, de + PAGE_LECTURE - 1);
    if (eObj) return null;
    for (const r of objectifs ?? []) {
      const d = (r as { data?: Record<string, unknown> }).data ?? {};
      visees.add(cleObjectif(d.race ?? d.name, d.raceDate ?? d.date));
    }
    if (!objectifs || objectifs.length < PAGE_LECTURE) break;
  }
  for (const c of courses) if (visees.has(cleObjectif(c.name, c.date))) utilisees.add(c.id);
  return utilisees;
}

/** Lecture d'une page : identifiée, robots.txt respecté, et jamais plus de 20 s. */
const lireDefaut = (url: string) => lirePoliment(url, { signal: AbortSignal.timeout(20_000) });

/** Un passage sur UNE page départementale. N'écrit rien si la page n'a pas pu être lue. */
export async function synchroniserPage(admin: SupabaseClient, page: string, aujourdhui: string, maintenant: string,
  lire: (url: string) => Promise<Response | null> = lireDefaut, geo: typeof centreCommune = centreCommune,
  limite = Number.POSITIVE_INFINITY): Promise<BilanPage> {
  const bilan: BilanPage = { page, lues: 0, ajoutees: 0, misesAJour: 0, retirees: 0, gardees: 0 };
  const url = `https://sasdepart.fr/calendrier/${page}/`;
  {
    const { data: deja, error, status } = await admin.from("races").select("id").like("source_id", `sasdepart:calendrier/${page}/#%`)
      .eq("source_date_maj", maintenant.slice(0, 10)).limit(1);
    if (error) return { ...bilan, erreur: `catalogue illisible : ${error.message}`, passager: estErreurTransitoire(error, status) };
    if (deja?.length) return { ...bilan, dejaLue: true };
  }
  let html: string;
  try {
    const r = await lire(url);
    if (!r) return { ...bilan, erreur: "lecture refusée (robots.txt ou liste d'opposition)" };
    if (!r.ok) return { ...bilan, erreur: `réponse ${r.status}`, passager: estErreurTransitoire(null, r.status) };
    html = await r.text();
  } catch (e) {
    const m = e instanceof Error ? e.message : String(e);
    return { ...bilan, erreur: m, passager: estErreurTransitoire(m) };
  }
  const { courses, ecarts } = releverPage(page, html);
  bilan.ecarts = ecarts;
  const lignes = courses.flatMap((c) => lignesSasDepart(page, c, maintenant)).filter((l) => String(l.date) >= aujourdhui);
  bilan.lues = lignes.length;
  if (!lignes.length && !html.includes('<tr id="course-')) return { ...bilan, erreur: "page sans tableau de courses : forme changée ?" };

  const departement = lignes[0]?.department ?? null;
  const prefixe = `sasdepart:calendrier/${page}/#`;
  const COLS = "id, source_id, date, name, registration_url, inscription_url, source_date_maj";
  const { data: dePage, error: e1, status: s1 } = await admin.from("races").select(COLS).like("source_id", `${prefixe}%`);
  if (e1) return { ...bilan, erreur: `catalogue illisible : ${e1.message}`, passager: estErreurTransitoire(e1, s1) };
  const fiches = lignes.map((l) => String(l.source_id)).filter((s) => !s.startsWith(prefixe));
  let deFiches: Existante[] = [];
  for (const ids of lots(fiches)) {
    const { data, error: e2, status: s2 } = await admin.from("races").select(COLS).in("source_id", ids);
    if (e2) return { ...bilan, erreur: `catalogue illisible : ${e2.message}`, passager: estErreurTransitoire(e2, s2) };
    deFiches = deFiches.concat((data ?? []) as Existante[]);
  }
  const existantes = [...((dePage ?? []) as Existante[]), ...deFiches];
  const parSource = new Map(existantes.map((r) => [String(r.source_id), r]));

  // Doublons avec le reste du catalogue (autres sources) : même date + ville + distance, ou date + département + nom.
  const cles = new Set<string>(); const noms = new Set<string>();
  if (departement) {
    const { data: autres, error: e3, status: s3 } = await admin.from("races").select("source_id, date, city, distance_km, department, name")
      .eq("department", departement).gte("date", aujourdhui).not("source_id", "like", "sasdepart:%");
    if (e3) return { ...bilan, erreur: `catalogue illisible : ${e3.message}`, passager: estErreurTransitoire(e3, s3) };
    for (const r of autres ?? []) { cles.add(cleLieu(r.date, r.city, r.distance_km)); noms.add(cleNom(r.date, r.department, r.name)); }
  }

  // 1. Ajouts.
  const nouvelles = lignes.filter((l) => !parSource.has(String(l.source_id))
    && !cles.has(cleLieu(l.date, l.city, l.distance_km)) && !noms.has(cleNom(l.date, l.department, l.name)));
  if (nouvelles.length) {
    const code = /-(\d{2,3}|2a|2b)$/i.exec(page)?.[1]?.toUpperCase() ?? "";
    const cache = new Map<string, Awaited<ReturnType<typeof centreCommune>>>();
    for (const l of nouvelles) {
      const k = norme(l.city);
      // Passé le budget de temps de l'appel : la position reste inconnue (jamais inventée) plutôt
      // que de dépasser maxDuration et de laisser la page à moitié écrite.
      if (!cache.has(k)) cache.set(k, Date.now() < limite ? await geo(String(l.city), code) : null);
      const pos = cache.get(k);
      l.latitude = pos?.latitude ?? null; l.longitude = pos?.longitude ?? null;
    }
    const { error, status } = await admin.from("races").insert(nouvelles);
    if (error) return { ...bilan, erreur: `ajout refusé : ${error.message}`, passager: estErreurTransitoire(error, status) };
    bilan.ajoutees = nouvelles.length;
  }

  // 2. Liens manquants seulement, colonne par colonne. JAMAIS la date (voir l'en-tête).
  const presentes: string[] = [];
  for (const l of lignes) {
    const deja = parSource.get(String(l.source_id));
    if (!deja) continue;
    presentes.push(deja.id);
    const maj: Record<string, unknown> = {};
    if (!deja.registration_url && l.registration_url) maj.registration_url = l.registration_url;
    if (!deja.inscription_url && l.inscription_url) maj.inscription_url = l.inscription_url;
    if (!Object.keys(maj).length) continue;
    const { error, status } = await admin.from("races").update(maj).eq("id", deja.id);
    if (error) return { ...bilan, erreur: `mise à jour refusée : ${error.message}`, passager: estErreurTransitoire(error, status) };
    bilan.misesAJour++;
  }
  for (const ids of lots(presentes)) {
    const { error, status } = await admin.from("races").update({ source_maj_at: maintenant, source_date_maj: maintenant.slice(0, 10) }).in("id", ids);
    if (error) return { ...bilan, erreur: `date du relevé non écrite : ${error.message}`, passager: estErreurTransitoire(error, status) };
  }

  // 3. Retraits, sous garde. Ce dont les coureurs se servent n'est jamais retiré.
  const aVenir = existantes.filter((r) => (r.date ?? "") >= aujourdhui);
  const voulues = new Set(lignes.map((l) => String(l.source_id)));
  const connues = aVenir.filter((r) => r.source_id.startsWith(prefixe));
  const disparues = connues.filter((r) => !voulues.has(r.source_id));
  if (!disparues.length) return bilan;
  const luesPage = lignes.filter((l) => String(l.source_id).startsWith(prefixe) && parSource.has(String(l.source_id))).length;
  if (luesPage < connues.length * SEUIL_LECTURE) {
    return { ...bilan, retraitSuspendu: true, erreur: `page ${page} : ${luesPage} courses retrouvées sur ${connues.length} connues, aucun retrait` };
  }
  const utilisees = await coursesUtilisees(admin, disparues);
  if (!utilisees) return { ...bilan, retraitSuspendu: true, erreur: "références des coureurs illisibles : aucun retrait" };
  const aRetirer = disparues.filter((r) => !utilisees.has(r.id));
  bilan.gardees = disparues.length - aRetirer.length;
  if (aRetirer.length > MAX_RETRAITS_PAR_PAGE) {
    return { ...bilan, retraitSuspendu: true, erreur: `page ${page} : ${aRetirer.length} courses disparues d'un coup (plafond ${MAX_RETRAITS_PAR_PAGE}), aucun retrait` };
  }
  if (aRetirer.length) {
    const { error, status } = await admin.from("races").delete().in("id", aRetirer.map((r) => r.id)); // ≤ MAX_RETRAITS_PAR_PAGE
    if (error) return { ...bilan, erreur: `retrait refusé : ${error.message}`, passager: estErreurTransitoire(error, status) };
    bilan.retirees = aRetirer.length;
  }
  return bilan;
}
