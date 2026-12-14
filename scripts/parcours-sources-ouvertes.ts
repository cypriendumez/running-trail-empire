/**
 * LES SOURCES OUVERTES DE PARCOURS (métropoles, villes, parcs, départements) — 28/11/2026.
 *
 * Cyprien : « quand je vais à Lille il met aucun parcours de running… trouve bien plus de
 * parcours, vérifie à chaque fois, aucune erreur et aucun doublon ». Chaque jeu ci-dessous a été
 * relu À SA SOURCE : licence permettant l'usage commercial avec attribution (Licence Ouverte /
 * Etalab, ou ODbL — le catalogue est lui-même sous ODbL, data/LICENCE.md), page de la licence
 * notée dans `page`. Écartés : les jeux sans licence écrite, les API Geotrek sans licence (seul
 * l'export publié sur data.gouv.fr porte la sienne), l'équestre, l'alpinisme, la moto, les réseaux
 * « points-nœuds », et tout ce qui relève de la FFRandonnée (`marqueFfrandonnee`).
 *
 * Chaque adaptateur rend des candidats bruts ; la mesure (chaînage, tracé troué refusé, altitude
 * IGN, commune, sport) et le dédoublonnage sont ceux de l'import national (parcours-importer.ts).
 */
import { readFileSync, readdirSync, existsSync, mkdirSync } from "node:fs";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { dansLesListes, nomHauteLoire, proprietaireDe, empreinteTrace, HAUTE_LOIRE_PRATIQUES } from "../src/lib/parcours/hauteLoire";
import { versWgs84, systemeDe, projectionDuPrj, lireWkb, hexEnOctets, lireShp, lireDbf, lireGpx, lireWkt, lireCsv } from "./parcours-formats";

type LL = [number, number];
type Geometrie = { type: string; coordinates?: unknown; geometries?: Geometrie[] };
type Objet = { properties: Record<string, unknown>; geometry: Geometrie | null };

/** Le sport donné par la source : précis (`Running`, `Trail`…), « à pied » (le relief tranche), ou `null` (écarté). */
export type Indice = "Running" | "Trail" | "VTT" | "Vélo (Route)" | "à pied" | null;

/** `longueurKm` : la longueur que la SOURCE annonce, quand elle la donne (contrôle du tracé à l'import). */
export type CandidatOuvert = { id: string; nom: string; indice: Indice; segments: LL[][]; reseau?: string; longueurKm?: number | null;
  /** Haute-Loire (accord du 07/12/2026) : propriétaire cité, version de l'API et empreinte du chemin importé. */
  hauteLoire?: { proprietaire: string; majSource: string; empreinte: string } };

export type SourceOuverte = {
  cle: string;                 // court, stable : entre dans l'identifiant de chaque parcours
  url: string;
  attribution: string;         // « Producteur, jeu (date) » : la Licence Ouverte exige source ET date
  /**
   * « Licence Ouverte » sans version : telle que le producteur l'affiche (Noisy-le-Grand), page Etalab.
   * « CC BY-ND 4.0 » : la seule licence non ouverte admise, pour la Haute-Loire seulement (décision de Cyprien du
   * 03/12/2026, sur l'accord écrit du Département) ; ces parcours sont exclus de l'ODbL du catalogue (data/LICENCE.md).
   */
  licence: "Licence Ouverte 2.0" | "Licence Ouverte 1.0" | "Licence Ouverte" | "ODbL 1.0" | "CC BY-ND 4.0";
  page: string;                // où la licence est écrite
  lire: (objets: Objet[]) => CandidatOuvert[];
  /**
   * Le fichier téléchargé n'est pas un GeoJSON en WGS 84 (Shapefile, GeoPackage, GPX, WKB,
   * Lambert 93…) : `charger` le lit en objets GeoJSON en [longitude, latitude].
   */
  charger?: (fichier: string) => Objet[];
  /** Fichiers voisins publiés à part (le .dbf et le .prj d'un Shapefile) : gardés en `<fichier>.<extension>`. */
  complements?: string[];
  /**
   * Lignes écartées NOMMÉMENT après un visa juridique (nom tel que la source le donne) : la ligne d'un tiers
   * (PR d'un plan départemental, tronçon de véloroute, tracé hors du territoire du producteur) ou une réserve
   * laissée à la décision de Cyprien. Un nom absent de la source fait échouer l'import (le visa ne viserait rien).
   */
  ecartesAuVisa?: string[];
  /**
   * La distance AFFICHÉE est celle que la source annonce (`longueurKm`), pas celle remesurée sur le tracé : le
   * Département de la Haute-Loire demande de ne pas modifier ses itinéraires, distance comprise (03/12/2026).
   * Le tracé reste contrôlé contre elle à l'import (± 15 %).
   */
  distanceAnnoncee?: true;
};

/** Toutes les lignes d'une géométrie (LineString, MultiLineString, GeometryCollection). */
export function lignes(g: Geometrie | null | undefined): LL[][] {
  if (!g) return [];
  if (g.type === "LineString") return [g.coordinates as LL[]];
  if (g.type === "MultiLineString") return g.coordinates as LL[][];
  if (g.type === "GeometryCollection") return (g.geometries ?? []).flatMap(lignes);
  return [];
}

const txt = (v: unknown) => (v == null || v === "None" ? "" : String(v)).trim();
/** Une longueur annoncée par la source, en km (`facteur` 0,001 pour des mètres) ; illisible ou nulle = `null`. */
const km = (v: unknown, facteur = 1) => { const n = Number(txt(v).replace(",", ".").replace(/\s*km$/i, "")); return Number.isFinite(n) && n > 0 ? Math.round(n * facteur * 1000) / 1000 : null; };

/** « À pied », « Pédestre », « pedestre », « A pied », « piéton » … */
export function indiceDePratique(p: string): Indice {
  const s = p.toLowerCase();
  if (/équestre|equestre|cheval|alpinisme|moto|points?-n(œ|oe)uds|raquette|ski/.test(s)) return null;
  if (/trail/.test(s)) return "Trail";
  if (/vtt|gravel/.test(s)) return "VTT";
  if (/running|jogging|course/.test(s)) return "Running";
  if (/v[ée]lo|cyclo/.test(s)) return "Vélo (Route)";
  if (/pied|p[ée]destre|pi[ée]ton|marche|randonn/.test(s)) return "à pied";
  return null;
}

// ── Chargeurs des formats autres que le GeoJSON en WGS 84 (28/11/2026, soir) ─────────────────
const multi = (lignes: LL[][]): Geometrie => ({ type: "MultiLineString", coordinates: lignes });

/** Les coordonnées d'une géométrie converties (2D : l'altitude de la source n'est pas reprise). */
function convertir(g: Geometrie | null, f: (p: [number, number]) => LL): Geometrie | null {
  if (!g) return null;
  return multi(lignes(g).map((l) => l.map((p) => f([p[0], p[1]]))));
}

/** Un GeoJSON dans un autre système (Lambert 93…), ou dans un autre encodage que l'UTF-8. */
export const geojson = (srid: number, encodage: BufferEncoding = "utf8") => (fichier: string): Objet[] => {
  const j = JSON.parse(readFileSync(fichier, encodage)) as { features?: Objet[]; crs?: { properties?: { name?: string } } };
  const declare = j.crs?.properties?.name ? systemeDe(j.crs.properties.name) : null;
  if (declare != null && declare !== srid) throw new Error(`${fichier} : système ${declare}, ${srid} attendu`);
  const f = versWgs84(srid);
  return (j.features ?? []).map((o) => ({ properties: o.properties ?? {}, geometry: convertir(o.geometry, f) }));
};

/** L'archive décompressée UNE fois à côté du fichier (`<fichier>.x/`) ; ses fichiers, par chemin. */
function archive(fichier: string): string[] {
  const d = `${fichier}.x`;
  // Python et non `unzip` : un nom de fichier accentué en CP437 (« petite_randonnée.shp ») fait
  // échouer `unzip` sur macOS (« Illegal byte sequence »).
  if (!existsSync(d)) { mkdirSync(d, { recursive: true }); execFileSync("python3", ["-I", "-c", "import sys, zipfile; zipfile.ZipFile(sys.argv[1]).extractall(sys.argv[2])", fichier, d]); }
  return (readdirSync(d, { recursive: true }) as string[]).map((x) => path.join(d, x));
}
const unSeul = (fichiers: string[], motif: RegExp, quoi: string) => {
  const t = fichiers.filter((f) => motif.test(path.basename(f)));
  if (t.length !== 1) throw new Error(`${quoi} : ${t.length} fichiers pour ${motif}`);
  return t[0];
};

export const geojsonDansZip = (motif: RegExp, srid = 4326) => (fichier: string) => geojson(srid)(unSeul(archive(fichier), motif, fichier));

