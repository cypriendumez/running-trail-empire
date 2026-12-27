/**
 * TRANSPARENCE DE L'IA, FIGÉE (30/11/2026).
 *
 * Règlement (UE) 2024/1689 sur l'IA, art. 50(1) et 50(5), applicable depuis le 02/08/2026 :
 * une personne qui échange avec un système d'IA doit en être informée, au plus tard à la
 * première interaction. L'audit juridique du 30/11/2026 (partie 5, B2, B3, I1, I2) a trouvé :
 *   - B2 : l'assistant d'aide (« Aide », « Je regarde ton compte ») ne disait nulle part
 *     qu'il était une IA, et renvoyait vers « le coach », qui est un humain ;
 *   - B3 : une route admin (`claude-advice`) demandait au modèle « Ne mentionne PAS que tu
 *     es une IA », et le texte partait chez l'athlète comme « conseil de votre coach » ;
 *   - I1 : l'analyse de séance et le bilan de la semaine, rédigés par Gemini, étaient
 *     signés « ton coach » (écran et e-mail du lundi) ;
 *   - I2 : les CGU disaient les plans « générés par intelligence artificielle », alors que
 *     `buildWeekPlan` est déterministe, sans modèle (la page Méthode a raison).
 *
 *   npx tsx tests/transparence-ia.test.ts
 */
import { LANDING } from "../src/components/landing/landingI18n";
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { LEGAL } from "../src/app/legalI18n";
import { T } from "../src/lib/i18n/translations";
import { SOUS_TRAITANTS } from "../src/lib/brand/editeur";
import { appliquerConseils, ETIQUETTE_IA } from "../src/lib/ai/relectureSemaine";
import { MENTION_IA, MENTION_PLAN_IA, MENTION_PLAN_IA_ENVOYE, MENTION_PLAN_IA_PARTIEL } from "../src/lib/ai/mentionIa";
import { construireEmail, LANGS as LANGUES_LETTRE } from "../src/lib/newsletter/email";
import { construirePanneau } from "../src/lib/notifications/panneau";

