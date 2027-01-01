// ─────────────────────────────────────────────────────────────────────────────
//  LES TEXTES DU PLAN — les 5 langues.
//
//  `autoPlan` écrivait chaque titre, chaque corps de séance et chaque « pourquoi »
//  en français, en dur. Un athlète allemand recevait une interface allemande… et un
//  plan d'entraînement français, c'est-à-dire la seule chose qu'il vient lire.
//
//  ⚠️ CE QUI EST CANONIQUE ET CE QUI NE L'EST PAS — la distinction qui tient tout.
//
//  `lib/watch/intervals.ts` fabrique la séance Garmin en ANALYSANT LA PROSE : il y
//  cherche « corps : » pour délimiter le corps de séance, « récup » pour la durée de
//  récupération, « seuil »/« vma »/« côte » pour la zone d'allure, « repos » pour ne
//  rien pousser, et le motif « N×DISTANCE à ALLURE ». Traduire ce texte-là casserait
//  la poussée montre EN SILENCE — `buildWorkoutDescription` renverrait null ou des
//  étapes fausses, sans la moindre erreur.
//
//  Le français produit par CE fichier reste donc la version canonique : c'est elle
//  qu'`autoPlan` met dans `detail`/`title`/`tags`, elle qui part sur la montre, elle
//  qui sert aux analyses. Les quatre autres langues sont matérialisées à côté, dans
//  `PlanDay.i18n`, et ne servent QU'À L'AFFICHAGE.
//
//  Corollaire : le français ne peut pas dériver des autres langues, puisque les cinq
//  sortent du même gabarit appelé avec les mêmes nombres.
//
//  ⚠️ VOCABULAIRE IMPOSÉ. `CalendarView.extractBody()` isole l'échauffement et le
//  retour au calme par expression régulière, dans les 5 langues :
//      échauffement → /échauff|warm[- ]?up|aufwärm|calent|aquec/
//      retour au calme → /retour au calme|cool[- ]?down|auslauf|vuelta a la calma|retorno/
//      libellé du corps → /corps|main set|hauptteil|parte principal/
//  Les traductions ci-dessous emploient EXACTEMENT ces mots : en changer un ferait
//  réapparaître l'échauffement au milieu du corps de séance affiché.
// ─────────────────────────────────────────────────────────────────────────────
import type { Lang } from "@/lib/i18n/translations";

export type TextesPlan = {
  // ── Fragments réutilisés ────────────────────────────────────────────────────
  /** « ~12 km (environ 1h02) » — la durée est absente quand l'allure est inconnue. */
  kmEtTemps: (km: string, duree: string | null) => string;
  /** Terrain vallonné : l'allure s'entend en allure ajustée au dénivelé. */
  noteGAP: string;
  noteAffutage: string;
  noteAllegee: string;
  /** « (dont 34 % venant d'un autre sport : 3 × vélo…) » */
  noteCross: (pct: number, label: string) => string;
  /** Repli quand aucun motif de fatigue précis n'est disponible. */
  motifDefaut: string;

  // ── Jour de course ──────────────────────────────────────────────────────────
  courseTitre: (course: string | null) => string;
  courseDetail: (allure: string | null) => string;
  courseWhy: (chrono: string | null) => string;
  veilleTitre: string;
  veilleDetail: string;
  /** La veille SANS lignes droites : antécédent qui interdit l'effort maximal (19/11/2026). */
  veilleDetailSansLignes: string;
  veilleWhy: string;
  avantVeilleTitre: string;
  avantVeilleDetail: string;
  /** L'avant-veille SANS les 4×30 s à l'allure de course : antécédent qui interdit l'effort maximal (19/11/2026). */
  avantVeilleDetailSansAllure: string;
  avantVeilleWhy: string;
  reposCourseTitre: string;
  reposCourseDetail: string;
  reposCourseWhy: string;
  recupCourseTitre: string;
  recupCourseDetail: string;
  recupCourseWhy: string;

  // ── Repos ───────────────────────────────────────────────────────────────────
  reposTitre: string;
  reposJourRateDetail: string;
  reposJourRateWhy: string;
  reposIndispoDetail: string;
  reposIndispoWhy: string;
  /** Jour bloqué par le coureur dans son calendrier (`lib/coach/joursBloques`). */
  reposBloqueDetail: string;
  reposBloqueWhy: string;
  /** Jour d'une absence déclarée (`lib/coach/absences`). ⚠️ « Repos » en tête du français : la montre ne pousse rien. */
  reposAbsenceDetail: string;
  reposAbsenceWhy: string;
  /** Jour 0 laissé sans course pendant la règle d'intensité d'un long arrêt : le coureur a couru hier. */
  reposEspaceDetail: string;
  reposEspaceWhy: string;
  /** Repos laissé entre deux footings pendant une reprise (`weekPlan.etaler`). */
  reposEtaleWhy: string;
  reposCompletTitre: string;
  reposCompletDetail: string;
  reposCompletWhy: string;
  reposFinalDetail: string;
  reposFinalWhy: string;

  // ── Sortie longue ───────────────────────────────────────────────────────────
  veloLongTitre: string;
  /** `duree` : le corps seul, sans l'échauffement ni le retour au calme. La montre relit la version française. */
  veloLongDetail: (echauff: number, duree: string, retour: number, notes: string) => string;
  veloLongWhy: string;

  // ── Ménager les articulations (mode perte de poids) ─────────────────────────
  // Ces textes ne portent AUCUNE allure cible : ce sont des séances pilotées à la
  // sensation et à la FC. Ils évitent aussi le motif « N × valeur » — `parseReps`
  // (lib/watch/intervals) le lirait comme des répétitions et poserait des allures
  // sur ce qui doit rester une marche.
  marcheCourseTitre: string;
  marcheCourseWhy: string;
  /** Programme marche-course des débutants complets (`lib/coach/marcheCourse`). ⚠️ Le
   *  français est lu par la montre : « N × (X min de course … / Y min de marche) » et
   *  « X min de course continue » doivent garder cette forme. */
  mcTitre: (etape: string, total: string) => string;
  mcAlternance: (reps: number, courseMin: number, marcheMin: number) => string;
  mcContinu: (min: number) => string;
  mcWhy: (etape: string, total: string) => string;
  renfoDebutant: string;
  renfoDebutantWhy: string;
  sansImpactTitre: string;
  sansImpactDetail: (duree: string) => string;
  sansImpactWhy: string;
  longSpecTitre: string;
  longSpecDetail: (echauff: number, corps: string, allureFacile: string, specKm: string, allure: string, calme: number, notes: string) => string;
  longSpecWhy: string;
  longProgTitre: string;
  longProgDetail: (echauff: number, corps: string, allureFacile: string, tiers: string, plusVite: string | null, calme: number, notes: string) => string;
  longProgWhy: string;
  longTitre: string;
  longDetail: (echauff: number, corps: string, allureFacile: string, calme: number, notes: string) => string;
  longWhyRaccourcie: (km: string, prevu: string, motif: string) => string;
  longWhy: (km: string) => string;
  /** Sortie longue d'un objectif court ramenée sous la plus longue sortie récente (lib/coach/sortieLongueCourte). */
  longPartSemaine: string;
  longPasDeSaut: string;
  longPourAllonger: string;
  /** Sortie longue arrêtée pour laisser un footing facile dans la semaine (autoPlan, garde du footing). */
  longGardeFooting: string;

  // ── Qualité ─────────────────────────────────────────────────────────────────
  qualiteTitreVMA: string;
  qualiteTitreSeuil: string;
  qualiteTitreSpecifique: string;
  /** Suffixe « (allégée) » — appliqué au titre, jamais deux fois. */
  suffixeAllegee: string;
  /** `sansLignes` : sans les lignes droites de l'échauffement (antécédent qui interdit l'effort maximal). */
  qualiteDetail: (echauff: number, corps: string, calme: number, affutage: boolean, allegee: boolean, sansLignes?: boolean) => string;
  qualiteWhySauvee: (origineCross: string) => string;
  /** Une seule séance dure gardée, raccourcie, parce que le sommeil ou la VFC le demandent. */
  qualiteWhyRecup: (motif: string) => string;
  /** Suffixe « (reprise) » : la séance qui suit une course courue (`lib/coach/apresCourse`). */
  suffixeReprise: string;
  /** Pourquoi cette séance de reprise ; le nom de la course est un nom propre. */
  qualiteWhyReprise: (course: string) => string;
  /** Journée de DOUBLE SEUIL (méthode norvégienne) : titres du matin et du soir, et pourquoi. */
  /** Course B ou C de la saison (`lib/coach/saison`) : le nom est un nom propre. */
  courseSecondaireTitre: (nom: string, priorite: string) => string;
  courseBDetail: string;
  courseBWhy: string;
  courseCDetail: string;
  /** Course A, B, C et avant-veille à EFFORT CONTRÔLÉ : antécédent qui interdit l'effort maximal
   *  (décision de Cyprien, 20/11/2026) — sans accélération ni allure chiffrée, « tu dois pouvoir parler ». */
  courseDetailControle: string;
  courseBDetailControle: string;
  courseCDetailControle: string;
  courseWhyControle: string;
  avantVeilleWhySansAllure: string;
  courseCWhy: string;
  /** Posé EN TÊTE du « pourquoi » du jour où une course C est écartée (13/11/2026, 16/11/2026). */
  courseCEcartee: (nom: string) => string;
  /** Course C écartée parce qu'elle tombe pendant la récupération de la course A (`a`, son nom s'il est connu). */
  courseCEcarteeRecup: (nom: string, a: string | null) => string;
  dsTitreMatin: string;
  dsTitreSoir: string;
  dsWhy: string;
  qualiteWhy: string;

  // ── Endurance ───────────────────────────────────────────────────────────────
  enduranceTitre: string;
  /** Titre du footing qui porte les lignes droites — il ne doit pas ressembler aux autres. */
  enduranceTitreLignes: string;
  /** Footing dont le dernier tiers est un peu plus rapide. */
  enduranceTitreProg: string;
  /** Constat quand le plan ne peut pas atteindre la cible de volume. */
  manqueVolume: (prescrit: string, cible: string, jours: string) => string;
  /** Même constat, mais quand la semaine est allégée VOLONTAIREMENT. */
  manqueVolumeAllege: (prescrit: string, cible: string) => string;
  manqueVolumeBorne: (prescrit: string, cible: string) => string;
  manqueVolumeRetour: (prescrit: string, cible: string) => string;
  footingProgressif: string;
  /** Phrase ajoutée à ce footing-là. */
  lignesDroites: string;
  enduranceDetail: (echauff: number, corps: string, allure: string, calme: number, gap: string, scinder: boolean, cycle: string) => string;
  enduranceWhyTropIntense: (pct: string) => string;
  /** Le même excès, quand il vient surtout de sorties rapides (`lib/coach/causeIntensite`). */
  enduranceWhySortiesRapides: (pct: string) => string;
  /** Et quand il vient surtout des séances de qualité du plan : on ne les reproche pas au coureur. */
  enduranceWhyQualites: (pct: string) => string;
  /** Ajouté au « pourquoi » d'une séance à allure de course quand le chrono visé est hors de portée
   *  (`lib/coach/allureTenable`) ; et, le jour J, pourquoi partir moins vite que ce chrono. */
  allureRamenee: (chrono: string) => string;
  departRamene: (chrono: string) => string;
  /** ⚠️ La CIBLE de la semaine, pas ce qui est couru : « tu es sur ~32 km cette semaine »
   *  se lisait comme un bilan, constaté le 06/11/2026 chez un coureur à 0 km en 7 jours. */
  /** `cible` : les kilomètres de la semaine, `null` si un départ la coupe (elle ne sera pas courue en entier). */
  enduranceWhy: (cible: string | null) => string;
  /** Ajouté au « pourquoi » d'un footing que la borne de reprise a raccourci (sortie habituelle d'avant l'arrêt). */
  footingBorneReprise: (km: string) => string;

  // ── Renforcement ────────────────────────────────────────────────────────────
  renfoTitre: string;
  renfoAffutage: string;
  /** Même séance légère, HORS affûtage : aucune course n'approche. Ne nomme pas la séance du jour :
   *  elle peut devenir du vélo ou de la marche-course après coup (`menagerArticulations`). */
  renfoLeger: string;
  renfoBase: (series: number) => string;
  /** Renforcement pendant la récupération d'après-course, avant la reprise de l'intensité. */
  renfoRecup: string;
  /** Renforcement sans saut (antécédent sans effort maximal, fracture de fatigue, tibia, Achille : lib/health/effortMaximal). */
  renfoSansSaut: string;
  /** Ajoutée au renforcement des débutants (marche-course) quand les sauts sont exclus : le guide d'exercices du calendrier se tait sur cette marque (lib/coach/guideRenfo). */
  aucunSaut: string;
  renfoSpecifique: (series: number) => string;
  renfoDeveloppement: (series: number, enPlus: boolean) => string;
  renfoWhy: string;
  /** Douleur active (déclarée ou signalée après une séance) : la séance le dit, rien n'est ajouté. */
  renfoDouleur: string;
  /** Douleur active dans une semaine SANS renforcement : le renvoi médical, porté par le « pourquoi » du premier jour. */
  douleurOrientation: string;
  /** Axe personnalisé, choisi sur une MESURE de l'athlète. */
  renfoAxe: Record<string, string>;

  // ── Verdict de fraîcheur du jour ────────────────────────────────────────────
  recupTitre: string;
  recupDetail: (echauff: number, calme: number, corps?: number) => string;
  recupWhyDejaDur: string;
  recupWhyRouge: (motifs: string) => string;
  allegeeDetailSuffixe: string;
  allegeeWhy: (motifs: string) => string;
  /** Le jour de la course visée, le feu rouge n'annule pas la course : il s'ajoute au pourquoi. */
  courseFeuRouge: (motifs: string) => string;

  // ── Doubles séances ─────────────────────────────────────────────────────────
  suffixeSoir: string;
  whySoir: string;
  matinTitre: string;
  matinWhy: string;

  // ── Étiquettes (les puces affichées sous chaque séance) ─────────────────────
  tags: Record<
    "Course" | "Objectif" | "Récup" | "Veille de course" | "Affûtage" | "Repos" | "Z1" | "Z2"
    | "Vélo" | "Long" | "Spécifique" | "Progressif" | "Qualité" | "Allégée" | "Endurance"
    | "Renfo" | "Prévention" | "VMA" | "Seuil" | "Soir" | "Matin", string>;
  /** « 21 km » — l'unité suit la langue, le nombre reste celui du plan. */
  tagKm: (km: string) => string;
  /**
   * Libellé AFFICHÉ du type de séance.
   *
   * `PlanDay.type` reste le français canonique — il décide de la catégorie, de la
   * couleur et de la séance poussée sur la montre. Mais le calendrier l'affichait TEL
   * QUEL : un athlète allemand lisait « SORTIE LONGUE » au-dessus d'un texte allemand.
   * Les libellés de catégorie existants (`cal.cat.*`) ne suffisent pas : « Spécifique »
   * et « Course » y retombent tous deux sur « Endurance », ce qui serait moins précis
   * qu'avant. On traduit donc le type lui-même.
   */
  types: Record<string, string>;
};

