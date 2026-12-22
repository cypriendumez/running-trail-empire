/**
 * LA MÉTÉO VIENT DE MET NORWAY, PLUS D'OPEN-METEO (28/11/2026).
 *
 * L'offre gratuite d'open-meteo est réservée à un usage NON commercial (open-meteo.com/en/terms) ;
 * Pacevo vend un abonnement. Cyprien a choisi MET Norway : gratuit, usage commercial permis
 * (CC BY 4.0 / NLOD 2.0), à citer, appelé depuis NOTRE serveur avec un User-Agent qui nous
 * identifie. Pas d'archive ni de qualité de l'air hors de Norvège : dites inconnues.
 *
 *   npx tsx tests/meteo-met.test.ts
 */
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { joursDepuisMet, forecastWithElevation, temperatureActuelle, URL_MET, UA_MET, JOURS_PREVISION, type ReponseMet } from "../src/lib/weather/meteo";
import { joursChaudsDesSeances, acclimatationDesSeances } from "../src/lib/dashboard/vmaAffichee";
import { previsionsServeur, temperatureServeur, communeServeur } from "../src/lib/weather/meteoServeur";
import { communeDuPoint, URL_API_GEO_COMMUNES } from "../src/lib/geo/commune";
import { UA_PACEVOBOT } from "../src/lib/races/robot";

