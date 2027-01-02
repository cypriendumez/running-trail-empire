/** Les explications de SA semaine, et ce qu'il fait vraiment du plan (01/01/2027). Aucune séance ne change. */
import assert from "node:assert";
import { readFileSync } from "node:fs";
import { buildWeekPlan, type PlanDay } from "../src/lib/ai/autoPlan";
import { PLAN_T } from "../src/lib/ai/planI18n";
import { QUALITE_T } from "../src/lib/ai/qualityI18n";
import { courueHier, POURQUOI_T, pourquoiPersonnels } from "../src/lib/coach/pourquoiPerso";
import { SEMAINE_T } from "../src/lib/coach/pourquoiReposI18n";
import { decaleJour } from "../src/lib/streak/compute";
import { contexte, COURSE, horloge, J, sortie, Vraie, wd } from "./aides/rejeu-coach";

type L = Record<string, unknown>;
let ok = 0, ko = 0;
const test = async (nom: string, f: () => void | Promise<void>) => { try { await f(); ok++; console.log(`  ✓ ${nom}`); } catch (e) { ko++; console.log(`  ✗ ${nom}\n    ${(e as Error).message}`); } };
const km = (d: PlanDay) => Number((d.tags ?? []).find((t) => /^[\d,.]+ km$/.test(t))?.replace(",", ".").replace(" km", "") ?? 0);
const passe = (f: number[] | ((j: number) => number)) => Array.from({ length: 84 }, (_, i) => i - 84).map((j) => [j, typeof f === "function" ? f(j) : f[wd(j)]] as const).filter(([, k]) => k > 0).map(([j, k]) => sortie(j, k, false, `h${j}`));
const seance = (j: number, sessionType: string, tag: string) => ({ date: J(j), sessionType, tags: [tag] });
const plan = async (c: L[], regle: number | null, o: Parameters<typeof contexte>[2] = {}) => { horloge(Vraie.parse(`${J(o?.j ?? 0)}T06:00:00Z`)); const ctx = (await contexte(c, regle, o))!; return { ctx, plan: buildWeekPlan(ctx, new Date(`${J(o?.j ?? 0)}T12:00:00Z`)) }; };
const semaine = (ctx: Awaited<ReturnType<typeof contexte>>, j = 0) => pourquoiPersonnels(ctx, buildWeekPlan(ctx, new Date(`${J(j)}T12:00:00Z`)));

/** 0 ou 7 : les phrases qui parlent de la séance voisine ne se lisent qu'une semaine sur deux. */
const paire = (date: string) => (Math.floor((Date.parse(`${date}T12:00:00Z`) / 86400000 - 4) / 7) % 2 ? 7 : 0);

