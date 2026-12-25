/**
 * L'AUDIT DU CATALOGUE DES COURSES, règle par règle (29/11/2026).
 *
 * Chaque cas vient d'une ligne réelle de la table `races` relevée le 29/11/2026 (voir
 * `src/lib/races/auditCatalogue.ts`). Une règle qui corrige à tort fait disparaître une
 * vraie course ou déplace une épingle juste : les cas « on ne touche pas » comptent autant
 * que les corrections.
 */
import assert from "node:assert/strict";
import { lienInscription } from "../src/lib/races/liensCourse";
import { mentionDATAtourisme } from "../src/lib/races/mentionSource";
import { evenementCourse } from "../src/lib/races/datatourisme";
import { readFileSync } from "node:fs";
import { correctedRaceType } from "../src/lib/raceType";
import {
  deFinishers, pageSquattee, doublonsEntreSources, referentiel, controleGeo, controleCourse, editionsDepassees, distancesEcrites, familleDe, nomParasite,
  cleVille, communeDans, fusionner, type Commune, type LigneAudit,
} from "../src/lib/races/auditCatalogue";

let passed = 0; const fails: string[] = [];
function test(nom: string, fn: () => void) {
  try { fn(); passed++; console.log(`  OK ${nom}`); }
  catch (e) { fails.push(`${nom} — ${(e as Error).message}`); console.log(`  ✗ ${nom}`); }
}

const C = (nom: string, code: string, dep: string, lat: number, lon: number): Commune => ({ nom, code, dep, lat, lon });
const ref = referentiel([
  C("La Mulatière", "69142", "69", 45.7338, 4.8118),
  C("L'Abergement-de-Cuisery", "71001", "71", 46.57, 4.97),
  C("La Turballe", "44211", "44", 47.35, -2.51),
  C("Kourou", "97304", "973", 4.9085, -52.7767),
  C("Brive-la-Gaillarde", "19031", "19", 45.145, 1.5144),
  C("Dury", "02273", "02", 49.75, 3.12), C("Dury", "62276", "62", 50.25, 2.97),
  C("Valleraugue", "30339", "30", 44.08, 3.64),
  C("Anglars", "46005", "46", 44.73, 2.0), C("Anglars-Juillac", "46006", "46", 44.49, 1.21),
  C("Moorea-Maiao", "98729", "987", -17.53, -149.83),
  C("Paris", "75056", "75", 48.86, 2.35),
]);
const L = (p: Partial<LigneAudit>): LigneAudit => ({
  id: "x", name: "Course", city: "Paris", department: "Paris", region: "ile-de-france", date: "2027-05-01",
  distance_km: 10, type: "road_10k", elevation_gain_m: null, latitude: 48.86, longitude: 2.35, ...p,
});

