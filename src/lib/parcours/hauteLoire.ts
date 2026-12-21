import { createHash } from "node:crypto";

/**
 * LES PARCOURS DU DÉPARTEMENT DE LA HAUTE-LOIRE ET LEURS TROIS CONDITIONS. Deux accords écrits du Département :
 * le 03/12/2026, la licence CC BY-ND 4.0 et l'ouverture de l'API ; le 07/12/2026, les trois conditions ci-dessous
 * et les traitements techniques validés (simplification d'affichage à moins de 5 m, distance du Département).
 *
 * Le Département a autorisé l'intégration de ses itinéraires (API Geotrek du PDESI, CC BY-ND 4.0) à trois
 * conditions, tenues ici et dans `scripts/parcours-sources-ouvertes.ts` (`lireHauteLoire`) :
 *  1. citer l'ORIGINE (« Département de la Haute-Loire ») ET la PROPRIÉTÉ : l'intercommunalité qui a créé
 *     l'itinéraire (champ `structure` de l'API), sur chaque fiche, dans chaque GPX et dans les mentions ;
 *  2. garder le NOM et le NUMÉRO tels quels (« T01 - … ») : aucun des embellissements de nom du catalogue
 *     (`nomOuvert`, `reparerNom`) ne s'y applique ;
 *  3. reprendre LEURS mises à jour : la relecture hebdomadaire (`/api/cron/parcours-haute-loire`) masque un
 *     itinéraire impraticable, retiré, dépublié ou dont le Département a publié une nouvelle version (chemin ou
 *     distance), le temps que `scripts/parcours-haute-loire-reprendre.ts` reprenne cette version (nous ne
 *     modifions jamais le chemin ni la distance nous-mêmes). Une lecture ratée, incomplète ou vide ne masque
 *     rien et n'écrit rien.
 *
 * Module serveur (node:crypto) : jamais importé par un composant client.
 */

export const HL_LICENCE = "CC BY-ND 4.0";
export const HL_API = "https://admin.sportsnature.hauteloire.fr/api/v2";
/** Préfixe de `cle_source` des fiches de la Haute-Loire : `ouv-haute-loire-<uuid de l'API>`. */
export const HL_PREFIXE_CLE = "ouv-haute-loire-";

/**
 * PROPRIÉTAIRES repris (liste FERMÉE) : l'identifiant de l'API et le nom CITÉ sur la fiche, TEL QUE /api/v2/structure/
 * le donne (relevé du 14/12/2026 : tests/fixtures/haute-loire-structure-2026-12-14.json). Aucun sigle développé, aucun
 * article ajouté : on cite la structure comme le Département la nomme (« CD43 » est le Département lui-même).
 * Le n° 1, CDRP43, est le comité de la FFRandonnée : jamais repris. Une structure nouvelle reste dehors jusqu'à relecture.
 */
export const HAUTE_LOIRE_STRUCTURES: Readonly<Record<number, string>> = {
  2: "CD43",
  3: "CAPEV",
  4: "CC Mézenc Loire Meygal",
  5: "CC Cayres Pradelles",
  6: "CC Brioude Sud Auvergne",
  7: "CC des SUCS",
  8: "CC Loire Semene",
  10: "CC Marches du Velay Rochebaron",
  43: "CC Haut Lignon",
  76: "Auzon Communauté",
  109: "CC Rives du Haut Allier",
  110: "CC Haut Pays du Velay",
};
/** Pratiques reprises : 6 Trail, 1 VTT, 14 Gravel, 2 Vélo, 15 Route des Savoir-Faire à vélo. Écartées : 4 Randonnées (PR), 8 Grandes Randonnées, 3 Équestre. */
export const HAUTE_LOIRE_PRATIQUES: Readonly<Record<number, "Trail" | "VTT" | "Vélo (Route)">> = { 6: "Trail", 1: "VTT", 14: "VTT", 2: "Vélo (Route)", 15: "Vélo (Route)" };
/** Réseaux admis (liste FERMÉE) : 4 VTT, 7 Gravel, ou aucun. Écartés : ceux de la FFRandonnée (2 PR, 3 GRP,
 *  6 GR), 5 Piste équestre, et tout réseau nouveau jusqu'à relecture. */
