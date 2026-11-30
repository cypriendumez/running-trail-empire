/**
 * Courses reprises de Sas Depart (accord écrit du 30/11/2026, CC BY 4.0) : la mention et le lien
 * exigés par l'accord, et aucune adresse étrangère glissée dans la donnée.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { estSourceSasDepart, lienSasDepart, dateReleve } from "../src/lib/races/sasdepart";
import { C as T_COURSES } from "../src/app/courses/coursesI18n";

let passed = 0; const fails: string[] = [];
function test(nom: string, fn: () => void) { try { fn(); passed++; console.log(`  ✓ ${nom}`); } catch (e) { fails.push(`${nom} — ${(e as Error).message}`); console.log(`  ✗ ${nom}`); } }

test("le lien mène à la ligne du calendrier ou à la fiche chez Sas Depart", () => {
  assert.equal(lienSasDepart("sasdepart:calendrier/vosges-88/#course-trail-ajolais:28"), "https://sasdepart.fr/calendrier/vosges-88/#course-trail-ajolais");
  assert.equal(lienSasDepart("sasdepart:trail/la-cepienne/:12"), "https://sasdepart.fr/trail/la-cepienne/");
  assert.equal(lienSasDepart("sasdepart:calendrier/nord-59/#course-semi-de-lille:21.1"), "https://sasdepart.fr/calendrier/nord-59/#course-semi-de-lille");
});

test("aucune autre source, aucune adresse étrangère", () => {
  assert.equal(lienSasDepart("ikinoa:x:10"), null);
  assert.equal(lienSasDepart("sasdepart:/evil.com/x:10"), null);
  assert.equal(lienSasDepart("sasdepart:https://evil.com:10"), null);
  assert.equal(lienSasDepart("sasdepart:javascript:alert(1):10"), null);
  assert.equal(lienSasDepart(null), null);
  assert.equal(estSourceSasDepart("sasdepart:a:1"), true);
});

test("la date du relevé n'est jamais inventée", () => {
  assert.equal(dateReleve("2026-11-30"), "30/11/2026");
  assert.equal(dateReleve(null), null);
  assert.equal(dateReleve("hier"), null);
});

test("la fiche affiche la mention exigée, avec le lien, dans les 5 langues", () => {
  const src = readFileSync("src/app/courses/[slug]/page.tsx", "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
  assert.match(src, /source_date_maj/, "la date du relevé n'est pas lue");
  assert.match(src, /lienSasDepart\(\(c as \{ source_id\?: unknown \}\)\.source_id\)/);
  assert.match(src, /<a href=\{sasdepart\}[^>]*>Sas Depart<\/a>/, "le nom Sas Depart n'est pas un lien vers leur page");
  assert.match(src, /t\("sasdepart\.apres", \{ date: releveSas \}\)/);
  for (const lang of ["fr", "en", "de", "es", "pt"] as const) {
    const d = (T_COURSES as Record<string, Record<string, string>>)[lang];
    assert.ok(d["sasdepart.avant"] && /CC BY 4\.0/.test(d["sasdepart.apres"]) && d["sasdepart.apres"].includes("{date}"), `mention incomplète en ${lang}`);
  }
  assert.match((T_COURSES as Record<string, Record<string, string>>).fr["sasdepart.apres"], /Le site de l'organisateur fait foi/);
});

test("l'application aussi : la route de détail calcule la mention, le panneau l'affiche avec le lien", () => {
  const sans = (f: string) => readFileSync(f, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
  const route = sans("src/app/api/races/detail/route.ts");
  assert.match(route, /source_id, source_date_maj"/, "la route ne lit pas la source");
  assert.match(route, /mention_sasdepart: \{ lien, releve \}/, "la route ne renvoie pas la mention");
  const hub = sans("src/components/races/RacesHub.tsx");
  assert.match(hub, /<a href=\{m\.lien\}[^>]*>Sas Depart<\/a>/, "le panneau n'affiche pas le lien Sas Depart");
  assert.match(hub, /fillR\(d\["sasdepart\.apres"\], \{ date: m\.releve \}\)/);
  const { RX } = require("../src/components/races/racesI18n") as { RX: Record<string, Record<string, string>> };
  for (const l of ["fr", "en", "de", "es", "pt"]) assert.ok(RX[l]["sasdepart.avant"] && /CC BY 4\.0/.test(RX[l]["sasdepart.apres"]), `mention appli incomplète en ${l}`);
});

console.log(`\n${passed} test(s) passé(s), ${fails.length} échec(s)`);
for (const f of fails) console.log(`  ✗ ${f}`);
if (fails.length) process.exit(1);
