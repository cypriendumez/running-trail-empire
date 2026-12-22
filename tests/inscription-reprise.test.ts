/**
 * LE QUESTIONNAIRE SE REPREND, ET LE COMPTE SE CRÉE AVEC UN SEUL CHAMP DE MOT DE PASSE (22/12/2026).
 *
 * Cyprien : « faciliter l'inscription ». Les réponses ne vivaient qu'en mémoire jusqu'à
 * « Terminer » : une page rechargée, et tout était à refaire.
 *
 *   npx tsx tests/inscription-reprise.test.ts
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { COLONNES_REPRISE, brouillon, reprendre, type Reponses } from "../src/lib/onboarding/reprise";
import { AUTH } from "../src/components/auth/authI18n";

let passed = 0; const fails: string[] = [];
function test(nom: string, fn: () => void) {
  try { fn(); passed++; console.log(`  OK ${nom}`); }
  catch (e) { fails.push(`${nom} — ${(e as Error).message}`); console.log(`  ✗ ${nom}`); }
}
const code = (f: string) => readFileSync(f, "utf8").replace(/\/\*[\s\S]*?\*\//g, "")
  .split("\n").map((l) => l.replace(/(^|[^:])\/\/.*$/, "$1")).join("\n");

/** Un profil neuf, avec les défauts réels de la base (lus le 22/12/2026). */
const NEUF = { onboarding_completed: false, age: null, height_cm: null, weight_kg: null, gender: null,
  running_years: null, peut_courir_30min: null, main_terrains: [], elevation_pref: null, health_conditions: [], injury_zones: [],
  health_notes: null, health_declared: false, days_per_week: null, available_days: [] };
const R: Reponses = { age: "34", height_cm: "175", weight_kg: "68.5", gender: "female",
  running_years: 0, peut_courir_30min: "non", main_terrains: ["trail", "route"], elevation_pref: "aime",
  health_conditions: ["asthme"], injury_zones: [], health_notes: "  genou  ", days_per_week: 3, available_days: [1, 3, 0] };

console.log("\nREPRENDRE");

test("première visite, ou questionnaire déjà fini : rien à reprendre", () => {
  assert.equal(reprendre(null), null);
  assert.equal(reprendre(NEUF), null);
  assert.equal(reprendre({ ...NEUF, ...brouillon("profile", R), onboarding_completed: true }), null);
});

test("chaque étape enregistrée se retrouve à l'identique, et on reprend à la suivante", () => {
  const apres1 = { ...NEUF, ...brouillon("profile", R) };
  const r1 = reprendre(apres1)!;
  assert.equal(r1.etape, "training");
  assert.deepEqual([r1.reponses.age, r1.reponses.height_cm, r1.reponses.weight_kg, r1.reponses.gender], ["34", "175", "68.5", "female"]);
  assert.deepEqual(r1.reponses.available_days, [0, 1, 2, 3, 4, 5, 6], "le défaut vide de la base décocherait tous les jours");
  const apres2 = { ...apres1, ...brouillon("training", R) };
  const r2 = reprendre(apres2)!;
  assert.equal(r2.etape, "health");
  const r3 = reprendre({ ...apres2, ...brouillon("health", R) })!;
  assert.deepEqual(r3.reponses, { ...R, health_notes: "genou" });
  assert.equal(r3.etape, "health", "le questionnaire d'aptitude, jamais repris, serait sauté");
  assert.equal(r3.rienASignaler, false);
});

test("une réponse absente reste vide : rien n'est inventé", () => {
  const r = reprendre({ ...NEUF, age: 40 })!;
  assert.equal(r.etape, "profile");
  assert.deepEqual([r.reponses.gender, r.reponses.height_cm, r.reponses.running_years, r.reponses.days_per_week, r.reponses.peut_courir_30min, r.reponses.elevation_pref], ["", "", null, null, "", ""]);
  assert.equal(r.rienASignaler, false, "« rien à signaler » coché sans avoir été dit");
});

test("« rien à signaler » n'est repris que s'il a été dit", () => {
  const sain = { ...R, health_conditions: [], injury_zones: [] };
  assert.equal(reprendre({ ...NEUF, ...brouillon("profile", R), ...brouillon("health", sain) })!.rienASignaler, true);
});

test("débutant sans réponse aux 30 minutes : on reste à l'Entraînement ; au-delà d'un an, l'ancienne réponse s'efface", () => {
  const base = { ...NEUF, ...brouillon("profile", R) };
  assert.equal(reprendre({ ...base, ...brouillon("training", { ...R, peut_courir_30min: "" }) })!.etape, "training");
  assert.equal(brouillon("training", R).peut_courir_30min, false);
  assert.equal(brouillon("training", { ...R, running_years: 4 }).peut_courir_30min, null);
});

console.log("\nCE QUI NE DOIT JAMAIS ARRIVER");

test("un brouillon n'ouvre jamais l'application, et ne touche que des colonnes relues", () => {
  const lues = new Set(COLONNES_REPRISE.split(","));
  for (const e of ["profile", "training", "health"] as const) {
    for (const c of Object.keys(brouillon(e, R))) {
      assert.notEqual(c, "onboarding_completed");
      assert.ok(lues.has(c) || c === "main_terrain" || c === "peut_courir_30min", `${c} est écrit mais jamais relu`);
    }
  }
  assert.ok(!/\*|intervals|api_key/.test(COLONNES_REPRISE), "la clé de la montre partirait dans le navigateur");
});

