/**
 * LA LÉGALITÉ, FIGÉE (01/10/2026).
 *
 * Cyprien : « je vais vendre mon application, donc reste dans la légalité ». Un audit de
 * reprise regarde d'abord ce que l'application fait chez les AUTRES et ce qu'elle dit faire :
 *   - les robots s'identifient (PacevoBot → pacevo.fr/robot) : quatre scripts du comparateur
 *     se présentaient comme Chrome, trois routes serveur aussi ;
 *   - un site peut refuser : robots.txt respecté, liste d'opposition lue par chaque robot ;
 *   - la politique de confidentialité décrit ce qui est VRAIMENT collecté (la messagerie, le
 *     contact d'urgence — données d'un tiers —, la mesure d'audience n'y figuraient pas) ;
 *   - le refus de la mesure d'audience promis par la politique existe dans le code.
 */
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { UA_PACEVOBOT, PAGE_ROBOT, SITES_EXCLUS, siteExclu } from "../src/lib/races/robot";
import { lienSortantPropre, lienClassementPropre } from "../src/lib/races/lienPropre";
import { lignesSasDepart } from "../src/lib/races/sasdepartReleve";
import { lignesDT } from "../src/lib/races/datatourisme";
import { sansLienInterdit } from "../src/lib/races/lienPropre";
import { reunirEditions } from "../src/lib/races/reunionEditions";
import { oublierNonSuivies, urlsSignalees } from "../src/lib/races/liens";
import { fetchSansOpposition, lirePoliment, RedirectionRefusee } from "../src/lib/races/lecturePolie";
import { pageOfficielle } from "../src/lib/races/veille";
import { robotsAutorise } from "../src/lib/races/resultatsSite";
import { lectureAutorisee } from "../scripts/acces-poli";
import { TEXTES_ROBOT, ROBOTS_TXT_REFUS } from "../src/app/robot/textes";
import { RETENTION, AGE_MAX_JOURS } from "../src/lib/sauvegarde/privee";
import { LEGAL } from "../src/app/legalI18n";
import { EDITEUR } from "../src/lib/brand/editeur";
import { refusMesure } from "../src/lib/visites/empreinte";
import { cheminPiece, cheminValide, urlPiece, cheminDeUrl, nettoyerPieces, peutOuvrir } from "../src/lib/messages/piecesJointes";

let ok = 0, ko = 0;
async function t(nom: string, f: () => void | Promise<void>) {
  try { await f(); ok++; } catch (e) { ko++; console.error(`✗ ${nom}\n  ${(e as Error).message}`); }
}
const lire = (f: string) => readFileSync(f, "utf8");
// Le CODE seul : blocs /* */, lignes // et fins de ligne // (jamais « :// » d'une adresse).
const code = (f: string) => lire(f).replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
function fichiers(dossier: string): string[] {
  return readdirSync(dossier).flatMap((n) => {
    const p = join(dossier, n);
    return statSync(p).isDirectory() ? fichiers(p) : /\.(ts|tsx|mjs|js)$/.test(n) ? [p] : [];
  });
}
const CODE = [...fichiers("src"), ...fichiers("scripts")];
const LANGUES = ["fr", "en", "de", "es", "pt"] as const;