test("course étrangère rangée dans un département au hasard : retirée", () => {
  const r = controleGeo(L({ name: "20 km de Bruxelles", city: "Bruxelles", department: "Aube", latitude: 48.86, longitude: 2.35 }), ref, { nom: "Paris", code: "75056", dep: "75" });
  assert.equal(r.ops[0]?.action, "retirer"); assert.equal(r.ops[0]?.code, "geo.etranger");
});
test("commune française rangée dans un mauvais département (Dury « dans le Nord ») : à relire, JAMAIS retirée comme étrangère", () => {
  const r = controleGeo(L({ city: "Dury", department: "Nord", latitude: 48.86, longitude: 2.35 }), ref, { nom: "Paris", code: "75056", dep: "75" });
  assert.ok(!r.ops.some((o) => o.action === "retirer"));
  assert.equal(r.constats[0]?.code, "geo.departement_incoherent");
});
test("lieu-dit inconnu du référentiel SANS département écrit : à relire, jamais retiré comme étranger", () => {
  const r = controleGeo(L({ city: "Alpe d'Huez", department: "", latitude: 45.09, longitude: 6.07 }), ref, { nom: "Huez", code: "38191", dep: "38" });
  assert.ok(!r.ops.some((o) => o.action === "retirer"));
});
test("épingle à 95 km de sa commune : ramenée au centre de la commune", () => {
  const r = controleGeo(L({ name: "Lugd'O Night", city: "La Mulatière", department: "Rhône", latitude: 46.57, longitude: 4.97 }), ref, { nom: "L'Abergement-de-Cuisery", code: "71001", dep: "71" });
  assert.equal(r.ops[0]?.code, "geo.epingle_deplacee");
  assert.deepEqual(r.ops[0]?.action === "modifier" && r.ops[0].champs, { latitude: 45.7338, longitude: 4.8118 });
});
test("épingle juste : rien", () => {
  const r = controleGeo(L({ city: "La Mulatière", department: "Rhône", latitude: 45.74, longitude: 4.81 }), ref, { nom: "La Mulatière", code: "69142", dep: "69" });
  assert.equal(r.ops.length + r.constats.length, 0);
});
test("épingle loin du centre mais DANS la commune (Kourou, 2 160 km²) : rien", () => {
  const r = controleGeo(L({ city: "Kourou", department: "Guyane", latitude: 5.15, longitude: -52.65 }), ref, { nom: "Kourou", code: "97304", dep: "973" });
  assert.equal(r.ops.length, 0);
});
test("département faux sur une commune juste : département corrigé", () => {
  const r = controleGeo(L({ city: "La Turballe", department: "Mayenne", latitude: 47.35, longitude: -2.51 }), ref, { nom: "La Turballe", code: "44211", dep: "44" });
  assert.equal(r.ops[0]?.code, "geo.departement_corrige");
  assert.equal(r.ops[0]?.action === "modifier" && r.ops[0].champs.department, "Loire-Atlantique");
});
test("homonyme dans deux départements (Dury) : à relire, jamais deviné", () => {
  const r = controleGeo(L({ city: "Dury", department: "Aisne", latitude: 50.25, longitude: 2.97 }), ref, { nom: "Dury", code: "62276", dep: "62" });
  assert.equal(r.ops.length, 0); assert.equal(r.constats[0]?.code, "geo.homonyme_ambigu");
});
test("« Anglars » épinglé à « Anglars-Juillac » : à relire", () => {
  const r = controleGeo(L({ city: "Anglars", department: "Lot", latitude: 44.49, longitude: 1.21 }), ref, { nom: "Anglars-Juillac", code: "46006", dep: "46" });
  assert.equal(r.ops.length, 0); assert.equal(r.constats[0]?.code, "geo.homonyme_ambigu");
});
test("ancienne commune fusionnée épinglée dans le bon département : pas étrangère", () => {
  const r = controleGeo(L({ city: "Aumont-Aubrac", department: "Lozère", latitude: 44.72, longitude: 3.28 }), ref, { nom: "Peyre en Aubrac", code: "48009", dep: "48" });
  assert.ok(!r.ops.some((o) => o.action === "retirer"));
});
test("« Brive » se lit « Brive-la-Gaillarde »", () => {
  assert.equal(communeDans(ref, "Brive", "19")?.nom, "Brive-la-Gaillarde");
});
test("outre-mer : la collectivité de l'épingle devient le département", () => {
  const r = controleGeo(L({ city: "Moorea-Maiao", department: "", latitude: -17.53, longitude: -149.83 }), ref, { nom: "Moorea-Maiao", code: "98729", dep: "987" });
  assert.equal(r.ops[0]?.action === "modifier" && r.ops[0].champs.department, "Polynésie française");
});

test("ville étrangère épinglée outre-mer avec un département métropolitain : à relire, pas rangée outre-mer", () => {
  const r = controleGeo(L({ city: "Aguas Calientes", department: "Ardennes", latitude: -21.26, longitude: 55.37 }), ref, { nom: "L'Étang-Salé", code: "97404", dep: "974" });
  assert.equal(r.ops.length, 0); assert.equal(r.constats[0]?.code, "geo.outremer_douteux");
});

