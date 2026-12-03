/**
 * LE CATALOGUE DE PARCOURS : NOMS RÉPARÉS, SPORTS JUSTES, RIEN D'IMPRATICABLE.
 *
 * Cyprien, 27/11/2026 : « corrige les noms abîmés et vérifie que les 15 000 parcours
 * n'ont aucune erreur ». Audit du jour :
 *  · des noms tels qu'OpenStreetMap les porte : « Circuit de à » (from=fixme, to=fixme),
 *    « Goumois - fixme », « Circuit &quot;Etang…&quot; », « 67:1 AUTOUR DU VILLAGE… » ;
 *  · 61 « Randonnée » sur 15 708 : la collecte rangeait toute randonnée en « Trail » ;
 *  · des PROJETS de véloroute (« ID 10 Projet de Corbeil-Essonnes à Ballancourt ») et des
 *    relations supprimées d'OSM depuis la collecte.
 */
import assert from "node:assert/strict";
import { readFileSync, mkdtempSync, mkdirSync, writeFileSync, readdirSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import { gunzipSync } from "node:zlib";
import { reparerNom, marqueFfrandonnee } from "../src/lib/parcours/noms";
import { aRetirer } from "../scripts/parcours-retirer-ffrandonnee";
import { doublons, nomNormalise } from "../scripts/parcours-dedoublonner";
import { sportDepuisOsm, raisonDeRetrait, auditer, typeSportif } from "../scripts/parcours-auditer";
import { geometrieIgn, estCleabs, ErreurIgn } from "../src/lib/parcours/geometrieIgn";
import { remesurer, ecartAcceptable, appliquerDecisions, estAllerRetour } from "../scripts/parcours-traces-appliquer";
import { juger, verdictSeule } from "../scripts/parcours-traces-controler";
import { denivele, alleger, recouvrement, sportDuCandidat, dejaAuCatalogue, longueurKm, SOURCES, penteMax,
  Grille, idHache, idsUniques, fusionner, reponseUtilisable, refusPassager, citeUnGr, enMetropole, longueurCoherente, nomOuvert, itinerancePrudente, refusDAjout, grilleDuCatalogue, lireSource, nomDeBoucle, distanceAffichee, pageIncomplete } from "../scripts/parcours-importer";
import { cleabsDuCatalogue } from "../src/lib/parcours/catalogue";
import { encoder, decoder, simplifier, traceStockee, oublierTranches, trancheDe, TRANCHES } from "../src/lib/parcours/tracesStockees";
import { aGarder, choisirOrdre } from "../scripts/parcours-traces-extraire";
import { ajouter } from "../scripts/parcours-traces-ajouter";
import { raisonEcart, nomRelation } from "../scripts/parcours-ecart-osm";
import { defauts } from "../scripts/parcours-auditer-ajouts";
import { attributionDatee } from "../scripts/parcours-attributions-dater";
import { indiceDePratique, SOURCES_OUVERTES, sansTypePr, producteurFfrandonnee, balisageGr, geojsonRepare, citeFfrandonnee, kmDesTroncons, typePr, lireHauteLoire } from "../scripts/parcours-sources-ouvertes";
import { lambert93, coniqueConforme, versWgs84, systemeDe, projectionDuPrj, lireWkb, lireShp, lireDbf, lireGpx, lireWkt, lireCsv } from "../scripts/parcours-formats";
import { praticableEnCourant, filterAndSort, normaliserRecherche, type ParcoursHdf } from "../src/data/parcoursHdf";
import { pointsDeMesure, reliefDepuisAltitudes, cleDeMesure, type LL } from "../scripts/parcours-importer";
import { champsDuRelief, sourceAvecRelief, MESURE_RELIEF_V } from "../scripts/parcours-denivele-remesurer";
import { aOrienterEnMontee, ficheRetournee, nomDitCeSens, type Fiche } from "../scripts/parcours-orienter-montee";
import { controler, type FicheAudit } from "../scripts/parcours-audit-complet";
import { corriger } from "../scripts/parcours-corriger-coherence";
import { raisonDeRetrait as raisonInverifiable, PART_FRANCE_MIN } from "../scripts/parcours-retirer-inverifiables";
import { chargerProfil } from "../src/lib/trail/altitude";

let ok = 0;
const echecs: string[] = [];
const enAttente: (() => Promise<void>)[] = [];
function test(nom: string, fn: () => void | Promise<void>) {
  enAttente.push(async () => {
    try { await fn(); ok++; console.log(`  ✓ ${nom}`); }
    catch (e) { echecs.push(`${nom} — ${(e as Error).message.split("\n")[0]}`); console.log(`  ✗ ${nom}`); }
  });
}

test("un nom tronqué se complète avec les VRAIES communes, sinon la partie vide s'en va", () => {
  assert.equal(reparerNom({ nom: "Circuit de à", depart: "Malaunay", arrivee: "Le Houlme" }), "Circuit de Malaunay à Le Houlme");
  assert.equal(reparerNom({ nom: "Circuit de Sauqueville à", depart: "Clères", arrivee: "Houppeville" }), "Circuit de Sauqueville à Houppeville");
  // Sans commune connue : on n'invente rien, on retire la préposition vide.
  assert.equal(reparerNom({ nom: "Circuit de à", depart: null, arrivee: null }), "Circuit");
  assert.equal(reparerNom({ nom: "Circuit de Sauqueville à", depart: null, arrivee: null }), "Circuit de Sauqueville");
  // Une commune « fixme » n'est pas une commune.
  assert.equal(reparerNom({ nom: "Circuit de à", depart: "fixme", arrivee: null }), "Circuit");
});

test("marqueurs OSM, entités HTML, parenthèses, majuscules", () => {
  assert.equal(reparerNom({ nom: "Goumois - fixme", depart: "Goumois" }), "Goumois");
  assert.equal(reparerNom({ nom: "Du poteau RE ?? à Belcodéne" }), "Du poteau RE à Belcodéne");
  assert.equal(reparerNom({ nom: "Barthalay - ?" }), "Barthalay");
  assert.equal(reparerNom({ nom: "Circuit &quot;Etang de Beaumont&quot;" }), "Circuit \"Etang de Beaumont\"");
  assert.equal(reparerNom({ nom: "(Sentier marron)" }), "Sentier marron");
  assert.equal(reparerNom({ nom: "67:1 AUTOUR DU VILLAGE D'AUTRAN (VERT)" }), "Autour du Village d'Autran (Vert)");
  assert.equal(reparerNom({ nom: "67:11 LE TOUR DU BOIS DE CLARET(BLEU)" }), "Le Tour du Bois de Claret (Bleu)");
  assert.equal(reparerNom({ nom: "VTT 7 - TREGUEUX" }), "VTT 7 - Tregueux", "un sigle a perdu ses majuscules");
});

test("les vrais noms ne sont PAS touchés (Toul Du, Circuit A, GR 34, noms ordinaires)", () => {
  for (const n of ["Circuit de Toul Du", "Circuit A", "GR 34", "Tour du Mont-Blanc", "Le Canal du Midi à vélo", "Circuit de Saint-Martin de Boscherville à Malaunay", "1/2 KV de la Toussuire"]) {
    assert.equal(reparerNom({ nom: n, depart: "X" }), n, `« ${n} » a été modifié`);
  }
  // Un code seul prend la commune de départ, pour être lisible dans une liste.
  assert.equal(reparerNom({ nom: "REV 6", depart: "Malaunay" }), "REV 6 · Malaunay");
});

test("le sport suit le TYPE OSM : une randonnée n'est plus rangée en « Trail » d'office", () => {
  assert.equal(sportDepuisOsm("hiking", 12, 120), "Randonnée", "rando de plaine (10 m/km)");
  assert.equal(sportDepuisOsm("hiking", 12, 600), "Trail", "rando de montagne (50 m/km)");
  assert.equal(sportDepuisOsm("foot", 8, 40), "Running", "boucle à pied courte et plate");
  assert.equal(sportDepuisOsm("foot", 30, 100), "Randonnée");
  assert.equal(sportDepuisOsm("running", 10, 500), "Running");
  assert.equal(sportDepuisOsm("bicycle", 40, 300), "Vélo (Route)");
  assert.equal(sportDepuisOsm("mtb", 25, 600), "VTT");
  assert.equal(sportDepuisOsm("bus", 10, 0), null);
});

test("supprimé d'OSM, projet ou abandonné : retiré du catalogue", () => {
  assert.equal(raisonDeRetrait(null), "supprimé d'OpenStreetMap");
  assert.equal(raisonDeRetrait({ route: "bicycle", state: "proposed" }), "projet (non réalisé)");
  assert.equal(raisonDeRetrait({ route: "hiking", state: "disused" }), "abandonné");
  assert.match(raisonDeRetrait({ route: "road" }) ?? "", /plus un itinéraire sportif/);
  assert.equal(raisonDeRetrait({ route: "hiking" }), null);
  // Audit du 27/11/2026 : deux vrais sentiers que la première règle retirait.
  assert.equal(raisonDeRetrait({ type: "route", route: "hiking;horse" }), null, "un sentier pédestre ET équestre a été retiré");
  assert.equal(raisonDeRetrait({ type: "route", route: "historic", network: "lwn" }), null, "une randonnée à thème historique a été retirée");
  assert.match(raisonDeRetrait({ type: "destination_sign" }) ?? "", /plus un itinéraire sportif/);
  assert.match(raisonDeRetrait({ type: "route", route: "horse" }) ?? "", /plus un itinéraire sportif/);
  assert.equal(raisonDeRetrait(undefined), null, "un parcours non relu est gardé tel quel");
  const { gardes, retires } = auditer([
    { osm_id: 1, nom: "Circuit de à", sport: "Vélo (Route)", distance_km: 3, denivele_positif_m: 10, depart: "Malaunay", arrivee: "Le Houlme" },
    { osm_id: 2, nom: "ID 10 Projet", sport: "Vélo (Route)", distance_km: 3, denivele_positif_m: 10 },
  ], { "1": { route: "bicycle", name: "Circuit de à" }, "2": { route: "bicycle", state: "proposed" } });
  assert.equal(gardes.length, 1);
  assert.equal(gardes[0].nom, "Circuit de Malaunay à Le Houlme");
  assert.equal(retires[0].raison, "projet (non réalisé)");
});

test("import : le dénivelé se mesure comme la certification (seuil de 4 m, pas de bruit additionné)", () => {
  assert.deepEqual(denivele([100, 101, 102, 101, 100, 110, 120, 115, 100]), { dp: 20, dm: 20, min: 100, max: 120 });
  assert.equal(denivele([null, null]), null, "une altitude absente est inventée");
  // Du bruit de ±1,5 m sur du plat (écarts de 3 m, sous le seuil) : 0 m de D+, pas 300.
  assert.equal(denivele(Array.from({ length: 200 }, (_, i) => 50 + (i % 2 ? 1.5 : -1.5)))!.dp, 0);
});

test("import : un tracé allégé garde ses extrémités et sa longueur", () => {
  const ligne: [number, number][] = Array.from({ length: 2000 }, (_, i) => [1 + i * 0.0001, 49.44]);
  const leger = alleger(ligne, 25, 300);
  assert.ok(leger.length <= 300);
  assert.deepEqual(leger[0], ligne[0]); assert.deepEqual(leger[leger.length - 1], ligne[ligne.length - 1]);
  assert.ok(Math.abs(longueurKm(leger) - longueurKm(ligne)) < 0.05, "l'allègement raccourcit le parcours");
});

test("import : un même parcours dans deux sources est reconnu par son TRACÉ", () => {
  const a: [number, number][] = Array.from({ length: 100 }, (_, i) => [1 + i * 0.0005, 49.44]);
  const decale: [number, number][] = a.map(([x, y]) => [x, y + 0.0002]);        // ~22 m à côté
  const ailleurs: [number, number][] = a.map(([x, y]) => [x, y + 0.01]);         // ~1,1 km
  assert.ok(recouvrement(a, decale) >= 0.9);
  assert.ok(recouvrement(a, ailleurs) === 0);
  const cat = [{ lat: 49.44, lng: 1.0, distance_km: 10, sport: "Randonnée" }];
  assert.equal(dejaAuCatalogue({ lat: 49.4405, lng: 1.0, distance_km: 10.5, sport: "Trail" }, cat), true, "même départ, même longueur : doublon");
  assert.equal(dejaAuCatalogue({ lat: 49.4405, lng: 1.0, distance_km: 10.5, sport: "Vélo (Route)" }, cat), false, "un vélo n'est pas le doublon d'une rando");
  assert.equal(dejaAuCatalogue({ lat: 49.46, lng: 1.0, distance_km: 10, sport: "Trail" }, cat), false);
});

test("import : le sport d'un itinéraire ouvert, et ce qui n'est pas repris", () => {
  assert.equal(sportDuCandidat({ cle: "a", source: "ign", nom: "Voie Verte de la Seine à Vélo", nature: "Itinéraire cyclable" }, 30, 50), "Vélo (Route)");
  assert.equal(sportDuCandidat({ cle: "b", source: "ign", nom: "la Table de Pierre", nature: "Itinéraire de randonnée pédestre" }, 9, 90), "Randonnée");
  assert.equal(sportDuCandidat({ cle: "c", source: "ign", nom: "x", nature: "Itinéraire équestre" }, 9, 90), null, "un itinéraire équestre n'est pas repris");
  assert.equal(sportDuCandidat({ cle: "d", source: "metropole", nom: "Balade le long du Cailly" }, 5, 40), "Randonnée");
  assert.equal(sportDuCandidat({ cle: "e", source: "osm", nom: "x", osm: { id: 1, route: "mtb" } }, 20, 300), "VTT");
  // Chaque source porte sa licence et l'attribution qu'elle exige.
  assert.equal(SOURCES.ign.licence, "Licence Ouverte 2.0");
  assert.equal(SOURCES.metropole.licence, "Licence Ouverte v2.0");
  assert.equal(SOURCES.osm.licence, "ODbL 1.0");
});

test("IGN : le tracé se relit par son identifiant, et RIEN d'autre ne part dans la requête", async () => {
  assert.equal(estCleabs("ITI_AUT_0000002150475877"), true);
  for (const x of ["ITI_AUT_1' OR '1'='1", "ITI_AUT_", "../etc", "ITI_AUT_00000021504758771"]) assert.equal(estCleabs(x), false, x);
  await assert.rejects(geometrieIgn("ITI_AUT_1' OR 1=1"), (e: unknown) => e instanceof ErreurIgn && e.status === 400);
  const reponse = (body: unknown, status = 200) => (async () => new Response(JSON.stringify(body), { status })) as unknown as typeof fetch;
  const ok = await geometrieIgn("ITI_AUT_0000002150475877", reponse({ features: [{ geometry: { type: "MultiLineString", coordinates: [[[1.0, 49.4], [1.01, 49.4]], [[1.01, 49.4], [1.02, 49.4]]] } }] }));
  assert.equal(ok.coords.length, 3, "les deux morceaux ne sont pas raccordés");
  // Retiré de la BD TOPO : refus définitif ; panne : son statut, pour dire « réessaie ».
  await assert.rejects(geometrieIgn("ITI_AUT_0000002150475877", reponse({ features: [] })), (e: unknown) => e instanceof ErreurIgn && e.status === 404);
  await assert.rejects(geometrieIgn("ITI_AUT_0000002150475877", reponse({}, 502)), (e: unknown) => e instanceof ErreurIgn && e.status === 502);
  // Un 404 HTTP = le service introuvable, pas l'itinéraire retiré : jamais le refus définitif.
  await assert.rejects(geometrieIgn("ITI_AUT_0000002150475877", reponse({}, 404)), (e: unknown) => e instanceof ErreurIgn && e.status === 502);
});

test("import : deux itinéraires n'ont JAMAIS le même identifiant (collision réelle du hachage)", () => {
  const a = "ign-ITI_AUT_0000002223466300", b = "ign-ITI_AUT_0000002244084040";
  assert.equal(idHache(a), idHache(b), "la paire relevée le 28/11/2026 se heurte bien au hachage seul");
  const ids = idsUniques([b, a, a], []);
  assert.equal(ids.size, 2);
  assert.notEqual(ids.get(a), ids.get(b), "deux itinéraires, un seul identifiant : l'un afficherait le tracé de l'autre");
  // Une place déjà prise au catalogue n'est pas réattribuée.
  const pris = idsUniques(["ign-ITI_AUT_0000002150475166"], [idHache("ign-ITI_AUT_0000002150475166")]);
  assert.notEqual(pris.get("ign-ITI_AUT_0000002150475166"), idHache("ign-ITI_AUT_0000002150475166"));
  // Stable d'un passage à l'autre : l'ordre des candidats ne change rien.
  assert.deepEqual([...idsUniques([a, b], [])].sort(), [...idsUniques([b, a], [])].sort());
});

test("import : l'écriture finale part du catalogue D'AUJOURD'HUI, sans ressusciter un retrait", () => {
  // Au début de l'import : 1, 2, 3. Pendant l'import, l'audit retire 2. Ajouts : 9 et 3 (déjà là).
  const courant = [{ osm_id: 1 }, { osm_id: 3 }];
  const { catalogue, ecartes } = fusionner(courant, [{ osm_id: 9 }, { osm_id: 3 }]);
  assert.deepEqual(catalogue.map((p) => p.osm_id), [1, 3, 9], "le retrait de 2 est gardé, 3 n'est pas doublé");
  assert.equal(ecartes, 1);
  assert.throws(() => fusionner(courant, [{ osm_id: 9 }, { osm_id: 9 }]), /en double/);
});

test("le contrôle s'applique au catalogue RELU au dernier moment, sans écraser un ajout", () => {
  // Au début : 1, 2, 3. Décisions : 2 retiré, 3 remesuré. Pendant l'altitude, l'import ajoute 7.
  const frais = [{ osm_id: 1, d: 5 }, { osm_id: 2, d: 6 }, { osm_id: 3, d: 7 }, { osm_id: 7, d: 9 }];
  const out = appliquerDecisions(frais, new Map([[2, null], [3, { osm_id: 3, d: 8 }]]));
  assert.deepEqual(out, [{ osm_id: 1, d: 5 }, { osm_id: 3, d: 8 }, { osm_id: 7, d: 9 }], "l'ajout 7 est perdu ou le retrait de 2 ignoré");
  // Un nom réparé entre-temps survit à la remesure : seuls les champs mesurés passent.
  const nom = appliquerDecisions([{ osm_id: 3, nom: "Circuit de Malaunay", distance_km: 5, profil: [[0, 1]] }], new Map([[3, { distance_km: 8 }]]));
  assert.deepEqual(nom, [{ osm_id: 3, nom: "Circuit de Malaunay", distance_km: 8 }], "la remesure a écrasé la ligne fraîche, ou gardé l'ancien profil");
});

test("la route sert des noms RÉPARÉS et ignore une position impossible (site d'appel, pas les données)", async () => {
  // Un catalogue de travail, avec un nom tel qu'OSM peut le rendre demain.
  const dossier = mkdtempSync(join(tmpdir(), "pacevo-parcours-"));
  mkdirSync(join(dossier, "data"));
  const brut = [
    { osm_id: 11, osm_type: "relation", nom: "Circuit de à", depart: "Malaunay", arrivee: "Le Houlme", sport: "Randonnée", distance_km: 8, lat: 43.3, lng: 5.4 },
    { osm_id: 12, osm_type: "relation", nom: "Boucle du Nord", sport: "Trail", distance_km: 9, lat: 50.6, lng: 3.0 },
    { osm_id: 13, osm_type: "relation", nom: "Boucle du Centre", sport: "Trail", distance_km: 10, lat: 47.0, lng: 2.0 },
  ];
  writeFileSync(join(dossier, "data", "parcours_certifies.min.json.gz"), gzipSync(Buffer.from(JSON.stringify(brut))));
  const ici = process.cwd();
  process.chdir(dossier);
  try {
    const { GET } = await import("../src/app/api/parcours/route");
    const { NextRequest } = await import("next/server");
    const lire = async (q: string) => (await (await GET(new NextRequest(`http://localhost/api/parcours?pageSize=60${q}`))).json()) as { items: { osm_id: number; nom: string }[] };
    const tous = await lire("");
    assert.equal(tous.items.find((p) => p.osm_id === 11)?.nom, "Circuit de Malaunay à Le Houlme");
    // La route marque « praticable en courant » (8 km, plat) : sans elle, le filtre Running l'ignore.
    assert.equal((tous.items.find((p) => p.osm_id === 11) as { courable?: boolean } | undefined)?.courable, true, "randonnée plate non marquée praticable en courant");
    assert.ok((await lire("&sport=Running")).items.some((p) => p.osm_id === 11), "le filtre Running de la route ne la montre pas");
    // Latitude 95 : aucun tri « près de moi » vers le pôle (Lille d'abord), même ordre que sans position.
    // (Le catalogue de travail est rangé du sud au nord : un tri vers le pôle l'inverserait.)
    const ordre = (r: { items: { osm_id: number }[] }) => r.items.map((p) => p.osm_id);
    assert.deepEqual(ordre(await lire("&sort=proche&near=95,2")), ordre(await lire("&sort=proche")), "une position impossible a ordonné la liste");
    assert.deepEqual(ordre(await lire("&sort=proche&near=43.3,5.4")).slice(0, 1), [11], "une vraie position ordonne la liste");
  } finally { process.chdir(ici); }
});

test("doublon : la copie d'un LONG parcours se reconnaît, même contre un tracé de 60 points", () => {
  // 20 km vers l'est, en 400 points ; la copie décalée de 15 m au nord, ramenée à 60 points.
  const long: [number, number][] = Array.from({ length: 400 }, (_, k) => [1.0 + (k * 0.276) / 399, 49.4]);
  const copie = long.filter((_, k) => k % 7 === 0).map(([x, y]) => [x, y + 0.000135] as [number, number]);
  const g = new Grille();
  g.ajouter("cat-1", copie);
  assert.equal(g.doublon(long), "cat-1", "un doublon de 20 km passe pour un nouveau parcours");
  // Un parcours voisin, à 300 m, n'est PAS un doublon.
  assert.equal(g.doublon(long.map(([x, y]) => [x, y + 0.0027] as [number, number])), null);
});

test("dénivelé : une altitude trouée n'est pas une mesure", () => {
  assert.equal(denivele([100, null, null, null, 180, null, null, null, null, null]), null, "8 altitudes sur 10 manquent : un D+ inventé");
  assert.deepEqual(denivele([100, 110, 120, 130, 140, 150, 160, 170, 180, null]), { dp: 80, dm: 0, min: 100, max: 180 }, "une seule manque : mesuré");
});

test("contrôle : une relation n'est « vide » qu'après DEUX miroirs qui ne l'ont pas", () => {
  const el = { id: 5 };
  assert.equal(verdictSeule([{ elements: [] }, null]), undefined, "un seul miroir répond vide : rien de sûr");
  assert.equal(verdictSeule([{ elements: [] }]), undefined);
  assert.equal(verdictSeule([{ elements: [] }, { elements: [] }]), null, "deux miroirs d'accord : vide");
  assert.equal(verdictSeule([{ elements: [] }, { elements: [el] }]), el, "un miroir la voit : elle existe");
  assert.equal(verdictSeule([null, null]), undefined);
});

test("route IGN : catalogue illisible et tracé incomplet laissent une trace, la source s'affiche partout pareil", () => {
  const route = readFileSync("src/app/api/parcours/geometry/route.ts", "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
  const ign = route.slice(route.indexOf("async function traceIgn"), route.indexOf("export async function GET"));
  const branche = ign.slice(ign.indexOf("if (cleabs === null)"), ign.indexOf("if (!cleabs)"));
  assert.match(branche, /journaliserEchecUneFois\(/, "catalogue illisible : aucun parcours IGN ne s'ouvre, et /admin n'en dit rien");
  assert.match(ign, /PARTIELS\.set\(`ign\/\$\{id\}`/, "un tracé IGN incomplet relu au WFS à chaque clic");
  assert.match(ign, /estErreurTransitoire\(/, "un refus du service promis comme passager");
  const absent = ign.slice(ign.indexOf("e.status === 404"), ign.indexOf("definitif: true"));
  assert.match(absent, /journaliserEchecUneFois\(/, "un parcours IGN disparu de la BD TOPO, et personne ne le sait");
  const cond = (f: string, v: string) => readFileSync(f, "utf8").includes(`${v}.osm_type && ${v}.osm_type !== "relation" && ${v}.osm_type !== "way" && ${v}.source`);
  assert.ok(cond("src/components/parcours/ParcoursBrowser.tsx", "p") && cond("src/components/trail/TrailBuilder.tsx", "choisi"), "la mention de source diffère entre la liste et la carte");
});

test("Lille : une randonnée courte et plate sort au filtre Running, affichée comme telle", () => {
  // « Autour de la Citadelle » : 5,43 km, D+ 0 — était invisible au filtre Running (28/11/2026).
  assert.equal(praticableEnCourant({ sport: "Randonnée", distance_km: 5.43, denivele_positif_m: 0 }), true);
  assert.equal(praticableEnCourant({ sport: "Randonnée", distance_km: 12, denivele_positif_m: 400 }), false, "33 m/km : du relief, pas une sortie de course");
  assert.equal(praticableEnCourant({ sport: "Randonnée", distance_km: 66, denivele_positif_m: 150 }), false, "66 km : une randonnée sur plusieurs jours");
  assert.equal(praticableEnCourant({ sport: "Randonnée", distance_km: 1.2, denivele_positif_m: 0 }), false, "1,2 km : trop court");
  assert.equal(praticableEnCourant({ sport: "Randonnée", distance_km: 10, denivele_positif_m: 0, denivele_negatif_m: -400 }), false, "une descente de 400 m n'est pas plate");
  assert.equal(praticableEnCourant({ sport: "Vélo (Route)", distance_km: 8, denivele_positif_m: 10 }), false, "un itinéraire vélo n'est pas proposé en course");
  assert.equal(praticableEnCourant({ sport: "Vélo (Route)", distance_km: 8, denivele_positif_m: 10, nom: "Voie verte · Canal de Roubaix" }), true, "une voie verte (piétons admis, R110-2) se court");
  assert.equal(praticableEnCourant({ sport: "Vélo (Route)", distance_km: 60, denivele_positif_m: 100, nom: "Voie verte de la Seine" }), false, "60 km : pas une sortie de course");
  const base = { difficulte: "Facile", type_parcours: "Boucle", denivele_negatif_m: 0, temps_estime: "", calories_kcal: 0, pente_mean: "", altitude_min_m: 0, altitude_max_m: 0, localisation: { region: "", departement: "" }, description: "" } as const;
  const liste = [
    { ...base, id: 1, nom: "Autour de la Citadelle", sport: "Randonnée", distance_km: 5.43, denivele_positif_m: 0, courable: true },
    { ...base, id: 2, nom: "Boucle du Nord", sport: "Running", distance_km: 8, denivele_positif_m: 10 },
    { ...base, id: 3, nom: "Grand Tour", sport: "Randonnée", distance_km: 40, denivele_positif_m: 100 },
  ] as ParcoursHdf[];
  assert.deepEqual(filterAndSort(liste, { sport: "Running" }).map((p) => p.id).sort(), [1, 2], "le filtre Running perd la Citadelle, ou prend une longue randonnée");
  assert.deepEqual(filterAndSort(liste, { sport: "Randonnée" }).map((p) => p.id).sort(), [1, 3], "la Citadelle reste une randonnée");
});

test("tracés gardés : encodés sans perte utile, simplifiés sans déformer, contrôlés avant d'être gardés", () => {
  const ligne: [number, number][] = Array.from({ length: 200 }, (_, k) => [1 + k * 0.0005, 49.4 + Math.sin(k / 10) * 0.002]);
  const d = decoder(encoder(ligne));
  assert.equal(d.length, ligne.length);
  assert.ok(d.every(([x, y], i) => Math.abs(x - ligne[i][0]) < 6e-6 && Math.abs(y - ligne[i][1]) < 6e-6), "un point déplacé de plus d'un mètre à l'encodage");
  const droite: [number, number][] = Array.from({ length: 50 }, (_, k) => [1 + k * 0.001, 49.4]);
  assert.equal(simplifier(droite, 4).length, 2, "une ligne droite garde ses 50 points");
  const s = simplifier(ligne, 4);
  assert.ok(s.length < ligne.length && Math.abs(longueurKm(s) - longueurKm(ligne)) / longueurKm(ligne) < 0.02, "la simplification déforme le tracé de plus de 2 %");
  assert.ok("ok" in aGarder(ligne, longueurKm(ligne)), "un tracé conforme n'est pas gardé");
  assert.ok("refus" in aGarder(ligne, longueurKm(ligne) * 1.5), "un tracé qui ne fait pas la distance du catalogue est gardé");
  assert.ok("refus" in aGarder([], 5));
  // Deux chaînages du même tracé : celui qui fait la distance mesurée (« 10 - Teliere »).
  const court = droite.slice(0, 20), long = droite;
  assert.equal(choisirOrdre([court, long], longueurKm(long)), long);
  assert.equal(trancheDe(-5), TRANCHES - 5, "un identifiant négatif sort des tranches");
});

test("tracés gardés : lus depuis leur tranche, et rien pour un parcours absent", () => {
  const dossier = mkdtempSync(join(tmpdir(), "pacevo-traces-"));
  const id = 9_000_000_123, c: [number, number][] = [[1, 49.4], [1.01, 49.41], [1.02, 49.4]];
  writeFileSync(join(dossier, `${trancheDe(id)}.json.gz`), gzipSync(Buffer.from(JSON.stringify({ [id]: encoder(c) }))));
  process.env.PACEVO_DOSSIER_TRACES = dossier;
  oublierTranches();
  try {
    assert.deepEqual(traceStockee(id), c);
    assert.equal(traceStockee(id + TRANCHES), null, "un parcours de la même tranche, absent, reçoit un tracé");
    assert.throws(() => traceStockee(id + 1), "une tranche ABSENTE passe pour « aucun tracé » : la route retomberait sur Overpass sans le dire");
  } finally { delete process.env.PACEVO_DOSSIER_TRACES; oublierTranches(); }
  // La route sert le tracé gardé AVANT toute source, et seulement pour un parcours du catalogue.
  const route = readFileSync("src/app/api/parcours/geometry/route.ts", "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
  const avant = route.slice(route.indexOf("export async function GET"), route.indexOf("return traceIgn(id)"));
  assert.match(avant, /const gardee = await traceGardee\(typeCatalogue, id\);\s*if \(gardee\.coords\) return NextResponse\.json\(\{ coordinates: gardee\.coords \}/, "le tracé gardé n'est plus servi en premier");
  assert.match(route, /if \(estDuCatalogue\(type, id\) !== true\) return \{\};/, "un tracé gardé est servi pour un identifiant hors catalogue (ou sous un autre type)");
  // Tranche en panne pour une source ouverte : « réessaie », jamais « définitif ».
  assert.match(avant, /if \(sansSource && gardee\.panne\) return NextResponse\.json\(\{ error: "Géométrie indisponible pour le moment\." \}, \{ status: 503/, "une tranche cassée est annoncée « tracé définitivement indisponible »");
  assert.match(avant, /const sansSource = typeCatalogue === "ouvert" \|\| typeCatalogue === "metropole";/, "un parcours de la Métropole ou d'une source ouverte part chez Overpass sous un identifiant inventé");
  // Le nombre de tranches de la route (next.config) est celui du module.
  assert.match(readFileSync("next.config.ts", "utf8"), new RegExp(`Array\\.from\\(\\{ length: ${TRANCHES} \\}`), "next.config n'embarque pas toutes les tranches");
});

test("sources ouvertes : licence citée, pratique lue, rien d'équestre", () => {
  for (const s of SOURCES_OUVERTES) {
    // Seule exception : la Haute-Loire, sous CC BY-ND 4.0 (décision de Cyprien du 03/12/2026), hors de l'ODbL du catalogue.
    assert.match(s.licence, s.cle === "haute-loire" ? /^CC BY-ND 4\.0$/ : /^(Licence Ouverte( (1|2)\.0)?|ODbL 1\.0)$/, `${s.cle} : licence ${s.licence}`);
    assert.match(s.page, /^https:\/\//, `${s.cle} : la page de la licence manque`);
    assert.ok(s.attribution.length > 10, `${s.cle} : attribution vide`);
  }
  assert.equal(new Set(SOURCES_OUVERTES.map((s) => s.cle)).size, SOURCES_OUVERTES.length, "deux sources ont la même clé (identifiants en double)");
  for (const [p, i] of [["À pied", "à pied"], ["Pédestre", "à pied"], ["trail", "Trail"], ["VTTAE", "VTT"], ["Gravel", "VTT"], ["cyclo", "Vélo (Route)"], ["Équestre", null], ["Cheval", null], ["Alpinisme", null], ["Points-nœuds", null], ["Moto", null]] as const)
    assert.equal(indiceDePratique(p), i, p);
});

test("FFRandonnée : aucun GR®, ni au nom, ni à la référence, ni à l'opérateur — une petite randonnée locale reste", () => {
  assert.ok(marqueFfrandonnee("Accès GR 59"));
  assert.ok(marqueFfrandonnee("PR Vert Correns"), "« PR » dans le NOM : la marque serait affichée");
  assert.ok(marqueFfrandonnee("Lévignac, une Grande Randonnée en Guyenne"));
  assert.ok(marqueFfrandonnee("Voie d'Ossau", { ref: "GR 108" }), "un GR® sous un autre nom (106 cas, 28/11/2026)");
  assert.ok(marqueFfrandonnee("Tour du Mont Aigoual", { operator: "FFRP" }));
  assert.ok(marqueFfrandonnee("Au Pays de Jeanne d'Arc", { operator: "Fédération Française de la Randonnée Pédestre" }));
  assert.ok(marqueFfrandonnee("Circuit des sources", { ref: "GR® de Pays,PR" }), "un réseau « GR® de Pays » d'une source ouverte");
  assert.equal(marqueFfrandonnee("Autour de Baffie", { ref: "PR 3" }), null, "une petite randonnée numérotée PR par le département est retirée");
  assert.equal(marqueFfrandonnee("Les Grès de Fontainebleau"), null, "« Grès » pris pour un GR (le piège du \\b)");
  assert.equal(marqueFfrandonnee("Prairie du Cailly"), null);
  const retraits = aRetirer([
    { osm_id: 1, nom: "Voie d'Ossau" }, { osm_id: 2, nom: "Autour de Baffie" },
    { osm_id: 3, osm_type: "ign", nom: "PR la Voie Romaine" }, { osm_id: 4, osm_type: "ign", nom: "Voie d'Ossau" },
  ], { "1": { ref: "GR 108" }, "2": { ref: "PR 3" }, "4": { ref: "GR 108" } });
  assert.deepEqual([...retraits.keys()].sort(), [1, 3], "les étiquettes OSM s'appliquent à un parcours IGN de même numéro, ou un GR passe");
});

test("Overpass : une réponse vide ou tronquée n'est PAS une liste de relations disparues", () => {
  const elements = (n: number) => Array.from({ length: n }, (_, i) => ({ id: i }));
  assert.equal(reponseUtilisable({ elements: [] }, 40), false, "200 sans éléments : 40 parcours retirés d'un coup");
  assert.equal(reponseUtilisable({ elements: elements(12) }, 40), false, "moins de la moitié revenue");
  assert.equal(reponseUtilisable({ elements: elements(40), remark: "runtime error: Query run out of memory" }, 40), false);
  assert.equal(reponseUtilisable({ elements: elements(38) }, 40), true, "deux relations vraiment absentes");
  // Un refus passager n'entre jamais dans le cache de reprise ; un vrai refus, si.
  for (const r of ["API Géo injoignable (à remesurer)", "altitude IGN indisponible", "erreur (fetch failed)", "tracé OSM absent", "tracé OSM illisible (API OSM 503)"]) assert.equal(refusPassager(r), true, r);
  for (const r of ["trop court (0.6 km)", "tracé troué (40 % écartés)", "hors de France métropolitaine"]) assert.equal(refusPassager(r), false, r);
});

test("import : ni GR®/PR® de la FFRandonnée hors OSM, ni outre-mer, ni sport deviné sur un bout de mot", () => {
  for (const n of ["GR 34", "Boucle des Huguenots GR 965", "Liaison GR 7 au GRP des Grands Crus", "Ancien GR de Pays", "PR 12 du Vexin", "Sentier GR®"]) assert.equal(citeUnGr(n), true, n);
  for (const n of ["Grande boucle de la Seine", "Les Grès de Fontainebleau", "Prairie du Cailly"]) assert.equal(citeUnGr(n), false, n);
  assert.equal(enMetropole([55.45, -20.9]), false, "La Réunion");
  assert.equal(enMetropole([9.45, 42.7]), true, "Corse");
  const ign = (nom: string, nature: string) => sportDuCandidat({ cle: "x", source: "ign", nom, nature }, 8, 100);
  assert.equal(ign("Sentier du développement durable", "Itinéraire de randonnée pédestre"), "Randonnée");
  assert.equal(ign("Sentier du Champ de Courses", "Itinéraire de randonnée pédestre"), "Randonnée");
  assert.equal(ign("Chemin du Chevalier", "Itinéraire de randonnée pédestre"), "Randonnée");
  assert.equal(ign("Les bois", "Itinéraire cyclable · Itinéraire VTT"), "VTT");
  assert.equal(ign("Le moulin, à pied ou à vélo", "Itinéraire de randonnée pédestre"), "Randonnée", "la nature de l'IGN prime sur le nom");
  assert.equal(ign("Les bois", "Itinéraire de randonnée pédestre · Parcours sportif"), "Running");
});

test("IGN : la route ne relit que les itinéraires DU CATALOGUE, et refuse un morceau", () => {
  // Sans les commentaires (sans couper « :// ») : une ligne mise en commentaire ne compte pas.
  const route = readFileSync("src/app/api/parcours/geometry/route.ts", "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
  assert.match(route, /if \(typeParam === "ign"\) return traceIgn\(id\);/);
  // La porte des comptes connectés passe AVANT (service gratuit de l'IGN, pas d'accès anonyme).
  assert.ok(route.indexOf("denyIfAnonymous()") < route.indexOf("return traceIgn(id)"), "la route IGN est ouverte aux anonymes");
  assert.match(route, /const cleabs = cleabsDuCatalogue\(id\);/);
  assert.match(route, /if \(distanceKm > 0 && tracePartiel\(coords, distanceKm\)\) throw new TraceIncomplet/);
  // Le catalogue livré garde l'identifiant IGN (sinon aucun tracé IGN ne s'affiche).
  assert.match(readFileSync("scripts/parcours-compacter.ts", "utf8"), /"cle_source"/);
});

test("contrôle des tracés : la longueur jugée est celle du tracé AFFICHÉ, pas la somme des morceaux", () => {
  // Un morceau isolé à 5 km (variante détachée) : écarté du tracé affiché, donc pas compté.
  // ⚠️ Un même chemin listé DEUX fois, lui, est un aller-retour réel (« Autour de la citadelle »,
  // 23 membres pour 20 chemins) : compté deux fois, comme on le court.
  const ligne = (lat: number) => Array.from({ length: 6 }, (_, k) => [1.0 + (k * 0.0137) / 5, lat] as [number, number]);
  const t = ligne(49.4);                                                     // ≈ 1 km, 6 points
  const loin = ligne(49.45);                                                 // ≈ 1 km, 5,5 km plus au nord
  const v = juger([t, loin], 1, false);
  assert.ok(v.km! < 1.2, `longueur jugée ${v.km} km pour un tracé affiché de 1 km`);
  assert.equal(v.verdict, "troué", "la moitié du tracé en morceau isolé : signalé troué");
  assert.equal(juger([t, [...t].reverse()], 2, false).verdict, "ok", "aller-retour : 2 km");
  assert.equal(juger([t], 3, false).verdict, "partiel", "1 km de tracé pour 3 annoncés : partiel");
  assert.equal(juger([t], 0.8, false).verdict, "écart");
  assert.equal(juger([], 5, true).verdict, "super-relation");
});

test("un écart remesuré porte des chiffres COHÉRENTS, et rien de l'ancien tracé", () => {
  const p = { osm_id: 1, nom: "Boucle de la Bibiche", sport: "Randonnée", distance_km: 5.55, denivele_positif_m: 40, pente_max_pct: 6, montee_max_m: 25, profil: [[0, 165]] };
  const q = remesurer(p, 8.01, { dp: 52, dm: 50, min: 159, max: 196 }, 9) as Record<string, unknown>;
  assert.equal(q.distance_km, 8.01);
  // CC BY-ND (Haute-Loire) : jamais remesurée, même quand le tracé s'écarte de la distance annoncée.
  const nd = remesurer({ ...p, licence: "CC BY-ND 4.0" }, 8.01, { dp: 52, dm: 50, min: 159, max: 196 }, 9) as Record<string, unknown>;
  assert.equal(nd.distance_km, 5.55, "remesurer() change la distance d'une fiche CC BY-ND");
  assert.equal(q.denivele_positif_m, 52);
  assert.equal(q.duree_min, Math.round((8.01 / 4.8) * 60 + 0.52 * 10));
  assert.equal(q.difficulte, "Facile");
  assert.equal(q.pente_max_pct, 9, "pente recalculée sur le nouveau tracé");
  assert.ok(!("profil" in q) && !("montee_max_m" in q), "profil et montée de l'ancien tracé effacés");
  assert.equal(q.nom, "Boucle de la Bibiche");
});

test("un tracé sans rapport avec le parcours annoncé est retiré, pas remesuré", () => {
  assert.equal(ecartAcceptable(8.01, 5.55), true, "Bibiche : × 1,44, remesurée");
  assert.equal(ecartAcceptable(41.27, 14.29), false, "Juine : × 2,9, des variantes mises bout à bout");
  assert.equal(ecartAcceptable(2, 5), false, "× 0,4");
  assert.equal(ecartAcceptable(3, 0), false, "aucune distance annoncée : rien à comparer");
});

test("un aller-retour se reconnaît (même chemin à l'aller et au retour), une vraie boucle non", () => {
  const aller = Array.from({ length: 50 }, (_, k) => [1.0 + k * 0.0006, 49.4 + k * 0.0002] as [number, number]);
  assert.equal(estAllerRetour([...aller, ...[...aller].reverse().slice(1)]), true, "Pic de Courmettes : 3,76 km d'aller, 7,54 km de tracé");
  // Une boucle : retour par un autre chemin, 1 km plus au nord.
  const retour = [...aller].reverse().map(([x, y]) => [x, y + 0.009] as [number, number]);
  assert.equal(estAllerRetour([...aller, ...retour, aller[0]]), false);
  assert.equal(estAllerRetour(aller), false, "un aller simple");
  // Un aller-retour prolongé de 500 m au-delà du départ : on ne finit plus où on a commencé.
  const prolonge: [number, number][] = [[0.993, 49.4]];   // un point, 500 m au-delà
  assert.equal(estAllerRetour([...aller, ...[...aller].reverse().slice(1), ...prolonge]), false, "fin à 500 m du départ");
});

test("la pente maximale ignore les points trop proches (bruit de l'altitude)", () => {
  const pts: [number, number][] = [[1, 49.4], [1.0001, 49.4], [1.0011, 49.4]];  // 7 m puis 73 m
  assert.equal(penteMax(pts, [100, 105, 108]), 4, "les 5 m sur 7 m (71 %) ne comptent pas");
});

// ── Le catalogue LIVRÉ (celui que lit la production) ──────────────────────────────
const livre = JSON.parse(gunzipSync(readFileSync("data/parcours_certifies.min.json.gz")).toString("utf8")) as { osm_id: number; nom: string; sport: string; distance_km: number; lat: number; lng: number }[];

test("audit : un nom OSM vide garde le nom du catalogue", () => {
  const { gardes } = auditer([{ osm_id: 4, nom: "Boucle des Étangs", sport: "Randonnée", distance_km: 8, denivele_positif_m: 40 }], { "4": { type: "route", route: "hiking", name: "  " } });
  assert.equal(gardes[0].nom, "Boucle des Étangs");
});

test("le catalogue livré (.gz) est celui des données : mêmes parcours que data/parcours_certifies.json", () => {
  const complet = JSON.parse(readFileSync("data/parcours_certifies.json", "utf8")) as { osm_id: number }[];
  const a = complet.map((p) => p.osm_id).sort((x, y) => x - y), b = livre.map((p) => p.osm_id).sort((x, y) => x - y);
  assert.equal(b.length, a.length, "le .gz n'a pas été recompacté après la dernière écriture (parcours-compacter.ts)");
  assert.deepEqual(b, a);
});

test("le catalogue livré : CHAQUE parcours a son tracé gardé, et il fait la distance affichée", () => {
  oublierTranches();
  const sans: string[] = [], faux: string[] = [];
  for (const p of livre as { osm_id: number; osm_type?: string; nom: string; distance_km: number; coordinates?: [number, number][] }[]) {
    const c = p.coordinates?.length ? p.coordinates : traceStockee(p.osm_id);
    if (!c) { sans.push(`${p.osm_id} ${p.nom}`); continue; }
    const km = longueurKm(c);
    if (Math.abs(km - p.distance_km) / p.distance_km > 0.15) faux.push(`${p.osm_id} ${p.nom} : ${p.distance_km} km affichés, ${km.toFixed(2)} km de tracé`);
  }
  assert.deepEqual(sans.slice(0, 5), [], `${sans.length} parcours sans tracé gardé (relus en direct, ou pas du tout)`);
  // Et git les VERSIONNE (relecture du 28/11/2026 : `/data/*` les ignorait — présents sur le disque,
  // absents d'un clone, de la CI et de la licence publiée).
  const ignore = (f: string) => spawnSync("git", ["check-ignore", "-q", f]).status === 0;
  const tranches = readdirSync("data/traces").filter((f) => f.endsWith(".json.gz"));
  assert.equal(tranches.length, TRANCHES, `${tranches.length} tranches sur ${TRANCHES}`);
  for (const f of ["data/LICENCE.md", ...tranches.map((t) => `data/traces/${t}`)]) assert.ok(!ignore(f), `${f} est ignoré par git : jamais publié`);
  assert.deepEqual(faux.slice(0, 5), [], `${faux.length} parcours dont le tracé ne fait pas la distance affichée`);
});

test("doublons : le même tracé une seule fois par famille de sport, deux circuits voisins gardés", () => {
  const ligne = (lat: number, n = 80) => Array.from({ length: n }, (_, k) => [1 + k * 0.001, lat] as [number, number]);
  const t = ligne(49.4);
  const P = (osm_id: number, nom: string, sport: string, osm_type = "relation") => ({ osm_id, osm_type, nom, sport, distance_km: longueurKm(t) });
  const velo = ligne(49.45);
  const traces = new Map<number, [number, number][]>([[1, t], [2, t], [3, t], [4, velo], [5, velo], [6, ligne(49.403)]]);
  const r = doublons([P(1, "Canal du Puy - 3", "Running"), P(2, "Canal du Puy - 3", "Randonnée", "ign"), P(3, "Canal du Puy 3", "VTT"),
    P(4, "Boucle A vers B", "Vélo (Route)", "ign"), P(5, "Boucle B vers A", "VTT"), P(6, "Autre circuit", "Randonnée")], (p) => traces.get(p.osm_id) ?? null);
  assert.deepEqual([...r].sort(), [[2, 1], [4, 5]], "le même tracé reste deux fois dans une famille, ou un VTT / un circuit voisin (330 m) est retiré");
  assert.equal(nomNormalise("Boucle de Thil Saint-Thibault vers Flée (CDM)"), nomNormalise("Boucle de Thil Flée vers Saint-Thibault"));
  // Deux circuits de noms différents qui partagent 75 % de leurs chemins : deux circuits (règle des 85 %).
  const long = ligne(49.5, 100), a = long.slice(0, 80), b = long.slice(20);
  const Q = (osm_id: number, nom: string) => ({ osm_id, osm_type: "relation", nom, sport: "Randonnée", distance_km: longueurKm(a) });
  assert.equal(doublons([Q(11, "Circuit des Lacs"), Q(12, "Circuit des Vignes")], (p) => (p.osm_id === 11 ? a : b)).size, 0, "deux circuits voisins sous deux noms sont fusionnés");
  assert.equal(doublons([Q(11, "Circuit des Lacs"), Q(12, "Circuit des Lacs")], (p) => (p.osm_id === 11 ? a : b)).size, 1, "précondition : sous le même nom, c'est un doublon");
});

test("le catalogue livré : aucun doublon évident (même nom, même départ, même longueur, même famille)", () => {
  const fam = (s: string) => (s === "Vélo (Route)" || s === "VTT" ? "v" : "p");
  const vus = new Map<string, number>(), doubles: string[] = [];
  for (const p of livre as { osm_id: number; nom: string; sport: string; distance_km: number; lat: number; lng: number }[]) {
    const k = `${nomNormalise(p.nom)}|${fam(p.sport)}|${Math.round(p.lat * 500)}|${Math.round(p.lng * 350)}|${Math.round(p.distance_km * 5)}`;
    // Même nom, même départ, même longueur : un doublon si les TRACÉS se recouvrent (« Brévent » depuis
    // deux départs, deux liaisons voisines : 6 et 15 % — deux parcours).
    const autre = vus.get(k);
    if (autre == null) { vus.set(k, p.osm_id); continue; }
    const a = traceStockee(p.osm_id), b = traceStockee(autre);
    if (a && b && Math.min(recouvrement(a, b), recouvrement(b, a)) >= 0.5) doubles.push(`${p.nom} (${p.osm_id} = ${autre})`);
  }
  assert.deepEqual(doubles.slice(0, 5), [], `${doubles.length} doublon(s) : ${doubles.slice(0, 5).join(" ; ")}`);
});

test("chaque source du catalogue est citée dans data/LICENCE.md (la Licence Ouverte l'exige)", () => {
  const licence = readFileSync("data/LICENCE.md", "utf8");
  assert.match(licence, /`traces\/\*\.json\.gz`[\s\S]{0,200}bases de données dérivées d'OpenStreetMap/, "les tracés publiés dans le dépôt ne sont pas sous la licence du catalogue");
  const sources = new Set((livre as { source?: string }[]).map((p) => p.source).filter((x): x is string => !!x && !/OpenStreetMap|IGN|Rouen/.test(x)));
  const absentes = [...sources].filter((x) => !licence.includes(x.replace(/ \(.*\)$/, "")));
  assert.deepEqual(absentes, [], "source non citée");
  assert.ok(sources.size >= 15, `${sources.size} sources ouvertes au catalogue`);
});

test("le catalogue livré n'a plus de nom abîmé", () => {
  const abimes = livre.filter((p) =>
    /(?:^|\s)de\s+à(?:\s|$)|\sà$|\bfixme\b|\?\?|&quot;|&amp;|^\(.*\)$/i.test(p.nom) || !p.nom.trim());
  assert.deepEqual(abimes.map((p) => `${p.osm_id} ${p.nom}`).slice(0, 10), [], `${abimes.length} nom(s) abîmé(s)`);
});

test("le catalogue livré : identifiants uniques, sports connus, coordonnées en France, distances réelles", () => {
  const ids = new Set<number>();
  const SPORTS = new Set(["Running", "Trail", "Randonnée", "Vélo (Route)", "VTT"]);
  for (const p of livre) {
    assert.ok(!ids.has(p.osm_id), `identifiant en double : ${p.osm_id}`);
    ids.add(p.osm_id);
    assert.ok(SPORTS.has(p.sport), `${p.osm_id} : sport inconnu « ${p.sport} »`);
    assert.ok(p.lat >= 41 && p.lat <= 51.2 && p.lng >= -5.3 && p.lng <= 9.7, `${p.osm_id} : hors de France métropolitaine`);
    assert.ok(p.distance_km >= 1, `${p.osm_id} : distance ${p.distance_km} km`);
  }
  // Chaque parcours IGN livré se relit à l'IGN par un identifiant valable.
  const ign = (livre as { osm_id: number; osm_type?: string }[]).filter((p) => p.osm_type === "ign");
  assert.ok(ign.length > 15000, `seulement ${ign.length} parcours IGN livrés (import du 28/11/2026 : 17 753)`);
  for (const p of ign) { const c = cleabsDuCatalogue(String(p.osm_id)); assert.ok(c && estCleabs(c), `${p.osm_id} : identifiant IGN « ${c} »`); }
  assert.equal(cleabsDuCatalogue("1"), undefined, "un identifiant hors catalogue ne se relit pas à l'IGN");
  // Les randonnées ont leur place : plus seulement 61 sur 15 708.
  const rando = livre.filter((p) => p.sport === "Randonnée").length;
  assert.ok(rando > 1000, `seulement ${rando} randonnées`);
});

test("chercher une ville par son nom : sa commune et sa banlieue, les plus proches d'abord", () => {
  // Cyprien, 28/11/2026 (capture) : « Lille » + Running ne donnait que « Vtt N°2 · Lillebonne » ;
  // la recherche ne lisait ni la commune de départ ni les alentours.
  assert.equal(normaliserRecherche("  Villeneuve-d'Ascq "), "villeneuve d ascq");
  assert.equal(normaliserRecherche("Pérenchies"), "perenchies");
  const base = { difficulte: "Facile", type_parcours: "Boucle", denivele_negatif_m: 0, temps_estime: "", calories_kcal: 0, pente_mean: "", altitude_min_m: 0, altitude_max_m: 0, sport: "Running", distance_km: 6, denivele_positif_m: 0 } as const;
  const nord = { region: "Hauts-de-France", departement: "Nord" };
  const liste = [
    { ...base, id: 1, nom: "Vtt N°2 · Lillebonne", localisation: { region: "Normandie", departement: "Seine-Maritime" }, description: "Lillebonne → Gruchet", lat: 49.52, lng: 0.53 },
    { ...base, id: 2, nom: "Canal de Roubaix", localisation: nord, description: "Marquette-lez-Lille → Roubaix", lat: 50.68, lng: 3.07 },
    { ...base, id: 3, nom: "Autour de la Citadelle", localisation: nord, description: "Lille → Lille", lat: 50.64, lng: 3.04 },
    { ...base, id: 4, nom: "La Petite Marque", localisation: nord, description: "Villeneuve-d'Ascq → Villeneuve-d'Ascq", lat: 50.647, lng: 3.18 },
    { ...base, id: 5, nom: "Le Mont des Cats", localisation: nord, description: "Godewaersvelde → Godewaersvelde", lat: 50.79, lng: 2.66 },
    { ...base, id: 6, nom: "Digue de mer", localisation: nord, description: "Dunkerque → Bray-Dunes", lat: 51.05, lng: 2.37 },
  ] as ParcoursHdf[];
  assert.deepEqual(filterAndSort(liste, { q: "bray dunes" }).map((p) => p.id), [6], "la commune d'arrivée se cherche aussi");
  assert.deepEqual(filterAndSort(liste, { q: "Lille" }).map((p) => p.id), [3, 2, 4, 1], "Lille : la Citadelle d'abord, la banlieue (≤ 15 km, de la plus proche à la plus loin) ensuite, Lillebonne en dernier, pas le Mont des Cats (30 km)");
  assert.deepEqual(filterAndSort(liste, { q: "villeneuve d'ascq" }).map((p) => p.id).slice(0, 1), [4], "une commune s'écrit avec ou sans tiret ni accent");
  assert.deepEqual(filterAndSort(liste, { q: "citadelle" }).map((p) => p.id), [3], "un mot du nom trouve toujours le parcours");
  assert.equal(praticableEnCourant({ sport: "Randonnée", distance_km: 13.8, denivele_positif_m: 227, nom: "Vtt N°2 · Lillebonne" }), false, "un circuit VTT n'est pas proposé en course");
  assert.equal(praticableEnCourant({ sport: "Randonnée", distance_km: 13.8, denivele_positif_m: 227, nom: "Le Hamel au Coeur" }), true);
  assert.equal(praticableEnCourant({ sport: "Randonnée", distance_km: 10, denivele_positif_m: 50, nom: "Circuit pédestre et VTT des étangs" }), true, "un circuit mixte se court");
  assert.equal(praticableEnCourant({ sport: "Randonnée", distance_km: 10, denivele_positif_m: 50, nom: "Vtt du Barrandon" }), false, "« Barrandon » n'est pas une randonnée");
  assert.equal(praticableEnCourant({ sport: "Randonnée", distance_km: 8, denivele_positif_m: 50, nom: "Brassac VTT12 rouge" }), false, "« VTT12 » est un circuit VTT");
  assert.equal(praticableEnCourant({ sport: "Randonnée", distance_km: 8, denivele_positif_m: 50, nom: "Circuit des Vttoz" }), true, "« Vttoz » n'est pas un VTT");
  assert.equal(normaliserRecherche("Au Cœur de la Flandre"), "au coeur de la flandre", "« coeur » doit trouver « Cœur »");
  // Homonymes : le filtre de département choisit la bonne ville (relecture du 28/11/2026, « Bray »).
  const bray = [
    { ...base, id: 21, nom: "Bois de Bray", localisation: { region: "Bourgogne-Franche-Comté", departement: "Saône-et-Loire" }, description: "Bray → Bray", lat: 46.49, lng: 4.72 },
    { ...base, id: 22, nom: "Vallon de Bray", localisation: { region: "Bourgogne-Franche-Comté", departement: "Saône-et-Loire" }, description: "Bray → Bray", lat: 46.5, lng: 4.73 },
    { ...base, id: 23, nom: "Plage", localisation: nord, description: "Bray → Bray", lat: 51.07, lng: 2.52 },
    { ...base, id: 24, nom: "Dunes du Perroquet", localisation: nord, description: "Ghyvelde → Ghyvelde", lat: 51.08, lng: 2.55 },
    { ...base, id: 25, nom: "Bray loin", localisation: nord, description: "Somain → Bray", lat: 50.36, lng: 3.28 },
  ] as ParcoursHdf[];
  assert.deepEqual(filterAndSort(bray, { q: "bray", departement: "Nord" }).map((p) => p.id), [23, 24, 25], "au filtre Nord, « Bray » se range autour de la Bray du Nord");
});

test("en vrai : « Lille » au filtre Running sort la Citadelle d'abord et une vingtaine de parcours autour", () => {
  // Le catalogue LIVRÉ, lu comme la route le lit (la route elle-même garde en mémoire le faux
  // catalogue d'un test plus haut) : commune de départ → arrivée, « praticable en courant ».
  type Brut = { osm_id: number; nom: string; sport: string; distance_km: number; denivele_positif_m?: number; denivele_negatif_m?: number; lat: number; lng: number; region?: string; departements?: string[] | string; depart?: string; arrivee?: string };
  const catalogue = (livre as Brut[]).map((p) => ({
    id: p.osm_id, nom: p.nom, sport: p.sport, distance_km: p.distance_km, denivele_positif_m: p.denivele_positif_m ?? 0, lat: p.lat, lng: p.lng,
    localisation: { region: p.region ?? "", departement: Array.isArray(p.departements) ? (p.departements[0] ?? "") : (p.departements ?? "") },
    description: [p.depart, p.arrivee].filter((v) => v && v !== "None").join(" → "),
    courable: praticableEnCourant({ sport: p.sport, distance_km: p.distance_km, denivele_positif_m: p.denivele_positif_m ?? 0, denivele_negatif_m: p.denivele_negatif_m ?? 0, nom: p.nom }),
  })) as unknown as ParcoursHdf[];
  const lille = filterAndSort(catalogue, { q: "Lille", sport: "Running" });
  assert.equal(lille[0]?.nom, "Autour de la Citadelle", `premier résultat : ${lille[0]?.nom}`);
  assert.ok(lille.length >= 20, `seulement ${lille.length} parcours de course pour « Lille »`);
  assert.ok(!lille.some((p) => /vtt/i.test(p.nom)), "un circuit VTT proposé en course");
});

test("la carte et le catalogue mesurent le relief PAREIL, point pour point", async () => {
  // Cyprien, 28/11/2026 : la fiche disait 0 m de D+, la carte 138 m, pour la même Citadelle.
  const trace: LL[] = Array.from({ length: 40 }, (_, i) => [3.03 + i * 0.001, 50.64 + Math.sin(i / 5) * 0.001]);
  const relief = (lat: number, lng: number) => 20 + 6 * Math.sin(lng * 900) + 3 * Math.cos(lat * 1500);
  const ll = pointsDeMesure(trace);
  const catalogue = reliefDepuisAltitudes(ll, ll.map(([lng, lat]) => relief(lat, lng)));
  const carte = await chargerProfil(trace.map(([lng, lat]) => ({ lat, lng })), {
    fetch: (async (_u: string, init?: RequestInit) => {
      const b = JSON.parse(String(init?.body)) as { lon: string; lat: string };
      const lons = b.lon.split("|").map(Number), lats = b.lat.split("|").map(Number);
      return new Response(JSON.stringify({ elevations: lats.map((la, i) => relief(la, lons[i])) }), { status: 200 });
    }) as unknown as typeof fetch,
  });
  assert.ok(carte && !("manque" in catalogue));
  const c = catalogue as { dp: number; dm: number; min: number; max: number };
  assert.deepEqual([carte!.gain, carte!.perte, carte!.min, carte!.max], [c.dp, c.dm, c.min, c.max], "la fiche et la carte se contredisent");
  assert.ok(c.dp > 0, "l'exemple n'a pas de relief : il ne prouve rien");
  // Hors couverture (frontière, mer) : « je ne sais pas », jamais un D+ calculé sur un morceau.
  assert.deepEqual(reliefDepuisAltitudes(ll, ll.map((_, i) => (i % 3 ? 20 : null))), { manque: true });
});

test("les champs qui découlent du relief suivent la nouvelle mesure, et l'attribution la dit", () => {
  const plat = champsDuRelief({ sport: "Randonnée", distance_km: 5.41 }, { dp: 8, dm: 8, min: 17, max: 22, pente: 4 });
  assert.equal(plat.denivele_positif_m, 8);
  assert.equal(plat.difficulte, "Facile");
  assert.equal(plat.temps_estime, "1h08", "5,41 km à 4,8 km/h (67,6 min) + 8 m de montée (0,8 min)");
  assert.equal(plat.mesure_relief_v, MESURE_RELIEF_V);
  const raide = champsDuRelief({ sport: "Trail", distance_km: 10 }, { dp: 2000, dm: 2000, min: 500, max: 2500, pente: 40 });
  assert.equal(raide.difficulte, "Difficile");
  // Une longue DESCENTE raide coûte comme une montée : « La Gittaz » (4,6 km, 29 m de D+, 1 031 m de D−).
  const descente = champsDuRelief({ sport: "Trail", distance_km: 4.62 }, { dp: 29, dm: 1031, min: 1127, max: 2133, pente: 52 });
  assert.notEqual(descente.difficulte, "Facile", "1 000 m de descente en 4,6 km présentés comme faciles");
  assert.ok(descente.duree_min > 90, `${descente.duree_min} min pour descendre 1 000 m`);
  assert.equal(sourceAvecRelief("© les contributeurs d'OpenStreetMap", "relation"), "OpenStreetMap (ODbL) · dénivelé IGN RGE ALTI");
  assert.equal(sourceAvecRelief("IGN, BD TOPO® (11/2026)", "ign"), "IGN, BD TOPO® (11/2026)");
});

test("en vrai : le relief du catalogue est celui de son tracé (Citadelle plate, Gittaz qui descend)", () => {
  type P = { nom: string; denivele_positif_m: number; denivele_negatif_m: number; mesure_relief_v?: number; confiance_denivele?: string; osm_type?: string; source?: string };
  const complet = JSON.parse(readFileSync("data/parcours_certifies.json", "utf8")) as P[];
  const citadelle = complet.find((p) => p.nom === "Autour de la Citadelle")!;
  assert.ok(citadelle.denivele_positif_m <= 50, `Citadelle : ${citadelle.denivele_positif_m} m de D+ (Cyprien : « maximum 50 m »)`);
  // « La Gittaz » : 1 030 m de D+ à la fiche pour un tracé gardé qui descendait ; remesurée puis
  // remise dans le sens de la montée (le tracé gardé a suivi) : environ 1 030 m de D+, 30 de D−.
  const gittaz = complet.find((p) => p.nom === "La Gittaz - Le Daillait")!;
  assert.ok(gittaz.denivele_positif_m > 900 && gittaz.denivele_negatif_m < 100, `Gittaz : D+ ${gittaz.denivele_positif_m}, D− ${gittaz.denivele_negatif_m}`);
  const nonMesures = complet.filter((p) => p.mesure_relief_v !== MESURE_RELIEF_V);
  assert.ok(nonMesures.length <= 50, `${nonMesures.length} parcours gardent un relief d'une autre méthode (28/11/2026 : 33, altitude incomplète)`);
  // Chaque fiche : difficulté et durée tirées de SON relief, descente comprise (même les non remesurées).
  const incoherents = (complet as (P & { sport: string; distance_km: number; difficulte: string; temps_estime: string })[])
    .filter((p) => champsDuRelief(p, { dp: p.denivele_positif_m, dm: Math.abs(p.denivele_negatif_m), min: 0, max: 0, pente: 0 }).difficulte !== p.difficulte);
  assert.equal(incoherents.length, 0, `${incoherents.length} fiches dont la difficulté ne suit pas leur relief (ex. ${incoherents.slice(0, 3).map((p) => p.nom).join(", ")})`);
  assert.ok(!complet.some((p) => p.osm_type === "relation" && p.mesure_relief_v === MESURE_RELIEF_V && !/dénivelé IGN RGE ALTI/.test(p.source ?? "")), "un relief IGN sans l'attribution de l'IGN");
});

test("formats : Lambert 93, coniques CC, WKB, GeoPackage, Shapefile, GPX, CSV et WKT lus juste ; un système inconnu n'est pas deviné", () => {
  const proche = (a: number[], b: number[], tol = 1e-5) => assert.ok(Math.abs(a[0] - b[0]) < tol && Math.abs(a[1] - b[1]) < tol, `${a} ≠ ${b}`);
  proche(lambert93([652469.02, 6862035.26]), [2.3522, 48.8566], 1e-4);           // Notre-Dame de Paris
  proche(lambert93([700000, 6600000]), [3, 46.5]);                                 // origine du Lambert 93
  proche(coniqueConforme(49)([1700000, 8200000]), [3, 49]);                         // origine du CC49
  assert.equal(systemeDe('PROJCS["RGF_1993_CC49",GEOGCS["GCS_RGF_1993"'), 3949);
  assert.equal(systemeDe('PROJCS["RGF_1993_Lambert_93",GEOGCS["GCS_RGF_1993"'), 2154);
  assert.equal(systemeDe('GEOGCS["GCS_WGS_1984",DATUM["D_WGS_1984"'), 4326);
  assert.throws(() => versWgs84(null), /inconnu/, "un fichier sans système n'est pas lu comme du WGS 84");
  assert.throws(() => versWgs84(27572), /27572/, "le Lambert II n'est pas lu comme du Lambert 93");
  // EWKB : ligne avec SRID (Nièvre) ; GeoPackage : en-tête « GP » + enveloppe, puis WKB ISO 3D.
  const octets = (n: number[], f: (v: DataView) => void) => { const b = new Uint8Array(n.length ? n[0] : 0); f(new DataView(b.buffer)); return b; };
  const ewkb = octets([1 + 4 + 4 + 4 + 2 * 16], (v) => { v.setUint8(0, 1); v.setUint32(1, 0x20000002, true); v.setInt32(5, 2154, true); v.setUint32(9, 2, true);
    [[700000, 6600000], [700100, 6600100]].forEach(([x, y], i) => { v.setFloat64(13 + 16 * i, x, true); v.setFloat64(21 + 16 * i, y, true); }); });
  assert.deepEqual(lireWkb(ewkb), { srid: 2154, lignes: [[[700000, 6600000], [700100, 6600100]]] });
  const gp = octets([8 + 32 + 1 + 4 + 4 + 2 * 24], (v) => { v.setUint8(0, 0x47); v.setUint8(1, 0x50); v.setUint8(3, 0b011); v.setInt32(4, 2154, true);
    const o = 40; v.setUint8(o, 1); v.setUint32(o + 1, 1002, true); v.setUint32(o + 5, 2, true);
    [[1, 2, 99], [3, 4, 98]].forEach((p, i) => p.forEach((c, k) => v.setFloat64(o + 9 + 24 * i + 8 * k, c, true))); });
  assert.deepEqual(lireWkb(gp), { srid: 2154, lignes: [[[1, 2], [3, 4]]] }, "l'altitude (Z) décale les points suivants si elle n'est pas sautée");
  // Shapefile : un enregistrement « polyligne » à deux parties, et sa table.
  const shp = octets([100 + 8 + 44 + 2 * 4 + 4 * 16], (v) => { v.setInt32(100 + 4, (44 + 8 + 64) / 2, false); const d = 108; v.setInt32(d, 3, true); v.setInt32(d + 36, 2, true); v.setInt32(d + 40, 4, true);
    v.setInt32(d + 44, 0, true); v.setInt32(d + 48, 2, true); [[0, 0], [1, 1], [5, 5], [6, 6]].forEach(([x, y], i) => { v.setFloat64(d + 52 + 16 * i, x, true); v.setFloat64(d + 60 + 16 * i, y, true); }); });
  assert.deepEqual(lireShp(shp), [[[[0, 0], [1, 1]], [[5, 5], [6, 6]]]]);
  const dbf = octets([32 + 32 + 1 + 1 + 10], (v) => { v.setUint32(4, 1, true); v.setUint16(8, 65, true); v.setUint16(10, 11, true);
    "NOM".split("").forEach((c, i) => v.setUint8(32 + i, c.charCodeAt(0))); v.setUint8(32 + 11, 67); v.setUint8(32 + 16, 10); v.setUint8(64, 0x0d);
    v.setUint8(65, 0x20); [...Buffer.from("Côte", "latin1")].forEach((c, i) => v.setUint8(66 + i, c)); for (let i = 4; i < 10; i++) v.setUint8(66 + i, 0x20); });
  assert.deepEqual(lireDbf(dbf), [{ NOM: "Côte" }]);
  const efface = Uint8Array.from(dbf); efface[65] = 0x2a;
  assert.deepEqual(lireDbf(efface), [{ NOM: "Côte", __supprime__: "oui" }], "un enregistrement effacé (« * ») lu comme vivant");
  const gpx = lireGpx(`<gpx><trk><name>Boucle &amp; bois</name><trkseg><trkpt lat="45.1" lon="5.2"/><trkpt lat="45.2" lon="5.3"></trkpt></trkseg><trkseg><trkpt lat="1" lon="2"/></trkseg></trk></gpx>`);
  assert.deepEqual(gpx, [{ nom: "Boucle & bois", lignes: [[[5.2, 45.1], [5.3, 45.2]]] }], "lat/lon inversés, ou un segment d'un point gardé");
  assert.deepEqual(lireWkt("MULTILINESTRING((0 0,1 1),(2 2,3 3))"), [[[0, 0], [1, 1]], [[2, 2], [3, 3]]]);
  assert.deepEqual(lireWkt("LINESTRING Z (0 0 5, 1 1 6)"), [[[0, 0], [1, 1]]]);
  assert.deepEqual(lireWkt("POINT(1 2)"), []);
  // Un .prj « Lambert conique conforme » se lit d'après SES paramètres (Nevers : le CC47 sous le nom « RGF_1993_Lambert_Zone_6 »).
  const prjNevers = 'PROJCS["RGF_1993_Lambert_Zone_6",GEOGCS["GCS_RGF_1993",DATUM["D_RGF_1993",SPHEROID["GRS_1980",6378137.0,298.257222101]],PRIMEM["Greenwich",0.0],UNIT["Degree",0.0174532925199433]],PROJECTION["Lambert_Conformal_Conic"],PARAMETER["False_Easting",1700000.0],PARAMETER["False_Northing",6200000.0],PARAMETER["Central_Meridian",3.0],PARAMETER["Standard_Parallel_1",46.25],PARAMETER["Standard_Parallel_2",47.75],PARAMETER["Latitude_Of_Origin",47.0],UNIT["Meter",1.0]]';
  proche(projectionDuPrj(prjNevers)([1700000, 6200000]), [3, 47]);
  proche(projectionDuPrj(prjNevers)([1720000, 6230000]), coniqueConforme(47)([1720000, 6230000]), 1e-9);
  const prjLambertII = 'PROJCS["NTF_Paris_Lambert_II_etendu",GEOGCS["GCS_NTF_Paris",DATUM["D_NTF",SPHEROID["Clarke_1880_IGN",6378249.2,293.46602]],PRIMEM["Paris",2.33722917],UNIT["Grad",0.0157079632679489]],PROJECTION["Lambert_Conformal_Conic"],PARAMETER["False_Easting",600000.0],PARAMETER["False_Northing",2200000.0],PARAMETER["Central_Meridian",0.0],PARAMETER["Standard_Parallel_1",45.898918964419],PARAMETER["Standard_Parallel_2",47.696014502038],PARAMETER["Latitude_Of_Origin",46.8],UNIT["Meter",1.0]]';
  assert.throws(() => projectionDuPrj(prjLambertII), /inconnu/, "un Lambert II (ellipsoïde de Clarke, méridien de Paris) lu comme du RGF93");
  // Lorient : une géométrie vide mal écrite ne fait plus échouer tout le fichier.
  const dossier = mkdtempSync(join(tmpdir(), "pacevo-geojson-"));
  writeFileSync(join(dossier, "l.json"), '{"type":"FeatureCollection","features":[{"type":"Feature","geometry":{"type":"MultiLineString",},"properties":{"nom_iti":"A"}},{"type":"Feature","geometry":{"type":"LineString","coordinates":[[1,45],[1.1,45]]},"properties":{"nom_iti":"B"}}]}');
  assert.deepEqual(geojsonRepare(join(dossier, "l.json")).map((o) => o.properties.nom_iti), ["A", "B"]);
  assert.deepEqual(lireCsv('a,b\n"x, ""y""","l1\nl2"\r\nz,\n'), [{ a: 'x, "y"', b: "l1\nl2" }, { a: "z", b: "" }]);
});

test("OSM : un parcours de santé (route=fitness_trail) est une boucle à courir, une route d'un autre sport reste écartée", () => {
  assert.equal(typeSportif({ type: "route", route: "fitness_trail", name: "Parcours de santé du Bois" }), "running");
  assert.equal(sportDepuisOsm(typeSportif({ type: "route", route: "fitness_trail" }), 2.1, 10), "Running");
  assert.equal(raisonDeRetrait({ type: "route", route: "fitness_trail" }), null);
  assert.match(raisonDeRetrait({ type: "route", route: "horse" }) ?? "", /plus un itinéraire sportif/);
});

test("écart OSM : ni GR® caché dans un réseau national ou régional, ni tronçon sans nom, ni points-nœuds ; une étape nommée par ses bouts", () => {
  const R = (id: number, tags: Record<string, string>) => ({ type: "relation", id, tags: { type: "route", ...tags } });
  const connus = new Set([1]);
  assert.equal(raisonEcart(R(1, { route: "hiking", name: "Déjà là" }), connus), "déjà au catalogue");
  assert.match(raisonEcart(R(2, { route: "hiking", network: "nwn", from: "Culoz", to: "Yenne" }), connus) ?? "", /national/, "une étape de GR sans nom ni référence passe");
  assert.match(raisonEcart(R(3, { route: "hiking", network: "rwn", name: "Tour du Revermont" }), connus) ?? "", /régional/);
  assert.match(raisonEcart(R(4, { route: "hiking", network: "lwn" }), connus) ?? "", /sans nom/, "un tronçon de réseau sans nom reçoit un nom inventé");
  assert.match(raisonEcart(R(5, { route: "bicycle", network: "rcn", ref: "8-6" }), connus) ?? "", /points-nœuds/);
  assert.match(raisonEcart(R(6, { route: "hiking", network: "lwn", name: "Boucle", ref: "GR 5" }), connus) ?? "", /FFRandonnée/);
  assert.match(raisonEcart(R(7, { route: "hiking", name: "Projet", state: "proposed" }), connus) ?? "", /projet/);
  assert.equal(raisonEcart(R(8, { route: "bicycle", network: "ncn", from: "Belley", to: "Groslée", ref: "EV17" }), connus), null, "une étape de véloroute est un candidat");
  assert.equal(raisonEcart(R(9, { route: "hiking", network: "lwn", name: "Boucle des étangs" }), connus), null);
  assert.equal(raisonEcart(R(10, { route: "fitness_trail", name: "Parcours de santé" }), connus), null);
  assert.match(raisonEcart(R(15, { route: "hiking", network: "lwn", name: "Autour de Baffie", ref: "PR 3" }), connus) ?? "", /« PR »/, "règle stricte par défaut : une référence PR n'est pas ajoutée");
  assert.equal(raisonEcart(R(15, { route: "hiking", network: "lwn", name: "Autour de Baffie", ref: "PR 3" }), connus, { avecPr: true }), null);
  assert.match(raisonEcart(R(11, { route: "hiking", network: "lwn", name: "Colle dei Signori – Passo Tanarello", "osmc:symbol": "red:red:white_stripe:A35:black" }), connus) ?? "", /italien/);
  assert.match(raisonEcart(R(12, { route: "hiking", network: "lwn", from: "Cima Fourmier, bivio TOS625A", to: "Col Bourget" }), connus) ?? "", /italien/);
  assert.match(raisonEcart(R(13, { route: "mtb", name: "Circuit noir", operator: "VTT-FFC" }), connus) ?? "", /fédération/);
  assert.match(raisonEcart(R(20, { route: "mtb", name: "Tour de la Forêt de Pail - Circuit n°6 - Base VTT FFCT" }), connus) ?? "", /fédération/, "le label FFCT au nom");
  assert.equal(raisonEcart(R(14, { route: "hiking", network: "lwn", name: "Sentier du Bivouac", "osmc:symbol": "yellow:white:yellow_bar" }), connus), null, "« Bivouac » n'est pas « bivio »");
  assert.equal(nomRelation({ from: "Belley", to: "Groslée" }), "Belley – Groslée");
  assert.match(raisonEcart(R(16, { route: "hiking", network: "lwn", from: "Le Not", to: "Le Pré Jacquot" }), connus) ?? "", /tronçon de réseau/, "un tronçon entre deux poteaux n'est pas un parcours");
  assert.match(raisonEcart(R(17, { route: "bicycle", network: "lcn", from: "Annecy", to: "Sévrier" }), connus) ?? "", /tronçon de réseau/, "un tronçon de réseau cyclable local sans numéro");
  assert.match(raisonEcart(R(19, { route: "bicycle", network: "ncn", from: "Lyon", to: "Vienne" }), connus) ?? "", /tronçon de réseau/, "une véloroute nationale sans numéro d'étape");
  assert.match(raisonEcart(R(18, { route: "hiking", network: "lwn", name: "Sentier des Roches", operator: "Club Vosgien" }), connus) ?? "", /Club Vosgien/);
  assert.equal(nomRelation({ from: "Belley", to: "Belley" }), "", "une boucle sans nom n'est pas nommée « Belley – Belley »");
});

test("doublons : la grille connaît TOUT le catalogue du moment (une seconde passe voit les ajouts de la première)", () => {
  const boucle = Array.from({ length: 80 }, (_, k) => [0.98 + 0.01 * Math.cos(k / 12.7), 48.14 + 0.01 * Math.sin(k / 12.7)] as [number, number]);
  const autre = boucle.map(([x, y]) => [x + 0.2, y] as [number, number]);
  // Le fichier préparé ne connaît que le parcours 1 ; le 2 vient d'être ajouté (tracé gardé), le 3 porte son tracé.
  const g = grilleDuCatalogue([{ osm_id: 1 }, { osm_id: 2 }, { osm_id: 3, coordinates: autre }], JSON.stringify({ id: 1, c: [[5, 45], [5.1, 45]] }), (id) => (id === 2 ? boucle : null));
  assert.equal(g.doublon(boucle), "cat-2", "« Promenade des eaux secrètes – boucle n°10 » entrait deux fois (eure-et-loir-velo puis perche-velo)");
  assert.equal(g.doublon(autre), "cat-3", "le tracé porté par la fiche (IGN, Métropole) est ignoré");
  assert.ok(g.contient("cat-1"));
});

test("Licence Ouverte : CHAQUE source ouverte cite son producteur et sa date ; les fiches anciennes reçoivent la date", () => {
  for (const x of SOURCES_OUVERTES) assert.match(x.attribution, /\((0[1-9]|1[0-2])\/20\d\d\)$/, `${x.cle} : date de mise à jour absente de l'attribution`);
  const a = ["Eurométropole de Strasbourg, boucles sportives Vitaboucle (10/2026)", "Ville de Rennes, parcours pédestres (11/2018)"];
  assert.equal(attributionDatee("Eurométropole de Strasbourg, boucles sportives Vitaboucle", a), a[0]);
  assert.equal(attributionDatee("Ville de Rennes, parcours pédestres (2018)", a), a[1], "l'année seule devient le mois et l'année");
  assert.equal(attributionDatee("IGN, BD TOPO® (11/2026)", a), null);
  assert.equal(attributionDatee("X", ["X (01/2020)", "X (02/2021)"]), null, "deux sources de même texte : on ne choisit pas");
  assert.equal(SOURCES_OUVERTES.find((x) => x.cle === "cannes-sp")!.page, "https://www.data.gouv.fr/datasets/parcours-sportifs-super-parcours", "la page du Super Parcours pointait vers l'Urban Trail");
});

test("audit des ajouts : distance, départ, type, relief remesuré, difficulté et marques contrôlés un par un", () => {
  const boucle = Array.from({ length: 120 }, (_, k) => [2 + 0.02 * Math.cos((2 * Math.PI * k) / 119), 47 + 0.02 * Math.sin((2 * Math.PI * k) / 119)] as [number, number]);
  const km = longueurKm(boucle);
  const ch = champsDuRelief({ sport: "Randonnée", distance_km: km }, { dp: 120, dm: 120, min: 0, max: 0, pente: 0 });
  const P = { osm_id: 9_000_000_123, osm_type: "ouvert", nom: "Boucle des étangs", sport: "Randonnée", distance_km: Math.round(km * 100) / 100, lat: boucle[0][1], lng: boucle[0][0],
    type_parcours: "Boucle", denivele_positif_m: 120, denivele_negatif_m: 120, difficulte: ch.difficulte };
  assert.deepEqual(defauts(P, boucle, { dp: 118, dm: 125 }), [], "une fiche juste a des défauts");
  assert.deepEqual(defauts(P, null), ["tracé absent"]);
  assert.match(defauts({ ...P, distance_km: P.distance_km * 1.3 }, boucle).join(" "), /distance/);
  assert.match(defauts({ ...P, lat: P.lat + 0.01 }, boucle).join(" "), /point de la fiche/);
  assert.match(defauts({ ...P, type_parcours: "Aller simple" }, boucle).join(" "), /Aller simple/);
  assert.match(defauts(P, boucle, { dp: 400, dm: 400 }).join(" "), /remesuré D\+400/, "un relief faux n'est pas vu");
  assert.match(defauts({ ...P, difficulte: "Difficile" }, boucle).join(" "), /difficulté/);
  assert.match(defauts({ ...P, nom: "La Vélodyssée®" }, boucle).join(" "), /marque déposée/);
  assert.match(defauts({ ...P, nom: "PR 12 Le moulin" }, boucle).join(" "), /GR®\/GRP®\/PR®/);
});

test("tracés gardés : les nouveaux parcours s'AJOUTENT, aucun tracé existant n'est remplacé ni perdu", () => {
  const ligne = (n: number, lat = 45): [number, number][] => Array.from({ length: n }, (_, k) => [5 + k * 0.001, lat]);
  const tranches: Record<string, string>[] = Array.from({ length: TRANCHES }, () => ({}));
  tranches[trancheDe(7)]["7"] = "ANCIEN";
  tranches[trancheDe(42)]["42"] = "AUTRE";
  const km = longueurKm(ligne(100));
  const bilan = ajouter(tranches, [{ id: 7, c: ligne(100) }, { id: 9_000_000_001, c: ligne(100) }, { id: 9_000_000_002, c: ligne(30) }, { id: 9_000_000_003, c: ligne(100) }],
    new Map([[7, km], [9_000_000_001, km], [9_000_000_002, km]]));
  assert.equal(tranches[trancheDe(7)]["7"], "ANCIEN", "un tracé déjà gardé a été remplacé");
  assert.equal(tranches[trancheDe(42)]["42"], "AUTRE", "un tracé sans rapport a disparu");
  assert.ok(tranches[trancheDe(9_000_000_001)]["9000000001"], "le tracé d'un parcours ajouté n'est pas gardé");
  assert.equal(tranches[trancheDe(9_000_000_002)]["9000000002"], undefined, "un tracé trop court pour sa distance est gardé quand même");
  assert.deepEqual(bilan, { "déjà gardé (laissé tel quel)": 1, "gardé": 1, "longueur différente du catalogue (> 15 %)": 1, "absent du catalogue": 1 });
});

test("sources ajoutées : « PR » sort du nom, comité FFRandonnée, GR®, GRP® et SityTrail écartés, tronçons réunis", () => {
  assert.deepEqual(sansTypePr("PR36 Le chemin de Masmolène"), { nom: "Le chemin de Masmolène", reseau: "PR36" });
  assert.deepEqual(sansTypePr("Marais de Trestel PR"), { nom: "Marais de Trestel", reseau: "PR" });
  assert.deepEqual(sansTypePr("Variante PR45 Le sentier du terroir"), { nom: "Variante Le sentier du terroir", reseau: "PR45" });
  assert.equal(sansTypePr("Variante PR44").nom, "", "un nom qui n'est plus qu'un numéro est vidé (donc écarté)");
  assert.deepEqual(sansTypePr("Prairie du Cailly"), { nom: "Prairie du Cailly", reseau: "" });
  assert.equal(marqueFfrandonnee(sansTypePr("PR2 La Coste").nom), null);
  for (const p of ["CDRP", "FFRP", "Comité départemental de randonnée pédestre", "LTC,CDRP"]) assert.ok(producteurFfrandonnee(p), p);
  for (const b of ["Pr (jaune) + Gr (blanc et rouge)", "Gr (blanc et rouge)", "Blanc et rouge", "Jaune et blanc/rouge", "PR GR", "GR®", "GRP", "Jaune et rouge"]) assert.ok(balisageGr(b), b);
  for (const b of ["jaune", "Pr (jaune)", "PR", "VTT", "Vert", "Les Grès", ""]) assert.ok(!balisageGr(b), b);
  for (const p of ["CC ENTRE LOIRE ET MORVAN", "Département", "Confédération VTT22", ""]) assert.ok(!producteurFfrandonnee(p), p);
  const src = (cle: string) => SOURCES_OUVERTES.find((s) => s.cle === cle)!;
  const L = (x = 0) => ({ type: "LineString", coordinates: [[x, 45], [x + 0.01, 45]] });
  const o = (properties: Record<string, unknown>, x = 0) => ({ properties, geometry: L(x) });
  const noms = (cle: string, os: ReturnType<typeof o>[]) => src(cle).lire(os).map((c) => c.nom);
  assert.ok(["nievre", "pyrenees-atlantiques", "lunel-vtt", "centre-val-de-loire-velo", "coeur-de-beauce-velo", "perche-velo", "besancon", "eure-et-loir-velo", "eure-et-loir-vtt",
    "orange-velo", "lorient", "chatellerault", "gers-velo", "dordogne", "grand-chambord"].every((c) => !SOURCES_OUVERTES.some((x) => x.cle === c)),
    "un jeu dont les lignes sont produites par des tiers (offices de tourisme, intercommunalités, comité) : la Licence Ouverte de l'éditeur ne les couvre pas");
  assert.deepEqual(noms("cotes-darmor", [o({ id_local: 9, nom_itineraire: "Coproduit", producteur: "LTC,CDRP", pratique: "Pédestre" }), o({ id_local: 10, nom_itineraire: "D'une commune", producteur: "Commune", pratique: "Pédestre" })]), [], "un comité, ou une commune, parmi les producteurs passe");
  assert.deepEqual(noms("lyon-ens", [o({ identifiant: 1, nom: "Le Bois de Serres", type: "boucle", gestionnaire: "ENS Vallons de Serres" }), o({ identifiant: 2, nom: "Bout", type: "portion", gestionnaire: "ENS Vallons de Serres" }),
    o({ identifiant: 3, nom: "Lien", type: "liaison", gestionnaire: "ENS Vallons de Serres" }), o({ identifiant: 4, nom: "Sans gestionnaire", type: "boucle" })]), ["Le Bois de Serres"]);
  assert.deepEqual(noms("nevers", [o({ nom: "Sentier du Castor" }), o({ nom: "Projet de continuité sentier du Castor" }), o({ nom: "CD 58" })]), ["Sentier du Castor"]);
  assert.deepEqual(noms("clermont-escapad", [o({ id_local: 1, nom_itineraire: "Autour de Chatrat", balisage: "Ronds jaunes" }), o({ id_local: 2, nom_itineraire: "Puy", balisage: "Ronds jaunes dans les deux sens et GR" })]), ["Autour de Chatrat"]);
  assert.ok(!SOURCES_OUVERTES.some((s) => s.cle === "m2a"), "le jeu coproduit par le Club Vosgien est écarté en attendant la décision de Cyprien");
  assert.deepEqual(noms("alpes-haute-provence", [o({ id: 1, nom: "Avec un GR", reseaux: "VTT, GR®", pratique: "Randonnée VTT" }), o({ id: 2, nom: "Local", reseaux: "PR", pratique: "Randonnée pédestre" })]), ["Local"]);
  assert.deepEqual(noms("cotes-darmor", [o({ id_local: 1, nom_itineraire: "Comité", producteur: "CDRP", pratique: "Pédestre" }), o({ id_local: 2, nom_itineraire: "Sur un GR", producteur: "Département des Côtes d'Armor", pratique: "Pédestre", balisage: "GR®" }),
    o({ id_local: 3, nom_itineraire: "Marais PR", producteur: "Département des Côtes d'Armor", pratique: "Pédestre", balisage: "PR" })]), ["Marais"]);
  assert.ok(!SOURCES_OUVERTES.some((s) => s.cle === "gard" || /pic-saint-loup/.test(s.url)), "des PR® possiblement homologués par la FFRandonnée (Gard), ou dits agréés par elle (Grand Pic Saint-Loup)");
  // Quatrième visa : des PR du comité sous un autre producteur (Lannion, Frontonnais), des liens vers l'agence de
  // tourisme (Hérault vélo), une véloroute et des lignes d'un autre département (Doubs), des codes non documentés (Haute-Garonne).
  for (const c of ["lannion", "frontonnais", "herault-velo", "doubs-velo", "haute-garonne", "brest-pietons", "isere-vtt"]) assert.ok(!SOURCES_OUVERTES.some((x) => x.cle === c), `${c} : retiré au quatrième ou au cinquième visa`);
  // Le cache de mesure d'une source ouverte suit le nom ET le tracé, pas le rang dans le fichier : une ligne écartée
  // décalait les rangs et « VTT la Chourade » (6,5 km) recevait la mesure d'un circuit de 14,8 km (29/11/2026).
  const ligne = (nom: string, x: number) => ({ cle: "ouv-herault-pdesi-3", source: "ouvert" as const, nom, segments: [[[x, 43], [x + 0.01, 43]]] as LL[][] });
  assert.notEqual(cleDeMesure(ligne("VTT la Chourade", 3)), cleDeMesure(ligne("VTT le Tour de Favet", 3)), "même rang, autre circuit : même mesure");
  assert.notEqual(cleDeMesure(ligne("VTT la Chourade", 3)), cleDeMesure(ligne("VTT la Chourade", 3.5)), "même nom, autre tracé : même mesure");
  assert.equal(cleDeMesure(ligne("VTT la Chourade", 3)), cleDeMesure(ligne("VTT la Chourade", 3)));
  assert.equal(cleDeMesure({ cle: "osm-42", source: "osm", nom: "x" }), "osm-42", "OSM garde son identifiant (le tracé est relu à part)");
  // … et l'import ne lit ni n'écrit le cache par autre chose (site d'appel, pas seulement la règle).
  const sourceImport = readFileSync("scripts/parcours-importer.ts", "utf8").replace(/\/\*[\s\S]*?\*\/|(^|[^:])\/\/.*$/gm, "$1");
  const acces = sourceImport.match(/mesures\.(has|get|set)\(([^,)]+)/g) ?? [];
  assert.ok(acces.length >= 4 && acces.every((x) => /\(cleDeMesure\(c$/.test(x)), `accès au cache : ${acces.join(" ; ")}`);
  // Cinquième visa : des lignes écartées NOMMÉMENT (PR d'un plan départemental, tronçon de la V84, tracé hors du territoire).
  const lunel = lireSource(src("lunel-pedestre"), [o({ numero: 1, nom: "Coteaux de Saint-Christol" }), o({ numero: 2, nom: "Le canal de Lunel" }), o({ numero: 3, nom: "Boucle Pescalune" })]);
  assert.deepEqual(lunel.candidats.map((c) => c.nom), ["Boucle Pescalune"], "une ligne d'un tiers écartée au visa revient");
  assert.equal(lunel.ecartes["lunel-pedestre · écartée au visa juridique (ligne d'un tiers ou réserve)"], 2);
  assert.deepEqual(lireSource(src("lunel-pedestre"), [o({ numero: 1, nom: "Coteaux de St-Christol" }), o({ numero: 2, nom: "Le canal de Lunel" })]).absentsDuVisa, ["Coteaux de Saint-Christol"], "un nom changé à la source ferait rentrer la ligne sans bruit");
  for (const x of SOURCES_OUVERTES) for (const n of x.ecartesAuVisa ?? []) assert.ok(n.trim() === n && n.length > 3, `${x.cle} : « ${n} »`);
  // Une source gardée qui ne donne plus AUCUN candidat arrête l'import (Brest, filtre trop large du quatrième visa).
  const imp = readFileSync("scripts/parcours-importer.ts", "utf8");
  assert.match(imp.slice(imp.indexOf("const { candidats: lus, ecartes: e, absentsDuVisa } = lireSource(")), /^[^\n]*\n\s*if \(absentsDuVisa\.length\) throw new Error[\s\S]{0,600}if \(!lus\.length\) throw new Error/, "le contrôle des noms du visa et des sources vides");
  assert.deepEqual(noms("alpes-haute-provence", [o({ id: 1, nom: "Circuit des Monges", reseaux: "VTT", pratique: "Randonnée VTT" }), o({ id: 2, nom: "Itinérance VTT", reseaux: "VTT, VTT Itinérance", pratique: "Randonnée VTT" }),
    o({ id: 3, nom: "Lac de Lurien", reseaux: "Trail", pratique: "Randonnée trail" })]), ["Lac de Lurien"], "les circuits VTT des sites labellisés FFC");
  assert.deepEqual(noms("clermont-escapad", [o({ id_local: 1, nom_itineraire: "Autour de Chatrat", balisage: "Balisage par des rectangles jaunes" }), o({ id_local: 2, nom_itineraire: "Foret", balisage: "Rectangles jaunes et ronds jaunes" }),
    o({ id_local: 3, nom_itineraire: "Les Côtes", balisage: "Ronds jaunes" })]), ["Les Côtes"], "le balisage des PR (rectangles jaunes)");
  assert.deepEqual(noms("lunel-pedestre", [o({ numero: 1, nom: "Les châteaux du Muscat de Lunel" }), o({ numero: 2, nom: "Le Vidourle" })]), ["Le Vidourle"]);
  assert.deepEqual(noms("noisy-le-grand", [o({ numeroparcours: 1, nom: "A la découverte des Bords de Marne" }), o({ numeroparcours: 2, nom: "Le Mont d'Est" })]), ["Le Mont d'Est"]);
  assert.deepEqual(noms("herault-pdesi", [o({ nom: "PR LE DEVOIS", gestion: "CD34" }), o({ nom: "RESEAU VERT 18 CABREROLLES", discipline: "VTT", gestion: "CD34" }), o({ nom: "Fermé", etat: "non", gestion: "CD34" }),
    o({ nom: "RESEAU VERT 20 D'UNE INTERCO", discipline: "VTT", gestion: "CCLL" })]), ["Réseau vert 18 · Cabrerolles"]);
  assert.deepEqual(noms("herault-pdesi", [o({ nom: "RESEAU VERT 06 PUECHABON – LA FONT-DU-GRIFFE", gestion: "CD34" })]), ["Réseau vert 06 · Puechabon – La Font-du-Griffe"]);
  assert.deepEqual(noms("lyon-ens", [o({ identifiant: 47, nom: "Jeu de regards", type: "boucle", gestionnaire: "ENS Plateau de Méginand" }), o({ identifiant: 3, nom: "Jeu de regards", type: "variante", gestionnaire: "ENS Plateau de Méginand" })]), ["Jeu de regards"], "une variante n'est qu'un bout de la boucle");
  const aev = src("aev-ile-de-france").lire([o({ id_promena: 4, nom_b: "découverte d\"une hêtraie" }, 0), o({ id_promena: 4, nom_b: "découverte d'une hêtraie" }, 0.01), o({ id_promena: 5, nom_b: "bois de la tour" }, 1), o({ id_promena: 5, nom_b: "Promenade des Vallières" }, 2)]);
  assert.deepEqual(aev.map((c) => [c.nom, c.segments.length]), [["Découverte d'une hêtraie", 2], ["Bois de la tour", 1], ["Promenade des Vallières", 1]], "les morceaux d'une promenade réunis, deux promenades de même rang séparées");
  // La longueur à retrouver est celle de TOUTES les lignes de la promenade, même seule (« La forêt à la ville » :
  // 3,2 km publiés, 2,6 chaînés — un morceau perdu au chaînage doit se voir).
  for (const c of aev) assert.equal(c.longueurKm, kmDesTroncons(c.segments), `${c.nom} : longueur publiée à contrôler`);
  // Règle des chemins partagés choisie par Cyprien le 29/11/2026 (data/LICENCE.md) : un parcours qui emprunte un
  // GR®/GRP® n'est écarté que s'il en couvre la moitié, le suit sur 90 % de son tracé ou en porte la marque. Les deux
  // promenades de Bondy (16 à 22 % sur le GRP® de la Ceinture verte) sont donc reprises : la décision, son texte et
  // le catalogue livré sont gardés ensemble (le recouvrement, mesuré au visa sur OSM, ne se rejoue pas ici).
  assert.ok(!(src("aev-ile-de-france").ecartesAuVisa ?? []).some((n) => /bondy/i.test(n)), "Bondy remis en réserve sans changer la règle de data/LICENCE.md");
  assert.match(readFileSync("data/LICENCE.md", "utf8"), /couvre au moins la moitié de cet\s+itinéraire, s'il le suit sur au moins 90 % de son propre tracé, ou s'il en porte la marque/, "la règle des chemins partagés");
  // Le recouvrement n'est pas remesuré par l'import : la règle n'annonce donc aucun chiffre de mesure (seulement ses seuils).
  const regle = readFileSync("data/LICENCE.md", "utf8").split("Un parcours d'un producteur public peut EMPRUNTER")[1]?.split("Seuls les jeux dont")[0] ?? "";
  assert.deepEqual(regle.match(/\d+(?:[,.]\d+)?\s*%/g), ["90 %"], "aucun chiffre de recouvrement non rejoué dans la règle de data/LICENCE.md");
  for (const n of ["FR de Bondy", "Promenade en forêt régionale de Bondy 2"]) assert.ok(livre.some((p) => p.nom === n), `« ${n} » au catalogue livré`);

  // Un champ QUELCONQUE qui cite la FFRandonnée ou un comité fait écarter l'objet (l'import l'applique à chaque objet de chaque source).
  assert.ok(citeFfrandonnee({ name: "Balade à Roulettes n°1", source_nom: "Comité Départemental de la Randonnée Pédestre des Pyrénées-Atlantiques" }), "le producteur des « Balades à roulettes »");
  assert.ok(citeFfrandonnee({ g_nom_iti: "X", referent: "CDRP" }), "Ain : référent CDRP");
  assert.ok(citeFfrandonnee({ g_n_prog: "L'Ain à pied (FFRandonnée)" }));
  assert.ok(citeFfrandonnee({ gestion: "CDRP34" }));
  assert.ok(!citeFfrandonnee({ nom: "Circuit des Sarrasins", referent: "C.C. Bugey Sud", n: 3 as unknown as string }), "un objet ordinaire écarté");
  assert.ok(!citeFfrandonnee({ nom: "Les Prés du Ffrance" }));
  // … et l'import l'applique bien, à la lecture de chaque source (site d'appel, pas seulement la règle).
  const lu = lireSource(src("alpes-haute-provence"), [o({ id: 1, nom: "Balade du comité", pratique: "Randonnée pédestre", reseaux: "Trail", producteur_fiche: "Comité Départemental de la Randonnée Pédestre des Alpes-de-Haute-Provence" }),
    o({ id: 2, nom: "Crête et col", pratique: "Randonnée pédestre", reseaux: "PR" }), o({ id: 3, nom: "Lac de Lurien", pratique: "Randonnée pédestre", reseaux: "Trail" }),
    o({ id: 3, nom: "Doublon d'identifiant", pratique: "Randonnée pédestre", reseaux: "Trail" })]);
  // Règle stricte PAR DÉFAUT (troisième relecture) : un objet balisé, labellisé ou typé « PR » n'est pas repris ;
  // `avecPr` (option --avec-pr-pdipr, sur décision de Cyprien) le reprend.
  assert.deepEqual(lu.candidats.map((c) => c.nom), ["Lac de Lurien"], "un sentier au réseau « PR » repris sans la décision de Cyprien");
  assert.deepEqual(lu.ecartes, { "alpes-haute-provence · FFRandonnée citée dans l'objet": 1, "alpes-haute-provence · balisage, label ou type « PR »": 1, "alpes-haute-provence · identifiant en double": 1 });
  const avecPr = lireSource(src("alpes-haute-provence"), [o({ id: 2, nom: "Crête et col", pratique: "Randonnée pédestre", reseaux: "PR" })], { avecPr: true });
  assert.deepEqual(avecPr.candidats.map((c) => c.nom), ["Crête et col"]);
  // Le balisage « PR » d'un itinéraire (aucun nom ni réseau ne le dit) : seul le champ le dit. Valeurs RÉELLES du
  // fichier des Côtes-d'Armor (421 lignes « PR », producteur « Département des Côtes d'Armor »).
  const hgPr = [o({ id_local: 1, nom_itineraire: "Boucle de Francon", producteur: "Département des Côtes d'Armor", balisage: "PR", pratique: "Pédestre" })];
  assert.deepEqual(lireSource(src("cotes-darmor"), hgPr).candidats.map((c) => c.nom), [], "un itinéraire balisé « PR » repris par défaut");
  assert.deepEqual(lireSource(src("cotes-darmor"), hgPr, { avecPr: true }).candidats.map((c) => c.nom), ["Boucle de Francon"]);
  // Seul le CHAMP le dit, aucune autre règle ne le rattrape : la vraie ligne de Clermont « Ronds jaunes et PR ».
  const auzon = [o({ id_local: 1, nom_itineraire: "La Traversée de l'Auzon", balisage: "Ronds jaunes et PR" })];
  assert.deepEqual(lireSource(src("clermont-escapad"), auzon).candidats.map((c) => c.nom), [], "un balisage « … et PR » repris par défaut");
  assert.deepEqual(lireSource(src("clermont-escapad"), auzon, { avecPr: true }).candidats.map((c) => c.nom), ["La Traversée de l'Auzon"]);
  // Nevers publie des tronçons « GR654 » (vrai nom, vraie longueur en mètres) : jamais repris.
  assert.deepEqual(lireSource(src("nevers"), [o({ nom: "GR654", longueur: "868.69847634" }), o({ nom: "Promenade Rosa Bonheur", longueur: "5130" })]).candidats.map((c) => c.nom), ["Promenade Rosa Bonheur"], "un tronçon de GR® de Nevers");
  assert.ok(typePr({ balisage: "Ronds jaunes et PR" }), "« PR » au milieu d'un balisage (La Traversée de l'Auzon)");
  assert.ok(balisageGr("Blanc Rouge"), "« Blanc Rouge » sans « et »");
  assert.ok(citeFfrandonnee({ instructions: "Suivre le balisage GR jusqu'au col" }) && citeFfrandonnee({ instructions: "Emprunter le GR 4 sur 2 km" }));
  assert.ok(!citeFfrandonnee({ instructions: "Suivre le balisage jaune jusqu'au Grand Puy" }), "« Grand » n'est pas un GR");
  for (const p of [{ balisage: "PR" }, { type_itineraire: "PR (sentier de Promenade et Randonnée)" }, { l_label: "Petite randonnée" }, { g_balisage: "Pr (jaune)" }, { reseaux: "PR" }, { classe: "PR" }])
    assert.ok(typePr(p), JSON.stringify(p));
  for (const p of [{ balisage: "jaune" }, { nom: "PR LE DEVOIS" }, { type: "boucle" }, { reseau: "Vélo" }, { label: "Prairie" }]) assert.ok(!typePr(p), JSON.stringify(p));
  assert.ok(citeFfrandonnee({ remarques: "Itinéraire labellisé PR depuis 2015" }));
  assert.ok(citeFfrandonnee({ producteur: "Comité de randonnée pédestre de l'Allier" }));
  assert.ok(!itinerancePrudente("Gtx de la plage"), "un mot ordinaire en minuscules n'est pas un sigle de Grande Traversée");
  assert.ok(itinerancePrudente("GTJ à pied"));
  // Nevers : une promenade = ses tronçons de même nom ; un « Projet de… » n'est pas repris.
  const hg = src("nevers").lire([o({ nom: "Boucle A" }, 0), o({ nom: "Boucle A" }, 0.01), o({ nom: "Projet de boucle B" }, 1)]);
  assert.deepEqual(hg.map((c) => [c.nom, c.segments.length]), [["Boucle A", 2]]);
  assert.equal(hg[0].longueurKm, kmDesTroncons(hg[0].segments), "la somme des tronçons n'est pas la longueur à contrôler");
  assert.ok(Math.abs(kmDesTroncons([[[0, 45], [0.01, 45]], [[1, 45], [1.01, 45]]]) - 2 * 0.786) < 0.01, "deux tronçons de 0,79 km");
  // Le tracé doit faire la longueur que la source annonce : un morceau perdu au chaînage se voit.
  assert.ok(longueurCoherente(19.31, 19.4), "Boucle de Ste-Nathalène : 19,31 km mesurés pour 19,4 annoncés");
  assert.ok(!longueurCoherente(14.2, 19.4), "un quart du tracé manque : il est écarté");
  assert.ok(longueurCoherente(1.4, 1.6), "300 m d'écart permis sur une petite boucle (arrondis de la source)");
  assert.ok(longueurCoherente(8, null) && longueurCoherente(8, 0), "sans longueur annoncée, rien à comparer");
  assert.equal(src("lyon-ens").lire([o({ identifiant: 7, nom: "Boucle", type: "boucle", longueur: "12,3", gestionnaire: "ENS Monts d'Or" })])[0].longueurKm, 12.3, "la virgule décimale de la source");
  assert.equal(src("cotes-darmor").lire([o({ id_local: 1, nom_itineraire: "Marais", producteur: "Département des Côtes-d'Armor", pratique: "Pédestre", longueur: 8915.862 })])[0].longueurKm, 8.916, "les Côtes-d'Armor donnent des MÈTRES");
  assert.equal(src("capatlantique").lire([o({ nom: "Guérande", kilometre: 11692.68, gestion: "Intercommunalité" })])[0].longueurKm, 11.693, "Cap Atlantique : « kilometre » en mètres");
  // Itinérances écartées des ajouts : Compostelle, Via Francigena, Grandes Traversées (GR® ou marques probables).
  for (const n of ["Liaison StJacques de Compostelle", "Chemin de Saint-Jacques", "Sentier Via Francigena Biodiversité", "GTJ Grande Traversée du Jura à pied",
    "Grande Traversée du Massif Central à VTT - Variante", "Gtm Liaison Planchez Chateau", "Via Podiensis"]) assert.ok(itinerancePrudente(n), n);
  for (const n of ["Tour du Mont Chauve", "Boucle de Ribérac", "La tour du Télégraphe", "Chemin de la Liberté, liaison vers le Val d'Aran", "Les Grès", "Gté de communes"]) assert.ok(!itinerancePrudente(n), n);
  // Les trois contrôles, tels que l'import les applique à chaque ajout.
  const M = (nom: string, km: number, arrivee: string | null = "Nolay") => ({ nom, distance_km: km, arrivee });
  assert.equal(refusDAjout(M("Boucle de Ribérac", 11.4), { nom: "Boucle de Ribérac", longueurSourceKm: 11.6 }), null);
  assert.match(refusDAjout(M("Boucle de la Voie Romaine", 1.47), { nom: "Boucle de la Voie Romaine", longueurSourceKm: 12.2 }) ?? "", /longueur/);
  assert.match(refusDAjout(M("Liaison StJacques de Compostelle", 21.4), { nom: "Liaison StJacques de Compostelle" }) ?? "", /itinérance/);
  assert.match(refusDAjout(M("Bivio TOS702-TOS703 – Passo dell'Orso", 9, null), { nom: "x" }) ?? "", /arrivée sans commune/);
  assert.match(refusDAjout(M("EV1 – La Vélodyssée® – section 2", 40), { nom: "EV1 – La Vélodyssée® – section 2" }) ?? "", /marque déposée/);
  const ouverte: [number, number][] = [[2, 47], [2.01, 47], [2.02, 47.01]];
  assert.match(refusDAjout({ ...M("Boucle de Ste-Nathalène", 19.3), coords: ouverte }, { nom: "Boucle de Ste-Nathalène" }) ?? "", /ne se referme pas/, "une boucle nommée ouverte de 1,6 km entre ses bouts");
  assert.equal(refusDAjout({ ...M("Chemin des Crêtes", 19.3), coords: ouverte }, { nom: "Chemin des Crêtes" }), null, "un chemin n'annonce pas de boucle");
  assert.ok(nomDeBoucle("Grande boucle de Merlande") && nomDeBoucle("Tour du Mont Chauve") && nomDeBoucle("Circuit 10 · Nolay"));
  assert.ok(!nomDeBoucle("Tourbière de Gimel") && !nomDeBoucle("Circuit de liaison vers le lac") && !nomDeBoucle("Boucle aller Lorient"));
  for (const n of ["Parcours officiel du marathon", "Station de Trail du Vercors - parcours 3", "Trail Running Station - noir", "Espace Trail des Monts"])
    assert.match(refusDAjout(M(n, 10), { nom: n }) ?? "", /partenariat|réseau commercial/, n);
  assert.equal(refusDAjout(M("Sentier des officines", 10), { nom: "Sentier des officines" }), null);
  assert.deepEqual(noms("lyon-ens", [o({ identifiant: 1, nom: "Vallon", type: "boucle", gestionnaire: "SMPMO" }), o({ identifiant: 2, nom: "Bois", type: "boucle", gestionnaire: "ENS Les Deux Vallons" })]), ["Bois"], "un sentier géré par un syndicat mixte");
  assert.deepEqual(noms("capatlantique", [o({ nom: "Communal", gestion: "Commune" }), o({ nom: "Intercommunal", gestion: "Intercommunalité" })]), ["Intercommunal"]);
  assert.deepEqual(noms("roumois-seine", [o({ id: 1, nom: "CIRCUIT DE LA SAUSSAYE", entretien: "COMMUNE" }), o({ id: 2, nom: "CIRCUIT DES SOURCES", entretien: "CCRS" })]), ["CIRCUIT DES SOURCES"]);
  assert.deepEqual(noms("clermont-escapad", [o({ id_local: 1, nom_itineraire: "Tour par Champeaux", balisage: "Ronds jaunes et « Salamandre » (balisage Ceyrando)" })]), [], "le balisage d'une association");
  // Une « Liaison » entre deux circuits n'est pas un parcours (Cap Atlantique, quatrième visa).
  assert.match(refusDAjout(M("LIAISON Herbignac – Pont d'Arm", 3), { nom: "LIAISON Herbignac – Pont d'Arm", source: "ouvert" }) ?? "", /liaison/);
  assert.equal(refusDAjout(M("Chemin de la Liberté, liaison vers le Val d'Aran", 30), { nom: "Chemin de la Liberté, liaison vers le Val d'Aran" }), null, "« liaison » au milieu d'un nom");
  assert.match(refusDAjout(M("Parcours mouche Kernansquillec", 2), { nom: "Parcours mouche Kernansquillec" }) ?? "", /pêche/);
  assert.match(refusDAjout(M("Perros-Guirec 1-Trail", 12), { nom: "Perros-Guirec 1-Trail", source: "ouvert" }) ?? "", /réseau de trail/);
  assert.match(refusDAjout(M("Trois chapelles (parcours trail n°1)", 12), { nom: "Trois chapelles (parcours trail n°1)", source: "ouvert" }) ?? "", /réseau de trail/);
  assert.ok(["ain", "grand-paris-sud-velo", "capatlantique-velo", "saint-nazaire", "veloroutes-eure-et-loir", "toulon-littoral", "saint-lo", "aude-velo"].every((c) => !SOURCES_OUVERTES.some((x) => x.cle === c)), "retraits du second visa");
  // Fixture SYNTHÉTIQUE : aucune source gardée n'a aujourd'hui de champ « numero » de véloroute (le cas réel, le Doubs,
  // a été retiré au quatrième visa) ; la règle est générique et vaut pour toute source.
  const vr = lireSource(src("gers-cyclotourisme"), [o({ nom: "Voie verte X", numero: "V50" }), o({ nom: "Voie verte du Chemin du Train" })]);
  assert.deepEqual(vr.candidats.map((c) => c.nom), ["Voie verte du Chemin du Train"], "un tronçon de V50 dont seul le champ « numero » le dit");
  for (const n of ["Eurovélo 6", "Liaison EV6-V50", "Véloscénie", "Vélocéan", "FrancoVéloSuisse", "Jalonnement CD 25 EV6-Salines", "La Loire à Vélo"])
    assert.match(refusDAjout(M(n, 20), { nom: n, source: "ouvert" }) ?? "", /véloroute/, n);
  assert.equal(refusDAjout(M("Voie verte Le Chemin du Train", 20), { nom: "Voie verte Le Chemin du Train", source: "ouvert" }), null);
  assert.match(refusDAjout(M("V42_Arzal - Dinan via Rennes", 10.8), { nom: "V42_Arzal - Dinan via Rennes", source: "ouvert" }) ?? "", /tronçon local/);
  assert.equal(refusDAjout(M("EV3 France 03, Hirson - Étréaupont", 16.2), { nom: "EV3 France 03, Hirson - Étréaupont", source: "osm" }), null, "une étape OSM d'EuroVelo est un vrai parcours");
  assert.match(refusDAjout(M("Sentier Nature - Martres-Tolosane", 1.91), { nom: "x", longueurSourceKm: 7.44 }) ?? "", /longueur/, "un chaînage qui perd les trois quarts des tronçons");
  assert.ok(!SOURCES_OUVERTES.some((s) => s.cle === "bordeaux-boucles"), "une source qui ne nomme pas ses parcours : le nom serait inventé");
  // Les noms : majuscules remises en casse, nom générique complété par sa commune, vrais noms intacts.
  assert.equal(nomOuvert("CIRCUIT 10", "Nolay"), "Circuit 10 · Nolay");
  assert.equal(nomOuvert("VTT BAYE 4", "Baye"), "VTT Baye 4");
  assert.equal(nomOuvert("LA POINTE DU CASTELLI - MAREE BASSE", "Piriac-sur-Mer"), "La Pointe du Castelli - Maree Basse");
  assert.equal(nomOuvert("Boucle de Ribérac", "Ribérac"), "Boucle de Ribérac");
  assert.equal(nomOuvert("Circuit A", "Batz-sur-Mer"), "Circuit A", "« Circuit A » est un vrai nom");
  // Chaque source ajoutée est citée dans data/LICENCE.md, et rien n'y est cité qui ne soit une source.
  const licenceMd = readFileSync("data/LICENCE.md", "utf8");
  const ajouts = SOURCES_OUVERTES.slice(SOURCES_OUVERTES.findIndex((x) => x.cle === "cotes-darmor"));
  // … et seulement celles dont au moins un parcours est au catalogue (sixième visa : citer un jeu dont rien n'est
  // repris serait une fausse mention d'origine). Le catalogue RÉEL, pas une liste préparée.
  const sourcesAuCatalogue = new Set((JSON.parse(readFileSync("data/parcours_certifies.json", "utf8")) as { osm_type?: string; source?: string }[]).filter((p) => p.osm_type === "ouvert").map((p) => p.source));
  const reprises = ajouts.filter((x) => sourcesAuCatalogue.has(x.attribution));
  assert.ok(reprises.length >= 10, `${reprises.length} sources ajoutées reprises`);
  for (const x of reprises) assert.ok(licenceMd.includes(`**${x.attribution}** — ${x.licence} (${x.page})`), `${x.cle} : absent de data/LICENCE.md`);
  const lignesAjout = licenceMd.slice(licenceMd.indexOf("ajoutés le 28/11/2026")).split("\n").filter((l) => l.startsWith("- **"));
  assert.deepEqual(lignesAjout.map((l) => l.slice(4, l.indexOf("**", 4))).sort(), reprises.map((x) => x.attribution).sort(), "data/LICENCE.md cite une source retirée, ou dont aucun parcours n'est repris");
  // Chaque source ajoutée cite son producteur ET la date de sa mise à jour (la Licence Ouverte l'exige), sur la page du jeu.
  const nouvelles = SOURCES_OUVERTES.slice(SOURCES_OUVERTES.findIndex((s) => s.cle === "cotes-darmor"));
  assert.ok(nouvelles.length >= 15, `${nouvelles.length} sources ajoutées`);
  for (const s of nouvelles) {
    assert.match(s.attribution, /\((0[1-9]|1[0-2])\/20\d\d\)$/, `${s.cle} : la date de mise à jour manque à l'attribution`);
    // La page du PRODUCTEUR (data.gouv.fr ou son portail), jamais le catalogue fédéré Opendatasoft (visa de @Trésorier).
    // Exception : la Haute-Loire, dont la licence est écrite dans l'accord du Département (preuve hors dépôt) ; `page` = son portail.
    assert.match(s.page, s.cle === "haute-loire" ? /^https:\/\/sportsnature\.hauteloire\.fr$/ : /^https:\/\/(www\.data\.gouv\.fr\/datasets\/|[a-z0-9.-]+\/explore\/dataset\/[^/@]+\/information\/)/, `${s.cle} : page de la licence`);
    assert.ok(!/opendatasoft\.com/.test(s.page + s.url), `${s.cle} : le catalogue fédéré n'est pas le producteur`);
    assert.match(s.url, /^https:\/\//, `${s.cle} : adresse`);
  }
});

test("un aller simple se présente dans le sens de la MONTÉE (sauf VTT et descentes nommées)", () => {
  // 28/11/2026 : « Ascension du Mont-Ventoux depuis Malaucène » affichait +0 m (tracé gardé en descente).
  const f = (o: Partial<Fiche>) => ({ osm_id: 1, nom: "Aiguillettes - Col de Bramousse", sport: "Randonnée", type_parcours: "Aller simple", distance_km: 3, denivele_positif_m: 0, denivele_negatif_m: 232, ...o }) as Fiche;
  assert.equal(aOrienterEnMontee(f({})), true);
  assert.equal(aOrienterEnMontee(f({ licence: "CC BY-ND 4.0" })), false, "le sens d'une fiche CC BY-ND (Haute-Loire) est retourné");
  assert.equal(aOrienterEnMontee(f({ type_parcours: "Boucle" })), false, "une boucle n'a pas de sens à corriger");
  assert.equal(aOrienterEnMontee(f({ denivele_positif_m: 150, denivele_negatif_m: 232 })), false, "un tracé vallonné n'est pas « en descente »");
  assert.equal(aOrienterEnMontee(f({ sport: "VTT", nom: "À la Ramasse" })), false, "une piste VTT se descend");
  assert.equal(aOrienterEnMontee(f({ sport: "VTT", nom: "Montée enduro d'Aussois" })), true, "une montée VTT se monte");
  assert.equal(aOrienterEnMontee(f({ nom: "Descente de la Ménoge" })), false, "une descente nommée reste une descente");
  assert.equal(aOrienterEnMontee(f({ nom: "De Montrottier à Sain-Bel", depart: "Montrottier", arrivee: "Sain-Bel" })), false, "un nom « De A à B » déjà de A vers B a été retourné");
  assert.equal(nomDitCeSens({ nom: "Liaison Val d'Allos - Le Seignus", depart: "Val-d'Allos", arrivee: "Le Seignus" }), true, "tirets et apostrophes");
  assert.equal(nomDitCeSens({ nom: "De Sain-Bel à Montrottier", depart: "Montrottier", arrivee: "Sain-Bel" }), false, "un nom qui dit le sens INVERSE ne protège pas le tracé");
  assert.equal(aOrienterEnMontee(f({ sport: "Vélo (Route)", nom: "Loire à Vélo 8c" })), false, "un itinéraire vélo se fait dans les deux sens");
  assert.equal(aOrienterEnMontee(f({ sport: "Vélo (Route)", nom: "Ascension du Mont-Ventoux depuis Malaucène" })), true, "une ascension à vélo se monte");
  // Retourner : D+ et D− échangés, départ et arrivée aussi, point de départ déplacé s'il était au début.
  const trace: [number, number][] = [[6.0, 45.0], [6.01, 45.01], [6.02, 45.02]];
  const r = ficheRetournee(f({ depart: "Bas", arrivee: "Haut", lat: 45.0, lng: 6.0 }), trace);
  assert.deepEqual([r.denivele_positif_m, r.denivele_negatif_m, r.depart, r.arrivee, r.lat, r.lng], [232, 0, "Haut", "Bas", 45.02, 6.02]);
  assert.ok(!("montee_max_m" in ficheRetournee(f({ montee_max_m: 12 } as Partial<Fiche>), trace)), "un champ de l'ancien sens reste sur la fiche retournée");
  const sansArrivee = ficheRetournee(f({ depart: "Arette", arrivee: null }), trace);
  assert.deepEqual([sansArrivee.depart, sansArrivee.arrivee], [null, "Arette"], "une arrivée inconnue a été inventée en recopiant le départ");
  const loin = ficheRetournee(f({ lat: 44.5, lng: 6.5 }), trace);
  assert.deepEqual([loin.lat, loin.lng], [44.5, 6.5], "un point de fiche qui n'était PAS le début du tracé a été déplacé à tort");
});

test("en vrai : plus aucun aller simple de randonnée, trail, course ou vélo gardé en descente", () => {
  type P = Fiche & { mesure_relief_v?: number };
  const complet = JSON.parse(readFileSync("data/parcours_certifies.json", "utf8")) as P[];
  const restants = complet.filter(aOrienterEnMontee);
  assert.equal(restants.length, 0, `${restants.length} allers simples encore en descente (ex. ${restants.slice(0, 3).map((p) => p.nom).join(", ")})`);
  const ventoux = complet.find((p) => p.nom === "Ascension du Mont-Ventoux depuis Malaucène")!;
  assert.ok((ventoux.denivele_positif_m ?? 0) > 1000, `Ventoux depuis Malaucène : D+ ${ventoux.denivele_positif_m}`);
  // Le tracé GARDÉ (celui que la carte dessine) a suivi : il part de Malaucène (≈ 5,13° E, en bas) et
  // finit au sommet (≈ 5,278° E, 44,174° N). Sur l'ancien tracé, c'était l'inverse.
  const t = traceStockee(ventoux.osm_id)!;
  const [debut, fin] = [t[0], t[t.length - 1]];
  assert.ok(debut[0] < 5.2 && Math.abs(fin[0] - 5.278) < 0.01 && Math.abs(fin[1] - 44.174) < 0.01,
    `tracé gardé du Ventoux : de ${debut} à ${fin} — la fiche dit « montée », la carte dessinerait la descente`);
  const gTrace = traceStockee(complet.find((p) => p.nom === "La Gittaz - Le Daillait")!.osm_id)!;
  assert.ok(Math.abs(gTrace[gTrace.length - 1][0] - 6.4674) < 0.002 && Math.abs(gTrace[gTrace.length - 1][1] - 45.3958) < 0.002,
    "le tracé gardé de la Gittaz ne finit pas en haut (lac de la Gittaz, 2 133 m)");
});

test("audit de cohérence : chaque contrôle voit son défaut, et la correction suit le TRACÉ", () => {
  // Audit de la nuit du 28/11/2026, parcours par parcours.
  const ligne = (n: number, pasDeg = 0.001): [number, number][] => Array.from({ length: n }, (_, i) => [3 + i * pasDeg, 50]);
  const base = { osm_id: 1, osm_type: "relation", nom: "Boucle du Moulin", sport: "Randonnée", type_parcours: "Boucle", distance_km: 7.1,
    denivele_positif_m: 50, denivele_negatif_m: 50, altitude_min_m: 20, altitude_max_m: 60, lat: 50, lng: 3, departements: ["Nord"], region: "Hauts-de-France",
    source: "OpenStreetMap (ODbL) · dénivelé IGN RGE ALTI", confiance_denivele: "IGN RGE ALTI", depart: "Lille", arrivee: "Lille" } as FicheAudit;
  const aller = ligne(101);                                   // ~7,1 km tout droit vers l'est
  const boucle: [number, number][] = [...aller, ...aller.slice(0, -1).reverse()];
  const codes = (p: FicheAudit, c: [number, number][]) => {
    const { difficulte, temps_estime } = champsDuRelief(p, { dp: p.denivele_positif_m, dm: p.denivele_negatif_m, min: 0, max: 0, pente: 0 });
    return controler({ ...p, difficulte, temps_estime }, c).map((x) => x.code);
  };
  assert.ok(codes(base, aller).includes("trace.boucle_ouverte"), "une « boucle » qui ne revient pas n'est pas vue");
  assert.ok(codes({ ...base, type_parcours: "Aller simple", distance_km: 14.2 }, boucle).includes("trace.aller_ferme"));
  assert.ok(codes({ ...base, type_parcours: "Aller simple", distance_km: 3 }, aller).includes("trace.distance"), "une distance fausse n'est pas vue");
  assert.ok(codes({ ...base, altitude_min_m: -410 }, aller).includes("relief.altitude"), "une altitude en mer n'est pas vue");
  assert.ok(codes({ ...base, nom: "Circuit VTT du Moulin", sport: "Vélo (Route)" }, aller).includes("sport.nom_vtt"));
  assert.ok(codes({ ...base, source: "Visorando" }, aller).includes("legal.source"), "une source hors liste n'est pas vue");
  assert.ok(codes({ ...base, nom: "Boucle du GR 20" }, aller).includes("legal.marque"), "une marque FFRandonnée n'est pas vue");
  // Les corrections.
  const a = corriger({ ...base, nom: "Le Moulin" }, aller, { fiche: null, debut: { c: "Lomme", d: "Nord", r: "Hauts-de-France" } }).fiche;
  assert.equal(a.type_parcours, "Aller simple", "une « boucle » à 7 km de son départ reste une boucle");
  const b = corriger({ ...base, type_parcours: "Aller simple", distance_km: 14.2 }, boucle).fiche;
  assert.equal(b.type_parcours, "Aller-retour", "un aller simple qui repasse par le même chemin est un aller-retour");
  const d = corriger({ ...base, type_parcours: "Aller simple", distance_km: 3 }, aller).fiche;
  assert.ok(Math.abs(d.distance_km - 7.1) < 0.2 && d.temps_estime !== champsDuRelief({ ...base, distance_km: 3 }, { dp: 50, dm: 50, min: 0, max: 0, pente: 0 }).temps_estime, `distance ${d.distance_km}, durée recalculée`);
  const nd = corriger({ ...base, type_parcours: "Aller simple", distance_km: 3, licence: "CC BY-ND 4.0" }, aller).fiche;
  assert.equal(nd.distance_km, 3, "corriger() remplace la distance d'une fiche CC BY-ND par celle du tracé allégé");
  const v = corriger({ ...base, nom: "Circuit VTT du Moulin", sport: "Vélo (Route)" }, aller).fiche;
  assert.equal(v.sport, "VTT");
  assert.equal(corriger({ ...base, nom: "Boucle équestre VTT", sport: "Randonnée" }, aller).fiche.sport, "Randonnée", "un circuit équestre devenu VTT");
  // Le point de la fiche devient le départ ; le lieu suit la commune du départ (API Géo).
  const l = corriger({ ...base, lat: 50.2, lng: 3.05, departements: ["Pas-de-Calais"], region: "Hauts-de-France", depart: null }, aller,
    { fiche: { c: "Arras", d: "Pas-de-Calais", r: "Hauts-de-France" }, debut: { c: "Lomme", d: "Nord", r: "Hauts-de-France" } }).fiche;
  assert.deepEqual([l.lat, l.lng, l.departements, l.depart], [50, 3, ["Nord"], "Lomme"]);
  // Sans réponse de l'API Géo, rien n'est inventé.
  const sans = corriger({ ...base, departements: ["Nord"], depart: null }, aller, { fiche: "echec", debut: "echec" }).fiche;
  assert.deepEqual([sans.departements, sans.depart], [["Nord"], null]);
  // Une « boucle » dont les bouts sont à 400 m et à 160 m de hauteur l'un de l'autre : un aller simple.
  const pente: [number, number][] = [...aller.slice(0, 60), ...aller.slice(5, 59).reverse()]; // bouts à ~0,36 km
  const r = corriger({ ...base, nom: "Rachas", denivele_positif_m: 0, denivele_negatif_m: -167, distance_km: 4.6 }, pente).fiche;
  assert.equal(r.type_parcours, "Aller simple", "une boucle qui descend de 167 m sans remonter reste une boucle");
  assert.equal(corriger({ ...base, nom: "Rachas", denivele_positif_m: 60, denivele_negatif_m: -55, distance_km: 4.6 }, pente).fiche.type_parcours, "Boucle", "une boucle équilibrée devenue aller simple");
  // Une boucle NOMMÉE au tracé ouvert de 7 km n'est pas maquillée en aller simple (le retrait tranche).
  assert.equal(corriger({ ...base, nom: "Circuit des volcans" }, aller).fiche.type_parcours, "Boucle", "une boucle nommée, ouverte de 7 km, maquillée en aller simple au lieu d'être retirée");
  // Lieu du départ inconnu (départ hors de toute commune) : le point n'est pas déplacé, la fiche reste cohérente.
  const loin = { ...base, nom: "Le Moulin", lat: 50.2, lng: 3.05 };
  const garde = corriger(loin, aller, { fiche: null, debut: null }).fiche;
  assert.deepEqual([garde.lat, garde.lng], [50.2, 3.05], "un point déplacé alors que le lieu du nouveau départ est inconnu");
  // Sans localisation complète, le script refuse d'écrire (un point déplacé garderait l'ancien département).
  const srcCorriger = readFileSync("scripts/parcours-corriger-coherence.ts", "utf8");
  assert.match(srcCorriger, /if \(ecrire && \(sansLieu \|\| echecs \|\| coupees \|\| doublons\)\) \{[\s\S]{0,250}process\.exit\(1\)/, "la correction écrit avec une localisation incomplète");
  // Le cache de la remesure est daté du DÉPART du tracé : un tracé retourné dans le sens de la montée garde son
  // nombre de points, et sa mesure dans l'ancien sens aurait réinversé D+ et D− (audit du 28/11/2026, 4 parcours).
  const srcRemesure = readFileSync("scripts/parcours-denivele-remesurer.ts", "utf8");
  assert.match(srcRemesure, /x\.v === MESURE_RELIEF_V && x\.n === nbPoints\(x\.id\) && x\.d === debutDe\(x\.id\)/, "une mesure en cache est reprise sans vérifier le sens du tracé");
  assert.match(srcRemesure, /JSON\.stringify\(\{ id: x\.id, v: MESURE_RELIEF_V, n: x\.n, d: debutDe\(x\.id\), r: val \}\)/, "le cache n'enregistre plus le départ du tracé");
  // Bouts à ~70 m (« Sentier de Découverte du Mont Rouge », 84 m) : sous 100 m c'est une boucle ; en faire un
  // aller simple le rendait « aller simple fermé » pour l'audit (les deux règles se contredisaient).
  const presque: [number, number][] = [...aller.slice(0, 60), ...aller.slice(1, 59).reverse()];
  assert.equal(corriger({ ...base, nom: "Rachas", denivele_positif_m: 0, denivele_negatif_m: -167, distance_km: 8.2 }, presque).fiche.type_parcours, "Boucle", "une boucle aux bouts à 70 m devenue un aller simple fermé");
  // Nommée « Boucle… » : il manque le dernier morceau du tracé, le coureur revient à son départ.
  assert.equal(corriger({ ...base, nom: "Boucle des Châteaux", denivele_positif_m: 250, denivele_negatif_m: -302, distance_km: 4.6 }, pente).fiche.type_parcours, "Boucle", "une boucle nommée, ouverte de 360 m, devenue aller simple");
  assert.equal(corriger({ ...base, denivele_positif_m: 0, denivele_negatif_m: -167, distance_km: 14.2 }, boucle).fiche.type_parcours, "Boucle", "une boucle refermée devenue aller simple");
  // Une pente max de falaise (248 %) n'est pas affichée ; une pente de 40 %, si.
  assert.equal(corriger({ ...base, pente_max_pct: 248 }, aller).fiche.pente_max_pct, undefined, "une pente de 248 % reste affichée");
  assert.equal(corriger({ ...base, pente_max_pct: 40 }, aller).fiche.pente_max_pct, 40, "une pente plausible est effacée");
  // La licence d'une fiche OpenStreetMap est dite.
  assert.equal(corriger({ ...base, licence: undefined }, aller).fiche.licence, "ODbL 1.0");
});

test("parcours invérifiables : relief non mesuré à l'IGN, ou tracé surtout à l'étranger, et rien d'autre", () => {
  // Audit du 28/11/2026 : « Tour du Mont Blanc » affichait 8 594 m de D+ d'origine inconnue ; « Altrhein
  // Istein » (Allemagne) était rangé dans le Haut-Rhin. Un parcours mesuré et en France reste.
  const mesure = { osm_id: 1, nom: "Boucle", confiance_denivele: "IGN RGE ALTI" };
  assert.equal(raisonInverifiable(mesure, 1), null, "un parcours mesuré et en France est retiré");
  assert.equal(raisonInverifiable(mesure, undefined), null, "un parcours sans relevé de part française est retiré (supposition)");
  assert.equal(raisonInverifiable(mesure, PART_FRANCE_MIN), null, "un quart en France exactement : gardé (seuil strict)");
  assert.match(String(raisonInverifiable(mesure, 0.2)), /hors de France/, "un tracé à 80 % à l'étranger reste au catalogue");
  assert.match(String(raisonInverifiable({ ...mesure, confiance_denivele: "non remesuré" }, 1)), /relief non mesurable/, "un relief d'origine inconnue reste affiché");
  assert.match(String(raisonInverifiable({ osm_id: 2, nom: "x" }, 1)), /relief non mesurable/, "une fiche sans origine du relief reste affichée");
  assert.equal(PART_FRANCE_MIN, 0.25);
  // Une boucle NOMMÉE dont le tracé ne se referme pas (« Circuit des volcans - La boucle des Dômes » :
  // bouts à 5,7 km) : morceau de parcours, retiré. Sans nom de boucle, ou refermée à 500 m près : gardée.
  const boucle = { ...mesure, nom: "Circuit des volcans", type_parcours: "Boucle" };
  assert.match(String(raisonInverifiable(boucle, 1, 5707)), /ne se referme pas/, "une boucle nommée au tracé ouvert reste au catalogue");
  assert.equal(raisonInverifiable(boucle, 1, 400), null, "une boucle refermée à 400 m près est retirée");
  assert.equal(raisonInverifiable(boucle, 1, null), null, "une boucle sans tracé est retirée sur une supposition");
  assert.equal(raisonInverifiable({ ...boucle, nom: "Les Dessus d'Orelle" }, 1, 5707), null, "une boucle sans nom de boucle est retirée (elle devient un aller simple)");
  assert.equal(raisonInverifiable({ ...boucle, nom: "Tourbières du Jura" }, 1, 5707), null, "« Tourbières » pris pour « tour »");
  assert.equal(raisonInverifiable({ ...boucle, nom: "Contour du lac" }, 1, 5707), null, "« Contour » pris pour « tour »");
  assert.equal(raisonInverifiable({ ...boucle, type_parcours: "Aller simple" }, 1, 5707), null, "un aller simple nommé « circuit » retiré pour ses bouts éloignés");
});

test("en vrai : le catalogue passe l'audit de cohérence (légal, tracé, distance, relief, sport, lieu)", () => {
  const complet = JSON.parse(readFileSync("data/parcours_certifies.json", "utf8")) as FicheAudit[];
  const bloquants = new Set(["legal.source", "legal.marque", "nom.vide", "champ.sport", "champ.type", "relief.negatif", "relief.min_max",
    "relief.altitude", "relief.difficulte", "relief.duree", "trace.absent", "trace.distance", "trace.boucle_ouverte", "trace.aller_ferme",
    "lieu.loin_du_trace", "lieu.departement_vide", "lieu.region_vide", "sport.nom_vtt", "relief.non_remesure"]);
  const fautes: string[] = [];
  for (const p of complet) {
    const g = traceStockee(p.osm_id) as [number, number][] | null;
    const c = g && g.length > 1 ? g : (Array.isArray(p.coordinates) ? (p.coordinates as [number, number][]) : null);
    for (const x of controler(p, c)) if (bloquants.has(x.code)) fautes.push(`${x.code} : ${p.nom} [${p.osm_id}] ${x.detail}`);
  }
  assert.equal(fautes.length, 0, `${fautes.length} incohérences, ex. ${fautes.slice(0, 4).join(" | ")}`);
  const sansLicence = complet.filter((p) => !p.licence).length;
  assert.equal(sansLicence, 0, `${sansLicence} fiches sans licence`);
});

test("Haute-Loire (CC BY-ND 4.0) : ni comité FFRandonnée, ni PR/GR, ni non publié ; licence à part, hors ODbL", () => {
  // Un itinéraire de l'API Geotrek du Département, tel qu'elle le sert (identifiants numériques).
  const it = (props: Record<string, unknown>) => ({ geometry: { type: "LineString", coordinates: [[3.9, 45.0, 800], [3.91, 45.0, 820]] },
    properties: { uuid: String(props.id ?? "u"), name: { fr: "T01 - Suc de Chapteuil", en: "" }, published: { fr: true, en: false },
      structure: 4, practice: 6, networks: [], length_2d: 10606.2, ...props } });
  const lus = (props: Record<string, unknown>) => lireHauteLoire([it(props)] as never[]);
  const [t] = lus({});
  assert.equal(t.nom, "T01 - Suc de Chapteuil");
  assert.equal(t.indice, "Trail");
  assert.ok(Math.abs((t.longueurKm ?? 0) - 10.6062) < 1e-9, `longueur lue ${t.longueurKm} : arrondie avant la fiche (attendu 10,6062 km)`);
  assert.deepEqual(t.segments[0][0], [3.9, 45.0], "seule la position est lue (le relief se mesure à l'IGN)");
  assert.equal(lus({ structure: 1 }).length, 0, "CDRP43 (comité de la FFRandonnée) repris");
  assert.equal(lus({ structure: 999 }).length, 0, "une structure inconnue entre sans relecture");
  assert.equal(lus({ published: { fr: false } }).length, 0, "un itinéraire non publié repris");
  for (const r of [2, 3, 6]) assert.equal(lus({ networks: [r] }).length, 0, `réseau ${r} (PR, GRP, GR) repris`);
  // Liste FERMÉE des réseaux : piste équestre (5) ou réseau inconnu restent dehors ; VTT (4) et gravel (7) entrent.
  for (const r of [5, 99]) assert.equal(lus({ networks: [r] }).length, 0, `réseau ${r} repris sans relecture`);
  for (const r of [4, 7]) assert.equal(lus({ networks: [r] }).length, 1, `réseau ${r} écarté à tort`);
  for (const pr of [3, 4, 8]) assert.equal(lus({ practice: pr }).length, 0, `pratique ${pr} (équestre, randonnée PR, grande randonnée) reprise`);
  assert.equal(lus({ name: { fr: "V70 - Via Allier" } }).length, 0, "un tronçon de véloroute nationale repris");
  assert.equal(lus({ practice: 1, networks: [4] })[0].indice, "VTT");
  assert.equal(lus({ practice: 2 })[0].indice, "Vélo (Route)");
  // Morceaux disjoints (« Entre Pays de Blesle et Brivadois » : trous de 170 à 205 m) : les recoudre par un
  // trait droit changerait le chemin, la CC BY-ND l'interdit. Écarté ; des morceaux bout à bout restent.
  const multi = (trou: number) => lireHauteLoire([{ ...it({}), geometry: { type: "MultiLineString",
    coordinates: [[[3.9, 45.0, 800], [3.91, 45.0, 820]], [[3.91 + trou, 45.0, 820], [3.92, 45.0, 830]]] } }] as never[]);
  assert.equal(multi(0.0025).length, 0, "un tracé en morceaux séparés de ~200 m est recousu en ligne droite");
  assert.equal(multi(0.0001).length, 0, "un trou de ~8 m est recousu en ligne droite (tolérance ~5 m)");
  assert.equal(multi(0).length, 1, "des morceaux qui se touchent sont écartés à tort");
  assert.equal(multi(0.00003).length, 1, "des morceaux à ~2 m l'un de l'autre (arrondi) sont écartés à tort");
  const src = SOURCES_OUVERTES.find((x) => x.cle === "haute-loire");
  assert.ok(src && src.licence === "CC BY-ND 4.0" && /^Département de la Haute-Loire/.test(src.attribution), "source, licence et mention exigées par le Département");
  assert.ok(SOURCES_OUVERTES.every((x) => x.cle === "haute-loire" || x.licence !== "CC BY-ND 4.0"), "la CC BY-ND n'est admise que pour la Haute-Loire");
  // « Ne pas modifier » : la distance affichée est celle du Département, pas celle remesurée sur le tracé.
  assert.equal(src?.distanceAnnoncee, true, "la Haute-Loire affiche une distance remesurée");
  assert.equal(distanceAffichee(121.46, { distanceAnnoncee: true, longueurSourceKm: 121.606 }), 121.61);
  assert.equal(distanceAffichee(121.46, { longueurSourceKm: 121.606 }), 121.46, "une autre source garde la distance du tracé");
  assert.equal(distanceAffichee(12.3, { distanceAnnoncee: true, longueurSourceKm: null }), 12.3, "sans distance annoncée, rien n'est inventé");
  // Un seul arrondi, du mètre au centième de km : 7 384,6 m → 7,38 (et non 7,385 puis 7,39) ; 7 385 m → 7,39.
  for (const [m, attendu] of [[7384.6, 7.38], [24974.5, 24.97], [7385, 7.39], [1005, 1.01]] as const) {
    const [l] = lus({ length_2d: m });
    assert.equal(distanceAffichee(0, { distanceAnnoncee: true, longueurSourceKm: l.longueurKm }), attendu, `${m} m affichés ${distanceAffichee(0, { distanceAnnoncee: true, longueurSourceKm: l.longueurKm })} km`);
  }
  const lu = lireSource(src!, [it({})] as never[], { avecPr: false }).candidats[0];
  assert.equal(distanceAffichee(10.55, lu), 10.61, "la lecture de la source perd la consigne de distance");
  // Le site d'appel : l'import applique la distance du Département à la fiche, avant les champs dérivés du relief.
  const codeImport = readFileSync("scripts/parcours-importer.ts", "utf8").replace(/\/\*[\s\S]*?\*\//g, "")
    .split("\n").map((l) => l.replace(/(^|[^:])\/\/.*$/, "$1")).join("\n");
  const appel = codeImport.search(/\bm\.distance_km = distanceAffichee\(m\.distance_km, c\);/);
  assert.ok(appel > 0, "l'import n'applique plus la distance annoncée par le Département à la fiche");
  // Réponse d'API incomplète : l'import s'arrête au lieu de reprendre une partie des itinéraires.
  assert.equal(pageIncomplete({ count: 820, next: null }, 820), null);
  assert.equal(pageIncomplete(null, 12), null, "un fichier sans pagination (source chargée) est refusé");
  assert.match(pageIncomplete({ count: 820, next: null }, 819) ?? "", /819 objets reçus sur 820/, "une page tronquée passe");
  assert.match(pageIncomplete({ next: "https://admin.sportsnature.hauteloire.fr/api/v2/trek/?page=2" }, 100) ?? "", /page suivante non lue/, "une page suivante non lue passe (sans count)");
  // Les scripts d'écriture hebdomadaires sautent ces fiches à leur site d'appel (visa @Trésorier du 03/12/2026).
  const nu = (f: string) => readFileSync(f, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").split("\n").map((l) => l.replace(/(^|[^:])\/\/.*$/, "$1")).join("\n");
  assert.match(nu("scripts/parcours-traces-appliquer.ts"), /if \(v\.verdict === "écart" && cheminFige\(p\)\) \{[^}]*continue; \}/, "parcours-traces-appliquer remesure une fiche CC BY-ND");
  assert.match(codeImport, /const incomplete = pageIncomplete\(brut, tous\.length\);\s*if \(incomplete\) throw new Error/, "l'import ne s'arrête plus sur une réponse incomplète");

  assert.ok(appel < codeImport.indexOf("champsDuRelief(", appel - 1) && appel < codeImport.indexOf("dejaAuCatalogue(", appel - 1),
    "la distance du Département est appliquée après les champs dérivés (durée, calories, difficulté) ou après le dédoublonnage");

  // Ces parcours ne sont PAS sous l'ODbL du catalogue : data/LICENCE.md et les mentions légales le disent.
  const licence = readFileSync("data/LICENCE.md", "utf8");
  // En tête (là où l'ODbL est posée sur tout le catalogue) ET dans la section de la source.
  assert.match(licence.split("## Sources")[0], /Département de la Haute-Loire[\s\S]{0,200}ne sont pas soumis à l'ODbL/, "l'en-tête de LICENCE.md met la Haute-Loire sous ODbL");
  assert.match(licence, /### Département de la Haute-Loire[^\n]*CC BY-ND 4\.0[\s\S]{0,1500}ne sont pas diffusés sous l'ODbL/, "la section Haute-Loire de LICENCE.md ne la sort pas de l'ODbL");
  const legal = readFileSync("src/app/legalI18n.ts", "utf8");
  assert.equal((legal.match(/Haute-Loire[^"]*CC BY-ND 4\.0[^"]*ODbL/g) ?? []).length, 5, "la Haute-Loire, sa licence ou « hors ODbL » manquent aux mentions légales d'une langue");
  // CC BY-ND, section 3(a)(1) : le lien de la licence et la mention d'une modification (l'allègement), dans chaque langue.
  assert.equal((legal.match(/Haute-Loire[^"]*creativecommons\.org\/licenses\/by-nd\/4\.0[^"]*\b5 m\b/g) ?? []).length, 5, "lien de la licence ou allègement du tracé absent des mentions légales d'une langue");
  // Le GPX téléchargé porte la même mention (il quitte Pacevo sans la page des mentions légales).
  assert.match(readFileSync("src/components/parcours/ParcoursBrowser.tsx", "utf8"), /licence === "CC BY-ND 4\.0"\s*\?\s*" \(https:\/\/creativecommons\.org\/licenses\/by-nd\/4\.0\/\) ; tracé simplifié pour l'affichage \(écart maximal inférieur à 5 m\)/, "le GPX d'un tracé de la Haute-Loire part sans le lien de la licence ni la mention de l'allègement");
  // Le fichier LICENSE à la racine pose l'ODbL sur tout data/ : il doit citer l'exception.
  assert.match(readFileSync("LICENSE", "utf8"), /ODbL[\s\S]{0,200}Haute-Loire[\s\S]{0,120}CC BY-ND 4\.0, hors ODbL/, "LICENSE met les parcours de la Haute-Loire sous ODbL");
  // En vrai : chaque fiche du Département porte sa licence et sa source.
  const hl = (livre as { source?: string; licence?: string }[]).filter((p) => /Haute-Loire, itinéraires du PDESI/.test(p.source ?? ""));
  // 248 à l'import du 03/12/2026 : un import tronqué ou un retrait silencieux se voit.
  assert.ok(hl.length >= 240, `${hl.length} parcours de la Haute-Loire au catalogue (248 importés)`);
  // Le pied de la page Parcours (5 langues) et la doc des tracés gardés ne mettent pas ces parcours sous ODbL.
  const pied = readFileSync("src/components/parcours/parcoursI18n.ts", "utf8");
  assert.equal((pied.match(/"attrPost": "[^"]*Département de la Haute-Loire \(CC BY-ND 4\.0, [^"]*ODbL\)/g) ?? []).length, 5, "le pied de la page Parcours ne cite pas le Département (ou le met sous ODbL) dans une langue");
  assert.match(readFileSync("src/lib/parcours/tracesStockees.ts", "utf8"), /ODbL[^*]*\*[^*]*Haute-Loire[^*]*CC BY-ND 4\.0, hors ODbL/, "tracesStockees.ts met les tracés de la Haute-Loire sous ODbL");
  assert.deepEqual([...new Set(hl.map((p) => p.licence))], ["CC BY-ND 4.0"]);
  assert.ok(hl.every((p) => /^Département de la Haute-Loire/.test(p.source ?? "")), "source sans « Département de la Haute-Loire » en tête");
  // Distances du Département (length_2d de l'API, relevé du 03/12/2026) ; mesurées sur le tracé : 121,46, 10,86 et 181,72 km.
  const fiche = (n: string) => (livre as { nom: string; source?: string; distance_km: number }[]).find((p) => p.nom === n && /Haute-Loire/.test(p.source ?? ""));
  for (const [n, km] of [["10 - La Pierre Chany", 121.61], ["T04 - Suc de Monet", 10.88], ["Gravel Tour Montanha de Haute-Loire", 181.92]] as const)
    assert.equal(fiche(n)?.distance_km, km, `${n} : la fiche n'affiche pas la distance du Département`);
});

(async () => {
  for (const t of enAttente) await t();
  console.log(`\n${ok} test(s) passé(s), ${echecs.length} échec(s)`);
  if (echecs.length) { for (const e of echecs) console.log(`  ✗ ${e}`); process.exit(1); }
})();
