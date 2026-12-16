/**
 * CRASH-TESTS DE LA MESSAGERIE — 06/12/2026.
 *
 * Cyprien : « est-ce que les crash tests fonctionnent bien ? fais plein de crash tests : les
 * messages s'envoient bien aux bonnes personnes, pas le droit aux insultes, est-ce que c'est
 * intuitif ». Ce qui a été TROUVÉ en les écrivant, et qui est figé ici :
 *
 *  1. La page lisait les 200 PLUS ANCIENS messages : passé 200, plus rien de nouveau n'apparaissait.
 *  2. Un message d'athlète dont la ligne n'avait pas d'interlocuteur était rangé chez le COACH :
 *     y répondre l'envoyait au coach, pas à l'ami.
 *  3. Le filtre laissait passer 17 insultes : caractères invisibles (« con​nard »), lettres
 *     cyrilliques, pleine chasse, gras mathématique, « ta gueule », « sale con », « enfoiré »,
 *     et toutes les insultes racistes et homophobes françaises. Les messages au COACH et les noms
 *     de pièces jointes n'étaient pas filtrés du tout.
 *  4. Un corps de requête forgé (nombre, tableau, texte non JSON) faisait un 500.
 *  5. Rien n'empêchait d'envoyer mille messages à la minute à un ami.
 *  6. Un message d'AMI n'allumait aucune alerte (seuls ceux du coach étaient comptés).
 *  7. Une suppression ratée était affichée comme réussie ; le fil ne se mettait pas à jour seul.
 *
 *   npx tsx tests/messagerie.crash.test.ts
 */
import assert from "node:assert/strict";
import { existsSync, readFileSync, realpathSync } from "node:fs";
import { execSync } from "node:child_process";
import {
  ligneVersMsg, lignesVersMsgs, validerEnvoi, fusionner, cadenceDepassee, memePaquet, repereHoraire,
  COACH, MAX_MESSAGE, CADENCE_MAX, NB_CHARGES, type Msg,
} from "../src/lib/messages/conversation";
import { verdictGrossierete, contientGrosMot, prenormaliser } from "../src/lib/social/moderation";
import { peutEcrire, type Lien } from "../src/lib/social/amis";