test("format enfants à côté d'un 10 km : retiré", () => {
  const a = L({ id: "a", distance_km: 1, type: "trail_s" }), b = L({ id: "b", distance_km: 10 });
  assert.equal(controleCourse(a, [a, b]).ops[0]?.code, "distance.format_enfants");
});
test("format enfants daté une semaine après les vrais formats (20 bornes d'Andrésy) : retiré", () => {
  const a = L({ id: "a", name: "20 bornes d'Andresy", distance_km: 2, date: "2027-11-28" });
  const b = L({ id: "b", name: "20 bornes d'Andresy", distance_km: 21.1, date: "2027-11-21" });
  assert.equal(controleCourse(a, [a], [a, b]).ops[0]?.code, "distance.format_enfants");
});
test("« Semi-marathon … » à 1 km, la fiche dit 21,1 : 21,1 km, rangé semi sur route", () => {
  const a = L({ name: "Semi-marathon de Lège Cap Ferret", distance_km: 1, type: "trail_s", description: "21,1 km de ville à ville, un semi-marathon roulant" });
  const op = controleCourse(a, [a]).ops[0];
  assert.equal(op?.action === "modifier" && op.champs.distance_km, 21.1);
  assert.equal(op?.action === "modifier" && op.champs.type, "semi");
});
test("2 km sans autre distance (« 20 bornes d'Andrésy ») : à vérifier, PAS retirée", () => {
  const a = L({ name: "20 bornes d'Andresy", distance_km: 2 });
  const r = controleCourse(a, [a]);
  assert.equal(r.ops.length, 0); assert.equal(r.constats[0]?.code, "distance.a_verifier");
});
test("kilomètre vertical (3,5 km, 520 m) : gardé", () => {
  const a = L({ name: "Défi de l'Olympe", distance_km: 3.5, elevation_gain_m: 520, type: "trail_s" });
  assert.equal(controleCourse(a, [a]).ops.length, 0);
});
test("Marathon de Paris lu « 195 km » : 42,2 km", () => {
  const a = L({ name: "Marathon de Paris", distance_km: 195, type: "trail_m" });
  const op = controleCourse(a, [a]).ops[0];
  assert.equal(op?.action === "modifier" && op.champs.distance_km, 42.2);
});
test("10 km rangé « semi » : remis en 10 km (filtre « Semi-marathon » juste)", () => {
  const a = L({ distance_km: 10, type: "semi" });
  const op = controleCourse(a, [a]).ops[0];
  assert.equal(op?.action === "modifier" && op.champs.type, "road_10k");
});
test("25 km de trail rangé « trail_m » : trail_s ; route et trail ne se mélangent pas", () => {
  assert.equal(familleDe(false, 25), "trail_s"); assert.equal(familleDe(true, 25), "semi");
  const a = L({ distance_km: 25, type: "trail_m" });
  const op = controleCourse(a, [a]).ops[0];
  assert.equal(op?.action === "modifier" && op.champs.type, "trail_s");
});
test("sur route, 0 m peut être vrai (décision de dplusDe) : rien", () => {
  const a = L({ elevation_gain_m: 0 });
  assert.equal(controleCourse(a, [a]).ops.length, 0);
});
test("trail à 0 m de D+ = inconnu, jamais une mesure", () => {
  const a = L({ elevation_gain_m: 0, type: "trail_s" });
  const op = controleCourse(a, [a]).ops[0];
  assert.equal(op?.code, "dplus.zero_inconnu"); assert.equal(op?.action === "modifier" && op.champs.elevation_gain_m, null);
});
test("D+ plausible (Montée du Faron, 545 m sur 11,5 km) : gardé", () => {
  const a = L({ name: "Montée du Faron", distance_km: 11.5, elevation_gain_m: 545 });
  assert.equal(controleCourse(a, [a]).ops.length, 0);
});
test("espaces autour du nom : nettoyés", () => {
  const a = L({ name: " Trail de Mensignac " });
  const op = controleCourse(a, [a]).ops[0];
  assert.equal(op?.action === "modifier" && op.champs.name, "Trail de Mensignac");
});
test("menu de calendrier pris pour un nom : retiré", () => {
  assert.ok(nomParasite("Janvier 2026 CarteFévrier 2026Mars 2026Avril 2026 Carte"));
  assert.ok(!nomParasite("Trail de Mars 2027"));
});

