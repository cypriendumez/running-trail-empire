/**
 * L'APPLI TÉLÉPHONE (iPhone, Android, application installée) — 16/12/2026.
 *
 * Défauts constatés en relisant le code de l'appli et de Capacitor 8 :
 *   · Android : le bouton retour changeait de page DERRIÈRE une feuille ouverte, et tuait
 *     l'appli au bout de l'historique (`src/lib/natif/retour.ts`) ;
 *   · en pleine course, un retour (bouton, geste du bord d'écran, glissement iPhone) quittait
 *     Enregistrer et arrêtait l'enregistrement (`src/lib/ui/garderPage.ts`) ;
 *   · l'appli des stores n'avait aucun « tirer pour actualiser » (ni standalone, ni geste natif) ;
 *   · pendant la saisie, la barre d'onglets montait sur le clavier (`src/lib/ui/clavier.ts`) ;
 *   · carte des courses : à 375 px, la fiche d'une course laissait 35 px de carte.
 *
 *   npx tsx tests/appli-telephone.test.ts
 */
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { actionRetour, echapDuRetour, fenetreOuverte, fermerFenetre } from "../src/lib/natif/retour";
import { armerGarde, estEntreeGardee } from "../src/lib/ui/garderPage";
import { estChampDeSaisie } from "../src/lib/ui/clavier";

let passed = 0; const fails: string[] = [];
function test(nom: string, fn: () => void) {
  try { fn(); passed++; console.log("  ✓ " + nom); }
  catch (e) { fails.push(`${nom} — ${(e as Error).message}`); console.log("  ✗ " + nom + "\n      " + (e as Error).message); }
}
const sansCommentaires = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, "")
  .split("\n").map((l) => l.replace(/(^|[^:])\/\/.*$/, "$1")).join("\n");
const codeNu = (p: string) => sansCommentaires(readFileSync(p, "utf8"));
function fichiersDe(dossier: string, filtre: RegExp): string[] {
  const t: string[] = [];
  const parcourir = (d: string) => { for (const f of readdirSync(d)) { const p = join(d, f); if (statSync(p).isDirectory()) parcourir(p); else if (filtre.test(f)) t.push(p); } };
  parcourir(dossier);
  return t;
}

// ── Bouton retour d'Android ────────────────────────────────────────────────────────────
test("retour : fenêtre ouverte → on la ferme, même s'il y a une page derrière", () => {
  assert.equal(actionRetour({ fenetreOuverte: true, peutReculer: true }), "fermer");
  assert.equal(actionRetour({ fenetreOuverte: true, peutReculer: false }), "fermer");
});
test("retour : sans fenêtre, on recule ; au bout de l'historique, on range l'appli", () => {
  assert.equal(actionRetour({ fenetreOuverte: false, peutReculer: true }), "precedent");
  assert.equal(actionRetour({ fenetreOuverte: false, peutReculer: false }), "ranger");
});

const el = (o: { hidden?: boolean; rects?: number; parentCache?: boolean }) => ({
  getClientRects: () => ({ length: o.rects ?? 1 }),
  closest: (sel: string) => (sel === "[hidden]" && (o.hidden || o.parentCache) ? {} : null),
});
const doc = (els: ReturnType<typeof el>[]) => ({ querySelectorAll: (sel: string) => (sel === '[aria-modal="true"]' ? els : []) });

test("fenêtre ouverte : seule compte une fenêtre modale visible (« Plus » fermée reste dans la page)", () => {
  assert.equal(fenetreOuverte(doc([])), false);
  assert.equal(fenetreOuverte(doc([el({ hidden: true })])), false, "la page « Plus » masquée compterait comme ouverte : le retour ne ferait plus rien");
  assert.equal(fenetreOuverte(doc([el({ parentCache: true })])), false);
  assert.equal(fenetreOuverte(doc([el({ rects: 0 })])), false);
  assert.equal(fenetreOuverte(doc([el({ hidden: true }), el({})])), true);
});

