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
import { demanderLocalisation, appareilDe, cleEtapes, etapes, etatDeErreur, etatPermission, surveillerPermission, CLES_ETAPES, type Appareil, type EtatLocalisation } from "../src/lib/courses/localisation";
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
  assert.equal(appareilDe(chromeMac), "mac-autre", "Chrome sur Mac reçoit le chemin de Safari");
  assert.equal(appareilDe(iphone), "ios");
  assert.equal(appareilDe(android), "android");
  assert.equal(appareilDe("Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0.6778.73 Mobile/15E148 Safari/604.1"), "ios-autre", "Chrome sur iPhone reçoit « aA » et « Sites web Safari », qu'il n'a pas");
  assert.equal(appareilDe("Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) FxiOS/133.0 Mobile/15E148 Safari/605.1.15"), "ios-autre");
  assert.equal(appareilDe("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"), "windows");
  assert.equal(appareilDe("Mozilla/5.0 (Macintosh; Intel Mac OS X 14.5; rv:133.0) Gecko/20100101 Firefox/133.0"), "mac-autre");
  assert.equal(appareilDe("Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36"), "autre");
});

test("chaque appareil a ses trois étapes, dans les 5 langues", () => {
  const cles = ["map.geoOff", "map.geoActiver", "map.geoIntrouvable", "map.geoReessayer", "map.geoAideIntrouvable",
    "map.geoTitre", "map.geoIntro", "map.geoSysteme", "map.geoRecharger", "map.geoPlusTard"];
  for (const lg of ["fr", "en", "de", "es", "pt"]) {
    for (const c of cles) assert.ok(GX[lg]?.[c]?.trim(), `${lg} : « ${c} » manque`);
    for (const app of Object.keys(CLES_ETAPES) as Appareil[]) {
      assert.equal(etapes(GX[lg][cleEtapes(app)]).length, 3, `${lg} / ${app} : il faut trois étapes`);
      if (lg !== "fr" && app !== "autre") assert.notEqual(GX[lg][cleEtapes(app)], GX.fr[cleEtapes(app)], `${lg} / ${app} : étapes non traduites`);
    }
  }
  assert.equal(new Set(Object.values(CLES_ETAPES)).size, Object.keys(CLES_ETAPES).length, "deux appareils partagent les mêmes étapes");
  assert.match(etapes(GX.fr["map.geoEtapesMac"])[0], /« Réglages pour pacevo\.fr… » › Localisation : « Autoriser »/);
  assert.deepEqual(etapes(undefined), []);
  assert.deepEqual(etapes(" a | |b "), ["a", "b"]);
});

test("« j'ai galéré » (Cyprien, Mac, 29/11) : le verrou du SYSTÈME est une étape, pas une note grise", () => {
  // pacevo.fr était autorisé dans Safari ; le service de localisation du Mac, coupé pour Safari, bloquait.
  const systeme: Record<Exclude<Appareil, "autre" | "appli-ios" | "appli-android">, RegExp> = {
    "mac-safari": /Réglages Système › Confidentialité et sécurité › Service de localisation[^|]*Safari/,
    "mac-autre": /Réglages Système › Confidentialité et sécurité › Service de localisation[^|]*navigateur/,
    "ios": /Réglages › Confidentialité et sécurité › Service de localisation[^|]*Sites web Safari/,
    "ios-autre": /Réglages › Confidentialité et sécurité › Service de localisation[^|]*ton navigateur/,
    "android": /Paramètres › Localisation/,
    "windows": /Paramètres Windows › Confidentialité et sécurité › Localisation/,
  };
  for (const [app, motif] of Object.entries(systeme)) {
    const e = etapes(GX.fr[cleEtapes(app as Appareil)]);
    assert.match(e[1], motif, `${app} : le réglage du système n'est pas la 2e étape`);
    assert.match(e[0], /Autoriser/, `${app} : le réglage du navigateur n'est pas la 1re étape`);
    assert.match(e[2], /bouton vert/);
  }
  const src = readFileSync("src/components/ghost-runner/GhostRunner.tsx", "utf8");
  assert.match(src, /\{geoAppareil === "autre" && <p[^>]*>\{d\["map\.geoSysteme"\]\}<\/p>\}/, "la note grise doublonne les étapes, ou a disparu pour les appareils inconnus");
  assert.match(src, /useState<Appareil>\("autre"\)/, "la carte ne connaît pas tous les appareils");
  // Relecture du 29/11 : sur Android, Samsung Internet ou Firefox n'ont pas les menus de Chrome.
  for (const lg of ["fr", "en", "de", "es", "pt"]) {
    assert.doesNotMatch(etapes(GX[lg]["map.geoEtapesAndroid"])[0], /Chrome/, `${lg} : l'étape Android ne vaut que pour Chrome`);
    assert.doesNotMatch(GX[lg]["map.geoEtapesIosAutre"], /aA|Safari/, `${lg} : Chrome sur iPhone reçoit les menus de Safari`);
  }
  assert.match(src, /max-h-\[90dvh\][^"]*overflow-y-auto/, "sur un petit écran, le bouton « recharger » sort de la feuille sans défilement");
  assert.doesNotMatch(GX.fr["map.geoIntro"], /refusée une fois/, "l'intro accuse l'athlète d'un refus qu'il n'a peut-être pas fait");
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
