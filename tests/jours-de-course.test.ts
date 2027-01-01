/**
 * LES JOURS DE COURSE SONT FIXÉS POUR LA SEMAINE (lib/coach/joursDeCourse, 23/12/2026). Le plan rebâti chaque matin posait
 * une sortie « aujourd'hui » tous les matins : trois sorties réglées devenaient sept, 30 km en devenaient 148.
 */
import assert from "node:assert/strict";
import { test, conclure, rejoue, fin, J, wd, contexte, horloge, sortie, COURSE, DURE, Vraie, type L } from "./aides/rejeu-coach";
import { buildWeekPlan } from "../src/lib/ai/autoPlan";
import { kmPrevu } from "../src/lib/coach/prevuRealise";
import { joursDeCourse, jourDeLongue } from "../src/lib/coach/joursDeCourse";

const TOUS = [0, 1, 2, 3, 4, 5, 6], tri = (a: readonly number[]) => [...a].sort((x, y) => x - y);
/** Kilomètres d'avant, du dimanche au samedi. */
const HABITUDES: { nom: string; semaine: number[]; jours: number[] }[] = [
  { nom: "3 sorties, 7 jours libres", semaine: [14, 0, 8, 0, 8, 0, 0], jours: TOUS },
  { nom: "4 sorties, 7 jours libres", semaine: [14, 0, 9, 0, 9, 0, 8], jours: TOUS },
  { nom: "5 sorties, 7 jours libres", semaine: [14, 8, 9, 0, 9, 0, 10], jours: TOUS },
  { nom: "5 sorties, jamais le week-end", semaine: [0, 10, 10, 14, 10, 11, 0], jours: [1, 2, 3, 4, 5] },
  { nom: "4 sorties, dimanche et lundi compris", semaine: [14, 9, 0, 10, 0, 9, 0], jours: [0, 1, 3, 5] },
  { nom: "2 sorties, dimanche et lundi", semaine: [13, 9, 0, 0, 0, 0, 0], jours: [0, 1] },
];

