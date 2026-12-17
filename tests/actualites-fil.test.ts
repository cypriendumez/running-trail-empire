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
import { equilibrerFil, filActualites as filActualitesBrut, MAX_PAR_SOURCE, sourcesDuFil, urlGoogleNews, type Item } from "../src/lib/news/actualites";
import { pertinentDansLaLangue, estLangueFil, REQUETES_LANGUE } from "../src/lib/news/langues";
import type { Lang } from "../src/lib/i18n/base";
import { REQUETES_FIL, horsCourseFil, PROMO_FIL } from "../src/lib/news/rubriques";

let passed = 0;
const fails: string[] = [];
function test(nom: string, fn: () => void) {
  try { fn(); passed++; console.log(`  ✓ ${nom}`); }
  catch (e) { fails.push(`${nom} — ${(e as Error).message}`); console.log(`  ✗ ${nom}`); }
}
const sansCommentaires = (f: string) => readFileSync(f, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");

const art = (n: number, source: string, langue: Lang, title = `Article ${source} ${n}`): Item =>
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
  const collecte = lib.match(/export async function collecterFil\(cat: Cat, lang: Lang = "fr"\)[\s\S]*?\n\}/)?.[0] ?? "";
  assert.match(collecte, /const \{ requetes, feeds \} = sourcesDuFil\(cat, lang\);\s*const \{ items: merged, repondus \} = await fusionnerCompte\(requetes, feeds, DELAI_TOTAL_MS, lang\);/, "le fil n'interroge plus ses sources");
  const fr = sourcesDuFil("all", "fr");
  for (const q of REQUETES_FIL.all ?? []) assert.ok(fr.requetes.includes(q), `le fil français n'interroge plus « ${q} »`);
  assert.match(collecte, /return equilibrerFil\(/, "le fil n'est plus équilibré");
  // Bornées dans le temps : sans `when:`, Google Actualités trie par pertinence, pas par date.
  for (const q of REQUETES_FIL.all ?? []) assert.match(q, /when:\d+d$/, q);
});

test("le fil est collecté pour sa tranche de quinze minutes", () => {
  const lib = sansCommentaires("src/lib/news/actualites.ts");
  assert.match(lib, /const filParTranche = unstable_cache\(async \(cat: Cat, lang: Lang, _tranche: number\) =>/);
  assert.match(lib, /await collecte\(cat, lang, trancheDe\(maintenant, GARDE_FIL_MS\)\)/);
  assert.match(lib, /GARDE_FIL_MS = 15 \* 60 \* 1000/);
  // La page et la route lisent ce fil-là.
  assert.match(sansCommentaires("src/app/dashboard/actualite/page.tsx"), /filActualitesDate\("all", lang\)/);
  const route = sansCommentaires("src/app/api/community/news/route.ts");
  assert.match(route, /sansTexte\(await filActualites\(cat, lang\)\)/);
  assert.doesNotMatch(route, /stale-while-revalidate=86400/, "le CDN ressert de nouveau un fil de la veille");
  assert.match(route, /"public, max-age=120, s-maxage=600, stale-while-revalidate=600"/, "le CDN garde le fil plus de vingt minutes");
});

test("le navigateur redemande une rubrique gardée depuis plus de dix minutes", () => {
  const c = sansCommentaires("src/components/community/CommunityFeed.tsx");
  assert.match(c, /const FRAICHEUR_MS = 10 \* 60 \* 1000;/);
  assert.match(c, /if \(!forcer && frais\(k\)\) return Promise\.resolve/);
  assert.match(c, /if \(deja && !forcer && frais\(k\)\) \{ setRafraichit\(false\); return; \}/, "une mémoire périmée n'est plus redemandée");
  assert.match(c, /if \(courante\.current === k\)/, "une réponse tardive écrase la rubrique affichée");
  // En panne, un fil de plus de 24 heures n'est plus ressorti comme s'il était du jour ;
  // en deçà, il reste à l'écran (même limite que le fil servi à l'ouverture, 16/12/2026).
  assert.match(c, /const SECOURS_MAX_MS = 24 \* 3600 \* 1000;/);
  assert.match(c, /return items\.length \? items : secours\(k\);/, "une panne réaffiche un fil périmé sans limite");
  assert.match(c, /\.catch\(\(\) => secours\(k\)\)/, "une panne réaffiche un fil périmé sans limite");
  // L'application laissée ouverte sur la page : au retour au premier plan, on redemande.
  assert.match(c, /document\.addEventListener\("visibilitychange", auRetour\)/, "une application rouverte garde le fil de l'avant-veille");
  assert.match(c, /document\.visibilityState !== "visible" \|\| frais\(courante\.current\)\) return;/);
});

