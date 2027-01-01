/**
 * LE TOUT PREMIER TEST VMA LIT LA FATIGUE DU JOUR (29/12/2026). Coureur sans VMA mesurée, nuit de 4 h 50 : « 6 min À FOND » restait
 * au matin même, et la nuit reçue après le passage de 5 h ne relançait rien. Rejoué sur le coach entier, base en mémoire :
 *  · premier jour de fatigue : le test passe au lendemain ;
 *  · fatigue qui dure : le coureur reçoit son plan, le test attend, sa saisie reste ouverte ;
 *  · une nuit normale : rien ne change.
 *
 *   npx tsx tests/premier-test-fatigue.test.ts
 */
process.env.TZ = "UTC";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test, horloge, Vraie, conclure } from "./aides/rejeu-coach";
import { autoCoachForUser, fatigueDuTest } from "@/lib/ai/autoCoach";
import { replanSiNuitArrivee } from "@/lib/intervals/syncAndCoach";
import { testVmaAEviterDe, testAttendLeReposDe } from "@/lib/health/testVmaAEviter";
import { decaleJour } from "@/lib/streak/compute";

type Ligne = Record<string, unknown>;
/** Base en mémoire qui ÉCRIT aussi : le coach de bout en bout, sans montre ni réseau. */
let n = 1; // commun à toutes les bases : recréé à chaque passage, une ligne réécrite reprenait le même identifiant et ne se voyait pas
function base(t: Record<string, Ligne[]>, panne?: string) {
  return { auth: { admin: { getUserById: async () => ({ data: { user: { user_metadata: {} } }, error: null }) } }, from(nom: string) {
    t[nom] ??= []; const f: ((x: Ligne) => boolean)[] = [], tri: [string, boolean][] = []; let enPanne = false; let lim = Infinity, op = "select", charge: unknown = null; const q: Record<string, unknown> = {};
    const lire = (x: Ligne, c: string) => (c.startsWith("data->>") ? (x.data as Ligne | undefined)?.[c.slice(7)] : x[c]);
    for (const m of ["select", "not", "ilike", "or"]) q[m] = () => q;
    q.is = (c: string, v: unknown) => { f.push((x) => (lire(x, c) ?? null) === v); return q; };
    q.eq = (c: string, v: unknown) => { if ((c === "type" || c === "data->>sessionType") && v === panne) enPanne = true; f.push((x) => lire(x, c) === v || (nom !== "notifications" && lire(x, c) === undefined)); return q; };
    q.neq = (c: string, v: unknown) => { f.push((x) => lire(x, c) !== v); return q; }; q.in = (c: string, v: unknown[]) => { f.push((x) => v.includes(lire(x, c))); return q; };
    const borne = (ok: (a: string, b: string) => boolean) => (c: string, v: unknown) => { f.push((x) => lire(x, c) != null && ok(String(lire(x, c)), String(v))); return q; };
    q.gte = borne((a, b) => a >= b); q.lte = borne((a, b) => a <= b); q.gt = borne((a, b) => a > b); q.lt = borne((a, b) => a < b);
    q.order = (c: string, o?: { ascending?: boolean }) => { tri.push([c, o?.ascending !== false]); return q; }; q.limit = (k: number) => { lim = k; return q; };
    q.insert = q.upsert = (x: unknown) => { op = "insert"; charge = x; return q; }; q.update = (x: unknown) => { op = "update"; charge = x; return q; }; q.delete = () => { op = "delete"; return q; };
    const fait = () => {
      if (op === "insert") { const l = [charge].flat().map((x) => ({ id: `n${n++}`, created_at: new Date().toISOString(), ...(x as Ligne) })); t[nom].push(...l); return l; }
      let l = t[nom].filter((x) => f.every((g) => g(x)));
      if (op === "delete") { t[nom] = t[nom].filter((x) => !l.includes(x)); return l; }
      if (op === "update") { l.forEach((x) => Object.assign(x, charge)); return l; }
      for (const [c, a] of [...tri].reverse()) l = [...l].sort((x, y) => String(lire(x, c) ?? "").localeCompare(String(lire(y, c) ?? "")) * (a ? 1 : -1));
      return l.slice(0, lim);
    };
    const PANNE = { data: null, error: { code: "57014", message: "panne" } };
    q.single = q.maybeSingle = async () => (enPanne ? PANNE : { data: fait()[0] ?? null, error: null });
    q.then = (ok: (v: unknown) => unknown, ko: (e: unknown) => unknown) => Promise.resolve(enPanne ? PANNE : { data: fait(), error: null }).then(ok, ko);
    return q;
  } } as never;
}

