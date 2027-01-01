/**
 * LE COMPARATEUR DE PRIX EST MASQUÉ (14/12/2026).
 *
 * Décision de Cyprien : retirer pour l'instant le comparateur de prix (offres marchandes,
 * liens vers les enseignes, prix) de l'application et du site public, SANS supprimer le
 * code, jusqu'à ce que assez de marques aient accepté l'affiliation. Une seule source :
 * `COMPARATEUR_ACTIF` dans `src/lib/shop/comparateurActif.ts`.
 *
 * Ce fichier impose l'état MASQUÉ. Il rougit si le drapeau repasse à `true` : c'est voulu
 * (mutation prouvée le 14/12/2026). Le jour où l'on rallume, on change la ligne du drapeau
 * ET on retire ce fichier de la chaîne `test` de package.json.
 *
 * ⚠️ CE QUI RESTE, VOLONTAIREMENT, ET QUE CE TEST NE DOIT PAS FAIRE DISPARAÎTRE :
 *  - le CODE du catalogue public `/chaussures`. Ses fiches, elles, sont retirées depuis le
 *    30/12/2026 (`CATALOGUE_PUBLIC`) : voir la section « LE CATALOGUE RETIRÉ » plus bas.
 *  - le garage (paires, kilométrage, usure) : il n'affiche aucun prix.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { execSync } from "node:child_process";
import { COMPARATEUR_ACTIF, CATALOGUE_PUBLIC } from "../src/lib/shop/comparateurActif";
import { NAV_GROUPES, resteMobile } from "../src/components/layout/navigation";
import { siteExclu } from "../src/lib/races/robot";
import { HELP_PAGES } from "../src/data/helpKb";
import { LANDING } from "../src/components/landing/landingI18n";

let passed = 0; const fails: string[] = [];
function test(nom: string, fn: () => void) {
  try { fn(); passed++; console.log(`  OK ${nom}`); }
  catch (e) { fails.push(`${nom} — ${(e as Error).message}`); console.log(`  ✗ ${nom}`); }
}
/** Le code sans commentaires (sans couper `://`) : un commentaire n'est pas une preuve. */
function code(path: string): string {
  return readFileSync(path, "utf8")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/\{\/\*[\s\S]*?\*\/\}/g, "")
    .split("\n").map((l) => l.replace(/(^|[^:])\/\/.*$/, "$1")).join("\n");
}

const PAGE = "src/app/dashboard/shop/page.tsx";
const FICHE = "src/app/dashboard/shop/[slug]/page.tsx";
const PUB_FICHE = "src/app/chaussures/[slug]/page.tsx";
const PUB_INDEX = "src/app/chaussures/page.tsx";

console.log("\nLE DRAPEAU");

test("le comparateur de prix est ÉTEINT, et la source est unique", () => {
  assert.equal(COMPARATEUR_ACTIF, false, "COMPARATEUR_ACTIF vaut true : le comparateur de prix est rallumé (si c'est voulu, retirer ce test de la chaîne)");
  const src = code("src/lib/shop/comparateurActif.ts");
  assert.match(src, /export const COMPARATEUR_ACTIF: boolean = false;/, "la ligne du drapeau a changé de forme");
});

console.log("\nLE MENU");

test("drapeau éteint ⇒ aucune entrée de menu vers le comparateur (bureau ET téléphone)", () => {
  const hrefs = NAV_GROUPES.flatMap((g) => g.items.map((i) => i.href));
  assert.ok(!hrefs.some((h) => h.startsWith("/dashboard/shop")), `entrée de menu vers le comparateur : ${hrefs.filter((h) => h.includes("shop")).join(", ")}`);
  assert.ok(!NAV_GROUPES.some((g) => g.items.some((i) => i.tk === "nav.shop")), "le libellé « Comparateur » est encore au menu");
  assert.ok(!resteMobile().some((d) => d.href.startsWith("/dashboard/shop")), "le comparateur est encore dans « Plus » sur téléphone");
  // L'entrée est GARDÉE par le drapeau, pas supprimée : elle revient en une ligne.
  assert.match(code("src/components/layout/navigation.ts"),
    /\.\.\.\(COMPARATEUR_ACTIF \? \[\{ href: "\/dashboard\/shop", icon: ShoppingBag, tk: "nav\.shop" \}\] : \[\]\)/,
    "l'entrée du comparateur n'est plus gardée par COMPARATEUR_ACTIF");
});

console.log("\nLES PAGES DU COMPARATEUR");

