/**
 * Compteur par source de course (bilan promis à Top Chrono, migration 055, plafond 058) : vues des fiches
 * et clics sortants, SANS donnée personnelle. La sortie ne redirige que vers l'adresse lue en base (pas de
 * redirection ouverte) ; une panne renvoie le coureur sur la fiche ou sur /courses et finit dans
 * `error_logs` ; on ne crédite que la source dont la fiche AFFICHE la mention, et un clic ne compte que
 * s'il mène sur son site ; une course retirée par Chronométrage.com n'est ni comptée ni proposée.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  traiterSortie, traiterVue, destinationSortie, repliSortie, type LigneCourseSortie, type LectureCourse,
} from "../src/lib/races/sortieCourse";
import {
  agregerParMois, sourceSuivie, sourceDuLien, sourceCreditee, mentionsDeLaCourse, clicVersLaSource, lienSortie,
  lienDuBouton, slugFicheValide, SOURCES_SUIVIES, CLE_SOURCE, PLAFOND_JOUR,
} from "../src/lib/races/sourcesSuivies";
import { estAdresseChronometrage } from "../src/lib/races/chronometrageLien";
import { lienTopChrono } from "../src/lib/races/topchrono";
import { lienSasDepart, dateReleve } from "../src/lib/races/sasdepart";
import { mentionTickRace } from "../src/lib/races/tickrace";
import { mentionChronometrage } from "../src/lib/races/chronometrage";
import { compterSource } from "../src/lib/races/compteurSources";

let passed = 0; const fails: string[] = [];
async function test(nom: string, fn: () => void | Promise<void>) {
  try { await fn(); passed++; console.log(`  ✓ ${nom}`); } catch (e) { fails.push(`${nom} — ${(e as Error).message}`); console.log(`  ✗ ${nom}`); }
}
const sans = (f: string) => readFileSync(f, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
const sqlSansCommentaires = (f: string) => readFileSync(f, "utf8").split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");

const ID_TC = "1b2c3d4e-0000-4000-8000-000000000001";
const ID_AUTRE = "1b2c3d4e-0000-4000-8000-000000000002";
const ID_TR = "1b2c3d4e-0000-4000-8000-000000000003";
const ID_CH = "1b2c3d4e-0000-4000-8000-000000000004";
const ID_ENR_TR = "1b2c3d4e-0000-4000-8000-000000000005";
const ID_ENR_CH = "1b2c3d4e-0000-4000-8000-000000000006";
const ID_PIEGE = "1b2c3d4e-0000-4000-8000-000000000007";
const ID_TC_ORGA = "1b2c3d4e-0000-4000-8000-000000000008";
const ID_TC_TR = "1b2c3d4e-0000-4000-8000-000000000009";
const ID_SAS = "1b2c3d4e-0000-4000-8000-00000000000a";
const ID_SAS_SANS_RELEVE = "1b2c3d4e-0000-4000-8000-00000000000b";
const ID_TR_SANS_UTM = "1b2c3d4e-0000-4000-8000-00000000000c";
const ID_CH_EXCLUE = "1b2c3d4e-0000-4000-8000-00000000000d";
const TICK = "https://www.tickrace.com/courses/trail-tana-quest-almont-les-junies-2026?utm_source=pacevo";
const BASE: Record<string, LigneCourseSortie> = {
  [ID_TC]: {
    id: ID_TC, name: "Les Foulées du Verval", city: "Saint-Denis",
    registration_url: "https://www.topchrono.run/evenements/les-foulees-du-verval-2026/",
    inscription_url: "https://www.topchrono.run/evenements/les-foulees-du-verval-2026/",
    source_id: "topchrono:les-foulees-du-verval-2026:10",
  },
  [ID_AUTRE]: { id: ID_AUTRE, name: "Trail X", city: "Y", registration_url: "https://www.finishers.com/course/trail-x", source_id: "dt:abc" },
  [ID_TR]: { id: ID_TR, name: "Trail de Conques", city: "Conques", inscription_url: TICK,
    source_id: "tickrace:trail-tana-quest-almont-les-junies-2026:42:42-km-trail-marathon-de-conques" },
  [ID_CH]: { id: ID_CH, name: "Trail d'Avenas", city: "Avenas",
    inscription_url: "https://www.chronometrage.com/events/traildavenas2027", source_id: "chronometrage:traildavenas2027:12" },
  // Courses d'une AUTRE source dont la synchro de TickRace / Chronométrage.com a complété le bouton : leur mention s'affiche.
  [ID_ENR_TR]: { id: ID_ENR_TR, name: "Course A", city: "B", source_id: "dt:a",
    inscription_url: "https://www.tickrace.com/courses/course-a-2027?utm_source=pacevo" },
  [ID_ENR_CH]: { id: ID_ENR_CH, name: "Course C", city: "D", source_id: "dt:c",
    inscription_url: "https://inscription.chronometrage.com/fr/events/course-c/" },
  // Un hôte qui IMITE le leur : aucune mention, ni comptée.
  [ID_PIEGE]: { id: ID_PIEGE, name: "Course E", city: "F", source_id: "dt:e",
    inscription_url: "https://chronometrage.com.evil.fr/events/course-e" },
  // Top Chrono dont le bouton mène à l'ORGANISATEUR : la vue compte, le clic non.
  [ID_TC_ORGA]: { id: ID_TC_ORGA, name: "G", city: "H", source_id: "topchrono:course-g-2027:10",
    inscription_url: "https://www.club-organisateur.fr/inscription" },
  // Deux mentions (Top Chrono + TickRace) : crédit à celle chez qui mène le bouton (TickRace).
  [ID_TC_TR]: { id: ID_TC_TR, name: "I", city: "J", source_id: "topchrono:course-i-2027:21",
    inscription_url: "https://www.tickrace.com/courses/course-i-2027?utm_source=pacevo" },
  [ID_SAS]: { id: ID_SAS, name: "K", city: "L", source_id: "sasdepart:calendrier/vosges-88/#course-k:28",
    source_date_maj: "2026-11-30", inscription_url: "https://sasdepart.fr/calendrier/vosges-88/#course-k" },
  // Sas Depart SANS date de relevé : la fiche n'affiche pas leur mention, donc rien n'est compté.
  [ID_SAS_SANS_RELEVE]: { id: ID_SAS_SANS_RELEVE, name: "M", city: "N", source_id: "sasdepart:calendrier/vosges-88/#course-m:28",
    inscription_url: "https://sasdepart.fr/calendrier/vosges-88/#course-m" },
  // Un lien TickRace qui n'est PAS posé par Pacevo (sans utm_source=pacevo) : pas de mention, pas de compte.
  [ID_TR_SANS_UTM]: { id: ID_TR_SANS_UTM, name: "O", city: "P", source_id: "dt:o", inscription_url: "https://www.tickrace.com/courses/course-o-2027" },
  [ID_CH_EXCLUE]: { id: ID_CH_EXCLUE, name: "Q", city: "R", source_id: "chronometrage:course-retiree:10",
    inscription_url: "https://www.chronometrage.com/events/course-retiree" },
};
const EXCLUES = ["course-retiree"];
const NAVIGATEUR = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1";
const entetes = (h: Record<string, string>) => ({ get: (n: string) => h[n.toLowerCase()] ?? null });

type Opts = { compterLeve?: boolean; compterEchoue?: boolean; editeur?: boolean; editeurLeve?: boolean; lecture?: LectureCourse; lectureLeve?: boolean };
function deps(opts: Opts = {}) {
  const comptes: Array<[string, string]> = [];
  const lus: string[] = [];
  const journal: string[] = [];
  return {
    comptes, lus, journal,
    d: {
      lireCourse: async (id: string): Promise<LectureCourse> => {
        lus.push(id);
        if (opts.lectureLeve) throw new Error("fetch failed");
        return opts.lecture ?? { data: BASE[id] ?? null, error: null, status: 200 };
      },
      compter: async (source: string, raceId: string) => {
        if (opts.compterLeve) throw new Error("base indisponible");
        if (opts.compterEchoue) return false;
        comptes.push([source, raceId]);
        return true;
      },
      estEditeur: async () => { if (opts.editeurLeve) throw new Error("auth indisponible"); return !!opts.editeur; },
      journaliser: async (m: string) => { journal.push(m); },
      exclues: EXCLUES,
    },
  };
}
const q = (s: string) => new URLSearchParams(s);
const h = entetes({ "user-agent": NAVIGATEUR, host: "pacevo.fr" });
const corps = (race: string, extra: Record<string, unknown> = {}) => JSON.stringify({ race, ...extra });
const SLUG_TC = "les-foulees-du-verval-saint-denis-10km-1b2c3d4e";

(async () => {
  // ── Sortie : paramètres, redirection, pannes ─────────────────────────────────────────────────
  await test("une course inconnue : retour sur la fiche (slug valide) ou /courses, rien n'est compté", async () => {
    const inconnue = "9".repeat(8) + "-0000-4000-8000-000000000009";
    const x = deps();
    const r = await traiterSortie(q(`race=${inconnue}&lien=inscription`), h, x.d);
    assert.deepEqual(r, { statut: 302, destination: "/courses", compte: false, interne: true });
    const y = deps();
    const r2 = await traiterSortie(q(`race=${inconnue}&slug=trail-x-y-99999999`), h, y.d);
    assert.equal(r2.statut === 302 && r2.destination, "/courses/trail-x-y-99999999");
    assert.deepEqual([...x.comptes, ...y.comptes], []);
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

  await test("pas de redirection ouverte : adresse EN BASE, ou retour INTERNE validé (jamais hors de pacevo.fr)", async () => {
    const r = await traiterSortie(q(`race=${ID_TC}&lien=inscription&url=${encodeURIComponent("https://evil.example/phish")}&destination=https://evil.example`), h, deps().d);
    assert.equal(r.statut === 302 && r.destination, "https://www.topchrono.run/evenements/les-foulees-du-verval-2026/");
    const s = await traiterSortie(q(`race=${ID_TC}&lien=source`), h, deps().d);
    assert.equal(s.statut === 302 && s.destination, "https://www.topchrono.run/evenements/les-foulees-du-verval-2026/");
    assert.equal(destinationSortie({ id: ID_TC, registration_url: "javascript:alert(1)" }, "inscription"), null);
    assert.equal(destinationSortie({ id: ID_TC, inscription_url: "//evil.example" }, "inscription"), null);
    // Le slug de repli : forme d'un slug ET fin = 8 premiers caractères de la course ; sinon /courses.
    for (const slug of ["//evil.example", "https://evil.example", "../admin", "a/b", "trail-x-99999999", "Trail-1b2c3d4e", `${"a".repeat(200)}-1b2c3d4e`, ""]) {
      assert.equal(repliSortie(slug, ID_TC), "/courses", `slug « ${slug} » accepté`);
    }
    assert.equal(repliSortie(SLUG_TC, ID_TC), `/courses/${SLUG_TC}`);
    // La sortie ne lit que `race`, `lien` et `slug` ; la route résout un retour interne sur SON origine.
    const lib = sans("src/lib/races/sortieCourse.ts");
    assert.deepEqual([...lib.matchAll(/params\.get\("([a-z]+)"\)/g)].map((m) => m[1]).sort(), ["lien", "race", "slug"]);
    const route = sans("src/app/api/courses/sortie/route.ts");
    assert.match(route, /const vers = r\.interne \? new URL\(r\.destination, url\.origin\) : r\.destination;/);
    assert.match(route, /NextResponse\.redirect\(vers, \{ status: 302/);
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

  await test("base en panne : le coureur revient sur la fiche, l'échec va dans error_logs (passager ou refus)", async () => {
    const passager = deps({ lecture: { data: null, error: { message: "erreur de la passerelle amont" }, status: 503 } });
    const r = await traiterSortie(q(`race=${ID_TC}&slug=${SLUG_TC}`), h, passager.d);
    assert.deepEqual(r, { statut: 302, destination: `/courses/${SLUG_TC}`, compte: false, interne: true });
    assert.equal(passager.journal.length, 1, "la panne n'est pas journalisée");
    assert.match(passager.journal[0], /^Sortie : course illisible \(passager : /);
    // Un refus de la base (code SQLSTATE, statut 400) n'est pas un passager, même si son texte le laisse croire.
    const refus = deps({ lecture: { data: null, error: { message: "timeout in column", code: "42703" }, status: 400 } });
    await traiterSortie(q(`race=${ID_TC}`), h, refus.d);
    assert.match(refus.journal[0] ?? "", /^Sortie : course illisible \(refus : /);
    // Une exception de la lecture : rattrapée, journalisée, retour sur la fiche.
    const leve = deps({ lectureLeve: true });
    const r3 = await traiterSortie(q(`race=${ID_TC}&slug=${SLUG_TC}`), h, leve.d);
    assert.equal(r3.statut === 302 && r3.destination, `/courses/${SLUG_TC}`);
    assert.ok(leve.journal.some((m) => /^Sortie : lecture en exception : /.test(m)), "l'exception de lecture est tue");
    // Aucun identifiant de course dans le journal.
    for (const m of [...passager.journal, ...refus.journal, ...leve.journal]) assert.ok(!m.includes(ID_TC.slice(0, 8)), `identifiant journalisé : ${m}`);
  });

  await test("session ou comptage en panne : redirection intacte, rien compté, échec journalisé", async () => {
    const ed = deps({ editeurLeve: true });
    const r = await traiterSortie(q(`race=${ID_TC}`), h, ed.d);
    assert.equal(r.statut === 302 && r.destination, "https://www.topchrono.run/evenements/les-foulees-du-verval-2026/");
    assert.deepEqual(ed.comptes, [], "dans le doute (session illisible), le clic est compté");
    assert.ok(ed.journal.some((m) => /^Sortie : session illisible : /.test(m)), "la panne de session est tue");
    const cpt = deps({ compterLeve: true });
    const r2 = await traiterSortie(q(`race=${ID_TC}`), h, cpt.d);
    assert.equal(r2.statut === 302 && r2.compte, false);
    assert.ok(cpt.journal.some((m) => /^Sortie : comptage en exception : /.test(m)), "l'exception du comptage est tue");
    const ech = deps({ compterEchoue: true });
    const r3 = await traiterSortie(q(`race=${ID_TC}`), h, ech.d);
    assert.equal(r3.statut === 302 && r3.compte, false, "un incrément refusé est annoncé compté");
  });

  await test("les routes : client admin dans un try, chaque panne journalisée, jamais de JSON 503 au coureur", () => {
    for (const f of ["src/app/api/courses/sortie/route.ts", "src/app/api/courses/vue/route.ts"]) {
      const src = sans(f);
      assert.match(src, /try \{ admin = createAdminClient\(\); \} catch \(e\) \{/, `${f} : createAdminClient hors try`);
      assert.match(src, /journaliserEchecUneFois\(admin, \{ source: "compteur-sources", message, url: "\/api\/courses\/(sortie|vue)", meta \}\)/);
      assert.ok(!/status: 503/.test(src), `${f} répond 503`);
    }
    const sortie = sans("src/app/api/courses/sortie/route.ts");
    assert.match(sortie, /catch \(e\) \{\s*await journaliser\(`Sortie en exception : \$\{causeStable\(e\)\}`\);\s*return NextResponse\.redirect\(new URL\("\/courses", url\.origin\)/);
    assert.match(sans("src/app/api/courses/vue/route.ts"), /catch \(e\) \{\s*await journaliser\(`Vue en exception : \$\{causeStable\(e\)\}`\);\s*\}/);
    // La décision passager / refus passe par estErreurTransitoire, avec le STATUT de la réponse.
    assert.match(sans("src/lib/races/sortieCourse.ts"), /estErreurTransitoire\(err, lu\.status\)/);
    assert.match(sans("src/lib/races/sortieCourse.ts"), /return \{ data: \(r\.data as LigneCourseSortie \| null\) \?\? null, error: r\.error \?\? null, status: r\.status \?\? null \};/);
  });

  // ── Attribution : la mention affichée, rien d'autre ──────────────────────────────────────────
  await test("on ne crédite que la source dont la fiche AFFICHE la mention (mêmes fonctions que la fiche)", () => {
    for (const c of Object.values(BASE)) {
      const m = mentionsDeLaCourse(c);
      assert.deepEqual(m, {
        topchrono: !!lienTopChrono(c.source_id),
        sasdepart: !!(lienSasDepart(c.source_id) && dateReleve(c.source_date_maj)),
        tickrace: !!mentionTickRace(c),
        chronometrage: !!mentionChronometrage(c),
      }, `${c.name} : mentions du compteur ≠ mentions de la fiche`);
      // Aucune mention : jamais crédité.
      if (!Object.values(m).some(Boolean)) assert.equal(sourceCreditee(m, c.inscription_url), null, `${c.name} crédité sans mention`);
    }
    assert.equal(mentionsDeLaCourse(BASE[ID_SAS_SANS_RELEVE]).sasdepart, false);
    assert.equal(mentionsDeLaCourse(BASE[ID_TR_SANS_UTM]).tickrace, false);
    // Deux mentions : celle chez qui mène le bouton.
    assert.deepEqual(mentionsDeLaCourse(BASE[ID_TC_TR]), { topchrono: true, sasdepart: false, tickrace: true, chronometrage: false });
    assert.equal(sourceCreditee(mentionsDeLaCourse(BASE[ID_TC_TR]), BASE[ID_TC_TR].inscription_url)?.cle, "tickrace");
    assert.equal(sourceCreditee({ topchrono: true, sasdepart: false, tickrace: true, chronometrage: false }, "https://www.club.fr/")?.cle, "topchrono");
    // La fiche passe SES valeurs de mention, celles qu'elle affiche.
    const fiche = sans("src/app/courses/[slug]/page.tsx");
    assert.match(fiche, /const suivie = sourceCreditee\(\{\s*topchrono: !!topchrono, sasdepart: !!\(sasdepart && releveSas\), tickrace: !!tickrace, chronometrage: !!chronometrage,\s*\}, insc\?\.url\) \? String\(c\.id\) : null;/);
    assert.match(fiche, /const topchrono = lienTopChrono\(\(c as \{ source_id\?: unknown \}\)\.source_id\);/);
    assert.match(fiche, /const sasdepart = lienSasDepart\(\(c as \{ source_id\?: unknown \}\)\.source_id\);/);
    assert.match(fiche, /const releveSas = dateReleve\(\(c as \{ source_date_maj\?: unknown \}\)\.source_date_maj\);/);
    assert.match(fiche, /const tickrace = mentionTickRace\(c as/);
    assert.match(fiche, /const chronometrage = mentionChronometrage\(c as/);
    assert.ok(fiche.indexOf("const insc = lienInscription(c, c);") < fiche.indexOf("const suivie = "), "`insc` est lu avant d'être calculé");
    assert.match(fiche, /\{suivie && <CompteurVueSource raceId=\{suivie\} \/>\}/);
  });

  await test("un clic ne compte que s'il mène sur le site de la source créditée", async () => {
    const orga = deps();
    const r = await traiterSortie(q(`race=${ID_TC_ORGA}`), h, orga.d);
    assert.equal(r.statut === 302 && r.destination, "https://www.club-organisateur.fr/inscription");
    assert.deepEqual(orga.comptes, [], "un clic vers l'organisateur est compté pour Top Chrono");
    // …mais sa vue compte (la mention Top Chrono est affichée).
    const vue = deps();
    assert.deepEqual(await traiterVue(corps(ID_TC_ORGA), h, vue.d), { compte: true, raison: "topchrono" });
    const deux = deps();
    await traiterSortie(q(`race=${ID_TC_TR}`), h, deux.d);
    assert.deepEqual(deux.comptes, [["tickrace", ID_TC_TR]]);
    for (const id of [ID_SAS_SANS_RELEVE, ID_TR_SANS_UTM, ID_PIEGE]) {
      const x = deps();
      await traiterSortie(q(`race=${id}`), h, x.d);
      assert.deepEqual(x.comptes, [], `${BASE[id].name} : compté sans mention`);
    }
    const sas = deps();
    await traiterSortie(q(`race=${ID_SAS}`), h, sas.d);
    assert.deepEqual(sas.comptes, [["sasdepart", ID_SAS]]);
    assert.equal(clicVersLaSource(null, "https://www.topchrono.run/"), false);
    assert.equal(clicVersLaSource(sourceSuivie("topchrono:x:1"), "https://www.tickrace.com/courses/x"), false);
  });

  await test("le bouton de la fiche : par la sortie (avec le slug) pour une course créditée, direct sinon", () => {
    assert.equal(lienDuBouton(null, SLUG_TC, "https://www.club.fr/inscription"), "https://www.club.fr/inscription");
    assert.equal(lienDuBouton(ID_TC, SLUG_TC, "https://www.topchrono.run/x"), `/api/courses/sortie?race=${ID_TC}&lien=inscription&slug=${SLUG_TC}`);
    // Un slug qui n'est pas celui de la course n'est pas transmis.
    assert.equal(lienDuBouton(ID_TC, "autre-course-99999999", "https://x.fr"), `/api/courses/sortie?race=${ID_TC}&lien=inscription`);
    assert.equal(lienSortie(ID_TC, "inscription"), `/api/courses/sortie?race=${ID_TC}&lien=inscription`);
    assert.equal(slugFicheValide(SLUG_TC, ID_TC), true);
    const fiche = sans("src/app/courses/[slug]/page.tsx");
    assert.match(fiche, /const versInscription = \(url: string\) => lienDuBouton\(suivie, canonique, url\);/);
    assert.match(fiche, /<a href=\{versInscription\(insc\.url\)\}/);
    assert.ok(fiche.indexOf("const canonique = slugCourse(c);") < fiche.indexOf("const versInscription"), "`canonique` est lu avant d'être calculé");
  });

  // ── Vue ─────────────────────────────────────────────────────────────────────────────────────
  await test("vue : comptée pour la source relue en base, jamais pour celle qu'annonce le corps", async () => {
    const x = deps();
    assert.deepEqual(await traiterVue(corps(ID_TC), h, x.d), { compte: true, raison: "topchrono" });
    assert.deepEqual(x.comptes, [["topchrono", ID_TC]]);
    const y = deps();
    assert.equal((await traiterVue(corps(ID_AUTRE, { source: "topchrono" }), h, y.d)).compte, false, "une course sans mention est comptée");
    assert.deepEqual(y.comptes, []);
    assert.deepEqual(y.lus, [ID_AUTRE], "la course n'est pas relue en base");
    const z = deps();
    assert.equal((await traiterVue(corps(ID_SAS_SANS_RELEVE), h, z.d)).compte, false, "Sas Depart sans relevé est compté");
  });

  await test("vue : robot, éditeur, local, corps illisible ou trop long, identifiant invalide : rien", async () => {
    const cas: Array<[string, string, ReturnType<typeof entetes>, Opts, string]> = [
      ["robot", corps(ID_TC), entetes({ "user-agent": "Googlebot/2.1", host: "pacevo.fr" }), {}, "robot"],
      ["éditeur", corps(ID_TC), h, { editeur: true }, "éditeur"],
      ["session illisible", corps(ID_TC), h, { editeurLeve: true }, "éditeur"],
      ["local", corps(ID_TC), entetes({ "user-agent": NAVIGATEUR, host: "127.0.0.1:3000" }), {}, "local"],
      ["corps", "{pas du json", h, {}, "corps illisible"],
      ["long", corps(ID_TC, { x: "a".repeat(600) }), h, {}, "corps trop long"],
      ["uuid", corps("https://evil.example"), h, {}, "identifiant invalide"],
    ];
    for (const [nom, b, e, o, raison] of cas) {
      const x = deps(o);
      const r = await traiterVue(b, e, x.d);
      assert.deepEqual(r, { compte: false, raison }, `${nom}`);
      assert.deepEqual(x.comptes, [], `${nom} : compté`);
    }
    const s = deps({ editeurLeve: true });
    await traiterVue(corps(ID_TC), h, s.d);
    assert.ok(s.journal.some((m) => /^Vue : session illisible : /.test(m)), "la panne de session est tue");
  });

  await test("vue : panne de lecture journalisée (passager / refus), exception rattrapée", async () => {
    const p = deps({ lecture: { data: null, error: { message: "erreur de la passerelle amont" }, status: 504 } });
    assert.deepEqual(await traiterVue(corps(ID_TC), h, p.d), { compte: false, raison: "course illisible" });
    assert.match(p.journal[0] ?? "", /^Vue : course illisible \(passager : /);
    const l = deps({ lectureLeve: true });
    assert.equal((await traiterVue(corps(ID_TC), h, l.d)).compte, false);
    assert.ok(l.journal.some((m) => /^Vue : lecture en exception : /.test(m)));
    const c = deps({ compterLeve: true });
    assert.deepEqual(await traiterVue(corps(ID_TC), h, c.d), { compte: false, raison: "comptage échoué" });
    assert.ok(c.journal.some((m) => /^Vue : comptage en exception : /.test(m)));
  });

  await test("course retirée à la demande de Chronométrage.com : ni vue comptée, ni clic ; la sortie renvoie sur /courses", async () => {
    const v = deps();
    assert.deepEqual(await traiterVue(corps(ID_CH_EXCLUE), h, v.d), { compte: false, raison: "course exclue" });
    const s = deps();
    const r = await traiterSortie(q(`race=${ID_CH_EXCLUE}&slug=q-r-10km-1b2c3d4e`), h, s.d);
    assert.deepEqual(r, { statut: 302, destination: "/courses", compte: false, interne: true });
    assert.deepEqual([...v.comptes, ...s.comptes], []);
    // Sans exclusion, la même course serait comptée : la garde est bien ce qui l'écarte.
    const sansListe = deps();
    sansListe.d.exclues = [];
    assert.equal((await traiterVue(corps(ID_CH_EXCLUE), h, sansListe.d)).compte, true);
  });

  // ── TickRace et Chronométrage.com ───────────────────────────────────────────────────────────
  await test("les sources suivies ont chacune une clé admise par la migration 055 et un hôte", () => {
    assert.equal(sourceSuivie("tickrace:trail-x-2027:42:42-km")?.cle, "tickrace");
    assert.equal(sourceSuivie("chronometrage:traildavenas2027:12")?.cle, "chronometrage");
    assert.equal(sourceSuivie("tickracex:y"), null);
    assert.equal(sourceSuivie("dt:x"), null);
    assert.equal(sourceSuivie(null), null);
    const cles = SOURCES_SUIVIES.map((s) => s.cle);
    assert.deepEqual([...cles].sort(), ["chronometrage", "sasdepart", "tickrace", "topchrono"]);
    for (const k of cles) assert.match(k, CLE_SOURCE, `clé « ${k} » refusée par le check de la migration 055`);
  });

  await test("hôtes : le leur, jamais un hôte qui l'imite", () => {
    assert.equal(sourceDuLien("https://www.tickrace.com/courses/x?utm_source=pacevo")?.cle, "tickrace");
    assert.equal(sourceDuLien("https://tickrace.com/courses/x")?.cle, "tickrace");
    assert.equal(sourceDuLien("https://www.chronometrage.com/events/x")?.cle, "chronometrage");
    assert.equal(sourceDuLien("http://inscription.chronometrage.com/")?.cle, "chronometrage");
    assert.equal(sourceDuLien("https://www.topchrono.run/evenements/x/")?.cle, "topchrono");
    assert.equal(sourceDuLien("https://sasdepart.fr/calendrier/")?.cle, "sasdepart");
    for (const u of ["https://chronometrage.com.evil.fr/events/x", "https://evilchronometrage.com/events/x",
      "https://tickrace.com.evil.fr/courses/x", "https://faketickrace.com/courses/x", "https://evil.tickrace.com/courses/x",
      "https://topchrono.run.evil.fr/", "https://notsasdepart.fr/", "javascript:alert(1)//tickrace.com", "ftp://www.tickrace.com/", "", null, 42]) {
      assert.equal(sourceDuLien(u), null, `« ${String(u)} » attribué à une source`);
    }
    for (const u of ["https://www.chronometrage.com/events/a", "https://chronometrage.com./events/a", "https://WWW.Chronometrage.com/fr/events/a/",
      "https://chronometrage.com.evil.fr/events/a", "https://evilchronometrage.com/events/a", "https://www.tickrace.com/courses/a"]) {
      assert.equal(sourceDuLien(u)?.cle === "chronometrage", estAdresseChronometrage(u), `« ${u} » : compteur et mention divergent`);
    }
  });

  await test("clics TickRace et Chronométrage.com : comptés pour eux, destination lue en base", async () => {
    const attendus: Array<[string, string, string]> = [
      [ID_TR, "tickrace", TICK],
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
    assert.equal(destinationSortie(BASE[ID_TR], "source"), TICK);
    assert.equal(destinationSortie(BASE[ID_CH], "source"), "https://www.chronometrage.com/events/traildavenas2027");
  });

  // ── Base et bilan ───────────────────────────────────────────────────────────────────────────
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
    const avant = appels.length;
    assert.equal(await compterSource(faux as never, { source: "Top Chrono!", raceId: ID_TC, type: "vue", url: "/" }), false);
    assert.equal(await compterSource(faux as never, { source: "topchrono", raceId: "x", type: "vue", url: "/" }), false);
    assert.equal(appels.length, avant);
  });

  await test("aucune donnée personnelle : la table n'a que jour, source, course et deux compteurs", () => {
    const sql = sqlSansCommentaires("supabase/migrations/055_compteur_sources_courses.sql");
    const corpsTable = /create table if not exists public\.race_source_stats \(([\s\S]*?)\n\);/.exec(sql)?.[1] ?? "";
    const colonnes = corpsTable.split("\n").map((l) => l.trim()).filter((l) => l && !/^primary key/.test(l)).map((l) => l.split(/\s+/)[0]).sort();
    assert.deepEqual(colonnes, ["clicks", "day", "race_id", "source", "views"]);
    for (const f of ["supabase/migrations/055_compteur_sources_courses.sql", "supabase/migrations/058_plafond_compteur_sources.sql"]) {
      assert.ok(!/\b(ip|user_id|visiteur|empreinte|user_agent|appareil|pays|langue|compte)\b/i.test(sqlSansCommentaires(f)), `${f} : une donnée personnelle est apparue`);
    }
    for (const f of ["src/app/api/courses/sortie/route.ts", "src/app/api/courses/vue/route.ts", "src/lib/races/compteurSources.ts", "src/lib/races/sortieCourse.ts", "src/components/races/CompteurVueSource.tsx"]) {
      const src = sans(f);
      assert.ok(!/x-forwarded-for|x-real-ip|empreinteVisiteur|pseudonymeCompte|user\.id|accept-language|x-vercel-ip/i.test(src), `${f} lit une donnée personnelle`);
      assert.ok(!/\.(insert|upsert|update)\(/.test(src), `${f} écrit ailleurs que par la fonction d'incrément`);
    }
    assert.match(sans("src/components/races/CompteurVueSource.tsx"), /JSON\.stringify\(\{ race: raceId \}\)/);
    assert.match(sans("src/lib/races/compteurSources.ts"), /rpc\("compter_source_course", \{ p_source: e\.source, p_race: e\.raceId, p_type: e\.type \}\)/);
  });

  await test("RLS activée, aucune politique, incrément atomique réservé au service, jour en heure de Paris", () => {
    const sql = readFileSync("supabase/migrations/055_compteur_sources_courses.sql", "utf8");
    assert.match(sql, /alter table public\.race_source_stats enable row level security;/);
    assert.ok(!/create policy/i.test(sql), "une politique ouvre la table");
    assert.match(sql, /revoke all on table public\.race_source_stats from anon, authenticated;/);
    assert.match(sql, /security definer\s+set search_path = public/);
    assert.match(sql, /on conflict \(day, source, race_id\) do update\s+set views\s+= s\.views\s+\+ excluded\.views,\s+clicks = s\.clicks \+ excluded\.clicks;/);
    assert.match(sql, /revoke all on function public\.compter_source_course\(text, uuid, text\) from public, anon, authenticated;/);
    assert.match(sql, /grant execute on function public\.compter_source_course\(text, uuid, text\) to service_role;/);
    assert.ok(!/grant[^;]*to (anon|authenticated)/i.test(sql), "un droit est accordé au public");
    // Le jour du compteur est le jour de PARIS (un clic à 0 h 30 compte pour ce jour-là, pas la veille UTC).
    assert.match(sqlSansCommentaires("supabase/migrations/055_compteur_sources_courses.sql"), /values \(\s*\(now\(\) at time zone 'Europe\/Paris'\)::date,/);
  });

  await test("migration 058 : plafond par jour et par course, sans toucher à la 055 ni ouvrir de droit", () => {
    const sql = sqlSansCommentaires("supabase/migrations/058_plafond_compteur_sources.sql");
    assert.match(sql, /^\s*create or replace function public\.compter_source_course\(p_source text, p_race uuid, p_type text\)/);
    assert.ok(!/create table|alter table|drop |create policy|truncate|delete from/i.test(sql), "la 058 fait plus que remplacer la fonction");
    assert.match(sql, /security definer\s+set search_path = public/);
    assert.match(sql, /values \(\s*\(now\(\) at time zone 'Europe\/Paris'\)::date,/);
    assert.match(sql, new RegExp(`set views\\s+= least\\(s\\.views\\s+\\+ excluded\\.views,\\s+${PLAFOND_JOUR}\\),\\s+clicks = least\\(s\\.clicks \\+ excluded\\.clicks, ${PLAFOND_JOUR}\\);`));
    assert.match(sql, /revoke all on function public\.compter_source_course\(text, uuid, text\) from public, anon, authenticated;/);
    assert.match(sql, /grant execute on function public\.compter_source_course\(text, uuid, text\) to service_role;/);
    assert.ok(!/grant[^;]*to (anon|authenticated)/i.test(sql), "un droit est accordé au public");
  });

  await test("le bilan est réservé à l'administration et dit ce qu'il compte", () => {
    const route = sans("src/app/api/admin/sources-courses/route.ts");
    const get = route.slice(route.indexOf("export async function GET"));
    assert.match(get.slice(0, 300), /const acces = await verdictAdmin\(\);\s*if \(!acces\.ok\)/);
    assert.ok(get.indexOf("verdictAdmin") < get.indexOf("lireBilanSources"), "la lecture précède le contrôle d'accès");
    assert.match(sans("src/app/admin/layout.tsx"), /if \(!estAdmin\(user\?\.email\)\) \{\s*redirect\("\/dashboard"\);/);
    for (const f of ["src/app/api/courses/sortie/route.ts", "src/app/api/courses/vue/route.ts"]) {
      assert.ok(!/race_source_stats|lireBilanSources/.test(sans(f)), `${f} expose le bilan`);
    }
    const page = sans("src/app/admin/sources-courses/page.tsx");
    assert.match(page, /<th className="text-right">Clics vers le site de la source<\/th>/);
    const note = /data-note="perimetre"[\s\S]*?<\/p>/.exec(page)?.[0] ?? "";
    for (const mot of [/indicatifs/, /fiche publique uniquement/, /La liste,\s+la carte et la mention « Source : » \(lien direct\) ne sont pas comptées/, /Sans dédoublonnage/, /\{PLAFOND_JOUR\}/]) {
      assert.match(note, mot, `la note du bilan ne dit pas ${mot}`);
    }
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

  console.log(`\n${passed} test(s) passé(s), ${fails.length} échec(s)`);
  for (const f of fails) console.log(`  ✗ ${f}`);
  if (fails.length) process.exit(1);
})();
