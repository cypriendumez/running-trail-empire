/**
 * LE VÉLO REÇU EN DIRECT, UNE SORTIE COMPTÉE UNE FOIS, UN SEUL PLAN PAR COUREUR, figés le 25/12/2026.
 *  · 45 km en 1 h 30 s'affichaient « 2:00 /km » : le vélo se lit en km/h ;
 *  · la même sortie vue par la montre, le compteur et le téléphone entre une fois, dans tous les ordres ;
 *  · Garmin et Hammerhead reliés ensemble lançaient deux plans en même temps.
 *   npx tsx tests/velo-direct.test.ts
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { chiffresEnTete, construireSections, kmhDepuisMps } from "../src/lib/activities/detailSeance";
import { placeSeule } from "../src/lib/coach/placeSeule";
import { ligneActivite } from "../src/lib/garmin/activites";
import { ligneSortie } from "../src/lib/hammerhead/sorties";
import { recalerApresHammerhead } from "../src/lib/hammerhead/synchro";
import { recalerApresGarmin } from "../src/lib/intervals/syncAndCoach";
import { rangerSeances } from "../src/lib/watch/rangerSeances";

let passed = 0; const fails: string[] = [];
async function test(nom: string, fn: () => void | Promise<void>) {
  try { await fn(); passed++; console.log(`  ✓ ${nom}`); }
  catch (e) { fails.push(`${nom} — ${(e as Error).message.split("\n")[0]}`); console.log(`  ✗ ${nom}`); }
}
const code = (f: string) => readFileSync(join(import.meta.dirname, "..", f), "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");

type Ligne = Record<string, unknown>;
let numero = 0;
/** Base de poche : applique les conditions, et les clés uniques de la migration 064. */
function base(t: Record<string, Ligne[]>, panne = "") {
  const cond = (r: Ligne, c: string) => { const [, col, op, val] = c.match(/^(\w+)\.(is|lt)\.(.+)$/)!; return op === "is" ? r[col] == null : r[col] != null && String(r[col]) < val.replace(/"/g, ""); };
  return { from(table: string) {
    let op = "select", v: Ligne = {}; const ou: ((r: Ligne) => boolean)[] = []; const q: Record<string, unknown> = {}; t[table] ??= [];
    const fin = async () => {
      await new Promise((ok) => setTimeout(ok, 1));
      if (panne === `${table}.${op}`) return { data: null, error: { code: "57014", message: "x" } };
      const vues = t[table].filter((r) => ou.every((x) => x(r)));
      const pris = (f: (r: Ligne) => boolean) => t[table].some(f) ? { data: null, error: { code: "23505", message: "x" } } : null;
      if (op === "insert") { const e = table === "travaux_en_cours" ? pris((r) => r.user_id === v.user_id && r.travail === v.travail) : table === "workouts" ? pris((r) => r.external_id === v.external_id) : null; if (e) return e; t[table].push({ id: `w${++numero}`, ...v }); }
      if (op === "upsert") { assert.ok(v.workout_id, "jumelle sans séance"); const e = pris((r) => r.external_id !== v.external_id && r.marque === v.marque && r.workout_id === v.workout_id); if (e) return e; t[table] = [...t[table].filter((r) => r.external_id !== v.external_id), { ...v }]; }
      if (op === "update") vues.forEach((r) => Object.assign(r, v));
      if (op === "delete") t[table] = t[table].filter((r) => !vues.includes(r));
      return { data: vues.map((r) => ({ ...r })), error: null };
    };
    const et = (f: (r: Ligne) => boolean) => { ou.push(f); return q; };
    for (const m of ["select", "limit", "order", "gte", "is"]) q[m] = () => q;
    for (const m of ["insert", "update", "upsert"]) q[m] = (x: Ligne) => { op = m; v = x; return q; };
    Object.assign(q, { delete: () => { op = "delete"; return q; }, eq: (c: string, x: unknown) => et((r) => r[c] === x), in: (c: string, x: unknown[]) => et((r) => x.includes(r[c])), lt: (c: string, x: string) => et((r) => String(r[c]) < x), not: (c: string) => et((r) => r[c] != null),
      or: (x: string) => et((r) => x.split(",").some((c) => cond(r, c))), maybeSingle: async () => { const r = await fin(); return { data: r.data?.[0] ?? null, error: r.error }; },
      then: (ok: (x: unknown) => unknown, ko: (e: unknown) => unknown) => fin().then(ok, ko) });
    return q;
  } } as never;
}

async function main() {
  await test("⚠️ 45 km en 1 h 30 à vélo : 30 km/h, jamais « 2:00 /km » ; la course garde son allure", () => {
    const a = { type: "Ride", distance: 45_000, moving_time: 5400, average_speed: 45_000 / 5400, gap: 8 };
    assert.deepEqual(chiffresEnTete(a, "fr")[2], { label: "Vitesse moy", val: "30,0", unit: "km/h" });
    assert.equal(chiffresEnTete({ ...a, average_speed: null }, "fr")[2].val, "—"); assert.equal(kmhDepuisMps(8, "en"), "28.8");
    const unites = (x: Ligne) => construireSections(x, null, "fr").find((s) => s.cle === "allure")!.items.map((i) => i.unit);
    for (const type of ["Ride", "GravelRide", "EBikeRide", "VirtualRide"]) assert.deepEqual(unites({ ...a, type }), ["km/h"], type);
    assert.deepEqual(unites({ ...a, type: "Run" }), ["/km", "/km", "km/h"]); assert.equal(chiffresEnTete({ ...a, type: "Run" }, "fr")[2].unit, "/km");
    const e = code("src/components/admin/SessionDetail.tsx");
    assert.match(e, /\{velo\s*\? <Chart [\s\S]{0,60}?kmh: p\.pace && p\.pace < 12 \? 60 \/ p\.pace : null[\s\S]{0,60}?dataKey="kmh"/); assert.match(e, /const velo = a != null && activiteEnVitesse\(a\);/); assert.match(e, /velo \? kmhDepuisMps\(l\.paceMps, lang\) : allureDepuisMps/); assert.match(e, /\{!velo && <td[^>]*>\{allureDepuisMps\(l\.gapMps\)/);
    const r = code("src/app/api/activity-detail/route.ts"); assert.match(r, /type: seLitEnVitesse\(w\.sport as string \| null\) \? "Ride" : "Run"/); assert.match(r, /power: watts > 0 \? \{ avg: watts/, "les watts enregistrés sont cachés");
    assert.match(code("src/app/dashboard/activite/page.tsx"), /if \(gap != null && !enVitesse\) forme\.push/);
  });
  const H = 3600, J = "2026-12-20", h = (x: number, jour = J) => new Date(Date.parse(`${jour}T00:00:00Z`) + x * H * 1000).toISOString();
  type Sortie = { m: string; id: string; a: number; s: number; jour?: string; sport?: string; km?: number | null };
  const ligne = (o: Sortie): Ligne => ({ user_id: "u", date: o.jour ?? J, external_id: `${o.m}:${o.id}`, debut: h(o.a, o.jour), duration_seconds: o.s, sport: o.sport ?? "bike", distance_km: o.km === undefined ? 10 : o.km });
  const tel = (id: string, a: number, s: number, o: Ligne = {}): Ligne => ({ id, user_id: "u", date: J, external_id: null, duration_seconds: s, sport: "bike", distance_km: 10, source: "phone_gps", created_at: h(a + s / H + 0.02), debut: null, ...o });
  const envoyer = (t: Record<string, Ligne[]>, o: Sortie[], panne = "") => rangerSeances(base(t, panne), { userId: "u", lignes: o.map(ligne), prefixe: `${o[0].m}:`, source: "x", marque: o[0].m, uneParUne: true });
  const noms = (t: Record<string, Ligne[]>) => t.workouts.map((w) => w.external_id ?? w.id).sort();
  await test("⚠️ aller et retour à vélo, montre ET compteur : deux sorties, jamais trois, dans tous les ordres et au même instant", async () => {
    const envois: Sortie[] = [{ m: "hammerhead", id: "am", a: 8, s: 1805 }, { m: "garmin", id: "am", a: 8.02, s: 1815 }, { m: "garmin", id: "pm", a: 18, s: 1800 }, { m: "hammerhead", id: "pm", a: 18.01, s: 1830 }];
    const ordres = (l: Sortie[]): Sortie[][] => l.length < 2 ? [l] : l.flatMap((x, i) => ordres([...l.slice(0, i), ...l.slice(i + 1)]).map((r) => [x, ...r]));
    for (const o of ordres(envois)) { const t: Record<string, Ligne[]> = { workouts: [] }; for (const e of o) assert.equal((await envoyer(t, [e])).error, undefined); assert.equal(t.workouts.length, 2, o.map((e) => e.m + e.id).join()); assert.deepEqual(noms(t).map((x) => String(x).split(":")[1]).sort(), ["am", "pm"]); }
    const t: Record<string, Ligne[]> = { workouts: [] }, rs = await Promise.all(envois.map((e) => envoyer(t, [e]))); assert.ok(rs.every((r) => !r.error && !r.refus)); assert.equal(t.workouts.length, 2, "au même instant : comptée deux fois"); assert.equal(t.travaux_en_cours.length, 0);
    const d: Record<string, Ligne[]> = { workouts: [] }; await envoyer(d, [envois[1]]); await envoyer(d, [envois[3]]); assert.deepEqual(noms(d), ["garmin:am", "hammerhead:pm"], "l'aller de l'un pris pour le retour de l'autre");
    assert.match(code("src/lib/watch/rangerSeances.ts"), /const sonde = p\.uneParUne \? null : await [\s\S]*\$\{aDebut \? ", debut" : ""\}\$\{p\.uneParUne \? ", created_at, source" : ""\}/, "sans ces colonnes, rien ne se départage ; Polar, ouvert avant la 064, sonde l'heure");
    assert.equal(ligneActivite({ summaryId: "x", activityType: "CYCLING", startTimeInSeconds: 1_766_217_600, startTimeOffsetInSeconds: 3600, durationInSeconds: 60 } as never, "u")!.debut, "2025-12-20T08:00:00.000Z");
    assert.equal(ligneSortie("x", "RIDE", { debut: 1_766_217_600, decalage: 3600, duree: 60 } as never, "u", "Europe/Paris")!.debut, "2025-12-20T08:00:00.000Z");
  });
  await test("⚠️ une pause coupée par un seul appareil : une sortie ; un départ raté de cinq minutes ne fait pas perdre la vraie", async () => {
    const deux = async (a: Sortie, b: Sortie) => { const t: Record<string, Ligne[]> = { workouts: [] }; await envoyer(t, [a]); await envoyer(t, [b]); return t.workouts.length; };
    const k: Sortie = { m: "hammerhead", id: "x", a: 8, s: 5700 }, g: Sortie = { m: "garmin", id: "x", a: 8.02, s: 7200 };
    assert.deepEqual([await deux(k, g), await deux(g, k)], [1, 1]); assert.equal(await deux({ ...k, s: 300, km: 1 }, g), 2); assert.equal(await deux(k, { ...g, sport: "run" }), 2);
    // Un appareil éteint après les trois quarts : la sortie entière reste, dans les deux ordres. Sans distance, la durée tranche.
    const coupee: Sortie = { ...k, s: 5000, km: 7 }; assert.deepEqual([await deux(coupee, g), await deux(g, coupee)], [2, 2], "les derniers kilomètres sont perdus");
    assert.deepEqual([await deux({ ...k, km: null }, g), await deux({ ...k, s: 7000, km: null }, g)], [2, 1]);
    // Moins de la moitié en commun : deux sorties, même d'une distance égale.
    assert.equal(await deux({ ...k, a: 6.6 }, { ...g, a: 8, s: 9000 }), 2);
    // Trois sorties proches : l'heure passe avant la durée, sinon l'aller prend la place du retour.
    const u: Record<string, Ligne[]> = { workouts: [ligne({ ...k, a: 18, s: 7200 }), tel("t", 8, 5700, { source: "manual", created_at: h(23) })].map((w, i) => ({ id: `u${i}`, ...w })) };
    await envoyer(u, [{ ...g, id: "pm", a: 18.01, s: 5700 }]); assert.equal(u.seances_jumelles[0].workout_id, "u0");
    for (const l of [ligneActivite({ summaryId: "x", activityType: "CYCLING", startTimeInSeconds: 1_766_217_600, startTimeOffsetInSeconds: 3600, durationInSeconds: 60, averageHeartRateInBeatsPerMinute: 150 } as never, "u")!, ligneSortie("x", "RIDE", { debut: 1_766_217_600, decalage: 3600, duree: 60, fcMoy: 150 } as never, "u", "Europe/Paris")!]) assert.equal("tss" in l, false, "une estimation passerait pour une charge mesurée");
  });
  await test("⚠️ un envoi sur deux jours : chaque jumelle sous la séance de SON jour", async () => {
    const J2 = "2026-12-21", t: Record<string, Ligne[]> = { workouts: [tel("t1", 8, 3600, { source: "manual", created_at: h(23) }), tel("t2", 8, 3000, { date: J2, source: "manual", created_at: h(23, J2) })] };
    await envoyer(t, [{ m: "garmin", id: "A", a: 8, s: 3700 }, { m: "garmin", id: "B", a: 8, s: 3001, jour: J2 }]);
    assert.deepEqual(t.seances_jumelles.map((x) => [x.external_id, x.workout_id]).sort(), [["garmin:A", "t1"], ["garmin:B", "t2"]]);
    await envoyer(t, [{ m: "garmin", id: "C", a: 18, s: 3600 }]); assert.deepEqual(noms(t), ["garmin:A", "t1", "t2"]); assert.deepEqual(t.seances_jumelles.map((x) => [x.external_id, x.workout_id]).sort(), [["garmin:B", "t2"], ["garmin:C", "t1"]]);
    // Une sortie changée de jour laisse la séance de l'ancien jour ; une sortie rendue part avant celle qui prend sa place.
    const x: Record<string, Ligne[]> = { workouts: [tel("t1", 8, 3600), tel("t2", 8, 3600, { date: J2, created_at: h(9.02, J2) })] }; await envoyer(x, [{ m: "garmin", id: "A", a: 8, s: 3600 }]);
    assert.equal((await envoyer(x, [{ m: "garmin", id: "A", a: 8, s: 3600, jour: J2 }, { m: "garmin", id: "C", a: 8, s: 3610 }])).refus, 0); assert.deepEqual([x.workouts.length, x.seances_jumelles.map((j) => [j.external_id, j.workout_id]).sort()], [2, [["garmin:A", "t2"], ["garmin:C", "t1"]]]);
    const y: Record<string, Ligne[]> = { workouts: [tel("t", 8, 1800, { source: "manual", created_at: h(23) })] }; await envoyer(y, [{ m: "garmin", id: "B", a: 18, s: 1860 }]);
    assert.equal((await envoyer(y, [{ m: "garmin", id: "A", a: 8, s: 1800 }, { m: "garmin", id: "B", a: 18, s: 1860 }])).refus, 0, "refus inutile"); assert.deepEqual(noms(y), ["garmin:B", "t"]);
  });
  await test("⚠️ montre et téléphone : l'heure d'écriture départage l'aller et le retour ; à égalité, la sortie déjà écrite laisse la place", async () => {
    const t: Record<string, Ligne[]> = { workouts: [] }; await envoyer(t, [{ m: "garmin", id: "am", a: 8, s: 1800 }]); t.workouts.push(tel("soir", 18, 1820)); await envoyer(t, [{ m: "garmin", id: "pm", a: 18, s: 1860 }]);
    assert.deepEqual(noms(t), ["garmin:am", "soir"], "le retour compté deux fois");
    const y: Record<string, Ligne[]> = { workouts: [tel("matin", 8, 1810)] }; await envoyer(y, [{ m: "garmin", id: "pm", a: 18, s: 1800 }]); assert.deepEqual(noms(y), ["garmin:pm", "matin"], "le soir pris pour une séance écrite le matin");
    const x: Record<string, Ligne[]> = { workouts: [] }; await envoyer(x, [{ m: "garmin", id: "am", a: 8, s: 1800 }]); x.workouts.push(tel("main", 18, 1800, { source: "manual" })); await envoyer(x, [{ m: "garmin", id: "pm", a: 18, s: 1800 }]); assert.deepEqual(noms(x), ["garmin:am", "main"]);
  });
  await test("une sortie corrigée par la marque (course devenue vélo, autre durée) n'est plus la jumelle : elle entre", async () => {
    const t: Record<string, Ligne[]> = { workouts: [tel("t", 8, 3600, { sport: "run" })] }; await envoyer(t, [{ m: "garmin", id: "z", a: 8, s: 3600, sport: "run" }]); assert.equal(t.workouts.length, 1);
    await envoyer(t, [{ m: "garmin", id: "z", a: 8, s: 9000 }]); assert.deepEqual([noms(t), t.seances_jumelles.length], [["garmin:z", "t"], 0]);
    for (const seul of [{ s: 3600, sport: "bike" }, { s: 9000, sport: "run" }]) {
      const x: Record<string, Ligne[]> = { workouts: [tel("t", 8, 3600, { sport: "run" })] }; await envoyer(x, [{ m: "garmin", id: "z", a: 8, s: 3600, sport: "run" }]);
      await envoyer(x, [{ m: "garmin", id: "z", a: 8, ...seul }]); assert.deepEqual(noms(x), ["garmin:z", "t"], JSON.stringify(seul));
    }
  });
  await test("écrite entre-temps par un autre passage : mise à jour, pas comptée nouvelle ; une saisie à la main ne passe pas avant le téléphone", async () => {
    const t: Record<string, Ligne[]> = { workouts: [] }, o: Sortie = { m: "garmin", id: "z", a: 8, s: 3600 }, b = base(t) as unknown as { from: (x: string) => Ligne };
    const devance = { from: (x: string) => { const q = b.from(x), insert = q.insert as (v: Ligne) => unknown; if (x === "workouts") q.insert = (v: Ligne) => { t.workouts.push({ id: "autre", ...v, avg_hr: null }); return insert(v); }; return q; } };
    const r = await rangerSeances(devance as never, { userId: "u", lignes: [{ ...ligne(o), avg_hr: 140 }], prefixe: "garmin:", source: "x", marque: "G", uneParUne: true });
    assert.deepEqual([r.fresh, r.refus, t.workouts.length, t.workouts[0].avg_hr], [0, 0, 1, 140], "le plan serait refait pour rien");
    const x: Record<string, Ligne[]> = { workouts: [tel("main", 8, 3500, { source: "manual" }), tel("tel", 8, 3590, { created_at: h(12) })] }; await envoyer(x, [o]); assert.equal(x.seances_jumelles[0].workout_id, "tel");
  });
  await test("⚠️ au hasard : une à trois sorties sur deux jours, trois sources, ordres mêlés, pannes : toujours le bon compte", async () => {
    let graine = 7; const de = (n: number) => { graine = (graine * 48271) % 2147483647; return graine % n; };
    for (let tour = 0; tour < 150; tour++) {
      const vraies = Array.from({ length: 1 + de(3) }, (_, i) => ({ id: String(i), a: 7 + i * 4, s: 1800 + de(6) * 40, jour: de(2) ? J : "2026-12-21" }));
      const t: Record<string, Ligne[]> = { workouts: vraies.filter(() => de(3) === 0).map((v) => tel(`t${v.id}`, v.a, v.s + de(40), { date: v.jour, created_at: h(v.a + v.s / H + 0.02, v.jour) })) };
      // Suivie au téléphone, une sortie l'est ici aussi par les deux appareils : sans heure de départ du téléphone, le reste se devine.
      const attendu = new Set(t.workouts.map((w) => String(w.id).slice(1)));
      const auTelephone = new Set(attendu); let file: Sortie[][] = []; for (const m of ["garmin", "hammerhead"]) { const l = vraies.filter((v) => auTelephone.has(v.id) || de(4) > 0).map((v) => ({ m, ...v, a: v.a + de(5) / 100, s: v.s + de(50) })); l.forEach((x) => attendu.add(x.id)); if (l.length) { if (de(2)) file.push(l); else file.push(...l.map((x) => [x])); } }
      file.sort(() => de(3) - 1); const ensemble = de(2) === 0;
      for (let k = 0; file.length && k < 8; k++) {
        const panne = k < 2 && de(3) === 0 ? ["workouts.insert", "seances_jumelles.delete", "seances_jumelles.upsert"][de(3)] : "", reste: Sortie[][] = [];
        const un = async (e: Sortie[]) => { const r = await envoyer(t, e, panne); if (r.error || r.refus) reste.push(e); };
        if (ensemble) await Promise.all(file.map(un)); else for (const e of file) await un(e);
        file = reste;
      }
      assert.equal(file.length, 0, `tour ${tour} : refus sans fin`); assert.deepEqual([t.workouts.length, new Set(noms(t).map((x) => String(x).replace(/^\D+/, ""))).size], [attendu.size, attendu.size], `tour ${tour} : ${noms(t)} pour ${[...attendu]}`);
    }
  });
  await test("⚠️ Garmin et Hammerhead au même instant : un seul plan à la fois, et l'autre garde sa marque", async () => {
    const marque = new Date().toISOString();
    const t: Record<string, Ligne[]> = { garmin_liaisons: [{ user_id: "u", a_recaler_depuis: marque, a_recaler_seance: true, a_recaler_nuit: null, recalage_pris_le: null }], hammerhead_liaisons: [{ user_id: "u", a_recaler_depuis: marque, recalage_pris_le: null }] };
    let ensemble = 0, max = 0, plans = 0;
    const lent = (async () => { plans++; max = Math.max(max, ++ensemble); await new Promise((ok) => setTimeout(ok, 30)); ensemble--; return { replanned: true, skipped: null }; }) as never;
    const a = base(t); await Promise.all([recalerApresGarmin(a, "u", { seance: lent }), recalerApresHammerhead(a, "u", { replan: lent })]);
    assert.deepEqual([max, plans, t.travaux_en_cours.length], [1, 1, 0], "deux plans ensemble, ou place non rendue");
    const reste = [t.garmin_liaisons[0], t.hammerhead_liaisons[0]]; assert.equal(reste.filter((x) => x.a_recaler_depuis).length, 1, "la sortie de l'autre marque serait oubliée"); assert.ok(reste.every((x) => x.recalage_pris_le == null));
    await recalerApresGarmin(a, "u", { seance: lent }); await recalerApresHammerhead(a, "u", { replan: lent }); assert.ok(reste.every((x) => x.a_recaler_depuis == null)); assert.equal(plans, 2);
    // La place prise par l'autre : ni plan, ni marque effacée, quel que soit le perdant.
    t.garmin_liaisons[0].a_recaler_depuis = marque; t.garmin_liaisons[0].a_recaler_seance = true; t.hammerhead_liaisons[0].a_recaler_depuis = marque; t.travaux_en_cours = [{ user_id: "u", travail: "plan", pris_le: new Date().toISOString() }];
    await recalerApresGarmin(a, "u", { seance: lent }); await recalerApresHammerhead(a, "u", { replan: lent }); assert.deepEqual([plans, ...reste.map((x) => [x.a_recaler_depuis, x.recalage_pris_le])], [2, [marque, null], [marque, null]]);
  });
  await test("la place se rend même si le plan échoue, se reprend si sa fonction est morte, et une panne remet le plan", async () => {
    const t: Record<string, Ligne[]> = {}, a = base(t); await assert.rejects(placeSeule(a, "u", "plan", async () => { throw new Error("x"); })); assert.equal(t.travaux_en_cours.length, 0);
    t.travaux_en_cours = [{ user_id: "u", travail: "plan", pris_le: new Date(Date.now() - 60_000).toISOString() }]; assert.deepEqual(await placeSeule(a, "u", "plan", async () => 1), { pris: false }); assert.equal(t.travaux_en_cours.length, 1, "la place d'un autre est rendue");
    assert.deepEqual(await placeSeule(a, "v", "plan", async () => 1), { pris: true, r: 1 }, "un coureur en bloque un autre"); assert.deepEqual(await placeSeule(a, "u", "rangement", async () => 3), { pris: true, r: 3 }, "ranger attend le plan");
    const vieux = "2026-01-01T00:00:00.000Z"; t.travaux_en_cours = [{ user_id: "u", travail: "plan", pris_le: vieux }, { user_id: "u", travail: "rangement", pris_le: vieux }];
    await placeSeule(a, "u", "plan", async () => { assert.equal(t.travaux_en_cours[1].pris_le, vieux, "l'autre travail repris aussi"); t.travaux_en_cours[1].pris_le = t.travaux_en_cours[0].pris_le; }); assert.deepEqual(t.travaux_en_cours.map((r) => r.travail), ["rangement"], "l'autre travail rendu aussi");
    t.travaux_en_cours = [{ user_id: "u", travail: "plan", pris_le: new Date(Date.now() - 300_000).toISOString() }]; assert.deepEqual(await placeSeule(a, "u", "plan", async () => 2), { pris: true, r: 2 });
    let vu = 0;
    for (const [op, l] of [["insert", []], ["update", [{ user_id: "u", travail: "plan", pris_le: "2026-01-01" }]]] as const) {
      const x: Record<string, Ligne[]> = { travaux_en_cours: [...l], error_logs: [] };
      assert.deepEqual(await placeSeule(base(x, `travaux_en_cours.${op}`), "u", "plan", async () => { vu++; }), { pris: false }); assert.equal(x.error_logs.length, 1, `${op} : panne muette`);
    }
    assert.equal(vu, 0);
    const reprise: Record<string, Ligne[]> = {}; await placeSeule(base(reprise), "u", "plan", async () => { reprise.travaux_en_cours[0].pris_le = "2099-01-01"; }); assert.equal(reprise.travaux_en_cours.length, 1, "la place reprise par un autre est effacée");
    const sql = readFileSync(join(import.meta.dirname, "../supabase/migrations/064_seances_jumelles.sql"), "utf8");
    assert.match(sql, /alter table public\.workouts add column if not exists debut timestamptz;/); assert.match(sql, /unique \(user_id, marque, workout_id\)/); assert.match(sql, /primary key \(user_id, external_id\)/); assert.match(sql, /primary key \(user_id, travail\)/);
    for (const x of ["seances_jumelles", "travaux_en_cours"]) assert.ok(sql.includes(`grant select, insert, update, delete on table public.${x} to service_role;`));
    for (const x of ["seances_jumelles", "travaux_en_cours"]) { assert.ok(sql.includes(`alter table public.${x} enable row level security`)); assert.ok(sql.includes(`revoke all on table public.${x} from anon, authenticated`)); }
  });
  console.log(`\n${passed} réussis, ${fails.length} échoués`);
  if (fails.length) { for (const f of fails) console.log("  ✗ " + f); process.exit(1); }
}
void main();
