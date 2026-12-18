/**
 * RELECTURE QUOTIDIENNE DE LA LISTE TICKRACE (accord écrit du 14/12/2026, essai jusqu'au 14/06/2027).
 * Les conditions de l'accord sont détaillées dans lib/races/tickrace ; ici, comment elles tiennent :
 *
 *   - UNE lecture du fichier `llms-full.txt` par passage (`lireListeTickRace`), en s'identifiant
 *     (PacevoBot), sans suivre de redirection : une redirection mènerait à une AUTRE page, que
 *     l'accord ne permet pas de lire. robots.txt n'est pas lu non plus (autre fichier) : l'accord
 *     écrit désigne nommément ce fichier.
 *   - AJOUTE les courses nouvelles ; une course déjà au catalogue sous une autre source (même date +
 *     commune + distance, ou même date + département + nom) n'est PAS doublée : son lien
 *     d'inscription est seulement complété, s'il manque, par la page TickRace (`utm_source=pacevo`).
 *   - Sur une course déjà reprise : la date et l'heure suivent TickRace (c'est la plateforme
 *     d'inscription de l'organisateur), et la date du relevé est rafraîchie. Rien d'autre.
 *   - RETIRE ce qui n'est plus dans la liste (condition 2) : la ligne reprise est supprimée, le lien
 *     posé sur une course d'une autre source est effacé. JAMAIS sur une lecture ratée ou un fichier
 *     refusé par `lireCatalogue`, et JAMAIS au-delà de `seuilRetraits` (même principe que
 *     scripts/garde-fous.ts : mieux vaut un jour sans retrait qu'un calendrier vidé par une liste
 *     de travers ; le relever = `--max-retraits N` du script d'import, à la main). Une course que la
 *     base refuse de supprimer (clé étrangère) perd ses liens d'inscription : plus de bouton vers une
 *     inscription close. Les courses passées ne sont pas touchées.
 *   - `ecrire: false` (import à blanc) calcule exactement le même plan sans aucune écriture.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { UA_PACEVOBOT } from "./robot";
import { departementDuCodePostal } from "./departements";
import { typeDe } from "./majFinishers";
import { estErreurTransitoire } from "@/lib/cron/transitoire";
import {
  URL_LISTE_TICKRACE, CREATEUR_TICKRACE, lireCatalogue, epreuvesDe, essaiTickRaceEnCours, estLienTickRacePacevo,
  identifiantDeLien, courseExclue, sansAccent, type EpreuveTickRace, type Ecart, type Catalogue,
} from "./tickrace";

export type LectureListe = { ok: true; texte: string } | { ok: false; raison: string; passager: boolean };

/** La SEULE requête faite chez TickRace (condition 1). */
export async function lireListeTickRace(f: typeof fetch = fetch): Promise<LectureListe> {
  try {
    const r = await f(URL_LISTE_TICKRACE, {
      headers: { "User-Agent": UA_PACEVOBOT, Accept: "text/plain" }, redirect: "manual", signal: AbortSignal.timeout(20_000),
    });
    if (r.status !== 200) {
      try { await r.body?.cancel(); } catch { /* rien à libérer */ }
      return { ok: false, raison: `réponse ${r.status}`, passager: estErreurTransitoire(null, r.status) };
    }
    return { ok: true, texte: await r.text() };
  } catch (e) {
    const m = e instanceof Error ? e.message : String(e);
    return { ok: false, raison: m, passager: estErreurTransitoire(m) };
  }
}

const norme = (s: unknown) => sansAccent(String(s ?? "")).toLowerCase().replace(/[^a-z0-9]/g, "");
const cleLieu = (d: unknown, c: unknown, k: unknown) => `${String(d).slice(0, 10)}|${norme(c)}|${Math.round(Number(k))}`;
const cleNom = (d: unknown, dep: unknown, n: unknown) => `${String(d).slice(0, 10)}|${norme(dep)}|${norme(n).replace(/20\d{2}$/, "")}`;

export type Commune = { nom: string; latitude: number; longitude: number };

/**
 * La commune du lieu annoncé, par son code postal (API Géo de l'État, Licence Ouverte) : celle
 * dont le nom figure dans le lieu, sinon la seule commune du code postal. `null` sinon : jamais
 * devinée parmi plusieurs (« Massif du Taillefer, 38220 »).
 */
