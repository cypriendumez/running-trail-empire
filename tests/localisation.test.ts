/**
 * La position de la carte d'Enregistrer, quand elle manque.
 *
 * Défaut constaté le 29/11/2026 (Safari sur Mac) : « Position non disponible », et le
 * bouton « Autoriser » ne faisait rien. Il relançait la demande qui venait d'échouer ;
 * après un refus, un navigateur ne repose jamais la question. Ces tests figent :
 *  · un refus se dit « bloquée » et ne se réessaie pas en boucle ;
 *  · une position introuvable en haute précision (Mac sans GPS) se redemande en précision
 *    normale avant d'abandonner ;
 *  · chaque appareil reçoit SA marche à suivre, dans les 5 langues ;
 *  · le bandeau de la carte s'en sert vraiment (et plus de bouton « Autoriser » mort).
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { demanderLocalisation, appareilDe, cleEtapes, etapes, etatDeErreur, etatPermission, surveillerPermission, type EtatLocalisation } from "../src/lib/courses/localisation";
import { GX } from "../src/components/ghost-runner/ghostI18n";

let passed = 0; const fails: string[] = [];
const enAttente: Promise<void>[] = [];
function test(nom: string, fn: () => void | Promise<void>) {
  const echec = (e: unknown) => { fails.push(`${nom} — ${(e as Error).message}`); console.log("  ✗ " + nom + "\n      " + (e as Error).message); };
  try {
    const r = fn();
    if (r instanceof Promise) enAttente.push(r.then(() => { passed++; console.log("  OK " + nom); }, echec));
    else { passed++; console.log("  OK " + nom); }
  } catch (e) { echec(e); }
}

type Appel = { haute: boolean | undefined };
/** Un faux navigateur : chaque appel répond selon la liste (code d'erreur, ou "ok"). */
function fauxGeo(reponses: (number | "ok")[]) {
  const appels: Appel[] = [];
  const geo = {
    getCurrentPosition(ok: PositionCallback, ko?: PositionErrorCallback | null, opt?: PositionOptions) {
      appels.push({ haute: opt?.enableHighAccuracy });
      const r = reponses[appels.length - 1];
      if (r === "ok") ok({ coords: { latitude: 49.44, longitude: 1.09 } } as GeolocationPosition);
      else ko?.({ code: r } as GeolocationPositionError);
    },
  };
  return { geo, appels };
}
function lancer(reponses: (number | "ok")[]) {
  const { geo, appels } = fauxGeo(reponses);
  let position: [number, number] | null = null; let echec: EtatLocalisation | null = null;
  demanderLocalisation(geo, (a, b) => { position = [a, b]; }, (e) => { echec = e; });
  return { appels, position: position as [number, number] | null, echec: echec as EtatLocalisation | null };
}

test("un refus de l'utilisateur se dit « bloquée », sans seconde demande", () => {
  const r = lancer([1]);
  assert.equal(r.echec, "bloquee");
  assert.equal(r.appels.length, 1, "un refus redemandé ne change rien : le navigateur répond le même refus");
});

test("Mac sans GPS : délai dépassé en haute précision, la précision normale répond", () => {
  const r = lancer([3, "ok"]);
  assert.deepEqual(r.position, [49.44, 1.09]);
  assert.equal(r.echec, null);
  assert.deepEqual(r.appels.map((a) => a.haute), [true, false]);
});

test("aucune position même en précision normale : « introuvable »", () => {
  assert.equal(lancer([2, 2]).echec, "introuvable");
  assert.equal(lancer([3, 3]).echec, "introuvable");
  assert.equal(lancer([2, 1]).echec, "bloquee");
});

test("sans API de géolocalisation : « introuvable », pas d'exception", () => {
  let e: EtatLocalisation | null = null;
  demanderLocalisation(undefined, () => {}, (x) => { e = x; });
  assert.equal(e, "introuvable");
  assert.equal(etatDeErreur(undefined), "introuvable");
});

test("l'appareil est reconnu pour donner le bon chemin des réglages", () => {
  const safariMac = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15";
  const chromeMac = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
  const iphone = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1";
  const android = "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36";
  assert.equal(appareilDe(safariMac), "mac-safari");
  assert.equal(appareilDe(safariMac, 5), "ios", "un iPad se présente comme un Mac, le tactile le trahit");
  assert.equal(appareilDe(chromeMac), "autre");
  assert.equal(appareilDe(iphone), "ios");
  assert.equal(appareilDe(android), "autre");
});

