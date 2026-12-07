/**
 * TITRES D'ONGLET DU TABLEAU DE BORD DANS LA LANGUE DU COUREUR (06/12/2026).
 *
 * Défaut constaté : 27 pages et un layout exportaient `metadata = { title: "Santé" }`, fixe. Un coureur
 * anglophone voyait toute l'application en anglais, sauf l'onglet, l'historique et les
 * favoris de son navigateur, restés en français.
 *
 * Lancer : npx tsx tests/titres-pages.test.ts
 */
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { TITRES_PAGES } from "../src/lib/i18n/titresPages";

let passed = 0; const fails: string[] = [];
function test(nom: string, fn: () => void) {
  try { fn(); passed++; console.log("  OK " + nom); }
  catch (e) { fails.push(nom); console.log("  ✗ " + nom + "\n      " + (e as Error).message); }
}
const codeNu = (p: string) => readFileSync(p, "utf8").replace(/\/\*[\s\S]*?\*\//g, "")
  .split("\n").map((l) => l.replace(/(^|[^:])\/\/.*$/, "$1")).join("\n");

function fichiers(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? fichiers(p) : /\.(tsx?|jsx?)$/.test(n) ? [p] : [];
  });
}
const LANGUES = ["fr", "en", "de", "es", "pt"] as const;
const PAGES = fichiers("src/app/dashboard").filter((f) => /(page|layout)\.tsx$/.test(f));

console.log("\n=== TITRES D'ONGLET ===\n");

test("aucune page du tableau de bord n'a de titre d'onglet fixe", () => {
  const fixes = PAGES.filter((f) => /export const metadata\b[^=]*=\s*\{[^}]*title:\s*["'`]/.test(codeNu(f)));
  assert.deepEqual(fixes, [], `titre fixe (en français pour tout le monde) : ${fixes.join(", ")}`);
  const replis = PAGES.filter((f) => /generateMetadata[\s\S]{0,400}?:\s*"(Indicateur|Modèle)"/.test(codeNu(f)));
  assert.deepEqual(replis, [], `titre de repli en français : ${replis.join(", ")}`);
  const metaIndic = codeNu("src/app/dashboard/indicateurs/[cle]/page.tsx").match(/export async function generateMetadata[\s\S]*?\n\}/)?.[0] ?? "";
  assert.match(metaIndic, /const lang = await langueDesTitres\(\);[\s\S]*titresIndicateurs\(lang\)\[cle\]/, "la fiche d'indicateur reprend son titre français");
});

test("chaque page titrée passe par metadataTitre, avec une clé qui existe", () => {
  const titrees = PAGES.filter((f) => /metadataTitre\(/.test(codeNu(f)));
  assert.ok(titrees.length >= 27, `${titrees.length} pages titrées seulement : une page a perdu son titre`);
  for (const f of titrees) {
    const cle = codeNu(f).match(/export const generateMetadata = metadataTitre\("(\w+)"\)/)?.[1];
    assert.ok(cle, `${f} : metadataTitre appelé hors de l'export generateMetadata`);
    assert.ok(cle in TITRES_PAGES, `${f} : clé inconnue « ${cle} »`);
  }
});

test("chaque titre existe dans les 5 langues et n'est pas resté en français", () => {
  // Noms identiques d'une langue à l'autre, assumés : « Segments » en anglais, « Profil » en allemand…
  const IDENTIQUES_PERMIS = new Set(["segments:en", "profil:de", "clubs:de", "comparateur:es", "comparateur:pt", "vitrine:pt", "vitrine:es"]);
  for (const [cle, t] of Object.entries(TITRES_PAGES)) {
    for (const lg of LANGUES) assert.ok((t as Record<string, string>)[lg]?.trim(), `${cle} : pas de titre en ${lg}`);
    for (const lg of LANGUES.slice(1)) {
      if (IDENTIQUES_PERMIS.has(`${cle}:${lg}`)) continue;
      assert.notEqual((t as Record<string, string>)[lg], t.fr, `${cle} : le titre ${lg} est resté en français`);
    }
  }
});

test("le titre suit la langue du compte (cookie aligné par le tableau de bord), jamais « fr » codé en dur", () => {
  const mod = codeNu("src/lib/i18n/titresPages.ts");
  assert.match(mod, /export const langueDesTitres = getPublicLang;/, "la langue des titres ne vient plus du cookie aligné sur le compte");
  assert.match(mod, /TITRES_PAGES\[page\]\[await langueDesTitres\(\)\]/, "le titre ne dépend plus de la langue");
  assert.match(codeNu("src/lib/i18n/LanguageProvider.tsx"), /document\.cookie = `pacevo_lang=\$\{lang\}/, "le tableau de bord n'aligne plus le cookie sur la langue du compte");
});

console.log(`\n${passed} test(s) passé(s), ${fails.length} échec(s)`);
if (fails.length) process.exit(1);
