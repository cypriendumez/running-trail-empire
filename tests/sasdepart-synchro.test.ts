/**
 * Mise à jour quotidienne Sas Depart (accord du 30/11/2026) : règles de tri, ajouts sans doublon,
 * liens complétés seulement s'ils manquent, aucune suppression, une lecture par jour, cadence.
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

  await test("lien passé d'externe à interne (ou l'inverse) : pas de 2e exemplaire de la course ; ni deux fois dans un même lot", async () => {
    // L'ancienne ligne, reprise avec un lien externe ; la page la donne maintenant avec un lien vers leur fiche.
    const b = fausseBase({ races: [course("bascule", 12, { name: "Trail Bascule", city: "Épinal", department: "Vosges", date: "2027-03-14" }),
      course("inverse", 12, { source_id: "sasdepart:trail/inverse/:12", name: "Trail Inverse", department: "Vosges", date: "2027-03-14", city: "Golbey" })] });
    await synchroniserPage(b.client, PAGE, AUJ, MAINT, lireHtml(pageHtml(
      ligne("bascule", { nom: "Trail Bascule", lien: "/trail/bascule/" }),
      ligne("inverse", { nom: "Trail Inverse", lieu: "Golbey · Grand Est", lien: "https://in.njuko.com/inverse" }),
      ligne("double", { nom: "Trail Double", date: "2027-05-01" }), ligne("double-bis", { nom: "Trail Double", date: "2027-05-01" }))), sansGeo);
    assert.equal(b.tables.races.filter((x) => x.name === "Trail Bascule").length, 1, "course ajoutée une 2e fois (externe → interne)");
    assert.equal(b.tables.races.filter((x) => x.name === "Trail Inverse").length, 1, "course ajoutée une 2e fois (interne → externe)");
    assert.equal(b.tables.races.filter((x) => x.name === "Trail Double").length, 1, "deux exemplaires insérés dans le même lot");
  });

  await test("département de plus de 1 000 courses : une course déjà au catalogue au-delà de la 1 000e n'est pas ajoutée en double", async () => {
    const remplissage = Array.from({ length: 1200 }, (_, i) => ({ id: `a${String(i).padStart(5, "0")}`, source_id: `autre:${i}`, name: `Course ${i}`,
      city: "Ailleurs", department: "Vosges", date: "2027-06-01", distance_km: 10 }));
    const b = fausseBase({ races: [...remplissage, { id: "z99999", source_id: "ikinoa:loin:12", name: "Trail Loin", city: "Épinal", department: "Vosges", date: "2027-03-14", distance_km: 12 }] });
    await synchroniserPage(b.client, PAGE, AUJ, MAINT, lireHtml(pageHtml(ligne("loin", { nom: "Trail Loin" }))), sansGeo);
    assert.ok(!b.tables.races.some((x) => x.source_id === sid("loin", 12)), "doublon ajouté : les clés n'ont lu que les 1 000 premières lignes");
  });

  await test("course à plusieurs distances : toutes ajoutées ; nouvelle distance d'une course déjà reprise : ajoutée", async () => {
    const b = fausseBase({ races: [course("ancienne", 10, { name: "Trail Ancien", date: "2027-03-14" })] });
    const r = await synchroniserPage(b.client, PAGE, AUJ, MAINT, lireHtml(pageHtml(
      ligne("multi", { nom: "Trail Multi", date: "2027-05-01", dist: "10 km 21 km 42 km" }),
      ligne("ancienne", { nom: "Trail Ancien", dist: "10 km 25 km" }))), sansGeo);
    assert.equal(b.tables.races.filter((x) => x.name === "Trail Multi").length, 3, `distances perdues : ${JSON.stringify(r)}`);
    assert.ok(b.tables.races.some((x) => x.source_id === sid("ancienne", 25)), "la nouvelle distance d'une course reprise n'a pas été ajoutée");
    assert.equal(b.tables.races.filter((x) => x.source_id === sid("ancienne", 10)).length, 1);
  });

  await test("refus de la base sur les liens ou la date du relevé : l'erreur remonte", async () => {
    const b = fausseBase({ races: [course("a", 12, { registration_url: null })] }, { refuse: "update:races" });
    const r = await synchroniserPage(b.client, PAGE, AUJ, MAINT, lireHtml(pageHtml(ligne("a"))), sansGeo);
    assert.match(String(r.erreur), /mise à jour refusée/);
    const b2 = fausseBase({ races: [course("a", 12, { registration_url: "https://x.fr/", inscription_url: "https://x.fr/" })] }, { refuse: "update:races" });
    const r2 = await synchroniserPage(b2.client, PAGE, AUJ, MAINT, lireHtml(pageHtml(ligne("a", { lien: "https://in.njuko.com/a" }))), sansGeo);
    assert.match(String(r2.erreur), /date du relevé non écrite/);
  });

  await test("doublon par le NOM seul (ville écrite autrement) : ni contre Sas Depart à même distance, ni contre une autre source", async () => {
    const b = fausseBase({ races: [
      course("deja", 12, { source_id: "sasdepart:trail/deja/:12", name: "Trail Déjà", city: "Saint-Dié", date: "2027-03-14" }),
      { id: "o1", source_id: "ikinoa:x:21", name: "Corrida Ailleurs", city: "St Die des Vosges", department: "Vosges", date: "2027-04-04", distance_km: 21 },
    ] });
    await synchroniserPage(b.client, PAGE, AUJ, MAINT, lireHtml(pageHtml(
      ligne("deja-bis", { nom: "Trail Déjà", lieu: "Saint-Dié-des-Vosges · Grand Est" }),
      ligne("ailleurs", { nom: "Corrida Ailleurs", date: "2027-04-04", lieu: "Saint-Dié · Grand Est", dist: "10 km" }))), sansGeo);
    assert.equal(b.tables.races.filter((x) => x.name === "Trail Déjà").length, 1, "doublon Sas Depart non vu par la clé nom + distance");
    assert.equal(b.tables.races.filter((x) => x.name === "Corrida Ailleurs").length, 1, "doublon d'une autre source non vu par la clé nom");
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
  await test("AUCUN retrait : course disparue, reportée par races-maintenance (an prochain, 2099) ou visée — toutes restent, comptées", async () => {
    const b = fausseBase({
      races: [...presentes(30).map((s) => course(s, 12)), course("partie", 12),
        course("reportee", 12, { date: "2027-11-20", date_confirmee: false }), course("lointaine", 12, { date: "2099-01-01", date_confirmee: false }),
        course("passee", 12, { date: "2026-10-01" })],
    });
    const r = await synchroniserPage(b.client, PAGE, AUJ, MAINT, lireHtml(pageHtml(...presentes(30).map((s) => ligne(s)))), sansGeo);
    assert.equal(b.tables.races.length, 34, "une course a été supprimée");
    assert.ok(!b.ecrits.some((e) => e.op === "delete"), "un retrait a été tenté");
    assert.equal(r.absentes, 3, "les courses à venir absentes de la page ne sont pas comptées");
    const src = readFileSync("src/lib/races/sasdepartSynchro.ts", "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
    assert.ok(!/\.delete\(/.test(src), "la synchro sait de nouveau supprimer une course");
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
