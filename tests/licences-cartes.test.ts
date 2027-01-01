/**
 * LICENCES DES CARTES ET MARQUES DES MONTRES — audit juridique du 30/11/2026.
 *
 * Trois défauts réels, retirés ou corrigés avec l'accord de Cyprien :
 *  · CyclOSM était proposé dans le tiroir des cartes. Ses tuiles viennent des serveurs
 *    d'OpenStreetMap France, gratuits pour un site « non-profit » seulement
 *    (https://www.openstreetmap.fr/usage/, lu le 30/11/2026). Pacevo est vendu.
 *  · Le logo « Apple WATCH » (public/brands/apple-watch.svg) s'affichait sur l'accueil et
 *    dans l'onboarding. La charte d'Apple interdit tout logo ou symbole Apple sur un site :
 *    seul le NOM peut dire la compatibilité.
 *  · Trois crédits de fonds ne disaient pas ce que leur licence exige (BKG, OpenTopoMap,
 *    Waymarked Trails). Ces licences ne valent que si la mention est exacte.
 */
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { execSync } from "node:child_process";
import { fondsDisponibles, calquesDisponibles } from "../src/lib/courses/fondsCarte";
import { FONDS, CALQUES, TRACES, morceauxAttribution } from "../src/lib/trail/couches";
import { MARQUES } from "../src/app/onboarding/marquesMontre";

