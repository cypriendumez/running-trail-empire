/**
 * LA PAGE PPS : CLAIRE, ET SANS DATE IMPOSSIBLE.
 *
 * Défauts constatés le 06/12/2026 en sondant la page en ligne :
 *   1. POST /api/pps { expiresAt: "2026-13-45" } répondait 200 et ENREGISTRAIT la date ;
 *   2. un corps `null` faisait planter la route (500 au lieu d'un refus) ;
 *   3. vide, le champ date de Safari affichait la date du jour : « Expire le 06/12/2026 »
 *      semblait déjà rempli ;
 *   4. sur téléphone, deux écrans et demi de texte avant d'arriver à la saisie ;
 *   5. une date déjà passée (01/01/2026) s'affichait « Tu peux courir toute course
 *      jusqu'au 1 janvier 2026 inclus », et une année tapée de travers (2072) passait
 *      sans un mot pour un pass valable 46 ans.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { jourValide, formaterSaisieDate, saisieVersJour, jourVersSaisie, ppsVerdict, ppsExpiration, couvertureCourses, expirationDouteuse } from "../src/lib/pps/status";
import { PPS_T } from "../src/lib/pps/ppsI18n";

let passed = 0;
const fails: string[] = [];
function test(nom: string, fn: () => void) {
  try { fn(); passed++; console.log(`  ✓ ${nom}`); }
  catch (e) { fails.push(`${nom} — ${(e as Error).message}`); console.log(`  ✗ ${nom}`); }
}
const codeNu = (f: string) => readFileSync(f, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");

console.log("Page PPS");

test("une date qui n'existe pas n'est pas une date", () => {
  for (const d of ["2026-13-45", "2027-02-30", "2027-02-29", "2026-04-31", "2026-00-10", "24/03/2027", "", null, 20270324])
    assert.equal(jourValide(d), false, `acceptée : ${d}`);
  for (const d of ["2027-03-24", "2028-02-29", "2026-12-31"]) assert.equal(jourValide(d), true, `refusée : ${d}`);
  // Le verdict ne transforme pas un « 30 février » en échéance réelle.
  assert.equal(ppsVerdict({ expiresAt: "2027-02-30", obtainedAt: null }, null, new Date("2026-12-06T12:00:00")).kind, "inconnu");
});

test("la date se tape comme sur le pass, les barres se placent seules", () => {
  assert.equal(formaterSaisieDate("24032027"), "24/03/2027");
  assert.equal(formaterSaisieDate("24/03/2027"), "24/03/2027");
  assert.equal(formaterSaisieDate("24.03.2027"), "24/03/2027");
  assert.equal(formaterSaisieDate("2403"), "24/03");
  assert.equal(formaterSaisieDate("2"), "2");
  assert.equal(formaterSaisieDate("240320271234"), "24/03/2027", "plus de huit chiffres débordent");
  assert.equal(formaterSaisieDate("abc"), "");
  assert.equal(formaterSaisieDate("2027-03-24"), "24/03/2027", "une date ISO collée devient « 20/27/0324 »");
});

test("la saisie devient la date ISO, et seulement si elle existe", () => {
  assert.equal(saisieVersJour("24/03/2027"), "2027-03-24");
  assert.equal(saisieVersJour(" 29/02/2028 "), "2028-02-29");
  for (const s of ["30/02/2027", "24/13/2027", "24/03/27", "24/03", "", "2027-03-24"]) assert.equal(saisieVersJour(s), null, `acceptée : ${s}`);
  assert.equal(jourVersSaisie("2027-03-24"), "24/03/2027");
  assert.equal(jourVersSaisie(null), "");
  assert.equal(jourVersSaisie("2027-02-30"), "");
  assert.equal(saisieVersJour(jourVersSaisie("2027-03-24")), "2027-03-24");
});

test("la route refuse une date impossible et ne plante pas sur un corps qui n'est pas un objet", () => {
  const r = codeNu("src/app/api/pps/route.ts");
  assert.match(r, /if \(v !== null && !jourValide\(v\)\) return NextResponse\.json\(\{ error: `\$\{nom\} invalide` \}, \{ status: 400 \}\);/, "« 2026-13-45 » est de nouveau enregistré");
  assert.match(r, /const body = \(brut && typeof brut === "object" && !Array\.isArray\(brut\) \? brut : \{\}\) as Partial<PpsStatus>;/, "un corps null fait planter la route");
});

test("le champ « Expire le » n'est plus un champ date que Safari préremplit", () => {
  const v = codeNu("src/components/pps/PpsVerifier.tsx");
  assert.doesNotMatch(v, /type="date"/);
  assert.match(v, /<input id="pps-e" type="text" inputMode="numeric" value=\{saisieDate\}/);
  assert.match(v, /onChange=\{\(e\) => \{ setSaisieDate\(formaterSaisieDate\(e\.target\.value\)\)/);
  assert.match(v, /const expiresAt = saisieVersJour\(saisieDate\) \?\? "";/);
  // Un pass déjà enregistré est repris ; une expiration impossible retombe sur l'obtention.
  assert.match(v, /useState\(jourVersSaisie\(jourValide\(initial\?\.expiresAt\) \? initial\.expiresAt : ppsExpiration\(initial\?\.obtainedAt\)\)\)/, "un pass enregistré n'est plus repris dans le champ");
  assert.equal(jourVersSaisie(ppsExpiration("2026-03-24")), "24/03/2027");
  // L'erreur est reliée au champ et lue par un lecteur d'écran.
  assert.match(v, /aria-describedby="pps-e-aide"/);
  assert.match(v, /aria-invalid=\{dateBancale \|\| \(montrerErreurDate && dateIncomplete\)\}/);
  assert.match(v, /<p id="pps-e-aide" role=\{dateBancale \|\| \(montrerErreurDate && dateIncomplete\) \? "alert" : anneeDouteuse \? "status" : undefined\}/, "l'erreur de date n'est pas annoncée");
  // Une date commencée mais fausse n'est pas envoyée comme « pas de date ».
  assert.match(v, /const dateIncomplete = !licensed && saisieDate\.length > 0 && !expiresAt;/);
  assert.match(v, /if \(dateIncomplete\) \{ setMontrerErreurDate\(true\); champDate\.current\?\.focus\(\); return; \}\s*setEtat\("envoi"\);/, "une date incomplète est enregistrée comme vide");
});

test("la page : deux gestes en tête, les étapes seulement s'il faut agir, l'explication repliée", () => {
  const p = codeNu("src/app/dashboard/pps/page.tsx");
  assert.match(p, /<PpsStatusCard status=\{status\} raceDate=\{prochaineCourse\} ancreSaisie="#mon-pps" \/>/, "le bouton « J'ai déjà mon pass » a disparu");
  assert.match(p, /const agir = ppsDemandeAction\(ppsVerdict\(status, prochaineCourse, new Date\(`\$\{today\}T12:00:00`\)\)\);/);
  assert.match(p, /\{agir && \(\s*<section/, "les étapes s'affichent à qui a déjà un pass valable");
  assert.match(p, /<section id="mon-pps"/, "l'ancre du bouton ne mène plus nulle part");
  assert.match(p, /<details className="group mt-\d/, "l'explication n'est plus repliée");
  assert.match(p, /\[&::-webkit-details-marker\]:hidden/, "Safari affiche un triangle orphelin");
  const c = codeNu("src/components/pps/PpsStatusCard.tsx");
  assert.match(c, /\{ancreSaisie && \(\s*<a href=\{ancreSaisie\}/);
  // La carte juge sur le jour du coureur, comme la page.
  assert.match(c, /ppsVerdict\(status, raceDate, new Date\(`\$\{aujourdhui\}T12:00:00`\)\)/, "la carte et la page divergent à minuit");
  // Cibles tactiles d'au moins 40 px.
  assert.equal((c.match(/min-h-10 rounded-xl/g) ?? []).length, 3, "un bouton de la carte passe sous 40 px");
});

test("les nouveaux textes existent dans les cinq langues, et les étapes tiennent en une ligne", () => {
  for (const [l, t] of Object.entries(PPS_T)) {
    for (const k of ["dejaUnPass", "enSavoirPlus", "champDateExemple", "dateInvalide"] as const) assert.ok(t[k]?.trim(), `${l}.${k} vide`);
    assert.equal(t.etapes.length, 4, `${l} : quatre étapes`);
    for (const e of t.etapes) assert.ok(e.length <= 70, `${l} : étape trop longue (« ${e} »)`);
    assert.ok(t.sousTitre.length <= 90, `${l} : sous-titre trop long`);
    assert.match(t.sousTitre, /FFA/, `${l} : le sous-titre oublie que les licenciés FFA sont dispensés`);
    assert.match(t.champDateExemple, /^[A-Z]{2}\/[A-Z]{2}\/[A-Z]{4}$/, `${l} : l'exemple de date n'a plus la forme du pass`);
  }
});

test("un pass expiré n'est jamais annoncé comme une couverture", () => {
  const T = new Date("2026-12-06T12:00:00");
  const r = couvertureCourses({ expiresAt: "2026-01-01", obtainedAt: null }, [{ date: "2027-01-10", nom: "Cross" }], T);
  assert.equal(r.expire, true);
  assert.equal(r.courses[0].couverte, false);
  assert.equal(couvertureCourses({ expiresAt: "2027-03-24", obtainedAt: null }, [], T).expire, false);
  assert.equal(couvertureCourses({ expiresAt: "2026-12-06", obtainedAt: null }, [], T).expire, false, "le jour même, il vaut encore");
  // L'écran choisit le texte « expiré » AVANT celui de la couverture.
  const code = codeNu("src/components/pps/PpsVerifier.tsx");
  assert.match(code, /res\.derniereDate && res\.expire \? t\.jusquAExpire\(/);
  assert.ok(code.indexOf("t.jusquAExpire(") < code.indexOf("t.jusquA(jourLisible"), "le texte expiré doit passer en premier");
});

test("une année tapée de travers est signalée, pas une échéance de 12 mois", () => {
  const T = new Date("2026-12-06T12:00:00");
  assert.equal(expirationDouteuse("2072-03-31", T), true);
  assert.equal(expirationDouteuse("2028-03-31", T), true);
  assert.equal(expirationDouteuse("2027-12-06", T), false, "pass pris aujourd'hui : 12 mois pile");
  assert.equal(expirationDouteuse("2028-01-06", T), false, "un mois de marge");
  assert.equal(expirationDouteuse("2026-01-01", T), false);
  assert.equal(expirationDouteuse("", T), false);
  assert.match(codeNu("src/components/pps/PpsVerifier.tsx"), /anneeDouteuse \? <span[^>]*>\{t\.anneeDouteuse\}/);
  assert.match(codeNu("src/components/pps/PpsVerifier.tsx"), /<Link href="\/dashboard\/races"[^>]*>\{t\.aucuneCourse\}/, "« aucune course » mène aux courses");
});

test("« expiré » et « année douteuse » existent dans les cinq langues", () => {
  for (const [l, t] of Object.entries(PPS_T)) {
    assert.ok(t.jusquAExpire("1 janvier 2026").includes("1 janvier 2026"), `${l} : jusquAExpire`);
    assert.ok(t.anneeDouteuse.length > 10, `${l} : anneeDouteuse`);
  }
});

console.log(`\n${passed} test(s) passé(s), ${fails.length} échec(s)`);
if (fails.length) { for (const f of fails) console.log("  ✗ " + f); process.exit(1); }