const course = (date: string, km: number): Ligne => ({ id: `w${date}`, user_id: "u", date, type: "easy", sport: "run", distance_km: km, duration_seconds: km * 330, avg_hr: 135, max_hr: 150, tss: km * 5, hr_zone_seconds: [km * 170, km * 150, km * 10, 0, 0] });
const LUNDI = "2026-12-21", J = (k: number) => decaleJour(LUNDI, k);
const nuit = (date: string, min: number, score: number): Ligne => ({ user_id: "u", date, total_sleep_min: min, sleep_score: score });
/** Aucune VMA mesurée, compte à l'essai, bonnes nuits jusqu'à la veille de LUNDI. `km` : sortie type, 0 = sans historique. */
function nouveau(km: number, notifications: Ligne[] = []): Record<string, Ligne[]> {
  const workouts: Ligne[] = [], semaine = [2 * km, 0, km, 0, km, 0, km];
  for (let k = 2; k <= 84; k++) { const d = J(-k), x = semaine[new Vraie(`${d}T12:00:00Z`).getUTCDay()]; if (x) workouts.push(course(d, x)); }
  return { workouts, notifications: [...notifications], performance_baselines: [], hrv_data: [], sleep_data: Array.from({ length: 30 }, (_, k) => nuit(J(-1 - k), 450, 84)),
    profiles: [{ id: "u", preferred_language: "fr", full_name: "Camille", age: 32, gender: "male", weight_kg: 68, height_cm: 178, max_hr: 188, resting_hr: 50, days_per_week: 4, available_days: [0, 2, 4, 6], health_conditions: [], injury_zones: [], health_declared: true, running_years: 8, created_at: "2026-12-19T08:00:00Z" }] };
}
const a = (instant: string) => horloge(Vraie.parse(instant));
const passe = async (t: Record<string, Ligne[]>, plus: object = {}, panne?: string) => { const r = await autoCoachForUser(base(t, panne), { userId: "u", notify: false, ...plus } as never); assert.ok(r.processed, r.reason); return r; };
const seances = (t: Record<string, Ligne[]>) => t.notifications.filter((x) => x.type === "coach_session").map((x) => x.data as Ligne);
const tests = (t: Record<string, Ligne[]>) => seances(t).filter((d) => d.sessionType === "Test").map((d) => String(d.date));
const attentes = (t: Record<string, Ligne[]>) => seances(t).filter((d) => d.attenteTest === true).map((d) => String(d.date));
const jourLu = () => new Date().toISOString().slice(0, 10);
const etat = (t: Record<string, Ligne[]>) => { const l = t.notifications.filter((x) => x.type === "auto_coach_state"); assert.equal(l.length, 1, "un seul état"); return l[0].data as Ligne; };
const lu = (t: Record<string, Ligne[]>) => ({ data: { data: etat(t) } });

