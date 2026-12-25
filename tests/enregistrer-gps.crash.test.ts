/**
 * CRASH-TESTS DE L'ÉCRAN « ENREGISTRER » (GPS) — 16/12/2026.
 *
 * Ce qui a été TROUVÉ en les écrivant, et qui est figé ici :
 *
 *  1. La MARCHE ne comptait rien sur le web : ~1 point par seconde, 1,4 m par pas, sous le seuil
 *     de 2 m, et l'ancre avançait quand même (les marches d'une marche-course disparaissaient).
 *  2. Un trou de signal (écran verrouillé, tunnel) effaçait la distance : le point suivant, à plus
 *     de 80 m, était jeté ET devenait l'ancre. Et 79 m en 1 s (285 km/h) était compté.
 *  3. Une démo (pas de GPS en 8 s) se prolongeait en vraie course : ses kilomètres SIMULÉS
 *     étaient gardés au premier vrai point, puis enregistrés comme une mesure.
 *  4. Un refus de localisation ne se disait qu'en pastille grise « démo » ; un signal perdu
 *     laissait « GPS actif » à l'écran ; une séance trop courte disparaissait sans un mot.
 *  5. La séance était datée du jour de RÉCEPTION à Paris : une sortie gardée hors ligne et
 *     envoyée le lendemain changeait de jour.
 *  6. La route gardait les 500 PREMIERS points du tracé : une heure de course s'arrêtait sur la
 *     carte au bout de huit minutes. Son échec d'écriture n'allait pas dans error_logs.
 *  7. Trois PANNES du serveur (5xx) jetaient une course de la file hors ligne, sans un mot.
 *
 *   npx tsx tests/enregistrer-gps.crash.test.ts
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  avancerGps, classerErreurGps, signalPerdu, echantillonnerTrace, seuilMouvement, haversineM,
  ETAT_INITIAL, VITESSE_MAX_MPS, SIGNAL_PERDU_MS, POINTS_TRACE_MAX, type EtatGps, type PointGps,
} from "../src/lib/enregistrer/gps";
import { envoyerAttente, mettreEnAttente, lireAttente, reponseEnvoi, sauverEnCours, lireEnCours, effacerEnCours, oublierCoursesEnMemoire } from "../src/lib/courses/horsLigne";
import { prendreVerrou, courseAilleurs } from "../src/lib/courses/verrouCourse";

let passed = 0; const fails: string[] = [];
function test(nom: string, fn: () => void | Promise<void>) {
  return Promise.resolve().then(fn).then(
    () => { passed++; console.log("  OK " + nom); },
    (e) => { fails.push(`${nom} — ${(e as Error).message}`); console.log("  ✗ " + nom + "\n      " + (e as Error).message); });
}
const codeNu = (p: string) => readFileSync(p, "utf8").replace(/\/\*[\s\S]*?\*\//g, "")
  .split("\n").map((l) => l.replace(/(^|[^:])\/\/.*$/, "$1")).join("\n");

/** Un trajet rectiligne vers le nord : `n` points espacés de `pasM` mètres toutes les `dtS` secondes. */
const MPERDEG = 111_195;
function trajet(n: number, pasM: number, dtS: number, depart = { lat: 45.0, lng: 4.0, t: 1_000_000 }, accuracy = 5): PointGps[] {
  return Array.from({ length: n }, (_, i) => ({ lat: depart.lat + (i * pasM) / MPERDEG, lng: depart.lng, accuracy, time: depart.t + i * dtS * 1000 }));
}
function rejouer(points: PointGps[], etat: EtatGps = ETAT_INITIAL) {
  let m = 0; const motifs: string[] = [];
  for (const p of points) { const r = avancerGps(etat, p); etat = r.etat; m += r.metres; motifs.push(r.motif); }
  return { metres: m, etat, motifs };
}