test("aucune réponse de santé dans le stockage du navigateur", () => {
  for (const f of ["src/app/onboarding/page.tsx", "src/lib/onboarding/reprise.ts"]) assert.ok(!/localStorage|sessionStorage|document\.cookie/.test(code(f)), f);
});

test("la page enregistre à chaque étape ; « Terminer » attend le brouillon en cours", () => {
  const src = code("src/app/onboarding/page.tsx");
  assert.ok(/if \(step === "profile" \|\| step === "training" \|\| step === "health"\) enregistrerEtape\(step\);\s*setRepris\(false\);\s*next\(\);/.test(src), "« Continuer » n'enregistre plus");
  assert.ok(/if \(!brouillonPermis\.current\) return;\s*const \{ peut_courir_30min, \.\.\.champs \} = brouillon\(/.test(src)
    && /brouillonPermis = useRef\(false\)/.test(src) && /brouillonPermis\.current = !termine && \(!r \|\| !fini\);/.test(src), "rouvrir le questionnaire changerait un profil déjà terminé");
  assert.ok(/else if \(profile\.running_years\) \{\s*const \{ error: e30 \} = await supabase\.from\("profiles"\)\.update\(\{ peut_courir_30min: null \}\)/.test(src), "un ancien « pas encore » resterait à un coureur expérimenté");
  assert.ok(/update\(\{ peut_courir_30min \} as never\)/.test(src) && /lire\("peut_courir_30min"\)/.test(src), "une colonne ajoutée à la main emporterait tout le brouillon");
  const fin = src.slice(src.indexOf("async function handleFinish"));
  const iAttente = fin.indexOf("await brouillonEnCours.current;"), iEcriture = fin.indexOf(".update(");
  assert.ok(iAttente > 0 && iAttente < iEcriture, "un brouillon en retard pourrait écraser les réponses finales");
  assert.ok(/if \(!r \|\| fini\) return;\s*setProfile\(r\.reponses\)/.test(src), "une lecture tardive écraserait la saisie");
});

test("l'écran de fin n'annonce un plan que s'il a été calculé (23/12/2026)", () => {
  const src = code("src/app/onboarding/page.tsx");
  assert.ok(/const planPret = await fetch\("\/api\/coach\/generate", \{ method: "POST" \}\)\s*\.then\(async \(r\) => r\.ok && \(\(await r\.json\(\)\) as \{ ok\?: boolean \}\)\.ok === true\)\s*\.catch\(\(\) => false\);\s*setPlanEnAttente\(!planPret\);/.test(src), "un échec du calcul repasse en silence");
  assert.ok(/<h1[^>]*>\{tr\(planEnAttente \? "planAttenteTitre" : "doneTitle2"\)\}/.test(src) && /<p[^>]*>\{tr\(planEnAttente \? "planAttente" : "doneSub2"\)\}/.test(src), "l'écran promet un plan absent");
});

test("aucune promesse fausse : sommeil lu pour tous, volume jamais réduit, vélo « même volume » (23/12/2026)", () => {
  const i18n = code("src/app/onboarding/onboardingI18n.ts"), profil = code("src/components/profile/ProfileSettings.tsx");
  const d4 = [...i18n.matchAll(/ d4: "([^"]*)"/g)].map((m) => m[1]);
  const vol = [...profil.matchAll(/"f\.volHint": "([^"]*)"/g)].map((m) => m[1]), velo = [...profil.matchAll(/"f\.longHint": "([^"]*)"/g)].map((m) => m[1]);
  assert.deepEqual([d4.length, vol.length, velo.length], [5, 5, 5]);
  for (const x of d4) assert.ok(!/sommeil|sleep|schlaf|sueño|sono/i.test(x), `le plan gratuit ne lit pas le sommeil : ${x}`);
  for (const x of vol) assert.ok(!/jamais|never|nie |nunca/i.test(x), `une semaine allégée fait courir moins : ${x}`);
  for (const x of velo) assert.ok(!/même volume|same aerobic|gleiches aerobes|mismo volumen|mesmo volume/i.test(x), x);
});

console.log("\nLE COMPTE : UN SEUL MOT DE PASSE, QU'ON PEUT RELIRE");

test("plus de confirmation ; un bouton affiche ou masque, nommé dans les 5 langues", () => {
  const src = code("src/app/(auth)/signup/page.tsx");
  assert.ok(!/confirmPassword|pwMismatch/.test(src), "la confirmation du mot de passe est revenue");
  assert.ok(/type=\{mdpVisible \? "text" : "password"\}/.test(src) && /setMdpVisible\] = useState\(false\);/.test(src), "le mot de passe s'affiche d'office");
  assert.ok(/<button type="button" onClick=\{\(\) => setMdpVisible\(\(v\) => !v\)\}[^>]*aria-label=\{mdpVisible \? L\.hidePw : L\.showPw\}/.test(src), "le bouton n'est plus nommé, ou enverrait le formulaire");
  for (const l of ["fr", "en", "de", "es", "pt"] as const) assert.ok(AUTH[l].signup.showPw.length > 5 && AUTH[l].signup.hidePw !== AUTH[l].signup.showPw, l);
});

console.log(`\n${passed} test(s) passé(s), ${fails.length} échec(s)`);
if (fails.length) { for (const f of fails) console.log("  ✗ " + f); process.exit(1); }
