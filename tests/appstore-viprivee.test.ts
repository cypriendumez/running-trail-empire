/**
 * AUDIT AVANT SOUMISSION APP STORE — VIE PRIVÉE ET ALLÉGATIONS (17/12/2026).
 *
 * Règles Apple 1.4.1 (allégations de santé), 5.1.1 (collecte, suppression du compte), 5.1.2
 * (données partagées), 5.1.3 (santé), et RGPD. Chaque bloc fige un défaut trouvé :
 *  1. « pour éviter la blessure », « la prévention de blessure n°1 » : une appli ne PROMET pas
 *     d'éviter une blessure ; elle limite un risque.
 *  2. La politique taisait la phase du cycle menstruel et les objectifs du mode poids (pourtant
 *     envoyés à Gemini), le canal du suivi en direct (Supabase Realtime) et la durée chez Resend.
 *  3. La suppression du compte laissait le client RevenueCat (identifiant = celui du compte).
 *  4. Suivi en direct : identifiant de 9 signes (biaisé, repli `Math.random`), parcours PRÉVU et
 *     point de départ renvoyés au spectateur, canal seulement désabonné à l'arrêt.
 *  5. `trail_routes` commun à tous les comptes d'un appareil, et laissé après la suppression.
 *  6. Routes admin : prénom et nom libre d'activité envoyés à Gemini.
 *  7. Inscription : « cette adresse a-t-elle un compte ? » à la sortie du champ e-mail (énumération).
 *
 *   npx tsx tests/appstore-viprivee.test.ts
 */
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { LEGAL } from "../src/app/legalI18n";
import { SUPPRESSION_COMPTE } from "../src/app/suppression-compte/textes";
import { idPartage, traceADiffuser, ALPHABET_PARTAGE, LONGUEUR_PARTAGE } from "../src/lib/courses/veille";
import { supprimerClientRevenueCat } from "../src/lib/natif/revenuecatServeur";
import { contexteSansPrenom } from "../src/lib/ai/sansPrenom";
import { compteDisparuSelonServeur } from "../src/lib/auth/deconnexion";
import { lireParcoursLocaux, ecrireParcoursLocaux, effacerParcoursLocaux, cleParcoursLocaux, ANCIENNE_CLE_PARCOURS } from "../src/lib/carte/parcoursLocaux";

