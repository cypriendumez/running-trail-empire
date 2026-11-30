/**
 * Mise à jour quotidienne Sas Depart (accord du 30/11/2026) : règles de tri, ajouts, mises à jour
 * limitées, retraits prudents (page cassée, course utilisée par un coureur, course passée), cadence.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { releverPage, lignesSasDepart, estAnnuaire, PAGES_SASDEPART } from "../src/lib/races/sasdepartReleve";
import { synchroniserPage, CHAMPS_SASDEPART } from "../src/lib/races/sasdepartSynchro";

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
      let op = "select"; let valeurs: unknown = null;
      const lire = (r: Ligne, k: string) => k.includes("->>") ? (r[k.split("->>")[0]] as Ligne | undefined)?.[k.split("->>")[1]] : r[k];
      const b = {
        select() { return b; },
        like(k: string, motif: string) { const p = motif.replace(/%$/, ""); filtres.push((r) => String(r[k] ?? "").startsWith(p)); return b; },
        not(k: string, _o: string, motif: string) { const p = motif.replace(/%$/, ""); filtres.push((r) => !String(r[k] ?? "").startsWith(p)); return b; },
        in(k: string, v: unknown[]) { filtres.push((r) => v.map(String).includes(String(lire(r, k)))); return b; },
        eq(k: string, v: unknown) { filtres.push((r) => String(lire(r, k)) === String(v)); return b; },
        gte(k: string, v: string) { filtres.push((r) => String(r[k] ?? "") >= v); return b; },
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
          return Promise.resolve(res({ data: op === "select" ? vise : null, error: null }));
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

  await test("met à jour une course reprise SANS écraser type, dénivelé ni position corrigés à la main", async () => {
    const b = fausseBase({ races: [course("t", 12, { date: "2027-03-01", name: "Ancien nom" })] });
    await synchroniserPage(b.client, PAGE, AUJ, MAINT, lireHtml(pageHtml(ligne("t", { nom: "Trail T" }))), sansGeo);
    const r = b.tables.races[0];
    assert.equal(r.date, "2027-03-14"); assert.equal(r.name, "Trail T");
    assert.equal(r.type, "trail_s"); assert.equal(r.elevation_gain_m, 640); assert.equal(r.latitude, 1);
    const maj = b.ecrits.find((e) => e.op === "update")!.valeurs as Ligne;
    assert.deepEqual(Object.keys(maj).sort(), [...CHAMPS_SASDEPART].filter((k) => k in maj).sort());
    assert.ok(!("type" in maj) && !("latitude" in maj) && !("elevation_gain_m" in maj));
  });

  await test("retire une course disparue, garde celle d'un coureur, garde les passées", async () => {
    const b = fausseBase({
      races: [course("reste", 12), course("partie", 12), course("favori", 12), course("plan", 12), course("passee", 12, { date: "2026-10-01" })],
      notifications: [{ type: "race_favori", data: { raceId: "id-favori-12" } }],
      training_plans: [{ race_id: "id-plan-12" }],
    });
    const html = pageHtml(ligne("reste"), ligne("b1"), ligne("b2"), ligne("b3"));
    const r = await synchroniserPage(b.client, PAGE, AUJ, MAINT, lireHtml(html), sansGeo);
    const ids = b.tables.races.map((x) => x.id);
    assert.ok(!ids.includes("id-partie-12"), "la course disparue est restée");
    assert.ok(ids.includes("id-favori-12") && ids.includes("id-plan-12"), "une course utilisée a été retirée");
    assert.ok(ids.includes("id-passee-12"), "une course passée a été retirée");
    assert.equal(r.retirees, 1); assert.equal(r.gardees, 2);
  });

  await test("page qui rend moins de la moitié de ses courses : AUCUN retrait, journalisé", async () => {
    const b = fausseBase({ races: ["a", "b", "c", "d", "e", "f"].map((s) => course(s, 12)) });
    const r = await synchroniserPage(b.client, PAGE, AUJ, MAINT, lireHtml(pageHtml(ligne("a"), ligne("b"))), sansGeo);
    assert.equal(r.retirees, 0); assert.equal(r.retraitSuspendu, true); assert.ok(r.erreur);
    assert.equal(b.tables.races.length, 6);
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
  });

  console.log(`\n${passed} test(s) passé(s), ${fails.length} échec(s)`);
  for (const f of fails) console.log(`  ✗ ${f}`);
  if (fails.length) process.exit(1);
})();