export const HAUTE_LOIRE_RESEAUX_ADMIS: ReadonlySet<number> = new Set([4, 7]);

const nb = (v: unknown) => (typeof v === "number" ? v : Number.NaN);

/** Le propriétaire cité d'une structure de l'API, ou `null` (hors de la liste fermée). */
export const proprietaireDe = (structure: unknown): string | null => HAUTE_LOIRE_STRUCTURES[nb(structure)] ?? null;

/**
 * Le nom du Département TEL QUEL (condition 2) : seuls les blancs en trop sont retirés (« Le suc  de Méalet »,
 * deux espaces dans l'API). Ni casse changée, ni commune ajoutée, ni numéro retiré.
 */
export const nomHauteLoire = (name: unknown): string => {
  const fr = name && typeof name === "object" ? (name as Record<string, unknown>).fr : name;
  return (typeof fr === "string" ? fr : "").trim().replace(/\s+/g, " ");
};

/** La distance de la fiche : `length_2d` du Département (m), arrondie UNE fois au centième de km. */
export const distanceDuDepartement = (length2dM: unknown): number | null => {
  const m = nb(length2dM);
  return Number.isFinite(m) && m > 0 ? Math.round(Math.round((m / 1000) * 1e6) / 1e4) / 100 : null;
};

type LL = [number, number];
/** Toutes les lignes d'une géométrie GeoJSON (LineString, MultiLineString, GeometryCollection), en 2D. */
export function lignesDe(g: unknown): LL[][] {
  const o = g as { type?: string; coordinates?: unknown; geometries?: unknown[] } | null;
  if (!o) return [];
  const l = (c: unknown) => (Array.isArray(c) ? c.map((q) => [Number((q as number[])[0]), Number((q as number[])[1])] as LL) : []);
  if (o.type === "LineString") return [l(o.coordinates)];
  if (o.type === "MultiLineString") return Array.isArray(o.coordinates) ? o.coordinates.map(l) : [];
  if (o.type === "GeometryCollection") return (o.geometries ?? []).flatMap(lignesDe);
  return [];
}

/**
 * L'EMPREINTE du chemin publié par le Département (positions au 1e-5°, ≈ 1 m, sans l'altitude) : gardée sur la
 * fiche à l'import, elle dit si une version publiée plus tard a changé le chemin.
 */
export const empreinteTrace = (geometrie: unknown): string =>
  createHash("sha1").update(JSON.stringify(lignesDe(geometrie).map((s) => s.map(([x, y]) => [Math.round(x * 1e5), Math.round(y * 1e5)])))).digest("hex").slice(0, 16);

/** Un itinéraire tel que la liste allégée de l'API le rend (champs demandés par `URL_LISTE`). */
export type ItineraireApi = {
  id: number; uuid: string; name?: unknown; structure?: unknown; update_datetime?: unknown; impracticable?: unknown;
  published?: unknown; practice?: unknown; networks?: unknown; length_2d?: unknown;
};

/** Publié en français, propriétaire, pratique et réseaux dans les listes fermées (sans le CDRP43 ni la FFRandonnée). */
export function dansLesListes(p: Pick<ItineraireApi, "published" | "structure" | "practice" | "networks">): boolean {
  const publie = (p.published as Record<string, unknown> | undefined)?.fr === true;
  const reseaux = Array.isArray(p.networks) ? (p.networks as unknown[]).map(nb) : [];
  return publie && proprietaireDe(p.structure) !== null && nb(p.practice) in HAUTE_LOIRE_PRATIQUES
    && reseaux.every((r) => HAUTE_LOIRE_RESEAUX_ADMIS.has(r));
}

/** La liste ALLÉGÉE (sans géométrie, ≈ 240 ko pour ~820 itinéraires) : de quoi juger chaque fiche. */
export const URL_LISTE = `${HL_API}/trek/?format=json&page_size=10000&fields=id,uuid,name,structure,update_datetime,impracticable,published,practice,networks,length_2d`;
/** Une fiche de l'API avec son chemin, lue seulement pour un itinéraire modifié depuis l'import. */
export const urlItineraire = (id: number) => `${HL_API}/trek/${id}/?format=json&fields=id,uuid,geometry,length_2d,update_datetime`;