test("drapeau éteint ⇒ /dashboard/shop et sa fiche redirigent AVANT toute lecture", () => {
  // Une redirection, pas un 404 : un ancien lien (favori, cours, e-mail) mène au catalogue
  // public, mêmes modèles, sans prix. Elle doit précéder la session et la lecture des offres.
  const page = code(PAGE);
  const garde = page.indexOf('if (!COMPARATEUR_ACTIF) redirect(CATALOGUE_PUBLIC ? "/chaussures" : "/dashboard");');
  assert.ok(garde > 0, "/dashboard/shop ne redirige plus quand le comparateur est éteint");
  assert.ok(garde < page.indexOf("createClient()") && garde < page.indexOf("offresParEan("), "la redirection arrive après la lecture des offres");
  const fiche = code(FICHE);
  const gardeF = fiche.indexOf("if (!COMPARATEUR_ACTIF) redirect(`/chaussures/${m.slug}`);");
  assert.ok(gardeF > 0, "la fiche du comparateur ne redirige plus vers la fiche publique");
  assert.ok(gardeF < fiche.indexOf("createClient()") && gardeF < fiche.indexOf("offresPour("), "la redirection de la fiche arrive après la lecture des offres");
});

test("les composants qui affichent des prix ne sont rendus que par ces deux pages", () => {
  // Si `GearHub`, `FicheModele`, `PrixOffre` ou `PhotoMarchand` réapparaissaient ailleurs, le
  // drapeau ne les couvrirait plus.
  const hors = execSync(
    "grep -rlE '<(GearHub|FicheModele|PrixOffre|PhotoMarchand|ShoppingHub)[ />]' src --include=*.tsx || true",
    { encoding: "utf8" },
  ).split("\n").filter(Boolean)
    .filter((f) => !f.startsWith("src/components/shop/") && f !== PAGE && f !== FICHE);
  assert.deepEqual(hors, [], `prix rendus hors des pages gardées : ${hors.join(", ")}`);
});

console.log("\nLE SITE PUBLIC");

