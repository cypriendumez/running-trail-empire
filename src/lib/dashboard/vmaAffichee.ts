/**
 * LA VMA AFFICHÉE ET SA SOURCE — un seul calcul pour le tableau de bord ET pour la page
 * détaillée « Vitesse & prédictions » (04/10/2026). Sorti de `app/dashboard/page.tsx` :
 * deux écrans qui recalculeraient chacun la VMA finiraient par diverger — c'est
 * exactement l'histoire de `effectiveVma` (quatre chaînes, quatre chiffres).
 */
import { meilleurEffort, effectiveVma, type MeilleurEffort, type RepriseVma, type TestPerime } from "@/lib/running/fitness";
import { repriseDuDernierArret } from "@/lib/coach/repriseArret";
import { fcMaxPourEfforts } from "@/lib/coach/fcCible";
import { isRun } from "@/lib/intervals/sport";
import { heatAcclimation } from "@/lib/weather/meteo";
import { repereDuJourCoureur, aujourdhui, FUSEAU_DEFAUT } from "@/lib/time/fuseau";

/** D'où vient la VMA affichée (dates au format AAAA-MM-JJ). */
export type SourceVma =
  /** `jusquAu` : le DERNIER jour où cet effort compte encore (`dernierJourEffort`), sauf effort meilleur d'ici là. */
  | { type: "seances"; date: string | null; km: number | null; jusquAu?: string | null; efforts?: number }
  /** Estimée depuis les sorties récentes (`vmaEstimeeDesSorties`) : aucun effort maximal mesuré. */
  | { type: "estimee" }
  /** Après une coupure (pas une blessure) sans effort depuis : le dernier effort RÉEL d'avant, minoré de
   *  {@link BAISSE_APRES_REPRISE} (`vmaAvantReprise`, 20/12/2026). `date`/`km` : cet effort. */
  | { type: "avantReprise"; date: string | null; km: number | null }
  | { type: "test"; date: string | null }
  | { type: "courbe" }
  | { type: "vo2max" }
  /** Après une coupure ou une blessure déclarée, aucune mesure depuis : AUCUNE VMA n'est fabriquée (16/12/2026). */
  | { type: "aRemesurer"; cause: RepriseVma["cause"]; le: string; repriseLe: string | null };

type SeanceVma = Parameters<typeof meilleurEffort>[0][number] & { max_hr?: number | null; sport?: string | null };

/** Le jour civil du coureur à l'instant `maintenant` (fin de son jour, par défaut). */
const jourDe = (maintenant: number) => aujourdhui(FUSEAU_DEFAUT, new Date(maintenant));

/**
 * LA REPRISE QUI BORNE LA VMA (règle du 16/12/2026) : la plus RÉCENTE de la dernière coupure (arrêt de
 * plus de 14 jours, lu par la règle de reprise elle-même, `repriseDuDernierArret`, sur les courses des
 * séances lues) et de la dernière blessure déclarée (`lireSeancesVma`). `null` sans l'une ni l'autre, ou
 * quand elle a plus de {@link JOURS_VMA} jours : tout ce que la VMA lit lui est alors postérieur.
 * ⚠️ Lue sur les SÉANCES DE LA VMA (120 jours, tous sports, sans plafond en nombre) : le coach et chaque
 * écran voient la même. Un arrêt commencé avant la fenêtre ne s'y voit pas, mais tout effort de la
 * fenêtre lui est alors postérieur : rien n'est perdu.
 */
export function repriseVma(seances: readonly SeanceVma[], maintenant = repereDuJourCoureur(), blessureAu: string | null = null): RepriseVma | null {
  const jour = jourDe(maintenant);
  const courus = (seances ?? []).filter((w) => isRun(w.sport)).map((w) => String(w.date ?? "").slice(0, 10));
  const a = repriseDuDernierArret(courus, jour);
  const arret: RepriseVma | null = a ? { cause: "arret", le: a.avantLe, enCours: a.enCours, repriseLe: a.repriseLe } : null;
  const b = /^\d{4}-\d{2}-\d{2}$/.test(String(blessureAu ?? "")) && String(blessureAu) <= jour
    ? { cause: "blessure" as const, le: String(blessureAu), enCours: false, repriseLe: null } : null;
  const r = arret && b ? (b.le > arret.le ? b : arret) : arret ?? b;
  if (!r) return null;
  const age = Math.round((Date.parse(`${jour}T12:00:00Z`) - Date.parse(`${r.le}T12:00:00Z`)) / 86400000);
  return age > JOURS_VMA ? null : r;
}