/** Une lecture de l'API inutilisable : RIEN n'est masqué ni écrit. `passager` : réessayer peut réussir. */
export class ErreurLectureHL extends Error {
  constructor(message: string, readonly statut: number | null, readonly passager: boolean) { super(message); }
}

/**
 * La liste rendue par l'API, CONTRÔLÉE : complète (`count` = reçus, pas de page suivante), non vide, chaque
 * itinéraire avec son `uuid`. Sinon une `ErreurLectureHL` : une lecture tronquée ferait passer des fiches pour
 * « retirées par le Département ».
 */
export function validerListe(brut: unknown): ItineraireApi[] {
  const b = brut as { count?: unknown; next?: unknown; results?: unknown } | null;
  if (!b || !Array.isArray(b.results)) throw new ErreurLectureHL("réponse sans liste « results »", null, false);
  const r = b.results as ItineraireApi[];
  if (typeof b.next === "string" && b.next.trim()) throw new ErreurLectureHL(`page suivante non lue (${b.next})`, null, false);
  if (typeof b.count !== "number" || b.count !== r.length) throw new ErreurLectureHL(`${r.length} itinéraires reçus sur ${String(b.count)} annoncés (liste tronquée)`, null, false);
  if (r.length === 0) throw new ErreurLectureHL("liste vide", null, false);
  if (r.some((p) => !p || typeof p.uuid !== "string" || !p.uuid)) throw new ErreurLectureHL("itinéraire sans uuid", null, false);
  return r;
}

/** Une fiche du catalogue qui vient du Département (champs écrits par l'import). */
export type FicheHL = {
  osm_id: number; cle_source: string; nom: string; distance_km: number; licence?: string;
  proprietaire?: string; maj_source?: string; empreinte_source?: string;
};
export const estFicheHL = (p: { licence?: unknown; cle_source?: unknown }): boolean =>
  p.licence === HL_LICENCE && typeof p.cle_source === "string" && p.cle_source.startsWith(HL_PREFIXE_CLE);
export const uuidDe = (cleSource: string) => cleSource.slice(HL_PREFIXE_CLE.length);

export type RaisonMasque = "impraticable" | "retiré par le Département" | "dépublié ou hors des listes relues" | "nouvelle version à reprendre";

/** Ce que la relecture décide pour une fiche : masquée (et pourquoi), et ce que le Département a changé. */
export type EtatHL = {
  cle_source: string;
  masque: boolean;
  raison: RaisonMasque | null;
  /** Le nom du Département quand il diffère de la fiche (repris sans attendre la réimportation). */
  nom: string | null;
  /** Le propriétaire quand il a changé de structure (dans la liste fermée). */
  proprietaire: string | null;
  /** `update_datetime` de l'API au moment de la relecture. */
  maj_source: string | null;
};

const apres = (a: unknown, b: string | undefined) => {
  const ta = Date.parse(String(a ?? "")), tb = Date.parse(String(b ?? ""));
  // Une fiche sans date d'import est traitée comme plus ancienne que toute version publiée.
  return Number.isFinite(ta) && (!Number.isFinite(tb) || ta > tb);
};

/** Les fiches dont le Département a publié une version PLUS RÉCENTE que celle importée (à relire avec leur chemin). */
export function modifiees(fiches: FicheHL[], liste: ItineraireApi[]): ItineraireApi[] {
  const parUuid = new Map(liste.map((p) => [p.uuid, p]));
  return fiches.flatMap((f) => { const p = parUuid.get(uuidDe(f.cle_source)); return p && apres(p.update_datetime, f.maj_source) ? [p] : []; });
}

/**
 * L'ÉTAT de chaque fiche (pur : testé). `chemins` : l'empreinte du chemin publié aujourd'hui, pour les itinéraires
 * modifiés qu'on a pu relire ; un modifié non relu garde sa fiche visible (il sera relu au passage suivant), sauf
 * si sa distance a changé, ce que la liste dit déjà.
 */
