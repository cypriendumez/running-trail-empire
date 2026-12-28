/**
 * LES ANCIENNES COURSES GARMIN PAR FICHIER, figées le 26/12/2026.
 *  · lu dans toutes les langues du compte, jamais deviné ; · seules les courses à pied comptent ;
 *  · une course déjà là par une autre source n'est jamais comptée deux fois, ni modifiée ;
 *  · une panne n'ajoute rien ; · Garmin qui renvoie la même course ensuite ne la double pas.
 *   npx tsx tests/garmin-csv.test.ts
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { JOURS_REPRIS, dureeCsv, estCourse, ligneCsv, lireCsvGarmin, nombreCsv, resumeCsv, type LectureCsv } from "../src/lib/garmin/csv";
import { importerCsv } from "../src/lib/garmin/importCsv";
import { jumelleDuFichier, memeCourse } from "../src/lib/garmin/csvEnBase";
import { ACTIVITES_GARMIN } from "../src/components/garmin/AnciennesGarmin";
import { rangerSeances } from "../src/lib/watch/rangerSeances";
import { estLiaisonDirecte, makeMatcher, reservePolar } from "../src/lib/intervals/workoutRow";
import { ANCIENNES_I18N } from "../src/components/garmin/anciennesI18n";

const ROOT = join(import.meta.dirname, ".."), JOUR = "2026-12-26";
let passed = 0; const fails: string[] = [];
async function test(nom: string, fn: () => void | Promise<void>) {
  try { await fn(); passed++; console.log("  ✓ " + nom); }
  catch (e) { fails.push(nom); console.log("  ✗ " + nom + "\n      " + (e as Error).message); }
}
const EN = "Activity Type,Date,Favorite,Title,Distance,Calories,Time,Avg HR,Max HR,Aerobic TE,Avg Speed";
const FR = "Type d'activité,Date,Favori,Titre,Distance,Calories,Durée,Fréquence cardiaque moyenne,Fréquence cardiaque maximale";
const lire = (texte: string, miles = false) => lireCsvGarmin(texte, { aujourdhui: JOUR, miles });
const bon = (l: LectureCsv) => { assert.ok(l.ok, "lecture refusée"); return l; };

type L = Record<string, unknown>;
/** Une base de poche : filtres, bornes, pages, insertions, pannes. */
function base(workouts: L[], o: { panneLecture?: boolean; refuse?: (l: L) => string | null } = {}) {
  const tables: Record<string, L[]> = { workouts, travaux_en_cours: [], error_logs: [], seances_jumelles: [] };
  let n = 0;
  const admin = { from(t: string) {
    const lignes = (tables[t] ??= []); let l = [...lignes], action: "lire" | "effacer" | "ecrire" = "lire", ecrire: L | null = null, colonnes = "";
    const q: Record<string, unknown> = {};
    const f = (ok: (a: string, b: string) => boolean) => (c: string, v: unknown) => { l = l.filter((x) => ok(String(x[c]), String(v))); return q; };
    Object.assign(q, { select: (c: string) => { colonnes = c ?? ""; return q; }, order: () => q, limit: (k: number) => { l = l.slice(0, k); return q; }, range: (a: number, b: number) => { l = l.slice(a, b + 1); return q; },
      eq: f((a, b) => a === b), gte: f((a, b) => a >= b), lte: f((a, b) => a <= b), lt: f((a, b) => a < b),
      in: (c: string, v: unknown[]) => { l = l.filter((x) => v.includes(x[c])); return q; },
      delete: () => { action = "effacer"; return q; }, update: (x: L) => { action = "ecrire"; ecrire = x; return q; }, upsert: (x: L) => q.insert && (q.insert as (x: L) => unknown)(x),
      maybeSingle: async () => ({ data: l[0] ?? null, error: null }),
      insert: (x: L | L[]) => { const lot = Array.isArray(x) ? x : [x];
        for (const y of lot) { const code = o.refuse?.(y); if (t === "workouts" && code) return Promise.resolve({ error: { code, message: "refus" } }); }
        lignes.push(...lot.map((y) => ({ id: `n${++n}`, created_at: "2026-12-26T12:00:00Z", ...y }))); return Promise.resolve({ error: null }); },
      then: (ok: (v: unknown) => unknown) => {
        if (t === "workouts" && o.panneLecture && colonnes.includes("external_id")) return Promise.resolve({ data: null, error: { code: "57014", message: "delai" }, status: 500 }).then(ok);
        if (action === "effacer") tables[t] = lignes.filter((x) => !l.includes(x));
        if (action === "ecrire") for (const x of l) Object.assign(x, ecrire);
        return Promise.resolve({ data: l, error: null, status: 200 }).then(ok);
      } });
    return q;
  } };
  return { admin: admin as unknown as Parameters<typeof importerCsv>[0], tables };
}

