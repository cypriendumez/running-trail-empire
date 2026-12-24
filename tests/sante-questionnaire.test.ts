/**
 * LE QUESTIONNAIRE DE SANTÉ DE L'INSCRIPTION : CE QUE CHAQUE CASE CHANGE VRAIMENT (audit du 23/12/2026).
 *
 * Une centaine de faux coureurs rejoués par @HeadCoach sur le code en ligne ont montré que :
 *  · « Hypertension » cochée dans les pathologies ne changeait rien — test « 6 min à fond » compris —, quand la même
 *    réponse donnée plus bas, au questionnaire d'aptitude (« maladie cardiaque, hypertension connue… »), retirait
 *    toute course ; « Antécédent cardiaque » laissait courir de la même façon ;
 *  · grossesse, covid long, antécédent cardiaque, fracture de fatigue, tibia, tendon d'Achille : le renforcement
 *    gardait fentes sautées, bondissements et corde à sauter ;
 *  · le chat des cours ne recevait aucune donnée de santé et « calculait SES allures » à une coureuse que son plan
 *    pilote à la sensation ;
 *  · la note libre était demandée (« contre-indication du médecin… ») puis lue par personne dans le plan.
 *
 *   npx tsx tests/sante-questionnaire.test.ts
 */
process.env.TZ = "UTC";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { buildAthleteContext, type AthleteContext } from "../src/lib/ai/coachContext";
import { buildWeekPlan } from "../src/lib/ai/autoPlan";
import { PLAN_T } from "../src/lib/ai/planI18n";
import {
  avisAttendu, avisAttenduAvecProfil, pathologieMaladieConnue, pathologiesLiees, aptitudeApresAvis,
  PATHOLOGIES_MALADIE_CONNUE, QUESTIONS_APTITUDE, lireAptitude, clicAptitude, reponduAptitude, casesDepart, type Aptitude, type CasesAptitude,
} from "../src/lib/health/aptitude";
import { APTITUDE_UI, APTITUDE_CHAT, SANTE_ILLISIBLE_CHAT } from "../src/lib/health/aptitudeI18n";
import { T } from "../src/lib/i18n/translations";
import { guideRenfoAffiche, MARQUES_SANS_SAUT_FR } from "../src/lib/coach/guideRenfo";
import { TYPE_CONSIGNES } from "../src/lib/health/consignesKine";
import { DETAIL_MAX } from "../src/lib/coach/consignesPlan";
import { renfoSansSaut, ZONES_SANS_SAUT } from "../src/lib/health/effortMaximal";
import { avisMedicalEnAttenteDe, santeIllisibleDe, testVmaAEviterDe } from "../src/lib/health/testVmaAEviter";
import { cadrePourChat, CADRE_FR } from "../src/lib/coach/cadreSante";
import { HEALTH_CONDITIONS, INJURY_ZONES } from "../src/data/healthCatalog";
import { OB } from "../src/app/onboarding/onboardingI18n";
import { aujourdhui, FUSEAU_DEFAUT } from "../src/lib/time/fuseau";

