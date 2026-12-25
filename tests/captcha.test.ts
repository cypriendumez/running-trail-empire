/**
 * GARDE — le CAPTCHA Cloudflare Turnstile (08/11/2026), en sommeil tant que les clés manquent.
 *
 * Constat d'origine : la connexion part du navigateur directement vers GoTrue ; aucune limite de
 * l'application ne s'y applique, seule celle de Supabase par adresse IP. Le CAPTCHA de Supabase
 * est vérifié par GoTrue lui-même — mais GoTrue en DISPENSE les appels faits avec la clé
 * d'administration (`verifyCaptcha` → `requireAdminCredentials`, v2.197), c'est-à-dire notre
 * inscription et notre « mot de passe oublié » (`generateLink`). Ces deux routes vérifient donc
 * le jeton elles-mêmes, et la vérification du mot de passe actuel (une connexion GoTrue faite par
 * le serveur) doit transmettre le jeton du navigateur.
 *
 *   npx tsx tests/captcha.test.ts
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { verifierCaptcha, controlerCaptcha } from "../src/lib/auth/turnstile";
import { changerMotDePasse, type DependancesChangement } from "../src/lib/auth/changerMotDePasse";
import { AUTH } from "../src/components/auth/authI18n";
import { jetonPourEnvoi, type TurnstileRef, type ResultatJeton } from "../src/components/auth/Turnstile";
import { creerAttenteJeton } from "../src/lib/auth/attenteJeton";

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

/** Un faux Cloudflare : enregistre l'appel, répond le corps JSON (ou l'erreur) donné. */
function fauxCloudflare(rep: unknown, statut = 200) {
  const appels: { url: string; corps: string }[] = [];
  const f = (async (url: string | URL | Request, init?: RequestInit) => {
    appels.push({ url: String(url), corps: String(init?.body ?? "") });
    if (rep instanceof Error) throw rep;
    return new Response(JSON.stringify(rep), { status: statut });
  }) as typeof fetch;
  return { f, appels };
}

const S = "secret-de-test";

