// Alertes du coach sur le téléphone (Premium et essai, 21/12/2026) : « ta séance du jour a changé »
// et « ton entraînement mérite un coup d'œil » (charge qui monte trop vite). Mêmes garde-fous que
// l'e-mail « plan prêt » : accord `notif_coach`, jamais la nuit, jamais deux fois la même, aucune
// donnée de santé dans le texte (Apple lit le texte des notifications de l'appli).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { alertesDuCoach, chargeAAlerter, envoyerSeanceEnAttente, heureCalme, marquesDe, seanceAAnnoncer, TEXTES_ALERTES } from "../src/lib/coach/alertesCoach";
import { decaleJour } from "../src/lib/streak/compute";
import { TITRES_KINE } from "../src/lib/coach/consignesPlan";
import { GARDES_T } from "../src/lib/coach/gardesSemaineI18n";
import { buildPlanReadyEmail } from "../src/lib/notify/planReady";
import { nomNeutre, nomsNeutres } from "../src/lib/notify/nomNeutre";
import { aujourdhui, FUSEAU_DEFAUT } from "../src/lib/time/fuseau";

let passed = 0; const fails: string[] = [];
async function test(nom: string, f: () => void | Promise<void>) {
  try { await f(); passed++; console.log("  ✓ " + nom); } catch (e) { fails.push(nom); console.log("  ✗ " + nom + "\n    " + (e as Error).message); }
}
const sansCommentaires = (c: string) => c.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");

// Date figée PASSÉE aux fonctions (jour et heure explicites) : rien ne dépend de l'horloge.
const J = "2026-12-21";
const MIDI = new Date("2026-12-21T09:00:00Z"); // 10 h à Paris
const NUIT = new Date("2026-12-21T04:30:00Z"); // 5 h 30 à Paris

function fausseBase(rep: Record<string, { data: unknown; error: unknown }>) {
  const lues: string[] = [];
  const admin = {
    from(table: string) {
      lues.push(table);
      const r = () => rep[table] ?? { data: [], error: null };
      const b: Record<string, unknown> = {};
      for (const m of ["select", "eq", "limit", "gte", "order", "insert", "update"]) b[m] = () => b;
      b.maybeSingle = async () => r();
      b.then = (ok: (v: unknown) => unknown, ko?: (e: unknown) => unknown) => Promise.resolve(r()).then(ok, ko);
      return b;
    },
  };
  return { admin: admin as never, lues };
}
const envois = () => {
  const faits: { title: string; body: string; tag?: string }[] = [];
  return { faits, envoyer: async (_u: string, c: { title: string; body: string; tag?: string }) => { faits.push(c); return { envoyes: 1, morts: 0 }; } };
};
const PROFIL = (notif: boolean, lang = "fr") => ({ data: { notif_coach: notif, preferred_language: lang }, error: null });
/** 28 jours réguliers (charge stable) ou une dernière semaine trois fois plus lourde (charge à risque). */
const seances = (risque: boolean, avecAujourdhui = false) => Array.from({ length: 28 }, (_, i) => {
  const date = decaleJour(J, -(i + 1));
  // Une semaine variée (repos compris) : une charge identique chaque jour a une monotonie infinie.
  const semaine = [60, 0, 45, 0, 80, 30, 0][i % 7];
  return { date, tss: risque && i < 7 ? semaine * 3 : semaine, type: "Run", duration_seconds: 3600 };
}).filter((s) => s.tss > 0).concat(avecAujourdhui ? [{ date: J, tss: 45, type: "Run", duration_seconds: 3600 }] : []);
const CHANGE = { jour: J, avant: "Seuil 3×10 min", apres: "Footing 40 min", change: true, forme: "orange" };

