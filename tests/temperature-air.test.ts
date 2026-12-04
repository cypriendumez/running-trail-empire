/**
 * LA VRAIE TEMPÉRATURE DE L'AIR, JAMAIS CELLE DE LA MONTRE (07/11/2026).
 *
 * Cyprien : « ne prends surtout pas la température Garmin ou Coros, elle est au moins 12 degrés
 * au-dessus ; prends la vraie météo de la personne à l'endroit où elle court ». Relevé sur son
 * compte : 11 à 21 °C le matin de séances de janvier à Lille, 15-16 °C de moyenne en hiver.
 *
 *   npx tsx tests/temperature-air.test.ts
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { heureMilieu, temperaturesAir, enInterieur } from "../src/lib/weather/temperatureSeances";
import { buildWorkoutRow } from "../src/lib/intervals/workoutRow";

let passed = 0; const fails: string[] = [];
async function test(nom: string, fn: () => void | Promise<void>) {
  try { await fn(); passed++; console.log("  ✓ " + nom); }
  catch (e) { fails.push(`${nom} — ${(e as Error).message}`); console.log("  ✗ " + nom + "\n      " + (e as Error).message); }
}
const code = (p: string) => readFileSync(p, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");

(async () => {
  console.log("\nL'HEURE QUI COMPTE : LE MILIEU DE LA SÉANCE, EN HEURE LOCALE");

  await test("départ 08:12 + 46 min → 08:00 ; 07:40 + 1 h 40 → 08:00 ; sans durée → l'heure de départ", () => {
    assert.equal(heureMilieu("2026-01-20T08:12:33", 46 * 60), "2026-01-20T08:00");
    assert.equal(heureMilieu("2026-01-20T07:40:00", 100 * 60), "2026-01-20T08:00");
    assert.equal(heureMilieu("2026-01-20T23:50:00", 60 * 60), "2026-01-21T00:00", "une séance qui passe minuit");
    assert.equal(heureMilieu("2026-01-20T08:12:33", null), "2026-01-20T08:00");
    assert.equal(heureMilieu("pas une date", 600), null);
  });

  console.log("\nPAS DE SOURCE PERMISE POUR LE PASSÉ : RIEN, PLUTÔT QU'UNE VALEUR FAUSSE");

  // 28/11/2026 : l'archive et les prévisions passées d'open-meteo sont réservées à un usage non
  // commercial ; MET Norway (retenu par Cyprien) n'a pas d'archive hors de Norvège. La température
  // d'une nouvelle séance est donc inconnue — et la ligne écrite n'efface pas une valeur déjà là.
  await test("aucune température inventée, aucun appel à open-meteo", async () => {
    const appels: string[] = [];
    const fetchReel = globalThis.fetch;
    globalThis.fetch = (async (u: string) => { appels.push(String(u)); return new Response("{}", { status: 200 }); }) as typeof fetch;
    try {
      const t = await temperaturesAir([{ cle: "a", lat: 50.63, lon: 3.07, debutLocal: "2026-01-20T07:40:00", dureeSec: 6000 }], Date.parse("2026-11-06T12:00:00Z"));
      assert.equal(t.size, 0, "une température sans source autorisée");
      assert.equal(appels.length, 0, `un appel réseau est parti : ${appels.join(", ")}`);
    } finally { globalThis.fetch = fetchReel; }
    assert.ok(!/open-meteo/i.test(code("src/lib/weather/temperatureSeances.ts")), "l'archive d'open-meteo est de retour (usage commercial interdit)");
  });

  await test("tapis, home-trainer, virtuel : pas de température d'air", () => {
    for (const t of ["VirtualRun", "Treadmill", "IndoorCycling", "VirtualRide"]) assert.equal(enInterieur(t), true, t);
    for (const t of ["Run", "TrailRun", "Ride", "Hike"]) assert.equal(enInterieur(t), false, t);
  });

  console.log("\nLE CAPTEUR DE LA MONTRE N'EST PLUS ENREGISTRÉ");

  await test("la ligne écrite ne prend JAMAIS `average_temp` ; sans température de l'air, la clé est absente", () => {
    const act = { id: "i1", type: "Run", start_date_local: "2026-01-20T08:12:33", name: "Footing", moving_time: 2760, distance: 10000, average_temp: 11.07 } as never;
    const sans = buildWorkoutRow(act, { userId: "u", type: "easy" });
    assert.ok(!("weather_temp_c" in sans), "une ligne sans température de l'air écraserait une vraie valeur, ou garderait le capteur");
    const avec = buildWorkoutRow(act, { userId: "u", type: "easy", tempAir: 2.4 });
    assert.equal(avec.weather_temp_c, 2.4);
    assert.doesNotMatch(code("src/lib/intervals/workoutRow.ts"), /act\.average_temp/, "la température du capteur repasse dans la base");
  });

  await test("les deux synchronisations demandent la vraie température, à la position de l'athlète", () => {
    for (const f of ["src/lib/intervals/syncUser.ts", "src/app/api/intervals/sync/route.ts"]) {
      const c = code(f);
      assert.match(c, /const position = await positionHabituelle\(/, `${f} : position`);
      assert.match(c, /tempAir: tempsAir\.get\(String\(act\.id\)\) \?\? null/, `${f} : la température n'est plus transmise`);
      assert.match(c, /!enInterieur\(a\.type\)/, `${f} : une séance en intérieur reçoit une température d'air`);
    }
  });

  console.log(`\n${passed} test(s) passé(s), ${fails.length} échec(s)`);
  if (fails.length) { for (const f of fails) console.log("  ✗ " + f); process.exit(1); }
})();