/** Un Shapefile de polylignes dans une archive : système lu dans le .prj (inconnu = erreur), encodage dans le .cpg. */
export const shpDansZip = (motif: RegExp) => (fichier: string): Objet[] => {
  const shp = unSeul(archive(fichier), motif, fichier);
  const base = shp.slice(0, -4);
  const voisin = (ext: string) => [base + ext, base + ext.toUpperCase()].find(existsSync);
  const prj = voisin(".prj"), cpg = voisin(".cpg");
  if (!prj) throw new Error(`${shp} : pas de .prj, système de coordonnées inconnu`);
  const f = projectionDuPrj(readFileSync(prj, "utf8"));
  const enc = cpg && /utf-?8/i.test(readFileSync(cpg, "utf8")) ? "utf-8" : "latin1";
  const geo = lireShp(readFileSync(shp)), table = lireDbf(readFileSync(voisin(".dbf")!), enc);
  if (geo.length !== table.length) throw new Error(`${shp} : ${geo.length} formes pour ${table.length} lignes`);
  return geo.map((l, i) => ({ properties: table[i], geometry: multi(l.map((x) => x.map(f))) })).filter((o) => !o.properties.__supprime__);
};

/** Un Shapefile publié fichier par fichier (`complements`) : `<fichier>` est le .shp, `<fichier>.dbf` et `<fichier>.prj` ses voisins. */
export const shpSepare = () => (fichier: string): Objet[] => {
  const prj = `${fichier}.prj`;
  if (!existsSync(prj)) throw new Error(`${fichier} : pas de .prj, système de coordonnées inconnu`);
  const f = projectionDuPrj(readFileSync(prj, "utf8"));
  const geo = lireShp(readFileSync(fichier)), table = lireDbf(readFileSync(`${fichier}.dbf`), "latin1");
  if (geo.length !== table.length) throw new Error(`${fichier} : ${geo.length} formes pour ${table.length} lignes`);
  return geo.map((l, i) => ({ properties: table[i], geometry: multi(l.map((x) => x.map(f))) })).filter((o) => !o.properties.__supprime__);
};

/** Un GeoJSON dont des objets ont une géométrie VIDE mal écrite (`"type":"MultiLineString",}`, Lorient) : réparée en géométrie vide. */
export const geojsonRepare = (fichier: string): Objet[] => {
  const t = readFileSync(fichier, "utf8").replace(/"type":"(Multi)?LineString",\}/g, (_, m) => `"type":"${m ?? ""}LineString","coordinates":[]}`);
  return ((JSON.parse(t) as { features?: Objet[] }).features ?? []).map((o) => ({ properties: o.properties ?? {}, geometry: o.geometry }));
};

/** Une table d'un GeoPackage (lue par sqlite3 en JSON, géométrie en hexadécimal). */
export const gpkg = (table: string, colonne = "geom") => (fichier: string): Objet[] => {
  const sortie = execFileSync("sqlite3", ["-json", fichier, `select *, hex("${colonne}") as geom_hex__ from "${table}"`], { maxBuffer: 1 << 30 }).toString("utf8");
  return (JSON.parse(sortie || "[]") as Record<string, unknown>[]).map((r) => {
    const { lignes: l, srid } = lireWkb(hexEnOctets(String(r.geom_hex__)));
    const f = versWgs84(srid);
    const props = Object.fromEntries(Object.entries(r).filter(([k]) => k !== colonne && k !== "geom_hex__"));
    return { properties: props, geometry: multi(l.map((x) => x.map(f))) };
  });
};

/** Des GPX dans une archive : un objet par trace (`nom` de la trace, `fichier` d'origine). */
export const gpxDansZip = () => (fichier: string): Objet[] => archive(fichier).filter((f) => f.toLowerCase().endsWith(".gpx")).sort()
  .flatMap((f) => lireGpx(readFileSync(f, "utf8")).map((t, i) => ({ properties: { nom: t.nom, fichier: `${path.basename(f, ".gpx")}${i ? `-${i}` : ""}` }, geometry: multi(t.lignes) })));

/** Le « schéma national des itinéraires de randonnée » en CSV, géométrie WKT dans un système donné. */
export const csvWkt = (srid: number, colonne = "geometry") => (fichier: string): Objet[] => {
  const f = versWgs84(srid);
  return lireCsv(readFileSync(fichier, "utf8")).map((r) => ({ properties: r, geometry: multi(lireWkt(r[colonne] ?? "").map((l) => l.map(f))) }));
};

/** Une table JSON dont la géométrie est en (E)WKB hexadécimal, dans `cle` (Nièvre : { Randonnee: [...] }). */
export const jsonWkb = (cle: string, encodage: BufferEncoding, colonne = "geometry") => (fichier: string): Objet[] =>
  ((JSON.parse(readFileSync(fichier, encodage)) as Record<string, Record<string, unknown>[]>)[cle] ?? []).map((r) => {
    const { lignes: l, srid } = lireWkb(hexEnOctets(String(r[colonne] ?? "")));
    return { properties: Object.fromEntries(Object.entries(r).filter(([k]) => k !== colonne)), geometry: multi(l.map((x) => x.map(versWgs84(srid)))) };
  });

/**
 * « PR » comme TYPE de sentier dans le nom (« PR36 Le chemin de Masmolène », « Marais de Trestel
 * PR ») : c'est la numérotation départementale de la petite randonnée, pas le nom. Retiré du nom
 * (la marque n'est jamais affichée) et rendu à la référence ; `marqueFfrandonnee` juge ensuite le
 * nom qui reste. Un nom qui n'est plus qu'un numéro (« Variante PR44 ») est vidé, donc écarté.
 */
export function sansTypePr(nom: string): { nom: string; reseau: string } {
  let n = nom.trim(), reseau = "";
  const tete = /^(?:variante\s+)?PR\s?\d+[a-z]?(?:\s*(?:bis|ter))?\s*[-–:.]?\s*/i.exec(n);
  if (tete) { reseau = tete[0].replace(/variante/i, "").trim(); n = (/^variante/i.test(tete[0]) ? "Variante " : "") + n.slice(tete[0].length); }
  const queue = /\s+PR\s*$/i.exec(n);
  if (queue) { reseau = reseau || "PR"; n = n.slice(0, queue.index); }
  n = n.trim();
  return { nom: /^(variante)?$/i.test(n) ? "" : n, reseau };
}

/** Une pratique « pédestre » d'un nom qui dit autre chose (« Circuit VTT Planot de Loubat »). */
const indiceDuNom = (nom: string, defaut: Indice): Indice => (/\bvtt\b/i.test(nom) ? "VTT" : /\bv[ée]lo\b|cyclo/i.test(nom) ? "Vélo (Route)" : defaut);

const kmEntre = (a: LL, b: LL) => { const r = Math.PI / 180, s = Math.sin(((b[1] - a[1]) * r) / 2) ** 2 + Math.cos(a[1] * r) * Math.cos(b[1] * r) * Math.sin(((b[0] - a[0]) * r) / 2) ** 2; return 12742 * Math.asin(Math.sqrt(s)); };
/** La longueur totale des tronçons (km) : sert de « longueur annoncée » à un itinéraire réuni de tronçons. */
export const kmDesTroncons = (segs: LL[][]) => Math.round(segs.reduce((t, l) => t + l.reduce((u, p, i) => (i ? u + kmEntre(l[i - 1], p) : 0), 0), 0) * 1000) / 1000;

/**
 * Les tronçons d'un même itinéraire réunis (Haute-Garonne, Lorient, Aude…) : la mesure les chaîne et
 * refuse un tracé troué ; `longueurKm` (la somme des tronçons) fait refuser à l'import un chaînage qui
 * en perd une partie sous le seuil du « troué » (relecture du 28/11/2026 : « Sentier Nature -
 * Martres-Tolosane », 1,91 km mesurés pour 7,44 km de tronçons).
 */
function regrouper(os: Objet[], cle: (o: Objet) => string, garder: (o: Objet) => boolean = () => true): Map<string, { objets: Objet[]; segments: LL[][]; longueurKm: number }> {
  const par = new Map<string, { objets: Objet[]; segments: LL[][]; longueurKm: number }>();
  for (const o of os) {
    if (!garder(o)) continue;
    const k = cle(o);
    if (!k) continue;
    const e = par.get(k) ?? { objets: [], segments: [], longueurKm: 0 };
    e.objets.push(o); e.segments.push(...lignes(o.geometry));
    par.set(k, e);
  }
  for (const e of par.values()) e.longueurKm = kmDesTroncons(e.segments);
  return par;
}

/**
 * Un organisme de la FFRandonnée parmi les producteurs (comité départemental, fédération) : écarté.
 * Chaque élément d'une liste est jugé (« LTC,CDRP », relecture du 28/11/2026).
 */
export const producteurFfrandonnee = (p: string) => p.split(/[,;/+&]/).some((x) => /^\s*(CDRP|CDRando|FFRP|FFRandonn|Comit[ée] d[ée]partemental de (la )?randonn)/i.test(x));

