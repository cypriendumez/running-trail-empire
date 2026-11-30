/**
 * MISE À JOUR QUOTIDIENNE DES COURSES SAS DEPART (accord écrit du 30/11/2026, CC BY 4.0).
 *
 * Conditions de l'accord tenues ici :
 *   - chaque page est relue AU PLUS UNE FOIS PAR JOUR, lentement (une page toutes les ~4 s), par
 *     PacevoBot qui respecte robots.txt (`lirePoliment`) ;
 *   - mêmes règles de tri que l'import (`sasdepartReleve`) : annuaires écartés, dates estimées gardées.
 *
 * Ce que fait un passage sur une page :
 *   - AJOUTE les courses nouvelles (absentes du catalogue, par source ou par date + lieu + distance) ;
 *   - MET À JOUR les courses déjà reprises, sur `CHAMPS_SASDEPART` seulement (une correction faite à la
 *     main sur le type, le dénivelé, la position… n'est jamais écrasée) ;
 *   - RETIRE les courses à venir qui ont disparu de la page, SAUF :
 *       · si la page rend moins de la moitié de ses courses connues (page cassée ou changée de forme :
 *         rien n'est retiré, c'est journalisé) ;
 *       · si un coureur s'en sert (favori, plan, séance, résultat) : elle est gardée.
 * Les courses passées ne sont jamais retirées (historique des coureurs).
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { lirePoliment } from "./lecturePolie";
import { releverPage, lignesSasDepart, type Ecarts } from "./sasdepartReleve";
import { estErreurTransitoire } from "@/lib/cron/transitoire";

export const CHAMPS_SASDEPART = ["name", "date", "date_confirmee", "city", "registration_url", "inscription_url",
  "source_maj_at", "source_date_maj"] as const;
export const champsSasDepart = (l: Record<string, unknown>) =>
  Object.fromEntries(CHAMPS_SASDEPART.filter((k) => k in l).map((k) => [k, l[k]]));

export type BilanPage = { page: string; lues: number; ajoutees: number; misesAJour: number; retirees: number; gardees: number;
  ecarts?: Ecarts; erreur?: string; passager?: boolean; retraitSuspendu?: boolean };

const norme = (s: unknown) => String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");
const cleLieu = (d: unknown, c: unknown, k: unknown) => `${d}|${norme(c)}|${Math.round(Number(k))}`;
const cleNom = (d: unknown, dep: unknown, n: unknown) => `${d}|${norme(dep)}|${norme(n).replace(/\d{4}$/, "")}`;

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

/** Les identifiants de courses dont un coureur se sert : à ne jamais retirer. */
export async function coursesUtilisees(admin: SupabaseClient, ids: string[]): Promise<Set<string> | null> {
  if (!ids.length) return new Set();
  const utilisees = new Set<string>();
  for (const table of ["training_plans", "ghost_runner_sessions", "race_results"]) {
    const { data, error } = await admin.from(table).select("race_id").in("race_id", ids);
    if (error) return null; // dans le doute, on ne retire rien
    for (const r of data ?? []) utilisees.add(String((r as { race_id: unknown }).race_id));
  }
  const { data, error } = await admin.from("notifications").select("data").eq("type", "race_favori").in("data->>raceId", ids);
  if (error) return null;
  for (const r of data ?? []) utilisees.add(String((r as { data?: { raceId?: unknown } }).data?.raceId));
  return utilisees;
}