let ok = 0, ko = 0;
function t(nom: string, f: () => void) {
  try { f(); ok++; console.log(`  ✓ ${nom}`); } catch (e) { ko++; console.error(`  ✗ ${nom}\n    ${(e as Error).message.split("\n")[0]}`); }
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
const LANGUES = ["fr", "en", "de", "es", "pt"] as const;
/** « IA » dans les cinq langues : IA (fr, es, pt), AI (en), KI (de). */
const IA = /\b(IA|AI|KI)\b/;
/** Les mots qui désignent le coach HUMAIN de la Messagerie, dans les cinq langues. */
const COACH = /coach|entrenador|treinador/i;

/** Les valeurs d'une clé dans une table `Record<langue, {...}>` déclarée dans un composant. */
function valeurs(src: string, cle: string): string[] {
  return [...src.matchAll(new RegExp(`\\b${cle}: "([^"]*)"`, "g"))].map((m) => m[1]);
}

console.log("\n=== B2 : L'ASSISTANT D'AIDE DIT QU'IL EST UNE IA ===\n");

const BULLE = "src/components/support/SupportBubble.tsx";
const ROUTE_SUPPORT = "src/app/api/ai/support/route.ts";

t("la bulle annonce l'IA dans l'en-tête, l'accueil et l'avis, dans les 5 langues", () => {
  const src = code(BULLE);
  for (const cle of ["sub", "seed", "avis"]) {
    const v = valeurs(src, cle);
    assert.equal(v.length, 5, `« ${cle} » n'existe pas dans les 5 langues (${v.length})`);
    for (const s of v) assert.match(s, IA, `« ${cle} » ne dit pas que l'assistant est une IA : « ${s} »`);
  }
  for (const s of valeurs(src, "avis")) assert.match(s, /Gemini/, `l'avis ne nomme plus le modèle : « ${s} »`);
  for (const cle of ["ia", "humain", "msg", "contact"]) {
    assert.equal(valeurs(src, cle).length, 5, `« ${cle} » manque dans une langue`);
  }
  for (const s of valeurs(src, "ia")) assert.match(s, IA, `la marque des réponses ne dit pas « IA » : « ${s} »`);
});

t("l'avis est rendu en tête du fil, avec les deux canaux humains qui existent", () => {
  const src = code(BULLE);
  // Le site d'appel, pas la table : l'avis doit S'AFFICHER, avant le fil de messages.
  const avis = src.indexOf('<div data-avis-ia');
  const fil = src.indexOf("{shown.map((m, i) => (");
  assert.ok(avis > 0 && fil > avis, "l'avis d'IA n'est plus rendu avant le fil de messages");
  const bloc = src.slice(avis, fil);
  assert.match(bloc, /\{t\("avis"\)\}/, "l'avis d'IA n'est plus affiché");
  // ⚠️ 06/12/2026 : la Messagerie ne sert plus qu'entre amis (Cyprien : « enlève le Ton coach »).
  // Y envoyer « parler à une personne de l'équipe » mènerait à une impasse : seul Contact reste.
  assert.ok(!/href="\/dashboard\/messages"/.test(bloc), "l'avis renvoie encore à la Messagerie, qui n'a plus de coach");
  assert.match(bloc, /<Link href="\/contact"[^\n]*?>\{t\("contact"\)\}<\/Link>/, "le lien vers la page Contact a disparu de l'avis");
  // Les deux canaux doivent exister : un lien vers une page morte ne joint personne.
  for (const f of ["src/app/dashboard/messages/page.tsx", "src/app/contact/page.tsx"]) assert.ok(existsSync(f), `${f} n'existe plus`);
});

t("chaque réponse rédigée par le modèle porte la marque « IA », la route la signale", () => {
  const src = code(BULLE);
  // 03/12/2026 : la marque et le lien « Signaler cette réponse » (exigé par Google) partagent une ligne.
  assert.match(src, /\{m\.ia \? \(\s*<span className="[^"]*">\s*<span data-ai-generated[^>]*>\{t\("ia"\)\}<\/span>\s*<SignalerReponseIA fonction="assistant"/, "une réponse du modèle n'est plus marquée « rédigée par IA »");
  assert.match(src, /source: j\.source, ia: j\.ia === true \}/, "la bulle ne lit plus le drapeau `ia` de la route");
  const route = code(ROUTE_SUPPORT);
  assert.match(route, /return NextResponse\.json\(\{ reply: out\.text, ia: true \}\);/, "la réponse du modèle part sans le drapeau `ia`");
  assert.match(route, /return NextResponse\.json\(\{ reply: e\.a, source: "memoire", ia: true \}\);/, "une réponse du modèle resservie de la mémoire part sans le drapeau `ia`");
});

t("l'invite système interdit au modèle de se présenter comme une personne", () => {
  const route = code(ROUTE_SUPPORT);
  assert.match(route, /Tu es une IA \(un modèle de langage\), pas une personne\./, "l'invite ne dit plus au modèle qu'il est une IA");
  assert.match(route, /Ne te présente JAMAIS comme un humain, un membre de l'équipe ou le coach/, "l'invite ne défend plus au modèle de se dire humain");
  assert.ok(!/propose d'écrire au coach/.test(route), "l'invite renvoie de nouveau vers « le coach » sans dire que c'est une personne");
});

console.log("\n=== B3 : AUCUNE CONSIGNE NE FAIT CACHER L'IA ===\n");

t("la route admin claude-advice est supprimée, et plus rien ne l'appelle", () => {
  assert.ok(!existsSync("src/app/api/admin/claude-advice/route.ts"), "la route qui faisait écrire un conseil « sans dire que c'est une IA » est revenue");
  assert.ok(!existsSync("src/components/admin/AdminWorkflow.tsx"), "l'écran mort qui l'appelait est revenu");
  const appels = fichiers("src").filter((f) => lire(f).includes("claude-advice"));
  assert.deepEqual(appels, [], `claude-advice est encore cité : ${appels.join(", ")}`);
  // Anthropic n'était appelé QUE par cette route : il n'est plus déclaré sous-traitant.
  assert.ok(!SOUS_TRAITANTS.some((s) => s.nom === "Anthropic"), "Anthropic est déclaré sous-traitant sans être appelé");
});

t("aucun fichier de src/ ne demande à un modèle de taire qu'il est une IA", () => {
  // Texte BRUT (commentaires compris) : la consigne vivait dans une chaîne, mais une copie
  // en commentaire est un brouillon prêt à être recollé.
  const INTERDITS = [
    /ne (mentionne|dis|révèle|indique|précise|signale)\s+(pas|jamais|surtout pas)\s+(que tu es|que c'est|être)\s+(une |un )?(IA|intelligence artificielle|robot|bot|modèle|machine)/i,
    /(ne\s+)?(cache|dissimule|tais)\s+(le fait\s+)?(que tu es|que c'est)\s+(une |un )?(IA|intelligence artificielle|robot|modèle)/i,
    /(do not|don't|never)\s+(mention|say|reveal|disclose|admit)\s+(that\s+)?(you('re| are)|it is|it's)\s+(an?\s+)?(AI|bot|robot|language model|machine)/i,
    /(fais|fait)[- ]toi passer pour un (humain|vrai coach)|pretend (to be|you are) (a )?human/i,
    // « Zéro mention IA » (generate-plan, trouvé le 30/11/2026) : la même consigne en trois mots.
    /z[ée]ro mention (de l'|d')?(IA|intelligence artificielle)|aucune mention (de l'|d')?(IA|intelligence artificielle)|no mention of (AI|being an AI)/i,
  ];
  const fautes: string[] = [];
  for (const f of fichiers("src")) {
    const txt = lire(f);
    for (const re of INTERDITS) { const m = txt.match(re); if (m) fautes.push(`${f} : « ${m[0]} »`); }
  }
  assert.deepEqual(fautes, [], `consigne qui fait cacher l'IA : ${fautes.join(" | ")}`);
});

console.log("\n=== I1 : LES TEXTES RÉDIGÉS PAR L'IA NE SONT PLUS SIGNÉS « TON COACH » ===\n");

t("l'analyse de séance : titre « IA », aucun « coach », mention sous le texte, dans les 5 langues", () => {
  for (const l of LANGUES) {
    const d = T[l] as Record<string, string>;
    assert.match(d["an.titre"] ?? "", IA, `${l} : le titre de l'analyse ne dit pas « IA »`);
    for (const k of ["an.titre", "an.encours", "an.verrou", "an.tronquee"]) {
      assert.ok(!COACH.test(d[k] ?? ""), `${l} : « ${k} » attribue de nouveau l'analyse au coach : « ${d[k]} »`);
    }
    assert.match(d["an.mention"] ?? "", IA, `${l} : la mention « rédigé par IA » manque`);
  }
  const comp = code("src/components/activity/AnalyseCoach.tsx");
  assert.match(comp, /<div className="space-y-2" data-ai-generated>[\s\S]*?<p className="text-xs text-zinc-500">\{textes\.mention\}<\/p>/, "l'analyse rendue n'affiche plus la mention « rédigé par IA »");
  assert.match(code("src/app/dashboard/activite/page.tsx"), /mention: T\[langue\]\["an\.mention"\]/, "la page de l'activité ne passe plus la mention");
});

t("le bilan de la semaine : chargement sans « coach », mention sous le texte du modèle, 5 langues", () => {
  const src = code("src/components/dashboard/BilanSemaine.tsx");
  const charge = valeurs(src, "charge"), mention = valeurs(src, "mention");
  assert.equal(charge.length, 5); assert.equal(mention.length, 5, "la mention manque dans une langue");
  for (const s of charge) assert.ok(!COACH.test(s), `le bilan est de nouveau « relu par le coach » : « ${s} »`);
  for (const s of mention) assert.match(s, IA, `la mention du bilan ne dit pas « IA » : « ${s} »`);
  assert.match(src, /parIa \? \(\s*<div data-ai-generated>[\s\S]*?\{t\.mention\}/, "le bilan rendu n'affiche plus la mention « rédigé par IA »");
});

t("l'e-mail du lundi : le lien et la mention disent « IA », jamais « coach »", () => {
  const src = code("src/lib/notify/planSemaine.ts");
  const lien = valeurs(src, "bilanLire"), mention = valeurs(src, "mentionIa");
  assert.equal(lien.length, 5); assert.equal(mention.length, 5, "la mention manque dans une langue de l'e-mail");
  for (const s of lien) { assert.ok(!COACH.test(s), `l'e-mail annonce de nouveau le bilan « du coach » : « ${s} »`); assert.match(s, IA); }
  for (const s of mention) assert.match(s, IA);
});

console.log("\n=== I2 : LES CGU DISENT EXACTEMENT CE QUE FAIT L'IA ===\n");

const SANS_IA = { fr: /sans intelligence artificielle/, en: /without artificial intelligence/, de: /ohne künstliche Intelligenz/, es: /sin inteligencia artificial/, pt: /sem inteligência artificial/ } as const;
const PLAN_PAR_IA = /plans? d'entraînement générés|training plans.{0,20}AI|AI-generated[^.]*plans|KI-generierte[^.]*Trainingspläne|planes de entrenamiento generados por IA|planos de treino gerados por IA/;

t("CGU 3 : le plan est calculé sans IA, l'IA (Gemini) rédige les textes, dans les 5 langues", () => {
  for (const l of LANGUES) {
    const s = LEGAL[l].terms.sections.find((x) => x.title.startsWith("3. "));
    const texte = [...(s?.paras ?? []), ...(s?.list ?? [])].join(" ");
    assert.ok(!PLAN_PAR_IA.test(texte), `${l} : les CGU disent de nouveau le plan généré par IA`);
    assert.match(texte, SANS_IA[l], `${l} : les CGU ne disent plus que le plan est calculé sans IA`);
    assert.match(texte, /Gemini/, `${l} : les CGU ne nomment plus le modèle qui rédige les textes`);
  }
});

t("politique de confidentialité : plus d'Anthropic, plus de « plans générés par IA »", () => {
  for (const l of LANGUES) {
    const texte = LEGAL[l].privacy.sections.flatMap((s) => [s.title, ...(s.paras ?? []), ...(s.list ?? [])]).join(" ");
    assert.ok(!/Anthropic|Claude/.test(texte), `${l} : la politique cite encore Anthropic (Claude), qui n'est plus appelé`);
    assert.ok(!PLAN_PAR_IA.test(texte) && !/(Analyse par IA|AI analysis|KI-Analyse|Análisis por IA|Análise por IA)\s*:[^.]*(plans?|Pläne|planes|planos)/.test(texte),
      `${l} : la politique dit de nouveau le plan généré par IA`);
  }
});

console.log("\n=== RELECTURE DU 30/11 : CHAQUE SURFACE QUI AFFICHE UN TEXTE DU MODÈLE LE DIT ===\n");

// Les routes dont la réponse est un TEXTE rédigé par le modèle et affiché au coureur.
const ROUTES_IA = ["ajustement", "cours", "session", "analyse-seance", "bilan", "support"];
/** Comment chaque écran appelant dit « rédigé par IA ». Un nouvel appelant fait rougir le
 *  test tant qu'il n'est pas ajouté ici, avec sa mention. */
const APPELANTS: Record<string, (src: string) => void> = {
  "src/components/training/AvisCoach.tsx": (src) => {
    const v = valeurs(src, "mention"); assert.equal(v.length, 5, "AvisCoach : la mention manque dans une langue");
    for (const s of v) { assert.match(s, IA); assert.match(s, /Gemini/); }
    assert.match(src, /parIa \? \(\s*<div data-ai-generated>\s*<p>\{texte\}<\/p>\s*<p[^>]*>\{t\.mention\}<\/p>/, "AvisCoach : l'avis du modèle n'affiche plus la mention");
    assert.match(src, /setTexte\(j\.ajustement\.texte\);\s*setParIa\(true\);/, "AvisCoach : le texte du modèle n'est plus reconnu comme tel");
  },
  "src/components/cours/CoursChat.tsx": (src) => {
    const v = valeurs(src, "mention"); assert.equal(v.length, 5, "CoursChat : la mention manque dans une langue");
    for (const s of v) { assert.match(s, IA); assert.match(s, /Gemini/); }
    // L'écran se fie au drapeau de la route : la réponse fixe (avis médical attendu) arrive aussi en 200.
    assert.match(src, /\{ role: "model", text: j\.reply, ia: j\.ia === true \}/, "CoursChat : l'écran ne se fie plus au drapeau `ia` de la route");
    assert.match(src, /\{m\.ia && <span[^>]*>\{d\.mention\}<\/span>\}/, "CoursChat : la réponse du modèle n'affiche plus la mention");
  },
  "src/components/dashboard/BentoDashboard.tsx": (src) => {
    // La séance indicative (/api/ai/session), dans la carte ET dans la bannière, et la carte « Analyse IA ».
    assert.equal((src.match(/\{!sansCourse && aiSession && (\(\s*)?<(p|div) data-ai-generated[^>]*>\{t\("dash\.key\.aiMention"\)\}/g) ?? []).length, 2, "la séance indicative de l'IA n'est plus signalée (carte et bannière)");
    assert.match(src, /<div data-ai-generated>\s*<p[^>]*>\{analyse\.texte\}<\/p>\s*<p[^>]*>\{t\("an\.mention"\)\}<\/p>/, "la carte « Analyse IA » n'affiche plus la mention");
    for (const l of LANGUES) {
      const s = (T[l] as Record<string, string>)["dash.key.aiMention"] ?? "";
      assert.match(s, IA, `${l} : la mention de la séance indicative ne dit pas « IA »`); assert.match(s, /Gemini/);
    }
  },
  "src/components/activity/AnalyseCoach.tsx": (src) => assert.match(src, /\{textes\.mention\}/),
  "src/components/dashboard/BilanSemaine.tsx": (src) => assert.match(src, /\{t\.mention\}/),
  "src/components/support/SupportBubble.tsx": (src) => assert.match(src, /\{t\("ia"\)\}/),
};

// Appelants qui ne RENDENT aucun texte : ils préparent l'analyse, que l'écran marqué affiche ensuite.
// AutoSync (21/12/2026) : l'analyse Premium d'office ; AnalyseCoach la montre, avec la mention IA.
const PREPARE_SANS_AFFICHER: Record<string, string> = { "src/components/AutoSync.tsx": "analyse-seance" };

t("un appelant qui prépare l'analyse sans l'afficher ne lit jamais la réponse", () => {
  for (const [f, route] of Object.entries(PREPARE_SANS_AFFICHER)) {
    const src = code(f);
    const i = src.indexOf(`/api/ai/${route}"`);
    assert.ok(i > 0, `${f} n'appelle plus /api/ai/${route}`);
    assert.doesNotMatch(src.slice(i, i + 300), /\.json\(\)|\.text\(\)|\.then\(/, `${f} lit la réponse de l'IA : il doit alors l'afficher marquée (data-ai-generated)`);
  }
});

t("tout écran qui appelle une route IA affiche « rédigé par IA » dans les 5 langues", () => {
  const appelants = fichiers("src").filter((f) => !f.includes("/api/") && !(f in PREPARE_SANS_AFFICHER))
    // Le module serveur de l'analyse : il ne cite l'adresse que dans le journal des pannes.
    .filter((f) => f !== "src/lib/ai/analyserSeance.ts")
    .filter((f) => { const c = code(f); return ROUTES_IA.some((r) => c.includes(`/api/ai/${r}"`)); }).sort();
  assert.deepEqual(appelants, Object.keys(APPELANTS).sort(), "un écran appelle une route IA sans être vérifié ici (ou un appelant a disparu)");
  for (const f of appelants) {
    const src = code(f);
    assert.match(src, /data-ai-generated/, `${f} : aucun marquage data-ai-generated`);
    APPELANTS[f](src);
  }
});

t("plus aucun « le coach regarde / réfléchit / applique » sur un texte de l'IA", () => {
  const avis = code("src/components/training/AvisCoach.tsx"), cours = code("src/components/cours/CoursChat.tsx");
  for (const [src, cles] of [[avis, ["charge", "indispo", "enCours", "refuse"]], [cours, ["thinking"]]] as const) {
    for (const cle of cles) {
      const v = valeurs(src, cle);
      assert.equal(v.length, 5, `« ${cle} » manque dans une langue`);
      for (const s of v) assert.ok(!COACH.test(s), `« ${cle} » attribue de nouveau le texte de l'IA au coach : « ${s} »`);
    }
  }
  for (const s of valeurs(avis, "charge")) assert.match(s, IA);
  for (const s of valeurs(cours, "thinking")) assert.match(s, IA);
});

t("relecture Premium : chaque conseil collé au « pourquoi » porte l'étiquette IA de sa langue", () => {
  for (const l of LANGUES) {
    assert.match(ETIQUETTE_IA[l], IA, `${l} : l'étiquette ne dit pas « IA »`);
    assert.match(ETIQUETTE_IA[l], /Gemini/);
    const semaine = [{ date: "2026-10-01", why: "Motif.", i18n: { [l]: { why: "Motif." } } }];
    const relue = appliquerConseils(semaine, [{ date: "2026-10-01", lang: l, texte: "Pars prudemment." }]);
    const why = l === "fr" ? relue[0].why : relue[0].i18n?.[l]?.why ?? "";
    assert.ok(why.includes(`${ETIQUETTE_IA[l]}Pars prudemment.`), `${l} : le conseil de la relecture n'est plus étiqueté (« ${why} »)`);
  }
});

t("« anthropic » est introuvable dans src/, sauf dans l'appel non branché du coach Opus", () => {
  // TOUS les fichiers de src/ (blog, textes légaux, code) : Anthropic n'est plus appelé,
  // le citer comme destinataire des données serait faux. Aucune exclusion à ce jour.
  const tous = (d: string): string[] => readdirSync(d).flatMap((n) => {
    const p = join(d, n); return statSync(p).isDirectory() ? tous(p) : [p];
  });
  const cites = tous("src").filter((f) => /anthropic/i.test(lire(f)));
  // Une seule exception : l'appel du coach Opus, écrit mais PAS BRANCHÉ. Le brancher exige d'abord de déclarer Anthropic (sous-traitants et politique).
  const dormant = "src/lib/coach/opus/claude.ts", branche = tous("src").filter((f) => !f.startsWith("src/lib/coach/opus/") && /coach\/opus|\/opus["'\/]/.test(lire(f)));
  assert.deepEqual(cites.filter((f) => f !== dormant), [], `Anthropic est encore cité : ${cites.join(", ")}`);
  assert.deepEqual(branche, [], `le coach Opus est branché sans qu'Anthropic soit déclaré : ${branche.join(", ")}`);
});

t("la ligne Premium des offres ne présente plus un « coach IA » : des textes rédigés par IA", () => {
  // Depuis le 22/12/2026, l'onglet Abonnement affiche la liste de /pricing (`LANDING`) : la règle
  // s'applique donc à cette liste, seule source. Une ligne qui nomme l'IA ne nomme pas un coach.
  for (const lg of LANGUES) {
    const premium = LANDING[lg].pricing.plans.find((p) => p.cle === "premium");
    assert.ok(premium, `${lg} : la formule Premium a disparu`);
    const lignes = premium.features.filter((f) => IA.test(f));
    assert.ok(lignes.length >= 3, `${lg} : ${lignes.length} ligne(s) Premium nomment l'IA, il en faut au moins 3`);
    for (const f of lignes) assert.ok(!COACH.test(f), `${lg} : « ${f} » présente de nouveau un coach`);
  }
});

console.log("\n=== DEUXIÈME RELECTURE DU 30/11 : LE WORKFLOW « CONSEIL DU COACH » ET L'INVITE DES COURS ===\n");

t("le workflow mort du « conseil du coach » est supprimé : advice et report absents, plus rien ne publie", () => {
  for (const f of ["src/app/api/admin/advice/route.ts", "src/app/api/admin/report/route.ts"]) {
    assert.ok(!existsSync(f), `${f} est revenue : elle publiait (ou préparait) un conseil « de votre coach »`);
  }
  // Texte brut de TOUT src/ : ni le titre qui faisait passer le texte pour celui d'un humain,
  // ni la marque d'auteur du modèle.
  const tous = (d: string): string[] => readdirSync(d).flatMap((n) => {
    const p = join(d, n); return statSync(p).isDirectory() ? tous(p) : [p];
  });
  for (const motif of ["Nouveau conseil de votre coach", "claude_pro"]) {
    const cites = tous("src").filter((f) => lire(f).includes(motif));
    assert.deepEqual(cites, [], `« ${motif} » est encore présent : ${cites.join(", ")}`);
  }
});

t("l'IA des cours ne relit plus les anciens « conseils du coach » d'auteur invérifiable", () => {
  assert.ok(!/"coach_advice"/.test(code("src/app/api/ai/cours/route.ts")), "les cours redonnent au modèle un « conseil du coach » qui a pu être écrit par une IA");
});

t("l'invite des cours : une IA, jamais un entraîneur diplômé ni « le coach » ; le plan est calculé par Pacevo", () => {
  const src = code("src/app/api/ai/cours/route.ts");
  assert.match(src, /Tu es l'assistant IA des cours de Pacevo \(un modèle de langage, pas une personne\)/, "l'invite ne dit plus au modèle qu'il est une IA");
  assert.match(src, /TRANSPARENCE — TU ES UNE IA\. Ne te présente JAMAIS comme un humain, un entraîneur diplômé, un membre de l'équipe ou le coach/, "l'invite ne défend plus au modèle de se dire humain");
  assert.match(src, /PLAN CALCULÉ PAR PACEVO \(des règles d'entraînement, sans IA/, "l'invite ne dit plus que le plan est calculé par Pacevo");
  for (const re of [/PLAN DU COACH HUMAIN/, /coach réel/, /diplômé en sciences du sport/, /20 ans d'expérience/, /BRAS DROIT/]) {
    assert.doesNotMatch(src, re, `l'invite des cours contient de nouveau ${re}`);
  }
});

t("la route des cours ne marque « ia » que le texte du modèle, jamais la réponse fixe", () => {
  const src = code("src/app/api/ai/cours/route.ts");
  assert.match(src, /return NextResponse\.json\(\{ reply: out\.text, ia: true \}\);/, "la réponse du modèle part sans le drapeau `ia`");
  assert.match(src, /return NextResponse\.json\(\{ reply: APTITUDE_CHAT\[[^\n]*\] \}\);/, "la réponse fixe de l'avis médical attendu a changé de forme");
  assert.doesNotMatch(src, /reply: APTITUDE_CHAT\[[^\n]*ia: true/, "la réponse fixe est marquée « rédigée par IA » alors qu'elle ne l'est pas");
});

console.log("\n=== DÉCISION DU 30/11 : LES OUTILS DE L'ÉDITEUR GARDÉS, ÉTIQUETÉS IA ===\n");

t("aucune invite (src/app/api, src/lib/ai) ne présente le modèle en coach humain d'élite", () => {
  // Le CODE seul (commentaires retirés) : un commentaire qui raconte l'ancienne invite n'en est pas une.
  const INTERDIT = /vrai coach humain|20 ans d'expérience|niveau ÉLITE|comme entre coachs|ton de coach expert, humain/i;
  const fautes = [...fichiers("src/app/api"), ...fichiers("src/lib/ai")]
    .flatMap((f) => { const m = code(f).match(INTERDIT); return m ? [`${f} : « ${m[0]} »`] : []; });
  assert.deepEqual(fautes, [], `invite qui fait passer le modèle pour un coach humain : ${fautes.join(" | ")}`);
});

t("les invites des outils de l'éditeur : une IA qui rédige un BROUILLON, jamais au nom d'un humain", () => {
  for (const [f, n] of [["src/app/api/admin/analyze-session/route.ts", 2], ["src/app/api/admin/generate-plan/route.ts", 1], ["src/app/api/admin/coach-analyze/route.ts", 1]] as const) {
    const src = code(f);
    assert.equal((src.match(/Tu es une IA \(Gemini, de Google\) qui rédige un BROUILLON/g) ?? []).length, n, `${f} : l'invite ne dit plus que le modèle est une IA qui rédige un brouillon`);
    assert.equal((src.match(/Tu n'écris jamais au nom d'un humain/g) ?? []).length, n, `${f} : l'invite ne défend plus au modèle d'écrire au nom d'un humain`);
  }
});

t("les mentions « IA » partagées existent dans les 5 langues et nomment Gemini", () => {
  for (const table of [MENTION_IA, MENTION_PLAN_IA, MENTION_PLAN_IA_ENVOYE]) {
    for (const l of LANGUES) { assert.match(table[l] ?? "", IA, `${l} : mention sans « IA »`); assert.match(table[l] ?? "", /Gemini/); }
  }
});

t("tout texte du modèle écrit chez un coureur par une route admin porte la mention", () => {
  // Les routes admin qui appellent Gemini ET écrivent dans `notifications` d'un coureur.
  const appelleGemini = (s: string) => /generativelanguage\.googleapis\.com|generateContent\(/.test(s);
  const ecritNotif = (s: string) => /from\("notifications"\)\.insert\(/.test(s);
  const admin = fichiers("src/app/api/admin");
  const ecrivains = admin.filter((f) => { const s = code(f); return appelleGemini(s) && ecritNotif(s); }).sort();
  assert.deepEqual(ecrivains, ["src/app/api/admin/analyze-session/route.ts"], "une route admin écrit un texte de Gemini chez un coureur sans être vérifiée ici");
  const an = code("src/app/api/admin/analyze-session/route.ts");
  assert.match(an, /const mention = mentionIa\(/, "l'analyse de séance n'a plus sa mention");
  // UNE seule source pour la mention : la donnée (`ia`, `mention`), affichée par le panneau ; le corps reste le texte seul.
  assert.match(an, /body: analysis\.slice\(0, 300\),\s*data: \{ date: day, summary, analysis, nextSession, week, ia: true, mention \},/, "l'analyse part chez le coureur sans la mention dans la donnée, ou la recopie dans le corps (affichée deux fois)");
  // Les séances que les outils de l'éditeur publient (`coach_session`) : marquées quand elles viennent du modèle.
  for (const f of ["src/app/api/admin/publish-plan/route.ts", "src/app/api/admin/assign-session/route.ts"]) {
    const s = code(f);
    assert.match(s, /if \(ia === true\) \{[\s\S]{0,200}marqueIa = \{ ia: true, mention: mentionPlanIa\(/, `${f} : une séance proposée par IA n'est plus marquée`);
    assert.match(s, /\.\.\.\(marqueIa \?\? \{\}\),/, `${f} : la marque IA n'est plus écrite dans la séance`);
  }
  const ecran = code("src/components/admin/SessionDetail.tsx");
  assert.match(ecran, /fetch\("\/api\/admin\/assign-session"[\s\S]{0,400}ia: true \}\)/, "l'écran de séance publie la séance de l'IA sans la marquer");
  assert.match(ecran, /body: JSON\.stringify\(\{ user_id: user, sessions, auto, ia: true \}\)/, "l'écran de séance publie le plan de l'IA sans le marquer");
  // Le plan envoyé par e-mail (generate-plan → send-email) porte la mention « proposé par IA, relu ».
  assert.match(code("src/app/api/admin/generate-plan/route.ts"), /const plan = brouillon \? `\$\{brouillon\}\\n\\n— \$\{mentionPlanIaEnvoye\(/, "le plan rédigé par IA part par e-mail sans mention");
});

t("l'affichage montre la mention : panneau, carte du jour, calendrier, e-mail du lundi", () => {
  // Le panneau : une analyse est TOUJOURS de l'IA ; une mise à jour du plan l'est si une séance porte `data.ia`.
  const lib = { planMaj: "Plan mis à jour", seances: (n: number) => `${n} séances` };
  const L = (id: string, type: string, extra: object = {}) => ({ id, type, title: id, body: null, read: false, created_at: "2026-11-30T08:00:00Z", ...extra });
  const e = construirePanneau([L("a1", "session_ai_analysis"), L("m1", "coach_message"), L("p1", "coach_session", { date: "2026-11-30", ia: "true" })], lib);
  assert.deepEqual(e.map((x) => [x.cle, x.ia]).sort(), [["a1", true], ["m1", false], ["plan:2026-11-30", true]], "le panneau ne marque plus ce qui vient du modèle");
  const sansIa = construirePanneau([L("p2", "coach_session", { date: "2026-11-30" })], lib);
  assert.equal(sansIa[0].ia, false, "le plan calculé (sans IA) est marqué « IA » à tort");
  assert.match(code("src/components/layout/TopBar.tsx"), /\{e\.ia && <div data-ai-generated[^>]*>\{e\.type !== "plan" \? mentionIa\(lang\) : e\.iaPartiel \? mentionPlanIaPartiel\(lang\) : mentionPlanIa\(lang\)\}<\/div>\}/, "le panneau n'affiche plus la mention (ou plus la mention partielle d'un plan mixte)");
  assert.match(code("src/app/api/notifications/route.ts"), /ia:data->>ia/, "l'API du panneau ne lit plus le drapeau IA");
  const bento = code("src/components/dashboard/BentoDashboard.tsx");
  assert.equal((bento.match(/\{coachSession\?\.ia && <p data-ai-generated[^>]*>\{mentionPlanIa\(lang\)\}<\/p>\}/g) ?? []).length, 2, "la carte de la séance du jour ne dit plus qu'elle est proposée par IA");
  assert.match(code("src/app/dashboard/page.tsx"), /ia: cn\.data\.ia === true \}/, "le tableau de bord ne transmet plus le drapeau IA");
  assert.match(code("src/components/training/CalendarView.tsx"), /\{coach\.ia && <p data-ai-generated[^>]*>\{mentionPlanIa\(lang\)\}<\/p>\}/, "le calendrier ne dit plus qu'une séance est proposée par IA");
  assert.match(code("src/app/dashboard/calendrier/page.tsx"), /\.\.\.\(d\.ia === true \? \{ ia: true \} : \{\}\)/, "le calendrier ne reçoit plus le drapeau IA");
  const mail = code("src/lib/notify/planSemaine.ts");
  assert.match(mail, /if \(avecIa\) lignes\.push\(`\(\$\{mentionPlanIa\(i\.lang\)\}\)`\);/, "l'e-mail du lundi (texte) ne dit plus qu'une séance est proposée par IA");
  assert.match(mail, /\$\{avecIa \? `<div data-ai-generated="true"[^`]*\$\{esc\(mentionPlanIa\(i\.lang\)\)\}<\/div>` : ""\}/, "l'e-mail du lundi (HTML) ne dit plus qu'une séance est proposée par IA");
});

t("CGU et confidentialité : le plan AUTOMATIQUE est sans IA ; un plan publié à la main peut l'être, et il est signalé", () => {
  const NUANCE = { fr: /publie lui-même un plan, une séance ou une analyse préparés avec cette intelligence artificielle, ils sont signalés/, en: /publishes a plan, a session or an analysis for you that was prepared with this artificial intelligence, it is labelled/, de: /Veröffentlicht der Herausgeber selbst einen Plan[^.]*gekennzeichnet/, es: /te publica él mismo un plan[^.]*se indican como tales/, pt: /te publicar ele próprio um plano[^.]*assinalados como tal/ } as const;
  const AUTO = { fr: /plan d'entraînement automatique/, en: /automatic training plan/, de: /automatische[rn]? Trainingsplan/, es: /plan de entrenamiento automático/, pt: /plano de treino automático/ } as const;
  for (const l of LANGUES) {
    const cgu = (LEGAL[l].terms.sections.find((x) => x.title.startsWith("3. "))?.paras ?? []).join(" ");
    assert.match(cgu, NUANCE[l], `${l} : les CGU ne disent plus qu'un plan publié à la main peut avoir été préparé avec l'IA`);
    assert.match(cgu, AUTO[l], `${l} : les CGU ne précisent plus que c'est le plan AUTOMATIQUE qui est sans IA`);
    const fin = (LEGAL[l].privacy.sections.find((x) => x.title.startsWith("3. "))?.list ?? []).join(" ");
    assert.match(fin, AUTO[l], `${l} : la politique (finalités) ne précise plus le plan automatique`);
  }
});

console.log("\n=== RELECTURE DE 596b0d24 : AUCUNE RELECTURE HUMAINE PROMISE, UNE SEULE MENTION ===\n");

// « relu par l'éditeur » : rien dans le code n'impose la lecture avant l'envoi ou la publication.
const RELU = /\brelu|reviewed|geprüft|revisad|revist|relira|relit\b|will review|prüfen wird/i;

t("aucune mention IA ne promet une relecture par l'éditeur (5 langues)", () => {
  for (const [nom, table] of [["MENTION_IA", MENTION_IA], ["MENTION_PLAN_IA", MENTION_PLAN_IA], ["MENTION_PLAN_IA_ENVOYE", MENTION_PLAN_IA_ENVOYE]] as const) {
    for (const l of LANGUES) assert.doesNotMatch(table[l], RELU, `${nom}.${l} promet une relecture que le code ne garantit pas : « ${table[l]} »`);
  }
  for (const l of LANGUES) assert.match(MENTION_PLAN_IA_ENVOYE[l], /envoy|sent|versendet|enviad/, `${l} : le plan par e-mail ne dit plus « envoyé par l'éditeur »`);
});

t("les invites des outils de l'éditeur ne promettent pas non plus de relecture", () => {
  for (const f of ["src/app/api/admin/analyze-session/route.ts", "src/app/api/admin/generate-plan/route.ts", "src/app/api/admin/coach-analyze/route.ts"]) {
    const m = code(f).match(RELU);
    assert.ok(!m, `${f} : l'invite promet une relecture (« ${m?.[0]} »)`);
  }
  assert.match(code("src/app/api/admin/analyze-session/route.ts"), /que l'éditeur de Pacevo publiera\./, "l'invite du plan d'analyze-session ne dit plus « que l'éditeur publiera »");
});

t("l'analyse de séance : la mention UNE fois, par la donnée, jamais recopiée dans le corps", () => {
  // Le panneau ajoute la mention pour toute analyse : si le corps la portait aussi, elle s'affichait deux fois.
  assert.doesNotMatch(code("src/app/api/admin/analyze-session/route.ts"), /body: `[^`]*\$\{mention\}/, "la mention est de nouveau recopiée dans le corps de l'analyse");
  const lib = { planMaj: "Plan mis à jour", seances: (n: number) => `${n} séances` };
  const [e] = construirePanneau([{ id: "a", type: "session_ai_analysis", title: "Analyse", body: "Belle séance.", read: false, created_at: "2026-11-30T08:00:00Z", ia: "true" }], lib);
  assert.equal(e.ia, true, "le panneau n'affiche plus la mention de l'analyse");
  assert.equal(e.corps, "Belle séance.", "le panneau modifie le corps de l'analyse");
  // Le corps de session_ai_analysis n'est lu QUE par le panneau : sinon une autre surface perdrait la mention.
  const lecteurs = fichiers("src").filter((f) => !f.includes("/admin/") && code(f).includes('"session_ai_analysis"')).sort();
  assert.deepEqual(lecteurs, ["src/lib/notifications/panneau.ts"], "une autre surface lit l'analyse : elle doit afficher la mention de la donnée");
});

console.log("\n=== RELECTURE DE 8dd14205 : LETTRE, INVITES COUREUR, PLAN MIXTE ===\n");

t("la lettre hebdo : résumés « rédigés par IA (Gemini) », en HTML (data-ai-generated) et en texte, 5 langues", () => {
  const art = { title: "Trouver son allure facile", source: "Canadian Running", link: "https://x.fr/a", resume: "Un résumé." };
  for (const lg of LANGUES_LETTRE) {
    const m = construireEmail(lg, [{ cle: "conseils", articles: [art] }], [], "https://x.fr/d", "https://x.fr");
    assert.match(m.html, /<p data-ai-generated="true"[^>]*>Un résumé\.<\/p>/, `${lg} : le résumé du modèle n'est plus marqué data-ai-generated`);
    // La mention, dans le pied HTML ET dans la version texte, dit IA et nomme le modèle.
    const pieds = [...m.html.matchAll(/<p data-ai-generated="true" style="margin:0 0 8px">([^<]*)<\/p>/g)].map((x) => x[1]);
    assert.equal(pieds.length, 1, `${lg} : la mention « rédigés par IA » manque au pied de la lettre (HTML)`);
    assert.match(pieds[0], IA); assert.match(pieds[0], /Gemini/);
    assert.match(m.texte, new RegExp(`${pieds[0].slice(0, 25).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`), `${lg} : la mention manque à la version texte`);
  }
  // « Rédigé par nos soins » / « produits automatiquement » sans dire IA : retirés.
  const src = code("src/lib/newsletter/email.ts");
  for (const re of [/rédigé par nos soins/, /written by us/, /stammt von uns/, /redactamos nosotros/, /redigido por nós/, /produits automatiquement/, /produced automatically/, /entstehen automatisch/, /se generan automáticamente/, /gerados automaticamente/]) {
    assert.doesNotMatch(src, re, `la lettre dit de nouveau ${re} au lieu de nommer l'IA`);
  }
});

t("aucune invite (src/lib/ai, src/app/api) ne fait du modèle « l'entraîneur » ou « le coach »", () => {
  // Tolérée : « Tu es une IA (Gemini) qui rédige avec les connaissances d'un entraîneur » (ne matche pas).
  const ROLE = /Tu es (l'|un |une |le )?(entra[iî]neur|coach)/i;
  const fautes = [...fichiers("src/lib/ai"), ...fichiers("src/app/api")]
    .flatMap((f) => { const m = code(f).match(ROLE); return m ? [`${f} : « ${m[0]} »`] : []; });
  assert.deepEqual(fautes, [], `invite qui fait jouer un humain : ${fautes.join(" | ")}`);
  // Et les cinq invites relues portent l'identité IA (changement MINIMAL : le reste des consignes est intact).
  const ID = /Tu es une IA \(Gemini\) qui rédige avec les connaissances d'un entraîneur de course à pied[^;]*; tu ne te présentes jamais comme une personne ni comme le coach de l'athlète\./g;
  for (const [f, n] of [["src/lib/ai/inviteAnalyse.ts", 1], ["src/lib/ai/bilanSemaine.ts", 1], ["src/lib/ai/coachContext.ts", 2], ["src/lib/ai/ajustement.ts", 1]] as const) {
    assert.equal((code(f).match(ID) ?? []).length, n, `${f} : l'identité « IA, jamais une personne ni le coach » manque`);
  }
});

t("le plan par e-mail (generate-plan) : la mention dans la langue du plan (français)", () => {
  assert.match(code("src/app/api/admin/generate-plan/route.ts"), /\$\{mentionPlanIaEnvoye\("fr"\)\}/, "la mention du plan suit de nouveau une autre langue que celle du plan");
});

t("panneau : un plan MIXTE dit « contient au moins une séance proposée par IA », 5 langues", () => {
  for (const l of LANGUES) {
    assert.match(MENTION_PLAN_IA_PARTIEL[l], IA); assert.match(MENTION_PLAN_IA_PARTIEL[l], /Gemini/);
    assert.match(MENTION_PLAN_IA_PARTIEL[l], /Contient au moins une|Includes at least one|Enthält mindestens eine|Incluye al menos una|Inclui pelo menos uma/, `${l} : la mention partielle ne dit plus « au moins une »`);
    assert.doesNotMatch(MENTION_PLAN_IA_PARTIEL[l], RELU);
  }
  const lib = { planMaj: "Plan mis à jour", seances: (n: number) => `${n} séances` };
  const L = (id: string, ia?: string) => ({ id, type: "coach_session", title: id, body: null, read: false, created_at: "2026-11-30T08:00:00Z", date: `2026-12-0${id.slice(-1)}`, ...(ia ? { ia } : {}) });
  const [mixte] = construirePanneau([L("s1", "true"), L("s2"), L("s3")], lib);
  assert.deepEqual([mixte.ia, mixte.iaPartiel], [true, true], "un plan mixte n'est plus signalé comme PARTIELLEMENT proposé par IA");
  const [tout] = construirePanneau([L("s1", "true"), L("s2", "true")], lib);
  assert.deepEqual([tout.ia, tout.iaPartiel], [true, false], "un plan entièrement proposé par IA est dit partiel");
  const [aucun] = construirePanneau([L("s1"), L("s2")], lib);
  assert.deepEqual([aucun.ia, aucun.iaPartiel], [false, false], "un plan calculé sans IA est marqué IA");
});

console.log("\n=== RELECTURE DE 0ee780b6 : GHOST RUNNER, LIBELLÉS, LETTRE, SUPPORT ===\n");

t("tout écran qui affiche le titre d'une séance du plan (`coach_session`) lit `data.ia`", () => {
  // Les lecteurs de `coach_session` hors moteur (src/lib/ai, src/lib/coach) et hors API.
  const lecteurs = [...fichiers("src/app"), ...fichiers("src/components"), ...fichiers("src/lib")]
    .filter((f) => !f.includes("/api/") && !f.startsWith("src/lib/ai/") && !f.startsWith("src/lib/coach/"))
    .filter((f) => code(f).includes('"coach_session"'));
  // N'écrit AUCUN texte de séance dans l'agenda (lib/calendrier/ics : liste blanche type + durée).
  const EXEMPTS = new Set(["src/lib/calendrier/flux.ts"]);
  const affichent = lecteurs.filter((f) => !EXEMPTS.has(f) && /subtitle|\.title\b/.test(code(f)));
  const sourds = affichent.filter((f) => !/ia(\?)?\s*===\s*true|data->>ia|estIa\(/.test(code(f)));
  assert.deepEqual(sourds, [], `écran qui affiche une séance sans lire data.ia : ${sourds.join(", ")}`);
  assert.ok(affichent.includes("src/app/dashboard/ghost-runner/page.tsx"), "le Ghost Runner n'est plus vu comme lecteur des séances");
  assert.match(code("src/components/ghost-runner/GhostRunner.tsx"), /\{s\.ia && <p data-ai-generated[^>]*>\{mentionPlanIa\(lang\)\}<\/p>\}/, "le Ghost Runner n'affiche plus la mention sous une séance proposée par IA");
  const ghost = code("src/components/ghost-runner/ghostI18n.tsx");
  for (const cle of ["co.title", "co.fallback", "co.sub"]) {
    const v = [...ghost.matchAll(new RegExp(`"${cle.replace(".", "\\.")}": "([^"]*)"`, "g"))].map((m) => m[1]);
    assert.equal(v.length, 5, `${cle} manque dans une langue`);
    for (const s of v) assert.ok(!/coach|entrenador|treinador|prescri/i.test(s), `« ${cle} » attribue de nouveau la séance à un coach : « ${s} »`);
  }
});

t("aucun libellé d'interface n'attribue au « coach » ce que fait le modèle (relire, réfléchir, regarder)", () => {
  const ATTRIBUE = /\b(le|the|der|el|o) (coach|entraîneur|entrenador|treinador) (relit|revoit|reviews|is reviewing|geht|revisa|revê|regarde|réfléchit|is thinking|is looking|is reading|überlegt|schaut|está (mirando|pensando|releyendo|leyendo)|está a (ver|pensar|reler|ler))/i;
  const fautes = [...fichiers("src/components"), ...fichiers("src/app"), ...fichiers("src/lib/i18n")]
    .filter((f) => !f.includes("/api/"))
    .flatMap((f) => { const m = code(f).match(ATTRIBUE); return m ? [`${f} : « ${m[0]} »`] : []; });
  assert.deepEqual(fautes, [], `libellé qui attribue au coach le travail de l'IA : ${fautes.join(" | ")}`);
});

t("la lettre n'affirme « résumé rédigé par IA » que s'il y a un résumé ; elle signale les titres traduits", () => {
  const sansResume = { title: "Un titre", source: "Le Monde", link: "https://x.fr/a", resume: null };
  for (const lg of LANGUES_LETTRE) {
    const m = construireEmail(lg, [{ cle: "une", articles: [sansResume] }], [], "https://x.fr/d", "https://x.fr");
    assert.doesNotMatch(m.html, /\((Gemini)/, `${lg} : la lettre sans résumé parle encore d'un résumé rédigé par IA (HTML)`);
    assert.doesNotMatch(m.texte, /\(Gemini/, `${lg} : la lettre sans résumé parle encore d'un résumé rédigé par IA (texte)`);
    // Un titre traduit par le modèle : mention en HTML (data-ai-generated) et en texte.
    const traduit = construireEmail(lg, [{ cle: "une", articles: [{ ...sansResume, titreTraduit: true }] }], [], "https://x.fr/d", "https://x.fr");
    const mentions = [...traduit.html.matchAll(/<p data-ai-generated="true" style="margin:0 0 8px">([^<]*)<\/p>/g)].map((x) => x[1]);
    assert.equal(mentions.length, 1, `${lg} : les titres traduits par IA ne sont plus signalés (HTML)`);
    assert.match(mentions[0], IA); assert.match(mentions[0], /Gemini/);
    assert.ok(traduit.texte.includes(mentions[0].replace(/&#39;/g, "'").slice(0, 20)), `${lg} : les titres traduits ne sont plus signalés (texte)`);
  }
  assert.match(code("src/app/api/newsletter/weekly/route.ts"), /copie\[x\.i\]\.title = out\[n\] as string; copie\[x\.i\]\.titreTraduit = true;/, "la tâche de la lettre ne marque plus les titres traduits");
});

t("les replis du support promettent « l'équipe », pas « une personne »", () => {
  const sup = code("src/lib/support/fallback.ts") + code("src/app/api/ai/support/route.ts");
  for (const re of [/une personne te répondra/, /a person will reply/, /Ein Mensch antwortet/, /te responderá una persona/, /uma pessoa vai responder/]) {
    assert.doesNotMatch(sup, re, `un repli promet de nouveau ${re}`);
  }
  assert.equal((sup.match(/l'équipe te répondra|the team will reply|Das Team antwortet dir|el equipo te responderá|a equipa vai responder-te/g) ?? []).length, 10, "les deux replis ne disent plus « l'équipe » dans les 5 langues");
});

console.log(`\n${ok} test(s) passé(s), ${ko} échec(s)`);
if (ko) process.exit(1);
