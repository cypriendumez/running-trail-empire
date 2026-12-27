/**
 * DEUX REPROCHES DE L'ATHLÈTE, DEUX DÉFAUTS RÉELS (06/09/2026).
 *
 * 1. « En deux jours j'ai eu les mêmes séances. » Vrai : TOUS les créneaux de footing
 *    recevaient exactement la même séance — même titre, même distance, même texte.
 *    Seule l'allure bougeait, et seulement parce que la météo changeait.
 *
 * 2. « La fréquence cardiaque à respecter est de 129 à 162, c'est beaucoup trop large. »
 *    Vrai aussi, et pire que ça : le Ghost Runner calculait ses zones avec
 *    `baseline?.max_hr ?? 190`. La table `performance_baselines` de cet athlète est
 *    VIDE — il courait donc sur un 190 générique alors que sa FC max réellement
 *    enregistrée est 212 (29 séances au-dessus de 200 : ce n'est pas un capteur qui
 *    décroche) et son seuil mesuré 192. Cibles décalées d'une vingtaine de battements,
 *    et larges de ~21 bpm par zone.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { execSync } from "node:child_process";
import { referencesFc, plageFc, plageLisible, cibleEndurance, LARGEUR_MAX, FOOTINGS_MIN, ECART_MIN, PLANCHER_RESERVE, estSortieFacile, PART_FC_FACILE as PART_FC_FACILE_COMMUN, PART_FC_DURE as PART_FC_DURE_COMMUN } from "../src/lib/coach/fcCible";
import { repartirFootings, varianteFooting, AMPLITUDE } from "../src/lib/coach/footings";
import { robustWeeklyKm, type RunLike } from "../src/lib/running/volume";
import { PART_FC_DURE } from "../src/lib/ai/coachContext";
import { computeQualityBudget, SEANCES_AVANT_QUALITE, SEANCES_QUALITE_LIBRE } from "../src/lib/coach/qualityBudget";
import { manqueDeVolume, PART_ACCEPTABLE, CIBLE_MIN_KM } from "../src/lib/coach/ecartVolume";

let passed = 0; const fails: string[] = [];
function test(nom: string, fn: () => void) {
  try { fn(); passed++; console.log(`  OK ${nom}`); }
  catch (e) { fails.push(`${nom} — ${(e as Error).message}`); console.log(`  ✗ ${nom}`); }
}
function codeOf(path: string): string {
  return readFileSync(path, "utf8")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .split("\n").map((l) => l.replace(/(^|[^:])\/\/.*$/, "$1")).join("\n");
}
/** Le cas réel qui a déclenché tout ça. */
const REEL = { maxObservee: 212, repos: 63, seuil: 192 };

console.log("\nLA RÉFÉRENCE — une mesure passe avant toute formule");

test("la FC max mesurée l'emporte sur l'âge", () => {
  const r = referencesFc(REEL);
  assert.equal(r.max, 212, "220 - âge aurait donné 200, et le défaut d'origine 190");
  assert.equal(r.source, "mesures");
});

test("un capteur qui décroche n'est pas un record", () => {
  // Une FC max « observée » sous 150 est un artefact, pas une performance.
  const r = referencesFc({ maxObservee: 120, seuil: 192 });
  assert.notEqual(r.max, 120);
  assert.equal(r.source, "seuil", "on retombe sur le seuil, qui reste une MESURE");
  assert.equal(r.max, Math.round(192 / 0.92));
});

test("l'âge ne donne JAMAIS de FC max (Cyprien, 12/11/2026 : « la refuser partout »)", () => {
  // 220 − âge se trompe de 10 à 12 bpm pour un individu. Un appelant qui passerait encore un âge
  // n'obtient rien : la FC max reste inconnue, et c'est dit.
  const r = referencesFc({ age: 20 } as Parameters<typeof referencesFc>[0]);
  assert.equal(r.max, null, "une FC max est tirée de l'âge");
  assert.equal(r.source, "aucune");
});

test("sans rien, on ne prétend rien", () => {
  const r = referencesFc({});
  assert.equal(r.max, null);
  assert.equal(r.source, "aucune");
  assert.equal(plageFc("endurance", r), null, "une cible inventée serait suivie");
  assert.equal(plageLisible(null), null);
});

console.log("\nLA CIBLE — étroite, sinon elle ne cible rien");

test("toute plage tient dans la largeur annoncée", () => {
  const r = referencesFc(REEL);
  for (const i of ["recup", "endurance", "tempo", "seuil", "vma"] as const) {
    const p = plageFc(i, r)!;
    assert.ok(p, `${i} sans cible`);
    assert.ok(p.hi - p.lo <= LARGEUR_MAX, `${i} : ${p.hi - p.lo} bpm, au-delà du maximum`);
    assert.ok(p.hi > p.lo, `${i} : plage vide`);
  }
  assert.equal(LARGEUR_MAX, 12, "largeur maximale : décision d'entraîneur, à changer sciemment");
});

