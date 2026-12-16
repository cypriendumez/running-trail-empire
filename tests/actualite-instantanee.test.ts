/**
 * LA PAGE ACTUALITÉ : INSTANTANÉE, ET SANS BASKET.
 *
 * Constat de Cyprien en production le 16/12/2026 :
 *   1. les articles et les photos mettaient du temps à charger. Cause : le fil n'était gardé
 *      que pour sa tranche de quinze minutes, presque toujours vide avec peu de visiteurs ;
 *      la page attendait 2,5 s, abandonnait, et le navigateur relançait une collecte ;
 *   2. « Portland Trail Blazers - Denver Nuggets en direct - Basket - NBA » (Eurosport) ouvrait
 *      le fil, étiqueté « Matériel » : « Trail » le faisait passer pour de la course,
 *      « Basket » pour une chaussure.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { equilibrerFil, filActualitesDate, FRAIS_IMMEDIAT_MS, type Item, type FilDate } from "../src/lib/news/actualites";
import { horsCourseFil, FILTRES, sansFauxAmis } from "../src/lib/news/rubriques";
import { categorieDe } from "../src/lib/news/categorie";

let passed = 0;
const fails: string[] = [];
function test(nom: string, fn: () => void) {
  try { fn(); passed++; console.log(`  ✓ ${nom}`); }
  catch (e) { fails.push(`${nom} — ${(e as Error).message}`); console.log(`  ✗ ${nom}`); }
}
const sansCommentaires = (f: string) => readFileSync(f, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/\{\/\*[\s\S]*?\*\/\}/g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
const art = (n: number, title: string): Item =>
  ({ title, source: `S${n}`, link: `https://ex.fr/${n}`, date: new Date(Date.UTC(2026, 11, 16, 12) - n * 60000).toUTCString(), domain: "ex.fr", favicon: "", langue: "fr" });

console.log("Actualité : instantanée, et sans basket");

const BLAZERS = "Portland Trail Blazers - Denver Nuggets en direct - Basket - NBA";

test("le match de NBA vu le 16/12/2026 sort du fil, et n'est jamais « Matériel »", () => {
  assert.equal(horsCourseFil(BLAZERS), true, "« Trail Blazers » passe pour du trail");
  assert.equal(horsCourseFil("Portland Trail Blazers - Denver Nuggets en direct - NBA"), true);
  assert.equal(equilibrerFil([art(1, BLAZERS)]).length, 0, "le match de NBA reste en tête du fil");
  assert.notEqual(categorieDe(BLAZERS), "gear", "« Basket » est encore lu comme une chaussure");
  assert.notEqual(categorieDe(BLAZERS), "trail", "« Trail Blazers » est lu comme du trail");
  assert.equal(FILTRES.gear!.test(BLAZERS), false, "le basket entre dans la rubrique Matériel");
});

test("les autres faux amis de la course sortent du fil", () => {
  const faux = [
    "Euroligue : Monaco s'impose face au Real Madrid",
    "Basket : Wembanyama brille encore",
    "Basket-ball : les Bleues qualifiées",
    "Nissan X-Trail : notre essai du SUV hybride",
    "Course-poursuite sur l'A7 : deux interpellations",
    "Marathon budgétaire à l'Assemblée nationale",
    "On the campaign trail with the Democrats",
    "Marathon Petroleum shares rise",
    "Course à la présidence : les sondages du jour",
  ];
  for (const t of faux) assert.equal(horsCourseFil(t), true, `gardé à tort : ${t}`);
});

test("les vrais titres de course restent, même avec un faux ami à côté", () => {
  const vrais = [
    "Trail des Templiers : les résultats complets",
    "Marathon de Paris 2027 : ouverture des inscriptions",
    "Ancien joueur de NBA, il termine le marathon de New York en 3 h",
    "Les baskets de running les plus légères de l'hiver",
    "Course à pied : comment reprendre après une blessure",
    "Ultra-trail : Kilian Jornet annonce son programme",
  ];
  assert.equal(equilibrerFil(vrais.map((t, i) => art(i, t))).length, vrais.length);
  // Le mot de course reste quand on retire le faux ami.
  assert.match(sansFauxAmis("Un fan des Trail Blazers court l'UTMB"), /UTMB/);
});

test("l'étiquette d'un article suit son sujet", () => {
  assert.equal(categorieDe("Les baskets de running les plus légères de l'hiver"), "gear");
  assert.equal(categorieDe("Hoka Speedgoat 6 : notre test"), "gear");
  assert.equal(categorieDe("Trail des Templiers : les résultats"), "trail");
  assert.equal(categorieDe("Diagonale des Fous : le parcours 2027"), "ultra");
  assert.equal(categorieDe("Marathon de Valence : record d'Espagne"), "marathon");
  assert.equal(categorieDe("Hydratation : combien boire pendant un marathon"), "nutrition");
});

(async () => {
  // ─── Le fil servi sans attendre ───────────────────────────────────────────
  const t0 = Date.UTC(2026, 11, 16, 9, 0);
  const fil = (at: number): FilDate => ({ items: [art(1, "Trail des Templiers : résultats")], at });
  try {
    let collectes = 0;
    const collecte = async () => { collectes++; return [art(2, "Collecte neuve : marathon")]; };
    // Un fil partagé de 40 minutes : servi tel quel, AUCUNE collecte attendue.
    const r1 = await filActualitesDate("trail", "fr", t0, collecte, async () => fil(t0 - 40 * 60_000));
    assert.equal(collectes, 0, "la page attend une collecte alors qu'un fil de 40 min est en cache");
    assert.equal(r1.at, t0 - 40 * 60_000, "la date de collecte est perdue");
    // Plus vieux qu'une heure : ce n'est plus « du moment », on collecte.
    const r2 = await filActualitesDate("marathon", "fr", t0, collecte, async () => fil(t0 - FRAIS_IMMEDIAT_MS - 60_000));
    assert.equal(collectes, 1, "un fil de plus d'une heure est servi comme du moment");
    assert.equal(r2.items[0].title, "Collecte neuve : marathon");
    // Cache partagé vide ou en échec : on collecte.
    await filActualitesDate("ultra", "fr", t0, collecte, async () => { throw new Error("vide"); });
    assert.equal(collectes, 2, "un cache partagé vide bloque le fil");
    // Juste après, cette instance a son fil : aucun aller-retour.
    let lu = 0;
    await filActualitesDate("ultra", "fr", t0 + 60_000, collecte, async () => { lu++; return fil(t0); });
    assert.equal(lu + collectes, 2, "une instance qui vient de collecter redemande le fil");
    passed++; console.log("  ✓ un fil de moins d'une heure est servi sans attendre, sinon on collecte");
  } catch (e) { fails.push(`fil sans attendre — ${(e as Error).message}`); console.log("  ✗ fil sans attendre"); }

  test("la page n'attend plus le fil pour s'afficher, et le fil partagé a une clé fixe", () => {
    const page = sansCommentaires("src/app/dashboard/actualite/page.tsx");
    assert.match(page, /<Suspense fallback=\{<FilSquelette \/>\}>/, "la page attend de nouveau le fil avant d'envoyer quoi que ce soit");
    assert.doesNotMatch(page, /setTimeout\(\(\) => r\(null\), 2500\)/, "l'abandon à 2,5 s (puis seconde collecte) est revenu");
    assert.match(page, /filActualitesDate\("all", lang\)/);
    const lib = sansCommentaires("src/lib/news/actualites.ts");
    assert.match(lib, /const filPartage = unstable_cache\(async \(cat: Cat, lang: Lang\): Promise<FilDate> =>/, "le fil partagé dépend de nouveau d'une tranche");
    assert.match(lib, /partage: \(cat: Cat, lang: Lang\) => Promise<FilDate> = filPartage/);
  });

  test("les photos sont demandées à la taille affichée, seule la une est préchargée", () => {
    const c = sansCommentaires("src/components/community/CommunityFeed.tsx");
    assert.match(c, /sizes="\(max-width: 639px\) 84px, \(max-width: 1023px\) 480px, 300px"/, "les vignettes du téléphone demandent de nouveau une demi-largeur d'écran");
    assert.match(c, /preload=\{une\}/);
    // Une largeur en `vw` retire 256 px du srcset : le téléphone recevait 384 px pour une vignette de 84.
    const vignettes = c.match(/sizes="\(max-width: 639px\) 84px[^"]*"/)?.[0] ?? "";
    assert.doesNotMatch(vignettes, /vw/, "les vignettes du téléphone repassent à 384 px");
    assert.equal((c.match(/<Vignette [^>]*\bune\b/g) ?? []).length, 1, "plus d'une photo préchargée");
    assert.doesNotMatch(c, /priorite=\{i <= 4\}|linear-gradient\(170deg,#065f46/, "le bandeau vert ou les cinq préchargements sont revenus");
    // L'étiquette vient de la fonction testée ici, plus d'une copie locale.
    assert.match(c, /categorieDe\(it\.title\)/);
  });

  console.log(`\n${passed} test(s) passé(s), ${fails.length} échec(s)`);
  if (fails.length) { for (const f of fails) console.log("  ✗ " + f); process.exit(1); }
})();
