/**
 * ENREGISTRER AUTRE CHOSE QU'UNE COURSE, ET REVENIR DU HORS-LIGNE (21/12/2026).
 *
 * Cyprien : « j'appuie sur réessayer, sachant que je me suis reconnecté au Wi-Fi. Bah, ça s'actualise pas »
 * et « accéder au bouton enregistrer et faire soit course à pied, soit vélo, soit trail ».
 *
 *   npx tsx tests/sports-enregistres.crash.test.ts
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { PROFILS_SPORT, SPORTS_ENREGISTRES, sportEnregistre } from "../src/lib/enregistrer/sports";
import { avancerGps, ETAT_INITIAL, type EtatGps } from "../src/lib/enregistrer/gps";
import { ALLURE_INITIALE, suivreAllure, vitesseDirecte } from "../src/lib/enregistrer/allure";
import { PAUSE_AUTO_INITIALE, suivrePauseAuto } from "../src/lib/enregistrer/pause-auto";
import { isRun, roleOf, sportOf } from "../src/lib/intervals/sport";
import { GX } from "../src/components/ghost-runner/ghostI18n";
import { PWA_I18N } from "../src/components/pwa/pwaI18n";

let passed = 0, fini = false; const fails: string[] = [];
process.on("exit", () => { if (!fini) { console.log("  ✗ test resté sans réponse"); process.exitCode = 1; } });
const test = async (nom: string, fn: () => void | Promise<void>) => { try { await fn(); passed++; console.log(`  OK ${nom}`); } catch (e) { fails.push(nom); console.log(`  ✗ ${nom} — ${(e as Error).message}`); } };
const codeNu = (f: string) => readFileSync(f, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").split("\n").map((l) => l.replace(/(^|[^:])\/\/.*$/, "$1")).join("\n");
const M = 111195;

/** Une sortie en ligne droite, un point par seconde, vitesse mesurée par la puce. */
function rouler(mps: number, sec: number, pointe?: number) {
  let e: EtatGps = ETAT_INITIAL, a = ALLURE_INITIALE, m = 0, v: number | null = null;
  for (let s = 0; s <= sec; s++) {
    const p = { lat: 50 + (mps * s) / M, lng: 3, accuracy: 6, speed: mps, time: 1e6 + s * 1000 };
    const pas = avancerGps(e, p, pointe); e = pas.etat; m += pas.metres; a = suivreAllure(a, p, pas, pointe); v = vitesseDirecte(a, p.time);
  }
  return { km: m / 1000, v, lues: a.vitesses.length };
}