test("le bouton retour est branché dans le tableau de bord, pour Android seulement, et range l'appli", () => {
  const layout = codeNu("src/app/dashboard/layout.tsx");
  assert.match(layout, /<RetourAndroid \/>/, "le layout ne branche plus le bouton retour");
  const src = codeNu("src/lib/natif/retour.ts");
  assert.match(src, /plateformeNative\(\) !== "android"\) return/, "le bouton retour se branche hors d'Android");
  assert.match(src, /addListener\("backButton"/);
  assert.match(src, /App\.minimizeApp \?\? App\.exitApp/, "au bout de l'historique, l'appli doit être rangée (minimizeApp)");
  assert.match(src, /key: "Escape"[^)]*bubbles: true/, "la fermeture passe par Échap, qui doit remonter jusqu'à window");
});

test("chaque fenêtre modale du site se referme à Échap (le bouton retour d'Android l'envoie)", () => {
  const sans: string[] = [];
  for (const f of fichiersDe("src", /\.tsx$/)) {
    const src = codeNu(f);
    if (/aria-modal="true"/.test(src) && !/"Escape"/.test(src)) sans.push(f);
  }
  assert.deepEqual(sans, [], `fenêtres modales qu'aucun Échap ne ferme (le retour d'Android y resterait sans effet) : ${sans.join(", ")}`);
});

test("les fenêtres sans Échap d'avant le 16/12 l'écoutent : météo, feuille « position » d'Enregistrer", () => {
  assert.match(codeNu("src/components/dashboard/WeatherChip.tsx"), /if \(e\.key === "Escape"\) setExplication\(false\)/);
  assert.match(codeNu("src/components/ghost-runner/GhostRunner.tsx"), /if \(e\.key === "Escape"\) setGeoFeuille\(false\)/);
});

test("la carte des courses est une fenêtre : Échap ferme la fiche, puis la carte", () => {
  const src = codeNu("src/components/races/RacesMapView.tsx");
  assert.match(src, /role="dialog" aria-modal="true"/);
  assert.match(src, /if \(selected\) setSelected\(null\); else onClose\(\);/);
  assert.match(src, /e\.defaultPrevented\) return;/, "Échap pris par un filtre ouvert fermerait aussi la carte");
  assert.match(codeNu("src/components/races/BarreFiltres.tsx"), /role="dialog" aria-modal="true"/, "la feuille des filtres (téléphone) n'est plus vue comme ouverte par le bouton retour");
});

test("l'Échap du bouton retour est marqué, part de l'élément actif et remonte", () => {
  const g = globalThis as Record<string, unknown>;
  const avant = { document: g.document, KeyboardEvent: g.KeyboardEvent };
  const recus: unknown[] = [];
  class FauxClavier { key: string; bubbles: boolean; constructor(_t: string, i: { key: string; bubbles: boolean }) { this.key = i.key; this.bubbles = i.bubbles; } }
  const champ = { dispatchEvent: (e: unknown) => { recus.push(e); return true; } };
  g.KeyboardEvent = FauxClavier;
  g.document = { activeElement: champ, body: {} };
  try { fermerFenetre(); } finally { g.document = avant.document; g.KeyboardEvent = avant.KeyboardEvent; }
  assert.equal(recus.length, 1, "aucun Échap envoyé à l'élément actif");
  const e = recus[0] as { key: string; bubbles: boolean };
  assert.equal(e.key, "Escape"); assert.equal(e.bubbles, true);
  assert.equal(echapDuRetour(e), true, "l'Échap du retour n'est pas marqué : la carte ne se fermerait pas depuis sa recherche");
  assert.equal(echapDuRetour({ key: "Escape" }), false, "un Échap de clavier passerait pour le bouton retour");
  assert.equal(echapDuRetour(null), false);
});