test("le cas réel : bien plus étroit ET bien plus haut qu'avant", () => {
  const p = plageFc("endurance", referencesFc(REEL))!;
  // AVANT : Math.round(190 * 0.60) à Math.round(190 * 0.70) = 114-133, soit 19 bpm.
  assert.ok(p.hi - p.lo <= 10, `${p.hi - p.lo} bpm de large`);
  assert.ok(p.lo > 133, `cible basse à ${p.lo} : on reste sur l'ancienne référence de 190`);
  // La RÉSERVE cardiaque, pas un simple % de FC max : 63 + (212-63) × 0,66 = 161.
  // Un % de FC max donnerait 212 × 0,66 = 140, soit 20 battements trop bas.
  const centre = (p.lo + p.hi) / 2;
  assert.ok(Math.abs(centre - 161) <= 1.5, `centre à ${centre} : la réserve cardiaque n'est plus utilisée`);
  assert.equal(plageLisible(p), `${p.lo}-${p.hi} bpm`);
});

test("les intensités du seuil s'ancrent sur le SEUIL MESURÉ", () => {
  const avec = plageFc("seuil", referencesFc(REEL))!;
  // 97 % de 192 = 186 : la plage doit l'encadrer.
  assert.ok(avec.lo <= 186 && avec.hi >= 186, `${avec.lo}-${avec.hi} n'encadre pas 97 % du seuil`);
  // Sans seuil mesuré, on retombe sur la réserve cardiaque — et ça doit rester cohérent.
  const sans = plageFc("seuil", referencesFc({ maxObservee: 212, repos: 63 }))!;
  assert.ok(sans.hi <= 212 && sans.lo >= 73, "hors du domaine physiologique");
});

test("une cible ne sort jamais du domaine de l'athlète", () => {
  // ⚠️ Cas où le bornage MORD : à 95 % de réserve avec une plage large, le haut de la
  // fenêtre dépasse la FC max. Sans bornage, on demanderait l'impossible.
  const r = referencesFc({ maxObservee: 190, repos: 60 });
  const p = plageFc("vma", r, 12)!;
  assert.ok(p.hi <= 190, `cible à ${p.hi} au-dessus de la FC max`);
  // FC max DÉCLARÉE : une valeur « observée » de 100 serait — à raison — rejetée
  // comme un capteur qui décroche, et on ne testerait alors plus le bornage.
  const serre = plageFc("vma", referencesFc({ maxDeclaree: 100, repos: 60 }), 12)!;
  assert.ok(serre.hi <= 100, `cible à ${serre.hi} au-dessus d'une FC max de 100`);
  assert.ok(serre.lo >= 70, `cible à ${serre.lo} sous le repos + 10`);
  assert.ok(serre.hi > serre.lo, "plage vide après bornage");
  // …et le bornage BAS doit mordre aussi : avec une réserve cardiaque étroite
  // (100 - 80 = 20 battements), la fenêtre descendrait sous le repos + 10.
  const bas = plageFc("recup", referencesFc({ maxDeclaree: 100, repos: 80 }), 12)!;
  assert.ok(bas.lo >= 90, `cible basse à ${bas.lo} : sous le plancher de repos + 10`);
});

test("les intensités montent bien dans l'ordre", () => {
  const r = referencesFc(REEL);
  const ordre = (["recup", "endurance", "tempo", "seuil", "vma"] as const).map((i) => plageFc(i, r)!.lo);
  for (let i = 1; i < ordre.length; i++)
    assert.ok(ordre[i] > ordre[i - 1], `${ordre[i]} ne dépasse pas ${ordre[i - 1]}`);
});

console.log("\nLES FOOTINGS — trois jours de suite ne peuvent pas être le même jour");

test("la répartition garde le volume de la semaine", () => {
  for (const [n, km] of [[3, 7.65], [2, 10], [5, 8], [4, 6]] as [number, number][]) {
    const r = repartirFootings(n, km, 4, 18);
    const somme = r.reduce((a, b) => a + b, 0);
    assert.ok(Math.abs(somme - n * km) <= n * 0.5, `n=${n} : ${somme} au lieu de ${n * km}`);
  }
});

test("elle varie VRAIMENT quand les bornes le permettent", () => {
  const r = repartirFootings(3, 10, 4, 18);
  assert.ok(new Set(r).size > 1, `trois fois la même distance : ${r.join("/")}`);
  assert.ok(Math.max(...r) - Math.min(...r) >= 10 * AMPLITUDE, "variation trop timide pour se voir");
});

test("le volume tient même quand le plafond mord", () => {
  // Le cas réel : 3 footings visant 7,65 km, plafonnés à 7,65 (85 % de la sortie longue).
  // Sans redistribution après bornage, la semaine perdrait des kilomètres en silence.
  const r = repartirFootings(3, 7.65, 4, 7.65);
  const somme = r.reduce((a, b) => a + b, 0);
  assert.ok(somme >= 3 * 7.65 - 0.8, `${somme} km au lieu de ${(3 * 7.65).toFixed(1)} : volume perdu au bornage`);
  const r2 = repartirFootings(4, 12, 4, 13);
  assert.ok(r2.reduce((a, b) => a + b, 0) >= 4 * 12 - 1, "volume perdu sur 4 footings");
});