(async () => {
  // ── 1. UNE IDENTITÉ DÉCLARÉE, JAMAIS UN DÉGUISEMENT ──────────────────────────
  await t("l'identité de PacevoBot renvoie à une page qui existe", () => {
    assert.match(UA_PACEVOBOT, /PacevoBot\/\d/);
    assert.ok(UA_PACEVOBOT.includes(PAGE_ROBOT));
    assert.equal(new URL(PAGE_ROBOT).pathname, "/robot");
    assert.ok(existsSync("src/app/robot/page.tsx"), "la page /robot a disparu : l'identité du robot renvoie à un 404");
  });

  await t("aucun code ne se fait passer pour un navigateur ni ne garde une ancienne identité", () => {
    const fautifs = CODE.filter((f) => /Chrome\/\d|AppleWebKit\/|Firefox\/\d|Safari\/\d|RunningTrailEmpire\/|PacevoNewsletter|running-empire\.fr/.test(lire(f)));
    assert.deepEqual(fautifs, []);
  });

  await t("chaque fichier qui choisit un User-Agent prend celui de PacevoBot (seule exception : l'API GitHub, notre propre compte)", () => {
    const EXCEPTIONS = ["src/lib/cron/github.ts"];
    const fautifs = CODE.filter((f) => /["']User-Agent["']/.test(lire(f)) && !EXCEPTIONS.includes(f))
      .filter((f) => {
        const s = lire(f);
        return !/import\s*\{[^}]*\bUA_PACEVOBOT\b[^}]*\}\s*from\s*["'][^"']*robot["']/.test(s) || /["']User-Agent["']\s*:\s*["'`]/.test(s);
      });
    assert.deepEqual(fautifs, []);
    for (const e of EXCEPTIONS) assert.match(lire(e), /api\.github\.com/, `${e} ne parle plus à GitHub : l'exception n'a plus lieu d'être`);
  });

  await t("les quatre collecteurs du comparateur passent tous par l'accès poli, jamais par fetch nu", () => {
    for (const f of ["scripts/collecte-irun.ts", "scripts/collecte-rw.ts", "scripts/collecte-runrepeat.ts", "scripts/decouverte-irun.ts"]) {
      const s = lire(f);
      assert.match(s, /lirePoliment\(/, f);
      assert.doesNotMatch(s, /(^|[^\w.])fetch\(/m, `${f} appelle fetch directement : robots.txt et l'opposition sont contournés`);
    }
  });

  // ── 2. LE DROIT DE DIRE NON ─────────────────────────────────────────────────
  await t("siteExclu : un domaine couvre ses sous-domaines ; une adresse illisible est exclue par prudence", () => {
    const liste = ["exemple.fr", "https://autre-course.com"];
    assert.equal(siteExclu("https://www.exemple.fr/resultats", liste), true);
    assert.equal(siteExclu("https://inscriptions.exemple.fr/", liste), true);
    assert.equal(siteExclu("https://autre-course.com/2026", liste), true);
    assert.equal(siteExclu("https://exemple-trail.fr/", liste), false);
    assert.equal(siteExclu("https://www.letraildubuis.fr/", []), false);
    assert.equal(siteExclu("pas une adresse", []), true);
  });

  await t("un site sur la liste d'opposition n'a plus de page officielle pour la veille", () => {
    const course = { site_officiel: "https://www.letraildubuis.fr/", registration_url: null };
    assert.equal(pageOfficielle(course), "https://www.letraildubuis.fr/");
    (SITES_EXCLUS as string[]).push("letraildubuis.fr");
    try { assert.equal(pageOfficielle(course), null); }
    finally { (SITES_EXCLUS as string[]).pop(); }
  });

  await t("les deux lignes données aux organisateurs arrêtent VRAIMENT PacevoBot", () => {
    assert.equal(robotsAutorise(ROBOTS_TXT_REFUS, "/"), false);
    assert.equal(robotsAutorise(ROBOTS_TXT_REFUS, "/resultats-2026.pdf"), false);
    assert.equal(robotsAutorise("User-agent: *\nDisallow: /prive", "/public"), true);
  });

  await t("l'accès poli : opposition, puis robots.txt ; un robots.txt illisible interdit ; l'identité est imposée", async () => {
    const vrai = globalThis.fetch;
    const appels: { url: string; ua: string | null }[] = [];
    globalThis.fetch = (async (entree: RequestInfo | URL, init?: RequestInit) => {
      const url = String(entree);
      appels.push({ url, ua: new Headers(init?.headers).get("user-agent") });
      if (url === "https://a-robots.fr/robots.txt") return new Response("User-agent: *\nDisallow: /prive", { status: 200 });
      if (url === "https://sans-robots.fr/robots.txt") return new Response("", { status: 404 });
      if (url === "https://en-panne.fr/robots.txt") return new Response("", { status: 503 });
      return new Response("<html></html>", { status: 200 });
    }) as typeof fetch;
    try {
      assert.equal(await lectureAutorisee("https://a-robots.fr/prive/page"), false);
      assert.equal(await lectureAutorisee("https://a-robots.fr/course"), true);
      assert.equal(await lectureAutorisee("https://sans-robots.fr/course"), true);
      assert.equal(await lectureAutorisee("https://en-panne.fr/course"), false);
      (SITES_EXCLUS as string[]).push("sans-robots.fr");
      try {
        const avant = appels.length;
        assert.equal(await lirePoliment("https://sans-robots.fr/course"), null);
        assert.equal(appels.length, avant, "un site opposé a quand même été contacté");
      } finally { (SITES_EXCLUS as string[]).pop(); }
      assert.equal(await lirePoliment("https://a-robots.fr/prive/page"), null);
      const r = await lirePoliment("https://a-robots.fr/course", { headers: { "User-Agent": "Mozilla/5.0 Chrome/124" } });
      assert.ok(r);
      const dernier = appels.at(-1)!;
      assert.equal(dernier.url, "https://a-robots.fr/course");
      assert.equal(dernier.ua, UA_PACEVOBOT, "l'appelant a pu imposer une autre identité");
      assert.ok(appels.filter((a) => a.url.endsWith("/robots.txt")).every((a) => a.ua === UA_PACEVOBOT));
    } finally { globalThis.fetch = vrai; }
  });

  // ── 3. LA PAGE /robot DIT LA MÊME CHOSE DANS LES CINQ LANGUES ───────────────
  await t("/robot : cinq langues complètes, les lignes robots.txt, l'adresse de contact et l'identité affichées", () => {
    for (const l of LANGUES) {
      const x = TEXTES_ROBOT[l];
      assert.ok(x, l);
      for (const [k, v] of Object.entries(x)) assert.ok(Array.isArray(v) ? v.length === 4 && v.every((s) => s.trim()) : String(v).trim(), `${l}.${k}`);
      assert.match(x.quoi.join(" "), /robots\.txt/, l);
    }
    const page = lire("src/app/robot/page.tsx");
    assert.match(page, /\{ROBOTS_TXT_REFUS\}/);
    assert.match(page, /EDITEUR\.email/);
    assert.match(page, /\{UA_PACEVOBOT\}/);
    assert.match(lire("src/app/sitemap.ts"), /path: "\/robot"/);
  });

  // ── 4. LA POLITIQUE DE CONFIDENTIALITÉ DÉCRIT CE QUI EST COLLECTÉ ───────────
  await t("la politique nomme messagerie, contact d'urgence, audience, Resend, Microsoft et les fonds de carte — dans les cinq langues", () => {
    const URGENCE: Record<string, RegExp> = { fr: /Contact d'urgence/, en: /Emergency contact/, de: /Notfallkontakt/, es: /Contacto de emergencia/, pt: /Contacto de emergência/ };
    const MESSAGES: Record<string, RegExp> = { fr: /Messagerie/, en: /Messaging/, de: /Nachrichten/, es: /Mensajería/, pt: /Mensagens/ };
    // Section par section : un mot présent ailleurs (les finalités nomment aussi le contact
    // d'urgence) ne doit pas suffire à combler un trou dans la liste des données collectées.
    for (const l of LANGUES) {
      const p = LEGAL[l].privacy;
      const sec = (n: number) => {
        const s = p.sections.find((x) => x.title.startsWith(`${n}. `));
        assert.ok(s, `${l} : section ${n} introuvable`);
        return [...(s.paras ?? []), ...(s.list ?? [])].join("\n");
      };
      for (const re of [URGENCE[l], MESSAGES[l], /IP/]) assert.match(sec(2), re, `${l} §2 (données) : ${re}`);
      for (const re of [URGENCE[l], MESSAGES[l]]) assert.match(sec(3), re, `${l} §3 (finalités) : ${re}`);
      for (const re of [/Do Not Track/, /Global Privacy Control/]) assert.match(sec(4), re, `${l} §4 (bases légales) : ${re}`);
      for (const re of [/Resend/, /Microsoft/, /OVHcloud/, /MapTiler/]) assert.match(sec(5), re, `${l} §5 (destinataires) : ${re}`);
      assert.match(sec(6), /Resend, Microsoft/, `${l} §6 : transferts hors UE incomplets`);
      assert.match(sec(7), /13/, `${l} §7 : durée de conservation de l'audience absente`);
    }
    // La date suit le DERNIER changement du texte : 01/10/2026 (ce bloc), puis 08/11/2026
    // (Have I Been Pwned nommé, sécurité des mots de passe), puis 09/11/2026 (Pacevo réservé aux
    // majeurs, kiné IA retiré), puis 27/11/2026 (l'agenda du coureur nommé parmi les
    // destinataires : abonnement de calendrier), puis 30/11/2026 (bases légales : accord santé
    // donné par une case distincte, envoi à Gemini, chemin du retrait). Le même jour : ce que l'IA rédige, le plan calculé sans IA, Anthropic retiré.
    // Puis 03/12/2026 : l'appli des stores (RevenueCat ; Apple seul pour l'achat et les notifications, Google absent tant qu'aucun code ne lui envoie rien ; achats parmi les données, formule seule gardée). Texte modifié → date avancée ici.
    // Puis 06/12/2026 : l'envoi à Gemini sort de l'accord santé (accord à part, facultatif) et la politique dit tout ce qu'il reçoit.
    // Puis 16/12/2026 : la dernière position gardée sur l'appareil pour ouvrir la Carte plus vite
    // (arrondie ≈ 1 km, 30 jours, jamais envoyée, effacée à la déconnexion), dans les cinq langues.
    // Puis 22/12/2026 : la mesure d'audience ne concerne plus que le site, pas l'appli mobile (§11).
    // Puis 24/12/2026 : Polar nommé (liaison directe : ce qui est lu, conservé, révoqué).
    // Puis 25/12/2026 : Garmin nommé (liaison directe : reçu, envoyé avec accord à part, jamais à Gemini).
    assert.match(lire("src/app/confidentialite/page.tsx"), /date="01\/01\/2027"/);
    {
      const leg = lire("src/app/legalI18n.ts");
      for (const re of [/Dernière position sur ton appareil[^"]*30 jours[^"]*jamais envoyée[^"]*déconnexion/,
        /Last location on your device[^"]*30 days[^"]*never sent[^"]*log out/,
        /Letzter Standort auf deinem Gerät[^"]*30 Tage[^"]*nie an unsere Server[^"]*Abmelden/,
        /Última ubicación en tu dispositivo[^"]*30 días[^"]*nunca se envía[^"]*cerrar sesión/,
        /Última localização no teu dispositivo[^"]*30 dias[^"]*nunca é enviada[^"]*sessão/])
        assert.match(leg, re, "la politique ne dit plus que la carte garde la dernière position sur l'appareil");
    }
    // Les conditions ont changé le même jour (aucune plateforme nommée), puis le 04/12/2026
    // (achat dans l'appli iPhone : Apple encaisse et rembourse) : leur date suit.
    // Puis le 06/12/2026 : l'IA ne rédige que si le coureur l'a accepté. Puis le 18/12/2026 :
    // garantie légale de conformité détaillée et tribunal compétent (avant le premier client).
    // Puis le 22/12/2026 : article 12, contenus publiés et conduite (règle 1.2 d'Apple).
    // Puis 02/01/2027 : CGU §12, une photo est regardée par l'éditeur avant d'être montrée aux autres.
    assert.match(lire("src/app/terms/page.tsx"), /date="02\/01\/2027"/);
    for (const l of ["fr", "en", "de", "es", "pt"] as const) {
      const sec = (n: number) => { const s = LEGAL[l].privacy.sections.find((x) => x.title.startsWith(`${n}. `)); return [...(s?.paras ?? []), ...(s?.list ?? [])].join("\n"); };
      assert.match(sec(5), /RevenueCat \(/, `${l} §5 : RevenueCat, qui gère les achats de l'appli, n'est pas nommé`);
      // Apple SEUL : aucun code n'envoie quoi que ce soit à Google pour l'appli (ni encaissement,
      // ni notification). Google se nommera avec l'appli Android, quand le code l'appellera.
      assert.match(sec(5), /^Apple — /m, `${l} §5 : Apple (encaissement, notifications) n'est pas nommé`);
      assert.doesNotMatch(sec(5), /^Apple (ou|or|oder|o) Google/m, `${l} §5 : Google nommé pour l'appli alors qu'aucun code ne lui envoie rien`);
      // Le repli sur le début de l'adresse est retiré de la notification : le texte dit « s'il figure dans ton profil ».
      assert.match(sec(5), /(s'il figure dans ton profil|if your profile has one|falls er in deinem Profil steht|si figura en tu perfil|se constar do teu perfil)\)/, `${l} §5 : la notification ne dit plus que le prénom vient du profil`);
      // Visa du Trésorier (03/12/2026) : le module natif appelle RevenueCat depuis le téléphone
      // (adresse IP) et la fiche du store lui déclare la finalité « Statistiques ».
      const rc = sec(5).split("\n").find((x) => x.startsWith("RevenueCat (")) ?? "";
      assert.match(rc, /\bIP\b/, `${l} §5 : RevenueCat reçoit l'adresse IP, la politique le tait`);
      assert.match(rc, /statistiques|statistics|Statistik|estadísticas|estatísticas/, `${l} §5 : finalité « statistiques » de RevenueCat absente (déclarée au store)`);
      // §6 : RevenueCat parmi les sous-traitants ; Apple HORS de la liste (destinataire), dans sa
      // propre phrase en fin de paragraphe, AVEC sa garantie (sa politique cite les clauses
      // contractuelles types) ; copie des garanties sur demande (art. 13-1-f RGPD).
      assert.match(sec(6), /Microsoft, RevenueCat\)\./, `${l} §6 : transferts hors UE sans RevenueCat`);
      assert.doesNotMatch(sec(6), /\([^)]*\bApple\b[^)]*\)/, `${l} §6 : Apple rangé parmi les sous-traitants`);
      assert.match(sec(6), /\. (A )?Apple [^\n]*(clauses contractuelles types|standard contractual clauses|Standardvertragsklauseln|cláusulas contractuales tipo|cláusulas contratuais-tipo)[^\n]*$/m, `${l} §6 : Apple, destinataire hors UE, n'est pas nommé avec sa garantie`);
      // 03/12/2026 (@Trésorier, 2e passe) : la politique d'Apple couvre ce qu'Apple traite pour son compte (les
      // achats) ; la garantie des NOTIFICATIONS n'est pas établie (fiche App Store). La phrase qui cite les
      // clauses types ne parle donc pas des notifications.
      const phraseClauses = sec(6).split(/(?<=\.) /).find((x) => /Apple/.test(x) && /(clauses contractuelles types|standard contractual clauses|Standardvertragsklauseln|cláusulas contractuales tipo|cláusulas contratuais-tipo)/.test(x)) ?? "";
      assert.ok(phraseClauses, `${l} §6 : la phrase des clauses types d'Apple manque`);
      assert.doesNotMatch(phraseClauses, /notification|Benachrichtigung|notificaci|notificaç/i, `${l} §6 : les clauses types d'Apple sont étendues aux notifications`);
      assert.ok(sec(6).includes(EDITEUR.email), `${l} §6 : ne dit pas où obtenir une copie des garanties`);
      const achats = LEGAL[l].privacy.sections.find((x) => x.title.startsWith("2. "))?.list?.find((x) => /^(Achats|Purchases|Käufe|Compras)/.test(x));
      assert.ok(achats, `${l} §2 : les achats de l'appli ne sont pas parmi les données`);
      // Pacevo ne garde que la formule (`subscription_tier`) : ni dates ni identifiant d'achat.
      assert.doesNotMatch(achats!, /dates|identifiant|identifier|Daten|Kennung|fechas|identificador|datas/, `${l} §2 : dates ou identifiant d'achat annoncés, que Pacevo ne garde pas`);
      assert.match(achats!, /RevenueCat/, `${l} §2 : ne dit pas où reste le détail de l'achat`);
    }
    for (const [l, re] of [["fr", /Ton agenda \(Apple/], ["en", /Your calendar \(Apple/], ["de", /Dein Kalender \(Apple/], ["es", /Tu calendario \(Apple/], ["pt", /O teu calendário \(Apple/]] as const) {
      assert.match((LEGAL[l].privacy.sections.find((x) => x.title.startsWith("5. "))?.list ?? []).join("\n"), re, `${l} §5 : l'agenda abonné n'est pas nommé`);
    }
  });

  // ── 5. LE REFUS DE LA MESURE D'AUDIENCE EXISTE ──────────────────────────────
  await t("Do Not Track et Global Privacy Control : la visite n'est pas comptée", () => {
    assert.equal(refusMesure(new Headers({ "sec-gpc": "1" })), true);
    assert.equal(refusMesure(new Headers({ dnt: "1" })), true);
    assert.equal(refusMesure(new Headers({ dnt: "0" })), false);
    assert.equal(refusMesure(new Headers()), false);
    const route = lire("src/app/api/visite/route.ts");
    const refus = route.indexOf("refusMesure(req.headers)");
    assert.ok(refus > 0 && refus < route.indexOf(".insert("), "le refus n'est pas lu avant l'écriture de la visite");
  });

  // ── 7. LES PIÈCES JOINTES NE SONT PLUS PUBLIQUES (art. 32 RGPD) ─────────────
  await t("pièces jointes : chemin sans nom ni date, adresse de l'application, refus des liens étrangers", () => {
    const u = "0b9d2f4e-1c2a-4d5e-8f60-123456789abc", f = "7e1f0a2b-3c4d-4e5f-8a6b-abcdef012345";
    const c = cheminPiece(u, f, "image/jpeg");
    assert.equal(c, `${u}/${f}.jpeg`);
    assert.equal(cheminPiece(u, f, "application/pdf"), `${u}/${f}.pdf`);
    assert.equal(cheminValide(c), true);
    for (const mauvais of [`${u}/../${f}.jpeg`, `${u}/${f}.html`, `${u}/photo-cheville.jpeg`, `autre/${f}.png`, `${u}/${f}.jpeg/x`, ""]) assert.equal(cheminValide(mauvais), false, mauvais);
    const url = urlPiece(c);
    assert.ok(url.startsWith("/api/messages/piece?c="));
    assert.equal(cheminDeUrl(url), c);
    assert.equal(cheminDeUrl(`https://x.supabase.co/storage/v1/object/public/message-attachments/${c}`), null);
    assert.equal(cheminDeUrl(`${url}&c=${encodeURIComponent(`${u}/x.png`)}`), null);
    assert.deepEqual(nettoyerPieces([
      { url, name: "cheville.jpg", type: "image/jpeg" },
      { url: "https://hameconnage.example/facture.pdf", name: "facture.pdf", type: "application/pdf" },
      { url: urlPiece(`${u}/../secret.png`), name: "x" },
    ]), [{ url, name: "cheville.jpg", type: "image/jpeg" }]);
    assert.equal(nettoyerPieces(Array.from({ length: 9 }, () => ({ url, name: "a" }))).length, 5);
    assert.deepEqual(nettoyerPieces("pas un tableau"), []);
  });

  await t("pièces jointes : seuls le déposant, un destinataire et le coach ouvrent le fichier", () => {
    const u = "0b9d2f4e-1c2a-4d5e-8f60-123456789abc", autre = "99999999-1c2a-4d5e-8f60-123456789abc";
    const chemin = cheminPiece(u, "7e1f0a2b-3c4d-4e5f-8a6b-abcdef012345", "image/png");
    assert.equal(peutOuvrir({ chemin, userId: u, estCoach: false, recu: false }), true);
    assert.equal(peutOuvrir({ chemin, userId: autre, estCoach: false, recu: false }), false);
    assert.equal(peutOuvrir({ chemin, userId: autre, estCoach: false, recu: true }), true);
    assert.equal(peutOuvrir({ chemin, userId: autre, estCoach: true, recu: false }), true);
    assert.equal(peutOuvrir({ chemin: "../x.png", userId: autre, estCoach: true, recu: true }), false);
    assert.equal(peutOuvrir({ chemin, userId: "", estCoach: false, recu: false }), false);
    // L'identifiant du lecteur doit OUVRIR le chemin : le retrouver plus loin ne prouve rien.
    assert.equal(peutOuvrir({ chemin: cheminPiece(u, autre, "image/png"), userId: autre, estCoach: false, recu: false }), false);
  });

  await t("pièces jointes : le dépôt vise le seau PRIVÉ vérifié, la lecture contrôle la boîte du lecteur", () => {
    const depot = code("src/app/api/upload/route.ts");
    assert.doesNotMatch(depot, /getPublicUrl|message-attachments/, "le dépôt publie encore une adresse publique");
    assert.match(depot, /storage\.from\(SEAU_PJ\)\.upload\(/);
    assert.ok(depot.indexOf("await seauPrive()") > 0 && depot.indexOf("await seauPrive()") < depot.indexOf(".upload("), "le seau n'est pas vérifié privé avant le dépôt");
    assert.match(depot, /if \(data\.public\) return/);
    const lecture = code("src/app/api/messages/piece/route.ts");
    assert.match(lecture, /\.eq\("user_id", user\.id\)\s*\.contains\("data", \{ attachments: \[\{ url: urlPiece\(chemin\) \}\] \}\)/, "le droit de lecture ne vient plus de la boîte du lecteur");
    assert.match(lecture, /if \(!peutOuvrir\(/);
    assert.ok(lecture.indexOf("if (!peutOuvrir(") < lecture.indexOf(".download("), "le fichier est lu avant le contrôle");
    assert.match(lecture, /"Cache-Control": "private, no-store/);
    assert.doesNotMatch(lecture, /createSignedUrl|getPublicUrl/, "une adresse de stockage réutilisable sortirait vers le navigateur");
    assert.match(depot, /return NextResponse\.json\(\{ ok: true, url: urlPiece\(path\),/, "le dépôt ne rend plus l'adresse de l'application");
    // Le SITE qui filtre, pas l'import : une liste copiée telle quelle passerait sinon.
    const msg = code("src/app/api/messages/route.ts");
    assert.match(msg, /const cleanAtt = nettoyerPieces;/);
    assert.match(msg, /const atts = cleanAtt\(b\.attachments\);/);
    assert.match(code("src/app/api/admin/reply-message/route.ts"), /const atts = nettoyerPieces\(attachments\);/);
    assert.match(lire("src/app/api/messages/route.ts"), /url: `\$\{APP_URL\}\$\{a\.url\}`/, "le lien de l'e-mail au coach n'est plus absolu");
  });

  // ── 8. FINISHERS ET JOGGING-PLUS : EN PAUSE TANT QU'ILS N'ONT PAS DIT OUI ───────
  await t("jogging-plus.com, running.life et finishers.com sont sur la liste d'opposition (CGU du 27/10/2026)", () => {
    assert.ok(SITES_EXCLUS.includes("jogging-plus.com"), "jogging-plus n'est plus sur la liste d'opposition");
    assert.equal(siteExclu("https://www.jogging-plus.com/calendrier/x"), true);
    assert.equal(siteExclu("https://running.life/fr/evenement/x"), true);
    // 29/11/2026 : les CGU de finishers du 27/10/2026 interdisent, sauf accord écrit préalable,
    // les robots et la constitution d'un calendrier (art. 13.2 à 13.4). La décision du 03/10
    // portait sur l'ancienne version. Ne retirer la ligne qu'avec un accord ÉCRIT, daté ici.
    assert.equal(siteExclu("https://www.finishers.com/course/x"), true);
    assert.match(lire("src/lib/races/robot.ts"), /REMIS ICI : les CGU de finishers ont changé le 27\/10\/2026/);
  });

  await t("si finishers revient sur la liste, la collecte du mardi s'arrête sans requête ni casse", () => {
    const slugs = code("scripts/finishers-slugs.ts");
    const garde = slugs.indexOf('if (siteExclu("https://www.finishers.com")) {');
    assert.ok(garde > 0 && garde < slugs.indexOf("await fetch("), "le plan du site est demandé avant le contrôle d'opposition");
    assert.match(slugs.slice(garde, garde + 400), /return;/, "l'opposition doit arrêter proprement (code 0), pas lever une erreur");
    const collecte = code("scripts/finishers-collecte.ts");
    const g2 = collecte.indexOf('if (siteExclu("https://www.finishers.com")) {');
    assert.ok(g2 > 0 && g2 < collecte.indexOf("await fetch("), "une fiche est lue avant le contrôle d'opposition");
    assert.match(collecte.slice(g2, g2 + 300), /appendFileSync\(sortie, ""\);\s*console\.log\("[^"]*"\);\s*return;/);
    assert.match(code("scripts/finishers-appliquer.ts"), /if \(!fiches\.size\) \{ console\.log\("[^"]*"\); return; \}/, "zéro fiche ne doit RIEN modifier au catalogue");
  });

  await t("le-sportif et jogging-plus refusés : races-types et l'import n'écrivent plus rien (30/11/2026)", () => {
    // Décision de Cyprien du 30/11/2026 : seules les sources légales alimentent le
    // calendrier. `races-types` lisait le-sportif.com deux fois par jour et AJOUTAIT des
    // formats ; `POST /api/races/sync` importait jogging-plus. Les deux s'arrêtent avant
    // toute requête et toute écriture.
    assert.equal(siteExclu("https://www.le-sportif.com/recherche"), true, "le-sportif.com n'est plus sur la liste d'opposition");
    const types = code("src/app/api/cron/races-types/route.ts");
    const g = types.indexOf("if (siteExclu(BASE)) {");
    assert.ok(g > 0, "races-types ne consulte plus la liste d'opposition");
    for (const appel of ["await fetch(", "createAdminClient()", "idEditeur()"]) {
      assert.ok(types.indexOf(appel) > g, `races-types fait ${appel} avant le contrôle d'opposition`);
    }
    assert.match(types.slice(g, g + 200), /return NextResponse\.json\(\{ ok: true/, "l'arrêt doit répondre 200 (pas de tâche rouge chaque jour)");
    const sync = code("src/app/api/races/sync/route.ts");
    const post = sync.indexOf("export async function POST(");
    const g2 = sync.indexOf('if (siteExclu("https://www.jogging-plus.com/")) {', post);
    assert.ok(post > 0 && g2 > post, "l'import jogging-plus ne consulte plus la liste d'opposition");
    const suite = sync.slice(post);
    assert.ok(suite.indexOf("req.json()") > g2 - post, "l'import lit sa demande avant le contrôle d'opposition");
  });

  await t("un site refusé au registre n'est lu par aucun robot (29/12/2026)", async () => {
    for (const u of ["https://www.klikego.com/inscription/x", "https://in.njuko.com/x", "https://www.protiming.fr/x", "https://ats-sport.com/x",
      "https://www.timepulse.fr/x", "https://www.chronopuces.fr/x", "https://yaka-chrono.com/x", "https://fr.milesrepublic.com/x",
      "https://www.i-run.fr/x", "https://raceup.org/x", "https://www.followmysport.com/x", "https://montblanc.utmb.world/x",
      "https://le-sportif.app/x", "https://forms.registration4all.com/x", "https://bases.athle.fr/x", "https://www.ufolep.org/x", "https://www.lequipe.fr/x", "https://www.kourse.fr/x", "https://ok-time.fr/x",
      "https://www.trails-endurance.com/x", "https://www.ahotu.fr/x", "https://runtrail.fr/x", "https://sporkrono-inscriptions.fr/x", "https://pb-organisation.com/x", "https://gotiming.fr/x"]) {
      assert.equal(siteExclu(u), true, `${u} est refusé au registre mais reste lisible par les robots`);
    }
    // Les accords écrits restent lisibles.
    for (const u of ["https://nextrun.fr/events/x", "https://chronometrage.com/events/x", "https://sasdepart.fr/calendrier", "https://www.ikinoa.com/x", "https://www.topchrono.run/x"]) {
      assert.equal(siteExclu(u), false, `${u} a donné son accord et ne serait plus lu`);
    }
    const liens = code("src/app/api/cron/races-liens/route.ts");
    assert.match(liens, /pageOfficielle\(\{ registration_url: u \}\)\) \{ vues\.add\(u\); urls\.push\(u\); \}/, "le contrôle des liens ouvre de nouveau les plateformes");
    assert.match(liens, /await lirePoliment\(url,/, "le contrôle des liens ne respecte plus robots.txt");
    assert.ok(!/await fetch\(/.test(liens), "le contrôle des liens lit une page sans passer par l'accès poli");
  });

  await t("aucune synchro ne remet un lien vers le-sportif.com", () => {
    const interdit = "https://www.le-sportif.com/calendrier/1/x/", permis = "https://www.klikego.com/inscription/x";
    assert.equal(lienSortantPropre(interdit), null);
    assert.equal(lienClassementPropre(interdit), null);
    const sas = (lien: string) => lignesSasDepart("departement-59", { slug: "x", nom: "X", ville: "Lille", date: "2027-05-01", estimee: false, kms: [10], dplus: null, trail: false, lien, chemin: "x" }, "2026-12-29")[0];
    assert.equal(sas(interdit).registration_url, null);
    assert.equal(sas(interdit).inscription_url, null);
    assert.equal(sas(permis).registration_url, permis, "un lien permis a été retiré");
    const dt = (site: string) => lignesDT({ nom: "X", commune: "Lille", departement: { nom: "Nord", region: "Hauts-de-France" }, date: "2027-05-01", kms: [10], site, lat: 50, lon: 3, uri: "u" } as unknown as Parameters<typeof lignesDT>[0], "2026-12-29")[0];
    assert.equal(dt(interdit).registration_url, null);
    assert.equal(dt(interdit).site_officiel, null);
    assert.equal(dt(permis).registration_url, permis);
  });

  await t("une redirection vers un site opposé, ou fermé aux robots, s'arrête avant de l'ouvrir", async () => {
    const vrai = globalThis.fetch; const appels: string[] = [];
    globalThis.fetch = (async (u: string) => {
      const a = String(u); appels.push(a);
      if (a === "https://ferme-aux-robots.fr/robots.txt") return new Response("User-agent: *\nDisallow: /");
      if (a.endsWith("/robots.txt")) return new Response("", { status: 404 });
      if (a === "https://organisateur-a.fr/") return new Response(null, { status: 302, headers: { location: "https://www.le-sportif.com/calendrier/1" } });
      if (a === "https://organisateur-b.fr/") return new Response(null, { status: 302, headers: { location: "https://ferme-aux-robots.fr/x" } });
      if (a === "https://organisateur-c.fr/") return new Response(null, { status: 301, headers: { location: Buffer.from("/résultats", "utf8").toString("latin1") } });
      return new Response("ok");
    }) as typeof fetch;
    try {
      await assert.rejects(fetchSansOpposition("https://organisateur-a.fr/"), RedirectionRefusee);
      assert.equal(await lirePoliment("https://organisateur-a.fr/"), null, "lirePoliment suit une redirection vers un site opposé");
      assert.equal(await lirePoliment("https://organisateur-b.fr/", { redirect: "follow" }), null, "robots.txt ignoré après une redirection");
      assert.ok(!appels.some((a) => a.includes("le-sportif")), "le site opposé a été visité après la redirection");
      assert.ok(!appels.includes("https://ferme-aux-robots.fr/x"), "une page interdite par robots.txt a été ouverte");
      assert.equal((await lirePoliment("https://organisateur-c.fr/"))?.status, 200);
      assert.ok(appels.includes("https://organisateur-c.fr/r%C3%A9sultats"), "l'accent brut d'une redirection est déformé : la page vivante répondrait 404");
    } finally { globalThis.fetch = vrai; }
    for (const f of ["scripts/verifier-liens-courses.ts", "scripts/resultats-sites.ts", "scripts/resultats-editions.ts", "scripts/audit-editions.ts", "scripts/veille-courses.ts", "src/lib/races/veilleCourse.ts"]) {
      assert.match(code(f), /await fetchSansOpposition\(/, `${f} ne passe plus par le suivi contrôlé`);
      // Les seuls `fetch` directs permis lisent robots.txt ou servent au client Supabase.
      const directs = (code(f).match(/(?<![\w.])fetch\([^\n]*/g) ?? []).filter((l) => !/robots\.txt/.test(l) && !/^fetch\(u, \{ \.\.\.o/.test(l));
      assert.deepEqual(directs, [], `${f} lit une page sans contrôle`);
    }
  });

  await t("contrôle des liens : rien ne reste mort à tort, et le passage finit avant la coupure", () => {
    const mort = { code: 404, echecs: 4, at: "2026-12-28" };
    const etat = { curseur: 0, verifiees: 9, at: "", morts: { "https://ats-sport.com/x": mort, "https://www.couvron.fr/x": mort } };
    assert.deepEqual(urlsSignalees(oublierNonSuivies(etat, new Set(["https://www.couvron.fr/x"]))), ["https://www.couvron.fr/x"]);
    const route = code("src/app/api/cron/races-liens/route.ts");
    assert.match(route, /oublierNonSuivies\(appliquerResultats\(etat, resultats\), vues\)/);
    assert.match(route, /if \(Date\.now\(\) - debut > BUDGET_MS\) break;/, "le passage n'a plus de budget de temps");
    assert.match(route, /trancheAVerifier\(urls, etat\.curseur, resultats\.length\)/, "le curseur avance plus loin que ce qui a été lu");
  });

  await t("lesportif.com (sans tiret) est un lien interdit, comme le-sportif.com", () => {
    for (const u of ["http://lesportif.com/", "https://www.lesportif.com/x", "https://www.le-sportif.com/x", "https://le-sportif.app/x"]) assert.equal(sansLienInterdit(u), null, `${u} reviendrait à la prochaine synchro`);
    assert.equal(sansLienInterdit("https://www.monsportif.com/x"), "https://www.monsportif.com/x");
    assert.equal(sansLienInterdit("https://forms.registration4all.com/x"), "https://forms.registration4all.com/x", "un lien d'inscription permis est perdu");
  });

  await t("les flux d'actualités et les classements suivent la liste d'opposition", () => {
    const flux = [...code("src/lib/news/actualites.ts").matchAll(/\{ url: "([^"]+)", source:/g)].map((m) => m[1]);
    assert.ok(flux.length >= 8, "les flux ne sont plus trouvés par ce test");
    assert.deepEqual(flux.filter((u) => siteExclu(u)), [], "un flux d'un site opposé est encore lu");
    assert.match(code("scripts/resultats-editions.ts"), /const editions = reunirEditions\(deA, deB, l\.resultats_editions\);/);
    const le = (annee: number) => ({ annee, url: `https://www.le-sportif.com/resultats/${annee}` });
    const kl = { annee: 2024, url: "https://www.klikego.com/resultats/2024" }, org = { annee: 2025, url: "https://www.letraildubuis.fr/2025" };
    assert.deepEqual(reunirEditions([], [le(2024), org], [kl, le(2023)]), [org, kl], "un lien interdit revient, ou un classement connu est perdu");
    assert.deepEqual(reunirEditions([le(2024)], [], [{ annee: 2022, url: "https://www.letraildubuis.fr/2022" }]), [], "un site qu'on lit toujours garde un lien qu'il ne donne plus");
  });

  await t("047 : la réserve est fermée au public et rien n'est retiré sans copie complète", () => {
    const sql = lire("supabase/migrations/047_races_reserve.sql").replace(/^\s*--.*$/gm, "");
    assert.match(sql, /alter table public\.races_reserve enable row level security;/, "la réserve n'a plus la RLS");
    assert.match(sql, /revoke all on table public\.races_reserve from anon, authenticated;/, "la réserve est lisible par le public");
    assert.ok(!/create policy/i.test(sql), "une politique ouvrirait la réserve");
    assert.match(sql, /create table public\.races_reserve\s*\(like public\.races/, "création non stricte : une ancienne réserve décalerait les colonnes");
    const ins = sql.indexOf("insert into public.races_reserve"), ctl = sql.indexOf("raise exception 'Réserve incomplète"),
      per = sql.indexOf("raise exception 'Périmètre inattendu"), del = sql.indexOf("delete from public.races r");
    assert.ok(ins > 0 && ins < ctl && ctl < del && per > 0 && per < del, "le retrait n'est plus précédé de la copie et de ses deux contrôles");
    const borne = sql.match(/if n_cible < (\d+) or n_cible > (\d+) then\s*raise exception 'Périmètre inattendu/);
    assert.ok(borne && Number(borne[1]) <= 14239 && Number(borne[2]) >= 14239 && Number(borne[2]) - Number(borne[1]) <= 1500,
      "le plafond du périmètre a disparu ou ne borne plus les 14 239 lignes comptées le 30/11/2026");
    assert.match(sql.slice(del), /^delete from public\.races r\s*where exists \(select 1 from public\.races_reserve s where s\.id = r\.id\);/, "le retrait vise autre chose que les lignes copiées");
    assert.match(sql, /^begin;[\s\S]*^commit;/m, "le déplacement n'est plus dans une seule transaction");
    // La condition est la MÊME pour la copie et le contrôle (un DATAtourisme n'est jamais pris).
    const conds = [...sql.matchAll(/where coalesce\(r\.source_id, ''\) not like 'dt:%'([\s\S]*?)\);/g)].map((m) => m[1].replace(/\s+/g, " "));
    assert.equal(conds.length, 2, "copie et contrôle n'ont plus chacun leur condition");
    assert.equal(conds[0], conds[1], "la copie et le contrôle n'ont plus la même condition");
  });

  await t("la sauvegarde d'avant écriture compare au compte exact, sans plancher en dur", () => {
    const src = code("scripts/sauvegarder-courses.ts");
    assert.ok(!/rows\.length < \d{3,}/.test(src), "un plancher en dur est revenu : il ferait rougir le mardi avec un petit catalogue");
    assert.match(src, /count: "exact", head: true/, "le compte exact n'est plus lu");
    assert.match(src, /if \(rows\.length < count\) throw/, "une lecture tronquée passerait de nouveau");
  });

  await t("le contrôle des liens (3×/jour) ne visite plus un site opposé", () => {
    // Depuis le 29/12/2026, la porte est `pageOfficielle`, qui consulte la liste d'opposition.
    assert.match(code("src/app/api/cron/races-liens/route.ts"), /if \(u && !vues\.has\(u\) && pageOfficielle\(\{ registration_url: u \}\)\)/);
    assert.equal(pageOfficielle({ registration_url: "https://www.le-sportif.com/calendrier/1/x/" }), null);
    assert.equal(pageOfficielle({ registration_url: "https://www.klikego.com/inscription/x" }), null);
    assert.equal(pageOfficielle({ registration_url: "https://www.letraildubuis.fr/" }), "https://www.letraildubuis.fr/");
  });

  await t("plus aucun commentaire n'affirme que finishers « autorise l'exploration » sans réserve", () => {
    const fautifs = CODE.filter((f) => /autorise (explicitement )?l'exploration(?! \[⚠️| DANS SON robots\.txt \[⚠️)/i.test(lire(f)) && /finishers/i.test(lire(f)));
    assert.deepEqual(fautifs, []);
  });

  // ── 6. PLUS DE PRIX SIMULÉS ATTRIBUÉS À DE VRAIES ENSEIGNES ─────────────────
  await t("la route publique des prix simulés reste supprimée", () => {
    assert.equal(existsSync("src/app/api/shop/prices/route.ts"), false);
  });

  // ── 7. CHAQUE SERVICE EXTÉRIEUR EST NOMMÉ DANS LA POLITIQUE (03/12/2026) ──────
  // Relecture de @Trésorier : la page appelait BigDataCloud (position et adresse IP) et chargeait des
  // fonds de carte, un service d'itinéraire et des images que la politique ne nommait pas. Chaque hôte
  // que la CSP autorise reçoit au moins l'adresse IP du coureur : il est nommé au § 5, dans les 5
  // langues. Un hôte ajouté à la CSP sans être classé ici fait échouer le test.
  await t("chaque service extérieur que la page peut contacter est nommé au § 5 de la politique (5 langues)", () => {
    const conf = lire("next.config.ts");
    const blocs = [conf.match(/const tuiles = \[([\s\S]*?)\]\.join/)?.[1], conf.match(/`img-src ([^`]*)`/)?.[1], conf.match(/`connect-src ([^`]*)`/)?.[1], conf.match(/const turnstile = [^\n]*/)?.[0]];
    assert.ok(blocs.every(Boolean), "la CSP de next.config.ts n'a plus la forme attendue");
    const hotes = [...new Set([...blocs.join(" ").matchAll(/https:\/\/([a-z0-9*.-]+)/gi)].map((m) => m[1]))];
    // L'hôte → le nom qui doit figurer au § 5 (le même dans les 5 langues).
    const NOMS: Record<string, RegExp> = {
      "api.maptiler.com": /MapTiler/, "tiles.openfreemap.org": /OpenFreeMap/,
      "tile.openstreetmap.org": /OpenStreetMap/, "*.tile.openstreetmap.org": /OpenStreetMap/,
      "*.tile.opentopomap.org": /OpenTopoMap/, "tile.waymarkedtrails.org": /Waymarked Trails/,
      "data.geopf.fr": /IGN( \S+)? \(Géoplateforme\)/, "wmts.geo.admin.ch": /swisstopo/,
      "www.ign.es": /IGN (espagnol|de España)|Spanish IGN|spanische IGN|IGN espanhol/, "sgx.geodatenzentrum.de": /BKG/,
      "basemap.nationalmap.gov": /USGS/, "routing.openstreetmap.de": /FOSSGIS \(routing\.openstreetmap\.de/,
      // 03/12/2026 : Unsplash, Pexels et DuckDuckGo ne sont plus contactés par la page (servis par /img, notre
      // serveur, avec l'identité de Pacevo) : retirés de la CSP. S'ils y revenaient, ils seraient « inconnus » ici.
    };
    // Autorisés par la CSP mais chargés par AUCUNE ligne du code (vérifié le 03/12/2026) : à retirer de la
    // CSP, ou à nommer dans la politique le jour où le code s'en sert.
    const JAMAIS_CHARGES = ["*.mapbox.com", "server.arcgisonline.com", "cdnjs.cloudflare.com"];
    // Cloudflare Turnstile : nommé par `avecTurnstile`, seulement quand la clé existe (testé ailleurs).
    const CONDITIONNELS = ["challenges.cloudflare.com"];
    const inconnus = hotes.filter((h) => !NOMS[h] && !JAMAIS_CHARGES.includes(h) && !CONDITIONNELS.includes(h));
    assert.deepEqual(inconnus, [], "un service ajouté à la CSP n'est pas classé : le nommer dans la politique (§ 5, 5 langues)");
    for (const h of JAMAIS_CHARGES) {
      const nu = h.replace("*.", "");
      assert.deepEqual(CODE.filter((f) => code(f).includes(nu)), [], `${h} est maintenant chargé par le code : le nommer dans la politique`);
    }
    for (const l of LANGUES) {
      const s5 = (LEGAL[l].privacy.sections.find((x) => x.title.startsWith("5. "))?.list ?? []).join("\n");
      for (const [h, re] of Object.entries(NOMS)) assert.match(s5, re, `${l} § 5 : ${h} n'est pas nommé`);
      // Les services appelés par NOTRE serveur avec une position : MET Norway et l'API Géo.
      assert.match(s5, /MET Norway/, `${l} § 5 : MET Norway n'est pas nommé comme destinataire`);
      assert.match(s5, /\(DINUM\)/, `${l} § 5 : l'API Géo de l'État n'est pas nommée comme destinataire`);
      // Les services que le code appelle sans être dans la CSP (03/12/2026) : l'altitude IGN (le navigateur envoie
      // les points du tracé), Overpass (nos serveurs), le service de notification du navigateur (Web Push).
      assert.match(s5, /IGN \(Géoplateforme, [^)]+\) — [^"]*IP/, `${l} § 5 : le service d'altitude de l'IGN n'est pas nommé`);
      assert.match(s5, /Overpass API \(overpass-api\.de, overpass\.kumi\.systems, overpass\.private\.coffee\)/, `${l} § 5 : Overpass n'est pas nommé`);
      assert.match(s5, /Google[^\n]*Chrome[^\n]*Mozilla[^\n]*Firefox[^\n]*Microsoft[^\n]*Edge[^\n]*Apple[^\n]*Safari/, `${l} § 5 : le service de notification du navigateur n'est pas nommé`);
      assert.ok(!/Unsplash|Pexels|DuckDuckGo/.test(s5), `${l} § 5 : un service d'images que la page ne contacte plus est encore cité`);
      const s6 = (LEGAL[l].privacy.sections.find((x) => x.title.startsWith("6. "))?.paras ?? []).join(" ");
      // « sans contrat » se lisait comme un aveu de transfert sans garantie : on dit les faits.
      assert.ok(!/DuckDuckGo|sans contrat|no contract|ohne Vertrag|sin contrato|sem contrato/.test(s6), `${l} § 6 : « sans contrat » ou DuckDuckGo est revenu`);
      // 03/12/2026 (@Trésorier) : « Suisse et Royaume-Uni adéquats » taisait les réseaux de diffusion américains
      // que les en-têtes montrent (Fastly, Cloudflare, CloudFront) ; et le fond USGS est proposé PARTOUT dans
      // Relief 3D, au choix : il ne « couvre » que les États-Unis, il n'est pas « proposé seulement » là-bas.
      assert.match(s6, /Fastly[^.]*OpenStreetMap[^.]*Cloudflare[^.]*MapTiler[^.]*OpenFreeMap[^.]*IGN[^.]*CloudFront[^.]*swisstopo/, `${l} § 6 : un réseau de diffusion américain n'est plus nommé`);
      assert.ok(!/(adéquat|adequate|angemessen|adecuado|adequado)/.test(s6), `${l} § 6 : une adéquation revient sans les réseaux de diffusion`);
      assert.match(s6, /USGS[^.]*(ne couvre que|only covers|deckt nur|solo cubre|só cobre)[^.]*(choisis|choose|wählst|eliges|escolheres)/, `${l} § 6 : la phrase sur le fond de l'USGS n'est plus exacte`);
      // § 7 : la base est vidée tout de suite, les sauvegardes gardent les données au plus 3 mois. La borne
      // vient du code : RETENTION archives hebdomadaires et l'âge plafond. Depuis le 03/12/2026, les archives
      // sont HORS d'iCloud (plus de corbeille de 30 jours chez Apple), et le § 7 dit où elles sont gardées.
      const s7 = (LEGAL[l].privacy.sections.find((x) => x.title.startsWith("7. "))?.paras ?? []).join(" ");
      // « 13 mois » (les statistiques) contient « 3 mois » : l'assertion vise la phrase des sauvegardes.
      assert.match(s7, /(sauvegardes chiffrées|encrypted backups|verschlüsselten Sicherungen|copias de seguridad cifradas|cópias de segurança cifradas)[^.]*(?<!\d)3 (mois|months|Monate|meses)/, `${l} § 7 : la durée des sauvegardes n'est plus dite`);
      assert.ok(!/(sous 30 jours \(|within 30 days \(|innerhalb von 30 Tagen gelöscht|se eliminan en un plazo de 30|são apagados em 30)/.test(s7), `${l} § 7 : l'ancien « effacées sous 30 jours » est revenu`);
      for (const n of ["7. ", "8. "]) {
        const sec = (LEGAL[l].privacy.sections.find((x) => x.title.startsWith(n))?.paras ?? []).join(" ");
        assert.match(sec, /pacevo\.fr\/suppression-compte/, `${l} § ${n}: la page de suppression du compte n'est pas citée`);
      }
      assert.match(s7, /(sur son propre matériel, hors de tout service en ligne|on its own hardware, outside any online service|auf eigener Hardware, außerhalb jedes Online-Dienstes|en su propio equipo, fuera de cualquier servicio en línea|no seu próprio equipamento, fora de qualquer serviço online)/, `${l} § 7 : le lieu des sauvegardes n'est plus dit`);
      assert.ok(RETENTION * 7 + 30 <= 90, `sauvegardes : ${RETENTION} archives hebdomadaires + 30 jours de marge dépassent les 3 mois promis au § 7`);
      // Un dimanche manqué vieillit les archives : c'est l'âge plafond qui tient la promesse. La tâche du Mac
      // les purge chaque jour, sur le Mac et sur le disque Intenso ; il reste au moins 30 jours de marge
      // (Mac éteint, disque débranché, que la tâche signale avant la date limite) : 3 mois au plus.
      assert.ok(AGE_MAX_JOURS + 30 <= 90, `sauvegardes : ${AGE_MAX_JOURS} jours + 30 jours de marge dépassent les 3 mois promis au § 7`);
      // § 11 (3e verdict de @Trésorier) : « sans identifiant permanent » contredisait le pseudonyme stable d'un compte.
      const s11 = (LEGAL[l].privacy.sections.find((x) => x.title.startsWith("11. "))?.paras ?? []).join(" ");
      assert.ok(!/(identifiant permanent|permanent identifier|ohne dauerhafte Kennung|identificador permanente)/.test(s11), `${l} § 11 : « sans identifiant permanent » est revenu`);
      assert.match(s11, /(dure tant que le compte existe|lasts as long as the account exists|solange das Konto existiert|dura mientras exista la cuenta|dura enquanto a conta existir)/, `${l} § 11 : la durée du pseudonyme d'un compte n'est plus dite`);
      // Plus aucune trace de BigDataCloud, que la page n'appelle plus.
      assert.ok(!/BigDataCloud/i.test(JSON.stringify(LEGAL[l].privacy)), `${l} : BigDataCloud est encore cité`);
    }
  });

  // ── 8. LA POLITIQUE DÉCRIT LES DONNÉES QUE LE CODE COLLECTE (03/12/2026) ──────
  await t("la politique (§ 2) nomme le lieu d'entraînement, la position arrondie, l'appariement des contacts, la communauté, le PPS et le lactate, les recherches et le journal d'erreurs", () => {
    const motifs: Record<(typeof LANGUES)[number], RegExp[]> = {
      fr: [/^Lieu d'entraînement : [^.]*montre \(par intervals\.icu\)/, /^Position approximative/, /^Recherche d'amis/, /^Communauté/, /lactate.*PPS[^)]*non-licenciés/, /^Recherches/, /^Journal d'erreurs : [^.]*navigateur et l'appareil[^.]*détail technique/, /pays \(déduit de ton adresse IP\)/, /^Photo de profil/, /^Lettre d'information[^.]*même sans compte[^.]*\. Si tu te désinscris/, /^Signalement d'une réponse de l'IA/],
      en: [/^Training location: [^.]*watch \(via intervals\.icu\)/, /^Approximate location/, /^Friend search/, /^Community/, /lactate.*PPS[^)]*unlicensed/, /^Searches/, /^Error log: [^.]*browser and device[^.]*technical details/, /country \(derived from your IP address\)/, /^Profile photo/, /^Newsletter[^.]*even without a Pacevo account\. If you unsubscribe/, /^Reporting an AI answer/],
      de: [/^Trainingsort: [^.]*Uhr \(über intervals\.icu\)/, /^Ungefährer Standort/, /^Freundessuche/, /^Community/, /Laktat.*PPS[^)]*ohne Lizenz/, /^Suchen/, /^Fehlerprotokoll: [^.]*Browser und Gerät[^.]*technischen Details/, /Land \(aus deiner IP-Adresse abgeleitet\)/, /^Profilfoto/, /^Newsletter[^.]*auch ohne Pacevo-Konto\. Wenn du dich abmeldest/, /^Meldung einer KI-Antwort/],
      es: [/^Lugar de entrenamiento: [^.]*reloj \(a través de intervals\.icu\)/, /^Ubicación aproximada/, /^Búsqueda de amigos/, /^Comunidad/, /lactato.*PPS[^)]*sin licencia/, /^Búsquedas/, /^Registro de errores: [^.]*navegador y el dispositivo[^.]*detalle técnico/, /país \(deducido de tu dirección IP\)/, /^Foto de perfil/, /^Boletín[^.]*incluso sin cuenta de Pacevo\. Si te das de baja/, /^Denuncia de una respuesta de la IA/],
      pt: [/^Local de treino: [^.]*relógio \(através do intervals\.icu\)/, /^Localização aproximada/, /^Procura de amigos/, /^Comunidade/, /lactato.*PPS[^)]*não federados/, /^Pesquisas/, /^Registo de erros: [^.]*navegador e o dispositivo[^.]*detalhe técnico/, /país \(deduzido do teu endereço IP\)/, /^Foto de perfil/, /^Newsletter[^.]*mesmo sem conta Pacevo\. Se cancelares/, /^Denúncia de uma resposta da IA/],
    };
    for (const l of LANGUES) {
      const s2 = LEGAL[l].privacy.sections.find((x) => x.title.startsWith("2. "))?.list ?? [];
      for (const re of motifs[l]) assert.ok(s2.some((x) => re.test(x)), `${l} § 2 : ${re} absent`);
      // Le tracé GPS importé des montres est dit, pas seulement celui du téléphone.
      // Dans l'élément « Activités » lui-même : le lieu d'entraînement nomme aussi la montre (03/12/2026), et ne
      // doit pas suffire à faire passer ce contrôle.
      assert.ok(s2.some((x) => /^(Activités|Activities|Aktivitäten|Actividades|Atividades)\s?:/.test(x) && /GPS/.test(x) && /intervals\.icu/.test(x) && /(montre|watch|Uhr|reloj|relógio)/.test(x)), `${l} § 2 : le tracé GPS importé de la montre n'est pas dit`);
    }
  });

  console.log(`légalité : ${ok} ok, ${ko} échec(s)`);
  if (ko) process.exit(1);
})();
