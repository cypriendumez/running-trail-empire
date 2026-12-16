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
import { ESSAIS_MAX, attributsPhoto, flouSvg, oublierPrechargements, prechargerPhoto } from "../src/app/dashboard/plans/photoPlan";

let passed = 0;
const fails: string[] = [];
function test(name: string, fn: () => void) {
  try { fn(); passed++; console.log(`  ✓ ${name}`); }
  catch (e) { fails.push(`${name} — ${(e as Error).message.split("\n")[0]}`); console.log(`  ✗ ${name}`); }
}

// Commentaires retirés (JSX compris) sans couper les `://` : un commentaire n'est pas du code.
const sansCommentaires = (f: string) => readFileSync(f, "utf8").replace(/\{\/\*[\s\S]*?\*\/\}/g, "").replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
const vue = sansCommentaires("src/app/dashboard/plans/PlansView.tsx");
const module = sansCommentaires("src/app/dashboard/plans/photoPlan.ts");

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
  const pre = module.match(/function prechargerPhoto\([\s\S]*?\n\}/)?.[0] ?? "";
  assert.match(pre, /\n  const \{ src, srcSet, sizes \} = attributsPhoto\(cle\);\n/, "le préchargement ne lit plus ses trois attributs dans attributsPhoto");
  // AUCUNE autre définition de src, srcSet ou sizes dans la fonction (un `const sizes = "100vw"`
  // à côté, un paramètre, une affectation) : le préchargement demanderait un autre fichier.
  const liaisons = (pre.match(/\b(?:const|let|var)\s+(?:\{[^}]*\}|[A-Za-z_$][\w$]*)/g) ?? [])
    .filter((d) => /\b(?:src|srcSet|sizes)\b/.test(d));
  assert.deepEqual(liaisons, ["const { src, srcSet, sizes }"], `définitions de src/srcSet/sizes dans prechargerPhoto : ${liaisons.join(" | ")}`);
  assert.doesNotMatch(pre, /(?<![.\w])(?:src|srcSet|sizes)\s*=(?!=)/, "src, srcSet ou sizes est réaffecté dans prechargerPhoto");
  // Les affectations sont EXACTEMENT celles-ci (pas de `srcSet.split(", ")[0]`, pas de repli).
  assert.deepEqual(pre.match(/img\.(?:sizes|srcset|src) = [^;\n]*;/g),
    ["img.sizes = sizes;", "img.srcset = srcSet;", "img.src = src;"], "les attributs de l'image préchargée ne sont plus copiés tels quels");
  // `sizes` et `srcset` avant `src` : sinon le navigateur part sur la 640 px puis change d'avis.
  const iSizes = pre.indexOf("img.sizes = sizes"), iSrcset = pre.indexOf("img.srcset = srcSet"), iSrc = pre.indexOf("img.src = src");
  assert.ok(iSizes > 0 && iSrcset > 0 && iSrc > 0, "le préchargement ne pose plus sizes, srcset et src");
  assert.ok(iSizes < iSrc && iSrcset < iSrc, "src est posé avant sizes/srcset : le navigateur précharge le mauvais fichier");
  assert.match(pre, /img\.decode\(\)/, "l'image préchargée n'est plus décodée d'avance");
});

test("chaque ligne précharge à l'intention (souris, clavier, appui), jamais au simple défilement", () => {
  assert.match(liste, /const precharger = \(\) => prechargerPhoto\(cle\);/);
  const li = liste.match(/<li key=\{cle\}[\s\S]*?\}>\n/)?.[0] ?? "";
  assert.ok(li, "balise <li> d'un plan introuvable");
  assert.match(li, /onPointerEnter=\{\(e\) => \{ if \(e\.pointerType === "mouse"\) precharger\(\); \}\}/,
    "le survol précharge de nouveau pour un doigt ou un stylet (ou plus du tout pour la souris)");
  assert.match(li, /onPointerDown=\{\(e\) => \{ if \(e\.pointerType !== "touch"\) precharger\(\); \}\}/,
    "l'appui précharge de nouveau au doigt (un défilement suffirait) ou plus du tout");
  assert.match(li, /onPointerUp=\{\(e\) => \{ if \(e\.pointerType === "touch"\) precharger\(\); \}\}/,
    "le doigt ne précharge plus au relâcher (seul geste qu'un défilement annule)");
  assert.match(li, /onFocus=\{precharger\}/, "le clavier ne précharge plus");
  assert.doesNotMatch(li, /onTouchStart|onTouchMove|onPointerMove|onScroll/, "un geste de défilement précharge de nouveau");
});

test("les tailles annoncées (sizes) sont celles de la colonne de la photo", () => {
  const sizes = module.match(/const TAILLES_PHOTO = "([^"]+)"/)?.[1] ?? "";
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
  assert.match(img, /backgroundImage: `url\("\$\{flouSvg\(apercu\.flou\)\}"\)`/, "la miniature floue (SVG) n'est plus posée sous la photo");
  // Le vrai flou : la miniature passe dans un SVG à flou gaussien, entièrement en `data:`.
  const svg = decodeURIComponent(flouSvg(APERCUS_PHOTOS.semi.flou).replace(/^data:image\/svg\+xml;charset=utf-8,/, ""));
  assert.ok(flouSvg("x").startsWith("data:image/svg+xml;charset=utf-8,"), "le flou n'est plus un SVG en ligne");
  assert.match(svg, /<feGaussianBlur stdDeviation='\d+'\/>/, "le SVG ne floute plus : la miniature s'affiche en pavés");
  assert.match(svg, /style='filter: url\(#b\);'/, "l'image du SVG n'applique plus le filtre de flou");
  assert.ok(svg.includes(`href='${APERCUS_PHOTOS.semi.flou}'`), "le SVG n'embarque plus la miniature");
  assert.doesNotMatch(svg, /https?:\/\/(?!www\.w3\.org\/2000\/svg)/, "le flou appelle une adresse réseau");
});

