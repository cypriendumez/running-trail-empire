/**
 * MISE À JOUR QUOTIDIENNE DES COURSES DE CHRONOMÉTRAGE.COM (accord écrit du 14/12/2026).
 * Faits et conditions : `chronometrage.ts`. Appelée par `/api/cron/chronometrage` (une fois par
 * jour) et par `scripts/chronometrage-importer.ts` (à blanc par défaut).
 *
 * Politesse : PacevoBot, robots.txt respecté (`lirePoliment`), UNE lecture de la liste, puis au plus
 * `maxFiches` fiches d'événements à examiner, avec une pause entre deux. Un événement déjà repris
 * n'est pas relu ; un événement examiné et refusé (sans distance lisible, doublon déjà lié…) n'est
 * relu qu'au plus une fois tous les `RELECTURE_JOURS` jours (table `chronometrage_examens`,
 * migration 056) — sans cette mémoire, douze refusés devant un bon bloquaient l'import à vie et
 * leurs fiches étaient relues chaque jour (relecture du 14/12/2026).
 *
 * ⚠️ PRUDENTE PAR CONCEPTION (même règle que Sas Depart, lib/races/sasdepartSynchro) :
 *   - AJOUTE les épreuves nouvelles, absentes du catalogue par `source_id`, par date + ville +
 *     distance, ou par date + département + nom QUAND LA DISTANCE CONCORDE (une course déjà là en
 *     41 km ne cache pas nos 12 et 30 km) ; une course déjà là, venue d'une autre source, n'est pas
 *     doublée : elle reçoit seulement LEUR lien d'inscription s'il lui manque (« enrichir » — la
 *     mention suit le lien affiché, `mentionChronometrage`) ;
 *   - sur une course déjà reprise, ne rafraîchit que la date du relevé : JAMAIS sa date, son nom,
 *     sa ville ni sa distance (la veille et les corrections à la main les tiennent) ;
 *   - NE RETIRE RIEN parce qu'une lecture a échoué, est vide ou a changé de forme : on s'arrête
 *     avant toute écriture. Seule la liste d'exclusion (`CHRONOMETRAGE_EXCLUES`), écrite par un
 *     humain sur demande, retire des lignes — et seulement les leurs (`chronometrage:<slug>:…`) ;
 *     les retraits passent APRÈS les ajouts, ligne par ligne si le lot est refusé (une course
 *     liée à un résultat ne bloque ni les ajouts ni les autres retraits) ;
 *   - au-delà des seuils (`SEUILS`), rien n'est écrit (scripts/garde-fous, même principe).
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { lirePoliment } from "./lecturePolie";
import {
  CHRONOMETRAGE_EXCLUES, PREFIXE_CHRONOMETRAGE, URL_LISTE_CHRONOMETRAGE, evenementDeFiche, evenementsDeListe,
  jourLocal, lignesChronometrage, pageEvenement, slugDeSource, estExclue, lienChronometrageDuLien,
} from "./chronometrage";
import { estErreurTransitoire } from "@/lib/cron/transitoire";

export type Incomplete = { slug: string; raison: string };
export type Resultat = "importee" | "doublon" | "incomplete" | "illisible" | "refusee";
export type BilanChronometrage = {
  lues: number; aVenir: number; dejaPresentes: number; fichesLues: number; reportees: number; enAttente: number;
  nouvelles: Record<string, unknown>[]; doublons: { ligne: string; deja: string }[]; enrichies: { id: string; lien: string; nom: string }[];
  incompletes: Incomplete[]; ecartees: string[]; aRetirer: number; liensARetirer: number; retirees: number; absentes: number;
  examines: { slug: string; resultat: Resultat }[]; memoire: boolean; avertissements: string[];
  ecrit: boolean; ajoutees: number; erreur?: string; passager?: boolean;
};

/** Seuils au-delà desquels rien n'est écrit : la source a sans doute changé de forme. */
export const SEUILS = { ajouts: 150, retraits: 30, enrichissements: 50 };
/** Un événement examiné et refusé n'est relu qu'au plus une fois par cette durée. */
export const RELECTURE_JOURS = 7;
export const TABLE_EXAMENS = "chronometrage_examens";

