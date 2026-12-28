/**
 * L'ÉTAT D'ENTRAÎNEMENT DU PROFIL (24/12/2026) dit la même chose que la carte « Charge et affûtage » de l'accueil.
 * Lancer : npx tsx tests/etat-entrainement.test.ts
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { etatEntrainement, traceFraicheur, FENETRE_AFFUTAGE_JOURS, enReprise, sansEtat, sansSeanceRecente } from "../src/lib/dashboard/etatEntrainement";
import { chargePourLaCarte, computeLoad } from "../src/lib/dashboard/charge";
import { T } from "../src/lib/i18n/translations";
import { ETAT_T } from "../src/components/profile/etatEntrainementI18n";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { LanguageProvider } from "../src/lib/i18n/LanguageProvider";
import { TaperingWidget } from "../src/components/dashboard/TaperingWidget";
import { CarteEtatEntrainement } from "../src/components/profile/CarteEtatEntrainement";
import { decaleJour } from "../src/lib/streak/compute";

let passed = 0; const fails: string[] = [];
function test(nom: string, f: () => void) {
  try { f(); passed++; console.log("  ✓ " + nom); } catch (e) { fails.push(nom); console.log("  ✗ " + nom + "\n    " + (e as Error).message); }
}
const calme = { eleve: false, fiable: true };
const cle = (tsb: number, jours: number | null = null, ratio = calme) => etatEntrainement({ tsb, ratio, joursAvantCourse: jours }).cle;

test("chaque palier de fraîcheur a son état, aux seuils du coach", () => {
  assert.deepEqual([25.1, 25, 10, 9.9, 0, -0.1, -10, -10.1, -25, -25.1].map((x) => cle(x)), [
    "tap.status.detraining", "tap.status.fresh", "tap.status.fresh", "tap.status.rising", "tap.status.rising",
    "tap.status.balanced", "tap.status.balanced", "tap.status.heavy", "tap.status.heavy", "tap.status.veryHigh",
  ]);
});

test("« affûtage optimal » seulement dans les 21 jours avant la course", () => {
  assert.equal(FENETRE_AFFUTAGE_JOURS, 21);
  assert.equal(cle(15, 21), "tap.status.optimal");
  assert.equal(cle(15, 22), "tap.status.fresh");
  assert.equal(cle(15, 0), "tap.status.fresh", "le jour de la course n'est plus un affûtage");
  assert.equal(cle(15, null), "tap.status.fresh");
  assert.equal(cle(36, 10), "tap.status.optimal", "très frais avant la course : affûtage, pas une forme qui s'érode");
  assert.equal(cle(36, 40), "tap.status.detraining");
  // Le matin de la course, on disait « la forme s'érode » à un coureur bien affûté (28/12/2026).
  assert.deepEqual(etatEntrainement({ tsb: 36, ratio: calme, joursAvantCourse: 0 }), { cle: "tap.status.fresh", ton: "vert" });
  assert.deepEqual([cle(36, -1), cle(5, 0), cle(-5, 0), cle(-30, 0)], ["tap.status.detraining", "tap.status.rising", "tap.status.balanced", "tap.status.veryHigh"], "seul le jour même change, et seulement au-delà de +25");
});

test("un ratio élevé et fiable se dit avant la pleine charge, jamais après le rouge", () => {
  const haut = { eleve: true, fiable: true };
  assert.equal(cle(-5, null, haut), "tap.status.recentHigh");
  assert.equal(cle(-20, null, haut), "tap.status.recentHigh");
  assert.equal(cle(-30, null, haut), "tap.status.veryHigh");
  assert.equal(cle(-5, null, { eleve: true, fiable: false }), "tap.status.balanced", "un ratio sans assez de journées n'est pas annoncé");
  assert.equal(cle(5, null, haut), "tap.status.rising", "fraîcheur positive : le ratio ne prend pas la main");
});

test("les tons : vert au-dessus de zéro, rouge seulement sous le seuil d'allègement", () => {
  const ton = (tsb: number) => etatEntrainement({ tsb, ratio: calme, joursAvantCourse: null }).ton;
  assert.deepEqual([30, 12, 3, -5, -20, -26].map(ton), ["ambre", "vert", "vert", "ambre", "ambre", "rouge"]);
});

test("le profil et l'accueil gardent les mêmes branches, dans le même ordre", () => {
  const accueil = readFileSync("src/components/dashboard/TaperingWidget.tsx", "utf8");
  const profil = readFileSync("src/lib/dashboard/etatEntrainement.ts", "utf8");
  const ordre = ["tap.status.detraining", "tap.status.optimal", "tap.status.rising", "tap.status.recentHigh", "tap.status.balanced", "tap.status.heavy", "tap.status.veryHigh"];
  for (const [nom, src] of [["accueil", accueil], ["profil", profil]] as const) {
    const corps = src.slice(src.indexOf("const niveau = niveauFraicheur(tsb);"));
    const rangs = ordre.map((k) => corps.indexOf(`"${k}"`));
    assert.ok(rangs.every((r) => r > 0), `${nom} : un état a disparu (${rangs.join(", ")})`);
    assert.deepEqual([...rangs].sort((a, b) => a - b), rangs, `${nom} : l'ordre des états a changé`);
  }
  assert.match(accueil, /tsb > 25 && !isTaperingWindow && daysToRace !== 0 \?/);
  assert.match(profil, /tsb > 25 && !enAffutage && o\.joursAvantCourse !== 0\)/);
  assert.match(accueil, /daysToRace <= 21 && daysToRace > 0/);
});

test("chaque état a son libellé dans les cinq langues, et la carte ses textes", () => {
  for (const l of ["fr", "en", "de", "es", "pt"] as const) {
    const d = T[l] as Record<string, string>;
    for (const k of ["detraining", "optimal", "fresh", "rising", "recentHigh", "balanced", "heavy", "veryHigh"]) assert.ok(d[`tap.status.${k}`], `${l} : tap.status.${k}`);
    for (const [k, v] of Object.entries(ETAT_T[l])) assert.ok(v.trim(), `${l} : ${k} vide`);
  }
});

test("la carte lit les mêmes séances que l'accueil et ne s'affiche pas sur une lecture en panne", () => {
  const page = readFileSync("src/app/dashboard/profile/page.tsx", "utf8");
  assert.match(page, /seances: eCharge \|\| eObjectifCourse \|\| ePlanActif \? null : chargePourLaCarte\(/, "une panne de lecture donnerait un état calculé sur rien, ou sans la date de course");
  // La date de course suit la règle de l'accueil : l'objectif en cours, sinon la course du plan actif.
  assert.match(page, /objectifEnCours\([^\n]*\)\?\.raceDate \?\? \(planActif as \{ race_date\?: string \| null \} \| null\)\?\.race_date/, "le profil n'a plus le repli de l'accueil sur la course du plan");
  assert.match(readFileSync("src/components/dashboard/BentoDashboard.tsx", "utf8"), /const raceDate = objective\?\.raceDate \?\? \(plan as \{ race_date\?: string \} \| null\)\?\.race_date \?\? null;/, "l'accueil a changé sa règle de date de course : aligner le profil");
  assert.match(page, /\["seances", \{ error: eCharge \}\]/, "la panne de lecture de la charge n'est plus signalée");
  const carte = readFileSync("src/components/profile/CarteEtatEntrainement.tsx", "utf8");
  assert.match(carte, /seances \? computeLoad\(seances, aujourdhui\) : null/);
  assert.match(carte, /const attente = sansEtat\(seances, charge, aujourdhui\);/, "sans séance, la carte annoncerait un état");
  const profil = readFileSync("src/components/profile/ProfileSettings.tsx", "utf8");
  assert.doesNotMatch(profil, /tr\("perf\.loadTitle"\)/, "l'ancien bloc aux chiffres de la montre est revenu : deux charges différentes sur le même écran");
});

test("sans séance : charge nulle, donc pas d'état ; avec séances : un état", () => {
  const rien = computeLoad([], "2026-12-24");
  assert.equal(rien.ctl, 0); assert.equal(rien.atl, 0);
  const seances = Array.from({ length: 30 }, (_, i) => ({ date: `2026-12-${String(24 - (i % 24)).padStart(2, "0")}`, tss: 60 }));
  const c = computeLoad(seances, "2026-12-24");
  assert.ok(c.ctl > 0 && c.history.length === 42);
  assert.ok(etatEntrainement({ tsb: c.tsb, ratio: c.ratio, joursAvantCourse: null }).cle.startsWith("tap.status."));
});

test("la courbe : zéro placé, bornes dans le cadre, rien sur moins de deux points", () => {
  assert.equal(traceFraicheur([3], 120, 36), null);
  assert.equal(traceFraicheur([Number.NaN, Number.NaN], 120, 36), null);
  const t = traceFraicheur([10, 0, -10], 120, 36)!;
  assert.equal(t.points, "0,0 60,18 120,36");
  assert.equal(t.zeroY, 18);
  const haut = traceFraicheur([5, 10], 100, 20)!;
  assert.equal(haut.zeroY, 20, "une courbe toute positive garde le zéro en bas du cadre");
  assert.equal(haut.points, "0,10 100,0");
  const plat = traceFraicheur([0, 0, 0], 100, 20)!;
  assert.equal(plat.points, "0,10 50,10 100,10");
});

test("moins de six semaines de séances : ni état ni courbe, sinon un nouvel inscrit régulier lit « charge très élevée »", () => {
  const J = "2026-12-27", jour = (n: number) => new Date(Date.parse(`${J}T12:00:00Z`) - n * 86_400_000).toISOString().slice(0, 10);
  // Même semaine répétée : 50 + 55 + 40, puis 115 le dimanche (scénario de @Maestro, 28/12/2026).
  const semaines = (n: number) => Array.from({ length: n }, (_, s) => [[5, 50], [3, 55], [1, 40], [0, 115]].map(([d, tss]) => ({ date: jour(7 * s + d), tss }))).flat();
  const etat = (n: number) => { const c = computeLoad(semaines(n), J); return etatEntrainement({ tsb: c.tsb, ratio: c.ratio, joursAvantCourse: null }).cle; };
  assert.equal(etat(3), "tap.status.veryHigh", "le scénario ne montre plus le défaut : ce test ne prouve rien");
  // Une séance isolée ne vaut pas six semaines ; une pause de trois semaines n'efface pas un an. Sans charge, l'âge seul compte.
  const attend = (s: { date: string; tss?: number }[]) => sansEtat(s, { ...computeLoad(s, J), ctl: 1, atl: 1 }, J);
  assert.equal(attend(semaines(3)), "tropTot");
  const leger = (n: number) => Array.from({ length: n + 1 }, (_, i) => ({ date: jour(i), tss: 5 }));
  assert.equal(attend(leger(41)), "tropTot"); assert.equal(attend(leger(42)), null);
  for (const n of [60, 200, 900]) assert.equal(attend([{ date: jour(n), tss: 60 }, ...semaines(2)]), "tropTot", `une séance isolée à J-${n} débloque la carte`);
  const an = Array.from({ length: 100 }, (_, i) => ({ date: jour(3 * i), tss: 40 }));
  assert.equal(attend(an), null);
  assert.equal(attend(an.filter((_, i) => i < 3 || i > 9)), null, "trois semaines de pause effacent un an de séances");
  for (const n of [60, 200]) assert.equal(attend([...an, { date: jour(-n), tss: 40 }]), null, "une date future passe pour une coupure et masque la carte");
  assert.notEqual(etat(52), "tap.status.veryHigh", "le même entraînement, installé, reste annoncé très élevé");
  const carte = readFileSync("src/components/profile/CarteEtatEntrainement.tsx", "utf8");
  assert.match(carte, /\{tx\[attente\]\}/, "la carte ne dit pas pourquoi elle attend");
  assert.match(carte, /const etat = attente \? null/); assert.match(carte, /const trace = attente \? null/);
  assert.match(readFileSync("src/components/profile/ProfileSettings.tsx", "utf8"), /<CarteEtatEntrainement seances=\{charge\.seances\} raceDate=\{charge\.raceDate\} aujourdhui=\{charge\.aujourdhui\} \/>/, "la carte n'est plus affichée");
});

test("arrêté depuis quatre semaines ou plus : « pas de séance récente », jamais « fraîcheur en hausse »", () => {
  const J = "2026-12-28", jour = (n: number) => new Date(Date.parse(`${J}T12:00:00Z`) - n * 86_400_000).toISOString().slice(0, 10);
  const arrete = (depuis: number) => Array.from({ length: 60 }, (_, i) => ({ date: jour(depuis + 2 * i), tss: 60 }));
  const c = computeLoad(arrete(90), J);
  assert.equal(etatEntrainement({ tsb: c.tsb, ratio: c.ratio, joursAvantCourse: null }).cle, "tap.status.rising", "le scénario ne montre plus le défaut : ce test ne prouve rien");
  for (const n of [28, 90, 180, 330]) assert.equal(sansSeanceRecente(arrete(n), J), true, `arrêté depuis ${n} jours`);
  for (const n of [0, 14, 27]) assert.equal(sansSeanceRecente(arrete(n), J), false, `dernière séance il y a ${n} jours`);
  assert.equal(sansSeanceRecente([], J), true); assert.equal(sansSeanceRecente([{ date: jour(-3) }], J), true, "une séance datée du futur n'est pas une séance faite");
});

// ── Une seule règle pour les trois écrans (28/12/2026) : l'accueil et la fiche Charge n'attendaient pas. ──
const AUJ3 = "2026-12-28", j3 = (n: number) => new Date(Date.parse(`${AUJ3}T12:00:00Z`) - n * 86_400_000).toISOString().slice(0, 10);
/** Six séances par semaine, même charge chaque jour, depuis `jours` jours. */
const regulier = (jours: number, tss: number) => Array.from({ length: jours }, (_, i) => i).filter((i) => i % 7 !== 6).map((i) => ({ date: j3(i), tss, type: "easy", duration_seconds: 3600 }));
const arret = (depuis: number) => Array.from({ length: 120 }, (_, i) => ({ date: j3(depuis + 2 * i), tss: 60, type: "easy", duration_seconds: 3600 }));
const attente = (s: ReturnType<typeof regulier>) => sansEtat(s, computeLoad(s, AUJ3), AUJ3);

