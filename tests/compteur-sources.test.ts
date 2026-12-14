/**
 * Compteur par source de course (bilan promis à Top Chrono, migration 055) : vues des fiches et
 * clics sortants, SANS donnée personnelle. La route de sortie ne redirige que vers l'adresse lue
 * en base (pas de redirection ouverte), refuse une course inconnue, ne compte pas les robots, et
 * un comptage manqué n'empêche jamais la redirection mais finit dans `error_logs`.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { traiterSortie, destinationSortie, type LigneCourseSortie } from "../src/lib/races/sortieCourse";
import { agregerParMois, sourceSuivie, sourceDuLien, sourceDeLaCourse, lienSortie, SOURCES_SUIVIES, CLE_SOURCE } from "../src/lib/races/sourcesSuivies";
import { estAdresseChronometrage } from "../src/lib/races/chronometrageLien";
import { compterSource } from "../src/lib/races/compteurSources";

let passed = 0; const fails: string[] = [];
async function test(nom: string, fn: () => void | Promise<void>) {
  try { await fn(); passed++; console.log(`  ✓ ${nom}`); } catch (e) { fails.push(`${nom} — ${(e as Error).message}`); console.log(`  ✗ ${nom}`); }
}
const sans = (f: string) => readFileSync(f, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");

const ID_TC = "1b2c3d4e-0000-4000-8000-000000000001";
const ID_AUTRE = "1b2c3d4e-0000-4000-8000-000000000002";
const BASE: Record<string, LigneCourseSortie> = {
  [ID_TC]: {
    id: ID_TC, name: "Les Foulées du Verval", city: "Saint-Denis",
    registration_url: "https://www.topchrono.run/evenements/les-foulees-du-verval-2026/",
    inscription_url: "https://www.topchrono.run/evenements/les-foulees-du-verval-2026/",
    source_id: "topchrono:les-foulees-du-verval-2026:10",
  },
  [ID_AUTRE]: { id: ID_AUTRE, name: "Trail X", city: "Y", registration_url: "https://www.finishers.com/course/trail-x", source_id: "dt:abc" },
};
const NAVIGATEUR = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1";
const entetes = (h: Record<string, string>) => ({ get: (n: string) => h[n.toLowerCase()] ?? null });

function deps(opts: { compterLeve?: boolean; editeur?: boolean } = {}) {
  const comptes: Array<[string, string]> = [];
  const lus: string[] = [];
  return {
    comptes, lus,
    d: {
      lireCourse: async (id: string) => { lus.push(id); return BASE[id] ?? null; },
      compter: async (source: string, raceId: string) => {
        if (opts.compterLeve) throw new Error("base indisponible");
        comptes.push([source, raceId]);
      },
      estEditeur: async () => !!opts.editeur,
    },
  };
}
const q = (s: string) => new URLSearchParams(s);
const h = entetes({ "user-agent": NAVIGATEUR, host: "pacevo.fr" });

(async () => {
  await test("une course inconnue : 404, rien n'est compté ni redirigé", async () => {
    const x = deps();
    const r = await traiterSortie(q(`race=${"9".repeat(8)}-0000-4000-8000-000000000009&lien=inscription`), h, x.d);
    assert.equal(r.statut, 404);
    assert.deepEqual(x.comptes, []);
  });

  await test("un identifiant qui n'est pas un UUID (adresse, injection) : 400 avant toute lecture", async () => {
    for (const race of ["https://evil.example", "", "abc", `${ID_TC}' or 1=1`, `${ID_TC}x`]) {
      const x = deps();
      const r = await traiterSortie(q(`race=${encodeURIComponent(race)}`), h, x.d);
      assert.equal(r.statut, 400, `« ${race} » accepté`);
      assert.deepEqual(x.lus, [], "la base est lue pour un identifiant invalide");
    }
    const x = deps();
    assert.equal((await traiterSortie(q(`race=${ID_TC}&lien=https://evil.example`), h, x.d)).statut, 400, "type de lien libre accepté");
  });

  await test("pas de redirection ouverte : seule l'adresse EN BASE sert de destination", async () => {
    const x = deps();
    const r = await traiterSortie(q(`race=${ID_TC}&lien=inscription&url=${encodeURIComponent("https://evil.example/phish")}&destination=https://evil.example`), h, x.d);
    assert.equal(r.statut, 302);
    assert.equal(r.statut === 302 && r.destination, "https://www.topchrono.run/evenements/les-foulees-du-verval-2026/");
    const s = await traiterSortie(q(`race=${ID_TC}&lien=source`), h, deps().d);
    assert.equal(s.statut === 302 && s.destination, "https://www.topchrono.run/evenements/les-foulees-du-verval-2026/");
    // Une adresse piégée EN BASE ne devient pas une destination non plus.
    assert.equal(destinationSortie({ id: ID_TC, registration_url: "javascript:alert(1)" }, "inscription"), null);
    assert.equal(destinationSortie({ id: ID_TC, inscription_url: "//evil.example" }, "inscription"), null);
    // Et le code de la route ne lit aucun autre paramètre que `race` et `lien`.
    const lib = sans("src/lib/races/sortieCourse.ts");
    const lus = [...lib.matchAll(/params\.get\("([a-z]+)"\)/g)].map((m) => m[1]).sort();
    assert.deepEqual(lus, ["lien", "race"]);
    const route = sans("src/app/api/courses/sortie/route.ts");
    assert.match(route, /NextResponse\.redirect\(r\.destination, \{ status: 302/);
    assert.ok(!/searchParams\.get\(/.test(route), "la route lit elle-même un paramètre");
  });

  await test("le clic d'un visiteur vers une source partenaire est compté (source, course)", async () => {
    const x = deps();
    const r = await traiterSortie(q(`race=${ID_TC}`), h, x.d);
    assert.equal(r.statut, 302);
    assert.deepEqual(x.comptes, [["topchrono", ID_TC]]);
  });

  await test("robots, éditeur, développement local et source non partenaire : redirigés mais pas comptés", async () => {
    for (const ua of ["Googlebot/2.1 (+http://www.google.com/bot.html)", "curl/8.4.0", "", "facebookexternalhit/1.1"]) {
      const x = deps();
      const r = await traiterSortie(q(`race=${ID_TC}`), entetes({ "user-agent": ua, host: "pacevo.fr" }), x.d);
      assert.equal(r.statut, 302, `robot « ${ua} » non redirigé`);
      assert.deepEqual(x.comptes, [], `robot « ${ua} » compté`);
    }
    const ed = deps({ editeur: true });
    await traiterSortie(q(`race=${ID_TC}`), h, ed.d);
    assert.deepEqual(ed.comptes, [], "l'éditeur se compte lui-même");
    const loc = deps();
    await traiterSortie(q(`race=${ID_TC}`), entetes({ "user-agent": NAVIGATEUR, host: "localhost:3000" }), loc.d);
    assert.deepEqual(loc.comptes, [], "le développement local est compté");
    const autre = deps();
    const r = await traiterSortie(q(`race=${ID_AUTRE}`), h, autre.d);
    assert.equal(r.statut === 302 && r.destination, "https://www.finishers.com/course/trail-x");
    assert.deepEqual(autre.comptes, [], "une source non partenaire est comptée");
  });

  await test("un comptage qui échoue n'empêche JAMAIS la redirection", async () => {
    const r = await traiterSortie(q(`race=${ID_TC}`), h, deps({ compterLeve: true }).d);
    assert.equal(r.statut, 302);
  });

  await test("un échec d'incrément est journalisé dans error_logs, sans donnée personnelle", async () => {
    const journal: unknown[] = [];
    const appels: unknown[] = [];
    const chaine: Record<string, unknown> = {};
    for (const m of ["select", "eq", "gte", "limit", "is"]) chaine[m] = () => chaine;
    chaine.then = (ok: (v: unknown) => void) => ok({ data: [], error: null });
    const faux = {
      rpc: async (nom: string, args: unknown) => { appels.push([nom, args]); return { data: null, error: { message: "relation \"race_source_stats\" does not exist", code: "42P01" } }; },
      from: (t: string) => ({ ...chaine, insert: async (l: unknown) => { journal.push([t, l]); return { error: null }; } }),
    };
    const ok = await compterSource(faux as never, { source: "topchrono", raceId: ID_TC, type: "clic", url: "/api/courses/sortie" });
    assert.equal(ok, false);
    assert.deepEqual(appels, [["compter_source_course", { p_source: "topchrono", p_race: ID_TC, p_type: "clic" }]]);
    assert.equal(journal.length, 1, "l'échec n'a pas atteint error_logs");
    assert.equal((journal[0] as [string])[0], "error_logs");
    // Une source ou un identifiant invalides ne partent même pas en base.
    const avant = appels.length;
    assert.equal(await compterSource(faux as never, { source: "Top Chrono!", raceId: ID_TC, type: "vue", url: "/" }), false);
    assert.equal(await compterSource(faux as never, { source: "topchrono", raceId: "x", type: "vue", url: "/" }), false);
    assert.equal(appels.length, avant);
  });

  await test("aucune donnée personnelle : la table n'a que jour, source, course et deux compteurs", () => {
    const sql = readFileSync("supabase/migrations/055_compteur_sources_courses.sql", "utf8")
      .split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");
    const corps = /create table if not exists public\.race_source_stats \(([\s\S]*?)\n\);/.exec(sql)?.[1] ?? "";
    const colonnes = corps.split("\n").map((l) => l.trim()).filter((l) => l && !/^primary key/.test(l)).map((l) => l.split(/\s+/)[0]).sort();
    assert.deepEqual(colonnes, ["clicks", "day", "race_id", "source", "views"]);
    assert.ok(!/\b(ip|user_id|visiteur|empreinte|user_agent|appareil|pays|langue|compte)\b/i.test(sql), "une colonne personnelle est apparue dans la migration");
    // Les routes qui écrivent ne lisent ni l'adresse, ni le compte pour l'écrire.
    for (const f of ["src/app/api/courses/sortie/route.ts", "src/app/api/courses/vue/route.ts", "src/lib/races/compteurSources.ts", "src/lib/races/sortieCourse.ts", "src/components/races/CompteurVueSource.tsx"]) {
      const src = sans(f);
      assert.ok(!/x-forwarded-for|x-real-ip|empreinteVisiteur|pseudonymeCompte|user\.id|accept-language|x-vercel-ip/i.test(src), `${f} lit une donnée personnelle`);
      assert.ok(!/\.(insert|upsert|update)\(/.test(src), `${f} écrit ailleurs que par la fonction d'incrément`);
    }
    // La balise n'envoie que l'identifiant de la course.
    assert.match(sans("src/components/races/CompteurVueSource.tsx"), /JSON\.stringify\(\{ race: raceId \}\)/);
    // L'incrément ne transmet que la source, la course et le type.
    assert.match(sans("src/lib/races/compteurSources.ts"), /rpc\("compter_source_course", \{ p_source: e\.source, p_race: e\.raceId, p_type: e\.type \}\)/);
  });

  await test("RLS activée, aucune politique, incrément atomique par une fonction security definer réservée au service", () => {
    const sql = readFileSync("supabase/migrations/055_compteur_sources_courses.sql", "utf8");
    assert.match(sql, /alter table public\.race_source_stats enable row level security;/);
    assert.ok(!/create policy/i.test(sql), "une politique ouvre la table");
    assert.match(sql, /revoke all on table public\.race_source_stats from anon, authenticated;/);
    assert.match(sql, /security definer\s+set search_path = public/);
    assert.match(sql, /on conflict \(day, source, race_id\) do update\s+set views\s+= s\.views\s+\+ excluded\.views,\s+clicks = s\.clicks \+ excluded\.clicks;/);
    assert.match(sql, /revoke all on function public\.compter_source_course\(text, uuid, text\) from public, anon, authenticated;/);
    assert.match(sql, /grant execute on function public\.compter_source_course\(text, uuid, text\) to service_role;/);
    assert.ok(!/grant[^;]*to (anon|authenticated)/i.test(sql), "un droit est accordé au public");
  });

  await test("le bilan est réservé à l'administration (session + appareil de confiance)", () => {
    const route = sans("src/app/api/admin/sources-courses/route.ts");
    const get = route.slice(route.indexOf("export async function GET"));
    assert.match(get.slice(0, 300), /const acces = await verdictAdmin\(\);\s*if \(!acces\.ok\)/);
    assert.ok(get.indexOf("verdictAdmin") < get.indexOf("lireBilanSources"), "la lecture précède le contrôle d'accès");
    // La page vit sous /admin, dont le layout exige l'administrateur.
    assert.match(sans("src/app/admin/layout.tsx"), /if \(!estAdmin\(user\?\.email\)\) \{\s*redirect\("\/dashboard"\);/);
    // Ni la vue ni la sortie ne renvoient de chiffres.
    for (const f of ["src/app/api/courses/sortie/route.ts", "src/app/api/courses/vue/route.ts"]) {
      assert.ok(!/race_source_stats|lireBilanSources/.test(sans(f)), `${f} expose le bilan`);
    }
  });

  await test("la fiche compte la vue et fait passer le bouton d'inscription par la sortie, pour une source suivie", () => {
    const fiche = sans("src/app/courses/[slug]/page.tsx");
    assert.match(fiche, /const suivie = sourceDeLaCourse\(\(c as \{ source_id\?: unknown \}\)\.source_id, insc\?\.url\) \? String\(c\.id\) : null;/);
    assert.ok(fiche.indexOf("const insc = lienInscription(c, c);") < fiche.indexOf("const suivie = "), "`insc` est lu avant d'être calculé");
    assert.match(fiche, /\{suivie && <CompteurVueSource raceId=\{suivie\} \/>\}/);
    assert.match(fiche, /<a href=\{versInscription\(insc\.url\)\}/);
    assert.equal(lienSortie(ID_TC, "inscription"), `/api/courses/sortie?race=${ID_TC}&lien=inscription`);
    assert.equal(sourceSuivie("topchrono:x:1")?.cle, "topchrono");
    assert.equal(sourceSuivie("dt:x"), null);
    assert.equal(sourceSuivie(null), null);
    // La vue relit la source en base : un visiteur ne peut pas attribuer une vue à une autre source.
    const vue = sans("src/app/api/courses/vue/route.ts");
    assert.match(vue, /select\(CHAMPS_SORTIE \+ CHAMPS_SORTIE_032\)\.eq\("id", race\)/);
    assert.match(vue, /const source = ligne \? sourceDeLaLigne\(ligne\) : null;/);
    assert.match(vue, /if \(estRobot\(req\.headers\.get\("user-agent"\)\)\) return rien\(\);/);
  });

  await test("bilan par source et par mois : sommes, courses distinctes, lignes illisibles écartées", () => {
    const b = agregerParMois([
      { day: "2027-01-03", source: "topchrono", race_id: "a", views: 3, clicks: 1 },
      { day: "2027-01-20", source: "topchrono", race_id: "a", views: 2, clicks: 0 },
      { day: "2027-01-21", source: "topchrono", race_id: "b", views: 1, clicks: 2 },
      { day: "2027-02-01", source: "topchrono", race_id: "c", views: 4, clicks: 0 },
      { day: "2027-01-05", source: "sasdepart", race_id: "d", views: 7, clicks: 1 },
      { day: "n'importe", source: "topchrono", race_id: "e", views: 99, clicks: 99 },
    ]);
    assert.deepEqual(b, [
      { source: "sasdepart", nom: "Sas Depart", mois: "2027-01", vues: 7, clics: 1, courses: 1 },
      { source: "topchrono", nom: "Top Chrono", mois: "2027-02", vues: 4, clics: 0, courses: 1 },
      { source: "topchrono", nom: "Top Chrono", mois: "2027-01", vues: 6, clics: 3, courses: 2 },
    ]);
  });

  // ── TickRace et Chronométrage.com (accords du 14/12/2026) ─────────────────────────────────────
  const ID_TR = "1b2c3d4e-0000-4000-8000-000000000003";
  const ID_CH = "1b2c3d4e-0000-4000-8000-000000000004";
  const ID_ENR_TR = "1b2c3d4e-0000-4000-8000-000000000005";
  const ID_ENR_CH = "1b2c3d4e-0000-4000-8000-000000000006";
  const ID_PIEGE = "1b2c3d4e-0000-4000-8000-000000000007";
  Object.assign(BASE, {
    [ID_TR]: { id: ID_TR, name: "Trail de Conques", city: "Conques",
      inscription_url: "https://www.tickrace.com/courses/trail-tana-quest-almont-les-junies-2026?utm_source=pacevo",
      source_id: "tickrace:trail-tana-quest-almont-les-junies-2026:42:42-km-trail-marathon-de-conques" },
    [ID_CH]: { id: ID_CH, name: "Trail d'Avenas", city: "Avenas",
      inscription_url: "https://www.chronometrage.com/events/traildavenas2027", source_id: "chronometrage:traildavenas2027:12" },
    // Courses d'une AUTRE source dont la synchro de TickRace / Chronométrage.com a complété le bouton.
    [ID_ENR_TR]: { id: ID_ENR_TR, name: "Course A", city: "B", source_id: "dt:a",
      inscription_url: "https://www.tickrace.com/courses/course-a-2027?utm_source=pacevo" },
    [ID_ENR_CH]: { id: ID_ENR_CH, name: "Course C", city: "D", source_id: "dt:c",
      inscription_url: "https://inscription.chronometrage.com/fr/events/course-c/" },
    // Un hôte qui IMITE le leur : ni compté, ni attribué.
    [ID_PIEGE]: { id: ID_PIEGE, name: "Course E", city: "F", source_id: "dt:e",
      inscription_url: "https://chronometrage.com.evil.fr/events/course-e" },
  });

  await test("TickRace et Chronométrage.com sont suivis par leur préfixe, avec une clé admise par la migration 055", () => {
    assert.equal(sourceSuivie("tickrace:trail-x-2027:42:42-km")?.cle, "tickrace");
    assert.equal(sourceSuivie("chronometrage:traildavenas2027:12")?.cle, "chronometrage");
    assert.equal(sourceSuivie("tickracex:y"), null);
    const cles = SOURCES_SUIVIES.map((s) => s.cle);
    assert.equal(new Set(cles).size, cles.length, "deux sources partagent une clé");
    for (const k of cles) assert.match(k, CLE_SOURCE, `clé « ${k} » refusée par le check de la migration 055`);
  });

  await test("une course complétée par leur lien compte pour eux ; un hôte imité ne compte pour personne", () => {
    assert.equal(sourceDuLien("https://www.tickrace.com/courses/x?utm_source=pacevo")?.cle, "tickrace");
    assert.equal(sourceDuLien("https://tickrace.com/courses/x")?.cle, "tickrace");
    assert.equal(sourceDuLien("https://www.chronometrage.com/events/x")?.cle, "chronometrage");
    assert.equal(sourceDuLien("http://inscription.chronometrage.com/")?.cle, "chronometrage");
    for (const u of ["https://chronometrage.com.evil.fr/events/x", "https://evilchronometrage.com/events/x",
      "https://tickrace.com.evil.fr/courses/x", "https://faketickrace.com/courses/x", "https://evil.tickrace.com/courses/x",
      "javascript:alert(1)//tickrace.com", "ftp://www.tickrace.com/", "", null, 42]) {
      assert.equal(sourceDuLien(u), null, `« ${String(u)} » attribué à une source`);
    }
    // Préfixe d'abord : une course Top Chrono reste à Top Chrono.
    assert.equal(sourceDeLaCourse("topchrono:x:1", "https://www.tickrace.com/courses/x")?.cle, "topchrono");
    assert.equal(sourceDeLaCourse("dt:x", "https://www.tickrace.com/courses/x")?.cle, "tickrace");
    // Chronométrage.com : la MÊME règle d'hôte que leur mention (estHoteChronometrage), toutes formes d'adresse.
    for (const u of ["https://www.chronometrage.com/events/a", "https://chronometrage.com./events/a", "https://WWW.Chronometrage.com/fr/events/a/",
      "https://chronometrage.com.evil.fr/events/a", "https://evilchronometrage.com/events/a", "https://www.tickrace.com/courses/a"]) {
      assert.equal(sourceDuLien(u)?.cle === "chronometrage", estAdresseChronometrage(u), `« ${u} » : compteur et mention divergent`);
    }
  });

  await test("clics TickRace et Chronométrage.com : comptés pour eux, destination lue en base", async () => {
    const attendus: Array<[string, string, string]> = [
      [ID_TR, "tickrace", "https://www.tickrace.com/courses/trail-tana-quest-almont-les-junies-2026?utm_source=pacevo"],
      [ID_CH, "chronometrage", "https://www.chronometrage.com/events/traildavenas2027"],
      [ID_ENR_TR, "tickrace", "https://www.tickrace.com/courses/course-a-2027?utm_source=pacevo"],
      [ID_ENR_CH, "chronometrage", "https://inscription.chronometrage.com/fr/events/course-c/"],
    ];
    for (const [id, cle, dest] of attendus) {
      const x = deps();
      const r = await traiterSortie(q(`race=${id}&lien=inscription`), h, x.d);
      assert.equal(r.statut === 302 && r.destination, dest, `${cle} : mauvaise destination`);
      assert.deepEqual(x.comptes, [[cle, id]], `${id} : clic non compté pour ${cle}`);
    }
    const piege = deps();
    const r = await traiterSortie(q(`race=${ID_PIEGE}`), h, piege.d);
    assert.equal(r.statut, 302);
    assert.deepEqual(piege.comptes, [], "un hôte imité est compté");
    // Le lien « source » d'une de leurs courses : leur page, recalculée depuis source_id.
    assert.equal(destinationSortie(BASE[ID_TR], "source"), "https://www.tickrace.com/courses/trail-tana-quest-almont-les-junies-2026?utm_source=pacevo");
    assert.equal(destinationSortie(BASE[ID_CH], "source"), "https://www.chronometrage.com/events/traildavenas2027");
  });

  console.log(`\n${passed} test(s) passé(s), ${fails.length} échec(s)`);
  for (const f of fails) console.log(`  ✗ ${f}`);
  if (fails.length) process.exit(1);
})();