let passed = 0; const fails: string[] = [];
async function test(nom: string, fn: () => void | Promise<void>) {
  try { await fn(); passed++; console.log("  ✓ " + nom); }
  catch (e) { fails.push(`${nom} — ${(e as Error).message}`); console.log("  ✗ " + nom + "\n      " + (e as Error).message); }
}
/** Le source sans ses commentaires — sans couper les `://` des adresses. */
const codeNu = (p: string) => readFileSync(p, "utf8").replace(/\/\*[\s\S]*?\*\//g, "")
  .split("\n").map((l) => l.replace(/(^|[^:])\/\/.*$/, "$1")).join("\n");

type Ligne = Record<string, unknown>;
/** Faux client PostgREST (celui de tests/plan-effort-max-interdit.test.ts). Aucune écriture. */
function fauxClient(tables: Record<string, Ligne[]>) {
  const requete = (toutes: Ligne[]) => {
    let lignes = [...toutes]; let tri: [string, boolean] | null = null; let lim: number | null = null;
    const q: Record<string, unknown> = {};
    const cmp = (op: (a: string, b: string) => boolean) => (c: string, v: unknown) => {
      lignes = lignes.filter((l) => !(c in l) || (l[c] != null && op(String(l[c]), String(v)))); return q;
    };
    for (const m of ["select", "not", "ilike", "or", "neq", "is"]) q[m] = () => q;
    q.eq = (c: string, v: unknown) => { lignes = lignes.filter((l) => !(c in l) || l[c] === v); return q; };
    q.gte = cmp((a, b) => a >= b); q.lte = cmp((a, b) => a <= b); q.gt = cmp((a, b) => a > b); q.lt = cmp((a, b) => a < b);
    q.in = (c: string, vs: unknown[]) => { lignes = lignes.filter((l) => !(c in l) || vs.includes(l[c])); return q; };
    q.order = (c: string, o?: { ascending?: boolean }) => { tri = [c, o?.ascending !== false]; return q; };
    q.limit = (n: number) => { lim = n; return q; };
    const fin = () => {
      let r = lignes;
      if (tri) { const [c, asc] = tri; r = [...r].sort((a, b) => (String(a[c] ?? "") < String(b[c] ?? "") ? -1 : String(a[c] ?? "") > String(b[c] ?? "") ? 1 : 0) * (asc ? 1 : -1)); }
      return lim != null ? r.slice(0, lim) : r;
    };
    q.single = () => { const r = fin(); return Promise.resolve({ data: r[0] ?? null, error: r[0] ? null : { code: "PGRST116" } }); };
    q.maybeSingle = () => Promise.resolve({ data: fin()[0] ?? null, error: null });
    q.then = (ok: (v: unknown) => unknown, ko: (e: unknown) => unknown) => Promise.resolve({ data: fin(), error: null }).then(ok, ko);
    return q;
  };
  return { from: (t: string) => requete(tables[t] ?? []) } as never;
}

// Le jour du COACH (Paris). Les fenêtres du plan se lisent à ce jour : rien n'est figé au calendrier.
const AUJ = aujourdhui(FUSEAU_DEFAUT);
const ilYa = (n: number) => { const d = new Date(`${AUJ}T12:00:00Z`); d.setUTCDate(d.getUTCDate() - n); return d.toISOString().slice(0, 10); };
// Quatre sorties par semaine : les jours sans course laissent la place au renforcement.
const profil = (conditions: string[], zones: string[] = []) => ({ id: "u", preferred_language: "fr", full_name: "Test", age: 34, gender: "female", weight_kg: 60,
  days_per_week: 4, available_days: [0, 1, 2, 3, 4, 5, 6], health_conditions: conditions, injury_zones: zones, health_declared: true, running_years: 6 });
const BASE = [{ user_id: "u", vma_kmh: 14, max_hr: 185, resting_hr: 52, tested_at: ilYa(40) }];
/** Quatre sorties de 10 km par semaine sur dix semaines : 40 km chaque semaine, sans fatigue. */
const SEANCES = Array.from({ length: 70 }, (_, k) => k + 1).filter((n) => [0, 2, 4, 6].includes(n % 7)).map((n) => ({
  user_id: "u", date: ilYa(n), type: "easy", sport: "run", distance_km: 10, duration_seconds: 3600,
  elevation_gain_m: 40, avg_hr: 135, max_hr: 150, tss: 55, hr_zone_seconds: [600, 3000, 0, 0, 0] }));
const SEMAINE_KM = 40;
const objectif = (km: number, semaines: number) => ({ user_id: "u", type: "race_objective", data: {
  race: `Course de ${km} km`, raceDate: ilYa(-7 * semaines - 3), distanceKm: km, targetTime: "1:55:00", targetSeconds: 6900, targetPace: "5'27/km" } });
const contexte = (conditions: string[], zones: string[] = [], notifs: Ligne[] = [objectif(21.1, 10)]): Promise<AthleteContext> =>
  buildAthleteContext(fauxClient({ profiles: [profil(conditions, zones)], performance_baselines: BASE, workouts: SEANCES, notifications: notifs }), "u");
const departs = () => Array.from({ length: 7 }, (_, k) => { const d = new Date(`${AUJ}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + k); return d; });
/** Les sauts que le renforcement prescrit (texte canonique français), hors de la phrase qui les exclut. */
const SAUT_FR = /saut|bondi|corde|pliom|sautill/i;
const sansLaNegation = (t: string) => t.replace(/SANS SAUT/g, "").replace(/Aucun saut dans cette séance\./g, "").replace(/sans saut/gi, "");
/** « Antécédent cardiaque » ne court qu'après l'avis d'un médecin : les tests du renforcement le décrivent APRÈS cet avis. */
const avisDuMedecin = (conditions: string[]): Ligne[] => (pathologiesLiees(conditions).length
  ? [{ user_id: "u", type: "aptitude", created_at: `${ilYa(30)}T08:00:00Z`, data: aptitudeApresAvis({ oui: [], date: ilYa(30), avisMedecin: null }, conditions, ilYa(20)) }] : []);
/** Six sorties par semaine : aucun jour libre pour le renforcement, qui se greffe sur un footing (version ALLÉGÉE, `sortir`). */
const SIX_JOURS = Array.from({ length: 70 }, (_, k) => k + 1).filter((n) => n % 7 < 6).map((n) => ({
  user_id: "u", date: ilYa(n), type: "easy", sport: "run", distance_km: 9, duration_seconds: 3240,
  elevation_gain_m: 40, avg_hr: 135, max_hr: 150, tss: 50, hr_zone_seconds: [600, 2600, 0, 0, 0] }));
/** Les renforcements greffés d'un coureur à six sorties : sans course, semi dans dix semaines, dans quatre, dans dix jours. */
async function renfosGreffes(conditions: string[], zones: string[] = [], seances: Ligne[] = SIX_JOURS, objectifs: (Ligne | null)[] = [null, objectif(21.1, 10), objectif(21.1, 4), objectif(21.1, 1)]) {
  const jours: { date: string; detail: string }[] = [];
  for (const o of objectifs) {
    const ctx = await buildAthleteContext(fauxClient({ profiles: [{ ...profil(conditions, zones), days_per_week: 6, available_days: [0, 1, 2, 3, 4, 5] }],
      performance_baselines: BASE, workouts: seances, notifications: [...(o ? [o] : []), ...avisDuMedecin(conditions)] }), "u");
    for (const d of departs()) jours.push(...buildWeekPlan(ctx, d).filter((j) => j.type === "Renfo"));
  }
  return jours;
}
/** Semi dans dix semaines (développement), quatre (spécifique : fentes sautées, bondissements) et dix jours (affûtage). */
const HORIZONS = [10, 4, 1];
/** Tous les renforcements posés, à sept départs de plan pour chacun des horizons. */
async function renfosDe(conditions: string[], zones: string[] = []) {
  const jours: { date: string; title: string; detail: string }[] = [];
  for (const s of HORIZONS) {
    const ctx = await contexte(conditions, zones, [objectif(21.1, s), ...avisDuMedecin(conditions)]);
    for (const d of departs()) jours.push(...buildWeekPlan(ctx, d).filter((j) => /renfo/i.test(`${j.type} ${j.title}`) || j.detail.includes("gainage")));
  }
  return jours;
}

async function main() {
  console.log("\nPATHOLOGIES DU PROFIL ET QUESTIONNAIRE D'APTITUDE : UNE SEULE RÉPONSE");

  await test("cardiaque et hypertension sont les pathologies nommées par « maladieConnue » ; rien d'autre, et elles existent au catalogue", () => {
    assert.deepEqual([...PATHOLOGIES_MALADIE_CONNUE], ["cardiaque", "hypertension"]);
    for (const p of PATHOLOGIES_MALADIE_CONNUE) assert.ok(HEALTH_CONDITIONS.some((c) => c.slug === p), `« ${p} » n'est plus une case du catalogue : la règle ne mord plus`);
    assert.equal(pathologieMaladieConnue(["hypertension"]), true);
    assert.equal(pathologieMaladieConnue(["asthme", "cardiaque"]), true);
    for (const v of [[], ["asthme", "diabete"], null, undefined, "hypertension", [null], [["hypertension"]]])
      assert.equal(pathologieMaladieConnue(v), false, `${JSON.stringify(v)} vaut une maladie connue`);
  });

  await test("ces pathologies valent la situation cochée À LA LECTURE : avis attendu, même avec « aucune » enregistré, même sans questionnaire", () => {
    const rien: Aptitude = { oui: [], date: ilYa(30), avisMedecin: null };
    for (const p of PATHOLOGIES_MALADIE_CONNUE) {
      assert.equal(avisAttenduAvecProfil(rien, [p]), true, `« ${p} » au profil, « aucune » au questionnaire : le plan complet (test à fond compris) repart`);
      assert.equal(avisAttenduAvecProfil(null, [p]), true, `« ${p} » au profil, aucun questionnaire : rien n'est attendu`);
    }
    // Sans ces pathologies, la règle d'avant, à l'identique.
    for (const a of [null, rien, { ...rien, oui: ["poitrine"] }, { ...rien, oui: ["poitrine"], avisMedecin: ilYa(2) }] as (Aptitude | null)[])
      for (const c of [[], ["asthme", "diabete"], null, undefined, "hypertension"])
        assert.equal(avisAttenduAvecProfil(a, c), avisAttendu(a), `${JSON.stringify(a)} avec ${JSON.stringify(c)}`);
    assert.deepEqual(pathologiesLiees(["hypertension", "asthme", "cardiaque"]), ["cardiaque", "hypertension"]);
    assert.deepEqual(pathologiesLiees("cardiaque"), []);
  });

  await test("l'avis d'un médecin couvre les pathologies du profil AU JOUR de l'avis : une pathologie ajoutée ensuite le redemande", () => {
    const rempli: Aptitude = { oui: ["palpitations"], date: ilYa(100), avisMedecin: null };
    const vu = aptitudeApresAvis(rempli, ["hypertension", "asthme"], ilYa(90));
    assert.deepEqual(vu, { oui: ["palpitations"], date: ilYa(100), avisMedecin: ilYa(90), couvre: ["hypertension"] });
    assert.equal(avisAttenduAvecProfil(vu, ["hypertension"]), false, "l'avis donné avec l'hypertension au profil ne la couvre pas : la course ne revient jamais");
    assert.equal(avisAttenduAvecProfil(vu, ["hypertension", "cardiaque"]), true, "un feu vert donné pour une hypertension couvre un antécédent cardiaque déclaré ensuite");
    assert.equal(avisAttenduAvecProfil(vu, []), false, "pathologie décochée : la course ne revient pas");
    // Un avis donné sans pathologie au profil (pour des palpitations) ne couvre pas une hypertension déclarée ensuite.
    assert.equal(avisAttenduAvecProfil(aptitudeApresAvis(rempli, [], ilYa(90)), ["hypertension"]), true);
    // La ligne relue en base garde `couvre`, et rien d'autre que ces pathologies.
    assert.deepEqual(lireAptitude({ ...vu, couvre: ["hypertension", "n'importe quoi", 3] }), vu);
    assert.equal("couvre" in (lireAptitude({ oui: [], date: ilYa(3), avisMedecin: ilYa(2) }) ?? {}), false, "un avis d'avant reçoit une couverture inventée");
    // AVIS D'AVANT (sans `couvre`) : il ne couvre aucune pathologie du profil, que la personne ait coché elle-même la
    // situation ou non. On ne sait pas ce que le profil déclarait ce jour-là ; un clic sur « J'ai vu un médecin » le redonne.
    const avantCoche: Aptitude = { oui: ["maladieConnue"], date: ilYa(100), avisMedecin: ilYa(90) };
    assert.equal(avisAttenduAvecProfil(avantCoche, ["hypertension"]), true, "un avis d'avant couvre une pathologie du profil sans qu'on sache laquelle il visait");
    assert.equal(avisAttenduAvecProfil(avantCoche, ["hypertension", "cardiaque"]), true, "un avis d'avant couvre un antécédent cardiaque ajouté ensuite");
    assert.equal(avisAttenduAvecProfil({ ...rempli, avisMedecin: ilYa(90) }, ["hypertension"]), true, "l'avis donné pour une autre situation couvre l'hypertension");
    // … sans pathologie au profil, cet avis d'avant vaut comme avant ; et redonné, il couvre.
    assert.equal(avisAttenduAvecProfil(avantCoche, []), false, "un avis d'avant ne vaut plus rien, même sans pathologie au profil");
    assert.equal(avisAttenduAvecProfil(aptitudeApresAvis(avantCoche, ["hypertension", "cardiaque"], ilYa(1)), ["hypertension", "cardiaque"]), false, "l'avis redonné ne rend pas la course");
    // La borne ne dépend plus d'un appel du navigateur : plus rien à écrire quand le Profil change.
    assert.doesNotMatch(codeNu("src/lib/health/aptitude.ts"), /couvertureApresAjout/, "la couverture d'un avis d'avant dépend de nouveau du navigateur");
  });

  const semaineDe = async (conditions: string[], aptitude: unknown | null) => {
    const ctx = await contexte(conditions, [], [objectif(21.1, 10),
      ...(aptitude ? [{ user_id: "u", type: "aptitude", created_at: `${ilYa(30)}T08:00:00Z`, data: aptitude }] : [])]);
    return { ctx, jours: departs().flatMap((d) => buildWeekPlan(ctx, d)) };
  };
  const COURSE = /Endurance|Sortie longue|Seuil|VMA|Spécifique|Fartlek|Côtes|Récup/;

  await test("TÉMOIN — sans pathologie, « aucune » au questionnaire : la semaine contient de la course", async () => {
    const { ctx, jours } = await semaineDe([], { oui: [], date: ilYa(30), avisMedecin: null });
    assert.equal(ctx.aptitude?.attente ?? false, false);
    assert.ok(jours.some((j) => COURSE.test(j.type)), "précondition : aucune course posée, les tests suivants ne prouvent rien");
  });

  for (const [nom, conditions, aptitude] of [
    ["hypertension au profil, « aucune » au questionnaire depuis 30 jours (inscrit d'avant)", ["hypertension"], { oui: [], date: ilYa(30), avisMedecin: null }],
    ["antécédent cardiaque au profil, aucun questionnaire", ["cardiaque"], null],
    ["hypertension, avis d'un médecin donné pour une autre situation (avant)", ["hypertension"], { oui: ["palpitations"], date: ilYa(30), avisMedecin: ilYa(20) }],
    ["antécédent cardiaque ajouté après un avis qui couvrait l'hypertension", ["hypertension", "cardiaque"], { oui: [], date: ilYa(30), avisMedecin: ilYa(20), couvre: ["hypertension"] }],
  ] as [string, string[], unknown | null][]) {
    await test(`le plan réel — ${nom} : aucune course, aucun test à fond`, async () => {
      const { ctx, jours } = await semaineDe(conditions, aptitude);
      assert.equal(ctx.aptitude?.attente, true, "le profil n'est pas lu avec le questionnaire");
      for (const j of jours) {
        assert.ok(["Repos", "Renfo", "Mobilité"].includes(j.type), `${j.date} : « ${j.type} » posée en attendant l'avis d'un médecin`);
        assert.doesNotMatch(`${j.title} ${j.detail}`, /à fond|test vma/i, `${j.date} : un effort maximal est proposé`);
      }
    });
  }

  await test("le plan réel — hypertension, avis du médecin donné avec elle au profil : la course revient", async () => {
    const { ctx, jours } = await semaineDe(["hypertension"], aptitudeApresAvis({ oui: [], date: ilYa(30), avisMedecin: null }, ["hypertension"], ilYa(2)));
    assert.equal(ctx.aptitude?.attente ?? false, false, "l'avis du médecin ne rend pas la course");
    assert.ok(jours.some((j) => COURSE.test(j.type)), "aucune course après l'avis du médecin");
  });

  await test("AUCUN lecteur du questionnaire n'oublie le profil : coach, plan de nuit, test VMA, chat, séance IA, écrans", () => {
    const fichiers: string[] = [];
    const parcours = (d: string) => { for (const e of readdirSync(d, { withFileTypes: true })) e.isDirectory() ? parcours(`${d}/${e.name}`) : /\.tsx?$/.test(e.name) && fichiers.push(`${d}/${e.name}`); };
    parcours("src");
    assert.ok(fichiers.length > 300, "le parcours de src n'a rien lu");
    // Seule la règle elle-même (lib/health/aptitude) appelle `avisAttendu` ; les écritures (douleurPoitrine) ne décident pas.
    const fautifs = fichiers.filter((x) => x !== "src/lib/health/aptitude.ts" && /\bavisAttendu\(/.test(codeNu(x)));
    assert.deepEqual(fautifs, [], "ces fichiers décident « avis attendu » sans le profil");
    for (const [x, motif] of [
      ["src/lib/ai/coachContext.ts", /const aptitudeAttente = avisAttenduAvecProfil\(lireAptitude\([^\n]*\),\s*\(profileRes\.data as \{ health_conditions\?: unknown \} \| null\)\?\.health_conditions\);/],
      ["src/lib/ai/autoCoach.ts", /const avisMedicalAttendu = avisAttenduAvecProfil\(lireAptitude\([^\n]*\),\s*\(profilAcces as \{ health_conditions\?: unknown \} \| null\)\?\.health_conditions\);/],
      ["src/lib/health/testVmaAEviter.ts", /if \(aptitude\.error \|\| profil\.error\) return true;\s*return avisAttenduAvecProfil\(/],
      ["src/app/api/ai/session/route.ts", /if \(eApt \|\| eSante \|\| avisAttenduAvecProfil\(/],
      ["src/app/api/ai/cours/route.ts", /if \(aptRes\.error \|\| langRes\.error \|\| avisAttenduAvecProfil\(/],
      ["src/app/dashboard/health/page.tsx", /aptitude = !apt \? "absent" : avisAttenduAvecProfil\(apt, conditionsProfil\) \? "attente"/],
      ["src/app/dashboard/page.tsx", /avisMedicalEnAttenteDe\(\{ data: lignesApt, error: eApt \}, profileRes\)/],
    ] as [string, RegExp][]) assert.match(codeNu(x), motif, `${x} ne lit plus le profil avec le questionnaire`);
    // Le test VMA et la carte « Avis médical attendu », sur des lectures : hypertension au profil, profil illisible.
    const apt = { data: [{ data: { oui: [], date: ilYa(30), avisMedecin: null } }], error: null }, etat = { data: null, error: null };
    assert.equal(avisMedicalEnAttenteDe(apt, { data: { health_conditions: [] }, error: null }), false, "précondition");
    assert.equal(avisMedicalEnAttenteDe(apt, { data: { health_conditions: ["hypertension"] }, error: null }), true, "hypertension au profil : la carte « pas de course » ne s'affiche pas");
    assert.equal(avisMedicalEnAttenteDe(apt, { data: null, error: { message: "panne" } }), true, "profil illisible : on conclut « rien à signaler »");
    assert.equal(testVmaAEviterDe(apt, etat, { data: { health_conditions: [] }, error: null }), false, "précondition");
    assert.equal(testVmaAEviterDe(apt, etat, { data: { health_conditions: ["hypertension"] }, error: null }), true, "hypertension au profil : « 6 min à fond » reste proposé");
  });

  await test("l'inscription et Santé enregistrent ce qui est COCHÉ ; la route relit le PROFIL ; le Profil la prévient à chaque enregistrement, sans rien dire de la santé au journal", () => {
    const ob = codeNu("src/app/onboarding/page.tsx");
    // L'inscription ne coche RIEN à la place de la personne : ce qu'elle montre coché est ce qu'elle a cliqué.
    assert.match(ob, /const aptLie = pathologieMaladieConnue\(profile\.health_conditions\);\s*const aptOui = aptCases\.coche;\s*const aptAucune = aptCases\.aucune;\s*const aptRepondu = reponduAptitude\(aptCases\);/, "l'inscription montre cochée une situation que la personne n'a pas cliquée, ou la pathologie valide le questionnaire");
    assert.match(ob, /validerAptitude\(\{ oui: aptCases\.coche \}/, "l'inscription enregistre la situation imposée : décocher la pathologie ne rendrait plus la course");
    assert.match(ob, /<div role="status">\s*\{aptLie && <p [^>]*>\{APTITUDE_UI\[[^\]]*\]\.lie\}<\/p>\}\s*<\/div>/, "l'inscription ne dit plus (ou n'annonce plus) que la pathologie cochée plus haut demande l'avis d'un médecin");
    const route = codeNu("src/app/api/health/aptitude/route.ts");
    assert.match(route, /from\("profiles"\)\.select\("health_conditions"\)\.eq\("id", user\.id\)\.maybeSingle\(\)/, "la route ne lit plus les pathologies du profil");
    assert.match(route, /if \(eProfil\) \{[\s\S]{0,260}status: 500/, "une lecture en panne du profil vaut « aucune pathologie »");
    assert.match(route, /if \(!v\.ok\) return [^\n]*\n\s*aptitude = v\.aptitude;/, "la route n'enregistre plus ce que la personne a coché");
    assert.match(route, /aptitude = aptitudeApresAvis\(avant, conditions, jour\);/, "l'avis du médecin ne note plus ce qu'il couvre");
    assert.match(route, /if \(antecedentsQuiRelancent\(corps\.avant\)\.join\(\) === antecedentsQuiRelancent\(conditions\)\.join\(\)\) \{\s*return NextResponse\.json\(\{ ok: true, replanifie: false,/, "le Profil relance le plan à chaque enregistrement, ou jamais");
    // Le Profil ne fait que relancer le plan : rien n'est écrit sur la foi de ce que le navigateur envoie (`avant`).
    assert.match(route, /\}\s*aptitude = avant;\s*ecrire = false;\s*\} else if \(corps\.avisMedecin === true\)/, "la route écrit de nouveau quand le Profil la prévient");
    assert.match(route, /if \(ecrire && aptitude\) \{/, "la route écrit sans condition");
    assert.doesNotMatch(route, /couvertureApresAjout/);
    assert.match(route, /Replanification en échec après le questionnaire d'aptitude : \$\{causeStable\(e\)\}/, "le message brut d'une exception part au journal");
    assert.match(route, /attente: avisAttenduAvecProfil\(aptitude, conditions\), lie, change: corps\.pathologie === true \}\);/, "la route répond l'attente sans le profil");
    const profilUi = codeNu("src/components/profile/ProfileSettings.tsx");
    assert.match(profilUi, /if \(!eOpt\) \{\s*const e = await fetch\("\/api\/health\/aptitude", \{[^\n]{0,90}body: JSON\.stringify\(\{ pathologie: true, avant: antecedentsQuiRelancent\(pathologiesEnBase\.current\) \}\) \}\)/,
      "le Profil n'appelle la route que pour les coureurs qui déclarent ces pathologies (son échec au journal dirait leur santé), ou plus du tout");
    assert.match(profilUi, /if \(!rep\.ok\) return \{ message: `HTTP \$\{rep\.status\}` \};[\s\S]{0,260}if \(!j\?\.ok\) return \{ message: "ko" \};[\s\S]{0,900}noter\(e, "questionnaire d'aptitude"\);/,
      "un appel en échec passe pour un enregistrement réussi");
    assert.doesNotMatch(profilUi, /noter\([^\n]*pathologie/i, "le libellé journalisé dit une donnée de santé");
    // « Pas de course » ne s'annonce que si le plan a été recalculé (comme dans Santé).
    assert.match(profilUi, /if \(j\.change === true && j\.attente === true && pathologieMaladieConnue\(form\.health_conditions\)\) messagePathologie = j\.replanifie === true \? ta\.okPathologie : `\$\{ta\.okPathologie\} \$\{ta\.recalcul\}`;/, "le Profil annonce un plan sans course qu'il n'a pas recalculé");
  });

  await test("sept cases libres et « Aucune » : rien n'est coché ni verrouillé d'office ; le questionnaire exige une réponse de la personne ; le renouvellement repart vide", () => {
    const vide: CasesAptitude = { coche: [], aucune: false };
    assert.deepEqual(clicAptitude(vide, "maladieConnue"), { coche: ["maladieConnue"], aucune: false });
    assert.deepEqual(clicAptitude({ coche: ["maladieConnue"], aucune: false }, "maladieConnue"), vide, "une situation cochée ne se décoche plus");
    assert.deepEqual(clicAptitude({ coche: ["malaise", "poitrine"], aucune: false }, "aucune"), { coche: [], aucune: true }, "« Aucune » laisse une situation cochée à côté d'elle");
    assert.deepEqual(clicAptitude({ coche: [], aucune: true }, "aucune"), vide, "« Aucune » ne se décoche pas");
    assert.deepEqual(clicAptitude({ coche: [], aucune: true }, "malaise"), { coche: ["malaise"], aucune: false }, "une situation cochée laisse « Aucune » cochée");
    assert.deepEqual(clicAptitude({ coche: ["malaise", "poitrine"], aucune: false }, "malaise"), { coche: ["poitrine"], aucune: false });
    assert.equal(clicAptitude.length, 2, "le clic dépend de nouveau d'une case imposée par le profil");
    // RÉPONDU = un clic de la personne. Une pathologie du profil ne répond pas à sa place.
    assert.equal(reponduAptitude(vide), false, "rien de coché : le questionnaire passe pour répondu");
    assert.equal(reponduAptitude({ coche: [], aucune: true }), true);
    assert.equal(reponduAptitude({ coche: ["essoufflement"], aucune: false }), true);
    // LES CASES AU DÉPART, dans Santé. « Modifier » repart des réponses enregistrées, telles quelles…
    assert.deepEqual(casesDepart(["poitrine"], false), { coche: ["poitrine"], aucune: false });
    assert.deepEqual(casesDepart(["maladieConnue"], false), { coche: ["maladieConnue"], aucune: false });
    assert.deepEqual(casesDepart([], false), { coche: [], aucune: true });
    assert.deepEqual(casesDepart(null, false), { coche: [], aucune: false });
    // … LE RENOUVELLEMENT ANNUEL repart de cases VIDES et LIBRES : la réponse d'il y a un an ne se revalide pas d'un clic,
    // et la personne peut recocher « maladie cardiaque, hypertension ou traitement » (4e relecture : case verrouillée,
    // sa déclaration était perdue).
    for (const r of [[], ["poitrine"], ["maladieConnue"]] as Aptitude["oui"][]) {
      const d = casesDepart(r, true);
      assert.deepEqual(d, vide, `renouvellement (${r.join() || "aucune"}) : le formulaire arrive prérempli`);
      assert.equal(reponduAptitude(d), false, "renouvellement : « Enregistrer » est actif sans que la personne ait répondu");
    }
    assert.deepEqual(clicAptitude(casesDepart(["maladieConnue"], true), "maladieConnue"), { coche: ["maladieConnue"], aucune: false }, "renouvellement : la personne ne peut pas redéclarer sa situation");
    // « MODIFIER » N'ENREGISTRE QU'UN VRAI CHANGEMENT (réenregistrer la même liste annule l'avis du médecin). La carte
    // compare ce qu'elle enverrait : rejoué ici sur ses propres fonctions, pour toutes les suites de deux clics.
    const change = (c: CasesAptitude, d: CasesAptitude) => c.aucune !== d.aucune || c.coche.length !== d.coche.length || c.coche.some((q) => !d.coche.includes(q));
    for (const r of [[], ["maladieConnue"], ["poitrine", "malaise"]] as Aptitude["oui"][]) {
      const d = casesDepart(r, false);
      for (const a of [...QUESTIONS_APTITUDE, "aucune"] as const) for (const b of [...QUESTIONS_APTITUDE, "aucune"] as const) {
        const c = clicAptitude(clicAptitude(d, a), b);
        const memeEnvoi = c.coche.length === r.length && c.coche.every((q) => r.includes(q));
        if (reponduAptitude(c) && change(c, d)) assert.equal(memeEnvoi, false, `réponses ${r.join() || "aucune"}, clics ${a} puis ${b} : « Enregistrer » actif pour la même liste`);
      }
    }
    // Les deux écrans : des cases ordinaires, jamais désactivées, et « Aucune de ces situations » sous son seul nom.
    const ob = codeNu("src/app/onboarding/page.tsx"), carte = codeNu("src/components/health/CarteAptitude.tsx");
    assert.match(ob, /<Cases id=\{`\$\{cid\}-apt`\} disposition="flex flex-col gap-2" valeurs=\{aptOui\}\s*onToggle=\{\(v\) => setAptCases\(\(e\) => clicAptitude\(e, v as QuestionAptitude\)\)\}/, "inscription : les situations ne passent plus par la règle du clic");
    assert.match(ob, /<input id=\{`\$\{cid\}-apt-aucune`\} type="checkbox" checked=\{aptAucune\}\s*onChange=\{\(\) => setAptCases\(\(e\) => clicAptitude\(e, "aucune"\)\)\}/, "inscription : « Aucune » ne passe plus par la règle du clic");
    assert.match(carte, /<input type="checkbox" checked=\{cases\.coche\.includes\(q\)\} className="[^"]*"\s*onChange=\{\(\) => setCases\(\(e\) => clicAptitude\(e, q\)\)\} \/>/, "Santé : une situation est montrée cochée sans que la personne l'ait cochée");
    assert.match(carte, /<input type="checkbox" checked=\{cases\.aucune\} className="[^"]*"\s*onChange=\{\(\) => setCases\(\(e\) => clicAptitude\(e, "aucune"\)\)\} \/>\s*\{t\.aucune\}/, "Santé : « Aucune » mal nommée, ou hors de la règle du clic");
    for (const [nom, code] of [["inscription", ob], ["Santé", carte]] as const)
      assert.doesNotMatch(code, /imposee|aucuneAutre|ouiAvecPathologies|aucuneCochee/, `${nom} : une case est de nouveau cochée ou verrouillée d'office`);
    // Aucune case désactivée : dans Santé, seuls les boutons le sont (envoi en cours, rien à enregistrer) ; à l'inscription,
    // ni les cases à choix multiple ni « Aucune ».
    assert.deepEqual([...carte.matchAll(/disabled=\{([^}]*)\}/g)].map((m) => m[1]).filter((d) => d !== "enCours" && d !== "!repondu || enCours"), [], "Santé : une case du questionnaire est désactivée");
    assert.doesNotMatch(ob.slice(ob.indexOf("function Cases("), ob.indexOf("function Cases(") + 1400), /disabled/, "inscription : une case à choix multiple est désactivée");
    assert.doesNotMatch(ob.slice(ob.indexOf("-apt-aucune`} type=") - 200, ob.indexOf("-apt-aucune`} type=") + 300), /disabled/, "inscription : « Aucune » est désactivée");
    // Santé : le formulaire se referme après l'enregistrement, et la carte dit pourquoi la case est cochée.
    assert.match(carte, /toast\.success\(j\.replanifie === true \? succes : `\$\{t\.ok\} \$\{t\.recalcul\}`\);\s*setModifier\(false\);/, "Santé : le formulaire reste ouvert sur les cases d'avant l'enregistrement");
    assert.match(carte, /\{lie && <p [^>]*>\{t\.lieSante\}<\/p>\}/, "Santé : le formulaire ne dit plus que le profil demande déjà l'avis d'un médecin");
    // Le formulaire s'ouvre sur les réponses enregistrées, n'envoie que ce qui est coché, et « Modifier » n'enregistre qu'un changement.
    assert.match(carte, /const depart: CasesAptitude = casesDepart\(reponses, etat === "renouveler"\);\s*const \[cases, setCases\] = useState<CasesAptitude>\(depart\);/, "Santé : le formulaire s'ouvre vide (un clic efface une douleur dans la poitrine enregistrée), ou prérempli au renouvellement");
    assert.match(carte, /const change = cases\.aucune !== depart\.aucune \|\| cases\.coche\.length !== depart\.coche\.length \|\| cases\.coche\.some\(\(q\) => !depart\.coche\.includes\(q\)\);/, "Santé : « Modifier » ne compare plus ce qui serait envoyé");
    assert.match(carte, /const repondu = reponduAptitude\(cases\) && \(!modifier \|\| change\);/, "Santé : « Modifier » réenregistre sans changement (l'avis du médecin est annulé), ou enregistre sans réponse");
    // LES RÉPONSES AFFICHÉES SONT CELLES DU SERVEUR. `useState(depart)` ne lit `depart` qu'au premier rendu : une douleur
    // dans la poitrine déclarée plus bas (`router.refresh`) laissait « Aucune » cochée dans le formulaire, et un clic
    // l'effaçait. La carte repart donc de zéro quand ses réponses changent (clé), et « Modifier » relit `depart`.
    assert.match(codeNu("src/components/health/HealthCenter.tsx"), /<CarteAptitude key=\{`\$\{aptitude\}\|\$\{aptitudeLie\}\|\$\{aptitudeReponses\?\.join\(\) \?\? "-"\}`\} etat=\{aptitude\} lie=\{aptitudeLie\} reponses=\{aptitudeReponses\} \/>/,
      "Santé : la carte garde ses anciennes cases quand le serveur change les réponses");
    assert.match(carte, /<button type="button" onClick=\{\(\) => \{ setCases\(depart\); setModifier\(true\); \}\}/, "Santé : « Modifier » rouvre le formulaire sur d'anciennes cases");
    // TOUJOURS UNE SORTIE : « Modifier » ouvre un formulaire qu'on ne peut pas enregistrer tant que rien ne change.
    assert.match(carte, /\{modifier && \(\s*<button type="button" disabled=\{enCours\} onClick=\{\(\) => \{ setCases\(depart\); setModifier\(false\); \}\}[^>]*>\s*\{t\.annuler\}\s*<\/button>\s*\)\}/,
      "Santé : le formulaire ouvert par « Modifier » n'a pas de sortie (ni enregistrer, ni annuler)");
    assert.match(carte, /envoyer\(\{ oui: cases\.coche \}, cases\.coche\.length \? t\.okAttente : t\.ok\)/, "Santé : l'écran enregistre autre chose que ce qui est coché");
    assert.match(codeNu("src/app/dashboard/health/page.tsx"), /aptitudeReponses = apt\?\.oui \?\? null;/, "la page Santé ne passe plus les réponses enregistrées");
    assert.match(codeNu("src/app/dashboard/health/page.tsx"), /aptitudeLie = pathologieMaladieConnue\(/, "la page Santé ne lit plus les pathologies du profil");
    // Profil illisible : la carte se dit en panne, elle ne conclut pas « rien à signaler ».
    assert.match(codeNu("src/app/dashboard/health/page.tsx"), /profilIllisible = !!profilRes\.error;[\s\S]*\} else if \(profilIllisible\) \{\s*aptitude = "panne";/, "page Santé : un profil illisible vaut « aucune pathologie »");
  });

  await test("la phrase « ton profil demande déjà l'avis d'un médecin » : 5 langues, les deux pathologies nommées comme à l'écran, « quoi que tu coches ici », aucune case dite cochée", () => {
    for (const l of ["fr", "en", "de", "es", "pt"] as const) {
      for (const p of PATHOLOGIES_MALADIE_CONNUE) {
        const libelle = HEALTH_CONDITIONS.find((c) => c.slug === p)!.label[l];
        assert.ok(APTITUDE_UI[l].lie.includes(libelle), `${l} : la phrase ne cite pas « ${libelle} », le nom de la case à l'écran`);
      }
      for (const cle of ["lieSante", "okPathologie"] as const) for (const p of PATHOLOGIES_MALADIE_CONNUE)
        assert.ok(APTITUDE_UI[l][cle].includes(HEALTH_CONDITIONS.find((c) => c.slug === p)!.label[l]), `${l} : ${cle} ne cite pas la case telle qu'affichée`);
      // La phrase dit que la réponse d'ici ne lève pas l'attente, et ne parle plus d'une case cochée d'office.
      const quoiQue = { fr: /quoi que tu coches ici/, en: /whatever you tick here/, de: /egal was du hier ankreuzt/, es: /marques lo que marques aquí/, pt: /seja o que for que assinales aqui/ }[l];
      for (const cle of ["lie", "lieSante"] as const) {
        assert.match(APTITUDE_UI[l][cle], quoiQue, `${l} : ${cle} ne dit pas que l'avis est demandé quoi qu'on coche`);
        assert.doesNotMatch(APTITUDE_UI[l][cle], /cochée aussi|reste donc cochée|is ticked too|stays ticked|angekreuzt\.$|bleibt deshalb|está marcada|sigue marcada|está assinalada|continua assinalada/, `${l} : ${cle} parle d'une case cochée d'office`);
      }
      assert.equal("aucuneAutre" in APTITUDE_UI[l], false, `${l} : « Aucune autre de ces situations » est revenue`);
      // Santé dit OÙ la pathologie se corrige (le Profil) ; « Annuler » existe.
      assert.match(APTITUDE_UI[l].lieSante, { fr: /dans ton profil\.$/, en: /in your profile\.$/, de: /in deinem Profil\.$/, es: /en tu perfil\.$/, pt: /no teu perfil\.$/ }[l], `${l} : Santé ne dit pas où corriger la pathologie`);
      assert.ok(APTITUDE_UI[l].annuler.length > 3, `${l} : « Annuler » absent`);
    }
  });

  console.log("\nRENFORCEMENT SANS SAUT");

  await test("renfoSansSaut : antécédent sans effort maximal, fracture de fatigue, tibia, Achille ; pas le genou ni l'asthme", () => {
    assert.deepEqual([...ZONES_SANS_SAUT], ["fracture_fatigue", "tibia", "achille"]);
    for (const z of ZONES_SANS_SAUT) {
      assert.ok(INJURY_ZONES.some((c) => c.slug === z), `« ${z} » n'est plus une zone du catalogue`);
      assert.equal(renfoSansSaut([], [z]), true, `${z} garde les sauts`);
    }
    for (const a of ["cardiaque", "covid_long", "grossesse"]) assert.equal(renfoSansSaut([a], []), true, `${a} garde les sauts`);
    for (const [c, z] of [[[], []], [["asthme", "hypertension"], ["genou", "dos"]], [null, undefined], ["grossesse", "tibia"]] as const)
      assert.equal(renfoSansSaut(c, z), false, `${JSON.stringify([c, z])} retire les sauts`);
  });

  /** Une course courue il y a `jr` jours, une course B dans `jo` jours, un rebond vertical qui appelle l'axe « corde à sauter ». */
  const entreDeuxCourses = async (zones: string[]) => {
    const sauts: string[] = []; let renfos = 0;
    for (const champ of ["priorite", "priority"]) for (let jr = 3; jr <= 8; jr++) for (let jo = 1; jo <= 3; jo++) {
      const seances = [
        ...Array.from({ length: 100 }, (_, k) => k + 1).filter((n) => [1, 3, 5, 6].includes(n % 7) && n !== jr).map((n) => ({ user_id: "u", date: ilYa(n), type: "easy", sport: "run",
          distance_km: 10, duration_seconds: 3600, elevation_gain_m: 20, avg_hr: 135, max_hr: 150, tss: 55, hr_zone_seconds: [600, 3000, 0, 0, 0], vertical_ratio_pct: 10.5 })),
        { user_id: "u", date: ilYa(jr), type: "race", sport: "run", distance_km: 10, duration_seconds: 3000, elevation_gain_m: 20, avg_hr: 170, max_hr: 180, tss: 80, hr_zone_seconds: [0, 300, 600, 1500, 600], vertical_ratio_pct: 10.5 },
      ].sort((x, y) => (x.date < y.date ? 1 : -1));
      const marathon = { user_id: "u", type: "race_objective", created_at: `${ilYa(30)}T08:00:00Z`, data: { race: "Marathon", raceDate: ilYa(-80), distanceKm: 42.2, targetTime: "3:50:00", targetSeconds: 13800, targetPace: "5'27/km",
        precedente: { race: "Passée", raceDate: ilYa(jr), distanceKm: 10 } } };
      const courseB = { user_id: "u", type: "planned_race", created_at: `${ilYa(20)}T08:00:00Z`, data: { name: "Dix", race: "Dix", nom: "Dix", date: ilYa(-jo), raceDate: ilYa(-jo), distanceKm: 10, [champ]: "B" } };
      const ctx = await buildAthleteContext(fauxClient({ profiles: [profil([], zones)], performance_baselines: BASE, workouts: seances, notifications: [marathon, courseB] }), "u");
      for (const j of buildWeekPlan(ctx, new Date(`${AUJ}T12:00:00Z`))) if (j.type === "Renfo") {
        renfos++;
        if (SAUT_FR.test(sansLaNegation(j.detail).replace(/Aucun saut ni travail excentrique[^.]*\./g, ""))) sauts.push(`course courue J-${jr}, course B J+${jo}, ${j.date} : ${j.detail.slice(0, 140)}`);
      }
    }
    return { sauts, renfos };
  };

  await test("TÉMOIN — entre deux courses proches, sans rien déclaré : le renforcement ajoute des sauts (corde, bondissements)", async () => {
    const { sauts, renfos } = await entreDeuxCourses([]);
    assert.ok(renfos > 0 && sauts.length > 0, `précondition : ${renfos} renforcement(s), ${sauts.length} avec saut — le test suivant ne prouve rien`);
  });

  await test("fracture de fatigue, entre deux courses proches : aucun saut (le chemin « reprise » rendait corde à sauter et bondissements)", async () => {
    const { sauts, renfos } = await entreDeuxCourses(["fracture_fatigue"]);
    assert.ok(renfos > 0, "aucun renforcement posé : le test ne prouve rien");
    assert.deepEqual(sauts, []);
  });

  await test("le texte sans saut, 5 langues : aucun des exercices sautés des autres renforcements", () => {
    const SAUTS: Record<string, RegExp> = { fr: /sautée|corde à sauter|bondissements courts|pliom/i, en: /short bounds|jump rope|skipping rope|jump squat|jumping lunge|plyo/i,
      de: /seilspring|sprungkniebeuge|kurze sprünge|plyo/i, es: /saltos cortos|comba|zancadas con salto|pliom/i, pt: /saltos curtos|saltar à corda|corda de saltar|pliom/i };
    for (const l of ["fr", "en", "de", "es", "pt"] as const) {
      assert.doesNotMatch(PLAN_T[l].renfoSansSaut, SAUTS[l], `${l} : un exercice sauté dans le renforcement sans saut`);
      assert.match(PLAN_T[l].renfoLeger, SAUTS[l], `${l} : précondition — le juge ne reconnaît pas les sauts du renforcement léger`);
      assert.ok(PLAN_T[l].renfoSansSaut.length > 150, `${l} : texte absent`);
    }
    // Aucune cause médicale nommée : « ce que tu as déclaré », rien de plus.
    assert.doesNotMatch(PLAN_T.fr.renfoSansSaut, /grossesse|enceinte|cardiaque|covid|fracture|tibia|achille/i);
  });

  await test("TÉMOIN — sans rien de déclaré, le renforcement du plan contient des sauts (le juge peut rougir)", async () => {
    const renfos = await renfosDe([]);
    assert.ok(renfos.length > 0, "précondition : aucun renforcement posé dans le plan témoin");
    assert.ok(renfos.some((j) => SAUT_FR.test(sansLaNegation(j.detail))), `précondition : aucun saut dans le plan témoin — ${renfos[0].detail.slice(0, 140)}`);
  });

  for (const [nom, conditions, zones] of [["grossesse", ["grossesse"], []], ["covid long", ["covid_long"], []], ["antécédent cardiaque", ["cardiaque"], []],
    ["fracture de fatigue", [], ["fracture_fatigue"]], ["tibia", [], ["tibia"]], ["tendon d'Achille", [], ["achille"]]] as [string, string[], string[]][]) {
    await test(`${nom} : trois horizons de course, sept départs de plan chacun, aucun saut dans aucun renforcement`, async () => {
      assert.equal((await contexte(conditions, zones)).renfoSansSaut, true, "le contexte ne porte pas la règle");
      const renfos = await renfosDe(conditions, zones);
      assert.ok(renfos.length > 0, "aucun renforcement posé : le test ne prouve rien");
      for (const j of renfos) assert.doesNotMatch(sansLaNegation(j.detail), SAUT_FR, `${j.date} « ${j.title} » : ${j.detail.slice(0, 160)}`);
    });
  }

  // LA MARCHE-COURSE pose SON renforcement, plus tôt dans `construireSemaine` : la règle « sans saut » doit y mordre aussi
  // (relecture @HeadCoach du 23/12/2026 : le guide « Squat jump, box jumps » s'affichait sous 14 renforcements sur 14).
  const marcheCourse = async (conditions: string[], zones: string[] = []) => {
    const ctx = await buildAthleteContext(fauxClient({ profiles: [{ ...profil(conditions, zones), days_per_week: 3, running_years: 0, peut_courir_30min: false }],
      performance_baselines: [], workouts: [], notifications: avisDuMedecin(conditions) }), "u");
    return { ctx, renfos: departs().flatMap((d) => buildWeekPlan(ctx, d).filter((j) => j.type === "Renfo")) };
  };
  await test("marche-course (ne court pas encore 30 min) : le renforcement des débutants DIT « aucun saut » quand les sauts sont exclus, et le guide se tait", async () => {
    const temoin = await marcheCourse([]);
    assert.ok(temoin.ctx.marcheCourse, "précondition : ce profil ne reçoit plus le programme marche-course");
    assert.ok(temoin.renfos.length >= 7, `précondition : ${temoin.renfos.length} renforcement(s) posé(s)`);
    for (const j of temoin.renfos) {
      assert.ok(j.detail.startsWith(PLAN_T.fr.renfoDebutant), `le renforcement n'est plus celui des débutants : ${j.detail.slice(0, 80)}`);
      assert.ok(!j.detail.includes(PLAN_T.fr.aucunSaut), "sans rien de déclaré, la phrase « aucun saut » est ajoutée à tout le monde");
    }
    for (const [nom, conditions, zones] of [["grossesse", ["grossesse"], []], ["covid long", ["covid_long"], []], ["antécédent cardiaque", ["cardiaque"], []],
      ["fracture de fatigue", [], ["fracture_fatigue"]], ["tibia", [], ["tibia"]], ["tendon d'Achille", [], ["achille"]]] as [string, string[], string[]][]) {
      const { ctx, renfos } = await marcheCourse(conditions, zones);
      assert.ok(ctx.marcheCourse && ctx.renfoSansSaut, `${nom} : précondition (marche-course et sans saut)`);
      assert.ok(renfos.length >= 7, `${nom} : ${renfos.length} renforcement(s) posé(s), le test ne prouve rien`);
      for (const j of renfos) {
        // Le niveau reste celui des débutants : seule la phrase est ajoutée.
        assert.ok(j.detail.startsWith(`${PLAN_T.fr.renfoDebutant} ${PLAN_T.fr.aucunSaut}`), `${nom}, ${j.date} : ${j.detail.slice(-120)}`);
        assert.equal(guideRenfoAffiche(j.detail), false, `${nom}, ${j.date} : le guide avec « Squat jump » s'affiche sous le renforcement des débutants`);
        assert.doesNotMatch(sansLaNegation(j.detail), SAUT_FR, `${nom}, ${j.date} : un saut dans le renforcement des débutants`);
      }
    }
    // Cinq langues : la phrase ajoutée est celle que le renforcement « sans saut » porte déjà, et le texte des débutants ne contient aucun saut.
    const SAUTS_L: Record<string, RegExp> = { fr: /saut|corde|bondi|pliom/i, en: /bounds|jump|skipping|plyo/i, de: /spring|sprung|sprünge|plyo/i, es: /salto|comba|pliom/i, pt: /salto|saltar|pliom/i };
    for (const l of ["fr", "en", "de", "es", "pt"] as const) {
      assert.ok(PLAN_T[l].aucunSaut.length > 10 && PLAN_T[l].renfoSansSaut.includes(PLAN_T[l].aucunSaut), `${l} : la phrase « aucun saut » n'est pas celle du renforcement sans saut`);
      assert.doesNotMatch(PLAN_T[l].renfoDebutant, SAUTS_L[l], `${l} : un exercice sauté dans le renforcement des débutants`);
      if (l !== "fr") assert.notEqual(PLAN_T[l].aucunSaut, PLAN_T.fr.aucunSaut, `${l} : phrase restée en français`);
    }
    assert.match(codeNu("src/lib/ai/autoPlan.ts"), /detail: \(l\) => PLAN_T\[l\]\.renfoDebutant \+ \(ctx\.renfoSansSaut \? ` \$\{PLAN_T\[l\]\.aucunSaut\}` : ""\) \+ gardeDouleur\(l\),/);
  });

  // LE GUIDE D'EXERCICES DU CALENDRIER (squat jump, fente sautée, box jumps, mountain climbers) sous le texte du jour.
  await test("le guide général d'exercices se tait sous un renforcement qui exclut les sauts : sans saut, récupération, avis d'un médecin attendu", async () => {
    assert.deepEqual([...MARQUES_SANS_SAUT_FR], ["SANS SAUT", "Aucun saut", "Rien d'explosif"]);
    for (const [nom, texte] of [["sans saut", PLAN_T.fr.renfoSansSaut], ["récupération", PLAN_T.fr.renfoRecup]] as const)
      assert.equal(guideRenfoAffiche(texte), false, `${nom} : le guide avec « Squat jump » s'affiche sous un texte qui exclut les sauts`);
    for (const [nom, texte] of [["léger", PLAN_T.fr.renfoLeger], ["affûtage", PLAN_T.fr.renfoAffutage], ["fondations", PLAN_T.fr.renfoBase(3)], ["spécifique", PLAN_T.fr.renfoSpecifique(3)], ["développement", PLAN_T.fr.renfoDeveloppement(3, true)]] as const)
      assert.equal(guideRenfoAffiche(texte), true, `${nom} : le guide disparaît d'un renforcement ordinaire`);
    assert.equal(guideRenfoAffiche(null), true);
    // Sur le PLAN RÉEL : aucun renforcement d'un coureur « sans saut » ou en attente d'avis n'affiche le guide.
    for (const [nom, conditions, zones] of [["grossesse", ["grossesse"], []], ["tendon d'Achille", [], ["achille"]], ["fracture de fatigue", [], ["fracture_fatigue"]]] as [string, string[], string[]][]) {
      const jours = [...await renfosDe(conditions, zones), ...await renfosGreffes(conditions, zones)];
      assert.ok(jours.length > 20, `${nom} : aucun renforcement posé`);
      for (const j of jours) assert.equal(guideRenfoAffiche(j.detail), false, `${nom}, ${j.date} : guide affiché sous « ${j.detail.slice(0, 80)} »`);
    }
    const attente = (await semaineDe(["hypertension"], { oui: [], date: ilYa(30), avisMedecin: null })).jours.filter((j) => j.type === "Renfo");
    assert.ok(attente.length > 0, "avis attendu : aucun renforcement posé, le test ne prouve rien");
    for (const j of attente) assert.equal(guideRenfoAffiche(j.detail), false, `avis attendu, ${j.date} : guide affiché sous « ${j.detail.slice(0, 80)} »`);
    assert.ok((await renfosDe([])).some((j) => guideRenfoAffiche(j.detail)), "témoin : le guide n'est plus jamais affiché");
    // CONSIGNE DU KINÉ « sans intensité » : le plan ajoute au renforcement « Consigne de ton kiné : aucun saut ni
    // bondissement. », en minuscules. Le guide se tait là aussi (3e relecture : il restait affiché, la marque
    // « Aucun saut » étant comparée avec sa majuscule).
    const consigne = { user_id: "u", type: TYPE_CONSIGNES, created_at: `${ilYa(5)}T10:00:00Z`,
      data: { dureeMaxMin: null, sansIntensite: true, seancesMaxSemaine: null, jusquAu: ilYa(-40), majA: ilYa(5) } };
    const sousConsigne: { date: string; detail: string }[] = [];
    for (const sem of HORIZONS) {
      const ctx = await contexte([], [], [objectif(21.1, sem), consigne]);
      for (const d of departs()) sousConsigne.push(...buildWeekPlan(ctx, d).filter((j) => j.type === "Renfo"));
    }
    assert.ok(sousConsigne.length > 10, "consigne du kiné : aucun renforcement posé, le test ne prouve rien");
    assert.ok(sousConsigne.every((j) => /Consigne de ton kiné : aucun saut ni bondissement\./.test(j.detail)), "la consigne du kiné n'est plus écrite sur le renforcement : le test ne prouve rien");
    for (const j of sousConsigne) assert.equal(guideRenfoAffiche(j.detail), false, `consigne du kiné, ${j.date} : guide affiché sous « … ${j.detail.slice(-70)} »`);
    assert.equal(guideRenfoAffiche("Gainage 3×30 s. aucun SAUT."), false, "la casse d'une marque décide de l'affichage du guide");
    // LE CALENDRIER LIT LE TEXTE ENREGISTRÉ, PAS CELUI DU MOTEUR (4e relecture). L'écriture coupait le détail à 500
    // caractères ; la consigne du kiné, ajoutée en dernier, disparaissait d'un renforcement allongé par une douleur
    // ou par les axes de foulée (742 caractères mesurés), et le guide revenait. Le test juge donc le texte APRÈS la
    // coupe de l'écriture (`DETAIL_MAX`), dans les cas les plus longs, et dans les cinq langues.
    const ecriture = codeNu("src/lib/ai/autoCoach.ts");
    assert.match(ecriture, /subtitle: d\.detail\.slice\(0, DETAIL_MAX\),/, "le détail français d'une séance n'est plus coupé à la borne mesurée ici");
    assert.match(ecriture, /subtitle: t\.detail\.slice\(0, DETAIL_MAX\),/, "le détail traduit d'une séance n'est plus coupé à la borne mesurée ici");
    const phraseKine = "Consigne de ton kiné : aucun saut ni bondissement.";
    const douleur = { id: "p", user_id: "u", type: "pain_report", created_at: `${ilYa(1)}T10:00:00Z`, data: { zone: "genou", level: 4, date: ilYa(1), status: "active", ts: `${ilYa(1)}T10:00:00Z` } };
    let plusLong = 0, renfosLongs = 0;
    const foulees = [{}, { ratioVertical: 10, cadence: null }, { ratioVertical: null, cadence: 160 }, { ratioVertical: 10, cadence: 160 }];
    for (const sem of HORIZONS) for (const avecDouleur of [false, true]) for (const foulee of foulees) {
      const base = await contexte([], [], [objectif(21.1, sem), consigne, ...(avecDouleur ? [douleur] : [])]);
      if (avecDouleur) assert.ok((base.douleursActives ?? []).length > 0, "la douleur déclarée n'est plus lue : le cas long n'est pas rejoué");
      const ctx = { ...base, forme: { ...base.forme, ...foulee } } as AthleteContext;
      for (const d of departs()) for (const j of buildWeekPlan(ctx, d)) {
        const textes = [j.detail, ...Object.values(j.i18n ?? {}).map((t) => t.detail)];
        for (const t of textes) { plusLong = Math.max(plusLong, t.length); assert.ok(t.length <= DETAIL_MAX - 200, `${j.date} ${j.type} : un détail de ${t.length} caractères approche la borne d'écriture (${DETAIL_MAX}) : il sera coupé`); }
        if (j.type !== "Renfo") continue;
        const enregistre = j.detail.slice(0, DETAIL_MAX);
        if (j.detail.length > 500) renfosLongs++;
        assert.ok(enregistre.endsWith(phraseKine), `${j.date}, semi dans ${sem} semaines : la consigne du kiné est coupée à l'enregistrement (« … ${enregistre.slice(-40)} »)`);
        assert.equal(guideRenfoAffiche(enregistre), false, `${j.date}, semi dans ${sem} semaines : guide affiché sous le texte ENREGISTRÉ`);
      }
    }
    assert.ok(renfosLongs > 10, `seulement ${renfosLongs} renforcements de plus de 500 caractères : le cas qui coupait la consigne n'est plus rejoué`);
    assert.ok(plusLong > 600, `détail le plus long : ${plusLong} caractères, le test ne mesure plus le cas long`);
    // Le calendrier décide sur le texte CANONIQUE français, avant la traduction de l'affichage, et au site d'appel.
    const cal = codeNu("src/components/training/CalendarView.tsx");
    assert.match(cal, /const sessions = useMemo\(\(\) => sessionsProp\.map\(\(s0\) => \{\s*const s = \{ \.\.\.s0, guideRenfo: guideRenfoAffiche\(s0\.detail\) \};/, "le calendrier juge le guide sur le texte traduit (ou plus du tout)");
    assert.match(cal, /\{coach && isRenfo\(coach\.type\) && coach\.guideRenfo !== false && <RenfoGuide \/>\}/, "le guide s'affiche sous tout renforcement, sans regarder ce que le plan exclut");
    assert.equal(cal.split("<RenfoGuide").length - 1, 1, "le guide est affiché ailleurs, sans la règle");
  });

  // LE RENFORCEMENT GREFFÉ SUR UN FOOTING (coureur sans jour libre) : un autre chemin du plan, avec ses propres sauts.
  await test("TÉMOIN — six sorties par semaine, rien de déclaré : le renforcement greffé contient des bondissements", async () => {
    const renfos = await renfosGreffes([]);
    assert.ok(renfos.some((j) => j.detail.startsWith(PLAN_T.fr.renfoLeger)), "précondition : la version allégée n'est jamais posée — le test suivant ne prouve rien");
    assert.ok(renfos.some((j) => SAUT_FR.test(sansLaNegation(j.detail))), "précondition : aucun saut dans le renforcement greffé du témoin");
  });

  for (const [nom, conditions, zones] of [["grossesse", ["grossesse"], []], ["antécédent cardiaque", ["cardiaque"], []], ["tendon d'Achille", [], ["achille"]]] as [string, string[], string[]][]) {
    await test(`${nom}, six sorties par semaine : le renforcement greffé est le texte sans saut, à chaque horizon`, async () => {
      const renfos = await renfosGreffes(conditions, zones);
      assert.ok(renfos.length >= 20, `${renfos.length} renforcement(s) greffé(s) : le test ne prouve rien`);
      for (const j of renfos) {
        assert.ok(j.detail.startsWith(PLAN_T.fr.renfoSansSaut), `${j.date} : ${j.detail.slice(0, 140)}`);
        assert.doesNotMatch(sansLaNegation(j.detail), SAUT_FR, `${j.date} : ${j.detail.slice(0, 160)}`);
      }
    });
  }

  await test("tendon d'Achille, course courue il y a 4 jours : le renforcement greffé reste celui de la récupération (plus léger encore, sans saut)", async () => {
    const course = { user_id: "u", date: ilYa(4), type: "race", sport: "run", distance_km: 21.1, duration_seconds: 6900, elevation_gain_m: 60, avg_hr: 170, max_hr: 182, tss: 150, hr_zone_seconds: [0, 600, 1800, 3600, 900] };
    const seances = [...SIX_JOURS.filter((x) => x.date !== ilYa(4)), course].sort((x, y) => (x.date < y.date ? 1 : -1));
    const passe = { user_id: "u", type: "race_objective", data: { race: "Semi", raceDate: ilYa(4), distanceKm: 21.1, targetTime: "1:55:00", targetSeconds: 6900, targetPace: "5'27/km" } };
    for (const zones of [[], ["achille"]]) {
      const renfos = await renfosGreffes([], zones, seances, [passe]);
      const recup = renfos.filter((j) => j.detail.startsWith(PLAN_T.fr.renfoRecup));
      assert.ok(recup.length > 0, `${zones[0] ?? "témoin"} : aucun renforcement de récupération posé après la course — ${renfos[0]?.detail.slice(0, 120)}`);
      if (zones.length) for (const j of renfos) assert.doesNotMatch(sansLaNegation(j.detail).replace(/Aucun saut ni travail excentrique[^.]*\./g, ""), SAUT_FR, `${j.date} : ${j.detail.slice(0, 160)}`);
      if (zones.length) assert.equal(recup.length, (await renfosGreffes([], [], seances, [passe])).filter((j) => j.detail.startsWith(PLAN_T.fr.renfoRecup)).length,
        "le texte sans saut a pris la place du renforcement de récupération (plus léger) après une course");
    }
  });

  console.log("\nLE CHAT DES COURS CONNAÎT LE CADRE DE SANTÉ");

  await test("grossesse : à la sensation, sans chiffre ; covid long : aucune intensité ; cardiaque : sous le seuil ; rien : pas de cadre", () => {
    const g = cadrePourChat({ conditions: ["grossesse"], consignes: null, illisible: false });
    assert.equal(g.sansChiffre, true, "la VMA et les fréquences cardiaques partent encore au modèle");
    assert.ok(g.texte.includes(CADRE_FR.sensation) && g.texte.includes(CADRE_FR.chat) && g.texte.includes(CADRE_FR.limite), g.texte);
    const c = cadrePourChat({ conditions: ["covid_long"], consignes: null, illisible: false });
    assert.ok(c.texte.includes(CADRE_FR.sansIntensite) && c.texte.includes(CADRE_FR.chat), c.texte);
    assert.equal(c.sansChiffre, false);
    assert.ok(cadrePourChat({ conditions: ["cardiaque"], consignes: null, illisible: false }).texte.includes(CADRE_FR.seuilBas));
    for (const sans of [[], ["asthme"], null]) assert.deepEqual(cadrePourChat({ conditions: sans, consignes: null, illisible: false }), { texte: "", sansChiffre: false, sansChrono: false });
    // Sans chrono ni allure cible pour l'objectif : les trois antécédents sans effort maximal, et une lecture en panne.
    for (const a of ["cardiaque", "covid_long", "grossesse"]) assert.equal(cadrePourChat({ conditions: [a], consignes: null, illisible: false }).sansChrono, true, `${a} : le chrono de l'objectif part au modèle`);
    assert.equal(cadrePourChat({ conditions: ["grossesse"], consignes: null, illisible: true }).sansChrono, true);
    // La cause médicale n'est jamais écrite au modèle.
    for (const a of ["grossesse", "covid_long", "cardiaque"])
      assert.doesNotMatch(cadrePourChat({ conditions: [a], consignes: null, illisible: false }).texte, /grossesse|enceinte|covid|antécédent|maladie|cœur/i, `${a} : la cause est nommée`);
  });

  await test("consignes du kinésithérapeute « sans intensité » : le chat les reçoit ; santé illisible : le cadre le plus prudent, pas « aucun cadre »", () => {
    const k = cadrePourChat({ conditions: [], illisible: false,
      consignes: { sansIntensite: true, dureeMaxMin: 30, seancesMaxSemaine: null, jusquAu: ilYa(-10) } as never });
    assert.ok(k.texte.includes(CADRE_FR.sansIntensite), k.texte);
    const p = cadrePourChat({ conditions: ["grossesse"], consignes: null, illisible: true });
    assert.ok(p.texte.includes(CADRE_FR.illisible) && p.sansChiffre, "une lecture en panne laisse partir les chiffres");
    assert.ok(!p.texte.includes(CADRE_FR.sensation), "une santé illisible est commentée");
  });

  await test("la route du chat : pathologies lues APRÈS l'accord IA, cadre placé dans l'invite, VMA et bpm retirés à la sensation", () => {
    const r = codeNu("src/app/api/ai/cours/route.ts");
    const iAccord = r.indexOf("refusSansAccordIA("), iSante = r.indexOf('select("preferred_language, health_conditions")');
    assert.ok(iAccord > 0 && iSante > iAccord, "les pathologies sont lues avant la vérification de l'accord IA");
    assert.match(r, /const santeIllisible = !!consRes\.error;/, "des consignes illisibles valent « aucune consigne »");
    // Une lecture de santé en panne va au journal (error_logs), sans donnée ; profil illisible : le refus fixe, sans modèle.
    assert.match(r, /await signalerLectures\("ia-cours", user\.id, \[\["aptitude", aptRes\], \["profil-sante", langRes\], \["consignes-kine", consRes\]\]\);/, "une lecture de santé en panne ne va plus dans error_logs");
    // « Ni chrono, ni allure cible » : l'objectif déclaré part sans son chrono ni son allure.
    assert.match(r, /\$\{cadreChat\.sansChrono \? " — sans chrono ni allure cible \(voir le cadre de santé\)" : `\$\{obj\.targetTime \? ` en \$\{obj\.targetTime\}` : ""\}\$\{obj\.targetPace \? ` \(\$\{obj\.targetPace\}\)` : ""\} — oriente tes conseils vers cet objectif`\}/,
      "l'allure et le chrono de l'objectif partent au modèle juste après « aucune allure chiffrée »");
    assert.equal(r.split("obj.targetPace").length - 1, 2, "l'allure cible de l'objectif part au modèle par un autre chemin");
    assert.equal(r.split("obj.targetTime").length - 1, 2, "le chrono de l'objectif part au modèle par un autre chemin");
    assert.match(r, /\$\{cadreChat\.texte \? `\$\{cadreChat\.texte\}\\n\\n` : ""\}DOSSIER DE L'ATHLÈTE/, "le cadre n'est plus dans l'invite");
    assert.match(r, /\$\{cadreChat\.sansChiffre \? "- VMA et fréquences cardiaques : non données ici \(voir le cadre de santé\)" : `- VMA /, "la VMA part au modèle pour une coureuse pilotée à la sensation");
    assert.match(r, /cadreChat\.sansChiffre \? lastSessions\.replace\(\/ · \\d\+ bpm\/g, ""\) : lastSessions/, "les fréquences cardiaques de ses séances partent au modèle");
  });

  console.log("\nLES TEXTES DE L'ÉCRAN DISENT CE QUE LE PLAN FAIT");

  await test("la note libre : l'écran dit qu'elle ne change pas le plan et renvoie vers le questionnaire (inscription et Profil, 5 langues)", () => {
    for (const l of ["fr", "en", "de", "es", "pt"] as const) {
      const t = OB[l] as Record<string, string>;
      assert.ok(t.notesAide && t.notesAide.length > 60, `${l} : inscription sans l'explication de la note`);
      assert.doesNotMatch(t.notesPh, /contre-indication|restriction|Einschränkung|contraindicación|contraindicação|traitement|medication|Medikation|tratamiento|medicação/i, `${l} : l'exemple invite encore à écrire dans la note une limite médicale ou un traitement, qui ont leur case`);
      assert.ok(t.healthIa && t.healthIa.includes("Google"), `${l} : l'écran ne dit plus à qui partent les réponses`);
      assert.doesNotMatch(t.d3, /jamais|never|\bnie\b|nunca/i, `${l} : l'écran promet encore « jamais de séance risquée »`);
    }
    assert.match(OB.fr.notesAide, /ne modifie pas ton plan/);
    assert.match(OB.fr.d3, /Les autres ne le changent pas/, "l'écran laisse croire que chaque case change le plan");
    // « Les autres ne le changent pas » : chaque effet d'une case est dans la liste — le renforcement sans saut compris
    // (seul effet de « Tendon d'Achille / mollet » ; @Maestro, 23/12/2026).
    const SANS_SAUT: Record<string, RegExp> = { fr: /sans saut/, en: /without jumps/, de: /ohne Sprünge/, es: /sin saltos/, pt: /sem saltos/ };
    const profilTextes = readFileSync("src/components/profile/ProfileSettings.tsx", "utf8");
    for (const l of ["fr", "en", "de", "es", "pt"] as const) {
      assert.match(OB[l].d3, SANS_SAUT[l], `${l} : l'inscription range le renforcement sans saut parmi « les autres »`);
      assert.ok(profilTextes.includes(`${OB[l].d3}"`), `${l} : le Profil ne dit pas la même chose que l'inscription`);
    }
    assert.match(codeNu("src/app/onboarding/page.tsx"), /\{tr\("healthDisc"\)\} \{tr\("healthIa"\)\}/, "la phrase sur l'IA de Google n'est pas affichée");
    assert.match(codeNu("src/app/onboarding/page.tsx"), /<p id=\{`\$\{cid\}-notes-aide`\}[^>]*>\{tr\("notesAide"\)\}<\/p>/, "l'explication n'est pas affichée à l'inscription");
    const profilUi = readFileSync("src/components/profile/ProfileSettings.tsx", "utf8");
    assert.equal(profilUi.split('"h.notesAide": "').length - 1, 5, "Profil : l'explication de la note n'existe pas dans les 5 langues");
    assert.match(codeNu("src/components/profile/ProfileSettings.tsx"), /\{tr\("h\.notesAide"\)\}/, "l'explication n'est pas affichée dans le Profil");
    assert.doesNotMatch(profilUi, /"h\.sub": "[^"]*(jamais|never|nie |nunca)/, "le Profil promet encore « jamais de séance qui te mettrait en danger »");
  });

  await test("attente imposée par le PROFIL seul (« Aucune » au questionnaire) : l'écran, le plan, le chat et l'accueil nomment le profil (relecture du 23/12/2026)", async () => {
    // Avant : « Tu as signalé une situation », « Ton questionnaire d'aptitude signale… » : une réponse que la personne n'a pas
    // donnée, et pour seule sortie visible « J'ai vu un médecin », même si la pathologie du profil avait été cochée par erreur.
    const PROFIL = { fr: /profil/i, en: /profile/i, de: /Profil/, es: /perfil/i, pt: /perfil/i } as const;
    const CORRIGE = { fr: /erreur, corrige-le dans ton profil\.$/, en: /mistake, correct it in your profile\.$/, de: /Irrtum ist, korrigiere es in deinem Profil\.$/, es: /error, corrígelo en tu perfil\.$/, pt: /erro, corrige-o no teu perfil\.$/ } as const;
    // La carte rouge « avis attendu » le dit sans passer par « Modifier mes réponses ».
    const carte = codeNu("src/components/health/CarteAptitude.tsx");
    const bloc = carte.slice(carte.indexOf('if (etat === "attente" && !modifier)'), carte.indexOf("{t.avisBouton}"));
    assert.ok(bloc.length > 100, "le bloc de la carte d'attente n'est plus trouvé : ce test ne prouve rien");
    assert.match(bloc, /\{t\.attente\}<\/p>\s*(?:\{\}\s*)?\{lie && <p [^>]*>\{t\.lieAttente\}<\/p>\}/, "la carte d'attente ne dit pas que c'est le profil qui demande l'avis");
    // Le plan réel : hypertension au profil, « Aucune » au questionnaire.
    const { ctx, jours } = await semaineDe(["hypertension"], { oui: [], date: ilYa(30), avisMedecin: null });
    assert.equal(ctx.aptitude?.attente, true);
    // Les jours réécrits par l'attente (une course ou une séance retirée) : leur « pourquoi » parle du médecin.
    // Un repos déjà prévu garde son texte ordinaire.
    const repos = jours.filter((j) => j.type === "Repos" && /médecin/.test(j.why));
    assert.ok(repos.length >= 7, `${repos.length} jour(s) réécrit(s) par l'attente : le texte du plan n'est pas éprouvé`);
    // Le jour de la course elle-même : « Course retirée de ton plan », avec la même attribution.
    const retirees = buildWeekPlan({ ...ctx, daysToRace: 0 }, departs()[0]).filter((j) => /^Course retirée/.test(j.why));
    assert.ok(retirees.length >= 1, "le jour de la course n'est pas réécrit : le texte « course retirée » n'est pas éprouvé");
    repos.push(...retirees);
    for (const j of repos) {
      assert.match(j.why, /ton profil ou ton questionnaire d'aptitude/i, `${j.date} : le plan attribue l'attente au seul questionnaire`);
      for (const [l, t] of Object.entries(j.i18n ?? {})) assert.match(t.why, PROFIL[l as keyof typeof PROFIL], `${j.date}, ${l} : le plan attribue l'attente au seul questionnaire`);
      assert.ok(Object.keys(j.i18n ?? {}).length >= 4, `${j.date} : les autres langues manquent`);
    }
    for (const l of ["fr", "en", "de", "es", "pt"] as const) {
      const ui = APTITUDE_UI[l];
      assert.match(ui.lieAttente, PROFIL[l], `${l} : la carte d'attente ne nomme pas le profil`);
      assert.match(ui.lieAttente, CORRIGE[l], `${l} : la carte d'attente ne dit pas qu'une erreur se corrige dans le profil`);
      if (l !== "fr") assert.notEqual(ui.lieAttente, APTITUDE_UI.fr.lieAttente, `${l} : resté en français`);
      // Les deux pathologies qui imposent l'attente sont nommées avec le libellé du catalogue, comme dans `lieSante`.
      assert.equal(ui.lieAttente.split(/[:：]/)[0], ui.lieSante.split(/[:：]/)[0], `${l} : la carte d'attente ne nomme pas les mêmes pathologies que le formulaire`);
      // Chat des cours et repli de l'accueil : même règle.
      assert.match(APTITUDE_CHAT[l].split(":")[0], PROFIL[l], `${l} : le chat attribue l'attente au seul questionnaire`);
      assert.match(T[l]["dash.key.aptWhy"].split(".")[0], PROFIL[l], `${l} : l'accueil attribue l'attente au seul questionnaire`);
    }
    // Partir de l'ÉTAT PRODUIT, pas d'une liste de phrases connues (7e relecture du 23/12/2026) : le motif du bandeau, affiché
    // dans « Pourquoi ce plan » du calendrier et enregistré dans l'état du coach, disait encore « questionnaire d'aptitude : … ».
    const motifs = (ctx.readiness.reasonsAll ?? []).filter((r) => /médecin/.test(r.fr));
    assert.equal(motifs.length, 1, `${motifs.length} motif(s) d'avis attendu dans le bandeau : le test ne prouve rien`);
    assert.ok(ctx.readiness.reasons.includes(motifs[0].fr), "le motif d'avis attendu n'est pas dans les motifs affichés");
    for (const l of ["fr", "en", "de", "es", "pt"] as const) {
      assert.match(motifs[0][l].split(":")[0], PROFIL[l], `${l} : le motif du calendrier attribue l'attente au seul questionnaire`);
      // La première phrase de la carte rouge : plus de « Tu as signalé ».
      const premiere = APTITUDE_UI[l].attente.split(". ")[0];
      assert.match(premiere, PROFIL[l], `${l} : la carte d'attente commence par attribuer une réponse à la personne`);
      assert.doesNotMatch(APTITUDE_UI[l].attente, /Tu as signalé|You reported|Du hast etwas angegeben|Has señalado|Assinalaste/, `${l} : la carte d'attente dit encore « tu as signalé »`);
    }
    // Le dossier donné au modèle (analyse, séance, chat) : même règle, sinon l'IA répète « tu as coché… ».
    assert.match(ctx.text, /- Profil ou questionnaire d'aptitude : une situation déclarée demande l'avis d'un médecin/, "le dossier de l'IA attribue l'attente à une case cochée du questionnaire");
    assert.match(CADRE_FR.sansSeance, /\(profil ou questionnaire d'aptitude\)/, "le cadre de santé donné à l'IA cite le seul questionnaire");
    // Balayage de TOUT le code de `src` (commentaires retirés) : aucune phrase n'attribue l'attente au seul questionnaire,
    // dans aucune langue. Les pages qui DÉCRIVENT le questionnaire (méthode, mentions légales, aide) ne sont pas des messages d'attente.
    const SEUL = /(?<!ou )[Tt]on questionnaire d'aptitude (signale|demande)|["`(]questionnaire d'aptitude\)? ?: avis|\(questionnaire d'aptitude\)|situation cochée demande|Tu as signalé une situation|(?<!or )[Yy]our fitness questionnaire (flags|calls)|["`]fitness questionnaire: waiting|You reported something|(?<!oder )[Dd]ein Fitness-Fragebogen (nennt|verlangt)|["`]Fitness-Fragebogen: ärztliche|Du hast etwas angegeben|(?<!o )[Tt]u cuestionario de aptitud (señala|pide)|["`]cuestionario de aptitud: a la espera|Has señalado algo|(?<!ou )[Oo] teu questionário de aptidão (assinala|pede)|["`]questionário de aptidão: à espera|Assinalaste algo/;
    const tous: string[] = [];
    const visiter = (d: string) => { for (const e of readdirSync(d, { withFileTypes: true })) e.isDirectory() ? visiter(`${d}/${e.name}`) : /\.tsx?$/.test(e.name) && tous.push(`${d}/${e.name}`); };
    visiter("src");
    assert.ok(tous.length > 500, `${tous.length} fichiers balayés : le balayage ne couvre pas src`);
    const DECRIVENT = /^src\/app\/methode\//;   // la page publique « Comment Pacevo calcule » décrit le questionnaire : à compléter à part
    for (const p of tous.filter((x) => !DECRIVENT.test(x))) {
      const m = codeNu(p).match(SEUL);
      assert.equal(m, null, `${p} : « ${m?.[0]} » attribue encore l'attente au seul questionnaire`);
    }
  });

  await test("santé ILLISIBLE : toujours aucune séance, mais l'écran et le chat disent la panne, jamais une situation médicale (8e relecture du 23/12/2026)", () => {
    const ko = { data: null, error: { message: "panne" } }, prof = (c: string[]) => ({ data: { health_conditions: c }, error: null });
    const apt = (d: unknown) => ({ data: [{ data: d }], error: null });
    const rien = apt({ oui: [], date: ilYa(30), avisMedecin: null }), cochee = apt({ oui: ["palpitations"], date: ilYa(30), avisMedecin: null });
    const cas: [string, { data?: unknown; error?: unknown }, { data?: unknown; error?: unknown }, boolean, boolean][] = [
      ["tout lu, rien à signaler", rien, prof([]), false, false],
      ["tout lu, hypertension au profil", rien, prof(["hypertension"]), true, false],
      ["profil en panne, « aucune » au questionnaire", rien, ko, true, true],
      ["questionnaire en panne, profil sans pathologie", ko, prof([]), true, true],
      ["questionnaire en panne, hypertension au profil (son avis a pu être donné)", ko, prof(["hypertension"]), true, true],
      ["tout en panne", ko, ko, true, true],
      ["profil en panne, situation cochée au questionnaire : vraie attente", cochee, ko, true, false],
    ];
    for (const [nom, a, p, bloque, illisible] of cas) {
      assert.equal(avisMedicalEnAttenteDe(a, p), bloque, `${nom} : la décision « aucune séance » a changé`);
      assert.equal(santeIllisibleDe(a, p), illisible, `${nom} : panne et attente médicale confondues`);
    }
    // Le chat : la panne se traite AVANT la réponse médicale, sans appeler le modèle ; la langue ne dépend pas du profil illisible.
    const chat = codeNu("src/app/api/ai/cours/route.ts");
    const iPanne = chat.indexOf("if (santeIllisibleDe(aptRes, langRes)) {"), iAvis = chat.indexOf("reply: APTITUDE_CHAT[");
    assert.ok(iPanne > 0 && iAvis > iPanne, "une panne de lecture reçoit la réponse médicale");
    assert.match(chat, /const langue = [^\n]*preferred_language \?\? \(await cookies\(\)\)\.get\("pacevo_lang"\)\?\.value \?\? "fr";\s*if \(santeIllisibleDe/, "la langue du chat dépend du seul profil : en panne, tout le monde lit du français");
    assert.match(chat.slice(iPanne, iAvis), /return NextResponse\.json\(\{ reply: SANTE_ILLISIBLE_CHAT\[normLang\(langue\)\] \}\);/, "la réponse de panne a changé");
    assert.match(chat.slice(iAvis), /^reply: APTITUDE_CHAT\[normLang\(langue\)\] \}/, "profil en panne et situation cochée : le message médical est en français pour tous");
    // L'accueil : la même lecture que la décision, et la carte de panne à la place de la carte médicale.
    assert.match(codeNu("src/app/dashboard/page.tsx"), /santeIllisible=\{santeIllisibleDe\(\{ data: lignesApt, error: eApt \}, profileRes\)\}/, "l'accueil ne transmet plus la panne");
    const bento = codeNu("src/components/dashboard/BentoDashboard.tsx");
    assert.match(bento, /const sessionAttente: KeySession = santeIllisible \? \{\s*title: t\("dash\.key\.illTitle"\)[^}]*subtitle: t\("dash\.key\.illSub"\),\s*tags: \[\], why: t\("dash\.key\.illWhy"\),\s*\} : \{/, "la carte de l'accueil n'affiche plus la panne");
    const MEDICAL = /médecin|doctor|Arzt|ärztlich|médico|questionn|Fragebogen|cuestionario|situation|flags/i;
    const REESSAIE = { fr: /Réessaie|Recharge/, en: /Try again|Reload/, de: /noch einmal|neu\./, es: /Inténtalo|Recarga/, pt: /Tenta|Recarrega/ } as const;
    for (const l of ["fr", "en", "de", "es", "pt"] as const) {
      const accueil = ["illTitle", "illSub", "illWhy"].map((k) => T[l][`dash.key.${k}`]);
      for (const x of accueil) assert.ok(x?.length > 5, `${l} : un texte de panne manque à l'accueil`);
      for (const x of [SANTE_ILLISIBLE_CHAT[l], accueil.join(" ")]) {
        assert.doesNotMatch(x, MEDICAL, `${l} : la panne annonce une situation médicale`);
        assert.match(x, REESSAIE[l], `${l} : la panne ne dit pas de réessayer`);
        if (l !== "fr") assert.doesNotMatch(x, /Tes informations|séance/, `${l} : resté en français`);
      }
    }
  });

  console.log(`\n${passed} test(s) passé(s), ${fails.length} échec(s)`);
  if (fails.length) { for (const f of fails) console.log("  ✗ " + f); process.exit(1); }
}
main().catch((e) => { console.error(e); process.exit(1); });