void (async () => {
  // ── 1. LE VÉRIFICATEUR SERVEUR ──────────────────────────────────────────────────────────
  await test("sans clé secrète : en sommeil, aucun appel à Cloudflare", async () => {
    const c = fauxCloudflare({ success: true });
    assert.equal(await verifierCaptcha("jeton", "1.2.3.4", { secret: "", fetchImpl: c.f }), "inactif");
    assert.equal(c.appels.length, 0, "Cloudflare interrogé alors que le CAPTCHA est éteint");
  });

  await test("jeton absent, vide ou démesuré : refusé sans appel", async () => {
    const c = fauxCloudflare({ success: true });
    for (const j of [undefined, null, "", "   ", 42, "x".repeat(2049)]) {
      assert.equal(await verifierCaptcha(j, null, { secret: S, fetchImpl: c.f }), "refuse", `jeton ${JSON.stringify(j)?.slice(0, 20)} accepté`);
    }
    assert.equal(c.appels.length, 0);
  });

  await test("Cloudflare répond : succès → ok ; jeton faux, expiré ou rejoué → refusé", async () => {
    const ok = fauxCloudflare({ success: true });
    assert.equal(await verifierCaptcha("bon", "1.2.3.4", { secret: S, fetchImpl: ok.f }), "ok");
    assert.equal(ok.appels[0].url, "https://challenges.cloudflare.com/turnstile/v0/siteverify");
    const corps = new URLSearchParams(ok.appels[0].corps);
    assert.deepEqual([corps.get("secret"), corps.get("response"), corps.get("remoteip")], [S, "bon", "1.2.3.4"], "la requête siteverify est incomplète");
    for (const codes of [["invalid-input-response"], ["timeout-or-duplicate"], ["missing-input-response"]]) {
      assert.equal(await verifierCaptcha("x", null, { secret: S, fetchImpl: fauxCloudflare({ success: false, "error-codes": codes }).f }), "refuse", `${codes} accepté`);
    }
    const sansIp = fauxCloudflare({ success: true });
    await verifierCaptcha("bon", "inconnue", { secret: S, fetchImpl: sansIp.f });
    assert.equal(new URLSearchParams(sansIp.appels[0].corps).get("remoteip"), null, "« inconnue » est envoyée comme adresse IP");
  });

  await test("Cloudflare en panne → inconnu (jamais « ok », jamais « refusé »)", async () => {
    assert.equal(await verifierCaptcha("x", null, { secret: S, fetchImpl: fauxCloudflare(new Error("ECONNRESET")).f }), "inconnu");
    assert.equal(await verifierCaptcha("x", null, { secret: S, fetchImpl: fauxCloudflare({}, 503).f }), "inconnu");
    assert.equal(await verifierCaptcha("x", null, { secret: S, fetchImpl: fauxCloudflare({ success: false, "error-codes": ["internal-error"] }).f }), "inconnu");
  });

  await test("clé secrète fausse ou périmée : ce n'est pas un robot — accepté, et la cause va au journal", async () => {
    // Relecture du 08/11 : `invalid-input-secret` refusait 100 % des inscriptions, comme à des robots, sans trace.
    for (const codes of [["invalid-input-secret"], ["missing-input-secret"], ["bad-request"], [], ["invalid-input-response", "invalid-input-secret"]]) {
      assert.equal(await verifierCaptcha("x", null, { secret: S, fetchImpl: fauxCloudflare({ success: false, "error-codes": codes }).f }), "inconnu",
        `${JSON.stringify(codes)} : une erreur de NOTRE configuration refuserait tout le monde`);
    }
    const notes: string[] = [];
    await controlerCaptcha("x", null, "/t", { secret: S, fetchImpl: fauxCloudflare({ success: false, "error-codes": ["invalid-input-secret"] }).f, journal: async (m) => { notes.push(m); } });
    assert.ok(notes.length === 1 && notes[0].includes("invalid-input-secret"), "le code de Cloudflare n'arrive pas au journal : impossible de voir que la clé est fausse");
  });

  await test("contrôle d'une route : panne acceptée MAIS journalisée ; refus sans journal", async () => {
    const notes: string[] = [];
    const journal = async (m: string) => { notes.push(m); };
    assert.equal(await controlerCaptcha("x", null, "/t", { secret: S, fetchImpl: fauxCloudflare(new Error("down")).f, journal }), "accepte");
    assert.equal(notes.length, 1, "une panne de Cloudflare laisse passer EN SILENCE");
    assert.equal(await controlerCaptcha("x", null, "/t", { secret: S, fetchImpl: fauxCloudflare({ success: false, "error-codes": ["invalid-input-response"] }).f, journal }), "refuse");
    assert.equal(await controlerCaptcha("x", null, "/t", { secret: "", journal }), "accepte", "CAPTCHA éteint : la route doit fonctionner comme avant");
    assert.equal(notes.length, 1, "un refus ou un CAPTCHA éteint écrit au journal");
  });

  // ── 2. LES ROUTES QUE GOTRUE DISPENSE ───────────────────────────────────────────────────
  await test("inscription : jeton vérifié AVANT la création du compte, refus = captcha_refuse", () => {
    const src = code("src/app/api/auth/confirmation/route.ts");
    const post = src.slice(src.indexOf("export async function POST"), src.indexOf("async function envoyerConfirmation"));
    const iCaptcha = post.indexOf('controlerCaptcha(captcha, ipDe(req), "/api/auth/confirmation")');
    assert.ok(iCaptcha > 0, "l'inscription ne vérifie plus le CAPTCHA");
    assert.ok(iCaptcha < post.indexOf("domaineRecoitDuCourrier(") && iCaptcha < post.indexOf("controlerNouveauMotDePasse("), "le CAPTCHA arrive après les appels réseau coûteux");
    assert.ok(iCaptcha < post.lastIndexOf("return envoyerConfirmation(adresse, mdp"), "le compte est créé avant le CAPTCHA");
    assert.match(post.slice(iCaptcha, iCaptcha + 250), /=== "refuse"\)\s*\{\s*return NextResponse\.json\(\{ ok: false, error: "captcha_refuse" \}, \{ status: 400 \}\)/, "un CAPTCHA refusé ne bloque pas l'inscription");
  });

  await test("« mot de passe oublié » : jeton vérifié AVANT l'envoi du lien", () => {
    const src = code("src/app/api/auth/reset/route.ts");
    const iCaptcha = src.indexOf('controlerCaptcha(captcha, ipDe(req), "/api/auth/reset")');
    assert.ok(iCaptcha > 0, "« mot de passe oublié » ne vérifie plus le CAPTCHA");
    assert.ok(iCaptcha < src.indexOf("generateLink("), "le lien part avant le CAPTCHA");
    // Relecture du 08/11 : AVANT le compteur par adresse, sinon un robot sans jeton épuise le quota d'un tiers.
    assert.ok(iCaptcha < src.indexOf('cleParAdresse("reset-adresse"'), "un robot sans jeton consomme les 3 liens d'une adresse avant d'être refusé");
    assert.match(src.slice(iCaptcha, iCaptcha + 250), /=== "refuse"\)\s*\{\s*return NextResponse\.json\(\{ ok: false, error: "captcha_refuse" \}/);
  });

  // ── 3. LA VÉRIFICATION DU MOT DE PASSE ACTUEL (une connexion GoTrue faite par le serveur) ──
  await test("réglages : le jeton du navigateur accompagne la vérification du mot de passe actuel", async () => {
    const recus: (string | null)[] = [];
    const ecrits: string[] = [];
    const d: DependancesChangement = {
      utilisateur: async () => ({ id: "u1", email: "marie@exemple.fr", identities: [{ provider: "email" }] }),
      jetonAcces: async () => undefined,
      autoriser: async () => true,
      verifierActuel: async (_e, _m, captcha) => { recus.push(captcha); return captcha === "bon-jeton" ? "ok" : "captcha"; },
      controler: async () => ({ ok: true, fuiteVerifiee: true }),
      ecrire: async (mdp) => { ecrits.push(mdp); return { error: null }; },
      journaliser: async () => {},
    };
    const refus = await changerMotDePasse({ password: "Foulee-Tempo-42", actuel: "Ancien-Mdp-2025", captcha: "jeton-rejoue" }, d);
    assert.deepEqual([refus.status, refus.body.error], [400, "captcha_refuse"], "un CAPTCHA refusé par GoTrue n'est pas dit à l'écran");
    assert.equal(ecrits.length, 0, "mot de passe écrit malgré un CAPTCHA refusé");
    const ok = await changerMotDePasse({ password: "Foulee-Tempo-42", actuel: "Ancien-Mdp-2025", captcha: "bon-jeton" }, d);
    assert.equal(ok.status, 200);
    assert.deepEqual(recus, ["jeton-rejoue", "bon-jeton"], "le jeton du navigateur n'arrive pas jusqu'à la vérification");
    const route = code("src/app/api/auth/mot-de-passe/route.ts");
    assert.match(route, /signInWithPassword\(\{ email, password: motActuel, \.\.\.\(captcha \? \{ options: \{ captchaToken: captcha \} \} : \{\}\) \}\)/, "la connexion de vérification part sans le jeton : GoTrue la refuserait une fois le CAPTCHA activé");
    assert.match(route, /=== "captcha_failed"\) return "captcha"/, "un refus CAPTCHA de GoTrue est pris pour une panne");
  });

  // ── 4. LES ÉCRANS ───────────────────────────────────────────────────────────────────────
  await test("chaque écran affiche le widget, envoie le jeton et en redemande un après chaque envoi", () => {
    const login = code("src/app/(auth)/login/page.tsx");
    assert.match(login, /options: \{ captchaToken: jeton \?\? undefined \}/, "la connexion n'envoie pas le jeton à GoTrue");
    assert.match(login, /"captcha_failed"/, "un refus CAPTCHA à la connexion s'affiche comme un mauvais mot de passe");
    for (const [f, envoi] of [
      ["src/app/(auth)/login/page.tsx", null],
      ["src/app/(auth)/signup/page.tsx", /JSON\.stringify\(\{ captcha: jeton, email: form\.email/],
      ["src/app/(auth)/forgot-password/page.tsx", /lang, captcha: jeton \}\)/],
      ["src/components/settings/SettingsView.tsx", /\{ captcha: jeton \}/],
    ] as [string, RegExp | null][]) {
      const s = code(f);
      assert.ok(s.includes("<Turnstile ref="), `${f} n'affiche pas le widget`);
      assert.ok(/\.current\?\.reinitialiser\(\)/.test(s), `${f} réutilise un jeton déjà consommé`);
      if (envoi) assert.match(s, envoi, `${f} n'envoie pas le jeton au serveur`);
    }
    const widget = code("src/components/auth/Turnstile.tsx");
    assert.match(widget, /if \(!CLE_TURNSTILE\) return null;/, "sans clé, le widget s'affiche quand même");
    assert.match(widget, /if \(!CLE_TURNSTILE \|\| !boite\.current\) return;/, "sans clé, le script de Cloudflare est chargé quand même");
    // Relecture du 08/11 : widget bloqué (bloqueur de pub) = « patiente » sans fin, sans cause.
    assert.match(widget, /\}, \(\) => \{\s*a\.bloquer\(\);\s*rappel\.current\(null\);/, "un script Cloudflare bloqué n'est signalé à personne");
    // Relecture du 29/11 : seul le CHARGEMENT vaut « bloqué » — une exception du rendu n'est pas un bloqueur.
    assert.equal((widget.match(/a\.bloquer\(\)/g) ?? []).length, 1, "« bloqué » posé ailleurs que sur l'échec du chargement du script");
    assert.doesNotMatch(widget, /\.catch\([^)]*\)\s*=>\s*\{[^}]*bloquer/, "un .catch() englobe le rendu : une exception du widget dirait « bloqueur de publicité »");
    assert.match(widget, /a\.repartir\(\);/, "un nouveau widget hérite du « bloqué » du précédent");
    // 29/11 (Safari) : une erreur du widget est PASSAGÈRE (il se relance seul) — jamais « bloqueur de publicité ».
    const surErreur = widget.slice(widget.indexOf('"error-callback"'), widget.indexOf("\n", widget.indexOf('"error-callback"')));
    assert.ok(surErreur.includes("noterErreur(") && !surErreur.includes("bloque"), "une erreur passagère du widget est prise pour un bloqueur de publicité");
    assert.doesNotMatch(widget, /retry: "never"/, "la relance automatique du widget est coupée");
    for (const f of ["src/app/(auth)/login/page.tsx", "src/app/(auth)/signup/page.tsx", "src/app/(auth)/forgot-password/page.tsx", "src/components/settings/SettingsView.tsx"]) {
      const s = code(f);
      assert.match(s, /await jetonPourEnvoi\(widget(Mdp)?, captcha(Mdp)?, (C|D\.captcha|AUTH_L\.captcha)\)/, `${f} : l'envoi n'attend pas le jeton`);
      assert.doesNotMatch(s, /captcha(Mdp)?\) \{ toast\.error|captcha(Mdp)?\) return toast\.error/, `${f} : un clic avant le jeton est encore refusé au lieu d'attendre`);
    }
  });

  await test("« mot de passe oublié » : une panne de génération du lien laisse une trace", () => {
    const src = code("src/app/api/auth/reset/route.ts");
    const branche = src.slice(src.indexOf("if (error || !jeton) {"), src.indexOf("const lien = `${BASE}/auth/confirm"));
    assert.match(branche, /await journaliser\(`Lien de réinitialisation non généré/, "un lien non généré répond 502 sans aucune trace");
    assert.match(src, /\} catch \(e\) \{\s*await journaliser\(`Réinitialisation : exception/, "une exception répond 500 sans aucune trace");
    assert.match(src, /source: "reinitialisation"/);
  });

  await test("les messages existent dans les cinq langues, et la politique ne nomme Cloudflare qu'avec la clé", () => {
    for (const lg of ["fr", "en", "de", "es", "pt"] as const) {
      const c = AUTH[lg].captcha;
      // Un refus prépare déjà une nouvelle vérification : réessayer D'ABORD, recharger efface le formulaire (23/12/2026).
      assert.match(c.refuse, /^[^.]+\. (Réessaie|Try again|Versuche es|Vuelve a|Tenta de)/, `${lg} : le refus conseille de recharger avant de réessayer`);
      assert.ok(c?.attente && c?.cocher && c?.refuse && c?.indisponible && c?.delai && (lg === "fr" || (c.refuse !== AUTH.fr.captcha.refuse && c.indisponible !== AUTH.fr.captcha.indisponible && c.delai !== AUTH.fr.captcha.delai)), `${lg} : messages CAPTCHA absents ou non traduits`);
      assert.doesNotMatch(c.attente, /réessaie|try again|erneut|vuelve a intentarlo|tenta de novo/i, `${lg} : l'attente demande encore de recliquer, alors que l'envoi repart seul`);
    }
    const legal = code("src/app/legalI18n.ts");
    assert.match(legal, /const avecTurnstile = \(texte: string\): string\[\] => \(process\.env\.NEXT_PUBLIC_TURNSTILE_SITE_KEY \? \[texte\] : \[\]\);/);
    assert.equal((legal.match(/\.\.\.avecTurnstile\("Cloudflare/g) ?? []).length, 5, "Cloudflare n'est pas nommé dans les cinq langues");
  });

  await test("la notification « vérification anti-robot en cours » ne reste jamais collée (iPhone, 09/11/2026)", () => {
    // Touchée du doigt, une notification Sonner met son compte à rebours en pause et ne le reprend
    // jamais sur téléphone : elle restait sur le tableau de bord après la connexion.
    const nu = (f: string) => readFileSync(f, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").split("\n").map((l) => l.replace(/(^|[^:])\/\/.*$/, "$1")).join("\n");
    const widget = nu("src/components/auth/Turnstile.tsx");
    assert.match(widget, /export const TOAST_CAPTCHA = "captcha-attente";/);
    assert.match(widget, /callback: \(jeton: string\) => \{ toast\.dismiss\(TOAST_CAPTCHA\); publier\(jeton\); \}/,
      "le jeton arrive mais le message d'attente reste affiché");
    // Les pages passent toutes par `jetonPourEnvoi` : ses messages portent tous l'identifiant unique.
    const appels = widget.match(/toast\.(loading|error)\([^;{]*messages\.[a-z]+, \{[^}]*\}/g) ?? [];
    assert.ok(appels.length >= 2, "messages d'attente et d'échec du jeton introuvables");
    for (const a of appels) assert.match(a, /id: TOAST_CAPTCHA/, `${a} : message sans identifiant (empilé, jamais retiré par le widget)`);
    assert.match(nu("src/components/layout/Providers.tsx"), /<Toaster\s+position="bottom-right"\s+closeButton/, "les notifications n'ont plus de croix : une notification en pause reste à l'écran");
  });

  await test("un clic avant le jeton ATTEND le jeton puis repart (Safari, 29/11/2026)", async () => {
    const messages = { attente: "A", cocher: "COCHER", indisponible: "BLOQUEUR", delai: "DELAI" };
    /** Un faux widget : rend les résultats donnés, attente après attente ; compte les relances. */
    const faux = (suite: ResultatJeton[], delais: number[] = [], relances = { n: 0 }) => ({
      current: {
        reinitialiser: () => {},
        attendreJeton: async (d: number) => { delais.push(d); return suite[Math.min(delais.length - 1, suite.length - 1)]; },
        relancer: () => { relances.n++; },
        estVisible: () => relances.n > 0,
        jetonFrais: () => null,
        caseAffichee: () => false,
        montrer: () => {},
      } as TurnstileRef,
    });
    const rien: ResultatJeton = { jeton: null, bloque: false };
    const pret = faux([{ jeton: "ignore", bloque: false }]);
    pret.current.jetonFrais = () => "deja-la";
    assert.equal(await jetonPourEnvoi(pret, "deja-la", messages), "deja-la", "un jeton déjà là n'est pas utilisé");
    const delais: number[] = [];
    const sansRelance = { n: 0 };
    assert.equal(await jetonPourEnvoi(faux([{ jeton: "arrive", bloque: false }], delais, sansRelance), null, messages), "arrive", "le jeton arrivé pendant l'attente n'est pas rendu");
    assert.equal(sansRelance.n, 0, "le widget est relancé alors que son jeton est arrivé");
    assert.equal(await jetonPourEnvoi(faux([rien]), null, messages), null, "sans jeton, l'envoi n'est pas abandonné");
    assert.equal(await jetonPourEnvoi(faux([{ jeton: null, bloque: true }]), null, messages), null);
    assert.equal(await jetonPourEnvoi(faux([{ jeton: null, bloque: false, abandonne: true }]), null, messages), null);
    assert.equal(await jetonPourEnvoi({ current: null }, null, messages), null, "widget absent : l'envoi n'est pas abandonné");
    // Script bloqué ou page quittée : relancer ne servirait à rien.
    for (const r of [{ jeton: null, bloque: true }, { jeton: null, bloque: false, abandonne: true }] as ResultatJeton[]) {
      const rel = { n: 0 };
      await jetonPourEnvoi(faux([r], [], rel), null, messages);
      assert.equal(rel.n, 0, `widget relancé pour rien (${JSON.stringify(r)})`);
    }
  });

  const src0 = () => code("src/components/auth/Turnstile.tsx");
  await test("un widget MUET est relancé, visible, au lieu d'être attendu sans fin (Safari, 02/12/2026)", async () => {
    // Capture de Cyprien : « Vérification anti-robot en cours » puis « n'aboutit pas », deux fois de
    // suite au journal (12 h 05, 12 h 06 UTC), aucune erreur du widget : le widget invisible ne
    // répondait plus, et chaque clic attendait le même widget bloqué jusqu'au rechargement.
    const messages = { attente: "A", cocher: "COCHER", indisponible: "BLOQUEUR", delai: "DELAI" };
    const delais: number[] = [];
    const relances = { n: 0 };
    const w = {
      current: {
        reinitialiser: () => {},
        attendreJeton: async (d: number) => { delais.push(d); return relances.n > 0 ? { jeton: "apres-relance", bloque: false } : { jeton: null, bloque: false }; },
        relancer: () => { relances.n++; },
        estVisible: () => relances.n > 0,
        jetonFrais: () => null,
        caseAffichee: () => false,
        montrer: () => {},
      } as TurnstileRef,
    };
    assert.equal(await jetonPourEnvoi(w, null, messages), "apres-relance", "le jeton du widget relancé n'est pas utilisé");
    assert.equal(relances.n, 1, "un widget muet n'est pas relancé");
    assert.equal(delais.length, 2);
    assert.ok(delais[0] <= 8_000, `première attente trop longue (${delais[0]} ms) avant de relancer un widget muet`);
    assert.ok(delais[1] >= 10_000, `attente après la relance trop courte (${delais[1]} ms) : la case n'a pas le temps d'être cochée`);
    // Toujours rien après la relance : l'échec est dit, sans boucle de relances.
    const rel2 = { n: 0 };
    const delais2: number[] = [];
    const toujoursRien = { current: { reinitialiser: () => {}, attendreJeton: async (d: number) => { delais2.push(d); return { jeton: null, bloque: false }; }, relancer: () => { rel2.n++; }, estVisible: () => rel2.n > 0, jetonFrais: () => null, caseAffichee: () => false, montrer: () => {} } as TurnstileRef };
    assert.equal(await jetonPourEnvoi(toujoursRien, null, messages), null);
    assert.equal(rel2.n, 1, "le widget est relancé en boucle");
    // Relecture du 02/12 : au clic SUIVANT, le widget est visible (case peut-être en cours) — on
    // l'attend sans le relancer, sinon chaque clic effacerait la case et coûterait 21 s.
    assert.equal(await jetonPourEnvoi(toujoursRien, null, messages), null);
    assert.equal(rel2.n, 1, "un second clic détruit le widget visible et sa case en cours");
    assert.deepEqual(delais2.slice(2), [delais2[1]], "au second clic, l'attente n'est pas directement la longue");
    assert.match(src0(), /relancer: \(\) => \{ if \(relance\.current \|\| a\.caseAffichee\(\)\) return; relance\.current = true; setRelances\(\(n\) => n \+ 1\); \}/, "le composant relance plusieurs fois par page");
    // Le widget relancé se MONTRE (case, « Succès », message de Cloudflare), et il est bien recréé.
    const src = code("src/components/auth/Turnstile.tsx");
    assert.match(src, /appearance: relances > 0 \? "always" : "interaction-only"/, "le widget relancé reste invisible : la personne ne voit toujours rien");
    assert.match(src, /\}, \[langue, publier, a, relances, exigee\]\);/, "relancer ne recrée pas le widget");
    assert.match(src, /noterErreur\("pas de jeton après 6 s, widget relancé \(visible\)"\)/, "un widget muet ne laisse aucune trace au journal");
    assert.match(src, /"unsupported-callback": \(\) => noterErreur\(/, "un navigateur refusé par Cloudflare ne laisse aucune trace");
    assert.match(src, /"timeout-callback": \(\) => noterErreur\(/, "une case non cochée à temps ne laisse aucune trace");
  });

  await test("les messages du widget disent le navigateur, et rien de plus", () => {
    const src = code("src/components/auth/Turnstile.tsx");
    assert.match(src, /message: `Turnstile \(navigateur, \$\{familleNavigateur\(\)\}\) : erreur \$\{code\}`/);
    assert.doesNotMatch(src.slice(src.indexOf("function noterErreur")), /navigator\.userAgent/, "l'empreinte complète du navigateur part au journal");
  });

  await test("l'envoi dit pourquoi il abandonne (bloqueur, délai, page quittée)", () => {
    // Quel message : seul un script BLOQUÉ parle de bloqueur de publicité.
    const src = code("src/components/auth/Turnstile.tsx");
    // Depuis le 17/12/2026, le texte passe par `messageCaptcha` (version de l'appli, sans « recharge la page »).
    assert.match(src, /toast\.error\(messageCaptcha\(messages, bloque \? "indisponible" : "delai"\)/, "un simple délai est attribué à un bloqueur de publicité");
    assert.match(src, /if \(!widget\.current\) \{ toast\.error\(messageCaptcha\(messages, "delai"\)/, "widget absent : l'envoi est abandonné sans un mot");
    assert.match(src, /if \(abandonne\) \{ toast\.dismiss\(TOAST_CAPTCHA\); return null; \}/, "formulaire quitté pendant l'attente : un message d'échec surgit sur la page suivante");
    assert.match(src, /useEffect\(\(\) => \(\) => a\.abandonner\(\), \[a\]\);/, "au démontage, l'attente reste pendante 15 s");
  });

  await test("l'attente du jeton, avec de VRAIES minuteries : erreur passagère, script bloqué, départ, relance", async () => {
    const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));
    // Le jeton arrive pendant l'attente (après une erreur passagère, qui ne touche pas l'attente).
    let a = creerAttenteJeton();
    let p = a.attendre(1000);
    a.publier(null); // erreur du widget : Turnstile se relance seul
    await pause(20);
    a.publier("jeton-1");
    assert.deepEqual(await p, { jeton: "jeton-1", bloque: false }, "le jeton arrivé pendant l'attente n'est pas rendu");
    assert.deepEqual(await a.attendre(1000), { jeton: "jeton-1", bloque: false }, "un jeton déjà là fait attendre");
    // Délai dépassé : rien, mais PAS « bloqué ».
    a = creerAttenteJeton();
    const t0 = Date.now();
    assert.deepEqual(await a.attendre(60), { jeton: null, bloque: false }, "délai dépassé pris pour un bloqueur");
    assert.ok(Date.now() - t0 >= 50, "l'attente rend la main avant le délai");
    // Script bloqué : l'attente finit TOUT DE SUITE, avec « bloqué ».
    a = creerAttenteJeton();
    p = a.attendre(5000);
    a.bloquer();
    const t1 = Date.now();
    assert.deepEqual(await p, { jeton: null, bloque: true });
    assert.ok(Date.now() - t1 < 1000, "un script bloqué fait attendre 5 s pour rien");
    // Nouveau widget (changement de langue) : le « bloqué » du précédent ne survit pas.
    a.repartir();
    p = a.attendre(1000);
    a.publier("jeton-2");
    assert.deepEqual(await p, { jeton: "jeton-2", bloque: false }, "après une relance réussie, l'envoi dit encore « bloqueur »");
    // Départ de la page pendant l'attente : finie, marquée abandonnée, sans attendre le délai.
    a = creerAttenteJeton();
    p = a.attendre(5000);
    a.abandonner();
    assert.deepEqual(await p, { jeton: null, bloque: false, abandonne: true }, "le départ de la page laisse l'attente pendante");
    // Une attente ne finit qu'une fois : le jeton publié après le délai ne la ressuscite pas.
    a = creerAttenteJeton();
    p = a.attendre(30);
    await pause(60);
    a.publier("tard");
    assert.deepEqual(await p, { jeton: null, bloque: false });
  });

  console.log(`\n${passes} test(s) passé(s), ${fails.length} échec(s)`);
  if (fails.length) process.exit(1);
})();
