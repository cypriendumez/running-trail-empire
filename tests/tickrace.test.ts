/**
 * Courses reprises de TickRace (accord écrit du 14/12/2026, essai de 6 mois) : les CINQ conditions
 * de l'accord, figées une par une.
 *   1. une seule source (llms-full.txt), relue chaque jour, aucune autre page TickRace lue ;
 *   2. une course sortie de la liste disparaît, mais jamais sur une lecture ratée, un fichier vide
 *      ou tronqué, ni au-delà du seuil de retraits ;
 *   3. le bouton « S'inscrire » mène à la page TickRace avec utm_source=pacevo, query respectée ;
 *   4. ni prix, ni textes, ni photos ; mention « Source : TickRace » vers tickrace.com ; liste
 *      d'exclusion à la demande d'un organisateur ;
 *   5. essai jusqu'au 14/06/2027, noté dans le module source.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  URL_LISTE_TICKRACE, LIEN_MENTION_TICKRACE, FIN_ESSAI_TICKRACE, avecUtmPacevo, lienCourseTickRace, identifiantDeSource,
  identifiantDeLien, estLienTickRacePacevo, mentionTickRace, lireCatalogue, lireFormat, epreuvesDe, courseExclue,
  essaiTickRaceEnCours, nomEvenement, nomEpreuve, TICKRACE_EXCLUES,
} from "../src/lib/races/tickrace";
import { lireListeTickRace, synchroniserTickRace, relireTickRace, seuilRetraits } from "../src/lib/races/tickraceSynchro";
import { SITES_EXCLUS, siteExclu, UA_PACEVOBOT } from "../src/lib/races/robot";
import { pageOfficielle } from "../src/lib/races/veille";
import { lectureAutorisee } from "../src/lib/races/lecturePolie";
import { TACHES } from "../src/lib/cron/supervision";
import { C as T_COURSES } from "../src/app/courses/coursesI18n";
import { RX } from "../src/components/races/racesI18n";

let passed = 0; const fails: string[] = [];
async function test(nom: string, fn: () => void | Promise<void>) {
  try { await fn(); passed++; console.log(`  ✓ ${nom}`); } catch (e) { fails.push(`${nom} — ${(e as Error).message}`); console.log(`  ✗ ${nom}`); }
}
/** Le code sans ses commentaires (sans couper « :// »). */
const codeNu = (f: string) => readFileSync(f, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");

// ── Une liste au format réel de llms-full.txt (relevé le 14/12/2026) ─────────────────────────────
const bloc = (id: string, o: { titre?: string; lieu?: string; sport?: string; formats?: string[] } = {}) => `## ${o.titre ?? `Course ${id} – 13 décembre 2026`}

URL : https://www.tickrace.com/courses/${id}
Lieu : ${o.lieu ?? "Marvejols, 48100, dépt. 48 - Lozère, France"}
Date : 13 décembre 2026
Sport : ${o.sport ?? "Course à pied"}
Formats (${(o.formats ?? []).length || 1}) :
${(o.formats ?? ["  - Corrida 6,5 km — 6.5 km — 61 m D+ — 13 février 2027 — départ 17:00 — 10 €"]).join("\n")}

Description : Ne manquez pas cette course, texte promotionnel à ne jamais reprendre.

Inscription : https://www.tickrace.com/courses/${id}

---

`;
const liste = (...blocs: string[]) => `# TickRace — plateforme d'inscription

Présentation de la plateforme, tarifs (5 % du prix du dossard), à ne pas reprendre.

---

# Catalogue des courses ouvertes (${blocs.length})

${blocs.join("")}## Index par discipline, région et département

- [Trail](https://www.tickrace.com/fr/courses/type/trail)

## À propos de TickRace

TickRace (SAS) est une plateforme web d'inscription.
`;

// ── Fausse base en mémoire (bornes, pages de 1 000, erreurs RETOURNÉES comme Supabase) ─────────
type Ligne = Record<string, unknown>;
function fausseBase(tables: Record<string, Ligne[]>, o: { refuse?: string } = {}) {
  const ecrits: { op: string; table: string; valeurs?: unknown; ids?: unknown[] }[] = [];
  let n = 1000;
  const client = {
    from(table: string) {
      const filtres: ((r: Ligne) => boolean)[] = [];
      let op = "select"; let valeurs: unknown = null; let fenetre: [number, number] | null = null;
      const b = {
        select() { return b; },
        like(k: string, motif: string) { const p = motif.replace(/%$/, ""); filtres.push((r) => String(r[k] ?? "").startsWith(p)); return b; },
        in(k: string, v: unknown[]) { filtres.push((r) => v.map(String).includes(String(r[k]))); return b; },
        eq(k: string, v: unknown) { filtres.push((r) => String(r[k]) === String(v)); return b; },
        gte(k: string, v: string) { filtres.push((r) => String(r[k] ?? "") >= v); return b; },
        order() { return b; },
        range(a: number, z: number) { fenetre = [a, z]; return b; },
        insert(v: Ligne[]) { op = "insert"; valeurs = v; return b; },
        update(v: Ligne) { op = "update"; valeurs = v; return b; },
        delete() { op = "delete"; return b; },
        then(res: (x: { data: unknown; error: unknown; status?: number }) => unknown) {
          const t = (tables[table] ??= []);
          if (o.refuse === `${op}:${table}`) return Promise.resolve(res({ data: null, error: { message: "refus de la base", code: "42501" }, status: 403 }));
          const vise = t.filter((r) => filtres.every((f) => f(r)));
          if (op === "insert") { for (const v of valeurs as Ligne[]) t.push({ id: `id-${n++}`, ...v }); ecrits.push({ op, table, valeurs }); }
          if (op === "update") { for (const r of vise) Object.assign(r, valeurs as Ligne); ecrits.push({ op, table, valeurs, ids: vise.map((r) => r.id) }); }
          if (op === "delete") { tables[table] = t.filter((r) => !vise.includes(r)); ecrits.push({ op, table, ids: vise.map((r) => r.id) }); }
          const servi = fenetre ? vise.slice(fenetre[0], fenetre[1] + 1) : vise;
          return Promise.resolve(res({ data: op === "select" ? servi.slice(0, 1000) : null, error: null, status: 200 }));
        },
      };
      return b;
    },
  };
  return { client: client as never, ecrits, tables };
}
const AUJ = "2026-12-14"; const MAINT = "2026-12-14T04:40:00.000Z";
const geo = async (lieu: string) => (/Place des Consuls/.test(lieu) ? null : { nom: lieu.split(",")[0].trim(), latitude: 44.55, longitude: 3.29 });
const opts = (o: Partial<Parameters<typeof synchroniserTickRace>[2]> = {}) => ({ aujourdhui: AUJ, maintenant: MAINT, ecrire: true, geo, ...o });
const catalogue = (texte: string) => { const c = lireCatalogue(texte); if (!c.ok) throw new Error(c.raison); return c.catalogue; };
const propre = (id: string, sid: string, date: string, o: Ligne = {}) =>
  ({ id, source_id: sid, date, heure_depart: "17:00", name: id, city: "Marvejols", department: "Lozère", distance_km: 6.5, ...o });

(async () => {
  // ═══ CONDITION 1 : une seule source, relue chaque jour, aucune autre page TickRace ═══════════
  await test("1. la seule adresse lue est llms-full.txt : une requête, identifiée, sans suivre de redirection", async () => {
    assert.equal(URL_LISTE_TICKRACE, "https://www.tickrace.com/llms-full.txt");
    const appels: { url: string; init: RequestInit }[] = [];
    const f = (async (url: string, init: RequestInit) => { appels.push({ url, init }); return new Response(liste(bloc("a-2026")), { status: 200 }); }) as unknown as typeof fetch;
    const l = await lireListeTickRace(f);
    assert.equal(l.ok, true);
    assert.deepEqual(appels.map((a) => a.url), [URL_LISTE_TICKRACE], "une seule requête, vers la liste");
    assert.equal(appels[0].init.redirect, "manual", "une redirection mènerait à une AUTRE page TickRace");
    assert.equal(new Headers(appels[0].init.headers).get("User-Agent"), UA_PACEVOBOT);
    // Une redirection n'est pas suivie : rien n'est lu.
    const redir = (async () => new Response(null, { status: 301, headers: { location: "https://www.tickrace.com/fr" } })) as unknown as typeof fetch;
    assert.equal((await lireListeTickRace(redir)).ok, false);
  });

  await test("1. aucun robot de Pacevo n'ouvre une autre page de tickrace.com (liste d'opposition)", async () => {
    assert.ok(SITES_EXCLUS.includes("tickrace.com"), "tickrace.com doit être dans SITES_EXCLUS");
    assert.equal(siteExclu("https://www.tickrace.com/courses/trail-de-najac-najac-2026?utm_source=pacevo"), true);
    assert.equal(await lectureAutorisee("https://www.tickrace.com/courses/x"), false, "la porte polie lirait une page TickRace");
    // La veille ne prend jamais une page TickRace pour la page officielle d'une course.
    assert.equal(pageOfficielle({ site_officiel: null, registration_url: "https://www.tickrace.com/courses/x?utm_source=pacevo" }), null);
    // Le seul fetch du module de synchro vise la liste (ou l'API Géo de l'État), rien d'autre chez TickRace.
    const synchro = codeNu("src/lib/races/tickraceSynchro.ts");
    assert.equal((synchro.match(/tickrace\.com/g) ?? []).length, 1, "une seule adresse TickRace, celle du filtre sur nos liens");
    assert.match(synchro, /await f\(URL_LISTE_TICKRACE,/);
  });

  await test("1. relue CHAQUE JOUR : workflow quotidien → /api/cron/tickrace, supervisé, protégé par CRON_SECRET", () => {
    const wf = readFileSync(".github/workflows/tickrace.yml", "utf8");
    const cron = /^\s*-\s*cron:\s*"([^"]+)"/m.exec(wf)?.[1] ?? "";
    assert.match(cron, /^\d{1,2} \d{1,2} \* \* \*$/, `cadence « ${cron} » : pas tous les jours`);
    assert.match(wf, /https:\/\/pacevo\.fr\/api\/cron\/tickrace"/);
    assert.match(wf, /Authorization: Bearer \$\{CRON_SECRET\}/);
    const t = TACHES.find((x) => x.fichier === "tickrace");
    assert.ok(t && t.parJour === 1, "la tâche doit être suivie dans /admin → Automatisation, 1 fois par jour");
    const route = codeNu("src/app/api/cron/tickrace/route.ts");
    assert.match(route, /req\.headers\.get\("authorization"\) !== `Bearer \$\{attendu\}`/);
    assert.match(route, /if \(bilan\.passager\) await journaliserEchecUneFois\(admin, e\); else await journaliserEchec\(admin, e\);/, "un échec doit aller dans error_logs");
    assert.match(route, /const grave = !!bilan\.erreur && !bilan\.passager;/);
  });

  // ═══ CONDITION 2 : ce qui sort de la liste disparaît, jamais sur une lecture ratée ═══════════
  await test("2. une course sortie de la liste est retirée ; une course passée ne bouge pas", async () => {
    const base = fausseBase({ races: [
      propre("reste", "tickrace:a-2026:6.5:corrida-6-5-km", "2027-02-13"),
      propre("sortie", "tickrace:b-2026:10:10-km", "2027-03-01"),
      propre("passee", "tickrace:c-2026:10:10-km", "2026-11-01"),
      { id: "autre", source_id: "sasdepart:x:10", date: "2027-03-01", name: "autre", inscription_url: "https://www.tickrace.com/courses/d-2026?utm_source=pacevo", registration_url: null },
      { id: "autre-garde", source_id: "sasdepart:y:10", date: "2027-03-01", name: "garde", inscription_url: "https://www.tickrace.com/courses/a-2026?utm_source=pacevo", registration_url: null },
    ] });
    const b = await synchroniserTickRace(base.client, catalogue(liste(bloc("a-2026"))), opts());
    assert.equal(b.erreur, undefined, b.erreur);
    const ids = base.tables.races.map((r) => r.id);
    assert.ok(!ids.includes("sortie"), "la course sortie de la liste est restée au calendrier");
    assert.ok(ids.includes("reste") && ids.includes("passee"));
    assert.equal(base.tables.races.find((r) => r.id === "autre")!.inscription_url, null, "le lien TickRace d'une course retirée est resté");
    assert.ok(base.tables.races.find((r) => r.id === "autre-garde")!.inscription_url, "le lien d'un événement encore proposé a été effacé");
    assert.deepEqual([b.retirees, b.liensRetires], [1, 1]);
  });

  await test("2. lecture ratée, fichier vide, tronqué ou incomplet : RIEN n'est écrit ni retiré", async () => {
    const lignes = () => [propre("x", "tickrace:b-2026:10:10-km", "2027-03-01")];
    const cas: [string, () => Promise<{ ok: true; texte: string } | { ok: false; raison: string; passager: boolean }>][] = [
      ["réseau", async () => ({ ok: false, raison: "fetch failed", passager: true })],
      ["vide", async () => ({ ok: true, texte: "" })],
      ["tronqué", async () => ({ ok: true, texte: liste(bloc("a-2026"), bloc("b-2026")).split("## Index")[0] })],
      ["incomplet", async () => ({ ok: true, texte: liste(bloc("a-2026"), bloc("b-2026")).replace("ouvertes (2)", "ouvertes (3)") })],
      ["sans en-tête", async () => ({ ok: true, texte: liste(bloc("a-2026")).replace("# Catalogue des courses ouvertes", "# Courses") })],
      ["catalogue vide", async () => ({ ok: true, texte: liste() })],
    ];
    for (const [nom, lire] of cas) {
      const base = fausseBase({ races: lignes() });
      const r = await relireTickRace(base.client, opts(), lire);
      assert.ok(r.erreur, `${nom} : aucune erreur signalée`);
      assert.deepEqual(base.ecrits, [], `${nom} : quelque chose a été écrit ou retiré`);
      assert.equal(base.tables.races.length, 1, `${nom} : la course a disparu`);
    }
    assert.equal(lireCatalogue(liste(bloc("a-2026"))).ok, true, "la liste complète doit passer");
  });

  await test("2. au-delà du seuil de retraits, rien n'est retiré et l'erreur est grave", async () => {
    const six = Array.from({ length: 6 }, (_, i) => propre(`p${i}`, `tickrace:e${i}-2026:10:10-km`, "2027-03-01"));
    const base = fausseBase({ races: six });
    const b = await synchroniserTickRace(base.client, catalogue(liste(bloc("a-2026"))), opts());
    assert.match(String(b.erreur), /ARRÊT des retraits/);
    assert.notEqual(b.passager, true, "un seuil dépassé n'est pas passager : il doit rougir");
    assert.equal(base.ecrits.filter((e) => e.op === "delete").length, 0);
    assert.equal(base.tables.races.filter((r) => String(r.id).startsWith("p")).length, 6);
    assert.equal(seuilRetraits(6), 5); assert.equal(seuilRetraits(40), 20);
  });

  await test("2. à blanc : le plan est calculé, rien n'est écrit", async () => {
    const base = fausseBase({ races: [propre("sortie", "tickrace:b-2026:10:10-km", "2027-03-01")] });
    const b = await synchroniserTickRace(base.client, catalogue(liste(bloc("a-2026"))), opts({ ecrire: false }));
    assert.deepEqual([b.nouvelles, b.aRetirer], [1, 1]);
    assert.deepEqual(base.ecrits, []);
  });

  // ═══ CONDITION 3 : « S'inscrire » → la page TickRace, avec utm_source=pacevo ══════════════════
  await test("3. utm_source=pacevo ajouté proprement : query et ancre gardées, jamais doublé", () => {
    assert.equal(avecUtmPacevo("https://www.tickrace.com/courses/a-2026"), "https://www.tickrace.com/courses/a-2026?utm_source=pacevo");
    assert.equal(avecUtmPacevo("https://www.tickrace.com/courses/a-2026?lang=fr#formats"), "https://www.tickrace.com/courses/a-2026?lang=fr&utm_source=pacevo#formats");
    assert.equal(avecUtmPacevo("https://www.tickrace.com/courses/a?utm_source=autre&x=1"), "https://www.tickrace.com/courses/a?utm_source=pacevo&x=1");
    for (const p of [null, 42, "", "javascript:alert(1)", "ftp://x", "pas une adresse"]) assert.equal(avecUtmPacevo(p), null);
    assert.equal(lienCourseTickRace("trail-de-najac-najac-2026"), "https://www.tickrace.com/courses/trail-de-najac-najac-2026?utm_source=pacevo");
    for (const p of ["", "A-Maj", "a/b", "../x", "a?b", "https://evil.com", "-a", "a--b", 7]) assert.equal(lienCourseTickRace(p), null, `lien fabriqué depuis ${String(p)}`);
  });

  await test("3. une course ajoutée et un lien complété mènent à la page TickRace avec utm_source=pacevo", async () => {
    const base = fausseBase({ races: [
      { id: "deja", source_id: "sasdepart:x:22", date: "2027-02-13", city: "Mende", department: "Lozère", distance_km: 22, name: "Autre nom", inscription_url: null, registration_url: null },
    ] });
    const texte = liste(bloc("a-2026"), bloc("m-2027", { lieu: "Mende, 48000, dépt. 48 - Lozère, France", formats: ["  - Trail 22 km — 22 km — 13 février 2027 — départ 09:00 — 20 €"] }));
    await synchroniserTickRace(base.client, catalogue(texte), opts());
    const ajout = base.tables.races.find((r) => r.source_id === "tickrace:a-2026:6.5:corrida-6-5-km")!;
    for (const k of ["inscription_url", "registration_url"]) {
      const u = new URL(String(ajout[k]));
      assert.equal(u.origin + u.pathname, "https://www.tickrace.com/courses/a-2026", `${k} ne mène pas à la page de la course`);
      assert.equal(u.searchParams.get("utm_source"), "pacevo", `${k} sans utm_source=pacevo`);
    }
    // Pas de doublon : la course déjà présente (même date, commune, distance) reçoit seulement le lien.
    assert.equal(base.tables.races.filter((r) => r.date === "2027-02-13" && r.distance_km === 22).length, 1, "doublon créé");
    const deja = base.tables.races.find((r) => r.id === "deja")!;
    assert.ok(estLienTickRacePacevo(deja.inscription_url), "le lien d'inscription manquant n'a pas été complété");
  });

  // ═══ CONDITION 4 : ni prix, ni textes, ni photos ; mention ; exclusion ═════════════════════════
  await test("4. aucune donnée hors faits : ni prix, ni description, ni image ; une ligne = nom, date, lieu, distance", async () => {
    assert.deepEqual(lireFormat("  - Ekiden — marathon en relais à 6 — 42.195 km — 15 mai 2027 — départ 19:00 — 15 €"),
      { nom: "Ekiden — marathon en relais à 6", km: 42.195, dplus: null, date: "2027-05-15", heure: "19:00" });
    // Un format sans distance ni date : le prix suit directement le nom, il ne doit pas s'y coller.
    assert.equal(lireFormat("  - Raid des Pitchounets 2h max — 20 €")?.nom, "Raid des Pitchounets 2h max");
    assert.doesNotMatch(JSON.stringify(lireFormat("  - Solo — 8.33 €")), /€|8\.33/);
    const base = fausseBase({ races: [] });
    await synchroniserTickRace(base.client, catalogue(liste(bloc("a-2026"))), opts());
    const [l] = base.tables.races;
    assert.deepEqual(Object.keys(l).sort(), ["city", "date", "date_confirmee", "department", "distance_km", "elevation_gain_m", "heure_depart", "id",
      "inscription_url", "latitude", "longitude", "name", "organization", "region", "registration_url", "source_createur", "source_date_maj",
      "source_id", "source_maj_at", "type"]);
    const tout = JSON.stringify(l);
    assert.doesNotMatch(tout, /€|promotionnel|Description|\.(jpe?g|png|webp)/i, "un prix, un texte ou une image a été repris");
    assert.deepEqual([l.name, l.date, l.city, l.distance_km, l.elevation_gain_m, l.heure_depart, l.source_createur],
      ["Course a-2026 – Corrida 6,5 km", "2027-02-13", "Marvejols", 6.5, 61, "17:00", "TickRace"]);
  });

  await test("4. mention « Source : TickRace » vers tickrace.com : fiche publique, API de détail, panneau, 5 langues", () => {
    assert.equal(LIEN_MENTION_TICKRACE, "https://www.tickrace.com/");
    assert.deepEqual(mentionTickRace({ source_id: "tickrace:a-2026:10:x" }), { lien: "https://www.tickrace.com/" });
    assert.deepEqual(mentionTickRace({ source_id: "sasdepart:x:1", inscription_url: "https://www.tickrace.com/courses/a-2026?utm_source=pacevo" }), { lien: "https://www.tickrace.com/" });
    assert.equal(mentionTickRace({ source_id: "sasdepart:x:1", inscription_url: "https://www.klikego.com/x" }), null);
    for (const p of ["tickrace::1", "tickrace:A b:1", "tickrace:../x:1", "TICKRACE:a:1", null]) assert.equal(mentionTickRace({ source_id: p }), null, `mention sur ${p}`);
    const page = codeNu("src/app/courses/[slug]/page.tsx");
    assert.match(page, /const tickrace = mentionTickRace\(c as/);
    assert.match(page, /data-source="tickrace">\s*\{t\("tickrace\.source"\)\}\{" "\}\s*<a href=\{tickrace\.lien\}[^>]*>TickRace<\/a>/);
    assert.match(codeNu("src/app/api/races/detail/route.ts"), /\.\.\.\(tickrace \? \{ mention_tickrace: tickrace \} : \{\}\)/);
    assert.match(codeNu("src/components/races/RacesHub.tsx"), /data-source="tickrace">\s*\{d\["tickrace\.source"\]\}\{" "\}\s*<a href=\{m\.lien\}[^>]*>TickRace<\/a>/);
    for (const lang of ["fr", "en", "de", "es", "pt"] as const) {
      assert.ok((T_COURSES as Record<string, Record<string, string>>)[lang]?.["tickrace.source"], `fiche publique : « tickrace.source » manque en ${lang}`);
      assert.ok((RX as Record<string, Record<string, string>>)[lang]?.["tickrace.source"], `panneau : « tickrace.source » manque en ${lang}`);
    }
  });

  await test("4. retrait à la demande d'un organisateur : la liste d'exclusion retire et n'ajoute plus", async () => {
    assert.ok(Array.isArray(TICKRACE_EXCLUES));
    assert.equal(courseExclue("trail-de-najac-najac-2027", ["trail-de-najac-najac-2026"]), true, "l'exclusion couvre les éditions suivantes");
    assert.equal(courseExclue("trail-de-najac-najac-2026", ["trail-des-colombes-colombies"]), false);
    const base = fausseBase({ races: [propre("exclue", "tickrace:a-2026:6.5:corrida-6-5-km", "2027-02-13")] });
    const b = await synchroniserTickRace(base.client, catalogue(liste(bloc("a-2026"))), opts({ exclues: ["a"] }));
    assert.equal(b.nouvelles, 0);
    assert.equal(base.tables.races.length, 0, "la course exclue est restée au calendrier");
  });

  await test("tri : course à pied seulement, ni relais, ni rando, ni enfants, ni VTT ; lieu jamais deviné", async () => {
    const e = catalogue(liste(
      bloc("t-2027", { sport: "Trail", formats: [
        "  - Trail 13 km — 13 km — 510 m D+ — 21 mars 2027 — départ 10:15 — 16 €",
        "  - Randonnée 11 km — 11 km — 300 m D+ — 21 mars 2027 — départ 09:30 — 8 €",
        "  - Relais 24 km à deux — 24 km — 1000 m D+ — 21 mars 2027 — départ 09:30 — 14 €",
        "  - Course enfants — 2 km — 2 km — 21 mars 2027 — départ 11:00 — 0 €",
        "  - Vieux format — 10 km — 21 mars 2025 — départ 11:00 — 5 €",
      ] }),
      bloc("v-2027", { sport: "VTT", formats: ["  - Vétathlon — Solo — 29.5 km — 4 avril 2027 — départ 14:00 — 13 €"] }),
      bloc("r-2027", { sport: "Raid multisport", formats: ["  - Solo — 36 km — 650 m D+ — 25 juillet 2027 — départ 13:01 — 0 €"] }),
    )).evenements;
    assert.deepEqual([epreuvesDe(e[2], [], AUJ).epreuves.length, epreuvesDe(e[2], [], AUJ).ecarts.sport], [0, 1], "un raid multisport est entré au calendrier");
    const r = epreuvesDe(e[0], [], AUJ);
    assert.deepEqual(r.epreuves.map((x) => [x.km, x.trail, x.date]), [[13, true, "2027-03-21"]]);
    assert.deepEqual(r.ecarts, { passee: 1, sport: 0, format: 3, sansDistance: 0, sansDate: 0, exclue: 0 });
    assert.equal(epreuvesDe(e[1], [], AUJ).epreuves.length, 0);
    const base = fausseBase({ races: [] });
    const b = await synchroniserTickRace(base.client, catalogue(liste(bloc("n-2026", { lieu: "Place des Consuls, 12100, dépt. 12 - Aveyron, France" }))), opts());
    assert.deepEqual([b.sansCommune, b.nouvelles, base.tables.races.length], [1, 0, 0], "une épreuve sans commune identifiée a été ajoutée");
    assert.equal(nomEvenement("Trail de Najac 2026 - 1ère édition au cœur de l'Aveyron"), "Trail de Najac");
    assert.equal(nomEpreuve("Entrainement Hivernal Marvejols-Mende", "Entrainement Hivernal du Marvejols-Mende"), "Entrainement Hivernal du Marvejols-Mende");
    assert.equal(nomEpreuve("Le Trailou", "Trail 24 km"), "Le Trailou – Trail 24 km");
    assert.equal(nomEpreuve("Le Trailou", "24km"), "Le Trailou");
    assert.equal(identifiantDeSource("tickrace:a-2026:10:x"), "a-2026");
    assert.equal(identifiantDeLien("https://evil.com/courses/a-2026"), null);
  });

  await test("une course déjà reprise n'est jamais réinsérée ; sa date suit TickRace ; une base qui refuse est signalée", async () => {
    const base = fausseBase({ races: [propre("deja", "tickrace:a-2026:6.5:corrida-6-5-km", "2027-02-12", { heure_depart: "17:00:00" })] });
    const b = await synchroniserTickRace(base.client, catalogue(liste(bloc("a-2026"))), opts());
    assert.deepEqual([b.nouvelles, b.dejaReprises, b.misesAJour], [0, 1, 1]);
    assert.equal(base.tables.races.length, 1);
    assert.equal(base.tables.races[0].date, "2027-02-13");
    assert.equal(base.tables.races[0].heure_depart, "17:00:00", "« 17:00:00 » et « 17:00 » sont la même heure");
    const refus = fausseBase({ races: [] }, { refuse: "insert:races" });
    const r = await synchroniserTickRace(refus.client, catalogue(liste(bloc("a-2026"))), opts());
    assert.match(String(r.erreur), /ajout refusé/);
    assert.equal(r.passager, false);
  });

  // ═══ CONDITION 5 : essai de 6 mois, fin le 14/06/2027 ════════════════════════════════════════
  await test("5. essai jusqu'au 14/06/2027, noté dans le module ; après, plus aucun ajout", async () => {
    assert.equal(FIN_ESSAI_TICKRACE, "2027-06-14");
    assert.match(readFileSync("src/lib/races/tickrace.ts", "utf8"), /ESSAI DE 6 MOIS : du 14\/12\/2026 au 14\/06\/2027/);
    assert.equal(essaiTickRaceEnCours("2027-06-14"), true);
    assert.equal(essaiTickRaceEnCours("2027-06-15"), false);
    const texte = liste(bloc("a-2026", { formats: ["  - Corrida — 10 km — 13 février 2028 — départ 17:00 — 10 €"] }));
    const base = fausseBase({ races: [] });
    const b = await synchroniserTickRace(base.client, catalogue(texte), opts({ aujourdhui: "2027-06-15" }));
    assert.equal(b.essaiTermine, true);
    assert.equal(base.tables.races.length, 0, "une course a été ajoutée après la fin de l'essai");
  });

  console.log(`\n${passed} réussi(s), ${fails.length} échec(s)`);
  if (fails.length) { for (const f of fails) console.log(`  ✗ ${f}`); process.exit(1); }
})();
