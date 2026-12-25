// Plan du matin (Premium et essai, 21/12/2026) : la VFC et le sommeil arrivent vers 9 h-10 h, après le
// passage de nuit (≈ 5 h). La journée était décidée sur la nuit d'avant, et rien ne la recalait sans une
// nouvelle séance importée. Désormais : `nuitAttendue` dans l'état → un seul recalage dès que la nuit arrive.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { recalageDeLaNuit, recalageDuJour } from "../src/lib/coach/planDuMatin";
import { replanSiNuitArrivee } from "../src/lib/intervals/syncAndCoach";
import { aujourdhui, FUSEAU_DEFAUT } from "../src/lib/time/fuseau";
import { decaleJour } from "../src/lib/streak/compute";
// Le jour du test est CELUI DE L'EXÉCUTION : le plan du matin ne vaut que pour la nuit d'aujourd'hui.
const J = aujourdhui(FUSEAU_DEFAUT);

let passed = 0; const fails: string[] = [];
async function test(nom: string, f: () => void | Promise<void>) {
  try { await f(); passed++; console.log("  ✓ " + nom); } catch (e) { fails.push(nom); console.log("  ✗ " + nom + "\n    " + (e as Error).message); }
}
const sansCommentaires = (c: string) => c.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");

/** Fausse base : chaque table répond ce qu'on lui donne ; on compte les lectures. */
function fausseBase(rep: Record<string, { data: unknown; error: unknown }>) {
  const lues: string[] = [];
  const admin = {
    from(table: string) {
      lues.push(table);
      let op = "";
      const r = () => rep[table + op] ?? rep[table] ?? { data: [], error: null };
      const b: Record<string, unknown> = {};
      for (const m of ["select", "eq", "limit", "gte", "order", "insert"]) b[m] = () => b;
      b.update = () => { op = ".update"; lues.push(table + ".update"); return b; };
      b.maybeSingle = async () => r();
      b.then = (ok: (v: unknown) => unknown, ko?: (e: unknown) => unknown) => Promise.resolve(r()).then(ok, ko);
      return b;
    },
  };
  return { admin: admin as never, lues };
}
const ETAT = (data: unknown) => ({ data: { data }, error: null });
// 10 h à Paris : après 20 h, le plan du matin ne bouge plus (l'heure du test ne doit pas dépendre de l'horloge).
const MATIN = new Date(`${J}T09:00:00Z`);
const IL_Y_A_1H = new Date(MATIN.getTime() - 3600_000).toISOString();

