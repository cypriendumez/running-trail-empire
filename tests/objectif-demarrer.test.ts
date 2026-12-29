/**
 * « DÉMARRER » NE VIDE PLUS LE CALENDRIER (relectures du 16/12/2026).
 *
 * `setRaceObjective` (POST /api/objective, bouton « Démarrer » de la page Plans) effaçait les
 * séances `coach-auto` à venir (date >= aujourd'hui) AVANT de savoir si le plan serait
 * reconstruit. Trois conséquences, que ces tests figent en FAISANT TOURNER la fonction sur un
 * faux client Supabase (pas un grep du source) :
 *  1. identifiants de montre illisibles → aucune reconstruction, calendrier VIDE, rien au journal ;
 *  2. `autoCoachForUser` qui renonce (« profil illisible, plan laissé en place ») → calendrier VIDE ;
 *  3. séance déjà courue aujourd'hui → la prescription du jour effacée, alors que
 *     `autoCoachForUser` gèle le jour 0.
 * Et le défaut d'origine du commit : sans montre, le plan se reconstruit quand même.
 *
 *   npx tsx tests/objectif-demarrer.test.ts
 */
import assert from "node:assert/strict";
import { setRaceObjective } from "../src/lib/coach/objective";
import { autoCoachForUser, type AutoResult } from "../src/lib/ai/autoCoach";
import { aujourdhui, FUSEAU_DEFAUT } from "../src/lib/time/fuseau";

let passed = 0; const fails: string[] = [];
async function test(nom: string, fn: () => Promise<void>) {
  try { await fn(); passed++; console.log("  ✓ " + nom); }
  catch (e) { fails.push(`${nom} — ${(e as Error).message}`); console.log("  ✗ " + nom + "\n      " + (e as Error).message); }
}

type Ligne = Record<string, unknown>;
type Erreur = { code: string; message: string };
/** Une panne à servir : table, opération, colonnes lues → erreur, ou rien. */
type Panne = (table: string, op: string, colonnes: string, valeurs?: Ligne | Ligne[] | null) => Erreur | null;

/**
 * Un faux client Supabase EN MÉMOIRE : `select`, `insert`, `update`, `delete`, avec `eq`, `gte`,
 * `in`, `limit` réellement appliqués, et les chemins JSON `data->>date` lus comme PostgREST.
 * Une colonne absente d'une ligne est ignorée par `eq` (comme le faux client de
 * tests/plan-gratuit.test.ts) ; sur un chemin JSON, elle vaut NULL et ne passe aucun filtre.
 */
function fauxClient(tables: Record<string, Ligne[]>, panne: Panne = () => null) {
  let seq = 1000;
  const lire = (l: Ligne, c: string): unknown => {
    const m = /^(\w+)->>(\w+)$/.exec(c);
    if (m) { const o = l[m[1]] as Ligne | null | undefined; return o == null || o[m[2]] == null ? null : String(o[m[2]]); }
    return l[c];
  };
  const requete = (table: string) => {
    const t = (tables[table] ??= []);
    let op = "select"; let colonnes = "*"; let valeurs: Ligne | Ligne[] | null = null; let borne: number | null = null;
    const filtres: ((l: Ligne) => boolean)[] = [];
    const q: Record<string, unknown> = {};
    for (const m of ["order", "not", "or", "neq", "is", "ilike", "lte", "lt", "gt", "contains", "range", "filter"]) q[m] = () => q;
    q.eq = (c: string, v: unknown) => { filtres.push((l) => (c.includes("->>") ? lire(l, c) === v : !(c in l) || l[c] === v)); return q; };
    q.gte = (c: string, v: unknown) => { filtres.push((l) => { const x = lire(l, c); return c.includes("->>") ? x != null && String(x) >= String(v) : x == null || String(x) >= String(v); }); return q; };
    q.in = (c: string, vs: unknown[]) => { filtres.push((l) => vs.includes(l[c])); return q; };
    q.limit = (n: number) => { borne = n; return q; };
    q.select = (c = "*") => { if (op === "select") colonnes = String(c); return q; };
    q.insert = (v: Ligne | Ligne[]) => { op = "insert"; valeurs = v; return q; };
    q.update = (v: Ligne) => { op = "update"; valeurs = v; return q; };
    q.delete = () => { op = "delete"; return q; };
    const executer = (): { data: unknown; error: Erreur | null } => {
      const err = panne(table, op, colonnes, valeurs);
      if (err) return { data: null, error: err };
      const vises = t.filter((l) => filtres.every((f) => f(l)));
      if (op === "insert") {
        for (const v of Array.isArray(valeurs) ? valeurs : [valeurs!]) t.push({ id: `id-${seq++}`, created_at: new Date().toISOString(), ...v });
        return { data: null, error: null };
      }
      if (op === "update") { for (const l of vises) Object.assign(l, valeurs); return { data: null, error: null }; }
      if (op === "delete") { for (const l of vises) t.splice(t.indexOf(l), 1); return { data: null, error: null }; }
      const cols = colonnes.trim() === "*" ? null : colonnes.split(",").map((x) => x.trim()).filter(Boolean);
      const rendu = vises.slice(0, borne ?? undefined)
        .map((l) => (cols ? Object.fromEntries(cols.filter((c) => c in l).map((c) => [c, l[c]])) : { ...l }));
      return { data: rendu, error: null };
    };
    q.maybeSingle = () => { const r = executer(); return Promise.resolve(r.error ? r : { data: (r.data as Ligne[])[0] ?? null, error: null }); };
    q.single = q.maybeSingle;
    q.then = (ok: (v: unknown) => unknown, ko: (e: unknown) => unknown) => Promise.resolve(executer()).then(ok, ko);
    return q;
  };
  return { from: (t: string) => requete(t) } as never;
}