export type OptionsSynchro = {
  ecrire: boolean;
  lire?: (url: string) => Promise<Response | null>;
  geo?: typeof communeDuCodePostal;
  exclues?: readonly string[];
  maxFiches?: number;
  pauseMs?: number;
  /** Instant (ms) au-delà duquel aucune fiche n'est plus lue : le reste attend le lendemain. */
  limite?: number;
};

const norme = (s: unknown) => String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");
const cleLieu = (d: unknown, c: unknown, k: unknown) => `${d}|${norme(c)}|${Math.round(Number(k))}`;
const cleNom = (d: unknown, dep: unknown, n: unknown) => `${d}|${norme(dep)}|${norme(n).replace(/\d{4}$/, "")}`;
/** Même distance (à 0,5 km près), ou distance inconnue chez l'autre ligne. */
const memeDistance = (a: unknown, b: unknown) => a == null || b == null || !Number.isFinite(Number(a)) || Math.abs(Number(a) - Number(b)) < 0.5;
/** La table n'existe pas encore (migration 056 non exécutée) : Postgres 42P01, PostgREST PGRST205. */
const tableAbsente = (e: { code?: string } | null) => e?.code === "42P01" || e?.code === "PGRST205";

/**
 * La commune d'un code postal (API Géo de l'État, Licence Ouverte) : son nom officiel et son centre.
 * Seulement celle dont le nom est celui donné ; sinon `null` (jamais devinée : commune nouvelle,
 * lieu-dit, code postal discordant). Leur page porte aussi une position : nous ne la reprenons pas.
 */
export async function communeDuCodePostal(cp: string, ville: string, f: typeof fetch = fetch): Promise<{ nom: string; latitude: number; longitude: number } | null> {
  try {
    const r = await f(`https://geo.api.gouv.fr/communes?codePostal=${encodeURIComponent(cp)}&fields=nom,centre&limit=20`, { signal: AbortSignal.timeout(8000) });
    if (!r.ok) return null;
    const cs = (await r.json()) as { nom: string; centre?: { coordinates?: [number, number] } }[];
    // Le NOM doit concorder : le 14/12/2026, « Saint-Leu » portait le code postal du Tampon ; prendre
    // la seule commune du code aurait déplacé la course. Faute d'accord, ville gardée, position vide.
    const c = cs.find((x) => norme(x.nom) === norme(ville));
    const co = c?.centre?.coordinates;
    return c && co ? { nom: c.nom, latitude: co[1], longitude: co[0] } : null;
  } catch { return null; }
}

const lireDefaut = (url: string) => lirePoliment(url, { signal: AbortSignal.timeout(20_000) });

type Existante = { id: string; source_id: string | null; date: string | null; city: string | null; distance_km: number | null;
  department: string | null; name: string | null; inscription_url: string | null };