export async function communeDe(lieu: string, cp: string | null, f: typeof fetch = fetch): Promise<Commune | null> {
  if (!cp) return null;
  try {
    const r = await f(`https://geo.api.gouv.fr/communes?codePostal=${encodeURIComponent(cp)}&fields=nom,centre&limit=50`,
      { signal: AbortSignal.timeout(8000) });
    if (!r.ok) return null;
    const cs = (await r.json()) as { nom: string; centre?: { coordinates?: [number, number] } }[];
    const avant = lieu.split(/,\s*\d{5}/)[0];
    const morceaux = avant.split(/\s+[—–-]\s+|,/).map(norme).filter(Boolean);
    const choisie = cs.find((c) => morceaux.includes(norme(c.nom))) ?? (cs.length === 1 ? cs[0] : null);
    const co = choisie?.centre?.coordinates;
    return choisie && co ? { nom: choisie.nom, latitude: co[1], longitude: co[0] } : null;
  } catch { return null; }
}

export type PlanAjout = Record<string, unknown>;
export type BilanTickRace = {
  annoncees: number; epreuves: number; ecarts: Record<Ecart, number>; sansDepartement: number; sansCommune: number;
  nouvelles: number; dejaReprises: number; dejaPresentesAutreSource: number; liensCompletes: number; misesAJour: number;
  aRetirer: number; retirees: number;
  /** Courses sorties de la liste que la base refuse de supprimer (liées à un résultat…), une ligne chacune. */
  nonRetirees: string[]; liensARetirer: number; liensRetires: number; essaiTermine: boolean;
  exemples: { nouvelles: string[]; dejaPresentes: string[]; aRetirer: string[]; sansCommune: string[] };
  erreur?: string; passager?: boolean;
};

const LOT = 100;
const lots = <T,>(xs: T[]) => Array.from({ length: Math.ceil(xs.length / LOT) }, (_, i) => xs.slice(i * LOT, (i + 1) * LOT));
/** Retraits permis en un passage : 5, ou la moitié de ce que TickRace nous a apporté si c'est plus. */
export const seuilRetraits = (presentes: number) => Math.max(5, Math.ceil(presentes / 2));

type Propre = {
  id: string; source_id: string; date: string | null; heure_depart: string | null; name: string | null;
  inscription_url?: string | null; registration_url?: string | null;
};
type Enrichie = { id: string; source_id: string | null; date: string | null; inscription_url: string | null; registration_url: string | null; name: string | null };

export type Options = {
  aujourdhui: string; maintenant: string; ecrire: boolean;
  geo?: (lieu: string, cp: string | null) => Promise<Commune | null>;
  exclues?: readonly string[];
  /** Exemples gardés par rubrique dans le bilan (8 par défaut ; l'import à blanc les veut tous). */
  exemplesMax?: number;
  /**
   * Seuil de retraits relevé À LA MAIN (`--max-retraits N` du script d'import, lu par `seuil()` de
   * scripts/garde-fous) après lecture du plan à blanc : sans lui, une vraie vague de fermetures resterait
   * bloquée chaque jour par le garde-fou, et la condition 2 ne serait plus tenue. La route quotidienne,
   * sans surveillance, ne le passe JAMAIS.
   */
  maxRetraits?: number;
};

/** Toutes les lignes d'une requête, par pages de 1 000 (PostgREST coupe sans erreur). */
async function toutLire<T>(requete: (de: number, a: number) => PromiseLike<{ data: unknown; error: { message: string; code?: string } | null; status?: number }>):
  Promise<{ lignes: T[] } | { erreur: string; passager: boolean }> {
  const lignes: T[] = [];
  for (let de = 0; ; de += 1000) {
    const { data, error, status } = await requete(de, de + 999);
    if (error) return { erreur: `catalogue illisible : ${error.message}`, passager: estErreurTransitoire(error, status) };
    lignes.push(...((data ?? []) as T[]));
    if (!data || (data as T[]).length < 1000) break;
  }
  return { lignes };
}