test("carte des courses : Échap tapé dans un champ ne ferme rien, sauf s'il vient du bouton retour", () => {
  const src = codeNu("src/components/races/RacesMapView.tsx");
  const corps = src.slice(src.indexOf("const echap = (e: KeyboardEvent)"), src.indexOf('window.addEventListener("keydown", echap)'));
  assert.match(corps, /if \(estChampDeSaisie\(e\.target as HTMLElement \| null\) && !echapDuRetour\(e\)\) return;/,
    "Échap dans la recherche de la carte ferme toute la carte (ou le retour Android ne la ferme plus depuis un champ)");
  assert.ok(corps.indexOf("estChampDeSaisie") < corps.indexOf("onClose()"), "le contrôle du champ doit précéder la fermeture");
});

// ── Garde pendant une course ───────────────────────────────────────────────────────────
function fausseFenetre() {
  const pile: unknown[] = [{ __NA: true }];
  let i = 0;
  const ecouteurs = new Set<() => void>();
  const w = {
    history: {
      get state() { return pile[i]; },
      pushState: (data: unknown) => { pile.splice(i + 1); pile.push(data); i = pile.length - 1; },
    },
    location: { href: "https://pacevo.fr/dashboard/ghost-runner" },
    addEventListener: (_t: "popstate", fn: () => void) => { ecouteurs.add(fn); },
    removeEventListener: (_t: "popstate", fn: () => void) => { ecouteurs.delete(fn); },
  };
  const reculer = () => { if (i > 0) { i--; for (const fn of ecouteurs) fn(); } };
  return { w, reculer, pile: () => pile, index: () => i, ecouteurs };
}

test("garde : armée, un retour ne quitte pas la page (l'entrée est remise aussitôt)", () => {
  const f = fausseFenetre();
  const racine = { dataset: {} as Record<string, string | undefined> };
  const desarmer = armerGarde(f.w, racine);
  assert.equal(f.pile().length, 2, "aucune entrée de garde ajoutée");
  assert.ok(estEntreeGardee(f.w.history.state));
  assert.equal(racine.dataset.pageGardee, "", "le drapeau qui coupe « tirer pour actualiser » manque");
  f.reculer();
  assert.ok(estEntreeGardee(f.w.history.state), "après un retour, la garde n'est pas remise : un second retour quitterait la course");
  f.reculer();
  assert.ok(estEntreeGardee(f.w.history.state), "second retour : la page est quittée");
  assert.equal(f.index(), 1, "on doit rester sur l'entrée de garde, juste au-dessus de la page");
  desarmer();
  assert.equal(f.ecouteurs.size, 0, "désarmée, la garde écoute encore les retours");
  assert.equal(racine.dataset.pageGardee, undefined);
});

test("garde : réarmée sur sa propre entrée, elle n'en empile pas une seconde", () => {
  const f = fausseFenetre();
  const r = { dataset: {} as Record<string, string | undefined> };
  armerGarde(f.w, r)();
  armerGarde(f.w, r);
  assert.equal(f.pile().length, 2);
});

test("Enregistrer arme la garde pendant la course, et le geste d'actualiser la respecte", () => {
  assert.match(codeNu("src/components/ghost-runner/GhostRunner.tsx"), /useGarderPage\(phase === "running"\);/);
  const geste = codeNu("src/components/layout/TirerPourActualiser.tsx");
  assert.match(geste, /if \(document\.documentElement\.dataset\.pageGardee !== undefined\) return;/, "tirer pour actualiser rechargerait en pleine course");
});

// ── Tirer pour actualiser dans l'appli des stores ──────────────────────────────────────
test("l'appli des stores a le geste « tirer pour actualiser » (ni standalone ni geste natif)", () => {
  const geste = codeNu("src/components/layout/TirerPourActualiser.tsx");
  const corps = geste.slice(geste.indexOf("export function estApplicationInstallee"), geste.indexOf("export default"));
  assert.match(corps, /\|\| estAppliNative\(\)/, "dans l'appli, aucun moyen d'actualiser une page");
});

