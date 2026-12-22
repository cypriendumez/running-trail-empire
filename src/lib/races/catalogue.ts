/**
 * LES LECTURES DU CATALOGUE PUBLIC, mises en cache.
 *
 * ⚠️ MESURÉ EN PRODUCTION LE 03/09/2026 : `/courses` répondait en 2,45 s (TTFB), contre
 * 0,41 s pour une fiche. La page lisait `searchParams`, ce qui la rend DYNAMIQUE dans
 * Next : `revalidate` ne s'y applique pas, et elle repayait à chaque visite les onze
 * allers-retours de pagination servant à construire la liste des régions. Sur les pages
 * qui vont recevoir tout le trafic de recherche, 2,5 s est un temps que Google mesure et
 * qu'un visiteur n'attend pas.
 *
 * Les lectures vivent donc ici, derrière un cache : le premier visiteur d'une heure les
 * paie, les suivants non.
 */
import { sansCoursesExclues } from "@/lib/races/chronometrageLien";
import { sansCoursesNextrunExclues } from "@/lib/races/nextrunLien";
import { unstable_cache } from "next/cache";
import { after } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { causeStable, journaliserEchecUneFois } from "@/lib/journal/echecServeur";
import { jourFrance } from "@/lib/races/jourFrance";
import { DATE_INCONNUE, type CoursePublique } from "@/lib/races/publique";
import { regionCanonique, nomRegion, ECRITURES_REGION } from "@/lib/races/libelles";

const CHAMPS = "id,name,city,department,region,date,distance_km,elevation_gain_m,type,terrain,registration_url,latitude,longitude,organization,description,is_itra_certified,itra_points";
const PAS = 1000;

/** Une heure : le catalogue bouge de quelques lignes par jour, pas par minute. */
const DUREE = 3600;

/**
 * Les régions qui comptent au moins une course à venir.
 *
 * ⚠️ ON PARCOURT TOUT, ON N'ÉCHANTILLONNE PAS. Un `limit(1000)` sans ordre rendait
 * 1 000 lignes arbitraires sur 10 700 : La Réunion, une seule course, disparaissait de
 * la navigation. Ces pages de région sont le maillage interne du catalogue.
 */
export const regionsAvecCourses = unstable_cache(
  async (): Promise<{ slug: string; nom: string }[]> => {
    const sb = createAdminClient();
    const auj = jourFrance();
    const brutes: string[] = [];
    for (let debut = 0; debut < 50000; debut += PAS) {
      const { data, error } = await sansCoursesNextrunExclues(sansCoursesExclues(sb.from("races").select("region")))
        .gte("date", auj).lt("date", DATE_INCONNUE).not("region", "is", null)
        .order("id", { ascending: true }).range(debut, debut + PAS - 1);
      if (error) break;
      const lot = data ?? [];
      brutes.push(...lot.map((r) => String(r.region ?? "")));
      if (lot.length < PAS) break;
    }
    return [...new Set(brutes.map(regionCanonique).filter(Boolean))]
      .map((slug) => ({ slug, nom: nomRegion(slug) }))
      .sort((a, b) => a.nom.localeCompare(b.nom, "fr"));
  },
  ["regions-avec-courses"],
  { revalidate: DUREE, tags: ["catalogue"] },
);

/** Sous ce nombre, on n'annonce rien : « 300 courses » sur la page de connexion ferait vide. */
const COURSES_MIN_ANNONCEES = 1000;
const DELAI_COMPTE_MS = 2000;
/** « lib/… » : /admin › Bugs masque comme un scan toute adresse relative qui n'est ni /api/ ni lib/. */
const SIGNATURE = "lib/races/catalogue";

/** Arrondi à la centaine INFÉRIEURE : on n'annonce jamais plus de courses qu'il n'y en a. */
export function arrondiAnnonce(n: number | null | undefined): number | null {
  return n != null && Number.isFinite(n) && n >= COURSES_MIN_ANNONCEES ? Math.floor(n / 100) * 100 : null;
}