export const PLAN_T: Record<Lang, TextesPlan> = {
  fr: {
    kmEtTemps: (km, d) => (d ? `~${km} km (environ ${d})` : `~${km} km`),
    noteGAP: " ⛰️ Sur terrain vallonné, cette allure s'entend en GAP (allure ajustée au dénivelé) : en montée tu seras plus lent au chrono pour le même effort — fie-toi à la FC et au ressenti, pas au cadran.",
    noteAffutage: " ⚠️ Semaine d'AFFÛTAGE : on réduit le volume, pas l'intensité.",
    noteAllegee: " ⚠️ Semaine ALLÉGÉE : c'est maintenant que le corps assimile le travail des 3 semaines précédentes.",
    noteCross: (p, l) => ` (dont ${p} % venant d'un autre sport : ${l})`,
    motifDefaut: "semaine allégée",

    courseTitre: (c) => (c ? `🏁 ${c}` : "🏁 Jour de course"),
    courseDetail: (a) => `Échauffement 15 à 20 min progressif + 3 à 4 lignes droites, terminé 10 min avant le départ.${a ? ` Pars à ${a}/km — surtout PAS plus vite sur les 2 premiers kilomètres, c'est l'erreur qui coûte le plus cher.` : ""} Retour au calme 10 min en trottinant.`,
    courseWhy: (t) => (t ? `C'est le jour. Tout le bloc a été construit pour ce chrono de ${t}. Fais confiance à ta préparation et tiens ton allure.` : "C'est le jour. Fais confiance à ta préparation."),
    veilleTitre: "Déblocage — veille de course",
    veilleDetail: "20 min de footing très facile FC Z1 + 3 lignes droites de 80 m à l'allure de course. Rien de plus : on réveille les jambes, on ne les fatigue pas.",
    veilleDetailSansLignes: "20 min de footing très facile FC Z1, rien d'autre. On réveille les jambes, on ne les fatigue pas.",
    veilleWhy: "La forme se construit avant, pas la veille. Une séance de plus ne t'apportera rien et peut te coûter la course.",
    avantVeilleTitre: "Avant-veille de course",
    avantVeilleDetail: "30 min de footing facile FC Z1-Z2, éventuellement 4×30 s à l'allure de course pour rester tonique.",
    avantVeilleDetailSansAllure: "30 min de footing facile FC Z1-Z2, rien d'autre.",
    avantVeilleWhy: "On garde le contact avec l'allure sans entamer la fraîcheur.",
    reposCourseTitre: "Repos post-course",
    reposCourseDetail: "Repos complet. Marche, étirements doux, hydratation et alimentation soignées.",
    reposCourseWhy: "Une course, c'est un effort maximal : le corps a besoin de plusieurs jours pour réparer.",
    recupCourseTitre: "Récupération post-course",
    recupCourseDetail: "20 à 30 min de footing très facile FC Z1, ou repos si les jambes sont encore lourdes.",
    recupCourseWhy: "Reprise en douceur : compte environ un jour de récupération par tranche de 3 km courus en course.",

    reposTitre: "Repos",
    reposJourRateDetail: "Repos. Ce jour de la semaine ne te convient visiblement pas pour courir — on ne s'obstine pas, le volume est reporté ailleurs.",
    reposJourRateWhy: "Tu n'as pas couru ce jour-là les dernières fois qu'il était prévu. Un plan qu'on ne suit pas ne sert à rien : on l'adapte à ta vraie vie.",
    reposIndispoDetail: "Repos — tu as indiqué ne pas pouvoir t'entraîner ce jour-là.",
    reposIndispoWhy: "Ton plan est calé sur tes vraies disponibilités : c'est ce qui le rend tenable dans la durée.",
    reposBloqueDetail: "Repos — tu as bloqué ce jour.",
    reposBloqueWhy: "Pas de séance ce jour-là, comme tu l'as demandé. Tu peux le débloquer dans le calendrier.",
    reposAbsenceDetail: "Repos : tu es absent ce jour-là.",
    reposAbsenceWhy: "Aucune séance pendant ton absence, et rien à rattraper : ton coach a prévu le retour. Tu peux l'annuler dans le calendrier.",
    reposEspaceDetail: "Repos — tu as couru hier.",
    reposEspaceWhy: "Pendant la reprise d'un long arrêt, un jour sans course entre deux sorties : le souffle revient plus vite que la tolérance des os et des tendons à la charge.",
    reposEtaleWhy: "Pendant la reprise, des jours sans course : le souffle revient plus vite que la tolérance des os et des tendons à la charge.",
    reposCompletTitre: "Repos complet",
    reposCompletDetail: "Repos complet. Marche, étirements doux ou mobilité si tu en ressens le besoin, rien de plus.",
    reposCompletWhy: "C'est pendant le repos que l'adaptation se fait, pas pendant l'effort.",
    reposFinalDetail: "Repos. C'est le moment où le corps transforme le travail en progrès.",
    reposFinalWhy: "Ton plan tient compte du nombre de séances que tu peux réellement assurer.",

    veloLongTitre: "Sortie longue à vélo",
    veloLongDetail: (e, d, c, n) => `Échauffement ${e} min très facile → ${d} en FC Z2, allure conversationnelle, cadence souple → Retour au calme ${c} min. Pas d'allure cible : c'est du volume aérobie sans impact.${n}`,
    veloLongWhy: "Le volume aérobie de la semaine, sans les contraintes d'impact de la course.",
    marcheCourseTitre: "Marche/course",
    marcheCourseWhy: "Ton cœur encaisse déjà la course continue ; tes tendons et tes articulations, pas encore. L'alternance donne le même travail aérobie en divisant les chocs, et c'est ce qui limite le risque de périostite du deuxième mois.",
    mcTitre: (e, t) => `Marche/course · étape ${e}/${t}`,
    mcAlternance: (n, c, m) => `5 min de marche active → Corps : ${n} × (${c} min de course très facile / ${m} min de marche) → 5 min de marche pour finir. Cours assez lentement pour pouvoir parler. La marche fait partie de la séance, ce n'est pas un échec.`,
    mcContinu: (m) => `5 min de marche active → Corps : ${m} min de course continue très facile → 5 min de marche pour finir. Si tu dois marcher un moment, marche, puis repars : l'étape se refait sans regret.`,
    mcWhy: (e, t) => `Étape ${e} sur ${t} du programme marche-course : trois séances par étape, puis la course s'allonge. Le but : 30 minutes de course continue en une dizaine de semaines, en ménageant ton corps — le souffle progresse vite, les tendons et les os prennent des semaines. Une étape te semble dure ? Refais-la, rien ne presse.`,
    renfoDebutant: `20 min, POUR COMMENCER : gainage 3×20 s (sur les genoux si besoin), squats au poids du corps 3×10, fentes 2×8 par jambe, pont fessier 3×12, montées de mollets 3×12, équilibre sur une jambe 2×20 s. Le but : préparer tendons et articulations aux impacts de la course.`,
    renfoDebutantWhy: `Au début, les blessures viennent surtout des tibias, des chevilles et des genoux, qui encaissent les impacts avant d'y être prêts. Un peu de renforcement chaque semaine réduit nettement ce risque.`,
    sansImpactTitre: "Volume sans impact (vélo ou elliptique)",
    sansImpactDetail: (d) => `Environ ${d} à vélo, en elliptique ou en rameur, en FC Z2 — allure conversationnelle, aucune allure cible. Remplace le footing du jour : même temps d'effort, zéro impact au sol.`,
    sansImpactWhy: "Une part du volume passe hors course pour construire le moteur sans répéter les chocs, le temps que la charge articulaire redevienne soutenable.",
    longSpecTitre: "Sortie longue avec bloc spécifique",
    longSpecDetail: (e, c, a, s, p, k, n) => `Échauffement ${e} min progressif FC Z1→Z2 → Corps : ${c} en Z2${a}, puis ${s} km à ${p}/km SUR JAMBES FATIGUÉES → Retour au calme ${k} min FC Z1.${n}`,
    longSpecWhy: "Le bloc à allure course arrive en FIN de sortie, quand les jambes sont déjà lourdes — c'est exactement l'état dans lequel tu seras au dernier tiers de ta course. Aucune séance ne prépare mieux le jour J.",
    longProgTitre: "Sortie longue progressive",
    longProgDetail: (e, c, a, t, f, k, n) => `Échauffement ${e} min progressif FC Z1→Z2 → Corps : ${c} en Z2${a}, dont les ${t} DERNIERS kilomètres accélérés${f ? ` à ~${f}/km` : " d'un cran"} → Retour au calme ${k} min FC Z1.${n}`,
    longProgWhy: "Finir plus vite qu'on a commencé : ça t'apprend à terminer fort au lieu de subir, et ça fabrique la confiance qui décide d'une fin de course. La progression doit rester CONFORTABLE — si tu forces, c'est raté.",
    longTitre: "Sortie longue",
    longDetail: (e, c, a, k, n) => `Échauffement ${e} min progressif FC Z1→Z2 → Corps : ${c} en Z2${a}, allure conversationnelle du début à la fin → Retour au calme ${k} min FC Z1.${n}`,
    longWhyRaccourcie: (km, prev, m) => `Sortie longue RACCOURCIE à ${km} km (${prev} km prévus) : ${m}. Ce n'est pas un recul — c'est ce qui permet d'enchaîner la suite du bloc. On remonte dès que ce signal disparaît.`,
    longWhy: (km) => `C'est la séance qui construit ton endurance de fond — ${km} km, calés sur ton volume actuel. Elle doit rester facile : si tu finis cassé, elle était trop rapide.`,
    longPartSemaine: " Elle fait environ un tiers de ta semaine : elle s'allongera avec ton volume.",
    longPasDeSaut: " Sa longueur part de ta plus longue sortie des 30 derniers jours, pour ne pas l'allonger d'un coup.",
    longPourAllonger: " Si tu te sens bien, cours-la en entier : c'est ce qui permet à la suivante de s'allonger.",
    longGardeFooting: " Elle s'arrête là pour garder un footing facile dans ta semaine.",

    qualiteTitreVMA: "Séance VMA",
    qualiteTitreSeuil: "Séance au seuil",
    qualiteTitreSpecifique: "Allure spécifique objectif",
    suffixeAllegee: " (allégée)",
    suffixeReprise: " (reprise)",
    qualiteWhyReprise: (c) => `Reprise après ${c} : une seule séance de qualité cette semaine, au seuil et volontairement courte. Elle réveille le rythme sans entamer une récupération qui n'est pas finie — ni VMA ni course tant qu'elle dure. Si les jambes sont encore lourdes à l'échauffement, transforme-la en footing.`,
    courseSecondaireTitre: (n, p) => `${n} · course ${p}`,
    courseBDetail: "Course de préparation : échauffe-toi 15 min avec quelques accélérations, puis cours-la vite mais sans te mettre dans le rouge — c'est une répétition générale de ton objectif, pas l'objectif. Note tes sensations et ton allure.",
    courseBWhy: "Une course B se prépare légèrement — deux jours calmes avant, une semaine allégée — et se récupère ensuite : elle sert ton objectif sans le compromettre.",
    courseCDetail: "Course d'entraînement : échauffe-toi 15 min, puis cours-la à l'effort d'une séance au seuil, pas à fond. Retour au calme 10 min.",
    courseDetailControle: "Échauffement 10 à 15 min de footing facile. Cours-la à l'aise, sans jamais forcer : tu dois pouvoir parler par phrases courtes du début à la fin. Douleur dans la poitrine, malaise ou essoufflement anormal : arrête-toi. Retour au calme 10 min en marchant ou en trottinant.",
    courseBDetailControle: "Course de préparation, à effort contrôlé : échauffe-toi 10 à 15 min en footing facile, puis cours-la à l'aise, sans jamais forcer — tu dois pouvoir parler. Note tes sensations.",
    courseCDetailControle: "Course d'entraînement, à effort contrôlé : échauffe-toi 10 min, puis cours-la comme un footing, sans jamais forcer. Retour au calme 10 min.",
    courseWhyControle: "Avec l'antécédent déclaré dans ta santé, cette course se court à effort contrôlé, sans chrono à aller chercher : seul ton médecin peut lever cette limite.",
    avantVeilleWhySansAllure: "On réveille les jambes sans entamer la fraîcheur.",
    courseCWhy: "Une course C remplace une séance de qualité de la semaine : pas d'affûtage, on s'en sert pour s'entraîner en conditions de course.",
    courseCEcartee: (n) => `Ta course « ${n} » (C) est écartée du plan : elle tombe trop près d'une course plus importante.`,
    courseCEcarteeRecup: (n, a) => `Ta course « ${n} » (C) est écartée du plan : elle tombe pendant ta récupération${a ? ` de « ${a} »` : ""}.`,
    dsTitreMatin: "Double seuil · matin",
    dsTitreSoir: "Double seuil · soir",
    dsWhy: "Méthode norvégienne : deux séances au seuil le même jour, toutes deux SOUS le seuil — c'est le cumul qui construit le seuil, pas l'intensité. Elle se pilote normalement au lactate ; sans lactatemètre, l'erreur classique est de courir trop vite et d'en faire deux séances dures. Tiens l'allure écrite, même si tu te sens bien.",
    qualiteDetail: (e, c, k, taper, all, sl) => `Échauffement ${e} min progressif FC Z1→Z2${sl ? "" : " + 3 à 5 lignes droites de 80 m"} → Corps : ${c} → Retour au calme ${k} min FC Z1.${taper ? " ⚠️ Affûtage : la séance est déjà raccourcie. Garde l'allure, n'ajoute rien." : ""}${all ? " ⚠️ Version allégée : coupe le nombre de répétitions d'un tiers et garde l'allure. On préserve le stimulus, pas le volume." : ""}`,
    qualiteWhySauvee: (o) => `Ta charge récente est très au-dessus de ta charge de fond${o} — mais ton échéance approche et une semaine sans la moindre allure spécifique se paie le jour J. Donc : UNE séance, raccourcie, plutôt que zéro. Si les sensations ne viennent pas à l'échauffement, transforme-la en footing sans culpabiliser.`,
    qualiteWhyRecup: (m) => `Ton corps récupère mal en ce moment (${m}). On garde UNE séance dure cette semaine, raccourcie d'un tiers, plutôt que zéro. Si les sensations ne viennent pas à l'échauffement, transforme-la en footing sans culpabiliser.`,
    qualiteWhy: "La séance de qualité de ton bloc, calée sur ta VMA et ton objectif. C'est elle qui te fait progresser.",

    enduranceTitre: "Footing en endurance",
  enduranceTitreLignes: "Footing + lignes droites",
  enduranceTitreProg: "Footing progressif",
  manqueVolume: (p, c, j) => ` ⚠️ Cette semaine ne totalise que ${p} km sur les ${c} visés : avec ${j} jour(s) de course cette semaine, le reste ne rentre pas sans allonger dangereusement les sorties. Ajoute un jour, ou revois la cible à la baisse — mais ne crois pas faire ${c} km.`,
  manqueVolumeAllege: (p, c) => ` ⚠️ Cette semaine ne totalise que ${p} km sur les ${c} habituels, et c\u2019est VOULU : la fatigue du moment a fait réduire la sortie longue, et les footings suivent (ils ne dépassent jamais 85 % d\u2019une sortie longue). Ce n\u2019est pas un retard à rattraper — reprendre le volume dès que la fraîcheur revient serait la vraie erreur.`,
    manqueVolumeBorne: (p, c) => ` ⚠️ Cette semaine fait ${p} km sur les ${c} visés. Une limite de distance y contribue : aucune sortie ne dépasse d’un coup ta plus longue des 30 derniers jours. N’essaie pas de rattraper ces kilomètres.`,
    manqueVolumeRetour: (p, c) => ` ⚠️ Cette semaine fait ${p} km sur les ${c} visés. Tu es en phase de retour : les sorties s’allongent et se multiplient par étapes. N’ajoute ni jour ni kilomètres.`,
  footingProgressif: " Cours le dernier tiers un peu plus vite que le début — sans jamais forcer, juste en laissant l’allure venir. Apprendre à finir fort se travaille.",
  lignesDroites: " Termine par 5 lignes droites de 100 m en accélération progressive, récupération complète en marchant : ça entretient la vitesse sans fatiguer.",
    enduranceDetail: (e, c, a, k, g, s, cy) => `Échauffement ${e} min progressif FC Z1→Z2 → Corps : ${c} en Z2${a}, tu dois pouvoir tenir une conversation → Retour au calme ${k} min FC Z1.${g}${s ? " 💡 À ton volume, scinde en DEUX sorties dans la journée (matin + soir) plutôt qu'un seul footing interminable." : ""}${cy}`,
    enduranceWhyTropIntense: (p) => `⚠️ Tu passes ${p} % de ton temps de course en zone 3 et plus, alors que la cible est 20 %. Tes footings sont courus trop vite — c'est le frein n°1 à la progression. Ralentis jusqu'à pouvoir tenir une conversation complète : c'est censé paraître TROP facile.`,
    enduranceWhySortiesRapides: (p) => `⚠️ Tu passes ${p} % de ton temps de course en zone 3 et plus, alors que la cible est 20 %. Cela vient surtout de tes sorties rapides. Elles comptent comme des séances dures : garde la vitesse pour les séances prévues et n'en ajoute pas d'autres. Ce footing-ci reste facile, au point de pouvoir tenir une conversation.`,
    enduranceWhyQualites: (p) => `Tu passes ${p} % de ton temps de course en zone 3 et plus, pour une cible de 20 %. Cela vient surtout de tes séances de qualité, prévues au plan : n'ajoute pas d'autre sortie rapide. C'est le volume facile qui rééquilibre, donc garde ce footing lent, au point de pouvoir tenir une conversation.`,
    allureRamenee: (c) => ` Ton chrono visé (${c}) est au-dessus de ta forme actuelle : tu ne tiendrais pas encore son allure à l'entraînement. Cette séance est donc à l'allure la plus rapide que ta forme permet aujourd'hui sur cette distance. Ton objectif reste enregistré, et l'allure montera avec ta forme.`,
    departRamene: (c) => ` Ton chrono visé (${c}) demande plus que ce que tu tiens aujourd'hui sur cette distance. Pars à cette allure, plus proche de ta forme du moment : plus vite, tu risques de ralentir avant la fin. Si tu te sens bien, accélère dans le dernier tiers.`,
    enduranceWhy: (c) => c == null ? "Le socle aérobie. C'est le volume facile qui construit la forme de fond, pas les séances dures." : `Le socle aérobie. Ta semaine vise ~${c} km au total, séances comprises — c'est le volume facile qui construit la forme de fond, pas les séances dures.`,
    footingBorneReprise: (km) => ` Pendant ta reprise, aucun footing ne dépasse ta sortie habituelle d'avant l'arrêt (${km} km).`,

    renfoTitre: "Renforcement musculaire",
    renfoAffutage: `20 à 25 min, ENTRETIEN seulement : gainage 3×45 s, montées de mollets 2×15, proprioception 2×30 s par jambe. AUCUN saut, AUCUNE charge lourde ni série longue à l'approche de la course — on préserve la fraîcheur, la force est déjà acquise.`,
    renfoLeger: `20 à 25 min, version LÉGÈRE : gainage 3×45 s, montées de mollets 2×15, proprioception 2×30 s par jambe, quelques bondissements courts. Pas de charge lourde ni de série longue : c'est de l'entretien, pas une séance dure de plus.`,
    renfoBase: (s) => `35 à 45 min, FONDATIONS : gainage complet (planche, latéral, dos) ${s}×45 s, squats ${s}×12, fentes ${s}×10 par jambe, montées de mollets ${s}×15, ischios nordic curls ${s}×6 (seulement si tu en fais déjà, sinon pont fessier sur une jambe 2×8), proprioception sur une jambe ${s}×30 s. Amplitude et contrôle avant tout — c'est la phase où l'on construit le tendon.`,
    renfoSansSaut: `25 min, SANS SAUT : mobilité des hanches et des chevilles, gainage 3×30 s (planche, latéral), pont fessier 2×12, squats 2×12, montées de mollets lentes 2×12, équilibre sur une jambe 2×30 s par jambe. Aucun saut dans cette séance. Si un exercice te gêne, laisse-le de côté.`,
    aucunSaut: `Aucun saut dans cette séance.`,
    renfoRecup: `20 min, RÉCUPÉRATION : mobilité des hanches et des chevilles, gainage 3×30 s (planche, latéral), pont fessier 2×12, proprioception 2×30 s par jambe. Aucun saut ni travail excentrique (nordic curls, descentes) : les fibres abîmées par la course se réparent encore.`,
    renfoSpecifique: (s) => `30 à 35 min, FORCE UTILE À LA COURSE : squats bulgares ${s}×8 par jambe, fentes sautées ${s}×8, montées de mollets sur une jambe ${s}×12, nordic curls ${s}×6 (seulement si tu en fais déjà, sinon pont fessier sur une jambe 2×8), gainage dynamique ${s}×40 s, bondissements ${s}×10. Explosif et court : on transfère la force vers la foulée, on ne cherche plus le volume. Pas habitué aux sauts : remplace-les par des fentes marchées et des montées de mollets.`,
    renfoDeveloppement: (s, plus) => `30 à 40 min, DÉVELOPPEMENT : gainage (planche, latéral) ${s}×45 s, squats ${s}×12, fentes ${s}×10 par jambe, montées de mollets ${s}×15, ischios nordic curls ${s}×6 (seulement si tu en fais déjà, sinon pont fessier sur une jambe 2×8), proprioception sur une jambe ${s}×30 s. ${plus ? "Série supplémentaire par rapport à la semaine dernière — la surcharge vaut aussi pour le renfo." : "Charge maintenue cette semaine (assimilation)."}`,
    renfoWhy: "Le levier le mieux étudié pour limiter le risque de blessure, et un gain direct d'économie de foulée. Elle se périodise comme la course : fondations, puis force utile, puis simple entretien à l'approche du jour J.",
    douleurOrientation: " ⚠️ DOULEUR SIGNALÉE : ce plan réduit l'intensité, il ne soigne pas. Si elle persiste ou s'aggrave, consulte un médecin ou un masseur-kinésithérapeute.",
    renfoDouleur: " ⚠️ DOULEUR SIGNALÉE : saute tout exercice qui sollicite la zone douloureuse ou réveille la douleur, et n'ajoute rien. Si elle persiste ou s'aggrave, consulte un médecin ou un masseur-kinésithérapeute.",
    renfoAxe: {
      raideur: " 🎯 EN PLUS, ton ratio vertical est élevé — tu montes plus que tu n'avances : corde à sauter 3×45 s, pogos (petits rebonds cheville) 3×20, bondissements sur place 3×10. On cherche un contact au sol COURT, pas de la force.",
      cadence: " 🎯 EN PLUS, ta cadence est basse — la foulée est trop longue et le genou encaisse : 4×1 min à +5 % de cadence sur un footing (métronome ou musique), et gainage dynamique en appui 3×30 s.",
    },

    recupTitre: "Récupération",
    recupDetail: (e, k, c = 25) => `Échauffement ${e} min très doux FC Z1 → Corps : ${c} min en Z1 très facile, piloté à la FRÉQUENCE CARDIAQUE (aucune allure à tenir) → Retour au calme ${k} min FC Z1. Ou repos complet si tu le sens mieux.`,
    recupWhyDejaDur: "Tu as déjà fait une séance exigeante aujourd'hui : on ne double pas. La progression se joue à la récupération.",
    recupWhyRouge: (m) => `Aujourd'hui ton corps demande de la récupération : ${m}. Reporter une séance dure de 24 h ne coûte rien ; la forcer coûte des semaines.`,
    allegeeDetailSuffixe: "\n\n⚠️ Version ALLÉGÉE aujourd'hui : réduis le corps de séance d'environ un tiers.",
    allegeeWhy: (m) => `Séance maintenue mais raccourcie : ${m}.`,
    courseFeuRouge: (m) => ` Feu rouge ce matin : ${m}. Écoute-le à l'échauffement : si la douleur augmente ou change ta foulée, ne prends pas le départ — aucun chrono ne vaut une blessure.`,

    suffixeSoir: " (soir)",
    whySoir: " Journée doublée : la sortie principale reste le soir.",
    matinTitre: "Footing du matin",
    matinWhy: "Deuxième sortie de la journée : le même volume qu'en une fois, mieux absorbé. C'est du volume gratuit sur le plan de la fatigue, à condition de le courir vraiment lentement.",

    tags: {
      "Course": "Course", "Objectif": "Objectif", "Récup": "Récup", "Veille de course": "Veille de course",
      "Affûtage": "Affûtage", "Repos": "Repos", "Z1": "Z1", "Z2": "Z2", "Vélo": "Vélo", "Long": "Long",
      "Spécifique": "Spécifique", "Progressif": "Progressif", "Qualité": "Qualité", "Allégée": "Allégée",
      "Endurance": "Endurance", "Renfo": "Renfo", "Prévention": "Solidité", "VMA": "VMA", "Seuil": "Seuil",
      "Soir": "Soir", "Matin": "Matin",
    },
    tagKm: (km) => `${km} km`,
    types: { "Course": "Course", "Récup": "Récup", "Repos": "Repos", "Vélo": "Vélo", "Sortie longue": "Sortie longue", "VMA": "VMA", "Seuil": "Seuil", "Spécifique": "Spécifique", "Endurance": "Endurance", "Renfo": "Renfo" },
  },

  en: {
    kmEtTemps: (km, d) => (d ? `~${km} km (about ${d})` : `~${km} km`),
    noteGAP: " ⛰️ On hilly terrain this pace means GAP (grade-adjusted pace): uphill you will be slower on the clock for the same effort — trust heart rate and feel, not the display.",
    noteAffutage: " ⚠️ TAPER week: we cut the volume, not the intensity.",
    noteAllegee: " ⚠️ EASED week: this is when the body absorbs the work of the previous 3 weeks.",
    noteCross: (p, l) => ` (${p} % of it coming from another sport: ${l})`,
    motifDefaut: "a lighter week",

    courseTitre: (c) => (c ? `🏁 ${c}` : "🏁 Race day"),
    courseDetail: (a) => `Warm-up 15 to 20 min building + 3 to 4 strides, finished 10 min before the gun.${a ? ` Go out at ${a}/km — definitely NOT faster over the first 2 kilometres, that is the mistake that costs the most.` : ""} Cool-down 10 min of easy jogging.`,
    courseWhy: (t) => (t ? `This is the day. The whole block was built for that ${t}. Trust your preparation and hold your pace.` : "This is the day. Trust your preparation."),
    veilleTitre: "Shakeout — day before the race",
    veilleDetail: "20 min of very easy running at HR Z1 + 3 strides of 80 m at race pace. Nothing more: we wake the legs up, we do not tire them.",
    veilleDetailSansLignes: "20 min of very easy running at HR Z1, nothing else. We wake the legs up, we do not tire them.",
    veilleWhy: "Fitness is built beforehand, not the day before. One more session will bring you nothing and can cost you the race.",
    avantVeilleTitre: "Two days before the race",
    avantVeilleDetail: "30 min of easy running at HR Z1-Z2, optionally 4×30 s at race pace to stay sharp.",
    avantVeilleDetailSansAllure: "30 min of easy running at HR Z1-Z2, nothing else.",
    avantVeilleWhy: "We keep in touch with the pace without eating into your freshness.",
    reposCourseTitre: "Rest after the race",
    reposCourseDetail: "Complete rest. Walking, gentle stretching, careful hydration and nutrition.",
    reposCourseWhy: "A race is a maximal effort: the body needs several days to repair.",
    recupCourseTitre: "Recovery after the race",
    recupCourseDetail: "20 to 30 min of very easy running at HR Z1, or rest if the legs are still heavy.",
    recupCourseWhy: "Gentle return: count roughly one recovery day per 3 km raced.",

    reposTitre: "Rest",
    reposJourRateDetail: "Rest. This day of the week clearly does not suit you for running — no point insisting, the volume is moved elsewhere.",
    reposJourRateWhy: "You did not run on that day the last times it was planned. A plan you do not follow is worth nothing: we fit it to your real life.",
    reposIndispoDetail: "Rest — you said you cannot train on that day.",
    reposIndispoWhy: "Your plan is built on your real availability: that is what makes it sustainable.",
    reposBloqueDetail: "Rest — you blocked this day.",
    reposBloqueWhy: "No session that day, as you asked. You can unblock it in the calendar.",
    reposAbsenceDetail: "Rest: you are away that day.",
    reposAbsenceWhy: "No session while you are away, and nothing to make up for: your coach has planned your return. You can cancel it in the calendar.",
    reposEspaceDetail: "Rest — you ran yesterday.",
    reposEspaceWhy: "While coming back from a long break, a day without running between two runs: your breathing comes back faster than your bones' and tendons' tolerance to load.",
    reposEtaleWhy: "While coming back, days without running: your breathing comes back faster than your bones' and tendons' tolerance to load.",
    reposCompletTitre: "Complete rest",
    reposCompletDetail: "Complete rest. Walking, gentle stretching or mobility if you feel the need, nothing more.",
    reposCompletWhy: "Adaptation happens during rest, not during the effort.",
    reposFinalDetail: "Rest. This is when the body turns the work into progress.",
    reposFinalWhy: "Your plan takes into account the number of sessions you can genuinely commit to.",

    veloLongTitre: "Long ride",
    veloLongDetail: (e, d, c, n) => `Warm-up ${e} min very easy → ${d} at HR Z2, conversational, smooth cadence → ${c} min of cool-down. No target pace: this is aerobic volume without impact.${n}`,
    veloLongWhy: "The aerobic volume of the week, without the impact load of running.",
    marcheCourseTitre: "Walk/run",
    marcheCourseWhy: "Your heart already handles continuous running; your tendons and joints do not yet. Alternating gives the same aerobic work while dividing the impact — that is what limits the risk of second-month shin splints.",
    mcTitre: (e, t) => `Walk/run · stage ${e}/${t}`,
    mcAlternance: (n, c, m) => `5 min brisk walk → Main set: ${n} × (${c} min very easy running / ${m} min walking) → 5 min walk to finish. Run slowly enough to talk. Walking is part of the session, not a failure.`,
    mcContinu: (m) => `5 min brisk walk → Main set: ${m} min of very easy continuous running → 5 min walk to finish. If you need to walk for a bit, walk, then start again: repeating a stage is fine.`,
    mcWhy: (e, t) => `Stage ${e} of ${t} of the walk/run programme: three sessions per stage, then the running gets longer. The goal: 30 minutes of continuous running in about ten weeks, going easy on your body — your breathing improves fast, tendons and bones take weeks. A stage feels hard? Repeat it, there is no rush.`,
    renfoDebutant: `20 min, TO GET STARTED: plank 3×20 s (on your knees if needed), bodyweight squats 3×10, lunges 2×8 per leg, glute bridges 3×12, calf raises 3×12, single-leg balance 2×20 s. The aim: get tendons and joints ready for the impact of running.`,
    renfoDebutantWhy: `Early on, injuries mostly hit the shins, ankles and knees, which take the impact before they are ready for it. A little strength work every week clearly lowers that risk.`,
    sansImpactTitre: "Impact-free volume (bike or elliptical)",
    sansImpactDetail: (d) => `About ${d} on the bike, elliptical or rower, at HR Z2 — conversational, no target pace. Replaces today's easy run: same time on task, zero ground impact.`,
    sansImpactWhy: "Part of the volume moves off running to build the engine without repeating the impact, until the joint load becomes sustainable again.",
    longSpecTitre: "Long run with a race-pace block",
    longSpecDetail: (e, c, a, s, p, k, n) => `Warm-up ${e} min building HR Z1→Z2 → Main set: ${c} at Z2${a}, then ${s} km at ${p}/km ON TIRED LEGS → Cool-down ${k} min HR Z1.${n}`,
    longSpecWhy: "The race-pace block comes at the END of the run, when the legs are already heavy — exactly the state you will be in over the last third of your race. No session prepares race day better.",
    longProgTitre: "Progressive long run",
    longProgDetail: (e, c, a, t, f, k, n) => `Warm-up ${e} min building HR Z1→Z2 → Main set: ${c} at Z2${a}, with the LAST ${t} kilometres accelerated${f ? ` to ~${f}/km` : " by one notch"} → Cool-down ${k} min HR Z1.${n}`,
    longProgWhy: "Finishing faster than you started teaches you to close strong instead of enduring, and it builds the confidence that decides the end of a race. The progression must stay COMFORTABLE — if you force it, it is wasted.",
    longTitre: "Long run",
    longDetail: (e, c, a, k, n) => `Warm-up ${e} min building HR Z1→Z2 → Main set: ${c} at Z2${a}, conversational from start to finish → Cool-down ${k} min HR Z1.${n}`,
    longWhyRaccourcie: (km, prev, m) => `Long run SHORTENED to ${km} km (${prev} km planned): ${m}. This is not a step back — it is what lets you string the rest of the block together. We go back up as soon as this signal is gone.`,
    longWhy: (km) => `This is the session that builds your aerobic base — ${km} km, sized on your current volume. It has to stay easy: if you finish wrecked, it was too fast.`,
    longPartSemaine: " It is about a third of your week: it will grow with your volume.",
    longPasDeSaut: " Its length starts from your longest run of the last 30 days, so it does not jump all at once.",
    longPourAllonger: " If you feel good, run all of it: that is what lets the next one grow.",
    longGardeFooting: " It stops there to keep an easy run in your week.",

    qualiteTitreVMA: "VO2max session",
    qualiteTitreSeuil: "Threshold session",
    qualiteTitreSpecifique: "Goal race pace",
    suffixeAllegee: " (eased)",
    suffixeReprise: " (comeback)",
    qualiteWhyReprise: (c) => `Easing back after ${c}: one quality session this week, at threshold and deliberately short. It wakes the rhythm up without eating into a recovery that is not over yet — no VO2max work or racing while it lasts. If your legs still feel heavy in the warm-up, turn it into an easy run.`,
    courseSecondaireTitre: (n, p) => `${n} · ${p} race`,
    courseBDetail: "Tune-up race: warm up 15 min with a few strides, then run it fast but without going into the red — it is a dress rehearsal for your goal, not the goal. Note how it felt and your pace.",
    courseBWhy: "A B race gets a light taper — two easy days before, a lighter week — and a recovery afterwards: it serves your goal without compromising it.",
    courseCDetail: "Training race: warm up 15 min, then run it at threshold-session effort, not all out. Cool down 10 min.",
    courseDetailControle: "Warm up 10 to 15 min with easy running. Run it comfortably, never pushing: you should be able to talk in short sentences from start to finish. Chest pain, feeling faint or unusual breathlessness: stop. Cool down 10 min walking or jogging.",
    courseBDetailControle: "Tune-up race at controlled effort: warm up 10 to 15 min with easy running, then run it comfortably, never pushing — you should be able to talk. Note how you feel.",
    courseCDetailControle: "Training race at controlled effort: warm up 10 min, then run it like an easy run, never pushing. Cool down 10 min.",
    courseWhyControle: "With the health history you declared, this race is run at controlled effort, with no time to chase: only your doctor can lift this limit.",
    avantVeilleWhySansAllure: "We wake the legs up without eating into your freshness.",
    courseCWhy: "A C race replaces one quality session of the week: no taper, you use it to train in race conditions.",
    courseCEcartee: (n) => `Your race “${n}” (C) is left out of the plan: it falls too close to a more important race.`,
    courseCEcarteeRecup: (n, a) => `Your race “${n}” (C) is left out of the plan: it falls during your recovery${a ? ` from “${a}”` : ""}.`,
    dsTitreMatin: "Double threshold · morning",
    dsTitreSoir: "Double threshold · evening",
    dsWhy: "Norwegian method: two threshold sessions on the same day, both BELOW threshold — the total builds the threshold, not the intensity. It is normally steered by blood lactate; without a lactate meter, the classic mistake is running too fast and turning it into two hard sessions. Hold the written pace, even if you feel good.",
    qualiteDetail: (e, c, k, taper, all, sl) => `Warm-up ${e} min building HR Z1→Z2${sl ? "" : " + 3 to 5 strides of 80 m"} → Main set: ${c} → Cool-down ${k} min HR Z1.${taper ? " ⚠️ Taper: this session is already shortened. Keep the pace, add nothing." : ""}${all ? " ⚠️ Eased version: cut the number of reps by a third and keep the pace. We preserve the stimulus, not the volume." : ""}`,
    qualiteWhySauvee: (o) => `Your recent load is well above your chronic load${o} — but your race is coming and a week without any race-specific pace is paid for on the day. So: ONE session, shortened, rather than none. If the sensations do not come during the warm-up, turn it into an easy run without guilt.`,
    qualiteWhyRecup: (m) => `Your body is recovering poorly right now (${m}). We keep ONE hard session this week, cut by a third, rather than none. If the sensations do not come during the warm-up, turn it into an easy run without guilt.`,
    qualiteWhy: "The quality session of your block, set on your MAS and your goal. This is the one that makes you progress.",

    enduranceTitre: "Easy run",
  enduranceTitreLignes: "Easy run + strides",
  enduranceTitreProg: "Progression run",
  manqueVolume: (p, c, j) => ` ⚠️ This week only adds up to ${p} km out of the ${c} planned: with ${j} running day(s) this week, the rest does not fit without making the sessions dangerously long. Add a day, or lower the target — but do not believe you are running ${c} km.`,
  manqueVolumeAllege: (p, c) => ` ⚠️ This week only adds up to ${p} km instead of your usual ${c}, and that is INTENTIONAL: current fatigue shortened the long run, and the easy runs follow (they never exceed 85 % of a long run). This is not a backlog to catch up — going straight back to full volume would be the real mistake.`,
    manqueVolumeBorne: (p, c) => ` ⚠️ This week adds up to ${p} km out of the ${c} planned. A distance limit is part of the reason: no run jumps far beyond your longest of the last 30 days. Do not try to make up these kilometres.`,
    manqueVolumeRetour: (p, c) => ` ⚠️ This week adds up to ${p} km out of the ${c} planned. You are building back up: runs get longer and more frequent step by step. Do not add days or kilometres.`,
  footingProgressif: " Run the last third slightly faster than the start — never forcing, just letting the pace come. Finishing strong is a skill you train.",
  lignesDroites: " Finish with 5 × 100 m strides, building the pace, walking back to full recovery: it keeps your speed without adding fatigue.",
    enduranceDetail: (e, c, a, k, g, s, cy) => `Warm-up ${e} min building HR Z1→Z2 → Main set: ${c} at Z2${a}, you must be able to hold a conversation → Cool-down ${k} min HR Z1.${g}${s ? " 💡 At your volume, split it into TWO runs in the day (morning + evening) rather than one endless jog." : ""}${cy}`,
    enduranceWhyTropIntense: (p) => `⚠️ You spend ${p} % of your running time in zone 3 and above, when the target is 20 %. Your easy runs are run too fast — that is the number 1 brake on progress. Slow down until you can hold a full conversation: it is supposed to feel TOO easy.`,
    enduranceWhySortiesRapides: (p) => `⚠️ You spend ${p} % of your running time in zone 3 and above, when the target is 20 %. That comes mostly from your fast runs. They count as hard sessions: keep the speed for the planned sessions and do not add others. This run stays easy, easy enough to hold a conversation.`,
    enduranceWhyQualites: (p) => `You spend ${p} % of your running time in zone 3 and above, for a target of 20 %. That comes mostly from your quality sessions, which are in the plan: do not add other fast runs. Easy volume restores the balance, so keep this run slow, easy enough to hold a conversation.`,
    allureRamenee: (c) => ` Your target time (${c}) is above your current fitness: you could not hold its pace in training yet. This session is therefore at the fastest pace your current fitness allows over that distance. Your goal stays saved, and the pace will rise with your fitness.`,
    departRamene: (c) => ` Your target time (${c}) asks for more than you can hold today over this distance. Start at this pace, closer to your current fitness: any faster and you risk slowing down before the end. If you feel good, speed up over the last third.`,
    enduranceWhy: (c) => c == null ? "The aerobic base. It is the easy volume that builds deep fitness, not the hard sessions." : `The aerobic base. Your week aims for ~${c} km in total, all sessions included — it is the easy volume that builds deep fitness, not the hard sessions.`,
    footingBorneReprise: (km) => ` During your comeback, no easy run is longer than your usual run before the break (${km} km).`,

    renfoTitre: "Strength work",
    renfoAffutage: `20 to 25 min, MAINTENANCE only: core 3×45 s, calf raises 2×15, proprioception 2×30 s per leg. NO jumps, NO heavy load and no long sets close to the race — we protect freshness, the strength is already banked.`,
    renfoLeger: `20 to 25 min, LIGHT version: core 3×45 s, calf raises 2×15, proprioception 2×30 s per leg, a few short bounds. No heavy load and no long sets: this is maintenance, not one more hard session.`,
    renfoBase: (s) => `35 to 45 min, FOUNDATIONS: full core (plank, side, back) ${s}×45 s, squats ${s}×12, lunges ${s}×10 per leg, calf raises ${s}×15, nordic hamstring curls ${s}×6 (only if you already do them, otherwise single-leg glute bridge 2×8), single-leg proprioception ${s}×30 s. Range and control above all — this is the phase where the tendon is built.`,
    renfoSansSaut: `25 min, NO JUMPS: hip and ankle mobility, core 3×30 s (plank, side plank), glute bridges 2×12, squats 2×12, slow calf raises 2×12, single-leg balance 2×30 s per leg. No jumping in this session. If an exercise bothers you, leave it out.`,
    aucunSaut: `No jumping in this session.`,
    renfoRecup: `20 min, RECOVERY: hip and ankle mobility, core 3×30 s (plank, side plank), glute bridges 2×12, single-leg balance 2×30 s per leg. No jumps and no eccentric work (Nordic curls, downhill running): the fibres damaged by the race are still repairing.`,
    renfoSpecifique: (s) => `30 to 35 min, STRENGTH THAT TRANSFERS TO RUNNING: Bulgarian split squats ${s}×8 per leg, jump lunges ${s}×8, single-leg calf raises ${s}×12, nordic curls ${s}×6 (only if you already do them, otherwise single-leg glute bridge 2×8), dynamic core ${s}×40 s, bounds ${s}×10. Explosive and short: we transfer strength into the stride, we no longer chase volume. Not used to jumping: do the lunges and calf raises without any jump.`,
    renfoDeveloppement: (s, plus) => `30 to 40 min, DEVELOPMENT: core (plank, side) ${s}×45 s, squats ${s}×12, lunges ${s}×10 per leg, calf raises ${s}×15, nordic hamstring curls ${s}×6 (only if you already do them, otherwise single-leg glute bridge 2×8), single-leg proprioception ${s}×30 s. ${plus ? "One set more than last week — progressive overload applies to strength work too." : "Load held this week (assimilation)."}`,
    renfoWhy: "The best-studied lever for limiting injury risk, and a direct gain in running economy. It is periodised like the running: foundations, then transferable strength, then simple maintenance as race day approaches.",
    douleurOrientation: " ⚠️ PAIN REPORTED: this plan lowers the intensity, it does not treat anything. If it persists or gets worse, see a doctor or a physiotherapist.",
    renfoDouleur: " ⚠️ PAIN REPORTED: skip any exercise that loads the painful area or brings the pain back, and add nothing. If it persists or gets worse, see a doctor or a physiotherapist.",
    renfoAxe: {
      raideur: " 🎯 ALSO, your vertical ratio is high — you bounce more than you move forward: skipping rope 3×45 s, pogos 3×20, standing bounds 3×10. Aim for SHORT ground contact, not strength.",
      cadence: " 🎯 ALSO, your cadence is low — your stride is too long and the knee absorbs it: 4×1 min at +5 % cadence during an easy run (metronome or music), plus dynamic plank work 3×30 s.",
    },

    recupTitre: "Recovery",
    recupDetail: (e, k, c = 25) => `Warm-up ${e} min very gentle HR Z1 → Main set: ${c} min at Z1 very easy, driven by HEART RATE (no pace to hold) → Cool-down ${k} min HR Z1. Or complete rest if that feels better.`,
    recupWhyDejaDur: "You have already done a demanding session today: we do not double up. Progress is made in recovery.",
    recupWhyRouge: (m) => `Today your body is asking for recovery: ${m}. Postponing a hard session by 24 h costs nothing; forcing it costs weeks.`,
    allegeeDetailSuffixe: "\n\n⚠️ EASED version today: cut the main set by about a third.",
    allegeeWhy: (m) => `Session kept but shortened: ${m}.`,
    courseFeuRouge: (m) => ` Red flag this morning: ${m}. Listen to it during your warm-up: if the pain grows or changes your stride, don't start — no time is worth an injury.`,

    suffixeSoir: " (evening)",
    whySoir: " Doubled day: the main run stays in the evening.",
    matinTitre: "Morning run",
    matinWhy: "Second run of the day: the same volume as in one go, better absorbed. It is free volume in terms of fatigue, provided you really run it slowly.",

    tags: {
      "Course": "Race", "Objectif": "Goal", "Récup": "Recovery", "Veille de course": "Day before the race",
      "Affûtage": "Taper", "Repos": "Rest", "Z1": "Z1", "Z2": "Z2", "Vélo": "Bike", "Long": "Long",
      "Spécifique": "Race pace", "Progressif": "Progressive", "Qualité": "Quality", "Allégée": "Eased",
      "Endurance": "Endurance", "Renfo": "Strength", "Prévention": "Robustness", "VMA": "VO2max", "Seuil": "Threshold",
      "Soir": "Evening", "Matin": "Morning",
    },
    tagKm: (km) => `${km} km`,
    types: { "Course": "Race", "Récup": "Recovery", "Repos": "Rest", "Vélo": "Bike", "Sortie longue": "Long run", "VMA": "VO2max", "Seuil": "Threshold", "Spécifique": "Race pace", "Endurance": "Easy", "Renfo": "Strength" },
  },

  de: {
    kmEtTemps: (km, d) => (d ? `~${km} km (etwa ${d})` : `~${km} km`),
    noteGAP: " ⛰️ Im welligen Gelände ist dieses Tempo als GAP zu verstehen (steigungsangepasstes Tempo): bergauf bist du bei gleicher Belastung langsamer auf der Uhr — verlass dich auf Herzfrequenz und Gefühl, nicht auf das Display.",
    noteAffutage: " ⚠️ TAPERING-Woche: Wir kürzen den Umfang, nicht die Intensität.",
    noteAllegee: " ⚠️ ENTLASTUNGS-Woche: Jetzt verarbeitet der Körper die Arbeit der letzten 3 Wochen.",
    noteCross: (p, l) => ` (davon ${p} % aus einer anderen Sportart: ${l})`,
    motifDefaut: "leichtere Woche",

    courseTitre: (c) => (c ? `🏁 ${c}` : "🏁 Wettkampftag"),
    courseDetail: (a) => `Aufwärmen 15 bis 20 min ansteigend + 3 bis 4 Steigerungen, 10 min vor dem Start beendet.${a ? ` Geh mit ${a}/km los — auf den ersten 2 Kilometern auf keinen Fall schneller, das ist der teuerste Fehler überhaupt.` : ""} Auslaufen 10 min locker traben.`,
    courseWhy: (t) => (t ? `Heute ist der Tag. Der ganze Block wurde für diese ${t} gebaut. Vertraue deiner Vorbereitung und halte dein Tempo.` : "Heute ist der Tag. Vertraue deiner Vorbereitung."),
    veilleTitre: "Lockermachen — Tag vor dem Wettkampf",
    veilleDetail: "20 min sehr lockerer Dauerlauf HF Z1 + 3 Steigerungen über 80 m im Wettkampftempo. Mehr nicht: Wir wecken die Beine, wir ermüden sie nicht.",
    veilleDetailSansLignes: "20 min sehr lockerer Dauerlauf HF Z1, sonst nichts. Wir wecken die Beine, wir ermüden sie nicht.",
    veilleWhy: "Form baut man vorher auf, nicht am Vortag. Eine Einheit mehr bringt dir nichts und kann dich den Wettkampf kosten.",
    avantVeilleTitre: "Zwei Tage vor dem Wettkampf",
    avantVeilleDetail: "30 min lockerer Dauerlauf HF Z1-Z2, optional 4×30 s im Wettkampftempo, um spritzig zu bleiben.",
    avantVeilleDetailSansAllure: "30 min lockerer Dauerlauf HF Z1-Z2, sonst nichts.",
    avantVeilleWhy: "Wir halten den Kontakt zum Tempo, ohne die Frische anzugreifen.",
    reposCourseTitre: "Ruhe nach dem Wettkampf",
    reposCourseDetail: "Vollständige Ruhe. Gehen, sanftes Dehnen, sorgfältig trinken und essen.",
    reposCourseWhy: "Ein Wettkampf ist eine maximale Belastung: Der Körper braucht mehrere Tage zur Reparatur.",
    recupCourseTitre: "Erholung nach dem Wettkampf",
    recupCourseDetail: "20 bis 30 min sehr lockerer Dauerlauf HF Z1, oder Ruhe, wenn die Beine noch schwer sind.",
    recupCourseWhy: "Sanfter Wiedereinstieg: Rechne mit etwa einem Erholungstag je 3 gelaufene Wettkampfkilometer.",

    reposTitre: "Ruhe",
    reposJourRateDetail: "Ruhe. Dieser Wochentag passt dir zum Laufen offensichtlich nicht — wir bestehen nicht darauf, der Umfang wandert woanders hin.",
    reposJourRateWhy: "Du bist an diesem Tag die letzten Male, an denen er geplant war, nicht gelaufen. Ein Plan, den man nicht befolgt, nützt nichts: Wir passen ihn deinem echten Leben an.",
    reposIndispoDetail: "Ruhe — du hast angegeben, an diesem Tag nicht trainieren zu können.",
    reposIndispoWhy: "Dein Plan richtet sich nach deiner echten Verfügbarkeit: Genau das macht ihn auf Dauer durchhaltbar.",
    reposBloqueDetail: "Ruhe — du hast diesen Tag gesperrt.",
    reposBloqueWhy: "Keine Einheit an diesem Tag, wie gewünscht. Du kannst ihn im Kalender wieder freigeben.",
    reposAbsenceDetail: "Ruhe: Du bist an diesem Tag abwesend.",
    reposAbsenceWhy: "Keine Einheit während deiner Abwesenheit und nichts nachzuholen: Dein Coach hat die Rückkehr geplant. Du kannst sie im Kalender löschen.",
    reposEspaceDetail: "Ruhe — du bist gestern gelaufen.",
    reposEspaceWhy: "Beim Wiedereinstieg nach einer langen Pause liegt zwischen zwei Läufen ein Tag ohne Laufen: Die Ausdauer kommt schneller zurück als die Belastbarkeit von Knochen und Sehnen.",
    reposEtaleWhy: "Beim Wiedereinstieg gibt es Tage ohne Laufen: Die Ausdauer kommt schneller zurück als die Belastbarkeit von Knochen und Sehnen.",
    reposCompletTitre: "Vollständige Ruhe",
    reposCompletDetail: "Vollständige Ruhe. Gehen, sanftes Dehnen oder Mobilität, wenn du das Bedürfnis hast, mehr nicht.",
    reposCompletWhy: "Die Anpassung passiert in der Ruhe, nicht in der Belastung.",
    reposFinalDetail: "Ruhe. Jetzt verwandelt der Körper die Arbeit in Fortschritt.",
    reposFinalWhy: "Dein Plan berücksichtigt die Anzahl Einheiten, die du wirklich schaffen kannst.",

    veloLongTitre: "Lange Radausfahrt",
    veloLongDetail: (e, d, c, n) => `Aufwärmen ${e} min sehr locker → ${d} bei HF Z2, Unterhaltungstempo, runde Trittfrequenz → ${c} min locker ausrollen. Kein Zieltempo: Das ist aerober Umfang ohne Belastungsspitzen.${n}`,
    veloLongWhy: "Der aerobe Umfang der Woche, ohne die Aufprallbelastung des Laufens.",
    marcheCourseTitre: "Geh-/Lauf-Wechsel",
    marcheCourseWhy: "Dein Herz verkraftet Dauerlauf bereits, deine Sehnen und Gelenke noch nicht. Der Wechsel bringt denselben aeroben Reiz bei halber Stoßbelastung — genau das senkt das Risiko eines Schienbeinkantensyndroms im zweiten Monat.",
    mcTitre: (e, t) => `Gehen/Laufen · Stufe ${e}/${t}`,
    mcAlternance: (n, c, m) => `5 Min zügiges Gehen → Hauptteil: ${n} × (${c} Min sehr lockeres Laufen / ${m} Min Gehen) → 5 Min Gehen zum Abschluss. Lauf so langsam, dass du dich unterhalten kannst. Das Gehen gehört zur Einheit, es ist kein Scheitern.`,
    mcContinu: (m) => `5 Min zügiges Gehen → Hauptteil: ${m} Min sehr lockeres Dauerlaufen → 5 Min Gehen zum Abschluss. Musst du ein Stück gehen, geh und lauf dann weiter: Eine Stufe zu wiederholen ist völlig in Ordnung.`,
    mcWhy: (e, t) => `Stufe ${e} von ${t} des Geh-Lauf-Programms: drei Einheiten pro Stufe, dann wird das Laufen länger. Ziel: 30 Minuten am Stück in etwa zehn Wochen, schonend für deinen Körper — die Ausdauer wächst schnell, Sehnen und Knochen brauchen Wochen. Fühlt sich eine Stufe schwer an? Wiederhole sie, es eilt nicht.`,
    renfoDebutant: `20 Min, FÜR DEN EINSTIEG: Unterarmstütz 3×20 s (bei Bedarf auf den Knien), Kniebeugen mit Körpergewicht 3×10, Ausfallschritte 2×8 pro Bein, Glute Bridge 3×12, Wadenheben 3×12, Einbeinstand 2×20 s. Ziel: Sehnen und Gelenke auf die Stöße des Laufens vorbereiten.`,
    renfoDebutantWhy: `Am Anfang treffen Verletzungen vor allem Schienbeine, Sprunggelenke und Knie, die die Stöße abfangen, bevor sie dafür bereit sind. Ein wenig Krafttraining pro Woche senkt dieses Risiko deutlich.`,
    sansImpactTitre: "Umfang ohne Stoßbelastung (Rad oder Crosstrainer)",
    sansImpactDetail: (d) => `Etwa ${d} auf dem Rad, Crosstrainer oder Ruderergometer, in HF Z2 — im Gesprächstempo, keine Pace-Vorgabe. Ersetzt den heutigen Dauerlauf: gleiche Belastungszeit, null Aufprall.`,
    sansImpactWhy: "Ein Teil des Umfangs läuft abseits des Laufens, um den Motor zu bauen, ohne die Stöße zu wiederholen — bis die Gelenkbelastung wieder tragbar ist.",
    longSpecTitre: "Langer Lauf mit Wettkampftempo-Block",
    longSpecDetail: (e, c, a, s, p, k, n) => `Aufwärmen ${e} min ansteigend HF Z1→Z2 → Hauptteil: ${c} in Z2${a}, dann ${s} km zu ${p}/km AUF MÜDEN BEINEN → Auslaufen ${k} min HF Z1.${n}`,
    longSpecWhy: "Der Wettkampftempo-Block kommt am ENDE des Laufs, wenn die Beine schon schwer sind — genau der Zustand, in dem du im letzten Drittel deines Wettkampfs sein wirst. Keine Einheit bereitet besser auf den Tag X vor.",
    longProgTitre: "Progressiver langer Lauf",
    longProgDetail: (e, c, a, t, f, k, n) => `Aufwärmen ${e} min ansteigend HF Z1→Z2 → Hauptteil: ${c} in Z2${a}, davon die LETZTEN ${t} Kilometer beschleunigt${f ? ` auf ~${f}/km` : " um eine Stufe"} → Auslaufen ${k} min HF Z1.${n}`,
    longProgWhy: "Schneller aufhören als anfangen: Das lehrt dich, stark zu Ende zu laufen statt nur zu überstehen, und es baut das Selbstvertrauen auf, das über ein Rennende entscheidet. Die Steigerung muss KOMFORTABEL bleiben — wenn du presst, ist sie vergeudet.",
    longTitre: "Langer Lauf",
    longDetail: (e, c, a, k, n) => `Aufwärmen ${e} min ansteigend HF Z1→Z2 → Hauptteil: ${c} in Z2${a}, von Anfang bis Ende im Unterhaltungstempo → Auslaufen ${k} min HF Z1.${n}`,
    longWhyRaccourcie: (km, prev, m) => `Langer Lauf VERKÜRZT auf ${km} km (${prev} km geplant): ${m}. Das ist kein Rückschritt — es ist das, was den Rest des Blocks möglich macht. Wir gehen wieder hoch, sobald dieses Signal verschwindet.`,
    longWhy: (km) => `Das ist die Einheit, die deine Grundlagenausdauer baut — ${km} km, auf deinen aktuellen Umfang abgestimmt. Sie muss locker bleiben: Wenn du zerstört ankommst, war sie zu schnell.`,
    longPartSemaine: " Er macht etwa ein Drittel deiner Woche aus: Er wird mit deinem Umfang länger.",
    longPasDeSaut: " Seine Länge geht von deinem längsten Lauf der letzten 30 Tage aus, damit er nicht auf einmal zu lang wird.",
    longPourAllonger: " Wenn du dich gut fühlst, lauf ihn ganz: So kann der nächste länger werden.",
    longGardeFooting: " Er endet hier, damit ein lockerer Lauf in deiner Woche bleibt.",

    qualiteTitreVMA: "VO2max-Einheit",
    qualiteTitreSeuil: "Schwelleneinheit",
    qualiteTitreSpecifique: "Wettkampftempo des Ziels",
    suffixeAllegee: " (reduziert)",
    suffixeReprise: " (Wiedereinstieg)",
    qualiteWhyReprise: (c) => `Wiedereinstieg nach ${c}: diese Woche eine einzige Qualitätseinheit, an der Schwelle und bewusst kurz. Sie weckt den Rhythmus, ohne die noch nicht abgeschlossene Erholung anzugreifen — kein VO2max-Training und kein Wettkampf, solange sie dauert. Fühlen sich die Beine beim Aufwärmen noch schwer an, mach einen lockeren Dauerlauf daraus.`,
    courseSecondaireTitre: (n, p) => `${n} · ${p}-Rennen`,
    courseBDetail: "Vorbereitungsrennen: 15 Min einlaufen mit ein paar Steigerungen, dann schnell laufen, aber ohne in den roten Bereich zu gehen — eine Generalprobe für dein Ziel, nicht das Ziel. Notiere Gefühl und Tempo.",
    courseBWhy: "Ein B-Rennen bekommt ein leichtes Tapering — zwei ruhige Tage davor, eine leichtere Woche — und danach Erholung: Es dient deinem Ziel, ohne es zu gefährden.",
    courseCDetail: "Trainingsrennen: 15 Min einlaufen, dann im Tempo einer Schwelleneinheit laufen, nicht voll. 10 Min auslaufen.",
    courseDetailControle: "10 bis 15 Min locker einlaufen. Lauf es entspannt, ohne dich je zu forcieren: Du solltest von Anfang bis Ende in kurzen Sätzen sprechen können. Brustschmerz, Schwindel oder ungewöhnliche Atemnot: anhalten. 10 Min gehend oder trabend auslaufen.",
    courseBDetailControle: "Vorbereitungsrennen mit kontrollierter Anstrengung: 10 bis 15 Min locker einlaufen, dann entspannt laufen, ohne dich je zu forcieren — du solltest sprechen können. Notiere, wie du dich fühlst.",
    courseCDetailControle: "Trainingsrennen mit kontrollierter Anstrengung: 10 Min einlaufen, dann wie einen lockeren Dauerlauf laufen, ohne dich je zu forcieren. 10 Min auslaufen.",
    courseWhyControle: "Mit der angegebenen Vorgeschichte läufst du dieses Rennen mit kontrollierter Anstrengung, ohne Zeitziel: Nur deine Ärztin oder dein Arzt kann diese Grenze aufheben.",
    avantVeilleWhySansAllure: "Wir wecken die Beine, ohne die Frische anzugreifen.",
    courseCWhy: "Ein C-Rennen ersetzt eine Qualitätseinheit der Woche: kein Tapering, du trainierst damit unter Wettkampfbedingungen.",
    courseCEcartee: (n) => `Dein Rennen „${n}“ (C) ist nicht im Plan: Es liegt zu nah an einem wichtigeren Rennen.`,
    courseCEcarteeRecup: (n, a) => `Dein Rennen „${n}“ (C) ist nicht im Plan: Es fällt in deine Erholung${a ? ` nach „${a}“` : ""}.`,
    dsTitreMatin: "Doppelte Schwelle · Morgen",
    dsTitreSoir: "Doppelte Schwelle · Abend",
    dsWhy: "Norwegische Methode: zwei Schwelleneinheiten am selben Tag, beide UNTER der Schwelle — die Summe baut die Schwelle auf, nicht die Intensität. Normalerweise wird sie per Laktat gesteuert; ohne Laktatmessgerät ist der klassische Fehler, zu schnell zu laufen und daraus zwei harte Einheiten zu machen. Halte das angegebene Tempo, auch wenn du dich gut fühlst.",
    qualiteDetail: (e, c, k, taper, all, sl) => `Aufwärmen ${e} min ansteigend HF Z1→Z2${sl ? "" : " + 3 bis 5 Steigerungen über 80 m"} → Hauptteil: ${c} → Auslaufen ${k} min HF Z1.${taper ? " ⚠️ Tapering: Die Einheit ist bereits gekürzt. Tempo halten, nichts hinzufügen." : ""}${all ? " ⚠️ Reduzierte Fassung: Anzahl der Wiederholungen um ein Drittel kürzen, Tempo beibehalten. Wir erhalten den Reiz, nicht den Umfang." : ""}`,
    qualiteWhySauvee: (o) => `Deine jüngste Belastung liegt deutlich über deiner Grundbelastung${o} — aber dein Termin rückt näher, und eine Woche ganz ohne wettkampfspezifisches Tempo zahlst du am Tag X. Also: EINE Einheit, verkürzt, statt keiner. Wenn beim Aufwärmen die Sensationen ausbleiben, mach ohne schlechtes Gewissen einen lockeren Dauerlauf daraus.`,
    qualiteWhyRecup: (m) => `Dein Körper erholt sich gerade schlecht (${m}). Wir behalten diese Woche EINE harte Einheit, um ein Drittel gekürzt, statt keiner. Wenn du dich beim Aufwärmen nicht gut fühlst, mach ohne schlechtes Gewissen einen lockeren Dauerlauf daraus.`,
    qualiteWhy: "Die Qualitätseinheit deines Blocks, abgestimmt auf deine maximale aerobe Geschwindigkeit und dein Ziel. Sie ist es, die dich weiterbringt.",

    enduranceTitre: "Lockerer Dauerlauf",
  enduranceTitreLignes: "Dauerlauf + Steigerungen",
  enduranceTitreProg: "Progressiver Dauerlauf",
  manqueVolume: (p, c, j) => ` ⚠️ Diese Woche ergibt nur ${p} km statt der geplanten ${c}: mit ${j} Lauftag(en) in dieser Woche passt der Rest nicht, ohne die Einheiten gefährlich zu verlängern. Füge einen Tag hinzu oder senke das Ziel — aber glaube nicht, ${c} km zu laufen.`,
  manqueVolumeAllege: (p, c) => ` ⚠️ Diese Woche ergibt nur ${p} km statt der üblichen ${c} — und das ist SO GEWOLLT: die aktuelle Müdigkeit hat den langen Lauf verkürzt, und die Dauerläufe folgen (sie überschreiten nie 85 % eines langen Laufs). Das ist kein Rückstand zum Aufholen.`,
    manqueVolumeBorne: (p, c) => ` ⚠️ Diese Woche ergibt ${p} von ${c} geplanten km. Eine Distanzgrenze trägt dazu bei: Kein Lauf geht auf einmal weit über deinen längsten der letzten 30 Tage hinaus. Versuche nicht, diese Kilometer nachzuholen.`,
    manqueVolumeRetour: (p, c) => ` ⚠️ Diese Woche ergibt ${p} von ${c} geplanten km. Du bist in der Aufbauphase nach einer Pause: Die Läufe werden Schritt für Schritt länger und häufiger. Füge weder Tage noch Kilometer hinzu.`,
  footingProgressif: " Laufe das letzte Drittel etwas schneller als den Anfang — ohne zu drücken, das Tempo einfach kommen lassen. Stark zu Ende laufen will geübt sein.",
  lignesDroites: " Zum Abschluss 5 × 100 m Steigerungen mit vollständiger Gehpause: das erhält die Schnelligkeit, ohne zu ermüden.",
    enduranceDetail: (e, c, a, k, g, s, cy) => `Aufwärmen ${e} min ansteigend HF Z1→Z2 → Hauptteil: ${c} in Z2${a}, du musst dich unterhalten können → Auslaufen ${k} min HF Z1.${g}${s ? " 💡 Bei deinem Umfang teile ihn auf ZWEI Läufe am Tag auf (morgens + abends) statt eines endlosen Dauerlaufs." : ""}${cy}`,
    enduranceWhyTropIntense: (p) => `⚠️ Du verbringst ${p} % deiner Laufzeit in Zone 3 und höher, Ziel sind 20 %. Deine lockeren Läufe sind zu schnell — das ist die Bremse Nummer 1 für den Fortschritt. Werde so langsam, dass du dich vollständig unterhalten kannst: Es soll sich ZU leicht anfühlen.`,
    enduranceWhySortiesRapides: (p) => `⚠️ Du verbringst ${p} % deiner Laufzeit in Zone 3 und höher, Ziel sind 20 %. Das kommt vor allem von deinen schnellen Läufen. Sie zählen als harte Einheiten: Heb dir das Tempo für die geplanten Einheiten auf und füge keine weiteren hinzu. Dieser Lauf bleibt locker, so dass du dich unterhalten kannst.`,
    enduranceWhyQualites: (p) => `Du verbringst ${p} % deiner Laufzeit in Zone 3 und höher, Ziel sind 20 %. Das kommt vor allem von deinen geplanten Qualitätseinheiten: Füge keine weiteren schnellen Läufe hinzu. Lockeres Volumen stellt das Gleichgewicht her, also lauf hier langsam, so dass du dich unterhalten kannst.`,
    allureRamenee: (c) => ` Deine Zielzeit (${c}) liegt über deiner aktuellen Form, ihr Tempo könntest du im Training noch nicht halten. Diese Einheit läuft deshalb im schnellsten Tempo, das deine Form heute über diese Distanz zulässt. Dein Ziel bleibt gespeichert, und das Tempo steigt mit deiner Form.`,
    departRamene: (c) => ` Deine Zielzeit (${c}) verlangt mehr, als du heute über diese Distanz halten kannst. Lauf in diesem Tempo los, es liegt näher an deiner aktuellen Form: Schneller riskierst du, vor dem Ende langsamer zu werden. Wenn du dich gut fühlst, werde im letzten Drittel schneller.`,
    enduranceWhy: (c) => c == null ? "Die aerobe Basis. Es ist der lockere Umfang, der die Grundform baut, nicht die harten Einheiten." : `Die aerobe Basis. Deine Woche zielt auf insgesamt ~${c} km, alle Einheiten zusammen — es ist der lockere Umfang, der die Grundform baut, nicht die harten Einheiten.`,
    footingBorneReprise: (km) => ` Während deines Wiedereinstiegs ist kein lockerer Lauf länger als dein üblicher Lauf vor der Pause (${km} km).`,

    renfoTitre: "Kräftigung",
    renfoAffutage: `20 bis 25 min, nur ERHALTUNG: Rumpf 3×45 s, Wadenheben 2×15, Propriozeption 2×30 s pro Bein. KEINE Sprünge, KEINE schweren Lasten und keine langen Sätze kurz vor dem Wettkampf — wir schützen die Frische, die Kraft ist längst da.`,
    renfoLeger: `20 bis 25 min, LEICHTE Version: Rumpf 3×45 s, Wadenheben 2×15, Propriozeption 2×30 s pro Bein, ein paar kurze Sprünge. Keine schweren Lasten und keine langen Sätze: Das ist Erhaltung, keine weitere harte Einheit.`,
    renfoBase: (s) => `35 bis 45 min, FUNDAMENT: kompletter Rumpf (Unterarmstütz, seitlich, Rücken) ${s}×45 s, Kniebeugen ${s}×12, Ausfallschritte ${s}×10 pro Bein, Wadenheben ${s}×15, Nordic Curls ${s}×6 (nur wenn du sie schon machst, sonst einbeiniges Beckenheben 2×8), Propriozeption auf einem Bein ${s}×30 s. Bewegungsumfang und Kontrolle vor allem — das ist die Phase, in der die Sehne gebaut wird.`,
    renfoSansSaut: `25 min, OHNE SPRÜNGE: Mobilität für Hüfte und Sprunggelenke, Rumpf 3×30 s (Unterarmstütz, Seitstütz), Beckenheben 2×12, Kniebeugen 2×12, langsames Wadenheben 2×12, Einbeinstand 2×30 s pro Bein. Keine Sprünge in dieser Einheit. Wenn dir eine Übung unangenehm ist, lass sie weg.`,
    aucunSaut: `Keine Sprünge in dieser Einheit.`,
    renfoRecup: `20 min, ERHOLUNG: Mobilität für Hüfte und Sprunggelenke, Rumpfstabilität 3×30 s (Unterarmstütz, Seitstütz), Glute Bridge 2×12, Einbeinstand 2×30 s pro Bein. Keine Sprünge und keine exzentrische Arbeit (Nordic Curls, Bergabläufe): Die im Wettkampf geschädigten Muskelfasern reparieren sich noch.`,
    renfoSpecifique: (s) => `30 bis 35 min, LAUFSPEZIFISCHE KRAFT: bulgarische Kniebeugen ${s}×8 pro Bein, Sprungausfallschritte ${s}×8, einbeiniges Wadenheben ${s}×12, Nordic Curls ${s}×6 (nur wenn du sie schon machst, sonst einbeiniges Beckenheben 2×8), dynamischer Rumpf ${s}×40 s, Sprünge ${s}×10. Explosiv und kurz: Wir übertragen die Kraft in den Laufschritt, Umfang ist nicht mehr das Ziel. Keine Sprünge gewohnt: Ausfallschritte und Wadenheben ohne Sprung.`,
    renfoDeveloppement: (s, plus) => `30 bis 40 min, ENTWICKLUNG: Rumpf (Unterarmstütz, seitlich) ${s}×45 s, Kniebeugen ${s}×12, Ausfallschritte ${s}×10 pro Bein, Wadenheben ${s}×15, Nordic Curls ${s}×6 (nur wenn du sie schon machst, sonst einbeiniges Beckenheben 2×8), Propriozeption auf einem Bein ${s}×30 s. ${plus ? "Ein Satz mehr als letzte Woche — progressive Überlastung gilt auch für die Kräftigung." : "Belastung diese Woche gehalten (Verarbeitung)."}`,
    renfoWhy: "Der am besten untersuchte Hebel, um das Verletzungsrisiko zu senken, und ein direkter Gewinn an Laufökonomie. Sie wird periodisiert wie das Laufen: Fundament, dann laufspezifische Kraft, dann nur noch Erhaltung, wenn der Tag X näher rückt.",
    douleurOrientation: " ⚠️ SCHMERZ GEMELDET: Dieser Plan senkt die Intensität, er behandelt nichts. Hält er an oder wird er stärker, geh zu einer Ärztin, einem Arzt oder in die Physiotherapie.",
    renfoDouleur: " ⚠️ SCHMERZ GEMELDET: Lass jede Übung weg, die die schmerzende Stelle belastet oder den Schmerz zurückbringt, und füge nichts hinzu. Hält er an oder wird er stärker, geh zu einer Ärztin, einem Arzt oder in die Physiotherapie.",
    renfoAxe: {
      raideur: " 🎯 ZUSÄTZLICH: dein Vertikalverhältnis ist hoch — du springst mehr, als du vorankommst: Seilspringen 3×45 s, Pogos 3×20, Standsprünge 3×10. Ziel ist KURZER Bodenkontakt, keine Kraft.",
      cadence: " 🎯 ZUSÄTZLICH: deine Schrittfrequenz ist niedrig — der Schritt ist zu lang und das Knie fängt es ab: 4×1 min mit +5 % Frequenz im Dauerlauf (Metronom), dazu dynamische Planks 3×30 s.",
    },

    recupTitre: "Erholung",
    recupDetail: (e, k, c = 25) => `Aufwärmen ${e} min sehr sanft HF Z1 → Hauptteil: ${c} min in Z1 sehr locker, über die HERZFREQUENZ gesteuert (kein Tempo zu halten) → Auslaufen ${k} min HF Z1. Oder vollständige Ruhe, wenn sich das besser anfühlt.`,
    recupWhyDejaDur: "Du hast heute schon eine fordernde Einheit gemacht: Wir verdoppeln nicht. Der Fortschritt entsteht in der Erholung.",
    recupWhyRouge: (m) => `Heute verlangt dein Körper Erholung: ${m}. Eine harte Einheit um 24 h zu verschieben kostet nichts; sie zu erzwingen kostet Wochen.`,
    allegeeDetailSuffixe: "\n\n⚠️ Heute REDUZIERTE Fassung: Kürze den Hauptteil um etwa ein Drittel.",
    allegeeWhy: (m) => `Einheit bleibt, aber verkürzt: ${m}.`,
    courseFeuRouge: (m) => ` Rotes Signal heute Morgen: ${m}. Hör beim Einlaufen darauf: Wenn der Schmerz zunimmt oder deinen Laufstil verändert, geh nicht an den Start — keine Zeit ist eine Verletzung wert.`,

    suffixeSoir: " (abends)",
    whySoir: " Doppeltag: Der Hauptlauf bleibt am Abend.",
    matinTitre: "Morgenlauf",
    matinWhy: "Zweiter Lauf des Tages: derselbe Umfang wie am Stück, nur besser verarbeitet. Ermüdungstechnisch ist das geschenkter Umfang — vorausgesetzt, du läufst ihn wirklich langsam.",

    tags: {
      "Course": "Wettkampf", "Objectif": "Ziel", "Récup": "Erholung", "Veille de course": "Tag vor dem Wettkampf",
      "Affûtage": "Tapering", "Repos": "Ruhe", "Z1": "Z1", "Z2": "Z2", "Vélo": "Rad", "Long": "Lang",
      "Spécifique": "Wettkampftempo", "Progressif": "Progressiv", "Qualité": "Qualität", "Allégée": "Reduziert",
      "Endurance": "Grundlage", "Renfo": "Kraft", "Prévention": "Belastbarkeit", "VMA": "VO2max", "Seuil": "Schwelle",
      "Soir": "Abends", "Matin": "Morgens",
    },
    tagKm: (km) => `${km} km`,
    types: { "Course": "Wettkampf", "Récup": "Erholung", "Repos": "Ruhe", "Vélo": "Rad", "Sortie longue": "Langer Lauf", "VMA": "VO2max", "Seuil": "Schwelle", "Spécifique": "Wettkampftempo", "Endurance": "Locker", "Renfo": "Kraft" },
  },

  es: {
    kmEtTemps: (km, d) => (d ? `~${km} km (unos ${d})` : `~${km} km`),
    noteGAP: " ⛰️ En terreno ondulado este ritmo se entiende como GAP (ritmo ajustado al desnivel): en subida serás más lento en el crono para el mismo esfuerzo — fíate de la FC y de las sensaciones, no de la pantalla.",
    noteAffutage: " ⚠️ Semana de AFINAMIENTO: reducimos el volumen, no la intensidad.",
    noteAllegee: " ⚠️ Semana ALIGERADA: es ahora cuando el cuerpo asimila el trabajo de las 3 semanas anteriores.",
    noteCross: (p, l) => ` (de los cuales un ${p} % viene de otro deporte: ${l})`,
    motifDefaut: "semana aligerada",

    courseTitre: (c) => (c ? `🏁 ${c}` : "🏁 Día de carrera"),
    courseDetail: (a) => `Calentamiento 15 a 20 min progresivo + 3 o 4 progresiones, terminado 10 min antes de la salida.${a ? ` Sal a ${a}/km — sobre todo NO más rápido en los 2 primeros kilómetros, es el error que más caro se paga.` : ""} Vuelta a la calma 10 min trotando.`,
    courseWhy: (t) => (t ? `Es el día. Todo el bloque se ha construido para ese ${t}. Confía en tu preparación y sostén tu ritmo.` : "Es el día. Confía en tu preparación."),
    veilleTitre: "Soltura — víspera de carrera",
    veilleDetail: "20 min de rodaje muy suave FC Z1 + 3 progresiones de 80 m a ritmo de carrera. Nada más: despertamos las piernas, no las cansamos.",
    veilleDetailSansLignes: "20 min de rodaje muy suave FC Z1, nada más. Despertamos las piernas, no las cansamos.",
    veilleWhy: "La forma se construye antes, no la víspera. Una sesión más no te aportará nada y puede costarte la carrera.",
    avantVeilleTitre: "Dos días antes de la carrera",
    avantVeilleDetail: "30 min de rodaje suave FC Z1-Z2, y si acaso 4×30 s a ritmo de carrera para mantenerte tónico.",
    avantVeilleDetailSansAllure: "30 min de rodaje suave FC Z1-Z2, nada más.",
    avantVeilleWhy: "Mantenemos el contacto con el ritmo sin tocar la frescura.",
    reposCourseTitre: "Descanso post-carrera",
    reposCourseDetail: "Descanso completo. Caminar, estiramientos suaves, hidratación y alimentación cuidadas.",
    reposCourseWhy: "Una carrera es un esfuerzo máximo: el cuerpo necesita varios días para reparar.",
    recupCourseTitre: "Recuperación post-carrera",
    recupCourseDetail: "20 a 30 min de rodaje muy suave FC Z1, o descanso si las piernas siguen pesadas.",
    recupCourseWhy: "Vuelta suave: cuenta más o menos un día de recuperación por cada 3 km corridos en carrera.",

    reposTitre: "Descanso",
    reposJourRateDetail: "Descanso. Este día de la semana claramente no te va para correr — no insistimos, el volumen se traslada a otro día.",
    reposJourRateWhy: "No corriste ese día las últimas veces que estaba previsto. Un plan que no se sigue no sirve de nada: lo adaptamos a tu vida real.",
    reposIndispoDetail: "Descanso — indicaste que no puedes entrenar ese día.",
    reposIndispoWhy: "Tu plan está ajustado a tu disponibilidad real: eso es lo que lo hace sostenible.",
    reposBloqueDetail: "Descanso — bloqueaste este día.",
    reposBloqueWhy: "Sin sesión ese día, como pediste. Puedes desbloquearlo en el calendario.",
    reposAbsenceDetail: "Descanso: estás fuera ese día.",
    reposAbsenceWhy: "Ninguna sesión durante tu ausencia, y nada que recuperar: tu entrenador ha previsto la vuelta. Puedes anularla en el calendario.",
    reposEspaceDetail: "Descanso — corriste ayer.",
    reposEspaceWhy: "Durante la vuelta tras una pausa larga, un día sin correr entre dos salidas: el aliento vuelve más rápido que la tolerancia de huesos y tendones a la carga.",
    reposEtaleWhy: "Durante la vuelta, días sin correr: el aliento vuelve más rápido que la tolerancia de huesos y tendones a la carga.",
    reposCompletTitre: "Descanso completo",
    reposCompletDetail: "Descanso completo. Caminar, estiramientos suaves o movilidad si lo necesitas, nada más.",
    reposCompletWhy: "La adaptación se produce durante el descanso, no durante el esfuerzo.",
    reposFinalDetail: "Descanso. Es el momento en que el cuerpo convierte el trabajo en progreso.",
    reposFinalWhy: "Tu plan tiene en cuenta el número de sesiones que puedes asumir de verdad.",

    veloLongTitre: "Salida larga en bici",
    veloLongDetail: (e, d, c, n) => `Calentamiento ${e} min muy suave → ${d} en FC Z2, ritmo conversacional, cadencia ágil → ${c} min de vuelta a la calma. Sin ritmo objetivo: es volumen aeróbico sin impacto.${n}`,
    veloLongWhy: "El volumen aeróbico de la semana, sin las exigencias de impacto de la carrera.",
    marcheCourseTitre: "Caminar/correr",
    marcheCourseWhy: "Tu corazón ya aguanta la carrera continua; tus tendones y articulaciones todavía no. Alternar da el mismo trabajo aeróbico dividiendo los impactos, y es lo que limita el riesgo de periostitis del segundo mes.",
    mcTitre: (e, t) => `Caminar/correr · etapa ${e}/${t}`,
    mcAlternance: (n, c, m) => `5 min caminando a buen paso → Parte principal: ${n} × (${c} min de carrera muy suave / ${m} min caminando) → 5 min caminando para terminar. Corre lo bastante despacio como para poder hablar. Caminar forma parte de la sesión, no es un fracaso.`,
    mcContinu: (m) => `5 min caminando a buen paso → Parte principal: ${m} min de carrera continua muy suave → 5 min caminando para terminar. Si necesitas caminar un rato, camina y vuelve a empezar: repetir una etapa no pasa nada.`,
    mcWhy: (e, t) => `Etapa ${e} de ${t} del programa de caminar y correr: tres sesiones por etapa, luego la carrera se alarga. El objetivo: 30 minutos de carrera continua en unas diez semanas, cuidando tu cuerpo; el aliento mejora rápido, los tendones y los huesos tardan semanas. ¿Una etapa se te hace dura? Repítela, no hay prisa.`,
    renfoDebutant: `20 min, PARA EMPEZAR: plancha 3×20 s (de rodillas si hace falta), sentadillas con el peso del cuerpo 3×10, zancadas 2×8 por pierna, puente de glúteos 3×12, elevaciones de gemelos 3×12, equilibrio sobre una pierna 2×20 s. El objetivo: preparar tendones y articulaciones para los impactos de la carrera.`,
    renfoDebutantWhy: `Al principio, las lesiones afectan sobre todo a tibias, tobillos y rodillas, que encajan los impactos antes de estar preparados. Un poco de fuerza cada semana reduce claramente ese riesgo.`,
    sansImpactTitre: "Volumen sin impacto (bici o elíptica)",
    sansImpactDetail: (d) => `Unos ${d} en bici, elíptica o remo, en FC Z2 — ritmo conversacional, sin ritmo objetivo. Sustituye el rodaje de hoy: mismo tiempo de esfuerzo, cero impacto contra el suelo.`,
    sansImpactWhy: "Parte del volumen sale de la carrera para construir el motor sin repetir los impactos, hasta que la carga articular vuelva a ser sostenible.",
    longSpecTitre: "Tirada larga con bloque a ritmo",
    longSpecDetail: (e, c, a, s, p, k, n) => `Calentamiento ${e} min progresivo FC Z1→Z2 → Parte principal: ${c} en Z2${a}, luego ${s} km a ${p}/km CON LAS PIERNAS CANSADAS → Vuelta a la calma ${k} min FC Z1.${n}`,
    longSpecWhy: "El bloque a ritmo de carrera llega al FINAL de la tirada, cuando las piernas ya pesan — exactamente el estado en el que estarás en el último tercio de tu carrera. Ninguna sesión prepara mejor el día D.",
    longProgTitre: "Tirada larga progresiva",
    longProgDetail: (e, c, a, t, f, k, n) => `Calentamiento ${e} min progresivo FC Z1→Z2 → Parte principal: ${c} en Z2${a}, con los ${t} ÚLTIMOS kilómetros acelerados${f ? ` a ~${f}/km` : " un punto"} → Vuelta a la calma ${k} min FC Z1.${n}`,
    longProgWhy: "Acabar más rápido de lo que se empieza te enseña a terminar fuerte en vez de sobrevivir, y fabrica la confianza que decide un final de carrera. La progresión debe seguir siendo CÓMODA — si fuerzas, está desperdiciada.",
    longTitre: "Tirada larga",
    longDetail: (e, c, a, k, n) => `Calentamiento ${e} min progresivo FC Z1→Z2 → Parte principal: ${c} en Z2${a}, ritmo conversacional de principio a fin → Vuelta a la calma ${k} min FC Z1.${n}`,
    longWhyRaccourcie: (km, prev, m) => `Tirada larga ACORTADA a ${km} km (${prev} km previstos): ${m}. No es un retroceso — es lo que permite encadenar el resto del bloque. Volvemos a subir en cuanto desaparezca esta señal.`,
    longWhy: (km) => `Es la sesión que construye tu resistencia de fondo — ${km} km, ajustados a tu volumen actual. Debe seguir siendo fácil: si acabas roto, iba demasiado rápida.`,
    longPartSemaine: " Supone cerca de un tercio de tu semana: se alargará con tu volumen.",
    longPasDeSaut: " Su longitud parte de tu salida más larga de los últimos 30 días, para no alargarla de golpe.",
    longPourAllonger: " Si te sientes bien, córrela entera: eso permite que la siguiente se alargue.",
    longGardeFooting: " Se queda ahí para conservar un rodaje suave en tu semana.",

    qualiteTitreVMA: "Sesión de VAM",
    qualiteTitreSeuil: "Sesión de umbral",
    qualiteTitreSpecifique: "Ritmo específico del objetivo",
    suffixeAllegee: " (aligerada)",
    suffixeReprise: " (vuelta)",
    qualiteWhyReprise: (c) => `Vuelta tras ${c}: una sola sesión de calidad esta semana, de umbral y corta a propósito. Despierta el ritmo sin comerse una recuperación que aún no ha terminado: ni VMA ni carreras mientras dure. Si en el calentamiento las piernas siguen pesadas, conviértela en rodaje.`,
    courseSecondaireTitre: (n, p) => `${n} · carrera ${p}`,
    courseBDetail: "Carrera de preparación: calienta 15 min con algunas progresiones y córrela rápido pero sin entrar en rojo; es un ensayo general de tu objetivo, no el objetivo. Anota tus sensaciones y tu ritmo.",
    courseBWhy: "Una carrera B se prepara ligeramente (dos días tranquilos antes, una semana más suave) y se recupera después: sirve a tu objetivo sin comprometerlo.",
    courseCDetail: "Carrera de entrenamiento: calienta 15 min y córrela al esfuerzo de una sesión de umbral, no a tope. Vuelta a la calma 10 min.",
    courseDetailControle: "Calienta 10 a 15 min con rodaje suave. Córrela cómodo, sin forzar nunca: debes poder hablar con frases cortas de principio a fin. Dolor en el pecho, mareo o falta de aire anormal: detente. Vuelta a la calma 10 min caminando o trotando.",
    courseBDetailControle: "Carrera de preparación a esfuerzo controlado: calienta 10 a 15 min con rodaje suave y córrela cómodo, sin forzar nunca — debes poder hablar. Anota tus sensaciones.",
    courseCDetailControle: "Carrera de entrenamiento a esfuerzo controlado: calienta 10 min y córrela como un rodaje, sin forzar nunca. Vuelta a la calma 10 min.",
    courseWhyControle: "Con el antecedente declarado en tu salud, esta carrera se corre a esfuerzo controlado, sin buscar marca: solo tu médico puede levantar este límite.",
    avantVeilleWhySansAllure: "Despertamos las piernas sin tocar la frescura.",
    courseCWhy: "Una carrera C sustituye una sesión de calidad de la semana: sin puesta a punto, te sirve para entrenar en condiciones de carrera.",
    courseCEcartee: (n) => `Tu carrera «${n}» (C) queda fuera del plan: cae demasiado cerca de una carrera más importante.`,
    courseCEcarteeRecup: (n, a) => `Tu carrera «${n}» (C) queda fuera del plan: cae durante tu recuperación${a ? ` de «${a}»` : ""}.`,
    dsTitreMatin: "Doble umbral · mañana",
    dsTitreSoir: "Doble umbral · tarde",
    dsWhy: "Método noruego: dos sesiones de umbral el mismo día, ambas POR DEBAJO del umbral; es la suma la que construye el umbral, no la intensidad. Normalmente se controla con lactato; sin lactatómetro, el error clásico es correr demasiado rápido y convertirlo en dos sesiones duras. Mantén el ritmo indicado, aunque te sientas bien.",
    qualiteDetail: (e, c, k, taper, all, sl) => `Calentamiento ${e} min progresivo FC Z1→Z2${sl ? "" : " + 3 a 5 progresiones de 80 m"} → Parte principal: ${c} → Vuelta a la calma ${k} min FC Z1.${taper ? " ⚠️ Afinamiento: la sesión ya está acortada. Mantén el ritmo y no añadas nada." : ""}${all ? " ⚠️ Versión aligerada: recorta un tercio las repeticiones y mantén el ritmo. Preservamos el estímulo, no el volumen." : ""}`,
    qualiteWhySauvee: (o) => `Tu carga reciente está muy por encima de tu carga de fondo${o} — pero tu cita se acerca y una semana sin nada de ritmo específico se paga el día D. Así que: UNA sesión, acortada, mejor que ninguna. Si las sensaciones no llegan en el calentamiento, conviértela en rodaje sin culpa.`,
    qualiteWhyRecup: (m) => `Tu cuerpo se está recuperando mal ahora mismo (${m}). Mantenemos UNA sesión dura esta semana, recortada en un tercio, mejor que ninguna. Si las sensaciones no llegan en el calentamiento, conviértela en rodaje sin culpa.`,
    qualiteWhy: "La sesión de calidad de tu bloque, ajustada a tu VAM y a tu objetivo. Es la que te hace progresar.",

    enduranceTitre: "Rodaje en resistencia",
    enduranceTitreLignes: "Rodaje + progresivos",
    enduranceTitreProg: "Rodaje progresivo",
    manqueVolume: (p, c, j) => ` ⚠️ Esta semana solo suma ${p} km de los ${c} previstos: con ${j} día(s) de carrera esta semana, el resto no cabe sin alargar peligrosamente las salidas. Añade un día o baja el objetivo, pero no creas que haces ${c} km.`,
    manqueVolumeAllege: (p, c) => ` ⚠️ Esta semana solo suma ${p} km en vez de los ${c} habituales, y es INTENCIONADO: la fatiga actual ha acortado la salida larga, y los rodajes la siguen (nunca superan el 85 % de una salida larga). No es un retraso que recuperar.`,
    manqueVolumeBorne: (p, c) => ` ⚠️ Esta semana suma ${p} km de los ${c} previstos. Un límite de distancia contribuye a ello: ninguna salida supera de golpe tu más larga de los últimos 30 días. No intentes recuperar estos kilómetros.`,
    manqueVolumeRetour: (p, c) => ` ⚠️ Esta semana suma ${p} km de los ${c} previstos. Estás en fase de vuelta: las salidas se alargan y se multiplican por etapas. No añadas ni días ni kilómetros.`,
    footingProgressif: " Corre el último tercio algo más rápido que el inicio — sin forzar, dejando que el ritmo venga. Terminar fuerte se entrena.",
    lignesDroites: " Termina con 5 rectas de 100 m en progresión, recuperando andando por completo: mantiene la velocidad sin cansarte.",
    enduranceDetail: (e, c, a, k, g, s, cy) => `Calentamiento ${e} min progresivo FC Z1→Z2 → Parte principal: ${c} en Z2${a}, tienes que poder mantener una conversación → Vuelta a la calma ${k} min FC Z1.${g}${s ? " 💡 Con tu volumen, divídelo en DOS salidas en el día (mañana + tarde) en vez de un rodaje interminable." : ""}${cy}`,
    enduranceWhyTropIntense: (p) => `⚠️ Pasas el ${p} % de tu tiempo de carrera en zona 3 o más, cuando el objetivo es el 20 %. Tus rodajes van demasiado rápidos — es el freno n.º 1 al progreso. Baja hasta poder mantener una conversación completa: tiene que parecer DEMASIADO fácil.`,
    enduranceWhySortiesRapides: (p) => `⚠️ Pasas el ${p} % de tu tiempo de carrera en zona 3 o más, cuando el objetivo es el 20 %. Viene sobre todo de tus salidas rápidas. Cuentan como sesiones duras: guarda la velocidad para las sesiones previstas y no añadas otras. Este rodaje es tan suave que puedas mantener una conversación.`,
    enduranceWhyQualites: (p) => `Pasas el ${p} % de tu tiempo de carrera en zona 3 o más, para un objetivo del 20 %. Viene sobre todo de tus sesiones de calidad, previstas en el plan: no añadas otras salidas rápidas. El volumen suave reequilibra, así que haz este rodaje lento, tan suave que puedas mantener una conversación.`,
    allureRamenee: (c) => ` Tu tiempo objetivo (${c}) está por encima de tu forma actual: todavía no aguantarías su ritmo en el entrenamiento. Por eso esta sesión va al ritmo más rápido que tu forma permite hoy en esa distancia. Tu objetivo sigue guardado, y el ritmo subirá con tu forma.`,
    departRamene: (c) => ` Tu tiempo objetivo (${c}) pide más de lo que aguantas hoy en esta distancia. Sal a este ritmo, más cercano a tu forma actual: más rápido, te arriesgas a frenar antes del final. Si te sientes bien, acelera en el último tercio.`,
    enduranceWhy: (c) => c == null ? "La base aeróbica. Es el volumen fácil el que construye la forma de fondo, no las sesiones duras." : `La base aeróbica. Tu semana apunta a ~${c} km en total, sesiones incluidas — es el volumen fácil el que construye la forma de fondo, no las sesiones duras.`,
    footingBorneReprise: (km) => ` Durante tu vuelta, ningún rodaje es más largo que tu salida habitual de antes de la pausa (${km} km).`,

    renfoTitre: "Trabajo de fuerza",
    renfoAffutage: `20 a 25 min, solo MANTENIMIENTO: core 3×45 s, elevaciones de gemelos 2×15, propiocepción 2×30 s por pierna. NINGÚN salto, NINGUNA carga pesada ni serie larga cerca de la carrera — preservamos la frescura, la fuerza ya está adquirida.`,
    renfoLeger: `20 a 25 min, versión LIGERA: core 3×45 s, elevaciones de gemelos 2×15, propiocepción 2×30 s por pierna, algunos saltos cortos. Sin cargas pesadas ni series largas: es mantenimiento, no una sesión dura más.`,
    renfoBase: (s) => `35 a 45 min, CIMIENTOS: core completo (plancha, lateral, espalda) ${s}×45 s, sentadillas ${s}×12, zancadas ${s}×10 por pierna, elevaciones de gemelos ${s}×15, nordic curls de isquios ${s}×6 (solo si ya los haces; si no, puente de glúteos a una pierna 2×8), propiocepción a una pierna ${s}×30 s. Amplitud y control ante todo — es la fase en la que se construye el tendón.`,
    renfoSansSaut: `25 min, SIN SALTOS: movilidad de caderas y tobillos, core 3×30 s (plancha, lateral), puente de glúteos 2×12, sentadillas 2×12, elevaciones de gemelos lentas 2×12, equilibrio a una pierna 2×30 s por pierna. Sin saltos en esta sesión. Si un ejercicio te molesta, no lo hagas.`,
    aucunSaut: `Sin saltos en esta sesión.`,
    renfoRecup: `20 min, RECUPERACIÓN: movilidad de caderas y tobillos, core 3×30 s (plancha, lateral), puente de glúteos 2×12, propiocepción 2×30 s por pierna. Nada de saltos ni de trabajo excéntrico (nordic curls, bajadas): las fibras dañadas por la carrera aún se están reparando.`,
    renfoSpecifique: (s) => `30 a 35 min, FUERZA ÚTIL PARA CORRER: sentadillas búlgaras ${s}×8 por pierna, zancadas saltadas ${s}×8, elevaciones de gemelos a una pierna ${s}×12, nordic curls ${s}×6 (solo si ya los haces; si no, puente de glúteos a una pierna 2×8), core dinámico ${s}×40 s, saltos ${s}×10. Explosivo y corto: transferimos la fuerza a la zancada, ya no buscamos volumen. Si no sueles saltar: zancadas y gemelos sin saltos.`,
    renfoDeveloppement: (s, plus) => `30 a 40 min, DESARROLLO: core (plancha, lateral) ${s}×45 s, sentadillas ${s}×12, zancadas ${s}×10 por pierna, elevaciones de gemelos ${s}×15, nordic curls de isquios ${s}×6 (solo si ya los haces; si no, puente de glúteos a una pierna 2×8), propiocepción a una pierna ${s}×30 s. ${plus ? "Una serie más que la semana pasada — la sobrecarga progresiva vale también para la fuerza." : "Carga mantenida esta semana (asimilación)."}`,
    renfoWhy: "La palanca más estudiada para limitar el riesgo de lesión, y una ganancia directa de economía de zancada. Se periodiza como la carrera: cimientos, luego fuerza útil, y solo mantenimiento al acercarse el día D.",
    douleurOrientation: " ⚠️ DOLOR REGISTRADO: este plan reduce la intensidad, no trata nada. Si persiste o empeora, consulta a un médico o a un fisioterapeuta.",
    renfoDouleur: " ⚠️ DOLOR REGISTRADO: sáltate cualquier ejercicio que cargue la zona dolorida o despierte el dolor, y no añadas nada. Si persiste o empeora, consulta a un médico o a un fisioterapeuta.",
    renfoAxe: {
      raideur: " 🎯 ADEMÁS, tu ratio vertical es alto — subes más de lo que avanzas: comba 3×45 s, pogos 3×20, saltos en el sitio 3×10. Se busca un contacto CORTO con el suelo, no fuerza.",
      cadence: " 🎯 ADEMÁS, tu cadencia es baja — la zancada es demasiado larga y la rodilla lo absorbe: 4×1 min a +5 % de cadencia en un rodaje (metrónomo), más plancha dinámica 3×30 s.",
    },

    recupTitre: "Recuperación",
    recupDetail: (e, k, c = 25) => `Calentamiento ${e} min muy suave FC Z1 → Parte principal: ${c} min en Z1 muy fácil, pilotado por FRECUENCIA CARDÍACA (sin ritmo que mantener) → Vuelta a la calma ${k} min FC Z1. O descanso completo si lo sientes mejor.`,
    recupWhyDejaDur: "Ya has hecho una sesión exigente hoy: no doblamos. El progreso se juega en la recuperación.",
    recupWhyRouge: (m) => `Hoy tu cuerpo pide recuperación: ${m}. Aplazar una sesión dura 24 h no cuesta nada; forzarla cuesta semanas.`,
    allegeeDetailSuffixe: "\n\n⚠️ Versión ALIGERADA hoy: reduce la parte principal en torno a un tercio.",
    allegeeWhy: (m) => `Sesión mantenida pero acortada: ${m}.`,
    courseFeuRouge: (m) => ` Señal roja esta mañana: ${m}. Escúchala en el calentamiento: si el dolor aumenta o cambia tu zancada, no tomes la salida — ninguna marca vale una lesión.`,

    suffixeSoir: " (tarde)",
    whySoir: " Día doblado: la salida principal se queda por la tarde.",
    matinTitre: "Rodaje de la mañana",
    matinWhy: "Segunda salida del día: el mismo volumen que de una vez, mejor absorbido. Es volumen gratis en términos de fatiga, siempre que lo corras de verdad despacio.",

    tags: {
      "Course": "Carrera", "Objectif": "Objetivo", "Récup": "Recuperación", "Veille de course": "Víspera de carrera",
      "Affûtage": "Afinamiento", "Repos": "Descanso", "Z1": "Z1", "Z2": "Z2", "Vélo": "Bici", "Long": "Largo",
      "Spécifique": "Ritmo específico", "Progressif": "Progresivo", "Qualité": "Calidad", "Allégée": "Aligerada",
      "Endurance": "Resistencia", "Renfo": "Fuerza", "Prévention": "Solidez", "VMA": "VAM", "Seuil": "Umbral",
      "Soir": "Tarde", "Matin": "Mañana",
    },
    tagKm: (km) => `${km} km`,
    types: { "Course": "Carrera", "Récup": "Recuperación", "Repos": "Descanso", "Vélo": "Bici", "Sortie longue": "Tirada larga", "VMA": "VAM", "Seuil": "Umbral", "Spécifique": "Ritmo específico", "Endurance": "Suave", "Renfo": "Fuerza" },
  },

  pt: {
    kmEtTemps: (km, d) => (d ? `~${km} km (cerca de ${d})` : `~${km} km`),
    noteGAP: " ⛰️ Em terreno ondulado este ritmo entende-se como GAP (ritmo ajustado ao desnível): a subir vais estar mais lento no cronómetro para o mesmo esforço — guia-te pela FC e pelas sensações, não pelo mostrador.",
    noteAffutage: " ⚠️ Semana de AFINAMENTO: reduzimos o volume, não a intensidade.",
    noteAllegee: " ⚠️ Semana ALIVIADA: é agora que o corpo assimila o trabalho das 3 semanas anteriores.",
    noteCross: (p, l) => ` (dos quais ${p} % vêm de outro desporto: ${l})`,
    motifDefaut: "semana aliviada",

    courseTitre: (c) => (c ? `🏁 ${c}` : "🏁 Dia de prova"),
    courseDetail: (a) => `Aquecimento 15 a 20 min progressivo + 3 a 4 progressões, terminado 10 min antes da partida.${a ? ` Sai a ${a}/km — sobretudo NÃO mais rápido nos 2 primeiros quilómetros, é o erro que sai mais caro.` : ""} Retorno à calma 10 min a trote.`,
    courseWhy: (t) => (t ? `É o dia. Todo o bloco foi construído para esse ${t}. Confia na tua preparação e segura o teu ritmo.` : "É o dia. Confia na tua preparação."),
    veilleTitre: "Soltura — véspera de prova",
    veilleDetail: "20 min de corrida muito fácil FC Z1 + 3 progressões de 80 m a ritmo de prova. Nada mais: acordamos as pernas, não as cansamos.",
    veilleDetailSansLignes: "20 min de corrida muito fácil FC Z1, nada mais. Acordamos as pernas, não as cansamos.",
    veilleWhy: "A forma constrói-se antes, não na véspera. Uma sessão a mais não te vai dar nada e pode custar-te a prova.",
    avantVeilleTitre: "Dois dias antes da prova",
    avantVeilleDetail: "30 min de corrida fácil FC Z1-Z2, eventualmente 4×30 s a ritmo de prova para te manteres tónico.",
    avantVeilleDetailSansAllure: "30 min de corrida fácil FC Z1-Z2, nada mais.",
    avantVeilleWhy: "Mantemos o contacto com o ritmo sem mexer na frescura.",
    reposCourseTitre: "Descanso pós-prova",
    reposCourseDetail: "Descanso completo. Caminhar, alongamentos suaves, hidratação e alimentação cuidadas.",
    reposCourseWhy: "Uma prova é um esforço máximo: o corpo precisa de vários dias para reparar.",
    recupCourseTitre: "Recuperação pós-prova",
    recupCourseDetail: "20 a 30 min de corrida muito fácil FC Z1, ou descanso se as pernas ainda estiverem pesadas.",
    recupCourseWhy: "Regresso suave: conta cerca de um dia de recuperação por cada 3 km corridos em prova.",

    reposTitre: "Descanso",
    reposJourRateDetail: "Descanso. Este dia da semana claramente não te serve para correr — não insistimos, o volume passa para outro dia.",
    reposJourRateWhy: "Não correste nesse dia das últimas vezes em que estava previsto. Um plano que não se cumpre não serve de nada: adaptamo-lo à tua vida real.",
    reposIndispoDetail: "Descanso — indicaste que não podes treinar nesse dia.",
    reposIndispoWhy: "O teu plano está calibrado pela tua disponibilidade real: é isso que o torna sustentável.",
    reposBloqueDetail: "Descanso — bloqueaste este dia.",
    reposBloqueWhy: "Sem sessão nesse dia, como pediste. Podes desbloqueá-lo no calendário.",
    reposAbsenceDetail: "Descanso: estás ausente nesse dia.",
    reposAbsenceWhy: "Nenhuma sessão durante a tua ausência, e nada a recuperar: o teu treinador preparou o regresso. Podes anulá-la no calendário.",
    reposEspaceDetail: "Descanso — correste ontem.",
    reposEspaceWhy: "Durante a retoma após uma pausa longa, um dia sem correr entre duas saídas: o fôlego volta mais depressa do que a tolerância dos ossos e tendões à carga.",
    reposEtaleWhy: "Durante a retoma, dias sem correr: o fôlego volta mais depressa do que a tolerância dos ossos e tendões à carga.",
    reposCompletTitre: "Descanso completo",
    reposCompletDetail: "Descanso completo. Caminhar, alongamentos suaves ou mobilidade se sentires necessidade, nada mais.",
    reposCompletWhy: "É durante o descanso que a adaptação acontece, não durante o esforço.",
    reposFinalDetail: "Descanso. É o momento em que o corpo transforma o trabalho em progresso.",
    reposFinalWhy: "O teu plano tem em conta o número de sessões que consegues mesmo assegurar.",

    veloLongTitre: "Saída longa de bicicleta",
    veloLongDetail: (e, d, c, n) => `Aquecimento ${e} min muito fácil → ${d} em FC Z2, ritmo conversacional, cadência solta → ${c} min de retorno à calma. Sem ritmo alvo: é volume aeróbio sem impacto.${n}`,
    veloLongWhy: "O volume aeróbio da semana, sem as exigências de impacto da corrida.",
    marcheCourseTitre: "Caminhar/correr",
    marcheCourseWhy: "O teu coração já aguenta a corrida contínua; os teus tendões e articulações ainda não. Alternar dá o mesmo trabalho aeróbio dividindo os impactos, e é isso que limita o risco de periostite do segundo mês.",
    mcTitre: (e, t) => `Caminhar/correr · etapa ${e}/${t}`,
    mcAlternance: (n, c, m) => `5 min de caminhada rápida → Parte principal: ${n} × (${c} min de corrida muito leve / ${m} min de caminhada) → 5 min de caminhada para terminar. Corre devagar o suficiente para conseguires falar. Caminhar faz parte da sessão, não é um fracasso.`,
    mcContinu: (m) => `5 min de caminhada rápida → Parte principal: ${m} min de corrida contínua muito leve → 5 min de caminhada para terminar. Se precisares de caminhar um pouco, caminha e volta a correr: repetir uma etapa não faz mal.`,
    mcWhy: (e, t) => `Etapa ${e} de ${t} do programa de caminhada e corrida: três sessões por etapa, depois a corrida aumenta. O objetivo: 30 minutos de corrida contínua em cerca de dez semanas, poupando o teu corpo; o fôlego melhora depressa, tendões e ossos levam semanas. Uma etapa parece-te difícil? Repete-a, não há pressa.`,
    renfoDebutant: `20 min, PARA COMEÇAR: prancha 3×20 s (de joelhos se precisares), agachamentos com o peso do corpo 3×10, afundos 2×8 por perna, ponte de glúteos 3×12, elevações de gémeos 3×12, equilíbrio numa perna 2×20 s. O objetivo: preparar tendões e articulações para os impactos da corrida.`,
    renfoDebutantWhy: `No início, as lesões atingem sobretudo canelas, tornozelos e joelhos, que absorvem os impactos antes de estarem prontos. Um pouco de reforço todas as semanas reduz claramente esse risco.`,
    sansImpactTitre: "Volume sem impacto (bicicleta ou elíptica)",
    sansImpactDetail: (d) => `Cerca de ${d} de bicicleta, elíptica ou remo, em FC Z2 — ritmo conversacional, sem ritmo alvo. Substitui o rodagem de hoje: mesmo tempo de esforço, zero impacto no solo.`,
    sansImpactWhy: "Parte do volume sai da corrida para construir o motor sem repetir os impactos, até a carga articular voltar a ser sustentável.",
    longSpecTitre: "Longo com bloco a ritmo de prova",
    longSpecDetail: (e, c, a, s, p, k, n) => `Aquecimento ${e} min progressivo FC Z1→Z2 → Parte principal: ${c} em Z2${a}, depois ${s} km a ${p}/km COM AS PERNAS CANSADAS → Retorno à calma ${k} min FC Z1.${n}`,
    longSpecWhy: "O bloco a ritmo de prova chega no FIM do longo, quando as pernas já estão pesadas — exatamente o estado em que vais estar no último terço da tua prova. Nenhuma sessão prepara melhor o dia D.",
    longProgTitre: "Longo progressivo",
    longProgDetail: (e, c, a, t, f, k, n) => `Aquecimento ${e} min progressivo FC Z1→Z2 → Parte principal: ${c} em Z2${a}, com os ${t} ÚLTIMOS quilómetros acelerados${f ? ` a ~${f}/km` : " um patamar"} → Retorno à calma ${k} min FC Z1.${n}`,
    longProgWhy: "Acabar mais rápido do que se começou ensina-te a terminar forte em vez de sobreviver, e constrói a confiança que decide um fim de prova. A progressão tem de continuar CONFORTÁVEL — se forçares, está estragada.",
    longTitre: "Longo",
    longDetail: (e, c, a, k, n) => `Aquecimento ${e} min progressivo FC Z1→Z2 → Parte principal: ${c} em Z2${a}, ritmo conversacional do início ao fim → Retorno à calma ${k} min FC Z1.${n}`,
    longWhyRaccourcie: (km, prev, m) => `Longo ENCURTADO para ${km} km (${prev} km previstos): ${m}. Não é um recuo — é o que permite encadear o resto do bloco. Voltamos a subir assim que este sinal desaparecer.`,
    longWhy: (km) => `É a sessão que constrói a tua resistência de fundo — ${km} km, ajustados ao teu volume atual. Tem de continuar fácil: se acabares destruído, foi demasiado rápida.`,
    longPartSemaine: " Representa cerca de um terço da tua semana: vai aumentar com o teu volume.",
    longPasDeSaut: " A sua distância parte da tua corrida mais longa dos últimos 30 dias, para não a alongar de repente.",
    longPourAllonger: " Se te sentires bem, corre-a até ao fim: é isso que permite que a seguinte se alongue.",
    longGardeFooting: " Fica por aqui para manter uma corrida fácil na tua semana.",

    qualiteTitreVMA: "Sessão de VAM",
    qualiteTitreSeuil: "Sessão de limiar",
    qualiteTitreSpecifique: "Ritmo específico do objetivo",
    suffixeAllegee: " (aliviada)",
    suffixeReprise: " (retoma)",
    qualiteWhyReprise: (c) => `Retoma após ${c}: uma única sessão de qualidade esta semana, no limiar e curta de propósito. Desperta o ritmo sem comprometer uma recuperação que ainda não terminou — nem VMA nem provas enquanto durar. Se as pernas ainda estiverem pesadas no aquecimento, transforma-a em corrida fácil.`,
    courseSecondaireTitre: (n, p) => `${n} · prova ${p}`,
    courseBDetail: "Prova de preparação: aquece 15 min com algumas acelerações e corre-a depressa, mas sem entrar no vermelho; é um ensaio geral do teu objetivo, não o objetivo. Anota as sensações e o ritmo.",
    courseBWhy: "Uma prova B prepara-se de forma ligeira (dois dias calmos antes, uma semana mais leve) e recupera-se depois: serve o teu objetivo sem o comprometer.",
    courseCDetail: "Prova de treino: aquece 15 min e corre-a ao esforço de uma sessão de limiar, não no máximo. Retorno à calma 10 min.",
    courseDetailControle: "Aquece 10 a 15 min em corrida leve. Corre-a à vontade, sem nunca forçar: deves conseguir falar em frases curtas do início ao fim. Dor no peito, mal-estar ou falta de ar anormal: para. Retorno à calma 10 min a andar ou a trotar.",
    courseBDetailControle: "Prova de preparação com esforço controlado: aquece 10 a 15 min em corrida leve e corre-a à vontade, sem nunca forçar — deves conseguir falar. Regista as tuas sensações.",
    courseCDetailControle: "Prova de treino com esforço controlado: aquece 10 min e corre-a como uma corrida leve, sem nunca forçar. Retorno à calma 10 min.",
    courseWhyControle: "Com o antecedente declarado na tua saúde, esta prova corre-se com esforço controlado, sem marca a procurar: só o teu médico pode levantar este limite.",
    avantVeilleWhySansAllure: "Acordamos as pernas sem mexer na frescura.",
    courseCWhy: "Uma prova C substitui uma sessão de qualidade da semana: sem afinamento, serve para treinar em condições de prova.",
    courseCEcartee: (n) => `A tua prova «${n}» (C) fica fora do plano: está demasiado perto de uma prova mais importante.`,
    courseCEcarteeRecup: (n, a) => `A tua prova «${n}» (C) fica fora do plano: cai durante a tua recuperação${a ? ` de «${a}»` : ""}.`,
    dsTitreMatin: "Duplo limiar · manhã",
    dsTitreSoir: "Duplo limiar · tarde",
    dsWhy: "Método norueguês: duas sessões de limiar no mesmo dia, ambas ABAIXO do limiar; é a soma que constrói o limiar, não a intensidade. Normalmente controla-se com lactato; sem lactatómetro, o erro clássico é correr depressa demais e transformá-la em duas sessões duras. Mantém o ritmo indicado, mesmo que te sintas bem.",
    qualiteDetail: (e, c, k, taper, all, sl) => `Aquecimento ${e} min progressivo FC Z1→Z2${sl ? "" : " + 3 a 5 progressões de 80 m"} → Parte principal: ${c} → Retorno à calma ${k} min FC Z1.${taper ? " ⚠️ Afinamento: a sessão já está encurtada. Mantém o ritmo e não acrescentes nada." : ""}${all ? " ⚠️ Versão aliviada: corta um terço das repetições e mantém o ritmo. Preservamos o estímulo, não o volume." : ""}`,
    qualiteWhySauvee: (o) => `A tua carga recente está muito acima da tua carga de fundo${o} — mas a tua prova aproxima-se e uma semana sem qualquer ritmo específico paga-se no dia D. Portanto: UMA sessão, encurtada, em vez de nenhuma. Se as sensações não aparecerem no aquecimento, transforma-a em corrida fácil sem culpa.`,
    qualiteWhyRecup: (m) => `O teu corpo está a recuperar mal neste momento (${m}). Mantemos UMA sessão dura esta semana, encurtada em um terço, em vez de nenhuma. Se as sensações não aparecerem no aquecimento, transforma-a em corrida fácil sem culpa.`,
    qualiteWhy: "A sessão de qualidade do teu bloco, ajustada à tua VAM e ao teu objetivo. É ela que te faz progredir.",

    enduranceTitre: "Corrida em resistência",
    enduranceTitreLignes: "Corrida + acelerações",
    enduranceTitreProg: "Corrida progressiva",
    manqueVolume: (p, c, j) => ` ⚠️ Esta semana só soma ${p} km dos ${c} previstos: com ${j} dia(s) de corrida esta semana, o resto não cabe sem alongar perigosamente os treinos. Acrescenta um dia ou baixa o objetivo, mas não penses que fazes ${c} km.`,
    manqueVolumeAllege: (p, c) => ` ⚠️ Esta semana só soma ${p} km em vez dos ${c} habituais, e é INTENCIONAL: o cansaço atual encurtou o treino longo, e as corridas leves acompanham (nunca passam de 85 % de um treino longo). Não é um atraso a recuperar.`,
    manqueVolumeBorne: (p, c) => ` ⚠️ Esta semana soma ${p} km dos ${c} previstos. Um limite de distância contribui para isso: nenhuma corrida ultrapassa de repente a tua mais longa dos últimos 30 dias. Não tentes recuperar estes quilómetros.`,
    manqueVolumeRetour: (p, c) => ` ⚠️ Esta semana soma ${p} km dos ${c} previstos. Estás em fase de regresso: as corridas ficam mais longas e mais frequentes por etapas. Não acrescentes nem dias nem quilómetros.`,
    footingProgressif: " Corre o último terço um pouco mais rápido do que o início — sem forçar, deixando o ritmo vir. Acabar forte treina-se.",
    lignesDroites: " Termina com 5 acelerações de 100 m, recuperando a andar por completo: mantém a velocidade sem cansar.",
    enduranceDetail: (e, c, a, k, g, s, cy) => `Aquecimento ${e} min progressivo FC Z1→Z2 → Parte principal: ${c} em Z2${a}, tens de conseguir manter uma conversa → Retorno à calma ${k} min FC Z1.${g}${s ? " 💡 Com o teu volume, divide em DUAS saídas no dia (manhã + tarde) em vez de uma corrida interminável." : ""}${cy}`,
    enduranceWhyTropIntense: (p) => `⚠️ Passas ${p} % do teu tempo de corrida em zona 3 ou acima, quando o alvo são 20 %. As tuas corridas fáceis vão depressa demais — é o travão n.º 1 ao progresso. Abranda até conseguires manter uma conversa completa: é suposto parecer DEMASIADO fácil.`,
    enduranceWhySortiesRapides: (p) => `⚠️ Passas ${p} % do teu tempo de corrida em zona 3 ou acima, quando o alvo são 20 %. Vem sobretudo das tuas saídas rápidas. Contam como sessões duras: guarda a velocidade para as sessões previstas e não acrescentes outras. Esta corrida é fácil, ao ponto de conseguires manter uma conversa.`,
    enduranceWhyQualites: (p) => `Passas ${p} % do teu tempo de corrida em zona 3 ou acima, para um alvo de 20 %. Vem sobretudo das tuas sessões de qualidade, previstas no plano: não acrescentes outras saídas rápidas. O volume fácil reequilibra, por isso faz esta corrida devagar, ao ponto de conseguires manter uma conversa.`,
    allureRamenee: (c) => ` O teu tempo pretendido (${c}) está acima da tua forma atual: ainda não aguentarias o seu ritmo no treino. Por isso, esta sessão é ao ritmo mais rápido que a tua forma permite hoje nessa distância. O teu objetivo continua guardado, e o ritmo vai subir com a tua forma.`,
    departRamene: (c) => ` O teu tempo pretendido (${c}) pede mais do que consegues manter hoje nesta distância. Parte a este ritmo, mais próximo da tua forma atual: mais depressa, arriscas-te a abrandar antes do fim. Se te sentires bem, acelera no último terço.`,
    enduranceWhy: (c) => c == null ? "A base aeróbia. É o volume fácil que constrói a forma de fundo, não as sessões duras." : `A base aeróbia. A tua semana aponta para ~${c} km no total, sessões incluídas — é o volume fácil que constrói a forma de fundo, não as sessões duras.`,
    footingBorneReprise: (km) => ` Durante a tua retoma, nenhuma corrida fácil é mais longa do que a tua corrida habitual de antes da pausa (${km} km).`,

    renfoTitre: "Reforço muscular",
    renfoAffutage: `20 a 25 min, só MANUTENÇÃO: core 3×45 s, elevações de gémeos 2×15, propriocepção 2×30 s por perna. NENHUM salto, NENHUMA carga pesada nem série longa perto da prova — preservamos a frescura, a força já está adquirida.`,
    renfoLeger: `20 a 25 min, versão LEVE: core 3×45 s, elevações de gémeos 2×15, propriocepção 2×30 s por perna, alguns saltos curtos. Sem cargas pesadas nem séries longas: é manutenção, não mais uma sessão dura.`,
    renfoBase: (s) => `35 a 45 min, FUNDAÇÕES: core completo (prancha, lateral, costas) ${s}×45 s, agachamentos ${s}×12, afundos ${s}×10 por perna, elevações de gémeos ${s}×15, nordic curls de isquiotibiais ${s}×6 (só se já os fazes; senão, ponte de glúteos numa perna 2×8), propriocepção a uma perna ${s}×30 s. Amplitude e controlo acima de tudo — é a fase em que se constrói o tendão.`,
    renfoSansSaut: `25 min, SEM SALTOS: mobilidade das ancas e dos tornozelos, core 3×30 s (prancha, lateral), ponte de glúteos 2×12, agachamentos 2×12, elevações de gémeos lentas 2×12, equilíbrio numa perna 2×30 s por perna. Sem saltos nesta sessão. Se um exercício te incomodar, não o faças.`,
    aucunSaut: `Sem saltos nesta sessão.`,
    renfoRecup: `20 min, RECUPERAÇÃO: mobilidade de ancas e tornozelos, core 3×30 s (prancha, lateral), ponte de glúteos 2×12, propriocepção 2×30 s por perna. Nada de saltos nem de trabalho excêntrico (nordic curls, descidas): as fibras danificadas pela prova ainda estão a recuperar.`,
    renfoSpecifique: (s) => `30 a 35 min, FORÇA ÚTIL À CORRIDA: agachamentos búlgaros ${s}×8 por perna, afundos saltados ${s}×8, elevações de gémeos a uma perna ${s}×12, nordic curls ${s}×6 (só se já os fazes; senão, ponte de glúteos numa perna 2×8), core dinâmico ${s}×40 s, saltos ${s}×10. Explosivo e curto: transferimos a força para a passada, já não procuramos volume. Se não estás habituado a saltos: afundos e gémeos sem saltar.`,
    renfoDeveloppement: (s, plus) => `30 a 40 min, DESENVOLVIMENTO: core (prancha, lateral) ${s}×45 s, agachamentos ${s}×12, afundos ${s}×10 por perna, elevações de gémeos ${s}×15, nordic curls de isquiotibiais ${s}×6 (só se já os fazes; senão, ponte de glúteos numa perna 2×8), propriocepção a uma perna ${s}×30 s. ${plus ? "Uma série a mais do que na semana passada — a sobrecarga progressiva vale também para o reforço." : "Carga mantida esta semana (assimilação)."}`,
    renfoWhy: "A alavanca mais estudada para limitar o risco de lesão, e um ganho direto de economia de passada. Periodiza-se como a corrida: fundações, depois força útil, e simples manutenção à medida que o dia D se aproxima.",
    douleurOrientation: " ⚠️ DOR REGISTADA: este plano reduz a intensidade, não trata nada. Se persistir ou piorar, consulta um médico ou um fisioterapeuta.",
    renfoDouleur: " ⚠️ DOR REGISTADA: salta qualquer exercício que solicite a zona dorida ou desperte a dor, e não acrescentes nada. Se persistir ou piorar, consulta um médico ou um fisioterapeuta.",
    renfoAxe: {
      raideur: " 🎯 ALÉM DISSO, o teu rácio vertical é alto — sobes mais do que avanças: corda 3×45 s, pogos 3×20, saltos no lugar 3×10. Procura um contacto CURTO com o solo, não força.",
      cadence: " 🎯 ALÉM DISSO, a tua cadência é baixa — a passada é longa demais e o joelho absorve: 4×1 min a +5 % de cadência num treino leve (metrónomo), mais prancha dinâmica 3×30 s.",
    },

    recupTitre: "Recuperação",
    recupDetail: (e, k, c = 25) => `Aquecimento ${e} min muito suave FC Z1 → Parte principal: ${c} min em Z1 muito fácil, guiado pela FREQUÊNCIA CARDÍACA (sem ritmo a cumprir) → Retorno à calma ${k} min FC Z1. Ou descanso completo se te souber melhor.`,
    recupWhyDejaDur: "Já fizeste hoje uma sessão exigente: não duplicamos. O progresso joga-se na recuperação.",
    recupWhyRouge: (m) => `Hoje o teu corpo pede recuperação: ${m}. Adiar uma sessão dura 24 h não custa nada; forçá-la custa semanas.`,
    allegeeDetailSuffixe: "\n\n⚠️ Versão ALIVIADA hoje: reduz a parte principal em cerca de um terço.",
    allegeeWhy: (m) => `Sessão mantida mas encurtada: ${m}.`,
    courseFeuRouge: (m) => ` Sinal vermelho esta manhã: ${m}. Ouve-o no aquecimento: se a dor aumentar ou mudar a tua passada, não alinhes à partida — nenhum tempo vale uma lesão.`,

    suffixeSoir: " (tarde)",
    whySoir: " Dia duplicado: a saída principal fica ao fim do dia.",
    matinTitre: "Corrida da manhã",
    matinWhy: "Segunda saída do dia: o mesmo volume que de uma só vez, melhor absorvido. Em termos de fadiga é volume grátis, desde que a corras mesmo devagar.",

    tags: {
      "Course": "Prova", "Objectif": "Objetivo", "Récup": "Recuperação", "Veille de course": "Véspera de prova",
      "Affûtage": "Afinamento", "Repos": "Descanso", "Z1": "Z1", "Z2": "Z2", "Vélo": "Bicicleta", "Long": "Longo",
      "Spécifique": "Ritmo específico", "Progressif": "Progressivo", "Qualité": "Qualidade", "Allégée": "Aliviada",
      "Endurance": "Resistência", "Renfo": "Reforço", "Prévention": "Solidez", "VMA": "VAM", "Seuil": "Limiar",
      "Soir": "Tarde", "Matin": "Manhã",
    },
    tagKm: (km) => `${km} km`,
    types: { "Course": "Prova", "Récup": "Recuperação", "Repos": "Descanso", "Vélo": "Bicicleta", "Sortie longue": "Longo", "VMA": "VAM", "Seuil": "Limiar", "Spécifique": "Ritmo específico", "Endurance": "Fácil", "Renfo": "Reforço" },
  },
};

/**
 * Libellé affiché d'un type de séance. Un type inconnu (séance publiée à la main par
 * le coach) est rendu TEL QUEL : mieux vaut un mot français qu'une étiquette vide.
 */
export function libelleType(type: string, lang: Lang): string {
  return (PLAN_T[lang] ?? PLAN_T.fr).types[type] ?? PLAN_T.fr.types[type] ?? type;
}
