/**
 * « C'EST NORMAL QUE LES PRÉDICTIONS NE BOUGENT PLUS ? » (15/12/2026)
 *
 * Oui, c'est la règle : la VMA « séances » est le MEILLEUR effort des 120 derniers jours (JOURS_VMA).
 * Celle d'un coureur venait de son marathon du 25/10, ses 10 km du moment ne le battent pas,
 * et les prédictions sont restées les mêmes pendant des semaines. Le défaut était à l'écran : la carte
 * disait « recalculée à chaque synchro », ce qui fait attendre un chiffre qui bouge. Elle dit
 * désormais jusqu'à quand le chiffre tient (`dernierJourEffort`) et comment le faire évoluer.
 *
 *   npx tsx tests/predictions-figees.test.ts
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dernierJourEffort, effortDesSeances, vmaAffichee, JOURS_VMA } from "../src/lib/dashboard/vmaAffichee";
import { repereDuJourCoureur } from "../src/lib/time/fuseau";
import { T } from "../src/lib/i18n/translations";
import { TEXTES } from "../src/lib/indicateurs/textes";

let passed = 0; const fails: string[] = [];
function test(nom: string, fn: () => void) {
  try { fn(); passed++; console.log("  OK " + nom); }
  catch (e) { fails.push(`${nom} — ${(e as Error).message}`); console.log("  ✗ " + nom + "\n      " + (e as Error).message); }
}
const codeNu = (p: string) => readFileSync(p, "utf8").replace(/\/\*[\s\S]*?\*\//g, "")
  .split("\n").map((l) => l.replace(/(^|[^:])\/\/.*$/, "$1")).join("\n");
const midi = (jour: string) => Date.parse(`${jour}T12:00:00Z`);
// Un marathon réel, tel qu'il est en base.
const marathon = { date: "2026-10-25", sport: "Run", type: "Run", distance_km: 42.467, duration_seconds: 9696, avg_hr: 189, max_hr: 204, weather_temp_c: null };

console.log("\n=== LES PRÉDICTIONS FIGÉES DISENT JUSQU'À QUAND ===\n");

test("le dernier jour annoncé est EXACTEMENT celui où l'effort compte encore (et plus le lendemain)", () => {
  const fin = dernierJourEffort(marathon.date);
  assert.equal(fin, "2027-02-21");
  // Au jour du coureur (Paris, l'hiver comme l'été), la même règle que le calcul de la VMA.
  for (const tz of ["Europe/Paris", "America/New_York", "Asia/Tokyo"]) {
    const ce = repereDuJourCoureur(midi(fin!), tz);
    const lendemain = repereDuJourCoureur(midi(fin!) + 86400000, tz);
    assert.equal(effortDesSeances([marathon], 212, ce)?.date, marathon.date, `${tz} : le ${fin}, le marathon doit encore compter`);
    assert.equal(effortDesSeances([marathon], 212, lendemain), null, `${tz} : le lendemain du ${fin}, il ne doit plus compter`);
  }
});

test("été comme hiver, et sur d'autres dates : annonce et calcul ne divergent jamais", () => {
  for (const date of ["2026-03-29", "2026-06-15", "2026-08-31", "2026-12-31"]) {
    const fin = dernierJourEffort(date)!;
    const e = { ...marathon, date };
    assert.ok(effortDesSeances([e], 212, repereDuJourCoureur(midi(fin)))?.date === date, `${date} doit compter le ${fin}`);
    assert.equal(effortDesSeances([e], 212, repereDuJourCoureur(midi(fin) + 86400000)), null, `${date} ne doit plus compter le lendemain du ${fin}`);
  }
  assert.equal(dernierJourEffort(null), null);
  assert.equal(dernierJourEffort("pas une date"), null);
});

test("le cas réel : 10 km en 49 min ne déplacent pas la VMA du marathon, et la source dit jusqu'à quand", () => {
  const dixKm = { date: "2026-12-15", sport: "Run", type: "Run", distance_km: 10.012, duration_seconds: 2954, avg_hr: 170, max_hr: 184, weather_temp_c: null };
  // Ses footings de reprise, tous les trois jours après ses 11 jours d'arrêt (du 06/11 au 12/12) : sans eux, la
  // fixture montrait 50 jours sans courir, une coupure (règle du 16/12/2026) qui efface le marathon. Un arrêt
  // de 11 jours n'en est pas une (Daniels : −1,5 % au VDOT à 10 jours, lib/coach/repriseArret).
  const footings = Array.from({ length: 13 }, (_, k) => ({ date: new Date(Date.parse("2026-11-06T12:00:00Z") + k * 3 * 86400000).toISOString().slice(0, 10),
    sport: "Run", type: "Run", distance_km: 8, duration_seconds: 8 * 330, avg_hr: 140, max_hr: 155, weather_temp_c: null }));
  // Jour figé, passé à la fonction fenêtrée (le lendemain du 10 km).
  const r = vmaAffichee({ seances: [dixKm, ...footings, marathon], baseline: null, profil: { garmin_vo2max: 59, pace_curve: { best: [{ m: 5000, sec: 1231 }] } }, fcMax: 212,
    maintenant: repereDuJourCoureur(midi("2026-12-16")) });
  assert.equal(r.reprise, null, "onze jours d'arrêt après le marathon ne sont pas une coupure");
  assert.equal(r.vma, 19.5);
  assert.deepEqual(r.source, { type: "seances", date: "2026-10-25", km: 42.467, jusquAu: "2027-02-21", efforts: 1 });
});

test("la carte n'annonce plus « recalculée à chaque synchro » pour un chiffre figé", () => {
  const carte = codeNu("src/components/dashboard/BentoDashboard.tsx");
  // Depuis le 16/12/2026 : « 2e meilleur effort » quand il y en a deux ou plus (jusqua2), sinon le texte d'avant.
  // Depuis le 23/12/2026 : la même phrase sans « sauf si tu fais mieux » pour qui l'effort maximal est interdit, ou vit un cadre de
  // santé qui écarte l'effort dur (`horsEffortDur`, tests/fiches-sante) ; les autres gardent la leur.
  assert.match(carte, /sourceVma\.jusquAu\s*\?\s*t\(effortMaximalInterdit\([^\n]*\) \|\| effortDurExclu\s*\? \(\(sourceVma\.efforts \?\? 1\) >= 2 \? "dash\.vma\.jusqua2SansEffort" : "dash\.vma\.jusquaSansEffort"\)\s*: \(\(sourceVma\.efforts \?\? 1\) >= 2 \? "dash\.vma\.jusqua2" : "dash\.vma\.jusqua"\), \{ d: formatDateCivile\(sourceVma\.jusquAu/, "la carte doit dire jusqu'à quand tient la VMA « séances »");
  assert.match(carte, /sourceVma\.type === "test" && sourceVma\.date \? t\("dash\.vma\.figeTest"\)/, "la carte doit dire qu'une VMA de test ne bouge qu'au test suivant");
  const fiche = codeNu("src/lib/indicateurs/fiches.ts");
  assert.match(fiche, /src\.jusquAu \? \[\(\(src\.efforts \?\? 1\) >= 2 \? \(horsEffortDur\(d\) \? t\.conseilFige2SansEffort : t\.conseilFige2\) : \(horsEffortDur\(d\) \? t\.conseilFigeSansEffort : t\.conseilFige\)\)\(dateCourte\(L, src\.jusquAu\)\)\]/, "la fiche « Vitesse & prédictions » doit l'expliquer aussi");
});

test("les cinq langues disent la fenêtre réelle et la date", () => {
  for (const lang of ["fr", "en", "de", "es", "pt"] as const) {
    const dict = (T as Record<string, Record<string, string>>)[lang];
    assert.ok(dict["dash.vma.jusqua"]?.includes("{d}"), `${lang} : dash.vma.jusqua sans {d}`);
    assert.ok(dict["dash.vma.jusqua"]?.includes(String(JOURS_VMA)), `${lang} : dash.vma.jusqua ne dit pas ${JOURS_VMA} jours`);
    assert.ok((dict["dash.vma.figeTest"] ?? "").length > 10, `${lang} : dash.vma.figeTest manquant`);
    assert.ok(dict["dash.vma.jusqua2"]?.includes("{d}") && dict["dash.vma.jusqua2"].includes(String(JOURS_VMA)), `${lang} : dash.vma.jusqua2 sans date ou sans fenêtre`);
    const v = (TEXTES as Record<string, { vitesse: { conseilFige: (f: string) => string; conseilRetest: string } }>)[lang].vitesse;
    const c = v.conseilFige("@@");
    const c2 = (v as unknown as { conseilFige2: (f: string) => string }).conseilFige2("@@");
    assert.ok(c2.includes("@@") && c2.includes(String(JOURS_VMA)), `${lang} : conseilFige2 sans date ou sans fenêtre`);
    assert.ok(c.includes("@@") && c.includes(String(JOURS_VMA)), `${lang} : conseilFige sans date ou sans fenêtre`);
    assert.ok(v.conseilRetest.length > 20, `${lang} : conseilRetest manquant`);
  }
});

console.log(`\n${passed} test(s) passé(s), ${fails.length} échec(s)`);
if (fails.length) process.exit(1);