// ─── Un fil par langue (06/12/2026) ───────────────────────────────────────────
// Défaut : en allemand, l'interface disait « Nachrichten » au-dessus de titres d'Ouest-France.

test("chaque langue interroge Google Actualités dans SON édition", () => {
  assert.match(urlGoogleNews("Marathon", "de"), /&hl=de&gl=DE&ceid=DE:de$/);
  assert.match(urlGoogleNews("maratón", "es"), /&hl=es&gl=ES&ceid=ES:es$/);
  assert.match(urlGoogleNews("maratona", "pt"), /&hl=pt-PT&gl=PT&ceid=PT:pt-150$/);
  assert.match(urlGoogleNews("marathon", "en"), /&hl=en-US&gl=US&ceid=US:en$/);
  // La lettre du lundi (appel sans langue) reste française.
  assert.match(urlGoogleNews("marathon"), /&hl=fr&gl=FR&ceid=FR:fr$/);
  // Et la collecte du fil demande bien l'édition de sa langue (site d'appel).
  const lib = sansCommentaires("src/lib/news/actualites.ts");
  assert.match(lib, /requetes\.map\(\(q\) => fetchFeed\(urlGoogleNews\(q, lang\)\)\.then\(\(x\) => parseRss\(x, undefined, undefined, lang\)\)\)/, "les requêtes du fil partent dans l'édition française");
});

test("le fil allemand, espagnol ou portugais ne contient aucune source française ni anglaise", () => {
  for (const lang of ["de", "es", "pt"] as const) {
    for (const cat of ["all", "running", "trail", "ultra", "marathon", "gear", "nutrition", "elite", "conseils"] as const) {
      const { requetes, feeds } = sourcesDuFil(cat, lang);
      assert.ok(requetes.length > 0, `${lang}/${cat} : aucune requête, rubrique vide`);
      assert.deepEqual(feeds.map((f): string => f.langue).filter((l) => l !== lang), [], `${lang}/${cat} : flux d'une autre langue`);
      for (const q of requetes) assert.match(q, /when:\d+d$/, `${lang}/${cat} : « ${q} » sans borne de date`);
    }
  }
  // L'anglais lit les médias anglophones déjà branchés, et eux seuls.
  const en = sourcesDuFil("all", "en");
  assert.ok(en.feeds.length > 0, "le fil anglais a perdu Runner's World, iRunFar…");
  assert.ok(en.feeds.every((f) => f.langue === "en"), "un flux français dans le fil anglais");
  assert.deepEqual(en.requetes, REQUETES_LANGUE.en.all);
  // Le français garde tous les flux du sujet (l'anglais y reste plafonné par equilibrerFil).
  assert.ok(sourcesDuFil("all", "fr").feeds.some((f) => f.langue === "en"));
});

