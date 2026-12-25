/**
 * L'ACCORD « TEXTES RÉDIGÉS PAR IA », À PART ET FACULTATIF (juriste et gardien des données de santé, 06/12/2026).
 *
 * Constaté : l'envoi à Google (Gemini) était rangé dans l'accord santé OBLIGATOIRE, alors que le
 * plan se calcule sans IA ; la politique disait « données d'entraînement » quand l'invite emportait
 * antécédents, douleurs et note santé ; les routes de l'IA ne vérifiaient même pas l'accord santé
 * (seules les pages le faisaient) ; et les pesées survivaient à une suppression de compte ratée.
 */
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { aAccordIA, aConsenti, etatAccordIA, champsAccordIA, champsConsentement, CONSENTEMENT_EFFACE } from "../src/lib/auth/consentement";
import { ACCORD_IA } from "../src/components/auth/accordIAI18n";
import { AUTH } from "../src/components/auth/authI18n";
import { LEGAL } from "../src/app/legalI18n";

let passed = 0; const fails: string[] = [];
function test(nom: string, fn: () => void) {
  try { fn(); passed++; console.log(`  OK ${nom}`); }
  catch (e) { fails.push(`${nom} — ${(e as Error).message}`); console.log(`  ✗ ${nom}`); }
}
function codeOf(path: string): string {
  return readFileSync(path, "utf8")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .split("\n").map((l) => l.replace(/(^|[^:])\/\/.*$/, "$1")).join("\n");
}
const MAINTENANT = new Date("2026-12-06T12:00:00Z");
const sante = champsConsentement("ecran", MAINTENANT);

test("l'accord IA ne vaut rien sans l'accord santé, et se donne, se refuse, se retire", () => {
  assert.equal(aAccordIA({ ...champsAccordIA(true, MAINTENANT) }), false, "un accord IA seul ouvrirait Gemini à un compte sans accord santé");
  assert.equal(aConsenti(sante), true);
  assert.equal(aAccordIA(sante), false, "l'accord santé seul ne vaut plus accord IA");
  assert.equal(etatAccordIA(sante), "inconnu");
  const oui = { ...sante, ...champsAccordIA(true, MAINTENANT) };
  assert.equal(aAccordIA(oui), true);
  assert.equal(etatAccordIA(oui), "oui");
  const retire = { ...oui, ...champsAccordIA(false, MAINTENANT) };
  // GoTrue supprime une clé mise à `null` : on rejoue ce comportement.
  const apres = Object.fromEntries(Object.entries(retire).filter(([, v]) => v !== null));
  assert.equal(aAccordIA(apres), false, "le retrait ne ferme pas Gemini");
  assert.equal(etatAccordIA(apres), "non");
  assert.ok("consentement_ia_le" in CONSENTEMENT_EFFACE && "consentement_ia_refus_le" in CONSENTEMENT_EFFACE, "un accord IA survit à l'effacement des accords");
});

// Les routes qui envoient les données d'un coureur à Gemini, et l'appel qui le prouve.
// L'analyse de séance vit dans `lib/ai/analyserSeance` depuis le 21/12/2026 : la route ET le serveur y passent.
const ROUTES_COUREUR = [...["session", "bilan", "cours", "ajustement"].map((r) => `src/app/api/ai/${r}/route.ts`), "src/lib/ai/analyserSeance.ts"];

test("chaque route de l'IA refuse sans les deux accords, AVANT d'appeler Gemini", () => {
  for (const f of ROUTES_COUREUR) {
    const c = codeOf(f);
    const porte = c.indexOf("refusSansAccordIA(user.app_metadata)");
    assert.ok(porte > 0, `${f} n'a plus la porte de l'accord IA`);
    assert.ok(porte < c.indexOf("generateContent("), `${f} appelle Gemini avant la porte`);
    assert.match(c, /if \(sansAccord\) return /, `${f} calcule la porte mais ne s'en sert pas`);
  }
  const support = codeOf("src/app/api/ai/support/route.ts");
  const porte = support.indexOf("if (!aAccordIA(user.app_metadata))");
  assert.ok(porte > 0 && porte < support.indexOf("generateContent("), "l'assistant envoie l'état du compte à Gemini sans accord IA");
});