const AUJ = aujourdhui(FUSEAU_DEFAUT);
const decale = (n: number) => { const d = new Date(`${AUJ}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const U = "u-1";
const seance = (date: string, title: string): Ligne => ({
  id: `s-${date}`, user_id: U, type: "coach_session", title, body: title, read: true,
  data: { from: "coach-auto", date, sessionType: "Endurance", subtitle: title, why: "", tags: [], confirmed: true },
});
/** Le plan en place AVANT « Démarrer » : hier (passé), aujourd'hui, demain, après-demain. */
const planEnPlace = () => [seance(decale(-1), "Hier"), seance(AUJ, "Seuil du jour"), seance(decale(1), "Ancien footing"), seance(decale(2), "Ancien seuil")];
const titresAVenir = (tables: Record<string, Ligne[]>) => (tables.notifications ?? [])
  .filter((l) => l.type === "coach_session" && String((l.data as Ligne).date) >= AUJ)
  .map((l) => `${(l.data as Ligne).date} ${l.title}`).sort();
const journal = (tables: Record<string, Ligne[]>) => (tables.error_logs ?? []).filter((l) => l.source === "objectif");
const OBJECTIF = { race: "Semi de Lille", distanceKm: 21.1, raceDate: decale(70), targetSeconds: 5400, officielle: true };
const succes = async (): Promise<AutoResult> => ({ processed: true, days: 7 });

async function main() {
  console.log("\n« DÉMARRER » (setRaceObjective) SUR UN FAUX CLIENT");

  await test("sans montre, le plan se reconstruit quand même : autoCoachForUser appelé, identifiants à null", async () => {
    const appels: { athleteId?: string | null; apiKey?: string | null }[] = [];
    const tables: Record<string, Ligne[]> = { profiles: [{ id: U, intervals_athlete_id: null, intervals_api_key: null }], notifications: planEnPlace() };
    const pose = await setRaceObjective(fauxClient(tables), U, OBJECTIF, { autoCoach: async (_a, o) => { appels.push(o); return succes(); } });
    assert.equal(pose.planReconstruit, true, "un plan reconstruit n'est pas annoncé comme tel");
    assert.equal(appels.length, 1, "le plan n'est pas reconstruit pour un coureur sans montre");
    assert.equal(appels[0].athleteId, null); assert.equal(appels[0].apiKey, null);
    assert.ok(tables.notifications.some((l) => l.type === "race_objective"), "l'objectif n'est pas écrit");
    // Contre-épreuve : une montre reliée (OAuth) passe bien ses identifiants.
    const avec: typeof appels = [];
    const t2: Record<string, Ligne[]> = { profiles: [{ id: U, intervals_athlete_id: "i42", intervals_api_key: "oauth:jeton" }], notifications: [] };
    await setRaceObjective(fauxClient(t2), U, OBJECTIF, { autoCoach: async (_a, o) => { avec.push(o); return succes(); } });
    assert.deepEqual([avec[0]?.athleteId, avec[0]?.apiKey], ["i42", "oauth:jeton"], "une montre reliée ne reçoit plus le nouveau plan");
  });

  await test("identifiants illisibles : séances précédentes INTACTES, aucune reconstruction, une ligne error_logs", async () => {
    const tables: Record<string, Ligne[]> = { profiles: [{ id: U }], notifications: planEnPlace() };
    const avant = titresAVenir(tables);
    let appele = false;
    const panne: Panne = (t, op, c) => (t === "profiles" && op === "select" && c.includes("intervals_api_key") ? { code: "57014", message: "statement timeout" } : null);
    const pose = await setRaceObjective(fauxClient(tables, panne), U, OBJECTIF, { autoCoach: async () => { appele = true; return succes(); } });
    assert.equal(pose.planReconstruit, false, "l'écran annoncerait un plan reconstruit");
    assert.equal(appele, false, "un plan « sans montre » est bâti alors qu'on ignore si une montre est reliée");
    assert.deepEqual(titresAVenir(tables), avant, "le calendrier est vidé alors que le plan ne sera pas reconstruit");
    const j = journal(tables);
    assert.equal(j.length, 1, "l'échec n'atteint pas error_logs");
    assert.match(String(j[0].message), /Identifiants de montre illisibles.*57014/);
    assert.equal(j[0].user_id, U);
  });

  await test("autoCoachForUser (le vrai) renonce, profil illisible : plan en place intact, échec journalisé", async () => {
    const tables: Record<string, Ligne[]> = { profiles: [{ id: U }], notifications: planEnPlace() };
    const avant = titresAVenir(tables);
    const panne: Panne = (t, op, c) => (t === "profiles" && op === "select" && c.includes("subscription_tier") ? { code: "PGRST000", message: "panne" } : null);
    const pose = await setRaceObjective(fauxClient(tables, panne), U, OBJECTIF, { autoCoach: autoCoachForUser });
    assert.equal(pose.planReconstruit, false, "le renoncement du coach s'afficherait comme un succès");
    assert.deepEqual(titresAVenir(tables), avant, "« plan laissé en place » laisse un calendrier vide");
    assert.ok(journal(tables).some((l) => /Plan non reconstruit après l'objectif : profil illisible/.test(String(l.message))), "le renoncement n'atteint pas error_logs sous la source « objectif »");
  });

  await test("autoCoachForUser qui LÈVE : l'objectif reste, l'exception atteint error_logs (plus de catch vide)", async () => {
    const tables: Record<string, Ligne[]> = { profiles: [{ id: U }], notifications: planEnPlace() };
    const data = await setRaceObjective(fauxClient(tables), U, OBJECTIF, { autoCoach: async () => { throw new Error("contexte en panne"); } });
    assert.equal(data.race, "Semi de Lille");
    assert.equal(data.planReconstruit, false, "une exception s'afficherait comme un plan reconstruit");
    assert.ok(journal(tables).some((l) => /Reconstruction du plan interrompue : contexte en panne/.test(String(l.message))), "l'exception est avalée en silence");
    // Le compte en consultation, lui, n'est pas un échec.
    const t2: Record<string, Ligne[]> = { profiles: [{ id: U }], notifications: [] };
    const expire = await setRaceObjective(fauxClient(t2), U, OBJECTIF, { autoCoach: async () => ({ processed: false, reason: "essai_expire" }) });
    assert.equal(expire.planReconstruit, null, "un compte en consultation se verrait promettre un nouvel essai cette nuit");
    assert.equal(journal(t2).length, 0, "un compte expiré remplit le journal à chaque objectif");
  });

  await test("séance déjà courue aujourd'hui : le vrai autoCoachForUser garde la prescription du jour et remplace la suite", async () => {
    const ilYa = (n: number) => decale(-n);
    const tables: Record<string, Ligne[]> = {
      // Gratuit, compte ancien : plan bâti sur l'objectif seul (aucun modèle, rien sur la montre).
      profiles: [{ id: U, created_at: "2026-01-01T00:00:00Z", subscription_tier: "free", email: null, preferred_language: "fr",
        health_conditions: [], full_name: "Test", age: 35, days_per_week: 5, available_days: [0, 1, 2, 3, 4, 5, 6], target_weekly_km: 40,
        injury_zones: [], health_declared: true, intervals_athlete_id: null, intervals_api_key: null }],
      performance_baselines: [{ user_id: U, vma_kmh: 15, tested_at: ilYa(20) }],
      workouts: [{ user_id: U, date: AUJ, type: "tempo", sport: "run", distance_km: 10, duration_seconds: 3000 },
        ...Array.from({ length: 12 }, (_, i) => ({ user_id: U, date: ilYa(i * 2 + 2), type: "easy", sport: "run", distance_km: 8, duration_seconds: 2700 }))],
      notifications: planEnPlace(),
    };
    await setRaceObjective(fauxClient(tables), U, OBJECTIF, { autoCoach: autoCoachForUser });
    const venir = titresAVenir(tables);
    assert.ok(venir.includes(`${AUJ} Seuil du jour`), `la prescription du jour, déjà courue, est effacée : ${venir.join(" | ")}`);
    assert.ok(!venir.some((l) => /Ancien/.test(l)), `le plan de l'ancien objectif n'est pas remplacé : ${venir.join(" | ")}`);
    assert.ok(venir.filter((l) => l > `${AUJ}~`).length >= 3, `le nouveau plan n'est pas écrit : ${venir.join(" | ")}`);
    assert.ok(tables.notifications.some((l) => l.type === "coach_session" && (l.data as Ligne).date === decale(-1)), "l'historique d'hier a disparu");
  });

  await test("séances du jour ILLISIBLES : le vrai autoCoachForUser garde le jour 0 gelé et journalise la panne", async () => {
    const ilYa = (n: number) => decale(-n);
    const tables: Record<string, Ligne[]> = {
      profiles: [{ id: U, created_at: "2026-01-01T00:00:00Z", subscription_tier: "free", email: null, preferred_language: "fr",
        health_conditions: [], full_name: "Test", age: 35, days_per_week: 5, available_days: [0, 1, 2, 3, 4, 5, 6], target_weekly_km: 40,
        injury_zones: [], health_declared: true, intervals_athlete_id: null, intervals_api_key: null }],
      performance_baselines: [{ user_id: U, vma_kmh: 15, tested_at: ilYa(20) }],
      // Rien d'enregistré aujourd'hui dans les données : seule la PANNE peut garder le jour 0.
      workouts: Array.from({ length: 12 }, (_, i) => ({ user_id: U, date: ilYa(i * 2 + 2), type: "easy", sport: "run", distance_km: 8, duration_seconds: 2700 })),
      notifications: planEnPlace(),
    };
    // La lecture « une séance aujourd'hui ? » (`select("id")` sur workouts) tombe en panne.
    const panne: Panne = (t, op, c) => (t === "workouts" && op === "select" && c.trim() === "id" ? { code: "57014", message: "statement timeout" } : null);
    await setRaceObjective(fauxClient(tables, panne), U, OBJECTIF, { autoCoach: autoCoachForUser });
    const venir = titresAVenir(tables);
    assert.ok(venir.includes(`${AUJ} Seuil du jour`), `une panne de lecture dégèle le jour 0 et réécrit la séance du jour : ${venir.join(" | ")}`);
    assert.ok(!venir.some((l) => /Ancien/.test(l)), `le plan n'est plus reconstruit à partir de demain : ${venir.join(" | ")}`);
    assert.ok((tables.error_logs ?? []).some((l) => l.source === "coach-auto" && /Séances du jour illisibles/.test(String(l.message))), "la panne n'atteint pas error_logs");
  });

  // ── Sans VMA mesurée : le coach prescrit d'abord le test VMA (`prescrireTestVma`) ──
  const sansVma = (avecSeanceDuJour: boolean): Record<string, Ligne[]> => ({
    profiles: [{ id: U, created_at: "2026-01-01T00:00:00Z", subscription_tier: "free", email: null, preferred_language: "fr",
      health_conditions: [], full_name: "Test", age: 35, days_per_week: 5, available_days: [0, 1, 2, 3, 4, 5, 6], target_weekly_km: 40,
      injury_zones: [], health_declared: true, intervals_athlete_id: null, intervals_api_key: null }],
    performance_baselines: [],
    workouts: [...(avecSeanceDuJour ? [{ user_id: U, date: AUJ, type: "easy", sport: "run", distance_km: 8, duration_seconds: 2700 }] : []),
      ...Array.from({ length: 12 }, (_, i) => ({ user_id: U, date: decale(-(i * 2 + 2)), type: "easy", sport: "run", distance_km: 8, duration_seconds: 2700 }))],
    notifications: planEnPlace(),
  });
  const testsVma = (tables: Record<string, Ligne[]>) => (tables.notifications ?? [])
    .filter((l) => l.type === "coach_session" && (l.data as Ligne).testVma === true).map((l) => String((l.data as Ligne).date));

  await test("sans VMA, séance déjà courue aujourd'hui : la séance du jour est gardée et le test VMA posé DEMAIN", async () => {
    const tables = sansVma(true);
    const pose = await setRaceObjective(fauxClient(tables), U, OBJECTIF, { autoCoach: autoCoachForUser });
    const venir = titresAVenir(tables);
    assert.deepEqual(testsVma(tables), [decale(1)], `le test VMA n'est pas posé demain (${testsVma(tables).join(", ") || "aucun"})`);
    assert.ok(venir.includes(`${AUJ} Seuil du jour`), `la séance du jour, déjà courue, est effacée par le test : ${venir.join(" | ")}`);
    assert.ok(!venir.some((l) => /Ancien/.test(l)), `l'ancien plan survit à côté du test : ${venir.join(" | ")}`);
    assert.equal(pose.planReconstruit, true);
    // Contre-épreuve : rien de couru aujourd'hui → le test est posé aujourd'hui le matin ; après 14 h, la séance prévue reste et il est à demain
    // (29/12/2026). L'heure est FIXÉE : lue sur la machine, elle rendait ce test rouge l'après-midi seulement.
    const VraieDate = Date;
    for (const [heure, attendu] of [["08", AUJ], ["17", decale(1)]] as const) {
      const fixe = VraieDate.parse(`${AUJ}T${heure}:00:00Z`);
      globalThis.Date = class extends VraieDate { constructor(...x: unknown[]) { super(...((x.length ? x : [fixe]) as [number])); } static now() { return fixe; } } as DateConstructor;
      try {
        const libre = sansVma(false);
        await setRaceObjective(fauxClient(libre), U, OBJECTIF, { autoCoach: autoCoachForUser });
        assert.deepEqual(testsVma(libre), [attendu], `à ${heure} h, sans séance courue : test au mauvais jour, la sonde ne prouve rien`);
        assert.equal(titresAVenir(libre).includes(`${AUJ} Seuil du jour`), heure === "17", `à ${heure} h : séance du jour`);
      } finally { globalThis.Date = VraieDate; }
    }
  });

  await test("sans VMA, écriture du test REFUSÉE : le plan précédent est remis, l'échec journalisé, l'écran le dit (succesSansPlan)", async () => {
    const tables = sansVma(false);
    const avant = titresAVenir(tables);
    const panne: Panne = (t, op, _c, v) => (t === "notifications" && op === "insert"
      && [v].flat().some((l) => ((l as Ligne | null)?.data as Ligne | undefined)?.testVma === true) ? { code: "42501", message: "permission denied" } : null);
    const pose = await setRaceObjective(fauxClient(tables, panne), U, OBJECTIF, { autoCoach: autoCoachForUser });
    assert.deepEqual(titresAVenir(tables), avant, `le refus du test laisse un calendrier vide : ${titresAVenir(tables).join(" | ") || "(vide)"}`);
    const j = (tables.error_logs ?? []).find((l) => l.source === "coach-auto" && /Test VMA non écrit/.test(String(l.message)));
    assert.ok(j, "le refus du test n'atteint pas error_logs");
    assert.equal((j!.meta as Ligne | undefined)?.planPrecedent, "remis", "le journal ne dit pas que le plan précédent a été remis");
    // « Ton calendrier garde ses séances actuelles ; le coach réessaiera cette nuit » : vrai ici.
    assert.equal(pose.planReconstruit, false, "l'écran annoncerait un plan reconstruit");
  });

  await test("sans VMA, séances du jour ILLISIBLES : dans le doute, test VMA posé DEMAIN, séance du jour gardée, panne journalisée", async () => {
    // Rien de couru aujourd'hui dans les données : seule la PANNE peut reporter le test.
    const tables = sansVma(false);
    let servie = 0;
    const panne: Panne = (t, op, c) => (t === "workouts" && op === "select" && c.trim() === "id" ? (servie++, { code: "57014", message: "statement timeout" }) : null);
    await setRaceObjective(fauxClient(tables, panne), U, OBJECTIF, { autoCoach: autoCoachForUser });
    assert.ok(servie > 0, "la panne n'a pas été servie : la sonde ne prouve rien");
    assert.deepEqual(testsVma(tables), [decale(1)], `une panne de lecture pose le test VMA aujourd'hui (${testsVma(tables).join(", ") || "aucun"})`);
    assert.ok(titresAVenir(tables).includes(`${AUJ} Seuil du jour`), "une panne de lecture efface la séance du jour");
    assert.ok((tables.error_logs ?? []).some((l) => l.source === "coach-auto" && /test VMA reporté à demain/.test(String(l.message))), "la panne n'atteint pas error_logs");
  });

  console.log(`\n${passed} test(s) de « Démarrer » passé(s), ${fails.length} échec(s)`);
  if (fails.length) { for (const f of fails) console.log("  ✗ " + f); process.exit(1); }
}
main().catch((e) => { console.error(e); process.exit(1); });
