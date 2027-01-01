/**
 * À LA SENSATION : ENREGISTRER NE DONNE NI ALLURE NI FRÉQUENCE CARDIAQUE, ET N'ENVOIE RIEN À LA MONTRE (23/12/2026).
 *
 * Le coach guide certains coureurs à la sensation (`pilotageSensation`, décision de Cyprien du 20/11/2026) :
 * aucune allure chiffrée, aucune cible de FC, rien sur la montre. L'écran Enregistrer ne consultait pas la
 * règle : il affichait une cible cardiaque, la faisait tenir à la voix, et `/api/watch/push` l'envoyait.
 *
 *   npx tsx tests/sensation-enregistrer.test.ts
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { ANTECEDENTS_A_LA_SENSATION, pilotageSensation } from "../src/lib/health/effortMaximal";
import { GX } from "../src/components/ghost-runner/ghostI18n";

process.exitCode = 1; // remis à 0 par le résumé : un arrêt en route ne passe pas pour un succès
let passed = 0; const fails: string[] = [];
const test = (nom: string, fn: () => void) => { try { fn(); passed++; console.log(`  OK ${nom}`); } catch (e) { fails.push(nom); console.log(`  ✗ ${nom} — ${(e as Error).message}`); } };
const code = (f: string) => readFileSync(f, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").split("\n").map((l) => l.replace(/(^|[^:])\/\/.*$/, "$1")).join("\n");

console.log("\n=== À LA SENSATION : ENREGISTRER ===\n");

test("la règle : chaque antécédent de la liste, et lui seul", () => {
  assert.ok(ANTECEDENTS_A_LA_SENSATION.length > 0);
  for (const a of ANTECEDENTS_A_LA_SENSATION) assert.equal(pilotageSensation(["asthme", a]), true, a);
  for (const v of [null, undefined, [], ["asthme"], "grossesse", [42], ["cardiaque"]]) assert.equal(pilotageSensation(v), false, JSON.stringify(v));
});

test("la route refuse AVANT de lire la montre ou d'écrire dans intervals.icu, quel que soit le défi", () => {
  const r = code("src/app/api/watch/push/route.ts");
  assert.match(r, /\.select\("intervals_athlete_id, intervals_api_key, health_conditions"\)/, "la route ne lit plus les antécédents");
  const refus = r.search(/if \(pilotageSensation\(\(profile as \{ health_conditions\?: unknown \} \| null\)\?\.health_conditions\)\) \{\s*return NextResponse\.json\(\{ ok: false, sensation: true, error: "[^"]+" \}, \{ status: 200 \}\);\s*\}/);
  assert.ok(refus > 0, "le refus « à la sensation » a disparu de la route");
  // Avant les identifiants, donc avant tout appel à intervals.icu, et sans condition sur le type de défi.
  assert.ok(refus < r.indexOf("identifiantsDe(profile)"), "le refus vient après la lecture des identifiants");
  assert.ok(refus < r.indexOf("fetchIntervals("), "un appel à intervals.icu précède le refus");
  assert.ok(refus > r.indexOf("if (eProfil)"), "le refus lit un profil dont la panne n'est pas encore écartée");
  const avant = r.slice(r.indexOf("if (eProfil)"), refus);
  assert.doesNotMatch(avant.slice(avant.indexOf("}") + 1), /\bif \(/, "le refus est passé sous une condition");
  // Le message ne nomme pas l'antécédent.
  assert.doesNotMatch(r.slice(refus, refus + 400), /grossesse|enceinte/i);
});

test("la page lit la règle sur le profil et la donne à l'écran", () => {
  const p = code("src/app/dashboard/ghost-runner/page.tsx");
  // Profil illisible : « inconnu », pas « non » — l'écran ne montre alors aucune cible.
  assert.match(p, /const sensation = profileRes\.error \? "inconnu" as const : pilotageSensation\(\(profileRes\.data as \{ health_conditions\?: unknown \} \| null\)\?\.health_conditions\);/);
  assert.match(p, /<GhostRunner[\s\S]*? sensation=\{sensation\} /);
});

test("l'écran : un coureur à la sensation part comme un sport sans objectif", () => {
  const g = code("src/components/ghost-runner/GhostRunner.tsx");
  assert.match(g, /const profilBase = PROFILS_SPORT\[sport\];\s*const profilSport = sensation \? \{ \.\.\.profilBase, objectif: false \} : profilBase;/, "l'écran redonne un objectif à un coureur à la sensation");
  // Avant le départ : le bandeau ne montre que le nom du sport, les chiffres de la carte aucune cible, le bouton rond
  // aucun choix allure / FC, la voix aucune consigne. Sans ces portes, 6:00/km et un temps réapparaissent.
  assert.match(g, /\{!profilSport\.objectif \? \(\s*<div className="whitespace-nowrap text-2xl font-semibold">\{d\[`sport\.\$\{sport\}`\]\}<\/div>\s*\) : libre \? \(/, "le bandeau vert remontre une cible");
  assert.match(g, /const chiffresCarte: [^=]+=\s*phase === "setup" && !profilSport\.objectif\s*\? \[/, "les chiffres de la carte remontrent une cible avant le départ");
  assert.match(g, /\{!profilSport\.objectif \? <span className="w-24" aria-hidden \/> : <ActionCarte label=\{targetMode === "hr"/, "le choix allure / FC est revenu sur la carte");
  assert.match(g, /speak\(!profilSport\.objectif \? d\["sp\.startSport"\] : libre \?/, "la voix du départ annonce une cible");
  // Tout ce qui porte une allure, une zone ou l'envoi dépend de `profilSport.objectif` : ces portes tiennent la règle.
  assert.match(g, /const targetMode = profilSport\.objectif \? cibleVoulue : "pace";/);
  assert.match(g, /const libre = libreVoulu \|\| !profilSport\.objectif;/);
  assert.match(g, /\{profilSport\.objectif && <div className="mb-4 flex gap-1 p-1 bg-zinc-100 rounded-2xl w-fit">/, "le choix allure / fréquence cardiaque n'est plus gardé");
  assert.match(g, /\{!profilSport\.objectif \? null : targetMode === "pace" && libre \? \(/, "les réglages d'allure et de zone ne sont plus gardés");
  const envoi = g.indexOf("onClick={sendToWatch}"), porte = g.lastIndexOf("{!profilSport.objectif ? null : libre ? (", envoi);
  assert.ok(envoi > 0 && porte > 0 && envoi - porte < 900, "le bouton d'envoi à la montre n'est plus gardé par l'objectif");
  assert.equal(g.split("onClick={sendToWatch}").length, 2, "un second bouton d'envoi est apparu : le garder aussi");
  // Les séances du plan ne se chargent pas (elles régleraient une zone), et la phrase dit pourquoi.
  assert.match(g, /const applyCoachSession = \(s: CoachSess\) => \{\s*if \(sensation\) return;/);
  assert.match(g, /\{ordinateur !== true && !sensation && coachSessions\.length > 0 && \(/);
  // Trois phrases : profil illisible, ordinateur (aucun bouton « Démarrer » n'y existe), téléphone.
  // Téléphone et ordinateur par le CSS, dès le rendu serveur : la phrase du téléphone ne s'affiche pas un instant sur ordinateur.
  assert.match(g, /\{sensation === "inconnu" \? d\["sensation\.inconnu"\] : sensation \? <><span className=\{CACHE_SUR_ORDINATEUR\}>\{d\["sensation\.sans"\]\}<\/span><span className=\{SEUL_SUR_ORDINATEUR\}>\{d\["sensation\.ordi"\]\}<\/span><\/> : profilSport\.objectif \? d\[envoiMontre \? "pg\.sous" : "pg\.sousSans"\] : d\["sport\.sans"\]\}/);
  assert.match(code("src/lib/appareil/ordinateur.ts"), /export const SEUL_SUR_ORDINATEUR = "hidden \[@media\(hover:hover\)_and_\(pointer:fine\)\]:inline";/);
  // Le mode d'emploi de la montre dit de régler une allure et de l'envoyer : pas pour ce coureur.
  const guide = g.indexOf('{d["acc.title"]}'), porteGuide = g.lastIndexOf("{!sensation && envoiMontre && <div", guide);
  assert.ok(guide > 0 && porteGuide > 0 && guide - porteGuide < 700, "le mode d'emploi de la montre est revenu pour un coureur à la sensation");
  assert.equal(g.split("(GUIDE[lang] ?? GUIDE.fr)").length, 2, "le mode d'emploi s'affiche à un second endroit : le garder aussi");
  assert.match(g, /else if \(j\.sensation\) toast\.info\(d\["sensation\.montre"\]/, "le refus du serveur n'est plus dit dans la langue du coureur");
});

test("les phrases existent dans les cinq langues, citent le vrai bouton et ne nomment pas l'antécédent", () => {
  for (const l of ["fr", "en", "de", "es", "pt"]) {
    for (const k of ["sensation.sans", "sensation.ordi", "sensation.inconnu", "sensation.montre"]) {
      assert.ok(GX[l][k]?.length > 20, `${l} ${k}`);
      assert.doesNotMatch(GX[l][k], /grossesse|enceinte|pregnan|schwanger|embaraz|gr[áa]vid|\{\w+\}/i, `${l} ${k}`);
    }
    assert.ok(GX[l]["sensation.sans"].includes(GX[l].start), `${l} : le texte cite un bouton qui n'existe pas`);
    // Sur ordinateur, aucun bouton « Démarrer » : la phrase ne le cite pas. Profil illisible : elle n'affirme rien du plan.
    assert.ok(!GX[l]["sensation.ordi"].includes(`« ${GX[l].start}`) && !/[«“„"]\s?(Démarrer|Start|Empezar|Começar)/.test(GX[l]["sensation.ordi"]), `${l} : la phrase d'ordinateur cite un bouton absent`);
    assert.doesNotMatch(GX[l]["sensation.inconnu"], /sensation|by feel|Gefühl|sensaciones|sensação/i, `${l} : profil illisible, la phrase affirme une règle`);
    if (l !== "fr") assert.notEqual(GX[l]["sensation.sans"], GX.fr["sensation.sans"], `${l} : phrase restée en français`);
  }
});

console.log(`\n${passed} test(s) passé(s), ${fails.length} échec(s)`);
process.exitCode = fails.length ? 1 : 0;
