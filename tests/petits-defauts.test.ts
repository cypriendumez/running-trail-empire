/**
 * PETITS DÉFAUTS DE L'AUDIT DU SITE DU 18/12/2026 — chacun constaté en ligne.
 *
 *  · titres et descriptions des pages publiques figés en français pour tous les visiteurs ;
 *  · dates des courses en français sur /courses en anglais, description des fiches aussi ;
 *  · /login, /signup, mot de passe : indexables par Google ;
 *  · « 7 j » affiché tel quel dans les cinq langues ;
 *  · « parcours vérifiés » sur la connexion, « cartographiés » sur l'accueil ;
 *  · plan du site : chaque adresse « modifiée à l'instant » à chaque lecture.
 *
 * Chaque assertion porte un repère [Pxx] ; preuve par mutation : code de sortie 1.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { META_PUBLIQUES } from "../src/lib/i18n/metaPubliques";
import { TITRE_ACCUEIL } from "../src/lib/brand/entite";
import { dateEnClair, descriptionPage } from "../src/lib/races/publique";
import { chiffreAffiche, CHIFFRES } from "../src/lib/brand/stats";
import { AUTH } from "../src/components/auth/authI18n";
import { LANDING } from "../src/components/landing/landingI18n";
import { dateFrancaise } from "../src/lib/time/dateFrancaise";

let ok = 0;
let ko = 0;
function test(nom: string, f: () => void) {
  try { f(); ok++; console.log(`  ✓ ${nom}`); }
  catch (e) { ko++; console.log(`  ✗ ${nom}\n    ${(e as Error).message}`); }
}
const LANGUES = ["fr", "en", "de", "es", "pt"] as const;
const sansCommentaires = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
const code = (p: string) => sansCommentaires(readFileSync(p, "utf8"));

test("titres et descriptions publics traduits", () => {
  for (const [page, parLangue] of Object.entries(META_PUBLIQUES)) {
    for (const lg of LANGUES) {
      assert.ok(parLangue[lg]?.title && parLangue[lg]?.description, `[P01] ${page}/${lg} : titre ou description manquant`);
      if (lg !== "fr") assert.notEqual(parLangue[lg].description, parLangue.fr.description, `[P02] ${page}/${lg} : description restée en français`);
    }
  }
  assert.equal(META_PUBLIQUES.accueil.fr.title, TITRE_ACCUEIL, "[P03] le titre français de l'accueil ne vient plus de TITRE_ACCUEIL");
  for (const lg of LANGUES) assert.ok(META_PUBLIQUES.accueil[lg].title.length <= 60, `[P04] accueil/${lg} : titre trop long pour un résultat`);
});

test("chaque page publique lit son titre dans la langue du visiteur", () => {
  const pages: [string, string][] = [
    ["src/app/confidentialite/page.tsx", "confidentialite"], ["src/app/terms/page.tsx", "terms"],
    ["src/app/robot/page.tsx", "robot"], ["src/app/suppression-compte/page.tsx", "suppression"],
    ["src/app/contact/page.tsx", "contact"], ["src/app/blog/layout.tsx", "blog"],
    ["src/app/mentions-legales/page.tsx", "mentions"], ["src/app/pricing/layout.tsx", "pricing"],
    ["src/app/avis/page.tsx", "avis"],
  ];
  for (const [f, cle] of pages) {
    const c = code(f);
    assert.match(c, new RegExp(`generateMetadata = metaPublique\\("${cle}"`), `[P05] ${f} : titre figé`);
    assert.doesNotMatch(c, /export const metadata\b/, `[P06] ${f} : un metadata figé est revenu`);
  }
  const layout = code("src/app/layout.tsx");
  assert.match(layout, /export async function generateMetadata[\s\S]*META_PUBLIQUES\.accueil\[lang\]/, "[P07] l'accueil ne traduit plus son titre");
  assert.match(code("src/lib/i18n/metaPubliques.ts"), /await getPublicLang\(\)/, "[P08] la langue n'est plus celle du visiteur");
});

test("dates et descriptions des courses dans la langue", () => {
  assert.equal(dateEnClair("2027-05-03"), "3 mai 2027", "[P10] la date française a changé");
  assert.equal(dateEnClair("2027-05-03", "en"), "3 May 2027", "[P11] la date anglaise n'est pas en anglais");
  assert.equal(dateEnClair("2027-12-31", "de"), "31. Dezember 2027", "[P12] la date allemande a glissé ou n'est pas en allemand");
  assert.equal(dateEnClair("2099-01-01".slice(0, 4) + "-13-01", "en"), "", "[P13] un mois impossible donne une date");
  const c = { name: "Trail des Monts", city: "Lyon", date: "2027-05-03", distance_km: 21 };
  assert.match(descriptionPage(c), /le 3 mai 2027 à Lyon/, "[P14] la description française a changé");
  const en = descriptionPage(c, "en");
  assert.match(en, /on 3 May 2027 in Lyon/, "[P15] la description anglaise reste en français");
  assert.doesNotMatch(en, /inscription|dénivelé| et /, "[P16] il reste du français dans la description anglaise");
  assert.match(code("src/app/courses/Liste.tsx"), /dateEnClair\(String\(c\.date\), lang\)/, "[P17] la liste des courses ne passe pas la langue");
  const fiche = code("src/app/courses/[slug]/page.tsx");
  assert.match(fiche, /dateEnClair\(String\(c\.date\), lang\)/, "[P18] la fiche ne passe pas la langue à la date");
  assert.match(fiche, /descriptionPage\(c, lang\)/, "[P19] la fiche ne passe pas la langue à la description");
});

test("connexion, inscription et mot de passe hors de Google", () => {
  assert.match(code("src/lib/i18n/titresPages.ts"), /horsMoteurs \? \{ robots: \{ index: false/, "[P20] l'option horsMoteurs ne pose plus noindex");
  for (const [d, cle] of [["login", "connexion"], ["signup", "inscription"], ["forgot-password", "motDePasseOublie"], ["reset-password", "nouveauMotDePasse"]]) {
    assert.match(code(`src/app/(auth)/${d}/layout.tsx`), new RegExp(`metadataTitre\\("${cle}", \\{ horsMoteurs: true \\}\\)`), `[P21] /${d} reste indexable`);
  }
});

test("« 7 j » et « parcours » dans la langue de l'écran", () => {
  assert.equal(chiffreAffiche(CHIFFRES.plan, "fr"), "7 j", "[P30] le français a changé");
  assert.equal(chiffreAffiche(CHIFFRES.plan, "en"), "7 d", "[P31] « 7 j » reste en anglais");
  assert.equal(chiffreAffiche(CHIFFRES.plan, "de"), "7 T", "[P32] « 7 j » reste en allemand");
  assert.equal(chiffreAffiche(CHIFFRES.parcours, "en"), CHIFFRES.parcours, "[P33] un autre chiffre est modifié");
  assert.match(code("src/app/(accueil)/page.tsx"), /chiffreAffiche\(CHIFFRES\.plan, lang\)/, "[P34] l'accueil affiche « 7 j » brut");
  assert.match(code("src/components/auth/AuthShell.tsx"), /chiffreAffiche\(valeur, lang\)/, "[P35] la connexion affiche « 7 j » brut");
  for (const lg of LANGUES) {
    assert.equal(AUTH[lg].shell.stats[0], LANDING[lg].stats.routes.charAt(0).toLowerCase() + LANDING[lg].stats.routes.slice(1),
      `[P36] ${lg} : la connexion ne dit pas comme l'accueil « ${LANDING[lg].stats.routes} »`);
  }
});

test("plan du site : plus de date inventée", () => {
  const s = code("src/app/sitemap.ts");
  assert.doesNotMatch(s, /new Date\(\)/, "[P40] le plan du site redate tout à l'instant de la demande");
  assert.match(s, /maj: dateFrancaise\(a\.maj\)/, "[P41] les articles ne portent plus leur vraie date");
  assert.equal(dateFrancaise("21 août 2026")?.toISOString().slice(0, 10), "2026-08-21", "[P42] la date d'article est mal lue");
  assert.equal(dateFrancaise("1er décembre 2026")?.toISOString().slice(0, 10), "2026-12-01", "[P43] « 1er » est mal lu");
  assert.equal(dateFrancaise("bientôt"), null, "[P44] un texte sans date devient une date");
});

console.log(`petits-defauts : ${ok} réussi(s), ${ko} échec(s)`);
if (ko) process.exit(1);