/**
 * Un objet d'une source dont UN champ quelconque cite la FFRandonnée ou un de ses comités (relecture
 * du 28/11/2026 : 50 « Balades à roulettes » des Pyrénées-Atlantiques portaient leur producteur, le
 * comité départemental, dans `source_nom` ; l'Ain cite « L'Ain à pied (FFRandonnée) » dans `g_n_prog`).
 * Appliqué à CHAQUE objet de chaque source, avant sa lecture : rien ne dépend du nom du champ.
 */
export function citeFfrandonnee(props: Record<string, unknown>): boolean {
  return Object.values(props).some((v) => typeof v === "string"
    && /(?<![\p{L}])(CDRP\d*|CDRando|FFRP|FFRandonn[ée]e)(?![\p{L}])|comit[ée] (d[ée]partemental )?de (la )?randonn[ée]e|f[ée]d[ée]ration fran[çc]aise de (la )?randonn[ée]e|(homologu|labellis)[ée]e?s?\s+(PR|GR|par la f[ée]d[ée]ration)|(suiv\p{L}*|emprunt\p{L}*|balisage)\s+(\p{L}+\s+){0,3}(du\s+|des\s+)?GR(?![\p{L}])/iu.test(v));
}

/**
 * Un objet balisé, labellisé ou typé « PR » (« petite randonnée », « Promenade et Randonnée »,
 * « Pr (jaune) ») dans un champ de balisage, de réseau, de label, de classe ou de type. Troisième
 * relecture du 28/11/2026 : le label PR® est celui que la FFRandonnée homologue, même quand le nom ne
 * l'affiche pas. Écarté PAR DÉFAUT (règle stricte) ; l'import ne les reprend qu'avec `--avec-pr-pdipr`,
 * sur décision de Cyprien.
 */
export function typePr(props: Record<string, unknown>): boolean {
  return Object.entries(props).some(([k, v]) => /balisage|reseau|r[ée]seau|network|label|classe|type/i.test(k) && typeof v === "string"
    && /(?<![\p{L}])PR(?![\p{L}])|petites?\s+randonn[ée]es?|promenades?\s+et\s+(de\s+)?randonn[ée]es?/iu.test(v));
}

/**
 * Un balisage de GR® (blanc et rouge) ou de GRP® (jaune et rouge), écrit comme la source l'écrit :
 * « Gr (blanc et rouge) », « Jaune et blanc/rouge », « PR GR », « GR® » (relecture du 28/11/2026).
 * Le parcours suit alors un GR® sur tout ou partie de son tracé : écarté.
 */
export const balisageGr = (b: string) =>
  /(?<![\p{L}])GRP?(?![\p{L}])|GR®|blanc[\s/-]*(et)?[\s/-]*rouge|rouge[\s/-]*(et)?[\s/-]*blanc|jaune[\s/-]*(et)?[\s/-]*rouge|rouge[\s/-]*(et)?[\s/-]*jaune/iu.test(b);

/**
 * Département de la Haute-Loire : la base des itinéraires du PDESI (portail « Sports Nature Haute-Loire »),
 * servie par l'API Geotrek que le Département a ouverte à Pacevo le 03/12/2026, sous CC BY-ND 4.0, avec la
 * source « Département de la Haute-Loire », SANS les textes ni les photos (accord écrit, preuve hors dépôt). Second
 * accord écrit du 07/12/2026 : trois conditions (src/lib/parcours/hauteLoire.ts) et traitements techniques validés.
 * Les identifiants ci-dessous sont ceux de l'API, relus le 03/12/2026 (/api/v2/structure/, /trek_practice/,
 * /trek_network/). Listes FERMÉES : une structure ou une pratique nouvelle reste dehors jusqu'à relecture.
 */
// Listes FERMÉES et propriétaires cités : une seule source, partagée avec la relecture hebdomadaire
// (`/api/cron/parcours-haute-loire`). Voir src/lib/parcours/hauteLoire.ts.
export { HAUTE_LOIRE_STRUCTURES, HAUTE_LOIRE_PRATIQUES, HAUTE_LOIRE_RESEAUX_ADMIS } from "../src/lib/parcours/hauteLoire";

/** Vrai si les morceaux d'une géométrie se touchent tous bout à bout (à ~5 m près, la tolérance de
 *  `chainSegmentsMesure`) : un seul tenant, rien à raccorder par un trait droit. */
export function morceauxContigus(segs: LL[][]): boolean {
  const v = segs.filter((s) => s.length >= 2);
  if (v.length <= 1) return true;
  const chef = v.map((_, i) => i);
  const racine = (i: number) => { while (chef[i] !== i) i = chef[i] = chef[chef[i]]; return i; };
  // Grille de 1e-4° : deux bouts à moins de 5e-5° tombent dans la même case ou une voisine.
  const grille = new Map<string, number[]>();
  const proche = (a: LL, b: LL) => Math.abs(a[0] - b[0]) < 5e-5 && Math.abs(a[1] - b[1]) < 5e-5;
  v.forEach((s, i) => {
    for (const x of [s[0], s[s.length - 1]]) {
      const cx = Math.floor(x[0] / 1e-4), cy = Math.floor(x[1] / 1e-4);
      for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++)
        for (const j of grille.get(`${cx + dx},${cy + dy}`) ?? []) {
          const t = v[j];
          if (proche(x, t[0]) || proche(x, t[t.length - 1])) chef[racine(i)] = racine(j);
        }
      const k = `${cx},${cy}`;
      grille.set(k, [...(grille.get(k) ?? []), i]);
    }
  });
  return v.every((_, i) => racine(i) === racine(0));
}

/**
 * Les itinéraires repris de l'API du Département (pur : rejoué par les tests), avec les trois conditions de l'accord
 * du 07/12/2026 : le PROPRIÉTAIRE (intercommunalité, champ `structure`) porté par la fiche, le NOM tel quel, et
 * la date de version et l'empreinte du chemin, pour reprendre les mises à jour du Département. Un itinéraire
 * déclaré impraticable par le Département n'est pas importé.
 */
export function lireHauteLoire(os: Objet[]): CandidatOuvert[] {
  const nb = (v: unknown) => (typeof v === "number" ? v : Number.NaN);
  return os.filter((o) => dansLesListes(o.properties) && o.properties.impracticable !== true).flatMap((o) => {
    const p = o.properties;
    // Le nom et le numéro du Département tels quels (« T01 - … ») : aucun embellissement (condition 2).
    const nom = nomHauteLoire(p.name);
    // Un tronçon d'une véloroute nationale (« V70 - Via Allier ») : ligne d'un schéma national, comme ailleurs.
    if (/^\s*E?V\s?\d+/i.test(nom)) return [];
    // Les points de l'API portent l'altitude : seule la position est lue (le relief est mesuré à l'IGN).
    const segments = lignes(o.geometry).map((l) => l.map((q) => [q[0], q[1]] as LL));
    // CC BY-ND : un tracé en morceaux disjoints serait recousu par des traits droits (trous < 250 m,
    // `chainSegmentsMesure`), soit un chemin que le Département n'a pas tracé. Il est écarté, pas raccordé.
    if (!morceauxContigus(segments)) return [];
    return [{ id: txt(p.uuid) || txt(p.id), nom, indice: HAUTE_LOIRE_PRATIQUES[nb(p.practice)],
      // Longueur du Département SANS arrondi intermédiaire : la fiche l'arrondit une seule fois au centième
      // (`distanceAffichee`) ; deux arrondis successifs ajoutaient 0,01 km à 12 fiches (7 384,6 m → 7,39).
      segments, longueurKm: Number.isFinite(nb(p.length_2d)) && nb(p.length_2d) > 0 ? nb(p.length_2d) / 1000 : null,
      hauteLoire: { proprietaire: proprietaireDe(p.structure)!, majSource: txt(p.update_datetime), empreinte: empreinteTrace(o.geometry) } }];
  });
}

const ODS = (portail: string, jeu: string) => `https://${portail}/api/explore/v2.1/catalog/datasets/${jeu}/exports/geojson`;
const parObjet = (o: Objet, i: number, cle: string) => txt(o.properties[cle]) || String(i);

