/**
 * « C'ÉTAIT TA SORTIE LONGUE ? » (27/12/2026, `lib/coach/longueAvancee`).
 *
 * Défaut constaté : sortie longue courue le samedi au lieu du dimanche, et le plan en reposait une le lendemain. Trois essais ont
 * voulu le deviner, tous refusés : 11,9 km pour 12 annoncés manqués, coureurs irréguliers privés de leur sortie longue, séance
 * dure affichée le lundi. Ces tests figent : la question quand il le faut, le plan intact sans « oui », et ce qu'un « oui » change.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import type { SupabaseClient } from "@supabase/supabase-js";
import { test, contexte, sortie, horloge, wd, J, Vraie, DURE, conclure, rejoue, type L } from "./aides/rejeu-coach";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime";
import { LanguageProvider } from "../src/lib/i18n/LanguageProvider";
import { LongueAvancee } from "../src/components/dashboard/LongueAvancee";
import { testVmaPasAvant } from "../src/lib/coach/testVmaDemande";
import { buildWeekPlan } from "../src/lib/ai/autoPlan";
import { TYPE_LONGUE_AVANCEE, couruParJour, etatLongueAvancee, joursDepuisLongueAvancee, kmParJour, lireLongueAvancee, questionLongue, seancesDuPlan, type EtatLongue } from "../src/lib/coach/longueAvancee";
import { allegerApresLongue } from "../src/lib/coach/allegerApresLongue";
import { PLAN_T } from "../src/lib/ai/planI18n";
import { TITRE_KINE } from "../src/lib/coach/consignesPlan";
import { repondreLongue } from "../src/lib/coach/repondreLongue";

const samedi = [7, 8, 9, 10, 11, 12, 13].find((j) => wd(j) === 6)!, dimanche = samedi + 1;
const oui = (date: string, longue = true): L => ({ user_id: "u", type: TYPE_LONGUE_AVANCEE, created_at: `${date}T18:00:00Z`, data: { date, longue, prevueLe: J(dimanche) } });
const course = (dans: number, km: number): L => ({ user_id: "u", type: "race_objective", created_at: `${J(-1)}T05:00:00Z`, data: { race: "Course", raceDate: J(dimanche + dans), distanceKm: km, targetSeconds: 290 * km, targetTime: "" } });
type Profil = { nom: string; semaine: number[]; jours: number[]; hier: number };
const PROFILS: Profil[] = [
  { nom: "16 km", semaine: [7, 0, 3, 0, 3, 0, 3], jours: [0, 2, 4, 6], hier: 7 },
  { nom: "20 km sans le samedi", semaine: [8, 0, 6, 0, 6, 0, 0], jours: [0, 2, 4], hier: 7.9 },
  { nom: "40 km, 11,9 pour 12", semaine: [12, 0, 9, 0, 9, 0, 9], jours: [0, 2, 4, 6], hier: 11.9 },
  { nom: "40 km, avec le lundi", semaine: [12, 9, 0, 9, 0, 0, 9], jours: [0, 1, 3, 6], hier: 13.5 },
  { nom: "70 km, 27,57", semaine: [24, 0, 12, 12, 0, 12, 12], jours: [0, 2, 3, 5, 6], hier: 27.57 },
  { nom: "55 km en six jours", semaine: [18, 0, 10, 9, 10, 0, 8], jours: [0, 1, 2, 3, 4, 6], hier: 18 },
  { nom: "30 km en deux jours", semaine: [18, 0, 0, 12, 0, 0, 0], jours: [0, 3], hier: 17 },
  { nom: "40 km, dimanche, mardi, jeudi", semaine: [16, 0, 12, 0, 12, 0, 0], jours: [0, 2, 4], hier: 16 },
  { nom: "100 km, avec le lundi", semaine: [30, 16, 14, 14, 0, 12, 16], jours: [0, 1, 2, 3, 5, 6], hier: 31 },
];
const COURSES: [string, L[]][] = [["sans course", []], ["10 km à J-7", [course(7, 10)]], ["10 km à J-8", [course(8, 10)]], ["10 km à J-5", [course(5, 10)]], ["marathon à J-5", [course(5, 42.2)]], ["marathon à J-3", [course(3, 42.2)]], ["semi à J-13", [course(13, 21.1)]], ["semi à J-19", [course(19, 21.1)]], ["marathon à J-14", [course(14, 42.2)]], ["marathon à J-60", [course(60, 42.2)]]];
/** Nombre de séances non réglé : le coach se cale alors sur les jours disponibles. */
const REGLAGES = [(p: Profil) => p.jours.length, () => null];
/** Le plan rebâti `n` jours après le samedi, matin (ou soir du samedi, n = 0). */
async function plan(p: Profil, n: number, notifications: L[], bloques: L[] = [], regle: number | null = p.jours.length, coureur: { profil?: L; vma?: number } = {}) {
  const jour = samedi + n, courses: L[] = [];
  for (let d = -84; d < samedi; d++) if (p.semaine[wd(d)]) courses.push(sortie(d, p.semaine[wd(d)]));
  courses.push(sortie(samedi, p.hier));
  horloge(Vraie.parse(`${J(jour)}T06:00:00Z`));
  const ctx = (await contexte(courses, regle, { j: jour, jours: p.jours, notifications: [...notifications, ...bloques], ...coureur }))!;
  return { ctx, jours: buildWeekPlan(ctx, new Date(`${J(jour)}T12:00:00Z`)) };
}
const nbDures = (jours: { type: string }[]) => jours.filter((d) => DURE.test(d.type)).length;
const kmDe = (d: { tags?: unknown[] }) => Number(String((d.tags ?? []).find((t) => /^[\d,.]+ km$/.test(String(t))) ?? "0").replace(",", ".").replace(" km", ""));

