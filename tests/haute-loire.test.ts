/**
 * LES TROIS CONDITIONS DU DÉPARTEMENT DE LA HAUTE-LOIRE (accord écrit du 07/12/2026).
 *
 * Le Département a accepté que ses itinéraires (API Geotrek du PDESI, CC BY-ND 4.0) entrent au catalogue, à trois
 * conditions :
 *  1. citer l'ORIGINE (« Département de la Haute-Loire ») ET la PROPRIÉTÉ (l'intercommunalité, champ `structure`)
 *     sur chaque fiche, dans chaque GPX et dans les mentions ;
 *  2. garder le NOM et le NUMÉRO tels quels (« T01 - … ») — l'import ajoutait la commune aux noms courts :
 *     « VTT240 » était devenu « VTT240 · Saint-Privat-d'Allier » ;
 *  3. reprendre leurs MISES À JOUR (`update_datetime`, `impracticable`) alors que `cheminFige` figeait tout :
 *     relecture hebdomadaire qui masque un itinéraire impraticable, retiré ou republié, sans jamais changer
 *     nous-mêmes le chemin ni la distance ; une lecture ratée ou vide ne retire rien. Relevé du 14/12/2026 :
 *     « VTT240 » avait déjà disparu de l'API, et le champ `impracticable` y est apparu après l'import.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import {
  HAUTE_LOIRE_STRUCTURES, proprietaireDe, nomHauteLoire, distanceDuDepartement, empreinteTrace, validerListe, ErreurLectureHL,
  etatsHL, modifiees, tourDeRole, semaineDe, arretSiTropDeMasques, seuilMasques, seuilDemande, appliquerEtats, traceMasque, lireListe, lireChemins, estFicheHL, URL_LISTE,
  type FicheHL, type ItineraireApi, type EtatLu,
} from "../src/lib/parcours/hauteLoire";
import { lireHauteLoire } from "../scripts/parcours-sources-ouvertes";
import { champsHauteLoire, lireSource, aComparerAuDepart, dejaAuCatalogue } from "../scripts/parcours-importer";
import { SOURCES_OUVERTES } from "../scripts/parcours-sources-ouvertes";
import { planReprise } from "../scripts/parcours-haute-loire-reprendre";
import { auditer } from "../scripts/parcours-auditer";
import { creditTrace, mentionCourte, creditExporte, creditCcByNd, traceModifie, LICENCE_CC_BY_ND, LIEN_CC_BY_ND } from "../src/components/parcours/creditTrace";
import { PX } from "../src/components/parcours/parcoursI18n";
import { cleHauteLoireDuCatalogue } from "../src/lib/parcours/catalogue";

let ok = 0;
const echecs: string[] = [];
const enAttente: (() => Promise<void>)[] = [];
function test(nom: string, fn: () => void | Promise<void>) {
  enAttente.push(async () => {
    try { await fn(); ok++; console.log(`  ✓ ${nom}`); }
    catch (e) { echecs.push(`${nom} — ${(e as Error).message.split("\n")[0]}`); console.log(`  ✗ ${nom}`); }
  });
}
/** Le code sans ses commentaires (sans couper « :// »), pour viser le site d'appel. */
const nu = (f: string) => readFileSync(f, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").split("\n").map((l) => l.replace(/(^|[^:])\/\/.*$/, "$1")).join("\n");

// Un itinéraire tel que l'API Geotrek du Département le sert.
const GEO = { type: "LineString", coordinates: [[3.9, 45.0, 800], [3.91, 45.0, 820]] };
const objet = (props: Record<string, unknown>, geometry: unknown = GEO) => ({ geometry, properties: {
  uuid: "u-1", id: 1, name: { fr: "T01 - Suc de Chapteuil", en: "" }, published: { fr: true }, structure: 4, practice: 6, networks: [],
  length_2d: 10606.2, update_datetime: "2026-10-20T17:30:41+02:00", impracticable: false, ...props } });
const api = (o: Partial<ItineraireApi> = {}): ItineraireApi => ({ id: 1, uuid: "u-1", name: { fr: "T01 - Suc de Chapteuil" }, structure: 4, practice: 6,
  networks: [], published: { fr: true }, length_2d: 10606.2, update_datetime: "2026-10-20T17:30:41+02:00", impracticable: false, ...o });
const fiche = (o: Partial<FicheHL> = {}): FicheHL => ({ osm_id: 9_600_000_001, cle_source: "ouv-haute-loire-u-1", nom: "T01 - Suc de Chapteuil", distance_km: 10.61,
  licence: "CC BY-ND 4.0", proprietaire: "CC Mézenc Loire Meygal", maj_source: "2026-10-20T17:30:41+02:00", empreinte_source: empreinteTrace(GEO), ...o });

const catalogue = JSON.parse(readFileSync("data/parcours_certifies.json", "utf8")) as Record<string, unknown>[];
const hl = catalogue.filter(estFicheHL);
const deploye = (JSON.parse(gunzipSync(readFileSync("data/parcours_certifies.min.json.gz")).toString("utf8")) as Record<string, unknown>[]).filter(estFicheHL);

// ─── 1. Origine ET propriété ────────────────────────────────────────────────────────────────────────
test("condition 1 : l'import porte le PROPRIÉTAIRE (champ structure) jusqu'à la fiche", () => {
  const [c] = lireHauteLoire([objet({})] as never[]);
  assert.equal(c.hauteLoire?.proprietaire, "CC Mézenc Loire Meygal", "le propriétaire n'est pas lu du champ structure");
  assert.equal(lireHauteLoire([objet({ structure: 1 })] as never[]).length, 0, "le CDRP43 (FFRandonnée) entre comme propriétaire");
  assert.equal(proprietaireDe(999), null, "une structure inconnue reçoit un propriétaire");
  assert.equal(proprietaireDe(2), "CD43");
  const src = SOURCES_OUVERTES.find((s) => s.cle === "haute-loire")!;
  const lu = lireSource(src, [objet({ structure: 109 })] as never[], { avecPr: false }).candidats[0];
  assert.deepEqual(champsHauteLoire(lu), { nom: "T01 - Suc de Chapteuil", proprietaire: "CC Rives du Haut Allier",
    maj_source: "2026-10-20T17:30:41+02:00", empreinte_source: empreinteTrace(GEO) }, "lireSource perd le propriétaire, la version ou l'empreinte");
  // Le site d'appel : la fiche acceptée reçoit ces champs.
  assert.match(nu("scripts/parcours-importer.ts"), /if \(c\.hauteLoire\) Object\.assign\(m, champsHauteLoire\(c\)\);/, "l'import n'écrit plus le propriétaire sur la fiche");
});

test("condition 1 : la fiche servie et le GPX citent l'origine ET le propriétaire", () => {
  // Le fichier déployé garde le champ ; la route le rend ; la carte l'affiche dans les 5 langues.
  assert.match(nu("scripts/parcours-compacter.ts"), /"proprietaire", "maj_source", "empreinte_source"/, "le compacteur jette le propriétaire (la production ne le verrait pas)");
  assert.match(nu("src/app/api/parcours/route.ts"), /\.\.\.\(p\.proprietaire \? \{ proprietaire: p\.proprietaire \} : \{\}\)/, "la route ne rend plus le propriétaire");
  assert.match(nu("src/components/parcours/ParcoursBrowser.tsx"), /\{p\.proprietaire && \([\s\S]{0,200}\{L\["proprietaire"\]\} : \{p\.proprietaire\}/, "la carte d'un parcours n'affiche pas le propriétaire");
  for (const [lang, d] of Object.entries(PX)) assert.ok(d["proprietaire"]?.length > 3, `libellé « propriétaire » absent en ${lang}`);
  const p = { osm_type: "ouvert", source: "Département de la Haute-Loire, itinéraires du PDESI (12/2026)", licence: "CC BY-ND 4.0", proprietaire: "Auzon Communauté" };
  const credit = creditTrace(p) ?? "";
  assert.match(credit, /^Tracé : Département de la Haute-Loire[^—]*— propriété : Auzon Communauté — CC BY-ND 4\.0 \(https:\/\/creativecommons\.org\/licenses\/by-nd\/4\.0\/\)/, `crédit du GPX : ${credit}`);
  assert.doesNotMatch(creditTrace({ osm_type: "ign", source: "IGN, BD TOPO® (11/2026)", licence: "Licence Ouverte 2.0" }) ?? "", /propriété/, "une autre source reçoit une propriété inventée");
  assert.match(nu("src/components/parcours/ParcoursBrowser.tsx"), /buildGpx\(p\.nom, coords, creditTrace\(p\)\)/, "le GPX n'est plus écrit avec le crédit complet");
});

test("condition 1 : la carte « Tracer » cite l'origine et la propriété (fiche, liste, GPX)", () => {
  const p = { osm_type: "ouvert", source: "Département de la Haute-Loire, itinéraires du PDESI (12/2026)", licence: "CC BY-ND 4.0", proprietaire: "CC des SUCS" };
  assert.equal(mentionCourte(p), "Département de la Haute-Loire · CC des SUCS · CC BY-ND 4.0", "la mention courte de la liste (origine, propriétaire, licence)");
  assert.equal(mentionCourte({ ...p, licence: "ODbL 1.0" }), undefined, "une mention courte pour une autre licence");
  const tb = nu("src/components/trail/TrailBuilder.tsx");
  // La fiche d'un parcours touché sur la carte : la ligne Propriété (libellé traduit dans les 5 langues).
  assert.match(tb, /\{choisi\.proprietaire && <p [^>]*>\{P\["proprietaire"\]\} : \{choisi\.proprietaire\}<\/p>\}/, "la fiche de la carte « Tracer » ne cite pas le propriétaire");
  for (const l of ["fr", "en", "de", "es", "pt"] as const) assert.ok((PX[l] as Record<string, string>)["proprietaire"], `libellé « proprietaire » absent en ${l}`);
  // La liste « autour d'ici » : origine et propriétaire des fiches CC BY-ND.
  assert.match(tb, /propositions\.map\(\(p\) => \{[\s\S]{0,2500}\{mentionCourte\(p\) && <span [^>]*>\{mentionCourte\(p\)\}<\/span>\}/, "la liste « autour d'ici » ne cite ni l'origine ni le propriétaire");
  // Le GPX du builder porte le crédit du parcours chargé.
  assert.match(tb, /function buildGPX\(name: string, pts: LatLng\[\], elevations: number\[\], credit\?: string\)[\s\S]{0,900}<desc>\$\{echapperXml\(credit\)\}<\/desc>/, "buildGPX n'écrit pas le crédit");
  const handler = tb.slice(tb.indexOf("const handler = (e: Event)"), tb.indexOf('window.addEventListener("te:loadRoute", handler)'));
  assert.match(handler, /handleLoadRoute\(\{[\s\S]*\}\);[\s\S]*setCreditCharge\(creditTrace\(detail\)\);/, "le parcours chargé depuis la liste ne garde pas son crédit (ou handleLoadRoute l'efface après)");
  // Le crédit s'efface avec le tracé (Effacer, chargement d'un parcours enregistré), revient avec « Annuler ».
  const clear = tb.slice(tb.indexOf("const handleClear = useCallback("), tb.indexOf("// ── GPX export"));
  assert.match(clear, /redo: redoStack, profil, distance, credit: creditCharge,/, "la photo d'Effacer ne garde pas le crédit");
  assert.match(clear, /onClick: \(\) => \{[\s\S]*setCreditCharge\(photo\.credit\);[\s\S]*\}/, "Annuler ne rend pas le crédit");
  assert.match(clear.slice(clear.indexOf("reperesRef.current = [];")), /setRouteName\(""\);\s*setCreditCharge\(undefined\);/, "Effacer garde le crédit du parcours effacé");
  const charge = tb.slice(tb.indexOf("const handleLoadRoute = useCallback("), tb.indexOf("const handleLoadRoute = useCallback(") + 1500);
  assert.match(charge, /setRouteName\(route\.name\);\s*setCreditCharge\(undefined\);/, "un parcours enregistré rechargé garde le crédit du précédent");
  assert.match(charge, /const charges = \{ \[cleTroncon\(a, b\)\]: pts\.slice\(1\) \};\s*tronconsCharges\.current = charges;\s*setTroncons\(charges\);/);
  // Tracé changé après chargement : le crédit le dit.
  assert.match(tb, /const gpx = buildGPX\(name, allPoints, elevations, creditExporte\(creditCharge, traceModifie\(troncons, tronconsCharges\.current\)\)\);/, "l'export GPX ne dit pas que le tracé a été modifié");
  const t1 = [{ lat: 1, lng: 1 }], t2 = [{ lat: 2, lng: 2 }];
  assert.equal(traceModifie({ a: t1 }, { a: t1 }), false, "un tracé intact passe pour modifié");
  assert.equal(traceModifie({ a: t1, b: t2 }, { a: t1 }), true, "un point ajouté ne compte pas");
  assert.equal(traceModifie({ a: t2 }, { a: t1 }), true, "un tronçon recalculé ne compte pas");
  assert.equal(traceModifie({ a: t1 }, null), true);
  assert.equal(creditExporte("Tracé : X", true), "Tracé : X (modifié par l'utilisateur)");
  assert.equal(creditExporte("Tracé : X", false), "Tracé : X");
  assert.equal(creditExporte(undefined, true), undefined, "un tracé dessiné reçoit un crédit");
  // Enregistrer une copie CC BY-ND : refusé (aucun champ de user_routes ni du navigateur ne garderait la mention).
  const credit = creditTrace(p)!;
  assert.equal(creditCcByNd(credit), true, "le crédit CC BY-ND n'est pas reconnu");
  assert.equal(creditCcByNd(creditTrace({ ...p, licence: "Licence Ouverte 2.0", proprietaire: undefined })), false);
  assert.equal(creditCcByNd(undefined), false);
  const save = tb.slice(tb.indexOf("const handleSave = useCallback("), tb.indexOf("// ── Load saved routes"));
  const iRefus = save.search(/if \(creditCcByNd\(creditCharge\)\) \{ toast\.error\(d\["t\.saveNd"\]/), iEnvoi = save.indexOf('fetch("/api/routes"');
  assert.ok(iRefus > 0 && iRefus < iEnvoi, "une copie CC BY-ND s'enregistre sans sa mention");
  const tr = readFileSync("src/components/trail/trailI18n.ts", "utf8");
  assert.equal((tr.match(/"t\.saveNd": "[^"]*Haute-Loire[^"]*GPX[^"]*"/g) ?? []).length, 5, "le refus n'est pas expliqué dans les 5 langues");
  // ParcoursBrowser envoie source, licence et propriétaire avec le tracé.
  const pb = nu("src/components/parcours/ParcoursBrowser.tsx");
  assert.match(pb, /new CustomEvent\("te:loadRoute", \{ detail: \{[^}]*osm_type: p\.osm_type, source: p\.source, licence: p\.licence, proprietaire: p\.proprietaire \} \}\)/, "te:loadRoute ne transporte pas l'attribution");
});

test("licence À L'ÉCRAN (mail au Département du 03/12/2026) : CC BY-ND 4.0 et son lien, liste, fiche Tracer, « autour d'ici »", () => {
  assert.equal(LIEN_CC_BY_ND, "https://creativecommons.org/licenses/by-nd/4.0/deed.fr");
  assert.equal(LICENCE_CC_BY_ND, "CC BY-ND 4.0");
  const lien = String.raw`<a href=\{LIEN_CC_BY_ND\} target="_blank" rel="license noopener noreferrer"[^>]*>\{LICENCE_CC_BY_ND\}<\/a>`;
  // 1. La carte de la liste : un lien, HORS du bouton de la carte (un lien dans un bouton est du HTML invalide).
  const pb = nu("src/components/parcours/ParcoursBrowser.tsx");
  const apresCarte = pb.slice(pb.indexOf("</button>", pb.indexOf("{L[\"proprietaire\"]} : {p.proprietaire}")));
  assert.match(apresCarte, new RegExp(String.raw`^</button>\s*(?:\{\}\s*)?\{p\.licence === LICENCE_CC_BY_ND && \(\s*<p [^>]*>\s*\{L\["licence"\]\} : ` + lien), "la carte de la liste n'affiche pas la licence et son lien");
  // 2. La fiche ouverte sur la carte « Tracer ».
  const tb = nu("src/components/trail/TrailBuilder.tsx");
  assert.match(tb, new RegExp(String.raw`\{choisi\.licence === LICENCE_CC_BY_ND && <p [^>]*>\{P\["licence"\]\} : ` + lien + "</p>\\}"), "la fiche Tracer n'affiche pas la licence et son lien");
  // 3. « Autour d'ici » : la mention courte porte la licence (texte : la ligne est un bouton).
  assert.ok(mentionCourte({ licence: "CC BY-ND 4.0", source: "Département de la Haute-Loire, PDESI", proprietaire: "CAPEV" })?.endsWith(" · CC BY-ND 4.0"), "la liste « autour d'ici » ne cite pas la licence");
  for (const l of ["fr", "en", "de", "es", "pt"] as const) assert.ok((PX[l] as Record<string, string>)["licence"], `libellé « licence » absent en ${l}`);
});

test("condition 1 : mentions légales (5 langues), data/LICENCE.md et pied de page citent les propriétaires", () => {
  const legal = readFileSync("src/app/legalI18n.ts", "utf8");
  assert.equal((legal.match(/"Département de la Haute-Loire[^"]*CC BY-ND 4\.0[^"]*(appartient à la collectivité|belongs to the local authority|gehört der Gebietskörperschaft|pertenece a la entidad local|pertence à entidade local)[^"]*GPX/g) ?? []).length, 5,
    "une langue des mentions légales ne cite pas le propriétaire de chaque itinéraire");
  const licence = readFileSync("data/LICENCE.md", "utf8");
  for (const nom of Object.values(HAUTE_LOIRE_STRUCTURES))
    assert.ok(licence.replace(/\s+/g, " ").includes(nom), `data/LICENCE.md ne cite pas ${nom}`);
  assert.match(licence, /champ `proprietaire`/);
  const pied = readFileSync("src/components/parcours/parcoursI18n.ts", "utf8");
  assert.equal((pied.match(/"attrPost": "[^"]*Haute-Loire \(CC BY-ND 4\.0, [^"]*ODbL\) [^"]*(propriétaires|own|gehören|propietarias|proprietárias)/g) ?? []).length, 5, "le pied de la page Parcours ne cite pas les propriétaires dans une langue");
});

test("condition 1 : chaque propriétaire est nommé TEL QUE l'API /structure/ le donne (relevé daté du 14/12/2026)", () => {
  const releve = JSON.parse(readFileSync("tests/fixtures/haute-loire-structure-2026-12-14.json", "utf8")) as
    { releve_le: string; count: number; next: unknown; results: { id: number; name: string }[] };
  assert.equal(releve.releve_le, "2026-12-14");
  assert.equal(releve.results.length, releve.count, "relevé tronqué");
  assert.equal(releve.next, null, "relevé incomplet (page suivante)");
  const parApi = new Map(releve.results.map((r) => [r.id, r.name]));
  const repris = Object.entries(HAUTE_LOIRE_STRUCTURES);
  assert.equal(repris.length, 12, `${repris.length} structures reprises`);
  for (const [id, nom] of repris) {
    assert.ok(parApi.has(Number(id)), `structure ${id} absente du relevé de l'API`);
    assert.equal(nom, parApi.get(Number(id)), `structure ${id} : « ${nom} » au lieu de « ${parApi.get(Number(id))} » (nom de l'API)`);
  }
  // Le CDRP43 (FFRandonnée) est dans l'API, jamais parmi les propriétaires repris.
  assert.equal(parApi.get(1), "CDRP43");
  assert.ok(!(1 in HAUTE_LOIRE_STRUCTURES), "le CDRP43 est repris");
});

test("en vrai : chaque fiche de la Haute-Loire (catalogue ET fichier déployé) a son propriétaire de la liste fermée", () => {
  assert.ok(hl.length >= 240, `${hl.length} fiches de la Haute-Loire`);
  const permis = new Set(Object.values(HAUTE_LOIRE_STRUCTURES));
  for (const p of hl) assert.ok(permis.has(String(p.proprietaire)), `${p.nom} : propriétaire « ${p.proprietaire} »`);
  assert.equal(deploye.length, hl.length, "le .min.json.gz n'a pas les mêmes fiches de la Haute-Loire (relancer parcours-compacter)");
  for (const p of deploye) assert.ok(permis.has(String(p.proprietaire)) && p.maj_source && p.empreinte_source, `${p.nom} : propriétaire, version ou empreinte absents du fichier déployé`);
});

test("condition 2 : l'audit du catalogue ne retouche ni le nom ni le sport d'une fiche CC BY-ND", () => {
  const hl = { osm_id: 9_600_000_002, nom: "GRAVEL TOUR 2", sport: "VTT", distance_km: 42, denivele_positif_m: 600, depart: "Yssingeaux", arrivee: "Yssingeaux", licence: "CC BY-ND 4.0" };
  const vtt = { ...hl, osm_id: 9_600_000_003, nom: "VTT240" };
  const autre = { ...hl, osm_id: 5, licence: "ODbL 1.0" };
  const { gardes, noms, retires } = auditer([hl, vtt, autre] as never[], { "9600000002": { type: "route", route: "hiking", name: "Autre nom" } } as never);
  assert.equal(retires.length, 0);
  assert.equal(gardes.find((p) => p.osm_id === hl.osm_id)?.nom, "GRAVEL TOUR 2", "l'audit change la casse du nom du Département");
  assert.equal(gardes.find((p) => p.osm_id === hl.osm_id)?.sport, "VTT", "l'audit change le sport d'une fiche CC BY-ND");
  assert.equal(gardes.find((p) => p.osm_id === vtt.osm_id)?.nom, "VTT240", "l'audit ajoute la commune au nom du Département");
  assert.deepEqual(noms.map((n) => n.id), [5], "seul le nom de la fiche hors CC BY-ND est réparé");
});

// ─── 2. Nom et numéro tels quels ───────────────────────────────────────────────────────────────────
test("condition 2 : le nom et le numéro du Département restent tels quels", () => {
  assert.equal(nomHauteLoire({ fr: "  T01 -  Suc  de Chapteuil " }), "T01 - Suc de Chapteuil", "seuls les blancs en trop s'en vont");
  for (const n of ["VTT240", "10 - La Pierre Chany", "GRAVEL TOUR 2", "T04 - Suc de Monet"]) {
    const [c] = lireHauteLoire([objet({ name: { fr: n } })] as never[]);
    assert.equal(c.nom, n, `« ${n} » lu « ${c.nom} »`);
    assert.equal(champsHauteLoire({ nom: c.nom, hauteLoire: c.hauteLoire }).nom, n);
  }
  // Sites d'appel : ni la retouche des noms de source ouverte (commune ajoutée, casse), ni la réparation à la lecture.
  const imp = nu("scripts/parcours-importer.ts");
  assert.match(imp, /if \(c\.source === "ouvert" && !c\.hauteLoire\) m\.nom = nomOuvert\(/, "l'import retouche les noms de la Haute-Loire (« VTT240 · Saint-Privat-d'Allier »)");
  assert.match(nu("src/app/api/parcours/route.ts"), /nom: p\.licence === HL_LICENCE \? \(p\.nom \?\? ""\) : reparerNom\(/, "la route « répare » les noms de la Haute-Loire");
  // En vrai : aucune commune ajoutée, aucun nom vide.
  for (const p of hl) assert.ok(String(p.nom) && !String(p.nom).includes(" · "), `nom retouché : « ${p.nom} »`);
});

// ─── 3. Mises à jour reprises ──────────────────────────────────────────────────────────────────────
test("condition 3 : une lecture tronquée, vide ou ratée n'est pas une liste", async () => {
  const bon = { count: 1, next: null, results: [api()] };
  assert.equal(validerListe(bon).length, 1);
  assert.throws(() => validerListe({ count: 2, next: null, results: [api()] }), /1 itinéraires reçus sur 2/, "une liste tronquée passe");
  assert.throws(() => validerListe({ count: 1, next: "https://x/?page=2", results: [api()] }), /page suivante/, "une page suivante non lue passe");
  assert.throws(() => validerListe({ count: 0, next: null, results: [] }), /vide/, "une liste vide passe (tout serait « retiré »)");
  assert.throws(() => validerListe({ results: [api()] }), ErreurLectureHL, "une liste sans count passe");
  assert.throws(() => validerListe({ count: 1, next: null, results: [{ ...api(), uuid: "" }] }), /uuid/);
  const rep = (status: number, corps: unknown) => async () => new Response(JSON.stringify(corps), { status });
  await assert.rejects(lireListe(rep(503, {})), (e: ErreurLectureHL) => e.passager === true && e.statut === 503, "un 503 n'est pas passager");
  await assert.rejects(lireListe(rep(403, {})), (e: ErreurLectureHL) => e.passager === false, "un refus est pris pour un incident passager");
  await assert.rejects(lireListe(async () => { throw new Error("ECONNRESET"); }), (e: ErreurLectureHL) => e.passager === true);
  await assert.rejects(lireListe(rep(200, { count: 5, next: null, results: [api()] })), ErreurLectureHL);
  let demande = "";
  assert.equal((await lireListe(async (u) => { demande = u; return new Response(JSON.stringify(bon)); })).length, 1);
  assert.match(demande, /fields=[^&]*impracticable/, "la liste ne demande plus le champ impracticable");
  assert.match(URL_LISTE, /fields=[^&]*update_datetime/);
});

test("condition 3 : impraticable, retiré, dépublié, republié → masqué ; nom et propriétaire repris ; rien d'autre ne bouge", () => {
  const e = (a: Partial<ItineraireApi> | null, f: Partial<FicheHL> = {}, chemins?: Map<string, string>) =>
    etatsHL([fiche(f)], a ? [api(a)] : [api({ uuid: "autre" })], chemins)[0];
  const inchange = e({});
  assert.deepEqual([inchange.masque, inchange.raison, inchange.nom, inchange.proprietaire], [false, null, null, null], "une fiche inchangée est touchée");
  assert.equal(e({ impracticable: true }).raison, "impraticable", "un itinéraire impraticable reste proposé");
  assert.equal(e(null).raison, "retiré par le Département", "un itinéraire retiré de l'API reste proposé");
  assert.equal(e({ published: { fr: false } }).raison, "dépublié ou hors des listes relues");
  assert.equal(e({ structure: 1 }).masque, true, "passé au CDRP43 (FFRandonnée), il reste proposé");
  assert.equal(e({ networks: [2] }).masque, true, "passé au réseau PR, il reste proposé");
  // Une fiche reprise (Trail) que le Département passe en Randonnée (4) ou en Équestre (3) sort des pratiques reprises.
  assert.equal(e({ practice: 4 }).raison, "dépublié ou hors des listes relues", "passée en Randonnée, elle reste proposée");
  assert.equal(e({ practice: 3 }).masque, true, "passée en Équestre, elle reste proposée");
  assert.equal(e({ practice: 14 }).masque, false, "passée en Gravel (pratique reprise), elle ne devrait pas être masquée");
  // Une version plus récente : distance changée → masquée ; chemin changé (relu) → masquée ; non relu → visible.
  const recent = "2026-12-14T16:10:38+01:00";
  assert.equal(e({ update_datetime: recent, length_2d: 11200 }).raison, "nouvelle version à reprendre", "une nouvelle distance du Département reste affichée avec l'ancienne");
  assert.equal(e({ update_datetime: recent }, {}, new Map([["u-1", "0000000000000000"]])).raison, "nouvelle version à reprendre", "un nouveau chemin reste affiché avec l'ancien");
  assert.equal(e({ update_datetime: recent }, {}, new Map([["u-1", empreinteTrace(GEO)]])).masque, false, "une mise à jour sans effet sur le chemin masque la fiche");
  assert.equal(e({ update_datetime: recent }).masque, false, "un chemin non relu masque la fiche (il sera relu au passage suivant)");
  // Même instant, autre fuseau : pas une mise à jour.
  assert.equal(modifiees([fiche()], [api({ update_datetime: "2026-10-20T15:30:41+00:00" })]).length, 0, "un changement de fuseau passe pour une mise à jour");
  assert.equal(modifiees([fiche()], [api({ update_datetime: recent })]).length, 1);
  // Nom et propriétaire changés par le Département : repris, sans masquer.
  const renomme = e({ name: { fr: "T01 - Suc de Chapteuil (variante)" }, structure: 7 });
  assert.equal(renomme.masque, false);
  assert.equal(renomme.nom, "T01 - Suc de Chapteuil (variante)", "le nouveau nom du Département n'est pas repris");
  assert.equal(renomme.proprietaire, "CC des SUCS", "le nouveau propriétaire n'est pas repris");
  assert.equal(e({ name: { fr: "T01 -  Suc de Chapteuil" } }).nom, null, "deux espaces dans l'API passent pour un nouveau nom");
});

test("reprise : deux itinéraires du Département au même parking ne sont pas des doublons (114 et 113, 21/12/2026)", () => {
  const f = (cle_source: string, licence: string) => ({ cle_source, licence, lat: 45.13, lng: 3.98, distance_km: 23.16, sport: "VTT" });
  const voisin = f("ouv-haute-loire-113", "CC BY-ND 4.0"), osm = f("osm-1", "ODbL");
  const c = { cle: "ouv-haute-loire-114", hauteLoire: { proprietaire: "CAPEV", majSource: "", empreinte: "" } };
  const m = { lat: 45.13, lng: 3.98, distance_km: 25.3, sport: "VTT" };
  assert.equal(dejaAuCatalogue(m, aComparerAuDepart(c, [voisin])), false, "la 114 disparaît comme doublon de la 113");
  assert.equal(dejaAuCatalogue(m, aComparerAuDepart(c, [osm])), true, "un doublon d'une autre source ne se voit plus");
  assert.equal(dejaAuCatalogue(m, aComparerAuDepart({ ...c, cle: voisin.cle_source }, [voisin])), true, "la même fiche s'importerait deux fois");
  assert.equal(aComparerAuDepart({ cle: "ouv-ain-1" }, [voisin]).length, 1, "une autre source n'est plus comparée à la Haute-Loire");
  assert.match(nu("scripts/parcours-importer.ts"), /dejaAuCatalogue\(m, aComparerAuDepart\(c, actuel\)\)/, "l'importeur compare autrement");
});

test("condition 3 : au-delà du seuil, rien n'est écrit ; une lecture ratée n'écrit rien", () => {
  const etats = etatsHL(Array.from({ length: 30 }, (_, i) => fiche({ cle_source: `ouv-haute-loire-u${i}` })), [api({ uuid: "rien" })]);
  assert.equal(etats.filter((x) => x.masque).length, 30);
  assert.match(arretSiTropDeMasques(etats, 10) ?? "", /ARRÊT : 30 fiches/, "30 fiches masquées d'un coup s'écrivent");
  assert.equal(arretSiTropDeMasques(etats, 30), null, "égal au seuil : on écrit");
  assert.equal(seuilMasques(247), 25);
  assert.equal(seuilMasques(20), 10);
  // 21/12/2026 : sans `?max=`, le seuil valait 0 (Number(null)) et 13 mises à jour légitimes arrêtaient la relecture.
  assert.equal(seuilDemande(null, 247), 25, "sans ?max=, le seuil n'est plus celui par défaut");
  assert.equal(seuilDemande("", 247), 25);
  assert.equal(seuilDemande("abc", 247), 25);
  assert.equal(seuilDemande("-1", 247), 25);
  assert.equal(seuilDemande("0", 247), 0, "un ?max=0 demandé se respecte");
  assert.equal(seuilDemande("40", 247), 40);
  assert.match(nu("src/app/api/cron/parcours-haute-loire/route.ts"), /const max = seuilDemande\(new URL\(req\.url\)\.searchParams\.get\("max"\), fiches\.length\);/, "la route calcule le seuil autrement");
  // Le site d'appel : la route ne s'écrit qu'APRÈS une liste valide et le garde-fou, et lit l'erreur de l'écriture.
  const route = nu("src/app/api/cron/parcours-haute-loire/route.ts");
  const iListe = route.indexOf("liste = await lireListe(lire);"), iArret = route.search(/const arret = arretSiTropDeMasques\(etats, max\);\s*if \(arret\) return grave\(arret\);/), iEcrit = route.indexOf(".upsert(");
  assert.ok(iListe > 0 && iArret > iListe && iEcrit > iArret, "la relecture écrit avant d'avoir une liste valide ou passé le garde-fou");
  assert.match(route, /const \{ error, status \} = await admin\.from\("parcours_etat_source"\)\.upsert\(/, "l'écriture de l'état ne lit pas son erreur");
  assert.match(route, /estErreurTransitoire\(error, status\)/, "erreur passagère ou refus : l'erreur ET le statut");
  assert.match(route, /if \(!attendu \|\| req\.headers\.get\("authorization"\) !== `Bearer \$\{attendu\}`\) \{\s*return NextResponse\.json\(\{ error: "Non autorisé" \}, \{ status: 401 \}\);/,
    "la relecture n'exige plus CRON_SECRET (ou s'ouvre quand le secret manque : « Bearer undefined »)");
  // La table existe dans une migration, sous le nom que lisent la route et la liste.
  assert.match(readFileSync("supabase/migrations/057_parcours_etat_source.sql", "utf8"), /create table if not exists public\.parcours_etat_source[\s\S]*enable row level security/);
  assert.match(nu("src/lib/parcours/etatHauteLoire.ts"), /\.from\("parcours_etat_source"\)/);
  // Planifiée chaque semaine (la supervision la confronte au fichier : tests/automatisation.test.ts).
  assert.match(readFileSync(".github/workflows/parcours-haute-loire.yml", "utf8"), /cron: "40 4 \* \* 1"[\s\S]*\/api\/cron\/parcours-haute-loire/);
});

test("condition 3 : la liste des parcours masque et renomme selon l'état relu", () => {
  type P = { id: number; nom: string; proprietaire?: string };
  const items: P[] = [{ id: 1, nom: "A" }, { id: 2, nom: "B", proprietaire: "X" }, { id: 3, nom: "Hors Haute-Loire" }];
  const ids = new Map([["ouv-haute-loire-a", 1], ["ouv-haute-loire-b", 2]]);
  const etats = new Map<string, EtatLu>([["ouv-haute-loire-a", { masque: true, nom: null, proprietaire: null }], ["ouv-haute-loire-b", { masque: false, nom: "B2", proprietaire: "Y" }], ["ouv-haute-loire-inconnu", { masque: true, nom: null, proprietaire: null }]]);
  assert.deepEqual(appliquerEtats(items, ids, etats), [{ id: 2, nom: "B2", proprietaire: "Y" }, { id: 3, nom: "Hors Haute-Loire" }], "masque ou renommage non appliqué");
  assert.equal(appliquerEtats(items, ids, new Map()), items, "sans état, la liste change");
  const route = nu("src/app/api/parcours/route.ts");
  assert.match(route, /const vue = etats && VUE \? VUE\.items : all;/, "la liste servie n'est pas celle masquée par l'état relu");
  assert.match(route, /const filtered = filterAndSort\(vue, \{/, "la recherche porte sur le catalogue sans l'état relu");
  assert.match(route, /VUE = \{ etats, items: appliquerEtats\(all, IDS_HL, etats\) \}/);
});

test("condition 3 : le TRACÉ d'une fiche masquée ne se télécharge plus (/api/parcours/geometry)", () => {
  const etats = new Map<string, EtatLu>([["ouv-haute-loire-a", { masque: true, nom: null, proprietaire: null }], ["ouv-haute-loire-b", { masque: false, nom: "B2", proprietaire: null }]]);
  assert.equal(traceMasque("ouv-haute-loire-a", etats), true, "le tracé d'un itinéraire masqué reste servi");
  assert.equal(traceMasque("ouv-haute-loire-b", etats), false, "un nom changé bloque le tracé");
  assert.equal(traceMasque("ouv-haute-loire-inconnu", etats), false);
  assert.equal(traceMasque(undefined, etats), false, "une fiche hors Haute-Loire est bloquée");
  assert.equal(traceMasque("ouv-haute-loire-a", null), false, "un état illisible bloque les tracés (la liste, elle, s'affiche)");
  // Le catalogue DÉPLOYÉ relie l'identifiant d'une fiche du Département à sa clé ; une fiche d'une autre source, non.
  const une = deploye[0];
  assert.equal(cleHauteLoireDuCatalogue(String(une.osm_id)), une.cle_source, "la route du tracé ne retrouve pas la clé d'une fiche du Département");
  const autre = (JSON.parse(gunzipSync(readFileSync("data/parcours_certifies.min.json.gz")).toString("utf8")) as Record<string, unknown>[]).find((p) => p.osm_type === "ouvert" && !estFicheHL(p))!;
  assert.equal(cleHauteLoireDuCatalogue(String(autre.osm_id)), undefined);
  // Le site d'appel : le masque est consulté AVANT de servir le tracé gardé, et répond 404 définitif.
  const route = nu("src/app/api/parcours/geometry/route.ts");
  const iMasque = route.search(/if \(cleHL && traceMasque\(cleHL, await etatsHauteLoire\(\)\)\) \{\s*return NextResponse\.json\(\{[^}]*definitif: true \}, \{ status: 404 \}\);/);
  assert.ok(iMasque > 0, "la route du tracé ne consulte plus le masque de la Haute-Loire (ou ne répond plus 404)");
  assert.ok(iMasque < route.indexOf("const gardee = await traceGardee("), "le tracé gardé est servi avant le contrôle du masque");
  assert.match(route, /const cleHL = typeCatalogue === "ouvert" \? cleHauteLoireDuCatalogue\(id\) : undefined;/);
});

test("condition 3 : l'import ne reprend pas un itinéraire impraticable ; il garde la version et l'empreinte importées", () => {
  assert.equal(lireHauteLoire([objet({ impracticable: true })] as never[]).length, 0, "un itinéraire impraticable est importé");
  const [c] = lireHauteLoire([objet({})] as never[]);
  assert.equal(c.hauteLoire?.majSource, "2026-10-20T17:30:41+02:00");
  assert.match(c.hauteLoire?.empreinte ?? "", /^[0-9a-f]{16}$/);
  // L'empreinte ne dépend que des positions (≈ 1 m), pas de l'altitude ; un point déplacé la change.
  assert.equal(empreinteTrace({ type: "LineString", coordinates: [[3.9, 45.0, 1], [3.91, 45.0, 2]] }), empreinteTrace(GEO));
  assert.notEqual(empreinteTrace({ type: "LineString", coordinates: [[3.9, 45.0], [3.9101, 45.0]] }), empreinteTrace(GEO));
  assert.equal(distanceDuDepartement(7384.6), 7.38);
  assert.equal(distanceDuDepartement(0), null);
  // En vrai : chaque fiche garde la version et l'empreinte de ce qui a été importé.
  for (const p of hl) {
    assert.ok(Number.isFinite(Date.parse(String(p.maj_source))), `${p.nom} : version importée absente`);
    assert.match(String(p.empreinte_source), /^[0-9a-f]{16}$/, `${p.nom} : empreinte absente`);
  }
});

test("condition 3 : la reprise dans data/ suit le Département, sans jamais changer un chemin ni une distance", async () => {
  const recent = "2026-12-14T16:10:38+01:00";
  const fiches = [
    fiche({ osm_id: 1, cle_source: "ouv-haute-loire-a" }), fiche({ osm_id: 2, cle_source: "ouv-haute-loire-b" }), fiche({ osm_id: 3, cle_source: "ouv-haute-loire-c" }),
    fiche({ osm_id: 4, cle_source: "ouv-haute-loire-d" }), fiche({ osm_id: 5, cle_source: "ouv-haute-loire-e" }), fiche({ osm_id: 6, cle_source: "ouv-haute-loire-f" }),
  ];
  const liste = [
    api({ uuid: "a", impracticable: true }),                                   // impraticable : gardé dans data/
    api({ uuid: "b", update_datetime: recent, length_2d: 12000 }),             // nouvelle distance : retiré, réimporté
    api({ uuid: "c", name: { fr: "T09 - Nouveau nom" }, structure: 76 }),      // nom et propriétaire repris
    api({ uuid: "d", update_datetime: recent }),                               // même chemin relu : la date avance
    api({ uuid: "e", update_datetime: recent }),                               // chemin non relu : rien
  ];                                                                           // f : absent de l'API → retiré
  const chemins = new Map([["d", empreinteTrace(GEO)]]);
  const { retirer, maj } = planReprise(fiches, liste, etatsHL(fiches, liste, chemins), chemins);
  assert.deepEqual([...retirer.entries()].sort(), [[2, "nouvelle version à reprendre"], [6, "retiré par le Département"]], "retraits");
  assert.deepEqual(maj.get(3), { nom: "T09 - Nouveau nom", proprietaire: "Auzon Communauté" });
  assert.deepEqual(maj.get(4), { maj_source: recent }, "une version au même chemin n'avance pas la date");
  assert.equal(maj.has(5), false, "un chemin non relu avance la date (la nouvelle version serait tenue pour reprise)");
  assert.equal(maj.has(1) || retirer.has(1), false, "un itinéraire impraticable est retiré de data/ (la production le masque déjà)");
  for (const m of maj.values()) assert.ok(!("distance_km" in m) && !("coordinates" in m), "la reprise change une distance ou un chemin");
  // Les chemins : une fiche par itinéraire, au plus `max`, et une réponse d'un autre itinéraire est ignorée.
  const lus: string[] = [];
  const { chemins: c2, nonRelus } = await lireChemins(async (u) => { lus.push(u); return new Response(JSON.stringify({ uuid: u.includes("/2/") ? "pas-le-bon" : "u-1", geometry: GEO })); },
    [api({ id: 1 }), api({ id: 2, uuid: "u-2" }), api({ id: 3, uuid: "u-3" })], 2, 0);
  assert.equal(lus.length, 2, "plus de lectures que le plafond");
  assert.deepEqual([...c2.keys()], ["u-1"]);
  assert.equal(nonRelus, 2);
});

test("condition 3 : les chemins modifiés sont relus À TOUR DE RÔLE, dans un budget de temps, et un manque se journalise", async () => {
  // 7 itinéraires modifiés, 3 lectures par semaine : en 3 semaines, chacun a été relu (avant : toujours les 3 mêmes).
  const sept = Array.from({ length: 7 }, (_, i) => ({ uuid: `u-${i}` }));
  const vus = new Set<string>();
  for (const sem of [2900, 2901, 2902]) {
    const lot = tourDeRole(sept, 3, sem);
    assert.equal(lot.length, 3, "le plafond n'est pas tenu");
    assert.equal(new Set(lot.map((x) => x.uuid)).size, 3, "un itinéraire est lu deux fois dans la même semaine");
    for (const x of lot) vus.add(x.uuid);
  }
  assert.equal(vus.size, 7, `famine : ${7 - vus.size} itinéraire(s) jamais relu(s) en 3 semaines`);
  assert.notDeepEqual(tourDeRole(sept, 3, 2900), tourDeRole(sept, 3, 2901), "la semaine suivante relit les mêmes");
  assert.deepEqual(tourDeRole(sept.slice(0, 2), 3, 2900), sept.slice(0, 2), "sous le plafond, tout est relu");
  assert.equal(semaineDe(new Date("2026-12-14T04:40:00Z")) + 1, semaineDe(new Date("2026-12-21T04:40:00Z")), "deux lundis de suite ne donnent pas deux semaines successives");
  // Budget : à l'échéance, plus aucune lecture ne commence ; le reste est compté et l'arrêt est dit.
  let horloge = 0; const lus: string[] = [];
  const r = await lireChemins(async (u) => { lus.push(u); horloge += 10; return new Response(JSON.stringify({ uuid: "u-1", geometry: GEO })); },
    [api({ id: 1 }), api({ id: 2, uuid: "u-2" }), api({ id: 3, uuid: "u-3" })], 30, 0, { echeance: 15, maintenant: () => horloge });
  assert.equal(lus.length, 2, `${lus.length} lecture(s) : l'échéance n'arrête rien`);
  assert.equal(r.interrompu, true, "l'arrêt au budget n'est pas signalé");
  assert.equal(r.nonRelus, 2);
  const sansBudget = await lireChemins(async () => new Response("{}"), [api({ id: 1 })], 30, 0);
  assert.equal(sansBudget.interrompu, false);
  assert.equal(sansBudget.rates, 1, "une lecture ratée du lot n'est pas comptée");
  // Hors du lot de la semaine : en attente, pas un manque (sinon l'avertissement partirait chaque lundi).
  const cinq = Array.from({ length: 5 }, (_, i) => api({ id: i + 1, uuid: `u-${i + 1}` }));
  const lot = await lireChemins(async (u) => new Response(JSON.stringify({ uuid: `u-${/trek\/(\d+)\//.exec(u)?.[1]}`, geometry: GEO })), cinq, 2, 0);
  assert.deepEqual([lot.chemins.size, lot.rates, lot.nonRelus, lot.interrompu], [2, 0, 3, false], "le reliquat hors lot passe pour un manque");
  // Au site d'appel : la route tourne chaque semaine, tient un budget sous maxDuration, et journalise un manque.
  const route = nu("src/app/api/cron/parcours-haute-loire/route.ts");
  assert.match(route, /lireChemins\(lireChemin, aRelire, MAX_CHEMINS, 500,\s*\{ semaine: semaineDe\(new Date\(debut\)\), echeance: debut \+ BUDGET_MS \}\)/, "la route ne passe ni la semaine ni l'échéance");
  const budget = Number(/const BUDGET_MS = ([\d_]+);/.exec(route)?.[1].replace(/_/g, ""));
  const duree = Number(/export const maxDuration = (\d+);/.exec(route)?.[1]) * 1000;
  assert.ok(budget > 0 && budget + 10_000 + 5_000 <= duree, `budget ${budget} ms trop long pour maxDuration ${duree} ms (lecture de 10 s et écriture)`);
  assert.match(route, /const \{ chemins, nonRelus, interrompu, rates \} = await lireChemins\(/);
  assert.match(route, /if \(interrompu \|\| rates > 0\) \{\s*await journaliserEchecUneFois\(/, "un vrai manque ne se journalise pas, ou l'avertissement part chaque lundi par construction");
});

(async () => {
  for (const t of enAttente) await t();
  console.log(`\n${ok} test(s) Haute-Loire passé(s), ${echecs.length} échec(s)`);
  if (echecs.length) { for (const e of echecs) console.log(`  ✗ ${e}`); process.exit(1); }
})();