test("« Date à venir » doublée d'une édition datée du même événement : retirée", () => {
  const ops = editionsDepassees([
    L({ id: "jp", name: "Marathon du Cognac", city: "Jarnac", date: "2099-01-01", distance_km: 10, organization: "" }),
    L({ id: "fi", name: "Marathon du Cognac", city: "Jarnac", date: "2027-11-13", distance_km: 10.5, organization: "finishers.com", registration_url: "https://www.finishers.com/course/x" }),
  ], "2026-11-29");
  assert.deepEqual(ops.map((o) => o.id), ["jp"]);
});
test("une ligne finishers en « Date à venir » n'est jamais retirée par cette règle", () => {
  const ops = editionsDepassees([
    L({ id: "fi2099", name: "Trail X", city: "Y", date: "2099-01-01", organization: "finishers.com", registration_url: "https://www.finishers.com/course/x" }),
    L({ id: "fi", name: "Trail X", city: "Y", date: "2027-04-01", organization: "finishers.com", registration_url: "https://www.finishers.com/course/x" }),
  ], "2026-11-29");
  assert.equal(ops.length, 0);
});
test("une édition PASSÉE ne fait pas retirer la prochaine « Date à venir »", () => {
  const ops = editionsDepassees([
    L({ id: "a", name: "Trail X", city: "Y", date: "2099-01-01", organization: "" }),
    L({ id: "b", name: "Trail X", city: "Y", date: "2026-03-01", organization: "finishers.com", registration_url: "https://www.finishers.com/course/x" }),
  ], "2026-11-29");
  assert.equal(ops.length, 0);
});
test("même nom, autre ville : rien", () => {
  const ops = editionsDepassees([
    L({ id: "a", name: "Corrida de Noël", city: "Lyon", date: "2099-01-01", organization: "" }),
    L({ id: "b", name: "Corrida de Noël", city: "Lille", date: "2026-12-20", organization: "" }),
  ], "2026-11-29");
  assert.equal(ops.length, 0);
});

test("même course, deux sources, deux noms (Colmarienne) : la ligne non finishers est retirée", () => {
  const ops = doublonsEntreSources([
    L({ id: "jp", name: "Colmarienne - Les Courses Yago", city: "Colmar", department: "Haut-Rhin", latitude: 48.08, longitude: 7.36, organization: "" }),
    L({ id: "fi", name: "La Colmarienne", city: "Colmar", department: "Haut-Rhin", latitude: 48.08, longitude: 7.35, organization: "finishers.com", registration_url: "https://www.finishers.com/course/x" }),
  ]);
  assert.deepEqual(ops.map((o) => o.id), ["jp"]);
});
test("même jour, même ville, aucun mot commun (Course de Bondues / Foulées de Bondues) : deux courses", () => {
  const ops = doublonsEntreSources([
    L({ id: "a", name: "Course de Bondues", city: "Bondues", department: "Nord", latitude: 50.7, longitude: 3.09, organization: "" }),
    L({ id: "b", name: "Foulées de Bondues", city: "Bondues", department: "Nord", latitude: 50.7, longitude: 3.09, organization: "finishers.com", registration_url: "https://www.finishers.com/course/x" }),
  ]);
  assert.equal(ops.length, 0);
});
test("même nom, autre distance (5 km contre 10 km) : rien", () => {
  const ops = doublonsEntreSources([
    L({ id: "a", name: "La Colmarienne", distance_km: 5, organization: "" }),
    L({ id: "b", name: "La Colmarienne", distance_km: 10, organization: "finishers.com", registration_url: "https://www.finishers.com/course/x" }),
  ]);
  assert.equal(ops.length, 0);
});

test("domaine racheté par un casino : reconnu ; un site de course parisien : non", () => {
  for (const t of ["10KmMontPellier.fr – Running Betting", "Pinco Casino AZ – Rəsmi Saytı", "OLYMPUS88 - Slot Online Gacor!", "米兰体育·网站在线登入", "Paris sportif France - nouveaux bookmakers notés 2026", "www.teamtrailelectronslibres.fr - Domain For Sale"])
    assert.ok(pageSquattee(t), t);
  for (const t of ["ASICS Marathon de Paris 2027", "Paris-Versailles » La Grande Classique", "Course des Lumières Paris | Inscription Paris", "Trail des Orris"])
    assert.ok(!pageSquattee(t), t);
});

