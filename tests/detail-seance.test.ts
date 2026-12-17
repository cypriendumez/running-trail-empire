/**
 * LA PAGE DE DÉTAIL D'UNE SÉANCE (/dashboard/activite, bloc intervals.icu).
 *
 * Constaté le 17/12/2026 sur pacevo.fr, compte réglé en anglais, séance du 15/12 :
 *   1. toute la moitié haute en français écrit en dur, nombres au point décimal ;
 *   2. l'axe d'allure gradué 5'30 / 6'36 / 7'42 / 8'48, la courbe (≈ 4'50) au-dessus ;
 *   3. « D+ 33 m » en haut, « Elevation gain 72 m » plus bas ;
 *   4. « Indice polarisation 0 » : une valeur non calculée affichée comme une mesure ;
 *   5. « Avg cadence 175 ppm » sous une interface anglaise (« spm ») ;
 *   6. « Nb d'intervalles 11 » à côté de « Tours / intervalles (12) ».
 *
 *   npx tsx tests/detail-seance.test.ts
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  chiffresEnTete, construireSections, deniveleSeance, fmtAllureMin, graduationsAllure, textesDetail,
} from "../src/lib/activities/detailSeance";
import { DETAIL_SEANCE, uniteCadence } from "../src/lib/activities/detailSeanceI18n";
import { messageApi } from "../src/lib/i18n/erreurServeur";
import { formatDateCivile } from "../src/lib/time/fuseau";
import { LANGS } from "../src/lib/i18n/base";

const ROOT = join(import.meta.dirname, "..");
let passed = 0; const fails: string[] = [];
function test(nom: string, fn: () => void) {
  try { fn(); passed++; console.log("  ✓ " + nom); }
  catch (e) { fails.push(`${nom} — ${(e as Error).message.split("\n")[0]}`); console.log("  ✗ " + nom + "\n      " + (e as Error).message.split("\n")[0]); }
}
const code = (p: string) => readFileSync(join(ROOT, p), "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");

// La séance du 15/12/2026, telle qu'intervals.icu la renvoie (champs utiles).
const SEANCE: Record<string, unknown> = {
  distance: 10520, moving_time: 3050, elapsed_time: 3110, average_speed: 3.39, max_speed: 4.6,
  icu_training_load: 62, icu_intensity: 81, average_heartrate: 152, max_heartrate: 171,
  icu_resting_hr: 0, polarization_index: 0, trimp: 0, calories: 0, icu_weight: 0,
  average_cadence: 87.5, average_stride: 1.164, total_elevation_gain: 72.4, total_elevation_loss: 70.6,
  average_temp: 0, icu_lap_count: 11, device_name: "Garmin Forerunner 165",
};
const libelles = (lang: string) => construireSections(SEANCE, null, lang).flatMap((s) => [s.title, ...s.items.map((i) => i.label)]);
const item = (lang: string, label: string, opts = {}) =>
  construireSections(SEANCE, null, lang, opts).flatMap((s) => s.items).find((i) => i.label === label);

console.log("\nDétail d'une séance");

// ── 1. La langue du compte ────────────────────────────────────────────────────
test("1. les cinq langues ont chaque texte, et l'anglais n'est pas du français recopié", () => {
  const cles = Object.keys(DETAIL_SEANCE.fr) as (keyof typeof DETAIL_SEANCE.fr)[];
  for (const { code: l } of LANGS) {
    for (const k of cles) {
      const v = DETAIL_SEANCE[l][k];
      assert.ok(Array.isArray(v) ? v.every((x) => x.trim()) : String(v).trim(), `${l}.${k} vide`);
    }
  }
  for (const k of ["retourClient", "duree", "allure", "charge", "sChargeIntensite", "sAllureVitesse", "fcRepos", "titreZones", "titreCourbes", "titreTours", "tempsMouvement", "poids", "appareil"] as const) {
    for (const l of ["en", "de", "es", "pt"] as const) assert.notEqual(DETAIL_SEANCE[l][k], DETAIL_SEANCE.fr[k], `${l}.${k} est resté en français`);
  }
});

test("1. un compte anglais lit les panneaux en anglais, nombres au point ; un compte français à la virgule", () => {
  const en = libelles("en");
  for (const fr of ["Charge & intensité", "Indice de polarisation", "FC repos", "Allure & vitesse", "Vitesse moy", "Cadence & foulée", "Foulée", "Forme & fatigue", "Dénivelé & altitude", "Temps en mouvement", "Appareil"]) {
    assert.ok(!en.includes(fr), `« ${fr} » affiché à un anglophone`);
  }
  assert.ok(en.includes("Load & intensity") && en.includes("Moving time") && en.includes("Device"), "les panneaux anglais manquent");
  assert.equal(item("en", "Avg speed")?.val, "12.2");
  assert.equal(item("fr", "Vitesse moy")?.val, "12,2", "« 12.2 km/h » sous une interface française");
  assert.equal(item("fr", "Foulée")?.val, "1,16");
  const tete = chiffresEnTete(SEANCE, "en");
  assert.deepEqual(tete.map((h) => h.label), ["Distance", "Duration", "Pace", "Load", "Avg HR", "Elev. gain"]);
  assert.equal(chiffresEnTete(SEANCE, "fr")[0].val, "10,52");
  assert.equal(chiffresEnTete(SEANCE, "fr")[2].val, "4'55");
});

test("1. l'écran prend la langue du compte, et n'écrit plus le français en dur", () => {
  const page = code("src/app/dashboard/activite/page.tsx");
  assert.match(page, /<SessionDetail clientMode lang=\{langue\}/, "la page ne passe pas la langue du compte au détail");
  assert.match(page, /langue = await getAccountLang\(sb, user\.id\)/, "la langue ne vient plus du compte");
  const ecran = code("src/components/admin/SessionDetail.tsx");
  assert.match(ecran, /const t = textesDetail\(lang\);/);
  assert.match(ecran, /formatDateCivile\(date, lang, \{ weekday: "long"/, "la date n'est plus écrite dans la langue du coureur");
  assert.ok(!/toLocaleDateString\("fr-FR", \{ weekday: "long", day: "numeric", month: "long"/.test(ecran), "la date de la séance est encore en français");
  for (const fr of ["Retour au tableau de bord", "Temps par zone de fréquence cardiaque", "Courbes de la séance", "Tours / intervalles", "Données live intervals.icu",
    "Chargement des données intervals.icu", "Z2 Endurance", ">FC moy<", ">Cadence<", "label=\"Allure\"", "label=\"Fréquence cardiaque\""]) {
    assert.ok(!ecran.includes(fr), `« ${fr} » est encore écrit en dur dans l'écran`);
  }
  assert.equal(formatDateCivile("2026-12-15", "en", { weekday: "long", day: "numeric", month: "long", year: "numeric" }), "Tuesday, December 15, 2026");
  // Un message de la route se traduit par son code, pas en recopiant le français du serveur.
  assert.match(ecran, /setErr\(clientMode \? messageApi\(j, lang, t\.echec\) : j\.error\)/);
  assert.equal(messageApi({ error: "Activité introuvable", code: "introuvable" }, "en", "x"), "Session not found.");
  assert.match(messageApi({ error: "Connecte ta montre", code: "montre_requise" }, "de", "x"), /Verbinde deine Uhr/);
  const route = code("src/app/api/activity-detail/route.ts");
  assert.match(route, /code: "montre_requise"/); assert.match(route, /code: "introuvable"/);
  // Le téléphone part en code, traduit à l'écran.
  assert.equal(item("en", "Device", {})?.val, "Garmin Forerunner 165");
  const tel = construireSections({ ...SEANCE, device_name: null, appareil: "telephone_gps" }, null, "en").flatMap((s) => s.items).find((i) => i.label === "Device");
  assert.equal(tel?.val, "Phone (GPS)");
});

// ── 2. L'axe d'allure ────────────────────────────────────────────────────────
test("2. l'axe d'allure encadre la course, pas les secondes de marche du départ", () => {
  // 220 points autour de 4'50 (4,83 min/km), plus les premiers points quasi à l'arrêt
  // que la route plafonne à 12'/km.
  const allures = [12, 12, 11.5, 9.8, 8.2, 6.9, ...Array.from({ length: 220 }, (_, i) => 4.83 + 0.12 * Math.sin(i / 7))];
  const g = graduationsAllure(allures);
  assert.ok(g, "aucune échelle");
  const [bas, haut] = g!.domaine;
  assert.ok(bas <= 4.71 && haut >= 4.95, `la course (4'43 à 4'57) sort du cadre [${fmtAllureMin(bas)} ; ${fmtAllureMin(haut)}]`);
  assert.ok(haut <= 5.5, `l'échelle s'étire jusqu'à ${fmtAllureMin(haut)} : la course est écrasée en haut`);
  assert.equal(g!.ticks[0], bas, "la borne rapide n'est pas une graduation");
  assert.equal(g!.ticks[g!.ticks.length - 1], haut, "la borne lente n'est pas une graduation");
  for (let i = 1; i < g!.ticks.length; i++) assert.ok(g!.ticks[i] > g!.ticks[i - 1], "graduations dans le désordre");
  for (const t of g!.ticks) {
    assert.ok(Math.abs(t * 4 - Math.round(t * 4)) < 1e-9, `graduation ${t} hors des quarts de minute (${fmtAllureMin(t)})`);
  }
  assert.ok(g!.ticks.length >= 2 && g!.ticks.length <= 6);
  assert.deepEqual(g!.ticks.map(fmtAllureMin), g!.ticks.map((t) => `${Math.floor(t)}'${String(Math.round((t % 1) * 60)).padStart(2, "0")}`));
});

test("2. les allures se lisent en secondes rondes ; l'écran utilise l'échelle calculée, à l'endroit", () => {
  assert.equal(fmtAllureMin(4.999), "5'00", "« 4'60 »");
  assert.equal(fmtAllureMin(6.6), "6'36");
  assert.equal(graduationsAllure([5, null, 5]), null, "une échelle inventée sur trois points");
  const ecran = code("src/components/admin/SessionDetail.tsx");
  assert.match(ecran, /const echelle = dataKey === "pace" \? graduationsAllure\(pts\.map\(\(d\) => d\.pace\)\) : null;/);
  assert.match(ecran, /<YAxis width=\{34\} reversed domain=\{echelle\.domaine\} ticks=\{echelle\.ticks\} interval=\{0\} allowDataOverflow/);
});

// ── 3. Un seul dénivelé ──────────────────────────────────────────────────────
test("3. un seul dénivelé sur la page : celui d'intervals.icu, rangé dans workouts", () => {
  assert.deepEqual(deniveleSeance(SEANCE), { gain: 72, perte: 71 });
  assert.equal(chiffresEnTete(SEANCE, "en")[5].val, "72");
  assert.equal(item("fr", "D+")?.val, "72");
  // L'ancien recalcul sur le flux d'altitude (« 33 m ») ne doit plus exister nulle part.
  for (const f of ["src/app/api/activity-detail/route.ts", "src/app/api/admin/activity-detail/route.ts", "src/components/admin/SessionDetail.tsx"]) {
    assert.ok(!/elevGain|elevLoss/.test(code(f)), `${f} : un deuxième dénivelé circule encore`);
  }
  // La liste et la carte « Dénivelé + » lisent la colonne que la synchro remplit avec la même valeur.
  assert.match(code("src/lib/intervals/workoutRow.ts"), /elevation_gain_m: ri\(act\.total_elevation_gain\)/);
});

// ── 4. Une absence n'est pas un zéro ─────────────────────────────────────────
test("4. une métrique non calculée (0) ne s'affiche pas ; un vrai zéro (0 °C) si", () => {
  const en = libelles("en"), fr = libelles("fr");
  for (const l of ["Indice de polarisation", "FC repos", "TRIMP", "Calories", "Poids"]) assert.ok(!fr.includes(l), `« ${l} 0 » affiché`);
  for (const l of ["Polarisation index", "Resting HR"]) assert.ok(!en.includes(l), `« ${l} 0 » affiché`);
  assert.equal(item("fr", "Température")?.val, "0", "une température de 0 °C est une mesure");
  assert.equal(item("fr", "Indice de polarisation", {}) , undefined);
  const p = construireSections({ ...SEANCE, polarization_index: 0.83 }, null, "fr").flatMap((s) => s.items).find((i) => i.label === "Indice de polarisation");
  assert.equal(p?.val, "0,83");
  // Puissance absente (0) : pas de panneau.
  assert.ok(!construireSections(SEANCE, { avg: 0, max: 0, np: null }, "fr").some((s) => s.cle === "puissance"));
  // En-tête : une FC à 0 est un tiret, pas « 0 bpm ».
  assert.equal(chiffresEnTete({ ...SEANCE, average_heartrate: 0 }, "fr")[4].val, "—");
});

// ── 5. L'unité de cadence ────────────────────────────────────────────────────
test("5. la cadence s'écrit spm en anglais et en allemand, ppm en français, espagnol, portugais", () => {
  assert.deepEqual(LANGS.map((l) => uniteCadence(l.code)), ["ppm", "spm", "spm", "ppm", "ppm"]);
  assert.equal(item("en", "Cadence")?.unit, "spm");
  assert.equal(item("en", "Cadence")?.val, "175");
  assert.equal(item("fr", "Cadence")?.unit, "ppm");
  const page = code("src/app/dashboard/activite/page.tsx");
  assert.ok(!/\bppm\b|\bspm\b/.test(page), "la page écrit encore l'unité de cadence en dur");
  assert.match(page, /\$\{uniteCadence\(langue\)\}`/);
  assert.match(page, /unite: uniteCadence\(langue\)/);
  const ecran = code("src/components/admin/SessionDetail.tsx");
  assert.ok(!/"spm"|"ppm"/.test(ecran), "l'écran écrit encore l'unité de cadence en dur");
  assert.match(ecran, /dataKey="cad" label=\{t\.cadence\} unit=\{uniteCadence\(lang\)\}/);
});

// ── 6. Deux comptes de tours ─────────────────────────────────────────────────
test("6. pas de « Nb d'intervalles 11 » à côté du tableau de 12 tours", () => {
  assert.equal(item("fr", "Tours (montre)", { toursAffiches: 12 }), undefined, "le compte de la montre contredit le tableau");
  assert.equal(item("fr", "Tours (montre)")?.val, "11", "sans tableau, le compte de la montre a disparu");
  assert.ok(!libelles("fr").includes("Nb d'intervalles"));
  assert.match(code("src/components/admin/SessionDetail.tsx"), /toursAffiches: laps && laps\.length > 1 \? laps\.length : null/);
  assert.equal(textesDetail("en").toursMontre, "Laps (watch)");
});

console.log(`\n${passed} test(s) passé(s), ${fails.length} échec(s)`);
if (fails.length) { for (const f of fails) console.log("  ✗ " + f); process.exit(1); }