async function main() {
  horloge(Vraie.parse(`${J(0)}T06:00:00Z`));
  await test("les explications : même plan, moins de phrases répétées, cinq langues", async () => {
    const { ctx, plan: P } = await plan(passe((j) => ([2, 4, 6].includes(wd(j)) ? 10 : wd(j) === 0 ? 15 : 0)), 5), Q = pourquoiPersonnels(ctx, P), rep = (l: PlanDay[]) => { const c = l.filter((d) => COURSE.test(d.type)).map((d) => d.why); return c.length - new Set(c).size; };
    const sans = (l: PlanDay[]) => l.map(({ why: _w, i18n, ...r }) => ({ ...r, i18n: i18n && Object.fromEntries(Object.entries(i18n).map(([k, t]) => [k, { ...t, why: "" }])) })); assert.deepStrictEqual(sans(Q), sans(P)); assert.ok(rep(Q) <= rep(P)); assert.strictEqual(rep(Q), 0, Q.map((d) => d.why).join("\n"));
    assert.ok(Q.some((d, i) => d.why !== P[i].why));
    for (const l of ["en", "de", "es", "pt"] as const) Q.forEach((d, i) => assert.strictEqual(d.i18n?.[l]?.why !== P[i].i18n?.[l]?.why, d.why !== P[i].why, `${l}, ${d.type} : réécrit en français, pas ici (ou l'inverse)`));
    assert.match(POURQUOI_T.pt.apresDure(POURQUOI_T.pt.nom.VMA), /^No dia seguinte à tua sessão de VAM,/); assert.doesNotMatch(POURQUOI_T.pt.apresDure("x"), /fizeste/, "une séance prévue n'est pas dite faite");
    for (const d of Q) for (const t of [d.why, ...Object.values(d.i18n ?? {}).map((x) => x!.why)]) assert.ok(t && !/undefined|NaN|\[object/.test(t), t); assert.deepStrictEqual(Object.keys(POURQUOI_T).sort(), ["de", "en", "es", "fr", "pt"]);
    assert.deepStrictEqual(pourquoiPersonnels({ ...ctx, pilotageSensation: true }, P), P, "à la sensation : rien n'est réécrit"); assert.deepStrictEqual(pourquoiPersonnels(ctx, P), Q, "déterministe");
  });
  await test("les phrases ne contredisent pas la séance : côtes, footing qui finit plus vite, pas de « course » sans course, calendrier figé", async () => {
    const jour = (i: number, type: string, detail: string, why: string): PlanDay => ({ date: J(i), type, title: type, tags: ["9 km"], detail, why, i18n: {} }) as unknown as PlanDay, dure = (d: string) => jour(1, "VMA", `Échauffement 20 min progressif FC Z1→Z2 → Corps : ${d} → Retour au calme 10 min FC Z1.`, PLAN_T.fr.qualiteWhy);
    const { ctx } = await plan(passe((j) => (wd(j) === 0 ? 16 : [2, 4].includes(wd(j)) ? 10 : 0)), 3);
    for (const d of [QUALITE_T.fr.cotesCourtes(8), QUALITE_T.fr.cotesMoyennes(6), QUALITE_T.fr.cotesLongues(4)]) assert.ok(POURQUOI_T.fr.qualite["Côtes"].some((t) => pourquoiPersonnels(ctx, [dure(d)])[0].why.startsWith(t)), d);
    assert.ok(POURQUOI_T.fr.qualite.VMA.some((t) => pourquoiPersonnels(ctx, [dure(QUALITE_T.fr.vmaCourte(8, "3'30"))])[0].why.startsWith(t)));
    for (const d of [QUALITE_T.fr.cotesDescente(4)]) assert.strictEqual(pourquoiPersonnels(ctx, [dure(d)])[0].why, PLAN_T.fr.qualiteWhy, d);
    // Sans course au calendrier, « l'allure de ta course » n'existe pas.
    const spec = { ...dure("3×8 min"), type: "Spécifique" } as PlanDay, but = { race: "Dix", raceDate: J(40), distanceKm: 10 } as unknown as NonNullable<typeof ctx.objective>;
    assert.strictEqual(pourquoiPersonnels({ ...ctx, objective: null }, [spec])[0].why, PLAN_T.fr.qualiteWhy); assert.strictEqual(pourquoiPersonnels({ ...ctx, objective: but }, [spec])[0].why, PLAN_T.fr.qualiteWhy);
    assert.match(pourquoiPersonnels({ ...ctx, objective: but }, [{ ...spec, type: "VMA" } as PlanDay])[0].why, /\(Dix\)/); assert.ok(!/allure (de ta )?course|race pace|Wettkampftempo|ritmo d/.test(JSON.stringify(Object.values(POURQUOI_T).map((t) => [t.qualite, t.nom]))));
    // L'avertissement sur l'intensité n'est pas une phrase générique.
    const trop = { ...ctx, tooMuchIntensity: 35, causeIntensite: undefined } as typeof ctx, alerte = PLAN_T.fr.enduranceWhyTropIntense("35"), foot = (i: number) => jour(i, "Endurance", "Corps : 40 min.", alerte);
    for (const fin of ["", PLAN_T.fr.lignesDroites, PLAN_T.fr.footingProgressif]) assert.deepStrictEqual(pourquoiPersonnels(trop, [1, 2, 3, 4, 8].map((i) => ({ ...foot(i), detail: `Corps : 40 min.${fin}` }))).map((d) => d.why), Array(5).fill(alerte), "« ralentis » reste sous chaque footing");
    const facile = PLAN_T.fr.enduranceWhy(null), p = paire(J(2)), suite = (fin: string) => pourquoiPersonnels(ctx, [{ ...dure("8×400 m"), date: J(1 + p) }, jour(2 + p, "Endurance", `Corps : 40 min.${fin}`, facile)])[1].why;
    assert.match(suite(""), /Le lendemain de ta séance de VMA/); for (const fin of [PLAN_T.fr.footingProgressif, PLAN_T.fr.lignesDroites]) { assert.ok(!/ralentis|lendemain/i.test(suite(fin)), suite(fin)); assert.notStrictEqual(suite(fin), facile); }
    // Aujourd'hui est figé : le plan rebâti y pose une VMA que le coureur ne lit pas, et il a couru sa longue.
    const fige = pourquoiPersonnels(ctx, [{ ...dure("8×400 m"), date: J(1 + p) }, jour(2 + p, "Endurance", "Corps : 40 min.", facile)], "Sortie longue", J(2 + p)); assert.match(fige[1].why, /Le lendemain de ta sortie longue/); assert.strictEqual(fige[0].why, PLAN_T.fr.qualiteWhy, "un jour figé garde son texte"); assert.match(readFileSync("src/lib/ai/autoCoach.ts", "utf8"), /pourquoiPersonnels\(ctx,[\s\S]{0,900}: week, courueHier\(ctx, from\), from\);/, "le jour figé n'est plus transmis");
    // La séance dure d'hier se nomme, sans dire « VMA » de ce qui a pu être des côtes ; prévue mais pas courue, rien.
    assert.strictEqual(courueHier({ duresCourues: [{ date: J(1), type: "Seuil" }] }, J(2)), "Seuil"); assert.strictEqual(courueHier({ duresCourues: [{ date: J(1), type: "VMA" }], longuesCourues: [J(1)] }, J(2)), "Spécifique"); assert.strictEqual(courueHier({ longuesCourues: [J(1)] }, J(2)), "Sortie longue"); assert.strictEqual(courueHier({ duresCourues: [{ date: J(0), type: "Seuil" }] }, J(2)), null);
  });
  await test("renforcement et repos : cinq langues, aucune « course » à qui n'en a pas, rien de répété deux semaines de suite", async () => {
    const plat = (o: unknown): string[] => (typeof o === "string" ? [o] : typeof o === "function" ? [String((o as (...a: unknown[]) => string)("12", "x"))] : Object.values(o as L).flatMap(plat));
    for (const l of ["fr", "en", "de", "es", "pt"] as const) { const T = SEMAINE_T[l], t = plat(T); assert.strictEqual(t.length, plat(SEMAINE_T.fr).length, l); assert.strictEqual(new Set(t).size, t.length, l); for (const x of t) assert.ok(x.length > 20 && !/undefined|NaN|—/.test(x), `${l} : ${x}`); for (const ph of Object.values(T.renfo)) assert.notStrictEqual(ph[0], ph[1]); }
    const ctx = await contexte(passe([16, 0, 9, 8, 9, 0, 8]), 5, { vma: 16 }), P = semaine(ctx), R = P.find((d) => d.type === "Renfo")!; assert.ok(R && !R.why.includes(PLAN_T.fr.renfoWhy) && !/jour J|ta course/.test(R.why), R?.why);
    for (const l of ["en", "de", "es", "pt"] as const) assert.ok(!R.i18n![l]!.why.includes(PLAN_T[l].renfoWhy), l);
    for (const [cle, profil] of [["debut", { running_years: 0, level: "debutant" }], ["sansSaut", { injury_zones: ["tibia"] }]] as const) { const cx = await contexte(passe([6, 0, 4, 0, 5, 0, 0]), 3, { vma: 11, profil }), r = semaine(cx).filter((d) => d.type === "Renfo"); for (const d of r) assert.ok(!d.why.includes(PLAN_T.fr.renfoWhy), `${cle} : ${d.detail.slice(0, 40)} | ${d.why}`); }
    const E = { ...P.find((d) => d.type === "Endurance")!, date: J(3), why: PLAN_T.fr.enduranceWhy("40"), i18n: undefined }, un = (detail: string) => pourquoiPersonnels(ctx, [{ ...E, detail }])[0].why;
    assert.strictEqual(pourquoiPersonnels(ctx, [{ ...E, detail: "x" }, { ...E, date: J(5), detail: `x${PLAN_T.fr.lignesDroites}` }])[1].why, SEMAINE_T.fr.lignes); const lus = [0, 1, 2, 3].map((j) => pourquoiPersonnels(ctx, [{ ...E, date: J(j), detail: "x" }])[0].why); assert.strictEqual(new Set(lus).size, 4, "seul dans le plan, le footing du jour relit la même phrase"); assert.strictEqual(lus.filter((w) => w === E.why).length, 1, "un jour sur quatre donne le volume de la semaine");
    const avecDouleur = { ...R, why: PLAN_T.fr.renfoWhy, detail: R.detail + PLAN_T.fr.renfoDouleur }; assert.strictEqual(pourquoiPersonnels(ctx, [avecDouleur])[0].why, PLAN_T.fr.renfoWhy, "douleur signalée : la phrase reste");
    const Lg = P.find((d) => d.type === "Sortie longue")!, redite = [7, 14].map((j) => pourquoiPersonnels({ ...ctx, plusLongue30Km: km(Lg) }, [{ ...Lg, date: J(j), why: PLAN_T.fr.longWhy(String(km(Lg)).replace(".", ",")), i18n: undefined }])[0].why); assert.notStrictEqual(redite[0], redite[1], "même distance deux semaines de suite : deux phrases");
    const courte = { ...Lg, why: PLAN_T.fr.longWhy(String(km(Lg)).replace(".", ",")), i18n: undefined }; assert.strictEqual(pourquoiPersonnels({ ...ctx, plusLongue30Km: km(Lg) * 1.5 }, [courte])[0].why, courte.why, "raccourcie avant la course : pas « dans la limite de »");
    const w = P.map((d) => d.why); assert.strictEqual(new Set(w).size, w.length, w.join("\n"));
    assert.deepStrictEqual(pourquoiPersonnels({ ...ctx, consignes: {} as never }, buildWeekPlan(ctx, new Date(`${J(0)}T12:00:00Z`))).find((d) => d.type === "Renfo")!.why, PLAN_T.fr.renfoWhy, "sous consignes du kiné, rien n'est réécrit");
  });
  await test("dans la même semaine, deux phrases différentes pour deux séances semblables", async () => {
    const { ctx, plan: P } = await plan(passe([15, 0, 9, 0, 9, 0, 9]), 4, { vma: 15 }); assert.strictEqual(ctx.plusLongue30Km, 15);
    // Deux renforcements, deux footings sans voisin dans la même semaine : deux phrases chacun.
    const R = P.find((d) => d.type === "Renfo")!, [r1, r2] = pourquoiPersonnels(ctx, [{ ...R, date: J(1) }, { ...R, date: J(4) }]); assert.notStrictEqual(r1.why, r2.why);
    const F = { ...P.find((d) => d.type === "Endurance")!, detail: "Corps : 40 min.", why: PLAN_T.fr.enduranceWhy(null), i18n: undefined }, [, f2, f3] = pourquoiPersonnels(ctx, [0, 2, 4].map((j) => ({ ...F, date: J(Array.from({ length: 7 }, (_, k) => k).find((k) => wd(k) === 1)! + j) }))); assert.notStrictEqual(f2.why, f3.why);
  });
  await test("rien de faux : distance jamais courue, chrono hors de portée, conseil Premium coupé, formats de séance, douleur", async () => {
    const c = passe([15, 0, 9, 0, 9, 0, 9]), { ctx, plan: P } = await plan(c, 4, { vma: 15 }), L = P.find((d) => d.type === "Sortie longue")!, E = P.find((d) => d.type === "Endurance")!;
    const un = (x: typeof ctx, d: typeof L) => pourquoiPersonnels(x, [d])[0].why, longue = { ...L, detail: "Corps : 13 km.", tags: ["13 km"], why: PLAN_T.fr.longWhy("13"), i18n: undefined } as typeof L;
    // 13 km pour 12,6 courus : ni « dans la limite de », ni « déjà couverte », une semaine comme l'autre.
    for (const j of [0, 7]) { const w = un({ ...ctx, plusLongue30Km: 12.6 }, { ...longue, date: decaleJour(L.date, j) }); assert.ok(/12,6/.test(w) && !/limite de|déjà couvert/.test(w), w); }
    const course = { ...ctx, objective: { race: "10 km test", raceDate: J(50), distanceKm: 10, targetTime: "35:00" } } as unknown as typeof ctx;
    const spec = { ...L, type: "Spécifique", detail: "Corps : 5×1 km à l'allure visée.", why: PLAN_T.fr.qualiteWhy, i18n: undefined } as typeof L;
    // Spécifique : plus lente que la course visée, sans chrono, ou posée après elle ; elle garde sa phrase, et le footing voisin ne parle pas d'allure de course.
    assert.strictEqual(un(course, spec), PLAN_T.fr.qualiteWhy);
    const spec2 = { ...spec, date: J(2 + paire(J(2))) } as typeof L; while (new Date(spec2.date).getUTCDay() !== 3) spec2.date = decaleJour(spec2.date, new Date(spec2.date).getUTCDay() === 0 || new Date(spec2.date).getUTCDay() > 3 ? -1 : 1);
    for (const n of [-1, 1]) { const F = { ...E, detail: "Corps : 40 min.", date: decaleJour(spec2.date, n), why: PLAN_T.fr.enduranceWhy(null), i18n: undefined } as typeof E, w = pourquoiPersonnels(course, [F, spec2].sort((a, b) => a.date.localeCompare(b.date))).find((d) => d.type === "Endurance")!.why; assert.ok(/ta séance exigeante/.test(w), w); }
    // 13,97 km courus, 14 prévus : les deux s'affichent « 14 », ce n'est pas un pas de plus. Bien au-delà de ce qu'on a vu, ou quand le motif en parle déjà : phrase ordinaire.
    const w14 = { ...longue, detail: "Corps : 14 km.", tags: ["14 km"], why: PLAN_T.fr.longWhy("14") } as typeof L; for (const j of [0, 7]) assert.ok(!/celle-ci en fait/.test(un({ ...ctx, plusLongue30Km: 13.97 }, { ...w14, date: decaleJour(L.date, j) })));
    assert.strictEqual(un({ ...ctx, plusLongue30Km: 8 }, w14), w14.why); const note = { ...w14, why: w14.why + PLAN_T.fr.longPasDeSaut }; assert.strictEqual(un({ ...ctx, plusLongue30Km: 13 }, note), note.why);
    // Un conseil a déjà rempli la place : la phrase ordinaire reste, rien ne sera coupé.
    const plein = PLAN_T.fr.qualiteWhy + " " + "x".repeat(699 - PLAN_T.fr.qualiteWhy.length); assert.strictEqual(un(course, { ...spec, type: "VMA", detail: "Corps : 8×400 m.", why: plein }), plein);
    // Petit volume : 3 km courus, 4 prévus, un tiers de plus n'est pas « un petit pas ».
    const w4 = { ...longue, tags: ["4 km"], why: PLAN_T.fr.longWhy("4") } as typeof L; assert.strictEqual(un({ ...ctx, plusLongue30Km: 3 }, w4), w4.why); assert.match(un({ ...ctx, plusLongue30Km: 13 }, w14), /celle-ci en fait 14/);
    // La phrase vaut pour tous les formats : 3×1000 m ne sont pas des « efforts courts », des côtes vives cherchent bien la vitesse.
    for (const t of Object.values(POURQUOI_T)) { assert.ok(!/\bcourts\b|short|kurze|cortos|curtos/i.test(t.qualite.VMA.join()), t.qualite.VMA.join()); assert.ok(!/pas la vitesse|not for speed|nicht die Gesch|no la velocidad|não a velocidade/.test(t.qualite["Côtes"].join())); }
    // « Jambes lourdes, c'est normal » : jamais avec une douleur en cours.
    longue.date = J(0); while (wd(Math.round((Date.parse(longue.date) - Date.parse(J(0))) / 864e5)) !== 2) longue.date = decaleJour(longue.date, 1); longue.date = decaleJour(longue.date, paire(longue.date));
    const apres = { ...E, detail: "Corps : 40 min.", date: decaleJour(longue.date, 1), why: PLAN_T.fr.enduranceWhy(null), i18n: undefined } as typeof E, lendemain = (x: typeof ctx) => pourquoiPersonnels(x, [longue, apres])[1].why;
    assert.match(lendemain(ctx), /jambes sont lourdes/); assert.strictEqual(lendemain({ ...ctx, douleursActives: ["Genou gauche"] }), apres.why); assert.strictEqual(un({ ...ctx, plusLongue30Km: 13, douleursActives: ["Genou gauche"] }, w14), w14.why, "pas « un petit pas de plus » avec une gêne");
  });
  await test("le coureur lit sa séance LE JOUR MÊME : six semaines, le plan refait chaque matin, pas le même footing à chaque fois", async () => {
    const c = passe([15, 8, 9, 0, 9, 0, 9]); const lus: string[] = [], sans: string[] = []; const notes: L[] = []; let hierDit = 0;
    for (let j = 0; j < 42; j++) {
      horloge(Vraie.parse(`${J(j)}T06:00:00Z`)); const ctx = (await contexte(c, 5, { j, vma: 15, notifications: [...notes].reverse() }))!, P = buildWeekPlan(ctx, new Date(`${J(j)}T12:00:00Z`)), Q = pourquoiPersonnels(ctx, P, courueHier(ctx, J(j)), J(j));
      for (const d of Q.filter((d) => d.date === J(j))) {
        notes.push({ user_id: "u", type: "coach_session", created_at: `${J(j)}T05:00:00Z`, data: { date: d.date, sessionType: d.type, tags: d.tags } });
        if (d.type === "Endurance") { lus.push(d.why); sans.push(P.find((x) => x.date === J(j) && x.type === "Endurance")!.why); if (/Le lendemain de ta séance/.test(d.why)) hierDit++; }
        if (COURSE.test(d.type)) c.push(sortie(j, km(d) || 8, /VMA|Seuil|Spé|Côtes/.test(d.type), `f${j}`));
      }
    }
    const generique = (w: string) => w.includes(PLAN_T.fr.enduranceWhy("§").split("§")[0]); assert.ok(lus.length >= 8, `${lus.length} footings lus`); assert.ok(sans.every(generique));
    assert.ok(lus.filter(generique).length <= lus.length / 3, `« socle aérobie » lu ${lus.filter(generique).length} fois sur ${lus.length}`); assert.ok(lus.every((w, i) => !i || w !== lus[i - 1]), "deux footings de suite, même phrase"); assert.ok(new Set(lus).size >= 4, [...new Set(lus)].join("\n")); console.log(`    ${lus.length} footings, ${new Set(lus).size} phrases, lendemain de dure dit ${hierDit} fois`);
  });
  await test("une course mise à part par le plan reste sa plus longue sortie : on ne lui en annonce pas une plus petite", async () => {
    const profil = { km_semaine_declare: 35, longue_declaree_km: 16, km_semaine_declare_le: J(-2) }, lu = async (course: number) => { horloge(Vraie.parse(`${J(20)}T06:00:00Z`)); return (await contexte([sortie(-3, course, true, "c"), ...[3, 6, 9, 12, 15, 18].map((j) => sortie(j, 8, false, `f${j}`))], 3, { j: 20, vma: 15, profil }))!.plusLongue30Km; };
    assert.strictEqual(await lu(32), undefined); assert.strictEqual(await lu(7), 8, "prémisse : sans longue course, elle est connue"); horloge(Vraie.parse(`${J(0)}T06:00:00Z`));
  });
  await test("séances voisines, échéance, avis médical, journée double", async () => {
    const { ctx, plan: P } = await plan(passe([15, 0, 9, 0, 9, 0, 9]), 4, { vma: 15 }), jour = (date: string, type: string, why: string, detail = "Corps : 40 min.", plus: L = {}) => ({ ...P[0], date, type, detail, why, i18n: undefined, moment: undefined, ...plus }) as unknown as PlanDay;
    const lundi = decaleJour(J(0), (8 - wd(0)) % 7), p = paire(lundi), d = (n: number, sem = 0) => decaleJour(lundi, n + p + sem), dure = (n: number, plus: L = {}, detail = "Corps : 8×400 m.") => jour(d(n), "VMA", PLAN_T.fr.qualiteWhy, detail, plus), lit = (x: PlanDay[], c = ctx) => pourquoiPersonnels(c, x).map((y) => y.why);
    for (const [a, b] of [[0, 2], [1, 3], [2, 4]]) { const [x, y] = lit([dure(a), dure(b)]); assert.notStrictEqual(x, y, `deux séances dures de la même semaine, jours ${a} et ${b}`); }
    const but = (n: number) => ({ ...ctx, objective: { race: "Dix", raceDate: d(n), distanceKm: 10 } }) as unknown as typeof ctx, dites = (n: number) => lit([dure(1), dure(3)], but(n)).filter((w) => /\(Dix\)/.test(w)).length;
    assert.strictEqual(dites(40), 1, "l'échéance se dit une fois par plan"); assert.strictEqual(dites(8), 0, "trop proche"); assert.strictEqual(dites(160), 0, "trop loin");
    for (const t of ["Effort de course", "Allure marathon"]) assert.deepStrictEqual(lit([dure(1, {}, `Échauffement → Corps : ${t} : 3×10 min à l'effort`)]), [PLAN_T.fr.qualiteWhy], t);
    assert.deepStrictEqual(lit([dure(1, { moment: "matin" })]), [PLAN_T.fr.qualiteWhy], "journée à deux séances"); assert.deepStrictEqual(lit([dure(1)], { ...ctx, aptitude: { attente: true } } as unknown as typeof ctx), [PLAN_T.fr.qualiteWhy], "avis médical attendu");
    const mal = { ...ctx, douleursActives: ["Genou gauche"] } as typeof ctx, repos = (sem: number) => [jour(d(2, sem), "Repos", PLAN_T.fr.reposCompletWhy), { ...dure(3), date: d(3, sem) }];
    assert.strictEqual(lit(repos(0))[0], SEMAINE_T.fr.avantDure); assert.ok(SEMAINE_T.fr.simple.includes(lit(repos(7))[0]), "une semaine sur deux, rien sur la séance voisine"); assert.ok(SEMAINE_T.fr.simple.includes(lit(repos(0), mal)[0]), "avec une douleur, la séance du lendemain n'est pas annoncée");
    const apres = [dure(1), jour(d(2), "Repos", PLAN_T.fr.reposCompletWhy)]; assert.strictEqual(lit(apres)[1], SEMAINE_T.fr.apresDure); assert.ok(SEMAINE_T.fr.simple.includes(lit(apres, mal)[1]), "ni celle de la veille");
    const F = jour(d(2), "Endurance", PLAN_T.fr.enduranceWhy(null)); assert.match(lit([F, dure(3)])[0], /VMA/); assert.strictEqual(lit([F, dure(3)], mal)[0], F.why, "footing : pareil");
  });
  await test("la séance dure d'hier n'est connue que prévue ET courue dure", async () => {
    horloge(Vraie.parse(`${J(0)}T06:00:00Z`)); const notif = (t: string) => [{ user_id: "u", type: "coach_session", created_at: `${J(-1)}T05:00:00Z`, data: { date: J(-1), sessionType: t, tags: ["9 km"] } }], c = passe([15, 8, 9, 8, 9, 0, 9]).filter((x) => String((x as L).date).slice(0, 10) !== J(-1));
    const lu = async (dur: boolean, t: string, km = 9) => (await contexte([...c, sortie(-1, km, dur, "hier")], 6, { vma: 15, notifications: notif(t) }))!.duresCourues;
    assert.deepStrictEqual(await lu(true, "Seuil"), [{ date: J(-1), type: "Seuil" }]); assert.strictEqual(await lu(false, "Seuil"), undefined, "courue facile"); assert.strictEqual(await lu(true, "Seuil", 3), undefined, "trois kilomètres vite ne sont pas la séance"); assert.ok(await lu(true, "Seuil", 7)); assert.strictEqual(await lu(true, "Endurance"), undefined, "pas prévue dure");
    // Bout en bout : elle arrive jusqu'au footing du jour, une semaine sur deux.
    const j = paire(J(0)); horloge(Vraie.parse(`${J(j)}T06:00:00Z`)); const cx = (await contexte([...passe([15, 8, 9, 8, 9, 0, 9]), ...Array.from({ length: j }, (_, k) => sortie(k, 9, k === j - 1, `s${k}`)), ...(j ? [] : [sortie(-1, 9, true, "hier")])], 6, { j, vma: 15, notifications: [{ user_id: "u", type: "coach_session", created_at: `${J(j - 1)}T05:00:00Z`, data: { date: J(j - 1), sessionType: "Seuil", tags: ["9 km"] } }] }))!;
    const F = { ...buildWeekPlan(cx, new Date(`${J(j)}T12:00:00Z`))[0], date: J(j), type: "Endurance", detail: "Corps : 40 min.", why: PLAN_T.fr.enduranceWhy(null), i18n: undefined, moment: undefined } as unknown as PlanDay; assert.match(pourquoiPersonnels(cx, [F], courueHier(cx, J(j)), J(j))[0].why, /Le lendemain de ta séance au seuil/i);
  });
  console.log(`\n${ok} réussis, ${ko} échoués`); if (ko) process.exit(1);
}
void main();
