/**
 * LES ANCIENNES COURSES D'UN COUREUR GARMIN, LUES DANS LE FICHIER QU'IL EXPORTE LUI-MÊME (26/12/2026).
 *
 * La liaison directe ne donne rien d'avant elle. Le site Garmin Connect a, lui, un bouton « Exporter au format CSV » qui rend
 * la liste affichée. Pur, sans réseau ni base : l'écran s'en sert pour montrer ce qui sera ajouté, le serveur relit tout.
 *
 * ⚠️ LES EN-TÊTES CHANGENT AVEC LA LANGUE DU COMPTE : on lit donc par la PLACE des neuf premières colonnes (type, date, favori,
 * titre, distance, calories, durée, FC moyenne, FC maximale), et chaque ligne doit prouver qu'elle y répond : une vraie date en
 * deuxième, une vraie durée en septième. Sinon elle est écartée, jamais devinée.
 * ⚠️ SEULES LES COURSES À PIED sont reprises : une nage est en mètres et un vélo ne dit rien du volume couru.
 */
export const PREFIXE_CSV_GARMIN = "garmin:csv-";
/** Un export d'une année tient très largement dedans. */
export const TAILLE_MAX_CSV = 3_000_000;
export const JOURS_REPRIS = 365;
/** Trois courses par jour toute l'année : au-delà, ce n'est pas l'export d'un coureur. */
export const COURSES_MAX = 1100;
export const KM_PAR_MILE = 1.609344;

export type CourseCsv = { jour: string; heure: string; km: number; secondes: number; fcMoy: number | null; fcMax: number | null; trail: boolean };
export type LectureCsv =
  | { ok: true; courses: CourseCsv[]; /** Autres sports, laissés de côté. */ autresSports: number; /** Courses trop vieilles. */ anciennes: number; /** Courses dont la ligne n'est pas lisible. */ illisibles: number }
  | { ok: false; cause: "format" | "vide" | "taille" };

/**
 * Découpe un CSV : guillemets, virgule ou point-virgule.
 * ⚠️ Un titre « Piste 5" vite » mal protégé avalait les courses suivantes, sans rien dire. Une citation ne s'ouvre donc qu'en début de
 * champ, ne se ferme que devant un séparateur, et ne passe JAMAIS à la ligne : au pire une course est comptée illisible.
 */
export function lignesCsv(texte: string): string[][] {
  const t = texte.replace(/^\uFEFF/, "");
  const entete = t.slice(0, (t.search(/\r?\n/) + 1 || t.length + 1) - 1);
  const sep = (entete.match(/;/g)?.length ?? 0) > (entete.match(/,/g)?.length ?? 0) ? ";" : ",";
  const lignes: string[][] = []; let ligne: string[] = [], champ = "", cite = false;
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (cite && c !== "\n" && c !== "\r") {
      if (c !== '"') champ += c;
      else if (t[i + 1] === '"') { champ += '"'; i++; }
      else if (i + 1 >= t.length || [sep, "\n", "\r"].includes(t[i + 1])) cite = false;
      else champ += c;
    }
    else if (c === '"' && !champ) cite = true;
    else if (c === sep) { ligne.push(champ); champ = ""; }
    else if (c === "\n") { ligne.push(champ); lignes.push(ligne); ligne = []; champ = ""; cite = false; }
    else if (c !== "\r") champ += c;
  }
  if (champ || ligne.length) { ligne.push(champ); lignes.push(ligne); }
  return lignes.filter((l) => l.some((x) => x.trim()));
}

