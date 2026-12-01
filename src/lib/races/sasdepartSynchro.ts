/**
 * MISE À JOUR QUOTIDIENNE DES COURSES SAS DEPART (accord écrit du 30/11/2026, CC BY 4.0).
 *
 * Conditions de l'accord tenues ici :
 *   - chaque page est relue AU PLUS UNE FOIS PAR JOUR, lentement (une page toutes les ~4 s), par
 *     PacevoBot qui respecte robots.txt (`lirePoliment`) ;
 *   - mêmes règles de tri que l'import (`sasdepartReleve`) : annuaires écartés, dates estimées gardées.
 *
 * ⚠️ PRUDENTE PAR CONCEPTION (quatre doubles relectures du 01/12/2026) :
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
 *   - NE RETIRE RIEN : une course absente de la page est seulement comptée (`absentes`), voir plus bas.
 * ⚠️ UNE PAGE DÉJÀ RELUE AUJOURD'HUI N'EST PAS RELUE (`source_date_maj` du jour) : « au plus une fois
 * par jour » tient même si le job est relancé à la main dans GitHub.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { lirePoliment } from "./lecturePolie";
import { releverPage, lignesSasDepart, type Ecarts } from "./sasdepartReleve";
import { estErreurTransitoire } from "@/lib/cron/transitoire";


export type BilanPage = { page: string; lues: number; ajoutees: number; misesAJour: number; absentes: number;
  ecarts?: Ecarts; erreur?: string; passager?: boolean; dejaLue?: boolean };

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

/** Lots de 100 identifiants : une liste trop longue dépasse la longueur d'adresse acceptée par PostgREST. */
export const LOT = 100;
const lots = <T,>(xs: T[]) => Array.from({ length: Math.ceil(xs.length / LOT) }, (_, i) => xs.slice(i * LOT, (i + 1) * LOT));

type Existante = { id: string; source_id: string; date: string | null; name: string | null; registration_url: string | null;
  inscription_url: string | null; source_date_maj: string | null };

/** Lecture d'une page : identifiée, robots.txt respecté, et jamais plus de 20 s. */
const lireDefaut = (url: string) => lirePoliment(url, { signal: AbortSignal.timeout(20_000) });

/** Un passage sur UNE page départementale. N'écrit rien si la page n'a pas pu être lue. */
export async function synchroniserPage(admin: SupabaseClient, page: string, aujourdhui: string, maintenant: string,
  lire: (url: string) => Promise<Response | null> = lireDefaut, geo: typeof centreCommune = centreCommune,
  limite = Number.POSITIVE_INFINITY): Promise<BilanPage> {
  const bilan: BilanPage = { page, lues: 0, ajoutees: 0, misesAJour: 0, absentes: 0 };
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

  // Doublons avec TOUT le catalogue du département, Sas Depart compris (4e relecture : quand le lien
  // d'une course passe d'externe à interne, son `source_id` change ; sans ses anciennes lignes dans
  // ces clés, elle était ajoutée une 2e fois). Lu par pages : PostgREST coupe à 1 000 lignes sans erreur.
  // ⚠️ LA DISTANCE COMPTE (4e relecture) : « 10 / 21 / 42 km » font trois lignes de même nom et même
  // date. La clé SANS distance (date + département + nom) ne vaut que contre les AUTRES sources, qui
  // écrivent parfois le nom autrement ; contre Sas Depart et dans le lot, la clé porte la distance.
  const cles = new Set<string>(); const noms = new Set<string>(); const nomsKm = new Set<string>();
  if (departement) {
    for (let de = 0; ; de += 1000) {
      const { data: autres, error: e3, status: s3 } = await admin.from("races").select("id, source_id, date, city, distance_km, department, name")
        .eq("department", departement).gte("date", aujourdhui).order("id").range(de, de + 999);
      if (e3) return { ...bilan, erreur: `catalogue illisible : ${e3.message}`, passager: estErreurTransitoire(e3, s3) };
      for (const r of autres ?? []) {
        cles.add(cleLieu(r.date, r.city, r.distance_km));
        const kn = cleNom(r.date, r.department, r.name);
        if (String(r.source_id ?? "").startsWith("sasdepart:")) nomsKm.add(`${kn}|${Math.round(Number(r.distance_km))}`); else noms.add(kn);
      }
      if (!autres || autres.length < 1000) break;
    }
  }

  // 1. Ajouts.
  // Une course déjà reprise sous CE source_id n'est jamais « nouvelle » ; une autre, déjà au catalogue
  // (même date + ville + distance, ou date + département + nom), non plus. Dans le lot, la 1re suffit.
  const nouvelles: typeof lignes = [];
  for (const l of lignes) {
    if (parSource.has(String(l.source_id))) continue;
    const kl = cleLieu(l.date, l.city, l.distance_km); const kn = cleNom(l.date, l.department, l.name);
    const knk = `${kn}|${Math.round(Number(l.distance_km))}`;
    if (cles.has(kl) || noms.has(kn) || nomsKm.has(knk)) continue;
    cles.add(kl); nomsKm.add(knk);
    nouvelles.push(l);
  }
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

  // 3. AUCUN RETRAIT AUTOMATIQUE (3e double relecture, 01/12/2026). Une course absente de la page
  // n'est pas forcément partie : `races-maintenance` reporte chaque nuit les courses passées à leur
  // date estimée de l'an prochain (ou 2099), que la page de Sas Depart n'affiche pas encore ; un
  // objectif saisi à la main ne se retrouve pas toujours par son nom. On COMPTE seulement les
  // courses à venir absentes de la page, pour que Cyprien décide ; rien n'est supprimé ici.
  const voulues = new Set(lignes.map((l) => String(l.source_id)));
  bilan.absentes = existantes.filter((r) => r.source_id.startsWith(prefixe) && (r.date ?? "") >= aujourdhui && !voulues.has(r.source_id)).length;
  return bilan;
}