async function main() {
  await test("le fichier anglais donne jour, km, durée et cœur", () => {
    const l = bon(lire(`\uFEFF${EN}\r\nRunning,2026-12-24 07:12:33,false,"Lille, Running","10.5","612","00:52:30","155","171","3.1","5:00"\r\n`));
    assert.deepEqual(l.courses, [{ jour: "2026-12-24", heure: "07:12:33", km: 10.5, secondes: 3150, fcMoy: 155, fcMax: 171, trail: false }]);
  });
  await test("le fichier français aussi, à virgule décimale ou séparé par des points-virgules", () => {
    assert.equal(bon(lire(`${FR}\nCourse à pied,2026-12-20 09:00:00,false,Lille Course à pied,"15,20","900","1:17:20","149","168"`)).courses[0].km, 15.2);
    const l = bon(lire(`${FR.replace(/,/g, ";")}\nCourse à pied;2026-12-20 09:00:00;false;Sortie, longue;15,20;900;1:17:20;149;168`));
    assert.equal(l.courses[0].km, 15.2); assert.equal(l.courses[0].secondes, 4640);
  });
  await test("la course se reconnaît dans les cinq langues, et rien d'autre n'y passe", () => {
    for (const t of ["Running", "Trail Running", "Treadmill Running", "Track Running", "Course à pied", "Course à pied sur tapis roulant", "Trail", "Laufen", "Trailrunning", "Laufbandtraining", "Carrera", "Carrera en cinta", "Corrida", "Corrida em estrada"]) assert.ok(estCourse(t), t);
    for (const t of ["Cycling", "Cyclisme", "Course de vélo", "Radfahren", "Natation en piscine", "Lap Swimming", "Skilanglauf", "Eislaufen", "Walking", "Marche à pied", "Hiking", "Randonnée", "Senderismo", "Caminata", "Yoga", "Musculation", "", undefined]) assert.ok(!estCourse(t), String(t));
  });
  await test("un nombre ou une durée illisible reste inconnu", () => {
    for (const [v, n] of [["10.5", 10.5], ["10,5", 10.5], ["1,234.5", 1234.5], ["1.234,5", 1234.5], ["5,000", 5000], ["--", null], ["", null], ["-3", null], ["abc", null]] as const) assert.equal(nombreCsv(v), n, v);
    for (const [v, n] of [["52:30", 3150], ["00:52:30.4", 3150], ["1:17:20", 4640], ["00:00:00", null], ["--", null], ["51", null], ["1:75:00", null]] as const) assert.equal(dureeCsv(v), n, v);
    const l = bon(lire(`${EN}\nRunning,2026-12-24 07:12:33,false,A,"--","612","52:30","--","--",,`));
    assert.equal(l.courses.length, 0); assert.equal(l.illisibles, 1);
    assert.equal(bon(lire(`${EN}\nRunning,2026-12-24 07:12:33,false,A,10.5,612,52:30,--,0,,`)).courses[0].fcMoy, null);
  });
  await test("la piste, écrite en mètres, ne devient pas 5 000 km", () => {
    assert.equal(bon(lire(`${EN}\nTrack Running,2026-12-22 18:00:00,false,Piste,"5,000",300,00:20:00,170,185,,`)).courses[0].km, 5);
  });
  await test("les miles se convertissent seulement si le coureur le dit", () => {
    const f = `${EN}\nRunning,2026-12-22 18:00:00,false,A,6.22,300,00:50:00,150,170,,`;
    assert.equal(bon(lire(f)).courses[0].km, 6.22); assert.equal(bon(lire(f, true)).courses[0].km, 10.01);
  });
  await test("plus d'un an, un jour futur et une date impossible n'entrent pas", () => {
    const l = bon(lire(`${EN}\nRunning,2025-12-26 08:00:00,,A,10,1,50:00,150,170\nRunning,2025-12-25 08:00:00,,A,10,1,50:00,150,170\nRunning,2027-01-05 08:00:00,,A,10,1,50:00,150,170\nRunning,2026-02-31 08:00:00,,A,10,1,50:00,150,170`));
    assert.deepEqual(l.courses.map((c) => c.jour), ["2025-12-26"]); assert.equal(l.anciennes, 1); assert.equal(l.illisibles, 2);
  });
  await test("un autre fichier est refusé avec sa cause", () => {
    assert.deepEqual(lire(""), { ok: false, cause: "vide" });
    assert.deepEqual(lire(EN), { ok: false, cause: "vide" });
    assert.deepEqual(lire("Laps,Time,Cumulative Time,Distance,Avg Pace,Avg GAP,Avg HR,Max HR,Ascent\n1,5:01,5:01,1.00,5:01,5:00,140,150,3"), { ok: false, cause: "format" });
    assert.deepEqual(lire("<html><body>Connexion</body></html>"), { ok: false, cause: "format" });
  });
  await test("le résumé ne dit que ce que le fichier contient", () => {
    const l = bon(lire(`${EN}\nCycling,2026-12-23 08:00:00,,V,40,1,1:30:00,130,150\nRunning,2026-12-24 08:00:00,,A,10.4,1,52:30,150,170\nRunning,2026-12-20 08:00:00,,A,16.3,1,1:17:20,150,170`));
    assert.deepEqual(resumeCsv(l.courses), { nombre: 2, km: 27, plusLongue: 16.3, du: "2026-12-20", au: "2026-12-24" }); assert.equal(l.autresSports, 1);
  });

  const c = (jour: string, heure: string, km: number, secondes: number) => ({ jour, heure, km, secondes, fcMoy: 150, fcMax: 170, trail: false });
  const ligne = (id: string, date: string, km: number, s: number, ext: string | null, sport = "run"): L => ({ id, user_id: "u", date, distance_km: km, duration_seconds: s, external_id: ext, sport, title: "là avant", created_at: `${date}T12:00:00Z` });
  await test("une course déjà là par une autre source garde sa ligne, les deux du même jour ne se croisent pas", async () => {
    const { admin, tables } = base([ligne("a", "2026-12-24", 10, 3060, "i123"), ligne("v", "2026-12-20", 10, 3000, "i5", "bike"), ligne("autre", "2026-12-20", 10, 3000, "x")]);
    tables.workouts[2].user_id = "quelqu'un";
    const r = await importerCsv(admin, "u", [c("2026-12-24", "18:00:00", 10.8, 3300), c("2026-12-24", "07:00:00", 10.5, 3150), c("2026-12-20", "08:00:00", 10, 3000)]);
    assert.deepEqual(r, { ajoutees: 2, corrigees: 0, dejaLa: 1, refus: 0 });
    assert.equal(tables.workouts[0].title, "là avant");
    assert.ok(tables.workouts.some((w) => w.external_id === "garmin:csv-2026-12-24T18:00:00") && !tables.workouts.some((w) => w.external_id === "garmin:csv-2026-12-24T07:00:00"));
  });
  await test("le même fichier déposé deux fois n'ajoute rien", async () => {
    const { admin, tables } = base([]); const f = [c("2026-12-24", "07:00:00", 10, 3150), c("2026-12-24", "18:00:00", 10, 3150)];
    assert.equal((await importerCsv(admin, "u", f)).ajoutees, 2);
    assert.deepEqual(await importerCsv(admin, "u", f), { ajoutees: 0, corrigees: 0, dejaLa: 2, refus: 0 }); assert.equal(tables.workouts.length, 2);
  });
  await test("base illisible : rien n'est ajouté ; une ligne refusée n'emporte pas les autres", async () => {
    const panne = base([], { panneLecture: true });
    assert.equal((await importerCsv(panne.admin, "u", [c("2026-12-24", "07:00:00", 10, 3150)])).erreur, true); assert.equal(panne.tables.workouts.length, 0);
    const r = base([], { refuse: (l) => (l.date === "2026-12-23" ? "23514" : null) });
    assert.deepEqual(await importerCsv(r.admin, "u", [c("2026-12-24", "07:00:00", 10, 3150), c("2026-12-23", "07:00:00", 10, 3150)]), { ajoutees: 1, corrigees: 0, dejaLa: 0, refus: 1 });
  });
  await test("Garmin ou Intervals.icu qui ramène ensuite la même course ne la double pas", async () => {
    const { admin, tables } = base([]); await importerCsv(admin, "u", [c("2026-12-24", "07:00:00", 10, 3150)]);
    const g = await rangerSeances(admin, { userId: "u", prefixe: "garmin:", source: "t", marque: "Garmin", uneParUne: true, lignes: [{ user_id: "u", date: "2026-12-24", external_id: "garmin:9", sport: "run", duration_seconds: 3150, distance_km: 10.5, debut: "2026-12-24T06:00:00Z" }] });
    assert.equal(g.dejaLa, 1); assert.equal(tables.workouts.length, 1);
    assert.ok(estLiaisonDirecte(String(ligneCsv(c("2026-12-24", "07:00:00", 10, 3150), "u").external_id)));
  });
  await test("mauvaise unité au premier envoi : le second corrige la distance, sans doubler", async () => {
    const f = `${EN}\nRunning,2026-12-24 07:00:00,false,A,6.22,1,00:50:00,150,170`, { admin, tables } = base([]);
    await importerCsv(admin, "u", bon(lire(f)).courses);
    assert.deepEqual(await importerCsv(admin, "u", bon(lire(f, true)).courses), { ajoutees: 0, corrigees: 1, dejaLa: 0, refus: 0 });
    assert.equal(tables.workouts.length, 1); assert.equal(tables.workouts[0].distance_km, 10.01); assert.equal(tables.workouts[0].avg_pace_min_km, 5);
  });
  await test("une course de la montre lue en miles n'est pas doublée ; deux vraies courses du jour restent deux ; une vieille ligne sans sport compte", async () => {
    const a = base([ligne("m", "2026-12-24", 10.01, 3000, "i1")]);
    assert.equal((await importerCsv(a.admin, "u", [c("2026-12-24", "07:00:00", 6.22, 3000)])).ajoutees, 0); assert.equal(a.tables.workouts[0].distance_km, 10.01);
    const b = base([ligne("m", "2026-12-24", 10, 2700, "i1")]);
    assert.equal((await importerCsv(b.admin, "u", [c("2026-12-24", "18:00:00", 6.5, 2520)])).ajoutees, 1);
    const s = base([{ ...ligne("m", "2026-12-24", 10, 3000, null), sport: null }]);
    assert.equal((await importerCsv(s.admin, "u", [c("2026-12-24", "07:00:00", 10, 3000)])).dejaLa, 1);
  });
  await test("un GPX ou le téléphone retrouve la ligne du fichier, et rien d'autre", async () => {
    const { admin } = base([{ ...ligne("csv", "2026-12-24", 10, 3150, "garmin:csv-2026-12-24T07:00:00"), source: "garmin" }, { ...ligne("directe", "2026-12-23", 10, 3150, "garmin:9"), source: "garmin" }]);
    // 7 h à Paris l'hiver = 6 h UTC.
    const de = async (debut: string | null, km: number, sport: string | null = "run", s = 3080) => (await jumelleDuFichier(admin, "u", { date: "2026-12-24", debut, duration_seconds: s, distance_km: km, sport }, "Europe/Paris")).jumelle?.id ?? null;
    const matin = "2026-12-24T06:01:00Z";
    assert.deepEqual([await de(matin, 10.05), await de(matin, 10.05, null), await de(matin, 10.05, "run", 4200)], ["csv", "csv", "csv"], "même heure : la même course, sport absent ou pauses comprises");
    assert.deepEqual([await de("2026-12-24T17:00:00Z", 10.05), await de(null, 10.05), await de(matin, 10.05, "bike"), await de(matin, 5)], [null, null, null, null], "le soir, sans heure, à vélo ou deux fois plus court : une autre");
    const nu = (f: string) => readFileSync(join(ROOT, f), "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|\s)\/\/.*$/gm, "$1");
    const gpx = nu("src/app/api/intervals/import-gpx/route.ts"), tel = nu("src/app/api/workouts/log/route.ts");
    const avant = (s: string, x: string, y: string) => assert.ok(s.indexOf(x) > 0 && s.indexOf(x) < s.indexOf(y), `${x} avant ${y}`);
    avant(gpx, "await jumelleDuFichier(", ".insert("); avant(gpx, "if (eJumelle) return", ".insert("); assert.match(gpx, /jumelle\s*\? await supabase\.from\("workouts"\)\.update\(/);
    avant(tel, "if (fichier.jumelle) {", 'from("workouts").insert('); avant(tel, "return NextResponse.json({ ok: true, id: fichier.jumelle.id })", 'from("workouts").insert(');
  });
  await test("le même parcours le matin et le soir reste deux courses, un GPX avec pauses n'en fait qu'une", async () => {
    const soir = base([{ ...ligne("t", "2026-12-24", 10, 3050, null), debut: "2026-12-24T17:00:00Z" }]);
    assert.equal((await importerCsv(soir.admin, "u", [c("2026-12-24", "07:00:00", 10, 3000)])).ajoutees, 1);
    const gpx = base([ligne("g", "2026-12-24", 15.1, 9000, "gpx:2026-12-24T06:00:30.000Z")]);
    assert.deepEqual(await importerCsv(gpx.admin, "u", [c("2026-12-24", "07:00:00", 15, 7200)]), { ajoutees: 0, corrigees: 0, dejaLa: 1, refus: 0 });
    const voyage = base([{ ...ligne("v", "2026-12-24", 10, 3017, "i9"), debut: "2026-12-24T12:00:00Z" }]);
    assert.equal((await importerCsv(voyage.admin, "u", [c("2026-12-24", "07:00:00", 10, 3017)])).dejaLa, 1, "couru à New York : 7 h là-bas, 13 h à Paris");
  });
  await test("la sortie du soir, arrivée après le fichier par Garmin, Polar ou Intervals.icu, ne remplace pas celle du matin", async () => {
    const directe = (id: string, debut: string) => ({ user_id: "u", date: "2026-12-24", external_id: id, sport: "run", duration_seconds: 3060, distance_km: 10, debut, title: "x", type: "easy" });
    for (const [prefixe, uneParUne] of [["garmin:", true], ["polar:", undefined]] as const) {
      const { admin, tables } = base([]); await importerCsv(admin, "u", [c("2026-12-24", "07:00:00", 10, 3150)]);
      const range = (id: string, debut: string) => rangerSeances(admin, { userId: "u", prefixe, source: "t", marque: "M", uneParUne, lignes: [directe(prefixe + id, debut)] });
      assert.equal((await range("matin", "2026-12-24T06:00:20Z")).dejaLa, 1, prefixe + " même heure");
      assert.equal((await range("soir", "2026-12-24T17:00:00Z")).fresh, 1, prefixe + " le soir");
      assert.equal(tables.workouts.length, 2);
    }
    const enBase = [{ id: "csv", title: "Course à pied", ...ligneCsv(c("2026-12-24", "07:00:00", 10, 3150), "u") }] as unknown as Parameters<typeof makeMatcher>[0];
    const icu = (depart: string | null, km = 10, sport = "run") => ({ durees: [3060, 4500], sport, km, depart });
    const lu = (r: ReturnType<typeof icu>) => [makeMatcher(enBase)({ id: "i1", date: "2026-12-24", title: "Course à pied", reperes: r }), reservePolar(enBase)("2026-12-24", r)];
    assert.deepEqual(lu(icu("2026-12-24T07:00:40")), ["csv", "csv"]); assert.deepEqual(lu(icu("2026-12-24T07:00:40", 16.09)), ["csv", "csv"], "fichier lu dans la mauvaise unité");
    for (const r of [icu("2026-12-24T18:00:00"), icu(null), icu("2026-12-24T07:00:40", 5), icu("2026-12-24T07:00:40", 10, "ride")]) assert.deepEqual(lu(r), [undefined, undefined]);
    for (const f of ["src/lib/intervals/syncUser.ts", "src/app/api/intervals/sync/route.ts"]) assert.match(readFileSync(join(ROOT, f), "utf8"), /act\.distance \/ 1000 : null, depart: act\.start_date_local \}/, f);
  });
  await test("deux courses qui se suivent, ou deux heures rondes de tapis, restent deux courses", () => {
    const f = (h: string, km: number, s: number) => ligneCsv(c("2026-12-24", h, km, s), "u") as unknown as Parameters<typeof memeCourse>[0];
    const a = (debut: string, km: number, s: number) => ({ external_id: null, debut, sport: "run", duration_seconds: s, distance_km: km });
    assert.equal(memeCourse(f("07:00:00", 2, 600), a("2026-12-24T06:12:00Z", 2.1, 600), "Europe/Paris"), null);
    assert.equal(memeCourse(f("07:00:00", 10, 3600), a("2026-12-24T17:00:00Z", 10, 3600), "Europe/Paris"), null);
  });
  await test("un guillemet dans un titre n'avale aucune autre course, et le dénivelé reste inconnu", () => {
    const l = (j: string, titre: string) => `"Running","2026-12-${j} 07:00:00","false",${titre},"10","1","50:00","150","170","3","5:00"`;
    const lu = (titre: string) => bon(lire([EN, l("24", '"A"'), l("23", titre), l("22", '"C"'), l("21", '"D"')].join("\r\n")));
    for (const t of ['"Piste 5" vite"', '"Piste 5"" vite"', 'Piste 5" vite', '"Seuil, 5 km"']) assert.deepEqual([lu(t).courses.length, lu(t).illisibles], [4, 0], t);
    const casse = lu('"Piste 5""'); assert.deepEqual([casse.courses.length, casse.illisibles], [3, 1], "au pire, une seule, et c'est dit");
    // Jamais refermé, dans un fichier sans autre guillemet : la ligne seule est perdue, et comptée.
    const nue = (j: string, titre: string) => `Running,2026-12-${j} 07:00:00,false,${titre},10,1,50:00,150,170,3,5:00`;
    const ouvert = bon(lire([EN, nue("24", "A"), nue("23", '"Piste'), nue("22", "C"), nue("21", "D")].join("\n"))); assert.deepEqual([ouvert.courses.length, ouvert.illisibles], [3, 1]);
    const w = ligneCsv(c("2026-12-24", "07:00:00", 10, 3150), "u"); assert.deepEqual([w.elevation_gain_m, w.elevation_loss_m], [null, null]);
  });
  await test("sous 992 px, où Garmin cache son bouton, l'écran renvoie vers un ordinateur au lieu de montrer les étapes", () => {
    const e = readFileSync(join(ROOT, "src/components/garmin/AnciennesGarmin.tsx"), "utf8");
    assert.match(e, /GRAND = "hidden min-\[992px\]:block", PETIT = "min-\[992px\]:hidden"/);
    assert.match(e, /<ol className=\{`mt-8 \$\{GRAND\}`\}>/); assert.match(e, /<div className=\{`mt-6 \$\{PETIT\}`\}>[\s\S]{0,900}d\.telTexte/); assert.match(e, /className=\{PETIT\}>\{d\.telSous\}/);
    const petit = e.slice(e.indexOf("mt-6 ${PETIT}"), e.indexOf("mt-8 ${GRAND}")); assert.ok(petit.length > 200); assert.doesNotMatch(petit, /ACTIVITES_GARMIN/); assert.match(petit, /\{alerte\}/); assert.match(petit, /champ\.current\?\.click\(\)/);
    assert.match(petit, /pointer:fine\)\]:block">\{d\.telFenetre\}/, "fenêtre étroite sur un ordinateur : dire quoi faire");
  });
  await test("un fichier démesuré est refusé, et le lien évite l'adresse que l'appli Garmin intercepte", () => {
    const l = Array.from({ length: 1101 }, (_, i) => `Running,2026-${String(1 + (i % 11)).padStart(2, "0")}-${String(1 + (i % 28)).padStart(2, "0")} ${String(i % 24).padStart(2, "0")}:${String(i % 60).padStart(2, "0")}:${String(i % 59).padStart(2, "0")},,A,10,1,50:00,150,170`);
    assert.deepEqual(lire([EN, ...l].join("\n")), { ok: false, cause: "taille" });
    const u = new URL(ACTIVITES_GARMIN); assert.equal(u.host, "connect.garmin.com"); assert.ok(!/activit|home/.test(u.pathname)); assert.match(u.searchParams.get("service") ?? "", /\/app\/activities$/);
  });
  await test("la route exige la session puis l'accord santé avant de lire le fichier, et l'écran a ses cinq langues", () => {
    const src = readFileSync(join(ROOT, "src/app/api/garmin/anciennes/route.ts"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|\s)\/\/.*$/gm, "$1");
    const ordre = ["if (!user) return", "if (!aConsenti(user.app_metadata)) return", "req.json()", "if (!(await autoriserPartage(admin, `garmin-csv:${user.id}`", "importerCsv(admin, user.id"].map((x) => src.indexOf(x));
    assert.ok(ordre.every((x, i) => x > 0 && (i === 0 || x > ordre[i - 1])), ordre.join());
    // L'étape 2 disait « Affiche un mois » : un coureur n'exportait que cela, alors qu'un an est repris.
    const unAn: Record<string, string> = { fr: "un an", en: "one year", de: "ein Jahr", es: "un año", pt: "um ano" };
    assert.equal(JOURS_REPRIS, 365);
    for (const [l, d] of Object.entries(ANCIENNES_I18N)) assert.ok(d.e2Sous.includes(unAn[l]), l);
    for (const [l, d] of Object.entries(ANCIENNES_I18N)) { assert.ok(d.e2.includes(d.exporter), l); assert.deepEqual(Object.keys(d).sort(), Object.keys(ANCIENNES_I18N.fr).sort(), l); }
  });

  console.log(`\n${passed} réussis, ${fails.length} échoués`);
  if (fails.length) { for (const f of fails) console.log("  ✗ " + f); process.exit(1); }
}
main();
