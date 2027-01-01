// ─────────────────────────────────────────────────────────────────────────────
//  BUDGET DE QUALITÉ — combien de séances exigeantes cette semaine.
//
//  C'est la décision la plus lourde du coach : elle sépare une préparation d'un
//  entretien. Elle vivait au milieu des 1 500 lignes de `coachContext`, mêlée aux
//  requêtes Supabase, donc INTESTABLE autrement qu'en observant le plan produit.
//  Elle est ici, pure, et couverte par des tests.
//
//  DEUX DÉFAUTS RÉELS CORRIGÉS EN L'EXTRAYANT (relevés sur le compte de production,
//  à 72 jours d'un marathon, avec 73 km courus dans la semaine) :
//
//  1. LA MÊME FATIGUE ÉTAIT COMPTÉE DEUX FOIS. Le ratio aigu:chronique et le TSB sont
//     deux lectures de la MÊME série de charge : quand la charge récente dépasse la
//     charge de fond, le ratio monte ET le TSB plonge, mécaniquement. Chacun retirait
//     une séance de qualité. Une montée en charge — c'est-à-dire ce que fait tout
//     athlète en préparation — coûtait donc DEUX séances d'un coup. Mesuré : budget
//     structurel 2 → 0. Une seule déduction désormais, motif explicite.
//
//  2. UNE FATIGUE PASSAGÈRE POUVAIT VIDER UNE PRÉPARATION ENTIÈRE. Le plancher
//     « objectif chrono » ne s'appliquait QUE si la liste d'allègements était vide.
//     Autrement dit : au premier signal, plus aucune qualité, et tant que le signal
//     dure. Un athlète qui monte en charge dix semaines avant son marathon n'a plus
//     que des footings — et c'est précisément la période où l'allure spécifique se
//     construit. Zéro qualité pendant une préparation est une erreur d'entraînement,
//     pas une précaution. On garde donc UNE qualité, RACCOURCIE et annoncée comme
//     telle, sauf vrai signal d'alerte : douleur, VFC en baisse ET nuit dégradée
//     (double signal), interdiction médicale d'effort maximal, ou aucun historique.
//
//  Ce que ce plancher ne franchit JAMAIS : le plafond lié au passif de coureur
//  (tendons), le plafond du mode perte de poids, et le verdict de fraîcheur du JOUR
//  (qui, lui, peut encore transformer la séance du jour en repos).
// ─────────────────────────────────────────────────────────────────────────────
import { RATIO_ALLEGE, TSB_ALLEGE } from "@/lib/coach/seuilsCharge";
import type { CauseIntensite } from "@/lib/coach/causeIntensite";
import { tr, nLoc, type I18nText } from "@/lib/i18n/multi";
import { MOTIF_T } from "@/lib/coach/reasonsI18n";
import { zoneSansTenue } from "@/lib/coach/retourVolume";

export type QBLevel = "debutant" | "intermediaire" | "confirme" | "elite";
export type QBGoal = "5k" | "10k" | "semi" | "marathon" | "trail" | "ultra" | "general";

