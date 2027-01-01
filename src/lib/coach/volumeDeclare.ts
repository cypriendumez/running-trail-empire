import { decaleJour } from "@/lib/streak/compute";
import { partLongueSelonSorties, robustWeeklyKm } from "@/lib/running/volume";
import { SAUT_MIN_KM, SAUT_PART } from "@/lib/coach/sautSortie";
import { joursDeRecuperation, TRES_LONGUE_COURSE_KM } from "@/lib/coach/apresCourse";
import type { Lang } from "@/lib/i18n/translations";

/**
 * LES KILOMÈTRES DÉCLARÉS À L'INSCRIPTION, POUR LE DÉPART SEULEMENT (26/12/2026, règle de @HeadCoach).
 *
 * Garmin et Polar ne donnent aucune séance d'avant la liaison : sans rien savoir, le plan partait de 15 à 20 km par semaine,
 * même pour un coureur à 60. « Combien de km cours-tu par semaine en ce moment ? » remplit donc les jours d'AVANT la
 * première séance vue, et rien d'autre : chaque jour observé remplace un jour déclaré. Le volume ne s'effondre pas à la
 * première petite séance reçue, et un coureur qui avait surestimé redescend tout seul en deux semaines.
 *
 * ⚠️ JAMAIS UNE MESURE : ces kilomètres ne s'affichent pas comme courus, et le motif du plan dit « déclaré ».
 * ⚠️ CE N'EST PAS `target_weekly_km` (`volumeCible`), qui dit jusqu'où il veut monter.
 *
 * Choix de prudence de Pacevo, sans source publiée : 80 % du déclaré, 12 km par sortie, plafonds d'ancienneté, 14 jours,
 * sortie longue de 16 km au plus, 8 km au moins.
 */
export const KM_DECLARE_MAX = 200;
/** Le déclaré vaut pour une première séance vue, ou un plan sans séance, dans ces jours-là. */
export const DECLARE_VALABLE_JOURS = 14;
/**
 * Le déclaré comble la même fenêtre de huit semaines que l'habitude de tout le monde (`robustWeeklyKm`).
 * ⚠️ PAS QUATRE (26/12/2026) : l'habitude se lisait alors sur trois semaines vues, dont la semaine allégée que le plan venait de
 * poser. Il prenait son propre allègement pour le niveau du coureur : 45 km déclarés, plan suivi à la lettre, 14 km trois mois après.
 */
const FENETRE = 56;
/** À partir de là, le déclaré ne dépasse plus la plus grosse semaine vraiment vue. */
const PREUVE_JOURS = 14;
/**
 * Zéro km déclaré : jours de course à voir avant tout effort dur, ancienneté du premier, et fenêtre où ils se comptent. Choix de prudence de
 * Pacevo, sans source publiée. ⚠️ SIX, PAS HUIT : à une sortie par semaine, une seule semaine ratée sur sept repoussait le test pour toujours.
 */
export const JOURS_COURUS_AVANT_DUR = 6, ANCIENNETE_AVANT_DUR = 28, FENETRE_AVANT_DUR = 56;
/** Après une séance puis un arrêt, l'habitude comblée fond jour après jour : la moitié de ce repère laisse une petite semaine, jamais zéro. */
export const HABITUDE_ARRET_MIN_KM = 16;

/** Le nombre enregistré, ou `null` (« Je ne sais pas », colonne absente, valeur hors bornes). Zéro est une vraie réponse. */
export function kmDeclares(v: unknown): number | null {
  const n = typeof v === "number" ? v : typeof v === "string" && v.trim() ? Number(v) : NaN;
  return Number.isInteger(n) && n >= 0 && n <= KM_DECLARE_MAX ? n : null;
}

export const LONGUE_DECLAREE_MAX = 100;
/** Sa plus longue sortie du dernier mois, ou `null`. Zéro n'en est pas une : on la demande à qui court. */
export const longueDeclaree = (v: unknown): number | null => { const n = kmDeclares(v); return n == null || n < 1 || n > LONGUE_DECLAREE_MAX ? null : n; };

const parAnciennete = (annees: number | null) => annees == null || annees < 1 ? 25 : annees < 2 ? 35 : annees < 4 ? 50 : annees < 8 ? 70 : 90;

const ecartJours = (de: string, a: string) => Math.round((Date.parse(`${a}T12:00:00Z`) - Date.parse(`${de}T12:00:00Z`)) / 86400000);
/** Combien de semaines différentes, comptées depuis `le`, portent au moins une de ces dates. */
const semaines = (jours: string[], le: string) => new Set(jours.map((d) => Math.floor(ecartJours(le, d) / 7))).size;
const semainesAvant = (courses: readonly { date: string }[], le: string) => semaines(courses.map((c) => String(c.date).slice(0, 10)).filter((d) => d < le), le);

/** Les kilomètres par semaine dont le plan part : le déclaré plafonné, puis 80 %. `prudent` : jamais plus de 15. */
export function departDeclare(o: { km: number; sorties: number; annees: number | null; prudent: boolean }): number {
  const k = Math.min(o.km, 12 * o.sorties, parAnciennete(o.annees));
  const d = k <= 15 ? Math.max(8, k) : Math.max(15, 0.8 * k);
  return o.prudent ? Math.min(15, d) : d;
}

/**
 * Un footing couru dans les quatorze jours d'après une longue course (`course`) : de la récupération, pas son niveau (@HeadCoach, 26/12/2026).
 * ⚠️ JAMAIS SANS LIMITE (visa refusé) : marathon vieux de 41 jours, trois footings de 8 km en dix jours, et le plan visait 48 km au lieu de 22.
 */