const compterCoursesAVenir = unstable_cache(
  async (): Promise<number> => {
    // Mêmes filtres que la liste publique `/courses` : date à venir et page d'inscription connue.
    const { count, error, status } = await sansCoursesNextrunExclues(sansCoursesExclues(
      createAdminClient().from("races").select("id", { count: "exact", head: true })))
      .gte("date", jourFrance()).lt("date", DATE_INCONNUE).not("registration_url", "is", null);
    // On LÈVE : une erreur rendue ici resterait en cache une journée entière.
    // Journalisé ICI : une revalidation en arrière-plan ou un rejet après le délai n'atteint pas l'appelant.
    if (error || count == null) {
      const cause = error?.message || `compte des courses illisible (HTTP ${status})`;
      await journaliserEchecUneFois(null, { source: "catalogue", url: SIGNATURE, message: `nombre de courses : ${causeStable(cause)}` });
      throw new Error(cause);
    }
    return count;
  },
  ["nombre-courses-a-venir"],
  { revalidate: 86400, tags: ["catalogue"] },
);

/**
 * Le nombre de courses à venir à ANNONCER ; `null` quand la lecture échoue (la page s'affiche sans lui).
 *
 * Une base lente ou en panne ne doit pas retarder le formulaire de connexion : passé le délai, on se
 * tait. `after()` laisse la lecture finir derrière la réponse (sinon la fonction gèle avant d'avoir
 * rempli le cache, et chaque visite repaierait le délai) et journalise le dépassement hors du rendu.
 */
export async function nombreCoursesAVenir(): Promise<number | null> {
  const compte = compterCoursesAVenir().catch(() => null); // déjà journalisé par la lecture
  let minuteur: ReturnType<typeof setTimeout> | undefined;
  const delai = new Promise<"tard">((ok) => { minuteur = setTimeout(() => ok("tard"), DELAI_COMPTE_MS); });
  const n = await Promise.race([compte, delai]);
  clearTimeout(minuteur);
  if (n !== "tard") return arrondiAnnonce(n);
  after(async () => {
    await journaliserEchecUneFois(null, { source: "catalogue", url: SIGNATURE, message: `nombre de courses : plus de ${DELAI_COMPTE_MS} ms` });
    await compte;
  });
  return null;
}

/**
 * Les épreuves SANS date annoncée, par région.
 *
 * ⚠️ ELLES N'APPARAISSENT PAS DANS LA LISTE PRINCIPALE, qui est classée par date : sans
 * date, elles s'y placeraient arbitrairement. Elles ont leur propre section, clairement
 * annoncée. Sans ce maillage, leurs 6 401 fiches ne seraient atteignables que par le
 * sitemap — et une page qu'aucun lien ne désigne est rarement visitée.
 */
export const sansDateAnnoncee = unstable_cache(
  async (canonique: string, combien: number): Promise<CoursePublique[]> => {
    const sb = createAdminClient();
    let q = sansCoursesNextrunExclues(sansCoursesExclues(sb.from("races").select(CHAMPS)))
      .gte("date", DATE_INCONNUE)
      .not("registration_url", "is", null)
      .order("name", { ascending: true }).limit(combien);
    if (canonique) q = q.in("region", ECRITURES_REGION[canonique] ?? [canonique]);
    const { data } = await q;
    return (data ?? []) as CoursePublique[];
  },
  ["sans-date-annoncee"],
  { revalidate: DUREE, tags: ["catalogue"] },
);

/** Les prochaines épreuves, toutes régions ou pour une seule. */
export const prochainesCourses = unstable_cache(
  async (canonique: string, combien: number): Promise<CoursePublique[]> => {
    const sb = createAdminClient();
    let q = sansCoursesNextrunExclues(sansCoursesExclues(sb.from("races").select(CHAMPS)))
      .gte("date", jourFrance()).lt("date", DATE_INCONNUE)
      .not("registration_url", "is", null)
      .order("date", { ascending: true }).limit(combien);
    if (canonique) {
      // ⚠️ TOUTES LES ÉCRITURES DE LA RÉGION. « provence-alpes-cote-azur » (33 courses)
      // et « provence-alpes-cote-d-azur » (1 088) désignent la même : chercher une seule
      // écriture rendait 33 courses pratiquement introuvables.
      q = q.in("region", ECRITURES_REGION[canonique] ?? [canonique]);
    }
    const { data } = await q;
    return (data ?? []) as CoursePublique[];
  },
  ["prochaines-courses"],
  { revalidate: DUREE, tags: ["catalogue"] },
);
