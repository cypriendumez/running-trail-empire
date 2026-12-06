/**
 * Courses reprises de Top Chrono (accord écrit du 06/12/2026) : la mention « Source : Top Chrono » et le
 * lien promis, aucune adresse étrangère glissée dans la donnée, et un relevé sans erreur de course,
 * de distance, de sport, de date ni de lieu (chaque valeur vérifiée contre la page et le règlement).
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { estSourceTopChrono, lienTopChrono } from "../src/lib/races/topchrono";
import { COURSES_TOPCHRONO, COMMUNES, ligneRace } from "../scripts/topchrono-courses";
import { correctedRaceType } from "../src/lib/raceType";
import { C as T_COURSES } from "../src/app/courses/coursesI18n";
import { RX } from "../src/components/races/racesI18n";

let passed = 0; const fails: string[] = [];
function test(nom: string, fn: () => void) { try { fn(); passed++; console.log(`  ✓ ${nom}`); } catch (e) { fails.push(`${nom} — ${(e as Error).message}`); console.log(`  ✗ ${nom}`); } }

test("le lien mène à la page de l'événement chez Top Chrono", () => {
  assert.equal(lienTopChrono("topchrono:les-foulees-du-verval-2026:10"), "https://www.topchrono.run/evenements/les-foulees-du-verval-2026/");
  assert.equal(lienTopChrono("topchrono:le-raid-des-dalons-2026:13"), "https://www.topchrono.run/evenements/le-raid-des-dalons-2026/");
  assert.equal(lienTopChrono("topchrono:la-boucle-infernale-2027:6.5"), "https://www.topchrono.run/evenements/la-boucle-infernale-2027/");
  assert.equal(estSourceTopChrono("topchrono:a:1"), true);
  assert.equal(estSourceTopChrono("sasdepart:a:1"), false);
});

test("plantage : aucune valeur piégée ne devient un lien ni ne fait tomber la fonction", () => {
  const pieges: unknown[] = [
    null, undefined, 0, 42, NaN, true, {}, [], ["topchrono:x:1"], Symbol("x"), () => "topchrono:x:1",
    "", ":", "topchrono:", "topchrono::", "topchrono::10", "topchrono:x", "TOPCHRONO:x:1", " topchrono:x:1",
    "sasdepart:calendrier/x:10", "ikinoa:x:10",
    "topchrono:javascript:alert(1):10", "topchrono:https://evil.com:10", "topchrono://evil.com:10",
    "topchrono:../../wp-admin:10", "topchrono:a/b:10", "topchrono:a?x=1:10", "topchrono:a#b:10",
    "topchrono:a b:10", "topchrono:A-Majuscule:10", "topchrono:-debut:10", "topchrono:fin-:10", "topchrono:double--tiret:10",
    "topchrono:é-accent:10", "topchrono:a%2Fb:10", "topchrono:a\nb:10", "topchrono:<script>:10",
    `topchrono:${"a".repeat(121)}:10`,
  ];
  for (const p of pieges) {
    let r: string | null = "pas appelé";
    assert.doesNotThrow(() => { r = lienTopChrono(p); }, `plante sur ${String(typeof p === "symbol" ? "symbole" : p)}`);
    assert.equal(r, null, `lien fabriqué depuis ${JSON.stringify(typeof p === "string" ? p : typeof p)}`);
  }
  // Tout lien produit reste sur topchrono.run, sous /evenements/.
  for (const c of COURSES_TOPCHRONO) {
    const u = new URL(lienTopChrono(`topchrono:${c.page}:${c.km}`)!);
    assert.equal(u.protocol, "https:"); assert.equal(u.hostname, "www.topchrono.run");
    assert.match(u.pathname, /^\/evenements\/[a-z0-9-]+\/$/);
  }
});

test("le relevé : les sept épreuves attendues, ni plus ni moins, et aucun vélo ni doublon", () => {
  assert.deepEqual(COURSES_TOPCHRONO.map((c) => `${c.date} ${c.km}`), [
    "2026-12-12 16", "2026-12-12 10", "2026-12-18 13", "2026-12-19 25", "2026-12-20 22", "2026-12-19 10", "2027-04-24 6",
  ]);
  for (const c of COURSES_TOPCHRONO) assert.doesNotMatch(`${c.nom} ${c.page}`, /vtt|cyclo|v[ée]lo|marche|relai/i, `${c.nom} n'est pas une course à pied à préparer`);
  const ids = COURSES_TOPCHRONO.map((c) => `topchrono:${c.page}:${c.km}`);
  assert.equal(new Set(ids).size, ids.length, "deux lignes auraient le même source_id");
});

test("chaque valeur relevée est celle de la page ou du règlement", () => {
  const par = (page: string, date: string) => COURSES_TOPCHRONO.find((c) => c.page === page && c.date === date)!;
  const sm = par("trail-urbain-de-sainte-marie-2026", "2026-12-12");
  assert.deepEqual([sm.km, sm.heure, sm.ville, sm.edition], [16, "18:30", "Sainte-Marie", 1]); // règlement art. 2 et 8
  const sl = par("foulees-nocturnes-de-saint-louis-2026", "2026-12-12");
  assert.deepEqual([sl.km, sl.heure, sl.type, sl.edition], [10, "20:00", "road_10k", 4]);   // la course, pas la marche (19 h 30)
  assert.deepEqual(["2026-12-18", "2026-12-19", "2026-12-20"].map((d) => par("le-raid-des-dalons-2026", d)).map((c) => [c.km, c.heure, c.ville]),
    [[13, "18:00", "L'Étang-Salé"], [25, "09:00", "Le Tampon"], [22, "09:00", "Saint-Louis"]]); // règlement « seul valable »
  const v = par("les-foulees-du-verval-2026", "2026-12-19");
  assert.deepEqual([v.km, v.heure, v.ville], [10, "06:30", "Saint-Louis"]);
  const b = par("la-boucle-infernale-2027", "2027-04-24");
  assert.deepEqual([b.km, b.dPlus, b.heure, b.edition], [6, 165, "07:00", 5]); // une boucle, comme les autres backyards
  // Organisateurs tels qu'écrits par la page ou le règlement, jamais développés ni devinés.
  assert.deepEqual(COURSES_TOPCHRONO.map((c) => c.organisateur),
    ["Team Omnitrail 974", "Team La Rivière", "CASL", "CASL", "CASL", "Team La Rivière", "Ouest Trail Réunion"]);
});

test("aucune donnée inventée : dénivelé seulement s'il est écrit, dates réelles, heures lisibles", () => {
  for (const c of COURSES_TOPCHRONO) {
    if (c.page !== "la-boucle-infernale-2027") assert.equal(c.dPlus, null, `${c.nom} : dénivelé non publié, il doit rester vide`);
    const d = new Date(`${c.date}T12:00:00Z`);
    assert.ok(!Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === c.date, `${c.nom} : date invalide`);
    assert.ok(c.date >= "2026-12-06" && c.date < "2099-01-01", `${c.nom} : date hors du relevé`);
    assert.ok(c.heure === null || /^([01]\d|2[0-3]):[0-5]\d$/.test(c.heure), `${c.nom} : heure illisible`);
    assert.ok(c.km > 0 && c.km < 200, `${c.nom} : distance absurde`);
    assert.equal(correctedRaceType(c.km, c.type, c.nom), c.type, `${c.nom} : catégorie ${c.type} incohérente avec ${c.km} km`);
  }
});

test("lieux : chaque commune existe, à La Réunion, sans pin au hasard", () => {
  for (const c of COURSES_TOPCHRONO) {
    const g = COMMUNES[c.ville];
    assert.ok(g, `${c.ville} sans coordonnées`);
    assert.ok(g.lat > -21.40 && g.lat < -20.85 && g.lon > 55.20 && g.lon < 55.85, `${c.ville} hors de La Réunion`);
  }
  assert.throws(() => ligneRace({ ...COURSES_TOPCHRONO[0], ville: "Atlantide" }, "2026-12-06", "x"), /sans coordonnées/);
});

test("la ligne écrite en base porte la source, le lien d'inscription et rien d'inventé", () => {
  for (const c of COURSES_TOPCHRONO) {
    const l = ligneRace(c, "2026-12-06", "2026-12-06T21:00:00.000Z");
    assert.equal(lienTopChrono(l.source_id), `https://www.topchrono.run/evenements/${c.page}/`);
    assert.equal(l.registration_url, l.inscription_url);
    assert.equal(l.registration_url, lienTopChrono(l.source_id));
    assert.deepEqual([l.department, l.region, l.source_createur, l.date_confirmee], ["La Réunion", "la-reunion", "Top Chrono", true]);
    assert.ok(!("description" in l), "jamais leurs textes");
    assert.ok(!("time_limits" in l) && !("difficulty" in l), "jamais de barrière ni de difficulté supposées");
  }
});

const sans = (f: string) => readFileSync(f, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");

test("la fiche publique affiche « Source : Top Chrono » avec le lien, dans les 5 langues", () => {
  const src = sans("src/app/courses/[slug]/page.tsx");
  assert.match(src, /lienTopChrono\(\(c as \{ source_id\?: unknown \}\)\.source_id\)/);
  assert.match(src, /t\("topchrono\.source"\)\}\{" "\}\s*<a href=\{topchrono\}[^>]*>Top Chrono<\/a>/, "le nom Top Chrono n'est pas un lien vers leur page");
  const attendu: Record<string, string> = { fr: "Source :", en: "Source:", de: "Quelle:", es: "Fuente:", pt: "Fonte:" };
  for (const l of Object.keys(attendu)) {
    assert.equal((T_COURSES as Record<string, Record<string, string>>)[l]["topchrono.source"], attendu[l], `fiche : mention absente en ${l}`);
    assert.equal(RX[l]["topchrono.source"], attendu[l], `appli : mention absente en ${l}`);
  }
});

test("l'application aussi : la route de détail calcule la mention, le panneau l'affiche avec le lien", () => {
  const route = sans("src/app/api/races/detail/route.ts");
  assert.match(route, /source_id, source_date_maj"/, "la route ne lit pas la source");
  assert.match(route, /const topchrono = lienTopChrono\(src\.source_id\)/);
  assert.match(route, /mention_topchrono: \{ lien: topchrono \}/, "la route ne renvoie pas la mention");
  assert.match(route, /mention_sasdepart: \{ lien, releve \}/, "la mention Sas Depart a disparu");
  const hub = sans("src/components/races/RacesHub.tsx");
  assert.match(hub, /mention_topchrono/);
  assert.match(hub, /\{d\["topchrono\.source"\]\}\{" "\}\s*<a href=\{m\.lien\}[^>]*>Top Chrono<\/a>/, "le panneau n'affiche pas le lien Top Chrono");
});

console.log(`\n${passed} test(s) passé(s), ${fails.length} échec(s)`);
for (const f of fails) console.log(`  ✗ ${f}`);
if (fails.length) process.exit(1);