/** Un passage sur UNE page départementale. N'écrit rien si la page n'a pas pu être lue. */
export async function synchroniserPage(admin: SupabaseClient, page: string, aujourdhui: string, maintenant: string,
  lire: (url: string) => Promise<Response | null> = lirePoliment, geo: typeof centreCommune = centreCommune): Promise<BilanPage> {
  const bilan: BilanPage = { page, lues: 0, ajoutees: 0, misesAJour: 0, retirees: 0, gardees: 0 };
  const url = `https://sasdepart.fr/calendrier/${page}/`;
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
  // Les courses de cette page déjà reprises : celles de son calendrier, et celles qui renvoient à une fiche.
  const { data: dePage, error: e1 } = await admin.from("races").select("id, source_id, date").like("source_id", `${prefixe}%`);
  if (e1) return { ...bilan, erreur: `catalogue illisible : ${e1.message}`, passager: estErreurTransitoire(e1) };
  const fiches = lignes.map((l) => String(l.source_id)).filter((s) => !s.startsWith(prefixe));
  const { data: deFiches, error: e2 } = fiches.length
    ? await admin.from("races").select("id, source_id, date").in("source_id", fiches) : { data: [], error: null };
  if (e2) return { ...bilan, erreur: `catalogue illisible : ${e2.message}`, passager: estErreurTransitoire(e2) };
  const parSource = new Map([...(dePage ?? []), ...(deFiches ?? [])].map((r) => [String(r.source_id), r as { id: string; source_id: string; date: string | null }]));

  // Doublons avec le reste du catalogue (autres sources) : même date + ville + distance, ou date + département + nom.
  const cles = new Set<string>(); const noms = new Set<string>();
  if (departement) {
    const { data: autres, error: e3 } = await admin.from("races").select("source_id, date, city, distance_km, department, name")
      .eq("department", departement).gte("date", aujourdhui).not("source_id", "like", "sasdepart:%");
    if (e3) return { ...bilan, erreur: `catalogue illisible : ${e3.message}`, passager: estErreurTransitoire(e3) };
    for (const r of autres ?? []) { cles.add(cleLieu(r.date, r.city, r.distance_km)); noms.add(cleNom(r.date, r.department, r.name)); }
  }

  const nouvelles = lignes.filter((l) => !parSource.has(String(l.source_id))
    && !cles.has(cleLieu(l.date, l.city, l.distance_km)) && !noms.has(cleNom(l.date, l.department, l.name)));
  if (nouvelles.length) {
    const code = /-(\d{2,3}|2a|2b)$/i.exec(page)?.[1]?.toUpperCase() ?? "";
    const cache = new Map<string, Awaited<ReturnType<typeof centreCommune>>>();
    for (const l of nouvelles) {
      const k = norme(l.city);
      if (!cache.has(k)) cache.set(k, await geo(String(l.city), code));
      const pos = cache.get(k);
      l.latitude = pos?.latitude ?? null; l.longitude = pos?.longitude ?? null;
    }
    const { error } = await admin.from("races").insert(nouvelles);
    if (error) return { ...bilan, erreur: `ajout refusé : ${error.message}`, passager: estErreurTransitoire(error) };
    bilan.ajoutees = nouvelles.length;
  }
  for (const l of lignes) {
    const deja = parSource.get(String(l.source_id));
    if (!deja) continue;
    const { error } = await admin.from("races").update(champsSasDepart(l)).eq("id", deja.id);
    if (error) return { ...bilan, erreur: `mise à jour refusée : ${error.message}`, passager: estErreurTransitoire(error) };
    bilan.misesAJour++;
  }

  const voulues = new Set(lignes.map((l) => String(l.source_id)));
  const aVenir = [...(dePage ?? [])].filter((r) => (r.date ?? "") >= aujourdhui);
  const disparues = aVenir.filter((r) => !voulues.has(String(r.source_id)));
  if (!disparues.length) return bilan;
  const connues = aVenir.length;
  if (connues >= 5 && lignes.filter((l) => String(l.source_id).startsWith(prefixe)).length < connues / 2) {
    return { ...bilan, retraitSuspendu: true, erreur: `page ${page} : ${lignes.length} courses lues pour ${connues} connues, aucun retrait` };
  }
  const utilisees = await coursesUtilisees(admin, disparues.map((r) => r.id));
  if (!utilisees) return { ...bilan, retraitSuspendu: true, erreur: "références des coureurs illisibles : aucun retrait" };
  const aRetirer = disparues.filter((r) => !utilisees.has(r.id));
  bilan.gardees = disparues.length - aRetirer.length;
  if (aRetirer.length) {
    const { error } = await admin.from("races").delete().in("id", aRetirer.map((r) => r.id));
    if (error) return { ...bilan, erreur: `retrait refusé : ${error.message}`, passager: estErreurTransitoire(error) };
    bilan.retirees = aRetirer.length;
  }
  return bilan;
}