conclure(async () => {
  for (const [nom, km] of [["coureur habitué", 7], ["sans historique", 0]] as const) {
    await test(`${nom}, une nuit de 5 h 30 : le test passe au lendemain, puis se pose ; une bonne nuit ne change rien`, async () => {
      for (const [min, score, attendu] of [[330, 55, J(1)], [450, 84, J(0)]] as const) {
        const t = nouveau(km); t.sleep_data.unshift(nuit(J(0), min, score));
        a(`${J(0)}T07:00:00Z`); await passe(t);
        assert.deepEqual(tests(t), [attendu], `nuit de ${min} min`); assert.deepEqual(attentes(t), attendu === J(1) ? [J(0)] : [], "le jour d'attente n'est pas vide"); assert.equal(seances(t).length, 1 + attentes(t).length, "le premier jour, rien d'autre que le test et l'attente");
        assert.equal(testAttendLeReposDe(lu(t), jourLu()), attendu === J(1)); assert.equal(testVmaAEviterDe({ data: [] }, lu(t)), false, "la saisie du test se ferme");
        // Un second passage le même jour ne compte pas pour un deuxième jour de fatigue.
        a(`${J(0)}T09:00:00Z`); await passe(t); assert.deepEqual(tests(t), [attendu], "second passage"); assert.equal(attentes(t).length, attendu === J(1) ? 1 : 0, "une seule ligne d'attente");
        t.sleep_data.unshift(nuit(J(1), 450, 84)); a(`${J(1)}T07:00:00Z`); await passe(t);
        assert.deepEqual(tests(t).filter((d) => d >= J(1)), [J(1)], "reposé, le test est là"); assert.equal(testAttendLeReposDe(lu(t), jourLu()), false);
      }
    });

    await test(`${nom}, la fatigue dure : un plan au lieu d'un calendrier vide, la saisie ouverte, puis le test revient`, async () => {
      const t = nouveau(km); t.profiles[0].subscription_tier = "elite"; // sans fin d'essai au milieu
      // Il garde ses sorties, le soir : sans elles, une autre règle (reprise, retour du volume) prendrait le relais.
      const court = (k: number) => { if (km && [1, 3, 5].includes(k)) t.workouts.push(course(J(k), km)); };
      for (let k = 0; k < 5; k++) {
        a(`${J(k)}T04:00:00Z`); await passe(t);
        t.sleep_data.unshift(nuit(J(k), 330, 55)); a(`${J(k)}T08:00:00Z`); await passe(t);
        assert.ok(!tests(t).includes(J(k)), `jour ${k} : « 6 min à fond » après une mauvaise nuit`);
        assert.equal(testAttendLeReposDe(lu(t), jourLu()), true, `jour ${k}`); assert.equal(testVmaAEviterDe({ data: [] }, lu(t)), false, "la saisie du test se ferme");
        if (k > 0) { assert.deepEqual(tests(t), [], `jour ${k}`); assert.ok(seances(t).filter((d) => String(d.date) >= J(k)).length >= 2, `jour ${k} : aucun plan`); }
        court(k);
      }
      for (let k = 5; k < 8; k++) { t.sleep_data.unshift(nuit(J(k), 450, 84)); a(`${J(k)}T08:00:00Z`); await passe(t); court(k); }
      assert.deepEqual(tests(t).filter((d) => d >= J(7)), [J(7)], "trois bonnes nuits : le test revient"); assert.equal(testAttendLeReposDe(lu(t), jourLu()), false);
    });
  }

  await test("la nuit reçue après le passage de 5 h relance le coach, une seule fois ; après 20 h, plus rien ne bouge", async () => {
    for (const [heure, min, attendu] of [["09", 330, J(1)], ["15", 330, J(1)], ["09", 450, J(0)], ["21", 330, J(0)]] as const) {
      const t = nouveau(7); a(`${J(0)}T04:00:00Z`); await passe(t);
      assert.deepEqual(tests(t), [J(0)]); assert.equal(etat(t).nuitAttendue, J(0), "la nuit n'est pas attendue"); assert.equal(etat(t).at, undefined, "`at` retiendrait la replanification après la saisie");
      const relance = async () => replanSiNuitArrivee(base(t) as never, { userId: "u", maintenant: new Date() });
      assert.equal((await relance()).replanned, false, "aucune nuit : rien à refaire");
      t.sleep_data.unshift(nuit(J(0), min, min < 360 ? 55 : 84)); a(`${J(0)}T${heure}:00:00Z`);
      assert.equal((await relance()).replanned, heure !== "21", `à ${heure} h`); assert.deepEqual(tests(t), [attendu], `nuit de ${min} min reçue à ${heure} h`);
      assert.equal((await relance()).replanned, false, "une seule fois par nuit");
    }
  });

  await test("après plusieurs jours de fatigue, une bonne nuit reçue à 15 h ne remplace pas la séance du jour par le test ; reçue à 9 h, si", async () => {
    for (const [mauvaises, heure] of [[2, "15"], [3, "15"], [5, "15"], [3, "09"]] as const) {
      const t = nouveau(7); t.profiles[0].subscription_tier = "elite";
      const court = (k: number) => { if ([1, 3, 5].includes(k)) t.workouts.push(course(J(k), 7)); };
      const duJour = (k: number) => JSON.stringify(seances(t).filter((d) => d.date === J(k)).map((d) => [d.sessionType, d.subtitle]));
      let k = 0;
      for (; k < mauvaises; k++) { a(`${J(k)}T04:00:00Z`); await passe(t); t.sleep_data.unshift(nuit(J(k), 330, 55)); a(`${J(k)}T08:00:00Z`); await passe(t); court(k); }
      // Les nuits redeviennent bonnes, chacune reçue l'après-midi : aucun jour ne se durcit.
      for (; k < mauvaises + 3; k++) {
        a(`${J(k)}T04:00:00Z`); await passe(t); const avant = duJour(k), testPrevu = tests(t).includes(J(k));
        if (k === mauvaises) assert.equal(testPrevu, false, "aucun signe du matin : le test ne revient pas à 4 h");
        t.sleep_data.unshift(nuit(J(k), 450, 84)); a(`${J(k)}T${heure}:00:00Z`);
        await autoCoachForUser(base(t), { userId: "u", notify: false, parLaNuit: true } as never);
        if (heure === "15" && !testPrevu) { assert.equal(tests(t).includes(J(k)), false, `${mauvaises} mauvaises nuits, jour ${k} : test posé à 15 h`); assert.equal(duJour(k), avant, `jour ${k} : séance changée`); assert.equal(testVmaAEviterDe({ data: [] }, lu(t)), false);
          // Un passage lancé autrement le même après-midi (bilan, séance d'hier importée tard) n'y change rien non plus.
          for (const h of ["16", "21"]) { a(`${J(k)}T${h}:00:00Z`); await passe(t); assert.equal(tests(t).includes(J(k)), false, `${mauvaises} mauvaises nuits, jour ${k} : test posé à ${h} h`); assert.equal(testAttendLeReposDe(lu(t), jourLu()), true); } }
        court(k);
      }
      // Deux nuits encore courtes sur trois gardent la forme orange un jour de plus ; ensuite, il revient, et pas plus tard.
      assert.ok(tests(t).some((d) => d >= J(mauvaises) && d <= J(mauvaises + 2)), `${mauvaises}, ${heure} h : le test ne revient pas`);
    }
  });

  await test("nuit corrigée à 15 h le premier jour : le test annoncé pour demain reste demain", async () => {
    const t = nouveau(7); t.sleep_data.unshift(nuit(J(0), 330, 55)); a(`${J(0)}T08:00:00Z`); await passe(t); assert.deepEqual(tests(t), [J(1)]);
    Object.assign(t.sleep_data[0], { total_sleep_min: 450, sleep_score: 84 }); a(`${J(0)}T15:00:00Z`); await passe(t, { parLaNuit: true });
    assert.deepEqual(tests(t), [J(1)]); assert.deepEqual(attentes(t), [J(0)]); assert.equal(seances(t).length, 2);
  });

  await test("inscription l'après-midi : le test se pose aujourd'hui ; et sur une lecture en panne, le plan en place ne bouge pas", async () => {
    const t = nouveau(0); t.sleep_data.unshift(nuit(J(0), 450, 84)); a(`${J(0)}T16:00:00Z`); await passe(t); assert.deepEqual(tests(t), [J(0)]);
    await passe(t); assert.deepEqual(tests(t), [J(0)], "second passage");
    const avant = JSON.stringify(t.notifications.filter((x) => x.type !== "error_logs"));
    for (const panne of ["auto_coach_state", "coach_session"]) {
      const x = await autoCoachForUser(base(t, panne), { userId: "u", notify: false } as never); assert.equal(x.processed, false, panne);
      assert.equal(JSON.stringify(t.notifications.filter((x) => x.type !== "error_logs")), avant, panne);
    }
  });

  await test("loin de Paris, le passage de nuit tombe l'après-midi ou le soir : le test arrive quand même au calendrier, la séance du jour reste", async () => {
    // 3 h 30 UTC : 23 h 30 la veille en Guadeloupe, 14 h 30 le jour même à Nouméa. Aucune nuit reçue, aucun autre passage.
    for (const [fuseau, decalage] of [["America/Guadeloupe", -1], ["Pacific/Noumea", 0]] as const) for (const type of ["Endurance", "Sortie longue"]) {
      const jour = (k: number) => J(k + decalage);
      const t = nouveau(7, [0, 1, 2].map((k) => ({ id: `s${k}`, user_id: "u", type: "coach_session", title: type, body: "", read: false, created_at: `${J(-3)}T04:00:00Z`, data: { date: jour(k), sessionType: k ? "Endurance" : type, tags: [] } })));
      t.sleep_data = []; t.notifications.push({ id: "f", user_id: "u", type: "fuseau_coureur", created_at: `${J(-3)}T04:00:00Z`, data: { tz: fuseau } });
      a(`${J(0)}T03:30:00Z`); await passe(t);
      assert.equal(etat(t).fuseau, fuseau, "précondition : fuseau du coureur lu"); assert.equal(etat(t).jourPlan, jour(0), "précondition : son jour");
      assert.deepEqual(seances(t).filter((d) => d.date === jour(0)).map((d) => d.sessionType), [type], `${fuseau} : séance du jour changée`);
      assert.deepEqual(tests(t), [jour(type === "Endurance" ? 1 : 2)], `${fuseau}, ${type} : test absent`);
      // Nuits suivantes, toujours à la même heure : le test ne recule pas de jour en jour.
      const prevu = tests(t)[0];
      for (let k = 1; jour(k) <= prevu; k++) { a(`${J(k)}T03:30:00Z`); await passe(t); assert.equal(tests(t).length, 1); assert.ok(tests(t)[0] <= prevu, `${fuseau}, ${type}, nuit ${k} : test repoussé au ${tests(t)[0]}`); }
    }
  });

  await test("après 14 h, la séance dure du jour reste, sauf au lendemain d'une séance dure courue ou un jour bloqué", async () => {
    const seance = (k: number, type: string) => ({ id: `d${k}`, user_id: "u", type: "coach_session", title: type, body: "", read: false, created_at: `${J(-3)}T04:00:00Z`, data: { date: J(k), sessionType: type, tags: [] } });
    const bloque = { id: "b", user_id: "u", type: "jour_bloque", created_at: `${J(-1)}T08:00:00Z`, data: { date: J(0) } };
    for (const [nom, plus, dureHier, reste, test1] of [["seule", [], false, ["VMA"], J(2)], ["lendemain d'une VMA", [], true, ["Repos"], J(1)], ["jour bloqué", [bloque], false, [], J(1)]] as const) {
      const t = nouveau(7, [seance(-1, dureHier ? "VMA" : "Endurance"), seance(0, "VMA"), seance(2, "Endurance"), ...plus]);
      t.workouts = [course(J(-1), 7), ...t.workouts.filter((w) => w.date !== J(-1))]; t.sleep_data.unshift(nuit(J(0), 450, 84));
      a(`${J(0)}T15:00:00Z`); await passe(t);
      assert.deepEqual(seances(t).filter((d) => d.date === J(0)).map((d) => d.sessionType), reste, `${nom} : séance du jour`); assert.deepEqual(tests(t), [test1], nom);
    }
  });

  await test("en attendant le test : une ligne lue, dans les cinq langues, sans date ni footing proposé", async () => {
    const ligne = (t: Record<string, Ligne[]>) => t.notifications.find((x) => (x.data as Ligne)?.attenteTest === true)!;
    const t = nouveau(7); t.sleep_data.unshift(nuit(J(0), 330, 55)); a(`${J(0)}T07:00:00Z`); await passe(t);
    const l = ligne(t), d = l.data as Ligne; assert.equal(l.read, true, "elle ne s'annonce pas"); assert.equal(l.title, "Repos"); assert.equal(d.sessionType, "Repos");
    const i18n = d.i18n as Record<string, Ligne>; for (const k of ["en", "de", "es", "pt"]) for (const c of ["title", "subtitle", "why"]) assert.ok(String(i18n[k][c]).length > 3 && i18n[k][c] !== (c === "title" ? l.title : d[c]), `${k}.${c}`);
    for (const x of [{ ...d, title: l.title }, ...Object.values(i18n)]) assert.doesNotMatch(`${x.title} ${x.subtitle} ${x.why}`, /footing|\brun\b|locker|trote|rodaje|corrida|\d+ (min|km|à|to|bis|a) |demain|tomorrow|morgen|mañana|amanhã|aujourd|today|heute|\bhoy\b|\bhoje\b/i);
    // Le test déjà lu ne se réannonce pas parce qu'une ligne d'attente a été écrite après lui.
    ligne(t).created_at = `${J(0)}T07:00:01Z`; // l'horloge figée leur donnait la même heure
    t.notifications.find((x) => (x.data as Ligne)?.testVma)!.read = true; a(`${J(0)}T09:00:00Z`); await passe(t);
    assert.equal(t.notifications.find((x) => (x.data as Ligne)?.testVma)!.read, true, "le test se réannonce à chaque passage");
  });

  await test("séance dure hier, forme bonne : l'accueil dit que le test attend, puis l'annonce le jour venu", async () => {
    const t = nouveau(7, [{ id: "v", user_id: "u", type: "coach_session", title: "VMA", body: "", read: true, created_at: `${J(-2)}T04:00:00Z`, data: { date: J(-1), sessionType: "VMA", tags: [] } }]);
    t.workouts = [course(J(-1), 7), ...t.workouts.filter((w) => w.date !== J(-1))]; t.sleep_data.unshift(nuit(J(0), 450, 84));
    a(`${J(0)}T07:00:00Z`); await passe(t); assert.deepEqual(tests(t), [J(1)]); assert.deepEqual(attentes(t), [J(0)]);
    assert.equal((etat(t).testFatigue as Ligne | undefined)?.actif ?? false, false, "témoin : aucune fatigue"); assert.equal(testAttendLeReposDe(lu(t), J(0)), true);
    assert.equal(testAttendLeReposDe(lu(t), J(1)), false, "le jour du test, avant tout passage"); assert.equal(testVmaAEviterDe({ data: [] }, lu(t)), false, "la saisie reste ouverte");
    // Un footing facile enregistré dans la journée ne fait pas oublier la séance dure de la veille.
    t.workouts.push(course(J(0), 4)); a(`${J(0)}T10:00:00Z`); await passe(t); assert.deepEqual(tests(t), [J(1)]); assert.equal(testAttendLeReposDe(lu(t), J(0)), true, "après une activité du jour"); assert.deepEqual(attentes(t), [J(0)]);
    t.sleep_data.unshift(nuit(J(1), 450, 84)); a(`${J(1)}T07:00:00Z`); await passe(t); assert.deepEqual(tests(t), [J(1)]); assert.equal(etat(t).testPoseLe, undefined);
  });

  await test("la montre n'envoie plus de nuit après deux jours de fatigue : un jour de prudence, puis le test", async () => {
    const t = nouveau(7); t.profiles[0].subscription_tier = "elite";
    for (const k of [0, 1]) { t.sleep_data.unshift(nuit(J(k), 330, 55)); a(`${J(k)}T08:00:00Z`); await passe(t); }
    t.workouts.push(course(J(1), 7)); t.sleep_data = t.sleep_data.filter((x) => String(x.date) < J(0));
    a(`${J(2)}T04:00:00Z`); await passe(t); assert.deepEqual(tests(t), []); assert.equal(testAttendLeReposDe(lu(t), jourLu()), true);
    a(`${J(3)}T04:00:00Z`); await passe(t); assert.deepEqual(tests(t), [J(3)]);
  });

  await test("un passage lancé autrement une fois la nuit reçue ne laisse pas la nuit « attendue »", async () => {
    const t = nouveau(7); a(`${J(0)}T04:00:00Z`); await passe(t); assert.equal(etat(t).nuitAttendue, J(0));
    t.sleep_data.unshift(nuit(J(0), 450, 84)); a(`${J(0)}T09:00:00Z`); await passe(t); assert.equal(etat(t).nuitAttendue, undefined);
  });

  await test("le bilan du matin franc compte comme une nuit courte ; le footing déjà prévu ce jour-là reste, une séance dure non", async () => {
    const bilan: Ligne = { id: "b", user_id: "u", type: "bilan_matin", created_at: `${J(0)}T06:00:00Z`, data: { date: J(0), fatigue: 5, jambes: 2, stress: 1 } };
    for (const [type, garde] of [["Endurance", true], ["VMA", false]] as const) {
      const t = nouveau(7, [bilan, { id: "s", user_id: "u", type: "coach_session", title: type, body: "", read: false, created_at: `${J(-1)}T04:00:00Z`, data: { date: J(0), sessionType: type, tags: [] } }]);
      t.sleep_data.unshift(nuit(J(0), 450, 84)); a(`${J(0)}T07:00:00Z`); await passe(t);
      assert.deepEqual(tests(t), [J(1)]); assert.equal(seances(t).some((d) => d.date === J(0) && d.sessionType === type), garde, type);
    }
  });

  await test("le compte des jours : la veille est retenue avant l'arrivée de la nuit, un jour sans fatigue l'efface", () => {
    const fatigue = { readiness: { level: "orange" } }, rien = { readiness: { level: "jaune" } };
    assert.deepEqual(fatigueDuTest(null, J(0), fatigue), { depuis: J(0), le: J(0), actif: true });
    assert.deepEqual(fatigueDuTest({ depuis: J(0), le: J(0), actif: true }, J(1), rien), { depuis: J(0), le: J(0), actif: false });
    assert.deepEqual(fatigueDuTest({ depuis: J(0), le: J(0), actif: false }, J(1), fatigue), { depuis: J(0), le: J(1), actif: true });
    assert.equal(fatigueDuTest({ depuis: J(0), le: J(0), actif: true }, J(2), rien), null);
    assert.deepEqual(fatigueDuTest({ depuis: J(0), le: J(0), actif: true }, J(2), { readiness: { level: "rouge" } })?.depuis, J(2));
    assert.equal(fatigueDuTest(undefined, J(0), rien), null); assert.equal(fatigueDuTest(null, J(0), { bilanMatin: { allege: true } })?.actif, true);
  });

  await test("le bandeau dit que le test attend, dans les cinq langues, et Enregistrer aussi", () => {
    const b = readFileSync("src/components/dashboard/TestVmaBanner.tsx", "utf8"), bloc = b.slice(b.indexOf("const ATTEND"), b.indexOf("export function TestVmaBanner"));
    for (const [l, mot] of [["fr", "fatigue"], ["en", "fatigue"], ["de", "Müdigkeit"], ["es", "fatiga"], ["pt", "fadiga"]]) assert.match(bloc, new RegExp(`${l}: \\{ titre: "[^"]+", intro: "[^"]*${mot}`));
    assert.match(b, /attend \? ATTEND\[lang\]/);
    assert.match(readFileSync("src/app/dashboard/ghost-runner/page.tsx", "utf8"), /testAttend = testAttendLeReposDe\(etatCoach, jourCoureur\)/);
  });
});
