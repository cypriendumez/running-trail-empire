/**
 * LES PRÉDICTIONS DE CHRONO ET LA VMA « SÉANCES » — modèle de Daniels & Gilbert (02/10/2026).
 *
 * Défaut signalé : les prédictions étaient fausses. Un tableau de bord réel
 * annonçait VMA 21,4 km/h, 5 km 14'55, 10 km 31'09, semi 1h11, marathon 2h37 — pour un
 * record de semi à 1h15. Deux causes : un barème de % de VMA en MARCHES (23,7 km divisés
 * par 0,79 au lieu de ~0,82, d'où 21,4) et une pente de barème qui gonflait les courtes
 * distances. Le modèle VDOT, validé ici contre les tables publiées, remplace le barème.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { vdotDe, tempsPourVdot, vdotDeVma, vmaDeVdot, facteurSocle, preparationLongue, PENALITE_SOCLE_MARATHON } from "../src/lib/running/vdot";
import { vmaFromEffort, predictRaceSec, racePredictions, dureeEnConditionsNeutres, meilleurEffort } from "../src/lib/running/fitness";
import { socleDesSeances } from "../src/lib/dashboard/forme";
import { vmaAffichee } from "../src/lib/dashboard/vmaAffichee";

let ok = 0, ko = 0;
function test(nom: string, f: () => void) {
  try { f(); ok++; console.log(`  ✓ ${nom}`); } catch (e) { ko++; console.error(`  ✗ ${nom}\n    ${(e as Error).message}`); }
}
const code = (f: string) => readFileSync(f, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
const hms = (h: number, m: number, s: number) => h * 3600 + m * 60 + s;

console.log("\nMODÈLE — fidèle aux tables publiées de Daniels");
test("VDOT 50 et 60 : 5 km, 10 km, semi et marathon à 0,1 % des tables (≤ 11 s sur 3h10)", () => {
  const TABLES: [number, number[]][] = [
    [50, [hms(0, 19, 57), hms(0, 41, 21), hms(1, 31, 35), hms(3, 10, 49)]],
    [60, [hms(0, 17, 3), hms(0, 35, 22), hms(1, 18, 9), hms(2, 43, 25)]],
  ];
  for (const [vdot, temps] of TABLES) {
    [5, 10, 21.0975, 42.195].forEach((km, i) => {
      const t = tempsPourVdot(vdot, km);
      // Les tables publiées arrondissent leurs propres calculs : la tolérance est relative.
      assert.ok(Math.abs(t - temps[i]) <= Math.max(5, temps[i] * 0.001), `VDOT ${vdot}, ${km} km : ${Math.round(t)} s au lieu de ${temps[i]} s`);
    });
  }
});

test("VDOT ↔ performance et VDOT ↔ VMA : allers-retours exacts", () => {
  for (const vdot of [35, 50, 63, 75]) {
    for (const km of [3, 10, 42.195]) assert.ok(Math.abs(vdotDe(km, tempsPourVdot(vdot, km))! - vdot) < 0.01);
    assert.ok(Math.abs(vdotDeVma(vmaDeVdot(vdot)!)! - vdot) < 0.01);
  }
});

test("hors du domaine du modèle : rien plutôt qu'un chiffre faux", () => {
  assert.equal(vdotDe(0.4, 75), null, "un 400 m (75 s) est anaérobie : hors modèle");
  assert.equal(vdotDe(10, 0), null);
  assert.equal(vdotDe(10, 60), null, "600 km/h");
  assert.equal(vdotDe(Number.NaN, 1800), null);
  assert.equal(tempsPourVdot(0, 10), 0);
  assert.equal(tempsPourVdot(50, -1), 0);
  assert.equal(predictRaceSec(0, 10), 0);
  assert.equal(vmaDeVdot(-3), null);
});

console.log("\nLE CAS RÉEL — 02/10/2026");
test("23,7 km à 3'45/km par 27 °C : VMA 20,1 km/h, plus 21,4", () => {
  const sec = dureeEnConditionsNeutres(5345, 23.717, 27.4, 1);
  assert.equal(vmaFromEffort(23.717, sec), 20.1);
  const best = meilleurEffort([{ date: new Date().toISOString().slice(0, 10), distance_km: 23.717, duration_seconds: 5345, avg_hr: 181, weather_temp_c: 27.4, type: "easy" }], 207);
  assert.equal(best?.vma, 20.1);
});

test("son record de semi (1h15) se relit à 19,9 km/h et se reprédit à 1h15", () => {
  const vma = vmaFromEffort(21.0975, hms(1, 15, 0))!;
  assert.equal(vma, 19.9);
  assert.ok(Math.abs(predictRaceSec(vma, 21.0975) - hms(1, 15, 0)) <= 25);
});

test("plus de 5 km en 14'55 : les courtes distances restent cohérentes avec le semi", () => {
  const [cinq, dix, semi] = racePredictions(20.1).map((p) => p.time);
  assert.equal(cinq, "16:11");
  assert.equal(dix, "33:36");
  assert.equal(semi, "1h14");
  // Rapport d'allure 5 km / semi : ~1,087 chez Daniels — l'ancien barème donnait 1,13.
  const r = (predictRaceSec(20.1, 21.0975) / 21.0975) / (predictRaceSec(20.1, 5) / 5);
  assert.ok(r > 1.06 && r < 1.10, `rapport ${r.toFixed(3)}`);
});

test("le marathon tient compte du socle réel : 2h40 pour 26 km de sortie longue et 84 km/sem", () => {
  const avec = racePredictions(20.1, { sortieLongueKm: 25.9, volumeHebdoKm: 84 })[3].time;
  const sans = racePredictions(20.1)[3].time;
  assert.equal(avec, "2h40");
  assert.equal(sans, "2h44");
});

console.log("\nCONTINUITÉ — plus de marches d'escalier");
test("même allure, 500 m de plus : la VMA lue évolue sans marche d'escalier", () => {
  // Sans arrondi : on mesure le modèle, pas l'affichage au dixième.
  const lue = (d: number, kmh: number) => vmaDeVdot(vdotDe(d, (d / kmh) * 3600)!)!;
  for (const kmh of [12, 15, 17]) {
    for (let d = 3; d <= 40; d += 0.5) {
      const a = lue(d, kmh), b = lue(d + 0.5, kmh);
      // La courbe est plus pentue sur les efforts courts (physiologie), jamais en saut.
      assert.ok((b - a) / a <= 0.015, `${d} → ${d + 0.5} km à ${kmh} km/h : ${a.toFixed(2)} → ${b.toFixed(2)}`);
      assert.ok(b >= a, "courir plus longtemps à la même allure ne peut pas révéler une VMA plus basse");
    }
    // Aux anciennes marches (11, 22, 30 km), l'ancien barème sautait de 5 à 8 %.
    for (const d of [10.9, 21.9, 29.9]) {
      const saut = (lue(d + 0.6, kmh) - lue(d, kmh)) / lue(d, kmh);
      assert.ok(saut < 0.006, `${d} km → ${d + 0.6} km à ${kmh} km/h : +${(saut * 100).toFixed(2)} %`);
    }
  }
});

test("une distance plus longue se court toujours plus lentement", () => {
  let prec = Infinity;
  for (let km = 3; km <= 42.2; km += 0.7) {
    const v = km / predictRaceSec(18, km);
    assert.ok(v < prec, `${km} km plus rapide que la distance précédente`);
    prec = v;
  }
});

console.log("\nSOCLE D'ENDURANCE");
test("le socle ne touche que ce qui dépasse le semi, et plafonne à 6 % sur marathon", () => {
  for (const km of [5, 10, 21.0975]) assert.equal(facteurSocle(km, null), 1);
  assert.equal(facteurSocle(42.195, null), 1 + PENALITE_SOCLE_MARATHON);
  assert.equal(facteurSocle(42.195, { sortieLongueKm: 35, volumeHebdoKm: 110 }), 1);
  assert.ok(facteurSocle(30, null) > 1 && facteurSocle(30, null) < facteurSocle(42.195, null));
});

test("un nombre seul est la plus longue sortie (forme historique de l'argument)", () => {
  assert.equal(predictRaceSec(20, 42.195, 32), predictRaceSec(20, 42.195, { sortieLongueKm: 32 }));
  assert.notEqual(predictRaceSec(20, 42.195, 32), predictRaceSec(20, 42.195, { volumeHebdoKm: 32 }));
});

test("le maillon faible décide : un gros volume ne remplace pas la sortie longue", () => {
  assert.equal(preparationLongue({ sortieLongueKm: 21, volumeHebdoKm: 140 }), 0);
  assert.equal(preparationLongue({ sortieLongueKm: 32, volumeHebdoKm: 40 }), 0);
  assert.equal(preparationLongue({ sortieLongueKm: 32 }), 1);
  assert.equal(preparationLongue(null), 0, "rien de connu : on ne suppose rien de favorable");
});

test("le socle se lit dans les séances : plus longue course de 6 semaines, vélo exclu", () => {
  const j = (n: number) => new Date(Date.now() - n * 864e5).toISOString().slice(0, 10);
  const seances = [
    { date: j(2), sport: "Run", distance_km: 25.9 },
    { date: j(3), sport: "Ride", distance_km: 80 },
    { date: j(60), sport: "Run", distance_km: 33 },
    ...Array.from({ length: 30 }, (_, i) => ({ date: j(i * 2 + 1), sport: "Run", distance_km: 12 })),
  ];
  const s = socleDesSeances(seances as never);
  assert.equal(s.sortieLongueKm, 25.9);
  assert.ok((s.volumeHebdoKm ?? 0) > 0);
});

console.log("\nBRANCHEMENTS — le même socle partout où un marathon est prédit");
test("tableau de bord, score de forme et nutrition du coach lisent le socle réel", () => {
  // Le socle se lit sur le jour civil de l'athlète (`jour`, fourni par le serveur) depuis le 30/10/2026.
  assert.match(code("src/components/dashboard/BentoDashboard.tsx"), /racePredictions\(currentVma, socleDesSeances\(workouts, jour, seancesChronos, volumeLu\)\)/);
  assert.match(code("src/lib/dashboard/forme.ts"), /raceProjection\(currentVma, raceKm, objectif\.targetSeconds, null, null, \{ sortieLongueKm: longest \|\| null, volumeHebdoKm: cibleVolumeKm \}\)/);
  const f = code("src/lib/running/fitness.ts");
  assert.doesNotMatch(f, /function pctVmaBrut|return 0\.83;|return 0\.79;/, "le barème en escalier est revenu");
  assert.match(f, /const s = socleDe\(socle\);\s*const modele = tempsPourVdot\(vdot, distanceKm\) \* facteurSocle\(distanceKm, s\);/);
});

test("une prédiction n'est jamais plus lente qu'un chrono déjà couru sur la distance (marathon, 09/11/2026)", () => {
  // Cas réel, J+15 : marathon couru (42,47 km au GPS), carte 2 min plus lente. La VMA venait de ce
  // marathon, puis le socle (volume démontré < 100 km/sem) rallongeait le marathon au retour.
  const AUJ = "2026-11-09";
  const seances = [
    { date: "2026-10-25", sport: "Run", distance_km: 42.47, duration_seconds: 2 * 3600 + 41 * 60 + 30 },
    { date: "2026-10-24", sport: "Run", distance_km: 5.3, duration_seconds: 29 * 60 },
    { date: "2026-10-22", sport: "Run", distance_km: 10.2, duration_seconds: 44 * 60 },
    // Un 4 km très rapide : ce n'est PAS un 5 km, il ne doit pas borner la prédiction du 5 km.
    { date: "2026-10-20", sport: "Run", distance_km: 4.0, duration_seconds: 12 * 60 + 50 },
    { date: "2026-10-12", sport: "Run", distance_km: 30, duration_seconds: 2 * 3600 + 10 * 60 },
    // Six semaines autour de 60 km : un volume démontré sous 100 km/sem, d'où la pénalité de socle.
    ...["2026-09-14", "2026-09-21", "2026-09-28", "2026-10-05", "2026-10-15", "2026-10-19"].flatMap((d) => [
      { date: d, sport: "Run", distance_km: 25, duration_seconds: 2 * 3600 },
      { date: d, sport: "Run", distance_km: 15, duration_seconds: 70 * 60 },
      { date: d, sport: "Run", distance_km: 15, duration_seconds: 70 * 60 },
    ]),
  ];
  const socle = socleDesSeances(seances, AUJ);
  const vma = vmaFromEffort(42.47, 2 * 3600 + 41 * 60 + 30)!;
  const sansBorne = predictRaceSec(vma, 42.195, { ...socle, realises: null });
  const avecBorne = predictRaceSec(vma, 42.195, socle);
  // Le temps officiel, tel quel : à ±2 % c'est le GPS qui diffère, pas la course.
  const couru = 2 * 3600 + 41 * 60 + 30;
  assert.ok(sansBorne > couru, `prémisse : sans borne, le modèle rend ${Math.round(sansBorne)} s, plus lent que les ${Math.round(couru)} s courues`);
  assert.ok(Math.abs(avecBorne - couru) < 1, `marathon prédit ${Math.round(avecBorne)} s, plus lent que le chrono couru (${Math.round(couru)} s)`);
  // La borne ne ralentit ni n'accélère les autres distances : un footing de 10,2 km en 44 min ne
  // tire pas le 10 km vers le bas, et le 5 km reste celui du modèle.
  assert.equal(predictRaceSec(vma, 10, socle), predictRaceSec(vma, 10, { ...socle, realises: null }));
  assert.equal(predictRaceSec(vma, 5, socle), predictRaceSec(vma, 5, { ...socle, realises: null }));
  // La borne suit la fenêtre de la VMA (JOURS_VMA = 120 j), pas les 42 jours du socle : audit du
  // 07/12/2026, J+43 du marathon, VMA « d'après ta séance du 25 octobre » et marathon prédit 2h49.
  // Il a continué de courir (footings chaque semaine) : sans eux ce serait une COUPURE, dont la règle est
  // autre depuis le 21/12/2026 (test suivant).
  for (let j = 7; j < 125; j += 7) seances.push({ date: new Date(Date.parse("2026-10-25T12:00:00Z") + j * 86400000).toISOString().slice(0, 10), sport: "Run", distance_km: 8, duration_seconds: 44 * 60 });
  const j43 = socleDesSeances(seances, "2026-12-07");
  assert.ok(j43.realises?.some((r) => Math.abs(r.km - 42.47) < 0.01), "à J+43, le marathon qui fonde la VMA ne borne plus la prédiction");
  assert.ok(Math.abs(predictRaceSec(vma, 42.195, j43) - couru) < 1, "à J+43, le marathon est de nouveau prédit plus lent que couru");
  assert.equal(j43.sortieLongueKm, 8, "le socle, lui, reste sur 6 semaines : aucune sortie longue depuis le 25/10");
  // Bornes alignées sur `meilleurEffort` : J+119 borne encore, J+120 ne borne plus.
  assert.equal(socleDesSeances(seances, "2027-02-21").realises?.some((r) => r.km > 42) ?? false, true, "à J+119, le marathon fonde encore la VMA");
  assert.equal(socleDesSeances(seances, "2027-02-22").realises?.some((r) => r.km > 42) ?? false, false, "à J+120, il ne la fonde plus");
  // Les séances de 120 jours fournies à part (le tableau de bord n'en lit que 40) priment.
  const quarante = seances.filter((s) => s.date >= "2026-10-26");
  assert.equal(socleDesSeances(quarante, "2026-12-07").realises?.some((r) => r.km > 42) ?? false, false, "prémisse : le marathon hors des 40 séances");
  assert.ok(socleDesSeances(quarante, "2026-12-07", seances).realises?.some((r) => r.km > 42), "les séances de la VMA ne servent pas de chronos");
  // Les deux écrans de la carte passent ces séances (la lecture des 40 dernières n'y suffit pas).
  assert.match(code("src/components/dashboard/BentoDashboard.tsx"), /racePredictions\(currentVma, socleDesSeances\(workouts, jour, seancesChronos, volumeLu\)\)/);
  assert.match(code("src/app/dashboard/page.tsx"), /seancesChronos=\{seancesVmaRes\.error \? null : \(seancesVmaRes\.data/);
  assert.equal((code("src/lib/indicateurs/fiches.ts").match(/socleDesSeances\(d\.seances, d\.aujourdhui, d\.seancesChronos, volumeLuDe\(d\)\)/g) ?? []).length, 2);
  assert.match(code("src/lib/indicateurs/donnees.ts"), /seancesChronos: seancesVma\.error \? null : \(seancesVma\.data/);
  // Hors de la fenêtre de la VMA (120 jours), le chrono ne borne plus rien.
  assert.equal(socleDesSeances(seances, "2027-02-25").realises?.some((r) => r.km > 9) ?? false, false, "un marathon vieux de quatre mois borne encore la prédiction");
});

console.log("\nAPRÈS UNE COUPURE — les chronos d'avant portent la même baisse que la VMA (règle du 21 décembre)");
// Coureur INVENTÉ : semi puis marathon courus, 16 jours sans courir, reprise. La VMA portait −7 %, les chronos
// non : le semi était prédit plus vite au kilomètre que le 10 km, puis sautait le jour de ses 120 jours.
const coureur = (dernierAvant = "2026-04-17", reprise: string | null = "2026-05-04") => {
  const jours = (de: string, a: string, pas: number) => { const r: string[] = []; for (let t = Date.parse(`${de}T12:00:00Z`); t <= Date.parse(`${a}T12:00:00Z`); t += pas * 86400000) r.push(new Date(t).toISOString().slice(0, 10)); return r; };
  const footing = (date: string) => ({ date, sport: "Run", distance_km: 10, duration_seconds: 3000 });
  return [
    ...jours("2026-01-24", dernierAvant, 4).map(footing), footing(dernierAvant),
    { date: "2026-01-26", sport: "Run", distance_km: 21.2, duration_seconds: 4800 },
    { date: "2026-03-29", sport: "Run", distance_km: 42.4, duration_seconds: 9900 },
    ...(reprise ? jours(reprise, "2026-07-25", 3).map(footing) : []),
  ];
};
// Rien n'est daté après le jour simulé.
const socleAu = (s: ReturnType<typeof coureur>, jour: string) => socleDesSeances(s.filter((w) => w.date <= jour), jour);
const allures = (vma: number, socle: ReturnType<typeof socleAu>) => [5, 10, 21.0975, 42.195].map((km) => predictRaceSec(vma, km, socle) / km);
const marathonDe = (s: ReturnType<typeof socleAu>) => s.realises?.find((r) => r.km > 42)?.sec ?? null;

test("l'allure prédite ralentit toujours avec la distance, et le semi ne saute pas au 120e jour", () => {
  const avant = allures(17.7, socleAu(coureur(), "2026-05-25"));
  for (let i = 1; i < 4; i++) assert.ok(avant[i] > avant[i - 1], `allures prédites ${avant.map(Math.round).join(" / ")} s/km : plus vite sur plus long`);
  const apres = allures(17.7, socleAu(coureur(), "2026-05-26"));
  assert.ok(Math.abs(apres[2] - avant[2]) < 2, `le semi saute de ${Math.round(avant[2])} à ${Math.round(apres[2])} s/km en un jour`);
  assert.ok(Math.abs(marathonDe(socleAu(coureur(), "2026-05-25"))! - 9900 / 0.93) < 1, "le marathon d'avant la coupure ne porte pas la baisse de 7 %");
});

test("sans coupure, et pour un chrono couru depuis la reprise, le temps couru reste tel quel", () => {
  assert.equal(marathonDe(socleAu(coureur("2026-04-30"), "2026-05-25")), 9900, "un chrono est baissé sans coupure");
  const dix = { date: "2026-05-23", sport: "Run", distance_km: 10.02, duration_seconds: 2100 };
  const s = socleAu([...coureur(), dix], "2026-05-25");
  assert.equal(predictRaceSec(17.7, 10, s), 2100, "un 10 km couru après la reprise ne borne plus la prédiction");
  // La reprise elle-même (premier jour) est d'APRÈS, la dernière sortie avant l'arrêt est d'AVANT.
  const bord = socleAu([...coureur(), { date: "2026-04-17", sport: "Run", distance_km: 5, duration_seconds: 1200 }, { date: "2026-05-04", sport: "Run", distance_km: 5.5, duration_seconds: 1300 }], "2026-05-25");
  assert.ok(Math.abs(bord.realises!.find((r) => r.km === 5)!.sec - 1200 / 0.93) < 0.01, "la dernière sortie d'avant la coupure échappe à la baisse");
  assert.equal(bord.realises!.find((r) => r.km === 5.5)!.sec, 1300, "la première sortie de la reprise est baissée");
});

test("la forme d'avant ne s'estime plus (arrêt en cours, plus de 21 jours, autre bloc) : le chrono ne borne rien", () => {
  // 21 jours sans courir : encore estimable, comme la VMA ; 22 : plus.
  assert.ok(marathonDe(socleAu(coureur("2026-04-17", "2026-05-09"), "2026-05-25")) != null, "21 jours d'arrêt : le chrono devrait encore compter");
  assert.equal(marathonDe(socleAu(coureur("2026-04-17", "2026-05-10"), "2026-05-25")), null, "22 jours d'arrêt : le chrono borne encore");
  assert.equal(marathonDe(socleAu(coureur("2026-04-17", null), "2026-05-05")), null, "pas encore repris : le chrono borne encore");
  // Une coupure plus ancienne sépare le semi de janvier du bloc qui précède la dernière.
  const trou = coureur().filter((w) => !(w.date > "2026-01-27" && w.date < "2026-02-22"));
  const s = socleAu(trou, "2026-05-25");
  assert.equal(s.realises!.some((r) => r.km > 21 && r.km < 22), false, "un chrono d'avant une coupure plus ancienne borne encore");
  assert.ok(marathonDe(s) != null, "prémisse : le marathon, lui, est dans le bloc");
});

test("la VMA et les chronos lisent la MÊME règle de coupure", () => {
  const src = code("src/lib/dashboard/vmaAffichee.ts");
  assert.equal((src.match(/blocAvantCoupure\(/g) ?? []).length, 2, "une des deux n'appelle plus la règle commune");
  const v = vmaAffichee({ seances: coureur().filter((w) => w.date <= "2026-05-25").map((w) => ({ ...w, avg_hr: w.duration_seconds === 3000 ? 140 : 185 })), baseline: null, profil: null, fcMax: 200, maintenant: Date.parse("2026-05-25T12:00:00Z") });
  assert.equal(v.source?.type, "avantReprise", "prémisse : la VMA vient de l'effort d'avant la coupure");
  const a = allures(v.vma, socleAu(coureur(), "2026-05-25"));
  for (let i = 1; i < 4; i++) assert.ok(a[i] > a[i - 1], `VMA ${v.vma} : allures ${a.map(Math.round).join(" / ")} s/km`);
});

console.log(`\n${ok} test(s) de prédiction passé(s), ${ko} échec(s)`);
if (ko) process.exit(1);