test("hors du français, un titre de Google qui ne parle pas de course est écarté", () => {
  // Bruits réellement collectés le 06/12/2026.
  const bruit: [string, Lang][] = [
    ["Chuck Schumer not running for reelection", "en"],
    ["Saints run defense struggles again", "en"],
    ["Best power station to keep your home running this winter", "en"],
    ["Marathon Digital Aktie bricht ein", "de"],
    ["Silvestervorbereitungen laufen auf Hochtouren", "de"],
    ["Benfica vence set em maratona de voleibol", "pt"],
    ["Verstappen gana la carrera de Fórmula 1", "es"],
    // Relecture du 06/12 : mots de course au milieu d'autres mots.
    ["Lebenslauf schreiben: zehn Tipps", "de"],
    ["Spielverlauf Bayern gegen Dortmund", "de"],
    ["Wettlauf um Rohstoffe", "de"],
    ["Ultraderecha gana terreno en el Congreso", "es"],
    ["Corredor Mediterráneo: nuevos retrasos", "es"],
    ["Alimentos ultraprocesados y salud", "es"],
    ["Corredor ferroviário de alta velocidade", "pt"],
    ["Benfica na corrida pelo título", "pt"],
    ["Oakland Athletics move to Las Vegas", "en"],
    ["NBA: Memphis Grizzlies vence Portland Trail Blazers", "pt"],
    ["NBA - Memphis Grizzlies schlagen Portland Trail Blazers", "de"],
    ["Los Trail Blazers ganan en la NBA", "es"],
    ["Der Prozess läuft weiter", "de"],
    ["Das Weihnachtsgeschäft läuft gut an", "de"],
    ["Der Trail der Gefühle: Filmkritik", "de"],
    ["Hay que correr riesgos en la economía", "es"],
    // 17/12/2026, vus sur pacevo.fr en anglais (en tête du fil pour le premier).
    ["Marathon vs Coral Shores - Boys And Girls Varsity Soccer 12/17/2026 | Watch Live & On Demand", "en"],
    ["Bungie Announces Free Marathon Starter Edition", "en"],
    ["Marathon Is Officially Going Free-to-Play 1 Year After Release", "en"],
    ["Marathon: Everything New In The Symbiosis Update", "en"],
    ["Marathon Gets Free-To-Play \"Starter Edition\" in Bungie's Latest Attempt To Save Extraction Shooter", "en"],
    ["Predicting Which Runners Benefit From Belmont's Tapeta", "en"],
    ["2026 Business Awards Winners and Runners-Up", "en"],
  ];
  for (const [t, l] of bruit) assert.equal(pertinentDansLaLangue(t, l), false, `gardé à tort : ${t}`);
  const vrais: [string, Lang][] = [
    ["Valencia Marathon: Kenyan runners break course record", "en"],
    ["UTMB 2027 registration opens", "en"],
    ["Valencia-Marathon: Deutscher Rekord für Amanal Petros", "de"],
    ["Trailrunning-Weltmeisterschaft in Spanien", "de"],
    ["Maratón de Valencia: récord de España", "es"],
    ["Las mejores zapatillas de running de 2026", "es"],
    ["Maratona de Valência: português bate recorde nacional", "pt"],
    ["São Silvestre de Lisboa: inscrições abertas", "pt"],
    ["Eliud Kipchoge shares his marathon secrets", "en"],
    ["Hoka Clifton 10 review: a softer ride", "en"],
    ["Halbmarathon-Lauf in Berlin", "de"],
    ["Corredores populares toman Madrid", "es"],
    ["Corrida de rua junta 5 mil pessoas no Porto", "pt"],
    ["Maratona de Lisboa: carros cortados no centro", "pt"],
    ["Jakob Ingebrigtsen breaks 5000m record", "en"],
    ["Derby Half Marathon: record field of 3,000 runners", "en"],
    ["Kipchoge vs Bekele: the marathon rivalry revisited", "en"],
    ["Jogging im Winter: Tipps", "de"],
    ["Correr en invierno: consejos", "es"],
    ["Correr à noite: dicas de segurança", "pt"],
  ];
  for (const [t, l] of vrais) assert.equal(pertinentDansLaLangue(t, l), true, `écarté à tort : ${t}`);
  // Le français ne passe pas par ce filtre (ses requêtes sont déjà les siennes).
  assert.equal(pertinentDansLaLangue("Benfica vence set", "fr"), true);
});

test("le plafond porte sur les AUTRES langues que celle du fil", () => {
  const de = Array.from({ length: 30 }, (_, i) => art(i * 2, `Zeitung ${i % 10}`, "de"));
  const en = Array.from({ length: 30 }, (_, i) => art(i * 2 + 1, `Media ${i % 10}`, "en"));
  const out = equilibrerFil([...de, ...en], 48, "de");
  assert.equal(out.filter((it) => it.langue === "de").length, 30, "le fil allemand perd ses articles allemands");
  assert.ok(out.filter((it) => it.langue !== "de").length <= 15, "les autres langues ne sont plus plafonnées");
  // Le plafond se calcule sur la langue du fil : 40 allemands → 20 autres, pas 10.
  const de40 = Array.from({ length: 40 }, (_, i) => art(i * 2, `Zeitung ${i % 10}`, "de"));
  const en40 = Array.from({ length: 40 }, (_, i) => art(i * 2 + 1, `Media ${i % 10}`, "en"));
  assert.equal(equilibrerFil([...de40, ...en40], 80, "de").filter((it) => it.langue === "en").length, 20);
});

test("les promotions sont écartées dans chaque langue", () => {
  // Le fil français ne change pas : un contrat de sponsoring n'est pas une promotion.
  for (const t of ["Kipchoge signs deal on new shoe contract", "Hoka's deal of the century with UTMB", "Laufschuhe im Angebot"]) {
    assert.equal(equilibrerFil([art(1, "S", "en", t)], 48, "fr").length, 1, `le fil français perd : ${t}`);
  }
  assert.equal(equilibrerFil([art(1, "S", "en", "Kipchoge signs deal on new shoe contract")], 48, "en").length, 1, "un contrat pris pour une promotion");
  for (const t of ["Laufschuhe im Angebot bei Amazon", "Zapatillas Nike con descuento del 40%", "Sapatilhas Asics passam de 120€ para 80€"]) {
    assert.equal(equilibrerFil([art(1, "S", "de", t)], 48, "de").length, 0, `promotion gardée : ${t}`);
  }
});

