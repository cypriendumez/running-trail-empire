/**
 * LE PLAN ENVOYÉ À GARMIN EN DIRECT, figé le 25/12/2026.
 *  · la séance Garmin dit la même chose que celle d'intervals.icu, étape par étape, et rien n'est amputé ;
 *  · aucune zone cardiaque inventée ; · rien sans l'accord d'envoi ; · jamais deux séances le même jour ;
 *  · on ne retire que ce que Pacevo a posé, et rien de passé ; · inchangé = aucun appel.
 *   npx tsx tests/garmin-plan.test.ts
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { QUALITE_T } from "../src/lib/ai/qualityI18n";
import { PLAN_T } from "../src/lib/ai/planI18n";
import { buildWorkoutDescription } from "../src/lib/watch/intervals";
import { seanceGarminDe, testVmaGarmin, versGarmin, type SeanceGarmin } from "../src/lib/garmin/seance";
import { alignerPlan, envoyerPlanGarmin, type SeanceVoulue } from "../src/lib/garmin/plan";
import { seanceDefi, seanceEditeur } from "../src/lib/garmin/envoiDirect";
import { TEST_VMA_REFAIT } from "../src/lib/coach/testVmaDemande";
import { rendreAccesGarmin } from "../src/lib/garmin/retrait";
import type { LiaisonGarmin } from "../src/lib/garmin/liaison";
import { champsConsentement } from "../src/lib/auth/consentement";
import type { CiblesFc } from "../src/lib/coach/fcCible";

const ROOT = join(import.meta.dirname, "..");
let passed = 0; const fails: string[] = [];
async function test(nom: string, fn: () => void | Promise<void>) {
  try { await fn(); passed++; console.log(`  ✓ ${nom}`); }
  catch (e) { fails.push(`${nom} — ${(e as Error).message.split("\n")[0]}`); console.log(`  ✗ ${nom}`); }
}
const code = (c: string) => readFileSync(join(ROOT, c), "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
const Q = QUALITE_T.fr, P = PLAN_T.fr;
const FC = { endurance: { lo: 143, hi: 153 }, recup: { lo: 125, hi: 135 }, plafondFooting: 158 } as CiblesFc;
const opts = (ciblesFc: CiblesFc | null) => ({ objectif: null, vma: 17, warmMin: 15, coolMin: 10, ciblesFc });
const qualite = (c: string) => P.qualiteDetail(20, c, 10, false, false, false);
const etapes = (s: SeanceGarmin | null) => { assert.ok(s, "séance absente"); return s.segments[0].steps; };

/** Garmin et la base de poche, ensemble : ce qui est au calendrier, ce qui est noté, et chaque appel. */
function monde(o: { accord?: boolean; lignes?: Record<string, unknown>[]; panne?: (m: string, u: string) => number | null; erreurLecture?: boolean; erreurInsert?: string; relie?: boolean; sante?: "accord" | "absent" | "panne"; erreurBase?: { op: string; code: string } } = {}) {
  const l: LiaisonGarmin = { user_id: "u-1", garmin_user_id: "abcdef0123456789", jeton: "jeton", jeton_expire_le: new Date(Date.now() + 3600_000).toISOString(), renouvellement: "r", renouvellement_expire_le: "", autorisations: null, reliee_le: "", derniere_reception: null, envoi_accepte_le: o.accord === false ? null : "2026-12-20T00:00:00Z" };
  const lignes = o.lignes ?? []; const appels: string[] = []; const seances = new Map<string, SeanceGarmin>(); const agenda = new Map<string, { workoutId: number; date: string }>();
  let n = 100;
  const f = (async (u: unknown, i?: RequestInit) => {
    const url = String(u), m = i?.method ?? "GET"; appels.push(`${m} ${url.replace("https://apis.garmin.com", "")}`);
    const p = o.panne?.(m, url); if (p === 0) throw new Error("fetch failed"); if (p) return new Response(null, { status: p });
    const id = url.split("/").pop()!;
    if (m === "DELETE") { const t = url.includes("/schedule/") ? agenda : seances; return new Response(null, { status: t.delete(id) ? 204 : 404 }); }
    const c = JSON.parse(String(i?.body)); const neuf = ++n;
    if (url.includes("schedule")) { agenda.set(String(neuf), c); return Response.json({ scheduleId: neuf, ...c }); }
    seances.set(String(neuf), c); return Response.json({ workoutId: neuf, ...c });
  }) as typeof fetch;
  const admin = { auth: { admin: { getUserById: async () => o.sante === "panne" ? { data: null, error: { message: "fetch failed", status: 503 } } : { data: { user: { app_metadata: o.sante === "absent" ? {} : champsConsentement("ecran") } }, error: null } } }, from(table: string) {
    let op = "select", v: Record<string, unknown> = {}; const ou: ((r: Record<string, unknown>) => boolean)[] = [];
    const fin = () => {
      if (table === "garmin_liaisons" && op === "update") { Object.assign(l, v); return { data: null, error: null }; }
      if (table === "garmin_liaisons") return { data: o.relie === false ? null : l, error: null };
      if (table !== "garmin_seances") return { data: [], error: null };
      const cibles = lignes.filter((r) => ou.every((x) => x(r)));
      if (op === "select") return o.erreurLecture ? { data: null, error: { code: "57014", message: "x" } } : { data: cibles.map((r) => ({ ...r })), error: null };
      if (o.erreurBase?.op === op) return { data: null, error: { code: o.erreurBase.code, message: "x" }, status: 400 };
      if (op === "insert") { if (o.erreurInsert) return { data: null, error: { code: o.erreurInsert, message: "x" } }; if (lignes.some((r) => r.date === v.date && r.creneau === v.creneau)) return { data: null, error: { code: "23505", message: "clé primaire" } }; lignes.push({ ...v }); }
      if (op === "update") { cibles.forEach((r) => Object.assign(r, v)); return { data: cibles.map((r) => ({ ...r })), error: null }; }
      if (op === "delete") cibles.forEach((r) => lignes.splice(lignes.indexOf(r), 1));
      return { data: null, error: null };
    };
    const q: Record<string, unknown> = {};
    for (const m of ["select", "limit", "is", "order"]) q[m] = () => q;
    Object.assign(q, { eq: (c: string, x: unknown) => { ou.push((r) => r[c] === x); return q; }, gte: (c: string, x: string) => { ou.push((r) => String(r[c]) >= x); return q; },
      insert: (x: Record<string, unknown>) => { op = "insert"; v = x; return q; }, update: (x: Record<string, unknown>) => { op = "update"; v = x; return q; }, delete: () => { op = "delete"; return q; },
      maybeSingle: async () => fin(), then: (ok: (x: unknown) => unknown) => Promise.resolve(fin()).then(ok) });
    return q;
  } } as never;
  return { l, f, admin, lignes, appels, seances, agenda, vider: () => { appels.length = 0; } };
}
const conf = { clientId: "c", clientSecret: "s", cleAlertes: "k".repeat(40) };
const footing = seanceGarminDe({ title: P.enduranceTitre, detail: P.enduranceDetail(15, P.kmEtTemps("8", "49 min"), " (~6'10/km)", 10, "", false, ""), type: "Endurance Z2" }, opts(FC))!;
const vma = seanceGarminDe({ title: "Séance VMA", detail: qualite(Q.vmaCourte(10, "3'20")), type: "VMA Qualité" }, opts(FC))!;
const J = (n: number) => `2026-12-${20 + n}`;
const v = (n: number, seance = footing, creneau?: "matin" | "soir"): SeanceVoulue => ({ date: J(n), seance, creneau });

