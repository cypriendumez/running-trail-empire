/**
 * LIGUES — le palier se gagne et se perd (audit du 07/12/2026).
 *
 * Constaté sur la base : une seule ligue (Bronze, semaine du 08/06/2026, score 0), les 12 profils
 * en « bronze ». Aucun code n'écrivait `profiles.league` et aucune planification n'appelait la route.
 * Choix de Cyprien : le palier suit des SEUILS de score, moyenne des 4 dernières semaines complètes.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { classer, palierDuScore, palierDesSeances, scoreDeLaSemaine, detailDeLaSemaine, cibleDeLaSemaine, scoreTotal, SEUILS_PALIER, weekBounds, runLeagueUpdate, scoresEnDirect } from "../src/lib/leagues/engine";
import { pointsDesActions, lireActions, BAREME, PLAFOND_ACTIONS, type Action } from "../src/lib/leagues/actions";
import type { SupabaseClient } from "@supabase/supabase-js";
import { champsConsentement } from "../src/lib/auth/consentement";
import { MESSAGE_SANS_ACCORD } from "../src/lib/auth/accordsComptes";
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
  assert.match(moteur, /from\("profiles"\)\.select\("id, league, email"\)\s*\.order\("id", \{ ascending: true \}\)\.range\(/, "profils paginés");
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
  assert.match(page, /palierRes\.error \|\| eActions \? null : palierDesSeances\(coursesPalier, maintenantAthlete, mesActions\)/);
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
  assert.match(page, /palierDesSeances\(coursesPalier, maintenantAthlete, mesActions\)/);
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
  assert.match(hub, /\{dec\(lignesDuDetail\(palier\.semaine, palier\.actions\)\.total\)\}/, "le total affiché est celui des lignes");
  // 16/12/2026 : le classement est recalculé en direct ; s'il retombe sur la nuit, il le dit encore.
  assert.match(hub, /\{classementEnDirect \? d\["lb\.live"\] : d\["lb\.fresh"\]\}/, "le classement dit d'où viennent ses points");
  assert.equal([...readFileSync("src/components/gamification/leaguesI18n.ts", "utf8").matchAll(/"lb\.fresh":/g)].length, 5);
  // Un blocage cache le nom dans le classement comme ailleurs ; panne des blocages = anonyme.
  assert.match(code("src/app/dashboard/leagues/page.tsx"), /const bloques = await bloquesPour\(admin, user\.id\);/);
});

// ── Points d'actions (07/12/2026) ───────────────────────────────────────────
const act = (cle: Action["cle"], jour: string): Action => ({ cle, jour });

test("points d'actions : un par jour pour le plan et le ressenti, un maximum par action, un plafond", () => {
  const p = pointsDesActions([
    act("ressenti", "2026-12-07"), act("ressenti", "2026-12-07"), act("ressenti", "2026-12-08"),
    act("plan", "2026-12-07"), act("plan", "2026-12-07"),
    act("parcours", "2026-12-08"), act("parcours", "2026-12-09"), act("parcours", "2026-12-10"),
    act("ressenti", "2026-12-06"), act("ressenti", "2026-12-14"), // hors de la semaine
  ], "2026-12-07");
  const pts = Object.fromEntries(p.lignes.map((l) => [l.cle, [l.n, l.pts]]));
  assert.deepEqual(pts.ressenti, [2, 2 * BAREME.ressenti.pts], "deux ressentis le même jour = un");
  assert.deepEqual(pts.plan, [1, BAREME.plan.pts]);
  assert.deepEqual(pts.parcours, [BAREME.parcours.max, BAREME.parcours.max * BAREME.parcours.pts], "pas plus que le maximum de la semaine");
  assert.equal(p.brut, p.lignes.reduce((a, l) => a + l.pts, 0));
  assert.equal(p.total, Math.min(p.brut, PLAFOND_ACTIONS));
  // Tout au maximum : le plafond s'applique.
  const tout = (Object.keys(BAREME) as Action["cle"][]).flatMap((cle) =>
    Array.from({ length: 7 }, (_, k) => act(cle, `2026-12-${String(7 + k).padStart(2, "0")}`)));
  const plein = pointsDesActions(tout, "2026-12-07");
  assert.ok(plein.brut > PLAFOND_ACTIONS);
  assert.equal(plein.total, PLAFOND_ACTIONS, "une semaine d'actions ne dépasse pas le plafond");
  assert.equal(pointsDesActions([], "2026-12-07").total, 0);
});

test("le score de la semaine = course + actions plafonnées, et le palier en tient compte", () => {
  const s = [w("2026-12-08", 10)];
  assert.equal(scoreTotal(s, [act("plan", "2026-12-08")], "2026-12-07"), scoreDeLaSemaine(s, "2026-12-07") + BAREME.plan.pts);
  // Quatre semaines de plan suivi tous les jours, sans courir : 21 pts/semaine.
  const plan: Action[] = [];
  for (let k = 0; k < 28; k++) plan.push(act("plan", new Date(Date.UTC(2026, 10, 9 + k)).toISOString().slice(0, 10)));
  const { moyenne, semaines } = palierDesSeances([], LUNDI, plan);
  assert.deepEqual(semaines, [21, 21, 21, 21]);
  assert.equal(moyenne, 21);
  assert.equal(palierDesSeances([w("2026-11-10", 0.5)], LUNDI, plan).palier, "bronze");
});

test("« Ta semaine » avec les actions : lignes, plafond affiché, somme juste", () => {
  const det = detailDeLaSemaine([w("2026-12-08", 9.94, 1234)], "2026-12-07");
  const actions = { lignes: [{ cle: "plan", n: 7, pts: 21 }, { cle: "avisAppli", n: 1, pts: 20 }, { cle: "parcours", n: 1, pts: 10 }], brut: 51, total: 40 };
  const { lignes, total } = lignesDuDetail(det, actions);
  assert.deepEqual(lignes.map((l) => l.cle), ["week.km", "week.dplus", "week.days", "act.plan.l", "act.avisAppli.l", "act.parcours.l", "act.plafond"]);
  assert.equal(lignes.at(-1)!.pts, -11, "le plafond se voit, il ne s'efface pas en silence");
  assert.equal(total, 27.2 + 40);
});

test("les actions viennent de tables écrites par l'application, sans tricherie possible", () => {
  const a = code("src/lib/leagues/actions.ts");
  // Le comportement (triche, fuseau, plan) est prouvé par la fausse base plus bas.
  assert.doesNotMatch(a, /community_routes|route_reviews/, "pas de points pour une action qui n'a pas d'écran");
  const moteur = code("src/lib/leagues/engine.ts");
  assert.match(moteur, /if \(erreur\) \{\s*await journaliserEchecUneFois\(admin, \{ source: "ligues", message: `actions:/, "le calcul de nuit s'arrête sur une lecture d'actions en échec");
  assert.match(moteur, /score: scoreTotal\(parAthlete\.get\(u\.id\) \?\? \[\], actionsPar\.get\(u\.id\) \?\? \[\], weekStart\)/);
  // Le repère est le jour de Paris (`semaineDuCalcul`, 16/12/2026), plus l'horloge UTC.
  assert.match(moteur, /palierDesSeances\(parAthlete\.get\(u\.id\) \?\? \[\], repere, actionsPar\.get\(u\.id\) \?\? \[\]\)/);
  const page = code("src/app/dashboard/leagues/page.tsx");
  assert.match(page, /await lireActions\(admin, \[user\.id\],/, "la page lit SES actions avec la même fonction que la nuit");
  // Avis récompensé : la mention doit exister dans les 5 langues et dire le bon nombre de points.
  const form = readFileSync("src/components/avis/AvisForm.tsx", "utf8");
  const mentions = [...form.matchAll(/points: "([^"]*)"/g)].map((m) => m[1]);
  assert.equal(mentions.length, 5);
  for (const m of mentions) assert.ok(m.includes(String(BAREME.avisAppli.pts)), `mention d'avis récompensé fausse : ${m}`);
  assert.match(code("src/components/avis/AvisForm.tsx"), /\{t\.points\}/, "la mention est affichée");
});

// ── lireActions sur une FAUSSE base : ce qui compte, et ce qui ne compte pas ──────────────
// Chaque table renvoie ses lignes ; `notifications` se distingue par son filtre `type`.
type Lignes = Record<string, unknown>[];
function fausseBase(tables: Record<string, Lignes>, enPanne?: string): SupabaseClient {
  return {
    from(table: string) {
      let cle = table;
      let tri: { col: string; asc: boolean } | null = null; // le PREMIER tri demandé, comme la base
      const trier = (l: Lignes) => !tri ? l : [...l].sort((x, y) => {
        const a = String(x[tri!.col]), b = String(y[tri!.col]);
        return (a < b ? -1 : a > b ? 1 : 0) * (tri!.asc ? 1 : -1);
      });
      let sansAttente = false; // `.eq("status", "accepted")` : on retire les demandes en attente
      const q = {
        select: () => q, in: () => q, gte: () => q,
        order: (col: string, o?: { ascending?: boolean }) => { tri ??= { col, asc: o?.ascending !== false }; return q; },
        eq: (col: string, v: unknown) => { if (col === "type") cle = `${table}:${v}`; if (col === "status" && v === "accepted") sansAttente = true; return q; },
        range: (a: number) => Promise.resolve(cle === enPanne
          ? { data: null, error: { message: "panne simulée" } }
          : { data: a === 0 ? trier((tables[cle] ?? []).filter((l) => !sansAttente || l.status === "accepted")) : [], error: null }),
      };
      return q;
    },
  } as unknown as SupabaseClient;
}
const MOI = "u1", AUTRE = "u2", BLESSE = "u4";
const BASE: Record<string, Lignes> = {
  workouts: [
    { id: "w1", user_id: MOI, date: "2026-12-01", sport: "Run", type: "Run", duration_seconds: 2400, distance_km: 8 },
    { id: "w4", user_id: BLESSE, date: "2026-12-01", sport: "Run", type: "Run", duration_seconds: 2400, distance_km: 8 },
    { id: "w9", user_id: AUTRE, date: "2026-12-02", sport: "Run", type: "Run", duration_seconds: 2400, distance_km: 8 },
  ],
  "notifications:session_feedback": [
    { id: 1, user_id: MOI, created_at: "2026-12-01T19:00:00Z", data: { date: "2026-12-05", workout_id: "w1" } }, // vraie séance, date du navigateur FAUSSE
    { id: 2, user_id: MOI, created_at: "2026-12-02T19:00:00Z", data: { date: "2026-12-03", pain: ["genou"] } }, // douleur SANS séance : ne protège rien
    { id: 4, user_id: BLESSE, created_at: "2026-12-01T19:00:00Z", data: { date: "2026-12-01", workout_id: "w4", pain: ["genou"] } }, // douleur sur une vraie séance
    { id: 3, user_id: MOI, created_at: "2026-12-02T19:00:00Z", data: { date: "2026-12-02", workout_id: "w9" } }, // séance d'un autre
  ],
  // Le plan : séance le 01/12 (faite), repos le 02/12 (respecté). Pour le 02/12, une prescription
  // PLUS ANCIENNE disait « Footing » : c'est la plus récente du créneau qui compte.
  "notifications:coach_session": [
    { id: 12, user_id: MOI, created_at: "2026-11-20T05:00:00Z", data: { date: "2026-12-02", sessionType: "Footing" } },
    { id: 10, user_id: MOI, created_at: "2026-11-30T05:00:00Z", data: { date: "2026-12-02", sessionType: "Repos" } },
    { id: 11, user_id: MOI, created_at: "2026-11-30T05:00:00Z", data: { date: "2026-12-01", sessionType: "Footing" } },
    // Le 03/12, un footing non couru : MOI n'a déclaré qu'une douleur sans séance (il ne compte
    // pas) ; BLESSE l'a déclarée sur sa séance du 01/12 (« protégé » : il compte).
    { id: 13, user_id: MOI, created_at: "2026-11-30T05:00:00Z", data: { date: "2026-12-03", sessionType: "Footing" } },
    { id: 14, user_id: BLESSE, created_at: "2026-11-30T05:00:00Z", data: { date: "2026-12-03", sessionType: "Footing" } },
  ],
  user_routes: [
    { id: "r1", user_id: MOI, created_at: "2026-12-01T10:00:00Z", distance_km: 6 },
    { id: "r2", user_id: MOI, created_at: "2026-12-01T11:00:00Z", distance_km: 0.4 },
  ],
  // Lundi 30/11 à 0 h 30 à Paris = dimanche 29/11 23:30 UTC : c'est la semaine du 30/11.
  activity_posts: [
    { id: "p1", user_id: MOI, created_at: "2026-11-29T23:30:00Z", body: "Belle sortie", photo_urls: [] },
    // Ligne créée d'office au premier like reçu (07/12/2026) : ce n'est pas une publication.
    { id: "p0", user_id: MOI, created_at: "2026-12-02T10:00:00Z", body: null, photo_urls: [] },
  ],
  post_kudos: [
    { post_id: "p1", user_id: MOI, created_at: "2026-12-01T10:00:00Z", post: { user_id: MOI } },
    { post_id: "p2", user_id: MOI, created_at: "2026-12-01T10:00:00Z", post: { user_id: AUTRE } },
  ],
  post_comments: [],
  follows: [
    { follower_id: MOI, following_id: AUTRE, created_at: "2026-12-01T10:00:00Z", status: "accepted" },
    { follower_id: MOI, following_id: AUTRE, created_at: "2026-12-02T10:00:00Z", status: "accepted" },
    { follower_id: MOI, following_id: "u3", created_at: "2026-12-02T10:00:00Z", status: "pending" }, // compte privé, en attente
  ],
  "notifications:avis": [{ id: 20, user_id: MOI, created_at: "2026-12-03T10:00:00Z" }, { id: 21, user_id: MOI, created_at: "2026-12-09T10:00:00Z" }], // le 2e est À VENIR
  "notifications:race_objective": [],
};
const parCle = (l: readonly Action[]) => {
  const o: Record<string, string[]> = {};
  for (const a of l) (o[a.cle] ??= []).push(a.jour);
  for (const k in o) o[k].sort();
  return o;
};
const asynchrones: Promise<void>[] = [];
function testAsync(nom: string, fn: () => Promise<void>) {
  asynchrones.push(fn().then(() => { passed++; console.log(`  OK ${nom}`); },
    (e) => { fails.push(`${nom} — ${(e as Error).message}`); console.log(`  ✗ ${nom}`); }));
}
testAsync("lireActions : vraie séance, autre coureur, fuseau, plan repos compris, suivi unique", async () => {
  const { actions, erreur } = await lireActions(fausseBase(BASE), [MOI, BLESSE], "2026-11-30", "2026-12-08", "Europe/Paris");
  assert.equal(erreur, null);
  const o = parCle(actions.get(MOI) ?? []);
  assert.deepEqual(o.ressenti, ["2026-12-01"], "seul le ressenti d'une VRAIE séance compte, au jour de la séance");
  assert.deepEqual(o.parcours, ["2026-12-01"], "un tracé de 400 m n'est pas un parcours");
  assert.deepEqual(o.publication, ["2026-11-30"], "0 h 30 à Paris le lundi, c'est lundi ; une séance seulement aimée n'est pas une publication");
  assert.deepEqual(o.encouragement, ["2026-12-01"], "se féliciter soi-même ne rapporte rien");
  assert.deepEqual(o.ami, ["2026-12-01"], "un suivi par coureur, et seulement accepté");
  assert.deepEqual(o.avisAppli, ["2026-12-03"], "une action datée de demain ne compte pas");
  assert.deepEqual(o.plan, ["2026-12-01", "2026-12-02"], "séance faite, repos respecté (prescription la plus récente) ; une douleur sans séance ne protège rien");
  const b = parCle(actions.get(BLESSE) ?? []);
  assert.deepEqual(b.plan, ["2026-12-03"], "séance évitée sur une douleur déclarée après une vraie séance : protégé");
  assert.deepEqual(b.ressenti, ["2026-12-01"], "chaque coureur a SES actions");
});
testAsync("lireActions : une lecture en échec rend une erreur, jamais zéro point", async () => {
  for (const t of ["follows", "notifications:coach_session", "workouts"]) {
    const { erreur } = await lireActions(fausseBase(BASE, t), [MOI], "2026-11-30", "2026-12-08", "Europe/Paris");
    assert.ok(erreur, `panne de ${t} non signalée`);
  }
});

test("trophées : le nom du palier suit la langue (« Gold », pas « Or », 17/12/2026)", () => {
  const page = code("src/app/dashboard/trophees/page.tsx");
  assert.match(page, /en: \{ bronze: "Bronze", argent: "Silver", or: "Gold", platine: "Platinum" \}/, "paliers anglais absents");
  assert.match(page, /paliers: PALIERS\[/, "les paliers ne sont plus passés au mur");
  const mur = code("src/components/trophies/TrophyWall.tsx");
  assert.match(mur, /\{paliers\[t\.tier\] \?\? t\.tier\}/, "le mur affiche la clé française du palier");
});

// ── L'ACCORD SANTÉ AVANT LE CALCUL (02/01/2027) ─────────────────────────────
// Base factice qui FILTRE vraiment (eq, in, gte, range) et garde la trace de ce qui est lu et écrit.
function baseAccord(o: { accords: Record<string, unknown>; panneAuth?: string; panneRetrait?: boolean; panneLigues?: boolean; panneTable?: string }) {
  const t: Record<string, Lignes> = {
    profiles: ["a", "s", "b"].map((id) => ({ id, league: "bronze", email: `${id}@example.test` })),
    workouts: [["a", 10], ["s", 30], ["b", 5]].map(([u, km]) => ({ id: `w${u}`, user_id: u, date: "2026-12-08", sport: "Run", type: "Run", distance_km: km, elevation_gain_m: 0 })),
    leagues: [{ id: "cette", tier: "bronze", week_start: "2026-12-07" }, { id: "passee", tier: "bronze", week_start: "2026-11-30" }],
    league_members: [
      { league_id: "cette", user_id: "a", score: 1, rank: 2 }, { league_id: "cette", user_id: "s", score: 42, rank: 1 },
      { league_id: "passee", user_id: "s", score: 42, rank: 1 },
    ],
    error_logs: [],
  };
  const avant = JSON.stringify(t.league_members);
  const lus = new Set<string>(), ecrits: string[] = [], retires: unknown[] = [];
  const from = (table: string) => {
    const filtres: ((l: Record<string, unknown>) => boolean)[] = [];
    let action = "select", un = false, corps: unknown, bornes: [number, number] = [0, 999];
    const fait = () => {
      const toutes = (t[table] ??= []);
      if (action === "insert") { toutes.push(corps as Record<string, unknown>); return { data: corps, error: null }; }
      if (action === "upsert") {
        ecrits.push(table);
        for (const n of corps as Lignes) {
          t[table] = t[table].filter((l) => l.league_id !== n.league_id || l.user_id !== n.user_id);
          t[table].push(n);
        }
        return { data: null, error: null };
      }
      const vise = toutes.filter((l) => filtres.every((f) => f(l)));
      if (action === "delete") {
        if (o.panneRetrait) return { data: null, error: { message: "refus du retrait" } };
        ecrits.push(table); retires.push(...vise.map((l) => l.user_id)); t[table] = toutes.filter((l) => !vise.includes(l));
        return { data: null, error: null };
      }
      if (action === "update") { ecrits.push(table); vise.forEach((l) => Object.assign(l, corps)); return { data: null, error: null }; }
      if (table === o.panneTable) return { data: null, error: { message: "panne" } };
      if (table === "leagues" && o.panneLigues) return { data: null, error: { message: "ligues illisibles" } };
      return { data: un ? vise[0] ?? null : vise.slice(bornes[0], bornes[1] + 1), error: null };
    };
    const sansFiltre = () => { if (action === "select" && table === "workouts" && !filtres.length) lus.add("s"); };
    const note = (c: string, v: unknown[]) => { if (c === "user_id" && action === "select") v.forEach((x) => lus.add(String(x))); };
    const q: unknown = new Proxy({}, { get: (_x, k) => {
      if (k === "then") return (ok: (v: unknown) => unknown, ko: (e: unknown) => unknown) => Promise.resolve().then(sansFiltre).then(fait).then(ok, ko);
      return (...a: unknown[]) => {
        if (k === "insert" || k === "upsert" || k === "update" || k === "delete") { action = String(k); corps = a[0]; }
        if (k === "eq") { note(String(a[0]), [a[1]]); filtres.push((l) => l[String(a[0])] === a[1]); }
        if (k === "in") { const v = a[1] as unknown[]; note(String(a[0]), v); filtres.push((l) => v.includes(l[String(a[0])])); }
        if (k === "gte" && a[0] === "date") filtres.push((l) => String(l.date) >= String(a[1]));
        if (k === "range") bornes = [Number(a[0]), Number(a[1])];
        if (k === "single" || k === "maybeSingle") un = true;
        return q;
      };
    } });
    return q;
  };
  const getUserById = async (id: string) => id === o.panneAuth
    ? { data: { user: null }, error: { message: "service indisponible", status: 503 } }
    : { data: { user: { id, app_metadata: o.accords[id] ?? {} } }, error: null };
  return { admin: { from, auth: { admin: { getUserById } } } as unknown as SupabaseClient, t, lus, ecrits, retires, avant };
}
const MARDI = new Date("2026-12-08T03:00:00Z");
const OUI = champsConsentement("ecran", new Date("2026-12-01T10:00:00Z"));
testAsync("accord santé : sans accord, aucune séance lue et plus de place dans la ligue de la semaine", async () => {
  const b = baseAccord({ accords: { a: OUI, b: OUI, s: { ...OUI, consentement_version: "2026-10-11" } } });
  const r = await runLeagueUpdate(b.admin, MARDI);
  assert.equal(r.ok, true, r.error);
  assert.equal(r.members, 2);
  assert.ok(b.lus.has("a") && b.lus.has("b"), "le faux client ne voit plus ce qui est lu");
  assert.ok(!b.lus.has("s"), "les données d'un coureur sans accord sont lues");
  const semaine = b.t.league_members.filter((m) => m.league_id === "cette").map((m) => [m.user_id, m.rank]).sort();
  assert.deepEqual(semaine, [["a", 1], ["b", 2]], "le coureur sans accord garde une place, ou les rangs des autres l'attendent");
  assert.deepEqual(b.t.league_members.filter((m) => m.league_id === "cette").map((m) => [m.user_id, m.score]).sort(), [["a", 22], ["b", 10]], "les points des coureurs avec accord ont changé");
  assert.deepEqual(b.retires, ["s"], "le retrait vide la ligue des autres : une panne ensuite, et le classement disparaît");
  assert.ok(b.t.league_members.some((m) => m.league_id === "passee" && m.user_id === "s"), "les semaines passées ne sont pas touchées");
  const note = b.t.error_logs.find((l) => l.message === MESSAGE_SANS_ACCORD);
  assert.ok(note, "les comptes sautés ne sont pas journalisés");
  assert.deepEqual(note!.meta, { comptes: 1 }, "le journal ne dit qu'un nombre");
  assert.equal(note!.user_id ?? null, null);
});
testAsync("accord santé : personne n'a d'accord, la ligue de la semaine se vide sans rien lire", async () => {
  const b = baseAccord({ accords: {} });
  const r = await runLeagueUpdate(b.admin, MARDI);
  assert.deepEqual([r.ok, r.members, b.lus.size], [true, 0, 0]);
  assert.ok(!b.t.league_members.some((m) => m.league_id === "cette"));
});
testAsync("accord santé : une panne arrête tout, le classement de la veille reste, et l'admin le voit", async () => {
  const b = baseAccord({ accords: { a: OUI, b: OUI, s: OUI }, panneAuth: "b" });
  const r = await runLeagueUpdate(b.admin, MARDI);
  assert.equal(r.ok, false);
  assert.deepEqual([b.lus.size, b.ecrits.length], [0, 0], "une panne de lecture de l'accord a lu ou écrit quelque chose");
  assert.equal(JSON.stringify(b.t.league_members), b.avant);
  assert.ok(b.t.error_logs.some((l) => /accords santé injoignables/.test(String(l.message)) && l.url === "/api/cron/leagues"), "panne non journalisée");
});
testAsync("accord santé : un retrait refusé ne passe jamais pour une réussite", async () => {
  for (const panne of [{ panneRetrait: true }, { panneLigues: true }]) {
    const b = baseAccord({ accords: { a: OUI, b: OUI }, ...panne });
    const r = await runLeagueUpdate(b.admin, MARDI);
    assert.equal(r.ok, false, JSON.stringify(panne));
    assert.ok(b.t.error_logs.some((l) => /retrait des comptes sans accord/.test(String(l.message))), "retrait en échec non journalisé");
  }
});
testAsync("accord santé : le classement en direct ne relit pas un membre sans accord, et la page l'écarte", async () => {
  const b = baseAccord({ accords: { a: OUI, b: OUI } });
  const { scores: d, accords } = await scoresEnDirect(b.admin, ["a", "s", "b"], "2026-12-07", "2026-12-08");
  assert.deepEqual([...d!.keys()], ["a", "b"]);
  assert.deepEqual([...accords!].sort(), ["a", "b"]);
  assert.equal(d!.get("a"), 22, "10 km + 5 (un jour) + 7 (sortie longue)");
  assert.ok(b.lus.has("a") && !b.lus.has("s"), "les données d'un membre sans accord sont relues à chaque visite");
  const vide = baseAccord({ accords: {} });
  assert.deepEqual([(await scoresEnDirect(vide.admin, ["s"], "2026-12-07", "2026-12-08")).scores!.size, vide.lus.size], [0, 0]);
  const p = baseAccord({ accords: { a: OUI, b: OUI, s: OUI }, panneAuth: "b" });
  assert.deepEqual(await scoresEnDirect(p.admin, ["a", "s", "b"], "2026-12-07", "2026-12-08"), { accords: null, scores: null });
  assert.equal(p.lus.size, 0, "accord illisible : des séances sont lues quand même");
  // Scores en panne, accords lus : on sait toujours qui ne doit pas être montré.
  for (const panne of ["workouts", "user_routes"]) {
    const x = baseAccord({ accords: { a: OUI, b: OUI }, panneTable: panne });
    const r = await scoresEnDirect(x.admin, ["a", "s", "b"], "2026-12-07", "2026-12-08");
    assert.equal(r.scores, null, `panne de ${panne} non signalée`);
    assert.deepEqual([...(r.accords ?? [])].sort(), ["a", "b"], `panne de ${panne} : la page remontrerait un membre sans accord`);
  }
  const page = code("src/app/dashboard/leagues/page.tsx");
  assert.match(page, /accordsLus = accords !== null;\s*if \(accords\) \{\s*const presents = lignes\.filter\(\(m\) => accords\.has\(m\.user_id\)\);\s*totalMembres -= lignes\.length - presents\.length;\s*lignes = presents\.length < lignes\.length \? classer\(presents\) : presents;\s*\}\s*if \(direct === null\)/, "les membres sans accord s'écartent AVANT le repli sur les scores de la nuit");
  const porte = page.indexOf("if (!aConsenti(user.app_metadata)) return null;");
  assert.ok(porte > 0 && porte < page.indexOf("createAdminClient()") && porte < page.indexOf('.from("'), "la page lit des séances avant de regarder l'accord du visiteur");
});

Promise.all(asynchrones).then(() => {
  console.log(`\n${passed} test(s) de ligue passé(s), ${fails.length} échec(s)`);
  if (fails.length) { for (const f of fails) console.log("  ✗ " + f); process.exit(1); }
});
