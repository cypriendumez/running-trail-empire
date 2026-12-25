/**
 * LE PLAFOND DE 1 000 LIGNES DE POSTGREST — quatre défauts en une journée.
 *
 * Une réponse s'arrête à 1 000 lignes QUEL QUE SOIT le `limit` demandé, et SANS erreur.
 * Constaté le 03/09/2026 sur quatre lectures différentes :
 *  · le sitemap déclarait 1 022 adresses au lieu de 10 700 ;
 *  · la navigation par région perdait La Réunion (une seule course) ;
 *  · la sauvegarde aurait écrit 1 000 courses sur 17 131 en paraissant réussir ;
 *  · les classements de segments lisaient 1 000 efforts sur 1 063 — 63 passages
 *    disparus, un record et un « Maître du segment » faux, et de plus en plus faux
 *    à mesure que l'historique grandit.
 *
 * Le point commun : AUCUN ne lève d'erreur. C'est le silence qui les rend dangereux.
 */
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

let passed = 0; const fails: string[] = [];
function test(nom: string, fn: () => void) {
  try { fn(); passed++; console.log(`  OK ${nom}`); }
  catch (e) { fails.push(`${nom} — ${(e as Error).message}`); console.log(`  ✗ ${nom}`); }
}

function fichiers(dir: string, out: string[] = []): string[] {
  for (const e of readdirSync(dir)) {
    const p = join(dir, e);
    if (statSync(p).isDirectory()) fichiers(p, out);
    else if (p.endsWith(".ts") || p.endsWith(".tsx")) out.push(p);
  }
  return out;
}
const codeNu = (src: string) => src
  .replace(/\/\*[\s\S]*?\*\//g, "")
  .split("\n").map((l) => l.replace(/(^|[^:])\/\/.*$/, "$1")).join("\n");

test("les lectures massives du catalogue de courses paginent", () => {
  // Le sitemap et la sauvegarde lisent les 17 131 courses : sans pagination, ils en
  // publieraient 1 000 en paraissant complets.
  for (const f of ["src/app/sitemap.ts", "scripts/sauvegarde.ts", "src/lib/races/catalogue.ts"]) {
    const src = codeNu(readFileSync(f, "utf8"));
    if (!/from\("races"\)/.test(src)) continue;
    assert.ok(/\.range\(/.test(src), `${f} lit les courses sans pagination`);
    assert.ok(/\.order\(/.test(src), `${f} pagine sans ordre explicite : la pagination glisserait`);
  }
});

test("le comparateur n'affiche pas les 309 modèles d'un coup", () => {
  // ⚠️ MESURÉ LE 03/09/2026 : la page servait 1 675 Ko de HTML — 687 SVG et 2 451
  // tracés, un dessin de semelle par modèle — à un téléphone, pour des cartes que
  // personne ne déroule jusqu'au bout. Après pagination : 390 Ko, soit 77 % de moins.
  const src = codeNu(readFileSync("src/components/shop/GearHub.tsx", "utf8"));
  assert.ok(/const PAR_PAGE = \d+;/.test(src), "la taille de page a disparu");
  assert.ok(/const visibles = liste\.slice\(0, combien\);/.test(src), "la liste n'est plus tronquée");
  assert.ok(/\{visibles\.map\(\(m\) => \{/.test(src), "les cartes sont rendues depuis la liste entière");
  // ⚠️ ET CHANGER DE FILTRE DOIT REVENIR AU DÉBUT. Sans cela, quelqu'un qui a déroulé
  // jusqu'à 200 modèles puis filtre sur une marque verrait toute cette marque d'un
  // coup : le gain disparaîtrait dès le premier filtre posé.
  assert.ok(/setCombien\(PAR_PAGE\)/.test(src), "le compteur ne se remet pas à zéro au changement de filtre");
  // Le bouton doit dire COMBIEN il reste : muet, il laisse croire qu'on a tout vu.
  assert.ok(/shop\.voir_plus/.test(src), "le bouton « voir plus » a disparu");
  const i18n = readFileSync("src/components/shop/shopI18n.ts", "utf8");
  assert.equal((i18n.match(/"shop\.voir_plus"/g) ?? []).length, 5, "le libellé manque dans une des cinq langues");
  assert.ok(/"shop\.voir_plus": "[^"]*\{n\}/.test(i18n), "le bouton n'annonce pas le nombre restant");
});

console.log(`\n${passed} test(s) de pagination passé(s), ${fails.length} échec(s)`);
if (fails.length) { for (const f of fails) console.log(`  KO ${f}`); process.exit(1); }
