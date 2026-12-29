/**
 * RELEVÉ D'UNE PAGE DÉPARTEMENTALE DE SAS DEPART (accord écrit du 30/11/2026, CC BY 4.0).
 *
 * Module PUR : du HTML d'une page `sasdepart.fr/calendrier/<page>/` aux lignes de la table `races`.
 * Mêmes règles que l'import du 01/12/2026 (script gardé hors dépôt, partenariats/accords/) :
 *   - seules la course à pied et le trail (étiquettes de discipline), jamais triathlon, Hyrox… ;
 *   - une course dont le lien mène à un ANNUAIRE (pas au site de l'organisateur ni à sa billetterie)
 *     est écartée : c'est la condition posée par Sas Depart (« environ une course sur neuf ») ;
 *   - « date estimée » chez eux → `date_confirmee = false` chez nous ;
 *   - nom, ville, date, distances : faits de l'épreuve ; jamais leurs textes, photos ni logo.
 */
import { sansLienInterdit } from "./lienPropre";
import { departementDe } from "./departements";
import { typeDe } from "./majFinishers";

/** Les 99 pages départementales du calendrier (relevé de leur plan du site, 30/11/2026). */
export const PAGES_SASDEPART: readonly string[] = (
  "ain-01 aisne-02 allier-03 alpes-de-haute-provence-04 alpes-maritimes-06 ardeche-07 ardennes-08 ariege-09 aube-10 aude-11 " +
  "aveyron-12 bas-rhin-67 bouches-du-rhone-13 calvados-14 cantal-15 charente-16 charente-maritime-17 cher-18 correze-19 corse-du-sud-2a " +
  "cote-dor-21 cotes-darmor-22 creuse-23 deux-sevres-79 dordogne-24 doubs-25 drome-26 essonne-91 eure-27 eure-et-loir-28 " +
  "finistere-29 gard-30 gers-32 gironde-33 guadeloupe-971 haut-rhin-68 haute-corse-2b haute-garonne-31 haute-loire-43 haute-marne-52 " +
  "haute-saone-70 haute-savoie-74 haute-vienne-87 hautes-alpes-05 hautes-pyrenees-65 hauts-de-seine-92 herault-34 ille-et-vilaine-35 indre-36 indre-et-loire-37 " +
  "isere-38 jura-39 la-reunion-974 landes-40 loir-et-cher-41 loire-42 loire-atlantique-44 loiret-45 lot-46 lot-et-garonne-47 " +
  "lozere-48 maine-et-loire-49 manche-50 marne-51 martinique-972 mayenne-53 meurthe-et-moselle-54 meuse-55 morbihan-56 moselle-57 " +
  "nievre-58 nord-59 oise-60 orne-61 paris-75 pas-de-calais-62 puy-de-dome-63 pyrenees-atlantiques-64 pyrenees-orientales-66 rhone-69 " +
  "saone-et-loire-71 sarthe-72 savoie-73 seine-et-marne-77 seine-maritime-76 seine-saint-denis-93 somme-80 tarn-81 tarn-et-garonne-82 territoire-de-belfort-90 " +
  "val-de-marne-94 val-doise-95 var-83 vaucluse-84 vendee-85 vienne-86 vosges-88 yonne-89 yvelines-78"
).split(" ");

/**
 * Annuaires et agrégateurs. Une entrée avec « / » ou sans « . » se cherche dans toute l'adresse ;
 * les autres désignent un domaine (et ses sous-domaines).
 */
export const ANNUAIRES_SASDEPART: readonly string[] = [
  "t2area.com", "athle.fr", "kikourou.net", "jogging-plus.com", "finishers.com", "ahotu.com", "ahotu.fr",
  "worldsmarathons.com", "raceup.org", "followmysport.com", "le-sportif.com", "dusportif.fr",
  "runningmap.org", "kourse.fr", "betrail.run", "trail-passion.net", "lepape-info.com", "jogging-international.net",
  "calendrier-trail.fr", "agenda-trail.fr", "runtrail.fr", "u-trail.com", "itra.run", "sportsnconnect.com/calendrier",
  "courirenfrance.com", "francetrail.fr", "trailrunningnews.fr", "milesrepublic.com", "running.life", "protiming.fr/calendrier",
  "facebook.com", "fb.me", "instagram.com", "tourisme", "tourism", "openagenda.com", "agenda",
];

const COURSE = new Set(["trail", "route", "10 km", "semi", "semi-marathon", "marathon", "cross", "course à pied", "5 km", "ultra",
  "km vertical", "kv", "course nature", "100 km", "skyrace"]);
const AUTRES = ["triathlon", "duathlon", "swimrun", "aquathlon", "hyrox", "olympique", "sprint", "half", "xterra",
  "vélo", "vtt", "cyclo", "gravel", "natation", "raid", "bike", "ironman", "obstacle", "marche nordique"];
const MOIS: Record<string, number> = { janvier: 1, "février": 2, mars: 3, avril: 4, mai: 5, juin: 6, juillet: 7, "août": 8,
  septembre: 9, octobre: 10, novembre: 11, "décembre": 12 };

