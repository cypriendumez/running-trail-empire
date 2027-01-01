/**
 * LES TEXTES RÉDIGÉS PAR IA SONT EN PAUSE (02/01/2027) : aucune donnée d'un coureur ne part chez Gemini, même avec
 * ses deux accords, et chaque écran dit « en pause » au lieu de proposer un bouton sans effet.
 *
 * Routes et composants EXÉCUTÉS : tout appel réseau est compté.
 *
 *   npx tsx tests/pause-ia.test.ts
 */
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { _fixerPauseIA, textesIAEnPause } from "../src/lib/ai/pauseIA";
import { aAccordIA, champsAccordIA, champsConsentement } from "../src/lib/auth/consentement";
import { accordIADuCompte, motifSansIA, refusSansAccordIA } from "../src/lib/ai/accordIA";
import { analyseAutoPermise } from "../src/lib/ai/analyseAuto";
import { ACCORD_IA } from "../src/components/auth/accordIAI18n";
import { NOTE_PAUSE_IA, NotePauseIA } from "../src/components/auth/NotePauseIA";

(globalThis as { React?: unknown }).React = React;
process.env.GEMINI_API_KEY = "cle-factice";
for (const k of ["NEXT_PUBLIC_SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY", "NEXT_PUBLIC_SUPABASE_ANON_KEY"]) delete process.env[k];
process.exitCode = 1; // remis à 0 par le résumé : un arrêt en route ne passe pas pour un succès

