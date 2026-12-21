/**
 * ZONES D'ENTRAÎNEMENT — répartition du temps réellement mesuré par la montre.
 *
 * Sorti du composant pour une raison précise : ce calcul produisait un chiffre FAUX
 * (44 % de facile au lieu de 71 %) et un verdict faux avec lui, sans qu'aucun test ne
 * puisse l'attaquer — une fonction enfermée dans un fichier `.tsx` client n'est pas
 * importable depuis la suite de tests. Ce qui décide d'un verdict affiché à l'athlète
 * doit pouvoir être crash-testé.
 */
import { isRun } from "@/lib/intervals/sport";
import { dansFenetre } from "./fenetre";

export type SeanceZones = {
  date: string;
  sport?: string | null;
  hr_zone_seconds?: number[] | null;
};

// ⚠️ CETTE FONCTION MENTAIT SUR DEUX PLANS, ET LE VERDICT « Trop d'intensité »
//    AVEC ELLE. Constaté sur des données réelles, fenêtre du 20/07 au 31/08/2026 :
//
//    1. Elle rangeait TOUTE une séance dans UNE SEULE zone, d'après sa FC MOYENNE.
//       Un footing de 73 min dont la montre a mesuré 68 min en Z1 était compté
//       73 min en « Tempo », parce que sa FC moyenne tombait dans cette tranche.
//       D'où l'aberration affichée : 10 % du temps de course en endurance facile
//       pour quelqu'un qui court 47 à 89 km par semaine.
//    2. Elle ne filtrait AUCUN sport. Les 1014 min de RANDONNÉE de la fenêtre
//       atterrissaient en « Récupération » — c'est très exactement le « 1014 min »
//       qu'affichait la carte, une donnée de marche présentée comme de la course.
//
//    Résultat : la carte annonçait 44 % de facile et « Trop d'intensité », alors que
//    le temps en zone mesuré par la montre dit 71 % facile / 29 % dur. Le coach, lui,
//    lisait DÉJÀ la bonne donnée (coachContext : Z1-Z2 = facile, Z3+ = intensité) :
//    le tableau de bord contredisait donc le coach sur le même écran.
//
//    On lit désormais `hr_zone_seconds`, c'est-à-dire les seconds réellement passées
//    dans chaque zone par la montre (intervals.icu → `icu_hr_zone_times`). Aucune
//    estimation : quand la donnée manque, la séance est écartée du calcul et le
//    nombre de séances retenues est annoncé sous le graphe.
// `aujourdhui` : jour de référence de la fenêtre (aujourd'hui par défaut). Les tests le
// figent — sans lui, leurs dates « il y a 4 jours » sortaient de la fenêtre avec le temps.
export function computeHrZones(workouts: SeanceZones[], aujourdhui?: string): { secs: number[]; total: number; seances: number; ecartees: number } {
  const secs = [0, 0, 0, 0, 0];
  let seances = 0, ecartees = 0;
  for (const w of workouts) {
    // Six semaines de CALENDRIER, pas 1008 heures glissantes : voir `fenetre.ts`.
    if (!dansFenetre(w.date, 42, aujourdhui)) continue;
    // Les zones de course ne décrivent que la COURSE. Une randonnée de 3 h à faible
    // FC n'est pas du « footing de récupération » : la compter gonfle la part facile
    // et fausse la règle des 80/20, qui ne porte que sur l'entraînement de course.
    if (!isRun(w.sport)) continue;
    const z = Array.isArray(w.hr_zone_seconds) ? w.hr_zone_seconds : null;
    if (!z || !z.some((v) => Number(v) > 0)) { ecartees++; continue; }
    seances++;
    // La montre renvoie plus de tranches (jusqu'à 7) que les 5 bandes affichées :
    // tout ce qui dépasse la VO₂max est agrégé dans la dernière, jamais perdu.
    for (let i = 0; i < z.length; i++) {
      // ⚠️ `Number(x) || 0` NE SUFFIT PAS : il laisse passer Infinity, qui contamine
      //    ensuite le total et fait afficher « Infinity min » à l'athlète. Trouvé par
      //    crash-test. On n'accepte qu'un nombre fini et positif — une durée en secondes
      //    ne peut être ni négative ni infinie.
      const v = Number(z[i]);
      secs[Math.min(i, secs.length - 1)] += Number.isFinite(v) && v > 0 ? v : 0;
    }
  }
  return { secs, total: secs.reduce((a, b) => a + b, 0), seances, ecartees };
}

