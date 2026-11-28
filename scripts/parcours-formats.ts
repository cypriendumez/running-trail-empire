/**
 * LIRE LES FORMATS DES JEUX OUVERTS DE PARCOURS, SANS DÉPENDANCE (28/11/2026).
 *
 * Les collectivités publient leurs itinéraires en GeoJSON, mais aussi en Shapefile, GeoPackage,
 * GPX, KML ou en WKB dans du JSON, souvent en Lambert 93. Ce module lit ces formats en
 * coordonnées [longitude, latitude] (WGS 84) ; il ne fait rien d'autre (aucun réseau).
 *
 *  · `lambert93`, `coniqueConforme` : RGF93 / Lambert-93 (EPSG:2154) et CC42 à CC50 → longitude,
 *    latitude. RGF93 et WGS 84 coïncident à mieux qu'un mètre : aucun changement de datum ;
 *  · `lireWkb` : WKB et EWKB (avec SRID), et l'en-tête d'un GeoPackage (« GP ») ;
 *  · `lireShp` / `lireDbf` : Shapefile de polylignes (types 3, 13, 23) et sa table ;
 *  · `lireGpx` : traces (`trk`, `rte`) ; `lireWkt`, `lireCsv` : géométries WKT dans un CSV.
 */
export type LL = [number, number];

// ── Lambert conique conforme (Lambert 93 et coniques conformes CC42 à CC50) ─────────────────
const A = 6378137, E = 0.0818191910428158;   // ellipsoïde GRS 80 (RGF93)
const rad = Math.PI / 180;
const mDe = (phi: number) => Math.cos(phi) / Math.sqrt(1 - (E * Math.sin(phi)) ** 2);
const tDe = (phi: number) => Math.tan(Math.PI / 4 - phi / 2) / Math.pow((1 - E * Math.sin(phi)) / (1 + E * Math.sin(phi)), E / 2);

/** L'inverse d'une projection conique conforme de Lambert à deux parallèles (GRS 80). */
export function lambertInverse(lat0: number, lat1: number, lat2: number, lon0: number, x0: number, y0: number) {
  const [p0, p1, p2] = [lat0 * rad, lat1 * rad, lat2 * rad];
  const n = (Math.log(mDe(p1)) - Math.log(mDe(p2))) / (Math.log(tDe(p1)) - Math.log(tDe(p2)));
  const F = mDe(p1) / (n * Math.pow(tDe(p1), n));
  const rho0 = A * F * Math.pow(tDe(p0), n);
  return ([x, y]: [number, number]): LL => {
    const dx = x - x0, dy = rho0 - (y - y0);
    const rho = Math.sign(n) * Math.hypot(dx, dy);
    const t = Math.pow(rho / (A * F), 1 / n);
    const theta = Math.atan2(dx, dy);
    let phi = Math.PI / 2 - 2 * Math.atan(t);
    for (let i = 0; i < 15; i++) phi = Math.PI / 2 - 2 * Math.atan(t * Math.pow((1 - E * Math.sin(phi)) / (1 + E * Math.sin(phi)), E / 2));
    return [theta / n / rad + lon0, phi / rad];
  };
}

/** RGF93 / Lambert-93 (EPSG:2154) → [longitude, latitude]. RGF93 et WGS 84 coïncident à mieux qu'un mètre. */
export const lambert93 = lambertInverse(46.5, 44, 49, 3, 700000, 6600000);

/** RGF93 / CC42 à CC50 (EPSG:3942 à 3950) : zone `k`, parallèles k ± 0,75°, y0 = (k − 41) × 10⁶ + 200 000. */
export const coniqueConforme = (k: number) => lambertInverse(k, k - 0.75, k + 0.75, 3, 1700000, (k - 41) * 1000000 + 200000);