test("la route, la page et le navigateur demandent le fil de LA langue de l'utilisateur", () => {
  assert.ok(estLangueFil("de") && estLangueFil("pt") && !estLangueFil("it") && !estLangueFil("__proto__") && !estLangueFil(undefined));
  const route = sansCommentaires("src/app/api/community/news/route.ts");
  assert.match(route, /const lang = estLangueFil\(demandeLangue\) \? demandeLangue : "fr";/, "une langue inconnue passe telle quelle");
  const page = sansCommentaires("src/app/dashboard/actualite/page.tsx");
  assert.match(page, /<CommunityFeed initial=\{initial\} initialAt=\{fil\?\.at\} langueInitiale=\{lang\} \/>/, "le fil du serveur est pris pour celui de n'importe quelle langue");
  const c = sansCommentaires("src/components/community/CommunityFeed.tsx");
  assert.match(c, /fetch\(`\/api\/community\/news\?cat=\$\{c\}&lang=\$\{l\}`\)/, "le navigateur ne dit plus la langue");
  assert.match(c, /const cleDe = \(c: Cat, l: Lang\): Cle => `\$\{l\}:\$\{c\}`;/, "la mémoire mêle les langues");
  assert.match(c, /\}, \[cat, lang\]\);/, "changer de langue ne recharge plus le fil");
  assert.match(c, /lireRubrique\(c, l, true\)\.then\(\(x\) => \{ if \(courante\.current === k\) \{ setItems\(x\)/, "une réponse tardive d'une autre langue écrase le fil affiché");
  // Rendu serveur : jamais la mémoire partagée entre requêtes, ni un fil d'une autre langue.
  assert.match(c, /initial\?\.length && langueInitiale === lang \? initial\s*: typeof window === "undefined" \? undefined : memoire\.get/, "le premier rendu lit la mémoire partagée du serveur");
  assert.match(page, /langueDuCompte\(sb, user\.id, async \(\) => "fr"\)/, "la page et le layout ne choisissent plus la langue de la même façon");
  // Le secours du serveur est rangé par langue : jamais le fil d'une autre langue en panne.
  assert.match(sansCommentaires("src/lib/news/actualites.ts"), /const cle = `\$\{lang\}:\$\{cat\}`;/);
});

(async () => {
  // En panne, la dernière collecte RÉUSSIE est servie ; sans elle, l'échec remonte.
  const panne = async () => { throw new Error("aucun flux n'a répondu"); };
  const t0 = Date.UTC(2026, 11, 6, 9, 0);
  // Le fil partagé (`filPartage`) est vide ici : on exerce la collecte de la tranche et le secours.
  const vide = async (): Promise<never> => { throw new Error("cache vide"); };
  const filActualites = (c: Parameters<typeof filActualitesBrut>[0], l: Lang, m: number, col: Parameters<typeof filActualitesBrut>[3]) => filActualitesBrut(c, l, m, col, vide);
  try {
    await assert.rejects(filActualites("ultra", "fr", t0, panne), /aucun flux/);
    const vus: number[] = [];
    const ok = async (_c: unknown, _l: unknown, tranche: number) => { vus.push(tranche); return [art(1, "u-Trail", "fr")]; };
    assert.equal((await filActualites("ultra", "fr", t0, ok)).length, 1);
    assert.equal((await filActualites("ultra", "fr", t0 + 3600_000, panne))[0].source, "u-Trail", "la panne vide le fil malgré une collecte réussie");
    // Vingt heures plus tard, le fil de la veille reste servi en panne (comme à l'ouverture de la page).
    assert.equal((await filActualites("ultra", "fr", t0 + 20 * 3600_000, panne))[0].source, "u-Trail", "en panne, un fil de 20 h disparaît alors qu'il est servi à l'ouverture");
    // Vingt-cinq heures plus tard, ce n'est plus l'actu du jour : l'échec est dit, pas maquillé.
    await assert.rejects(filActualites("ultra", "fr", t0 + 25 * 3600_000, panne), /aucun flux/, "un secours de plus de 24 heures est servi");
    // Une nouvelle tranche toutes les quinze minutes : 9 h 00 et 9 h 16 ne partagent pas la collecte.
    await filActualites("ultra", "fr", t0 + 16 * 60_000, ok);
    assert.notEqual(vus[0], vus[1]);
    // Le secours du français ne sert jamais le fil allemand.
    await assert.rejects(filActualites("ultra", "de", t0 + 3600_000, panne), /aucun flux/, "en panne, l'allemand reçoit le fil français");
    passed++; console.log("  ✓ en panne, la dernière collecte réussie est servie, sinon l'échec remonte");
  } catch (e) { fails.push(`secours en panne — ${(e as Error).message}`); console.log("  ✗ secours en panne"); }

console.log(`\n${passed} test(s) passé(s), ${fails.length} échec(s)`);
if (fails.length) { for (const f of fails) console.log("  ✗ " + f); process.exit(1); }
})();