test("sitemap sans les pages du comparateur de prix (le catalogue sans prix y reste)", () => {
  const src = code("src/app/sitemap.ts");
  // Toutes les adresses émises (`${BASE}/…`), pas les imports : `@/lib/shop/catalogue`
  // sert au catalogue public, qui reste.
  const urls = [...src.matchAll(/\$\{BASE\}(\/[^`"\s]*)/g)].map((m) => m[1]);
  assert.ok(urls.length > 3, `${urls.length} adresses lues dans le sitemap : la lecture ne prouve rien`);
  const fautives = urls.filter((u) => /shop|offre|prix|promo|comparateur/i.test(u));
  assert.deepEqual(fautives, [], `pages du comparateur de prix au sitemap : ${fautives.join(", ")}`);
  assert.match(src, /\(CATALOGUE_PUBLIC \? \[\{ url: `\$\{BASE\}\/chaussures`/, "l'index du catalogue n'est plus gardé par CATALOGUE_PUBLIC");
});

test("fiche publique : ni prix conseillé, ni promesse du verdict du comparateur éteint", () => {
  const src = code(PUB_FICHE);
  assert.match(src, /caracteristiques\(m\)\.filter\(\(c\) => COMPARATEUR_ACTIF \|\| c\.cle !== "prixConseilleEur"\)/,
    "le prix public conseillé n'est plus masqué sur la fiche publique");
  assert.match(src, /\{COMPARATEUR_ACTIF \? <section[\s\S]*?porte\.bouton[\s\S]*?<\/section> : null\}/,
    "l'encart qui renvoie au comparateur connecté n'est plus gardé par le drapeau");
  assert.match(code(PUB_INDEX), /\{COMPARATEUR_ACTIF \? <section[\s\S]*?porte\.bouton[\s\S]*?<\/section> : null\}/,
    "l'encart de l'index public n'est plus gardé par le drapeau");
});

test("accueil : la carte et la ligne « Comparateur » sont retirées, dans les 5 langues", () => {
  const src = code("src/app/(accueil)/page.tsx");
  // Depuis le 25/12/2026, la fiche a sa propre clé : plus aucun rang à tenir.
  assert.match(src, /if \(COMPARATEUR_ACTIF\) lignes\.push\(\{ \.\.\.L\.features\.comparateur/, "la carte du comparateur n'est plus masquée");
  assert.equal(src.split("features.comparateur").length - 1, 2, "le comparateur est lu ailleurs que sous son drapeau et dans le filtre des formules");
  // Une seule règle pour les trois pages qui listent les formules (22/12/2026) : `fonctionsVisibles`.
  assert.match(src, /fonctionsVisibles\(plan\.features, L\.features\.comparateur\)/,
    "la ligne du palier gratuit n'est plus masquée");
  for (const [lg, d] of Object.entries(LANDING)) {
    const titre = d.features.comparateur.title;
    assert.match(titre, /compar|Vergleich/i, `${lg} : la fiche n'est plus celle du comparateur (« ${titre} »)`);
    assert.ok(d.pricing.plans[0].features.includes(titre), `${lg} : la ligne du palier gratuit ne porte plus le libellé de la carte`);
  }
});

test("aide : l'assistant ne renvoie plus vers un menu qui n'existe pas", () => {
  assert.ok(!HELP_PAGES.some((p) => p.navKey === "nav.shop"), "une page de l'aide cite encore l'entrée de menu « Comparateur »");
  for (const p of HELP_PAGES.filter((x) => x.path.startsWith("/dashboard/shop"))) {
    assert.ok(!/Barre latérale|Depuis le Comparateur/.test(p.how ?? ""), `${p.path} : chemin de clics vers une page éteinte`);
    assert.match(p.what, /RETIRÉE? POUR L'INSTANT/, `${p.path} : l'aide ne dit pas que la page est retirée`);
  }
  const fiche = HELP_PAGES.find((p) => p.path === "/chaussures/[slug]");
  if (fiche) assert.ok(!/prix public conseillé/.test(fiche.what), "l'aide annonce un prix masqué sur la fiche publique");
});

console.log("\nLE CATALOGUE RETIRÉ");

test("le drapeau et le fichier disent la même chose", () => {
  const n = Object.keys(JSON.parse(readFileSync("src/data/gear/chaussures.json", "utf8"))).length;
  assert.equal(n > 0, CATALOGUE_PUBLIC, `CATALOGUE_PUBLIC = ${CATALOGUE_PUBLIC}, mais le fichier compte ${n} fiche(s)`);
});

test("catalogue retiré ⇒ 404 sur les pages, et plus rien n'y mène", () => {
  assert.match(code(PUB_INDEX), /if \(!CATALOGUE_PUBLIC\) notFound\(\);/, "/chaussures ne répond plus 404");
  assert.match(code(PUB_FICHE), /if \(!CATALOGUE_PUBLIC \|\| !m\) notFound\(\);/, "une fiche retirée ne répond plus 404");
  assert.match(code("src/components/layout/SiteFooter.tsx"), /\(CATALOGUE_PUBLIC \? \[\{ href: "\/chaussures"/, "le pied de page mène à une page retirée");
  assert.match(code("src/app/sitemap.ts"), /\(CATALOGUE_PUBLIC \? CATALOGUE : \[\]\)\.map/, "le sitemap déclare des fiches retirées");
  const garde = code(FICHE).indexOf('if (!COMPARATEUR_ACTIF && !CATALOGUE_PUBLIC) redirect("/dashboard");');
  assert.ok(garde > 0 && garde < code(FICHE).indexOf("if (!m) notFound();"), "un ancien lien de fiche ne mène plus au tableau de bord");
  // Aucune leçon ne promet un comparateur fermé (vu en relecture le 30/12/2026, cinq langues).
  if (!COMPARATEUR_ACTIF) for (const l of ["fr", "en", "de", "es", "pt"])
    assert.ok(!/href: "\/(dashboard\/shop|chaussures)/.test(code(`src/data/cours/${l}.ts`)), `cours ${l} : une leçon mène au comparateur ou au catalogue fermé`);
  // Ni les CGU : leur section « Le service » annonçait un comparateur de produits (cinq langues).
  if (!COMPARATEUR_ACTIF) {
    const legal = code("src/app/legalI18n.ts");
    for (const t of ["enregistrement GPS et comparateur", "product comparator", "Produktvergleich", "comparador de productos", "comparador de produtos"])
      assert.ok(!legal.includes(t), `les CGU promettent encore un comparateur fermé (« ${t} »)`);
  }
  if (!CATALOGUE_PUBLIC) {
    const pages = HELP_PAGES.filter((p) => p.path.startsWith("/chaussures"));
    assert.equal(pages.length, 2, "l'aide ne connaît plus les deux pages retirées");
    for (const p of pages) assert.match(p.what, /^RETIRÉE? POUR L'INSTANT/, `${p.path} : l'aide présente comme ouverte une page retirée`);
    assert.ok(!HELP_PAGES.some((p) => /catalogue public \/chaussures/.test(p.how + p.what)), "l'aide renvoie encore vers le catalogue retiré");
  }
});

test("les sites relevés sans accord ne sont plus lus par nos robots", () => {
  for (const s of ["www.i-run.fr", "runrepeat.com", "www.runningwarehouse.eu", "www.runningwarehouse.com"])
    assert.equal(siteExclu(`https://${s}/x`), true, `${s} n'est plus sur la liste d'opposition`);
  assert.match(code("scripts/collecte-specs.ts"), /principal\(\): Promise<void> \{\s*if \(!CATALOGUE_PUBLIC\) \{[^}]*return; \}/, "la collecte par recherche repart, catalogue retiré");
});

console.log(`\n${passed} test(s) du comparateur masqué passé(s), ${fails.length} échec(s)`);
if (fails.length) { for (const f of fails) console.log("  ✗ " + f); process.exit(1); }