/** Web Mercator (EPSG:3857) → [longitude, latitude]. */
export function webMercator([x, y]: [number, number]): LL {
  return [(x / 6378137) * (180 / Math.PI), (2 * Math.atan(Math.exp(y / 6378137)) - Math.PI / 2) * (180 / Math.PI)];
}

/** Le système d'un fichier .prj (ou d'un `crs` GeoJSON) : 2154, 3857 ou 4326 ; `null` = inconnu. */
export function systemeDe(texte: string): number | null {
  const cc = /(?:RGF_?1993_CC|RGF93 \/ CC|EPSG::?39)(4[2-9]|50)\b/i.exec(texte);
  if (cc) return 3900 + Number(cc[1]);
  if (/2154|Lambert[_ ]?93|RGF93_Lambert_93|RGF93 \/ Lambert-93/i.test(texte)) return 2154;
  if (/3857|900913|Pseudo[_ -]Mercator|Web_Mercator/i.test(texte)) return 3857;
  if (/4326|CRS84|GCS_WGS_1984|WGS 84"|GEOGCS\["(GCS_)?(WGS|RGF)/i.test(texte) && !/PROJCS/i.test(texte)) return 4326;
  return null;
}

/** La conversion vers [longitude, latitude] ; un système inconnu LÈVE une erreur (rien n'est deviné). */
export function versWgs84(srid: number | null): (p: [number, number]) => LL {
  if (srid === 2154) return lambert93;
  if (srid === 3857) return webMercator;
  if (srid != null && srid >= 3942 && srid <= 3950) return coniqueConforme(srid - 3900);
  if (srid === 4326) return (p) => [p[0], p[1]];
  throw new Error(srid == null ? "système de coordonnées inconnu" : `système de coordonnées non lu : EPSG:${srid}`);
}

/**
 * La conversion qu'un fichier .prj décrit. Un « Lambert_Conformal_Conic » sur GRS 80 se lit d'après
 * SES paramètres (Nevers : « RGF_1993_Lambert_Zone_6 », c'est-à-dire le CC47, sous un autre nom) ;
 * sinon le système reconnu par `systemeDe` ; sinon une erreur (rien n'est deviné).
 */
export function projectionDuPrj(prj: string): (p: [number, number]) => LL {
  const param = (n: string) => Number(new RegExp(`PARAMETER\\["${n}",\\s*(-?[\\d.]+)\\]`, "i").exec(prj)?.[1]);
  // Sur l'ellipsoïde GRS 80, en mètres : le seul cas que `lambertInverse` sait inverser.
  if (/Lambert_Conformal_Conic/i.test(prj) && /GRS_?1980|GRS 1980/i.test(prj) && /UNIT\["Meter",\s*1(\.0+)?\]\s*\]\s*$/i.test(prj.trim())) {
    const v = ["Latitude_Of_Origin", "Standard_Parallel_1", "Standard_Parallel_2", "Central_Meridian", "False_Easting", "False_Northing"].map(param);
    if (v.every(Number.isFinite)) return lambertInverse(v[0], v[1], v[2], v[3], v[4], v[5]);
  }
  return versWgs84(systemeDe(prj));
}

// ── WKB / EWKB / GeoPackage ───────────────────────────────────────────────────────────────
export type Lignes = { lignes: [number, number][][]; srid: number | null };

/**
 * Les lignes d'une géométrie WKB (LineString, MultiLineString, GeometryCollection) ; points et
 * polygones sont ignorés. Coordonnées telles que stockées (projetées si le SRID l'est).
 */
