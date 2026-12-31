/**
 * LES PAGES DÉTAILLÉES DES INDICATEURS (04/10/2026).
 *
 * Cyprien : « quand on clique sur ces modules, une page qui donne les valeurs précises et
 * qui explique pourquoi ». Ce que ces tests figent :
 *   - la page ne contredit JAMAIS la carte : même fonction, mêmes séances, même chiffre ;
 *   - aucune fiche n'affiche NaN, undefined ou Infinity, quelles que soient les données ;
 *   - sans données, la fiche le DIT au lieu d'afficher des zéros ;
 *   - les neuf cartes du tableau de bord mènent à leur page, et leurs liens internes restent
 *     cliquables ;
 *   - les séances sont classées facile / qualité d'après les zones MESURÉES par la montre.
 */
import { qualiteAEviterDe } from "../src/lib/health/testVmaAEviter";
import { T } from "../src/lib/i18n/translations";
import { RATIO_ALLEGE, TSB_ALLEGE, TSB_EQUILIBRE, niveauFraicheur } from "../src/lib/coach/seuilsCharge";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { INDICATEURS, estIndicateur, type CleIndicateur, type Fiche } from "../src/lib/indicateurs/types";
import { ficheIndicateur, titresIndicateurs, ecartTemps, type DonneesFiche } from "../src/lib/indicateurs/fiches";
import { TEXTES } from "../src/lib/indicateurs/textes";
import { computeDiscipline, statsVfc, isQualityWorkout, etatDuJour } from "../src/lib/dashboard/discipline";
import { computeForme } from "../src/lib/dashboard/forme";
import { loadRisk, chargesQuotidiennes } from "../src/lib/running/fitness";
import { computeLoad } from "../src/lib/dashboard/charge";
import { computeWeeklyTrend, volumeDemontre } from "../src/lib/dashboard/semaines";
import { decaleJour } from "../src/lib/streak/compute";
import type { Workout } from "../src/types";
import { ETAT_T } from "../src/components/profile/etatEntrainementI18n";