test("« Marathon du Mont-Blanc » chez finishers (42 km, 2 540 m) reste un trail", () => {
  const a = L({ name: "Marathon du Mont-Blanc", distance_km: 42, elevation_gain_m: 2540, type: "trail_m", organization: "finishers.com", registration_url: "https://www.finishers.com/course/x" });
  assert.equal(controleCourse(a, [a]).ops.length, 0);
});
test("jogging-plus, « Marathon » de 42 km à 30 m/km : reste un trail (pente de montagne)", () => {
  const a = L({ name: "Marathon de la Vésubie", distance_km: 42, elevation_gain_m: 1260, type: "trail_m", organization: "" });
  assert.ok(!controleCourse(a, [a]).ops.some((o) => o.action === "modifier" && o.champs.type === "marathon"));
});
test("finishers, « Marathon » plat rangé trail : finishers dit la discipline, reste un trail", () => {
  const a = L({ name: "Marathon de Moulière", distance_km: 21, elevation_gain_m: null, type: "trail_s", organization: "finishers.com", registration_url: "https://www.finishers.com/course/x" });
  assert.equal(controleCourse(a, [a]).ops.length, 0);
});
test("« Marathon des Sables » (250 km, ultra) ne passe jamais sur route", () => {
  const a = L({ name: "Marathon des Sables", distance_km: 250, type: "ultra", organization: "" });
  assert.ok(!controleCourse(a, [a]).ops.some((o) => o.action === "modifier" && o.champs.type === "marathon"));
});
test("semi-marathon de ville rangé « Trail S » par jogging-plus : remis sur route", () => {
  const a = L({ name: "Semi-marathon de Mulhouse", distance_km: 21.1, type: "trail_s", organization: "" });
  const op = controleCourse(a, [a]).ops[0];
  assert.equal(op?.action === "modifier" && op.champs.type, "semi");
});
test("« Course du Téléthon » et « Foulées du Téléthon », villes voisines : deux courses", () => {
  const ops = doublonsEntreSources([
    L({ id: "a", name: "Course du Téléthon", city: "Aville", department: "Nord", latitude: 50.6, longitude: 3.0, organization: "" }),
    L({ id: "b", name: "Foulées du Téléthon", city: "Bville", department: "Nord", latitude: 50.65, longitude: 3.05, organization: "finishers.com", registration_url: "https://www.finishers.com/course/x" }),
  ]);
  assert.equal(ops.length, 0);
});
test("course parrainée par un casino : pas un domaine racheté", () => {
  for (const t of ["10 km du Casino de Vittel", "Les Foulées du Poker Club", "Trail du Casino de Dieppe — inscriptions", "Марафон — Trail des Vosges"]) assert.ok(!pageSquattee(t), t);
  for (const t of ["10KmMontPellier.fr – Running Betting", "Marathon-3-Rhin.com – Conseils de paris", "Meilleur Casino en Ligne 2026"]) assert.ok(pageSquattee(t), t);
});

test("« Mini semi-marathon » de 2 km : course enfants, jamais un 21,1 km", () => {
  const a = L({ name: "Mini semi-marathon de Lège", distance_km: 2, type: "trail_s", description: "Un semi-marathon pour les enfants" });
  const r = controleCourse(a, [a]);
  assert.ok(!r.ops.some((o) => o.action === "modifier" && o.champs.distance_km === 21.1));
});
test("distance déduite d'un mot sans chiffre (« Semi-marathon ») : à relire, pas écrite", () => {
  const a = L({ name: "Semi-marathon de Rochefort", distance_km: 1, type: "trail_s", description: null });
  const r = controleCourse(a, [a]);
  assert.equal(r.ops.length, 0); assert.equal(r.constats[0]?.code, "distance.a_relire");
});
test("une ligne jogging-plus étiquetée « finishers.com » n'est pas une ligne finishers : le LIEN fait foi", () => {
  assert.equal(deFinishers({ registration_url: "https://jogging-plus.com/presentation-courses-trails/x/" }), false);
  assert.equal(deFinishers({ registration_url: "https://www.finishers.com/course/x" }), true);
  const ops = editionsDepassees([
    L({ id: "jp", name: "Trail X", city: "Y", date: "2099-01-01", organization: "finishers.com", registration_url: "https://jogging-plus.com/presentation-courses-trails/trail-x/" }),
    L({ id: "fi", name: "Trail X", city: "Y", date: "2027-04-01", organization: "finishers.com", registration_url: "https://www.finishers.com/course/trail-x" }),
  ], "2026-11-29");
  assert.deepEqual(ops.map((o) => o.id), ["jp"]);
});
test("les codes déduits (étranger, multisport, distance relue) ne s'appliquent jamais seuls le mardi", () => {
  const yml = readFileSync(".github/workflows/courses-rafraichissement.yml", "utf8");
  const codes = yml.match(/--codes ([a-z_.,]+)/)?.[1] ?? "";
  for (const c of ["geo.etranger", "nature.multisport", "distance.lue_dans_la_fiche"]) assert.ok(!codes.split(",").includes(c), c);
});
test("races-types n'écrit plus le 0 m par défaut de la colonne", () => {
  assert.match(readFileSync("src/app/api/cron/races-types/route.ts", "utf8"), /latitude: c\.latitude, longitude: c\.longitude,[\s\S]{0,250}elevation_gain_m: null,/);
});

