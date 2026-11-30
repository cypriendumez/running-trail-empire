/**
 * Mise à jour quotidienne Sas Depart (accord du 30/11/2026) : règles de tri, ajouts, mises à jour
 * limitées, retraits prudents (page cassée, course utilisée par un coureur, course passée), cadence.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { releverPage, lignesSasDepart, estAnnuaire, PAGES_SASDEPART } from "../src/lib/races/sasdepartReleve";
import { synchroniserPage } from "../src/lib/races/sasdepartSynchro";

let passed = 0; const fails: string[] = [];
async function test(nom: string, fn: () => void | Promise<void>) {
  try { await fn(); passed++; console.log(`  ✓ ${nom}`); } catch (e) { fails.push(`${nom} — ${(e as Error).message}`); console.log(`  ✗ ${nom}`); }
}

const ligne = (slug: string, o: { lien?: string; nom?: string; lieu?: string; tags?: string[]; date?: string; estimee?: boolean; dist?: string } = {}) => `
<tr id="course-${slug}"><td class="td-race"><span class="race-row"><span class="race-cell"><a class="race-name" href="${o.lien ?? `https://in.njuko.com/${slug}`}" target="_blank">${o.nom ?? slug}</a> <span class="race-place">${o.lieu ?? "Épinal · Grand Est"}</span></span></span></td>
<td data-label="Type" class="td-disc">${(o.tags ?? ["Trail"]).map((t) => `<span class="disc-tag" title="${t}">${t}</span>`).join("")}</td><td data-label="Distances" class="td-dist"><span class="dist num">${o.dist ?? "12 km"}</span></td>
<td data-label="Date" class="num td-when">${o.estimee ? `<span class="race-est">${o.date ?? "5 juin 2027"} <span class="race-est-mot">(date estimée)</span></span>` : `<time datetime="${o.date ?? "2027-03-14"}">x</time>`}</td></tr>`;
const pageHtml = (...l: string[]) => `<table>${l.join("")}</table>`;
const PAGE = "vosges-88";

// ── Fausse base en mémoire : juste ce que la synchro utilise ─────────────────────────────────────
type Ligne = Record<string, unknown>;
function fausseBase(tables: Record<string, Ligne[]>, o: { refuse?: string } = {}) {
  const ecrits: { op: string; table: string; valeurs?: unknown; ids?: unknown[] }[] = [];
  let n = 1000;
  const client = {
    from(table: string) {
      const filtres: ((r: Ligne) => boolean)[] = [];
      let op = "select"; let valeurs: unknown = null; let fenetre: [number, number] | null = null;
      const lire = (r: Ligne, k: string) => k.includes("->>") ? (r[k.split("->>")[0]] as Ligne | undefined)?.[k.split("->>")[1]] : r[k];
      const b = {
        select() { return b; },
        like(k: string, motif: string) { const p = motif.replace(/%$/, ""); filtres.push((r) => String(r[k] ?? "").startsWith(p)); return b; },
        not(k: string, _o: string, motif: string) { const p = motif.replace(/%$/, ""); filtres.push((r) => !String(r[k] ?? "").startsWith(p)); return b; },
        in(k: string, v: unknown[]) { filtres.push((r) => v.map(String).includes(String(lire(r, k)))); return b; },
        eq(k: string, v: unknown) { filtres.push((r) => String(lire(r, k)) === String(v)); return b; },
        gte(k: string, v: string) { filtres.push((r) => String(r[k] ?? "") >= v); return b; },
        order() { return b; },
        limit() { return b; },
        range(a: number, z: number) { fenetre = [a, z]; return b; },
        insert(v: Ligne[]) { op = "insert"; valeurs = v; return b; },
        update(v: Ligne) { op = "update"; valeurs = v; return b; },
        delete() { op = "delete"; return b; },
        then(res: (x: { data: unknown; error: unknown }) => unknown) {
          const t = (tables[table] ??= []);
          if (o.refuse === `${op}:${table}`) return Promise.resolve(res({ data: null, error: { message: "refus de la base" } }));
          const vise = t.filter((r) => filtres.every((f) => f(r)));
          if (op === "insert") { for (const v of valeurs as Ligne[]) t.push({ id: `id-${n++}`, ...v }); ecrits.push({ op, table, valeurs }); }
          if (op === "update") { for (const r of vise) Object.assign(r, valeurs as Ligne); ecrits.push({ op, table, valeurs, ids: vise.map((r) => r.id) }); }
          if (op === "delete") { tables[table] = t.filter((r) => !vise.includes(r)); ecrits.push({ op, table, ids: vise.map((r) => r.id) }); }
          // Comme PostgREST : jamais plus de 1 000 lignes par réponse, et SANS erreur.
          const servi = fenetre ? vise.slice(fenetre[0], fenetre[1] + 1) : vise;
          return Promise.resolve(res({ data: op === "select" ? servi.slice(0, 1000) : null, error: null }));
        },
      };
      return b;
    },
  };
  return { client: client as never, ecrits, tables };
}
const lireHtml = (html: string) => async () => new Response(html, { status: 200 });
const sansGeo = async () => ({ latitude: 48.17, longitude: 6.45 });
const AUJ = "2026-12-01"; const MAINT = "2026-12-01T03:10:00.000Z";
const sid = (slug: string, km: number) => `sasdepart:calendrier/${PAGE}/#course-${slug}:${km}`;
const course = (slug: string, km: number, o: Ligne = {}) => ({ id: `id-${slug}-${km}`, source_id: sid(slug, km), date: "2027-03-14", name: slug, city: "Épinal",
  department: "Vosges", distance_km: km, type: "trail_s", elevation_gain_m: 640, latitude: 1, longitude: 2, ...o });

(async () => {
  await test("tri : annuaire, triathlon, tourisme écartés ; billetterie gardée ; date estimée et fourchette lues", () => {
    const { courses, ecarts } = releverPage(PAGE, pageHtml(
      ligne("a", { lien: "https://www.athle.fr/competitions/1" }),
      ligne("b", { tags: ["Triathlon", "Sprint"] }),
      ligne("c", { lien: "https://www.vosges-tourisme.fr/agenda/x" }),
      ligne("d", { dist: "14–28 km", estimee: true, date: "5 juin 2027" }),
      ligne("e", { lien: "/trail/e/" }),
    ));
    assert.deepEqual(ecarts, { annuaire: 2, pasCourse: 1, sansDistance: 0, sansDate: 0 });
    assert.deepEqual(courses.map((c) => c.slug), ["d", "e"]);
    assert.deepEqual(courses[0].kms, [14, 28]);
    assert.equal(courses[0].estimee, true); assert.equal(courses[0].date, "2027-06-05");
    assert.equal(courses[1].lien, null); assert.equal(courses[1].chemin, "trail/e/");
    assert.ok(estAnnuaire("https://fr.milesrepublic.com/x") && !estAnnuaire("https://www.klikego.com/inscription/x"));
  });

  await test("lignes : une par distance, date estimée → date_confirmee false, source et département justes", () => {
    const [c] = releverPage(PAGE, pageHtml(ligne("d", { dist: "14–28 km", estimee: true }))).courses;
    const l = lignesSasDepart(PAGE, c, MAINT);
    assert.deepEqual(l.map((x) => x.source_id), [sid("d", 14), sid("d", 28)]);
    assert.equal(l[0].date_confirmee, false); assert.equal(l[0].department, "Vosges"); assert.equal(l[0].source_createur, "Sas Depart");
    assert.equal(l[0].source_date_maj, "2026-12-01");
  });

  await test("ajoute une course nouvelle avec sa position, et pas un doublon d'une autre source", async () => {
    const b = fausseBase({ races: [{ id: "x", source_id: "ikinoa:y:12", date: "2027-03-14", city: "Épinal", distance_km: 12, department: "Vosges", name: "Autre" }] });
    const r = await synchroniserPage(b.client, PAGE, AUJ, MAINT, lireHtml(pageHtml(ligne("neuve", { date: "2027-04-01" }), ligne("doublon"))), sansGeo);
    assert.equal(r.ajoutees, 1, JSON.stringify(r));
    const ajout = b.tables.races.find((x) => x.source_id === sid("neuve", 12))!;
    assert.equal(ajout.latitude, 48.17);
    assert.ok(!b.tables.races.some((x) => x.source_id === sid("doublon", 12)), "le doublon a été ajouté");
  });

  await test("mise à jour : date JAMAIS touchée (estimée, confirmée ou passée) ; nom et ville non plus ; liens ajoutés colonne par colonne s'ils manquent, jamais remplacés ni effacés", async () => {
    const b = fausseBase({ races: [
      course("est", 12, { date: "2027-03-01", date_confirmee: false, name: "Nom corrigé", city: "Ville corrigée", registration_url: null, inscription_url: "https://veille-a-trouve.fr/" }),
      course("conf", 12, { date: "2027-02-01", date_confirmee: true, registration_url: "https://organisateur.fr/", inscription_url: null }),
      course("fiche", 12, { source_id: "sasdepart:trail/fiche/:12", registration_url: "https://lien-trouve.fr/", inscription_url: "https://lien-trouve.fr/i" }),
    ] });
    await synchroniserPage(b.client, PAGE, AUJ, MAINT, lireHtml(pageHtml(
      ligne("est", { nom: "Autre nom", lien: "https://in.njuko.com/est" }), ligne("conf", { lien: "https://autre.fr/" }), ligne("fiche", { lien: "/trail/fiche/" }))), sansGeo);
    const [est, conf, fiche] = b.tables.races;
    assert.equal(est.date, "2027-03-01", "une date estimée a été déplacée"); assert.equal(est.date_confirmee, false);
    assert.equal(conf.date, "2027-02-01", "une date confirmée a été réécrite");
    assert.equal(est.name, "Nom corrigé"); assert.equal(est.city, "Ville corrigée");
    assert.equal(est.registration_url, "https://in.njuko.com/est", "le lien manquant n'a pas été ajouté");
    assert.equal(est.inscription_url, "https://veille-a-trouve.fr/", "inscription_url posée par la veille a été écrasée");
    assert.equal(conf.registration_url, "https://organisateur.fr/", "un lien existant a été remplacé");
    assert.equal(conf.inscription_url, "https://autre.fr/", "inscription_url manquante non ajoutée");
    assert.equal(fiche.registration_url, "https://lien-trouve.fr/", "un lien a été effacé");
    for (const r of [est, conf, fiche]) assert.equal(r.source_date_maj, "2026-12-01", "la date du relevé n'est pas rafraîchie");
    for (const e of b.ecrits.filter((x) => x.op === "update")) {
      const k = Object.keys(e.valeurs as Ligne);
      assert.ok(!k.some((c) => ["date", "date_confirmee", "name", "city", "type", "latitude", "longitude", "elevation_gain_m", "distance_km"].includes(c)), `champ interdit écrit : ${k}`);
    }
  });

  await test("une page déjà relue aujourd'hui n'est pas relue (au plus une fois par jour, même job relancé)", async () => {
    const b = fausseBase({ races: [course("a", 12, { source_date_maj: "2026-12-01" })] });
    let lue = false;
    const r = await synchroniserPage(b.client, PAGE, AUJ, MAINT, async () => { lue = true; return new Response(pageHtml(ligne("a"))); }, sansGeo);
    assert.equal(lue, false, "la page a été relue le même jour"); assert.equal(r.dejaLue, true); assert.equal(b.ecrits.length, 0);
  });

  const presentes = (n: number) => Array.from({ length: n }, (_, i) => `p${i}`);
  await test("retrait : la course disparue part ; objectif, course prévue, plan, séance, résultat, favori et passée restent", async () => {
    const garde = ["fav", "plan", "seance", "res", "obj", "prevue"];
    const b = fausseBase({
      races: [...presentes(30).map((s) => course(s, 12)), course("partie", 12), ...garde.map((s) => course(s, 12, { name: `Course ${s}` })),
        course("passee", 12, { date: "2026-10-01" })],
      notifications: [{ type: "race_favori", data: { raceId: "id-fav-12" } },
        { type: "race_objective", data: { race: "COURSE OBJ", raceDate: "2027-03-14" } },
        { type: "planned_race", data: { name: "Course prévue", date: "2027-03-14" } }],
      training_plans: [{ race_id: "id-plan-12" }], ghost_runner_sessions: [{ race_id: "id-seance-12" }], race_results: [{ race_id: "id-res-12" }],
    });
    b.tables.races.find((r) => r.id === "id-prevue-12")!.name = "Course prévue";
    const r = await synchroniserPage(b.client, PAGE, AUJ, MAINT, lireHtml(pageHtml(...presentes(30).map((s) => ligne(s)))), sansGeo);
    const ids = b.tables.races.map((x) => x.id);
    assert.ok(!ids.includes("id-partie-12"), `la course disparue est restée : ${JSON.stringify(r)}`);
    for (const g of garde) assert.ok(ids.includes(`id-${g}-12`), `${g} a été retirée`);
    assert.ok(ids.includes("id-passee-12"), "une course passée a été retirée");
    assert.equal(r.retirees, 1); assert.equal(r.gardees, garde.length);
  });

  await test("page lue à moins de 80 % : AUCUN retrait (grande page et petite page)", async () => {
    const grande = fausseBase({ races: presentes(10).map((s) => course(s, 12)) });
    const r1 = await synchroniserPage(grande.client, PAGE, AUJ, MAINT, lireHtml(pageHtml(...presentes(7).map((s) => ligne(s)))), sansGeo);
    assert.equal(r1.retirees, 0); assert.equal(r1.retraitSuspendu, true); assert.equal(grande.tables.races.length, 10);
    // 4 courses connues, tableau présent mais lignes illisibles (classe changée) : rien ne part.
    const petite = fausseBase({ races: presentes(4).map((s) => course(s, 12)) });
    const casse = '<table><tr id="course-p0"><td><a class="nom-change" href="https://x.fr/">P0</a></td></tr></table>';
    const r2 = await synchroniserPage(petite.client, PAGE, AUJ, MAINT, lireHtml(casse), sansGeo);
    assert.equal(r2.retirees, 0); assert.equal(petite.tables.races.length, 4);
  });

  await test("plus de 1 000 objectifs en base : celui du 1 500e coureur protège encore sa course", async () => {
    const autres = Array.from({ length: 1499 }, (_, i) => ({ id: `n${String(i).padStart(5, "0")}`, type: "planned_race", data: { name: `Autre ${i}`, date: "2027-05-01" } }));
    const b = fausseBase({
      races: [...presentes(30).map((s) => course(s, 12)), course("visee", 12, { name: "Trail Lointain" })],
      notifications: [...autres, { id: "n99999", type: "race_objective", data: { race: "Trail Lointain", raceDate: "2027-03-14" } }],
    });
    await synchroniserPage(b.client, PAGE, AUJ, MAINT, lireHtml(pageHtml(...presentes(30).map((s) => ligne(s)))), sansGeo);
    assert.ok(b.tables.races.some((x) => x.id === "id-visee-12"), "l'objectif au-delà de 1 000 lignes n'a rien protégé");
  });

  await test("plus de 3 disparitions d'un coup sur une page : AUCUN retrait", async () => {
    const b = fausseBase({ races: [...presentes(40), "d1", "d2", "d3", "d4"].map((s) => course(s, 12)) });
    const r = await synchroniserPage(b.client, PAGE, AUJ, MAINT, lireHtml(pageHtml(...presentes(40).map((s) => ligne(s)))), sansGeo);
    assert.equal(r.retirees, 0); assert.equal(r.retraitSuspendu, true); assert.equal(b.tables.races.length, 44);
  });

  await test("références des coureurs illisibles : aucun retrait", async () => {
    const b = fausseBase({ races: [...presentes(30).map((s) => course(s, 12)), course("partie", 12)] }, { refuse: "select:notifications" });
    const r = await synchroniserPage(b.client, PAGE, AUJ, MAINT, lireHtml(pageHtml(...presentes(30).map((s) => ligne(s)))), sansGeo);
    assert.equal(r.retirees, 0); assert.equal(r.retraitSuspendu, true); assert.ok(b.tables.races.some((x) => x.id === "id-partie-12"));
  });

  await test("page illisible, refusée ou sans tableau : rien n'est écrit", async () => {
    for (const lire of [async () => null, async () => new Response("", { status: 503 }), lireHtml("<html>maintenance</html>")]) {
      const b = fausseBase({ races: [course("a", 12)] });
      const r = await synchroniserPage(b.client, PAGE, AUJ, MAINT, lire, sansGeo);
      assert.ok(r.erreur, "aucune erreur rendue");
      assert.equal(b.ecrits.length, 0, "une écriture a eu lieu");
    }
    const b = fausseBase({ races: [] });
    const r = await synchroniserPage(b.client, PAGE, AUJ, MAINT, async () => new Response("", { status: 503 }), sansGeo);
    assert.equal(r.passager, true, "un 503 n'est pas marqué passager");
  });

  await test("refus de la base à l'ajout : l'erreur remonte (pas d'échec muet)", async () => {
    const b = fausseBase({ races: [] }, { refuse: "insert:races" });
    const r = await synchroniserPage(b.client, PAGE, AUJ, MAINT, lireHtml(pageHtml(ligne("n"))), sansGeo);
    assert.match(String(r.erreur), /ajout refusé/); assert.equal(r.ajoutees, 0);
  });

  await test("cadence : 20 tranches de 5 couvrent les 99 pages départementales, une fois par jour, en série", () => {
    assert.equal(PAGES_SASDEPART.length, 99); assert.equal(new Set(PAGES_SASDEPART).size, 99);
    assert.equal(Math.ceil(PAGES_SASDEPART.length / 5), 20, "les 20 tranches du workflow ne couvrent plus toutes les pages");
    const route = readFileSync("src/app/api/cron/sasdepart/route.ts", "utf8");
    assert.match(route, /const PAGES_PAR_TRANCHE = 5;/); assert.match(route, /const PAUSE_MS = 4000;/);
    assert.match(route, /CRON_SECRET/);
    const wf = readFileSync(".github/workflows/sasdepart.yml", "utf8");
    assert.equal([...wf.matchAll(/^\s*-\s*cron:/gm)].length, 1, "plus d'un passage par jour");
    assert.match(wf, /seq 0 19/); assert.match(wf, /cancel-in-progress: false/);
    assert.ok(!/^\s*workflow_dispatch:/m.test(wf), "un déclenchement manuel permettrait une 2e lecture le même jour");
  });

  console.log(`\n${passed} test(s) passé(s), ${fails.length} échec(s)`);
  for (const f of fails) console.log(`  ✗ ${f}`);
  if (fails.length) process.exit(1);
})();
