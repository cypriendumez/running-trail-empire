/**
 * LA PAGE PUBLIQUE « SUPPRIMER TON COMPTE » DIT CE QUE LE CODE FAIT (03/12/2026).
 *
 * Google exige pour la fiche du store une adresse publique qui explique comment supprimer son compte,
 * ce qui est effacé et ce qui est gardé. Une telle page ment dès que l'écran ou la route changent :
 * ce test la lie aux libellés RÉELS de l'écran (Paramètres › Compte › Zone sensible) dans les cinq
 * langues, et à ce que `/api/account/delete` efface vraiment.
 *
 *   npx tsx tests/suppression-compte.test.ts
 */
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { SUPPRESSION_COMPTE } from "../src/app/suppression-compte/textes";
import { T } from "../src/lib/i18n/translations";
import { EDITEUR } from "../src/lib/brand/editeur";
import { LEGAL } from "../src/app/legalI18n";
import { motSuppression, suppressionConfirmee } from "../src/lib/i18n/motSuppression";

let passed = 0; const fails: string[] = [];
function test(nom: string, fn: () => void) {
  try { fn(); passed++; console.log("  ✓ " + nom); }
  catch (e) { fails.push(`${nom} — ${(e as Error).message.split("\n")[0]}`); console.log("  ✗ " + nom + "\n      " + (e as Error).message.split("\n")[0]); }
}
const code = (p: string) => readFileSync(p, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
const LANGUES = ["fr", "en", "de", "es", "pt"] as const;
const texte = (lg: (typeof LANGUES)[number], n: number) => {
  const s = SUPPRESSION_COMPTE[lg].sections.find((x) => x.title.startsWith(`${n}. `));
  return [...(s?.paras ?? []), ...(s?.list ?? [])].join(" ");
};

test("la page est publique, reliée au pied de page et au plan du site", () => {
  assert.ok(existsSync("src/app/suppression-compte/page.tsx"));
  assert.match(code("src/app/suppression-compte/page.tsx"), /<LegalContent contenu=\{SUPPRESSION_COMPTE\} date="\d\d\/\d\d\/\d{4}" \/>/);
  assert.ok(!/dashboard|getUser|redirect\(/.test(code("src/app/suppression-compte/page.tsx")), "la page exige une session : Google la veut lisible sans compte");
  assert.match(code("src/components/layout/SiteFooter.tsx"), /\{ href: "\/suppression-compte", label: f\.supprimerCompte \}/);
  assert.match(code("src/app/sitemap.ts"), /\{ path: "\/suppression-compte",/);
});

test("le chemin décrit est celui de l'écran, mot pour mot, dans les cinq langues", () => {
  for (const lg of LANGUES) {
    const d = T[lg] as Record<string, string>;
    const s1 = texte(lg, 1);
    assert.ok(s1.includes(`${d["nav.settings"]} › ${d["tab.account"]}`), `${lg} : le chemin vers l'onglet ne correspond plus à l'écran`);
    assert.ok(s1.includes(d["set.danger.title"]), `${lg} : « ${d["set.danger.title"]} » absent`);
    assert.ok(s1.includes(d["set.danger.cta"]), `${lg} : le bouton « ${d["set.danger.cta"]} » absent`);
    // Le mot à taper est celui de la langue du coureur, le même que l'écran exige (16/12/2026).
    assert.ok(s1.includes(motSuppression(lg)), `${lg} : le mot de confirmation « ${motSuppression(lg)} » manque`);
    if (lg !== "fr") assert.ok(!s1.includes("SUPPRIMER"), `${lg} : la page demande encore de taper un mot français`);
  }
  const ecran = code("src/components/settings/SettingsView.tsx");
  assert.match(ecran, /disabled=\{!suppressionConfirmee\(delText, lang\) \|\| deleting\}/);
  assert.match(ecran, /if \(!suppressionConfirmee\(delText, lang\)\) return;/);
  assert.ok(!/"SUPPRIMER"/.test(ecran), "l'écran exige encore le mot français en dur");
});

test("le mot de confirmation : un par langue, saisie tolérante, rien d'autre ne passe", () => {
  assert.equal(motSuppression("en"), "DELETE");
  assert.equal(motSuppression("de"), "LÖSCHEN");
  assert.ok(suppressionConfirmee(" delete ", "en"), "la casse ou les espaces bloquent un coureur anglais");
  assert.ok(suppressionConfirmee("löschen", "de"), "le Ö minuscule n'est pas reconnu");
  assert.ok(suppressionConfirmee("SUPPRIMER", "fr"));
  assert.ok(!suppressionConfirmee("SUPPRIMER", "en"), "en anglais, le mot français suffit encore");
  assert.ok(!suppressionConfirmee("", "fr"), "une saisie vide supprime le compte");
  assert.ok(!suppressionConfirmee("SUPPRIME", "fr"));
  assert.ok(suppressionConfirmee("lo\u0308schen", "de"), "un Ö décomposé (O + tréma, collé) bloque un coureur allemand");
});

test("l'assistant d'aide et toute la page publique donnent le bon mot dans chaque langue", () => {
  const aide = code("src/data/helpKb.ts");
  for (const lg of LANGUES) assert.ok(aide.includes(motSuppression(lg)), `assistant d'aide : le mot « ${motSuppression(lg)} » manque`);
  assert.ok(!/taper SUPPRIMER puis/.test(aide), "l'assistant d'aide dit encore de taper SUPPRIMER à tout le monde");
  for (const lg of LANGUES) {
    if (lg === "fr") continue;
    const page = JSON.stringify(SUPPRESSION_COMPTE[lg]);
    assert.ok(!page.includes("SUPPRIMER"), `${lg} : la page publique cite encore le mot français`);
  }
  const ecran = code("src/components/settings/SettingsView.tsx");
  assert.match(ecran, /<b>\{motSuppression\(lang\)\}<\/b>/, "le mot affiché n'est plus celui exigé");
  assert.match(ecran, /placeholder=\{motSuppression\(lang\)\}/);
});

test("sans accès au compte : l'adresse de l'éditeur, un délai, aucun mot de passe demandé", () => {
  for (const lg of LANGUES) {
    const s2 = texte(lg, 2);
    assert.ok(s2.includes(EDITEUR.email), `${lg} : l'adresse de contact manque`);
    assert.match(s2, /30/, `${lg} : le délai de 30 jours manque`);
    assert.ok(SUPPRESSION_COMPTE[lg].intro?.join(" ").includes(EDITEUR.nom), `${lg} : l'éditeur n'est pas nommé`);
  }
});

test("ce que la page dit effacer, la route l'efface ; ce qu'elle garde est dit", () => {
  const route = code("src/app/api/account/delete/route.ts");
  for (const [motif, raison] of [
    [/for \(const seau of \["avatars", SEAU_PJ\]\)/, "photo de profil et pièces jointes"],
    [/from\("newsletter_subscribers"\)\.delete\(\)\.eq\("user_id", user\.id\)/, "lettre d'information"],
    [/from\("error_logs"\)\.delete\(\)\.eq\("user_id", user\.id\)/, "journal d'erreurs"],
    [/stripe\.subscriptions\.cancel\(abonnement/, "abonnement du site"],
    [/from\("profiles"\)\.delete\(\)\.eq\("id", user\.id\)/, "profil (et la cascade)"],
    [/await revoquer\(jetonDe\(String\(jeton\)\)\)/, "accès intervals.icu"],
    [/admin\.auth\.admin\.deleteUser\(user\.id\)/, "compte de connexion"],
  ] as const) {
    assert.match(route, motif, `la page promet d'effacer : ${raison}`);
  }
  // Ce qui reste, dans chaque langue : copies des messages chez leur destinataire, abonnement pris dans
  // l'application (le compte ne l'arrête pas), données d'intervals.icu.
  for (const lg of LANGUES) {
    const s4 = texte(lg, 4);
    assert.match(s4, /RevenueCat/, `${lg} : l'abonnement de l'application mobile`);
    assert.match(s4, /intervals\.icu/, `${lg} : les données restées chez intervals.icu`);
    assert.match(s4, /13/, `${lg} : la durée des statistiques`);
    // 03/12/2026 (@Trésorier) : les sauvegardes chiffrées gardent les données après la suppression ; la page
    // le dit, avec la même borne que le § 7 de la politique. Et aucune boutique n'est nommée : la page est
    // lue dans l'appli iPhone, et la politique ne nomme pas encore Google comme destinataire des achats.
    // « 13 mois » (les statistiques) contient « 3 mois » : l'assertion vise la phrase des sauvegardes.
    assert.match(s4, /(sauvegardes chiffrées|encrypted backups|verschlüsselten Sicherungen|copias de seguridad cifradas|cópias de segurança cifradas)[^.]*(?<!\d)3 (mois|months|Monate|meses)/, `${lg} : la durée des sauvegardes n'est pas dite`);
    assert.ok(!/Apple|Google/.test(s4), `${lg} : une boutique d'applications est nommée`);
    // Même lieu que le § 7 de la politique (« sors-les d'iCloud », 03/12/2026).
    assert.match(s4, /(sur son propre matériel, hors de tout service en ligne|on its own hardware, outside any online service|auf eigener Hardware, außerhalb jedes Online-Dienstes|en su propio equipo, fuera de cualquier servicio en línea|no seu próprio equipamento, fora de qualquer serviço online)/, `${lg} : le lieu des sauvegardes n'est pas dit`);
    // RevenueCat est notre SOUS-TRAITANT (§ 5 de la politique) : il garde l'historique pour notre compte, pas
    // « selon ses propres règles », et une demande le fait effacer (@Trésorier, 2e passe, 03/12/2026).
    assert.match(s4, /RevenueCat[^.]*(pour notre compte|on our behalf|in unserem Auftrag|por cuenta nuestra|por nossa conta)/, `${lg} : RevenueCat n'est pas présenté comme notre prestataire`);
  }
  // Un message envoyé a DEUX lignes (destinataire et expéditeur) : la copie du destinataire reste.
  assert.match(code("src/app/api/messages/route.ts"), /\{ user_id: destinataire, type: "athlete_message",/);
});

test("le pseudonyme des visites est effacé avec le compte, et la page comme la politique le disent", () => {
  // 03/12/2026 (@Trésorier, 3e passe) : `visites.compte` garde un pseudonyme STABLE du compte. La page disait
  // les statistiques « rattachées à aucun compte » : faux tant que ce pseudonyme restait.
  const route = code("src/app/api/account/delete/route.ts");
  assert.match(route, /const pseudonyme = pseudonymeCompte\(\{ sel: selVisites\(\), userId: user\.id \}\);/, "la suppression ne calcule plus le pseudonyme des visites");
  assert.match(route, /from\("visites"\)\.update\(\{ compte: null \}\)\.eq\("compte", pseudonyme\);\s*if \(eVisites\) return echec\(/, "la suppression n'efface plus le pseudonyme des visites, ou n'en lit plus l'erreur");
  // Seconde passe APRÈS la fermeture du compte, quelle qu'en soit l'issue : une page vue pendant la
  // suppression aurait réinscrit le pseudonyme.
  assert.match(route, /const secondePasseVisites = async \(\) => \{\s*if \(!pseudonyme\) return;\s*const \{ error: eVisites2 \} = await admin\.from\("visites"\)\.update\(\{ compte: null \}\)\.eq\("compte", pseudonyme\);\s*if \(eVisites2\) await journaliserEchec\(/, "plus de seconde passe sur les visites, ou son échec n'est plus écrit");
  const apres = route.slice(route.indexOf("admin.auth.admin.deleteUser(user.id)"));
  assert.match(apres, /if \(error\) \{[\s\S]{0,400}?await secondePasseVisites\(\);\s*return NextResponse\.json\(\{ error: DONNEES_EFFACEES/, "la seconde passe ne joue plus quand la fermeture du compte échoue");
  assert.match(apres, /\}\s*await secondePasseVisites\(\);\s*return NextResponse\.json\(\{ ok: true\b[^{}]*\}\);/, "la seconde passe ne joue plus après une suppression réussie");
  // Le MÊME sel des deux côtés, sinon la suppression cherche un pseudonyme qui n'existe pas.
  const visite = code("src/app/api/visite/route.ts");
  assert.match(visite, /const sel = selVisites\(\);/, "la route des visites ne prend plus le sel à la source unique");
  assert.match(visite, /compte: user \? pseudonymeCompte\(\{ sel, userId: user\.id \}\) : null/);
  for (const lg of LANGUES) {
    assert.match(texte(lg, 4), /(pseudonyme|pseudonym|Pseudonym|seudónimo|pseudónimo)[^.]*(effacé|erased|gelöscht|borra|apagado)/, `${lg} : la page ne dit plus que le pseudonyme des visites est effacé`);
    const s11 = (LEGAL[lg].privacy.sections.find((x) => x.title.startsWith("11. "))?.paras ?? []).join(" ");
    assert.match(s11, /(pseudonyme|pseudonym|Pseudonym|seudónimo|pseudónimo)[^.]*(effacé|erased|gelöscht|borra|apagado)/, `${lg} § 11 : la politique ne dit plus que le pseudonyme est effacé avec le compte`);
    assert.ok(!/irréversible|irreversible|umkehrbar|irreversível/.test(s11), `${lg} § 11 : « irréversible » est revenu (qui a la clé recalcule le pseudonyme)`);
  }
});

test("cinq langues complètes, mêmes sections, et aucun magasin ni système de téléphone nommé", () => {
  const n = SUPPRESSION_COMPTE.fr.sections.map((s) => (s.list ?? s.paras ?? []).length);
  for (const lg of LANGUES) {
    assert.deepEqual(SUPPRESSION_COMPTE[lg].sections.map((s) => (s.list ?? s.paras ?? []).length), n, `${lg} : sections différentes du français`);
    const tout = JSON.stringify(SUPPRESSION_COMPTE[lg]);
    assert.ok(!/Android|Google[ -]Play|\biOS\b|App[ -]Store/.test(tout), `${lg} : un magasin ou un système de téléphone est nommé`);
  }
});

test("la page Profil renvoie au bouton de suppression de l'app, pas à un e-mail (App Store 5.1.1(v), 17/12/2026)", () => {
  // Vu sur pacevo.fr le 17/12 : « pour supprimer ton compte, écris à … — suppression sous 30 jours ».
  // Apple refuse une application dont le compte ne se supprime que par e-mail.
  const profil = code("src/components/profile/ProfileSettings.tsx");
  assert.match(profil, /tr\("gdpr\.delPre"\)\}<Link href="\/dashboard\/settings\?onglet=compte"/, "le profil ne renvoie plus au bouton de suppression");
  assert.doesNotMatch(profil, /gdpr\.delPre"\)\}<b>\{EDITEUR\.email\}/, "le profil renvoie de nouveau à un e-mail");
  assert.doesNotMatch(profil, /sous 30 jours|within 30 days/, "le profil promet encore une suppression sous 30 jours");
});

console.log(`\n${passed} test(s) passé(s), ${fails.length} échec(s)`);
if (fails.length) { for (const f of fails) console.log("  ✗ " + f); process.exit(1); }