// ── Clavier ────────────────────────────────────────────────────────────────────────────
test("champ de saisie : textes, zones de texte, éditables — pas les boutons, cases ni champs figés", () => {
  for (const type of ["text", "email", "search", "password", "number", "tel", "url", "date", undefined]) {
    assert.equal(estChampDeSaisie({ tagName: "INPUT", type }), true, `input ${type}`);
  }
  assert.equal(estChampDeSaisie({ tagName: "TEXTAREA" }), true);
  assert.equal(estChampDeSaisie({ tagName: "DIV", isContentEditable: true }), true);
  for (const type of ["checkbox", "radio", "range", "button", "submit", "file"]) {
    assert.equal(estChampDeSaisie({ tagName: "INPUT", type }), false, `input ${type}`);
  }
  assert.equal(estChampDeSaisie({ tagName: "INPUT", type: "text", readOnly: true }), false);
  assert.equal(estChampDeSaisie({ tagName: "BUTTON" }), false);
  assert.equal(estChampDeSaisie(null), false);
});

test("la barre d'onglets se retire pendant la saisie (sauf feuille « Plus » ouverte)", () => {
  const src = codeNu("src/components/layout/MobileTabBar.tsx");
  assert.match(src, /const clavier = useClavierOuvert\(\);/);
  const nav = src.slice(src.indexOf("<nav"), src.indexOf("style=", src.indexOf("<nav")));
  assert.match(nav, /clavier && !ouvert && "hidden"/, "la barre d'onglets reste sur le clavier");
  assert.match(codeNu("src/lib/ui/clavier.ts"), /\(pointer: coarse\)/, "au clavier physique, rien ne recouvre la barre");
});

// ── 375 px ─────────────────────────────────────────────────────────────────────────────
test("carte des courses à 375 px : la fiche passe PAR-DESSUS la carte, à côté à partir de sm", () => {
  const src = codeNu("src/components/races/RacesMapView.tsx");
  assert.match(src, /className="relative flex flex-1 min-h-0"/);
  // Fusion du 16/12 : la refonte des courses en a fait une feuille en bas d'écran sur téléphone
  // (pleine largeur, par-dessus la carte), qui redevient une colonne de 340 px à partir de sm.
  assert.match(src, /className="fixed inset-x-0 bottom-0 z-\[1100\][^"]*sm:static sm:z-auto[^"]*sm:w-\[340px\]/,
    "la fiche reprend 340 px à côté de la carte sur téléphone (35 px de carte restants)");
  assert.ok(!/className="w-\[340px\]/.test(src));
});

test("carnet de santé : le tableau à cinq colonnes défile seul", () => {
  assert.match(codeNu("src/app/dashboard/health/carnet/page.tsx"), /<div className="overflow-x-auto"><table className="w-full border-collapse">\s*<thead><tr><th className=\{th\}>\{t\.date\}<\/th><th className=\{th\}>\{t\.zone\}/);
});

test("les zones sûres restent du ressort du système : pas de viewport-fit=cover sans refaire l'entête", () => {
  // Sans `cover`, iOS (contentInset automatic) et Android (SystemBars, Capacitor 8) placent la page
  // HORS de l'encoche et du clavier. Avec `cover`, l'entête collant (`sticky top-0`, sans marge
  // `safe-area-inset-top`) passerait sous l'encoche.
  const racine = codeNu("src/app/layout.tsx");
  const vp = racine.slice(racine.indexOf("export const viewport"), racine.indexOf("};", racine.indexOf("export const viewport")));
  assert.ok(!/viewportFit/.test(vp), "viewport-fit posé : l'entête et les feuilles doivent d'abord gérer safe-area-inset-top");
  assert.match(codeNu("appli/capacitor.config.ts"), /contentInset: "automatic"/);
});

console.log(`\n${passed} test(s) passé(s), ${fails.length} échec(s)`);
if (fails.length) { for (const f of fails) console.log("  ✗ " + f); process.exit(1); }
