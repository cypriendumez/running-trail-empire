// Bilan du lundi (Premium) : ce que le plan prévoyait, face à ce qui a été couru (20/12/2026).
// Fixture = la vraie semaine de Cyprien, du 14 au 20/12/2026 (relue en base, lecture seule).
import assert from "node:assert/strict";
import { prevuContreRealise, kmPrevu } from "../src/lib/coach/prevuRealise";
import { faitsDuBilan, lignesDuBilan } from "../src/lib/ai/bilanSemaine";
import { lignesBilanEmail } from "../src/lib/notify/planSemaine";

let passed = 0; const fails: string[] = [];
function test(nom: string, f: () => void) {
  try { f(); passed++; console.log("  ✓ " + nom); } catch (e) { fails.push(nom); console.log("  ✗ " + nom + "\n    " + (e as Error).message); }
}
const JOURS = ["2026-12-14", "2026-12-15", "2026-12-16", "2026-12-17", "2026-12-18", "2026-12-19", "2026-12-20"];
const PRESCRITS = [
  { date: "2026-12-14", sessionType: "Repos" }, { date: "2026-12-15", sessionType: "Repos" },
  { date: "2026-12-16", sessionType: "Repos" }, { date: "2026-12-17", sessionType: "Récup", tags: ["Récup", "6 km"] },
  { date: "2026-12-18", sessionType: "Repos" }, { date: "2026-12-19", sessionType: "Course", tags: ["Course", "5 km"] },
  { date: "2026-12-20", sessionType: "Sortie longue", tags: ["Long", "Z2", "4 km"] },
];
const SORTIES = [
  { date: "2026-12-15", sport: "run", distance_km: 10.012 }, { date: "2026-12-18", sport: "run", distance_km: 11.258 },
  { date: "2026-12-20", sport: "run", distance_km: 16.011 },
];

test("la semaine réelle : course manquée, repos courus, sortie longue quatre fois plus longue", () => {
  const p = prevuContreRealise({ jours: JOURS, prescrits: PRESCRITS, sorties: SORTIES })!;
  assert.equal(p.prevues, 3); assert.equal(p.faites, 1);
  assert.equal(p.qualitesPrevues, 1, "le 5 km du 19 est une séance clé"); assert.equal(p.qualitesFaites, 0);
  assert.deepEqual(p.manquees.map((m) => m.date), ["2026-12-17", "2026-12-19"]);
  assert.deepEqual(p.reposCourus, [{ date: "2026-12-15", km: 10 }, { date: "2026-12-18", km: 11.3 }]);
  assert.deepEqual(p.plusLongues, [{ date: "2026-12-20", prevuKm: 4, faitKm: 16 }]);
});
test("rien d'inventé : sans prescription, pas de prévu ; sans tag « N km », pas d'écart de distance", () => {
  assert.equal(prevuContreRealise({ jours: JOURS, prescrits: [], sorties: SORTIES }), null);
  assert.equal(kmPrevu({ date: "2026-12-20", tags: ["Long", "Z2"] }), null);
  const p = prevuContreRealise({ jours: JOURS, prescrits: [{ date: "2026-12-20", sessionType: "Sortie longue", tags: ["Long"] }], sorties: SORTIES })!;
  assert.deepEqual(p.plusLongues, []);
  assert.equal(p.faites, 1);
});
test("une prescription hors de la semaine ne compte pas", () => {
  const p = prevuContreRealise({ jours: JOURS, prescrits: [{ date: "2026-12-21", sessionType: "Seuil" }, { date: "2026-12-19", sessionType: "Repos" }], sorties: [] })!;
  assert.equal(p.prevues, 0); assert.equal(p.manquees.length, 0);
});
test("deux séances le même jour : seuil le matin + renfo le soir, l'ordre d'insertion ne change rien", () => {
  const seuil = { date: "2026-12-16", sessionType: "Seuil", tags: ["Qualité", "10 km"] };
  const renfo = { date: "2026-12-16", sessionType: "Renfo" };
  for (const prescrits of [[seuil, renfo], [renfo, seuil]]) {
    const p = prevuContreRealise({ jours: JOURS, prescrits, sorties: [] })!;
    assert.equal(p.prevues, 1); assert.equal(p.qualitesPrevues, 1);
    assert.deepEqual(p.manquees, [{ date: "2026-12-16", type: "Seuil" }]);
    assert.deepEqual(p.reposCourus, [], "un renfo n'est pas un repos");
  }
});
test("double footing : deux séances prévues, une seule courue ; la distance compare la somme des deux", () => {
  const matin = { date: "2026-12-16", sessionType: "Endurance", tags: ["6 km"] };
  const soir = { date: "2026-12-16", sessionType: "Récup", tags: ["4 km"] };
  const p = prevuContreRealise({ jours: JOURS, prescrits: [matin, soir], sorties: [{ date: "2026-12-16", sport: "run", distance_km: 11 }] })!;
  assert.equal(p.prevues, 2); assert.equal(p.faites, 1); assert.equal(p.manquees.length, 1);
  assert.deepEqual(p.plusLongues, [], "11 km pour 10 prévus n'est pas « nettement plus long »");
});
test("sortie au sport non renseigné (ligne ancienne) : une course, comme partout (isRun)", () => {
  const p = prevuContreRealise({ jours: JOURS, prescrits: [{ date: "2026-12-16", sessionType: "Endurance" }], sorties: [{ date: "2026-12-16", sport: null, distance_km: 4 }] })!;
  assert.equal(p.faites, 1); assert.deepEqual(p.manquees, []);
});
test("jour de repos avec du vélo : pas un « repos couru »", () => {
  const p = prevuContreRealise({ jours: JOURS, prescrits: [{ date: "2026-12-14", sessionType: "Repos" }], sorties: [{ date: "2026-12-14", sport: "ride", distance_km: 40 }] })!;
  assert.deepEqual(p.reposCourus, []);
});

