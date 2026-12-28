// ─────────────────────────────────────────────────────────────────────────────
//  LES GARDES DE LA SEMAINE : douleur, lendemain de course, vraie fatigue. Un seul contrôle, sur le plan FINI.
//
//  Duel à l'aveugle du 26/12/2026 (dix coureurs, deux juges) : le moteur dosait bien la charge, mais laissait courir
//  tous les jours sur un genou à 5/10, posait un footing deux jours après un marathon, et gardait une séance dure à un
//  coureur qui cumulait trois mauvaises nuits et une VFC en chute. Chaque règle existait quelque part ; aucune ne se
//  lisait sur la semaine entière. Celles-ci s'appliquent donc en dernier, quel que soit le chemin qui a posé la séance,
//  comme les consignes du kinésithérapeute (`consignesPlan`), qui passent APRÈS elles et gardent le dernier mot.
//
//  Règles de @HeadCoach (26/12/2026). Les doses sont des choix PRUDENTS de Pacevo, pas des mesures :
//   · douleur du bas du corps, 4 à 5/10 ou sans niveau : trois jours sans courir, puis trois essais de marche-course à
//     48 h d'écart, sous condition ; ni séance dure ni sortie longue pendant sept jours ;
//   · 6/10 et plus, zone où l'os peut être en cause dès 4/10, ou douleur dite « pire » : pas de course, avis d'un
//     professionnel d'abord ;
//   · 1 à 2/10 : on court, avec une règle d'arrêt, sans séance dure ;
//   · 3/10 : pas de course le jour déclaré ni le lendemain, puis un jour sur deux pendant sept jours, sans séance dure (budget) ni
//     accélérations, sortie longue raccourcie (quatre juges sur quatre refusaient 50 min au lendemain d'un tendon d'Achille à 3/10) ;
//   · après une course : aucun footing les premiers jours, puis des sorties courtes ;
//   · nuits ET VFC mauvaises ensemble : repos le jour même, première sortie de 40 minutes au plus, jamais deux jours de suite.
//  Pacevo ne soigne pas et ne pose aucun diagnostic : chaque texte renvoie vers un médecin ou un kinésithérapeute.
//
//  IDEMPOTENT : le coach le réapplique après les ajustements du coureur. Le français reste canonique (montre).
// ─────────────────────────────────────────────────────────────────────────────
import type { Lang } from "@/lib/i18n/translations";
import type { PlanDay, PlanDayText } from "@/lib/ai/autoPlan";
import { PLAN_T } from "@/lib/ai/planI18n";
import { MARCHE_ENCADRANTE_MIN } from "@/lib/coach/marcheCourse";
import { dureeSeance } from "@/lib/coach/consignesPlan";
import { regionDe } from "@/lib/health/fichesKine";
import { zoneSansTenue } from "@/lib/coach/retourVolume";
import { GARDES_T } from "@/lib/coach/gardesSemaineI18n";

const AUTRES: Lang[] = ["en", "de", "es", "pt"];
const PAS_COURSE = new Set(["Repos", "Renfo", "Vélo", "Natation", "Croisé", "Mobilité"]);

