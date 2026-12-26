/**
 * CHAQUE GABARIT DU PLAN, TEL QUE LA MONTRE LE REÇOIT (audit du 17/12/2026).
 *
 * Le texte du plan est canonique en français et `src/lib/watch/intervals.ts` le relit pour
 * construire la séance envoyée à intervals.icu, puis à Garmin ou Coros. Une simulation sur
 * faux réseau, à partir des gabarits RÉELS (`QUALITE_T`, `PLAN_T`, `DOUBLE_T`), a trouvé :
 *   · un jour à deux séances poussé sous un seul identifiant → seule la séance du soir restait ;
 *   · le jour de course envoyé comme un entraînement (footing de 15 min, « seuil » de 10 min) ;
 *   · 30/30 et pyramide envoyés en 10 min CONTINUES à l'allure VMA ;
 *   · « 2×(6×300 m) » réduit à 6 efforts, sans la récup entre blocs ;
 *   · le bloc à allure de course d'une sortie longue spécifique (et la fin d'une progressive) perdu ;
 *   · un corps en kilomètres sans durée envoyé en 15 min ;
 *   · « 13'11/km » lu 3'11/km, « 3h30 » lu comme une allure ;
 *   · le fartlek « à la sensation » envoyé à l'allure VMA (puis, première correction refusée
 *     par @HeadCoach, en Z5 de FC) : rien de structuré ne part, comme pour la grossesse ;
 *   · le seuil progressif envoyé uniforme à l'allure de départ.
 * Ce test fait passer chaque gabarit dans la conversion et compare la DURÉE du corps et le
 * NOMBRE D'EFFORTS reçus à ce que dit le texte.
 *
 *   npx tsx tests/montre-gabarits.test.ts
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { QUALITE_T } from "../src/lib/ai/qualityI18n";
import { PLAN_T } from "../src/lib/ai/planI18n";
import { DOUBLE_T } from "../src/lib/coach/doubleSessionsI18n";
import {
  buildWorkoutDescription, parsePaceSec, parseReps, pushIntervalsWorkout, supprimerIntervalsWorkout, idSeanceCoach, motifSansMontre,
} from "../src/lib/watch/intervals";
import { _figerJourCoupure } from "../src/lib/intervals/auth";

let passed = 0; const fails: string[] = [];
async function test(nom: string, fn: () => void | Promise<void>) {
  try { await fn(); passed++; console.log("  ✓ " + nom); }
  catch (e) { fails.push(`${nom} — ${(e as Error).message}`); console.log("  ✗ " + nom + "\n      " + (e as Error).message); }
}
/** Le source sans ses commentaires — sans couper les `://` des adresses. */
const codeNu = (p: string) => readFileSync(p, "utf8").replace(/\/\*[\s\S]*?\*\//g, "")
  .split("\n").map((l) => l.replace(/(^|[^:])\/\/.*$/, "$1")).join("\n");

const Q = QUALITE_T.fr, P = PLAN_T.fr, D = DOUBLE_T.fr;
const ECH = 20, RAC = 10;
const qualite = (corps: string) => P.qualiteDetail(ECH, corps, RAC, false, false, false);

type Etape = { ligne: string; sec: number | null; km: number | null; mtr: number | null; label: string; pace: boolean; hr: boolean };
/** Les étapes que la montre reçoit, avec leur durée (s) — `null` pour une distance. */
function etapes(description: string): Etape[] {
  return description.split("\n").filter((l) => l.startsWith("- ")).map((ligne) => {
    // « 80mtr » : des MÈTRES (syntaxe d'intervals.icu), jamais 80 minutes.
    const m = ligne.match(/^- (?:(\d+)(m|s)|(\d+(?:\.\d+)?)km|(\d+)mtr) (.*)$/);
    assert.ok(m, `étape illisible : ${ligne}`);
    const sec = m[1] ? Number(m[1]) * (m[2] === "m" ? 60 : 1) : null;
    return { ligne, sec, km: m[3] ? Number(m[3]) : null, mtr: m[4] ? Number(m[4]) : null, label: m[5], pace: /\bpace\b/.test(ligne), hr: /\bHR\b/.test(ligne) };
  });
}
/** Le CORPS : tout sauf l'échauffement et le retour au calme. */
const corps = (e: Etape[]) => e.filter((x) => !/Échauffement|Retour au calme/.test(x.label));
const efforts = (e: Etape[]) => corps(e).filter((x) => !/Récup/.test(x.label));
const somme = (e: Etape[]) => e.reduce((t, x) => t + (x.sec ?? NaN), 0);

function montre(titre: string, detail: string, type: string, vma: number | null = 17, marque: string | null = "Garmin") {
  const b = buildWorkoutDescription(titre, detail, type, null, vma, 15, 10, marque, null);
  return b ? etapes(b.description) : null;
}

async function main() {
  _figerJourCoupure("2026-12-17");

  console.log("\nQUALITÉ — chaque gabarit du menu, durée du corps et nombre d'efforts");
  // [nom, texte du corps, type, durée du corps attendue (s, lue dans le texte) | null, efforts attendus]
  // Les durées se calculent À LA MAIN depuis le texte : 400 m à 3'20/km = 80 s, etc.
  const cas: [string, string, string, number | null, number][] = [
    ["vmaCourte", Q.vmaCourte(10, "3'20"), "VMA Qualité", 10 * 80 + 9 * 45, 10],
    ["vmaMoyenne", Q.vmaMoyenne(7, "3'20"), "VMA Qualité", 7 * 100 + 6 * 60, 7],
    ["vmaLongue800", Q.vmaLongue800(5, "3'20"), "VMA Qualité", 5 * 160 + 4 * 90, 5],
    ["vmaLongue1000", Q.vmaLongue1000(4, "3'20"), "VMA Qualité", 4 * 200 + 3 * 120, 4],
    // Pyramide : récup = temps de l'effort qui précède, pas après le dernier.
    ["pyramide", Q.pyramide("3'20"), "VMA Qualité", (40 + 80 + 120 + 160 + 120 + 80 + 40) + (40 + 80 + 120 + 160 + 120 + 80), 7],
    ["trenteTrente", Q.trenteTrente(12, "3'20"), "VMA Qualité", 12 * 30 + 11 * 30, 12],
    // 2 blocs de 6 × 300 m (60 s), récup 45 s, 3 min entre les blocs.
    ["vmaDeuxBlocs", Q.vmaDeuxBlocs(6, "3'20"), "VMA Qualité", 12 * 60 + 10 * 45 + 180, 12],
    ["seuilFractionne", Q.seuilFractionne(3, 8, "4'10"), "Seuil Qualité", 3 * 480 + 2 * 120, 3],
    ["seuilLongSous", Q.seuilLongSous(15, "4'25"), "Seuil Qualité", 2 * 900 + 180, 2],
    ["seuilReference", Q.seuilReference(4, 8, "4'10"), "Seuil Qualité", 4 * 480 + 3 * 120, 4],
    ["seuilContinuSous", Q.seuilContinuSous(25, "4'25"), "Seuil Qualité", 1500, 1],
    // Over-under : 3 × 6 min = 3 cycles de (1 min + 1 min) par répétition → 18 étapes d'effort.
    ["overUnder", Q.overUnder(3, 6, "4'25", "4'10"), "Seuil Qualité", 3 * 360 + 2 * 180, 18],
    ["seuilProgressif", Q.seuilProgressif(24, "4'30", "4'10"), "Seuil Qualité", 1440, 4],
    ["tempoLongSous", Q.tempoLongSous(30, "4'25"), "Seuil Qualité", 1800, 1],
    ["spec1km", Q.spec1km("10 km", 5, "4'00"), "Spécifique Qualité", 5 * 240 + 4 * 90, 5],
    ["spec1500", Q.spec1500("10 km", 3, "4'00"), "Spécifique Qualité", 3 * 360 + 2 * 120, 3],
    ["spec2km", Q.spec2km("semi", 2, "4'20"), "Spécifique Qualité", 2 * 520 + 150, 2],
    ["spec3km", Q.spec3km("semi", "4'20"), "Spécifique Qualité", 2 * 780 + 180, 2],
    // Le texte ne dit pas la durée de la récup en descente : seul le nombre d'efforts compte.
    ["cotesCourtes", Q.cotesCourtes(10), "VMA Qualité", null, 10],
    ["cotesMoyennes", Q.cotesMoyennes(6), "VMA Qualité", null, 6],
    ["cotesLongues", Q.cotesLongues(4), "VMA Qualité", null, 4],
    ["cotesDescente", Q.cotesDescente(5), "VMA Qualité", null, 5],
    ["maraBloc20", Q.maraBloc20("4'45"), "Spécifique Qualité", 2 * 1200 + 240, 2],
    ["maraBloc15", Q.maraBloc15("4'45"), "Spécifique Qualité", 3 * 900 + 2 * 180, 3],
    ["maraFinish", Q.maraFinish("4'45"), "Spécifique Qualité", 1800, 1],
    ["maraBlocLong", Q.maraBlocLong("4'45"), "Spécifique Qualité", 2400, 1],
    ["maraSansAllure", Q.maraSansAllure, "Spécifique Qualité", 3 * 900 + 2 * 180, 3],
    // Double seuil (méthode norvégienne) : la séance du matin et celle du soir.
    ["seuilMatin (double)", D.seuilMatin(4, "4'20"), "Seuil Qualité Matin", 4 * 360 + 3 * 60, 4],
    ["seuilSoir (double)", D.seuilSoir(5, "4'15"), "Seuil Qualité Soir", 5 * 255 + 4 * 60, 5],
  ];
  // Couverture : tout gabarit ajouté au menu de qualité doit entrer dans ce tableau.
  await test("le tableau couvre TOUS les gabarits de QUALITE_T.fr", () => {
    const vus = new Set(cas.map((c) => c[0]));
    const manquants = Object.keys(Q).filter((k) => !["objectif", "specSansAllure", "fartlek"].includes(k) && !vus.has(k));
    assert.deepEqual(manquants, [], `gabarits non vérifiés : ${manquants.join(", ")}`);
  });
  for (const [nom, texte, type, attendu, nEfforts] of cas) {
    await test(`${nom} : ${nEfforts} effort(s)${attendu ? `, corps ${Math.round(attendu / 6) / 10} min` : ""}`, () => {
      const e = montre("Séance", qualite(texte), type);
      assert.ok(e, "aucune séance envoyée");
      assert.equal(e[0].sec, ECH * 60, `échauffement : ${e[0].ligne}`);
      assert.equal(e[e.length - 1].sec, RAC * 60, `retour au calme : ${e[e.length - 1].ligne}`);
      assert.equal(efforts(e).length, nEfforts, `efforts reçus :\n${corps(e).map((x) => x.ligne).join("\n")}`);
      if (attendu !== null) assert.equal(somme(corps(e)), attendu, `corps reçu :\n${corps(e).map((x) => x.ligne).join("\n")}`);
    });
  }

  await test("30/30 et pyramide : plus jamais un bloc continu à l'allure VMA", () => {
    for (const t of [Q.trenteTrente(12, "3'20"), Q.pyramide("3'20")]) {
      const e = montre("Séance VMA", qualite(t), "VMA Qualité")!;
      assert.ok(!corps(e).some((x) => /\bVMA$/.test(x.label)), `bloc continu VMA :\n${e.map((x) => x.ligne).join("\n")}`);
      assert.ok(efforts(e).every((x) => (x.sec ?? 0) <= 160), "un effort plus long que le plus long de la série");
    }
  });
  await test("une VMA dont les fractions sont illisibles ne part PAS (ni allure VMA, ni Z5 continue), motif lisible", () => {
    const d = qualite("VMA libre : enchaîne des fractions courtes à ~3'20/km");
    for (const marque of ["Garmin", "Coros"]) assert.equal(montre("Séance VMA", d, "VMA Qualité", 17, marque), null, `${marque} : séance inventée`);
    assert.equal(motifSansMontre("Séance VMA", d, "VMA Qualité"), "fractions illisibles");
    // …mais un format LU ne passe pas pour illisible.
    assert.equal(motifSansMontre("Séance VMA", qualite(Q.vmaCourte(10, "3'20")), "VMA Qualité"), null);
  });
  await test("aucun gabarit ne porte une étape CONTINUE de 5 min ou plus en Z5", () => {
    for (const [nom, texte, type] of cas) for (const marque of ["Garmin", "Coros"]) {
      const e = montre("Séance", qualite(texte), type, 17, marque) ?? [];
      const z5 = e.filter((x) => /\bZ5 HR\b/.test(x.ligne) && (x.sec ?? 0) >= 300);
      assert.deepEqual(z5.map((x) => x.ligne), [], `${nom} (${marque})`);
    }
  });
  await test("blocs « 2×(6×300 m) » : la récup ENTRE les blocs vaut 3 min, une seule fois", () => {
    const e = montre("Séance VMA", qualite(Q.vmaDeuxBlocs(6, "3'20")), "VMA Qualité")!;
    const entre = corps(e).filter((x) => /entre blocs/.test(x.label));
    assert.equal(entre.length, 1);
    assert.equal(entre[0].sec, 180);
  });
  await test("fartlek « à la sensation » : aucune cible (ni allure, ni Z5) — rien de structuré ne part", () => {
    // Le texte est lu (8 × 1 min / 1 min) : c'est un CHOIX de ne rien envoyer, pas un échec de lecture.
    const r = parseReps(Q.fartlek(8), null)!;
    assert.deepEqual([r.reps, r.workSec, r.recSec, r.paceSec], [8, 60, 60, null]);
    for (const marque of ["Garmin", "Coros", null]) {
      const b = buildWorkoutDescription("Séance VMA", qualite(Q.fartlek(8)), "VMA Qualité", null, 17, 15, 10, marque, null);
      assert.ok(!/\bpace\b|Z5 HR/.test(b?.description ?? ""), `${marque} : cible envoyée :\n${b?.description}`);
      assert.equal(b, null);
    }
    assert.equal(motifSansMontre("Séance VMA", qualite(Q.fartlek(8)), "VMA Qualité"), "sensation");
  });
  await test("seuil progressif : 4 paliers, de 4'30 à 4'10/km, chacun plus rapide que le précédent", () => {
    const e = montre("Séance au seuil", qualite(Q.seuilProgressif(24, "4'30", "4'10")), "Seuil Qualité")!;
    const centres = efforts(e).map((x) => {
      const m = x.ligne.match(/(\d+):(\d{2})-(\d+):(\d{2}) pace/)!;
      return (Number(m[1]) * 60 + Number(m[2]) + Number(m[3]) * 60 + Number(m[4])) / 2;
    });
    assert.deepEqual([centres[0], centres[centres.length - 1]], [270, 250]);
    for (let i = 1; i < centres.length; i++) assert.ok(centres[i] < centres[i - 1], `palier ${i + 1} pas plus rapide`);
  });

  console.log("\nSORTIES LONGUES ET FOOTINGS");
  await test("sortie longue spécifique : 86 min en endurance PUIS 4 km à 4'50/km (≈ 19 min)", () => {
    const e = montre(P.longSpecTitre, P.longSpecDetail(15, P.kmEtTemps("14", "1h26"), " (~6'10/km)", "4", "4'50", 10, ""), "Sortie longue Long Spécifique")!;
    const c = corps(e);
    assert.equal(c.length, 2, `corps :\n${c.map((x) => x.ligne).join("\n")}`);
    assert.equal(c[0].sec, 86 * 60);
    assert.match(c[0].ligne, /6:02-6:18 pace/, "l'endurance garde SON allure, pas celle du bloc");
    assert.match(c[1].ligne, /4:45-4:55 pace Allure spécifique/);
    assert.ok(Math.abs((c[1].sec ?? 0) - 4 * 290) <= 30, `bloc spécifique : ${c[1].ligne}`);
  });
  await test("sortie longue spécifique SANS allure d'endurance : les 14 km ne partent pas à 4'50/km", () => {
    // La seule allure du texte est alors celle du bloc : elle devenait la cible de toute la sortie.
    const e = montre(P.longSpecTitre, P.longSpecDetail(15, P.kmEtTemps("14", null), "", "4", "4'50", 10, ""), "Sortie longue Long Spécifique", null)!;
    const c = corps(e);
    assert.ok(!/4:4\d-4:5\d pace/.test(c[0].ligne), `endurance à l'allure du bloc : ${c[0].ligne}`);
    assert.equal(c[0].km, 14, `endurance : ${c[0].ligne}`);
    assert.match(c[1].ligne, /4:45-4:55 pace Allure spécifique/);
  });
  await test("sortie longue progressive : les 5 derniers km à 5'50/km, retirés de l'endurance", () => {
    const e = montre(P.longProgTitre, P.longProgDetail(15, P.kmEtTemps("15", "1h33"), " (~6'10/km)", "5", "5'50", 10, ""), "Sortie longue Long Progressif")!;
    const c = corps(e);
    assert.equal(c.length, 2, `corps :\n${c.map((x) => x.ligne).join("\n")}`);
    assert.match(c[1].ligne, /5:45-5:55 pace Fin accélérée/);
    // 10 km à 6'10 + 5 km à 5'50 = 90,8 min ; à la minute près.
    assert.ok(Math.abs(somme(c) - (10 * 370 + 5 * 350)) <= 60, `corps de ${somme(c) / 60} min`);
  });
  await test("progressive « d'un cran » (sans allure écrite) : la fin existe quand même", () => {
    const e = montre(P.longProgTitre, P.longProgDetail(15, P.kmEtTemps("15", "1h33"), " (~6'10/km)", "5", null, 10, ""), "Sortie longue Long Progressif")!;
    assert.ok(corps(e).some((x) => /Fin accélérée/.test(x.label)), e.map((x) => x.ligne).join("\n"));
  });
  await test("corps en km SANS durée ni allure connue : la distance part, pas 15 min", () => {
    for (const [t, d, ty, km] of [
      [P.longTitre, P.longDetail(15, P.kmEtTemps("16", null), "", 10, ""), "Sortie longue Long Z2", 16],
      [P.enduranceTitre, P.enduranceDetail(15, P.kmEtTemps("8", null), "", 10, "", false, ""), "Endurance Z2", 8],
    ] as [string, string, string, number][]) {
      const c = corps(montre(t, d, ty, null)!);
      assert.equal(c.length, 1);
      assert.equal(c[0].km, km, `corps : ${c[0].ligne}`);
    }
  });
  await test("footing d'un coureur lent (13'11/km, Coros) : l'allure reste 13'11", () => {
    const e = montre(P.enduranceTitre, P.enduranceDetail(10, P.kmEtTemps("4", "53 min"), " (~13'11/km)", 5, "", false, ""), "Endurance Z2", 6.5, "Coros")!;
    assert.match(corps(e)[0].ligne, /^- 53m 13:03-13:19 pace/);
  });
  await test("footing et récupération gardent leur durée de texte", () => {
    const f = montre(P.enduranceTitre, P.enduranceDetail(15, P.kmEtTemps("8", "49 min"), " (~6'10/km)", 10, "", false, ""), "Endurance Z2")!;
    assert.equal(somme(corps(f)), 49 * 60);
    const r = montre("Récupération", P.recupDetail(15, 10, 25), "Récup Récup Z1")!;
    assert.equal(somme(corps(r)), 25 * 60);
    const mc = montre("Marche/course", P.mcAlternance(8, 1, 2), "Marche/course")!;
    assert.equal(mc.filter((x) => /Course \d/.test(x.label)).length, 8);
  });

  console.log("\nJOUR DE COURSE");
  await test("le jour de course n'envoie AUCUN entraînement (A, B, C, effort contrôlé)", () => {
    for (const [t, d, ty] of [
      [P.courseTitre("Marathon de Paris"), P.courseDetail("4'58"), "Course Course 42.2 km"],
      [P.courseTitre(null), P.courseDetailControle, "Course Course Objectif"],
      [P.courseSecondaireTitre("10 km de Lyon", "B"), P.courseBDetail, "Course Course 10 km"],
      [P.courseSecondaireTitre("10 km de Lyon", "B"), P.courseBDetailControle, "Course Course 10 km"],
      [P.courseSecondaireTitre("Trail du coin", "C"), P.courseCDetail, "Course Course"],
      [P.courseSecondaireTitre("Trail du coin", "C"), P.courseCDetailControle, "Course Course"],
    ] as [string, string, string][]) assert.equal(montre(t, d, ty), null, `${t} envoyé comme un entraînement`);
  });
  await test("…mais la veille de course et la marche/course, qui contiennent « course », partent", () => {
    assert.ok(montre(P.veilleTitre, P.veilleDetail, "Récup Récup Veille de course"));
    assert.ok(montre(P.avantVeilleTitre, P.avantVeilleDetail, "Récup Récup Affûtage"));
    assert.ok(montre("Marche/course", P.mcContinu(20), "Marche/course"));
  });

  await test("veille de course : 20 min au total comme le texte (plus 15 + 10 + 10), les 3 lignes droites de 80 m à la fin", () => {
    // Défaut du 17/12/2026 : la veille partait en 35 min (échauffement et retour au calme du
    // profil ajoutés autour d'un « corps » de 10 min), et sans ses lignes droites.
    for (const marque of ["Garmin", "Coros"]) {
      const e = montre(P.veilleTitre, P.veilleDetail, "Récup Récup Veille de course", 17, marque)!;
      const lignes = e.filter((x) => /Ligne droite/.test(x.label));
      assert.equal(lignes.length, 3, `${marque} : lignes droites reçues :\n${e.map((x) => x.ligne).join("\n")}`);
      assert.ok(lignes.every((x) => x.mtr === 80 && /^- 80mtr /.test(x.ligne) && !x.pace && !x.hr), `${marque} : une ligne droite n'est pas de 80 m sans cible inventée`);
      // Le temps chronométré (footing + trots) + ~20 s par ligne droite = 20 min, à la minute près.
      const total = somme(e.filter((x) => x.sec !== null)) + 3 * 20;
      assert.ok(Math.abs(total - 20 * 60) <= 60, `${marque} : séance de ${total / 60} min au lieu de 20 :\n${e.map((x) => x.ligne).join("\n")}`);
      assert.ok(!e.some((x) => /Échauffement|Retour au calme/.test(x.label)), `${marque} : échauffement ajouté à un footing de 20 min`);
      assert.ok(/Footing/.test(e[0].label) && /Ligne droite|Trot/.test(e[e.length - 1].label), `${marque} : les lignes droites ne sont pas à la fin`);
    }
    // Sans lignes droites (effort maximal interdit) : 20 min, d'un seul bloc, en Z1.
    const sans = montre(P.veilleTitre, P.veilleDetailSansLignes, "Récup Récup Veille de course")!;
    assert.deepEqual(sans.map((x) => [x.sec, x.hr]), [[20 * 60, true]], sans.map((x) => x.ligne).join("\n"));
  });
  await test("avant-veille de course : 30 min comme le texte, plus 35, en Z2 comme « FC Z1-Z2 »", () => {
    for (const d of [P.avantVeilleDetail, P.avantVeilleDetailSansAllure]) {
      const e = montre(P.avantVeilleTitre, d, "Récup Récup Affûtage")!;
      assert.equal(somme(e), 30 * 60, e.map((x) => x.ligne).join("\n"));
      assert.ok(e.every((x) => /\bZ2 HR\b/.test(x.ligne)), `zone : ${e.map((x) => x.ligne).join("\n")}`);
    }
  });
  await test("cibles de FC mesurées : la veille en plage de récupération, l'avant-veille en plage d'endurance", () => {
    const cibles = { endurance: { lo: 140, hi: 150 }, recup: { lo: 120, hi: 130 }, plafondFooting: 160, maxMontre: 200 } as unknown as Parameters<typeof buildWorkoutDescription>[8];
    const lignes = (t: string, d: string, ty: string) => buildWorkoutDescription(t, d, ty, null, 17, 15, 10, "Garmin", cibles)!.description.split("\n").filter((l) => l.startsWith("- "));
    const veille = lignes(P.veilleTitre, P.veilleDetail, "Récup Récup Veille de course");
    assert.match(veille[0], /^- Footing très facile 16m 60-65% HR$/, veille.join("\n"));
    const avant = lignes(P.avantVeilleTitre, P.avantVeilleDetail, "Récup Récup Affûtage");
    assert.deepEqual(avant, ["- Footing facile 30m 70-75% HR"]);
  });

  console.log("\nALLURES");
  await test("allures sur deux chiffres de minutes, et « 3h30 » n'est pas une allure", () => {
    assert.equal(parsePaceSec("Corps : ~4 km en Z2 (~13'11/km)"), 13 * 60 + 11);
    assert.equal(parsePaceSec("à 12:30/km"), 750);
    assert.equal(parsePaceSec("4 km à 4'50/km"), 290);
    assert.equal(parsePaceSec("objectif marathon à 3h30"), null);
    assert.equal(parsePaceSec("10×400 m à ~3'20/km"), 200);
  });

  console.log("\nJOUR À DEUX SÉANCES — identifiants chez intervals.icu");
  const base = { athleteId: "i1", apiKey: "oauth:x", userId: "u", date: "2026-12-18" };
  let events: { id: number; external_id?: string; name?: string; description?: string; updated?: string }[] = [];
  let nextId = 1; const journal: string[] = [];
  const fetchOriginal = globalThis.fetch;
  globalThis.fetch = (async (url: string | URL, init?: RequestInit) => {
    const m = init?.method ?? "GET";
    if (m === "GET") return new Response(JSON.stringify(events), { status: 200 });
    if (m === "DELETE") { const id = Number(String(url).split("/").pop()); events = events.filter((e) => e.id !== id); journal.push(`DELETE ${id}`); return new Response("", { status: 200 }); }
    const b = JSON.parse(String(init?.body)); const e = { ...b, id: nextId++, updated: new Date().toISOString() };
    events.push(e); journal.push(`POST ${b.name}`); return new Response(JSON.stringify(e), { status: 200 });
  }) as typeof fetch;
  try {
    await test("matin ET soir restent sur la montre, et une seconde passe n'écrit rien", async () => {
      for (let passe = 1; passe <= 2; passe++) {
        journal.length = 0;
        assert.ok((await pushIntervalsWorkout({ ...base, name: "Double seuil · matin", description: "A", creneau: "matin" })).ok);
        assert.ok((await pushIntervalsWorkout({ ...base, name: "Double seuil · soir", description: "B", creneau: "soir" })).ok);
        assert.deepEqual(events.map((e) => e.name).sort(), ["Double seuil · matin", "Double seuil · soir"], `passe ${passe}`);
        if (passe === 2) assert.deepEqual(journal, [], "la seconde passe a réécrit la montre");
      }
      assert.deepEqual(events.map((e) => e.external_id).sort(), [idSeanceCoach("u", base.date, "matin"), idSeanceCoach("u", base.date, "soir")]);
    });
    await test("une séance unique garde l'identifiant historique", () => {
      assert.equal(idSeanceCoach("u", "2026-12-18"), "rte-coach-u-2026-12-18");
    });
    await test("jour redevenu simple : le matin et le soir partent ; jour redevenu double : la séance unique part", async () => {
      await pushIntervalsWorkout({ ...base, name: "Footing", description: "F" });
      assert.deepEqual(events.map((e) => e.external_id), [idSeanceCoach("u", base.date)]);
      await pushIntervalsWorkout({ ...base, name: "Footing du matin", description: "M", creneau: "matin" });
      assert.deepEqual(events.map((e) => e.external_id), [idSeanceCoach("u", base.date, "matin")]);
    });
    await test("supprimer : un créneau ne retire que lui ; sans créneau, tout le jour — jamais un autre athlète", async () => {
      events = [
        { id: 90, external_id: idSeanceCoach("u", base.date, "matin") },
        { id: 91, external_id: idSeanceCoach("u", base.date, "soir") },
        { id: 92, external_id: idSeanceCoach("u", base.date) },
        { id: 93, external_id: idSeanceCoach("AUTRE", base.date, "soir") },
        { id: 94, external_id: "ghost-runner-1" },
      ];
      assert.equal((await supprimerIntervalsWorkout({ ...base, creneau: "soir" })).supprimees, 1);
      assert.deepEqual(events.map((e) => e.id), [90, 92, 93, 94]);
      assert.equal((await supprimerIntervalsWorkout(base)).supprimees, 2);
      assert.deepEqual(events.map((e) => e.id), [93, 94]);
    });
  } finally {
    globalThis.fetch = fetchOriginal;
  }
  await test("le coach passe le créneau à l'envoi ET à la suppression (site d'appel)", () => {
    const src = codeNu("src/lib/ai/autoCoach.ts");
    assert.match(src, /pushIntervalsWorkout\(\{[^}]*\bdate: d\.date\b[^}]*creneau: d\.moment[^}]*\}\)/);
    assert.match(src, /supprimerIntervalsWorkout\(\{[^}]*\bdate: d\.date\b[^}]*creneau: d\.moment[^}]*\}\)/);
  });
  await test("repush-watch passe le créneau du jour à l'envoi (site d'appel)", () => {
    const src = codeNu("src/app/api/admin/repush-watch/route.ts");
    assert.match(src, /const creneau = d\.moment === "matin" \|\| d\.moment === "soir" \? d\.moment : null;/);
    assert.match(src, /pushIntervalsWorkout\(\{[^}]*\bdate\b[^}]*\bcreneau\b[^}]*\}\)/);
  });
  await test("le coach JOURNALISE une séance VMA aux fractions illisibles (site d'appel)", () => {
    const src = codeNu("src/lib/ai/autoCoach.ts");
    assert.ok(/motifSansMontre\(d\.title, d\.detail,[^\n]{0,60}=== "fractions illisibles"\) \{\s*await journaliserEchecUneFois\(admin, \{ source: "montre-envoi"/.test(src),
      "autoCoach ne journalise pas les fractions illisibles");
  });

  console.log(`\n${passed} test(s) passé(s), ${fails.length} échec(s)`);
  if (fails.length) { for (const f of fails) console.log("  ✗ " + f); process.exit(1); }
}
main().catch((e) => { console.error(e); process.exit(1); });
