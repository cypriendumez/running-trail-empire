// ─────────────────────────────────────────────────────────────────────────────
//  LA FRÉQUENCE CARDIAQUE À TENIR — une seule définition, la plus étroite possible.
//
//  Deux défauts mesurés le 06/09/2026 sur un compte réel :
//
//  1. LA RÉFÉRENCE N'ÉTAIT PAS LA SIENNE. Le Ghost Runner calculait ses zones avec
//     `baseline?.max_hr ?? 190`. La table `performance_baselines` de l'athlète est
//     VIDE : il courait donc sur un 190 par défaut, quand sa FC max réellement observée
//     est 212 (29 séances au-dessus de 200, une moyenne montée à 198 — ce n'est pas un
//     artefact de capteur) et son seuil mesuré par Garmin 192. Toutes ses cibles étaient
//     décalées d'une vingtaine de battements vers le bas.
//
//  2. LES PLAGES ÉTAIENT TROP LARGES. Une zone de 10 points de % FC max fait ~21 bpm de
//     large, et un « échauffement Z1 → corps Z2 » affiché d'un bloc en fait plus de 30.
//     « Reste entre 129 et 162 » ne cible rien : c'est presque toute l'amplitude utile
//     d'un coureur. Un entraîneur donne une fenêtre de l'ordre de 10 battements.
//
//  MÉTHODE, et pourquoi elle change selon l'intensité :
//  • En dessous du seuil, on raisonne en RÉSERVE cardiaque (Karvonen) : elle tient
//    compte de la FC de repos, donc de la forme du jour, là qu'un simple % de FC max
//    ignore un athlète au repos bas.
//  • Au seuil et au-dessus, on s'ancre sur le SEUIL MESURÉ (LTHR) quand il existe. Le
//    seuil est la seule zone qu'une mesure définit littéralement ; l'estimer par un
//    pourcentage d'un maximum, c'est empiler deux approximations.
// ─────────────────────────────────────────────────────────────────────────────

export type ReferencesFc = {
  /** FC maximale retenue, et d'où elle vient. */
  max: number | null;
  repos: number | null;
  /** Seuil mesuré (LTHR). Absent chez la plupart des montres. */
  seuil: number | null;
  source: "mesures" | "seuil" | "aucune";
};

export type PlageFc = { lo: number; hi: number };

/** Intensités que le plan sait prescrire. */
export type Intensite = "recup" | "endurance" | "tempo" | "seuil" | "vma";

/** Largeur maximale d'une cible. Au-delà, ce n'est plus une consigne. */
export const LARGEUR_MAX = 12;

const nb = (v: unknown): number | null =>
  typeof v === "number" && Number.isFinite(v) && v > 0 ? v : null;

/**
 * Références cardiaques de l'athlète, par ordre de FIABILITÉ décroissante.
 *
 * `observee` est la plus haute FC réellement enregistrée sur ses séances : c'est une
 * mesure, elle passe donc avant toute formule. On exige qu'elle dépasse 150 pour ne pas
 * retenir un capteur qui a décroché.
 */
/**
 * ⚠️ UNE FC HORS DU DOMAINE HUMAIN N'EST PAS UNE MESURE (crash-test du 07/11/2026). Une FC de
 * repos lue à 1 000 000 000 passait ici telle quelle : la réserve cardiaque en faisait des
 * cibles de 1 000 000 014 bpm, que la montre aurait reçues en « % HR ». Chaque référence est
 * donc bornée : repos 25-110, seuil 100-230, maximum 100-240 — et un repos qui ne laisse pas
 * 40 battements sous le maximum est écarté (réserve absurde).
 */
const dans = (v: unknown, lo: number, hi: number): number | null => { const n = nb(v); return n != null && n >= lo && n <= hi ? n : null; };

