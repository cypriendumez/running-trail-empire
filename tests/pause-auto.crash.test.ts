/**
 * LA PAUSE AUTOMATIQUE (21/12/2026) : au feu rouge, le chrono s'arrête à l'instant de l'arrêt et
 * repart au premier pas, sans couper un marcheur, un tunnel ou un téléphone à l'heure fausse.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { suivrePauseAuto, pauseAutoVoulue, PAUSE_AUTO_INITIALE } from "../src/lib/enregistrer/pause-auto";
import { avancerGps, ETAT_INITIAL, type PointGps } from "../src/lib/enregistrer/gps";
import { ligneTrace, pointsHorodates } from "../src/lib/enregistrer/trace";
import { computeSplits } from "../src/lib/segments/splits";

let passed = 0; const fails: string[] = [];
const test = (n: string, f: () => void) => { try { f(); passed++; console.log(`  OK ${n}`); } catch (e) { fails.push(n); console.log(`  ✗ ${n} — ${(e as Error).message}`); } };
const hasard = (g: number) => () => { let s = 0; for (let i = 0; i < 12; i++) { g = (g * 1103515245 + 12345) % 2147483648; s += g / 2147483648; } return s - 6; };
const C: [number, number] = [50.6413, 3.0445], M = 111195, COS = Math.cos((C[0] * Math.PI) / 180), T0 = 1.8e12;

type Puce = "doppler" | "iphone" | "zero" | "rien";
type Phase = { s: number; v: number; muet?: boolean };
/** Une sortie seconde par seconde, avec le chrono tenu comme dans `GhostRunner`. */
function sortie(phases: Phase[], puce: Puce, o: { graine?: number; erreur?: number; precision?: number; retardHorloge?: number; paquet?: [number, number] } = {}) {
  const g = hasard(o.graine ?? 7), k = Math.exp(-1 / 30), err = o.erreur ?? 2, dec = o.retardHorloge ?? 0;
  let nx = 0, ny = 0, x = 0, t = 0, e = PAUSE_AUTO_INITIALE, gps = ETAT_INITIAL, metres = 0, chrono = 0, horloge = T0, pauses = 0;
  const trace: [number, number][] = [], temps: number[] = [], evts: { type: string; a: number }[] = [];
  let attente: PointGps[] = [];
  const recevoir = (p: PointGps, now: number) => {
    const r = suivrePauseAuto(e, p, now); e = r.etat;
    if (r.evenement) {
      evts.push({ type: r.evenement.type, a: (r.evenement.a - T0) / 1000 });
      if (r.evenement.type === "pause") { pauses++; const n = Math.max(0, Math.floor((now - horloge) / 1000)); horloge += n * 1000; chrono += n; chrono = Math.max(0, chrono - Math.max(0, Math.round((horloge - r.evenement.a) / 1000))); }
      else horloge = Math.min(now, r.evenement.a);
    }
    if (e.enPause) return;
    const s = avancerGps(gps, p); gps = s.etat; metres += s.metres;
    if (s.motif === "compte" || s.motif === "premier") { trace.push([p.lat, p.lng]); temps.push((p.time - T0) / 1000); }
  };
  for (const ph of phases) for (let i = 0; i < ph.s; i++) {
    t++; x += ph.v;
    nx = k * nx + err * Math.sqrt(1 - k * k) * g() / 1.4; ny = k * ny + err * Math.sqrt(1 - k * k) * g() / 1.4;
    const now = T0 + t * 1000, bruit = Math.max(0, ph.v + 0.15 * g());
    const speed = puce === "rien" ? null : puce === "zero" ? 0 : ph.v === 0 ? (puce === "iphone" ? null : Math.abs(0.1 * g())) : bruit;
    const p: PointGps = { lat: C[0] + (x + nx) / M, lng: C[1] + ny / (M * COS), accuracy: o.precision ?? 6, speed, time: now - dec };
    const gele = o.paquet && t >= o.paquet[0] && t < o.paquet[1];
    if (!ph.muet) attente.push(p);
    if (gele) continue; // système endormi : ni points, ni minuterie
    for (const q of attente) recevoir(q, now);
    attente = [];
    const n = Math.floor((now - horloge) / 1000); if (n > 0) { horloge += n * 1000; if (!e.enPause) chrono += n; }
  }
  return { chrono, metres, pauses, trace, temps, evts, enPause: e.enPause };
}
const FEU: Phase[] = [{ s: 600, v: 3 }, { s: 45, v: 0 }, { s: 600, v: 3 }, { s: 90, v: 0 }, { s: 600, v: 3 }];

