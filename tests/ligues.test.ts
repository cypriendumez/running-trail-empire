/**
 * LIGUES — le palier se gagne et se perd (audit du 07/12/2026).
 *
 * Constaté sur la base : une seule ligue (Bronze, semaine du 08/06/2026, score 0), les 12 profils
 * en « bronze ». Aucun code n'écrivait `profiles.league` et aucune planification n'appelait la route.
 * Choix de Cyprien : le palier suit des SEUILS de score, moyenne des 4 dernières semaines complètes.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { classer, palierDuScore, palierDesSeances, scoreDeLaSemaine, detailDeLaSemaine, cibleDeLaSemaine, SEUILS_PALIER, weekBounds } from "../src/lib/leagues/engine";
import { formaterAllure, lignesDuDetail } from "../src/components/gamification/LeaguesHub";

let passed = 0; const fails: string[] = [];
function test(nom: string, fn: () => void) {
  try { fn(); passed++; console.log(`  OK ${nom}`); }
  catch (e) { fails.push(`${nom} — ${(e as Error).message}`); console.log(`  ✗ ${nom}`); }
}
const code = (f: string) => readFileSync(f, "utf8").replace(/\/\*[\s\S]*?\*\//g, "")
  .split("\n").map((l) => l.replace(/(^|[^:])\/\/.*$/, "$1")).join("\n");

// Lundi 07/12/2026 : semaines complètes 09/11, 16/11, 23/11, 30/11.
const LUNDI = new Date("2026-12-07T10:00:00Z");
const w = (date: string, km: number, elev = 0) => ({ date, distance_km: km, elevation_gain_m: elev });

test("les seuils dans l'ordre, et rien n'est décerné sur un score illisible", () => {
  assert.equal(palierDuScore(0), "bronze");
  assert.equal(palierDuScore(SEUILS_PALIER.silver - 0.1), "bronze");
  assert.equal(palierDuScore(SEUILS_PALIER.silver), "silver");
  assert.equal(palierDuScore(SEUILS_PALIER.gold), "gold");
  assert.equal(palierDuScore(SEUILS_PALIER.platinum), "platinum");
  assert.equal(palierDuScore(SEUILS_PALIER.diamond + 500), "diamond");
  assert.equal(palierDuScore(Number.NaN), "bronze");
});

test("un coureur régulier MONTE, un coureur arrêté REDESCEND", () => {
  // 4 semaines à 6 sorties / 90 km dont une de 20 km, 600 m D+ : ≈ 141 points → Diamant.
  const fort = ["2026-11-09", "2026-11-16", "2026-11-23", "2026-11-30"].flatMap((lundi) => {
    const j = (n: number) => new Date(Date.parse(`${lundi}T12:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
    return [w(j(0), 14, 100), w(j(1), 14, 100), w(j(2), 14, 100), w(j(3), 14, 100), w(j(4), 14, 100), w(j(6), 20, 100)];
  });
  assert.equal(palierDesSeances(fort, LUNDI).palier, "diamond");
  assert.equal(palierDesSeances([], LUNDI).palier, "bronze", "sans séance, on redescend en bronze");
});

test("la semaine EN COURS n'entre pas dans le palier (on ne redescend pas chaque lundi)", () => {
  const encours = [w("2026-12-07", 40), w("2026-12-08", 40)];
  assert.equal(palierDesSeances(encours, LUNDI).moyenne, 0);
  assert.ok(scoreDeLaSemaine(encours, weekBounds(LUNDI).weekStart) > 0, "mais le score de la semaine la compte");
});

test("le compte réel du 07/12/2026 : moyenne lue sur les 4 semaines, pas sur octobre", () => {
  const reel = [w("2026-11-09", 7.249, 52), w("2026-11-11", 8.556, 77), w("2026-11-13", 11.01, 94),
    w("2026-11-30", 5.63, 52), w("2026-11-30", 2.691, 6), w("2026-12-03", 5.537, 42), w("2026-12-06", 5.263, 42),
    w("2026-10-25", 42.467, 173)];
  const { palier, moyenne } = palierDesSeances(reel, LUNDI);
  assert.ok(moyenne > 15 && moyenne < 25, `moyenne ${moyenne}`);
  assert.equal(palier, "bronze", "4 semaines légères : bronze, et la carte dit pourquoi");
});

test("le rang suit le score de la semaine, du meilleur au moins bon", () => {
  const r = classer([{ user_id: "a", score: 12 }, { user_id: "b", score: 40 }, { user_id: "c", score: 25 }]);
  assert.deepEqual(r.map((m) => [m.user_id, m.rank]), [["b", 1], ["c", 2], ["a", 3]]);
  assert.match(code("src/lib/leagues/engine.ts"), /rows\.push\(\.\.\.classer\(membres\)\)/, "le moteur écrit les rangs de classer()");
});

test("le moteur ne compte que la course, écrit le palier en lisant son erreur, et est planifié", () => {
  const moteur = code("src/lib/leagues/engine.ts");
  assert.match(moteur, /if \(!isRun\(w\.sport\)\) continue;/, "le vélo compte de nouveau dans la ligue");
  assert.match(moteur, /const \{ error \} = await admin\.from\("profiles"\)\.update\(\{ league: palier \}\)/);
  assert.match(moteur, /if \(wErr\) \{\s*await journaliserEchecUneFois\(admin, \{ source: "ligues", message: `workouts:[^\n]*\n\s*return \{ ok: false/, "une lecture en échec ferait tout le monde bronze, et sa cause doit aller dans error_logs");
  // PostgREST plafonne une réponse à 1000 lignes SANS erreur : la lecture doit paginer (relecture du 07/12/2026).
  assert.match(moteur, /\.order\("id", \{ ascending: true \}\)\s*\.range\(page \* PAGE, page \* PAGE \+ PAGE - 1\)/, "lecture paginée dans un ordre stable");
  assert.match(moteur, /if \(lignes\.length < PAGE\) break;/, "on lit jusqu'à une page incomplète");
  assert.match(moteur, /if \(pErr\) \{\s*await journaliserEchecUneFois\(admin, \{ source: "ligues", message: `profiles:/, "profils illisibles : cause dans error_logs");
  assert.match(moteur, /from\("profiles"\)\.select\("id, league"\)\s*\.order\("id", \{ ascending: true \}\)\.range\(/, "profils paginés");
  assert.match(moteur, /from\("league_members"\)\.upsert\(rows, \{ onConflict: "league_id,user_id" \}\)/, "membres et rangs en une écriture");
  assert.doesNotMatch(moteur, /\.update\(\{ rank:/, "plus d'update de rang membre par membre");
  assert.match(moteur, /from\("league_members"\)\.delete\(\)\.eq\("user_id", id\)\.in\("league_id", anciennes\)/, "l'ancienne ligue de la semaine est quittée");
  assert.match(moteur, /if \(changes\.length && membresEcrits\)/, "pas de retrait de l'ancienne ligue si la nouvelle n'est pas écrite");
  assert.match(code("src/app/api/cron/leagues/route.ts"), /export const maxDuration = 60;/, "durée de fonction déclarée");
  const pageLigues = code("src/app/dashboard/leagues/page.tsx");
  assert.match(pageLigues, /const deLaSemaine = listeAdhesions\.filter\(\(a\) => ligueDe\(a\)\.week_start === weekStart\);/, "seulement les ligues de la semaine en cours");
  assert.match(pageLigues, /deLaSemaine\.find\(\(a\) => ligueDe\(a\)\.tier === palier\?\.palier\) \?\? deLaSemaine\[0\] \?\? null/, "classement de la ligue du palier affiché, jamais une semaine passée");
  assert.match(code("src/app/dashboard/trophees/page.tsx"), /\{\(eSeances \|\| eObjectif\) && \(/, "trophées : la panne se dit à l'écran");
  assert.doesNotMatch(moteur, /\.limit\(20000\)/, "un limit au-delà du plafond ne lit rien de plus");
  assert.match(moteur, /journaliserEchecUneFois\(admin, \{ source: "ligues", message: `writes:/, "les écritures en échec vont dans error_logs");
  assert.match(code("src/app/api/cron/leagues/route.ts"), /if \(!process\.env\.CRON_SECRET \|\| secret !== process\.env\.CRON_SECRET\)/, "route fermée sans secret configuré");
  assert.doesNotMatch(moteur, /Montée de palier/, "la récompense « top 3 → montée » n'existe plus");
  const wf = readFileSync(".github/workflows/ligues.yml", "utf8");
  assert.match(wf, /https:\/\/pacevo\.fr\/api\/cron\/leagues/);
  assert.doesNotMatch(wf, /cat reponse\.json/, "journal public : la réponse ne s'imprime pas");
  const page = code("src/app/dashboard/leagues/page.tsx");
  assert.match(page, /const coursesPalier = \(palierRes\.data \?\? \[\]\)\.filter\(\(w\) => isRun\(w\.sport\)\);/);
  assert.match(page, /palierRes\.error \? null : palierDesSeances\(coursesPalier, maintenantAthlete\)/);
  assert.match(page, /palier=\{palier\}/);
});

// ── Page Ligues (audit du 07/12/2026) ───────────────────────────────────────

test("le détail de la semaine : chaque poste, et le total égal au score", () => {
  const s = [w("2026-12-07", 12, 250), w("2026-12-07", 3), w("2026-12-09", 21.5, 40), w("2026-12-14", 50)];
  const det = detailDeLaSemaine(s, "2026-12-07");
  assert.equal(det.km, 36.5);
  assert.equal(det.dplus, 290);
  assert.equal(det.jours, 2, "deux séances le même jour = un jour couru");
  assert.equal(det.longueKm, 21.5);
  assert.equal(det.bonus, 15, "sortie de 21,5 km : bonus des 20 km");
  assert.equal(det.total, 36.5 + 2.9 + 10 + 15);
  assert.equal(det.total, scoreDeLaSemaine(s, "2026-12-07"));
  assert.equal(detailDeLaSemaine([w("2026-12-08", 10)], "2026-12-07").bonus, 7, "10 km pile : bonus des 10 km");
  assert.equal(detailDeLaSemaine([w("2026-12-08", 9.9)], "2026-12-07").bonus, 0);
});

test("ce qu'il faut viser cette semaine pour monter ou pour rester", () => {
  // 3 dernières semaines à 20 : pour une moyenne de 25 (Argent), il faut 100 − 60 = 40.
  assert.deepEqual(cibleDeLaSemaine([5, 20, 20, 20], "bronze"), { monter: 40, rester: null });
  // Or (50) avec 3 semaines à 60 : rester demande 200 − 180 = 20 ; monter au Platine 360 − 180 = 180.
  assert.deepEqual(cibleDeLaSemaine([10, 60, 60, 60], "gold"), { monter: 180, rester: 20 });
  // Déjà assez : jamais négatif.
  assert.deepEqual(cibleDeLaSemaine([0, 40, 40, 40], "bronze"), { monter: 0, rester: null });
  assert.equal(cibleDeLaSemaine([200, 200, 200, 200], "diamond").monter, null, "rien au-dessus du Diamant");
  // Arrondi vers le haut : viser 39 pour un besoin de 39,3 ferait rater le seuil.
  assert.equal(cibleDeLaSemaine([0, 20.7, 20, 20], "bronze").monter, 40);
});

test("l'allure s'affiche en secondes entières, sans « 4:60 »", () => {
  assert.equal(formaterAllure(4.999), "5:00");
  assert.equal(formaterAllure(4.5), "4:30");
  assert.equal(formaterAllure(5.25), "5:15");
  assert.equal(formaterAllure(0), "—");
});

test("la page lit le classement par le serveur, en entier, et dit sa panne", () => {
  const page = code("src/app/dashboard/leagues/page.tsx");
  // Aucune politique ne permet au coureur de lire `league_members` : le client du coureur recevait [].
  assert.match(page, /admin\.from\("league_members"\)\s*\.select\("score, rank, league_id, leagues!inner\(id, tier, week_start, week_end\)"\)\s*\.eq\("user_id", user\.id\)\.eq\("leagues\.week_start", weekStart\)/);
  assert.doesNotMatch(page, /supabase\.from\("league_members"\)/, "plus de lecture du classement par le client du coureur");
  assert.match(page, /\.from\("league_members"\)\s*\.select\("score, rank, user_id", \{ count: "exact" \}\)\s*\.eq\("league_id", leagueId\)/, "membres de SA ligue seulement, comptés");
  assert.match(page, /classementEnPanne = true;/);
  assert.match(page, /classementEnPanne=\{classementEnPanne\}/);
  // Séances de l'année page par page (plafond PostgREST de 1000 lignes).
  assert.match(page, /\.range\(page \* 1000, page \* 1000 \+ 999\)/);
  assert.match(page, /if \(\(r\.data \?\? \[\]\)\.length < 1000\) return/);
  // Les défis collectifs sans politique ni compteur ne sont plus proposés.
  assert.doesNotMatch(page, /team_challenges"\)|challenge_members"\)/);
  // Série illisible : inconnue, pas 0.
  assert.match(page, /streak: serieEnPanne \? null : serie\.current/);
});

test("allure et défis de la semaine : une vraie sortie, la semaine du coureur", () => {
  const page = code("src/app/dashboard/leagues/page.tsx");
  assert.match(page, /return km >= 3 && s >= 600 \? s \/ 60 \/ km : 0;/, "allure : au moins 3 km et 10 minutes");
  assert.match(page, /const paces = allWorkouts\.map\(allureDe\)/);
  assert.match(page, /const weekFast = weekWk\.map\(allureDe\)/);
  assert.match(page, /return j >= lundiCourant && j <= aujourdhuiAthlete;/, "défis de la semaine : du lundi du coureur à aujourd'hui");
  assert.doesNotMatch(page, /Date\.now\(\)|new Date\(\)\.getFullYear|sevenDaysAgo/, "pas d'horloge du serveur pour l'année, le mois ou la semaine");
  assert.match(page, /const monthStart = `\$\{aujourdhuiAthlete\.slice\(0, 7\)\}-01`;/);
  assert.match(page, /weeksElapsed: semainesEntamees/);
  // Une seule semaine pour la carte, le classement et les défis : celle du coureur.
  assert.match(page, /const \{ weekStart \} = weekBounds\(maintenantAthlete\);/);
  assert.match(page, /palierDesSeances\(coursesPalier, maintenantAthlete\)/);
  assert.match(page, /const serieEnPanne = Boolean\(streakPlanRes\.error \|\| workoutsRes\.error\);/);
});

test("le composant : textes vrais, dates sans décalage, pas de défis morts", () => {
  const hub = code("src/components/gamification/LeaguesHub.tsx");
  assert.doesNotMatch(hub, /toLocaleDateString|Date\.now\(\)/, "aucune date calculée dans le navigateur (#418, fuseaux)");
  assert.doesNotMatch(hub, /challenge_members|joinChallenge|createClient/, "plus d'inscription à un défi que rien ne compte");
  assert.match(hub, /unit: `\/\$\{records\.weeksElapsed\}`/, "semaines actives sur les semaines entamées, pas sur 52");
  assert.match(hub, /if \(maPlace >= 10\) lignesAffichees\.push/, "sa propre ligne reste visible au-delà du 10e");
  assert.match(hub, /else if \(maPlace === -1 && myRank > 10 && myMembership\)/, "et au-delà des 200 lus");
  assert.match(hub, /value: stats\.streak \?\? "—"/);
  assert.match(hub, /const anonyme = m\.user_id\.startsWith\("anonyme-"\);/, "pas de signalement d'un membre anonyme (refusé par le serveur)");
  assert.doesNotMatch(hub, /bg-gradient-to-br|from-violet|to-fuchsia/, "couleurs à plat");
  const i18n = readFileSync("src/components/gamification/leaguesI18n.ts", "utf8");
  const lx = i18n.slice(i18n.indexOf("export const LX"), i18n.indexOf("\n};", i18n.indexOf("export const LX")));
  // L'ancienne échelle promettait une montée au « top 3 » et des points pour les défis et badges :
  // le moteur ne fait ni l'un ni l'autre.
  for (const k of ["ladderRule", "climb.title", "climb.note"]) {
    const valeurs = [...lx.matchAll(new RegExp(`"${k.replace(".", "\\.")}": "([^"]*)"`, "g"))].map((m) => m[1]);
    assert.equal(valeurs.length, 5, `${k} dans les 5 langues`);
    for (const v of valeurs) assert.doesNotMatch(v, /top 3|défis|badges|challenges|Abzeichen|retos|insignias|desafios|medalhas/i, `${k} : promesse que le moteur ne tient pas`);
  }
  assert.doesNotMatch(lx, /"ladderHint1"|"teaser\.|"ch\.join"/);
  assert.doesNotMatch(i18n, /last 7 days|in 7 Tagen|en 7 días|em 7 dias|derniers 7 jours/, "défis de la semaine : lundi → dimanche");
});

test("« Ta semaine » : les lignes affichées s'additionnent au total affiché", () => {
  // Constaté en relecture : 9,94 km et 1 234 m de D+ → lignes 9,9 + 12,3 + 5 = 27,2, total brut 27,3.
  const det = detailDeLaSemaine([w("2026-12-08", 9.94, 1234)], "2026-12-07");
  const { lignes, total } = lignesDuDetail(det);
  assert.deepEqual(lignes.map((l) => l.pts), [9.9, 12.3, 5]);
  assert.equal(total, 27.2);
  const avecBonus = lignesDuDetail(detailDeLaSemaine([w("2026-12-08", 21.5, 40)], "2026-12-07"));
  assert.deepEqual(avecBonus.lignes.map((l) => l.cle), ["week.km", "week.dplus", "week.days", "week.long"]);
  assert.equal(avecBonus.total, 21.5 + 0.4 + 5 + 15);
  const hub = code("src/components/gamification/LeaguesHub.tsx");
  assert.match(hub, /\{dec\(lignesDuDetail\(palier\.semaine\)\.total\)\}/, "le total affiché est celui des lignes");
  assert.match(hub, /\{d\["lb\.fresh"\]\}/, "le classement dit qu'il est calculé la nuit");
  assert.equal([...readFileSync("src/components/gamification/leaguesI18n.ts", "utf8").matchAll(/"lb\.fresh":/g)].length, 5);
  // Un blocage cache le nom dans le classement comme ailleurs ; panne des blocages = anonyme.
  assert.match(code("src/app/dashboard/leagues/page.tsx"), /const bloques = await bloquesPour\(admin, user\.id\);/);
});

console.log(`\n${passed} test(s) de ligue passé(s), ${fails.length} échec(s)`);
if (fails.length) { for (const f of fails) console.log("  ✗ " + f); process.exit(1); }
