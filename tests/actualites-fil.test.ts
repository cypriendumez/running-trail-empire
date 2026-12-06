/**
 * LE FIL D'ACTUALITÉ DU SITE : DU JOUR, ET SURTOUT FRANÇAIS.
 *
 * Défaut constaté le 06/12/2026 (capture de Cyprien) : le dimanche du marathon de Valence
 * et du 10 km de la Tour Eiffel, la page Actualité montrait en tête des articles du
 * 4 décembre, presque tous anglophones. Trois causes, figées ici :
 *   1. le navigateur gardait une rubrique lue une fois sans jamais la redemander ;
 *   2. le serveur et le CDN resservaient une collecte périmée (jusqu'à 24 h) ;
 *   3. une seule requête française face à sept flux anglophones très prolifiques.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { equilibrerFil, filActualites, MAX_PAR_SOURCE, type Item } from "../src/lib/news/actualites";
import { REQUETES_FIL, horsCourseFil, PROMO_FIL } from "../src/lib/news/rubriques";

let passed = 0;
const fails: string[] = [];
function test(nom: string, fn: () => void) {
  try { fn(); passed++; console.log(`  ✓ ${nom}`); }
  catch (e) { fails.push(`${nom} — ${(e as Error).message}`); console.log(`  ✗ ${nom}`); }
}
const sansCommentaires = (f: string) => readFileSync(f, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");

const art = (n: number, source: string, langue: "fr" | "en", title = `Article ${source} ${n}`): Item =>
  ({ title, source, link: `https://ex.fr/${source}/${n}`, date: new Date(Date.UTC(2026, 11, 6, 12, 0) - n * 60000).toUTCString(), domain: "ex.fr", favicon: "", langue });

console.log("Fil d'actualité du site");

test("un média prolifique ne prend pas plus de MAX_PAR_SOURCE places", () => {
  const items = [...Array.from({ length: 12 }, (_, i) => art(i, "Marathon Handbook", "en")), art(20, "Ouest-France", "fr")];
  const out = equilibrerFil(items);
  assert.equal(out.filter((i) => i.source === "Marathon Handbook").length, MAX_PAR_SOURCE);
  assert.ok(out.some((i) => i.source === "Ouest-France"));
});

test("au plus un article anglophone pour deux français (dix au minimum)", () => {
  const fr = Array.from({ length: 40 }, (_, i) => art(i * 2, `Journal ${i % 10}`, "fr"));
  const en = Array.from({ length: 40 }, (_, i) => art(i * 2 + 1, `Média ${i % 10}`, "en"));
  const out = equilibrerFil([...fr, ...en].sort((a, b) => Date.parse(b.date) - Date.parse(a.date)), 100);
  assert.equal(out.filter((i) => i.langue === "en").length, 20);
  // Peu de presse française : on garde quand même dix anglophones, la rubrique ne se vide pas.
  const peu = equilibrerFil(Array.from({ length: 30 }, (_, i) => art(i, `Média ${i % 10}`, "en")));
  assert.equal(peu.length, 10);
});

test("l'ordre chronologique est gardé et le fil plafonné à 48", () => {
  const items = Array.from({ length: 80 }, (_, i) => art(i, `Journal ${i % 20}`, "fr"));
  const out = equilibrerFil(items);
  assert.equal(out.length, 48);
  for (let i = 1; i < out.length; i++) assert.ok(Date.parse(out[i - 1].date) >= Date.parse(out[i].date));
});

test("promotions et autres sports sortent du fil (titres vus le 06/12/2026)", () => {
  const vus = [
    "Lepisto et Kemppi remportent le 10 km nage libre à Imatra",
    "Biathlon : le programme et les résultats complets de la 2e étape de la Coupe du monde",
    "Trail hivernal : - 53 € sur cette chaussure Hoka taillée pour les sentiers humides",
    "Nike's PEBA-Equipped Structure Plus Is Over Half Off Right Now",
    "Combiné nordique - Coupe du monde Trondheim 2026 - Résultats",
  ];
  for (const t of vus) assert.ok(horsCourseFil(t) || PROMO_FIL.test(t), t);
  const out = equilibrerFil(vus.map((t, i) => art(i, `S${i}`, "fr", t)));
  assert.equal(out.length, 0);
  // De vrais titres de course restent (relecture du 06/12 : `PROMO` de la lettre les retirait).
  const gardes = [
    "10 km de la Tour Eiffel 2026 : découvrez les résultats de la course",
    "Valence : le record d'Espagne du marathon tombe à Valence",
    "Chute de Ingebrigtsen en finale",
    "Le trail du Mont-Blanc offre un parcours inédit",
    "Ce marathon dérape sous la chaleur",
    "Inscriptions à 15 € pour la corrida de Noël",
    "Pourquoi la natation aide les coureurs blessés",
    // Second tour de relecture : la promotion d'un sport, un tarif, le dénivelé, l'entraînement croisé.
    "Promotion de la course à pied : la Fédération lance un plan",
    "Marathon de Valence : 12,50 € le dossard",
    "Trail : -10 % de dénivelé sur le nouveau parcours",
    "Un ancien cycliste termine le marathon en 2h50",
    "Course à pied et cyclisme : comment croiser l'entraînement",
  ];
  assert.equal(equilibrerFil(gardes.map((t, i) => art(i, `S${i}`, "fr", t))).length, gardes.length);
});

test("le fil « Tout » interroge la presse française du moment sur chaque thème demandé", () => {
  const req = (REQUETES_FIL.all ?? []).join(" | ");
  for (const theme of [/résultats/, /chaussure/, /nutrition|alimentation/, /entraînement/, /course à pied/]) assert.match(req, theme);
  // Et la collecte du fil les interroge vraiment, puis équilibre (site d'appel, pas la constante).
  const lib = sansCommentaires("src/lib/news/actualites.ts");
  const collecte = lib.match(/export async function collecterFil\(cat: Cat\)[\s\S]*?\n\}/)?.[0] ?? "";
  assert.match(collecte, /const requetes = \[QUERIES\[cat\], \.\.\.\(REQUETES_FIL\[cat\] \?\? \[\]\)\];\s*const \{ items: merged, repondus \} = await fusionnerCompte\(requetes,/, "le fil n'interroge plus les requêtes françaises");
  assert.match(collecte, /return equilibrerFil\(/, "le fil n'est plus équilibré");
  // Bornées dans le temps : sans `when:`, Google Actualités trie par pertinence, pas par date.
  for (const q of REQUETES_FIL.all ?? []) assert.match(q, /when:\d+d$/, q);
});

test("le fil est collecté pour sa tranche de quinze minutes", () => {
  const lib = sansCommentaires("src/lib/news/actualites.ts");
  assert.match(lib, /const filParTranche = unstable_cache\(async \(cat: Cat, _tranche: number\) =>/);
  assert.match(lib, /await collecte\(cat, trancheDe\(maintenant, GARDE_FIL_MS\)\)/);
  assert.match(lib, /GARDE_FIL_MS = 15 \* 60 \* 1000/);
  // La page et la route lisent ce fil-là.
  assert.match(sansCommentaires("src/app/dashboard/actualite/page.tsx"), /filActualites\("all"\)/);
  const route = sansCommentaires("src/app/api/community/news/route.ts");
  assert.match(route, /sansTexte\(await filActualites\(cat\)\)/);
  assert.doesNotMatch(route, /stale-while-revalidate=86400/, "le CDN ressert de nouveau un fil de la veille");
  assert.match(route, /"public, max-age=120, s-maxage=600, stale-while-revalidate=600"/, "le CDN garde le fil plus de vingt minutes");
});

test("le navigateur redemande une rubrique gardée depuis plus de dix minutes", () => {
  const c = sansCommentaires("src/components/community/CommunityFeed.tsx");
  assert.match(c, /const FRAICHEUR_MS = 10 \* 60 \* 1000;/);
  assert.match(c, /if \(!forcer && frais\(c\)\) return Promise\.resolve/);
  assert.match(c, /if \(deja && !forcer && frais\(c\)\) return;/, "une mémoire périmée n'est plus redemandée");
  assert.match(c, /if \(catCourante\.current === c\)/, "une réponse tardive écrase la rubrique affichée");
  // En panne, un fil de plus de trois heures n'est plus ressorti comme s'il était du jour.
  assert.match(c, /const SECOURS_MAX_MS = 3 \* 3600 \* 1000;/);
  assert.match(c, /return items\.length \? items : secours\(c\);/, "une panne réaffiche un fil périmé sans limite");
  assert.match(c, /\.catch\(\(\) => secours\(c\)\)/, "une panne réaffiche un fil périmé sans limite");
  // L'application laissée ouverte sur la page : au retour au premier plan, on redemande.
  assert.match(c, /document\.addEventListener\("visibilitychange", auRetour\)/, "une application rouverte garde le fil de l'avant-veille");
  assert.match(c, /document\.visibilityState === "visible" && !frais\(catCourante\.current\)\) load\(catCourante\.current\)/);
});

(async () => {
  // En panne, la dernière collecte RÉUSSIE est servie ; sans elle, l'échec remonte.
  const panne = async () => { throw new Error("aucun flux n'a répondu"); };
  const t0 = Date.UTC(2026, 11, 6, 9, 0);
  try {
    await assert.rejects(filActualites("ultra", t0, panne), /aucun flux/);
    const vus: number[] = [];
    const ok = async (_c: unknown, tranche: number) => { vus.push(tranche); return [art(1, "u-Trail", "fr")]; };
    assert.equal((await filActualites("ultra", t0, ok)).length, 1);
    assert.equal((await filActualites("ultra", t0 + 3600_000, panne))[0].source, "u-Trail", "la panne vide le fil malgré une collecte réussie");
    // Trois heures plus tard, ce n'est plus l'actu du jour : l'échec est dit, pas maquillé.
    await assert.rejects(filActualites("ultra", t0 + 4 * 3600_000, panne), /aucun flux/, "un secours de plus de trois heures est servi");
    // Une nouvelle tranche toutes les quinze minutes : 9 h 00 et 9 h 16 ne partagent pas la collecte.
    await filActualites("ultra", t0 + 16 * 60_000, ok);
    assert.notEqual(vus[0], vus[1]);
    passed++; console.log("  ✓ en panne, la dernière collecte réussie est servie, sinon l'échec remonte");
  } catch (e) { fails.push(`secours en panne — ${(e as Error).message}`); console.log("  ✗ secours en panne"); }

console.log(`\n${passed} test(s) passé(s), ${fails.length} échec(s)`);
if (fails.length) { for (const f of fails) console.log("  ✗ " + f); process.exit(1); }
})();