export function referencesFc(e: {
  maxDeclaree?: unknown; maxObservee?: unknown; repos?: unknown; seuil?: unknown;
}): ReferencesFc {
  const seuil = dans(e.seuil, 100, 230);
  const declaree = dans(e.maxDeclaree, 100, 240);
  const observee = dans(e.maxObservee, 100, 240);
  const maxConnu = Math.max(declaree ?? 0, observee ?? 0);
  const reposBrut = dans(e.repos, 25, 110);
  const repos = reposBrut != null && (maxConnu === 0 || reposBrut <= maxConnu - 40) ? reposBrut : null;
  // ⚠️ JAMAIS SOUS UNE VALEUR RÉELLEMENT ATTEINTE (même règle que le coach, `fcMaxEst`) :
  // une FC max déclarée à 180 quand la montre a enregistré 195 est fausse par construction.
  // Avant le 11/10/2026, la déclarée l'emportait toujours ici (`declaree ?? observee`).
  const observeeFiable = observee != null && observee > 150 ? observee : null;
  if (declaree != null || observeeFiable != null) {
    return { max: Math.max(declaree ?? 0, observeeFiable ?? 0), repos, seuil, source: "mesures" };
  }
  // Le seuil vaut ~92 % de la FC max chez un athlète entraîné : bien meilleur repli
  // que l'âge, et il reste adossé à une mesure.
  if (seuil != null && seuil > 120) return { max: Math.round(seuil / 0.92), repos, seuil, source: "seuil" };
  // ⚠️ PLUS JAMAIS 220 − ÂGE (Cyprien, 12/11/2026 : « la refuser partout »). La formule se trompe
  // de 10 à 12 bpm pour un individu ; le coach l'utilisait, Jour J et le bilan non, et un même
  // coureur lisait deux projections. Sans mesure, la FC max est INCONNUE, partout.
  return { max: null, repos, seuil, source: "aucune" };
}

/**
 * Les références d'un athlète, lues dans SES lignes de base — pour la montre (`ciblesFcPour`) et Enregistrer.
 * Le test d'abord, puis le profil, puis la montre. Enregistrer sautait la FC de repos du TEST : sa cible
 * s'écartait de celle du coach (23/12/2026). Même ordre que `coachContext`.
 */
export function referencesAthlete(profil: unknown, test: unknown, picObserve: unknown): ReferencesFc {
  const n = (v: unknown): number | null => { const x = Number(v); return v != null && v !== "" && Number.isFinite(x) && x > 0 ? x : null; };
  const p = (profil ?? null) as Record<string, unknown> | null, b = (test ?? null) as Record<string, unknown> | null;
  const garmin = (p?.garmin_metrics ?? null) as Record<string, unknown> | null;
  return referencesFc({
    maxDeclaree: maxDeReference(n(b?.max_hr) ?? n(p?.max_hr), garmin?.maxHR),
    maxObservee: n(picObserve),
    repos: n(b?.resting_hr) ?? n(p?.resting_hr) ?? n(garmin?.restingHR),
    // 12/11/2026 : la MÊME source de seuil que le coach (test, puis montre).
    seuil: seuilMesure(b?.lt_hr, garmin?.lthr),
  });
}

/**
 * LA FC MAX CONNUE — UNE seule définition pour le coach (classement des séances, VMA estimée,
 * zones, discipline des footings), Jour J, le bilan de la semaine, le Ghost Runner et la montre.
 * Avant le 12/11/2026, quatre chaînes : déclarée/observée > 150/âge (coach), observée > 120
 * (Jour J, bilan, discipline), seuil/âge (zones) — un coureur lisait des chiffres différents
 * selon l'écran. Ordre : la plus haute entre la DÉCLARÉE (test, profil, sinon montre) et le pic
 * RÉELLEMENT atteint (> 150), sinon le seuil mesuré ÷ 0,92, sinon `null`.
 * Le tri des « efforts maximaux » de la VMA estimée passe aussi par elle (Cyprien, 12/11/2026 ;
 * mesuré avant : aucune VMA affichée ne bougeait chez les 6 coureurs actifs) — voir
 * `fcMaxPourEfforts` et `fcMaxDeLAthlete` (lib/coach/fcMaxServeur).
 */
export function fcMaxConnue(e: { declaree?: unknown; montre?: unknown; observee?: unknown; seuil?: unknown }): { max: number | null; source: ReferencesFc["source"] } {
  const r = referencesFc({ maxDeclaree: maxDeReference(e.declaree, e.montre), maxObservee: e.observee, seuil: e.seuil });
  return { max: r.max, source: r.source };
}

