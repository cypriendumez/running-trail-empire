// Nettoie le nom d'une activité importée. Quand l'athlète réalise une séance poussée à
// la montre, Garmin nomme l'ACTIVITÉ d'après la séance : notre nom revient dans
// l'historique. On le nettoie à l'AFFICHAGE uniquement (la base garde le nom d'origine
// → pas de doublon de dédup).
//
// Deux formats ont été envoyés à la montre :
//   • jusqu'au 05/12/2026 : « 🏃 Prépa <objectif> — <séance> »
//       « Lambersart - 🏃 Prépa Marathon de Paris 2027 — Sortie longue » → « Lambersart - Sortie longue »
//   • depuis : « 🏃 <séance> · Prépa <objectif> » (voir `nomSeanceMontre`, lib/watch/intervals)
//       « Rouen - 🏃 Footing en endurance · Prépa sub 16 min » → « Rouen - Footing en endurance »
//
// ⚠️ GARMIN COUPE LE NOM À 32 OCTETS. Avec l'ancien format, l'objectif passait devant
// et la séance était tronquée : « Rouen - 🏃 Prépa sub 16 min — Footi », « … — Récu »
// (constaté dans le fil d'activités le 05/12/2026). On complète le MOT coupé quand un
// seul titre de séance du coach le prolonge — jamais au-delà du mot, pour ne rien inventer
// (« Footi » devient « Footing », pas « Footing en endurance », qu'on ne peut pas savoir).
// Sans prolongement possible, on affiche le nom TEL QUEL, sans « … » : un nom long venu
// d'une montre qui ne coupe pas (Coros, Suunto…) ou d'une séance titrée à la main est
// entier, et le marquer « coupé » serait affirmer une chose fausse (relecture du 05/12).

/** Titres de séance du coach (français canonique, `PLAN_T.fr` de lib/ai/planI18n).
 *  Recopiés ici parce que ce module est aussi lu côté navigateur : importer planI18n
 *  (≈ 100 Ko) dans le bundle pour une liste de mots serait absurde.
 *  `tests/activityName.test.ts` vérifie que la liste suit PLAN_T. */
export const TITRES_SEANCE_FR: readonly string[] = [
  "Déblocage — veille de course", "Avant-veille de course", "Repos post-course",
  "Récupération post-course", "Repos", "Repos complet", "Sortie longue à vélo",
  "Marche/course", "Volume sans impact (vélo ou elliptique)",
  "Sortie longue avec bloc spécifique", "Sortie longue progressive", "Sortie longue",
  "Séance VMA", "Séance au seuil", "Allure spécifique objectif",
  "Double seuil · matin", "Double seuil · soir", "Footing en endurance",
  "Footing + lignes droites", "Footing progressif", "Renforcement musculaire",
  "Récupération", "Footing du matin",
];

/** Longueur maximale, en OCTETS UTF-8, du nom d'une séance sur une montre Garmin
 *  (mesurée sur les noms coupés réels : 32 octets pile). */
export const LIMITE_NOM_MONTRE = 32;

/** Complète le dernier mot d'une séance coupée par la montre, si UN seul mot le prolonge. */
function completerSeance(seance: string): string {
  const s = seance.trim();
  if (!s || TITRES_SEANCE_FR.some((t) => t === s || t.startsWith(`${s} `))) return s;
  const mots = new Set(
    TITRES_SEANCE_FR.filter((t) => t.startsWith(s)).map((t) => s + t.slice(s.length).split(" ")[0]),
  );
  return mots.size === 1 ? [...mots][0] : s;
}

export function cleanActivityName(name?: string | null): string {
  if (!name) return "";
  let s = String(name);

  // Ancien format : « … Prépa <objectif> — <séance> » → on garde <séance> (et le lieu).
  const ancien = s.match(/^(.*?)(🏃?\s*Prépa\s.+?\s[—–-]\s(.+))$/u);
  if (ancien) {
    // On ne complète que ce que la montre a réellement pu couper : un nom de séance donné
    // à la main (« Fartlek ») n'est pas un titre du coach et doit rester tel quel.
    const coupe = new TextEncoder().encode(ancien[2]).length >= LIMITE_NOM_MONTRE - 2;
    s = `${ancien[1]}${coupe ? completerSeance(ancien[3]) : ancien[3]}`;
  } else {
    // Nouveau format : le suffixe « · Prépa <objectif> » n'est ajouté que s'il tient en
    // entier dans les 32 octets, donc il n'arrive jamais coupé.
    s = s.replace(/\s+·\s+Prépa\s.+$/u, "");
    // Repli (pas de séparateur) : « … Prépa <objectif> » en fin → on coupe tout le segment.
    s = s.replace(/\s*[-–—]?\s*🏃?\s*Prépa\s.+$/u, "");
  }
  // L'icône de sport que nous mettons devant la séance n'a rien à faire dans un titre.
  // Seulement EN TÊTE (« 🏃 Footing ») ou après le lieu (« Rouen - 🏃 Footing ») : un 🏃
  // qu'un athlète a tapé lui-même au milieu de son titre reste à sa place.
  s = s.replace(/^([^🏃🚴]*?\s[-–—]\s|^)[🏃🚴]\s*/u, "$1");
  // Nettoie un séparateur orphelin en fin (« Lambersart - »).
  s = s.replace(/\s*[-–—]\s*$/u, "").trim();
  return s || String(name);
}
