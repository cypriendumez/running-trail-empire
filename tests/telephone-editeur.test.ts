/**
 * LE TÉLÉPHONE DE L'ÉDITEUR (30/11/2026). LCEN art. 1-1 et 6-III, Code de la consommation
 * R111-1 : un moyen de contact direct, téléphone compris, dans les mentions légales et les
 * conditions de vente. Audit vente du 30/11 (B2) : il n'apparaissait nulle part.
 *
 *   npx tsx tests/telephone-editeur.test.ts
 */
import assert from "node:assert/strict";
import { EDITEUR } from "../src/lib/brand/editeur";
import { LEGAL } from "../src/app/legalI18n";

let passed = 0; const fails: string[] = [];
function test(nom: string, fn: () => void) {
  try { fn(); passed++; console.log("  ✓ " + nom); }
  catch (e) { fails.push(`${nom} — ${(e as Error).message.split("\n")[0]}`); console.log("  ✗ " + nom + "\n      " + (e as Error).message.split("\n")[0]); }
}

console.log("\nTéléphone de l'éditeur");

test("la fiche éditeur porte un numéro au format international", () => {
  assert.match(EDITEUR.telephone, /^\+33 [1-9]( \d{2}){4}$/);
});

for (const l of ["fr", "en", "de", "es", "pt"] as const) {
  test(`${l} : le numéro figure dans les mentions légales ET dans les CGU/CGV`, () => {
    const mentions = JSON.stringify(LEGAL[l].mentions);
    const cgv = JSON.stringify(LEGAL[l].terms);
    assert.ok(mentions.includes(EDITEUR.telephone), `${l} : absent des mentions légales`);
    assert.ok(cgv.includes(EDITEUR.telephone), `${l} : absent des CGU/CGV`);
  });
}

console.log(`\n${passed} test(s) passé(s), ${fails.length} échec(s)`);
if (fails.length) { for (const f of fails) console.log("  ✗ " + f); process.exit(1); }
