// ─────────────────────────────────────────────────────────────────────────────
//  LES CONSIGNES DU KINÉSITHÉRAPEUTE, APPLIQUÉES AU PLAN FINI — un seul point de contrôle.
//
//  Relecture du directeur scientifique (10/11/2026) : brancher les consignes sur les chemins
//  principaux (budget de qualité, sortie longue, plafond des footings) en laissait passer
//  d'autres qui produisent aussi des séances — le plancher de 25 min des footings, la
//  marche-course, la semaine de course (lignes droites, course C « à l'effort d'un seuil »),
//  les footings doublés, les variantes (lignes droites, finish progressif), le renfo avec
//  sauts — et le nombre de sorties n'était compté que sur les 7 jours À VENIR.
//
//  Ce module s'applique donc à la liste FINALE des séances, quel que soit le chemin qui les a
//  produites (`buildWeekPlan` l'appelle en dernier) :
//   · durée maximale : chaque sortie de course devient un footing très facile EN MINUTES
//     (échauffement 5 + corps + retour au calme 5 ≤ la durée), jamais plus long que la séance
//     qu'il remplace ; aucune allure n'est nécessaire (le cas « allure inconnue » est couvert) ;
//   · pas d'intensité : toute séance qui contient de la vitesse (qualité, lignes droites,
//     finish progressif, veille de course) devient ce même footing ; le renfo perd ses sauts ;
//   · nombre de sorties : compté sur 7 jours GLISSANTS, sorties déjà courues comprises ; au-delà,
//     repos ;
//   · une course A ou B n'est jamais retirée (c'est l'objectif de l'athlète) mais son « pourquoi »
//     dit de demander l'accord du kinésithérapeute ; une course C devient un footing.
//  Le texte français reste canonique : le footing réutilise `recupDetail`, que la montre lit déjà.
// ─────────────────────────────────────────────────────────────────────────────
import type { Lang } from "@/lib/i18n/translations";
import { GARDES_T } from "@/lib/coach/gardesSemaineI18n";
import { PLAN_T } from "@/lib/ai/planI18n";
import type { PlanDay, PlanDayText } from "@/lib/ai/autoPlan";
import type { ConsignesKine } from "@/lib/health/consignesKine";
import { MALAISE_T } from "@/lib/health/effortMaximal";

const LANGUES: Lang[] = ["fr", "en", "de", "es", "pt"];
const AUTRES: Lang[] = ["en", "de", "es", "pt"];

/** Ce qui n'est pas une sortie de course. */
const PAS_COURSE = new Set(["Repos", "Renfo", "Vélo", "Natation", "Croisé", "Mobilité"]);
/** Les types qui portent de l'intensité par nature. */
const TYPES_INTENSES = new Set(["VMA", "Seuil", "Spécifique", "Côtes", "Tempo", "Fartlek", "Qualité"]);