(async () => {
  console.log("\nFiltre de distance (lib/enregistrer/gps)");

  await test("la MARCHE compte : 1,4 m/s à un point par seconde pendant 100 s ≈ 140 m (l'ancien filtre comptait 0)", () => {
    const { metres } = rejouer(trajet(101, 1.4, 1));
    assert.ok(metres > 130 && metres <= 141, `${metres.toFixed(1)} m comptés pour 140 m marchés`);
  });

  await test("le footing compte au mètre près (3 m/s, 1 point/s, 10 min ≈ 1 800 m)", () => {
    const { metres } = rejouer(trajet(601, 3, 1));
    assert.ok(Math.abs(metres - 1800) < 5, `${metres.toFixed(1)} m pour 1 800 m`);
  });

  await test("immobile, la dérive du GPS ne fabrique pas de distance (±2 m autour d'un point, 5 min)", () => {
    const pts: PointGps[] = Array.from({ length: 300 }, (_, i) => ({
      lat: 45 + (Math.sin(i * 1.7) * 2) / MPERDEG, lng: 4 + (Math.cos(i * 2.3) * 2) / (MPERDEG * Math.cos(45 * Math.PI / 180)),
      accuracy: 5, time: 1_000_000 + i * 1000,
    }));
    const { metres } = rejouer(pts);
    assert.ok(metres < 10, `${metres.toFixed(1)} m inventés à l'arrêt`);
  });

  await test("un TROU de signal de 2 min se rattrape (12 km/h : 400 m comptés, l'ancien filtre les jetait)", () => {
    const avant = trajet(31, 3.33, 1);
    const dernier = avant[avant.length - 1];
    const apres = trajet(31, 3.33, 1, { lat: dernier.lat + 400 / MPERDEG, lng: 4, t: dernier.time + 120_000 });
    const sans = rejouer([...avant]).metres;
    const { metres } = rejouer([...avant, ...apres]);
    assert.ok(metres - sans > 490, `seulement ${(metres - sans).toFixed(0)} m après le trou (400 m + 100 m attendus)`);
  });

  await test("un SAUT absurde est jeté (79 m en 1 s passait), l'ancre reste sur le dernier bon point", () => {
    const base = trajet(11, 3, 1);
    const der = base[base.length - 1];
    const saut: PointGps = { lat: der.lat + 79 / MPERDEG, lng: 4, accuracy: 5, time: der.time + 1000 };
    const r = rejouer([...base, saut]);
    assert.equal(r.motifs.at(-1), "saut");
    assert.ok(Math.abs(r.metres - 30) < 1, `${r.metres.toFixed(1)} m : le saut a été compté`);
    assert.equal(r.etat.ancre?.t, der.time, "l'ancre a suivi le point aberrant");
    // Le point suivant, au bon endroit, compte depuis le dernier BON point.
    const suite = avancerGps(r.etat, { lat: der.lat + 6 / MPERDEG, lng: 4, accuracy: 5, time: der.time + 2000 });
    assert.equal(suite.motif, "compte");
    assert.ok(Math.abs(suite.metres - 6) < 0.5, `${suite.metres} m`);
  });

  await test("trois sauts d'affilée : la position a vraiment changé, on repart de là SANS compter le trajet", () => {
    const base = trajet(2, 3, 1);
    const der = base[1];
    const loin = (i: number): PointGps => ({ lat: der.lat + (2000 + i * 8) / MPERDEG, lng: 4, accuracy: 5, time: der.time + (i + 1) * 1000 });
    const r = rejouer([...base, loin(0), loin(1), loin(2), loin(3)]);
    assert.deepEqual(r.motifs.slice(2), ["saut", "saut", "reancre", "compte"]);
    assert.ok(r.metres < 10, `${r.metres.toFixed(0)} m : le trajet du saut a été compté`);
  });

  await test("une vitesse de véhicule (15 m/s soutenus) ne compte pas, même en points réguliers", () => {
    assert.ok(VITESSE_MAX_MPS < 15);
    const { metres } = rejouer(trajet(60, 15, 1));
    assert.ok(metres < 50, `${metres.toFixed(0)} m de voiture comptés comme course`);
  });

  await test("un point imprécis (> 40 m), un point sans coordonnées ou plus ancien que l'ancre ne comptent pas", () => {
    const e0 = avancerGps(ETAT_INITIAL, { lat: 45, lng: 4, accuracy: 5, time: 1000 }).etat;
    assert.equal(avancerGps(e0, { lat: 45.001, lng: 4, accuracy: 60, time: 60_000 }).motif, "imprecis");
    assert.equal(avancerGps(e0, { lat: NaN, lng: 4, accuracy: 5, time: 60_000 }).motif, "imprecis");
    assert.equal(avancerGps(e0, { lat: 45.0001, lng: 4, accuracy: 5, time: 500 }).motif, "horloge");
    assert.equal(seuilMouvement(null), 10); assert.equal(seuilMouvement(2), 4); assert.equal(seuilMouvement(12), 12); assert.equal(seuilMouvement(500), 20);
  });

  await test("la vitesse instantanée du GPS sert l'allure, sauf si elle est absurde", () => {
    const e0 = avancerGps(ETAT_INITIAL, { lat: 45, lng: 4, accuracy: 5, time: 0 }).etat;
    const p = { lat: 45 + 10 / MPERDEG, lng: 4, accuracy: 5, time: 4000 };
    assert.equal(avancerGps(e0, { ...p, speed: 3.1 }).vitesse, 3.1);
    assert.ok(Math.abs((avancerGps(e0, { ...p, speed: 40 }).vitesse ?? 0) - 2.5) < 0.01, "une vitesse GPS de 40 m/s a servi d'allure");
    assert.ok(Math.abs(haversineM(45, 4, 45 + 1 / MPERDEG, 4) - 1) < 0.01);
  });

  await test("erreurs : refus, délai et indisponibilité sont distingués (navigateur ET appli native)", () => {
    assert.equal(classerErreurGps({ code: 1, message: "User denied Geolocation" }), "refus");
    assert.equal(classerErreurGps({ code: "NOT_AUTHORIZED" }), "refus");
    assert.equal(classerErreurGps({ code: 3 }), "delai");
    assert.equal(classerErreurGps({ code: 2 }), "indisponible");
    assert.equal(classerErreurGps(null), "indisponible");
    assert.equal(classerErreurGps("no_geolocation"), "indisponible");
  });

  await test("signal perdu au-delà de 20 s sans point, jamais avant le premier point", () => {
    assert.equal(signalPerdu(null, 1e9), false);
    assert.equal(signalPerdu(1000, 1000 + SIGNAL_PERDU_MS - 1), false);
    assert.equal(signalPerdu(1000, 1000 + SIGNAL_PERDU_MS + 1), true);
  });

  await test("le tracé est SOUS-ÉCHANTILLONNÉ sur toute la course (premier et dernier points gardés)", () => {
    const pts = Array.from({ length: 3600 }, (_, i) => [i, i] as [number, number]);
    const e = echantillonnerTrace(pts);
    assert.equal(e.length, POINTS_TRACE_MAX);
    assert.deepEqual(e[0], [0, 0]); assert.deepEqual(e.at(-1), [3599, 3599], "le tracé ne va plus jusqu'à l'arrivée");
    assert.deepEqual(echantillonnerTrace(pts.slice(0, 10)), pts.slice(0, 10));
    assert.deepEqual(echantillonnerTrace(null as never), []);
  });

  console.log("\nFile hors ligne (lib/courses/horsLigne)");
  const stockage = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) }; };
  const corps = { title: "Course", distanceKm: 5, durationSeconds: 1500, type: "easy", date: "2026-12-15" };

  await test("trois PANNES du serveur (5xx) ne jettent pas la course : elle attend le prochain tour", async () => {
    const st = stockage();
    mettreEnAttente(st, corps);
    for (let i = 0; i < 5; i++) {
      const r = await envoyerAttente(st, async () => ({ ok: false, refusee: false }));
      assert.equal(r.abandonnees, 0);
    }
    assert.equal(lireAttente(st).length, 1, "la course a été jetée après des pannes");
    assert.equal(lireAttente(st)[0].tentatives, 0, "une panne a compté comme un refus");
    assert.equal(lireAttente(st)[0].corps.date, "2026-12-15", "la date du départ n'est pas gardée dans la file");
  });

  await test("une course REFUSÉE trois fois sort de la file, et l'abandon est COMPTÉ (il était muet)", async () => {
    const st = stockage();
    mettreEnAttente(st, corps);
    let total = 0;
    for (let i = 0; i < 3; i++) total += (await envoyerAttente(st, async () => ({ ok: false, refusee: true }))).abandonnees;
    assert.equal(lireAttente(st).length, 0);
    assert.equal(total, 1);
    const fa = codeNu("src/components/courses/FileAttenteCourses.tsx");
    assert.match(fa, /if \(abandonnees > 0\) toast\.error\(t\.abandon/, "l'écran ne dit plus qu'une course a été abandonnée");
  });

  await test("SESSION EXPIRÉE (401/403) : la course est gardée, jamais « trop courte ou incohérente »", async () => {
    assert.deepEqual(reponseEnvoi(401, false), { ok: false, session: true });
    assert.deepEqual(reponseEnvoi(403, false), { ok: false, session: true });
    assert.equal(reponseEnvoi(400, false).refusee, true, "une course invalide (400) reste un refus");
    assert.equal(reponseEnvoi(422, false).refusee, true);
    assert.equal(reponseEnvoi(500, false).refusee, false);
    assert.deepEqual(reponseEnvoi(200, true), { ok: true });
    assert.equal(reponseEnvoi(200, false).ok, false, "200 sans `ok` n'est pas un enregistrement");
    const st = stockage();
    mettreEnAttente(st, corps);
    let session = false, abandon = 0;
    for (let i = 0; i < 5; i++) { const r = await envoyerAttente(st, async () => reponseEnvoi(401, false)); session ||= r.session; abandon += r.abandonnees; }
    assert.equal(lireAttente(st).length, 1, "la course a été jetée sur une session expirée");
    assert.equal(lireAttente(st)[0].tentatives, 0, "une session expirée a compté comme un refus");
    assert.equal(abandon, 0); assert.equal(session, true, "l'écran ne saura pas qu'il faut se reconnecter");
    // Les deux écrans passent par là.
    const fa = codeNu("src/components/courses/FileAttenteCourses.tsx");
    assert.match(fa, /return reponseEnvoi\(r\.status, Boolean\(/);
    assert.match(fa, /if \(session\) toast\.error\(t\.session/);
    const ecran = codeNu("src/components/ghost-runner/GhostRunner.tsx");
    const i401 = ecran.indexOf("if (r.status === 401 || r.status === 403) { garderCourse(st, corps, demarreeA, true); return; }");
    assert.ok(i401 > 0, "l'écran Enregistrer ne garde plus la course sur une session expirée");
    assert.ok(i401 < ecran.indexOf("if (r.status >= 400 && r.status < 500) { toast.error(j.code"), "le 401 est jugé APRÈS le refus générique");
  });

  // ── Défauts trouvés en faisant courir la vraie appli en simulation (21/12/2026) ──
  await test("stockage plein : la course reste en mémoire, on le sait, et elle part au retour du réseau", async () => {
    const st = { ...stockage(), setItem: () => { throw new Error("QuotaExceededError"); } };
    const c = mettreEnAttente(st, corps);
    assert.equal(c.enMemoire, true); assert.equal(lireAttente(st).length, 1, "course perdue");
    let r = await envoyerAttente(st, async () => { throw new Error("réseau"); });
    assert.equal(r.restantes, 1);
    r = await envoyerAttente(st, async () => ({ ok: true }));
    assert.equal(r.envoyees, 1); assert.equal(r.restantes, 0, "elle partirait deux fois");
    mettreEnAttente(st, corps); oublierCoursesEnMemoire(); assert.equal(lireAttente(st).length, 0, "la course d'un compte passe au suivant");
  });
  await test("stockage presque plein : la course terminée prend la place de sa copie de secours", () => {
    const m = new Map<string, string>(), MAX = 400;
    const st = { getItem: (k: string) => m.get(k) ?? null, removeItem: (k: string) => void m.delete(k),
      setItem: (k: string, v: string) => { let n = v.length; for (const [q, x] of m) if (q !== k) n += x.length; if (n > MAX) throw new Error("plein"); m.set(k, v); } };
    assert.ok(sauverEnCours(st, { demarreeA: 1, elapsedSec: 1500, km: 5, elevation: 0, track: Array.from({ length: 30 }, () => [1, 2] as [number, number]), misAJourA: 2 }));
    assert.equal(mettreEnAttente(st, corps, 1, 1).enMemoire, false); assert.equal(lireAttente(st).length, 1);
  });
  await test("une course gardée ou envoyée n'efface jamais la copie de secours d'une AUTRE course", async () => {
    const autre = { demarreeA: 77, elapsedSec: 60, km: 1, elevation: 0, track: [] as [number, number][], misAJourA: 78 };
    const st = stockage(); let plein = true;
    const etroit = { ...st, setItem: (k: string, v: string) => { if (plein) throw new Error("plein"); st.setItem(k, v); } };
    mettreEnAttente(etroit, corps, 1, 5); plein = false; sauverEnCours(etroit, autre);
    await envoyerAttente(etroit, async () => ({ ok: true }));
    assert.equal(lireEnCours(etroit)?.demarreeA, 77, "la course en cours a perdu sa copie");
    effacerEnCours(etroit, 5); assert.equal(lireEnCours(etroit)?.demarreeA, 77);
    effacerEnCours(etroit, 77); assert.equal(lireEnCours(etroit), null);
    assert.equal(mettreEnAttente(null, corps).enMemoire, true, "aucun stockage, et l'écran dit « gardée »"); oublierCoursesEnMemoire();
  });
  await test("le verrou : une course à la fois, visible des autres onglets, repris quand l'onglet s'arrête", async () => {
    // Un faux LockManager : un seul détenteur, les suivants attendent.
    let tenu = false; const file: (() => void)[] = [];
    const suivant = () => { if (!tenu) file.shift()?.(); };
    const verrous = {
      query: async () => ({ held: tenu ? [{ name: "pacevo.course" }] : [], pending: [] }),
      request: (_n: string, o: { signal: AbortSignal }, f: () => Promise<void>) => new Promise<void>((ok, ko) => {
        const lancer = () => { tenu = true; void f().then(() => { tenu = false; ok(); suivant(); }); };
        o.signal.addEventListener("abort", () => { const i = file.indexOf(lancer); if (i >= 0) { file.splice(i, 1); ko(new Error("AbortError")); } });
        file.push(lancer); suivant();
      }),
    } as never;
    const tour = () => new Promise((r) => setTimeout(r, 0));
    assert.equal(await courseAilleurs(verrous), false);
    const a = prendreVerrou(verrous), b = prendreVerrou(verrous); await tour();
    assert.deepEqual([a.possede(), b.possede(), await courseAilleurs(verrous)], [true, false, true]);
    a.liberer(); await tour(); assert.deepEqual([a.possede(), b.possede()], [false, true], "le second onglet ne prend pas le relais");
    b.liberer(); await tour(); assert.equal(await courseAilleurs(verrous), false, "le verrou n'est jamais rendu");
    for (const request of [async () => { throw new Error("SecurityError"); }, () => { throw new Error("SecurityError"); }]) {
      const v = prendreVerrou({ ...(verrous as object), request } as never); await tour();
      assert.equal(v.possede(), true, "verrou refusé par le téléphone : plus aucune copie de secours");
      v.liberer(); await tour(); assert.equal(v.possede(), false);
    }
    assert.equal(prendreVerrou(null).possede(), true, "un vieux navigateur ne garderait plus de copie");
  });
  await test("double appui, horloge qui recule, localisation coupée : l'écran tient", () => {
    const e = codeNu("src/components/ghost-runner/GhostRunner.tsx");
    for (const f of ["finishSession", "finishHrSession", "arreterSession"]) assert.match(e, new RegExp(`function ${f}\\(\\) \\{\\s*if \\(intervalRef\\.current === null\\) return;`), `${f} : la course partirait deux fois`);
    for (const f of ["startSession", "startHrSession"]) assert.match(e, new RegExp(`function ${f}\\(\\) \\{\\s*if \\(intervalRef\\.current !== null\\) return;`), f);
    assert.match(e, /if \(mettreEnAttente\(st, corps, Date\.now\(\), demarreeA\)\.enMemoire\) \{\s*toast\.error\(d\["t\.memoire"\]/);
    assert.match(e, /function secondesEcoulees\(\): number \{\s*recalerHorloge\(\);/);
    assert.match(e, /function onGpsPosition\(pos: GeoPoint\) \{\s*recalerHorloge\(\);/);
    assert.match(e, /horlogeRef\.current -= recul; demarreeARef\.current -= recul;/);
    assert.match(e, /const texteRefus = currentKm >= 0\.1 \? d\["st\.coupe"\] : d\["st\.refus"\];/);
    assert.match(e, /if \(demarreeARef\.current === 0 && !lireEnCours\(localStorage\)\) \{ toast\.info\(d\["t\.ailleurs"\]/);
    assert.match(e, /if \(ailleurs\) return;\s*if \(vautEnregistrement\(c\)\) setCourseRetrouvee\(c\); else effacerEnCours\(localStorage, c\.demarreeA\);/);
    assert.match(e, /INTERVALLE_SAUVEGARDE_MS && verrouRef\.current\?\.possede\(\)\)/);
    assert.match(e, /effacerEnCours\(localStorage, courseRetrouvee\.demarreeA\)/);
    assert.equal(e.match(/prendreCourse\(\); setTraceCarte/g)?.length, 2, "une séance démarre sans prendre le verrou");
    assert.equal(e.match(/else \{ rendreCourse\(\); toast\.info\(d\["t\.sansGps"\]/g)?.length, 3, "sans GPS, le verrou n'est pas rendu");
    assert.match(e, /finally \{ rendreCourse\(v\); \}/);
    assert.match(e, /if \(copie\?\.demarreeA === avant\) sauverEnCours\(st, \{ \.\.\.copie, demarreeA: demarreeARef\.current \}\);/);
    assert.match(e, /if \(t < ancre\.t\) \{/);
    assert.match(codeNu("src/lib/auth/deconnexion.ts"), /oublierCoursesEnMemoire\(\);/);
  });

  console.log("\nRoute /api/workouts/log");
  const route = codeNu("src/app/api/workouts/log/route.ts");
  await test("la route sous-échantillonne le tracé au lieu de le couper", () => {
    assert.doesNotMatch(route, /\.slice\(0, 500\)/, "le tracé est de nouveau coupé aux 500 premiers points");
    assert.match(route, /JSON\.stringify\(echantillonnerTrace\(pts\)\)/);
  });
  await test("une moyenne impossible pour le sport choisi est refusée avec un code, pas enregistrée", () => {
    assert.match(route, /if \(distance_km \/ \(duration_seconds \/ 3600\) > profil\.moyenneMaxKmh\) \{\s*return NextResponse\.json\(\{[^}]*code: "incoherente" \}, \{ status: 422 \}\)/);
  });
  await test("l'échec d'écriture va dans error_logs, et le message brut de la base ne part plus à l'écran", () => {
    assert.match(route, /if \(error\) \{\s*await journaliserEchec\(createAdminClient\(\), \{ source: "workouts\/log"/);
    assert.doesNotMatch(route, /error: error\.message/);
  });

  console.log("\nÉcran (GhostRunner)");
  const gr = codeNu("src/components/ghost-runner/GhostRunner.tsx");
  await test("le filtre partagé sert l'écran (plus de « d < 80 » local)", () => {
    assert.match(gr, /const pas = avancerGps\(lastPosRef\.current, pos, pointe\);/);
    assert.doesNotMatch(gr, /d >= 2 && d < 80/);
  });
  await test("la distance n'avance QUE sur un point GPS : plus aucune démo (21/12/2026), et sans GPS on dit que rien n'est enregistré", () => {
    assert.doesNotMatch(gr, /"sim"/);
    assert.equal(gr.split("processProgress(").length - 1, 2, "sa définition et l'appel du point GPS, rien d'autre");
    assert.match(gr, /processProgress\(kmRef\.current \+ pas\.metres \/ 1000\);/);
    assert.equal(gr.split('else { rendreCourse(); toast.info(d["t.sansGps"]').length - 1, 3, "les trois fins de séance disent quand rien n'a été mesuré");
  });
  await test("refus, signal perdu et écran sans verrou sont DITS ; la séance trop courte aussi", () => {
    assert.match(gr, /startRunTracking\(onGpsPosition, \(e: ErreurGps\) => \{ if \(e === "refus"\) \{ setGpsRefus\(true\); abandon\(\); \} \}\)/);
    assert.match(gr, /\{gpsRefus && <span role="alert"/);
    assert.match(gr, /if \(modeRef\.current === "live"\) setGpsPerdu\(signalPerdu\(dernierPointRef\.current, Date\.now\(\)\)\);\s*effacerAllurePerimee\(\);/);
    assert.equal(gr.split('setGpsPerdu(signalPerdu(').length - 1, 2, "les deux séances (allure et FC) doivent surveiller le signal");
    assert.match(gr, /toast\.info\(d\["t\.tropCourt"\]/);
  });
  await test("la séance est datée du jour du DÉPART dans le fuseau du coureur (y compris une course retrouvée)", () => {
    assert.match(gr, /date: jourCivil\(demarreeARef\.current \|\| Date\.now\(\), fuseau\) \|\| undefined,/);
    assert.match(gr, /date: jourCivil\(c\.demarreeA \|\| c\.misAJourA \|\| Date\.now\(\), fuseau\) \|\| undefined,/);
    // La séance FC enregistre aussi : son départ doit être noté.
    const hr = gr.slice(gr.indexOf("function startHrSession()"), gr.indexOf("function finishHrSession()"));
    assert.match(hr, /demarreeARef\.current = Date\.now\(\);/);
  });
  await test("l'erreur d'enregistrement est dite dans la langue du coureur (code de la route)", () => {
    assert.match(gr, /j\.code === "trop_courte" \? d\["t\.tropCourt"\] : j\.code === "incoherente" \? d\["t\.incoherente"\] : d\["t\.saveErr"\]/);
  });
  await test("les nouveaux textes existent dans les 5 langues", async () => {
    const { GX } = await import("../src/components/ghost-runner/ghostI18n");
    for (const lg of ["fr", "en", "de", "es", "pt"]) {
      for (const k of ["st.refus", "st.perdu", "st.ecran", "t.tropCourt", "st.sansGps", "t.sansGps", "t.incoherente", "t.session"]) {
        assert.ok((GX[lg]?.[k] ?? "").length > 20, `${lg} : « ${k} » manque`);
      }
    }
  });
  await test("le GPS natif et celui du navigateur rendent une erreur CLASSÉE", () => {
    const geo = codeNu("src/lib/native/geo.ts");
    assert.match(geo, /if \(err\) \{ onError\?\.\(classerErreurGps\(err\)\); return; \}/);
    assert.match(geo, /\(e\) => onError\?\.\(classerErreurGps\(e\)\),/);
  });

  console.log(`\n${passed} crash-test(s) de l'écran Enregistrer passé(s), ${fails.length} échec(s)`);
  if (fails.length) { for (const f of fails) console.log(`  KO ${f}`); process.exit(1); }
})();