async function main() {
  console.log("La séance");
  await test("chaque gabarit de qualité passe entier : autant d'étapes et la même durée que chez intervals.icu", () => {
    const corps = [Q.vmaCourte(10, "3'20"), Q.vmaMoyenne(7, "3'20"), Q.pyramide("3'20"), Q.trenteTrente(12, "3'20"), Q.vmaDeuxBlocs(6, "3'20"), Q.seuilFractionne(3, 8, "4'10"), Q.overUnder(3, 6, "4'25", "4'10"), Q.seuilProgressif(24, "4'30", "4'10"), Q.tempoLongSous(30, "4'25"), Q.spec1km("10 km", 5, "4'00"), Q.cotesCourtes(10), Q.maraBloc20("4'45"), Q.maraSansAllure];
    for (const c of corps) for (const fc of [FC, null]) {
      const type = /VMA|côte|m à|30 s/i.test(c) ? "VMA Qualité" : "Seuil Qualité";
      const ref = buildWorkoutDescription("Séance", qualite(c), type, null, 17, 15, 10, fc ? "Garmin" : null, fc && { ...fc, maxMontre: 200 });
      assert.ok(ref, c);
      const lignes = ref.description.split("\n").filter((x) => x.startsWith("- "));
      const e = etapes(seanceGarminDe({ title: "Séance", detail: qualite(c), type }, opts(fc)));
      assert.equal(e.length, lignes.length, c);
      const sec = (x: string) => { const m = / (\d+)(m|s) /.exec(` ${x} `)!; return Number(m[1]) * (m[2] === "m" ? 60 : 1); };
      assert.equal(e.reduce((t, x) => t + x.durationValue, 0), lignes.reduce((t, x) => t + sec(x), 0), c);
      assert.deepEqual(e.map((x) => x.stepOrder), e.map((_, i) => i + 1));
    }
  });
  await test("battements EXACTS, allure en m/s dans le bon sens, rôle de chaque étape", () => {
    const [w, c, r] = etapes(footing);
    assert.deepEqual([w.targetValueLow, w.targetValueHigh, w.intensity, w.durationValue], [125, 135, "WARMUP", 900]);
    assert.deepEqual([c.targetType, c.targetValueLow, c.targetValueHigh, c.durationValue], ["HEART_RATE", 143, 153, 49 * 60]);
    assert.equal(r.intensity, "COOLDOWN");
    const effort = etapes(vma)[1];
    assert.equal(effort.targetType, "PACE"); assert.equal(effort.intensity, "INTERVAL");
    // 3'20/km ± 5 s : de 205 s (4,878 m/s) à 195 s (5,1282 m/s).
    assert.deepEqual([effort.targetValueLow, effort.targetValueHigh], [4.878, 5.1282]);
    assert.equal(etapes(vma)[2].intensity, "RECOVERY");
  });
  await test("FC inconnue : une zone reste écrite, jamais envoyée comme cible", () => {
    const e = etapes(seanceGarminDe({ title: "Récupération", detail: P.recupDetail(15, 10, 25), type: "Récup Récup Z1" }, opts(null)));
    assert.ok(e.every((x) => x.targetType === "OPEN" && x.targetValueLow === null)); assert.match(e[1].description, /Zone 1/);
  });
  await test("distances en mètres, vélo, test VMA chronométré", () => {
    const l = etapes(seanceGarminDe({ title: P.longTitre, detail: P.longDetail(15, P.kmEtTemps("16", null), "", 10, ""), type: "Sortie longue Long Z2" }, { ...opts(null), vma: null }));
    assert.deepEqual([l[1].durationType, l[1].durationValue], ["DISTANCE", 16000]);
    const veille = etapes(seanceGarminDe({ title: P.veilleTitre, detail: P.veilleDetail, type: "Récup Récup Veille de course" }, opts(FC)));
    assert.ok(veille.some((x) => x.durationType === "DISTANCE" && x.durationValue === 80 && x.targetType === "OPEN"));
    assert.equal(versGarmin({ name: "x", sport: "Ride", description: "n\n\n- 40m Z2 HR Vélo" })!.sport, "CYCLING");
    assert.deepEqual(etapes(testVmaGarmin("Test VMA")).map((x) => x.durationValue), [900, 360, 600]);
  });
  await test("rien à courir, ligne illisible ou plus de 100 étapes : rien ne part", () => {
    assert.equal(seanceGarminDe({ title: "Repos", detail: "", type: "Repos" }, opts(FC)), null);
    assert.equal(seanceGarminDe({ title: P.courseTitre("Marathon"), detail: P.courseDetail("4'58"), type: "Course Course 42.2 km" }, opts(FC)), null);
    assert.equal(versGarmin({ name: "x", sport: "Run", description: "n\n\n- 10m Z1 HR a\n- n'importe quoi" }), null);
    assert.equal(versGarmin({ name: "x", sport: "Run", description: "n\n\n" + Array(101).fill("- 1m Z1 HR a").join("\n") }), null);
  });

  console.log("\nL'envoi");
  await test("posé, noté, à la bonne date ; repassé à l'identique, aucun appel", async () => {
    const m = monde();
    assert.deepEqual(await alignerPlan(m.admin, "t", m.l, [v(6), v(7, vma)], J(5), m.f), { envoyees: 2, posees: 2, retirees: 0, echecs: [] });
    assert.deepEqual([...m.agenda.values()].map((x) => x.date), [J(6), J(7)]); assert.ok(m.lignes.every((x) => x.schedule_id));
    m.vider(); assert.equal((await alignerPlan(m.admin, "t", m.l, [v(6), v(7, vma)], J(5), m.f)).envoyees, 2); assert.deepEqual(m.appels, []);
  });
  await test("séance changée : l'ancienne s'en va avant ; jour devenu repos : retirée ; le passé ne bouge pas", async () => {
    const m = monde(); await alignerPlan(m.admin, "t", m.l, [v(4), v(6), v(7)], J(4), m.f);
    const r = await alignerPlan(m.admin, "t", m.l, [v(6, vma)], J(5), m.f);
    assert.deepEqual([r.envoyees, r.retirees], [1, 2]);
    assert.deepEqual([...m.agenda.values()].map((x) => x.date).sort(), [J(4), J(6)]); assert.equal(m.seances.size, 2);
  });
  await test("matin et soir vivent ensemble", async () => {
    const m = monde(); await alignerPlan(m.admin, "t", m.l, [v(6, footing, "matin"), v(6, vma, "soir")], J(5), m.f);
    assert.equal(m.agenda.size, 2); assert.equal(m.lignes.length, 2);
  });
  await test("⚠️ l'ancienne n'a pas pu partir : la nouvelle n'est pas posée par-dessus", async () => {
    let casse = false; const m = monde({ panne: (x) => (casse && x === "DELETE" ? 400 : null) });
    await alignerPlan(m.admin, "t", m.l, [v(6)], J(5), m.f); casse = true; m.vider();
    const r = await alignerPlan(m.admin, "t", m.l, [v(6, vma)], J(5), m.f);
    assert.equal(r.echecs.length, 1); assert.ok(!m.appels.some((a) => a.startsWith("POST"))); assert.equal(m.agenda.size, 1);
  });
  await test("⚠️ séances posées illisibles : rien ne part (sinon tout serait doublé)", async () => {
    const m = monde({ erreurLecture: true }); const r = await alignerPlan(m.admin, "t", m.l, [v(6)], J(5), m.f);
    assert.equal(r.echecs[0].reste, true); assert.deepEqual(m.appels, []);
  });
  await test("séance non notée : elle est retirée de Garmin, pas abandonnée", async () => {
    for (const c of ["57014", "23505"]) { const m = monde({ erreurInsert: c }); await alignerPlan(m.admin, "t", m.l, [v(6)], J(5), m.f); assert.equal(m.seances.size, 0, c); assert.equal(m.agenda.size, 0, c); }
  });
  await test("agenda en panne : le passage suivant répare, sans doublon", async () => {
    let casse = true; const m = monde({ panne: (x, u) => (casse && u.includes("schedule") ? 503 : null) });
    assert.equal((await alignerPlan(m.admin, "t", m.l, [v(6)], J(5), m.f)).envoyees, 0);
    casse = false; assert.equal((await alignerPlan(m.admin, "t", m.l, [v(6)], J(5), m.f)).envoyees, 1);
    assert.equal(m.seances.size, 1); assert.equal(m.agenda.size, 1); assert.equal(m.lignes.length, 1);
  });
  await test("trop d'appels (429) : on s'arrête ; une séance refusée (400) n'arrête pas les autres", async () => {
    const a = monde({ panne: () => 429 }); await alignerPlan(a.admin, "t", a.l, [v(6), v(7)], J(5), a.f); assert.equal(a.appels.length, 1);
    let i = 0; const b = monde({ panne: (x, u) => (u.includes("workoutportal") && i++ === 0 ? 400 : null) });
    assert.equal((await alignerPlan(b.admin, "t", b.l, [v(6), v(7)], J(5), b.f)).envoyees, 1);
  });
  await test("relié à un autre compte Garmin : la séance est reposée", async () => {
    const m = monde(); await alignerPlan(m.admin, "t", m.l, [v(6)], J(5), m.f); m.vider();
    await alignerPlan(m.admin, "t", { ...m.l, garmin_user_id: "autre-compte-1" }, [v(6)], J(5), m.f); assert.ok(m.appels.some((a) => a.startsWith("POST")));
  });

  await test("le défi vit à côté du plan : le coach n'y touche pas, l'avis médical et le retrait l'emportent", async () => {
    const defi = { date: J(6), creneau: "defi" as const, seance: vma };
    const m = monde(); await alignerPlan(m.admin, "t", m.l, [v(6), v(7)], J(5), m.f);
    await alignerPlan(m.admin, "t", m.l, [defi], J(6), m.f, { jours: [] }); assert.equal(m.agenda.size, 3, "le défi retire le plan");
    await alignerPlan(m.admin, "t", m.l, [], J(5), m.f); assert.deepEqual(m.lignes.map((x) => x.creneau), ["defi"]);
    await alignerPlan(m.admin, "t", m.l, [], J(5), m.f, "tout"); assert.equal(m.agenda.size, 0);
    const b = monde(); await alignerPlan(b.admin, "t", b.l, [defi], J(5), b.f, { jours: [] }); b.l.envoi_accepte_le = null;
    await envoyerPlanGarmin(b.admin, "u-1", [], J(5), { conf, f: b.f }); assert.equal(b.agenda.size, 0, "accord retiré, défi resté");
    const c = monde(); await alignerPlan(c.admin, "t", c.l, [{ ...defi, date: "2099-01-01" }], J(5), c.f, { jours: [] });
    await rendreAccesGarmin(c.admin, conf, c.l, c.f); assert.equal(c.agenda.size, 0, "compte retiré, défi resté");
  });
  await test("la séance de l'éditeur remplace celles de SON jour, matin et soir compris, et rien d'autre", async () => {
    const m = monde(); await alignerPlan(m.admin, "t", m.l, [v(6, footing, "matin"), v(6, vma, "soir"), v(7)], J(5), m.f);
    await alignerPlan(m.admin, "t", m.l, [{ date: J(6), creneau: "defi", seance: vma }], J(5), m.f, { jours: [] });
    await alignerPlan(m.admin, "t", m.l, [v(6)], J(5), m.f, { jours: [J(6)] });
    assert.deepEqual(m.lignes.map((x) => `${x.date} ${x.creneau}`).sort(), [`${J(6)} `, `${J(6)} defi`, `${J(7)} `]);
  });
  await test("⚠️ deux passages en même temps : une seule séance au poignet, et Pacevo sait la retirer", async () => {
    const m = monde(); await alignerPlan(m.admin, "t", m.l, [v(6)], J(5), m.f);
    // Le passage lent a lu l'ancienne séance ; le rapide passe en entier juste avant son premier appel.
    let passe = false; const lent = (async (u: string, i: RequestInit) => { if (!passe) { passe = true; await alignerPlan(m.admin, "t", m.l, [v(6, vma)], J(5), m.f); } return m.f(u, i); }) as typeof fetch;
    const r = await alignerPlan(m.admin, "t", m.l, [v(6, vma)], J(5), lent);
    assert.equal(r.envoyees, 1, "la séance de l'autre passage est bien en place"); assert.equal(m.agenda.size, 1); assert.equal(m.seances.size, 1); assert.equal(m.lignes.length, 1); assert.ok(m.seances.has(String(m.lignes[0].workout_id)));
    // Retirée par un autre pendant sa mise à l'agenda : rien d'orphelin.
    const b = monde(); const vole = (async (u: string, i: RequestInit) => { const x = await b.f(u, i); if (String(u).includes("schedule") && i.method === "POST") b.lignes.length = 0; return x; }) as typeof fetch;
    assert.equal((await alignerPlan(b.admin, "t", b.l, [v(6)], J(5), vole)).envoyees, 0); assert.equal(b.agenda.size, 0); assert.equal(b.seances.size, 0);
  });
  await test("sortie de l'agenda mais pas supprimée : reposée au passage suivant, même contenu identique", async () => {
    let casse = false; const m = monde({ panne: (x, u) => (casse && x === "DELETE" && !u.includes("schedule") ? 503 : null) });
    await alignerPlan(m.admin, "t", m.l, [v(6)], J(5), m.f); casse = true; await alignerPlan(m.admin, "t", m.l, [v(6, vma)], J(5), m.f); casse = false;
    await alignerPlan(m.admin, "t", m.l, [v(6)], J(5), m.f); assert.equal(m.agenda.size, 1); assert.equal(m.seances.size, 1);
  });
  await test("jour devenu repos chez l'éditeur : la séance quitte la montre ; avis médical : seul le défi part, sans toucher au plan", async () => {
    const m = monde(); await alignerPlan(m.admin, "t", m.l, [v(6), v(7), { date: J(7), creneau: "defi", seance: vma }], J(5), m.f);
    await alignerPlan(m.admin, "t", m.l, [], J(5), m.f, { jours: [J(6)] }); assert.deepEqual(m.lignes.map((x) => `${x.date} ${x.creneau}`), [`${J(7)} `, `${J(7)} defi`]);
    m.vider(); await alignerPlan(m.admin, "t", m.l, [], J(5), m.f, "defi"); assert.deepEqual(m.lignes.map((x) => x.creneau), [""]); assert.equal(m.appels.length, 2);
    m.vider(); await alignerPlan(m.admin, "t", m.l, [], J(5), m.f, "defi"); await alignerPlan(m.admin, "t", m.l, [v(7)], J(5), m.f); assert.deepEqual(m.appels, [], "avis attendu : la semaine est effacée et reposée à chaque passage");
    assert.match(code("src/lib/ai/autoCoach.ts"), /userId, voulues, avisMedicalAttendu \|\| !jours\.length \? jourCoureur : from\)/);
    assert.match(code("src/app/api/admin/publish-plan/route.ts"), /today, "plan"\)/); assert.match(code("src/app/api/admin/repush-watch/route.ts"), /today, "plan"\)/); assert.match(code("src/app/api/admin/assign-session/route.ts"), /\{ jours: \[today\] \}/);
    assert.match(code("src/app/api/admin/repush-watch/route.ts"), /oneSessionPerSlot\(future, \(r\) => slotKey\(/); assert.ok(!/voulues\.length\) return 0/.test(code("src/lib/garmin/envoiDirect.ts")));
  });
  await test("le test VMA renvoyé par l'éditeur garde ses étapes, chrono des 6 minutes compris", () => {
    const { title, detail, tags } = TEST_VMA_REFAIT.fr, o = { objectif: null, vma: 16, warmMin: null, coolMin: null, ciblesFc: null }, s = { date: J(6), title, detail, type: `Test ${tags.join(" ")}` };
    assert.equal(seanceEditeur(s, o), null, "précondition : lu comme une séance ordinaire, il ne donne rien");
    assert.deepEqual(etapes(seanceEditeur({ ...s, test: true }, o)).map((e) => e.durationValue), [900, 360, 600]);
  });
  await test("accord retiré pendant l'envoi : ce qui vient d'être posé repart", async () => {
    const m = monde(); const f = (async (u: string, i: RequestInit) => { const x = await m.f(u, i); if (i.method === "POST") m.l.envoi_accepte_le = null; return x; }) as typeof fetch;
    const copie = { from: (t: string) => { const q = (m.admin as { from: (t: string) => Record<string, unknown> }).from(t); if (t !== "garmin_liaisons") return q; const lu = q.maybeSingle as () => Promise<{ data: object; error: null }>; q.maybeSingle = async () => { const r = await lu(); return { ...r, data: { ...r.data } }; }; return q; } } as never;
    await envoyerPlanGarmin(copie, "u-1", [v(6)], J(5), { conf, f }); assert.equal(m.agenda.size, 0);
  });
  await test("autorisation manquante chez Garmin (412) : noté pour l'écran, effacé dès qu'une séance passe", async () => {
    let manque = true; const m = monde({ panne: (x) => (manque && x === "POST" ? 412 : null) });
    await envoyerPlanGarmin(m.admin, "u-1", [v(6)], J(5), { conf, f: m.f }); assert.ok(m.l.envoi_refuse_le);
    manque = false; await envoyerPlanGarmin(m.admin, "u-1", [v(6)], J(5), { conf, f: m.f }); assert.equal(m.l.envoi_refuse_le, null);
    assert.match(code("src/app/api/garmin/envoi/route.ts"), /if \(accepte && !aConsenti\(user\.app_metadata\)\) return/);
  });
  await test("le défi : allure visée ± 5 s/km, battements du coureur, et sans eux aucune cible inventée", () => {
    const a = seanceDefi({ type: "pace", nom: "Défi 5 km", distanceKm: 5, targetSeconds: 1500 });
    const [e] = etapes(a.seance); assert.deepEqual([a.cible, e.durationType, e.durationValue, e.targetType], ["allure", "DISTANCE", 5000, "PACE"]);
    const vit = [e.targetValueLow, e.targetValueHigh].map(Number).sort((x, y) => x - y);
    assert.ok(Math.abs(vit[0] - 1000 / 305) < 0.01 && Math.abs(vit[1] - 1000 / 295) < 0.01, String(vit));
    const b = seanceDefi({ type: "hr", nom: "x", durationMin: 40, hrZone: 2, fenetre: { lo: 140, hi: 152 } }); const [h] = etapes(b.seance);
    assert.deepEqual([b.cible, h.durationValue, h.targetType, h.targetValueLow, h.targetValueHigh], ["bpm", 2400, "HEART_RATE", 140, 152]);
    const c = seanceDefi({ type: "hr", nom: "x", durationMin: 40, hrZone: 2, fenetre: null }); assert.equal(c.cible, "aucune"); assert.equal(etapes(c.seance)[0].targetType, "OPEN");
    assert.ok(Buffer.byteLength(seanceDefi({ type: "hr", nom: "É".repeat(40), durationMin: 40, hrZone: 2, fenetre: null }).seance!.workoutName) <= 32);
  });
  await test("les envois isolés passent par Garmin direct seulement sans intervals.icu, après les refus santé", () => {
    const p = code("src/app/api/watch/push/route.ts"); const g = p.indexOf("await montreGarmin(user.id)");
    assert.ok(g > p.indexOf("if (!ATHLETE_ID || !API_KEY) {") && g < p.indexOf("needsSetup")); assert.ok(p.indexOf("pilotageSensation(") > 0 && p.lastIndexOf("pilotageSensation(") < g);
    assert.match(p, /g\.etat === "aRelier"\) return NextResponse\.json\(\{ ok: false, aRelier: true[^\n]*\n\s*if \(g\.etat === "sansAccord"\) return[^\n]*sansAccordEnvoi: true/, "accès coupé : l'écran redemande un accord déjà donné"); assert.match(code("src/components/ghost-runner/GhostRunner.tsx"), /j\.aRelier\) toast\.info\(d\["w\.aRelier"\]/); assert.match(code("src/app/api/watch/status/route.ts"), /aRelier: g\.etat === "aRelier"/); assert.match(code("src/lib/garmin/envoiDirect.ts"), /etat: acces_perdu_le \? "aRelier" : !envoi_accepte_le \? "sansAccord" : envoi_refuse_le \? "aRelier" : "prete"/); assert.match(p, /g\.etat === "illisible"\) return[^\n]*503/);
    for (const r of ["assign-session", "publish-plan", "repush-watch"]) { const c = code(`src/app/api/admin/${r}/route.ts`); assert.ok(c.indexOf("refusEnvoiSuspendu(admin") > 0 && c.indexOf("refusEnvoiSuspendu(admin") < c.indexOf("await envoyerSeancesEditeur("), r); }
    assert.match(code("src/lib/garmin/envoiDirect.ts"), /if \(!prof \|\| pilotageSensation\(prof\.health_conditions\)\) return 0;/);
    assert.match(readFileSync(join(ROOT, "supabase/migrations/062_garmin_liaisons.sql"), "utf8"), /check \(creneau in \('', 'matin', 'soir', 'defi'\)\)/);
  });

  console.log("\nL'accord");
  await test("⚠️ sans accord d'envoi, rien ne part ; accord retiré, ce qui restait à venir s'en va", async () => {
    const m = monde({ accord: false }); await envoyerPlanGarmin(m.admin, "u-1", [v(6)], J(5), { conf, f: m.f }); assert.deepEqual(m.appels, []);
    const b = monde(); await envoyerPlanGarmin(b.admin, "u-1", [v(6)], J(5), { conf, f: b.f }); assert.equal(b.agenda.size, 1);
    b.l.envoi_accepte_le = null; await envoyerPlanGarmin(b.admin, "u-1", [v(6)], J(5), { conf, f: b.f }); assert.equal(b.agenda.size, 0);
  });
  await test("⚠️ l'accord santé est relu au moment d'envoyer : absent, tout s'en va ; illisible, rien ne part et rien n'est retiré", async () => {
    const m = monde(); await envoyerPlanGarmin(m.admin, "u-1", [v(6)], J(5), { conf, f: m.f });
    const sans = monde({ sante: "absent", lignes: m.lignes }); for (const [k, x] of m.seances) sans.seances.set(k, x); await envoyerPlanGarmin(sans.admin, "u-1", [v(6), v(7)], J(5), { conf, f: sans.f });
    assert.equal(sans.seances.size, 0); assert.ok(!sans.appels.some((a) => a.startsWith("POST")));
    const p = monde({ sante: "panne" }); const r = await envoyerPlanGarmin(p.admin, "u-1", [v(6)], J(5), { conf, f: p.f }); assert.deepEqual([p.appels, r?.echecs[0].passager], [[], true]);
  });
  await test("⚠️ départ pendant un envoi : l'accord est coupé d'abord, aucune séance ne reste chez Garmin", async () => {
    // Le départ passe en entier au moment du Nᵉ appel de l'envoi, quel qu'il soit.
    for (let n = 1; n <= 4; n++) {
      const m = monde(); let i = 0, fait = false; const dates = ["2099-01-01", "2099-01-02"].map((date) => ({ date, seance: footing }));
      const f = (async (u: string, o: RequestInit) => { if (++i === n && !fait) { fait = true; const d = await rendreAccesGarmin(m.admin, conf, { ...m.l }, m.f); assert.equal(d.etat, "fait", String(n)); } return m.f(u, o); }) as typeof fetch;
      await alignerPlan(m.admin, "t", { ...m.l }, dates, J(5), f);
      assert.deepEqual([fait, m.agenda.size, m.seances.size, m.lignes.length], [true, 0, 0, 0], `appel ${n}`);
    }
  });
  await test("un refus de NOTRE base n'est pas une panne de Garmin : il ne retient pas le départ, et se journalise", async () => {
    const futur = { date: "2099-01-01", seance: footing };
    for (const [codeBase, etat] of [["42501", "fait"], ["", "aReessayer"]] as const) {
      const m = monde(); await alignerPlan(m.admin, "t", m.l, [futur], J(5), m.f);
      const b = monde({ lignes: m.lignes, erreurBase: { op: "delete", code: codeBase } }); const base = b.admin as { from: (t: string) => Record<string, unknown> };
      const admin = codeBase ? b.admin : { ...(b.admin as object), from: (t: string) => { const q = base.from(t); const de = q.then as (ok: (x: unknown) => unknown) => unknown; q.then = (ok: (x: unknown) => unknown) => de((x) => ok((x as { error: unknown }).error ? { data: null, error: { message: "fetch failed" }, status: 503 } : x)); return q; } } as never;
      const r = await rendreAccesGarmin(admin, conf, m.l, b.f); assert.equal(r.etat, etat, codeBase); assert.notEqual(r.reste, true, "seule notre ligne est restée, pas la séance");
    }
  });
  await test("séance créée mais ni notée ni effaçable : un second essai, puis c'est dit", async () => {
    let refus = 1; const m = monde({ erreurInsert: "42501", panne: (x) => (x === "DELETE" && refus-- > 0 ? 503 : null) });
    const r = await alignerPlan(m.admin, "t", m.l, [v(6)], J(5), m.f); assert.equal(m.seances.size, 0, "pas de second essai"); assert.deepEqual(r.echecs.map((e) => [e.passager, e.reste]), [[false, false]]);
    const b = monde({ erreurInsert: "42501", panne: (x) => (x === "DELETE" ? 503 : null) }); const o = await alignerPlan(b.admin, "t", b.l, [v(6)], J(5), b.f); assert.deepEqual([o.echecs[0].passager, o.echecs[0].reste], [false, true]);
  });
  await test("accès retiré chez Garmin (401) : noté pour l'écran ; une séance qui passe l'efface, une séance déjà en place non", async () => {
    let mort = false; const m = monde({ panne: () => (mort ? 401 : null) }); await envoyerPlanGarmin(m.admin, "u-1", [v(6)], J(5), { conf, f: m.f });
    mort = true; await envoyerPlanGarmin(m.admin, "u-1", [v(6), v(7)], J(5), { conf, f: m.f }); assert.ok(m.l.acces_perdu_le);
    mort = false; await envoyerPlanGarmin(m.admin, "u-1", [v(6)], J(5), { conf, f: m.f }); assert.ok(m.l.acces_perdu_le, "aucun appel n'a prouvé que l'accès est revenu");
    await envoyerPlanGarmin(m.admin, "u-1", [v(6), v(7)], J(5), { conf, f: m.f }); assert.equal(m.l.acces_perdu_le, null);
  });
  await test("des fractions que la conversion ne lit pas se signalent ; un repos, non", () => {
    const vus: string[] = []; const o = { ...opts(FC), siIllisible: () => vus.push("x") };
    assert.equal(seanceGarminDe({ title: "Séance VMA", detail: "des fractions au feeling", type: "VMA Qualité" }, o), null); assert.equal(vus.length, 1);
    assert.equal(seanceGarminDe({ title: "Repos", detail: "", type: "Repos" }, o), null); assert.equal(vus.length, 1);
  });
  await test("fonction fermée ou coureur non relié : aucun appel", async () => {
    const m = monde({ relie: false });
    assert.equal(await envoyerPlanGarmin(m.admin, "u-1", [v(6)], J(5), { conf, f: m.f }), null);
    assert.equal(await envoyerPlanGarmin(monde().admin, "u-1", [v(6)], J(5), { conf: null, f: m.f }), null); assert.deepEqual(m.appels, []);
  });
  await test("déconnexion : les séances à venir partent AVANT l'accès, et Garmin occupé on réessaie, un refus durable ne retient pas le coureur", async () => {
    const futur = { date: "2099-01-01", seance: footing };
    const m = monde(); await alignerPlan(m.admin, "t", m.l, [futur], J(5), m.f); m.vider();
    assert.equal((await rendreAccesGarmin(m.admin, conf, m.l, m.f)).etat, "fait");
    assert.equal(m.seances.size, 0); assert.match(m.appels[m.appels.length - 1], /registration$/);
    const b = monde({ panne: (x, u) => (x === "DELETE" && !u.endsWith("registration") ? panne : null) }); let panne = 500; await alignerPlan(b.admin, "t", b.l, [futur], J(5), b.f); b.vider();
    assert.equal((await rendreAccesGarmin(b.admin, conf, b.l, b.f)).etat, "aReessayer"); assert.ok(!b.appels.some((a) => a.endsWith("registration")), "accès rendu, séances perdues");
    panne = 400; const d = await rendreAccesGarmin(b.admin, conf, b.l, b.f); assert.equal(d.etat, "fait"); assert.equal(d.reste, true, "des séances restent au poignet et personne ne le dit");
  });
  await test("le coach : test VMA, avis médical, et semaine vide hors formule, à la sensation ou relié à intervals.icu", () => {
    const c = code("src/lib/ai/autoCoach.ts");
    assert.equal((c.match(/await envoyerPlanGarmin\(/g) ?? []).length, 4);
    // Avis attendu et plan impossible à écrire (contexte, purge, écriture, profil) : l'ancien, avec son intensité, quitte la montre.
    assert.match(c, /if \(avisMedicalAttendu \|\| aLaSensation\) await envoyerPlanGarmin\([^;]*\[\], jour, \{ portee: "tout" \}\)/); assert.equal((c.match(/await retirerSiAvis\(/g) ?? []).length, 4);
    assert.match(c, /const aLaSensation = pilotageSensation\(\(profilAcces as [^;]*health_conditions\);/, "une grossesse déclarée attendrait que le contexte soit lisible");
    for (const x of [/if \(!ctx\) \{\s*await retirerSiAvis/, /await retirerSiAvis\(jourCoureur\);\s*return \{ processed: false, days: 0[^}]*purge impossible/, /await retirerSiAvis\(jourCoureur\);\s*return \{ processed: false, reason: error\.message/, /if \(laisser\) await retirerSiAvis/]) assert.match(c, x);
    assert.match(c, /if \(avisMedicalAttendu \|\| ctx\.pilotageSensation\) await envoyerPlanGarmin\([^;]*userId, \[\], jourCoureur, \{ portee: ctx\.pilotageSensation \? "tout" : "defi" \}\);/);
    assert.match(c, /const jours = ids \|\| !planComplet \|\| ctx\.pilotageSensation \? \[\] : week\.filter/);
    assert.match(c, /if \(identifiantsDe\(p[^\n]*laisser = true;/); assert.match(c, /const g = laisser \? null : await envoyerPlanGarmin/);
  });
  await test("la table des séances posées est fermée au public et part avec la liaison", () => {
    const sql = readFileSync(join(ROOT, "supabase/migrations/062_garmin_liaisons.sql"), "utf8");
    for (const x of [/garmin_seances enable row level security;/, /revoke all on table public\.garmin_seances from anon, authenticated;/, /references public\.garmin_liaisons\(user_id\) on delete cascade/, /primary key \(user_id, date, creneau\)/, /envoi_accepte_le timestamptz/]) assert.match(sql, x);
  });

  console.log(`\n${passed} réussis, ${fails.length} échoués`);
  if (fails.length) { for (const f of fails) console.log("  ✗ " + f); process.exit(1); }
}
main();