/**
 * LES DEUX SEUILS D'INTENSITÉ, en part de la FC max — UNE définition pour toute l'application
 * (directeur scientifique, 12/11/2026). Avant : « facile » valait 0,75 (analyse de séance), 0,80
 * (relecture d'exécution, `classifyRun`) et 0,85 (pente, dérive du bilan) ; une sortie à 82 % était
 * « dure » pour le plan et « facile » pour la pente. 0,80 = frontière endurance / allure marathon
 * chez Daniels, au milieu du seuil aérobie (77-82 %). À 0,85, un marathon loisir (80-88 %) passait
 * pour une sortie facile : c'est le défaut du 30/10.
 */
export const PART_FC_FACILE = 0.80;
/** Au-delà, la séance est DURE (seuil, tempo, VMA, course). Entre les deux : « modérée ». */
export const PART_FC_DURE = 0.85;

/** Une sortie est FACILE si sa FC moyenne est sous {@link PART_FC_FACILE} d'une FC max CONNUE.
 *  Sans l'une ou l'autre, elle ne l'est pas : on ne sait pas, on ne suppose pas. */
export function estSortieFacile(fcMoyenne: unknown, fcMax: number | null | undefined): boolean {
  const fc = Number(fcMoyenne);
  return fcMoyenne != null && Number.isFinite(fc) && fc > 0 && fcMax != null && fcMax > 0 && fc / fcMax < PART_FC_FACILE;
}

/**
 * LE SEUIL MESURÉ (LTHR) — une seule source, le TEST d'abord, puis la MONTRE, comme la FC max
 * (directeur scientifique, 12/11/2026). Avant, le coach prenait la montre d'abord, les cibles de la
 * montre le test seul et le Ghost Runner la montre seule : un même coureur avait deux FC max.
 */
export function seuilMesure(test: unknown, montre: unknown): number | null {
  const v = (x: unknown) => { const n = Number(x); return x != null && x !== "" && Number.isFinite(n) && n >= 100 && n <= 230 ? n : null; };
  return v(test) ?? v(montre);
}

/**
 * La FC qui TRIE les « efforts maximaux » de la VMA estimée (jamais affichée comme FC max) : la FC
 * max COMMUNE. Sans elle — inconnue (`null`) ou lecture en panne (`undefined`) —, le pic > 120 des
 * séances lues sert encore de garde-fou : sans AUCUN tri, `meilleurEffort` prenait toute sortie
 * pour un effort maximal, et une donnée aberrante (vélo étiqueté course, GPS qui saute, sortie à FC
 * basse) gonflait la VMA affichée (relecture du 12/11/2026).
 */
export function fcMaxPourEfforts(fcMax: number | null | undefined, seances: readonly { max_hr?: unknown }[]): number | null {
  if (fcMax != null) return fcMax;
  const pic = Math.max(0, ...(seances ?? []).map((s) => Number(s.max_hr) || 0));
  return pic > 120 ? pic : null;
}

/** Le pic de FC réellement atteint sur les {@link PIC_FC_JOURS} jours qui finissent le jour civil `jour`. */
export function picFcObserve(seances: readonly { date?: string | null; max_hr?: unknown }[], jour: string): number | null {
  const fin = Date.parse(`${jour}T12:00:00Z`);
  let pic = 0;
  for (const s of seances ?? []) {
    const t = Date.parse(`${String(s.date ?? "").slice(0, 10)}T12:00:00Z`);
    const v = Number(s.max_hr);
    if (Number.isFinite(t) && fin - t >= 0 && fin - t <= PIC_FC_JOURS * 86400000 && Number.isFinite(v) && v > pic) pic = v;
  }
  return pic > 0 ? pic : null;
}

/** Milieu de zone, en fraction de réserve cardiaque. Étroit par construction. */
const RESERVE: Record<Intensite, number> = {
  recup: 0.55,      // vraiment facile : on récupère, on ne s'entraîne pas
  endurance: 0.66,  // le cœur de l'entraînement, allure conversationnelle
  tempo: 0.80,
  seuil: 0.88,
  vma: 0.95,
};
/** Part du seuil mesuré, pour les intensités qu'il définit littéralement. */
const PART_SEUIL: Partial<Record<Intensite, number>> = { tempo: 0.93, seuil: 0.97, vma: 1.03 };

