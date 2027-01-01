/**
 * À LA SENSATION : LES ÉCRANS DE REPÈRES LE DISENT (23/12/2026).
 *
 * Le plan, la montre et Enregistrer ne donnent ni allure ni cible cardiaque à un coureur guidé à la sensation
 * (`pilotageSensation`, décision de Cyprien du 20/11/2026). Quatre écrans de repères ne consultaient pas la
 * règle : la carte VMA du tableau de bord (temps prédits), sa fiche « Vitesse » (temps prédits, allures),
 * l'onglet Performance du Profil (prédictions, allures, zones cardiaques) et les Cours (allures et zones).
 * Ils gardent leurs chiffres ; une note dit que ce sont des repères, pas des cibles.
 *
 * Relecture du même jour (@HeadCoach et un relecteur indépendant) : à côté de la note, ces écrans invitaient
 * encore à un effort maximal — « une séance de VMA courte par semaine » et « sorties longues jusqu'à 30–32 km »
 * sur la fiche, « refais un effort à fond » sur la carte. Ces phrases ne s'affichent plus à qui n'y a pas droit.
 * Second tour : avec une VMA tirée des séances (le cas courant), restaient « un effort plus rapide la remonte tout
 * de suite » (fiche) et « sauf si tu fais mieux d'ici là » (carte).
 *
 * Et le « Jour J » : il ne masque chrono et allure que parce que tout antécédent « à la sensation » est AUSSI
 * dans la liste « sans effort maximal ». Rien ne l'imposait.
 *
 *   npx tsx tests/sensation-reperes.test.ts
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ANTECEDENTS_A_LA_SENSATION, ANTECEDENTS_SANS_EFFORT_MAXIMAL, REPERES_SENSATION_T, effortMaximalInterdit } from "../src/lib/health/effortMaximal";
import { NoteReperesSensation } from "../src/components/sante/NoteReperesSensation";
import { packJourJ } from "../src/lib/coach/jourJ";
import { HEALTH_CONDITIONS } from "../src/data/healthCatalog";
import { ficheIndicateur, type DonneesFiche } from "../src/lib/indicateurs/fiches";
import { TEXTES } from "../src/lib/indicateurs/textes";
import { FicheIndicateur } from "../src/components/indicateurs/FicheIndicateur";
import { T } from "../src/lib/i18n/translations";

process.exitCode = 1; // remis à 0 par le résumé : un arrêt en route ne passe pas pour un succès
let passed = 0; const fails: string[] = [];
const test = (nom: string, fn: () => void) => { try { fn(); passed++; console.log(`  OK ${nom}`); } catch (e) { fails.push(nom); console.log(`  ✗ ${nom} — ${(e as Error).message}`); } };
const code = (f: string) => readFileSync(f, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").split("\n").map((l) => l.replace(/(^|[^:])\/\/.*$/, "$1")).join("\n");
const LANGS = ["fr", "en", "de", "es", "pt"] as const;
const rendu = (conditions: unknown, lang: (typeof LANGS)[number] = "fr") => renderToStaticMarkup(createElement(NoteReperesSensation, { conditions, lang }));
const compte = (s: string, motif: string) => s.split(motif).length - 1;

console.log("\n=== À LA SENSATION : LES ÉCRANS DE REPÈRES ===\n");

test("Jour J : tout antécédent « à la sensation » interdit aussi l'effort maximal, donc ni chrono ni allure", () => {
  assert.ok(ANTECEDENTS_A_LA_SENSATION.length > 0);
  const entree = { objectif: { nom: "10 km de test", date: "2027-03-14", distanceKm: 10, viseSec: 3300, officielle: true }, joursRestants: 30, vma: 14.5,
    socle: null, ameliorationAttendue: 0, progressionMesuree: false, dplusM: 40, terrain: "route", poidsKg: 60, meteo: { tempC: 24, humidite: 60, ventKmh: 10 } };
  const temoin = packJourJ({ ...entree, effortControle: effortMaximalInterdit(["asthme"]) });
  assert.ok(temoin.mode === "route" && temoin.chrono.allureSecKm != null && temoin.passages.length > 0, "précondition : le témoin a son allure et ses passages");
  for (const a of ANTECEDENTS_A_LA_SENSATION) {
    assert.ok((ANTECEDENTS_SANS_EFFORT_MAXIMAL as readonly string[]).includes(a), `${a} : à la sensation, mais absent de la liste sans effort maximal — le Jour J lui donnerait une allure`);
    const p = packJourJ({ ...entree, effortControle: effortMaximalInterdit([a]) });
    assert.equal(p.mode, "controle", a);
    assert.equal(p.chrono.allureSecKm, null, `${a} : une allure est donnée`);
    assert.equal(p.chrono.projeteSec, null, `${a} : un chrono projeté est donné`);
    assert.deepEqual(p.passages, [], `${a} : des temps de passage sont donnés`);
    assert.deepEqual(p.meteo.scenarios, [], `${a} : des allures selon la température sont données`);
    assert.equal(p.meteo.prevue?.allureSecKm, null, `${a} : une allure selon la météo prévue est donnée`);
  }
});

test("la note : affichée pour un coureur à la sensation, rien pour les autres", () => {
  for (const a of ANTECEDENTS_A_LA_SENSATION) {
    const h = rendu(["asthme", a]);
    assert.ok(h.includes('role="note"'), `${a} : pas de note`);
    assert.ok(h.includes("des repères, pas des cibles"), `${a} : la note ne dit pas « repères, pas cibles »`);
    // Rendue VISIBLE : la balise entière, sans classe ni attribut qui la cache.
    assert.ok(h.startsWith('<p role="note" class="rounded-xl bg-amber-50 px-3 py-2 text-xs leading-relaxed text-amber-900 ">'), `${a} : la balise de la note a changé — ${h.slice(0, 120)}`);
  }
  for (const c of [null, undefined, [], ["asthme"], ["cardiaque"], ["covid_long"], "grossesse", { 0: "grossesse" }]) {
    assert.equal(rendu(c), "", `une note s'affiche pour ${JSON.stringify(c)}`);
  }
});

test("la note, dans les 5 langues : traduite, sans chiffre, et l'antécédent n'est jamais nommé", () => {
  const noms = HEALTH_CONDITIONS.filter((h) => (ANTECEDENTS_A_LA_SENSATION as readonly string[]).includes(h.slug));
  assert.equal(noms.length, ANTECEDENTS_A_LA_SENSATION.length, "précondition : chaque antécédent à la sensation est au catalogue");
  // Un mot propre à chaque langue : une phrase recopiée d'une autre langue ne passe pas.
  const propre = { fr: /repères, pas des cibles/, en: /reference points, not targets/, de: /Anhaltspunkte, keine Ziele/, es: /referencias, no objetivos/, pt: /referências, não metas/ };
  for (const l of LANGS) {
    const t = REPERES_SENSATION_T[l];
    assert.ok(typeof t === "string" && t.length > 40, `${l} : phrase absente`);
    assert.match(t, propre[l], `${l} : la phrase n'est pas dans sa langue, ou ne dit plus « repères, pas cibles »`);
    assert.ok(rendu(["grossesse"], l).includes(t.replace(/'/g, "&#x27;")), `${l} : la note ne rend pas la phrase de sa langue`);
    assert.doesNotMatch(t, /\d/, `${l} : la note porte un chiffre`);
    assert.doesNotMatch(t, /grossesse|enceinte|pregnan|schwanger|embaraz|gravidez|grávida/i, `${l} : l'antécédent est nommé`);
    // Chaque mot du libellé au catalogue (« Grossesse / post-partum ») : aucun ne doit apparaître dans la note.
    for (const h of noms) for (const mot of (h.label[l] ?? h.label.fr).toLowerCase().split(/[\s/]+/).filter((m) => m.length > 3)) {
      assert.ok(!t.toLowerCase().includes(mot), `${l} : la note nomme « ${mot} »`);
    }
  }
  assert.equal(new Set(LANGS.map((l) => REPERES_SENSATION_T[l])).size, LANGS.length, "deux langues portent la même phrase");
});

test("tableau de bord : la note suit la grille des temps prédits, une seule fois, avec les antécédents du profil", () => {
  const c = code("src/components/dashboard/BentoDashboard.tsx");
  const carte = c.slice(c.indexOf("{predictions ? ("), c.indexOf("<ObjectiveCard"));
  assert.ok(carte.includes("predictions.map("), "précondition : la carte liste les temps prédits");
  assert.equal(compte(c, "<NoteReperesSensation"), 1, "la note n'est pas posée exactement une fois");
  // Juste après la fermeture de la grille (`))}` puis `</div>`), sans condition devant, et avant la branche « sans VMA ».
  // Depuis le 24/12/2026, grille ET note vivent dans la même branche : sans temps affiché (avis médical attendu), pas de note.
  assert.match(carte, /\)\)\}\s*<\/div>\s*(\{\}\s*)?<NoteReperesSensation conditions=\{\(profile as \{ health_conditions\?: unknown \} \| null\)\?\.health_conditions\} lang=\{lang\} className="mt-3" \/>\s*<\/>\s*\)\}\s*<\/>\s*\) : \(/,
    "la note ne suit pas la grille des temps prédits, ou elle est sous condition");
  assert.match(carte, /\{sansChrono \? <p [^\n]*<\/p> : \(\s*<>\s*<div className="mt-4 grid grid-cols-2 gap-2\.5">\s*\{predictions\.map\(/, "la grille et sa note ne sont plus dans la même branche");
  // Le profil arrive entier (`select("*")`) : la colonne est bien dans ce que reçoit la carte.
  assert.match(code("src/app/dashboard/page.tsx"), /from\("profiles"\)\.select\("\*"\)\.eq\("id", user!\.id\)\.single\(\)/);
  assert.match(code("src/lib/profile/safe.ts"), /intervals_api_key/);
  assert.doesNotMatch(code("src/lib/profile/safe.ts"), /health_conditions/, "stripProfileSecrets retire les antécédents : la note ne s'afficherait jamais");
});

test("tableau de bord : « refais un effort à fond » ne se dit qu'à qui un effort peut être proposé", () => {
  const c = code("src/components/dashboard/BentoDashboard.tsx");
  assert.equal(compte(c, 't("dash.vma.confirmer")'), 1, "la phrase est appelée ailleurs, sans la règle");
  assert.match(c, /sourceVma\.type === "avantReprise" \? \(remesureVma === "effort-test" \? t\("dash\.vma\.confirmer"\) : REMESURE_T\[lang\]\[remesureVma\]\)/);
  // La décision vient de la règle partagée, qui range l'effort maximal interdit sous « accord du médecin ».
  assert.match(code("src/lib/health/testVmaAEviter.ts"), /medecin: avisMedicalEnAttenteDe\(aptitude, profil \?\? \{\}\) \|\| effortMaximalInterdit\(/);
  assert.match(code("src/app/dashboard/page.tsx"), /remesureVma=\{remesureVma\}/);
});

test("tableau de bord : « sauf si tu fais mieux d'ici là » ne se dit pas à qui l'effort maximal est interdit", () => {
  const c = code("src/components/dashboard/BentoDashboard.tsx");
  // 23/12/2026 : la règle s'étend au cadre de santé du moment (`effortDurExclu`, tests/fiches-sante).
  assert.match(c, /\? t\(effortMaximalInterdit\(\(profile as \{ health_conditions\?: unknown \} \| null\)\?\.health_conditions\) \|\| effortDurExclu\s*\? \(\(sourceVma\.efforts \?\? 1\) >= 2 \? "dash\.vma\.jusqua2SansEffort" : "dash\.vma\.jusquaSansEffort"\)\s*: \(\(sourceVma\.efforts \?\? 1\) >= 2 \? "dash\.vma\.jusqua2" : "dash\.vma\.jusqua"\), \{ d:/);
  assert.equal(compte(c, '"dash.vma.jusqua"'), 1, "la phrase est appelée ailleurs, sans la règle");
  assert.equal(compte(c, '"dash.vma.jusqua2"'), 1, "la phrase est appelée ailleurs, sans la règle");
  const mieux = { fr: /fais mieux/, en: /do better/, de: /schneller/, es: /mejores/, pt: /faças melhor/ };
  for (const l of LANGS) for (const k of ["jusqua", "jusqua2"] as const) {
    const avec = T[l][`dash.vma.${k}`], sans = T[l][`dash.vma.${k}SansEffort`];
    assert.match(avec, mieux[l], `${l} ${k} : précondition — la phrase d'origine invite à faire mieux`);
    assert.ok(typeof sans === "string" && sans.endsWith("{d}") && avec.startsWith(sans), `${l} ${k} : la variante ne dit plus la même chose, ou ne s'arrête pas à la date`);
    assert.doesNotMatch(sans, mieux[l], `${l} ${k} : la variante invite encore à faire mieux`);
  }
});

test("Profil : la note ouvre l'onglet Performance, seulement s'il a des chiffres, avec l'antécédent enregistré et celui du formulaire", () => {
  const c = code("src/components/profile/ProfileSettings.tsx");
  assert.equal(compte(c, "<NoteReperesSensation"), 1, "la note n'est pas posée exactement une fois");
  const onglet = c.slice(c.indexOf('{tab === "performance" && ('));
  const j = onglet.indexOf("<NoteReperesSensation");
  assert.ok(j > 0 && j < onglet.indexOf('tr("perf.title")'), "la note n'ouvre pas l'onglet Performance");
  assert.ok(j < onglet.indexOf('tr("perf.predTitle")') && j < onglet.indexOf('tr("perf.zonesTitle")'), "la note vient après les prédictions ou les zones");
  assert.match(onglet, /\{\(effVma > 0 \|\| maxHr > 0\) && <NoteReperesSensation conditions=\{\[\.\.\.\(Array\.isArray\(profile\?\.health_conditions\) \? profile\.health_conditions : \[\]\), \.\.\.form\.health_conditions\]\} lang=\{lang\} \/>\}/);
});

test("Cours : la note est en tête de chaque chapitre qui porte une allure ou une zone personnalisée, pas ailleurs", () => {
  const c = code("src/app/dashboard/cours/page.tsx");
  assert.match(c, /from\("profiles"\)\.select\("[^"]*\bhealth_conditions\b[^"]*"\)/, "la colonne health_conditions n'est pas lue");
  assert.match(c, /conditions = \(profileRes\.data as \{ health_conditions\?: unknown \} \| null\)\?\.health_conditions \?\? null;/);
  assert.equal(compte(c, "<NoteReperesSensation"), 1, "la note n'est pas posée exactement une fois");
  assert.equal(compte(c, "conditions = "), 1, "les antécédents lus sont réaffectés ailleurs");
  // Les chapitres à repères se comptent APRÈS les allures et les zones, AVANT la cadence (qui n'est ni l'une ni l'autre).
  const i = c.indexOf("const chapitresAvecReperes = new Set(Object.keys(perso).map((k) => k.split(\":\")[0]));");
  assert.ok(i > 0, "les chapitres à repères ne sont plus comptés");
  assert.ok(i > c.indexOf('perso["zones:4"] +=') && i > c.indexOf('perso["physio:1"] ='), "comptés avant que les allures et les zones soient posées");
  assert.ok(i < c.indexOf('perso["techni:0"] ='), "la cadence compte comme un repère d'allure");
  // Dans le chapitre, avant ses notions.
  assert.match(c, /\{chapitresAvecReperes\.has\(ch\.id\) && <NoteReperesSensation conditions=\{conditions\} lang=\{normLang\(lang\)\} className="mb-3" \/>\}\s*<div className="grid gap-3 sm:grid-cols-2">\s*\{ch\.concepts\.map\(/);
});

// ── La fiche « Vitesse », EXÉCUTÉE : une VMA d'avant la reprise, socle court (le conseil de sortie longue sort) ──
const fiche = (x: Partial<DonneesFiche>, lang: (typeof LANGS)[number] = "fr") => ficheIndicateur("vitesse", {
  lang, aujourdhui: "2026-12-23", seances: [], historique: [], vfc: [], sommeil: [], charge: [],
  vma: { vma: 15, source: { type: "avantReprise", date: "2026-11-20", km: 8 } as DonneesFiche["vma"]["source"] }, objectif: null, plan: null, fcRepos: null, ...x,
});

test("fiche « Vitesse » : ni séance de VMA ni sorties de 30 km conseillées à qui n'y a pas droit ; le témoin garde tout", () => {
  for (const l of LANGS) {
    const t = TEXTES[l].vitesse;
    const temoin = fiche({}, l);
    assert.ok(temoin.conseils.includes(t.conseilProgres) && temoin.conseils.includes(t.conseilLong), `${l} : précondition — le témoin reçoit les deux conseils`);
    assert.ok(temoin.tableaux && temoin.tableaux.length > 0, `${l} : précondition — la fiche a ses tableaux`);
    // Effort maximal interdit (antécédent cardiaque, covid long…) : plus de séance de VMA ; la sortie longue reste.
    const sansMax = fiche({ effortMaxInterdit: true }, l);
    assert.ok(!sansMax.conseils.includes(t.conseilProgres), `${l} : une séance de VMA est conseillée malgré l'effort maximal interdit`);
    assert.ok(sansMax.conseils.includes(t.conseilLong), `${l} : la sortie longue a disparu pour un coureur qui n'est pas à la sensation`);
    // À la sensation : ni l'une ni l'autre. Les chiffres, eux, restent.
    const sensation = fiche({ effortMaxInterdit: true, sensation: true, testVmaExclu: true, qualiteExclue: true }, l);
    assert.ok(!sensation.conseils.includes(t.conseilProgres) && !sensation.conseils.includes(t.conseilLong), `${l} : un conseil d'effort reste pour un coureur à la sensation`);
    assert.deepEqual(sensation.tableaux, temoin.tableaux, `${l} : les chiffres de la fiche ont changé`);
    assert.equal(sensation.valeur, temoin.valeur);
    // Course proche ou plan sans qualité : plus de séance de VMA suggérée (tests/fiches-sante) ; le socle, lui, reste conseillé.
    const courseProche = fiche({ testVmaExclu: true, qualiteExclue: true }, l);
    assert.ok(!courseProche.conseils.includes(t.conseilProgres) && courseProche.conseils.includes(t.conseilLong), `${l} : course proche : mauvais conseils`);
  }
});

test("fiche « Vitesse » : « à confirmer par un effort à fond » ne se dit pas à qui le test est déconseillé", () => {
  const aFond = { fr: /effort à fond/, en: /all-out effort/, de: /Ausbelastung/, es: /esfuerzo a tope/, pt: /esforço máximo/ };
  for (const l of LANGS) {
    const t = TEXTES[l].vitesse;
    assert.match(t.srcAvantReprise("20/11", "8"), aFond[l], `${l} : précondition — la phrase d'origine invite à l'effort`);
    assert.doesNotMatch(t.srcAvantRepriseSansEffort("20/11", "8"), aFond[l], `${l} : la variante invite encore à l'effort`);
    assert.ok(t.srcAvantReprise("20/11", "8").startsWith(t.srcAvantRepriseSansEffort("20/11", "8")), `${l} : la variante ne dit plus la même source`);
    const texte = (f: ReturnType<typeof fiche>) => `${f.statut?.libelle} ${f.verdict}`;
    assert.match(texte(fiche({}, l)), aFond[l], `${l} : précondition — le témoin lit l'invitation`);
    assert.doesNotMatch(texte(fiche({ testVmaExclu: true }, l)), aFond[l], `${l} : l'invitation reste alors que le test est déconseillé`);
  }
});

test("fiche « Vitesse », VMA tirée des séances : « un effort plus rapide la remonte » ne se dit pas à qui l'effort maximal est interdit", () => {
  const plusVite = { fr: /effort plus rapide/, en: /faster effort/, de: /schnellere Leistung/, es: /esfuerzo más rápido/, pt: /esforço mais rápido/ };
  for (const l of LANGS) for (const efforts of [1, 2]) {
    const t = TEXTES[l].vitesse;
    const src = { vma: { vma: 15, source: { type: "seances", date: "2026-11-20", km: 8, jusquAu: "2027-01-29", efforts } as DonneesFiche["vma"]["source"] } };
    const [avec, sans] = efforts >= 2 ? [t.conseilFige2, t.conseilFige2SansEffort] : [t.conseilFige, t.conseilFigeSansEffort];
    const temoin = fiche(src, l).conseils, interdit = fiche({ ...src, effortMaxInterdit: true }, l).conseils;
    assert.ok(temoin.some((c) => plusVite[l].test(c)) && temoin.some((c) => c.startsWith(avec("").slice(0, 30))), `${l} ${efforts} : précondition — le témoin lit l'invitation`);
    assert.ok(!interdit.some((c) => plusVite[l].test(c)), `${l} ${efforts} : l'invitation reste — ${interdit.find((c) => plusVite[l].test(c))}`);
    // La variante garde l'explication et la date : elle n'est pas un conseil retiré.
    assert.ok(interdit.some((c) => c.startsWith(sans("").slice(0, 30)) && /29/.test(c)), `${l} ${efforts} : la variante n'est pas servie, ou sans sa date`);
    assert.doesNotMatch(sans("29/01"), plusVite[l]); assert.match(sans("29/01"), /29\/01/);
    // `testVmaExclu` seul (course proche) ne change pas cette phrase d'un coureur ordinaire.
    assert.ok(fiche({ ...src, testVmaExclu: true }, l).conseils.some((c) => plusVite[l].test(c)), `${l} ${efforts} : un coureur ordinaire perd l'explication complète`);
  }
});

test("fiche « Vitesse », toutes les sources : plus aucune invitation à l'effort pour un coureur à la sensation", () => {
  const invite = { fr: /à fond|plus rapide|VMA courte|30–32/, en: /all-out|faster effort|short MAS|30–32/i, de: /Ausbelastung|schnellere Leistung|30–32/, es: /a tope|más rápido|30–32/, pt: /esforço máximo|mais rápido|30–32/ };
  const sources = [
    { type: "seances", date: "2026-11-20", km: 8, jusquAu: "2027-01-29", efforts: 1 }, { type: "seances", date: "2026-11-20", km: 8, jusquAu: "2027-01-29", efforts: 2 },
    { type: "avantReprise", date: "2026-11-20", km: 8 }, { type: "test", date: "2026-11-20" }, { type: "courbe" }, { type: "estimee" }, { type: "vo2max" },
  ] as DonneesFiche["vma"]["source"][];
  for (const l of LANGS) for (const source of sources) {
    const x = { vma: { vma: 15, source } };
    const lu = (f: ReturnType<typeof fiche>) => [f.statut?.libelle ?? "", f.verdict, ...f.conseils].join(" | ");
    const sensation = lu(fiche({ ...x, sensation: true, effortMaxInterdit: true, testVmaExclu: true, qualiteExclue: true }, l));
    assert.doesNotMatch(sensation, invite[l], `${l} ${source?.type} : une invitation à l'effort reste — ${sensation}`);
  }
  // Le motif n'est pas vide de sens : le témoin ordinaire, lui, lit ces invitations.
  for (const l of LANGS) assert.match([...fiche({}, l).conseils, fiche({}, l).statut?.libelle ?? "", fiche({}, l).verdict].join(" | "), invite[l], `${l} : précondition — le témoin lit une invitation`);
});

test("fiche : la note reçue est RENDUE, avant les chiffres, que la fiche ait des pannes ou non", () => {
  const titres = Object.fromEntries(["forme", "volume", "vitesse", "discipline", "objectif", "vfc", "zones"].map((k) => [k, k])) as Parameters<typeof FicheIndicateur>[0]["titres"];
  const html = (pannes: string[]) => renderToStaticMarkup(createElement(FicheIndicateur, { fiche: fiche({}), titres, textes: TEXTES.fr.commun, lang: "fr", pannes, note: createElement("p", { id: "temoin" }, "NOTE-TEMOIN") }));
  for (const pannes of [[], ["lecture en panne"]]) {
    const h = html(pannes);
    assert.equal(compte(h, "NOTE-TEMOIN"), 1, `pannes=${pannes.length} : la note n'est pas rendue une fois`);
    assert.ok(h.includes('</nav><p id="temoin">NOTE-TEMOIN</p>'), `pannes=${pannes.length} : la note n'est plus posée telle quelle après le fil d'Ariane (enveloppe qui pourrait la cacher)`);
    assert.ok(h.indexOf("NOTE-TEMOIN") < h.indexOf("<header"), "la note vient après l'en-tête de la fiche");
    const tableau = h.indexOf(TEXTES.fr.vitesse.tPredictions.replace(/'/g, "&#x27;"));
    assert.ok(tableau > 0, "précondition : la fiche rend son tableau de chronos");
    assert.ok(h.indexOf("NOTE-TEMOIN") < tableau, "la note vient après les tableaux de chiffres");
  }
  assert.ok(!renderToStaticMarkup(createElement(FicheIndicateur, { fiche: fiche({}), titres, textes: TEXTES.fr.commun, lang: "fr" })).includes("NOTE-TEMOIN"));
});

test("fiche « Vitesse » : les antécédents viennent de la lecture de santé, illisible = prudence ; la note précède les chiffres, sur cette fiche seulement", () => {
  const d = code("src/lib/indicateurs/donnees.ts");
  assert.match(d, /const effortMaxInterdit = !!lectSante\[2\]\.error \|\| effortMaximalInterdit\(antecedents\);/);
  assert.match(d, /const sensation = !!lectSante\[2\]\.error \|\| pilotageSensation\(antecedents\);/);
  assert.match(d, /const antecedents = \(lectSante\[2\]\.data as \{ health_conditions\?: unknown \} \| null\)\?\.health_conditions;/);
  assert.match(d, /lang, aujourdhui, testVmaExclu, qualiteExclue, effortMaxInterdit, sensation,/);
  // `lectSante[2]` est bien la lecture du profil et de ses antécédents.
  assert.match(code("src/lib/health/testVmaAEviter.ts"), /sb\.from\("notifications"\)[^\n]*\n[^\n]*sb\.from\("notifications"\)[^\n]*\n\s*lireProfilSante\(sb, userId\),/);
  // Les antécédents se lisent seuls : une colonne récente absente ne les rend jamais illisibles, une panne si.
  assert.match(code("src/lib/health/testVmaAEviter.ts"), /async function lireProfilSante\([^\n]*\n[^\n]*\n\s*sb\.from\("profiles"\)\.select\("health_conditions"\)\.eq\("id", userId\)[\s\S]{0,400}?if \(km\.error\) return [^\n]*=== "42703" \? sante : km;/);
  const p = code("src/app/dashboard/indicateurs/[cle]/page.tsx");
  assert.match(p, /from\("profiles"\)\.select\("[^"]*\bhealth_conditions\b[^"]*"\)/, "la colonne health_conditions n'est pas lue");
  assert.match(p, /note=\{cle === "vitesse" && !fiche\.vide \? <NoteReperesSensation conditions=\{\(profil as \{ health_conditions\?: unknown \} \| null\)\?\.health_conditions\} lang=\{lang\} \/> : null\}/);
  const f = code("src/components/indicateurs/FicheIndicateur.tsx");
  const i = f.indexOf("{note}");
  assert.ok(i > 0, "la fiche ne rend pas la note reçue");
  assert.ok(i < f.indexOf("<header") && i < f.indexOf("f.tableaux?.map("), "la note vient après les chiffres de la fiche");
});

console.log(`\n${passed} test(s) passé(s), ${fails.length} échec(s)`);
process.exitCode = fails.length ? 1 : 0;