conclure(async () => {
  await test("le jour de la sortie longue : dimanche, samedi, sinon le dernier jour suivi d'un repos", () => {
    assert.equal(jourDeLongue(TOUS), 0); assert.equal(jourDeLongue([1, 3, 6]), 6);
    assert.equal(jourDeLongue([1, 2, 3, 4, 5]), 5); assert.equal(jourDeLongue([1, 2, 4]), 4); assert.equal(jourDeLongue([]), null);
  });

  await test("les mêmes jours sept matins de suite, autant que de sorties réglées, le lendemain de la longue libre", () => {
    for (let n = 1; n <= 7; n++) {
      const choix = Array.from({ length: 7 }, (_, j) => tri(joursDeCourse({ dispo: TOUS, sorties: n, courus: [], aujourdhui: J(j) }).courir).join());
      assert.equal(new Set(choix).size, 1, `${n} sorties : ${choix.join(" / ")}`);
      const jours = choix[0].split(",").map(Number);
      // Sept sorties réglées : le plan annonce déjà un repos complet le lendemain de la longue, il le tient désormais.
      assert.equal(jours.length, Math.min(n, 6), `${n} sorties : ${choix[0]}`); assert.ok(jours.includes(0));
      assert.ok(!jours.includes(1), `${n} sorties : le lundi suit la sortie longue`);
      if (n <= 3) assert.ok(!jours.some((d) => jours.includes((d + 1) % 7)), `${n} sorties : deux jours de suite (${choix[0]})`);
    }
  });

  await test("ses jours habituels l'emportent ; la sortie de ce matin ne les change pas ; un jour toujours raté est évité", () => {
    const courus = Array.from({ length: 42 }, (_, k) => k + 1).filter((k) => [2, 3, 0].includes(wd(-k))).map((k) => J(-k));
    const o = { dispo: TOUS, sorties: 3, aujourdhui: J(0) };
    assert.deepEqual(tri(joursDeCourse({ ...o, courus }).courir), [0, 2, 3]);
    assert.deepEqual(tri(joursDeCourse({ ...o, courus: [...courus, J(0)] }).courir), [0, 2, 3]);
    assert.ok(!joursDeCourse({ ...o, courus, rates: [3] }).courir.includes(3));
    assert.deepEqual(tri(joursDeCourse({ dispo: [0, 3], rates: [3], sorties: 2, courus: [], aujourdhui: J(0) }).courir), [0, 3], "raté, mais nécessaire");
  });

  await test("un jour bloqué se remplace dans sa semaine, au même jour chaque matin, sans jamais une sortie de plus", () => {
    // Sorties mardi, jeudi, dimanche. Chaque matin, le coureur fait ce que ce matin-là pose.
    const avant = Array.from({ length: 42 }, (_, k) => k + 1).filter((k) => [2, 4, 0].includes(wd(-k))).map((k) => J(-k));
    const lundi = [0, 1, 2, 3, 4, 5, 6].find((j) => wd(j) === 1)!;
    const suit = (bloques: number[]) => {
      const courus = [...avant], faits: number[] = [];
      for (let j = 0; j < lundi + 28; j++) if (joursDeCourse({ dispo: TOUS, sorties: 3, courus, bloques: bloques.map(J), aujourdhui: J(j) }).courir.includes(wd(j))) { courus.push(J(j)); faits.push(j); }
      return [1, 2, 3].map((s) => faits.filter((j) => j >= lundi + 7 * (s - 1) && j < lundi + 7 * s).map((j) => j - lundi - 7 * (s - 1)));
    };
    assert.deepEqual(suit([]), [[1, 3, 6], [1, 3, 6], [1, 3, 6]]);
    assert.deepEqual(suit([lundi + 10]), [[1, 3, 6], [1, 4, 6], [1, 3, 6]], "jeudi bloqué : vendredi");
    assert.deepEqual(suit([lundi + 13]), [[1, 3, 6], [1, 3, 5], [1, 3, 6]], "dimanche bloqué : samedi");
    // Du samedi au mardi : la longue avance au vendredi, le mardi suivant passe au mercredi.
    assert.deepEqual(suit([12, 13, 14, 15].map((k) => lundi + k)), [[1, 3, 6], [1, 3, 4], [2, 3, 6]]);
    // Bloqué mais couru quand même : rien ne se rajoute le lendemain.
    assert.deepEqual(tri(joursDeCourse({ dispo: TOUS, sorties: 3, courus: [...avant, J(lundi + 1)], bloques: [J(lundi + 1)], aujourdhui: J(lundi + 2) }).courir), [0, 2, 4]);
    // Une semaine entière d'absence ne se rattrape ni avant ni après ; la première sortie du retour avance au premier jour libre.
    assert.deepEqual(suit([7, 8, 9, 10, 11, 12, 13].map((k) => lundi + k)), [[1, 3, 6], [], [0, 3, 6]]);
  });

  await test("peu de jours libres, dont le lendemain de la sortie longue : ce jour-là n'est jamais une séance dure", async () => {
    let longues = 0, dures = 0;
    // Troisième profil (relecture du 23/12/2026) : petit volume, la sortie longue (7 km) est plus courte que la séance dure (9 km).
    // Quatrième profil (relecture du 23/12/2026) : samedi, dimanche, lundi. La sortie longue y passe au samedi.
    for (const semaine of [[14, 9, 0, 9, 0, 0, 0], [14, 9, 0, 0, 0, 9, 8], [7, 6, 0, 6, 0, 6, 0], [14, 10, 0, 0, 0, 0, 11]]) {
      const libres = [0, 1, 2, 3, 4, 5, 6].filter((d) => semaine[d]), prescrit: L[] = [];
      const debut = [0, 1, 2, 3, 4, 5, 6].find((j) => wd(j) === 3)!, courus: L[] = [];
      for (let d = debut - 84; d < debut; d++) if (semaine[wd(d)]) courus.push(sortie(d, semaine[wd(d)]));
      let hier = false;
      for (let j = debut; j < debut + 21; j++) {
        horloge(Vraie.parse(`${J(j)}T06:00:00Z`));
        const ctx = await contexte(courus, libres.length, { j, jours: libres, notifications: [...prescrit] });
        const s = buildWeekPlan(ctx!, new Date(`${J(j)}T12:00:00Z`)).find((d) => d.date === J(j) && COURSE.test(d.type)), dure = !!s && DURE.test(s.type);
        assert.ok(!(hier && dure), `${libres.length} sorties, ${J(j)} : ${s?.type} au lendemain de la sortie longue`);
        hier = s?.type === "Sortie longue"; if (hier) longues++; if (dure) dures++;
        if (s) { courus.push(sortie(j, kmPrevu(s as never) ?? 9, dure)); prescrit.push({ id: `p${j}`, user_id: "u", type: "coach_session", created_at: `${J(j)}T05:00:00Z`, data: { date: s.date, sessionType: s.type, tags: s.tags, title: s.title } }); }
      }
    }
    assert.ok(longues >= 11 && dures >= 10, `précondition : ${longues} longues, ${dures} séances dures`);
  });

  await test("à partir de trois sorties, un jour reste pour la séance dure : ni la veille ni le lendemain de la sortie longue", async () => {
    // Relecture du 23/12/2026 : samedi, dimanche, lundi. La sortie longue du dimanche touchait les deux autres jours, et le coureur
    // n'avait plus aucune séance dure, douze semaines sur douze, à 35 comme à 60 km (une par semaine avant ce changement).
    const place = (r: { courir: number[]; longue: number | null }) => r.courir.some((d) => d !== r.longue && d !== (r.longue! + 1) % 7 && d !== (r.longue! + 6) % 7);
    const seuls = joursDeCourse({ dispo: [6, 0, 1], sorties: 3, courus: [], aujourdhui: J(0) });
    assert.deepEqual(tri(seuls.courir), [0, 1, 6]); assert.equal(seuls.longue, 6, "samedi, dimanche, lundi : la sortie longue passe au samedi"); assert.ok(place(seuls));
    // Sept jours libres et cette habitude : la sortie longue reste le dimanche, un footing change de jour, les mêmes sept matins de suite.
    const courus = Array.from({ length: 42 }, (_, k) => k + 1).filter((k) => [6, 0, 1].includes(wd(-k))).map((k) => J(-k));
    const matins = Array.from({ length: 7 }, (_, j) => joursDeCourse({ dispo: TOUS, sorties: 3, courus, aujourdhui: J(j) }));
    assert.equal(new Set(matins.map((m) => tri(m.courir).join())).size, 1, matins.map((m) => tri(m.courir).join()).join(" / "));
    assert.ok(matins[0].courir.includes(0) && matins[0].courir.length === 3 && place({ courir: matins[0].courir, longue: 0 }), tri(matins[0].courir).join());
    // Rien ne change quand la place existe déjà, ni à deux sorties (la règle ne joue qu'à partir de trois).
    for (const dispo of [[5, 6, 0], [0, 1, 2], [0, 1, 3, 5], [1, 2, 3], [0, 1]]) {
      const r = joursDeCourse({ dispo, sorties: dispo.length, courus: [], aujourdhui: J(0) });
      assert.deepEqual(tri(r.courir), tri(dispo)); assert.equal(r.longue, jourDeLongue(dispo), dispo.join());
    }
    // Rejoué douze semaines : la séance dure revient chaque semaine. Et régler plus de sorties que de jours libres ne la retire pas
    // (la règle « la première séance dure cède sa place au footing » compte les sorties POSSIBLES).
    const lundi = [0, 1, 2, 3, 4, 5, 6].find((j) => wd(j) === 1)!;
    for (const [nom, semaine, regle, jours, min] of [["samedi, dimanche, lundi à 35 km", [14, 10, 0, 0, 0, 0, 11], 3, [6, 0, 1], 10],
      ["samedi, dimanche, lundi à 60 km", [24, 18, 0, 0, 0, 0, 18], 3, [6, 0, 1], 10], ["trois sorties réglées, dimanche et mercredi libres", [18, 0, 0, 15, 0, 0, 0], 3, [0, 3], 11],
      ["quatre sorties réglées, dimanche et mardi libres", [22, 0, 18, 0, 0, 0, 0], 4, [0, 2], 9]] as const) {
      const r = await rejoue(3, regle, 84, lundi, () => true, { semaine: [...semaine], jours: [...jours] });
      assert.ok(r.dures.filter((n) => n >= 1).length >= min, `${nom} : séances dures par semaine ${r.dures.join("")} (${r.km.join(" ")})`);
      assert.ok(r.longues.every((n) => n === 1), `${nom} : sorties longues ${r.longues.join("")}`);
    }
  });

  await test("petit volume, quatre à six sorties : la semaine courue ne dépasse pas l'habitude de plus d'un quart", async () => {
    // Visa du 23/12/2026 : 26 km en cinq sorties (8, 5, 5, 4, 4) donnaient 39 km dès la première semaine, 27 km en six sorties en
    // donnaient 50. Seuil couru le mardi, le plan du mercredi en posait un deuxième le vendredi, et le footing retiré le lundi
    // revenait le samedi. La séance dure compte ici pour son vrai coût, 10 km (20 min, 18 min au seuil, 10 min), pas 9.
    const lundi = [0, 1, 2, 3, 4, 5, 6].find((j) => wd(j) === 1)!;
    for (const [regle, semaine] of [[4, [8, 0, 5, 0, 4, 0, 5]], [5, [8, 0, 4, 4, 0, 4, 4]], [5, [8, 0, 5, 5, 0, 4, 4]], [6, [7, 0, 4, 4, 4, 4, 4]]] as const) {
      const r = await rejoue(3, regle, 84, lundi, () => true, { semaine: [...semaine], fait: (_, type, km) => (DURE.test(type) ? 10 : km) });
      const nom = `${regle} sorties, ${Math.round(r.avantKm)} km`, suite = `(${r.km.join(" ")} ; sorties ${r.sorties.join("")} ; dures ${r.dures.join("")})`;
      assert.ok(r.km[0] <= 1.25 * r.avantKm, `${nom} : première semaine à ${r.km[0]} km ${suite}`);
      assert.ok(r.dures[0] <= 1, `${nom} : ${r.dures[0]} séances dures la première semaine ${suite}`);
      r.km.forEach((km, k) => assert.ok(km <= 1.4 * r.avantKm, `${nom}, semaine ${k + 1} : ${km} km ${suite}`));
      assert.ok(fin(r) <= 1.3 * r.avantKm && fin(r) >= 0.75 * r.avantKm, `${nom} : les quatre dernières semaines à ${Math.round(fin(r))} km ${suite}`);
      assert.ok(r.sorties.every((n) => n <= regle), `${nom} : plus de sorties que réglé ${suite}`);
      // Sans séance dure dans la semaine, la borne ne prouverait rien.
      assert.ok(r.dures.filter((n) => n >= 1).length >= 8, `précondition, ${nom} : trop peu de séances dures ${suite}`);
    }
  });

  await test("plan suivi à 85 ou 90 %, ou plus de sorties réglées que courues : jamais une semaine sans un footing", async () => {
    // Visa du 23/12/2026 : VMA mardi, seuil jeudi, sortie longue dimanche, et rien d'autre, quatre semaines de suite.
    const QUATRE = [14, 0, 9, 0, 9, 0, 9], CINQ = [14, 0, 9, 9, 0, 9, 9], TROIS = [14, 0, 9, 0, 9, 0, 0];
    for (const [semaine, regle, part] of [[QUATRE, 4, 0.9], [CINQ, 5, 0.85], [TROIS, 5, 1]] as const) {
      const r = await rejoue(4, regle, 84, 0, () => true, { semaine: [...semaine], fait: (_, __, km) => km * part });
      r.sorties.forEach((n, k) => assert.ok(n > r.dures[k] + r.longues[k], `${regle} sorties à ${part * 100} %, semaine ${k + 1} : ${n} sorties, ${r.dures[k]} dures, ${r.longues[k]} longue (${r.km.join(" ")})`));
    }
  });

  await test("trois sorties et un petit volume : la première séance dure cède aussi sa place au footing", async () => {
    // Visa du 23/12/2026 : 20 km en trois sorties, plan suivi à 100 %, donnaient une séance dure et la sortie longue onze semaines sur
    // douze. Et après quatre jours bloqués une seule fois, un coureur à 32 km restait à 13-15 km.
    const lundi = [0, 1, 2, 3, 4, 5, 6].find((j) => wd(j) === 1)!;
    const bloques = [10, 11, 12, 13].map((d) => ({ user_id: "u", type: "jour_bloque", data: { date: J(lundi + d) } }));
    for (const [nom, semaine, part, notifs] of [["20 km", [9, 0, 6, 0, 5, 0, 0], 1, []], ["24 km", [10, 0, 7, 0, 7, 0, 0], 1, []], ["deux courues, trois réglées", [12, 0, 0, 8, 0, 0, 0], 1, []],
      ["32 km à 85 %", [14, 0, 9, 0, 9, 0, 0], 0.85, []], ["32 km, jeudi à dimanche bloqués", [14, 0, 9, 0, 9, 0, 0], 1, bloques]] as const) {
      const r = await rejoue(3, 3, 84, lundi, () => true, { semaine: [...semaine], fait: (_, __, km) => km * part, notifs: [...notifs] });
      r.sorties.forEach((n, k) => assert.ok(n === 0 || n > r.dures[k] + r.longues[k], `${nom}, semaine ${k + 1} : ${n} sorties, ${r.dures[k]} dure(s), ${r.longues[k]} longue (${r.km.join(" ")})`));
      // Le volume revient : les quatre dernières semaines valent au moins les trois quarts de l'habitude.
      if (part === 1) assert.ok(fin(r) >= 0.75 * r.avantKm, `${nom} : ${Math.round(r.avantKm)} km deviennent ${r.km.join(" ")}`);
      if (notifs.length) assert.ok(r.sorties[1] <= 3 && r.km[1] > 0, `${nom} : semaine bloquée ${r.sorties[1]} sorties, ${r.km[1]} km`);
    }
  });

  await test("la semaine d'avant une course garde ses sorties, à trois comme à quatre", async () => {
    // Relecture du 23/12/2026 : course le jeudi, trois sorties réglées : six jours vides de suite avant l'avant-veille.
    const course = [21, 22, 23, 24, 25, 26, 27].find((j) => wd(j) === 4)!;
    for (const n of [3, 4]) {
      const r = await rejoue(n, n, 28, 0, () => true, { course, courseKm: 10 }), avant = r.faits.filter((f) => f.j >= course - 10 && f.j < course - 3);
      assert.equal(new Set(avant.map((f) => f.j)).size, n, `${n} sorties : ${r.faits.map((f) => `J${f.j - course} ${f.type}`).join(", ")}`);
    }
    // Marathon le samedi, trois sorties (visa du 23/12/2026) : une seule sortie la semaine d'avant, puis huit jours sans courir. Et le
    // lendemain de la course est un repos : le dimanche, jour de course habituel, portait une sortie dans le plan rebâti ce matin-là.
    const samedi = [21, 22, 23, 24, 25, 26, 27].find((j) => wd(j) === 6)!;
    for (const n of [3, 4]) {
      const r = await rejoue(n, n, 35, 0, () => true, { course: samedi, courseKm: 42 }), dit = r.faits.map((f) => `J${f.j - samedi} ${f.type}`).join(", ");
      const semaineAvant = new Set(r.faits.filter((f) => f.j >= samedi - 12 && f.j <= samedi - 6).map((f) => f.j)).size;
      assert.ok(semaineAvant >= 3, `${n} sorties, marathon : ${semaineAvant} sortie(s) la semaine d'avant (${dit})`);
      assert.deepEqual(r.faits.filter((f) => f.j === samedi + 1).map((f) => f.type), [], `${n} sorties : une sortie le lendemain du marathon (${dit})`);
    }
  });

  await test("samedi, dimanche, lundi et une course : jamais deux sorties longues deux jours de suite", async () => {
    // Visa du 23/12/2026 : la sortie longue de ce coureur est le samedi. Le samedi d'avant la course n'en porte pas (veille ou
    // avant-veille), et le plan du dimanche en reposait une au lendemain de celle du samedi : 14 + 14 km à J-8 et J-7.
    const lundi = [0, 1, 2, 3, 4, 5, 6].find((j) => wd(j) === 1)!;
    for (const [nom, semaine, jour, km] of [["10 km un dimanche", [14, 10, 0, 0, 0, 0, 11], 27, 10], ["semi un dimanche, 60 km par semaine", [24, 18, 0, 0, 0, 0, 18], 27, 21],
      ["10 km un lundi", [14, 10, 0, 0, 0, 0, 11], 28, 10]] as const) {
      const r = await rejoue(3, 3, 35, lundi, () => true, { semaine: [...semaine], jours: [6, 0, 1], course: lundi + jour, courseKm: km });
      const longues = r.faits.filter((f) => f.type === "Sortie longue").map((f) => f.j - lundi), suite = r.faits.map((f) => `J${f.j - lundi} ${f.type}`).join(", ");
      assert.ok(longues.filter((j) => j < jour).length >= 3, `précondition, ${nom} : ${longues.length} sorties longues (${suite})`);
      assert.ok(!longues.some((j) => longues.includes(j + 1)), `${nom} : deux sorties longues de suite (${suite})`);
    }
    // Lundi bloqué en plus : aujourd'hui est alors le SEUL jour qui reste au repli. La sortie longue n'y revient pas, et le footing
    // qui la remplace reste sous celle de la veille (15 km le samedi, puis 18 km de « footing » le dimanche).
    for (const semaine of [[24, 18, 0, 0, 0, 0, 18], [14, 10, 0, 0, 0, 0, 11]]) {
      const r = await rejoue(3, 3, 35, lundi, () => true, { semaine, jours: [6, 0, 1], course: lundi + 27, courseKm: 10, notifs: [{ user_id: "u", type: "jour_bloque", data: { date: J(lundi + 21) } }] });
      const le = (j: number) => r.faits.find((f) => f.j - lundi === j), suite = r.faits.map((f) => `J${f.j - lundi} ${f.type} ${f.km}`).join(", ");
      assert.ok(le(19)?.type === "Sortie longue" && le(20), `précondition, lundi bloqué : samedi et dimanche courus (${suite})`);
      assert.notEqual(le(20)!.type, "Sortie longue", `lundi bloqué : deux sorties longues de suite (${suite})`);
      assert.ok(le(20)!.km < le(19)!.km, `lundi bloqué : ${le(20)!.km} km de footing au lendemain d'une sortie longue de ${le(19)!.km} km (${suite})`);
    }
  });

  await test("le footing raccourci au lendemain de la sortie longue : ni deux sorties dans la journée, ni en semaine de course", async () => {
    // Relecture du 23/12/2026. Le plafond posé pour le cas ci-dessus jouait partout où la semaine n'a pas de sortie longue : en
    // semaine de course, le footing du lundi passait de 10 à 5 km ; et le footing raccourci recevait « scinde en DEUX sorties ».
    const lundi = [0, 1, 2, 3, 4, 5, 6].find((j) => wd(j) === 1)!, course = (j: number): L => ({ user_id: "u", type: "race_objective", created_at: `${J(-1)}T05:00:00Z`, data: { race: "Course", raceDate: J(j), distanceKm: 10 } });
    const matin = async (semaine: number[], j: number, regle: number, jours: number[] | undefined, notifications: L[]) => {
      const courses: L[] = []; for (let d = -84; d < j; d++) if (semaine[wd(d)]) courses.push(sortie(d, semaine[wd(d)]));
      horloge(Vraie.parse(`${J(j)}T06:00:00Z`));
      const ctx = await contexte(courses, regle, { j, jours, notifications });
      return { ctx: ctx!, s: buildWeekPlan(ctx!, new Date(`${J(j)}T12:00:00Z`)).find((d) => d.date === J(j) && COURSE.test(d.type)) };
    };
    const km = (s: { tags?: string[] } | undefined) => Number((s?.tags ?? []).find((t) => / km$/.test(t))?.replace(",", ".").replace(" km", ""));
    // Samedi, dimanche, lundi, 25 km : dimanche matin, 11 km courus la veille, lundi bloqué, course le dimanche suivant.
    const a = await matin([8, 6, 0, 0, 0, 0, 11], lundi + 20, 3, [6, 0, 1], [{ user_id: "u", type: "jour_bloque", data: { date: J(lundi + 21) } }, course(lundi + 27)]);
    assert.ok(a.ctx.weekPlan.longueHier && a.s?.type === "Endurance", `précondition : un footing au lendemain de la sortie longue (${a.s?.type})`);
    assert.ok(km(a.s) < 11, `${km(a.s)} km de footing au lendemain d'une sortie longue de 11 km`);
    assert.ok(!/DEUX sorties/.test(JSON.stringify(a.s)), `le footing du lendemain de la sortie longue demande deux sorties : ${JSON.stringify(a.s).slice(0, 300)}`);
    // Six sorties, 49 km : lundi de la semaine de course, 18 km courus la veille. Le footing garde ses 10 km.
    const b = await matin([18, 6, 6, 6, 0, 6, 7], lundi + 21, 6, undefined, [course(lundi + 27)]);
    assert.ok(b.ctx.weekPlan.longueHier && b.s?.type === "Endurance", `précondition : un footing le lundi de la semaine de course (${b.s?.type}, ${b.ctx.weekPlan.longueHier})`);
    assert.ok(km(b.s) >= 8, `semaine de course : ${km(b.s)} km de footing le lundi, pour 49 km par semaine`);
  });

  await test("samedi et dimanche bloqués : la sortie longue est courue le vendredi", async () => {
    const lundi = [0, 1, 2, 3, 4, 5, 6].find((j) => wd(j) === 1)!, notifs = [12, 13].map((k) => ({ user_id: "u", type: "jour_bloque", data: { date: J(lundi + k) } }));
    for (const [semaine, regle] of [[[14, 0, 9, 0, 9, 0, 0], 3], [[14, 0, 9, 9, 0, 9, 9], 5]] as const) {
      const r = await rejoue(4, regle, 28, lundi, () => true, { semaine: [...semaine], notifs });
      assert.deepEqual(r.faits.filter((f) => f.type === "Sortie longue").map((f) => f.j - lundi).slice(0, 3), [6, 11, 20], `${regle} sorties`);
    }
  });

  await test("seize semaines de plan suivi : le nombre de sorties réglé, et un volume qui ne s'emballe ni ne fond", async () => {
    for (const h of HABITUDES) {
      const n = h.semaine.filter((k) => k > 0).length, r = await rejoue(4, n, 112, 0, () => true, { semaine: h.semaine, jours: h.jours });
      assert.deepEqual([...new Set(r.sorties)], [n], `${h.nom} : ${r.sorties.join(" ")} sorties par semaine`);
      assert.ok(r.longues.every((x) => x === 1), `${h.nom} : sorties longues ${r.longues.join(" ")}`);
      const part = fin(r) / r.avantKm;
      assert.ok(part >= 0.75 && part <= 1.25, `${h.nom} : ${Math.round(r.avantKm)} km deviennent ${r.km.join(" ")}`);
    }
  });
});