test("chaque appareil a ses trois étapes, dans les 5 langues", () => {
  const cles = ["map.geoOff", "map.geoActiver", "map.geoIntrouvable", "map.geoReessayer", "map.geoAideIntrouvable",
    "map.geoTitre", "map.geoIntro", "map.geoSysteme", "map.geoRecharger", "map.geoPlusTard"];
  for (const lg of ["fr", "en", "de", "es", "pt"]) {
    for (const c of cles) assert.ok(GX[lg]?.[c]?.trim(), `${lg} : « ${c} » manque`);
    for (const app of ["ios", "mac-safari", "autre"] as const) {
      assert.equal(etapes(GX[lg][cleEtapes(app)]).length, 3, `${lg} / ${app} : il faut trois étapes`);
    }
  }
  assert.match(etapes(GX.fr["map.geoEtapesMac"])[0], /Safari › Réglages… › Sites web/);
  assert.deepEqual(etapes(undefined), []);
  assert.deepEqual(etapes(" a | |b "), ["a", "b"]);
});

test("l'état de la permission se lit sans rien demander, et ne casse jamais", async () => {
  const nav = (state: string) => ({ permissions: { query: async () => ({ state }) } });
  assert.equal(await etatPermission(nav("denied")), "denied");
  assert.equal(await etatPermission(nav("prompt")), "prompt");
  assert.equal(await etatPermission(nav("granted")), "granted");
  assert.equal(await etatPermission(nav("bizarre")), "inconnu");
  assert.equal(await etatPermission(undefined), "inconnu", "Safari ancien : pas d'API");
  assert.equal(await etatPermission({ permissions: { query: async () => { throw new TypeError("geolocation non pris en charge"); } } }), "inconnu");
});

test("une autorisation donnée dans les réglages place la carte toute seule", async () => {
  const statut: { state: string; onchange?: (() => void) | null } = { state: "denied", onchange: null };
  let appels = 0;
  const stop = surveillerPermission({ permissions: { query: async () => statut } }, () => { appels++; });
  await new Promise((r) => setTimeout(r, 0));
  assert.ok(statut.onchange, "aucune écoute posée");
  statut.state = "prompt"; statut.onchange!();
  assert.equal(appels, 0, "un passage à « demander » n'est pas un accord");
  statut.state = "granted"; statut.onchange!();
  assert.equal(appels, 1);
  stop();
  assert.equal(statut.onchange, null, "l'écoute survit au démontage de la carte");
  assert.doesNotThrow(() => surveillerPermission(undefined, () => {})());
});

test("la carte : un seul bouton « Activer », une feuille qui recharge, le recentrage qui demande", () => {
  const src = readFileSync("src/components/ghost-runner/GhostRunner.tsx", "utf8")
    .replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
  assert.match(src, /demanderLocalisation\(/, "la carte ne passe plus par demanderLocalisation");
  assert.doesNotMatch(src, /getCurrentPosition\(/, "une demande de position contourne le module");
  assert.match(src, /if \(perm === "denied"\) \{[\s\S]{0,300}setGeoFeuille\(true\);/, "un refus enregistré n'ouvre plus la feuille d'aide");
  assert.match(src, /geo === "bloquee" \? void activerLocalisation\(\)/, "le bouton du bandeau ne demande plus l'accord");
  assert.match(src, /if \(geo !== "ok" && !positionCarte\) \{ if \(geo !== "cherche"\) void activerLocalisation\(\); return; \}/, "le bouton de recentrage ne demande plus l'accord sans position");
  // ⚠️ « J'ai accepté, ça ne marche pas » : Safari garde le refus dans la page ouverte.
  assert.match(src, /window\.location\.reload\(\)/, "la feuille ne recharge plus la page après l'autorisation");
  assert.match(src, /surveillerPermission\(/, "une autorisation donnée dans les réglages n'est plus entendue");
  assert.match(src, /createPortal\(/, "la feuille est de nouveau prise dans la carte (coupée ou sous les boutons)");
  assert.doesNotMatch(src, /map\.geoBtn|map\.geoBloquee/, "un ancien bandeau est revenu");
});

void Promise.all(enAttente).then(() => {
  console.log(`\n${passed} test(s) passé(s), ${fails.length} échec(s)`);
  if (fails.length) { for (const f of fails) console.log(`  ✗ ${f}`); process.exit(1); }
});