const minDe = (d: { tags?: unknown[] }) => Number(/^(\d+) min$/.exec(String((d.tags ?? []).find((t) => /^\d+ min$/.test(String(t)))))?.[1] ?? 0);
type Jours = ReturnType<typeof buildWeekPlan>;
/** Le plan « oui » est celui d'avant, jour par jour : une séance est gardée telle quelle, ou remplacée à sa place par plus facile. */
function allege(sans: Jours, avec: Jours, p: Profil, ou: string) {
  const plusLong = Math.max(0, ...sans.filter((d) => d.type === "Endurance" && !d.moment).map(kmDe));
  for (const d of avec) {
    const avant = sans.filter((x) => x.date === d.date), n = Vraie.parse(`${d.date}T12:00:00Z`) / 86400000 - Vraie.parse(`${J(samedi)}T12:00:00Z`) / 86400000;
    if (avant.some((x) => x.type === d.type && x.title === d.title && x.detail === d.detail)) continue;
    assert.ok(n >= 1 && n <= 5, `${ou} : ${d.date} changé hors des cinq jours`);
    assert.ok(!avant.some((x) => x.type === "Course"), `${ou} : course touchée`);
    assert.ok(d.type === "Récup" || (d.type === "Repos" && avant.every((x) => x.type === "Renfo")), `${ou} : ${avant.map((x) => x.type)} devenu ${d.type}`);
    if (d.type === "Repos") continue;
    // Allure facile de ces coureurs : au moins 4 min/km. En minutes, le remplaçant reste sous la séance et sous le plus long footing.
    const longue = avant.find((x) => x.type === "Sortie longue");
    assert.ok(minDe(d) >= 20 && minDe(d) <= 60, `${ou} : ${minDe(d)} min`);
    if (longue) assert.ok(minDe(d) <= Math.max(20, 0.6 * 7 * Math.min(kmDe(longue), p.hier)), `${ou} : ${minDe(d)} min à la place de ${kmDe(longue)} km`);
    if (plusLong) assert.ok(minDe(d) <= Math.max(20, 7 * plusLong), `${ou} : plus long que tous ses footings`);
    for (const l of ["en", "de", "es", "pt"] as const) assert.ok(d.i18n?.[l]?.title && d.i18n[l]!.detail !== d.detail, `${ou} : ${l} absent`);
  }
  assert.ok(avec.length <= sans.length, `${ou} : séance ajoutée`);
}

