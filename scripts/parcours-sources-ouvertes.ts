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
import { versWgs84, systemeDe, projectionDuPrj, lireWkb, hexEnOctets, lireShp, lireDbf, lireGpx, lireWkt, lireCsv } from "./parcours-formats";

type LL = [number, number];
type Geometrie = { type: string; coordinates?: unknown; geometries?: Geometrie[] };
type Objet = { properties: Record<string, unknown>; geometry: Geometrie | null };

/** Le sport donné par la source : précis (`Running`, `Trail`…), « à pied » (le relief tranche), ou `null` (écarté). */
export type Indice = "Running" | "Trail" | "VTT" | "Vélo (Route)" | "à pied" | null;

/** `longueurKm` : la longueur que la SOURCE annonce, quand elle la donne (contrôle du tracé à l'import). */
export type CandidatOuvert = { id: string; nom: string; indice: Indice; segments: LL[][]; reseau?: string; longueurKm?: number | null };

export type SourceOuverte = {
  cle: string;                 // court, stable : entre dans l'identifiant de chaque parcours
  url: string;
  attribution: string;         // « Producteur, jeu (date) » : la Licence Ouverte exige source ET date
  licence: "Licence Ouverte 2.0" | "Licence Ouverte 1.0" | "ODbL 1.0";
  page: string;                // où la licence est écrite
  lire: (objets: Objet[]) => CandidatOuvert[];
  /**
   * Le fichier téléchargé n'est pas un GeoJSON en WGS 84 (Shapefile, GeoPackage, GPX, WKB,
   * Lambert 93…) : `charger` le lit en objets GeoJSON en [longitude, latitude].
   */
  charger?: (fichier: string) => Objet[];
  /** Fichiers voisins publiés à part (le .dbf et le .prj d'un Shapefile) : gardés en `<fichier>.<extension>`. */
  complements?: string[];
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
    && /(?<![\p{L}])(CDRP\d*|CDRando|FFRP|FFRandonn[ée]e)(?![\p{L}])|comit[ée] (d[ée]partemental )?de (la )?randonn[ée]e|f[ée]d[ée]ration fran[çc]aise de (la )?randonn[ée]e|(homologu|labellis)[ée]e?s?\s+(PR|GR|par la f[ée]d[ée]ration)/iu.test(v));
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
    && /^\s*PR(?![\p{L}])|petites?\s+randonn[ée]es?|promenades?\s+et\s+(de\s+)?randonn[ée]es?/iu.test(v));
}

/**
 * Un balisage de GR® (blanc et rouge) ou de GRP® (jaune et rouge), écrit comme la source l'écrit :
 * « Gr (blanc et rouge) », « Jaune et blanc/rouge », « PR GR », « GR® » (relecture du 28/11/2026).
 * Le parcours suit alors un GR® sur tout ou partie de son tracé : écarté.
 */
export const balisageGr = (b: string) =>
  /(?<![\p{L}])GRP?(?![\p{L}])|GR®|blanc\s*(et|\/|-)\s*rouge|rouge\s*(et|\/|-)\s*blanc|jaune\s*(et|\/|-)\s*rouge|rouge\s*(et|\/|-)\s*jaune/iu.test(b);

const ODS = (portail: string, jeu: string) => `https://${portail}/api/explore/v2.1/catalog/datasets/${jeu}/exports/geojson`;
const parObjet = (o: Objet, i: number, cle: string) => txt(o.properties[cle]) || String(i);