const RECUP_JOURS = 14;
const footingDeRecup = (jour: string, course: string) => jour > course && jour <= decaleJour(course, RECUP_JOURS);

/**
 * Où commence ce qu'on a VU de lui : à la déclaration, ou avant si des séances s'enchaînent jusqu'à elle, sept jours d'écart au plus.
 * ⚠️ UNE VIEILLE SÉANCE ISOLÉE EFFAÇAIT SA RÉPONSE (26/12/2026) : 60 km déclarés, un footing de 8 km daté d'un mois dans la montre, et
 * le plan visait 15 km au lieu de 48, les semaines vides autour comptant comme des semaines sans courir.
 * ⚠️ NI UN FOOTING DE LA SEMAINE D'AVANT (visa du 26/12/2026) : 8 km quatre jours avant l'inscription, et 44 km devenaient 15. Il faut trois
 * séances rapprochées pour contredire sa réponse ; trois, choix de Pacevo.
 * ⚠️ NI LES FOOTINGS D'APRÈS UN MARATHON (@HeadCoach, 26/12/2026) : `reprise`, voir `coursePasReprise`. Les séances
 * d'avant la course et son jour, eux, comptent toujours.
 */
function debutObserve(dates: string[], le: string, reprise: string | null | undefined): string {
  let debut = le, vues = 0;
  for (const d of dates.filter((d) => d < le).sort().reverse()) { if (d < decaleJour(debut, -7)) break; debut = d; if (reprise == null || !footingDeRecup(d, reprise)) vues++; }
  return vues < 3 ? le : debut;
}

/** Une course qui se récupère encore : semi-marathon ou plus, dans les six semaines d'avant l'inscription. Choix de Pacevo. */
const LONGUE_A_RECUPERER_KM = 20, LONGUE_A_RECUPERER_JOURS = 42;
export const DEPART_BAS_KM = 15;
/**
 * Le jour avant lequel UNE OU DEUX courses isolées ne comptent plus pour bâtir son plan, ou `null` : il a dit ce qu'il court en ce moment,
 * elles ne font pas un passé. Il reçoit alors le plan de qui n'a aucune séance connue. Tout se lit au jour de sa réponse, rien ne change ensuite.
 * ⚠️ UN FOOTING ISOLÉ LUI FAISAIT UN ARRÊT (26/12/2026) : 60 km déclarés, plan suivi, 15 km par semaine au bout d'un mois au lieu de 44.
 * ⚠️ JAMAIS UN VRAI ARRÊT (relecture) : deux semaines d'entraînement puis six sans courir, oubliées, laissaient proposer un test à fond à la
 * reprise. Dès trois courses, ou une longue course à récupérer, rien ne s'oublie. Sous 15 km déclarés, le départ est déjà plus bas que
 * la reprise : la longue course seule s'oublie (gardée, 24 km par semaine à qui dit ne pas courir).
 * ⚠️ AUCUNE BORNE DE DATE POUR UN FOOTING (visa refusé) : « plus de 28 jours » faisait passer le volume visé de 24 à 48 km le matin où la course
 * sortait de la fenêtre ; gardée, elle faisait courir 22 km par semaine à un débutant qui avait déclaré zéro.
 */
export function oublierAvant(courses: readonly { date: string; distance_km?: number | null }[], o: { km: unknown; declareLe: unknown; reprise?: string | null }): string | null {
  const le = String(o.declareLe ?? "").slice(0, 10), vues = courses.map((c) => ({ jour: String(c.date).slice(0, 10), km: Number(c.distance_km ?? 0) }));
  if (kmDeclares(o.km) == null || !/^\d{4}-\d{2}-\d{2}$/.test(le)) return null;
  const debut = debutObserve([...new Set(vues.map((v) => v.jour))], le, o.reprise), avant = vues.filter((v) => v.jour < debut);
  if (new Set(avant.map((v) => v.jour).filter((d) => o.reprise == null || (d !== o.reprise && !footingDeRecup(d, o.reprise)))).size > 2 || (kmDeclares(o.km)! > DEPART_BAS_KM && avant.some((v) => v.km >= LONGUE_A_RECUPERER_KM && v.jour >= decaleJour(le, -LONGUE_A_RECUPERER_JOURS)))) return null;
  return debut;
}

/** Autour de sa réponse : six semaines avant, quatre après, le temps d'observer ce qu'il court vraiment. */
const A_PART_AVANT_JOURS = 42, A_PART_APRES_JOURS = 28;
/**
 * UNE COURSE À RÉCUPÉRER NE SERT JAMAIS DE RÉFÉRENCE D'ENTRAÎNEMENT (visa refusé et relecture, 26/12/2026) : un marathon couru autour de
 * l'inscription. Son jour compte (il a couru), pas ses kilomètres : ni pour le volume, ni pour la plus longue sortie. Elle ne sert qu'à RÉDUIRE.
 * ⚠️ Comptée, elle faisait monter le volume neuf jours après (34 km au lieu de 28), et poser 32 km d'un coup un mois après, à qui n'avait
 * pas dépassé 10 km depuis.
 * ⚠️ MÊME AVEC DES MOIS DE VRAIES SÉANCES (relecture, 26/12/2026) : trois semaines dans le fichier Garmin éteignaient la règle. Marathon
 * l'avant-veille, et le plan visait 66 km au lieu de 45, avec une VMA cinq jours après. Plus le fichier était complet, moins il protégeait.
 * ⚠️ SEULEMENT POUR QUI A RÉPONDU : retirer ces kilomètres à tout le monde effaçait la plus longue sortie d'une préparation marathon et la
 * moitié de l'habitude après la course (essayé le 26/12/2026). Sans réponse, la course ne fait que réduire (`courseARecuperer`).
 */
