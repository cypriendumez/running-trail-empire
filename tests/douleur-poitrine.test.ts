/**
 * UNE DOULEUR DANS LA POITRINE N'EST PAS UNE DOULEUR MUSCULAIRE (audit santé du 30/11/2026, B1 et I3).
 *
 *  Défaut constaté : dans Santé › Douleurs, la zone « Poitrine » se déclarait comme un mollet —
 *  « ton plan réduit l'intensité », footings maintenus, rien d'enregistré sous 4/10, aucune consigne
 *  d'arrêt ni de numéro d'urgence. Le questionnaire d'aptitude, lui, arrête la course sur ce signal.
 *
 *  Exercé ici sur le VRAI chemin : `declarerDouleur` (ce qu'appelle /api/health/declarer) écrit dans
 *  une base en mémoire, puis ces lignes nourrissent le vrai moteur (buildAthleteContext +
 *  buildWeekPlan) : à 1/10 dans la poitrine, plus AUCUNE course sur 7 jours de départ, jusqu'à l'avis
 *  déclaré d'un médecin. Contre-épreuves : un genou à 5/10 garde la course ; un genou à 2/10 n'écrit rien.
 *  Puis : la consigne d'urgence est UNE source (questionnaire, attente, encadré poitrine), et la fiche
 *  VFC ne dit plus « bon jour pour la séance de qualité » à qui le plan l'interdit.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { declarerDouleur } from "../src/lib/health/douleurDeclaree";
import { estDouleurPoitrine, SEUIL_DOULEUR_DECLAREE } from "../src/lib/health/seuilDouleur";
import { aptitudeApresDouleurPoitrine } from "../src/lib/health/douleurPoitrine";
import { lireAptitude, avisAttendu } from "../src/lib/health/aptitude";
import { APTITUDE_UI, URGENCE, NUMEROS_URGENCE, APTITUDE_CHAT } from "../src/lib/health/aptitudeI18n";
import { qualiteAEviterDe } from "../src/lib/health/testVmaAEviter";
import { ficheIndicateur, type DonneesFiche } from "../src/lib/indicateurs/fiches";
import { buildAthleteContext } from "../src/lib/ai/coachContext";
import { buildWeekPlan } from "../src/lib/ai/autoPlan";
import { aujourdhui, FUSEAU_DEFAUT } from "../src/lib/time/fuseau";

let passed = 0; const fails: string[] = [];
async function test(nom: string, fn: () => void | Promise<void>) {
  try { await fn(); passed++; console.log("  ✓ " + nom); }
  catch (e) { fails.push(`${nom} — ${(e as Error).message}`); console.log("  ✗ " + nom + "\n      " + (e as Error).message); }
}
const codeOf = (p: string) => readFileSync(p, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").split("\n").map((l) => l.replace(/(^|[^:])\/\/.*$/, "$1")).join("\n");

const AUJ = aujourdhui(FUSEAU_DEFAUT);
const ilYa = (n: number) => { const d = new Date(`${AUJ}T12:00:00Z`); d.setUTCDate(d.getUTCDate() - n); return d.toISOString().slice(0, 10); };
const LANGUES = ["fr", "en", "de", "es", "pt"] as const;

// ── Base en mémoire, ÉCRIVABLE (la déclaration) ──
type L = Record<string, unknown>;
function memoire(notifications: L[], panne?: (action: string) => boolean) {
  let seq = 0;
  const from = (table: string) => {
    const lignesDe = table === "notifications" ? notifications : [];
    const filtres: [string, unknown][] = []; const bornes: [string, unknown][] = [];
    let action = "select"; let charge: L | null = null; let plafond: number | null = null;
    const q: Record<string, unknown> = {};
    for (const m of ["select", "order", "not", "in", "neq", "is"]) q[m] = () => q;
    q.eq = (c: string, v: unknown) => { filtres.push([c, v]); return q; };
    q.gte = (c: string, v: unknown) => { bornes.push([c, v]); return q; };
    q.limit = (n: number) => { plafond = n; return q; };
    q.insert = (v: L) => { action = "insert"; charge = v; return q; };
    q.update = (v: L) => { action = "update"; charge = v; return q; };
    for (const m of ["upsert", "delete"]) q[m] = () => { throw new Error(`écriture inattendue (${table}.${m})`); };
    const choisies = () => lignesDe.filter((l) => filtres.every(([c, v]) => l[c] === v) && bornes.every(([c, v]) => String(l[c] ?? "") >= String(v)));
    const executer = () => {
      if (panne?.(action)) return { data: null, error: { code: "PGRST000", message: "panne simulée" } };
      if (table === "error_logs") return { data: null, error: null };
      if (action === "insert") { lignesDe.push({ ...(charge as L), id: `n${++seq}`, created_at: `${AUJ}T08:00:00Z` }); return { data: null, error: null }; }
      if (action === "update") { for (const l of choisies()) Object.assign(l, charge); return { data: null, error: null }; }
      const r = choisies();
      return { data: plafond == null ? r : r.slice(0, plafond), error: null };
    };
    q.then = (ok: (v: unknown) => unknown, ko: (e: unknown) => unknown) => Promise.resolve(executer()).then(ok, ko);
    return q;
  };
  return { from } as never;
}

// ── Faux client en lecture du moteur (le même que tests/sante-lot3) ──
function fauxClient(tables: Record<string, unknown[]>) {
  const requete = (table: string, toutes: unknown[]) => {
    const filtres: [string, unknown][] = []; const bornes: [string, string, unknown][] = [];
    let tri: { col: string; asc: boolean } | null = null; let plafond: number | null = null;
    const borne = (l: L) => bornes.every(([c, o, v]) => { if (!(c in l) || l[c] == null) return !(c in l); const a = l[c] as string, b = v as string; return o === "gte" ? a >= b : o === "lte" ? a <= b : o === "lt" ? a < b : a > b; });
    const lignes = () => { let r = (toutes as L[]).filter((l) => filtres.every(([c, v]) => !(c in l) || l[c] === v) && borne(l)); if (tri) { const { col, asc } = tri; r = [...r].sort((x, y) => (x[col] === y[col] ? 0 : ((x[col] as never) > (y[col] as never) ? 1 : -1) * (asc ? 1 : -1))); } if (plafond != null) r = r.slice(0, plafond); return r; };
    const q: Record<string, unknown> = {};
    for (const m of ["select", "not", "in", "or", "neq", "is", "ilike"]) q[m] = () => q;
    for (const o of ["gte", "lte", "lt", "gt"]) q[o] = (c: string, v: unknown) => { bornes.push([c, o, v]); return q; };
    for (const m of ["insert", "update", "upsert", "delete"]) q[m] = () => { throw new Error(`écriture interdite (${table}.${m})`); };
    q.order = (c: string, o?: { ascending?: boolean }) => { if (!tri) tri = { col: c, asc: o?.ascending !== false }; return q; };
    q.limit = (n: number) => { plafond = n; return q; };
    q.eq = (c: string, v: unknown) => { filtres.push([c, v]); return q; };
    q.single = () => { const l = lignes(); return Promise.resolve({ data: l[0] ?? null, error: l[0] ? null : { code: "PGRST116" } }); };
    q.maybeSingle = () => Promise.resolve({ data: lignes()[0] ?? null, error: null });
    q.then = (ok: (v: unknown) => unknown, ko: (e: unknown) => unknown) => Promise.resolve({ data: lignes(), error: null }).then(ok, ko);
    return q;
  };
  return { from: (t: string) => requete(t, tables[t] ?? []) } as never;
}
const PROFIL = { id: "u", preferred_language: "fr", full_name: "Test", age: 25, gender: "male", weight_kg: 70, days_per_week: 5, available_days: [0, 1, 2, 3, 4, 5, 6], health_conditions: [], injury_zones: [], health_declared: true };
const BASE = [{ user_id: "u", vma_kmh: 18, max_hr: 200, resting_hr: 45, tested_at: ilYa(20) }];
const SEANCES = Array.from({ length: 24 }, (_, i) => ({ id: `w${i}`, user_id: "u", date: ilYa(i * 2 + 1), type: "easy", sport: "run", distance_km: 12, duration_seconds: 3600, elevation_gain_m: 40, avg_hr: 145, max_hr: 165, tss: 60, hr_zone_seconds: [600, 3000, 0, 0, 0] }));
const contexte = (notifs: unknown[]) => buildAthleteContext(fauxClient({ profiles: [PROFIL], performance_baselines: BASE, workouts: SEANCES, notifications: notifs }), "u");
const SANS_COURSE = new Set(["Repos", "Renfo", "Mobilité"]);
const departs = () => Array.from({ length: 7 }, (_, k) => { const d = new Date(`${AUJ}T08:00:00`); d.setDate(d.getDate() + k); return d; });
const decl = (zoneKey: string, zone: string, painLevel: number) => ({ userId: "u", zone, zoneKey, painLevel, today: AUJ });
const aptitudeDe = (notifs: L[]) => notifs.filter((n) => n.type === "aptitude");

async function main() {
  console.log("\nLA ZONE");
  await test("seule la poitrine vue de face est la poitrine (le « haut du dos » reste une douleur musculaire)", () => {
    assert.equal(estDouleurPoitrine("face:chest"), true);
    for (const z of ["dos:chest", "face:kneeL", "face:abs", "", null, undefined]) assert.equal(estDouleurPoitrine(z), false, `${String(z)} traité comme la poitrine`);
  });

  console.log("\nLA DÉCLARATION (ce qu'appelle /api/health/declarer)");
  await test("poitrine à 1/10 : enregistrée ET reportée au questionnaire d'aptitude, avis d'un médecin attendu", async () => {
    assert.ok(1 < SEUIL_DOULEUR_DECLAREE, "précondition : 1/10 doit être sous le seuil des douleurs musculaires");
    const notifs: L[] = [];
    assert.equal(await declarerDouleur(memoire(notifs), decl("face:chest", "Poitrine", 1), memoire([])), "ok");
    const douleur = notifs.filter((n) => n.type === "pain_report");
    assert.equal(douleur.length, 1, "la douleur dans la poitrine sous 4/10 n'est pas enregistrée");
    assert.equal((douleur[0].data as L).level, 1);
    const apt = aptitudeDe(notifs);
    assert.equal(apt.length, 1, "le questionnaire d'aptitude n'a pas reçu la douleur dans la poitrine");
    const lu = lireAptitude(apt[0].data);
    assert.deepEqual(lu?.oui, ["poitrine"]);
    assert.equal(avisAttendu(lu), true, "aucun avis de médecin attendu : la course resterait au plan");
    // Une seconde déclaration le même jour ne crée aucun doublon.
    assert.equal(await declarerDouleur(memoire(notifs), decl("face:chest", "Poitrine", 6), memoire([])), "ok");
    assert.equal(aptitudeDe(notifs).length, 1, "doublon de questionnaire");
    assert.equal(notifs.filter((n) => n.type === "pain_report").length, 1, "doublon de douleur");
  });

  await test("un feu vert d'avant ne couvre pas une douleur nouvelle : l'avis est remis à zéro, les autres réponses gardées", async () => {
    const notifs: L[] = [{ id: "a1", user_id: "u", type: "aptitude", created_at: `${ilYa(40)}T08:00:00Z`, data: { oui: ["palpitations"], date: ilYa(40), avisMedecin: ilYa(30) } }];
    assert.equal(avisAttendu(lireAptitude(notifs[0].data)), false, "précondition : le feu vert du médecin est lu");
    assert.equal(await declarerDouleur(memoire(notifs), decl("face:chest", "Poitrine", 2), memoire([])), "ok");
    assert.equal(aptitudeDe(notifs).length, 1, "une seconde ligne d'aptitude au lieu de la mise à jour");
    const lu = lireAptitude(aptitudeDe(notifs)[0].data)!;
    assert.deepEqual([...lu.oui].sort(), ["palpitations", "poitrine"]);
    assert.equal(lu.date, ilYa(40), "la date du questionnaire (renouvellement annuel) est réécrite");
    assert.equal(lu.avisMedecin, null, "l'ancien feu vert couvre la nouvelle douleur dans la poitrine");
    assert.deepEqual(aptitudeApresDouleurPoitrine(null, AUJ), { oui: ["poitrine"], date: AUJ, avisMedecin: null });
  });

  await test("contre-épreuves : un genou à 2/10 n'écrit rien ; à 5/10, il est enregistré SANS toucher au questionnaire", async () => {
    const notifs: L[] = [];
    assert.equal(await declarerDouleur(memoire(notifs), decl("face:kneeL", "Genou gauche", 2), memoire([])), "seuil");
    assert.equal(notifs.length, 0, "une gêne légère au genou est enregistrée");
    assert.equal(await declarerDouleur(memoire(notifs), decl("face:kneeL", "Genou gauche", 5), memoire([])), "ok");
    assert.equal(notifs.filter((n) => n.type === "pain_report").length, 1);
    assert.equal(aptitudeDe(notifs).length, 0, "une douleur au genou coupe la course comme la poitrine");
    // Le haut du dos non plus n'est pas la poitrine.
    assert.equal(await declarerDouleur(memoire([]), decl("dos:chest", "Haut du dos", 2), memoire([])), "seuil");
  });

  await test("un questionnaire illisible ou une écriture en panne : « echec », jamais un faux succès", async () => {
    assert.equal(await declarerDouleur(memoire([], (a) => a === "select"), decl("face:chest", "Poitrine", 3), memoire([])), "echec");
    const notifs: L[] = [];
    // La douleur s'écrit, le questionnaire non : l'écran doit dire « non enregistrée ».
    let inserts = 0;
    assert.equal(await declarerDouleur(memoire(notifs, (a) => a === "insert" && ++inserts > 1), decl("face:chest", "Poitrine", 3), memoire([])), "echec");
  });

  console.log("\nLE PLAN RÉEL");
  await test("après une douleur dans la poitrine à 1/10 : AUCUNE course sur 7 jours de départ, et chaque plan dit de voir un médecin", async () => {
    const notifs: L[] = [];
    assert.equal(await declarerDouleur(memoire(notifs), decl("face:chest", "Poitrine", 1), memoire([])), "ok");
    const ctx = await contexte(notifs);
    assert.equal(ctx.aptitude?.attente, true, "le coach ne voit pas l'avis médical attendu");
    for (const d of departs()) {
      const plan = buildWeekPlan(ctx, d);
      for (const j of plan) assert.ok(SANS_COURSE.has(j.type), `course au plan le ${j.date} : ${j.type} « ${j.title} »`);
      assert.ok(plan.some((j) => /médecin/.test(j.why)), "aucun jour ne dit pourquoi : voir un médecin");
    }
  });

  await test("contre-épreuve : un genou à 5/10 garde de la course au plan ; l'accord déclaré d'un médecin la rend", async () => {
    const genou: L[] = [];
    await declarerDouleur(memoire(genou), decl("face:kneeL", "Genou gauche", 5), memoire([]));
    const ctxGenou = await contexte(genou);
    assert.ok(departs().some((d) => buildWeekPlan(ctxGenou, d).some((j) => !SANS_COURSE.has(j.type))), "plus aucune course pour un genou : la contre-épreuve ne prouve rien");
    const poitrine: L[] = [];
    await declarerDouleur(memoire(poitrine), decl("face:chest", "Poitrine", 1), memoire([]));
    const apt = aptitudeDe(poitrine)[0];
    apt.data = { ...(apt.data as L), avisMedecin: AUJ };
    const ctxAvis = await contexte(poitrine);
    assert.equal(ctxAvis.aptitude?.attente, false);
    assert.ok(departs().some((d) => buildWeekPlan(ctxAvis, d).some((j) => !SANS_COURSE.has(j.type))), "l'accord du médecin ne rend pas la course");
  });

  console.log("\nLES TEXTES : une consigne d'urgence, cinq langues, aucun diagnostic");
  await test("la même phrase d'urgence partout (questionnaire, attente, chat, poitrine), 112 dans chaque langue, 15 en français", () => {
    for (const l of LANGUES) {
      const t = APTITUDE_UI[l];
      assert.equal(t.urgence, URGENCE[l], `l'urgence du questionnaire diverge en ${l}`);
      for (const [nom, txt] of [["attente", t.attente], ["poitrine", t.poitrine], ["chat", APTITUDE_CHAT[l]]] as const) {
        assert.ok(txt.includes(URGENCE[l]), `${nom} n'a pas la consigne d'urgence commune en ${l}`);
      }
      assert.match(URGENCE[l], /112/);
      assert.match(URGENCE[l], /palpit|Herzrasen/i, `palpitations absentes de l'urgence en ${l}`);
      assert.ok(NUMEROS_URGENCE[l].includes("112"));
      for (const k of ["poitrineTitre", "poitrine", "poitrineBouton", "okPoitrine", "appeler"] as const) assert.ok(t[k].trim().length > 0, `${k} vide en ${l}`);
      assert.match(t.poitrine, /médecin|doctor|Arzt|médico/, `la poitrine n'oriente pas vers un médecin en ${l}`);
      // Zéro diagnostic : aucune maladie nommée.
      assert.doesNotMatch(t.poitrine + t.okPoitrine + URGENCE[l], /infarctus|angine|crise cardiaque|heart attack|angina|Herzinfarkt|infarto|ataque/i, `une maladie est nommée en ${l}`);
    }
    assert.match(URGENCE.fr, /le 15 ou le 112/);
    assert.deepEqual([...NUMEROS_URGENCE.fr], ["15", "112"]);
    // La langue pt sert aussi le Brésil : le SAMU y est le 192 (06/12/2026).
    assert.deepEqual([...NUMEROS_URGENCE.pt], ["112", "192"], "pt : le bouton d'appel du 192 brésilien a disparu");
    assert.match(URGENCE.pt, /192/, "pt : l'alerte poitrine ne donne plus le 192 brésilien");
  });

  await test("l'écran Santé : encadré d'urgence dès la zone choisie, bouton actif sous 4/10 pour la seule poitrine, message dédié", () => {
    const hc = codeOf("src/components/health/HealthCenter.tsx");
    assert.match(hc, /const poitrine = estDouleurPoitrine\(selectedSlot \? `\$\{view\}:\$\{selectedSlot\}` : null\);/, "l'écran ne reconnaît pas la poitrine");
    assert.match(hc, /\{poitrine && \(\s*<div role="alert"[\s\S]{0,400}\{tApt\.poitrine\}/, "pas d'encadré d'urgence pour la poitrine");
    assert.match(hc, /href=\{`tel:\$\{n\}`\}/, "les numéros d'urgence ne sont pas appelables");
    assert.match(hc, /disabled=\{declEnCours \|\| \(painLevel < SEUIL_DOULEUR_DECLAREE && !poitrine\)\}/, "la poitrine sous 4/10 ne se déclare pas");
    assert.match(hc, /if \(j\.poitrine === true\) toast\.success\(tApt\.okPoitrine/, "la poitrine reçoit encore « ton plan réduit l'intensité »");
    assert.match(hc, /<p className="mt-1 font-medium">\{tApt\.urgence\}<\/p>/, "l'encadré d'alerte ne cite toujours que des signaux musculaires");
    assert.match(codeOf("src/app/api/health/declarer/route.ts"), /return NextResponse\.json\(\{ ok: true, poitrine: estDouleurPoitrine\(zoneKey\) \}\);/, "la route ne dit pas à l'écran que c'était la poitrine");
  });

  console.log("\nLA FICHE VFC ET LE CADRE DE SANTÉ (audit I3)");
  const J = "2026-11-30";
  const jourJ = (n: number) => { const d = new Date(`${J}T12:00:00Z`); d.setUTCDate(d.getUTCDate() - n); return d.toISOString().slice(0, 10); };
  const vfcHaute = (qualiteExclue: boolean): DonneesFiche => ({
    lang: "fr", aujourdhui: J, maintenant: Date.parse(`${J}T12:00:00Z`), seances: [], historique: [],
    vfc: Array.from({ length: 30 }, (_, i) => ({ date: jourJ(i), hrv_ms: i === 0 ? 95 : 80 + (i % 5), physiological_state: "optimal" as const })),
    sommeil: [], charge: [], vma: { vma: 0, source: null }, objectif: null, plan: null, fcRepos: null, qualiteExclue,
  });
  await test("VFC au-dessus de la base : « bon jour pour la qualité » seulement si le plan en a une", () => {
    for (const l of LANGUES) {
      const libre = ficheIndicateur("vfc", { ...vfcHaute(false), lang: l });
      assert.equal(libre.statut?.ton, "excellent", `précondition : VFC au-dessus de la base (${l})`);
      const cadre = ficheIndicateur("vfc", { ...vfcHaute(true), lang: l });
      const texte = JSON.stringify([cadre.verdict, cadre.conseils]);
      assert.doesNotMatch(texte, /qualité|quality|Qualität|calidad|qualidade/i, `la fiche pousse à la qualité un coureur à qui le plan l'interdit (${l})`);
      // Contre-épreuve : sans cadre, la phrase existe (sinon le test ne prouve rien).
      assert.match(JSON.stringify([libre.verdict, libre.conseils]), /qualité|quality|Qualität|calidad|qualidade/i, `contre-épreuve vide (${l})`);
    }
  });

  await test("la règle : avis médical attendu (douleur dans la poitrine), plan sans qualité, ou lecture en panne → pas de qualité suggérée", () => {
    const apt = (data: unknown) => ({ data: [{ data }], error: null });
    const etat = (qBudget: number) => ({ data: { data: { qBudget } }, error: null });
    const profil = { data: { health_conditions: [] }, error: null };
    assert.equal(qualiteAEviterDe(apt(aptitudeApresDouleurPoitrine(null, J)), etat(2), profil), true, "douleur dans la poitrine en attente d'avis");
    assert.equal(qualiteAEviterDe(apt({ oui: [], date: J, avisMedecin: null }), etat(0), profil), true, "plan sans qualité");
    assert.equal(qualiteAEviterDe(apt({ oui: [], date: J, avisMedecin: null }), { data: null, error: { code: "x" } }, profil), true, "panne");
    assert.equal(qualiteAEviterDe(apt({ oui: [], date: J, avisMedecin: null }), etat(2), profil), false, "contre-épreuve : un coureur libre se voit tout interdire");
    assert.match(codeOf("src/lib/indicateurs/donnees.ts"), /const qualiteExclue = qualiteAEviterDe\(\.\.\.lectSante, \{ jour: aujourdhui \}\);/, "la fiche ne lit pas la règle");
  });

  // ── RÉSUMÉ ──
  console.log(`\n${passed} réussis, ${fails.length} en échec`);
  if (fails.length) { for (const f of fails) console.log("  ✗ " + f); process.exit(1); }
}
main().catch((e) => { console.error(e); process.exit(1); });
