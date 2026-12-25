/**
 * LA LISTE DES MONTRES ET SERVICES (25/12/2026) : elle n'annonce que ce qui arrive vraiment.
 *   npx tsx tests/liste-montres.test.ts
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { LIGNE_INTERVALS, pasEncore, lignesMontres } from "../src/lib/watch/listeLiaisons";
import { CHAMPS_LIAISON } from "../src/lib/watch/liaison";
import { LISTE_I18N } from "../src/lib/watch/listeI18n";

const ROOT = join(import.meta.dirname, "..");
let passed = 0; const fails: string[] = [];
function test(nom: string, fn: () => void) {
  try { fn(); passed++; console.log(`  ✓ ${nom}`); }
  catch (e) { fails.push(`${nom} — ${(e as Error).message.split("\n")[0]}`); console.log(`  ✗ ${nom}`); }
}
test("chaque marque annonce la santé et le plan seulement si la liaison les porte", () => {
  for (const l of lignesMontres({ polarDirect: false })) {
    if (l.id === "apple" || l.id === "intervals" || l.id === "hammerhead") continue;
    const c = CHAMPS_LIAISON[l.id];
    assert.equal(l.apports.includes("sante"), !!c.sante, l.id); assert.equal(l.apports.includes("plan"), !!c.envoi, l.id);
  }
});
test("Polar en direct n'annonce que les séances", () => {
  assert.deepEqual(lignesMontres({ polarDirect: true }).find((l) => l.id === "polar"), { id: "polar", nom: "Polar", voie: "direct", apports: ["seances"] });
});
test("⚠️ Garmin reste par Intervals.icu tant que le direct n'est pas ouvert ; ouvert, il annonce autant", () => {
  const g = lignesMontres({ polarDirect: true }).find((l) => l.id === "garmin")!;
  assert.equal(g.voie, "intervals"); assert.ok(g.apports.includes("plan"));
  const direct = lignesMontres({ polarDirect: false, garminDirect: true }).find((l) => l.id === "garmin")!;
  assert.equal(direct.voie, "direct"); assert.deepEqual([...direct.apports].sort(), [...g.apports].sort());
});
test("Intervals.icu figure dans la liste ; ce qui n'est pas relié n'y est pas proposé", () => {
  assert.equal(LIGNE_INTERVALS.nom, "Intervals.icu");
  // Son encadré des données demandées (clause 5.2) suit `voie === "intervals"`, et la feuille ne dit pas « sans autre compte ».
  assert.equal(LIGNE_INTERVALS.voie, "intervals");
  assert.match(readFileSync(join(ROOT, "src/components/montre/ListeMontres.tsx"), "utf8"), /ligne\.id === "intervals" \? t\.intervalsLui : ligne\.voie === "direct"/);
  const noms = lignesMontres({ polarDirect: true }).map((l) => l.nom);
  for (const p of pasEncore()) assert.ok(!noms.includes(p), p);
});
test("Hammerhead : « pas encore » tant que la liaison est fermée ; ouverte, une ligne qui n'annonce que les séances", () => {
  assert.ok(pasEncore().includes("Hammerhead")); assert.ok(!pasEncore(true).includes("Hammerhead"));
  assert.ok(!lignesMontres({ polarDirect: true }).some((l) => l.id === "hammerhead"));
  assert.deepEqual(lignesMontres({ polarDirect: true, hammerheadDirect: true }).find((l) => l.id === "hammerhead"), { id: "hammerhead", nom: "Hammerhead", voie: "direct", apports: ["seances"] });
});
test("Apple et Polar sans logo ; les logos cités existent", () => {
  for (const l of lignesMontres({ polarDirect: true })) {
    if (l.id === "apple" || l.id === "polar") assert.equal(l.logo, undefined, l.id);
    if (l.logo) readFileSync(join(ROOT, "public", l.logo));
  }
});
test("5 langues complètes, sans promesse de date", () => {
  const cles = Object.keys(LISTE_I18N.fr).sort();
  assert.deepEqual(Object.keys(LISTE_I18N).sort(), ["de", "en", "es", "fr", "pt"]);
  for (const [lang, t] of Object.entries(LISTE_I18N)) {
    assert.deepEqual(Object.keys(t).sort(), cles, lang);
    for (const [k, v] of Object.entries(t)) { assert.ok(v.trim(), `${lang}.${k}`); assert.doesNotMatch(v, /bientôt|\bsoon\b|\bbald\b|pronto|em breve/i, `${lang}.${k}`); }
  }
});
console.log(`\n${passed} réussis, ${fails.length} échoués`);
if (fails.length) { for (const f of fails) console.log("  ✗ " + f); process.exit(1); }
