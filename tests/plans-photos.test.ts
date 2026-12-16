/**
 * LA PHOTO D'UN PLAN S'AFFICHE TOUT DE SUITE (16/12/2026).
 *
 * Défaut constaté (Cyprien : « quand on clique sur un plan, la photo doit s'afficher TOUT DE
 * SUITE ») : la page d'un plan est un ÉTAT de `PlansView`, pas une route. La photo n'était donc
 * demandée qu'après le clic, au relais `/img/unsplash`, qui répondait à froid en 0,6 à 1 s
 * (mesuré sur pacevo.fr, cache Vercel MISS) pour 45 à 256 ko ; pendant ce temps, un rectangle
 * gris vide, et `decoding="async"` pouvait encore laisser passer une image vide.
 *
 * Ce test fige les quatre choses qui rendent l'affichage immédiat :
 *  1. la photo du haut est demandée en priorité haute, jamais en chargement différé ;
 *  2. la ligne de la liste la précharge à l'intention (souris, clavier, doigt), avec LES MÊMES
 *     attributs que la balise (sinon le navigateur précharge un fichier que la page ne demande pas) ;
 *  3. un aperçu (teinte + miniature floue, dans le code) couvre chaque photo : jamais de trou ;
 *  4. les photos restent sur la page du plan, PAS dans la liste (choix de Cyprien).
 *
 *   npx tsx tests/plans-photos.test.ts
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { APERCUS_PHOTOS, PHOTOS_PROGRAMMES } from "../src/lib/brand/photosProgrammes";

let passed = 0;
const fails: string[] = [];
function test(name: string, fn: () => void) {
  try { fn(); passed++; console.log(`  ✓ ${name}`); }
  catch (e) { fails.push(`${name} — ${(e as Error).message.split("\n")[0]}`); console.log(`  ✗ ${name}`); }
}

// Commentaires retirés (JSX compris) sans couper les `://` : un commentaire n'est pas du code.
const sansCommentaires = (f: string) => readFileSync(f, "utf8").replace(/\{\/\*[\s\S]*?\*\/\}/g, "").replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
const vue = sansCommentaires("src/app/dashboard/plans/PlansView.tsx");

// La LISTE (rendu quand aucun plan n'est choisi) et la PAGE d'un plan (après ce bloc).
const debutListe = vue.indexOf("if (!choisi) {");
const debutPage = vue.indexOf("const prog = PROGRAMMES[choisi];");
assert.ok(debutListe > 0 && debutPage > debutListe, "repères de PlansView introuvables : le test ne sait plus où est la liste");
const liste = vue.slice(debutListe, debutPage);
const page = vue.slice(debutPage);
const balises = page.match(/<img\b[\s\S]*?\/>/g) ?? [];

console.log("Plans : la photo s'affiche sans attente");

test("la page d'un plan a UNE photo, en priorité haute et sans chargement différé", () => {
  assert.equal(balises.length, 1, `${balises.length} balise(s) <img> sur la page d'un plan`);
  const img = balises[0];
  assert.match(img, /fetchPriority="high"/, "la photo du haut n'est plus demandée en priorité haute");
  assert.match(img, /loading="eager"/, "la photo du haut n'est plus chargée sans attendre");
  assert.doesNotMatch(img, /loading="lazy"/, "la photo du haut est en chargement différé");
  assert.doesNotMatch(img, /decoding="async"/, "decoding=\"async\" peut afficher la photo un temps vide même en cache");
});

test("la balise et le préchargement lisent les MÊMES attributs (attributsPhoto)", () => {
  const img = balises[0] ?? "";
  assert.match(img, /src=\{photo\.src\} srcSet=\{photo\.srcSet\} sizes=\{photo\.sizes\}/, "la balise ne lit plus attributsPhoto");
  assert.match(page, /const photo = attributsPhoto\(choisi\);/);
  const pre = vue.match(/function prechargerPhoto\([\s\S]*?\n\}/)?.[0] ?? "";
  assert.match(pre, /= attributsPhoto\(cle\);/, "le préchargement ne lit plus attributsPhoto");
  // `sizes` et `srcset` avant `src` : sinon le navigateur part sur la 640 px puis change d'avis.
  const iSizes = pre.indexOf("img.sizes = sizes"), iSrcset = pre.indexOf("img.srcset = srcSet"), iSrc = pre.indexOf("img.src = src");
  assert.ok(iSizes > 0 && iSrcset > 0 && iSrc > 0, "le préchargement ne pose plus sizes, srcset et src");
  assert.ok(iSizes < iSrc && iSrcset < iSrc, "src est posé avant sizes/srcset : le navigateur précharge le mauvais fichier");
  assert.match(pre, /img\.decode\(\)/, "l'image préchargée n'est plus décodée d'avance");
});

test("chaque ligne de la liste précharge la photo de son plan (souris, clavier, doigt)", () => {
  assert.match(liste, /const precharger = \(\) => prechargerPhoto\(cle\);/);
  const li = liste.match(/<li key=\{cle\}[^>]*>/)?.[0] ?? "";
  for (const ev of ["onPointerEnter", "onFocus", "onTouchStart"]) {
    assert.match(li, new RegExp(`${ev}=\\{precharger\\}`), `la ligne d'un plan ne précharge plus sur ${ev}`);
  }
});

test("les tailles annoncées (sizes) sont celles de la colonne de la photo", () => {
  const sizes = vue.match(/const TAILLES_PHOTO = "([^"]+)"/)?.[1] ?? "";
  const grille = page.match(/<header className="grid[^"]*"/)?.[0] ?? "";
  const sm = grille.match(/sm:grid-cols-\[minmax\(0,1fr\)_(\d+)px\]/)?.[1];
  const lg = grille.match(/lg:grid-cols-\[minmax\(0,1fr\)_(\d+)px\]/)?.[1];
  assert.ok(sm && lg, "colonnes de l'en-tête introuvables");
  assert.equal(sizes, `(min-width: 1024px) ${lg}px, (min-width: 640px) ${sm}px, 100vw`,
    "sizes ne correspond plus à la largeur réelle de la photo : le navigateur télécharge la mauvaise taille");
});

test("chaque photo de programme a un aperçu (teinte + miniature WebP) et la balise le pose", () => {
  for (const cle of Object.keys(PHOTOS_PROGRAMMES) as (keyof typeof PHOTOS_PROGRAMMES)[]) {
    const a = APERCUS_PHOTOS[cle];
    assert.ok(a, `${cle} : aucun aperçu, la photo s'ouvrirait sur un trou`);
    assert.match(a.teinte, /^#[0-9a-f]{6}$/, `${cle} : teinte invalide`);
    const m = a.flou.match(/^data:image\/webp;base64,([A-Za-z0-9+/=]+)$/);
    assert.ok(m, `${cle} : miniature qui n'est pas un WebP en ligne (elle partirait sur le réseau)`);
    const octets = Buffer.from(m![1], "base64");
    assert.equal(octets.subarray(0, 4).toString("latin1"), "RIFF", `${cle} : miniature illisible`);
    assert.equal(octets.subarray(8, 12).toString("latin1"), "WEBP", `${cle} : miniature illisible`);
    assert.ok(octets.length < 400, `${cle} : miniature de ${octets.length} octets, trop lourde pour le code client`);
  }
  const img = balises[0] ?? "";
  assert.match(img, /backgroundColor: apercu\.teinte/, "la teinte de l'aperçu n'est plus posée sous la photo");
  assert.match(img, /backgroundImage: `url\(\$\{apercu\.flou\}\)`/, "la miniature floue n'est plus posée sous la photo");
});

test("les photos restent sur la page du plan, pas dans la liste", () => {
  assert.doesNotMatch(liste, /<img\b/, "une photo est revenue dans la liste des plans");
  assert.doesNotMatch(liste, /photoUnsplash\(|attributsPhoto\(/, "la liste construit de nouveau une adresse de photo");
});

console.log(`\n${passed} test(s) passé(s), ${fails.length} échec(s)`);
if (fails.length) { for (const f of fails) console.log(`  ✗ ${f}`); process.exit(1); }