export function courseAPart(courses: readonly { date: string; distance_km?: number | null }[], o: { km: unknown; declareLe: unknown }): (c: { date: string; distance_km?: number | null }) => boolean {
  const le = String(o.declareLe ?? "").slice(0, 10);
  if (kmDeclares(o.km) == null || !/^\d{4}-\d{2}-\d{2}$/.test(le)) return () => false;
  const grosse = (c: { date: string; distance_km?: number | null }) => Number(c.distance_km ?? 0) >= TRES_LONGUE_COURSE_KM
    && String(c.date).slice(0, 10) >= decaleJour(le, -A_PART_AVANT_JOURS) && String(c.date).slice(0, 10) <= decaleJour(le, A_PART_APRES_JOURS);
  const habituelle = sortieHabituelle(courses);
  return (c) => grosse(c) && !habituelle(c);
}

/** À partir de là, une course à récupérer, sauf chez qui en court autant une semaine sur deux au moins : deux autres d'au moins 90 % dans les 35 jours d'avant (trois exigées, 42 km tous les quatorze jours laissaient un coureur d'ultra en récupération permanente, 94 km par semaine tombés à 43 ; relecture, 26/12/2026). En dessous, une habitude demande dans les 70 jours d'avant ou d'après, dont une à 5 à 35 jours, DEUX autres sorties de 30 km ou plus, ou d'au moins 90 % de la distance sans descendre sous 29 km (29 puis 31 km une fois par mois : au seuil net de 30, cent mètres de GPS en faisaient une course ; mais 28, 28 puis une course de 30 reste une préparation ; @HeadCoach et relectures, 28/12/2026), ou TROIS d'au moins 80 % de la distance (deux sorties de 26 km puis une course de 32 : c'était une préparation, pas une habitude) ; deux jours voisins ne comptent qu'une fois. Une seule suffisait : deux courses de 32 km à trois semaines d'écart passaient pour de l'entraînement, sans récupération, avec une VMA au huitième jour (27/12/2026). 35 jours et non 28 (visas des 26/12/2026) : à 29 jours d'écart, 32 km comptaient pour une course, et 42 km décalés d'un seul jour aussi. Choix de Pacevo. */
export const TOUJOURS_COURSE_KM = 40;
export const HABITUDE_PART = 0.8;
const HABITUDE_JOURS = [5, 35] as const, HABITUDE_LONGUE = { jours: 70, part: 0.9, plancher: 29, fois: 2, foisMoinsLongues: 3 }, HABITUDE_ULTRA = { part: 0.9, fois: 2 };
/**
 * Une très longue sortie d'entraînement, pas une course (@HeadCoach, 26/12/2026, sans source publiée) : 80 km par semaine dont 32 chaque
 * dimanche, et le plan en visait 24 pendant un mois.
 */
export function sortieHabituelle(courses: readonly { date: string; distance_km?: number | null }[]): (c: { date: string; distance_km?: number | null }) => boolean {
  const longues = courses.map((c) => ({ jour: String(c.date).slice(0, 10), km: Number(c.distance_km ?? 0) })).filter((c) => c.km >= HABITUDE_PART * TRES_LONGUE_COURSE_KM);
  return (c) => { const jour = String(c.date).slice(0, 10), km = Number(c.distance_km ?? 0);
    if (km >= TOUJOURS_COURSE_KM) return new Set(longues.filter((l) => { const e = ecartJours(l.jour, jour); return l.km >= HABITUDE_ULTRA.part * km && e >= HABITUDE_JOURS[0] && e <= HABITUDE_JOURS[1]; }).map((l) => l.jour)).size >= HABITUDE_ULTRA.fois;
    const ecarts = new Map(longues.filter((l) => l.km < TOUJOURS_COURSE_KM && l.km >= HABITUDE_PART * km).map((l) => [ecartJours(jour, l.jour) ?? 0, l.km]));
    const autres = [...ecarts].filter(([e]) => Math.abs(e) >= HABITUDE_JOURS[0] && Math.abs(e) <= HABITUDE_LONGUE.jours).sort((a, b) => a[0] - b[0]);
    // Un week-end choc (30 + 30 km) est un seul rendez-vous.
    const fois = (mini: number) => autres.filter(([, k]) => k >= mini).reduce((v: number[], [e]) => v.length && e - v[v.length - 1] < HABITUDE_JOURS[0] ? v : [...v, e], []).length;
    return autres.some(([e]) => Math.abs(e) <= HABITUDE_JOURS[1]) && (fois(Math.min(TRES_LONGUE_COURSE_KM, Math.max(HABITUDE_LONGUE.plancher, HABITUDE_LONGUE.part * km))) >= HABITUDE_LONGUE.fois || fois(0) >= HABITUDE_LONGUE.foisMoinsLongues); };
}

/**
 * POUR TOUS LES COUREURS, réponse ou non (accord de Cyprien, 26/12/2026) : cette sortie se récupère-t-elle comme une course ? Un marathon jamais
 * inscrit en objectif, et le plan posait une VMA trois jours après. Pas celle qu'`apresCourse` suit déjà (`suivie`, son jour) ; ni, à qui
 * prépare un marathon ou plus, ou s'en remet (`prepareKm`), une sortie de moins de 40 km : c'était sa sortie longue.
 */
export function courseARecuperer(courses: readonly { date: string; distance_km?: number | null }[], o: { suivie: string | null; prepareKm: number }): (c: { date: string; distance_km?: number | null }) => boolean {
  const habituelle = sortieHabituelle(courses), seuil = o.prepareKm >= TOUJOURS_COURSE_KM ? TOUJOURS_COURSE_KM : TRES_LONGUE_COURSE_KM;
  return (c) => Number(c.distance_km ?? 0) >= seuil && String(c.date).slice(0, 10) !== o.suivie && !habituelle(c);
}