export const SOURCES_OUVERTES: SourceOuverte[] = [
  // ── Course à pied en ville ────────────────────────────────────────────────────────────────
  { cle: "strasbourg", url: ODS("data.strasbourg.eu", "boucles_sportives_vitaboucle"),
    attribution: "Eurométropole de Strasbourg, boucles sportives Vitaboucle", licence: "Licence Ouverte 2.0",
    page: "https://data.strasbourg.eu/explore/dataset/boucles_sportives_vitaboucle/information/",
    lire: (os) => os.map((o, i) => ({ id: parObjet(o, i, "id"), nom: `Vitaboucle · ${txt(o.properties.nom)}`, indice: "Running", segments: lignes(o.geometry) })) },
  { cle: "mulhouse", url: ODS("data.mulhouse-alsace.fr", "68224_sport_running-mulhouse"),
    attribution: "Ville de Mulhouse, parcours de running (2024)", licence: "Licence Ouverte 2.0",
    page: "https://www.data.gouv.fr/datasets/les-parcours-de-running-de-la-ville-de-mulhouse",
    lire: (os) => os.map((o, i) => ({ id: String(i), nom: txt(o.properties.nom_circui), indice: "Running", segments: lignes(o.geometry) })) },
  { cle: "cannes-ut", url: ODS("data.cannes.fr", "parcours-cannes-urban-trail"),
    attribution: "Ville de Cannes, Cannes Urban Trail", licence: "Licence Ouverte 2.0",
    page: "https://www.data.gouv.fr/datasets/parcours-sportifs-cannes-urban-trail",
    lire: (os) => os.map((o, i) => ({ id: String(i), nom: `Cannes Urban Trail · ${txt(o.properties.parcours)}`, indice: "Running", segments: lignes(o.geometry) })) },
  { cle: "cannes-sp", url: ODS("data.cannes.fr", "parcours-super-parc"),
    attribution: "Ville de Cannes, Super Parcours", licence: "Licence Ouverte 2.0",
    page: "https://www.data.gouv.fr/datasets/parcours-sportifs-cannes-urban-trail",
    lire: (os) => os.map((o, i) => ({ id: String(i), nom: `Super Parcours · ${txt(o.properties.parcours)}`, indice: "Running", segments: lignes(o.geometry) })) },
  { cle: "bayonne", url: "https://www.bayonne.fr/fileadmin/open-data/geojson/bayonne_parcours_trace.geojson",
    attribution: "Ville de Bayonne, parcours sportifs urbains", licence: "Licence Ouverte 2.0",
    page: "https://www.data.gouv.fr/datasets/parcours-sportifs-urbains-bayonne",
    lire: (os) => os.filter((o) => !/ferm/i.test(txt(o.properties.statut))).map((o, i) => ({ id: parObjet(o, i, "ogc_fid"), nom: txt(o.properties.nom_parcours), indice: "Running", segments: lignes(o.geometry) })) },
  { cle: "sqy", url: "https://opendata.sqy.fr/data-fair/api/v1/datasets/parcours-sportifs-ca-saint-quentin-en-yvelines/raw",
    attribution: "Saint-Quentin-en-Yvelines, parcours sportifs", licence: "Licence Ouverte 2.0",
    page: "https://www.data.gouv.fr/datasets/parcours-sportifs-ca-saint-quentin-en-yvelines",
    lire: (os) => os.map((o, i) => ({ id: parObjet(o, i, "ID"), nom: txt(o.properties.NOM), indice: "Running", segments: lignes(o.geometry) })) },
  { cle: "rennes", url: ODS("data.rennesmetropole.fr", "parcours-pedestres-sur-la-ville-de-rennes"),
    attribution: "Ville de Rennes, parcours pédestres (2018)", licence: "ODbL 1.0",
    page: "https://data.rennesmetropole.fr/explore/dataset/parcours-pedestres-sur-la-ville-de-rennes/information/",
    lire: (os) => os.map((o, i) => ({ id: parObjet(o, i, "objectid"), nom: txt(o.properties.denomination),
      indice: /jogging/i.test(txt(o.properties.type)) ? "Running" : /rustique/i.test(txt(o.properties.type)) ? "Running" : "à pied", segments: lignes(o.geometry) })) },
  { cle: "toulouse-balade", url: ODS("data.toulouse-metropole.fr", "balade"),
    attribution: "Toulouse Métropole, itinéraires des balades", licence: "Licence Ouverte 2.0",
    page: "https://data.toulouse-metropole.fr/explore/dataset/balade/information/",
    lire: (os) => os.map((o, i) => ({ id: parObjet(o, i, "id"), nom: txt(o.properties.nom), indice: /sport/i.test(txt(o.properties.nom)) ? "Running" : "à pied", segments: lignes(o.geometry) })) },
  { cle: "toulouse-velo", url: ODS("data.toulouse-metropole.fr", "randonnees-velos"),
    attribution: "Toulouse Métropole, rando-vélos", licence: "Licence Ouverte 2.0",
    page: "https://data.toulouse-metropole.fr/explore/dataset/randonnees-velos/information/",
    lire: (os) => os.map((o, i) => ({ id: String(i), nom: txt(o.properties.nom), indice: "Vélo (Route)", segments: lignes(o.geometry) })) },
  { cle: "lyon", url: "https://data.grandlyon.com/geoserver/metropole-de-lyon/ows?SERVICE=WFS&VERSION=2.0.0&request=GetFeature&typename=metropole-de-lyon:boucle-de-randonnee&outputFormat=application/json&SRSNAME=EPSG:4326",
    attribution: "Métropole de Lyon, boucles communales de randonnée", licence: "Licence Ouverte 2.0",
    page: "https://www.data.gouv.fr/datasets/boucles-communales-de-randonnee-de-la-metropole-de-lyon-1",
    lire: (os) => os.map((o, i) => ({ id: parObjet(o, i, "gid"), nom: txt(o.properties.nom), indice: "à pied", segments: lignes(o.geometry) })) },
  { cle: "paris", url: ODS("opendata.paris.fr", "paris-autrement-balades-dans-les-arrondissements-peripheriques-parcours"),
    attribution: "Ville de Paris, Paris autrement – balades", licence: "ODbL 1.0",
    page: "https://opendata.paris.fr/explore/dataset/paris-autrement-balades-dans-les-arrondissements-peripheriques-parcours/information/",
    lire: (os) => os.map((o, i) => ({ id: parObjet(o, i, "identifiant"), nom: txt(o.properties.titre_balade), indice: "à pied", segments: lignes(o.geometry) })) },
  { cle: "idf-loisirs", url: ODS("data.iledefrance.fr", "iles_de_loisirs_itineraires"),
    attribution: "Région Île-de-France, itinéraires des îles de loisirs", licence: "Licence Ouverte 2.0",
    page: "https://data.iledefrance.fr/explore/dataset/iles_de_loisirs_itineraires/information/",
    lire: (os) => os.map((o, i) => ({ id: parObjet(o, i, "idl") + `-${i}`, nom: txt(o.properties.nom_iti), indice: indiceDePratique(txt(o.properties.type_iti)), segments: lignes(o.geometry) })) },
  { cle: "tours", url: ODS("data.tours-metropole.fr", "circuit-de-randonnee-pedestre"),
    attribution: "Tours Métropole Val de Loire, circuits de randonnée pédestre (2020)", licence: "Licence Ouverte 2.0",
    page: "https://data.tours-metropole.fr/explore/dataset/circuit-de-randonnee-pedestre/information/",
    lire: (os) => os.map((o, i) => ({ id: parObjet(o, i, "id_circuit"), nom: txt(o.properties.libelle).replace(/\s+/g, " "), indice: "à pied", segments: lignes(o.geometry) })) },
  { cle: "clermont", url: ODS("opendata.clermontmetropole.eu", "21-circuits-de-randonnee-la-metro-en-balade"),
    attribution: "Clermont Auvergne Métropole, la Métro en balade", licence: "Licence Ouverte 2.0",
    page: "https://opendata.clermontmetropole.eu/explore/dataset/21-circuits-de-randonnee-la-metro-en-balade/information/",
    lire: (os) => os.map((o, i) => ({ id: parObjet(o, i, "id"), nom: txt(o.properties.nom_itineraire), indice: indiceDePratique(txt(o.properties.pratique)), segments: lignes(o.geometry) })) },
  // ── Trail et montagne ─────────────────────────────────────────────────────────────────────
  { cle: "isere-trail", url: ODS("opendata.isere.fr", "pdesi_trail"),
    attribution: "Département de l'Isère, PDESI Trail", licence: "Licence Ouverte 2.0",
    page: "https://opendata.isere.fr/explore/dataset/pdesi_trail/information/",
    lire: (os) => os.map((o, i) => ({ id: parObjet(o, i, "id"), nom: txt(o.properties.nom_parcours), indice: "Trail", segments: lignes(o.geometry) })) },
  { cle: "cevennes", url: "https://static.data.gouv.fr/resources/itineraires-de-randonnee-du-parc-national-des-cevennes/20260529-132416/itineraires-rando-export.json",
    attribution: "Parc national des Cévennes, itinéraires de randonnée (05/2026)", licence: "Licence Ouverte 1.0",
    page: "https://www.data.gouv.fr/datasets/itineraires-de-randonnee-du-parc-national-des-cevennes",
    lire: (os) => os.map((o, i) => ({ id: parObjet(o, i, "id_local"), nom: txt(o.properties.nom_itineraire), indice: indiceDePratique(txt(o.properties.pratique)), segments: lignes(o.geometry), reseau: `${txt(o.properties.balisage)} ${txt(o.properties.reseaux)}` })) },
  { cle: "ecrins", url: "https://data.ecrins-parcnational.fr/files/randos_pne.geojson",
    attribution: "Parc national des Écrins, randonnées", licence: "Licence Ouverte 2.0",
    page: "https://www.data.gouv.fr/datasets/randonnees-du-parc-national-des-ecrins",
    lire: (os) => os.map((o, i) => ({ id: parObjet(o, i, "id_source"), nom: txt(o.properties.nom), indice: indiceDePratique(txt(o.properties.pratique)), segments: lignes(o.geometry), reseau: `${txt(o.properties.balisage)} ${txt(o.properties.reseaux)}` })) },
  { cle: "pnr-paca", url: "https://www.datasud.fr/geoserver/parcs-naturels-regionaux-de-provence-alpes-cote-dazur/ows?service=WFS&version=2.0.0&request=GetFeature&typeNames=parcs-naturels-regionaux-de-provence-alpes-cote-dazur:itineraires-de-randonnees-a-pied-a-velo-a-vtt-et-a-cheval&outputFormat=application/json&srsName=EPSG:4326",
    attribution: "Parcs naturels régionaux de Provence-Alpes-Côte d'Azur, Chemins des Parcs", licence: "Licence Ouverte 2.0",
    page: "https://www.data.gouv.fr/datasets/parcs-naturels-regionaux-itineraires-de-randonnees-a-pied-a-velo-a-vtt-et-a-cheval-publie-dans-chemins-des-parcs",
    // Le nom porte la commune en tête, en majuscules (« ARLES - Le marais… ») : on garde le titre.
    lire: (os) => os.map((o, i) => ({ id: parObjet(o, i, "id"), nom: txt(o.properties.name_fr).replace(/^[A-ZÀ-Ü' -]{3,}\s-\s/, ""), indice: indiceDePratique(txt(o.properties.practice)), segments: lignes(o.geometry), reseau: txt(o.properties.network) })) },
  { cle: "nice-vtt", url: "https://opendata.nicecotedazur.org/data/storage/f/2015-10-21T08%3A57%3A22.609Z/sentiers-vtt-nca-1.geojson",
    attribution: "Métropole Nice Côte d'Azur, sentiers VTT (2015)", licence: "Licence Ouverte 2.0",
    page: "https://www.data.gouv.fr/datasets/cartographie-des-sentiers-vtt-des-communes-de-la-metropole",
    lire: (os) => os.map((o, i) => ({ id: parObjet(o, i, "ID_NCA"), nom: txt(o.properties.NOM), indice: "VTT", segments: lignes(o.geometry) })) },
  // ── Départements ─────────────────────────────────────────────────────────────────────────
  { cle: "loire-atlantique", url: ODS("data.loire-atlantique.fr", "224400028_itineraires-de-promenade-et-de-randonnee-en-loire-atlantique-pdipr"),
    attribution: "Département de Loire-Atlantique, PDIPR (2021)", licence: "Licence Ouverte 2.0",
    page: "https://data.loire-atlantique.fr/explore/dataset/224400028_itineraires-de-promenade-et-de-randonnee-en-loire-atlantique-pdipr/information/",
    lire: (os) => os.map((o, i) => {
      const cat = txt(o.properties.cat);
      return { id: parObjet(o, i, "gencomm"), nom: txt(o.properties.nomoffre), indice: /p[ée]destre/i.test(cat) ? "à pied" as const : /vtt/i.test(cat) ? "VTT" as const : null, segments: lignes(o.geometry), reseau: txt(o.properties.type_ffrp) };
    }) },
  { cle: "doubs", url: ODS("opendata.doubs.fr", "itineraires-randonnee-exploredoubs"),
    attribution: "Département du Doubs, itinéraires de randonnée", licence: "ODbL 1.0",
    page: "https://www.data.gouv.fr/datasets/itineraires-de-randonnee",
    lire: (os) => os.map((o, i) => ({ id: String(i), nom: txt(o.properties.name_fr), indice: indiceDePratique(txt(o.properties.practice)), segments: lignes(o.geometry), reseau: txt(o.properties.network) })) },
  { cle: "calvados", url: "https://data.calvados.fr/environnement/itineraires_randonnees.geojson",
    attribution: "Département du Calvados, circuits qualité", licence: "Licence Ouverte 2.0",
    page: "https://www.data.gouv.fr/datasets/itineraires-de-randonnee-circuits-qualite-departement-du-calvados",
    lire: (os) => os.map((o, i) => ({ id: parObjet(o, i, "id"), nom: txt(o.properties.nom), indice: indiceDePratique(txt(o.properties.pratique_defaut)), segments: lignes(o.geometry) })) },
  // ── Lille : voies vertes de la MEL (regroupées par liaison, seulement celles qui EXISTENT) ──
  { cle: "mel-voies-vertes", url: "https://data.lillemetropole.fr/geoserver/ogc/features/v1/collections/mel_espacepublic:voies_vertes_chemins/items?f=json&limit=5000",
    attribution: "Métropole Européenne de Lille, voies vertes", licence: "Licence Ouverte 2.0",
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
  { cle: "dordogne", url: "https://static.data.gouv.fr/resources/boucles-de-randonnee-inscrites-au-plan-departemental-des-itineraires-de-petite-randonnee-du-departement-de-la-dordogne/20220617-160319/boucles-pdipr-cd24.json",
    attribution: "Département de la Dordogne, boucles du PDIPR (06/2022)", licence: "Licence Ouverte 2.0",
    page: "https://www.data.gouv.fr/datasets/boucles-de-randonnee-inscrites-au-plan-departemental-des-itineraires-de-petite-randonnee-du-departement-de-la-dordogne",
    // 4 boucles portent le nom d'une application commerciale (« SityTrail - B1… ») : écartées, le tracé
    // pourrait venir de cette application et non du département.
    lire: (os) => os.filter((o) => !/sity\s*trail/i.test(txt(o.properties.NOM_BOUCLE))).map((o, i) => ({ id: parObjet(o, i, "OBJECTID"), nom: txt(o.properties.NOM_BOUCLE), indice: indiceDuNom(txt(o.properties.NOM_BOUCLE), "à pied"), segments: lignes(o.geometry), longueurKm: km(o.properties.LONGUEUR) })),
    charger: geojson(4326) },
  { cle: "ain", url: "https://departement-ain.opendata.arcgis.com/api/download/v1/items/09837461f2e146fda2fafc7aa0698a10/geojson?layers=101",
    attribution: "Département de l'Ain, itinéraires du PDIPR (02/2026)", licence: "Licence Ouverte 2.0",
    page: "https://www.data.gouv.fr/datasets/pdipr-itineraire",
    // Seulement ce que le département DIFFUSE (`g_diffusion`), pédestre, et pas un balisage « en projet ».
    lire: (os) => os.filter((o) => txt(o.properties.g_diffusion) === "OUI" && /p[ée]destre/i.test(txt(o.properties.g_usage)) && !/projet/i.test(txt(o.properties.g_balisage)) && !balisageGr(txt(o.properties.g_balisage)))
      .map((o, i) => ({ id: parObjet(o, i, "globalid"), nom: txt(o.properties.g_nom_iti), indice: "à pied", segments: lignes(o.geometry), reseau: txt(o.properties.g_n_prog), longueurKm: km(o.properties.dist_num) })),
    charger: geojson(4326) },
  { cle: "nievre", url: "https://static.data.gouv.fr/resources/departement-de-la-nievre-randonnees/20260602-060011/cd58-randonnee-2025.json",
    attribution: "Département de la Nièvre, randonnées (06/2026)", licence: "Licence Ouverte 2.0",
    page: "https://www.data.gouv.fr/datasets/departement-de-la-nievre-randonnees",
    // Écartés : GR®, GRP® (balisage ou pratique « Grande Randonnée »), comité de la FFRandonnée (CDRP), producteur inconnu.
    // Le jeu mêle comités et collectivités : un itinéraire SANS producteur dit est écarté (doute).
    lire: (os) => os.filter((o) => txt(o.properties.producteur) !== "" && !producteurFfrandonnee(txt(o.properties.producteur)) && !/grande/i.test(txt(o.properties.pratique)) && !balisageGr(txt(o.properties.balisage)))
      .map((o, i) => ({ id: parObjet(o, i, "id_local"), nom: txt(o.properties.nom_itineraire), indice: indiceDePratique(txt(o.properties.pratique)), segments: lignes(o.geometry), reseau: txt(o.properties.balisage), longueurKm: km(o.properties.longueur) })),
    charger: jsonWkb("Randonnee", "latin1") },
  { cle: "haute-garonne", url: "https://data.haute-garonne.fr/api/explore/v2.1/catalog/datasets/itineraires-promenades-randonnees-haute-garonne/exports/geojson",
    attribution: "Département de la Haute-Garonne, itinéraires du PDIPR (11/2026)", licence: "Licence Ouverte 2.0",
    page: "https://www.data.gouv.fr/datasets/plan-departemental-des-itineraires-de-promenade-et-de-randonnee-pdipr-2",
    // Des TRONÇONS (2 425) : un itinéraire = ses tronçons de même nom, chaînés à la mesure (un tracé
    // troué est refusé). Les tronçons des GR® ne sont pas repris.
    lire: (os) => [...regrouper(os, (o) => txt(o.properties.nom_itineraire), (o) => !/^GR/i.test(txt(o.properties.type_itineraire)))]
      .map(([n, e]) => ({ id: n, nom: n, indice: indiceDuNom(n, "à pied"), segments: e.segments, longueurKm: e.longueurKm })),
    charger: geojson(4326) },
  { cle: "eure-et-loir-vtt", url: ODS("data.eurelien.fr", "circuits-de-randonnee-vtt-en-eure-et-loir1"),
    attribution: "Département d'Eure-et-Loir, circuits VTT (02/2022)", licence: "Licence Ouverte 2.0",
    page: "https://www.data.gouv.fr/datasets/circuits-de-randonnee-vtt-en-eure-et-loir",
    lire: (os) => os.map((o, i) => ({ id: String(i), nom: txt(o.properties.title), indice: "VTT", segments: lignes(o.geometry) })) },
  { cle: "eure-et-loir-velo", url: ODS("data.eurelien.fr", "circuits-de-randonnee-a-velo-en-eure-et-loir"),
    attribution: "Département d'Eure-et-Loir, circuits à vélo (11/2026)", licence: "Licence Ouverte 2.0",
    page: "https://www.data.gouv.fr/datasets/circuits-de-randonnee-a-velo-en-eure-et-loir",
    lire: (os) => os.map((o, i) => ({ id: txt(o.properties.title) || String(i), nom: txt(o.properties.title), indice: "Vélo (Route)", segments: lignes(o.geometry) })) },
  { cle: "lannion", url: "https://datarmor.cotesdarmor.fr/data-fair/api/v1/datasets/itineraires-de-randonnee-pedestre/convert",
    attribution: "Lannion-Trégor Communauté, itinéraires de randonnée pédestre (11/2026)", licence: "Licence Ouverte 2.0",
    page: "https://www.data.gouv.fr/datasets/itineraires-de-randonnee-pedestre-de-lannion-tregor-communaute",
    // Organisme inconnu (11) : écarté, le jeu compte aussi des itinéraires de la FFRandonnée.
    lire: (os) => os.filter((o) => txt(o.properties.organisme) !== "" && !producteurFfrandonnee(txt(o.properties.organisme))).map((o, i) => {
      const { nom, reseau } = sansTypePr(txt(o.properties.nom));
      return { id: parObjet(o, i, "iti_id"), nom, indice: "à pied" as const, segments: lignes(o.geometry), reseau, longueurKm: km(o.properties.longueur, 0.001) };
    }),
    charger: geojson(4326, "latin1") },
  { cle: "cotes-darmor", url: "https://datarmor.cotesdarmor.fr/data-fair/api/v1/datasets/itineraires-de-randonnee-inscrits-au-pdipr-du-departement-des-cotes-darmor/raw",
    attribution: "Département des Côtes-d'Armor, itinéraires du PDIPR (11/2026)", licence: "Licence Ouverte 2.0",
    page: "https://www.data.gouv.fr/datasets/itineraires-de-randonnee-inscrits-au-pdipr-du-departement-des-cotes-darmor",
    // « Schéma national des itinéraires de randonnée » ; écartés : comité de la FFRandonnée (CDRP), GR®, producteur inconnu.
    lire: (os) => os.filter((o) => txt(o.properties.producteur) !== "" && !producteurFfrandonnee(txt(o.properties.producteur)) && !balisageGr(txt(o.properties.balisage))).map((o, i) => {
      const { nom, reseau } = sansTypePr(txt(o.properties.nom_itineraire));
      const pr = txt(o.properties.pratique);
      return { id: parObjet(o, i, "id_local"), nom, indice: /accessible/i.test(pr) ? "à pied" as const : indiceDePratique(pr), segments: lignes(o.geometry), reseau: [reseau, txt(o.properties.balisage)].filter(Boolean).join(","), longueurKm: km(o.properties.longueur, 0.001) };
    }),
    charger: csvWkt(2154) },
  { cle: "chatellerault", url: "https://static.data.gouv.fr/resources/chemins-de-randonnees-ca-grand-chatellerault/20260309-092948/chemins-rando.gpkg",
    attribution: "Communauté d'agglomération de Grand Châtellerault, chemins de randonnée (03/2026)", licence: "Licence Ouverte 2.0",
    page: "https://www.data.gouv.fr/datasets/chemins-de-randonnees-ca-grand-chatellerault",
    // `valide` : le circuit est entretenu ; « pas géré actuellement » : écarté.
    lire: (os) => os.filter((o) => txt(o.properties.valide) === "Oui" && !/pas g[ée]r/i.test(txt(o.properties.observ)))
      .map((o, i) => ({ id: parObjet(o, i, "id"), nom: txt(o.properties.nom), indice: "à pied", segments: lignes(o.geometry), longueurKm: km(o.properties.longueur2) })),
    charger: gpkg("chemins_rando") },
  { cle: "capatlantique", url: ODS("data.capatlantique.fr", "244400610_circuits-rando"),
    attribution: "Cap Atlantique, circuits de randonnée (09/2025)", licence: "Licence Ouverte 2.0",
    page: "https://www.data.gouv.fr/datasets/circuits-de-randonnees-pour-le-territoire-de-cap-atlantique",
    // `kilometre` est en MÈTRES dans ce jeu (« 11692,68 » pour une boucle de Guérande).
    lire: (os) => os.map((o, i) => ({ id: String(i), nom: txt(o.properties.nom), indice: "à pied", segments: lignes(o.geometry), longueurKm: km(o.properties.kilometre, 0.001) })) },
  { cle: "besancon", url: "https://datasets.grandbesancon.fr/fichiers/randogbm/Fichiers_GPX_randonnees_Besancon_2024.zip",
    attribution: "Grand Besançon Métropole, circuits de randonnée (11/2024)", licence: "Licence Ouverte 2.0",
    page: "https://www.data.gouv.fr/datasets/circuits-de-randonnees-4",
    lire: (os) => os.map((o) => ({ id: txt(o.properties.fichier), nom: txt(o.properties.nom).replace(/\s+-\s+Besan[çc]on Grandes Heures Nature$/i, ""), indice: indiceDuNom(txt(o.properties.nom), "à pied"), segments: lignes(o.geometry) })),
    charger: gpxDansZip() },
  { cle: "saint-nazaire", url: ODS("data.saintnazaireagglo.fr", "244400644_circuits_rando_carene"),
    attribution: "Saint-Nazaire Agglo (CARENE), circuits de randonnée (10/2025)", licence: "Licence Ouverte 2.0",
    page: "https://www.data.gouv.fr/datasets/circuits-de-randonnees-sur-le-territoire-de-saint-nazaire-agglo-1",
    lire: (os) => os.map((o, i) => ({ id: txt(o.properties.nom) || String(i), nom: txt(o.properties.nom), indice: "à pied", segments: lignes(o.geometry), longueurKm: km(o.properties.kilometre) })) },
  { cle: "lunel-pedestre", url: "https://static.data.gouv.fr/resources/circuits-de-randonnee-pedestre/20261110-000208/202611-circuits-pedestres-geojson-wgs84-4326.zip",
    attribution: "Lunel Agglo, circuits de randonnée pédestre (11/2026)", licence: "Licence Ouverte 2.0",
    page: "https://www.data.gouv.fr/datasets/circuits-de-randonnee-pedestre",
    lire: (os) => os.map((o, i) => ({ id: parObjet(o, i, "numero"), nom: txt(o.properties.nom), indice: "à pied", segments: lignes(o.geometry) })),
    charger: geojsonDansZip(/\.geojson$/i) },
  { cle: "lunel-vtt", url: "https://static.data.gouv.fr/resources/circuits-vtt/20261110-000142/202611-circuits-vtt-geojson-wgs84-4326.zip",
    attribution: "Lunel Agglo, circuits VTT (11/2026)", licence: "Licence Ouverte 2.0",
    page: "https://www.data.gouv.fr/datasets/circuits-vtt",
    lire: (os) => os.map((o, i) => ({ id: parObjet(o, i, "numero"), nom: txt(o.properties.nom_itineraire).replace(/^Circuit n°\s*\d+\s*-\s*/i, ""), indice: "VTT", segments: lignes(o.geometry), longueurKm: km(o.properties.longueur, 0.001) })),
    charger: geojsonDansZip(/\.geojson$/i) },
  { cle: "alpes-haute-provence", url: "https://www.datasud.fr/geoserver/conseil-departemental-des-alpes-de-haute-provence/ows?service=WFS&version=1.0.0&request=GetFeature&typeName=conseil-departemental-des-alpes-de-haute-provence:cd04_selection-parcours_pdipr__2018.zip&outputFormat=application/json&srsName=EPSG:4326",
    attribution: "Département des Alpes-de-Haute-Provence, parcours du PDIPR (02/2021)", licence: "Licence Ouverte 2.0",
    page: "https://www.data.gouv.fr/datasets/selection-parcours-randonnee-plan-departemental-des-itineraires-promenade-et-randonnee",
    // Le réseau dit GR®/GRP® n'importe où dans la liste (« VTT, GR® ») : écarté.
    lire: (os) => os.filter((o) => !/GR/i.test(txt(o.properties.reseaux)) && !balisageGr(txt(o.properties.reseaux))).map((o, i) => ({ id: parObjet(o, i, "id"), nom: txt(o.properties.nom), indice: indiceDePratique(txt(o.properties.pratique)), segments: lignes(o.geometry), reseau: txt(o.properties.reseaux), longueurKm: km(o.properties.longueur_3, 0.001) })),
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
  { cle: "aude-velo", url: ODS("opendata.aude.fr", "cd11-veloroutes-voies-vertes"),
    attribution: "Département de l'Aude, véloroutes et voies vertes (08/2023)", licence: "Licence Ouverte 2.0",
    page: "https://www.data.gouv.fr/datasets/veloroutes-et-voies-vertes-du-departement-de-laude",
    // Les tronçons d'un même itinéraire (`n_iti` + nom) réunis.
    lire: (os) => [...regrouper(os, (o) => `${txt(o.properties.n_iti)}|${txt(o.properties.nom)}`)]
      .map(([k, e]) => ({ id: k, nom: k.split("|")[1], indice: "Vélo (Route)" as const, segments: e.segments, longueurKm: e.longueurKm })) },
  { cle: "saint-lo", url: "https://dcat-server.azurewebsites.net/7b195c828aa74577afec7d6c223cddaa/ZwfwKQP3yKYIY2i9paULtVkWRypC0/download/cc9869d3b1a544ddbadad5b3beb6f532/601a3709e18549ea9868df9cde123e7d",
    attribution: "Saint-Lô Agglo, circuits de randonnée (08/2023)", licence: "Licence Ouverte 2.0",
    page: "https://www.data.gouv.fr/datasets/circuits-de-randonnees-direction-du-developpement-economique-et-de-la-promotion-du-territoire-saint-lo-agglo-attitude-manche-2023",
    // Un circuit à plusieurs usages (« Equestre / VTT / Pédestre ») : le premier usage RETENU (à pied, puis VTT, puis vélo).
    lire: (os) => os.map((o, i) => {
      const usages = txt(o.properties.type).split("/").map((u) => indiceDePratique(u.trim()));
      const indice = (["à pied", "Running", "Trail", "VTT", "Vélo (Route)"] as const).find((x) => usages.includes(x)) ?? null;
      return { id: String(i), nom: txt(o.properties.nom), indice, segments: lignes(o.geometry), longueurKm: km(o.properties.distance) };
    }),
    charger: shpDansZip(/\.shp$/i) },
  { cle: "frontonnais", url: "https://static.data.gouv.fr/resources/sentiers-de-randonnees-dans-le-frontonnais/20250516-110719/ccf-sentiersrandonnee.zip",
    attribution: "Communauté de communes du Frontonnais, sentiers de randonnée (05/2025)", licence: "Licence Ouverte 1.0",
    page: "https://www.data.gouv.fr/datasets/sentiers-de-randonnees-dans-le-frontonnais",
    // `code` n'est pas unique (deux « A7 » de longueurs différentes) : l'identifiant est `id`.
    lire: (os) => os.map((o, i) => ({ id: String(Math.round(Number(o.properties.id)) || i), nom: txt(o.properties.nom_rando), indice: "à pied", segments: lignes(o.geometry), longueurKm: km(o.properties.longueur, 0.001) })),
    charger: shpDansZip(/^circuits\.shp$/i) },
  // ══ Deuxième lot du 28/11/2026 (nuit) : course en ville, VTT, vélo — licences relues le même jour ══
  { cle: "isere-vtt", url: ODS("opendata.isere.fr", "pdesi_vtt"),
    attribution: "Département de l'Isère, PDESI VTT (11/2026)", licence: "Licence Ouverte 2.0", page: "https://www.data.gouv.fr/datasets/pdesi-vtt",
    lire: (os) => os.map((o, i) => ({ id: parObjet(o, i, "id"), nom: txt(o.properties.nom_parcours).replace(/^VTT\s*-\s*/i, "VTT "), indice: "VTT" as const, segments: lignes(o.geometry), longueurKm: km(o.properties.distance_parcours) })) },
  { cle: "lorient", url: "https://carto.lorient-agglo.bzh/server/services/Service_WMS_ISOGEO/MapServer/WFSServer?request=GetFeature&service=WFS&typeName=Service_WFS_ISOGEO:PDIPR&version=2.0.0&srsname=urn:ogc:def:crs:EPSG::4326&outputFormat=GEOJSON",
    attribution: "Lorient Agglomération, chemins de randonnée (06/2026)", licence: "Licence Ouverte 2.0", page: "https://www.data.gouv.fr/datasets/chemins-de-randonnee-de-lorient-agglomeration",
    // Des TRONÇONS (3 954) : un itinéraire = ses tronçons de même nom ; label autre que « Petite randonnée » (inconnu) écarté.
    lire: (os) => [...regrouper(os, (o) => txt(o.properties.nom_iti), (o) => txt(o.properties.l_label) === "Petite randonnée" && !/non concern/i.test(txt(o.properties.nom_iti)))]
      .map(([n, e]) => ({ id: n, nom: n, indice: /vtt/i.test(txt(e.objets[0].properties.l_vocation)) && !/p[ée]destre/i.test(txt(e.objets[0].properties.l_vocation)) ? "VTT" as const : "à pied" as const, segments: e.segments, longueurKm: e.longueurKm })),
    charger: geojsonRepare },
  { cle: "brest-pietons", url: "https://echanges.brest-metropole.fr/VIPDU72/GPB/PTL_TOU_BaladesAxes.zip",
    attribution: "Brest métropole, parcours piétons urbains (11/2026)", licence: "Licence Ouverte 2.0", page: "https://www.data.gouv.fr/datasets/circuits-des-parcours-pietons-urbains",
    lire: (os) => os.filter((o) => txt(o.properties.A_SUPPR) !== "OUI").map((o, i) => ({ id: parObjet(o, i, "ID"), nom: txt(o.properties.NOM), indice: /training|course|running/i.test(txt(o.properties.TYPE_PARC)) ? "Running" as const : "à pied" as const, segments: lignes(o.geometry), longueurKm: km(o.properties.LONGUEURKM) })),
    charger: shpDansZip(/\.shp$/i) },
  { cle: "grand-paris-sud-velo", url: ODS("data.grandparissud.fr", "gps-balades-en-velo"),
    attribution: "Grand Paris Sud, balades à vélo (09/2020)", licence: "Licence Ouverte 2.0", page: "https://www.data.gouv.fr/datasets/gps-balades-a-velo-1",
    lire: (os) => os.map((o, i) => ({ id: parObjet(o, i, "numero"), nom: txt(o.properties.nom), indice: /vtt/i.test(txt(o.properties.type)) ? "VTT" as const : "Vélo (Route)" as const, segments: lignes(o.geometry), longueurKm: km(o.properties.distance_km) })),
    charger: geojson(4326) },
  { cle: "lisieres-oise", url: "https://geo.compiegnois.fr/documents/metiers/mob/itinerairerandonnee_CC_des_Lisi%C3%A8res_de_l'Oise.gpkg",
    attribution: "Communauté de communes des Lisières de l'Oise, itinéraires de randonnée (11/2026)", licence: "Licence Ouverte 2.0", page: "https://www.data.gouv.fr/datasets/itineraire-de-randonnees-sur-la-communaute-de-communes-des-lisieres-de-loise",
    lire: (os) => os.filter((o) => !producteurFfrandonnee(txt(o.properties.producteur)) && !balisageGr(txt(o.properties.balisage))).map((o, i) => ({ id: parObjet(o, i, "id_local"), nom: txt(o.properties.nom_itineraire), indice: indiceDePratique(txt(o.properties.pratique)), segments: lignes(o.geometry), longueurKm: km(o.properties.longueur, 0.001) })),
    charger: gpkg("itinerairerandonnee_CC_des_Lisières_de_l'Oise") },
  { cle: "clermont-escapad", url: ODS("opendata.clermontmetropole.eu", "liste-des-randonnees-de-lescapad"),
    attribution: "Clermont Auvergne Métropole, randonnées de l'Escapad' (04/2026)", licence: "Licence Ouverte 2.0", page: "https://www.data.gouv.fr/datasets/liste-des-randonnees-de-lescapad",
    lire: (os) => os.filter((o) => !balisageGr(txt(o.properties.balisage))).map((o, i) => ({ id: parObjet(o, i, "id_local"), nom: txt(o.properties.nom_itineraire), indice: "à pied" as const, segments: lignes(o.geometry), longueurKm: km(o.properties.longueur, 0.001) })),
    charger: geojson(4326) },
  { cle: "lyon-ens", url: "https://data.grandlyon.com/geoserver/metropole-de-lyon/ows?SERVICE=WFS&VERSION=2.0.0&request=GetFeature&typename=metropole-de-lyon:eco_ecologie.sentier_nature&outputFormat=application/json&SRSNAME=EPSG:4326",
    attribution: "Métropole de Lyon, sentiers nature des espaces naturels sensibles (11/2026)", licence: "Licence Ouverte 2.0", page: "https://www.data.gouv.fr/datasets/sentiers-nature-des-espaces-naturels-sensibles-de-la-metropole-de-lyon",
    // Une « portion » ou une « liaison » n'est pas un parcours en soi.
    lire: (os) => os.filter((o) => !/portion|liaison/i.test(txt(o.properties.type))).map((o, i) => ({ id: parObjet(o, i, "identifiant"), nom: txt(o.properties.nom) + (/variante/i.test(txt(o.properties.type)) && txt(o.properties.commentaire) ? ` (${txt(o.properties.commentaire)})` : ""), indice: "à pied" as const, segments: lignes(o.geometry), longueurKm: km(o.properties.longueur) })),
    charger: geojson(4326) },
  { cle: "orange-velo", url: "https://www.datasud.fr/fr/dataset/datasets/3310/resource/4460/download/",
    attribution: "Communauté de communes du Pays d'Orange en Provence, boucles vélo (05/2019)", licence: "Licence Ouverte 2.0", page: "https://www.data.gouv.fr/datasets/velotourisme-boucles-locales-ccpop",
    lire: (os) => os.map((o, i) => ({ id: parObjet(o, i, "objectid"), nom: txt(o.properties.nom_circui), indice: "Vélo (Route)" as const, segments: lignes(o.geometry), longueurKm: km(o.properties.distance_k) })),
    charger: shpDansZip(/\.shp$/i) },
  { cle: "douaisis", url: "https://static.data.gouv.fr/resources/chemin-de-randonnee-du-douaisis/20180329-103501/CAD_Boucles_GPX.zip",
    attribution: "Douaisis Agglo, chemins de randonnée (03/2018)", licence: "Licence Ouverte 1.0", page: "https://www.data.gouv.fr/datasets/chemins-de-randonnee-du-douaisis",
    lire: (os) => os.map((o) => ({ id: txt(o.properties.fichier), nom: txt(o.properties.nom) || txt(o.properties.fichier).replace(/^CAD_/, "").replace(/_/g, " "), indice: "à pied" as const, segments: lignes(o.geometry) })),
    charger: gpxDansZip() },
  { cle: "nevers", url: "https://static.data.gouv.fr/resources/promenades-pietonnes/20170627-173222/PROMENADES_PIETONNES.zip",
    attribution: "Ville de Nevers, promenades piétonnes (06/2017)", licence: "Licence Ouverte 1.0", page: "https://www.data.gouv.fr/datasets/promenades-pietonnes",
    // Des tronçons : une promenade = ses tronçons de même nom.
    // Un « Projet de… » n'est pas encore un sentier ; « CD 58 » est le nom d'une route départementale.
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
    lire: (os) => os.map((o, i) => ({ id: String(i), nom: txt(o.properties.NOM), indice: "à pied" as const, segments: lignes(o.geometry), longueurKm: km(txt(o.properties.LONGUEUR).replace(/\s*km$/i, "")) })),
    charger: shpSepare() },
  { cle: "toulon-littoral", url: "https://psig-opendata-mtpm.hub.arcgis.com/api/download/v1/items/7151982b18774860bdd69d81b5e243a3/geojson?layers=18",
    attribution: "Métropole Toulon Provence Méditerranée, sentiers du littoral (08/2026)", licence: "ODbL 1.0", page: "https://www.data.gouv.fr/datasets/sentiers-du-littoral-de-la-metropole-tpm",
    // Les tronçons d'un même circuit réunis ; un itinéraire FERMÉ n'est pas repris.
    lire: (os) => [...regrouper(os, (o) => txt(o.properties.nom_circuit), (o) => !/ferm/i.test(txt(o.properties.type_sl)))]
      .map(([n, e]) => ({ id: n, nom: n, indice: "à pied" as const, segments: e.segments, longueurKm: e.longueurKm })),
    charger: geojson(4326) },
  // ══ Troisième lot du 28/11/2026 (nuit), portails Opendatasoft absents de data.gouv.fr ══
  // Licence ET description relues : une description peut restreindre ce que la licence permet
  // (Pyrénées-Atlantiques : « les tracés GR® sont utilisables uniquement dans un but personnel et non commercial »).
  { cle: "pyrenees-atlantiques", url: "https://data.opendatasoft.com/api/explore/v2.1/catalog/datasets/itineraires_randonnee_64@data64/exports/geojson",
    attribution: "Département des Pyrénées-Atlantiques, itinéraires de randonnée (11/2026)", licence: "Licence Ouverte 2.0", page: "https://data.opendatasoft.com/explore/dataset/itineraires_randonnee_64@data64/information/",
    // GR® et GR® de Pays écartés (la page le restreint à un usage personnel et non commercial).
    lire: (os) => os.filter((o) => !/GR/i.test(txt(o.properties.reseau)) && !balisageGr(txt(o.properties.reseau))).map((o, i) => {
      const pr = txt(o.properties.pratique), n = txt(o.properties.name);
      const indice: Indice = /gravel/i.test(n) ? "VTT" : /trail/i.test(n) ? "Trail" : /vae/i.test(pr) ? "Vélo (Route)" : indiceDePratique(pr);
      return { id: parObjet(o, i, "id"), nom: n, indice, segments: lignes(o.geometry), reseau: txt(o.properties.reseau), longueurKm: km(o.properties.length_2d) };
    }),
    charger: geojson(4326) },
  { cle: "herault-velo", url: "https://data.opendatasoft.com/api/explore/v2.1/catalog/datasets/boucles-cyclotouristiquesde-lherault@data-herault-occitanie/exports/geojson",
    attribution: "Département de l'Hérault, boucles cyclotouristiques (11/2026)", licence: "Licence Ouverte 2.0", page: "https://data.opendatasoft.com/explore/dataset/boucles-cyclotouristiquesde-lherault@data-herault-occitanie/information/",
    lire: (os) => os.map((o, i) => ({ id: txt(o.properties.numero) || String(i), nom: txt(o.properties.nom_complet) || txt(o.properties.nom), indice: "Vélo (Route)" as const, segments: lignes(o.geometry) })),
    charger: geojson(4326) },
  { cle: "herault-pdesi", url: "https://data.opendatasoft.com/api/explore/v2.1/catalog/datasets/pdesi-herault@data-herault-occitanie/exports/geojson",
    attribution: "Département de l'Hérault, circuits du PDESI (03/2018)", licence: "Licence Ouverte 2.0", page: "https://data.opendatasoft.com/explore/dataset/pdesi-herault@data-herault-occitanie/information/",
    // Un nom « PR … » : petite randonnée probablement homologuée par la FFRandonnée (voir le Gard) — écarté.
    // Gestion « CCGPSL » : le Grand Pic Saint-Loup, dont la page dit ses sentiers agréés par la FFRandonnée.
    lire: (os) => os.filter((o) => !/^\s*PR(?![\p{L}])/iu.test(txt(o.properties.nom)) && txt(o.properties.etat) !== "non" && !/CCGPSL|pic saint-loup/i.test(txt(o.properties.gestion))).map((o, i) => {
      const d = txt(o.properties.discipline);
      return { id: String(i), nom: txt(o.properties.nom).replace(/^RESEAU VERT\s*(\d+)\s*/i, "Réseau vert $1 · "), indice: /vtt/i.test(d) ? "VTT" as const : "à pied" as const, segments: lignes(o.geometry) };
    }),
    charger: geojson(4326) },
  { cle: "gers-velo", url: "https://data.opendatasoft.com/api/explore/v2.1/catalog/datasets/circuits-velo@gers-occitanie/exports/geojson",
    attribution: "Comité départemental du tourisme du Gers, circuits vélo (12/2020)", licence: "Licence Ouverte 2.0", page: "https://data.opendatasoft.com/explore/dataset/circuits-velo@gers-occitanie/information/",
    lire: (os) => os.map((o, i) => ({ id: String(i), nom: txt(o.properties.titre), indice: txt(o.properties.vtt) && !txt(o.properties.velo) ? "VTT" as const : "Vélo (Route)" as const, segments: lignes(o.geometry) })),
    charger: geojson(4326) },
  { cle: "gers-cyclotourisme", url: "https://data.opendatasoft.com/api/explore/v2.1/catalog/datasets/itineraires-de-cyclotourisme@gers-occitanie/exports/geojson",
    attribution: "Département du Gers, itinéraires de cyclotourisme (03/2024)", licence: "Licence Ouverte 2.0", page: "https://data.opendatasoft.com/explore/dataset/itineraires-de-cyclotourisme@gers-occitanie/information/",
    lire: (os) => os.map((o, i) => ({ id: String(i), nom: txt(o.properties.nom).replace(/ l ([aeiouyh])/gi, " l'$1"), indice: "Vélo (Route)" as const, segments: lignes(o.geometry), longueurKm: km(o.properties.longueur, 0.001) })),
    charger: geojson(4326) },
  { cle: "grand-chambord", url: "https://data.opendatasoft.com/api/explore/v2.1/catalog/datasets/circuit-randonnee-cc-grand-chambord@data-grandchambord-centrevaldeloire/exports/geojson",
    attribution: "Communauté de communes du Grand Chambord, circuits de randonnée (04/2025)", licence: "Licence Ouverte 2.0", page: "https://data.opendatasoft.com/explore/dataset/circuit-randonnee-cc-grand-chambord@data-grandchambord-centrevaldeloire/information/",
    lire: (os) => os.filter((o) => !balisageGr(txt(o.properties.balisage))).map((o, i) => ({ id: parObjet(o, i, "id"), nom: txt(o.properties.circuit), indice: "à pied" as const, segments: lignes(o.geometry), longueurKm: km(o.properties.calculdist) ?? km(o.properties.distance) })),
    charger: geojson(4326) },
  { cle: "centre-val-de-loire-velo", url: "https://data.opendatasoft.com/api/explore/v2.1/catalog/datasets/cyclotourisme-boucles-cyclo@centrevaldeloire/exports/geojson",
    attribution: "Région Centre-Val de Loire, boucles de cyclotourisme (11/2026)", licence: "Licence Ouverte 2.0", page: "https://data.opendatasoft.com/explore/dataset/cyclotourisme-boucles-cyclo@centrevaldeloire/information/",
    lire: (os) => os.map((o, i) => ({ id: parObjet(o, i, "id_boucle"), nom: txt(o.properties.nom), indice: "Vélo (Route)" as const, segments: lignes(o.geometry) })),
    charger: geojson(4326) },
  { cle: "coeur-de-beauce-velo", url: "https://data.opendatasoft.com/api/explore/v2.1/catalog/datasets/beauce-a-velo@eure-et-loir/exports/geojson",
    attribution: "Communauté de communes Cœur de Beauce, boucles cyclables (11/2026)", licence: "Licence Ouverte 2.0", page: "https://data.opendatasoft.com/explore/dataset/beauce-a-velo@eure-et-loir/information/",
    lire: (os) => os.map((o, i) => ({ id: txt(o.properties.title) || String(i), nom: txt(o.properties.title), indice: "Vélo (Route)" as const, segments: lignes(o.geometry) })),
    charger: geojson(4326) },
  { cle: "perche-velo", url: "https://data.opendatasoft.com/api/explore/v2.1/catalog/datasets/perche-a-velo@eure-et-loir/exports/geojson",
    attribution: "Communauté de communes du Perche, boucles cyclables (11/2026)", licence: "Licence Ouverte 2.0", page: "https://data.opendatasoft.com/explore/dataset/perche-a-velo@eure-et-loir/information/",
    lire: (os) => os.map((o, i) => ({ id: txt(o.properties.title) || String(i), nom: txt(o.properties.title), indice: "Vélo (Route)" as const, segments: lignes(o.geometry) })),
    charger: geojson(4326) },
  { cle: "veloroutes-eure-et-loir", url: "https://data.opendatasoft.com/api/explore/v2.1/catalog/datasets/veloroutes-eureliennes@eure-et-loir/exports/geojson",
    attribution: "Département d'Eure-et-Loir, véloroutes euréliennes (11/2026)", licence: "Licence Ouverte 2.0", page: "https://data.opendatasoft.com/explore/dataset/veloroutes-eureliennes@eure-et-loir/information/",
    lire: (os) => os.map((o, i) => ({ id: txt(o.properties.id_velorou) || String(i), nom: txt(o.properties.nom_usage) || txt(o.properties.nom_offici), indice: "Vélo (Route)" as const, segments: lignes(o.geometry) })),
    charger: geojson(4326) },
  { cle: "noisy-le-grand", url: "https://data.opendatasoft.com/api/explore/v2.1/catalog/datasets/itineraire_parcours_patrimoine_quartiers@noisylegrand/exports/geojson",
    attribution: "Ville de Noisy-le-Grand, randonnées patrimoine par quartier (09/2024)", licence: "Licence Ouverte 2.0", page: "https://data.opendatasoft.com/explore/dataset/itineraire_parcours_patrimoine_quartiers@noisylegrand/information/",
    lire: (os) => os.map((o, i) => ({ id: parObjet(o, i, "numeroparcours"), nom: txt(o.properties.nom), indice: "à pied" as const, segments: lignes(o.geometry) })),
    charger: geojson(4326) },
  // Bordeaux Métropole, « itinéraires vélo et pédestres » : retiré (relecture du 28/11/2026). La source ne
  // NOMME pas ses boucles ; un nom construit par Pacevo serait une valeur inventée.
  { cle: "capatlantique-velo", url: "https://data.opendatasoft.com/api/explore/v2.1/catalog/datasets/244400610_itineraires_cyclables@capatlantique-loireatlantique/exports/geojson",
    attribution: "Cap Atlantique, circuits vélo (04/2025)", licence: "Licence Ouverte 2.0", page: "https://data.opendatasoft.com/explore/dataset/244400610_itineraires_cyclables@capatlantique-loireatlantique/information/",
    lire: (os) => os.map((o, i) => ({ id: String(i), nom: txt(o.properties.nom).replace(/^\d+_/, ""), indice: "Vélo (Route)" as const, segments: lignes(o.geometry), longueurKm: km(o.properties.kilometre) })),
    charger: geojson(4326) },
  { cle: "doubs-velo", url: "https://data.opendatasoft.com/api/explore/v2.1/catalog/datasets/itineraires-cyclables@cddoubs/exports/geojson",
    attribution: "Département du Doubs, itinéraires cyclables (06/2026)", licence: "ODbL 1.0", page: "https://data.opendatasoft.com/explore/dataset/itineraires-cyclables@cddoubs/information/",
    lire: (os) => [...regrouper(os, (o) => txt(o.properties.nom))].map(([n, e]) => ({ id: n, nom: n, indice: "Vélo (Route)" as const, segments: e.segments, longueurKm: e.longueurKm })),
    charger: geojson(4326) },
  { cle: "roumois-seine", url: "https://data.opendatasoft.com/api/explore/v2.1/catalog/datasets/circuit-de-randonnee-en-roumois-seine@opendataroumoisseine/exports/geojson",
    attribution: "Communauté de communes Roumois Seine, circuits de randonnée (11/2025)", licence: "ODbL 1.0", page: "https://data.opendatasoft.com/explore/dataset/circuit-de-randonnee-en-roumois-seine@opendataroumoisseine/information/",
    lire: (os) => os.filter((o) => !balisageGr(txt(o.properties.balisage))).map((o, i) => ({ id: parObjet(o, i, "id"), nom: txt(o.properties.nom), indice: "à pied" as const, segments: lignes(o.geometry), longueurKm: km(o.properties.km) })),
    charger: geojson(4326) },
  { cle: "aev-ile-de-france", url: "https://data.opendatasoft.com/api/explore/v2.1/catalog/datasets/itineraire_balade@datailedefrance/exports/geojson",
    attribution: "Agence des espaces verts d'Île-de-France, itinéraires de balade (06/2013)", licence: "ODbL 1.0", page: "https://data.opendatasoft.com/explore/dataset/itineraire_balade@datailedefrance/information/",
    lire: (os) => os.map((o, i) => ({ id: `${txt(o.properties.id_promena) || "x"}-${i}`, nom: txt(o.properties.nom_b).replace(/^./, (c) => c.toUpperCase()), indice: "à pied" as const, segments: lignes(o.geometry) })),
    charger: geojson(4326) },
];