/** AAAA-MM-JJ décalé de `n` jours (midi UTC : aucun fuseau ne change le jour). */
const plus = (jour: string, n: number) => { const d = new Date(`${jour}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const jourSemaine = (jour: string) => new Date(`${jour}T12:00:00Z`).getUTCDay();

// ── LA DOULEUR ───────────────────────────────────────────────────────────────

/** Une douleur encore active, déclarée dans Santé ou cochée après une séance (alors sans niveau). */
export type DouleurLue = { zone: string; slot?: string | null; level?: number | null; date: string; etat?: string | null; majA?: string | null };

/** « legere » : on court, sans intensité. « essais » : repos puis marche-course. « arret » : pas de course, avis d'abord. */
export type RegimeDouleur = "legere" | "essais" | "arret";

export type GardeDouleur = {
  regime: RegimeDouleur;
  zone: string;
  niveau: number | null;
  /** Douleur de la jambe reconnue : gainage et haut du corps restent possibles. Sinon, aucun renforcement (@HeadCoach, 26/12/2026). */
  jambe: boolean;
  /** L'os peut être en cause : le texte demande un avis médical. */
  os: boolean;
  pire: boolean;
  /** AAAA-MM-JJ : dernier jour sans aucune course (« essais »). */
  sansCourirJusquAu: string;
  /** AAAA-MM-JJ : dernier jour sans séance dure ni sortie longue. */
  sansDurJusquAu: string;
  /** Sorties courues depuis la fin du repos : autant d'essais faits. */
  essaisFaits: number;
  /** Une courbature, ou 1 à 2/10 : la règle d'arrêt suffit, aucun jour sans course. */
  toleree?: boolean;
};

export const JOURS_SANS_COURIR_DOULEUR = 3;
export const JOURS_SANS_DUR_DOULEUR = 7;
/** Une gêne à 3/10 : le jour déclaré et le lendemain sans courir. */
export const JOURS_SANS_COURIR_GENE = 1;
/** Première sortie après de mauvaises nuits et une VFC en chute : minutes au plus. */
export const PREMIERE_APRES_FATIGUE_MIN = 40;
/** Les trois essais : [répétitions, minutes courues, minutes marchées] ; le dernier en continu. */
export const ESSAIS = [[5, 2, 1], [5, 3, 1], [1, 20, 0]] as const;

/** `dos:abs` est le bas du dos : il porte la foulée, il compte avec le bas du corps. */
const HAUT_SLOT = /^(face:|dos:)?(head|neck|shoulder|arm|chest|elbow|wrist|hand)|^(face:)?abs/i;
/** Un mot de la jambe l'emporte : « cou-de-pied », « peito do pé » et « Schenkelhals » passaient pour le haut du corps. */
const JAMBE_ZONE = /pied|(?:^|\s)p(?:é|ie)(?:\s|$)|schenkel/i;
/** Haut du corps, dans les cinq langues : le libellé est enregistré dans celle du coureur. */
const HAUT_ZONE = /tête|nuque|cou\b|cervic|épaule|trapèze|bras|triceps|biceps|coude|poignet|main|poitrine|pector|thorax|omoplate|haut du dos|upper back|oberer rücken|espalda alta|parte superior das costas|head|nape|neck|shoulder|trapez|arm\b|elbow|wrist|hand|chest|kopf|nacken|hals|schulter|ellbogen|brust|cabeza|cuello|hombro|brazo|codo|pecho|cabeça|pescoço|ombro|braço|cotovelo|peito|abdom|bauch|barriga|ventre|\babs\b/i;
/** Une courbature n'est pas une douleur localisée : « Musculaire » coché après une séance ne coupe pas la course. */
const COURBATURE = /^(musculaire|muscular|muskulär)$/i;

/** La douleur gêne-t-elle la course elle-même ? Zone inconnue : oui, par prudence. */
export function basDuCorps(d: Pick<DouleurLue, "zone" | "slot">): boolean {
  if (d.slot && HAUT_SLOT.test(d.slot)) return false;
  // Un emplacement connu tranche ; le texte ne sert que sans lui.
  return !!d.slot || JAMBE_ZONE.test(d.zone) || !HAUT_ZONE.test(d.zone);
}

const niveauDe = (d: DouleurLue): number | null => {
  const n = Number(d.level);
  return d.level != null && Number.isFinite(n) && n >= 1 ? Math.min(10, n) : null;
};

/** Une douleur de la jambe, de la hanche ou du pied, reconnue. Le dos, le haut du corps ou une zone inconnue : non. */
const jambe = (d: Pick<DouleurLue, "zone" | "slot">) => { const r = regionDe(d.slot || d.zone); return r != null && r !== "dos"; };

/** Les douleurs que le kinésithérapeute n'a pas vues : déclarées, ou passées à « pire », APRÈS ses consignes. Sans consignes, toutes. */
export function douleursHorsConsignes<T extends DouleurLue>(douleurs: readonly T[], consignes: { majA?: string | null } | null | undefined): T[] {
  const vu = String(consignes?.majA ?? "").slice(0, 10);
  return !consignes ? [...douleurs] : !vu ? [] : douleurs.filter((d) => String(d.date).slice(0, 10) > vu || (d.etat === "pire" && String(d.majA ?? "").slice(0, 10) > vu));
}

/** La douleur retire-t-elle toute séance dure ? Bas du corps : toujours. Ailleurs : dès 4/10. */
export function douleurSansQualite(douleurs: readonly DouleurLue[]): boolean {
  return douleurs.some((d) => (basDuCorps(d) && !COURBATURE.test(d.zone.trim())) || (niveauDe(d) ?? 0) >= 4);
}

/** Le régime d'UNE douleur, ou `null` si elle ne change pas la course. */
function regimeDe(d: DouleurLue): RegimeDouleur | null {
  const n = niveauDe(d), pire = d.etat === "pire";
  if (!basDuCorps(d)) return (n ?? 0) >= 6 ? "arret" : null;
  if (COURBATURE.test(d.zone.trim())) return "legere";
  // « Ça va mieux » ouvre les essais, après sept jours sans courir (`gardeDouleur`) ; ce n'est jamais « c'est passé ».
  if (pire || (n ?? 0) >= 6 || (n != null && n >= 4 && zoneSansTenue(d.zone))) return d.etat === "mieux" ? "essais" : "arret";
  return n != null && n <= 3 ? "legere" : "essais";
}

const RANG: Record<RegimeDouleur, number> = { legere: 0, essais: 1, arret: 2 };

/**
 * La garde qui s'applique, la plus stricte des douleurs actives. Comptée depuis le jour DÉCLARÉ, jamais depuis
 * aujourd'hui : le plan se refait chaque matin, et « trois jours sans courir » n'aurait jamais fini.
 * `sorties` : les jours courus (AAAA-MM-JJ), pour savoir combien d'essais sont faits.
 */
export function gardeDouleur(douleurs: readonly DouleurLue[], sorties: readonly string[]): GardeDouleur | null {
  let pireGarde: GardeDouleur | null = null;
  for (const d of douleurs) {
    const regime = regimeDe(d), debut = String(d.date).slice(0, 10);
    if (!regime || !/^\d{4}-\d{2}-\d{2}$/.test(debut)) continue;
    // « Ça va mieux » : les essais peuvent commencer le lendemain. Eux-mêmes se font sous condition.
    const maj = /^\d{4}-\d{2}-\d{2}/.test(String(d.majA ?? "")) ? String(d.majA).slice(0, 10) : null;
    // La même gêne légère redite sans monter continue : elle ne rouvre pas les jours sans courir. Redite chaque semaine, elle faisait tomber 56 km à 12.
    const depuis = regime !== "legere" ? debut : douleurs.filter((x) => x.zone === d.zone && regimeDe(x) === "legere" && (niveauDe(x) ?? 0) >= (niveauDe(d) ?? 0))
      .map((x) => String(x.date).slice(0, 10)).filter((x) => /^\d{4}-\d{2}-\d{2}$/.test(x)).reduce((a, b) => (b < a ? b : a), debut);
    const n = niveauDe(d) ?? 0, severe = n >= 6 || (n >= 4 && zoneSansTenue(d.zone));
    const courbature = regime === "legere" && COURBATURE.test(d.zone.trim());
    // À 1 ou 2/10, la règle d'arrêt suffit : perdre la moitié de sa semaine pour une gêne à peine sentie n'est pas de la prudence.
    const tolere = courbature || (regime === "legere" && n <= 2);
    const plein = plus(depuis, severe ? JOURS_SANS_DUR_DOULEUR : regime === "legere" ? (tolere ? -1 : JOURS_SANS_COURIR_GENE) : JOURS_SANS_COURIR_DOULEUR);
    const sansCourirJusquAu = !severe && d.etat === "mieux" && maj && maj < plein ? maj : plein;
    const g: GardeDouleur = {
      regime, zone: d.zone, niveau: niveauDe(d), jambe: jambe(d), os: zoneSansTenue(d.zone), pire: d.etat === "pire",
      ...(tolere ? { toleree: true } : {}), sansCourirJusquAu, sansDurJusquAu: plus(depuis, JOURS_SANS_DUR_DOULEUR),
      essaisFaits: new Set(sorties.map((s) => s.slice(0, 10)).filter((s) => s > sansCourirJusquAu)).size,
    };
    if (!pireGarde || RANG[g.regime] > RANG[pireGarde.regime] || (g.regime === pireGarde.regime && g.sansCourirJusquAu > pireGarde.sansCourirJusquAu)) pireGarde = g;
  }
  return pireGarde;
}

// ── APRÈS UNE COURSE ─────────────────────────────────────────────────────────

/** 100 m de montée pèsent un kilomètre de plat : la distance d'effort d'un trail. */
export const kmEffort = (km: number, dplus?: number | null) => km + Math.max(0, dplus ?? 0) / 100;

/** Jours sans courir du tout après une course (distance d'effort). */
export function joursReposApresCourse(km: number): number {
  if (!(km > 0)) return 0;
  return km >= 60 ? 6 : km >= 30 ? 4 : km >= 15 ? 3 : km >= 8 ? 2 : 1;
}

/** Durée maximale d'une sortie le `j`-ième jour après la course (min), ou `null` : aucune borne de plus. */
export function dureeMaxApresCourse(km: number, j: number): number | null {
  if (km >= 30) return j <= 7 ? 25 : j <= 14 ? 45 : null;
  if (km >= 15) return j <= 7 ? 35 : null;
  return null;
}
/** Jours pendant lesquels deux sorties ne se suivent pas. */
export const joursEspaces = (km: number) => (km >= 30 ? 10 : km >= 15 ? 7 : 0);

export type CourseCourue = { date: string; km: number; nom: string };

// ── LE CONTRÔLE ──────────────────────────────────────────────────────────────

export type GardesSemaine = {
  douleur?: GardeDouleur | null;
  /** La dernière course courue, encore dans sa récupération. Celles de la semaine à venir se lisent sur le plan. */
  course?: CourseCourue | null;
  /** Nuits ET VFC mauvaises ensemble. */
  doubleSignal?: boolean;
  /** Dénivelé positif de la course visée (m), s'il est connu au catalogue. */
  dplusObjectif?: number | null;
  /** La course visée, quand elle est assez proche pour que la douleur la concerne. */
  objectif?: string | null;
};

export type ContexteGardes = {
  aujourdhui: string;
  allureFacile: string | null;
  /** Jours courus récemment, aujourd'hui compris (AAAA-MM-JJ). */
  sortiesRecentes: readonly string[];
  /** Les jours où il peut courir (0 = dimanche). Absent = tous. */
  joursDispo?: readonly number[];
  /** Sorties par semaine demandées : les essais n'en ajoutent jamais. */
  sorties: number;
  /** Le programme marche-course d'un débutant complet : ses propres séances, plus douces que nos essais, restent. */
  marcheCourse: boolean;
  /** Distance d'effort de la course du plan à cette date, si elle est connue. */
  kmCourseLe: (date: string) => { km: number; nom: string } | null;
};

const texteDe = (j: PlanDay, l: Lang): PlanDayText => l === "fr" ? { title: j.title, detail: j.detail, why: j.why, tags: j.tags }
  : j.i18n?.[l] ?? { title: j.title, detail: j.detail, why: j.why, tags: j.tags };
const reecrire = (j: PlanDay, type: string, texte: (l: Lang) => PlanDayText): PlanDay => ({
  ...j, type, ...texte("fr"), i18n: Object.fromEntries(AUTRES.map((l) => [l, texte(l)])) as Partial<Record<Lang, PlanDayText>>,
});
const estCourse = (j: PlanDay) => !PAS_COURSE.has(j.type);

export function appliquerGardes(plan: readonly PlanDay[], g: GardesSemaine, c: ContexteGardes): PlanDay[] {
  let s = [...plan];
  if (g.doubleSignal) s = gardeFatigue(s, c);
  s = gardeApresCourse(s, g, c);
  if (g.douleur && g.douleur.regime !== "legere") {
    // Un essai de reprise ne prend jamais un jour que la course ou la fatigue mettent au repos : un genou douloureux faisait courir deux jours
    // après un marathon, plus tôt que sans douleur (relecture du 26/12/2026).
    const courses = coursesDe(s, g, c), auRepos = (d: string) => courses.some((x) => x.date < d && d <= plus(x.date, joursReposApresCourse(x.km)))
      || (!!g.doubleSignal && d === c.aujourdhui && c.sortiesRecentes.some((x) => { const v = x.slice(0, 10); return v < d && v >= plus(d, -2); }));
    s = gardeDeLaDouleur(s, g.douleur, c, auRepos);
  }
  if (g.douleur?.regime === "legere") s = gardeGeneLegere(s, g.douleur, c);
  // Avec une douleur, le coureur pense à sa course : le premier jour en parle, sans rien promettre (juges du 26/12/2026).
  if (g.douleur && g.objectif && !s.some((j) => j.type === "Course")) { const i = s.findIndex((j) => j.type !== "Renfo"); if (i >= 0) s = s.map((j, k) => (k === i ? derriere(j, (l) => GARDES_T[l].courseSuite(g.objectif!)) : j)); }
  // La condition des jours suivants se pose en dernier : la garde d'après-course réécrit le « pourquoi » et l'effaçait (crash-test du 26/12/2026).
  if (g.doubleSignal) s = s.map((j) => j.date !== c.aujourdhui && estCourse(j) && !/^(Course|Marche\/course)$/.test(j.type) ? devant(j, (l) => GARDES_T[l].fatigueSuite) : j);
  // Une sortie retirée ou raccourcie : le total annoncé (« ta semaine vise 44 km ») ne vaut plus, il disparaît (34 km posés, relevé par deux juges).
  const courses = (x: readonly PlanDay[]) => x.filter(estCourse).map((j) => `${j.date} ${j.type} ${j.detail}`).join("|");
  if (courses(plan) !== courses(s)) s = s.map(sansTotal);
  return uneEntreeParCreneau(s);
}

/** Le « pourquoi » d'un footing, sans le total de la semaine. */
const sansTotal = (j: PlanDay) => !estCourse(j) ? j : reecrire(j, j.type, (l) => {
  const t = texteDe(j, l), [avant, apres] = PLAN_T[l].enduranceWhy("@@").split("@@"), i = t.why.indexOf(avant), k = i < 0 ? -1 : t.why.indexOf(apres, i + avant.length);
  return k < 0 ? t : { ...t, why: t.why.slice(0, i) + PLAN_T[l].enduranceWhy(null) + t.why.slice(k + apres.length) };
});

/** Un jour vidé de sa course ne garde pas un « Repos » à côté d'un renforcement, ni deux « Repos ». */
function uneEntreeParCreneau(s: PlanDay[]): PlanDay[] {
  const out: PlanDay[] = [];
  for (const j of s) {
    const meme = s.filter((x) => x.date === j.date);
    if (j.type === "Repos" && meme.length > 1) {
      if (meme.some((x) => x.type !== "Repos") || meme[0] !== j) continue;
    }
    const restent = meme.filter((x) => x.type !== "Repos").length;
    if (j.moment && restent <= 1) { const { moment: _seul, ...seul } = j; void _seul; out.push(seul); } else out.push(j);
  }
  return out;
}

/** Le renvoi vers un professionnel que portait le jour (`orienterDouleur`, semaine sans renforcement) ne part pas avec sa course. */
const avecOrientation = (j: PlanDay, l: Lang, why: string) => {
  const o = PLAN_T[l].douleurOrientation;
  return !texteDe(j, l).why.includes(o) || why.includes(GARDES_T[l].avis) ? why : `${why.replace(GARDES_T[l].siDure, "").trimEnd()}${o}`;
};
const repos = (j: PlanDay, titre: (l: Lang) => string, detail: (l: Lang) => string, why: (l: Lang) => string) =>
  reecrire(j, "Repos", (l) => ({ title: titre(l), detail: detail(l), why: avecOrientation(j, l, why(l)), tags: [PLAN_T[l].tags["Repos"]] }));

/** Un footing très facile de `total` minutes au plus. */
const court = (j: PlanDay, total: number, why: (l: Lang) => string) => {
  const corps = Math.max(5, total - 10);
  return reecrire(j, "Récup", (l) => ({ title: GARDES_T[l].courtTitre, detail: PLAN_T[l].recupDetail(5, 5, corps), why: why(l),
    tags: [PLAN_T[l].tags["Récup"], PLAN_T[l].tags["Z1"], `${corps + 10} min`] }));
};

/** Jamais plus longue que la séance qu'elle remplace : 3 km d'une débutante devenaient « 30 minutes » (relecture du 26/12/2026).
 *  Séance dure : sa durée lue est celle de l'échauffement, elle ne compte pas. Allure inconnue : 6 minutes au kilomètre, une borne et non une mesure. */
const auPlus = (j: PlanDay, max: number, c: ContexteGardes) => {
  if (/^(VMA|Seuil|Spécifique|Côtes|Test)$/.test(j.type)) return max;
  const km = Number((j.tags ?? []).map((t) => /^([\d.,]+) km$/.exec(t)?.[1]).find(Boolean)?.replace(",", ".")), d = dureeSeance(j, c.allureFacile) ?? (km > 0 ? km * 6 : null);
  return d == null ? max : Math.max(15, Math.min(max, Math.round(d)));
};

/** Une phrase devant le « pourquoi », une seule fois : la garde se réapplique. */
const devant = (j: PlanDay, phrase: (l: Lang) => string) => reecrire(j, j.type, (l) => { const t = texteDe(j, l); return t.why.includes(phrase(l)) ? t : { ...t, why: `${phrase(l)} ${t.why}` }; });

/** La même, derrière. */
const derriere = (j: PlanDay, phrase: (l: Lang) => string) => reecrire(j, j.type, (l) => { const t = texteDe(j, l); return t.why.includes(phrase(l)) ? t : { ...t, why: `${t.why} ${phrase(l)}` }; });

/**
 * Jamais deux jours de course de suite. Le second devient un repos, sauf si c'est la sortie longue : alors c'est la veille, tant qu'elle
 * n'est pas déjà courue. Une course ne bouge jamais. Réappliquée, la règle ne trouve plus rien à retirer.
 */
function unJourSurDeux(s: PlanDay[], c: ContexteGardes, why: (l: Lang) => string, jusqua = "9999"): PlanDay[] {
  const jours = [...new Set(s.map((j) => j.date))].sort(), courus = new Set(c.sortiesRecentes.map((x) => x.slice(0, 10)));
  const court = (d: string) => s.filter((j) => j.date === d && estCourse(j)), retires = new Set<string>();
  const pris = (d: string) => courus.has(d) || (court(d).length > 0 && !retires.has(d));
  for (const d of jours) {
    const veille = plus(d, -1); if (d > jusqua || !court(d).length || courus.has(d) || !pris(veille)) continue;
    const fixe = (x: string) => court(x).some((j) => j.type === "Course"), longue = court(d).some((j) => j.type === "Sortie longue");
    if ((longue || fixe(d)) && !courus.has(veille) && !fixe(veille)) retires.add(veille); else if (!fixe(d)) retires.add(d);
  }
  return s.map((j) => (retires.has(j.date) && estCourse(j) ? repos(j, (l) => PLAN_T[l].reposTitre, (l) => PLAN_T[l].reposFinalDetail, why) : j));
}

/** L'avertissement du jour de la course. Il REMPLACE l'orientation générale : les deux ne tenaient pas dans le texte gardé. */
const avantCourse = (j: PlanDay, phrase: (l: Lang) => string) => reecrire(j, "Course", (l) => {
  const t = texteDe(j, l), m = phrase(l); return { ...t, why: t.why.includes(m) ? t.why : `${t.why.replace(PLAN_T[l].douleurOrientation, "")} ${m}` };
});

/** Un jour sur deux pendant les sept premiers jours seulement : au-delà, une gêne ancienne faisait fondre le volume semaine après semaine (`retour-volume`).
 *  3 sur 10 : on court dès le surlendemain, avec une règle d'arrêt ; le renforcement perd ses sauts et sa charge (second duel, 26/12/2026). */
function gardeGeneLegere(s: PlanDay[], g: GardeDouleur, c: ContexteGardes): PlanDay[] {
  const espace = g.toleree ? s : unJourSurDeux(s.map((j) => (estCourse(j) && j.type !== "Course" && j.date <= g.sansCourirJusquAu
    ? repos(j, (l) => GARDES_T[l].sansCourseTitre, (l) => GARDES_T[l].sansCourseDetail, (l) => `${GARDES_T[l].douleur(g.zone, g.niveau)} ${GARDES_T[l].geneRepos} ${GARDES_T[l].siDure}`) : j)), c, (l) => GARDES_T[l].geneEspace, g.sansDurJusquAu);
  // Une gêne qui dure plus de sept jours : le renvoi vers un professionnel se lit aussi sur la première sortie, pas seulement sur le renforcement.
  const premiere = c.aujourdhui > g.sansDurJusquAu ? espace.find((j) => estCourse(j) && j.type !== "Course") : undefined;
  return espace.map((j) => j.type === "Course" ? avantCourse(j, g.toleree ? (l) => GARDES_T[l].gene : (l) => GARDES_T[l].courseDouleur)
    : j === premiere ? devant(devant(j, (l) => GARDES_T[l].siDure), (l) => GARDES_T[l].gene) : j.type === "Renfo" ? reecrire(j, "Renfo", (l) => ({ ...texteDe(j, l), detail: PLAN_T[l].renfoSansSaut + PLAN_T[l].renfoDouleur }))
    : estCourse(j) ? devant(j, (l) => GARDES_T[l].gene) : j);
}

// ── La fatigue ──
/** Une sortie de plus, le temps que les nuits et la VFC remontent. */
const COURTE_FATIGUE_MIN = 30;
/**
 * Aujourd'hui : repos s'il a couru hier ou avant-hier (les quatre juges du 26/12/2026 ont refusé même trente minutes), sinon une sortie courte.
 * ⚠️ Compté depuis ce qui a été COURU : « repos aujourd'hui », refait chaque matin, ne finissait jamais. Quatorze matins sans une seule sortie
 * chez un coureur aux nuits durablement courtes, alors que chaque plan en promettait une pour le lendemain (@HeadCoach).
 */
const gardeFatigue = (s: PlanDay[], c: ContexteGardes) => premiereCourte(unJourSurDeux(s.map((j) => {
  if (j.type === "Renfo") return j.date === c.aujourdhui ? calmeFatigue(j) : reecrire(j, "Renfo", (l) => ({ ...texteDe(j, l), detail: PLAN_T[l].renfoSansSaut }));
  if (j.date !== c.aujourdhui || !estCourse(j) || j.type === "Course") return j;
  if (c.sortiesRecentes.some((x) => { const d = x.slice(0, 10); return d < j.date && d >= plus(j.date, -2); })) return calmeFatigue(j);
  const d = dureeSeance(j, c.allureFacile);
  return j.type === "Marche/course" || (j.type === "Récup" && d != null && d <= COURTE_FATIGUE_MIN) ? j : court(j, auPlus(j, COURTE_FATIGUE_MIN, c), (l) => GARDES_T[l].fatiguePremiere);
}), c, (l) => GARDES_T[l].fatigueEspace), c);
/** La première sortie qui suit reste courte : onze kilomètres d'un bloc n'étaient pas un retour. */
function premiereCourte(s: PlanDay[], c: ContexteGardes): PlanDay[] {
  const i = s.findIndex((j) => j.date > c.aujourdhui && estCourse(j) && j.type !== "Marche/course"); if (i < 0 || s[i].type === "Course") return s;
  const d = dureeSeance(s[i], c.allureFacile);
  return d != null && d <= PREMIERE_APRES_FATIGUE_MIN ? s : s.map((j, k) => (k === i ? court(j, auPlus(j, PREMIERE_APRES_FATIGUE_MIN, c), (l) => GARDES_T[l].fatiguePremiere) : j));
}
const calmeFatigue = (j: PlanDay) => repos(j, (l) => PLAN_T[l].reposTitre, (l) => PLAN_T[l].reposFinalDetail, (l) => GARDES_T[l].fatigueRepos);

// ── Les jours qui suivent une course ──
/** La course déjà courue, puis celles que le plan porte. */
const coursesDe = (s: readonly PlanDay[], g: GardesSemaine, c: ContexteGardes): CourseCourue[] =>
  [...(g.course ? [g.course] : []), ...s.flatMap((j) => { const k = j.type === "Course" ? c.kmCourseLe(j.date) : null; return k ? [{ date: j.date, ...k }] : []; })];
function gardeApresCourse(s: PlanDay[], g: GardesSemaine, c: ContexteGardes): PlanDay[] {
  const courses = coursesDe(s, g, c);
  if (!courses.length) return s;
  const courus = new Set(c.sortiesRecentes.map((x) => x.slice(0, 10)));
  return s.map((j) => {
    if (!estCourse(j) || j.type === "Course") return j;
    // La course la plus récente avant ce jour.
    const co = courses.filter((x) => x.date < j.date).sort((a, b) => b.date.localeCompare(a.date))[0];
    if (!co) return j;
    const n = Math.round((Date.parse(`${j.date}T12:00:00Z`) - Date.parse(`${co.date}T12:00:00Z`)) / 86400000);
    const sans = joursReposApresCourse(co.km);
    if (n <= sans) return repos(j, (l) => GARDES_T[l].apresCourseTitre, (l) => GARDES_T[l].apresCourseDetail, (l) => GARDES_T[l].apresCourseWhy(co.nom, sans));
    if (n <= joursEspaces(co.km) && courus.has(plus(j.date, -1)))
      return repos(j, (l) => PLAN_T[l].reposTitre, (l) => PLAN_T[l].reposFinalDetail, (l) => GARDES_T[l].espaceWhy(co.nom));
    courus.add(j.date);
    const max = dureeMaxApresCourse(co.km, n), d = dureeSeance(j, c.allureFacile);
    if (max == null || j.type === "Marche/course") return j;
    // Une durée illisible (allure inconnue) se borne aussi : après un marathon, on ne suppose pas qu'elle est courte.
    // Une séance dure ne passe jamais pour courte : la durée lue était celle de son échauffement.
    if (d != null && d <= max && !/^(Sortie longue|VMA|Seuil|Spécifique|Test)$/.test(j.type)) return j;
    return court(j, auPlus(j, max, c), (l) => GARDES_T[l].premierWhy(co.nom));
  });
}

// ── La douleur ──
function gardeDeLaDouleur(s: PlanDay[], g: GardeDouleur, c: ContexteGardes, auRepos: (d: string) => boolean): PlanDay[] {
  const qui = (l: Lang) => GARDES_T[l].douleur(g.zone, g.niveau);
  const suite = (l: Lang) => (g.os || g.regime === "arret" ? GARDES_T[l].avis : GARDES_T[l].siDure);
  const calme = (j: PlanDay) => repos(j, (l) => GARDES_T[l].sansCourseTitre,
    (l) => g.regime === "arret" || g.os ? GARDES_T[l].sansCourseDetailStrict : GARDES_T[l].sansCourseDetail,
    (l) => `${qui(l)} ${g.regime === "arret" ? GARDES_T[l].arretWhy : GARDES_T[l].calmeWhy} ${suite(l)}`);
  const renfoHaut = (j: PlanDay) => reecrire(j, "Renfo", (l) => ({ title: PLAN_T[l].renfoTitre, detail: GARDES_T[l].renfoHaut,
    why: `${qui(l)} ${GARDES_T[l].renfoHautWhy}`, tags: [PLAN_T[l].tags["Renfo"], PLAN_T[l].tags["Prévention"]] }));

  const jours = [...new Set(s.map((j) => j.date))].sort();
  const course = jours.find((d) => s.some((j) => j.date === d && j.type === "Course")) ?? null;
  const libre = (d: string) => !c.joursDispo || c.joursDispo.includes(jourSemaine(d));
  const courus = new Set(c.sortiesRecentes.map((x) => x.slice(0, 10)));
  // Les jours d'essai se choisissent sur le CALENDRIER, jamais sur ce que le plan portait : réappliquée, la garde
  // retrouve les mêmes. Toujours un jour sans course entre deux, aucun essai les deux jours qui précèdent une course.
  const essais = new Map<string, number>();
  if (g.regime === "essais" && !c.marcheCourse) {
    let rang = g.essaisFaits;
    for (const d of jours) {
      if (d <= g.sansCourirJusquAu || !libre(d) || auRepos(d) || courus.has(d) || essais.size >= Math.max(1, Math.min(3, c.sorties))) continue;
      if (course && d >= plus(course, -2)) continue;
      const veille = plus(d, -1), demain = plus(d, 1);
      if (essais.has(veille) || courus.has(veille) || courus.has(demain)) continue;
      if (rang >= ESSAIS.length) break;
      essais.set(d, rang++);
    }
  }
  const essai = (j: PlanDay, rang: number) => {
    const [n, cours, marche] = ESSAIS[rang];
    const min = n * (cours + marche) + 2 * MARCHE_ENCADRANTE_MIN;
    return reecrire(j, "Marche/course", (l) => ({ title: GARDES_T[l].essaiTitre(rang + 1, ESSAIS.length),
      detail: `${n === 1 ? PLAN_T[l].mcContinu(cours) : PLAN_T[l].mcAlternance(n, cours, marche)} ${GARDES_T[l].essaiCondition}`,
      why: `${qui(l)} ${GARDES_T[l].essaiWhy} ${suite(l)}`, tags: [PLAN_T[l].marcheCourseTitre, `${min} min`] }));
  };

  // Qui porte l'essai du jour : ce qui n'est pas du renforcement s'il y en a, sinon le renforcement lui-même. Posé sur un jour de renforcement
  // seul, le premier essai était compté et jamais écrit : le plan commençait à « 2/3 » (relecture du 26/12/2026).
  const porteurs = new Set([...essais.keys()].map((d) => { const l = s.filter((j) => j.date === d && j.type !== "Course"); return l.find((j) => j.type !== "Renfo") ?? l[0]; }));
  let out = s.map((j) => {
    if (j.type === "Course") return avantCourse(j, (l) => GARDES_T[l].courseDouleur);
    if (porteurs.has(j)) return essai(j, essais.get(j.date)!);
    if (j.type === "Renfo") return g.jambe ? renfoHaut(j) : calme(j);
    // Une course « croisée » longue (vélo à la place de la sortie longue) attend aussi.
    if (j.type === "Repos") return j;
    if (!estCourse(j)) return calme(j);
    if (g.regime === "arret") return calme(j);
    if (j.date <= g.sansCourirJusquAu) return calme(j);
    if (c.marcheCourse && j.type === "Marche/course") {
      // La règle d'arrêt va dans le DÉTAIL, que la montre affiche : à 5/10 elle manquait, alors qu'à 2/10 elle y était (relecture du 26/12/2026).
      const m = devant(j, (l) => `${qui(l)} ${suite(l)}`);
      return reecrire(m, m.type, (l) => { const t = texteDe(m, l); return t.detail.includes(GARDES_T[l].mcCondition) ? t : { ...t, detail: `${t.detail} ${GARDES_T[l].mcCondition}` }; });
    }
    if (g.essaisFaits < ESSAIS.length) return calme(j);
    // Les trois essais sont passés, la douleur est encore active : des footings courts, jamais deux jours de suite.
    if (courus.has(plus(j.date, -1))) return calme(j);
    courus.add(j.date);
    const d = dureeSeance(j, c.allureFacile);
    return d != null && d <= 30 && j.type === "Récup" ? j : court(j, auPlus(j, 30, c), (l) => `${qui(l)} ${GARDES_T[l].apresEssaisWhy} ${suite(l)}`);
  });
  // Un essai a pu prendre la place du renforcement : il revient sur un jour sans course.
  if (g.jambe && s.some((j) => j.type === "Renfo") && !out.some((j) => j.type === "Renfo")) {
    const i = out.findIndex((j) => j.type === "Repos" && j.date > c.aujourdhui);
    if (i >= 0) out = out.map((j, k) => (k === i ? renfoHaut(j) : j));
  }
  return out;
}