export function lireWkb(buf: Uint8Array): Lignes {
  let o = 0;
  let srid: number | null = null;
  // GeoPackage : « GP », version, drapeaux (boutisme + taille de l'enveloppe), SRID, enveloppe.
  if (buf[0] === 0x47 && buf[1] === 0x50) {
    const drapeaux = buf[3];
    const le = (drapeaux & 1) === 1;
    const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
    srid = dv.getInt32(4, le);
    const env = [0, 32, 48, 48, 64][(drapeaux >> 1) & 7] ?? 0;
    o = 8 + env;
  }
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  const lignes: [number, number][][] = [];
  const geom = () => {
    const le = buf[o] === 1; o += 1;
    const type = dv.getUint32(o, le); o += 4;
    // EWKB : drapeaux dans les bits hauts (Z 0x80000000, M 0x40000000, SRID 0x20000000) ;
    // ISO : 1000 + type = Z, 2000 + type = M, 3000 + type = ZM.
    const iso = type & 0x0fffffff;
    const z = (type & 0x80000000) !== 0 || (iso >= 1000 && iso < 2000) || iso >= 3000;
    const m = (type & 0x40000000) !== 0 || iso >= 2000;
    if ((type & 0x20000000) !== 0) { srid = dv.getInt32(o, le); o += 4; }
    const base = iso % 1000;
    const dim = 2 + (z ? 1 : 0) + (m ? 1 : 0);
    const points = (): [number, number][] => {
      const n = dv.getUint32(o, le); o += 4;
      const out: [number, number][] = [];
      for (let i = 0; i < n; i++) { out.push([dv.getFloat64(o, le), dv.getFloat64(o + 8, le)]); o += 8 * dim; }
      return out;
    };
    if (base === 1) { o += 8 * dim; return; }                                  // point : ignoré
    if (base === 2) { lignes.push(points()); return; }
    if (base === 3) { const n = dv.getUint32(o, le); o += 4; for (let i = 0; i < n; i++) points(); return; }   // polygone : ignoré
    if (base >= 4 && base <= 7) { const n = dv.getUint32(o, le); o += 4; for (let i = 0; i < n; i++) geom(); return; }
    throw new Error(`type WKB non lu : ${type}`);
  };
  geom();
  return { lignes, srid };
}

export const hexEnOctets = (h: string) => Uint8Array.from(h.match(/../g) ?? [], (x) => parseInt(x, 16));

// ── Shapefile ─────────────────────────────────────────────────────────────────────────────
/** Les polylignes d'un .shp (une entrée par enregistrement, dans l'ordre du .dbf). */
export function lireShp(buf: Uint8Array): [number, number][][][] {
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  const out: [number, number][][][] = [];
  let o = 100;
  while (o + 8 <= buf.byteLength) {
    const longueur = dv.getInt32(o + 4, false) * 2;
    const d = o + 8;
    const type = dv.getInt32(d, true);
    if (type === 0) { out.push([]); o = d + longueur; continue; }
    if (type !== 3 && type !== 13 && type !== 23) throw new Error(`Shapefile : type ${type} (pas une polyligne)`);
    const nParts = dv.getInt32(d + 36, true), nPts = dv.getInt32(d + 40, true);
    const parts: number[] = [];
    for (let i = 0; i < nParts; i++) parts.push(dv.getInt32(d + 44 + 4 * i, true));
    const p0 = d + 44 + 4 * nParts;
    const pts: [number, number][] = [];
    for (let i = 0; i < nPts; i++) pts.push([dv.getFloat64(p0 + 16 * i, true), dv.getFloat64(p0 + 16 * i + 8, true)]);
    out.push(parts.map((s, i) => pts.slice(s, i + 1 < nParts ? parts[i + 1] : nPts)));
    o = d + longueur;
  }
  return out;
}