/** Courue au plus 5 % plus longue que demandée : c'est la séance du plan. Au-delà (un marathon le jour des 40 km), une course. Choix de Pacevo. */
export const LONGUE_DEMANDEE_MARGE = 1.05;

/** Moins de trois semaines courues avant sa réponse : c'est elle qui parle, pas ses séances. */
export const declarationParle = (sansCourse: readonly { date: string }[], o: { km: unknown; declareLe: unknown }): boolean => {
  const le = String(o.declareLe ?? "").slice(0, 10);
  return kmDeclares(o.km) != null && /^\d{4}-\d{2}-\d{2}$/.test(le) && semainesAvant(sansCourse, le) < 3;
};

/** Les jours de récupération de chaque très longue course qui n'est pas une sortie habituelle, celle dite à l'inscription comprise. */
export function recuperationsDe(courses: readonly { date: string; distance_km?: number | null }[], dite: { date: string; distance_km: number } | null, seuilKm = TRES_LONGUE_COURSE_KM): { du: string; au: string }[] {
  const habituelle = sortieHabituelle(courses);
  return [...courses.filter((c) => Number(c.distance_km ?? 0) >= seuilKm && !habituelle(c)), ...(dite ? [dite] : [])]
    .map((c) => { const jour = String(c.date).slice(0, 10); return { du: jour, au: decaleJour(jour, joursDeRecuperation(Number(c.distance_km))) }; });
}

/** Quatre jours courus, le premier dix jours au moins avant sa réponse. Choix de prudence de @HeadCoach, sans source publiée. */
const REPRISE_JOURS_COURUS = 4, REPRISE_RECUL_JOURS = 10;
/**
 * Avait-il vraiment repris l'entraînement entre la course du jour `course` et sa réponse (`le`) ?
 * ⚠️ DEUX OU TROIS FOOTINGS DE RÉCUPÉRATION NE DISENT RIEN DE SON NIVEAU (relecture et @HeadCoach, 26/12/2026) : marathon, dix jours sans
 * courir, inscription, puis un premier footing pris pour sa meilleure semaine. Le plan tombait de 27 à 15 km, et qui le suivait recevait
 * moins que qui ne courait pas. Deux petits footings avant de s'inscrire faisaient de même.
 */
function aRepris(courses: readonly { date: string; distance_km?: number | null }[], course: string, le: string): boolean {
  const jours = [...new Set(courses.filter((c) => Number(c.distance_km ?? 0) > 0).map((c) => String(c.date).slice(0, 10)).filter((d) => d > course && d < le))].sort();
  return jours.length >= REPRISE_JOURS_COURUS && jours[0] <= decaleJour(le, -REPRISE_RECUL_JOURS);
}

/**
 * La plus longue sortie DITE à l'inscription, de 40 km ou plus, comme une course à récupérer datée du jour de sa réponse, ou `null`.
 * ⚠️ SA DATE N'EST PAS CONNUE (relecture, 26/12/2026) : « 60 km par semaine, 42 au plus long » au lendemain d'un marathon, et le plan partait de
 * 48 km. Dans le doute, la plus prudente. Rien si cette sortie est déjà lue dans ses séances : sa vraie date parle.
 * ⚠️ NI S'IL A TROIS SEMAINES COURUES AVANT SA RÉPONSE (relecture, 27/12/2026) : 60 km par semaine lus dans ses séances, « 42 » répondu pour un
 * marathon vieux de cinquante jours, et le plan restait à 42 km par semaine pendant des mois. Ses séances parlent, pas sa réponse.
 */
export function longueDiteARecuperer(courses: readonly { date: string; distance_km?: number | null }[], o: { longue: unknown; declareLe: unknown }): { date: string; distance_km: number } | null {
  const km = longueDeclaree(o.longue), le = String(o.declareLe ?? "").slice(0, 10);
  if (km == null || km < TOUJOURS_COURSE_KM || !/^\d{4}-\d{2}-\d{2}$/.test(le) || semainesAvant(courses, le) >= 3) return null;
  const lue = courses.some((c) => Number(c.distance_km ?? 0) >= HABITUDE_PART * km && String(c.date).slice(0, 10) >= decaleJour(le, -A_PART_AVANT_JOURS) && String(c.date).slice(0, 10) <= le);
  return lue ? null : { date: le, distance_km: km };
}

/** Le jour de sa dernière course à part (`courseAPart`) d'avant sa réponse s'il n'a pas repris depuis, ou `null`. */
export function coursePasReprise(courses: readonly { date: string; distance_km?: number | null }[], o: { km: unknown; declareLe: unknown }): string | null {
  const le = String(o.declareLe ?? "").slice(0, 10), aPart = courseAPart(courses, o);
  // Trois semaines courues avant sa réponse, sans elle : ses vraies séances parlent, footings compris.
  if (semainesAvant(courses.filter((c) => !aPart(c)), le) >= 3) return null;
  const derniere = courses.filter(aPart).map((c) => String(c.date).slice(0, 10)).filter((d) => d < le).sort().at(-1);
  return derniere != null && !aRepris(courses, derniere, le) ? derniere : null;
}

/** Choix de prudence de Pacevo, sans source publiée. */
const MARGE_PIC = 1.2;
/**
 * Le volume hebdomadaire qu'il a montré : sa meilleure semaine, sans dépasser de plus de 20 % ce qu'il a couru DEUX fois.
 * ⚠️ UNE SEULE GROSSE SEMAINE NE FAIT PAS UN NIVEAU (visa refusé, 26/12/2026) : 60 déclarés, 20, 20 puis 60 courus, et le plan tenait
 * 46 km pendant un mois. La deuxième semaine se cherche sur chaque découpage en semaines : à cheval sur deux, un pic compterait double.
 * @param glissantes kilomètres des sept jours commençant à chaque jour observé
 */
