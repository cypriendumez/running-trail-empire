/**
 * LES SEGMENTS SE DÉTECTENT VRAIMENT (25/12/2026).
 *
 * La page promettait une détection automatique que rien ne lançait, et montrait à tous les
 * coureurs les segments d'un seul. L'ancien moteur, essayé sur des traces fabriquées, donnait un
 * chrono sur une rue parallèle jamais courue, perdait un passage précédé d'une boucle, et ne
 * trouvait rien dans 60 footings identiques dès que 8 sorties plus longues existaient ailleurs.
 */
import { planVignette, rattraper, redemander } from "../src/components/segments/VignetteSegment";
import { urlTuile } from "../src/lib/activities/tuiles";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { detecter, modeleDe, passages, preparer, PASSAGES_MIN, SEGMENTS_MAX } from "../src/lib/segments/moteur";
import { idMemoire, mesSegments, sansDoublesEnregistrements, segmentsDeSeance, COURSES_MAX, TYPE_MEMOIRE } from "../src/lib/segments/mesSegments";
import { encodePolyline, haversine, type TrackPoint } from "../src/lib/segments/geo";
import { SEGMENTS_T, nomSegment } from "../src/components/segments/segmentsI18n";
import { TYPES_NOTIFIES } from "../src/lib/notifications/panneau";
import { T } from "../src/lib/i18n/translations";

