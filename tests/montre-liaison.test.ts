/**
 * RELIER SA MONTRE : LA CARTE RÉPOND, ET L'ÉTAPE EST COURTE (23/12/2026).
 *
 * Demande de Cyprien : « c'est un peu compliqué de connecter sa montre avec intervals.icu puis mon
 * application. Il faut vraiment rendre ça très très simple », « tout en restant dans le légal
 * d'intervals.icu ». Ce qui est garanti ici :
 *  · la carte « Relie ta montre » lit ce qu'intervals.icu DIT de la carte de la marque, et ne
 *    conclut que sur un booléen : champ absent, lecture refusée, Apple Watch → aucun verdict ;
 *  · reliée : elle le dit et replie ses étapes ; pas encore : elle dit quoi regarder ;
 *  · Pacevo lit ces réglages, il ne les écrit pas ;
 *  · l'étape de l'inscription tient en une phrase avant l'encadré exigé par les conditions d'API
 *    d'intervals.icu (clause 5.2), qui reste entier et visible avant le bouton ;
 *  · le guide de Sync Montre suit le même ordre que l'inscription : autoriser, puis relier.
 *
 * Non couvert, et il faut le dire : ce que l'API répond réellement à un jeton OAuth (il faut un
 * compte relié), et le paramètre `?services=` pour une autre marque que Garmin et Polar.
 *
 *   npx tsx tests/montre-liaison.test.ts
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { liaisonDe, adresseConnexions, CHAMPS_LIAISON, PAGE_CONNEXIONS } from "../src/lib/watch/liaison";
import { DESTINATIONS_MONTRE } from "../src/lib/watch/intervals";
import { MARQUES } from "../src/app/onboarding/marquesMontre";
import { OB } from "../src/app/onboarding/onboardingI18n";
import { TEXTES_DONNEES_DEMANDEES } from "../src/lib/intervals/donneesDemandeesI18n";
import { T } from "../src/lib/i18n/translations";

let passed = 0; const fails: string[] = [];
async function test(nom: string, fn: () => void | Promise<void>) {
  try { await fn(); passed++; console.log(`  OK ${nom}`); }
  catch (e) { fails.push(`${nom} — ${(e as Error).message}`); console.log(`  ✗ ${nom}`); }
}
// Commentaires retirés SANS couper sur `://` (sinon une URL disparaît du code lu).
const code = (f: string) => readFileSync(f, "utf8").replace(/\/\*[\s\S]*?\*\//g, "")
  .split("\n").map((l) => l.replace(/(^|[^:])\/\/.*$/, "$1")).join("\n");
const LANGUES = ["fr", "en", "de", "es", "pt"] as const;
const mots = (t: string) => t.replace(/\u00a0/g, " ").split(/\s+/).filter(Boolean).length;

async function main() {
  console.log("\nCE QU'INTERVALS.ICU DIT DE LA MONTRE");

  // Un compte COROS relié, toutes les cases cochées : les champs tels que la documentation de l'API les nomme.
  const corosOk = { coros_sync_activities: true, coros_download_wellness: true, coros_upload_workouts: true };

  const relie = { coros_connected: true };

  await test("reliée : l'API DIT la carte reliée, et les activités sont téléchargées ; rien ne manque", () => {
    assert.deepEqual(liaisonDe("coros", corosOk, relie), { etat: "reliee", nom: "COROS", manque: [], envoi: true });
  });

  await test("l'envoi vers la montre n'est DIT que sur un `true` de l'API, pour la marque trouvée (relecture du 23/12/2026)", () => {
    // Case absente, sans valeur, ou décochée : `envoi` n'est pas rendu. L'absence de « envoi » dans `manque` ne prouve rien.
    for (const v of [undefined, null, "true", 1, false]) {
      const l = liaisonDe("coros", { coros_sync_activities: true, ...(v === undefined ? {} : { coros_upload_workouts: v }) }, relie);
      assert.equal(l.etat, "reliee"); assert.equal("envoi" in l, false, `case d'envoi ${JSON.stringify(v)} : l'envoi est annoncé`);
      assert.deepEqual(l.manque, v === false ? ["envoi"] : []);
    }
    // Garmin : la case ne suffit pas, il faut l'accord « training », qui porte l'envoi.
    const g = { icu_garmin_sync_activities: true, icu_garmin_upload_workouts: true };
    assert.deepEqual(liaisonDe("garmin", g, { garmin_health_connected: true, garmin_training_connected: true }), { etat: "reliee", nom: "Garmin", manque: [], envoi: true });
    assert.deepEqual(liaisonDe("garmin", g, { garmin_health_connected: true, garmin_training_connected: false }), { etat: "reliee", nom: "Garmin", manque: ["accordEnvoi"] }, "Garmin sans accord « training » : l'envoi est annoncé, ou l'accord manquant n'est pas nommé");
    for (const t of [{}, { garmin_training_connected: null }, { garmin_training_connected: "true" }])
      assert.deepEqual(liaisonDe("garmin", g, { garmin_health_connected: true, ...t }), { etat: "reliee", nom: "Garmin", manque: [] }, `accord « training » ${JSON.stringify(t)} : aucun booléen, rien à dire`);
    // Accord non donné ET case décochée : un seul message, celui de l'accord (la case ne sert à rien sans lui).
    assert.deepEqual(liaisonDe("garmin", { ...g, icu_garmin_upload_workouts: false }, { garmin_health_connected: true, garmin_training_connected: false }).manque, ["accordEnvoi"]);
    assert.deepEqual(liaisonDe("garmin", { ...g, icu_garmin_upload_workouts: false }, { garmin_health_connected: true, garmin_training_connected: true }).manque, ["envoi"]);
    // « Autre marque » : la marque TROUVÉE décide. Une Polar ne reçoit aucune séance, même si « autre » en reçoit.
    assert.deepEqual(liaisonDe("autre", { polar_sync_activities: true, polar_upload_workouts: true }, { polar_connected: true }), { etat: "reliee", nom: "Polar", manque: [] }, "l'envoi est annoncé pour une Polar trouvée sous « autre marque »");
    // L'accord « training » d'une autre marque que Garmin n'existe pas : la carte reliée porte l'envoi.
    assert.equal(Object.values(CHAMPS_LIAISON).filter((c) => c.accordEnvoi).length, 1);
    assert.equal(CHAMPS_LIAISON.garmin.accordEnvoi, "garmin_training_connected");
  });

  await test("les cases seules ne prouvent rien : sans « reliée » dit par l'API, AUCUN verdict (relecture du 23/12/2026)", () => {
    // Lecture des connexions refusée, vide, ou champ sans valeur : une case cochée affichait « intervals.icu indique que ta COROS est bien reliée ».
    for (const c of [null, undefined, {}, { coros_connected: null }, { coros_connected: "true" }, { suunto_connected: true }] as (Record<string, unknown> | null | undefined)[]) {
      assert.deepEqual(liaisonDe("coros", corosOk, c), { etat: "inconnu", nom: "COROS", manque: [] }, `cases cochées, connexions ${JSON.stringify(c)}`);
      // Ni « pas encore » sur la foi d'une case décochée : rien n'écrit ce qu'elle vaut sur une carte jamais reliée.
      assert.deepEqual(liaisonDe("coros", { coros_sync_activities: false }, c), { etat: "inconnu", nom: "COROS", manque: [] }, `case décochée, connexions ${JSON.stringify(c)}`);
      assert.deepEqual(liaisonDe("autre", { ...corosOk, icu_garmin_sync_activities: true, wahoo_sync_activities: true }, c), { etat: "inconnu", nom: null, manque: [] }, `« autre marque », connexions ${JSON.stringify(c)}`);
    }
  });

  await test("reliée, mais une case décochée : elle est NOMMÉE (santé, envoi des séances)", () => {
    assert.deepEqual(liaisonDe("coros", { ...corosOk, coros_download_wellness: false }, relie).manque, ["sante"]);
    assert.deepEqual(liaisonDe("coros", { ...corosOk, coros_upload_workouts: false }, relie).manque, ["envoi"]);
    assert.deepEqual(liaisonDe("coros", { ...corosOk, coros_download_wellness: false, coros_upload_workouts: false }, relie), { etat: "reliee", nom: "COROS", manque: ["sante", "envoi"] });
    // Une case que l'API ne rend pas n'est pas « décochée ».
    assert.deepEqual(liaisonDe("coros", { coros_sync_activities: true }, relie), { etat: "reliee", nom: "COROS", manque: [] }, "une case absente de la réponse passe pour décochée");
    assert.deepEqual(liaisonDe("coros", { ...corosOk, coros_upload_workouts: null }, relie), { etat: "reliee", nom: "COROS", manque: [] });
  });

  await test("pas encore : l'API dit « non reliée », ou reliée mais les activités ne sont pas téléchargées", () => {
    assert.deepEqual(liaisonDe("coros", { coros_sync_activities: false }, relie), { etat: "pasEncore", nom: "COROS", manque: ["activites"] });
    // Carte non reliée : des cases restées cochées ne valent rien.
    assert.deepEqual(liaisonDe("coros", corosOk, { coros_connected: false }), { etat: "pasEncore", nom: "COROS", manque: ["connexion"] }, "une carte non reliée passe pour reliée sur la foi de ses cases");
    assert.deepEqual(liaisonDe("coros", {}, { coros_connected: false }), { etat: "pasEncore", nom: "COROS", manque: ["connexion"] });
  });

  await test("INCONNU sans booléen : champ absent, null, texte, réponse vide — jamais « pas reliée » par défaut", () => {
    for (const a of [null, undefined, {}, { coros_sync_activities: null }, { coros_sync_activities: "true" }, { coros_sync_activities: 1 }] as (Record<string, unknown> | null | undefined)[])
      for (const c of [null, undefined, {}, { coros_connected: "false" }, { coros_connected: null }, { coros_connected: true }] as (Record<string, unknown> | null | undefined)[])
        assert.deepEqual(liaisonDe("coros", a, c), { etat: "inconnu", nom: "COROS", manque: [] }, `${JSON.stringify(a)} / ${JSON.stringify(c)}`);
    // Les champs d'une AUTRE marque ne disent rien de celle-ci.
    assert.equal(liaisonDe("suunto", corosOk, { coros_connected: true }).etat, "inconnu", "la COROS reliée fait passer une Suunto pour reliée");
  });

  await test("Apple Watch, « pas de montre », rien de choisi : aucun verdict (aucune carte chez intervals.icu)", () => {
    const tout = Object.fromEntries(Object.values(CHAMPS_LIAISON).flatMap((c) => [[c.activites, true], [c.connectee, true]]));
    for (const m of ["apple", "aucune", null] as const) assert.deepEqual(liaisonDe(m, tout, tout), { etat: "inconnu", nom: null, manque: [] }, String(m));
  });

  await test("Polar : aucune case d'envoi, donc jamais « envoi » manquant ; Wahoo : jamais « santé » manquante", () => {
    assert.equal(CHAMPS_LIAISON.polar.envoi, null);
    assert.deepEqual(liaisonDe("polar", { polar_sync_activities: true, polar_download_wellness: true, polar_upload_workouts: false }, { polar_connected: true }), { etat: "reliee", nom: "Polar", manque: [] });
    assert.equal(CHAMPS_LIAISON.wahoo.sante, null);
  });

  await test("Garmin : la connexion lue est celle qui porte les activités (« health »), ses cases sont préfixées `icu_`", () => {
    const g = { icu_garmin_sync_activities: true, icu_garmin_download_wellness: true, icu_garmin_upload_workouts: true };
    assert.equal(liaisonDe("garmin", g, { garmin_health_connected: true, garmin_training_connected: false }).etat, "reliee");
    assert.equal(liaisonDe("garmin", g, { garmin_health_connected: false, garmin_training_connected: true }).etat, "pasEncore");
    assert.equal(liaisonDe("garmin", { garmin_sync_activities: true }, { garmin_health_connected: true }).etat, "inconnu", "un champ Garmin sans préfixe `icu_` est lu");
    // L'accord « training » seul (envoi des séances) ne dit pas que les activités arrivent.
    assert.equal(liaisonDe("garmin", g, { garmin_training_connected: true }).etat, "inconnu", "la connexion « training » passe pour celle des activités");
  });

  await test("« Autre marque » : la première que l'API dit reliée répond, avec SON nom ; sinon aucun verdict", () => {
    assert.deepEqual(liaisonDe("autre", { wahoo_sync_activities: true, wahoo_upload_workouts: true }, { wahoo_connected: true }), { etat: "reliee", nom: "Wahoo", manque: [], envoi: true });
    assert.deepEqual(liaisonDe("autre", { zepp_sync_activities: true, zepp_upload_workouts: false }, { zepp_connected: true }), { etat: "reliee", nom: "Amazfit", manque: ["envoi"] });
    assert.deepEqual(liaisonDe("autre", { huawei_sync_activities: false }, { huawei_connected: false }), { etat: "inconnu", nom: null, manque: [] }, "« autre marque » conclut « pas reliée » sans savoir laquelle");
  });

  await test("les champs d'envoi sont ceux de la table qui sert à envoyer les séances ; chaque marque à relier est couverte", () => {
    const envoi = new Set<string>(DESTINATIONS_MONTRE.map((d) => d.actif));
    for (const [id, c] of Object.entries(CHAMPS_LIAISON)) if (c.envoi) assert.ok(envoi.has(c.envoi), `${id} : ${c.envoi} n'est pas un champ d'envoi connu`);
    for (const m of MARQUES) if (m.chemin === "connexion" && m.id !== "autre") {
      const c = CHAMPS_LIAISON[m.id as keyof typeof CHAMPS_LIAISON];
      assert.ok(c, `${m.id} : aucune lecture de sa carte`);
      assert.equal(c.nom, m.nom);
      // Une marque annoncée « reçoit la séance » a un champ d'envoi, et l'inverse (Polar).
      assert.equal(!!c.envoi, m.recoit, `${m.id} : « reçoit » et champ d'envoi ne concordent pas`);
    }
  });

  console.log("\nLA PAGE CONNEXIONS");

  await test("l'adresse s'ouvre sur la carte de la marque seulement là où intervals.icu l'a écrit (Garmin, Polar)", () => {
    assert.equal(PAGE_CONNEXIONS, "https://intervals.icu/settings/connections");
    assert.equal(adresseConnexions("garmin"), "https://intervals.icu/settings/connections?services=garmin");
    assert.equal(adresseConnexions("polar"), "https://intervals.icu/settings/connections?services=polar");
    for (const m of ["coros", "suunto", "autre", "apple", null] as const) assert.equal(adresseConnexions(m), PAGE_CONNEXIONS, `${m} : une valeur de « services » jamais écrite par intervals.icu est envoyée`);
    assert.match(code("src/components/intervals/GestesMontre.tsx"), /<a href=\{adresseConnexions\(m\.id\)\} target="_blank" rel="noopener noreferrer" onClick=\{onPartir\}/, "le bouton n'ouvre plus la carte de la marque");
    // Une seule adresse dans l'application : `/settings#connections` n'est écrite dans aucune source d'intervals.icu.
    const sync = code("src/app/dashboard/sync/page.tsx");
    assert.doesNotMatch(sync, /intervals\.icu\/settings#connections/);
    // 25/12/2026 : la page n'écrit plus AUCUNE adresse d'intervals.icu. Son étape générique (et son lien vers la
    // page Connexions) a laissé la place à la carte par marque, dont le bouton est vérifié ci-dessus.
    assert.doesNotMatch(sync, /intervals\.icu\/settings|PAGE_CONNEXIONS|adresseConnexions/, "la page Sync Montre écrit de nouveau sa propre adresse de la page Connexions");
  });

  console.log("\nLA ROUTE ET LA CARTE");

  await test("la route lit la liaison à la demande (`?marque=`), sans boucle, et NE RÈGLE RIEN chez intervals.icu", () => {
    const r = code("src/app/api/watch/status/route.ts");
    assert.match(r, /const marque = marqueConnue\(new URL\(req\.url\)\.searchParams\.get\("marque"\)\);/, "la marque n'est plus validée contre la liste connue");
    assert.match(r, /if \(marque\) \{[\s\S]{0,700}\/connections`[\s\S]{0,900}liaison = liaisonDe\(marque, a, connexions\);\s*\}/, "la liaison est lue sans qu'on la demande (un appel de plus à chaque affichage)");
    assert.match(r, /if \(rc\.ok\) \{ const c = await rc\.json\(\); if \(c && typeof c === "object"\) connexions = c as Record<string, unknown>; \}/, "une lecture refusée des connexions passe pour « non reliée »");
    assert.match(r, /\.\.\.\(liaison \? \{ liaison \} : \{\}\),/);
    // Un refus de `/connections` (401, 403, 404) laisserait la carte muette pour toujours : il est journalisé, pas un incident passager.
    assert.match(r, /else if \(rc\.status < 500 && !estErreurTransitoire\(null, rc\.status\)\) await journaliserEchecUneFois\(null, \{ source: "montre-liaison", userId: user\.id, url: "\/api\/watch\/status", message: `Lecture des connexions intervals\.icu refusée : HTTP \$\{rc\.status\}` \}\);/, "le refus de la lecture des connexions est muet");
    assert.doesNotMatch(r, /method: "(PUT|POST|PATCH|DELETE)"/, "la route d'état écrit chez intervals.icu");
    assert.doesNotMatch(code("src/lib/watch/liaison.ts"), /fetch|method:/, "la règle n'est plus pure");
  });

  await test("la carte demande à l'affichage, au retour et sur « C'est fait » ; aucun minuteur", () => {
    const c = code("src/components/intervals/CarteRelierMontre.tsx");
    assert.match(c, /useEffect\(\(\) => \{ marqueCourante\.current = marque; setRevoir\(false\); void verifier\(marque\); \}, \[marque, verifier\]\);/, "la carte n'interroge plus à l'affichage ni au changement de marque");
    assert.match(c, /const chercher = \(\) => \{ relancerImport\(\); setCherche\(true\); void verifier\(marqueCourante\.current\); \};/, "le retour sur l'onglet ne vérifie plus la montre");
    assert.match(c, /onFait=\{\(\) => \{ relancerImport\(\); setCherche\(true\); void verifier\(marque\); \}\}/, "« C'est fait » ne vérifie plus la montre");
    assert.doesNotMatch(c, /setInterval|setTimeout/, "la carte sonde intervals.icu en boucle");
    assert.match(c, /if \(!id \|\| id === "apple"\) \{ setLiaison\(null\); return; \}/, "l'Apple Watch déclenche un appel sans objet");
    assert.match(c, /fetch\(`\/api\/watch\/status\?marque=\$\{id\}`, \{ cache: "no-store" \}\)/);
    // Seul un verdict bien formé est retenu ; une réponse en retard sur un changement de marque est jetée.
    assert.match(c, /if \(l && \(l\.etat === "reliee" \|\| l\.etat === "pasEncore"\) && Array\.isArray\(l\.manque\)\) lue = l as Liaison;/, "un état inconnu ou mal formé est affiché comme un verdict");
    assert.match(c, /if \(moi === tour\.current\) setLiaison\(lue\);/, "la réponse d'une autre marque s'affiche");
  });

  await test("reliée : la carte le dit et replie ses étapes, sauf s'il manque une case ; pas encore : elle dit quoi regarder ; sinon le texte d'attente", () => {
    const c = code("src/components/intervals/CarteRelierMontre.tsx");
    assert.match(c, /const etapes = !reliee \|\| revoir \|\| \(lue\?\.manque\.some\(\(x\) => envoiCompris \|\| \(x !== "envoi" && x !== "accordEnvoi"\)\) \?\? false\);/, "les étapes restent ouvertes sous « ta montre est reliée », ou se replient alors qu'une case manque");
    assert.match(c, /\{m && etapes && <GestesMontre /);
    assert.match(c, /\{m && !etapes && \(\s*<button type="button" onClick=\{\(\) => setRevoir\(true\)\}[^>]*>\{tr\("mRevoir"\)\}<\/button>/, "les étapes repliées ne se rouvrent plus");
    assert.match(c, /\{reliee && nom \? tr\("mRelieeTitre", \{ m: nom \}\) : /, "le titre demande encore de relier une montre reliée");
    assert.match(c, /\{reliee && nom \? tr\("mAutoriseSeul"\) : tr\("mAutorise"\)\}/, "« Dernière étape » reste au-dessus d'une montre reliée");
    // L'envoi vers la montre n'est annoncé que si l'API l'a DIT (`envoi: true`), jamais sur l'absence d'un manque.
    assert.match(c, /\{lue\.envoi === true && envoiCompris \? ` \$\{tr\("mRelieeEnvoi"\)\}` : ""\}/, "l'envoi des séances est annoncé sans que l'API l'ait dit");
    assert.equal(c.split('tr("mRelieeEnvoi")').length, 2, "l'envoi est annoncé à un second endroit de la carte");
    assert.doesNotMatch(c, /!lue\.manque\.includes/, "une affirmation est déduite de l'absence d'un manque");
    assert.match(c, /\{lue\.manque\.includes\("sante"\) && <p [^>]*>\{tr\("mManqueSante", \{ m: nom \}\)\}<\/p>\}/);
    assert.match(c, /\{envoiCompris && lue\.manque\.includes\("envoi"\) && <p [^>]*>\{tr\("mManqueEnvoi", \{ m: nom \}\)\}<\/p>\}/);
    // Accord non donné (Garmin « training ») : son texte à lui, pas celui d'une case décochée.
    assert.match(c, /\{envoiCompris && lue\.manque\.includes\("accordEnvoi"\) && <p [^>]*>\{tr\("mManqueAccordEnvoi", \{ m: nom \}\)\}<\/p>\}/, "l'accord d'envoi manquant n'est pas dit, ou l'est avec le texte d'une case décochée");
    // « Pas encore » : dit AVANT les étapes (son texte les annonce « ci-dessous »), et À LA PLACE de « Déjà fait ? Tu n'as rien à faire ».
    assert.match(c, /\) : lue\?\.etat === "pasEncore" && nom \? \(\s*<p role="status"[^>]*>\s*\{tr\(lue\.manque\.includes\("connexion"\) \? "mPasConnexion" : "mPasActivites", \{ m: nom \}\)\}\s*<\/p>\s*\) : \(\s*<p [^>]*>\{tr\("mDejaReliee"\)\}<\/p>\s*\)\}/,
      "« pas encore reliée » s'affiche sous « Déjà fait ? Tu n'as rien à faire », ou n'est plus dit");
    const rang = ['"mPasConnexion" : "mPasActivites"', "<GestesMontre ", 'tr("mVerifie")'].map((x) => c.indexOf(x));
    assert.ok(rang.every((i) => i > 0) && rang[0] < rang[1] && rang[1] < rang[2], `« pas encore » doit précéder les étapes qu'il annonce « ci-dessous » : ${rang.join(", ")}`);
    assert.equal(c.split('"mPasConnexion"').length, 2, "« pas encore » est dit deux fois dans la carte");
    // Sous les étapes : la vérification en cours ; le texte d'attente seulement quand intervals.icu n'a rien dit.
    assert.match(c, /liaison === "verifie" \? \(\s*<p role="status"[^>]*>\{tr\("mVerifie"\)\}<\/p>\s*\) : cherche && !lue && !autre \? \(\s*<p role="status"[^>]*>\{tr\("mCherche"\)\}<\/p>/,
      "le texte d'attente s'affiche sous un verdict, ou la vérification n'est plus annoncée");
    // La carte reste affichée tant qu'aucune séance n'est arrivée : c'est la page qui la retire, pas le verdict.
    assert.doesNotMatch(c, /if \(reliee\) return null/);
  });

  console.log("\nL'ÉTAPE DE L'INSCRIPTION ET LE GUIDE");

  await test("étape 4 : une phrase, l'encadré ENTIER, le bouton, puis le secours ; plus court qu'avant", () => {
    const e = code("src/app/onboarding/EtapeMontre.tsx");
    const ordre = ['tr("mOAuthIntro")', "<DonneesDemandees", "onClick={onOAuth}", 'tr("mEnsuite"', 'tr("mPasDeCompte")'].map((x) => e.indexOf(x));
    assert.ok(ordre.every((i) => i > 0) && ordre.every((i, n) => n === 0 || i > ordre[n - 1]), `ordre de l'étape : ${ordre.join(", ")}`);
    // L'encadré exigé par la clause 5.2 n'est ni replié ni raccourci : chaque ligne est rendue.
    const d = code("src/components/intervals/DonneesDemandees.tsx");
    assert.doesNotMatch(d, /<details|hidden|sr-only|line-clamp/, "l'encadré « ce que Pacevo demande » est replié ou masqué");
    for (const k of Object.keys(TEXTES_DONNEES_DEMANDEES.fr)) assert.ok(d.includes(`{t.${k}}`), `l'encadré n'affiche plus « ${k} »`);
    // Avant le bouton (hors encadré), 62 mots en français le 22/12/2026 (deux paragraphes) : une phrase et demie désormais.
    for (const l of LANGUES) assert.ok(mots(OB[l].mOAuthIntro) <= 40, `${l} : ${mots(OB[l].mOAuthIntro)} mots avant l'encadré`);
    for (const l of LANGUES) assert.ok(mots(OB[l].mPasDeCompte) <= 30, `${l} : le secours fait ${mots(OB[l].mPasDeCompte)} mots`);
  });

  await test("les textes ne promettent que le vrai : « si » la montre n'est pas reliée, aucun bouton d'intervals.icu cité, aucun mot de partenariat", () => {
    const si = { fr: /^Pacevo enregistre tes réponses avant d'ouvrir intervals\.icu\. Si ta /, en: /\. If your /, de: /\. Falls deine /, es: /\. Si tu /, pt: /\. Se o teu / };
    for (const l of LANGUES) {
      for (const k of ["mEnsuite", "mEnsuiteAutre"]) assert.match(OB[l][k], si[l], `${l}.${k} annonce un geste restant à celui dont la montre est déjà reliée`);
      // Le libellé du bouton de création de compte chez intervals.icu n'a pas été vu connecté, dans aucune langue.
      assert.doesNotMatch(OB[l].mOAuthIntro + OB[l].mPasDeCompte, /Créer un compte gratuit|Create a free account/, `${l} : un bouton d'intervals.icu est cité sans avoir été vu`);
      for (const k of ["mOAuthIntro", "mPasDeCompte", "mReliee", "mRelieeTitre", "mPasConnexion", "mPasActivites", "mManqueAccordEnvoi"])
        assert.doesNotMatch(OB[l][k], /partenaire|officiel|certifi|approuv|partner|official|certified|offiziell|zertifiziert|oficial|certificad|parceiro/i, `${l}.${k} laisse croire à un partenariat`);
      // Une seule graphie du service dans ces textes.
      for (const k of ["mOAuthIntro", "w1Open", "mVerifie", "mReliee", "mPasConnexion", "mPasActivites", "mManqueAccordEnvoi"]) assert.doesNotMatch(OB[l][k], /Intervals\.icu(?! Companion)/, `${l}.${k} : « Intervals.icu » avec une majuscule`);
    }
  });

  await test("chaque texte de la carte existe dans les cinq langues, avec la marque là où le français la cite", () => {
    const CLES = ["mVerifie", "mRelieeTitre", "mReliee", "mRelieeEnvoi", "mManqueSante", "mManqueEnvoi", "mManqueAccordEnvoi", "mPasConnexion", "mPasActivites", "mRevoir", "mAutoriseSeul", "wLater"];
    for (const l of LANGUES) for (const k of CLES) {
      const v = OB[l][k];
      assert.ok(typeof v === "string" && v.trim().length > 3, `${l}.${k} manque`);
      assert.equal(v.split("{m}").length, OB.fr[k].split("{m}").length, `${l}.${k} : {m} mal recopiée`);
      if (l !== "fr") assert.notEqual(v, OB.fr[k], `${l}.${k} est resté en français`);
    }
    for (const k of ["mRelieeTitre", "mReliee", "mManqueSante", "mManqueEnvoi", "mManqueAccordEnvoi", "mPasConnexion", "mPasActivites"]) assert.ok(OB.fr[k].includes("{m}"), `${k} ne nomme plus la montre`);
    // La case citée est celle que les étapes demandent de cocher, mot pour mot.
    const cases: [string, string][] = [["mManqueSante", "w1Perm2"], ["mPasActivites", "w1Perm1"]];
    for (const l of LANGUES) for (const [msg, perm] of cases) assert.ok(OB[l][msg].replace(/\u00a0/g, " ").includes(OB[l][perm]), `${l}.${msg} ne cite pas la case « ${OB[l][perm]} » des étapes`);
    // Chaque proposition d'une phrase a son booléen (3e relecture du 23/12/2026) :
    //  · « envoi activé » ne dit que le RÉGLAGE lu chez intervals.icu, pas que Pacevo envoie (le coureur a pu refuser à
    //    Pacevo l'accès au calendrier : la carte reste affichée et aucune séance ne part) ;
    //  · « accord d'envoi non donné » ne rassure pas sur les sorties : la carte ne s'affiche que si AUCUNE n'est arrivée.
    for (const l of LANGUES) {
      assert.match(OB[l].mRelieeEnvoi, /^(Dans|In|En|No) intervals\.icu/, `${l}.mRelieeEnvoi ne dit plus que c'est le réglage d'intervals.icu`);
      assert.doesNotMatch(OB[l].mRelieeEnvoi, /tes séances|your sessions|deiner Einheiten|tus sesiones|tuas sessões|Pacevo/i, `${l}.mRelieeEnvoi promet l'envoi des séances du coureur`);
      assert.doesNotMatch(OB[l].mManqueAccordEnvoi, /sorties|\bruns?\b|Läufe|salidas|saídas|arrivent|arrive\b|kommen an|llegan\b|chegam\b/i, `${l}.mManqueAccordEnvoi affirme que les sorties arrivent`);
    }
    // La carte n'existe que tant qu'aucune séance n'est arrivée : c'est ce qui rend « tes sorties arrivent » faux.
    assert.match(code("src/app/dashboard/sync/page.tsx"), /const carteMontre = derniereSeance === null && /, "la carte s'affiche aussi après une première séance : relire ses textes");
    // « Activités non téléchargées » ne se dit que d'une montre que l'API dit RELIÉE : le texte le dit, et ne redemande pas de la relier.
    const DIT: Record<(typeof LANGUES)[number], [RegExp, RegExp]> = {
      fr: [/est reliée à intervals\.icu/, /Relie-la|ci-dessous/], en: [/is linked to intervals\.icu/, /Link it|below/], de: [/ist mit intervals\.icu verbunden/, /Verbinde sie|unten/],
      es: [/está vinculado a intervals\.icu/, /Vincúlalo|abajo/], pt: [/está ligado ao intervals\.icu/, /Liga-o|abaixo/],
    };
    for (const l of LANGUES) {
      assert.match(OB[l].mPasActivites, DIT[l][0], `${l}.mPasActivites ne dit plus que la montre est reliée`);
      assert.doesNotMatch(OB[l].mPasActivites, DIT[l][1], `${l}.mPasActivites redemande de relier une montre reliée`);
      // « Pas encore reliée » renvoie aux étapes, affichées juste dessous.
      assert.match(OB[l].mPasConnexion, DIT[l][1], `${l}.mPasConnexion ne renvoie plus aux étapes`);
    }
  });

  await test("barre du bas : « sans montre » seulement quand aucune marque n'est choisie", () => {
    assert.match(code("src/app/onboarding/page.tsx"), /\{loading \? tr\("saving"\) : marque \? tr\("wLater"\) : tr\("wSkip2"\)\}/, "« Terminer sans montre » s'affiche à celui qui vient de choisir sa montre");
  });

  await test("Sync Montre : autoriser d'abord, relier ensuite ; plus de guide en étapes ni d'étape « crée un compte »", () => {
    const s = code("src/app/dashboard/sync/page.tsx");
    // 25/12/2026 : l'ordre ne tient plus à la place de deux blocs dans un guide. Les gestes par marque n'existent
    // qu'UNE FOIS Pacevo autorisé (`configured === true`), en haut de page comme dans l'onglet « Ma montre ».
    assert.match(s, /const carteMontre = derniereSeance === null && configured === true && accesActivites;/, "les gestes s'affichent avant l'autorisation");
    assert.match(s, /\{configured === true && !carteMontre && \(\s*autreMontre\s*\? <CarteRelierMontre /, "onglet « Ma montre » : les gestes s'affichent sans autorisation, ou en double de la carte du haut");
    assert.equal(s.split("<CarteRelierMontre ").length - 1, 2, "la carte par marque s'affiche ailleurs que prévu");
    assert.doesNotMatch(s, /d\["(s1|s2|wiz)\.[\w.]+"\]/, "le guide en étapes, ou l'étape « crée un compte », est revenu");
    const dict = readFileSync("src/app/dashboard/sync/syncI18n.tsx", "utf8");
    assert.doesNotMatch(dict, /"(s1|s2|wiz)\.[\w.]+":/, "des textes du guide en étapes traînent dans le dictionnaire");
    // L'Apple Watch garde ses explications : dans les gestes de sa marque, plus dans un pavé gris sous une étape générique.
    const g = code("src/components/intervals/GestesMontre.tsx");
    for (const k of ["mAppleIntro", "mAppleEnvoiTxt", "mApple4"]) assert.ok(g.includes(`tr("${k}")`), `${k} n'est plus affiché dans les gestes Apple Watch`);
  });

  console.log("\nÉTAPE 4 REPRISE AVEC CYPRIEN (24/12/2026)");

  await test("barre du bas : la sortie « plus tard » n'est plus un bouton à la place de « Continuer », sauf si le bouton vert manque", () => {
    const p = code("src/app/onboarding/page.tsx");
    assert.match(p, /onClick=\{handleFinish\} disabled=\{loading\}\s+className=\{marque && boutonMontre \? LIEN_SORTIE : "btn-secondary justify-center disabled:opacity-60"\}/, "la sortie « plus tard » est un bouton là où les autres étapes mettent « Continuer », ou un simple lien alors qu'aucun bouton vert n'existe");
    // La page ne suppose pas que le bouton vert existe : c'est l'étape qui le lui dit, liaison indisponible comprise.
    assert.match(p, /const \[boutonMontre, setBoutonMontre\] = useState\(false\)/, "la page suppose le bouton vert présent avant de le savoir");
    assert.match(p, /onBoutonPret=\{setBoutonMontre\}/);
    const etape = code("src/app/onboarding/EtapeMontre.tsx");
    assert.match(etape, /setOauth\(s\?\.oauth === true\); onBoutonPret\(s\?\.oauth === true\);/, "l'étape ne dit plus à la page si « Autoriser Pacevo » existe");
    assert.match(etape, /\.catch\(\(\) => \{ if \(actif\) \{ setOauth\(false\); onBoutonPret\(false\); \} \}\)/, "réseau coupé : la page croit encore le bouton vert présent");
    const lien = /const LIEN_SORTIE = "([^"]*)"/.exec(p)?.[1] ?? "";
    assert.ok(/\bunderline\b/.test(lien) && !/\bbtn-|\bborder\b|\bbg-/.test(lien), `la sortie ressemble encore à un bouton : ${lien}`);
    assert.match(lien, /\bmin-h-11\b/, "la sortie fait moins de 44 px de haut sous le doigt");
    assert.match(code("src/app/onboarding/EtapeMontre.tsx"), /onClick=\{onOAuth\} disabled=\{oauthEnCours\} className="btn-brand [^"]*"/, "« Autoriser Pacevo » n'est plus le bouton vert de l'étape");
    const vert = /onClick=\{onOAuth\} disabled=\{oauthEnCours\} className="([^"]*)"/.exec(code("src/app/onboarding/EtapeMontre.tsx"))?.[1] ?? "";
    assert.ok(/\bw-full\b/.test(vert) && /\bsm:w-auto\b/.test(vert), `« Autoriser Pacevo » : toute la largeur sur téléphone, sa largeur propre sur ordinateur (${vert})`);
  });

  await test("le navigateur déjà connecté est prévenu AVANT le bouton, après l'encadré ; la suite et le secours viennent après", () => {
    const e = code("src/app/onboarding/EtapeMontre.tsx");
    const ordre = ["<DonneesDemandees", '{tr("mDejaConnecte")}</p>', "onClick={onOAuth}", 'tr("mEnsuite"', 'tr("mPasDeCompte")'].map((x) => e.indexOf(x));
    assert.ok(ordre.every((i) => i > 0) && ordre.every((i, n) => n === 0 || i > ordre[n - 1]), `ordre autour du bouton : ${ordre.join(", ")}`);
    const classes = /<p className="([^"]*)">\{tr\("mDejaConnecte"\)\}<\/p>/.exec(e)?.[1];
    assert.ok(classes !== undefined && !/hidden|sr-only|line-clamp|invisible/.test(classes), `l'avertissement n'est plus un paragraphe visible : ${classes}`);
    // Clause 5.2, au SITE D'APPEL : l'encadré suit la phrase sans condition ni repli, pour toutes les marques
    // (un `{m.recoit && <DonneesDemandees…}` l'ôterait à Polar, un `<details>` le replierait, sans rien rougir ailleurs).
    assert.match(e, /\{tr\("mOAuthIntro"\)\}<\/p>\s*<DonneesDemandees sansCadre \/>/, "l'encadré n'est plus rendu tel quel, juste après la phrase, pour toutes les marques");
    assert.equal((e.match(/tr\("mDejaConnecte"\)/g) ?? []).length, 1, "l'avertissement est affiché deux fois");
    const consigne = { fr: /Déconnecte-toi d'abord d'intervals\.icu/, en: /Log out of intervals\.icu first/, de: /Melde dich dort zuerst ab/, es: /Cierra primero la sesión en intervals\.icu/, pt: /Termina primeiro a sessão no intervals\.icu/ };
    for (const l of LANGUES) assert.match(OB[l].mDejaConnecte, consigne[l], `${l} : le coureur ne sait plus quoi faire si ce n'est pas son compte`);
    for (const l of LANGUES) {
      assert.match(OB[l].mDejaConnecte, /intervals\.icu/, `${l} : l'avertissement ne nomme pas intervals.icu`);
      assert.doesNotMatch(OB[l].mDejaConnecte, /Intervals\.icu/, `${l} : « Intervals.icu » avec une majuscule`);
      assert.ok(mots(OB[l].mDejaConnecte) <= 30, `${l} : l'avertissement fait ${mots(OB[l].mDejaConnecte)} mots`);
    }
    assert.match(OB.fr.mDejaConnecte, /déjà connecté à intervals\.icu, c'est ce compte-là qui sera relié/, "l'avertissement ne dit plus quel compte sera relié");
  });

  await test("le titre parle de la montre, la phrase présente intervals.icu, le secours cite le vrai onglet", () => {
    for (const l of LANGUES) {
      assert.doesNotMatch(OB[l].mEtape3OAuth, /intervals/i, `${l} : le titre commence par un service que le coureur ne connaît pas`);
      assert.match(OB[l].mEtape3OAuth, /Pacevo/, `${l} : le titre ne dit plus à quoi la montre est reliée`);
      assert.match(OB[l].mOAuthIntro, /intervals\.icu/, `${l} : plus rien ne présente intervals.icu avant l'encadré`);
      // Le libellé RÉEL de l'onglet, lu dans le menu : un onglet mal nommé ne se trouve pas.
      assert.ok(OB[l].mPasDeCompte.includes(T[l]["nav.sync"]), `${l} : le secours ne cite pas l'onglet « ${T[l]["nav.sync"]} »`);
      // « Ici » était faux deux fois : on n'est pas encore parti, et le retour se fait sur Sync Montre.
      assert.doesNotMatch(OB[l].mPasDeCompte, /\b(ici|here|hierher|aquí|aqui)\b/i, `${l} : le secours dit encore « ici »`);
      assert.match(OB[l].d4, /la plupart|most|meisten|mayoría|maioria/, `${l} : le sous-titre promet l'envoi des séances à toutes les montres (faux pour Polar)`);
      // Avec une Apple Watch, il faut ouvrir l'app Companion après la séance : rien n'arrive « tout seul ».
      assert.doesNotMatch(OB[l].d4, /toutes seules|on their own|von selbst|solas|sozinh/, `${l} : le sous-titre promet des sorties qui arrivent toutes seules`);
      // Le titre dit « relie ta montre » : la phrase d'avant le bouton annonce donc le second geste, au retour.
      assert.match(OB[l].mOAuthIntro, { fr: /Au retour, .*ajouter ta montre, si besoin/, en: /Back in Pacevo, .*add your watch there, if needed/, de: /Danach .*bei Bedarf, wie du deine Uhr dort hinzufügst/, es: /A la vuelta, .*añadir allí tu reloj, si hace falta/, pt: /Depois, .*adicionar lá o relógio, se for preciso/ }[l], `${l} : autoriser semble suffire à relier la montre`);
      for (const k of ["mEnsuite", "mEnsuiteAutre", "mEnsuiteApple"] as const) assert.match(OB[l][k].split(". ")[0], /intervals\.icu/, `${l}.${k} : « avant de partir » ne dit pas d'où`);
      assert.match(OB[l].mPasDeCompte, { fr: /autoriser Pacevo/, en: /authorise Pacevo/, de: /Pacevo erlauben/, es: /autorizar a Pacevo/, pt: /autorizar o Pacevo/ }[l], `${l} : le secours ne dit plus quoi faire dans l'onglet`);
    }
    for (const k of ["mEnsuite", "mEnsuiteAutre", "mEnsuiteApple"] as const) assert.doesNotMatch(OB.fr[k], /départ/, `${k} : « départ » se lit comme un départ de course`);
  });

  await test("au questionnaire, la grille ne promet plus « les étapes de ta marque » ; l'encadré n'est plus une boîte dans la boîte", () => {
    assert.match(code("src/app/onboarding/EtapeMontre.tsx"), /<GrilleMarques [^>]*\bsansAide \/>/, "l'aide fausse est revenue au questionnaire");
    const g = code("src/components/intervals/GrilleMarques.tsx");
    assert.match(g, /\{!sansAide && <p id=\{`\$\{cid\}-marque-a`\}/, "l'aide s'affiche même quand on la retire");
    assert.match(g, /aria-describedby=\{sansAide \? undefined : `\$\{cid\}-marque-a`\}/, "le groupe renvoie à une aide qui n'existe plus");
    // La carte « Relie ta montre », elle, garde l'aide : ses gestes dépendent bien de la marque.
    assert.doesNotMatch(code("src/components/intervals/CarteRelierMontre.tsx"), /sansAide/, "la carte « Relie ta montre » a perdu son aide");
    assert.match(code("src/app/onboarding/EtapeMontre.tsx"), /<DonneesDemandees sansCadre \/>/, "l'encadré a retrouvé son cadre dans la carte de l'étape");
    const d = code("src/components/intervals/DonneesDemandees.tsx");
    const sans = /sansCadre \? "([^"]*)" : "([^"]*)"\} leading-relaxed/.exec(d);
    assert.ok(sans, "les deux habillages de l'encadré sont introuvables");
    assert.ok(/text-\[13px\]/.test(sans![1]) && !/max-w-prose|rounded|bg-|\bp-3\b/.test(sans![1]), `sans cadre : ${sans![1]}`);
    assert.ok(/text-xs/.test(sans![2]) && /max-w-prose/.test(sans![2]) && /rounded-xl border/.test(sans![2]), "la page Synchro a perdu l'habillage qu'elle avait");
    // Clause 5.2 : `sansCadre` ne change QUE l'habillage. Signature, type, et les deux ternaires de classes : aucune ligne
    // de l'encadré ne peut dépendre de lui (un `{!sansCadre && <li>…}` retirerait une portée de l'inscription sans rien rougir).
    assert.equal((d.match(/sansCadre/g) ?? []).length, 4, "`sansCadre` sert ailleurs que dans l'habillage de l'encadré");
    assert.equal((d.match(/sansCadre \? "/g) ?? []).length, 2);
    // Français : pas de « : » ni de « ; » seul en début de ligne sur un téléphone.
    for (const [k, v] of Object.entries(TEXTES_DONNEES_DEMANDEES.fr)) assert.doesNotMatch(v, / [:;]/, `fr.${k} : espace sécable devant une ponctuation double`);
  });

  await test("« Précédent » depuis intervals.icu : la page ressortie par le navigateur redevient utilisable", () => {
    const p = code("src/app/onboarding/page.tsx");
    assert.match(p, /if \(e\.persisted\) setLoading\(false\);[\s\S]{0,120}window\.addEventListener\("pageshow", rouvrir\)/, "une page restaurée en plein enregistrement garde ses boutons éteints");
    assert.match(p, /window\.removeEventListener\("pageshow", rouvrir\)/, "l'écouteur n'est jamais retiré");
  });

  console.log(`\n${passed} test(s) passé(s), ${fails.length} échec(s)`);
  if (fails.length) { for (const f of fails) console.log("  ✗ " + f); process.exit(1); }
}
main();