/** La fenêtre de la VMA « séances », en JOURS : les courses des 120 derniers jours, AUCUN plafond en
 *  nombre (13/11/2026). C'est la fenêtre de forme de `meilleurEffort` (un record de mars ne pilote pas
 *  les séances d'août). Avant : les 60 dernières séances TOUS SPORTS — un coureur qui fait aussi du vélo
 *  n'y voyait que 7 semaines de courses, et sa VMA tombait de 17 à 14,2 km/h quand son 10 km sortait
 *  de la liste (tests/profils.crash, profil 5). Avant le 12/11/2026 : 40, 60, 120 ou 200 séances
 *  selon l'écran. */
export const JOURS_VMA = 120;
/** Garde-fou de la lecture (`lireSeancesVma`) : 500 séances en 120 jours, plus de 4 par jour. */
export const PLAFOND_SEANCES_VMA = 500;
/** Premier jour lu (« AAAA-MM-JJ ») : un jour de marge, la fenêtre exacte est appliquée par `effortDesSeances`. */
export function debutFenetreVma(maintenant = repereDuJourCoureur()): string {
  return new Date(maintenant - (JOURS_VMA + 1) * 86400000).toISOString().slice(0, 10);
}

/**
 * LE DERNIER JOUR OÙ UN EFFORT FONDE ENCORE LA VMA « SÉANCES » (« AAAA-MM-JJ »), d'après sa date civile.
 *
 * Question du 15/12/2026 : les prédictions ne bougeaient plus. Normal : la VMA d'un coureur
 * venait de son marathon (environ 2 h 40), son MEILLEUR effort des
 * {@link JOURS_VMA} jours. Ses 10 km en 49 min ne le battent pas (et, à 80 % de la FC max, ne sont pas des
 * efforts maximaux) : la VMA, donc les prédictions, restent les mêmes jusqu'à ce qu'il fasse mieux ou que
 * le marathon sorte de la fenêtre. Mais la carte disait « recalculée à chaque synchro », ce qui fait
 * attendre un chiffre qui bouge. Elle dit désormais jusqu'à quand ce chiffre tient.
 *
 * Même règle que `meilleurEffort` à l'instant `repereDuJourCoureur()` (fin du jour du coureur) : une
 * séance datée D compte tant que `fin du jour − D ≤ JOURS_VMA jours`, soit jusqu'au jour D + JOURS_VMA − 1.
 * `tests/predictions-figees.test.ts` vérifie que ce jour-là elle compte et que le lendemain elle ne compte plus.
 */
