/**
 * MISE À JOUR QUOTIDIENNE DES COURSES DE NEXTRUN (accord écrit du 17/12/2026).
 * Faits et conditions : `nextrun.ts`. Appelée par `/api/cron/nextrun` (une fois par jour) et par
 * `scripts/nextrun-importer.ts` (à blanc par défaut). Même logique et mêmes garde-fous que
 * `chronometrageSynchro.ts`, dont elle reprend les briques (lecture par pages, commune, doublons).
 *
 * Politesse : PacevoBot, robots.txt respecté (`lirePoliment`), UNE lecture du plan du site, puis au plus
 * `maxFiches` pages d'événements, avec une pause d'au moins une seconde entre deux. Un événement dont une
 * course À VENIR est déjà au catalogue n'est pas relu ; un événement examiné et refusé (édition passée,
 * vélo, aucune distance lisible…) n'est relu que si le plan du site le dit modifié depuis (`lastmod`), et
 * au plus tard après `RELECTURE_JOURS` jours (table `nextrun_examens`, migration 060). Leur plan liste
 * ~143 événements dont une centaine d'éditions passées : sans cette mémoire, les mêmes pages refusées
 * seraient relues chaque jour et les nouvelles n'arriveraient jamais.
 *
 * ⚠️ PRUDENTE PAR CONCEPTION (comme Chronométrage.com et Sas Depart) :
 *   - AJOUTE les épreuves nouvelles, absentes du catalogue par `source_id`, par date + ville + distance
 *     (nom proche), ou par date + département + nom quand la distance concorde ; une course déjà là,
 *     venue d'une autre source, n'est pas doublée : elle reçoit seulement LEUR lien d'inscription s'il
 *     lui manque (la mention suit le lien affiché, `mentionNextrun`) ;
 *   - sur une course déjà reprise, ne rafraîchit que la date du relevé : JAMAIS sa date, son nom, sa
 *     ville ni sa distance ;
 *   - NE RETIRE RIEN parce qu'une lecture a échoué, est vide ou a changé de forme : on s'arrête avant
 *     toute écriture. Seule la liste d'exclusion (`NEXTRUN_EXCLUES`), écrite par un humain sur demande,
 *     retire des lignes — et seulement les leurs (`nextrun:<slug>:…`) ; les retraits passent AVANT toute
 *     lecture chez eux, sous leur propre seuil, ligne par ligne si le lot est refusé ;
 *   - au-delà des seuils (`SEUILS_NEXTRUN`), rien n'est ajouté.
 *
 * Une nouvelle ÉDITION garde le même slug chez eux (« 10-km-de-guichen ») : seul un événement dont une
 * course est encore À VENIR en base compte comme « déjà présent » ; l'édition suivante d'une course passée
 * est donc lue et ajoutée (son `source_id` est le même que celui de l'édition passée, qui reste en base
 * pour ses résultats : `source_id` n'est pas unique, et les deux lignes mènent à la même page chez eux).
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  PREFIXE_NEXTRUN, URL_PLAN_NEXTRUN, NEXTRUN_EXCLUES, evenementsDuPlan, evenementDeFiche, lignesNextrun,
  pageEvenementNextrun, slugDeSourceNextrun, estExclueNextrun, lienNextrunDuLien,
} from "./nextrun";
import { estAdresseNextrun, lienVersExclueNextrun } from "./nextrunLien";
import {
  ROBOTS_ILLISIBLE, communeDuCodePostal, lireDefaut, nomProche, toutLire, cleLieu, cleNom, memeDistance, tableAbsente,
  type Lecture, type Resultat,
} from "./chronometrageSynchro";
import { estErreurTransitoire } from "@/lib/cron/transitoire";

export { ROBOTS_ILLISIBLE, type Lecture } from "./chronometrageSynchro";

export type Incomplete = { slug: string; raison: string };
export type BilanNextrun = {
  lues: number; dejaPresentes: number; fichesLues: number; reportees: number; enAttente: number;
  nouvelles: Record<string, unknown>[]; doublons: { ligne: string; deja: string }[]; enrichies: { id: string; lien: string; nom: string }[];
  incompletes: Incomplete[]; ecartees: string[]; aRetirer: number; liensARetirer: number; retirees: number; absentes: number;
  examines: { slug: string; resultat: Resultat }[]; memoire: boolean; avertissements: string[];
  ecrit: boolean; ajoutees: number; erreur?: string; passager?: boolean;
};

/** Seuils au-delà desquels rien n'est écrit : la source a sans doute changé de forme. */
export const SEUILS_NEXTRUN = { ajouts: 150, retraits: 30, enrichissements: 50 };
/** Un événement refusé et que le plan ne dit pas modifié n'est relu qu'au plus une fois par cette durée. */
export const RELECTURE_JOURS_NEXTRUN = 30;
export const TABLE_EXAMENS_NEXTRUN = "nextrun_examens";
/** Au moins une seconde entre deux pages lues chez eux (promesse de politesse). */
export const PAUSE_MIN_MS = 1000;

