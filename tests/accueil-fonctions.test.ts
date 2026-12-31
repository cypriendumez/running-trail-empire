/**
 * LA SECTION « CE QUE FAIT PACEVO » DE L'ACCUEIL (25/12/2026).
 *
 * Elle promettait : une voix qui annonce le chrono projeté (elle ne le dit jamais), un palier
 * « Élite » (les ligues vont de Bronze à Diamant), des segments « détectés automatiquement »
 * (aucun code n'appelle la détection), « 10 min » en guise de rapidité (c'est un écart MINIMUM
 * entre deux calculs), et l'envoi à la montre sans dire qu'il est payant après l'essai.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { LANDING } from "../src/components/landing/landingI18n";
import { CHIFFRES } from "../src/lib/brand/stats";
import { peut } from "../src/lib/billing/access";
import { REPLAN_MIN_INTERVAL_MS } from "../src/lib/intervals/syncAndCoach";
import { getCoursContent } from "../src/data/cours";
import { SEUIL_DOULEUR_DECLAREE } from "../src/lib/health/seuilDouleur";
import { ARTICLES } from "../src/app/blog/articles";

let passed = 0; const fails: string[] = [];
function test(nom: string, fn: () => void) {
  try { fn(); passed++; console.log(`  OK ${nom}`); }
  catch (e) { fails.push(`${nom} — ${(e as Error).message}`); console.log(`  ✗ ${nom}`); }
}
const nu = (f: string) => readFileSync(f, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
const page = nu("src/app/(accueil)/page.tsx");
const listeReperes = (nom: string) => {
  const bloc = page.match(new RegExp(`const ${nom} = \\[([\\s\\S]*?)\\] as const;`))?.[1] ?? "";
  return [...bloc.matchAll(/cle: "(\w+)", acces: "(\w+)"/g)].map((m) => ({ cle: m[1], acces: m[2] }));
};
const piliers = listeReperes("PILIERS"), lignes = listeReperes("LIGNES");
const langues = Object.entries(LANDING);

test("autant de textes que de repères gratuit / abonnement, dans les 5 langues", () => {
  assert.equal(langues.length, 5);
  assert.equal(piliers.length, 3); assert.equal(lignes.length, 6);
  for (const [l, d] of langues) {
    assert.equal(d.features.pillars.length, piliers.length, l);
    assert.equal(d.features.items.length, lignes.length, l);
  }
});

test("chaque repère dit la formule que le code exige vraiment", () => {
  // La capacité que chaque repère engage (`lib/billing/access`) : relevé en relecture, le pack jour J
  // s'annonçait « Avec l'abonnement » alors que Starter ne l'a pas.
  const CAPACITE = { replanification: "plan_objectif", montre: "plan", jourJ: "jour_j", analyse: "ia", douleur: "lecture", voix: "lecture", courses: "lecture", parcours: "lecture", cours: "lecture" } as const;
  const tous = [...piliers, ...lignes];
  assert.deepEqual(tous.map((x) => x.cle), Object.keys(CAPACITE));
  for (const { cle, acces } of tous) {
    const c = CAPACITE[cle as keyof typeof CAPACITE];
    const attendu = peut("gratuit", c) ? "gratuit" : peut("starter", c) ? "abonnement" : "premium";
    assert.equal(acces, attendu, `${cle} : annoncé « ${acces} », le code dit « ${attendu} »`);
    assert.ok(peut("premium", c) && peut("essai", c), `${cle} : la note promet que l'essai l'ouvre`);
  }
  assert.match(page, /\{L\.features\[acces\]\}/);
  assert.match(page, /f\.acces !== "gratuit" && <p[^>]*>\{L\.features\[f\.acces\]\}/);
  // L'ordre des textes suit celui des repères : la marque de montre est sur la carte « montre », etc.
  for (const [l, d] of langues) {
    assert.match(d.features.pillars[1].desc, /Garmin/, `${l} : la carte 2 n'est plus celle de la montre`);
    assert.match(d.features.pillars[2].desc, /trail/i, `${l} : la carte 3 n'est plus celle du jour J`);
    assert.match(d.features.items[0].desc, /\b(IA|AI|KI)\b/, `${l} : la ligne 1 n'est plus l'analyse`);
  }
});

test("les marques qui reçoivent la séance sont celles de la bande des montres", () => {
  const sync = page.slice(page.indexOf("const SYNC:"), page.indexOf("export default function LandingPage"));
  const m = [...sync.matchAll(/\{\s*nom:\s*"([^"]+)"([^}]*)\}/g)];
  const recoivent = m.filter((x) => /pousse: true/.test(x[2]) && !/appli: true/.test(x[2])).map((x) => x[1]);
  const autres = m.map((x) => x[1]).filter((n) => !recoivent.includes(n));
  assert.ok(recoivent.length >= 6 && autres.includes("Polar"), "prémisse : la bande des montres ne se lit plus");
  for (const [l, d] of langues) {
    for (const n of recoivent) assert.ok(d.features.pillars[1].desc.includes(n), `${l} : ${n} manque`);
    for (const n of autres) assert.ok(!d.features.pillars[1].desc.includes(n), `${l} : ${n} ne reçoit pas la séance directement`);
  }
});

test("les nombres viennent des compteurs, et celui des chapitres est juste", () => {
  for (const [l, d] of langues) {
    const t = d.features;
    assert.match(t.items[3].desc, /\{courses\}/, l); assert.match(t.items[4].desc, /\{parcours\}/, l); assert.match(t.items[5].desc, /\{chapitres\}/, l);
    assert.doesNotMatch(t.coursesSansCompte, /\d|\{/, `${l} : la phrase sans compte annonce un nombre`);
    assert.match(t.note, /\{n\}/, l);
    assert.equal(getCoursContent(l as "fr").chapters.length, Number(CHIFFRES.chapitres), `${l} : nombre de chapitres`);
    assert.match(t.items[1].desc, new RegExp(`\\b${SEUIL_DOULEUR_DECLAREE}\\b`), `${l} : le seuil de douleur affiché n'est plus celui du code`);
  }
  assert.match(page, /courses != null \? f\.desc\.replace\("\{courses\}"/);
});

test("aucune des promesses retirées ne revient", () => {
  const retirees = /chrono projet|projected finish|hochrechnung|crono proyectado|tempo projetado|[ée]lite|segment|banister|CTL|TSB|ratio|rácio|bless|injur|verletz|lesi[oó]n|les[aã]o|10 min|—/i;
  for (const [l, d] of langues) {
    const t = d.features;
    const visible = [t.title, t.subtitle, t.note, t.coursesSansCompte, ...t.pillars, ...t.items].map((x) => typeof x === "string" ? x : `${x.title} ${x.desc}`).join("\n");
    assert.doesNotMatch(visible, retirees, l);
  }
});

test("l'accueil ne dit plus que la séance est recalculée « à chaque synchronisation »", () => {
  // Prémisses : un écart minimum sépare deux calculs, et un passage de nuit refait le plan de chacun.
  assert.ok(REPLAN_MIN_INTERVAL_MS > 0);
  assert.ok((JSON.parse(readFileSync("vercel.json", "utf8")) as { crons: { path: string }[] }).crons.some((c) => c.path === "/api/cron/auto-coach"), "plus de passage de nuit : « chaque nuit » devient faux");
  const synchro = /chaque synchro|every sync|each sync|jede[rmn] Synchron|cada sincroni/i, nuit = /chaque nuit|toutes les nuits|every night|jede Nacht|cada noche|todas as noites/i;
  for (const [l, d] of langues) { assert.doesNotMatch(d.hero.subtitle, synchro, l); assert.doesNotMatch(d.hero.subtitleShort, synchro, l); assert.match(d.hero.subtitleShort, nuit, l); }
  assert.doesNotMatch(nu("src/lib/i18n/metaPubliques.ts"), synchro);
  for (const f of ["src/lib/brand/entite.ts", "src/components/layout/chromeI18n.ts", "src/data/helpKb.ts", "public/manifest.json"]) { const c = nu(f); assert.doesNotMatch(c, synchro, f); assert.match(c, nuit, f); }
});

test("blog et courses : ni « à chaque synchronisation », ni un envoi sur la montre promis sans Premium", () => {
  const synchro = /(chaque|every|each|cada|jede[rmn]?) s[iy]n[ck]/i, nuit = /chaque nuit|every night|jede Nacht|cada noche|todas as noites/;
  for (const f of ["articles.ts", "articlesI18n.ts", "blogI18n.ts"]) assert.doesNotMatch(nu(`src/app/blog/${f}`), synchro, f);
  const premium = (JSON.stringify(ARTICLES).match(/Avec Premium, Pacevo les relit chaque nuit/g) ?? []).length; assert.equal(premium, 1, "l'article ne dit plus que la lecture de la VFC est dans Premium");
  assert.equal(nu("src/app/blog/articlesI18n.ts").split("\n").filter((l) => /intervals\.icu/.test(l) && /Premium/.test(l) && nuit.test(l)).length, 4, "une langue de l'article ne le dit pas");
  assert.ok(peut("premium", "plan") && !peut("gratuit", "plan"));
  const textes = [...nu("src/app/courses/coursesI18n.ts").matchAll(/"prep\.texte": "([^"]*)"/g)].map((m) => m[1]);
  assert.equal(textes.length, 5);
  for (const t of textes) { const p = t.indexOf("Premium"), m = t.search(/montre|watch|Uhr|reloj|relógio/); assert.ok(p > 0 && m > p, t); }
});

test("article « quelle application » : envoi sur la montre dit Premium, marques de l'accueil, liaisons directes citées", () => {
  const lignes = [...nu("src/app/blog/articles.ts").split("\n"), ...nu("src/app/blog/articlesI18n.ts").split("\n")];
  const envoi = lignes.filter((l) => /Garmin, COROS/.test(l) && /Huawei/.test(l)), compte = lignes.filter((l) => /Garmin (et|and|und|y|e) Polar/.test(l) && /intervals\.icu/.test(l));
  assert.equal(envoi.length, 5); assert.equal(compte.length, 5);
  // Reliée en direct, une montre n'envoie aucune trace (l'import les écarte), et Garmin en direct coupe l'IA.
  assert.match(nu("src/lib/intervals/tracks.ts"), /"polar:%"\)\.not\("external_id", "like", "garmin:%"/);
  assert.match(nu("src/lib/auth/consentement.ts"), /if \(recoitGarminDirect\(appMetadata\)[^)]*\)?[^\n]*return false/);
  for (const l of compte) {
    // Garmin en direct envoie aussi sommeil et VFC : jamais « n'envoie que les séances ».
    assert.doesNotMatch(l, /n'envoie que|only sends|sendet deine Uhr nur|solo envía|só envia/, l); assert.equal(l.match(/intervals\.icu/g)?.length, 2, `la solution (passer par intervals.icu) manque : ${l}`);
    assert.match(l, /GPS/, l); assert.match(l, /\b(IA|AI|KI)\b/, l);
    // Hammerhead se relie aussi en direct (31/12/2026), pour le vélo seulement.
    assert.match(l, /Hammerhead[^.]*(vélo|rides|Radfahrten|bici)[^.]* 30 [^.]*GPS/, l);
    // Il reprend 30 jours (`JOURS_LUS`) : « rien d'avant la liaison » ne vaut que pour Garmin et Polar.
    assert.match(l, /(Garmin ou Polar en direct|Garmin or Polar connected directly|Garmin oder Polar direkt|Garmin o Polar conectados|Garmin ou o Polar ligados)/, l); }
  assert.match(nu("src/lib/hammerhead/synchro.ts"), /JOURS_LUS = 30\b/);
  for (const l of envoi) {
    assert.match(l, /Apple Watch[^.]*Intervals Companion/, l); assert.match(l, /intervals\.icu/, "la trace GPS n'arrive que par intervals.icu");
    assert.ok(l.indexOf("Premium") > 0 && l.indexOf("Premium") < l.indexOf("Garmin"), l);
    for (const marque of ["Garmin", "COROS", "Suunto", "Wahoo", "Amazfit", "Huawei"]) { assert.ok(l.includes(marque), l); assert.ok(LANDING.fr.features.pillars[1].desc.includes(marque), `${marque} n'est plus annoncée sur l'accueil`); }
  }
});

test("blog : la voix du Ghost Runner n'annonce pas le temps d'arrivée", () => {
  // Prémisse : la voix ne lit aucune phrase portant l'estimation d'arrivée.
  const ghost = nu("src/components/ghost-runner/GhostRunner.tsx");
  assert.doesNotMatch(ghost, /speak\([^;]*(predictedFinish|lv\.eta)/, "la voix dit désormais l'arrivée estimée : l'accueil et l'article peuvent le dire");
  assert.match(JSON.stringify(ARTICLES.find((x) => x.cle === "p6")!.blocs), /la voix ne le dit pas/);
  const faux = /annonce trois choses|announces three things|nennt eine Stimme drei Dinge|anuncia tres cosas|anuncia três coisas|projet[ée]s? annonc|projected finish announced|Hochrechnung — jeden|crono previsto anunciados|tempo previsto anunciados/;
  for (const f of ["articles.ts", "articlesI18n.ts", "blogI18n.ts"]) assert.doesNotMatch(readFileSync(`src/app/blog/${f}`, "utf8"), faux, f);
});

console.log(`\n${passed} test(s) de la section « Ce que fait Pacevo » passé(s), ${fails.length} échec(s)`);
if (fails.length) { for (const f of fails) console.log("  ✗ " + f); process.exit(1); }