let ok = 0, ko = 0;
function test(nom: string, f: () => void) {
  try { f(); ok++; console.log(`  ✓ ${nom}`); } catch (e) { ko++; console.error(`  ✗ ${nom}\n    ${(e as Error).message}`); }
}
const code = (f: string) => readFileSync(f, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
const jour = (n: number) => new Date(Date.now() - n * 864e5).toISOString().slice(0, 10);
const AUJ = jour(0);
const LANGUES = ["fr", "en", "de", "es", "pt"] as const;

function seance(n: number, km: number, x: Partial<Workout> = {}): Workout {
  return { id: `s${n}-${km}`, user_id: "u", title: `Sortie ${km} km`, type: "easy", sport: "run", source: "garmin", date: jour(n), duration_seconds: Math.round(km * 300), distance_km: km, elevation_gain_m: 20, avg_hr: 145, max_hr: 175, tss: Math.round(km * 5), hr_zone_seconds: [Math.round(km * 240), Math.round(km * 60), 0, 0, 0], ...x } as Workout;
}
function donnees(x: Partial<DonneesFiche> = {}): DonneesFiche {
  const seances = [
    seance(0, 12), seance(1, 8), seance(2, 16, { hr_zone_seconds: [900, 600, 1200, 1500, 600], type: "easy" }), seance(4, 10), seance(5, 25), seance(7, 10),
    seance(8, 14), seance(9, 8), seance(11, 18), seance(12, 10), seance(14, 22), seance(16, 12), seance(18, 9), seance(20, 24), seance(23, 10), seance(26, 30),
  ];
  return {
    lang: "fr", aujourdhui: AUJ, seances, historique: seances,
    vfc: Array.from({ length: 30 }, (_, i) => ({ date: jour(i), hrv_ms: 80 + (i % 5) * 3 - (i === 0 ? -6 : 0), physiological_state: "optimal" as const })),
    sommeil: [{ date: jour(0), sleep_score: 82, total_sleep_min: 470 }],
    charge: (x.seances ?? seances).map((w) => ({ date: w.date, tss: w.tss, type: w.type, duration_seconds: w.duration_seconds })),
    vma: { vma: 17.5, source: { type: "seances", date: jour(5), km: 25 } },
    objectif: { race: "Marathon de test", distanceKm: 42.195, raceDate: jour(-30), targetSeconds: 3 * 3600 + 5 * 60, targetTime: "3h05" },
    plan: null, fcRepos: 48,
    ...x,
  };
}
const VIDE = (): DonneesFiche => ({ lang: "fr", aujourdhui: AUJ, seances: [], historique: [], vfc: [], sommeil: [], charge: [], vma: { vma: 0, source: null }, objectif: null, plan: null, fcRepos: null });
const textes = (f: Fiche) => JSON.stringify(f);

console.log("\nCOHÉRENCE — la page dit le même chiffre que la carte");
test("Score de forme : même total que computeForme avec les mêmes entrées", () => {
  // Trois profils : objectif à peine tenable, objectif hors de portée (l'axe vitesse n'est
  // pas saturé à 100), pas d'objectif du tout (l'axe vitesse lit la VMA).
  const cibles = [3 * 3600 + 5 * 60, 2 * 3600 + 35 * 60, null];
  const totaux = new Set<number>();
  for (const cible of cibles) {
    const d = donnees(cible == null ? { objectif: null } : { objectif: { ...donnees().objectif!, targetSeconds: cible } });
    // ⚠️ LE JOUR DE LA PAGE, passé aux deux calculs comme le fait la fiche (09/11/2026, 0 h 03) :
    // sans lui, ils comptaient depuis aujourd'hui à PARIS, la page depuis `AUJ` (UTC). Entre
    // minuit à Paris et minuit UTC, les deux fenêtres différaient d'un jour : 85 contre 86, et le
    // test rougissait chaque nuit à cette heure, sans qu'une ligne du produit ait changé.
    const disc = computeDiscipline(d.seances, d.vfc.slice(0, 14) as never, { sleep_score: 82 }, "optimal", { aujourdhui: d.aujourdhui });
    const f = computeForme(d.seances, d.vma.vma, disc.recovery, disc.consistency, d.objectif ? { distanceKm: 42.195, targetSeconds: d.objectif.targetSeconds } : null, d.aujourdhui);
    assert.equal(ficheIndicateur("forme", d).valeur, String(f.total), `cible ${cible}`);
    assert.equal(ficheIndicateur("discipline", d).valeur, String(disc.total));
    assert.ok(f.speed! < 100 || cible !== cibles[1], "le profil ambitieux doit laisser l'axe vitesse sous 100");
    totaux.add(f.total);
  }
  assert.ok(totaux.size >= 2, "les trois profils donnent le même total : le test ne distingue rien");
});

test("VFC, ACWR, charge et vitesse : les mêmes valeurs que les cartes", () => {
  // Un an de charge : sous six semaines, la fiche Charge attend (28/12/2026).
  const court = donnees(), d = { ...court, charge: [...court.charge, ...Array.from({ length: 150 }, (_, i) => ({ date: jour(28 + 2 * i), tss: 50, type: "easy", duration_seconds: 3000 }))] };
  assert.equal(ficheIndicateur("charge", court).vide, ETAT_T.fr.tropTot);
  assert.equal(ficheIndicateur("vfc", d).valeur, String(statsVfc(d.vfc).dernier));
  assert.equal(ficheIndicateur("acwr", d).valeur, loadRisk(d.seances).acwr.toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
  const { tsb } = computeLoad(d.charge, d.aujourdhui);
  assert.match(ficheIndicateur("charge", d).valeur, new RegExp(`${Math.abs(Math.round(tsb))}$`));
  assert.equal(ficheIndicateur("vitesse", d).valeur, "17,5");
});

test("la charge quotidienne de la page est celle que l'ACWR additionne", () => {
  // Une séance CHAQUE jour, charge différente : une fenêtre décalée d'un jour se voit.
  // ⚠️ AUJ est PASSÉ : les séances sont datées par `jour()` (UTC), les fonctions comptaient
  // depuis aujourd'hui à Paris. Entre minuit à Paris et minuit UTC, la séance du jour tombait
  // à l'indice 1 et le test rougissait (25/10/2026 à 00 h 30, puis CHAQUE nuit à cette heure).
  const d = donnees({ seances: Array.from({ length: 30 }, (_, i) => seance(i, 6 + (i % 7) * 2)) });
  const q = chargesQuotidiennes(d.seances, 28, AUJ);
  assert.equal(q.length, 28);
  assert.ok(q.every((v) => v > 0), "un jour couru compté à zéro");
  const r = (q.slice(0, 7).reduce((a, b) => a + b, 0)) / (q.reduce((a, b) => a + b, 0) / 4);
  assert.equal(Math.round(r * 100) / 100, loadRisk(d.seances, AUJ).acwr);
});

test("la fiche ACWR lit le jour de la page, pas l'horloge (même à travers un changement d'heure)", () => {
  // Un jour figé loin de l'horloge : un ratio calculé sur « maintenant » ne verrait AUCUNE
  // séance et la fiche se dirait vide, pendant que ses barres, elles, liraient le bon jour.
  // La fenêtre de 28 jours TRAVERSE le passage à l'heure d'été du 30/03/2025 (journée de 23 h) :
  // un écart de jours compté de minuit à minuit en heure locale y perdrait un jour.
  const ref = "2025-04-05";
  const seances = Array.from({ length: 30 }, (_, i) => ({ ...seance(0, 6 + (i % 7) * 2), id: `f${i}`, date: decaleJour(ref, -i) }));
  const attendu = loadRisk(seances, ref).acwr;
  assert.ok(attendu > 0, "loadRisk ignore le jour de référence qu'on lui passe");
  // Case par case, et non « aucune case vide » : avec une séance chaque jour, un décalage d'un
  // jour empile deux séances dans une case sans en vider aucune (prouvé par mutation).
  chargesQuotidiennes(seances, 28, ref).forEach((v, i) =>
    assert.equal(v, seances[i].tss, `la case ${i} (${seances[i].date}) ne contient pas sa seule séance : jour décalé autour du changement d'heure`));
  const fiche = ficheIndicateur("acwr", donnees({ aujourdhui: ref, seances, historique: seances }));
  assert.equal(Number(fiche.valeur.replace(",", ".")), attendu, `la fiche affiche « ${fiche.valeur} » au lieu de ${attendu}`);
});

test("la fiche ACWR lit la charge d'un an, et dit « peu lisible » après un arrêt", () => {
  const l: [number, number][] = [[1, 94], [3, 78], [6, 62], [8, 70], [9, 60], [13, 61], [15, 30], [18, 31], [21, 41], [38, 73]];
  const charge = l.map(([n, tss]) => ({ date: jour(n), tss, type: "easy", duration_seconds: 3000 }));
  for (const lang of LANGUES) {
    const f = ficheIndicateur("acwr", donnees({ lang, seances: [], charge }));
    assert.match(f.valeur, /^1[.,]78$/);
    assert.equal(f.statut?.ton, "neutre");
    assert.equal(f.statut?.libelle, TEXTES[lang].acwr.peuLisible);
    assert.deepEqual(f.conseils, [TEXTES[lang].acwr.conseilPeuLisible]);
    assert.ok(f.reperes!.lignes.every((x) => !x.actif), `${lang} : la fiche dit « peu lisible » et surligne une zone`);
  }
});

test("le volume par semaine est celui de la carte (12 semaines, la dernière en cours)", () => {
  const t = computeWeeklyTrend(donnees().seances, 12);
  assert.equal(t.length, 12);
  assert.equal(t[11].isCurrent, true);
  assert.ok(t.reduce((a, s) => a + s.km, 0) > 0);
});

test("la fiche volume lit l'historique long : la même médiane avec ou sans vélo quotidien", () => {
  const courses = Array.from({ length: 190 }, (_, i) => ({ ...seance(0, i < 28 ? 10 : 6), id: `r${i}`, date: jour(i), sport: "run" as const }));
  const velo = courses.map((s) => ({ ...s, id: `v${s.id}`, sport: "bike" as const, distance_km: 30 }));
  const melees = courses.flatMap((s, i) => [s, velo[i]]);
  const f = (h: Workout[]) => ficheIndicateur("volume", donnees({ seances: h.slice(0, 40), historique: h })).composantes!.map((c) => c.valeur);
  assert.deepEqual(f(melees), f(courses));
  assert.equal(f(courses)[1], "42,0", "la médiane des huit semaines d'avant la semaine en cours");
  // Le volume démontré de la fiche est celui que reçoit la carte, vélo compris ou non.
  assert.equal(f(melees)[2], String(volumeDemontre(melees, AUJ)));
  assert.equal(volumeDemontre(melees, AUJ), 70);
  // Sans historique (panne), la fiche garde les séances récentes et reste remplie.
  const enPanne = ficheIndicateur("volume", donnees({ seances: courses.slice(0, 40), historique: [] }));
  assert.equal(enPanne.valeur, "70,0");
  assert.ok(enPanne.composantes!.some((c) => c.libelle === TEXTES.fr.volume.mediane), "en panne, la médiane des séances récentes a disparu");
  // Quarante sorties à vélo d'affilée ne vident pas la fiche : les courses sont dans l'historique.
  assert.equal(ficheIndicateur("volume", donnees({ seances: velo.slice(0, 40), historique: courses })).valeur, "70,0");
  // Le jour de la page, pas l'horloge : mêmes séances décalées de cent jours, même fiche (le test rougissait à minuit).
  const ref = decaleJour(AUJ, -100), decalees = courses.map((s) => ({ ...s, date: decaleJour(s.date, -100) }));
  assert.deepEqual(ficheIndicateur("volume", donnees({ aujourdhui: ref, seances: decalees.slice(0, 40), historique: decalees })).composantes!.map((c) => c.valeur), f(courses));
  assert.match(readFileSync("src/lib/indicateurs/donnees.ts", "utf8"), /select\("date, sport, distance_km"\)[^\n]*decale\(aujourdhui, -190\)/, "l'historique ne couvre plus les six mois du volume démontré");
});

test("les fiches Forme et Zones comptent au jour de la page, pas de l'horloge", () => {
  // Les mêmes séances reculées de cent jours, avec le jour de la page : mêmes nombres.
  const recule = (w: Workout) => ({ ...w, date: decaleJour(w.date, -100) }), d = donnees(), ref = decaleJour(AUJ, -100);
  const autre = donnees({ aujourdhui: ref, seances: d.seances.map(recule), historique: d.historique.map(recule), objectif: null });
  const zones = ficheIndicateur("zones", autre);
  assert.ok(!zones.vide, "les zones comptent depuis l'horloge : aucune séance dans la fenêtre");
  assert.equal(zones.valeur, ficheIndicateur("zones", d).valeur);
  assert.equal(ficheIndicateur("forme", autre).base, TEXTES.fr.commun.seances(16, 42), "le nombre de séances compte depuis l'horloge");
});

console.log("\nROBUSTESSE — jamais de NaN, jamais de zéro trompeur");
test("les neuf fiches, dans les cinq langues, ne contiennent ni NaN, ni undefined, ni Infinity", () => {
  for (const lang of LANGUES) for (const cle of INDICATEURS) {
    for (const d of [donnees({ lang }), VIDE()]) {
      const f = ficheIndicateur(cle, { ...d, lang });
      assert.equal(f.cle, cle);
      assert.ok(f.titre && f.mesure && f.pourquoi, `${lang}/${cle} : texte manquant`);
      assert.doesNotMatch(textes(f), /NaN|undefined|Infinity|\[object Object\]/, `${lang}/${cle}`);
    }
  }
});

test("sans données, chaque fiche le dit (pas de « 0 » présenté comme une mesure)", () => {
  for (const cle of INDICATEURS) {
    const f = ficheIndicateur(cle, VIDE());
    assert.ok(f.vide, `${cle} affiche une valeur sans aucune donnée`);
    assert.equal(f.composantes, undefined, `${cle} : des composantes sans données`);
  }
});

test("données hostiles (dates illisibles, zones corrompues, VMA négative) : rien ne plante", () => {
  const d = donnees({ seances: [seance(0, 10, { date: "pas-une-date" }), seance(1, Number.NaN as never, { title: "Sortie sans distance", tss: Number.NaN as never }), seance(2, 8, { hr_zone_seconds: [Infinity, -5, Number.NaN, 0, 0] as never })], vma: { vma: -3, source: null } });
  for (const cle of INDICATEURS) assert.doesNotMatch(textes(ficheIndicateur(cle, d)), /NaN|Infinity/, cle);
});

console.log("\nCONTENU — ce qu'un client doit trouver");
test("chaque fiche remplie montre son calcul, des conseils, et ce qu'elle mesure", () => {
  for (const cle of INDICATEURS) {
    const f = ficheIndicateur(cle, donnees());
    if (f.vide) continue;
    assert.ok(f.calcul.length >= 2, `${cle} : calcul trop court`);
    assert.ok(f.conseils.length >= 1, `${cle} : aucun conseil`);
    assert.ok(f.verdict.length > 20, `${cle} : verdict vide`);
  }
});

test("Score de forme : le premier conseil vise le point faible que le verdict désigne", () => {
  // Constaté le 04/10 : « À travailler : Endurance » dans le verdict, puis « Profil
  // équilibré » en conseil. Deux profils, deux points faibles différents.
  const t = TEXTES.fr.forme;
  const parAxe: Record<string, (c: string) => boolean> = {
    [t.endurance]: (c) => /sortie longue/i.test(c),
    [t.vitesse]: (c) => c === t.conseilVitesse,
    [t.recuperation]: (c) => c === t.conseilRecuperation,
    [t.regularite]: (c) => c === t.conseilRegularite,
  };
  const vus = new Set<string>();
  for (const d of [donnees(), donnees({ vma: { vma: 11, source: null }, seances: donnees().seances.slice(0, 5) })]) {
    const f = ficheIndicateur("forme", d);
    const faible = f.composantes!.slice().sort((a, b) => Number(a.valeur) - Number(b.valeur))[0];
    assert.match(f.verdict, new RegExp(faible.libelle), "le verdict ne nomme pas le point faible");
    assert.ok(parAxe[faible.libelle](f.conseils[0]), `point faible ${faible.libelle}, premier conseil : ${f.conseils[0]}`);
    vus.add(faible.libelle);
  }
  assert.equal(vus.size, 2, "les deux profils doivent avoir des points faibles différents");
});

test("Vitesse : six distances, cinq allures d'entraînement + l'allure marathon prédite", () => {
  const f = ficheIndicateur("vitesse", donnees());
  assert.equal(f.tableaux![0].lignes.length, 6);
  assert.equal(f.tableaux![1].lignes.length, 6);
  for (const lang of LANGUES) assert.match(ficheIndicateur("vitesse", donnees({ lang })).tableaux![1].lignes[0].cellules[1], /60 – 70 %/, `${lang} : le footing doit rester lent (60–70 % de VMA)`);
  assert.doesNotMatch(f.verdict, /— D'/, "la source garde sa majuscule en milieu de phrase");
});

test("Objectif : J-x, prédit et projeté ; l'écart d'allure se lit PAR KILOMÈTRE, puis sur la course", () => {
  const f = ficheIndicateur("objectif", donnees());
  assert.equal(f.valeur, "J\u201130", "le compte à rebours ne passe plus par compteARebours (trait d’union insécable, commit a2f17c4a)");
  // L'écart total (« 1 min ») affiché seul sous « Allure visée » se lisait « 1 min au kilomètre ».
  const allure = f.composantes!.find((c) => c.unite === "/km")!;
  assert.match(allure.detail, /^\d+,\d s\/km (plus vite|de marge).*, soit (\d+ s|\d+ min( \d\d)?) sur la course\.$/, allure.detail);
  // Et les deux chiffres se tiennent : l'écart par kilomètre × la distance = l'écart sur la course.
  const m = allure.detail.match(/^(\d+),(\d) s\/km.*soit (?:(\d+) s|(\d+) min(?: (\d\d))?) sur/)!;
  const parKm = Number(`${m[1]}.${m[2]}`), total = m[3] != null ? Number(m[3]) : Number(m[4]) * 60 + Number(m[5] ?? 0);
  assert.ok(Math.abs(parKm * 42.195 - total) <= 0.05 * 42.195 + 0.5, `${parKm} s/km × 42,195 km ≠ ${total} s`);
  assert.doesNotMatch(textes(f), /\b0:\d\d\b/, "« 0:22 » au lieu de « 22 s »");
  assert.ok(ficheIndicateur("objectif", donnees({ objectif: null })).vide);
  assert.ok(ficheIndicateur("objectif", donnees({ objectif: { ...donnees().objectif!, raceDate: jour(3) } })).vide, "une course passée n'est plus un objectif");
});

test("un écart de temps se lit comme on le dit : « 22 s », « 1 min », « 1 min 05 »", () => {
  assert.equal(ecartTemps(22.4), "22 s");
  assert.equal(ecartTemps(-60), "1 min");
  assert.equal(ecartTemps(65), "1 min 05");
  assert.equal(ecartTemps(3725), "1h02");
  assert.equal(ecartTemps(Number.NaN), "0 s");
});

test("les titres des neuf fiches existent dans les cinq langues", () => {
  for (const lang of LANGUES) {
    const t = titresIndicateurs(lang);
    for (const cle of INDICATEURS) assert.ok(t[cle]?.trim(), `${lang}/${cle}`);
    assert.ok(TEXTES[lang].commun.vide.length > 20);
  }
});

console.log("\nCLASSEMENT FACILE / QUALITÉ — les zones mesurées priment");
test("une séance typée « easy » mais passée en Z3–Z5 est une séance de QUALITÉ", () => {
  // Un 29/09 réel : 23,7 km à 3'45/km, typé « easy » par la montre, 93 % en Z3+.
  assert.equal(isQualityWorkout(seance(0, 23.7, { type: "easy", hr_zone_seconds: [100, 300, 2400, 2500, 50] })), true);
  assert.equal(isQualityWorkout(seance(0, 12, { type: "easy", hr_zone_seconds: [2800, 600, 300, 200, 0] })), false, "4 % en Z4 : facile");
  assert.equal(isQualityWorkout(seance(0, 12, { type: "easy", hr_zone_seconds: [2000, 700, 1200, 0, 0] })), true, "31 % en Z3 : qualité");
  // Des fractions courtes : 14 % en Z4–Z5, récupérations en Z1 — le Z3 seul (16 %) ne le dirait pas.
  assert.equal(isQualityWorkout(seance(0, 10, { type: "easy", hr_zone_seconds: [2400, 700, 100, 500, 0] })), true, "14 % en Z4+ : qualité");
  // Une case illisible est ignorée ; elle ne fait pas perdre la mesure des autres zones.
  assert.equal(isQualityWorkout(seance(0, 10, { type: "easy", hr_zone_seconds: [1000, "x", 0, 900, 0] as never })), true);
  // Moins de 10 minutes mesurées : on retombe sur le type et l'effet d'entraînement.
  assert.equal(isQualityWorkout(seance(0, 2, { type: "interval", hr_zone_seconds: [300, 0, 0, 0, 0] })), true);
  assert.equal(isQualityWorkout(seance(0, 8, { type: "easy", hr_zone_seconds: null })), false);
});

test("l'état du jour : VFC au-dessus de la base et bon sommeil → « top »", () => {
  assert.equal(etatDuJour(5, 80, 85), "top");
  assert.equal(etatDuJour(3, 80, 60), "top", "un signal bon, un neutre : la moyenne 0,5 suffit");
  assert.equal(etatDuJour(-2, 80, 60), "correct", "−2,5 % sous la base reste dans la marge de 6 %");
  assert.equal(etatDuJour(-10, 80, 60), "repos", "un signal mauvais, un neutre : la moyenne −0,5 suffit");
  assert.equal(etatDuJour(-10, 80, 40), "repos");
  assert.equal(etatDuJour(null, null, null), "aucun");
});

console.log("\nBRANCHEMENTS");
test("la route existe, refuse une clé inconnue et lit les mêmes séances que la carte", () => {
  assert.ok(existsSync("src/app/dashboard/indicateurs/[cle]/page.tsx"));
  const page = code("src/app/dashboard/indicateurs/[cle]/page.tsx");
  assert.match(page, /if \(!estIndicateur\(cle\)\) notFound\(\);/);
  assert.equal(estIndicateur("forme"), true);
  assert.equal(estIndicateur("../admin"), false);
  const d = code("src/lib/indicateurs/donnees.ts");
  assert.match(d, /from\("workouts"\)\.select\("\*"\)\.eq\("user_id", userId\)\.order\("date", \{ ascending: false \}\)\.limit\(40\)/, "la page ne lit plus les 40 séances de la carte");
  assert.match(d, /vmaAffichee\(\{/);
  assert.match(code("src/app/dashboard/page.tsx"), /vmaAffichee\(\{/);
  // La carte VFC et la page partagent leur calcul (base 14 j, écart, âge de la mesure).
  // 05/11/2026 : toutes deux sur le jour de l'athlète, pas sur l'horloge de la machine.
  assert.match(code("src/components/dashboard/BentoDashboard.tsx"), /const sv = statsVfc\(hrv, Date\.now\(\), jour\);/);
  assert.match(code("src/lib/indicateurs/fiches.ts"), /const vfc = statsVfc\(d\.vfc, maintenant, d\.aujourdhui\);/,
    "la fiche VFC recalcule l'âge de la mesure sur l'horloge : elle peut contredire la carte d'un jour");
});

test("les neuf cartes du tableau de bord mènent à leur fiche ; leurs liens internes passent au-dessus", () => {
  const b = code("src/components/dashboard/BentoDashboard.tsx");
  // 06/11/2026 : la carte « Objectif principal » du rail est retirée (elle répétait l'en-tête et
  // la carte Objectif) ; sa fiche est reliée depuis la carte Objectif, qui en est la source.
  for (const cle of INDICATEURS.filter((c) => c !== "objectif")) assert.match(b, new RegExp(`<VersFiche cle="${cle}"`), `la carte « ${cle} » ne mène nulle part`);
  assert.match(code("src/components/dashboard/ObjectiveCard.tsx"), /<Link href="\/dashboard\/indicateurs\/objectif"/, "la fiche de l'objectif n'est plus reliée depuis le tableau de bord");
  assert.match(b, /href=\{`\/dashboard\/indicateurs\/\$\{cle\}`\}/);
  assert.match(b, /className="absolute inset-0 z-\[1\] rounded-2xl/);
  // 06/11/2026 : il mène aux conseils du score (il ouvrait le Kiné IA, sans rapport).
  assert.match(b, /<Link href="\/dashboard\/indicateurs\/discipline#conseils" className="relative z-\[3\]/, "« Voir les recommandations » serait recouvert par le lien de la carte");
});

test("un lien peut ouvrir l'onglet Nutrition de Santé", () => {
  assert.match(code("src/components/health/HealthCenter.tsx"), /new URLSearchParams\(window\.location\.search\)\.get\("onglet"\)/);
  assert.ok(ficheIndicateur("objectif", donnees()).liens!.some((l) => l.href === "/dashboard/health?onglet=nutrition"));
});

test("aucun lien d'une fiche ne pointe vers une page qui n'existe pas", () => {
  for (const cle of INDICATEURS) for (const l of ficheIndicateur(cle, donnees()).liens ?? []) {
    const chemin = l.href.split("?")[0].replace(/^\/dashboard\/?/, "");
    assert.ok(existsSync(`src/app/dashboard/${chemin}/page.tsx`) || existsSync(`src/app/dashboard/${chemin}page.tsx`) || (chemin === "" && existsSync("src/app/dashboard/page.tsx")), `${cle} → ${l.href}`);
  }
});

test("fiche Charge : reposé se dit « frais », jamais « pic de forme », comme sur l'accueil (28/12/2026)", () => {
  // Au retour de quarante jours d'arrêt, la fiche annonçait « Pic de forme » quand l'accueil disait « Frais ».
  const regulier = (repos: number) => Array.from({ length: 300 }, (_, i) => ({ date: jour(repos + i), tss: 80, type: "easy", duration_seconds: 4000 }));
  const retour = [...Array.from({ length: 6 }, (_, i) => ({ date: jour(i), tss: 15, type: "easy", duration_seconds: 1800 })), ...regulier(45)];
  const courseDans = (j: number) => ({ ...donnees().objectif!, raceDate: jour(-j) });
  for (const lang of LANGUES) {
    const t = TEXTES[lang].charge, d = T[lang] as Record<string, string>;
    const lire = (charge: typeof retour, objectif: ReturnType<typeof courseDans> | null = null, plan: { race_date: string } | null = null) => {
      const { tsb } = computeLoad(charge, AUJ), f = ficheIndicateur("charge", donnees({ lang, charge, objectif, plan }));
      const allume = f.reperes!.lignes.filter((l) => l.actif);
      return { tsb, mot: f.statut?.libelle, tons: [f.statut?.ton, f.composantes?.[2].ton, allume[0]?.ton], repere: allume.map((l) => l.libelle), verdict: f.verdict, conseils: f.conseils, valeur: f.valeur };
    };
    const vert = ["excellent", "excellent", "excellent"], ambre = ["moyen", "moyen", "moyen"], premier = [t.reperes[0][0]];
    const r = lire(retour);
    assert.ok(r.tsb >= 10 && r.tsb <= 25, `prémisse : fraîcheur ${r.tsb}`);
    assert.deepEqual([r.mot, r.tons, r.repere, r.verdict, r.conseils], [d["tap.status.fresh"], vert, premier, t.verdictFrais(r.valeur), [t.conseilSuisPlan]], `${lang} : retour d'arrêt`);
    // Neuf jours sans courir après des mois réguliers : la forme baisse, ce n'est pas le moment d'une séance clé.
    const e = lire(regulier(9));
    assert.ok(e.tsb > 25, `prémisse : fraîcheur ${e.tsb}`);
    assert.deepEqual([e.mot, e.tons, e.repere, e.verdict, e.conseils], [d["tap.status.detraining"], ambre, premier, t.verdictTresFrais(e.valeur), [t.conseilSuisPlan]], `${lang} : très frais`);
    // La même fraîcheur à quinze jours de la course préparée est un affûtage, que la date vienne de l'objectif ou du plan.
    for (const a of [lire(regulier(9), courseDans(15)), lire(regulier(9), null, { race_date: jour(-15) })]) {
      assert.deepEqual([a.mot, a.tons, a.conseils], [d["tap.status.optimal"], vert, [t.conseilSuisPlan]], `${lang} : affûtage`);
      assert.equal(a.verdict, t.verdictFrais(a.valeur) + t.verdictCourse(15, "+10 / +25"));
    }
    // Trois semaines, pas une de plus.
    assert.deepEqual([lire(regulier(9), courseDans(21)).mot, lire(regulier(9), courseDans(22)).mot], [d["tap.status.optimal"], d["tap.status.detraining"]], `${lang} : fenêtre d'affûtage`);
    const avant = lire(regulier(9), courseDans(22));
    assert.deepEqual([avant.verdict, avant.conseils], [t.verdictTresFrais(avant.valeur), [t.conseilSuisPlan]], `${lang} : l'affûtage commence trop tôt`);
    // Le matin de la course : frais, en vert, sans « 0 jours » ni « baisse le volume », et le plan pour seul conseil.
    for (const c of [regulier(9), Array.from({ length: 300 }, (_, i) => ({ date: jour(i), tss: i === 0 ? 110 : 80, type: "easy", duration_seconds: 4000 }))]) {
      const j0 = lire(c, courseDans(0));
      assert.deepEqual(j0.conseils, [t.conseilSuisPlan], `${lang} : conseil du matin de la course à ${j0.valeur}`);
      if (j0.tsb > 25) assert.deepEqual([j0.mot, j0.tons, j0.verdict], [d["tap.status.fresh"], vert, t.verdictFrais(j0.valeur)], `${lang} : matin de la course`);
      else assert.ok(j0.tsb < 0, `prémisse : fraîcheur ${j0.tsb}`);
    }
    // La veille : « demain », jamais « dans 1 jours », et le plan pour seul conseil (« séance clé » et « baisse le volume » s'y contredisaient).
    const demain = { fr: "demain", en: "tomorrow", de: "morgen", es: "mañana", pt: "amanhã" }[lang];
    for (const tssDuJour of [0, 110]) {
      const c = Array.from({ length: 300 }, (_, i) => ({ date: jour(i), tss: i === 0 ? tssDuJour : 80, type: "easy", duration_seconds: 4000 }));
      const v = lire(c, courseDans(1));
      assert.ok(tssDuJour ? v.tsb < 0 : v.tsb >= 0, `prémisse : fraîcheur ${v.tsb}`);
      assert.deepEqual(v.conseils, [t.conseilSuisPlan], `${lang} : conseil de la veille à ${v.valeur}`);
      assert.ok(v.verdict.endsWith(` ${demain}.`) && !/\b1 (jours|days|Tagen|días|dias)/.test(v.verdict), `${lang} : ${v.verdict}`);
    }
    const veille = lire(regulier(9), courseDans(1));
    assert.deepEqual([veille.mot, veille.tons, veille.conseils], [d["tap.status.optimal"], vert, [t.conseilSuisPlan]], `${lang} : la veille est encore un affûtage`);
    // L'avant-veille garde le compte des jours.
    const j2 = lire(regulier(9), courseDans(2));
    assert.ok(/ 2 /.test(j2.verdict), `${lang} : avant-veille : ${j2.verdict}`);
    assert.deepEqual(j2.conseils, [t.conseilSuisPlan], `${lang} : conseils de l'avant-veille`);
    // Objectif et plan datés autrement : l'objectif prime, comme sur l'accueil.
    assert.equal(lire(regulier(9), courseDans(40), { race_date: jour(-15) }).mot, d["tap.status.detraining"], `${lang} : la date du plan prime sur l'objectif`);
    assert.equal(t.reperes[0][0], d["tap.status.fresh"], `${lang} : le repère et l'état ne disent pas le même mot`);
    assert.doesNotMatch(JSON.stringify([t, t.verdictFrais("+12"), t.verdictTresFrais("+30")]), /pic de forme|forme de pointe|peak form|formspitze|topform|pico de forma/i, `${lang} : « pic de forme » est revenu`);
  }
});

test("fraîcheur : la page et la carte ne crient plus à la surcharge avant le seuil du coach (22/12/2026)", () => {
  // Dès −10, « Surcharge — récupère » et « deux à trois jours faciles », alors que le coach garde ses séances jusqu'à −25.
  const avec = (tssDuJour: number) => Array.from({ length: 300 }, (_, i) => ({ date: jour(i), tss: i === 0 ? tssDuJour : 50, type: "easy", duration_seconds: 3000 }));
  const cas = [
    { niveau: "equilibre", charge: avec(92), min: -10, max: 0, ton: "moyen", rang: 2 },
    { niveau: "pleine", charge: avec(201), min: -25, max: -10, ton: "moyen", rang: 3 },
    { niveau: "haute", charge: avec(302), min: -40, max: -25, ton: "alerte", rang: 4 },
  ] as const;
  for (const lang of LANGUES) {
    const t = TEXTES[lang].charge;
    for (const c of cas) {
      const { tsb } = computeLoad(c.charge, AUJ);
      assert.ok(tsb > c.min && tsb < c.max, `prémisse : fraîcheur ${tsb} hors de ]${c.min} ; ${c.max}[`);
      const f = ficheIndicateur("charge", donnees({ lang, charge: c.charge }));
      assert.equal(f.statut?.libelle, t[c.niveau], `${lang} à ${Math.round(tsb)} : mauvais état`);
      assert.equal(f.statut?.ton, c.ton, `${lang} à ${Math.round(tsb)} : mauvaise couleur`);
      assert.deepEqual(f.reperes?.lignes.map((l) => l.actif), [0, 1, 2, 3, 4].map((i) => i === c.rang), `${lang} à ${Math.round(tsb)} : mauvais repère allumé`);
      assert.equal(f.conseils[0], c.niveau === "haute" ? t.conseilHaute : t.conseilConstruction, `${lang} à ${Math.round(tsb)} : mauvais conseil`);
    }
    // Sans séance dure au plan (cadre de santé), on n'annonce pas qu'on pourrait en retirer une.
    assert.equal(ficheIndicateur("charge", donnees({ lang, charge: avec(302), qualiteExclue: true })).conseils[0], t.conseilHauteSansQualite);
    // Le coach allège aussi sur le ratio ATL ÷ CTL, avant −25 chez qui a peu de fond : jamais « équilibrée » ni « normal ».
    for (const [fond, semaine, min, max, rang] of [[20, 50, -25, -10, 3], [8, 20, -10, 0, 2]] as const) {
      const charge = Array.from({ length: 300 }, (_, i) => ({ date: jour(i), tss: i < 7 ? semaine : fond, type: "easy", duration_seconds: 3000 }));
      const { tsb, ratio } = computeLoad(charge, AUJ);
      assert.ok(tsb > min && tsb < max && ratio.valeur > 1.5, `prémisse : fraîcheur ${tsb}, ratio ${ratio.valeur}`);
      const f = ficheIndicateur("charge", donnees({ lang, charge }));
      assert.deepEqual([f.statut?.libelle, f.statut?.ton, f.conseils[0], f.reperes?.lignes.findIndex((l) => l.actif)], [t.recente, "moyen", t.conseilHaute, rang], `${lang} : ratio élevé à ${Math.round(tsb)}`);
      assert.ok(f.calcul.includes(t.cRatio(ratio.valeur.toLocaleString(lang, { minimumFractionDigits: 2, maximumFractionDigits: 2 }))), `${lang} : la page ne montre pas le ratio qui explique son état : ${f.calcul}`);
      assert.deepEqual(ficheIndicateur("charge", donnees({ lang, charge, qualiteExclue: true })).conseils, [t.conseilHauteSansQualite]);
    }
    // Sans séance dure au plan : ni « construction », ni « bon moment pour une séance clé ».
    for (const tss of [0, 92, 201]) assert.deepEqual(ficheIndicateur("charge", donnees({ lang, charge: avec(tss), qualiteExclue: true })).conseils, [t.conseilSuisPlan], `${lang} : charge du jour ${tss}`);
    // À dix jours d'une course, une fraîcheur basse n'est plus « normale en préparation ».
    const objectif = { ...donnees().objectif!, raceDate: jour(-10) };
    assert.deepEqual(ficheIndicateur("charge", donnees({ lang, charge: avec(201), objectif })).conseils, [t.conseilSuisPlan]);
    assert.deepEqual(ficheIndicateur("charge", donnees({ lang, charge: avec(302), objectif })).conseils, [t.conseilHauteSansQualite]);
    // La veille et le matin de la course, le message de charge élevée reste, seul.
    for (const j of [0, 1]) assert.deepEqual(ficheIndicateur("charge", donnees({ lang, charge: avec(302), objectif: { ...objectif, raceDate: jour(-j) } })).conseils, [t.conseilHauteSansQualite], `${lang} : charge élevée à J-${j}`);
    // Du fond, et la fraîcheur seule passe le seuil : le ratio ne doit pas être nécessaire.
    const entraine = Array.from({ length: 300 }, (_, i) => ({ date: jour(i), tss: i < 7 ? 135 : 80, type: "easy", duration_seconds: 3000 }));
    const e = computeLoad(entraine, AUJ);
    assert.ok(e.tsb < -25 && e.ratio.tsb < -25 && e.ratio.valeur < 1.5, `prémisse : fraîcheur ${e.tsb}, ratio ${e.ratio.valeur}`);
    const fe = ficheIndicateur("charge", donnees({ lang, charge: entraine }));
    assert.deepEqual([fe.statut?.libelle, fe.statut?.ton, fe.conseils], [t.haute, "alerte", [t.conseilHaute]]);
    assert.deepEqual(ficheIndicateur("charge", donnees({ lang, charge: entraine, qualiteExclue: true })).conseils, [t.conseilHauteSansQualite]);
    assert.deepEqual(ficheIndicateur("charge", donnees({ lang, charge: avec(0) })).conseils, [t.conseilFrais]);
    // Nouvel inscrit régulier, cinq semaines d'historique : ATL ÷ CTL partis de zéro dépasse 1,5, pas le ratio du coach.
    const neuf = Array.from({ length: 35 }, (_, i) => i).filter((i) => [0, 2, 4].includes(i % 7)).map((i) => ({ date: jour(i), tss: 55, type: "easy", duration_seconds: 3000 }));
    const n = computeLoad(neuf, AUJ);
    assert.ok(n.atl / n.ctl > 1.5 && n.ratio.valeur < 1.4 && n.ratio.fiable, `prémisse : ${n.atl / n.ctl} contre ${n.ratio.valeur}`);
    // Depuis le 28/12/2026, la fiche attend, comme l'accueil et le profil : ni chiffre, ni état, ni conseil.
    const attend = (charge: { date: string }[]) => { const f = ficheIndicateur("charge", donnees({ lang, charge: charge as never })); return [f.vide, f.valeur, f.statut, f.conseils]; };
    assert.deepEqual(attend(neuf), [ETAT_T[lang].tropTot, "—", undefined, []], `${lang} : fausse alerte chez un nouvel inscrit régulier`);
    // Le même à gros volume (six fois 90 par semaine) : la fraîcheur affichée passe sous −25, pas celle du coach.
    const gros = Array.from({ length: 42 }, (_, i) => i).filter((i) => i % 7 !== 6).map((i) => ({ date: jour(i), tss: 90, type: "easy", duration_seconds: 5400 }));
    const g = computeLoad(gros, AUJ);
    assert.ok(g.tsb < -25 && g.ratio.tsb > -15 && !g.ratio.eleve, `prémisse : ${g.tsb} affiché, ${g.ratio.tsb} pour le coach`);
    assert.deepEqual(attend(gros), [ETAT_T[lang].tropTot, "—", undefined, []], `${lang} : « très élevée » à qui s'entraîne pareil depuis six semaines`);
    // Sept semaines : l'ancienneté suffit, mais le départ à zéro parle encore (fraîcheur −28 contre −3 pour le coach).
    const gros7 = [...gros, ...gros.slice(0, 6).map((_, i) => ({ ...gros[0], date: jour(42 + i) }))], g7 = computeLoad(gros7, AUJ);
    assert.ok(g7.tsb < -25 && g7.ratio.tsb > -15, `prémisse : ${g7.tsb} affiché, ${g7.ratio.tsb} pour le coach`);
    assert.deepEqual(attend(gros7), [ETAT_T[lang].tropTot, "—", undefined, []], `${lang} : « très élevée » à la septième semaine d'un entraînement régulier`);
    // Carte tout juste ouverte, cinq jours chargés : fraîcheur affichée sous −25, pas celle du coach. On ne lui prête pas un allègement.
    const juste = Array.from({ length: 84 }, (_, i) => i).filter((i) => i % 7 !== 6).map((i) => ({ date: jour(i), tss: i < 5 ? 112 : 80, type: "easy", duration_seconds: 5400 })), ju = computeLoad(juste, AUJ);
    assert.ok(ju.tsb < -25 && ju.ratio.tsb > -20 && !ju.ratio.eleve, `prémisse : ${ju.tsb} affiché, ${ju.ratio.tsb} pour le coach`);
    const fj = ficheIndicateur("charge", donnees({ lang, charge: juste }));
    assert.deepEqual([fj.vide, fj.conseils], [undefined, [t.conseilSuisPlan]], `${lang} : la page prête au coach un allègement qu'il ne voit pas`);
    // Retour de quarante jours d'arrêt : frais, mais ce n'est pas le moment d'une séance clé.
    const retour = (repris: number) => [...Array.from({ length: repris }, (_, i) => ({ date: jour(i), tss: 15, type: "easy", duration_seconds: 1800 })), ...Array.from({ length: 200 }, (_, i) => ({ date: jour(repris + 39 + i), tss: 80, type: "easy", duration_seconds: 3000 }))];
    assert.ok(computeLoad(retour(6), AUJ).tsb >= 0, "prémisse : frais à la reprise");
    assert.deepEqual(ficheIndicateur("charge", donnees({ lang, charge: retour(6) })).conseils, [t.conseilSuisPlan], `${lang} : une séance clé conseillée au retour d'un arrêt`);
    // Carte ouverte, ratio élevé mais trop peu de journées pour l'annoncer : ni « charge récente élevée », ni allègement promis.
    const maigre = [0, 1, ...Array.from({ length: 90 }, (_, i) => 24 + 2 * i)].map((n) => ({ date: jour(n), tss: n < 2 ? 100 : 40, type: "easy", duration_seconds: 3000 })), ma = computeLoad(maigre, AUJ);
    assert.ok(ma.ratio.eleve && !ma.ratio.fiable && ma.tsb < -10 && ma.tsb > -25, `prémisse : fraîcheur ${ma.tsb}, ratio ${ma.ratio.valeur}`);
    const fm = ficheIndicateur("charge", donnees({ lang, charge: maigre }));
    assert.deepEqual([fm.vide, fm.statut?.libelle, fm.conseils], [undefined, t.pleine, [t.conseilSuisPlan]], `${lang} : un ratio peu fiable est annoncé comme un constat`);
    // Au retour d'un arrêt, seule la fraîcheur positive change de conseil : une fraîcheur basse reste « normale en préparation ».
    const basse = [...Array.from({ length: 12 }, (_, i) => ({ date: jour(i), tss: 42, type: "easy", duration_seconds: 1800 })), ...Array.from({ length: 200 }, (_, i) => ({ date: jour(51 + i), tss: 80, type: "easy", duration_seconds: 3000 }))], cb = computeLoad(basse, AUJ);
    assert.ok(cb.tsb < 0 && cb.tsb > -25 && !cb.ratio.eleve, `prémisse : ${cb.tsb}, ratio ${cb.ratio.valeur}`);
    assert.deepEqual(ficheIndicateur("charge", donnees({ lang, charge: basse })).conseils, [t.conseilConstruction]);
    // Toute première séance : le ratio ne veut rien dire, on n'alerte pas, et on ne dit pas non plus « normal ».
    assert.deepEqual(attend(neuf.slice(0, 1)), [ETAT_T[lang].tropTot, "—", undefined, []]);
    // Les plages écrites suivent les seuils du code, et la page dit la même règle que la fiche TSB du cours.
    const [eq, al] = [-TSB_EQUILIBRE, -TSB_ALLEGE];
    assert.ok(t.reperes[2][1].startsWith(`−${eq} `) && t.reperes[3][1].startsWith(`−${al} `) && t.reperes[3][1].endsWith(` −${eq}`) && t.reperes[4][1] === `< −${al}`, `${lang} : repères ${JSON.stringify(t.reperes)}`);
    const regle = t.conseilHaute.charAt(0).toLowerCase() + t.conseilHaute.slice(1);
    assert.ok(readFileSync(`src/data/cours/${lang}.ts`, "utf8").includes(`−${al} = ${regle}`), `${lang} : la page Charge et le cours ne disent plus la même règle`);
    const d = T[lang] as Record<string, string>;
    assert.ok(d["tap.status.heavy"] && d["tap.status.veryHigh"] && d["tap.status.recentHigh"], `états de la carte manquants en ${lang}`);
    // 22/12/2026 : la carte disait « Forme en hausse » (la forme baissait, seule la fraîcheur était positive).
    assert.equal(d["tap.status.rising"], t.montee, `${lang} : la carte et la page nomment la fraîcheur positive autrement`);
    assert.equal(d["tap.status.balanced"], t.equilibre, `${lang} : la carte et la page nomment la charge équilibrée autrement`);
    assert.equal(d["tap.status.heavy"], t.pleine, `${lang} : la carte et la page nomment la pleine charge autrement`);
    assert.equal(d["tap.status.recentHigh"], t.recente);
    assert.equal(d["tap.status.veryHigh"], t.haute);
    for (const x of [t.pleine, t.haute, t.recente, t.conseilSuisPlan, t.conseilHaute, t.conseilHauteSansQualite, d["tap.status.heavy"], d["tap.status.veryHigh"]])
      assert.doesNotMatch(x, /surcharge|overload|überlast|sobrecarga|bless|injur|verletz|lesi[oó]n|les(?:ão|ões)/i, `${lang} : « ${x} »`);
  }
  assert.deepEqual([10, 9.9, 0, -0.1, -10, -10.1, -25, -25.1].map(niveauFraicheur), ["frais", "montee", "montee", "equilibre", "equilibre", "pleine", "pleine", "haute"]);
  const w = code("src/components/dashboard/TaperingWidget.tsx");
  assert.match(w, /const niveau = niveauFraicheur\(tsb\);/, "la carte ne lit plus les seuils partagés");
  // Les états de la carte, d'un seul bloc : l'ordre des branches fait la logique.
  const ambre = 'color: "text-amber-700", bar: "bg-amber-400", dot: "bg-amber-400" }';
  for (const bloc of [
    `: niveau !== "haute" && ratio.eleve && ratio.fiable ? { labelK: "tap.status.recentHigh", ${ambre}
    : niveau === "equilibre" ? { labelK: "tap.status.balanced", ${ambre}
    : niveau === "pleine" ? { labelK: "tap.status.heavy", ${ambre}
    : { labelK: "tap.status.veryHigh", color: "text-rose-700", bar: "bg-rose-500", dot: "bg-rose-500" };`,
    'color={tsb >= 0 ? "text-emerald-600" : niveau === "haute" ? "text-rose-600" : "text-amber-700"}',
    'm.tsb >= 0 ? "bg-emerald-300" : m.tsb >= TSB_ALLEGE ? "bg-amber-300" : "bg-rose-300"',
  ]) assert.ok(w.includes(bloc), `la carte a perdu : ${bloc}`);
  assert.equal(RATIO_ALLEGE, 1.5);
  // `ratioDuCoach` recopie le calcul du coach : si celui-ci change d'amorce ou de constantes, la copie doit suivre.
  const coach = code("src/lib/ai/coachContext.ts");
  for (const l of ["const span = Math.min(180, Math.max(42, oldest));", "const seed = span > 0 ? total / span : 0;", "(d >= debut ? a + tss : a), 0);", "let ctl = seed, atl = seed;", "ctl += (tss - ctl) / 42; atl += (tss - atl) / 7;", "acr: ctl > 0 ? atl / ctl : 0"])
    assert.ok(coach.includes(l), `le calcul de charge du coach a changé (${l}) : reporter dans ratioDuCoach`);
  assert.match(code("src/lib/coach/qualityBudget.ts"), /const acrHigh = i\.acr > RATIO_ALLEGE, tsbLow = i\.tsb < TSB_ALLEGE;/, "le budget de qualité ne lit plus les seuils partagés");
});

test("charge : l'amorce du ratio ne compte que sa fenêtre de 180 jours (22/12/2026)", () => {
  // 100 par jour jusqu'à J-61, 60 ensuite : la vraie fraîcheur est de 9,4. Un an de charge divisé par 180 jours en donnait 11.
  const charge = Array.from({ length: 366 }, (_, i) => ({ date: jour(i), tss: i < 60 ? 60 : 100, type: "easy", duration_seconds: 3600 }));
  const { ratio } = computeLoad(charge as never, jour(0));
  assert.ok(Math.abs(ratio.tsb - 9.4) < 0.5, `fraîcheur ${ratio.tsb}`);
});

test("charge : les séances de plus d'un an disent l'arrêt, rien d'autre (22/12/2026)", () => {
  const seances = (n: number, depuis: number) => Array.from({ length: n }, (_, i) => ({ date: jour(depuis + i), tss: null, type: "easy", duration_seconds: 3600 }));
  const vide = (charge: object[]) => ficheIndicateur("charge", donnees({ charge: charge as never })).vide;
  assert.ok(vide([])); assert.equal(vide(seances(30, 366)), vide([]), "des zéros affichés à qui n'a rien fait depuis un an");
  assert.equal(vide(seances(30, 365)), ETAT_T.fr.vide, "la limite d'un an a bougé");
  // Entre quatre semaines et un an d'arrêt : « pas de séance récente », plus « fraîcheur en hausse » (28/12/2026).
  for (const n of [28, 90, 300]) assert.equal(ficheIndicateur("charge", donnees({ charge: seances(60, n) as never })).vide, ETAT_T.fr.vide, `arrêté depuis ${n} jours`);
  assert.ok(!ficheIndicateur("charge", donnees({ charge: seances(150, 27) as never })).vide, "une pause de moins de quatre semaines vide la page");
  assert.match(code("src/lib/indicateurs/donnees.ts"), /select\("date, tss, type, duration_seconds"\)\.eq\("user_id", userId\)\.order\("date", \{ ascending: false \}\)\.limit\(1000\)/, "la page ne lit plus les mêmes séances que le coach");
  assert.equal(computeLoad([...seances(10, 0), ...seances(30, 400)] as never, jour(0)).estimees, 10, "les estimations de plus d'un an sont annoncées");
});

test("charge : à l'approche d'une course, la page n'affirme pas que le plan est sans séance dure (22/12/2026)", () => {
  // Le drapeau veut dire « ne pas suggérer », pas « aucune au plan » : l'affûtage garde une séance courte et vive.
  const lu = (etat: object) => qualiteAEviterDe({ data: [], error: null } as never, { data: { data: etat }, error: null } as never);
  assert.deepEqual([lu({ qBudget: 2, courseProche: true }), lu({ qBudget: 2 })], [true, false], "prémisse : le drapeau est vrai avec deux séances dures au budget");
  const objectif = { ...donnees().objectif!, raceDate: jour(-5) };
  for (const lang of LANGUES) for (const tss of [0, 92, 201, 302]) {
    const charge = Array.from({ length: 300 }, (_, i) => ({ date: jour(i), tss: i === 0 ? tss : 50, type: "easy", duration_seconds: 3000 }));
    const f = ficheIndicateur("charge", donnees({ lang, charge, objectif, qualiteExclue: lu({ qBudget: 2, courseProche: true }) }));
    assert.doesNotMatch(f.conseils.join(" "), /séance|session|einheit|sesi[oó]n|sess(?:ão|ões)|facile|easy|locker|suave|leve/i, `${lang} : ${f.conseils}`);
  }
});

test("trois semaines avant la course, un seul conseil sur TOUTES les fiches : le plan (28/12/2026)", () => {
  // « Séance clé » et « baisse le volume » ensemble, « −40 à 60 % » pour un 10 km, « augmente de 10 % » à J-5, un test à fond à J-15 :
  // chaque fiche donnait sa dose. Les fiches viennent de la liste source, et seuls les conseils cités ici restent permis.
  const sources = [{ type: "seances", date: jour(5), km: 25, jusquAu: jour(-60) }, { type: "seances", date: jour(5), km: 25, jusquAu: jour(-60), efforts: 2 },
    { type: "test", date: jour(20) }, { type: "courbe" }, { type: "vo2max" }, { type: "estimee" }, { type: "avantReprise", date: jour(60), km: 10 }, null] as DonneesFiche["vma"]["source"][];
  const profils: Partial<DonneesFiche>[] = [...sources.map((source) => ({ vma: { vma: 17.5, source } })), { vma: { vma: 11, source: null } },
    { vma: { vma: 17.5, source: { type: "courbe" } }, testVmaExclu: true, qualiteExclue: true },
    { serie: Array.from({ length: 14 }, (_, i) => ({ date: jour(i), verdict: i % 3 ? "rompu" : "tenu" })) as never }, // régularité en point faible
    { charge: Array.from({ length: 300 }, (_, i) => ({ date: jour(i), tss: 50, type: "easy", duration_seconds: 3000 })) as never }, // charge stable
    { charge: Array.from({ length: 300 }, (_, i) => ({ date: jour(i), tss: i < 7 ? 25 : 50, type: "easy", duration_seconds: 3000 })) as never }, // charge en baisse
    // Qui suit son plan d'affûtage : une séance dure sur deux ; puis tout en footing ; l'endurance en point faible.
    ...[true, false].map((dures) => { const s = [1, 3, 6, 9].map((n, i) => seance(n, 8, dures && i % 2 === 0 ? { type: "interval", hr_zone_seconds: [300, 300, 600, 1200, 600] } : { hr_zone_seconds: [1800, 600, 0, 0, 0] })); return { seances: s, historique: s }; })];
  for (const lang of LANGUES) {
    const t = TEXTES[lang], plan = t.charge.conseilSuisPlan, debut = (f: (x: string) => string) => f("§").split("§")[0];
    const permis = [plan, t.charge.conseilHauteSansQualite, t.objectif.conseilAmbitieux, t.objectif.conseilNutrition, t.forme.conseilRecuperation, t.forme.conseilEquilibre,
      t.vfc.conseilNormale, t.vfc.conseilSous, t.vfc.conseilAncienne, t.vfc.conseilSdnn, t.vfc.conseilGeneral, t.volume.conseilHausse, t.zones.conseilDur,
      t.discipline.conseilRecup, t.discipline.conseilAssiduite,
      t.acwr.conseilVigilance, t.acwr.conseilRisque, t.acwr.conseilPeuLisible];
    const ok = (c: string) => permis.includes(c) || ((c.startsWith(debut(t.vitesse.conseilFigeSansEffort)) || c.startsWith(debut(t.vitesse.conseilFige2SansEffort))));
    const interdits = (j: number, parLePlan: boolean, km = 42.195) => profils.flatMap((p, n) => INDICATEURS.flatMap((cle) => {
      const f = ficheIndicateur(cle, donnees({ lang, ...p, objectif: parLePlan ? null : { ...donnees().objectif!, distanceKm: km, raceDate: jour(-j) }, plan: parLePlan ? { race_date: jour(-j) } : null }));
      if (cle === "vitesse" && j >= 0 && j <= 21) assert.ok(!textes(f).includes(t.vitesse.srcAvantReprise("§", "§").split("§").pop()!.split(":").pop()!), `${lang}, J-${j} : « à confirmer par un effort à fond »`);
      if (cle === "zones" && j >= 0 && j <= 21) assert.ok(f.statut?.libelle !== t.zones.tropFacile && !textes(f).includes(t.zones.cRegle) === (f.statut === undefined), `${lang}, J-${j} : « pas assez d'intensité » en affûtage`);
      if (!f.vide && j >= 0 && j <= 21) assert.ok(f.conseils.length >= 1, `${lang}, ${cle}, J-${j}, profil ${n} : fiche sans aucun conseil`);
      return f.conseils.filter((c) => !ok(c)).map((c) => `${cle}, profil ${n} : ${c}`);
    }));
    for (const parLePlan of [false, true]) {
      for (const j of [0, 1, 2, 9, 15, 21]) for (const km of parLePlan ? [42.195] : [5, 21.1, 42.195]) assert.deepEqual(interdits(j, parLePlan, km), [], `${lang}, J-${j}, ${km} km`);
      // Hors de la fenêtre, rien ne change : chaque fiche corrigée redonne ses conseils, la course passée ne compte plus.
      const loin = interdits(22, parLePlan);
      for (const c of [t.vitesse.conseilTest, t.vitesse.conseilRetest, t.vitesse.conseilProgres, t.discipline.conseilPrecisionDur, t.zones.conseilFacile, t.forme.conseilRegularite, t.acwr.conseilOptimal, t.acwr.conseilSous, t.volume.conseilRampe])
        assert.ok(loin.some((x) => x.endsWith(c)), `${lang} : prémisse, « ${c.slice(0, 50)}… » n'est jamais dit à J-22`);
      if (parLePlan) assert.ok(interdits(-3, true).length > 10, `${lang} : une course passée compte encore comme proche`);
    }
  }
});

// Vu en préparant les captures du store (31/12/2026) : « TSB = CTL − ATL = 24 − 28 = −3 », chaque nombre étant arrondi seul.
test("charge : la soustraction écrite à l'écran tombe juste, dans les 5 langues", () => {
  let piege = 0, vus = 0;
  for (let k = 0; k < 40; k++) {
    const charge = Array.from({ length: 90 }, (_, i) => ({ date: jour(i * 2), tss: 40 + ((i * 7 + k * 11) % 50), type: "easy", duration_seconds: 3000 }));
    const { ctl, atl, tsb } = computeLoad(charge, AUJ);
    if (Math.round(ctl) - Math.round(atl) !== Math.round(tsb)) piege++;
    for (const lang of LANGUES) {
      const f = ficheIndicateur("charge", donnees({ lang, charge }));
      const ligne = f.calcul.find((c) => c.startsWith("TSB = "));
      const m = ligne?.match(/= (\d+[.,]\d) − (\d+[.,]\d) = ([+−]?)(\d+[.,]\d)\.$/);
      assert.ok(m, `${lang} : ligne illisible « ${ligne} »`);
      const n = (x: string) => Math.round(Number(x.replace(",", ".")) * 10);
      assert.equal(n(m[1]) - n(m[2]), (m[3] === "−" ? -1 : 1) * n(m[4]), `${lang} : « ${ligne} »`);
      assert.equal(n(m[1]), Math.round(ctl * 10), `${lang} : la forme écrite n'est pas celle calculée`);
      vus++;
    }
  }
  assert.ok(piege > 0, "prémisse : aucun cas où les arrondis entiers se contredisent");
  assert.equal(vus, 200);
});

// « 32 sesiónes », « 32 sessãoões » : le pluriel collé au singulier garde un accent ou une syllabe de trop.
test("pluriels espagnols et portugais : sesiones, sessões, jamais sesiónes ni sessãoões", () => {
  for (const [lang, un, deux] of [["es", "1 sesión ", "2 sesiones "], ["pt", "1 sessão ", "2 sessões "]] as const) {
    const t = TEXTES[lang], phrases = (n: number) => [t.commun.seances(n, 28), t.discipline.dPrecision(n, 9, "50"), t.discipline.dPrecisionPeu(n), t.charge.cEstimees(n), t.zones.cMesure(n, 0)];
    for (const p of phrases(1)) assert.ok(p.includes(un.trim()) && !p.includes(deux.trim()), `${lang} : « ${p} »`);
    for (const p of phrases(2)) assert.ok(p.includes(deux.trim()), `${lang} : « ${p} »`);
  }
  // Partout ailleurs (e-mails compris) : aucun suffixe collé derrière un mot en -ón ou en -ão (un mot séparé, « recuperación de … », est permis).
  const lus = execFileSync("git", ["ls-files", "src"], { encoding: "utf8" }).split("\n").filter((f) => /\.tsx?$/.test(f) && existsSync(f));
  assert.ok(lus.length > 500, `${lus.length} fichiers lus : le balayage ne prouve rien`);
  const fautifs = lus.filter((f) => /(ón|ão)\$\{[^}]*\?\s*["'`][a-zõ]/.test(code(f)));
  assert.deepEqual(fautifs, []);
});

test("ressenti : le libellé et son aide gardent un espace entre eux (collés en allemand)", () => {
  const ligne = code("src/components/dashboard/SessionFeedback.tsx").match(/<div className="([^"]*)">\s*<span[^>]*>\{t\("fb\.rpe"\)\}/);
  assert.match(ligne?.[1] ?? "", /\bgap-\d/);
});

console.log(`\n${ok} test(s) des indicateurs passé(s), ${ko} échec(s)`);
if (ko) process.exit(1);
