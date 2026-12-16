/**
 * CRASH-TESTS DE LA MESSAGERIE (2e passe) ET DU COURS — 16/12/2026.
 *
 * Ce qui a été TROUVÉ en les écrivant, et qui est figé ici :
 *
 *  Messagerie
 *  1. Les refus arrivaient en FRANÇAIS dans les 5 langues (« Message refusé : … », « Tu envoies
 *     beaucoup de messages… ») : la route envoie maintenant un code, l'écran le traduit.
 *  2. Deux appuis rapides (ou Entrée puis le bouton) envoyaient DEUX fois le message : le verrou
 *     était un état React, lu périmé dans la même image.
 *  3. Hors ligne, l'envoi échouait en « Envoi impossible », sans dire que c'était le réseau.
 *  4. Une panne d'écriture renvoyait le message brut de la base à l'écran et n'allait PAS dans
 *     error_logs ; une panne de lecture répondait « Message introuvable » (404).
 *  5. Le compteur de non-lus répondait 0 sur une panne : au tour suivant, les messages déjà là
 *     redevenaient « nouveaux » (son, alerte, notification).
 *  6. Aucune cadence sur les messages au COACH, alors que chacun envoie un e-mail : un script
 *     remplissait sa boîte et vidait le quota d'e-mails de Pacevo.
 *  7. Un lien collé restait du texte mort.
 *
 *  Cours
 *  8. Le badge « Expert du cours » croyait le navigateur sur parole : `{ score: 9, total: 10 }`
 *     ou `{ score: 1e9, total: 1 }` (« 100000000000 % » dans la notification) le débloquaient ;
 *     une panne de lecture faisait écrire un doublon ; l'échec d'écriture était muet.
 *  9. Le chat du cours : un corps illisible faisait un 500, une question de 50 000 caractères
 *     partait entière au modèle, un rôle forgé dans l'historique faisait échouer l'appel.
 *
 *   npx tsx tests/messagerie-cours.crash.test.ts
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { codeEchec, decouperLiens, CODES_ENVOI } from "../src/lib/messages/conversation";
import { scoreBadgeValide } from "../src/lib/cours/badge";
import { getCoursContent } from "../src/data/cours";

let passed = 0; const fails: string[] = [];
function test(nom: string, fn: () => void | Promise<void>) {
  return Promise.resolve().then(fn).then(
    () => { passed++; console.log("  OK " + nom); },
    (e) => { fails.push(`${nom} — ${(e as Error).message}`); console.log("  ✗ " + nom + "\n      " + (e as Error).message); });
}
const codeNu = (p: string) => readFileSync(p, "utf8").replace(/\/\*[\s\S]*?\*\//g, "")
  .split("\n").map((l) => l.replace(/(^|[^:])\/\/.*$/, "$1")).join("\n");

(async () => {
  console.log("\nMessagerie — raisons d'échec traduites");
  await test("le code de la route prime ; à défaut, il se déduit du statut HTTP", () => {
    assert.equal(codeEchec(429, { code: "cadence", error: "Tu envoies…" }), "cadence");
    assert.equal(codeEchec(400, { code: "vide" }), "vide", "le code de la route est ignoré au profit du statut");
    assert.equal(codeEchec(422, { motif: "grossierete" }), "grossierete");
    assert.equal(codeEchec(413, {}), "trop_long");
    assert.equal(codeEchec(403, null), "pas_ami");
    assert.equal(codeEchec(404, "texte"), "introuvable");
    assert.equal(codeEchec(500, { code: "inventé" }), "panne", "un code inconnu ne doit pas passer tel quel");
    assert.equal(codeEchec(503, {}), "panne");
  });

  await test("chaque code a son texte dans les 5 langues (plus de phrase française pour tous)", () => {
    const src = readFileSync("src/components/messages/MessageThread.tsx", "utf8");
    const blocs = src.split(/\n {2}(?:fr|en|de|es|pt): \{\n/).slice(1);
    assert.equal(blocs.length, 5, "les 5 dictionnaires du fil n'ont pas été trouvés");
    for (const [i, b] of blocs.entries()) {
      for (const c of [...CODES_ENVOI.filter((x) => x !== "grossierete"), "grossierete", "grossiereteSansMot", "horsLigne"]) {
        assert.match(b, new RegExp(`"e\\.${c}": "[^"]{10,}"`), `langue n° ${i + 1} : « e.${c} » manque`);
      }
      assert.match(b, /"e\.trop_long": "[^"]*\{max\}/, `langue n° ${i + 1} : la limite n'est plus dite`);
      assert.match(b, /"e\.grossierete": "[^"]*\{mot\}/, `langue n° ${i + 1} : le mot refusé n'est plus dit`);
    }
  });

  const fil = codeNu("src/components/messages/MessageThread.tsx");
  await test("l'écran traduit le code (et n'affiche plus `j.error` brut)", () => {
    assert.match(fil, /const code = codeEchec\(r\.status, j\);/);
    assert.doesNotMatch(fil, /echec\(j\.error \|\|/, "le texte français de la route est de nouveau affiché tel quel");
  });

  await test("double envoi : le verrou est une RÉFÉRENCE posée avant tout `await`, et levée à la fin", () => {
    const corps = fil.slice(fil.indexOf("const doSend = async () => {"), fil.indexOf("const restore = async"));
    assert.match(corps, /if \(\(!body\.trim\(\) && pending\.length === 0\) \|\| envoiRef\.current\) return;/);
    assert.ok(corps.indexOf("envoiRef.current = true;") < corps.indexOf("await "), "le verrou est posé après un await : deux appuis passent");
    assert.match(corps, /finally \{ envoiRef\.current = false; setSending\(false\); \}/);
  });

  await test("hors ligne : on ne fait pas semblant d'envoyer, le texte reste et la raison est dite", () => {
    assert.match(fil, /if \(typeof navigator !== "undefined" && navigator\.onLine === false\) \{ setErreur\(d\["e\.horsLigne"\]\); return; \}/);
  });

  await test("le fil tutoie (plus de « Vous ne vous suivez plus » ni « Suivez-vous », constaté en prod le 16/12/2026)", () => {
    const fr = readFileSync("src/components/messages/MessageThread.tsx", "utf8").split(/\n {2}en: \{\n/)[0];
    assert.doesNotMatch(fr, /Vous ne vous suivez|Suivez-vous|vous puissiez|vous pourrez|il faut vous suivre/, "le vouvoiement est revenu dans le fil");
    assert.match(fr, /"plusAmi": "\{nom\} et toi [^"]*suis \{nom\} depuis son profil/, "le bandeau ne dit plus quoi faire pour reprendre la conversation");
  });

  console.log("\nMessagerie — liens");
  await test("http(s) et www deviennent des liens ; la ponctuation finale reste dehors", () => {
    const m = decouperLiens("Regarde https://pacevo.fr/courses. Et www.exemple.org/a_(b) !");
    const liens = m.filter((x) => x.lien).map((x) => x.lien);
    assert.deepEqual(liens, ["https://pacevo.fr/courses", "https://www.exemple.org/a_(b)"]);
    assert.equal(m.map((x) => x.texte).join(""), "Regarde https://pacevo.fr/courses. Et www.exemple.org/a_(b) !", "le texte a été altéré");
    assert.deepEqual(decouperLiens("(voir https://a.fr/x)").map((x) => x.texte), ["(voir ", "https://a.fr/x", ")"]);
  });
  await test("jamais javascript:, data: ni un autre protocole ; emoji et texte sans lien intacts", () => {
    for (const t of ["javascript:alert(1)", "data:text/html,<script>", "ftp://x.fr/a", "mailto:a@b.fr"]) {
      assert.ok(decouperLiens(t).every((x) => !x.lien), `« ${t} » est devenu un lien`);
    }
    assert.deepEqual(decouperLiens("Bravo 🏃‍♀️🔥 !"), [{ texte: "Bravo 🏃‍♀️🔥 !" }]);
    assert.deepEqual(decouperLiens(""), []);
    assert.match(fil, /rel="noopener noreferrer nofollow ugc"/);
  });

  console.log("\nMessagerie — route");
  const route = codeNu("src/app/api/messages/route.ts");
  await test("les échecs d'écriture vont dans error_logs et ne renvoient plus le message de la base", () => {
    assert.doesNotMatch(route, /error: eEnvoi\.message|error: error\.message/);
    assert.equal(route.split("await journaliserEchec(admin, { source: \"messages\"").length - 1, 4, "envoi à un athlète, au coach, suppression, restauration");
  });
  await test("une panne de lecture (supprimer / restaurer) n'est plus « introuvable »", () => {
    assert.doesNotMatch(route, /\.in\("type", \[[^\]]*\]\)\.single\(\)/);
    assert.match(route, /if \(eLu\) return echec\("Restauration momentanément impossible", "panne", 503\);/);
    assert.match(route, /if \(eLu\) return echec\("Suppression momentanément impossible", "panne", 503\);/);
  });
  await test("la cadence vaut aussi pour les messages au coach (chacun envoie un e-mail)", () => {
    const coach = route.slice(route.indexOf("const { data: recentsCoach"), route.indexOf('user_id: user.id, type: "client_message"'));
    assert.match(coach, /\.eq\("type", "client_message"\)/);
    // La condition COMPLÈTE : une lecture en échec journalise, sinon la cadence dépassée REFUSE.
    // (Une ancre partielle laissait passer `false && cadenceDepassee(...)`, relecture du 16/12/2026.)
    assert.match(coach, /if \(eCadenceCoach\) console\.error\([^;]*\);\s*else if \(cadenceDepassee\(\(recentsCoach \?\? \[\]\)\.map\(\(r\) => r\.created_at\)\)\) \{\s*return echec\([^;]*"cadence", 429\);\s*\}/,
      "la cadence des messages au coach ne refuse plus (condition neutralisée ou réponse changée)");
  });
  await test("chaque refus porte son code", () => {
    for (const c of ["vide", "pas_ami", "cadence", "panne", "introuvable"]) assert.match(route, new RegExp(`"${c}", \\d{3}`), `aucun refus « ${c} »`);
    assert.match(route, /code: "grossierete", mot: vMsg\.mot \?\? null \}, \{ status: 422 \}/, "le refus de grossièreté ne porte plus son code");
    assert.match(route, /echec\(v\.erreur, v\.statut === 413 \? "trop_long" : "invalide", v\.statut\)/);
  });
  await test("le compteur de non-lus répond 503 sur une panne, jamais « 0 »", () => {
    const poll = codeNu("src/app/api/messages/poll/route.ts");
    assert.equal(poll.split('if (error) return NextResponse.json({ error: "Lecture momentanément impossible" }, { status: 503 });').length - 1, 2, "coach et coureur");
    // L'alerte ignore une réponse en échec : la référence n'est pas remise à zéro.
    assert.match(codeNu("src/components/messages/MessageNotifier.tsx"), /if \(!r\.ok\) return;/);
  });

  console.log("\nCours — badge et chat");
  const taille = getCoursContent("fr").quiz.length;
  await test("le badge exige le quiz COMPLET réussi à 90 %, en nombres entiers", () => {
    assert.equal(scoreBadgeValide(taille, taille), true);
    assert.equal(scoreBadgeValide(Math.ceil(taille * 0.9), taille), true);
    assert.equal(scoreBadgeValide(Math.ceil(taille * 0.9) - 1, taille), false);
    assert.equal(scoreBadgeValide(9, 10), false, "dix questions ne sont pas le quiz complet");
    assert.equal(scoreBadgeValide(1e9, 1), false);
    assert.equal(scoreBadgeValide(taille + 1, taille), false);
    assert.equal(scoreBadgeValide("80", taille), false);
    assert.equal(scoreBadgeValide(taille - 0.5, taille), false);
    for (const lg of ["en", "de", "es", "pt"]) assert.equal(getCoursContent(lg).quiz.length, taille, `${lg} : le quiz complet n'a pas la même taille`);
  });
  await test("la route du badge lit ses erreurs (lecture : 503, écriture : error_logs)", () => {
    const b = codeNu("src/app/api/cours/badge/route.ts");
    assert.match(b, /if \(!scoreBadgeValide\(score, total\)\)/);
    assert.match(b, /if \(eLu\) return NextResponse\.json\(\{ error: "Lecture momentanément impossible" \}, \{ status: 503 \}\);/);
    assert.match(b, /await journaliserEchec\(null, \{ source: "cours-badge"/);
    assert.doesNotMatch(b, /error: error\.message/);
  });
  await test("le chat du cours contrôle son corps : 400, 413, rôles filtrés", () => {
    const c = codeNu("src/app/api/ai/cours/route.ts");
    assert.match(c, /const brut = await req\.json\(\)\.catch\(\(\) => null\)/);
    assert.match(c, /if \(message\.length > QUESTION_MAX\) return NextResponse\.json\([^)]*\{ status: 413 \}\);/);
    assert.match(c, /\(m as Msg\)\.role === "user" \|\| \(m as Msg\)\.role === "model"/);
    assert.match(codeNu("src/components/cours/CoursChat.tsx"), /maxLength=\{1500\}/, "le champ ne borne plus la question");
  });

  console.log(`\n${passed} crash-test(s) messagerie et cours passé(s), ${fails.length} échec(s)`);
  if (fails.length) { for (const f of fails) console.log(`  KO ${f}`); process.exit(1); }
})();
