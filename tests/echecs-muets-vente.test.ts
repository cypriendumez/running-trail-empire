/**
 * ÉCHECS MUETS DE LA VENTE — chasse du 18/12/2026 (paiement, compta, portail, rappels).
 * Chaque assertion vise le SITE D'APPEL, commentaires retirés ; repères [Mxx], preuve par
 * mutation : code de sortie 1.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

let ok = 0, ko = 0;
function test(nom: string, f: () => void) {
  try { f(); ok++; console.log(`  ✓ ${nom}`); }
  catch (e) { ko++; console.log(`  ✗ ${nom}\n    ${(e as Error).message}`); }
}
const code = (p: string) => readFileSync(p, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");

test("une écriture comptable perdue arrive dans /admin", () => {
  const w = code("src/app/api/stripe/webhook/route.ts");
  const compta = w.slice(w.indexOf("async function comptabiliser"));
  assert.match(compta, /if \(conv\.alerte\) \{ await signaler\(conv\.alerte\);/, "[M01] une alerte comptable ne va qu'à l'e-mail");
  assert.match(compta, /if \(res\.erreur\) \{[\s\S]{0,80}await signaler\(res\.erreur\);/, "[M02] un refus d'écriture comptable n'atteint pas error_logs");
  assert.match(compta, /catch \(e\) \{[\s\S]{0,120}await journaliserEchecUneFois\(null, \{ source: "compta"/, "[M03] une exception comptable reste dans la console");
});

test("la fin d'un ancien abonnement ne coupe pas l'abonnement en cours", () => {
  const w = code("src/app/api/stripe/webhook/route.ts");
  const bloc = w.slice(w.indexOf('case "customer.subscription.deleted"'), w.indexOf('case "invoice.payment_failed"'));
  assert.match(bloc, /\.eq\("id", userId\)\.or\(`stripe_subscription_id\.is\.null,stripe_subscription_id\.eq\.\$\{sub\.id/, "[M10] l'ancien abonnement remet en gratuit le nouveau");
  assert.match(bloc, /if \(!\(touches \?\? \[\]\)\.length\) break;\s*await memoriserEtat/, "[M11] un ancien abonnement écrit quand même l'état « résilié »");
});

test("un paiement refusé ou en panne se voit dans /admin", () => {
  const c = code("src/app/api/stripe/checkout/route.ts");
  assert.match(c, /eur affichés`\);\s*await journaliserEchecUneFois\(null, \{ source: "stripe", url: "\/api\/stripe\/checkout"/, "[M20] un tarif Stripe faux refuse toutes les ventes sans trace");
  assert.match(c, /catch \(err\) \{[\s\S]{0,80}await journaliserEchecUneFois\(null, \{ source: "stripe"/, "[M21] une panne de Stripe au paiement reste dans la console");
});

test("le portail ne prend pas une panne pour « aucun abonnement »", () => {
  const p = code("src/app/api/stripe/portal/route.ts");
  assert.match(p, /const \{ data: profile, error: eProfil \}/, "[M30] l'erreur de lecture du profil est ignorée");
  assert.match(p, /if \(eProfil\) \{[\s\S]{0,300}status: 503/, "[M31] une panne répond « Aucun abonnement à gérer »");
  assert.ok(p.indexOf("if (eProfil)") < p.indexOf("Aucun abonnement à gérer"), "[M32] la panne est testée après le « aucun abonnement »");
});

test("un rappel de reconduction manqué se dit", () => {
  const r = code("src/lib/billing/reconduction.ts");
  assert.match(r, /if \(error\) \{[\s\S]{0,120}await journaliserEchecUneFois\(admin, \{ source: "reconduction"/, "[M40] une lecture en échec annule tous les rappels sans trace");
  assert.match(r, /if \(!profil\.email \|\| !formule\) \{\s*await journaliserEchecUneFois/, "[M41] un abonné sans adresse ou formule est sauté sans trace");
  assert.match(r, /catch \(e\) \{[\s\S]{0,120}await journaliserEchecUneFois/, "[M42] une exception des rappels reste dans la console");
});

console.log(`echecs-muets-vente : ${ok} réussi(s), ${ko} échec(s)`);
if (ko) process.exit(1);