console.log("\n=== PAUSE AUTOMATIQUE ===\n");
test("deux feux rouges : le chrono ne garde que la course, quelle que soit la puce GPS", () => {
  for (const puce of ["doppler", "iphone", "zero", "rien"] as const) for (const graine of [1, 7, 42, 99]) {
    const r = sortie(FEU, puce, { graine }), nom = `${puce}, graine ${graine}`;
    assert.equal(r.pauses, 2, `${nom} : ${r.pauses} pause(s)`);
    // Sans aucune mesure de vitesse, la pause peut commencer tard : jamais une seconde de COURSE en trop retirée.
    assert.ok(r.chrono >= 1788 && r.chrono <= (puce === "doppler" ? 1806 : puce === "iphone" ? 1815 : 1830), `${nom} : ${r.chrono} s au lieu de 1800`);
    assert.ok(Math.abs(r.metres / 5400 - 1) < 0.02, `${nom} : ${Math.round(r.metres)} m`);
    const allure = r.chrono / (r.metres / 1000);
    assert.ok(Math.abs(allure - 333.3) < 9, `${nom} : ${allure.toFixed(0)} s/km`);
  }
});
test("une course sans arrêt n'est jamais coupée, ni une marche, même GPS imprécis", () => {
  for (const puce of ["doppler", "zero", "rien"] as const) for (const graine of [1, 7, 42, 99]) for (const v of [3, 1.4, 0.9]) {
    const r = sortie([{ s: 1800, v }], puce, { graine, erreur: 4, precision: 15 });
    assert.equal(r.pauses, 0, `${puce} à ${v} m/s, graine ${graine} : ${r.pauses} pause(s)`); assert.equal(r.chrono, 1800);
  }
});
test("avant le premier pas, le chrono attend le coureur sans se couper", () => {
  for (const puce of ["doppler", "rien"] as const) assert.equal(sortie([{ s: 60, v: 0 }], puce).pauses, 0, puce);
});
test("un tunnel n'est pas un arrêt, et un signal perdu juste après un feu rend le temps couru", () => {
  assert.equal(sortie([{ s: 300, v: 3 }, { s: 120, v: 3, muet: true }, { s: 300, v: 3 }], "doppler").chrono, 720);
  const r = sortie([{ s: 300, v: 3 }, { s: 30, v: 0 }, { s: 120, v: 3, muet: true }, { s: 300, v: 3 }], "doppler");
  assert.equal(r.pauses, 1); assert.ok(Math.abs(r.chrono - 720) <= 5, `${r.chrono} s`);
  assert.ok(Math.abs(r.metres / 2160 - 1) < 0.02, `${Math.round(r.metres)} m`);
});
test("horloge du téléphone décalée de 8 s, ou points livrés en paquet : même chrono", () => {
  for (const retardHorloge of [8000, -8000]) { const r = sortie(FEU, "doppler", { retardHorloge }); assert.ok(Math.abs(r.chrono - 1800) <= 6, `${retardHorloge} : ${r.chrono}`); }
  const r = sortie(FEU, "doppler", { paquet: [590, 700] });
  assert.equal(r.pauses, 2); assert.ok(Math.abs(r.chrono - 1800) <= 6, `${r.chrono} s`);
});
test("arrêté longtemps, la dérive du GPS n'ajoute presque rien", () => {
  for (const graine of [1, 7, 42]) { const r = sortie([{ s: 300, v: 3 }, { s: 1200, v: 0 }], "doppler", { graine, erreur: 4 }); assert.ok(r.enPause); assert.ok(r.metres < 915, `${Math.round(r.metres)} m`); assert.ok(r.chrono <= 303, `${r.chrono}`); }
});
test("long arrêt au GPS moyen : ni pauses et reprises en chaîne, ni kilomètres fantômes", () => {
  for (const puce of ["doppler", "iphone", "zero", "rien"] as const) for (const graine of [1, 7, 42]) {
    const r = sortie([{ s: 300, v: 3 }, { s: 1200, v: 0 }], puce, { graine, erreur: 8, precision: 12 }), nom = `${puce}, graine ${graine} : ${r.pauses} pause(s), ${r.chrono} s, ${Math.round(r.metres)} m`;
    const sur = puce === "doppler" || puce === "iphone";
    assert.ok(r.pauses >= 1 && r.pauses <= 3, nom); assert.ok(r.chrono < (sur ? 340 : 480), nom); assert.ok(r.metres < (sur ? 960 : 1050), nom);
  }
});
test("iPhone muet à l'arrêt : une petite dérive ne rend pas de secondes d'arrêt au chrono", () => {
  for (let graine = 13; graine <= 1950; graine += 13) { const r = sortie(FEU, "iphone", { graine, erreur: 3 }); assert.ok(Math.abs(r.chrono - 1800) <= 5, `graine ${graine} : ${r.chrono} s`); }
});
test("deux minutes sans signal, revenu au même endroit : c'est de la course, pas un arrêt", () => {
  const r = sortie([{ s: 300, v: 3 }, { s: 60, v: 3, muet: true }, { s: 60, v: -3, muet: true }, { s: 12, v: 0 }, { s: 300, v: 3 }], "rien", { erreur: 1 });
  assert.ok(Math.abs(r.chrono - 732) <= 3, `${r.chrono} s`);
});
test("un trailer à 1,6 km/h en montée raide n'est pas mis en pause", () => {
  for (const graine of [1, 7, 42]) { const r = sortie([{ s: 300, v: 3 }, { s: 600, v: 0.45 }, { s: 300, v: 3 }], "doppler", { graine }); assert.ok(Math.abs(r.chrono - 1200) <= 3, `${r.chrono} s`); }
});
test("la séance enregistrée relit l'arrêt comme un arrêt", () => {
  const r = sortie(FEU, "doppler"), l = ligneTrace("w", "u", pointsHorodates(r.trace, r.temps)!);
  for (const s of computeSplits(l.points.map(([lat, lon, t]) => ({ lat: lat!, lon: lon!, t: t! }))).filter((x) => !x.partial))
    assert.ok(Math.abs(s.movingSeconds / s.distanceKm - 333) < 15, `km ${s.km} : ${Math.round(s.movingSeconds / s.distanceKm)} s/km`);
});
test("réglage : allumée par défaut, coupée sur demande, stockage refusé sans dégât", () => {
  assert.equal(pauseAutoVoulue({ getItem: () => null }), true); assert.equal(pauseAutoVoulue({ getItem: () => "non" }), false);
  assert.equal(pauseAutoVoulue({ getItem: () => { throw new Error("x"); } }), true); assert.equal(pauseAutoVoulue(null), true);
});
test("l'écran applique la pause au chrono, jamais à une séance à la durée, et l'appli reçoit des points à l'arrêt", () => {
  const net = (f: string) => readFileSync(f, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
  const s = net("src/components/ghost-runner/GhostRunner.tsx");
  assert.match(s, /if \(pauseAutoVoulueRef\.current && sessionKindRef\.current === "pace"\)/);
  assert.match(s, /if \(suite\.etat\.enPause\) \{ montrerPosition\(latitude, longitude\); return; \}/);
  assert.equal(s.split("if (pausedRef.current || pauseAutoRef.current.enPause) break;").length - 1, 2);
  assert.match(s, /pausedRef\.current = !pausedRef\.current; oublierPauseAuto\(\);/);
  assert.equal(s.split("lastPosRef.current = ETAT_INITIAL; oublierPauseAuto();").length - 1, 2);
  assert.match(s, /elapsedRef\.current - Math\.max\(0, Math\.round\(\(horlogeRef\.current - ev\.a\) \/ 1000\)\)/);
  assert.match(s, /else horlogeRef\.current = Math\.min\(Date\.now\(\), ev\.a\);/);
  assert.match(net("src/lib/native/geo.ts"), /distanceFilter: 0,/);
});
console.log(`\n${passed} test(s) passé(s), ${fails.length} échec(s)`);
if (fails.length) process.exit(1);