test("les photos restent sur la page du plan, pas dans la liste", () => {
  assert.doesNotMatch(liste, /<img\b/, "une photo est revenue dans la liste des plans");
  assert.doesNotMatch(liste, /photoUnsplash\(|attributsPhoto\(/, "la liste construit de nouveau une adresse de photo");
});

// ── Le préchargement EXÉCUTÉ, avec un faux `window.Image` qui compte les demandes ──────────────
// Chaque faux Image décode selon `issue` : "ok", "echec" (404), ou "attente" (jamais résolu = en cours).
type Issue = "ok" | "echec" | "attente";
let creees: { src: string; srcset: string; sizes: string; fetchPriority: string }[] = [];
let issue: Issue = "ok";
class FausseImage {
  src = ""; srcset = ""; sizes = ""; fetchPriority = "";
  constructor() { creees.push(this); }
  decode(): Promise<void> {
    if (issue === "ok") return Promise.resolve();
    if (issue === "echec") return Promise.reject(new Error("404"));
    return new Promise(() => {});
  }
}
(globalThis as unknown as { window: unknown }).window = { Image: FausseImage };
// `navigator.connection` est piloté par le test (Node 21+ a un `navigator` en lecture seule).
let connexion: { saveData?: boolean; effectiveType?: string } | undefined;
Object.defineProperty(globalThis, "navigator", { configurable: true, value: { get connection() { return connexion; } } });
const laisserFiler = () => new Promise((r) => setTimeout(r, 0));

async function testAsync(name: string, fn: () => Promise<void>) {
  try { await fn(); passed++; console.log(`  ✓ ${name}`); }
  catch (e) { fails.push(`${name} — ${(e as Error).message.split("\n")[0]}`); console.log(`  ✗ ${name}`); }
}

// Les cas asynchrones s'enchaînent, PUIS le résumé (tsx compile en CJS : pas d'await au premier niveau).
void (async () => {
await testAsync("deux survols du même plan = UNE seule demande d'image (réussie ou en cours)", async () => {
  oublierPrechargements(); creees = []; issue = "ok";
  prechargerPhoto("semi");
  await laisserFiler();
  prechargerPhoto("semi");
  assert.equal(creees.length, 1, `${creees.length} demandes pour le même plan après un préchargement réussi`);
  issue = "attente";
  prechargerPhoto("marathon"); prechargerPhoto("marathon"); prechargerPhoto("marathon");
  assert.equal(creees.length, 2, "un survol relance la demande alors que la première est encore en cours");
  prechargerPhoto("trail");
  assert.equal(creees.length, 3, "un autre plan n'est plus préchargé");
});

await testAsync("l'image préchargée porte exactement les attributs de la balise", async () => {
  oublierPrechargements(); creees = []; issue = "ok";
  prechargerPhoto("km10");
  const a = attributsPhoto("km10");
  assert.deepEqual({ ...creees[0] }, { src: a.src, srcset: a.srcSet, sizes: a.sizes, fetchPriority: "auto" });
});

await testAsync(`une photo en échec (404) n'est redemandée que ${ESSAIS_MAX} fois, pas à chaque survol`, async () => {
  oublierPrechargements(); creees = []; issue = "echec";
  for (let i = 0; i < 10; i++) { prechargerPhoto("poids"); await laisserFiler(); }
  assert.equal(creees.length, ESSAIS_MAX, `${creees.length} demandes pour 10 survols d'une photo absente`);
  assert.ok(ESSAIS_MAX >= 1 && ESSAIS_MAX <= 3, `ESSAIS_MAX = ${ESSAIS_MAX} : hors de la borne voulue`);
  // Un échec passager est réessayé : le second survol après un échec redemande bien l'image.
  oublierPrechargements(); creees = []; issue = "echec";
  prechargerPhoto("vitesse"); await laisserFiler();
  issue = "ok";
  prechargerPhoto("vitesse"); await laisserFiler();
  prechargerPhoto("vitesse");
  assert.equal(creees.length, 2, "après un échec, la photo n'est plus réessayée (ou l'est encore après réussite)");
});

await testAsync("rien n'est préchargé quand le coureur économise ses données ou est en 2G", async () => {
  oublierPrechargements(); creees = []; issue = "ok";
  connexion = { saveData: true, effectiveType: "4g" };
  prechargerPhoto("km5");
  assert.equal(creees.length, 0, "préchargement malgré l'économiseur de données");
  for (const effectiveType of ["2g", "slow-2g"]) {
    connexion = { effectiveType };
    prechargerPhoto("km5");
    assert.equal(creees.length, 0, `préchargement sur une connexion ${effectiveType}`);
  }
  connexion = { saveData: false, effectiveType: "4g" };
  prechargerPhoto("km5");
  assert.equal(creees.length, 1, "plus aucun préchargement sur une bonne connexion");
  connexion = undefined;
  prechargerPhoto("debutant");
  assert.equal(creees.length, 2, "sans l'API (Safari, Firefox), plus aucun préchargement");
});

console.log(`\n${passed} test(s) passé(s), ${fails.length} échec(s)`);
if (fails.length) { for (const f of fails) console.log(`  ✗ ${f}`); process.exit(1); }
})();