let passed = 0; const fails: string[] = [];
function test(nom: string, fn: () => void) {
  try { fn(); passed++; console.log("  OK " + nom); }
  catch (e) { fails.push(`${nom} — ${(e as Error).message}`); console.log("  ✗ " + nom + "\n      " + (e as Error).message); }
}
// Code sans commentaires (sans couper `://`) : on vise ce qui s'exécute, pas l'historique.
const codeNu = (p: string) => readFileSync(p, "utf8").replace(/\/\*[\s\S]*?\*\//g, "")
  .split("\n").map((l) => l.replace(/(^|[^:])\/\/.*$/, "$1")).join("\n");
const fichiers = (dir: string): string[] => readdirSync(dir).flatMap((f) => {
  const p = join(dir, f);
  return statSync(p).isDirectory() ? fichiers(p) : [p];
});

console.log("\n=== LICENCES DES CARTES ET MARQUES ===\n");

// Hôtes dont les conditions n'autorisent PAS un service commercial. Les serveurs de tuiles
// d'OpenStreetMap France (CyclOSM, OSM-FR, HOT) : https://www.openstreetmap.fr/usage/.
const NON_COMMERCIAUX = [/openstreetmap\.fr\b/i, /cyclosm/i];

const LIEUX: [string, [number, number] | null][] = [
  ["Paris", [48.8566, 2.3522]], ["Zurich", [47.3769, 8.5417]], ["Berlin", [52.52, 13.405]],
  ["Madrid", [40.4168, -3.7038]], ["Denver", [39.7392, -104.9903]], ["sans position", null],
];

test("aucun fond ni calque à usage non commercial n'est proposé, nulle part, avec ou sans clé", () => {
  for (const [nom, centre] of LIEUX) {
    for (const cle of [undefined, "CLE_TEST_123"]) {
      for (const f of fondsDisponibles(cle, centre)) {
        assert.ok(!NON_COMMERCIAUX.some((r) => r.test(f.id)), `${nom} : le fond « ${f.id} » (non commercial) est proposé`);
        for (const u of f.urls ?? []) assert.ok(!NON_COMMERCIAUX.some((r) => r.test(u)), `${nom} : ${u} est un serveur non commercial`);
      }
      for (const c of calquesDisponibles(cle, centre)) {
        for (const u of c.urls ?? []) assert.ok(!NON_COMMERCIAUX.some((r) => r.test(u)), `${nom} : calque ${u} non commercial`);
      }
    }
  }
  for (const s of [...FONDS, ...CALQUES, ...TRACES]) {
    assert.ok(!NON_COMMERCIAUX.some((r) => r.test(s.url)), `le catalogue contient ${s.url} (non commercial)`);
  }
});

test("aucun serveur de tuiles non commercial dans le code exécuté ni dans la CSP", () => {
  const cibles = [...fichiers("src").filter((f) => /\.(ts|tsx|js|mjs)$/.test(f)), "next.config.ts"];
  for (const f of cibles) {
    const code = codeNu(f);
    for (const r of NON_COMMERCIAUX) assert.ok(!r.test(code), `${f} appelle encore ${r} (usage non commercial seulement)`);
  }
});

test("aucun logo Apple : ni fichier, ni symbole , ni référence", () => {
  // Le fichier : supprimé du disque (vercel deploy téléverse le disque) ET du dépôt.
  assert.ok(!existsSync("public/brands/apple-watch.svg"), "public/brands/apple-watch.svg est sur le disque : il serait déployé");
  const marques = readdirSync("public/brands").filter((f) => /apple/i.test(f));
  assert.deepEqual(marques, [], `logo Apple dans public/brands : ${marques.join(", ")}`);
  const suivis = execSync("git ls-files public/brands").toString();
  assert.ok(!/apple/i.test(suivis), "un logo Apple est suivi par git : un build depuis GitHub le publierait");
  // Le symbole  (U+F8FF, zone privée qu'Apple dessine en logo sur ses appareils).
  for (const f of [...fichiers("src"), ...fichiers("public")]) {
    if (!/\.(ts|tsx|js|mjs|json|svg|html|css|txt|md)$/.test(f)) continue;
    assert.ok(!readFileSync(f, "utf8").includes(""), `${f} contient le symbole Apple U+F8FF`);
  }
  // Les deux vitrines : l'Apple Watch en toutes lettres, sans `logo`.
  const apple = MARQUES.find((m) => m.id === "apple");
  assert.ok(apple, "l'Apple Watch a disparu de l'étape Montre");
  assert.equal(apple!.nom, "Apple Watch", "le nom de l'Apple Watch n'est plus écrit en toutes lettres");
  assert.equal(apple!.logo, undefined, "l'étape Montre affiche de nouveau un logo Apple");
  const accueil = codeNu("src/app/(accueil)/page.tsx");
  const ligne = accueil.split("\n").find((l) => /nom: "Apple Watch"/.test(l));
  assert.ok(ligne, "l'Apple Watch a disparu de l'accueil");
  assert.ok(!/logo:/.test(ligne!), "l'accueil affiche de nouveau un logo Apple");
  for (const f of fichiers("src").filter((x) => /\.(ts|tsx)$/.test(x))) {
    assert.ok(!/brands\/apple|apple-watch\.(svg|png)|apple-logo/i.test(codeNu(f)), `${f} référence un logo Apple`);
  }
});

const texte = (attr: string) => morceauxAttribution(attr).map((m) => m.texte).join("");

test("crédit BKG TopPlusOpen : la mention exacte des conditions d'utilisation, liens compris", () => {
  const bkg = FONDS.find((f) => f.id === "bkg-de")!;
  const annee = new Date().getFullYear();
  assert.equal(texte(bkg.attribution),
    `Kartendarstellung: © BKG (${annee}) dl-de/by-2-0, Datenquellen: https://sgx.geodatenzentrum.de/web_public/gdz/datenquellen/datenquellen_topplusopen.html`,
    "la mention BKG n'est plus celle des conditions TopPlusOpen (utilisation en ligne)");
  const liens = morceauxAttribution(bkg.attribution).filter((m) => m.lien);
  assert.deepEqual(liens.map((m) => [m.texte, m.lien]), [
    ["BKG", "https://www.bkg.bund.de"],
    ["dl-de/by-2-0", "https://www.govdata.de/dl-de/by-2-0"],
    ["https://sgx.geodatenzentrum.de/web_public/gdz/datenquellen/datenquellen_topplusopen.html", "https://sgx.geodatenzentrum.de/web_public/gdz/datenquellen/datenquellen_topplusopen.html"],
  ], "sur une page web, « BKG » et « dl-de/by-2-0 » doivent être des liens");
  // Le tiroir d'« Enregistrer » reprend la même mention en Allemagne.
  const berlin = fondsDisponibles(undefined, [52.52, 13.405]).find((f) => f.id === "bkg-de");
  assert.equal(berlin?.attribution, bkg.attribution, "le tiroir ne reprend plus le crédit du catalogue");
});

test("crédit OpenTopoMap : « SRTM » et la licence de la carte", () => {
  const otm = FONDS.find((f) => f.id === "opentopo")!;
  assert.equal(texte(otm.attribution),
    "Kartendaten: © OpenStreetMap-Mitwirkende, SRTM | Kartendarstellung: © OpenTopoMap (CC-BY-SA)",
    "la mention OpenTopoMap n'est plus celle de opentopomap.org/about");
});

test("crédit Waymarked Trails : CC BY-SA 3.0 DE pour le calque, OpenStreetMap pour les données", () => {
  const velo = calquesDisponibles(undefined, [48.8566, 2.3522]).find((c) => c.id === "velo");
  for (const a of [...TRACES.filter((t) => /waymarkedtrails/.test(t.url)).map((t) => t.attribution), velo?.attribution ?? ""]) {
    const t = texte(a);
    assert.match(t, /Waymarked Trails \(CC BY-SA 3\.0 DE\)/, `le calque Waymarked n'est plus crédité sous sa licence : « ${t} »`);
    assert.match(t, /OpenStreetMap contributors \(ODbL\)/, "OpenStreetMap n'est plus mentionné");
    assert.ok(!/Waymarked Trails[^,]*ODbL/.test(t), "le calque Waymarked est de nouveau dit sous ODbL");
    // Une seule mention par service : `attributionDe` sépare les sources par « · ».
    assert.ok(!t.includes(" · "), "le crédit Waymarked contient le séparateur de sources");
  }
});

test("les attributions s'affichent sans injecter de HTML, et sans être coupées", () => {
  // Découpage : le texte reste entier, seuls les liens https deviennent des liens.
  const m = morceauxAttribution('a <a href="https://x.org" target="_blank" rel="noopener">X</a> b <a href="javascript:alert(1)">Y</a>');
  assert.deepEqual(m.filter((x) => x.lien).map((x) => x.lien), ["https://x.org"], "un lien non https est devenu cliquable");
  assert.equal(m.map((x) => x.texte).join(""), 'a X b <a href="javascript:alert(1)">Y</a>');
  const relief = codeNu("src/components/trail/Relief3D.tsx");
  assert.ok(!/dangerouslySetInnerHTML/.test(relief), "Relief3D injecte du HTML");
  assert.match(relief, /\{morceauxAttribution\(attribution\)\.map\(/, "Relief3D n'affiche plus les liens d'attribution");
  assert.ok(!/truncate[^"]*">\s*\{morceauxAttribution/.test(relief), "la mention de licence est de nouveau coupée (truncate)");
});

console.log(`\n${passed} test(s) passé(s), ${fails.length} échec(s)`);
if (fails.length) process.exit(1);