const T: Record<Lang, {
  titre: string; why: (d: string) => string; repos: (n: number, d: string) => string;
  mc: (d: string) => string; course: (d: string) => string; renfo: string; decale: (n: number, d: string) => string;
  /** La sortie retirée a pris la place du renforcement ce jour-là : le « pourquoi » le dit. */
  decaleRenfo: (n: number, d: string) => string;
}> = {
  fr: {
    titre: "Footing encadré par ton kiné",
    why: (d) => `Consignes de ton kinésithérapeute jusqu'au ${d} : une sortie courte et très facile, sans intensité.`,
    repos: (n, d) => `Consignes de ton kinésithérapeute jusqu'au ${d} : ${n} sortie${n > 1 ? "s" : ""} de course par semaine au maximum.`,
    mc: (d) => `Cette séance de marche-course dépasse la durée fixée par ton kinésithérapeute (jusqu'au ${d}) : demande-lui comment l'adapter.`,
    course: (d) => ` ⚠️ Cette course tombe pendant les consignes de ton kinésithérapeute (jusqu'au ${d}) : demande-lui son accord avant de la courir.`,
    renfo: " Consigne de ton kiné : aucun saut ni bondissement.",
    decale: (n, d) => `Consignes de ton kinésithérapeute jusqu'au ${d} : ${n} sortie${n > 1 ? "s" : ""} au plus sur 7 jours. Cette sortie a été décalée ici, en footing très facile, pour tenir cette limite.`,
    decaleRenfo: (n, d) => `Consignes de ton kinésithérapeute jusqu'au ${d} : ${n} sortie${n > 1 ? "s" : ""} au plus sur 7 jours. Cette sortie a été décalée ici, à la place du renforcement musculaire, en footing très facile, un jour où elle tenait dans cette limite.`,
  },
  en: {
    titre: "Run within your physio's limits",
    why: (d) => `Your physiotherapist's instructions until ${d}: a short, very easy run, with no intensity.`,
    repos: (n, d) => `Your physiotherapist's instructions until ${d}: ${n} run${n > 1 ? "s" : ""} per week at most.`,
    mc: (d) => `This walk-run session goes beyond the duration set by your physiotherapist (until ${d}): ask them how to adapt it.`,
    course: (d) => ` ⚠️ This race falls within your physiotherapist's instructions (until ${d}): ask for their go-ahead before running it.`,
    renfo: " Your physio's instruction: no jumps or bounds.",
    decale: (n, d) => `Your physiotherapist's instructions until ${d}: ${n} run${n > 1 ? "s" : ""} at most over 7 days. This run was moved here, as a very easy run, to stay within that limit.`,
    decaleRenfo: (n, d) => `Your physiotherapist's instructions until ${d}: ${n} run${n > 1 ? "s" : ""} at most over 7 days. This run was moved here, in place of the strength work, as a very easy run, on a day where it fit within that limit.`,
  },
  de: {
    titre: "Lauf im Rahmen deiner Physiotherapie",
    why: (d) => `Vorgaben deiner Physiotherapie bis ${d}: ein kurzer, sehr lockerer Lauf ohne Intensität.`,
    repos: (n, d) => `Vorgaben deiner Physiotherapie bis ${d}: höchstens ${n} Lauf${n > 1 ? "e" : ""} pro Woche.`,
    mc: (d) => `Diese Geh-Lauf-Einheit überschreitet die von deiner Physiotherapie festgelegte Dauer (bis ${d}): Frag nach, wie sie angepasst werden soll.`,
    course: (d) => ` ⚠️ Dieser Wettkampf fällt in die Vorgaben deiner Physiotherapie (bis ${d}): Hol dir vorher ihr Einverständnis.`,
    renfo: " Vorgabe deiner Physiotherapie: keine Sprünge.",
    decale: (n, d) => `Vorgaben deiner Physiotherapie bis ${d}: höchstens ${n} Lauf${n > 1 ? "e" : ""} in 7 Tagen. Dieser Lauf wurde hierher verschoben, als sehr lockerer Lauf, um diese Grenze einzuhalten.`,
    decaleRenfo: (n, d) => `Vorgaben deiner Physiotherapie bis ${d}: höchstens ${n} Lauf${n > 1 ? "e" : ""} in 7 Tagen. Dieser Lauf wurde hierher verschoben, anstelle der Kräftigung, als sehr lockerer Lauf, an einem Tag, an dem er in diese Grenze passte.`,
  },
  es: {
    titre: "Rodaje dentro de las indicaciones de tu fisio",
    why: (d) => `Indicaciones de tu fisioterapeuta hasta el ${d}: una salida corta y muy suave, sin intensidad.`,
    repos: (n, d) => `Indicaciones de tu fisioterapeuta hasta el ${d}: ${n} salida${n > 1 ? "s" : ""} de carrera por semana como máximo.`,
    mc: (d) => `Esta sesión de andar-correr supera la duración fijada por tu fisioterapeuta (hasta el ${d}): pregúntale cómo adaptarla.`,
    course: (d) => ` ⚠️ Esta carrera cae dentro de las indicaciones de tu fisioterapeuta (hasta el ${d}): pídele su visto bueno antes de correrla.`,
    renfo: " Indicación de tu fisio: ningún salto ni bote.",
    decale: (n, d) => `Indicaciones de tu fisioterapeuta hasta el ${d}: ${n} salida${n > 1 ? "s" : ""} como máximo en 7 días. Esta salida se ha movido aquí, como rodaje muy suave, para respetar ese límite.`,
    decaleRenfo: (n, d) => `Indicaciones de tu fisioterapeuta hasta el ${d}: ${n} salida${n > 1 ? "s" : ""} como máximo en 7 días. Esta salida se ha movido aquí, en lugar del trabajo de fuerza, como rodaje muy suave, un día en que cabía dentro de ese límite.`,
  },
  pt: {
    titre: "Corrida dentro das indicações do teu fisio",
    why: (d) => `Indicações do teu fisioterapeuta até ${d}: uma saída curta e muito fácil, sem intensidade.`,
    repos: (n, d) => `Indicações do teu fisioterapeuta até ${d}: ${n} corrida${n > 1 ? "s" : ""} por semana no máximo.`,
    mc: (d) => `Esta sessão de caminhada-corrida ultrapassa a duração fixada pelo teu fisioterapeuta (até ${d}): pergunta-lhe como adaptá-la.`,
    course: (d) => ` ⚠️ Esta prova cai dentro das indicações do teu fisioterapeuta (até ${d}): pede-lhe autorização antes de a correres.`,
    renfo: " Indicação do teu fisio: nenhum salto.",
    decale: (n, d) => `Indicações do teu fisioterapeuta até ${d}: ${n} corrida${n > 1 ? "s" : ""} no máximo em 7 dias. Esta corrida foi movida para aqui, como corrida muito fácil, para respeitar esse limite.`,
    decaleRenfo: (n, d) => `Indicações do teu fisioterapeuta até ${d}: ${n} corrida${n > 1 ? "s" : ""} no máximo em 7 dias. Esta corrida foi movida para aqui, em vez do reforço muscular, como corrida muito fácil, num dia em que cabia nesse limite.`,
  },
};

/** Le titre français d'un footing remplacé par les consignes : `allegerApresLongue` le reconnaît à lui. */
export const TITRE_KINE = T.fr.titre;
/** Le même titre dans chaque langue : les tests s'en servent pour prouver qu'il ne sort pas de l'application. */
export const TITRES_KINE: Record<Lang, string> = { fr: T.fr.titre, en: T.en.titre, de: T.de.titre, es: T.es.titre, pt: T.pt.titre };

