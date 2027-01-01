/**
 * LES FICHES D'INDICATEURS — fonctions PURES (04/10/2026).
 *
 * Chaque fiche part des MÊMES fonctions et des MÊMES séances que la carte du tableau de
 * bord (les 40 dernières, comme `app/dashboard/page.tsx`) : la page détaillée ne peut pas
 * annoncer un autre chiffre que la carte qui y mène. L'historique long (`historique`,
 * `vfc`) ne sert qu'aux graphiques. Aucun texte n'est inventé : tout découle des chiffres.
 */
import { niveauFraicheur, TSB_ALLEGE } from "@/lib/coach/seuilsCharge";
import type { Lang } from "@/lib/i18n/translations";
import { compteARebours } from "@/lib/i18n/compteARebours";
import type { HRVData, Workout } from "@/types";
import { TEXTES } from "./textes";
import { JOURJ_T } from "@/lib/coach/jourJI18n";
import type { CleIndicateur, Composante, Fiche, Point, Ton } from "./types";
import { computeDiscipline, etatPhysiologique, statsVfc, isQualityWorkout } from "@/lib/dashboard/discipline";
import { NOM_METRIQUE, ZONE_NORMALE_VFC, type MetriqueVfc } from "@/lib/health/vfc";
import { computeForme, socleDesSeances, type VolumeLu } from "@/lib/dashboard/forme";
import { computeLoad, type SeanceCharge } from "@/lib/dashboard/charge";
import { courseEnVue, enReprise, etatEntrainement, FENETRE_AFFUTAGE_JOURS, sansEtat } from "@/lib/dashboard/etatEntrainement";
import { ETAT_T } from "@/components/profile/etatEntrainementI18n";
import { decaleJour } from "@/lib/streak/compute";
import { computeHrZones } from "@/lib/dashboard/zones";
import { computeWeeklyTrend, volumeDemontre, volumePourLaCarte } from "@/lib/dashboard/semaines";
import { ageJours, dansFenetre } from "@/lib/dashboard/fenetre";
import { loadRisk, chargesQuotidiennes, predictRaceSec, raceProjection, fmtTime, fmtPaceSec } from "@/lib/running/fitness";
import { vdotDeVma, preparationLongue, facteurSocle } from "@/lib/running/vdot";
import { robustWeeklyKm } from "@/lib/running/volume";
import { isRun } from "@/lib/intervals/sport";
import { cleanActivityName } from "@/lib/utils/activityName";
import { T as DICO, fill } from "@/lib/i18n/translations";
import type { SourceVma } from "@/lib/dashboard/vmaAffichee";

export type DonneesFiche = {
  lang: Lang;
  /** Le jour civil de l'athlète, « AAAA-MM-JJ ». */
  aujourdhui: string;
  maintenant?: number;
  /** Les 40 dernières séances — EXACTEMENT celles de la carte. */
  seances: Workout[];
  /** Les séances des 120 jours de la VMA : les chronos qui bornent les prédictions (`socleDesSeances`). */
  seancesChronos?: { date: string; sport?: string | null; distance_km?: number | null; duration_seconds?: number | null }[] | null;
  /** ~4 mois de séances, pour les graphiques seulement. */
  historique: Workout[];
  /** Mesures de VFC, de la plus récente à la plus ancienne — PASSÉES PAR `serieVfc` : une
   *  seule mesure, `physiological_state` relatif à la base de l'athlète. */
  vfc: Pick<HRVData, "date" | "hrv_ms" | "physiological_state">[];
  /** La mesure de cette série : rMSSD, ou SDNN (Apple Watch en réglages par défaut). */
  metriqueVfc?: MetriqueVfc | null;
  /** Nuits, de la plus récente à la plus ancienne. */
  sommeil: { date: string; sleep_score: number | null; total_sleep_min: number | null }[];
  charge: SeanceCharge[];
  vma: { vma: number; source: SourceVma | null };
  /** Test VMA à éviter (`testVmaAEviter` : avis médical attendu, marche-course, lecture en panne). */
  testVmaExclu?: boolean;
  /** Une séance de qualité n'est pas à suggérer (`qualiteAEviterDe` : test VMA à éviter, ou plan du coach
   *  sans qualité cette semaine) : la fiche VFC ne dit plus « bon jour pour la qualité » (audit santé, 30/11/2026). */
  qualiteExclue?: boolean;
  /** Pas de chrono sur la fiche Objectif (23/12/2026) : l'avis d'un médecin est attendu, ou la santé est illisible. */
  sansChrono?: "attente" | "illisible" | null;
  /** Antécédent qui interdit l'effort maximal (`lib/health/effortMaximal`), ou profil illisible : aucune séance de VMA conseillée. */
  effortMaxInterdit?: boolean;
  /** Coureur guidé à la sensation (`pilotageSensation`) : ni allure ni cible cardiaque dans son plan. */
  sensation?: boolean;
  /** Antécédent qui interdit TOUTE intensité (`intensiteInterdite`), ou profil illisible : pas de très longue sortie conseillée non plus. */
  sansIntensite?: boolean;
  /** Le cadre de santé DU MOMENT écarte tout effort dur (`effortDurExcluPour` : avis médical attendu, douleur active,
   *  marche-course, reprise après un arrêt, consignes du kiné, lecture en panne) : ni séance dure, ni « fais mieux », ni longue sortie conseillées. */
  effortDurExclu?: boolean;
  /** Les antécédents n'ont pas pu être lus : même prudence, mais aucune fiche n'affirme un antécédent (23/12/2026). */
  profilIllisible?: boolean;
  objectif: { race: string; distanceKm: number; raceDate: string; targetSeconds: number; targetTime: string } | null;
  plan: { start_date?: string | null; created_at?: string | null; race_date?: string | null } | null;
  fcRepos: number | null;
  /** Les journées jugées par la série (lib/streak) : l'assiduité les lit, comme la carte. */
  serie?: { date: string; verdict: string }[] | null;
};

const LOC: Record<Lang, string> = { fr: "fr-FR", en: "en-GB", de: "de-DE", es: "es-ES", pt: "pt-PT" };
const nb = (lang: Lang, x: number, d = 0) =>
  (Number.isFinite(x) ? x : 0).toLocaleString(LOC[lang], { minimumFractionDigits: d, maximumFractionDigits: d });
