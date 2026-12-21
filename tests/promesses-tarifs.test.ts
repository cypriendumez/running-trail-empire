// La page tarifs ne promet que ce que le code fait (20/12/2026).
// « Analyse IA de chaque séance » (Starter, Premium) : l'analyse ne part que sur un bouton, avec l'accord IA,
// et compte dans le quota du jour. Starter la demande d'un bouton ; Premium la reçoit d'office depuis le 21/12/2026 (lib/ai/analyseAuto).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { analyseAutoPermise, aAnalyserDOffice, ANALYSES_AUTO_MAX } from "../src/lib/ai/analyseAuto";
import { VERSION_CONSENTEMENT_EXIGEE } from "../src/lib/auth/consentement";

let passed = 0; const fails: string[] = [];
function test(nom: string, f: () => void) {
  try { f(); passed++; console.log("  ✓ " + nom); } catch (e) { fails.push(nom); console.log("  ✗ " + nom + "\n    " + (e as Error).message); }
}
const landing = readFileSync("src/components/landing/landingI18n.ts", "utf8");
const aide = readFileSync("src/data/helpKb.ts", "utf8");
/** Le code sans ses commentaires : un motif trouvé dans un commentaire ne prouve rien. */
const nu = (f: string) => readFileSync(f, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");

// Les cinq lignes « Starter » puis « Premium » de chaque langue (une ligne `features` par formule).
const lignesFormules = landing.split("\n").filter((l) => /features: \[/.test(l));
const STARTER = lignesFormules.filter((l) => /^\s*features: \["(Tout le gratuit|Everything in Free|Alles aus Gratis|Todo lo gratuito|Tudo o gratuito)"/.test(l));
const PREMIUM = lignesFormules.filter((l) => /^\s*features: \["(Tout le Starter|Everything in Starter|Alles aus Starter|Todo lo de Starter|Tudo o do Starter)"/.test(l));

test("Starter ne promet pas l'analyse de CHAQUE séance (elle part d'un bouton chez lui)", () => {
  assert.equal(STARTER.length, 5, "les cinq lignes Starter n'ont pas été trouvées");
  for (const l of STARTER) assert.doesNotMatch(l, /chaque séance|every session|jeder Einheit|cada sesi[óo]n|cada treino/i, l.slice(0, 80));
});
test("Premium promet « chaque séance, sans bouton » dans les 5 langues, et le code le fait vraiment", () => {
  assert.equal(PREMIUM.length, 5, "les cinq lignes Premium n'ont pas été trouvées");
  for (const l of PREMIUM) assert.match(l, /chaque séance, sans bouton à presser|every session, no button to press|jeder Einheit, ohne Knopfdruck|cada sesión, sin pulsar ningún botón|cada treino, sem botão para carregar/, l.slice(0, 80));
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
  assert.equal(analyseAutoPermise(premium, accords), true);
  assert.equal(analyseAutoPermise({ subscription_tier: "starter", created_at: "2025-01-01T00:00:00Z" }, accords), false, "Starter garde le bouton");
  assert.equal(analyseAutoPermise(premium, { ...accords, consentement_ia_le: undefined }), false, "sans accord IA, rien ne part chez Google");
  assert.equal(analyseAutoPermise(null, accords), false);
  const ids = aAnalyserDOffice([{ id: "a", sport: "run", date: "2026-12-19" }, { id: "b", sport: "ride", date: "2026-12-21" }, { id: "c", sport: "run", date: "2026-12-21" }, { id: "d", sport: null, date: "2026-12-20" }]);
  assert.deepEqual(ids, ["c", "d"]); assert.equal(ANALYSES_AUTO_MAX, 2);
});
test("l'aide ne promet plus le kiné IA, retiré (410)", () => {
  assert.doesNotMatch(aide, /kiné IA avec photo/i);
});

console.log(`\n${passed} test(s) passé(s), ${fails.length} échec(s)`);
if (fails.length) { for (const f of fails) console.log("  ✗ " + f); process.exit(1); }