let passed = 0; const fails: string[] = [];
async function test(nom: string, fn: () => void | Promise<void>) {
  try { await fn(); passed++; console.log("  ✓ " + nom); }
  catch (e) { fails.push(`${nom} — ${(e as Error).message.split("\n")[0]}`); console.log("  ✗ " + nom + "\n      " + (e as Error).message.split("\n")[0]); }
}
const code = (p: string) => readFileSync(p, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
const fichiers = (d: string): string[] => readdirSync(d).flatMap((f) => { const p = join(d, f); return statSync(p).isDirectory() ? fichiers(p) : /\.(ts|tsx)$/.test(f) ? [p] : []; });

/** Une série comme celle de MET Norway : heure par heure 48 h, puis toutes les 6 h jusqu'à J+9. */
function serie(debutISO: string, temp: (h: number) => number): ReponseMet {
  const t0 = Date.parse(debutISO);
  const heures: number[] = [];
  for (let h = 0; h < 48; h++) heures.push(h);
  for (let h = 48; h <= 9 * 24; h += 6) heures.push(h);
  return {
    geometry: { coordinates: [3.063, 50.637, 28] },
    properties: {
      timeseries: heures.map((h, i) => ({
        time: new Date(t0 + h * 3600_000).toISOString().replace(".000", ""),
        data: {
          instant: { details: { air_temperature: temp(h), apparent_air_temperature: temp(h) - 3, relative_humidity: 80, wind_speed: 5 } },
          ...(h < 48 ? { next_1_hours: { details: { precipitation_amount: 0.5 } } } : {}),
          ...(heures[i + 1] !== undefined || h >= 48 ? { next_6_hours: { details: { air_temperature_max: temp(h) + 1, air_temperature_min: temp(h) - 1, precipitation_amount: 3 } } } : {}),
        },
      })),
    },
  };
}

(async () => {
  console.log("\nLES PRÉVISIONS JOUR PAR JOUR");

  await test("7 jours, max et min, ressenti, vent en km/h, pluie comptée une fois par pas", () => {
    // Départ le 28/11 à 00 h UTC, lu en UTC ; jour à 10 °C, nuit à 2 °C.
    const j = serie("2026-11-28T00:00:00Z", (h) => (h % 24 >= 12 && h % 24 <= 15 ? 10 : 2));
    const jours = joursDepuisMet(j, "UTC");
    assert.equal(jours.length, JOURS_PREVISION);
    assert.equal(jours[0].date, "2026-11-28");
    assert.equal(jours[0].tempMax, 11, "le max des 6 h compte (10 + 1)");
    assert.equal(jours[0].tempMin, 1);
    assert.equal(jours[0].feelsMax, 7);
    assert.equal(jours[0].windMaxKmh, 18, "5 m/s = 18 km/h");
    assert.equal(jours[0].precipMm, 12, "24 pas d'une heure à 0,5 mm, pas les cumuls de 6 h en plus");
    assert.equal(jours[3].precipMm, 12, "quatre pas de 6 h à 3 mm");
  });

  await test("le jour est celui du COUREUR (son fuseau), et un dernier jour coupé n'est pas une journée", () => {
    // Départ 23 h UTC : à Paris il est déjà minuit, le 28 (le jour que le plan cherchera).
    const j = serie("2026-11-27T23:00:00Z", () => 5);
    assert.equal(joursDepuisMet(j, "Europe/Paris")[0].date, "2026-11-28", "entre 23 h et minuit UTC, « aujourd'hui » à Paris est le lendemain");
    assert.equal(joursDepuisMet(j, "UTC")[0].date, "2026-11-27");
    assert.equal(joursDepuisMet(j)[0].date, "2026-11-28", "le fuseau par défaut n'est plus celui du coach (Paris)");
    // L'humidité du jour se lit le JOUR (9 h-20 h), pas la nuit plus humide.
    const hum: ReponseMet = { properties: { timeseries: Array.from({ length: 24 }, (_, h) => ({ time: `2026-11-28T${String(h).padStart(2, "0")}:00:00Z`, data: { instant: { details: { air_temperature: 20, relative_humidity: h >= 9 && h <= 20 ? 50 : 95 } } } })) } };
    assert.equal(joursDepuisMet(hum, "UTC")[0].humidity, 50, "la nuit fait passer la journée pour lourde");
    // Une série qui s'arrête à minuit pile : ce dernier pas seul ne fait pas une journée.
    const courte: ReponseMet = { properties: { timeseries: [
      ...Array.from({ length: 6 }, (_, k) => ({ time: `2026-11-28T${String(12 + k * 2).padStart(2, "0")}:00:00Z`, data: { instant: { details: { air_temperature: 8 } } } })),
      { time: "2026-11-29T00:00:00Z", data: { instant: { details: { air_temperature: -30 } } } },
    ] } };
    const d = joursDepuisMet(courte, "UTC");
    assert.deepEqual(d.map((x) => x.date), ["2026-11-28"], "un pas isolé est présenté comme une journée à −30 °C");
  });

  await test("une réponse vide, cassée ou trouée : des jours absents, jamais des zéros", () => {
    assert.deepEqual(joursDepuisMet({}, "UTC"), []);
    assert.deepEqual(joursDepuisMet({ properties: { timeseries: [{ time: "pas une date" }] } }, "UTC"), []);
    const sansTemp: ReponseMet = { properties: { timeseries: Array.from({ length: 6 }, (_, k) => ({ time: `2026-11-28T${String(k * 3).padStart(2, "0")}:00:00Z`, data: { instant: { details: { relative_humidity: 50 } } } })) } };
    assert.deepEqual(joursDepuisMet(sansTemp, "UTC"), [], "un jour sans température sort avec 0 °C");
  });

  console.log("\nL'APPEL : DEPUIS NOTRE SERVEUR, IDENTIFIÉ, ET SANS VALEUR INVENTÉE");

  await test("une seule requête à MET Norway, avec notre User-Agent et 3 décimales ; l'altitude du lieu suit", async () => {
    const appels: { u: string; init?: RequestInit }[] = [];
    const f = (async (u: string, init?: RequestInit) => { appels.push({ u, init }); return new Response(JSON.stringify(serie("2026-11-28T00:00:00Z", () => 6)), { status: 200 }); }) as unknown as typeof fetch;
    const maintenant = Date.parse("2026-11-28T00:20:00Z");
    const w = await forecastWithElevation(50.637123, 3.063456, { fetch: f, maintenant });
    assert.equal(appels.length, 1);
    assert.equal(appels[0].u, `${URL_MET}?lat=50.637&lon=3.063`);
    assert.equal((appels[0].init?.headers as Record<string, string>)["User-Agent"], UA_MET);
    assert.match(UA_MET, /pacevo\.fr/, "MET Norway exige de pouvoir nous joindre");
    assert.equal(w.elevationM, 28);
    assert.equal(w.days.length, JOURS_PREVISION);
    assert.equal((await temperatureActuelle(50.6, 3.06, { fetch: f, maintenant })).temp, 6);
  });

  await test("une réponse PÉRIMÉE du cache est redemandée sans cache ; la puce lit l'heure qu'il est (Rouen, 02/12 : 5 °C au lieu de 10)", async () => {
    const midi = Date.parse("2026-12-02T12:20:00Z");
    // La série gardée par le cache date de 7 h : 5 °C au premier pas, puis +1 °C par heure.
    const vieille = serie("2026-12-02T07:00:00Z", (h) => 5 + h);
    const fraiche = serie("2026-12-02T12:00:00Z", (h) => 10.3 + h);
    const appels: RequestInit[] = [];
    const cache = (async (_u: string, init: RequestInit) => {
      appels.push(init);
      return new Response(JSON.stringify(init.cache === "no-store" ? fraiche : vieille), { status: 200 });
    }) as unknown as typeof fetch;
    assert.equal((await temperatureActuelle(49.44, 1.1, { fetch: cache, maintenant: midi })).temp, 10.3, "la puce affiche la température gardée en cache");
    assert.equal(appels.length, 2);
    assert.deepEqual((appels[0] as { next?: unknown }).next, { revalidate: 1800 }, "le cache de MET Norway n'est plus respecté");
    assert.equal(appels[1].cache, "no-store", "la série périmée n'est pas redemandée sans cache");
    appels.length = 0;
    const w = await forecastWithElevation(49.44, 1.1, { fetch: cache, maintenant: midi, fuseau: "UTC" });
    assert.equal(appels.length, 2, "le plan se construit sur une prévision périmée");
    assert.deepEqual(w.days, joursDepuisMet(fraiche, "UTC"));
    assert.notDeepEqual(joursDepuisMet(vieille, "UTC")[0], w.days[0], "fixture : les deux séries donnent le même jour");

    // Une série à jour : un seul appel, cache respecté.
    appels.length = 0;
    const aJour = (async (_u: string, init: RequestInit) => { appels.push(init); return new Response(JSON.stringify(fraiche), { status: 200 }); }) as unknown as typeof fetch;
    assert.equal((await temperatureActuelle(49.44, 1.1, { fetch: aJour, maintenant: midi })).temp, 10.3);
    assert.equal(appels.length, 1, "une série à jour est redemandée à MET Norway");

    // Le second appel échoue : la série gardée reste une vraie prévision, lue à l'heure qu'il est (12 h → 10 °C), pas à son début (5 °C).
    const secondEnPanne = (async (_u: string, init: RequestInit) =>
      init.cache === "no-store" ? new Response("", { status: 503 }) : new Response(JSON.stringify(vieille), { status: 200 })) as unknown as typeof fetch;
    assert.equal((await temperatureActuelle(49.44, 1.1, { fetch: secondEnPanne, maintenant: midi })).temp, 10, "la puce lit le PREMIER pas d'une série périmée");

    // Aucun pas à moins d'1 h 30 de maintenant : rien, jamais la température d'une autre heure.
    const tropVieille = (async () => new Response(JSON.stringify(serie("2026-11-20T00:00:00Z", () => 3)), { status: 200 })) as unknown as typeof fetch;
    assert.equal((await temperatureActuelle(49.44, 1.1, { fetch: tropVieille, maintenant: midi })).temp, null, "une température d'un autre jour est affichée comme celle de maintenant");
  });

  await test("panne, refus ou position absurde : rien d'inventé, et l'ÉCHEC est dit (passager ou refus)", async () => {
    const panne = (async () => { throw new Error("hors ligne"); }) as unknown as typeof fetch;
    const refus = (async () => new Response("", { status: 403 })) as unknown as typeof fetch;
    const trop = (async () => new Response("", { status: 429 })) as unknown as typeof fetch;
    for (const [f, statut, passager] of [[panne, null, false], [refus, 403, false], [trop, 429, true]] as [typeof fetch, number | null, boolean][]) {
      const w = await forecastWithElevation(50.6, 3.06, { fetch: f });
      assert.deepEqual([w.days, w.elevationM], [[], null]);
      assert.ok(w.echec, `un échec (${statut}) passe pour « pas de prévision »`);
      assert.equal(w.echec!.statut, statut);
      if (statut != null) assert.equal(w.echec!.passager, passager, `${statut} : passager ${passager} attendu`);
      const t = await temperatureActuelle(50.6, 3.06, { fetch: f });
      assert.equal(t.temp, null); assert.ok(t.echec);
    }
    let appels = 0;
    const compte = (async () => { appels++; return new Response("{}"); }) as unknown as typeof fetch;
    assert.deepEqual(await forecastWithElevation(95, 3, { fetch: compte }), { days: [], elevationM: null });
    assert.equal(appels, 0, "une position impossible part chez MET Norway");
  });

  await test("un refus de MET Norway atteint le journal (error_logs) ; une réponse normale, non", async () => {
    const lignes: { source: string; message: string; userId?: string | null }[] = [];
    const journal = async (e: { source: string; message: string; userId?: string | null }) => { lignes.push(e); };
    const refus = (async () => new Response("", { status: 403 })) as unknown as typeof fetch;
    const bon = (async () => new Response(JSON.stringify(serie(new Date().toISOString().slice(0, 13) + ":00:00Z", () => 6)), { status: 200 })) as unknown as typeof fetch;
    await previsionsServeur(50.6, 3.06, { url: "coach", userId: "u1", fetch: refus, journal });
    assert.equal(await temperatureServeur(50.6, 3.06, { url: "/api/meteo", fetch: refus, journal }), null);
    assert.equal(lignes.length, 2, "une panne de la météo passe sans trace");
    assert.ok(lignes.every((l) => l.source === "meteo" && /REFUSÉE.*403/.test(l.message)), JSON.stringify(lignes));
    assert.equal(lignes[0].userId, "u1");
    lignes.length = 0;
    await previsionsServeur(50.6, 3.06, { url: "coach", fetch: bon, journal });
    assert.equal(lignes.length, 0, "une réponse normale est journalisée comme une panne");
  });

  await test("chaque appel serveur passe par la version qui JOURNALISE les pannes (error_logs)", () => {
    const serveur = code("src/lib/weather/meteoServeur.ts");
    assert.match(serveur, /const journalParDefaut: Journal = \(e\) => journaliserEchecUneFois\(null, e\);/);
    for (const f of ["src/lib/ai/coachContext.ts", "src/lib/coach/ciblesFcServeur.ts", "src/app/dashboard/jour-j/page.tsx", "src/app/api/meteo/route.ts"]) {
      const c = code(f);
      assert.ok(!/\b(forecastWithElevation|forecastWeek|temperatureActuelle)\(/.test(c), `${f} appelle la météo sans journaliser ses pannes`);
      assert.match(c, /\b(previsionsServeur|temperatureServeur)\(/, `${f} ne lit plus la météo`);
    }
    // Le coach dit la panne au lieu de se taire.
    assert.match(code("src/lib/ai/coachContext.ts"), /"echec" in weather && weather\.echec\s*\?\s*"MÉTÉO INDISPONIBLE/);
  });

  await test("l'acclimatation à la chaleur : UNE source (les séances) pour le plan et la VMA affichée", () => {
    const now = Date.parse("2026-07-30T12:00:00Z");
    const seances = [
      { date: "2026-07-20", weather_temp_c: 29 }, { date: "2026-07-21", weather_temp_c: 26 }, { date: "2026-07-21", weather_temp_c: 27 },
      { date: "2026-07-22", weather_temp_c: null }, { date: "2026-07-23", weather_temp_c: 18 }, { date: "2026-05-01", weather_temp_c: 31 },
    ];
    assert.equal(joursChaudsDesSeances(seances, now), 2, "un jour sans température, ou hors des 30 jours, compté chaud");
    assert.equal(acclimatationDesSeances(seances, now), 1, "2 jours chauds : pas encore acclimaté");
    const coach = code("src/lib/ai/coachContext.ts");
    assert.match(coach, /const hot = joursChaudsDesSeances\(workouts as never, now\);/, "le plan calcule l'acclimatation autrement que la VMA affichée");
    assert.ok(!/archiveDailyMax/.test(coach), "l'archive d'open-meteo est revenue dans le coach");
  });

  await test("la ville vient de l'API Géo de l'État, par notre serveur : hors de France rien, une panne journalisée", async () => {
    // 03/12/2026 : remplace BigDataCloud, appelé depuis la page (position et adresse IP chez une société australienne).
    let vue: { url: string; ua: string } | null = null;
    const lille = (async (u: string, init?: RequestInit) => {
      vue = { url: u, ua: String((init?.headers as Record<string, string>)?.["User-Agent"]) };
      return new Response(JSON.stringify([{ nom: "Lille" }]), { status: 200 });
    }) as unknown as typeof fetch;
    assert.deepEqual(await communeDuPoint(50.63, 3.06, { fetch: lille }), { nom: "Lille" });
    assert.equal(vue!.url, `${URL_API_GEO_COMMUNES}?lat=50.63&lon=3.06&fields=nom&format=json`, "l'API Géo reçoit autre chose que le point demandé");
    assert.equal(vue!.ua, UA_PACEVOBOT, "l'appel ne porte plus l'identité de PacevoBot");
    // Hors de France ou en mer : liste vide → pas de ville, et ce n'est PAS une panne.
    const vide = (async () => new Response("[]", { status: 200 })) as unknown as typeof fetch;
    assert.deepEqual(await communeDuPoint(48.2, 16.37, { fetch: vide }), { nom: null }, "une ville inventée hors de France, ou une liste vide prise pour une panne");
    const sansNom = (async () => new Response(JSON.stringify([{ nom: "  " }]), { status: 200 })) as unknown as typeof fetch;
    assert.deepEqual(await communeDuPoint(48.2, 16.37, { fetch: sansNom }), { nom: null });
    // Pannes : passager (503) ou refus (403), réponse illisible.
    const r503 = await communeDuPoint(50.63, 3.06, { fetch: (async () => new Response("", { status: 503 })) as unknown as typeof fetch });
    assert.equal(r503.nom, null); assert.equal(r503.echec?.statut, 503); assert.equal(r503.echec?.passager, true);
    const r403 = await communeDuPoint(50.63, 3.06, { fetch: (async () => new Response("", { status: 403 })) as unknown as typeof fetch });
    assert.equal(r403.echec?.passager, false, "un refus pris pour une panne passagère");
    const illisible = await communeDuPoint(50.63, 3.06, { fetch: (async () => new Response("<html>", { status: 200 })) as unknown as typeof fetch });
    assert.equal(illisible.nom, null); assert.ok(illisible.echec, "une réponse illisible passe sans trace");
    let appels = 0;
    const compte = (async () => { appels++; return new Response("[]"); }) as unknown as typeof fetch;
    assert.deepEqual(await communeDuPoint(95, 3, { fetch: compte }), { nom: null });
    assert.equal(appels, 0, "une position impossible part chez l'API Géo");
    // Le journal : une panne y va, une liste vide non.
    const lignes: { source: string; message: string; userId?: string | null }[] = [];
    const journal = async (e: { source: string; message: string; userId?: string | null }) => { lignes.push(e); };
    assert.equal(await communeServeur(50.63, 3.06, { url: "/api/meteo", userId: "u1", fetch: (async () => new Response("", { status: 403 })) as unknown as typeof fetch, journal }), null);
    assert.equal(await communeServeur(48.2, 16.37, { url: "/api/meteo", userId: "u1", fetch: vide, journal }), null);
    assert.equal(await communeServeur(50.63, 3.06, { url: "/api/meteo", userId: "u1", fetch: lille, journal }), "Lille");
    assert.equal(lignes.length, 1, `une panne passe sans trace, ou « pas de ville » est journalisé : ${JSON.stringify(lignes)}`);
    assert.ok(lignes[0].source === "commune" && /REFUSÉE.*403/.test(lignes[0].message) && lignes[0].userId === "u1", JSON.stringify(lignes));
    // Une panne passagère (délai dépassé) a droit à un second essai ; un refus non (07/12/2026,
    // « 2°C » sans « Lambersart » sur le tableau de bord de Cyprien).
    let essais = 0;
    const lente = (async () => { essais++; if (essais === 1) throw Object.assign(new Error("The operation was aborted due to timeout"), { name: "TimeoutError" }); return new Response(JSON.stringify([{ nom: "Lambersart" }]), { status: 200 }); }) as unknown as typeof fetch;
    lignes.length = 0;
    assert.equal(await communeServeur(50.65, 3.03, { url: "/api/meteo", fetch: lente, journal }), "Lambersart", "un seul délai dépassé efface la ville");
    assert.equal(essais, 2); assert.equal(lignes.length, 0, "une panne rattrapée au second essai est journalisée");
    let refus = 0;
    assert.equal(await communeServeur(50.65, 3.03, { url: "/api/meteo", fetch: (async () => { refus++; return new Response("", { status: 403 }); }) as unknown as typeof fetch, journal }), null);
    assert.equal(refus, 1, "un refus est réessayé");
    // Une réponse sans ville n'est pas gardée 15 min par le navigateur.
    assert.match(code("src/app/api/meteo/route.ts"), /"Cache-Control": ville \? "private, max-age=900" : "no-store"/, "une puce sans ville reste collée 15 min");
    // La source est citée dans les mentions légales, dans les 5 langues.
    const legal = readFileSync("src/app/legalI18n.ts", "utf8");
    assert.equal((legal.match(/\(DINUM, geo\.api\.gouv\.fr\)/g) ?? []).length, 5, "l'API Géo n'est pas citée dans les 5 langues");
  });

  console.log("\nLA LÉGALITÉ");

  await test("plus aucun appel à open-meteo dans le code, ni dans la politique de sécurité", () => {
    const fautifs = fichiers("src").filter((p) => /open-meteo\.com/.test(code(p)));
    assert.deepEqual(fautifs, [], "l'offre gratuite d'open-meteo est interdite en usage commercial");
    assert.ok(!/open-meteo/.test(readFileSync("next.config.ts", "utf8").match(/`connect-src ([^`]*)`/)?.[1] ?? "x"), "open-meteo reste autorisé dans connect-src");
  });

  await test("MET Norway est appelé depuis le serveur seulement, et cité dans les mentions légales (5 langues)", () => {
    const chip = code("src/components/dashboard/WeatherChip.tsx");
    assert.ok(!/api\.met\.no/.test(chip), "le navigateur appelle MET Norway directement (interdit sans User-Agent identifiant)");
    assert.match(chip, /fetch\(`\/api\/meteo\?lat=\$\{lat\}&lon=\$\{lon\}`\)/);
    const route = code("src/app/api/meteo/route.ts");
    assert.match(route, /if \(!user\) return NextResponse\.json\(\{ error: "Non authentifié" \}, \{ status: 401 \}\);/, "le relais météo est ouvert à tous");
    assert.match(route, /temperatureServeur\(arrondiPosition\(lat\), arrondiPosition\(lon\), \{ userId: user\.id, url: "\/api\/meteo" \}\)/, "la position exacte part chez un tiers");
    assert.match(route, /if \(temp == null\) return NextResponse\.json\(\{ error: "Météo indisponible" \}, \{ status: 503 \}\);/);
    // 02/12/2026 : la source quitte la puce (elle vit dans les mentions légales, ci-dessous) ; la ville prend sa place,
    // dans la même puce, et seulement si le géocodage l'a donnée (jamais une ville par défaut).
    assert.match(chip, /\{data\.temp\}°C\{data\.city && <span[^>]*>· \{data\.city\}<\/span>\}<\/span>/, "la ville n'est plus à côté de la température");
    assert.match(chip, /const city = typeof w\?\.ville === "string" \? w\.ville : "";/, "une ville par défaut remplace l'absence de ville");
    assert.match(route, /return NextResponse\.json\(\{ temp: Math\.round\(temp\), ville, source: "MET Norway" \}/, "la route ne rend plus la ville");
    const legal = readFileSync("src/app/legalI18n.ts", "utf8");
    assert.equal((legal.match(/MET Norway \([^)]*\)[^"]*CC BY 4\.0/g) ?? []).length, 5, "la source n'est pas citée dans les 5 langues (CC BY 4.0)");
  });

  // 03/12/2026 (App Store 5.1.1, Google Play) : la puce ouvrait la fenêtre du système dès l'arrivée sur le tableau
  // de bord, sans dire pourquoi. La position n'est plus demandée qu'après une explication et un clic sur « Autoriser ».
  await test("la position n'est demandée qu'après l'explication : déjà accordée → météo, refusée → rien, sinon la puce explique", () => {
    const chip = code("src/components/dashboard/WeatherChip.tsx");
    assert.equal((chip.match(/getCurrentPosition\(|watchPosition\(|addWatcher\(/g) ?? []).length, 0, "la puce demande la position sans passer par positionUneFois");
    assert.equal((chip.match(/positionUneFois\(/g) ?? []).length, 1, "une deuxième demande de position contourne l'explication");
    // 06/12/2026 : dans l'appli iPhone, la fenêtre web oublie l'accord à chaque lancement. La position passe par le GPS
    // natif de l'appli (une seule demande), au premier plan seulement, et le suivi s'arrête à la première position.
    const geo = code("src/lib/native/geo.ts");
    const une = geo.slice(geo.indexOf("export function positionUneFois"));
    assert.ok(une.length > 100, "positionUneFois a disparu");
    assert.match(une, /if \(isNativeApp\(\) && BG\) \{/, "l'appli repasse par la fenêtre web, qui redemande la position à chaque lancement");
    assert.match(une, /BG\.addWatcher\(\{ requestPermissions: demander, stale: true \}/, "la météo lance un suivi en arrière-plan (backgroundMessage) ou sans demander l'accord");
    assert.match(une, /if \(id\) BG\.removeWatcher\(\{ id \}\)/, "le suivi natif n'est pas arrêté après la première position");
    assert.match(une, /demander = true/, "la météo ne demande plus l'accord");
    assert.match(une, /refus: err\.code === "NOT_AUTHORIZED"/);
    assert.match(une, /refus: e\?\.code === 1/);
    assert.match(chip, /void etatPermission\(navigator as never\)\.then\(\(statut\) => \{/);
    assert.match(chip, /if \(statut === "granted" \|\| \(statut !== "denied" && dejaAccorde\)\) \{ setEtat\("pret"\); lireMeteo\(annule\); \}/, "une autorisation déjà donnée ne montre plus la météo");
    // 06/12/2026 (vidéo de Cyprien) : sur iPhone, `permissions.query` répond « prompt » à chaque relance, même après
    // « Autoriser ». L'accord est retenu sur l'appareil quand le coureur clique « Autoriser », et oublié sur un refus.
    assert.match(chip, /lireMeteo\(\(\) => false\);\s*try \{ localStorage\.setItem\(CLE_ACCORDE, "1"\); \}/, "« Autoriser » n'est pas retenu : la puce revient à chaque ouverture");
    assert.match(chip, /const dejaAccorde = \(\(\) => \{ try \{ return localStorage\.getItem\(CLE_ACCORDE\) === "1"; \}/);
    assert.match(chip, /if \(pos\.refus\) \{ try \{ localStorage\.removeItem\(CLE_ACCORDE\); \}/, "un refus du système laisse l'accord retenu");
    assert.equal((chip.match(/localStorage\.setItem\(/g) ?? []).length, 1, "l'accord est retenu ailleurs qu'après « Autoriser »");
    assert.match(chip, /else if \(statut === "denied"\) setEtat\("refuse"\);/, "un refus est de nouveau harcelé");
    assert.match(chip, /else setEtat\(plusTard \? "refuse" : "demander"\);/, "sans autorisation, la position est demandée sans explication");
    // `lireMeteo` (qui ouvre la fenêtre du système) n'est appelé qu'à deux endroits : accord déjà donné, et « Autoriser ».
    assert.equal((chip.match(/lireMeteo\(/g) ?? []).length, 2, "la position est demandée ailleurs qu'après un accord");
    assert.match(chip, /function autoriser\(\) \{\s*setExplication\(false\);\s*setEtat\("pret"\);\s*lireMeteo\(\(\) => false\);/);
    assert.match(chip, /<button type="button" onClick=\{autoriser\}/);
    assert.match(chip, /sessionStorage\.setItem\(CLE_PLUS_TARD, "1"\)/, "« Pas maintenant » repose la question à chaque page");
    assert.match(chip, /\{d\.pourquoi\}<\/p>\s*<p[^>]*>\{d\.garde\}<\/p>/, "l'explication ne dit plus pourquoi ni ce qui est gardé");
    const src = readFileSync("src/components/dashboard/meteoPositionI18n.ts", "utf8");
    for (const lg of ["fr", "en", "de", "es", "pt"]) {
      const bloc = src.slice(src.indexOf(`  ${lg}: {`), src.indexOf("},\n", src.indexOf(`  ${lg}: {`) + 10) + 3);
      assert.ok(bloc.length > 200, `langue absente : ${lg}`);
      for (const k of ["puce", "titre", "pourquoi", "garde", "autoriser", "plusTard"]) assert.match(bloc, new RegExp(`${k}: "[^"]{2,}"`), `${lg} : ${k}`);
      // La position arrondie passe dans l'adresse de /api/meteo, donc dans les journaux de l'hébergeur : on dit
      // que PACEVO ne l'enregistre pas, pas qu'elle n'est enregistrée nulle part (@Trésorier, 03/12/2026).
      assert.match(bloc, /garde: "[^"]*Pacevo[^"]*"/, `${lg} : « n'est pas enregistrée » promet ce que les journaux de l'hébergeur démentent`);
      assert.match(bloc, /1 km/, `${lg} : l'arrondi n'est plus dit`);
      assert.match(bloc, /MET Norway/, `${lg} : le destinataire de la position n'est plus nommé`);
    }
  });

  console.log(`\n${passed} test(s) passé(s), ${fails.length} échec(s)`);
  if (fails.length) { for (const f of fails) console.log("  ✗ " + f); process.exit(1); }
})();