test("les bornes sont respectées, même serrées", () => {
  for (const v of repartirFootings(3, 7.65, 7, 8)) {
    assert.ok(v >= 7 && v <= 8, `${v} hors des bornes`);
  }
  assert.deepEqual(repartirFootings(0, 10, 4, 18), []);
  assert.deepEqual(repartirFootings(3, 0, 4, 18), [0, 0, 0], "sans volume, pas de distance inventée");
});

test("la répartition est DÉTERMINISTE", () => {
  // Un plan qui change à chaque rafraîchissement de page n'est plus un plan.
  assert.deepEqual(repartirFootings(3, 7.65, 4, 15), repartirFootings(3, 7.65, 4, 15));
});

test("chaque footing de la semaine a sa propre intention", () => {
  const v = [0, 1, 2].map((i) => varianteFooting(i, 3, {}));
  assert.equal(new Set(v).size, 3, `intentions répétées : ${v.join("/")}`);
  assert.equal(v[1], "lignes");
  assert.equal(v[2], "progressif");
  assert.equal(v[0], "base", "le premier suit souvent une séance dure : on n'y met pas d'accélérations");
});

test("aucune intensité ajoutée quand ce serait une faute", () => {
  for (const garde of [{ taper: true }, { semaineCourse: true }, { sansHistorique: true }, { douleur: true }])
    for (const rang of [0, 1, 2])
      assert.equal(varianteFooting(rang, 3, garde), "base", `${JSON.stringify(garde)} rang ${rang}`);
  assert.equal(varianteFooting(0, 1, {}), "base", "un seul footing : rien à varier");
  assert.equal(varianteFooting(Number.NaN, 3, {}), "base");
});

console.log("\nBRANCHEMENT");