export function etatsHL(fiches: FicheHL[], liste: ItineraireApi[], chemins: Map<string, string> = new Map()): EtatHL[] {
  const parUuid = new Map(liste.map((p) => [p.uuid, p]));
  return fiches.map((f) => {
    const p = parUuid.get(uuidDe(f.cle_source));
    const e: EtatHL = { cle_source: f.cle_source, masque: false, raison: null, nom: null, proprietaire: null, maj_source: p ? String(p.update_datetime ?? "") || null : null };
    const masquer = (raison: RaisonMasque) => ({ ...e, masque: true, raison });
    if (!p) return masquer("retiré par le Département");
    if (!dansLesListes(p)) return masquer("dépublié ou hors des listes relues");
    const nom = nomHauteLoire(p.name);
    if (nom && nom !== f.nom) e.nom = nom;
    const prop = proprietaireDe(p.structure);
    if (prop && prop !== f.proprietaire) e.proprietaire = prop;
    if (p.impracticable === true) return masquer("impraticable");
    if (apres(p.update_datetime, f.maj_source)) {
      const km = distanceDuDepartement(p.length_2d);
      if (km !== null && km !== f.distance_km) return masquer("nouvelle version à reprendre");
      const c = chemins.get(p.uuid);
      if (c && c !== f.empreinte_source) return masquer("nouvelle version à reprendre");
    }
    return e;
  });
}

/**
 * Le garde-fou d'une relecture sans surveillance (comme `scripts/garde-fous.ts`) : au-delà de `max` fiches
 * masquées d'un coup, la source a peut-être changé de forme ; rien n'est écrit. `null` : on peut écrire.
 */
export function arretSiTropDeMasques(etats: EtatHL[], max: number): string | null {
  const n = etats.filter((e) => e.masque).length;
  return n > max ? `ARRÊT : ${n} fiches de la Haute-Loire à masquer (seuil ${max}). Rien n'est écrit : relire l'API à la main.` : null;
}
/** Le seuil par défaut : 10 % des fiches, au moins 10. */
export const seuilMasques = (nFiches: number) => Math.max(10, Math.ceil(nFiches * 0.1));
/**
 * Le seuil d'un appel : `?max=` s'il est un entier positif ou nul, sinon le seuil par défaut. Absent (`null`) ou vide,
 * il ne vaut PAS 0 : `Number(null)` et `Number("")` valent 0, et la relecture du 21/12/2026 s'est arrêtée à
 * 13 fiches « sur un seuil de 0 » au lieu de 25.
 */
export const seuilDemande = (param: string | null, nFiches: number): number =>
  param !== null && /^\d+$/.test(param.trim()) ? Number(param) : seuilMasques(nFiches);

type Lecteur = (url: string) => Promise<Response>;

/** Lit la liste allégée ; une réponse non 2xx ou illisible lève une `ErreurLectureHL` (rien n'est écrit). */
export async function lireListe(lire: Lecteur): Promise<ItineraireApi[]> {
  let r: Response;
  try { r = await lire(URL_LISTE); } catch (e) { throw new ErreurLectureHL(`API injoignable (${(e as Error).message})`, null, true); }
  if (!r.ok) throw new ErreurLectureHL(`API : HTTP ${r.status}`, r.status, [408, 429, 500, 502, 503, 504].includes(r.status));
  let brut: unknown;
  try { brut = await r.json(); } catch { throw new ErreurLectureHL("API : réponse illisible", r.status, true); }
  return validerListe(brut);
}

/**
 * TOUR DE RÔLE des chemins à relire (pur : testé). Un itinéraire modifié dont le chemin est relu IDENTIQUE reste
 * « modifié » jusqu'à la reprise dans data/ : prendre toujours les `max` premiers relirait chaque semaine les mêmes
 * et laisserait les suivants jamais relus (famine, relecture du 14/12/2026). La liste est rangée par uuid et le
 * départ avance de `max` chaque semaine (`semaine` : numéro de semaine depuis l'époque Unix) : en ⌈n / max⌉
 * semaines, chaque itinéraire modifié a été relu, TANT QUE la liste des modifiés ne change pas : un itinéraire
 * qui entre ou sort (nouvelle mise à jour, reprise dans data/) décale le rang des autres, et l'un d'eux peut alors
 * attendre quelques semaines de plus. Aucune garantie de délai n'est donc promise ; le reliquat en attente figure au bilan (`cheminsNonRelus`).
 */
