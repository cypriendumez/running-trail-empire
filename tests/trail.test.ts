/**
 * TRAIL BUILDER — ce que voit l'athlète en arrivant, et ce qui le coupe.
 *
 * Trois défauts relevés le 05/09/2026 en EXERÇANT la page, pas en la regardant.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

let passed = 0; const fails: string[] = [];
function test(nom: string, fn: () => void) {
  try { fn(); passed++; console.log(`  OK ${nom}`); }
  catch (e) { fails.push(`${nom} — ${(e as Error).message}`); console.log(`  ✗ ${nom}`); }
}
const codeNu = (f: string) => readFileSync(f, "utf8")
  .replace(/\/\*[\s\S]*?\*\//g, "")
  .split("\n").map((l) => l.replace(/(^|[^:])\/\/.*$/, "$1")).join("\n");

const TB = "src/components/trail/TrailBuilder.tsx";

test("la carte s'ouvre sur la zone de l'athlète, avec ses trois gardes", () => {
  // ⚠️ `coordinates` EST STOCKÉ EN [lng, lat]. Le code qui charge un parcours le montre
  // sans ambiguïté (`map(([lng, lat]) => ...)`). Inverser ces deux-là ouvrirait la
  // carte au milieu de l'océan Indien — une erreur invisible en relecture, évidente à
  // l'écran, et qu'aucun type ne peut attraper puisque ce sont deux `number`.
  const src = codeNu(TB);
  const i = src.indexOf("vueAutoFaite.current = true");
  assert.ok(i > 0, "le recentrage sur le dernier parcours a disparu : la carte rouvre sur la France entière");
  const bloc = src.slice(Math.max(0, i - 700), i + 200);
  assert.ok(/const \[lng, lat\] = premier;/.test(bloc),
    "l'ordre [lng, lat] n'est plus explicite : une inversion passerait inaperçue");
  // 27/11/2026 : la carte est celle d'Enregistrer (MapLibre) ; on lui donne [lat, lng].
  assert.ok(/allerA\(\{ centre: \[lat, lng\], zoom: 12 \}\)/.test(bloc),
    "la carte reçoit les coordonnées dans le mauvais ordre : elle s'ouvrira dans l'océan");
  // Les trois gardes.
  // Le garde s'est ÉTENDU : il coupe court aussi quand la page a déjà fourni un centre
  // (traces GPS). Le repli sur les parcours enregistrés ne sert plus que sans traces.
  assert.ok(/if \(vueAutoFaite\.current \|\| centre\) return;/.test(bloc),
    "le recentrage de repli peut se rejouer, ou écraser le centre venu des traces GPS");
  assert.ok(/reperes\.length > 0/.test(bloc), "le recentrage écraserait un tracé déjà commencé");
  assert.ok(/Math\.abs\(lat\) > 90 \|\| Math\.abs\(lng\) > 180/.test(bloc),
    "des coordonnées hors bornes ne sont plus écartées");
});

test("les contrôles d'édition n'occupent le regard que s'ils servent", () => {
  // À l'arrivée il n'y a aucun tracé : les trois boutons s'affichaient grisés au milieu
  // de la carte. Ils restent MONTÉS (pas de saut de mise en page) mais transparents.
  const src = codeNu(TB);
  // 27/11/2026 : plus de panneau posé AU MILIEU de la carte. Annuler et Effacer sont dans
  // le tiroir du bas (comme Enregistrer), et inactifs tant qu'aucun point n'est posé.
  assert.ok(!/top-1\/2 -translate-y-1\/2 left-3/.test(src), "un panneau d'édition est revenu au milieu de la carte");
  assert.ok(/<ActionCarte etroit compact label=\{d\["undo"\]\} disabled=\{!reperes\.length\}/.test(src), "Annuler n'est plus dans le tiroir, ou reste actif sans point");
  assert.ok(/<ActionCarte etroit compact label=\{d\["clear"\]\} danger disabled=\{!reperes\.length\}/.test(src), "Effacer n'est plus dans le tiroir, ou reste actif sans point");
});

test("les nombres affichés passent par le formateur de la langue", () => {
  const src = codeNu(TB);
  assert.equal([...src.matchAll(/replace\("\.",\s*","\)/g)].length, 0,
    "une virgule décimale codée en dur est revenue : elle est fausse pour quatre langues sur cinq");
  assert.ok(/fmtKm\(|fmtNombre\(/.test(src), "le Trail Builder n'utilise plus le formateur partagé");
});

test("la barre latérale n'anime que ce qui change", () => {
  // `transition-all` sur un élément pleine hauteur recalcule la mise en page à chaque
  // image. Seule la largeur (repli bureau) bouge encore : depuis le 21/09/2026 la
  // colonne n'existe plus sur mobile (barre d'onglets), il n'y a plus de translation.
  const src = codeNu("src/components/layout/Sidebar.tsx");
  assert.ok(/transition-\[width\]/.test(src), "la barre latérale est revenue à transition-all");
  assert.ok(!/h-screen[^"]*transition-all/.test(src), "transition-all subsiste sur la barre pleine hauteur");
});

test("le centre de la carte vient des traces GPS, pas des parcours enregistrés", () => {
  /**
   * ⚠️ MA PREMIÈRE VERSION ÉTAIT INERTE. Elle se recentrait sur le dernier parcours
   * ENREGISTRÉ — or `user_routes` est vide en base, y compris pour un compte actif
   * depuis des mois : le recentrage n'aurait jamais eu lieu. Vérifié, pas supposé.
   * Les traces GPS, elles, sont 330, et leurs bornes sont déjà stockées.
   */
  const page = codeNu("src/app/dashboard/trail/page.tsx");
  assert.ok(/from\("activity_tracks"\)/.test(page),
    "la page ne lit plus les traces GPS : la carte rouvrira sur la France entière");
  assert.ok(/min_lat, max_lat, min_lon, max_lon/.test(page), "les bornes ne sont plus lues");
  assert.ok(/Math\.abs\(lat\) <= 90 && Math\.abs\(lon\) <= 180/.test(page),
    "un centre hors bornes n'est plus écarté : la carte pourrait s'ouvrir dans l'océan");
  assert.ok(/centre=\{centre\}/.test(page), "le centre n'est plus transmis au composant");

  const tb = codeNu("src/components/trail/TrailBuilder.tsx");
  // 27/11/2026 : la carte d'Enregistrer (CarteDirect) prend [lat, lon] et s'ouvre au
  // zoom 13 sur ce centre, au zoom 5 (France) sans lui.
  assert.ok(/centre=\{centre \? \[centre\.lat, centre\.lon\] : null\}/.test(tb),
    "la carte n'utilise plus le centre reçu, ou l'ordre lat/lon a changé");
  const carte = codeNu("src/components/ghost-runner/CarteDirect.tsx");
  assert.ok(/zoom: positionRef\.current \? 15 : depart \? 13 : 5,/.test(carte), "le zoom ne s'adapte plus à la présence d'un centre");
});

