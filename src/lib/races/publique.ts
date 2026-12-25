import { nomAffichable } from "./libelles";
import { editionSuivanteEstimee } from "./prochaineEdition";

/**
 * LES COURSES EN PAGES PUBLIQUES — le principal actif du site, jusqu'ici invisible.
 *
 * ⚠️ CONSTAT DU 03/09/2026 : le sitemap déclarait SEPT adresses (l'accueil, le blog,
 * les avis, le contact et trois pages légales). Les 17 113 courses vivaient sous
 * `/dashboard/races`, c'est-à-dire derrière l'authentification ET derrière un
 * `Disallow: /dashboard/` dans notre propre robots.txt. Un coureur qui cherche
 * « trail des Vosges 2026 inscription » — exactement ce que le catalogue sait
 * répondre — ne pouvait pas nous trouver.
 *
 * ⚠️ ON NE PUBLIE PAS TOUT, ET C'EST DÉLIBÉRÉ. 6 411 courses portent la date
 * « 2099-01-01 », qui ne veut pas dire « en 2099 » mais « date encore inconnue ».
 * Les publier comme des événements datés mentirait au lecteur ET au moteur de
 * recherche, qui traite une date d'événement comme une donnée structurée vérifiable.
 * Seules les courses réellement datées et à venir obtiennent une page.
 */

export type CoursePublique = {
  id: string;
  name: string | null;
  city: string | null;
  department: string | null;
  region: string | null;
  date: string | null;
  distance_km: number | null;
  elevation_gain_m: number | null;
  type: string | null;
  terrain: string | null;
  registration_url: string | null;
  /** Migration 032 — absents avant elle (lecture avec repli, voir la page de course). */
  site_officiel?: string | null;
  inscription_url?: string | null;
  resultats_url?: string | null;
  resultats_annee?: number | null;
  heure_depart?: string | null;
  date_confirmee?: boolean | null;
  latitude: number | null;
  longitude: number | null;
  organization: string | null;
  description: string | null;
  is_itra_certified: boolean | null;
  itra_points: number | null;
};

/** La date que le catalogue emploie pour « on ne sait pas encore ». */
export const DATE_INCONNUE = "2099-01-01";

/**
 * La date qu'une course déjà courue reçoit à la bascule : l'édition suivante estimée
 * (course de week-end), sinon « date à venir ». UNE SEULE RÈGLE, employée par la
 * maintenance quotidienne qui l'écrit ET par la page qui la lit.
 */
export function dateApresBascule(date: unknown, aujourdhui: string): string {
  return editionSuivanteEstimee(date, aujourdhui) ?? DATE_INCONNUE;
}

/**
 * La course telle que la maintenance quotidienne la laissera.
 *
 * ⚠️ LE TROU DU LENDEMAIN DE COURSE (Search Console, 24/10/2026). Dès minuit, une course
 * courue la veille n'est plus « à venir » : sa page répondait 404 jusqu'au passage de la
 * maintenance, qui la bascule sur l'édition suivante. Ce cron GitHub est étranglé : prévu
 * à 4 h 10 UTC, il est passé à 11 h 22 le 05/10, et Googlebot avait relevé quatre 404
 * entre-temps — le lendemain de course, précisément quand on cherche les résultats. La
 * page applique donc la bascule elle-même, sans attendre l'heure du robot.
 */
export function basculeALaLecture<T extends { date?: string | null; date_confirmee?: boolean | null }>(
  c: T, aujourdhui: string,
): T {
  const date = String(c.date ?? "").slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date >= String(aujourdhui).slice(0, 10)) return c;
  const cible = dateApresBascule(date, aujourdhui);
  // Comme la maintenance : « date à venir » ne touche pas au drapeau, une estimation le
  // pose — c'est lui qui interdit d'annoncer cette date à Google comme un fait.
  return cible === DATE_INCONNUE ? { ...c, date: cible } : { ...c, date: cible, date_confirmee: false };
}

/**
 * Cette course mérite-t-elle une page publique ?
 *
 * Une page ne vaut que si elle répond à la question qu'on est venu poser : quoi, où,
 * quand, et comment s'inscrire. Sans l'un des quatre, on ne publie pas — mieux vaut
 * cent pages utiles que dix mille pages creuses, que les moteurs classent d'ailleurs
 * comme du remplissage.
 */
export function estPubliable(c: Partial<CoursePublique>, aujourdhui: string): boolean {
  const nom = String(c.name ?? "").trim();
  const ville = String(c.city ?? "").trim();
  const date = String(c.date ?? "").slice(0, 10);
  if (nom.length < 3 || !ville) return false;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  if (date >= DATE_INCONNUE) return false;      // « date à venir », pas une date
  if (date < String(aujourdhui).slice(0, 10)) return false; // déjà courue
  return Boolean(String(c.registration_url ?? "").trim());
}

