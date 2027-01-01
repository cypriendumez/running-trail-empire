/**
 * NI CHRONO NI ALLURE DE COURSE TANT QUE L'AVIS D'UN MÉDECIN EST ATTENDU (23/12/2026).
 *
 * Le coach retire toute course à un coureur qui déclare un antécédent cardiaque, une hypertension ou une situation du
 * questionnaire de santé. La page Jour J se tait depuis le même jour (tests/jour-j), mais la carte Objectif du tableau de
 * bord, la courbe du chrono prédit et la fiche « Où j'en suis » lui montraient encore un chrono et une allure.
 * Les écrans et le chargeur sont EXÉCUTÉS ici. Une lecture en panne se tait aussi, sans parler de médecin.
 *
 *   npx tsx tests/avis-medical-chrono.test.ts
 */
import { REMESURE_T } from "../src/lib/coach/remesureVma";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createElement as h, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime";
import { BentoDashboard } from "../src/components/dashboard/BentoDashboard";
import { ObjectiveCard } from "../src/components/dashboard/ObjectiveCard";
import { FicheIndicateur } from "../src/components/indicateurs/FicheIndicateur";
import { LanguageProvider } from "../src/lib/i18n/LanguageProvider";
import { FuseauProvider } from "../src/lib/time/FuseauProvider";
import { T, type Lang } from "../src/lib/i18n/translations";
import { JOURJ_T } from "../src/lib/coach/jourJI18n";
import { TEXTES } from "../src/lib/indicateurs/textes";
import { ficheIndicateur, titresIndicateurs, type DonneesFiche } from "../src/lib/indicateurs/fiches";
import { chargerDonnees } from "../src/lib/indicateurs/donnees";
import { HELP_PAGES } from "../src/data/helpKb";

// Aucun accès à la base : une panne simulée ne doit pas s'écrire dans le vrai journal.
for (const k of ["NEXT_PUBLIC_SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY", "NEXT_PUBLIC_SUPABASE_ANON_KEY"]) delete process.env[k];

let passed = 0; const fails: string[] = [];
function test(nom: string, fn: () => void) {
  try { fn(); passed++; console.log("  ✓ " + nom); }
  catch (e) { fails.push(`${nom} — ${(e as Error).message}`); console.log("  ✗ " + nom + "\n      " + (e as Error).message); }
}
const LANGS = ["fr", "en", "de", "es", "pt"] as const satisfies readonly Lang[];
const AUJ = "2026-12-23";
const OBJECTIF = { race: "Course-R", distanceKm: 42.195, raceDate: "2027-03-14", targetSeconds: 11100, targetTime: "3h05", targetPace: "4'23/km", ts: "2026-12-01T08:00:00Z" };
const routeur = { push() {}, replace() {}, refresh() {}, back() {}, forward() {}, prefetch() {} };
const rendre = (lang: Lang, el: ReactNode) => renderToStaticMarkup(h(AppRouterContext.Provider, { value: routeur as never },
  h(LanguageProvider, { initialLang: lang, dict: T[lang], children: h(FuseauProvider, { fuseau: "Europe/Paris", children: el }) })));