export function niveauMontre(glissantes: readonly number[]): number {
  const deuxiemes = Array.from({ length: Math.min(7, Math.max(0, glissantes.length - 7)) }, (_, a) => glissantes.filter((_, n) => n % 7 === a).sort((x, y) => y - x)[1] ?? 0);
  return Math.min(Math.max(0, ...glissantes), MARGE_PIC * Math.min(...deuxiemes));
}

export type VolumeDeclare = {
  /** Kilomètres par semaine retenus au départ. */
  depart: number;
  /** Semaine écoulée et moyenne des quatre dernières, jours d'avant la première séance comblés par le déclaré. */
  semaineKm: number; habitudeKm: number;
  /** La semaine d'avant, comblée de même. */
  semaineAvantKm: number;
  /** Les séances vues et les jours déclarés : sert au seul calcul des semaines, jamais à un affichage. */
  jours: { date: string; distance_km: number }[];
  /** Quatre semaines observées : le plan n'en parle plus, les hausses ordinaires reprennent. */
  observe: boolean;
  /** Deux semaines vues : ses séances comptent autant que sa réponse, et le motif le dit. */
  prouve: boolean;
  /** La plus longue sortie supposée récente : `plafondSautKm` en redonne la première sortie longue. */
  longueKm: number;
};

/**
 * Le départ déclaré tant qu'il sert, ou `null` : rien de déclaré, déclaration trop vieille, huit semaines observées, ou trois
 * semaines déjà courues avant la déclaration (`passe`).
 */
export function volumeDeclare(o: {
  km: unknown; longue?: unknown; declareLe: unknown; aujourdhui: string; sorties: number; annees: number | null; prudent: boolean; passe: readonly { date: string }[]; reprise?: string | null;
  courses: readonly { date: string; distance_km?: number | null }[];
  /** Ses récupérations d'après-course, du premier au dernier jour (`recuperationsDe`). */
  recuperations?: readonly { du: string; au: string }[];
}): VolumeDeclare | null {
  const km = kmDeclares(o.km), le = String(o.declareLe ?? "").slice(0, 10);
  if (km == null || !/^\d{4}-\d{2}-\d{2}$/.test(le) || semainesAvant(o.passe, le) >= 3) return null;
  const toutes = o.courses.map((c) => ({ date: String(c.date).slice(0, 10), distance_km: Math.max(0, c.distance_km ?? 0) })).filter((c) => c.date <= o.aujourdhui);
  const debut = debutObserve(toutes.map((c) => c.date), le, o.reprise), vues = toutes.filter((c) => c.date >= debut);
  const premiere = vues.reduce<string | null>((m, c) => (m == null || c.date < m ? c.date : m), null);
  if ((premiere ?? o.aujourdhui) > decaleJour(le, DECLARE_VALABLE_JOURS)) return null;
  // Le matin, la séance du jour n'est pas faite : les fenêtres finissent hier, comme `semainePleineKm`.
  const fin = vues.some((c) => c.date === o.aujourdhui && c.distance_km > 0) ? o.aujourdhui : decaleJour(o.aujourdhui, -1);
  if (premiere != null && premiere <= decaleJour(fin, 1 - FENETRE)) return null;
  const depart = departDeclare({ km, sorties: o.sorties, annees: o.annees, prudent: o.prudent });
  const observes = premiere == null ? 0 : ecartJours(premiere, fin) + 1;
  // Ce qu'il a montré l'emporte sur ce qu'il a dit : 60 déclarés et 20 courus, son habitude est à 20.
  const semaineDu = (n: number) => { const du = decaleJour(premiere!, n), au = decaleJour(du, 6); return vues.filter((c) => c.date >= du && c.date <= au).reduce((t, c) => t + c.distance_km, 0); };
  // ⚠️ UNE SEMAINE DE RÉCUPÉRATION NE DIT RIEN DE SON HABITUDE (26/12/2026) : c'est le plan qui la voulait petite. 60 km dits, un marathon, trois
  // semaines suivies à la lettre, et il restait à 22 km par semaine pendant des mois. Elle borne encore la hausse (`semaineKm`), rien d'autre.
  const enRecup = (d: string) => (o.recuperations ?? []).some((r) => d >= r.du && d <= r.au);
  const jugees = Array.from({ length: Math.max(0, observes - 6) }, (_, n) => n).filter((n) => !Array.from({ length: 7 }, (_, k) => decaleJour(premiere!, n + k)).some(enRecup));
  const niveau = observes >= PREUVE_JOURS && jugees.length ? Math.min(depart, niveauMontre(jugees.map(semaineDu))) : depart;
  const declares = Array.from({ length: FENETRE }, (_, n) => decaleJour(fin, -n)).filter((d) => premiere == null || d < premiere)
    .map((date) => ({ date, distance_km: niveau / 7 }));
  const jours = [...vues, ...declares];
  const joursHabitude = [...jours.filter((c) => !enRecup(c.date)), ...Array.from({ length: FENETRE }, (_, n) => decaleJour(fin, -n)).filter(enRecup).map((date) => ({ date, distance_km: niveau / 7 }))];
  const somme = (de: number, a: number) => { const du = decaleJour(fin, 1 - a), au = decaleJour(fin, -de); return jours.filter((c) => c.date >= du && c.date <= au).reduce((t, c) => t + c.distance_km, 0); };
  const longue = Math.max(4, Math.min(16, depart * partLongueSelonSorties(o.sorties)));
  const supposee = Math.max(0, Math.min(longue / SAUT_PART, longue - SAUT_MIN_KM));
  // Sa plus longue sortie du mois, s'il l'a dite, remplace la supposition : plus courte, elle retient la première ; plus longue, elle
  // la libère jusqu'à la moitié du départ et 25 km. Un souci de santé ne garde que la plus petite des deux.
  const dite = longueDeclaree(o.longue);
  const recente = dite == null ? supposee : Math.min(dite, o.prudent ? supposee : Math.max(supposee, Math.min(25, depart / 2)));
  return { depart, semaineKm: somme(0, 7), semaineAvantKm: somme(7, 14), habitudeKm: robustWeeklyKm(joursHabitude, Date.parse(`${fin}T12:00:00Z`), 8)?.km ?? somme(0, 28) / 4, jours, observe: observes >= 28, prouve: observes >= PREUVE_JOURS,
    longueKm: observes >= 28 ? 0 : recente };
}