(async () => {
  await test("recalage : séance changée, confirmée, deux créneaux, jour sans séance", () => {
    const avant = [{ date: "2026-12-21", title: "Seuil 3×10 min" }, { date: "2026-12-22", title: "Footing" }];
    assert.deepEqual(recalageDeLaNuit("2026-12-21", avant, [{ date: "2026-12-21", title: "Footing récup" }], "yellow"),
      { jour: "2026-12-21", avant: "Seuil 3×10 min", apres: "Footing récup", change: true, forme: "yellow" });
    assert.equal(recalageDeLaNuit("2026-12-21", avant, [{ date: "2026-12-21", title: "Seuil 3×10 min" }], "green").change, false);
    assert.equal(recalageDeLaNuit("2026-12-21", [{ date: "2026-12-21", title: "Seuil" }, { date: "2026-12-21", title: "Renfo" }], [], null).avant, "Renfo + Seuil");
    assert.equal(recalageDeLaNuit("2026-12-21", avant, [], null).apres, null);
  });
  await test("le tableau de bord ne montre que le recalage d'aujourd'hui", () => {
    const etat = { nuitRecalee: { jour: "2026-12-21", avant: "Seuil", apres: "Footing", change: true, forme: "yellow" } };
    assert.equal(recalageDuJour(etat, "2026-12-21")?.change, true);
    assert.equal(recalageDuJour(etat, "2026-12-22"), null);
    assert.equal(recalageDuJour(null, "2026-12-21"), null);
  });
  await test("sans nuit attendue, ou hors plan complet : aucune lecture de la nuit, aucun recalage", async () => {
    for (const etat of [{ at: IL_Y_A_1H, premium: true }, { at: IL_Y_A_1H, premium: false, nuitAttendue: J }, null]) {
      const { admin, lues } = fausseBase({ notifications: ETAT(etat), hrv_data: { data: [{ date: J }], error: null } });
      const r = await replanSiNuitArrivee(admin, { userId: "u", maintenant: MATIN });
      assert.equal(r.replanned, false); assert.deepEqual(lues, ["notifications"]);
    }
  });
  await test("nuit attendue mais pas encore arrivée : rien ; replanifié il y a moins de 10 min : rien", async () => {
    let { admin } = fausseBase({ notifications: ETAT({ at: IL_Y_A_1H, premium: true, nuitAttendue: J }) });
    assert.deepEqual(await replanSiNuitArrivee(admin, { userId: "u", maintenant: MATIN }), { replanned: false, skipped: "rien de neuf" });
    ({ admin } = fausseBase({ notifications: ETAT({ at: MATIN.toISOString(), premium: true, nuitAttendue: J }), hrv_data: { data: [{ date: J }], error: null } }));
    assert.equal((await replanSiNuitArrivee(admin, { userId: "u", maintenant: MATIN })).skipped, "republié il y a moins de 10 min");
  });
  await test("lecture de la nuit en panne : pas de recalage, « erreur » (et journalisé)", async () => {
    const { admin, lues } = fausseBase({ notifications: ETAT({ at: IL_Y_A_1H, premium: true, nuitAttendue: J }), sleep_data: { data: null, error: { code: "57014", message: "délai" } } });
    const r = await replanSiNuitArrivee(admin, { userId: "u", maintenant: MATIN });
    assert.deepEqual(r, { replanned: false, skipped: "erreur" });
    assert.ok(lues.includes("error_logs"), "la panne va au journal");
  });
  await test("nuit arrivée : la marque est retirée AVANT le coach ; marque impossible → pas de coach (pas de boucle)", async () => {
    const { admin, lues } = fausseBase({
      notifications: ETAT({ at: IL_Y_A_1H, premium: true, nuitAttendue: J }),
      hrv_data: { data: [{ date: J }], error: null },
      "notifications.update": { data: null, error: { code: "42501", message: "refusé" } },
    });
    assert.deepEqual(await replanSiNuitArrivee(admin, { userId: "u", maintenant: MATIN }), { replanned: false, skipped: "erreur" });
    assert.ok(lues.includes("notifications.update"), "la marque n'est pas retirée avant d'appeler le coach");
    const permises = new Set(["notifications", "hrv_data", "sleep_data", "notifications.update", "error_logs"]);
    assert.deepEqual(lues.filter((t) => !permises.has(t)), [], "le coach a été appelé alors que la marque n'a pas pu être retirée");
    assert.ok(lues.includes("error_logs"));
  });
  await test("deux créneaux lus dans un autre ordre : pas un changement", () => {
    const avant = [{ date: "2026-12-21", title: "Renfo" }, { date: "2026-12-21", title: "Seuil" }];
    const apres = [{ date: "2026-12-21", title: "Seuil" }, { date: "2026-12-21", title: "Renfo" }];
    assert.equal(recalageDeLaNuit("2026-12-21", avant, apres, null).change, false);
  });
  await test("réservation atomique : si une autre synchro a déjà retiré la marque, pas de second recalage", async () => {
    const { admin, lues } = fausseBase({
      notifications: ETAT({ at: IL_Y_A_1H, premium: true, nuitAttendue: J }),
      hrv_data: { data: [{ date: J }], error: null },
      "notifications.update": { data: [], error: null },
    });
    assert.deepEqual(await replanSiNuitArrivee(admin, { userId: "u", maintenant: MATIN }), { replanned: false, skipped: "rien de neuf" });
    assert.deepEqual(lues.filter((t) => !["notifications", "hrv_data", "sleep_data", "notifications.update"].includes(t)), [], "le coach a été appelé sans la réservation");
    const code = sansCommentaires(readFileSync("src/lib/intervals/syncAndCoach.ts", "utf8"));
    assert.match(code, /= marque \? await admin\.from\("notifications"\)\.update\(\{ data: sansMarque \}\)\s*\.eq\("id", \(st as \{ id: string \}\)\.id\)\.eq\(`data->>\$\{marque\}`, String\(etat\[marque\]\)\)\.select\("id"\) : /, "l'écriture de la marque n'est plus conditionnelle");
  });
  await test("Garmin en direct : la moitié de nuit attendue recale, l'autre non ; une nuit corrigée recale sans marque", async () => {
    const jour = { data: [{ date: J }], error: null }, tables = (lues: string[]) => lues.includes("notifications.update");
    const essai = async (etat: object, rep: object, o: object = {}) => { const { admin, lues } = fausseBase({ notifications: ETAT({ at: MATIN.toISOString(), premium: true, ...etat }), "notifications.update": { data: [], error: null }, ...rep }); await replanSiNuitArrivee(admin, { userId: "u", maintenant: MATIN, sansDelai: true, ...o }); return lues; };
    assert.equal(tables(await essai({ nuitManque: `${J}#vfc` }, { sleep_data: jour })), false, "le sommeil était déjà compté");
    assert.equal(tables(await essai({ nuitManque: `${J}#vfc` }, { sleep_data: jour, hrv_data: jour })), true);
    assert.equal(tables(await essai({ nuitManque: `${J}#sommeil` }, { sleep_data: jour, hrv_data: jour })), true);
    assert.equal(tables(await essai({ nuitManque: `${decaleJour(J, -1)}#vfc` }, { hrv_data: jour })), false);
    assert.equal(tables(await essai({ nuitManque: `${J}#vfc` }, { hrv_data: jour }, { sansDelai: false })), false, "hors Garmin direct, les 10 minutes tiennent");
    assert.deepEqual(await essai({}, { sleep_data: jour }, { corrigees: [decaleJour(J, -1)] }), ["notifications"]);
    assert.ok((await essai({}, { sleep_data: jour }, { corrigees: [J] })).includes("sleep_data"), "une nuit corrigée ne recale rien");
  });
  await test("la nuit d'hier ne déclenche rien (passé minuit, le passage de nuit s'en charge)", async () => {
    const { admin, lues } = fausseBase({ notifications: ETAT({ at: IL_Y_A_1H, premium: true, nuitAttendue: decaleJour(J, -1) }), hrv_data: { data: [{ date: decaleJour(J, -1) }], error: null } });
    assert.deepEqual(await replanSiNuitArrivee(admin, { userId: "u", maintenant: MATIN }), { replanned: false, skipped: "rien de neuf" });
    assert.deepEqual(lues, ["notifications"]);
  });
  await test("après 20 h chez le coureur, la nuit arrivée ne touche plus à la journée", async () => {
    const base = () => fausseBase({ notifications: ETAT({ at: IL_Y_A_1H, premium: true, nuitAttendue: J }), hrv_data: { data: [{ date: J }], error: null }, "notifications.update": { data: [], error: null } });
    const soir = base();
    await replanSiNuitArrivee(soir.admin, { userId: "u", maintenant: new Date(`${J}T20:30:00Z`) });
    assert.deepEqual(soir.lues, ["notifications"]);
    const matin = base();
    await replanSiNuitArrivee(matin.admin, { userId: "u", maintenant: MATIN });
    assert.ok(matin.lues.includes("notifications.update"), "témoin : le matin, la nuit est traitée");
  });
  await test("aux Antilles, le passage de nuit décide la veille : le jour dépassé déclenche le plan du matin", async () => {
    // 10 h à Paris le jour J + 5 h = 10 h à la Martinique ; le plan en base est celui de la veille, sans marque.
    const etat = { at: IL_Y_A_1H, premium: true, fuseau: "America/Martinique", jourPlan: decaleJour(J, -1) };
    const go = async (e: Record<string, unknown>) => {
      const b = fausseBase({ notifications: ETAT(e), hrv_data: { data: [{ date: J }], error: null }, "notifications.update": { data: [], error: null } });
      await replanSiNuitArrivee(b.admin, { userId: "u", maintenant: new Date(`${J}T14:00:00Z`) });
      return b.lues.includes("notifications.update");
    };
    assert.equal(await go(etat), true, "la nuit d'aujourd'hui n'est jamais recalée à l'ouest de Paris");
    assert.equal(await go({ ...etat, jourPlan: J }), false, "le plan d'aujourd'hui existe déjà : rien à refaire");
  });
  await test("câblage : toute synchro sans séance nouvelle passe par le plan du matin ; l'état note la nuit attendue", () => {
    const chaine = sansCommentaires(readFileSync("src/lib/intervals/syncAndCoach.ts", "utf8"));
    assert.match(chaine, /if \(opts\.fresh <= 0\) return replanSiNuitArrivee\(admin, opts\);/);
    assert.match(chaine, /autoCoachForUser\(admin, \{ userId: opts\.userId, athleteId: opts\.athleteId, apiKey: opts\.apiKey, parLaNuit: true, alertes: true \}\)/);
    const coach = sansCommentaires(readFileSync("src/lib/ai/autoCoach.ts", "utf8"));
    assert.match(coach, /const premium = planComplet && profilPeut\(acces, "plan_ia"\);/, "Starter a « plan » : le plan du matin doit exiger plan_ia");
    assert.match(coach, /if \(premium && !dayZeroFrozen\) \{/);
    assert.match(coach, /else if \(!vfcNuit\.data\?\.length && !sommeilNuit\.data\?\.length\) nuitAttendue = today;/);
    assert.match(coach, /\.\.\.\(nuitAttendue \? \{ nuitAttendue \} : \{\}\),/);
    const bento = sansCommentaires(readFileSync("src/components/dashboard/BentoDashboard.tsx", "utf8"));
    assert.match(bento, /t\(nuitRecalee\.change \? "dash\.nuit\.change" : "dash\.nuit\.confirme"\)/);
  });

  console.log(`\nplan-du-matin : ${passed} réussi(s), ${fails.length} échec(s)`);
  if (fails.length) process.exit(1);
})();
