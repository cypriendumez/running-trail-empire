/**
 * L'APP N'AFFICHE QUE DES CHIFFRES QUI SE RECOMPTENT.
 *
 * Trois chiffres inventés — « 10k+ coureurs », « 4.9★ de note moyenne », « 98 % de
 * satisfaction » — avaient été retirés de la page d'accueil : la base compte UN profil,
 * et il n'existe ni note ni enquête de satisfaction. Personne n'était venu les retirer
 * du panneau des pages de CONNEXION et d'INSCRIPTION, qui portaient leur propre copie.
 * Ils y sont donc restés affichés, sur la page même où l'on demande une adresse et un
 * mot de passe, jusqu'au 20/08/2026.
 *
 * Deuxième défaut de la même famille : la durée de l'essai était recopiée à la main et
 * avait divergé en TROIS valeurs contradictoires — « 30 jours » à l'inscription,
 * « 7 jours » sur l'accueil, « 14 jours » dans les réglages. Seul `JOURS_ESSAI` fait foi.
 *
 * Ce test importe les sources plutôt que de les greper quand il le peut, et vérifie que
 * rien ne recopie ce qui doit venir d'un seul endroit.
 *
 *   npx tsx tests/chiffres.test.ts
 */
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync, existsSync } from "node:fs";
import { join, relative } from "node:path";
import { execSync } from "node:child_process";
import { CHIFFRES, CHIFFRES_AUTH } from "../src/lib/brand/stats";
import { LANGS } from "../src/lib/i18n/base";
import { refusReponse, REPONSE_MAX } from "../src/lib/avis/store";
import { JOURS_ESSAI } from "../src/lib/billing/access";
import { ARTICLES } from "../src/app/blog/articles";
import { ARTICLES_I18N } from "../src/app/blog/articlesI18n";
import { LEGAL } from "../src/app/legalI18n";
import { accesDe, peut } from "../src/lib/billing/access";
import { PRIX_AFFICHES, REMISE_ETUDIANTE_PCT } from "../src/lib/billing/prix";
import { LANDING } from "../src/components/landing/landingI18n";
import { AUTH } from "../src/components/auth/authI18n";
import { gunzipSync } from "node:zlib";
import { PLAFOND_JOUR } from "../src/lib/billing/aiQuota";
import { ATTRIBUTION_GARMIN, PAGES_ATTRIBUTION } from "../src/components/legal/attributionI18n";
import { liensStore } from "../src/lib/brand/stores";
import { estAdmin, adminsAutorises, emailEditeur, ADMIN_PAR_DEFAUT } from "../src/lib/admin/acces";
import { EDITEUR, HEBERGEUR_APP, PAYS_APP, SOUS_TRAITANTS } from "../src/lib/brand/editeur";
import { STATUT_A_COMPLETER, statutEditeur } from "../src/lib/brand/statutEditeur";
import { fournisseursActifs } from "../src/lib/auth/fournisseurs";
import { nomAffiche, refusDe, avisDe, litAvis, TEXTE_MIN } from "../src/lib/avis/store";
import { doitAfficher, refuser, reporter, lireEtat, REPORT_MS, momentFavorable } from "../src/lib/avis/invite";

const ROOT = join(import.meta.dirname, "..");
const SRC = join(ROOT, "src");

let passed = 0;
const fails: string[] = [];
function test(name: string, fn: () => void) {
  try { fn(); passed++; console.log(`  ✓ ${name}`); }
  catch (e) { fails.push(`${name} — ${(e as Error).message.split("\n")[0]}`); console.log(`  ✗ ${name}`); }
}