export type QualityBudgetInput = {
  level: QBLevel;
  goal: QBGoal;
  /** Libellé de phase de périodisation (« BASE… », « AFFÛTAGE… »). */
  phase: string;
  /** Aucune séance de course enregistrée → semaine d'observation. */
  noHistory: boolean;
  /** Séances de course observées sur les 28 derniers jours. `null` si on ne sait pas. */
  seancesRecentes?: number | null;
  /** Le coureur a déclaré ses kilomètres par semaine à l'inscription. */
  departDeclare?: boolean;
  /** Douleurs déclarées en cours. */
  pains: string[];
  /** VFC sous sa ligne de base. */
  hrvDown: boolean;
  /** VFC NETTEMENT au-dessus de sa base (7 j vs 7 j précédents).
   *
   *  La VFC ne servait qu'à PUNIR : une baisse coûtait une séance, une hausse ne rendait
   *  jamais rien. Le corps n'avait donc aucun moyen de contredire l'arithmétique de
   *  charge. Cas réel : VFC à +22 % sur sept jours, au plus haut de tout l'historique,
   *  sommeil correct, aucune douleur — et le plan proposait quatre jours de footing de
   *  25 min d'affilée parce que le ratio aigu:chronique était à 2,0 après trois semaines
   *  d'arrêt. L'athlète a évidemment ignoré le plan, ce qui ne protège plus personne. */
  hrvUp: boolean;
  /** La nuit DERNIÈRE est dégradée (score < 60 ou moins de 6 h). Elle ne retire rien à la semaine
   *  (21/12/2026) : elle allège la séance du jour (coachContext), et compte ici dans le double signal. */
  badNight: boolean;
  /** PLUSIEURS nuits mauvaises (dette, ou deux sur trois) : elles, retirent une séance à la semaine. */
  sommeilSemaine?: boolean;
  /** Ratio aigu:chronique et TSB — DEUX LECTURES DE LA MÊME CHARGE, cf. en-tête. */
  acr: number;
  tsb: number;
  /** Ressenti élevé sur les derniers retours. */
  rpeHigh: boolean;
  rpeAvg?: number | null;
  /** Part du temps de course passée en Z3+. */
  hardTimePct: number | null;
  /** D'où elle vient surtout (`lib/coach/causeIntensite`) : ne change que le motif, jamais la déduction. */
  causeIntensite?: CauseIntensite;
  /** Décrochage en secondes/km sur la dernière série, si supérieur au bruit. */
  fadeSec: number | null;
  /** Cette série est aussi ce qui fait passer `hardTimePct` au-dessus du seuil (`intensiteDueALaSerie`). */
  decrochageDejaCompte?: boolean;
  /** Capacité qui stagne alors que la charge monte. */
  plateau: boolean;
  /** Pathologie interdisant l'effort maximal. */
  noMaxEffort: boolean;
  /** Antécédent qui interdit toute intensité (covid long, `lib/health/effortMaximal`) : zéro qualité. */
  sansIntensite?: boolean;
  /**
   * AUCUNE SÉANCE DURE, quel que soit le plancher (26/12/2026, règles de @HeadCoach, `lib/coach/gardesSemaine`) : douleur du
   * bas du corps, ou nuits ET VFC mauvaises ensemble, ou volume trop petit pour en porter une (`petitVolume`).
   */
  sansSeanceDure?: boolean;
  /**
   * UNE SEULE NOUVEAUTÉ À LA FOIS (26/12/2026) : sous 35 km par semaine et sans séance dure depuis quatre semaines, la première
   * semaine en porte UNE. Une coureuse à 28 km de footings en recevait deux d'un coup.
   */
  premiereDure?: boolean;
  /** Années de pratique — plafonne la qualité quel que soit le cardio. */
  runYears: number | null;
  /** Plafond du mode perte de poids, s'il est actif. */
  weightLossMaxQuality: number | null;
  /** Un objectif de course est-il enregistré, et à combien de jours ? */
  hasObjective: boolean;
  daysToRace: number | null;
  isShortGoal: boolean;
  /** Récupération après une course courue (`lib/coach/apresCourse`), ou `null` : le motif,
   *  en français, et si la reprise tombe dans les sept jours du plan. Sans reprise dans la
   *  semaine, aucune qualité ; avec, une seule au plus. */
  apresCourse?: { motif: string; reprise: boolean } | null;
  /** Programme marche-course en cours (`lib/coach/marcheCourse`) : aucune qualité, quel que
   *  soit le plancher. Son motif s'affiche à part — c'est un cadre, pas un allègement. */
  marcheCourse?: boolean;
  /** Ce que le coureur a choisi de faire SANS objectif (`lib/coach/joursBloques`) : « footings » = aucune qualité,
   *  « vitesse » = une au plus. Ignoré dès qu'un objectif existe ; `null` = le coach décide. */
  sansObjectif?: "footings" | "vitesse" | null;
  /** Consignes saisies d'après le kinésithérapeute (lib/health/consignesKine) : leur motif,
   *  et si elles excluent la qualité (pas d'intensité, ou une durée maximale par sortie). */
  consignesKine?: { motif: string; sansQualite: boolean } | null;
  /** Reprise après un arrêt de 6 à 28 jours (`lib/coach/repriseArret`, `qualitePendantReprise`) :
   *  le nombre maximal de séances de qualité par semaine, 0 ou 1. Son motif s'affiche à part, comme la
   *  marche-course : c'est le cadre de la reprise, pas un allègement de plus. */
  repriseArret?: { max: 0 | 1 } | null;
};