/** « 10.01 », « 10,01 », « 1,234.5 », « 5,000 » (piste, en mètres). « -- » : absent. */
export function nombreCsv(v: string | undefined): number | null {
  let s = (v ?? "").replace(/[\s\u00A0\u202F']/g, "");
  if (!/^\d[\d.,]*$/.test(s)) return null;
  const p = s.lastIndexOf("."), c = s.lastIndexOf(",");
  if (p >= 0 && c >= 0) s = p > c ? s.replace(/,/g, "") : s.replace(/\./g, "").replace(",", ".");
  // Une seule virgule suivie de trois chiffres : des milliers. Garmin écrit ses distances avec deux décimales.
  else if (c >= 0) s = /^\d{1,3}(,\d{3})+$/.test(s) ? s.replace(/,/g, "") : s.replace(",", ".");
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

/** « 52:30 », « 1:17:20 », « 00:52:30.4 ». */
export function dureeCsv(v: string | undefined): number | null {
  const m = (v ?? "").trim().match(/^(?:(\d{1,3}):)?(\d{1,2}):(\d{2})(?:[.,]\d+)?$/);
  if (!m || Number(m[3]) > 59 || (m[1] != null && Number(m[2]) > 59)) return null;
  return Number(m[1] ?? 0) * 3600 + Number(m[2]) * 60 + Number(m[3]) || null;
}

const dateCsv = (v: string | undefined): { jour: string; heure: string } | null => {
  const m = (v ?? "").trim().match(/^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}:\d{2})$/);
  if (!m || Number.isNaN(Date.parse(`${m[1]}T${m[2]}Z`)) || new Date(`${m[1]}T00:00:00Z`).toISOString().slice(0, 10) !== m[1]) return null;
  return { jour: m[1], heure: m[2] };
};

/** Le nom du sport, dans la langue du compte Garmin (fr, en, de, es, pt). Le vélo, le ski de fond et la glace s'écrivent parfois pareil. */
export function estCourse(type: string | undefined): boolean {
  const t = (type ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
  if (/velo|cycl|cicl|bike|biking|vtt|mtb|\brad|rad\b|ski|esqui|schlittschuh|eislauf|patin|natation|swim|schwimm|walk|marche|gehen|hik|rando|wander|camin|senderis|rollstuhl|fauteuil|wheelchair/.test(t)) return false;
  return /\brun(ning)?\b|indoor track|\bultra run|course|\btrail|lauf|carrera|\bcorsa\b|hardlopen|\bcorrer\b|corrida/.test(t);
}

const fc = (v: string | undefined): number | null => { const n = nombreCsv(v); return n != null && n >= 30 && n <= 240 ? Math.round(n) : null; };
/** De la marche très lente (ultra) au plus vite jamais couru : 33 km/h sur un 400 m, 25 au-delà de 3 km. */
const vitesseHumaine = (km: number, s: number) => { const v = km / (s / 3600); return v >= 2 && v <= (km > 3 ? 25 : 33); };

export function lireCsvGarmin(texte: string, o: { aujourdhui: string; miles?: boolean }): LectureCsv {
  const lignes = lignesCsv(texte);
  if (!lignes.length) return { ok: false, cause: "vide" };
  // Le détail d'UNE séance (tours) s'exporte aussi en CSV : aucune date en deuxième colonne.
  const datees = lignes.filter((l) => l.length >= 9 && dateCsv(l[1]));
  if (!datees.length) return { ok: false, cause: lignes.length === 1 && lignes[0].length >= 9 ? "vide" : "format" };
  const limite = new Date(Date.parse(`${o.aujourdhui}T00:00:00Z`) - JOURS_REPRIS * 86_400_000).toISOString().slice(0, 10);
  // Un jour de marge : le fuseau du coureur peut être en avance.
  const demain = new Date(Date.parse(`${o.aujourdhui}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
  const parDepart = new Map<string, CourseCsv>();
  // La première ligne est l'en-tête ; une autre ligne incomplète ou sans date valable est une activité qu'on n'a pas su lire.
  let autresSports = 0, anciennes = 0, illisibles = lignes.slice(1).filter((l) => l.length < 9 || !dateCsv(l[1])).length;
  for (const l of datees) {
    if (!estCourse(l[0])) { autresSports++; continue; }
    const { jour, heure } = dateCsv(l[1])!;
    if (jour < limite) { anciennes++; continue; }
    const secondes = dureeCsv(l[6]), brut = nombreCsv(l[4]);
    if (!secondes || !brut || jour > demain) { illisibles++; continue; }
    // Sur piste, Garmin écrit des mètres : 5 000 « km » en 20 minutes n'existe pas, 5 000 m si.
    const km = [brut * (o.miles ? KM_PAR_MILE : 1), brut / 1000].find((x) => vitesseHumaine(x, secondes));
    if (km == null) { illisibles++; continue; }
    parDepart.set(`${jour} ${heure}`, { jour, heure, km: Math.round(km * 1000) / 1000, secondes, fcMoy: fc(l[7]), fcMax: fc(l[8]), trail: /trail/i.test(l[0]) });
  }
  if (parDepart.size > COURSES_MAX) return { ok: false, cause: "taille" };
  const courses = [...parDepart.values()].sort((a, b) => `${b.jour} ${b.heure}`.localeCompare(`${a.jour} ${a.heure}`));
  return { ok: true, courses, autresSports, anciennes, illisibles };
}

/** Ce que l'écran montre avant d'ajouter : tout vient du fichier. */
export function resumeCsv(courses: readonly CourseCsv[]) {
  return { nombre: courses.length, km: Math.round(courses.reduce((s, c) => s + c.km, 0)), plusLongue: Math.round(Math.max(0, ...courses.map((c) => c.km)) * 10) / 10,
    du: courses.at(-1)?.jour ?? null, au: courses[0]?.jour ?? null };
}

/** La ligne `workouts`. L'heure du fichier est LOCALE, sans fuseau : elle sert d'identifiant, jamais d'instant (`debut` reste vide). */
export function ligneCsv(c: CourseCsv, userId: string): Record<string, unknown> {
  return {
    user_id: userId, title: c.trail ? "Trail" : "Course à pied", type: c.trail ? "trail" : "easy", sport: "run", date: c.jour,
    external_id: `${PREFIXE_CSV_GARMIN}${c.jour}T${c.heure}`,
    duration_seconds: c.secondes, distance_km: c.km, avg_hr: c.fcMoy, max_hr: c.fcMax,
    avg_pace_min_km: Math.min(999, Math.round((c.secondes / 60 / c.km) * 100) / 100),
    // Non lu dans le fichier : sans ce `null`, la base écrit 0 m, qui se lirait comme une mesure.
    elevation_gain_m: null, elevation_loss_m: null,
    appareil: "Garmin", source: "garmin",
  };
}

const proche = (a: number, b: number, tolerance: number) => a > 0 && b > 0 && Math.abs(a - b) <= tolerance * Math.max(a, b);
/** Une unité mal choisie (km pour miles) laisse un rapport de 1,609 exactement. */
export const autreUnite = (kmFichier: number, km: number) => [KM_PAR_MILE, 1 / KM_PAR_MILE].some((f) => proche(kmFichier, km * f, 0.02));
/** L'heure locale de départ d'une ligne du fichier, en secondes ; `null` : ce n'en est pas une. */
export const departDuFichier = (externalId: string | null | undefined): number | null =>
  externalId?.startsWith(PREFIXE_CSV_GARMIN) ? Date.parse(`${externalId.slice(PREFIXE_CSV_GARMIN.length)}Z`) / 1000 || null : null;

const ECART_DEPART_S = 15 * 60;
export type Partie = { depart: number; secondes: number; km: number };
/**
 * Deux départs connus, à la même horloge : l'écart (s) si c'est la même course, sinon `null`. On ne court pas deux fois en même temps :
 * il faut que les deux se chevauchent. La durée ne compte pas, un GPX garde les pauses et le fichier non.
 */
export function memeDepart(fichier: Partie, autre: Partie): number | null {
  const d = Math.abs(fichier.depart - autre.depart), premiere = fichier.depart <= autre.depart ? fichier : autre;
  if (d > ECART_DEPART_S || (d > 0 && d >= premiere.secondes)) return null;
  return !(autre.km > 0) || proche(fichier.km, autre.km, 0.15) || autreUnite(fichier.km, autre.km) ? d : null;
}