function fichiers(dir: string, out: string[] = []): string[] {
  for (const e of readdirSync(dir)) {
    const p = join(dir, e);
    if (statSync(p).isDirectory()) fichiers(p, out);
    else if (/\.tsx?$/.test(p)) out.push(p);
  }
  return out;
}
/** ⚠️ On ne coupe pas un « // » précédé de « : » — sinon les URL seraient tronquées. */
function sansCommentaires(src: string): string {
  return src
    .replace(/\/\*[\s\S]*?\*\//g, " ")
    .split("\n")
    .map((l) => l.replace(/(^|[^:])\/\/.*$/, "$1"))
    .join("\n");
}
const TOUS = fichiers(SRC).map((p) => ({
  rel: relative(SRC, p).replace(/\\/g, "/"),
  code: sansCommentaires(readFileSync(p, "utf8")),
}));

// ── Garde-fou du garde-fou ───────────────────────────────────────────────────
test("le scanner voit réellement le source", () => {
  assert.ok(TOUS.length > 100, `seulement ${TOUS.length} fichiers scannés`);
  for (const f of ["app/(accueil)/page.tsx", "components/auth/AuthShell.tsx", "components/auth/authI18n.ts"]) {
    assert.ok(TOUS.some((x) => x.rel === f), `${f} n'a pas été scanné`);
  }
});

// ── 1. Les chiffres inventés ne peuvent pas revenir ──────────────────────────
// Motifs volontairement larges : c'est la FORME du chiffre inventé qu'on interdit,
// pas une chaîne exacte qu'il suffirait de réécrire « 10 000+ » pour contourner.
const INVENTES: [RegExp, string][] = [
  [/\b10k\+/i,                         "« 10k+ coureurs » — la base compte UN profil"],
  [/\b4[.,]9\s*★/,                     "« 4,9 ★ » — aucune note n'existe dans l'app"],
  [/\b98\s*%/,                         "« 98 % de satisfaction » — aucune enquête n'existe"],
  [/\b\d[\d\s]*\+?\s*(coureurs actifs|active runners)\b/i, "un nombre d'utilisateurs inventé"],
];

test("aucun chiffre inventé n'est affiché", () => {
  const vus: string[] = [];
  for (const { rel, code } of TOUS) {
    for (const [motif, motif_txt] of INVENTES) {
      if (motif.test(code)) vus.push(`${rel} → ${motif_txt}`);
    }
  }
  assert.equal(vus.length, 0, `chiffre(s) invérifiable(s) affiché(s) :\n    ${vus.join("\n    ")}`);
});

// ── 2. Une seule source pour les chiffres vérifiables ────────────────────────
test("l'accueil et les pages d'auth lisent la MÊME source", () => {
  for (const f of ["app/(accueil)/page.tsx", "components/auth/AuthShell.tsx"]) {
    const x = TOUS.find((t) => t.rel === f)!;
    assert.ok(
      /from "@\/lib\/brand\/stats"/.test(x.code),
      `${f} n'importe plus lib/brand/stats — il a sûrement recopié les valeurs`,
    );
  }
});

test("les chiffres publiés sont ceux de la source", () => {
  // ⚠️ « 300+ MODÈLES » DOIT RESTER VRAI. Le chiffre qu'il a remplacé — « 10 min de
  // replanification » — annonçait la cadence DEMANDÉE au planificateur GitHub, jamais
  // celle obtenue : un passage toutes les ~100 minutes, mesuré sur leur API. Celui-ci se
  // recompte dans un fichier, et le test le recompte.
  const catalogue = JSON.parse(readFileSync("src/data/gear/chaussures.json", "utf8")) as Record<string, unknown>;
  const annonce = Number(String(CHIFFRES.modeles).replace(/\D/g, ""));
  assert.ok(Object.keys(catalogue).length >= annonce,
    `le site annonce ${CHIFFRES.modeles} modèles, le catalogue en compte ${Object.keys(catalogue).length}`);
  // Et l'arrondi doit rester PRUDENT : on n'annonce jamais plus qu'on n'a.
  assert.ok(annonce > 0 && annonce <= Object.keys(catalogue).length);

  assert.equal(CHIFFRES_AUTH.length, 2); // le troisième, les courses à venir, est compté en base ; « 7 j » retiré le 23/12/2026
  for (const v of CHIFFRES_AUTH) {
    assert.ok(Object.values(CHIFFRES).includes(v as never), `« ${v} » ne vient pas de CHIFFRES`);
    void 0;
  }
});

// ── 3. La durée d'essai ne se recopie pas ────────────────────────────────────
test("JOURS_ESSAI reste la seule définition de la durée d'essai", () => {
  assert.equal(typeof JOURS_ESSAI, "number");
  assert.ok(JOURS_ESSAI > 0 && JOURS_ESSAI < 60, `valeur improbable : ${JOURS_ESSAI}`);
});

test("aucune durée d'essai n'est écrite en dur dans un écran", () => {
  // Formulations d'essai des 5 langues, avec un nombre COLLÉ à la place du gabarit {n}.
  // ⚠️ Ne PAS accepter un simple « N jours de … » : « 4 jours de repos » n'est pas une
  // durée d'essai. Premier jet du test, trois faux positifs — c'était le test qui avait tort.
  const ecrit = /\b(\d+)[\s-]*(jours? (?:gratuits?|d'essai)|day[\s-]*free|days? free|Tage kostenlos|días? (?:gratis|de (?:prueba|la prueba))|dias? (?:grátis|do teste|de teste))/i;
  const vus: string[] = [];
  for (const { rel, code } of TOUS) {
    if (rel.startsWith("lib/billing/")) continue; // c'est LÀ que la durée se définit
    const m = code.match(ecrit);
    if (m) vus.push(`${rel} → « ${m[0].trim()} » (utiliser le gabarit {n} + JOURS_ESSAI)`);
  }
  assert.equal(vus.length, 0, `durée(s) d'essai recopiée(s) :\n    ${vus.join("\n    ")}`);
});

// ── 4. Aucune ancre interne ne vise le vide ──────────────────────────────────
// La barre et le menu mobile pointaient sur « #features » alors qu'aucune section ne
// portait cet identifiant : le clic changeait l'URL et ne défilait nulle part. Rien ne
// pouvait le voir — une ancre morte est du HTML parfaitement valide, le typage et le
// build passent. Seul un test qui CONFRONTE les deux listes l'attrape.
test("toute ancre interne vise un id qui existe", () => {
  const ancres = new Map<string, Set<string>>();
  const ids = new Set<string>();
  for (const { rel, code } of TOUS) {
    for (const m of code.matchAll(/href="#([A-Za-z][\w-]*)"/g)) {
      ancres.set(m[1], (ancres.get(m[1]) ?? new Set()).add(rel));
    }
    for (const m of code.matchAll(/\bid="([A-Za-z][\w-]*)"/g)) ids.add(m[1]);
  }
  assert.ok(ancres.size > 0, "aucune ancre trouvée — la regex ne mord plus");
  assert.ok(ids.size > 0, "aucun id trouvé — la regex ne mord plus");
  const mortes = [...ancres.entries()]
    .filter(([a]) => !ids.has(a))
    .map(([a, fs]) => `#${a} → ${[...fs].join(", ")}`);
  assert.equal(mortes.length, 0, `ancre(s) qui ne mènent nulle part :\n    ${mortes.join("\n    ")}`);
});

// ── 5. Aucune traduction d'article ne vise un slug inexistant ────────────────
// Le repli du blog est `trad ?? a` : une traduction dont le slug est mal orthographié
// n'est jamais trouvée, donc jamais affichée — et le bandeau « pas encore traduit »
// reste, alors que le texte existe. Rien ne le signale : ni le typage (les clés d'un
// Record sont des chaînes), ni le build, ni l'écran. C'est un travail perdu en silence.
test("chaque traduction d'article correspond à un article réel", () => {
  const slugs = new Set(ARTICLES.map((a) => a.slug));
  assert.ok(slugs.size >= 8, `seulement ${slugs.size} articles — la source ne se lit plus`);
  const orphelines: string[] = [];
  let total = 0;
  for (const [lg, parSlug] of Object.entries(ARTICLES_I18N)) {
    for (const slug of Object.keys(parSlug ?? {})) {
      total++;
      if (!slugs.has(slug)) orphelines.push(`${lg} → « ${slug} »`);
    }
  }
  assert.ok(total > 0, "aucune traduction trouvée — l'import ne mord plus");
  assert.equal(
    orphelines.length, 0,
    `traduction(s) rattachée(s) à un slug qui n'existe pas :\n    ${orphelines.join("\n    ")}\n` +
    `    → elles ne s'afficheront JAMAIS et le bandeau « pas encore traduit » restera.`,
  );
});

test("les mentions légales disent la même chose dans les 5 langues", () => {
  // ⚠️ Une page légale se remplit langue par langue, et c'est exactement là qu'on
  // s'arrête au milieu : j'ai renseigné l'hébergeur en fr/en/de, puis j'ai failli
  // publier es et pt avec leur marqueur « [POR COMPLETAR] » encore en place. Un visiteur
  // portugais aurait lu, sur la page qui l'informe de ses droits, une consigne interne
  // non remplie.
  //
  // La LCEN impose de nommer l'hébergeur. Vercel Inc. est vérifié dans la politique de
  // confidentialité de Vercel elle-même — pas déduit du fait qu'on déploie chez eux.
  // Les anciens marqueurs restent listés : réintroduire un trou à l'ancienne mode doit
  // encore être détecté, même si la fiche unique n'en produit plus qu'un seul.
  const MARQUEURS = /\[(À COMPLÉTER|TO BE COMPLETED|À RENSEIGNER|TO COMPLETE|AUSZUFÜLLEN|POR COMPLETAR|A PREENCHER)[^\]]*\]/g;

  for (const [lg, doc] of Object.entries(LEGAL)) {
    const tout = JSON.stringify(doc);
    assert.ok(tout.includes("Vercel Inc."), `l'hébergeur n'est pas nommé en ${lg}`);
    assert.ok(tout.includes("Covina, CA 91723"), `l'adresse de l'hébergeur manque en ${lg}`);
    assert.ok(tout.includes("contact@pacevo.fr"), `aucun contact d'éditeur en ${lg}`);

    // Un marqueur peut RESTER — le statut juridique, que seul l'éditeur connaît. Le test
    // n'en interdit aucun des deux états, il interdit tout AUTRE trou.
    //
    // ⚠️ ET IL DOIT ACCEPTER LE SITE UNE FOIS RENSEIGNÉ. Exiger « exactement un repère »
    // rendait `npm run verify` ROUGE le jour où `EDITEUR_STATUT` est posée — c'est-à-dire
    // sur un site enfin CONFORME. Un garde-fou qui punit la mise en conformité finit
    // désarmé : on aurait supprimé le test plutôt que le SIREN.
    const restants = tout.match(MARQUEURS) ?? [];
    const attendus = statutEditeur() === STATUT_A_COMPLETER ? 1 : 0;
    assert.equal(restants.length, attendus, `${restants.length} mentions à compléter en ${lg} : ${restants.join(" | ")}`);
    const premier = restants[0] ?? "";
    if (attendus) {
      assert.ok(
        /statut juridique|SIREN/i.test(premier),
        `le trou restant en ${lg} n'est pas le statut juridique : ${premier}`,
      );
      // Le repère vient d'UNE fiche : il doit être identique partout. Deux formulations
      // différentes voudraient dire que quelqu'un l'a recopié.
      assert.equal(premier, statutEditeur(), `le repère à compléter diverge en ${lg}`);
      assert.equal(premier, STATUT_A_COMPLETER, "le repère ne vient plus de la fiche unique");
    } else {
      // Renseigné : le statut déclaré doit RÉELLEMENT apparaître dans chaque langue.
      // Sans cela, « zéro repère » se confondrait avec « la mention a disparu ».
      assert.ok(tout.includes(statutEditeur()), `le statut déclaré n'apparaît pas en ${lg}`);
    }
  }
});

test("le statut légal se renseigne sans toucher au code", () => {
  // ⚠️ LE JOUR D'UNE CESSION, L'ACHETEUR DOIT POUVOIR PUBLIER SA PROPRE IDENTITÉ. Sans
  // cela il lui faudrait le dépôt, un développeur et un redéploiement — autrement dit
  // les mentions légales resteraient celles de l'ancien éditeur, ce qui ENGAGE celui-ci.
  // Même raisonnement que pour `ADMIN_EMAILS`.
  assert.equal(statutEditeur({ EDITEUR_STATUT: "Entrepreneur individuel — SIREN 123 456 789" }),
    "Entrepreneur individuel — SIREN 123 456 789");
  // ⚠️ MAIS ON NE PUBLIE QU'UNE VALEUR PLAUSIBLE : « oui » ou trois caractères
  // rempliraient la mention d'un statut qui n'en est pas un, et la page paraîtrait
  // complète tout en étant fausse — pire que le repère visible.
  for (const v of [undefined, "", "   ", "oui", "SA"])
    assert.equal(statutEditeur({ EDITEUR_STATUT: v }), STATUT_A_COMPLETER, `« ${v} » a été publié comme statut`);
  // Et les textes légaux ne doivent lire le statut que par la fiche unique.
  const legal = readFileSync("src/app/legalI18n.ts", "utf8");
  assert.ok(!/\[À COMPLÉTER/.test(legal), "le repère est recopié dans les textes légaux au lieu d'être importé");
});

test("chaque palier que la BASE accepte a un sens pour le code", () => {
  // ⚠️ DÉFAUT RÉEL, trouvé le 21/08/2026 en cherchant pourquoi le coach s'était tu.
  // `profiles.subscription_tier` n'est pas du texte libre : c'est un ENUM Postgres,
  // `create type subscription_tier as enum ('free', 'pro', 'elite')`. Le code, lui,
  // tenait sa propre liste de paliers payants — et `elite`, la valeur la plus haute du
  // schéma, n'y figurait pas. Un compte porté à ce palier retombait donc sur
  // « gratuit » : plus de plan, plus d'IA, et pour tout message « essai_expire ».
  //
  // Deux listes dans deux fichiers, aucune ne connaissant l'autre. Ce test les relie.
  const sql = readFileSync(join(ROOT, "supabase/migrations/001_initial_schema.sql"), "utf8");
  const m = sql.match(/create type subscription_tier as enum \(([^)]*)\)/i);
  assert.ok(m, "l'enum subscription_tier n'est plus déclaré là où ce test le cherche");
  const valeurs = [...m[1].matchAll(/'([^']+)'/g)].map((x) => x[1]);
  assert.ok(valeurs.length >= 2, `enum illisible : ${m[1]}`);

  // ⚠️ L'ASSERTION INVERSE, ajoutée le 21/08/2026 une fois le SQL passé. Le webhook Stripe
  // écrit le nom COMMERCIAL du palier (« starter », « premium »). Tant qu'ils manquaient
  // à l'enum, la base les refusait (22P02) : un client aurait payé, et son abonnement
  // n'aurait JAMAIS été enregistré — il serait resté verrouillé après paiement. Rien dans
  // le code ne reliait la liste des tarifs à celle des valeurs stockables.
  for (const formule of Object.keys(PRIX_AFFICHES)) {
    if (formule === "gratuit") continue; // « gratuit » se stocke sous le nom « free ».
    assert.ok(
      valeurs.includes(formule),
      `le palier VENDABLE « ${formule} » n'existe pas dans l'enum : un client le paierait sans que la base puisse l'enregistrer`,
    );
  }

  // Un compte assez ancien pour que l'essai soit fini : seul le palier décide encore.
  const vieux = "2020-01-01T00:00:00.000Z";
  for (const v of valeurs) {
    const etat = accesDe({ created_at: vieux, subscription_tier: v }).etat;
    if (v === "free") {
      assert.equal(etat, "gratuit", "« free » doit rester le palier gratuit");
    } else {
      assert.notEqual(
        etat, "gratuit",
        `le palier « ${v} » existe en base mais le code le traite comme gratuit — un compte porté à ce palier serait verrouillé`,
      );
    }
  }
});

test("l'attribution Garmin ne peut pas disparaître d'une vue de données", () => {
  // ⚠️ CE N'EST PAS UNE POLITESSE, C'EST UNE OBLIGATION CONTRACTUELLE. Pacevo lit tout
  // via l'API d'intervals.icu, dont les conditions (publiées le 23/10/2025) autorisent
  // explicitement l'usage COMMERCIAL — et posent une contrepartie à l'article 1.1 :
  // toute application qui affiche des informations dérivées de données Garmin doit
  // afficher l'attribution correspondante.
  //
  // Presque chaque activité de Pacevo vient d'une Garmin, et RIEN ne l'attribuait nulle
  // part. Le produit tournait donc hors des conditions du seul service dont il dépend —
  // exactement ce qu'un acheteur relève en due diligence.
  for (const lang of ["fr", "en", "de", "es", "pt"]) {
    const t = ATTRIBUTION_GARMIN[lang];
    assert.ok(t && t.length > 20, `mention absente ou trop courte en ${lang}`);
    // Le mot « Garmin » EST l'attribution : une phrase qui ne le nomme pas n'attribue rien.
    assert.match(t, /Garmin/, `la mention en ${lang} ne nomme pas Garmin`);
  }

  for (const rel of PAGES_ATTRIBUTION) {
    const src = readFileSync(join(ROOT, rel), "utf8");
    assert.match(src, /<AttributionGarmin/, `${rel} affiche des données sans attribution Garmin`);
  }
});

test("chaque logo annoncé par la page existe vraiment", () => {
  // ⚠️ CE TEST DISAIT L'INVERSE PENDANT UNE HEURE. Il interdisait tout logo de marque —
  // les fichiers avaient été retirés parce que citer un NOM est un usage nominatif admis
  // alors que reproduire un LOGO est encadré par la charte de chaque titulaire, Apple
  // étant le plus strict des sept. Cyprien a été informé du risque et a choisi de les
  // remettre : c'est son produit et sa décision, et le commentaire dans `app/(accueil)/page.tsx`
  // le dit pour que personne ne les retire « pour bien faire » sans lui en reparler.
  //
  // Ce qui reste utile à garder, en revanche : un `logo` qui pointe vers un fichier
  // absent n'échoue nulle part — il affiche une image cassée sur la page d'accueil, en
  // production, sans que rien ne bronche.
  //
  // ⚠️ LE SEUIL EST DESCENDU DE 5 À 4 LE 23/08/2026, avec Polar. Ce n'est pas un seuil
  // qu'on rabote à chaque retrait : il ne sert plus qu'à détecter une rangée qui se VIDE
  // (une regex cassée, un tableau écrasé). La composition exacte, elle, est figée ailleurs,
  // par `tests/synchro.crash.test.ts` — c'est LUI qui rougit si une marque entre ou sort.
  const landing = sansCommentaires(readFileSync(join(ROOT, "src/app/(accueil)/page.tsx"), "utf8"));
  const cites = [...landing.matchAll(/logo:\s*"([^"]+)"/g)].map((m) => m[1]);
  // 25/12/2026 (Cyprien : « mets les vrais logos ») : toute la rangée a le sien, sauf
  // l'Apple Watch, en toutes lettres (charte d'Apple). Une rangée moitié logos, moitié
  // texte est le défaut signalé.
  const pastilles = [...landing.slice(landing.indexOf("const SYNC:")).matchAll(/\{\s*nom:\s*"([^"]+)"([^}]*pousse:[^}]*)\}/g)]
    .filter((m) => !/appli:\s*true/.test(m[2]));
  assert.ok(pastilles.length >= 8, `seulement ${pastilles.length} pastille(s) lue(s)`);
  assert.deepEqual(pastilles.filter((m) => !/logo:/.test(m[2])).map((m) => m[1]), ["Apple Watch"],
    "une marque s'affiche en texte au milieu des logos");
  for (const f of cites) {
    assert.ok(
      existsSync(join(ROOT, "public/brands", f)),
      `la page d'accueil affiche « ${f} » mais le fichier n'existe pas : image cassée en production`,
    );
  }
  // ⚠️⚠️ CE TEST A ÉTÉ VERT SUR UN FICHIER EN LIGNE. Il affirmait « Vercel déploie ce que
  // git suit » et n'interrogeait donc que git. C'est FAUX pour la commande de déploiement
  // réellement utilisée sur ce projet : `vercel deploy --prod` téléverse le CONTENU DU
  // DISQUE, pas le contenu du dépôt.
  //
  // Mesuré en production le 23/08/2026, juste après avoir retiré Polar de la vitrine et
  // sorti son logo du suivi git :
  //     /brands/polar.svg  → HTTP 200   (non suivi par git, mais PRÉSENT sur le disque)
  //     /brands/strava.svg → HTTP 404   (non suivi ET absent du disque)
  // Le test était vert, et le logo d'une marque déposée qu'on n'affiche plus était servi
  // par le site. Sortir un fichier de git ne le retire PAS de la production : il faut le
  // supprimer du disque. (Et il ne revient pas tout seul — la crainte iCloud notée le
  // 21/08/2026 ne s'est pas vérifiée : strava.svg est bel et bien resté absent.)
  //
  // On vérifie donc les DEUX, puisque les deux chemins de déploiement existent : un build
  // Vercel depuis GitHub publie ce que git suit, la commande locale publie le disque.
  const suivis = execSync("git ls-files public/brands", { cwd: ROOT }).toString().trim().split("\n").filter(Boolean);
  // ⚠️ GÉNÉRALISÉ AU-DELÀ DE STRAVA le 23/08/2026, quand Polar a quitté la vitrine. Un
  // logo de marque retirée est un fichier de MARQUE DÉPOSÉE qu'on déploierait sans plus
  // rien afficher avec : aucun bénéfice, un risque inutile sur un site mis en vente. La
  // liste est nommée pour que le test reste lisible en cas d'échec.
  // « apple » le 30/11/2026 : la charte d'Apple interdit son logo sur un site (audit juridique).
  // « polar » en est sorti le 25/12/2026 : la marque et son logo sont de retour sur l'accueil.
  const RETIREES = ["strava", "apple"];
  for (const marque of RETIREES) {
    assert.ok(!suivis.some((f) => f.includes(marque)),
      `${marque}.svg est suivi par git : un build Vercel depuis GitHub le publierait alors que la marque a été retirée`);
    // LA MOITIÉ QUI MANQUAIT, et qui est celle qui compte pour `vercel deploy --prod`.
    const surLeDisque = readdirSync(join(ROOT, "public/brands")).filter((f) => f.includes(marque));
    assert.deepEqual(surLeDisque, [],
      `${marque}.svg est sur le disque : \`vercel deploy\` le téléverse, et il redevient accessible en ligne`);
  }
  for (const f of cites) {
    assert.ok(suivis.includes(`public/brands/${f}`), `« ${f} » n'est pas suivi par git : absent du déploiement`);
  }
});

test("la page « notre histoire » ne contient aucun chiffre invérifiable", () => {
  // ⚠️ C'EST LA PAGE OÙ LA TENTATION D'ENJOLIVER EST LA PLUS FORTE, et ce site a déjà
  // publié vingt-six témoignages inventés. Chaque chiffre affiché ici a été relevé le
  // 23/08/2026 dans le compte intervals.icu réel : 268 sorties, 2 786 km depuis le
  // 26/04/2025, et un 10 km en 33:58 le 04/04/2026.
  //
  // ⚠️ CE QUI A ÉTÉ ÉCARTÉ : un semi-marathon annoncé en 1 h 15. Aucune sortie entre
  // 20,5 et 21,7 km n'existe dans l'historique. Le chiffre est plausible au vu du 10 km,
  // mais invérifiable — et sur une page qu'un acheteur ira contrôler, un chrono
  // invérifiable à côté d'un chrono prouvé affaiblit les deux.
  const src = readFileSync(join(ROOT, "src/app/notre-histoire/histoireI18n.ts"), "utf8");
  // Les commentaires du fichier EXPLIQUENT pourquoi ce chrono est écarté et le citent
  // donc forcément : les retirer avant de chercher, sinon le test rougit sur sa propre
  // documentation — le projet s'est déjà fait prendre deux fois.
  const sansCom = src.replace(/\/\*[\s\S]*?\*\//g, " ").split("\n").filter((l) => !/^\s*\/\//.test(l)).join("\n");
  assert.ok(!/1\s?h\s?15/.test(sansCom), "« 1 h 15 » est revenu : ce chrono n'existe pas dans les données synchronisées");
  // ⚠️ ET LE PREMIER 10 KM VAUT 39:13, PAS 39:23. Cyprien a corrigé le chiffre après la
  // première rédaction. Le récit l'écrit en toutes lettres (« 39 minutes 13 ») et le
  // bloc de chiffres en abrégé (« 39:13 ») : vérifier une seule des deux formes laissait
  // l'autre dériver — la mutation « l'ancien chrono revient » restait verte.
  assert.ok(!/39:23|39 [A-Za-zéÀ-ÿ]+ 23/.test(sansCom), "l'ancien chrono 39:23 est revenu");
  const prose = (sansCom.match(/39 [A-Za-zéÀ-ÿ]+ 13/g) ?? []).length;
  assert.equal(prose, 5, `le chrono en toutes lettres apparaît ${prose} fois au lieu de 5`);
  // ⚠️ ET LE BLOC DE CHIFFRES NE DOIT PAS REVENIR SANS DÉCISION. Il a été retiré à la
  // demande de Cyprien : une page d'origine n'a pas besoin d'un tableau de bord. Le
  // remettre au détour d'une refonte de mise en page rétablirait des affirmations
  // chiffrées qu'il a explicitement voulu retirer.
  const pageSrc = readFileSync(join(ROOT, "src/app/notre-histoire/page.tsx"), "utf8");
  assert.ok(!/chiffres/.test(pageSrc.replace(/\{\/\*[\s\S]*?\*\/\}/g, " ").replace(/\/\*[\s\S]*?\*\//g, " ")),
    "le bloc de chiffres est revenu sur la page : il avait été retiré sur décision");
  assert.ok(!/33:58|2[  ,]?786/.test(sansCom), "les chiffres du bloc retiré sont revenus dans le dictionnaire");
  // Les cinq langues doivent porter les MÊMES chiffres : une traduction qui arrondit
  // « 2 786 » en « près de 3 000 » créerait deux vérités selon la langue du visiteur.
  //
  // ⚠️ LE BLOC DE CHIFFRES A ÉTÉ RETIRÉ le 23/08/2026, sur demande de Cyprien. Les
  // assertions qui comptaient « 33:58 », « 2 786 km », « 268 » et « 3 pays » ont donc
  // disparu avec lui — les garder aurait exigé la présence de valeurs que la page
  // n'affiche plus, et j'aurais été tenté de les remettre pour faire passer le test.
  // Un test ne dicte pas le contenu ; il garde ce que le contenu affirme.
  //
  // Ce qui reste vérifiable, et qui reste vérifié : le chrono du récit, sous ses DEUX
  // formes, et l'absence des chiffres écartés faute de preuve.
});
test("la page dit POURQUOI l'application existe, pas seulement qu'elle existe", () => {
  // ⚠️ C'EST LE CŒUR ARGUMENTAIRE DE LA PAGE, et il n'était couvert par aucun test :
  // la mutation « le premier marathon n'est plus dit » restait verte alors qu'elle
  // vidait le récit de sa raison d'être.
  //
  // Le fil est en trois temps, et chacun doit survivre à une relecture : pas de club
  // donc PAS D'ENTRAÎNEUR, l'envie de progresser quand même, et un PREMIER marathon qui
  // demande des séances précises là où la théorie générale ne suffit plus. Sans ces
  // trois-là, il ne reste qu'un parcours de coureur — sympathique, mais qui n'explique
  // rien du produit, et qui ne survivrait pas à la vente du site.
  const src = readFileSync(join(ROOT, "src/app/notre-histoire/histoireI18n.ts"), "utf8");
  const sansCom3 = src.replace(/\/\*[\s\S]*?\*\//g, " ").split("\n").filter((l) => !/^\s*\/\//.test(l)).join("\n");

  // ⚠️ COMPTES EXACTS, encore. « premier marathon » apparaît DEUX fois par langue : dans
  // le repère de l'étape ET dans la phrase qui l'explique. Un simple `includes` restait
  // vert quand la mutation vidait la phrase, puisque le repère subsistait. C'est la
  // quatrième fois que ce motif me piège : un `includes` ne prouve rien dès qu'une chaîne
  // apparaît plus d'une fois.
  const compte = (s: string) => (sansCom3.match(new RegExp(s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "g")) ?? []).length;
  const premierMarathon = { fr: "premier marathon", en: "first marathon", de: "erster Marathon", es: "primer maratón", pt: "primeira maratona" };
  for (const [lg, m] of Object.entries(premierMarathon)) {
    assert.equal(compte(m), 2, `${lg} : « ${m} » apparaît ${compte(m)} fois au lieu de 2 (le repère ET la phrase)`);
  }
  const sansCoach = { fr: "pas d'entraîneur", en: "no coach", de: "kein Trainer", es: "no hay entrenador", pt: "não há treinador" };
  for (const [lg, m] of Object.entries(sansCoach)) {
    assert.ok(compte(m) >= 1, `${lg} : l'absence d'entraîneur n'est plus dite (« ${m} » attendu)`);
  }
});
test("le crédit du photographe ne peut pas disparaître avec la photo", () => {
  // ⚠️ CYPRIEN AVAIT DEMANDÉ DE ROGNER LA SIGNATURE du photographe. Le droit d'auteur
  // sur une photographie appartient au PHOTOGRAPHE, pas au coureur qui y figure, et le
  // droit de paternité est inaliénable en droit français : effacer la signature est une
  // atteinte distincte de la simple reproduction. On affiche donc le crédit à la place.
  //
  // Ce test existe pour qu'un futur « nettoyage » de la mise en page ne le fasse pas
  // sauter en même temps que le recadrage : la photo et son crédit vivent ensemble.
  const page = readFileSync(join(ROOT, "src/app/notre-histoire/page.tsx"), "utf8");
  assert.match(page, /François Pix/, "le crédit du photographe a disparu de la page");
  assert.match(page, /<figcaption/, "le crédit doit être dans le flux, pas incrusté sur l'image");
  // ⚠️ ET LA PHOTO NE DOIT PAS ÊTRE RENDUE SANS VÉRIFIER QU'ELLE EXISTE : un `<img>` vers
  // un fichier absent affiche une image cassée en production sans qu'aucune erreur ne
  // remonte. Le projet a déjà eu ce défaut sur les logos de marques.
  // ⚠️ L'IMPORT STATIQUE A REMPLACÉ LE GARDE `existsSync`, et c'est mieux : si le fichier
  // disparaît, la COMPILATION échoue au lieu de déployer une image cassée en silence.
  // Échouer bruyamment vaut mieux qu'un carré vide en production.
  assert.match(page, /from "\.\.\/\.\.\/\.\.\/public\/cyprien-course\.jpg"/,
    "la photo n'est plus importée statiquement : une disparition du fichier ne casserait plus le build");
  // ⚠️ ET ELLE PASSE PAR `next/image`, sinon le navigateur télécharge le fichier source
  // en pleine résolution — 1,1 Mo de JPEG là où l'AVIF généré en pèse moins de cent Ko.
  assert.match(page, /from "next\/image"/, "la photo n'est plus optimisée par Next");
  assert.match(page, /sizes=/, "sans `sizes`, Next sert la plus grande variante même aux téléphones");
  // ⚠️ NEXT 16 IGNORE SILENCIEUSEMENT UNE QUALITÉ NON DÉCLARÉE. Constaté en production :
  // le composant demandait `quality={82}`, toutes les URL servies portaient `q=75`. Le
  // code affichait une intention que le serveur n'appliquait pas, et rien ne le signalait
  // — ni erreur, ni avertissement au build. Toute qualité utilisée dans une page doit
  // donc figurer dans `images.qualities` de `next.config`.
  const conf = readFileSync(join(ROOT, "next.config.ts"), "utf8");
  const demandees = [...page.matchAll(/quality=\{(\d+)\}/g)].map((m) => Number(m[1]));
  assert.ok(demandees.length > 0, "aucune qualité déclarée sur la photo");
  const autorisees = (conf.match(/qualities:\s*\[([^\]]*)\]/)?.[1] ?? "").split(",").map((x) => Number(x.trim()));
  for (const q of demandees) {
    assert.ok(autorisees.includes(q), `quality={${q}} est demandé mais absent de images.qualities : Next le ramènera à 75 sans le dire`);
  }
  // ⚠️ ET LE CADRAGE NE DOIT PAS ROGNER LA SIGNATURE. La première mise en page imposait
  // un cadre 16/9 avec `object-cover` ; la photo étant en 3/2, le recadrage mangeait le
  // haut et LE BAS — le coin exact où se trouve la signature du photographe. On aurait
  // supprimé le crédit par un choix de CSS après avoir refusé de le faire à la main.
  //
  // ⚠️ SUR LE CODE SEUL : le commentaire qui EXPLIQUE ce piège cite forcément
  // `object-cover`, et le test rougissait sur sa propre documentation. Cinquième fois.
  const pageSeule = page.replace(/\{\/\*[\s\S]*?\*\/\}/g, " ").replace(/\/\*[\s\S]*?\*\//g, " ");
  assert.ok(!/object-cover/.test(pageSeule), "un recadrage `object-cover` couperait la signature du photographe");
  assert.ok(!/aspect-\[16\/9\]/.test(pageSeule), "un cadre 16/9 rogne une photo 3/2 en haut et en bas");
  // ⚠️ LE SEUIL A CHANGÉ DE SENS AVEC `next/image`, et le garder à 1 Mo aurait été un
  // contresens. Ce fichier n'est plus ce que le visiteur télécharge : c'est la SOURCE
  // dont Next dérive les variantes AVIF/WebP à la taille réellement affichée. Une source
  // trop compressée dégraderait toutes les variantes ; une source démesurée (l'original
  // faisait 8,1 Mo et 8256 px) alourdirait le dépôt et les déploiements pour rien.
  // 2 Mo laisse la place à une source nette sans laisser passer un fichier d'appareil
  // photo brut. Le poids RÉELLEMENT servi se vérifie en production, pas ici.
  const photo = join(ROOT, "public/cyprien-course.jpg");
  if (existsSync(photo)) {
    const mo = statSync(photo).size / (1024 * 1024);
    assert.ok(mo < 2, `la source pèse ${mo.toFixed(1)} Mo : c'est un fichier d'appareil photo, pas une source web`);
  }
});
test("le Tour du Mont-Blanc est annoncé pour ce qu'il est : une randonnée", () => {
  // ⚠️ LE MOT « RANDONNÉE » N'EST PAS NÉGOCIABLE. Les cinq journées de juillet 2025 sont
  // enregistrées en type `Hike` dans intervals.icu, pas `Run`. Écrire « j'ai fait le
  // TMB » sur un site de course serait lu par n'importe quel coureur comme l'ultra-trail
  // de 170 km — un malentendu qui se retourne à la première vérification. Le trek se
  // défend seul : 6 087 m de dénivelé en cinq jours n'ont pas besoin d'emprunter le
  // prestige d'une course qui n'a pas été courue.
  const src = readFileSync(join(ROOT, "src/app/notre-histoire/histoireI18n.ts"), "utf8");
  const sansCom2 = src.replace(/\/\*[\s\S]*?\*\//g, " ").split("\n").filter((l) => !/^\s*\/\//.test(l)).join("\n");
  // Chaque langue doit qualifier la marche, avec son propre mot.
  // Chaque langue doit dire que le tour s'est fait À PIED, avec son propre mot. Un test
  // qui chercherait un seul terme ne tiendrait que par la parenté des langues latines et
  // laisserait passer l'allemand — c'est l'erreur déjà commise sur la désinscription.
  const motMarche = { fr: "à pied", en: "walked", de: "erwandert", es: "caminando", pt: "a caminhar" };
  for (const [lg, m] of Object.entries(motMarche)) {
    assert.ok(sansCom2.includes(m), `${lg} : le TMB n'est pas annoncé comme fait à pied (« ${m} » attendu)`);
  }
  // ⚠️ ET SURTOUT : AUCUN CHIFFRE DE DISTANCE OU DE DÉNIVELÉ SUR LE TMB.
  //
  // La première version affichait « 83 km, D+6 087 m » — le total des journées
  // ENREGISTRÉES. Cyprien a précisé qu'il avait fait le tour ENTIER sans tout
  // enregistrer : le chiffre sous-estimait donc la réalité tout en ayant l'air d'une
  // mesure exacte. Le pire des deux mondes, et exactement le genre de chiffre qu'un
  // acheteur recoupe.
  //
  // On ne le remplace pas non plus par les ~170 km du tour officiel : ce serait une
  // donnée d'ITINÉRAIRE présentée comme une mesure personnelle. Ce qui est attesté par
  // ses propres traces GPS, ce sont les trois pays traversés — et c'est tout.
  assert.ok(!/6[  ,]?087/.test(sansCom2), "le dénivelé partiel du TMB est revenu : il sous-estime un tour fait en entier");
  assert.ok(!/83\s?(?:km|kilom)/.test(sansCom2), "le kilométrage partiel du TMB est revenu");
  assert.ok(!/170\s?(?:km|kilom)/.test(sansCom2), "les 170 km du tour officiel ne sont pas une mesure personnelle");
  // ⚠️ LA DURÉE EST DITE EN JOURS, ET IDENTIQUE DANS LES CINQ LANGUES. Elle est passée
  // d'« une semaine » à « quatre jours » le 24/08/2026, sur correction de Cyprien. Une
  // langue qui garderait l'ancienne formulation raconterait un autre voyage — et c'est
  // typiquement ce qui survit à une correction faite langue par langue.
  const duree = [/quatre jours de marche/, /four days on foot/, /vier Tagen zu Fuß/,
                 /cuatro días a pie/, /quatro dias a pé/];
  for (const d of duree) {
    assert.match(sansCom2, d, `une langue n'annonce pas quatre jours (${d.source})`);
  }
  assert.ok(!/une semaine de marche|a week on foot|einer Woche zu Fuß|una semana a pie|numa semana a pé/.test(sansCom2),
    "l'ancienne durée « une semaine » est revenue dans une langue");
  // Les trois pays, eux, sont attestés : Saint-Gervais, Courmayeur, Orsières.
  for (const lieu of ["Saint-Gervais", "Courmayeur", "Orsières"]) {
    const n = (sansCom2.match(new RegExp(lieu, "g")) ?? []).length;
    assert.equal(n, 5, `« ${lieu} » apparaît ${n} fois au lieu de 5 : une langue a perdu l'itinéraire attesté`);
  }
});
test("la newsletter n'explique plus sa politique éditoriale à ses abonnés", () => {
  // Retirée le 24/08/2026 sur demande de Cyprien : « Chaque titre renvoie chez l'éditeur
  // — on ne recopie aucun article » explique une règle interne dont l'abonné n'a que
  // faire, en plein chapô. La règle, elle, tient toujours : les titres restent des liens.
  const src = readFileSync(join(ROOT, "src/lib/newsletter/email.ts"), "utf8");
  const chapos = [...src.matchAll(/chapo:\s*"((?:[^"\\]|\\.)*)"/g)].map((m) => m[1]);
  assert.equal(chapos.length, 5, `${chapos.length} chapô(s) trouvé(s), 5 langues attendues`);
  for (const c of chapos) {
    assert.ok(!/recopie|reproduc|reproduz|wieder/i.test(c), `la phrase éditoriale est revenue : « ${c} »`);
    assert.ok(c.trim().length > 8, `chapô vide ou tronqué : « ${c} »`);
  }
  // ⚠️ La même phrase avait SURVÉCU dans l'accusé d'inscription (« — on ne recopie aucun
  // article » au bout de son deuxième paragraphe, dans les cinq langues) : retirée d'un
  // message le 24/08, elle est restée dans l'autre jusqu'au 11/09. Le test garde les deux.
  const accuse = readFileSync(join(ROOT, "src/lib/newsletter/confirmation.ts"), "utf8");
  const p2 = [...accuse.matchAll(/p2:\s*"((?:[^"\\]|\\.)*)"/g)].map((m) => m[1]);
  assert.equal(p2.length, 5, `${p2.length} paragraphe(s) p2 trouvé(s) dans l'accusé, 5 langues attendues`);
  for (const c of p2) {
    // « wieder » seul attraperait « wiederkehrende » (récurrent), qui est légitime :
    // on vise la tournure « wir geben keinen Artikel wieder ».
    assert.ok(!/recopie|reproduc|reproduz|Artikel wieder|wiedergeb/i.test(c), `la phrase éditoriale est revenue dans l'accusé : « ${c} »`);
    assert.ok(/éditeur|publisher|Verlag|medio|editor/.test(c), `l'accusé ne dit plus que les titres mènent chez l'éditeur : « ${c} »`);
  }
});
test("les graphiques du tableau de bord occupent la hauteur que la grille leur donne", () => {
  // ⚠️ MESURÉ DANS LE NAVIGATEUR, PAS SUPPOSÉ, le 31/08/2026 sur de vraies données.
  // La grille étire toutes les cartes d'une rangée à la hauteur de la plus
  // grande. Deux graphiques étaient figés en pixels — 80 px pour la VFC, 140 pour
  // l'activité — et laissaient respectivement 51 et 36 px de blanc sous eux. Une courbe
  // de VFC sur quatorze jours haute de 80 px n'est pas lisible, et c'est pourtant le seul
  // contenu de sa carte : le vide et l'illisibilité avaient la même cause.
  //
  // Total du blanc mesuré sur la grille : 193 px avant, 48 après.
  //
  // Depuis le 22/09/2026 les deux graphiques sont en SVG nu (MiniGraphes.tsx, plus de
  // recharts) : ils remplissent leur conteneur (`h-full w-full`) — le plancher et la
  // hauteur libre restent portés par le conteneur, comme avant.
  const ui = sansCommentaires(readFileSync(join(ROOT, "src/components/dashboard/BentoDashboard.tsx"), "utf8"));
  const figes = [...ui.matchAll(/<(?:ResponsiveContainer|MiniAire|MiniBarres)[^>]*height=\{(\d+)\}/g)].map((m) => m[1]);
  assert.deepEqual(figes, [],
    `${figes.length} graphique(s) à hauteur figée (${figes.join(", ")}px) : ils laisseront du blanc dès que la rangée sera plus haute`);
  // Chaque conteneur en hauteur libre doit avoir un plancher, sinon il s'écrase à zéro
  // quand la rangée est courte — sur téléphone, où chaque carte est seule sur sa ligne.
  const libres = (ui.match(/<(?:MiniAire|MiniBarres) /g) ?? []).length;
  const planchers = (ui.match(/min-h-\[\d+px\][^"]*flex-1|flex-1[^"]*min-h-\[\d+px\]/g) ?? []).length;
  assert.ok(libres >= 2, `seulement ${libres} graphique(s) en hauteur libre`);
  assert.ok(planchers >= libres, `${libres} graphiques libres pour ${planchers} plancher(s) : un graphique peut s'écraser à zéro`);
  const mini = sansCommentaires(readFileSync(join(ROOT, "src/components/dashboard/MiniGraphes.tsx"), "utf8"));
  assert.ok(/className="h-full w-full"/.test(mini) && /className="flex h-full w-full flex-col"/.test(mini), "un mini-graphique ne remplit plus son conteneur");
});
test("le lanceur du Bureau ouvre les adresses que le code utilise vraiment", () => {
  // ⚠️ UN RACCOURCI QUI OUVRE UN SITE MORT EST PIRE QUE PAS DE RACCOURCI. Les adresses
  // du lanceur macOS sont écrites à la main dans un script AppleScript, hors du champ du
  // compilateur : rien ne les relie au reste du projet. Le jour d'un changement de
  // domaine ou de projet Supabase, elles pointeraient dans le vide sans que rien ne le
  // signale — et Cyprien découvrirait le problème en cliquant.
  const chemin = join(ROOT, "outils/pacevo-liens.applescript");
  if (!existsSync(chemin)) return; // le lanceur est optionnel : son absence n'est pas un défaut
  const script = readFileSync(chemin, "utf8");

  // 1. L'adresse de l'application doit être celle que le code sert par défaut.
  const parDefaut = readFileSync(join(ROOT, "src/lib/notify/planReady.ts"), "utf8")
    .match(/NEXT_PUBLIC_APP_URL \|\| "([^"]+)"/)?.[1];
  assert.ok(parDefaut, "impossible de lire l'adresse par défaut du projet");

  // 2. Le projet Supabase doit être celui de la configuration, pas un ancien.
  // ⚠️ `.env.local` n'existe que sur le poste de Cyprien : un clone neuf (la routine
  // cloud du blog, le 21/09/2026) n'a ni le fichier ni le lanceur AppleScript qui va
  // avec. Sans le fichier, cette vérification-là n'a pas de référence — on la saute en
  // le disant, et les autres assertions du test tournent quand même.
  const envLocal = join(ROOT, ".env.local");
  const ref = existsSync(envLocal)
    ? readFileSync(envLocal, "utf8").match(/NEXT_PUBLIC_SUPABASE_URL=https:\/\/([a-z0-9]+)\.supabase\.co/)?.[1]
    : null;
  if (!existsSync(envLocal)) console.log("     (pas de .env.local : référence Supabase du lanceur non vérifiée)");
  else assert.ok(ref, "impossible de lire la référence du projet Supabase");

  // 3. Toutes les adresses sont en HTTPS et sans espace : une URL malformée dans un
  //    AppleScript échoue silencieusement, la fenêtre se ferme sans rien ouvrir.
  //
  // ⚠️ ON VÉRIFIE CHAQUE ADRESSE, PAS LA PRÉSENCE DU DOMAINE. Première version :
  // `script.includes(parDefaut)`. Le domaine apparaît SIX fois dans le fichier (site,
  // admin, compta, histoire, et deux fois dans la liste « ouvrir tout ») : en changer une
  // seule laissait le test vert. Vérifié par mutation. Septième fois que ce piège
  // m'attrape dans ce projet — un motif présent N fois ne rougit que si les N tombent.
  const toutes = [...script.matchAll(/"(https:\/\/[^"]*)"/g)].map((m) => m[1]);
  assert.ok(toutes.length >= 12, `seulement ${toutes.length} adresse(s) dans le lanceur`);
  for (const u of toutes) {
    assert.match(u, /^https:\/\/\S+$/, `adresse malformée dans le lanceur : « ${u} »`);
    // Toute adresse Pacevo doit viser le domaine que le code sert par défaut.
    // ⚠️ « vercel.app » OU « pacevo.fr » : le 13/09/2026 le domaine servi est devenu
    // pacevo.fr et l'adresse Vercel redirige. Ne tester que l'une des deux laisserait
    // passer un lanceur resté sur l'autre.
    if (/vercel\.app|pacevo\.(fr|app)/.test(u)) {
      assert.ok(u.startsWith(parDefaut!), `« ${u} » ne vise pas ${parDefaut}`);
    }
    // Toute adresse Supabase doit viser le projet de la configuration.
    if (ref && /supabase\.com/.test(u)) {
      assert.ok(u.includes(ref), `« ${u} » ouvre un autre projet que ${ref}`);
    }
  }
});
test("la page « notre histoire » est atteignable depuis les deux barres de navigation", () => {
  // ⚠️ LE SITE A DEUX EN-TÊTES DISTINCTS, et c'est le piège de cette page : la landing
  // dessine sa propre barre (elle a un hero transparent), les autres pages utilisent
  // `SiteHeader`. N'en modifier qu'un laisse la page invisible depuis l'accueil — soit
  // exactement la page que personne ne trouvera.
  for (const f of ["src/components/layout/SiteHeader.tsx", "src/app/(accueil)/page.tsx"]) {
    assert.match(readFileSync(join(ROOT, f), "utf8"), /\/notre-histoire/, `${f} ne mène pas à la page`);
  }
  // La landing a AUSSI un menu mobile, listé séparément : deux occurrences attendues.
  const landing = readFileSync(join(ROOT, "src/app/(accueil)/page.tsx"), "utf8");
  const n = (landing.match(/\/notre-histoire/g) ?? []).length;
  assert.ok(n >= 2, `seulement ${n} lien sur l'accueil : le menu mobile ou le menu bureau a été oublié`);
  // Le libellé doit exister dans les cinq langues des DEUX dictionnaires.
  for (const f of ["src/components/layout/chromeI18n.ts", "src/components/landing/landingI18n.ts"]) {
    const d = readFileSync(join(ROOT, f), "utf8");
    const n2 = (d.match(/story:\s*"/g) ?? []).length;
    assert.ok(n2 >= 5, `${f} : ${n2} libellé(s) de nav sur 5 langues`);
  }
});
test("aucun avis de consommateur n'est fabriqué", () => {
  // ⚠️ LE DÉFAUT LE PLUS GRAVE TROUVÉ SUR CE SITE, et il était en ligne. La page /avis
  // publiait VINGT-SIX témoignages entièrement inventés — prénoms, dates, notes, et des
  // faits chiffrés dans le corps du texte (« m'a fait gagner 4 minutes sur mon semi »,
  // « il m'a prédit 48:23, j'ai fini en 48:41 ») — surmontés de quatre compteurs du même
  // bois : 4,9 de note moyenne, 26 avis, 92 % de 5 étoiles. Le titre promettait « leurs
  // retours, sans filtre ».
  //
  // Publier de faux avis de consommateurs est une pratique commerciale réputée trompeuse
  // EN TOUTES CIRCONSTANCES depuis la directive (UE) 2019/2161, transposée à l'article
  // L121-4 du code de la consommation. Ce n'est pas une zone grise : la pratique est
  // listée, et la sanction relève de l'article L132-2.
  //
  // Les mêmes trois chiffres — « 4,9 ★ », « 98 % de satisfaction » — avaient DÉJÀ été
  // retirés de la page d'accueil et des pages d'auth. Personne n'était allé voir /avis.
  const avis = sansCommentaires(readFileSync(join(ROOT, "src/app/avis/page.tsx"), "utf8"));

  // La forme d'un témoignage noté : un nom, une note, un texte. Interdite tant qu'aucun
  // avis réel n'est stocké — le jour où il y en aura, ils viendront de la base, pas d'un
  // tableau écrit à la main dans le source.
  assert.ok(!/\bstars\s*:/.test(avis), "des témoignages notés sont revenus dans le source de /avis");
  assert.ok(!/\bname\s*:\s*"[^"]+"\s*,\s*(stars|rating)/.test(avis), "un avis nominatif est écrit en dur");

  /**
   * ⚠️ CE QUI EST INTERDIT A CHANGÉ DE NATURE, PAS DE SÉVÉRITÉ (17/09/2026).
   *
   * Une note moyenne existe désormais sur la page. Ce n'est pas un retour en arrière :
   * elle est CALCULÉE sur les lignes réellement lues en base et ne s'affiche que s'il y
   * en a — exactement ce que le commentaire ci-dessus autorisait (« le jour où il y en
   * aura, ils viendront de la base, pas d'un tableau écrit à la main »).
   *
   * Le premier jet de ce test interdisait des MOTS (« note moyenne », « Bewertung »).
   * C'était trop grossier dans un sens et trop faible dans l'autre : le libellé allemand
   * « aus 3 Bewertungen » le faisait rougir alors que rien n'était inventé, tandis qu'un
   * « 4,9 » écrit en dur sous une autre formulation passait. Ce qui est trompeur au sens
   * de la directive (UE) 2019/2161, c'est le CHIFFRE FABRIQUÉ — pas le mot qui l'annonce.
   */
  const chiffresEnDur: string[] = [];
  for (const m of avis.matchAll(/([0-9]+[.,][0-9])\s*(\/\s*5|★|étoiles|stars)/gi)) chiffresEnDur.push(m[0]);
  for (const m of avis.matchAll(/\b(\d{1,3})\s*%\s*(de\s*)?(5\s*étoiles|satisfaction|5\s*stars)/gi)) chiffresEnDur.push(m[0]);
  assert.deepEqual(chiffresEnDur, [],
    `note(s) ou pourcentage(s) écrits en dur dans /avis : ${chiffresEnDur.join(" · ")}`);

  // Le taux de satisfaction, lui, ne revient PAS : rien dans l'application ne le calcule.
  assert.ok(!/satisfaction/i.test(avis), "un taux de satisfaction est affiché alors que rien ne le calcule");

  // Et si une moyenne est affichée, elle DOIT venir des lignes lues en base.
  if (/moyenne/.test(avis)) {
    assert.match(avis, /publies\.reduce\(/,
      "une moyenne est affichée sans être calculée sur les avis lus en base");
  }
});

test("aucun badge ne promet une application qui n'existe pas", () => {
  // ⚠️ MÊME FAUTE QUE LES FAUX AVIS, sous une autre forme : un badge « Télécharger dans
  // l'App Store » affiché avant publication mène à une page d'erreur. Il ne s'affiche
  // donc que si l'adresse est renseignée, et chaque boutique est indépendante — publier
  // d'abord sur Google Play doit montrer le badge Google seul.
  assert.deepEqual(liensStore({}), { ios: null, android: null }, "sans adresse, aucun badge");
  assert.deepEqual(liensStore({ NEXT_PUBLIC_APP_STORE_URL: "" }), { ios: null, android: null });
  // Une valeur qui n'est pas une adresse ne doit pas produire un lien : un `href` vide
  // ou relatif renverrait le visiteur sur le site lui-même, ce qui est pire que rien.
  assert.equal(liensStore({ NEXT_PUBLIC_APP_STORE_URL: "bientôt" }).ios, null, "un texte n'est pas un lien");
  assert.equal(liensStore({ NEXT_PUBLIC_PLAY_STORE_URL: "/telecharger" }).android, null, "un chemin relatif n'est pas un lien");

  const l = liensStore({
    NEXT_PUBLIC_APP_STORE_URL: "https://apps.apple.com/app/id123",
    NEXT_PUBLIC_PLAY_STORE_URL: "https://play.google.com/store/apps/details?id=app.pacevo",
  });
  assert.equal(l.ios, "https://apps.apple.com/app/id123");
  assert.equal(l.android, "https://play.google.com/store/apps/details?id=app.pacevo");
  // Indépendance des deux boutiques.
  assert.equal(liensStore({ NEXT_PUBLIC_PLAY_STORE_URL: "https://play.google.com/x" }).ios, null);
});

test("la liste de grossièretés ne part pas dans le navigateur", () => {
  // ⚠️ DÉFAUT MESURÉ SUR LE BUILD, pas supposé. En branchant le filtre sur les avis,
  // `lib/avis/store` s'est mis à importer `lib/social/moderation` — or le formulaire, qui
  // est un composant CLIENT, importait `store` pour deux constantes de longueur. Résultat
  // vérifié dans `.next/static/chunks/…js` : les 106 racines surveillées, insultes
  // racistes comprises, en clair dans le JavaScript public du site.
  //
  // Ce n'est pas une faille — le refus s'applique côté serveur, connaître la liste ne le
  // contourne pas. C'est un fichier de slurs consultable par n'importe qui dans le bundle
  // d'un site mis en vente. Le tree-shaking ne l'enlève pas : `moderation.ts` construit un
  // `Set` au chargement du module, effet de bord qu'un bundler n'a pas le droit de retirer.
  //
  // ⚠️ ON TESTE LE GRAPHE D'IMPORTS, PAS LE BUILD. Lire `.next/static` rendrait le test
  // vert-aveugle partout où le build n'a pas encore tourné — c'est-à-dire pendant
  // `npm run verify`, qui passe AVANT `npm run build`.
  const SRC = join(ROOT, "src");
  const lire = (f: string) => readFileSync(f, "utf8");
  const resoudre = (depuis: string, spec: string): string | null => {
    const base = spec.startsWith("@/") ? join(SRC, spec.slice(2))
      : spec.startsWith(".") ? join(depuis, "..", spec) : null;
    if (!base) return null;                       // paquet npm : hors du graphe du projet
    for (const suf of [".ts", ".tsx", "/index.ts", "/index.tsx"]) {
      if (existsSync(base + suf)) return base + suf;
    }
    return existsSync(base) && statSync(base).isFile() ? base : null;
  };
  const importsDe = (f: string): string[] =>
    [...lire(f).matchAll(/from\s+["']([^"']+)["']/g)]
      .map((m) => resoudre(f, m[1])).filter((x): x is string => !!x);

  // Tous les composants clients, puis tout ce qu'ils atteignent transitivement.
  const tousLesFichiers = (dir: string, out: string[] = []): string[] => {
    for (const nom of readdirSync(dir)) {
      const c = join(dir, nom);
      if (statSync(c).isDirectory()) tousLesFichiers(c, out);
      else if (/\.tsx?$/.test(nom)) out.push(c);
    }
    return out;
  };
  const clients = tousLesFichiers(SRC).filter((f) => /^\s*["']use client["']/.test(lire(f)));
  assert.ok(clients.length > 20, `seulement ${clients.length} composants clients trouvés — la détection est cassée`);

  const atteints = new Set<string>();
  const pile = [...clients];
  while (pile.length) {
    const f = pile.pop()!;
    if (atteints.has(f)) continue;
    atteints.add(f);
    for (const dep of importsDe(f)) if (!atteints.has(dep)) pile.push(dep);
  }
  // Preuve que la marche fonctionne : sans elle, un graphe vide passerait au vert.
  assert.ok(atteints.has(join(SRC, "lib/avis/bornes.ts")),
    "le parcours du graphe n'atteint même pas `lib/avis/bornes` : la résolution d'imports est cassée");

  const fautif = join(SRC, "lib/social/moderation.ts");
  assert.ok(!atteints.has(fautif),
    "un composant client atteint `lib/social/moderation` : ses 106 racines partiront dans le bundle public");
});

test("un avis grossier est refusé, dans les six langues du filtre", () => {
  // Décision de Cyprien le 23/08/2026 : le filtre de `lib/social/moderation`, qui ne
  // servait qu'au fil communautaire, s'applique désormais aux avis. Avant, une insulte
  // n'était arrêtée que par la relecture manuelle — donc jamais si elle était approuvée
  // vite ou en série.
  const long = (mot: string) => `${mot} ${"a".repeat(TEXTE_MIN)}`;   // franchit la longueur minimale
  for (const [langue, mot] of [
    ["fr", "connard"], ["en", "fuck"], ["es", "gilipollas"],
    ["de", "arschloch"], ["pt", "caralho"], ["it", "stronzo"],
  ] as const) {
    const r = refusDe(5, long(mot));
    assert.ok(r, `« ${mot} » (${langue}) passe le filtre des avis`);
    assert.match(r!, new RegExp(mot, "i"), `le refus doit NOMMER le mot : un refus sans motif passe pour un bug`);
  }
});

test("le filtre des avis ne refuse pas un texte honnête, ni un avis simplement négatif", () => {
  // ⚠️ LES DEUX MOITIÉS DU CONTRAT, et la seconde est la plus importante juridiquement.
  //
  // 1. LE PROBLÈME DE SCUNTHORPE. « connexion » contient « con », « assez » contient
  //    « ass », « députe » contient « pute ». Un athlète dont l'avis sincère est refusé
  //    à cause de « super connexion GPS » ne recommence pas : il s'en va.
  for (const texte of [
    "Super connexion GPS avec ma montre, tout remonte sans que j'y pense.",
    "J'en ai assez fait cette semaine, le plan s'est adapté tout seul, bravo.",
    "Le député local court aussi avec, il paraît. Application vraiment bien pensée.",
  ]) {
    assert.equal(refusDe(5, texte), null, `texte honnête refusé à tort : « ${texte} »`);
  }
  // 2. UN AVIS NÉGATIF POLI DOIT PASSER. Refuser une critique argumentée tomberait sous
  //    la même interdiction que fabriquer de faux avis — directive (UE) 2019/2161. Le
  //    filtre porte sur les MOTS, jamais sur la note ni sur le fond.
  const dur = "Plan trop dur pour un débutant, j'ai fini blessé au bout de trois semaines.";
  assert.equal(refusDe(1, dur), null, "un avis d'une étoile, dur mais poli, doit passer");
  assert.equal(refusDe(1, "x".repeat(TEXTE_MIN)), null, "la note ne doit jamais entrer dans le refus");
});

test("les contournements évidents ne passent pas non plus", () => {
  // ⚠️ LE PIÈGE QUE J'AI FAILLI LAISSER. `premierGrosMot` seul aurait suffi à nommer le
  // mot fautif — mais il ne recolle PAS les lettres espacées. Brancher cette seule
  // fonction aurait laissé passer « m e r d e », le contournement le plus évident qui
  // soit, sans que rien ne le signale. D'où l'appel à `contientGrosMot` en amont.
  for (const ruse of ["c0nnard", "puuuutain", "f*ck", "CONNARD", "çonnard"]) {
    assert.ok(refusDe(5, `${ruse} ${"a".repeat(TEXTE_MIN)}`), `« ${ruse} » passe le filtre`);
  }
  assert.ok(refusDe(5, `m e r d e ${"a".repeat(TEXTE_MIN)}`),
    "les lettres espacées passent : `contientGrosMot` n'est pas appelé");
});

test("écrire un avis exige un compte, et rien ne le vérifiait", () => {
  // ⚠️ CE GARDE-FOU N'ÉTAIT PROTÉGÉ PAR AUCUN TEST — trouvé le 23/08/2026 en répondant à
  // « il faut bien un compte pour publier un avis ? ». Oui : `/api/avis` refuse toute
  // soumission anonyme (vérifié en production, HTTP 401 sur GET comme sur POST). Mais les
  // tests existants ne couvraient que la VALIDATION du contenu — note bornée, texte
  // détouré, `publie` forcé à faux. Supprimer les trois lignes qui exigent une session
  // les aurait tous laissés au vert, et ouvert la page d'avis à n'importe qui.
  //
  // Ce que ça coûterait : la page promet « n'afficher que des avis de personnes ayant
  // réellement un compte ». Publier de faux avis de consommateurs est une pratique
  // commerciale trompeuse EN TOUTES CIRCONSTANCES depuis la directive (UE) 2019/2161 —
  // c'est le défaut le plus grave jamais trouvé sur ce site, et il y était déjà une fois.
  //
  // ⚠️ ANCRAGE : on isole le CORPS de chaque méthode, pas le fichier. Un `if (!user)`
  // présent dans le GET aurait sinon couvert un POST laissé ouvert — c'est exactement
  // l'erreur « un motif présent N fois ne rougit que si les N disparaissent ».
  const corpsDe = (code: string, methode: string): string => {
    const i = code.indexOf(`export async function ${methode}(`);
    if (i < 0) return "";
    const j = code.indexOf("\nexport async function", i + 1);
    return code.slice(i, j < 0 ? undefined : j);
  };
  // Les DEUX portes : les témoignages du site, et les avis sur les parcours.
  const PORTES: [string, string[]][] = [
    ["src/app/api/avis/route.ts", ["GET", "POST"]],
    ["src/app/api/community/reviews/route.ts", ["POST"]],
  ];
  for (const [chemin, methodes] of PORTES) {
    const code = sansCommentaires(readFileSync(join(ROOT, chemin), "utf8"));
    for (const m of methodes) {
      const corps = corpsDe(code, m);
      assert.ok(corps, `${m} introuvable dans ${chemin}`);
      assert.match(corps, /auth\.getUser\(\)/, `${chemin} · ${m} ne lit pas la session`);
      assert.match(corps, /if\s*\(!user\)/, `${chemin} · ${m} ne refuse pas un visiteur anonyme`);
      assert.match(corps, /401/, `${chemin} · ${m} ne répond pas 401 sans session`);
    }
  }
  // Et l'écran doit dire la même chose que le serveur : sans session, le formulaire cède
  // la place à une invitation à se connecter. Sinon on laisse quelqu'un écrire 40
  // caractères pour se prendre une erreur au moment de publier.
  //
  // ⚠️ ON VISE LE COUPLAGE, PAS LES DEUX MOTIFS SÉPARÉMENT. Première version de ce test :
  // `assert.match(form, /setEtat\("anonyme"\)/)`. Elle est restée VERTE quand j'ai remplacé
  // le `setEtat("anonyme")` de la branche 401 par `setEtat("pret")` — parce que l'appel
  // subsiste dans le `.catch()` juste en dessous. Un motif présent deux fois ne rougit que
  // si les deux disparaissent. Ce qui compte, c'est que le 401 MÈNE à l'invitation.
  const form = sansCommentaires(readFileSync(join(ROOT, "src/components/avis/AvisForm.tsx"), "utf8"));
  assert.match(form, /r\.status === 401\)\s*return setEtat\("anonyme"\)/,
    "un refus du serveur (401) ne mène plus à l'invitation à se connecter : le visiteur anonyme verrait le formulaire");
});

test("répondre à un avis ne réécrit jamais l'avis", () => {
  // ⚠️ C'EST LA PROMESSE DE LA PAGE PUBLIQUE : « publiés tels qu'ils sont écrits, sans
  // les retoucher ». Répondre en modifiant `texte` la détruirait en silence — on ne
  // saurait plus ce que l'athlète avait écrit. La réponse vit dans un champ SÉPARÉ,
  // attribué, affiché SOUS l'avis. C'est aussi ce que font App Store et Google Play.
  const a = avisDe(5, "Le plan se recalcule vraiment après chaque sortie, c'est bluffant.", "Marc Dupont");
  const relu = litAvis({ ...a, reponse: "  Merci Marc !  ", reponseAt: "2026-08-25T10:00:00Z" });
  assert.equal(relu?.texte, a.texte, "le texte de l'athlète a bougé");
  assert.equal(relu?.reponse, "Merci Marc !", "la réponse doit être détourée");
  assert.equal(relu?.auteur, "Marc D.", "le nom complet ne doit toujours pas être publié");

  // ⚠️ UNE RÉPONSE VIDE N'EST PAS UNE RÉPONSE. `""` afficherait un bloc « Réponse de
  // Pacevo » suivi de rien, ce qui est pire que pas de réponse du tout.
  assert.equal(litAvis({ ...a, reponse: "   " })?.reponse, undefined);
  assert.equal(litAvis({ ...a, reponse: 42 })?.reponse, undefined, "une valeur non textuelle n'est pas une réponse");

  // Bornes : trop long, ce n'est plus une réponse mais un billet.
  assert.equal(refusReponse(""), null, "la chaîne vide est légitime : elle SUPPRIME la réponse");
  assert.equal(refusReponse("Merci !"), null);
  assert.ok(refusReponse("x".repeat(REPONSE_MAX + 1)), "une réponse démesurée doit être refusée");
  assert.ok(refusReponse(42), "une valeur non textuelle doit être refusée");

  // ⚠️ ET LA ROUTE NE DOIT PAS POUVOIR ÉCRIRE `texte`. Elle repart de l'avis relu et ne
  // pose que le drapeau et la réponse : la promesse tient par la construction du code,
  // pas par une intention.
  const route = sansCommentaires(readFileSync(join(ROOT, "src/app/api/admin/avis/route.ts"), "utf8"));
  assert.ok(!/maj\.texte|texte:/.test(route), "la route de modération peut réécrire le texte de l'athlète");
  assert.match(route, /refusReponse\(/, "la réponse n'est pas validée avant enregistrement");
});
test("l'écran de modération ne trie pas par note, et n'édite pas les avis", () => {
  // ⚠️ TRIER OU FILTRER PAR NOTE EST LE DÉFAUT QU'ON S'INTERDIT. Un écran qui présente
  // les cinq étoiles en premier invite à ne publier que celles-là — ce que la directive
  // (UE) 2019/2161 interdit explicitement, au même titre qu'inventer des avis.
  const ui = sansCommentaires(readFileSync(join(ROOT, "src/components/admin/AvisModeration.tsx"), "utf8"));
  // ⚠️ LA PREMIÈRE RÉGEX ÉTAIT TROP ÉTROITE : `/sort\([^)]*note/` s'arrête au premier
  // `)`, or un comparateur s'écrit `.sort((a, b) => b.note - a.note)` — la parenthèse de
  // `(a, b)` coupait la recherche avant « note ». Vérifié par mutation : le tri passait.
  assert.ok(!/\.sort\([\s\S]{0,80}?\bnote\b/.test(ui), "l'écran trie par note");
  assert.ok(!/filtre === "note|note >= |note <= |\bnote > /.test(ui), "l'écran filtre par note");
  // Aucun champ d'édition sur le TEXTE de l'avis — seule la réponse est saisissable.
  const zones = (ui.match(/<textarea/g) ?? []).length;
  assert.equal(zones, 1, `${zones} zones de saisie : une seule est permise, celle de la réponse`);
  assert.match(ui, /placeholder="Ta réponse/, "l'unique zone de saisie doit être celle de la réponse");
  // La réponse doit être ANNULABLE : une modération sans marche arrière pousse à ne
  // jamais répondre.
  assert.match(ui, /Supprimer la réponse/, "aucun moyen de retirer une réponse écrite trop vite");
  // Et la page publique doit vraiment l'afficher, sinon répondre ne sert à rien.
  // La liste publique (et donc l'affichage des réponses) vit dans `AvisListe` depuis le
  // 17/09/2026 ; la page ne fait plus que lire les lignes et les lui passer.
  const pub = sansCommentaires(readFileSync(join(ROOT, "src/components/avis/AvisListe.tsx"), "utf8"));
  // ⚠️ ON VISE LA CONDITION, PAS LA MENTION. `a.reponse` apparaît deux fois — dans le
  // test d'affichage ET dans le texte rendu. Remplacer la condition par `false` laissait
  // donc le test vert alors que plus aucune réponse ne s'affichait. Huitième fois.
  assert.match(pub, /\{a\.reponse && \(/, "la page publique n'affiche plus les réponses");
  // On vise la CLÉ, pas le nom de la variable de dictionnaire : `A.` dans la page,
  // `t.` dans le composant — épingler le préfixe ferait rougir ce test au moindre
  // déplacement du rendu, alors que l'invariant (la réponse est attribuée) tient.
  assert.match(pub, /\breponseDe\b/, "la réponse n'est pas attribuée");
});
test("« plus tard » ne se comporte PAS comme « non »", () => {
  // ⚠️ LE DÉFAUT CORRIGÉ ICI. La première version n'avait qu'un « Plus tard » qui masquait
  // POUR TOUJOURS : un athlète qui voulait juste finir sa séance perdait définitivement la
  // seule porte d'entrée vers les avis — et on croyait lui avoir laissé le choix.
  const t0 = Date.UTC(2026, 8, 17);

  // Sans rien de mémorisé : on propose.
  assert.equal(doitAfficher({}, t0), true, "rien de mémorisé : l'invitation doit s'afficher");

  // « Non merci » : jamais, et le temps n'y change rien.
  assert.equal(doitAfficher(refuser(), t0), false, "un refus doit masquer l'invitation");
  assert.equal(doitAfficher(refuser(), t0 + 10 * REPORT_MS), false,
    "un refus expire avec le temps : l'athlète serait relancé alors qu'il a dit non");

  // « Plus tard » : masqué un mois, reproposé ensuite.
  const report = reporter(t0);
  assert.equal(doitAfficher(report, t0), false, "l'invitation reste après un « plus tard »");
  assert.equal(doitAfficher(report, t0 + REPORT_MS - 1000), false, "reproposée AVANT le mois écoulé");
  assert.equal(doitAfficher(report, t0 + REPORT_MS), true, "jamais reproposée : « plus tard » vaut un refus");
  assert.ok(REPORT_MS >= 28 * 86400000, `report de ${Math.round(REPORT_MS / 86400000)} j : ce n'est plus « un mois »`);

  // ⚠️ UN STOCKAGE ILLISIBLE NE DOIT PAS FAIRE DISPARAÎTRE L'INVITATION. `localStorage`
  // peut rendre n'importe quoi (autre version, écriture partielle, extension) : on
  // retombe sur « propose », jamais sur un masquage définitif qu'on ne saurait pas expliquer.
  for (const brut of [null, "", "pas du json", "[]", '{"refuse":"oui"}', '{"reporteJusqu":"demain"}']) {
    assert.equal(doitAfficher(lireEtat(brut), t0), true, `état illisible « ${brut} » : doit retomber sur « propose »`);
  }
  // …mais un état VALIDE est bien relu.
  assert.equal(doitAfficher(lireEtat(JSON.stringify(refuser())), t0), false, "un refus relu depuis le stockage est perdu");
});

test("l'athlète CONNECTÉ a un chemin pour écrire son avis", () => {
  // ⚠️ PORTE INVERSÉE, CONSTATÉE LE 17/09/2026 — et elle explique à elle seule les zéro
  // avis en base. `/api/avis` refuse toute soumission anonyme : SEULS les comptes peuvent
  // écrire. Or `/avis` n'était lié que depuis la landing et le pied de page PUBLIC, jamais
  // depuis l'espace connecté. Les seules personnes autorisées à écrire étaient donc
  // exactement celles qui ne voyaient jamais le lien. Même motif que la boutique dont la
  // porte s'ouvrait du mauvais côté : la fonctionnalité existait, personne ne pouvait
  // l'atteindre, et aucun test ne rougissait puisque rien n'était cassé.
  const invite = readFileSync(join(ROOT, "src/components/dashboard/InviteAvis.tsx"), "utf8");
  assert.match(invite, /href=\{`\/avis\?note=\$\{n\}`\}/, "les étoiles de l'invitation ne mènent plus à la page des avis, note posée");
  const dash = sansCommentaires(readFileSync(join(ROOT, "src/app/dashboard/page.tsx"), "utf8"));
  assert.match(dash, /<InviteAvis afficher=\{inviterAvis\}/, "le tableau de bord n'affiche plus l'invitation");

  // ⚠️ MAIS PAS À N'IMPORTE QUI, NI N'IMPORTE QUAND. Un avis réclamé à un inscrit du jour
  // ne vaut rien, et la directive (UE) 2019/2161 n'admet que des avis d'utilisateurs
  // RÉELS du produit. Les deux conditions sont calculées côté serveur.
  assert.match(dash, /SEANCES_AVANT_INVITE/, "l'invitation n'est plus conditionnée à un usage réel du produit");
  assert.match(dash, /avisRes\.data\?\.length \?\? 0\) === 0/,
    "l'invitation ne vérifie plus que l'athlète n'a pas déjà écrit un avis");

  // ⚠️ AU BON MOMENT (09/11/2026), comme les grandes applications : juste après une séance
  // du plan FAITE aujourd'hui ou hier — jamais à froid, jamais pour un simple repos.
  assert.match(dash, /&& momentFavorable\(streak\.days, decaleJour\(streakToday, -1\)\)/, "l'invitation n'attend plus le bon moment (séance du plan faite)");
  const j = (date: string, verdict: string, reason: string) => ({ date, verdict, reason });
  assert.equal(momentFavorable([j("2026-11-08", "tenu", "seance-faite")], "2026-11-08"), true, "une séance du plan faite hier n'ouvre pas l'invitation");
  assert.equal(momentFavorable([j("2026-11-07", "tenu", "seance-faite")], "2026-11-08"), false, "une séance d'avant-hier ouvre encore l'invitation");
  assert.equal(momentFavorable([j("2026-11-09", "tenu", "repos-respecte")], "2026-11-08"), false, "un repos respecté ouvre l'invitation : on félicite d'un rien");
  assert.equal(momentFavorable([j("2026-11-09", "rompu", "manquee")], "2026-11-08"), false, "une séance manquée ouvre l'invitation");
  assert.equal(momentFavorable([], "2026-11-08"), false, "sans série, l'invitation s'ouvre");

  // ⚠️ AUCUN TRI DES AVIS : toutes les notes mènent à la page publique ; une note basse
  // reçoit EN PLUS un chemin vers le support, jamais À LA PLACE de la publication.
  const form = sansCommentaires(readFileSync(join(ROOT, "src/components/avis/AvisForm.tsx"), "utf8"));
  assert.doesNotMatch(sansCommentaires(invite), /note=\$\{n\}`\}[^>]*\bn >= 4|n >= 4[^\n]*\/avis|n <= 3[^\n]*\/contact/, "l'invitation trie les notes : seules les bonnes iraient au public");
  assert.match(form, /if \(Number\.isInteger\(n\) && n >= 1 && n <= 5\) setNote\(n\);/, "la note touchée sur la carte n'est plus reprise dans le formulaire");
  assert.match(form, /\{note <= 3 && \(/, "une note basse ne propose plus d'écrire au support");
});

test("un nouvel avis PRÉVIENT l'éditeur, et la moyenne ne sort jamais sans son compte", () => {
  // ⚠️ RIEN NE SIGNALAIT UN NOUVEL AVIS. C'était tolérable tant que la publication
  // attendait une relecture (l'avis restait invisible). Depuis qu'il paraît IMMÉDIATEMENT,
  // le silence laisse un avis à dépublier en ligne pendant des semaines.
  const route = sansCommentaires(readFileSync("src/app/api/avis/route.ts", "utf8"));
  assert.match(route, /envoyerEmail\("avis"/, "aucune alerte n'est envoyée à l'arrivée d'un avis");
  // …et vers l'adresse de l'ÉDITEUR, jamais une adresse en dur (cf. lib/admin/acces).
  assert.match(route, /emailEditeur\(\)/, "le destinataire de l'alerte n'est plus lu dans emailEditeur");
  assert.ok(!/to:\s*\[["'][^"']*@/.test(route), "une adresse de destinataire est écrite en dur dans la route");

  // ⚠️ LA MOYENNE NE DOIT JAMAIS S'AFFICHER SEULE. « 5,0/5 » sur un unique avis se lit
  // comme un argument commercial ; « 5,0/5 sur 1 avis » se lit comme un fait. Le compte
  // est ce qui rend le chiffre honnête, pas une mention secondaire.
  // ⚠️ LA MOYENNE A DÉMÉNAGÉ dans `AvisListe` le 17/09/2026, à côté de l'histogramme qui
  // la décompose — c'est là qu'elle a un sens. Le test suit le code : ce qu'il garde n'a
  // pas changé, c'est l'endroit qui a bougé.
  const liste = sansCommentaires(readFileSync(join(ROOT, "src/components/avis/AvisListe.tsx"), "utf8"));
  assert.match(liste, /avis\.reduce\(\(s, a\) => s \+ a\.note, 0\) \/ avis\.length/,
    "la moyenne n'est plus calculée sur les avis reçus en props");
  // ⚠️ UNE DÉCIMALE, TOUJOURS : sept avis à 28 points font « 4 » avec nRaw, « 4,0 » avec
  // nLoc(…, 1). Vu en local le 21/09/2026 — « 4 sur 5 » se lit comme une note entière,
  // pas comme une moyenne.
  const ANCRE = "{nLoc(moyenne, lang, 1)}";
  const debut = liste.indexOf(ANCRE);
  assert.ok(debut >= 0, "la moyenne n'est plus affichée avec une décimale imposée (nLoc(…, 1))");
  // Le compte accompagne la moyenne dans le MÊME bloc de synthèse.
  const synthese = liste.slice(debut, debut + 700);
  assert.ok(/compte\(avis\.length\)/.test(synthese),
    "la moyenne est affichée sans le nombre d'avis qui la fonde");
  // ⚠️ LES DATES SONT LOCALISÉES ET À FUSEAU FIXE. « 2026-09-18 » brut est illisible pour
  // un lecteur ; et sans `timeZone`, un avis écrit à 23 h à Paris change de jour entre le
  // rendu serveur (iad1) et l'hydratation (France) → React #418.
  assert.ok(!/\.slice\(0, 10\)/.test(liste), "une date d'avis est encore affichée en ISO brut");
  assert.match(liste, /timeZone: FUSEAU_DEFAUT/, "la date d'avis n'impose pas de fuseau : jour différent serveur/client");
  // ⚠️ ET LE FILTRE NE PART JAMAIS D'UNE NOTE : filtrer les avis négatifs par défaut
  // tombe sous la même interdiction que les inventer (directive UE 2019/2161).
  assert.match(liste, /useState<number \| null>\(null\)/, "le filtre de note ne part plus de « tout »");
  assert.match(liste, /useState<Tri>\("recent"\)/, "le tri par défaut n'est plus le plus récent mais un classement par note");
});

test("un avis ne peut pas être fabriqué depuis le navigateur", () => {
  // La page promet « n'afficher que des avis de personnes ayant réellement un compte »
  // et « ne jamais en écrire nous-mêmes ». Ce qui rend la promesse tenable, c'est que
  // RIEN de ce que le client envoie n'atteint la base tel quel.
  //
  // ⚠️ LE POINT CRITIQUE N'EST PAS LA VALEUR DE `publie`, C'EST QUI LA DÉCIDE.
  // Elle valait faux (relecture manuelle obligatoire) ; comme personne ne relisait, aucun
  // avis n'est jamais apparu — une page d'avis qui n'affiche jamais rien ne protège de
  // rien. Elle vaut vrai depuis le 17/09/2026, parce que les deux filtres qui comptent
  // tournent AVANT : compte réel exigé par l'API, grossièretés refusées à la soumission.
  //
  // Ce que ce test garde, c'est l'invariant qui n'a jamais bougé : la valeur est écrite
  // par le SERVEUR, et rien de ce que le client envoie ne l'influence. `avisDe` ne reçoit
  // que la note, le texte et le nom — il n'a même pas de quoi lire un `publie` client.
  const a = avisDe(5, "  Un avis assez long pour franchir la validation du serveur.  ", "Cyprien Dumez");
  assert.equal(a.publie, true, "un avis validé doit être publié : sinon la page reste vide pour toujours");
  // …et on le vérifie sur le CORPS de `avisDe` seulement : `litAvis`, lui, a parfaitement
  // le droit de lire `d.publie` — c'est une relecture de la base, pas une soumission.
  const src = readFileSync("src/lib/avis/store.ts", "utf8");
  const corps = src.slice(src.indexOf("export function avisDe"), src.indexOf("export function litAvis"));
  assert.ok(/publie:\s*true,/.test(corps),
    "`publie` n'est plus écrit en dur dans avisDe : la valeur pourrait venir d'ailleurs que du serveur");
  assert.equal(a.auteur, "Cyprien D.", "le nom complet ne doit pas être publié");
  assert.equal(a.texte, "Un avis assez long pour franchir la validation du serveur.", "le texte doit être détouré");

  // Le nom vient du profil ; sans profil, on n'invente pas d'identité.
  assert.equal(nomAffiche(""), "Un coureur");
  assert.equal(nomAffiche("Kilian"), "Kilian");

  // Bornes du texte : trop court ce n'est pas un avis, trop long c'est un vecteur d'abus.
  // ⚠️ L'ÉCHANTILLON DOIT RESTER SOUS LE PLANCHER. « trop court » fait exactement
  // 10 caractères : au plancher de 10, il PASSE — le test réussissait alors pour la
  // mauvaise raison le jour où la borne a bougé. On le calcule depuis TEXTE_MIN.
  assert.ok(refusDe(5, "x".repeat(TEXTE_MIN - 1)), "un texte trop court doit être refusé");
  assert.ok(refusDe(5, "x".repeat(5000)), "un texte démesuré doit être refusé");
  assert.equal(refusDe(5, "x".repeat(TEXTE_MIN)), null);
  // La note est bornée AUSSI À LA LECTURE : une ligne écrite avant une correction, ou à
  // la main dans la base, ne doit pas afficher onze étoiles.
  assert.ok(refusDe(0, "x".repeat(TEXTE_MIN)), "la note 0 doit être refusée");
  assert.ok(refusDe(6, "x".repeat(TEXTE_MIN)), "la note 6 doit être refusée");
  assert.equal(litAvis({ note: 11, texte: "ok" })?.note, 5, "une note aberrante doit être ramenée à 5");
});

test("ce que la page des tarifs promet, le verrou l'accorde vraiment", () => {
  // ⚠️ LA PAGE ET LE CODE SONT DEUX SOURCES, et c'est le défaut le plus cher d'un site
  // qui vend : promettre une fonction dans une formule qui ne l'ouvre pas, ou la
  // fermer dans une formule qui la facture. Ce test relie les deux là où c'est
  // vérifiable — les capacités, pas la prose.
  //
  // ⚠️ DÉCOUPAGE DU 22/10/2026 (Cyprien). Le gratuit reçoit ses séances vers son
  // objectif, sans analyse de ses données ; le GPX et le kiné sont dans LES DEUX formules
  // payantes ; Premium garde le coach avancé et le triple d'IA. Depuis le 30/10/2026,
  // Starter LIT L'ESSENTIEL et Premium TOUT (`analyse_complete`).
  assert.ok(!peut("gratuit", "ia"), "le gratuit ne doit RIEN consommer en IA");
  assert.ok(!peut("gratuit", "plan"), "le gratuit ne doit pas avoir le plan adaptatif");
  assert.ok(!peut("gratuit", "gpx"), "le gratuit ne doit pas avoir l'export GPX");
  assert.ok(peut("gratuit", "plan_objectif"), "le gratuit doit recevoir ses séances vers son objectif");
  assert.ok(peut("gratuit", "lecture"), "l'historique reste ouvert : on ne prend personne en otage");
  for (const c of ["plan_ia", "analyse_complete", "bilan", "jour_j"] as const) {
    assert.ok(!peut("gratuit", c), `« ${c} » est ouvert au palier gratuit`);
  }

  // Ce que les DEUX formules payantes annoncent, et l'essai qui doit le montrer.
  for (const e of ["starter", "premium", "essai"] as const) {
    for (const c of ["plan_objectif", "plan", "ia", "gpx"] as const) {
      assert.ok(peut(e, c), `${e} : « ${c} » est annoncé dans les formules payantes mais fermé`);
    }
  }
  // ⚠️ CE QUI SÉPARE ENCORE LES DEUX FORMULES PAYANTES. Si Starter gagnait le coach
  // avancé, Premium ne se distinguerait plus que par un volume d'IA.
  assert.ok(!peut("starter", "plan_ia"), "le coach avancé est annoncé Premium mais ouvert à Starter");
  assert.ok(peut("premium", "plan_ia"), "le coach avancé est annoncé Premium mais fermé à Premium");
  assert.ok(peut("essai", "plan_ia"), "l'essai doit montrer le coach avancé, sinon il fait choisir par méconnaissance");
  // Le BILAN DE LA SEMAINE (30/10/2026) : plusieurs séances lues ensemble, l'écart Premium qui agit.
  assert.ok(!peut("starter", "bilan"), "le bilan de la semaine est annoncé Premium mais ouvert à Starter");
  assert.ok(peut("premium", "bilan") && peut("essai", "bilan"), "le bilan de la semaine est fermé à Premium ou à l'essai");
  // STARTER LIT L'ESSENTIEL, PREMIUM TOUT (30/10/2026) : la VFC, la dérive cardiaque et la
  // foulée, dans le plan comme dans l'analyse d'une séance.
  assert.ok(!peut("starter", "analyse_complete"), "l'analyse complète est annoncée Premium mais ouverte à Starter");
  assert.ok(peut("premium", "analyse_complete") && peut("essai", "analyse_complete"), "l'analyse complète est fermée à Premium ou à l'essai");
  // Le PACK JOUR J (30/10/2026) : réservé à Premium, montré par l'essai.
  assert.ok(!peut("starter", "jour_j"), "le pack jour J est annoncé Premium mais ouvert à Starter");
  assert.ok(peut("premium", "jour_j") && peut("essai", "jour_j"), "le pack jour J est fermé à Premium ou à l'essai");

  // Les cartes, dans les CINQ langues.
  const tarifs = sansCommentaires(readFileSync(join(ROOT, "src/components/landing/landingI18n.ts"), "utf8"));
  const cartes = (cle: string) => [...tarifs.matchAll(new RegExp(`cle: "${cle}"[^}]*?features: \\[([^\\]]*)\\]`, "g"))].map((m) => m[1]);
  assert.equal(cartes("gratuit").length, 5, "les cartes gratuites sont illisibles");
  for (const f of cartes("gratuit")) {
    assert.ok(!/GPX|Trail Builder/i.test(f), `le gratuit annonce le GPX : ${f.slice(0, 70)}`);
    assert.ok(!/Kin[ée]|Physio|Fisio/i.test(f), `le gratuit annonce le kiné IA : ${f.slice(0, 70)}`);
  }
  const avec = (cle: string, motif: RegExp) => cartes(cle).filter((f) => motif.test(f)).length;
  assert.equal(avec("starter", /GPX/), 5, "le GPX n'est pas annoncé dans Starter dans les 5 langues");
  // ⚠️ LE KINÉ IA EST RETIRÉ LE 09/11/2026 (lib/health/kineIa : conditions de Gemini, titre de
  // masseur-kinésithérapeute protégé, dispositif médical). Comme le Smart Journal ci-dessous,
  // une fonction retirée ne se vend plus — dans AUCUNE formule ni AUCUNE langue.
  for (const cle of ["starter", "premium"]) {
    assert.equal(avec(cle, /Kin[ée]|Physio|Fisio/i), 0, `la formule ${cle} vend encore le kiné IA, retiré le 09/11/2026`);
  }
  assert.equal(cartes("starter").length, 5, "les cartes Starter sont illisibles");
  assert.ok(!/[Kk]in[ée] ?IA|AI [Pp]hysio|KI-Physio|[Ff]isio IA|regarde tes photos|looks at your photos/.test(tarifs), "la vitrine vend encore un kiné IA ou l'analyse de photos");
  // ⚠️ L'ÉCRAN DU SMART JOURNAL A ÉTÉ RETIRÉ LE 30/09/2026 et la page le vendait encore
  // dans Premium, et dans la grille de l'accueil, trois semaines plus tard.
  assert.ok(!/Smart Journal/i.test(tarifs), "la vitrine vend le Smart Journal, dont l'écran n'existe plus");

  // L'EXCLUSIVITÉ PREMIUM (23/10/2026) : « Un avis sur ma semaine », verrouillé par
  // `plan_ia` dans `ai/ajustement`. Annoncée dans Premium, jamais dans Starter qui la refuse.
  const AVIS = /avis de l'IA sur ta semaine|view on your week|Einschätzung der KI zu deiner Woche|opinión de la IA sobre tu semana|opinião da IA sobre a tua semana/i;
  assert.equal(avec("premium", AVIS), 5, "l'avis sur la semaine n'est pas annoncé dans Premium dans les 5 langues");
  assert.equal(avec("starter", AVIS), 0, "Starter annonce l'avis sur la semaine, que sa formule refuse");
  assert.match(sansCommentaires(readFileSync(join(ROOT, "src/app/api/ai/ajustement/route.ts"), "utf8")),
    /exigeAcces\(supabase, user\.id, "plan_ia"\)/, "l'avis sur la semaine n'est plus réservé à Premium");
  // « Appliqué en un geste jusqu'à ta montre » : la route qui l'applique existe et est réservée à Premium.
  assert.match(sansCommentaires(readFileSync(join(ROOT, "src/app/api/ai/ajustement/appliquer/route.ts"), "utf8")),
    /exigeAcces\(supabase, user\.id, "plan_ia"\)/, "l'avis « appliqué en un geste » n'est plus réservé à Premium");
  const BILAN = /Bilan de la semaine|Weekly review|Wochenbilanz|Balance de la semana|Balanço da semana/;
  assert.equal(avec("premium", BILAN), 5, "le bilan de la semaine n'est pas annoncé dans Premium dans les 5 langues");
  assert.equal(avec("starter", BILAN), 0, "Starter annonce le bilan de la semaine, que sa formule refuse");
  assert.match(sansCommentaires(readFileSync(join(ROOT, "src/app/api/ai/bilan/route.ts"), "utf8")),
    /exigeAcces\(supabase, user\.id, "bilan"\)/, "le bilan de la semaine n'est plus réservé à Premium");
  const JOURJ = /Pack jour J|Race-day pack|Wettkampf-Paket|Pack día D|Pack dia D/;
  assert.equal(avec("premium", JOURJ), 5, "le pack jour J n'est pas annoncé dans Premium dans les 5 langues");
  assert.equal(avec("starter", JOURJ), 0, "Starter annonce le pack jour J, que sa formule refuse");
  assert.match(sansCommentaires(readFileSync(join(ROOT, "src/app/dashboard/jour-j/page.tsx"), "utf8")),
    /peut\(accesDe\([^)]*\)\.etat, "jour_j"\)\) return <VerrouJourJ/, "le pack jour J n'est plus réservé à Premium");

  // CE QUE PREMIUM LIT EN PLUS — la VFC, la dérive, la foulée : annoncé dans Premium, et
  // Starter, qui ne les lit plus, ne doit plus annoncer la VFC.
  const VFC = /VFC|HRV/;
  const FOULEE = /foulée|stride|Laufdynamik|zancada|passada/i;
  assert.equal(avec("premium", VFC), 5, "Premium n'annonce pas la lecture de la VFC dans les 5 langues");
  assert.equal(avec("premium", FOULEE), 5, "Premium n'annonce pas la lecture de la foulée dans les 5 langues");
  assert.equal(avec("starter", VFC), 0, "Starter annonce la VFC, que son plan ne lit plus");
  assert.equal(avec("starter", /complète|Full AI|Vollständige|completo|completa/i), 0, "Starter annonce une analyse complète, réservée à Premium");
  // LES ÉCHANGES AFFICHÉS SONT CEUX QUE LE CODE ACCORDE : 10 en Starter, 30 en Premium.
  for (const [cle, n] of [["starter", PLAFOND_JOUR.starter], ["premium", PLAFOND_JOUR.premium]] as const) {
    assert.equal(avec(cle, new RegExp(`\\b${n} (échanges|AI exchanges|KI-Dialoge|intercambios|trocas)`)), 5, `${cle} n'annonce pas ses ${n} échanges par jour dans les 5 langues`);
  }

  // LE TARIF ÉTUDIANT (30/10/2026) : −20 %, par un code demandé et saisi au paiement Stripe.
  assert.equal(REMISE_ETUDIANTE_PCT, 20, "le tarif étudiant n'est plus de −20 %");
  for (const [l, d] of Object.entries(LANDING)) {
    assert.ok(d.pricing.etudiant.includes("{pct}"), `${l} : le pourcentage étudiant est écrit en dur`);
    assert.ok(!/\b20\b/.test(d.pricing.etudiant), `${l} : « 20 » recopié dans le texte étudiant`);
  }
  for (const f of ["src/app/(accueil)/page.tsx", "src/app/pricing/page.tsx"]) {
    assert.match(sansCommentaires(readFileSync(join(ROOT, f), "utf8")), /<OffreEtudiante texte=/, `${f} n'affiche plus le tarif étudiant`);
  }
  const offre = sansCommentaires(readFileSync(join(ROOT, "src/components/landing/OffreEtudiante.tsx"), "utf8"));
  assert.match(offre, /replace\("\{pct\}", String\(REMISE_ETUDIANTE_PCT\)\)/, "l'offre étudiante n'affiche plus la constante");
  assert.match(offre, /mailto:\$\{EDITEUR\.email\}/, "la demande de code ne part plus vers l'adresse de l'éditeur");
  // Sans le champ de code au paiement, le code étudiant ne peut être saisi nulle part.
  assert.match(sansCommentaires(readFileSync(join(ROOT, "src/app/api/stripe/checkout/route.ts"), "utf8")), /allow_promotion_codes: true/,
    "le paiement n'accepte plus de code : le tarif étudiant est annoncé mais impossible");

  // ⚠️ AUCUN BADGE DE POPULARITÉ. « Le plus demandé » s'affichait sur Premium alors
  // qu'aucun abonnement n'avait été vendu : un fait inventé, comme les faux avis.
  const badges = [...tarifs.matchAll(/badge: "([^"]+)"/g)].map((m) => m[1]);
  assert.equal(badges.length, 5, "les badges sont illisibles");
  for (const b of badges) {
    assert.ok(!/demand|popular|beliebt|elegid|escolhid|choisi|favori|vendu|best ?sell/i.test(b),
      `badge de popularité sans aucune vente pour le prouver : « ${b} »`);
  }
});

test("le détail d'une séance nomme l'appareil, jamais le canal de synchro", () => {
  // ⚠️ OBLIGATION ÉCRITE, pas une préférence. L'article 1.1 des conditions d'API
  // d'intervals.icu impose d'attribuer les données Garmin, et David Tinker a précisé par
  // e-mail le 22/08/2026 : « If you have an activity detail page somewhere, it should
  // include the device name. » L'écran de détail l'affiche donc — sur le chemin
  // principal il vient tel quel d'intervals.icu (« Garmin Forerunner 165 »).
  //
  // ⚠️ CE QUE CE TEST EMPÊCHE : que le REPLI recolle le canal d'entrée dans ce champ.
  // Il valait `w.source`, ce qui affichait « Appareil : GARMIN_CONNECT » — le nom
  // d'aucune montre. Mieux vaut ne rien dire que nommer un appareil qui n'existe pas.
  const route = sansCommentaires(readFileSync(join(ROOT, "src/app/api/activity-detail/route.ts"), "utf8"));
  assert.match(route, /device_name:/, "le détail d'activité n'expose plus l'appareil");
  assert.ok(
    !/device_name:[^,\n]*w\.source \?\?/.test(route),
    "le canal de synchronisation est renvoyé comme s'il était un nom d'appareil",
  );

  // Et l'écran doit toujours l'afficher : l'exposer sans le rendre ne vaut rien. Depuis le
  // 17/12/2026, les cases du détail sont construites (et traduites) par
  // `lib/activities/detailSeance`, que l'écran appelle.
  const cases = sansCommentaires(readFileSync(join(ROOT, "src/lib/activities/detailSeance.ts"), "utf8"));
  assert.match(cases, /it\(t\.appareil, appareil\)/, "le détail ne construit plus la case de l'appareil");
  assert.match(cases, /typeof a\.device_name === "string"/, "la case de l'appareil ne lit plus le nom de l'appareil");
  const ecran = sansCommentaires(readFileSync(join(ROOT, "src/components/admin/SessionDetail.tsx"), "utf8"));
  assert.match(ecran, /construireSections\(a, /, "l'écran de détail n'affiche plus les cases (appareil compris)");
});

test("l'alerte de ressenti se trie d'un coup d'œil", () => {
  // ⚠️ ELLE PARTAIT EN TEXTE BRUT — une ligne de puces, sans logo, sans hiérarchie. Or
  // ce message a une fonction précise : un coach ne LIT pas ses alertes, il les BALAIE.
  // Ce qui compte est de distinguer en une seconde « séance normale » de « douleur
  // signalée à 9/10 ». Rien dans l'ancien message ne permettait ce tri.
  const r = sansCommentaires(readFileSync(join(ROOT, "src/app/api/feedback/route.ts"), "utf8"));

  // Le logo et la mise en page viennent de la coquille COMMUNE : trois habillages écrits
  // séparément finiraient par diverger, comme l'accusé et la lettre l'avaient déjà fait.
  assert.match(r, /coquilleEmail\(/, "l'alerte n'utilise pas la coquille commune — pas de logo");
  assert.match(r, /html:/, "l'alerte repart en texte brut");
  assert.match(r, /text:/, "la version texte a disparu : certains clients n'affichent pas le HTML");

  // ⚠️ LE SEUIL EST POSÉ UNE SEULE FOIS, et il décide À LA FOIS de la couleur et de
  // l'objet. Deux seuils écrits séparément finiraient par se contredire — un objet
  // alarmant sur un message vert.
  const seuils = [...r.matchAll(/r >= 8/g)].length;
  assert.equal(seuils, 1, `le seuil d'alerte est écrit ${seuils} fois — une seule doit exister`);
  assert.match(r, /const alerte = /, "le verdict n'est pas nommé");

  // Et il doit VOYAGER JUSQU'À L'OBJET : c'est la seule partie visible dans une liste de
  // messages, donc le seul endroit où le tri se fait vraiment.
  assert.match(r, /subject: `\$\{alerte \?/, "l'objet ne porte pas le verdict");

  // Répondre à l'alerte doit écrire à l'ATHLÈTE, pas à la boîte d'envoi.
  assert.match(r, /reply_to:/, "impossible de répondre directement à l'athlète");
});

test("aucun bouton de connexion ne mène à un fournisseur éteint", () => {
  // ⚠️ VÉRIFIÉ SUR SUPABASE LE 22/08/2026 : ni Google ni Apple n'étaient activés.
  // `GET /auth/v1/authorize?provider=google` répondait « Unsupported provider: provider
  // is not enabled ». Les DEUX boutons, placés tout en haut de la page de connexion —
  // avant même le champ e-mail — échouaient à chaque clic. C'est la même faute que les
  // faux avis et que le badge App Store : proposer ce qu'on ne peut pas rendre.
  assert.deepEqual(fournisseursActifs(undefined), [], "sans déclaration, aucun bouton");
  assert.deepEqual(fournisseursActifs(""), []);

  // Chaque fournisseur est INDÉPENDANT : activer Google seul ne doit pas faire
  // réapparaître Apple, dont l'activation demande un compte développeur payant.
  assert.deepEqual(fournisseursActifs("google"), ["google"]);
  assert.deepEqual(fournisseursActifs("google,apple"), ["google", "apple"]);

  // Espaces et casse ne doivent pas décider : une variable d'environnement se recopie
  // à la main, et « Google » vaut « google ».
  assert.deepEqual(fournisseursActifs(" Apple , GOOGLE "), ["apple", "google"]);

  // ⚠️ Et un nom inconnu ne crée PAS de bouton : `handleOAuth` ne saurait pas quoi en
  // faire, et le visiteur cliquerait sur un bouton mort d'un genre nouveau.
  assert.deepEqual(fournisseursActifs("github"), [], "un fournisseur non géré ne doit rien afficher");
  assert.deepEqual(fournisseursActifs("google,github"), ["google"]);

  // Les boutons doivent VRAIMENT s'en servir : exposer la fonction sans la brancher ne vaut
  // rien. Depuis le 11/10/2026, ils vivent dans UN composant partagé par la connexion ET
  // l'inscription (`BoutonsOAuth`) : c'est lui qui filtre, et aucune page ne doit appeler
  // OAuth en direct — elle contournerait le filtre.
  const boutons = sansCommentaires(readFileSync(join(ROOT, "src/components/auth/BoutonsOAuth.tsx"), "utf8"));
  assert.match(boutons, /fournisseursActifs\(/, "les boutons OAuth n'utilisent pas le filtre");
  assert.match(boutons, /actifs\.includes\("google"\)/, "le bouton Google n'est pas conditionné");
  assert.match(boutons, /actifs\.includes\("apple"\)/, "le bouton Apple n'est pas conditionné");
  for (const f of ["src/app/(auth)/login/page.tsx", "src/app/(auth)/signup/page.tsx"]) {
    const page = sansCommentaires(readFileSync(join(ROOT, f), "utf8"));
    assert.match(page, /<BoutonsOAuth/, `${f} n'affiche pas les boutons partagés`);
    assert.doesNotMatch(page, /signInWithOAuth\(/, `${f} appelle OAuth en direct, hors du filtre`);
  }
});

test("l'espace coach est atteignable, et par les seules adresses autorisées", () => {
  // ⚠️ IL EXISTAIT SANS QU'AUCUN LIEN N'Y MÈNE. Six pages fonctionnelles — clients,
  // séances, messagerie, avis, lettre — correctement protégées, et absentes de la barre
  // latérale : il fallait connaître l'adresse et la taper à la main. Une fonction qu'on
  // ne peut pas atteindre n'existe pas pour celui qui l'utilise.
  const sidebar = sansCommentaires(readFileSync(join(ROOT, "src/components/layout/Sidebar.tsx"), "utf8"));
  const posLien = sidebar.indexOf('href="/admin"');
  assert.ok(posLien > 0, "aucun lien vers l'espace coach dans la barre latérale");

  // ⚠️ ET IL DOIT RESTER CONDITIONNEL. Un lien affiché à tout le monde enverrait chaque
  // athlète sur une page qui le renvoie aussitôt — une porte peinte sur un mur. On vise
  // la condition qui ENTOURE le lien, pas la simple présence du mot ailleurs.
  assert.match(sidebar.slice(Math.max(0, posLien - 200), posLien), /estEditeur\s*&&/,
    "le lien vers l'espace coach n'est plus conditionnel");

  // ⚠️ ET LA BARRE LATÉRALE NE DOIT PAS EN DÉCIDER ELLE-MÊME. C'est un composant CLIENT :
  // dans le navigateur `process.env` est vide, donc relire la liste des administrateurs
  // sur place retombe sur le seul propriétaire historique — et masque le lien à une
  // adresse pourtant autorisée. Le serveur décide, elle affiche.
  assert.ok(!sidebar.includes("admin/acces"), "la barre latérale recalcule l'accès dans le navigateur");

  // ⚠️ UNE SEULE DÉFINITION DE L'ADRESSE. Elle était écrite en dur dans le layout ;
  // ajouter le lien ailleurs en aurait créé une deuxième copie, donc deux vérités qui
  // divergent — le défaut le plus répété de ce projet.
  const layout = sansCommentaires(readFileSync(join(ROOT, "src/app/admin/layout.tsx"), "utf8"));
  assert.ok(!layout.includes("@outlook.fr"), "l'adresse admin est recopiée dans le layout");
  assert.ok(!sidebar.includes("@outlook.fr"), "l'adresse admin est recopiée dans la barre latérale");
  assert.match(layout, /estAdmin\(/, "le layout n'utilise plus la source unique");

  // La vraie barrière reste le contrôle serveur : masquer un lien ne protège rien.
  assert.match(layout, /redirect\(/, "le layout /admin ne renvoie plus les intrus");

  // Et la comparaison ne doit pas se laisser piéger par la casse ou les espaces.
  assert.ok(estAdmin(ADMIN_PAR_DEFAUT, ""));
  assert.ok(estAdmin("  CYPRIENDUMEZ@OUTLOOK.FR  ", ""), "la casse ne doit pas fermer la porte au bon compte");
  assert.ok(!estAdmin("autre@exemple.fr", ""));
  assert.ok(!estAdmin(null, "") && !estAdmin("", ""), "une session vide n'est pas l'éditeur");
});

test("la liste des administrateurs se configure sans redéployer", () => {
  // ⚠️ L'ADRESSE ÉTAIT ÉCRITE DANS LE CODE. Un acheteur n'aurait pas eu accès à son
  // propre espace coach sans modifier les sources et redéployer — et l'ancien
  // propriétaire aurait gardé la sienne. Elle se lit maintenant dans `ADMIN_EMAILS`.
  assert.deepEqual(adminsAutorises(""), [ADMIN_PAR_DEFAUT], "sans variable, le propriétaire historique doit rester");

  // Plusieurs adresses, séparateurs et casse tolérés : on ne perd pas l'accès sur une
  // espace en trop.
  const deux = adminsAutorises("Nouveau@Acheteur.com , cyprien.dumez@gwsp.fr");
  assert.deepEqual(deux, ["nouveau@acheteur.com", "cyprien.dumez@gwsp.fr"]);
  assert.ok(estAdmin("NOUVEAU@ACHETEUR.COM", "nouveau@acheteur.com"), "l'adresse configurée n'ouvre pas la porte");

  // ⚠️ ET SURTOUT : UNE VARIABLE ILLISIBLE NE DOIT PAS ROUVRIR L'ANCIENNE PORTE. Un
  // acheteur qui écrit son adresse de travers rendrait l'accès au vendeur sans que
  // personne ne s'en aperçoive. On ferme pour tout le monde — le défaut se voit.
  assert.deepEqual(adminsAutorises("acheteur.exemple.com"), [], "une variable illisible rouvre l'accès à l'ancien propriétaire");
  assert.ok(!estAdmin(ADMIN_PAR_DEFAUT, "acheteur.exemple.com"), "le propriétaire historique garde l'accès malgré la configuration");

  // La variable ne doit JAMAIS être exposée au navigateur.
  assert.ok(!readFileSync(join(ROOT, "src/lib/admin/acces.ts"), "utf8").includes("NEXT_PUBLIC_ADMIN"),
    "la liste des administrateurs est exposée au navigateur");
});

const LANGUES = ["fr", "en", "de", "es", "pt"] as const;
const toutesLesChaines = (lg: (typeof LANGUES)[number]) => {
  const d = LEGAL[lg];
  const out: string[] = [];
  for (const page of [d.mentions, d.terms, d.privacy]) {
    out.push(page.heading, ...(page.intro ?? []));
    for (const s of page.sections) out.push(s.title, ...(s.paras ?? []), ...(s.list ?? []));
  }
  return out;
};

test("aucune page légale n'affiche un gabarit non résolu", () => {
  // ⚠️ EN SORTANT LES FAITS DANS UNE FICHE UNIQUE, TROIS LANGUES ONT AFFICHÉ
  // « Adresse: ${EDITEUR.adresse}, ${PAYS_EDITEUR.de} » EN TOUTES LETTRES. La chaîne
  // était restée entre guillemets au lieu de devenir un gabarit : le code compilait, les
  // tests passaient, et la page publiée montrait du code source à la place de l'adresse
  // légale. Seul le RENDU le montrait — c'est donc le rendu qu'on vérifie.
  const fautifs: string[] = [];
  for (const lg of LANGUES) {
    for (const c of toutesLesChaines(lg)) {
      if (c.includes("${")) fautifs.push(`${lg} : ${c.slice(0, 70)}`);
    }
  }
  assert.deepEqual(fautifs, [], `gabarit non résolu affiché : ${fautifs.join(" | ")}`);
});

test("l'identité légale de l'éditeur ne vit qu'à un endroit", () => {
  // ⚠️ ELLE ÉTAIT RECOPIÉE ~35 FOIS : mentions légales, CGU et confidentialité en cinq
  // langues, page contact, pied des lettres, texte RGPD des réglages. Une identité qui
  // vit en trente-cinq exemplaires ne se met pas à jour : elle se met à jour À MOITIÉ.
  // Le jour d'une cession, il reste des pages qui ENGAGENT l'ancien éditeur.
  //
  // Deux fichiers ont le droit de la porter, et pour des raisons différentes :
  //  - `brand/editeur.ts` : l'identité PUBLIÉE (LCEN) ;
  //  - `admin/acces.ts`   : le COMPTE qui ouvre l'espace coach, propriétaire par défaut.
  // Ce sont deux notions distinctes — un repreneur peut publier une identité et se
  // connecter avec un autre compte. On ne les fusionne pas, on les autorise séparément.
  const autorises = ["src/lib/brand/editeur.ts", "src/lib/admin/acces.ts"];
  const recopies: string[] = [];
  const parcourir = (dir: string) => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      const chemin = join(dir, e.name);
      if (e.isDirectory()) { parcourir(chemin); continue; }
      if (!/\.tsx?$/.test(e.name)) continue;
      const rel = chemin.slice(ROOT.length + 1);
      if (autorises.includes(rel)) continue;
      const src = readFileSync(chemin, "utf8");
      if (src.includes(EDITEUR.email) || src.includes(EDITEUR.adresse)) recopies.push(rel);
    }
  };
  parcourir(join(ROOT, "src"));
  assert.deepEqual(recopies, [], `identité légale recopiée : ${recopies.join(", ")}`);
});

test("tout sous-traitant déclaré est réellement appelé par le code", () => {
  // ⚠️ DÉCLARER UN TIERS QU'ON N'APPELLE JAMAIS trompe le lecteur d'une page qui engage ;
  // appeler un tiers qu'on ne déclare pas est une faute au sens du RGPD. Les deux dérives
  // se produisent en silence : personne ne relit une politique de confidentialité.
  const fichiers: string[] = [];
  const parcourir = (dir: string) => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      const chemin = join(dir, e.name);
      if (e.isDirectory()) { parcourir(chemin); continue; }
      // ⚠️ SAUF LA FICHE DE DÉCLARATION ELLE-MÊME. Sans cette exclusion, déclarer un
      // sous-traitant imaginaire écrivait son hôte dans `src/` — et le test en concluait
      // qu'il était appelé. Trouvé en mutant : le fantôme n'a rougi que sur la seconde
      // assertion, pas sur celle qui devait le voir.
      if (/\.tsx?$/.test(e.name) && !chemin.endsWith("brand/editeur.ts")) fichiers.push(readFileSync(chemin, "utf8"));
    }
  };
  parcourir(join(ROOT, "src"));
  const code = fichiers.join("\n");
  const fantomes = SOUS_TRAITANTS.filter((s) => s.preuve && !code.includes(s.preuve)).map((s) => s.nom);
  assert.deepEqual(fantomes, [], `sous-traitant déclaré mais jamais appelé : ${fantomes.join(", ")}`);

  // Et chacun doit être nommé dans la politique de confidentialité, dans les 5 langues.
  const absents: string[] = [];
  for (const lg of LANGUES) {
    const texte = toutesLesChaines(lg).join(" ");
    for (const st of SOUS_TRAITANTS) if (!texte.includes(st.nom)) absents.push(`${lg}/${st.nom}`);
  }
  assert.deepEqual(absents, [], `sous-traitant appelé mais non déclaré : ${absents.join(", ")}`);
});

test("les cinq langues disent où le code serveur s'exécute vraiment", () => {
  // ⚠️ LA POLITIQUE DISAIT « tes données sont hébergées dans l'Union européenne » et
  // n'évoquait, hors UE, que Google, Anthropic et Stripe. VÉRIFIÉ EN PRODUCTION (23/08) :
  // l'en-tête `x-vercel-id` renvoyait `cdg1::iad1::…` — `iad1`, la Virginie. Depuis le
  // 22/09/2026, `vercel.json` fixe la région à `fra1` (Francfort, vérifié : `cdg1::fra1`)
  // et les textes doivent suivre : la région publiée est CELLE du déploiement, pas une
  // valeur écrite de mémoire — sinon la politique décrirait un serveur qui n'existe plus.
  const regions = (JSON.parse(readFileSync(join(ROOT, "vercel.json"), "utf8")) as { regions?: string[] }).regions ?? ["iad1"];
  assert.equal(HEBERGEUR_APP.region, regions[0], `la région publiée (${HEBERGEUR_APP.region}) n'est pas celle du déploiement (${regions[0]})`);
  if (regions[0] === "fra1") assert.equal(PAYS_APP.fr, "Allemagne", "fra1 est à Francfort : le pays d'exécution publié doit être l'Allemagne");
  const manques: string[] = [];
  for (const lg of LANGUES) {
    const sec = LEGAL[lg].privacy.sections.find((s) => /^6\./.test(s.title));
    const texte = (sec?.paras ?? []).join(" ");
    if (!texte.includes(HEBERGEUR_APP.region)) manques.push(`${lg} : région d'exécution absente`);
    if (!texte.includes(PAYS_APP[lg])) manques.push(`${lg} : pays d'exécution absent`);
    if (!texte.includes(HEBERGEUR_APP.nom)) manques.push(`${lg} : hébergeur de l'application absent`);
  }
  assert.deepEqual(manques, [], manques.join(" | "));
});

test("les alertes suivent l'éditeur, elles ne restent pas chez l'ancien", () => {
  // ⚠️ QUATRE ROUTES REPLIAIENT SUR L'ADRESSE DU PROPRIÉTAIRE HISTORIQUE, EN DUR :
  // nouvelle inscription, message d'un athlète, ressenti douloureux, objectif de course.
  // Un acheteur qui configure `ADMIN_EMAILS` sans penser à `COACH_EMAIL` aurait continué
  // d'envoyer le nom, l'adresse et les douleurs de SES clients dans la boîte du vendeur —
  // indéfiniment, et sans qu'aucun écran ne le montre. Transmission de données
  // personnelles à un tiers, pas un défaut de confort.
  const routes = [
    "src/app/auth/confirm/route.ts",
    "src/app/api/messages/route.ts",
    "src/app/api/feedback/route.ts",
    "src/app/api/objective/route.ts",
  ];
  const replis: string[] = [];
  const sansGarde: string[] = [];
  for (const r of routes) {
    const src = sansCommentaires(readFileSync(join(ROOT, r), "utf8"));
    // On vise le GESTE : un DESTINATAIRE qui se replie sur une adresse littérale.
    // Attention à ne pas confondre avec `RESEND_FROM || "…@resend.dev"` — c'est
    // l'EXPÉDITEUR de secours de Resend, pas l'identité de l'éditeur.
    if (/\b(COACH_EMAIL|DEST|DESTINATAIRE)\b[^;\n]*\|\|\s*["'][^"']*@/i.test(src)) replis.push(r);
    // Et l'envoi doit être CONDITIONNÉ au destinataire : appeler emailEditeur() puis
    // écrire à une chaîne vide ne vaut rien.
    if (!/emailEditeur\(\)/.test(src)) sansGarde.push(`${r} (n'utilise pas la source unique)`);
    // ⚠️ `if (COACH_EMAIL)` SEUL EST UNE GARDE VALABLE (30/09/2026) : la messagerie ne
    // conditionne plus l'envoi à la clé Resend, pour que la porte unique journalise une
    // clé absente au lieu de la sauter en silence. Le destinataire, lui, reste vérifié.
    else if (!/&&\s*COACH_EMAIL|\|\|\s*!DEST|if\s*\(\s*COACH_EMAIL\s*\)/.test(src)) sansGarde.push(`${r} (envoie sans destinataire vérifié)`);
  }
  assert.deepEqual(replis, [], `repli en dur vers une adresse : ${replis.join(", ")}`);
  assert.deepEqual(sansGarde, [], `envoi non conditionné : ${sansGarde.join(", ")}`);

  // COACH_EMAIL explicite l'emporte ; sinon on suit la première adresse d'ADMIN_EMAILS.
  const avant = { c: process.env.COACH_EMAIL, a: process.env.ADMIN_EMAILS };
  try {
    process.env.COACH_EMAIL = "  Coach@Exemple.FR ";
    assert.equal(emailEditeur(), "coach@exemple.fr", "COACH_EMAIL explicite n'est pas respectée");

    delete process.env.COACH_EMAIL;
    process.env.ADMIN_EMAILS = "acheteur@exemple.com,second@exemple.com";
    assert.equal(emailEditeur(), "acheteur@exemple.com", "les alertes ne suivent pas ADMIN_EMAILS");

    // ⚠️ Rien d'exploitable → chaîne vide, donc AUCUN envoi. Ne pas prévenir se voit dans
    // les journaux ; prévenir la mauvaise personne, non.
    process.env.ADMIN_EMAILS = "pas-une-adresse";
    assert.equal(emailEditeur(), "", "une configuration illisible désigne quand même un destinataire");
  } finally {
    if (avant.c === undefined) delete process.env.COACH_EMAIL; else process.env.COACH_EMAIL = avant.c;
    if (avant.a === undefined) delete process.env.ADMIN_EMAILS; else process.env.ADMIN_EMAILS = avant.a;
  }
});

test("un chemin d'API inconnu répond 404, quelle que soit la méthode", () => {
  // ⚠️ EN PRODUCTION, `POST /api/chemin-inexistant` RÉPONDAIT 200 AVEC UNE PAGE HTML.
  // En GET, 404 correctement. Les intégrations qui écrivent chez nous parlent en POST —
  // Stripe, les webhooks de montre, les notifications de boutique : un chemin mal
  // orthographié leur renvoyait « OK », elles considéraient l'événement livré et ne
  // réessayaient jamais. Un encaissement sans abonnement activé, découvert par la
  // réclamation du client.
  const attrape = join(ROOT, "src/app/api/[...inconnu]/route.ts");
  assert.ok(existsSync(attrape), "aucune route attrape-tout : les chemins d'API inconnus répondent 200 en POST");
  const src = sansCommentaires(readFileSync(attrape, "utf8"));
  assert.match(src, /status:\s*404/, "l'attrape-tout ne renvoie pas un vrai 404");
  // Toutes les méthodes qui écrivent, pas seulement GET : c'est POST qui posait problème.
  for (const m of ["GET", "POST", "PUT", "PATCH", "DELETE"]) {
    assert.match(src, new RegExp(`export const ${m}\\b`), `la méthode ${m} n'est pas couverte`);
  }
});

test("aucun fichier ne redéclare l'identité de l'éditeur", () => {
  // ⚠️ SEIZE COPIES DE L'ADRESSE EXISTAIENT. Quatorze ont été unifiées hier — et j'ai
  // annoncé que c'était fini. C'ÉTAIT FAUX : le test ne regardait que `api/admin`, alors
  // que deux copies vivaient ailleurs (`lib/api/adminGuard.ts` et `api/messages/poll`).
  // Une garde qui ne couvre qu'un dossier laisse croire que le problème est réglé.
  //
  // On vise donc les DEUX gestes qui produisent le défaut, où qu'ils soient écrits :
  // déclarer une constante d'administration contenant une adresse, et comparer l'adresse
  // d'un compte connecté à une chaîne littérale.
  const declare: string[] = [];
  const compare: string[] = [];
  const parcourirSrc = (dir: string) => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      const chemin = join(dir, e.name);
      if (e.isDirectory()) { parcourirSrc(chemin); continue; }
      if (!/\.tsx?$/.test(e.name)) continue;
      const rel = chemin.slice(ROOT.length + 1);
      if (rel === "src/lib/admin/acces.ts") continue; // la seule définition légitime
      const src = sansCommentaires(readFileSync(chemin, "utf8"));
      if (/const\s+\w*ADMIN\w*\s*(?::[^=]+)?=\s*["'][^"']*@[^"']*["']/i.test(src)) declare.push(rel);
      if (/\.email\s*===\s*["']/.test(src)) compare.push(rel);
    }
  };
  parcourirSrc(join(ROOT, "src"));
  assert.deepEqual(declare, [], `adresse d'administration redéclarée : ${declare.join(", ")}`);
  assert.deepEqual(compare, [], `accès décidé en comparant une adresse littérale : ${compare.join(", ")}`);
});

test("aucun composant client ne décide de l'accès administrateur", () => {
  // ⚠️ DANS LE NAVIGATEUR, `process.env` EST VIDE. Un composant client qui importe la
  // source de vérité obtiendrait toujours la liste par défaut : il masquerait le lien à
  // un administrateur légitime, ou pire, servirait de base à un contrôle qui n'en est
  // pas un. Le calcul appartient au serveur, qui transmet un booléen.
  const fautifs: string[] = [];
  const parcourir = (dir: string) => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      const chemin = join(dir, e.name);
      if (e.isDirectory()) { parcourir(chemin); continue; }
      if (!/\.tsx?$/.test(e.name)) continue;
      const src = readFileSync(chemin, "utf8");
      if (/^\s*["']use client["']/m.test(src) && src.includes("admin/acces")) {
        fautifs.push(chemin.slice(ROOT.length + 1));
      }
    }
  };
  parcourir(join(ROOT, "src"));
  assert.deepEqual(fautifs, [], `composant(s) client important la source de vérité : ${fautifs.join(", ")}`);
});

test("aucun nombre de courses n'est annoncé tant que le calendrier n'est pas recompté", () => {
  // ⚠️ « 10 000+ COURSES À VENIR » EST DEVENU FAUX LE 30/11/2026. 14 239 des 14 331 lignes
  // de `races` venaient de finishers.com (CGU du 27/10/2026 : robots et calendrier
  // interdits sans accord écrit) et de jogging-plus / running.life (aucune licence) :
  // Cyprien les a fait mettre de côté. Avant lui, « 14 000 » en dur dans les cinq langues
  // avait déjà dérivé sans que rien ne le signale. Un nombre de courses ne revient sur la
  // landing ou à la connexion que par CHIFFRES, recompté en base.
  assert.ok(!("courses" in CHIFFRES), "CHIFFRES.courses est revenu : recompter `races` en base d'abord");
  for (const f of ["src/components/landing/landingI18n.ts", "src/components/auth/authI18n.ts", "src/app/opengraph-image.tsx"]) {
    const src = readFileSync(f, "utf8");
    const nombres = [...src.matchAll(/(\d[\d  \u202f,.]{1,})\+?\s*(courses|races|Rennen|carreras|corridas|provas|kommende)/gi)].map((m) => m[0]);
    assert.deepEqual(nombres, [], `${f} annonce encore un nombre de courses : ${nombres.join(" | ")}`);
  }
});

test("le nombre de parcours annoncé recompte le catalogue servi en production", () => {
  // ⚠️ LE SITE A ANNONCÉ « 15 700 PARCOURS » JUSQU'AU 29/11/2026 alors que le catalogue
  // en comptait 39 000 : l'import national (PR 89) puis les sources de @Cartographe
  // l'avaient fait grossir, et personne n'était revenu à la source unique. Le test de
  // la cible « 300+ modèles » ne bornait que par le haut ; ici on borne des DEUX côtés :
  // jamais plus qu'on n'a, et jamais si loin en dessous qu'un import passe inaperçu.
  // On lit le fichier EMBARQUÉ (`next.config.ts` n'envoie que lui à la fonction).
  const brut = gunzipSync(readFileSync("data/parcours_certifies.min.json.gz")).toString("utf8");
  const catalogue = JSON.parse(brut) as unknown[];
  assert.ok(Array.isArray(catalogue) && catalogue.length > 1000,
    "le catalogue embarqué ne se lit plus comme une liste de parcours");
  const annonce = Number(String(CHIFFRES.parcours).replace(/\D/g, ""));
  assert.ok(annonce > 0 && annonce <= catalogue.length,
    `le site annonce ${CHIFFRES.parcours} parcours, le catalogue embarqué en compte ${catalogue.length}`);
  assert.ok(annonce >= catalogue.length * 0.95,
    `le site annonce ${CHIFFRES.parcours} parcours, le catalogue embarqué en compte ${catalogue.length} : ` +
    `mettre à jour CHIFFRES.parcours (lib/brand/stats) après l'import`);
});

test("chaque chiffre des pages de connexion porte le libellé de ce qu'il compte", () => {
  // ⚠️ « 300+ » (les modèles de chaussures du comparateur) s'affichait sous le libellé
  // « replanification » sur les pages de connexion et d'inscription, dans les 5 langues :
  // la valeur avait été remplacée le 02/09/2026, le libellé était resté. On confronte
  // donc chaque libellé d'auth à celui de l'accueil pour la MÊME valeur.
  // Depuis le 25/12/2026, le panneau porte DEUX chiffres fixes : les parcours, et les marques de
  // montres, recomptées sur les pastilles de l'accueil (Zwift n'est pas une montre).
  assert.deepEqual([...CHIFFRES_AUTH], [CHIFFRES.parcours, CHIFFRES.montres]);
  const accueil = sansCommentaires(readFileSync(join(ROOT, "src/app/(accueil)/page.tsx"), "utf8"));
  const bloc = accueil.slice(accueil.indexOf("const SYNC:"), accueil.indexOf("export default function LandingPage"));
  const montres = [...bloc.matchAll(/\{\s*nom:\s*"[^"]+"([^}]*)\}/g)].filter((m) => !/appli:\s*true/.test(m[1])).length;
  assert.equal(Number(CHIFFRES.montres), montres, `la connexion annonce ${CHIFFRES.montres} marques, l'accueil en montre ${montres}`);
  for (const lg of Object.keys(LANDING) as (keyof typeof LANDING)[]) {
    assert.equal(AUTH[lg].shell.stats.length, CHIFFRES_AUTH.length, `${lg} : autant de libellés que de chiffres`);
    const [parcours, marques] = AUTH[lg].shell.stats;
    assert.match(marques, /montres|watch|Uhren|relojes|relógios/, `${lg} : « ${CHIFFRES.montres} » s'affiche sous « ${marques} »`);
    assert.equal(parcours.toLowerCase(), LANDING[lg].stats.routes.toLowerCase(),
      `${lg} : « ${CHIFFRES.parcours} » s'affiche sous « ${parcours} » à la connexion`);
  }
});

test("aucune page n'annonce des chaussures « comparées » tant que le comparateur est masqué (16/12/2026)", () => {
  // Cyprien, 16/12/2026 : « 300 chaussures comparées, c'est faux ». Le comparateur de prix
  // est masqué depuis le 14/12 : on peut annoncer des FICHES, pas une comparaison.
  const textes = JSON.stringify((Object.keys(LANDING) as (keyof typeof LANDING)[])
    .map((lg) => [AUTH[lg].shell.stats, LANDING[lg].stats])).toLowerCase();
  for (const mot of ["comparées", "compared", "im vergleich", "comparadas", "comparados"]) {
    assert.ok(!textes.includes(mot), `« ${mot} » est encore annoncé sur l'accueil ou la connexion`);
  }
});

console.log(`\n${passed} test(s) passé(s), ${fails.length} échec(s)`);
if (fails.length) { for (const f of fails) console.log(`  ✗ ${f}`); process.exit(1); }
