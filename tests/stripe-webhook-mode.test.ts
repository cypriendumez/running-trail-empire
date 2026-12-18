/**
 * WEBHOOK STRIPE — LE MODE (RÉEL / TEST) ET LES REFUS QUI SE TAISAIENT.
 *
 * Né de l'e-mail de Stripe du 14/12/2026 : l'endpoint de l'environnement de test visait
 * https://pacevo.fr/api/stripe/webhook, recevait des 503 (secret absent) puis des signatures
 * refusées, et rien n'arrivait dans `error_logs`.
 *  · un événement dont le mode n'est pas celui de la clé du serveur n'écrit RIEN (ni accès, ni
 *    comptabilité) — sinon une carte de test 4242 donnerait un vrai Premium ;
 *  · un 503 et une signature refusée laissent une ligne au journal.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { evenementHorsMode, livemodeDuCorps, modeDeLaCle, modeDeLEvenement } from "../src/lib/stripe/mode";

let ok = 0;
let ko = 0;
function t(nom: string, f: () => void) {
  try { f(); ok++; console.log(`  ✓ ${nom}`); }
  catch (e) { ko++; console.error(`  ✗ ${nom}\n    ${(e as Error).message}`); }
}

/** Source sans commentaires (sans couper `://`). */
const src = readFileSync("src/app/api/stripe/webhook/route.ts", "utf8")
  .replace(/\/\*[\s\S]*?\*\//g, "")
  .replace(/(^|[^:])\/\/.*$/gm, "$1");

t("mode de la clé : secrète ou restreinte, réelle ou test", () => {
  assert.equal(modeDeLaCle("sk_live_abc"), "reel", "[M1] sk_live");
  assert.equal(modeDeLaCle("rk_live_abc"), "reel", "[M2] rk_live (la clé locale est restreinte)");
  assert.equal(modeDeLaCle("sk_test_abc"), "test", "[M3] sk_test");
  assert.equal(modeDeLaCle("rk_test_abc"), "test", "[M4] rk_test");
  assert.equal(modeDeLaCle(undefined), null, "[M5] clé absente : inconnu, pas « test »");
  assert.equal(modeDeLaCle("sk_not_configured"), null, "[M6] la clé de repli du client n'a pas de mode");
  assert.equal(modeDeLaCle("pk_live_abc"), null, "[M7] une clé publique n'est pas une clé serveur");
});

t("mode de l'événement : seul un booléen compte", () => {
  assert.equal(modeDeLEvenement(true), "reel", "[M8]");
  assert.equal(modeDeLEvenement(false), "test", "[M9]");
  assert.equal(modeDeLEvenement("false"), null, "[M10] une chaîne n'est pas un mode");
  assert.equal(modeDeLEvenement(undefined), null, "[M11]");
});

t("un événement de test sur un serveur réel est ignoré, et l'inverse", () => {
  assert.equal(evenementHorsMode(false, "rk_live_x"), "test", "[M12] paiement de test en production réelle : doit être ignoré");
  assert.equal(evenementHorsMode(true, "sk_test_x"), "reel", "[M13] événement réel sur un serveur de test : ignoré aussi");
  assert.equal(evenementHorsMode(true, "sk_live_x"), null, "[M14] un vrai paiement en production ne doit JAMAIS être ignoré");
  assert.equal(evenementHorsMode(false, "sk_test_x"), null, "[M15] le mode test reste utilisable sur un serveur de test");
  assert.equal(evenementHorsMode(true, undefined), null, "[M16] clé illisible : on ne coupe pas les vrais paiements");
  assert.equal(evenementHorsMode(undefined, "sk_live_x"), null, "[M17] mode de l'événement inconnu : pas de filtre");
});

t("le mode se lit dans un corps non vérifié sans planter", () => {
  assert.equal(livemodeDuCorps('{"id":"evt_1","livemode":false}'), false, "[M18]");
  assert.equal(livemodeDuCorps("pas du json"), undefined, "[M19] un corps illisible ne fait pas planter la route");
  assert.equal(livemodeDuCorps("null"), undefined, "[M20]");
});

t("la route filtre le mode AVANT toute écriture", () => {
  const garde = src.indexOf("evenementHorsMode(event.livemode, process.env.STRIPE_SECRET_KEY)");
  assert.ok(garde > 0, "[R1] la route ne compare plus le mode de l'événement à celui de la clé");
  assert.ok(garde > src.indexOf("constructEvent("), "[R2] le mode doit se lire sur l'événement VÉRIFIÉ, après la signature");
  const compta = src.indexOf("await comptabiliser(event");
  const aiguillage = src.indexOf("switch (event.type)");
  assert.ok(compta > garde && aiguillage > garde, "[R3] la garde doit passer avant la comptabilité et l'aiguillage des abonnements");
  const bloc = src.slice(garde, compta);
  assert.match(bloc, /if \(horsMode\)[\s\S]*?return NextResponse\.json\(\{ received: true/, "[R4] un événement hors mode doit répondre 2xx et s'arrêter là");
  assert.match(bloc, /journaliserEchecUneFois\(/, "[R5] un événement ignoré doit laisser une trace");
});

t("le 503 et la signature refusée laissent une ligne au journal", () => {
  const sansSecret = src.slice(src.indexOf("if (!secret)"), src.indexOf("status: 503"));
  assert.match(sansSecret, /journaliserEchecUneFois\(/, "[R6] le 503 « secret absent » redevient muet");
  const catchSig = src.slice(src.indexOf("constructEvent("), src.indexOf('"Invalid signature"'));
  assert.match(catchSig, /catch \{[\s\S]*journaliserEchecUneFois\(/, "[R7] la signature refusée redevient muette");
});

console.log(`stripe-webhook-mode : ${ok} réussi(s), ${ko} échec(s)`);
if (ko) process.exit(1);
