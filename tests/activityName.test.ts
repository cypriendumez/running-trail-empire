/**
 * LE NOM DE LA SÉANCE, DE LA MONTRE AU FIL D'ACTIVITÉS.
 *
 * Défaut constaté le 05/12/2026 dans le fil : « Rouen - Footi », « Rouen - Récu ». En base,
 * « Rouen - 🏃 Prépa sub 16 min — Footi ». Garmin coupe le nom d'une séance à 32 OCTETS
 * UTF-8 (les deux noms coupés en font 32 pile), et notre nom mettait l'objectif — le même
 * tous les jours — devant la séance, seule information du jour. Deux corrections :
 *   • la montre reçoit la séance d'abord, l'objectif seulement s'il tient en entier ;
 *   • l'historique déjà coupé s'affiche avec le mot complété quand un seul titre le
 *     prolonge, sans jamais inventer la suite du titre.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { cleanActivityName, TITRES_SEANCE_FR, LIMITE_NOM_MONTRE } from "../src/lib/utils/activityName";
import { nomSeanceMontre, buildWorkoutDescription } from "../src/lib/watch/intervals";
import { PLAN_T } from "../src/lib/ai/planI18n";

let passed = 0; const fails: string[] = [];
function test(nom: string, fn: () => void) {
  try { fn(); passed++; console.log(`  OK ${nom}`); }
  catch (e) { fails.push(`${nom} — ${(e as Error).message}`); console.log(`  ✗ ${nom}`); }
}
const octets = (s: string) => new TextEncoder().encode(s).length;

console.log("\nNOM DE SÉANCE — MONTRE ET FIL D'ACTIVITÉS");

test("les noms réellement coupés par la montre s'affichent complétés", () => {
  assert.equal(cleanActivityName("Rouen - 🏃 Prépa sub 16 min — Footi"), "Rouen - Footing");
  assert.equal(cleanActivityName("Rouen - 🏃 Prépa sub 16 min — Récu"), "Rouen - Récupération");
});

test("on complète le MOT, jamais le titre : la suite n'est pas connue", () => {
  // « Footi » peut être « Footing en endurance », « Footing progressif »… : seul
  // « Footing » est sûr.
  assert.equal(cleanActivityName("Rouen - 🏃 Prépa sub 16 min — Footi"), "Rouen - Footing");
  // Rien ne prolonge le morceau : on le laisse tel quel, sans rien affirmer.
  assert.equal(cleanActivityName("Rouen - 🏃 Prépa sub 16 min — Zzzz"), "Rouen - Zzzz");
});

test("un nom qui n'a pas atteint la limite n'est pas « complété »", () => {
  assert.equal(cleanActivityName("Rouen - 🏃 Prépa 10k — Fartlek"), "Rouen - Fartlek");
  assert.equal(cleanActivityName("Lambersart - 🏃 Prépa Marathon de Paris 2027 — Sortie longue"), "Lambersart - Sortie longue");
  assert.equal(cleanActivityName("🏃 Prépa Marathon de Paris 2027 — Footing"), "Footing");
  assert.equal(cleanActivityName("Rouen Course à pied"), "Rouen Course à pied");
  // Noms LONGS et entiers (montre qui ne coupe pas, séance titrée à la main) : relecture du
  // 05/12, ils recevaient un « … » qui les disait coupés.
  assert.equal(cleanActivityName("🏃 Prépa Marathon de Paris 2027 — Séance au seuil 3x10 min"), "Séance au seuil 3x10 min");
  assert.equal(cleanActivityName("🏃 Prépa sub 16 min — Séance VMA 8x400 m"), "Séance VMA 8x400 m");
  assert.equal(cleanActivityName("Rouen - 🏃 Prépa Marathon de Lille — Footing de 45 minutes"), "Rouen - Footing de 45 minutes");
});

test("le nouveau format se nettoie aussi (icône et suffixe d'objectif)", () => {
  assert.equal(cleanActivityName("Rouen - 🏃 Footing · Prépa 10 km"), "Rouen - Footing");
  assert.equal(cleanActivityName("Rouen - 🏃 Footing en endurance"), "Rouen - Footing en endurance");
  // Le « · » d'un titre du coach n'est pas le suffixe d'objectif.
  assert.equal(cleanActivityName("Rouen - 🏃 Double seuil · matin"), "Rouen - Double seuil · matin");
  // Un 🏃 tapé par l'athlète au milieu de son titre n'est pas le nôtre.
  assert.equal(cleanActivityName("Sortie 🏃 du dimanche"), "Sortie 🏃 du dimanche");
});

test("la montre reçoit la séance d'abord, dans la limite de 32 octets", () => {
  const n = nomSeanceMontre("🏃", "Footing en endurance", "sub 16 min");
  assert.equal(n, "🏃 Footing en endurance", "l'objectif passe encore devant ou déborde");
  assert.equal(nomSeanceMontre("🏃", "Footing", "10 km"), "🏃 Footing · Prépa 10 km", "l'objectif qui tient est perdu");
  for (const t of TITRES_SEANCE_FR) for (const o of [null, "sub 16 min", "Marathon International de Lille 2027"]) {
    const nom = nomSeanceMontre("🏃", t, o);
    assert.ok(octets(nom) <= LIMITE_NOM_MONTRE, `« ${nom} » fait ${octets(nom)} octets : la montre le coupera`);
    assert.ok(!/\($|[-–—·+]$|\s(de|du|à|en|avec)$/u.test(nom), `« ${nom} » finit sur un morceau`);
    // Ce que la montre renverra en nom d'activité doit se relire proprement dans le fil.
    assert.ok(!cleanActivityName(`Rouen - ${nom}`).includes("Prépa"), `« ${nom} » laisse l'objectif dans le fil`);
  }
});

test("le créneau d'un jour à deux séances tient AUSSI dans les 32 octets", () => {
  // Relecture du 05/12/2026 : autoCoach ajoutait « — matin » APRÈS la coupe, donc
  // « 🏃 Footing en endurance — matin » (35 octets) revenait coupé de la montre.
  for (const t of TITRES_SEANCE_FR) for (const c of ["matin", "soir"] as const) for (const o of [null, "5k", "sub 16 min"]) {
    const nom = nomSeanceMontre("🏃", t, o, c);
    assert.ok(octets(nom) <= LIMITE_NOM_MONTRE, `« ${nom} » fait ${octets(nom)} octets`);
    assert.match(nom, new RegExp(c), `« ${nom} » a perdu son créneau`);
    assert.ok(nom.split(c).length - 1 === 1, `« ${nom} » dit deux fois le créneau`);
  }
  assert.equal(nomSeanceMontre("🏃", "Double seuil · matin", null, "matin"), "🏃 Double seuil · matin");
  const src = readFileSync("src/lib/ai/autoCoach.ts", "utf8").replace(/\/\/.*$/gm, "");
  assert.match(src, /buildWorkoutDescription\([^;]*ciblesFc, d\.moment\)/, "autoCoach ne passe plus le créneau à la construction du nom");
  assert.doesNotMatch(src, /built\.name\}\s*—/, "autoCoach rajoute le créneau après la coupe");
});

test("l'objectif qui ne tient pas dans le nom reste dans la description", () => {
  const b = buildWorkoutDescription("Footing en endurance",
    "Échauffement 5 min → Corps : ~3,5 km (environ 20 min) en Z2 (~5'43/km) → Retour au calme 5 min.",
    "endurance Endurance Z2", "sub 16 min", 20.1, 15, 10, "Garmin");
  assert.ok(b, "séance non construite");
  assert.equal(b!.name, "🏃 Footing en endurance");
  assert.match(b!.description, /^Prépa sub 16 min · Footing en endurance/, "l'objectif a disparu de la séance");
});

test("la liste des titres suit les titres français du coach (PLAN_T.fr)", () => {
  const fr = PLAN_T.fr as unknown as Record<string, unknown>;
  const titres = Object.entries(fr).filter(([k, v]) => /Titre/.test(k) && typeof v === "string").map(([, v]) => v as string);
  assert.ok(titres.length >= 15, `précondition : ${titres.length} titres lus dans PLAN_T.fr`);
  for (const t of titres) assert.ok(TITRES_SEANCE_FR.includes(t), `« ${t} » manque à TITRES_SEANCE_FR (lib/utils/activityName)`);
});

console.log(`\n${passed} test(s) passé(s), ${fails.length} échec(s)`);
if (fails.length) { for (const f of fails) console.log("  ✗ " + f); process.exit(1); }