const ENTITES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
function decoder(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
    if (e[0] === "#") {
      const n = e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(n) ? String.fromCodePoint(n) : m;
    }
    return ENTITES[e.toLowerCase()] ?? m;
  });
}
const texte = (s: string) => decoder(s.replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();

export function estAnnuaire(url: string): boolean {
  const u = url.toLowerCase();
  let hote = "";
  try { hote = new URL(u).hostname; } catch { /* adresse illisible : seule la recherche dans le texte vaut */ }
  return ANNUAIRES_SASDEPART.some((a) => (a.includes("/") || !a.includes(".")) ? u.includes(a) : (hote === a || hote.endsWith("." + a)));
}

export type CourseSasDepart = {
  slug: string; nom: string; ville: string; date: string; estimee: boolean; kms: number[];
  dplus: number | null; trail: boolean; lien: string | null; chemin: string;
};
export type Ecarts = { annuaire: number; pasCourse: number; sansDistance: number; sansDate: number };

/** Les courses d'une page départementale, et ce qui a été écarté (pour le bilan). */
export function releverPage(page: string, html: string): { courses: CourseSasDepart[]; ecarts: Ecarts } {
  const courses: CourseSasDepart[] = [];
  const ecarts: Ecarts = { annuaire: 0, pasCourse: 0, sansDistance: 0, sansDate: 0 };
  for (const m of html.matchAll(/<tr id="course-([^"]+)"[^>]*>([\s\S]*?)<\/tr>/g)) {
    const slug = m[1]; const r = m[2];
    const nomM = /<a class="race-name" href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/.exec(r);
    if (!nomM) continue;
    const lien = decoder(nomM[1]); const nom = texte(nomM[2]);
    const tags = [...r.matchAll(/class="disc-tag"[^>]*>([^<]+)</g)].map((x) => decoder(x[1]).trim().toLowerCase());
    if (!tags.length || tags.some((x) => AUTRES.some((a) => x.includes(a)))
      || !tags.some((x) => COURSE.has(x) || x.includes("trail") || x.includes("km"))) { ecarts.pasCourse++; continue; }
    const interne = lien.startsWith("/");
    if (!interne && estAnnuaire(lien)) { ecarts.annuaire++; continue; }
    const lieuM = /<span class="race-place">([\s\S]*?)<\/span>/.exec(r);
    const lieu = lieuM ? texte(lieuM[1]) : "";
    const ville = lieu.split("·")[0].replace(/\s*\(.*?\)\s*/g, " ").split(" — ")[0].split(" - ")[0].trim();
    const w = /class="num td-when">([\s\S]*?)<\/td>/.exec(r)?.[1] ?? "";
    const estimee = w.includes("race-est") || texte(w).toLowerCase().includes("date estimée");
    let date = /datetime="(\d{4}-\d{2}-\d{2})"/.exec(w)?.[1] ?? null;
    if (!date) {
      const d = /(\d{1,2})(?:er)?\s+([a-zéû]+)\s+(\d{4})/.exec(texte(w).toLowerCase());
      if (d && MOIS[d[2]]) date = `${d[3]}-${String(MOIS[d[2]]).padStart(2, "0")}-${d[1].padStart(2, "0")}`;
    }
    if (!date) { ecarts.sansDate++; continue; }
    let dist = /class="td-dist">([\s\S]*?)<\/td>/.exec(r)?.[1] ?? "";
    dist = dist.replace(/<span class="rg-rail"[\s\S]*?<\/span><\/span>/g, "");
    const dplusM = /class="dplus">([^<]+)</.exec(dist);
    const dplusN = dplusM ? dplusM[1].replace(/\D/g, "") : "";
    dist = dist.replace(/<span class="dplus">[\s\S]*?<\/span>/g, "");
    const brut = texte(dist).replace(/,/g, ".");
    const kms = new Set<number>();
    for (const x of brut.matchAll(/(\d+(?:\.\d+)?)\s*[–-]\s*(\d+(?:\.\d+)?)\s*km/g)) { kms.add(Number(x[1])); kms.add(Number(x[2])); }
    for (const x of brut.matchAll(/(\d+(?:\.\d+)?)\s*km/g)) kms.add(Number(x[1]));
    if (/semi/i.test(brut)) kms.add(21.1);
    if (/\bmarathon\b/i.test(brut) && !/semi/i.test(brut)) kms.add(42.195);
    const liste = [...kms].filter((k) => k >= 3 && k <= 400).sort((a, b) => a - b);
    if (!liste.length) { ecarts.sansDistance++; continue; }
    courses.push({
      slug, nom, ville, date, estimee, kms: liste,
      dplus: liste.length === 1 && dplusN ? Number(dplusN) : null,
      trail: tags.some((x) => x.includes("trail")),
      lien: interne ? null : lien,
      chemin: interne ? lien.replace(/^\/+/, "") : `calendrier/${page}/#course-${slug}`,
    });
  }
  return { courses, ecarts };
}

const propre = (s: string) => s.replace(/\s+/g, " ").trim();

/** Les lignes `races` d'une course (une par distance), SANS coordonnées (ajoutées à l'insertion). */
export function lignesSasDepart(page: string, c: CourseSasDepart, maintenant: string): Record<string, unknown>[] {
  const code = /-(\d{2,3}|2a|2b)$/i.exec(page)?.[1]?.toUpperCase();
  const dep = code ? departementDe(code) : null;
  if (!dep) return [];
  return c.kms.map((km) => ({
    name: propre(c.nom), type: typeDe(c.trail ? "trail" : null, km), city: propre(c.ville),
    department: dep.nom, region: dep.region, date: c.date, date_confirmee: !c.estimee, distance_km: km,
    elevation_gain_m: c.dplus, organization: null, registration_url: sansLienInterdit(c.lien), inscription_url: sansLienInterdit(c.lien),
    source_id: `sasdepart:${c.chemin}:${km}`, source_maj_at: maintenant, source_createur: "Sas Depart",
    source_date_maj: maintenant.slice(0, 10),
  }));
}