test("sansEtat : trop tôt, arrêté, ou lisible", () => {
  assert.equal(attente([]), "vide"); assert.equal(attente(arret(28)), "vide"); assert.equal(attente(arret(27)), null);
  // Vingt-quatre jours sans courir entre deux blocs jamais ouverts seuls : une même période, on ne repart pas de zéro.
  assert.equal(attente([...regulier(60, 60), ...regulier(70, 60).map((s) => ({ ...s, date: decaleJour(s.date, -83) }))]), null, "trois semaines de pause font repartir de zéro");
  // Des séances sans charge ni durée ne donnent aucun chiffre : pas de « Fraîcheur en hausse » tirée de rien.
  assert.equal(attente(regulier(120, 0).map((s) => ({ ...s, duration_seconds: 0 }))), "vide");
  // Sans charge mesurée, elle s'estime ici comme dans la courbe : ces séances comptent, la carte attend autant.
  const sansMesure = regulier(49, 0).map((s) => ({ ...s, tss: null as unknown as number, duration_seconds: 5400 })), cs = computeLoad(sansMesure, AUJ3);
  assert.ok(cs.estimees > 0 && cs.tsb < -20, `prémisse : ${cs.tsb}`); assert.equal(attente(sansMesure), "tropTot", "les séances estimées sont comptées pour rien");
  assert.equal(attente(regulier(21, 50)), "tropTot"); assert.equal(attente(regulier(300, 90)), null);
  // Gros volume parfaitement régulier : six semaines ne suffisent pas, le départ à zéro parle encore.
  const c = computeLoad(regulier(49, 90), AUJ3);
  assert.equal(etatEntrainement({ tsb: c.tsb, ratio: c.ratio, joursAvantCourse: null }).cle, "tap.status.veryHigh", "le scénario ne montre plus le défaut");
  assert.equal(attente(regulier(49, 90)), "tropTot");
  // Une vieille séance isolée ne fait pas revenir le défaut (relecture du 28/12/2026).
  const isolee = [...regulier(49, 90), { ...regulier(1, 60)[0], date: j3(200) }], ci = computeLoad(isolee, AUJ3);
  assert.ok(Math.abs(ci.tsb - ci.ratio.tsb) < 1, "le scénario ne montre plus le défaut"); assert.equal(attente(isolee), "tropTot");
  // Un petit volume se lit dès six semaines, et personne de régulier ne lit « très élevée » dès que la carte s'ouvre.
  assert.equal(attente(regulier(44, 25)), null);
  for (const tss of [20, 40, 60, 90, 130, 180]) {
    const ouvert = Array.from({ length: 30 }, (_, s) => 7 * (s + 1)).filter((n) => attente(regulier(n, tss)) === null);
    assert.ok(ouvert.length > 0 && ouvert[0] <= 126, `charge ${tss} : la carte ne s'ouvre jamais (${ouvert[0]})`);
    for (const n of ouvert) { const x = computeLoad(regulier(n, tss), AUJ3); assert.notEqual(etatEntrainement({ tsb: x.tsb, ratio: x.ratio, joursAvantCourse: null }).cle, "tap.status.veryHigh", `charge ${tss}, ${n} jours`); }
  }
  // Une vraie surcharge chez un coureur installé reste dite.
  const pousse = regulier(300, 60).map((s, i) => (i < 6 ? { ...s, tss: 170 } : s)), p = computeLoad(pousse, AUJ3);
  assert.equal(attente(pousse), null); assert.equal(etatEntrainement({ tsb: p.tsb, ratio: p.ratio, joursAvantCourse: null }).cle, "tap.status.veryHigh");
});

