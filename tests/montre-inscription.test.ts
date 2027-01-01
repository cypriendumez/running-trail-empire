/**
 * L'ÉTAPE MONTRE DU QUESTIONNAIRE, PAR MARQUE (12/10/2026).
 *
 * Demande de Cyprien : proposer les marques de montre, parce que l'Apple Watch demande
 * d'installer une autre application, et que le client doit pouvoir brancher sa montre
 * « très très rapidement ». Ce qui est garanti ici :
 *  · on choisit sa marque, et l'Apple Watch a son propre chemin (app iPhone + QR code) ;
 *  · Polar dit la vérité : ses sorties arrivent, aucune séance ne part vers la montre ;
 *  · plus aucune clé à coller : « Autoriser Pacevo » seulement (02/12/2026) ;
 *  · chaque texte existe dans les cinq langues.
 *
 *   npx tsx tests/montre-inscription.test.ts
 */
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { MARQUES, APP_STORE_COMPANION, marqueDe } from "../src/app/onboarding/marquesMontre";
import { OB } from "../src/app/onboarding/onboardingI18n";

let passed = 0; const fails: string[] = [];
async function test(nom: string, fn: () => void | Promise<void>) {
  try { await fn(); passed++; console.log(`  OK ${nom}`); }
  catch (e) { fails.push(`${nom} — ${(e as Error).message}`); console.log(`  ✗ ${nom}`); }
}
// Commentaires retirés SANS couper sur `://` (sinon une URL disparaît du code lu).
const code = (f: string) => readFileSync(f, "utf8").replace(/\/\*[\s\S]*?\*\//g, "")
  .split("\n").map((l) => l.replace(/(^|[^:])\/\/.*$/, "$1")).join("\n");

async function main() {
  console.log("\nOAUTH SEULEMENT — plus de clé collée (02/12/2026)");

  // 02/12/2026 : la route ne recueille plus aucune clé (conditions d'API d'intervals.icu du
  // 31/12/2026, OAuth seulement). `compteDeLaCle` et ses tests sont retirés avec elle.
  await test("la route ne recueille plus de clé : elle renvoie vers « Autoriser Pacevo »", () => {
    const src = code("src/app/api/intervals/credentials/route.ts");
    const post = src.slice(src.indexOf("export async function POST"), src.indexOf("export async function DELETE"));
    assert.ok(/code: "oauth_requis"/.test(post) && /status: 410/.test(post), "la route n'oppose plus de refus explicite au collage d'une clé");
    assert.ok(!/\.update\(|compteDeLaCle|apiKey/.test(post), "la route enregistre de nouveau une clé collée");
  });

  console.log("\nLES MARQUES — chacune son chemin");

  await test("les identifiants sont uniques et chaque logo existe dans public/", () => {
    assert.equal(new Set(MARQUES.map((m) => m.id)).size, MARQUES.length);
    for (const m of MARQUES) if (m.logo) assert.ok(existsSync(`public${m.logo}`), `logo absent : ${m.logo}`);
    // 25/12/2026 (Cyprien : « mets le logo pour chaque marque », à part Apple) : Polar restait en texte.
    assert.deepEqual(MARQUES.filter((m) => m.nom && !m.logo).map((m) => m.id), ["apple"], "une marque s'affiche en texte au milieu des logos");
  });

  await test("l'Apple Watch passe par l'app iPhone, les autres par la page Connexions", () => {
    assert.equal(marqueDe("apple")?.chemin, "companion");
    for (const id of ["garmin", "coros", "suunto", "polar", "autre"] as const) assert.equal(marqueDe(id)?.chemin, "connexion", id);
    assert.equal(marqueDe("aucune")?.chemin, "aucun");
    assert.equal(APP_STORE_COMPANION, "https://apps.apple.com/app/id6739638454");
  });

  await test("Polar ne promet aucune séance au poignet ; les autres montres, si", () => {
    assert.equal(marqueDe("polar")?.recoit, false);
    for (const id of ["garmin", "apple", "coros", "suunto", "autre"] as const) assert.equal(marqueDe(id)?.recoit, true, id);
    const src = code("src/components/intervals/GestesMontre.tsx");
    assert.ok(/\.\.\.\(m\.recoit && !sansEnvoi \? \[tr\("w1Perm4"\)\] : \[\]\)/.test(src), "la case « envoyer les entraînements » s'affiche aussi pour Polar");
    assert.ok(/\{!m\.recoit && \([\s\S]{0,200}tr\("mPolar"\)/.test(src), "Polar ne dit plus que la montre ne reçoit pas les séances");
    assert.ok(/\{!m\.recoit && \([\s\S]{0,200}tr\("mPolar"\)[\s\S]*onClick=\{onOAuth\}/.test(code("src/app/onboarding/EtapeMontre.tsx")), "Polar n'est plus prévenue AVANT d'autoriser");
  });

  console.log("\nL'ÉCRAN — un seul code, un QR code pour l'iPhone");

  await test("le questionnaire ne propose plus de clé à coller, ni de champ Athlete ID", () => {
    const src = code("src/app/onboarding/EtapeMontre.tsx");
    assert.ok(!/\/api\/intervals\/credentials|apiKey|etatCle|formulaireCle/.test(src), "le questionnaire recueille de nouveau une clé API");
    assert.ok(!/athleteId|Athlete ID|w3IdNote/.test(src), "un champ Athlete ID est revenu dans l'étape Montre");
    assert.ok(!/watchAthleteId|w3IdNote/.test(code("src/app/onboarding/page.tsx")), "la page garde un reste de l'ancien formulaire à deux codes");
  });

  await test("l'Apple Watch a un bouton App Store ET un QR code (ordinateur seulement)", () => {
    const src = code("src/components/intervals/GestesMontre.tsx");
    assert.ok(/<QrSvg texte=\{APP_STORE_COMPANION\}/.test(src), "le QR code ne mène plus à l'app");
    assert.ok(/hidden items-center gap-3 sm:flex">\s*<QrSvg/.test(src), "le QR code s'affiche aussi sur téléphone, où il ne sert à rien");
    for (const k of ["mApple1", "mApple2", "mApple3", "mApple4"]) assert.ok(src.includes(`tr("${k}")`), `réglage Companion absent : ${k}`);
  });

  await test("un seul geste avant de partir : autoriser, sans étape « crée ton compte » ni « relie ta montre » (22/12/2026)", () => {
    const src = code("src/app/onboarding/EtapeMontre.tsx");
    assert.ok(!/intervals\.icu\/(signup|settings)|setSous/.test(src), "l'étape Montre renvoie de nouveau vers intervals.icu avant l'autorisation");
    assert.equal((src.match(/onClick=/g) ?? []).length, 1, "un autre bouton s'est ajouté à « Autoriser Pacevo »");
    assert.ok(/tr\("mPasDeCompte"\)/.test(src), "la personne sans compte intervals.icu n'est plus guidée");
    assert.ok(/oauth\/start\?retour=inscription\$\{marque \? `&marque=\$\{marque\}` : ""\}/.test(code("src/app/onboarding/page.tsx")), "la marque choisie ne part plus avec l'autorisation");
  });

  await test("la page délègue l'étape à EtapeMontre et propose « Terminer » sans montre", () => {
    const src = code("src/app/onboarding/page.tsx");
    assert.ok(/<EtapeMontre tr=\{tr\} cid=\{cid\} marque=\{marque\}/.test(src), "la page n'affiche plus l'étape par marque");
    // `watchSaved` (clé enregistrée) a disparu avec le collage de clé le 02/12/2026.
    assert.ok(/\) : marque === "aucune" \? \(/.test(src), "« Je n'ai pas de montre » ne mène plus à « Terminer »");
    // Une phrase peut citer deux fois la même variable (« ton compte {m} ») : toutes remplacées.
    assert.ok(/s\.split\(`\{\$\{key\}\}`\)\.join\(String\(v\[key\]\)\)/.test(src), "tr() ne remplace plus qu'une occurrence");
  });

  await test("l'envoi Apple Watch est expliqué AVANT et APRÈS la connexion, avec la recette d'automatisation", () => {
    // Cyprien, 12/10/2026 : « est-ce que tu lui expliques bien ça ? » — la séance ne part que
    // quand l'app Companion tourne, iPhone déverrouillé. Une phrase grise en fin de parcours
    // ne suffisait pas.
    const src = code("src/components/intervals/GestesMontre.tsx");
    const i2b = src.indexOf('m.chemin === "companion") return (');
    const iBouton = src.indexOf('tr("w1Done")', i2b);
    const iEncadre = src.indexOf('tr("mAppleEnvoiTitre")', i2b);
    assert.ok(i2b > 0 && iEncadre > i2b && iEncadre < iBouton, "l'encadré « c'est l'app qui envoie tes séances » n'est plus dans l'étape Apple, avant « C'est fait »");
    for (const k of ["mAppleEnvoiTxt", "mAuto1", "mAuto2", "mAuto3", "mAuto4"]) assert.ok(src.includes(`tr("${k}")`), `${k} n'est plus affiché`);
    assert.ok(/m\?\.chemin === "companion" && \(\s*<p[^>]*>\{tr\("mAppleApres"\)\}/.test(code("src/components/intervals/CarteRelierMontre.tsx")), "le rappel après la connexion a disparu");
  });

  await test("le déclencheur porte le nom EXACT qu'Apple lui donne, dans chaque langue", () => {
    // Relevés sur support.apple.com (guide Raccourcis, déclencheurs) le 12/10/2026.
    const NOMS: Record<string, string> = {
      fr: "Exercice Apple Watch", en: "Apple Watch Workout", de: "Apple Watch-Training",
      es: "Entreno con el Apple Watch", pt: "Treino com o Apple Watch",
    };
    for (const [lang, nom] of Object.entries(NOMS)) {
      assert.ok(OB[lang as keyof typeof OB].mAuto2.includes(nom), `${lang} : le questionnaire ne nomme pas « ${nom} »`);
    }
    // 25/12/2026 : la page Sync Montre n'a plus SA version de la recette (un second texte à tenir à jour, qui
    // nommait le déclencheur à sa façon). Elle rouvre la carte par marque : c'est la recette ci-dessus qu'on y lit.
    const sync = readFileSync("src/app/dashboard/sync/syncI18n.tsx", "utf8");
    const page = code("src/app/dashboard/sync/page.tsx");
    assert.ok(!sync.includes('"s1.appleEnvoi"') && !page.includes("s1.appleEnvoi"), "une seconde recette est revenue sur la page Sync Montre");
    assert.ok(/autreMontre\s*\? <CarteRelierMontre lang=\{lang\} marque=\{marqueAutre\} onMarque=\{setMarqueAutre\} autre envoiCompris=\{envoiCompris\} \/>/.test(page), "la page Sync Montre n'affiche plus la recette");
    assert.ok(readFileSync("src/data/helpKb.ts", "utf8").includes("Ma séance Apple Watch n'arrive pas dans l'app"), "l'assistant ne sait plus répondre");
  });

  console.log("\nLA PAGE SYNC MONTRE — alignée sur le questionnaire (12/10/2026)");

  await test("la page Sync Montre ne propose plus de clé à coller", () => {
    const src = code("src/app/dashboard/sync/page.tsx");
    assert.ok(!/method: "POST"[^\n]*\n?[^\n]*apiKey|apiKey: keyTrim|etatCle|id="sync-cle-api"/.test(src), "la page recueille de nouveau une clé API");
    assert.ok(!/credsAthleteId|f\.athleteHint|s3\.code1|keyFieldOk/.test(src), "un reste du formulaire à deux codes subsiste");
    assert.ok(/href="\/api\/intervals\/oauth\/start\?retour=sync"/.test(src), "la page n'offre plus « Autoriser Pacevo »");
  });

  await test("ses textes ne parlent plus de clé à coller, dans aucune langue", () => {
    for (const k of ["wsKey", "w3Title", "w3Sub", "mCleOu", "w3KeyLabel"]) assert.ok(!(k in OB.fr), `texte du collage de clé revenu à l'inscription : ${k}`);
    const dico = readFileSync("src/app/dashboard/sync/syncI18n.tsx", "utf8");
    // Les textes du formulaire de clé sont retirés avec lui (02/12/2026, OAuth seulement).
    for (const k of ["s3.aCopier", "s4.title", "f.apiKey", "err.cle", "oa.cle", "s3desc"]) assert.ok(!dico.includes(k), `texte du collage de clé revenu : ${k}`);
    for (const k of ["oa.indispo", "cle.migrer"]) assert.equal(dico.split(`"${k}": `).length - 1, 5, `« ${k} » manque dans une langue`);
    const aide = readFileSync("src/data/helpKb.ts", "utf8") + readFileSync("src/data/helpProblemsI18n.ts", "utf8");
    assert.ok(!/[Cc]oller la (seule )?clé API|clé API est renseignée|API key is filled|API-Schlüssel eingetragen|clave API esté|chave API está/.test(aide), "l'assistant d'aide fait encore coller une clé API");
  });

  console.log("\nLES TEXTES — cinq langues, aucune clé orpheline");

  await test("chaque texte de l'étape existe dans les cinq langues, variables comprises", () => {
    // L'étape du questionnaire, et la carte du retour qui porte les gestes de la marque (22/12/2026).
    const src = ["src/app/onboarding/EtapeMontre.tsx", "src/components/intervals/GestesMontre.tsx", "src/components/intervals/CarteRelierMontre.tsx", "src/components/intervals/GrilleMarques.tsx"].map(code).join("\n");
    const cles = [...new Set([...src.matchAll(/tr\(\s*"([A-Za-z0-9]+)"/g)].map((m) => m[1]))];
    // Les clés choisies à la volée : tr(x.id === "autre" ? "mAutre" : "mAucune").
    for (const k of ["mAutre", "mAucune"]) if (!cles.includes(k)) cles.push(k);
    assert.ok(cles.length > 30, `seulement ${cles.length} clés relevées : le relevé est cassé`);
    for (const lang of ["fr", "en", "de", "es", "pt"] as const) {
      for (const k of cles) {
        const v = OB[lang][k];
        assert.ok(typeof v === "string" && v.trim(), `${lang}.${k} manque`);
        for (const variable of ["{m}", "{nom}"]) {
          assert.equal(v.split(variable).length, OB.fr[k].split(variable).length, `${lang}.${k} : ${variable} mal recopiée`);
        }
      }
    }
  });

  console.log(`\n${passed} test(s) passé(s), ${fails.length} échec(s)`);
  if (fails.length) { for (const f of fails) console.log("  ✗ " + f); process.exit(1); }
}
main();
