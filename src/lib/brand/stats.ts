/**
 * LES CHIFFRES QUE L'APP A LE DROIT D'AFFICHER.
 *
 * Source UNIQUE, et c'est le point. Trois chiffres inventés — « 10k+ coureurs »,
 * « 4,9 ★ de note moyenne », « 98 % de satisfaction » — avaient été retirés de la page
 * d'accueil parce que la base compte UN profil et qu'il n'existe ni note ni enquête.
 * Ils sont restés affichés sur les pages de connexion et d'inscription, qui portaient
 * leur propre copie : corrigé d'un côté, intact de l'autre. Même défaut que les photos.
 *
 * Chaque entrée ci-dessous est RECOMPTABLE. Relevé du 20/08/2026 :
 *  · parcours → `data/parcours_certifies.json` contient 15 708 entrées (39 000 au
 *               29/11/2026, après l'import national et les sources de @Cartographe) ;
 *  · plan     → `buildWeekPlan` pose 7 jours de plan glissant ;
 *  · modèles  → `src/data/gear/chaussures.json` compte ~309 chaussures, toutes avec
 *               leur code-barres. ⚠️ Ce chiffre a REMPLACÉ « 10 min de replanification »,
 *               qui annonçait la cadence DEMANDÉE au planificateur GitHub et non celle
 *               obtenue : mesuré le 02/09/2026 sur leur API, un passage toutes les
 *               ~100 minutes. Un fichier de planification n'est pas une preuve
 *               d'exécution — c'est `total_count` des runs qui l'est.
 *
 * ⚠️ N'ajouter ici QUE ce qui se recompte par une requête ou une lecture de fichier.
 * Une note moyenne, un nombre d'utilisateurs ou un taux de satisfaction n'y ont leur
 * place que le jour où quelque chose les mesure vraiment.
 */
export const CHIFFRES = {
  // ⚠️ PAS DE NOMBRE DE COURSES ÉCRIT EN DUR ICI (30/11/2026) : la connexion l'affiche, compté en
  // base chaque jour (`nombreCoursesAVenir`, 22/12/2026). Le site annonçait « 10 000+ courses à
  // venir », mais 14 239 des 14 331 lignes de `races` venaient de finishers.com (CGU du
  // 27/10/2026 : calendrier protégé, robots interdits sans accord écrit) et de
  // jogging-plus / running.life (aucune licence). Sur décision de Cyprien, ces lignes sont
  // mises de côté dans `races_reserve` (hors ligne) en attendant un accord écrit.
  /**
   * Parcours du catalogue servi en production : `data/parcours_certifies.min.json.gz`
   * (le seul embarqué) compte 39 000 entrées au 29/11/2026 (PR 103, 22e893f7).
   *
   * ⚠️ CE CHIFFRE A AFFICHÉ « 15 700 » JUSQU'AU 29/11/2026, plus de deux fois moins que
   * la réalité : l'import national (PR 89, IGN + OSM) puis les sources de @Cartographe
   * avaient porté le catalogue à 39 000 sans que personne ne revienne ici.
   * `tests/chiffres.test.ts` recompte désormais le fichier : un import qui
   * change le total fait rougir la suite tant que ce chiffre n'a pas suivi.
   */
  parcours: "39 000",
  /** Horizon du plan glissant produit par `buildWeekPlan`. */
  plan: "7 j",
  /**
   * ⚠️ CE CHIFFRE ÉTAIT « 10 min » ET IL ÉTAIT FAUX DEUX FOIS. Il annonçait la cadence
   * DEMANDÉE au planificateur GitHub, jamais celle obtenue : mesuré le 02/09/2026, un
   * passage toutes les ~100 minutes. Et depuis que la demande est passée à deux par
   * heure, même la valeur affichée ne correspondait plus au fichier.
   *
   * Ce qui est vrai et se vérifie, c'est le CATALOGUE du comparateur d'équipement :
   * `src/data/gear/chaussures.json` contient ~309 modèles, tous avec leur code-barres.
   * On annonce donc un chiffre recomptable, arrondi vers le bas.
   *
   * (La réactivité réelle du coach ne se mesure pas en minutes de cron : elle vient des
   * alertes d'intervals.icu — athlètes reliés par OAuth, `/api/webhooks/intervals`, qui
   * ne lisait pas leur format avant le 16/10/2026 — et du sondage de l'onglet ouvert.)
   */
  modeles: "300+",
  /**
   * Le compte gratuit : sans carte ni limite de durée (`lib/billing/access`).
   * ⚠️ A remplacé « 5 langues » le 22/12/2026 (Cyprien : « c'est nul un peu ») : personne ne
   * choisit un coach pour le nombre de langues de son menu.
   */
  gratuit: "0 €",
  /** Marques de montres reliées : les pastilles de l'accueil (`SYNC`), recomptées par `tests/chiffres.test.ts`. */
  montres: "8",
  /** Chapitres de l'onglet Cours (`data/cours`), recomptés par `tests/accueil-fonctions.test.ts`. */
  chapitres: "15",
} as const;

/**
 * Les chiffres FIXES du panneau de marque des pages de compte. Le premier affiché, les courses à venir, est
 * compté en base par `nombreCoursesAVenir` (`lib/races/catalogue`) : il bouge chaque jour.
 * « 7 j de plan glissant » en est sorti le 23/12/2026 : il décrit une fonction, il ne compte rien.
 * Les marques de montres y sont entrées le 25/12/2026 (Cyprien : « ça fait un petit peu vide »).
 */
export const CHIFFRES_AUTH = [
  CHIFFRES.parcours,
  CHIFFRES.montres,
] as const;

/**
 * « 7 j » s'affichait tel quel en anglais, allemand, espagnol et portugais (audit du
 * 18/12/2026). Le chiffre reste celui de `CHIFFRES.plan` ; seule l'abréviation du jour suit
 * la langue de l'écran.
 */
const JOUR_ABREGE: Record<string, string> = { fr: "j", en: "d", de: "T", es: "d", pt: "d" };
export function chiffreAffiche(valeur: string, lang: string): string {
  if (valeur !== CHIFFRES.plan) return valeur;
  return valeur.replace(/ j$/, ` ${JOUR_ABREGE[lang] ?? "j"}`);
}