/**
 * Le plancher du plan (15 ou 20 km) ne relève pas d'un coup quelqu'un qui a déclaré moins : 8 km par semaine ne deviennent pas 15.
 *
 * ⚠️ NI DATE DE FIN, NI PLAFOND À VIE (visa du directeur scientifique et double relecture, 26/12/2026). Éteint à une date, le plan
 * passait de 9 à 14 km du jour au lendemain ; tenu par la seule habitude, que le plan pose lui-même, il restait à 9 km pour
 * toujours. Il monte donc de 1 km par semaine COURUE depuis la déclaration, après les quatre premières.
 * ⚠️ NI AVEC LE SEUL CALENDRIER (visa refusé, 26/12/2026) : 7 km par semaine, courus et déclarés, devenaient 15 puis 20. Après quatre semaines
 * courues, un palier ne se gagne que si le précédent a été couru, à un cinquième près (le plan pose un peu moins qu'il ne vise), et DEUX
 * fois en quatre semaines. Jamais moins que ce que reçoit le même coureur sans déclaration (`couru.ordinaire`, `lib/coach/petitVolume`).
 */
export function plancherDeclare(plancher: number, petit: PetitDepart | null, habitudeKm: number, couru: { semainesKm: readonly number[]; ordinaire: number }): number {
  if (petit == null || petit.depart >= plancher) return plancher;
  const palier = Math.min(plancher, Math.round(Math.max(petit.depart + Math.max(0, petit.semainesCourues - 4), 1.1 * habitudeKm)));
  const deuxFois = [...couru.semainesKm].sort((a, b) => b - a)[1] ?? 0;
  return petit.semainesCourues < 4 ? palier : Math.min(palier, Math.max(couru.ordinaire, Math.round(deuxFois / PART_COURUE)));
}

/** Un palier compte comme couru à 80 % de ce que le plan visait. Choix de Pacevo. */
const PART_COURUE = 0.8;
/** Six mois courus : ce qu'il court alors est son choix, plus un retard sur ce qu'il avait déclaré. */
const REMONTEE_SEMAINES = 26;
/** Après un souci de santé au départ : des footings seulement pendant huit semaines courues. Choix de prudence, sans source publiée. */
const SANS_DURE_SEMAINES = 8;
/** Sous 22 km par semaine, 10 % ne suffisent pas à poser une sortie de plus : un pas de 6 km au plus, sauf coureur fragile. Choix de Pacevo. */
const PETIT_VOLUME_KM = 22, PAS_KM = 6;
/**
 * LE CHEMIN DU RETOUR VERS LE NIVEAU DÉCLARÉ (26/12/2026), ou 0.
 *
 * ⚠️ UN PETIT PLAN S'ENFERMAIT TOUT SEUL : visés 15, posés 11, l'habitude lue la semaine suivante était 11, donc visés 15. 25 km
 * déclarés en trois sorties, plan suivi à la lettre : 11 km par semaine pour toujours. Il remonte donc vers son départ.
 * ⚠️ DEPUIS UN NIVEAU COURU DEUX FOIS en quatre semaines, jamais depuis la dernière : « + 6 km sur les sept derniers jours » passait
 * de 21 à 38 km en un mois chez qui avait surestimé, et à 46 km après une seule grosse semaine (visa refusé, double relecture).
 * ⚠️ NI APRÈS UNE SEMAINE EFFONDRÉE (relecture, 26/12/2026) : sept jours malade à 6 km, et elle visait 38 km et deux séances dures au lieu de 15 et aucune.
 * ⚠️ LE PETIT PAS FOND, un kilomètre par semaine courue après la quatrième (relecture, 26/12/2026) : 20 km déclarés, 9 courus toutes les
 * semaines, et le plan en posait 15 pendant six mois. Qui suit son plan a déjà remonté ; les autres courent ce qu'ils courent.
 * @param semainesKm les quatre dernières semaines ; `hausse` : sa progression permise (1,1, ou 1,05 pour un coureur fragile)
 */
export function remonteeDeclaree(plancher: number, petit: PetitDepart | null, semainesKm: readonly number[], hausse: number, semaine: { km: number; toit: number }): number {
  if (petit == null || petit.vise <= plancher || petit.semainesCourues >= REMONTEE_SEMAINES) return 0;
  const [, deuxFois = 0, troisFois = 0] = [...semainesKm].sort((a, b) => b - a);
  const pas = Math.max(0, Math.min(PAS_KM, PAS_KM + 4 - petit.semainesCourues)), petitPas = hausse < 1.1 || pas === 0 ? 0 : Math.min(PETIT_VOLUME_KM, deuxFois + pas);
  // Jamais au-dessus du toit de la semaine qu'il vient de courir (`toitSemaineKm`), le petit pas mis à part.
  const toit = Math.max(semaine.toit, hausse < 1.1 || pas === 0 ? 0 : Math.min(PETIT_VOLUME_KM, semaine.km + pas));
  return Math.round(Math.min(petit.vise, toit, Math.max(petitPas, troisFois * hausse)));
}