const signe = (lang: Lang, x: number, d = 0) => `${x > 0 ? "+" : x < 0 ? "−" : ""}${nb(lang, Math.abs(x), d)}`;
const midi = (iso: string) => new Date(`${String(iso).slice(0, 10)}T12:00:00Z`);
const dateLongue = (lang: Lang, iso: string) => new Intl.DateTimeFormat(LOC[lang], { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }).format(midi(iso));
const dateCourte = (lang: Lang, iso: string) => new Intl.DateTimeFormat(LOC[lang], { day: "numeric", month: "long", timeZone: "UTC" }).format(midi(iso));
const dateMini = (lang: Lang, iso: string) => new Intl.DateTimeFormat(LOC[lang], { day: "2-digit", month: "2-digit", timeZone: "UTC" }).format(midi(iso));
const decale = (iso: string, n: number) => { const d = midi(iso); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const joursEntre = (de: string, a: string) => Math.round((midi(a).getTime() - midi(de).getTime()) / 864e5);
/** Un écart de temps lisible : « 22 s », « 1 min », « 1 min 05 », au-delà le format des chronos. */
export const ecartTemps = (sec: number) => {
  const s = Math.round(Math.abs(Number.isFinite(sec) ? sec : 0));
  return s < 60 ? `${s} s` : s < 3600 ? `${Math.floor(s / 60)} min${s % 60 ? ` ${String(s % 60).padStart(2, "0")}` : ""}` : fmtTime(s);
};
const tonScore = (n: number): Ton => (n >= 80 ? "excellent" : n >= 60 ? "bon" : n >= 40 ? "moyen" : "alerte");
const dansPlage = (v: number, de: number, a: number) => v >= de && v <= a;
/** Aucun effort dur à conseiller : l'antécédent (ou le profil illisible), ou le cadre de santé du moment. */
const horsEffortDur = (d: DonneesFiche) => !!d.effortMaxInterdit || !!d.effortDurExclu || !!d.sansChrono;
/** Jours avant la course préparée (l'objectif, sinon le plan), négatif si elle est passée, `null` sans date. */
const joursAvantCourse = (d: DonneesFiche) => {
  const course = d.objectif?.raceDate ?? d.plan?.race_date ?? null;
  return course ? joursEntre(d.aujourdhui, course) : null;
};
/** ⚠️ TROIS SEMAINES AVANT LA COURSE, UN SEUL CONSEIL : LE PLAN (28/12/2026). Les fiches disaient « séance clé », « baisse le
 *  volume de 40 à 60 % » ou « augmente de 10 % » selon la page. Le plan règle déjà l'affûtage, une à trois semaines
 *  selon la distance (`semainesAffutage`) : la fiche ne donne plus sa propre dose. */
const courseApproche = (d: DonneesFiche) => courseEnVue(joursAvantCourse(d));
/** Aucune séance de qualité à SUGGÉRER : la règle des fiches VFC et Charge (`qualiteAEviterDe`), le cadre de santé, ou une course proche. */
const sansQualite = (d: DonneesFiche) => !!d.qualiteExclue || horsEffortDur(d) || courseApproche(d);
/** Aucune sortie à ALLONGER : à la sensation, sans intensité permise, ou cadre de santé du moment. L'effort maximal interdit
 *  SEUL ne l'écarte pas (le coach y garde la sortie longue : « ni VMA ni test, une séance au seuil bas au plus »). */
const sansLongue = (d: DonneesFiche) => !!d.sensation || !!d.sansIntensite || !!d.effortDurExclu;
/** Les conseils, sans doublon (plusieurs conseils écartés deviennent le même « suis ton plan »). */
const uniques = (l: string[]) => l.filter((c, i) => l.indexOf(c) === i);

/** Le volume que reçoit la carte de l'accueil : les mêmes séances (dix semaines) et le même volume démontré. */
const volumeLuDe = (d: DonneesFiche): VolumeLu => ({ seances: volumePourLaCarte(d.historique, d.aujourdhui), demontreKm: volumeDemontre(d.historique, d.aujourdhui) });

/** Ce que la carte calcule, rassemblé une fois : sommeil frais, discipline, forme, VFC. */
function contexte(d: DonneesFiche) {
  const maintenant = d.maintenant ?? Date.now();
  const s0 = d.sommeil[0];
  // Même règle que la carte : une nuit de plus de deux jours ne décrit plus la forme du jour.
  // En jours CIVILS, la nuit d'hier ou d'aujourd'hui — exactement la règle de la carte
  // (`freshSleep`) : 48 h d'horloge gardaient une nuit de plus que le tableau de bord.
  const ageNuit = s0?.date ? ageJours(String(s0.date), d.aujourdhui) : null;
  const sommeilFrais = s0 && ageNuit != null && ageNuit >= 0 && ageNuit <= 1 && s0.sleep_score != null
    ? { sleep_score: Number(s0.sleep_score), total_sleep_min: Number(s0.total_sleep_min) || 0 } : null;
  // Même règle que la carte (`etatPhysiologique`) : sinon le score discipline différerait.
  // Le jour de l'athlète, comme la carte : sinon l'âge de la VFC diffère d'un jour la nuit.
  const etat = etatPhysiologique(d.vfc, maintenant, d.aujourdhui);
  // La série (ce que le coach a prescrit) : l'assiduité la lit, comme sur la carte.
  const disc = computeDiscipline(d.seances, d.vfc.slice(0, 14) as HRVData[], sommeilFrais, etat, { aujourdhui: d.aujourdhui, serie: d.serie ?? null });
  const forme = computeForme(d.seances, d.vma.vma, disc.recovery, disc.consistency,
    d.objectif ? { distanceKm: d.objectif.distanceKm ?? null, targetSeconds: d.objectif.targetSeconds ?? null } : null, d.aujourdhui, volumeLuDe(d));
  const vfc = statsVfc(d.vfc, maintenant, d.aujourdhui);
  return { maintenant, sommeilFrais, disc, forme, vfc };
}

function reperesActifs(lignes: [string, string][], tons: Ton[], actif: number) {
  return lignes.map(([libelle, plage], i) => ({ libelle, plage, ton: tons[i], actif: i === actif }));
}

// ── 1. SCORE DE FORME ────────────────────────────────────────────────────────────
function forme(d: DonneesFiche): Fiche {
  const T = TEXTES[d.lang], t = T.forme, L = d.lang;
  const { forme: f, disc } = contexte(d);
  const base: Fiche = { cle: "forme", titre: t.titre, mesure: t.mesure, valeur: "—", verdict: "", calcul: [], conseils: [], pourquoi: t.pourquoi };
  if (!f.hasData) return { ...base, vide: T.commun.vide };
  const x = f.details;
  // Le score reste ; le chrono visé et le prédit ne sont pas cités tant que l'avis d'un médecin est attendu (23/12/2026).
  const sansChrono = d.sansChrono ? DICO[L][d.sansChrono === "attente" ? "obj.sansChronoAttente" : "obj.sansChronoIllisible"] + "." : null;
  const comps = [
    { cle: "endurance", libelle: t.endurance, val: f.endurance, detail: t.dEndurance(nb(L, x.plusLongueKm, 1), nb(L, x.refLongueKm), nb(L, x.volumeMoyenKm, 1), nb(L, x.refVolumeKm)) },
    { cle: "vitesse", libelle: t.vitesse, val: f.speed, detail: f.speed == null ? t.dVitesseInconnue
      : x.modeVitesse === "objectif" && x.chronoPreditSec && d.objectif
      ? sansChrono ?? t.dVitesseObjectif(fmtTime(x.chronoPreditSec), d.objectif.targetTime) : t.dVitesseVma(nb(L, d.vma.vma, 1)) },
    { cle: "recuperation", libelle: t.recuperation, val: f.recovery, detail: t.dRecup(disc.details.sommeil != null ? nb(L, disc.details.sommeil) : null, disc.details.signalVfc != null ? nb(L, disc.details.signalVfc) : null) },
    { cle: "regularite", libelle: t.regularite, val: f.regularity, detail: t.dRegularite(disc.details.tenues, disc.details.jugees) },
  ];
  // Une composante sans mesure (`null`) n'est ni le point fort ni le point faible.
  const tries = comps.filter((c): c is typeof c & { val: number } => c.val != null).sort((a, b) => b.val - a.val);
  const fort = tries[0], faible = tries[tries.length - 1];
  const plat = fort.val - faible.val < 5;
  const rate = T.rate(f.total);
  const conseils: string[] = [];
  // Le conseil vise TOUJOURS le point faible que le verdict désigne (sinon la page dirait
  // « à travailler : endurance » puis « profil équilibré »), puis le suivant s'il est sous 80.
  const aTravailler = tries.slice().reverse().filter((c, i) => i === 0 || c.val < 80).slice(0, 2);
  // « En attendant son avis, ne cours pas » : ni séance de qualité, ni sortie longue conseillée à côté.
  if (sansChrono) conseils.push(sansChrono);
  else if (plat) conseils.push(t.conseilEquilibre);
  else for (const c of aTravailler) {
    // Ni « allonge ta sortie longue » à qui elle n'est pas à allonger, ni « garde un peu d'allure spécifique » ou « une
    // séance de qualité par semaine » à qui la qualité n'est pas à suggérer (23/12/2026) : son plan, tel qu'il est.
    if (c.cle === "endurance") conseils.push(sansLongue(d) || courseApproche(d) ? T.charge.conseilSuisPlan : t.conseilEndurance(nb(L, x.refLongueKm)));
    if (c.cle === "vitesse") conseils.push(sansQualite(d) ? T.charge.conseilSuisPlan : t.conseilVitesse);
    if (c.cle === "recuperation") conseils.push(t.conseilRecuperation);
    if (c.cle === "regularite") conseils.push(d.effortDurExclu || courseApproche(d) ? T.charge.conseilSuisPlan : t.conseilRegularite);
  }
  if (!conseils.length) conseils.push(t.conseilEquilibre);
  const lues = volumeLuDe(d).seances;
  const nRuns = (lues.length ? lues : d.seances).filter((w) => isRun(w.sport) && dansFenetre(w.date, 42, d.aujourdhui)).length;
  return {
    ...base,
    valeur: String(f.total), unite: "/100",
    statut: { libelle: rate, ton: tonScore(f.total) },
    verdict: t.verdict(String(f.total), rate, `${fort.libelle} (${fort.val} %)`, plat ? null : `${faible.libelle} (${faible.val} %)`),
    base: T.commun.seances(nRuns, 42),
    composantes: comps.map((c): Composante => c.val == null
      ? { libelle: c.libelle, valeur: "—", ton: "neutre", detail: c.detail }
      : { libelle: c.libelle, valeur: String(c.val), unite: "%", part: c.val, ton: tonScore(c.val), detail: c.detail }),
    calcul: [
      t.cTotal(String(f.endurance), String(f.speed ?? "—"), String(f.recovery ?? "—"), String(f.regularity ?? "—"), String(f.total)),
      t.cEndurance(nb(L, x.plusLongueKm, 1), nb(L, x.refLongueKm), nb(L, x.volumeMoyenKm, 1), nb(L, x.refVolumeKm), String(f.endurance)),
      f.speed == null ? t.dVitesseInconnue
        : x.modeVitesse === "objectif" && x.chronoPreditSec && d.objectif
        ? (sansChrono ? `${t.vitesse} : ${f.speed} %. ${sansChrono}` : t.cVitesseObjectif(d.objectif.targetTime, fmtTime(x.chronoPreditSec), String(f.speed)))
        : t.cVitesseVma(nb(L, d.vma.vma, 1), String(f.speed)),
      t.cRecup(String(f.recovery ?? "—")),
      t.cRegularite(disc.details.tenues, disc.details.jugees, String(f.regularity ?? "—")),
    ],
    reperes: { titre: T.commun.reperes, lignes: reperesActifs(t.reperes, ["excellent", "bon", "moyen", "alerte"], f.total >= 80 ? 0 : f.total >= 60 ? 1 : f.total >= 40 ? 2 : 3) },
    conseils: uniques(conseils),
    liens: [{ libelle: T.commun.voirPlan, href: "/dashboard/calendrier" }, { libelle: T.commun.voirCours, href: "/dashboard/cours" }],
  };
}

// ── 2. VFC ───────────────────────────────────────────────────────────────────────
function vfc(d: DonneesFiche): Fiche {
  const T = TEXTES[d.lang], t = T.vfc, L = d.lang;
  const { vfc: s, sommeilFrais } = contexte(d);
  const base: Fiche = { cle: "vfc", titre: t.titre, mesure: t.mesure, valeur: "—", verdict: "", calcul: [], conseils: [], pourquoi: t.pourquoi,
    sources: ["Plews D. J. et al. — Training adaptation and heart rate variability in elite endurance athletes, Sports Medicine, 2013.", "Kiviniemi A. M. et al. — Endurance training guided individually by daily heart rate variability, Eur J Appl Physiol, 2007."] };
  if (s.dernier == null || s.base == null) return { ...base, vide: T.commun.vide };
  // La zone normale (± 6 %) est CELLE de l'état physiologique (lib/health/vfc) : la fiche ne
  // peut pas dire « dans ta normale » quand l'état dit « récupération ».
  const ecart = s.ecart ?? 0, pct = (ecart / s.base) * 100, seuil = s.base * (1 - ZONE_NORMALE_VFC);
  const etat: "ancienne" | "auDessus" | "normale" | "sous" = !s.fraiche ? "ancienne" : ecart >= 0 ? "auDessus" : pct >= -ZONE_NORMALE_VFC * 100 ? "normale" : "sous";
  const statut = { ancienne: { libelle: t.ancienne, ton: "neutre" as Ton }, auDessus: { libelle: t.auDessus, ton: "excellent" as Ton }, normale: { libelle: t.normale, ton: "bon" as Ton }, sous: { libelle: t.sous, ton: "alerte" as Ton } }[etat];
  const v = nb(L, s.dernier), b = nb(L, s.base), e = nb(L, Math.abs(ecart));
  const verdict = etat === "ancienne" ? t.verdictAncienne(v, s.jours ?? 0)
    : etat === "auDessus" ? (sansQualite(d) ? t.verdictAuDessusSansQualite(v, e, b) : t.verdictAuDessus(v, e, b)) : etat === "normale" ? t.verdictNormale(v, e, b) : t.verdictSous(v, e, b);
  // Le graphe : jusqu'à 60 mesures, et la moyenne glissante de 7 mesures.
  const mesures = d.vfc.slice(0, 60).filter((h) => h.hrv_ms != null).reverse();
  const points: Point[] = mesures.map((h) => ({ date: dateMini(L, h.date), valeur: Number(h.hrv_ms) }));
  const moyenne: Point[] = points.map((p, i) => {
    const fen = points.slice(Math.max(0, i - 6), i + 1);
    return { date: p.date, valeur: Math.round((fen.reduce((a, x) => a + x.valeur, 0) / fen.length) * 10) / 10 };
  });
  const composantes: Composante[] = [
    { libelle: t.base, valeur: b, unite: "ms", ton: "neutre", detail: t.dBase(s.n) },
    { libelle: t.ecart, valeur: signe(L, ecart), unite: "ms", ton: statut.ton, detail: t.dEcart(signe(L, pct, 1)) },
  ];
  // LA mesure suivie. Une SDNN d'Apple Watch n'a pas l'échelle d'une rMSSD : sans ce nom,
  // l'athlète la comparerait aux chiffres qu'il lit ailleurs.
  if (d.metriqueVfc) composantes.push({ libelle: t.metrique, valeur: NOM_METRIQUE[d.metriqueVfc], ton: "neutre", detail: d.metriqueVfc === "sdnn" ? t.dSdnn : t.dRmssd });
  if (d.fcRepos && d.fcRepos > 0) composantes.push({ libelle: t.fcRepos, valeur: nb(L, d.fcRepos), unite: "bpm", ton: "neutre", detail: t.dFcRepos });
  if (sommeilFrais) {
    const h = `${Math.floor(sommeilFrais.total_sleep_min / 60)} h ${String(sommeilFrais.total_sleep_min % 60).padStart(2, "0")}`;
    composantes.push({ libelle: t.sommeil, valeur: nb(L, sommeilFrais.sleep_score), unite: "/100", ton: tonScore(sommeilFrais.sleep_score), detail: t.dSommeil(h, nb(L, sommeilFrais.sleep_score)) });
  }
  return {
    ...base,
    valeur: v, unite: "ms", statut, verdict,
    composantes,
    graphe: {
      titre: t.graphe, unite: "ms",
      lignes: [{ libelle: t.ligneMesure, couleur: "#059669", points, aire: true }, { libelle: t.ligneMoyenne, couleur: "#27272a", points: moyenne }],
      bande: { bas: Math.round(seuil * 10) / 10, haut: Math.round(s.base * (1 + ZONE_NORMALE_VFC) * 10) / 10, libelle: t.bande },
      repere: { valeur: s.base, libelle: t.base },
    },
    calcul: [t.cBase(s.n, b), t.cEcart(v, b, signe(L, ecart), signe(L, pct, 1)), t.cSeuil(nb(L, seuil))],
    reperes: { titre: T.commun.reperes, lignes: reperesActifs(t.reperes(b, nb(L, seuil)), ["excellent", "bon", "alerte"], etat === "auDessus" ? 0 : etat === "normale" ? 1 : etat === "sous" ? 2 : -1) },
    conseils: [
      // Plan sans qualité ou cadre de santé : « suis ton plan », jamais « bon jour pour la qualité ».
      etat === "ancienne" ? t.conseilAncienne : etat === "auDessus" ? (sansQualite(d) ? t.conseilNormale : t.conseilAuDessus) : etat === "normale" ? t.conseilNormale : t.conseilSous,
      // Apple Watch en réglages par défaut : le réglage qui donne une VFC de nuit.
      ...(d.metriqueVfc === "sdnn" ? [t.conseilSdnn] : []),
      t.conseilGeneral,
    ],
    liens: [{ libelle: T.commun.voirSante, href: "/dashboard/health" }],
  };
}

// ── 3. VITESSE & PRÉDICTIONS ─────────────────────────────────────────────────────
const DISTANCES = [{ l: "3 km", km: 3 }, { l: "5 km", km: 5 }, { l: "10 km", km: 10 }, { l: "15 km", km: 15 }, { l: "Semi", km: 21.0975 }, { l: "Marathon", km: 42.195 }];

function vitesse(d: DonneesFiche): Fiche {
  // Aucun effort à fond à suggérer : cadre de santé, ou course dans les trois semaines (le verrou du test, lui, s'arrête à J-10).
  const sansEffort = horsEffortDur(d) || courseApproche(d);
  const T = TEXTES[d.lang], t = T.vitesse, L = d.lang;
  const vma = d.vma.vma;
  const base: Fiche = { cle: "vitesse", titre: t.titre, mesure: t.mesure, valeur: "—", verdict: "", calcul: [], conseils: [], pourquoi: t.pourquoi,
    sources: ["Daniels J. & Gilbert J. — Oxygen Power: Performance Tables for Distance Runners, 1979.", "Daniels J. — Daniels' Running Formula, Human Kinetics.", "Vickers A. J. & Vertosick E. A. — An empirical study of race times in recreational endurance runners, BMC Sports Sci Med Rehabil, 2016."] };
  if (!(vma > 0)) return { ...base, vide: T.commun.vide };
  const src = d.vma.source;
  const libelleSource = src?.type === "seances" && src.date ? t.srcSeances(dateCourte(L, src.date), nb(L, src.km ?? 0, 1))
    : src?.type === "test" && src.date ? t.srcTest(dateCourte(L, src.date))
    : src?.type === "estimee" ? t.srcEstimee
    // « À confirmer par un effort à fond » ne se dit qu'à qui le test peut être conseillé (23/12/2026).
    : src?.type === "avantReprise" && src.date ? (d.testVmaExclu || sansEffort ? t.srcAvantRepriseSansEffort : t.srcAvantReprise)(dateCourte(L, src.date), nb(L, src.km ?? 0, 1))
    : src?.type === "courbe" ? t.srcCourbe : src?.type === "vo2max" ? t.srcVo2 : t.srcAucune;
  const vdot = vdotDeVma(vma) ?? 0;
  // En milieu de phrase, la source perd sa majuscule — sauf un sigle (« MAS-Test »).
  const verdict = t.verdict(nb(L, vma, 1), /^[A-ZÀ-Ý](?![A-ZÀ-Ý])/.test(libelleSource) ? libelleSource[0].toLowerCase() + libelleSource.slice(1) : libelleSource, nb(L, vdot, 1));
  // Avis d'un médecin attendu, ou santé illisible (23/12/2026) : la VMA mesurée reste ; ni chrono, ni allure, ni test à fond conseillé.
  if (d.sansChrono) return {
    ...base, valeur: nb(L, vma, 1), unite: "km/h", statut: { libelle: libelleSource, ton: "neutre" }, verdict,
    calcul: [t.cVma], conseils: [`${DICO[L][d.sansChrono === "attente" ? "obj.sansChronoAttente" : "obj.sansChronoIllisible"]}.`],
    liens: d.sansChrono === "attente" ? [{ libelle: JOURJ_T[L].attenteCta, href: "/dashboard/health" }] : [],
  };
  const socle = socleDesSeances(d.seances, d.aujourdhui, d.seancesChronos, volumeLuDe(d));
  const pret = Math.round(preparationLongue(socle) * 100);
  const penalite = (facteurSocle(42.195, socle) - 1) * 100;
  const lignesPred = DISTANCES.map(({ l, km }) => {
    const sec = predictRaceSec(vma, km, socle);
    const kmh = km / (sec / 3600);
    return { cellules: [l === "Semi" && L !== "fr" ? (L === "en" ? "Half" : L === "de" ? "Halbmarathon" : L === "es" ? "Medio" : "Meia") : l, fmtTime(sec), `${fmtPaceSec(sec / km)}/km`, `${nb(L, (kmh / vma) * 100)} %`] };
  });
  const allure = (pct: number) => fmtPaceSec(3600 / (vma * pct));
  const marathonSec = predictRaceSec(vma, 42.195, socle);
  return {
    ...base,
    valeur: nb(L, vma, 1), unite: "km/h",
    statut: { libelle: libelleSource, ton: src?.type === "test" ? "excellent" : "neutre" },
    verdict,
    composantes: [
      { libelle: "VDOT", valeur: nb(L, vdot, 1), ton: "neutre", detail: t.cVdot(nb(L, vdot, 1)) },
      { libelle: t.allureMarathon, valeur: fmtPaceSec(marathonSec / 42.195), unite: "/km", ton: "neutre", detail: fmtTime(marathonSec) },
    ],
    tableaux: [
      { titre: t.tPredictions, colonnes: [t.cDistance, t.cChrono, t.cAllure, t.cPctVma], lignes: lignesPred, note: t.notePredictions(String(pret)) },
      {
        titre: t.tAllures, colonnes: [t.cSeance, t.cPctVma, t.cAllure],
        lignes: [
          ...t.allures.map(([nom, bas, haut]) => ({ cellules: [nom, `${Math.round(bas * 100)} – ${Math.round(haut * 100)} %`, `${allure(bas)} – ${allure(haut)}/km`] })),
          { cellules: [t.allureMarathon, `${nb(L, (42.195 / (marathonSec / 3600) / vma) * 100)} %`, `${fmtPaceSec(marathonSec / 42.195)}/km`], actif: true },
        ],
      },
    ],
    calcul: [
      t.cVma,
      t.cVdot(nb(L, vdot, 1)),
      socle.sortieLongueKm || socle.volumeHebdoKm
        ? t.cSocle(nb(L, socle.sortieLongueKm ?? 0, 1), nb(L, socle.volumeHebdoKm ?? 0), String(pret), `+${nb(L, penalite, 1)} %`)
        : t.cSocleInconnu,
    ],
    // Pourquoi le chiffre ne bouge pas, et comment le faire évoluer (Cyprien, 15/12/2026 : « c'est normal
    // que les prédictions ne bougent plus ? ») : meilleur effort des 120 jours → jusqu'à quand ; test → le refaire.
    conseils: [
      ...(src?.type === "seances" && src.jusquAu ? [((src.efforts ?? 1) >= 2 ? (sansEffort ? t.conseilFige2SansEffort : t.conseilFige2) : (sansEffort ? t.conseilFigeSansEffort : t.conseilFige))(dateCourte(L, src.jusquAu))] : src?.type === "test" && src.date && !d.testVmaExclu && !sansEffort ? [t.conseilRetest] : []),
      ...(src?.type !== "test" && src?.type !== "estimee" && !d.testVmaExclu && !sansEffort ? [t.conseilTest] : []),
      // Ni séance de VMA ni « fais mieux » à qui l'effort maximal est interdit, attend l'avis d'un médecin, a une douleur
      // active, marche-court ou reprend ; ni sorties de 30 km à qui se guide à la sensation, n'a droit à aucune intensité
      // ou vit l'un de ces cadres (23/12/2026). Sur le CADRE DE SANTÉ, pas sur `testVmaExclu`, qu'une course proche allume.
      ...(sansQualite(d) ? [] : [t.conseilProgres]), ...(pret < 100 && !sansLongue(d) && !courseApproche(d) ? [t.conseilLong] : []),
      // Course proche : ni test à fond, ni « un effort plus rapide la remonte », ni fiche muette : le plan.
      ...(courseApproche(d) ? [T.charge.conseilSuisPlan] : [])],
    liens: [{ libelle: T.commun.voirPlan, href: "/dashboard/calendrier" }, { libelle: T.commun.voirCours, href: "/dashboard/cours" }],
  };
}

// ── 4. SCORE DISCIPLINE ──────────────────────────────────────────────────────────
function discipline(d: DonneesFiche): Fiche {
  const T = TEXTES[d.lang], t = T.discipline, L = d.lang;
  const { disc, maintenant } = contexte(d);
  const base: Fiche = { cle: "discipline", titre: t.titre, mesure: t.mesure, valeur: "—", verdict: "", calcul: [], conseils: [], pourquoi: t.pourquoi,
    sources: ["Seiler S. — What is best practice for training intensity and duration distribution in endurance athletes? IJSPP, 2010."] };
  if (!disc.hasData) return { ...base, vide: T.commun.vide };
  const x = disc.details;
  const comps = [
    { cle: "precision", libelle: t.precision, poids: 40, val: disc.precision, detail: disc.precision == null
      ? t.dPrecisionPeu(x.seances) : t.dPrecision(x.faciles, x.seances, nb(L, x.seances ? (x.faciles / x.seances) * 100 : 0)) },
    { cle: "assiduite", libelle: t.assiduite, poids: 40, val: disc.consistency, detail: t.dAssiduite(x.tenues, x.jugees) },
    { cle: "recuperation", libelle: t.recuperation, poids: 20, val: disc.recovery, detail: t.dRecup(x.sommeil != null ? nb(L, x.sommeil) : null, x.signalVfc != null ? nb(L, x.signalVfc) : null) },
  ];
  // Les composantes MESURÉES : une absente n'est pas « le point à soigner ».
  const mesurees = comps.filter((c): c is typeof c & { val: number } => c.val != null);
  const faible = [...mesurees].sort((a, b) => a.val - b.val)[0];
  // Les séances de la fenêtre, telles que le score les a classées — même filtre que lui.
  const recentes = d.seances.filter((w) => maintenant - new Date(w.date).getTime() <= 14 * 86400000);
  const conseils: string[] = [];
  // Le coach baisse le volume et GARDE l'intensité avant la course : qui suit son plan passe sous 80 % de séances faciles. On ne
  // lui demande pas d'en transformer une (28/12/2026), seulement de courir ses footings lentement ; sans intensité permise, l'excès est réel.
  const excesDuPlan = courseApproche(d) && !d.effortDurExclu && !d.sansIntensite;
  for (const c of [...mesurees].sort((a, b) => a.val - b.val).filter((c) => c.val < 80)) {
    // « Ajoute du seuil ou de la VMA » ne se dit pas à qui la séance de qualité n'est pas à suggérer (23/12/2026).
    if (c.cle === "precision") conseils.push(x.seances && x.faciles / x.seances < 0.8 ? (excesDuPlan ? T.zones.conseilDur : t.conseilPrecisionDur) : sansQualite(d) ? T.charge.conseilSuisPlan : t.conseilPrecisionFacile);
    if (c.cle === "assiduite") conseils.push(t.conseilAssiduite);
    if (c.cle === "recuperation") conseils.push(t.conseilRecup);
  }
  return {
    ...base,
    valeur: String(disc.total), unite: "%",
    statut: { libelle: t.reperes[disc.total >= 80 ? 0 : disc.total >= 60 ? 1 : 2][0], ton: tonScore(disc.total) },
    verdict: disc.total >= 80 && faible.val >= 80 ? t.verdictTop(String(disc.total)) : t.verdict(String(disc.total), `${faible.libelle.toLowerCase()} (${faible.val} %)`),
    base: T.commun.seances(x.seances, 14),
    composantes: comps.map((c): Composante => c.val == null
      ? { libelle: `${c.libelle} · ${t.poids(c.poids)}`, valeur: "—", ton: "neutre", detail: c.detail }
      : { libelle: `${c.libelle} · ${t.poids(c.poids)}`, valeur: String(c.val), unite: "%", part: c.val, ton: tonScore(c.val), detail: c.detail }),
    tableaux: recentes.length ? [{
      titre: t.tSeances, colonnes: [t.cDate, t.cSeance, t.cType],
      lignes: recentes.map((w) => ({ cellules: [dateMini(L, w.date), `${cleanActivityName(w.title) || "—"}${w.distance_km ? ` · ${nb(L, Number(w.distance_km), 1)} km` : ""}`, isQualityWorkout(w) ? t.qualite : t.facile], actif: isQualityWorkout(w) })),
    }] : undefined,
    calcul: [t.cTotal(String(disc.precision ?? "—"), String(disc.consistency ?? "—"), String(disc.recovery ?? "—"), String(disc.total)), t.cPrecision, t.cAssiduite(x.jugees)],
    reperes: { titre: T.commun.reperes, lignes: reperesActifs(t.reperes, ["excellent", "bon", "alerte"], disc.total >= 80 ? 0 : disc.total >= 60 ? 1 : 2) },
    conseils: conseils.length ? conseils : [TEXTES[d.lang].forme.conseilEquilibre],
    liens: [{ libelle: T.commun.voirPlan, href: "/dashboard/calendrier" }],
  };
}

// ── 5. OBJECTIF PRINCIPAL ────────────────────────────────────────────────────────
function objectif(d: DonneesFiche): Fiche {
  const T = TEXTES[d.lang], t = T.objectif, L = d.lang;
  const base: Fiche = { cle: "objectif", titre: t.titre, mesure: t.mesure, valeur: "—", verdict: "", calcul: [], conseils: [], pourquoi: t.pourquoi };
  const o = d.objectif;
  const jours = o ? joursEntre(d.aujourdhui, o.raceDate) : null;
  if (!o || jours == null || jours < 0) return { ...base, vide: t.vide, liens: [{ libelle: T.commun.definirObjectif, href: "/dashboard" }] };
  // ⚠️ AVIS D'UN MÉDECIN ATTENDU : ni chrono visé, ni prédit, ni conseil d'allure, comme la page Jour J (23/12/2026). Santé
  // illisible : même silence, mais la fiche dit la panne, sans parler de médecin.
  if (d.sansChrono === "attente") return { ...base, vide: `${JOURJ_T[L].attente} ${JOURJ_T[L].attenteUrgence}`, liens: [{ libelle: JOURJ_T[L].attenteCta, href: "/dashboard/health" }] };
  if (d.sansChrono === "illisible") return { ...base, vide: fill(DICO[L]["dash.incomplet.seul"], { quoi: DICO[L]["dash.inc.sante"] }) };
  const vma = d.vma.vma;
  const socle = socleDesSeances(d.seances, d.aujourdhui, d.seancesChronos, volumeLuDe(d));
  // ⚠️ À EFFORT CONTRÔLÉ (antécédent qui interdit l'effort maximal, ou profil illisible) : la MÊME règle que le pack
  // Jour J (`effortControle`, lib/coach/jourJ) — ni projection, ni chrono visé, ni allure. La fiche annonçait un verdict,
  // un chrono prédit et « accélère au dernier quart » à qui la page Jour J écrit « pas de chrono à viser » (23/12/2026).
  const controle = !!d.effortMaxInterdit;
  const p = !controle && vma > 0 ? raceProjection(vma, o.distanceKm, o.targetSeconds, jours / 7, null, socle) : null;
  const statut = p ? { acquis: { libelle: t.acquis, ton: "excellent" as Ton }, atteignable: { libelle: t.atteignable, ton: "bon" as Ton }, ambitieux: { libelle: t.ambitieux, ton: "moyen" as Ton }, irrealiste: { libelle: t.irrealiste, ton: "alerte" as Ton } }[p.verdict] : undefined;
  const phase = jours <= 21 ? t.phaseAffutage : jours <= 56 ? t.phaseSpecifique : t.phaseFoncier;
  // Début de préparation : même règle que la carte (plan, sinon 16 semaines avant la course).
  const debut = d.plan?.start_date ? String(d.plan.start_date).slice(0, 10)
    : d.plan?.created_at ? String(d.plan.created_at).slice(0, 10) : decale(o.raceDate, -112);
  const total = joursEntre(debut, o.raceDate), faits = joursEntre(debut, d.aujourdhui);
  const progression = total > 0 ? Math.max(0, Math.min(100, Math.round((faits / total) * 100))) : 0;
  const composantes: Composante[] = controle ? [] : [
    { libelle: t.vise, valeur: o.targetTime, ton: "neutre", detail: t.dVise(fmtPaceSec(o.targetSeconds / o.distanceKm)) },
  ];
  if (p) {
    const ecart = o.targetSeconds - p.nowSec;
    // L'écart d'ALLURE, au dixième sous 10 s/km : 22 s sur un marathon font 0,5 s/km, pas « 1 s ».
    const parKm = Math.abs(ecart / o.distanceKm);
    composantes.push(
      { libelle: t.predit, valeur: fmtTime(p.nowSec), ton: statut?.ton ?? "neutre", detail: t.dPredit(fmtPaceSec(p.nowSec / o.distanceKm)) },
      { libelle: t.jourJ, valeur: fmtTime(p.projectedSec), ton: "neutre", detail: t.dJourJ(nb(L, (1 - p.projectedSec / p.nowSec) * 100, 1)) },
      { libelle: t.allure, valeur: fmtPaceSec(o.targetSeconds / o.distanceKm), unite: "/km", ton: ecart < 0 ? "moyen" : "bon", detail: t.dAllure((ecart < 0 ? t.ecartPlus : t.ecartMoins)(parKm < 10 ? `${nb(L, parKm, 1)} s` : ecartTemps(parKm), ecartTemps(ecart))) },
    );
  }
  composantes.push({ libelle: t.preparation, valeur: String(progression), unite: "%", part: progression, ton: "neutre", detail: `${phase} · ${t.dPreparation(dateCourte(L, debut))}` });
  // « Rappels à allure course », « séance à l'allure visée », « une séance de qualité par semaine » : jamais à qui la
  // séance de qualité n'est pas à suggérer. À effort contrôlé, la consigne du Jour J passe en premier, mot pour mot.
  const conseils = [...(controle && !d.profilIllisible ? [JOURJ_T[L].controle] : []),
    sansQualite(d) ? T.charge.conseilSuisPlan : jours <= 56 ? t.conseilSpecifique : t.conseilFoncier];
  // « Pars sur l'allure prédite et accélère au dernier quart » : pas pendant un cadre de santé qui écarte l'effort dur.
  if (p && (p.verdict === "ambitieux" || p.verdict === "irrealiste") && !horsEffortDur(d)) conseils.push(t.conseilAmbitieux);
  if (jours <= 42) conseils.push(t.conseilNutrition);
  return {
    ...base,
    valeur: compteARebours(jours, L),
    statut,
    ...(controle ? { mesure: t.mesureControle, ...(d.profilIllisible ? {} : { pourquoi: t.pourquoiControle }) } : {}),
    verdict: controle ? t.verdictControle(o.race, dateLongue(L, o.raceDate), jours) : t.verdict(o.race, dateLongue(L, o.raceDate), jours, o.targetTime, p ? fmtTime(p.nowSec) : "—"),
    composantes,
    calcul: controle ? [] : [t.cPrediction, t.cProjection, t.cVerdict],
    conseils,
    liens: [{ libelle: T.commun.voirPlan, href: "/dashboard/calendrier" }, { libelle: T.commun.voirNutrition, href: "/dashboard/health?onglet=nutrition" }, { libelle: T.commun.voirPps, href: "/dashboard/pps" }],
  };
}

// ── 6. CHARGE & AFFÛTAGE (CTL / ATL / TSB) ───────────────────────────────────────
function charge(d: DonneesFiche): Fiche {
  const T = TEXTES[d.lang], t = T.charge, L = d.lang;
  const base: Fiche = { cle: "charge", titre: t.titre, mesure: t.mesure, valeur: "—", verdict: "", calcul: [], conseils: [], pourquoi: t.pourquoi,
    sources: ["Banister E. W. et al. — A systems model of training for athletic performance, Aust J Sports Med, 1975.", "Allen H. & Coggan A. — Training and Racing with a Power Meter (CTL / ATL / TSB)."] };
  // Rien depuis un an : une page vide, pas des zéros (la lecture n'a plus de borne de date).
  const debut = decaleJour(d.aujourdhui, -365);
  if (!d.charge.some((w) => String(w.date).slice(0, 10) >= debut)) return { ...base, vide: T.commun.vide };
  const { ctl, atl, tsb, history, estimees, ratio } = computeLoad(d.charge, d.aujourdhui);
  // Pas encore assez de semaines de séances, ou plus rien depuis quatre : ni chiffre ni mot, comme l'accueil et le profil.
  const attente = sansEtat(d.charge, { ctl, atl }, d.aujourdhui);
  if (attente) return { ...base, vide: (ETAT_T[L] ?? ETAT_T.fr)[attente] };
  // Mêmes seuils que la carte (TaperingWidget) et que le coach : `seuilsCharge.ts`.
  const niveau = niveauFraicheur(tsb);
  const jours = joursAvantCourse(d);
  // Le coach peut alléger sur le ratio bien avant −25 : ni « équilibrée » ni « normal en préparation » dans ce cas.
  const recente = ratio.eleve && ratio.fiable;
  // Reposé n'est pas « en pic de forme », surtout au retour d'un arrêt : le mot et la couleur de l'accueil et du profil.
  const etat = etatEntrainement({ tsb, ratio, joursAvantCourse: jours });
  const erode = etat.cle === "tap.status.detraining";
  const statut = recente && niveau !== "haute" ? { libelle: t.recente, ton: "moyen" as Ton } : ({
    frais: { libelle: DICO[L][etat.cle], ton: erode ? "moyen" : "excellent" }, montee: { libelle: t.montee, ton: "bon" }, equilibre: { libelle: t.equilibre, ton: "moyen" },
    pleine: { libelle: t.pleine, ton: "moyen" }, haute: { libelle: t.haute, ton: "alerte" },
  } satisfies Record<typeof niveau, { libelle: string; ton: Ton }>)[niveau];
  const dates = history.map((_, i) => dateMini(L, decale(d.aujourdhui, -(history.length - 1 - i))));
  const affutage = jours != null && jours > 0 && jours <= FENETRE_AFFUTAGE_JOURS;
  const conseils: string[] = [];
  // `qualiteExclue` = ne pas SUGGÉRER de séance dure (cadre de santé, course proche…). Le plan peut
  // en contenir : on ne dit jamais qu'il n'y en a pas, seulement de le suivre. Même prudence sans assez de recul.
  // « Le coach peut retirer une séance » se décide sur SES chiffres : la fraîcheur affichée, partie de zéro, passe
  // sous −25 pendant six semaines chez un nouvel inscrit régulier à qui il ne retire rien.
  const coachAllege = ratio.eleve || ratio.tsb < TSB_ALLEGE;
  if (coachAllege && (ratio.fiable || niveau === "haute")) conseils.push(sansQualite(d) ? t.conseilHauteSansQualite : t.conseilHaute);
  else if (sansQualite(d) || coachAllege || niveau === "haute" || erode || (tsb >= 0 && enReprise(d.charge, d.aujourdhui))) conseils.push(t.conseilSuisPlan);
  else if (tsb >= 0) conseils.push(t.conseilFrais);
  else conseils.push(t.conseilConstruction);
  return {
    ...base,
    valeur: signe(L, Math.round(tsb)), statut,
    verdict: (erode ? t.verdictTresFrais(signe(L, Math.round(tsb))) : niveau === "frais" ? t.verdictFrais(signe(L, Math.round(tsb))) : t.verdict(signe(L, Math.round(tsb)), statut.libelle)) + (affutage ? t.verdictCourse(jours, "+10 / +25") : ""),
    composantes: [
      { libelle: t.ctl, valeur: nb(L, Math.round(ctl)), ton: "neutre", detail: t.dCtl },
      { libelle: t.atl, valeur: nb(L, Math.round(atl)), ton: "neutre", detail: t.dAtl },
      { libelle: t.tsb, valeur: signe(L, Math.round(tsb)), ton: statut.ton, detail: t.dTsb },
    ],
    graphe: {
      titre: t.graphe, unite: "TSS",
      lignes: [
        { libelle: t.ctl, couleur: "#2563eb", points: history.map((h, i) => ({ date: dates[i], valeur: Math.round(h.ctl * 10) / 10 })), aire: true },
        { libelle: t.atl, couleur: "#ea580c", points: history.map((h, i) => ({ date: dates[i], valeur: Math.round(h.atl * 10) / 10 })) },
      ],
    },
    calcul: [t.cEwma, t.cTsb(nb(L, Math.round(ctl * 10) / 10, 1), nb(L, Math.round(atl * 10) / 10, 1), signe(L, (Math.round(ctl * 10) - Math.round(atl * 10)) / 10, 1)), ...(recente ? [t.cRatio(nb(L, ratio.valeur, 2))] : []), ...(estimees ? [t.cEstimees(estimees)] : [])],
    reperes: { titre: T.commun.reperes, lignes: reperesActifs(t.reperes, [erode ? "moyen" : "excellent", "bon", "moyen", "moyen", "alerte"], ["frais", "montee", "equilibre", "pleine", "haute"].indexOf(niveau)) },
    conseils,
    liens: [{ libelle: T.commun.voirPlan, href: "/dashboard/calendrier" }],
  };
}

// ── 7. CHARGE AIGUË / CHRONIQUE ──────────────────────────────────────────────────
function acwr(d: DonneesFiche): Fiche {
  const T = TEXTES[d.lang], t = T.acwr, L = d.lang;
  const base: Fiche = { cle: "acwr", titre: t.titre, mesure: t.mesure, valeur: "—", verdict: "", calcul: [], conseils: [], pourquoi: t.pourquoi,
    sources: ["Gabbett T. J. — The training–injury prevention paradox, Br J Sports Med, 2016.", "Nakaoka G. et al. — The Association Between the Acute:Chronic Workload Ratio and Running-Related Injuries in Dutch Runners, Sports Med, 2021.", "Toresdahl B. G. et al. — Training patterns associated with injury in New York City Marathon runners, Br J Sports Med, 2023.", "Schuster Brandt Frandsen J. et al. — How much running is too much?, Br J Sports Med, 2025.", "Foster C. — Monitoring training in athletes with reference to overtraining syndrome, Med Sci Sports Exerc, 1998."] };
  // La lecture longue, celle de la carte : les 40 dernières séances coupaient la fenêtre d'un
  // coureur à deux séances par jour, et les jours manquants auraient passé pour un arrêt.
  const r = loadRisk(d.charge, d.aujourdhui);
  // Sans base chronique, pas de ratio ; AVEC base mais sans course depuis 7 jours, 0,00 est une
  // vraie sous-charge — la même lecture que la carte du tableau de bord (audit du 09/11/2026).
  if (!(r.acwr > 0) && !r.base) return { ...base, vide: T.commun.vide };
  const q = chargesQuotidiennes(d.charge, 28, d.aujourdhui);
  const sept = q.slice(0, 7).reduce((a, b) => a + b, 0), moyenne = q.reduce((a, b) => a + b, 0) / 4;
  const z = r.acwr < 0.8 ? 0 : r.acwr <= 1.3 ? 1 : r.acwr <= 1.5 ? 2 : 3;
  const zones = [{ l: t.sous, ton: "moyen" as Ton }, { l: t.optimal, ton: "excellent" as Ton }, { l: t.vigilance, ton: "moyen" as Ton }, { l: t.risque, ton: "moyen" as Ton }];
  // Ratio gonflé par un arrêt récent : on le dit, sans couleur d'alerte ni consigne d'alerte.
  const lecture = r.peuLisible ? { l: t.peuLisible, ton: "neutre" as Ton } : zones[z];
  return {
    ...base,
    valeur: nb(L, r.acwr, 2), statut: { libelle: lecture.l, ton: lecture.ton },
    verdict: t.verdict(nb(L, r.acwr, 2), lecture.l, nb(L, r.acwr * 100)),
    composantes: [
      { libelle: t.sept, valeur: nb(L, Math.round(sept)), unite: "TSS", ton: "neutre", detail: t.dSept },
      { libelle: t.moyenne, valeur: nb(L, Math.round(moyenne)), unite: "TSS", ton: "neutre", detail: t.dMoyenne },
      { libelle: t.monotonie, valeur: nb(L, r.monotony, 1), ton: r.monotony > 2 ? "moyen" : "neutre", detail: t.dMonotonie(nb(L, r.monotony, 1)) },
    ],
    graphe: { titre: t.graphe, unite: "TSS", barres: true, lignes: [{ libelle: "TSS", couleur: "#059669", points: q.slice().reverse().map((v, i) => ({ date: dateMini(L, decale(d.aujourdhui, -(27 - i))), valeur: Math.round(v) })) }] },
    calcul: [t.cRatio(nb(L, Math.round(sept)), nb(L, Math.round(moyenne)), nb(L, r.acwr, 2)), t.cTss],
    reperes: { titre: T.commun.reperes, lignes: reperesActifs(t.reperes, ["moyen", "excellent", "moyen", "moyen"], r.peuLisible ? -1 : z) },
    // « Reprends progressivement » et « si tu augmentes » : jamais à qui rien n'est à augmenter ; les mises en garde restent.
    conseils: [r.peuLisible ? t.conseilPeuLisible : z <= 1 && (sansLongue(d) || courseApproche(d)) ? T.charge.conseilSuisPlan : [t.conseilSous, t.conseilOptimal, t.conseilVigilance, t.conseilRisque][z]],
  };
}

// ── 8. VOLUME HEBDOMADAIRE ───────────────────────────────────────────────────────
function volume(d: DonneesFiche): Fiche {
  const T = TEXTES[d.lang], t = T.volume, L = d.lang;
  const base: Fiche = { cle: "volume", titre: t.titre, mesure: t.mesure, valeur: "—", verdict: "", calcul: [], conseils: [], pourquoi: t.pourquoi };
  const runs = d.seances.filter((w) => isRun(w.sport));
  // L'historique long, comme le coach : 40 séances ne couvrent ni 8 semaines ni 6 mois. En panne, les séances récentes.
  const longues = d.historique.filter((w) => isRun(w.sport));
  const courses = longues.length ? longues : runs;
  if (!courses.length) return { ...base, vide: T.commun.vide };
  // Mêmes définitions que la carte, au jour de l'athlète : 7 jours glissants, médiane 8 semaines, volume démontré.
  const midi = Date.parse(`${d.aujourdhui}T12:00:00Z`);
  const semaine = courses.filter((w) => dansFenetre(w.date, 7, d.aujourdhui));
  const km = semaine.reduce((s, w) => s + (w.distance_km ?? 0), 0);
  const ref = robustWeeklyKm(courses, midi - 7 * 86400000, 8);
  const demontre = volumeDemontre(courses, d.aujourdhui);
  const tendance = computeWeeklyTrend(courses, 12, d.aujourdhui);
  const diff = ref ? km - ref.km : null;
  const conseils = [sansLongue(d) || courseApproche(d) ? T.charge.conseilSuisPlan : t.conseilRampe, ...(ref && km > ref.km * 1.2 ? [t.conseilHausse] : [])];
  return {
    ...base,
    valeur: nb(L, km, 1), unite: "km",
    statut: diff != null ? { libelle: `${signe(L, diff, 1)} km`, ton: ref && km > ref.km * 1.2 ? "moyen" : "bon" } : undefined,
    verdict: ref && diff != null ? t.verdict(nb(L, km, 1), nb(L, ref.km, 1), `${signe(L, diff, 1)} km`) : t.verdictSansRef(nb(L, km, 1)),
    composantes: [
      { libelle: t.semaine, valeur: nb(L, km, 1), unite: "km", ton: "neutre", detail: t.dSemaine },
      ...(ref ? [{ libelle: t.mediane, valeur: nb(L, ref.km, 1), unite: "km", ton: "neutre" as Ton, detail: t.dMediane }] : []),
      ...(demontre != null ? [{ libelle: t.demontre, valeur: nb(L, demontre), unite: "km", ton: "neutre" as Ton, detail: t.dDemontre }] : []),
      { libelle: t.seances, valeur: String(semaine.length), ton: "neutre", detail: t.dSeances },
    ],
    graphe: {
      titre: t.graphe, unite: "km", barres: true,
      lignes: [{ libelle: "km", couleur: "#059669", points: tendance.map((s, i) => ({ date: dateMini(L, decale(d.aujourdhui, -7 * (tendance.length - 1 - i))), valeur: Math.round(s.km * 10) / 10 })) }],
      repere: ref ? { valeur: ref.km, libelle: t.mediane } : undefined,
    },
    calcul: [t.cMediane, t.cCourse],
    conseils,
    liens: [{ libelle: T.commun.voirPlan, href: "/dashboard/calendrier" }],
  };
}

// ── 9. INTENSITÉ (ZONES FC) ──────────────────────────────────────────────────────
function zones(d: DonneesFiche): Fiche {
  const T = TEXTES[d.lang], t = T.zones, L = d.lang;
  const base: Fiche = { cle: "zones", titre: t.titre, mesure: t.mesure, valeur: "—", verdict: "", calcul: [], conseils: [], pourquoi: t.pourquoi,
    sources: ["Seiler S. — What is best practice for training intensity and duration distribution in endurance athletes? IJSPP, 2010.", "Stöggl T. & Sperlich B. — Polarized training has greater impact on key endurance variables, Frontiers in Physiology, 2014."] };
  const z = computeHrZones(d.seances, d.aujourdhui);
  if (!(z.total > 0)) return { ...base, vide: T.commun.vide };
  const part = (s: number) => (s / z.total) * 100;
  const facile = Math.round(part(z.secs[0] + z.secs[1]));
  const etat = facile < 75 ? 0 : facile <= 90 ? 1 : 2;
  // « Pas assez d'intensité » n'est ni un état ni un repère pour qui le cadre de santé écarte l'effort dur : son plan est
  // tout en endurance, exprès. Le pourcentage reste affiché, sans jugement ; le conseil devient « suis ton plan » (23/12/2026).
  // Même « bien réparti, garde-la » (15 % d'intensité) ne se dit pas à qui n'en a droit à aucune ; « trop d'intensité » reste
  // dit à tous. Ni cible de 80 %, ni « pas assez de stimulation », ni dose de seuil et de VMA dans ses textes.
  // Course proche : « pas assez d'intensité » pousserait à en rajouter en plein affûtage (28/12/2026).
  const cadre = horsEffortDur(d) || (etat === 2 && courseApproche(d)), sansJugement = etat >= 1 && cadre;
  const statut = sansJugement ? undefined : [{ libelle: t.tropDur, ton: "alerte" as Ton }, { libelle: t.polarise, ton: "excellent" as Ton }, { libelle: t.tropFacile, ton: "moyen" as Ton }][etat];
  const min = (s: number) => `${nb(L, Math.round(s / 60))} min`;
  return {
    ...base,
    valeur: String(facile), unite: "%", statut,
    verdict: cadre ? t.verdictSansCible(String(facile)) : t.verdict(String(facile)),
    base: t.cMesure(z.seances, z.ecartees),
    composantes: [
      { libelle: t.facile, valeur: String(facile), unite: "%", part: facile, ton: sansJugement ? "neutre" : etat === 1 ? "excellent" : "moyen", detail: t.dFacile },
      { libelle: t.modere, valeur: nb(L, part(z.secs[2])), unite: "%", part: part(z.secs[2]), ton: "neutre", detail: cadre ? t.dModereNeutre : t.dModere },
      { libelle: t.dur, valeur: nb(L, part(z.secs[3] + z.secs[4])), unite: "%", part: part(z.secs[3] + z.secs[4]), ton: "neutre", detail: sansQualite(d) ? t.dDurNeutre : t.dDur },
    ],
    tableaux: [{ titre: t.tZones, colonnes: [t.cZone, t.cTemps, t.cPart], lignes: z.secs.map((s, i) => ({ cellules: [t.noms[i], min(s), `${nb(L, part(s))} %`], actif: i <= 1 })) }],
    calcul: [t.cMesure(z.seances, z.ecartees), ...(cadre ? [] : [t.cRegle])],
    reperes: cadre ? undefined : { titre: T.commun.reperes, lignes: reperesActifs(t.reperes, ["alerte", "excellent", "moyen"], etat) },
    conseils: [etat >= 1 && sansQualite(d) ? T.charge.conseilSuisPlan : [t.conseilDur, t.conseilBien, t.conseilFacile][etat]],
    liens: [{ libelle: T.commun.voirCours, href: "/dashboard/cours" }],
  };
}

const CONSTRUCTEURS: Record<CleIndicateur, (d: DonneesFiche) => Fiche> = { forme, vfc, vitesse, discipline, objectif, charge, acwr, volume, zones };

/** La fiche d'un indicateur, à partir des données de l'athlète. */
export function ficheIndicateur(cle: CleIndicateur, d: DonneesFiche): Fiche {
  return CONSTRUCTEURS[cle](d);
}

/** Les titres des neuf fiches, pour la navigation entre elles. */
export function titresIndicateurs(lang: Lang): Record<CleIndicateur, string> {
  const T = TEXTES[lang];
  return { forme: T.forme.titre, vfc: T.vfc.titre, vitesse: T.vitesse.titre, discipline: T.discipline.titre, objectif: T.objectif.titre, charge: T.charge.titre, acwr: T.acwr.titre, volume: T.volume.titre, zones: T.zones.titre };
}