/**
 * Fenêtre de FC à tenir, en battements. `null` quand on ne sait pas : une cible
 * inventée est pire que pas de cible, l'athlète la suivrait.
 *
 * @param largeur amplitude totale voulue, plafonnée à {@link LARGEUR_MAX}.
 */
export function plageFc(intensite: Intensite, refs: ReferencesFc, largeur = 10): PlageFc | null {
  const l = Math.max(4, Math.min(LARGEUR_MAX, Math.round(largeur)));
  const demi = l / 2;
  const part = PART_SEUIL[intensite];
  // Au seuil et au-dessus : la mesure prime sur toute formule.
  if (part != null && refs.seuil != null && refs.seuil > 120) {
    const centre = refs.seuil * part;
    return borner({ lo: Math.round(centre - demi), hi: Math.round(centre + demi) }, refs);
  }
  if (refs.max == null || refs.repos == null) {
    // Sans FC de repos, la réserve n'est pas calculable. On retombe sur un pourcentage
    // de FC max — moins juste, mais honnête tant qu'il est ANNONCÉ comme tel.
    if (refs.max == null) return null;
    const approx: Record<Intensite, number> = { recup: 0.68, endurance: 0.76, tempo: 0.85, seuil: 0.90, vma: 0.95 };
    const centre = refs.max * approx[intensite];
    return borner({ lo: Math.round(centre - demi), hi: Math.round(centre + demi) }, refs);
  }
  const centre = refs.repos + (refs.max - refs.repos) * RESERVE[intensite];
  return borner({ lo: Math.round(centre - demi), hi: Math.round(centre + demi) }, refs);
}

/** Une cible ne sort jamais du domaine physiologique de l'athlète. */
function borner(p: PlageFc, refs: ReferencesFc): PlageFc {
  const plancher = refs.repos != null ? refs.repos + 10 : 90;
  const plafond = refs.max ?? 220;
  const lo = Math.max(plancher, Math.min(p.lo, plafond - 4));
  const hi = Math.max(lo + 4, Math.min(p.hi, plafond));
  return { lo, hi };
}

/** « 152-162 bpm ». Rend `null` plutôt qu'une plage vide : l'écran doit pouvoir se taire. */
export function plageLisible(p: PlageFc | null): string | null {
  return p ? `${p.lo}-${p.hi} bpm` : null;
}

/** Sous ce nombre de footings mesurés, l'habitude n'est pas établie. */
export const FOOTINGS_MIN = 8;
/** En deçà, l'écart n'est pas significatif : on ne bouge pas la cible pour 2 battements. */
export const ECART_MIN = 4;
/** Garde-fou bas : on ne descend jamais une cible d'endurance sous ce % de réserve. */
export const PLANCHER_RESERVE = 0.45;

/**
 * AJUSTE LA CIBLE D'ENDURANCE À CE QUE L'ATHLÈTE FAIT VRAIMENT — dans un seul sens.
 *
 * Le modèle de Karvonen place l'endurance à 66 % de réserve. Sur un athlète réel
 * (06/09/2026) cela donnait 156-166 bpm alors que ses footings tournent à 143-152 : il
 * court ses footings PLUS FACILE que la théorie, et il a raison — c'est le principe
 * 80/20, et lui imposer 10 battements de plus transformerait ses jours faciles en jours
 * moyens, la faute la plus répandue en course à pied.
 *
 * ⚠️ L'AJUSTEMENT EST ASYMÉTRIQUE, ET C'EST TOUT L'INTÉRÊT. On suit l'athlète quand il
 * court PLUS FACILE que la théorie ; on ne le suit PAS quand il court plus dur. Sinon
 * on validerait précisément l'erreur qu'on veut corriger chez le débutant qui fait tous
 * ses footings en zone 3. La théorie sert alors de plafond, la pratique de plancher.
 *
 * Rien ne bouge pour le seuil ni la VMA : ces zones-là sont définies par une mesure
 * (le seuil), pas par une habitude.
 *
 * @param observees FC moyennes de ses footings récents, en battements.
 */