test("distances écrites : énumérations, semi et marathon", () => {
  assert.deepEqual(distancesEcrites("Semi-marathon Locronan-Quimper et 10 km"), [10, 21.1]);
  assert.deepEqual(distancesEcrites("Marathon, semi-marathon"), [21.1, 42.2]);
  assert.deepEqual(distancesEcrites("2 km enfants"), []);
});
test("clé de ville : accents, tirets, « St »", () => {
  assert.equal(cleVille("St-Lô"), cleVille("Saint Lô"));
  assert.equal(cleVille("Nuits Saint Georges"), cleVille("Nuits-Saint-Georges"));
});
test("fusion : un retrait l'emporte sur une modification de la même ligne", () => {
  const f = fusionner([
    { id: "a", action: "modifier", code: "type.distance", champs: { type: "x" }, avant: { type: "y" }, raison: "" },
    { id: "a", action: "retirer", code: "geo.etranger", raison: "", ligne: "" },
  ]);
  assert.equal(f.length, 1); assert.equal(f[0].action, "retirer");
});

test("fiche jogging-plus (source morte, redirigée) : une RECHERCHE nommée, jamais le lien mort", () => {
  const l = lienInscription({ registration_url: "https://jogging-plus.com/presentation-courses-trails/la-rennaise/" }, { name: "La Rennaise", city: "Rennes" });
  assert.equal(l?.sorte, "recherche");
  assert.ok(l?.url.startsWith("https://www.google.com/search?q=") && l.url.includes("Rennaise"));
});
test("site officiel connu : il passe avant la source morte", () => {
  const l = lienInscription({ registration_url: "https://jogging-plus.com/x/", site_officiel: "https://lourdes-tarbes.fr/" }, { name: "X" });
  assert.equal(l?.sorte, "officiel");
});
test("fiche finishers : inchangée", () => {
  assert.equal(lienInscription({ registration_url: "https://www.finishers.com/course/x" }, { name: "X" })?.sorte, "fiche");
});
test("filtre : un 10 km rangé « Marathon » se filtre en 10 km", () => {
  assert.equal(correctedRaceType(10, "marathon", "Marathon de Nantes"), "road_10k");
});

