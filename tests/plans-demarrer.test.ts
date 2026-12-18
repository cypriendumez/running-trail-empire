/**
 * « DÉMARRER CE PLAN » BRANCHE VRAIMENT LE PLAN SUR LE COACH.
 *
 * ⚠️ DÉFAUT RÉEL (Cyprien, 15/12/2026, page « Plans d'entraînement ») : « est-ce que ces
 * plans fonctionnent ? je ne vois pas de bouton lancer ». Un clic sur une carte n'ouvrait
 * qu'un tableau calculé dans le navigateur : rien n'était enregistré, le coach (qui lit
 * `race_objective`, jamais ce catalogue) n'en savait rien.
 *
 * Ce test fige le branchement : chaque plan « course » a un bouton Démarrer, qui poste
 * l'objectif sur `/api/objective` (la route de la carte Objectif → `setRaceObjective`), au
 * format exact qu'elle valide ; le succès ne se dit que sur sa réponse `ok` ; un objectif à
 * venir n'est jamais remplacé sans confirmation ; les plans sans course n'ont pas de faux bouton.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PROGRAMMES, type CleProgramme } from "../src/lib/plans/catalogue";
import {
  PLANS_A_DEMARRER, peutDemarrer, dateCibleParDefaut, decalerJour, chronoEnParties, partiesEnSecondes,
  verifierDemarrage, corpsObjectif,
} from "../src/lib/plans/demarrer";
import { PLANS_I18N } from "../src/app/dashboard/plans/plansI18n";

let passed = 0; const fails: string[] = [];
function test(nom: string, fn: () => void) {
  try { fn(); passed++; console.log(`  OK ${nom}`); }
  catch (e) { fails.push(`${nom} — ${(e as Error).message}`); console.log(`  ✗ ${nom}`); }
}
/** Le code sans ses commentaires (sans couper les `://`). */
const code = (f: string) => readFileSync(f, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1").replace(/\{\s*\}/g, "{}");

console.log("\nPLANS — « Démarrer ce plan » pose l'objectif de course du coach");

test("les cinq plans « course » se démarrent, les quatre autres non", () => {
  assert.deepEqual([...PLANS_A_DEMARRER].sort(), ["km10", "km5", "marathon", "semi", "trail"]);
  for (const cle of Object.keys(PROGRAMMES) as CleProgramme[]) {
    const attendu = ["km5", "km10", "semi", "marathon", "trail"].includes(cle);
    assert.equal(peutDemarrer(cle), attendu, `${cle} : peutDemarrer = ${peutDemarrer(cle)}`);
  }
});

test("date proposée = jour du coureur + durée du plan, en jours civils (fin de mois, année bissextile)", () => {
  assert.equal(dateCibleParDefaut("2026-12-15", 8), "2027-02-09");
  assert.equal(dateCibleParDefaut("2027-12-28", 1), "2028-01-04");
  assert.equal(decalerJour("2028-02-28", 1), "2028-02-29");
  assert.equal(decalerJour("illisible", 3), "illisible");
});

test("chrono : aller-retour secondes ↔ cases, et rien d'inventé sans estimation", () => {
  assert.deepEqual(chronoEnParties(null), { h: "", m: "", s: "" }, "sans VMA, le chrono doit rester vide");
  assert.deepEqual(chronoEnParties(3 * 3600 + 30 * 60), { h: "3", m: "30", s: "" });
  assert.equal(partiesEnSecondes({ h: "1", m: "05", s: "09" }), 3909);
  assert.equal(partiesEnSecondes({ h: "", m: "", s: "" }), 0);
  // Saisie en minutes seules : 90 min = 1 h 30, 240 min = 4 h (un plafond à 59 envoyait 0:59:00).
  assert.equal(partiesEnSecondes({ h: "", m: "90", s: "" }), 5400, "90 minutes ne valent plus 1 h 30");
  assert.equal(partiesEnSecondes({ h: "", m: "240", s: "" }), 14400, "240 minutes ne valent plus 4 h");
  assert.equal(partiesEnSecondes({ h: "", m: "20", s: "75" }), 1275);
});

test("vérification : date passée ou du jour refusée, chrono absent refusé", () => {
  assert.equal(verifierDemarrage({ raceDate: "2026-12-15", aujourdhui: "2026-12-15", secondes: 3000 }), "date");
  assert.equal(verifierDemarrage({ raceDate: "2026-12-01", aujourdhui: "2026-12-15", secondes: 3000 }), "date");
  assert.equal(verifierDemarrage({ raceDate: "", aujourdhui: "2026-12-15", secondes: 3000 }), "date");
  assert.equal(verifierDemarrage({ raceDate: "2027-02-09", aujourdhui: "2026-12-15", secondes: 0 }), "chrono");
  assert.equal(verifierDemarrage({ raceDate: "2027-02-09", aujourdhui: "2026-12-15", secondes: 3000 }), null);
});

test("le corps envoyé passe la validation de /api/objective (distance du plan, h:m:s, date, officielle)", () => {
  const route = code("src/app/api/objective/route.ts");
  // La route accepte bien ces champs, et confie l'écriture à setRaceObjective.
  for (const champ of ["race", "distanceKm", "targetTime", "raceDate", "officielle"]) assert.match(route, new RegExp(`\\b${champ}\\?:`), `la route ne lit plus « ${champ} »`);
  assert.match(route, /await setRaceObjective\(admin, user\.id,/, "la route n'écrit plus l'objectif par setRaceObjective");
  const toSeconds = (t: string) => { const p = t.split(":").map((x) => parseInt(x, 10)); return p.length === 3 ? p[0] * 3600 + p[1] * 60 + p[2] : NaN; };

  const course = corpsObjectif({ cle: "semi", nom: "  Semi de Lille ", nomParDefaut: "Objectif 21,1 km", raceDate: "2027-03-09", secondes: 5432 });
  assert.deepEqual(course, { race: "Semi de Lille", distanceKm: 21.1, targetTime: "1:30:32", raceDate: "2027-03-09", officielle: true });
  assert.equal(toSeconds(course.targetTime), 5432, "le chrono envoyé ne se relit pas à l'identique par la route");

  const defi = corpsObjectif({ cle: "km10", nom: "   ", nomParDefaut: "Objectif 10 km", raceDate: "2027-02-23", secondes: 2700 });
  assert.equal(defi.race, "Objectif 10 km", "sans nom, le défi n'a plus de nom lisible (la route refuse un nom vide)");
  assert.equal(defi.officielle, false, "sans nom, l'objectif passe pour une course officielle");
  assert.equal(defi.distanceKm, PROGRAMMES.km10.distanceKm);
  assert.throws(() => corpsObjectif({ cle: "blessure", nom: "", nomParDefaut: "x", raceDate: "2027-01-01", secondes: 1 }), /aucune course/);
});

test("PlansView : chaque carte « course » porte un bouton Démarrer, la carte reste un lien « Voir le plan »", () => {
  const v = code("src/app/dashboard/plans/PlansView.tsx");
  assert.match(v, /const demarrable = groupe\.cle === "course" && peutDemarrer\(cle\);/, "les cartes ne savent plus si elles se démarrent");
  assert.match(v, /\{demarrable && \(\s*<button type="button" onClick=\{\(\) => ouvrir\(cle, true\)\}/, "le bouton Démarrer des cartes a disparu");
  assert.match(v, /onClick=\{\(\) => ouvrir\(cle, false\)\}[\s\S]{0,400}after:absolute after:inset-0[\s\S]{0,400}\{t\.choisir\}/, "« Voir le plan » ne couvre plus la carte");
  assert.match(v, /\{peutDemarrer\(choisi\) \? \(\s*<DemarrerPlan /, "le détail d'un plan « course » n'affiche plus le formulaire de démarrage");
  assert.match(v, /\{t\.sansDemarrage\}/, "un plan sans course ne dit plus pourquoi il ne se démarre pas");
  assert.doesNotMatch(v, /<button\s[^>]*>\s*<div className="relative h-auto w-28/, "la carte est redevenue un seul gros bouton sans action nommée");
});

test("DemarrerPlan : POST /api/objective, succès sur `ok` seulement, confirmation avant de remplacer, lien vers le calendrier", () => {
  const d = code("src/app/dashboard/plans/DemarrerPlan.tsx");
  assert.match(d, /fetch\("\/api\/objective", \{\s*method: "POST"[\s\S]{0,120}body: JSON\.stringify\(corps\)/, "le démarrage ne poste plus l'objectif");
  assert.match(d, /const corps = corpsObjectif\(/, "le corps n'est plus construit par corpsObjectif");
  assert.match(d, /if \(!r\.ok \|\| !j\?\.ok\) \{ setErreur\(t\.errEchec\)/, "un échec de la route peut s'afficher comme un succès");
  assert.ok(d.indexOf("if (!r.ok || !j?.ok)") < d.indexOf("setSucces("), "le succès est posé avant d'avoir lu la réponse");
  assert.match(d, /if \(objectifActuel && !confirmation\) \{ setErreur\(null\); setConfirmation\(true\); return; \}/, "un objectif à venir est remplacé sans confirmation");
  assert.ok(d.indexOf("setConfirmation(true); return;") < d.indexOf('fetch("/api/objective"'), "la confirmation n'arrête plus l'envoi");
  assert.match(d, /href="\/dashboard\/calendrier"/, "le succès ne mène plus au calendrier");
});

test("page serveur : l'objectif actuel est lu (ligne la plus récente), sa panne signalée et jamais prise pour « aucun »", () => {
  const p = code("src/app/dashboard/plans/page.tsx");
  assert.match(p, /\.eq\("type", "race_objective"\)\s*\.order\("created_at", \{ ascending: false \}\)\.limit\(1\)\.maybeSingle\(\)/, "l'objectif n'est plus lu par la ligne la plus récente");
  assert.match(p, /\["objectif", objRes\]/, "la panne de lecture de l'objectif n'est plus signalée");
  assert.match(p, /objRes\.error \? "illisible"/, "une lecture en panne passe pour « aucun objectif » (remplacement sans confirmation)");
  assert.match(p, /if \(vma != null\) \{/, "le chrono est estimé sans VMA connue");
  // Le trail n'a pas de chrono proposé : l'estimation suppose du plat (30 km de côtes annoncés à l'allure route).
  assert.match(p, /if \(km != null && cle !== "trail"\) chronosEstimes\[cle\] = predictTargetSeconds\(km, vma\);/, "le trail reçoit un chrono estimé comme sur route");
});

test("les nouveaux libellés existent et sont remplis dans les cinq langues", () => {
  const cles = ["demarrer", "demarrerCePlan", "brancherTexte", "champDate", "dateProposee", "nomDefaut", "objectifActuel", "confirmer", "errEchec", "succesTitre", "succesTexte", "succesSansPlan", "voirCalendrier", "sansDemarrage", "volumeInconnu"] as const;
  for (const lang of ["fr", "en", "de", "es", "pt"] as const) {
    for (const c of cles) assert.ok(String(PLANS_I18N[lang][c] ?? "").trim(), `${lang}.${c} manque`);
    assert.match(PLANS_I18N[lang].nomDefaut, /\{km\}/, `${lang}.nomDefaut ne porte plus la distance`);
    assert.match(PLANS_I18N[lang].dateProposee, /\{n\}/, `${lang}.dateProposee ne porte plus la durée`);
    // Plus de « 7 prochains jours » (16/12/2026) : un coureur sans VMA mesurée reçoit d'abord le test seul.
    // L'interdit couvre toute la page : tests/plans-formule.test.ts.
    assert.doesNotMatch(PLANS_I18N[lang].brancherTexte, /\b7\b/, `${lang}.brancherTexte promet de nouveau 7 jours`);
  }
});

test("sans VMA, le niveau s'affiche « à évaluer », jamais « Débutant » inventé (17/12/2026)", () => {
  // Vu sur pacevo.fr le 17/12 : « Ton niveau : Débutant » pour un coureur à 16'07 au 5 km,
  // dont la VMA était « à remesurer ». Le plan reste bâti prudemment, l'écran ne ment plus.
  for (const l of ["fr", "en", "de", "es", "pt"] as const) assert.ok(PLANS_I18N[l].niveauInconnu, `niveauInconnu manque en ${l}`);
  const page = code("src/app/dashboard/plans/page.tsx");
  assert.match(page, /niveauConnu=\{vma != null\}/, "la page ne dit plus si le niveau est mesuré");
  const vue = code("src/app/dashboard/plans/PlansView.tsx");
  assert.match(vue, /niveauConnu \? t\.niveaux\[niveau\] : t\.niveauInconnu/, "la vue affiche le niveau par défaut comme une mesure");
});

console.log(`\n${passed} test(s) de démarrage des plans passé(s), ${fails.length} échec(s)`);
if (fails.length) { for (const f of fails) console.log("  ✗ " + f); process.exit(1); }
