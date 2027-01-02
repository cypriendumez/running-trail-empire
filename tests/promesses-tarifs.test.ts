// La page tarifs ne promet que ce que le code fait (20/12/2026).
// « Analyse de chaque course à pied » (Premium) : l'analyse ne part que sur un bouton, avec l'accord IA,
// et compte dans le quota du jour. Starter la demande d'un bouton ; Premium la reçoit d'office depuis le 21/12/2026 (lib/ai/analyseAuto).
import { _fixerPauseIA } from "../src/lib/ai/pauseIA";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { analyseAutoPermise, aAnalyserDOffice, ANALYSES_AUTO_MAX } from "../src/lib/ai/analyseAuto";
import { peut } from "../src/lib/billing/access";
import { LANDING } from "../src/components/landing/landingI18n";
import { META_PUBLIQUES } from "../src/lib/i18n/metaPubliques";
import { VERSION_CONSENTEMENT_EXIGEE } from "../src/lib/auth/consentement";
import { polarSansEnvoi } from "../src/lib/watch/polarSansEnvoi";

let passed = 0; const fails: string[] = [];
function test(nom: string, f: () => void) {
  try { f(); passed++; console.log("  ✓ " + nom); } catch (e) { fails.push(nom); console.log("  ✗ " + nom + "\n    " + (e as Error).message); }
}
const landing = readFileSync("src/components/landing/landingI18n.ts", "utf8");
const aide = readFileSync("src/data/helpKb.ts", "utf8");
/** Le code sans ses commentaires : un motif trouvé dans un commentaire ne prouve rien. */
const nu = (f: string) => readFileSync(f, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");

// UNE SEULE FORMULE PAYANTE depuis le 25/12/2026 : la ligne « Premium » de chaque langue reprend le gratuit.
const lignesFormules = landing.split("\n").filter((l) => /features: \[/.test(l));
const PREMIUM = lignesFormules.filter((l) => /^\s*features: \["(Tout le gratuit|Everything in Free|Alles aus Gratis|Todo lo del plan Gratis|Tudo o que há no Grátis)"/.test(l));

test("Starter n'est plus vendu nulle part : ni carte, ni texte d'aide, ni écran", () => {
  assert.equal(lignesFormules.length, 10, "une formule gratuite et une payante, dans cinq langues");
  for (const f of ["src/components/landing/landingI18n.ts", "src/data/helpKb.ts", "src/data/helpProblemsI18n.ts", "src/lib/i18n/translations.ts", "src/lib/i18n/metaPubliques.ts",
    "src/components/cours/CoursChat.tsx", "src/components/trail/trailI18n.ts", "src/components/parcours/parcoursI18n.ts", "src/components/training/absencesI18n.ts",
    "src/app/pricing/page.tsx", "src/app/(accueil)/page.tsx", "src/lib/push/natifI18n.ts", "src/app/methode/methodeI18n.ts", "src/lib/coach/jourJI18n.ts", "src/components/layout/Sidebar.tsx"]) assert.doesNotMatch(nu(f), /\bstarter\b/i, `${f} propose encore Starter`);
  assert.doesNotMatch(nu("src/app/dashboard/plans/plansI18n.ts"), /Starter\b(?!:)/, "la page Plans propose encore Starter");
  for (const f of ["appli/store/fiche-app-store.md", "appli/store/fiche-google-play.md"]) assert.doesNotMatch(readFileSync(f, "utf8"), /starter/i, `${f} vend encore Starter`);
});
test("un compte qui porte encore Starter ne lit pas « Gratuit » dans ses réglages, et rien ne lui propose Starter", () => {
  const src = nu("src/components/profile/ProfileSettings.tsx");
  assert.match(src, /const formuleAffichee = etatFormule === "starter"\s*\? \{ name: "Starter", pitch: [^\n]*formuleEssentielle, features: \[cartePremium\.features\[0\], cartePremium\.features\[2\]\] \}\s*: etatFormule === "gratuit" \? cartesFormules\[0\]/);
  assert.equal((src.match(/starter/gi) ?? []).length, 2, "les réglages citent Starter ailleurs que pour un compte qui le porte");
  // La troisième ligne de la carte Premium est bien ce que Starter a : la montre et le GPX.
  for (const l of PREMIUM) assert.match(l.split('", "')[2], /GPX/, l.slice(0, 80));
});
test("Premium promet l'analyse de chaque course à pied, sans bouton, dans les 5 langues, et le code le fait vraiment", () => {
  assert.equal(PREMIUM.length, 5, "les cinq lignes Premium n'ont pas été trouvées");
  for (const l of PREMIUM) assert.match(l, /chaque course à pied, sans bouton à presser|every run, no button to press|jedes Laufs, ohne Knopfdruck|cada carrera a pie, sin pulsar ningún botón|cada corrida a pé, sem botão para carregar/, l.slice(0, 80));
  const composant = nu("src/components/activity/AnalyseCoach.tsx");
  assert.match(composant, /if \(!auto \|\| dejaDemande\.current\) return;/, "l'analyse ne part plus d'office à l'ouverture");
  assert.match(nu("src/app/dashboard/activite/page.tsx"), /<AnalyseCoach key=\{idSeance\} workoutId=\{idSeance\} auto=\{analyseAuto\}/);
  assert.match(nu("src/components/AutoSync.tsx"), /analyserDOffice\(data\.aAnalyser\);/, "la séance qui arrive n'est plus analysée sans geste");
  assert.match(nu("src/app/api/intervals/sync/route.ts"), /aAnalyser: analyseAutoPermise\(profile as ProfilAcces, user\.app_metadata\) \? aAnalyserDOffice\(inserees\) : \[\]/);
  assert.doesNotMatch(aide, /analyse d'une séance à la demande est complète/, "l'assistant dit encore « à la demande » au Premium");
});
test("l'analyse d'office : Premium avec ses deux accords seulement ; deux séances de course au plus", () => {
  const accords = { consentement_sante_le: "2026-12-01", consentement_version: VERSION_CONSENTEMENT_EXIGEE, consentement_ia_le: "2026-12-01" };
  const premium = { subscription_tier: "pro", created_at: "2025-01-01T00:00:00Z" };
  assert.equal(analyseAutoPermise(premium, accords), false, "textes IA en pause (02/01/2027) : aucune analyse d'office");
  _fixerPauseIA(false);
  assert.equal(analyseAutoPermise(premium, accords), true);
  assert.equal(analyseAutoPermise({ subscription_tier: "starter", created_at: "2025-01-01T00:00:00Z" }, accords), false, "Starter garde le bouton");
  assert.equal(analyseAutoPermise(premium, { ...accords, consentement_ia_le: undefined }), false, "sans accord IA, rien ne part chez Google");
  assert.equal(analyseAutoPermise(null, accords), false);
  const ids = aAnalyserDOffice([{ id: "a", sport: "run", date: "2026-12-19" }, { id: "b", sport: "ride", date: "2026-12-21" }, { id: "c", sport: "run", date: "2026-12-21" }, { id: "d", sport: null, date: "2026-12-20" }]);
  assert.deepEqual(ids, ["c", "d"]); assert.equal(ANALYSES_AUTO_MAX, 2);
});
test("le haut de l'accueil et son résumé Google ne prêtent pas le sommeil ni le cœur au gratuit", () => {
  // Le bouton juste dessous dit « Commencer gratuitement » : ce que seul Premium lit vient APRÈS son nom (25/12/2026).
  assert.ok(!peut("gratuit", "analyse_complete"), "prémisse : le gratuit lit désormais ces données");
  const CORPS = /VFC|HRV|sommeil|sleep|Schlaf|sueño|\bsono\b|cardiaque|heart|Puls\b|pulso|cardíaca|montre|watch|\bUhr\b|reloj|relógio/i;
  for (const [l, d] of Object.entries(LANDING)) {
    for (const [ou, texte] of [["accueil", d.hero.subtitle], ["accueil sur téléphone", d.hero.subtitleShort], ["résumé Google", META_PUBLIQUES.accueil[l as "fr"].description]] as const) {
      const avant = texte.split("Premium")[0];
      assert.doesNotMatch(avant, CORPS, `${l}, ${ou} : promis avant de nommer Premium`);
    }
    assert.match(d.hero.subtitle, /Premium/, `${l} : la phrase ne dit plus ce qu'apporte Premium`);
  }
});
test("l'aide ne promet plus le kiné IA, retiré (410)", () => {
  assert.doesNotMatch(aide, /kiné IA avec photo/i);
});
test("Polar ne reçoit pas la séance : dit sur la carte Premium et au-dessus du bouton, dans les 5 langues", () => {
  for (const [l, d] of Object.entries(LANDING)) {
    const envoi = d.pricing.plans.find((p) => p.cle === "premium")!.features.filter((f) => /Garmin, COROS/.test(f));
    assert.equal(envoi.length, 1, l);
    assert.match(envoi[0], /Huawei ?; (a )?Polar /, `${l} : la carte vend l'envoi sur la montre sans l'exception Polar`);
    assert.match(d.pricing.polar, /Polar/, l);
  }
  assert.equal(new Set(Object.values(LANDING).map((d) => d.pricing.polar)).size, Object.keys(LANDING).length, "une langue recopiée");
  const page = nu("src/app/pricing/page.tsx");
  const avis = page.indexOf("{P.polar}"), bouton = page.indexOf("souscrire(plan.cle");
  assert.ok(avis > 0 && avis < bouton, "l'avis Polar n'est plus avant le bouton d'achat");
  assert.match(page, /\{plan\.cle === "premium" && peutAcheter && polar && \(\s*<p [^>]*>\{P\.polar\}<\/p>/, "l'avis ne dépend plus de la montre ou de l'abonnement");
  assert.match(page, /const peutAcheter = essai\?\.connecte === true && essai\.abonnement === null;/);
  assert.match(page, /const lire = \(url: string\) => fetch\(url\)\.then\(\(r\) => \(r\.ok \? r\.json\(\) : null\)\)/, "les statuts ne sont plus lus");
  assert.match(page, /if \(!peutAcheter\) return;/, "un visiteur ou un abonné déclenche les lectures");
  assert.match(page, /\[lire\("\/api\/polar\/status"\), lire\("\/api\/watch\/status"\)\]\)\.then\(\(\[p, m\]\) => setPolar\(polarSansEnvoi\(p, m\)\)\);\s*\}, \[peutAcheter\]\);/, "l'avis n'est plus branché sur les deux statuts");
});
test("qui porte une Polar : liaison directe ou intervals.icu, jamais une autre montre ni une lecture ratée", () => {
  const lu = (appareil: string | null, source: string | null, pushReady = false) => ({ pushReady, lecture: { appareil, source } });
  assert.equal(polarSansEnvoi({ reliee: true }, { pushReady: false, lecture: null }), true);
  assert.equal(polarSansEnvoi({ reliee: true }, null), false, "statut de la montre en panne : peut-être une Garmin, on se tait");
  assert.equal(polarSansEnvoi({ reliee: false }, lu("Polar Vantage V3", "POLAR")), true);
  assert.equal(polarSansEnvoi(null, lu(null, "POLAR")), true);
  assert.equal(polarSansEnvoi(null, lu("Polar Pacer", null)), true);
  assert.equal(polarSansEnvoi({ reliee: true }, { pushReady: true, lecture: null }), false, "une Garmin reçoit déjà la séance");
  assert.equal(polarSansEnvoi({ reliee: false }, lu("Apple Watch Series 9", "HEALTHFIT")), false);
  assert.equal(polarSansEnvoi({ reliee: true, intervals: true }, lu("Garmin Forerunner 165", "GARMIN_CONNECT")), false, "ancienne liaison Polar, Garmin au poignet");
  assert.equal(polarSansEnvoi({ reliee: true, intervals: true }, lu("Apple Watch Series 9", null)), false, "ancienne liaison Polar, Apple Watch au poignet");
  assert.equal(polarSansEnvoi({ reliee: true, intervals: true }, lu("Polar Pacer", "POLAR")), true);
  assert.equal(polarSansEnvoi({ reliee: true, intervals: false }, { pushReady: false, direct: true, lecture: null }), false, "Garmin en direct sans accord d'envoi");
  assert.equal(polarSansEnvoi(null, null), false);
});

console.log(`\n${passed} test(s) passé(s), ${fails.length} échec(s)`);
if (fails.length) { for (const f of fails) console.log("  ✗ " + f); process.exit(1); }