/**
 * Cette course mérite-t-elle une page SANS date annoncée ?
 *
 * ⚠️ 6 401 COURSES (37 % DU CATALOGUE) NE PRODUISAIENT AUCUNE PAGE. Leur date porte le
 * repère « 2099-01-01 », qui signifie « prochaine édition non encore annoncée ». Elles
 * ont pourtant un nom, une ville, une distance et le lien officiel d'inscription —
 * c'est-à-dire la réponse à « où et comment courir le Trail des Galopins ? », que des
 * coureurs cherchent toute l'année. 3 231 portent même une description rédigée.
 *
 * ⚠️ ET LA DATE PASSÉE EST PERDUE. Le basculement vers 2099 l'a ÉCRASÉE sans rien
 * conserver (aucune colonne `edition`, vérifié) : on ne peut donc pas écrire « l'édition
 * précédente avait lieu le… ». La page dira qu'on ne sait pas, et rien de plus.
 */
export function estPubliableSansDate(c: Partial<CoursePublique>): boolean {
  const nom = String(c.name ?? "").trim();
  const ville = String(c.city ?? "").trim();
  const date = String(c.date ?? "").slice(0, 10);
  if (nom.length < 3 || !ville) return false;
  // Ce prédicat ne couvre QUE les courses non datées : une course datée passe par
  // `estPubliable`, qui vérifie en plus qu'elle n'est pas déjà courue.
  if (date && date < DATE_INCONNUE) return false;
  return Boolean(String(c.registration_url ?? "").trim());
}

/** Cette course a-t-elle une date annoncée ? Décide de tout le reste de la page. */
export function aUneDate(c: Partial<CoursePublique>): boolean {
  const date = String(c.date ?? "").slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(date) && date < DATE_INCONNUE;
}