test("DATAtourisme : la mention cite le CRÉATEUR et la DATE de la fiche (CGU art. 65)", () => {
  assert.deepEqual(mentionDATAtourisme({ organization: "DATAtourisme", source_createur: "OT Epinal et sa région", source_date_maj: "2026-01-29" }), { createur: "OT Epinal et sa région", maj: "29/01/2026" });
  // Une course finishers dont seule la DATE vient de DATAtourisme se cite aussi.
  assert.equal(mentionDATAtourisme({ organization: "finishers.com", source_createur: "Chantilly-Senlis Tourisme", source_date_maj: "2023-02-27" })?.createur, "Chantilly-Senlis Tourisme");
  assert.equal(mentionDATAtourisme({ organization: "finishers.com" }), null);
});
test("source partenaire : sa fiche ne dit jamais « via DATAtourisme » (19/12/2026)", () => {
  // Vu en ligne le 19/12 : « Données : NextRun, via DATAtourisme » sur une course NextRun, et la même
  // phrase sur 5 179 fiches SasDépart. Leur importeur écrit SON nom dans source_createur.
  for (const [id, nom] of [["nextrun:trail-des-vallees:43.7", "NextRun"], ["chronometrage:trail2027:12", "Chronométrage.com"],
    ["tickrace:x:10", "TickRace"], ["topchrono:p:21", "Top Chrono"], ["sasdepart:c:10", "Sas Depart"],
    ["helloasso:org:f:10", "HelloAsso"], ["ikinoa:s:10", "Ikinoa"]]) {
    assert.equal(mentionDATAtourisme({ source_id: id, organization: null, source_createur: nom, source_date_maj: "2026-12-19" }), null, `${nom} cité « via DATAtourisme »`);
  }
  // Course proposée par son organisateur : le créateur est l'organisateur lui-même.
  assert.equal(mentionDATAtourisme({ source_id: "org:abc:10", organization: "AS Guichen", source_createur: "AS Guichen" }), null);
  // Une date reprise de DATAtourisme sur une course SasDépart garde sa citation (CGU art. 65).
  assert.equal(mentionDATAtourisme({ source_id: "sasdepart:c:10", source_createur: "OT Pau", source_date_maj: "2026-03-01" })?.createur, "OT Pau");
  // Une fiche DATAtourisme reste citée.
  assert.equal(mentionDATAtourisme({ source_id: "dt:uri:10", organization: "DATAtourisme", source_createur: "OT Pau" })?.createur, "OT Pau");
});
test("DATAtourisme : une fiche sans créateur n'est pas importée (la mention serait impossible)", () => {
  const ligne = { Categories_de_POI: "https://schema.org/SportsEvent", Nom_du_POI: "Trail des Lacs 12 km", Periodes_regroupees: "2027-05-02<->2027-05-02",
    Code_postal_et_commune: "88000#Épinal", Contacts_du_POI: "#https://trail-des-lacs.fr", Createur_de_la_donnee: "", Date_de_mise_a_jour: "2026-09-01" };
  assert.equal(evenementCourse(ligne, "2026-11-29"), null);
  assert.equal(evenementCourse({ ...ligne, Createur_de_la_donnee: "OT Epinal" }, "2026-11-29")?.createur, "OT Epinal");
});
test("DATAtourisme : l'import et la reprise des dates écrivent la mention, et s'arrêtent sans ses colonnes", () => {
  const nu = (f: string) => readFileSync(f, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").split("\n").map((l) => l.replace(/(^|[^:])\/\/.*$/, "$1")).join("\n");
  for (const f of ["scripts/datatourisme-importer.ts", "scripts/datatourisme-dates.ts"]) {
    const src = nu(f);
    assert.match(src, /select\("source_createur, source_date_maj"\)\.limit\(1\)/, `${f} : plus de sonde des colonnes de la mention`);
    assert.match(src, /source_createur/, `${f} : la mention n'est plus écrite`);
  }
  assert.match(nu("src/app/courses/[slug]/page.tsx"), /mentionDATAtourisme\(/, "la page publique ne cite plus le créateur");
  assert.match(nu("src/components/races/RacesHub.tsx"), /mentionDATAtourisme\(/, "la fiche de l'application ne cite plus le créateur");
});

test("commune ou nom illisible (U+FFFD, import du 08/12/2026) : constat à relire, jamais réparé au jugé", () => {
  const a = L({ name: "LUCHON ANETO TRAIL", city: "Bagn\uFFFD\uFFFDres-de-Luchon", department: "Haute-Garonne", distance_km: 42, type: "trail_m" });
  const r = controleCourse(a, [a]);
  assert.deepEqual(r.constats.map((c) => c.code), ["texte.illisible"]);
  assert.match(r.constats[0].detail, /city/);
  assert.ok(!r.ops.some((o) => o.action === "modifier" && "city" in o.champs), "la ville ne se devine pas");
  const n = L({ name: "Trail des Hautes-Vosges \uFFFD", city: "Le Ménil", department: "Vosges", distance_km: 30, type: "trail_m" });
  assert.match(controleCourse(n, [n]).constats.find((c) => c.code === "texte.illisible")?.detail ?? "", /name/);
  const ok = L({ name: "Trail Barèges - Pic du Midi", city: "Barèges", department: "Hautes-Pyrénées", distance_km: 26, type: "trail_m" });
  assert.ok(!controleCourse(ok, [ok]).constats.some((c) => c.code === "texte.illisible"), "un accent juste n'est pas illisible");
});
test("DATAtourisme : une fiche au nom ou à la commune illisible n'est pas importée (doublons du 08/12/2026)", () => {
  const ligne = { Categories_de_POI: "https://schema.org/SportsEvent", Nom_du_POI: "Trail des Hautes-Vosges 14 km", Periodes_regroupees: "2027-03-06<->2027-03-06",
    Code_postal_et_commune: "88160#Le M\uFFFD\uFFFDnil", Contacts_du_POI: "#https://trail-hautes-vosges.example", Createur_de_la_donnee: "OT des Ballons", Date_de_mise_a_jour: "2026-07-11" };
  assert.equal(evenementCourse(ligne, "2026-12-14"), null, "commune illisible importée");
  assert.equal(evenementCourse({ ...ligne, Nom_du_POI: "Trail des Hautes-Vosges 14 km \uFFFD", Code_postal_et_commune: "88160#Le Ménil" }, "2026-12-14"), null, "nom illisible importé");
  assert.equal(evenementCourse({ ...ligne, Code_postal_et_commune: "88160#Le Ménil" }, "2026-12-14")?.commune, "Le Ménil", "la fiche lisible doit passer");
});

test("fiches illisibles et opérations non appliquées : comptées et signalées, jamais en silence (relecture du 14/12/2026)", () => {
  const nu = (f: string) => readFileSync(f, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").split("\n").map((l) => l.replace(/(^|[^:])\/\/.*$/, "$1")).join("\n");
  const imp = nu("scripts/datatourisme-importer.ts");
  assert.match(imp, /texteIllisible\(r\.Nom_du_POI\) \|\| texteIllisible\(r\.Code_postal_et_commune\)/, "l'importeur ne compte plus les fiches illisibles");
  assert.match(imp, /if \(illisibles\.length\) console\.log\(`::warning::/, "les fiches illisibles ne sont plus signalées");
  assert.match(imp, /illisibles: illisibles\.length/, "le résumé de l'import ne dit plus combien de fiches sont illisibles");
  const cor = nu("scripts/courses-corriger.ts");
  assert.match(cor, /else if \(x\.count === 0\) \{ const e = [^\n]*console\.log\("  écartée", e\)/, "une ligne non touchée à l'écriture n'est plus journalisée");
  assert.match(cor, /if \(ok < modifs\.length \|\| retires < retraits\.length\)\s*console\.log\(`::warning::/, "les opérations non appliquées ne sont plus signalées");
  // Un fichier déjà appliqué est rejoué chaque mardi : ses écartées attendues ne doivent pas déclencher l'avertissement.
  assert.doesNotMatch(cor, /::warning::[^\n]*ecartees\.length|ecartees\.length\)\s*console\.log\(`::warning::/, "avertissement à chaque rejeu d'un fichier déjà appliqué");
});
test("garde-fous des scripts d'écriture, ancrés au site d'appel", () => {
  const nu = (f: string) => readFileSync(f, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").split("\n").map((l) => l.replace(/(^|[^:])\/\/.*$/, "$1")).join("\n");
  for (const f of ["scripts/datatourisme-importer.ts", "scripts/datatourisme-dates.ts"])
    assert.match(nu(f), /if \(sonde\.error && sonde\.error\.code !== "42703"\) throw new Error/, `${f} : une panne passerait pour « migration absente »`);
  const attr = nu("scripts/datatourisme-attribution.ts");
  assert.match(attr, /if \(sonde\.error\?\.code === "42703"\) \{ console\.log\(/, "attribution : seul 42703 suspend");
  assert.match(attr, /\n  if \(sonde\.error\) throw new Error/, "attribution : une autre erreur ne fait plus échouer");
  const cor = nu("scripts/courses-corriger.ts");
  assert.match(cor, /for \(const table of \["race_results", "ghost_runner_sessions"\]\)/, "les courses liées à un coureur ne sont plus protégées");
  assert.match(cor, /if \(avecResultats\.has\(o\.id\)\) \{ ecartees\.push/, "la protection n'est plus appliquée aux retraits");
  assert.match(cor, /if \(favoris\.has\(o\.id\)\) \{ ecartees\.push/, "les favoris ne sont plus protégés");
  assert.match(cor, /if \(horsListe\) \{ ecartees\.push/, "la liste blanche des champs n'est plus appliquée");
  const liens = nu("scripts/courses-liens-a-retirer.ts");
  assert.match(liens, /\(x\.statut === 404 \|\| x\.statut === 410\) && dejaMortes\.has\(x\.url\)/, "une page morte sur un seul passage serait retirée");
  const audit = nu("scripts/courses-audit-complet.ts");
  assert.match(audit, /const g = illisible \? \{ ops: \[\]/, "un point non résolu par l'API Géo produirait des opérations");
});

test("l'audit du mardi passe APRÈS toutes les étapes existantes : son échec n'en saute aucune", () => {
  const yml = readFileSync(".github/workflows/courses-rafraichissement.yml", "utf8");
  const audit = yml.indexOf("scripts/courses-audit-complet.ts audit-courses.json");
  assert.ok(audit > yml.indexOf('resultats-editions.ts "$ETAT/editions-resultats.jsonl" --ecrire'), "l'audit précède l'écriture des classements");
  assert.ok(!/datatourisme-attribution\.ts[^\n]*\|\|/.test(yml), "l'échec de la mention DATAtourisme est masqué");
});

console.log(`\n${passed} OK, ${fails.length} échec(s)`);
if (fails.length) { for (const f of fails) console.log("  ✗", f); process.exit(1); }