conclure(async () => {
  await test("un « oui » : ni sortie longue avant six jours, ni séance dure le lendemain ou le surlendemain, dans TOUT le plan affiché", async () => {
    let retirees = 0;
    for (const p of PROFILS) for (const [quoi, c] of COURSES) for (const n of [0, 1, 2, 3]) for (const reglage of REGLAGES) {
      const r = reglage(p), sans = await plan(p, n, c, [], r), avec = await plan(p, n, [...c, oui(J(samedi))], [], r), ou = `${p.nom}, ${quoi}, J+${n}, séances ${r ?? "non réglées"}`;
      const texte = avec.jours.map((d) => `${d.date.slice(5)} ${d.type}`).join(", ");
      avec.jours.forEach((d, i) => {
        if (d.type === "Sortie longue") assert.ok(i + n >= 6, `${ou} : seconde sortie longue, ${texte}`);
        if (DURE.test(d.type) && i + n > 0) assert.ok(i + n >= 3, `${ou} : séance dure trop près, ${texte}`);
      });
      // Le soir même, la séance du jour est faite : seules celles d'après se comparent.
      const suite = (x: typeof avec) => x.jours.filter((d) => n > 0 || d.date > J(samedi)), textes = (x: typeof avec) => x.jours.map((d) => d.why).join(" ");
      assert.ok(nbDures(suite(avec)) <= nbDures(suite(sans)), `${ou} : ${nbDures(suite(avec))} séances dures au lieu de ${nbDures(suite(sans))}, ${texte}`);
      for (const l of sans.jours.filter((d) => d.type === "Sortie longue" && d.date < J(samedi + 6))) assert.ok(!avec.jours.some((d) => d.date === l.date && DURE.test(d.type)), `${ou} : une séance dure à la place de la sortie longue, ${texte}`);
      if (!/ne totalise que/.test(textes(sans))) assert.doesNotMatch(textes(avec), /ne totalise que/, `${ou} : le « oui » fait annoncer un manque de volume`);
      if (n <= 1) for (const d of avec.jours.filter((x) => x.date === J(dimanche))) { assert.notEqual(d.type, "Renfo", `${ou} : renforcement le lendemain`); assert.doesNotMatch(d.title, /lignes droites|progressif/i, `${ou} : accélérations le lendemain`); }
      if (n <= 1 && sans.jours.some((d) => d.date === J(dimanche) && d.type === "Sortie longue")) { retirees++; allege(sans.jours, avec.jours, p, ou); }
    }
    assert.ok(retirees >= 20, `précondition : ${retirees} secondes sorties longues retirées`);
  });

  const kine = (max: number, pose: number): L => ({ user_id: "u", type: "consignes_kine", created_at: `${J(samedi + pose)}T05:00:00Z`, data: { dureeMaxMin: null, sansIntensite: false, seancesMaxSemaine: max, jusquAu: J(40), majA: J(samedi + pose) } });
  await test("un kiné limite le nombre de sorties : le « oui » n'ajoute aucune séance dure", async () => {
    // Relectures du 28/12/2026 : le plafond se comptait avant les consignes, une séance dure glissait à J+3 et restait.
    const cas: [Profil, number, number | null, L[], number][] = [
      [{ nom: "26 km, kiné à 4", semaine: [6, 4, 0, 4, 5, 4, 3], jours: [0, 1, 3, 4, 5, 6], hier: 5.4 }, 2, 6, [course(9, 10), kine(4, -3)], 13],
      ...[-3, 1].flatMap((pose) => [2, 3, 4].flatMap((max) => PROFILS.flatMap((p) => [[], [course(5, 42.2)], [course(8, 10)]].map((c) => [{ ...p, nom: `${p.nom}, kiné à ${max} (${pose})` }, 2, null, [...c, kine(max, pose)], 17] as [Profil, number, null, L[], number])))),
    ];
    for (const [p, n, r, c, vma] of cas) {
      const sans = await plan(p, n, c, [], r, { vma }), avec = await plan(p, n, [...c, oui(J(samedi))], [], r, { vma });
      assert.ok(nbDures(avec.jours) <= nbDures(sans.jours), `${p.nom} : ${avec.jours.map((d) => `${d.date.slice(5)} ${d.type}`).join(", ")}`);
      allege(sans.jours, avec.jours, p, p.nom);
    }
  });

  await test("départ prévu, sortie longue en semaine, course C : le plan n'est qu'allégé, aucune séance dure ne prend la place libérée", async () => {
    // Troisième relecture (28/12/2026) : la semaine rebâtie posait une VMA le jour de la sortie longue, ou avant un départ.
    const bloque = (n: number): L => ({ user_id: "u", type: "jour_bloque", created_at: `${J(-1)}T05:00:00Z`, data: { date: J(samedi + n) } });
    const courseC = (n: number): L => ({ user_id: "u", type: "planned_race", created_at: `${J(-1)}T05:00:00Z`, data: { name: "Locale", date: J(samedi + n), distanceKm: 10, priorite: "C" } });
    const cas: [Profil, number, number | null, L[], number][] = [
      [{ nom: "lundi et mercredi", semaine: [20, 13, 0, 9, 0, 0, 0], jours: [1, 3], hier: 16.3 }, 1, 2, [], 14],
      [{ nom: "départ vendredi", semaine: [17, 15, 14, 14, 12, 0, 0], jours: [1, 2, 3, 4], hier: 19.1 }, 4, 3, [6, 7, 8, 9, 10].map(bloque), 17],
      [{ nom: "course C mercredi", semaine: [24, 14, 0, 0, 9, 9, 10], jours: [0, 1, 4, 5, 6], hier: 20.2 }, 1, 6, [courseC(4)], 14],
    ];
    for (const [p, n, r, c, vma] of cas) {
      const sans = await plan(p, n, c, [], r, { vma }), avec = await plan(p, n, [...c, oui(J(samedi))], [], r, { vma });
      assert.ok(sans.jours.some((d) => d.type === "Sortie longue" && d.date < J(samedi + 6)), `${p.nom} : précondition, une sortie longue à retirer`);
      assert.ok(!avec.jours.some((d) => d.type === "Sortie longue" && d.date < J(samedi + 6)), `${p.nom} : seconde sortie longue`);
      allege(sans.jours, avec.jours, p, p.nom); assert.ok(nbDures(avec.jours) <= nbDures(sans.jours), p.nom);
    }
  });

  await test("le renvoi vers un médecin reste dans le plan quand la séance qui le portait est remplacée, et l'allégement se refait sans rien changer", () => {
    const jour = (n: number, type: string, tags: string[], why = "motif", detail = "détail"): Jours[number] => ({ date: J(samedi + n), type, title: type, detail, why, tags, confirmed: true, i18n: { en: { title: type, detail, why, tags }, de: { title: type, detail, why, tags } } });
    const o = { date: J(samedi), km: 12, allureFacile: "5'00" }, renvoi = PLAN_T.fr.douleurOrientation, compte = (p: Jours) => p.filter((d) => d.why.includes(renvoi.trim())).length;
    const porte = allegerApresLongue([jour(1, "Sortie longue", ["12 km"], `motif${renvoi}`), jour(3, "Endurance", ["8 km"])], o);
    assert.equal(porte[0].type, "Récup"); assert.equal(compte(porte), 1); assert.ok(porte[0].i18n!.en!.why.includes(PLAN_T.en.douleurOrientation.trim()));
    const renfo = allegerApresLongue([jour(1, "Renfo", ["Renfo"], "motif", PLAN_T.fr.renfoDouleur), jour(3, "Endurance", ["8 km"])], o);
    assert.deepEqual(renfo.map((d) => d.type), ["Repos", "Endurance"]); assert.equal(compte(renfo), 1, "renforcement retiré : le renvoi part avec lui");
    assert.equal(compte(allegerApresLongue([jour(1, "Sortie longue", ["12 km"])], o)), 0, "aucune douleur : aucun renvoi inventé");
    // Le lendemain : deux footings n'en font qu'un, et les accélérations tombent ; le surlendemain reste tel quel.
    const double = (n: number) => [{ ...jour(n, "Endurance", ["Matin"]), moment: "matin" as const }, { ...jour(n, "Endurance", ["18 km"]), moment: "soir" as const }];
    assert.deepEqual(allegerApresLongue(double(1), o).map((d) => [d.type, d.moment]), [["Récup", undefined]], "deux sorties le lendemain");
    assert.deepEqual(allegerApresLongue(double(2), o), double(2));
    for (const titre of [PLAN_T.fr.enduranceTitreLignes, PLAN_T.fr.enduranceTitreProg]) assert.equal(allegerApresLongue([{ ...jour(1, "Endurance", ["6 km"]), title: titre }], o)[0].title, PLAN_T.fr.recupTitre, titre);
    for (const p of [porte, renfo]) assert.deepEqual(allegerApresLongue(p, o), p);
  });

  await test("doubles séances : une seule sortie le lendemain ; à trois jours d'un marathon, le footing ne grossit pas", async () => {
    const expert = { profil: { double_sessions: true, running_years: 10, level: "expert" } }, p: Profil = { nom: "70 km, doubles", semaine: [26, 14, 15, 0, 0, 13, 0], jours: [0, 1, 2, 5], hier: 31.1 };
    const footings = (x: Awaited<ReturnType<typeof plan>>, date = J(dimanche)) => x.jours.filter((d) => d.date === date && /^(Endurance|Récup)$/.test(d.type));
    const d = await plan(p, 1, [oui(J(samedi))], [], null, expert);
    assert.equal(footings(d).length, 1, "deux sorties le lendemain de 31 km");
    let vus = 0;
    for (const dans of [3, 5]) for (const q of [...PROFILS, { nom: "60 km", semaine: [18, 11, 0, 11, 0, 10, 10], jours: [0, 1, 3, 5, 6], hier: 20 }]) {
      const c = [course(dans, 42.2)], sans = footings(await plan(q, 0, c)), avec = footings(await plan(q, 0, [...c, oui(J(samedi))]));
      if (sans.length && avec.length) { vus++; assert.ok(kmDe(avec[0]) <= kmDe(sans[0]) + 0.5, `${q.nom} : ${kmDe(avec[0])} km au lieu de ${kmDe(sans[0])}`); }
    }
    assert.ok(vus >= 2, `précondition : ${vus} footings comparés`);
  });

  await test("le soir même : le footing unique du lendemain n'a pas de lignes droites", async () => {
    const { ctx } = await plan({ nom: "un jour", semaine: [12, 0, 0, 0, 0, 0, 0], jours: [0], hier: 12 }, 0, []);
    const titres = (longueAvancee: number | undefined) => buildWeekPlan({ ...ctx, volume: { ...ctx.volume, longRunKm: 0 }, weekPlan: { ...ctx.weekPlan, longueHier: undefined, longueAvancee, longueAvanceeKm: 12, qBudget: 0, quality: [], lignesPermises: true } }, new Date(`${J(samedi)}T12:00:00Z`)).filter((d) => /^(Endurance|Récup)$/.test(d.type)).map((d) => d.title);
    assert.match(titres(undefined).join(), /lignes droites/i, "précondition : sans sortie longue la veille, il en a");
    assert.equal(titres(0).length, titres(undefined).length); assert.doesNotMatch(titres(0).join(), /lignes droites/i);
  });

  await test("un footing du kiné presque aussi long que la sortie longue est raccourci, sa consigne gardée ; rien n'est allongé, l'attente d'un médecin reste", () => {
    // Quatrième relecture (28/12/2026) : 80 min « encadrées par ton kiné » restaient au lendemain de 16 km déclarés.
    const o = { date: J(samedi), km: 16, allureFacile: "5'00" }, langs = ["en", "de", "es", "pt"] as const;
    const jour = (n: number, type: string, min: number, plus: object = {}): Jours[number] => {
      const t = (l: "fr" | (typeof langs)[number]) => ({ title: l === "fr" ? TITRE_KINE : `kiné ${l}`, detail: PLAN_T[l].recupDetail(5, 5, min - 10), why: `consigne ${l}`, tags: ["Z1", `${min} min`] });
      return { date: J(samedi + n), type, confirmed: true, ...t("fr"), i18n: Object.fromEntries(langs.map((l) => [l, t(l)])), ...plus } as Jours[number];
    };
    for (const n of [1, 2, 5]) {
      const [d] = allegerApresLongue([jour(n, "Récup", 80)], o);
      assert.equal(minDe(d), 48, `J+${n}`); assert.match(d.detail, /Corps : 38 min/); assert.deepEqual([d.title, d.why], [TITRE_KINE, "consigne fr"]);
      for (const l of langs) assert.deepEqual(d.i18n![l], { title: `kiné ${l}`, detail: PLAN_T[l].recupDetail(5, 5, 38), why: `consigne ${l}`, tags: ["Z1", "48 min"] });
      const garde = [jour(n, "Récup", 60)]; assert.deepEqual(allegerApresLongue(garde, o), garde, "un footing nettement plus court ne change pas");
    }
    const deux = allegerApresLongue([jour(1, "Récup", 25, { moment: "matin" }), jour(1, "Récup", 85, { moment: "soir" })], o);
    assert.deepEqual(deux.map((d) => [d.moment, minDe(d)]), [[undefined, 48]], "deux sorties du kiné le lendemain"); assert.deepEqual(allegerApresLongue(deux, o), deux);
    assert.equal(minDe(allegerApresLongue([jour(1, "Endurance", 15, { title: PLAN_T.fr.enduranceTitreLignes })], o)[0]), 15, "15 min prévues : 15 min, pas 20");
    const veille = allegerApresLongue([jour(1, "Récup", 20, { title: PLAN_T.fr.veilleTitre, detail: PLAN_T.fr.veilleDetail, tags: ["Récup"] }), jour(2, "Course", 0, { tags: ["10 km"] })], o);
    assert.doesNotMatch(veille[0].detail, /lignes droites/i); assert.equal(veille[1].type, "Course");
    // Le double seuil : deux séances dures le même jour n'en font qu'un footing (cinquième relecture) ; une autre passe ne raccourcit plus.
    for (const n of [1, 2]) {
      const court = { ...o, km: 6 }, seuils = [jour(n, "Seuil", 50, { moment: "matin" }), jour(n, "Seuil", 50, { moment: "soir" }), jour(4, "Endurance", 45)];
      const une = allegerApresLongue(seuils, court); assert.deepEqual(une.map((d) => [d.type, d.moment]), [["Récup", undefined], ["Endurance", undefined]], `double seuil à J+${n}`);
      assert.equal(minDe(une[0]), 40); assert.deepEqual(allegerApresLongue(une, court), une, "la seconde passe raccourcit encore");
      const veilles = [jour(2, "Récup", 30, { title: PLAN_T.fr.veilleTitre })]; assert.deepEqual(allegerApresLongue(veilles, { ...o, km: 2 }), veilles, "une veille de course n'est pas un footing du kiné");
    }
    const trois = [jour(3, "Seuil", 50, { moment: "matin" }), jour(3, "Seuil", 50, { moment: "soir" })]; assert.deepEqual(allegerApresLongue(trois, o), trois, "à J+3, le double seuil reste");
    // Le renforcement doux de qui attend un avis médical, avec le VRAI texte du plan ; et le renvoi « douleur » n'atterrit pas sur une course.
    const doux = readFileSync("src/lib/coach/consignesPlan.ts", "utf8").match(/renfo: "(20 min, renforcement DOUX[^"]+)"/)?.[1]; assert.ok(doux);
    const attente = [jour(1, "Renfo", 20, { detail: doux })]; assert.deepEqual(allegerApresLongue(attente, o), attente, "la seule phrase qui dit de voir un médecin");
    const renvoi = allegerApresLongue([jour(1, "Renfo", 20, { detail: PLAN_T.fr.renfoDouleur }), jour(2, "Course", 0, { tags: ["10 km"] }), jour(4, "Endurance", 30)], o);
    assert.deepEqual(renvoi.map((d) => d.why.includes(PLAN_T.fr.douleurOrientation.trim())), [false, false, true]);
  });

  await test("sans réponse, ou avec « non » : le plan est exactement celui d'avant", async () => {
    for (const p of PROFILS) for (const n of [0, 1, 2]) {
      const sans = await plan(p, n, []);
      assert.deepEqual((await plan(p, n, [oui(J(samedi), false)])).jours, sans.jours, `${p.nom}, J+${n} : « non »`);
      assert.equal(sans.ctx.weekPlan.longueAvancee, undefined);
      assert.deepEqual((await plan(p, n, [oui(J(samedi - 7))])).jours, sans.jours, `${p.nom}, J+${n} : « oui » de la semaine d'avant`);
    }
  });

  await test("dix semaines rejouées, sortie longue avancée une fois : une par semaine, et elle revient à son jour", async () => {
    const mardi = [0, 1, 2, 3, 4, 5, 6].find((j) => wd(j) === 2)!;
    for (const p of PROFILS.slice(2)) {
      const avancee = mardi + 28 + 4; assert.equal(wd(avancee), 6);
      const o = { semaine: p.semaine, jours: p.jours }, sans = await rejoue(4, p.jours.length, 70, mardi, () => true, o);
      const km = sans.faits.find((f) => f.j === avancee + 1 && f.type === "Sortie longue")!.km;
      const r = await rejoue(4, p.jours.length, 70, mardi, () => true, { ...o, libre: (j) => (j === avancee ? km - 0.1 : 0), notifs: [{ ...oui(J(avancee)), data: { date: J(avancee), longue: true, prevueLe: J(avancee + 1) } }] });
      assert.deepEqual(r.longues, Array(10).fill(1), `${p.nom} : sorties longues par semaine ${r.longues.join(" ")}`);
      assert.ok(r.faits.some((f) => f.j === avancee + 8 && f.type === "Sortie longue"), `${p.nom} : elle n'est pas revenue au dimanche`);
      assert.ok(r.dures.every((d, k) => d <= Math.max(...sans.dures) && (k !== 4 || d <= sans.dures[k])), `${p.nom} : séances dures ${r.dures.join(" ")} au lieu de ${sans.dures.join(" ")}`);
    }
  });

  const P = (date: string, sessionType: string, km: number | null) => ({ date, sessionType, tags: km == null ? [] : [`${km} km`] });
  const km = (m: Record<string, number>) => (d: string) => m[d] ?? 0, S = "2027-03-20", D = "2027-03-21", posees = [P(S, "Endurance", 10), P(D, "Sortie longue", 12)];
  await test("la question : le soir même et le lendemain, à 11,9 km pour 12 ; jamais pour un footing ordinaire", () => {
    const q = (today: string, m: Record<string, number>, prescriptions = posees, reponse: ReturnType<typeof lireLongueAvancee> = null) => questionLongue({ today, kmLe: km(m), prescriptions, reponse });
    for (const today of [S, D]) assert.deepEqual(q(today, { [S]: 11.94 }), { date: S, km: 11.9, prevueLe: D, prevueKm: 12 });
    assert.equal(q(D, { [S]: 11 }), null, "footing de 10 km allongé de 10 %");
    assert.equal(q(D, { [S]: 9.5 }, [P(D, "Sortie longue", 12)]), null, "moins de 80 % de la sortie longue");
    assert.ok(q(D, { [S]: 9.7 }, [P(D, "Sortie longue", 12)]), "rien de posé la veille, 80 % passés");
    assert.equal(q(D, { [S]: 13, [D]: 5 }), null, "il a déjà couru aujourd'hui");
    assert.equal(q("2027-03-22", { [S]: 13 }), null, "deux jours après : trop tard");
    assert.equal(q(D, { [S]: 13 }, [P(S, "Sortie longue", 13), P(D, "Sortie longue", 12)]), null, "c'était déjà la sortie longue du plan");
    assert.equal(q(D, { [S]: 21 }, [P(S, "Course", 21), P(D, "Sortie longue", 12)]), null, "une course n'est pas une sortie longue");
    assert.equal(q(D, { [S]: 13 }, [P(S, "Endurance", 10), P(D, "Endurance", 10)]), null, "aucune sortie longue prévue le lendemain");
    assert.equal(q(D, { [S]: 13 }, posees, { date: S, longue: false, prevueLe: D }), null, "déjà répondu");
  });

  await test("la réponse « oui » reste affichée avec son annulation, puis s'éteint ; une ligne abîmée ne compte pas", () => {
    const reponse = { date: S, longue: true, prevueLe: D }, e = (today: string, prescriptions = [P(D, "Endurance", 9)], m = { [S]: 12 } as Record<string, number>) => etatLongueAvancee({ today, kmLe: km(m), prescriptions, reponse });
    assert.deepEqual(e(D), { etat: "notee", date: S, prevueLe: D, retiree: true });
    assert.deepEqual(e(D, posees), { etat: "notee", date: S, prevueLe: D, retiree: false }, "plan pas encore refait : il ne dit pas le contraire");
    assert.equal(e("2027-03-22"), null);
    assert.equal(e(D, undefined, {}), null, "séance supprimée");
    for (const [n, jour] of [[0, S], [1, D], [5, "2027-03-25"], [null, "2027-03-26"], [null, "2027-03-19"]] as const) assert.equal(joursDepuisLongueAvancee(reponse, jour, km({ [S]: 12 })), n);
    assert.deepEqual(seancesDuPlan([{ data: P(D, "Endurance", 9) }, { data: P(D, "Sortie longue", 12) }]), [P(D, "Endurance", 9)], "le plan refait remplace l'ancien");
    for (const x of [null, {}, { date: "hier", longue: true, prevueLe: D }, { date: S, longue: "oui", prevueLe: D }, { date: S, longue: true }]) assert.equal(lireLongueAvancee(x), null);
    assert.equal(kmParJour([{ date: S, sport: "run", distance_km: 8 }, { date: `${S}T08:00:00`, sport: "run", distance_km: 12 }, { date: S, sport: "bike", distance_km: 60 }], (s) => s === "run")(S), 12, "le vélo ne compte pas");
  });

  await test("un « non » cliqué par erreur s'annule tant que la question se poserait encore, puis s'éteint", () => {
    const reponse = { date: S, longue: false, prevueLe: D }, e = (o: Partial<Parameters<typeof etatLongueAvancee>[0]> = {}) => etatLongueAvancee({ today: D, kmLe: km({ [S]: 12 }), prescriptions: posees, reponse, ...o });
    for (const today of [S, D]) assert.deepEqual(e({ today }), { etat: "gardee", date: S, prevueLe: D });
    assert.equal(e({ today: "2027-03-22" }), null, "le lendemain de la sortie longue");
    assert.equal(e({ kmLe: km({ [S]: 12, [D]: 12 }) }), null, "sortie longue courue : plus rien à annuler");
    assert.equal(e({ prescriptions: [P(D, "Endurance", 9)] }), null, "plus de sortie longue au plan");
    assert.equal(e({ reponse: { ...reponse, annulee: true } })?.etat, "question", "un « oui » repris repose la question");
    assert.equal(e({ reponse: { date: "2027-03-13", longue: false, prevueLe: "2027-03-14" } })?.etat, "question", "le « non » d'une autre semaine ne cache pas la question");
  });

  await test("une course à 0 km le jour prévu : ni question sans effet, ni mise à jour annoncée qui ne vient pas", () => {
    const seances = [{ date: S, sport: "run", distance_km: 12 }, { date: D, sport: "run", distance_km: 0 }, { date: S, sport: "bike", distance_km: 40 }], run = (s: unknown) => s === "run";
    const couruLe = couruParJour(seances, run), kmLe = kmParJour(seances, run), o = { today: D, kmLe, couruLe, prescriptions: posees };
    assert.equal(couruLe(D), true); assert.equal(couruParJour([{ date: D, sport: "bike" }], run)(D), false, "un vélo ne compte pas");
    assert.equal(etatLongueAvancee({ ...o, reponse: null }), null); assert.equal(etatLongueAvancee({ ...o, couruLe: undefined, reponse: null })?.etat, "question", "précondition");
    const reponse = { date: S, longue: true, prevueLe: D };
    assert.deepEqual(etatLongueAvancee({ ...o, reponse }), { etat: "notee", date: S, prevueLe: D, retiree: false, courue: true });
    assert.deepEqual(etatLongueAvancee({ ...o, couruLe: couruParJour(seances.slice(0, 1), run), reponse }), { etat: "notee", date: S, prevueLe: D, retiree: false });
    // Le soir même, la course d'aujourd'hui EST la sortie déclarée : la question se pose.
    assert.equal(etatLongueAvancee({ ...o, today: S, couruLe: couruParJour(seances.slice(0, 1), run), reponse: null })?.etat, "question");
  });

  /** Une base en mémoire : chaque écriture s'y voit, chaque opération peut tomber en panne. */
  function base(tables: Record<string, L[]>, panne?: (table: string, op: string) => boolean) {
    const admin = { from(t: string) {
      let op = "lire", ligne: L | null = null; const filtres: ((x: L) => boolean)[] = [], q: Record<string, unknown> = {};
      const v = (x: L, c: string) => (c.startsWith("data->>") ? (x.data as L)[c.slice(7)] : x[c]);
      for (const m of ["select", "order", "limit"]) q[m] = () => q;
      q.eq = (c: string, z: unknown) => { filtres.push((x) => v(x, c) === z); return q; };
      q.gte = (c: string, z: string) => { filtres.push((x) => String(v(x, c)) >= z); return q; };
      q.delete = () => { op = "retirer"; return q; }; q.insert = (l: L) => { op = "ecrire"; ligne = l; return q; }; q.update = (l: L) => { op = "modifier"; ligne = l; return q; };
      q.then = (ok: (r: unknown) => unknown) => {
        if (panne?.(t, op)) return Promise.resolve({ data: null, error: { code: "XX000", message: "panne" } }).then(ok);
        tables[t] ??= []; const pris = tables[t].filter((x) => filtres.every((f) => f(x)));
        if (op === "retirer") tables[t] = tables[t].filter((x) => !pris.includes(x));
        if (op === "ecrire") tables[t].push(ligne!);
        if (op === "modifier") pris.forEach((x) => Object.assign(x, ligne));
        return Promise.resolve({ data: pris, error: null }).then(ok);
      };
      return q;
    } } as unknown as SupabaseClient;
    return admin;
  }
  const depart = (): Record<string, L[]> => ({ workouts: [{ user_id: "u", date: S, sport: "run", distance_km: 11.9 }, { user_id: "v", date: S, sport: "run", distance_km: 30 }], notifications: [...posees.map((data) => ({ user_id: "u", type: "coach_session", data })), { user_id: "v", type: TYPE_LONGUE_AVANCEE, data: { date: S, longue: true, prevueLe: D } }] });
  await test("la réponse est enregistrée une seule fois, refait le plan quand il faut, et refuse ce que le serveur ne voit pas", async () => {
    const tables = depart(), plans: string[] = [], deps = { replanifier: (async (_: unknown, o: { apres: string }) => { plans.push(o.apres); return { processed: true }; }) as never };
    const rep = (date: string, longue: boolean | null, t = tables) => repondreLongue(base(t), { userId: "u", today: D, date, longue }, deps);
    const lignes = () => tables.notifications.filter((x) => x.user_id === "u" && x.type === TYPE_LONGUE_AVANCEE).map((x) => x.data);
    assert.equal((await rep("2027-03-18", true)).status, 409, "une date sans question"); assert.deepEqual(lignes(), []);
    assert.deepEqual(await rep(S, true), { status: 200, corps: { ok: true, replanifie: true } });
    assert.deepEqual(await rep(S, true), { status: 200, corps: { ok: true, replanifie: true } }, "double clic");
    assert.deepEqual(lignes(), [{ date: S, longue: true, prevueLe: D }]);
    assert.equal((await rep(S, false)).status, 409, "« Non » arrivé après le « oui » : ce n'est pas une annulation"); assert.equal(lignes().length, 1);
    assert.deepEqual(await rep(S, null), { status: 200, corps: { ok: true, replanifie: true } }, "annuler"); assert.deepEqual(lignes(), [{ date: S, longue: false, prevueLe: D, annulee: true }]);
    assert.equal((await rep(S, null)).status, 409, "deux fois « Annuler »");
    assert.equal(plans.length, 3); assert.equal((await rep(S, false)).status, 200, "la question revient, il répond non");
    assert.equal(plans.length, 3, "deux « oui » et une annulation refont le plan");
    assert.equal((await rep(S, true)).status, 409, "plus de question après un « non »");
    const neuf = depart(); await rep(S, false, neuf); assert.equal(plans.length, 3, "un premier « non » ne refait rien");
    // « Non » par erreur : « Annuler » l'efface sans refaire le plan, la question revient, et le « oui » passe.
    const non = () => neuf.notifications.filter((x) => x.user_id === "u" && x.type === TYPE_LONGUE_AVANCEE).map((x) => x.data);
    assert.deepEqual(await rep(S, false, neuf), { status: 200, corps: { ok: true } }, "« Non » en double clic"); assert.deepEqual(non(), [{ date: S, longue: false, prevueLe: D }]);
    assert.deepEqual(await rep(S, null, neuf), { status: 200, corps: { ok: true } }); assert.deepEqual(non(), []); assert.equal(plans.length, 3, "annuler un « non » ne refait rien");
    assert.ok(neuf.notifications.some((x) => x.user_id === "v" && x.type === TYPE_LONGUE_AVANCEE), "la réponse d'un autre coureur reste");
    assert.equal((await rep(S, null, neuf)).status, 409, "plus rien à annuler"); assert.equal((await rep(S, true, neuf)).status, 200); assert.equal(plans.length, 4);
    // Une course à 0 km le jour prévu : la question ne se pose plus, le serveur refuse aussi.
    const zero = depart(); zero.workouts.push({ user_id: "u", date: D, sport: "run", distance_km: 0 }); assert.equal((await rep(S, true, zero)).status, 409);
    assert.ok(tables.notifications.some((x) => x.user_id === "v" && x.type === TYPE_LONGUE_AVANCEE), "la réponse d'un autre coureur reste");
  });

  await test("chaque panne rend une erreur, sans refaire le plan", async () => {
    let plans = 0; const deps = { replanifier: (async () => { plans++; return { processed: true }; }) as never };
    for (const [t, op] of [["workouts", "lire"], ["notifications", "lire"], ["notifications", "retirer"], ["notifications", "ecrire"]]) {
      const r = await repondreLongue(base(depart(), (a, b) => a === t && b === op), { userId: "u", today: D, date: S, longue: true }, deps);
      assert.equal(r.status, 500, `${t} ${op}`); assert.equal(r.corps.code, "enregistrement");
    }
    assert.equal(plans, 0);
    // « Annuler » en panne : le « oui » reste, l'écran le montre encore, et un second essai passe.
    const t = depart(); t.notifications.unshift({ user_id: "u", type: TYPE_LONGUE_AVANCEE, data: { date: S, longue: true, prevueLe: D } });
    const annuler = (panne?: (a: string, b: string) => boolean) => repondreLongue(base(t, panne), { userId: "u", today: D, date: S, longue: null }, deps);
    assert.equal((await annuler((_, b) => b === "modifier")).status, 500); assert.ok(t.notifications.some((x) => x.user_id === "u" && x.type === TYPE_LONGUE_AVANCEE && (x.data as L).longue === true));
    assert.equal((await annuler((_, b) => b === "ecrire" || b === "retirer")).status, 200, "annuler tient en une écriture : il ne peut pas s'arrêter à moitié");
  });

  await test("« Annuler » un « non » en panne : erreur dite, le « non » reste", async () => {
    const t = depart(); t.notifications.unshift({ user_id: "u", type: TYPE_LONGUE_AVANCEE, data: { date: S, longue: false, prevueLe: D } });
    const r = await repondreLongue(base(t, (a, b) => a === "notifications" && b === "retirer"), { userId: "u", today: D, date: S, longue: null }, { replanifier: (async () => ({ processed: true })) as never });
    assert.equal(r.status, 500); assert.equal(r.corps.code, "enregistrement"); assert.ok(t.notifications.some((x) => x.user_id === "u" && x.type === TYPE_LONGUE_AVANCEE));
  });

  await test("la route lit l'identifiant dans la session et le jour du coureur ; l'accueil reçoit l'état calculé", () => {
    const code = (f: string) => readFileSync(f, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
    const route = code("src/app/api/coach/longue/route.ts"), accueil = code("src/app/dashboard/page.tsx");
    assert.match(route, /if \(!user\) return NextResponse\.json\([^;]*status: 401/);
    assert.match(route, /repondreLongue\(admin, \{ userId: user\.id, today, date: corps\.date, longue: corps\.longue \}\)/);
    assert.match(route, /const today = aujourdhui\(fuseauOuDefaut\(decodeURIComponent\(\(await cookies\(\)\)\.get\("pacevo_tz"\)/);
    assert.match(accueil, /longueRes\.error \|\| workoutsRes\.error \|\| streakPlanRes\.error \? null : etatLongueAvancee\(/);
    assert.match(accueil, /longueAvancee=\{longueAvancee\}/);
    assert.match(route, /typeof corps\?\.date !== "string" \|\| \(typeof corps\.longue !== "boolean" && corps\.longue !== null\)\) return NextResponse\.json\([^;]*status: 400/);
    assert.match(code("src/components/dashboard/BentoDashboard.tsx"), /\{longueAvancee && <LongueAvancee etat=\{longueAvancee\} \/>\}/);
    assert.match(code("src/lib/ai/coachContext.ts"), /if \(estUnePanne\(\{ error: eLongue \}\)\) throw new Error/, "réponse illisible : pas de plan bâti comme si de rien n'était");
    const coach = code("src/lib/ai/autoCoach.ts");
    assert.match(coach, /pasAvant: testVmaPasAvant\(ctx\.testVmaDesLe, ctx\.weekPlan\.longueAvancee, today\)/);
    assert.match(coach, /avantDepart: semaineCoupee, allegee: ctx\.weekPlan\.longueAvancee != null \|\| week !== semaineAvecTest,/, "le volume annoncé dépasse ce que la semaine allégée porte");
    assert.match(coach, /const ajuste = \{ \.\.\.ajusteBrut, week: apresLongueDeclaree\(ctx, ajusteBrut\.week, jourPlan\) \};/, "« décaler » et « échanger » repassent par l'allégement");
    const carte = code("src/components/dashboard/LongueAvancee.tsx");
    assert.match(carte, /etat\.etat === "notee" && reponse === "annuler"\) toast\.success\(j\.replanifie === true \? t\.annulee : t\.plusTard\)/, "plan pas refait : l'écran le dit");
    assert.match(carte, /const longue = reponse === "annuler" \? null : reponse === "oui";/); assert.match(carte, /body: JSON\.stringify\(\{ date: etat\.date, longue \}\)/);
    assert.match(carte, /if \(r\.status === 409\) toast\(t\.perimee\)/, "question périmée : l'écran le dit");
    assert.match(carte, /if \(r\.status !== 409 && \(!r\.ok \|\| !j\?\.ok\)\) \{ setErreur\(messageApi\(j, lang, t\.erreur\)\); return; \}/);
    assert.equal((carte.match(/\{erreur && <p role="alert"/g) ?? []).length, 2, "l'erreur se lit dans les deux états");
    assert.match(accueil, /etatLongueAvancee\(\{\s*today: streakToday, kmLe: kmParJour\([\s\S]*?couruLe: couruParJour\([\s\S]*?prescriptions: seancesDuPlan\(streakPlanRes\.data\),\s*reponse: lireLongueAvancee\(\(\(longueRes\.data/);
    assert.match(carte, /t\.plusTard\);\n\s*relire\(\(\) => router\.refresh\(\)\);\n/, "l'accueil est relu après chaque réponse"); assert.match(carte, /finally \{ setEnvoi\(null\); \}/, "les boutons se débloquent"); assert.equal((carte.match(/disabled=\{occupe\}/g) ?? []).length, 3, "les trois boutons attendent la relecture");
  });

  await test("le test VMA attend le troisième jour après la sortie longue déclarée", () => {
    assert.equal(testVmaPasAvant(null, undefined, S), null); assert.equal(testVmaPasAvant("2027-03-30", undefined, S), "2027-03-30");
    for (const [n, jour] of [[0, S], [1, D], [2, "2027-03-22"]] as const) assert.equal(testVmaPasAvant(null, n, jour), "2027-03-23");
    assert.equal(testVmaPasAvant("2027-03-30", 0, S), "2027-03-30"); assert.equal(testVmaPasAvant("2027-03-21", 0, S), "2027-03-23");
  });

  await test("la carte, dans les cinq langues : la question et ses deux boutons, puis la réponse et « Annuler »", () => {
    const rendu = (lang: string, etat: EtatLongue) => renderToStaticMarkup(createElement(AppRouterContext.Provider, { value: { refresh() {} } as never }, createElement(LanguageProvider, { initialLang: lang, dict: {} as never, children: createElement(LongueAvancee, { etat }) }))).replace(/<[^>]+>/g, "|");
    const vus = new Set<string>();
    for (const [lang, km, samedi] of [["fr", "11,9", "samedi"], ["en", "11.9", "Saturday"], ["de", "11,9", "Samstag"], ["es", "11,9", "sábado"], ["pt", "11,9", "no sábado"]]) {
      const q = rendu(lang, { etat: "question", date: S, km: 11.9, prevueLe: D }), n = rendu(lang, { etat: "notee", date: S, prevueLe: D, retiree: true }), a = rendu(lang, { etat: "notee", date: S, prevueLe: D, retiree: false });
      assert.ok(q.includes(`${km} km`) && q.includes(samedi) && n.includes(samedi), `${lang} : ${q}`); assert.notEqual(n, a);
      const g = rendu(lang, { etat: "gardee", date: S, prevueLe: D }), c = rendu(lang, { etat: "notee", date: S, prevueLe: D, retiree: false, courue: true });
      assert.ok(n.startsWith(c.split("|").filter(Boolean)[0]) || n.includes(c.split("|").filter(Boolean)[0]), `${lang} : ${c}`); assert.ok(c.length < a.length, `${lang} : aucune mise à jour annoncée`);
      const annuler = n.split("|").filter(Boolean).pop()!; assert.ok(g.includes(annuler) && c.includes(annuler), `${lang} : « Annuler » absent`);
      for (const x of [q, n, a, g, c]) { assert.doesNotMatch(x, /[{}]|undefined/); vus.add(x); }
    }
    assert.equal(vus.size, 25, "une langue retombe sur une autre");
  });
});