/**
 * La nature d'un motif d'allègement. La sortie longue n'est raccourcie que par ceux qui disent une FATIGUE
 * (`coupeSortieLongue`) : trop de vitesse retire de la vitesse, pas de l'endurance (avis du directeur scientifique,
 * 21/12/2026). Raccourcir la sortie facile pour un excès de vitesse augmentait encore la part d'intensité.
 */
export type NatureAllegement = "historique" | "regularite" | "douleur" | "vfc" | "charge" | "ressenti" | "intensite" | "decrochage"
  | "plateau" | "sommeil" | "course" | "kine";

/** Les motifs de vitesse : ils retirent une séance de qualité, jamais des kilomètres faciles. */
export const MOTIFS_VITESSE: ReadonlySet<NatureAllegement> = new Set(["intensite", "decrochage"]);

/**
 * Les natures qui raccourcissent la sortie longue.
 * ⚠️ PAS « regularite » (23/12/2026) : 4 à 7 séances vues en quatre semaines limitent les séances dures à une, ce n'est pas une
 * fatigue. Un coureur à deux sorties par semaine y est en permanence : sa sortie longue perdait 15 % chaque semaine (13 km, 11, 9).
 */
export function coupeSortieLongue(natures: readonly NatureAllegement[]): NatureAllegement[] {
  return natures.filter((n) => !MOTIFS_VITESSE.has(n) && n !== "regularite");
}

export type QualityBudget = {
  /** Nombre de séances de qualité retenues pour la semaine. */
  qBudget: number;
  /** Celui que justifient niveau, objectif et phase, AVANT tout allègement : c'est lui
   *  qui doit porter la feuille de route des semaines suivantes — une fatigue de cette
   *  semaine ne dicte pas deux mois de plan. */
  structuralQBudget: number;
  /** Motifs d'allègement, en français, affichés à l'athlète ET envoyés à l'IA. */
  easeReasons: string[];
  /** La nature de chaque motif de `easeReasons`, dans le même ordre. */
  naturesAllegement: NatureAllegement[];
  /** Le passif de coureur a-t-il plafonné la qualité (message différent : limite
   *  structurelle, pas allègement passager) ? */
  expCapped: boolean;
  expCap: number | null;
  /** La séance a-t-elle été SAUVÉE par le plancher « objectif » ? Si oui elle doit être
   *  prescrite RACCOURCIE, et le plan doit dire pourquoi. */
  floored: boolean;
  /** Ce qu'on a décidé de NE PAS retenir contre l'athlète, et pourquoi. Un allègement
   *  annulé doit se dire : sinon le coach paraît ignorer une charge qu'il a bien vue. */
  notes: string[];
  /** Les mêmes notes dans les 5 langues. `notes` (français) reste la version canonique.
   *  Ces notes finissent recopiées dans le « pourquoi » d'une séance : sans traduction,
   *  un athlète espagnol lisait une explication à moitié française. */
  notesAll: I18nText[];
  /** La physiologie a-t-elle contredit l'arithmétique de charge (VFC nettement au-dessus
   *  de sa base, sommeil correct, aucune douleur) ? Le verdict de fraîcheur du jour doit
   *  en tenir compte, sinon il continue de transformer chaque journée en récupération. */
  bodySaysFresh: boolean;
};

/** Un objectif à plus de 16 semaines laisse le temps d'une vraie coupure ; en deçà,
 *  chaque semaine sans allure spécifique se paie le jour J. */