let passed = 0; const fails: string[] = [];
function test(nom: string, fn: () => void | Promise<void>) {
  return Promise.resolve().then(fn).then(
    () => { passed++; console.log("  OK " + nom); },
    (e) => { fails.push(`${nom} — ${(e as Error).message}`); console.log("  ✗ " + nom + "\n      " + (e as Error).message); });
}
const codeNu = (p: string) => readFileSync(p, "utf8").replace(/\/\*[\s\S]*?\*\//g, "")
  .split("\n").map((l) => l.replace(/(^|[^:])\/\/.*$/, "$1")).join("\n");

const MOI = "11111111-1111-4111-8111-111111111111";
const ALICE = "22222222-2222-4222-8222-222222222222";
const BOB = "33333333-3333-4333-8333-333333333333";
const ts = (min: number) => new Date(Date.UTC(2026, 11, 6, 14, 0) + min * 60_000).toISOString();
const ligne = (id: string, type: string, data: Record<string, unknown>, read = true) =>
  ({ id, type, data: { body: `msg ${id}`, ts: ts(0), ...data }, created_at: ts(0), read });

(async () => {
  console.log("\n=== MESSAGERIE — CRASH-TESTS ===\n");

  // ── 1. LE BON DESTINATAIRE, LA BONNE CONVERSATION ─────────────────────────
  console.log("— chaque message dans SA conversation —");

  await test("un message reçu d'Alice va dans la conversation d'Alice, celui que je lui envoie aussi", () => {
    const recu = ligneVersMsg(ligne("1", "athlete_message", { from_id: ALICE, from_name: "Alice", to_id: MOI }))!;
    const envoye = ligneVersMsg(ligne("2", "athlete_message_sent", { from_id: MOI, to_id: ALICE, to_name: "Alice" }))!;
    assert.equal(recu.avec, ALICE); assert.equal(recu.from, "coach", "un message reçu doit être affiché à gauche");
    assert.equal(envoye.avec, ALICE); assert.equal(envoye.from, "client", "mon message doit être affiché à droite");
    assert.equal(recu.avecNom, "Alice"); assert.equal(envoye.avecNom, "Alice");
  });

  await test("le message que J'ENVOIE est rangé chez le DESTINATAIRE, jamais chez moi (from_id)", () => {
    // Le piège : `from_id` d'un message envoyé, c'est MOI. Le ranger par `from_id` ouvrirait
    // une conversation avec soi-même et répondre partirait… nulle part.
    const envoye = ligneVersMsg(ligne("3", "athlete_message_sent", { from_id: MOI, from_name: "Moi", to_id: BOB, to_name: "Bob" }))!;
    assert.equal(envoye.avec, BOB);
    assert.notEqual(envoye.avec, MOI);
  });

  await test("les messages du coach et ceux que je lui écris restent chez le coach", () => {
    assert.equal(ligneVersMsg(ligne("4", "coach_message", {}))!.avec, COACH);
    assert.equal(ligneVersMsg(ligne("5", "client_message", {}))!.avec, COACH);
    assert.equal(ligneVersMsg(ligne("4", "coach_message", {}))!.from, "coach");
    assert.equal(ligneVersMsg(ligne("5", "client_message", {}))!.from, "client");
  });

  await test("un message d'athlète SANS interlocuteur n'atterrit PAS chez le coach (défaut trouvé)", () => {
    // ⚠️ L'ancien code repliait sur « coach » : y répondre envoyait le message au coach.
    for (const data of [{ from_id: "" }, { from_id: null }, { from_id: 42 }, { from_id: "   " }, {}, { from_id: "coach" }]) {
      assert.equal(ligneVersMsg(ligne("6", "athlete_message", data)), null, `rangé quelque part : ${JSON.stringify(data)}`);
      assert.equal(ligneVersMsg(ligne("7", "athlete_message_sent", { to_id: (data as { from_id?: unknown }).from_id })), null);
    }
  });

  await test("une ligne qui n'est pas un message, ou abîmée, ne fait pas planter l'écran", () => {
    for (const r of [null, undefined, {}, { id: "x", type: "badge" }, { id: "x", type: "athlete_message", data: "texte" },
      { id: "x", type: 7 }, { id: "x", type: "coach_message", data: null }, { id: "x", type: "coach_message", data: [] }]) {
      assert.doesNotThrow(() => ligneVersMsg(r as never));
    }
    assert.equal(ligneVersMsg({ id: "x", type: "badge" }), null, "une notification ordinaire devient un message");
    const abime = ligneVersMsg({ id: "y", type: "coach_message", data: { body: 12, attachments: [null, "x", { url: 1 }, { url: "/api/messages/piece?p=a", name: "a.pdf", type: "application/pdf" }] }, created_at: ts(0) })!;
    assert.equal(abime.body, "", "un corps non textuel s'affiche tel quel");
    assert.equal(abime.attachments.length, 1, "des pièces jointes abîmées passent à l'écran");
    assert.deepEqual(lignesVersMsgs("pas une liste"), []);
    assert.deepEqual(lignesVersMsgs(null), []);
  });

  await test("les messages lus du plus récent au plus ancien sont remis dans l'ordre du fil", () => {
    const desc = [ligne("c", "coach_message", { ts: ts(30) }), ligne("b", "client_message", { ts: ts(20) }), ligne("a", "coach_message", { ts: ts(10) })];
    assert.deepEqual(lignesVersMsgs(desc).map((m) => m.id), ["a", "b", "c"]);
  });

  await test("seul un message REÇU et non lu porte la pastille", () => {
    assert.equal(ligneVersMsg(ligne("1", "athlete_message", { from_id: ALICE }, false))!.nonLu, true);
    assert.equal(ligneVersMsg(ligne("2", "coach_message", {}, false))!.nonLu, true);
    assert.equal(ligneVersMsg(ligne("3", "athlete_message", { from_id: ALICE }, true))!.nonLu, undefined);
    // Mes propres messages ne sont jamais « nouveaux » pour moi, même si la ligne dit non lue.
    assert.equal(ligneVersMsg(ligne("4", "athlete_message_sent", { to_id: ALICE }, false))!.nonLu, undefined);
    assert.equal(ligneVersMsg(ligne("5", "client_message", {}, false))!.nonLu, undefined);
  });

  await test("la page charge les messages les PLUS RÉCENTS (défaut trouvé : les 200 plus anciens)", () => {
    const src = codeNu("src/lib/messages/charger.ts");
    assert.match(src, /\.order\("created_at", \{ ascending: false \}\)\.limit\(NB_CHARGES\)/, "l'ordre de lecture garde de nouveau les plus anciens");
    assert.match(src, /lignesVersMsgs\(data\)/, "les lignes ne sont plus remises dans l'ordre du fil");
    assert.ok(NB_CHARGES >= 200);
    assert.match(src, /if \(error\) return \{ msgs: \[\], erreur: error\.message \}/, "une lecture ratée passerait pour une boîte vide");
    const page = codeNu("src/app/dashboard/messages/page.tsx");
    assert.ok(!/ascending: true/.test(page), "la page relit elle-même, dans l'ancien ordre");
    assert.match(page, /lectureEnEchec=\{!!erreur\}/, "l'écran ne sait pas que la lecture a échoué");
  });

  // ── 2. LE DROIT D'ÉCRIRE ──────────────────────────────────────────────────
  console.log("\n— qui peut écrire à qui —");

  await test("des amis mutuels s'écrivent ; un inconnu, un suiveur, une demande en attente, non", () => {
    const L: Lien[] = [
      { follower_id: MOI, following_id: ALICE, status: "accepted" }, { follower_id: ALICE, following_id: MOI, status: "accepted" },
      { follower_id: MOI, following_id: BOB, status: "accepted" }, { follower_id: BOB, following_id: MOI, status: "pending" },
    ];
    assert.equal(peutEcrire(MOI, ALICE, L), true);
    assert.equal(peutEcrire(ALICE, MOI, L), true, "l'amitié doit valoir dans les deux sens");
    assert.equal(peutEcrire(MOI, BOB, L), false, "une demande en attente ouvre la messagerie");
    assert.equal(peutEcrire(BOB, MOI, L), false);
    assert.equal(peutEcrire(MOI, "44444444-4444-4444-8444-444444444444", L), false);
    assert.equal(peutEcrire(MOI, MOI, L), false);
  });

  await test("la route vérifie le droit APRÈS le filtre et AVANT d'écrire, et chaque copie va à la bonne personne", () => {
    const src = codeNu("src/app/api/messages/route.ts");
    const iFiltre = src.indexOf("verdictGrossierete(");
    const iDroit = src.indexOf("peutEcrire(user.id, destinataire,");
    const iInsert = src.indexOf('type: "athlete_message"');
    assert.ok(iFiltre > 0 && iDroit > iFiltre && iInsert > iDroit, "l'ordre filtre → droit → écriture est rompu");
    // La copie du destinataire chez le DESTINATAIRE, la mienne chez MOI — l'inverse livrerait
    // le message à l'expéditeur.
    assert.match(src, /\{ user_id: destinataire, type: "athlete_message",/, "la copie reçue ne va plus au destinataire");
    assert.match(src, /\{ user_id: user\.id, type: "athlete_message_sent",/, "la copie envoyée ne reste plus chez l'expéditeur");
    assert.match(src, /from_id: user\.id, from_name: expediteur, to_id: destinataire/, "l'expéditeur affiché n'est plus l'appelant");
    // Le destinataire vient de la requête, l'expéditeur de la SESSION — jamais l'inverse.
    assert.ok(!/from_id: (b|brut)\./.test(src), "l'expéditeur pourrait être choisi par l'appelant (usurpation)");
  });

  await test("le message au coach reste chez son auteur, et l'e-mail part à l'éditeur seulement", () => {
    const src = codeNu("src/app/api/messages/route.ts");
    assert.match(src, /user_id: user\.id, type: "client_message",/);
    assert.match(src, /to: \[COACH_EMAIL\]/);
  });

  await test("supprimer et restaurer ne touchent QUE mes messages", () => {
    const src = codeNu("src/app/api/messages/route.ts");
    const iDel = src.indexOf("export async function DELETE");
    const del = src.slice(iDel);
    assert.equal((del.match(/\.eq\("user_id", user\.id\)/g) ?? []).length, 2, "la suppression ne filtre plus sur le propriétaire (lecture ET écriture)");
    const iRest = src.indexOf('action === "restore"');
    const rest = src.slice(iRest, iRest + 1200);
    assert.match(rest, /\.in\("type", \[\.\.\.TYPES_MESSAGES\]\)/, "la restauration touche n'importe quelle notification");
  });

  // ── 3. LES REQUÊTES FORGÉES ───────────────────────────────────────────────
  console.log("\n— requêtes forgées : 400, jamais 500 —");

  await test("un corps forgé est refusé proprement, sans lever", () => {
    for (const b of [null, undefined, 42, "texte", [], [{ body: "x" }], true]) {
      const v = validerEnvoi(b);
      assert.equal(v.ok, false, `accepté : ${JSON.stringify(b)}`);
      if (!v.ok) assert.equal(v.statut, 400);
    }
    for (const b of [{ body: 12 }, { body: { a: 1 } }, { body: ["x"] }, { body: "x", to: 7 }, { body: "x", to: { id: ALICE } }, { body: "x", to: [ALICE] }]) {
      assert.equal(validerEnvoi(b).ok, false, `accepté : ${JSON.stringify(b)}`);
    }
  });

  await test("un message trop long est REFUSÉ (413), plus tronqué en silence", () => {
    const v = validerEnvoi({ body: "a".repeat(MAX_MESSAGE + 1) });
    assert.equal(v.ok, false); if (!v.ok) assert.equal(v.statut, 413);
    assert.equal(validerEnvoi({ body: "a".repeat(MAX_MESSAGE) }).ok, true, "la longueur maximale exacte doit passer");
    assert.match(codeNu("src/components/messages/MessageThread.tsx"), /maxLength=\{MAX_MESSAGE\}/, "le champ laisse taper au-delà de la limite");
  });

  await test("un destinataire est nettoyé, un message sans destinataire va au coach", () => {
    const v = validerEnvoi({ body: "salut", to: `  ${ALICE}  ` });
    assert.ok(v.ok && v.envoi.to === ALICE);
    const c = validerEnvoi({ body: "salut" });
    assert.ok(c.ok && c.envoi.to === "", "sans destinataire, le message doit aller au coach");
    const n = validerEnvoi({ body: "salut", to: null });
    assert.ok(n.ok && n.envoi.to === "");
  });

  await test("la route lit le corps sans lever (texte non JSON → 400)", () => {
    const src = codeNu("src/app/api/messages/route.ts");
    assert.match(src, /await req\.json\(\)\.catch\(\(\) => null\)/, "un corps non JSON refait un 500");
    assert.match(src, /const v = validerEnvoi\(brut\);\s*if \(!v\.ok\) return (?:NextResponse\.json\(\{ error: v\.erreur \}, \{ status: v\.statut \}\)|echec\(v\.erreur, v\.statut === 413 \? "trop_long" : "invalide", v\.statut\))/);
    assert.ok(!/b\.body\?\.trim\(\)/.test(src), "la lecture qui plantait sur un nombre est revenue");
  });

  // ── 4. L'INONDATION ───────────────────────────────────────────────────────
  console.log("\n— pas d'inondation —");

  await test(`au-delà de ${CADENCE_MAX} messages par minute, on attend`, () => {
    const maintenant = Date.parse(ts(60));
    const recents = (n: number, ilYa = 10_000) => Array.from({ length: n }, () => new Date(maintenant - ilYa).toISOString());
    assert.equal(cadenceDepassee(recents(CADENCE_MAX - 1), maintenant), false, "une conversation animée est bloquée");
    assert.equal(cadenceDepassee(recents(CADENCE_MAX), maintenant), true, "l'inondation passe");
    assert.equal(cadenceDepassee(recents(CADENCE_MAX * 3, 120_000), maintenant), false, "des messages d'il y a deux minutes comptent encore");
    assert.equal(cadenceDepassee(["junk", null, 7, {}, ...recents(3)], maintenant), false, "une date illisible fait planter ou compte");
    assert.equal(cadenceDepassee([], maintenant), false);
    const src = codeNu("src/app/api/messages/route.ts");
    const i = src.indexOf("cadenceDepassee(");
    // Depuis le 16/12/2026 les refus passent par `echec(texte, code, statut)` (code traduit à l'écran).
    assert.ok(i > 0 && /status: 429|"cadence", 429\)/.test(src.slice(i, i + 300)), "l'inondation n'est plus refusée en 429");
    assert.ok(i > src.indexOf("peutEcrire(user.id, destinataire,") && i < src.indexOf('type: "athlete_message",'), "la cadence n'est pas vérifiée avant l'écriture");
    // Une lecture en panne n'empêche pas d'écrire : ce n'est pas un abus.
    assert.match(src, /if \(eCadence\) console\.error/, "une panne de la lecture de cadence bloque tous les envois, ou passe sans trace");
  });

  // ── 5. LES INSULTES ───────────────────────────────────────────────────────
  console.log("\n— pas d'insultes —");

  const BLOQUES = [
    "connard", "CONNARD !!!", "c0nnard", "c o n n a r d", "c.o.n.n.a.r.d", "c-o-n-n-a-r-d", "c*nnard", "connnnnard",
    "fils de pute", "FDP", "ntm", "nique ta mère", "va te faire foutre", "enculé", "salope", "Connasse.",
    // ↓ passaient TOUS avant le 06/12/2026
    "con​nard", "co­nnard", "con⁠nard", "соnnard" /* о cyrillique */, "ｃｏｎｎａｒｄ", "𝐜𝐨𝐧𝐧𝐚𝐫𝐝",
    "ta gueule", "ferme ta gueule", "TG", "sale con", "pauvre con", "enfoiré", "pétasse", "pouffiasse", "encul€",
    "sale nègre", "bougnoule", "youpin", "tarlouze",
    "sh1t", "f*ck you", "fuuuuck", "b1tch", "you're a bitch", "kys", "eres un gilipollas", "du Arschloch", "que porra",
  ];
  await test(`${BLOQUES.length} insultes et contournements sont bloqués`, () => {
    const passent = BLOQUES.filter((t) => verdictGrossierete(t).propre);
    assert.deepEqual(passent, [], `laissés passer : ${passent.map((t) => JSON.stringify(t)).join(", ")}`);
  });

  const INNOCENTS = [
    "super connexion GPS", "200 m entre les cônes", "j'ai pas pu te répondre", "assez bien couru", "à la con, mais drôle",
    "Bitterfeld marathon", "le député a coupé le ruban", "pâte à tartiner", "un conseil ?", "Connemara trail",
    "ferme la porte en partant", "je suis crevé", "une crevaison au km 12", "ma gueule de bois", "tgv à 8 h",
    "sale temps aujourd'hui", "pauvre genou", "le fils du voisin court aussi", "Scunthorpe 10K", "analyse de séance",
    "Привет, как дела ?", "τρέξιμο", "ｂｏｎｊｏｕｒ", "con​seil", "classement", "pistache", "bassiste", "titre",
    "On se fait un footing demain 7 h ?", "Bravo pour ton semi ! 🔥",
  ];
  await test(`${INNOCENTS.length} phrases innocentes passent (pas de faux positif)`, () => {
    const refuses = INNOCENTS.filter((t) => !verdictGrossierete(t).propre);
    assert.deepEqual(refuses, [], `refusées à tort : ${refuses.map((t) => JSON.stringify(t)).join(", ")}`);
  });

  await test("le refus NOMME le mot fautif, même déguisé ou en expression", () => {
    const v = verdictGrossierete("salut, ferme ta gueule");
    assert.ok(!v.propre && v.mot === "ferme ta gueule" || !v.propre && v.mot === "ta gueule", `mot nommé : ${JSON.stringify(v)}`);
    const w = verdictGrossierete("t'es un соnnard");
    assert.ok(!w.propre && !!w.mot, "un mot déguisé est refusé sans être nommé");
  });

  await test("la prénormalisation : invisibles retirés, sosies latinisés, rien d'autre ne bouge", () => {
    assert.equal(prenormaliser("a​b­c﻿d"), "abcd");
    assert.equal(prenormaliser("ｃｏｎ"), "con");
    assert.equal(prenormaliser("Bonjour, ça va ? 🔥"), "Bonjour, ça va ? 🔥");
    assert.doesNotThrow(() => contientGrosMot("\u0000￿".repeat(1000)));
    assert.equal(contientGrosMot(42 as unknown as string), false);
    // Un très long message ne doit pas mettre le serveur à genoux.
    const t0 = Date.now();
    contientGrosMot("bonne séance ".repeat(MAX_MESSAGE / 13));
    assert.ok(Date.now() - t0 < 500, "le filtre est trop lent sur un message de taille maximale");
  });

  await test("le filtre s'applique à TOUS les messages (coach compris) et aux noms des pièces jointes", () => {
    const src = codeNu("src/app/api/messages/route.ts");
    const iFiltre = src.indexOf("verdictGrossierete(");
    assert.ok(iFiltre > 0 && iFiltre < src.indexOf("const destinataire ="), "le filtre ne couvre plus que les messages entre athlètes");
    assert.match(src.slice(iFiltre, iFiltre + 200), /atts\.map\(\(a\) => a\.name\)/, "les noms de pièces jointes ne sont plus filtrés");
    assert.match(src, /status: 422 \}|"grossierete", 422,/);
    // Et la liste ne part pas dans le navigateur.
    assert.ok(!/social\/moderation/.test(codeNu("src/components/messages/MessageThread.tsx")), "la liste de grossièretés part dans le navigateur");
    assert.ok(!/social\/moderation|supabase/.test(codeNu("src/lib/messages/conversation.ts")), "le module importé par le client tire du code serveur");
  });

  // ── 6. L'ÉCRAN : EN DIRECT, ALERTES, ÉCHECS DITS ──────────────────────────
  console.log("\n— l'écran —");

  const m = (id: string, extra: Partial<Msg> = {}): Msg => ({ id, from: "coach", subject: "", body: id, ts: ts(Number(id.replace(/\D/g, "")) || 0), attachments: [], deleted: false, avec: COACH, ...extra });

  await test("le rafraîchissement en direct ne ressuscite pas un message en cours de suppression", () => {
    const ecran = [m("1"), m("2", { deleted: true })];
    const serveur = [m("1"), m("2", { deleted: false }), m("3")];
    const f = fusionner(ecran, serveur, new Set(["2"]));
    assert.equal(f.find((x) => x.id === "2")!.deleted, true, "le message supprimé revient le temps que la base réponde");
    assert.deepEqual(f.map((x) => x.id), ["1", "2", "3"], "le nouveau message du serveur n'arrive pas");
    // Une fois la suppression confirmée, le serveur fait foi.
    assert.equal(fusionner(ecran, serveur).find((x) => x.id === "2")!.deleted, false);
  });

  await test("un message encore « Envoi… » ne disparaît pas au rafraîchissement ; une pastille lue ne se rallume pas", () => {
    const ecran = [m("1"), m("tmp-9", { from: "client", ts: ts(9) })];
    assert.ok(fusionner(ecran, [m("1")]).some((x) => x.id === "tmp-9"), "le message en cours d'envoi disparaît");
    const lu = fusionner([m("1", { nonLu: undefined })], [m("1", { nonLu: true })]);
    assert.equal(lu[0].nonLu, undefined, "une conversation déjà lue redevient « nouvelle »");
    const neuf = fusionner([], [m("5", { nonLu: true })]);
    assert.equal(neuf[0].nonLu, true, "un message qui arrive n'est pas signalé comme nouveau");
  });

  await test("les bulles se groupent par auteur et par 5 min ; un repère horaire après 30 min", () => {
    assert.equal(memePaquet(m("1"), m("2")), true);
    assert.equal(memePaquet(m("1"), m("2", { from: "client" })), false, "deux auteurs dans le même paquet");
    assert.equal(memePaquet(m("1"), m("9")), false, "9 min d'écart dans le même paquet");
    assert.equal(memePaquet(m("1", { ts: "junk" }), m("2")), false);
    assert.equal(repereHoraire(undefined, m("1")), true, "le premier message n'a pas d'heure");
    assert.equal(repereHoraire(m("1"), m("20")), false);
    assert.equal(repereHoraire(m("1"), m("45")), true);
  });

  await test("un message d'AMI allume l'alerte, pas seulement ceux du coach (défaut trouvé)", () => {
    const src = codeNu("src/app/api/messages/poll/route.ts");
    assert.match(src, /\.in\("type", \["coach_message", "athlete_message"\]\)\.eq\("read", false\)/);
    const notif = readFileSync("src/components/messages/MessageNotifier.tsx", "utf8");
    assert.ok(!/Ton coach t'a répondu/.test(notif), "l'alerte annonce le coach pour un message d'ami");
  });

  await test("l'écran se met à jour seul, et dit quand une suppression ou un envoi échoue", () => {
    const src = codeNu("src/components/messages/MessageThread.tsx");
    assert.match(src, /fetch\("\/api\/messages", \{ cache: "no-store" \}\)/, "le fil ne se rafraîchit plus tout seul");
    assert.match(src, /setInterval\(tour, RAFRAICHIR_MS\)/);
    assert.match(src, /document\.visibilityState === "visible"/, "le rafraîchissement tourne aussi onglet caché (batterie)");
    assert.match(src, /if \(!ok\) \{ setMsgs\(\(m\) => m\.map\(\(x\) => x\.id === id \? \{ \.\.\.x, deleted: false \} : x\)\); toast\.error\(d\["supprFail"\]\); \}/,
      "une suppression ratée est de nouveau affichée comme réussie");
    assert.match(src, /if \(!ok\) \{ setMsgs\(\(m\) => m\.map\(\(x\) => x\.id === id \? \{ \.\.\.x, deleted: true \} : x\)\); toast\.error\(d\["restFail"\]\); \}/);
    // Un envoi refusé rend le texte au champ et dit POURQUOI, là où l'on regarde.
    assert.match(src, /setBody\(texte\); setPending\(pieces\); setErreur\(raison\);/, "un message refusé est perdu");
    assert.match(src, /\{erreur && <p role="alert"/, "le motif du refus n'est plus affiché sous le champ");
    // Une conversation avec un ancien ami le dit — seulement si la liste a vraiment été lue.
    assert.match(src, /const plusAmi = !!aQui && amisLus && !amiDe\(aQui\);/);
    const route = codeNu("src/app/api/messages/route.ts");
    assert.match(route, /export async function GET\(\)/, "la route ne sert plus la lecture en direct");
    assert.match(route, /if \(erreur\) return NextResponse\.json\(\{ error: "Lecture momentanément impossible" \}, \{ status: 503 \}\)/);
  });

  await test("intuitif : les amis en rangée en haut, une pastille sur le nouveau, Envoyer seulement s'il y a du texte", () => {
    const src = codeNu("src/components/messages/MessageThread.tsx");
    assert.match(src, /amisFiltres\.map\(\(a\) => \(\s*<button key=\{a\.id\} type="button" onClick=\{\(\) => ouvrir\(a\.id\)\}/, "la rangée d'amis n'ouvre plus la conversation");
    assert.match(src, /\{c\.nonLu && <span/, "plus de pastille sur une conversation non lue");
    assert.match(src, /\{peutEnvoyer && \(/, "le bouton Envoyer s'affiche sur un champ vide");
    assert.match(src, /aria-label=\{d\["retour"\]\}/, "plus de retour à la liste sur téléphone");
    // Toutes les clés ajoutées existent dans les cinq langues.
    const brut = readFileSync("src/components/messages/MessageThread.tsx", "utf8");
    for (const k of ["copier", "envoye", "envoi", "plusAmi", "erreurLecture", "profil", "supprFail", "restFail", "actions", "nonLu", "messages"]) {
      assert.equal((brut.match(new RegExp(`"${k}": "`, "g")) ?? []).length, 5, `la clé « ${k} » manque dans une langue`);
    }
  });

  // ── 7. HTTP (seulement si un serveur de dev tourne depuis CE dossier) ────────
  const BASE = process.env.PACEVO_BASE ?? "http://localhost:3000";
  let serveurIci = false;
  try {
    const pid = execSync("lsof -ti tcp:3000 -sTCP:LISTEN 2>/dev/null").toString().trim().split("\n")[0];
    const cwd = pid ? execSync(`lsof -a -p ${pid} -d cwd -Fn 2>/dev/null`).toString().split("\n").find((l) => l.startsWith("n"))?.slice(1) : "";
    serveurIci = !!cwd && existsSync(cwd) && realpathSync(cwd) === realpathSync(process.cwd());
  } catch { /* pas de serveur */ }
  if (serveurIci) {
    console.log("\n— HTTP —");
    await test("HTTP : sans session, la messagerie répond 401 — jamais 500 — quel que soit le corps", async () => {
      for (const [method, body] of [["GET", undefined], ["POST", "pas du json"], ["POST", "42"], ["POST", JSON.stringify({ body: "x", to: ALICE })], ["DELETE", undefined]] as const) {
        const r = await fetch(`${BASE}/api/messages${method === "DELETE" ? "?id=junk" : ""}`, { method, body, headers: { "content-type": "application/json" } });
        assert.equal(r.status, 401, `${method} ${body ?? ""} → ${r.status}`);
      }
      const p = await fetch(`${BASE}/api/messages/poll`);
      assert.equal(p.status, 200, "le compteur sans session doit répondre 0, pas planter");
    });
  } else {
    console.log("\n  (tests HTTP ignorés : aucun serveur de dev ne tourne depuis ce dossier)");
  }

  console.log(`\n${passed} crash-test(s) de messagerie passé(s), ${fails.length} échec(s)`);
  if (fails.length) { for (const f of fails) console.log(`  KO ${f}`); process.exit(1); }
})();
