/**
 * L'INTERFACE ET SES TRADUCTIONS AVANT L'APP STORE (audit du 17/12/2026).
 *
 * Chaque test fige un défaut relevé à l'écran : une phrase française dans un tableau de bord
 * anglais, « Semi » dans les cinq langues, une séance d'IA écrite en français pour un coureur
 * anglophone, un réglage qui promet plus qu'il ne fait, des nombres au point anglais, des
 * mesures inventées (« 0 km ») pour un compte sans montre, des petits gris illisibles…
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { T, type Lang } from "../src/lib/i18n/translations";
import { loadRisk, racePredictions } from "../src/lib/running/fitness";
import { nomDistance } from "../src/lib/dashboard/records";
import { inviteSeanceDuJour } from "../src/lib/ai/missionSeance";
import { fingerprint, type SessionSignals } from "../src/lib/ai/sessionCache";

let passed = 0; const fails: string[] = [];
function test(nom: string, fn: () => void) {
  try { fn(); passed++; console.log("  ✓ " + nom); }
  catch (e) { fails.push(`${nom} — ${(e as Error).message}`); console.log("  ✗ " + nom + "\n      " + (e as Error).message); }
}
/** Le source sans ses commentaires — sans couper les `://` des adresses. */
const codeNu = (p: string) => readFileSync(p, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/\{\/\*[\s\S]*?\*\/\}/g, "")
  .split("\n").map((l) => l.replace(/(^|[^:])\/\/.*$/, "$1")).join("\n");
const LANGS: Lang[] = ["fr", "en", "de", "es", "pt"];
const BENTO = codeNu("src/components/dashboard/BentoDashboard.tsx");
const PROFIL = codeNu("src/components/profile/ProfileSettings.tsx");
const CAL = codeNu("src/components/training/CalendarView.tsx");

console.log("\nDÉCHARGE : LA CAUSE DANS LA LANGUE DU COUREUR");

// 28 jours : une base régulière (un jour sur deux, 30 de charge), puis une semaine à 100 par jour.
const AUJ = "2026-12-17";
const jour = (n: number) => { const d = new Date(`${AUJ}T12:00:00Z`); d.setUTCDate(d.getUTCDate() - n); return d.toISOString().slice(0, 10); };
const surcharge = [
  ...Array.from({ length: 7 }, (_, i) => ({ date: jour(i), type: "Run", tss: 100 })),
  ...Array.from({ length: 10 }, (_, i) => ({ date: jour(8 + 2 * i), type: "Run", tss: 30 })),
];

test("loadRisk rend une cause et un pourcentage, et garde sa phrase française", () => {
  const r = loadRisk(surcharge, AUJ);
  assert.equal(r.deload, true, "le jeu d'essai ne déclenche plus la décharge");
  assert.equal(r.cause, "charge");
  assert.equal(r.hausse, Math.round((r.acwr - 1) * 100));
  assert.equal(r.reason, `charge aiguë +${r.hausse} % vs ta moyenne (risque blessure)`, "la phrase française a changé");
  assert.equal(loadRisk([], AUJ).cause, null);
});

test("le bandeau compose la cause avec des clés traduites, jamais `reason`", () => {
  assert.doesNotMatch(BENTO, /loadRisk\.reason/, "le bandeau affiche de nouveau la phrase française de loadRisk");
  assert.match(BENTO, /t\(`dash\.deload\.why\.\$\{loadRisk\.cause\}`, \{ pct: pourcent\(loadRisk\.hausse \?\? 0, lang\) \}\)/);
  for (const l of LANGS) for (const c of ["charge", "monotonie", "hausse"]) {
    assert.ok(T[l][`dash.deload.why.${c}`], `${l} : dash.deload.why.${c} manque`);
  }
  assert.match(T.fr["dash.deload.why.charge"], /\{pct\}/);
  for (const l of ["en", "de", "es", "pt"] as const) assert.doesNotMatch(T[l]["dash.deload.why.charge"], /aiguë|moyenne/, `${l} : la cause est en français`);
});

test("« Déload recommandé » devient « Semaine de décharge recommandée »", () => {
  assert.equal(T.fr["dash.deload.title"], "Semaine de décharge recommandée");
});

console.log("\nPRÉDICTIONS : « SEMI » ET « MARATHON » TRADUITS");

test("chaque prédiction porte sa clé de distance, et son nom suit la langue", () => {
  assert.deepEqual(racePredictions(15).map((p) => p.cle), ["5k", "10k", "semi", "marathon"]);
  assert.equal(nomDistance("semi", "en"), "Half");
  assert.equal(nomDistance("semi", "de"), "Halbmarathon");
  assert.equal(nomDistance("marathon", "es"), "Maratón");
  assert.equal(nomDistance("semi", "xx"), "Semi", "langue inconnue : le français");
});