const ENTREE_SANS_SORTIE = { aujourdhui: "2026-12-20", seances: [], sommeil: [], vfc: [], fcMax: null, objectif: null, recuperation: null, courses: [] };
test("séance prévue aujourd'hui, pas encore courue : rien de manqué ; déjà courue : comptée", () => {
  const p = prevuContreRealise({ jours: JOURS, prescrits: [{ date: "2026-12-20", sessionType: "Seuil" }], sorties: [], aujourdhui: "2026-12-20" });
  assert.equal(p?.prevues ?? 0, 0); assert.deepEqual(p?.manquees ?? [], []);
  const q = prevuContreRealise({ jours: JOURS, prescrits: [{ date: "2026-12-20", sessionType: "Seuil" }], sorties: [{ date: "2026-12-20", sport: "run", distance_km: 10 }], aujourdhui: "2026-12-20" })!;
  assert.equal(q.faites, 1);
  const f = faitsDuBilan({ ...ENTREE_SANS_SORTIE, prescrits: [{ date: "2026-12-20", sessionType: "Seuil" }] });
  assert.doesNotMatch(lignesDuBilan(f), /non courues/, "le bilan ne passe pas « aujourd'hui » à la fonction");
});

const ENTREE = {
  aujourdhui: "2026-12-20", seances: SORTIES.map((s) => ({ ...s, duration_seconds: 3000 })), sommeil: [], vfc: [], fcMax: null,
  objectif: null, recuperation: null, courses: [],
};
test("le bilan porte le prévu, le dit au modèle, et l'e-mail l'affiche dans les 5 langues", () => {
  const f = faitsDuBilan({ ...ENTREE, prescrits: PRESCRITS });
  assert.equal(f.prevu?.faites, 1);
  const pourIa = lignesDuBilan(f);
  assert.match(pourIa, /Prévu contre réalisé : 1 séance\(s\) de course faite\(s\) sur 3 prévue\(s\), dont 0 séance\(s\) de qualité ou course sur 1\./);
  assert.match(pourIa, /16 km pour 4 km prévus le 20 décembre/);
  assert.match(pourIa, /Jours de repos prescrits où il a couru : 10 km le 15 décembre, 11,3 km le 18 décembre/);
  const fr = lignesBilanEmail(f, "fr").join("\n");
  assert.match(fr, /Prévu contre réalisé : 1 séance de course faite sur 3 prévues/);
  assert.match(fr, /16 km pour 4 km prévus \(dimanche 20\)/);
  for (const l of ["en", "de", "es", "pt"] as const) {
    const t = lignesBilanEmail(f, l).join("\n");
    assert.doesNotMatch(t, /Prévu|prévus|repos/, `${l} : texte français dans l'e-mail : ${t}`);
    assert.match(t, /16 km/, l);
  }
});
test("une lecture du prévu en panne est dite inconnue, jamais « rien de prévu »", () => {
  const f = faitsDuBilan({ ...ENTREE, prescrits: null });
  assert.equal(f.prevu, null);
  assert.ok(f.inconnus.some((i) => /ce que le plan prévoyait/.test(i)), f.inconnus.join(" | "));
  assert.equal(faitsDuBilan(ENTREE).prevu, undefined, "non demandé : rien");
});

console.log(`\n${passed} test(s) passé(s), ${fails.length} échec(s)`);
if (fails.length) { for (const f of fails) console.log("  ✗ " + f); process.exit(1); }