const OBJECTIVE_FLOOR_DAYS = 112;

/** Les deux motifs de RÉCUPÉRATION : coachContext les reconnaît (la sortie longue lointaine ne les compte pas). */
export const MOTIF_VFC = "VFC en baisse";
export const MOTIF_SOMMEIL = "plusieurs nuits mauvaises";

const CAUSE_FR: Record<CauseIntensite, string> = {
  footings: "footings courus trop vite", sorties: "surtout des sorties rapides", qualites: "surtout ses séances de qualité",
};

/** Part du temps en Z3+ au-delà de laquelle une séance de qualité est retirée (la cible est 20 %). */
export const SEUIL_INTENSITE_PCT = 25;

/** En dessous, on n'a pas vu l'athlète courir assez pour lui demander de l'intensité. */
export const SEANCES_AVANT_QUALITE = 4;
/** En dessous, une seule séance de qualité : la régularité n'est pas encore établie. */
export const SEANCES_QUALITE_LIBRE = 8;

export function computeQualityBudget(i: QualityBudgetInput): QualityBudget {
  let qBudget = i.level === "debutant" ? 1 : i.level === "intermediaire" ? 2 : 3;
  if (i.goal === "marathon" || i.goal === "ultra") qBudget -= 1; // le volume prime → un cran de moins
  if (i.phase.startsWith("BASE")) qBudget = Math.min(qBudget, i.level === "debutant" ? 1 : 2);
  else if (i.phase.startsWith("AFFÛTAGE")) qBudget = Math.min(qBudget, 2); // garde l'intensité, coupe le volume

  const structuralQBudget = Math.max(1, Math.min(3, qBudget));

  const easeReasons: string[] = [];
  const naturesAllegement: NatureAllegement[] = [];
  /** Un motif d'allègement et sa nature, toujours ensemble. */
  const allege = (nature: NatureAllegement, motif: string) => { easeReasons.push(motif); naturesAllegement.push(nature); };
  const r1 = (n: number) => Math.round(n * 10) / 10;
  const frNum = (n: number, d = 0) =>
    n.toLocaleString("fr-FR", { minimumFractionDigits: d, maximumFractionDigits: d }).replace("-", "−");

  // ── ATHLÈTE INCONNU : PAS DE QUALITÉ ─────────────────────────────────────────
  // Un compte neuf n'a ni historique, ni VMA, ni signal de fatigue — donc aucun motif
  // d'allègement, un verdict « vert » par défaut et un budget hérité du niveau.
  // Résultat constaté sur un profil vide : SÉANCE DE VMA DÈS LE PREMIER JOUR.
  if (i.noHistory) {
    qBudget = 0;
    allege("historique", "aucun historique d'entraînement : semaine d'observation avant toute intensité");
  }
  // ── HISTORIQUE MINCE : ON MONTE PROGRESSIVEMENT ────────────────────────────
  // `noHistory` ne couvre que le compte VIDE. Constaté sur un profil réel avec TROIS
  // séances enregistrées : le coach prescrivait déjà une séance de VMA, parce que le
  // budget découle du niveau DÉCLARÉ. Un entraîneur ne fait jamais ça — il prescrit
  // sur ce qu'il a vu, pas sur ce qu'on lui a dit. Le déclaratif reste un plafond,
  // l'observation devient le plancher.
  const vues = typeof i.seancesRecentes === "number" && Number.isFinite(i.seancesRecentes)
    ? i.seancesRecentes : null;
  if (!i.noHistory && vues != null && vues < SEANCES_QUALITE_LIBRE) {
    const plafond = vues < SEANCES_AVANT_QUALITE ? 0 : 1;
    if (qBudget > plafond) {
      qBudget = plafond;
      allege(plafond === 0 ? "historique" : "regularite", plafond === 0
        ? `seulement ${vues} séance(s) observée(s) en 4 semaines : on regarde avant d'ajouter de l'intensité`
        : `${vues} séances observées en 4 semaines : une seule séance de qualité tant que la régularité n'est pas établie`);
    }
  }
  if (i.pains.length) { qBudget -= 1; allege("douleur", "douleur signalée"); }
  if (i.hrvDown) { qBudget -= 1; allege("vfc", MOTIF_VFC); }

  // ── CHARGE : UN SEUL SIGNAL, UNE SEULE DÉDUCTION ─────────────────────────────
  // Ratio aigu:chronique et TSB décrivent le même phénomène par deux bouts. Les
  // additionner, c'est punir deux fois une montée en charge normale (cf. en-tête).
  const acrHigh = i.acr > RATIO_ALLEGE, tsbLow = i.tsb < TSB_ALLEGE;
  // ── ET LE CORPS A LE DROIT DE CONTREDIRE L'ARITHMÉTIQUE ──────────────────────
  // Le ratio aigu:chronique n'est pas une mesure de fatigue : c'est un indicateur
  // statistique de RISQUE, calculé sur une charge de fond. Après trois semaines
  // d'arrêt, cette charge de fond est effondrée — n'importe quelle reprise saine
  // affiche alors un ratio « de risque », y compris chez quelqu'un de parfaitement
  // frais. La VFC, elle, mesure vraiment l'état du système nerveux autonome.
  // Quand les deux se contredisent, on croit le corps, pas la division.
  // (Relevé : VFC +22 % sur 7 j, au plus haut de tout l'historique, sommeil ~7 h,
  // aucune douleur — et zéro qualité prescrite pendant que l'athlète courait 73 km.)
  const bodySaysFresh = i.hrvUp && !i.badNight && !i.sommeilSemaine && i.pains.length === 0;
  const notesAll: I18nText[] = [];
  if (acrHigh || tsbLow) {
    const parts = [
      acrHigh ? `ratio aigu:chronique ${frNum(r1(i.acr), 1)}` : null,
      tsbLow ? `TSB ${frNum(Math.round(i.tsb))}` : null,
    ].filter(Boolean);
    if (bodySaysFresh) {
      // On ne fait pas SEMBLANT de ne pas avoir vu la charge : on l'annonce, et on dit
      // pourquoi elle ne coûte rien cette fois.
      notesAll.push(tr((l) => MOTIF_T[l].chargeVueMaisMaintenue([
        acrHigh ? MOTIF_T[l].partRatio(nLoc(r1(i.acr), l, 1)) : null,
        tsbLow ? MOTIF_T[l].partTsb(nLoc(Math.round(i.tsb), l)) : null,
      ].filter(Boolean).join(", "))));
    } else {
      qBudget -= 1;
      allege("charge", `charge récente très supérieure à la charge de fond (${parts.join(", ")})`);
    }
  }

  if (i.rpeHigh) { qBudget -= 1; allege("ressenti", `ressenti élevé sur ses dernières séances (RPE moyen ${i.rpeAvg}/10)`); }
  // ⚠️ RETIRÉ APRÈS LE PLAFOND D'ANCIENNETÉ (avis du directeur scientifique, 21/12/2026), comme la douleur : retiré avant,
  // le plafond l'absorbait. Deux ans de pratique : 2 séances sans aucun signal, et 2 encore à 45 % du temps en Z3+.
  let coutIntensite = 0;
  const tropIntense = i.hardTimePct != null && i.hardTimePct > SEUIL_INTENSITE_PCT;
  if (tropIntense) {
    coutIntensite += 1;
    allege("intensite", `${i.hardTimePct} % du temps en Z3+ (${CAUSE_FR[i.causeIntensite ?? "footings"]})`);
  }
  // Prescrit vs réalisé : le décrochage sur la dernière série est le signal le plus
  // direct qu'on ait. Seuil à 10 s/km — en deçà c'est du bruit de mesure et de terrain.
  const faded = i.fadeSec != null && i.fadeSec >= 10;
  // ⚠️ UNE SÉANCE, UNE DÉDUCTION (21/12/2026), comme la charge plus haut : quand la part d'intensité ne dépasse le
  // seuil que par cette série, elle a déjà coûté sa séance de qualité. Le motif, lui, se dit toujours.
  if (faded) { if (!(tropIntense && i.decrochageDejaCompte)) qBudget -= 1; allege("decrochage", `décrochage de ${i.fadeSec} s/km sur sa dernière série (séance trop ambitieuse)`); }
  // PLATEAU : stagner pendant que la charge monte ne se soigne pas avec plus de charge.
  if (i.plateau) allege("plateau", "plateau de progression malgré une charge en hausse");
  if (i.sommeilSemaine) { qBudget -= 1; allege("sommeil", MOTIF_SOMMEIL); }

  // Le PASSIF plafonne la qualité : un cardio de confirmé sur des tendons de 8 mois = blessure.
  const expCap = i.runYears == null ? null : i.runYears < 1 ? 1 : i.runYears < 3 ? 2 : null;
  const expCapped = expCap != null && qBudget > expCap;
  if (expCapped) qBudget = expCap!;
  qBudget -= coutIntensite;
  qBudget = Math.max(0, Math.min(3, qBudget));

  // Le plafond « passif » reste prioritaire : il n'est jamais franchi par un plancher.
  const before = qBudget;
  const floor = (v: number) => { qBudget = Math.max(qBudget, expCap != null ? Math.min(v, expCap) : v); };
  if (!i.noHistory && !easeReasons.length && i.hasObjective && i.isShortGoal && i.level !== "debutant") floor(2);
  if (!i.noHistory && !easeReasons.length && qBudget === 0 && i.level !== "debutant") floor(1);

  // ── PLANCHER « PRÉPARATION EN COURS » ────────────────────────────────────────
  // Une échéance approche : on ne descend pas à zéro qualité sur une fatigue de charge.
  // Les vrais signaux d'alerte, eux, gardent le dernier mot.
  const alarm = i.pains.length > 0 || (i.hrvDown && (i.badNight || !!i.sommeilSemaine)) || i.noMaxEffort;
  const inPrep = i.hasObjective && i.daysToRace != null && i.daysToRace >= 0 && i.daysToRace <= OBJECTIVE_FLOOR_DAYS;
  if (inPrep && !i.noHistory && !alarm && i.level !== "debutant") floor(1);
  // MOINS DE QUATRE SÉANCES VUES : AUCUNE, planchers compris (26/12/2026). Une course à soixante jours rendait une séance dure
  // dès la première séance reçue d'une montre qu'on vient de relier.
  // Seulement qui a déclaré ses kilomètres : les autres gardent leur plan.
  if (i.departDeclare && !i.noHistory && vues != null && vues < SEANCES_AVANT_QUALITE) qBudget = 0;

  // Pathologies interdisant l'effort maximal (cardiaque, covid long, grossesse) : une séance de qualité
  // au plus — APRÈS les planchers (19/11/2026). Placé avant eux, il était écrasé par le plancher
  // « objectif court » : deux séances, dont la VMA, pour un coureur cardiaque qui vise un 10 km.
  if (i.noMaxEffort) qBudget = Math.min(qBudget, 1);
  // Et aucune pour un antécédent qui interdit toute intensité (covid long ; décision de Cyprien, 19/11/2026).
  if (i.sansIntensite) qBudget = 0;

  // Plafond « perte de poids » — appliqué APRÈS les planchers, donc jamais contournable.
  // Un athlète en obésité de classe II avec un objectif chrono déclencherait sinon le
  // plancher : du fractionné sur des articulations qui encaissent près de 300 kg par appui.
  if (i.weightLossMaxQuality != null) qBudget = Math.min(qBudget, i.weightLossMaxQuality);

  // APRÈS UNE COURSE : aucune intensité avant la reprise, puis UNE séance au plus jusqu'à la
  // fin de la récupération, quel que soit le plancher. Placé en DERNIER pour la même raison
  // que le plafond ci-dessus — un athlète frais à J+5 de son marathon déclencherait sinon
  // le plancher « jamais zéro qualité » et repartirait au fractionné. La reprise ne relève
  // rien : un budget déjà à zéro (VFC, douleur) y reste.
  if (i.apresCourse) {
    qBudget = i.apresCourse.reprise ? Math.min(qBudget, 1) : 0;
    allege("course", i.apresCourse.motif);
  }
  // MARCHE-COURSE : qui ne court pas encore 30 minutes d'affilée n'a rien à faire d'une
  // séance de VMA ou de seuil. En dernier, comme la récupération : aucun plancher ne la relève.
  if (i.marcheCourse) qBudget = 0;
  if (i.premiereDure) qBudget = Math.min(1, qBudget);
  if (i.sansSeanceDure) qBudget = 0;

  // SANS OBJECTIF, LE CHOIX DU COUREUR (21/12/2026). Après les planchers : « jamais zéro qualité » posait une VMA à
  // qui voulait seulement courir. Il ne relève rien : un budget déjà plus bas y reste.
  if (!i.hasObjective && i.sansObjectif) qBudget = Math.min(qBudget, i.sansObjectif === "footings" ? 0 : 1);

  // REPRISE APRÈS UN ARRÊT (16/11/2026) : la reprise ne bornait que le volume, et le plan
  // posait un seuil le jour même du retour après 6 à 25 jours sans courir. En dernier, comme
  // la récupération d'après-course : un coureur frais déclencherait sinon le plancher
  // « jamais zéro qualité ». Elle ne relève rien : un budget déjà plus bas y reste.
  if (i.repriseArret) qBudget = Math.min(qBudget, i.repriseArret.max);

  // CONSIGNES DU KINÉSITHÉRAPEUTE (10/11/2026) : c'est le professionnel qui fixe le cadre ;
  // aucun plancher ne le relève. Une durée maximale par sortie exclut aussi la qualité : un
  // seuil ou une VMA, échauffement et retour au calme compris, n'y tiendrait pas.
  if (i.consignesKine) {
    allege("kine", i.consignesKine.motif);
    if (i.consignesKine.sansQualite) qBudget = 0;
  }

  // ── UNE DOULEUR NE SE FOND DANS AUCUN PLAFOND ───────────────────────────────
  // La douleur retire sa séance plus haut, AVANT les plafonds : quand l'un d'eux tombe
  // ensuite plus bas que le budget, il « absorbe » la déduction et la douleur ne coûte
  // plus rien. Cas réel (09/11/2026, J+15 d'un marathon, douleur
  // signalée après la séance) : 2 séances − 1 pour la douleur = 1, puis la reprise
  // après course plafonne à 1 → séance au seuil maintenue deux jours après la douleur.
  // On compare donc au MÊME athlète sans douleur : la douleur coûte une séance de ce qui
  // lui serait permis, quel que soit le plafond qui s'applique. Sans plafond actif, rien
  // ne change (les planchers sont déjà bloqués par la douleur, plus haut).
  if (i.pains.length) {
    const sansDouleur = computeQualityBudget({ ...i, pains: [] }).qBudget;
    qBudget = Math.min(qBudget, Math.max(0, sansDouleur - 1));
    // L'OS PEUT ÊTRE EN CAUSE : AUCUNE SÉANCE DURE (22/12/2026). « Tibia » coché après une séance ne coûtait qu'une séance :
    // à trois sorties il restait un seuil, à cinq une VMA et un seuil. On court d'abord sans douleur, la vitesse
    // vient en dernier (George 2024). Mêmes zones que pour le volume.
    if (i.pains.some(zoneSansTenue)) qBudget = 0;
  }

  return {
    // Le français sort du MÊME gabarit que les autres langues : les deux ne peuvent
    // donc pas diverger au fil des retouches.
    notes: notesAll.map((n) => n.fr),
    notesAll,
    bodySaysFresh,
    qBudget,
    structuralQBudget,
    easeReasons,
    naturesAllegement,
    expCapped,
    expCap,
    // « Sauvée par le plancher » ne vaut que si un allègement était en cours : sans
    // motif d'allègement, la séance est normale et n'a aucune raison d'être raccourcie.
    floored: qBudget > before && easeReasons.length > 0,
  };
}
