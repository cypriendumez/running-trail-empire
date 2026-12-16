/**
 * LES PLANS SELON LA FORMULE (15/12/2026).
 *
 * Cyprien, sur la page Plans : « quand j'appuie sur Démarrer, est-ce que ça crée un plan
 * selon mes anciennes séances ? […] Sans abonnement : pas spécifique du tout, il met son
 * objectif et on lui crée des séances faisables, chaque jour la séance à faire. Avec
 * l'abonnement : des séances bien plus spécifiques, qui analysent ses anciennes séances,
 * son sommeil… ».
 *
 * Deux défauts réels constatés ce jour-là, que ces tests figent :
 *  1. `setRaceObjective` ne reconstruisait le plan que si intervals.icu était relié : un
 *     coureur SANS montre qui pressait « Démarrer » voyait ses séances auto à venir purgées
 *     et son calendrier VIDE jusqu'au filet de nuit (3 h 30) ;
 *  2. l'écran promettait à TOUS « il les ajuste chaque jour à ta forme », faux pour le
 *     gratuit dont le plan se bâtit sur l'objectif seul (`lectureDuCoach` → `objectifSeul`).
 *
 * Que le plan gratuit ne lise ni séances ni sommeil, et que deux coureurs au même objectif
 * y reçoivent le même plan, est figé par tests/plan-gratuit.test.ts (moteur réel, faux client).
 *
 *   npx tsx tests/plans-formule.test.ts
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { lectureDuPlan, accesDe } from "../src/lib/billing/access";
import { PRIX_AFFICHES, euros } from "../src/lib/billing/prix";
import { textesFormule, type FormulePlan } from "../src/lib/plans/demarrer";
import { PLANS_I18N } from "../src/app/dashboard/plans/plansI18n";

let passed = 0; const fails: string[] = [];
function test(nom: string, fn: () => void) {
  try { fn(); passed++; console.log("  ✓ " + nom); }
  catch (e) { fails.push(`${nom} — ${(e as Error).message}`); console.log("  ✗ " + nom + "\n      " + (e as Error).message); }
}
/** Le code sans ses commentaires (sans couper `://`). */
const code = (p: string) => readFileSync(p, "utf8").replace(/\/\*[\s\S]*?\*\//g, "")
  .split("\n").map((l) => l.replace(/(^|[^:])\/\/.*$/, "$1")).join("\n");

// Instant figé : la date de création décide de l'essai (7 jours).
const MAINTENANT = Date.parse("2026-12-15T12:00:00Z");
const ANCIEN = "2026-01-01T00:00:00Z";
const LANGS = ["fr", "en", "de", "es", "pt"] as const;

test("la formule décide de ce que lit le plan : gratuit = objectif, Starter = essentiel, Premium et essai = tout", () => {
  assert.equal(lectureDuPlan({ created_at: ANCIEN, subscription_tier: "free" }, MAINTENANT), "objectif", "le gratuit ne reçoit plus le plan bâti sur l'objectif seul");
  assert.equal(lectureDuPlan({ created_at: ANCIEN, subscription_tier: null }, MAINTENANT), "objectif");
  assert.equal(lectureDuPlan({ created_at: ANCIEN, subscription_tier: "starter" }, MAINTENANT), "essentielle", "Starter ne lit plus l'essentiel");
  assert.equal(lectureDuPlan({ created_at: ANCIEN, subscription_tier: "premium" }, MAINTENANT), "complete", "Premium ne lit plus tout");
  // Les paliers historiques que la base accepte (`pro`, `elite`) donnent Premium : un client payant ne retombe jamais au gratuit.
  assert.equal(lectureDuPlan({ created_at: ANCIEN, subscription_tier: "pro" }, MAINTENANT), "complete");
  assert.equal(lectureDuPlan({ created_at: ANCIEN, subscription_tier: "elite" }, MAINTENANT), "complete");
  assert.equal(lectureDuPlan({ created_at: "2026-12-13T08:00:00Z", subscription_tier: "free" }, MAINTENANT), "complete", "l'essai ne montre plus les fonctions Premium");
});

test("chaque formule a sa phrase, avec les prix de lib/billing/prix, dans les cinq langues", () => {
  const cas: { nom: string; f: FormulePlan; ajout: boolean }[] = [
    { nom: "gratuit", f: { lecture: "objectif", etat: "gratuit", joursEssai: 0 }, ajout: true },
    { nom: "starter", f: { lecture: "essentielle", etat: "starter", joursEssai: null }, ajout: true },
    { nom: "premium", f: { lecture: "complete", etat: "premium", joursEssai: null }, ajout: false },
    { nom: "essai", f: { lecture: "complete", etat: "essai", joursEssai: 3 }, ajout: true },
  ];
  for (const lang of LANGS) {
    const t = PLANS_I18N[lang];
    const vus = new Set<string>();
    for (const c of cas) {
      const { lit, ajout } = textesFormule(c.f, t, lang);
      assert.ok(lit.trim(), `${lang}/${c.nom} : aucune phrase`);
      assert.ok(!/[{}]/.test(lit + (ajout ?? "")), `${lang}/${c.nom} : un gabarit n'est pas rempli`);
      assert.equal(ajout != null, c.ajout, `${lang}/${c.nom} : « ce que l'abonnement ajoute » ${c.ajout ? "manque" : "s'affiche à Premium"}`);
      vus.add(lit);
    }
    assert.equal(vus.size, cas.length, `${lang} : deux formules disent la même chose`);
    // Les prix affichés sont ceux de la source unique, formatés dans la langue.
    const gratuit = textesFormule(cas[0].f, t, lang).ajout!;
    assert.ok(gratuit.includes(euros(PRIX_AFFICHES.starter.mois, lang)), `${lang} : le prix de Starter n'est pas celui de prix.ts`);
    assert.ok(gratuit.includes(euros(PRIX_AFFICHES.premium.mois, lang)), `${lang} : le prix de Premium n'est pas celui de prix.ts`);
    assert.ok(textesFormule(cas[1].f, t, lang).ajout!.includes(euros(PRIX_AFFICHES.premium.mois, lang)), `${lang} : Starter ne voit pas le prix de Premium`);
    assert.ok(textesFormule(cas[3].f, t, lang).lit.includes("3"), `${lang} : l'essai ne dit plus les jours restants`);
  }
});

test("aucun prix n'est recopié en dur dans les libellés des plans", () => {
  const src = readFileSync("src/app/dashboard/plans/plansI18n.ts", "utf8");
  assert.ok(!/\d+[,.]\d{2}\s*€|€\s*\d|\d+\s*€/.test(src), "un montant en euros est écrit dans plansI18n.ts au lieu de venir de prix.ts");
});

test("la phrase vue par TOUS sous « Démarrer » ne promet plus un plan ajusté chaque jour à la forme", () => {
  const promesse: Record<(typeof LANGS)[number], RegExp> = {
    fr: /ajust|ta forme/i, en: /adjust|how you feel/i, de: /passt .* an|deiner Form/i, es: /ajusta|tu forma/i, pt: /ajusta|tua forma/i,
  };
  for (const lang of LANGS) {
    assert.ok(!promesse[lang].test(PLANS_I18N[lang].brancherTexte), `${lang}.brancherTexte promet au gratuit une adaptation qu'il n'a pas`);
    assert.ok(!promesse[lang].test(PLANS_I18N[lang].sansDemarrage), `${lang}.sansDemarrage promet au gratuit un plan tiré de ses séances`);
  }
});

test("« Démarrer » reconstruit le plan aussi SANS montre (setRaceObjective)", () => {
  const src = code("src/lib/coach/objective.ts");
  const debut = src.indexOf("export async function setRaceObjective");
  assert.ok(debut >= 0, "setRaceObjective introuvable");
  const corps = src.slice(debut, src.indexOf("\n}\n", debut));
  assert.ok(!/if\s*\([^)]*intervals_(api_key|athlete_id)/.test(corps), "la reconstruction du plan est de nouveau conditionnée à une montre reliée");
  assert.match(corps, /const ids = identifiantsDe\(creds \?\? null\);/, "les identifiants ne passent plus par identifiantsDe");
  assert.match(corps, /await deps\.autoCoach\(admin, \{ userId, athleteId: ids\?\.athleteId \?\? null, apiKey: ids\?\.apiKey \?\? null \}\)/, "le plan n'est plus reconstruit pour un coureur sans montre");
  // L'injection ne sert qu'aux tests : en production, c'est bien le coach qui reconstruit.
  assert.match(corps, /deps: DependancesObjectif = \{ autoCoach: autoCoachForUser \}/, "par défaut, « Démarrer » n'appelle plus autoCoachForUser");
  // Le comportement (calendrier intact sur une panne, jour 0 gardé, journal) : tests/objectif-demarrer.test.ts.
});

test("la route de « Démarrer » a le temps de reconstruire le plan (comme /api/cron/auto-coach)", () => {
  assert.match(code("src/app/api/objective/route.ts"), /export const maxDuration = 60;/, "la route retombe sur la durée par défaut de Vercel");
});

test("l'écran ne promet ni « 7 jours » à qui reçoit d'abord le test VMA, ni « une séance par jour » au gratuit", () => {
  const septJours: Record<(typeof LANGS)[number], RegExp> = { fr: /7 (prochains )?jours/i, en: /7 days/i, de: /7 Tage/i, es: /7 (próximos )?días/i, pt: /7 dias/i };
  const parJour: Record<(typeof LANGS)[number], RegExp> = { fr: /une par jour|chaque jour/i, en: /one a day|every day/i, de: /eine pro Tag|jeden Tag/i, es: /una al día|cada día/i, pt: /uma por dia|cada dia/i };
  const testVma: Record<(typeof LANGS)[number], RegExp> = { fr: /test VMA/, en: /VMA test/, de: /VMA-Test/, es: /test de VMA/, pt: /teste de VMA/ };
  for (const lang of LANGS) {
    const t = PLANS_I18N[lang];
    assert.ok(!septJours[lang].test(t.succesTexte), `${lang}.succesTexte annonce 7 jours au coureur sans VMA mesurée, qui ne reçoit que le test`);
    assert.match(t.succesTexte, testVma[lang], `${lang}.succesTexte ne dit plus que le test VMA peut venir d'abord`);
    assert.ok(!parJour[lang].test(t.formuleObjectif), `${lang}.formuleObjectif promet une séance par jour (il y a des jours de repos)`);
  }
});

test("l'écran des plans lit la formule par la source unique et l'affiche sous « Démarrer »", () => {
  const page = code("src/app/dashboard/plans/page.tsx");
  assert.match(page, /\$\{COLONNES_ACCES\}/, "la page ne lit plus created_at et subscription_tier");
  assert.match(page, /lectureDuPlan\(profilAcces\)/, "la page ne déduit plus la formule de lectureDuPlan");
  assert.match(page, /profRes\.error \? null/, "un profil illisible annoncerait une formule au hasard");
  const vue = code("src/app/dashboard/plans/DemarrerPlan.tsx");
  assert.match(vue, /textesFormule\(formule, t, lang\)/, "le bloc Démarrer ne dit plus ce que fait la formule");
  assert.ok((vue.match(/<LigneFormule formule=\{formule\}/g) ?? []).length >= 2, "la phrase de la formule manque au bloc replié ou déplié");
  // Cohérence : ce que dit l'écran se déduit du même calcul que les lectures du coach.
  const acces = code("src/lib/billing/access.ts");
  assert.match(acces, /export function lectureDuPlan[\s\S]*?lectureDuCoach\(p, maintenant\)/, "lectureDuPlan ne dérive plus de lectureDuCoach");
  assert.equal(accesDe({ created_at: ANCIEN, subscription_tier: "free" }, MAINTENANT).etat, "gratuit");
});

console.log(`\n${passed} test(s) des plans selon la formule passé(s), ${fails.length} échec(s)`);
if (fails.length) { for (const f of fails) console.log("  ✗ " + f); process.exit(1); }
