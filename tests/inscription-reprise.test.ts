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
import { kmAEnregistrer, COLONNES_REPRISE, BORNES_MESURE, brouillon, defautJours, joursSuffisants, mesureValide, nombreSaisi, refusEncoreVrais, reprendre, SEANCES_MIN, type Reponses } from "../src/lib/onboarding/reprise";
import { OB } from "../src/app/onboarding/onboardingI18n";
import { TUILE, TUILE_PHRASE } from "../src/app/onboarding/habillage";
import { AUTH } from "../src/components/auth/authI18n";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { load } from "cheerio";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime";
import { LanguageProvider } from "../src/lib/i18n/LanguageProvider";
import { T } from "../src/lib/i18n/translations";
import { CasesAccord } from "../src/components/auth/CasesAccord";
import { ReglesMotDePasse } from "../src/components/auth/ReglesMotDePasse";
import { AuthShell } from "../src/components/auth/AuthShell";
import { CoursesAVenirProvider } from "../src/components/auth/CoursesAVenir";
import { EDITEUR } from "../src/lib/brand/editeur";
import { MARQUES } from "../src/app/onboarding/marquesMontre";
import { verifierRegles } from "../src/lib/auth/reglesMotDePasse";
import { messagerieDe } from "../src/lib/auth/messagerie";
import { emailInscription, emailReinitialisation, emailDeuxFacteursActivee } from "../src/lib/auth/emailConfirmation";
import { aConsenti, VERSION_CONSENTEMENT, VERSION_CONSENTEMENT_EXIGEE } from "../src/lib/auth/consentement";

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
  health_conditions: ["asthme"], injury_zones: [], health_notes: "  genou  ", days_per_week: 3, available_days: [1, 3, 0], km_semaine: "", km_inconnu: false, longue_sortie: "", longue_inconnue: false };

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