export function cibleEndurance(refs: ReferencesFc, observees: readonly number[], largeur = 10): PlageFc | null {
  const theorique = plageFc("endurance", refs, largeur);
  if (!theorique) return null;
  const mesures = (observees ?? []).filter((v): v is number => typeof v === "number" && Number.isFinite(v) && v > 60 && v < 230);
  if (mesures.length < FOOTINGS_MIN) return theorique;

  // MÉDIANE, pas moyenne : une seule séance en côtes ou un capteur qui décroche ne doit
  // pas déplacer la cible de tout un athlète.
  const triees = [...mesures].sort((a, b) => a - b);
  const mediane = triees.length % 2
    ? triees[(triees.length - 1) / 2]
    : (triees[triees.length / 2 - 1] + triees[triees.length / 2]) / 2;

  const centreTheorique = (theorique.lo + theorique.hi) / 2;
  if (mediane >= centreTheorique - ECART_MIN) return theorique;   // il ne court pas plus facile : on ne bouge pas

  // Plancher : même en suivant l'athlète, une cible d'endurance ne descend pas au point
  // de ne plus rien entraîner (marche rapide, capteur en vrac, séances de récupération
  // comptées à tort comme des footings).
  const plancher = refs.max != null && refs.repos != null
    ? refs.repos + (refs.max - refs.repos) * PLANCHER_RESERVE
    : centreTheorique - 25;
  const centre = Math.max(plancher, mediane);
  const demi = Math.max(2, Math.min(LARGEUR_MAX, Math.round(largeur)) / 2);
  return borner({ lo: Math.round(centre - demi), hi: Math.round(centre + demi) }, refs);
}

// ─────────────────────────────────────────────────────────────────────────────
//  LES CIBLES DE FC ENVOYÉES À LA MONTRE, ET LE FOOTING « TROP INTENSE » (07/11/2026)
//
//  La demande : « est-ce que pour la fréquence cardiaque tu peux faire de même, ajuster s'il y
//  a des différences trop majeures lors des séances ». Mesuré sur les séances d'octobre d'un coureur :
//  des « Footing en endurance » courus à 164, 166 et 170 bpm, comptés FACILES par le plan
//  (le seul seuil « dur » était 85 % de la FC max, 180 bpm chez lui), et une montre qui ne
//  recevait que « Z1 HR / Z2 HR » — les zones d'intervals.icu, larges d'une vingtaine de
//  battements. Deux décisions, une seule source de chiffres :
//   · la MONTRE reçoit des battements précis (10 bpm) pour l'endurance et la récupération ;
//   · le PLAN compte comme dur un footing couru nettement au-dessus de l'endurance.
// ─────────────────────────────────────────────────────────────────────────────

/** Battements au-dessus du haut de la zone d'endurance au-delà desquels un footing est « dur ». */
export const MARGE_FOOTING_DUR = 5;

export type CiblesFc = {
  /** Corps d'un footing ou d'une sortie longue — suit l'athlète vers le BAS (`cibleEndurance`). */
  endurance: PlageFc;
  /** Échauffement, retour au calme, récupération et récups entre répétitions. */
  recup: PlageFc;
  /** FC moyenne à partir de laquelle une course compte comme une séance DURE. */
  plafondFooting: number;
  /**
   * La FC max réglée dans intervals.icu, lue au moment de l'envoi (`fcMaxMontre`).
   * ⚠️ intervals.icu NE COMPREND PAS les battements absolus (« 133-143bpm » : vérifié le
   * 07/11/2026, l'étape arrive sans cible). Il comprend « 62.7-67.5% HR », en % de SA FC max.
   * Sans elle, aucune étape en battements : on ne convertit pas avec une FC max qui n'est
   * pas celle que la montre appliquera.
   */
  maxMontre?: number | null;
};

/** Les cibles, avec la FC max qu'intervals.icu appliquera. `null` si l'une manque. */
export function avecFcMaxMontre(cibles: CiblesFc | null, maxMontre: number | null): CiblesFc | null {
  if (!cibles || !(maxMontre != null && Number.isFinite(maxMontre) && maxMontre > 100)) return null;
  // ⚠️ UNE FC MAX DE MONTRE PLUS BASSE QUE NOS CIBLES (crash-test du 07/11/2026) : un réglage
  // intervals.icu jamais mis à jour (150) contre une FC réellement atteinte de 190 donnait
  // « 94-100.7% HR » — une cible au-dessus du maximum que la montre croit possible. On garde
  // alors ses zones plutôt qu'envoyer un pourcentage impossible.
  if (Math.max(cibles.endurance.hi, cibles.recup.hi) > maxMontre) return null;
  return { ...cibles, maxMontre };
}