/** Après un souci de santé au départ, des footings seulement tant qu'il n'a pas retrouvé 80 % de ce départ, huit semaines au plus. */
export const remonteApresSante = (petit: PetitDepart | null, habitudeKm: number): boolean => petit != null && petit.prudent && petit.vise > petit.depart && petit.semainesCourues < SANS_DURE_SEMAINES && habitudeKm < 0.8 * petit.vise;

/** `vise` : le départ sans la borne de santé, là où il peut revenir. */
export type PetitDepart = { depart: number; vise: number; prudent: boolean; semainesCourues: number };

/** Le départ déclaré et les semaines courues depuis, ou `null`. Trois semaines déjà courues AVANT la déclaration : ses vraies séances parlent, pas elle. */
export function petitDepart(o: { km: unknown; declareLe: unknown; sorties: number; annees: number | null; prudent: boolean; courses: readonly { date: string }[] }): PetitDepart | null {
  const km = kmDeclares(o.km), le = String(o.declareLe ?? "").slice(0, 10);
  if (km == null || !/^\d{4}-\d{2}-\d{2}$/.test(le)) return null;
  if (semainesAvant(o.courses, le) >= 3) return null;
  const depart = (prudent: boolean) => departDeclare({ km, sorties: o.sorties, annees: o.annees, prudent });
  return { depart: depart(o.prudent), vise: depart(false), prudent: o.prudent, semainesCourues: semaines(o.courses.map((c) => String(c.date).slice(0, 10)).filter((d) => d >= le), le) };
}

/**
 * Zéro kilomètre déclaré : ni test à fond ni séance dure avant six jours de course étalés sur quatre semaines (règle de @HeadCoach, 26/12/2026).
 * ⚠️ QUATRE SORTIES NE SUFFISAIENT PAS : le test de 6 minutes à fond tombait parfois au cinquième jour, chez quelqu'un qui ne courait pas.
 * ⚠️ LE TEST ET LES SÉANCES DURES ENSEMBLE (relecture) : première course un mois après l'inscription, et le plan posait une séance dure deux
 * semaines plus tard, le jour même où le test était jugé trop tôt et où l'accueil écartait l'effort dur.
 * ⚠️ SANS LIMITE DE DURÉE, VOLONTAIREMENT : éteinte à une date, elle laissait le test libre avant la première course de qui commence six mois
 * après. Elle se lève sur ce qu'il a fait : ses jours de course (elle revient après deux mois d'arrêt), et pour de bon après un test passé au moins quatre semaines après sa réponse. Pas dès le
 * jour de la réponse : une VMA simplement saisie à l'inscription ouvrait les séances dures.
 * @param o.courses celles du plan (`oublierAvant`) : avec toutes, une course isolée d'avant l'inscription libérait le test à J16
 */
export function attendLesPremieresSeances(o: { km: unknown; declareLe: unknown; testLe: unknown; courses: readonly { date: string }[]; aujourdhui: string }): boolean {
  if (kmDeclares(o.km) !== 0) return false;
  const jour = (v: unknown) => { const d = String(v ?? "").slice(0, 10); return /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : null; };
  const le = jour(o.declareLe), test = jour(o.testLe);
  if (le && test && test >= decaleJour(le, ANCIENNETE_AVANT_DUR) && test <= o.aujourdhui) return false;
  const jours = new Set(o.courses.map((c) => String(c.date).slice(0, 10)).filter((d) => d >= decaleJour(o.aujourdhui, -FENETRE_AVANT_DUR) && d <= o.aujourdhui));
  return jours.size < JOURS_COURUS_AVANT_DUR || ![...jours].some((d) => d <= decaleJour(o.aujourdhui, -ANCIENNETE_AVANT_DUR));
}

/**
 * Sans séance dure, combien de semaines de la feuille de route commencent encore sous la règle : la semaine en cours et la suivante au
 * moins, puis jusqu'aux 28 jours d'ancienneté. ⚠️ « Semaine prochaine : Seuil » s'affichait sous « pas de séance dure » (relecture, 26/12/2026).
 */
export function semainesSansDure(courses: readonly { date: string }[], aujourdhui: string): number {
  const du = decaleJour(aujourdhui, -FENETRE_AVANT_DUR), jours = courses.map((c) => String(c.date).slice(0, 10)).filter((d) => d >= du && d <= aujourdhui).sort();
  return Math.max(2, Math.ceil((ANCIENNETE_AVANT_DUR - (jours.length ? ecartJours(jours[0], aujourdhui) : 0)) / 7));
}

/** Le motif du plan tant que `attendLesPremieresSeances`, une fois le départ déclaré passé. La fenêtre s'y dit : « six jours » seuls étaient faux pour qui a couru un an puis s'est arrêté. */
export const PREMIERES_SEANCES_T: Record<Lang, string> = {
  fr: "des footings faciles d'abord : pas de séance dure avant six jours de course en huit semaines, étalés sur quatre semaines au moins",
  en: "easy runs first: no hard sessions until you have run on six days within eight weeks, spread over at least four weeks",
  de: "erst lockere Läufe: keine harten Einheiten, bevor du innerhalb von acht Wochen an sechs Tagen gelaufen bist, verteilt auf mindestens vier Wochen",
  es: "primero rodajes suaves: sin sesiones duras hasta que hayas corrido seis días en ocho semanas, repartidos en al menos cuatro semanas",
  pt: "primeiro corridas leves: sem treinos duros até teres corrido em seis dias em oito semanas, distribuídos por pelo menos quatro semanas",
};

