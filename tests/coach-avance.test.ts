/**
 * LE COACH IA AVANCÉ — invisible, plus puissant en Premium (Cyprien, 28/09/2026 : « le
 * coach IA, c'est l'intelligence qui donne les meilleures séances, pas un onglet »).
 *
 * L'onglet de conversation est retiré ; en Premium et pendant l'essai, le modèle relit les
 * séances clés et ajoute à leur « pourquoi » un conseil d'exécution — sans jamais toucher
 * à la séance, et rejeté s'il contient un chiffre absent des données.
 *
 *   npx tsx tests/coach-avance.test.ts
 */
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import {
  conseilContredit, conseilsEncoreValables, inviteRelecture,
  joursARelire, empreinte, chiffresInconnus, raccourcir, validerConseils, composerPourquoi,
  appliquerConseils, decisionRelecture, JOURS_MAX, APPELS_MAX_JOUR, LONGUEUR_MAX, ETIQUETTE_IA, type JourPlan,
} from "../src/lib/ai/relectureSemaine";
import { POURQUOI_MAX } from "../src/lib/coach/consignesPlan";

let passed = 0; const fails: string[] = [];
function test(nom: string, fn: () => void) {
  try { fn(); passed++; console.log("  OK " + nom); }
  catch (e) { fails.push(`${nom} — ${(e as Error).message}`); console.log("  ✗ " + nom + "\n      " + (e as Error).message); }
}
const codeNu = (p: string) => readFileSync(p, "utf8").replace(/\/\*[\s\S]*?\*\//g, "")
  .split("\n").map((l) => l.replace(/(^|[^:])\/\/.*$/, "$1")).join("\n");

const j = (date: string, type: string, title = type, detail = "", why = "Motif du moteur."): JourPlan => ({ date, type, title, detail, why });
const SEMAINE = [
  j("2026-09-28", "Endurance", "Footing en endurance", "~18 km en Z2 (~5'07/km)"),
  j("2026-09-29", "Endurance", "Footing + lignes droites"),
  j("2026-09-30", "Repos"),
  j("2026-10-01", "Spécifique", "Allure spécifique objectif", "2×20 min à 3'47/km, récup 4 min"),
  j("2026-10-02", "Renfo"),
  j("2026-10-03", "Repos", "Repos complet"),
  j("2026-10-04", "Sortie longue", "Sortie longue", "~22 km"),
];
const SOURCE = "VFC 100 ms · 26 % en Z3+ · 20 °C prévus · dérive +4.8 % · allure 5'07/km · 3'47/km · D+ 300 m";

console.log("\n=== CE QUI EST RELU ===\n");

test("aujourd'hui, puis les séances CLÉS — jamais le repos ni le renfo", () => {
  const r = joursARelire(SEMAINE, "2026-09-28").map((d) => d.date);
  assert.deepEqual(r, ["2026-09-28", "2026-10-01", "2026-10-04"]);
  assert.ok(r.length <= JOURS_MAX);
  assert.deepEqual(joursARelire(SEMAINE, "2026-09-30").map((d) => d.date), ["2026-10-01", "2026-10-04"], "jour 0 au repos : rien à conseiller ce jour-là");
});

test("l'empreinte ne bouge que si les séances relues changent", () => {
  const a = empreinte(joursARelire(SEMAINE, "2026-09-28"), "fr");
  assert.equal(a, empreinte(joursARelire(SEMAINE, "2026-09-28"), "fr"));
  const autre = SEMAINE.map((d) => (d.date === "2026-10-01" ? { ...d, detail: "3×15 min à 3'47/km" } : d));
  assert.notEqual(a, empreinte(joursARelire(autre, "2026-09-28"), "fr"));
  assert.notEqual(a, empreinte(joursARelire(SEMAINE, "2026-09-28"), "en"), "changer de langue doit relancer la relecture");
});

test("coût borné : on réutilise, on relit, ou on s'arrête au plafond du jour", () => {
  const prec = { jour: "2026-09-28", empreinte: "abc", appels: 1, conseils: [] };
  assert.equal(decisionRelecture(prec, "2026-09-28", "abc"), "reutiliser");
  assert.equal(decisionRelecture(prec, "2026-09-28", "xyz"), "relire");
  assert.equal(decisionRelecture({ ...prec, appels: APPELS_MAX_JOUR }, "2026-09-28", "xyz"), "plafond");
  assert.equal(decisionRelecture({ ...prec, appels: APPELS_MAX_JOUR }, "2026-09-29", "xyz"), "relire", "le plafond se remet à zéro chaque jour");
  assert.equal(decisionRelecture(null, "2026-09-28", "abc"), "relire");
});

console.log("\n=== AUCUN CHIFFRE INVENTÉ ===\n");

test("un chiffre absent des données est repéré ; un chiffre présent ne l'est pas", () => {
  assert.deepEqual(chiffresInconnus("Tiens 3'47/km sur les blocs", SOURCE), []);
  assert.deepEqual(chiffresInconnus("Tiens 3'45/km sur les blocs", SOURCE), ["3'45"]);
  assert.deepEqual(chiffresInconnus("Pars sur 25 km", SOURCE), ["25km"]);
  assert.deepEqual(chiffresInconnus("Avec 20°C, bois", SOURCE), []);
  assert.deepEqual(chiffresInconnus("Ta VFC à 100 ms", SOURCE), []);
  assert.deepEqual(chiffresInconnus("Ta VFC à 90 ms", SOURCE), ["90ms"]);
  assert.deepEqual(chiffresInconnus("400 m de D+", SOURCE), ["400m"]);
  assert.deepEqual(chiffresInconnus("dérive +4,8 %", SOURCE), [], "la virgule décimale vaut le point");
});

test("une ALLURE doit venir de la séance elle-même, pas du contexte (le « 4'57 » du 28/09)", () => {
  const ctx = "allure facile 4'57/km · corrigée de la chaleur : 5'07/km";
  const seance = "Footing : ~18 km en Z2 (~5'07/km)";
  assert.deepEqual(chiffresInconnus("Vise 5'07/km en Z2.", ctx, seance), []);
  assert.deepEqual(chiffresInconnus("Vise 4'57/km en Z2.", ctx, seance), ["4'57"], "4'57 existe dans le contexte, pas dans la séance : il la contredit");
  const jours = [j("2026-09-28", "Endurance", "Footing en endurance", seance)];
  const brut = JSON.stringify({ conseils: [{ date: "2026-09-28", conseil: "Avec la chaleur, vise 4'57/km et reste en Z2 tout du long." }] });
  assert.deepEqual(validerConseils(brut, jours, "fr", ctx), [], "le conseil qui contredit l'allure prescrite doit être rejeté");
});

test("un conseil qui invente un chiffre est rejeté ENTIER ; les autres passent", () => {
  const jours = joursARelire(SEMAINE, "2026-09-28");
  const brut = "```json\n" + JSON.stringify({ conseils: [
    { date: "2026-09-28", conseil: "Avec 20 °C, bois avant de partir et reste en Z2." },
    { date: "2026-10-01", conseil: "Pars à 3'40/km sur le premier bloc pour te tester." },
    { date: "2026-10-04", conseil: "" },
    { date: "2026-10-09", conseil: "Une date hors plan ne doit pas passer du tout." },
    { date: "2026-09-28", conseil: "Doublon de date, le premier seul compte." },
  ] }) + "\n```";
  const motifs: string[] = [];
  const r = validerConseils(brut, jours, "fr", SOURCE, motifs);
  assert.deepEqual(r.map((c) => c.date), ["2026-09-28"]);
  assert.ok(motifs.some((m) => m.includes("3'40")), `motif du rejet : ${motifs.join(" · ")}`);
  assert.deepEqual(validerConseils("pas du json", jours, "fr", SOURCE), []);
});

test("trop long : on garde les premières phrases entières, jamais une phrase coupée", () => {
  const long = "Première phrase utile et complète. " + "Deuxième phrase beaucoup trop longue ".repeat(10) + "qui finit ici.";
  assert.equal(raccourcir(long), "Première phrase utile et complète.");
  assert.equal(raccourcir("x".repeat(LONGUEUR_MAX + 50)), null, "une seule phrase trop longue n'est pas coupée au milieu");
  const court = "Court et utile, pour ta sortie de dimanche.";
  assert.equal(raccourcir(court), court);
});

console.log("\n=== OÙ LE CONSEIL S'AFFICHE ===\n");

test("le motif du moteur passe TOUJOURS en premier, et le total tient dans la borne", () => {
  const w = composerPourquoi("Motif du moteur.", "Conseil du coach.");
  assert.equal(w, "Motif du moteur. Conseil du coach.");
  assert.ok(composerPourquoi("m".repeat(600), "c".repeat(200)).length <= POURQUOI_MAX);
  assert.ok(composerPourquoi("m".repeat(600), "c".repeat(200)).endsWith("c".repeat(200)), "le conseil n'est jamais tronqué");
  assert.equal(composerPourquoi("Motif.", ""), "Motif.");
});

test("relecture du 30/11 : un motif de 400 + l'étiquette IA + un conseil de 240 sortent ENTIERS, 5 langues", () => {
  // L'étiquette « Conseil rédigé par IA… » mangeait ~50 caractères d'un budget de 640 et coupait
  // le motif du moteur. La borne (POURQUOI_MAX, = la coupe d'autoCoach) loge maintenant les trois.
  const motif = "m".repeat(400), conseil = "c".repeat(LONGUEUR_MAX);
  assert.equal(LONGUEUR_MAX, 240, "précondition : un conseil fait au plus 240 caractères");
  for (const l of ["fr", "en", "de", "es", "pt"] as const) {
    const semaine = [{ date: "2026-10-01", why: motif, i18n: { [l]: { why: motif } } }];
    const relue = appliquerConseils(semaine, [{ date: "2026-10-01", lang: l, texte: conseil }]);
    const why = (l === "fr" ? relue[0].why : relue[0].i18n?.[l]?.why ?? "").slice(0, POURQUOI_MAX);   // + la coupe de l'écriture
    assert.ok(why.startsWith(motif), `${l} : le motif du moteur est coupé (${why.indexOf(ETIQUETTE_IA[l])} caractères gardés)`);
    assert.ok(why.endsWith(`${ETIQUETTE_IA[l]}${conseil}`), `${l} : l'étiquette ou le conseil est coupé`);
  }
  // La coupe de l'écriture EST la borne : sinon le test simulerait une coupe qui n'existe pas.
  assert.equal((codeNu("src/lib/ai/autoCoach.ts").match(new RegExp(`why: (?:d|t)\\.why\\.slice\\(0, ${POURQUOI_MAX}\\),`, "g")) ?? []).length, 2, "l'écriture du « pourquoi » ne coupe plus à POURQUOI_MAX");
});

test("français → le pourquoi canonique ; autre langue → SA traduction, le français intact", () => {
  const semaine = [{ date: "2026-10-01", why: "Motif FR.", i18n: { en: { why: "Engine reason." } } }];
  const fr = appliquerConseils(semaine, [{ date: "2026-10-01", lang: "fr", texte: "Conseil." }]);
  // Le conseil du modèle porte l'étiquette « rédigé par IA » de la langue (audit du 30/11/2026).
  assert.equal(fr[0].why, `Motif FR. ${ETIQUETTE_IA.fr}Conseil.`);
  const en = appliquerConseils(semaine, [{ date: "2026-10-01", lang: "en", texte: "Tip." }]);
  assert.equal(en[0].why, "Motif FR.", "le français canonique est lu par la montre et les autres modules");
  assert.equal(en[0].i18n?.en?.why, `Engine reason. ${ETIQUETTE_IA.en}Tip.`);
  // Un conseil vide n'affiche pas d'étiquette orpheline.
  assert.equal(appliquerConseils(semaine, [{ date: "2026-10-01", lang: "fr", texte: "  " }])[0].why, "Motif FR.");
  const de = appliquerConseils(semaine, [{ date: "2026-10-01", lang: "de", texte: "Tipp." }]);
  assert.deepEqual(de[0], semaine[0], "sans traduction de ce jour, on n'invente pas un pourquoi");
});

console.log("\n=== BRANCHEMENT ===\n");

test("Premium et essai seulement ; jamais le plan gratuit ; le plan ne dépend pas du modèle", () => {
  const src = codeNu("src/lib/ai/autoCoach.ts");
  // `planComplet` et pas seulement `plan_ia` : le plan gratuit (objectif seul) ne doit
  // jamais être relu par un modèle, quel que soit le tableau des droits.
  assert.match(src, /const coachAvance = planComplet && profilPeut\(acces, "plan_ia"\);/);
  // Depuis le 06/12/2026, il faut AUSSI l'accord IA du coureur (tests/accord-ia.test.ts).
  assert.match(src, /const relecture = coachAvance && await accordIADuCompte\(admin as unknown as SupabaseClient, userId\)\s*\? await relireSemaine\(/);
  // 06/11/2026 : les séances passent par `aEcrire` (comparées à l'ancien plan avant d'être écrites).
  assert.match(src, /const aEcrire = semaineCoach\.filter\([\s\S]*?const rows = aEcrire\.map\(/, "les conseils n'atteindraient pas les séances enregistrées");
  assert.match(src, /\.\.\.\(relecture \? \{ relecture \} : \{\}\)/, "sans mémoire, chaque republication rappellerait le modèle");
  const serveur = codeNu("src/lib/ai/relectureServeur.ts");
  assert.match(serveur, /Promise\.race\(\[appel, delai\]\)/, "le plan attendrait le modèle");
  assert.match(serveur, /catch \(e\) \{[\s\S]*return null;/, "une panne du modèle ne doit jamais empêcher le plan");
});

test("« Un avis sur ma semaine » : Premium, la mémoire avant le plafond, un refus qui dit la formule", () => {
  // L'exclusivité réelle de Premium depuis le 23/10/2026 (`plan_ia`).
  const route = codeNu("src/app/api/ai/ajustement/route.ts");
  const formule = route.indexOf('exigeAcces(supabase, user.id, "plan_ia")');
  const memoire = route.indexOf("cache?.empreinte === empreinte");
  const plafond = route.indexOf('exigeAcces(supabase, user.id, "ia")');
  const appel = route.indexOf("generateContent(");
  assert.ok(formule > 0, "l'avis sur la semaine n'est plus réservé à Premium");
  assert.ok(formule < memoire, "la réponse mémorisée est servie AVANT de vérifier la formule");
  // ⚠️ Le plafond se décompte APRÈS la mémoire : une réponse resservie ne coûte rien, elle
  // retirait pourtant un échange à chaque réouverture du calendrier.
  assert.ok(memoire < plafond && plafond < appel, "le plafond du jour n'est plus décompté entre la mémoire et l'appel au modèle");

  const bouton = codeNu("src/components/training/AvisCoach.tsx");
  assert.ok(bouton.indexOf("r.status === 402") > 0 && bouton.indexOf("r.status === 402") < bouton.indexOf("await r.json()"),
    "un refus de formule s'affiche de nouveau comme une panne (« pas joignable »)");
  assert.match(bouton, /href="\/pricing"/, "le refus ne mène plus aux formules");
  assert.equal((readFileSync("src/components/training/AvisCoach.tsx", "utf8").match(/verrou: "/g) ?? []).length, 5, "le message Premium manque à une langue");
});

test("plus d'onglet ni de conversation « Coach IA »", () => {
  assert.equal(existsSync("src/app/dashboard/coach/page.tsx"), false);
  assert.equal(existsSync("src/app/api/ai/coach/route.ts"), false);
  assert.doesNotMatch(codeNu("src/components/layout/navigation.ts"), /\/dashboard\/coach/);
  assert.doesNotMatch(codeNu("src/components/dashboard/BentoDashboard.tsx"), /\/dashboard\/coach/);
});

test("22/12/2026 : ni mauvais jour, ni « sous » une allure, ni VFC sans tendance lisible", () => {
  const lisible = "- Tendance VFC (7 j contre les 21 j d'avant) : stable", muette = "- Tendance VFC (7 j contre les 21 j d'avant) : non lisible (3 mesure(s))";
  const c = (t: string, lang: "fr" | "en" | "de" | "es" | "pt" = "fr", source = lisible) => conseilContredit(t, "2026-12-25", lang, source);
  assert.match(c("Pour cette sortie longue de jeudi, garde ton souffle.") ?? "", /jeudi/); assert.equal(c("Vendredi, garde ton souffle."), null);
  assert.match(c("On Thursday, stay relaxed.", "en") ?? "", /thursday/); assert.match(c("Am Donnerstag locker bleiben.", "de") ?? "", /donnerstag/); assert.match(c("El sábado, suave.", "es") ?? "", /sábado/); assert.match(c("Na quinta-feira, calma.", "pt") ?? "", /quinta-feira/);
  for (const [t, l] of [["reste sous 4'50/km", "fr"], ["reste en dessous de 4'50/km", "fr"], ["stay under 4'50/km", "en"], ["bleib unter 4'50/km", "de"], ["por debajo de 4'50/km", "es"], ["abaixo de 4'50/km", "pt"]] as const) assert.match(c(t, l) ?? "", /allure/, t);
  assert.equal(c("tiens 4'50/km, reste sous contrôle"), null); assert.equal(c("pour finir sous les 40:00"), null, "un chrono visé n'est pas une allure");
  for (const [t, l] of [["ta VFC haute montre que tu es frais", "fr"], ["your HRV is high", "en"], ["deine HFV ist hoch", "de"], ["tu VRC es alta", "es"], ["a variabilidade está alta", "pt"]] as const) { assert.match(c(t, l, muette) ?? "", /VFC/, t); assert.equal(c(t, l), null, t); }
  const jours = [{ date: "2026-12-25", type: "Sortie longue", title: "Sortie longue", detail: "~7,5 km (~4'50/km)", why: "x" }], motifs: string[] = [];
  const brut = (t: string) => JSON.stringify({ conseils: [{ date: "2026-12-25", conseil: t }] });
  assert.equal(validerConseils(brut("Pour cette sortie longue de jeudi, garde ton souffle du début à la fin."), jours, "fr", SOURCE, motifs).length, 0); assert.match(motifs.join(), /mauvais jour/);
  assert.equal(validerConseils(brut("Pour cette sortie longue de vendredi, garde ton souffle du début à la fin."), jours, "fr", SOURCE).length, 1);
  assert.match(inviteRelecture({ systeme: "", contexte: "", jours, lang: "fr" }), /2026-12-25 \(vendredi\)/);
});

test("23/12/2026 : le filtre ne laisse plus passer une allure sans apostrophe, n'écarte plus un chrono ni une récup, et relit les conseils mémorisés", () => {
  const lisible = "- Tendance VFC (7 j contre les 21 j d'avant) : stable", muette = "- Tendance VFC (7 j contre les 21 j d'avant) : non lisible (3 mesure(s))";
  const c = (t: string, lang: "fr" | "en" | "de" | "es" | "pt" = "fr", source = lisible) => conseilContredit(t, "2026-12-25", lang, source);
  // Passaient à tort.
  for (const [t, l] of [["reste sous 5 min/km", "fr"], ["reste sous les 4:50 min/km", "fr"], ["stay under 4:50 min/km", "en"], ["stay below 4:50 per km", "en"], ["bleib unter 4:50 min/km", "de"], ["reste sous 4'50", "fr"], ["reste sous 4'50 au kilo", "fr"], ["por debajo de los 5 min por kilómetro", "es"], ["stay under a 4:50 pace", "en"], ["garde une allure sous 10'30", "fr"], ["abaixo dos 5:00 ao km", "pt"], ["por debajo de 4:50 el kilómetro", "es"], ["unter 5 min je Kilometer", "de"]] as const) assert.match(c(t, l) ?? "", /allure/, t);
  // Écartés à tort.
  for (const t of ["garde tes récups sous les 1'30 de récup", "reste sous 3'00 de récupération entre les blocs", "tu peux passer sous les 42'30 au 10 km", "pour finir sous les 40:00", "reste sous 150 bpm", "tu peux passer sous les 3:30 au marathon", "récupérations sous 2:00 min"]) assert.equal(c(t), null, t);
  for (const t of ["under 4:00 in the marathon", "keep the rest under 2:00 between reps", "finish under 3:30:00"]) assert.equal(c(t, "en"), null, t); assert.equal(c("Pausen unter 2:00 halten", "de"), null);
  assert.match(c("deine Herzratenvariabilität ist hoch", "de", muette) ?? "", /VFC/); assert.match(c("ta variabilité de fréquence cardiaque est haute", "fr", muette) ?? "", /VFC/);
  for (const [t, l] of [["La variabilidad del ritmo cardiaco es baja", "es"], ["Tu variabilidad de ritmo cardíaco es alta", "es"], ["A variabilidade do ritmo cardíaco está alta", "pt"], ["Ta variabilité de rythme cardiaque est basse", "fr"]] as const) assert.match(c(t, l, muette) ?? "", /VFC/, t);
  for (const [t, l] of [["limite la variabilité d'allure entre les blocs", "fr"], ["keep the variability of your pace low", "en"], ["reduz a variabilidade do ritmo", "pt"]] as const) assert.equal(c(t, l, muette), null, t);
  // Portugais : « na segunda repetição » est un ordinal, pas un lundi. Le jour entier (« -feira ») reste écarté.
  for (const t of ["Na quinta repetição, mantém o ritmo.", "Na segunda metade, solta as pernas.", "Na segunda hora, bebe.", "Na segunda, acelera.", "A partir da quinta, relaxa."]) assert.equal(c(t, "pt"), null, t);
  assert.match(c("Na quinta-feira, calma.", "pt") ?? "", /quinta-feira/); assert.equal(c("Na sexta-feira, vai com calma.", "pt"), null, "son propre jour");
  // Mémoire : un conseil écrit avant la règle ne se réaffiche pas ; un bon conseil reste.
  const bon = { date: "2026-12-25", lang: "fr" as const, texte: "Garde ton souffle du début à la fin." };
  const vieux = [bon, { ...bon, texte: "Comme jeudi, pars doucement." }, { ...bon, texte: "Reste sous 4'50/km." }, { ...bon, texte: "Ta VFC est haute." }, { ...bon, texte: "Ton feu vert le permet." }];
  assert.deepEqual(conseilsEncoreValables(vieux, muette), [bon]); assert.deepEqual(conseilsEncoreValables(vieux, lisible).map((x) => x.texte), [bon.texte, "Ta VFC est haute."]);
  assert.match(codeNu("src/lib/ai/relectureServeur.ts"), /if \(decision === "reutiliser"\) return prec \? \{ \.\.\.prec, conseils: conseilsEncoreValables\(prec\.conseils, source\) \} : prec;/);
});

console.log(`\n${passed} test(s) passé(s), ${fails.length} échec(s)`);
if (fails.length) process.exit(1);