export function dernierJourEffort(date: string | null | undefined): string | null {
  // (Depuis le 16/12/2026, l'effort RETENU est le 2e meilleur : voir `jusquAuDe`.)
  const j = String(date ?? "").slice(0, 10);
  const t = Date.parse(`${j}T12:00:00Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(j) || !Number.isFinite(t)) return null;
  return new Date(t + (JOURS_VMA - 1) * 86400000).toISOString().slice(0, 10);
}

/** Facteur d'acclimatation à la chaleur, déduit des séances elles-mêmes (jours ≥ 25 °C sur 30 jours),
 *  exactement comme le coach : un athlète acclimaté souffre moins, son chrono se corrige moins. */
export function acclimatationDesSeances(seances: readonly { date?: string | null; weather_temp_c?: unknown }[], maintenant = repereDuJourCoureur()): number {
  return heatAcclimation(joursChaudsDesSeances(seances, maintenant)).factor;
}

/** Les jours d'entraînement à 25 °C ou plus sur 30 jours, d'après la température de l'air ENREGISTRÉE
 *  avec chaque séance. La SEULE source de l'acclimatation, pour la VMA affichée comme pour le plan
 *  (relecture du 28/11/2026 : le coach lisait une archive météo, la VMA les séances). Une séance
 *  sans température (depuis le 28/11/2026, faute d'archive permise) ne compte pas comme chaude. */
export function joursChaudsDesSeances(seances: readonly { date?: string | null; weather_temp_c?: unknown }[], maintenant = repereDuJourCoureur()): number {
  return new Set((seances ?? [])
    .filter((w) => { const t = Number(w.weather_temp_c); return w.weather_temp_c != null && Number.isFinite(t) && t >= 25
      && maintenant - new Date(String(w.date ?? "")).getTime() <= 30 * 86400000; })
    .map((w) => String(w.date).slice(0, 10))).size;
}

/**
 * LE MEILLEUR EFFORT DE L'ATHLÈTE — la SEULE lecture des séances qui fonde la VMA « séances », pour
 * le coach comme pour chaque écran (12/11/2026) : les séances des {@link JOURS_VMA} derniers jours,
 * sans plafond en nombre (13/11/2026), course à pied seulement, efforts triés par la FC max commune (`fcMaxPourEfforts`), relus dans leurs
 * conditions avec l'acclimatation à la chaleur. `seances` peut en porter plus (plus anciennes) : la
 * fenêtre est appliquée ici, quel que soit l'ordre.
 */
export function effortDesSeances(seances: readonly SeanceVma[], fcMax: number | null | undefined, maintenant = repereDuJourCoureur(), apresLe: string | null = null): MeilleurEffort | null {
  const debut = debutFenetreVma(maintenant);
  const lues = (seances ?? []).filter((w) => String(w.date ?? "").slice(0, 10) >= debut);
  const courses = lues.filter((w) => isRun(w.sport));
  return meilleurEffort(courses, fcMaxPourEfforts(fcMax, courses), JOURS_VMA, acclimatationDesSeances(lues, maintenant), maintenant, apresLe);
}

/**
 * JUSQU'À QUAND LE CHIFFRE TIENT, sauf nouvel effort : le dernier jour de l'effort retenu, ou plus tôt si
 * le meilleur effort qui le « confirme » sort de la fenêtre avant lui (le 3e prendrait alors la place).
 */
export function jusquAuDe(effort: Pick<MeilleurEffort, "date" | "aussiFixePar">): string | null {
  const a = dernierJourEffort(effort.date), b = dernierJourEffort(effort.aussiFixePar);
  return a && b ? (a < b ? a : b) : a;
}

/** La fenêtre de la VMA ESTIMÉE, en jours : les sorties récentes, pas le souvenir d'un pic. */
export const JOURS_VMA_ESTIMEE = 45;
/**
 * LA VMA ESTIMÉE, quand aucun effort n'atteint 85 % de la FC max sur {@link JOURS_VMA} jours (ni test,
 * ni course, ni fractionné) : la meilleure vitesse soutenue des sorties de 4 à 18 km des
 * {@link JOURS_VMA_ESTIMEE} derniers jours, divisée par la part de VMA que dit leur FC (calibration
 * CONSERVATRICE : mieux vaut sous-estimer que prescrire trop vite). C'était le repli du seul coach :
 * le plan était calé dessus pendant que les écrans affichaient « pas de VMA » et que les envois admin
 * partaient sans allures. Choix de Cyprien (17/11/2026) : la même partout, dite « estimée ».
 */
export function vmaEstimeeDesSorties(seances: readonly SeanceVma[], fcMax: number | null | undefined, maintenant = repereDuJourCoureur(), apresLe: string | null = null): number | null {
  // Après une coupure ou une blessure (règle du 16/12/2026) : PAS d'estimation. « Sans aucun effort depuis la
  // reprise, aucune VMA n'est fabriquée » : une estimation tirée des footings du retour, par une table de parts
  // de VMA, en serait une. L'état « à remesurer » le dit à la place.
  if (apresLe) return null;
  let best = 0;
  for (const w of seances ?? []) {
    if (!isRun(w.sport)) continue;
    const km = w.distance_km ?? 0, sec = w.duration_seconds ?? 0;
    if (km < 4 || km > 18 || sec <= 0) continue;
    if (maintenant - new Date(String(w.date ?? "")).getTime() > JOURS_VMA_ESTIMEE * 86400000) continue;
    const spd = km / (sec / 3600);
    if (!(spd > 6) || spd > 25) continue; // garde-fous : données aberrantes
    // SANS FC, LA SORTIE EST ÉCARTÉE (règle du 16/12/2026, comme les efforts) : sa part de VMA serait une
    // hypothèse (0,80). Constaté au rejeu : un 5 km couru sans cardio, écarté des efforts, revenait ici à
    // 0,80 et donnait 18,8 km/h quand ses efforts mesurés en donnaient 16,5.
    const hr = Number(w.avg_hr) > 0 ? Number(w.avg_hr) : null;
    if (hr == null) continue;
    // Part de VMA déduite de l'intensité (% de la FC max) ; FC max inconnue : hypothèse modérée prudente.
    let frac = 0.80;
    if (fcMax) {
      const pct = hr / fcMax;
      frac = pct >= 0.95 ? 0.93 : pct >= 0.90 ? 0.90 : pct >= 0.85 ? 0.86 : pct >= 0.80 ? 0.81 : pct >= 0.75 ? 0.77 : 0.72;
    }
    const vmaImpliquee = spd / frac;
    if (vmaImpliquee > best) best = vmaImpliquee;
  }
  return best > 0 ? Math.round(best * 10) / 10 : null;
}

/**
 * LA VMA « SÉANCES », pour le coach, les écrans ET `getEffectiveVma` : le meilleur effort réel des
 * {@link JOURS_VMA} jours, sinon l'estimation des sorties récentes (`estimee: true`, à dire comme telle).
 */
export function vmaDesSeances(seances: readonly SeanceVma[], fcMax: number | null | undefined, maintenant = repereDuJourCoureur(), reprise: RepriseVma | null = null, blessureAu: string | null = null):
  { vma: number; effort: MeilleurEffort | null; estimee: boolean; avantReprise?: MeilleurEffort } | null {
  // Reprise retenue = une douleur GUÉRIE (aucune douleur non guérie, lecture lisible) et une coupure existe : les
  // efforts se lisent depuis la COUPURE. Sinon un effort couru depuis la reprise, mais avant la déclaration de la
  // douleur, était ignoré au profit de l'estimation d'avant coupure (relecture du 20/12/2026). Sans coupure, la
  // douleur reste la borne (règle du 16/12 : « guérie sans coupure » reste à remesurer).
  if (reprise?.cause === "blessure" && !blessureAu) reprise = repriseVma(seances, maintenant, null) ?? reprise;
  const effort = effortDesSeances(seances, fcMax, maintenant, reprise?.le ?? null);
  if (effort) return { vma: effort.vma, effort, estimee: false };
  const v = vmaEstimeeDesSorties(seances, fcMax, maintenant, reprise?.le ?? null);
  if (v != null) return { vma: v, effort: null, estimee: true };
  const avant = vmaAvantReprise(seances, fcMax, maintenant, reprise, blessureAu);
  return avant ? { vma: avant.vma, effort: null, estimee: true, avantReprise: avant.effort } : null;
}

/**
 * LA BAISSE APPLIQUÉE À L'EFFORT D'AVANT UNE COUPURE : 7 %.
 * SOURCE : Coyle E. F. et al., « Time course of loss of adaptations after stopping prolonged intense
 * endurance training », J Appl Physiol 57(6), 1984 : la VO2max de coureurs entraînés baisse de 7 % dans les
 * 21 premiers jours d'arrêt. Jusqu'à 21 jours (la borne `ARRET_MAX_ESTIMABLE_JOURS`), c'est plus que la table
 * de Daniels déjà citée par la règle de reprise (−1,5 % du VDOT à 10 jours, −2,7 % à 14 : `lib/coach/repriseArret`) :
 * mieux vaut des allures un peu lentes que trop rapides au retour. Au-delà de 21 jours, la source ne dit plus 7 %.
 */
export const BAISSE_APRES_REPRISE = 0.07;
/** Au-delà de ce nombre de jours sans courir, la forme d'avant ne s'estime plus : à remesurer. 21 jours, la
 *  durée mesurée par Coyle (1984) pour ses −7 % : la perte continue ensuite (vers −16 % à 56 jours), une baisse
 *  fixe sous-estimerait la perte et rendrait les allures trop rapides (visa @HeadCoach, 20/12/2026). */
export const ARRET_MAX_ESTIMABLE_JOURS = 21;

/**
 * LES SÉANCES QUI DISENT ENCORE LA FORME D'AVANT UNE COUPURE, `null` si elle ne s'estime plus (pas encore
 * repris, ou plus de {@link ARRET_MAX_ESTIMABLE_JOURS} jours d'arrêt). Les seules séances d'AVANT la coupure
 * (jusqu'à sa dernière sortie, `le`), et du BLOC d'entraînement continu qui la précède : une coupure plus
 * ancienne (plus de 14 jours, même détection) borne l'effort à ce qui la suit. Sans quoi un effort séparé de
 * la coupure par sept semaines de creux revenait, à −7 % (relecture du 20/12/2026) : ce n'est plus « le
 * dernier effort d'avant ». Partagée par la VMA (`vmaAvantReprise`) et par les chronos (`chronosDeForme`).
 */
function blocAvantCoupure<S extends { date?: string | null; sport?: string | null }>(seances: readonly S[], reprise: RepriseVma): S[] | null {
  if (reprise.enCours || !reprise.repriseLe) return null;
  const arret = Math.round((Date.parse(`${reprise.repriseLe}T12:00:00Z`) - Date.parse(`${reprise.le}T12:00:00Z`)) / 86400000) - 1;
  if (!Number.isFinite(arret) || arret > ARRET_MAX_ESTIMABLE_JOURS) return null;
  const jourDeSeance = (w: S) => String(w.date ?? "").slice(0, 10);
  const avantCoupure = (seances ?? []).filter((w) => jourDeSeance(w) <= reprise.le);
  const precedente = repriseDuDernierArret(avantCoupure.filter((w) => isRun(w.sport)).map(jourDeSeance), reprise.le);
  return precedente?.repriseLe ? avantCoupure.filter((w) => jourDeSeance(w) >= precedente.repriseLe!) : avantCoupure;
}

/**
 * LES CHRONOS DÉJÀ COURUS QUI BORNENT UNE PRÉDICTION (`predictRaceSec`), ramenés à la forme d'AUJOURD'HUI.
 *
 * ⚠️ CONSTAT DU 21/12/2026 : après une coupure, la carte prédisait le semi plus vite au kilomètre que le 10 km.
 * La VMA portait la baisse de {@link BAISSE_APRES_REPRISE}, donc le 5 et le 10 km aussi ; le semi et le
 * marathon, eux, étaient bornés par des chronos d'AVANT la coupure, repris tels quels. Un chrono d'avant
 * reçoit donc la MÊME baisse (de vitesse) que la VMA, et ne borne plus rien quand cette forme ne s'estime
 * plus (`blocAvantCoupure`). Un effort mesuré depuis la reprise n'y change rien : il dit la VMA du retour,
 * pas que la forme du marathon d'avant est revenue. Sans coupure, rien ne change.
 */
export function chronosDeForme(courses: readonly { date: string; sport?: string | null; distance_km?: number | null; duration_seconds?: number | null }[], maintenant = repereDuJourCoureur()): { km: number; sec: number }[] {
  const reprise = repriseVma(courses as readonly SeanceVma[], maintenant, null);
  const bloc = reprise ? new Set(blocAvantCoupure(courses, reprise) ?? []) : null;
  return courses.flatMap((w) => {
    const km = Number(w.distance_km), sec = Number(w.duration_seconds);
    if (!(km > 0) || !(sec > 0) || !Number.isFinite(km) || !Number.isFinite(sec)) return [];
    if (!reprise || String(w.date ?? "").slice(0, 10) > reprise.le) return [{ km, sec }];
    return bloc!.has(w) ? [{ km, sec: sec / (1 - BAISSE_APRES_REPRISE) }] : [];
  });
}

/**
 * ⚠️ CONSTAT DU 20/12/2026 : un coureur régulier, marathon couru un mois plus tôt, n'avait plus AUCUNE VMA,
 * ni à l'écran ni pour son plan. La règle du 16/12 efface toute VMA après une coupure de plus de 14 jours
 * tant qu'aucun effort n'a été remesuré : seize jours sans courir avaient effacé le marathon. Choix de
 * Cyprien : une VMA ESTIMÉE, dite comme telle, pour l'écran ET le plan.
 *
 * Ce n'est pas une valeur inventée : c'est le dernier effort RÉEL des {@link JOURS_VMA} jours (même lecture
 * que la VMA « séances », 2e meilleur effort compris), d'avant la reprise, minoré de
 * {@link BAISSE_APRES_REPRISE}. `null` (donc « à remesurer ») : sans coupure (une blessure déclarée n'en est pas
 * une), sans effort d'avant, tant que l'athlète n'a pas repris, ou après plus de
 * {@link ARRET_MAX_ESTIMABLE_JOURS} jours d'arrêt.
 * Un effort couru APRÈS la reprise l'emporte toujours (`vmaDesSeances` le lit d'abord).
 */
export function vmaAvantReprise(seances: readonly SeanceVma[], fcMax: number | null | undefined, maintenant = repereDuJourCoureur(), reprise: RepriseVma | null = null, blessureAu: string | null = null):
  { vma: number; effort: MeilleurEffort } | null {
  // UNE COUPURE seulement. Si la reprise retenue est une DOULEUR déclarée (plus récente que l'arrêt : « blessure,
  // arrêt, guérison, reprise »), on relit la coupure elle-même, sans la douleur : une douleur GUÉRIE ne bloque
  // plus (choix de Cyprien, 20/12/2026), une douleur encore là est écartée plus bas (`blessureAu` = non guérie).
  // Sans coupure, une douleur seule reste « à remesurer ».
  if (reprise?.cause === "blessure") reprise = repriseVma(seances, maintenant, null);
  if (!reprise || reprise.cause !== "arret" || reprise.enCours || !reprise.repriseLe) return null;
  const bloc = blocAvantCoupure(seances, reprise);
  if (!bloc) return null;
  const effort = effortDesSeances(bloc, fcMax, maintenant, null);
  if (!effort || !(effort.vma > 0)) return null;
  // UNE DOULEUR DÉCLARÉE DEPUIS CET EFFORT ET NON GUÉRIE interdit l'estimation, même si l'arrêt, plus récent,
  // a été retenu comme reprise (« je cours, j'ai mal, je le déclare, j'arrête »). La forme d'avant la douleur
  // ne se suppose pas sur une douleur encore là (relecture du 20/12/2026). Marquée GUÉRIE, elle ne bloque plus
  // (choix de Cyprien, 20/12/2026). `blessureAu` : la dernière douleur NON GUÉRIE (`derniereBlessureNonGuerie`).
  if (blessureAu && /^\d{4}-\d{2}-\d{2}$/.test(blessureAu) && (!effort.date || blessureAu >= effort.date)) return null;
  return { vma: Math.round(effort.vma * (1 - BAISSE_APRES_REPRISE) * 10) / 10, effort };
}

export function vmaAffichee(i: {
  /** Les séances lues (au moins les {@link JOURS_VMA} derniers jours, tous sports : `lireSeancesVma`). */
  seances: readonly SeanceVma[];
  baseline: { vma_kmh?: number | null; tested_at?: string | null } | null;
  profil: { garmin_vo2max?: number | null; pace_curve?: { best?: { m: number; sec: number }[]; at?: string | null } | null } | null;
  /** La FC max COMMUNE (`fcMaxConnue` / `fcMaxDeLAthlete`) ; `undefined` = lecture en panne. */
  fcMax: number | null | undefined;
  /** Le jour de la dernière blessure déclarée (`lireSeancesVma().blessureAu`). */
  blessureAu?: string | null;
  /** Le jour de la dernière douleur déclarée NON GUÉRIE (`lireSeancesVma().blessureNonGuerieAu`). Absent :
   *  `blessureAu` en tient lieu (la plus prudente : toute douleur déclarée compte comme non guérie). */
  blessureNonGuerieAu?: string | null;
  /** L'instant d'où se comptent les fenêtres : la fin du jour du coureur par défaut. */
  maintenant?: number;
}): { vma: number; source: SourceVma | null; effort: MeilleurEffort | null; testPerime: TestPerime | null; reprise: RepriseVma | null } {
  const maintenant = i.maintenant ?? repereDuJourCoureur();
  const garminVo2 = Number(i.profil?.garmin_vo2max) || 0;
  // VMA : test → efforts réels (reflète l'allure de course) → dérivée de la VO2max Garmin (repli).
  // MÊME calcul que le coach — la même fonction, pas une chaîne parallèle. Celle-ci
  // ignorait purement et simplement la courbe d'allure : le tableau de bord annonçait
  // 18,7 km/h pendant que le plan était calé sur 17,3, pour le même athlète.
  // 12/11/2026 : les efforts sont triés avec la FC max COMMUNE, plus avec le pic > 120 des seules
  // séances lues (sans fenêtre de date ni FC déclarée).
  // ⚠️ COURSE À PIED SEULEMENT (directeur scientifique, 12/11/2026) : comme le coach. Une sortie vélo
  // de 40 km à 25 km/h donnait une « VMA » de ~25 km/h, que `effectiveVma` retenait (la plus haute).
  // Le tri par la FC les écartait par hasard ; sans FC max, plus rien ne les arrêtait.
  // 17/11/2026 : `vmaDesSeances`, la même que le coach — l'effort réel, sinon l'estimation des sorties.
  // 16/12/2026 : la reprise (coupure ou blessure déclarée) borne toutes les sources, le test périme.
  const reprise = repriseVma(i.seances, maintenant, i.blessureAu ?? null);
  const seancesVma = vmaDesSeances(i.seances, i.fcMax, maintenant, reprise, i.blessureNonGuerieAu !== undefined ? i.blessureNonGuerieAu : i.blessureAu ?? null);
  const effort = seancesVma?.effort ?? null;
  const calc = effectiveVma({
    vmaStored: Number(i.baseline?.vma_kmh) || null,
    testedAt: i.baseline?.tested_at ?? null,
    paceCurveBest: i.profil?.pace_curve?.best,
    courbeAu: i.profil?.pace_curve?.at ?? null,
    garminVo2: garminVo2 || null,
    fromRuns: seancesVma?.vma ?? null,
    reprise,
    maintenant,
  });
  // D'OÙ VIENT LE CHIFFRE — sans quoi « 19,8 km/h » ne disait pas s'il suivait la forme
  // ou datait de six mois. Il la suit (recalculé à chaque affichage) ; on le montre.
  const source: SourceVma | null = calc.source === "séances" && effort
    ? { type: "seances", date: effort.date, km: effort.distanceKm, jusquAu: jusquAuDe(effort), efforts: effort.efforts }
    : calc.source === "séances" && seancesVma?.avantReprise && reprise
      ? { type: "avantReprise", date: seancesVma.avantReprise.date, km: seancesVma.avantReprise.distanceKm }
    : calc.source === "séances" && seancesVma?.estimee ? { type: "estimee" }
    : calc.source === "test"
      ? { type: "test", date: String(i.baseline?.tested_at ?? "").slice(0, 10) || null }
      : calc.source === "courbe" ? { type: "courbe" }
      : calc.source === "vo2max" ? { type: "vo2max" }
      : calc.aRemesurer && reprise ? { type: "aRemesurer", cause: reprise.cause, le: reprise.le, repriseLe: reprise.repriseLe } : null;
  return { vma: calc.vma ?? 0, source, effort, testPerime: calc.testPerime, reprise };
}