type Seances = ReturnType<typeof regulier>;
/** Un passé, `arretJ` jours sans courir, puis une reprise de 60 jours. Tout finit à AUJ3. */
const reprise = (passe: Seances, arretJ: number, tss: number): Seances => [...regulier(60, tss), ...passe.map((s) => ({ ...s, date: decaleJour(s.date, -(59 + arretJ)) }))];
/** Ce que dit chaque jour des 60 jours de reprise. */
const jourParJour = (tout: Seances) => Array.from({ length: 60 }, (_, i) => j3(59 - i)).map((J) => { const s = tout.filter((x) => x.date <= J); return sansEtat(s, computeLoad(s, J), J); });

test("sansEtat : retour d'un coureur de longue date, la carte reste ouverte tous les jours", () => {
  for (const arretJ of [28, 40, 60, 89]) for (const tss of [10, 48, 80, 110]) {
    assert.deepEqual([...new Set(jourParJour(reprise(regulier(200, 80), arretJ, tss)))], [null], `${arretJ} jours d'arrêt, reprise à ${tss}`);
  }
  // Les séances d'il y a plus d'un an ne comptent sur aucun écran : la fiche les reçoit, l'accueil et le profil non.
  for (const [passe, arretJ] of [[450, 330], [200, 250], [300, 40], [500, 300]] as const) {
    const tout = reprise(regulier(passe, 80), arretJ, 100);
    for (let i = 59; i >= 0; i--) {
      const s = tout.filter((x) => x.date <= j3(i)), court = chargePourLaCarte(s, j3(i));
      assert.equal(sansEtat(s, computeLoad(s, j3(i)), j3(i)), sansEtat(court, computeLoad(court, j3(i)), j3(i)), `J-${i} : la fiche et l'accueil se contredisent`);
    }
  }
});