(async () => {
  console.log("\n=== SPORTS ENREGISTRÉS ET RETOUR DU RÉSEAU ===\n");

  await test("chaque sport s'écrit comme le même sport venu d'une montre", () => {
    const montre = { course: "Run", trail: "TrailRun", velo: "Ride", marche: "Walk", rando: "Hike" } as const;
    for (const s of SPORTS_ENREGISTRES) assert.deepEqual([PROFILS_SPORT[s].sport, PROFILS_SPORT[s].type], [sportOf(montre[s]), roleOf(montre[s])], s);
  });
  await test("vélo, marche et rando restent hors du volume de course et de la VMA ; course et trail y sont", () => {
    assert.deepEqual(SPORTS_ENREGISTRES.filter((s) => isRun(PROFILS_SPORT[s].sport)), ["course", "trail"]);
  });
  await test("sans objectif ⇔ pas de la course : aucune allure de coureur proposée à vélo", () => {
    for (const s of SPORTS_ENREGISTRES) assert.equal(PROFILS_SPORT[s].objectif, isRun(PROFILS_SPORT[s].sport), s);
  });
  await test("une sortie d'avant ce choix, ou une valeur inconnue, est une course", () => {
    for (const v of [undefined, null, "", "kayak", 3, "constructor", "__proto__"]) assert.equal(sportEnregistre(v), "course", String(v));
    for (const s of SPORTS_ENREGISTRES) assert.equal(sportEnregistre(s), s);
  });
  await test("une descente à 54 km/h compte à vélo, et reste un saut GPS en course", () => {
    const velo = rouler(15, 120, PROFILS_SPORT.velo.pointeMps);
    assert.ok(Math.abs(velo.km - 1.8) < 0.03, `${velo.km} km`); assert.ok(Math.abs((velo.v ?? 0) - 15) < 0.2, `${velo.v}`);
    assert.ok(velo.lues >= 9, "la vitesse de la puce est jetée : l'écran retombe sur un calcul plus lent");
    assert.ok(rouler(15, 120, PROFILS_SPORT.course.pointeMps).km < 0.1); assert.ok(rouler(15, 120).km < 0.1, "par défaut, la limite n'est plus celle d'un coureur");
    assert.ok(rouler(36, 120, PROFILS_SPORT.velo.pointeMps).km < 0.1, "130 km/h compté à vélo");
  });
  await test("la pause automatique ne prend pas une descente à vélo pour un arrêt", () => {
    let e = PAUSE_AUTO_INITIALE, pauses = 0;
    for (let s = 0; s <= 120; s++) {
      const r = suivrePauseAuto(e, { lat: 50 + (15 * s) / M, lng: 3, accuracy: 6, speed: 15, time: 1e6 + s * 1000 }, 1e6 + s * 1000, PROFILS_SPORT.velo.pointeMps);
      e = r.etat; if (r.evenement) pauses++;
    }
    assert.equal(pauses, 0); assert.equal(e.mesure, true, "la vitesse de la puce est ignorée au-dessus de celle d'un coureur");
  });
  await test("la route range la sortie sous le sport choisi, avec sa limite de vitesse", () => {
    const r = codeNu("src/app/api/workouts/log/route.ts");
    assert.match(r, /const profil = PROFILS_SPORT\[sportEnregistre\(b\.sport\)\];/);
    assert.match(r, /type: profil\.type,\s*sport: profil\.sport,/);
    assert.ok(PROFILS_SPORT.velo.moyenneMaxKmh > 50 && PROFILS_SPORT.velo.moyenneMaxKmh < 80);
    assert.equal(PROFILS_SPORT.course.moyenneMaxKmh, 36);
  });
  await test("le sport suit la sortie partout : départ, copie de secours, envoi, sortie retrouvée", () => {
    const g = codeNu("src/components/ghost-runner/GhostRunner.tsx");
    assert.equal(g.match(/sportRef\.current = sport;/g)?.length, 2, "un départ ne fige pas le sport");
    assert.match(g, /misAJourA: t, sport: sportRef\.current,/);
    assert.match(g, /type: PROFILS_SPORT\[sportRef\.current\]\.type, sport: sportRef\.current,/);
    assert.match(g, /sport: sportEnregistre\(c\.sport\),/);
    for (const f of [/suivrePauseAuto\(pauseAutoRef\.current, pos, Date\.now\(\), pointe\)/, /avancerGps\(lastPosRef\.current, pos, pointe\)/, /suivreAllure\(allureRef\.current, pos, pas, pointe\)/]) assert.match(g, f);
    assert.match(g, /const libre = libreVoulu \|\| !profilSport\.objectif;/);
    assert.match(g, /const targetMode = profilSport\.objectif \? cibleVoulue : "pace";/);
    assert.match(g, /<ChoixSport sport=\{sport\} onChoix=\{choisirSport\} d=\{d\} \/>/);
  });
  await test("les mots du sport existent dans les cinq langues, avec leurs paramètres", () => {
    const cles = [...SPORTS_ENREGISTRES.map((s) => `sport.${s}`), "sport.titre", "sport.sortie", "sport.sans", "vit.actuelle", "vit.moyenne", "sp.startSport", "sp.kmVitesse", "t.savedSortie", "t.queuedSortie", "t.recoveredSortie"];
    const params = (x: string) => (x.match(/\{\w+\}/g) ?? []).sort().join();
    for (const l of ["fr", "en", "de", "es", "pt"]) {
      for (const k of cles) { assert.ok(GX[l][k], `${l} ${k}`); assert.equal(params(GX[l][k]), params(GX.fr[k]), `${l} ${k}`); }
      assert.ok(GX[l]["sport.sans"].includes(GX[l].start), `${l} : le texte cite un bouton qui n'existe pas`);
      for (const k of ["offlineTrying", "offlineNoLuck"] as const) assert.ok(PWA_I18N[l as "fr"][k].length > 5, `${l} ${k}`);
    }
  });

  // ── « Réessayer » : le script de la page est EXÉCUTÉ, avec un faux navigateur ──
  const page = readFileSync("src/app/offline/page.tsx", "utf8");
  const relance = page.match(/const RELANCE = `([\s\S]*?)`;/)?.[1] ?? "";
  function telephone(chemin: string, memoire: Record<string, string> = {}, heure = 1e9) {
    const ecoute: Record<string, (e?: unknown) => void> = {}, etat = { reseau: false, visible: "visible", vers: [] as string[], heure };
    const noeud = (dataset: object) => ({ textContent: "Réessayer", dataset, addEventListener: (t: string, f: (e?: unknown) => void) => { ecoute[`lien-${t}`] = f; } });
    const lien = noeud({ essai: "Connexion…" }), mot = { ...noeud({ echec: "Toujours rien" }), textContent: "" };
    let tic = () => {};
    vm.runInNewContext(relance, {
      document: { getElementById: (i: string) => (i === "reessayer" ? lien : mot), get visibilityState() { return etat.visible; }, addEventListener: (t: string, f: () => void) => { ecoute[t] = f; } },
      location: { pathname: chemin, search: "", replace: (u: string) => { etat.vers.push(u); } },
      sessionStorage: { getItem: (k: string) => memoire[k] ?? null, setItem: (k: string, v: string) => { memoire[k] = v; } },
      Date: { now: () => etat.heure }, AbortController, addEventListener: (t: string, f: () => void) => { ecoute[t] = f; },
      setTimeout: () => 0, clearTimeout: () => undefined, setInterval: (f: () => void) => { tic = f; },
      fetch: async () => { if (!etat.reseau) throw new TypeError("Failed to fetch"); return {}; },
    });
    const laisser = () => new Promise((r) => setTimeout(r, 5));
    return { etat, lien, mot, tic: async () => { tic(); await laisser(); }, evt: async (t: string) => { ecoute[t]({ preventDefault() {} }); await laisser(); } };
  }
  await test("« Réessayer » sans réseau : le dit et reste ; réseau revenu : rouvre la page demandée", async () => {
    const t = telephone("/dashboard/trail");
    await t.evt("lien-click"); assert.deepEqual(t.etat.vers, []); assert.equal(t.mot.textContent, "Toujours rien"); assert.equal(t.lien.textContent, "Réessayer");
    t.etat.reseau = true; await t.evt("lien-click"); assert.deepEqual(t.etat.vers, ["/dashboard/trail"]);
  });
  await test("le réseau revient : la page repart toute seule, même ouverte à sa propre adresse", async () => {
    for (const quoi of ["online", "visibilitychange", "pageshow"]) { const t = telephone("/offline"); t.etat.reseau = true; await t.evt(quoi); assert.deepEqual(t.etat.vers, ["/dashboard"], quoi); }
    const t = telephone("/offline"); t.etat.reseau = true; await t.tic(); assert.deepEqual(t.etat.vers, ["/dashboard"]);
  });
  await test("aucune boucle : une relance automatique par 30 s, aucune en arrière-plan ; l'appui, lui, marche toujours", async () => {
    const memoire = {}, essai = async (heure: number) => { const t = telephone("/dashboard", memoire, heure); t.etat.reseau = true; await t.tic(); return t.etat.vers.length; };
    assert.deepEqual([await essai(1e9), await essai(1e9 + 10_000), await essai(1e9 + 31_000)], [1, 0, 1]);
    const cache = telephone("/dashboard"); cache.etat.reseau = true; cache.etat.visible = "hidden"; await cache.tic(); assert.deepEqual(cache.etat.vers, []);
    await cache.evt("lien-click"); assert.equal(cache.etat.vers.length, 1);
  });
  await test("le bouton est un lien, et « Enregistrer » passe devant dès que la page est gardée", () => {
    const p = codeNu("src/app/offline/page.tsx");
    assert.match(p, /<a id="reessayer" href="\/dashboard"/); assert.match(p, /<p id="etat-reseau"/); assert.match(p, /<script dangerouslySetInnerHTML=\{\{ __html: RELANCE \}\}/);
    assert.ok(p.indexOf("gardees.includes(ENREGISTRER) && (") < p.indexOf('id="reessayer"')); assert.match(p, /<a href=\{ENREGISTRER\}/);
    assert.doesNotMatch(p, /<Logo\b/, "l'image du logo n'est pas gardée : cassée à l'écran");
  });

  fini = true;
  console.log(`\n${passed} test(s) passé(s), ${fails.length} échec(s)`);
  if (fails.length) process.exit(1);
})();