/** Une fenêtre reçue d'un écran, si elle tient debout : entiers humains, 4 à 20 battements de large. Sinon `null`. */
export function fenetreValide(lo: unknown, hi: unknown): PlageFc | null {
  if (typeof lo !== "number" || typeof hi !== "number" || !Number.isInteger(lo) || !Number.isInteger(hi)) return null;
  return lo >= 35 && hi <= 240 && hi - lo >= 4 && hi - lo <= 20 ? { lo, hi } : null;
}

/**
 * L'étape d'une séance cardiaque d'Enregistrer : LA fenêtre affichée, en % de la FC max de la montre. « Z2 HR »
 * envoyait la zone d'intervals.icu, large d'une vingtaine de battements et calée ailleurs (23/12/2026).
 * `enBattements` faux : sans FC max réglée là-bas, ou plus basse que la cible, la montre garde SA zone (et l'écran le dit).
 */
export function etapeCardio(minutes: number, zone: number, fenetre: PlageFc | null, maxMontre: number | null): { etape: string; enBattements: boolean } {
  const ok = fenetre != null && maxMontre != null && Number.isFinite(maxMontre) && maxMontre > 100 && fenetre.hi <= maxMontre;
  return { etape: `- ${minutes}m ${ok ? plageEnPctMax(fenetre, maxMontre) : `Z${zone} HR`}`, enBattements: ok };
}

/** Une plage en battements, écrite en % de la FC max de la montre, au dixième (≈ 0,2 bpm). */
export function plageEnPctMax(pl: PlageFc, max: number): string {
  const pct = (b: number) => Math.round((b / max) * 1000) / 10;
  return `${pct(pl.lo)}-${pct(pl.hi)}% HR`;
}

/**
 * Les cibles de FC d'un athlète, ou `null`.
 *
 * ⚠️ SEULEMENT SUR DES MESURES. Une FC max tirée de l'âge (220 − âge) se trompe de ±10 à
 * 12 bpm pour un individu : la montre ferait alors sonner un athlète sur une zone qui n'est
 * pas la sienne. Sans FC max mesurée (ou seuil mesuré), on garde les zones d'intervals.icu.
 *
 * `footings` : FC moyennes de ses footings récents. Le plafond, lui, reste THÉORIQUE : le
 * caler sur ses footings (qui peuvent être trop rapides) validerait l'erreur à corriger.
 */
export function ciblesFcAthlete(refs: ReferencesFc, footings: readonly number[]): CiblesFc | null {
  if (refs.source !== "mesures" && refs.source !== "seuil") return null;
  const theorique = plageFc("endurance", refs);
  const recupTheorique = plageFc("recup", refs);
  if (!theorique || !recupTheorique) return null;
  const plafondFooting = theorique.hi + MARGE_FOOTING_DUR;
  // Les footings trop intenses ne déplacent pas la cible : ce sont eux qu'on veut corriger.
  const endurance = cibleEndurance(refs, footings.filter((v) => v < plafondFooting)) ?? theorique;
  // La récupération reste SOUS l'endurance : une récup plus haute que le footing est absurde.
  const hi = Math.min(recupTheorique.hi, endurance.lo);
  const plancher = refs.repos != null ? refs.repos + 10 : 90;
  const recup = { lo: Math.max(plancher, hi - 10), hi: Math.max(plancher + 4, hi) };
  return { endurance, recup, plafondFooting };
}

/** Une course de plus de 20 min dont la FC moyenne atteint le plafond est une séance dure. */
export function footingTropIntense(fcMoyenne: unknown, dureeSec: unknown, cibles: CiblesFc | null): boolean {
  const fc = Number(fcMoyenne), sec = Number(dureeSec);
  return !!cibles && fcMoyenne != null && Number.isFinite(fc) && Number.isFinite(sec) && sec >= 20 * 60 && fc >= cibles.plafondFooting;
}

