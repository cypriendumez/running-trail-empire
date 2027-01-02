/**
 * L'EXAMEN BLANC D'APPLE (01/01/2027) : ce que quatre relectures ont trouvé avant le premier envoi.
 *  · l'appli disait « Ton abonnement est actif » avant que le serveur ait ouvert l'accès ;
 *  · une seule date ouvrait la vente sur le site ET dans l'appli : impossible de faire examiner
 *    l'achat sans vendre à de vrais clients ;
 *  · vente fermée, l'écran des formules accusait la connexion du téléphone ;
 *  · taille, poids et genre étaient exigés pour des calculs facultatifs (règle 5.1.1(v)) ;
 *  · une panne de la page amis s'annonçait comme une fonction « bientôt » disponible.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { etatVente, etatVenteAppli, OUVERTURE_VENTE_APPLI } from "../src/lib/billing/vente";
import { abonnementOuvert, achatEnAttente, attendreAcces, ecrireAchatEnAttente, PAUSES_ACCES_MS } from "../src/lib/natif/ecranFormules";
import { ACHAT_NATIF } from "../src/lib/natif/achatI18n";
import { brouillon, mesuresAEnregistrer, reprendre, tailleSaisie, type Reponses } from "../src/lib/onboarding/reprise";
import { SOCLE_T } from "../src/components/social/SocialHub";

let ok = 0, ko = 0;
async function t(nom: string, f: () => void | Promise<void>) {
  try { await f(); ok++; console.log(`  ✓ ${nom}`); } catch (e) { ko++; console.error(`  ✗ ${nom}\n    ${(e as Error).message}`); }
}
/** Le source sans commentaires, sans couper `://`. */
const code = (f: string) => readFileSync(f, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
const LANGS = ["fr", "en", "de", "es", "pt"] as const;
const ENV = { EDITEUR_STATUT: "Entrepreneur individuel, SIREN 732 829 320", MEDIATEUR_NOM: "Médiateur", MEDIATEUR_SITE: "https://exemple.fr" };
const LE = new Date("2027-02-10T12:00:00Z");

async function main() {
  await t("la date de l'appli ouvre l'achat de l'appli, et jamais la vente du site", () => {
    assert.equal(etatVenteAppli(ENV, LE, "2027-02-01", null).ouverte, true, "sa date atteinte, l'appli reste fermée");
    assert.equal(etatVente(ENV, LE, null).ouverte, false, "témoin : le site, lui, est fermé");
    assert.equal(etatVenteAppli(ENV, LE, "2027-02-11", null).ouverte, false, "ouverte la veille de sa date");
    assert.equal(etatVenteAppli(ENV, LE, null, null).ouverte, false, "ouverte sans aucune date");
    assert.equal(etatVenteAppli(ENV, LE, null, "2027-02-01").ouverte, true, "la vente ouverte partout n'ouvre pas l'appli");
    assert.deepEqual(etatVenteAppli({}, LE, "2027-02-01", null).manques, ["siren", "mediateur"], "la date de l'appli dispense du SIREN ou du médiateur");
    assert.ok(OUVERTURE_VENTE_APPLI === null || /^\d{4}-\d{2}-\d{2}$/.test(OUVERTURE_VENTE_APPLI), "ni null ni une date");
  });

  await t("le paiement du site ne lit jamais la date de l'appli ; l'achat du store, si", () => {
    assert.doesNotMatch(code("src/app/api/stripe/checkout/route.ts"), /etatVenteAppli|OUVERTURE_VENTE_APPLI/, "Stripe s'ouvrirait avec l'appli");
    assert.match(code("src/lib/billing/revenuecat.ts"), /vente: EtatVente = etatVenteAppli\(\)/, "un achat normal de l'appli serait journalisé « à rembourser »");
  });

  await t("attendreAcces relit jusqu'au oui, s'arrête au dernier essai, et une panne n'est pas un oui", async () => {
    let n = 0;
    assert.equal(await attendreAcces(async () => ++n === 3, [0, 0, 0, 0]), true);
    assert.equal(n, 3, "il continue après le oui, ou s'arrête avant");
    n = 0;
    assert.equal(await attendreAcces(async () => { n++; return false; }, [0, 0, 0]), false);
    assert.equal(n, 3);
    assert.equal(await attendreAcces(async () => { throw new Error("réseau"); }, [0, 0]), false, "une panne est prise pour un accès ouvert");
    const fin = await Promise.race([attendreAcces(() => new Promise(() => {}), [0, 0], 20), new Promise((r) => setTimeout(() => r("pendu"), 1500))]);
    assert.equal(fin, false, "une requête sans réponse laisse le sablier tourner");
    const total = PAUSES_ACCES_MS.reduce((a, b) => a + b, 0);
    assert.ok(total >= 15_000 && total <= 30_000, `${total} ms d'attente`);
  });

  await t("un essai gratuit, une panne ou un visiteur ne sont pas un abonnement ouvert", () => {
    assert.equal(abonnementOuvert({ connecte: true, jours: 5, vente: true, abonnement: null }), false, "l'essai passe pour un abonnement");
    for (const r of [null, undefined, {}, { connecte: true, error: "Profil illisible" }]) assert.equal(abonnementOuvert(r), false);
    assert.equal(abonnementOuvert({ abonnement: "autre" }), true);
    assert.equal(abonnementOuvert({ abonnement: "site" }), true);
    assert.match(code("src/app/pricing/page.tsx"), /const accesOuvert = async[^{]*\{\s*const r = await fetch\("\/api\/billing\/essai", \{ cache: "no-store" \}\);\s*return abonnementOuvert\(r\.ok \? await r\.json\(\) : null\);\s*\};/, "la page ne lit plus la réponse du serveur");
  });

  await t("un achat payé, accès pas encore ouvert, se redit à la réouverture : même compte, 24 h", () => {
    const le = 1_800_000_000_000, note = ecrireAchatEnAttente("u1", le);
    assert.equal(achatEnAttente(note, "u1", le + 60_000), true, "l'appli rouverte oublie l'achat");
    assert.equal(achatEnAttente(note, "u2", le + 60_000), false, "un autre compte hérite de l'achat");
    assert.equal(achatEnAttente(note, null, le), false);
    assert.equal(achatEnAttente(note, "u1", le + 24 * 3600_000), false, "l'achat bloque le bouton pour toujours");
    for (const b of [null, "", "{", "null", "{}"]) assert.equal(achatEnAttente(b, "u1", le), false);
    const p = code("src/app/pricing/page.tsx");
    assert.match(p, /if \(r === "achete"\) \{\s*noterAchat\(id\);/, "l'achat n'est pas noté avant l'attente");
    assert.match(p, /const noterAchat = \(id: string\) => \{ try \{ localStorage\.setItem\(CLE_ACHAT_EN_ATTENTE, ecrireAchatEnAttente\(id, Date\.now\(\)\)\)/);
    assert.match(p, /else \{ noterAchat\(id\); setActivation\(true\);/, "une restauration sans accès s'oublie à la fermeture de l'appli");
    assert.match(p, /\|\| \(natif && plan\.cle !== "gratuit" && !noteLue\)\}/, "le bouton d'achat s'allume avant d'avoir cherché un achat en attente");
    assert.match(p, /addEventListener\("visibilitychange", relire\)/, "accès ouvert pendant l'absence : le message reste");
    assert.match(p, /if \(achatEnAttente\(brut, id, Date\.now\(\)\)\) setActivation\(true\)/, "la note n'est pas relue");
    assert.ok(p.indexOf("natif && activation ?") < p.indexOf("essai?.vente === false ? ("), "vente fermée, le message d'un achat reçu est masqué");
    assert.match(p, /if \(!redirige\) setLoading\(null\);/, "le bouton d'achat se rallume avant la redirection");
    assert.match(p, /onClick=\{restaurer\} disabled=\{restauration \|\| loading !== null\}/, "« Restaurer » se relance pendant la vérification");
  });

  await t("« abonnement actif » et « achats restaurés » ne s'affichent qu'après relecture du serveur", () => {
    const p = code("src/app/pricing/page.tsx");
    assert.match(p, /if \(r === "achete"\) \{[\s\S]{0,160}?if \(await attendreAcces\(accesOuvert\)\) \{[\s\S]{0,160}?toast\.success\(N\.merci\);[\s\S]{0,120}?\} else setActivation\(true\);/, "achat annoncé actif sans relecture");
    assert.match(p, /if \(r === "restaure"\) \{\s*if \(await attendreAcces\(accesOuvert\)\) \{ toast\.success\(N\.restaure\);[\s\S]{0,160}?else \{ noterAchat\(id\); setActivation\(true\);/, "restauration annoncée sans relecture");
    assert.match(p, /natif && activation \? \(\s*<p role="status"[^>]*>\s*\{N\.activation\.replace\("\{email\}", EDITEUR\.email\)\}/, "achat en cours d'activation : le bouton d'achat reste affiché");
    for (const l of LANGS) assert.match(ACHAT_NATIF[l].activation, /\{email\}/, `${l} : aucun recours si l'activation ne vient pas`);
  });

  await t("vente fermée dans l'appli : ni choix de durée, ni prix, ni « vérifie ta connexion », ni « bientôt »", () => {
    const p = code("src/app/pricing/page.tsx");
    assert.match(p, /const fermeeAppli = natif && essai\?\.vente === false;/);
    for (const [quoi, r] of [
      ["le choix mois / an", /\$\{fermeeAppli \? "hidden" : ""\}/],
      ["« prix non chargés »", /etatPrix === "vide" && !fermeeAppli &&/],
      ["« connecte-toi pour voir les prix »", /etatPrix === "deconnecte" && !fermeeAppli &&/],
      ["le prix", /plan\.cle === "gratuit" \|\| fermeeAppli \? undefined/],
      ["la note de paiement", /\{!fermeeAppli && <p [^>]*>\{N\.note\[plateforme\]\}/],
      ["« crée ton compte gratuit »", /\{natif \? N\.indispo : P\.venteFermee\}/],
    ] as const) assert.match(p, r, `vente fermée, l'appli montre encore ${quoi}`);
    for (const l of LANGS) assert.doesNotMatch(ACHAT_NATIF[l].indispo, /bientôt|soon|bald|pronto|em breve|encore|yet|aún|ainda/i, `${l} : promet encore « bientôt »`);
  });

  await t("l'écran d'achat dit que le paiement est immédiat, malgré les jours d'essai", () => {
    const attendu = { fr: /débité dès la confirmation/, en: /charged as soon as you confirm/, de: /sofort bei der Kaufbestätigung/, es: /en cuanto confirmas/, pt: /assim que confirmas/ };
    for (const l of LANGS) for (const s of ["ios", "android"] as const) assert.match(ACHAT_NATIF[l].note[s], attendu[l], `${l} ${s}`);
  });

  await t("taille, poids et genre facultatifs : rien d'exigé, rien d'inventé, et le questionnaire avance", () => {
    const o = code("src/app/onboarding/page.tsx");
    assert.doesNotMatch(o, /\[!profile\.(height_cm|weight_kg|gender),/, "une de ces réponses bloque encore « Continuer »");
    assert.match(o, /\[!!profile\.height_cm && !mesureValide/, "une taille impossible n'est plus refusée");
    assert.match(o, /\[!!profile\.weight_kg && !mesureValide/, "un poids impossible n'est plus refusé");
    assert.match(o, /\.\.\.mesuresAEnregistrer\(profile, repriseReussie\.current\),/, "« Terminer » n'écrit plus taille, poids et genre");
    assert.equal(o.match(/repriseReussie\.current = /g)?.length, 1, "le drapeau de reprise s'éteint en route : une valeur retirée resterait en base");
    assert.match(o, /setRepris\(true\);\s*repriseReussie\.current = true;/, "une reprise réussie n'est plus retenue");
    const rien = { height_cm: "", weight_kg: "", gender: "" as const };
    assert.deepEqual(mesuresAEnregistrer(rien, false), {}, "relecture ratée : des cases vides effacent ce qui est en base");
    assert.deepEqual(mesuresAEnregistrer(rien, true), { height_cm: null, weight_kg: null, gender: null }, "une réponse retirée par le coureur reste en base");
    assert.deepEqual(mesuresAEnregistrer({ height_cm: "175", weight_kg: "70,5", gender: "female" }, false), { height_cm: 175, weight_kg: 70.5, gender: "female" });
    const pr = code("src/components/profile/ProfileSettings.tsx");
    assert.match(pr, /gender: form\.gender \|\| null,/, "genre sauté à l'inscription : impossible à renseigner ensuite");
    assert.match(pr, /<select id=\{`\$\{cid\}-genre`\} value=\{form\.gender\}/, "pas de champ genre dans le profil");
    assert.equal(tailleSaisie(""), null);
    assert.equal(tailleSaisie("175,4"), 175);
    const vides = { age: "30", height_cm: "", weight_kg: "", gender: "" } as unknown as Reponses;
    assert.deepEqual(brouillon("profile", vides), { age: 30, height_cm: null, weight_kg: null, gender: null });
    assert.equal(reprendre({ age: 30, onboarding_completed: false })?.etape, "training", "sans taille ni poids, on revient sans fin à la première étape");
    assert.equal(reprendre({ age: 12, gender: "male", onboarding_completed: false })?.etape, "profile", "l'âge, lui, reste exigé");
  });

  await t("une panne de la page amis se dit en panne, avec « Réessayer », et se journalise", () => {
    for (const l of LANGS) {
      assert.doesNotMatch(`${SOCLE_T[l].titre} ${SOCLE_T[l].texte}`, /bientôt|soon|bald|pronto|em breve|base de d|datenbank|database/i, `${l} : annonce une fonction inachevée`);
      assert.ok(SOCLE_T[l].reessayer);
    }
    assert.match(code("src/app/dashboard/communaute/page.tsx"), /if \(published\.error\) \{\s*await journaliserEchec\(/, "la panne reste muette");
  });

  await t("ni fenêtre du navigateur à l'import, ni notification vide, ni bouton GPX invisible au doigt", () => {
    assert.doesNotMatch(code("src/app/dashboard/sync/page.tsx"), /\balert\(/);
    assert.doesNotMatch(code("src/components/settings/SettingsView.tsx"), /toast\(v \? "" : ""\)/);
    assert.doesNotMatch(code("src/components/parcours/ParcoursBrowser.tsx"), /shadow-lg opacity-0/, "sans survol, le bouton GPX reste invisible");
    assert.match(code("src/components/parcours/ParcoursBrowser.tsx"), /p-4 \[@media\(hover:none\)\]:pb-14/, "au doigt, le bouton GPX couvre la source du parcours");
    assert.match(code("src/components/profile/ProfileSettings.tsx"), /\{plateforme \? \(ACHAT_NATIF\[lang as Lang\] \?\? ACHAT_NATIF\.fr\)\.indispo : tr\("sub\.venteFermee"\)\}/, "le profil de l'appli dit encore « pas encore ouverts »");
  });

  await t("les notes pour Apple tiennent dans 4000 octets, et les 5 descriptions dans 4000 caractères", () => {
    const f = readFileSync("appli/store/fiche-app-store.md", "utf8");
    const bloc = (apres: string, de = 0) => { const i = f.indexOf(apres, de); assert.ok(i >= 0, apres); const a = f.indexOf("```\n", i) + 4; return f.slice(a, f.indexOf("\n```", a)); };
    const notes = Buffer.byteLength(bloc("#### Notes pour l'examen"));
    assert.ok(notes <= 4000, `${notes} octets`);
    assert.doesNotMatch(bloc("#### Notes pour l'examen"), /erases all data/i, "les notes nient ce que la page publique dit garder");
    assert.match(f, /OUVERTURE_VENTE_APPLI/, "la fiche ferait ouvrir la vente du site pour passer l'examen");
    const descriptions = [...f.matchAll(/^#### Description \(≤ 4000\)/gm)].map((m) => bloc("#### Description", m.index));
    assert.equal(descriptions.length, 5);
    for (const d of descriptions) {
      assert.ok(d.length <= 4000, `${d.length} caractères`);
      assert.doesNotMatch(d, /variabilit/i, "une langue promet la variabilité cardiaque, que la description française ne promet pas");
    }
  });

  console.log(`\nexamen-apple : ${ok} passés, ${ko} échec(s)`);
  if (ko) process.exit(1);
}
void main();