test("sansEtat : la limite d'un an est la même sur les trois écrans", () => {
  // Cas extrême voulu : trois blocs très lourds, jamais ouverts, après un passé fini il y a plus d'un an.
  const bloc = (depuis: number, n: number, tss: number) => regulier(n, tss).map((s) => ({ ...s, date: decaleJour(s.date, -depuis) }));
  const tout = [...bloc(0, 105, 180), ...bloc(131, 105, 180), ...bloc(262, 105, 180), ...bloc(393, 150, 60)], court = chargePourLaCarte(tout, AUJ3);
  assert.ok(court.length < tout.length); assert.equal(attente(tout), "tropTot"); assert.equal(attente(court), "tropTot");
});

test("sansEtat : sans vrai passé, ou après trois mois d'arrêt, on repart comme un nouvel inscrit", () => {
  const juge = (s: Seances, J: string) => { const c = computeLoad(s, J); return etatEntrainement({ tsb: c.tsb, ratio: c.ratio, joursAvantCourse: null }).cle; };
  // Sept semaines à gros volume, cinq d'arrêt, reprise : la carte n'a jamais été ouverte, elle ne s'ouvre pas maintenant.
  const inscrit = reprise(regulier(49, 90), 35, 90), J = j3(50), alors = inscrit.filter((s) => s.date <= J);
  assert.equal(juge(alors, J), "tap.status.veryHigh", "le scénario ne montre plus le défaut");
  assert.deepEqual([...new Set(jourParJour(inscrit))], ["tropTot"]);
  for (const arretJ of [90, 240]) assert.deepEqual([...new Set(jourParJour(reprise(regulier(100, 90), arretJ, 90)))], ["tropTot"], `${arretJ} jours d'arrêt`);
  // Des sorties isolées ne prolongent pas l'ancien passé, et une seule séance ne vaut pas une période.
  assert.equal(attente([...regulier(10, 80), ...[60, 110].map((n) => ({ ...regulier(1, 60)[0], date: j3(n) })), ...regulier(120, 80).map((s) => ({ ...s, date: decaleJour(s.date, -160) }))]), "tropTot");
  assert.equal(attente([...regulier(18, 110), { ...regulier(1, 60)[0], date: j3(60) }]), "tropTot");
  // Le repos n'ouvre rien : trois semaines de séances puis trois sans rien.
  assert.equal(attente(regulier(21, 50).map((s) => ({ ...s, date: decaleJour(s.date, -22) }))), "tropTot");
});