/** La table .dbf (dBase III), décodée dans l'encodage donné (le .cpg le dit ; latin-1 à défaut). */
export function lireDbf(buf: Uint8Array, encodage = "latin1"): Record<string, string>[] {
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  const n = dv.getUint32(4, true), entete = dv.getUint16(8, true), taille = dv.getUint16(10, true);
  const champs: { nom: string; long: number }[] = [];
  for (let o = 32; o < entete - 1 && buf[o] !== 0x0d; o += 32) {
    const nom = new TextDecoder("latin1").decode(buf.slice(o, o + 11)).replace(/\0.*$/, "");
    champs.push({ nom, long: buf[o + 16] });
  }
  const dec = new TextDecoder(encodage);
  const lignes: Record<string, string>[] = [];
  for (let i = 0; i < n; i++) {
    let o = entete + i * taille + 1;
    const l: Record<string, string> = {};
    // Octet de suppression (« * ») : l'enregistrement est effacé, mais garde sa place (alignée sur le .shp).
    if (buf[entete + i * taille] === 0x2a) l.__supprime__ = "oui";
    for (const c of champs) { l[c.nom] = dec.decode(buf.slice(o, o + c.long)).trim(); o += c.long; }
    lignes.push(l);
  }
  return lignes;
}

// ── GPX et KML ────────────────────────────────────────────────────────────────────────────
const attr = (s: string, a: string) => Number(new RegExp(`${a}\\s*=\\s*["']([-\\d.eE]+)["']`).exec(s)?.[1]);
const entites = (s: string) => s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1").replace(/&amp;/g, "&").replace(/&apos;|&#39;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").trim();

/** Le nom et les traces d'un GPX (chaque `trkseg` et chaque `rte` est une ligne). */
export function lireGpx(xml: string): { nom: string; lignes: LL[][] }[] {
  const out: { nom: string; lignes: LL[][] }[] = [];
  for (const m of xml.matchAll(/<(trk|rte)\b[\s\S]*?<\/\1>/g)) {
    const bloc = m[0];
    const nom = entites(/<name>([\s\S]*?)<\/name>/.exec(bloc)?.[1] ?? "");
    const segs = m[1] === "trk" ? [...bloc.matchAll(/<trkseg\b[\s\S]*?<\/trkseg>/g)].map((s) => s[0]) : [bloc];
    const lignes = segs.map((s) => [...s.matchAll(/<(?:trkpt|rtept)\b[^>]*>/g)].map((p) => [attr(p[0], "lon"), attr(p[0], "lat")] as LL)
      .filter((p) => Number.isFinite(p[0]) && Number.isFinite(p[1]))).filter((l) => l.length >= 2);
    out.push({ nom, lignes });
  }
  return out;
}

/** Les lignes d'une géométrie WKT (`LINESTRING`, `MULTILINESTRING`, avec ou sans Z/M). */
export function lireWkt(wkt: string): [number, number][][] {
  const t = wkt.trim().toUpperCase();
  if (!/^(MULTI)?LINESTRING/.test(t)) return [];
  return [...wkt.matchAll(/\(([^()]+)\)/g)].map((m) => m[1].split(",").map((c) => c.trim().split(/\s+/).map(Number))
    .filter((c) => Number.isFinite(c[0]) && Number.isFinite(c[1])).map((c) => [c[0], c[1]] as [number, number])).filter((l) => l.length >= 2);
}

/** Un CSV (RFC 4180 : guillemets doublés, retours à la ligne dans un champ), en objets par en-tête. */
export function lireCsv(texte: string, sep = ","): Record<string, string>[] {
  const lignes: string[][] = [];
  let champ = "", ligne: string[] = [], dedans = false;
  for (let i = 0; i < texte.length; i++) {
    const ch = texte[i];
    if (dedans) {
      if (ch === '"' && texte[i + 1] === '"') { champ += '"'; i++; }
      else if (ch === '"') dedans = false;
      else champ += ch;
    } else if (ch === '"') dedans = true;
    else if (ch === sep) { ligne.push(champ); champ = ""; }
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && texte[i + 1] === "\n") i++;
      ligne.push(champ); champ = "";
      if (ligne.length > 1 || ligne[0] !== "") lignes.push(ligne);
      ligne = [];
    } else champ += ch;
  }
  if (champ !== "" || ligne.length) { ligne.push(champ); lignes.push(ligne); }
  const [tete, ...corps] = lignes;
  return corps.map((l) => Object.fromEntries(tete.map((k, j) => [k, l[j] ?? ""])));
}
