/**
 * NI CHRONO NI ALLURE, SUR AUCUNE PAGE, TANT QUE L'AVIS D'UN MÉDECIN EST ATTENDU (24/12/2026).
 *
 * Suite de tests/avis-medical-chrono (tableau de bord, fiches) : la nutrition de course, le Profil, Enregistrer et son
 * envoi à la montre, les Plans, le bilan de la semaine et son e-mail donnaient encore un chrono ou une allure. Le plus
 * grave : `/api/watch/push` posait une allure cible sur la montre d'un coureur à qui le coach ne donne plus de séance.
 * Les écrans, la route et le calcul du bilan sont EXÉCUTÉS ici, avec une base et un intervals.icu factices.
 *
 *   npx tsx tests/avis-medical-pages.test.ts
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createElement as h, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime";
import { NutritionCourse } from "../src/components/health/NutritionCourse";
import { ProfileSettings } from "../src/components/profile/ProfileSettings";
import { GhostRunner } from "../src/components/ghost-runner/GhostRunner";
import { GX } from "../src/components/ghost-runner/ghostI18n";
import { DemarrerPlan } from "../src/app/dashboard/plans/DemarrerPlan";
import { PLANS_I18N } from "../src/app/dashboard/plans/plansI18n";
import { LanguageProvider } from "../src/lib/i18n/LanguageProvider";
import { FuseauProvider } from "../src/lib/time/FuseauProvider";
import { T, type Lang } from "../src/lib/i18n/translations";
import { coursesPourNutrition, sansDurees } from "../src/lib/health/coursesNutrition";
import { sansChronoDe } from "../src/lib/health/testVmaAEviter";
import { faitsDeLaSemaine } from "../src/lib/ai/bilanDonnees";
import { empreinteBilan, inviteBilan, lignesDuBilan } from "../src/lib/ai/bilanSemaine";
import { lignesBilanEmail } from "../src/lib/notify/planSemaine";
import { _figerJourCoupure } from "../src/lib/intervals/auth";

// Clé de démonstration « k » : refusée depuis le 31/12/2026, elle se juge donc la veille (le test rougissait seul ce jour-là).
_figerJourCoupure("2026-12-30");

// Aucun accès à la base : une panne simulée ne doit pas s'écrire dans le vrai journal.
for (const k of ["NEXT_PUBLIC_SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY", "NEXT_PUBLIC_SUPABASE_ANON_KEY"]) delete process.env[k];
process.exitCode = 1; // remis à 0 par le résumé : un arrêt en route ne passe pas pour un succès

let passed = 0; const fails: string[] = [];
async function test(nom: string, fn: () => void | Promise<void>) {
  try { await fn(); passed++; console.log("  ✓ " + nom); }
  catch (e) { fails.push(nom); console.log("  ✗ " + nom + "\n      " + (e as Error).message); }
}
const LANGS = ["fr", "en", "de", "es", "pt"] as const satisfies readonly Lang[];
const ETATS = ["attente", "illisible"] as const;
const AUJ = "2026-12-23";
const routeur = { push() {}, replace() {}, refresh() {}, back() {}, forward() {}, prefetch() {} };
const rendre = (lang: Lang, el: ReactNode) => renderToStaticMarkup(h(AppRouterContext.Provider, { value: routeur as never },
  h(LanguageProvider, { initialLang: lang, dict: T[lang], children: h(FuseauProvider, { fuseau: "Europe/Paris", children: el }) })))
  .replace(/<style[\s\S]*?<\/style>/g, " ").replace(/<[^>]*>/g, " ").replace(/&#x27;/g, "'").replace(/&quot;/g, "\"").replace(/&amp;/g, "&").replace(/\s+/g, " ");
/** Un chrono (« 3h05 », « 3:05:00 ») ou une allure (« 4'23 », « 4:23 »). */
const CHRONO = /\d ?h ?\d\d|\d'\d\d|\d+:\d\d/;
const raison = (l: Lang, e: "attente" | "illisible") => T[l][e === "attente" ? "obj.sansChronoAttente" : "obj.sansChronoIllisible"];
const code = (f: string) => readFileSync(f, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").split("\n").map((l) => l.replace(/(^|[^:])\/\/.*$/, "$1")).join("\n");

/** Une base factice : chaque lecture rend la ligne prévue pour sa table et son type, ou une panne. */
type Reponse = { data: unknown; error: { message: string; code: string } | null };
type Prevu = (table: string, type: string) => Reponse | undefined;
const base = (rep: Prevu) => ({ auth: { getUser: async () => ({ data: { user: { id: "u" } } }) }, from: (table: string) => {
  let type = "", unique = false;
  const p: unknown = new Proxy({}, { get: (_, m) => {
    if (m === "then") return (ok: (r: Reponse) => unknown) => Promise.resolve(rep(table, type) ?? { data: unique ? null : [], error: null }).then(ok);
    return (...a: unknown[]) => { if (m === "eq" && a[0] === "type") type = String(a[1]); if (m === "maybeSingle" || m === "single") unique = true; return p; };
  } });
  return p;
} });
const PANNE = { data: null, error: { message: "panne", code: "XX000" } };
const ok = (data: unknown): Reponse => ({ data, error: null });

void (async () => {
  console.log("\nLA RÈGLE");
  await test("une seule raison, sur les deux lectures", () => {
    const apt = (x: object) => ({ data: [{ data: { date: AUJ, ...x } }], error: null });
    const prof = (...c: string[]) => ({ data: { health_conditions: c }, error: null });
    assert.equal(sansChronoDe({ data: [], error: null }, prof()), null);
    assert.equal(sansChronoDe({ data: [], error: null }, prof("cardiaque")), "attente");
    assert.equal(sansChronoDe(apt({ oui: ["poitrine"] }), prof()), "attente");
    assert.equal(sansChronoDe(apt({ oui: ["poitrine"], avisMedecin: AUJ }), prof()), null);
    assert.equal(sansChronoDe(PANNE, prof()), "illisible");
    assert.equal(sansChronoDe({ data: [], error: null }, PANNE), "illisible");
  });

  console.log("\nLES ÉCRANS");
  await test("Nutrition : ni durée prédite, ni durée visée ; la course et le choix d'une durée restent", () => {
    const courses = coursesPourNutrition({ race: "Course-R", raceDate: "2027-03-14", distanceKm: 42.195, targetSeconds: 11100 }, [{ name: "Course-B", date: "2027-02-01", distanceKm: 10 }], AUJ, 17.5);
    assert.ok(courses.length === 2 && courses.every((c) => c.dureeSec! > 0), "précondition : les deux courses ont une durée");
    assert.ok(sansDurees(courses).every((c) => c.dureeSec === null && c.origine === null && c.nom && c.date));
    for (const l of LANGS) {
      const temoin = rendre(l, h(NutritionCourse, { courses }));
      assert.match(temoin, /Course-R[^·]*· ≈ /, `${l} : précondition`);
      for (const e of ETATS) {
        const p = rendre(l, h(NutritionCourse, { courses: sansDurees(courses), sansChrono: e }));
        assert.doesNotMatch(p, /≈ \d/, `${l} : une durée reste affichée à côté d'une course`);
        assert.ok(p.includes("Course-R") && p.includes(raison(l, e)), `${l} : la course ou la raison manque`);
      }
      assert.ok(!temoin.includes(raison(l, "attente")));
    }
  });

  await test("Profil › Performance : ni prédictions, ni allures de référence ; la VMA reste", () => {
    // L'onglet s'ouvre par un clic (ou l'adresse, lue dans un effet) : le rendu serveur part ici de l'onglet Performance.
    assert.match(code("src/components/profile/ProfileSettings.tsx"), /const \[tab, setTab\] = useState\("profile"\);/);
    const React = require("react") as { useState: (i: unknown) => unknown }, vrai = React.useState;
    React.useState = (i) => vrai(i === "profile" ? "performance" : i);
    try {
    for (const l of LANGS) {
      const ecran = (sansChrono: "attente" | "illisible" | null) => rendre(l, h(ProfileSettings as never, {
        profile: { id: "u", full_name: "X", preferred_language: l }, baseline: null, shoes: [], goals: [], stats: {}, userId: "u", etatAbo: null,
        fitness: { estimatedVma: 17.5, vmaSource: "séances", testVmaExclu: true, fcMax: 190, sansChrono },
      } as never));
      const temoin = ecran(null);
      assert.match(temoin, /17\.5/, `${l} : précondition, l'onglet Performance est rendu`);
      assert.match(temoin, CHRONO, `${l} : précondition, un coureur ordinaire lit ses prédictions`);
      assert.ok(temoin.includes("4'20"), `${l} : précondition, la carte du test de lactate (qui affiche deux allures) est là`);
      for (const e of ETATS) {
        const p = ecran(e);
        assert.ok(!CHRONO.test(p), `${l}, ${e} : un chrono ou une allure reste : ${p.slice(Math.max(0, p.search(CHRONO) - 80), p.search(CHRONO) + 40)}`);
        assert.ok(p.includes("17.5") && p.includes(raison(l, e)), `${l}, ${e} : la VMA ou la raison manque`);
      }
    }
    } finally { React.useState = vrai; }
    assert.match(code("src/components/profile/ProfileSettings.tsx"), /if \(j\.change === true\) setSansChrono\(j\.attente === true \? "attente" : null\);/, "une pathologie cochée ne masque plus les allures avant un rechargement");
  });

  await test("Enregistrer : aucune allure, zone, séance du plan ni envoi à la montre ; la raison est dite", () => {
    for (const l of LANGS) {
      const ecran = (x: Record<string, unknown>) => rendre(l, h(GhostRunner as never, {
        profile: { id: "u", preferred_language: l }, effectiveVma: 17.5, refsFc: { max: 190, repos: 50, seuil: null }, coachSessions: [{ title: "Seuil", detail: "3×2 km à 3'45/km", date: AUJ, tags: [] }], ...x,
      } as never));
      const temoin = ecran({});
      assert.match(temoin, /\d:\d\d ?\/km/, `${l} : précondition, un coureur ordinaire lit des allures`);
      assert.ok(temoin.includes("3×2"), `${l} : précondition, la séance du plan est proposée`);
      for (const e of ETATS) {
        const p = ecran({ sansChrono: e });
        assert.doesNotMatch(p, /[1-9]:\d\d|\d'\d\d|\d ?bpm|\d–\d/, `${l}, ${e} : une allure, un temps prédit ou une zone reste`);
        assert.ok(!p.includes("3×2"), `${l}, ${e} : une séance du plan reste proposée`);
        assert.ok(p.includes(GX[l][`sansChrono.${e}`]), `${l}, ${e} : la raison n'est pas dite`);
        assert.ok(!p.includes(GX[l]["sensation.sans"]), `${l}, ${e} : l'écran parle d'un plan à la sensation`);
      }
    }
  });

  await test("Plans : aucun chrono proposé, la raison à la place de l'aide", () => {
    for (const l of LANGS) {
      const t = PLANS_I18N[l];
      const ecran = (x: Record<string, unknown>) => rendre(l, h(DemarrerPlan as never, { cle: "marathon", semaines: 12, t, lang: l, aujourdhui: AUJ, objectifActuel: null, chronoEstime: 11400, vma: 17.5, ouvertAuDepart: true, formule: null, ...x } as never));
      assert.ok(!ecran({}).includes(t.chronoAttente));
      assert.ok(ecran({ chronoEstime: null, sansChrono: "attente" }).includes(t.chronoAttente));
      assert.ok(ecran({ chronoEstime: null, sansChrono: "illisible" }).includes(t.chronoIllisible));
      if (l !== "fr") assert.notEqual(t.chronoAttente, PLANS_I18N.fr.chronoAttente);
    }
    const d = code("src/app/dashboard/plans/DemarrerPlan.tsx");
    assert.match(d, /!sansChrono && Array\.isArray\(j\.avertissementsRealisme\)/, "l'avertissement qui cite le temps prédit revient");
  });

  await test("les pages passent la raison calculée sur les vraies lectures", () => {
    const sante = code("src/app/dashboard/health/page.tsx"), plans = code("src/app/dashboard/plans/page.tsx");
    assert.match(sante, /sansChrono = sansChronoDe\(\{ data: lignesApt, error: eApt \}, profilRes\);\s*if \(sansChrono\) coursesNutrition = sansDurees\(coursesNutrition\);/);
    assert.match(sante, /<HealthCenter [\s\S]*? sansChrono=\{sansChrono\}/);
    assert.match(code("src/components/health/HealthCenter.tsx"), /<NutritionCourse courses=\{coursesNutrition\} sansChrono=\{sansChrono\}/);
    assert.match(code("src/app/dashboard/profile/page.tsx"), /fitness=\{\{[^\n]* sansChrono: sansChronoDe\(lectSante\[0\], lectSante\[2\]\),/);
    assert.match(code("src/app/dashboard/profile/page.tsx"), /if \(lectSante\[0\]\.error\) await signalerLectures\("profil"/, "un questionnaire illisible n'est plus journalisé");
    assert.match(plans, /const sansChrono = sansChronoDe\(aptRes, santeRes\);/);
    assert.match(plans, /chronosEstimes=\{sansChrono \? \{\} : chronosEstimes\}/);
    assert.match(plans, /<PlansView [\s\S]*? sansChrono=\{sansChrono\}/);
    assert.match(code("src/app/dashboard/plans/PlansView.tsx"), /<DemarrerPlan [\s\S]*? sansChrono=\{sansChrono\}/);
    const g = code("src/app/dashboard/ghost-runner/page.tsx");
    assert.match(g, /const sansChrono = sansChronoDe\(aptRes, profileRes\);/);
    assert.match(g, /<GhostRunner [\s\S]*? sansChrono=\{sansChrono\}/);
  });

  console.log("\nLA MONTRE");
  await test("la ROUTE d'envoi, exécutée : rien ne part vers intervals.icu, allure ou fréquence cardiaque", async () => {
    let rep: Prevu = () => undefined;
    const chemin = require.resolve("../src/lib/supabase/server");
    require.cache[chemin] = { id: chemin, filename: chemin, loaded: true, exports: { createClient: async () => base((t, ty) => rep(t, ty)) } } as never;
    const { POST } = require("../src/app/api/watch/push/route") as typeof import("../src/app/api/watch/push/route");
    const vrai = globalThis.fetch, erreur = console.error; let appels: string[] = [];
    globalThis.fetch = (async (u: unknown, i?: { method?: string }) => { appels.push(`${i?.method ?? "GET"} ${String(u)}`); return new Response(String(u).includes("events?") ? "[]" : "{}", { status: 200 }); }) as never;
    console.error = () => {};
    const envoyer = async (corps: object, conditions: string[], aptitude: Reponse) => {
      appels = [];
      rep = (t, ty) => t === "profiles" ? ok({ intervals_athlete_id: "i1", intervals_api_key: "cle", health_conditions: conditions }) : ty === "aptitude" ? aptitude : undefined;
      const r = await POST(new Request("http://localhost/api/watch/push", { method: "POST", body: JSON.stringify({ date: AUJ, ...corps }) }));
      return { statut: r.status, j: await r.json() as Record<string, unknown>, ecrits: appels.filter((a) => a.startsWith("POST") || a.startsWith("PUT")), appels: appels.length };
    };
    try {
      for (const corps of [{ distanceKm: 10, targetSeconds: 2400 }, { targetType: "hr", durationMin: 40, hrZone: 4 }]) {
        const temoin = await envoyer(corps, [], ok([]));
        assert.ok(temoin.j.ok === true && temoin.ecrits.some((a) => a.includes("/events")), "précondition : un coureur ordinaire envoie son défi");
        const accord = await envoyer(corps, [], ok([{ data: { date: AUJ, oui: ["poitrine"], avisMedecin: AUJ } }]));
        assert.equal(accord.j.ok, true, "le médecin a donné son accord : l'envoi doit repartir");
        for (const [c, a] of [[["cardiaque"], ok([])], [[], ok([{ data: { date: AUJ, oui: ["poitrine"] } }])]] as [string[], Reponse][]) {
          const r = await envoyer(corps, c, a);
          assert.deepEqual([r.statut, r.j.ok, r.j.sansChrono, r.appels], [200, false, "attente", 0]);
        }
        const panne = await envoyer(corps, [], PANNE);
        assert.deepEqual([panne.statut, panne.j.ok, panne.j.sansChrono, panne.appels], [503, false, "illisible", 0]);
      }
    } finally { globalThis.fetch = vrai; console.error = erreur; }
    assert.match(code("src/components/ghost-runner/GhostRunner.tsx"), /else if \(j\.sansChrono\) toast\.info\(d\[`sansChrono\./, "le refus n'est plus dit dans la langue du coureur");
  });

  await test("ENVOI RÉSERVÉ À PREMIUM ET À L'ESSAI : la route refuse un compte gratuit, l'écran mène aux formules", async () => {
    let compte: Record<string, unknown> = {}, conditions: string[] = [];
    const chemin = require.resolve("../src/lib/supabase/server");
    require.cache[chemin] = { id: chemin, filename: chemin, loaded: true, exports: { createClient: async () => base((t) => t === "profiles" ? ok({ intervals_athlete_id: "i1", intervals_api_key: "cle", health_conditions: conditions, ...compte }) : undefined) } } as never;
    delete require.cache[require.resolve("../src/app/api/watch/push/route")];
    const { POST } = require("../src/app/api/watch/push/route") as typeof import("../src/app/api/watch/push/route");
    const vrai = globalThis.fetch; let appels = 0;
    globalThis.fetch = (async (u: unknown) => { appels++; return new Response(String(u).includes("events?") ? "[]" : "{}", { status: 200 }); }) as never;
    const envoyer = async (corps: object) => { appels = 0; const r = await POST(new Request("http://localhost/api/watch/push", { method: "POST", body: JSON.stringify({ date: AUJ, ...corps }) })); return { statut: r.status, j: await r.json() as Record<string, unknown> }; };
    const vieux = "2020-01-01T08:00:00Z";
    try {
      for (const corps of [{ distanceKm: 10, targetSeconds: 2400 }, { targetType: "hr", durationMin: 40, hrZone: 4 }]) {
        compte = { created_at: vieux, subscription_tier: "free" };
        const r = await envoyer(corps);
        assert.deepEqual([r.statut, r.j.error, r.j.besoin, appels], [402, "essai_expire", "plan", 0], "un compte gratuit atteint la montre");
        for (const c of [{ created_at: vieux, subscription_tier: "premium" }, { created_at: vieux, subscription_tier: "pro" }, { created_at: new Date().toISOString(), subscription_tier: "free" }]) {
          compte = c; const p = await envoyer(corps);
          assert.ok(p.statut === 200 && p.j.ok === true && appels > 0, `${JSON.stringify(c)} : l'envoi est refusé à tort`);
        }
      }
      // Un refus de santé se dit avant celui de la formule.
      compte = { created_at: vieux, subscription_tier: "free" }; conditions = ["cardiaque"];
      assert.equal((await envoyer({ distanceKm: 10, targetSeconds: 2400 })).j.sansChrono, "attente");
    } finally { globalThis.fetch = vrai; }
    for (const l of LANGS) {
      const ecran = (envoiMontre: boolean) => renderToStaticMarkup(h(AppRouterContext.Provider, { value: routeur as never }, h(LanguageProvider, { initialLang: l, dict: T[l], children: h(FuseauProvider, { fuseau: "Europe/Paris", children: h(GhostRunner as never, {
        profile: { id: "u", preferred_language: l }, effectiveVma: 17.5, refsFc: { max: 190, repos: 50, seuil: null }, envoiMontre } as never) }) }))).replace(/&#x27;/g, "'").replace(/&quot;/g, "\"").replace(/&amp;/g, "&");
      const oui = ecran(true), non = ecran(false);
      assert.ok(oui.includes(GX[l]["pg.sous"]) && !non.includes(GX[l]["pg.sous"]) && non.includes(GX[l]["pg.sousSans"]), `${l} : le compte gratuit lit encore que la séance part sur sa montre`);
      assert.ok(oui.includes(GX[l]["acc.title"]) && !oui.includes('href="/pricing"'), `${l} : un compte Premium voit le cadenas`);
      assert.ok(non.includes('href="/pricing"') && non.includes(GX[l]["w.verrou"]) && !non.includes(GX[l]["acc.title"]), `${l} : le compte gratuit ne voit pas où débloquer l'envoi`);
    }
    for (const l of LANGS) assert.doesNotMatch(GX[l]["pg.sousSans"], /montre|watch|Uhr|reloj|relógio/, l);
    assert.match(code("src/app/dashboard/ghost-runner/page.tsx"), /envoiMontre=\{profilPeut\(profileRes\.data, "plan"\)\}/);
    assert.match(code("src/components/ghost-runner/GhostRunner.tsx"), /if \(res\.status === 402\) \{ toast\.info\(d\["w\.verrou"\]/);
  });

  console.log("\nLE BILAN DE LA SEMAINE");
  await test("le bilan et son e-mail, sur le vrai calcul : l'objectif reste, sans temps visé ni prédiction", async () => {
    const seances = [2, 9, 16, 23, 30].map((n) => ({ date: new Date(Date.parse(`${AUJ}T12:00:00Z`) - n * 864e5).toISOString().slice(0, 10), type: "Run", sport: "Run", distance_km: 10, duration_seconds: 2400, avg_hr: 172, max_hr: 188 }));
    const faits = async (conditions: string[], aptitude: Reponse) => {
      const e = console.error; console.error = () => {};
      try {
        return (await faitsDeLaSemaine(base((t, ty) => t === "workouts" ? ok(seances) : t === "profiles" ? ok({ health_conditions: conditions, max_hr: 190 })
          : ty === "aptitude" ? aptitude : ty === "race_objective" ? ok({ data: { race: "Course-R", raceDate: "2027-03-14", distanceKm: 42.195, targetSeconds: 11100 } })
          : ty === "auto_coach_state" ? ok({ data: { recuperation: { course: "Course-P", reprise: "2026-12-30" } } })
          : t === "performance_baselines" ? ok({ vma_kmh: 17.5, tested_at: "2026-12-01" }) : undefined) as never, "u", AUJ))!;
      } finally { console.error = e; }
    };
    const temoin = await faits([], ok([]));
    assert.ok(temoin.objectif!.viseSec === 11100 && temoin.objectif!.predictionSec! > 0, "précondition : temps visé et prédiction");
    assert.match(lignesDuBilan(temoin), /visé en 3h05[\s\S]*Prédiction actuelle/);
    for (const [c, a] of [[["cardiaque"], ok([])], [[], PANNE]] as [string[], Reponse][]) {
      const f = await faits(c, a), l = lignesDuBilan(f);
      assert.deepEqual([f.objectif!.nom, f.objectif!.viseSec, f.objectif!.predictionSec], ["Course-R", null, null]);
      assert.doesNotMatch(l, /visé en|Prédiction|VMA inconnue|3h05/);
      assert.ok(temoin.recuperation, "précondition : une récupération en cours");
      assert.equal(f.recuperation, null, "« footings seulement » laisse entendre qu'il peut courir");
      assert.match(inviteBilan(lignesDuBilan(temoin), "fr"), /UNE priorité pour la semaine qui vient/);
      assert.doesNotMatch(inviteBilan(l, "fr"), /UNE priorité|pour son objectif|privilégier/, "l'invite réclame une priorité que la consigne interdit");
      assert.match(l, /CONSIGNE : ne parle ni de temps visé, ni d'allure/);
      assert.doesNotMatch(l, /santé|médecin|cardiaque :|antécédent|médical/i, "la raison de santé part chez Gemini");
      assert.notEqual(empreinteBilan(l, "fr"), empreinteBilan(lignesDuBilan(temoin), "fr"), "un ancien bilan qui cite un chrono serait resservi");
      for (const lang of LANGS) {
        const objectif = (x: typeof f) => lignesBilanEmail(x, lang).find((y) => y.includes("Course-R"))!;
        assert.match(objectif(temoin), /3h05/, `${lang} : précondition de l'e-mail`);
        assert.ok(objectif(f).includes("81") && !CHRONO.test(objectif(f)) && !/null|undefined/.test(objectif(f)), `${lang} : ${objectif(f)}`);
      }
    }
  });

  console.log(`\n${passed} test(s) passé(s), ${fails.length} échec(s)`);
  for (const f of fails) console.log("  ✗ " + f);
  process.exitCode = fails.length ? 1 : 0;
})();