test("la carte s'ouvre où l'athlète EST, si la localisation est déjà autorisée (06/12/2026 : Lille, pas Rouen)", () => {
  const src = codeNu(TB);
  const i = src.indexOf('positionSansDemander(8000');
  assert.ok(i > 0, "la carte ne lit plus la position du moment à l'ouverture");
  const bloc = src.slice(i, i + 900);
  // Jamais de fenêtre d'autorisation à l'ouverture : la position n'est lue que si c'est DÉJÀ permis.
  // Depuis le 22/12/2026 la garde vit dans `positionSansDemander` (l'appli a son propre GPS, sans question).
  assert.doesNotMatch(bloc.slice(0, bloc.indexOf("return () => { annule = true; }")), /getCurrentPosition\(|positionUneFois\(/);
  const geo = codeNu("src/lib/native/geo.ts"); const sans = geo.slice(geo.indexOf("export async function positionSansDemander"));
  assert.ok(sans.indexOf('.state !== "granted") return { ok: false') > 0
    && sans.indexOf('.state !== "granted") return { ok: false') < sans.indexOf("return positionUneFois(delaiMs, { demander: false"),
    "la position est demandée sans autorisation préalable : une fenêtre surgirait à l'ouverture");
  // Un tracé commencé (ou un parcours chargé) ne se fait pas arracher la vue.
  assert.match(bloc, /if \(annule \|\| reperesRef\.current\.length > 0\) return;/, "la carte saute ailleurs pendant qu'on trace");
  // 15/12/2026 : entre les deux, la position est retenue pour la prochaine ouverture et le
  // vol est sauté si la carte montre déjà ce coin (tests/carte-immediate.test.ts) — d'où 300.
  assert.match(bloc, /vueAutoFaite\.current = true;[\s\S]{0,300}allerA\(\{ centre: \[p\.lat, p\.lng\], zoom: 13 \}\);/);
});

test("D+, distance et temps : même taille, même unité en petit gris (06/12/2026)", () => {
  const src = codeNu(TB);
  const ch = "text-[24px] font-bold leading-none tabular-nums md:text-[18px]";
  assert.equal(src.split(`whitespace-nowrap ${ch}`).length - 1, 3, "les trois chiffres n'ont plus la même taille");
  assert.ok(!/text-\[34px\] font-bold|md:text-\[22px\]/.test(src), "un chiffre a de nouveau sa propre taille");
  const un = 'className="ml-0.5 text-[12px] font-semibold text-zinc-400"';
  assert.ok(src.split(un).length - 1 >= 3, "les unités (m, km, min) n'ont plus le même style");
  // « 12 min » : le chiffre en grand, « min » en petit, comme « m » et « km ».
  assert.match(src, /formatDuree\(durationMin\)\.split\(\/\(min\|h\)\/\)\.map\(\(m, i\) => \(i % 2 \? <span key=\{i\} className="ml-0\.5 text-\[12px\]/);
});

console.log(`\n${passed} test(s) passé(s), ${fails.length} échec(s)`);
if (fails.length) { for (const f of fails) console.log("  ✗ " + f); process.exit(1); }