export type ContexteConsignes = {
  consignes: ConsignesKine;
  /** Allure facile (« 4'53 »), pour estimer la durée de la séance remplacée ; `null` si inconnue. */
  allureFacile: string | null;
  /** Dates (AAAA-MM-JJ) des sorties de course déjà courues ces 6 derniers jours, une par sortie. */
  sortiesRecentes: string[];
  /** Date d'une course C de la semaine (AAAA-MM-JJ), à transformer en footing ; `null` sinon. */
  courseC: string | null;
  /** Les jours de la semaine où l'athlète peut courir (0 = dimanche, comme `Date.getDay`) : une sortie
   *  décalée pour tenir le nombre de sorties n'atterrit que sur l'un d'eux. Absent = tous. */
  joursDispo?: number[];
};


const jjmm = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
const decale = (jour: string, n: number) => { const d = new Date(`${jour}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
export const kmDeTags = (tags: readonly string[]) => {
  for (const t of tags) { const m = /^(\d+(?:,\d+)?) km$/.exec(String(t)); if (m) return Number(m[1].replace(",", ".")); }
  return null;
};
const minDeTags = (tags: readonly string[]) => {
  for (const t of tags) { const m = /^(\d+) min$/.exec(String(t)); if (m) return Number(m[1]); }
  return null;
};
const secParKm = (allure: string | null) => {
  const m = String(allure ?? "").match(/(\d+)['’:](\d{1,2})/);
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
};

/**
 * La durée (min) de la séance remplacée, dans cet ordre : la prose française (échauffement +
 * corps + retour au calme, ce que la montre reçoit), l'étiquette « N min », la distance × l'allure
 * facile. `null` si rien ne la dit.
 * Relecture du 10/11/2026 : sans distance, une récupération de 25 min devenait un footing de
 * 50 min sous une consigne de 120 min — le contrôle RALLONGEAIT la séance d'un coureur blessé.
 */
export function dureeSeance(jour: PlanDay, allureFacile: string | null): number | null {
  const lu = (re: RegExp) => { const m = re.exec(jour.detail ?? ""); return m ? Number(m[1]) : null; };
  const corps = lu(/Corps : (\d+) min/);
  if (corps != null) return (lu(/Échauffement (\d+) min/) ?? 0) + corps + (lu(/Retour au calme (\d+) min/) ?? 0);
  const min = minDeTags(jour.tags ?? []);
  if (min != null) return min;
  const km = kmDeTags(jour.tags ?? []), sec = secParKm(allureFacile);
  if (km != null && sec != null) return Math.round((km * sec) / 60);
  // « 20 min de footing… » (veille), « 20 à 30 min » (récupération d'après-course) → la plus courte.
  return lu(/(\d+)(?:\s*(?:à|-)\s*\d+)?\s*min/);
}

/**
 * Les kilomètres de course que la semaine pose VRAIMENT (une récupération en minutes compte à l'allure facile), ou `null`
 * dès qu'une séance ne se mesure pas. Avec une douleur, le plan pose de 53 à 80 % de ce qu'il vise : le calendrier
 * annonçait « volume cible ~30 km » au-dessus de 18 km de séances (22/12/2026). `kmDure` : ce que le plan compte pour une
 * séance dure (`coutQualiteKm`), qui n'affiche pas de distance.
 */
export function kmPoses(semaine: readonly PlanDay[], allureFacile: string | null, kmDure: number | null = null): number | null {
  const sec = secParKm(allureFacile);
  let total = 0;
  for (const j of semaine) {
    if (/Repos|Renfo|Vélo/i.test(j.type)) continue;
    // Le footing du matin d'un jour doublé : l'étiquette du soir compte déjà la distance des deux.
    if (j.type === "Endurance" && j.moment === "matin") continue;
    // Une séance dure sans distance ne se mesure pas : sa durée lue peut n'être que l'échauffement.
    const min = /VMA|Seuil|Spécifique|Côtes|Course|Test/.test(j.type) ? null : dureeSeance(j, allureFacile), km = kmDeTags(j.tags ?? []) ?? (min != null && sec ? (min * 60) / sec : /VMA|Seuil|Spécifique|Côtes/.test(j.type) ? kmDure : null);
    if (km == null) return null;
    total += km;
  }
  return total > 0 ? Math.round(total) : null;
}

/**
 * La cible de la semaine que l'écran annonce. Avec une douleur, ou quand la borne de `sautSortie` retient la sortie longue ou un
 * footing : ce que le plan pose, jamais plus (70 km annoncés au-dessus de 57 posés, relecture du 22/12/2026).
 */
export function cibleAffichee(semaine: readonly PlanDay[], o: { targetKm: number; douleur: boolean; retireParSautKm?: number; sortieMaxKm?: number; allureFacile: string | null; kmDure: number; /** Un départ coupe la semaine : la cible est ce que ses jours d'avant portent. */ avantDepart?: boolean; /** Une sortie longue déclarée a allégé la semaine : la cible est ce qui reste posé. */ allegee?: boolean }): number {
  // Rien de posé, ou une séance qui ne se mesure pas : 0, et la ligne disparaît. Se replier sur `targetKm` annonçait 44 km au-dessus
  // de sept jours de repos (c'est la cible de la semaine ENTIÈRE, sans le départ).
  if (o.avantDepart) return kmPoses(semaine, o.allureFacile, o.kmDure) ?? 0;
  const borne = !!o.allegee || !!o.retireParSautKm || semaine.some((j) => j.type === "Endurance" && (kmDeTags(j.tags ?? []) ?? 0) >= (o.sortieMaxKm ?? Infinity));
  if (!o.douleur && !borne) return o.targetKm;
  return Math.min(o.targetKm, kmPoses(semaine, o.allureFacile, borne ? o.kmDure : null) ?? o.targetKm);
}

/** Durée totale retenue quand rien ne dit celle de la séance remplacée : courte, jamais 40 min de corps. */
export const REPLI_TOTAL_MIN = 25;

/** Le corps (min) d'un footing qui tient dans la durée maximale et ne dépasse pas la séance remplacée. */
export function corpsFooting(dureeMaxMin: number | null, jour: PlanDay, allureFacile: string | null): number {
  const plafond = dureeMaxMin != null ? dureeMaxMin - 10 : 40;
  const avant = dureeSeance(jour, allureFacile);
  return Math.max(5, Math.min(plafond, (avant ?? REPLI_TOTAL_MIN) - 10));
}

/** Le jour réécrit dans les 5 langues. */
function reecrire(jour: PlanDay, type: string, texte: (l: Lang) => PlanDayText): PlanDay {
  return {
    ...jour, type, ...texte("fr"),
    i18n: Object.fromEntries(AUTRES.map((l) => [l, texte(l)])) as Partial<Record<Lang, PlanDayText>>,
  };
}
const texteDe = (jour: PlanDay, l: Lang): PlanDayText =>
  l === "fr" ? { title: jour.title, detail: jour.detail, why: jour.why, tags: jour.tags } : (jour.i18n?.[l] ?? { title: jour.title, detail: jour.detail, why: jour.why, tags: jour.tags });

/**
 * Applique les consignes du kinésithérapeute à la liste FINALE des séances. IDEMPOTENT : le coach
 * le réapplique après les ajustements de l'athlète (« décaler », « échanger »), qui réécrivent la
 * semaine après `buildWeekPlan` (relecture du 10/11/2026).
 */
export function appliquerConsignes(plan: readonly PlanDay[], c: ContexteConsignes): PlanDay[] {
  const { consignes } = c;
  const fin = jjmm(consignes.jusquAu);
  const footing = (jour: PlanDay) => {
    const corps = corpsFooting(consignes.dureeMaxMin, jour, c.allureFacile);
    // Déjà réécrit par ce contrôle (réapplication après les ajustements) : son « pourquoi » est gardé —
    // sinon celui d'une sortie DÉCALÉE retombait sur le texte générique (relecture, fuzz de 20 000 semaines).
    const deja = jour.title === T.fr.titre;
    return reecrire(jour, "Récup", (l) => ({
      title: T[l].titre, detail: PLAN_T[l].recupDetail(5, 5, corps), why: deja ? texteDe(jour, l).why : T[l].why(fin),
      tags: [PLAN_T[l].tags["Récup"], PLAN_T[l].tags["Z1"], `${corps + 10} min`],
    }));
  };
  const repos = (jour: PlanDay, why: (l: Lang) => string) => reecrire(jour, "Repos", (l) => ({
    title: PLAN_T[l].reposTitre, detail: PLAN_T[l].reposFinalDetail, why: why(l), tags: [PLAN_T[l].tags["Repos"]],
  }));
  const intense = (jour: PlanDay) =>
    TYPES_INTENSES.has(jour.type)
    || (jour.tags ?? []).some((t) => /^(Qualité|Progressif|Spécifique)$/.test(String(t)))
    || jour.title === PLAN_T.fr.enduranceTitreLignes || jour.title === PLAN_T.fr.enduranceTitreProg
    || jour.title === PLAN_T.fr.veilleTitre || jour.title === PLAN_T.fr.avantVeilleTitre;

  // Les consignes s'arrêtent à leur date de fin : un jour d'après n'est ni bridé ni annoncé.
  const enVigueur = (jour: PlanDay) => jour.date <= consignes.jusquAu;
  const apres: PlanDay[] = [];
  for (const jour of plan) {
    if (!enVigueur(jour)) { apres.push(jour); continue; }
    const course = !PAS_COURSE.has(jour.type);
    if (!course) {
      // Le renfo perd ses sauts quand l'intensité est interdite.
      apres.push(jour.type === "Renfo" && consignes.sansIntensite
        ? reecrire(jour, "Renfo", (l) => { const t = texteDe(jour, l); return { ...t, detail: t.detail.includes(T[l].renfo) ? t.detail : t.detail + T[l].renfo }; })
        : jour);
      continue;
    }
    if (jour.type === "Course" && jour.date !== c.courseC) {
      // Course A ou B : l'objectif de l'athlète, jamais retiré ; on dit de demander l'accord.
      apres.push(reecrire(jour, "Course", (l) => { const t = texteDe(jour, l); return { ...t, why: t.why.includes(T[l].course(fin)) ? t.why : t.why + T[l].course(fin) }; }));
      continue;
    }
    if (jour.type === "Marche/course") {
      const total = minDeTags(jour.tags ?? []);
      apres.push(consignes.dureeMaxMin != null && (total == null || total > consignes.dureeMaxMin)
        ? repos(jour, (l) => T[l].mc(fin)) : jour);
      continue;
    }
    apres.push(consignes.dureeMaxMin != null || jour.type === "Course" || (consignes.sansIntensite && intense(jour)) ? footing(jour) : jour);
  }

  // Nombre de sorties : 7 jours GLISSANTS, sorties déjà courues comprises. Une course A ou B
  // compte mais n'est jamais retirée.
  if (consignes.seancesMaxSemaine == null) return apres;
  const max = consignes.seancesMaxSemaine;
  // Les courses A et B, jamais retirées, prennent leur place AVANT les autres sorties : sinon un
  // footing posé plus tôt dans la semaine ferait dépasser la fenêtre qui contient la course.
  const gardees: string[] = [...c.sortiesRecentes,
    ...apres.filter((j) => j.type === "Course" && enVigueur(j) && !c.sortiesRecentes.includes(j.date)).map((j) => j.date)];
  // Une sortie le jour d jouxte 7 fenêtres : celles qui finissent de d à d + 6 (jusqu'à la fin des consignes).
  const tient = (d: string) => [0, 1, 2, 3, 4, 5, 6].map((k) => decale(d, k)).filter((w) => w <= consignes.jusquAu)
    .every((w) => gardees.filter((x) => x >= decale(w, -6) && x <= w).length < max);
  // ⚠️ UNE SORTIE QUI NE TIENT PAS EST DÉCALÉE, PAS SEULEMENT RETIRÉE (12/11/2026). Le moteur pose
  // les sorties sans connaître celles déjà courues : avec 2 sorties au plus et deux sorties ces
  // derniers jours, celles de la semaine tombaient toutes trop tôt et étaient toutes retirées —
  // une semaine entière sans course alors qu'une sortie redevenait possible quelques jours plus
  // tard. EN DEUX PASSES (relecture du directeur scientifique) :
  //   1. les séances du moteur sont validées À LEUR PLACE ; celles qui ne tiennent pas sont retirées ;
  //   2. chaque sortie retirée cherche, plus tard dans la semaine, un jour de repos qui n'est pas un
  //      repos PROTECTEUR (3 jours après une course, lendemain d'une séance dure ou d'une sortie
  //      longue, 48 h avant une course), de préférence sans sortie la veille ni le lendemain, où
  //      l'athlète court et où elle tient. Sinon elle reste retirée : le repos est le choix sûr.
  //   La sortie décalée devient un footing facile, jamais plus long que la séance d'origine.
  const sortie = [...apres];
  const retirees: number[] = [];
  for (let i = 0; i < sortie.length; i++) {
    const jour = sortie[i];
    if (PAS_COURSE.has(jour.type) || !enVigueur(jour) || jour.type === "Course") continue;
    // Déjà courue ce jour-là (le jour 0 est gelé dès qu'une séance est enregistrée) : la sortie
    // est dans `sortiesRecentes`, on ne la compte pas deux fois.
    if (c.sortiesRecentes.includes(jour.date)) continue;
    if (tient(jour.date)) { gardees.push(jour.date); continue; }
    retirees.push(i);
    sortie[i] = repos(jour, (l) => T[l].repos(max, fin));
  }
  const DURS = new Set([...TYPES_INTENSES, "Sortie longue", "Course"]);
  const typesLe = (d: string) => sortie.filter((x) => x.date === d).map((x) => x.type);
  const court = (d: string) => c.sortiesRecentes.includes(d) || typesLe(d).some((t) => !PAS_COURSE.has(t));
  const protecteur = (d: string) =>
    [1, 2, 3].some((k) => typesLe(decale(d, -k)).includes("Course"))   // après une course
    || typesLe(decale(d, -1)).some((t) => DURS.has(t))                 // lendemain d'une séance dure ou longue
    || [1, 2].some((k) => typesLe(decale(d, k)).includes("Course"));   // 48 h avant une course
  const candidat = (j: number, i: number) => j > i && sortie[j].type === "Repos" && enVigueur(sortie[j])
    && typesLe(sortie[j].date).length === 1
    && (!c.joursDispo || c.joursDispo.includes(new Date(`${sortie[j].date}T12:00:00Z`).getUTCDay()))
    && !protecteur(sortie[j].date) && tient(sortie[j].date);
  for (const i of retirees) {
    const origine = apres[i];
    // Une marche-course ne devient jamais un footing continu : un débutant qui ne court pas encore
    // 30 minutes recevrait de la course continue (relecture). Elle reste retirée.
    if (origine.type === "Marche/course") continue;
    const espace = (j: number) => !court(decale(sortie[j].date, -1)) && !court(decale(sortie[j].date, 1));
    let cible = sortie.findIndex((_, j) => candidat(j, i) && espace(j));
    if (cible < 0) cible = sortie.findIndex((_, j) => candidat(j, i));
    if (cible < 0) continue;
    gardees.push(sortie[cible].date);
    const decalee = footing({ ...origine, date: sortie[cible].date, confirmed: sortie[cible].confirmed });
    // Son « pourquoi » dit qu'elle a été décalée pour tenir le nombre de sorties.
    sortie[cible] = reecrire(decalee, decalee.type, (l) => ({ ...texteDe(decalee, l), why: T[l].decale(max, fin) }));
  }
  // ⚠️ UNE SEMAINE SANS AUCUNE COURSE ALORS QU'UN JOUR LA PERMET ENCORE (relecture du 20/11/2026). La seconde passe
  // ne décale une sortie que sur un jour de REPOS. Quand le seul jour où une sortie tient porte le renforcement
  // (quatre jours disponibles, trois sorties courues ces derniers jours, trois footings posés trop tôt puis retirés),
  // il ne restait plus rien : une semaine entière sans course, sous un motif qui annonçait des footings. Si le plan
  // n'a plus AUCUNE sortie, une sortie retirée prend la place du renforcement ce jour-là, aux mêmes conditions (jour
  // disponible, ni repos protecteur, et la fenêtre de sept jours tient). Une semaine qui garde une course n'est pas
  // touchée : le renforcement y reste.
  if (retirees.length && !sortie.some((j) => !PAS_COURSE.has(j.type))) {
    for (const i of retirees) {
      const origine = apres[i];
      if (origine.type === "Marche/course") continue;
      const cible = sortie.findIndex((x, j) => j > i && x.type === "Renfo" && enVigueur(x) && typesLe(x.date).length === 1
        && (!c.joursDispo || c.joursDispo.includes(new Date(`${x.date}T12:00:00Z`).getUTCDay()))
        && !protecteur(x.date) && tient(x.date));
      if (cible < 0) continue;
      gardees.push(sortie[cible].date);
      const decalee = footing({ ...origine, date: sortie[cible].date, confirmed: sortie[cible].confirmed });
      // Son « pourquoi » dit qu'elle prend la place du renforcement (suggestion du directeur scientifique, 20/11/2026) :
      // le coureur voyait disparaître sa séance de renforcement sans un mot.
      sortie[cible] = reecrire(decalee, decalee.type, (l) => ({ ...texteDe(decalee, l), why: T[l].decaleRenfo(max, fin) }));
      break;
    }
  }
  return sortie;
}

// ─────────────────────────────────────────────────────────────────────────────
//  LE QUESTIONNAIRE D'APTITUDE EN ATTENTE D'AVIS (lot 3, décision de Cyprien du 10/11/2026) :
//  AUCUNE séance d'endurance (course, vélo, natation, sport croisé) jusqu'à l'avis d'un médecin —
//  « sans intensité » ne suffisait pas (relecture du directeur scientifique : une sortie longue
//  facile garde une forte charge cardiovasculaire). Jours de repos, une marche tranquille reste
//  possible ; le renforcement reste, sans saut. La course du jour elle-même est retirée du plan.
// ─────────────────────────────────────────────────────────────────────────────
// « Ton profil OU ton questionnaire » : l'attente vient aussi d'une pathologie du profil (cardiaque, hypertension), même avec
// « Aucune » au questionnaire. « Ton questionnaire signale » attribuait à la personne une réponse qu'elle n'a pas donnée
// (relecture du 23/12/2026).
const SANS_COURSE: Record<Lang, { why: string; course: string; renfo: string }> = {
  fr: {
    why: "Ton profil ou ton questionnaire d'aptitude signale une situation à faire voir à un médecin : en attendant son avis, pas de course. Une marche tranquille reste possible.",
    course: "Course retirée de ton plan : ton profil ou ton questionnaire d'aptitude demande l'avis d'un médecin avant de la courir.",
    renfo: "20 min, renforcement DOUX en attendant l'avis d'un médecin : mobilité des hanches et des chevilles, gainage 3×30 s (planche, latéral), pont fessier 2×12, montées de mollets lentes 2×12, équilibre sur une jambe 2×30 s. Rien d'explosif : reste à un effort où tu peux parler.",
  },
  en: {
    why: "Your profile or your fitness questionnaire flags something a doctor should look at: until then, no running. A gentle walk is still fine.",
    course: "Race removed from your plan: your profile or your fitness questionnaire calls for a doctor's opinion before running it.",
    renfo: "20 min, GENTLE strength work until a doctor has seen you: hip and ankle mobility, core 3×30 s (plank, side plank), glute bridges 2×12, slow calf raises 2×12, single-leg balance 2×30 s. Nothing explosive: stay at an effort where you can talk.",
  },
  de: {
    why: "Dein Profil oder dein Fitness-Fragebogen nennt etwas, das ärztlich abgeklärt werden sollte: Bis dahin kein Laufen. Ein ruhiger Spaziergang ist möglich.",
    course: "Wettkampf aus deinem Plan entfernt: Dein Profil oder dein Fitness-Fragebogen verlangt vorher eine ärztliche Einschätzung.",
    renfo: "20 min SANFTES Krafttraining bis zur ärztlichen Einschätzung: Mobilität für Hüfte und Sprunggelenke, Rumpfstabilität 3×30 s (Unterarmstütz, Seitstütz), Glute Bridge 2×12, langsames Wadenheben 2×12, Einbeinstand 2×30 s. Nichts Explosives: bleib bei einer Belastung, bei der du sprechen kannst.",
  },
  es: {
    why: "Tu perfil o tu cuestionario de aptitud señala algo que debe ver un médico: hasta entonces, nada de correr. Un paseo tranquilo sigue siendo posible.",
    course: "Carrera retirada de tu plan: tu perfil o tu cuestionario de aptitud pide la opinión de un médico antes de correrla.",
    renfo: "20 min de fuerza SUAVE hasta que te vea un médico: movilidad de caderas y tobillos, core 3×30 s (plancha, lateral), puente de glúteos 2×12, elevaciones lentas de gemelos 2×12, equilibrio sobre una pierna 2×30 s. Nada explosivo: mantén un esfuerzo en el que puedas hablar.",
  },
  pt: {
    why: "O teu perfil ou o teu questionário de aptidão assinala algo que um médico deve ver: até lá, nada de corrida. Uma caminhada tranquila continua possível.",
    course: "Prova retirada do teu plano: o teu perfil ou o teu questionário de aptidão pede a opinião de um médico antes de a correres.",
    renfo: "20 min de reforço SUAVE até um médico te ver: mobilidade das ancas e dos tornozelos, core 3×30 s (prancha, lateral), ponte de glúteos 2×12, elevações lentas dos gémeos 2×12, equilíbrio numa perna 2×30 s. Nada explosivo: mantém um esforço em que consigas falar.",
  },
};
/** Ce qui reste sous « aucune course » : le repos, le renforcement, la mobilité. */
const GARDES_SANS_COURSE = new Set(["Repos", "Renfo", "Mobilité"]);

/** Le plan FINI quand l'avis d'un médecin est attendu : aucune séance d'endurance. Idempotent. */
export function appliquerAptitude(plan: readonly PlanDay[]): PlanDay[] {
  return plan.map((jour) => {
    // Le renfo est REMPLACÉ, pas annoté : « aucun saut » à la fin d'un texte qui prescrit des
    // bondissements, de la corde à sauter ou « 4×1 min sur un footing » ne protégeait personne
    // (relecture du directeur scientifique, 10/11/2026).
    if (jour.type === "Renfo") {
      // …en GARDANT la mise en garde « douleur » qu'un autre chemin y a mise (règle du 09/11/2026 :
      // chaque renfo dit de sauter ce qui sollicite la zone) — relecture du 10/11/2026.
      return reecrire(jour, "Renfo", (l) => {
        const avant = texteDe(jour, l).detail;
        return { ...texteDe(jour, l), detail: SANS_COURSE[l].renfo + (avant.includes(PLAN_T[l].renfoDouleur) || avant.includes(GARDES_T[l].renfoHaut) ? PLAN_T[l].renfoDouleur : "") };
      });
    }
    if (GARDES_SANS_COURSE.has(jour.type)) return jour;
    const course = jour.type === "Course";
    return reecrire(jour, "Repos", (l) => ({
      title: PLAN_T[l].reposTitre, detail: PLAN_T[l].reposFinalDetail,
      why: course ? SANS_COURSE[l].course : SANS_COURSE[l].why, tags: [PLAN_T[l].tags["Repos"]],
    }));
  });
}

/** Pour les tests : les langues couvertes. */
export const LANGUES_CONSIGNES = LANGUES;

/** La phrase de l'accord du kiné posée sur une course pendant ses consignes (« jusqu'au » `jusquAu`, déjà JJ/MM). */
export const phraseAccordKine = (l: Lang, jusquAu: string): string => T[l].course(jusquAu);

/**
 * Ce que l'écriture garde d'un « pourquoi » (lib/ai/autoCoach : `why.slice(0, 700)`), et la borne
 * de `composerPourquoi` (lib/ai/relectureSemaine). 640 tenait le motif du moteur (≤ 400) + le
 * conseil Premium (≤ 240). L'étiquette « Conseil rédigé par IA… » (`ETIQUETTE_IA`, ≤ 50
 * caractères, 30/11/2026) mangeait ce budget et coupait le motif : 700 loge 400 + 1 + 50 + 240.
 * Le « pourquoi » vit dans `notifications.data` (jsonb) : aucune colonne plus courte ne le
 * recoupe (vérifié le 30/11/2026).
 */
export const POURQUOI_MAX = 700;

/**
 * LONGUEUR MAXIMALE DU DÉTAIL D'UNE SÉANCE ENREGISTRÉE (`data.subtitle`, français et autres langues). Elle valait
 * 500, écrite en dur dans lib/ai/autoCoach. Or un renforcement cumule sa base, jusqu'à deux axes de foulée (« 🎯 EN
 * PLUS… »), la phrase de douleur, et EN DERNIER la consigne du kiné « aucun saut ni bondissement » : 742 caractères
 * mesurés en français le 23/12/2026. Coupé à 500, le texte perdait cette consigne (« … Consigne de ton ki »), et le
 * calendrier, qui la lit pour taire son guide d'exercices avec sauts (lib/coach/guideRenfo), le réaffichait
 * (4e relecture). 1200 laisse de la marge ; `tests/sante-questionnaire.test.ts` mesure les plans réels, dans les
 * cinq langues, et rougit si un détail approche cette borne. `notifications.data` est du jsonb : aucune colonne plus
 * courte ne le recoupe.
 */
export const DETAIL_MAX = 1200;
const echapper = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** Les motifs d'un feu rouge, séparés par les virgules HORS parenthèses : « douleur en cours (genou (7/10), en
 *  aggravation selon l'athlète) » reste entier (relecteur K, @HeadCoach, 6e tour). */
function motifsDe(s: string): string[] {
  const out: string[] = [];
  let prof = 0, debut = 0;
  for (let i = 0; i < s.length; i++) {
    if (s[i] === "(") prof++;
    else if (s[i] === ")") prof = Math.max(0, prof - 1);
    else if (s[i] === "," && s[i + 1] === " " && prof === 0) { out.push(s.slice(debut, i)); debut = i + 2; }
  }
  out.push(s.slice(debut));
  return out.map((x) => x.trim()).filter(Boolean);
}
/** Un gabarit de texte à un trou (`f("§")`) devenu motif, le trou capturé : « … (jusqu'au §) … » → /… \(jusqu'au (.*?)\) …/. */
const motifDe = (f: (x: string) => string) => new RegExp(echapper(f("§").trim()).replace("§", "(.*?)"));

/**
 * Le « pourquoi » de la course d'un jour de malaise, COMPOSÉ par priorité pour que chaque phrase de sécurité tienne
 * dans ce que l'écriture garde (`POURQUOI_MAX`) : le conseil de ne pas prendre le départ, l'accord du kiné, l'effort
 * contrôlé (« seul ton médecin peut lever cette limite »), l'orientation douleur (« … consulte un médecin ou un
 * masseur-kinésithérapeute ») — ces quatre-là tiennent toujours, préambule du conseil raccourci (décision de Cyprien,
 * 23/11/2026) —, puis le feu rouge (entier, ou réduit à ses motifs, ou à son premier : le conseil dit déjà de ne pas
 * prendre le départ),
 * puis le reste s'il y a la place (relecteur I et @HeadCoach, 5e tour : placé en tête, le conseil poussait l'accord du
 * kiné hors de la coupe). Idempotent.
 */
export function pourquoiCourseMalaise(why: string, l: Lang): string {
  const conseil = MALAISE_T[l].course.trim();
  let reste = why.split(conseil).join(" ");
  const prendre = (re: RegExp): RegExpMatchArray | null => {
    const m = reste.match(re);
    if (m) reste = reste.replace(m[0], " ");
    return m;
  };
  const kine = prendre(motifDe(T[l].course));
  const controle = prendre(new RegExp(echapper(PLAN_T[l].courseWhyControle)));
  const douleur = prendre(new RegExp(echapper(PLAN_T[l].douleurOrientation.trim())));
  // L'avis à demander avant le départ d'une course, quand une douleur est en cours (`gardesSemaine`) : jamais coupé.
  const depart = prendre(new RegExp(echapper(GARDES_T[l].courseDouleur)));
  const feu = prendre(motifDe(PLAN_T[l].courseFeuRouge));
  // Le feu rouge réduit à ses motifs, puis à son PREMIER motif (le second peut être long : une reprise après un arrêt).
  const avantMotif = PLAN_T[l].courseFeuRouge("§").split("§")[0].trim();
  const feuCourt = feu ? `${avantMotif} ${feu[1]}.` : null;
  const feuPremier = feu ? `${avantMotif} ${motifsDe(feu[1])[0]}.` : null;
  let out = conseil;
  // La première des formes proposées qui tient.
  const ajouter = (...formes: (string | null | undefined)[]) => {
    for (const p of formes) if (p && `${out} ${p}`.length <= POURQUOI_MAX) { out = `${out} ${p}`; return; }
  };
  ajouter(kine?.[0].trim());
  ajouter(controle?.[0]);
  ajouter(depart?.[0]);
  ajouter(douleur?.[0]);
  ajouter(feu?.[0].trim(), feuCourt, feuPremier);
  ajouter(reste.replace(/\s+/g, " ").trim());
  return out;
}

/**
 * LE MALAISE D'UN COVID LONG (bilan du matin à 4-5/5 dans les deux jours qui suivent une sortie ; catalogue santé,
 * décisions de Cyprien du 20/11/2026), sur le plan FINI — après les consignes du kiné, qui réécrivaient le jour 0 en
 * footing quand la règle vivait dans la construction de la semaine (@HeadCoach, 3e tour). Le jour 0 devient UN repos
 * (son « pourquoi » oriente vers le médecin) ; une course posée ce jour-là reste (le départ appartient au coureur)
 * et son « pourquoi » conseille de ne pas le prendre — EN TÊTE : l'écriture coupe le « pourquoi » à POURQUOI_MAX (700) caractères
 * et la relecture Premium en garde le début pour y loger son conseil ; posé en fin, il disparaissait (@HeadCoach,
 * 4e tour, comme le message de la course C écartée le 16/11/2026). Idempotent.
 */
export function appliquerMalaise(plan: readonly PlanDay[], jour: string): PlanDay[] {
  const ceJour = plan.filter((d) => d.date === jour);
  if (!ceJour.length) return [...plan];
  const courses = ceJour.filter((d) => d.type === "Course");
  const remplace: PlanDay[] = courses.length
    ? courses.map((d) => reecrire(d, "Course", (l) => ({ ...texteDe(d, l), why: pourquoiCourseMalaise(texteDe(d, l).why, l) })))
    // UNE seule entrée (un jour doublé perd son créneau : il n'y a plus qu'un repos). Elle REPORTE l'orientation douleur
    // que portait un jour remplacé (`orienterDouleur`, lib/ai/autoPlan, la pose sur le premier jour couru d'une semaine
    // sans renfo) : sinon elle disparaissait de toute la semaine (@HeadCoach, 7e tour).
    : [reecrire({ ...ceJour[0], moment: undefined }, "Repos", (l) => {
        const orientation = PLAN_T[l].douleurOrientation;
        const portee = ceJour.some((d) => texteDe(d, l).why.includes(orientation.trim()));
        return { title: PLAN_T[l].reposTitre, detail: PLAN_T[l].reposFinalDetail, why: `${MALAISE_T[l].why}${portee ? orientation : ""}`, tags: [PLAN_T[l].tags["Repos"]] };
      })];
  const i = plan.findIndex((d) => d.date === jour);
  return [...plan.slice(0, i).filter((d) => d.date !== jour), ...remplace, ...plan.slice(i).filter((d) => d.date !== jour)];
}