let passed = 0; const fails: string[] = [];
async function test(nom: string, fn: () => void | Promise<void>) {
  try { await fn(); passed++; console.log(`  OK ${nom}`); }
  catch (e) { fails.push(`${nom} — ${(e as Error).message}`); console.log(`  ✗ ${nom}`); }
}
/** Le code sans ses commentaires (sans couper `://`). */
const sansCommentaires = (src: string) => src.replace(/\/\*[\s\S]*?\*\//g, " ")
  .split("\n").map((l) => l.replace(/(^|[^:])\/\/.*$/, "$1")).join("\n");
const code = (f: string) => sansCommentaires(readFileSync(f, "utf8"));
const LANGUES = ["fr", "en", "de", "es", "pt"] as const;

function fichiers(dir: string): string[] {
  const out: string[] = [];
  for (const n of readdirSync(dir)) {
    const p = join(dir, n);
    if (statSync(p).isDirectory()) out.push(...fichiers(p));
    else if (/\.(ts|tsx)$/.test(n)) out.push(p);
  }
  return out;
}

async function main() {
  // ── 1. ALLÉGATIONS DE PRÉVENTION (Apple 1.4.1) ────────────────────────────────
  await test("aucun texte ne promet d'éviter ou de prévenir une blessure (5 langues)", () => {
    // Hors périmètre de ce chantier, modifiés ailleurs en parallèle : le coach (src/lib/coach) et
    // l'invite du coach (`coachContext.ts`, qui parle à l'IA, pas au coureur). À reprendre là-bas.
    const exclus = [/^src\/lib\/coach\//, /^src\/lib\/ai\/coachContext\.ts$/];
    // Titres d'articles scientifiques cités tels quels (on ne réécrit pas le titre d'une source).
    // Et une NÉGATION du blog (le masque contre l'asthme d'effort « n'est pas une prévention démontrée »).
    const citations = [/training[–-]injury prevention paradox/i, /exercise interventions to prevent sports injuries/i, /is not a demonstrated preventive measure/i];
    const interdits: RegExp[] = [
      /(éviter|t'éviter|évite|prévenir|avoid|prevent|vermeiden|evitar|evitarte)\b.{0,30}(blessure|injur|verletzung|lesi[oó]n|lesiones|lesão|lesões)/i,
      /(prévention|prevention|prävention|prevención|prevenção)\s+(de |des |du )?(la )?(blessure|injur|verletz|lesi|lesõ|lesã)/i,
      /(injury|verletzungs)[- ]?(prevention|prävention)/i,
      /(blessure|injury)\s+prevention/i,
      /mesure préventive|preventive measure|medida preventiva|präventionsmaßnahme/i,
      /sans (te |se |vous )?blesser|without injur|ohne verletz|sin lesionar|sem (se |te )?lesionar|sem lesões/i,
      /spare you the|erspart dir die|poupar-te a lesão|beugt [^."]{0,40}vor/i,
      // 2e passe (@gardien-donnees-sante, 17/12/2026) : une blessure NOMMÉE « évitée », un titre « & prévenir »,
      // « anti-blessure », la « prévention des entorses ».
      /(évite|evita|prevents|verhindert)\s+(la |el |a |das |the )?[^."]{0,30}(périostite|periostitis|periostite|shin splint|schienbeinkanten|entorse|sprain|esguince|verstauchung|tendinite|tendinopath)/i,
      /(comprendre|understand|verstehen|comprender|compreender)\s*(&|y|e|und)\s*(prévenir|prevent|vorbeugen|prevenir)/i,
      /(comment les prévenir|how to prevent them|wie du ihnen vorbeugst|cómo prevenirlas|como as prevenir)/i,
      /anti-?blessure|anti-?injury/i,
      /(prévention|prevention|prävention|prevención|prevenção|vorbeugung)\s+(des |de |of |von )?(entorse|sprain|esguince|verstauch)/i,
      /(confort et la prévention|comfort and prevention|Komfort und Prävention|comodidad y la prevención|conforto e a prevenção)/i,
    ];
    const trouves: string[] = [];
    for (const f of fichiers("src")) {
      const rel = relative(".", f).replace(/\\/g, "/");
      if (exclus.some((r) => r.test(rel))) continue;
      const lignes = code(f).split("\n");
      lignes.forEach((l, i) => {
        if (citations.some((c) => c.test(l))) return;
        const m = interdits.find((r) => r.test(l));
        if (m) trouves.push(`${rel}:${i + 1} « ${(l.match(m) ?? [""])[0]} »`);
      });
    }
    assert.deepEqual(trouves, [], `promesses de prévention :\n    ${trouves.join("\n    ")}`);
  });

  await test("le « pourquoi » du renfo dit « limiter le risque », et le bandeau de charge ne parle plus de risque, dans les 5 langues", () => {
    const tr = readFileSync("src/lib/i18n/translations.ts", "utf8");
    const deload = [...tr.matchAll(/"dash\.deload\.desc": "([^"]+)"/g)].map((m) => m[1]);
    assert.equal(deload.length, 5);
    // Depuis le 21/12/2026 le bandeau ne promet plus rien sur la blessure, et invite à consulter en cas de douleur.
    for (const t of deload) {
      assert.doesNotMatch(t, /risque|\brisk|risiko|riesgo|risco/i, t);
      assert.match(t, /consulte|see a health professional|abklären|consulta/, t);
    }
    const plan = readFileSync("src/lib/ai/planI18n.ts", "utf8");
    const renfo = [...plan.matchAll(/renfoWhy: "([^"]+)"/g)].map((m) => m[1]);
    assert.equal(renfo.length, 5);
    for (const t of renfo) assert.match(t, /limiter le risque|limiting injury risk|Verletzungsrisiko zu senken|limitar el riesgo|limitar o risco/, t);
    // L'étiquette des séances de renfo ne s'affiche plus « Prévention » (la clé interne reste).
    assert.ok(!/"Prévention": "(Prévention|Prevention|Prävention|Prevención|Prevenção)"/.test(plan), "l'étiquette « Prévention » s'affiche encore");
  });

  // ── 2. POLITIQUE DE CONFIDENTIALITÉ ───────────────────────────────────────────
  await test("politique : ce que l'invite du coach envoie (cycle, objectifs du mode poids) est déclaré, dans les 5 langues", () => {
    // Le code d'abord : si ces données ne partaient plus à l'IA, le test le dirait aussi.
    const ctx = readFileSync("src/lib/ai/coachContext.ts", "utf8");
    assert.match(ctx, /Cycle menstruel : phase \$\{cycle\}/, "la phase du cycle ne part plus à l'IA : relire la politique");
    assert.match(readFileSync("src/lib/weight/coaching.ts", "utf8"), /kcal\/jour, protéines \$\{plan\.proteinG\} g/, "les objectifs du mode poids ne partent plus à l'IA : relire la politique");
    for (const lg of LANGUES) {
      const secs = LEGAL[lg].privacy.sections;
      const s2 = JSON.stringify(secs[1]), s5 = JSON.stringify(secs[4]);
      assert.match(s2, /(cycle menstruel|menstrual cycle|Menstruationszyklus|ciclo menstrual)/, `${lg} §2 : cycle absent`);
      assert.match(s2, /(calories|calorías|calorias|Kalorien)[^"]*(protéines|protein|Eiweiß|proteínas)/, `${lg} §2 : objectifs du mode poids absents`);
      assert.match(s5, /(cycle menstruel|menstrual cycle|Menstruationszyklus|ciclo menstrual)/, `${lg} §5 : cycle absent de ce que reçoit Gemini`);
      assert.match(s5, /(calories|calorías|calorias|Kalorien)/, `${lg} §5 : calories absentes de ce que reçoit Gemini`);
    }
  });

  await test("politique : Supabase Realtime pour le suivi en direct, durée Resend sourcée, effacement RevenueCat (5 langues)", () => {
    for (const lg of LANGUES) {
      const secs = LEGAL[lg].privacy.sections;
      const s2 = JSON.stringify(secs[1]), s5 = JSON.stringify(secs[4]), s7 = JSON.stringify(secs[6]);
      assert.match(s2, /Supabase Realtime/, `${lg} §2 : le canal du suivi en direct n'est pas nommé`);
      // Les copies de secours des parcours (`trail_routes:<compte>`) : effacées à la SUPPRESSION, gardées à la déconnexion.
      const local = (secs[1].list ?? []).find((x) => /(ce navigateur|this browser|diesem Browser|este navegador|neste navegador)/.test(x) && /(Parcours|Routes|Strecken|Recorridos|Percursos)/.test(x)) ?? "";
      assert.ok(local, `${lg} §2 : les parcours gardés dans le navigateur ne sont pas déclarés`);
      assert.match(local, /(effacée à la suppression du compte, pas à la déconnexion|erased when you delete your account, not when you log out|bei der Kontolöschung gelöscht, nicht beim Abmelden|Se borra al suprimir la cuenta, no al cerrar sesión|apagada ao eliminares a conta, não ao terminares a sessão)/, `${lg} §2 : le sort des parcours du navigateur (suppression / déconnexion) n'est pas dit`);
      assert.match(s5, /"Supabase — [^"]*Realtime/, `${lg} §5 : Supabase n'est pas déclaré comme relais du suivi en direct`);
      const resend = (s5.match(/"Resend — [^"]*"/) ?? [""])[0];
      assert.ok(/\b30\b/.test(resend) && /resend\.com\/docs/.test(resend), `${lg} §5 : la durée chez Resend n'est pas dite avec sa source`);
      assert.match(s7, /(Nous demandons aussi à RevenueCat d'effacer|We also ask RevenueCat to erase|Wir bitten außerdem RevenueCat|También pedimos a RevenueCat|Pedimos também à RevenueCat)/, `${lg} §7 : la suppression chez RevenueCat n'est pas dite comme NOTRE demande`);
      assert.match(s7, /RevenueCat[^.]*(à la main|by hand|von Hand|a mano|à mão)/, `${lg} §7 : l'échec de la demande RevenueCat n'est pas dit`);
      assert.ok(!/(La suppression demande aussi à RevenueCat|Deletion also asks RevenueCat|Die Löschung fordert auch RevenueCat|La supresión también pide a RevenueCat|A eliminação pede também à RevenueCat)/.test(s7), `${lg} §7 : la politique affirme que la suppression envoie la demande`);
    }
  });

  // ── 3. SUPPRESSION DU COMPTE CHEZ REVENUECAT ──────────────────────────────────
  await test("RevenueCat : DELETE /v1/subscribers/<id> avec la clé SECRÈTE ; 404 = rien à effacer ; sans clé, aucun appel", async () => {
    const appels: { url: string; init: RequestInit }[] = [];
    const faux = (statut: number) => (async (url: string | URL | Request, init?: RequestInit) => {
      appels.push({ url: String(url), init: init ?? {} });
      return new Response(statut === 200 ? '{"deleted":true}' : "{}", { status: statut });
    }) as typeof fetch;
    assert.deepEqual(await supprimerClientRevenueCat("abc-123", { cle: "sk_test", fetcher: faux(200) }), { ok: true, statut: 200 });
    assert.equal(appels[0].url, "https://api.revenuecat.com/v1/subscribers/abc-123");
    assert.equal(appels[0].init.method, "DELETE");
    assert.equal((appels[0].init.headers as Record<string, string>).Authorization, "Bearer sk_test");
    assert.deepEqual(await supprimerClientRevenueCat("abc-123", { cle: "sk_test", fetcher: faux(404) }), { ok: true, statut: 404 });
    assert.deepEqual(await supprimerClientRevenueCat("abc-123", { cle: "sk_test", fetcher: faux(500) }), { ok: false, raison: "refus", statut: 500 });
    const avant = appels.length;
    assert.deepEqual(await supprimerClientRevenueCat("abc-123", { cle: "", fetcher: faux(200) }), { ok: false, raison: "cle_absente" });
    assert.equal(appels.length, avant, "un appel est parti sans clé");
    const panne = (async () => { throw new TypeError("fetch failed"); }) as unknown as typeof fetch;
    assert.deepEqual(await supprimerClientRevenueCat("x", { cle: "k", fetcher: panne }), { ok: false, raison: "reseau", cause: "TypeError" });
    // La clé ne vit que sur le serveur.
    assert.ok(!/NEXT_PUBLIC_REVENUECAT_SECRET/.test(readFileSync("src/lib/natif/revenuecatServeur.ts", "utf8")));
  });

  await test("suppression du compte : RevenueCat APRÈS le profil, avant le compte de connexion, sans jamais arrêter la suppression", () => {
    const route = code("src/app/api/account/delete/route.ts");
    const iProfil = route.indexOf('from("profiles").delete().eq("id", user.id)');
    const iRc = route.indexOf("await supprimerClientRevenueCat(user.id)");
    const iAuth = route.indexOf("admin.auth.admin.deleteUser(user.id)");
    assert.ok(iProfil > 0 && iRc > iProfil && iAuth > iRc, "ordre : profil → RevenueCat → compte de connexion");
    const bloc = route.slice(iRc, iAuth);
    assert.ok(!/return\s+echec|return\s+NextResponse/.test(bloc), "un échec RevenueCat arrête la suppression");
    // Clé absente comme refus : UNE ligne par compte, l'identifiant dans le MESSAGE (seul repère que
    // RevenueCat connaît) et `user_id` vide (une clé étrangère en cascade l'effacerait avec le compte).
    assert.ok(!/journaliserEchecUneFois\(/.test(bloc), "clé absente : une seule ligne par jour, les comptes à finir à la main sont perdus");
    const siEchec = bloc.slice(bloc.indexOf("if (!rc.ok)"), bloc.indexOf("const secondePasseVisites"));
    const appel = siEchec.split("journaliserEchec(admin, {").slice(1).map((x) => x.slice(0, x.indexOf("});")));
    assert.equal(appel.length, 1, "un chemin d'échec RevenueCat n'est pas journalisé");
    assert.match(appel[0], /userId: null/, "l'identifiant est mis dans user_id, effacé avec le compte si la clé cascade");
    assert.match(appel[0], /message: `Client RevenueCat \$\{user\.id\} /, "le message ne dit pas quel client effacer à la main");
    assert.match(bloc, /if \(!rc\.ok\) \{\s*const cause = rc\.raison === "cle_absente"/, "un échec RevenueCat (clé absente comprise) n'est pas journalisé");
    assert.ok(!/(email|full_name|pseudonyme)/.test(appel[0]), "une donnée personnelle part au journal");
  });

  await test("page « Supprimer ton compte » : RevenueCat effacé à la demande, Resend gardé 30 jours (jamais promis effacé)", () => {
    for (const lg of LANGUES) {
      const s4 = JSON.stringify(SUPPRESSION_COMPTE[lg].sections[3]);
      assert.match(s4, /RevenueCat[^"]*(nous lui demandons d'effacer ta fiche|we ask it to erase your customer record|Wir bitten ihn, deinen Kundeneintrag zu löschen|le pedimos eliminar tu ficha|pedimos-lhe que apague a tua ficha)/, `${lg} : la demande d'effacement RevenueCat n'est pas dite comme NOTRE demande`);
      // Vrai même sans clé ni réponse : la page ne dit pas que RevenueCat « reçoit » la demande.
      assert.match(s4, /(à la main|by hand|von Hand|a mano|à mão)/, `${lg} : l'échec de la demande n'est pas dit`);
      assert.ok(!/(reçoit à la suppression|receives a request|erhält bei der Kontolöschung|recibe al borrar|recebe ao apagares)/.test(s4), `${lg} : la page affirme que RevenueCat reçoit la demande`);
      const resend = (SUPPRESSION_COMPTE[lg].sections[3].list ?? []).find((x) => /Resend/.test(x)) ?? "";
      assert.match(resend, /\b30\b/, `${lg} : la durée chez Resend n'est pas dite`);
      const s3 = JSON.stringify(SUPPRESSION_COMPTE[lg].sections[2]);
      assert.ok(!/Resend/.test(s3), `${lg} : la page promet d'effacer chez Resend`);
    }
  });

  // ── 4. SUIVI EN DIRECT ────────────────────────────────────────────────────────
  await test("identifiant de partage : 22 signes, sans biais (octets ≥ 252 rejetés), jamais sans générateur sûr", () => {
    assert.ok(LONGUEUR_PARTAGE >= 16);
    const id = idPartage();
    assert.ok(id && new RegExp(`^[${ALPHABET_PARTAGE}]{${LONGUEUR_PARTAGE}}$`).test(id), String(id));
    assert.equal(idPartage(null), null, "repli non sûr");
    // Un générateur qui ne rend que des octets 248 à 255 : 248-251 donnent « 6 » à « 9 » ; sans rejet,
    // 252-255 donneraient « a » à « d » (le biais du modulo : ces quatre signes sortiraient plus souvent).
    let n = 0;
    const haut = { getRandomValues: <T extends ArrayBufferView | null>(b: T) => { const u = b as unknown as Uint8Array; for (let i = 0; i < u.length; i++) u[i] = 248 + (n++ % 8); return b; } } as unknown as Crypto;
    for (let i = 0; i < 50; i++) assert.match(idPartage(haut) ?? "", /^[6-9]{22}$/, "un octet ≥ 252 a produit un signe (biais du modulo)");
    // Que des octets rejetés : pas de lien, plutôt qu'un lien court.
    const rejet = { getRandomValues: <T extends ArrayBufferView | null>(b: T) => { (b as unknown as Uint8Array).fill(255); return b; } } as unknown as Crypto;
    assert.equal(idPartage(rejet), null);
  });

  await test("le spectateur ne reçoit que le tracé PARCOURU, sans les 200 premiers mètres (le départ)", () => {
    // Départ, puis ~110 m, ~220 m et ~330 m plus au nord (1e-3 ° de latitude ≈ 111 m).
    const pts = [0, 1, 2, 3].map((k) => ({ lat: 45 + k * 1e-3, lng: 3 }));
    assert.deepEqual(traceADiffuser(pts), [[3, 45.002], [3, 45.003]]);
    assert.deepEqual(traceADiffuser([]), []);
    const tb = code("src/components/trail/TrailBuilder.tsx");
    const req = tb.slice(tb.indexOf('{ event: "req" }'), tb.indexOf('{ event: "req" }') + 300);
    assert.match(req, /traceADiffuser\(parcourusRef\.current\)/, "la réponse à `req` n'est plus le tracé parcouru");
    assert.ok(!/allPointsRef/.test(req), "la réponse à `req` renvoie de nouveau le parcours prévu");
    // « Enregistrer » répond aussi à `req`, avec le même filtre ; sans identifiant sûr, il le DIT.
    const gr = code("src/components/ghost-runner/GhostRunner.tsx");
    assert.match(gr, /event: "req" \}[\s\S]{0,200}traceADiffuser\(trackRef\.current/, "« Enregistrer » ne renvoie pas le tracé parcouru filtré");
    assert.match(gr, /if \(!idp\) toast\.error\(d\["veille\.partageImpossible"\]\)/, "partage impossible tu");
    // Le spectateur REMPLACE le tracé reçu (un 2e spectateur le fait renvoyer à tous) au lieu de l'empiler.
    const lv = code("src/components/parcours/LiveViewer.tsx");
    assert.ok(!/\.unshift\(/.test(lv), "le tracé reçu s'empile de nouveau (segment parasite)");
    assert.match(lv, /deja = coords/, "le tracé reçu ne remplace plus l'ancien");
    // Code et politique disent la même chose : le masque des 200 m ne vaut QUE pour le renvoi à un spectateur
    // qui arrive ; qui suit dès le départ voit la position dès le départ (commentaire lu brut, à dessein).
    const lvBrut = readFileSync("src/components/parcours/LiveViewer.tsx", "utf8");
    assert.match(lvBrut, /CE MASQUE NE VAUT QUE POUR CE RENVOI[\s\S]{0,300}suit DÈS LE DÉPART[\s\S]{0,200}voit donc la position en direct dès le départ/, "le commentaire de LiveViewer contredit la politique (suivi dès le départ)");
    assert.match(JSON.stringify(LEGAL.fr.privacy.sections[1]), /une personne qui suit dès le départ voit ta position en direct dès le départ/, "la politique ne dit plus ce que voit qui suit dès le départ");
    // Au-delà de 5 000 points, le départ (masqué) reste le premier point.
    assert.ok(!/pts\.shift\(\)/.test(code("src/components/trail/TrailBuilder.tsx")), "le départ peut sortir du tracé, et son masque avec");
  });

  await test("à l'arrêt du partage, le canal est RETIRÉ (removeChannel), sur la Carte, dans « Enregistrer » et chez le spectateur", () => {
    for (const f of ["src/components/trail/TrailBuilder.tsx", "src/components/ghost-runner/GhostRunner.tsx", "src/components/parcours/LiveViewer.tsx"]) {
      const src = code(f);
      assert.match(src, /fermerCanal\(/, `${f} : canal non retiré`);
      assert.ok(!/(chan|canal|channel|partageCanalRef\.current|shareChanRef\.current)\??\.unsubscribe\(\)/.test(src), `${f} : un simple unsubscribe() est revenu`);
    }
    assert.match(code("src/lib/courses/canalPartage.ts"), /client\.removeChannel\(/);
    assert.match(code("src/components/trail/TrailBuilder.tsx"), /const sid = idPartage\(\);\s*if \(!sid\)/, "un lien sans identifiant sûr part quand même");
  });

  // ── 5. PARCOURS LOCAUX PAR COMPTE ─────────────────────────────────────────────
  await test("parcours locaux : rangés par compte, l'ancienne clé commune supprimée sans être lue, effacés avec le compte", () => {
    const m = new Map<string, string>();
    const lus: string[] = [];
    const st = { getItem: (k: string) => (lus.push(k), m.get(k) ?? null), setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) };
    m.set(ANCIENNE_CLE_PARCOURS, JSON.stringify([{ id: "1", name: "Ancien" }]));
    assert.deepEqual(lireParcoursLocaux("A", st), [], "l'ancienne clé commune est versée dans le compte ouvert");
    assert.equal(m.has(ANCIENNE_CLE_PARCOURS), false, "l'ancienne clé commune reste");
    assert.ok(!lus.includes(ANCIENNE_CLE_PARCOURS), "l'ancienne clé commune est encore lue");
    assert.equal(m.has(cleParcoursLocaux("A")), false, "un compte reçoit des parcours qu'il n'a pas enregistrés");
    assert.deepEqual(lireParcoursLocaux("B", st), [], "un autre compte voit les parcours du premier");
    ecrireParcoursLocaux("A", [{ id: "2" }, { id: "1" }], st);
    assert.deepEqual(lireParcoursLocaux<{ id: string }>("A", st).map((r) => r.id), ["2", "1"]);
    assert.deepEqual(lireParcoursLocaux("B", st), [], "un autre compte voit les parcours du premier");
    effacerParcoursLocaux("A", st);
    assert.equal(m.has(cleParcoursLocaux("A")), false);
    const tb = code("src/components/trail/TrailBuilder.tsx");
    assert.ok(!/"trail_routes"/.test(tb), "TrailBuilder écrit encore la clé commune");
    const dec = code("src/lib/auth/deconnexion.ts");
    assert.match(dec, /if \(!compteDisparu && idCompte\) compteDisparu = await compteDisparuSelonServeur\(sb\.auth\);/, "la déconnexion ne demande plus au serveur si le compte existe");
    assert.match(dec, /if \(compteDisparu\) \{ try \{ effacerParcoursLocaux\(idCompte\)/, "un compte supprimé laisse ses parcours sur l'appareil");
  });

  await test("compte supprimé reconnu : user_not_found en 403 (réponse réelle de GoTrue), jamais sur un doute", async () => {
    const client = (r: unknown) => ({ getUser: async () => r as { error: { code?: string; status?: number } | null } });
    assert.equal(await compteDisparuSelonServeur(client({ error: { code: "user_not_found", status: 403 } })), true, "un 403 user_not_found n'est pas reconnu");
    assert.equal(await compteDisparuSelonServeur(client({ error: { status: 404 } })), true);
    assert.equal(await compteDisparuSelonServeur(client({ error: { code: "bad_jwt", status: 403 } })), false, "un 403 quelconque efface les parcours");
    assert.equal(await compteDisparuSelonServeur(client({ error: { code: "session_expired", status: 401 } })), false);
    assert.equal(await compteDisparuSelonServeur(client({ error: null })), false, "un compte vivant perd ses parcours");
    assert.equal(await compteDisparuSelonServeur({ getUser: async () => { throw new Error("hors ligne"); } }), false, "hors ligne, on détruit sur un doute");
  });

  await test("Réglages : la suppression du compte déconnecte en le disant, sur ses DEUX sorties réussies", () => {
    const r = code("src/components/settings/SettingsView.tsx");
    const corps = r.slice(r.indexOf("const deleteAccount = async"), r.indexOf("return (", r.indexOf("const deleteAccount = async")));
    const bloc = corps.slice(corps.indexOf("if (j.ok || j.donneesEffacees) {"), corps.indexOf("else {"));
    assert.ok(bloc.length > 0, "la sortie « compte supprimé » des Réglages a changé de forme");
    assert.match(bloc, /if \(!j\.ok\) toast\.error\(lt\("donneesEffacees"\)[^;]*\);\s*await deconnexion\(\{ compteSupprime: true \}\);\s*(?:if \(j\.\w+AVerifier\) toast\.warning\([^;]*\);\s*)*router\.push\(j\.ok \? "\/login\?compte=supprime" : "\/login"\); \}/, "une sortie de la suppression (ok ou données effacées) ne dit pas que le compte est supprimé");
    assert.equal((bloc.match(/deconnexion\(/g) || []).length, 1);
  });

  await test("heure de départ (tâche de nuit) : la course objectif ne part chez Gemini qu'avec l'accord IA du coureur", () => {
    const r = code("src/app/api/cron/heure-depart/route.ts");
    const garde = r.indexOf("if (!(await accordIADuCompte(sb, l.user_id))) {");
    assert.ok(garde > 0, "la tâche n'interroge plus l'accord IA du coureur");
    assert.match(r.slice(garde, garde + 200), /continue; \}/, "sans accord, la tâche ne passe plus au coureur suivant");
    const appel = r.indexOf("generateContent(");
    assert.ok(appel > garde, "Gemini est appelé AVANT la lecture de l'accord IA");
  });

  // ── 6. ROUTES ADMIN → GEMINI ──────────────────────────────────────────────────
  await test("routes admin : ni prénom ni nom libre d'activité dans les invites Gemini", () => {
    for (const f of ["coach-analyze", "generate-plan", "analyze-session"]) {
      const src = code(`src/app/api/admin/${f}/route.ts`);
      assert.ok(!/full_name/.test(src), `${f} : le nom du profil est encore lu`);
      assert.ok(!/\ba\.name\b|\bx\.title\b|name: prenom|\bprenom\b/.test(src), `${f} : un nom part encore à l'IA`);
    }
    assert.ok(!/select\("title,/.test(code("src/app/api/admin/coach-analyze/route.ts")), "coach-analyze lit encore le titre des séances");
    // Le contexte du coach (`buildAthleteContext`) porte le prénom sur sa ligne de profil : retiré avant l'envoi.
    assert.equal(contexteSansPrenom("PROFIL\n- Camille · 34 ans · femme · 60 kg\n- ANCIENNETÉ : 3 ans"), "PROFIL\n- l'athlète · 34 ans · femme · 60 kg\n- ANCIENNETÉ : 3 ans");
    assert.equal(contexteSansPrenom("- Athlète · ? ans · sexe ?"), "- l'athlète · ? ans · sexe ?");
    assert.match(readFileSync("src/lib/ai/coachContext.ts", "utf8"), /^- \$\{prenomSeul\} · \$\{p\?\.age \?\? "\?"\} ans · /m, "la ligne de profil du contexte a changé de forme : relire contexteSansPrenom");
    for (const f of ["generate-plan", "analyze-session"]) {
      const src = code(`src/app/api/admin/${f}/route.ts`);
      assert.ok(!/\$\{ctx\.text\}/.test(src), `${f} : le contexte part avec le prénom`);
      assert.match(src, /contexteSansPrenom\(ctx\.text\)/, `${f} : contexte non nettoyé`);
    }
  });

  // ── 7. ÉNUMÉRATION DES COMPTES ────────────────────────────────────────────────
  await test("inscription : plus de question « a-t-elle un compte ? » avant l'envoi ; la connexion la pose après un échec", () => {
    const signup = code("src/app/(auth)/signup/page.tsx");
    assert.ok(!/\/api\/auth\/statut/.test(signup), "l'inscription interroge /api/auth/statut");
    assert.ok(!/onBlur=\{verifierAdresse\}/.test(signup));
    assert.match(signup, /j\?\.error === "compte_existant"/, "l'inscription ne dit plus « compte existant » après l'envoi");
    const login = code("src/app/(auth)/login/page.tsx");
    const diag = login.slice(login.indexOf("async function diagnostiquer"), login.indexOf("async function handleSubmit"));
    assert.match(diag, /fetch\("\/api\/auth\/statut"/, "la connexion ne cherche plus la cause d'un échec");
    // La question « cette adresse est-elle inscrite ? » exige un CAPTCHA vérifié côté serveur, AVANT toute recherche.
    const route = code("src/app/api/auth/statut/route.ts");
    const iCaptcha = route.indexOf('await controlerCaptcha(captcha, ipDe(req), "/api/auth/statut")) === "refuse"');
    const iRecherche = route.indexOf("await statutCompte(");
    assert.ok(iCaptcha > 0 && iRecherche > iCaptcha, "/api/auth/statut répond sans CAPTCHA vérifié côté serveur");
    assert.match(route.slice(iCaptcha, iRecherche), /return NextResponse\.json\(\{ error: "captcha_refuse" \}, \{ status: 400 \}\);/, "un CAPTCHA refusé laisse la recherche se faire");
    assert.match(diag, /const jeton = CLE_TURNSTILE \? await jetonPourEnvoi\(widget, null, C\) : null;/, "la connexion n'obtient pas de jeton neuf pour la question");
    assert.match(diag, /if \(CLE_TURNSTILE && !jeton\) return \{ cas: "message"/, "sans jeton, la connexion pose la question quand même");
    assert.match(diag, /body: JSON\.stringify\(\{ email, \.\.\.\(jeton \? \{ captcha: jeton \} : \{\}\) \}\)/, "la connexion n'envoie pas le jeton");
  });

  console.log(`\n${passed} test(s) passé(s), ${fails.length} échec(s)`);
  if (fails.length) { for (const f of fails) console.log(`  ✗ ${f}`); process.exit(1); }
}
void main();