export const SOURCES_OUVERTES: SourceOuverte[] = [
  // ── Course à pied en ville ────────────────────────────────────────────────────────────────
  { cle: "strasbourg", url: ODS("data.strasbourg.eu", "boucles_sportives_vitaboucle"),
    attribution: "Eurométropole de Strasbourg, boucles sportives Vitaboucle (10/2026)", licence: "Licence Ouverte 2.0",
    page: "https://data.strasbourg.eu/explore/dataset/boucles_sportives_vitaboucle/information/",
    lire: (os) => os.map((o, i) => ({ id: parObjet(o, i, "id"), nom: `Vitaboucle · ${txt(o.properties.nom)}`, indice: "Running", segments: lignes(o.geometry) })) },
  { cle: "mulhouse", url: ODS("data.mulhouse-alsace.fr", "68224_sport_running-mulhouse"),
    attribution: "Ville de Mulhouse, parcours de running (02/2024)", licence: "Licence Ouverte 2.0",
    page: "https://www.data.gouv.fr/datasets/les-parcours-de-running-de-la-ville-de-mulhouse",
    lire: (os) => os.map((o, i) => ({ id: String(i), nom: txt(o.properties.nom_circui), indice: "Running", segments: lignes(o.geometry) })) },
  { cle: "cannes-ut", url: ODS("data.cannes.fr", "parcours-cannes-urban-trail"),
    attribution: "Ville de Cannes, Cannes Urban Trail (06/2026)", licence: "Licence Ouverte 2.0",
    page: "https://www.data.gouv.fr/datasets/parcours-sportifs-cannes-urban-trail",
    lire: (os) => os.map((o, i) => ({ id: String(i), nom: `Cannes Urban Trail · ${txt(o.properties.parcours)}`, indice: "Running", segments: lignes(o.geometry) })) },
  { cle: "cannes-sp", url: ODS("data.cannes.fr", "parcours-super-parc"),
    attribution: "Ville de Cannes, Super Parcours (03/2022)", licence: "Licence Ouverte 2.0",
    page: "https://www.data.gouv.fr/datasets/parcours-sportifs-super-parcours",
    lire: (os) => os.map((o, i) => ({ id: String(i), nom: `Super Parcours · ${txt(o.properties.parcours)}`, indice: "Running", segments: lignes(o.geometry) })) },
  { cle: "bayonne", url: "https://www.bayonne.fr/fileadmin/open-data/geojson/bayonne_parcours_trace.geojson",
    attribution: "Ville de Bayonne, parcours sportifs urbains (10/2025)", licence: "Licence Ouverte 2.0",
    page: "https://www.data.gouv.fr/datasets/parcours-sportifs-urbains-bayonne",
    lire: (os) => os.filter((o) => !/ferm/i.test(txt(o.properties.statut))).map((o, i) => ({ id: parObjet(o, i, "ogc_fid"), nom: txt(o.properties.nom_parcours), indice: "Running", segments: lignes(o.geometry) })) },
  { cle: "sqy", url: "https://opendata.sqy.fr/data-fair/api/v1/datasets/parcours-sportifs-ca-saint-quentin-en-yvelines/raw",
    attribution: "Saint-Quentin-en-Yvelines, parcours sportifs (11/2026)", licence: "Licence Ouverte 2.0",
    page: "https://www.data.gouv.fr/datasets/parcours-sportifs-ca-saint-quentin-en-yvelines",
    lire: (os) => os.map((o, i) => ({ id: parObjet(o, i, "ID"), nom: txt(o.properties.NOM), indice: "Running", segments: lignes(o.geometry) })) },
  { cle: "rennes", url: ODS("data.rennesmetropole.fr", "parcours-pedestres-sur-la-ville-de-rennes"),
    attribution: "Ville de Rennes, parcours pédestres (11/2018)", licence: "ODbL 1.0",
    page: "https://data.rennesmetropole.fr/explore/dataset/parcours-pedestres-sur-la-ville-de-rennes/information/",
    lire: (os) => os.map((o, i) => ({ id: parObjet(o, i, "objectid"), nom: txt(o.properties.denomination),
      indice: /jogging/i.test(txt(o.properties.type)) ? "Running" : /rustique/i.test(txt(o.properties.type)) ? "Running" : "à pied", segments: lignes(o.geometry) })) },
  { cle: "toulouse-balade", url: ODS("data.toulouse-metropole.fr", "balade"),
    attribution: "Toulouse Métropole, itinéraires des balades (05/2024)", licence: "Licence Ouverte 2.0",
    page: "https://data.toulouse-metropole.fr/explore/dataset/balade/information/",
    lire: (os) => os.map((o, i) => ({ id: parObjet(o, i, "id"), nom: txt(o.properties.nom), indice: /sport/i.test(txt(o.properties.nom)) ? "Running" : "à pied", segments: lignes(o.geometry) })) },
  { cle: "toulouse-velo", url: ODS("data.toulouse-metropole.fr", "randonnees-velos"),
    attribution: "Toulouse Métropole, rando-vélos (11/2026)", licence: "Licence Ouverte 2.0",
    page: "https://data.toulouse-metropole.fr/explore/dataset/randonnees-velos/information/",
    lire: (os) => os.map((o, i) => ({ id: String(i), nom: txt(o.properties.nom), indice: "Vélo (Route)", segments: lignes(o.geometry) })) },
  { cle: "lyon", url: "https://data.grandlyon.com/geoserver/metropole-de-lyon/ows?SERVICE=WFS&VERSION=2.0.0&request=GetFeature&typename=metropole-de-lyon:boucle-de-randonnee&outputFormat=application/json&SRSNAME=EPSG:4326",
    attribution: "Métropole de Lyon, boucles communales de randonnée (11/2026)", licence: "Licence Ouverte 2.0",
    page: "https://www.data.gouv.fr/datasets/boucles-communales-de-randonnee-de-la-metropole-de-lyon-1",
    lire: (os) => os.map((o, i) => ({ id: parObjet(o, i, "gid"), nom: txt(o.properties.nom), indice: "à pied", segments: lignes(o.geometry) })) },
  { cle: "paris", url: ODS("opendata.paris.fr", "paris-autrement-balades-dans-les-arrondissements-peripheriques-parcours"),
    attribution: "Ville de Paris, Paris autrement – balades (03/2024)", licence: "ODbL 1.0",
    page: "https://opendata.paris.fr/explore/dataset/paris-autrement-balades-dans-les-arrondissements-peripheriques-parcours/information/",
    lire: (os) => os.map((o, i) => ({ id: parObjet(o, i, "identifiant"), nom: txt(o.properties.titre_balade), indice: "à pied", segments: lignes(o.geometry) })) },
  { cle: "idf-loisirs", url: ODS("data.iledefrance.fr", "iles_de_loisirs_itineraires"),
    attribution: "Région Île-de-France, itinéraires des îles de loisirs (10/2022)", licence: "Licence Ouverte 2.0",
    page: "https://data.iledefrance.fr/explore/dataset/iles_de_loisirs_itineraires/information/",
    lire: (os) => os.map((o, i) => ({ id: parObjet(o, i, "idl") + `-${i}`, nom: txt(o.properties.nom_iti), indice: indiceDePratique(txt(o.properties.type_iti)), segments: lignes(o.geometry) })) },
  { cle: "tours", url: ODS("data.tours-metropole.fr", "circuit-de-randonnee-pedestre"),
    attribution: "Tours Métropole Val de Loire, circuits de randonnée pédestre (05/2020)", licence: "Licence Ouverte 2.0",
    page: "https://data.tours-metropole.fr/explore/dataset/circuit-de-randonnee-pedestre/information/",
    lire: (os) => os.map((o, i) => ({ id: parObjet(o, i, "id_circuit"), nom: txt(o.properties.libelle).replace(/\s+/g, " "), indice: "à pied", segments: lignes(o.geometry) })) },
  { cle: "clermont", url: ODS("opendata.clermontmetropole.eu", "21-circuits-de-randonnee-la-metro-en-balade"),
    attribution: "Clermont Auvergne Métropole, la Métro en balade (04/2025)", licence: "Licence Ouverte 2.0",
    page: "https://opendata.clermontmetropole.eu/explore/dataset/21-circuits-de-randonnee-la-metro-en-balade/information/",
    lire: (os) => os.map((o, i) => ({ id: parObjet(o, i, "id"), nom: txt(o.properties.nom_itineraire), indice: indiceDePratique(txt(o.properties.pratique)), segments: lignes(o.geometry) })) },
  // ── Trail et montagne ─────────────────────────────────────────────────────────────────────
  { cle: "isere-trail", url: ODS("opendata.isere.fr", "pdesi_trail"),
    attribution: "Département de l'Isère, PDESI Trail (07/2025)", licence: "Licence Ouverte 2.0",
    page: "https://opendata.isere.fr/explore/dataset/pdesi_trail/information/",
    lire: (os) => os.map((o, i) => ({ id: parObjet(o, i, "id"), nom: txt(o.properties.nom_parcours), indice: "Trail", segments: lignes(o.geometry) })) },
  { cle: "cevennes", url: "https://static.data.gouv.fr/resources/itineraires-de-randonnee-du-parc-national-des-cevennes/20260529-132416/itineraires-rando-export.json",
    attribution: "Parc national des Cévennes, itinéraires de randonnée (05/2026)", licence: "Licence Ouverte 1.0",
    page: "https://www.data.gouv.fr/datasets/itineraires-de-randonnee-du-parc-national-des-cevennes",
    lire: (os) => os.map((o, i) => ({ id: parObjet(o, i, "id_local"), nom: txt(o.properties.nom_itineraire), indice: indiceDePratique(txt(o.properties.pratique)), segments: lignes(o.geometry), reseau: `${txt(o.properties.balisage)} ${txt(o.properties.reseaux)}` })) },
  { cle: "ecrins", url: "https://data.ecrins-parcnational.fr/files/randos_pne.geojson",
    attribution: "Parc national des Écrins, randonnées (11/2026)", licence: "Licence Ouverte 2.0",
    page: "https://www.data.gouv.fr/datasets/randonnees-du-parc-national-des-ecrins",
    lire: (os) => os.map((o, i) => ({ id: parObjet(o, i, "id_source"), nom: txt(o.properties.nom), indice: indiceDePratique(txt(o.properties.pratique)), segments: lignes(o.geometry), reseau: `${txt(o.properties.balisage)} ${txt(o.properties.reseaux)}` })) },
  { cle: "pnr-paca", url: "https://www.datasud.fr/geoserver/parcs-naturels-regionaux-de-provence-alpes-cote-dazur/ows?service=WFS&version=2.0.0&request=GetFeature&typeNames=parcs-naturels-regionaux-de-provence-alpes-cote-dazur:itineraires-de-randonnees-a-pied-a-velo-a-vtt-et-a-cheval&outputFormat=application/json&srsName=EPSG:4326",
    attribution: "Parcs naturels régionaux de Provence-Alpes-Côte d'Azur, Chemins des Parcs (11/2026)", licence: "Licence Ouverte 2.0",
    page: "https://www.data.gouv.fr/datasets/parcs-naturels-regionaux-itineraires-de-randonnees-a-pied-a-velo-a-vtt-et-a-cheval-publie-dans-chemins-des-parcs",
    // Le nom porte la commune en tête, en majuscules (« ARLES - Le marais… ») : on garde le titre.
    lire: (os) => os.map((o, i) => ({ id: parObjet(o, i, "id"), nom: txt(o.properties.name_fr).replace(/^[A-ZÀ-Ü' -]{3,}\s-\s/, ""), indice: indiceDePratique(txt(o.properties.practice)), segments: lignes(o.geometry), reseau: txt(o.properties.network) })) },
  { cle: "nice-vtt", url: "https://opendata.nicecotedazur.org/data/storage/f/2015-10-21T08%3A57%3A22.609Z/sentiers-vtt-nca-1.geojson",
    attribution: "Métropole Nice Côte d'Azur, sentiers VTT (10/2015)", licence: "Licence Ouverte 2.0",
    page: "https://www.data.gouv.fr/datasets/cartographie-des-sentiers-vtt-des-communes-de-la-metropole",
    lire: (os) => os.map((o, i) => ({ id: parObjet(o, i, "ID_NCA"), nom: txt(o.properties.NOM), indice: "VTT", segments: lignes(o.geometry) })) },
  // ── Départements ─────────────────────────────────────────────────────────────────────────
  { cle: "loire-atlantique", url: ODS("data.loire-atlantique.fr", "224400028_itineraires-de-promenade-et-de-randonnee-en-loire-atlantique-pdipr"),
    attribution: "Département de Loire-Atlantique, PDIPR (01/2021)", licence: "Licence Ouverte 2.0",
    page: "https://data.loire-atlantique.fr/explore/dataset/224400028_itineraires-de-promenade-et-de-randonnee-en-loire-atlantique-pdipr/information/",
    lire: (os) => os.map((o, i) => {
      const cat = txt(o.properties.cat);
      return { id: parObjet(o, i, "gencomm"), nom: txt(o.properties.nomoffre), indice: /p[ée]destre/i.test(cat) ? "à pied" as const : /vtt/i.test(cat) ? "VTT" as const : null, segments: lignes(o.geometry), reseau: txt(o.properties.type_ffrp) };
    }) },
  { cle: "doubs", url: ODS("opendata.doubs.fr", "itineraires-randonnee-exploredoubs"),
    attribution: "Département du Doubs, itinéraires de randonnée (06/2024)", licence: "ODbL 1.0",
    page: "https://www.data.gouv.fr/datasets/itineraires-de-randonnee",
    lire: (os) => os.map((o, i) => ({ id: String(i), nom: txt(o.properties.name_fr), indice: indiceDePratique(txt(o.properties.practice)), segments: lignes(o.geometry), reseau: txt(o.properties.network) })) },
  { cle: "calvados", url: "https://data.calvados.fr/environnement/itineraires_randonnees.geojson",
    attribution: "Département du Calvados, circuits qualité (11/2026)", licence: "Licence Ouverte 2.0",
    page: "https://www.data.gouv.fr/datasets/itineraires-de-randonnee-circuits-qualite-departement-du-calvados",
    lire: (os) => os.map((o, i) => ({ id: parObjet(o, i, "id"), nom: txt(o.properties.nom), indice: indiceDePratique(txt(o.properties.pratique_defaut)), segments: lignes(o.geometry) })) },
  // ── Lille : voies vertes de la MEL (regroupées par liaison, seulement celles qui EXISTENT) ──
  { cle: "mel-voies-vertes", url: "https://data.lillemetropole.fr/geoserver/ogc/features/v1/collections/mel_espacepublic:voies_vertes_chemins/items?f=json&limit=5000",
    attribution: "Métropole Européenne de Lille, voies vertes (06/2024)", licence: "Licence Ouverte 2.0",
    page: "https://www.data.gouv.fr/datasets/voies-vertes-mel-a-horizon-2026-1",
    lire: (os) => {
      const par = new Map<string, LL[][]>();
      for (const o of os) {
        if (txt(o.properties.etat2020) !== "EXI") continue;            // « PRO » : en projet, pas encore praticable
        const n = txt(o.properties.nom_liaiso);
        if (!n) continue;
        par.set(n, [...(par.get(n) ?? []), ...lignes(o.geometry)]);
      }
      return [...par].map(([n, segs]) => ({ id: n, nom: `Voie verte · ${n}`, indice: "Vélo (Route)" as const, segments: segs }));
    } },
  // ══ Ajouts du 28/11/2026 (soir) : départements, agglomérations, parcs — licence relue le 28/11/2026 ══
  // Chaque licence est celle de la page du jeu, publiée par son PRODUCTEUR (pas par un tiers : les
  // jeux obtenus par une demande CADA et republiés par « Madada » sont écartés, la licence n'y est
  // pas celle du producteur). Les itinéraires d'un comité de la FFRandonnée sont écartés.
  // dordogne : retiré le 29/11/2026 (visa de @Trésorier) — le jeu s'intitule « Plan départemental des itinéraires de PETITE RANDONNÉE » : retiré comme le Gard, en attendant la décision de Cyprien.
  // ain : retiré le 29/11/2026 — les boucles sont « proposées » par les intercommunalités (`referent`) et 141 lignes viennent d'éditions de tiers (`g_n_prog` : topoguides « RP », collection « … à pied », cartes d'offices de tourisme) — second visa de @Trésorier.
  // haute-garonne : retiré le 29/11/2026 (quatrième visa de @Trésorier) — codes de type d'itinéraire non documentés (RPE, RPV, 3RNM) et itinéraires portés par d'autres maîtres d'ouvrage : la part d'un tiers ne se distingue pas.
  // eure-et-loir-vtt : retiré le 29/11/2026 (visa de @Trésorier) — coédité avec Eure-et-Loir Tourisme, textes de l'agence : même prudence que Mulhouse.
  // lannion : retiré le 29/11/2026 (quatrième visa de @Trésorier) — croisés avec le PDIPR des Côtes-d'Armor, « Les sentiers de Ploumanac'h », « Job le bûcheron » et « Saint-Haran » sont des PR produits par le comité de la FFRandonnée : le champ `organisme` ne suffit pas.
  { cle: "cotes-darmor", url: "https://datarmor.cotesdarmor.fr/data-fair/api/v1/datasets/itineraires-de-randonnee-inscrits-au-pdipr-du-departement-des-cotes-darmor/raw",
    attribution: "Département des Côtes-d'Armor, itinéraires du PDIPR (11/2026)", licence: "Licence Ouverte 2.0",
    page: "https://www.data.gouv.fr/datasets/itineraires-de-randonnee-inscrits-au-pdipr-du-departement-des-cotes-darmor",
    // « Schéma national des itinéraires de randonnée » ; écartés : comité de la FFRandonnée (CDRP), GR®, producteur inconnu.
    // Le Département publie aussi les itinéraires d'autres producteurs (communes, agglomérations, comité, ACECA…) :
    // seuls les SIENS sont repris (la Licence Ouverte ne couvre pas ce qui appartient à d'autres).
    lire: (os) => os.filter((o) => /^D[ée]partement des C[ôo]tes/i.test(txt(o.properties.producteur)) && !balisageGr(txt(o.properties.balisage))).map((o, i) => {
      const { nom, reseau } = sansTypePr(txt(o.properties.nom_itineraire));
      const pr = txt(o.properties.pratique);
      return { id: parObjet(o, i, "id_local"), nom, indice: /accessible/i.test(pr) ? "à pied" as const : indiceDePratique(pr), segments: lignes(o.geometry), reseau: [reseau, txt(o.properties.balisage)].filter(Boolean).join(","), longueurKm: km(o.properties.longueur, 0.001) };
    }),
    charger: csvWkt(2154) },
  // chatellerault : retiré le 29/11/2026 (visa de @Trésorier) — publié par un compte utilisateur, pas par l'organisation de l'agglomération.
  { cle: "capatlantique", url: ODS("data.capatlantique.fr", "244400610_circuits-rando"),
    attribution: "Cap Atlantique, circuits de randonnée (09/2025)", licence: "Licence Ouverte 2.0",
    page: "https://www.data.gouv.fr/datasets/circuits-de-randonnees-pour-le-territoire-de-cap-atlantique",
    // `kilometre` est en MÈTRES dans ce jeu (« 11692,68 » pour une boucle de Guérande).
    // Les circuits gérés par l'intercommunalité seulement ; ceux d'une commune sont à elle (règle de Lannion).
    // Cinquième visa de @Trésorier (29/11/2026) : réserve, 24 % du tracé dans la CARENE.
    ecartesAuVisa: ["LA PETITE MARCHANDE"],
    lire: (os) => os.flatMap((o, i) => (txt(o.properties.gestion) === "Intercommunalité" ? [{ o, i }] : [])).map(({ o, i }) => ({ id: String(i), nom: txt(o.properties.nom), indice: "à pied" as const, segments: lignes(o.geometry), longueurKm: km(o.properties.kilometre, 0.001) })) },
  // besancon : retiré le 29/11/2026 (visa de @Trésorier) — les GPX sont des exports d'un réseau commercial de trail balisé et d'une plateforme de traces (`creator` « Yoomigo - TraceDeTrail », liens « espacestrail.run »).
  // saint-nazaire : retiré le 29/11/2026 — le champ `gestion` (« oui »/« non ») n'est documenté nulle part : la part des lignes de tiers n'est pas vérifiable.
  { cle: "lunel-pedestre", url: "https://static.data.gouv.fr/resources/circuits-de-randonnee-pedestre/20261110-000208/202611-circuits-pedestres-geojson-wgs84-4326.zip",
    attribution: "Lunel Agglo, circuits de randonnée pédestre (11/2026)", licence: "Licence Ouverte 2.0",
    page: "https://www.data.gouv.fr/datasets/circuits-de-randonnee-pedestre",
    // « Les châteaux du Muscat de Lunel » porte la référence PR dans OpenStreetMap (quatrième visa) : écarté.
    // Cinquième visa de @Trésorier (29/11/2026) : le PR « Les Coteaux de Saint-Christol » du PDIPR de l'Hérault ; un canal qui arrive à La Grande-Motte par le Gard.
    ecartesAuVisa: ["Coteaux de Saint-Christol", "Le canal de Lunel"],
    lire: (os) => os.filter((o) => !/muscat de lunel/i.test(txt(o.properties.nom))).map((o, i) => ({ id: parObjet(o, i, "numero"), nom: txt(o.properties.nom), indice: "à pied", segments: lignes(o.geometry) })),
    charger: geojsonDansZip(/\.geojson$/i) },
  // lunel-vtt : retiré le 28/11/2026 (visa de @Trésorier) — produit par l'office de tourisme du Pays de Lunel, pas par l'agglomération qui le publie.
  { cle: "alpes-haute-provence", url: "https://www.datasud.fr/geoserver/conseil-departemental-des-alpes-de-haute-provence/ows?service=WFS&version=1.0.0&request=GetFeature&typeName=conseil-departemental-des-alpes-de-haute-provence:cd04_selection-parcours_pdipr__2018.zip&outputFormat=application/json&srsName=EPSG:4326",
    attribution: "Département des Alpes-de-Haute-Provence, parcours du PDIPR (02/2024)", licence: "Licence Ouverte 2.0",
    page: "https://www.data.gouv.fr/datasets/selection-parcours-randonnee-plan-departemental-des-itineraires-promenade-et-randonnee",
    // Le réseau dit GR®/GRP® n'importe où dans la liste (« VTT, GR® ») : écarté.
    // Les circuits VTT sont ceux de sites labellisés par la Fédération française de cyclisme (quatrième visa) : écartés.
    // Cinquième visa de @Trésorier (29/11/2026) : réserve, 28 % du tracé dans le Var.
    ecartesAuVisa: ["Belvédères du Verdon (parcours vélo n°13)"],
    lire: (os) => os.filter((o) => !/GR/i.test(txt(o.properties.reseaux)) && !balisageGr(txt(o.properties.reseaux)) && !/vtt/i.test(`${txt(o.properties.pratique)} ${txt(o.properties.reseaux)}`)).map((o, i) => ({ id: parObjet(o, i, "id"), nom: txt(o.properties.nom), indice: indiceDePratique(txt(o.properties.pratique)), segments: lignes(o.geometry), reseau: txt(o.properties.reseaux), longueurKm: km(o.properties.longueur_3, 0.001) })),
    charger: geojson(4326) },
  { cle: "port-cros-pedestre", url: "https://static.data.gouv.fr/resources/itineraires-pedestres-du-parc-national-de-port-cros/20260928-092620/pnpc-itineraires-pedestres.geojson",
    attribution: "Parc national de Port-Cros, itinéraires pédestres (09/2026)", licence: "Licence Ouverte 2.0",
    page: "https://www.data.gouv.fr/datasets/itineraires-pedestres-du-parc-national-de-port-cros",
    lire: (os) => os.map((o, i) => ({ id: parObjet(o, i, "id"), nom: txt(o.properties.nom).replace(/\s+/g, " "), indice: "à pied", segments: lignes(o.geometry) })),
    charger: geojson(2154) },
  { cle: "port-cros-velo", url: "https://static.data.gouv.fr/resources/itineraires-velo-du-parc-national-de-port-cros/20260928-100839/pnpc-itineraires-velo.geojson",
    attribution: "Parc national de Port-Cros, itinéraires vélo (09/2026)", licence: "Licence Ouverte 2.0",
    page: "https://www.data.gouv.fr/datasets/itineraires-velo-du-parc-national-de-port-cros",
    lire: (os) => os.map((o, i) => ({ id: parObjet(o, i, "id"), nom: txt(o.properties.nom).replace(/\s+/g, " "), indice: "VTT", segments: lignes(o.geometry) })),
    charger: geojson(2154) },
  // Gard, « chemins de petite randonnée (PR) » du PDIPR : retiré le 28/11/2026 (relecture). Une page voisine
  // (Grand Pic Saint-Loup, Hérault) dit ses PR « agréés par la FFRandonnée » : rien ne prouve que ceux du Gard
  // ne le sont pas. Dans le doute, rien.
  // Mulhouse Alsace Agglomération : jeu COPRODUIT avec le Club Vosgien, fédération de randonnée
  // proche de la FFRandonnée — écarté par prudence en attendant la décision de Cyprien (28/11/2026).
  // aude-velo : retiré le 29/11/2026 — « Axe Littoral - La Narbonnaise » porte le numéro d'itinéraire de l'EV8 : les tronçons de véloroutes ne se distinguent pas des boucles (troisième visa).
  // frontonnais : retiré le 29/11/2026 (quatrième visa de @Trésorier) — croisés avec le PDIPR de la Haute-Garonne, « De Vignes en Forêts dans le Frontonnais » et « Entre la Rose et l'Orchidée » y sont classés PR ; les autres renvoient « au topoguide ».
  // ══ Deuxième lot du 28/11/2026 (nuit) : course en ville, VTT, vélo — licences relues le même jour ══
  // isere-vtt : retiré le 29/11/2026 (cinquième visa de @Trésorier) — les circuits du site de Besse-en-Oisans empruntent des chemins gérés par la Communauté de communes de l'Oisans : le producteur des circuits n'est pas prouvé (même cas que la Haute-Garonne).
  // lorient : retiré le 29/11/2026 (visa de @Trésorier) — toutes les lignes portent le label « Petite randonnée » (règle stricte) et la page renvoie à l'application d'un comité de la FFRandonnée.
  // brest-pietons : retiré le 29/11/2026 (cinquième visa de @Trésorier) — le champ `PDIPR` vaut « non classé » sur 126 lignes et le filtre du quatrième visa les écartait toutes (0 parcours) ; les 78 lignes restantes (Journées du patrimoine d'un jour, Guipavas, balades à vélo) demandent un visa à elles — en attendant la décision de Cyprien.
  // grand-paris-sud-velo : retiré le 29/11/2026 — balades « élaborées avec l'association Provélo 91 » : coproduction, comme Mulhouse — en attendant la décision de Cyprien.
  { cle: "lisieres-oise", url: "https://geo.compiegnois.fr/documents/metiers/mob/itinerairerandonnee_CC_des_Lisi%C3%A8res_de_l'Oise.gpkg",
    attribution: "Communauté de communes des Lisières de l'Oise, itinéraires de randonnée (11/2026)", licence: "Licence Ouverte 2.0", page: "https://www.data.gouv.fr/datasets/itineraire-de-randonnees-sur-la-communaute-de-communes-des-lisieres-de-loise",
    // Cinquième visa de @Trésorier (29/11/2026) : coproduit avec le Département de l'Oise ; 42 % sur les GR® 655 et 12A ; réserve (inscrit au PDIPR).
    ecartesAuVisa: ["Circuit des Puits", "Sur les sentiers de la grande guerre", "Nampcel et l'armée allemande"],
    lire: (os) => os.filter((o) => !producteurFfrandonnee(txt(o.properties.producteur)) && !balisageGr(txt(o.properties.balisage))).map((o, i) => ({ id: parObjet(o, i, "id_local"), nom: txt(o.properties.nom_itineraire), indice: indiceDePratique(txt(o.properties.pratique)), segments: lignes(o.geometry), longueurKm: km(o.properties.longueur, 0.001) })),
    charger: gpkg("itinerairerandonnee_CC_des_Lisières_de_l'Oise") },
  { cle: "clermont-escapad", url: ODS("opendata.clermontmetropole.eu", "liste-des-randonnees-de-lescapad"),
    attribution: "Clermont Auvergne Métropole, randonnées de l'Escapad' (04/2026)", licence: "Licence Ouverte 2.0", page: "https://www.data.gouv.fr/datasets/liste-des-randonnees-de-lescapad",
    // Un balisage qui nomme un autre organisme (« Salamandre » de Ceyrando, une association) : écarté.
    // Les « rectangles jaunes » sont le balisage des PR (la Métropole balise en ronds jaunes) : écartés (quatrième visa).
    lire: (os) => os.filter((o) => !balisageGr(txt(o.properties.balisage)) && !/ceyrando|association|club|«|rectangles?\s+jaunes?/i.test(txt(o.properties.balisage))).map((o, i) => ({ id: parObjet(o, i, "id_local"), nom: txt(o.properties.nom_itineraire), indice: "à pied" as const, segments: lignes(o.geometry), longueurKm: km(o.properties.longueur, 0.001) })),
    charger: geojson(4326) },
  { cle: "lyon-ens", url: "https://data.grandlyon.com/geoserver/metropole-de-lyon/ows?SERVICE=WFS&VERSION=2.0.0&request=GetFeature&typename=metropole-de-lyon:eco_ecologie.sentier_nature&outputFormat=application/json&SRSNAME=EPSG:4326",
    attribution: "Métropole de Lyon, sentiers nature des espaces naturels sensibles (11/2026)", licence: "Licence Ouverte 2.0", page: "https://www.data.gouv.fr/datasets/sentiers-nature-des-espaces-naturels-sensibles-de-la-metropole-de-lyon",
    // Une « portion » ou une « liaison » n'est pas un parcours en soi.
    // Les sentiers gérés par un syndicat mixte (SMPMO, SMIRIL) sont à lui (règle de l'Hérault).
    // Producteur PROUVÉ (troisième visa) : un gestionnaire « ENS … » de la Métropole ; vide ou syndicat mixte = écarté.
    // Une « variante » (« Jeu de regards », 1,9 km pour une boucle de 10,4) n'est qu'un bout de la boucle principale.
    // Cinquième visa de @Trésorier (29/11/2026) : à Brignais (Vallée du Garon) ; réserve, 12 % hors de la Métropole.
    ecartesAuVisa: ["Sentier de Sacuny", "Sentier des Alouettes"],
    lire: (os) => os.filter((o) => !/portion|liaison|variante/i.test(txt(o.properties.type)) && /^ENS\s/.test(txt(o.properties.gestionnaire))).map((o, i) => ({ id: parObjet(o, i, "identifiant"), nom: txt(o.properties.nom), indice: "à pied" as const, segments: lignes(o.geometry), longueurKm: km(o.properties.longueur) })),
    charger: geojson(4326) },
  // orange-velo : retiré le 29/11/2026 (visa de @Trésorier) — boucles « créées par l'ADTHV et les services de la CCPOP », certaines hors de son territoire : les lignes d'un tiers ne se distinguent pas.
  { cle: "douaisis", url: "https://static.data.gouv.fr/resources/chemin-de-randonnee-du-douaisis/20180329-103501/CAD_Boucles_GPX.zip",
    attribution: "Douaisis Agglo, chemins de randonnée (03/2018)", licence: "Licence Ouverte 1.0", page: "https://www.data.gouv.fr/datasets/chemins-de-randonnee-du-douaisis",
    // Cinquième visa de @Trésorier (29/11/2026) : 44 à 76 % hors du Douaisis ; réserve pour la Frontière de l'Eau (12 %).
    ecartesAuVisa: ["Chemin du Galibot", "Boucle des trois cavaliers", "Circuit autour des marais", "Circuit des Aulx", "Circuit des canaux", "Circuit de la Frontière de l'Eau"],
    lire: (os) => os.map((o) => ({ id: txt(o.properties.fichier), nom: txt(o.properties.nom) || txt(o.properties.fichier).replace(/^CAD_/, "").replace(/_/g, " "), indice: "à pied" as const, segments: lignes(o.geometry) })),
    charger: gpxDansZip() },
  { cle: "nevers", url: "https://static.data.gouv.fr/resources/promenades-pietonnes/20170627-173222/PROMENADES_PIETONNES.zip",
    attribution: "Ville de Nevers, promenades piétonnes (06/2017)", licence: "Licence Ouverte 1.0", page: "https://www.data.gouv.fr/datasets/promenades-pietonnes",
    // Des tronçons : une promenade = ses tronçons de même nom.
    // Un « Projet de… » n'est pas encore un sentier ; « CD 58 » est le nom d'une route départementale.
    // Cinquième visa de @Trésorier (29/11/2026) : 52 % à Challuy ; 44 % hors de Nevers, arrivée à Marzy.
    ecartesAuVisa: ["Sentier du Castor", "Sentier du Ver-Vert"],
    lire: (os) => [...regrouper(os, (o) => txt(o.properties.nom), (o) => !/projet/i.test(txt(o.properties.nom)) && !/^(CD|RD|D|N|VC|CR)\s?\d+$/i.test(txt(o.properties.nom)))].map(([n, e]) => ({ id: n, nom: n, indice: "à pied" as const, segments: e.segments, longueurKm: e.longueurKm })),
    charger: shpDansZip(/\.shp$/i) },
  { cle: "saint-malo", url: "https://static.data.gouv.fr/resources/traces-des-balades-chlorophylle/20150601-093833/35288-STMALO-BALADE-CHLOROPHYLLE-2015.gpx",
    attribution: "Ville de Saint-Malo, balades Chlorophylle (06/2015)", licence: "Licence Ouverte 1.0", page: "https://www.data.gouv.fr/datasets/traces-des-balades-chlorophylle",
    lire: (os) => os.map((o, i) => ({ id: String(i), nom: txt(o.properties.nom).replace(/^Balade Chlorophylle 2015 - /, "Balade Chlorophylle · "), indice: "à pied" as const, segments: lignes(o.geometry) })),
    charger: (f) => lireGpx(readFileSync(f, "utf8")).map((t) => ({ properties: { nom: t.nom }, geometry: multi(t.lignes) })) },
  { cle: "albi", url: "https://static.data.gouv.fr/resources/deplacements-doux-ballades-et-randonnees-en-albigeois/20181130-135123/balades-en-albigeois-actu.shp",
    complements: ["https://static.data.gouv.fr/resources/deplacements-doux-ballades-et-randonnees-en-albigeois/20181130-135123/balades-en-albigeois-actu.dbf",
      "https://static.data.gouv.fr/resources/deplacements-doux-ballades-et-randonnees-en-albigeois/20181130-135124/balades-en-albigeois-actu.prj"],
    attribution: "Communauté d'agglomération de l'Albigeois, balades et randonnées (11/2018)", licence: "ODbL 1.0", page: "https://www.data.gouv.fr/datasets/ballades-et-randonnees-en-albigeois",
    // Cinquième visa de @Trésorier (29/11/2026) : 40 % hors de l'Albigeois.
    ecartesAuVisa: ["Sentier de Fourmageouge"],
    lire: (os) => os.map((o, i) => ({ id: String(i), nom: txt(o.properties.NOM), indice: "à pied" as const, segments: lignes(o.geometry), longueurKm: km(txt(o.properties.LONGUEUR).replace(/\s*km$/i, "")) })),
    charger: shpSepare() },
  // toulon-littoral : retiré le 29/11/2026 — des tronçons d'un même circuit ont d'autres gestionnaires (Mairie de Toulon, Conservatoire du Littoral, « Domaine public ») : la part d'un tiers ne se distingue pas circuit par circuit (troisième visa de @Trésorier).
  // herault-velo : retiré le 29/11/2026 (quatrième visa de @Trésorier) — 31 liens sur 32 mènent aux fiches de Hérault Tourisme (agence départementale) : le producteur de chaque boucle n'est pas prouvé par le jeu — Cyprien peut lever ce retrait.
  { cle: "herault-pdesi", url: "https://www.herault-data.fr/api/explore/v2.1/catalog/datasets/pdesi-herault/exports/geojson",
    attribution: "Département de l'Hérault, circuits du PDESI (03/2018)", licence: "Licence Ouverte 2.0", page: "https://www.herault-data.fr/explore/dataset/pdesi-herault/information/",
    // Un nom « PR … » : petite randonnée probablement homologuée par la FFRandonnée (voir le Gard) — écarté.
    // Gestion « CCGPSL » : le Grand Pic Saint-Loup, dont la page dit ses sentiers agréés par la FFRandonnée.
    // Les circuits gérés par le Département (CD34) seulement ; ceux des intercommunalités sont à elles.
    // Cinquième visa de @Trésorier (29/11/2026) : tronçons de la véloroute V84 (voie verte du Haut-Languedoc).
    ecartesAuVisa: ["VOIE VERTE COURNIOU - OLARGUES - VV01", "VOIE VERTE OLARGUES - VILLEMAGNE L'ARGENTIERE - VV02"],
    lire: (os) => os.filter((o) => !/^\s*PR(?![\p{L}])/iu.test(txt(o.properties.nom)) && txt(o.properties.etat) !== "non" && txt(o.properties.gestion) === "CD34").map((o, i) => {
      const d = txt(o.properties.discipline);
      // « RESEAU VERT 06 PUECHABON – LA FONT-DU-GRIFFE » : capitales remises en casse (« Puechabon – La Font-du-Griffe »).
      const casse = (x: string) => (x === x.toUpperCase() ? x.toLowerCase().replace(/(^|[\s'’(–-])(\p{L})/gu, (_, a, l) => a + l.toUpperCase()).replace(/-(De|Du|Des|La|Le|Les|En|Sur|Sous|Lès|Et)(?=-)/g, (m) => m.toLowerCase()) : x);
      return { id: String(i), nom: txt(o.properties.nom).replace(/^RESEAU VERT\s*(\d+)\s*(.*)$/i, (_, n, r) => `Réseau vert ${n} · ${casse(r)}`), indice: /vtt/i.test(d) ? "VTT" as const : "à pied" as const, segments: lignes(o.geometry) };
    }),
    charger: geojson(4326) },
  // gers-velo : retiré le 29/11/2026 (visa de @Trésorier) — circuits seulement « répertoriés » par le comité du tourisme, sans producteur prouvé ; des titres citent des GR® et des PR.
  { cle: "gers-cyclotourisme", url: "https://data.gers.fr/api/explore/v2.1/catalog/datasets/itineraires-de-cyclotourisme/exports/geojson",
    attribution: "Département du Gers, itinéraires de cyclotourisme (03/2024)", licence: "Licence Ouverte 2.0", page: "https://data.gers.fr/explore/dataset/itineraires-de-cyclotourisme/information/",
    // Cinquième visa de @Trésorier (29/11/2026) : réserves, 20 % dans les Hautes-Pyrénées et 16 % dans les Landes.
    ecartesAuVisa: ["Sur un air de Jazz", "La route de l'Armagnac"],
    lire: (os) => os.map((o, i) => ({ id: String(i), nom: txt(o.properties.nom).replace(/ l ([aeiouyh])/gi, " l'$1"), indice: "Vélo (Route)" as const, segments: lignes(o.geometry), longueurKm: km(o.properties.longueur, 0.001) })),
    charger: geojson(4326) },
  // grand-chambord : retiré le 29/11/2026 (visa de @Trésorier) — éditeur non déclaré sur le portail (qui héberge aussi d'autres éditeurs) : non vérifiable.
  // veloroutes-eure-et-loir : retiré le 29/11/2026 — tout le jeu est fait de tronçons de véloroutes nationales (V40, V41, V47) : il ne donne aucun parcours.
  { cle: "noisy-le-grand", url: "https://opendata.noisylegrand.fr/api/explore/v2.1/catalog/datasets/itineraire_parcours_patrimoine_quartiers/exports/geojson",
    attribution: "Ville de Noisy-le-Grand, randonnées patrimoine par quartier (09/2024)", licence: "Licence Ouverte", page: "https://opendata.noisylegrand.fr/explore/dataset/itineraire_parcours_patrimoine_quartiers/information/",
    // « A la découverte des Bords de Marne » emprunte probablement un PR du comité de Seine-Saint-Denis (quatrième visa) : écarté.
    lire: (os) => os.filter((o) => !/bords de marne/i.test(txt(o.properties.nom))).map((o, i) => ({ id: parObjet(o, i, "numeroparcours"), nom: txt(o.properties.nom), indice: "à pied" as const, segments: lignes(o.geometry) })),
    charger: geojson(4326) },
  // Bordeaux Métropole, « itinéraires vélo et pédestres » : retiré (relecture du 28/11/2026). La source ne
  // NOMME pas ses boucles ; un nom construit par Pacevo serait une valeur inventée.
  // capatlantique-velo : retiré le 29/11/2026 — le producteur des circuits n'est pas prouvé (fiches de l'office de tourisme, circuit commun avec la CARENE) et un nom cite le label « Petite Cité de Caractère ».
  // doubs-velo : retiré le 29/11/2026 (quatrième visa de @Trésorier) — « Voie des Salines » est la véloroute V586 et deux voies vertes finissent en Haute-Saône (lignes d'autres collectivités).
  { cle: "roumois-seine", url: "https://opendata.roumoiseine.fr/api/explore/v2.1/catalog/datasets/circuit-de-randonnee-en-roumois-seine/exports/geojson",
    attribution: "Communauté de communes Roumois Seine, circuits de randonnée (11/2025)", licence: "ODbL 1.0", page: "https://opendata.roumoiseine.fr/explore/dataset/circuit-de-randonnee-en-roumois-seine/information/",
    // Les circuits entretenus par la communauté de communes (CCRS) seulement ; ceux d'une commune sont à elle.
    // Cinquième visa de @Trésorier (29/11/2026) : départ hors du territoire (Écaquelon, Le Perrey) ; réserves, 16 à 20 % hors du territoire.
    ecartesAuVisa: ["CIRCUIT DES COLLINES ET VALLEES DU DOUR", "CIRCUIT DU CHEMIN DE L ALLEE DES GRANGES", "CIRCUIT DE LA CROIX SAINTE MARIE", "CIRCUIT AGRICULTURE", "CIRCUIT DES POTIERS", "CIRCUIT DU MOULIN ET SOURCES DE L OISON"],
    lire: (os) => os.filter((o) => txt(o.properties.entretien) === "CCRS" && !balisageGr(txt(o.properties.balisage))).map((o, i) => ({ id: parObjet(o, i, "id"), nom: txt(o.properties.nom), indice: "à pied" as const, segments: lignes(o.geometry), longueurKm: km(o.properties.km) })),
    charger: geojson(4326) },
  { cle: "aev-ile-de-france", url: "https://data.iledefrance.fr/api/explore/v2.1/catalog/datasets/itineraire_balade/exports/geojson",
    attribution: "Agence des espaces verts d'Île-de-France, itinéraires de balade (06/2013)", licence: "ODbL 1.0", page: "https://data.iledefrance.fr/explore/dataset/itineraire_balade/information/",
    // Une promenade arrive parfois en morceaux (trois lignes « … à Mélique ») : réunis par NOM, chaînés à la mesure ;
    // la longueur à retrouver est celle de TOUTES ses lignes (« La forêt à la ville » : 3,2 km publiés, 2,6 chaînés).
    // `id_promena` n'identifie pas une promenade (le 0 en porte quatre) : c'est un rang dans chaque site.
    // Les deux promenades de Bondy, mises en réserve au cinquième visa (16 à 22 % de leur tracé sur le GRP® de la
    // Ceinture verte), sont reprises : règle des chemins partagés choisie par Cyprien le 29/11/2026 (data/LICENCE.md).
    lire: (os) => [...regrouper(os, (o) => txt(o.properties.nom_b).replace(/d"/g, "d'").toLowerCase())]
      .map(([n, e]) => ({ id: n, nom: txt(e.objets[0].properties.nom_b).replace(/d"/g, "d'").replace(/^./, (c) => c.toUpperCase()), indice: "à pied" as const, segments: e.segments, longueurKm: e.longueurKm })),
    charger: geojson(4326) },
  // Accord écrit du Département (03/12/2026) : la licence n'est publiée sur aucune page ; `page` est le portail cité.
  { cle: "haute-loire", url: "https://admin.sportsnature.hauteloire.fr/api/v2/trek/?format=geojson&page=1&page_size=10000",
    attribution: "Département de la Haute-Loire, itinéraires du PDESI (12/2026)", licence: "CC BY-ND 4.0",
    page: "https://sportsnature.hauteloire.fr", distanceAnnoncee: true,
    lire: lireHauteLoire },
];