export type OptionsSynchroNextrun = {
  ecrire: boolean;
  /** `null` = lecture refusée (robots.txt, opposition) ; ROBOTS_ILLISIBLE = robots.txt illisible (5xx, délai). */
  lire?: (url: string) => Promise<Lecture>;
  geo?: typeof communeDuCodePostal;
  exclues?: readonly string[];
  maxFiches?: number;
  pauseMs?: number;
  /** Instant (ms) au-delà duquel aucune fiche n'est plus lue : le reste attend le lendemain. */
  limite?: number;
};

type Existante = { id: string; source_id: string | null; date: string | null; city: string | null; distance_km: number | null;
  department: string | null; name: string | null; inscription_url: string | null };

/** Un passage complet. En `ecrire: false`, ne fait AUCUNE écriture (le bilan dit ce qui serait fait). */
export async function synchroniserNextrun(admin: SupabaseClient, aujourdhui: string, maintenant: string,
  o: OptionsSynchroNextrun): Promise<BilanNextrun> {
  const lire = o.lire ?? lireDefaut, geo = o.geo ?? communeDuCodePostal, exclues = o.exclues ?? NEXTRUN_EXCLUES;
  const maxFiches = o.maxFiches ?? 15, limite = o.limite ?? Number.POSITIVE_INFINITY;
  // La pause n'est réduite que par les tests (lecteur fourni) : la vraie lecture attend toujours une seconde.
  const pauseMs = o.lire ? (o.pauseMs ?? PAUSE_MIN_MS) : Math.max(PAUSE_MIN_MS, o.pauseMs ?? 1500);
  const b: BilanNextrun = { lues: 0, dejaPresentes: 0, fichesLues: 0, reportees: 0, enAttente: 0, nouvelles: [], doublons: [],
    enrichies: [], incompletes: [], ecartees: [], aRetirer: 0, liensARetirer: 0, retirees: 0, absentes: 0, examines: [], memoire: false,
    avertissements: [], ecrit: false, ajoutees: 0 };
  const echec = (erreur: string, passager = false): BilanNextrun => ({ ...b, erreur, passager });

  // 1. Ce qui est déjà au catalogue sous leur nom, et leur lien posé sur des courses d'autres sources (par pages).
  const deja = await toutLire<{ id: string; source_id: string; date: string | null }>((de, a) => admin.from("races")
    .select("id, source_id, date").like("source_id", `${PREFIXE_NEXTRUN}%`).order("id").range(de, a));
  if ("erreur" in deja) return echec(deja.erreur, deja.passager);
  let nosLignes = deja.lignes;
  const lus = await toutLire<{ id: string; source_id: string | null; inscription_url: string; date: string | null }>((de, a) => admin.from("races")
    .select("id, source_id, inscription_url, date").like("inscription_url", "%nextrun.fr%").order("id").range(de, a));
  if ("erreur" in lus) return echec(lus.erreur, lus.passager);
  const liens = lus.lignes.filter((r) => estAdresseNextrun(r.inscription_url));

  // 2. RETRAITS DEMANDÉS (liste d'exclusion), AVANT toute lecture chez eux : rien ne doit pouvoir les sauter.
  const aRetirer = nosLignes.filter((r) => { const s = slugDeSourceNextrun(r.source_id); return !!s && estExclueNextrun(s, exclues); }).map((r) => r.id);
  const liensARetirer = liens
    .filter((r) => !String(r.source_id ?? "").startsWith(PREFIXE_NEXTRUN) && lienVersExclueNextrun(r.inscription_url, exclues)).map((r) => r.id);
  b.aRetirer = aRetirer.length; b.liensARetirer = liensARetirer.length;
  if (aRetirer.length > SEUILS_NEXTRUN.retraits || liensARetirer.length > SEUILS_NEXTRUN.retraits) {
    return echec(`ARRÊT des retraits : ${aRetirer.length} courses, ${liensARetirer.length} liens (seuil ${SEUILS_NEXTRUN.retraits}). Rien n'est retiré ni ajouté : vérifier la liste d'exclusion.`);
  }
  if (o.ecrire) await retirer(admin, aRetirer, liensARetirer, b);
  const retirees = new Set(aRetirer);
  nosLignes = nosLignes.filter((r) => !retirees.has(r.id));

  // 3. Le plan du site. Lecture refusée, ratée, vide ou de forme inconnue : on s'arrête, RIEN n'est ajouté.
  let xml: string;
  try {
    const r = await lire(URL_PLAN_NEXTRUN);
    if (r === ROBOTS_ILLISIBLE) return echec("robots.txt illisible : lecture remise à demain", true);
    if (!r) return echec("lecture refusée (robots.txt ou liste d'opposition)");
    if (!r.ok) return echec(`plan du site : réponse ${r.status}`, estErreurTransitoire(null, r.status));
    xml = await r.text();
  } catch (e) {
    const m = e instanceof Error ? e.message : String(e);
    return echec(`plan du site : ${m}`, estErreurTransitoire(m));
  }
  const plan = evenementsDuPlan(xml);
  if (!plan) return echec("plan du site illisible : forme changée ?");
  if (!plan.length) return echec("plan du site sans événement : rien n'est ajouté");
  b.lues = plan.length;
  const ouverts = plan.filter((e) => !estExclueNextrun(e.slug, exclues));

  // Présents : un événement dont une course À VENIR est en base (la nôtre, ou une autre portant leur lien).
  const slugsAVenir = new Set(nosLignes.filter((r) => (r.date ?? "") >= aujourdhui).map((r) => slugDeSourceNextrun(r.source_id))
    .filter((s): s is string => !!s));
  for (const r of liens) {
    if ((r.date ?? "") < aujourdhui) continue;
    const l = lienNextrunDuLien(r.inscription_url, []);
    if (l && l.includes("/events/")) slugsAVenir.add(l.slice(l.lastIndexOf("/") + 1));
  }
  const presents = ouverts.filter((e) => slugsAVenir.has(e.slug));
  b.dejaPresentes = presents.length;
  const candidats = ouverts.filter((e) => !slugsAVenir.has(e.slug));

  // 4. La mémoire des examens : un refusé n'est relu que si le plan le dit modifié depuis, ou après RELECTURE_JOURS.
  const examineLe = new Map<string, number>();
  if (candidats.length) {
    let lisible = true;
    for (let i = 0; i < candidats.length && lisible; i += 100) {
      const { data: memo, error: e3 } = await admin.from(TABLE_EXAMENS_NEXTRUN).select("slug, examine_le").in("slug", candidats.slice(i, i + 100).map((c) => c.slug));
      if (e3) {
        lisible = false;
        examineLe.clear();
        b.avertissements.push(tableAbsente(e3)
          ? "mémoire des examens absente (migration 060 à exécuter) : les refusés seront relus chaque jour"
          : `mémoire des examens illisible : ${e3.message}`);
        continue;
      }
      for (const m of (memo ?? []) as { slug: string; examine_le: string }[]) examineLe.set(m.slug, Date.parse(m.examine_le));
    }
    b.memoire = lisible;
  }
  const t0 = Date.parse(maintenant);
  const jourDe = (t: number) => new Date(t).toISOString().slice(0, 10);
  const etat = (c: { slug: string; modifie: string | null }): "neuf" | "modifie" | "ancien" | "attente" => {
    const t = examineLe.get(c.slug);
    if (t === undefined || !Number.isFinite(t)) return "neuf";
    // `>=` : modifié le jour même de l'examen (avant ou après ?) — relu une fois de plus, jamais oublié.
    if (c.modifie && c.modifie >= jourDe(t)) return "modifie";
    return t0 - t >= RELECTURE_JOURS_NEXTRUN * 864e5 ? "ancien" : "attente";
  };
  const dus = candidats.filter((c) => etat(c) !== "attente");
  b.enAttente = candidats.length - dus.length;
  // Jamais examinés d'abord (ordre du plan), puis les modifiés, puis les plus anciens examens.
  const rang = { neuf: 0, modifie: 1, ancien: 2, attente: 3 } as const;
  const quand = (slug: string) => { const t = examineLe.get(slug); return t !== undefined && Number.isFinite(t) ? t : -1; };
  dus.sort((x, y) => rang[etat(x)] - rang[etat(y)] || quand(x.slug) - quand(y.slug));
  // Sans mémoire (migration 060 non exécutée), tous sont « neufs » : le point de départ tourne chaque jour,
  // sinon les mêmes premières pages du plan seraient lues tous les jours et les suivantes jamais.
  if (!b.memoire && dus.length > maxFiches) {
    const d = (Math.floor(t0 / 864e5) * maxFiches) % dus.length;
    dus.push(...dus.splice(0, d));
  }

  // 5. Pages des événements à examiner, dans la limite du passage.
  const lignes: Record<string, unknown>[] = [];
  const parSlug = new Map<string, Record<string, unknown>[]>();
  const noter = (slug: string, resultat: Resultat) => b.examines.push({ slug, resultat });
  for (const e of dus) {
    if (b.fichesLues >= maxFiches || Date.now() > limite) { b.reportees++; continue; }
    if (b.fichesLues) await new Promise((r) => setTimeout(r, pauseMs));
    b.fichesLues++;
    let page: string;
    try {
      const r = await lire(pageEvenementNextrun(e.slug));
      if (r === ROBOTS_ILLISIBLE) { b.reportees++; continue; }   // passager : ni refus noté, ni mémoire
      if (!r) { b.incompletes.push({ slug: e.slug, raison: "lecture refusée" }); noter(e.slug, "refusee"); continue; }
      if (!r.ok) {
        if (!estErreurTransitoire(null, r.status)) { b.incompletes.push({ slug: e.slug, raison: `réponse ${r.status}` }); noter(e.slug, "refusee"); }
        else b.reportees++;
        continue;
      }
      page = await r.text();
    } catch { b.reportees++; continue; }
    const ev = evenementDeFiche(page, e.slug);
    if (!ev) { b.incompletes.push({ slug: e.slug, raison: "page illisible : forme changée ?" }); noter(e.slug, "illisible"); continue; }
    const res = lignesNextrun(ev, maintenant);
    b.ecartees.push(...res.ecartees.map((t) => `${e.slug} : ${t}`));
    const cps = new Map(res.lignes.map((l, i) => [l, res.codesPostaux[i] ?? ""] as const));
    const futures = res.lignes.filter((l) => String(l.date) >= aujourdhui);
    if (res.incomplete || !futures.length) { b.incompletes.push({ slug: e.slug, raison: res.incomplete ?? "épreuves déjà passées" }); noter(e.slug, "incomplete"); continue; }
    // Nom officiel de la commune et position, d'après le code postal (jamais devinés ; leur position n'est pas reprise).
    const communes = new Map<string, Awaited<ReturnType<typeof geo>>>();
    for (const l of futures) {
      const cp = cps.get(l) ?? "";
      const cle = `${cp}|${String(l.city)}`;
      if (!communes.has(cle)) communes.set(cle, cp ? await geo(cp, String(l.city ?? "")) : null);
      const c = communes.get(cle);
      if (c) l.city = c.nom;
      l.latitude = c?.latitude ?? null; l.longitude = c?.longitude ?? null;
      lignes.push(l);
    }
    parSlug.set(e.slug, futures);
  }

  // 6. Doublons avec TOUT le catalogue aux mêmes dates (lu par pages, trié).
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
  const parLieu = new Map<string, Existante[]>(); const parNom = new Map<string, Existante[]>();
  for (const r of autres) {
    if (String(r.source_id ?? "").startsWith(PREFIXE_NEXTRUN)) continue;
    const kl = cleLieu(r.date, r.city, r.distance_km);
    parLieu.set(kl, [...(parLieu.get(kl) ?? []), r]);
    const kn = cleNom(r.date, r.department, r.name);
    parNom.set(kn, [...(parNom.get(kn) ?? []), r]);
  }
  // Nos propres lignes aux mêmes dates (édition déjà reprise sous un autre slug) : jamais doublées.
  const nosCles = new Set(autres.filter((r) => String(r.source_id ?? "").startsWith(PREFIXE_NEXTRUN))
    .map((r) => `${r.source_id}|${r.date}`));
  const enrichir = new Map<string, string>();
  const vuesLot = new Set<string>();
  const nouvellesParSlug = new Map<string, number>();
  for (const l of lignes) {
    if (nosCles.has(`${l.source_id}|${l.date}`)) { b.doublons.push({ ligne: `${l.date} ${l.name} ${l.distance_km} km`, deja: String(l.source_id) }); continue; }
    const kLot = `${cleNom(l.date, l.city, l.name)}|${Math.round(Number(l.distance_km) * 10)}`;
    if (vuesLot.has(kLot)) { b.doublons.push({ ligne: `${l.date} ${l.name} ${l.distance_km} km`, deja: "même fournée" }); continue; }
    vuesLot.add(kLot);
    const r = (parLieu.get(cleLieu(l.date, l.city, l.distance_km)) ?? []).find((x) => nomProche(x.name, l.name))
      ?? (parNom.get(cleNom(l.date, l.department, l.name)) ?? []).find((x) => memeDistance(x.distance_km, l.distance_km));
    const slug = slugDeSourceNextrun(l.source_id) ?? "";
    if (!r) { b.nouvelles.push(l); nouvellesParSlug.set(slug, (nouvellesParSlug.get(slug) ?? 0) + 1); continue; }
    b.doublons.push({ ligne: `${l.date} ${l.name} ${l.distance_km} km`, deja: `${r.name} (${r.source_id ?? "sans source"})` });
    // Enrichir : LEUR lien d'inscription, seulement s'il manque et si c'est la même distance.
    if (!r.inscription_url && Math.abs(Number(r.distance_km) - Number(l.distance_km)) < 0.5 && !enrichir.has(r.id)) {
      enrichir.set(r.id, String(l.inscription_url));
      b.enrichies.push({ id: r.id, lien: String(l.inscription_url), nom: String(r.name) });
    }
  }
  for (const s of parSlug.keys()) noter(s, nouvellesParSlug.get(s) ? "importee" : "doublon");

  // Courses à venir de chez eux, en base, que le plan ne montre plus : COMPTÉES, jamais retirées.
  const listees = new Set(plan.map((e) => e.slug));
  b.absentes = nosLignes.filter((r) => { const s = slugDeSourceNextrun(r.source_id); return !!s && (r.date ?? "") >= aujourdhui && !listees.has(s); }).length;

  if (!o.ecrire) return b;

  // 7. Écritures, sous garde-fous.
  if (b.nouvelles.length > SEUILS_NEXTRUN.ajouts || b.enrichies.length > SEUILS_NEXTRUN.enrichissements) {
    return echec(`ARRÊT : ${b.nouvelles.length} ajouts, ${b.enrichies.length} liens (seuils ${SEUILS_NEXTRUN.ajouts}/${SEUILS_NEXTRUN.enrichissements}). Rien n'est ajouté.`);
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
  const slugsPresents = new Set(presents.map((e) => e.slug));
  const idsPresents = nosLignes.filter((r) => { const s = slugDeSourceNextrun(r.source_id); return !!s && slugsPresents.has(s) && (r.date ?? "") >= aujourdhui; }).map((r) => r.id);
  for (let i = 0; i < idsPresents.length; i += 100) {
    const { error, status } = await admin.from("races").update({ source_maj_at: maintenant, source_date_maj: maintenant.slice(0, 10) })
      .in("id", idsPresents.slice(i, i + 100));
    if (error) return echec(`date du relevé non écrite : ${error.message}`, estErreurTransitoire(error, status));
  }
  // La mémoire des examens : un échec ne bloque rien (il coûte une relecture demain), il est signalé.
  if (b.memoire && b.examines.length) {
    const { error } = await admin.from(TABLE_EXAMENS_NEXTRUN)
      .upsert(b.examines.map((x) => ({ slug: x.slug, resultat: x.resultat, examine_le: maintenant })), { onConflict: "slug" });
    if (error) b.avertissements.push(`mémoire des examens non écrite : ${error.message}`);
  }
  return b;
}

/**
 * Les retraits demandés (seuil vérifié avant l'appel), ligne par ligne si le lot est refusé : une course
 * exclue liée à un résultat (clé étrangère) ne bloque pas les autres. Chaque échec devient un avertissement.
 */
async function retirer(admin: SupabaseClient, aRetirer: string[], liensARetirer: string[], b: BilanNextrun) {
  if (aRetirer.length) {
    b.ecrit = true;
    const { error, status } = await admin.from("races").delete().in("id", aRetirer).like("source_id", `${PREFIXE_NEXTRUN}%`);
    if (!error) b.retirees = aRetirer.length;
    else if (estErreurTransitoire(error, status)) b.avertissements.push(`retrait reporté (passager) : ${error.message}`);
    else {
      for (const id of aRetirer) {
        const { error: e } = await admin.from("races").delete().eq("id", id).like("source_id", `${PREFIXE_NEXTRUN}%`);
        if (e) b.avertissements.push(`retrait refusé pour une course exclue : ${e.message}`);
        else b.retirees++;
      }
    }
  }
  if (liensARetirer.length) {
    b.ecrit = true;
    const { error } = await admin.from("races").update({ inscription_url: null }).in("id", liensARetirer)
      .like("inscription_url", "%nextrun.fr%");
    if (error) b.avertissements.push(`lien d'une course exclue non retiré : ${error.message}`);
  }
}