test("le Ghost Runner n'utilise plus une FC max générique", () => {
  const src = codeOf("src/components/ghost-runner/GhostRunner.tsx");
  assert.doesNotMatch(src, /baseline\?\.max_hr \?\? 190/,
    "le 190 par défaut est revenu : les zones d'un athlète sans test seraient fausses");
  assert.match(codeOf("src/app/dashboard/ghost-runner/page.tsx"), /referencesAthlete\(/, "les références mesurées ne sont plus lues");
  assert.match(src, /cibleGuidee\(zone, refsFc, fcFootings \?\? \[\], refsSaison\)/, "la cible n'est plus calculée");
  // …et elle doit PILOTER les bornes : calculer la cible sans s'en servir ne change rien.
  // ⚠️ DEPUIS LA COURSE LIBRE (23/09/2026), la fourchette choisie par l'athlète passe
  // DEVANT la cible calculée — mais seulement en libre. Hors libre, c'est toujours la
  // cible resserrée qui pilote : l'assertion tient les deux branches d'un coup.
  assert.match(src, /hrLoRef\.current = libre \? Math\.min\(fcLo, fcHi\) : cible \? cible\.lo/, "la borne basse ignore la cible resserrée (ou la fourchette libre)");
  assert.match(src, /hrHiRef\.current = libre \? Math\.max\(fcLo, fcHi\) : cible \? cible\.hi/, "la borne haute ignore la cible resserrée (ou la fourchette libre)");
  const page = codeOf("src/app/dashboard/ghost-runner/page.tsx");
  assert.match(page, /gt\("max_hr", 150\)/, "la FC max observée n'est plus transmise, ou n'écarte plus les capteurs qui décrochent");
});

test("le plan varie ses footings", () => {
  const src = codeOf("src/lib/ai/autoPlan.ts");
  assert.match(src, /repartirFootings\(easySlots\.length/, "la distance ne varie plus");
  // ⚠️ Le titre ET le détail dépendent de la variante : compter les occurrences, sinon
  // en remplacer une seule laisse ce test au vert (défaut trouvé par mutation).
  // (17/11/2026 : la garde se lit par JOUR, `gardesDu(i)`, qui reprend toutes les gardes de la semaine.)
  const n = (src.match(/varianteFooting\(rang, easySlots\.length, gardesDu\(i\)\)/g) ?? []).length;
  assert.equal(n, 2, `${n} appel(s) à varianteFooting : le titre et le détail doivent tous deux en dépendre`);
  // 09/11/2026 : seuil retiré pour une périostite, ses lignes droites revenaient en fin de footing.
  assert.match(src, /const gardes = \{[^}]*\bdouleur\b[^}]*\};/, "la douleur en cours ne garde plus les footings de toute accélération");
  assert.match(src, /const gardesDu = \(i: number\) => \(\{ \.\.\.gardes,/, "la garde du jour ne reprend plus celles de la semaine (affûtage, course, douleur)");
  assert.doesNotMatch(src, /for \(const i of easySlots\) put\(i, \{\n\s*type: "Endurance", title: \(l\) => PLAN_T\[l\]\.enduranceTitre,/,
    "l'ancienne boucle qui posait la même séance partout est revenue");
});

test("les deux variantes sont traduites dans les 5 langues", () => {
  const i18n = readFileSync("src/lib/ai/planI18n.ts", "utf8");
  for (const cle of ["enduranceTitreLignes", "lignesDroites", "enduranceTitreProg", "footingProgressif"])
    assert.equal(i18n.split(`${cle}:`).length - 1, 6, `${cle} : 5 langues + le type attendus`);
});

console.log("\nL'ENDURANCE SUIT L'ATHLÈTE — mais dans UN SEUL SENS");

const FACILE = [143, 148, 152, 145, 150, 147, 153, 144, 149, 151];
const DUR = [172, 175, 170, 178, 174, 171, 176, 173, 177, 169];

test("on suit celui qui court PLUS FACILE que la théorie", () => {
  // Cas réel : théorique 156-166, footings réellement tenus à 143-152. Lui imposer
  // 10 battements de plus transformerait ses jours faciles en jours moyens — la faute
  // la plus répandue en course à pied.
  const p = cibleEndurance(referencesFc(REEL), FACILE)!;
  assert.ok(p.hi < 156, `cible haute à ${p.hi} : on n'a pas suivi l'athlète`);
  assert.ok(p.lo >= 138, `cible basse à ${p.lo} : on est descendu trop bas`);
  assert.ok(p.hi - p.lo <= 10, "la cible ajustée doit rester étroite");
});

test("on ne suit PAS celui qui court plus dur — c'est tout l'intérêt", () => {
  // Sinon on validerait le débutant qui fait tous ses footings en zone 3.
  const theorique = plageFc("endurance", referencesFc(REEL))!;
  assert.deepEqual(cibleEndurance(referencesFc(REEL), DUR), theorique,
    "la pratique ne doit jamais RELEVER la cible : la théorie reste le plafond");
});

test("une habitude ne s'établit pas sur trois séances", () => {
  const theorique = plageFc("endurance", referencesFc(REEL))!;
  assert.deepEqual(cibleEndurance(referencesFc(REEL), FACILE.slice(0, FOOTINGS_MIN - 1)), theorique);
  assert.deepEqual(cibleEndurance(referencesFc(REEL), []), theorique);
  assert.equal(FOOTINGS_MIN, 8, "seuil de données : décision d'entraîneur");
});

test("un écart minuscule ne déplace rien", () => {
  const centre = (plageFc("endurance", referencesFc(REEL))!.lo + plageFc("endurance", referencesFc(REEL))!.hi) / 2;
  const presque = Array.from({ length: 10 }, () => Math.round(centre - ECART_MIN + 1));
  assert.deepEqual(cibleEndurance(referencesFc(REEL), presque), plageFc("endurance", referencesFc(REEL))!,
    "on ne bouge pas la cible d'un athlète pour deux battements");
});

test("c'est la MÉDIANE : une séance en côtes ne déplace pas la cible", () => {
  // ⚠️ Les valeurs extrêmes sont placées AU MILIEU du tableau : avec `FACILE` telle
  // quelle, la médiane par position et la vraie médiane tombaient sur le même chiffre
  // par coïncidence, et retirer le tri ne faisait rougir personne (trouvé par mutation).
  const avec = [143, 144, 145, 146, 147, 205, 208, 148, 149, 150, 151, 152];
  const sans = cibleEndurance(referencesFc(REEL), FACILE)!;
  const ecart = Math.abs(cibleEndurance(referencesFc(REEL), avec)!.lo - sans.lo);
  assert.ok(ecart <= 3, `deux valeurs extrêmes ont déplacé la cible de ${ecart} bpm : ce n'est pas une médiane`);
});

test("un plancher empêche de suivre l'athlète jusqu'à l'absurde", () => {
  // Marche rapide comptée à tort, capteur en vrac : la cible ne doit pas s'effondrer.
  const tresBas = Array.from({ length: 12 }, () => 95);
  const p = cibleEndurance(referencesFc(REEL), tresBas)!;
  const plancher = 63 + (212 - 63) * PLANCHER_RESERVE;
  assert.ok(p.lo >= plancher - 6, `cible à ${p.lo}, sous le plancher de ${Math.round(plancher)}`);
});

test("les valeurs impossibles sont écartées avant tout calcul", () => {
  const theorique = plageFc("endurance", referencesFc(REEL))!;
  assert.deepEqual(cibleEndurance(referencesFc(REEL), [40, 41, 42, 43, 44, 45, 46, 47, 48, 49]), theorique,
    "des FC sous 60 bpm ne sont pas des footings");
  assert.deepEqual(cibleEndurance(referencesFc(REEL), [Number.NaN, 250, 0, -1]), theorique);
  assert.equal(cibleEndurance(referencesFc({}), FACILE), null, "sans référence, aucune cible");
});

test("seule l'ENDURANCE s'ajuste — pas le seuil ni la VMA", () => {
  const src = codeOf("src/components/ghost-runner/GhostRunner.tsx");
  assert.match(src, /const cibleDeZone = \(zone: number\) => cibleGuidee\(zone, refsFc, fcFootings \?\? \[\], refsSaison\);/, "Enregistrer calcule de nouveau sa cible à sa façon");
  assert.doesNotMatch(src, /\b(cibleEndurance|plageFc)\(/, "une deuxième formule de cible est revenue dans l'écran");
  const page = codeOf("src/app/dashboard/ghost-runner/page.tsx");
  // 23/12/2026 : LA lecture du coach et de la montre (course, 60 jours), pas un tri à part qui comptait le vélo.
  assert.match(page, /lireFootingsFc\(supabase, user!\.id\)/, "Enregistrer lit de nouveau ses footings à sa façon");
  assert.match(page, /const fcFootings = fcDesFootings\(/, "Enregistrer trie de nouveau ses footings à sa façon");
  assert.match(page, /fcFootings=\{eRecentes \? null : fcFootings\}/, "les footings réels ne sont plus transmis");
});

console.log("\nLE VOLUME DE RÉFÉRENCE — « robuste » doit vouloir dire STABLE");

/** Trace synthétique : `km` kilomètres tous les deux jours, sur `jours` jours. */
function courses(jours: number, km: number, depuis = Date.now()): RunLike[] {
  const out: RunLike[] = [];
  for (let d = 0; d < jours; d += 2)
    out.push({ date: new Date(depuis - d * 86400000).toISOString().slice(0, 10), distance_km: km } as RunLike);
  return out;
}

test("une charge régulière donne un volume régulier", () => {
  const r = robustWeeklyKm(courses(70, 10), Date.now(), 8);
  assert.ok(r, "pas de volume calculé");
  // 10 km tous les deux jours = 35 km par semaine.
  assert.ok(Math.abs(r!.km - 35) <= 5, `${r!.km} km au lieu de ~35`);
});

test("le volume ne SAUTE pas d'un jour à l'autre", () => {
  // ⚠️ C'est le défaut mesuré : en tranches figées, avancer l'ancre d'un jour redécoupe
  // toutes les semaines d'un coup. Sur un compte réel, la médiane sautait de 25,8 km en
  // 24 h — donc la taille des footings prescrits avec elle.
  const runs = courses(80, 12);
  // Une grosse sortie isolée, exactement le genre de séance qui changeait de tranche.
  runs.push({ date: new Date(Date.now() - 9 * 86400000).toISOString().slice(0, 10), distance_km: 30 } as RunLike);
  const serie: number[] = [];
  for (let d = 14; d >= 0; d--) serie.push(robustWeeklyKm(runs, Date.now() - d * 86400000, 8)?.km ?? 0);
  const sauts = serie.slice(1).map((v, i) => Math.abs(v - serie[i]));
  assert.ok(Math.max(...sauts) <= 12,
    `saut de ${Math.max(...sauts).toFixed(1)} km d'un jour à l'autre : le volume n'est pas stable`);
});

test("il faut de la matière pour prétendre à une médiane", () => {
  assert.equal(robustWeeklyKm(courses(10, 10), Date.now(), 8), null, "10 jours ne font pas une référence");
  assert.equal(robustWeeklyKm([], Date.now(), 8), null);
});

test("les semaines de coupure restent comptées à part", () => {
  // ⚠️ Décor AVEC coupure : avec 8 semaines pleines, `weeksOff` vaut 0 et l'assertion
  // « la somme fait 8 » passait quoi qu'il arrive (trouvé par mutation).
  const avecCoupure = courses(70, 10).filter((r) => {
    const age = Math.round((Date.now() - Date.parse(String(r.date) + "T12:00:00Z")) / 86400000);
    return age < 14 || age >= 35;   // trois semaines sans rien au milieu
  });
  const r = robustWeeklyKm(avecCoupure, Date.now(), 8)!;
  assert.ok(r.weeksOff >= 2, `${r.weeksOff} semaine(s) de coupure comptée(s) : la coupure n'est plus vue`);
  assert.equal(r.weeksRun + r.weeksOff, 8, "le compte des semaines ne tombe plus juste");
});

test("une semaine aberrante ne déplace pas la référence", () => {
  // MÉDIANE et non moyenne : une semaine à 120 km ne doit pas relever la référence
  // de tout un athlète qui tourne à 35.
  const normal = courses(70, 10);
  const avecPic = [...normal];
  for (let d = 21; d < 28; d++)
    avecPic.push({ date: new Date(Date.now() - d * 86400000).toISOString().slice(0, 10), distance_km: 18 } as RunLike);
  const sans = robustWeeklyKm(normal, Date.now(), 8)!.km;
  const avec = robustWeeklyKm(avecPic, Date.now(), 8)!.km;
  assert.ok(avec - sans <= 8, `la semaine à haut volume a relevé la référence de ${(avec - sans).toFixed(1)} km : ce n'est pas une médiane`);
});

test("les fenêtres SANS course ne comptent pas dans la médiane", () => {
  // Une coupure de trois semaines produit des dizaines de fenêtres à zéro. Les inclure
  // ferait s'effondrer la référence d'un athlète qui court pourtant 35 km par semaine.
  // ⚠️ La coupure doit couvrir PLUS DE LA MOITIÉ des fenêtres, sinon la médiane reste
  // dans la partie non nulle et le filtre n'est pas éprouvé (trouvé par mutation).
  const avecCoupure = courses(70, 10).filter((r) => {
    const age = Math.round((Date.now() - Date.parse(String(r.date) + "T12:00:00Z")) / 86400000);
    return age < 10 || age >= 46;
  });
  const km = robustWeeklyKm(avecCoupure, Date.now(), 8)!.km;
  assert.ok(km >= 25, `référence tombée à ${km} km : les fenêtres vides sont comptées`);
});

console.log("\nUNE SÉANCE DURE — une seule définition, pas deux");

test("le seuil de séance dure est celui du classificateur", () => {
  // ⚠️ `isHardWk` exigeait 0,90 de FC max alors que `classifyRun` place le seuil à 0,85 :
  // deux définitions du même mot dans le même fichier. Sur un athlète à 212 de FC max,
  // 0,90 réclame une MOYENNE de 191 bpm sur toute la séance — un effort de course. Le
  // coach croyait sa dernière séance dure vieille de 65 jours ; elle datait de 13.
  assert.equal(PART_FC_DURE, 0.85, "seuil de séance dure : décision d'entraîneur");
  const src = codeOf("src/lib/ai/coachContext.ts");
  assert.match(src, /avg_hr >= fcMaxEst \* PART_FC_DURE/, "le détecteur de séance dure a repris sa propre valeur");
  assert.match(src, /if \(pct >= PART_FC_DURE\) return "Seuil\/Tempo";/, "le classificateur a repris la sienne");
  assert.doesNotMatch(src, /avg_hr >= fcMaxEst \* 0\.9/, "le 0,90 est revenu");
});

console.log("\nLE BUDGET DE QUALITÉ — on prescrit sur ce qu'on a VU");

/** Entrée minimale d'un athlète en pleine forme, sans aucun motif d'allègement. */
const SAIN = {
  level: "intermediaire" as const, goal: "10k" as const, phase: "BASE", noHistory: false,
  pains: [] as string[], hrvDown: false, hrvUp: false, badNight: false, monotony: 1.2,
  acr: 1.0, tsb: 0, daysToRace: 258, rpeHigh: false,
};

test("trois séances observées ne justifient AUCUNE intensité", () => {
  // Constaté sur un profil réel : 3 séances en base, et le coach prescrivait déjà une
  // séance de VMA — parce que le budget découlait du niveau DÉCLARÉ.
  const b = computeQualityBudget({ ...SAIN, seancesRecentes: 3 } as never);
  assert.equal(b.qBudget, 0, "de l'intensité prescrite à un athlète qu'on a vu courir trois fois");
  assert.ok(b.easeReasons.some((r) => /observée/.test(r)), "le refus doit être EXPLIQUÉ");
});

test("une régularité naissante donne UNE séance, pas trois", () => {
  const b = computeQualityBudget({ ...SAIN, seancesRecentes: 5 } as never);
  assert.equal(b.qBudget, 1, `${b.qBudget} séances de qualité sur 5 sorties observées`);
});

test("un historique fourni rend le budget normal", () => {
  const b = computeQualityBudget({ ...SAIN, seancesRecentes: 20 } as never);
  assert.ok(b.qBudget >= 2, `budget ${b.qBudget} : l'athlète régulier est bridé sans raison`);
  // …et ne pas SAVOIR ne doit pas brider non plus : l'absence d'information n'est pas
  // une information. Les autres garde-fous (fraîcheur, douleurs) restent en place.
  const inconnu = computeQualityBudget({ ...SAIN, seancesRecentes: null } as never);
  assert.ok(inconnu.qBudget >= 2, "une donnée manquante ne doit pas être lue comme « peu de séances »");
});

test("moins de quatre séances vues : aucune séance dure, même à quelques semaines d'une course", () => {
  // Règle confirmée par @HeadCoach le 26/12/2026 : une course proche ne la contourne pas, ni un objectif court.
  // Seulement chez qui a déclaré ses kilomètres (choix de Cyprien, 26/12/2026) : les autres gardent leur plan.
  for (const level of ["intermediaire", "avance"]) for (const isShortGoal of [false, true]) {
    const b = (seancesRecentes: number | null) => computeQualityBudget({ ...SAIN, level, isShortGoal, hasObjective: true, daysToRace: 40, seancesRecentes, departDeclare: true } as never).qBudget;
    assert.deepEqual([b(0), b(3)], [0, 0], `${level}, objectif court ${isShortGoal}`);
    assert.ok(computeQualityBudget({ ...SAIN, level, isShortGoal, hasObjective: true, daysToRace: 40, seancesRecentes: 3 } as never).qBudget >= 1, "sans déclaration, une course proche garde sa séance");
    assert.ok(b(4) >= 1, "quatre séances vues : la préparation reprend"); assert.equal(b(8), b(20), "huit séances vues : budget normal"); assert.equal(b(null), b(20), "nombre inconnu : aucun plafond");
  }
});

test("les seuils sont ceux annoncés", () => {
  assert.equal(SEANCES_AVANT_QUALITE, 4, "décision d'entraîneur, à changer sciemment");
  assert.equal(SEANCES_QUALITE_LIBRE, 8, "décision d'entraîneur, à changer sciemment");
  // Le déclaratif reste un PLAFOND : un débutant qui court beaucoup ne passe pas à 3.
  const debutant = computeQualityBudget({ ...SAIN, level: "debutant", seancesRecentes: 30 } as never);
  assert.ok(debutant.qBudget <= 1, "le niveau déclaré ne plafonne plus le budget");
});

test("le nombre observé vient bien du contexte", () => {
  const src = codeOf("src/lib/ai/coachContext.ts");
  assert.match(src, /seancesRecentes: courses\.filter/, "le budget ne reçoit plus le nombre de séances vues");
  assert.match(src, /28 \* 86400000/, "la fenêtre d'observation a changé sans être annoncée");
});

console.log("\nUN PLAN QUI N'ATTEINT PAS SA CIBLE DOIT LE DIRE");

test("un écart net est signalé", () => {
  // Constaté : 2 jours disponibles et 68 km visés → 16,5 km prescrits, sans un mot.
  const e = manqueDeVolume(16.5, 68)!;
  assert.ok(e, "un plan à un quart de la cible passait en silence");
  assert.equal(e.manqueKm, 51.5);
  assert.ok(e.part < 0.3);
});

test("un plan qui tient sa cible ne dit rien", () => {
  // Frais et tous les jours disponibles, le plan atteint 67 des 68 km : pas d'alerte.
  assert.equal(manqueDeVolume(67, 68), null);
  assert.equal(manqueDeVolume(68 * PART_ACCEPTABLE, 68), null, "au seuil exact, on se tait");
  assert.ok(manqueDeVolume(68 * PART_ACCEPTABLE - 1, 68), "juste sous le seuil, on parle");
});

test("un plan qui DÉPASSE n'est pas une alerte", () => {
  // Le rôle de ce constat est de dire ce qui manque, pas de brider un athlète qui en
  // fait un peu plus — les plafonds de charge s'en occupent ailleurs.
  assert.equal(manqueDeVolume(80, 68), null);
});

test("aucun constat sur une cible minuscule", () => {
  // Reprise, première semaine : un écart relatif n'y veut rien dire.
  // Nombres ÉCRITS EN DUR : les déduire de la constante rendrait ce test incapable de
  // voir un changement de seuil — il suivrait le code au lieu de le juger.
  assert.equal(CIBLE_MIN_KM, 15, "cible minimale : décision d'entraîneur, à changer sciemment");
  assert.equal(manqueDeVolume(2, 10), null, "une cible de 10 km ne se juge pas en écart relatif");
  assert.ok(manqueDeVolume(2, 20), "à 20 km de cible, un plan à 2 km doit alerter");
  assert.equal(manqueDeVolume(Number.NaN, 68), null);
  assert.equal(manqueDeVolume(-5, 68), null);
});

test("les kilomètres prescrits ne se LISENT PAS dans la prose", () => {
  // ⚠️ RÉGRESSION RÉELLE, attrapée par les crash-tests du projet. Premier jet : une
  // regex `~(\d+) km` sur le texte des séances. En semaine de course elles sont
  // décrites en MINUTES (« 30 min de footing ») — la somme tombait à zéro et le constat
  // annonçait « 0 km sur 60 visés » à un athlète qui allait courir une compétition.
  const src = codeOf("src/lib/ai/autoPlan.ts");
  assert.doesNotMatch(src, /const prescrits = jours[\s\S]{0,200}match\(\/~/,
    "les kilomètres sont de nouveau extraits du texte des séances");
  assert.match(src, /const prescrits = \(longIdx >= 0 \? longRunKm : 0\)/,
    "le total ne s'appuie plus sur les distances réellement posées");
  assert.match(src, /raceIdx >= 0 \|\| (?:ctx\.joursBloques\?\.length \|\| )?(?:ctx\.coupeeParDepart \|\| )?!\(prescrits > 0\) \? null/,
    "une semaine de course, ou un total nul, doivent faire TAIRE le constat");
});

test("le constat nomme la BONNE cause", () => {
  // ⚠️ Premier jet : il accusait le nombre de jours disponibles. Or sur un athlète à
  // 7 jours dispo, le manque venait de la sortie longue RÉDUITE pour fatigue, qui
  // rabote aussi les footings (plafonnés à 85 % d'elle). Accuser le mauvais coupable
  // aurait poussé l'athlète à ajouter un jour au lieu de récupérer.
  const src = codeOf("src/lib/ai/autoPlan.ts");
  assert.match(src, /const allegee = longueRaccourcie \|\| ctx\.weekPlan\.eased \|\| ctx\.cycle\.taper \|\| ctx\.readiness\.level !== "vert"/,
    "les deux causes ne sont plus distinguées");
  assert.match(src, /manqueVolumeAllege\(/, "le message « semaine allégée » a disparu");
  // La composition a grandi : `menagerArticulations` s'intercale pour convertir une part
  // des footings en marche/course et en volume sans impact (mode perte de poids). On
  // épingle la chaîne COMPLÈTE — si quelqu'un retire l'un des trois maillons, ce test le
  // dit, au lieu de laisser passer une sortie non annotée ou non ménagée.
  assert.match(src, /annoncerEcart\(menagerArticulations\(sortir\(week\)\)\)/,
    "le constat n'est plus appliqué à la sortie principale");
  assert.match(src, /annoncerEcart\(menagerArticulations\(sortir\(\[\.\.\.week, \.\.\.doubles\]\)\)\)/,
    "le constat saute quand le plan porte des doubles séances");
  const i18n = readFileSync("src/lib/ai/planI18n.ts", "utf8");
  for (const cle of ["manqueVolume", "manqueVolumeAllege"])
    assert.equal(i18n.split(`${cle}:`).length - 1, 6, `${cle} : 5 langues + le type attendus`);
});

test("UN seul seuil « facile » : 0,80, un prédicat, aucune autre définition (12/11/2026)", () => {
  // Avant : 0,75 (analyse de séance), 0,80 (relecture, classifyRun), 0,85 (pente, dérive du bilan).
  assert.equal(PART_FC_FACILE_COMMUN, 0.80, "seuil facile : décision d'entraîneur (frontière endurance / allure marathon)");
  assert.equal(PART_FC_DURE_COMMUN, 0.85, "seuil dur : décision d'entraîneur");
  // Frontière, FC max 200 (valeurs en dur, jamais déduites de la constante).
  assert.equal(estSortieFacile(159, 200), true);
  assert.equal(estSortieFacile(160, 200), false, "80 % pile n'est plus facile");
  assert.equal(estSortieFacile(164, 200), false, "82 % (marathon loisir) passe pour facile");
  assert.equal(estSortieFacile(150, null), false, "sans FC max, une sortie passe pour facile (elle ne doit pas)");
  assert.equal(estSortieFacile(null, 200), false, "sans FC moyenne, une sortie passe pour facile (elle ne doit pas)");
  // Une seule définition dans tout src/ ; les autres modules réexportent.
  const defs = execSync("grep -rnE 'export const PART_FC_(FACILE|DURE) *=' src || true", { encoding: "utf8" }).trim().split("\n").filter(Boolean);
  assert.deepEqual(defs.map((l) => l.split(":")[0]).sort(), ["src/lib/coach/fcCible.ts", "src/lib/coach/fcCible.ts"], `seuils redéfinis ailleurs : ${defs.join(" | ")}`);
  const c = codeOf("src/lib/ai/coachContext.ts");
  assert.match(c, /&& estSortieFacile\(fc, fcMaxEst\);/, "la relecture d'exécution a repris son propre seuil");
  assert.match(c, /if \(pct >= PART_FC_FACILE\) return "Allure soutenue";/, "classifyRun a repris son propre seuil");
  assert.match(c, /runs\.find\(w => w\.cardiac_decoupling != null && !joursDeCourse\.has\(String\(w\.date\)\.slice\(0, 10\)\) && estSortieFacile\(w\.avg_hr, fcMaxEst\)\)/, "le limiteur de dérive lit de nouveau n'importe quelle sortie (ou le jour d'une course)");
  assert.match(codeOf("src/lib/ai/bilanSemaine.ts"), /const facile = \(s: SeanceBilan\) => !joursDeCourse\.has\(String\(s\.date\)\.slice\(0, 10\)\) && estSortieFacile\(s\.avg_hr, e\.fcMax\);/, "la dérive du bilan a repris son propre seuil");
  assert.match(codeOf("src/lib/running/progression.ts"), /if \(!estSortieFacile\(fc, fcMax\)\) continue;/, "la pente a repris son propre seuil");
});

console.log(`\n${passed} test(s) passé(s), ${fails.length} échec(s)`);
if (fails.length) { for (const f of fails) console.log("  ✗ " + f); process.exit(1); }