/** Réduit un libellé à des mots utilisables dans une adresse. */
export function motsUrl(s: string): string {
  return String(s ?? "")
    .normalize("NFD").replace(/[̀-ͯ]/g, "")   // accents
    .toLowerCase()
    .replace(/['’]/g, " ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 70)
    .replace(/-+$/g, "");
}

/**
 * L'adresse d'une course : des mots lisibles, PUIS son identifiant.
 *
 * ⚠️ L'IDENTIFIANT EST À LA FIN, ET C'EST LUI QUI FAIT FOI. Deux courses peuvent
 * partager nom et ville (deux distances d'un même événement, deux éditions), et un nom
 * peut être corrigé après coup. Une adresse construite uniquement sur le nom donnerait
 * des collisions aujourd'hui et des liens morts demain. En lisant l'identifiant final,
 * une ancienne adresse continue de fonctionner même si le libellé change.
 */
export function slugCourse(c: Pick<CoursePublique, "id" | "name" | "city" | "distance_km">): string {
  const morceaux = [motsUrl(String(c.name ?? "")), motsUrl(String(c.city ?? ""))];
  const km = Number(c.distance_km);
  if (Number.isFinite(km) && km > 0) morceaux.push(`${Math.round(km)}km`);
  const court = String(c.id ?? "").replace(/-/g, "").slice(0, 8);
  return [...morceaux.filter(Boolean), court].join("-");
}

/** Retrouve l'identifiant depuis une adresse. `null` si elle n'en contient pas. */
export function idDepuisSlug(slug: string): string | null {
  const dernier = String(slug ?? "").split("-").pop() ?? "";
  return /^[0-9a-f]{8}$/i.test(dernier) ? dernier.toLowerCase() : null;
}

/**
 * Les bornes d'identifiants correspondant à un préfixe court.
 *
 * ⚠️ ON NE PEUT PAS FAIRE DE `like` SUR UN `uuid`. PostgreSQL répond « operator does
 * not exist: uuid ~~* unknown », l'erreur était avalée en silence et TOUTES les fiches
 * répondaient 404 — alors qu'elles étaient déclarées au sitemap. Un identifiant se
 * compare octet par octet : un préfixe définit donc un INTERVALLE, que la base sait
 * parcourir avec son index.
 */
export function bornesId(court: string): { bas: string; haut: string } | null {
  if (!/^[0-9a-f]{8}$/i.test(String(court ?? ""))) return null;
  const c = String(court).toLowerCase();
  return { bas: `${c}-0000-0000-0000-000000000000`, haut: `${c}-ffff-ffff-ffff-ffffffffffff` };
}

const MOIS = ["janvier", "février", "mars", "avril", "mai", "juin",
  "juillet", "août", "septembre", "octobre", "novembre", "décembre"];

/** « 14 juin 2026 » — écrit sans dépendre du fuseau du serveur (voir lib/time/fuseau). */
const LOCALE_DATE: Record<string, string> = { en: "en-GB", de: "de-DE", es: "es-ES", pt: "pt-PT" };

/**
 * `lang` (18/12/2026) : la page des courses en anglais affichait « 3 mai 2027 » au milieu
 * d'un texte anglais (audit du 18/12/2026). Le français reste écrit à la main, comme avant ;
 * les autres langues passent par Intl, en UTC : une date civile ne glisse pas d'un jour.
 */
export function dateEnClair(iso: string, lang: string = "fr"): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso ?? "").slice(0, 10));
  if (!m) return "";
  const mois = MOIS[Number(m[2]) - 1];
  if (!mois) return "";
  const locale = LOCALE_DATE[lang];
  if (!locale) return `${Number(m[3])} ${mois} ${m[1]}`;
  return new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12))
    .toLocaleDateString(locale, { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
}

/**
 * Le titre de la page.
 *
 * ⚠️ AUCUNE INFORMATION N'EST INVENTÉE POUR REMPLIR. Une distance absente ne devient
 * pas « 10 km » parce que ça sonnerait mieux ; le titre raccourcit, simplement.
 */
export function titrePage(c: Partial<CoursePublique>): string {
  const bouts = [nomAffichable(c.name)];
  const km = Number(c.distance_km);
  if (Number.isFinite(km) && km > 0) bouts.push(`${Math.round(km)} km`);
  if (c.city) bouts.push(String(c.city).trim());
  const annee = String(c.date ?? "").slice(0, 4);
  if (/^\d{4}$/.test(annee) && annee !== "2099") bouts.push(annee);
  return bouts.filter(Boolean).join(" · ");
}

/** La description affichée aux moteurs : ce qu'on sait, et rien d'autre. */
// Les mots de la description, par langue (18/12/2026 : elle restait en français pour tous).
const MOTS_DESCRIPTION: Record<string, { le: string; a: string; date: string; distance: string; denivele: string; lien: string; et: string }> = {
  fr: { le: "le", a: "à", date: "date", distance: "distance", denivele: "dénivelé", lien: "lien d'inscription officiel", et: "et" },
  en: { le: "on", a: "in", date: "date", distance: "distance", denivele: "elevation gain", lien: "official registration link", et: "and" },
  de: { le: "am", a: "in", date: "Datum", distance: "Distanz", denivele: "Höhenmeter", lien: "offizieller Anmeldelink", et: "und" },
  es: { le: "el", a: "en", date: "fecha", distance: "distancia", denivele: "desnivel", lien: "enlace oficial de inscripción", et: "y" },
  pt: { le: "a", a: "em", date: "data", distance: "distância", denivele: "desnível", lien: "link oficial de inscrição", et: "e" },
};

export function descriptionPage(c: Partial<CoursePublique>, lang: string = "fr"): string {
  const M = MOTS_DESCRIPTION[lang] ?? MOTS_DESCRIPTION.fr;
  const faits: string[] = [];
  // ⚠️ AUCUNE DATE INVENTÉE POUR UNE COURSE QUI N'EN A PAS. « 2099 » n'est pas une
  // date : `dateEnClair` la refuse déjà, mais l'écrire explicitement évite qu'un
  // futur repli la fasse réapparaître sous la forme « le 1 janvier 2099 ».
  const d = aUneDate(c) ? dateEnClair(String(c.date ?? ""), lang) : "";
  if (d) faits.push(`${M.le} ${d}`);
  if (c.city) faits.push(`${M.a} ${String(c.city).trim()}`);
  if (c.department) faits.push(`(${String(c.department).trim()})`);
  const km = Number(c.distance_km);
  if (Number.isFinite(km) && km > 0) faits.push(`— ${Math.round(km)} km`);
  const d_ = Number(c.elevation_gain_m);
  if (Number.isFinite(d_) && d_ > 0) faits.push(`${Math.round(d_)} m D+`);
  const tete = nomAffichable(c.name);
  // ⚠️ LA PHRASE DE FIN N'ANNONCE QUE CE QUE LA FICHE CONTIENT. Une formule figée
  // (« date, distance, dénivelé et inscription ») promettait un dénivelé sur des
  // milliers de courses qui n'en ont pas — une promesse non tenue dès le résultat de
  // recherche, avant même que le lecteur ait cliqué.
  const contenu = [aUneDate(c) ? M.date : "", Number.isFinite(km) && km > 0 ? M.distance : "",
    Number.isFinite(d_) && d_ > 0 ? M.denivele : "", M.lien].filter(Boolean);
  // La première lettre passe en capitale quelle que soit l'entrée retenue : sans date,
  // la phrase commence par « Distance », pas par « distance ».
  const premier = String(contenu[0] ?? "");
  const liste = [premier.charAt(0).toUpperCase() + premier.slice(1), ...contenu.slice(1)];
  const fin = liste.length > 1
    ? `${liste.slice(0, -1).join(", ")} ${M.et} ${liste[liste.length - 1]}.`
    : `${liste[0]}.`;
  return `${tete} ${faits.join(" ")}. ${fin}`.replace(/\s+/g, " ").trim();
}