export function tourDeRole<T extends { uuid: string }>(aRelire: T[], max: number, semaine: number): T[] {
  const n = aRelire.length;
  if (n <= max) return aRelire;
  const ranges = [...aRelire].sort((a, b) => (a.uuid < b.uuid ? -1 : a.uuid > b.uuid ? 1 : 0));
  const depart = (((Math.floor(semaine) * max) % n) + n) % n;
  return Array.from({ length: max }, (_, i) => ranges[(depart + i) % n]);
}
/** Le numéro de semaine (depuis le jeudi 01/01/1970) d'un instant : il change chaque semaine, à heure fixe. */
export const semaineDe = (quand: Date): number => Math.floor(quand.getTime() / (7 * 86_400_000));

/**
 * L'empreinte du chemin publié aujourd'hui pour chaque itinéraire modifié, au plus `max` lectures (une par
 * itinéraire, une pause entre deux : l'API est celle du Département), à tour de rôle (`tourDeRole`, semaine
 * `semaine`). Un itinéraire illisible est simplement absent du résultat (il reste visible et sera relu au passage
 * suivant). `echeance` (horodatage en ms, horloge `maintenant`) : aucune lecture ne COMMENCE après ; le reste est
 * compté dans `nonRelus` et `interrompu` le dit (budget de temps de la fonction serveur). `rates` : les itinéraires
 * DU LOT de la semaine qui n'ont pas été relus (lecture ratée, réponse d'un autre itinéraire, ou arrêt au budget) ;
 * ceux hors du lot attendent leur tour (`tourDeRole`) et ne sont pas un manque.
 */
export async function lireChemins(lire: Lecteur, aRelire: ItineraireApi[], max: number, pauseMs = 500,
  opts: { semaine?: number; echeance?: number; maintenant?: () => number } = {}): Promise<{ chemins: Map<string, string>; nonRelus: number; interrompu: boolean; rates: number }> {
  const chemins = new Map<string, string>();
  const maintenant = opts.maintenant ?? Date.now;
  const lot = tourDeRole(aRelire, max, opts.semaine ?? 0);
  let interrompu = false;
  for (const [i, p] of lot.entries()) {
    if (i && pauseMs) await new Promise((res) => setTimeout(res, pauseMs));
    if (opts.echeance != null && maintenant() >= opts.echeance) { interrompu = true; break; }
    try {
      const r = await lire(urlItineraire(p.id));
      if (!r.ok) continue;
      const d = (await r.json()) as { uuid?: string; geometry?: unknown };
      if (d.uuid === p.uuid && lignesDe(d.geometry).some((s) => s.length >= 2)) chemins.set(p.uuid, empreinteTrace(d.geometry));
    } catch { /* relu au passage suivant */ }
  }
  return { chemins, nonRelus: aRelire.length - chemins.size, interrompu, rates: lot.length - chemins.size };
}

/** L'état relu, tel que la table `parcours_etat_source` le garde. */
export type EtatLu = Pick<EtatHL, "masque" | "nom" | "proprietaire">;

/**
 * Le catalogue vu par le coureur (pur : testé) : les fiches masquées par la relecture disparaissent, et le nom ou le
 * propriétaire changés par le Département remplacent ceux de la fiche. `idParCle` : `cle_source` → identifiant.
 */
export function appliquerEtats<T extends { id: number; nom: string; proprietaire?: string }>(items: T[], idParCle: Map<string, number>, etats: Map<string, EtatLu>): T[] {
  const parId = new Map<number, EtatLu>();
  for (const [cle, e] of etats) { const id = idParCle.get(cle); if (id != null) parId.set(id, e); }
  if (!parId.size) return items;
  return items.flatMap((p) => {
    const e = parId.get(p.id);
    if (!e) return [p];
    if (e.masque) return [];
    return [{ ...p, ...(e.nom ? { nom: e.nom } : {}), ...(e.proprietaire ? { proprietaire: e.proprietaire } : {}) }];
  });
}

/**
 * La fiche est-elle masquée par la relecture (pur : testé) ? Sert à /api/parcours/geometry : le tracé d'un itinéraire
 * impraticable, retiré ou republié ne se télécharge plus. État illisible (`null`) : rien n'est masqué, comme la liste.
 */
export const traceMasque = (cleSource: string | null | undefined, etats: Map<string, EtatLu> | null): boolean =>
  !!cleSource && etats?.get(cleSource)?.masque === true;