(async () => {
  await test("pas la nuit : rien entre 21 h et 7 h à Paris", () => {
    assert.equal(heureCalme(NUIT), true);
    assert.equal(heureCalme(MIDI), false);
    assert.equal(heureCalme(new Date("2026-12-21T20:00:00Z")), true, "21 h à Paris");
    assert.equal(heureCalme(new Date("2026-07-01T04:30:00Z")), true, "6 h 30 en été (UTC+2)");
  });

  await test("séance : annoncée si elle a changé, qu'il y en avait une, pas déjà courue, une fois par jour au plus", () => {
    assert.equal(seanceAAnnoncer(CHANGE, undefined, false), true);
    assert.equal(seanceAAnnoncer({ ...CHANGE, change: false }, undefined, false), false);
    assert.equal(seanceAAnnoncer({ ...CHANGE, avant: null }, undefined, false), false, "jour sans séance avant : rien à « changer »");
    assert.equal(seanceAAnnoncer(CHANGE, { jour: J, apres: "Footing 40 min" }, false), false, "déjà annoncée");
    assert.equal(seanceAAnnoncer(CHANGE, { jour: J, apres: "Repos" }, false), false, "une séance par jour au plus (A → B → A ne sonne pas trois fois)");
    assert.equal(seanceAAnnoncer(CHANGE, { jour: decaleJour(J, -1), apres: "Footing 40 min" }, false), true, "celle d'hier n'empêche pas celle d'aujourd'hui");
    assert.equal(seanceAAnnoncer(CHANGE, undefined, true), false, "déjà couru aujourd'hui");
  });

  await test("charge : à risque et assez d'historique, au plus une fois tous les 7 jours", () => {
    assert.equal(chargeAAlerter({ deload: true, base: true }, undefined, J), true);
    assert.equal(chargeAAlerter({ deload: false, base: true }, undefined, J), false);
    assert.equal(chargeAAlerter({ deload: true, base: false }, undefined, J), false, "sans historique, le ratio ne se lit pas");
    assert.equal(chargeAAlerter({ deload: true, base: true }, decaleJour(J, -6), J), false);
    assert.equal(chargeAAlerter({ deload: true, base: true }, decaleJour(J, -7), J), true);
  });

  await test("séance changée, pas courue : une notification dans la langue du coureur, puis plus jamais la même", async () => {
    const { admin } = fausseBase({ profiles: PROFIL(true, "en"), workouts: { data: seances(false), error: null } });
    const e = envois();
    const marques = await alertesDuCoach(admin, { userId: "u", jour: J, maintenant: MIDI, changeDuJour: CHANGE, typesDuJour: ["Endurance"], etatAvant: {}, envoyer: e.envoyer });
    assert.equal(e.faits.length, 1);
    assert.equal(e.faits[0].title, TEXTES_ALERTES.en.seanceTitre);
    assert.match(e.faits[0].body, /Easy run/);
    assert.deepEqual(marques.seancePrevenue, { jour: J, apres: "Footing 40 min" });
    const e2 = envois();
    await alertesDuCoach(admin, { userId: "u", jour: J, maintenant: MIDI, changeDuJour: CHANGE, etatAvant: marques, envoyer: e2.envoyer });
    assert.equal(e2.faits.length, 0, "la même séance a été annoncée deux fois");
  });

  await test("sans l'accord notif_coach, la nuit, ou déjà couru : rien", async () => {
    const sansAccord = fausseBase({ profiles: PROFIL(false), workouts: { data: seances(true), error: null } });
    const e = envois();
    await alertesDuCoach(sansAccord.admin, { userId: "u", jour: J, maintenant: MIDI, changeDuJour: CHANGE, etatAvant: {}, envoyer: e.envoyer });
    assert.equal(e.faits.length, 0, "envoyé sans l'accord");
    const nuit = fausseBase({ profiles: PROFIL(true), workouts: { data: seances(true), error: null } });
    await alertesDuCoach(nuit.admin, { userId: "u", jour: J, maintenant: NUIT, changeDuJour: CHANGE, etatAvant: {}, envoyer: e.envoyer });
    assert.equal(e.faits.length, 0, "envoyé la nuit");
    assert.deepEqual(nuit.lues, [], "la nuit, rien n'est même lu");
    const couru = fausseBase({ profiles: PROFIL(true), workouts: { data: seances(false, true), error: null } });
    await alertesDuCoach(couru.admin, { userId: "u", jour: J, maintenant: MIDI, changeDuJour: CHANGE, etatAvant: {}, envoyer: e.envoyer });
    assert.equal(e.faits.length, 0, "séance annoncée alors que le coureur a déjà couru");
  });

  await test("charge qui monte trop vite : une alerte, notée, pas répétée avant 7 jours ; charge stable : rien", async () => {
    const { admin } = fausseBase({ profiles: PROFIL(true), workouts: { data: seances(true), error: null } });
    const e = envois();
    const marques = await alertesDuCoach(admin, { userId: "u", jour: J, maintenant: MIDI, changeDuJour: null, etatAvant: {}, envoyer: e.envoyer });
    assert.deepEqual(e.faits.map((f) => f.tag), ["charge"]);
    assert.equal(marques.chargeAlerteLe, J);
    const e2 = envois();
    await alertesDuCoach(admin, { userId: "u", jour: decaleJour(J, 3), maintenant: MIDI, changeDuJour: null, etatAvant: marques, envoyer: e2.envoyer });
    assert.equal(e2.faits.length, 0, "alerte répétée avant 7 jours");
    const stable = fausseBase({ profiles: PROFIL(true), workouts: { data: seances(false), error: null } });
    await alertesDuCoach(stable.admin, { userId: "u", jour: J, maintenant: MIDI, changeDuJour: null, etatAvant: {}, envoyer: e2.envoyer });
    assert.equal(e2.faits.length, 0, "alerte de charge sur une charge stable");
  });

  await test("reprise après un arrêt, hausse douce : pas d'alerte, et la lecture remonte assez loin pour voir l'arrêt", async () => {
    const l: [number, number][] = [[1, 94], [3, 78], [6, 62], [8, 70], [9, 60], [13, 61], [15, 30], [18, 31], [21, 41]];
    const { admin } = fausseBase({ profiles: PROFIL(true), workouts: { data: l.map(([n, tss]) => ({ date: decaleJour(J, -n), tss, type: "easy", duration_seconds: 3000 })), error: null } });
    const e = envois();
    const marques = await alertesDuCoach(admin, { userId: "u", jour: J, maintenant: MIDI, changeDuJour: null, etatAvant: {}, envoyer: e.envoyer });
    assert.equal(e.faits.length, 0, "alerte de charge sur une reprise à +22 %");
    assert.equal(marques.chargeAlerteLe, undefined);
    const src = readFileSync("src/lib/coach/alertesCoach.ts", "utf8");
    assert.match(src, /\.gte\("date", decaleJour\(opts\.jour, -JOURS_LUS_CHARGE\)\)/, "28 jours seulement : un arrêt à cheval sur la fenêtre passerait inaperçu");
  });

  await test("lecture ratée : rien n'est envoyé, l'échec va au journal, les marques d'avant sont gardées", async () => {
    const avant = { seancePrevenue: { jour: J, apres: "Repos" }, chargeAlerteLe: decaleJour(J, -2) };
    for (const rep of <Record<string, { data: unknown; error: unknown }>[]>[{ profiles: { data: null, error: { code: "500", message: "panne" } } }, { profiles: PROFIL(true), workouts: { data: null, error: { code: "500", message: "panne" } } }]) {
      const { admin, lues } = fausseBase(rep);
      const e = envois();
      const marques = await alertesDuCoach(admin, { userId: "u", jour: J, maintenant: MIDI, changeDuJour: CHANGE, etatAvant: avant, envoyer: e.envoyer });
      assert.equal(e.faits.length, 0);
      assert.ok(lues.includes("error_logs"), "échec muet");
      assert.deepEqual(marques, avant);
    }
    assert.deepEqual(marquesDe({ chargeAlerteLe: J, autre: 1 }), { chargeAlerteLe: J });
  });

  await test("aucune donnée de santé dans le texte (Apple le lit), 5 langues", () => {
    assert.deepEqual(Object.keys(TEXTES_ALERTES).sort(), ["de", "en", "es", "fr", "pt"]);
    const sante = /VFC|HRV|sommeil|sleep|Schlaf|sueño|sono|nuit|night|Nacht|noche|noite|cardiaque|heart|douleur|pain|ACWR|ratio/i;
    for (const t of Object.values(TEXTES_ALERTES)) for (const s of Object.values(t)) assert.doesNotMatch(s, sante, `« ${s} »`);
  });

  // 01/01/2027 : le test du dessus ne lit que les phrases fixes ; le titre de la séance, inséré
  // dedans, vient du plan. On passe donc les VRAIS titres, dans les 5 langues, par les 3 sorties.
  const LANGS5 = ["fr", "en", "de", "es", "pt"] as const;
  const SENSIBLES = LANGS5.map((l) => ({ l, seances: [{ type: "Récup", titre: TITRES_KINE[l] }, { type: "Marche/course", titre: GARDES_T[l].essaiTitre(1, 4) }] }));

  await test("aucun titre du plan dans la notification « séance changée », de jour comme au premier passage du matin", async () => {
    for (const { l, seances: cas } of SENSIBLES) for (const { type, titre } of cas) {
      const attendu = TEXTES_ALERTES[l].seanceCorps.replace("{titre}", nomNeutre(type, l));
      const { admin } = fausseBase({ profiles: PROFIL(true, l), workouts: { data: seances(false), error: null } });
      const e = envois();
      await alertesDuCoach(admin, { userId: "u", jour: J, maintenant: MIDI, changeDuJour: { ...CHANGE, apres: titre }, typesDuJour: [type], etatAvant: {}, envoyer: e.envoyer });
      assert.deepEqual(e.faits.map((f) => f.body), [attendu], `${l} : ${titre}`);
      const nuit = fausseBase({ profiles: PROFIL(true, l), workouts: { data: [], error: null }, notifications: { data: [{ id: "e", title: titre, data: { sessionType: type, i18n: { [l]: { title: titre } } } }], error: null } });
      const e2 = envois();
      await envoyerSeanceEnAttente(nuit.admin, { userId: "u", ligneId: "e", etat: { at: "x", premium: true, fuseau: "Europe/Paris", seanceEnAttente: { jour: J, avant: "Seuil" } }, maintenant: MIDI, envoyer: e2.envoyer });
      assert.deepEqual(e2.faits.map((f) => f.body), [attendu], `${l}, annonce du matin : ${titre}`);
    }
  });

  await test("aucun titre du plan dans l'objet ni l'aperçu de l'e-mail (l'objet est aussi le titre de la notification)", () => {
    const demain = decaleJour(aujourdhui(FUSEAU_DEFAUT), 1);
    for (const { l, seances: cas } of SENSIBLES) for (const { type, titre } of cas) {
      const m = buildPlanReadyEmail({ lang: l, firstName: "Lea", lastSession: null, objective: null, appUrl: "https://exemple.test",
        days: [{ date: demain, type, title: titre, detail: "", i18n: { [l]: { title: titre } } }] });
      assert.ok(m.subject.endsWith(nomNeutre(type, l)), `${l} : ${m.subject}`);
      assert.ok(!m.subject.includes(titre));
      // Le titre reste dans le corps du message, une seule fois : le tableau des jours à venir.
      assert.equal(m.html.split(titre).length - 1, 1, `${l} : le titre est aussi dans l'aperçu ou l'objet du HTML`);
    }
  });

  await test("le nom neutre : le repos se dit, un type inconnu devient « Séance », deux fois le même nom ne se répète pas", () => {
    assert.deepEqual(LANGS5.map((l) => nomNeutre("Repos", l)), ["Repos", "Rest", "Ruhetag", "Descanso", "Descanso"]);
    for (const t of ["Footing encadré", "", null, undefined, "constructor"]) assert.equal(nomNeutre(t, "fr"), "Séance", String(t));
    assert.equal(nomsNeutres(["Endurance", "Seuil"], "fr"), "Footing + Séance au seuil");
    assert.equal(nomsNeutres(["Endurance", "Endurance"], "fr"), "Footing");
    assert.equal(nomsNeutres([], "fr"), "Séance");
    const coach = sansCommentaires(readFileSync("src/lib/ai/autoCoach.ts", "utf8"));
    assert.match(coach, /typesDuJour: aEcrire\.filter\(\(d\) => d\.date === today\)\.map\(\(d\) => d\.type\),/, "la notification ne reçoit plus le type de la séance");
  });

  await test("câblage : Premium et essai, passages automatiques, marques recopiées dans l'état", () => {
    const coach = sansCommentaires(readFileSync("src/lib/ai/autoCoach.ts", "utf8"));
    assert.match(coach, /const marquesAlertes = premium && !dayZeroFrozen && opts\.alertes === true && !ePrevState\s*\? await alertesDuCoach\(/, "les alertes doivent être réservées au Premium, aux passages automatiques, et à un état précédent lu");
    assert.match(coach, /const \{ data: prevState, error: ePrevState \} = await admin\.from\("notifications"\)/);
    // Qui pose `alertes` : la synchro (séance nouvelle) et le plan du matin, PERSONNE d'autre.
    const synchro = sansCommentaires(readFileSync("src/lib/intervals/syncAndCoach.ts", "utf8"));
    assert.equal((synchro.match(/alertes: true/g) ?? []).length, 2, "la synchro et le plan du matin posent `alertes`");
    assert.match(synchro, /notify: true, alertes: true \}\);/);
    assert.match(synchro, /parLaNuit: true, alertes: true \}\);/);
    const { readdirSync, statSync } = require("node:fs") as typeof import("node:fs");
    const tous = (d: string): string[] => readdirSync(d).flatMap((n) => { const f = `${d}/${n}`; return statSync(f).isDirectory() ? tous(f) : /\.tsx?$/.test(n) ? [f] : []; });
    const poseurs = tous("src").filter((f) => /alertes:\s*true/.test(sansCommentaires(readFileSync(f, "utf8"))));
    assert.deepEqual(poseurs, ["src/lib/intervals/syncAndCoach.ts"], "une action du coureur (VMA, lactate…) ne doit pas déclencher d'alerte sur le téléphone");
    assert.match(coach, /: marquesDe\(prevState\?\.data\);/, "sans alerte, les marques d'avant doivent être recopiées");
    assert.match(coach, /const stateData = \{\s*at: new Date\(\)\.toISOString\(\), days: rows\.length, pushed,\s*\.\.\.marquesAlertes,/);
  });

  console.log(`\nalertes-coach : ${passed} réussi(s), ${fails.length} échec(s)`);
  if (fails.length) process.exit(1);
})();