/** Un passage complet. En `ecrire: false`, ne fait AUCUNE écriture (le bilan dit ce qui serait fait). */
export async function synchroniserChronometrage(admin: SupabaseClient, aujourdhui: string, maintenant: string,
  o: OptionsSynchro): Promise<BilanChronometrage> {
  const lire = o.lire ?? lireDefaut, geo = o.geo ?? communeDuCodePostal, exclues = o.exclues ?? CHRONOMETRAGE_EXCLUES;
  const maxFiches = o.maxFiches ?? 8, pauseMs = o.pauseMs ?? 2000, limite = o.limite ?? Number.POSITIVE_INFINITY;
  const b: BilanChronometrage = { lues: 0, aVenir: 0, dejaPresentes: 0, fichesLues: 0, reportees: 0, enAttente: 0, nouvelles: [], doublons: [],
    enrichies: [], incompletes: [], ecartees: [], aRetirer: 0, liensARetirer: 0, retirees: 0, absentes: 0, examines: [], memoire: false,
    avertissements: [], ecrit: false, ajoutees: 0 };
  const echec = (erreur: string, passager = false): BilanChronometrage => ({ ...b, erreur, passager });

  // 1. La liste. Lecture refusée, ratée, vide ou de forme inconnue : on s'arrête, RIEN n'est écrit.
  let html: string;
  try {
    const r = await lire(URL_LISTE_CHRONOMETRAGE);
    if (!r) return echec("lecture refusée (robots.txt ou liste d'opposition)");
    if (!r.ok) return echec(`liste : réponse ${r.status}`, estErreurTransitoire(null, r.status));
    html = await r.text();
  } catch (e) {
    const m = e instanceof Error ? e.message : String(e);
    return echec(`liste : ${m}`, estErreurTransitoire(m));
  }
  const liste = evenementsDeListe(html);
  if (!liste) return echec("liste illisible : forme de la page changée ?");
  if (!liste.length) return echec("liste vide : rien n'est retiré ni ajouté");
  b.lues = liste.length;
  const aVenir = liste.filter((e) => e.actif && !estExclue(e.slug, exclues) && (jourLocal(e.debut, "Europe/Paris") ?? "") >= aujourdhui);
  b.aVenir = aVenir.length;

  // 2. Ce qui est déjà au catalogue sous leur nom.
  const { data: deja, error: e1, status: s1 } = await admin.from("races").select("id, source_id, date")
    .like("source_id", `${PREFIXE_CHRONOMETRAGE}%`);
  if (e1) return echec(`catalogue illisible : ${e1.message}`, estErreurTransitoire(e1, s1));
  const nosLignes = (deja ?? []) as { id: string; source_id: string; date: string | null }[];

  // 3. Retraits demandés (liste d'exclusion) : nos lignes, et notre lien posé sur une course d'une autre source.
  const aRetirer = nosLignes.filter((r) => { const s = slugDeSource(r.source_id); return !!s && estExclue(s, exclues); }).map((r) => r.id);
  const { data: liens, error: e2, status: s2 } = await admin.from("races").select("id, source_id, inscription_url")
    .like("inscription_url", "https://www.chronometrage.com/events/%");
  if (e2) return echec(`catalogue illisible : ${e2.message}`, estErreurTransitoire(e2, s2));
  const liensARetirer = ((liens ?? []) as { id: string; source_id: string | null; inscription_url: string }[])
    .filter((r) => !String(r.source_id ?? "").startsWith(PREFIXE_CHRONOMETRAGE)
      && exclues.some((s) => r.inscription_url === pageEvenement(s))).map((r) => r.id);
  b.aRetirer = aRetirer.length; b.liensARetirer = liensARetirer.length;
  // Connus : nos lignes, et les courses d'autres sources qui portent déjà leur lien (enrichies).
  const slugsEnBase = new Set(nosLignes.map((r) => slugDeSource(r.source_id)).filter((s): s is string => !!s));
  for (const r of (liens ?? []) as { inscription_url: string }[]) {
    const l = lienChronometrageDuLien(r.inscription_url, []);
    if (l) slugsEnBase.add(l.slice(l.lastIndexOf("/") + 1));
  }

  // 4. La mémoire des examens : un refusé n'est relu qu'au plus une fois tous les RELECTURE_JOURS jours.
  const presents = aVenir.filter((e) => slugsEnBase.has(e.slug));
  b.dejaPresentes = presents.length;
  const candidats = aVenir.filter((x) => !slugsEnBase.has(x.slug));
  const examineLe = new Map<string, number>();
  if (candidats.length) {
    const { data: memo, error: e3 } = await admin.from(TABLE_EXAMENS).select("slug, examine_le").in("slug", candidats.map((c) => c.slug));
    if (!e3) {
      b.memoire = true;
      for (const m of (memo ?? []) as { slug: string; examine_le: string }[]) examineLe.set(m.slug, Date.parse(m.examine_le));
    } else if (!tableAbsente(e3)) {
      b.avertissements.push(`mémoire des examens illisible : ${e3.message}`);
    } else {
      b.avertissements.push("mémoire des examens absente (migration 056 à exécuter) : les refusés seront relus chaque jour");
    }
  }
  const t0 = Date.parse(maintenant);
  const dus = candidats.filter((c) => { const t = examineLe.get(c.slug); return t === undefined || !Number.isFinite(t) || t0 - t >= RELECTURE_JOURS * 864e5; });
  b.enAttente = candidats.length - dus.length;
  // Jamais examinés d'abord (ordre de la liste, donc les plus proches), puis les plus anciens examens.
  dus.sort((x, y) => (examineLe.get(x.slug) ?? -Infinity) - (examineLe.get(y.slug) ?? -Infinity));

  // 5. Fiches des événements à examiner, dans la limite du passage.
  const lignes: Record<string, unknown>[] = [];
  const parSlug = new Map<string, Record<string, unknown>[]>();
  const noter = (slug: string, resultat: Resultat) => b.examines.push({ slug, resultat });
  for (const e of dus) {
    if (b.fichesLues >= maxFiches || Date.now() > limite) { b.reportees++; continue; }
    if (b.fichesLues) await new Promise((r) => setTimeout(r, pauseMs));
    b.fichesLues++;
    let fiche: string;
    try {
      const r = await lire(pageEvenement(e.slug));
      if (!r) { b.incompletes.push({ slug: e.slug, raison: "lecture refusée" }); noter(e.slug, "refusee"); continue; }
      if (!r.ok) {
        if (!estErreurTransitoire(null, r.status)) { b.incompletes.push({ slug: e.slug, raison: `réponse ${r.status}` }); noter(e.slug, "refusee"); }
        else b.reportees++;
        continue;
      }
      fiche = await r.text();
    } catch { b.reportees++; continue; }
    const ev = evenementDeFiche(fiche);
    if (!ev || ev.slug !== e.slug) { b.incompletes.push({ slug: e.slug, raison: "fiche illisible : forme changée ?" }); noter(e.slug, "illisible"); continue; }
    const res = lignesChronometrage(ev, maintenant);
    b.ecartees.push(...res.ecartees.map((t) => `${e.slug} : ${t}`));
    const futures = res.lignes.filter((l) => String(l.date) >= aujourdhui);
    if (res.incomplete || !futures.length) { b.incompletes.push({ slug: e.slug, raison: res.incomplete ?? "épreuves déjà passées" }); noter(e.slug, "incomplete"); continue; }
    // Nom officiel de la commune et position, d'après le code postal (jamais devinés).
    const c = ev.codePostal ? await geo(ev.codePostal, ev.ville ?? "") : null;
    for (const l of futures) {
      if (c) l.city = c.nom;
      l.latitude = c?.latitude ?? null; l.longitude = c?.longitude ?? null;
      lignes.push(l);
    }
    parSlug.set(e.slug, futures);
  }

  // 6. Doublons avec TOUT le catalogue aux mêmes dates (PostgREST coupe à 1 000 lignes : lu par pages).
  const dates = [...new Set(lignes.map((l) => String(l.date)))];
  const autres: Existante[] = [];
  if (dates.length) {
    for (let de = 0; ; de += 1000) {
      const { data, error, status } = await admin.from("races")
        .select("id, source_id, date, city, distance_km, department, name, inscription_url").in("date", dates).order("id").range(de, de + 999);
      if (error) return echec(`catalogue illisible : ${error.message}`, estErreurTransitoire(error, status));
      autres.push(...((data ?? []) as Existante[]));
      if (!data || data.length < 1000) break;
    }
  }
  const parLieu = new Map<string, Existante>(); const parNom = new Map<string, Existante[]>();
  for (const r of autres) {
    if (String(r.source_id ?? "").startsWith(PREFIXE_CHRONOMETRAGE)) continue;
    if (!parLieu.has(cleLieu(r.date, r.city, r.distance_km))) parLieu.set(cleLieu(r.date, r.city, r.distance_km), r);
    const kn = cleNom(r.date, r.department, r.name);
    parNom.set(kn, [...(parNom.get(kn) ?? []), r]);
  }
  const enrichir = new Map<string, string>();
  const vuesLot = new Set<string>();
  const nouvellesParSlug = new Map<string, number>();
  for (const l of lignes) {
    // Dans la même fournée : deux événements (ou deux épreuves) au même nom, date, ville et distance.
    const kLot = `${cleNom(l.date, l.city, l.name)}|${Math.round(Number(l.distance_km) * 10)}`;
    if (vuesLot.has(kLot)) { b.doublons.push({ ligne: `${l.date} ${l.name} ${l.distance_km} km`, deja: "même fournée" }); continue; }
    vuesLot.add(kLot);
    const r = parLieu.get(cleLieu(l.date, l.city, l.distance_km))
      ?? (parNom.get(cleNom(l.date, l.department, l.name)) ?? []).find((x) => memeDistance(x.distance_km, l.distance_km));
    const slug = slugDeSource(l.source_id) ?? "";
    if (!r) { b.nouvelles.push(l); nouvellesParSlug.set(slug, (nouvellesParSlug.get(slug) ?? 0) + 1); continue; }
    b.doublons.push({ ligne: `${l.date} ${l.name} ${l.distance_km} km`, deja: `${r.name} (${r.source_id ?? "sans source"})` });
    // Enrichir : LEUR lien d'inscription, seulement s'il manque et si c'est la même distance.
    if (!r.inscription_url && Math.abs(Number(r.distance_km) - Number(l.distance_km)) < 0.5 && !enrichir.has(r.id)) {
      enrichir.set(r.id, String(l.inscription_url));
      b.enrichies.push({ id: r.id, lien: String(l.inscription_url), nom: String(r.name) });
    }
  }
  for (const s of parSlug.keys()) noter(s, nouvellesParSlug.get(s) ? "importee" : "doublon");

  // Courses à venir de chez eux, en base, que la liste ne montre plus : COMPTÉES, jamais retirées.
  const listees = new Set(liste.map((e) => e.slug));
  b.absentes = nosLignes.filter((r) => { const s = slugDeSource(r.source_id); return !!s && (r.date ?? "") >= aujourdhui && !listees.has(s); }).length;

  if (!o.ecrire) return b;

  // 7. Écritures, sous garde-fous.
  if (b.nouvelles.length > SEUILS.ajouts || aRetirer.length > SEUILS.retraits || b.enrichies.length > SEUILS.enrichissements) {
    return echec(`ARRÊT : ${b.nouvelles.length} ajouts, ${aRetirer.length} retraits, ${b.enrichies.length} liens (seuils ${SEUILS.ajouts}/${SEUILS.retraits}/${SEUILS.enrichissements}). Rien n'est écrit.`);
  }
  b.ecrit = true;
  if (b.nouvelles.length) {
    const { error, status } = await admin.from("races").insert(b.nouvelles);
    if (error) return echec(`ajout refusé : ${error.message}`, estErreurTransitoire(error, status));
    b.ajoutees = b.nouvelles.length;
  }
  for (const [id, lien] of enrichir) {
    // `is null` dans la requête : une valeur posée entre-temps par la veille n'est jamais écrasée.
    const { error, status } = await admin.from("races").update({ inscription_url: lien }).eq("id", id).is("inscription_url", null);
    if (error) return echec(`lien non posé : ${error.message}`, estErreurTransitoire(error, status));
  }
  const idsPresents = nosLignes.filter((r) => { const s = slugDeSource(r.source_id); return !!s && presents.some((e) => e.slug === s); }).map((r) => r.id);
  for (let i = 0; i < idsPresents.length; i += 100) {
    const { error, status } = await admin.from("races").update({ source_maj_at: maintenant, source_date_maj: maintenant.slice(0, 10) })
      .in("id", idsPresents.slice(i, i + 100));
    if (error) return echec(`date du relevé non écrite : ${error.message}`, estErreurTransitoire(error, status));
  }
  // La mémoire des examens : un échec ne bloque rien (il coûte une relecture demain), il est signalé.
  if (b.memoire && b.examines.length) {
    const { error } = await admin.from(TABLE_EXAMENS)
      .upsert(b.examines.map((x) => ({ slug: x.slug, resultat: x.resultat, examine_le: maintenant })), { onConflict: "slug" });
    if (error) b.avertissements.push(`mémoire des examens non écrite : ${error.message}`);
  }
  // Retraits EN DERNIER, et ligne par ligne si le lot est refusé : une course exclue liée à un
  // résultat (clé étrangère) ne doit bloquer ni les ajouts du jour ni les autres retraits.
  if (aRetirer.length) {
    const { error, status } = await admin.from("races").delete().in("id", aRetirer).like("source_id", `${PREFIXE_CHRONOMETRAGE}%`);
    if (!error) b.retirees = aRetirer.length;
    else if (estErreurTransitoire(error, status)) b.avertissements.push(`retrait reporté (passager) : ${error.message}`);
    else {
      for (const id of aRetirer) {
        const { error: e } = await admin.from("races").delete().eq("id", id).like("source_id", `${PREFIXE_CHRONOMETRAGE}%`);
        if (e) b.avertissements.push(`retrait refusé pour une course exclue : ${e.message}`);
        else b.retirees++;
      }
    }
  }
  if (liensARetirer.length) {
    const { error, status } = await admin.from("races").update({ inscription_url: null }).in("id", liensARetirer)
      .like("inscription_url", "https://www.chronometrage.com/events/%");
    if (error) return echec(`lien non retiré : ${error.message}`, estErreurTransitoire(error, status));
  }
  return b;
}