let passed = 0; const fails: string[] = [];
async function test(nom: string, fn: () => void | Promise<void>) {
  try { await fn(); passed++; console.log(`  OK ${nom}`); }
  catch (e) { fails.push(`${nom} : ${(e as Error).message}`); console.log(`  ✗ ${nom}`); }
}
const codeNu = (f: string) => readFileSync(f, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").split("\n").map((l) => l.replace(/(^|[^:])\/\/.*$/, "$1")).join("\n");

// ── Traces fabriquées, en mètres autour d'un point ───────────────────────────────────────────
const LAT0 = 50, LON0 = 3;
type XY = [number, number];
const geo = ([x, y]: XY) => ({ lat: LAT0 + y / 111_195, lon: LON0 + x / (111_195 * Math.cos((LAT0 * Math.PI) / 180)) });
let graine = 1;
const hasard = () => { graine = (graine * 16807) % 2147483647; return graine / 2147483647 - 0.5; };
/** Court le long des sommets, un point tous les `pas` mètres, à `vitesse` m/s, avec `bruit` m d'erreur GPS. */
function courir(sommets: XY[], o: { pas?: number; vitesse?: number; bruit?: number; alt?: (d: number) => number } = {}): TrackPoint[] {
  const { pas = 12, vitesse = 3, bruit = 0, alt } = o;
  const out: TrackPoint[] = []; let fait = 0;
  const poser = (x: number, y: number) => out.push({ ...geo([x + hasard() * bruit, y + hasard() * bruit]), t: Math.round(fait / vitesse), ...(alt ? { alt: alt(fait) } : {}) });
  poser(...sommets[0]);
  for (let i = 1; i < sommets.length; i++) {
    const [ax, ay] = sommets[i - 1], [bx, by] = sommets[i], l = Math.hypot(bx - ax, by - ay), n = Math.max(1, Math.round(l / pas));
    for (let k = 1; k <= n; k++) { fait += l / n; poser(ax + ((bx - ax) * k) / n, ay + ((by - ay) * k) / n); }
  }
  return out;
}
const LIGNE: XY[] = [[0, 0], [1000, 0]];
const segment = modeleDe(courir(LIGNE));
const sur = (t: TrackPoint[]) => passages(preparer(t), segment.reperes, segment.distance);

async function main() {
  await test("un vrai passage est chronométré, bruit du GPS compris", () => {
    const p = sur(courir([[-300, 0], [1300, 0]], { bruit: 14 }));
    assert.equal(p.length, 1);
    assert.ok(Math.abs(p[0].secondes - 333) <= 12, `1 000 m à 3 m/s = 333 s, obtenu ${p[0].secondes}`);
  });
  await test("une rue parallèle à 100 m ne reçoit aucun chrono", () => {
    assert.deepEqual(sur(courir([[-300, 0], [0, 0], [0, 100], [1000, 100], [1000, 0], [1300, 0]])), []);
  });
  await test("une boucle avant la portion ne fait pas perdre le passage", () => {
    assert.equal(sur(courir([[-300, 0], [0, 0], [0, 600], [-300, 600], [-300, 0], [1300, 0]])).length, 1);
  });
  await test("le sens inverse n'est pas le même segment", () => {
    assert.deepEqual(sur(courir([[1300, 0], [-300, 0]])), []);
  });
  await test("deux passages dans la même sortie comptent chacun", () => {
    const p = sur(courir([[-100, 0], [1100, 0], [1100, 300], [-100, 300], [-100, 0], [1100, 0]]));
    assert.equal(p.length, 2);
    assert.ok(p.every((x) => x.secondes > 300 && x.secondes < 370), JSON.stringify(p));
  });
  await test("piétiner au départ n'allonge pas le temps", () => {
    const allers: XY[] = [[-300, 0], [0, 0]];
    for (let k = 0; k < 5; k++) allers.push([-45, 0], [0, 0]);
    const p = sur(courir([...allers, [1300, 0]]));
    assert.equal(p.length, 1);
    assert.ok(p[0].secondes <= 350, `1 000 m en 333 s, affichés ${p[0].secondes} s`);
  });
  await test("une montre qui pose un point tous les 100 m est reconnue", () => {
    const p = sur(courir([[-300, 0], [1300, 0]], { pas: 100 }));
    assert.equal(p.length, 1);
    assert.ok(Math.abs(p[0].secondes - 333) <= 12, `${p[0].secondes}`);
  });
  await test("un signal perdu au milieu ne se comble pas", () => {
    const t = courir([[-300, 0], [1300, 0]]);
    assert.deepEqual(sur(t.filter((p) => { const x = haversine(LAT0, LON0, p.lat, p.lon); return !(p.lon > LON0 && x > 300 && x < 700); })), []);
  });

  await test("des allers-retours sur place ne passent pas pour le segment", () => {
    const zigzag: XY[] = [[-300, 0], [0, 0]];
    for (let x = 25; x <= 1000; x += 25) zigzag.push([x, (x / 25) % 2 ? 30 : -30]);
    assert.deepEqual(sur(courir([...zigzag, [1300, 0]])), [], "2,6 km courus comptent pour 1 km");
    // 30 m en arrière tous les 100 m, sans jamais quitter la rue : 1,6 km courus.
    const recule: XY[] = [[-300, 0], [0, 0]];
    for (let x = 100; x <= 1000; x += 100) recule.push([x, 0], [x - 30, 0], [x, 0]);
    assert.deepEqual(sur(courir([...recule, [1300, 0]], { pas: 10 })), [], "1,6 km courus comptent pour 1 km");
  });

  const neufs = (...a: Parameters<typeof detecter>) => detecter(...a).nouveaux;
  const tour: XY[] = [[0, 0], [2500, 0], [2500, 900], [0, 900], [0, 0]];
  const footings = (n: number, bruit = 14) => Array.from({ length: n }, () => preparer(courir(tour, { bruit })));
  await test("trois footings identiques donnent des segments, deux n'en donnent aucun", () => {
    assert.ok(neufs(footings(PASSAGES_MIN)).length > 0);
    assert.deepEqual(neufs(footings(PASSAGES_MIN - 1)), []);
  });
  await test("une troisième sortie qui croise seulement la portion ne la fait pas compter", () => {
    // Elle touche le début, le milieu et la fin, par un autre chemin.
    const droit: XY[] = [[0, 0], [1450, 0]], autre: XY[] = [[200, 0], [200, 200], [700, 200], [700, 0], [700, 200], [1200, 200], [1200, 0], [1200, 400]];
    assert.deepEqual(neufs([courir(droit), courir(droit), courir(autre)].map(preparer)), []);
    assert.equal(neufs([courir(droit), courir(droit), courir(droit)].map(preparer)).length, 1);
  });
  await test("chaque segment détecté est retrouvé par le chronométrage dans trois sorties", () => {
    const traces = footings(5), s = neufs(traces);
    assert.ok(s.length > 0);
    for (const x of s) assert.ok(traces.filter((t) => passages(t, x.reperes, x.distance).length).length >= PASSAGES_MIN);
  });
  await test("60 footings restent visibles derrière 8 sorties plus longues ailleurs", () => {
    const ailleurs = Array.from({ length: 8 }, (_, i) => preparer(courir([[20_000 * (i + 1), 0], [20_000 * (i + 1), 12_000]], { pas: 10 })));
    const debut = performance.now(), s = neufs([...ailleurs, ...footings(60)]);
    assert.ok(s.length > 0);
    assert.ok(performance.now() - debut < 5000, "le calcul prend plus de cinq secondes");
  });
  await test("les abords du départ et de l'arrivée sont écartés", () => {
    for (const s of neufs(footings(4, 0))) for (const p of [s.points[0], s.points[s.points.length - 1]])
      assert.ok(haversine(LAT0, LON0, p.lat, p.lon) >= 185, "un segment commence ou finit à la porte du coureur");
  });
  await test("pas de quasi-doublons, ni entre eux ni avec les segments déjà gardés", () => {
    const traces = footings(6), s = neufs(traces);
    assert.ok(s.length >= 2 && s.length <= 7 && 7 < SEGMENTS_MAX, `${s.length} segments sur un tour de 6,8 km`);
    assert.deepEqual(detecter(traces, s), { restent: s.map((_, i) => i), nouveaux: [] });
  });
  await test("les douze places vont aux portions les plus courues, pas aux premières trouvées", () => {
    // Trois sorties longues remplissent les places ; puis le coureur déménage et court ailleurs.
    const longues = Array.from({ length: 3 }, () => preparer(courir([[50_000, 0], [70_000, 0]], { bruit: 10 })));
    const avant = neufs(longues);
    assert.equal(avant.length, SEGMENTS_MAX);
    const { restent, nouveaux } = detecter([...longues, ...footings(20)], avant);
    assert.ok(nouveaux.length >= 4, `${nouveaux.length} nouveaux segments après 20 footings`);
    assert.equal(restent.length + nouveaux.length, SEGMENTS_MAX);
  });
  await test("un segment connu ne cède pas sa place pour une sortie d'écart", () => {
    const ligne = (x: number) => preparer(courir([[x, 0], [x + 1450, 0]]));
    const connu = neufs([ligne(0), ligne(0), ligne(0), ligne(0), ligne(0)]);
    assert.equal(connu.length, 1);
    // Une portion décalée de 500 m, courue une fois de plus que la première.
    const r = detecter([...Array.from({ length: 5 }, () => ligne(0)), ...Array.from({ length: 6 }, () => ligne(500))], connu);
    assert.deepEqual(r.restent, [0]);
    // Et il part dès qu'il n'a plus trois sorties, même si le coureur en a d'autres ailleurs.
    assert.deepEqual(detecter([ligne(0), ligne(0), ligne(9000), ligne(18_000)], connu), { restent: [], nouveaux: [] });
  });

  // ── Le calcul par coureur, sur une fausse base ─────────────────────────────────────────────
  type Ligne = Record<string, unknown>;
  type Req = { table: string; colonnes: string; filtres: [string, unknown][] };
  function fausseBase(tables: Record<string, Ligne[]>, panne?: (r: Req) => boolean) {
    const requetes: Req[] = [], ecrits: Ligne[] = [];
    const from = (table: string) => {
      const r: Req = { table, colonnes: "", filtres: [] };
      let lignes = [...(tables[table] ?? [])];
      const rendre = () => { requetes.push(r); return panne?.(r) ? { data: null, error: { code: "57014", message: "canceling statement" } } : { data: lignes, error: null }; };
      const q: Record<string, unknown> = {
        select: (c: string) => { r.colonnes = c; return q; },
        eq: (c: string, v: unknown) => { r.filtres.push([c, v]); lignes = lignes.filter((l) => l[c] === v); return q; },
        in: (c: string, v: unknown[]) => { r.filtres.push([c, v]); lignes = lignes.filter((l) => v.includes(l[c])); return q; },
        gte: (c: string, v: string) => { lignes = lignes.filter((l) => String(l[c]) >= v); return q; },
        lte: (c: string, v: string) => { lignes = lignes.filter((l) => String(l[c]) <= v); return q; },
        order: () => q, limit: (n: number) => { lignes = lignes.slice(0, n); return q; },
        maybeSingle: async () => { const x = rendre(); return { data: x.data?.[0] ?? null, error: x.error }; },
        upsert: async (l: Ligne) => { ecrits.push(l); tables[table] = [...(tables[table] ?? []).filter((x) => x.id !== l.id), JSON.parse(JSON.stringify(l))]; return { error: null }; },
        then: (ok: (v: unknown) => void) => ok(rendre()),
      };
      return q;
    };
    return { sb: { from } as never, requetes, ecrits, tables };
  }
  const JOUR = "2026-12-25";
  const commune = (nom: string | null, vus: string[] = []) => (async (u: string) => { vus.push(String(u)); return nom === null ? new Response("", { status: 503 }) : new Response(JSON.stringify([{ nom }])); }) as unknown as typeof fetch;
  function coureur(user: string, n: number, o: { sport?: string | null; alt?: (d: number) => number; vitesse?: (i: number) => number } = {}) {
    const workouts: Ligne[] = [], activity_tracks: Ligne[] = [];
    for (let i = 0; i < n; i++) {
      const id = `${user}-${i}`, pts = courir(tour, { bruit: 10, alt: o.alt, vitesse: o.vitesse?.(i) ?? 3 });
      workouts.push({ id, user_id: user, date: `2026-12-${String(20 - i).padStart(2, "0")}`, sport: o.sport === undefined ? "run" : o.sport, distance_km: 6.8, duration_seconds: Math.round(6800 / (o.vitesse?.(i) ?? 3)), external_id: `i${id}` });
      activity_tracks.push({ workout_id: id, user_id: user, has_gps: true, point_count: pts.length, polyline: encodePolyline(pts), points: pts.map((p) => [p.lat, p.lon, p.t, p.alt ?? null, null, null, null]) });
    }
    return { workouts, activity_tracks, notifications: [] as Ligne[] };
  }
  const ok = (r: Awaited<ReturnType<typeof mesSegments>>) => { assert.equal(r.etat, "ok"); return r as Extract<typeof r, { etat: "ok" }>; };

  await test("un coureur voit ses segments, avec ses temps, son dénivelé et la commune", async () => {
    const vus: string[] = [], b = fausseBase(coureur("a", 4, { vitesse: (i) => (i === 2 ? 4 : 3), alt: (d) => 20 + d * 0.03 }));
    const r = ok(await mesSegments(b.sb, { userId: "a", jour: JOUR, fetch: commune("Lambersart", vus) }));
    assert.ok(r.segments.length >= 2);
    const s = r.segments[0];
    assert.equal(s.passages.length, 4);
    assert.equal(s.commune, "Lambersart");
    assert.ok(s.montee_m !== null && s.montee_m > 15 && s.montee_m < 40, `D+ ${s.montee_m}`);
    assert.equal(s.passages[0].date, "2026-12-20", "le dernier passage n'est pas en tête");
    const temps = (id: string) => s.passages.find((p) => p.seance === id)!.secondes;
    assert.ok(Math.abs(temps("a-2") / temps("a-1") - 0.75) < 0.05, `4 m/s contre 3 m/s : ${temps("a-2")} s et ${temps("a-1")} s`);
    assert.ok(vus.length > 0 && vus.every((u) => /lat=\d+(\.\d{1,2})?&lon=\d+(\.\d{1,2})?&/.test(u)), `position trop précise : ${vus[0]}`);
    const seance = segmentsDeSeance(r, "a-2");
    assert.ok(seance.length > 0 && seance.every((x) => x.rang === 1 && x.total === 4), JSON.stringify(seance));
    assert.deepEqual(segmentsDeSeance(r, "inconnue"), []);
  });
  await test("sans altitude, le dénivelé est inconnu, jamais zéro", async () => {
    const r = ok(await mesSegments(fausseBase(coureur("a", 3)).sb, { userId: "a", jour: JOUR, fetch: commune("X") }));
    assert.ok(r.segments.length > 0 && r.segments.every((s) => s.montee_m === null));
  });
  await test("chaque lecture est limitée au compte qui regarde", async () => {
    const a = coureur("a", 2), z = coureur("z", 5);
    const b = fausseBase({ workouts: [...a.workouts, ...z.workouts], activity_tracks: [...a.activity_tracks, ...z.activity_tracks], notifications: [] });
    assert.deepEqual(ok(await mesSegments(b.sb, { userId: "a", jour: JOUR, fetch: commune("X") })).segments, [], "les courses d'un autre comptent pour les siennes");
    await mesSegments(b.sb, { userId: "z", jour: JOUR, fetch: commune("X") });
    assert.ok(b.requetes.length >= 6);
    for (const r of b.requetes) assert.ok(r.filtres.some(([c]) => c === "user_id"), `${r.table} lue sans filtre de compte`);
  });
  await test("la deuxième visite ne relit aucune trace, une course de plus n'en relit qu'une", async () => {
    const tout = coureur("a", 5), b = fausseBase({ workouts: tout.workouts.slice(1), activity_tracks: tout.activity_tracks, notifications: [] });
    const un = ok(await mesSegments(b.sb, { userId: "a", jour: JOUR, fetch: commune("X") }));
    b.requetes.length = 0;
    assert.deepEqual(ok(await mesSegments(b.sb, { userId: "a", jour: JOUR, fetch: commune("X") })), un);
    assert.ok(!b.requetes.some((r) => /points|polyline/.test(r.colonnes)), "les traces sont relues à chaque visite");
    assert.equal(b.ecrits.length, 1);
    b.tables.workouts = tout.workouts; b.requetes.length = 0;
    const deux = ok(await mesSegments(b.sb, { userId: "a", jour: JOUR, fetch: commune("X") }));
    const lues = b.requetes.filter((r) => /points/.test(r.colonnes)).flatMap((r) => r.filtres.find(([c]) => c === "workout_id")![1] as string[]);
    assert.deepEqual(lues, ["a-0"]);
    assert.equal(deux.segments[0].passages.length, 5);
    for (const s of un.segments) assert.ok(deux.segments.some((x) => x.id === s.id), "un segment connu a changé d'identité");
  });
  await test("une course supprimée emporte ses passages, et le segment sous trois sorties", async () => {
    const t = coureur("a", 3), b = fausseBase(t);
    assert.ok(ok(await mesSegments(b.sb, { userId: "a", jour: JOUR, fetch: commune("X") })).segments.length > 0);
    b.tables.workouts = t.workouts.slice(1);
    assert.deepEqual(ok(await mesSegments(b.sb, { userId: "a", jour: JOUR, fetch: commune("X") })).segments, []);
    // Il quitte aussi la mémoire : gardé, il occuperait une des douze places pour toujours.
    assert.deepEqual((b.ecrits[b.ecrits.length - 1].data as { segments: unknown[] }).segments, []);
  });
  await test("un segment garde son numéro quand un autre disparaît", async () => {
    const b = fausseBase(coureur("a", 3));
    const un = ok(await mesSegments(b.sb, { userId: "a", jour: JOUR, fetch: commune("X") }));
    assert.deepEqual(un.segments.map((s) => s.numero).sort(), un.segments.map((_, i) => i + 1));
    const m = b.tables.notifications[0].data as { signature: string; segments: { id: string; numero: number }[] };
    m.segments = m.segments.filter((s) => s.numero !== 1); m.signature = "";
    const deux = ok(await mesSegments(b.sb, { userId: "a", jour: JOUR, fetch: commune("X") }));
    for (const s of m.segments) assert.equal(deux.segments.find((x) => x.id === s.id)?.numero, s.numero);
    assert.ok(!deux.segments.some((s) => s.numero === 1), "le numéro d'un segment disparu ressert pour un autre");
    assert.equal(new Set(deux.segments.map((s) => s.numero)).size, deux.segments.length, "deux segments portent le même numéro");
  });
  await test("une trace remplacée sous la même séance est rechronométrée", async () => {
    const t = coureur("a", 3), b = fausseBase(t);
    const un = ok(await mesSegments(b.sb, { userId: "a", jour: JOUR, fetch: commune("X") })).segments[0];
    const lente = courir(tour, { vitesse: 2, pas: 11, bruit: 5 });
    Object.assign(t.activity_tracks[0], { point_count: lente.length, polyline: encodePolyline(lente), points: lente.map((p) => [p.lat, p.lon, p.t, null]) });
    const deux = ok(await mesSegments(b.sb, { userId: "a", jour: JOUR, fetch: commune("X") })).segments.find((s) => s.id === un.id)!;
    const temps = (s: typeof un) => s.passages.find((p) => p.seance === "a-0")!.secondes;
    assert.ok(temps(deux) > temps(un) * 1.3, `${temps(un)} s puis ${temps(deux)} s`);
  });
  await test("la même course reçue de la montre et du téléphone, tracés compris, n'est comptée qu'une fois", async () => {
    const t = coureur("a", 2), n = t.workouts.length;
    for (let i = 0; i < n; i++) {
      t.workouts.push({ ...t.workouts[i], id: `tel${i}`, external_id: null, distance_km: 7.1 });
      t.activity_tracks.push({ ...t.activity_tracks[i], workout_id: `tel${i}` });
    }
    const r = ok(await mesSegments(fausseBase(t).sb, { userId: "a", jour: JOUR, fetch: commune("X") }));
    assert.equal(r.courses, 2);
    assert.deepEqual(r.segments, [], "deux sorties enregistrées deux fois font un segment");
  });
  await test("une séance sans tracé n'écarte pas la course du téléphone du même jour", async () => {
    const t = coureur("a", 3); t.workouts.forEach((w) => { w.external_id = null; });
    t.workouts.push(...t.workouts.map((w, i) => ({ ...w, id: `p${i}`, external_id: `polar:${i}` })));
    const r = ok(await mesSegments(fausseBase(t).sb, { userId: "a", jour: JOUR, fetch: commune("X") }));
    assert.equal(r.courses, 3);
    assert.ok(r.segments.length > 0);
  });
  await test("le vélo et la marche ne créent pas de segment", async () => {
    for (const sport of ["bike", "walk"]) assert.deepEqual(ok(await mesSegments(fausseBase(coureur("a", 4, { sport })).sb, { userId: "a", jour: JOUR, fetch: commune("X") })).segments, [], sport);
  });
  await test("un temps impossible à pied n'est jamais affiché", async () => {
    const r = ok(await mesSegments(fausseBase(coureur("a", 5, { vitesse: (i) => (i === 0 ? 14 : 3) })).sb, { userId: "a", jour: JOUR, fetch: commune("X") }));
    assert.ok(r.segments.length > 0 && r.segments.every((s) => s.passages.length === 4 && !s.passages.some((p) => p.seance === "a-0")));
    const peu = ok(await mesSegments(fausseBase(coureur("a", 4, { vitesse: (i) => (i < 2 ? 14 : 3) })).sb, { userId: "a", jour: JOUR, fetch: commune("X") }));
    assert.deepEqual(peu.segments, [], "un segment s'affiche avec deux temps seulement");
    // Le résumé de la montre peut sembler normal quand le temps de la trace, lui, est faux.
    const t = coureur("a", 4, { vitesse: (i) => (i < 2 ? 14 : 3) }); t.workouts.forEach((w) => { w.duration_seconds = 2270; });
    const faux = ok(await mesSegments(fausseBase(t).sb, { userId: "a", jour: JOUR, fetch: commune("X") }));
    assert.equal(faux.courses, 4);
    assert.deepEqual(faux.segments, []);
    // À 27 km/h de moyenne, c'est une voiture : toute la séance sort du calcul.
    assert.equal(ok(await mesSegments(fausseBase(coureur("a", 4, { vitesse: (i) => (i === 0 ? 7.5 : 3) })).sb, { userId: "a", jour: JOUR, fetch: commune("X") })).courses, 3);
  });
  await test("une panne se dit, et n'écrase pas ce qui était gardé", async () => {
    for (const table of ["workouts", "activity_tracks", "notifications"]) {
      const b = fausseBase(coureur("a", 4), (r) => r.table === table);
      assert.deepEqual(await mesSegments(b.sb, { userId: "a", jour: JOUR, fetch: commune("X") }), { etat: "panne" }, table);
      assert.equal(b.ecrits.length, 0, `${table} en panne, et la mémoire est réécrite`);
    }
    // La dernière lecture, celle des temps, échoue seule : pas de segments sans temps gardés pour de bon.
    const b = fausseBase(coureur("a", 4), (r) => r.colonnes.includes("points"));
    assert.deepEqual(await mesSegments(b.sb, { userId: "a", jour: JOUR, fetch: commune("X") }), { etat: "panne" });
    assert.equal(b.ecrits.length, 0);
  });
  await test("le service des communes en panne : segments affichés, commune redemandée ensuite", async () => {
    const b = fausseBase(coureur("a", 3));
    assert.ok(ok(await mesSegments(b.sb, { userId: "a", jour: JOUR, fetch: commune(null) })).segments.every((s) => s.commune === null));
    const vus: string[] = [];
    await mesSegments(b.sb, { userId: "a", jour: JOUR, fetch: commune("Lille", vus) });
    assert.deepEqual(vus, [], "le service en panne est rappelé à chaque visite");
    assert.ok(ok(await mesSegments(b.sb, { userId: "a", jour: "2026-12-26", fetch: commune("Lille") })).segments.every((s) => s.commune === "Lille"));
  });
  await test("au-delà de cent courses, les plus anciennes sont laissées", async () => {
    const t = coureur("a", 1), n = 250;
    const workouts = Array.from({ length: n }, (_, i) => ({ ...t.workouts[0], id: `w${String(i).padStart(3, "0")}`, distance_km: 5 + i, duration_seconds: (5 + i) * 330, external_id: `i${i}` }));
    const b = fausseBase({ workouts, activity_tracks: workouts.slice(50).map((w) => ({ workout_id: w.id, user_id: "a", has_gps: true, point_count: 0, polyline: "", points: [] })), notifications: [] });
    assert.equal(ok(await mesSegments(b.sb, { userId: "a", jour: JOUR, fetch: commune("X") })).courses, COURSES_MAX);
  });
  await test("la même course au téléphone et à la montre compte une fois, deux footings du jour comptent deux fois", () => {
    const s = (id: string, external_id: string | null, distance_km: number) => ({ id, date: "2026-12-20", sport: "run", distance_km, duration_seconds: 3600, external_id });
    assert.deepEqual(sansDoublesEnregistrements([s("tel", null, 11), s("montre", "i1", 10)]).map((x) => x.id), ["montre"]);
    assert.equal(sansDoublesEnregistrements([s("matin", "i1", 10), s("soir", "i2", 10)]).length, 2);
    assert.equal(sansDoublesEnregistrements([s("tel", null, 5), s("montre", "i1", 10)]).length, 2);
    // La même course reçue d'intervals.icu ET en direct de la marque.
    for (const m of ["polar", "garmin", "hammerhead", "wahoo"]) assert.equal(sansDoublesEnregistrements([s("icu", "i1", 10), s("direct", `${m}:1`, 10)]).length, 1, m);
  });
  await test("la mémoire est une seule ligne par compte, absente du panneau de notifications", () => {
    assert.match(idMemoire("a"), /^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-8[0-9a-f]{3}-[0-9a-f]{12}$/);
    assert.equal(idMemoire("a"), idMemoire("a"));
    assert.notEqual(idMemoire("a"), idMemoire("b"));
    assert.ok(!TYPES_NOTIFIES.has(TYPE_MEMOIRE));
  });

  await test("au-delà d'un paquet de traces, aucun passage ne se perd", async () => {
    const t = coureur("a", 20), u = coureur("b", 20);
    t.workouts.push(...u.workouts.map((w) => ({ ...w, user_id: "a", date: String(w.date).replace("2026-12", "2026-11") })));
    t.activity_tracks.push(...u.activity_tracks.map((w) => ({ ...w, user_id: "a" })));
    const x = ok(await mesSegments(fausseBase(t).sb, { userId: "a", jour: JOUR, fetch: commune("X") }));
    assert.equal(x.courses, 40);
    assert.ok(x.segments.length > 0 && x.segments.every((s) => s.passages.length === 40), JSON.stringify(x.segments.map((s) => s.passages.length)));
  });
  await test("une ville lente à répondre est redemandée tout de suite, une seule fois par endroit", async () => {
    // Le premier appel de CHAQUE adresse échoue : sans second essai, aucun segment n'a de nom.
    const vus: string[] = [];
    const lente = (async (u: string) => {
      vus.push(String(u));
      if (vus.filter((v) => v === String(u)).length === 1) throw new DOMException("trop long", "TimeoutError");
      return new Response(JSON.stringify([{ nom: "Rouen" }]));
    }) as unknown as typeof fetch;
    const b = fausseBase(coureur("a", 3));
    const r = ok(await mesSegments(b.sb, { userId: "a", jour: JOUR, fetch: lente }));
    assert.ok(r.segments.length > 1 && r.segments.every((s) => s.commune === "Rouen"), JSON.stringify(r.segments.map((s) => s.commune)));
    // Deux segments au même endroit : une seule demande.
    const m = b.tables.notifications[0].data as { segments: { polyline: string; commune?: string }[] };
    for (const s of m.segments) { delete s.commune; s.polyline = m.segments[0].polyline; }
    const memes: string[] = [];
    await mesSegments(b.sb, { userId: "a", jour: JOUR, fetch: commune("Rouen", memes) });
    assert.equal(memes.length, 1, `${memes.length} demandes pour un seul endroit`);
  });
  await test("une image de carte refusée est redemandée, même avant que la page écoute, et jamais sans fin", () => {
    const image = (complete: boolean, naturalWidth: number) => ({ src: "u?key=K", dataset: { adresse: "u?key=K" } as DOMStringMap, complete, naturalWidth });
    const tout = (f: () => void) => f();
    const refusee = image(true, 0);
    rattraper(refusee, tout);
    assert.equal(refusee.src, "u?key=K&r=1");
    rattraper(refusee, tout);
    assert.equal(refusee.src, "u?key=K&r=1", "le même refus compte deux fois");
    redemander(refusee, tout); redemander(refusee, tout); redemander(refusee, tout);
    assert.equal(refusee.src, "u?key=K&r=2", "une panne est redemandée sans fin");
    for (const bonne of [image(true, 512), image(false, 0)]) { rattraper(bonne, tout); assert.equal(bonne.src, "u?key=K"); }
    const code = codeNu("src/components/segments/VignetteSegment.tsx");
    assert.match(code, /useEffect\(\(\) => \{ rattraper\(ref\.current\); \}, \[\]\)/);
    assert.match(code, /<img ref=\{ref\} src=\{url\} data-adresse=\{url\}/);
    assert.match(code, /url=\{urlTuile\(t, CLE, false\)\}/);
  });
  await test("la vignette : tracé entier dans le cadre visible, images légères, même un tracé tout droit", () => {
    for (const cle of ["CLE", ""]) for (const xy of [[[0, 0], [1000, 0]], [[0, 0], [0, 1000]], [[0, 0], [400, 300], [100, 700]], [[0, 0], [850, 0]], [[0, 0], [1300, 40]], [[0, 0], [1700, 0]]] as XY[][]) {
      const pts = courir(xy, { pas: 30 });
      for (const poly of [encodePolyline(pts), encodePolyline([pts[0], pts[pts.length - 1]])]) {
        const v = planVignette(poly, cle);
        assert.ok(v, "pas de carte pour un tracé droit");
        const points = [...v.plan.chemin.matchAll(/[ML](-?[\d.]+) (-?[\d.]+)/g)].map((m) => ({ x: +m[1], y: +m[2] }));
        assert.ok(v.fleches.length > 0, "le sens de la course n'est plus indiqué");
        // Sur ordinateur, seuls les 200 px du milieu se voient.
        for (const p of [...points, ...v.fleches]) assert.ok(p.x >= 92 + 10 && p.x <= 292 - 10 && p.y >= 10 && p.y <= 110, JSON.stringify(p));
        // Chaque flèche est posée SUR le tracé.
        for (const f of v.fleches) assert.ok(points.some((p, i) => i > 0 && Math.abs(Math.hypot(p.x - f.x, p.y - f.y) + Math.hypot(points[i - 1].x - f.x, points[i - 1].y - f.y) - Math.hypot(p.x - points[i - 1].x, p.y - points[i - 1].y)) < 1.5), "flèche hors du tracé");
      }
    }
    const t = { z: 14, x: 1, y: 2, gauche: 0, haut: 0 };
    assert.ok(!urlTuile(t, "K", false).includes("@2x"));
    assert.ok(urlTuile(t, "K").includes("@2x"), "le fil d'activités a perdu ses images fines");
  });
  await test("la liste n'attend plus Leaflet, et la page s'affiche avant le calcul", () => {
    const liste = codeNu("src/components/segments/SegmentList.tsx"), vignette = codeNu("src/components/segments/VignetteSegment.tsx");
    assert.match(liste, /<VignetteSegment polyline=\{s\.polyline\} prioritaire=\{i < 3\} \/>/);
    assert.ok(!/SegmentMap|leaflet/i.test(liste + vignette));
    assert.match(vignette, /fetchPriority=\{prioritaire \? "high" : "low"\} onError=\{\(e\) => redemander\(e\.currentTarget\)\}/);
    assert.ok(!/loading=/.test(vignette));
    assert.match(vignette, /\{attributionCarte\(CLE\)\}/);
    assert.match(codeNu("src/app/dashboard/segments/page.tsx"), /<Suspense fallback=\{<Attente \/>\}>\s*<Liste /);
  });

  // ── Les écrans ─────────────────────────────────────────────────────────────────────────────
  await test("les deux écrans appellent la détection, avec la session du coureur", () => {
    assert.match(codeNu("src/app/dashboard/segments/page.tsx"), /const r = await mesSegments\(await createClient\(\), \{ userId, jour \}\)/);
    assert.match(codeNu("src/app/dashboard/segments/page.tsx"), /r\.etat === "panne" \?/);
    assert.match(codeNu("src/app/dashboard/activite/SegmentsDeLaSeance.tsx"), /segmentsDeSeance\(await mesSegments\(await createClient\(\), \{ userId, jour \}\), seance\)/);
    // La séance s'affiche sans attendre le calcul.
    assert.match(codeNu("src/app/dashboard/activite/page.tsx"), /<Suspense fallback=\{null\}><SegmentsDeLaSeance \{\.\.\.segmentsDe\} \/><\/Suspense>/);
    assert.ok(!/mesSegments\(/.test(codeNu("src/app/dashboard/activite/page.tsx")), "la page de séance attend de nouveau le calcul");
    for (const f of ["src/app/dashboard/segments/page.tsx", "src/app/dashboard/activite/page.tsx", "src/app/dashboard/activite/SegmentsDeLaSeance.tsx", "src/lib/segments/mesSegments.ts"]) {
      assert.ok(!/from\("(segments|segment_efforts)"\)/.test(codeNu(f)), `${f} relit les segments d'un autre coureur`);
      assert.ok(!/createAdminClient/.test(codeNu(f)), `${f} contourne la RLS`);
    }
    for (const f of ["src/lib/segments/match.ts", "src/lib/segments/detect.ts", "src/app/api/segments/match/route.ts"]) assert.ok(!existsSync(f), `${f} : un second moteur contredirait le premier`);
  });
  await test("les cinq langues disent la règle appliquée : trois sorties, un kilomètre, 200 mètres", () => {
    for (const l of ["fr", "en", "de", "es", "pt"] as const) {
      assert.match(SEGMENTS_T[l].videAide, /200/, l);
      assert.match(SEGMENTS_T[l].videAide, /trois sorties|three different runs|drei verschiedenen|tres salidas|três corridas/, l);
      assert.match(T[l]["seg.sub"], /\b12\b.*100/, l);
      assert.doesNotMatch(SEGMENTS_T[l].record, /record|rekord|récord|recorde/i, `${l} : un temps pris sur cent courses n'est pas un record`);
    }
    assert.equal(nomSegment("Segment {n}", { numero: 2, commune: "Lille" }), "Segment 2 · Lille");
    assert.equal(nomSegment("Segment {n}", { numero: 2, commune: null }), "Segment 2");
  });
  await test("supprimer son compte efface aussi ses anciens segments, avant le profil", () => {
    const c = codeNu("src/app/api/account/delete/route.ts");
    const i = c.search(/const \{ error: eSegments \} = await admin\.from\("segments"\)\.delete\(\)\.eq\("created_by", user\.id\);\s*if \(eSegments\) return echec\("segments"/);
    assert.ok(i > 0 && i < c.indexOf('from("profiles").delete()'));
  });

  console.log(`\n${passed} test(s) de segments passé(s), ${fails.length} échec(s)`);
  if (fails.length) { for (const f of fails) console.log(`  KO ${f}`); process.exit(1); }
}
void main();
