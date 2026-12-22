/**
 * CRASH-TESTS DU 22/12/2026 — des écrans qui donnaient deux réponses à la même question.
 * Chaque test fige un défaut vu en production avec un vrai compte.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { arrondiAnnonce } from "../src/lib/races/catalogue";
import { nomLigue } from "../src/components/gamification/leaguesI18n";
import { AUTH } from "../src/components/auth/authI18n";
import { WAITLIST_I18N } from "../src/components/landing/waitlistI18n";
import { BLOG } from "../src/app/blog/blogI18n";
import { estBruitDeDev } from "../src/lib/admin/bugs";
import { COMPARATEUR_ACTIF } from "../src/lib/shop/comparateurActif";
import { LEGAL } from "../src/app/legalI18n";
import { TEXTES } from "../src/lib/indicateurs/textes";
import { T } from "../src/lib/i18n/translations";

let passed = 0; const fails: string[] = [];
function test(nom: string, fn: () => void) {
  try { fn(); passed++; console.log(`  ✓ ${nom}`); }
  catch (e) { fails.push(`${nom} — ${(e as Error).message}`); console.log(`  ✗ ${nom}`); }
}
const code = (f: string) => readFileSync(f, "utf8").replace(/\/\*[\s\S]*?\*\//g, "")
  .split("\n").map((l) => l.replace(/(^|[^:])\/\/.*$/, "$1")).join("\n");
const LANGUES = ["fr", "en", "de", "es", "pt"] as const;

test("les zones cardiaques d'Enregistrer ont les bornes des Cours", () => {
  const bornes = (src: string, motif: RegExp) => [...src.matchAll(motif)].map((m) => [Number(m[1]), Number(m[2])]);
  const ghost = code("src/components/ghost-runner/GhostRunner.tsx");
  const debut = ghost.indexOf("const HR_ZONES = [");
  const a = bornes(ghost.slice(debut, ghost.indexOf("];", debut)), /lo: ([\d.]+), hi: ([\d.]+)/g);
  const b = bornes(code("src/app/dashboard/cours/page.tsx"), /z\(\d, ([\d.]+), ([\d.]+), "Z\d"\)/g);
  assert.equal(b.length, 5, "les zones des Cours ne se lisent plus");
  assert.deepEqual(a, b);
});

test("la cible affichée est celle que la voix fait tenir", () => {
  const src = code("src/components/ghost-runner/GhostRunner.tsx");
  assert.match(src, /const cible = cibleDeZone\(hrZone\);/, "le guidage ne lit plus la source commune");
  assert.equal((src.match(/cibleTexte/g) ?? []).length, 3, "un des deux écrans « Cible » ne montre plus la fenêtre guidée");
  assert.doesNotMatch(src, /bpmZone\(HR_ZONES\[hrZone - 1\]\)/, "la largeur de zone est revenue sous « Cible »");
});

test("un jour de repos n'est pas compté comme une séance au calendrier", () => {
  const src = code("src/components/training/CalendarView.tsx");
  assert.match(src, /const aFaire = sessions\.filter\(\(s\) => categoryOf\(s\.type\) !== "rest"\);/);
  assert.match(src, /weekCount = aFaire\.filter/);
  assert.match(src, /upcomingCount = aFaire\.filter/);
  assert.match(src, /const count = cats\.filter\(\(c\) => c !== "rest"\)\.length/);
});

test("le nombre de courses annoncé est compté, arrondi vers le bas, et absent si la lecture échoue", () => {
  assert.equal(arrondiAnnonce(5692), 5600);
  assert.equal(arrondiAnnonce(5700), 5700);
  assert.equal(arrondiAnnonce(999), null);
  assert.equal(arrondiAnnonce(null), null);
  const cat = code("src/lib/races/catalogue.ts");
  const lecture = cat.slice(cat.indexOf("const compterCoursesAVenir"), cat.indexOf('["nombre-courses-a-venir"]'));
  assert.match(lecture, /await journaliserEchecUneFois[\s\S]*throw new Error/, "l'échec n'atteint plus error_logs, ou reste en cache un jour");
  assert.match(lecture, /sansCoursesNextrunExclues\(sansCoursesExclues\(/, "des courses écartées seraient comptées");
  const signature = /const SIGNATURE = "([^"]+)"/.exec(cat)?.[1];
  assert.equal((cat.match(/source: "catalogue", url: SIGNATURE/g) ?? []).length, 2);
  assert.equal(estBruitDeDev({ message: "nombre de courses : refus", url: signature } as Parameters<typeof estBruitDeDev>[0]), false, "/admin › Bugs masquerait cet échec");
  assert.match(cat, /Promise\.race\(\[compte, delai\]\)/, "une base lente retarderait la connexion");
  assert.match(cat, /after\(async/, "le dépassement n'est plus journalisé hors du rendu");
  assert.match(code("src/app/(auth)/layout.tsx"), /nombre=\{await nombreCoursesAVenir\(\)\}/);
  const src = code("src/components/auth/AuthShell.tsx");
  assert.match(src, /courses != null \? \[\{ valeur: fmtNombre\(courses, lang, 0\), nom: s\.courses \}\] : \[\]/);
  for (const l of LANGUES) assert.ok(AUTH[l].shell.courses, `${l} : libellé des courses absent`);
});

test("le palier de ligue se lit dans la langue de l'athlète", () => {
  assert.equal(nomLigue("silver", "fr"), "Argent");
  assert.equal(nomLigue("gold", "de"), "Gold");
  assert.equal(nomLigue(null, "fr"), null);
  for (const f of ["src/components/social/AjouterAmis.tsx", "src/components/social/ProfilAthlete.tsx"])
    assert.match(code(f), /nomLigue\((a\.league|profil\.ligue), lang\)/, `${f} n'affiche plus le palier traduit`);
});

test("seul sur un segment, aucun classement n'est affiché", () => {
  assert.match(code("src/components/segments/SegmentList.tsx"), /s\.monRang != null && s\.coureurs > 1 &&/);
  for (const l of LANGUES) assert.ok((T as Record<string, Record<string, string>>)[l]["seg.rank1"], `${l} : « 1er sur … » absent`);
  assert.match(code("src/components/activity/SessionSegments.tsx"), /e\.rang != null && e\.total > 1 &&/);
});

test("la liste d'attente dit que l'on s'inscrit à la lettre du lundi", () => {
  // « On t'écrit pour le lancement, c'est tout » : faux, l'adresse part dans la lettre hebdomadaire.
  const lundi = { fr: /lundi/, en: /Monday/, de: /Montag/, es: /lunes/, pt: /segunda-feira/ };
  const annonce = { fr: /à l'ouverture des abonnements/, en: /when subscriptions open/, de: /Start der Abos/, es: /abran las suscripciones/, pt: /abertura das subscrições/ };
  const reglages = code("src/components/profile/ProfileSettings.tsx");
  const pieds = code("src/components/layout/chromeI18n.ts");
  const accuse = code("src/lib/newsletter/confirmation.ts");
  for (const l of LANGUES) {
    assert.match(WAITLIST_I18N[l].note, lundi[l], l);
    assert.match(reglages, annonce[l], `${l} : les réglages promettent « rien d'autre »`);
    assert.match(pieds, annonce[l], `${l} : le pied de page promet un seul e-mail`);
    assert.match(accuse, annonce[l], `${l} : l'accusé de réception tait l'annonce promise`);
  }
});

test("le blog ne prête pas le plan à une IA (les CGU disent qu'il est calculé sans elle)", () => {
  for (const l of LANGUES) {
    for (const p of ["p1", "p4", "p6", "p7"]) {
      const t = (BLOG[l].posts as Record<string, { title: string; excerpt: string }>)[p];
      assert.doesNotMatch(`${t.title} ${t.excerpt}`, /(^|[^\p{L}])(IA|AI|KI)([^\p{L}]|$)/u, `${l} ${p}`);
    }
    assert.equal(BLOG[l].manifesto.aiLabel, "Pacevo", l);
  }
});

test("la Vitrine dit quels sports elle additionne", () => {
  const sports = { fr: /tous sports/, en: /all sports/, de: /alle Sportarten/, es: /todos los deportes/, pt: /todos os desportos/ };
  const course = { fr: /course à pied/, en: /running/, de: /Laufen/, es: /corriendo/, pt: /a correr/ };
  const trophees = code("src/lib/trophies/trophiesI18n.ts");
  for (const l of LANGUES) assert.match([...trophees.matchAll(/totalEnregistre: "([^"]*)"/g)].map((m) => m[1]).join(" "), course[l], l);
  for (const l of LANGUES) assert.match((T as Record<string, Record<string, string>>)[l]["vit.total"], sports[l], l);
});

test("les pages publiques de courses et de chaussures portent les liens légaux", () => {
  for (const d of ["courses", "chaussures"]) assert.match(code(`src/app/${d}/layout.tsx`), /<SiteFooter newsletter=\{false\} \/>/, d);
  const auth = code("src/components/auth/AuthShell.tsx");
  for (const h of ["/mentions-legales", "/confidentialite", "/terms"]) assert.ok(auth.includes(`href="${h}"`), `connexion : ${h}`);
});

test("l'étiquette du repère se dessine après les barres", () => {
  const g = code("src/components/indicateurs/GrapheIndicateur.tsx");
  assert.ok(g.indexOf("{g.repere.libelle} ·") > g.indexOf("if (g.barres)"), "les barres recouvrent de nouveau l'étiquette");
});

test("l'axe d'un graphe ne gradue jamais « -0 »", () => {
  assert.match(code("src/components/indicateurs/GrapheIndicateur.tsx"), /Math\.round\(v \* 100\) \/ 100 \|\| 0\)/);
});

test("la confidentialité nomme la connexion Google", () => {
  for (const l of LANGUES) assert.match(JSON.stringify(LEGAL[l].privacy.sections[4]), /Google \((connexion|sign-in|Anmeldung|inicio de sesión|início de sessão)\)/, l);
});

test("mentions légales et CGU disent la même chose de l'affiliation, tant que le comparateur est éteint", () => {
  assert.equal(COMPARATEUR_ACTIF, false, "comparateur rallumé : reprendre les mentions § 5 et les CGU § 7");
  for (const l of LANGUES) {
    const phrase = LEGAL[l].mentions.sections[4].paras![0].split(". ")[0];
    assert.ok(LEGAL[l].terms.sections[6].paras![0].startsWith(phrase), `${l} : ${phrase}`);
  }
});

test("la fiche Volume ne parle pas d'une semaine « du lundi à aujourd'hui » : elle somme 7 jours glissants", () => {
  assert.match(code("src/lib/indicateurs/fiches.ts"), /const semaine = courses\.filter\(\(w\) => dansFenetre\(w\.date, 7, d\.aujourdhui\)\)/);
  for (const l of LANGUES) {
    const v = TEXTES[l].volume;
    assert.match(`${v.semaine} ${v.dSeances} ${v.verdictSansRef("10")}`, /7[^]*7[^]*7/, l);
    assert.doesNotMatch(v.dSemaine, /lundi|Monday|Montag|lunes|segunda/, l);
  }
});

console.log(`\n${passed} test(s) passé(s), ${fails.length} échec(s)`);
if (fails.length) { for (const f of fails) console.log(`  ✗ ${f}`); process.exit(1); }
