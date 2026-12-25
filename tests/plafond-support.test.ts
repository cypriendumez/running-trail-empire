/**
 * LA BULLE D'AIDE ÉCHAPPAIT AU PARTAGE DES FORMULES.
 *
 * `/api/ai/support` n'exigeait que d'être connecté : ni capacité, ni plafond. Un compte
 * à 0 € obtenait donc une réponse ÉCRITE PAR LE MODÈLE — vérifié en production, « c'est
 * quoi le seuil ? » répondait en 3,5 s — et rien ne bornait le nombre d'appels. C'était
 * la seule porte de l'application par laquelle un compte gratuit pouvait consommer sans
 * limite, alors que `aiQuota` existe précisément pour empêcher la boucle et le script.
 *
 * ⚠️ TROIS DÉCISIONS QUE CES TESTS VERROUILLENT :
 * 1. Le gratuit garde des questions (5/jour) : l'assistant explique le produit à
 *    quelqu'un qui hésite à le payer, le fermer serait s'amputer d'une conversion.
 * 2. Le compteur est SÉPARÉ de celui du coach : un client payant qui demande où
 *    changer sa langue ne doit pas y perdre un appel au coach.
 * 3. Une réponse tirée de la base de connaissances ne consomme RIEN : elle ne passe par
 *    aucun modèle (32 % des questions).
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PLAFOND_JOUR, PLAFOND_SUPPORT_JOUR } from "../src/lib/billing/aiQuota";
import { PRIX_AFFICHES, REMISE_ETUDIANTE_PCT } from "../src/lib/billing/prix";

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

console.log("\nLES PLAFONDS");

test("le gratuit garde des questions, mais un nombre fini", () => {
  // Nombres écrits en dur : les déduire de la constante rendrait le test aveugle.
  assert.equal(PLAFOND_SUPPORT_JOUR.gratuit, 5, "plafond du gratuit : décision commerciale, à changer sciemment");
  assert.ok(PLAFOND_SUPPORT_JOUR.gratuit > 0,
    "la bulle d'aide fermée au gratuit : c'est elle qui explique le produit à qui hésite à le payer");
  assert.ok(PLAFOND_SUPPORT_JOUR.gratuit < 10, "un plafond trop haut ne borne plus la boucle");
});

test("un compte qui paie n'a jamais moins de questions d'aide que le gratuit", () => {
  // 20 jusqu'au 25/12/2026 : ramené à 5 pour que l'abonnement à l'année reste rentable au pire
  // (voir plus bas), avec une seule formule à 12,99 €/mois ou 99,90 €/an.
  for (const f of ["starter", "premium", "essai"] as const) {
    assert.equal(PLAFOND_SUPPORT_JOUR[f], 5, f);
    assert.ok(PLAFOND_SUPPORT_JOUR[f] >= PLAFOND_SUPPORT_JOUR.gratuit,
      `${f} a moins de questions que le gratuit`);
  }
});

test("la hiérarchie des formules tient : Premium jamais moins servi, et plus servi sur le coach", () => {
  // Starter n'est plus vendu (25/12/2026) ; un compte qui le porterait n'est jamais mieux servi que Premium.
  assert.ok(PLAFOND_SUPPORT_JOUR.premium >= PLAFOND_SUPPORT_JOUR.starter, "Premium a moins d'aide que Starter");
  assert.ok(PLAFOND_JOUR.premium > PLAFOND_JOUR.starter, "le plus cher n'est plus le plus servi sur le coach");
  assert.ok(PLAFOND_JOUR.gratuit === 0, "le gratuit ne doit toujours consommer AUCUN appel coach");
});

console.log("\nPLAFONDS ATTEINTS CHAQUE JOUR : AUCUNE FORMULE NE VEND À PERTE");

test("coach, aide et relecture saturés chaque jour, remise la plus forte comprise : encore un bénéfice", () => {
  // Le calcul du 25/12/2026, figé. HYPOTHÈSES (à revoir si l'une change, barèmes 2027 compris) :
  //  · un appel au coach 0,30 c€ HT EN MOYENNE (0,58 au plus long, voir la fin du test), une question d'aide 0,65 c€ HT au pire (la notice envoyée,
  //    ≈ 15 000 jetons, et 1 200 jetons de réponse, sans compter sur le cache de Google) ; textes Premium
  //    hors plafond (la relecture du plan, trois fois par jour) : 0,34 €/mois au pire ;
  //  · TVA de 20 % NON récupérable sur ces achats (franchise en base) ;
  //  · micro BIC (INPI) : cotisations 21,2 % sans ACRE, formation et taxe consulaire 0,15 %, impôt à 11 % après abattement de 50 % ;
  //  · site : Stripe 1,5 % + 0,25 € + 0,7 % (Billing) ; stores : 15 %, TVA déjà retenue.
  //  Frais fixes (carte, hébergement) NON comptés : ils se répartissent sur tous les abonnés.
  const APPEL = 0.003, AIDE = 0.0065, HORS_PLAFOND = 0.34, TVA = 1.2, PRELEVEMENTS = 0.212 + 0.0015 + 0.5 * 0.11;
  const APPEL_MAX = 0.0058;
  const pireIA = (coach: number, aide: number, appel = APPEL) => (coach * 30 * appel + aide * 30 * AIDE + HORS_PLAFOND) * TVA;
  const reste = (canal: "site" | "store", periode: "mois" | "an", remise: number, coach: number, aide: number, appel = APPEL) => {
    const paye = (PRIX_AFFICHES.premium[periode] / 100) * (1 - remise / 100);
    const base = canal === "store" ? paye / TVA : paye;
    const frais = canal === "store" ? base * 0.15 : paye * 0.022 + 0.25;
    return (base - frais - base * PRELEVEMENTS) / (periode === "an" ? 12 : 1) - pireIA(coach, aide, appel);
  };
  const [c, a] = [PLAFOND_JOUR.premium, PLAFOND_SUPPORT_JOUR.premium];
  // Le tarif étudiant est un code Stripe : il n'existe que sur le site.
  for (const [canal, remise] of [["site", 0], ["site", REMISE_ETUDIANTE_PCT], ["store", 0]] as const) {
    for (const periode of ["mois", "an"] as const) {
      const r = reste(canal, periode, remise, c, a);
      assert.ok(reste(canal, periode, remise, 10, a, APPEL_MAX) > 0, `${canal} ${periode} : dix échanges au plus long par jour vendent à perte`);
      assert.ok(r > 0, `${canal} ${periode}${remise ? ` −${remise} %` : ""} : au pire ${r.toFixed(2)} €/mois, la formule vend à perte`);
    }
  }
  // LIMITE CONNUE, ASSUMÉE : vingt échanges au plus long CHAQUE jour perdent sur l'année en boutique, moins de 2 €/mois.
  const extreme = reste("store", "an", 0, c, a, APPEL_MAX);
  assert.ok(extreme < 0 && extreme > -2, `cas extrême : ${extreme.toFixed(2)} €/mois, à récrire dans aiQuota`);
  // Témoin : les anciens plafonds (30 et 20) vendaient bien à perte à ce prix.
  assert.ok(reste("store", "an", 0, 30, 20) < 0, "le calcul ne voit plus la perte qui a fait baisser les plafonds");
  assert.ok(reste("store", "an", 0, 20, 10) < 0, "dix questions d'aide par jour vendaient aussi à perte : le coût de la notice n'est plus compté");
});

console.log("\nLES DEUX COMPTEURS NE SE MARCHENT PAS DESSUS");

test("chaque compteur a son champ, et l'autre est préservé", () => {
  // ⚠️ LE PIÈGE DE CE MONTAGE. Les deux compteurs vivent dans la MÊME ligne. Écrire
  // `{ jour, n }` en dur effacerait `nSupport` à chaque appel au coach — et
  // réciproquement, la bulle d'aide remettrait le compteur du coach à zéro, ce qui
  // ouvrirait le plafond en grand à chaque question posée.
  const src = codeOf("src/lib/billing/aiQuota.ts");
  assert.match(src, /const CHAMP: Record<Compteur, "n" \| "nSupport"> = \{ ia: "n", support: "nSupport" \}/,
    "les deux compteurs ne sont plus distingués");
  assert.match(src, /\[CHAMP\[autre\]\]: memeJour \? Number\(precedent\?\.\[CHAMP\[autre\]\] \?\? 0\) : 0/,
    "l'autre compteur n'est plus préservé à l'écriture : un appel en remettrait un autre à zéro");
  assert.match(src, /\.select\("id,data"\)/, "la ligne existante est relue sans ses données : l'autre compteur sera perdu");
});

test("un compteur d'hier ne compte pas, pour les deux", () => {
  const src = codeOf("src/lib/billing/aiQuota.ts");
  assert.match(src, /d\?\.jour === aujourdhui \? Number\(d\?\.\[CHAMP\[compteur\]\] \?\? 0\) : 0/,
    "la remise à zéro quotidienne ne suit plus le compteur demandé");
});

console.log("\nLA ROUTE");

test("le plafond est consommé, et au bon endroit", () => {
  const src = codeOf("src/app/api/ai/support/route.ts");
  assert.match(src, /consommerAppelIA\(sb, user\.id, etatAcces\.etat, undefined, "support"\)/,
    "la bulle d'aide ne consomme plus de plafond : elle redevient sans limite");
  // ⚠️ L'ORDRE EST LA MOITIÉ DU CORRECTIF. Avant `reponseImmediate`, on ferait payer un
  // crédit pour une réponse qui ne coûte pas un jeton ; après `generateContent`, on ne
  // bornerait rien du tout, puisque c'est l'appel qui coûte.
  const iImmediate = src.indexOf("reponseImmediate(message, lang)");
  const iQuota = src.indexOf('consommerAppelIA(sb, user.id, etatAcces.etat, undefined, "support")');
  const iModele = src.indexOf("await generateContent(contents");
  assert.ok(iImmediate >= 0 && iQuota >= 0 && iModele >= 0, "un des trois jalons a disparu");
  assert.ok(iImmediate < iQuota,
    "le plafond est consommé AVANT la base de connaissances : une réponse gratuite coûterait un crédit");
  assert.ok(iQuota < iModele,
    "le plafond est consommé APRÈS l'appel au modèle : il ne borne plus rien");
});

test("plafond atteint : on répond quand même, et on dit pourquoi", () => {
  const src = codeOf("src/app/api/ai/support/route.ts");
  assert.match(src, /const secours = fallbackAnswer\(message, lang\)/,
    "l'athlète est laissé sans rien alors que la base de connaissances répond gratuitement");
  // « plafond atteint » et « service en panne » ne se résolvent pas du même geste :
  // attendre demain, ou réessayer dans un instant.
  assert.match(src, /quota\.indisponible\s*\n?\s*\?/,
    "les deux situations sont confondues : l'athlète ne sait plus quoi faire");
  for (const lg of ["fr", "en", "de", "es", "pt"]) {
    assert.ok(new RegExp(`\\n  ${lg}: "`).test(readFileSync("src/app/api/ai/support/route.ts", "utf8")),
      `le message de plafond manque en « ${lg} »`);
  }
});

console.log(`\n${passed} test(s) de plafond passé(s), ${fails.length} échec(s)`);
if (fails.length) { for (const f of fails) console.log("  ✗ " + f); process.exit(1); }