/** Ce que le plan dit de son point de départ, dans les 5 langues. */
export const DEPART_DECLARE_T: Record<Lang, (km: string) => string> = {
  fr: (km) => km === "0" ? "volume de départ réduit, car tu as indiqué ne pas courir en ce moment ; pas de séance dure pour l'instant"
    : `volume de départ fixé avec prudence à partir de ce que tu as déclaré (${km} km par semaine), le temps de recevoir assez de tes séances ; pas de séance dure pour l'instant`,
  en: (km) => km === "0" ? "low starting volume, because you said you're not running right now; no hard sessions for now"
    : `cautious starting volume based on what you told us (${km} km per week), until enough of your sessions have come in; no hard sessions for now`,
  de: (km) => km === "0" ? "niedriger Startumfang, weil du angegeben hast, zurzeit nicht zu laufen; vorerst keine harten Einheiten"
    : `vorsichtiger Startumfang nach deiner Angabe (${km} km pro Woche), bis genug deiner Einheiten da sind; vorerst keine harten Einheiten`,
  es: (km) => km === "0" ? "volumen inicial reducido, porque has indicado que ahora no corres; sin sesiones duras por ahora"
    : `volumen inicial prudente según lo que has declarado (${km} km por semana), hasta recibir suficientes sesiones tuyas; sin sesiones duras por ahora`,
  pt: (km) => km === "0" ? "volume inicial reduzido, porque indicaste que não corres neste momento; sem treinos duros por agora"
    : `volume inicial prudente com base no que declaraste (${km} km por semana), até recebermos treinos teus suficientes; sem treinos duros por agora`,
};

/** Un marathon ou un ultra tout frais : les séances dures retirées se disent, avec leur raison. */
export const COURSE_LONGUE_T: Record<Lang, (km: string) => string> = {
  fr: (km) => `tu as couru ${km} km d'un coup il y a peu : pas de séance dure, le temps de récupérer`,
  en: (km) => `you recently ran ${km} km in one go: no hard sessions while you recover`,
  de: (km) => `du bist vor Kurzem ${km} km am Stück gelaufen: keine intensiven Einheiten, bis du dich erholt hast`,
  es: (km) => `hace poco corriste ${km} km de una vez: sin sesiones duras mientras te recuperas`,
  pt: (km) => `correste há pouco ${km} km de uma vez: sem treinos duros enquanto recuperas`,
};

/** Après deux semaines vues, le volume vient aussi de ses séances : « en attendant tes vraies séances » serait faux (relecture, 26/12/2026). */
export const DEPART_PROUVE_T: Record<Lang, string> = {
  fr: "volume calculé avec prudence à partir de tes premières séances et de ta réponse à l'inscription ; pas de séance dure pour l'instant",
  en: "cautious volume based on your first sessions and what you told us when you signed up; no hard sessions for now",
  de: "vorsichtiger Umfang nach deinen ersten Einheiten und deiner Angabe bei der Anmeldung; vorerst keine harten Einheiten",
  es: "volumen prudente según tus primeras sesiones y lo que respondiste al inscribirte; sin sesiones duras por ahora",
  pt: "volume prudente com base nos teus primeiros treinos e na tua resposta na inscrição; sem treinos duros por agora",
};

/** Quinze jours sans une course à pied reçue : le déclaré ne sert plus, le plan baisse, et il le DIT (il tombait de 38 à 12 km sans un mot). */
export const RIEN_RECU_T: Record<Lang, string> = {
  fr: "aucune sortie de course à pied reçue depuis ton inscription : ton plan repart d'un petit volume, et il remontera dès que tes sorties arriveront (montre reliée, ou sorties enregistrées avec Pacevo)",
  en: "no runs received since you signed up: your plan restarts from a low volume and will build back up once your runs come in (connected watch, or runs recorded with Pacevo)",
  de: "seit deiner Anmeldung sind keine Läufe angekommen: Dein Plan beginnt wieder mit wenig Umfang und steigt, sobald deine Läufe eintreffen (verbundene Uhr oder mit Pacevo aufgezeichnete Läufe)",
  es: "no hemos recibido ninguna salida de carrera a pie desde tu registro: tu plan vuelve a un volumen bajo y subirá en cuanto lleguen tus salidas (reloj conectado o salidas grabadas con Pacevo)",
  pt: "nenhuma corrida recebida desde a tua inscrição: o teu plano recomeça com um volume baixo e voltará a subir assim que as tuas corridas chegarem (relógio ligado ou corridas gravadas com o Pacevo)",
};
/** Depuis quand le déclaré ne sert plus, faute de séance : de quinze jours à huit semaines après la réponse. */
export const rienRecu = (km: unknown, declareLe: string, aujourdhui: string, vues: number): boolean => {
  const n = kmDeclares(km), age = /^\d{4}-\d{2}-\d{2}$/.test(declareLe) ? ecartJours(declareLe, aujourdhui) : -1;
  return n != null && n > 15 && vues === 0 && age > DECLARE_VALABLE_JOURS && age <= FENETRE;
};

export const REMONTEE_T: Record<Lang, string> = {
  fr: "après ton souci de santé, ton volume reste prudent, sans séance dure pour l'instant",
  en: "after your health issue, your volume stays cautious, with no hard sessions for now",
  de: "nach deinem gesundheitlichen Problem bleibt dein Umfang vorsichtig, vorerst ohne harte Einheiten",
  es: "tras tu problema de salud, tu volumen sigue siendo prudente, sin sesiones duras por ahora",
  pt: "depois do teu problema de saúde, o teu volume continua prudente, sem treinos duros por agora",
};
