/**
 * L'AUDIT APP STORE DU 22/12/2026 : chaque défaut trouvé par les quatre relecteurs, figé.
 *   npx tsx tests/appstore-audit.test.ts
 */
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { textesFormule } from "../src/lib/plans/demarrer";
import { PLANS_I18N } from "../src/app/dashboard/plans/plansI18n";
import { fonctionsVisibles } from "../src/lib/shop/fonctionsFormule";
import { LANDING } from "../src/components/landing/landingI18n";
import { appareilDe, cleEtapes, etapes } from "../src/lib/courses/localisation";
import { GX } from "../src/components/ghost-runner/ghostI18n";
import { localisateur, positionSansDemander } from "../src/lib/native/geo";
import { corpsPlanPret } from "../src/lib/notify/planReady";
import { PUSH_NATIF_CONDITION, PUSH_NATIF_TEXTES } from "../src/lib/push/natifI18n";
import { fallbackAnswer, reponseImmediate } from "../src/lib/support/fallback";
import { LEGAL } from "../src/app/legalI18n";
import { HELP_FACTS, HELP_PAGES, HELP_PROBLEMS } from "../src/data/helpKb";

let passed = 0; const fails: string[] = [];
async function test(nom: string, f: () => void | Promise<void>) {
  try { await f(); passed++; console.log("  ✓ " + nom); }
  catch (e) { fails.push(nom); console.log("  ✗ " + nom + "\n     " + (e as Error).message); }
}
const nu = (f: string) => readFileSync(f, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
const fichiers = (d: string): string[] => readdirSync(d).flatMap((f) => { const p = join(d, f); return statSync(p).isDirectory() ? fichiers(p) : /\.tsx?$/.test(p) ? [p] : []; });
const LANGUES = ["fr", "en", "de", "es", "pt"] as const;
const IOS = "appli/ios/App";

async function main() {
  await test("3.1.1 : les plans ne montrent pas les prix du site dans l'appli", () => {
    for (const l of LANGUES) for (const [lecture, etat, joursEssai] of [["objectif", "gratuit", null], ["essentielle", "starter", null], ["complete", "essai", 3]] as const) {
      const f = { lecture, etat, joursEssai } as Parameters<typeof textesFormule>[0];
      assert.match(textesFormule(f, PLANS_I18N[l], l).ajout ?? "", /\d/, `${l} : le site ne montre plus ses prix`);
      const appli = textesFormule(f, PLANS_I18N[l], l, false).ajout ?? "";
      assert.ok(appli.length > 20);
      assert.doesNotMatch(appli, /\d|€|\{|\(/, `${l} / ${lecture} : « ${appli} »`);
    }
    const c = nu("src/app/dashboard/plans/DemarrerPlan.tsx");
    assert.match(c, /<span data-hors-appli>\{ajout\}<\/span><span data-seul-appli>\{ajoutAppli\}<\/span>/);
  });

  await test("3.1.1 : tout fichier qui affiche PRIX_AFFICHES est connu et gardé", () => {
    const vus = fichiers("src").filter((f) => /PRIX_AFFICHES/.test(nu(f)) && f !== "src/lib/billing/prix.ts").sort();
    assert.deepEqual(vus, ["src/app/(accueil)/page.tsx", "src/app/pricing/page.tsx", "src/components/profile/ProfileSettings.tsx", "src/lib/billing/reconduction.ts", "src/lib/billing/vente.ts", "src/lib/plans/demarrer.ts"],
      "un nouvel écran lit les prix du SITE : le masquer dans l'appli (`data-hors-appli`), puis l'ajouter ici");
  });

  await test("2.3.1 : aucune carte de formule ne vend le comparateur éteint", () => {
    for (const l of LANGUES) {
      const t = LANDING[l], brut = t.pricing.plans[0].features;
      assert.equal(fonctionsVisibles(brut, t.features.comparateur).length, brut.length - 1, `${l} : le comparateur n'est pas retiré`);
    }
    for (const f of ["src/app/(accueil)/page.tsx", "src/app/pricing/page.tsx", "src/components/profile/ProfileSettings.tsx"]) {
      assert.match(nu(f), /fonctionsVisibles\(/, f);
      assert.doesNotMatch(nu(f), /\.features\.map\(/, `${f} : une liste de formule non filtrée`);
    }
  });

  await test("2.1 : aucun interrupteur de notification que rien ne lit", () => {
    const s = nu("src/components/settings/SettingsView.tsx"), p = nu("src/components/profile/ProfileSettings.tsx");
    for (const k of ["sessionReminders", "weeklyDigest", "recoveryAlerts"]) assert.ok(!s.includes(k), `${k} est revenu sans envoi`);
    for (const k of ["notif_workout", "notif_goal", "notif_league"]) assert.doesNotMatch(p, new RegExp(`enabled=\\{form\\.${k}\\}`), `${k} est revenu sans envoi`);
    assert.match(p, /enabled=\{form\.notif_coach\}/, "le seul interrupteur qui commande un envoi a disparu");
  });

  await test("4.2 : l'en-tête et le pied du site n'existent pas dans l'appli ; un retour les remplace", () => {
    assert.match(nu("src/components/layout/SiteHeader.tsx"), /<BarreRetourAppli \/>\}\s*<header data-hors-appli /);
    assert.match(nu("src/components/layout/SiteFooter.tsx"), /<footer data-hors-appli /);
    assert.match(nu("src/components/layout/BarreRetourAppli.tsx"), /<div data-seul-appli /);
  });

  await test("2.1 : position refusée dans l'appli, on explique les réglages du téléphone, jamais Safari", () => {
    const ios = appareilDe("Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 PacevoApp/1.0");
    assert.equal(ios, "appli-ios");
    assert.equal(appareilDe("Mozilla/5.0 (Linux; Android 16) Chrome/140 Mobile PacevoApp/1.0"), "appli-android");
    for (const l of LANGUES) for (const a of ["appli-ios", "appli-android"] as const) {
      const e = etapes(GX[l][cleEtapes(a)]);
      assert.equal(e.length, 3);
      assert.doesNotMatch(e.join(" "), /Safari|aA|navigateur|browser|navegador/i, `${l} / ${a}`);
      assert.match(e[0], /Pacevo/);
    }
  });

  await test("4.2 : dans l'appli, toute position passe par le module natif (une seule demande)", async () => {
    const directs = fichiers("src").filter((f) => /navigator\.geolocation\.(getCurrentPosition|watchPosition)/.test(nu(f)));
    assert.deepEqual(directs, ["src/lib/native/geo.ts"]);
    const g = globalThis as unknown as { window?: unknown };
    // Sur le site, rien ne change : la localisation du navigateur, telle quelle.
    const web = { getCurrentPosition() {} };
    const avant = Object.getOwnPropertyDescriptor(globalThis, "navigator");
    Object.defineProperty(globalThis, "navigator", { value: { geolocation: web, userAgent: "" }, configurable: true });
    try { assert.equal(localisateur(), web); } finally { if (avant) Object.defineProperty(globalThis, "navigator", avant); }
    type Cb = (l: unknown, e?: { code?: string }) => void;
    let cb: Cb = () => undefined; const retires: string[] = []; let options: Record<string, unknown> = {};
    g.window = { Capacitor: { isNativePlatform: () => true, Plugins: { BackgroundGeolocation: {
      // Comme le vrai pont : l'identifiant tout de suite, une CHAÎNE (Capacitor `nativeCallback`), jamais une promesse.
      addWatcher: (o: Record<string, unknown>, f: Cb) => { options = o; cb = f; return "n1"; },
      removeWatcher: ({ id }: { id: string }) => { retires.push(id); return Promise.resolve(); },
    } } } };
    const vus: number[] = [], codes: number[] = [];
    const n = localisateur()!.watchPosition((p) => vus.push(p.coords.latitude), (e) => codes.push(e.code));
    await Promise.resolve();
    assert.equal(options.backgroundMessage, undefined, "une simple carte lancerait un suivi en arrière-plan");
    cb({ latitude: 48.5, longitude: 2 }); cb(null, { code: "NOT_AUTHORIZED" });
    assert.deepEqual([vus, codes], [[48.5], [1]]);
    // Un AUTRE appel arrête le suivi : l'identifiant doit valoir d'un appel à l'autre.
    localisateur()!.clearWatch(n);
    cb({ latitude: 49, longitude: 2 });
    assert.deepEqual([vus, retires], [[48.5], ["n1"]], "le suivi continue après l'arrêt");
    // Une seule position (météo, « autour de moi ») : elle arrive, et le GPS s'éteint.
    retires.length = 0;
    const une = new Promise<number>((r, ko) => localisateur()!.getCurrentPosition((p) => r(p.coords.latitude), ko));
    cb({ latitude: 50.6, longitude: 3 });
    assert.equal(await une, 50.6);
    await new Promise((r) => setTimeout(r, 0));
    assert.deepEqual(retires, ["n1"], "le GPS reste allumé après une seule position");
    const refus = new Promise<number>((r) => localisateur()!.getCurrentPosition(() => r(0), (e) => r(e.code)));
    cb(null, { code: "NOT_AUTHORIZED" });
    assert.equal(await refus, 1, "un refus d'iOS n'arrive pas à l'écran");
    // Hier à Rouen n'est pas maintenant à Lille : une vieille position connue est écartée.
    const fraiche = new Promise<number>((r, ko) => localisateur()!.getCurrentPosition((p) => r(p.coords.latitude), ko, { maximumAge: 60_000 }));
    cb({ latitude: 49.4, longitude: 1, time: Date.now() - 86_400_000 } as never); cb({ latitude: 50.6, longitude: 3, time: Date.now() } as never);
    assert.equal(await fraiche, 50.6, "une position d'hier passe pour celle du moment");
    // Ouvrir la carte ne fait jamais surgir la question d'iOS.
    const muette = positionSansDemander();
    assert.equal(options.requestPermissions, false);
    cb({ latitude: 50.6, longitude: 3 });
    assert.equal((await muette).ok, true);
    delete g.window;
  });

  await test("5.1.1(iv) : dans l'appli, l'explication de la météo mène à la demande d'iOS, sans « plus tard »", () => {
    const c = nu("src/components/dashboard/WeatherChip.tsx");
    assert.match(c, /<button data-hors-appli type="button" onClick=\{plusTard\}/);
    assert.match(c, /onClick=\{\(\) => \{ if \(!estAppliNative\(\)\) setExplication\(false\); \}\}/);
  });

  await test("5.1.1(ii) : l'appli n'est pas mesurée, ni par la page ni par le serveur, et la politique le dit", () => {
    assert.match(nu("src/components/Visite.tsx"), /if \(estAppliNative\(\)\) return;[\s\S]*sendBeacon/);
    assert.match(nu("src/app/api/visite/route.ts"), /if \(estAppliNativeUA\(ua\)\) return rien\(\);[\s\S]*\.insert\(/);
    const dit = { fr: /site, pas sur l'application mobile/, en: /website only, not the mobile app/, de: /nur die Website, nicht die mobile App/, es: /sitio web, no a la aplicación móvil/, pt: /ao site, não à aplicação móvel/ };
    for (const l of LANGUES) assert.match(JSON.stringify(LEGAL[l].privacy), dit[l], l);
  });

  await test("5.1.1(v) : supprimer son compte sans finir l'inscription", () => {
    assert.match(nu("src/app/onboarding/page.tsx"), /<SupprimerInscription lang=\{lang as Lang\} avecDeconnexion \/>/);
    assert.match(nu("src/app/(auth)/consentement/page.tsx"), /<SupprimerInscription lang=\{lang\} \/>/);
    const c = nu("src/components/auth/SupprimerInscription.tsx");
    assert.match(c, /fetch\("\/api\/account\/delete", \{ method: "POST" \}\)/);
    assert.match(c, /if \(!demande\) return/, "un seul geste effacerait le compte");
    assert.match(c, /onClick=\{\(\) => setDemande\(true\)\}/);
    assert.match(c, /commun\("set\.danger\.store"\)[\s\S]*GESTION_ABONNEMENTS\[plateforme\]/, "rien ne dit que l'abonnement du store continue");
  });

  await test("1.2 : les CGU interdisent les contenus abusifs et disent ce qui leur arrive, en 5 langues", () => {
    for (const l of LANGUES) {
      const s = LEGAL[l].terms.sections.at(-1)!;
      assert.match(s.title, /^12\. /, l);
      assert.equal(s.paras?.length, 2, l);
      assert.match(s.paras![1], /@/, `${l} : aucune adresse où signaler`);
    }
  });

  await test("5.6.1 et 3.2.2 : dans l'appli, ni demande d'avis maison ni points contre un avis", () => {
    const f = fichiers("src").find((x) => x.endsWith("InviteAvis.tsx"))!;
    assert.match(nu(f), /if \(!afficher \|\| estAppliNative\(\)\) return;/);
    assert.match(nu("src/components/gamification/LeaguesHub.tsx"), /data-hors-appli=\{cle === "avisAppli" \? "" : undefined\}/);
    // La phrase « 20 points » reste sur le formulaire : la directive (UE) 2019/2161 l'impose, et rien n'y mène dans l'appli.
    assert.match(nu("src/components/avis/AvisForm.tsx"), /<p className="[^"]*">\{t\.points\}<\/p>/);
  });

  await test("2.1 : l'aide n'affirme pas que le paiement est fermé, et ne nomme pas un concurrent", () => {
    const tout = [...HELP_FACTS, ...HELP_PAGES.map((p) => `${p.what} ${p.how ?? ""}`), ...HELP_PROBLEMS.map((p) => p.a)].join("\n") + nu("src/data/helpProblemsI18n.ts");
    assert.doesNotMatch(tout, /[Ll]e paiement n'est pas encore ouvert|Payment is not open yet|noch nicht freigeschaltet|pago aún no está abierto|pagamento ainda não está aberto/);
    assert.doesNotMatch(tout, /payante chez Strava/);
  });

  await test("2.1 : aucun onglet mort ni réglage de navigateur dans l'appli", () => {
    assert.match(nu("src/components/social/AjouterAmis.tsx"), /role="tab"[^>]*data-hors-appli=\{k === "contacts" \? "" : undefined\}/);
    const g = nu("src/components/ghost-runner/GhostRunner.tsx");
    for (const k of ["geoIntro", "geoRecharger"]) assert.ok(g.includes(`d[geoAppli ? "map.${k}Appli" : "map.${k}"]`), k);
    for (const l of LANGUES) {
      assert.ok(GX[l]["map.geoIntroAppli"] && GX[l]["map.geoRechargerAppli"], l);
      assert.doesNotMatch(GX[l]["map.geoRechargerAppli"], /page|Seite|página/i, l);
    }
  });

  await test("2.3.1 : ce qui est masqué dans l'appli n'est promis ni par l'aide ni par la carte d'entrée", () => {
    for (const [q, l] of [["Comment ajouter des amis ?", "fr"], ["how do I add friends from my contacts?", "en"], ["Comment imprimer mon carnet ?", "fr"], ["print log appointment", "en"]] as const) {
      const r = `${reponseImmediate(q, l) ?? ""} ${fallbackAnswer(q, l) ?? ""}`;
      assert.ok(r.trim().length > 20, `${q} : plus aucune réponse`);
      assert.doesNotMatch(r, /Android|Chrome|Contacts \(|onglet Contacts|Imprimer ou enregistrer/, q);
    }
    assert.doesNotMatch(JSON.stringify([HELP_PAGES, HELP_FACTS]), /Android \(Chrome\)|onglet Contacts|Imprimer ou enregistrer|page imprimable/);
    const carnet = [...readFileSync("src/components/health/HealthCenter.tsx", "utf8").matchAll(/carnetAide": "([^"]*)"/g)].map((m) => m[1]);
    assert.equal(carnet.length, 5);
    for (const c of carnet) assert.doesNotMatch(c, /PDF|imprim|print|druck/i);
    assert.match(nu("src/components/ghost-runner/GhostRunner.tsx"), /gpsNatifDisponible\(\) \? d\["veille\.limiteAppli"\] : d\["veille\.limite"\]/);
    for (const l of LANGUES) assert.ok(GX[l]["veille.limiteAppli"], l);
  });

  await test("2.3.1 : les alertes du coach disent qu'il faut un abonnement, à l'écran comme dans les notes à Apple", () => {
    // autoCoach n'envoie « plan prêt » que si `planComplet` (abonné ou essai).
    assert.match(nu("src/lib/ai/autoCoach.ts"), /opts\.notify && planComplet/);
    const dit = { fr: /abonnement|abonné/, en: /subscription/, de: /Abo/, es: /suscripción/, pt: /subscrição/ };
    for (const l of LANGUES) { assert.match(PUSH_NATIF_TEXTES[l].desc, dit[l], l); assert.match(PUSH_NATIF_CONDITION[l].avant, dit[l], l); }
    const f = readFileSync("appli/store/fiche-app-store.md", "utf8");
    assert.match(f.slice(f.indexOf("NATIVE FEATURES"), f.indexOf("BACKGROUND LOCATION")), /subscribers/);
  });

  await test("notification « plan prêt » : dans la langue du coureur", () => {
    assert.equal(new Set(LANGUES.map((l) => corpsPlanPret(l, ""))).size, 5);
    assert.equal(corpsPlanPret("en", "Lea"), "Lea, today's session is waiting for you.");
    assert.match(nu("src/lib/notify/planReady.ts"), /body: corpsPlanPret\(lang, prenomProfil\)/);
  });

  await test("iPhone : iOS 16.4 au moins (le site ne tourne pas avant), écran clair, autorisations exactes", () => {
    const pbx = readFileSync(`${IOS}/App.xcodeproj/project.pbxproj`, "utf8");
    assert.deepEqual([...new Set([...pbx.matchAll(/IPHONEOS_DEPLOYMENT_TARGET = ([\d.]+);/g)].map((m) => m[1]))], ["16.4"]);
    const info = readFileSync(`${IOS}/App/Info.plist`, "utf8");
    assert.match(info, /<key>UIUserInterfaceStyle<\/key>\s*<string>Light<\/string>/);
    const meteo = { fr: /météo/, en: /weather/, de: /Wetter vor Ort/, es: /tiempo local/, pt: /meteorologia/ };
    for (const l of LANGUES) {
      const s = readFileSync(`${IOS}/App/${l}.lproj/InfoPlist.strings`, "utf8");
      assert.match(s, meteo[l], `${l} : la météo n'est pas annoncée`);
      assert.doesNotMatch(s, /scanner le code|scan a friend|Code eines Freundes|escanear el código|ler o código/, `${l} : la caméra annonce un lecteur absent d'iOS`);
    }
  });

  await test("2.3 : les notes à Apple ne promettent pas une vibration écran verrouillé", () => {
    const f = readFileSync("appli/store/fiche-app-store.md", "utf8");
    assert.doesNotMatch(f.slice(f.indexOf("NATIVE FEATURES"), f.indexOf("BACKGROUND LOCATION")), /vibrat/i);
  });

  console.log(`\n${passed} test(s) passé(s), ${fails.length} échec(s)`);
  if (fails.length) { for (const f of fails) console.log("  ✗ " + f); process.exit(1); }
}
void main();