export async function synchroniserTickRace(admin: SupabaseClient, catalogue: Catalogue, o: Options): Promise<BilanTickRace> {
  const geo = o.geo ?? ((l, cp) => communeDe(l, cp));
  const exclues = o.exclues;
  const bilan: BilanTickRace = {
    annoncees: catalogue.annonce, epreuves: 0, ecarts: { passee: 0, sport: 0, format: 0, sansDistance: 0, sansDate: 0, exclue: 0 },
    sansDepartement: 0, sansCommune: 0, nouvelles: 0, dejaReprises: 0, dejaPresentesAutreSource: 0, liensCompletes: 0, misesAJour: 0,
    aRetirer: 0, retirees: 0, nonRetirees: [], liensARetirer: 0, liensRetires: 0, essaiTermine: !essaiTickRaceEnCours(o.aujourdhui),
    exemples: { nouvelles: [], dejaPresentes: [], aRetirer: [], sansCommune: [] },
  };
  const ex = (l: string[], s: string) => { if (l.length < (o.exemplesMax ?? 8)) l.push(s); };

  // 1. Les épreuves gardées, à venir.
  const toutes: EpreuveTickRace[] = [];
  for (const e of catalogue.evenements) {
    const { epreuves, ecarts } = epreuvesDe(e, exclues, o.aujourdhui);
    for (const k of Object.keys(ecarts) as Ecart[]) bilan.ecarts[k] += ecarts[k];
    toutes.push(...epreuves);
  }
  const aVenir = toutes.filter((p) => p.date >= o.aujourdhui);
  bilan.epreuves = aVenir.length;
  // Les événements encore proposés (non exclus) : un lien posé sur une autre source reste tant que l'événement y est.
  const evenementsPresents = new Set(catalogue.evenements.filter((e) => !courseExclue(e.identifiant, exclues)).map((e) => e.identifiant));

  // 2. Lieu : département par le code postal, commune par l'API Géo (jamais devinée).
  const lieux = new Map<string, Commune | null>();
  type Placee = EpreuveTickRace & { departement: string; region: string; commune: Commune };
  const sansLieu = new Set<string>();
  const placees: Placee[] = [];
  for (const p of aVenir) {
    const dep = departementDuCodePostal(p.codePostal);
    if (!dep) { bilan.sansDepartement++; sansLieu.add(p.sourceId); continue; }
    const k = `${p.codePostal}|${p.lieu}`;
    if (!lieux.has(k)) lieux.set(k, await geo(p.lieu, p.codePostal));
    const commune = lieux.get(k) ?? null;
    // Sans commune identifiée, pas d'ajout : « Place des Consuls » n'est pas une ville, et une position
    // devinée placerait la course ailleurs sur la carte. Elle reste dans `voulues` (rien n'est retiré).
    if (!commune) { bilan.sansCommune++; ex(bilan.exemples.sansCommune, `${p.date} ${p.nom} (${p.lieu})`); sansLieu.add(p.sourceId); continue; }
    placees.push({ ...p, departement: dep.nom, region: dep.region, commune });
  }

  // 3. Ce qui est déjà en base : nos lignes, nos liens posés ailleurs, et le reste du catalogue concerné.
  const propres = await toutLire<Propre>((de, a) => admin.from("races").select("id, source_id, date, heure_depart, name, inscription_url, registration_url")
    .like("source_id", "tickrace:%").order("id").range(de, a));
  if ("erreur" in propres) return { ...bilan, erreur: propres.erreur, passager: propres.passager };
  const enrichies = await toutLire<Enrichie>((de, a) => admin.from("races").select("id, source_id, date, inscription_url, registration_url, name")
    .like("inscription_url", "https://www.tickrace.com/%").order("id").range(de, a));
  if ("erreur" in enrichies) return { ...bilan, erreur: enrichies.erreur, passager: enrichies.passager };
  // Les liens posés sur une course d'une AUTRE source : nos propres lignes (tickrace:) portent aussi ce
  // lien, mais elles sont comptées et retirées par `propres` — les compter ici les compterait deux fois.
  const nosLiens = enrichies.lignes.filter((r) => !String(r.source_id ?? "").startsWith("tickrace:") && estLienTickRacePacevo(r.inscription_url));
  const cles = new Map<string, { id: string; inscription_url: string | null; registration_url: string | null; name: string }>();
  for (const dep of new Set(placees.map((p) => p.departement))) {
    const autres = await toutLire<Record<string, unknown>>((de, a) => admin.from("races")
      .select("id, source_id, date, city, distance_km, department, name, inscription_url, registration_url")
      .eq("department", dep).gte("date", o.aujourdhui).order("id").range(de, a));
    if ("erreur" in autres) return { ...bilan, erreur: autres.erreur, passager: autres.passager };
    for (const r of autres.lignes) {
      if (String(r.source_id ?? "").startsWith("tickrace:")) continue;
      const v = { id: String(r.id), inscription_url: (r.inscription_url as string | null) ?? null, registration_url: (r.registration_url as string | null) ?? null, name: String(r.name ?? "") };
      cles.set(cleLieu(r.date, r.city, r.distance_km), v);
      cles.set(cleNom(r.date, r.department, r.name), v);
    }
  }
  const parSource = new Map(propres.lignes.map((r) => [r.source_id, r]));

  // 4. Le plan : ajouts, liens à compléter, dates à suivre.
  const nouvelles: PlanAjout[] = []; const completer: { id: string; maj: Record<string, string> }[] = [];
  const majDates: { id: string; maj: Record<string, unknown> }[] = []; const presentes: string[] = [];
  // Une épreuve encore dans la liste mais sans lieu exploitable n'est pas ajoutée — ni retirée si elle l'était.
  const voulues = new Set<string>(sansLieu);
  const vusLot = new Set<string>();
  for (const p of placees) {
    voulues.add(p.sourceId);
    const deja = parSource.get(p.sourceId);
    if (deja) {
      bilan.dejaReprises++; presentes.push(deja.id);
      const maj: Record<string, unknown> = {};
      if (String(deja.date ?? "").slice(0, 10) !== p.date) maj.date = p.date;
      // La colonne peut rendre « 18:00:00 » : on compare les heures et minutes seulement.
      if (p.heure && String(deja.heure_depart ?? "").slice(0, 5) !== p.heure) maj.heure_depart = p.heure;
      // Revenue dans la liste après une fermeture dont les liens avaient été effacés (suppression refusée,
      // étape 6) : le bouton « S'inscrire » revient, toujours avec utm_source=pacevo. Pas après la fin
      // de l'essai : plus aucun lien posé.
      if (!bilan.essaiTermine && !deja.inscription_url) maj.inscription_url = p.lien;
      if (!bilan.essaiTermine && !deja.registration_url) maj.registration_url = p.lien;
      if (Object.keys(maj).length) majDates.push({ id: deja.id, maj });
      continue;
    }
    const ville = p.commune.nom;
    const autre = cles.get(cleLieu(p.date, ville, p.km)) ?? cles.get(cleNom(p.date, p.departement, p.nom));
    if (autre) {
      bilan.dejaPresentesAutreSource++; ex(bilan.exemples.dejaPresentes, `${p.date} ${p.nom} = « ${autre.name} »`);
      if (!autre.inscription_url && !completer.some((c) => c.id === autre.id)) {
        const maj: Record<string, string> = { inscription_url: p.lien };
        if (!autre.registration_url) maj.registration_url = p.lien;
        completer.push({ id: autre.id, maj });
      }
      continue;
    }
    const kl = cleLieu(p.date, ville, p.km);
    if (vusLot.has(kl)) continue; // deux formats de même distance le même jour au même endroit : le premier suffit
    vusLot.add(kl);
    nouvelles.push({
      name: p.nom, type: typeDe(p.trail ? "trail" : null, p.km), city: ville, department: p.departement, region: p.region,
      date: p.date, date_confirmee: true, distance_km: p.km, elevation_gain_m: p.dplus, heure_depart: p.heure,
      latitude: p.commune.latitude, longitude: p.commune.longitude, organization: null,
      registration_url: p.lien, inscription_url: p.lien,
      source_id: p.sourceId, source_createur: CREATEUR_TICKRACE, source_date_maj: o.maintenant.slice(0, 10), source_maj_at: o.maintenant,
    });
    ex(bilan.exemples.nouvelles, `${p.date} ${p.heure ?? "--:--"} ${p.nom} — ${ville}, ${p.km} km${p.dplus ? `, ${p.dplus} m D+` : ""}`);
  }
  // Après la fin de l'essai : plus aucun ajout ni lien posé, seulement les retraits.
  if (bilan.essaiTermine) { nouvelles.length = 0; completer.length = 0; }
  bilan.nouvelles = nouvelles.length; bilan.liensCompletes = completer.length; bilan.misesAJour = majDates.length;

  // 5. Les retraits (condition 2) : à venir, absents de la liste. Les courses passées ne bougent pas.
  const retraits = propres.lignes.filter((r) => String(r.date ?? "") >= o.aujourdhui && !voulues.has(r.source_id));
  const liensMorts = nosLiens.filter((r) => String(r.date ?? "") >= o.aujourdhui && !evenementsPresents.has(identifiantDeLien(r.inscription_url) ?? ""));
  bilan.aRetirer = retraits.length; bilan.liensARetirer = liensMorts.length;
  for (const r of retraits) ex(bilan.exemples.aRetirer, `${String(r.date).slice(0, 10)} ${r.name}`);
  for (const r of liensMorts) ex(bilan.exemples.aRetirer, `${String(r.date).slice(0, 10)} ${r.name} (lien seulement)`);
  const enPlace = propres.lignes.filter((r) => String(r.date ?? "") >= o.aujourdhui).length + nosLiens.length;
  const max = o.maxRetraits ?? seuilRetraits(enPlace);
  // Déjà fermées : suppression refusée un jour précédent, liens déjà effacés (étape 6). Elles sont
  // retentées chaque jour, mais ne comptent pas dans le seuil : sinon quelques courses liées à un
  // résultat bloqueraient pour toujours tous les autres retraits.
  const dejaFermees = retraits.filter((r) => !r.inscription_url && !r.registration_url).length;
  const aCompter = retraits.length - dejaFermees + liensMorts.length;
  const tropDeRetraits = aCompter > max;

  if (!o.ecrire) {
    if (tropDeRetraits) return { ...bilan, erreur: `ARRÊT des retraits : ${aCompter} à retirer (seuil ${max}) — la liste a peut-être changé de forme` };
    return bilan;
  }

  // 6. Écritures, chaque erreur lue (Supabase la RETOURNE).
  const echec = (quoi: string, e: { message: string }, status?: number) => ({ ...bilan, erreur: `${quoi} : ${e.message}`, passager: estErreurTransitoire(e, status) });
  for (const lot of lots(nouvelles)) {
    const { error, status } = await admin.from("races").insert(lot);
    if (error) return echec("ajout refusé", error, status);
  }
  for (const c of completer) {
    const { error, status } = await admin.from("races").update(c.maj).eq("id", c.id);
    if (error) return echec("lien non complété", error, status);
  }
  for (const m of majDates) {
    const { error, status } = await admin.from("races").update(m.maj).eq("id", m.id);
    if (error) return echec("date non suivie", error, status);
  }
  for (const ids of lots(presentes)) {
    const { error, status } = await admin.from("races").update({ source_date_maj: o.maintenant.slice(0, 10), source_maj_at: o.maintenant }).in("id", ids);
    if (error) return echec("date du relevé non écrite", error, status);
  }
  if (tropDeRetraits) {
    return { ...bilan, erreur: `ARRÊT des retraits : ${aCompter} à retirer (seuil ${max}). Rien n'est retiré — la liste a peut-être changé de forme : relire le plan à blanc.` };
  }
  for (const lot of lots(retraits)) {
    const { error } = await admin.from("races").delete().in("id", lot.map((r) => r.id)).like("source_id", "tickrace:%");
    if (!error) { bilan.retirees += lot.length; continue; }
    // Une seule course liée ailleurs (race_results, ghost_runner_sessions : clés sans « on delete »)
    // fait refuser tout le lot. Repli ligne par ligne : la course impossible à supprimer est sautée
    // et signalée (la route la journalise une fois par jour), les autres partent quand même.
    for (const r of lot) {
      const { error: e1 } = await admin.from("races").delete().eq("id", r.id).like("source_id", "tickrace:%");
      if (!e1) { bilan.retirees++; continue; }
      // Condition 2 (« retirée, ou signalée comme close ») : à défaut de la supprimer, la course ne mène
      // plus à une inscription close chez TickRace — ses liens d'inscription (tous posés par nous) sont
      // effacés. Si la base refuse aussi, le journal le dit.
      const { error: e2 } = await admin.from("races").update({ inscription_url: null, registration_url: null })
        .eq("id", r.id).like("source_id", "tickrace:%");
      const suite = e2 ? `liens NON effacés : ${e2.message}` : "liens d'inscription effacés";
      // Le suffixe AVANT le message d'erreur : la coupe à 300 caractères ne peut pas le faire disparaître.
      bilan.nonRetirees.push(`${String(r.date ?? "").slice(0, 10)} ${r.name ?? ""} (${r.id}) — ${suite} — suppression refusée : ${e1.message}`.slice(0, 300));
    }
  }
  for (const r of liensMorts) {
    const maj: Record<string, null> = { inscription_url: null };
    if (r.registration_url === r.inscription_url) maj.registration_url = null;
    const { error, status } = await admin.from("races").update(maj).eq("id", r.id);
    if (error) return echec("lien non retiré", error, status);
    bilan.liensRetires++;
  }
  return bilan;
}

/** Lecture + vérification du fichier, puis synchronisation : ce que fait la route chaque jour. */
export async function relireTickRace(admin: SupabaseClient, o: Options, lire: () => Promise<LectureListe> = () => lireListeTickRace()):
  Promise<BilanTickRace | { erreur: string; passager: boolean; lecture: true }> {
  const l = await lire();
  if (!l.ok) return { erreur: `liste illisible (${l.raison}) : rien n'est ajouté ni retiré`, passager: l.passager, lecture: true };
  const c = lireCatalogue(l.texte);
  if (!c.ok) return { erreur: `liste refusée (${c.raison}) : rien n'est ajouté ni retiré`, passager: false, lecture: true };
  return synchroniserTickRace(admin, c.catalogue, o);
}