/**
 * LA ZONE OÙ LA SÉANCE A LE PLUS DURÉ (1 à 5), lue dans le temps en zone MESURÉ — ou `null`.
 *
 * ⚠️ LA PASTILLE « Z2 » DE LA LISTE DES SÉANCES ÉTAIT INVENTÉE (06/11/2026). Elle arrondissait
 * vers le haut l'« effet d'entraînement » Garmin (`training_effect`, un indice de 0 à 5 qui
 * n'est PAS une zone cardiaque) et valait Z2 PAR DÉFAUT quand il manquait — or il manque pour
 * les 487 séances en base. Toutes les séances affichaient donc « Z2 ». Même regroupement en
 * cinq bandes que la carte Zones : au-delà de la cinquième, tout va dans la dernière.
 */
export function zoneDominante(hrZoneSeconds: unknown): number | null {
  if (!Array.isArray(hrZoneSeconds)) return null;
  const secs = [0, 0, 0, 0, 0];
  for (let i = 0; i < hrZoneSeconds.length; i++) {
    const v = Number(hrZoneSeconds[i]);
    secs[Math.min(i, secs.length - 1)] += Number.isFinite(v) && v > 0 ? v : 0;
  }
  const max = Math.max(...secs);
  return max > 0 ? secs.indexOf(max) + 1 : null;
}

/** Une zone l'emporte seule quand elle porte au moins cette part du temps mesuré. */
export const PART_ZONE_SEULE = 0.6;
/** En dessous, une zone ne compte pas dans l'étendue affichée (une poussée de 30 s, un départ). */
export const PART_ZONE_COMPTEE = 0.1;

/**
 * LA PASTILLE DE ZONE D'UNE SÉANCE : une zone (`de === a`) ou une étendue, lue dans le temps en zone MESURÉ.
 *
 * ⚠️ CONSTAT DU 21/12/2026 : deux séances à la même FC moyenne (174) portaient « Z4 » et « Z1 ». La pastille
 * donnait la zone où la séance avait le plus duré (`zoneDominante`) : sur un fractionné, c'est un hasard
 * (16 min en Z4 contre 15 en Z1), et une séance avec 12 min en Z5 et plus s'affichait « Z1 ». Une zone seule
 * n'est donc dite que si elle porte au moins {@link PART_ZONE_SEULE} du temps ; sinon, de la plus basse à la
 * plus haute des zones qui en portent chacune au moins {@link PART_ZONE_COMPTEE}. Même regroupement en cinq
 * bandes que la carte Zones. `null` sans temps en zone mesuré.
 */
export function zonesDeSeance(hrZoneSeconds: unknown): { de: number; a: number } | null {
  if (!Array.isArray(hrZoneSeconds)) return null;
  const secs = [0, 0, 0, 0, 0];
  for (let i = 0; i < hrZoneSeconds.length; i++) {
    const v = Number(hrZoneSeconds[i]);
    secs[Math.min(i, secs.length - 1)] += Number.isFinite(v) && v > 0 ? v : 0;
  }
  const total = secs.reduce((a, b) => a + b, 0);
  if (!(total > 0)) return null;
  const max = Math.max(...secs);
  if (max / total >= PART_ZONE_SEULE) { const z = secs.indexOf(max) + 1; return { de: z, a: z }; }
  const comptees = secs.map((v, i) => (v / total >= PART_ZONE_COMPTEE ? i + 1 : 0)).filter((z) => z > 0);
  return { de: Math.min(...comptees), a: Math.max(...comptees) };
}

/**
 * LA COULEUR DE CHAQUE ZONE (`globals.css`), index 0 = Z1. Les noms sont écrits EN TOUTES LETTRES : Tailwind
 * ne garde une classe de `@layer components` que s'il la lit telle quelle dans le code. Fabriquée au vol
 * (`zone-z${z}`), elle n'était jamais générée : constaté le 21/12/2026 sur pacevo.fr, la pastille « Z1 » des
 * séances n'avait aucune couleur, sans aucune erreur.
 */
export const CLASSE_ZONE = ["zone-z1", "zone-z2", "zone-z3", "zone-z4", "zone-z5"] as const;