/** Le texte vu à l'écran, entités décodées. */
const vu = (html: string) => html.replace(/<[^>]*>/g, " ").replace(/&#x27;/g, "'").replace(/&quot;/g, "\"").replace(/&amp;/g, "&").replace(/\s+/g, " ");
/** Un chrono (« 3h05 », « 3:05:00 ») ou une allure (« 4'23 »). */
const CHRONO = /\d+\s?h\s?\d\d|\d+:\d\d|\d'\d\d/;
const CHRONO_ECRAN = /\d ?h ?\d\d|\d'\d\d|\d+:\d\d/;

console.log("\nLA CARTE OBJECTIF");

test("avis attendu : la course reste, le chrono et l'allure disparaissent, un lien mène à Santé (5 langues)", () => {
  for (const l of LANGS) {
    const carte = (sansChrono?: "attente" | "illisible" | null) => rendre(l, h(ObjectiveCard, { objective: OBJECTIF, aujourdhui: AUJ, sansChrono }));
    const temoin = vu(carte());
    assert.ok(temoin.includes("3h05") && temoin.includes("4'23/km"), `${l} : précondition, un coureur ordinaire garde son chrono et son allure`);
    assert.equal(carte(null), carte());
    const attente = carte("attente");
    assert.doesNotMatch(vu(attente), CHRONO, `${l} : la carte montre encore un chrono ou une allure`);
    assert.ok(vu(attente).includes(OBJECTIF.race), `${l} : l'objectif a disparu`);
    assert.ok(vu(attente).includes(T[l]["obj.sansChronoAttente"]), `${l} : la raison n'est pas dite`);
    assert.match(attente, /href="\/dashboard\/health"/, `${l} : aucun chemin vers Santé`);
    const illisible = carte("illisible");
    assert.doesNotMatch(vu(illisible), CHRONO);
    assert.ok(vu(illisible).includes(T[l]["obj.sansChronoIllisible"]) && !vu(illisible).includes(T[l]["obj.sansChronoAttente"]), `${l} : une panne parle de médecin`);
    if (l !== "fr") for (const k of ["obj.sansChronoAttente", "obj.sansChronoIllisible", "dash.inc.sante"]) assert.notEqual(T[l][k], T.fr[k], `${l} : ${k} est resté en français`);
  }
});

test("le formulaire « Modifier » : ni allure calculée, ni verdict de réalisme (qui cite un chrono prédit) ; l'avis d'âge reste", () => {
  const code = readFileSync("src/components/dashboard/ObjectiveCard.tsx", "utf8").replace(/\/\*[\s\S]*?\*\//g, "").split("\n").map((l) => l.replace(/(^|[^:])\/\/.*$/, "$1")).join("\n");
  assert.match(code, /const allure = \(\(\) => \{\s*if \(sansChrono\) return null;/, "l'allure se calcule encore à la frappe");
  assert.match(code, /const realisme = \(!sansChrono && Array\.isArray\(j\.avertissementsRealisme\)/, "le réalisme du chrono est encore commenté");
  assert.match(code, /setVerdictOk\(typeof j\.verdictOk === "boolean" \? j\.verdictOk : null\);\s*if \(sansChrono\) setVerdictOk\(null\);/, "« ton chrono est réaliste » se dit encore");
  assert.match(code, /const age = Array\.isArray\(j\.avertissementsAge\)/, "l'avertissement d'âge a disparu");
});

console.log("\nLE TABLEAU DE BORD ENTIER");

test("la carte Objectif, la courbe du chrono prédit et les prédictions de la carte VMA suivent la décision du tableau de bord", () => {
  const courbe = { race: OBJECTIF.race, distanceKm: 42.195, points: [{ semaine: "2026-12-07", sec: 11700 }, { semaine: "2026-12-14", sec: 11640 }] };
  const page = (x: Record<string, unknown>) => vu(rendre("fr", h(BentoDashboard as never, {
    profile: { id: "u", full_name: "X", preferred_language: "fr", created_at: AUJ }, hrv: [], workouts: [], plan: null, prWorkouts: [], chargeHistory: [],
    objective: OBJECTIF, courbeObjectif: courbe, currentVma: 17.5, sourceVma: { type: "vo2max" }, jourAujourdhui: AUJ, planCoach: null, ...x,
  } as never)));
  const temoin = page({});
  assert.ok(temoin.includes("3h05") && temoin.includes("3 h 14") && temoin.includes(T.fr["courbe.titre"]), `précondition : le témoin montre la carte et la courbe`);
  assert.ok(temoin.includes("17,5") && /Marathon \d ?h ?\d\d/.test(temoin), "précondition : le témoin montre la VMA et les chronos prédits");
  for (const [x, texte] of [[{ sansCourse: true }, "obj.sansChronoAttente"], [{ sansCourse: true, santeIllisible: true }, "obj.sansChronoIllisible"]] as const) {
    const p = page(x);
    assert.ok(!p.includes("3h05") && !p.includes("4'23"), "le chrono visé reste sur le tableau de bord");
    assert.ok(!p.includes("3 h 14") && !p.includes(T.fr["courbe.titre"]), "la courbe du chrono prédit reste affichée");
    assert.doesNotMatch(p, CHRONO_ECRAN, "un chrono ou une allure reste quelque part sur le tableau de bord");
    assert.ok(p.includes("17,5"), "la VMA, une mesure, a disparu");
    assert.equal(p.split(T.fr[texte]).length - 1, 2, `« ${texte} » : attendu sur la carte Objectif et sur la carte VMA`);
  }
});

console.log("\nLA FICHE « OÙ J'EN SUIS »");

const donnees = (lang: Lang, x: Partial<DonneesFiche> = {}): DonneesFiche => ({
  lang, aujourdhui: AUJ, seances: [], historique: [], vfc: [], sommeil: [], charge: [], vma: { vma: 17.5, source: null }, objectif: OBJECTIF, plan: null, fcRepos: null, ...x });
const page = (l: Lang, x: Partial<DonneesFiche>) => rendre(l, h(FicheIndicateur, { fiche: ficheIndicateur("objectif", donnees(l, x)), titres: titresIndicateurs(l), textes: TEXTES[l].commun, lang: l }));

test("avis attendu : la même phrase que Jour J, la consigne d'urgence, le lien Santé, et rien d'autre (5 langues)", () => {
  for (const l of LANGS) {
    assert.match(vu(page(l, {})), CHRONO, `${l} : précondition, le témoin a ses chronos`);
    const html = page(l, { sansChrono: "attente" }), texte = vu(html);
    assert.doesNotMatch(texte, CHRONO, `${l} : la fiche montre encore un chrono ou une allure`);
    assert.ok(texte.includes(JOURJ_T[l].attente) && texte.includes(JOURJ_T[l].attenteUrgence), `${l} : la raison ou l'urgence manque`);
    assert.match(html, /href="\/dashboard\/health"/);
    const f = ficheIndicateur("objectif", donnees(l, { sansChrono: "attente" }));
    assert.deepEqual([f.conseils, f.calcul, f.composantes, f.statut], [[], [], undefined, undefined], `${l} : un conseil ou un calcul reste`);
    // La phrase est partagée avec Jour J : elle ne parle plus du « pack », que cette fiche n'est pas.
    assert.doesNotMatch(JOURJ_T[l].attente, /pack|paket/i);
  }
});

test("santé illisible : la panne est dite, sans médecin ni chrono ; sans objectif, la fiche invite toujours à en fixer un", () => {
  for (const l of LANGS) {
    const texte = vu(page(l, { sansChrono: "illisible" }));
    assert.doesNotMatch(texte, CHRONO);
    assert.ok(texte.includes(T[l]["dash.inc.sante"]) && !texte.includes(JOURJ_T[l].attente), `${l} : la panne n'est pas dite, ou parle de médecin`);
    assert.equal(ficheIndicateur("objectif", donnees(l, { objectif: null, sansChrono: "attente" })).vide, TEXTES[l].objectif.vide);
  }
});

test("la fiche « Score de forme » garde son score, sans chrono ni conseil d'entraînement (5 langues, course proche ou lointaine)", () => {
  const seances = Array.from({ length: 16 }, (_, i) => ({ id: `s${i}`, date: new Date(Date.parse(`${AUJ}T12:00:00Z`) - i * 2 * 864e5).toISOString().slice(0, 10), sport: "run", type: "easy", distance_km: 12, duration_seconds: 3900 })) as unknown as DonneesFiche["seances"];
  for (const l of LANGS) for (const raceDate of ["2027-01-06", OBJECTIF.raceDate]) {
    const f = (sansChrono: DonneesFiche["sansChrono"]) => ficheIndicateur("forme", donnees(l, { objectif: { ...OBJECTIF, raceDate }, seances, historique: seances, sansChrono }));
    const temoin = f(null), cite = (x: unknown) => JSON.stringify(x).includes("3h05");
    assert.ok(cite(temoin.composantes) && cite(temoin.calcul), `${l} : précondition, le témoin cite le chrono visé`);
    const textes = TEXTES[l].forme;
    assert.ok(temoin.conseils.some((c) => [textes.conseilVitesse, textes.conseilEndurance("32"), ...(raceDate === "2027-01-06" ? [TEXTES[l].charge.conseilSuisPlan] : [])].includes(c)), `${l} : précondition, le témoin reçoit un conseil d'entraînement`);
    for (const [etat, cle] of [["attente", "obj.sansChronoAttente"], ["illisible", "obj.sansChronoIllisible"]] as const) {
      const g = f(etat);
      assert.deepEqual(g.conseils, [`${T[l][cle]}.`], `${l} : la fiche Forme conseille encore de s'entraîner`);
      assert.equal(g.valeur, temoin.valeur);
      assert.doesNotMatch(JSON.stringify([g.composantes, g.calcul, g.verdict]), CHRONO, `${l} : un chrono reste dans la fiche Forme`);
      assert.ok(JSON.stringify(g.composantes).includes(T[l][cle]) && JSON.stringify(g.calcul).includes(T[l][cle]), `${l} : la raison n'est pas dite`);
    }
  }
});

test("la fiche « Vitesse & prédictions » garde la VMA, sans chrono, allure ni test à fond conseillé (5 langues)", () => {
  for (const l of LANGS) {
    const f = (sansChrono: DonneesFiche["sansChrono"]) => ficheIndicateur("vitesse", donnees(l, { sansChrono }));
    const temoin = f(null);
    assert.match(JSON.stringify(temoin.tableaux), CHRONO, `${l} : précondition, le témoin a ses chronos`);
    for (const [etat, cle] of [["attente", "obj.sansChronoAttente"], ["illisible", "obj.sansChronoIllisible"]] as const) {
      const g = f(etat);
      assert.deepEqual([g.valeur, g.verdict], [temoin.valeur, temoin.verdict], `${l} : la VMA, une mesure, a changé`);
      assert.doesNotMatch(JSON.stringify(g), CHRONO, `${l} : un chrono ou une allure reste dans la fiche Vitesse`);
      assert.deepEqual(g.conseils, [`${T[l][cle]}.`], `${l} : la fiche Vitesse conseille encore un effort`);
      assert.deepEqual(g.liens?.map((x) => x.href), etat === "attente" ? ["/dashboard/health"] : [], `${l} : une panne mène à Santé, ou l'attente n'y mène pas`);
    }
  }
});

test("sans objectif (après une course) : la carte VMA et les fiches Forme et Vitesse se taisent aussi", () => {
  const seances = Array.from({ length: 16 }, (_, i) => ({ id: `s${i}`, date: new Date(Date.parse(`${AUJ}T12:00:00Z`) - i * 2 * 864e5).toISOString().slice(0, 10), sport: "run", type: "easy", distance_km: 12, duration_seconds: 3900 })) as unknown as DonneesFiche["seances"];
  const tableau = (x: Record<string, unknown>) => vu(rendre("fr", h(BentoDashboard as never, {
    profile: { id: "u", full_name: "X", preferred_language: "fr", created_at: AUJ }, hrv: [], workouts: [], plan: null, prWorkouts: [], chargeHistory: [],
    objective: null, courbeObjectif: null, currentVma: 17.5, sourceVma: { type: "vo2max" }, jourAujourdhui: AUJ, planCoach: null, ...x,
  } as never)));
  assert.match(tableau({}), CHRONO_ECRAN, "précondition : sans objectif, le témoin montre les chronos prédits");
  const attente = tableau({ sansCourse: true });
  assert.doesNotMatch(attente, CHRONO_ECRAN); assert.ok(attente.includes(T.fr["obj.sansChronoAttente"]));
  for (const etat of ["attente", "illisible"] as const) for (const cle of ["forme", "vitesse"] as const) {
    const f = (sansChrono: DonneesFiche["sansChrono"]) => ficheIndicateur(cle, donnees("fr", { objectif: null, seances, historique: seances, sansChrono }));
    const raison = `${T.fr[etat === "attente" ? "obj.sansChronoAttente" : "obj.sansChronoIllisible"]}.`;
    assert.notDeepEqual(f(null).conseils, [raison]);
    assert.deepEqual(f(etat).conseils, [raison], `${cle}, ${etat} : un conseil d'effort reste`);
    assert.doesNotMatch(JSON.stringify(f(etat)), CHRONO, `${cle}, ${etat} : un chrono reste`);
  }
});

test("VMA d'avant une coupure : la source reste, « refais un effort à fond » disparaît (carte et fiche, 5 langues)", () => {
  const source = { type: "avantReprise", date: "2026-10-04", km: 10 } as const;
  for (const l of LANGS) {
    const tableau = (x: Record<string, unknown>) => vu(rendre(l, h(BentoDashboard as never, {
      profile: { id: "u", full_name: "X", preferred_language: l, created_at: AUJ }, hrv: [], workouts: [], plan: null, prWorkouts: [], chargeHistory: [],
      objective: null, courbeObjectif: null, currentVma: 17.5, sourceVma: source, jourAujourdhui: AUJ, planCoach: null, remesureVma: "effort-test", ...x,
    } as never)));
    const consigne = T[l]["dash.vma.confirmer"], debut = T[l]["dash.vma.src.avantReprise"].split("{d}")[0];
    assert.ok(tableau({}).includes(consigne), `${l} : précondition, un coureur ordinaire garde la consigne`);
    // Course dans les trois semaines : « après ta course », jamais un effort à fond, objectif ou date du plan (28/12/2026).
    const dans = (n: number) => new Date(Date.parse(`${AUJ}T12:00:00Z`) + n * 864e5).toISOString().slice(0, 10);
    const seances = { type: "seances", date: "2026-10-04", km: 10, jusquAu: "2027-02-01" }, mieux = T[l]["dash.vma.jusqua"].split("{d}")[1];
    for (const n of [0, 1, 15, 21, 22]) for (const x of [{ objective: { ...OBJECTIF, raceDate: dans(n) } }, { plan: { race_date: dans(n) } }]) {
      const c = tableau(x);
      assert.equal(c.includes(consigne), n === 22, `${l} J-${n} : la carte VMA et l'effort à fond`);
      assert.equal(c.includes(REMESURE_T[l].course), n !== 22, `${l} J-${n} : la carte ne dit pas quand la confirmer`);
      assert.equal(tableau({ ...x, sourceVma: seances, effortDurExclu: false }).includes(mieux), n === 22, `${l} J-${n} : « sauf si tu fais mieux »`);
    }
    // Les raisons de santé passent avant la course : leur phrase reste, mot pour mot.
    for (const mode of ["medecin", "douleur", "marche", "reprise", "plus-tard"] as const) {
      const c = tableau({ objective: { ...OBJECTIF, raceDate: dans(15) }, remesureVma: mode });
      assert.ok(c.includes(REMESURE_T[l][mode]) && !c.includes(REMESURE_T[l].course), `${l} : à J-15, « ${mode} » a été remplacé par la course`);
    }
    const p = tableau({ sansCourse: true });
    assert.ok(!p.includes(consigne), `${l} : la carte VMA demande un effort à fond en attendant l'avis d'un médecin`);
    assert.ok(p.includes(debut), `${l} : la source de la VMA a disparu`);
    const f = (sansChrono: DonneesFiche["sansChrono"]) => ficheIndicateur("vitesse", donnees(l, { vma: { vma: 17.5, source }, sansChrono }));
    const invite = TEXTES[l].vitesse.srcAvantReprise("D", "K").split(/: /).pop()!;
    assert.ok(f(null).statut!.libelle.endsWith(invite), `${l} : précondition de la fiche`);
    for (const etat of ["attente", "illisible"] as const) {
      assert.ok(!JSON.stringify(f(etat)).includes(invite), `${l} : la fiche Vitesse demande un effort à fond`);
      assert.ok(f(etat).statut!.libelle.startsWith(debut));
    }
  }
});

console.log("\nL'ASSISTANT");

test("la fiche d'aide du pack Jour J dit qu'il est retenu tant que l'avis est attendu", () => {
  const f = HELP_PAGES.find((p) => p.path === "/dashboard/jour-j");
  assert.match(f!.what, /Tant que l'avis d'un médecin est attendu .* ni chrono ni allure et renvoie vers Santé/);
});

/** Une base factice : chaque lecture rend la ligne prévue pour sa table et son type, ou une panne. */
type Reponse = { data: unknown; error: { message: string; code: string } | null };
type Prevu = (table: string, type: string, colonnes: string) => Reponse | undefined;
const base = (rep: Prevu) => ({ from: (table: string) => {
  let type = "", colonnes = "", unique = false;
  const p: unknown = new Proxy({}, { get: (_, m) => {
    if (m === "then") return (ok: (r: Reponse) => unknown) => Promise.resolve(rep(table, type, colonnes) ?? { data: unique ? null : [], error: null }).then(ok);
    return (...a: unknown[]) => { if (m === "select") colonnes = String(a[0]); if (m === "eq" && a[0] === "type") type = String(a[1]); if (m === "maybeSingle" || m === "single") unique = true; return p; };
  } });
  return p;
} });
const PANNE = { data: null, error: { message: "panne", code: "XX000" } };
const profil = (conditions: string[]): Prevu => (t, _, c) => (t === "profiles" && String(c).startsWith("health_conditions") ? { data: { health_conditions: conditions }, error: null } : undefined);
const questionnaire = (x: Record<string, unknown>): Prevu => (_, type) => (type === "aptitude" ? { data: [{ data: { date: "2026-12-20", ...x } }], error: null } : undefined);

void (async () => {
  const lignes: string[] = [];
  const lire = async (rep: Prevu) => { const e = console.error; console.error = (...a: unknown[]) => { lignes.push(a.map(String).join(" ")); }; try { return (await chargerDonnees(base(rep) as never, "u", "fr", AUJ)).sansChrono; } finally { console.error = e; } };
  const lu = {
    ordinaire: await lire(() => undefined),
    cardiaque: await lire(profil(["cardiaque"])),
    poitrine: await lire(questionnaire({ oui: ["poitrine"] })),
    autorise: await lire(questionnaire({ oui: ["poitrine"], avisMedecin: "2026-12-21" })),
    rien: await lire(questionnaire({ oui: [] })),
  };
  lignes.length = 0;
  const pannes = {
    questionnaire: await lire((_, type) => (type === "aptitude" ? PANNE : undefined)),
    profil: await lire((t, _, c) => (t === "profiles" && String(c).startsWith("health_conditions") ? PANNE : undefined)),
  };
  test("le CHARGEUR, exécuté : profil, questionnaire, médecin d'accord, lectures en panne", () => {
    assert.deepEqual(lu, { ordinaire: null, cardiaque: "attente", poitrine: "attente", autorise: null, rien: null });
    assert.deepEqual(pannes, { questionnaire: "illisible", profil: "illisible" });
    assert.ok(lignes.some((l) => l.includes("aptitude (XX000)")) && lignes.some((l) => l.includes("antecedents (XX000)")), "une lecture de santé en panne n'est pas signalée");
  });

  console.log(`\n${passed} test(s) passé(s), ${fails.length} échec(s)`);
  if (fails.length) { for (const f of fails) console.log("  ✗ " + f); process.exit(1); }
})();