test("enReprise : les six semaines qui suivent une coupure, pas un nouvel inscrit", () => {
  const r = (n: number) => enReprise([...regulier(n, 60), ...regulier(100, 60).map((s) => ({ ...s, date: decaleJour(s.date, -(n + 40)) }))], AUJ3);
  assert.deepEqual([r(1), r(42), r(43), r(60)], [true, true, false, false]);
  assert.equal(enReprise(regulier(20, 60), AUJ3), false); assert.equal(enReprise(regulier(300, 60), AUJ3), false);
});

test("sansEtat : une carte ouverte ne se referme pas après une grosse charge", () => {
  let vus = 0;
  for (const [n, tss] of [[78, 70], [85, 80], [57, 40], [71, 60]] as const) {
    const base = regulier(n, tss);
    const hier = base.filter((s) => s.date < AUJ3);
    if (sansEtat(hier, computeLoad(hier, j3(1)), j3(1)) !== null) continue;
    vus++;
    for (const plus of [150, 350, 900]) assert.equal(attente([...base, { ...base[0], tss: plus }]), null, `${n} jours à ${tss}, plus une course à ${plus}`);
  }
  assert.ok(vus >= 2, `${vus} carte(s) ouverte(s) la veille : ce test ne prouve rien`);
  // Jour après jour, avec une grosse course chaque mois : une fois ouverte, elle le reste.
  const tout = regulier(160, 70).map((s, i) => (i % 24 === 5 ? { ...s, tss: 400 } : s));
  let ouverte = false;
  for (let i = 150; i >= 0; i--) {
    const s = tout.filter((x) => x.date <= j3(i)), a = sansEtat(s, computeLoad(s, j3(i)), j3(i));
    if (ouverte) assert.equal(a, null, `refermée à J-${i}`); else ouverte = a === null;
  }
  assert.ok(ouverte);
});