test("les kilomètres par semaine : repris, demandés avant de continuer, écrits à part (26/12/2026)", () => {
  const r = reprendre({ ...NEUF, ...brouillon("profile", R), ...brouillon("training", R), km_semaine_declare: 0, longue_declaree_km: 18 })!;
  assert.equal(r.reponses.km_semaine, "0", "zéro est une réponse"); assert.equal(r.reponses.km_inconnu, false); assert.equal(r.reponses.longue_sortie, "18");
  const src = code("src/app/onboarding/page.tsx");
  assert.equal(src.match(/garderKm\(\) \? \{ error: null \} : await supabase\.from\("profiles"\)\.update\(kmAEnregistrer\(profile, jourLocal\(\)\) as never\)/g)?.length, 2, "brouillon et « Terminer », chacun dans une écriture à part");
  assert.ok(/lire\("km_semaine_declare,km_semaine_declare_le,longue_declaree_km"\)/.test(src) && !COLONNES_REPRISE.includes("longue") && !COLONNES_REPRISE.includes("km_semaine"), "une colonne ajoutée à la main emporterait toute la reprise");
  assert.ok(/\[kmDemandes\(profile\) && !profile\.km_inconnu && !profile\.km_semaine, `\$\{cid\}-km`/.test(src), "la question peut être sautée sans réponse");
  assert.ok(/\[longueDemandee\(profile\) && !profile\.longue_inconnue && !profile\.longue_sortie, `\$\{cid\}-longue`/.test(src), "la plus longue sortie peut être sautée sans réponse");
});

test("inscription commencée avant la question des kilomètres, ou coupée juste avant : elle se pose à la reprise (26/12/2026)", () => {
  const court = { ...R, running_years: 4, peut_courir_30min: "" as const }, base = { ...NEUF, ...brouillon("profile", court), ...brouillon("training", court) };
  assert.equal(reprendre(base)!.etape, "training", "la question est sautée, « Terminer » écrit null");
  assert.equal(reprendre({ ...base, km_semaine_declare: 0 })!.etape, "health");
  // « Je ne sais pas » est une réponse : elle revient cochée, et la question ne se repose pas à chaque ouverture.
  const sais = reprendre({ ...base, ...kmAEnregistrer({ ...court, km_inconnu: true }, "2026-12-26") })!; assert.deepEqual([sais.etape, sais.reponses.km_inconnu, sais.reponses.km_semaine], ["health", true, ""]);
  const l = reprendre({ ...base, ...kmAEnregistrer({ ...court, km_semaine: "40", longue_inconnue: true }, "2026-12-26") })!; assert.deepEqual([l.etape, l.reponses.km_inconnu, l.reponses.longue_inconnue], ["health", false, true]);
  assert.match(code("src/app/onboarding/page.tsx"), /lire\("km_semaine_declare,km_semaine_declare_le,longue_declaree_km"\)/);
  assert.equal(reprendre(base, true)!.etape, "health", "lecture en échec : on ne sait pas, on ne renvoie pas en arrière");
  assert.match(code("src/app/onboarding/page.tsx"), /const r = reprendre\(data, !!eKm\);/);
});

test("les kilomètres : aucune réponse perdue, aucune question exigée sans être affichée (26/12/2026)", () => {
  const src = code("src/app/onboarding/page.tsx");
  assert.match(src, /const data = principal && \{[^\n]*\.\.\.\(dKm as unknown/, "le chiffre enregistré n'est plus repris, « Terminer » écrirait null");
  assert.match(src, /if \(eKm\) \{ kmIllisibles\.current = true; journaliser\(/, "une lecture ratée passerait pour une absence de réponse");
  assert.match(src, /const garderKm = \(\) => kmIllisibles\.current && !profile\.km_semaine && !profile\.km_inconnu;/, "une lecture ratée effacerait la réponse en base");
  assert.equal(src.match(/if \(eKm\) journaliser\(/g)?.length, 2, "une erreur d'écriture est avalée");
  for (const l of ['[kmDemandes(profile) && !profile.km_inconnu && !!profile.km_semaine && kmSaisis(profile.km_semaine) == null, `${cid}-km`, tr("kmBornes")],',
    '[longueDemandee(profile) && !profile.longue_inconnue && !!profile.longue_sortie && longueSaisie(profile.longue_sortie) == null, `${cid}-longue`, tr("longueBornes")],'])
    assert.ok(src.includes(l), "« 10-15 » passe « Continuer » et s'enregistre null");
  assert.match(src, /if \(e30\) journaliser\("brouillon marche-course", causeSansValeur\(e30\)\);\s*const \{ error: eKm \} = garderKm\(\)/, "le brouillon s'arrête avant d'écrire les kilomètres");
  for (const [garde, id, champ, inconnu] of [["kmDemandes", "km", "km_semaine", "km_inconnu"], ["longueDemandee", "longue", "longue_sortie", "longue_inconnue"]]) {
    assert.match(src, new RegExp(`\\{${garde}\\(profile\\) && \\(\\s*<Question id=\\{\`\\$\\{cid\\}-${id}\``), `${id} : exigée mais jamais affichée, l'inscription est bloquée`);
    assert.ok(src.includes(`${champ}: v, ${inconnu}: false }`), `${id} : taper un nombre ne décoche pas « Je ne sais pas »`);
    assert.ok(src.includes(`${inconnu}: v, ${champ}: v ? "" : p.${champ} }`), `${id} : « Je ne sais pas » garde le nombre à l'écran`);
    assert.ok(src.includes(`erreur={texteDe(\`\${cid}-${id}\`)}`), `${id} : le refus ne se lit pas sous le champ`);
  }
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

// ─────────────────────────────────────────────────────────────────────────────
// L'ÉCRAN « CRÉER UN COMPTE », RELU SUR pacevo.fr LE 23/12/2026 AVEC CYPRIEN. Sept défauts :
// Google en haut mais ses cases tout en bas ; « 7 jours d'IA » ; le pavé des règles du mot de
// passe avant la première lettre ; la case santé en six lignes de petit gris ; les CGU
// demandées deux fois ; un panneau de gauche sans rapport avec ce qui attend la personne ;
// « Email ». Les composants sont RENDUS ici (pas seulement lus) : c'est le HTML qui fait foi.
console.log("\nL'ÉCRAN D'INSCRIPTION, UNE CHOSE À LA FOIS");

const LG = ["fr", "en", "de", "es", "pt"] as const;
const routeur = { push() {}, replace() {}, refresh() {}, back() {}, forward() {}, prefetch() {} };
const rendre = (el: ReturnType<typeof h>) => load(renderToStaticMarkup(h(AppRouterContext.Provider, { value: routeur as never }, el)));
const cases = (lang: (typeof LG)[number], compact: boolean) => rendre(h(CasesAccord, {
  lang, compact, idCgu: "c", idSante: "s", cgu: false, sante: false, onCgu() {}, onSante() {},
}));

test("case santé du formulaire : une phrase visible, le texte complet replié dessous MOT POUR MOT, dans les 5 langues", () => {
  for (const lg of LG) {
    const S = AUTH[lg].signup;
    assert.match(S.consentSanteCourt, /santé|health|Gesundheit|salud|saúde/i, `${lg} : la phrase courte ne dit pas « données de santé »`);
    assert.ok(S.consentSanteCourt.includes("GPS"), `${lg} : la phrase courte ne dit pas les tracés GPS`);
    assert.ok(S.consentSanteCourt.length < 170 && S.consentSanteCourt.length < S.consentSante.length / 3, `${lg} : la phrase « courte » ne l'est pas`);
    // Le droit de retirer l'accord se lit SANS clic (CEPD, lignes directrices 05/2020, §64 et §116) :
    // des quatre informations minimales d'un consentement éclairé, c'était la seule repliée.
    assert.match(S.consentSanteCourt, /retirer cet accord|withdraw this consent|widerrufen|retirar este consent/i, `${lg} : la phrase visible ne dit plus qu'on peut retirer son accord`);
    assert.ok(S.consentSanteCourt.includes("Pacevo"), `${lg} : la phrase visible ne nomme plus qui traite les données`);
    const $ = cases(lg, true);
    const libelle = $('label[for="s"]').text();
    assert.equal(libelle, S.consentSanteCourt, `${lg} : le libellé de la case n'est pas la phrase courte seule`);
    const detail = $("#s-detail");
    assert.equal(detail.length, 1, `${lg} : le détail a disparu`);
    assert.ok(detail.is("[hidden]"), `${lg} : le détail est déplié d'office (le pavé est revenu)`);
    assert.equal(detail.text(), S.consentSante + S.consentRetrait.replace("{email}", EDITEUR.email), `${lg} : le détail n'est plus le texte complet de l'accord, mot pour mot`);
    assert.equal($("#s").attr("aria-describedby"), "s-detail", `${lg} : la case n'est plus décrite par le texte complet (lecteur d'écran)`);
    const bouton = $('button[aria-controls="s-detail"]');
    assert.equal(bouton.attr("type"), "button", `${lg} : « Voir le détail » enverrait le formulaire`);
    assert.equal(bouton.attr("aria-expanded"), "false");
    assert.equal(bouton.text(), S.consentDetail);
    assert.ok(S.consentMasquer && S.consentMasquer !== S.consentDetail, `${lg} : pas de libellé pour replier`);
    assert.equal($('input[type="checkbox"]').length, 2);
    assert.equal($("input[checked]").length, 0, `${lg} : une case est cochée d'office`);
  }
});

test("écran /consentement : le texte complet reste visible d'emblée, sans bouton à déplier", () => {
  const $ = cases("fr", false);
  const S = AUTH.fr.signup;
  assert.equal($('label[for="s"]').text(), S.consentSante + S.consentRetrait.replace("{email}", EDITEUR.email));
  assert.equal($("button").length, 0, "un bouton « Voir le détail » sur l'écran d'accord");
  assert.equal($("[hidden]").length, 0, "une partie du texte d'accord est cachée sur /consentement");
  assert.match(code("src/app/(auth)/consentement/page.tsx"), /<CasesAccord lang=\{lang\} idCgu=/, "/consentement est passé en mode compact");
});

test("le changement de forme monte la version écrite, sans redemander l'accord à personne", () => {
  assert.ok(VERSION_CONSENTEMENT >= "2026-12-23", "la version du texte accepté n'a pas suivi la nouvelle présentation");
  assert.equal(VERSION_CONSENTEMENT_EXIGEE, "2026-11-30", "la version EXIGÉE a monté : tous les comptes repasseraient par /consentement");
  assert.equal(aConsenti({ consentement_sante_le: "2026-12-10T08:00:00.000Z", consentement_version: "2026-12-06" }), true, "un accord donné sur l'ancienne présentation ne vaut plus");
});

test("mot de passe : une ligne tant que le champ est vide, la liste cochée ensuite, plus de note d'office", () => {
  for (const lg of LG) {
    const M = AUTH[lg].mdp;
    const regles = (mdp: string, email?: string) => rendre(h(ReglesMotDePasse, { mdp, email, L: M, id: "r" }));
    const vide = regles("");
    assert.equal(vide("#r").text(), M.resume, `${lg} : champ vide, autre chose que la consigne d'une ligne`);
    assert.equal(vide("li").length, 0, `${lg} : la liste s'affiche avant la première lettre`);
    assert.ok(!vide.text().includes("Pwned"), `${lg} : la note Have I Been Pwned est revenue d'office`);
    const court = regles("abcdefg");   // 7 lettres différentes : seules la longueur et les sortes manquent
    assert.deepEqual(court("li").toArray().map((li) => court(li).text()), [M.longueur, M.familles], `${lg} : pendant la frappe, pas les deux règles attendues`);
    assert.ok(!court.text().includes(M.resume), `${lg} : la consigne reste affichée en double de la liste`);
    assert.equal(court("li.text-emerald-700").length, 0, `${lg} : « abcdefg » coche une règle`);
    const bon = regles("Abcdefghijk1");
    assert.equal(bon("li.text-emerald-700").length, 2, `${lg} : un mot de passe accepté ne coche pas ses deux règles`);
    assert.equal(bon("li").length, 2);
    const phrase = regles("quatre mots au hasard");
    assert.equal(phrase("li.text-emerald-700").length, 2, `${lg} : une phrase de passe de 16 caractères et plus n'est pas cochée`);
    assert.ok(M.familles.includes("16"), `${lg} : la règle ne dit plus que 16 caractères suffisent`);
    const perso = regles("Marie.dupont-2026!", "marie.dupont@exemple.fr");
    assert.ok(perso("li").toArray().some((li) => perso(li).text() === M.perso), `${lg} : un mot de passe qui contient l'adresse ne le dit pas`);
    assert.ok(!("fuiteNote" in M) && !("titre" in M), `${lg} : les anciens textes du pavé sont encore dans le dictionnaire`);
    assert.match(M.resume, /12/, `${lg} : la consigne ne dit pas 12`);
  }
  // La consigne d'une ligne doit SUFFIRE : 12 caractères, une majuscule, une minuscule et un
  // chiffre (ou un symbole) passent ; sans la majuscule, non. (« lettres et chiffres » aurait menti.)
  assert.deepEqual(verifierRegles("Bonjourmarie1"), []);
  assert.deepEqual(verifierRegles("Bonjourmarie!"), []);
  assert.ok(verifierRegles("bonjourmarie1").includes("familles"), "minuscules et chiffres seuls passent : la consigne en dit trop");
});

test("Google sans les deux cases : une fenêtre apporte les MÊMES cases et le MÊME bouton", () => {
  const src = code("src/app/(auth)/signup/page.tsx");
  assert.match(src, /if \(!fenetre\) \{ setFenetre\(fournisseur\); return false; \}/, "le premier clic n'ouvre plus la fenêtre");
  // L'invariant de tout l'écran : les DEUX cases. Avec « || », une seule case poserait le cookie
  // et le retour de Google enregistrerait les deux accords.
  assert.match(src, /const accord = accordCgu && accordSante;/, "l'accord ne tient plus aux DEUX cases");
  const bloc = /<FenetreAccord ouverte=\{fenetre !== null\}[\s\S]*?<\/FenetreAccord>/.exec(src)?.[0] ?? "";
  assert.ok(bloc, "la fenêtre « Avant de continuer » a disparu de l'inscription");
  assert.match(bloc, /<CasesAccord[^>]*cgu=\{accordCgu\} sante=\{accordSante\}/, "les cases de la fenêtre n'ont pas le même état que celles du formulaire");
  assert.match(bloc, /<BoutonsOAuth lang=\{lang\} seulement=\{\[fenetre\]\} avant=\{accordDonne\} \/>/, "le bouton de la fenêtre contourne la vérification des cases");
  assert.ok(!/id(Cgu|Sante)=\{`\$\{cid\}-accord-/.test(bloc), "les cases de la fenêtre portent les identifiants de celles du formulaire");
  assert.ok(src.indexOf("</form>") < src.indexOf("<FenetreAccord"), "la fenêtre est DANS le formulaire : son bouton l'enverrait");
  assert.match(code("src/components/auth/BoutonsOAuth.tsx"), /if \(avant && !avant\(provider\)\) return;/, "le bouton ne dit plus quel fournisseur a été cliqué");
  const fen = code("src/components/auth/FenetreAccord.tsx");
  assert.match(fen, /role="dialog" aria-modal="true" aria-labelledby=/);
  assert.match(fen, /e\.key === "Escape"/);
  for (const lg of LG) {
    const S = AUTH[lg].signup;
    assert.ok(S.avantTitre && S.fermer && S.avantTexte.includes("{fournisseur}"), `${lg} : textes de la fenêtre incomplets`);
    assert.ok(!/ci-dessous|below|unten|abajo|abaixo/i.test(AUTH[lg].aide.consentement), `${lg} : « ci-dessous » alors que les cases sont au-dessus du bouton`);
  }
});

test("le reste de l'écran : essai dit clairement, CGU demandées une seule fois, « Adresse e-mail »", () => {
  const src = code("src/app/(auth)/signup/page.tsx");
  assert.ok(!/footPre|footMid/.test(src + JSON.stringify(AUTH)), "la ligne « En créant un compte, tu acceptes… » est revenue sous le bouton");
  assert.equal((src.match(/href="\/terms"/g) ?? []).length, 0, "un second lien vers les CGU hors de la case");
  for (const lg of LG) {
    const S = AUTH[lg].signup;
    assert.ok(S.subtitle.includes("{n}"), `${lg} : la durée de l'essai est écrite en dur`);
    assert.ok(!/\bIA\b|\bAI\b|\bKI\b/.test(S.subtitle), `${lg} : « jours d'IA » est revenu dans le sous-titre`);
    assert.equal(S.email, AUTH[lg].login.email, `${lg} : le champ e-mail ne porte pas le même nom à l'inscription et à la connexion`);
    assert.equal(S.email, AUTH[lg].forgot.email, `${lg} : idem sur « mot de passe oublié »`);
  }
  assert.equal(AUTH.fr.signup.email, "Adresse e-mail");
});

test("panneau de gauche : logo à sa taille, slogan, les trois étapes sur l'inscription seulement, trois chiffres", () => {
  const panneau = (lg: (typeof LG)[number], etapes: boolean, courses: number | null) => rendre(
    h(LanguageProvider, { initialLang: lg, dict: T[lg], children: h(CoursesAVenirProvider, { nombre: courses, children: h(AuthShell, { etapes, children: h("p", null, "formulaire") }) }) }));
  for (const lg of LG) {
    const E = AUTH[lg].shell.etapes;
    assert.equal(E.liste.length, 3, `${lg} : pas trois étapes`);
    const $ = panneau(lg, true, 5100);
    const etapes = $("ol > li");
    assert.equal(etapes.length, 3, `${lg} : les étapes ne sont pas rendues`);
    assert.equal($('ol > li[aria-current="step"]').length, 1, `${lg} : aucune étape (ou plusieurs) marquée en cours`);
    assert.equal(etapes.first().attr("aria-current"), "step", `${lg} : l'étape en cours n'est pas la première`);
    for (const [titre, texte] of E.liste) assert.ok($.text().includes(titre) && $.text().includes(texte), `${lg} : étape « ${titre} » absente`);
    assert.ok($.text().includes(AUTH[lg].shell.title1), `${lg} : le slogan a disparu`);
    assert.ok(!/\d\s*(min|minutes|Minuten|minutos)\b/.test(E.titre + JSON.stringify(E.liste)), `${lg} : une durée est promise sans être mesurée`);
    // Une marque citée ici est une marque qui REÇOIT la séance (le slogan juste au-dessus le promet).
    // Polar lit sans recevoir (`MARQUES`, `recoit: false`) : retiré de la vitrine le 23/08/2026.
    for (const m of MARQUES) if (m.nom && !m.recoit) assert.ok(!JSON.stringify(E.liste).includes(m.nom), `${lg} : « ${m.nom} » est annoncé alors qu'il ne reçoit pas les séances`);
    assert.ok(MARQUES.filter((m) => m.nom && m.recoit).every((m) => E.liste[2][1].includes(m.nom as string)), `${lg} : une montre servie manque à l'étape 3`);
    const sans = panneau(lg, false, 5100);
    assert.equal(sans("ol").length, 0, `${lg} : les étapes de l'inscription s'affichent sur la connexion`);
    for (const p of [$, sans]) {
      assert.equal(p(".tabular-nums.text-white").length, 3, `${lg} : pas trois chiffres (courses à venir, parcours, montres)`);
      assert.equal(Number(p('img[alt="Pacevo"]').first().attr("width")), 48, `${lg} : le logo du panneau est revenu à sa petite taille`);
    }
    // Compte des courses illisible : un chiffre de moins, jamais une valeur de repli.
    assert.equal(panneau(lg, true, null)(".tabular-nums.text-white").length, 2, `${lg} : un chiffre inventé remplace le compte absent`);
  }
  const src = code("src/app/(auth)/signup/page.tsx");
  assert.equal((src.match(/<AuthShell etapes>/g) ?? []).length, 2, "l'inscription (formulaire ET « vérifie ton e-mail ») ne montre plus les étapes");
  assert.ok(!/<AuthShell etapes/.test(code("src/app/(auth)/login/page.tsx")), "la connexion annonce des étapes d'inscription");
  // Sur grand écran le panneau porte le logo : celui du formulaire s'efface, sinon deux logos côte à côte.
  for (const f of ["signup", "login", "forgot-password", "reset-password"]) {
    assert.match(code(`src/app/(auth)/${f}/page.tsx`), /className="mb-6 inline-flex items-center gap-2\.5 lg:hidden">\s*<Logo size=\{40\} \/>/, `${f} : le logo s'affiche deux fois sur ordinateur`);
  }
  // Écran bas : le panneau ne défile pas, il s'allège par paliers (mesuré rogné à 1280×600 le 23/12/2026).
  const coque = code("src/components/auth/AuthShell.tsx");
  assert.match(coque, /h-screen flex-col overflow-hidden/, "le panneau n'a plus la hauteur de l'écran : ces paliers ne veulent plus rien dire");
  assert.ok(coque.includes("[@media(max-height:900px)_and_(max-width:1279px)]:hidden"), "fenêtre étroite : les explications des étapes reviennent et rognent les chiffres (espagnol, 1040×785)");
  for (const [seuil, quoi] of [["780", "les explications des étapes"], ["720", "la phrase sous le slogan"], ["600", "les étapes"]]) {
    assert.ok(coque.includes(`[@media(max-height:${seuil}px)]:hidden`), `sous ${seuil} px de haut, ${quoi} ne s'effacent plus : les chiffres du panneau sont rognés`);
  }
  // Les trois autres pages du même gabarit (relevé par les deux relecteurs le 23/12/2026).
  for (const f of ["consentement", "verification-2fa", "verification-2fa/retrait"]) {
    const page = code(`src/app/(auth)/${f}/page.tsx`);
    assert.match(page, /<AuthShell/, `${f} n'utilise plus le panneau : ce contrôle ne le concerne plus`);
    assert.match(page, /className="inline-flex items-center gap-2\.5 mb-6 lg:hidden">\s*<Logo size=\{40\} \/>/, `${f} : le logo s'affiche deux fois sur ordinateur`);
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// L'ÉCRAN « CONFIRME TON ADRESSE E-MAIL », RELU SUR pacevo.fr LE 23/12/2026 AVEC CYPRIEN.
// Le gros bouton vert menait à la connexion, qui échoue tant que l'adresse n'est pas confirmée,
// alors que le lien du mail connecte tout seul ; une coche verte disait « c'est fait » ; trois
// lignes d'aide se répétaient, dont une avec un tiret long et « email » sans trait d'union.
test("la fenêtre d'accord retient la tabulation (aria-modal ne le fait pas seul)", () => {
  const f = code("src/components/auth/FenetreAccord.tsx");
  assert.match(f, /if \(e\.key !== "Tab" \|\| !boite\.current\) return;/, "Tab part dans le formulaire caché derrière le voile");
  assert.match(f, /\(e\.shiftKey \? dernier : premier\)\.focus\(\);/, "la tabulation ne boucle plus entre le premier et le dernier contrôle");
  assert.match(f, /if \(e\.key === "Escape"\) \{ onFermer\(\); return; \}/, "Échap ne ferme plus la fenêtre");
});

console.log("\nL'ÉCRAN DE CONFIRMATION : LA SEULE CHOSE À FAIRE EST D'OUVRIR SA BOÎTE MAIL");

test("la messagerie d'une adresse : connue pour les fournisseurs grand public, jamais devinée ailleurs", () => {
  assert.deepEqual(messagerieDe("marie@gmail.com"), { nom: "Gmail", url: "https://mail.google.com/" });
  assert.equal(messagerieDe("  Marie@HOTMAIL.FR ")?.nom, "Outlook", "majuscules ou espaces : la messagerie n'est plus reconnue");
  assert.equal(messagerieDe("marie@orange.fr")?.url, "https://messagerie.orange.fr/");
  // Les cinq langues de l'appli : une adresse Outlook espagnole ou allemande a aussi son bouton.
  assert.equal(messagerieDe("marie@outlook.es")?.nom, "Outlook");
  assert.equal(messagerieDe("marie@yahoo.de")?.nom, "Yahoo Mail");
  // Une adresse d'école, d'entreprise ou un domaine personnel : on ne sait pas, donc pas de bouton.
  for (const inconnue of ["marie@neoma-bs.com", "marie@exemple.fr", "marie@gmail.com.exemple.fr", "marie", "", "@"]) {
    assert.equal(messagerieDe(inconnue), null, `« ${inconnue} » reçoit un bouton de messagerie deviné`);
  }
  // Un domaine qui RESSEMBLE à Gmail n'est pas Gmail (les domaines de faute de frappe existent).
  assert.equal(messagerieDe("marie@gmial.com"), null);
  const src = readFileSync("src/lib/auth/messagerie.ts", "utf8");
  const urls = src.match(/url: "[^"]+"/g) ?? [];
  assert.ok(urls.length >= 9, `la liste des messageries n'est plus lue par ce test (${urls.length} adresse(s) trouvée(s))`);
  for (const u of urls) assert.match(u, /^url: "https:\/\//, `${u} : une messagerie sans https`);
  // Ouvert en nouvel onglet : dans l'appli, un tel lien vers Pacevo partirait dans Safari sans la session
  // (garde-fou de `tests/appli-native.test.ts`, où ce lien est inscrit comme relu).
  for (const u of urls) assert.ok(!/pacevo/i.test(u), `${u} : une « messagerie » qui mène à Pacevo, en nouvel onglet`);
  assert.ok(!/from "node:|server-only|process\.env/.test(src), "le module des messageries ne peut plus partir dans le navigateur");
});

test("l'écran met en avant la boîte mail, plus la connexion ; un seul bloc d'aide", () => {
  const src = code("src/app/(auth)/signup/page.tsx");
  const debut = src.indexOf('if (step === "verify")'), fin = src.indexOf("const inputCls", debut);
  assert.ok(debut > 0 && fin > debut, "l'écran de confirmation n'est plus repérable dans la page");
  const ecran = src.slice(debut, fin);
  assert.match(ecran, /\{boite && \(\s*<a data-hors-appli href=\{boite\.url\} target="_blank" rel="noopener noreferrer" className="btn-brand/, "le bouton « Ouvrir ma messagerie » a disparu, ou s'affiche sans messagerie connue");
  assert.match(ecran, /const boite = messagerieDe\(form\.email\);/);
  assert.match(ecran, /\{L\.ouvrirBoite\.replace\("\{messagerie\}", boite\.nom\)\}/, "le bouton afficherait « Ouvrir {messagerie} » au lieu du nom de la messagerie");
  // Le lien « Se connecter » mène bien à la connexion, adresse retenue ; « Corriger » revient au formulaire.
  assert.match(ecran, /\{L\.dejaConfirme\}\{" "\}\s*<Link href="\/login" onClick=\{\(\) => memoriserEmail\(form\.email\)\}/, "« Déjà confirmé ? » ne mène plus à la connexion avec l'adresse retenue");
  assert.match(ecran, /onClick=\{\(\) => setStep\("account"\)\}[^>]*>\s*\{L\.wrongEmail\}/, "« Corriger l'adresse » ne ramène plus au formulaire");
  // Adresse déjà confirmée ailleurs : « Renvoyer » le dit, au lieu de « l'e-mail n'a pas pu partir ».
  const renvoi = src.slice(src.indexOf("async function resendConfirmation"), debut);
  assert.match(renvoi, /if \(j\?\.error === "compte_existant"\) \{ toast\.success\(L\.dejaActif/, "adresse déjà confirmée : l'écran redit « envoi impossible »");
  assert.ok(renvoi.indexOf('"compte_existant"') < renvoi.indexOf("A.envoiImpossible"), "le cas « déjà confirmée » est lu après l'erreur générale");
  assert.match(renvoi, /toast\.success\(L\.resent, \{ duration: 8000 \}\)/, "le message de renvoi (deux phrases, une consigne) disparaît en 4 s");
  // ── « Corriger l'adresse » puis « Créer mon compte » sans rien changer : un RENVOI, pas une
  // réinscription. La route traite la seconde comme « contestée » (mot de passe remplacé, accord
  // effacé, mot de passe à rechoisir) : la personne voulait seulement relire son adresse.
  const envoi = src.slice(src.indexOf("async function handleSubmit"), src.indexOf("async function resendConfirmation"));
  const garde = envoi.indexOf("if (dejaEnvoye()) { if (await resendConfirmation()) setStep(\"verify\"); return; }");
  assert.ok(garde > 0, "revenir sans rien changer réinscrit l'adresse : inscription « contestée » pour une simple relecture");
  assert.ok(garde < envoi.indexOf("jetonPourEnvoi(") && garde < envoi.indexOf('fetch("/api/auth/confirmation"'), "le renvoi est décidé après l'appel d'inscription");
  assert.ok(garde > envoi.indexOf("verifierRegles(form.password, form.email)"), "le renvoi passe avant le contrôle du mot de passe");
  // La comparaison porte sur les TROIS champs : un mot de passe changé doit repasser par l'inscription
  // (sinon le compte garderait l'ancien, que la personne croit avoir remplacé).
  assert.match(src, /const dejaEnvoye = \(\) => envoye\.current !== null && envoye\.current\.email === adresseSaisie\(\)\s*&& envoye\.current\.password === form\.password && envoye\.current\.fullName === form\.fullName;/, "« déjà envoyé » ne compare plus l'adresse, le mot de passe et le nom");
  assert.match(envoi, /envoye\.current = \{ email: adresseSaisie\(\), password: form\.password, fullName: form\.fullName \};\s*setStep\("verify"\);/, "ce que la route a accepté n'est plus retenu au moment où l'écran change");
  assert.equal((envoi.match(/envoye\.current = /g) ?? []).length, 1, "« déjà envoyé » est noté ailleurs qu'après un envoi réussi");
  assert.match(renvoi, /async function resendConfirmation\(\): Promise<boolean>/);
  assert.match(renvoi, /if \(j\?\.error === "aucun_compte"\) envoye\.current = null;/, "compte en attente disparu : le formulaire renvoie sans fin un lien pour un compte qui n'existe plus");
  assert.match(renvoi, /L\.dejaActif, \{ duration: 8000 \}\); return false; \}/, "une adresse déjà confirmée ramène à l'écran « ouvre ta boîte »");
  assert.match(renvoi, /toast\.success\(L\.resent, \{ duration: 8000 \}\);\s*return true;/);
  assert.ok(!/break-all/.test(ecran), "l'adresse est de nouveau coupée au milieu d'un mot");
  // Sur téléphone, le panneau de gauche est masqué : l'écran garde le logo, comme le formulaire.
  assert.match(ecran, /className="mb-6 inline-flex items-center gap-2\.5 lg:hidden">\s*<Logo size=\{40\} \/>/, "sur téléphone, l'écran de confirmation n'a plus de logo");
  // Le bouton plein « Aller à la connexion » ne reste que dans l'appli (le lien s'y ouvre dans le navigateur).
  assert.match(ecran, /<Link data-seul-appli href="\/login"[\s\S]{0,80}?className="btn-brand/, "dans l'appli, plus de bouton pour revenir se connecter");
  assert.equal((ecran.match(/className="btn-brand/g) ?? []).length, 2, "un troisième gros bouton sur l'écran de confirmation");
  assert.match(ecran, /<p data-hors-appli [^>]*>\s*\{L\.dejaConfirme\}/, "sur le web, plus aucun chemin vers la connexion pour qui a confirmé ailleurs");
  assert.ok(!/<Check\b/.test(src), "la coche verte « c'est fait » est revenue alors que rien n'est encore confirmé");
  assert.match(ecran, /<Mail\b/);
  assert.equal((ecran.match(/\{L\.notArriving\}/g) ?? []).length, 1);
  assert.ok(ecran.indexOf("{L.notArriving}") < ecran.indexOf("{L.resend}") && ecran.indexOf("{L.resend}") < ecran.indexOf("{L.wrongEmail}"), "l'aide n'est plus : la consigne, puis renvoyer, puis corriger");
  assert.match(ecran, /onClick=\{resendConfirmation\} disabled=\{loading\}/, "« Renvoyer » peut être cliqué pendant l'envoi");
});

test("les textes disent ce qui est dans le mail et ce qui se passe au clic, dans les 5 langues", () => {
  for (const lg of LG) {
    const S = AUTH[lg].signup;
    const mail = emailInscription(lg, "https://pacevo.fr", "https://pacevo.fr/auth/confirm?token_hash=x");
    // Même titre à l'écran et dans le message : la personne reconnaît ce qu'elle cherche.
    // (balises retirées : le mail garde « e-mail » entier sur un téléphone par un `<span>`)
    assert.ok(mail.html.replace(/<[^>]+>/g, "").includes(S.verifyTitle), `${lg} : le titre de l'écran n'est pas celui du mail`);
    assert.ok(S.verifyText.includes("{email}"), `${lg} : l'adresse n'est plus rappelée`);
    // Le bouton cité entre guillemets est celui du mail, mot pour mot.
    const cite = /[«“„]\s?([^»”“]+?)\s?[»”“]/.exec(S.verifyText)?.[1];
    assert.ok(cite && mail.html.includes(cite), `${lg} : l'écran cite « ${cite} », que le mail ne contient pas`);
    for (const [cle, txt] of Object.entries({ resend: S.resend, wrongEmail: S.wrongEmail, notArriving: S.notArriving, resent: S.resent, verifyText: S.verifyText, dejaConfirme: S.dejaConfirme })) {
      assert.ok(!/[—–]/.test(txt), `${lg} ${cle} : un tiret long`);
      assert.ok(!/\bemail\b/i.test(txt.replace("{email}", "")) || lg === "en", `${lg} ${cle} : « email » sans trait d'union`);
    }
    assert.ok(S.ouvrirBoite.includes("{messagerie}"), `${lg} : le bouton ne nomme pas la messagerie`);
    assert.ok(S.dejaActif.length > 20 && (lg === "fr" || S.dejaActif !== AUTH.fr.signup.dejaActif), `${lg} : « déjà confirmée » absent ou non traduit`);
    assert.ok(S.dejaConfirme.length > 5 && S.resend.length < 30 && S.wrongEmail.length < 30, `${lg} : libellés d'aide trop longs ou vides`);
    // L'aide ne répète plus « corrige l'adresse » : c'est le bouton d'à côté qui le dit.
    assert.ok(S.notArriving.length < 90, `${lg} : la consigne d'aide redevient un paragraphe`);
    // Le mot que la personne verra dans sa messagerie (Gmail n'écrit que « Spam »).
    assert.ok(/spam/i.test(S.notArriving), `${lg} : la consigne ne nomme plus le dossier Spam`);
    // Dans l'appli, le lien s'ouvre dans le navigateur : la phrase dit où attendent les questions.
    const mot = { fr: "questions", en: "questions", de: "Fragen", es: "preguntas", pt: "perguntas" }[lg];
    assert.ok(S.verifyAppli.includes(mot), `${lg} : dans l'appli, « tu passes aux questions » et « reviens dans l'appli » se contredisent`);
  }
  assert.ok(AUTH.fr.signup.resent.includes("e-mail") && AUTH.fr.signup.resent.includes("plus récent"), "après un renvoi, l'écran ne dit plus d'ouvrir le message le plus récent");
});

// ─────────────────────────────────────────────────────────────────────────────────────
// LE MAIL REÇU ET LE CLIC SUR LE LIEN (23/12/2026)
// Constaté en relisant le parcours avec Cyprien : un coureur allemand recevait son mail sous la
// devise française, dans un document déclaré `lang="fr"` ; un second clic sur un lien qui avait
// marché affichait quatre secondes « lien invalide ou expiré, demande un nouvel email » à
// quelqu'un dont le compte était actif ; et le questionnaire accueillait un inscrit du site par
// « Tu as créé ton compte dans l'appli Pacevo ? ».
// ─────────────────────────────────────────────────────────────────────────────────────
console.log("\nLE MAIL REÇU ET LE CLIC SUR LE LIEN");

test("le mail est dans la langue du coureur jusqu'à son habillage, et sa ligne d'aperçu n'est plus vide", () => {
  const lien = "https://pacevo.fr/auth/confirm?token_hash=x&type=signup&next=/onboarding";
  const devise = (h: string) => /color:#475569">([^<]*)</.exec(h)?.[1] ?? "";
  const fr = emailInscription("fr", "https://pacevo.fr", lien);
  for (const lg of LG) {
    const m = emailInscription(lg, "https://pacevo.fr", lien);
    assert.ok(m.html.includes(`<html lang="${lg}">`), `${lg} : le document du mail n'est pas déclaré dans cette langue`);
    assert.ok(m.html.includes(`<title>${m.objet}</title>`), `${lg} : le titre du document n'est pas l'objet du mail`);
    assert.ok(devise(m.html).length > 10 && (lg === "fr" || devise(m.html) !== devise(fr.html)), `${lg} : la devise sous le nom reste en français`);
    // La ligne lue dans la LISTE des messages : la première phrase, pas un blanc.
    const apercu = /mso-hide:all">([^&]*)/.exec(m.html)?.[1] ?? "";
    assert.ok(apercu.length > 30 && m.texte.includes(apercu.slice(0, 30)), `${lg} : la ligne d'aperçu est vide ou n'est pas la première phrase`);
  }
  // Une langue inconnue retombe sur le français partout, jamais sur un document à moitié traduit.
  assert.ok(emailInscription("xx", "https://pacevo.fr", lien).html.includes('<html lang="fr">'), "langue inconnue : document non français");
  // Les autres mails du compte passent par le même rendu.
  assert.ok(emailReinitialisation("es", "https://pacevo.fr", lien).html.includes('<html lang="es">'), "le mail de mot de passe reste déclaré en français");
});

test("le bouton du mail est celui de tous les mails de Pacevo, et « ce lien » ne se confond plus avec l'adresse à confirmer", () => {
  const lien = "https://pacevo.fr/auth/confirm?token_hash=x&type=signup&next=/onboarding";
  for (const lg of LG) {
    const h = emailInscription(lg, "https://pacevo.fr", lien).html;
    // Une cellule de tableau (Outlook pour Windows ne donne ni fond ni marges à un lien stylé).
    assert.ok(/<td style="background:#059669;border-radius:11px">\s*<a href="https:\/\/pacevo\.fr\/auth\/confirm/.test(h), `${lg} : le bouton n'est plus une cellule de tableau`);
    assert.ok(!h.includes("border-radius:999px"), `${lg} : l'ancien lien en forme de pilule est revenu`);
    const secours = /border-top:1px solid #f4f4f5">\s*<p[^>]*>([^<]*)</.exec(h)?.[1] ?? "";
    assert.ok(/\b(lien|link|Link|enlace)\b/.test(secours), `${lg} : la ligne de secours ne parle pas d'un lien (« ${secours} »)`);
    assert.ok(!/adresse|address|Adresse|dirección|endereço/.test(secours), `${lg} : « copie cette adresse » dans un mail qui demande de confirmer une adresse`);
  }
  // Sur un téléphone, « e- / mail » : un mot composé court reste entier…
  assert.ok(emailInscription("fr", "https://pacevo.fr", lien).html.includes('adresse <span style="white-space:nowrap">e-mail</span></h1>'), "le titre peut de nouveau se couper « e- / mail »");
  // … un long garde ses coupures, sinon il déborde de l'écran.
  assert.ok(emailDeuxFacteursActivee("de", "https://pacevo.fr").html.includes(">Zwei-Faktor-Authentifizierung eingeschaltet</h1>"), "un long mot composé est rendu insécable : il déborde sur téléphone");
});

test("un lien qui ne marche plus n'est ni une impasse ni un échec muet", () => {
  const r = code("src/app/auth/confirm/route.ts");
  assert.match(r, /const inscription = type === "signup" \|\| type === "email";/);
  // Second clic dans le même navigateur : la personne a déjà sa session, on l'emmène chez elle.
  const mort = r.slice(r.indexOf("if (inscription) {"), r.indexOf("async function lienChoixMotDePasse"));
  assert.match(mort, /const \{ data: \{ user: dejaLa \} \} = await supabase\.auth\.getUser\(\);\s*if \(dejaLa\) return NextResponse\.redirect\(`\$\{origin\}\/dashboard`\);/, "un second clic sur un lien qui a marché renvoie à l'écran de connexion");
  // Le refus laisse une trace : le code de l'erreur, jamais le jeton, une ligne par heure au plus.
  assert.match(mort, /await journaliserEchecUneFois\(null, \{\s*source: "lien-email", url: "\/auth\/confirm",\s*message: `\$\{passager \? "lien non vérifié, panne passagère" : "lien refusé"\} \(\$\{inscription \? "inscription" : "autre demande"\}\) : \$\{error\.code \?\? error\.status \?\? "sans code"\}`,\s*\}, 60 \* 60 \* 1000\);/, "un lien refusé ne laisse aucune trace, ou une trace qui n'est pas bornée");
  // Passager ou refus : un service qui ne répond pas n'est pas un lien périmé (règle du projet).
  assert.match(mort, /const passager = estErreurTransitoire\(error, error\.status\);/, "une panne passagère est dite « lien expiré »");
  assert.match(mort, /if \(passager\) return NextResponse\.redirect\(`\$\{origin\}\/login\?error=passager`\);/, "une panne passagère fait redemander un mail au lieu de recliquer");
  assert.ok(!/token_hash|searchParams/.test(mort.slice(mort.indexOf("journaliserEchecUneFois"), mort.indexOf("60 * 60 * 1000"))), "le jeton du lien part dans le journal");
  // Deux arrivées : une inscription se rattrape en se connectant, une autre demande se refait.
  assert.match(mort, /return NextResponse\.redirect\(`\$\{origin\}\/login\?error=\$\{inscription \? "confirm" : "lien"\}`\);/);
  // L'écran de connexion l'explique dans la page, et le message RESTE.
  const login = code("src/app/(auth)/login/page.tsx");
  assert.match(login, /err === "confirm" \? L\.errConfirm : err === "lien" \? L\.errLien : err === "passager" \? L\.errPassager : null;/, "une des trois arrivées n'a plus son explication");
  assert.match(login, /const dit = texteLienMort\(err\);\s*if \(dit\) setLienMort\(dit\);/, "le lien mort n'est plus expliqué dans la page");
  // L'encadré part avec la page quand la double authentification renvoie vers l'écran du code : le message suit.
  assert.match(login, /if \(dit\) toast\.error\(dit, \{ duration: 10000 \}\);\s*router\.replace\(`\/verification-2fa/, "vers l'écran du code, l'explication du lien mort se perd");
  // Et il s'efface à l'essai de connexion suivant, au lieu de s'ajouter à la nouvelle réponse.
  assert.match(login, /setAide\(null\);\s*setLienMort\(null\);/, "l'encadré du lien mort reste à côté de la réponse suivante");
  assert.ok(!/toast\.error\(L\.errConfirm\)/.test(login), "le lien mort est redevenu un message de quatre secondes");
  assert.match(login, /\{lienMort && \(\s*<p role="alert"[^>]*>\{lienMort\}<\/p>/);
  for (const lg of LG) {
    const L = AUTH[lg].login;
    assert.ok(L.errConfirm.length > 60 && L.errLien.length > 40 && L.errConfirm !== L.errLien, `${lg} : les deux explications du lien mort manquent ou se confondent`);
    assert.ok(L.errPassager.length > 40 && L.errPassager !== L.errLien && (lg === "fr" || L.errPassager !== AUTH.fr.login.errPassager), `${lg} : la panne passagère n'a pas sa phrase`);
    assert.ok(!/expir|abgelaufen|caducad|servi\b|used/i.test(L.errPassager), `${lg} : la panne passagère est dite comme un lien périmé`);
    assert.ok(lg === "fr" || (L.errConfirm !== AUTH.fr.login.errConfirm && L.errLien !== AUTH.fr.login.errLien), `${lg} : l'explication du lien mort reste en français`);
    // Le compte est peut-être déjà actif : on ne dit plus « invalide », on dit de se connecter.
    assert.ok(!/invalid|ungültig|no válido|inválido/i.test(L.errConfirm), `${lg} : « lien invalide » dit à quelqu'un dont le compte est peut-être actif`);
  }
  assert.ok(/Connecte-toi/.test(AUTH.fr.login.errConfirm) && /nouvel e.mail/.test(AUTH.fr.login.errConfirm), "l'explication ne dit plus quoi faire");
});

test("à l'arrivée, le questionnaire ne parle de l'appli qu'à qui a créé son compte dans l'appli", () => {
  // La route qui envoie le mail reconnaît l'appli à sa signature et le marque dans le lien…
  const envoi = code("src/app/api/auth/confirmation/route.ts");
  assert.match(envoi, /const depuisAppli = estAppliNativeUA\(req\.headers\.get\("user-agent"\)\);/);
  assert.match(envoi, /&type=signup&next=\/onboarding\$\{depuisAppli \? "&appli=1" : ""\}`;/, "le lien du mail ne dit plus d'où vient la demande");
  assert.equal((envoi.match(/, debut, depuisAppli\);/g) ?? []).length, 2, "un des deux envois (inscription, renvoi) ne transmet pas l'origine");
  // … la route du clic le transmet au questionnaire…
  assert.match(code("src/app/auth/confirm/route.ts"), /return NextResponse\.redirect\(`\$\{origin\}\/onboarding\?confirme=\$\{searchParams\.get\("appli"\) === "1" \? "appli" : "1"\}`\);/);
  // … qui choisit sa phrase.
  const ob = code("src/app/onboarding/page.tsx");
  assert.match(ob, /setConfirme\(c === "appli" \? "appli" : c === "1" \? "site" : null\);/);
  assert.match(ob, /\{confirme === "appli" \? \(AUTH\[lang as Lang\] \?\? AUTH\.fr\)\.signup\.confirmeAppli : \(AUTH\[lang as Lang\] \?\? AUTH\.fr\)\.signup\.confirme\}/, "le questionnaire dit la même phrase aux deux");
  // Le bandeau ne vaut que pour l'écran d'arrivée : « il reste quelques questions » au-dessus
  // d'un plan prêt serait faux (visa @Maestro, 23/12/2026).
  assert.match(ob, /function next\(\) \{ if \(stepIdx < STEPS\.length - 1\) \{ setConfirme\(null\); setStep\(STEPS\[stepIdx \+ 1\]\); \} \}/, "le bandeau d'arrivée reste affiché aux étapes suivantes");
  assert.match(ob, /setConfirme\(null\);\s*setStep\("done"\);/, "le bandeau d'arrivée reste affiché sur l'écran de fin");
  for (const lg of LG) {
    const S = AUTH[lg].signup;
    assert.ok(S.confirme.length > 40 && (lg === "fr" || S.confirme !== AUTH.fr.signup.confirme), `${lg} : la phrase d'arrivée manque ou reste en français`);
    assert.ok(!/appli|\bapp\b/i.test(S.confirme), `${lg} : on parle d'une appli à quelqu'un qui s'est inscrit sur le site`);
    assert.ok(/appli|\bapp\b/i.test(S.confirmeAppli), `${lg} : la phrase de l'appli ne dit plus qu'on peut y revenir`);
  }
});

// ── QUESTIONNAIRE, ÉTAPE 1 « TON PROFIL » (23/12/2026) ──
// Constaté à l'écran : 5 cm et 900 kg passaient « Continuer ». La base les refuse et refuse alors
// TOUTE l'écriture : le brouillon échouait sans rien dire et la personne ne lisait « Erreur lors de
// la sauvegarde » qu'à « Terminer », trois écrans plus loin.
test("taille et poids : une faute de frappe est arrêtée à l'étape, personne n'est refusé à tort", () => {
  const { taille, poids } = BORNES_MESURE;
  // Les limites sont LUES dans la migration : si la base change, ce test le dit.
  const sql = readFileSync("supabase/migrations/001_initial_schema.sql", "utf8");
  const cm = sql.match(/height_cm\s+smallint check \(height_cm > (\d+) and height_cm < (\d+)\)/);
  const kg = sql.match(/weight_kg\s+numeric\(5,2\) check \(weight_kg > (\d+) and weight_kg < (\d+)\)/);
  assert.ok(cm && kg, "les contraintes de taille et de poids ne se lisent plus dans la migration");
  assert.deepEqual([taille.min, taille.max, poids.min, poids.max], [Number(cm![1]) + 1, Number(cm![2]) - 1, Number(kg![1]) + 1, Number(kg![2]) - 1],
    "les bornes de saisie ne sont plus celles de la base : refus muet, ou personne refusée à tort");
  for (const v of ["175", "101", "249", "110", "152.5"]) assert.ok(mesureValide(v, taille), `taille ${v} refusée`);
  for (const v of ["5", "17", "1.75", "1,75", "100", "250", "1750", "", "abc", "-170", "1e2"]) assert.ok(!mesureValide(v, taille), `taille « ${v} » acceptée`);
  for (const v of ["72.5", "72,5", "72,", "31", "299", "160"]) assert.ok(mesureValide(v, poids), `poids ${v} refusé`);
  for (const v of ["900", "7", "30", "300", "", "72.5.1", "72,5,3", ",5"]) assert.ok(!mesureValide(v, poids), `poids « ${v} » accepté`);
  assert.equal(nombreSaisi("72,5"), 72.5, "la virgule n'est pas lue");
  const b = brouillon("profile", { ...R, age: "31", height_cm: "175", weight_kg: "72,5" });
  assert.deepEqual([b.age, b.height_cm, b.weight_kg], [31, 175, 72.5], "le brouillon n'enregistre pas ce qui a été saisi");
});

test("les trois champs sont du TEXTE filtré : la virgule arrive jusqu'au code, quel que soit le navigateur", () => {
  const ob = code("src/app/onboarding/page.tsx");
  // Un champ « nombre » rend une chaîne vide quand le navigateur ne reconnaît pas la virgule : « Poids à renseigner » devant un champ rempli.
  assert.ok(!/type="number"/.test(ob), "un champ « nombre » est revenu dans le questionnaire");
  assert.match(ob, /<input id=\{id\} type="text" inputMode=\{decimal \? "decimal" : "numeric"\} autoComplete="off" enterKeyHint=\{dernier \? "done" : "next"\}/, "le champ n'est plus un texte au clavier chiffré");
  assert.match(ob, /onChange=\{\(e\) => onChange\(decimal \? e\.target\.value\.replace\(\/\[\^\\d\.,\]\/g, ""\)\.slice\(0, 6\) : e\.target\.value\.replace\(\/\\D\/g, ""\)\.slice\(0, 4\)\)\}/, "le filtre de saisie a changé : lettres acceptées, ou virgule refusée");
  // Le filtre lui-même, rejoué : ce que le champ livre au code.
  const filtre = (v: string, decimal: boolean) => (decimal ? v.replace(/[^\d.,]/g, "").slice(0, 6) : v.replace(/\D/g, "").slice(0, 4));
  assert.equal(filtre("72,5", true), "72,5");
  assert.equal(filtre("72.5 kg", true), "72.5");
  assert.equal(filtre("1m75", false), "175");
  assert.equal(filtre("1978", false), "1978", "une année de naissance doit pouvoir se taper en entier, pour recevoir sa phrase");
  assert.ok(mesureValide(filtre("72,5", true), BORNES_MESURE.poids), "« 72,5 » tapé au clavier français est refusé");
  // « Terminer » envoie la même lecture que le brouillon.
  assert.match(ob, /height_cm: Math\.round\(nombreSaisi\(profile\.height_cm\) \?\? NaN\),\s*weight_kg: nombreSaisi\(profile\.weight_kg\) \?\? NaN,/, "« Terminer » relit la taille et le poids autrement que le brouillon");
  const hab = code("src/app/onboarding/habillage.ts");
  assert.match(hab, /export const CHAMP = "[^"]* aria-\[invalid=true\]:focus:border-amber-600 aria-\[invalid=true\]:focus:ring-amber-600\/20 aria-\[invalid=true\]:border-amber-600";/, "le contour d'erreur a disparu, n'est plus une variante, ou redevient vert quand le curseur y est");
});

test("chaque refus a sa phrase, sous les champs, figée au clic ; le curseur va au premier champ en cause", () => {
  const ob = code("src/app/onboarding/page.tsx");
  // L'ordre de l'écran : âge (vide, illisible, mineur), taille (vide, hors bornes), poids (vide, hors bornes), genre.
  const ordre = ['tr("age")]', 'tr("ageIllisible")]', 'tr("ageMin")]', 'sansUnite(tr("height"))]', 'tr("tailleBornes")]', 'sansUnite(tr("weight"))]', 'tr("poidsBornes")]', 'tr("gender")]'];
  const places = ordre.map((x) => ob.indexOf(x));
  assert.ok(places.every((x) => x > 0), "une des huit lignes de contrôle de l'étape 1 manque");
  assert.deepEqual([...places].sort((a, b) => a - b), places, "les contrôles ne sont plus dans l'ordre de l'écran : le curseur saute un champ refusé");
  assert.match(ob, /\[!!profile\.height_cm && !mesureValide\(profile\.height_cm, BORNES_MESURE\.taille\), `\$\{cid\}-taille`, tr\("tailleBornes"\)\]/, "une taille hors bornes passe « Continuer »");
  assert.match(ob, /\[!!profile\.weight_kg && !mesureValide\(profile\.weight_kg, BORNES_MESURE\.poids\), `\$\{cid\}-poids`, tr\("poidsBornes"\)\]/, "un poids hors bornes passe « Continuer »");
  assert.match(ob, /const phrases = new Set\(\[tr\("ageIllisible"\), tr\("ageMin"\), tr\("tailleBornes"\), tr\("poidsBornes"\), tr\("kmBornes"\), tr\("longueBornes"\), phraseJours\]\);/, "une des phrases retourne dans la liste « Il reste à renseigner »");
  assert.match(ob, /phrase: phrases\.has\(label\) \}\)\);/);
  // Figés au clic : un refus s'efface à la correction, aucun n'apparaît pendant la frappe.
  assert.match(ob, /if \(m\.length\) \{\s*setRefus\(m\);\s*setTente\(step\);/, "le refus n'est plus mémorisé au clic");
  assert.match(ob, /const manqueIci = tente === step \? refusEncoreVrais\(refus, manquants\(step\)\) : \[\];/, "les refus se recalculent de nouveau à chaque frappe");
  // Les phrases sont sous la rangée des champs, reliées à leur champ ; la barre du bas ne garde que la liste.
  assert.match(ob, /\{manqueIci\.some\(m => m\.phrase\) && \(\s*<div role="alert" className="mt-3 space-y-2">\s*\{manqueIci\.filter\(m => m\.phrase\)\.map\(m => <p key=\{m\.id\} id=\{`\$\{m\.id\}-erreur`\} className="text-sm text-amber-800">\{m\.label\}<\/p>\)\}/, "les phrases ne sont plus sous les champs");
  assert.match(ob, /\{manqueIci\.some\(m => !m\.phrase\) && \(\s*<p role="alert"[^>]*>\s*<AlertCircle[^>]*\/>\s*<span>\{tr\("missing"\)\} \{manqueIci\.filter\(m => !m\.phrase\)\.map\(m => m\.label\)\.join\(", "\)\}<\/span>/, "« Il reste à renseigner : Âge : 18 ans ou plus » est revenu dans la barre");
  assert.match(ob, /const phraseDe = \(id: string\) => \(manqueIci\.some\(x => x\.id === id && x\.phrase\) \? `\$\{id\}-erreur` : undefined\);/);
  assert.match(ob, /aria-invalid=\{invalide \? true : undefined\} aria-describedby=\{decritPar\}/, "l'erreur d'un champ n'est pas dite, ou pas reliée à sa phrase");
  for (const [champ, suite] of [["age", "entree(`${cid}-taille`, `${cid}-poids`)"], ["taille", "entree(`${cid}-poids`)"], ["poids", "entree()"]] as const) {
    assert.ok(ob.includes("invalide={manque(`${cid}-" + champ + "`)} decritPar={phraseDe(`${cid}-" + champ + "`)} onEntree={" + suite + "} />"), `le champ ${champ} ne signale plus son erreur, ou Entrée n'y fait plus ce qu'il faut`);
  }
  assert.match(ob, /decimal dernier invalide=\{manque\(`\$\{cid\}-poids`\)\}/, "le poids n'a plus son clavier à virgule");
  // Entrée : au champ vide suivant, sinon comme « Continuer » (un refus ne surgit pas parce qu'on a validé l'âge).
  assert.match(ob, /const vide = suivants\.map\(id => document\.getElementById\(id\) as HTMLInputElement \| null\)\.find\(el => el && !el\.value\);\s*if \(vide\) vide\.focus\(\); else continuer\(\);/, "Entrée dans l'âge déclenche de nouveau un refus de toute l'étape");
  // Le refus d'un champ s'oublie dès qu'on y touche : effacer « 5 » puis retaper « 175 » ne refait pas surgir la phrase au « 1 ».
  assert.match(ob, /const oublier = \(id: string\) => setRefus\(r => \(r\.some\(x => x\.id === id\) \? r\.filter\(x => x\.id !== id\) : r\)\);/, "le refus d'un champ n'est plus oublié quand on le modifie");
  for (const [champ, cle] of [["age", "age"], ["taille", "height_cm"], ["poids", "weight_kg"]] as const) {
    assert.ok(ob.includes("onChange={(v) => { if (v !== profile." + cle + ") oublier(`${cid}-" + champ + "`); setProfile(p => ({ ...p, " + cle + ": v })); }}"), `retaper dans le champ ${champ} fait revenir son refus`);
  }
  assert.match(ob, /onKeyDown=\{\(e\) => \{ if \(e\.key === "Enter" && onEntree\) \{ e\.preventDefault\(\); onEntree\(\); \} \}\}/, "la touche Entrée ne fait rien dans un champ");
  // Les textes, dans les 5 langues.
  for (const lg of ["fr", "en", "de", "es", "pt"] as const) {
    const t = OB[lg];
    for (const k of ["tailleBornes", "poidsBornes"]) {
      assert.ok(t[k] && !/\{min\}|\{max\}|101|249|299/.test(t[k]) && t[k].includes(k === "tailleBornes" ? "175" : "72") && t[k].endsWith("."), `${lg} : ${k} manque, affiche les limites de la base, ou ne donne pas d'exemple`);
      assert.ok(lg === "fr" || t[k] !== OB.fr[k], `${lg} : ${k} est resté en français`);
    }
    assert.ok(t.ageMin.includes("18") && t.ageMin.endsWith(".") && /^(O )?Pacevo /.test(t.ageMin), `${lg} : le message des 18 ans n'est plus une phrase`);
    assert.ok(t.ageIllisible && t.ageIllisible.includes("35") && !t.ageIllisible.includes("18") && (lg === "fr" || t.ageIllisible !== OB.fr.ageIllisible), `${lg} : la phrase de l'âge illisible manque, ou parle des 18 ans`);
  }
  assert.ok(OB.fr.tailleBornes.includes("centimètres") && OB.fr.poidsBornes.includes("kilos") && OB.fr.ageIllisible.includes("année de naissance"));
});

// ── QUESTIONNAIRE, ÉTAPE 2 « TON ENTRAÎNEMENT » (24/12/2026) ──
// Constaté à l'écran : « 5 séances par semaine » et AUCUN jour coché passaient « Continuer ». Le plan ne place
// rien hors des jours cochés (deux jours cochés = deux séances), et le coach lit une liste vide comme « tous les
// jours » : l'inverse de ce que la personne vient de dire.
test("étape 2 : autant de jours cochés que de séances, un jour au moins, et un seul suffit au plus petit choix", () => {
  const cas: [number | null, number[], ReturnType<typeof defautJours>][] = [
    [5, [1, 2], "trop-peu"], [3, [1, 1, 2], "trop-peu"], [7, [1, 2, 3, 4, 5, 6], "trop-peu"],
    [5, [], "aucun"], [2, [], "aucun"], [null, [], "aucun"],
    [5, [1, 2, 3, 4, 5], null], [7, [0, 1, 2, 3, 4, 5, 6], null], [3, [1, 2, 4], null], [null, [3], null],
    // On ne peut pas choisir moins de deux séances : qui n'a qu'un jour garde son jour vrai (relecture du 24/12/2026).
    [2, [6], null], [2, [1, 2], null],
  ];
  for (const [n, jours, attendu] of cas) {
    assert.equal(defautJours(n, jours), attendu, `${n} séances, jours ${JSON.stringify(jours)}`);
    assert.equal(joursSuffisants(n, jours), attendu == null);
  }
  const ob = code("src/app/onboarding/page.tsx");
  assert.equal(SEANCES_MIN, 2);
  assert.match(ob, /options=\{\[SEANCES_MIN, 3, 4, 5, 6, 7\]\.map\(n => \(\{ v: n, l: String\(n\) \}\)\)\}/, "le plus petit choix de séances n'est plus celui que la règle des jours connaît");
  // Un questionnaire repris s'arrête à cette étape tant que les deux réponses se contredisent.
  const incoherent = { ...NEUF, ...brouillon("profile", R), ...brouillon("training", { ...R, days_per_week: 5, available_days: [2, 3] }) };
  assert.equal(reprendre(incoherent)!.etape, "training", "la reprise saute une étape dont deux réponses se contredisent");
  assert.equal(reprendre({ ...incoherent, available_days: [1, 2, 3, 4, 5] })!.etape, "health");
  assert.match(ob, /const defaut = defautJours\(profile\.days_per_week, profile\.available_days\);/);
  assert.match(ob, /\[defaut != null, `\$\{cid\}-jours`, phraseJours\]/, "des jours trop peu nombreux passent « Continuer »");
  assert.match(ob, /const phraseJours = defaut === "aucun" \? tr\("joursAucun"\) : tr\("joursInsuffisants", \{ n: profile\.days_per_week \?\? 0 \}\);/, "« choisis moins de séances » est dit à qui n'a coché aucun jour");
  // La phrase est sous les jours (là où ça se corrige), reliée au groupe, pas dans la liste de la barre du bas.
  assert.match(ob, /\{manqueIci\.filter\(m => m\.id === `\$\{cid\}-jours`\)\.map\(m => <p key=\{m\.id\} id=\{`\$\{m\.id\}-erreur`\} role="alert" className="mt-3 text-sm text-amber-800">\{m\.label\}<\/p>\)\}/, "le refus des jours n'est plus dit sous les jours");
  assert.match(ob, /<Cases id=\{`\$\{cid\}-jours`\}[^>]* erreur=\{manque\(`\$\{cid\}-jours`\) \? `\$\{cid\}-jours-erreur` : undefined\}/, "la phrase n'est plus reliée au groupe des jours");
  assert.match(ob, /aria-describedby=\{\[aide \? `\$\{id\}-a` : "", erreur \?\? ""\]\.filter\(Boolean\)\.join\(" "\) \|\| undefined\}/);
  assert.match(ob, /<Question id=\{`\$\{cid\}-jours`\}[^>]* marque=\{marqueManque\(`\$\{cid\}-jours`\)\}/, "la question des jours n'a plus sa mention « À renseigner »");
  for (const lg of ["fr", "en", "de", "es", "pt"] as const) {
    const t = OB[lg].joursInsuffisants, a = OB[lg].joursAucun;
    assert.ok(t && t.split("{n}").length === 3 && t.endsWith(".") && (lg === "fr" || t !== OB.fr.joursInsuffisants), `${lg} : la phrase des jours manque, ne cite pas le nombre de séances, ou est restée en français`);
    assert.ok(a && !a.includes("{") && a.endsWith(".") && (lg === "fr" || a !== OB.fr.joursAucun), `${lg} : la phrase « aucun jour » manque ou est restée en français`);
  }
  // « Hake die Tage ab » = « coche les jours » : la consigne allemande disait l'inverse (relevé par @Maestro).
  assert.ok(!/\bhake\b/i.test(OB.de.daysHint) && /^Wähle die Tage ab\b/.test(OB.de.daysHint), "en allemand, l'aide des jours dit de nouveau de cocher");
});

// Constaté par trois relectures : après le refus « 5 séances, 2 jours », passer à 4 séances effaçait la phrase
// (elle cite le nombre, et les libellés étaient comparés) alors qu'il manquait toujours des jours.
test("un refus reste affiché tant qu'il est vrai, avec le libellé du moment ; rien de nouveau avant le clic suivant", () => {
  const refuses = [{ id: "jours", label: "5 séances" }, { id: "terrains", label: "Terrain" }];
  // Le nombre de séances a changé : le refus des jours reste, avec la phrase d'aujourd'hui.
  assert.deepEqual(refusEncoreVrais(refuses, [{ id: "jours", label: "4 séances" }, { id: "terrains", label: "Terrain" }]), [{ id: "jours", label: "4 séances" }, { id: "terrains", label: "Terrain" }]);
  // Corrigé : il s'efface. Un manque apparu depuis (« cotes ») attend le « Continuer » suivant.
  assert.deepEqual(refusEncoreVrais(refuses, [{ id: "terrains", label: "Terrain" }, { id: "cotes", label: "Côtes" }]), [{ id: "terrains", label: "Terrain" }]);
  assert.deepEqual(refusEncoreVrais([], [{ id: "jours", label: "x" }]), []);
  // Un champ chiffré n'oublie son refus que si sa valeur CHANGE : une lettre filtrée ne l'efface pas.
  const ob = code("src/app/onboarding/page.tsx");
  for (const [champ, id] of [["age", "age"], ["height_cm", "taille"], ["weight_kg", "poids"]]) {
    assert.ok(ob.includes("onChange={(v) => { if (v !== profile." + champ + ") oublier(`${cid}-" + id + "`); setProfile(p => ({ ...p, " + champ + ": v })); }}"), `${champ} : le refus s'oublie sur une valeur inchangée, ou ne s'oublie plus`);
  }
});

test("étape 2 : des questions, une barre du bas qui se lit, des choix qui ne se chevauchent pas, des tuiles de même hauteur", () => {
  const ob = code("src/app/onboarding/page.tsx");
  // « Il reste à renseigner : Depuis combien de temps cours-tu ?, Séances de course par semaine, … » : des noms courts, dans l'ordre de l'écran.
  const ordre = ['tr("cAnciennete")]', 'tr("c30")]', 'tr("cKm")]', 'tr("cSeances")]', "phraseJours]", 'tr("cTerrains")]', 'tr("cCotes")]'];
  const places = ordre.map((x) => ob.indexOf(x));
  assert.ok(places.every((x) => x > 0), "un des six contrôles de l'étape 2 manque, ou reprend l'intitulé entier de la question");
  assert.deepEqual([...places].sort((a, b) => a - b), places, "les contrôles de l'étape 2 ne sont plus dans l'ordre de l'écran");
  for (const lg of ["fr", "en", "de", "es", "pt"] as const) {
    const t = OB[lg];
    for (const k of ["cAnciennete", "c30", "cSeances", "cTerrains", "cCotes"]) {
      assert.ok(t[k] && t[k].length <= 30 && !/[?¿.]/.test(t[k]), `${lg} : ${k} manque, ou n'est pas un nom court`);
    }
    // Chaque intitulé de l'étape est une QUESTION (avant : « Ton terrain habituel », « Les côtes et le dénivelé »).
    for (const k of ["expTitle", "dpwShort", "daysShortTitle", "terrTitle", "elevTitle"]) assert.ok(t[k]?.endsWith("?"), `${lg} : ${k} n'est plus une question`);
    // L'aide du terrain aide à répondre : plus de conseil d'entraînement au milieu du formulaire.
    assert.ok(t.terrHint2.length <= 30 && t.terrHint2.split(".").length === 2, `${lg} : l'aide du terrain redonne un conseil d'entraînement`);
    // « 6-10 ans » puis « 10 ans et + » : dix ans tombait dans deux cases. Plus de tiret entre deux chiffres non plus.
    assert.ok(!/\d\s*[-–]\s*\d/.test(t.exp4 + t.exp8) && /3\D+5/.test(t.exp4) && /6\D+10/.test(t.exp8), `${lg} : une tranche d'ancienneté est écrite avec un tiret`);
    assert.ok(/^(Plus de|More than|Mehr als|Más de|Mais de) 10 /.test(t.exp12), `${lg} : « plus de 10 ans » chevauche de nouveau « 6 à 10 ans »`);
  }
  assert.equal(OB.es.cAnciennete, "Experiencia");
  // En français, « ? » et « : » ne partent pas seuls à la ligne.
  for (const k of ["dpwShort", "daysShortTitle", "terrTitle", "elevTitle"]) assert.ok(OB.fr[k].endsWith("\u00a0?"), `fr : ${k} peut laisser son « ? » seul à la ligne`);
  for (const k of ["joursInsuffisants", "ageMin", "ageIllisible", "tailleBornes", "poidsBornes"]) assert.ok(/\u00a0: /.test(OB.fr[k]) && !/ : /.test(OB.fr[k]), `fr : ${k} peut laisser son « : » seul à la ligne`);
  // Les quatre réponses sur les côtes tiennent chacune sur UNE ligne : deux colonnes, jamais quatre (vu à 1280 px le 24/12/2026).
  assert.match(ob, /<Choix id=\{`\$\{cid\}-denivele`\} variante="tuiles" grille="grid-cols-2" aide/, "les réponses sur les côtes repassent sur quatre colonnes et se coupent en deux lignes");
  // Une tuile sur deux lignes était seule plus haute que ses voisines.
  assert.match(code("src/app/onboarding/habillage.ts"), /export const TUILE = `flex h-full min-h-11 items-center/, "les tuiles d'une même rangée n'ont plus la même hauteur");
});

test("étape 3 : la barre du bas résume les deux listes, « Rien à signaler » est annoncé, les situations se lisent comme des phrases", () => {
  const ob = code("src/app/onboarding/page.tsx");
  // « Il reste à renseigner : Santé & antécédents » : aucun intitulé de l'écran ne portait ce nom (vu le 24/12/2026).
  assert.match(ob, /\[!healthAnswered, `\$\{cid\}-sante`, tr\("cSante"\)\],\s*\[!aptRepondu, `\$\{cid\}-aptitude`, APTITUDE_UI\[[^\]]*\]\.titre\],/, "la barre du bas ne nomme plus les deux réponses attendues par ce que l'écran affiche");
  assert.doesNotMatch(ob, /tr\("healthTitle"\)/, "« Santé & antécédents » est revenu dans la barre du bas");
  // « Rien à signaler » est sous les DEUX listes : la première le dit, et sa phrase est lue avec le groupe de cases.
  assert.match(ob, /aide=\{key === "health_conditions" \? tr\("condHint", \{ rien: tr\("healthNoneLong"\) \}\) : undefined\}/, "la première liste ne dit plus où est « Rien à signaler »");
  assert.match(ob, /<Cases id=\{`\$\{cid\}-\$\{suffixe\}`\} disposition="flex flex-wrap gap-2" aide=\{key === "health_conditions"\}/, "l'aide de la première liste n'est plus reliée à ses cases");
  for (const lg of ["fr", "en", "de", "es", "pt"] as const) {
    const t = OB[lg];
    assert.ok(t.cSante && t.cSante.length <= 30 && !/[?¿.&]/.test(t.cSante), `${lg} : cSante manque, ou n'est pas un nom court`);
    assert.ok(t.condHint?.includes("{rien}") && t.healthNoneLong, `${lg} : l'aide ne cite plus la case « Rien à signaler »`);
    assert.ok(t.facultatif && t.facultatif.length <= 12, `${lg} : la mention « Facultatif » manque`);
  }
  assert.ok(OB.fr.condHint.includes("«\u00a0{rien}\u00a0»"), "fr : un guillemet peut partir seul à la ligne");
  // Les sept situations sont des PHRASES : alignées à gauche, une case devant. Centrées sur trois lignes, elles ne se lisaient pas.
  assert.ok(TUILE.includes("justify-center") && TUILE.includes("text-center"), "la tuile ordinaire n'est plus centrée");
  assert.ok(/\bjustify-start\b/.test(TUILE_PHRASE) && /\btext-left\b/.test(TUILE_PHRASE) && /\bgap-3\b/.test(TUILE_PHRASE), "la tuile de phrase n'est pas alignée à gauche");
  assert.ok(!/justify-center|text-center|gap-1\.5/.test(TUILE_PHRASE), "la tuile de phrase garde deux classes de la même propriété");
  assert.equal(TUILE_PHRASE.split(" ").length, TUILE.split(" ").length, "la tuile de phrase ne reprend plus tout l'habillage de la tuile (coché, survol, contour au clavier)");
  assert.match(ob, /\.questions\[q\] \}\)\)\} phrases \/>/, "les sept situations ne sont plus rendues comme des phrases");
  assert.match(ob, /<span className=\{phrases \? TUILE_PHRASE : TUILE\}>\s*\{phrases \? <CaseDessinee coche=\{coche\} \/> : coche && <Check /, "une phrase à cocher n'a plus sa case visible devant le texte");
  // La case dessinée : décorative, cochée par une COCHE (pas par la couleur seule), et visible vide sur blanc (`zinc-300` y faisait 1,5:1).
  assert.match(ob, /function CaseDessinee\(\{ coche \}: \{ coche: boolean \}\) \{\s*return \(\s*<span aria-hidden="true" className=\{`flex h-5 w-5 shrink-0[^`]*\$\{coche \? "border-emerald-600 bg-emerald-600 text-white" : "border-zinc-500 bg-white"\}`\}>\s*\{coche && <Check className="h-3\.5 w-3\.5" \/>\}\s*<\/span>/, "la case dessinée n'est plus décorative, ne porte plus de coche, ou ne se voit plus quand elle est vide");
  // « Aucune de ces situations » et « Rien à signaler » sont les deux réponses « rien » de l'étape : même dessin, et l'aide dit de les « cocher ».
  assert.match(ob, /<span className=\{`\$\{TUILE_PHRASE\} w-full`\}>\s*<CaseDessinee coche=\{aptAucune\} \/>/, "« Aucune de ces situations » n'a plus le dessin des situations qu'elle clôt");
  assert.match(ob, /<span className=\{`\$\{TUILE_PHRASE\} w-full`\}>\s*<CaseDessinee coche=\{healthNone\} \/>\s*\{tr\("healthNoneLong"\)\}/, "« Rien à signaler » n'a pas de case alors que l'aide dit de la cocher");
  // Après « Continuer » à vide, le bloc de santé (deux listes) est plus haut que l'écran : il se cale sur son début, pas sur son milieu.
  assert.match(ob, /const haut = !!cible && cible\.getBoundingClientRect\(\)\.height > window\.innerHeight \* 0\.6;\s*cible\?\.scrollIntoView\(\{ behavior: doux \? "smooth" : "auto", block: haut \? "start" : "center" \}\);/, "après un refus, un bloc haut est de nouveau centré sur son milieu : son intitulé et son aide sortent de l'écran");
  // L'aide dit où est la case sans laisser croire qu'il y en a une sous chaque liste.
  assert.ok(/juste après la liste des blessures/.test(OB.fr.condHint) && !/deux listes|both lists|beiden Listen|dos listas|duas listas/.test(LG.map((l) => OB[l].condHint).join(" ")), "l'aide laisse croire que « Rien à signaler » est sous chacune des deux listes");
  assert.ok(/^Kreuze an/.test(OB.de.condHint) && /^Assinala/.test(OB.pt.condHint) && /Se nada se aplicar/.test(OB.pt.condHint), "de ou pt : l'aide n'emploie plus le verbe du reste de l'écran");
  // La note libre est la seule réponse facultative de l'étape : elle le dit.
  assert.match(ob, /<label htmlFor=\{`\$\{cid\}-notes`\}[^>]*>\{tr\("notesTitle"\)\}<\/label>\s*<span id=\{`\$\{cid\}-notes-facultatif`\}[^>]*>\{tr\("facultatif"\)\}<\/span>/, "la note libre ne dit plus qu'elle est facultative");
  assert.match(ob, /aria-describedby=\{`\$\{cid\}-notes-facultatif \$\{cid\}-notes-aide`\}/, "« Facultatif » n'est pas lu avec le champ de la note");
});

console.log(`\n${passed} test(s) passé(s), ${fails.length} échec(s)`);
if (fails.length) { for (const f of fails) console.log("  ✗ " + f); process.exit(1); }