let passed = 0; const fails: string[] = [];
async function test(nom: string, fn: () => void | Promise<void>) {
  try { await fn(); passed++; console.log("  ✓ " + nom); }
  catch (e) { fails.push(nom); console.log("  ✗ " + nom + "\n      " + (e as Error).message); }
}
const code = (f: string) => readFileSync(f, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").split("\n").map((l) => l.replace(/(^|[^:])\/\/.*$/, "$1")).join("\n");
const LANGUES = ["fr", "en", "de", "es", "pt"] as const;
const OUI = { ...champsConsentement("ecran"), ...champsAccordIA(true) };

let meta: Record<string, unknown> = OUI, ecrits: unknown[] = [], auth = 0, appels: string[] = [];
const base = { auth: { getUser: async () => ({ data: { user: { id: "ada", email: "ada@exemple.test", app_metadata: meta } } }), admin: {
  getUserById: async () => { auth++; return { data: { user: { app_metadata: meta } }, error: null }; },
  updateUserById: async (_: string, c: unknown) => { ecrits.push(c); return { error: null }; },
} }, from: () => { const p: unknown = new Proxy({}, { get: (_, m) => m === "then" ? (f: (r: unknown) => unknown) => Promise.resolve({ data: null, error: null, count: 0 }).then(f) : () => p }); return p; } };
const poser = (module: string, exports: object) => { const c = require.resolve(module); require.cache[c] = { id: c, filename: c, loaded: true, exports } as never; };
poser("../src/lib/supabase/server", { createClient: async () => base });
poser("../src/lib/supabase/admin", { createAdminClient: () => base });
poser("next/navigation", { ...require("next/navigation"), useRouter: () => ({ refresh() {} }) });

void (async () => {
  const vrai = globalThis.fetch;
  globalThis.fetch = (async (u: unknown) => { appels.push(String(u)); return new Response("{}", { status: 500 }); }) as never;
  const poster = async (route: string, corps: object) => {
    const { POST } = require(`../src/app/api/${route}/route`) as { POST: (r: Request) => Promise<Response> };
    const r = await POST(new Request(`http://localhost/api/${route}`, { method: "POST", body: JSON.stringify(corps) }));
    return { statut: r.status, j: await r.json() as Record<string, unknown> };
  };

  console.log("\nLES PORTES");
  await test("la pause est active par défaut, et l'accord enregistré n'est pas touché", () => { assert.equal(textesIAEnPause(), true); assert.equal(aAccordIA(OUI), true); });
  await test("un coureur avec ses deux accords : chaque porte est fermée, sans lire Auth", async () => {
    const r = refusSansAccordIA(OUI)!; assert.equal(r.status, 403); assert.deepEqual(await r.json(), { ok: false, error: "accord_ia_requis", pause: true });
    assert.equal(await accordIADuCompte(base as never, "ada"), false); assert.equal(auth, 0);
    assert.equal(analyseAutoPermise({ subscription_tier: "pro", created_at: "2025-01-01T00:00:00Z" } as never, OUI), false);
    assert.match(motifSansIA(), /en pause/);
  });
  await test("sans accord santé, c'est toujours lui qui est demandé d'abord", async () => assert.equal(((await refusSansAccordIA({})!.json()) as { error: string }).error, "accord_sante_requis"));
  await test("pause levée : tout se rouvre comme avant", async () => {
    _fixerPauseIA(false);
    try { assert.equal(refusSansAccordIA(OUI), null); assert.equal(await accordIADuCompte(base as never, "ada"), true); assert.match(motifSansIA(), /n'a pas donné son accord/); }
    finally { _fixerPauseIA(true); }
  });
  await test("toute route ou tâche qui appelle Gemini pour un coureur passe par une de ces portes", () => {
    /** Sans donnée de coureur : factures de l'éditeur, lettre, sites des courses, liste des sous-traitants. La relecture est appelée derrière `accordIADuCompte`. */
    const HORS = ["src/app/api/admin/compta/lire/route.ts", "src/lib/newsletter/resume.ts", "src/lib/races/sitesOfficiels.ts", "src/lib/ai/relectureServeur.ts", "src/lib/ai/gemini.ts", "src/lib/brand/editeur.ts"];
    const fichiers = (readdirSync("src", { recursive: true }) as string[]).filter((f) => /\.tsx?$/.test(f)).map((f) => join("src", f));
    const vus = fichiers.filter((f) => !HORS.includes(f) && /generateContent\(|generativelanguage/.test(code(f)));
    assert.ok(vus.length >= 9, `seulement ${vus.length} appels trouvés`);
    for (const f of vus) assert.match(code(f), /refusSansAccordIA\(user\.app_metadata\)|await accordIADuCompte\(|if \(textesIAEnPause\(\)\)/, f);
    assert.match(code("src/lib/ai/autoCoach.ts"), /coachAvance && await accordIADuCompte\([^)]*\)\s*\? await relireSemaine\(/);
  });

  console.log("\nLES ROUTES");
  for (const route of ["ai/bilan", "ai/cours", "ai/session", "ai/ajustement"]) await test(`${route} : refus, aucun appel`, async () => {
    appels = []; const r = await poster(route, { message: "Comment courir en côte ?", question: "Comment courir en côte ?", lang: "fr" });
    assert.deepEqual([r.statut, r.j.error, r.j.pause, appels], [403, "accord_ia_requis", true, []]);
  });
  await test("la pause passe avant l'abonnement et le compteur du jour ; l'analyse déjà écrite reste lisible", () => {
    for (const f of ["src/app/api/ai/bilan/route.ts", "src/app/api/ai/cours/route.ts", "src/app/api/ai/session/route.ts", "src/app/api/ai/ajustement/route.ts", "src/lib/ai/analyserSeance.ts"]) {
      const c = code(f), p = c.search(/if \(pause\) return/), a = c.indexOf("await exigeAcces("); assert.ok(p > 0 && a > p, f);
    }
    assert.match(code("src/lib/ai/analyserSeance.ts"), /if \(pause\) return memo\?\.body && !memoCoupe \? resservir\(\) : pause;/);
  });
  await test("l'assistant répond par son aide dans les 5 langues, dit la pause et n'appelle personne", async () => {
    for (const lang of LANGUES) {
      appels = []; const r = await poster("ai/support", { message: "zzqx vbnm wkjh", lang });
      assert.equal(r.statut, 200); assert.match(String(r.j.reply), /en pause|paused|pausiert|en pausa|em pausa/, lang); assert.doesNotMatch(String(r.j.reply), /Paramètres|Settings|Einstellungen|Ajustes|Definições/); assert.deepEqual(appels, []);
    }
  });
  await test("pendant la pause : aucun nouvel oui, mais un retrait s'enregistre", async () => {
    ecrits = []; meta = champsConsentement("ecran"); const oui = await poster("auth/accord-ia", { accord: true });
    assert.deepEqual([oui.statut, oui.j.error, ecrits], [409, "ia_pause", []]);
    meta = OUI; const non = await poster("auth/accord-ia", { accord: false });
    assert.equal(non.statut, 200); assert.equal((ecrits as { app_metadata: { consentement_ia_le: unknown } }[])[0].app_metadata.consentement_ia_le, null);
  });
  globalThis.fetch = vrai;

  console.log("\nLES ÉCRANS");
  const { AccordIA } = require("../src/components/auth/AccordIA") as typeof import("../src/components/auth/AccordIA");
  const rendu = (p: Parameters<typeof AccordIA>[0]) => renderToStaticMarkup(React.createElement(AccordIA, p));
  await test("la pause remplace la question et le bouton d'activation ; le retrait reste dans Paramètres", () => {
    for (const lang of LANGUES) {
      assert.equal(rendu({ lang, etat: "inconnu", variante: "question" }), "");
      const d = rendu({ lang, etat: "inconnu", variante: "demande" }); assert.match(d, /role="status"/); assert.doesNotMatch(d, /<button/);
      const r = rendu({ lang, etat: "oui", variante: "reglage" }); assert.equal(r.match(/<button/g)?.length, 1); assert.ok(r.includes(ACCORD_IA[lang].retirer));
      assert.doesNotMatch(rendu({ lang, etat: "non", variante: "reglage" }), /<button/);
    }
  });
  const html = (C: unknown, props: object = {}) => renderToStaticMarkup(React.createElement(C as React.FC<object>, props));
  await test("compte Garmin ou Wahoo en direct : « pas disponible sur ton compte », jamais « en pause »", () => {
    for (const e of ["garmin", "wahoo"] as const) for (const variante of ["reglage", "demande"] as const) assert.ok(rendu({ lang: "fr", etat: e, variante }).includes(ACCORD_IA.fr[e].replace(/'/g, "&#x27;").slice(0, 40)), e);
  });
  await test("bilan, avis et chat disent la pause d'emblée : ni bouton sans effet, ni formule à acheter, même en compte gratuit", () => {
    const { BilanSemaine } = require("../src/components/dashboard/BilanSemaine"), { AvisCoach } = require("../src/components/training/AvisCoach"), { CoursChat } = require("../src/components/cours/CoursChat");
    const ecrans = [() => html(BilanSemaine, { ouvert: false }), () => html(BilanSemaine, { ouvert: true, etatIA: "inconnu" }), () => html(AvisCoach, { week: [], qBudget: 0, raisons: [] }), () => html(CoursChat)];
    for (const [i, e] of ecrans.entries()) { const h = e(); assert.match(h, /en pause pour le moment/, String(i)); assert.doesNotMatch(h, /<button|<input|\/pricing/, String(i)); }
    assert.match(html(BilanSemaine, { ouvert: false, etatIA: "garmin" }), /Garmin/);
    _fixerPauseIA(false);
    try { assert.match(ecrans[0](), /\/pricing/); for (const e of ecrans.slice(1)) { const h = e(); assert.match(h, /<button/); assert.doesNotMatch(h, /en pause/); } } finally { _fixerPauseIA(true); }
  });
  await test("l'aide n'annonce plus une IA ni la lecture du compte ; l'e-mail et l'encart ne vendent pas un texte à l'arrêt", () => {
    const { EN_PAUSE } = require("../src/components/support/supportPause") as { EN_PAUSE: Record<string, Record<string, string>> };
    for (const lang of LANGUES) { assert.deepEqual(Object.keys(EN_PAUSE[lang]), ["sub", "seed", "avis"]); assert.doesNotMatch(Object.values(EN_PAUSE[lang]).join(" "), /Gemini|Google/); assert.doesNotMatch(EN_PAUSE[lang].seed + EN_PAUSE[lang].sub, /\b(IA|AI|KI)\b|compte|account|Konto|cuenta|conta\b/); }
    assert.match(code("src/components/support/SupportBubble.tsx"), /const t = \(k: string\) => \(textesIAEnPause\(\) \? \(EN_PAUSE\[lang\]/);
    const mail = code("src/lib/notify/planSemaine.ts"); assert.match(mail, /else if \(!textesIAEnPause\(\)\) lignes\.push\(`\$\{t\.bilanLire\}/); assert.match(mail, /: textesIAEnPause\(\) \? "" : `<div[^\n]*t\.bilanLire/);
    assert.match(code("src/components/layout/Sidebar.tsx"), /\{textesIAEnPause\(\) \? PREMIUM_SANS_IA\[lang\]/);
  });
  await test("page Cours : aucun bouton n'envoie une question au chat en pause ; l'onglet Abonnement dit la pause", () => {
    const { AskCoachButton } = require("../src/components/cours/AskCoachButton"), b = () => html(AskCoachButton, { question: "q", label: "Approfondir" });
    assert.equal(b(), ""); _fixerPauseIA(false); try { assert.match(b(), /<button/); } finally { _fixerPauseIA(true); }
    assert.match(code("src/components/cours/CoursQuiz.tsx"), /picked !== q\.answer && !textesIAEnPause\(\) && \(\s*<button onClick=\{\(\) => askCoach\(q\)\}/);
    const qui = (readdirSync("src", { recursive: true }) as string[]).filter((f) => /\.tsx?$/.test(f) && /CustomEvent\("cours:ask"/.test(code(join("src", f)))).sort();
    assert.deepEqual(qui, ["components/cours/AskCoachButton.tsx", "components/cours/CoursQuiz.tsx"], "un nouveau bouton questionne le chat : le couper aussi pendant la pause");
    assert.match(code("src/components/profile/ProfileSettings.tsx"), /<\/ul>\s*<NotePauseIA lang=\{lang as Lang\}/);
  });
  await test("une séance déjà analysée se relit sans clic ni « Passer à Premium » ; l'accueil ne propose pas d'analyser", () => {
    assert.match(code("src/app/dashboard/activite/page.tsx"), /if \(textesIAEnPause\(\)\) analyseAuto = true;/);
    assert.match(code("src/components/activity/AnalyseCoach.tsx"), /\{!complete && !textesIAEnPause\(\) && \(/);
    const b = code("src/components/dashboard/BentoDashboard.tsx"); assert.match(b, /textesIAEnPause\(\) \? NOTE_PAUSE_IA\[lang\][^}]*: al\.pasEncore/); assert.match(b, /\(analyse\.texte \|\| !textesIAEnPause\(\)\) && <Link/);
  });
  await test("les pages qui promettent l'IA disent la pause, et la note disparaît avec elle", () => {
    for (const lang of LANGUES) assert.ok(renderToStaticMarkup(React.createElement(NotePauseIA, { lang })).includes(NOTE_PAUSE_IA[lang].slice(0, 20)));
    _fixerPauseIA(false); try { assert.equal(renderToStaticMarkup(React.createElement(NotePauseIA, { lang: "fr" })), ""); } finally { _fixerPauseIA(true); }
    assert.equal(code("src/app/(accueil)/page.tsx").match(/<NotePauseIA lang=\{lang\}/g)?.length, 2); assert.match(code("src/app/pricing/page.tsx"), /<NotePauseIA lang=\{lang\}/); assert.match(code("src/app/methode/page.tsx"), /<NotePauseIA lang=\{lang\}/);
    assert.match(code("src/app/dashboard/page.tsx"), /etatIA === "inconnu" && !textesIAEnPause\(\) &&/);
  });

  console.log(`\n${passed} test(s) passé(s), ${fails.length} échec(s)`);
  if (fails.length) { for (const f of fails) console.log("  ✗ " + f); process.exit(1); }
  process.exitCode = 0;
})();