test("la carte VMA et l'onglet Performances n'affichent plus le libellé français", () => {
  assert.match(BENTO, /\{nomDistance\(p\.cle, lang\)\}/, "la carte VMA affiche de nouveau p.label");
  assert.match(PROFIL, /\{nomDistance\(p\.cle, lang\)\}/, "les cartes de prédiction affichent de nouveau p.label");
  assert.doesNotMatch(PROFIL, /label: "Semi"|label: "Marathon"/, "la légende du graphe est de nouveau en français");
});

console.log("\nSÉANCE DE REPLI PAR L'IA : LANGUE ET JOUR DU COUREUR");

test("l'invite demande la langue du compte, et reste mot pour mot en français", () => {
  const ctx = { text: "Dossier", cadreSante: null };
  assert.equal(inviteSeanceDuJour(ctx, "lundi", "fr"), inviteSeanceDuJour(ctx, "lundi"), "l'invite française a changé");
  assert.doesNotMatch(inviteSeanceDuJour(ctx, "lundi", "fr"), /LANGUE :/);
  assert.match(inviteSeanceDuJour(ctx, "lundi", "en"), /LANGUE : écris "title", "subtitle", "tags" et "why" en anglais/);
  assert.match(inviteSeanceDuJour({ text: "D", cadreSante: { niveau: "sansIntensite" } as never }, "lundi", "de"), /en allemand/, "sous cadre de santé, la langue est oubliée");
});

test("la langue entre dans l'empreinte du cache", () => {
  const base: SessionSignals = { day: AUJ, lastWorkoutDate: null, workoutCount: 0, lastHrvDate: null, lastHrvMs: null, lastSleepDate: null, lastSleepScore: null, objective: null, baselineTestedAt: null, profile: null };
  assert.notEqual(fingerprint({ ...base, lang: "fr" }), fingerprint({ ...base, lang: "en" }), "une séance française resservie à un compte passé en anglais");
});