test("la relecture Premium de nuit et les outils de l'admin relisent l'accord du coureur", () => {
  assert.match(codeOf("src/lib/ai/autoCoach.ts"), /const relecture = coachAvance && await accordIADuCompte\(admin as unknown as SupabaseClient, userId\)\n\s*\? await relireSemaine\(/,
    "la relecture Premium envoie le dossier du coach à Gemini sans accord IA");
  for (const r of ["analyze-session", "coach-analyze", "generate-plan"]) {
    const c = codeOf(`src/app/api/admin/${r}/route.ts`);
    const porte = c.indexOf("if (!(await accordIADuCompte(admin, user_id)))");
    assert.ok(porte > 0, `admin/${r} n'a plus la porte`);
    let appels = 0;
    for (const appel of ["generateContent(", "buildAthleteContext(", 'gem("gemini', "fetch(GEMINI_URL"]) {
      const i = c.indexOf(appel);
      if (i >= 0) { appels++; assert.ok(porte < i, `admin/${r} : ${appel} avant la porte`); }
    }
    assert.ok(appels > 0, `admin/${r} : plus aucun appel reconnu, le test ne prouve plus rien`);
  }
});

test("aucun nouvel appel à Gemini n'échappe à la revue", () => {
  // Les seuls fichiers qui appellent le modèle. Un ajout ici se fait APRÈS avoir vérifié qu'il
  // passe par la porte (données d'un coureur) ou qu'il n'envoie que des données publiques.
  const CONNUS = new Set([
    ...ROUTES_COUREUR, "src/app/api/ai/support/route.ts",
    "src/lib/ai/relectureServeur.ts", // appelée par autoCoach, derrière accordIADuCompte
    "src/app/api/admin/analyze-session/route.ts", "src/app/api/admin/coach-analyze/route.ts", "src/app/api/admin/generate-plan/route.ts",
    "src/app/api/admin/compta/lire/route.ts", // pièces comptables de l'éditeur, aucun coureur
    "src/app/api/cron/heure-depart/route.ts", // nom et date d'une course publique
    "src/lib/newsletter/resume.ts", "src/lib/races/sitesOfficiels.ts", // pages publiques
    "src/lib/ai/gemini.ts",
  ]);
  const vus: string[] = [];
  const parcourir = (d: string) => {
    for (const n of readdirSync(d)) {
      const p = join(d, n);
      if (statSync(p).isDirectory()) parcourir(p);
      else if (/\.tsx?$/.test(n) && /generateContent\(|googleapis\.com\/v1beta/.test(codeOf(p))) vus.push(p);
    }
  };
  parcourir("src");
  const inconnus = vus.filter((p) => !CONNUS.has(p));
  // Le nom COMPLET n'entre dans aucune invite : le prénom seul (premier mot), comme le dit la politique.
  for (const p of CONNUS) {
    const c = codeOf(p);
    assert.doesNotMatch(c, /\$\{\s*(p|profile|prof|profil)\?\.full_name|name: (p|profile)\?\.full_name/, `${p} met le nom complet dans une invite`);
  }
  assert.deepEqual(inconnus, [], `appel à Gemini non revu : ${inconnus.join(", ")}`);
});

test("la case santé ne range plus Google dedans, et la politique dit ce que Gemini reçoit", () => {
  for (const [lang, a] of Object.entries(AUTH)) {
    assert.doesNotMatch(a.signup.consentSante, /envoyées à Google|sent to Google|übermittelt\.$|se envían a Google|enviados à Google/, `${lang} : l'envoi à Google est encore dans l'accord santé`);
  }
  assert.match(AUTH.fr.signup.consentSante, /bilan du matin.*note santé.*accord à part, facultatif/);
  const destinataires = LEGAL.fr.privacy.sections.find((s) => s.title.startsWith("5."))!.list!.find((l) => l.startsWith("Google (Gemini"))!;
  for (const mot of ["seulement si tu l'as accepté à part", "douleurs", "antécédents", "note santé", "bilan du matin", "VFC", "objectif de course", "mode poids", "terrains", "météo", "premier mot du nom de ton profil", "Jamais ton e-mail"]) {
    assert.ok(destinataires.includes(mot), `la politique ne dit plus « ${mot} » de ce que reçoit Gemini`);
  }
  assert.ok(!/nom de famille/.test(destinataires), "la politique promet de nouveau de ne pas envoyer le nom de famille : c'est le premier mot du profil qui part");
  for (const [lang, t] of Object.entries(ACCORD_IA)) assert.ok(/(objectif|goal|Wettkampfziel|objetivo)/.test(t.envoye) && /(poids|weight|Gewicht|peso)/.test(t.envoye), `${lang} : l'écran d'accord tait l'objectif ou le mode poids`);
  assert.ok(!destinataires.includes("données d'entraînement transmises"), "la politique réduit de nouveau l'envoi à des « données d'entraînement »");
  for (const lang of ["en", "de", "es", "pt"] as const) {
    const l = LEGAL[lang].privacy.sections.find((s) => s.title.startsWith("5."))!.list!.find((x) => x.startsWith("Google (Gemini"))!;
    assert.ok(/(HRV|VFC)/.test(l) && !/(training data sent|Trainingsdaten zum|datos de entrenamiento enviados|dados de treino enviados)/.test(l), `${lang} : la politique n'est pas à jour`);
  }
});

test("chaque famille de données du dossier envoyé est dite, dans la politique ET sur l'écran, en 5 langues", () => {
  // Les familles que le dossier du coach (coachContext) et la route des cours mettent RÉELLEMENT dans
  // l'invite (3e relecture du 06/12/2026 : cycle, notes de ressenti, chaussures, altitude avaient échappé).
  const dossier = codeOf("src/lib/ai/coachContext.ts");
  for (const marque of ["PHASE DU CYCLE", "Notes récentes de l'athlète", "USURE DES CHAUSSURES", "Note santé écrite par l'athlète", "DOULEUR(S) SIGNALÉE(S)", "VFC ("]) {
    assert.ok(dossier.includes(marque), `le dossier n'émet plus « ${marque} » : revoir cette liste`);
  }
  assert.ok(codeOf("src/app/api/ai/cours/route.ts").includes("Derniers messages de l'équipe"), "revoir la mention des messages de l'équipe");
  const FAMILLES: Record<string, RegExp[]> = {
    fr: [/cycle/, /notes de ressenti/, /chaussures/, /altitude/, /pesée/, /VFC/, /douleurs/, /note santé/, /objectif de course/],
    en: [/cycle/, /post-run notes/, /shoes/, /altitude/, /weigh-ins/, /HRV/, /pain/, /health note/, /race goal/],
    de: [/[Zz]yklus/, /Notiz(en)? nach dem Lauf/, /Schuhe/, /Höhe/, /Wiegungen/, /HRV/, /Schmerzen/, /Gesundheitsnotiz/, /Wettkampfziel/],
    es: [/ciclo/, /notas tras la sesión/, /zapatillas/, /altitud/, /pesajes/, /VFC/, /dolores/, /nota de salud/, /objetivo de carrera/],
    pt: [/ciclo/, /notas pós-sessão/, /sapatilhas/, /altitude/, /pesagens/, /VFC/, /dores/, /nota de saúde/, /objetivo de prova/],
  };
  for (const [lang, motifs] of Object.entries(FAMILLES)) {
    const politique = LEGAL[lang as keyof typeof LEGAL].privacy.sections.find((s) => s.title.startsWith("5."))!.list!.find((l) => l.startsWith("Google (Gemini"))!;
    const ecran = ACCORD_IA[lang as keyof typeof ACCORD_IA].envoye;
    for (const m of motifs) {
      assert.match(politique, m, `${lang} : la politique tait ${m}`);
      assert.match(ecran, m, `${lang} : l'écran d'accord tait ${m}`);
    }
  }
  assert.match(LEGAL.fr.privacy.sections.find((s) => s.title.startsWith("5."))!.list!.find((l) => l.startsWith("Google (Gemini"))!, /derniers messages de l'équipe/);
});

test("les textes de l'accord IA existent dans les 5 langues, complets", () => {
  const cles = Object.keys(ACCORD_IA.fr).sort();
  for (const [lang, t] of Object.entries(ACCORD_IA)) {
    assert.deepEqual(Object.keys(t).sort(), cles, lang);
    for (const [k, v] of Object.entries(t)) assert.ok(v.trim().length > 0, `${lang}.${k} vide`);
  }
  assert.deepEqual(Object.keys(ACCORD_IA).sort(), ["de", "en", "es", "fr", "pt"]);
});

test("la suppression de compte efface les pesées avant le profil, et lit l'erreur", () => {
  const c = codeOf("src/app/api/account/delete/route.ts");
  const pesees = c.indexOf(`const { error: ePesees } = await admin.from("weight_logs").delete().eq("user_id", user.id);`);
  assert.ok(pesees > 0, "les pesées ne sont plus effacées à part");
  assert.ok(pesees < c.indexOf(`admin.from("profiles").delete()`), "les pesées sont effacées après le profil");
  assert.match(c, /if \(ePesees\) return echec\(/, "l'erreur d'effacement des pesées n'est pas lue");
});

test("la route d'accord n'écrit que pour soi, un booléen strict, et lit son erreur", () => {
  const c = codeOf("src/app/api/auth/accord-ia/route.ts");
  assert.match(c, /if \(!aConsenti\(user\.app_metadata\)\) return/);
  assert.match(c, /if \(typeof corps\.accord !== "boolean"\) return/);
  assert.match(c, /updateUserById\(user\.id, \{ app_metadata: champsAccordIA\(corps\.accord\) \}\)/);
  assert.match(c, /if \(error\) \{\n\s*await journaliserEchec\(/);
});

console.log(`\n${passed} test(s) passé(s), ${fails.length} échec(s)`);
if (fails.length) { for (const f of fails) console.log("  ✗ " + f); process.exit(1); }
