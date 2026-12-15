/**
 * GARDE — la connexion bloquée sur « Vérification anti-robot en cours, un instant… » (Chrome,
 * capture de Cyprien du 15/12/2026, pacevo.fr/login, mot de passe rempli par le trousseau).
 *
 * Constat : en mode « Managed », Cloudflare montre à une partie des visiteurs de Chrome une case
 * « Vérifiez que vous êtes humain » (vue ce jour-là sur pacevo.fr/login dans un Chrome piloté :
 * case affichée, aucun jeton après 8 s). Aucun jeton ne vient tant qu'elle n'est pas cochée. Le
 * code n'écoutait pas ce moment (`before-interactive-callback`) : l'envoi disait « un instant… »
 * (attendre, alors qu'il fallait agir), puis, au bout de 6 s, DÉTRUISAIT le widget et sa case pour
 * le recréer, puis attendait encore 15 s : jusqu'à 21 s de bouton qui tourne, puis « n'aboutit pas ».
 *
 * Second défaut : le jeton tenu par la page était envoyé sans regarder son âge. Un jeton vit
 * 300 s ; dans un onglet endormi par Chrome, le rappel « expiré » arrive trop tard → refus de
 * Supabase et « Recharge la page ».
 *
 *   npx tsx tests/captcha-case.test.ts
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { toast } from "sonner";
import { jetonPourEnvoi, PREMIERE_ATTENTE_MS, type TurnstileRef } from "../src/components/auth/Turnstile";
import { creerAttenteJeton, DUREE_JETON_MS } from "../src/lib/auth/attenteJeton";
import { AUTH } from "../src/components/auth/authI18n";

let passes = 0;
const fails: string[] = [];
async function test(nom: string, fn: () => void | Promise<void>): Promise<void> {
  try { await fn(); passes++; console.log(`  ✓ ${nom}`); }
  catch (e) { fails.push(nom); console.log(`  ✗ ${nom}\n      ${e instanceof Error ? e.message : String(e)}`); }
}

/** Le source sans ses commentaires — sans couper les « :// » des URL. */
function code(f: string): string {
  return readFileSync(f, "utf8")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .split("\n").map((l) => l.replace(/(^|[^:"'`])\/\/.*$/, "$1")).join("\n");
}

const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));
const messages = { attente: "ATTENTE", cocher: "COCHER", indisponible: "BLOQUEUR", delai: "DELAI" };

/** Les messages affichés (toast de Sonner espionné : `jetonPourEnvoi` passe par le même objet). */
const affiches: string[] = [];
const t = toast as unknown as Record<string, unknown>;
t.loading = (m: string) => { affiches.push(m); return "id"; };
t.error = (m: string) => { affiches.push(m); return "id"; };
t.dismiss = () => {};
// `noterErreur` envoie au journal : pas de réseau dans un test.
globalThis.fetch = (async () => new Response("{}")) as typeof fetch;
(globalThis as { window?: unknown }).window = { location: { pathname: "/login" } };

/** Un widget qui suit la VRAIE logique d'attente (`creerAttenteJeton`), comme le composant. */
function widget(horloge: () => number = Date.now) {
  const a = creerAttenteJeton(horloge);
  const etat = { relances: 0, reinit: 0, montre: 0 };
  const ref: TurnstileRef = {
    reinitialiser: () => { etat.reinit++; a.publier(null); a.interaction(false); },
    attendreJeton: (d) => a.attendre(d),
    relancer: () => { if (etat.relances > 0 || a.caseAffichee()) return; etat.relances++; },
    estVisible: () => etat.relances > 0 || a.caseAffichee(),
    jetonFrais: () => a.jetonFrais(),
    caseAffichee: () => a.caseAffichee(),
    montrer: () => { etat.montre++; },
  };
  return { a, etat, w: { current: ref } };
}

void (async () => {
  await test("la case apparaît PENDANT l'attente : on demande de la cocher, sans effacer le widget, et l'envoi part dès la coche", async () => {
    affiches.length = 0;
    const { a, etat, w } = widget();
    setTimeout(() => a.interaction(true), 50); // Cloudflare montre sa case
    setTimeout(() => { a.interaction(false); a.publier("coche"); }, 300); // la personne coche
    const t0 = Date.now();
    assert.equal(await jetonPourEnvoi(w, null, messages), "coche", "le jeton obtenu par la coche n'est pas envoyé");
    assert.equal(etat.relances, 0, "le widget est détruit et recréé alors que sa case attendait une coche");
    assert.ok(Date.now() - t0 < PREMIERE_ATTENTE_MS, `l'envoi a attendu ${Date.now() - t0} ms au lieu de partir dès la coche`);
    assert.ok(affiches.includes("COCHER"), `aucun message ne demande de cocher la case (affiché : ${affiches.join(", ")})`);
    // Indice de production (error_logs, 15/12 22 h 48 UTC, Chrome) : « case non cochée à temps ».
    assert.equal(etat.montre, 1, "la case n'est pas amenée à l'écran : la personne ne la voit pas et ne la coche pas");
  });

  await test("la case est DÉJÀ là au clic : le message dit de cocher tout de suite, pas « un instant »", async () => {
    affiches.length = 0;
    const { a, etat, w } = widget();
    a.interaction(true);
    setTimeout(() => a.publier("coche"), 100);
    assert.equal(await jetonPourEnvoi(w, null, messages), "coche");
    assert.equal(etat.relances, 0, "la case affichée est effacée par une relance");
    assert.deepEqual(affiches, ["COCHER"], `messages affichés : ${affiches.join(", ")}`);
    assert.equal(etat.montre, 1, "la case déjà affichée n'est pas amenée à l'écran");
  });

  await test("l'apparition de la case met fin à une attente en cours (vraies minuteries)", async () => {
    const a = creerAttenteJeton();
    const p = a.attendre(5_000);
    const t0 = Date.now();
    setTimeout(() => a.interaction(true), 20);
    assert.deepEqual(await p, { jeton: null, bloque: false, interaction: true });
    assert.ok(Date.now() - t0 < 1_000, "l'attente ignore la case et court jusqu'au délai");
    // La même case, encore signalée : une nouvelle attente attend la coche (pas de boucle).
    const q = a.attendre(5_000);
    a.interaction(true);
    setTimeout(() => a.publier("ok"), 20);
    assert.deepEqual(await q, { jeton: "ok", bloque: false });
    assert.equal(a.caseAffichee(), false, "le jeton est là mais la case passe encore pour affichée");
  });

  await test("un jeton de plus de 270 s n'est jamais envoyé : il est renouvelé (onglet endormi par Chrome)", async () => {
    let maintenant = 1_000_000;
    const { a, etat, w } = widget(() => maintenant);
    a.publier("vieux");
    assert.equal(a.jetonFrais(), "vieux");
    maintenant += DUREE_JETON_MS + 1;
    assert.equal(a.jetonFrais(), null, "un jeton expiré passe pour valable");
    assert.ok(DUREE_JETON_MS < 300_000, "la marge avant les 300 s de Cloudflare a disparu");
    // Le renouvellement donne un jeton neuf, qui part.
    setTimeout(() => a.publier("neuf"), 50);
    assert.equal(await jetonPourEnvoi(w, "vieux", messages), "neuf", "le jeton mort de la page est envoyé");
    assert.equal(etat.reinit, 1, "le widget n'est pas réinitialisé : aucun jeton neuf ne viendra");
  });

  await test("cas normal : le jeton préparé à l'affichage part immédiatement, sans attente ni message", async () => {
    affiches.length = 0;
    const { a, w } = widget();
    a.publier("pret");
    const t0 = Date.now();
    assert.equal(await jetonPourEnvoi(w, "pret", messages), "pret");
    assert.ok(Date.now() - t0 < 50);
    assert.deepEqual(affiches, [], "un message d'attente s'affiche alors que le jeton est prêt");
  });

  await test("le composant écoute la case de Cloudflare, prépare le jeton au rendu et ne relance jamais sur une case", () => {
    const src = code("src/components/auth/Turnstile.tsx");
    assert.match(src, /"before-interactive-callback": \(\) => a\.interaction\(true\)/, "l'apparition de la case n'est pas écoutée");
    assert.match(src, /"after-interactive-callback": \(\) => a\.interaction\(false\)/, "la disparition de la case n'est pas écoutée");
    assert.match(src, /relancer: \(\) => \{ if \(relance\.current \|\| a\.caseAffichee\(\)\) return;/, "une relance peut effacer la case affichée");
    assert.doesNotMatch(src, /execution: "execute"/, "le jeton n'est plus préparé à l'affichage du formulaire");
    assert.match(src, /montrer: \(\) => boite\.current\?\.scrollIntoView\?\.\(\{ block: "center"/, "la case n'est jamais amenée à l'écran");
    assert.match(src, /window\.turnstile\?\.isExpired\?\.\(id\.current\)/, "l'expiration tenue par Cloudflare n'est pas consultée");
  });

  await test("le message « coche la case » existe dans les cinq langues, et ne dit pas d'attendre", () => {
    for (const lg of ["fr", "en", "de", "es", "pt"] as const) {
      const c = AUTH[lg].captcha;
      assert.ok(c.cocher && c.cocher !== c.attente, `${lg} : message « cocher » absent`);
      assert.ok(lg === "fr" || c.cocher !== AUTH.fr.captcha.cocher, `${lg} : message « cocher » non traduit`);
      assert.doesNotMatch(c.cocher, /un instant|one moment|einen Moment|un momento|um momento/i, `${lg} : le message demande encore d'attendre`);
    }
  });

  console.log(`\n${passes} test(s) passé(s), ${fails.length} échec(s)`);
  if (fails.length) process.exit(1);
})();