/**
 * LA FC MAX ACTUELLE (Cyprien, 07/11/2026 : « trouve ma FC max actuelle grâce à Garmin, sinon
 * selon les anciennes séances : au moins la plus haute des 6 derniers mois »).
 *
 * ⚠️ PLUS LE MAXIMUM DE TOUT L'HISTORIQUE. Un pic d'il y a un an et demi ne dit plus la FC max
 * d'aujourd'hui (elle baisse d'environ un battement par an, et un capteur peut s'emballer une
 * fois) ; il faisait des zones trop hautes. Ordre retenu :
 *  1. la FC max DÉCLARÉE (test, profil) ;
 *  2. sinon la FC max de la MONTRE : le réglage de course d'intervals.icu, que chaque séance
 *     Garmin porte (`athlete_max_hr`, gardé dans `garmin_metrics.maxHR` à la synchro) ;
 *  3. et jamais SOUS le pic réellement atteint pendant les {@link PIC_FC_JOURS} derniers jours
 *     (`referencesFc` garde le plus haut des deux) — sans autre source, ce pic seul.
 */
export const PIC_FC_JOURS = 183;

/**
 * Une séance est-elle DURE d'après son TYPE ? Les types d'endurance (easy, long, trail, footing,
 * récup, fond, marche) d'abord écartés, puis les mots de la qualité.
 * ⚠️ UNE SEULE DÉFINITION pour le coach (`isHardType`) et la montre (`ciblesFcPour`). La montre
 * n'écartait pas les types d'endurance : « long tempo » ou « trail côte » étaient un footing pour le
 * coach et une séance dure pour la montre, et leurs cibles de FC divergeaient (17/11/2026).
 */
export function estTypeDur(type?: string | null): boolean {
  const x = String(type ?? "").toLowerCase();
  if (/easy|recovery|long|trail|endurance|footing|récup|fond|marche/.test(x)) return false;
  return /interval|vma|tempo|seuil|race|hill|fractionn|côte|cote|sprint|vif|fartlek|threshold/.test(x);
}

/** Les footings qui calent les cibles de FC : ceux des 60 derniers jours, aujourd'hui compris. */
export const JOURS_FOOTINGS_FC = 60;
/**
 * Le premier jour (« AAAA-MM-JJ ») de la fenêtre des footings, vue depuis `maintenant` : J-59.
 * ⚠️ UNE SEULE DÉFINITION pour le coach (`coachContext`) et pour la montre (`ciblesFcPour`, envois
 * admin). Le coach retenait J-59 à J, la montre J-60 à J : un footing tombé pile à J-60 donnait
 * 120-130 bpm à la montre et 136-146 au plan (@HeadCoach, 17/11/2026).
 */
export function premierJourFootingsFc(maintenant: number): string {
  return new Date(maintenant - (JOURS_FOOTINGS_FC - 1) * 86400000).toISOString().slice(0, 10);
}
export const maxDeReference = (declaree: unknown, montre: unknown): number | null => {
  const v = (x: unknown) => { const n = Number(x); return x != null && x !== "" && Number.isFinite(n) && n > 100 && n < 240 ? n : null; };
  return v(declaree) ?? v(montre);
};

/**
 * LA FC MAX DE SAISON (07/11/2026 : un coureur constatait une FC max atteinte plus haute
 * l'été que l'hiver).
 *
 * Mesuré sur un historique réel : pic du mois 202 en décembre, 199 en janvier, 198 en février,
 * 204 à 212 le reste de l'année. La FC max PHYSIOLOGIQUE bouge peu, mais celle qu'on ATTEINT
 * en séance suit la chaleur (le cœur bat plus vite pour refroidir le corps) : en hiver, des
 * zones calées sur le pic de l'été sont trop hautes de 2 à 4 battements.
 *
 * Estimation : le plus haut de deux pics — celui des {@link FENETRE_SAISON_JOURS} derniers jours
 * (la forme et la saison du moment) et celui des MÊMES semaines l'an dernier (pour ne pas
 * plonger faute d'effort maximal récent) —, jamais au-dessus de la FC max de référence.
 *
 * ⚠️ SANS SAISON DÉJÀ VÉCUE, PAS D'ESTIMATION. Un coureur sans séance aux mêmes semaines l'an
 * dernier garde sa référence : seul un pic récent pourrait n'être qu'une période sans effort
 * dur, et ferait des zones trop basses. Une estimation inventée est pire que la référence.
 *
 * La température enregistrée sur une séance n'est PAS la température de l'air (capteur du
 * poignet, chauffé par le corps : 15-16 °C en moyenne en plein hiver) : on ne s'en
 * sert pas, la période suffit.
 */
