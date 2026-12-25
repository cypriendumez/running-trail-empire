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
import { rendreAccesGarmin } from "../src/lib/garmin/retrait";
import type { LiaisonGarmin } from "../src/lib/garmin/liaison";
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
function monde(o: { accord?: boolean; lignes?: Record<string, unknown>[]; panne?: (m: string, u: string) => number | null; erreurLecture?: boolean; erreurInsert?: string; relie?: boolean } = {}) {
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
  const admin = { from(table: string) {
    let op = "select", v: Record<string, unknown> = {}; const ou: ((r: Record<string, unknown>) => boolean)[] = [];
    const fin = () => {
      if (table === "garmin_liaisons") return { data: o.relie === false ? null : l, error: null };
      if (table !== "garmin_seances") return { data: [], error: null };
      const cibles = lignes.filter((r) => ou.every((x) => x(r)));
      if (op === "select") return o.erreurLecture ? { data: null, error: { code: "57014", message: "x" } } : { data: cibles.map((r) => ({ ...r })), error: null };
      if (op === "insert") { if (o.erreurInsert) return { data: null, error: { code: o.erreurInsert, message: "x" } }; lignes.push({ ...v }); }
      if (op === "update") cibles.forEach((r) => Object.assign(r, v));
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
    assert.deepEqual(await alignerPlan(m.admin, "t", m.l, [v(6), v(7, vma)], J(5), m.f), { envoyees: 2, retirees: 0, echecs: [] });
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
    assert.equal(r.echecs[0].status, 503); assert.deepEqual(m.appels, []);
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

  console.log("\nL'accord");
  await test("⚠️ sans accord d'envoi, rien ne part ; accord retiré, ce qui restait à venir s'en va", async () => {
    const m = monde({ accord: false }); await envoyerPlanGarmin(m.admin, "u-1", [v(6)], J(5), { conf, f: m.f }); assert.deepEqual(m.appels, []);
    const b = monde(); await envoyerPlanGarmin(b.admin, "u-1", [v(6)], J(5), { conf, f: b.f }); assert.equal(b.agenda.size, 1);
    b.l.envoi_accepte_le = null; await envoyerPlanGarmin(b.admin, "u-1", [v(6)], J(5), { conf, f: b.f }); assert.equal(b.agenda.size, 0);
  });
  await test("fonction fermée ou coureur non relié : aucun appel", async () => {
    const m = monde({ relie: false });
    assert.equal(await envoyerPlanGarmin(m.admin, "u-1", [v(6)], J(5), { conf, f: m.f }), null);
    assert.equal(await envoyerPlanGarmin(monde().admin, "u-1", [v(6)], J(5), { conf: null, f: m.f }), null); assert.deepEqual(m.appels, []);
  });
  await test("déconnexion : les séances à venir partent AVANT l'accès, et un raté ne retient pas le coureur", async () => {
    const futur = { date: "2099-01-01", seance: footing };
    const m = monde(); await alignerPlan(m.admin, "t", m.l, [futur], J(5), m.f); m.vider();
    assert.equal((await rendreAccesGarmin(m.admin, conf, m.l, m.f)).etat, "fait");
    assert.equal(m.seances.size, 0); assert.match(m.appels[m.appels.length - 1], /registration$/);
    const b = monde({ panne: (x, u) => (x === "DELETE" && !u.endsWith("registration") ? 500 : null) }); await alignerPlan(b.admin, "t", b.l, [futur], J(5), b.f);
    assert.equal((await rendreAccesGarmin(b.admin, conf, b.l, b.f)).etat, "fait");
  });
  await test("le coach : test VMA, avis médical, et semaine vide hors formule, à la sensation ou relié à intervals.icu", () => {
    const c = code("src/lib/ai/autoCoach.ts");
    assert.equal((c.match(/await envoyerPlanGarmin\(/g) ?? []).length, 3);
    assert.match(c, /if \(avisMedicalAttendu \|\| ctx\.pilotageSensation\) await envoyerPlanGarmin\([^;]*userId, \[\], jourCoureur\);/);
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
