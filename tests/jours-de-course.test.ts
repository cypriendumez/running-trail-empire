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
    // Une semaine entière d'absence ne se rattrape ni avant ni après ; la première sortie du retour avance au premier jour libre.
    assert.deepEqual(suit([7, 8, 9, 10, 11, 12, 13].map((k) => lundi + k)), [[1, 3, 6], [], [0, 3, 6]]);
  });

  await test("peu de jours libres, dont le lendemain de la sortie longue : ce jour-là n'est jamais une séance dure", async () => {
    let longues = 0, dures = 0;
    for (const semaine of [[14, 9, 0, 9, 0, 0, 0], [14, 9, 0, 0, 0, 9, 8]]) {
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
    assert.ok(longues >= 5 && dures >= 6, `précondition : ${longues} longues, ${dures} séances dures`);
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
