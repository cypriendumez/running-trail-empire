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
import { creerAttenteJeton, DELAI_ECHEC_MS, DUREE_JETON_MS, ERREURS_MAX } from "../src/lib/auth/attenteJeton";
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
const messages = { attente: "ATTENTE", cocher: "COCHER", indisponible: "BLOQUEUR", delai: "DELAI", echec: "ECHEC" };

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
function widget(horloge: () => number = Date.now, delaiEchecMs?: number) {
  const a = creerAttenteJeton(horloge, delaiEchecMs);
  const etat = { relances: 0, reinit: 0, montre: 0, echecs: 0, neufs: 0 };
  const ref: TurnstileRef = {
    reinitialiser: () => { etat.reinit++; a.publier(null); a.interaction(false); },
    attendreJeton: (d) => a.attendre(d),
    relancer: () => { if (etat.relances > 0 || a.caseAffichee()) return; etat.relances++; },
    estVisible: () => etat.relances > 0 || a.caseAffichee(),
    jetonFrais: () => a.jetonFrais(),
    caseAffichee: () => a.caseAffichee(),
    montrer: () => { etat.montre++; },
    signalerEchec: () => { etat.echecs++; },
    enEchec: () => a.enEchec(),
    recommencer: () => { etat.neufs++; a.repartir(); },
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
    assert.match(src, /"before-interactive-callback": \(\) => \{[^}]*a\.interaction\(true\);/, "l'apparition de la case n'est pas écoutée");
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

  // 22/12/2026, capture de Cyprien : « Échec de la vérification » chez Cloudflare, « Coche la case » chez nous.
  await test("la case ÉCHOUE : l'envoi rend la main, dit l'échec et propose « Réessayer », sans attendre 90 s", async () => {
    // Deux parcours : la case reste signalée affichée, ou Cloudflare la retire avant son erreur.
    for (const retiree of [false, true]) {
      affiches.length = 0;
      const { a, etat, w } = widget(Date.now, 200);
      a.interaction(true);
      setTimeout(() => { if (retiree) a.interaction(false); a.publier(null); a.erreur(); }, 30);
      const reprise = setInterval(() => a.erreur(), 90); // Cloudflare se relance et échoue encore
      const t0 = Date.now();
      const r = await Promise.race([jetonPourEnvoi(w, null, messages), pause(2_000).then(() => "ENCORE EN ATTENTE")]);
      clearInterval(reprise);
      assert.equal(r, null, `case retirée = ${retiree} : l'envoi attend toujours la coche d'une case en échec`);
      assert.ok(Date.now() - t0 >= 200, "Cloudflare n'a pas eu le temps de se relancer seul");
      assert.deepEqual(affiches, ["COCHER", "ECHEC"], `messages affichés : ${affiches.join(", ")}`);
      assert.equal(etat.echecs, 1, "le widget n'est pas prévenu : pas de « Réessayer »");
      assert.equal(a.caseAffichee(), false, "la case en échec passe encore pour affichée : le clic suivant redirait « coche »");
    }
  });

  await test("une erreur PASSAGÈRE n'arrête rien : le jeton, ou une nouvelle case, lève le sursis", async () => {
    const { a, w } = widget(Date.now, 150);
    a.interaction(true);
    setTimeout(() => a.erreur(), 10);
    setTimeout(() => a.publier("rattrape"), 80);
    assert.equal(await jetonPourEnvoi(w, null, messages), "rattrape", "un jeton arrivé après une erreur est perdu");
    const b = creerAttenteJeton(Date.now, 100);
    b.interaction(true);
    const p = b.attendre(400);
    b.erreur();
    setTimeout(() => b.interaction(true), 40); // la case revient, à cocher
    assert.deepEqual(await p, { jeton: null, bloque: false }, "la case revenue est déclarée en échec");
    assert.equal(b.caseAffichee(), true);
  });

  await test("sans case montrée, une erreur ne change rien ; un widget recréé n'hérite pas de l'échec du précédent", async () => {
    const a = creerAttenteJeton(Date.now, 50);
    a.erreur();
    assert.deepEqual(await a.attendre(150), { jeton: null, bloque: false }, "une erreur du widget invisible est prise pour un échec");
    a.interaction(true);
    a.erreur();
    a.repartir();
    assert.deepEqual(await a.attendre(150), { jeton: null, bloque: false }, "l'échec de l'ancien widget tombe sur le nouveau");
    // Le jeton est arrivé après l'erreur, puis a servi : l'envoi suivant ne reçoit pas l'ancien échec.
    a.interaction(true);
    a.erreur();
    a.publier("servi");
    a.publier(null);
    assert.deepEqual(await a.attendre(150), { jeton: null, bloque: false }, "un échec rattrapé tombe sur l'envoi suivant");
  });

  await test("le composant transmet l'erreur, et « Réessayer » existe sur le site, dans les cinq langues", () => {
    const src = code("src/components/auth/Turnstile.tsx");
    assert.match(src, /"error-callback": \(code: string\) => \{ publier\(null\); a\.erreur\(relance\.current\);/, "l'erreur de Cloudflare n'atteint pas l'attente");
    assert.match(src, /\{echec && \(/, "« Réessayer » n'est pas affiché sur le site");
    assert.match(src, /a\.surEchec\(setEchec\)/, "un échec survenu avant le clic ne montre pas « Réessayer »");
    assert.match(src, /if \(jeton\) setEchec\(false\);/, "« Réessayer » reste sous un « Succès » : le toucher jette le jeton");
    assert.match(src, /"before-interactive-callback": \(\) => \{ setEchec\(false\); a\.interaction\(true\); \}/, "« Réessayer » reste sous une case à cocher : le toucher la détruit");
    assert.match(src, /chargement = null;[^\n]*\n\s*ko\(new Error\("turnstile absent"\)\)/, "script chargé mais vide : « Réessayer » ne le redemande pas");
    assert.match(src, /if \(annule \|\| relances === 0\) return;\s*setEchec\(true\);\s*toast\.error/, "script encore bloqué après « Réessayer » : rien ne le dit");
    assert.match(src, /signalerEchec: \(\) => setEchec\(true\)/, "l'abandon d'un envoi ne montre pas « Réessayer »");
    assert.match(src, /attendreJeton: \(delaiMs: number\) => \{ setEchec\(false\); return a\.attendre\(delaiMs\); \}/, "« Réessayer » reste sous un envoi en cours : le toucher le casserait");
    assert.match(src, /enEchec: \(\) => a\.enEchec\(\)/, "l'envoi ne sait pas que le widget a déjà échoué");
    assert.match(src, /recommencer: \(\) => \{ relance\.current = true; setRelances\(\(n\) => n \+ 1\); \}/, "renvoyer après un échec ne recrée pas le widget");
    assert.ok(DELAI_ECHEC_MS >= 6_000 && DELAI_ECHEC_MS <= 20_000, `sursis de ${DELAI_ECHEC_MS} ms : moins de deux reprises, ou attente trop longue`);
    for (const lg of ["fr", "en", "de", "es", "pt"] as const) {
      const c = AUTH[lg].captcha;
      assert.ok(c.echec.includes(c.appli.reessayer.replace(/"/g, "")), `${lg} : le message d'échec ne nomme pas le bouton « ${c.appli.reessayer} »`);
      for (const k of ["delai", "indisponible"] as const) assert.ok(c[k].includes(c.appli.reessayer), `${lg} : « ${k} » ne propose pas « ${c.appli.reessayer} » (recharger efface le formulaire)`);
      assert.ok(lg === "fr" || c.echec !== AUTH.fr.captcha.echec, `${lg} : message d'échec non traduit`);
    }
  });

  await test("l'échec survenu AVANT le clic est signalé, et renvoyer repart aussitôt d'un widget neuf", async () => {
    affiches.length = 0;
    const { a, etat, w } = widget(Date.now, 60);
    const vus: boolean[] = [];
    a.surEchec((v) => vus.push(v));
    a.interaction(true);
    a.interaction(false); // cochée avant d'envoyer
    a.erreur();
    await pause(120);
    assert.deepEqual(vus, [true], "personne n'attendait : l'échec est oublié, sans « Réessayer »");
    setTimeout(() => a.publier("neuf"), 50);
    assert.equal(await jetonPourEnvoi(w, null, messages), "neuf");
    assert.equal(etat.neufs, 1, "l'envoi attend le widget déjà en échec");
    assert.deepEqual(vus, [true, false], "« Réessayer » reste affiché après un nouveau départ");
    assert.deepEqual(affiches, ["ATTENTE"]);
  });

  await test("un widget VISIBLE qui échoue sans avoir montré de case est un échec, lui aussi", async () => {
    const a = creerAttenteJeton(Date.now, 60);
    a.erreur(true);
    assert.deepEqual(await a.attendre(500), { jeton: null, bloque: false, echec: true });
    assert.equal(a.enEchec(), true);
  });

  await test("une erreur sans suite à la fin de l'attente donne « échec », pas « n'aboutit pas » (vu avec un vrai widget)", async () => {
    affiches.length = 0;
    const a = creerAttenteJeton(Date.now, 5_000);
    a.erreur(true);
    assert.equal((await a.attendre(60)).echec, true);
    a.abandonner();
  });

  await test("délai dépassé sans coche : pas de « Réessayer » sous la case encore à cocher ; sans case, il y est", async () => {
    for (const [avecCase, attendu] of [[true, 0], [false, 1]] as const) {
      affiches.length = 0;
      const { a, etat, w } = widget();
      w.current.attendreJeton = async () => ({ jeton: null, bloque: false }); // le délai, sans l'attendre
      if (avecCase) a.interaction(true);
      assert.equal(await jetonPourEnvoi(w, null, messages), null);
      assert.equal(affiches.at(-1), "DELAI");
      assert.equal(etat.echecs, attendu, avecCase ? "« Réessayer » détruirait la case" : "plus aucun « Réessayer » après un délai");
    }
  });

  await test("la case remontrée après une erreur est encore à cocher : l'envoi l'attend, et part à la coche", async () => {
    affiches.length = 0;
    const { a, w } = widget(Date.now, 200);
    a.interaction(true);
    setTimeout(() => { a.interaction(false); a.erreur(); }, 20);
    setTimeout(() => a.interaction(true), 60);
    setTimeout(() => a.publier("seconde coche"), 120);
    assert.equal(await jetonPourEnvoi(w, null, messages), "seconde coche");
    assert.deepEqual(affiches, ["COCHER"], `messages affichés : ${affiches.join(", ")}`);
  });

  await test("une case qui revient et échoue sans cesse finit par être un refus (jamais 90 s de boucle)", async () => {
    const a = creerAttenteJeton(Date.now, 10_000);
    const p = a.attendre(3_000);
    a.interaction(true);
    assert.equal((await p).interaction, true);
    const q = a.attendre(3_000);
    for (let i = 0; i < ERREURS_MAX; i++) { a.erreur(); a.interaction(true); if (a.enEchec()) break; }
    assert.equal((await Promise.race([q, pause(500).then(() => null)]))?.echec, true, "les échecs répétés ne sont jamais déclarés");
  });

  await test("formulaire quitté pendant le sursis : rien ne surgit ensuite", async () => {
    const a = creerAttenteJeton(Date.now, 40);
    const vus: boolean[] = [];
    a.surEchec((v) => vus.push(v));
    a.interaction(true);
    a.erreur();
    a.abandonner();
    await pause(90);
    assert.deepEqual(vus, []);
  });

  console.log(`\n${passes} test(s) passé(s), ${fails.length} échec(s)`);
  if (fails.length) process.exit(1);
})();