export const FENETRE_SAISON_JOURS = 42;
/** Demi-largeur de la fenêtre « mêmes semaines l'an dernier », centrée sur la date d'il y a un an. */
export const DEMI_FENETRE_AN_DERNIER_JOURS = 21;

/**
 * ⚠️ ET SANS HIVER DÉJÀ ENREGISTRÉ, QUAND L'AIR EST FROID (demande du 07/11/2026 : « fais baisser
 * d'à peu près 5 bpm quand l'individu arrive en hiver, malgré le fait qu'il n'a pas de donnée
 * d'avant »). C'est une ESTIMATION, pas une mesure — exception assumée à la règle « on ne
 * fabrique pas la donnée », pour trois raisons : le sens est PRUDENT (zones un peu plus basses,
 * footing compté dur un peu plus tôt), l'écart mesuré sur un historique réel est le double (198-202 l'hiver
 * contre 209-212), et la baisse s'efface dès que l'athlète a ses propres données d'hiver.
 * « Froid » se lit dans l'AIR, à l'endroit où il court (prévisions MET Norway de la semaine,
 * moyenne des minimales et maximales sous {@link SEUIL_FROID_C} °C) — pas sur le calendrier :
 * novembre à Nice ou en Australie n'est pas l'hiver du nord de l'Europe. Un effort récent plus haut que la
 * baisse l'emporte : on ne descend jamais sous une FC réellement atteinte ces 6 semaines.
 *
 * ⚠️ POURQUOI 5, ET CE QUE DISENT LES SOURCES (recherche PubMed du 07/11/2026). Aucune ne donne
 * une valeur valable pour tous :
 *  · Renberg 2014, J Therm Biol (PMID 25436945) — 9 coureuses sur tapis de 20 à −14 °C : la FC
 *    de pic AUGMENTE avec la température ambiante ; l'ampleur n'est pas dans le résumé.
 *  · Sandsund 1998, Eur J Appl Physiol (PMID 9562357) — skieurs d'élite, −15 contre 23 °C :
 *    AUCUNE différence de FC maximale.
 *  · Pendergast 1988, Med Sci Sports Exerc (PMID 3057318) — la FC max baisse quand le CORPS se
 *    refroidit (température centrale), ce que l'air froid ne fait pas à un coureur habillé.
 * La donnée la plus sûre est l'athlète lui-même : sur cet historique, les pics d'hiver (198-202)
 * sont en moyenne ~7 bpm sous ceux d'été (202-209). 5 reste en deçà : une estimation prudente,
 * que SES données remplacent dès qu'il a un hiver enregistré.
 */
export const BAISSE_HIVER_BPM = 5;
export const SEUIL_FROID_C = 8;

/** L'air de la semaine est-il froid ? Moyenne des (min + max) / 2 des prévisions ; `false` sans prévisions. */
export function airFroid(jours: readonly { tempMax?: unknown; tempMin?: unknown }[] | null | undefined): boolean {
  // Des NOMBRES seulement : « » se lisait 0 °C, et deux cases vides faisaient un jour glacial.
  const t = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v > -60 && v < 60 ? v : null);
  const moyennes = (jours ?? []).map((j) => {
    const a = t(j?.tempMax), b = t(j?.tempMin);
    return a != null && b != null ? (a + b) / 2 : null;
  }).filter((x): x is number => x != null);
  if (moyennes.length < 3) return false;
  return moyennes.reduce((s, x) => s + x, 0) / moyennes.length < SEUIL_FROID_C;
}

export function fcMaxSaison(reference: number | null, picRecent: unknown, picAnDernier: unknown, froid = false): number | null {
  const v = (x: unknown) => { const n = Number(x); return x != null && x !== "" && Number.isFinite(n) && n > 150 && n < 240 ? n : null; };
  const ref = v(reference);
  const anDernier = v(picAnDernier);
  if (ref == null) return ref;
  if (anDernier == null) return froid ? Math.min(ref, Math.max(ref - BAISSE_HIVER_BPM, v(picRecent) ?? 0)) : ref;
  return Math.min(ref, Math.max(anDernier, v(picRecent) ?? 0));
}