test("la route lit la langue du compte et le jour civil du coureur", () => {
  const r = codeNu("src/app/api/ai/session/route.ts");
  assert.match(r, /const \{ lang, profilLu \} = await langueDuCompte\(supabase, user\.id\);/);
  assert.match(r, /const day = aujourdhui\(fuseauOuDefaut\(decodeURIComponent\(\(await cookies\(\)\)\.get\("pacevo_tz"\)/, "le jour revient à l'horloge UTC du serveur");
  assert.doesNotMatch(r, /toLocaleDateString\("fr-FR"/, "le nom du jour se lit de nouveau sur l'horloge du serveur");
  assert.match(r, /inviteSeanceDuJour\(ctx, jour, lang\)/, "la langue n'est plus passée à l'invite");
  assert.match(r, /\blang,\s*\};/, "la langue n'entre plus dans les signaux de l'empreinte");
});

console.log("\nRÉGLAGES ET TEXTES");

test("le réglage des unités ne promet plus « toute l'app »", () => {
  const promesse: Record<Lang, RegExp> = { fr: /toute l'app/, en: /across the app/, de: /ganzen App/, es: /toda la app/, pt: /toda a app/ };
  for (const l of LANGS) {
    assert.doesNotMatch(T[l]["set.units.desc"], promesse[l], `${l} : le réglage promet de nouveau toute l'app`);
  }
  assert.match(T.fr["set.units.desc"], /calendrier et des courses/);
});

test("le plan déterministe n'est plus présenté comme un « coach IA »", () => {
  const hints = [...PROFIL.matchAll(/"f\.expHint": "([^"]*)"/g)].map((m) => m[1]);
  assert.equal(hints.length, 5, "f.expHint introuvable dans les 5 langues");
  for (const h of hints) assert.doesNotMatch(h, /\bIA\b|\bAI\b|KI-/, `« IA » dans f.expHint : ${h}`);
});

test("aucun interrupteur « Conseils du coach » : la préférence coachTips ne commandait rien", () => {
  // Défaut du 17/12/2026 : l'interrupteur s'enregistrait mais aucun code ne lisait coachTips.
  const reglages = codeNu("src/components/settings/SettingsView.tsx");
  assert.ok(/<ToggleRow\b/.test(reglages), "plus aucun ToggleRow : le test ne vise plus le bon écran");
  assert.doesNotMatch(reglages, /coachTips/, "l'écran des réglages manipule de nouveau coachTips");
  assert.doesNotMatch(reglages, /"np\.coachD?"/, "la clé np.coach / np.coachD est revenue dans les réglages");
});

test("« passe sur un chiffre » devient « touche un chiffre pour voir son sens »", () => {
  assert.equal(T.fr["fb.rpeHint"], "touche un chiffre pour voir son sens");
  for (const l of LANGS) assert.doesNotMatch(T[l]["fb.rpeHint"], /passe sur|hover|fahre über|pasa por|passa por/, `${l} : le survol revient (aucun survol au doigt)`);
});

test("allemand : « Meinen Plan ansehen » et « Einheitsdetails »", () => {
  assert.match(BENTO, /plan: "Meinen Plan ansehen"/);
  assert.match(BENTO, /details: "Einheitsdetails"/);
  assert.doesNotMatch(BENTO, /Mein Plan ansehen|Einheit-Details/);
});

test("les flèches du calendrier ont un nom traduit", () => {
  assert.doesNotMatch(CAL, /aria-label="(prev|next)"/, "les flèches s'annoncent « prev » / « next » au lecteur d'écran");
  for (const l of LANGS) assert.ok(T[l]["cal.prevPeriod"] && T[l]["cal.nextPeriod"], `${l} : cal.prevPeriod / cal.nextPeriod manquent`);
});

test("l'e-mail d'exemple suit la langue, au tutoiement", () => {
  const inscription = codeNu("src/app/(auth)/signup/page.tsx");
  assert.doesNotMatch(inscription, /marie@exemple\.com/, "l'adresse d'exemple française est de nouveau en dur");
  assert.match(inscription, /placeholder=\{t\("auth\.emailPh"\)\}/);
  assert.equal(T.fr["auth.emailPh"], "toi@exemple.com");
});

console.log("\nNOMBRES, DATES ET MESURES ABSENTES");

test("Enregistrer et les parcours écrivent les distances selon la langue", () => {
  assert.doesNotMatch(codeNu("src/components/ghost-runner/GhostRunner.tsx"), /currentKm\.toFixed/, "la distance en direct s'écrit de nouveau au point anglais");
  assert.doesNotMatch(codeNu("src/components/parcours/ParcoursBrowser.tsx"), /distance_km\.toFixed\(1\)\} km/, "« 12.3 km » est revenu");
});

test("un compte sans séance ne voit pas « 0 km » donné pour une mesure", () => {
  assert.match(BENTO, /\{!noData && \(\s*<span[^>]*>\s*<Activity[^>]*\/> \{nf\(weeklyKm, 0\)\} km · \{hl\.sept\}/, "la pastille « 0 km · 7 j » s'affiche sans aucune séance");
  assert.match(BENTO, /\{noData \? "—" : nf\(weeklyKm\)\}/, "la carte Volume affiche « 0,0 km » sans aucune séance");
});

test("les dates civiles passent par formatDateCivile", () => {
  assert.doesNotMatch(codeNu("src/components/segments/SurvolChoix.tsx"), /new Date\(s\.date\)/);
  assert.doesNotMatch(CAL, /new Date\(s\.date\)/);
});

console.log("\nLISIBILITÉ ET PETITS ÉCRANS");

test("aucun petit texte gris clair (zinc-400 en 11 px ou xs) sur le tableau de bord ni le ressenti", () => {
  for (const f of ["src/components/dashboard/BentoDashboard.tsx", "src/components/dashboard/SessionFeedback.tsx"]) {
    const src = codeNu(f);
    const coupables = [...src.matchAll(/className=("[^"]*"|\{`[^`]*`\})/g)].map((m) => m[0])
      .filter((c) => /(?<![\w:-])text-zinc-400(?![\w/-])/.test(c) && /(?<![\w-])(text-xs|text-\[11px\])(?![\w-])/.test(c))
      .filter((c) => !(/(?<![\w:-])h-\d/.test(c) && /(?<![\w:-])w-\d/.test(c))); // les icônes
    assert.deepEqual(coupables, [], `${f} : contraste 2,56:1`);
  }
});

test("le Trail Builder ne serre pas cinq activités sur 375 px", () => {
  assert.doesNotMatch(codeNu("src/components/trail/TrailBuilder.tsx"), /grid grid-cols-5 gap-1\.5(?! sm:)/);
  assert.match(codeNu("src/components/trail/TrailBuilder.tsx"), /grid grid-cols-3 gap-1\.5 sm:grid-cols-5/);
});

test("aucun pourcentage écrit à la main sur le tableau de bord ni la page séance (relecture @Maestro, 17/12/2026)", () => {
  // « 63 % » dans les barres et « 63% » sous Point fort, dans la même carte : tout passe par pourcent().
  const bento = readFileSync("src/components/dashboard/BentoDashboard.tsx", "utf8");
  assert.doesNotMatch(bento, /\}%</, "un pourcentage colle encore « % » à la main dans BentoDashboard");
  const detail = readFileSync("src/components/admin/SessionDetail.tsx", "utf8");
  assert.doesNotMatch(detail, /\} %\)/, "la légende des zones écrit « 42 % » en anglais");
});

console.log(`\n${passed} test(s) passé(s), ${fails.length} échec(s)`);
if (fails.length) { for (const f of fails) console.log("  ✗ " + f); process.exit(1); }