test("l'accueil : ni chiffre ni « Charge très élevée » chez un nouvel inscrit ou après un arrêt, dans les cinq langues", () => {
  for (const l of ["fr", "en", "de", "es", "pt"] as const) {
    const rendu = (workouts: ReturnType<typeof regulier>, raceDate: string | null = null) =>
      renderToStaticMarkup(h(LanguageProvider, { initialLang: l, dict: T[l] } as never, h(TaperingWidget, { workouts, raceDate, aujourdhui: AUJ3 })));
    const d = T[l] as Record<string, string>;
    for (const [s, texte] of [[regulier(21, 90), ETAT_T[l].tropTot], [regulier(49, 90), ETAT_T[l].tropTot], [arret(90), ETAT_T[l].vide], [[], ETAT_T[l].vide]] as const) {
      const html = rendu([...s], j3(-10)).replace(/&#x27;/g, "'");
      assert.ok(html.includes(texte), `${l} : l'accueil ne dit pas pourquoi il attend`);
      assert.doesNotMatch(html, />(?:CTL|ATL|TSB)</, `${l} : des chiffres partis de zéro restent affichés`);
      const profil = renderToStaticMarkup(h(LanguageProvider, { initialLang: l, dict: T[l] } as never, h(CarteEtatEntrainement, { seances: [...s], raceDate: null, aujourdhui: AUJ3 }))).replace(/&#x27;/g, "'");
      assert.ok(profil.includes(texte) && !profil.includes("<polyline"), `${l} : le profil ne dit pas la même chose que l'accueil`);
      for (const [k, v] of Object.entries(d)) if (k.startsWith("tap.status.")) assert.ok(!html.includes(v), `${l} : « ${v} » affiché trop tôt`);
    }
    const lisible = rendu(regulier(300, 60));
    assert.match(lisible, />TSB</, `${l} : la carte a disparu chez un coureur installé`); assert.ok(!lisible.includes(ETAT_T[l].tropTot));
  }
});

test("l'accueil ne dicte plus de minutes à retirer avant une course : le plan règle l'affûtage (28/12/2026)", () => {
  // « Réduis le volume de 53 min/jour » la veille, à côté d'une fiche qui dit de suivre le plan.
  for (const l of ["fr", "en", "de", "es", "pt"] as const) for (const j of [1, 2, 9, 15, 21]) {
    const workouts = regulier(300, 60).map((s) => (s.date === AUJ3 ? { ...s, tss: 600 } : s));
    assert.ok(computeLoad(workouts, AUJ3).tsb + j * 1.2 < 10, "prémisse : la fraîcheur prévue est basse");
    const html = renderToStaticMarkup(h(LanguageProvider, { initialLang: l, dict: T[l] } as never, h(TaperingWidget, { workouts, raceDate: j3(-j), aujourdhui: AUJ3 })));
    assert.ok(html.includes((T[l] as Record<string, string>)["tap.predicted"]), `${l} J-${j} : le bloc d'affûtage a disparu`);
    assert.doesNotMatch(html, /min\/|tap\.reduce/, `${l} J-${j} : des minutes à retirer`);
  }
});

console.log(`\n${passed} test(s) passé(s), ${fails.length} échec(s)`);
if (fails.length) process.exit(1);
