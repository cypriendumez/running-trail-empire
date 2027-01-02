// PREMIUM SANS L'APPLI OUVERTE (21/12/2026) : l'analyse part du serveur dès que la séance arrive ; une
// séance changée la nuit s'annonce après 7 h ; heures et jours au fuseau du coureur ; une mesure que la
// montre n'envoie plus se dit.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { analyserSeancesArrivees, seancesAAnalyser } from "../src/lib/ai/analyseServeur";
import { alertesDuCoach, envoyerSeanceEnAttente, heureCalme } from "../src/lib/coach/alertesCoach";
import { fuseauDuCoureur, retenirFuseau } from "../src/lib/time/fuseauCoureur";
import { mesureArretee, mesuresArretees } from "../src/lib/health/mesureArretee";
import { champsAccordIA, champsConsentement } from "../src/lib/auth/consentement";
import { _fixerPauseIA } from "../src/lib/ai/pauseIA";
import { T } from "../src/lib/i18n/translations";
import { decaleJour } from "../src/lib/streak/compute";

let passed = 0; const fails: string[] = [];
async function test(nom: string, f: () => void | Promise<void>) {
  try { await f(); passed++; console.log("  ✓ " + nom); } catch (e) { fails.push(nom); console.log("  ✗ " + nom + "\n    " + (e as Error).message); }
}
const code = (p: string) => readFileSync(p, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
const J = "2026-12-21";
type Rep = { data: unknown; error: unknown };
type Appel = { table: string; op: string; filtres: string[]; corps?: Record<string, unknown> };
/** Fausse base : la réponse dépend de la table et de l'opération ; chaque requête est notée. */
function base(repond: (a: Appel) => Rep, compte: unknown = null) {
  const appels: Appel[] = [];
  const admin = { auth: { admin: { getUserById: async () => ({ data: { user: compte }, error: null }) } }, from(table: string) {
    const a: Appel = { table, op: "select", filtres: [] }; appels.push(a);
    const b: Record<string, unknown> = {};
    for (const m of ["select", "eq", "gte", "in", "limit", "order"]) b[m] = (...x: unknown[]) => { a.filtres.push(`${m}:${x.map(String).join("=")}`); return b; };
    for (const m of ["update", "insert"]) b[m] = (c: Record<string, unknown>) => { a.op = m; a.corps = c; return b; };
    b.maybeSingle = async () => { const r = repond(a); return { ...r, data: Array.isArray(r.data) ? r.data[0] ?? null : r.data }; };
    b.then = (ok: (v: unknown) => unknown, ko?: (e: unknown) => unknown) => Promise.resolve(repond(a)).then(ok, ko);
    return b;
  } };
  return { admin: admin as never, appels };
}
const VIDE: Rep = { data: [], error: null };

(async () => {
  const T0 = Date.parse(`${J}T12:00:00Z`);
  const s = (id: string, ageMin: number, o = {}) => ({ id, sport: "Run", date: J, created_at: new Date(T0 - ageMin * 60_000).toISOString(), ...o });
  await test("quelles séances : tout juste arrivées tout de suite, sinon après 10 min et avant 2 h ; courses à pied récentes, deux au plus", () => {
    const q = (l: ReturnType<typeof s>[], nouvelles: boolean, faites: string[] = []) => seancesAAnalyser(l, new Set(faites), { nouvelles, maintenant: T0 });
    assert.deepEqual(q([s("a", 1)], true), ["a"]);
    assert.deepEqual(q([s("a", 9)], false), [], "doublerait une analyse que le navigateur vient de lancer");
    assert.deepEqual(q([s("a", 11)], false), ["a"]); assert.deepEqual(q([s("a", 121)], true), [], "réessayée sans fin");
    assert.deepEqual(q([s("a", 1)], true, ["a"]), []); assert.deepEqual(q([s("a", 1, { sport: "Ride" })], true), []);
    assert.deepEqual(q([s("a", 1, { date: decaleJour(J, -20) })], true), [], "un premier import ancien part en analyses");
    assert.equal(q([s("a", 1), s("b", 1), s("c", 1)], true).length, 2);
  });
  await test("rien d'arrivé : une seule lecture ; pas le temps : aucune", async () => {
    const b = base(() => VIDE);
    assert.equal(await analyserSeancesArrivees(b.admin, { userId: "u", nouvelles: true, jusquA: T0 + 50_000, maintenant: T0 }), 0);
    assert.deepEqual(b.appels.map((a) => a.table), ["workouts"]);
    const c = base(() => VIDE);
    await analyserSeancesArrivees(c.admin, { userId: "u", nouvelles: true, jusquA: T0 + 19_000, maintenant: T0 });
    assert.equal(c.appels.length, 0, "une analyse commencée trop tard serait coupée par la fonction");
  });
  await test("sans accord, ou sans Premium : le modèle n'est jamais appelé ; lecture en panne : journalisée", async () => {
    let appels = 0;
    const analyser = (async () => { appels++; return new Response("{}", { status: 200 }); }) as never;
    const rep = (tier: string) => (a: Appel): Rep => a.table === "workouts" ? { data: [s("a", 1)], error: null }
      : a.table === "profiles" ? { data: [{ subscription_tier: tier, created_at: "2020-01-01T00:00:00Z" }], error: null } : VIDE;
    await analyserSeancesArrivees(base(rep("pro"), { app_metadata: champsConsentement("ecran") }).admin, { userId: "u", nouvelles: true, jusquA: T0 + 50_000, maintenant: T0, analyser });
    assert.equal(appels, 0, "Premium sans accord IA : ses données partent chez Google");
    const panne = base((a) => a.table === "workouts" ? { data: null, error: { code: "57014", message: "délai" } } : VIDE);
    assert.equal(await analyserSeancesArrivees(panne.admin, { userId: "u", nouvelles: true, jusquA: T0 + 50_000, maintenant: T0, analyser }), 0);
    assert.ok(panne.appels.some((a) => a.table === "error_logs"), "échec muet");
  });
  await test("Premium avec ses deux accords : analysée une fois, avec l'heure limite ; Starter et déjà analysée : non", async () => {
    const meta = { ...champsConsentement("ecran"), ...champsAccordIA(true) };
    const vus: { workoutId: string; jusquA?: number }[] = [];
    const analyser = (async (o: { workoutId: string; jusquA?: number }) => { vus.push(o); return new Response("{}", { status: 200 }); }) as never;
    const rep = (tier: string, faite: boolean) => (a: Appel): Rep => a.table === "workouts" ? { data: [s("a", 1)], error: null }
      : a.table === "profiles" ? { data: [{ subscription_tier: tier, created_at: "2020-01-01T00:00:00Z" }], error: null }
      : a.table === "notifications" && faite ? { data: [{ data: { workout_id: "a" } }], error: null } : VIDE;
    const go = (tier: string, faite = false) => analyserSeancesArrivees(base(rep(tier, faite), { app_metadata: meta }).admin, { userId: "u", nouvelles: true, jusquA: T0 + 50_000, maintenant: T0, analyser });
    assert.equal(await go("pro"), 0, "textes IA en pause (02/01/2027)"); assert.equal(vus.length, 0);
    _fixerPauseIA(false);
    assert.equal(await go("pro"), 1); assert.deepEqual(vus.map((v) => [v.workoutId, v.jusquA]), [["a", T0 + 50_000]]);
    assert.equal(await go("starter"), 0); assert.equal(await go("pro", true), 0); assert.equal(vus.length, 1);
  });
  await test("une analyse qui échoue se dit, et s'arrête après deux essais ; un envoi raté va au journal", async () => {
    const meta = { ...champsConsentement("ecran"), ...champsAccordIA(true) };
    let appels = 0;
    const analyser = (async () => { appels++; return new Response("{}", { status: 502 }); }) as never;
    const go = (rates: string[]) => {
      const b = base((a) => a.table === "workouts" ? { data: [s("a", 1)], error: null }
        : a.table === "profiles" ? { data: [{ subscription_tier: "pro", created_at: "2020-01-01T00:00:00Z" }], error: null }
        : a.table === "error_logs" && a.op === "select" ? { data: rates.map((message) => ({ message })), error: null } : VIDE, { app_metadata: meta });
      return analyserSeancesArrivees(b.admin, { userId: "u", nouvelles: true, jusquA: T0 + 50_000, maintenant: T0, analyser }).then(() => b.appels.find((a) => a.table === "error_logs" && a.op === "insert")?.corps?.message as string | undefined);
    };
    const m = await go([]);
    assert.match(m ?? "", /HTTP 502/); assert.equal(appels, 1);
    await go([m!]); assert.equal(appels, 2);
    await go([m!, m!]); assert.equal(appels, 2, "chaque essai raté mange un appel IA de la journée du coureur");
  });
  await test("câblage : alerte d'intervals.icu et balayage, après le plan et les autres tâches", () => {
    const w = code("src/app/api/webhooks/intervals/route.ts"), c = code("src/app/api/cron/sync-all/route.ts");
    assert.match(w, /await analyserSeancesArrivees\(admin, \{ userId: x\.userId, nouvelles: x\.fresh > 0, jusquA: debut \+ 52_000 \}\)/);
    assert.ok(w.lastIndexOf("analyserSeancesArrivees(") > w.lastIndexOf("poursuivre("), "l'analyse passe avant le plan");
    assert.match(c, /await analyserSeancesArrivees\(admin, \{ userId: r\.userId, nouvelles: \(r\.workouts \?\? 0\) > 0, jusquA: debut \+ 52_000 \}\)/);
    assert.ok(c.indexOf("analyserSeancesArrivees(admin") > c.lastIndexOf("reconduction ="), "l'analyse passe avant le rappel légal de reconduction");
  });

  const NUIT = new Date(`${J}T04:30:00Z`), MATIN = new Date(`${J}T09:00:00Z`);
  const CH = (avant: string, apres: string) => ({ jour: J, avant, apres, change: avant !== apres, forme: null });
  const muet = { envoyer: async () => ({ envoyes: 1, morts: 0 }) };
  await test("la nuit, un changement est gardé ; il garde la séance d'AVANT ; revenu à l'identique, il disparaît", async () => {
    const b = base(() => VIDE);
    const go = (changeDuJour: ReturnType<typeof CH> | null, etatAvant: unknown) => alertesDuCoach(b.admin, { userId: "u", jour: J, maintenant: NUIT, changeDuJour, etatAvant, ...muet });
    const m1 = await go(CH("Seuil", "Footing"), {});
    assert.deepEqual(m1.seanceEnAttente, { jour: J, avant: "Seuil" });
    assert.deepEqual((await go(CH("Footing", "Repos"), m1)).seanceEnAttente, { jour: J, avant: "Seuil" });
    assert.equal((await go(CH("Footing", "Seuil"), m1)).seanceEnAttente, undefined);
    assert.deepEqual((await go(null, m1)).seanceEnAttente, m1.seanceEnAttente, "un passage sans changement efface l'annonce");
    assert.equal((await go(null, { seanceEnAttente: { jour: decaleJour(J, -1), avant: "Seuil" } })).seanceEnAttente, undefined);
    assert.equal(b.appels.length, 0);
  });
  const etat = { at: "2026-12-21T04:00:00Z", premium: true, fuseau: "Europe/Paris", seanceEnAttente: { jour: J, avant: "Seuil" }, reste: 1 };
  const jourJ = (o: { titre?: string; couru?: boolean; accord?: boolean; pris?: boolean } = {}) => base((a) => a.op === "update" ? { data: o.pris ? [] : [{ id: "e" }], error: null }
    : a.table === "profiles" ? { data: [{ notif_coach: o.accord ?? true, preferred_language: "en" }], error: null }
    : a.table === "workouts" ? { data: o.couru ? [{ id: "w" }] : [], error: null }
    : { data: [{ title: o.titre ?? "Footing", data: { sessionType: "Endurance", i18n: { en: { title: "TITRE_DU_PLAN" } } } }], error: null });
  const envoi = async (b: ReturnType<typeof base>, e: unknown = etat, maintenant = MATIN) => {
    const faits: { body: string }[] = [];
    const ok = await envoyerSeanceEnAttente(b.admin, { userId: "u", ligneId: "e", etat: e, maintenant, envoyer: async (_u, c) => { faits.push(c); return { envoyes: 1, morts: 0 }; } });
    return { ok, faits, maj: b.appels.find((a) => a.op === "update") };
  };
  await test("après 7 h : annoncée une fois, dans sa langue, marque retirée sans perdre le reste de l'état", async () => {
    const r = await envoi(jourJ());
    assert.equal(r.ok, true); assert.equal(r.faits.length, 1); assert.match(r.faits[0].body, /Easy run/); assert.doesNotMatch(r.faits[0].body, /TITRE_DU_PLAN/, "le titre du plan part chez Apple");
    const d = r.maj!.corps!.data as Record<string, unknown>;
    assert.equal(d.seanceEnAttente, undefined); assert.equal(d.reste, 1); assert.deepEqual(d.seancePrevenue, { jour: J, apres: "Footing" });
    assert.ok(r.maj!.filtres.includes(`eq:data->seanceEnAttente->>jour=${J}`) && r.maj!.filtres.includes(`eq:data->>at=${etat.at}`), "la marque se retire sans condition : deux passages, deux envois");
    assert.equal((await envoi(jourJ({ pris: true }))).faits.length, 0, "un autre passage l'a déjà prise");
  });
  await test("un envoi qui échoue va au journal", async () => {
    const jour = jourJ().admin as unknown as { from: (t: string) => unknown }, b = base(() => VIDE);
    const admin = { from: (t: string) => (t === "error_logs" ? (b.admin as unknown as typeof jour) : jour).from(t) } as never;
    await envoyerSeanceEnAttente(admin, { userId: "u", ligneId: "e", etat, maintenant: MATIN, envoyer: async () => { throw new Error("coupure"); } });
    assert.ok(b.appels.some((a) => a.table === "error_logs" && a.op === "insert"), "notification perdue sans un mot");
  });
  await test("jamais avant 7 h, ni déjà courue, ni revenue à l'identique, ni sans accord, ni un autre jour", async () => {
    assert.equal((await envoi(jourJ(), etat, NUIT)).faits.length, 0);
    for (const o of [{ couru: true }, { titre: "Seuil" }, { accord: false }]) {
      const r = await envoi(jourJ(o)); assert.equal(r.faits.length, 0, JSON.stringify(o)); assert.ok(r.maj, "la marque resterait et serait relue à chaque passage");
    }
    assert.equal((await envoi(jourJ(), { ...etat, seanceEnAttente: { jour: decaleJour(J, -1), avant: "Seuil" } })).faits.length, 0);
    assert.equal((await envoi(jourJ(), { ...etat, premium: false })).faits.length, 0);
    assert.equal((await envoi(jourJ(), { ...etat, fuseau: "America/Martinique" })).faits.length, 0, "5 h du matin à la Martinique");
  });
  await test("heures calmes au fuseau du coureur", () => {
    const h = new Date(`${J}T18:00:00Z`);
    assert.equal(heureCalme(h, "Europe/Paris"), false); assert.equal(heureCalme(h, "Indian/Reunion"), true);
  });

  await test("fuseau : lu, Paris si inconnu ou en panne ; retenu seulement s'il change ; invalide refusé", async () => {
    const lu = (data: unknown) => base((a) => a.op === "select" ? { data, error: null } : { data: null, error: null });
    assert.equal(await fuseauDuCoureur(lu([{ id: "f", data: { tz: "Indian/Reunion" } }]).admin, "u"), "Indian/Reunion");
    assert.equal(await fuseauDuCoureur(lu([]).admin, "u"), "Europe/Paris"); assert.equal(await fuseauDuCoureur(lu([{ data: { tz: "Lune/Mer" } }]).admin, "u"), "Europe/Paris");
    const meme = lu([{ id: "f", data: { tz: "Indian/Reunion" } }]);
    assert.equal(await retenirFuseau(meme.admin, "u", "Indian/Reunion"), "inchange"); assert.ok(meme.appels.every((a) => a.op === "select"));
    const autre = lu([{ id: "f", data: { tz: "Europe/Paris" } }]);
    assert.equal(await retenirFuseau(autre.admin, "u", "Indian/Reunion"), "ecrit"); assert.equal(autre.appels[1].op, "update");
    const neuf = lu([]);
    assert.equal(await retenirFuseau(neuf.admin, "u", "Indian/Reunion"), "ecrit"); assert.equal(neuf.appels[1].op, "insert"); assert.equal(neuf.appels[1].corps!.read, true);
    for (const tz of ["Lune/Mer", "", 3, null, undefined]) assert.equal(await retenirFuseau(neuf.admin, "u", tz), "invalide");
  });
  await test("fuseau : le coach, la nuit et les alertes s'en servent ; le navigateur le dépose", () => {
    const ctx = code("src/lib/ai/coachContext.ts");
    assert.match(ctx, /const todayStr = aujourdhui\(fuseau\);/); assert.ok(!/aujourdhui\(FUSEAU_DEFAUT\)/.test(ctx), "une date du coach est restée à l'heure de Paris");
    assert.match(code("src/lib/ai/autoCoach.ts"), /userId, jour: today, fuseau: ctx\.fuseau, etatAvant/);
    assert.match(code("src/lib/ai/autoCoach.ts"), /jourPlan: today, fuseau: ctx\.fuseau \?\? FUSEAU_DEFAUT,/);
    assert.match(code("src/lib/time/FuseauProvider.tsx"), /fetch\("\/api\/fuseau", \{ method: "POST"/);
  });

  await test("une mesure arrêtée : seulement si elle arrivait vraiment, et depuis 3 à 60 jours", () => {
    const serie = (depuis: number, n: number, pas = 1) => Array.from({ length: n }, (_, i) => decaleJour(J, -(depuis + i * pas)));
    assert.equal(mesureArretee(serie(3, 5), J), decaleJour(J, -3)); assert.equal(mesureArretee(serie(2, 5), J), null, "deux jours sans montre ne sont pas un arrêt");
    assert.equal(mesureArretee(serie(3, 4), J), null); assert.equal(mesureArretee(serie(3, 5, 4), J), null, "une montre portée de temps en temps");
    assert.ok(mesureArretee(serie(60, 5), J)); assert.equal(mesureArretee(serie(61, 5), J), null); assert.equal(mesureArretee([], J), null);
    assert.deepEqual(mesuresArretees(serie(20, 8), serie(0, 8), J), { quoi: "vfc", depuis: decaleJour(J, -20) });
    assert.deepEqual(mesuresArretees(serie(20, 8), serie(18, 8), J), { quoi: "deux", depuis: decaleJour(J, -18) });
    assert.equal(mesuresArretees(serie(20, 8), [], J)?.quoi, "vfc"); assert.equal(mesuresArretees([], serie(5, 8), J)?.quoi, "sommeil");
    for (const l of ["fr", "en", "de", "es", "pt"] as const) for (const k of ["vfc", "sommeil", "deux", "desc", "cta"]) assert.ok((T[l] as Record<string, string>)[`dash.arret.${k}`], `${l} ${k}`);
    assert.match(code("src/components/dashboard/BentoDashboard.tsx"), /\{mesureArretee && montreReliee && !enPanne && !noData && \(/);
    assert.match(code("src/app/dashboard/page.tsx"), /mesureArretee=\{hrvRes\.error \|\| nuitsRes\.error \? null : mesuresArretees\(/);
  });

  console.log(`\npremium-serveur : ${passed} réussi(s), ${fails.length} échec(s)`);
  if (fails.length) process.exit(1);
})();
